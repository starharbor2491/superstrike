import { joinRoom, type Room } from 'trystero';
import type { MapId } from '../maps/mapTypes';
import type { GameMode, MatchPhase } from '../match/roundManager';
import type { OperatorId, TeamSide } from '../operators/operatorRoster';
import type { HitZone } from '../weapons/ballisticsMath';
import type { BarrelId, WeaponId } from '../weapons/weaponData';

export type P2pTransportMode = 'local_webrtc' | 'nostr';

export interface PeerLobbyMember {
  peerId: string;
  slotId?: string;
  callsign: string;
  team: TeamSide;
  operatorId: OperatorId;
  isHost: boolean;
  ready: boolean;
  rttMs: number;
}

export interface P2pLobbyConfig {
  mapId: MapId;
  sitePairIndex: number;
  mode: GameMode;
  fillWithBots: boolean;
}

export interface NetBotSnapshot {
  slotId: string;
  team: TeamSide;
  pos: [number, number, number];
  yawRad: number;
  hp: number;
  alive: boolean;
  animState: string;
}

export interface NetRosterEntrySnapshot {
  slotId: string;
  team?: TeamSide;
  callsign?: string;
  hp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  assists: number;
}

export interface NetKillfeedSnapshot {
  killer: string;
  killerTeam: TeamSide;
  victim: string;
  victimTeam: TeamSide;
  weaponName: string;
  headshot: boolean;
  wallbang: boolean;
}

export interface NetKillcamMetaSnapshot {
  killerCallsign: string;
  killerTeam: TeamSide;
  victimCallsign: string;
  weaponName: string;
  headshot: boolean;
  wallbang: boolean;
  distanceM: number;
  killerPos: [number, number, number];
  victimPos: [number, number, number];
}

export interface NetPeerPosePacket {
  type: 'peer_pose';
  peerId: string;
  seq: number;
  timeMs: number;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  pitchRad: number;
  crouched: boolean;
  prone: boolean;
  leanDir: -1 | 0 | 1;
  alive: boolean;
  hp: number;
  animState: string;
  weaponId: WeaponId;
}

export interface NetWorldSnapshotPacket {
  type: 'world_snapshot';
  hostTimeMs: number;
  phase: MatchPhase;
  roundNumber: number;
  attackerScore: number;
  defenderScore: number;
  phaseTimeRemainingSec: number;
  defuserPlanted: boolean;
  defuserSite: 'A' | 'B' | null;
  defuserPos: [number, number, number] | null;
  roundWinner?: TeamSide | null;
  roundWinReason?: string | null;
  matchWinner?: TeamSide | null;
  sidesSwapped?: boolean;
  killcamMeta?: NetKillcamMetaSnapshot | null;
  ackSeqByPeer: Record<string, number>;
  authPosByPeer: Record<string, [number, number, number]>;
  bots: NetBotSnapshot[];
  roster?: NetRosterEntrySnapshot[];
  killfeed?: NetKillfeedSnapshot[];
}

export interface NetFireShotPacket {
  type: 'fire_shot';
  shotId: string;
  shooterPeerId: string;
  clientTimeMs: number;
  weaponId: WeaponId;
  barrel?: BarrelId;
  origin: [number, number, number];
  dir: [number, number, number];
  maxWorldDistM: number;
  simulatedLatencyMs?: number;
  isMelee?: boolean;
}

export interface NetHitConfirmPacket {
  type: 'hit_confirm';
  shotId: string;
  shooterPeerId: string;
  victimId: string;
  victimIsPeer: boolean;
  zone: HitZone;
  damage: number;
  killed: boolean;
  wallbang?: boolean;
  rewoundMs: number;
  requestedRewindMs: number;
  clamped: boolean;
  hitPoint: [number, number, number];
  weaponName: string;
}

export interface NetDestructionPacket {
  type: 'destruction_event';
  eventId: string;
  originPeerId: string;
  kind:
    | 'soft_wall_bullet'
    | 'soft_wall_melee'
    | 'soft_wall_breach'
    | 'soft_wall_reinforce'
    | 'barricade_damage'
    | 'barricade_melee'
    | 'barricade_destroy'
    | 'vertical_floor'
    | 'hatch_destroy'
    | 'hatch_reinforce'
    | 'glass_shatter'
    | 'shootable_light'
    | 'cctv_destroy';
  targetId: string;
  pos?: [number, number, number];
  radiusM?: number;
  dir?: [number, number, number];
  piercesReinforcement?: boolean;
}

export interface NetLobbyHelloPacket {
  type: 'lobby_hello';
  member: PeerLobbyMember;
  isUpdate?: boolean;
}

