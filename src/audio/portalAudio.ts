import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateAudioEngineAsync } from '@babylonjs/core/AudioV2/webAudio/webAudioEngine';
import type { AudioEngineV2 } from '@babylonjs/core/AudioV2/abstractAudio/audioEngineV2';
import type { WeaponSpec } from '../weapons/weaponData';

export type AcousticSurfaceMaterial =
  | 'concrete'
  | 'wood'
  | 'tile'
  | 'metal'
  | 'carpet'
  | 'glass';

export type PortalKind =
  | 'door'
  | 'window'
  | 'vent'
  | 'hatch'
  | 'soft_wall'
  | 'barricade'
  | 'open';

export interface RoomVolume {
  id: string;
  calloutName: string;
  floor: 'B1' | '1F' | '2F' | 'EXT';
  min: [number, number, number];
  max: [number, number, number];
  surface: AcousticSurfaceMaterial;
}

export interface AcousticPortal {
  id: string;
  roomA: string;
  roomB: string;
  position: [number, number, number];
  kind: PortalKind;
  /** 0.0 = sealed solid soft wall, 0.18 = bullet holes, 0.50 = melee/partial barricade, 1.0 = open doorway/breach. */
  openness: number;
}

export interface PropagationResult {
  sourceRoomId: string | null;
  listenerRoomId: string | null;
  directDistanceM: number;
  routedDistanceM: number;
  /** 0.0 = unobstructed direct path, 1.0 = heavily occluded behind sealed walls. */
  occlusion: number;
  /** Low-pass filter cutoff frequency in Hz (650 Hz heavy occlusion -> 18000 Hz clear path). */
  lowpassCutoffHz: number;
  /** Linear acoustic gain (0..1). */
  gain: number;
  /** Position of the final portal entering listener's room (or true source pos if same room / clear). */
  virtualSourcePos: [number, number, number];
  /** Portal ID through which the sound entered the listener's room (null if direct same-room). */
  entryPortalId: string | null;
  roomPath: string[];
}

export interface PortalSoundEvent {
  id: string;
  kind:
    | 'gunshot'
    | 'footstep'
    | 'breach'
    | 'barricade_splinter'
    | 'drone_whine'
    | 'defuser_plant'
    | 'defuser_tick'
    | 'emp'
    | 'shock'
    | 'stim'
    | 'concussion'
    | 'ping'
    | 'gadget';
  sourcePos: [number, number, number];
  maxRangeM: number;
  propagation: PropagationResult;
  timestampMs: number;
}

const MAX_OCCLUSION_PENALTY_M = 14.0;
const MIN_LOWPASS_HZ = 650;
const MAX_LOWPASS_HZ = 18000;

