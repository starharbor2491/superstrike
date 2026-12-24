import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Ray } from '@babylonjs/core/Culling/ray';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { TacticalOperatorRig, type OperatorAnimState } from '../operators/operatorRig';
import { OPERATORS, type OperatorId, type TeamSide } from '../operators/operatorRoster';
import { WEAPONS, type BarrelId, type WeaponId, type WeaponLoadout } from '../weapons/weaponData';
import { computeBallisticDamage, type HitZone } from '../weapons/ballisticsMath';
import { resolvePenetrationStep, type SurfaceMaterialId } from '../destruction/materials';
import type { TacticalMapWorld } from '../maps/mapTypes';
import type { BotCombatTarget } from '../ai/tacticalBotController';
import {
  ClientPredictionBuffer,
  DEFAULT_INTERP_DELAY_MS,
  EntityInterpolator,
  LagCompensationHistory,
} from './lagCompensation';
import {
  P2pSessionManager,
  type NetBotSnapshot,
  type NetDestructionPacket,
  type NetFireShotPacket,
  type NetHitConfirmPacket,
  type NetKillcamMetaSnapshot,
  type NetKillfeedSnapshot,
  type NetMatchLaunchPacket,
  type NetObjectiveActionPacket,
  type NetPeerPosePacket,
  type NetRadialBlastPacket,
  type NetRosterEntrySnapshot,
  type NetWorldSnapshotPacket,
  type P2pLobbyConfig,
  type P2pPacket,
  type P2pSessionSnapshot,
  type P2pTransportMode,
  type PeerLobbyMember,
} from './p2pSession';

interface RemotePeerAvatar {
  peerId: string;
  slotId?: string;
  callsign: string;
  team: TeamSide;
  operatorId: OperatorId;
  hp: number;
  maxHp: number;
  alive: boolean;
  killedAtMs: number;
  weaponId: WeaponId;
  footPos: Vector3;
  /** Host-validated authoritative foot position & pose corresponding to `lastSeq` (never lags behind by 85ms interp delay!). */
  latestAuthoritativePos: Vector3;
  latestAuthoritativeYaw: number;
  latestAuthoritativePitch: number;
  latestAuthoritativeCrouched: boolean;
  latestAuthoritativeProne: boolean;
  latestAuthoritativeLeanDir: -1 | 0 | 1;
  /** Set true on Host TDM respawn / round reset until the Client sends its first alive post-spawn pose. */
  awaitingRespawnPose: boolean;
  lastPoseRxTimeMs: number;
  yawRad: number;
  pitchRad: number;
  crouched: boolean;
  prone: boolean;
  leanDir: -1 | 0 | 1;
  animState: OperatorAnimState;
  lastSeq: number;
  poseUpdatesReceived: number;
  root: TransformNode;
  headMesh: Mesh;
  torsoMesh: Mesh;
  legsMesh: Mesh;
  rig: TacticalOperatorRig | null;
}

export interface NetSyncCallbacks {
  getLocalPlayerState: () => {
    footPos: Vector3;
    eyePos: Vector3;
    yawRad: number;
    pitchRad: number;
    crouched: boolean;
    prone: boolean;
    leanDir: -1 | 0 | 1;
    alive: boolean;
    hp: number;
    team: TeamSide;
    operatorId: OperatorId;
    callsign: string;
    weaponId: WeaponId;
    animState: OperatorAnimState;
  };
  getMatchHostSnapshot: () => {
    phase: NetWorldSnapshotPacket['phase'];
    roundNumber: number;
    attackerScore: number;
    defenderScore: number;
    phaseTimeRemainingSec: number;
    defuserPlanted: boolean;
    defuserSite: 'A' | 'B' | null;
    defuserPos: [number, number, number] | null;
    roundWinner: TeamSide | null;
    roundWinReason: string | null;
    matchWinner: TeamSide | null;
    sidesSwapped: boolean;
    killcamMeta: NetKillcamMetaSnapshot | null;
    roster: NetRosterEntrySnapshot[];
    killfeed: NetKillfeedSnapshot[];
  };
  getBotSnapshotsForNet: () => NetBotSnapshot[];
  applyBotSnapshotsFromHost: (bots: NetBotSnapshot[]) => void;
  applyMatchSnapshotFromHost: (pkt: NetWorldSnapshotPacket) => void;
  onApplyPredictionCorrection?: (rec: {
    correction: [number, number, number];
    snap: boolean;
    errorDistM: number;
  }) => void;
  onBotHitByPeer?: (params: {
    slotId: string;
    damage: number;
    zone: HitZone;
    impulseDir: Vector3;
    distanceM: number;
    killerPeerId: string;
    killerCallsign: string;
    killerTeam: TeamSide;
    weaponName: string;
    killerPos: Vector3;
  }) => { hp: number; killed: boolean } | null;
  onBotHitConfirmOnClient?: (hit: NetHitConfirmPacket) => void;
  onRemotePeerEliminatedOnHost?: (params: {
    killerPeerId: string;
    killerCallsign: string;
    killerTeam: TeamSide;
    victimPeerId: string;
    victimSlotId?: string;
    victimCallsign: string;
    victimTeam: TeamSide;
    weaponName: string;
    headshot: boolean;
    wallbang?: boolean;
    distanceM: number;
  }) => void;
  onSpawnPeerRagdoll?: (params: {
    peerId: string;
    footPosition: Vector3;
    yawRad: number;
    team: TeamSide;
    visualRig?: TacticalOperatorRig | null;
    hitZone: HitZone;
    impulseDir: Vector3;
  }) => void;
  onRemotePeerHealthChanged?: (slotId: string, hp: number, alive: boolean) => void;
  onRemoteObjectiveAction?: (params: {
    fromPeerId: string;
    slotId: string;
    callsign: string;
    team: TeamSide;
    alive: boolean;
    peerPos: Vector3;
    packet: NetObjectiveActionPacket;
  }) => void;
  onRemoteCctvDestroyed?: (cctvId: string) => void;
  onMatchLaunchReceived: (pkt: NetMatchLaunchPacket) => void;
  onLocalPlayerHitByPeer: (hit: NetHitConfirmPacket) => void;
  onHitConfirmReceived: (hit: NetHitConfirmPacket) => void;
  onRemoteDestructionApplied: (pkt: NetDestructionPacket) => void;
  onLobbyStateChanged?: (snap: P2pSessionSnapshot) => void;
  onVisualChanged?: () => void;
}

export interface P2pNetTelemetry {
  session: P2pSessionSnapshot;
  remotePeers: Array<{
    peerId: string;
    callsign: string;
    team: TeamSide;
    operatorId: OperatorId;
    hp: number;
    alive: boolean;
    pos: [number, number, number];
    yawRad: number;
    poseUpdatesReceived: number;
  }>;
  hitConfirmationsSent: number;
  hitConfirmationsReceived: number;
  lastHitConfirm: NetHitConfirmPacket | null;
  destructionEventsSent: number;
  destructionEventsReceived: number;
  reconciliationsPerformed: number;
  reconciliationsApplied: number;
  lastReconciliationErrorM: number;
}

/**
 * Host-Authoritative WebRTC P2P Simulation Sync Engine:
 * - Client-side movement prediction + Host reconciliation (`ClientPredictionBuffer`).
 * - Smooth 85 ms remote entity interpolation (`EntityInterpolator`).
 * - Host-side lag-compensated hit rewind (`LagCompensationHistory`, strictly capped at 250 ms).
 * - Destruction event replication across Soft Walls, Barricades, Hatches, and Glass.
 * - Remote 3P operator avatars with Thin-Instanced firearm sharing (`externalWeaponManaged: true`).
 */
export class P2pNetSync {
  private readonly scene: Scene;
  private readonly assetRegistry?: TacticalAssetRegistry;
  private readonly callbacks: NetSyncCallbacks;

  public readonly session: P2pSessionManager;
  public readonly lagComp = new LagCompensationHistory();
  public readonly prediction = new ClientPredictionBuffer();
  public readonly interpolator = new EntityInterpolator(DEFAULT_INTERP_DELAY_MS);

  private mapWorld: TacticalMapWorld;
  private readonly remotePeers = new Map<string, RemotePeerAvatar>();
  private readonly seenDestructionIds = new Set<string>();
  private readonly extraWeaponTransforms: Array<{ team: TeamSide; worldMat: Matrix; footPos: Vector3 }> = [];

  private sendAccumSec = 0;
  private shotSeq = 0;
  private destructionSeq = 0;
  private hitConfirmationsSent = 0;
  private hitConfirmationsReceived = 0;
  private lastHitConfirm: NetHitConfirmPacket | null = null;
  private destructionEventsSent = 0;
  private destructionEventsReceived = 0;
  private reconciliationsPerformed = 0;
  private reconciliationsApplied = 0;
  private lastReconciliationErrorM = 0;

  private readonly scratchMat = Matrix.Identity();