export interface NetLobbyStatePacket {
  type: 'lobby_state';
  hostPeerId: string;
  roomCode: string;
  config: P2pLobbyConfig;
  members: PeerLobbyMember[];
  matchStarted: boolean;
}

export interface NetMatchLaunchPacket {
  type: 'match_launch';
  config: P2pLobbyConfig;
  members: PeerLobbyMember[];
}

export interface NetObjectiveActionPacket {
  type: 'objective_action';
  action: 'defuser_plant' | 'defuser_disarm';
  siteId?: 'A' | 'B';
  pos: [number, number, number];
}

export interface NetRadialBlastPacket {
  type: 'radial_blast';
  blastId: string;
  attackerPeerId: string;
  origin: [number, number, number];
  radiusM: number;
  maxDamage: number;
  weaponName: string;
}

export interface NetPingPacket {
  type: 'ping_req' | 'ping_res';
  pingId: number;
  sentAtMs: number;
}

export type P2pPacket =
  | NetLobbyHelloPacket
  | NetLobbyStatePacket
  | NetMatchLaunchPacket
  | NetPeerPosePacket
  | NetWorldSnapshotPacket
  | NetFireShotPacket
  | NetHitConfirmPacket
  | NetDestructionPacket
  | NetObjectiveActionPacket
  | NetRadialBlastPacket
  | NetPingPacket;

export interface P2pSessionSnapshot {
  connected: boolean;
  roomCode: string | null;
  transport: P2pTransportMode;
  localPeerId: string;
  hostPeerId: string | null;
  isHost: boolean;
  matchStarted: boolean;
  config: P2pLobbyConfig;
  members: PeerLobbyMember[];
  webrtcConnectionsOpen: number;
  dataChannelsOpen: number;
  packetsSent: number;
  packetsReceived: number;
  statusMessage: string;
}

export interface P2pSessionCallbacks {
  onPacket: (packet: P2pPacket, fromPeerId: string) => void;
  onPeerConnected?: (peerId: string) => void;
  onPeerDisconnected?: (peerId: string) => void;
  onStateChanged?: (snapshot: P2pSessionSnapshot) => void;
}

interface SignalEnvelope {
  roomCode: string;
  from: string;
  to?: string;
  kind: 'announce' | 'announce_ack' | 'offer' | 'answer' | 'ice' | 'leave';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

interface LocalRtcPeer {
  peerId: string;
  pc: RTCPeerConnection;
  eventsChannel: RTCDataChannel | null;
  stateChannel: RTCDataChannel | null;
  connectedNotified: boolean;
  pendingIce: RTCIceCandidateInit[];
}

declare global {
  interface Window {
    __SUPERSTRIKE_SIGNAL_BRIDGE__?: {
      publish: (roomCode: string, payload: unknown) => void;
      subscribe: (roomCode: string, handler: (payload: unknown) => void) => () => void;
    };
  }
}

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `STRK-${suffix}`;
}

export function normalizeRoomCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return generateRoomCode();
  if (cleaned.startsWith('STRK-')) return cleaned.slice(0, 9);
  return `STRK-${cleaned.slice(0, 4)}`;
}

export function detectDefaultP2pTransport(): P2pTransportMode {
  if (typeof window === 'undefined') return 'local_webrtc';
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
    return 'local_webrtc';
  }
  return 'nostr';
}

function makeLocalPeerId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = (Date.now() & 0xffff).toString(36);
  return `p_${ts}_${rand}`;
}

/**
 * Serverless WebRTC P2P Session Manager:
 * - `nostr`: Uses `trystero` (`@trystero-p2p/nostr`) with public STUN for zero-backend Internet P2P on GitHub Pages.
 * - `local_webrtc`: Uses real browser `RTCPeerConnection` + dual `RTCDataChannel`s (`events` reliable + `state` unordered/unreliable)
 *   signaled over `BroadcastChannel` (or optional test signaling bridge) for instant, zero-external-request WebRTC verification.
 */
export class P2pSessionManager {
  private readonly callbacks: P2pSessionCallbacks;
  private localPeerId = makeLocalPeerId();
  private roomCode: string | null = null;
  private transport: P2pTransportMode = detectDefaultP2pTransport();
  private isHost = false;
  private hostPeerId: string | null = null;
  private matchStarted = false;
  private statusMessage = 'OFFLINE — CREATE OR JOIN A ROOM CODE';

  private config: P2pLobbyConfig = {
    mapId: 'killbox_maze',
    sitePairIndex: 0,
    mode: 'ffa',
    fillWithBots: true,
  };