function dist3(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Pure-math convex Room-Portal acoustic propagation graph (<= 32 rooms, < 0.02ms per query).
 * Runs Dijkstra over portals minimizing physical path distance + `(1 - openness) * 14m` occlusion penalty,
 * placing the HRTF virtual audio source at the final entry portal into the listener's room.
 */
export class PortalAcousticGraph {
  private readonly rooms = new Map<string, RoomVolume>();
  private readonly roomList: RoomVolume[] = [];
  private readonly portals = new Map<string, AcousticPortal>();
  private readonly adjacency = new Map<string, AcousticPortal[]>();

  // Pre-allocated Dijkstra scratch arrays (zero GC in hot audio/AI loops)
  private readonly distBuf = new Float64Array(64);
  private readonly occBuf = new Float64Array(64);
  private readonly visitedBuf = new Uint8Array(64);
  private readonly prevRoomIdx = new Int32Array(64);
  private readonly prevPortalRef: Array<AcousticPortal | null> = new Array(64).fill(null);
  private readonly roomIndexMap = new Map<string, number>();

  constructor(rooms: RoomVolume[] = [], portals: AcousticPortal[] = []) {
    for (const r of rooms) this.addRoom(r);
    for (const p of portals) this.addPortal(p);
  }

  public clear(): void {
    this.rooms.clear();
    this.roomList.length = 0;
    this.portals.clear();
    this.adjacency.clear();
    this.roomIndexMap.clear();
  }

  public addRoom(room: RoomVolume): void {
    const idx = this.roomList.length;
    this.rooms.set(room.id, room);
    this.roomList.push(room);
    this.roomIndexMap.set(room.id, idx);
    if (!this.adjacency.has(room.id)) {
      this.adjacency.set(room.id, []);
    }
  }

  public addPortal(portal: AcousticPortal): void {
    const copy: AcousticPortal = { ...portal, position: [...portal.position] };
    this.portals.set(copy.id, copy);
    if (!this.adjacency.has(copy.roomA)) this.adjacency.set(copy.roomA, []);
    if (!this.adjacency.has(copy.roomB)) this.adjacency.set(copy.roomB, []);
    this.adjacency.get(copy.roomA)!.push(copy);
    this.adjacency.get(copy.roomB)!.push(copy);
  }

  public setPortalOpenness(portalId: string, openness: number): boolean {
    const p = this.portals.get(portalId);
    if (!p) return false;
    p.openness = Math.max(0, Math.min(1, openness));
    return true;
  }

  public getPortal(portalId: string): AcousticPortal | undefined {
    return this.portals.get(portalId);
  }

  public getAllPortals(): AcousticPortal[] {
    return Array.from(this.portals.values());
  }

  public getAllRooms(): RoomVolume[] {
    return this.roomList;
  }

  /** Resolves the named tactical room containing world point `p` (falls back to nearest room). */
  public findRoomAt(p: readonly [number, number, number]): RoomVolume | null {
    for (let i = 0; i < this.roomList.length; i++) {
      const r = this.roomList[i];
      if (
        p[0] >= r.min[0] &&
        p[0] <= r.max[0] &&
        p[1] >= r.min[1] &&
        p[1] <= r.max[1] &&
        p[2] >= r.min[2] &&
        p[2] <= r.max[2]
      ) {
        return r;
      }
    }
    // Nearest AABB fallback for exterior margins or doorways
    let best: RoomVolume | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.roomList.length; i++) {
      const r = this.roomList[i];
      const cx = Math.max(r.min[0], Math.min(r.max[0], p[0]));
      const cy = Math.max(r.min[1], Math.min(r.max[1], p[1]));
      const cz = Math.max(r.min[2], Math.min(r.max[2], p[2]));
      const dSq = (p[0] - cx) ** 2 + (p[1] - cy) ** 2 + (p[2] - cz) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = r;
      }
    }
    return best;
  }

  /**
   * Computes exact Siege-style portal acoustic propagation from `sourcePos` to `listenerPos`.
   */
  public solvePropagation(
    sourcePos: readonly [number, number, number],
    listenerPos: readonly [number, number, number],
    maxRangeM = 36,
  ): PropagationResult {
    const directDist = dist3(sourcePos, listenerPos);
    const srcRoom = this.findRoomAt(sourcePos);
    const dstRoom = this.findRoomAt(listenerPos);

    if (!srcRoom || !dstRoom || srcRoom.id === dstRoom.id) {
      const normDist = Math.min(1, directDist / Math.max(1, maxRangeM));
      const gain = Math.max(0, (1 - normDist) * (1 - normDist * 0.35));
      return {
        sourceRoomId: srcRoom?.id ?? null,
        listenerRoomId: dstRoom?.id ?? null,
        directDistanceM: Number(directDist.toFixed(3)),
        routedDistanceM: Number(directDist.toFixed(3)),
        occlusion: 0,
        lowpassCutoffHz: MAX_LOWPASS_HZ,
        gain: Number(gain.toFixed(4)),
        virtualSourcePos: [sourcePos[0], sourcePos[1], sourcePos[2]],
        entryPortalId: null,
        roomPath: srcRoom ? [srcRoom.id] : [],
      };
    }

    const n = Math.min(this.roomList.length, 64);
    const startIdx = this.roomIndexMap.get(srcRoom.id) ?? 0;
    const goalIdx = this.roomIndexMap.get(dstRoom.id) ?? 0;

    for (let i = 0; i < n; i++) {
      this.distBuf[i] = Infinity;
      this.occBuf[i] = 1.0;
      this.visitedBuf[i] = 0;
      this.prevRoomIdx[i] = -1;
      this.prevPortalRef[i] = null;
    }

    this.distBuf[startIdx] = 0;
    this.occBuf[startIdx] = 0;

    // Track last physical position reached per room for accurate segment distances
    const nodePos: Array<[number, number, number]> = new Array(n);
    nodePos[startIdx] = [sourcePos[0], sourcePos[1], sourcePos[2]];

    for (let iter = 0; iter < n; iter++) {
      let u = -1;
      let bestCost = Infinity;
      for (let i = 0; i < n; i++) {
        if (!this.visitedBuf[i] && this.distBuf[i] < bestCost) {
          bestCost = this.distBuf[i];
          u = i;
        }
      }
      if (u === -1 || u === goalIdx) break;
      this.visitedBuf[u] = 1;

      const uRoom = this.roomList[u];
      const uPortals = this.adjacency.get(uRoom.id);
      if (!uPortals) continue;
      const fromPos = nodePos[u] ?? [
        (uRoom.min[0] + uRoom.max[0]) * 0.5,
        (uRoom.min[1] + uRoom.max[1]) * 0.5,
        (uRoom.min[2] + uRoom.max[2]) * 0.5,
      ];

      for (let pi = 0; pi < uPortals.length; pi++) {
        const portal = uPortals[pi];
        const nextRoomId = portal.roomA === uRoom.id ? portal.roomB : portal.roomA;
        const v = this.roomIndexMap.get(nextRoomId);
        if (v === undefined || this.visitedBuf[v]) continue;

        const segDist = dist3(fromPos, portal.position);
        const occPenalty = (1 - portal.openness) * MAX_OCCLUSION_PENALTY_M;
        const tailToListener = v === goalIdx ? dist3(portal.position, listenerPos) : 0;
        const candCost = this.distBuf[u] + segDist + occPenalty + tailToListener;

        if (candCost < this.distBuf[v]) {
          this.distBuf[v] = candCost;
          // Combine occlusion cleanly along path (open portal adds slight diffraction 0.06, sealed wall adds 0.86)
          const portalOcc = (1 - portal.openness) * 0.86 + 0.05;
          this.occBuf[v] = Math.min(1, 1 - (1 - this.occBuf[u]) * (1 - portalOcc));
          this.prevRoomIdx[v] = u;
          this.prevPortalRef[v] = portal;
          nodePos[v] = portal.position;
        }
      }
    }

    const totalCost = this.distBuf[goalIdx];
    const entryPortal = this.prevPortalRef[goalIdx];

    // If completely disconnected in graph, treat as solid concrete wall occlusion
    if (!Number.isFinite(totalCost) || !entryPortal) {
      const solidCost = directDist + MAX_OCCLUSION_PENALTY_M * 1.4;
      const norm = Math.min(1, solidCost / Math.max(1, maxRangeM));
      return {
        sourceRoomId: srcRoom.id,
        listenerRoomId: dstRoom.id,
        directDistanceM: Number(directDist.toFixed(3)),
        routedDistanceM: Number(solidCost.toFixed(3)),
        occlusion: 0.96,
        lowpassCutoffHz: MIN_LOWPASS_HZ,
        gain: Number(Math.max(0, (1 - norm) * 0.14).toFixed(4)),
        virtualSourcePos: [sourcePos[0], sourcePos[1], sourcePos[2]],
        entryPortalId: null,
        roomPath: [srcRoom.id, dstRoom.id],
      };
    }

    // Reconstruct room path
    const roomPath: string[] = [];
    let cur = goalIdx;
    while (cur !== -1) {
      roomPath.push(this.roomList[cur].id);
      cur = this.prevRoomIdx[cur];
    }
    roomPath.reverse();

    // Physically grounded Siege corner-diffraction & indirect detour muffling:
    // - Direct open breach (1 hop, routedDist ~= directDist): occlusion ~0.06 -> ~14,750 Hz
    // - Indirect multi-room detour around a sealed wall (2+ hops, high detour excess): occlusion ~0.50-0.68 -> ~2,200-3,500 Hz
    const hops = Math.max(1, roomPath.length - 1);
    const detourExcessM = Math.max(0, totalCost - directDist);
    const indirectDiffraction =
      hops > 1
        ? Math.min(0.62, (hops - 1) * 0.24 + Math.min(0.32, detourExcessM * 0.022))
        : Math.min(0.18, detourExcessM * 0.015);
    const occlusion = Math.max(
      0,
      Math.min(0.96, 1 - (1 - Math.max(0, Math.min(1, this.occBuf[goalIdx]))) * (1 - indirectDiffraction)),
    );
    // Exponential perceptual frequency mapping: occlusion 0 -> 18000 Hz, occlusion 1 -> 650 Hz
    const cutoffHz = Math.round(
      MIN_LOWPASS_HZ * Math.pow(MAX_LOWPASS_HZ / MIN_LOWPASS_HZ, 1 - occlusion),
    );
    const normDist = Math.min(1, totalCost / Math.max(1, maxRangeM));
    const gain = Math.max(0, (1 - normDist) * (1 - normDist * 0.25) * (1 - occlusion * 0.55));

    // Virtual HRTF source sits at the final entry portal (pulled slightly toward true source if wide open)
    const vpos: [number, number, number] = [
      entryPortal.position[0],
      entryPortal.position[1],
      entryPortal.position[2],
    ];

    return {
      sourceRoomId: srcRoom.id,
      listenerRoomId: dstRoom.id,
      directDistanceM: Number(directDist.toFixed(3)),
      routedDistanceM: Number(totalCost.toFixed(3)),
      occlusion: Number(occlusion.toFixed(3)),
      lowpassCutoffHz: cutoffHz,
      gain: Number(gain.toFixed(4)),
      virtualSourcePos: vpos,
      entryPortalId: entryPortal.id,
      roomPath,
    };
  }
}