  constructor(
    scene: Scene,
    mapWorld: TacticalMapWorld,
    assetRegistry: TacticalAssetRegistry | undefined,
    callbacks: NetSyncCallbacks,
  ) {
    this.scene = scene;
    this.mapWorld = mapWorld;
    this.assetRegistry = assetRegistry;
    this.callbacks = callbacks;

    this.session = new P2pSessionManager({
      onPacket: (pkt, fromPeerId) => this.handleIncomingPacket(pkt, fromPeerId),
      onPeerConnected: () => {
        this.syncRemotePeerAvatarsFromRoster();
      },
      onPeerDisconnected: (peerId) => {
        this.removeRemotePeerAvatar(peerId);
        this.lagComp.removeEntity(peerId);
        this.interpolator.removeEntity(peerId);
      },
      onStateChanged: (snap) => {
        this.syncRemotePeerAvatarsFromRoster();
        this.callbacks.onLobbyStateChanged?.(snap);
      },
    });
  }

  public setMapWorld(mapWorld: TacticalMapWorld): void {
    this.mapWorld = mapWorld;
    this.seenDestructionIds.clear();
  }

  public resetRoundPeers(): void {
    for (const p of this.remotePeers.values()) {
      p.killedAtMs = 0;
      p.alive = true;
      p.hp = p.maxHp;
      p.awaitingRespawnPose = true;
      p.lastPoseRxTimeMs = 0;
      this.syncRemoteAvatarTransform(p);
    }
  }

  /** Synchronizes Host-side RemotePeerAvatar revival cleanly when a TDM peer's 3.5s respawn timer finishes. */
  public respawnRemotePeerBySlotId(slotId: string): void {
    for (const p of this.remotePeers.values()) {
      if (p.slotId === slotId) {
        p.killedAtMs = 0;
        p.alive = true;
        p.hp = p.maxHp;
        p.awaitingRespawnPose = true;
        p.lastPoseRxTimeMs = 0;
        this.syncRemoteAvatarTransform(p);
        this.callbacks.onRemotePeerHealthChanged?.(p.slotId, p.hp, p.alive);
      }
    }
  }

  /** Sends a reliable Client -> Host objective action (Defuser Plant / Disarm) for Host validation. */
  public sendObjectiveAction(
    action: 'defuser_plant' | 'defuser_disarm',
    pos: Vector3,
    siteId?: 'A' | 'B',
  ): void {
    if (!this.session.isConnected() || this.session.getIsHost()) return;
    const pkt: NetObjectiveActionPacket = {
      type: 'objective_action',
      action,
      siteId,
      pos: [Number(pos.x.toFixed(2)), Number(pos.y.toFixed(2)), Number(pos.z.toFixed(2))],
    };
    this.session.sendReliable(pkt);
  }

  /**
   * Routes radial explosive splash damage (Frag, Impact, C4, Breach Charge, Claymore, Tripwire, HAMMER)
   * through Host-authoritative validation across BOTH enemy human P2P peers and live AI bots!
   */
  public broadcastRadialBlastDamage(params: {
    origin: Vector3;
    radiusM: number;
    maxDamage: number;
    weaponName: string;
  }): void {
    if (!this.session.isConnected()) return;
    const pkt: NetRadialBlastPacket = {
      type: 'radial_blast',
      blastId: `${this.session.getLocalPeerId()}_b_${++this.destructionSeq}`,
      attackerPeerId: this.session.getLocalPeerId(),
      origin: [
        Number(params.origin.x.toFixed(2)),
        Number(params.origin.y.toFixed(2)),
        Number(params.origin.z.toFixed(2)),
      ],
      radiusM: Number(params.radiusM.toFixed(2)),
      maxDamage: Math.round(params.maxDamage),
      weaponName: params.weaponName || 'EXPLOSIVE',
    };
    if (this.session.getIsHost()) {
      // Host already applied local bot splash via explosives.combinedBlastTargets; evaluate enemy human P2P peers!
      this.evaluateAuthoritativeRadialBlastOnHost(pkt, true);
    } else {
      this.session.sendReliable(pkt, this.session.getSnapshot().hostPeerId ?? undefined);
    }
  }

  /**
   * Host-authoritative damage entry when an AI bot hits a connected human P2P Client.
   * Deducts HP, triggers Havok ragdoll + elimination tracking on kill, and sends reliable `hit_confirm`.
   */
  public applyHostBotDamageToRemotePeer(params: {
    peerId: string;
    damage: number;
    zone: HitZone;
    killerSlotId: string;
    killerCallsign: string;
    killerTeam: TeamSide;
    weaponName: string;
    hitPoint: Vector3;
    impulseDir: Vector3;
    distanceM: number;
  }): { hp: number; killed: boolean } | null {
    if (!this.session.isConnected() || !this.session.getIsHost()) return null;
    const rem = this.remotePeers.get(params.peerId);
    if (!rem || !rem.alive || rem.team === params.killerTeam) return null;

    const nowMs = performance.now();
    rem.hp = Math.max(0, rem.hp - params.damage);
    // Derive kill strictly from remaining HP (matches local-player bot damage cap parity: 62 DMG headshot does NOT 1-tap full-HP human!)
    const killed = rem.hp <= 0;
    if (killed) {
      rem.hp = 0;
      rem.alive = false;
      rem.killedAtMs = nowMs;
      this.syncRemoteAvatarTransform(rem);
    }
    // Synchronize Host-authoritative HP/alive immediately into Host roundManager.roster for next world_snapshot!
    if (rem.slotId) {
      this.callbacks.onRemotePeerHealthChanged?.(rem.slotId, rem.hp, rem.alive);
    }
    if (killed) {
      this.callbacks.onSpawnPeerRagdoll?.({
        peerId: rem.peerId,
        footPosition: rem.footPos.clone(),
        yawRad: rem.yawRad,
        team: rem.team,
        visualRig: rem.rig,
        hitZone: params.zone,
        impulseDir: params.impulseDir.clone(),
      });
      this.callbacks.onRemotePeerEliminatedOnHost?.({
        killerPeerId: params.killerSlotId,
        killerCallsign: params.killerCallsign,
        killerTeam: params.killerTeam,
        victimPeerId: rem.peerId,
        victimSlotId: rem.slotId,
        victimCallsign: rem.callsign,
        victimTeam: rem.team,
        weaponName: params.weaponName,
        headshot: params.zone === 'head',
        distanceM: Number(params.distanceM.toFixed(1)),
      });
    }

    const confirm: NetHitConfirmPacket = {
      type: 'hit_confirm',
      shotId: `bot_${params.killerSlotId}_${++this.shotSeq}`,
      shooterPeerId: params.killerSlotId,
      victimId: rem.peerId,
      victimIsPeer: true,
      zone: params.zone,
      damage: params.damage,
      killed,
      rewoundMs: 0,
      requestedRewindMs: 0,
      clamped: false,
      hitPoint: [
        Number(params.hitPoint.x.toFixed(3)),
        Number(params.hitPoint.y.toFixed(3)),
        Number(params.hitPoint.z.toFixed(3)),
      ],
      weaponName: params.weaponName,
    };
    this.hitConfirmationsSent += 1;
    this.lastHitConfirm = confirm;
    this.session.sendReliable(confirm);
    return { hp: rem.hp, killed };
  }

  public createRoom(options?: {
    roomCode?: string;
    transport?: P2pTransportMode;
    config?: Partial<P2pLobbyConfig>;
  }): string {
    const local = this.callbacks.getLocalPlayerState();
    this.resetNetCounters();
    return this.session.createRoom(
      { callsign: local.callsign, team: local.team, operatorId: local.operatorId },
      options,
    );
  }

  public joinRoom(roomCode: string, options?: { transport?: P2pTransportMode }): string {
    const local = this.callbacks.getLocalPlayerState();
    this.resetNetCounters();
    return this.session.joinRoomByCode(
      roomCode,
      { callsign: local.callsign, team: local.team, operatorId: local.operatorId },
      options,
    );
  }

  public leaveRoom(): void {
    this.session.leaveRoom();
    this.clearAllRemotePeers();
    this.lagComp.clear();
    this.prediction.clear();
    this.interpolator.clear();
  }

  public launchMatchFromHost(): boolean {
    if (!this.session.isConnected() || !this.session.getIsHost()) return false;
    this.session.setMatchStarted(true);
    this.resetRoundPeers();
    const pkt: NetMatchLaunchPacket = {
      type: 'match_launch',
      config: this.session.getLobbyConfig(),
      members: this.session.getMembers(),
    };
    this.session.sendReliable(pkt);
    this.callbacks.onMatchLaunchReceived(pkt);
    return true;
  }