  private readonly members = new Map<string, PeerLobbyMember>();
  private readonly rttByPeer = new Map<string, number>();
  private pingSeq = 0;
  private readonly pendingPings = new Map<number, { peerId: string; sentAt: number }>();
  private pingIntervalId: number | null = null;
  private announceIntervalId: number | null = null;

  private packetsSent = 0;
  private packetsReceived = 0;

  // Trystero (nostr) transport state
  private trysteroRoom: Room | null = null;
  private trysteroSendEvent: ((data: string, opts?: { target?: string | string[] | null }) => Promise<void>) | null = null;
  private trysteroSendState: ((data: string, opts?: { target?: string | string[] | null }) => Promise<void>) | null = null;

  // Local real RTCPeerConnection transport state
  private broadcastChannel: BroadcastChannel | null = null;
  private bridgeUnsub: (() => void) | null = null;
  private readonly localRtcPeers = new Map<string, LocalRtcPeer>();

  constructor(callbacks: P2pSessionCallbacks) {
    this.callbacks = callbacks;
  }

  public getLocalPeerId(): string {
    return this.localPeerId;
  }

  public getIsHost(): boolean {
    return this.isHost;
  }

  public isConnected(): boolean {
    return this.roomCode !== null;
  }

  public getRoomCode(): string | null {
    return this.roomCode;
  }

  public getPeerRttMs(peerId: string): number {
    if (peerId === this.localPeerId) return 0;
    return this.rttByPeer.get(peerId) ?? 20;
  }

  public getLobbyConfig(): P2pLobbyConfig {
    return { ...this.config };
  }

  public getMembers(): PeerLobbyMember[] {
    let atkIdx = 0;
    let defIdx = 0;
    const isCoopTraining = this.config.mode === 'training_grounds';
    return Array.from(this.members.values()).map((m) => {
      const effectiveTeam: TeamSide = isCoopTraining ? 'attacker' : m.team;
      const computedSlotId =
        this.isHost || !m.slotId
          ? effectiveTeam === 'attacker'
            ? `atk_${atkIdx++}`
            : `def_${defIdx++}`
          : m.slotId;
      return {
        ...m,
        slotId: computedSlotId,
        rttMs: m.peerId === this.localPeerId ? 0 : Math.round(this.rttByPeer.get(m.peerId) ?? m.rttMs),
      };
    });
  }

  public createRoom(
    localProfile: { callsign: string; team: TeamSide; operatorId: OperatorId },
    options?: { roomCode?: string; transport?: P2pTransportMode; config?: Partial<P2pLobbyConfig> },
  ): string {
    this.leaveRoom();
    const code = options?.roomCode ? normalizeRoomCode(options.roomCode) : generateRoomCode();
    this.transport = options?.transport ?? detectDefaultP2pTransport();
    this.roomCode = code;
    this.isHost = true;
    this.hostPeerId = this.localPeerId;
    this.matchStarted = false;
    if (options?.config) {
      this.config = { ...this.config, ...options.config };
    }

    this.members.clear();
    this.members.set(this.localPeerId, {
      peerId: this.localPeerId,
      callsign: localProfile.callsign,
      team: localProfile.team,
      operatorId: localProfile.operatorId,
      isHost: true,
      ready: true,
      rttMs: 0,
    });

    this.statusMessage = `HOSTING ${code} (${this.transport === 'nostr' ? 'WEBRTC NOSTR' : 'LOCAL WEBRTC'})`;
    this.startTransport(code);
    this.emitStateChanged();
    return code;
  }

  public joinRoomByCode(
    rawCode: string,
    localProfile: { callsign: string; team: TeamSide; operatorId: OperatorId },
    options?: { transport?: P2pTransportMode },
  ): string {
    this.leaveRoom();
    const code = normalizeRoomCode(rawCode);
    this.transport = options?.transport ?? detectDefaultP2pTransport();
    this.roomCode = code;
    this.isHost = false;
    this.hostPeerId = null;
    this.matchStarted = false;

    this.members.clear();
    this.members.set(this.localPeerId, {
      peerId: this.localPeerId,
      callsign: localProfile.callsign,
      team: localProfile.team,
      operatorId: localProfile.operatorId,
      isHost: false,
      ready: true,
      rttMs: 0,
    });

    this.statusMessage = `CONNECTING TO ${code} (${this.transport === 'nostr' ? 'WEBRTC NOSTR' : 'LOCAL WEBRTC'})...`;
    this.startTransport(code);
    this.emitStateChanged();
    return code;
  }

  public updateLocalMember(
    patch: Partial<Pick<PeerLobbyMember, 'callsign' | 'team' | 'operatorId' | 'ready' | 'slotId'>>,
  ): void {
    const me = this.members.get(this.localPeerId);
    if (!me) return;
    Object.assign(me, patch);
    if (this.isHost) {
      this.broadcastLobbyState();
    } else {
      this.sendReliable({ type: 'lobby_hello', member: { ...me }, isUpdate: true });
    }
    this.emitStateChanged();
  }