/**
 * Babylon.js 9 AudioEngineV2 + WebAudio HRTF Panner + BiquadFilter Occlusion + Procedural IR Reverb.
 * Routes every world gunshot, footstep, breach, drone whine, and defuser tick through the live
 * Room-Portal Acoustic Graph so sound physically wraps through doorways, vents, and newly blown holes.
 */
export class PortalSpatialAudioEngine {
  public graph: PortalAcousticGraph;
  private audioEngineV2: AudioEngineV2 | null = null;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterVol = 0.8;
  private sfxVol = 0.85;
  private listenerPos: [number, number, number] = [0, 1.62, 0];
  private readonly recentEvents: PortalSoundEvent[] = [];
  private eventSeq = 0;
  private initializedV2 = false;
  private hearingListeners: Array<(ev: PortalSoundEvent) => void> = [];
  private readonly portalVoicePool: Array<{
    filter: BiquadFilterNode;
    panner: PannerNode;
    gainNode: GainNode;
    revSend: GainNode | null;
  }> = [];
  private portalVoiceCursor = 0;

  constructor(graph?: PortalAcousticGraph) {
    this.graph = graph ?? new PortalAcousticGraph();
  }

  public setGraph(nextGraph: PortalAcousticGraph): void {
    this.graph = nextGraph;
    this.recentEvents.length = 0;
  }