  public broadcastDestruction(
    kind: NetDestructionPacket['kind'],
    targetId: string,
    extra?: { pos?: Vector3; radiusM?: number; dir?: Vector3; piercesReinforcement?: boolean },
  ): void {
    if (!this.session.isConnected()) return;
    const eventId = `${this.session.getLocalPeerId()}_d_${++this.destructionSeq}`;
    this.seenDestructionIds.add(eventId);
    const pkt: NetDestructionPacket = {
      type: 'destruction_event',
      eventId,
      originPeerId: this.session.getLocalPeerId(),
      kind,
      targetId,
      pos: extra?.pos
        ? [Number(extra.pos.x.toFixed(2)), Number(extra.pos.y.toFixed(2)), Number(extra.pos.z.toFixed(2))]
        : undefined,
      radiusM: extra?.radiusM,
      dir: extra?.dir
        ? [Number(extra.dir.x.toFixed(3)), Number(extra.dir.y.toFixed(3)), Number(extra.dir.z.toFixed(3))]
        : undefined,
      piercesReinforcement: extra?.piercesReinforcement,
    };
    this.destructionEventsSent += 1;
    this.session.sendReliable(pkt);
  }

  /**
   * Sends a local player's fired ballistic ray to the authoritative Host for
   * server-side lag-compensated hit-rewind evaluation.
   */
  public sendLocalShotForLagComp(params: {
    origin: Vector3;
    dir: Vector3;
    weaponId: WeaponId;
    barrel?: BarrelId;
    maxWorldDistM: number;
    simulatedLatencyMs?: number;
    isMelee?: boolean;
  }): string | null {
    if (!this.session.isConnected()) return null;
    const shotId = `${this.session.getLocalPeerId()}_s_${++this.shotSeq}`;
    const pkt: NetFireShotPacket = {
      type: 'fire_shot',
      shotId,
      shooterPeerId: this.session.getLocalPeerId(),
      clientTimeMs: performance.now(),
      weaponId: params.weaponId,
      barrel: params.barrel,
      origin: [
        Number(params.origin.x.toFixed(3)),
        Number(params.origin.y.toFixed(3)),
        Number(params.origin.z.toFixed(3)),
      ],
      dir: [
        Number(params.dir.x.toFixed(4)),
        Number(params.dir.y.toFixed(4)),
        Number(params.dir.z.toFixed(4)),
      ],
      maxWorldDistM: Number(params.maxWorldDistM.toFixed(2)),
      simulatedLatencyMs: params.simulatedLatencyMs,
      isMelee: params.isMelee,
    };

    if (this.session.getIsHost()) {
      // Host evaluates immediately against historical pose buffer!
      this.evaluateAuthoritativeShotOnHost(pkt, this.session.getLocalPeerId());
    } else {
      this.session.sendReliable(pkt, this.session.getSnapshot().hostPeerId ?? undefined);
    }
    return shotId;
  }

  /**
   * Local instant visual feedback when player's local ray hits a remote peer hitbox.
   * Authoritative damage/kill is resolved by the Host via `fire_shot` -> `hit_confirm`!
   */
  public handleLocalBulletOnRemotePeer(
    mesh: AbstractMesh,
    zone: HitZone,
    damage: number,
  ): { targetId: string; killed: boolean } | null {
    if (!mesh.metadata?.isRemotePeer) return null;
    const peerId = mesh.metadata.peerId as string;
    const peer = this.remotePeers.get(peerId);
    if (!peer || !peer.alive) return null;
    const local = this.callbacks.getLocalPlayerState();
    if (peer.team === local.team) return null;
    // Optimistic client feedback only; Host confirms authoritative HP/death via hit_confirm
    const predictedKill = zone === 'head' || peer.hp - damage <= 0;
    return { targetId: peerId, killed: predictedKill };
  }

  public getRemotePeerBotTargets(): BotCombatTarget[] {
    const out: BotCombatTarget[] = [];
    for (const p of this.remotePeers.values()) {
      if (!p.alive) continue;
      out.push({
        id: p.peerId,
        team: p.team,
        callsign: p.callsign,
        footPos: p.footPos,
        eyePos: new Vector3(p.footPos.x, p.footPos.y + (p.crouched ? 1.05 : 1.56), p.footPos.z),
        alive: p.alive,
        isLocalPlayer: false,
      });
    }
    return out;
  }

  /**
   * Returns remote human peer weapon matrices so they piggyback on `TacticalBotManager`'s
   * existing 2 Thin-Instanced 3P firearm draw calls (ZERO extra weapon draw calls!).
   */
  public getExtraThinWeaponTransforms(): Array<{ team: TeamSide; worldMat: Matrix; footPos: Vector3 }> {
    this.extraWeaponTransforms.length = 0;
    for (const p of this.remotePeers.values()) {
      if (!p.alive || !p.rig) continue;
      if (p.rig.computeWeaponWorldMatrixToRef(this.scratchMat)) {
        this.extraWeaponTransforms.push({
          team: p.team,
          worldMat: this.scratchMat.clone(),
          footPos: p.root.position,
        });
      }
    }
    return this.extraWeaponTransforms;
  }

  public update(dt: number): void {
    if (!this.session.isConnected()) return;
    const nowMs = performance.now();
    const local = this.callbacks.getLocalPlayerState();

    // 1. Host records 60 Hz lag-compensation pose history for every entity (Local Host + Remote Peers + Bots)
    if (this.session.getIsHost()) {
      this.lagComp.recordPose(this.session.getLocalPeerId(), {
        timestampMs: nowMs,
        footX: local.footPos.x,
        footY: local.footPos.y,
        footZ: local.footPos.z,
        yawRad: local.yawRad,
        pitchRad: local.pitchRad,
        crouched: local.crouched,
        prone: local.prone,
        leanDir: local.leanDir,
        alive: local.alive,
      });
      for (const p of this.remotePeers.values()) {
        this.lagComp.recordPose(p.peerId, {
          timestampMs: nowMs,
          footX: p.latestAuthoritativePos.x,
          footY: p.latestAuthoritativePos.y,
          footZ: p.latestAuthoritativePos.z,
          yawRad: p.latestAuthoritativeYaw,
          pitchRad: p.latestAuthoritativePitch,
          crouched: p.latestAuthoritativeCrouched,
          prone: p.latestAuthoritativeProne,
          leanDir: p.latestAuthoritativeLeanDir,
          alive: p.alive,
        });
      }
      const bots = this.callbacks.getBotSnapshotsForNet();
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        this.lagComp.recordPose(b.slotId, {
          timestampMs: nowMs,
          footX: b.pos[0],
          footY: b.pos[1],
          footZ: b.pos[2],
          yawRad: b.yawRad,
          pitchRad: 0,
          crouched: b.animState === 'crouch',
          prone: false,
          leanDir: 0,
          alive: b.alive,
        });
      }
    }

    // 2. Smoothly interpolate all remote peer avatars every frame using live monotonic clock
    // CRITICAL P0-1 INVARIANT: On Host, `p.hp` and `p.alive` are strictly Host-authoritative and MUST NEVER
    // be overwritten by stale 85ms-delayed Client `peer_pose` interpolation samples!
    const isHost = this.session.getIsHost();
    for (const p of this.remotePeers.values()) {
      const sample = this.interpolator.sample(p.peerId, nowMs);
      if (sample) {
        const deathGuardActive = p.killedAtMs > 0 && nowMs - p.killedAtMs < 2000;
        p.footPos.set(sample.x, sample.y, sample.z);
        p.yawRad = sample.yawRad;
        p.pitchRad = sample.pitchRad;
        p.crouched = sample.crouched;
        p.prone = sample.prone;
        p.leanDir = sample.leanDir;
        if (!isHost) {
          p.alive = deathGuardActive ? false : sample.alive;
          p.hp = deathGuardActive ? 0 : sample.hp;
        }
        p.animState = (sample.animState as OperatorAnimState) || 'idle';
        this.syncRemoteAvatarTransform(p);
      }
    }