  /**
   * Atomically flips every connected P2P peer's team, canonical slotId (`atk_i` <-> `def_i`),
   * and side-appropriate operator/callsign on Halftime Side Swap, broadcasting updated `lobby_state`
   * so Host hit evaluation, Client optimistic hits, and AI bot targeting stay 100% consistent after Round 3.
   */
  public swapAllMemberTeams(): void {
    for (const m of this.members.values()) {
      const nextTeam: TeamSide = m.team === 'attacker' ? 'defender' : 'attacker';
      m.team = nextTeam;
      if (m.slotId) {
        const idx = m.slotId.split('_')[1] ?? '0';
        m.slotId = `${nextTeam === 'attacker' ? 'atk' : 'def'}_${idx}`;
      }
      m.operatorId = nextTeam === 'attacker' ? 'vulcan' : 'volt';
      if (m.callsign === 'VULCAN' || m.callsign === 'VOLT') {
        m.callsign = nextTeam === 'attacker' ? 'VULCAN' : 'VOLT';
      }
    }
    if (this.isHost) {
      this.broadcastLobbyState();
    }
    this.emitStateChanged();
  }

  public updateLobbyConfig(patch: Partial<P2pLobbyConfig>): void {
    if (!this.isHost) return;
    this.config = { ...this.config, ...patch };
    this.broadcastLobbyState();
    this.emitStateChanged();
  }

  public setMatchStarted(started: boolean): void {
    this.matchStarted = started;
    if (this.isHost) {
      this.broadcastLobbyState();
    }
    this.emitStateChanged();
  }

  public broadcastLobbyState(targetPeerId?: string): void {
    if (!this.isHost || !this.roomCode) return;
    const pkt: NetLobbyStatePacket = {
      type: 'lobby_state',
      hostPeerId: this.localPeerId,
      roomCode: this.roomCode,
      config: { ...this.config },
      members: this.getMembers(),
      matchStarted: this.matchStarted,
    };
    this.sendReliable(pkt, targetPeerId);
  }

  public sendReliable(packet: P2pPacket, targetPeerId?: string): void {
    if (!this.roomCode) return;
    const json = JSON.stringify(packet);
    if (this.transport === 'nostr') {
      if (this.trysteroSendEvent) {
        this.packetsSent += 1;
        void this.trysteroSendEvent(json, targetPeerId ? { target: targetPeerId } : undefined).catch(() => {});
      }
      return;
    }

    const targets = targetPeerId
      ? [this.localRtcPeers.get(targetPeerId)].filter((p): p is LocalRtcPeer => Boolean(p))
      : Array.from(this.localRtcPeers.values());
    for (const peer of targets) {
      if (peer.eventsChannel && peer.eventsChannel.readyState === 'open') {
        try {
          peer.eventsChannel.send(json);
          this.packetsSent += 1;
        } catch {
          // Ignore transient closing data channel
        }
      }
    }
  }

  public sendUnreliableState(packet: P2pPacket, targetPeerId?: string): void {
    if (!this.roomCode) return;
    const json = JSON.stringify(packet);
    if (this.transport === 'nostr') {
      if (this.trysteroSendState) {
        this.packetsSent += 1;
        void this.trysteroSendState(json, targetPeerId ? { target: targetPeerId } : undefined).catch(() => {});
      }
      return;
    }

    const targets = targetPeerId
      ? [this.localRtcPeers.get(targetPeerId)].filter((p): p is LocalRtcPeer => Boolean(p))
      : Array.from(this.localRtcPeers.values());
    for (const peer of targets) {
      const ch =
        peer.stateChannel && peer.stateChannel.readyState === 'open'
          ? peer.stateChannel
          : peer.eventsChannel && peer.eventsChannel.readyState === 'open'
            ? peer.eventsChannel
            : null;
      if (ch) {
        try {
          ch.send(json);
          this.packetsSent += 1;
        } catch {
          // Ignore transient closing data channel
        }
      }
    }
  }