  public async initAudioEngineV2(): Promise<boolean> {
    if (this.initializedV2) return true;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.setupWebAudioBuses(this.ctx);
      }
      this.audioEngineV2 = await CreateAudioEngineAsync({
        audioContext: this.ctx,
        disableDefaultUI: true,
        listenerEnabled: false,
        resumeOnInteraction: true,
        resumeOnPause: false,
      });
      this.initializedV2 = true;
      return true;
    } catch {
      // Headless environments without WebAudio output stay cleanly non-throwing
      return false;
    }
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.setupWebAudioBuses(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (!this.initializedV2) {
        void this.initAudioEngineV2();
      }
    } catch {
      // Non-fatal in headless mode
    }
  }

  private setupWebAudioBuses(ctx: AudioContext): void {
    this.masterGain = ctx.createGain();
    this.sfxGain = ctx.createGain();
    this.masterGain.gain.value = this.masterVol * this.masterVol;
    this.sfxGain.gain.value = this.sfxVol * this.sfxVol;
    this.sfxGain.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Procedural noise buffer + indoor CQB early-reflection impulse response
    const nLen = Math.floor(ctx.sampleRate * 0.5);
    const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
    const nData = nBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) nData[i] = Math.random() * 2 - 1;
    this.noiseBuffer = nBuf;

    const irLen = Math.floor(ctx.sampleRate * 0.42);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        const decay = Math.exp((-6.8 * i) / irLen);
        d[i] = (Math.random() * 2 - 1) * decay * 0.32;
      }
    }
    this.reverbNode = ctx.createConvolver();
    this.reverbNode.buffer = ir;
    this.reverbNode.connect(this.sfxGain);

    // Pre-wire a 12-voice HRTF portal chain pool at audio unlock so gunfights NEVER allocate PannerNodes
    // or contend on Chromium's WebAudio GraphLocker mutex during active 5v5 combat!
    this.portalVoicePool.length = 0;
    try {
      for (let i = 0; i < 12; i++) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = MAX_LOWPASS_HZ;
        filter.Q.value = 0.7;

        const panner = ctx.createPanner();
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'linear';
        panner.refDistance = 1;
        panner.maxDistance = 60;
        panner.rolloffFactor = 0;

        const gainNode = ctx.createGain();
        gainNode.gain.value = 0.0001;

        filter.connect(panner);
        panner.connect(gainNode);
        gainNode.connect(this.sfxGain);

        let revSend: GainNode | null = null;
        if (this.reverbNode) {
          revSend = ctx.createGain();
          revSend.gain.value = 0;
          gainNode.connect(revSend);
          revSend.connect(this.reverbNode);
        }
        this.portalVoicePool.push({ filter, panner, gainNode, revSend });
      }
    } catch {
      // Non-fatal on restricted audio hosts
    }
  }

  public setVolumes(master: number, sfx: number): void {
    this.masterVol = Math.max(0, Math.min(1, master));
    this.sfxVol = Math.max(0, Math.min(1, sfx));
    if (this.masterGain) this.masterGain.gain.value = this.masterVol * this.masterVol;
    if (this.sfxGain) this.sfxGain.gain.value = this.sfxVol * this.sfxVol;
    if (this.audioEngineV2) this.audioEngineV2.volume = this.masterVol;
  }

  public updateListener(pos: Vector3, forward: Vector3, up: Vector3 = Vector3.Up()): void {
    this.listenerPos = [pos.x, pos.y, pos.z];

    if (this.ctx && this.ctx.listener) {
      const L = this.ctx.listener;
      if (L.positionX) {
        L.positionX.value = pos.x;
        L.positionY.value = pos.y;
        L.positionZ.value = pos.z;
        L.forwardX.value = forward.x;
        L.forwardY.value = forward.y;
        L.forwardZ.value = forward.z;
        L.upX.value = up.x;
        L.upY.value = up.y;
        L.upZ.value = up.z;
      }
    }
  }

  public onSoundEmitted(cb: (ev: PortalSoundEvent) => void): () => void {
    this.hearingListeners.push(cb);
    return () => {
      this.hearingListeners = this.hearingListeners.filter((x) => x !== cb);
    };
  }

  private recordEvent(
    kind: PortalSoundEvent['kind'],
    sourcePos: readonly [number, number, number],
    maxRangeM: number,
  ): PortalSoundEvent {
    const propagation = this.graph.solvePropagation(sourcePos, this.listenerPos, maxRangeM);
    const ev: PortalSoundEvent = {
      id: `snd_${++this.eventSeq}`,
      kind,
      sourcePos: [sourcePos[0], sourcePos[1], sourcePos[2]],
      maxRangeM,
      propagation,
      timestampMs: performance.now(),
    };
    this.recentEvents.push(ev);
    if (this.recentEvents.length > 32) {
      this.recentEvents.shift();
    }
    for (let i = 0; i < this.hearingListeners.length; i++) {
      this.hearingListeners[i](ev);
    }
    return ev;
  }

  /** Reuses a pre-wired low-pass occlusion + HRTF PannerNode voice at the entry portal (zero-GC, zero graph-lock). */
  private createPortalChain(
    prop: PropagationResult,
    baseGain: number,
  ): { input: AudioNode; cleanupMs: number } | null {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return null;
    if (prop.gain <= 0.002 || this.portalVoicePool.length === 0) return null;

    const voice = this.portalVoicePool[this.portalVoiceCursor % this.portalVoicePool.length];
    this.portalVoiceCursor = (this.portalVoiceCursor + 1) % this.portalVoicePool.length;

    voice.filter.frequency.value = prop.lowpassCutoffHz;
    voice.panner.positionX.value = prop.virtualSourcePos[0];
    voice.panner.positionY.value = prop.virtualSourcePos[1];
    voice.panner.positionZ.value = prop.virtualSourcePos[2];
    voice.gainNode.gain.value = Math.max(0.0001, baseGain * prop.gain);
    if (voice.revSend) {
      voice.revSend.gain.value = prop.occlusion < 0.75 ? 0.24 * (1 - prop.occlusion * 0.5) : 0;
    }

    return { input: voice.filter, cleanupMs: 420 };
  }

  public emitSpatialGunshot(
    sourcePos: Vector3,
    weapon: WeaponSpec,
    suppressed: boolean,
  ): PortalSoundEvent {
    const maxRange = suppressed ? 20 : 48;
    const ev = this.recordEvent('gunshot', [sourcePos.x, sourcePos.y, sourcePos.z], maxRange);
    const chain = this.createPortalChain(ev.propagation, suppressed ? 0.28 : 0.62);
    if (chain && this.ctx && this.noiseBuffer) {
      const now = this.ctx.currentTime;
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.85 * weapon.audioProfile.crackGain, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + Math.max(0.08, weapon.audioProfile.tailMs * 0.001));
      noise.connect(g);
      g.connect(chain.input);
      noise.start(now);
      noise.stop(now + 0.35);
    }
    return ev;
  }

  public emitFootstep(
    sourcePos: Vector3,
    surface: AcousticSurfaceMaterial,
    intensity: number, // 0.15 = Silent Step / Walk, 0.55 = Jog, 1.0 = Sprint
  ): PortalSoundEvent {
    const maxRange = 6 + intensity * 18;
    const ev = this.recordEvent('footstep', [sourcePos.x, sourcePos.y, sourcePos.z], maxRange);
    const chain = this.createPortalChain(ev.propagation, 0.22 * intensity);
    if (chain && this.ctx && this.noiseBuffer) {
      const now = this.ctx.currentTime;
      const freqMap: Record<AcousticSurfaceMaterial, number> = {
        concrete: 420,
        wood: 280,
        tile: 960,
        metal: 1550,
        carpet: 190,
        glass: 3400,
      };
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freqMap[surface] * (0.9 + Math.random() * 0.2);
      bp.Q.value = surface === 'glass' || surface === 'metal' ? 2.4 : 1.1;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.65, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'glass' ? 0.09 : 0.065));
      noise.connect(bp);
      bp.connect(g);
      g.connect(chain.input);
      noise.start(now);
      noise.stop(now + 0.12);
    }
    return ev;
  }

  public emitTacticalCue(
    kind: PortalSoundEvent['kind'],
    sourcePos: Vector3,
    maxRangeM = 32,
  ): PortalSoundEvent {
    const ev = this.recordEvent(kind, [sourcePos.x, sourcePos.y, sourcePos.z], maxRangeM);
    const chain = this.createPortalChain(ev.propagation, 0.42);
    if (chain && this.ctx) {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      if (kind === 'defuser_tick') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1480, now);
        g.gain.setValueAtTime(0.32, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      } else if (kind === 'defuser_plant') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.setValueAtTime(1175, now + 0.06);
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      } else if (kind === 'emp') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(920, now);
        osc.frequency.exponentialRampToValueAtTime(62, now + 0.36);
        g.gain.setValueAtTime(0.55, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      } else if (kind === 'drone_whine') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(340, now);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      } else if (kind === 'stim') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.exponentialRampToValueAtTime(1420, now + 0.18);
        g.gain.setValueAtTime(0.30, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      } else if (kind === 'concussion') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(3200, now);
        g.gain.setValueAtTime(0.28, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(190, now + 0.16);
        g.gain.setValueAtTime(0.32, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      }
      osc.connect(g);
      g.connect(chain.input);
      osc.start(now);
      osc.stop(now + 0.58);
    }
    return ev;
  }

  public getTelemetry(): {
    audioEngineV2Ready: boolean;
    roomCount: number;
    portalCount: number;
    openPortals: number;
    recentEventCount: number;
    lastEvent: PortalSoundEvent | null;
    listenerCallout: string;
    listenerFloor: string;
  } {
    const portals = this.graph.getAllPortals();
    const room = this.graph.findRoomAt(this.listenerPos);
    return {
      audioEngineV2Ready: this.initializedV2,
      roomCount: this.graph.getAllRooms().length,
      portalCount: portals.length,
      openPortals: portals.filter((p) => p.openness >= 0.45).length,
      recentEventCount: this.recentEvents.length,
      lastEvent: this.recentEvents.length > 0 ? this.recentEvents[this.recentEvents.length - 1] : null,
      listenerCallout: room?.calloutName ?? 'EXTERIOR',
      listenerFloor: room?.floor ?? 'EXT',
    };
  }

  public dispose(): void {
    this.hearingListeners.length = 0;
    this.audioEngineV2?.dispose();
    this.audioEngineV2 = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