    // 3. 20 Hz Network Tick (Pose Broadcast + Host World Snapshot)
    this.sendAccumSec += dt;
    if (this.sendAccumSec >= 0.05) {
      this.sendAccumSec = 0;
      const seq = this.prediction.recordPredictedState(
        nowMs,
        local.footPos.x,
        local.footPos.y,
        local.footPos.z,
        local.yawRad,
      );
      const posePkt: NetPeerPosePacket = {
        type: 'peer_pose',
        peerId: this.session.getLocalPeerId(),
        seq,
        timeMs: nowMs,
        x: Number(local.footPos.x.toFixed(3)),
        y: Number(local.footPos.y.toFixed(3)),
        z: Number(local.footPos.z.toFixed(3)),
        yawRad: Number(local.yawRad.toFixed(4)),
        pitchRad: Number(local.pitchRad.toFixed(4)),
        crouched: local.crouched,
        prone: local.prone,
        leanDir: local.leanDir,
        alive: local.alive,
        hp: Math.round(local.hp),
        animState: local.animState,
        weaponId: local.weaponId,
      };
      this.session.sendUnreliableState(posePkt);

      if (this.session.getIsHost()) {
        const matchSnap = this.callbacks.getMatchHostSnapshot();
        const ackSeqByPeer: Record<string, number> = {};
        const authPosByPeer: Record<string, [number, number, number]> = {};
        for (const p of this.remotePeers.values()) {
          ackSeqByPeer[p.peerId] = p.lastSeq;
          // Pair ackSeq with Host-validated authoritative position AT lastSeq (never 85ms-delayed interp pos!)
          authPosByPeer[p.peerId] = [
            Number(p.latestAuthoritativePos.x.toFixed(3)),
            Number(p.latestAuthoritativePos.y.toFixed(3)),
            Number(p.latestAuthoritativePos.z.toFixed(3)),
          ];
        }
        const worldPkt: NetWorldSnapshotPacket = {
          type: 'world_snapshot',
          hostTimeMs: nowMs,
          phase: matchSnap.phase,
          roundNumber: matchSnap.roundNumber,
          attackerScore: matchSnap.attackerScore,
          defenderScore: matchSnap.defenderScore,
          phaseTimeRemainingSec: matchSnap.phaseTimeRemainingSec,
          defuserPlanted: matchSnap.defuserPlanted,
          defuserSite: matchSnap.defuserSite,
          defuserPos: matchSnap.defuserPos,
          roundWinner: matchSnap.roundWinner,
          roundWinReason: matchSnap.roundWinReason,
          matchWinner: matchSnap.matchWinner,
          sidesSwapped: matchSnap.sidesSwapped,
          killcamMeta: matchSnap.killcamMeta,
          ackSeqByPeer,
          authPosByPeer,
          bots: this.callbacks.getBotSnapshotsForNet(),
          roster: matchSnap.roster,
          killfeed: matchSnap.killfeed,
        };
        this.session.sendUnreliableState(worldPkt);
      }
    }
  }

  private handleIncomingPacket(packet: P2pPacket, fromPeerId: string): void {
    if (packet.type === 'lobby_state') {
      this.syncRemotePeerAvatarsFromRoster();
      return;
    }

    if (packet.type === 'match_launch') {
      this.session.setMatchStarted(true);
      this.resetRoundPeers();
      this.syncRemotePeerAvatarsFromRoster();
      this.callbacks.onMatchLaunchReceived(packet);
      return;
    }

    if (packet.type === 'peer_pose') {
      const avatar = this.ensureRemotePeerAvatar(fromPeerId);
      const nowMs = performance.now();
      const isHost = this.session.getIsHost();
      // P1-2: While awaiting a post-respawn / post-round-reset pose from a Client, ignore stale in-flight
      // `packet.alive === false` packets from the old death location so they never poison `latestAuthoritativePos`!
      if (isHost && avatar.awaitingRespawnPose && !packet.alive) {
        return;
      }
      const deathGuardActive = avatar.killedAtMs > 0 && nowMs - avatar.killedAtMs < 2000;
      if (!isHost && !packet.alive) {
        avatar.killedAtMs = 0;
      }
      // On Host, avatar.hp and avatar.alive are strictly Host-authoritative (never trust client-reported HP!)
      const effectiveAlive = isHost ? avatar.alive : deathGuardActive ? false : packet.alive;
      const effectiveHp = isHost ? avatar.hp : deathGuardActive ? 0 : packet.hp;
      const prevSeq = avatar.lastSeq;
      avatar.lastSeq = Math.max(avatar.lastSeq, packet.seq);
      avatar.poseUpdatesReceived += 1;
      avatar.weaponId = packet.weaponId;

      // Authoritative Host movement validation (accepts full legitimate sprint/vault/rappel speed with 0 rubberbanding,
      // while clamping out-of-bounds or illegal single-tick speed warps using sequence-based sim delta so lag spikes
      // cannot unlock multi-meter warp budgets!)
      let authX = packet.x;
      let authY = packet.y;
      let authZ = packet.z;
      let acceptedRespawnTeleport = false;
      if (isHost) {
        // Clamp to playable map envelope
        authX = Math.max(-36, Math.min(36, authX));
        authY = Math.max(-6, Math.min(14, authY));
        authZ = Math.max(-36, Math.min(36, authZ));
        if (avatar.awaitingRespawnPose && packet.alive) {
          // Unconditionally accept Client's first post-respawn alive spawn teleport without anti-warp rejection!
          avatar.awaitingRespawnPose = false;
          acceptedRespawnTeleport = true;
        } else {
          const hostPhase = this.callbacks.getMatchHostSnapshot().phase;
          const inActiveAction =
            this.session.getSnapshot().matchStarted &&
            (hostPhase === 'action_phase' || hostPhase === 'post_plant') &&
            avatar.lastPoseRxTimeMs > 0 &&
            avatar.poseUpdatesReceived > 1;
          if (inActiveAction) {
            const seqDelta = Math.max(1, packet.seq - prevSeq);
            const simDtSec = Math.max(0.05, Math.min(0.25, seqDelta * 0.05));
            const maxStepM = Math.max(0.70, 8.5 * simDtSec);
            const dx = authX - avatar.latestAuthoritativePos.x;
            const dz = authZ - avatar.latestAuthoritativePos.z;
            const horizDist = Math.hypot(dx, dz);
            if (horizDist > maxStepM) {
              if (horizDist > 1.8) {
                // Hard-reject illegal >1.8m single-tick teleport warp so repeated warped packets never advance Host authority
                authX = avatar.latestAuthoritativePos.x;
                authY = avatar.latestAuthoritativePos.y;
                authZ = avatar.latestAuthoritativePos.z;
              } else {
                const scale = maxStepM / horizDist;
                authX = avatar.latestAuthoritativePos.x + dx * scale;
                authZ = avatar.latestAuthoritativePos.z + dz * scale;
              }
            }
          }
        }
        avatar.latestAuthoritativePos.set(authX, authY, authZ);
        avatar.latestAuthoritativeYaw = packet.yawRad;
        avatar.latestAuthoritativePitch = packet.pitchRad;
        avatar.latestAuthoritativeCrouched = packet.crouched;
        avatar.latestAuthoritativeProne = packet.prone;
        avatar.latestAuthoritativeLeanDir = packet.leanDir;
        avatar.lastPoseRxTimeMs = nowMs;
      } else {
        avatar.latestAuthoritativePos.set(packet.x, packet.y, packet.z);
        avatar.latestAuthoritativeYaw = packet.yawRad;
        avatar.latestAuthoritativePitch = packet.pitchRad;
        avatar.latestAuthoritativeCrouched = packet.crouched;
        avatar.latestAuthoritativeProne = packet.prone;
        avatar.latestAuthoritativeLeanDir = packet.leanDir;
        avatar.lastPoseRxTimeMs = nowMs;
      }

      if (acceptedRespawnTeleport) {
        // Clear stale death-location interpolation history so respawned peer snaps cleanly at spawn!
        this.interpolator.removeEntity(fromPeerId);
        avatar.footPos.set(authX, authY, authZ);
        avatar.yawRad = packet.yawRad;
        this.syncRemoteAvatarTransform(avatar);
      }

      this.interpolator.pushSnapshot(fromPeerId, {
        serverTimeMs: nowMs,
        x: authX,
        y: authY,
        z: authZ,
        yawRad: packet.yawRad,
        pitchRad: packet.pitchRad,
        crouched: packet.crouched,
        prone: packet.prone,
        leanDir: packet.leanDir,
        alive: effectiveAlive,
        hp: effectiveHp,
        animState: packet.animState,
      });
      // Immediately seed position on first pose so avatar never stays at origin!
      if (avatar.poseUpdatesReceived === 1) {
        avatar.footPos.set(authX, authY, authZ);
        avatar.yawRad = packet.yawRad;
        if (!isHost) {
          avatar.alive = effectiveAlive;
          avatar.hp = effectiveHp;
        }
        this.syncRemoteAvatarTransform(avatar);
      }
      return;
    }

    if (packet.type === 'objective_action' && this.session.getIsHost()) {
      const rem = this.remotePeers.get(fromPeerId);
      if (rem) {
        this.callbacks.onRemoteObjectiveAction?.({
          fromPeerId,
          slotId: rem.slotId ?? '',
          callsign: rem.callsign,
          team: rem.team,
          alive: rem.alive,
          peerPos: rem.latestAuthoritativePos.clone(),
          packet,
        });
      }
      return;
    }

    if (packet.type === 'radial_blast' && this.session.getIsHost()) {
      this.evaluateAuthoritativeRadialBlastOnHost(packet, false);
      return;
    }

    if (packet.type === 'world_snapshot' && !this.session.getIsHost()) {
      const myId = this.session.getLocalPeerId();
      const ackSeq = packet.ackSeqByPeer[myId];
      const authPos = packet.authPosByPeer[myId];
      if (ackSeq && authPos) {
        const rec = this.prediction.reconcile(ackSeq, authPos[0], authPos[1], authPos[2]);
        this.reconciliationsPerformed += 1;
        this.lastReconciliationErrorM = rec.errorDistM;
        if (rec.errorDistM > 0.06) {
          this.reconciliationsApplied += 1;
          this.callbacks.onApplyPredictionCorrection?.({
            correction: rec.correction,
            snap: rec.snapped,
            errorDistM: rec.errorDistM,
          });
        }
      }
      this.callbacks.applyBotSnapshotsFromHost(packet.bots);
      this.callbacks.applyMatchSnapshotFromHost(packet);
      return;
    }

    if (packet.type === 'fire_shot' && this.session.getIsHost()) {
      this.evaluateAuthoritativeShotOnHost(packet, fromPeerId);
      return;
    }

    if (packet.type === 'hit_confirm') {
      this.hitConfirmationsReceived += 1;
      this.lastHitConfirm = packet;
      if (packet.victimIsPeer && packet.victimId === this.session.getLocalPeerId()) {
        this.callbacks.onLocalPlayerHitByPeer(packet);
      } else if (!packet.victimIsPeer && !this.session.getIsHost()) {
        this.callbacks.onBotHitConfirmOnClient?.(packet);
      }
      const rem = this.remotePeers.get(packet.victimId);
      if (rem) {
        const wasAlive = rem.alive;
        rem.hp = Math.max(0, rem.hp - packet.damage);
        if (packet.killed) {
          rem.alive = false;
          rem.killedAtMs = performance.now();
          this.syncRemoteAvatarTransform(rem);
          if (wasAlive) {
            const shooter = this.remotePeers.get(packet.shooterPeerId);
            const shooterPos = shooter?.footPos ?? this.callbacks.getLocalPlayerState().footPos;
            const impDir = rem.footPos.subtract(shooterPos);
            if (impDir.lengthSquared() < 1e-4) impDir.set(0, 0, -1);
            else impDir.normalize();
            this.callbacks.onSpawnPeerRagdoll?.({
              peerId: rem.peerId,
              footPosition: rem.footPos.clone(),
              yawRad: rem.yawRad,
              team: rem.team,
              visualRig: rem.rig,
              hitZone: packet.zone,
              impulseDir: impDir,
            });
          }
        }
      }
      this.callbacks.onHitConfirmReceived(packet);
      return;
    }

    if (packet.type === 'destruction_event') {
      if (this.seenDestructionIds.has(packet.eventId)) return;
      this.seenDestructionIds.add(packet.eventId);
      this.destructionEventsReceived += 1;
      this.applyDestructionEventLocally(packet);
      // Host fans out destruction event to all other peers
      if (this.session.getIsHost()) {
        for (const p of this.remotePeers.values()) {
          if (p.peerId !== fromPeerId) {
            this.session.sendReliable(packet, p.peerId);
          }
        }
      }
    }
  }

  /**
   * Authoritative Host-side multi-surface ballistic occlusion & wallbang attenuation evaluator.
   * Stops strictly at solid indestructible walls, intact reinforced steel plates, solid cover,
   * or exhausted penetration power, while computing authentic Gate 4 damage attenuation through
   * unreinforced drywall, wood barricades, vertical floorboards, and glass!
   */
  private evaluateHostWorldBallistics(
    origin: [number, number, number],
    dir: [number, number, number],
    maxDistM: number,
    initialPenPower: number,
  ): {
    maxDistM: number;
    computeAttenuationAt: (targetDistM: number) => { damageMult: number; surfacesPierced: number };
  } {
    const clampedMax = Math.min(140, Math.max(1.0, maxDistM));
    const ray = new Ray(
      new Vector3(origin[0], origin[1], origin[2]),
      new Vector3(dir[0], dir[1], dir[2]).normalize(),
      clampedMax,
    );
    const rawHits =
      this.scene.multiPickWithRay(ray, (m) => {
        if (!m.isEnabled() || !m.isPickable) return false;
        const meta = m.metadata as Record<string, unknown> | undefined;
        if (!meta || meta.isWorldCollider !== true) return false;
        if (meta.isViewmodel === true) return false;
        return true;
      }) ?? [];

    const validHits = rawHits
      .filter((h) => h.hit && h.pickedMesh)
      .sort((a, b) => a.distance - b.distance);

    let stopDistM = clampedMax;
    let penPower = initialPenPower;
    let damageMult = 1.0;
    const piercedEvents: Array<{ distM: number; damageMult: number; count: number }> = [];
    let surfacesPierced = 0;

    for (let i = 0; i < validHits.length; i++) {
      const h = validHits[i];
      const meta = (h.pickedMesh?.metadata ?? {}) as Record<string, unknown>;
      // Determine surface material & hard-reinforcement block
      let matId: SurfaceMaterialId = (meta.surfaceMaterial as SurfaceMaterialId | undefined) ?? 'concrete';
      if (meta.softWall) {
        const sw = meta.softWall as { isWallReinforced?: () => boolean };
        if (meta.wallSide === 'reinforcement' || sw.isWallReinforced?.()) {
          stopDistM = Math.max(0, h.distance);
          break;
        }
        matId = meta.wallSide === 'stud' ? 'wood_stud' : 'drywall_sheet';
      } else if (meta.barricade || meta.verticalFloor) {
        matId = 'wood_barricade';
      } else if (meta.glassPane || matId === 'glass') {
        matId = 'glass';
      }

      const step = resolvePenetrationStep(penPower, damageMult, matId);
      if (!step.continues) {
        stopDistM = Math.max(0, h.distance);
        break;
      }
      penPower = step.nextPenPower;
      damageMult = step.nextDamageMult;
      surfacesPierced += 1;
      piercedEvents.push({ distM: h.distance, damageMult, count: surfacesPierced });
    }

    return {
      maxDistM: stopDistM,
      computeAttenuationAt: (targetDistM: number) => {
        let mult = 1.0;
        let count = 0;
        for (let i = 0; i < piercedEvents.length; i++) {
          if (piercedEvents[i].distM < targetDistM - 0.04) {
            mult = piercedEvents[i].damageMult;
            count = piercedEvents[i].count;
          } else {
            break;
          }
        }
        return { damageMult: mult, surfacesPierced: count };
      },
    };
  }

  private evaluateAuthoritativeShotOnHost(packet: NetFireShotPacket, fromPeerId: string): void {
    const nowMs = performance.now();
    const measuredRtt = this.session.getPeerRttMs(fromPeerId);
    // Pass unclamped RTT so LagCompensationHistory.computeEffectiveRewindMs enforces the exact MAX_REWIND_MS = 250ms cap!
    const shooterRtt = Math.max(
      0,
      packet.simulatedLatencyMs !== undefined ? packet.simulatedLatencyMs : measuredRtt,
    );
    const local = this.callbacks.getLocalPlayerState();
    const shooterMember = this.session.getMembers().find((m) => m.peerId === packet.shooterPeerId);
    const shooterRemote = this.remotePeers.get(packet.shooterPeerId);
    const shooterTeam: TeamSide =
      packet.shooterPeerId === this.session.getLocalPeerId()
        ? local.team
        : (shooterRemote?.team ?? shooterMember?.team ?? 'attacker');
    const shooterCallsign =
      packet.shooterPeerId === this.session.getLocalPeerId()
        ? local.callsign
        : (shooterRemote?.callsign ?? shooterMember?.callsign ?? 'REMOTE PEER');

    const spec = WEAPONS[packet.weaponId] ?? WEAPONS.m4_cqb;
    const isMelee = packet.isMelee === true;
    // Host-authoritative world geometry occlusion & wallbang attenuation (melee strictly clamped <=2.4m!)
    const clientDistClamped = isMelee
      ? Math.min(2.4, Math.max(0.6, packet.maxWorldDistM))
      : Math.min(140, Math.max(1.0, packet.maxWorldDistM));
    const worldBallistics = this.evaluateHostWorldBallistics(
      packet.origin,
      packet.dir,
      clientDistClamped,
      isMelee ? 0.01 : spec.penetrationPower,
    );
    const authoritativeMaxDistM = Math.min(clientDistClamped, worldBallistics.maxDistM + 0.08);

    const candidates: Array<{ id: string; team: TeamSide; isPeer: boolean; hp: number }> = [];

    if (packet.shooterPeerId !== this.session.getLocalPeerId() && local.alive) {
      candidates.push({
        id: this.session.getLocalPeerId(),
        team: local.team,
        isPeer: true,
        hp: local.hp,
      });
    }
    for (const p of this.remotePeers.values()) {
      if (p.peerId !== packet.shooterPeerId && p.alive) {
        candidates.push({ id: p.peerId, team: p.team, isPeer: true, hp: p.hp });
      }
    }
    // Include live AI bots so P2P Clients firing at bots get true Host-authoritative lag-comp evaluation!
    if (packet.shooterPeerId !== this.session.getLocalPeerId()) {
      const bots = this.callbacks.getBotSnapshotsForNet();
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        if (b.alive && b.team !== shooterTeam) {
          candidates.push({ id: b.slotId, team: b.team, isPeer: false, hp: b.hp });
        }
      }
    }

    let bestCand: { id: string; isPeer: boolean; hp: number } | null = null;
    let bestRes: ReturnType<LagCompensationHistory['evaluateRewoundShot']> | null = null;

    for (const c of candidates) {
      if (c.team === shooterTeam) continue;
      const res = this.lagComp.evaluateRewoundShot({
        rayOrigin: packet.origin,
        rayDir: packet.dir,
        maxDistM: authoritativeMaxDistM,
        targetId: c.id,
        shooterRttMs: shooterRtt,
        nowMs,
      });
      if (res.hit && res.zone && (!bestRes || res.distanceM < bestRes.distanceM)) {
        bestRes = res;
        bestCand = c;
      }
    }

    if (!bestCand || !bestRes || !bestRes.zone || !bestRes.hitPoint) return;

    const loadout: WeaponLoadout = {
      weaponId: spec.id,
      ...spec.defaultAttachments,
      barrel: packet.barrel ?? spec.defaultAttachments.barrel,
    };
    const atten = isMelee
      ? { damageMult: 1.0, surfacesPierced: 0 }
      : worldBallistics.computeAttenuationAt(bestRes.distanceM);
    const isWallbang = !isMelee && atten.surfacesPierced > 0;
    const damage = isMelee
      ? 125
      : computeBallisticDamage(spec, bestRes.distanceM, bestRes.zone, loadout, atten.damageMult);
    const effectiveWeaponName = isMelee ? 'MELEE STRIKE' : spec.name;
    // Strict HP-based kill parity: non-shotgun headshots deal >1000 DMG (1-shot kill), while single shotgun pellets follow true per-pellet damage!
    let killed = bestCand.hp - damage <= 0;

    if (!bestCand.isPeer) {
      const botRes = this.callbacks.onBotHitByPeer?.({
        slotId: bestCand.id,
        damage,
        zone: bestRes.zone,
        impulseDir: new Vector3(packet.dir[0], packet.dir[1], packet.dir[2]),
        distanceM: bestRes.distanceM,
        killerPeerId: packet.shooterPeerId,
        killerCallsign: shooterCallsign,
        killerTeam: shooterTeam,
        weaponName: effectiveWeaponName,
        killerPos: new Vector3(packet.origin[0], Math.max(0, packet.origin[1] - 1.5), packet.origin[2]),
      });
      if (botRes) {
        killed = botRes.killed;
      }
    }

    const confirm: NetHitConfirmPacket = {
      type: 'hit_confirm',
      shotId: packet.shotId,
      shooterPeerId: packet.shooterPeerId,
      victimId: bestCand.id,
      victimIsPeer: bestCand.isPeer,
      zone: bestRes.zone,
      damage,
      killed,
      wallbang: isWallbang,
      rewoundMs: bestRes.rewoundMs,
      requestedRewindMs: bestRes.requestedRewindMs,
      clamped: bestRes.clamped,
      hitPoint: bestRes.hitPoint,
      weaponName: effectiveWeaponName,
    };

    this.hitConfirmationsSent += 1;
    this.lastHitConfirm = confirm;

    // Apply locally on Host if Host is victim or remote peer is victim
    if (bestCand.isPeer) {
      if (bestCand.id === this.session.getLocalPeerId()) {
        this.callbacks.onLocalPlayerHitByPeer(confirm);
      } else {
        const rem = this.remotePeers.get(bestCand.id);
        if (rem) {
          rem.hp = Math.max(0, rem.hp - damage);
          if (killed) {
            rem.hp = 0;
            rem.alive = false;
            rem.killedAtMs = nowMs;
            this.syncRemoteAvatarTransform(rem);
          }
          // Immediately reflect non-lethal and lethal HP in Host roundManager.roster so 20Hz world_snapshot is authoritative!
          if (rem.slotId) {
            this.callbacks.onRemotePeerHealthChanged?.(rem.slotId, rem.hp, rem.alive);
          }
          if (killed) {
            this.callbacks.onSpawnPeerRagdoll?.({
              peerId: rem.peerId,
              footPosition: rem.footPos.clone(),
              yawRad: rem.yawRad,
              team: rem.team,
              visualRig: rem.rig,
              hitZone: bestRes.zone,
              impulseDir: new Vector3(packet.dir[0], packet.dir[1], packet.dir[2]),
            });
            this.callbacks.onRemotePeerEliminatedOnHost?.({
              killerPeerId: packet.shooterPeerId,
              killerCallsign: shooterCallsign,
              killerTeam: shooterTeam,
              victimPeerId: rem.peerId,
              victimSlotId: rem.slotId,
              victimCallsign: rem.callsign,
              victimTeam: rem.team,
              weaponName: effectiveWeaponName,
              headshot: !isMelee && bestRes.zone === 'head',
              wallbang: isWallbang,
              distanceM: Number(bestRes.distanceM.toFixed(1)),
            });
          }
        }
      }
    }
    this.callbacks.onHitConfirmReceived(confirm);
    this.session.sendReliable(confirm);
  }

  /**
   * Host-authoritative radial explosive splash evaluation (anti-cheat clamped radius/damage, solid-wall LOS check,
   * linear distance falloff, friendly-fire guard) covering BOTH enemy human P2P peers and live AI bots!
   */
  private evaluateAuthoritativeRadialBlastOnHost(
    packet: NetRadialBlastPacket,
    skipBots: boolean,
  ): void {
    const nowMs = performance.now();
    const radiusM = Math.min(6.5, Math.max(0.8, packet.radiusM));
    const maxDamage = Math.min(165, Math.max(10, packet.maxDamage));
    const originVec = new Vector3(packet.origin[0], packet.origin[1], packet.origin[2]);
    const local = this.callbacks.getLocalPlayerState();
    const localId = this.session.getLocalPeerId();
    const attackerMember = this.session.getMembers().find((m) => m.peerId === packet.attackerPeerId);
    const attackerRemote = this.remotePeers.get(packet.attackerPeerId);
    const attackerTeam: TeamSide =
      packet.attackerPeerId === localId
        ? local.team
        : (attackerRemote?.team ?? attackerMember?.team ?? 'attacker');
    const attackerCallsign =
      packet.attackerPeerId === localId
        ? local.callsign
        : (attackerRemote?.callsign ?? attackerMember?.callsign ?? 'REMOTE PEER');
    const weaponName = packet.weaponName || 'EXPLOSIVE';

    const hasClearBlastLos = (targetTorso: Vector3): boolean => {
      const delta = targetTorso.subtract(originVec);
      const dist = delta.length();
      if (dist <= 0.45) return true;
      const ray = new Ray(originVec, delta.scale(1 / dist), Math.max(0.1, dist - 0.3));
      const hit = this.scene.pickWithRay(
        ray,
        (m) => {
          if (!m.isEnabled() || !m.isPickable) return false;
          const meta = m.metadata as Record<string, unknown> | undefined;
          if (!meta || meta.isWorldCollider !== true || meta.isViewmodel === true) return false;
          if (meta.glassPane || meta.surfaceMaterial === 'glass') return false;
          return true;
        },
        true,
      );
      return !hit || !hit.hit;
    };

    const computeSplashDamage = (targetTorso: Vector3): { dmg: number; dist: number; dir: Vector3 } | null => {
      const delta = targetTorso.subtract(originVec);
      const dist = delta.length();
      if (dist > radiusM) return null;
      if (!hasClearBlastLos(targetTorso)) return null;
      const falloff = Math.max(0.15, 1 - dist / radiusM);
      const dmg = Math.max(1, Math.round(maxDamage * falloff));
      const dir = dist > 0.05 ? delta.scale(1 / dist) : new Vector3(0, 0.35, -1).normalize();
      return { dmg, dist, dir };
    };

    // 1. Evaluate enemy Host local player (when a Client threw/detonated the explosive)
    if (packet.attackerPeerId !== localId && local.alive && local.team !== attackerTeam) {
      const localTorso = new Vector3(local.footPos.x, local.footPos.y + (local.crouched ? 0.78 : 1.15), local.footPos.z);
      const splash = computeSplashDamage(localTorso);
      if (splash) {
        const killed = local.hp - splash.dmg <= 0;
        const confirm: NetHitConfirmPacket = {
          type: 'hit_confirm',
          shotId: `${packet.blastId}_host`,
          shooterPeerId: packet.attackerPeerId,
          victimId: localId,
          victimIsPeer: true,
          zone: 'torso',
          damage: splash.dmg,
          killed,
          wallbang: false,
          rewoundMs: 0,
          requestedRewindMs: 0,
          clamped: false,
          hitPoint: [
            Number(localTorso.x.toFixed(2)),
            Number(localTorso.y.toFixed(2)),
            Number(localTorso.z.toFixed(2)),
          ],
          weaponName,
        };
        this.hitConfirmationsSent += 1;
        this.lastHitConfirm = confirm;
        this.callbacks.onLocalPlayerHitByPeer(confirm);
        this.callbacks.onHitConfirmReceived(confirm);
        this.session.sendReliable(confirm);
      }
    }

    // 2. Evaluate all enemy human remote peers
    for (const rem of this.remotePeers.values()) {
      if (rem.peerId === packet.attackerPeerId || !rem.alive || rem.team === attackerTeam) continue;
      const remPos = rem.latestAuthoritativePos;
      const remTorso = new Vector3(remPos.x, remPos.y + (rem.latestAuthoritativeCrouched ? 0.78 : 1.15), remPos.z);
      const splash = computeSplashDamage(remTorso);
      if (!splash) continue;

      rem.hp = Math.max(0, rem.hp - splash.dmg);
      const killed = rem.hp <= 0;
      if (killed) {
        rem.hp = 0;
        rem.alive = false;
        rem.killedAtMs = nowMs;
        this.syncRemoteAvatarTransform(rem);
      }
      if (rem.slotId) {
        this.callbacks.onRemotePeerHealthChanged?.(rem.slotId, rem.hp, rem.alive);
      }
      if (killed) {
        this.callbacks.onSpawnPeerRagdoll?.({
          peerId: rem.peerId,
          footPosition: rem.footPos.clone(),
          yawRad: rem.yawRad,
          team: rem.team,
          visualRig: rem.rig,
          hitZone: 'torso',
          impulseDir: splash.dir,
        });
        this.callbacks.onRemotePeerEliminatedOnHost?.({
          killerPeerId: packet.attackerPeerId,
          killerCallsign: attackerCallsign,
          killerTeam: attackerTeam,
          victimPeerId: rem.peerId,
          victimSlotId: rem.slotId,
          victimCallsign: rem.callsign,
          victimTeam: rem.team,
          weaponName,
          headshot: false,
          wallbang: false,
          distanceM: Number(splash.dist.toFixed(1)),
        });
      }
      const confirm: NetHitConfirmPacket = {
        type: 'hit_confirm',
        shotId: `${packet.blastId}_${rem.peerId}`,
        shooterPeerId: packet.attackerPeerId,
        victimId: rem.peerId,
        victimIsPeer: true,
        zone: 'torso',
        damage: splash.dmg,
        killed,
        wallbang: false,
        rewoundMs: 0,
        requestedRewindMs: 0,
        clamped: false,
        hitPoint: [
          Number(remTorso.x.toFixed(2)),
          Number(remTorso.y.toFixed(2)),
          Number(remTorso.z.toFixed(2)),
        ],
        weaponName,
      };
      this.hitConfirmationsSent += 1;
      this.lastHitConfirm = confirm;
      this.callbacks.onHitConfirmReceived(confirm);
      this.session.sendReliable(confirm);
    }

    // 3. Evaluate all live enemy AI bots (when explosion came from a non-authoritative P2P Client!)
    if (!skipBots) {
      const bots = this.callbacks.getBotSnapshotsForNet();
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        if (!b.alive || b.team === attackerTeam) continue;
        const botTorso = new Vector3(b.pos[0], b.pos[1] + (b.animState === 'crouch' ? 0.78 : 1.15), b.pos[2]);
        const splash = computeSplashDamage(botTorso);
        if (!splash) continue;
        const botRes = this.callbacks.onBotHitByPeer?.({
          slotId: b.slotId,
          damage: splash.dmg,
          zone: 'torso',
          impulseDir: splash.dir,
          distanceM: splash.dist,
          killerPeerId: packet.attackerPeerId,
          killerCallsign: attackerCallsign,
          killerTeam: attackerTeam,
          weaponName,
          killerPos: originVec.clone(),
        });
        if (!botRes) continue;
        const confirm: NetHitConfirmPacket = {
          type: 'hit_confirm',
          shotId: `${packet.blastId}_${b.slotId}`,
          shooterPeerId: packet.attackerPeerId,
          victimId: b.slotId,
          victimIsPeer: false,
          zone: 'torso',
          damage: splash.dmg,
          killed: botRes.killed,
          wallbang: false,
          rewoundMs: 0,
          requestedRewindMs: 0,
          clamped: false,
          hitPoint: [
            Number(botTorso.x.toFixed(2)),
            Number(botTorso.y.toFixed(2)),
            Number(botTorso.z.toFixed(2)),
          ],
          weaponName,
        };
        this.hitConfirmationsSent += 1;
        this.lastHitConfirm = confirm;
        this.callbacks.onHitConfirmReceived(confirm);
        this.session.sendReliable(confirm);
      }
    }
  }

  private applyDestructionEventLocally(pkt: NetDestructionPacket): void {
    const pos = pkt.pos ? new Vector3(pkt.pos[0], pkt.pos[1], pkt.pos[2]) : undefined;
    const dir = pkt.dir ? new Vector3(pkt.dir[0], pkt.dir[1], pkt.dir[2]) : new Vector3(0, 0, -1);

    if (pkt.kind === 'soft_wall_bullet' && pos) {
      const w = this.mapWorld.killhouse.softWalls.find((x) => x.id === pkt.targetId);
      if (w) {
        const n = w.getWorldFrontNormal();
        w.beginBatch();
        w.applyBulletImpact(pos, n, 'front', pkt.radiusM ?? 0.22, 26, false);
        w.applyBulletImpact(pos, n.scale(-1), 'back', pkt.radiusM ?? 0.22, 26, false);
        w.flushBatch();
      }
    } else if (pkt.kind === 'soft_wall_melee' && pos) {
      const w = this.mapWorld.killhouse.softWalls.find((x) => x.id === pkt.targetId);
      w?.applyMeleeHit(pos, dir);
    } else if (pkt.kind === 'soft_wall_breach' && pos) {
      const w = this.mapWorld.killhouse.softWalls.find((x) => x.id === pkt.targetId);
      if (w) {
        const pierces = Boolean(pkt.piercesReinforcement);
        if (w.isWallReinforced()) {
          if (pierces) {
            w.breachReinforcement(pos, 0.78, 1.02);
          }
        } else {
          w.applyBlast(pos, pkt.radiusM ?? 1.05, 300, pierces);
        }
      }
    } else if (pkt.kind === 'soft_wall_reinforce') {
      const w = this.mapWorld.killhouse.softWalls.find((x) => x.id === pkt.targetId);
      w?.deployReinforcement();
    } else if (pkt.kind === 'barricade_damage' && pos) {
      const b = this.mapWorld.killhouse.barricades.find((x) => x.id === pkt.targetId);
      b?.applyBulletHit(pos, dir.scale(-1), true);
    } else if (pkt.kind === 'barricade_melee' && pos) {
      const b = this.mapWorld.killhouse.barricades.find((x) => x.id === pkt.targetId);
      b?.applyMeleeHit(pos, dir);
    } else if (pkt.kind === 'barricade_destroy') {
      const b = this.mapWorld.killhouse.barricades.find((x) => x.id === pkt.targetId);
      b?.collapse(pos ?? b.root.position, dir);
    } else if (pkt.kind === 'vertical_floor' && pos) {
      const vf = this.mapWorld.killhouse.verticalFloors.find((x) => x.id === pkt.targetId);
      if (vf) {
        vf.beginBatch();
        vf.applyDamage(pos, pkt.radiusM ?? 0.16, dir);
        vf.flushBatch();
      }
    } else if (pkt.kind === 'hatch_destroy') {
      const h = this.mapWorld.killhouse.ceilingHatches.find((x) => x.id === pkt.targetId);
      h?.destroy(Boolean(pkt.piercesReinforcement));
    } else if (pkt.kind === 'hatch_reinforce') {
      const h = this.mapWorld.killhouse.ceilingHatches.find((x) => x.id === pkt.targetId);
      h?.deployReinforcement();
    } else if (pkt.kind === 'glass_shatter') {
      const g = this.mapWorld.killhouse.glassPanes.find((x) => x.id === pkt.targetId);
      if (g && !g.isShattered()) g.shatter(pos ?? g.mesh.position, dir);
    } else if (pkt.kind === 'shootable_light') {
      const l = this.mapWorld.killhouse.shootableLights.find((x) => x.id === pkt.targetId);
      if (l && l.isIntact()) l.shootOut(pos ?? l.root.position);
    } else if (pkt.kind === 'cctv_destroy') {
      const c = this.mapWorld.killhouse.cctvProps.find((x) => x.id === pkt.targetId);
      if (c && c.isIntact()) {
        c.destroy(pos ?? c.root.position);
        this.callbacks.onRemoteCctvDestroyed?.(c.id);
      }
    }

    this.callbacks.onRemoteDestructionApplied(pkt);
  }

  private syncRemotePeerAvatarsFromRoster(): void {
    const members = this.session.getMembers();
    const myId = this.session.getLocalPeerId();
    const validIds = new Set<string>();
    let visualsChanged = false;

    for (const m of members) {
      if (m.peerId === myId) continue;
      validIds.add(m.peerId);
      const avatar = this.ensureRemotePeerAvatar(m.peerId, m);
      const teamChanged = avatar.team !== m.team;
      avatar.slotId = m.slotId;
      avatar.callsign = m.callsign;
      avatar.team = m.team;
      avatar.operatorId = m.operatorId;
      const opSpec = OPERATORS[m.operatorId];
      if (opSpec) {
        avatar.maxHp = opSpec.maxHp;
      }
      if (avatar.headMesh.metadata) avatar.headMesh.metadata.peerTeam = m.team;
      if (avatar.torsoMesh.metadata) avatar.torsoMesh.metadata.peerTeam = m.team;
      if (avatar.legsMesh.metadata) avatar.legsMesh.metadata.peerTeam = m.team;

      if (teamChanged && this.assetRegistry) {
        avatar.rig?.dispose();
        avatar.rig = new TacticalOperatorRig(this.scene, this.assetRegistry, {
          id: `p2p_${m.peerId}`,
          team: m.team,
          parent: avatar.root,
          initialState: avatar.animState,
          externalWeaponManaged: true,
        });
        avatar.rig.setVisible(avatar.alive);
        visualsChanged = true;
      }
    }

    for (const peerId of Array.from(this.remotePeers.keys())) {
      if (!validIds.has(peerId)) {
        this.removeRemotePeerAvatar(peerId);
        visualsChanged = true;
      }
    }

    if (visualsChanged) {
      this.callbacks.onVisualChanged?.();
    }
  }

  private ensureRemotePeerAvatar(peerId: string, member?: PeerLobbyMember): RemotePeerAvatar {
    const existing = this.remotePeers.get(peerId);
    if (existing) return existing;

    const team: TeamSide = member?.team ?? 'defender';
    const opId: OperatorId = member?.operatorId ?? (team === 'attacker' ? 'vulcan' : 'volt');
    const opSpec = OPERATORS[opId];

    const root = new TransformNode(`p2p_peer_${peerId}`, this.scene);
    const localFoot = this.callbacks.getLocalPlayerState().footPos;
    const spawnPos = !this.session.getSnapshot().matchStarted
      ? new Vector3(localFoot.x - 1.6, localFoot.y, localFoot.z - 3.6)
      : team === 'attacker'
        ? (this.mapWorld.attackerSpawns[1]?.position ?? this.mapWorld.attackerSpawns[0]?.position ?? new Vector3(0, 0, 0))
        : (this.mapWorld.defenderSpawns[1]?.position ?? this.mapWorld.defenderSpawns[0]?.position ?? new Vector3(0, 0, -4));
    root.position.copyFrom(spawnPos);

    const headMesh = MeshBuilder.CreateSphere(`p2p_${peerId}_head`, { diameter: 0.38, segments: 8 }, this.scene);
    headMesh.parent = root;
    headMesh.position.set(0, 1.63, 0);
    headMesh.isVisible = false;
    headMesh.isPickable = true;
    headMesh.metadata = { hitZone: 'head' as HitZone, targetId: peerId, isRemotePeer: true, peerId, peerTeam: team };

    const torsoMesh = MeshBuilder.CreateBox(`p2p_${peerId}_torso`, { width: 0.60, height: 0.74, depth: 0.42 }, this.scene);
    torsoMesh.parent = root;
    torsoMesh.position.set(0, 1.18, 0);
    torsoMesh.isVisible = false;
    torsoMesh.isPickable = true;
    torsoMesh.metadata = { hitZone: 'torso' as HitZone, targetId: peerId, isRemotePeer: true, peerId, peerTeam: team };

    const legsMesh = MeshBuilder.CreateBox(`p2p_${peerId}_legs`, { width: 0.54, height: 0.90, depth: 0.38 }, this.scene);
    legsMesh.parent = root;
    legsMesh.position.set(0, 0.45, 0);
    legsMesh.isVisible = false;
    legsMesh.isPickable = true;
    legsMesh.metadata = { hitZone: 'limb' as HitZone, targetId: peerId, isRemotePeer: true, peerId, peerTeam: team };

    let rig: TacticalOperatorRig | null = null;
    if (this.assetRegistry) {
      rig = new TacticalOperatorRig(this.scene, this.assetRegistry, {
        id: `p2p_${peerId}`,
        team,
        parent: root,
        initialState: 'idle',
        externalWeaponManaged: true,
      });
    }

    const avatar: RemotePeerAvatar = {
      peerId,
      slotId: member?.slotId,
      callsign: member?.callsign ?? opSpec.callsign,
      team,
      operatorId: opId,
      hp: opSpec.maxHp,
      maxHp: opSpec.maxHp,
      alive: true,
      killedAtMs: 0,
      weaponId: opSpec.primaryOptions[0],
      footPos: spawnPos.clone(),
      latestAuthoritativePos: spawnPos.clone(),
      latestAuthoritativeYaw: !this.session.getSnapshot().matchStarted ? Math.PI : 0,
      latestAuthoritativePitch: 0,
      latestAuthoritativeCrouched: false,
      latestAuthoritativeProne: false,
      latestAuthoritativeLeanDir: 0,
      awaitingRespawnPose: false,
      lastPoseRxTimeMs: 0,
      yawRad: !this.session.getSnapshot().matchStarted ? Math.PI : 0,
      pitchRad: 0,
      crouched: false,
      prone: false,
      leanDir: 0,
      animState: 'idle',
      lastSeq: 0,
      poseUpdatesReceived: 0,
      root,
      headMesh,
      torsoMesh,
      legsMesh,
      rig,
    };
    this.remotePeers.set(peerId, avatar);
    this.syncRemoteAvatarTransform(avatar);
    this.callbacks.onVisualChanged?.();
    return avatar;
  }

  private syncRemoteAvatarTransform(p: RemotePeerAvatar): void {
    // In pre-match Firing Range lobby, both peers share the exact spawn coordinate (0, 0, 12).
    // Offset the visual avatar 3.6m forward-left when closer than 2.0m so it NEVER intersects the local camera!
    if (!this.session.getSnapshot().matchStarted) {
      const localFoot = this.callbacks.getLocalPlayerState().footPos;
      const dist = Math.hypot(p.footPos.x - localFoot.x, p.footPos.z - localFoot.z);
      if (dist < 2.0) {
        p.root.position.set(localFoot.x - 1.6, p.footPos.y, localFoot.z - 3.6);
        p.root.rotation.y = Math.PI;
      } else {
        p.root.position.copyFrom(p.footPos);
        p.root.rotation.y = p.yawRad;
      }
    } else {
      p.root.position.copyFrom(p.footPos);
      p.root.rotation.y = p.yawRad;
    }
    p.root.setEnabled(p.alive);
    p.headMesh.isPickable = p.alive;
    p.torsoMesh.isPickable = p.alive;
    p.legsMesh.isPickable = p.alive;
    p.headMesh.position.y = p.prone ? 0.36 : p.crouched ? 1.08 : 1.62;
    p.torsoMesh.position.y = p.prone ? 0.24 : p.crouched ? 0.72 : 1.18;
    p.root.computeWorldMatrix(true);
    p.headMesh.computeWorldMatrix(true);
    p.torsoMesh.computeWorldMatrix(true);
    p.legsMesh.computeWorldMatrix(true);
    p.rig?.setVisible(p.alive);
    if (p.alive && p.rig) {
      p.rig.playState(p.animState);
    }
  }

  private removeRemotePeerAvatar(peerId: string): void {
    const p = this.remotePeers.get(peerId);
    if (!p) return;
    p.rig?.dispose();
    p.headMesh.dispose();
    p.torsoMesh.dispose();
    p.legsMesh.dispose();
    p.root.dispose();
    this.remotePeers.delete(peerId);
  }

  private clearAllRemotePeers(): void {
    for (const id of Array.from(this.remotePeers.keys())) {
      this.removeRemotePeerAvatar(id);
    }
  }

  private resetNetCounters(): void {
    this.hitConfirmationsSent = 0;
    this.hitConfirmationsReceived = 0;
    this.lastHitConfirm = null;
    this.destructionEventsSent = 0;
    this.destructionEventsReceived = 0;
    this.reconciliationsPerformed = 0;
    this.reconciliationsApplied = 0;
    this.lastReconciliationErrorM = 0;
    this.seenDestructionIds.clear();
  }

  public getTelemetry(): P2pNetTelemetry {
    return {
      session: this.session.getSnapshot(),
      remotePeers: Array.from(this.remotePeers.values()).map((p) => ({
        peerId: p.peerId,
        callsign: p.callsign,
        team: p.team,
        operatorId: p.operatorId,
        hp: p.hp,
        alive: p.alive,
        pos: [
          Number(p.footPos.x.toFixed(2)),
          Number(p.footPos.y.toFixed(2)),
          Number(p.footPos.z.toFixed(2)),
        ],
        yawRad: Number(p.yawRad.toFixed(3)),
        poseUpdatesReceived: p.poseUpdatesReceived,
      })),
      hitConfirmationsSent: this.hitConfirmationsSent,
      hitConfirmationsReceived: this.hitConfirmationsReceived,
      lastHitConfirm: this.lastHitConfirm ? { ...this.lastHitConfirm } : null,
      destructionEventsSent: this.destructionEventsSent,
      destructionEventsReceived: this.destructionEventsReceived,
      reconciliationsPerformed: this.reconciliationsPerformed,
      reconciliationsApplied: this.reconciliationsApplied,
      lastReconciliationErrorM: this.lastReconciliationErrorM,
    };
  }

  public dispose(): void {
    this.leaveRoom();
  }
}