  public leaveRoom(): void {
    if (this.pingIntervalId !== null) {
      globalThis.clearInterval(this.pingIntervalId);
      this.pingIntervalId = null;
    }
    if (this.announceIntervalId !== null) {
      globalThis.clearInterval(this.announceIntervalId);
      this.announceIntervalId = null;
    }

    if (this.roomCode && this.transport === 'local_webrtc') {
      this.postSignal({ roomCode: this.roomCode, from: this.localPeerId, kind: 'leave' });
    }

    if (this.trysteroRoom) {
      void this.trysteroRoom.leave().catch(() => {});
      this.trysteroRoom = null;
      this.trysteroSendEvent = null;
      this.trysteroSendState = null;
    }

    if (this.broadcastChannel) {
      this.broadcastChannel.close();
      this.broadcastChannel = null;
    }
    if (this.bridgeUnsub) {
      this.bridgeUnsub();
      this.bridgeUnsub = null;
    }

    for (const peer of this.localRtcPeers.values()) {
      try {
        peer.eventsChannel?.close();
        peer.stateChannel?.close();
        peer.pc.close();
      } catch {
        // ignore close errors
      }
    }
    this.localRtcPeers.clear();
    this.members.clear();
    this.rttByPeer.clear();
    this.pendingPings.clear();

    this.roomCode = null;
    this.isHost = false;
    this.hostPeerId = null;
    this.matchStarted = false;
    this.statusMessage = 'OFFLINE — CREATE OR JOIN A ROOM CODE';
    this.emitStateChanged();
  }

  public getSnapshot(): P2pSessionSnapshot {
    let rtcOpen = 0;
    let dcOpen = 0;
    if (this.transport === 'local_webrtc') {
      for (const peer of this.localRtcPeers.values()) {
        if (peer.pc.connectionState === 'connected' || peer.pc.iceConnectionState === 'connected' || peer.pc.iceConnectionState === 'completed') {
          rtcOpen += 1;
        }
        if (peer.eventsChannel?.readyState === 'open') dcOpen += 1;
        if (peer.stateChannel?.readyState === 'open') dcOpen += 1;
      }
    } else if (this.trysteroRoom) {
      const peers = this.trysteroRoom.getPeers();
      const ids = Object.keys(peers);
      rtcOpen = ids.length;
      dcOpen = ids.length * 2;
    }

    return {
      connected: this.roomCode !== null,
      roomCode: this.roomCode,
      transport: this.transport,
      localPeerId: this.localPeerId,
      hostPeerId: this.hostPeerId,
      isHost: this.isHost,
      matchStarted: this.matchStarted,
      config: { ...this.config },
      members: this.getMembers(),
      webrtcConnectionsOpen: rtcOpen,
      dataChannelsOpen: dcOpen,
      packetsSent: this.packetsSent,
      packetsReceived: this.packetsReceived,
      statusMessage: this.statusMessage,
    };
  }

  private startTransport(roomCode: string): void {
    if (this.transport === 'nostr') {
      this.startNostrTrystero(roomCode);
    } else {
      this.startLocalWebRtc(roomCode);
    }

    // Periodic RTT measurement across connected WebRTC peers
    this.pingIntervalId = globalThis.setInterval(() => {
      if (!this.roomCode) return;
      const now = performance.now();
      for (const member of this.members.values()) {
        if (member.peerId === this.localPeerId) continue;
        const id = ++this.pingSeq;
        this.pendingPings.set(id, { peerId: member.peerId, sentAt: now });
        this.sendReliable({ type: 'ping_req', pingId: id, sentAtMs: now }, member.peerId);
      }
      // Trim stale ping entries
      for (const [id, entry] of this.pendingPings.entries()) {
        if (now - entry.sentAt > 5000) this.pendingPings.delete(id);
      }
    }, 1500) as unknown as number;
  }

  private startNostrTrystero(roomCode: string): void {
    const room = joinRoom(
      {
        appId: 'superstrike-cqb-v1',
        relayConfig: {
          urls: [
            'wss://offchain.pub',
            'wss://nos.lol',
            'wss://relay.primal.net',
            'wss://nostr.mom',
            'wss://relay.snort.social',
          ],
          redundancy: 3,
          warnOnRelayFailure: false,
        },
        rtcConfig: {
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        },
      },
      roomCode,
    );
    this.trysteroRoom = room;

    void room.getSelf().then((selfInfo) => {
      const prevId = this.localPeerId;
      if (selfInfo.peerId && selfInfo.peerId !== prevId) {
        const me = this.members.get(prevId);
        this.members.delete(prevId);
        this.localPeerId = selfInfo.peerId;
        if (this.isHost) this.hostPeerId = this.localPeerId;
        if (me) {
          me.peerId = this.localPeerId;
          this.members.set(this.localPeerId, me);
        }
        this.emitStateChanged();
      }
    }).catch(() => {});

    const evAction = room.makeAction<string>('ev');
    const stAction = room.makeAction<string>('st');
    this.trysteroSendEvent = evAction.send;
    this.trysteroSendState = stAction.send;

    evAction.onMessage((raw, ctx) => {
      this.handleRawIncoming(raw, ctx.peerId);
    });
    stAction.onMessage((raw, ctx) => {
      this.handleRawIncoming(raw, ctx.peerId);
    });

    room.onPeerJoin(({ peerId }) => {
      this.onPeerChannelReady(peerId);
    });
    room.onPeerLeave(({ peerId }) => {
      this.handlePeerDisconnected(peerId);
    });
    room.onError(() => {
      // Keep console clean on transient public relay hiccups
    });
  }

  private startLocalWebRtc(roomCode: string): void {
    const onSignal = (raw: unknown) => {
      const msg = raw as SignalEnvelope | null;
      if (!msg || msg.roomCode !== this.roomCode || msg.from === this.localPeerId) return;
      if (msg.to && msg.to !== this.localPeerId) return;
      void this.handleLocalSignal(msg);
    };

    if (typeof window !== 'undefined' && window.__SUPERSTRIKE_SIGNAL_BRIDGE__) {
      this.bridgeUnsub = window.__SUPERSTRIKE_SIGNAL_BRIDGE__.subscribe(roomCode, onSignal);
    } else if (typeof BroadcastChannel !== 'undefined') {
      this.broadcastChannel = new BroadcastChannel(`superstrike_rtc_sig_${roomCode}`);
      this.broadcastChannel.onmessage = (ev) => onSignal(ev.data);
    }

    const sendAnnounce = () => {
      if (!this.roomCode) return;
      this.postSignal({ roomCode: this.roomCode, from: this.localPeerId, kind: 'announce' });
    };
    sendAnnounce();
    this.announceIntervalId = globalThis.setInterval(() => {
      if (this.localRtcPeers.size === 0) {
        sendAnnounce();
      }
    }, 600) as unknown as number;
  }

  private postSignal(env: SignalEnvelope): void {
    if (typeof window !== 'undefined' && window.__SUPERSTRIKE_SIGNAL_BRIDGE__) {
      window.__SUPERSTRIKE_SIGNAL_BRIDGE__.publish(env.roomCode, env);
    } else if (this.broadcastChannel) {
      this.broadcastChannel.postMessage(env);
    }
  }

  private async handleLocalSignal(msg: SignalEnvelope): Promise<void> {
    if (!this.roomCode) return;
    const remoteId = msg.from;

    if (msg.kind === 'leave') {
      this.handlePeerDisconnected(remoteId);
      return;
    }

    if (msg.kind === 'announce' || msg.kind === 'announce_ack') {
      if (msg.kind === 'announce') {
        this.postSignal({
          roomCode: this.roomCode,
          from: this.localPeerId,
          to: remoteId,
          kind: 'announce_ack',
        });
      }
      if (!this.localRtcPeers.has(remoteId) && this.localPeerId < remoteId) {
        await this.initiateLocalOffer(remoteId);
      }
      return;
    }

    if (msg.kind === 'offer' && msg.sdp) {
      let peer = this.localRtcPeers.get(remoteId);
      if (peer) {
        peer.pc.close();
        this.localRtcPeers.delete(remoteId);
      }
      peer = this.createLocalRtcPeer(remoteId);
      peer.pc.ondatachannel = (ev) => {
        this.attachDataChannel(peer!, ev.channel);
      };
      await peer.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      await this.flushPendingIce(peer);
      const answer = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(answer);
      this.postSignal({
        roomCode: this.roomCode,
        from: this.localPeerId,
        to: remoteId,
        kind: 'answer',
        sdp: { type: answer.type, sdp: answer.sdp },
      });
      return;
    }

    if (msg.kind === 'answer' && msg.sdp) {
      const peer = this.localRtcPeers.get(remoteId);
      if (!peer) return;
      if (peer.pc.signalingState === 'have-local-offer') {
        await peer.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        await this.flushPendingIce(peer);
      }
      return;
    }

    if (msg.kind === 'ice' && msg.candidate) {
      const peer = this.localRtcPeers.get(remoteId);
      if (!peer) return;
      if (peer.pc.remoteDescription) {
        try {
          await peer.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
        } catch {
          // Ignore redundant ICE candidates
        }
      } else {
        peer.pendingIce.push(msg.candidate);
      }
    }
  }

  private async flushPendingIce(peer: LocalRtcPeer): Promise<void> {
    while (peer.pendingIce.length > 0) {
      const c = peer.pendingIce.shift()!;
      try {
        await peer.pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // Ignore stale ICE
      }
    }
  }

  private createLocalRtcPeer(remoteId: string): LocalRtcPeer {
    // Pure local loopback ICE (zero external STUN requests in local_webrtc mode!)
    const pc = new RTCPeerConnection({ iceServers: [] });
    const peer: LocalRtcPeer = {
      peerId: remoteId,
      pc,
      eventsChannel: null,
      stateChannel: null,
      connectedNotified: false,
      pendingIce: [],
    };
    this.localRtcPeers.set(remoteId, peer);

    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.roomCode) {
        this.postSignal({
          roomCode: this.roomCode,
          from: this.localPeerId,
          to: remoteId,
          kind: 'ice',
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed' || pc.connectionState === 'disconnected') {
        this.handlePeerDisconnected(remoteId);
      } else {
        this.emitStateChanged();
      }
    };

    return peer;
  }

  private async initiateLocalOffer(remoteId: string): Promise<void> {
    if (!this.roomCode) return;
    const peer = this.createLocalRtcPeer(remoteId);

    // Channel 1: Ordered, reliable channel for Lobby, Shots, Hit Confirmations, Destruction
    const eventsCh = peer.pc.createDataChannel('events', { ordered: true });
    this.attachDataChannel(peer, eventsCh);

    // Channel 2: Unordered, unreliable channel for 20 Hz Entity & Bot Pose Streams (zero HOL blocking!)
    const stateCh = peer.pc.createDataChannel('state', { ordered: false, maxRetransmits: 0 });
    this.attachDataChannel(peer, stateCh);

    const offer = await peer.pc.createOffer();
    await peer.pc.setLocalDescription(offer);
    this.postSignal({
      roomCode: this.roomCode,
      from: this.localPeerId,
      to: remoteId,
      kind: 'offer',
      sdp: { type: offer.type, sdp: offer.sdp },
    });
  }

  private attachDataChannel(peer: LocalRtcPeer, ch: RTCDataChannel): void {
    if (ch.label === 'events') peer.eventsChannel = ch;
    else if (ch.label === 'state') peer.stateChannel = ch;

    const handleOpen = () => {
      if (peer.eventsChannel?.readyState === 'open' && !peer.connectedNotified) {
        peer.connectedNotified = true;
        this.onPeerChannelReady(peer.peerId);
      }
      this.emitStateChanged();
    };
    ch.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        this.handleRawIncoming(ev.data, peer.peerId);
      }
    };
    ch.onclose = () => {
      this.emitStateChanged();
    };
    if (ch.readyState === 'open') {
      handleOpen();
    } else {
      ch.onopen = handleOpen;
    }
  }

  private onPeerChannelReady(peerId: string): void {
    this.statusMessage = `WEBRTC CONNECTED · ROOM ${this.roomCode} (${this.members.size + 1} PEERS)`;
    const me = this.members.get(this.localPeerId);
    if (me) {
      this.sendReliable({ type: 'lobby_hello', member: { ...me } }, peerId);
    }
    if (this.isHost) {
      this.broadcastLobbyState(peerId);
    }
    // Immediate initial RTT probe
    const pid = ++this.pingSeq;
    const now = performance.now();
    this.pendingPings.set(pid, { peerId, sentAt: now });
    this.sendReliable({ type: 'ping_req', pingId: pid, sentAtMs: now }, peerId);

    this.callbacks.onPeerConnected?.(peerId);
    this.emitStateChanged();
  }

  private handlePeerDisconnected(peerId: string): void {
    const localPeer = this.localRtcPeers.get(peerId);
    if (localPeer) {
      try {
        localPeer.eventsChannel?.close();
        localPeer.stateChannel?.close();
        localPeer.pc.close();
      } catch {
        // ignore
      }
      this.localRtcPeers.delete(peerId);
    }
    const had = this.members.delete(peerId);
    this.rttByPeer.delete(peerId);
    if (had) {
      if (this.isHost) this.broadcastLobbyState();
      this.callbacks.onPeerDisconnected?.(peerId);
      this.emitStateChanged();
    }
  }

  private handleRawIncoming(raw: string, fromPeerId: string): void {
    let packet: P2pPacket;
    try {
      packet = JSON.parse(raw) as P2pPacket;
    } catch {
      return;
    }
    if (!packet || typeof packet.type !== 'string') return;
    this.packetsReceived += 1;

    if (packet.type === 'ping_req') {
      if (!this.members.has(fromPeerId)) {
        const me = this.members.get(this.localPeerId);
        if (me) this.sendReliable({ type: 'lobby_hello', member: { ...me } }, fromPeerId);
      }
      this.sendReliable(
        { type: 'ping_res', pingId: packet.pingId, sentAtMs: packet.sentAtMs },
        fromPeerId,
      );
      return;
    }

    if (packet.type === 'ping_res') {
      const pending = this.pendingPings.get(packet.pingId);
      if (pending) {
        this.pendingPings.delete(packet.pingId);
        const rtt = Math.max(1, performance.now() - pending.sentAt);
        const prev = this.rttByPeer.get(fromPeerId);
        this.rttByPeer.set(fromPeerId, prev !== undefined ? prev * 0.65 + rtt * 0.35 : rtt);
        const m = this.members.get(fromPeerId);
        if (m) m.rttMs = Math.round(this.rttByPeer.get(fromPeerId) ?? rtt);
        this.emitStateChanged();
      }
      return;
    }

    if (packet.type === 'lobby_hello') {
      const incoming = { ...packet.member, peerId: fromPeerId };
      if (this.isHost) {
        // Host auto-balances joining client onto opposite team if 1v1 and both defaulted to attacker!
        const existing = this.members.get(fromPeerId);
        if (existing && !packet.isUpdate) {
          this.broadcastLobbyState(fromPeerId);
          return;
        }
        if (!existing && this.members.size === 1) {
          const hostMember = this.members.get(this.localPeerId);
          if (hostMember && hostMember.team === incoming.team) {
            incoming.team = hostMember.team === 'attacker' ? 'defender' : 'attacker';
            incoming.operatorId = incoming.team === 'attacker' ? 'vulcan' : 'volt';
            if (incoming.callsign === 'VULCAN' || incoming.callsign === 'VOLT') {
              incoming.callsign = incoming.team === 'attacker' ? 'VULCAN' : 'VOLT';
            }
          }
        }
        if (!incoming.slotId && existing?.slotId) {
          incoming.slotId = existing.slotId;
        }
        incoming.isHost = false;
        this.members.set(fromPeerId, incoming);
        this.statusMessage = `HOSTING ${this.roomCode} · ${this.members.size} PEERS READY`;
        this.broadcastLobbyState();
      } else {
        this.members.set(fromPeerId, incoming);
      }
      this.emitStateChanged();
      return;
    }

    if (packet.type === 'lobby_state') {
      if (!this.isHost) {
        this.hostPeerId = packet.hostPeerId;
        this.config = { ...packet.config };
        this.matchStarted = packet.matchStarted;
        const prevMe = this.members.get(this.localPeerId);
        this.members.clear();
        for (const m of packet.members) {
          this.members.set(m.peerId, { ...m });
        }
        if (prevMe && !this.members.has(this.localPeerId)) {
          // Host's initial lobby_state arrived before Host received our lobby_hello — preserve self and send hello now!
          this.members.set(this.localPeerId, prevMe);
          this.sendReliable({ type: 'lobby_hello', member: { ...prevMe } }, fromPeerId);
        }
        this.statusMessage = `JOINED ${packet.roomCode} · ${this.members.size} PEERS CONNECTED`;
        this.emitStateChanged();
      }
    }

    this.callbacks.onPacket(packet, fromPeerId);
  }

  private emitStateChanged(): void {
    this.callbacks.onStateChanged?.(this.getSnapshot());
  }
}

/**
 * Pure policy deciding whether tactical AI bots must be spawned for the active mode.
 * PvE Training Grounds ALWAYS spawns its 8 fortified Defender hostiles even when the 5v5
 * `fillWithBots` checkbox is unchecked in a Co-Op P2P lobby.
 */
export function shouldSpawnBotsForMatch(
  mode: GameMode,
  p2pConnected: boolean,
  fillWithBots: boolean,
): boolean {
  if (mode === 'sandbox') return false;
  if (mode === 'training_grounds') return true;
  return p2pConnected ? fillWithBots : true;
}

/**
 * Computes the exact set of roster `slotId`s occupied by connected human players so
 * `TacticalBotManager` never spawns a duplicate ghost bot on top of a same-team P2P peer
 * (e.g. Client = `atk_1` properly reserves Host's `atk_0` instead of double-reserving `atk_1`!).
 */
export function computeReservedHumanSlotIds(
  localSlotId: string | undefined,
  members: ReadonlyArray<Pick<PeerLobbyMember, 'peerId' | 'team' | 'slotId'>>,
  localPeerId?: string,
): Set<string> {
  const reserved = new Set<string>();
  if (localSlotId) reserved.add(localSlotId);
  for (const m of members) {
    if (m.slotId) {
      reserved.add(m.slotId);
    }
  }
  // Fallback for any peer without an explicit slotId: pick the lowest unreserved slot on their team
  for (const m of members) {
    if (m.slotId || (localPeerId && m.peerId === localPeerId)) continue;
    const prefix = m.team === 'attacker' ? 'atk' : 'def';
    let idx = 0;
    while (reserved.has(`${prefix}_${idx}`)) idx += 1;
    reserved.add(`${prefix}_${idx}`);
  }
  return reserved;
}
