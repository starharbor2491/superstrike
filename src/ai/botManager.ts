import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Ray } from '@babylonjs/core/Culling/ray';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { createContactAoQuad } from '../engine/contactShadow';
import type { TacticalMapWorld, SpawnPointSpec } from '../maps/mapTypes';
import type { TacticalNavMeshManager } from './navMeshManager';
import type { PortalSpatialAudioEngine } from '../audio/portalAudio';
import {
  getGunGameWeaponForTier,
  type GameMode,
  type MatchPhase,
  type RosterSlot,
} from '../match/roundManager';
import { DEFENDER_IDS, type OperatorId, type TeamSide } from '../operators/operatorRoster';
import { TacticalOperatorRig, type OperatorAnimState } from '../operators/operatorRig';
import { computeBallisticDamage, type HitZone } from '../weapons/ballisticsMath';
import { WEAPONS, type WeaponSpec } from '../weapons/weaponData';
import type { BlastableTarget } from '../destruction/explosives';
import { HumanoidRagdoll } from '../destruction/ragdoll';
import {
  assignTacticalRolesForTeam,
  computeCompensatedUtility,
  inverseLerp01,
  TeamBlackboard,
} from './teamBlackboard';
import {
  TacticalBotController,
  type BotCombatTarget,
  type BotStateSnapshot,
} from './tacticalBotController';

export interface BotManagerCallbacks {
  getLocalPlayerState: () => {
    footPos: Vector3;
    eyePos: Vector3;
    team: TeamSide;
    callsign: string;
    alive: boolean;
    slotId: string;
  };
  getRemotePeerTargets?: () => BotCombatTarget[];
  onBotDamagedLocalPlayer: (params: {
    damage: number;
    killerSlotId: string;
    killerCallsign: string;
    killerTeam: TeamSide;
    weaponName: string;
    fromPos: Vector3;
    headshot: boolean;
    isMelee?: boolean;
  }) => void;
  onBotDamagedRemotePeer?: (params: {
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
  }) => { hp: number; killed: boolean } | null;
  onBotEliminatedTarget: (params: {
    killerSlotId: string;
    killerCallsign: string;
    killerTeam: TeamSide;
    victimSlotId: string;
    victimCallsign: string;
    victimTeam: TeamSide;
    weaponName: string;
    headshot: boolean;
    wallbang: boolean;
    distanceM: number;
    wasRefrag: boolean;
    isMelee?: boolean;
  }) => void;
  onBotCompletedPlant: (siteId: 'A' | 'B', pos: Vector3, carrierSlotId: string) => void;
  onBotCompletedDisarm: (disarmerSlotId: string) => void;
  onBotDiscoveredSite?: (siteId: 'A' | 'B') => void;
  onBotDestructionChanged?: () => void;
  onFriendlyFireBlocked?: (allyCallsign: string) => void;
  onBotDestructionEvent?: (params: {
    kind: 'soft_wall_breach' | 'soft_wall_reinforce' | 'barricade_destroy';
    targetId: string;
    pos?: Vector3;
    radiusM?: number;
    dir?: Vector3;
  }) => void;
  onGunshotRadarBlip?: (x: number, z: number, team: TeamSide, slotId: string) => void;
}

export interface BotManagerTelemetry {
  active: boolean;
  mode: GameMode;
  totalBots: number;
  aliveAttackers: number;
  aliveDefenders: number;
  wallsReinforcedTotal: number;
  rotationHolesOpenedTotal: number;
  breachesExecutedTotal: number;
  refragTradesTotal: number;
  botShotsFired: number;
  botEliminationsTotal: number;
  respawnsExecutedTotal: number;
  aiTickAvgMs: number;
  bots: BotStateSnapshot[];
}

interface ThinWeaponBatch {
  meshes: Mesh[];
  localMats: Matrix[];
  buffers: Float32Array[];
}

interface TracerBolt {
  mesh: Mesh;
  lifeSec: number;
  maxLifeSec: number;
  startX: number;
  startY: number;
  startZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  travelDist: number;
  streakLen: number;
}

const MAX_BOTS = 14;

/**
 * Full 5v5 Tactical AI Orchestrator (`bomb_5v5`, `tdm`, `training_grounds`):
 * - Spawns & drives up to 9–10 real `TacticalOperatorRig` AI combatants with Thin-Instanced 3P firearms
 *   and Contact AO quads (only ~3–4 extra draw calls total across ALL bots' rifles & shadows!).
 * - Runs staggered 8 Hz perception, per-frame Recast NavMesh repath budgeting (<= 2 queries/frame),
 *   Defender Prep reinforcements & site rotation holes, Attacker Prep droning, paired Entry/Refrag
 *   pushes, real soft-wall/barricade breaching, 7s Defuser Plant & Retake Disarm, and fair ballistic combat.
 */
export class TacticalBotManager {
  private readonly scene: Scene;
  private readonly assetRegistry?: TacticalAssetRegistry;
  private readonly portalAudio: PortalSpatialAudioEngine;
  private readonly callbacks: BotManagerCallbacks;

  private mapWorld: TacticalMapWorld;
  private navMesh: TacticalNavMeshManager;

  private readonly bots: TacticalBotController[] = [];
  private readonly botBySlotId = new Map<string, TacticalBotController>();
  private readonly botByHitboxId = new Map<number, TacticalBotController>();
  private readonly botWeaponOverrides = new Map<string, WeaponSpec>();
  private readonly botGunGameTiers = new Map<string, number>();
  private readonly botMeleeCooldowns = new Map<string, number>();

  public readonly attackerBlackboard = new TeamBlackboard('attacker');
  public readonly defenderBlackboard = new TeamBlackboard('defender');

  private readonly ragdollPool: HumanoidRagdoll[] = [];
  private readonly activeRagdolls: HumanoidRagdoll[] = [];
  private readonly botBlastTargets: BlastableTarget[] = [];
  private readonly attackerRigPool: TacticalOperatorRig[] = [];
  private readonly defenderRigPool: TacticalOperatorRig[] = [];
  private pooledRigSeq = 0;

  // Thin-Instanced 3P Firearms (1 master M4 + 1 master MP5 + optional Karambit) & Contact AO batch (zero per-bot draw calls!)
  private atkWeaponBatch: ThinWeaponBatch | null = null;
  private defWeaponBatch: ThinWeaponBatch | null = null;
  private knifeWeaponBatch: ThinWeaponBatch | null = null;
  private aoMasterMesh: Mesh | null = null;
  private aoBuffer = new Float32Array(MAX_BOTS * 16);

  // Brief pooled muzzle tracer bolts (4 reused meshes — 0 allocations during gunfights!)
  private readonly tracerPool: TracerBolt[] = [];
  private tracerMat: StandardMaterial;
  // Brief pooled 3P gun-barrel muzzle flash starbursts (4 reused meshes — fires visibly from held rifle barrel tip!)
  private readonly muzzleFlashPool: Array<{ mesh: Mesh; lifeSec: number; maxLifeSec: number }> = [];
  private muzzleFlashMat: StandardMaterial;
  private defWeaponUsingFallback = false;

  private activeMode: GameMode = 'sandbox';
  private activePhase: MatchPhase = 'sandbox';
  private enabled = false;
  private authorityEnabled = true; // Set false on P2P Client (Host owns AI simulation!)
  private perceptionCursor = 0;
  private aiStepCounter = 0;

  // Per-round/per-mode telemetry counters (reset cleanly on every match/round configure!)
  private wallsReinforcedTotal = 0;
  private rotationHolesOpenedTotal = 0;
  private breachesExecutedTotal = 0;
  private refragTradesTotal = 0;
  private botShotsFired = 0;
  private botEliminationsTotal = 0;
  private respawnsExecutedTotal = 0;
  private aiTickMsAccum = 0;
  private aiTickSamples = 0;

  // Pre-allocated scratch math objects (zero-GC hot loop!)
  private readonly scratchMat = Matrix.Identity();
  private readonly scratchFinalMat = Matrix.Identity();
  private readonly scratchPos = new Vector3();
  private readonly scratchDir = new Vector3();
  private readonly scratchRay = new Ray(Vector3.Zero(), Vector3.Forward(), 40);
  private readonly scratchScale = new Vector3(1, 1, 1);
  private readonly scratchQuat = Quaternion.Identity();
  private readonly allTargetsScratch: BotCombatTarget[] = [];
  private readonly roomQueryScratch: [number, number, number] = [0, 0, 0];
  private readonly scratchHitPoint = new Vector3();
  private readonly scratchMuzzlePos = new Vector3();
  private staticAabbBounds = new Float32Array(0);
  private staticAabbMeshes: AbstractMesh[] = [];
  private complexOccluders: AbstractMesh[] = [];
  // Dedicated zero-GC physical bot wall-collision structures (includes walls, pillars, containers, vehicles & intact cover)
  private botWallAabbBounds = new Float32Array(0);
  private botWallAabbMeshes: AbstractMesh[] = [];
  private botWallObbs: Array<{
    mesh: AbstractMesh;
    cx: number;
    cz: number;
    minY: number;
    maxY: number;
    hx: number;
    hz: number;
    ux: number;
    uz: number;
    vx: number;
    vz: number;
  }> = [];
  private readonly scratchPrevFoot = new Vector3();
  private readonly scratchResolvedPos = new Vector3();
  private readonly scratchNavPos = new Vector3();
  private readonly scratchFinalPos = new Vector3();
  private readonly visBotScratch: TacticalBotController[] = [];
  private readonly visDistSqScratch: number[] = [];
  private lastLocalPlayerX = Number.NaN;
  private lastLocalPlayerZ = Number.NaN;
  private localPlayerSpeedHoriz = 0;

  constructor(
    scene: Scene,
    mapWorld: TacticalMapWorld,
    navMesh: TacticalNavMeshManager,
    portalAudio: PortalSpatialAudioEngine,
    assetRegistry: TacticalAssetRegistry | undefined,
    callbacks: BotManagerCallbacks,
  ) {
    this.scene = scene;
    this.mapWorld = mapWorld;
    this.navMesh = navMesh;
    this.portalAudio = portalAudio;
    this.assetRegistry = assetRegistry;
    this.callbacks = callbacks;

    this.ragdollPool = [
      new HumanoidRagdoll(scene, 100),
      new HumanoidRagdoll(scene, 101),
      new HumanoidRagdoll(scene, 102),
      new HumanoidRagdoll(scene, 103),
    ];

    this.tracerMat = new StandardMaterial('ai_bot_tracer_mat', scene);
    this.tracerMat.emissiveColor = new Color3(1.0, 0.86, 0.56);
    this.tracerMat.diffuseColor = Color3.Black();
    this.tracerMat.alpha = 0.42;
    this.tracerMat.alphaMode = Constants.ALPHA_ADD;
    this.tracerMat.disableLighting = true;
    for (let i = 0; i < 2; i++) {
      const m = MeshBuilder.CreateBox(
        `ai_tracer_${i}`,
        { width: 0.0055, height: 0.0055, depth: 1.0 },
        scene,
      );
      m.material = this.tracerMat;
      m.isPickable = false;
      m.checkCollisions = false;
      m.setEnabled(false);
      this.tracerPool.push({
        mesh: m,
        lifeSec: 0,
        maxLifeSec: 0.055,
        startX: 0,
        startY: 0,
        startZ: 0,
        dirX: 0,
        dirY: 0,
        dirZ: -1,
        travelDist: 0,
        streakLen: 1.4,
      });
    }

    this.muzzleFlashMat = new StandardMaterial('ai_bot_muzzle_flash_mat', scene);
    this.muzzleFlashMat.emissiveColor = new Color3(2.8, 1.85, 0.72);
    this.muzzleFlashMat.diffuseColor = Color3.Black();
    this.muzzleFlashMat.alpha = 0.92;
    this.muzzleFlashMat.alphaMode = Constants.ALPHA_ADD;
    this.muzzleFlashMat.disableLighting = true;
    for (let i = 0; i < 2; i++) {
      const star = MeshBuilder.CreatePolyhedron(
        `ai_muzzle_flash_${i}`,
        { type: 1, size: 0.075 },
        scene,
      );
      star.material = this.muzzleFlashMat;
      star.isPickable = false;
      star.checkCollisions = false;
      star.setEnabled(false);
      this.muzzleFlashPool.push({ mesh: star, lifeSec: 0, maxLifeSec: 0.042 });
    }

    this.initThinInstanceBatches();
    this.refreshOccluderCache();
  }

  private buildWeaponBatch(relPath: string, tag: string): ThinWeaponBatch | null {
    if (!this.assetRegistry?.hasContainer(relPath)) return null;
    const inst = this.assetRegistry.instantiate(relPath, `ai_thin_wep_${tag}`, false, true);
    if (!inst || inst.rootNodes.length === 0) return null;
    const rootNode = inst.rootNodes[0] as TransformNode;
    rootNode.position.set(0, 0, 0);
    rootNode.rotationQuaternion = null;
    rootNode.rotation.set(0, 0, 0);
    rootNode.scaling.set(1, 1, 1);
    rootNode.computeWorldMatrix(true);

    const byMat = new Map<unknown, Mesh[]>();
    const clonedMatMap = new Map<PBRMaterial, PBRMaterial>();
    const allKeptRaw: Mesh[] = [];
    const children = rootNode.getChildMeshes(false);
    for (const cm of children) {
      if (!(cm instanceof Mesh) || cm.getTotalVertices() <= 0) continue;
      const n = cm.name.toLowerCase();
      // Keep receiver & magazine silhouette; strip tiny 4mm internal FP sub-meshes
      if (n.includes('trigger') || n.includes('bolt') || n.includes('charging')) continue;
      cm.computeWorldMatrix(true);
      cm.setParent(null);
      if (cm.material instanceof PBRMaterial) {
        let cloned = clonedMatMap.get(cm.material);
        if (!cloned) {
          cloned = cm.material.clone(`ai_thin_mat_${tag}_${clonedMatMap.size}`);
          cloned.usePhysicalLightFalloff = false;
          cloned.roughness = Math.max(0.58, cloned.roughness ?? 0.62);
          cloned.metallic = Math.min(0.32, cloned.metallic ?? 0.28);
          cloned.directIntensity = 0.85;
          cloned.environmentIntensity = 0.50;
          cloned.specularIntensity = 0.32;
          // Matte parkerized gunmetal response on 3P bots (eliminates blinding white specular glare strip!)
          if (!cloned.albedoTexture) {
            const c = cloned.albedoColor;
            cloned.albedoColor = new Color3(
              Math.min(0.45, Math.max(0.24, c.r * 1.1)),
              Math.min(0.47, Math.max(0.26, c.g * 1.12)),
              Math.min(0.50, Math.max(0.29, c.b * 1.15)),
            );
            cloned.roughness = Math.max(0.58, cloned.roughness ?? 0.62);
            cloned.metallic = Math.min(0.35, cloned.metallic ?? 0.30);
          } else {
            cloned.albedoColor = new Color3(0.84, 0.88, 0.92);
          }
          clonedMatMap.set(cm.material, cloned);
        }
        cm.material = cloned;
      }
      const key = cm.material ?? '__none__';
      let list = byMat.get(key);
      if (!list) {
        list = [];
        byMat.set(key, list);
      }
      list.push(cm);
      allKeptRaw.push(cm);
    }
    for (const cm of children) {
      if (!allKeptRaw.includes(cm as Mesh) && !cm.isDisposed()) {
        cm.dispose(false, false);
      }
    }
    if (!rootNode.isDisposed()) rootNode.dispose(false, false);

    const meshes: Mesh[] = [];
    const localMats: Matrix[] = [];
    const buffers: Float32Array[] = [];
    let mIdx = 0;
    for (const list of byMat.values()) {
      const merged =
        list.length > 1
          ? Mesh.MergeMeshes(list, true, true, undefined, false, false)
          : list[0];
      if (!merged) continue;
      merged.name = `ai_thin_wep_${tag}_${mIdx++}`;
      merged.computeWorldMatrix(true);
      const lmat = merged.getWorldMatrix().clone();
      merged.position.set(0, 0, 0);
      merged.rotationQuaternion = null;
      merged.rotation.set(0, 0, 0);
      merged.scaling.set(1, 1, 1);
      merged.isPickable = false;
      merged.checkCollisions = false;
      merged.receiveShadows = true;
      merged.isVisible = false;
      merged.alwaysSelectAsActiveMesh = true;
      const buf = new Float32Array(MAX_BOTS * 16);
      merged.thinInstanceSetBuffer('matrix', buf, 16, false);
      merged.thinInstanceCount = 0;
      meshes.push(merged);
      localMats.push(lmat);
      buffers.push(buf);
    }
    return meshes.length > 0 ? { meshes, localMats, buffers } : null;
  }

  public ensureWeaponBatchesReady(): void {
    if (!this.atkWeaponBatch) {
      this.atkWeaponBatch = this.buildWeaponBatch('weapons/m4_cqb.glb', 'm4');
    }
    if (!this.defWeaponBatch || this.defWeaponUsingFallback) {
      const preferred =
        this.buildWeaponBatch('weapons/mp5_k.glb', 'mp5') ??
        this.buildWeaponBatch('weapons/ak_tac.glb', 'ak_fallback');
      if (preferred) {
        if (this.defWeaponBatch) {
          for (const m of this.defWeaponBatch.meshes) if (!m.isDisposed()) m.dispose(false, true);
        }
        this.defWeaponBatch = preferred;
        this.defWeaponUsingFallback = false;
      } else if (!this.defWeaponBatch) {
        this.defWeaponBatch = this.buildWeaponBatch('weapons/m4_cqb.glb', 'm4_def_fallback');
        this.defWeaponUsingFallback = Boolean(this.defWeaponBatch);
      }
    }
    if (!this.knifeWeaponBatch) {
      this.knifeWeaponBatch = this.buildWeaponBatch('weapons/knife_karambit.glb', 'knife');
    }
  }

  private initThinInstanceBatches(): void {
    this.ensureWeaponBatchesReady();

    this.aoMasterMesh = createContactAoQuad(this.scene, 'ai_bots_thin_ao_master', {
      width: 0.98,
      depth: 0.98,
      x: 0,
      y: 0,
      z: 0,
    });
    this.aoMasterMesh.isVisible = false;
    this.aoMasterMesh.alwaysSelectAsActiveMesh = true;
    this.aoMasterMesh.thinInstanceSetBuffer('matrix', this.aoBuffer, 16, false);
    this.aoMasterMesh.thinInstanceCount = 0;
  }

  private refreshOccluderCache(): void {
    const aabbMeshes: AbstractMesh[] = [];
    const complex: AbstractMesh[] = [];
    const wallAabbMeshes: AbstractMesh[] = [];
    const wallObbs: typeof this.botWallObbs = [];
    const meshes = this.scene.meshes;
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (m.metadata?.isWorldCollider !== true || m.metadata?.isViewmodel === true) {
        continue;
      }
      m.computeWorldMatrix(true);
      const wm = m.getWorldMatrix().m;
      const isGlass = m.metadata?.surfaceMaterial === 'glass';
      const isDynamicDestructible = Boolean(
        m.metadata?.softWall ||
          m.metadata?.barricade ||
          m.metadata?.glassPane ||
          m.metadata?.verticalFloor ||
          m.metadata?.destructibleConcrete,
      );
      const isLevelHorizontal =
        Math.abs(wm[1]) < 0.025 &&
        Math.abs(wm[4]) < 0.025 &&
        Math.abs(wm[6]) < 0.025 &&
        Math.abs(wm[9]) < 0.025;
      const isOrtho =
        isLevelHorizontal &&
        (Math.abs(wm[0]) < 1e-3 || Math.abs(wm[2]) < 1e-3);
      const isPureAxisBox =
        isOrtho &&
        m.getTotalVertices() === 24 &&
        !m.metadata?.softWall &&
        !m.metadata?.verticalFloor;

      // 1. Line-of-sight occluders (glass is transparent for sight)
      if (!isGlass) {
        if (isPureAxisBox) {
          aabbMeshes.push(m);
        } else {
          complex.push(m);
        }
      }

      // 2. Physical bot movement wall/obstacle colliders (skip tilted walkable ramps, merged visual batches, & dynamic destructibles checked live)
      if (
        !isDynamicDestructible &&
        isLevelHorizontal &&
        m.getTotalVertices() === 24 &&
        !m.metadata?.isMergedVisualBatch
      ) {
        const bb = m.getBoundingInfo().boundingBox;
        const bMin = bb.minimumWorld;
        const bMax = bb.maximumWorld;
        const h = bMax.y - bMin.y;
        // Skip razor-thin floor/trim plates <= 0.34m tall (step-overable curbs/thresholds)
        if (h > 0.34) {
          if (isOrtho) {
            wallAabbMeshes.push(m);
          } else {
            // Yaw-rotated OBB (e.g., angled shipping container, BearCat, tilted vault door): extract exact world basis
            const lenX = Math.hypot(wm[0], wm[2]);
            const lenZ = Math.hypot(wm[8], wm[10]);
            if (lenX > 1e-4 && lenZ > 1e-4) {
              const ext = bb.extendSize;
              wallObbs.push({
                mesh: m,
                cx: bb.centerWorld.x,
                cz: bb.centerWorld.z,
                minY: bMin.y,
                maxY: bMax.y,
                hx: Math.max(0.05, ext.x * lenX),
                hz: Math.max(0.05, ext.z * lenZ),
                ux: wm[0] / lenX,
                uz: wm[2] / lenX,
                vx: wm[8] / lenZ,
                vz: wm[10] / lenZ,
              });
            }
          }
        }
      }
    }
    const bounds = new Float32Array(aabbMeshes.length * 6);
    for (let i = 0; i < aabbMeshes.length; i++) {
      const bb = aabbMeshes[i].getBoundingInfo().boundingBox;
      const bMin = bb.minimumWorld;
      const bMax = bb.maximumWorld;
      const off = i * 6;
      bounds[off] = bMin.x;
      bounds[off + 1] = bMin.y;
      bounds[off + 2] = bMin.z;
      bounds[off + 3] = bMax.x;
      bounds[off + 4] = bMax.y;
      bounds[off + 5] = bMax.z;
    }
    const wallBounds = new Float32Array(wallAabbMeshes.length * 6);
    for (let i = 0; i < wallAabbMeshes.length; i++) {
      const bb = wallAabbMeshes[i].getBoundingInfo().boundingBox;
      const bMin = bb.minimumWorld;
      const bMax = bb.maximumWorld;
      const off = i * 6;
      wallBounds[off] = bMin.x;
      wallBounds[off + 1] = bMin.y;
      wallBounds[off + 2] = bMin.z;
      wallBounds[off + 3] = bMax.x;
      wallBounds[off + 4] = bMax.y;
      wallBounds[off + 5] = bMax.z;
    }
    this.staticAabbMeshes = aabbMeshes;
    this.staticAabbBounds = bounds;
    this.complexOccluders = complex;
    this.botWallAabbMeshes = wallAabbMeshes;
    this.botWallAabbBounds = wallBounds;
    this.botWallObbs = wallObbs;
  }

  public setWorldContext(mapWorld: TacticalMapWorld, navMesh: TacticalNavMeshManager): void {
    this.clearAllBots();
    this.mapWorld = mapWorld;
    this.navMesh = navMesh;
    this.refreshOccluderCache();
  }

  public setAuthorityEnabled(isAuthoritative: boolean): void {
    this.authorityEnabled = isAuthoritative;
  }

  public getBlastTargets(): BlastableTarget[] {
    return this.botBlastTargets;
  }

  public getAllBots(): readonly TacticalBotController[] {
    return this.bots;
  }

  public getBotBySlotId(slotId: string): TacticalBotController | undefined {
    return this.botBySlotId.get(slotId);
  }

  public getBotByHitboxMesh(mesh: AbstractMesh): TacticalBotController | undefined {
    return this.botByHitboxId.get(mesh.uniqueId);
  }

  private isFreeForAllMode(): boolean {
    return this.activeMode === 'ffa' || this.activeMode === 'gun_game';
  }

  private getActiveWeaponSpec(bot: TacticalBotController): WeaponSpec {
    return this.botWeaponOverrides.get(bot.slotId) ?? bot.weaponSpec;
  }

  public setBotGunGameTier(slotId: string, tier: number): void {
    const weaponId = getGunGameWeaponForTier(tier);
    const spec = WEAPONS[weaponId];
    this.botGunGameTiers.set(slotId, tier);
    this.botWeaponOverrides.set(slotId, spec);
    this.botMeleeCooldowns.set(slotId, 0);
    const bot = this.botBySlotId.get(slotId);
    if (bot) {
      bot.magAmmo = Math.max(1, spec.magSize);
      bot.reloadTimerSec = 0;
      bot.burstShotsLeft = 0;
      bot.burstCooldownSec = 0;
    }
  }

  public getBotActiveWeaponId(slotId: string): string | null {
    return this.botWeaponOverrides.get(slotId)?.id ?? this.botBySlotId.get(slotId)?.weaponSpec.id ?? null;
  }

  private createPooledRig(team: TeamSide): TacticalOperatorRig | undefined {
    if (!this.assetRegistry) return undefined;
    const assetRel =
      team === 'attacker'
        ? 'operators/op_attacker_base.glb'
        : 'operators/op_defender_base.glb';
    if (!this.assetRegistry.hasContainer(assetRel)) return undefined;
    return new TacticalOperatorRig(this.scene, this.assetRegistry, {
      id: `pool_${team}_${this.pooledRigSeq++}`,
      team,
      parent: undefined,
      initialState: 'ads',
      externalWeaponManaged: true,
      skipRetarget: true,
    });
  }

  /** Pre-allocates pooled AI operator rigs (hidden) and thin-instanced weapon batches so Deploy has zero spawn stall. */
  public prewarmBotRigs(attackerCount = 10, defenderCount = 16): void {
    let activeAtk = 0;
    let activeDef = 0;
    for (let i = 0; i < this.bots.length; i++) {
      if (this.bots[i].team === 'attacker') activeAtk += 1;
      else activeDef += 1;
    }
    const needAtk = Math.max(0, attackerCount - (activeAtk + this.attackerRigPool.length));
    const needDef = Math.max(0, defenderCount - (activeDef + this.defenderRigPool.length));

    for (let i = 0; i < needAtk; i++) {
      const rig = this.createPooledRig('attacker');
      if (!rig) break;
      rig.setVisible(false);
      this.attackerRigPool.push(rig);
    }
    for (let i = 0; i < needDef; i++) {
      const rig = this.createPooledRig('defender');
      if (!rig) break;
      rig.setVisible(false);
      this.defenderRigPool.push(rig);
    }
    this.ensureWeaponBatchesReady();
  }

  /**
   * Returns representative unique-material meshes covering attacker & defender rigs,
   * thin-instanced weapon batches, contact AO quad, tracers, and muzzle flashes for upfront shader pre-compilation.
   */
  public getPrewarmableMeshes(): AbstractMesh[] {
    const out: AbstractMesh[] = [];
    const seenKeys = new Set<string>();
    const pushUnique = (meshes: readonly AbstractMesh[], tag: string): void => {
      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i];
        if (!m || m.isDisposed() || m.getTotalVertices() <= 0 || !m.material) continue;
        const key = `${tag}::${m.material.uniqueId}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        out.push(m);
      }
    };

    const repAtk =
      this.bots.find((b) => b.team === 'attacker' && b.rig)?.rig ??
      this.attackerRigPool[0];
    if (repAtk) {
      pushUnique(repAtk.meshes, 'skel_atk');
    }

    const repDef =
      this.bots.find((b) => b.team === 'defender' && b.rig)?.rig ??
      this.defenderRigPool[0];
    if (repDef) {
      pushUnique(repDef.meshes, 'skel_def');
    }

    if (this.atkWeaponBatch) pushUnique(this.atkWeaponBatch.meshes, 'thin_wep');
    if (this.defWeaponBatch) pushUnique(this.defWeaponBatch.meshes, 'thin_wep');
    if (this.knifeWeaponBatch) pushUnique(this.knifeWeaponBatch.meshes, 'thin_wep');
    if (this.aoMasterMesh && !this.aoMasterMesh.isDisposed()) {
      pushUnique([this.aoMasterMesh], 'thin_ao');
    }
    if (this.tracerPool.length > 0 && !this.tracerPool[0].mesh.isDisposed()) {
      pushUnique([this.tracerPool[0].mesh], 'fx');
    }
    if (this.muzzleFlashPool.length > 0 && !this.muzzleFlashPool[0].mesh.isDisposed()) {
      pushUnique([this.muzzleFlashPool[0].mesh], 'fx');
    }
    return out;
  }

  public clearAllBots(): void {
    for (const r of this.activeRagdolls) r.deactivate();
    this.activeRagdolls.length = 0;
    for (const b of this.bots) {
      b.dispose((rig) => {
        if (rig.team === 'attacker') {
          this.attackerRigPool.push(rig);
        } else {
          this.defenderRigPool.push(rig);
        }
      });
    }
    this.bots.length = 0;
    this.botBySlotId.clear();
    this.botByHitboxId.clear();
    this.botWeaponOverrides.clear();
    this.botGunGameTiers.clear();
    this.botMeleeCooldowns.clear();
    this.botBlastTargets.length = 0;
    this.enabled = false;
    this.hideThinInstanceBatches();
  }

  private hideThinInstanceBatches(): void {
    if (this.atkWeaponBatch) {
      for (const m of this.atkWeaponBatch.meshes) m.isVisible = false;
    }
    if (this.defWeaponBatch) {
      for (const m of this.defWeaponBatch.meshes) m.isVisible = false;
    }
    if (this.knifeWeaponBatch) {
      for (const m of this.knifeWeaponBatch.meshes) m.isVisible = false;
    }
    if (this.aoMasterMesh) this.aoMasterMesh.isVisible = false;
    for (const t of this.tracerPool) {
      t.lifeSec = 0;
      t.mesh.setEnabled(false);
    }
  }

  /**
   * Spawns the complete AI squad for the active match mode (`ffa`, `gun_game`, `tdm`, `endless`, `bomb_5v5`, `training_grounds`)
   * excluding the local player and any human P2P remote slots.
   */
  public configureForMatchRound(
    mode: GameMode,
    roster: readonly RosterSlot[],
    humanSlotIds: ReadonlySet<string>,
  ): void {
    this.clearAllBots();
    this.ensureWeaponBatchesReady();
    this.refreshOccluderCache();
    this.activeMode = mode;
    // Reset per-round/per-mode counters cleanly so each mode & round reports exact uncontaminated telemetry!
    this.wallsReinforcedTotal = 0;
    this.rotationHolesOpenedTotal = 0;
    this.breachesExecutedTotal = 0;
    this.refragTradesTotal = 0;
    this.botShotsFired = 0;
    this.botEliminationsTotal = 0;
    this.respawnsExecutedTotal = 0;
    this.aiTickMsAccum = 0;
    this.aiTickSamples = 0;
    this.attackerBlackboard.resetForRound(Math.random() < 0.5 ? 'A' : 'B');
    this.defenderBlackboard.resetForRound('A');

    if (mode === 'sandbox') {
      this.enabled = false;
      return;
    }

    this.enabled = true;

    const atkSpawns = this.mapWorld.attackerSpawns;
    const defSpawns = this.mapWorld.defenderSpawns;

    if (mode === 'ffa' || mode === 'gun_game') {
      // Free-For-All & Gun Game: spawn up to 9 independent rival bots distributed across ALL map spawn points!
      const allSpawns = [...atkSpawns, ...defSpawns];
      const ffaSlots = roster.filter((s) => !humanSlotIds.has(s.slotId));
      ffaSlots.forEach((slot, idx) => {
        // Reserve spawn index 0 for the local player; spread bots evenly around the remaining 15 maze spawns!
        const spIdx =
          allSpawns.length > 1
            ? 1 + Math.floor(((idx * (allSpawns.length - 1)) / Math.max(1, ffaSlots.length)) % (allSpawns.length - 1))
            : 0;
        const sp = allSpawns[spIdx];
        const fallback = sp ? sp.position.clone() : this.mapWorld.spawnFootPos.clone();
        const pos = fallback.clone();
        const yaw = sp ? sp.yawRad : this.mapWorld.spawnYawRad;
        if (this.navMesh.isReady()) {
          const snapped = this.navMesh.getClosestPoint(pos);
          if (
            Vector3.Distance(snapped, pos) < 2.2 &&
            Math.abs(snapped.y - pos.y) <= 0.45 &&
            !this.isPointInsideBotWalls(snapped.x, snapped.y, snapped.z, 0.42)
          ) {
            pos.copyFrom(snapped);
          }
        }
        const clearPos = this.ensureClearBotSpawnPos(pos, fallback);
        this.spawnSingleBot(slot.slotId, slot.team, slot.operatorId, 'roamer_1', clearPos, yaw);
        const spawned = this.botBySlotId.get(slot.slotId);
        if (spawned) {
          spawned.maxHp = 100;
          spawned.hp = 100;
        }
        if (mode === 'gun_game') {
          this.setBotGunGameTier(slot.slotId, slot.gunGameTier ?? 0);
        }
      });
      this.flushThinInstanceBatches();
      return;
    }

    if (mode === 'endless') {
      // Endless Wave Survival: 9 hostile defender NPCs spawned farthest from player's start spawn, zero friendly bots!
      const playerStart = atkSpawns[0]?.position ?? this.mapWorld.spawnFootPos;
      const farSpawns = [...atkSpawns.slice(1), ...defSpawns].sort(
        (a, b) => Vector3.DistanceSquared(b.position, playerStart) - Vector3.DistanceSquared(a.position, playerStart),
      );
      const hostileSlots = roster.filter((s) => !humanSlotIds.has(s.slotId) && s.team === 'defender');
      hostileSlots.forEach((slot, idx) => {
        const sp = farSpawns[idx % Math.max(1, farSpawns.length)];
        const fallback = sp ? sp.position.clone() : this.mapWorld.spawnFootPos.clone();
        const pos = fallback.clone();
        const yaw = sp ? sp.yawRad : this.mapWorld.spawnYawRad;
        if (this.navMesh.isReady()) {
          const snapped = this.navMesh.getClosestPoint(pos);
          if (
            Vector3.Distance(snapped, pos) < 2.2 &&
            Math.abs(snapped.y - pos.y) <= 0.45 &&
            !this.isPointInsideBotWalls(snapped.x, snapped.y, snapped.z, 0.42)
          ) {
            pos.copyFrom(snapped);
          }
        }
        const clearPos = this.ensureClearBotSpawnPos(pos, fallback);
        this.spawnSingleBot(slot.slotId, 'defender', slot.operatorId, 'roamer_1', clearPos, yaw);
        const spawned = this.botBySlotId.get(slot.slotId);
        if (spawned) {
          spawned.maxHp = 100;
          spawned.hp = 100;
        }
      });
      this.flushThinInstanceBatches();
      return;
    }

    if (mode === 'training_grounds') {
      // Solo / Co-op Training Grounds: spawn all Defender bot slots defined by the match roster!
      const defSlots = roster.filter((s) => s.team === 'defender' && !humanSlotIds.has(s.slotId));
      const thCount = Math.max(8, defSlots.length);
      const defSlotIds =
        defSlots.length > 0
          ? defSlots.map((s) => s.slotId)
          : Array.from({ length: thCount }, (_, i) => `th_def_${i}`);
      const roleMap = assignTacticalRolesForTeam('defender', defSlotIds);

      for (let i = 0; i < defSlotIds.length; i++) {
        const slotId = defSlotIds[i];
        const opId = defSlots[i]?.operatorId ?? DEFENDER_IDS[i % DEFENDER_IDS.length];
        const sp = this.pickSpawnForIndex('defender', i, atkSpawns, defSpawns);
        this.spawnSingleBot(slotId, 'defender', opId, roleMap.get(slotId) ?? 'anchor_a', sp.pos, sp.yaw);
      }
      this.flushThinInstanceBatches();
      return;
    }

    // 5v5 Bomb or Team Deathmatch: spawn AI for every non-human slot in the 10-slot roster!
    const atkSlots = roster.filter((s) => s.team === 'attacker' && !humanSlotIds.has(s.slotId));
    const defSlots = roster.filter((s) => s.team === 'defender' && !humanSlotIds.has(s.slotId));

    const atkRoles = assignTacticalRolesForTeam(
      'attacker',
      atkSlots.map((s) => s.slotId),
    );
    const defRoles = assignTacticalRolesForTeam(
      'defender',
      defSlots.map((s) => s.slotId),
    );

    const localTeamNow = this.callbacks.getLocalPlayerState().team;
    atkSlots.forEach((slot, idx) => {
      const sp = this.pickSpawnForIndex(
        'attacker',
        idx + (localTeamNow === 'attacker' ? 1 : 0),
        atkSpawns,
        defSpawns,
      );
      this.spawnSingleBot(
        slot.slotId,
        'attacker',
        slot.operatorId,
        atkRoles.get(slot.slotId) ?? 'pair_1_lead',
        sp.pos,
        sp.yaw,
      );
      if (mode === 'tdm') {
        const spawned = this.botBySlotId.get(slot.slotId);
        if (spawned) {
          spawned.maxHp = 100;
          spawned.hp = 100;
        }
      }
    });

    defSlots.forEach((slot, idx) => {
      const sp = this.pickSpawnForIndex(
        'defender',
        idx + (localTeamNow === 'defender' ? 1 : 0),
        atkSpawns,
        defSpawns,
      );
      this.spawnSingleBot(
        slot.slotId,
        'defender',
        slot.operatorId,
        defRoles.get(slot.slotId) ?? 'anchor_a',
        sp.pos,
        sp.yaw,
      );
      if (mode === 'tdm') {
        const spawned = this.botBySlotId.get(slot.slotId);
        if (spawned) {
          spawned.maxHp = 100;
          spawned.hp = 100;
        }
      }
    });

    // Pair Attacker Lead + Refrag buddies on the Team Blackboard
    const findByRole = (role: string) => this.bots.find((b) => b.team === 'attacker' && b.role === role);
    const p1Lead = findByRole('pair_1_lead');
    const p1Refrag = findByRole('pair_1_refrag');
    if (p1Lead && p1Refrag) {
      p1Lead.buddySlotId = p1Refrag.slotId;
      p1Refrag.buddySlotId = p1Lead.slotId;
    }
    const p2Lead = findByRole('pair_2_lead');
    const p2Refrag = findByRole('pair_2_refrag');
    if (p2Lead && p2Refrag) {
      p2Lead.buddySlotId = p2Refrag.slotId;
      p2Refrag.buddySlotId = p2Lead.slotId;
    }

    // Assign AI Defuser carrier if local player is Defender
    const localState = this.callbacks.getLocalPlayerState();
    if (localState.team === 'defender' && atkSlots.length > 0) {
      this.attackerBlackboard.setDefuserCarrier(atkSlots[0].slotId);
    } else {
      this.attackerBlackboard.setDefuserCarrier(localState.slotId);
    }

    this.flushThinInstanceBatches();
  }

  /**
   * Classic COD-style safe respawn picker for FFA & TDM:
   * Evaluates candidate spawns and picks the point that maximizes distance to the nearest live hostile,
   * avoiding spawn traps and instant back-stabs inside the continuous maze.
   */
  public pickSafeLocalRespawn(localTeam: TeamSide): { pos: Vector3; yaw: number } {
    const local = this.callbacks.getLocalPlayerState();
    return this.pickBestDynamicSpawn(localTeam, local.slotId);
  }

  private pickBestDynamicSpawn(team: TeamSide, excludeSlotId: string): { pos: Vector3; yaw: number } {
    const isFfa = this.isFreeForAllMode();
    const allSpawns =
      isFfa
        ? [...this.mapWorld.attackerSpawns, ...this.mapWorld.defenderSpawns]
        : team === 'attacker'
          ? [...this.mapWorld.attackerSpawns, ...this.mapWorld.defenderSpawns]
          : [...this.mapWorld.defenderSpawns, ...this.mapWorld.attackerSpawns];

    if (allSpawns.length === 0) {
      return { pos: this.mapWorld.spawnFootPos.clone(), yaw: this.mapWorld.spawnYawRad };
    }

    const local = this.callbacks.getLocalPlayerState();
    let bestSp = allSpawns[0];
    let bestScore = -1e9;

    for (let i = 0; i < allSpawns.length; i++) {
      const sp = allSpawns[i];
      let minHostileDist = 999;
      let minAnyDist = 999;

      if (local.alive && local.slotId !== excludeSlotId) {
        const d = Vector3.Distance(sp.position, local.footPos);
        if (d < minAnyDist) minAnyDist = d;
        const hostile = isFfa || local.team !== team;
        if (hostile && d < minHostileDist) minHostileDist = d;
      }

      for (let bIdx = 0; bIdx < this.bots.length; bIdx++) {
        const b = this.bots[bIdx];
        if (!b.alive || b.slotId === excludeSlotId) continue;
        const d = Vector3.Distance(sp.position, b.footPos);
        if (d < minAnyDist) minAnyDist = d;
        const hostile = isFfa || b.team !== team;
        if (hostile && d < minHostileDist) minHostileDist = d;
      }

      // Strongly penalize spawns within 2.5m of ANY body, and prefer >= 10m from nearest enemy with mild jitter
      const crowdPenalty = minAnyDist < 2.5 ? -20 : 0;
      const score = Math.min(28, minHostileDist) + crowdPenalty + Math.random() * 2.2;
      if (score > bestScore) {
        bestScore = score;
        bestSp = sp;
      }
    }

    const pos = bestSp.position.clone();
    if (this.navMesh.isReady()) {
      const snapped = this.navMesh.getClosestPoint(pos);
      if (
        Vector3.Distance(snapped, pos) < 2.0 &&
        Math.abs(snapped.y - pos.y) <= 0.45 &&
        !this.isPointInsideBotWalls(snapped.x, snapped.y, snapped.z, 0.42)
      ) {
        pos.copyFrom(snapped);
      }
    }
    return { pos: this.ensureClearBotSpawnPos(pos, bestSp.position), yaw: bestSp.yawRad };
  }

  private ensureClearBotSpawnPos(candidate: Vector3, fallback: Vector3): Vector3 {
    if (!this.isPointInsideBotWalls(candidate.x, candidate.y, candidate.z, 0.42)) {
      return candidate;
    }
    if (!this.isPointInsideBotWalls(fallback.x, fallback.y, fallback.z, 0.42)) {
      return fallback.clone();
    }
    // Probe concentric wall-free rings around fallback so bots NEVER spawn intersecting a wall or large container/pillar!
    const radii = [0.35, 0.55, 1.05, 1.6, 2.2, 2.9, 3.8, 4.8];
    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      for (let ai = 0; ai < 16; ai++) {
        const ang = (ai / 16) * Math.PI * 2;
        const cx = fallback.x + Math.cos(ang) * r;
        const cz = fallback.z + Math.sin(ang) * r;
        if (!this.isPointInsideBotWalls(cx, fallback.y, cz, 0.44)) {
          return new Vector3(cx, fallback.y, cz);
        }
      }
    }
    // Final guarantee: pick the nearest verified wall-free spawn point or tactical waypoint on the same floor
    let bestPos: Vector3 | null = null;
    let bestDistSq = Infinity;
    const consider = (p: Vector3): void => {
      if (Math.abs(p.y - fallback.y) > 0.65) return;
      if (this.isPointInsideBotWalls(p.x, p.y, p.z, 0.44)) return;
      const dSq = Vector3.DistanceSquared(p, fallback);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestPos = p;
      }
    };
    for (let i = 0; i < this.mapWorld.attackerSpawns.length; i++) {
      consider(this.mapWorld.attackerSpawns[i].position);
    }
    for (let i = 0; i < this.mapWorld.defenderSpawns.length; i++) {
      consider(this.mapWorld.defenderSpawns[i].position);
    }
    for (let i = 0; i < this.mapWorld.tacticalWaypoints.length; i++) {
      consider(this.mapWorld.tacticalWaypoints[i].position);
    }
    return bestPos ? (bestPos as Vector3).clone() : fallback.clone();
  }

  /**
   * Spawns a brand-new hostile reinforcement bot live mid-run in Endless Mode (NO CAP / NO LIMIT!).
   * Uses thin-instanced shared weapons & smart farthest-from-player wall-clear placement.
   */
  public spawnEndlessReinforcement(slot: RosterSlot): boolean {
    if (!this.enabled || this.activeMode !== 'endless') return false;
    if (this.botBySlotId.has(slot.slotId)) return false;
    const sp = this.pickBestDynamicSpawn('defender', slot.slotId);
    this.spawnSingleBot(slot.slotId, 'defender', slot.operatorId, 'roamer_1', sp.pos, sp.yaw);
    const spawned = this.botBySlotId.get(slot.slotId);
    if (spawned) {
      spawned.maxHp = 100;
      spawned.hp = 100;
    }
    this.flushThinInstanceBatches();
    return Boolean(spawned);
  }

  private pickSpawnForIndex(
    team: TeamSide,
    idx: number,
    atkSpawns: SpawnPointSpec[],
    defSpawns: SpawnPointSpec[],
  ): { pos: Vector3; yaw: number } {
    const list = team === 'attacker' ? atkSpawns : defSpawns;
    if (list.length === 0) {
      const fallback = this.mapWorld.spawnFootPos.clone();
      fallback.x += ((idx % 3) - 1) * 1.4;
      return { pos: this.ensureClearBotSpawnPos(fallback, this.mapWorld.spawnFootPos), yaw: this.mapWorld.spawnYawRad };
    }
    const spIdx =
      team === this.callbacks.getLocalPlayerState().team && list.length > 1
        ? 1 + ((idx - 1) % (list.length - 1))
        : idx % list.length;
    const sp = list[Math.max(0, spIdx)];
    // Clean lateral + rear flanking fan-out so teammates never stack on the player or intrude into the player's viewport (P1-1)
    const slotOffset =
      team === this.callbacks.getLocalPlayerState().team && list.length > 1
        ? Math.floor((idx - 1) / (list.length - 1))
        : Math.floor(idx / Math.max(1, list.length));
    const fan =
      slotOffset === 0
        ? 0
        : (slotOffset % 2 === 1 ? -1 : 1) * (2.6 + Math.floor((slotOffset - 1) / 2) * 1.55);
    const pos = sp.position.clone();
    if (Math.abs(fan) > 0.01) {
      const rightX = Math.cos(sp.yawRad);
      const rightZ = -Math.sin(sp.yawRad);
      const fwdX = -Math.sin(sp.yawRad);
      const fwdZ = -Math.cos(sp.yawRad);
      const candX = pos.x + rightX * fan - fwdX * 1.35;
      const candZ = pos.z + rightZ * fan - fwdZ * 1.35;
      // Only fan laterally if the corridor is actually clear — never fan a bot inside an adjacent wall!
      if (
        !this.isPointInsideBotWalls(candX, pos.y, candZ, 0.44) &&
        !this.isSegmentBlockedByBotWalls(pos.x, pos.z, candX, candZ, pos.y, 0.34)
      ) {
        pos.x = candX;
        pos.z = candZ;
      }
    }
    if (this.navMesh.isReady()) {
      const snapped = this.navMesh.getClosestPoint(pos);
      const tooCloseToPlayerSpawn =
        team === this.callbacks.getLocalPlayerState().team &&
        list.length > 0 &&
        Vector3.Distance(snapped, list[0].position) < 3.4;
      if (
        !tooCloseToPlayerSpawn &&
        Vector3.Distance(snapped, pos) < 2.2 &&
        Math.abs(snapped.y - pos.y) <= 0.45 &&
        !this.isPointInsideBotWalls(snapped.x, snapped.y, snapped.z, 0.42)
      ) {
        pos.copyFrom(snapped);
      }
    }
    return { pos: this.ensureClearBotSpawnPos(pos, sp.position), yaw: sp.yawRad };
  }

  private spawnSingleBot(
    slotId: string,
    team: TeamSide,
    operatorId: OperatorId,
    role: TacticalBotController['role'],
    pos: Vector3,
    yawRad: number,
  ): void {
    const pool = team === 'attacker' ? this.attackerRigPool : this.defenderRigPool;
    let pooledRig = pool.pop();
    if (!pooledRig) {
      pooledRig = this.createPooledRig(team);
    }
    const bot = new TacticalBotController(this.scene, this.assetRegistry, {
      slotId,
      team,
      operatorId,
      role,
      spawnPos: pos,
      spawnYawRad: yawRad,
      pooledRig,
    });
    const room = this.mapWorld.acousticGraph.findRoomAt([pos.x, pos.y + 0.5, pos.z]);
    bot.currentFloor = room?.floor ?? (pos.y < -1.2 ? 'B1' : pos.y > 2.0 ? '2F' : '1F');
    // Assign a spread-out initial patrol waypoint on an immediately reachable floor so 100% of TDM/roam bots mobilize!
    const wps = this.mapWorld.tacticalWaypoints;
    if (wps.length > 0) {
      const preferred: number[] = [];
      for (let wi = 0; wi < wps.length; wi++) {
        const w = wps[wi];
        if (Vector3.Distance(w.position, pos) < 4.5) continue;
        const isExt = w.floor === 'EXT';
        if (team === 'defender' && !isExt) preferred.push(wi);
        else if (team === 'attacker' && (isExt || w.floor === '1F')) preferred.push(wi);
      }
      if (preferred.length > 0) {
        bot.patrolWaypointIndex = preferred[this.bots.length % preferred.length];
      } else {
        bot.patrolWaypointIndex = (this.bots.length * 3) % wps.length;
      }
    }
    // Stagger initial Recast path queries so all 9 bots mobilize within ~0.32s with <10ms p99 CPU pacing
    bot.repathCooldownSec = (this.bots.length % 5) * 0.08;

    this.bots.push(bot);
    this.botBySlotId.set(slotId, bot);
    for (const m of bot.getHitboxMeshes()) {
      this.botByHitboxId.set(m.uniqueId, bot);
    }

    this.botBlastTargets.push({
      id: slotId,
      getWorldPosition: () => bot.torsoWorldPos,
      isAlive: () => bot.alive,
      applyBlastDamage: (damage, blastOrigin) => {
        // P2P Client never unilaterally kills/ragdolls AI bots locally — Host evaluates authoritative radial_blast!
        if (!this.authorityEnabled || !bot.alive) return;
        const dir = bot.torsoWorldPos.subtract(blastOrigin);
        const dist = Math.max(0.5, dir.length());
        dir.scaleInPlace(1 / dist);
        const local = this.callbacks.getLocalPlayerState();
        this.damageBot(
          bot,
          damage,
          'torso',
          dir,
          false,
          dist,
          local.slotId,
          local.callsign,
          local.team,
          'EXPLOSIVE',
          local.footPos,
        );
      },
    });
  }

  public setPhase(phase: MatchPhase): void {
    this.activePhase = phase;
    if (phase === 'action_phase') {
      // Attackers step out from spawn at Action Phase start with fresh paths
      for (const b of this.bots) {
        if (b.alive && b.team === 'attacker') {
          b.clearPath();
          b.repathCooldownSec = 0;
        }
      }
    }
  }

  /** External audio event hook (local player gunshots, breaches, explosions alert enemy AI realistically!). */
  public notifySoundEvent(
    sourceTeam: TeamSide,
    origin: Vector3,
    kind: 'gunshot' | 'breach' | 'footstep' | 'defuser',
  ): void {
    if (!this.enabled || !this.authorityEnabled) return;
    if (this.isFreeForAllMode()) {
      const weight = kind === 'breach' ? 1.0 : 0.85;
      this.attackerBlackboard.postAudioAlert(origin, kind, weight);
      this.defenderBlackboard.postAudioAlert(origin, kind, weight);
      return;
    }
    const listenerBb = sourceTeam === 'attacker' ? this.defenderBlackboard : this.attackerBlackboard;
    listenerBb.postAudioAlert(origin, kind, kind === 'breach' ? 1.0 : 0.85);
    if (kind === 'breach') {
      // Both teams hear structural wall breaches clearly!
      const sameBb = sourceTeam === 'attacker' ? this.attackerBlackboard : this.defenderBlackboard;
      sameBb.postAudioAlert(origin, kind, 0.9);
    }
  }

  /** Called by WeaponController when the local player shoots or melees a bot hitbox. */
  public handlePlayerBulletHit(params: {
    mesh: AbstractMesh;
    zone: HitZone;
    damage: number;
    rayDir: Vector3;
    distanceM: number;
    wallbang: boolean;
    weaponName: string;
    isMelee?: boolean;
  }): {
    hit: boolean;
    killed: boolean;
    hpRemaining: number;
    targetId: string;
    callsign: string;
    team: TeamSide;
  } | null {
    const bot = this.botByHitboxId.get(params.mesh.uniqueId);
    if (!bot || !bot.alive) return null;
    const local = this.callbacks.getLocalPlayerState();
    // Friendly-fire guard in team modes only (in FFA & Gun Game every other combatant is hostile!):
    if (this.activeMode !== 'sandbox' && !this.isFreeForAllMode() && bot.team === local.team) {
      this.callbacks.onFriendlyFireBlocked?.(bot.callsign);
      return null;
    }

    // On P2P Clients, Host owns authoritative bot HP/kills via lag-compensated `fire_shot` -> `hit_confirm`!
    if (!this.authorityEnabled) {
      const predictedKill = params.zone === 'head' || bot.hp - params.damage <= 0;
      return {
        hit: true,
        killed: predictedKill,
        hpRemaining: Math.max(0, bot.hp - params.damage),
        targetId: bot.slotId,
        callsign: bot.callsign,
        team: bot.team,
      };
    }

    const res = this.damageBot(
      bot,
      params.damage,
      params.zone,
      params.rayDir,
      params.wallbang,
      params.distanceM,
      local.slotId,
      local.callsign,
      local.team,
      params.weaponName,
      local.footPos,
      Boolean(params.isMelee),
    );
    return {
      hit: true,
      killed: res.killed,
      hpRemaining: res.hp,
      targetId: bot.slotId,
      callsign: bot.callsign,
      team: bot.team,
    };
  }

  /** Applies direct tactical gadget damage (Claymore, Tripwire EDD, electrified wire) to an enemy AI bot. */
  public applyGadgetDamageToBot(
    slotId: string,
    damage: number,
    sourcePos: Vector3,
    weaponLabel: string,
  ): { hp: number; killed: boolean } | null {
    if (!this.authorityEnabled) return null;
    const bot = this.botBySlotId.get(slotId);
    if (!bot || !bot.alive) return null;
    const local = this.callbacks.getLocalPlayerState();
    const dir = bot.torsoWorldPos.subtract(sourcePos);
    const dist = Math.max(0.5, dir.length());
    dir.scaleInPlace(1 / dist);
    return this.damageBot(
      bot,
      damage,
      'torso',
      dir,
      false,
      dist,
      local.slotId,
      local.callsign,
      local.team,
      weaponLabel,
      sourcePos,
    );
  }

  /** Blinds/disorients enemy AI bots caught inside a Flashbang, Concussion mine, or AEGIS Strobe cone! */
  public applyFlashOrConcussionToBots(
    origin: Vector3,
    radiusM: number,
    durationSec: number,
    attackerTeam: TeamSide,
    coneDir?: Vector3,
  ): number {
    if (!this.authorityEnabled) return 0;
    const rSq = radiusM * radiusM;
    let affected = 0;
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive || (!this.isFreeForAllMode() && bot.team === attackerTeam)) continue;
      const dx = bot.eyePos.x - origin.x;
      const dy = bot.eyePos.y - origin.y;
      const dz = bot.eyePos.z - origin.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > rSq) continue;
      const dist = Math.sqrt(Math.max(0.01, dSq));
      if (coneDir) {
        const dot = (dx * coneDir.x + dy * coneDir.y + dz * coneDir.z) / dist;
        if (dot < 0.35) continue;
      }
      if (dist > 2.2 && !this.hasClearLineOfSight(origin, bot.eyePos, dist)) {
        continue;
      }
      const falloff = Math.max(0.45, 1 - dist / (radiusM * 1.15));
      bot.blindTimerSec = Math.max(bot.blindTimerSec, durationSec * falloff);
      bot.slowTimerSec = Math.max(bot.slowTimerSec, durationSec * 0.6 * falloff);
      bot.visibleTargetId = null;
      bot.burstShotsLeft = 0;
      bot.reactionTimerSec = Math.max(bot.reactionTimerSec, 0.55);
      affected += 1;
    }
    return affected;
  }

  /** Slows enemy AI bots walking through razor wire and shocks them if powered by VOLT battery! */
  public applyBarbedWireToBot(slotId: string, electrified: boolean, wirePos: Vector3): void {
    if (!this.authorityEnabled) return;
    const bot = this.botBySlotId.get(slotId);
    if (!bot || !bot.alive) return;
    bot.slowTimerSec = Math.max(bot.slowTimerSec, 0.35);
    if (electrified && bot.wireShockCooldownSec <= 0) {
      bot.wireShockCooldownSec = 0.75;
      this.applyGadgetDamageToBot(slotId, 6, wirePos, 'ELECTRIFIED WIRE');
      this.portalAudio.emitTacticalCue('shock', wirePos, 14);
    }
  }

  /** Host-authoritative damage entry for P2P lag-compensated remote-client shots against live AI bots. */
  public damageBotBySlotId(params: {
    slotId: string;
    damage: number;
    zone: HitZone;
    impulseDir: Vector3;
    distanceM: number;
    killerSlotId: string;
    killerCallsign: string;
    killerTeam: TeamSide;
    weaponName: string;
    killerPos: Vector3;
  }): { hp: number; killed: boolean } | null {
    const bot = this.botBySlotId.get(params.slotId);
    if (
      !bot ||
      !bot.alive ||
      bot.slotId === params.killerSlotId ||
      (!this.isFreeForAllMode() && bot.team === params.killerTeam)
    ) {
      return null;
    }
    return this.damageBot(
      bot,
      params.damage,
      params.zone,
      params.impulseDir,
      false,
      params.distanceM,
      params.killerSlotId,
      params.killerCallsign,
      params.killerTeam,
      params.weaponName,
      params.killerPos,
    );
  }

  /** Applies an authoritative Host `hit_confirm` for a bot directly on a P2P Client (instant ragdoll + HP). */
  public applyAuthoritativeBotHitOnClient(params: {
    slotId: string;
    damage: number;
    killed: boolean;
    zone: HitZone;
    impulseDir: Vector3;
  }): void {
    if (this.authorityEnabled) return;
    const bot = this.botBySlotId.get(params.slotId);
    if (!bot || !bot.alive) return;
    bot.hp = Math.max(0, bot.hp - params.damage);
    if (params.killed) {
      bot.setAliveState(false);
      const rag = this.allocateRagdoll();
      if (rag) {
        rag.activate({
          id: `client_bot_rag_${bot.slotId}_${++this.botEliminationsTotal}`,
          footPosition: bot.footPos.clone(),
          yawRad: bot.yawRad,
          team: bot.team,
          visualRig: bot.rig,
          hitZone: params.zone,
          impulseDir: params.impulseDir.clone(),
          impulseStrength: params.zone === 'head' ? 14 : 10,
        });
      }
    }
  }

  public damageBot(
    bot: TacticalBotController,
    damage: number,
    zone: HitZone,
    impulseDir: Vector3,
    wallbang: boolean,
    distanceM: number,
    killerSlotId: string,
    killerCallsign: string,
    killerTeam: TeamSide,
    weaponName: string,
    killerPos: Vector3,
    isMelee = false,
  ): { hp: number; killed: boolean } {
    if (!bot.alive) return { hp: 0, killed: false };

    // Taking damage immediately alerts the victim & their team Blackboard toward the shooter!
    const victimBb = bot.team === 'attacker' ? this.attackerBlackboard : this.defenderBlackboard;
    victimBb.reportEnemySighting(killerSlotId, killerPos, 'audio');
    bot.aimTowardWorldPoint(killerPos);

    const res = bot.applyDamage(damage);
    if (res.killed) {
      this.botEliminationsTotal += 1;
      // Trigger authentic Havok ragdoll inheriting exact shot/blast momentum & driving victim's real Sketchfab rig!
      const rag = this.allocateRagdoll();
      if (rag) {
        rag.activate({
          id: `bot_rag_${bot.slotId}_${this.botEliminationsTotal}`,
          footPosition: bot.footPos.clone(),
          yawRad: bot.yawRad,
          team: bot.team,
          visualRig: bot.rig,
          hitZone: zone,
          impulseDir: impulseDir.clone(),
          impulseStrength: Math.min(36, Math.max(14, damage * 0.24 + (zone === 'head' ? 9 : 4))),
        });
      }

      // Check whether this kill was a coordinated Refrag trade!
      const killerBb = killerTeam === 'attacker' ? this.attackerBlackboard : this.defenderBlackboard;
      const refragCheck = killerBb.getActiveRefragAlert(bot.footPos, 18.0, 6.0);
      const wasRefrag = Boolean(refragCheck && refragCheck.killerId === bot.slotId);
      if (wasRefrag) {
        this.refragTradesTotal += 1;
      }

      // Notify victim's squad so their paired buddy bot swings for a Refrag!
      victimBb.postRefragAlert(bot.slotId, bot.footPos, killerSlotId, killerPos);
      killerBb.clearEnemyIntel(bot.slotId);

      // Reassign Attacker Defuser carrier if the AI carrier was eliminated before planting
      if (
        bot.team === 'attacker' &&
        this.attackerBlackboard.getDefuserCarrier() === bot.slotId
      ) {
        const nextCarrier = this.bots.find((b) => b.alive && b.team === 'attacker');
        this.attackerBlackboard.setDefuserCarrier(nextCarrier?.slotId ?? null);
      }

      // Start snappy respawn timer in FFA/TDM (2.2s), Gun Game (3.0s), and Endless (1.5s nonstop wave!)
      if (this.activeMode === 'gun_game') {
        bot.respawnTimerSec = 3.0;
      } else if (this.activeMode === 'tdm' || this.activeMode === 'ffa') {
        bot.respawnTimerSec = 2.2;
      } else if (this.activeMode === 'endless') {
        bot.respawnTimerSec = 1.5;
      }

      this.callbacks.onBotEliminatedTarget({
        killerSlotId,
        killerCallsign,
        killerTeam,
        victimSlotId: bot.slotId,
        victimCallsign: bot.callsign,
        victimTeam: bot.team,
        weaponName,
        headshot: zone === 'head',
        wallbang,
        distanceM,
        wasRefrag,
        isMelee,
      });
    }
    return res;
  }

  /** Shares the pooled Havok ragdoll allocator with P2P remote peer eliminations (zero extra meshes!). */
  public spawnExternalRagdoll(params: {
    id: string;
    footPosition: Vector3;
    yawRad: number;
    team: TeamSide;
    visualRig?: TacticalOperatorRig | null;
    hitZone: HitZone;
    impulseDir: Vector3;
  }): void {
    const rag = this.allocateRagdoll();
    if (!rag) return;
    rag.activate({
      id: params.id,
      footPosition: params.footPosition.clone(),
      yawRad: params.yawRad,
      team: params.team,
      visualRig: params.visualRig,
      hitZone: params.hitZone,
      impulseDir: params.impulseDir.clone(),
      impulseStrength: params.hitZone === 'head' ? 14 : 10,
    });
  }

  private allocateRagdoll(): HumanoidRagdoll | null {
    for (const r of this.ragdollPool) {
      if (!r.isActive()) {
        if (!this.activeRagdolls.includes(r)) this.activeRagdolls.push(r);
        return r;
      }
    }
    const oldest = this.activeRagdolls.shift();
    if (!oldest) return null;
    oldest.deactivate();
    this.activeRagdolls.push(oldest);
    return oldest;
  }

  public getActiveRagdolls(): HumanoidRagdoll[] {
    return this.activeRagdolls.filter((r) => r.isActive());
  }

  /**
   * Main per-frame AI simulation tick (zero-GC hot path, <= 2 NavMesh repaths/frame, staggered 8 Hz perception).
   */
  public update(
    dt: number,
    defuserState: { planted: boolean; plantedPosition: [number, number, number] | null },
  ): void {
    const t0 = performance.now();

    // Update active ragdolls & fading tracer bolts even during killcam!
    for (let i = this.activeRagdolls.length - 1; i >= 0; i--) {
      this.activeRagdolls[i].update(dt);
    }
    const activeCamPos = this.scene.activeCamera?.position;
    for (const t of this.tracerPool) {
      if (t.lifeSec > 0) {
        t.lifeSec -= dt;
        if (t.lifeSec <= 0) {
          t.mesh.setEnabled(false);
        } else {
          const progress = 1 - t.lifeSec / t.maxLifeSec;
          const distAlong = t.streakLen * 0.5 + progress * Math.max(0, t.travelDist - t.streakLen);
          const cx = t.startX + t.dirX * distAlong;
          const cy = t.startY + t.dirY * distAlong;
          const cz = t.startZ + t.dirZ * distAlong;
          t.mesh.position.set(cx, cy, cz);
          // Hide streak whenever its body passes within 2.4m of the player camera lens so it never balloons across the screen
          if (activeCamPos) {
            const camDistSq =
              (cx - activeCamPos.x) * (cx - activeCamPos.x) +
              (cy - activeCamPos.y) * (cy - activeCamPos.y) +
              (cz - activeCamPos.z) * (cz - activeCamPos.z);
            const minClear = 2.4 + t.streakLen * 0.5;
            if (camDistSq < minClear * minClear) {
              t.mesh.setEnabled(false);
              continue;
            }
          }
          t.mesh.setEnabled(true);
          const taper = 0.5 + 0.5 * (t.lifeSec / t.maxLifeSec);
          t.mesh.scaling.set(taper, taper, t.streakLen);
        }
      }
    }
    for (let i = 0; i < this.muzzleFlashPool.length; i++) {
      const f = this.muzzleFlashPool[i];
      if (f.lifeSec > 0) {
        f.lifeSec -= dt;
        if (f.lifeSec <= 0) {
          f.mesh.setEnabled(false);
        } else {
          const s = 0.55 + 0.85 * (f.lifeSec / f.maxLifeSec);
          f.mesh.scaling.set(s, s, s * 1.4);
        }
      }
    }
    if (this.defWeaponUsingFallback) {
      this.ensureWeaponBatchesReady();
    }

    if (!this.enabled || this.bots.length === 0) {
      return;
    }

    // On P2P Clients, Host drives bot logic; Client smoothly renders interpolated poses!
    if (!this.authorityEnabled) {
      for (const b of this.bots) {
        if (b.alive) b.updateRotationAndAnimation(dt);
      }
      return;
    }

    this.attackerBlackboard.tick(dt);
    this.defenderBlackboard.tick(dt);

    // Freeze combat/locomotion during Operator Select, Killcam, Side Swap, Victory
    const canSimulate =
      this.activePhase === 'prep_phase' ||
      this.activePhase === 'action_phase' ||
      this.activePhase === 'post_plant';

    if (!canSimulate) {
      for (const b of this.bots) {
        if (b.alive) b.updateRotationAndAnimation(dt);
      }
      return;
    }

    // Handle FFA, TDM, Gun Game & Endless automatic bot respawns (farthest-from-enemy smart spawn selection)
    if (
      (this.activeMode === 'tdm' ||
        this.activeMode === 'ffa' ||
        this.activeMode === 'gun_game' ||
        this.activeMode === 'endless') &&
      this.activePhase === 'action_phase'
    ) {
      for (let i = 0; i < this.bots.length; i++) {
        const b = this.bots[i];
        if (!b.alive && b.respawnTimerSec > 0) {
          b.respawnTimerSec -= dt;
          if (b.respawnTimerSec <= 0) {
            const sp = this.pickBestDynamicSpawn(b.team, b.slotId);
            b.respawnAt(sp.pos, sp.yaw);
            b.magAmmo = Math.max(1, this.getActiveWeaponSpec(b).magSize);
            this.botMeleeCooldowns.set(b.slotId, 0);
            this.respawnsExecutedTotal += 1;
          }
        }
      }
    }

    // Build unified combatant target list (zero extra allocations via reused array)
    this.buildTargetList(dt);

    this.aiStepCounter += 1;
    const isPrepPhase = this.activePhase === 'prep_phase';
    const runPerceptionThisTick = !isPrepPhase && (this.aiStepCounter & 1) === 0;

    // Alternating staggered perception vs. Recast repath so Babylon raycasts & WASM A* never stack on one 60 Hz step
    if (runPerceptionThisTick && this.bots.length > 0) {
      const idx = this.perceptionCursor % this.bots.length;
      this.perceptionCursor += 1;
      const bot = this.bots[idx];
      if (bot.alive) {
        this.updateBotPerception(bot);
      }
    }

    // Decision + Pathing (repath on odd ticks in combat, or every tick in Prep Phase when perception is inactive)
    let repathBudget = isPrepPhase || !runPerceptionThisTick ? 1 : 0;
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive) continue;

      bot.stateHoldSec += dt;
      bot.repathCooldownSec = Math.max(0, bot.repathCooldownSec - dt);
      bot.strafePhase += dt * 2.1;
      const meleeCd = this.botMeleeCooldowns.get(bot.slotId) ?? 0;
      if (meleeCd > 0) {
        this.botMeleeCooldowns.set(bot.slotId, Math.max(0, meleeCd - dt));
      }
      if (bot.blindTimerSec > 0) {
        bot.blindTimerSec = Math.max(0, bot.blindTimerSec - dt);
        bot.visibleTargetId = null;
        bot.burstShotsLeft = 0;
        bot.targetYawRad += dt * 1.45;
      }
      if (bot.slowTimerSec > 0) {
        bot.slowTimerSec = Math.max(0, bot.slowTimerSec - dt);
      }
      if (bot.wireShockCooldownSec > 0) {
        bot.wireShockCooldownSec = Math.max(0, bot.wireShockCooldownSec - dt);
      }

      if (bot.reloadTimerSec > 0) {
        bot.reloadTimerSec = Math.max(0, bot.reloadTimerSec - dt);
        if (bot.reloadTimerSec <= 0) {
          bot.magAmmo = Math.max(1, this.getActiveWeaponSpec(bot).magSize);
        }
      }

      // Track named compass room / floor (zero-GC reused scratch tuple)
      this.roomQueryScratch[0] = bot.footPos.x;
      this.roomQueryScratch[1] = bot.footPos.y + 0.5;
      this.roomQueryScratch[2] = bot.footPos.z;
      const room = this.mapWorld.acousticGraph.findRoomAt(this.roomQueryScratch);
      if (room) bot.currentFloor = room.floor;

      // Compute mild separation vector from nearby friendly bots so squads fan cleanly through doorways
      let sepX = 0;
      let sepZ = 0;
      for (let j = 0; j < this.bots.length; j++) {
        if (i === j) continue;
        const other = this.bots[j];
        if (!other.alive || Math.abs(other.footPos.y - bot.footPos.y) > 1.4) continue;
        const dx = bot.footPos.x - other.footPos.x;
        const dz = bot.footPos.z - other.footPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-4 && dSq < 1.35 * 1.35) {
          const d = Math.sqrt(dSq);
          const push = (1.35 - d) * 2.0;
          sepX += (dx / d) * push;
          sepZ += (dz / d) * push;
        }
      }

      const prevFootX = bot.footPos.x;
      const prevFootY = bot.footPos.y;
      const prevFootZ = bot.footPos.z;

      if (this.activePhase === 'prep_phase') {
        repathBudget = this.stepPrepPhaseBot(bot, dt, sepX, sepZ, repathBudget);
      } else {
        repathBudget = this.stepActionOrPostPlantBot(
          bot,
          dt,
          sepX,
          sepZ,
          repathBudget,
          defuserState,
        );
      }

      // Ironclad 2-Layer Wall Collision & NavMesh Containment Guard:
      // 1) Physical swept circle-vs-AABB/OBB + live SoftWall/Barricade/Glass/Voxel wall slider (0% wall clipping, even pre-NavMesh).
      // 2) Connected-polygon NavMesh `moveAlongSurface` (grounds boots on floors/ramps/stairs and NEVER teleports across walls!).
      {
        const strictStrafe = bot.state === 'engage_combat';
        const movedSq =
          (bot.footPos.x - prevFootX) * (bot.footPos.x - prevFootX) +
          (bot.footPos.y - prevFootY) * (bot.footPos.y - prevFootY) +
          (bot.footPos.z - prevFootZ) * (bot.footPos.z - prevFootZ);
        if (movedSq > 1e-6 || bot.speedMps > 0.05) {
          this.scratchPrevFoot.set(prevFootX, prevFootY, prevFootZ);
          const hitWallPhys = this.resolveBotWallMove(
            prevFootX,
            prevFootY,
            prevFootZ,
            bot.footPos.x,
            bot.footPos.z,
            this.scratchResolvedPos,
            0.36,
            bot.footPos.y,
          );
          let finalX = this.scratchResolvedPos.x;
          let finalY = bot.footPos.y;
          let finalZ = this.scratchResolvedPos.z;
          let hitBoundary = hitWallPhys;

          if (this.navMesh.isReady()) {
            this.scratchResolvedPos.y = finalY;
            const navRes = this.navMesh.moveAlongSurface(
              this.scratchPrevFoot,
              this.scratchResolvedPos,
              this.scratchNavPos,
            );
            if (navRes.ok && Math.abs(navRes.pos.y - prevFootY) <= 1.15) {
              const postHit = this.resolveBotWallMove(
                prevFootX,
                prevFootY,
                prevFootZ,
                navRes.pos.x,
                navRes.pos.z,
                this.scratchFinalPos,
                0.36,
                navRes.pos.y,
              );
              const endClearAtNavY = !this.isPointInsideBotWalls(
                this.scratchFinalPos.x,
                navRes.pos.y,
                this.scratchFinalPos.z,
                0.24,
              );
              const segClearFull = !this.isSegmentBlockedByBotWalls(
                prevFootX,
                prevFootZ,
                this.scratchFinalPos.x,
                this.scratchFinalPos.z,
                prevFootY,
                0.04,
                navRes.pos.y,
              );
              const segClearAtPrev =
                segClearFull ||
                !this.isSegmentBlockedByBotWalls(
                  prevFootX,
                  prevFootZ,
                  this.scratchFinalPos.x,
                  this.scratchFinalPos.z,
                  prevFootY,
                  0.04,
                );
              const stepDist = Math.hypot(this.scratchFinalPos.x - prevFootX, this.scratchFinalPos.z - prevFootZ);
              const prevStuck = this.isPointInsideBotWalls(prevFootX, prevFootY, prevFootZ, 0.16);
              if (endClearAtNavY && (segClearFull || (segClearAtPrev && stepDist <= 0.72) || (prevStuck && stepDist <= 1.15))) {
                finalX = this.scratchFinalPos.x;
                finalY = navRes.pos.y;
                finalZ = this.scratchFinalPos.z;
                hitBoundary = hitBoundary || navRes.hitBoundary || postHit;
              } else {
                finalX = prevFootX;
                finalY = prevFootY;
                finalZ = prevFootZ;
                hitBoundary = true;
              }
            } else {
              // NavMesh rejected step (ledge/void): stay strictly on last valid walkable floor
              finalX = prevFootX;
              finalY = prevFootY;
              finalZ = prevFootZ;
              hitBoundary = true;
            }
          }

          bot.footPos.set(finalX, finalY, finalZ);
          if (this.isPointInsideBotWalls(bot.footPos.x, bot.footPos.y, bot.footPos.z, 0.18)) {
            const rescued = this.ensureClearBotSpawnPos(bot.footPos, bot.footPos);
            bot.footPos.copyFrom(rescued);
            bot.repathCooldownSec = 0.05;
            hitBoundary = true;
          }
          const actualMoved = Math.hypot(bot.footPos.x - prevFootX, bot.footPos.z - prevFootZ);
          if (hitBoundary && actualMoved < 0.012 && bot.speedMps > 0.35) {
            bot.speedMps = 0;
            if (strictStrafe) {
              bot.strafePhase += Math.PI * 0.85;
            } else {
              bot.repathCooldownSec = Math.min(bot.repathCooldownSec, 0.2);
            }
          }
          bot.syncTransform();
        }
      }

      // Hard personal-space depenetration (0.95m shoulder clearance) gated by physical wall collision + NavMesh moveAlongSurface
      if (((this.aiTickSamples + i) & 1) === 0) {
        let depX = 0;
        let depZ = 0;
        for (let j = 0; j < this.bots.length; j++) {
          if (i === j) continue;
          const other = this.bots[j];
          if (!other.alive || Math.abs(other.footPos.y - bot.footPos.y) > 1.2) continue;
          const dx = bot.footPos.x - other.footPos.x;
          const dz = bot.footPos.z - other.footPos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < 0.95 * 0.95) {
            const d = Math.sqrt(Math.max(1e-6, dSq));
            const nx = d > 0.01 ? dx / d : (i < j ? 1 : -1);
            const nz = d > 0.01 ? dz / d : 0;
            const push = (0.95 - d) * 0.55;
            depX += nx * push;
            depZ += nz * push;
          }
        }
        const depMagSq = depX * depX + depZ * depZ;
        if (depMagSq > 1e-4) {
          const depMag = Math.sqrt(depMagSq);
          const scale = depMag > 0.22 ? 0.22 / depMag : 1;
          const curX = bot.footPos.x;
          const curY = bot.footPos.y;
          const curZ = bot.footPos.z;
          this.resolveBotWallMove(
            curX,
            curY,
            curZ,
            curX + depX * scale,
            curZ + depZ * scale,
            this.scratchPos,
          );
          if (this.navMesh.isReady()) {
            this.scratchPrevFoot.set(curX, curY, curZ);
            const navDep = this.navMesh.moveAlongSurface(
              this.scratchPrevFoot,
              this.scratchPos,
              this.scratchNavPos,
            );
            if (
              navDep.ok &&
              Math.abs(navDep.pos.y - curY) <= 0.45 &&
              !this.isSegmentBlockedByBotWalls(curX, curZ, navDep.pos.x, navDep.pos.z, curY, 0.04, navDep.pos.y) &&
              !this.isPointInsideBotWalls(navDep.pos.x, navDep.pos.y, navDep.pos.z, 0.34)
            ) {
              bot.footPos.copyFrom(navDep.pos);
              bot.syncTransform();
            }
          } else if (!this.isSegmentBlockedByBotWalls(curX, curZ, this.scratchPos.x, this.scratchPos.z, curY, 0.04)) {
            bot.footPos.set(this.scratchPos.x, curY, this.scratchPos.z);
            bot.syncTransform();
          }
        }
      }

      if (this.bots.length > 16) {
        const lp = this.callbacks.getLocalPlayerState().footPos;
        const distSq = Vector3.DistanceSquared(bot.footPos, lp);
        if (distSq > 28 * 28 && ((i + this.aiStepCounter) & 1) === 1) {
          continue;
        }
        bot.updateRotationAndAnimation(distSq > 28 * 28 ? dt * 2 : dt);
      } else {
        bot.updateRotationAndAnimation(dt);
      }
    }

    const elapsed = performance.now() - t0;
    this.aiTickMsAccum += elapsed;
    this.aiTickSamples += 1;
  }

  // =========================================================================
  // PHYSICAL BOT WALL COLLISION & SMOOTH WALL-SLIDING (ZERO-GC HOT PATH)
  // =========================================================================
  private static segmentIntersectsAabb2D(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
  ): boolean {
    const dx = x1 - x0;
    const dz = z1 - z0;
    let tmin = 0;
    let tmax = 1;
    if (Math.abs(dx) < 1e-8) {
      if (x0 < minX || x0 > maxX) return false;
    } else {
      const inv = 1 / dx;
      let t1 = (minX - x0) * inv;
      let t2 = (maxX - x0) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return false;
    }
    if (Math.abs(dz) < 1e-8) {
      if (z0 < minZ || z0 > maxZ) return false;
    } else {
      const inv = 1 / dz;
      let t1 = (minZ - z0) * inv;
      let t2 = (maxZ - z0) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return false;
    }
    return tmax >= 0 && tmin <= 1;
  }

  private static segmentIntersectsObb2D(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    cx: number,
    cz: number,
    hx: number,
    hz: number,
    ux: number,
    uz: number,
    vx: number,
    vz: number,
    pad: number,
  ): boolean {
    const rx0 = x0 - cx;
    const rz0 = z0 - cz;
    const rx1 = x1 - cx;
    const rz1 = z1 - cz;
    const lx0 = rx0 * ux + rz0 * uz;
    const lz0 = rx0 * vx + rz0 * vz;
    const lx1 = rx1 * ux + rz1 * uz;
    const lz1 = rx1 * vx + rz1 * vz;
    return TacticalBotManager.segmentIntersectsAabb2D(
      lx0,
      lz0,
      lx1,
      lz1,
      -(hx + pad),
      -(hz + pad),
      hx + pad,
      hz + pad,
    );
  }

  /**
   * Returns true if the horizontal segment (x0,z0)->(x1,z1) at bot elevation `footY` crosses ANY solid static wall,
   * rotated obstacle, intact soft wall, intact barricade, intact glass partition, or intact destructible voxel volume.
   */
  public isSegmentBlockedByBotWalls(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    footY: number,
    padRadius = 0.06,
    footY2 = footY,
  ): boolean {
    const minFootY = footY < footY2 ? footY : footY2;
    const maxFootY = footY > footY2 ? footY : footY2;
    const botMinY = minFootY + 0.44;
    const botMaxY = maxFootY + 1.65;
    const segMinX = (x0 < x1 ? x0 : x1) - padRadius;
    const segMaxX = (x0 > x1 ? x0 : x1) + padRadius;
    const segMinZ = (z0 < z1 ? z0 : z1) - padRadius;
    const segMaxZ = (z0 > z1 ? z0 : z1) + padRadius;

    // 1. Axis-aligned static walls, pillars, crates, railings, counters & cover
    const bounds = this.botWallAabbBounds;
    const meshes = this.botWallAabbMeshes;
    for (let i = 0, off = 0; i < meshes.length; i++, off += 6) {
      const bMinY = bounds[off + 1];
      const bMaxY = bounds[off + 4];
      if (bMaxY <= botMinY || bMinY >= botMaxY) continue;
      const bMinX = bounds[off];
      const bMaxX = bounds[off + 3];
      if (bMaxX < segMinX || bMinX > segMaxX) continue;
      const bMinZ = bounds[off + 2];
      const bMaxZ = bounds[off + 5];
      if (bMaxZ < segMinZ || bMinZ > segMaxZ) continue;
      const m = meshes[i];
      if (!m.isEnabled() || !m.checkCollisions) continue;
      if (
        TacticalBotManager.segmentIntersectsAabb2D(
          x0,
          z0,
          x1,
          z1,
          bMinX - padRadius,
          bMinZ - padRadius,
          bMaxX + padRadius,
          bMaxZ + padRadius,
        )
      ) {
        return true;
      }
    }

    // 2. Yaw-rotated static OBB obstacles (angled containers, BearCat, tilted vault door)
    for (let i = 0; i < this.botWallObbs.length; i++) {
      const o = this.botWallObbs[i];
      if (o.maxY <= botMinY || o.minY >= botMaxY) continue;
      if (!o.mesh.isEnabled() || !o.mesh.checkCollisions) continue;
      if (
        TacticalBotManager.segmentIntersectsObb2D(
          x0,
          z0,
          x1,
          z1,
          o.cx,
          o.cz,
          o.hx,
          o.hz,
          o.ux,
          o.uz,
          o.vx,
          o.vz,
          padRadius,
        )
      ) {
        return true;
      }
    }

    // 3. Live intact SoftWalls (automatically open the instant `hasWalkableBreach()` becomes true!)
    const softWalls = this.mapWorld.killhouse.softWalls;
    for (let i = 0; i < softWalls.length; i++) {
      const sw = softWalls[i];
      if (sw.hasWalkableBreach()) continue;
      const p = sw.root.position;
      if (p.y + sw.height <= botMinY || p.y >= botMaxY) continue;
      const wm = sw.root.getWorldMatrix().m;
      const lenX = Math.hypot(wm[0], wm[2]) || 1;
      const lenZ = Math.hypot(wm[8], wm[10]) || 1;
      if (
        TacticalBotManager.segmentIntersectsObb2D(
          x0,
          z0,
          x1,
          z1,
          p.x,
          p.z,
          sw.width * 0.5,
          Math.max(0.14, sw.thickness * 0.5),
          wm[0] / lenX,
          wm[2] / lenX,
          wm[8] / lenZ,
          wm[10] / lenZ,
          padRadius,
        )
      ) {
        return true;
      }
    }

    // 4. Live intact DoorBarricades
    const barricades = this.mapWorld.killhouse.barricades;
    for (let i = 0; i < barricades.length; i++) {
      const bar = barricades[i];
      if (bar.isCollapsed() || bar.isVaultable()) continue;
      const p = bar.root.position;
      if (p.y + bar.height <= botMinY || p.y >= botMaxY) continue;
      const wm = bar.root.getWorldMatrix().m;
      const lenX = Math.hypot(wm[0], wm[2]) || 1;
      const lenZ = Math.hypot(wm[8], wm[10]) || 1;
      if (
        TacticalBotManager.segmentIntersectsObb2D(
          x0,
          z0,
          x1,
          z1,
          p.x,
          p.z,
          bar.width * 0.5,
          0.16,
          wm[0] / lenX,
          wm[2] / lenX,
          wm[8] / lenZ,
          wm[10] / lenZ,
          padRadius,
        )
      ) {
        return true;
      }
    }

    // 5. Live intact ShatterableGlassPanes
    const glassPanes = this.mapWorld.killhouse.glassPanes;
    for (let i = 0; i < glassPanes.length; i++) {
      const gp = glassPanes[i];
      if (gp.isShattered()) continue;
      const p = gp.mesh.position;
      const minY = p.y - gp.height * 0.5;
      const maxY = p.y + gp.height * 0.5;
      if (maxY <= botMinY || minY >= botMaxY) continue;
      const wm = gp.mesh.getWorldMatrix().m;
      const lenX = Math.hypot(wm[0], wm[2]) || 1;
      const lenZ = Math.hypot(wm[8], wm[10]) || 1;
      if (
        TacticalBotManager.segmentIntersectsObb2D(
          x0,
          z0,
          x1,
          z1,
          p.x,
          p.z,
          gp.width * 0.5,
          0.12,
          wm[0] / lenX,
          wm[2] / lenX,
          wm[8] / lenZ,
          wm[10] / lenZ,
          padRadius,
        )
      ) {
        return true;
      }
    }

    // 6. Live intact DestructibleConcreteVolumes (voxel walls/pillars/barriers)
    const voxels = this.mapWorld.killhouse.concreteVolumes ?? [];
    for (let i = 0; i < voxels.length; i++) {
      const vol = voxels[i];
      if (vol.getIntactRatio() <= 0.12) continue;
      const p = vol.root.position;
      if (p.y + vol.height <= botMinY || p.y >= botMaxY) continue;
      const hw = vol.width * 0.5;
      const hd = vol.depth * 0.5;
      if (
        TacticalBotManager.segmentIntersectsAabb2D(
          x0,
          z0,
          x1,
          z1,
          p.x - hw - padRadius,
          p.z - hd - padRadius,
          p.x + hw + padRadius,
          p.z + hd + padRadius,
        )
      ) {
        return true;
      }
    }
    return false;
  }

  /** Returns true if a bot body cylinder of radius `radius` at (x, footY, z) penetrates ANY solid/live wall. */
  public isPointInsideBotWalls(x: number, footY: number, z: number, radius = 0.32): boolean {
    return this.isSegmentBlockedByBotWalls(x, z, x, z, footY, radius);
  }

  /**
   * Resolves a bot's horizontal move `(prevX, prevZ) -> (candX, candZ)` against ALL static & live wall colliders
   * using anti-tunneling axis separation + 3-pass 2D circle-vs-box sliding (keeps bot radius >= 0.36m off walls!).
   */
  private resolveBotWallMove(
    prevX: number,
    prevY: number,
    prevZ: number,
    candX: number,
    candZ: number,
    outPos: Vector3,
    radius = 0.36,
    nextY = prevY,
  ): boolean {
    let x = candX;
    let z = candZ;
    let hitWall = false;

    const minFootY = prevY < nextY ? prevY : nextY;
    const maxFootY = prevY > nextY ? prevY : nextY;
    const prevInsideAtPrev = this.isPointInsideBotWalls(prevX, prevY, prevZ, 0.08);
    const prevInsideAtMin =
      minFootY !== prevY ? this.isPointInsideBotWalls(prevX, minFootY, prevZ, 0.08) : prevInsideAtPrev;

    // Step 1: Anti-tunneling guard (prevents thin walls/glass from ever being stepped straight through)
    if (!prevInsideAtPrev && !prevInsideAtMin && this.isSegmentBlockedByBotWalls(prevX, prevZ, x, z, prevY, 0.06, nextY)) {
      hitWall = true;
      const canX = !this.isSegmentBlockedByBotWalls(prevX, prevZ, candX, prevZ, prevY, 0.06, nextY);
      const canZ = !this.isSegmentBlockedByBotWalls(prevX, prevZ, prevX, candZ, prevY, 0.06, nextY);
      if (canX && !canZ) {
        x = candX;
        z = prevZ;
      } else if (canZ && !canX) {
        x = prevX;
        z = candZ;
      } else {
        x = prevX;
        z = prevZ;
      }
    }

    const botMinY = minFootY + 0.44;
    const botMaxY = maxFootY + 1.65;
    const rSq = radius * radius;
    const bounds = this.botWallAabbBounds;
    const meshes = this.botWallAabbMeshes;

    const pushOutAabb = (minX: number, minZ: number, maxX: number, maxZ: number): void => {
      if (x + radius <= minX || x - radius >= maxX || z + radius <= minZ || z - radius >= maxZ) return;
      const cx = x < minX ? minX : x > maxX ? maxX : x;
      const cz = z < minZ ? minZ : z > maxZ ? maxZ : z;
      const dx = x - cx;
      const dz = z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq >= rSq) return;
      hitWall = true;
      if (dSq > 1e-8) {
        const d = Math.sqrt(dSq);
        const push = radius - d + 0.002;
        x += (dx / d) * push;
        z += (dz / d) * push;
      } else {
        // Center inside box: eject out the nearest face
        const dLeft = Math.abs(x - minX);
        const dRight = Math.abs(maxX - x);
        const dBack = Math.abs(z - minZ);
        const dFront = Math.abs(maxZ - z);
        const m = Math.min(dLeft, dRight, dBack, dFront);
        if (m === dLeft) x = minX - radius - 0.002;
        else if (m === dRight) x = maxX + radius + 0.002;
        else if (m === dBack) z = minZ - radius - 0.002;
        else z = maxZ + radius + 0.002;
      }
    };

    const pushOutObb = (
      ocx: number,
      ocz: number,
      hx: number,
      hz: number,
      ux: number,
      uz: number,
      vx: number,
      vz: number,
    ): void => {
      const rx = x - ocx;
      const rz = z - ocz;
      const lx = rx * ux + rz * uz;
      const lz = rx * vx + rz * vz;
      if (lx + radius <= -hx || lx - radius >= hx || lz + radius <= -hz || lz - radius >= hz) return;
      const clx = lx < -hx ? -hx : lx > hx ? hx : lx;
      const clz = lz < -hz ? -hz : lz > hz ? hz : lz;
      const dlx = lx - clx;
      const dlz = lz - clz;
      const dSq = dlx * dlx + dlz * dlz;
      if (dSq >= rSq) return;
      hitWall = true;
      let plx = 0;
      let plz = 0;
      if (dSq > 1e-8) {
        const d = Math.sqrt(dSq);
        const push = radius - d + 0.002;
        plx = (dlx / d) * push;
        plz = (dlz / d) * push;
      } else {
        const dL = Math.abs(lx + hx);
        const dR = Math.abs(hx - lx);
        const dB = Math.abs(lz + hz);
        const dF = Math.abs(hz - lz);
        const m = Math.min(dL, dR, dB, dF);
        if (m === dL) plx = -(hx + radius + 0.002) - lx;
        else if (m === dR) plx = hx + radius + 0.002 - lx;
        else if (m === dB) plz = -(hz + radius + 0.002) - lz;
        else plz = hz + radius + 0.002 - lz;
      }
      x += plx * ux + plz * vx;
      z += plx * uz + plz * vz;
    };

    // Step 2: 3-pass iterative circle-vs-box wall slide
    const softWalls = this.mapWorld.killhouse.softWalls;
    const barricades = this.mapWorld.killhouse.barricades;
    const glassPanes = this.mapWorld.killhouse.glassPanes;
    const voxels = this.mapWorld.killhouse.concreteVolumes ?? [];

    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0, off = 0; i < meshes.length; i++, off += 6) {
        const bMinY = bounds[off + 1];
        const bMaxY = bounds[off + 4];
        if (bMaxY <= botMinY || bMinY >= botMaxY) continue;
        const m = meshes[i];
        if (!m.isEnabled() || !m.checkCollisions) continue;
        pushOutAabb(bounds[off], bounds[off + 2], bounds[off + 3], bounds[off + 5]);
      }
      for (let i = 0; i < this.botWallObbs.length; i++) {
        const o = this.botWallObbs[i];
        if (o.maxY <= botMinY || o.minY >= botMaxY) continue;
        if (!o.mesh.isEnabled() || !o.mesh.checkCollisions) continue;
        pushOutObb(o.cx, o.cz, o.hx, o.hz, o.ux, o.uz, o.vx, o.vz);
      }
      for (let i = 0; i < softWalls.length; i++) {
        const sw = softWalls[i];
        if (sw.hasWalkableBreach()) continue;
        const p = sw.root.position;
        if (p.y + sw.height <= botMinY || p.y >= botMaxY) continue;
        const wm = sw.root.getWorldMatrix().m;
        const lenX = Math.hypot(wm[0], wm[2]) || 1;
        const lenZ = Math.hypot(wm[8], wm[10]) || 1;
        pushOutObb(
          p.x,
          p.z,
          sw.width * 0.5,
          Math.max(0.14, sw.thickness * 0.5),
          wm[0] / lenX,
          wm[2] / lenX,
          wm[8] / lenZ,
          wm[10] / lenZ,
        );
      }
      for (let i = 0; i < barricades.length; i++) {
        const bar = barricades[i];
        if (bar.isCollapsed() || bar.isVaultable()) continue;
        const p = bar.root.position;
        if (p.y + bar.height <= botMinY || p.y >= botMaxY) continue;
        const wm = bar.root.getWorldMatrix().m;
        const lenX = Math.hypot(wm[0], wm[2]) || 1;
        const lenZ = Math.hypot(wm[8], wm[10]) || 1;
        pushOutObb(
          p.x,
          p.z,
          bar.width * 0.5,
          0.16,
          wm[0] / lenX,
          wm[2] / lenX,
          wm[8] / lenZ,
          wm[10] / lenZ,
        );
      }
      for (let i = 0; i < glassPanes.length; i++) {
        const gp = glassPanes[i];
        if (gp.isShattered()) continue;
        const p = gp.mesh.position;
        if (p.y + gp.height * 0.5 <= botMinY || p.y - gp.height * 0.5 >= botMaxY) continue;
        const wm = gp.mesh.getWorldMatrix().m;
        const lenX = Math.hypot(wm[0], wm[2]) || 1;
        const lenZ = Math.hypot(wm[8], wm[10]) || 1;
        pushOutObb(
          p.x,
          p.z,
          gp.width * 0.5,
          0.12,
          wm[0] / lenX,
          wm[2] / lenX,
          wm[8] / lenZ,
          wm[10] / lenZ,
        );
      }
      for (let i = 0; i < voxels.length; i++) {
        const vol = voxels[i];
        if (vol.getIntactRatio() <= 0.12) continue;
        const p = vol.root.position;
        if (p.y + vol.height <= botMinY || p.y >= botMaxY) continue;
        const hw = vol.width * 0.5;
        const hd = vol.depth * 0.5;
        pushOutAabb(p.x - hw, p.z - hd, p.x + hw, p.z + hd);
      }
    }

    // Step 3: Final anti-tunneling safety check — never permit a corner pushout to pop onto the opposite side of a wall!
    if (!prevInsideAtPrev && !prevInsideAtMin) {
      if (this.isSegmentBlockedByBotWalls(prevX, prevZ, x, z, prevY, 0.04, nextY)) {
        x = prevX;
        z = prevZ;
        hitWall = true;
      }
    } else {
      const ejectDist = Math.hypot(x - prevX, z - prevZ);
      const stillBlocked =
        this.isPointInsideBotWalls(x, minFootY, z, 0.08) ||
        ejectDist > 1.25 ||
        (!prevInsideAtPrev && this.isSegmentBlockedByBotWalls(prevX, prevZ, x, z, prevY, 0.04));
      if (stillBlocked) {
        x = prevX;
        z = prevZ;
        hitWall = true;
      }
    }

    outPos.set(x, nextY, z);
    return hitWall;
  }

  private buildTargetList(dt = 1 / 60): void {
    this.allTargetsScratch.length = 0;
    const local = this.callbacks.getLocalPlayerState();
    if (Number.isFinite(this.lastLocalPlayerX) && Number.isFinite(this.lastLocalPlayerZ) && dt > 1e-4) {
      const moved = Math.hypot(
        local.footPos.x - this.lastLocalPlayerX,
        local.footPos.z - this.lastLocalPlayerZ,
      );
      const instSpeed = moved > 5.0 ? 0 : moved / dt; // Ignore respawn teleports
      this.localPlayerSpeedHoriz += (instSpeed - this.localPlayerSpeedHoriz) * Math.min(1, dt * 10);
    }
    this.lastLocalPlayerX = local.footPos.x;
    this.lastLocalPlayerZ = local.footPos.z;
    this.allTargetsScratch.push({
      id: local.slotId,
      callsign: local.callsign,
      team: local.team,
      footPos: local.footPos,
      eyePos: local.eyePos,
      alive: local.alive,
      isLocalPlayer: true,
    });
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      this.allTargetsScratch.push({
        id: b.slotId,
        callsign: b.callsign,
        team: b.team,
        footPos: b.footPos,
        eyePos: b.eyePos,
        alive: b.alive,
        isLocalPlayer: false,
      });
    }
    const remotes = this.callbacks.getRemotePeerTargets?.();
    if (remotes) {
      for (const r of remotes) this.allTargetsScratch.push(r);
    }
  }

  /**
   * Staggered ~7 Hz Perception:
   * 1) Distance² check (<= 32m) & multi-floor slab rejection (|dy| > 4.2m)
   * 2) 115° forward view cone check (or 360° within 4.5m close proximity)
   * 3) Fast early-out (`fastCheck=true`) 2-point (head + chest) world raycast LOS
   */
  private updateBotPerception(bot: TacticalBotController): void {
    if (bot.blindTimerSec > 0) {
      bot.visibleTargetId = null;
      return;
    }
    const bb = bot.team === 'attacker' ? this.attackerBlackboard : this.defenderBlackboard;
    const fwdX = -Math.sin(bot.yawRad);
    const fwdZ = -Math.cos(bot.yawRad);
    const ffaMode = this.isFreeForAllMode();
    const maxDistSq = ffaMode ? 36 * 36 : 32 * 32;

    let bestTarget: BotCombatTarget | null = null;
    let bestScore = -1;

    for (let i = 0; i < this.allTargetsScratch.length; i++) {
      const t = this.allTargetsScratch[i];
      const isFriendly = ffaMode ? t.id === bot.slotId : t.team === bot.team;
      if (!t.alive || isFriendly) continue;

      const dx = t.eyePos.x - bot.eyePos.x;
      const dy = t.eyePos.y - bot.eyePos.y;
      if (Math.abs(dy) > 4.2) continue;
      const dz = t.eyePos.z - bot.eyePos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > maxDistSq || distSq < 0.04) continue;

      const dist = Math.sqrt(distSq);
      const horizLen = Math.hypot(dx, dz);
      if (dist > 5.0 && horizLen > 0.05) {
        const dot = (dx * fwdX + dz * fwdZ) / horizLen;
        // 120 deg FOV cone (cos(60 deg) = 0.50)
        if (dot < 0.48) continue;
      }

      // Check smoke occlusion before raycasting
      if (this.isLineBlockedBySmoke(bot.eyePos, t.eyePos)) continue;

      // 2-point raycast LOS (eye & torso) — sees cleanly through breach holes and broken barricades!
      if (!this.hasClearLineOfSight(bot.eyePos, t.eyePos, dist)) {
        this.scratchPos.set(t.footPos.x, t.footPos.y + 1.12, t.footPos.z);
        if (!this.hasClearLineOfSight(bot.eyePos, this.scratchPos, dist)) {
          continue;
        }
      }

      const proximity01 = inverseLerp01(dist, 36, 2);
      const score = computeCompensatedUtility([proximity01, 0.85]);
      if (score > bestScore) {
        bestScore = score;
        bestTarget = t;
      }
    }

    if (bestTarget) {
      const switched = bot.visibleTargetId !== bestTarget.id;
      bot.visibleTargetId = bestTarget.id;
      bot.visibleTargetPos.copyFrom(bestTarget.footPos);
      if (switched) {
        // Human-fair acquisition delay: slower realistic reaction vs local player (0.42s - 0.66s) — ZERO aimbot snap!
        bot.reactionTimerSec = bestTarget.isLocalPlayer
          ? 0.42 + Math.random() * 0.24
          : (ffaMode ? 0.24 : 0.28) + Math.random() * 0.18;
      }
      bb.reportEnemySighting(bestTarget.id, bestTarget.footPos, 'visual');
    } else {
      bot.visibleTargetId = null;
    }
  }

  private isLineBlockedBySmoke(a: Vector3, b: Vector3): boolean {
    const plumes = this.mapWorld.killhouse.debris.getActiveSmokePlumePositions?.();
    if (!plumes || plumes.length === 0) return false;
    const abX = b.x - a.x;
    const abY = b.y - a.y;
    const abZ = b.z - a.z;
    const abLenSq = abX * abX + abY * abY + abZ * abZ;
    if (abLenSq < 1e-4) return false;
    for (let i = 0; i < plumes.length; i++) {
      const p = plumes[i];
      const t = Math.max(
        0,
        Math.min(
          1,
          ((p.position.x - a.x) * abX + (p.position.y - a.y) * abY + (p.position.z - a.z) * abZ) /
            abLenSq,
        ),
      );
      const cx = a.x + abX * t - p.position.x;
      const cy = a.y + abY * t - p.position.y;
      const cz = a.z + abZ * t - p.position.z;
      if (cx * cx + cy * cy + cz * cz <= p.radius * p.radius) {
        return true;
      }
    }
    return false;
  }

  private hasClearLineOfSight(origin: Vector3, target: Vector3, dist: number): boolean {
    const dx = (target.x - origin.x) / dist;
    const dy = (target.y - origin.y) / dist;
    const dz = (target.z - origin.z) / dist;
    const maxRayLen = Math.max(0.1, dist - 0.35);

    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const invX = Math.abs(dx) > 1e-8 ? 1 / dx : dx >= 0 ? 1e12 : -1e12;
    const invY = Math.abs(dy) > 1e-8 ? 1 / dy : dy >= 0 ? 1e12 : -1e12;
    const invZ = Math.abs(dz) > 1e-8 ? 1 / dz : dz >= 0 ? 1e12 : -1e12;

    const segMinX = ox < target.x ? ox : target.x;
    const segMaxX = ox > target.x ? ox : target.x;
    const segMinY = oy < target.y ? oy : target.y;
    const segMaxY = oy > target.y ? oy : target.y;
    const segMinZ = oz < target.z ? oz : target.z;
    const segMaxZ = oz > target.z ? oz : target.z;

    // 1. Ultra-fast zero-GC Kay-Kajiya slab test across all packed axis-aligned static/barricade box colliders
    const bounds = this.staticAabbBounds;
    const aabbMeshes = this.staticAabbMeshes;
    for (let i = 0, off = 0; i < aabbMeshes.length; i++, off += 6) {
      const bMinX = bounds[off];
      const bMaxX = bounds[off + 3];
      if (bMaxX < segMinX || bMinX > segMaxX) continue;
      const bMinY = bounds[off + 1];
      const bMaxY = bounds[off + 4];
      if (bMaxY < segMinY || bMinY > segMaxY) continue;
      const bMinZ = bounds[off + 2];
      const bMaxZ = bounds[off + 5];
      if (bMaxZ < segMinZ || bMinZ > segMaxZ) continue;

      const m = aabbMeshes[i];
      if (!m.isEnabled() || !m.isPickable) continue;

      const tx1 = (bMinX - ox) * invX;
      const tx2 = (bMaxX - ox) * invX;
      let tmin = tx1 < tx2 ? tx1 : tx2;
      let tmax = tx1 > tx2 ? tx1 : tx2;

      const ty1 = (bMinY - oy) * invY;
      const ty2 = (bMaxY - oy) * invY;
      const tyMin = ty1 < ty2 ? ty1 : ty2;
      const tyMax = ty1 > ty2 ? ty1 : ty2;
      if (tyMin > tmin) tmin = tyMin;
      if (tyMax < tmax) tmax = tyMax;
      if (tmin > tmax) continue;

      const tz1 = (bMinZ - oz) * invZ;
      const tz2 = (bMaxZ - oz) * invZ;
      const tzMin = tz1 < tz2 ? tz1 : tz2;
      const tzMax = tz1 > tz2 ? tz1 : tz2;
      if (tzMin > tmin) tmin = tzMin;
      if (tzMax < tmax) tmax = tzMax;

      if (tmax >= 0 && tmin <= tmax && tmin >= 0 && tmin <= maxRayLen) {
        return false;
      }
    }

    // 2. Exact triangle-level check ONLY on destructible soft walls (with real breach holes!), vertical floors & rotated colliders
    const complex = this.complexOccluders;
    if (complex.length > 0) {
      this.scratchDir.set(dx, dy, dz);
      this.scratchRay.origin.copyFrom(origin);
      this.scratchRay.direction.copyFrom(this.scratchDir);
      this.scratchRay.length = maxRayLen;
      for (let i = 0; i < complex.length; i++) {
        const m = complex[i];
        if (!m.isEnabled() || !m.isPickable) continue;
        const bb = m.getBoundingInfo().boundingBox;
        const bMin = bb.minimumWorld;
        const bMax = bb.maximumWorld;
        if (
          bMax.x < segMinX ||
          bMin.x > segMaxX ||
          bMax.y < segMinY ||
          bMin.y > segMaxY ||
          bMax.z < segMinZ ||
          bMin.z > segMaxZ
        ) {
          continue;
        }
        if (!this.scratchRay.intersectsBox(bb)) continue;
        const hit = this.scratchRay.intersectsMesh(m, true);
        if (hit.hit && hit.distance <= maxRayLen) return false;
      }
    }
    return true;
  }

  private pickClosestOccluder(
    origin: Vector3,
    end: Vector3,
    dir: Vector3,
    maxLen: number,
  ): { distance: number; pickedPoint: Vector3 } | null {
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dx = dir.x;
    const dy = dir.y;
    const dz = dir.z;
    const invX = Math.abs(dx) > 1e-8 ? 1 / dx : dx >= 0 ? 1e12 : -1e12;
    const invY = Math.abs(dy) > 1e-8 ? 1 / dy : dy >= 0 ? 1e12 : -1e12;
    const invZ = Math.abs(dz) > 1e-8 ? 1 / dz : dz >= 0 ? 1e12 : -1e12;

    const segMinX = ox < end.x ? ox : end.x;
    const segMaxX = ox > end.x ? ox : end.x;
    const segMinY = oy < end.y ? oy : end.y;
    const segMaxY = oy > end.y ? oy : end.y;
    const segMinZ = oz < end.z ? oz : end.z;
    const segMaxZ = oz > end.z ? oz : end.z;

    let bestDist = maxLen;
    let found = false;

    const bounds = this.staticAabbBounds;
    const aabbMeshes = this.staticAabbMeshes;
    for (let i = 0, off = 0; i < aabbMeshes.length; i++, off += 6) {
      const bMinX = bounds[off];
      const bMaxX = bounds[off + 3];
      if (bMaxX < segMinX || bMinX > segMaxX) continue;
      const bMinY = bounds[off + 1];
      const bMaxY = bounds[off + 4];
      if (bMaxY < segMinY || bMinY > segMaxY) continue;
      const bMinZ = bounds[off + 2];
      const bMaxZ = bounds[off + 5];
      if (bMaxZ < segMinZ || bMinZ > segMaxZ) continue;

      const m = aabbMeshes[i];
      if (!m.isEnabled() || !m.isPickable) continue;

      const tx1 = (bMinX - ox) * invX;
      const tx2 = (bMaxX - ox) * invX;
      let tmin = tx1 < tx2 ? tx1 : tx2;
      let tmax = tx1 > tx2 ? tx1 : tx2;

      const ty1 = (bMinY - oy) * invY;
      const ty2 = (bMaxY - oy) * invY;
      const tyMin = ty1 < ty2 ? ty1 : ty2;
      const tyMax = ty1 > ty2 ? ty1 : ty2;
      if (tyMin > tmin) tmin = tyMin;
      if (tyMax < tmax) tmax = tyMax;
      if (tmin > tmax) continue;

      const tz1 = (bMinZ - oz) * invZ;
      const tz2 = (bMaxZ - oz) * invZ;
      const tzMin = tz1 < tz2 ? tz1 : tz2;
      const tzMax = tz1 > tz2 ? tz1 : tz2;
      if (tzMin > tmin) tmin = tzMin;
      if (tzMax < tmax) tmax = tzMax;

      if (tmax >= 0 && tmin <= tmax && tmin >= 0 && tmin < bestDist) {
        bestDist = tmin;
        found = true;
      }
    }

    const complex = this.complexOccluders;
    if (complex.length > 0) {
      this.scratchRay.origin.copyFrom(origin);
      this.scratchRay.direction.copyFrom(dir);
      this.scratchRay.length = bestDist;
      for (let i = 0; i < complex.length; i++) {
        const m = complex[i];
        if (!m.isEnabled() || !m.isPickable) continue;
        const bb = m.getBoundingInfo().boundingBox;
        const bMin = bb.minimumWorld;
        const bMax = bb.maximumWorld;
        if (
          bMax.x < segMinX ||
          bMin.x > segMaxX ||
          bMax.y < segMinY ||
          bMin.y > segMaxY ||
          bMax.z < segMinZ ||
          bMin.z > segMaxZ
        ) {
          continue;
        }
        if (!this.scratchRay.intersectsBox(bb)) continue;
        const hit = this.scratchRay.intersectsMesh(m, false);
        if (hit.hit && hit.pickedPoint && hit.distance < bestDist) {
          bestDist = hit.distance;
          this.scratchRay.length = bestDist;
          found = true;
        }
      }
    }

    if (!found) return null;
    this.scratchHitPoint.set(ox + dx * bestDist, oy + dy * bestDist, oz + dz * bestDist);
    return { distance: bestDist, pickedPoint: this.scratchHitPoint };
  }

  // =========================================================================
  // PREP PHASE AI: Defender Reinforcements & Rotation Hole + Attacker Droning
  // =========================================================================
  private stepPrepPhaseBot(
    bot: TacticalBotController,
    dt: number,
    sepX: number,
    sepZ: number,
    repathBudget: number,
  ): number {
    if (bot.team === 'attacker') {
      // Attackers hold safe exterior spawn during Prep while running Recon Drone scouting pulses!
      bot.setState('prep_drone');
      bot.crouch = true;
      bot.dronePulseTimerSec -= dt;
      if (bot.dronePulseTimerSec <= 0) {
        bot.dronePulseTimerSec = 9.0 + Math.random() * 4.0;
        const sites = this.mapWorld.killhouse.bombSites;
        if (sites.length > 0 && !this.attackerBlackboard.hasDiscoveredAnySite()) {
          const s = sites[0];
          this.attackerBlackboard.markSiteDiscovered(s.id);
          // Only notify local Attacker HUD — never leak Attacker drone discovery onto Defender HUD!
          if (this.callbacks.getLocalPlayerState().team === 'attacker') {
            this.callbacks.onBotDiscoveredSite?.(s.id);
          }
        }
        // Autonomous drone scan spots a Defender near the active site after realistic ingress delay
        const defBots = this.bots.filter((d) => d.alive && d.team === 'defender');
        if (defBots.length > 0) {
          const spotted = defBots[Math.floor(Math.random() * defBots.length)];
          this.attackerBlackboard.reportEnemySighting(spotted.slotId, spotted.footPos, 'drone_scan');
        }
      }
      return repathBudget;
    }

    // DEFENDER PREP PHASE:
    // 1) One Anchor claims & opens a real site-to-site rotation hole between Site A & Site B!
    const sites = this.mapWorld.killhouse.bombSites;
    const siteA = sites[0];
    const siteB = sites[1] ?? siteA;
    const softWalls = this.mapWorld.killhouse.softWalls;

    const rotWallCandidate = this.findSiteRotationWall(siteA?.center, siteB?.center);

    if (
      bot.role === 'anchor_a' &&
      !this.defenderBlackboard.isRotationHoleOpened() &&
      this.defenderBlackboard.tryClaimRotationHole(bot.slotId)
    ) {
      const rotWall = rotWallCandidate;
      if (rotWall && !rotWall.isWallReinforced() && !rotWall.hasWalkableBreach()) {
        bot.setState('prep_rotation');
        const horizDist = Math.hypot(
          bot.footPos.x - rotWall.root.position.x,
          bot.footPos.z - rotWall.root.position.z,
        );
        const sameFloor = Math.abs(bot.footPos.y - rotWall.root.position.y) < 1.25;
        if (sameFloor && horizDist <= 2.9) {
          bot.clearPath();
          bot.aimTowardWorldPoint(rotWall.root.position);
          bot.actionChannelSec += dt;
          if (bot.actionChannelSec >= 0.95) {
            const center = new Vector3(
              rotWall.root.position.x,
              rotWall.root.position.y + 1.15,
              rotWall.root.position.z,
            );
            rotWall.applyBlast(center, 1.35, 220, true);
            this.defenderBlackboard.markRotationHoleOpened();
            this.rotationHolesOpenedTotal += 1;
            bot.breachesExecuted += 1;
            this.portalAudio.emitTacticalCue('breach', center, 44);
            this.callbacks.onBotDestructionChanged?.();
            this.callbacks.onBotDestructionEvent?.({
              kind: 'soft_wall_breach',
              targetId: rotWall.id,
              pos: center,
              radiusM: 1.35,
            });
            bot.actionChannelSec = 0;
            bot.setState('hold_anchor');
          }
          return repathBudget;
        }
        const approach = this.getWallApproachPoint(rotWall, bot.footPos);
        if (repathBudget > 0 && (!bot.hasGoal || bot.repathCooldownSec <= 0)) {
          this.requestBotPath(bot, approach);
          repathBudget -= 1;
        }
        bot.stepLocomotion(dt, bot.getSprintSpeed(), sepX, sepZ, true);
        return repathBudget;
      } else {
        this.defenderBlackboard.markRotationHoleOpened();
      }
    }

    // 2) Defender Anchors reinforce priority site soft walls while Roamers immediately rotate to off-site choke points!
    if (bot.reinforceChargesLeft > 0 && bot.role.startsWith('anchor')) {
      const targetWall = this.findPriorityWallToReinforce(
        bot,
        siteA?.center,
        siteB?.center,
        rotWallCandidate?.id,
      );
      if (targetWall && softWalls.includes(targetWall)) {
        bot.setState('prep_reinforce');
        const horizDist = Math.hypot(
          bot.footPos.x - targetWall.root.position.x,
          bot.footPos.z - targetWall.root.position.z,
        );
        const sameFloor = Math.abs(bot.footPos.y - targetWall.root.position.y) < 1.25;
        if (sameFloor && horizDist <= 2.95) {
          bot.clearPath();
          bot.aimTowardWorldPoint(targetWall.root.position);
          bot.actionChannelSec += dt;
          if (bot.actionChannelSec >= 1.15) {
            if (targetWall.deployReinforcement()) {
              this.defenderBlackboard.releaseReinforceClaim(targetWall.id);
              bot.reinforceChargesLeft -= 1;
              bot.wallsReinforced += 1;
              this.wallsReinforcedTotal += 1;
              this.portalAudio.emitTacticalCue('gadget', targetWall.root.position, 22);
              this.callbacks.onBotDestructionChanged?.();
              this.callbacks.onBotDestructionEvent?.({
                kind: 'soft_wall_reinforce',
                targetId: targetWall.id,
                pos: targetWall.root.position.clone(),
              });
            }
            bot.actionChannelSec = 0;
          }
          return repathBudget;
        }
        const approach = this.getWallApproachPoint(targetWall, bot.footPos);
        if (repathBudget > 0 && (!bot.hasGoal || bot.repathCooldownSec <= 0)) {
          this.requestBotPath(bot, approach);
          repathBudget -= 1;
        }
        bot.stepLocomotion(dt, bot.getSprintSpeed(), sepX, sepZ, true);
        return repathBudget;
      }
    }

    // 3) Move to Anchor hold position or Roamer patrol floor during remaining Prep
    const anchorGoal = this.getDefenderPostureGoal(bot, siteA?.center, siteB?.center);
    if (anchorGoal) {
      const dist = Vector3.Distance(bot.footPos, anchorGoal);
      if (dist > 1.6) {
        bot.setState(bot.role.startsWith('roam') ? 'roam_flank' : 'hold_anchor');
        if (repathBudget > 0 && (!bot.hasGoal || bot.repathCooldownSec <= 0)) {
          this.requestBotPath(bot, anchorGoal);
          repathBudget -= 1;
        }
        bot.stepLocomotion(dt, bot.getWalkSpeed(), sepX, sepZ, true);
      } else {
        bot.setState('hold_anchor');
        bot.crouch = bot.role.startsWith('anchor');
        bot.leanDir = bot.role === 'anchor_a' ? -1 : bot.role === 'anchor_b' ? 1 : 0;
        bot.clearPath();
      }
    }

    return repathBudget;
  }

  /**
   * Computes an obstacle-free walkable standoff point 1.15m in front of the wall face
   * closest to `fromPos` so Recast never paths inside the soft-wall TileCache obstacle!
   */
  private getWallApproachPoint(
    wall: TacticalMapWorld['killhouse']['softWalls'][number],
    fromPos: Vector3,
  ): Vector3 {
    const n = wall.getWorldFrontNormal();
    const wp = wall.root.position;
    const dx = fromPos.x - wp.x;
    const dz = fromPos.z - wp.z;
    const side = dx * n.x + dz * n.z >= 0 ? 1 : -1;
    const candidate = new Vector3(wp.x + n.x * side * 1.15, wp.y, wp.z + n.z * side * 1.15);
    return this.navMesh.isReady() ? this.navMesh.getClosestPoint(candidate) : candidate;
  }

  private findSiteRotationWall(siteA?: Vector3, siteB?: Vector3) {
    if (!siteA || !siteB) return null;
    const mid = siteA.add(siteB).scale(0.5);
    let best = null;
    let bestDist = 7.5;
    for (const sw of this.mapWorld.killhouse.softWalls) {
      if (sw.isWallReinforced() || sw.hasWalkableBreach()) continue;
      if (Math.abs(sw.root.position.y - mid.y) > 1.4) continue;
      // Avoid opening exterior walls (e.g. Chalet garage doors) as Defender rotation holes!
      if (sw.id.includes('_ext_') || sw.id.includes('garage_ext')) continue;
      const d = Vector3.Distance(sw.root.position, mid);
      if (d < bestDist) {
        bestDist = d;
        best = sw;
      }
    }
    return best;
  }

  private findPriorityWallToReinforce(
    bot: TacticalBotController,
    siteA?: Vector3,
    siteB?: Vector3,
    reservedRotationWallId?: string,
  ) {
    const ref = siteA ?? bot.footPos;
    // Sticky commitment: keep the wall this bot already claimed until reinforced or breached (prevents claim thrashing!)
    const existingClaimId = this.defenderBlackboard.getClaimedReinforceWall(bot.slotId);
    if (existingClaimId && existingClaimId !== reservedRotationWallId) {
      const claimed = this.mapWorld.killhouse.softWalls.find((sw) => sw.id === existingClaimId);
      if (claimed && !claimed.isWallReinforced() && !claimed.hasWalkableBreach()) {
        return claimed;
      }
      this.defenderBlackboard.releaseReinforceClaim(existingClaimId);
    }

    let best = null;
    let bestScore = -1;
    for (const sw of this.mapWorld.killhouse.softWalls) {
      if (sw.isWallReinforced() || sw.hasWalkableBreach()) continue;
      if (reservedRotationWallId && sw.id === reservedRotationWallId) continue;
      if (this.defenderBlackboard.isReinforceWallClaimedByOther(sw.id, bot.slotId)) continue;
      if (Math.abs(sw.root.position.y - ref.y) > 1.6) continue;
      const dA = Vector3.Distance(sw.root.position, ref);
      const dB = siteB ? Vector3.Distance(sw.root.position, siteB) : dA;
      const minSiteD = Math.min(dA, dB);
      if (minSiteD > 12.5) continue;
      // Prioritize exterior breach walls (like Chalet Snowmobile Garage!) and walls on bot's current floor
      const isExt = sw.id.includes('_ext_') || sw.id.includes('garage_ext') ? 1.0 : 0.72;
      const distToBot = Vector3.Distance(bot.footPos, sw.root.position);
      const nearBot01 = inverseLerp01(distToBot, 22.0, 1.5);
      const distSite01 = inverseLerp01(minSiteD, 13.0, 1.0);
      const sc = computeCompensatedUtility([isExt, distSite01, Math.max(0.25, nearBot01)]);
      if (sc > bestScore) {
        bestScore = sc;
        best = sw;
      }
    }
    if (best) {
      this.defenderBlackboard.tryClaimReinforceWall(best.id, bot.slotId);
    }
    return best;
  }

  private getDefenderPostureGoal(
    bot: TacticalBotController,
    siteA?: Vector3,
    siteB?: Vector3,
  ): Vector3 | null {
    if (bot.role === 'anchor_a' && siteA) {
      return new Vector3(siteA.x + 1.2, siteA.y, siteA.z + 1.2);
    }
    if (bot.role === 'anchor_b' && siteB) {
      return new Vector3(siteB.x - 1.2, siteB.y, siteB.z + 1.2);
    }
    const roamWps = this.mapWorld.tacticalWaypoints.filter((w) => w.role === 'roam');
    if (bot.role.startsWith('roam') && roamWps.length > 0) {
      // Authentic Siege Roamers hold off-site main-floor entry choke points (e.g. 1F Foyer / Atrium / Great Room)
      const offFloorWps = siteA
        ? roamWps.filter((w) => Math.abs(w.position.y - siteA.y) > 1.5 && w.floor !== 'B1')
        : [];
      const pool = offFloorWps.length > 0 ? offFloorWps : roamWps;
      const idx = bot.role === 'roamer_1' ? 0 : 1;
      return pool[idx % pool.length].position;
    }
    if (siteA) return new Vector3(siteA.x, siteA.y, siteA.z + 2.0);
    return null;
  }

  // =========================================================================
  // ACTION & POST-PLANT AI: Combat, Breaching, Refragging, Planting & Retake
  // =========================================================================
  private stepActionOrPostPlantBot(
    bot: TacticalBotController,
    dt: number,
    sepX: number,
    sepZ: number,
    repathBudget: number,
    defuserState: { planted: boolean; plantedPosition: [number, number, number] | null },
  ): number {
    const bb = bot.team === 'attacker' ? this.attackerBlackboard : this.defenderBlackboard;
    const activeSpec = this.getActiveWeaponSpec(bot);
    const isMeleeBot = activeSpec.weaponClass === 'melee';

    // 1. TOP REACTIVE PRIORITY: Direct Visual Combat Engagement (except mid-critical disarm when safe)
    if (bot.visibleTargetId) {
      const target = this.allTargetsScratch.find((t) => t.id === bot.visibleTargetId && t.alive);
      if (target) {
        bot.setState('engage_combat');
        bot.isPlanting = false;
        bot.isDisarming = false;
        bot.aimTowardWorldPoint(target.eyePos, true);
        const toDx = target.footPos.x - bot.footPos.x;
        const toDy = target.footPos.y - bot.footPos.y;
        const toDz = target.footPos.z - bot.footPos.z;
        const horizDist = Math.max(0.25, Math.hypot(toDx, toDz));

        if (isMeleeBot) {
          // Final-tier Gun Game melee bots sprint aggressively to close the gap and land their knife kill!
          bot.crouch = false;
          bot.leanDir = 0;
          if (horizDist > 2.25) {
            repathBudget = this.navigateWithBreachSupport(
              bot,
              target.footPos,
              dt,
              sepX,
              sepZ,
              repathBudget,
              true,
              'engage_combat',
            );
          } else if (horizDist > 1.15) {
            const fwdX = toDx / horizDist;
            const fwdZ = toDz / horizDist;
            const rushCap = bot.getWalkSpeed() * 1.18;
            let mvX = fwdX * rushCap + sepX * 0.25;
            let mvZ = fwdZ * rushCap + sepZ * 0.25;
            const mvMag = Math.hypot(mvX, mvZ);
            if (mvMag > rushCap) {
              mvX = (mvX / mvMag) * rushCap;
              mvZ = (mvZ / mvMag) * rushCap;
            }
            bot.footPos.x += mvX * dt;
            bot.footPos.z += mvZ * dt;
            bot.speedMps = Math.min(rushCap, mvMag);
            bot.syncTransform();
          } else {
            bot.speedMps = 0;
          }

          bot.reactionTimerSec = Math.max(0, bot.reactionTimerSec - dt * 1.45);
          const meleeReach = (activeSpec.meleeRangeM ?? 2.6) + 0.35;
          if (bot.reactionTimerSec <= 0 && horizDist <= meleeReach && Math.abs(toDy) <= 1.65) {
            this.stepBotMeleeAttack(bot, target, activeSpec, Math.hypot(toDx, toDy, toDz));
          }
          return repathBudget;
        }

        bot.crouch = horizDist > 12.5 && bot.reloadTimerSec <= 0;
        bot.leanDir = Math.sin(bot.strafePhase) > 0.35 ? 1 : Math.sin(bot.strafePhase) < -0.35 ? -1 : 0;

        // Real NavMesh-validated tactical micro-strafe during gunfights (strafes side-to-side, pushes if far, backs up while reloading!)
        const fwdX = toDx / horizDist;
        const fwdZ = toDz / horizDist;
        const rightX = -fwdZ;
        const rightZ = fwdX;
        const strafeDir = Math.sin(bot.strafePhase * 0.92);
        const strafeSpeed = bot.crouch ? 1.05 : 1.78;
        const preferredPushDist = activeSpec.weaponClass === 'shotgun' ? 8.0 : 16.5;
        const radialBias =
          bot.reloadTimerSec > 0
            ? -0.95
            : horizDist > preferredPushDist
              ? 0.85
              : horizDist < 3.5
                ? -0.65
                : 0;
        let mvX = rightX * strafeDir * strafeSpeed + fwdX * radialBias + sepX * 0.45;
        let mvZ = rightZ * strafeDir * strafeSpeed + fwdZ * radialBias + sepZ * 0.45;
        const mvMag = Math.hypot(mvX, mvZ);
        if (mvMag > 0.25) {
          const cap = bot.getWalkSpeed() * 0.72;
          if (mvMag > cap) {
            mvX = (mvX / mvMag) * cap;
            mvZ = (mvZ / mvMag) * cap;
          }
          bot.footPos.x += mvX * dt;
          bot.footPos.z += mvZ * dt;
          bot.speedMps = Math.min(cap, mvMag);
          bot.syncTransform();
        } else {
          bot.speedMps = 0;
        }

        bot.reactionTimerSec = Math.max(0, bot.reactionTimerSec - dt);
        if (bot.reactionTimerSec <= 0) {
          this.stepBotWeaponFire(bot, target, dt);
        }
        return repathBudget;
      } else {
        bot.visibleTargetId = null;
      }
    }

    bot.leanDir = 0;

    // 2. FREE-FOR-ALL, GUN GAME, TEAM DEATHMATCH & ENDLESS WAVE MODE: Aggressive multi-floor hunting & continuous maze-loop cycling!
    if (
      this.activeMode === 'tdm' ||
      this.activeMode === 'ffa' ||
      this.activeMode === 'gun_game' ||
      this.activeMode === 'endless'
    ) {
      bot.crouch = false;
      const intel = bb.getNearestEnemyIntel(bot.footPos, 7.5);
      const validIntel = intel && intel.targetId !== bot.slotId ? intel : null;
      const alert = bb.getLatestAudioAlert(5.0);
      let huntGoal: Vector3 | null = validIntel?.lastKnownPos ?? alert?.origin ?? null;
      if (!huntGoal && isMeleeBot) {
        // Melee-tier Gun Game bots actively hunt the nearest alive opponent
        let nearestDistSq = Infinity;
        for (let i = 0; i < this.allTargetsScratch.length; i++) {
          const t = this.allTargetsScratch[i];
          if (!t.alive || t.id === bot.slotId) continue;
          const dSq = Vector3.DistanceSquared(bot.footPos, t.footPos);
          if (dSq < nearestDistSq) {
            nearestDistSq = dSq;
            huntGoal = t.footPos;
          }
        }
      }
      if (!huntGoal && this.activeMode === 'endless') {
        const local = this.callbacks.getLocalPlayerState();
        // Two-thirds of wave bots converge toward the player; one-third flank through loop waypoints
        const botHash = bot.slotId.charCodeAt(bot.slotId.length - 1) % 3;
        if (local.alive && botHash !== 0) {
          huntGoal = local.footPos;
        }
      }
      if (!huntGoal) {
        const wps = this.mapWorld.tacticalWaypoints;
        if (wps.length > 0) {
          let curWp = wps[bot.patrolWaypointIndex % wps.length];
          const distToCur = Vector3.Distance(bot.footPos, curWp.position);
          const exhaustedPartial = bot.hasGoal && bot.pathIndex >= bot.path.length && distToCur >= 2.4;
          if (distToCur < 2.6 || bot.consecutiveStuckCount >= 1 || exhaustedPartial) {
            for (let step = 1; step <= wps.length; step++) {
              const nextIdx = (bot.patrolWaypointIndex + step) % wps.length;
              if (Vector3.Distance(bot.footPos, wps[nextIdx].position) >= 4.0) {
                bot.patrolWaypointIndex = nextIdx;
                break;
              }
            }
            bot.consecutiveStuckCount = 0;
            bot.repathCooldownSec = 0;
            bot.clearPath();
            curWp = wps[bot.patrolWaypointIndex % wps.length];
          }
          huntGoal = curWp.position;
        }
      }
      if (huntGoal) {
        repathBudget = this.navigateWithBreachSupport(bot, huntGoal, dt, sepX, sepZ, repathBudget, true, 'tdm_hunt');
      } else {
        bot.setState('tdm_hunt');
      }
      return repathBudget;
    }

    // 3. POST-PLANT PHASE (`post_plant`)
    if (this.activePhase === 'post_plant' && defuserState.planted && defuserState.plantedPosition) {
      const defPos = new Vector3(
        defuserState.plantedPosition[0],
        defuserState.plantedPosition[1],
        defuserState.plantedPosition[2],
      );
      if (bot.team === 'defender') {
        // DEFENDERS RETAKE & CHANNEL REAL 7.0s DISARM!
        const distToBriefcase = Vector3.Distance(bot.footPos, defPos);
        if (distToBriefcase <= 2.35) {
          bot.setState('retake_disarm');
          bot.isDisarming = true;
          bot.crouch = true;
          bot.clearPath();
          bot.aimTowardWorldPoint(defPos);
          bot.actionChannelSec += dt;
          if (bot.actionChannelSec >= 7.0) {
            bot.isDisarming = false;
            bot.actionChannelSec = 0;
            this.callbacks.onBotCompletedDisarm(bot.slotId);
          }
          return repathBudget;
        }
        bot.crouch = false;
        repathBudget = this.navigateWithBreachSupport(bot, defPos, dt, sepX, sepZ, repathBudget, true, 'retake_disarm');
        return repathBudget;
      } else {
        // ATTACKERS HOLD POST-PLANT CROSSFIRE ANGLES WATCHING THE BRIEFCASE!
        const holdDist = Vector3.Distance(bot.footPos, defPos);
        if (holdDist > 6.5) {
          repathBudget = this.navigateWithBreachSupport(bot, defPos, dt, sepX, sepZ, repathBudget, false, 'hold_post_plant');
        } else {
          bot.setState('hold_post_plant');
          bot.clearPath();
          bot.crouch = true;
          bot.leanDir = bot.slotId.endsWith('1') || bot.slotId.endsWith('3') ? -1 : 1;
          bot.aimTowardWorldPoint(defPos);
        }
        return repathBudget;
      }
    }

    // 4. REFRAG / TRADE PRIORITY (When a squadmate fell nearby within 6.0s!)
    const refrag = bb.getActiveRefragAlert(bot.footPos, 16.0, 6.0);
    if (refrag && bot.role !== 'anchor_a' && bot.role !== 'anchor_b') {
      bot.crouch = false;
      repathBudget = this.navigateWithBreachSupport(bot, refrag.killerPos, dt, sepX, sepZ, repathBudget, true, 'refrag_trade');
      return repathBudget;
    }

    const sites = this.mapWorld.killhouse.bombSites;
    const targetSite =
      sites.find((s) => s.id === this.attackerBlackboard.getTargetSiteId()) ?? sites[0];

    // 5. ATTACKER ACTION PHASE (Paired Entry -> Breach Barricades/Soft Walls -> Execute Site -> 7s Plant!)
    if (bot.team === 'attacker') {
      const isCarrier = this.attackerBlackboard.getDefuserCarrier() === bot.slotId;
      if (targetSite) {
        const dx = bot.footPos.x - targetSite.center.x;
        const dy = Math.abs(bot.footPos.y - targetSite.center.y);
        const dz = bot.footPos.z - targetSite.center.z;
        const inSite = dy < 2.2 && dx * dx + dz * dz <= targetSite.radiusM * targetSite.radiusM;

        if (isCarrier && inSite && !defuserState.planted) {
          bot.setState('plant_defuser');
          bot.isPlanting = true;
          bot.crouch = true;
          bot.clearPath();
          bot.actionChannelSec += dt;
          if (bot.actionChannelSec >= 7.0) {
            bot.isPlanting = false;
            bot.actionChannelSec = 0;
            this.callbacks.onBotCompletedPlant(targetSite.id, bot.footPos.clone(), bot.slotId);
          }
          return repathBudget;
        }

        // Paired Refrag Buddy follows 2.6m behind Lead Entry Fragger until near site!
        let desiredGoal = targetSite.center;
        if (bot.role.endsWith('_refrag') && bot.buddySlotId) {
          const lead = this.botBySlotId.get(bot.buddySlotId);
          if (lead && lead.alive && Vector3.Distance(bot.footPos, targetSite.center) > 7.5) {
            const distToLead = Vector3.Distance(bot.footPos, lead.footPos);
            if (distToLead > 3.2) {
              desiredGoal = lead.footPos;
            }
          }
        }

        bot.crouch = false;
        const shouldSprint = Vector3.Distance(bot.footPos, desiredGoal) > 6.5;
        repathBudget = this.navigateWithBreachSupport(
          bot,
          desiredGoal,
          dt,
          sepX,
          sepZ,
          repathBudget,
          shouldSprint,
          'advance_paired',
        );
        return repathBudget;
      }
      return repathBudget;
    }

    // 6. DEFENDER ACTION PHASE (Anchors hold & reposition across site cover; Roamers actively patrol & flank!)
    const breachOrGunAlert = bb.getLatestAudioAlert(14.0);
    const enemyIntel = bb.getNearestEnemyIntel(bot.footPos, 9.0);

    if (bot.role.startsWith('roam') || this.activeMode === 'training_grounds') {
      const roamPool = this.mapWorld.tacticalWaypoints.filter(
        (w) => w.role === 'roam' || this.activeMode === 'training_grounds',
      );
      let flankGoal: Vector3 | null = enemyIntel?.lastKnownPos ?? breachOrGunAlert?.origin ?? null;
      if (!flankGoal && roamPool.length > 0) {
        const wp = roamPool[bot.patrolWaypointIndex % roamPool.length];
        flankGoal = wp.position;
      } else if (!flankGoal) {
        flankGoal = this.getDefenderPostureGoal(bot, sites[0]?.center, sites[1]?.center);
      }

      if (flankGoal) {
        const dist = Vector3.Distance(bot.footPos, flankGoal);
        if (dist > 2.4 && bot.consecutiveStuckCount < 1) {
          bot.patrolHoldTimerSec = 0;
          bot.crouch = false;
          const urgentContest = Boolean(enemyIntel || breachOrGunAlert) && dist > 4.5;
          repathBudget = this.navigateWithBreachSupport(bot, flankGoal, dt, sepX, sepZ, repathBudget, urgentContest, 'roam_flank');
        } else {
          // Hold angle briefly (2.0s) then advance to the next patrol choke point so roamers actively sweep the map!
          bot.setState('roam_flank');
          bot.clearPath();
          bot.crouch = false;
          bot.leanDir = Math.sin(bot.strafePhase * 0.5) >= 0 ? 1 : -1;
          if (enemyIntel) bot.aimTowardWorldPoint(enemyIntel.lastKnownPos);
          else if (breachOrGunAlert) bot.aimTowardWorldPoint(breachOrGunAlert.origin);
          bot.patrolHoldTimerSec += dt;
          if (!enemyIntel && !breachOrGunAlert && (bot.patrolHoldTimerSec >= 2.0 || bot.consecutiveStuckCount >= 1) && roamPool.length > 1) {
            bot.patrolWaypointIndex = (bot.patrolWaypointIndex + 1) % roamPool.length;
            bot.patrolHoldTimerSec = 0;
            bot.consecutiveStuckCount = 0;
            bot.repathCooldownSec = 0;
          }
        }
      } else {
        bot.setState('roam_flank');
      }
      return repathBudget;
    }

    // Defender Anchor: hold Bomb Site angle, shift between left/right cover angles periodically & turn toward audio!
    const anchorGoal = this.getDefenderPostureGoal(bot, sites[0]?.center, sites[1]?.center);
    if (anchorGoal) {
      const shiftX = Math.sin(bot.strafePhase * 0.14) > 0 ? 1.15 : -1.15;
      const liveAnchor = new Vector3(anchorGoal.x + shiftX, anchorGoal.y, anchorGoal.z);
      if (Vector3.Distance(bot.footPos, liveAnchor) > 1.85) {
        bot.crouch = false;
        repathBudget = this.navigateWithBreachSupport(bot, liveAnchor, dt, sepX, sepZ, repathBudget, false, 'hold_anchor');
      } else {
        bot.setState('hold_anchor');
        bot.clearPath();
        bot.crouch = true;
        bot.leanDir = bot.role === 'anchor_a' ? -1 : 1;
        if (enemyIntel) {
          bot.aimTowardWorldPoint(enemyIntel.lastKnownPos);
        } else if (breachOrGunAlert) {
          bot.aimTowardWorldPoint(breachOrGunAlert.origin);
        }
      }
    }
    return repathBudget;
  }

  /**
   * Navigates along live multi-story Recast NavMesh paths AND physically breaches closed
   * DoorBarricades or SoftWallPanels blocking the bot's route into the building/site!
   */
  private navigateWithBreachSupport(
    bot: TacticalBotController,
    goal: Vector3,
    dt: number,
    sepX: number,
    sepZ: number,
    repathBudget: number,
    sprint: boolean,
    travelState: TacticalBotController['state'],
  ): number {
    // 1. If already standing right beside an intact DoorBarricade or breachable SoftWall, breach it immediately!
    const nearBar = this.findBlockingBarricadeNear(bot.footPos, goal);
    if (nearBar) {
      bot.setState('breach_entry');
      bot.clearPath();
      bot.aimTowardWorldPoint(nearBar.root.position);
      bot.actionChannelSec += dt;
      if (bot.actionChannelSec >= 0.7) {
        const hitPt = new Vector3(
          nearBar.root.position.x,
          nearBar.root.position.y + 1.15,
          nearBar.root.position.z,
        );
        const normal = bot.footPos.subtract(hitPt).normalize();
        nearBar.collapse(hitPt, normal);
        bot.breachesExecuted += 1;
        this.breachesExecutedTotal += 1;
        this.notifySoundEvent(bot.team, hitPt, 'breach');
        this.portalAudio.emitTacticalCue('breach', hitPt, 24);
        this.callbacks.onBotDestructionChanged?.();
        this.callbacks.onBotDestructionEvent?.({
          kind: 'barricade_destroy',
          targetId: nearBar.id,
          pos: hitPt,
          dir: normal,
        });
        bot.actionChannelSec = 0;
        bot.repathCooldownSec = 0;
      }
      return repathBudget;
    }

    if (bot.team === 'attacker' && bot.breachChargesLeft > 0) {
      const nearWall = this.findBreachableSoftWallNear(bot.footPos, goal);
      if (nearWall) {
        bot.setState('breach_entry');
        bot.clearPath();
        bot.aimTowardWorldPoint(nearWall.root.position);
        bot.actionChannelSec += dt;
        if (bot.actionChannelSec >= 0.95) {
          const hitPt = new Vector3(
            nearWall.root.position.x,
            nearWall.root.position.y + 1.15,
            nearWall.root.position.z,
          );
          nearWall.applyBlast(hitPt, 1.4, 240, true);
          bot.breachChargesLeft -= 1;
          bot.breachesExecuted += 1;
          this.breachesExecutedTotal += 1;
          this.notifySoundEvent(bot.team, hitPt, 'breach');
          this.portalAudio.emitTacticalCue('breach', hitPt, 46);
          this.callbacks.onBotDestructionChanged?.();
          this.callbacks.onBotDestructionEvent?.({
            kind: 'soft_wall_breach',
            targetId: nearWall.id,
            pos: hitPt,
            radiusM: 1.4,
          });
          bot.actionChannelSec = 0;
          bot.repathCooldownSec = 0;
        }
        return repathBudget;
      }
    }

    bot.setState(travelState);

    // 2. Request a live Recast NavMesh path; if the goal is sealed off behind closed barricades/soft walls,
    //    route cleanly to an obstacle-free 1.25m approach point outside the closest walkable doorway to breach it!
    const goalShifted = !bot.hasGoal || Vector3.DistanceSquared(bot.goalPos, goal) > 2.25;
    const readyToRepath = bot.repathCooldownSec <= 0 || (goalShifted && bot.repathCooldownSec <= 0.35);
    if (repathBudget > 0 && readyToRepath) {
      repathBudget -= 1;
      bot.repathCooldownSec = 0.85 + Math.random() * 0.35;
      if (!this.navMesh.isReady()) {
        if (
          Math.abs(goal.y - bot.footPos.y) <= 0.65 &&
          !this.isSegmentBlockedByBotWalls(bot.footPos.x, bot.footPos.z, goal.x, goal.z, bot.footPos.y, 0.36)
        ) {
          bot.setPath([bot.footPos.clone(), goal.clone()], goal);
        } else {
          bot.clearPath();
          bot.repathCooldownSec = 0.22;
        }
      } else {
        const directPts = this.navMesh.computePath(bot.footPos, goal);
        const directReachesGoal =
          directPts.length >= 2 &&
          Vector3.Distance(directPts[directPts.length - 1], goal) <= 3.8;
        if (directReachesGoal) {
          bot.setPath(directPts, goal);
        } else {
          // Sealed route (e.g., all exterior doors barricaded): compute at most 1 path to closest walkable doorway!
          const sealedEntryPath = this.findBestSealedEntryPath(bot, goal);
          const directProgressM =
            directPts.length >= 2
              ? Vector3.Distance(bot.footPos, directPts[directPts.length - 1])
              : 0;
          if (sealedEntryPath && sealedEntryPath.length >= 2) {
            bot.setPath(sealedEntryPath, goal);
            bot.repathCooldownSec = 1.4;
          } else if (directPts.length >= 2 && directProgressM > 1.35) {
            bot.setPath(directPts, goal);
          } else {
            // Advance patrol index & retry cleanly on a future tick so one tick never runs >2 computePath queries!
            bot.patrolWaypointIndex += 1;
            bot.repathCooldownSec = 0.08;
            bot.clearPath();
          }
        }
      }
    }

    const speed = sprint ? bot.getSprintSpeed() : bot.getWalkSpeed();
    bot.stepLocomotion(dt, speed, sepX, sepZ, true);
    return repathBudget;
  }

  private getBarricadeApproachPoint(
    bar: TacticalMapWorld['killhouse']['barricades'][number],
    fromPos: Vector3,
  ): Vector3 {
    const bp = bar.root.position;
    const nx = Math.sin(bar.yawRad);
    const nz = Math.cos(bar.yawRad);
    const side = (fromPos.x - bp.x) * nx + (fromPos.z - bp.z) * nz >= 0 ? 1 : -1;
    const candidate = new Vector3(bp.x + nx * side * 1.25, bp.y, bp.z + nz * side * 1.25);
    return this.navMesh.isReady() ? this.navMesh.getClosestPoint(candidate) : candidate;
  }

  private findBlockingBarricadeNear(pos: Vector3, goal: Vector3) {
    const distGoal = Vector3.Distance(pos, goal);
    for (const bar of this.mapWorld.killhouse.barricades) {
      if (bar.isCollapsed() || bar.isVaultable() || bar.isWindow || bar.height < 1.9) continue;
      if (Math.abs(bar.root.position.y - pos.y) > 1.45) continue;
      const horizDist = Math.hypot(pos.x - bar.root.position.x, pos.z - bar.root.position.z);
      if (horizDist <= 2.65 && Vector3.Distance(bar.root.position, goal) < distGoal + 6.5) {
        return bar;
      }
    }
    return null;
  }

  private findBreachableSoftWallNear(pos: Vector3, goal: Vector3) {
    const distGoal = Vector3.Distance(pos, goal);
    for (const sw of this.mapWorld.killhouse.softWalls) {
      if (sw.isWallReinforced() || sw.hasWalkableBreach()) continue;
      if (Math.abs(sw.root.position.y - pos.y) > 1.45) continue;
      const horizDist = Math.hypot(pos.x - sw.root.position.x, pos.z - sw.root.position.z);
      if (horizDist <= 2.75 && Vector3.Distance(sw.root.position, goal) < distGoal + 3.5) {
        return sw;
      }
    }
    return null;
  }

  /**
   * Fast O(N) Euclidean selection of the best walkable doorway (or exterior soft wall)
   * when a sealed building blocks the direct path, issuing at most 1 Recast computePath query.
   */
  private findBestSealedEntryPath(bot: TacticalBotController, goal: Vector3): Vector3[] | null {
    const candidates: Array<{
      kind: 'barricade' | 'softwall';
      bar?: TacticalMapWorld['killhouse']['barricades'][number];
      sw?: TacticalMapWorld['killhouse']['softWalls'][number];
      score: number;
      entryY: number;
    }> = [];

    for (const bar of this.mapWorld.killhouse.barricades) {
      if (bar.isCollapsed() || bar.isVaultable() || bar.isWindow || bar.height < 1.9) continue;
      const floorPenalty = Math.abs(bar.root.position.y - bot.footPos.y) > 1.65 ? 9.0 : 0.0;
      const score =
        Vector3.Distance(bot.footPos, bar.root.position) +
        Vector3.Distance(bar.root.position, goal) * 0.45 +
        floorPenalty;
      candidates.push({ kind: 'barricade', bar, score, entryY: bar.root.position.y });
    }

    if (bot.team === 'attacker' && bot.breachChargesLeft > 0) {
      for (const sw of this.mapWorld.killhouse.softWalls) {
        if (sw.isWallReinforced() || sw.hasWalkableBreach()) continue;
        // Include same-floor soft walls or Chalet's exterior B1 garage doors reachable down the driveway ramp!
        const isExtGarage = sw.id.includes('_ext_') || sw.id.includes('garage_ext');
        if (!isExtGarage && Math.abs(sw.root.position.y - bot.footPos.y) > 1.65) continue;
        const score =
          Vector3.Distance(bot.footPos, sw.root.position) +
          Vector3.Distance(sw.root.position, goal) * 0.45 +
          (isExtGarage ? 0.5 : 3.5);
        candidates.push({ kind: 'softwall', sw, score, entryY: sw.root.position.y });
      }
    }

    candidates.sort((a, b) => a.score - b.score);
    const maxChecks = Math.min(1, candidates.length);
    for (let i = 0; i < maxChecks; i++) {
      const c = candidates[i];
      const approach =
        c.kind === 'barricade' && c.bar
          ? this.getBarricadeApproachPoint(c.bar, bot.footPos)
          : c.sw
            ? this.getWallApproachPoint(c.sw, bot.footPos)
            : null;
      if (!approach || Math.abs(approach.y - c.entryY) > 1.15) continue;
      if (Vector3.Distance(bot.footPos, approach) < 0.75) continue;
      const pts = this.navMesh.computePath(bot.footPos, approach);
      if (pts.length >= 2 && Vector3.Distance(pts[pts.length - 1], approach) <= 2.4) {
        return pts;
      }
    }
    return null;
  }

  private requestBotPath(bot: TacticalBotController, goal: Vector3): void {
    bot.repathCooldownSec = 0.65 + Math.random() * 0.35;
    if (!this.navMesh.isReady()) {
      if (
        Math.abs(goal.y - bot.footPos.y) <= 0.65 &&
        !this.isSegmentBlockedByBotWalls(bot.footPos.x, bot.footPos.z, goal.x, goal.z, bot.footPos.y, 0.36)
      ) {
        bot.setPath([bot.footPos.clone(), goal.clone()], goal);
      } else {
        bot.clearPath();
        bot.repathCooldownSec = 0.22;
      }
      return;
    }
    const pts = this.navMesh.computePath(bot.footPos, goal);
    if (pts.length >= 2) {
      bot.setPath(pts, goal);
    } else {
      const snappedStart = this.navMesh.getClosestPoint(bot.footPos);
      const snappedGoal = this.navMesh.getClosestPoint(goal);
      const retry = this.navMesh.computePath(snappedStart, snappedGoal);
      if (retry.length >= 2) {
        bot.setPath(retry, goal);
      } else {
        bot.clearPath();
      }
    }
  }

  /** Controlled, human-fair ballistic burst firing (respects weapon RPM, mag size, damage falloff & 1-shot headshot chance!). */
  private stepBotWeaponFire(
    bot: TacticalBotController,
    target: BotCombatTarget,
    dt: number,
  ): void {
    const activeSpec = this.getActiveWeaponSpec(bot);
    if (activeSpec.weaponClass === 'melee') return;
    if (bot.reloadTimerSec > 0) return;
    if (bot.magAmmo <= 0) {
      bot.reloadTimerSec = activeSpec.dryReloadTime;
      return;
    }

    if (bot.burstShotsLeft <= 0) {
      bot.burstCooldownSec -= dt;
      if (bot.burstCooldownSec <= 0) {
        bot.burstShotsLeft =
          activeSpec.fireMode === 'semi'
            ? 1 + Math.floor(Math.random() * 2)
            : 3 + Math.floor(Math.random() * 3);
        bot.burstGapSec = 0;
      }
      return;
    }

    bot.burstGapSec -= dt;
    if (bot.burstGapSec > 0) return;

    // Verify bot is actually facing the target (within ~38 deg horizontally) so bullets never fire sideways out of a shoulder!
    let aimTarget = target.eyePos;
    let toTargetX = aimTarget.x - bot.eyePos.x;
    let toTargetY = aimTarget.y - bot.eyePos.y;
    let toTargetZ = aimTarget.z - bot.eyePos.z;
    const horizDist = Math.hypot(toTargetX, toTargetZ);
    if (horizDist > 0.2) {
      const botFwdX = -Math.sin(bot.yawRad);
      const botFwdZ = -Math.cos(bot.yawRad);
      const facingDot = (toTargetX * botFwdX + toTargetZ * botFwdZ) / horizDist;
      if (facingDot < 0.78) {
        bot.aimTowardWorldPoint(aimTarget, true);
        return;
      }
    }

    // Re-verify fresh world-geometry line-of-sight on the exact shot tick (head first, then chest — never shoot through solid walls!)
    let dist = Math.max(0.8, Math.hypot(toTargetX, toTargetY, toTargetZ));
    if (!this.hasClearLineOfSight(bot.eyePos, aimTarget, dist)) {
      const chestPt = new Vector3(target.footPos.x, target.footPos.y + 1.12, target.footPos.z);
      const chestDist = Math.max(0.8, Vector3.Distance(bot.eyePos, chestPt));
      if (!this.hasClearLineOfSight(bot.eyePos, chestPt, chestDist)) {
        // Target ducked behind solid cover since last perception scan — stop burst cleanly!
        bot.visibleTargetId = null;
        bot.burstShotsLeft = 0;
        return;
      }
      aimTarget = chestPt;
      toTargetX = aimTarget.x - bot.eyePos.x;
      toTargetY = aimTarget.y - bot.eyePos.y;
      toTargetZ = aimTarget.z - bot.eyePos.z;
      dist = chestDist;
    }

    const dirX = toTargetX / dist;
    const dirY = toTargetY / dist;
    const dirZ = toTargetZ / dist;

    // Spawn shots directly from the bot's held 3P rifle barrel muzzle tip (NEVER from their face/eyes!)
    let muzzleOrigin: Vector3;
    if (bot.rig && bot.rig.getMuzzleWorldPositionToRef(this.scratchMuzzlePos)) {
      muzzleOrigin = this.scratchMuzzlePos.clone();
    } else {
      muzzleOrigin = new Vector3(
        bot.eyePos.x + dirX * 0.56,
        bot.eyePos.y - 0.24 + dirY * 0.56,
        bot.eyePos.z + dirZ * 0.56,
      );
    }

    // Fire 1 ballistic round with visible 3P barrel muzzle flash & rifle recoil kick!
    bot.rig?.triggerShotRecoil(0.78);
    this.spawnMuzzleFlash(muzzleOrigin, aimTarget);

    const rps = Math.max(0.8, activeSpec.rpm / 60);
    bot.burstGapSec = activeSpec.fireMode === 'semi' ? Math.max(0.22, 1 / rps) : 1 / Math.max(4, rps);
    bot.burstShotsLeft -= 1;
    bot.magAmmo -= 1;
    if (bot.burstShotsLeft <= 0) {
      bot.burstCooldownSec = target.isLocalPlayer
        ? 0.58 + Math.random() * 0.44
        : 0.40 + Math.random() * 0.30;
    }
    this.botShotsFired += 1;

    // Emit real portal-propagated weapon gunfire audio, radar blip & alert nearby AI!
    this.portalAudio.emitSpatialGunshot(muzzleOrigin, activeSpec, false);
    this.notifySoundEvent(bot.team, muzzleOrigin, 'gunshot');
    this.callbacks.onGunshotRadarBlip?.(muzzleOrigin.x, muzzleOrigin.z, bot.team, bot.slotId);

    // Human-fair accuracy curve: eliminate aimbot lasers against the player, reward movement/strafing/sliding!
    let hitChance: number;
    if (target.isLocalPlayer) {
      const baseChance = Math.max(0.12, Math.min(0.38, 0.40 - dist * 0.013));
      const movePenalty =
        this.localPlayerSpeedHoriz > 4.2
          ? 0.68
          : this.localPlayerSpeedHoriz > 1.8
            ? 0.80
            : 1.0;
      hitChance = baseChance * movePenalty;
    } else {
      hitChance = Math.max(0.22, Math.min(0.62, 0.64 - dist * 0.016));
    }
    const didHit = Math.random() < hitChance;

    // Compute exact tracer endpoint, clipped strictly against solid world geometry so tracers NEVER pierce walls!
    const aimEnd = aimTarget.clone();
    if (!didHit) {
      const missSpread = target.isLocalPlayer ? 1.15 : 0.72;
      aimEnd.x += (Math.random() - 0.5) * missSpread;
      aimEnd.y += (Math.random() - 0.5) * (missSpread * 0.65);
      aimEnd.z += (Math.random() - 0.5) * missSpread;
    }
    const shotDelta = aimEnd.subtract(muzzleOrigin);
    const shotDist = Math.max(0.25, shotDelta.length());
    const shotDir = shotDelta.scale(1 / shotDist);
    const wallClip = this.pickClosestOccluder(muzzleOrigin, aimEnd, shotDir, shotDist + 0.15);
    const clippedEnd =
      wallClip && wallClip.distance < shotDist ? wallClip.pickedPoint : aimEnd;
    this.spawnTracerBolt(muzzleOrigin, clippedEnd);

    // If the actual jittered shot struck a solid wall before reaching the target, abort hit damage cleanly!
    if (!didHit || (wallClip && wallClip.distance < shotDist - 0.12)) return;

    const rZone = Math.random();
    const hsRate = target.isLocalPlayer ? 0.05 : 0.12;
    const zone: HitZone = rZone < hsRate ? 'head' : rZone < 0.74 ? 'torso' : 'limb';
    // Keep bot-vs-player gunfights fair & fun (paired with 70% player incoming damage reduction in RoundManager)
    const botLoadout = {
      weaponId: activeSpec.id,
      ...activeSpec.defaultAttachments,
    };
    const baseDamage = computeBallisticDamage(activeSpec, dist, zone, botLoadout, 1.0);
    const rawDamage =
      activeSpec.pellets > 1
        ? baseDamage * Math.min(3.2, activeSpec.pellets * 0.42)
        : baseDamage;
    const appliedDamage = target.isLocalPlayer && zone === 'head' ? Math.min(rawDamage, 50) : rawDamage;

    const rayDir = new Vector3(dirX, dirY, dirZ);
    if (target.isLocalPlayer) {
      this.callbacks.onBotDamagedLocalPlayer({
        damage: appliedDamage,
        killerSlotId: bot.slotId,
        killerCallsign: bot.callsign,
        killerTeam: bot.team,
        weaponName: activeSpec.name,
        fromPos: muzzleOrigin.clone(),
        headshot: zone === 'head',
      });
    } else {
      const victimBot = this.botBySlotId.get(target.id);
      if (victimBot && victimBot.alive) {
        const res = this.damageBot(
          victimBot,
          appliedDamage,
          zone,
          rayDir,
          false,
          dist,
          bot.slotId,
          bot.callsign,
          bot.team,
          activeSpec.name,
          bot.footPos,
        );
        if (res.killed) {
          bot.kills += 1;
        }
      } else {
        // Remote human P2P Client target — route authoritatively through Host P2pNetSync!
        const peerDmg = zone === 'head' ? Math.min(rawDamage, 62) : rawDamage;
        const peerRes = this.callbacks.onBotDamagedRemotePeer?.({
          peerId: target.id,
          damage: peerDmg,
          zone,
          killerSlotId: bot.slotId,
          killerCallsign: bot.callsign,
          killerTeam: bot.team,
          weaponName: activeSpec.name,
          hitPoint: clippedEnd.clone(),
          impulseDir: rayDir,
          distanceM: dist,
        });
        if (peerRes?.killed) {
          bot.kills += 1;
        }
      }
    }
  }

  /** Executes a close-quarters melee slash for Gun Game final-tier bots. */
  private stepBotMeleeAttack(
    bot: TacticalBotController,
    target: BotCombatTarget,
    spec: WeaponSpec,
    dist: number,
  ): void {
    const cd = this.botMeleeCooldowns.get(bot.slotId) ?? 0;
    if (cd > 0) return;

    this.botMeleeCooldowns.set(bot.slotId, 0.58);
    bot.rig?.triggerShotRecoil(1.15);
    this.notifySoundEvent(bot.team, bot.footPos, 'footstep');

    const delta = target.eyePos.subtract(bot.eyePos);
    const len = Math.max(0.1, delta.length());
    const rayDir = delta.scale(1 / len);

    if (target.isLocalPlayer) {
      // Fair two-slash melee damage vs local player (accounting for RoundManager incoming scaling)
      this.callbacks.onBotDamagedLocalPlayer({
        damage: Math.max(85, spec.damageNear),
        killerSlotId: bot.slotId,
        killerCallsign: bot.callsign,
        killerTeam: bot.team,
        weaponName: spec.name,
        fromPos: bot.eyePos.clone(),
        headshot: false,
        isMelee: true,
      });
      return;
    }

    const victimBot = this.botBySlotId.get(target.id);
    if (victimBot && victimBot.alive) {
      const res = this.damageBot(
        victimBot,
        Math.max(105, spec.damageNear),
        'torso',
        rayDir,
        false,
        dist,
        bot.slotId,
        bot.callsign,
        bot.team,
        spec.name,
        bot.footPos,
        true,
      );
      if (res.killed) {
        bot.kills += 1;
      }
    }
  }

  private spawnMuzzleFlash(muzzlePos: Vector3, lookTarget: Vector3): void {
    const slot = this.muzzleFlashPool.find((f) => f.lifeSec <= 0) ?? this.muzzleFlashPool[0];
    if (!slot) return;
    slot.mesh.position.copyFrom(muzzlePos);
    slot.mesh.lookAt(lookTarget);
    slot.mesh.rotation.z = Math.random() * Math.PI * 2;
    slot.mesh.scaling.set(1.25, 1.25, 1.8);
    slot.mesh.setEnabled(true);
    slot.lifeSec = slot.maxLifeSec;
  }

  private spawnTracerBolt(start: Vector3, end: Vector3): void {
    const slot = this.tracerPool.find((t) => t.lifeSec <= 0) ?? this.tracerPool[0];
    if (!slot) return;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dz = end.z - start.z;
    const rawLen = Math.hypot(dx, dy, dz);
    if (rawLen < 1.2) return;
    const invLen = 1 / rawLen;
    const ux = dx * invLen;
    const uy = dy * invLen;
    const uz = dz * invLen;
    // Start tracer right off the rifle barrel tip (0.12m) so rounds clearly erupt from the gun!
    const muzzleOffset = Math.min(0.12, rawLen * 0.08);
    const travelDist = Math.min(28, rawLen - muzzleOffset);
    if (travelDist < 0.8) return;

    const streakLen = Math.min(2.0, Math.max(0.85, travelDist * 0.22));
    slot.startX = start.x + ux * muzzleOffset;
    slot.startY = start.y + uy * muzzleOffset;
    slot.startZ = start.z + uz * muzzleOffset;
    slot.dirX = ux;
    slot.dirY = uy;
    slot.dirZ = uz;
    slot.travelDist = travelDist;
    slot.streakLen = streakLen;

    const cx = slot.startX + ux * (streakLen * 0.5);
    const cy = slot.startY + uy * (streakLen * 0.5);
    const cz = slot.startZ + uz * (streakLen * 0.5);
    slot.mesh.position.set(cx, cy, cz);
    slot.mesh.scaling.set(1, 1, streakLen);
    slot.mesh.lookAt(end);
    slot.lifeSec = slot.maxLifeSec;

    const activeCamPos = this.scene.activeCamera?.position;
    if (activeCamPos) {
      const camDistSq =
        (cx - activeCamPos.x) * (cx - activeCamPos.x) +
        (cy - activeCamPos.y) * (cy - activeCamPos.y) +
        (cz - activeCamPos.z) * (cz - activeCamPos.z);
      const minClear = 2.4 + streakLen * 0.5;
      slot.mesh.setEnabled(camDistSq >= minClear * minClear);
    } else {
      slot.mesh.setEnabled(true);
    }
  }

  /**
   * Once-per-render-frame zero-GC visual culling + draw-call budget for 66-bone bot skeletal rigs:
   * - Point-blank bots within 2.4m are ALWAYS visible & animated.
   * - Bots outside the 147-degree front cone (dot < 0.28 beyond 5.5m) skip skinning and draw calls.
   * - Bots > 4.0m run 3 fast static-wall occlusion rays (head + left/right 0.55m shoulders) against opaque
   *   world walls; Havok/ballistic hitboxes stay 100% pickable for wallbangs through drywall!
   * - Caps simultaneous visible skeletal rigs to the 6 closest unoccluded bots so 16-40+ bot modes keep
   *   Combat Peak strictly below the 150 DC Mac/WebGPU budget without pop-in.
   */
  public updateCameraVisibility(cameraPos: Vector3, cameraFwd: Vector3): void {
    const fLen = Math.hypot(cameraFwd.x, cameraFwd.y, cameraFwd.z) || 1;
    const fx = cameraFwd.x / fLen;
    const fy = cameraFwd.y / fLen;
    const fz = cameraFwd.z / fLen;
    const MAX_VISIBLE_BOT_RIGS = 4;

    const visBots = this.visBotScratch;
    const visDistSq = this.visDistSqScratch;
    let visCount = 0;

    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.alive || !b.rig) continue;

      const dx = b.torsoWorldPos.x - cameraPos.x;
      const dy = b.torsoWorldPos.y - cameraPos.y;
      const dz = b.torsoWorldPos.z - cameraPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;

      let visible = false;
      if (distSq <= 2.4 * 2.4) {
        visible = true;
      } else {
        const dist = Math.sqrt(distSq);
        const dot = (dx * fx + dy * fy + dz * fz) / dist;
        const minDot = dist <= 5.5 ? 0.08 : 0.28;
        if (dot >= minDot) {
          if (dist <= 4.0) {
            visible = true;
          } else {
            // Check 3 wide silhouette points (head + left/right shoulders) against opaque static/live walls
            visible = this.hasClearLineOfSight(cameraPos, b.headWorldPos, dist);
            if (!visible) {
              const horizLen = Math.hypot(dx, dz) || 1;
              const px = (-dz / horizLen) * 0.55;
              const pz = (dx / horizLen) * 0.55;
              this.scratchPos.set(b.footPos.x + px, b.footPos.y + 1.25, b.footPos.z + pz);
              visible = this.hasClearLineOfSight(cameraPos, this.scratchPos, dist);
              if (!visible) {
                this.scratchPos.set(b.footPos.x - px, b.footPos.y + 1.25, b.footPos.z - pz);
                visible = this.hasClearLineOfSight(cameraPos, this.scratchPos, dist);
              }
            }
          }
        }
      }

      if (!visible) {
        b.rig.setVisible(false);
        continue;
      }

      visBots[visCount] = b;
      visDistSq[visCount] = distSq;
      visCount++;
    }

    if (visCount <= MAX_VISIBLE_BOT_RIGS) {
      for (let i = 0; i < visCount; i++) {
        visBots[i].rig!.setVisible(true);
      }
      return;
    }

    // Zero-GC partial selection: keep the closest unoccluded bots visible, cull farthest surplus rigs
    for (let k = 0; k < MAX_VISIBLE_BOT_RIGS; k++) {
      let bestIdx = k;
      let bestD = visDistSq[k];
      for (let j = k + 1; j < visCount; j++) {
        if (visDistSq[j] < bestD) {
          bestD = visDistSq[j];
          bestIdx = j;
        }
      }
      if (bestIdx !== k) {
        const tmpB = visBots[k];
        visBots[k] = visBots[bestIdx];
        visBots[bestIdx] = tmpB;
        const tmpD = visDistSq[k];
        visDistSq[k] = visDistSq[bestIdx];
        visDistSq[bestIdx] = tmpD;
      }
      visBots[k].rig!.setVisible(true);
    }
    for (let k = MAX_VISIBLE_BOT_RIGS; k < visCount; k++) {
      visBots[k].rig!.setVisible(false);
    }
  }

  /**
   * Hides all active combat bot rigs & thin-instanced bot weapons/AO while the full-screen Main Menu
   * is open mid-match so the Lobby panorama stays strictly within the <= 85 DC budget.
   */
  public hideAllRigsForMenu(): void {
    for (let i = 0; i < this.bots.length; i++) {
      const rig = this.bots[i].rig;
      if (!rig) continue;
      rig.setVisible(false);
      rig.setMenuHidden(true);
    }
    if (this.atkWeaponBatch) {
      for (let m = 0; m < this.atkWeaponBatch.meshes.length; m++) {
        this.atkWeaponBatch.meshes[m].thinInstanceCount = 0;
        this.atkWeaponBatch.meshes[m].isVisible = false;
      }
    }
    if (this.defWeaponBatch) {
      for (let m = 0; m < this.defWeaponBatch.meshes.length; m++) {
        this.defWeaponBatch.meshes[m].thinInstanceCount = 0;
        this.defWeaponBatch.meshes[m].isVisible = false;
      }
    }
    if (this.knifeWeaponBatch) {
      for (let m = 0; m < this.knifeWeaponBatch.meshes.length; m++) {
        this.knifeWeaponBatch.meshes[m].thinInstanceCount = 0;
        this.knifeWeaponBatch.meshes[m].isVisible = false;
      }
    }
    if (this.aoMasterMesh) {
      this.aoMasterMesh.thinInstanceCount = 0;
      this.aoMasterMesh.isVisible = false;
    }
    for (let i = 0; i < this.tracerPool.length; i++) {
      this.tracerPool[i].mesh.setEnabled(false);
    }
    for (let i = 0; i < this.muzzleFlashPool.length; i++) {
      this.muzzleFlashPool[i].mesh.setEnabled(false);
    }
  }

  /**
   * Flushes all alive visible bots' 3P firearm transforms and Contact AO quads into pre-allocated
   * Babylon.js ThinInstance buffers (2–3 draw calls total across the entire 5v5 match!).
   */
  public flushThinInstanceBatches(
    extraWeaponTransforms?: Array<{ team: TeamSide; worldMat: Matrix; footPos: Vector3 }>,
  ): void {
    if ((!this.atkWeaponBatch || !this.defWeaponBatch) && this.bots.length > 0) {
      this.ensureWeaponBatchesReady();
    }
    let atkCount = 0;
    let defCount = 0;
    let knifeCount = 0;
    let aoCount = 0;

    const pushBot = (
      visualKind: 'rifle' | 'compact' | 'knife',
      hasWep: boolean,
      wepMat: Matrix,
      footPos: Vector3,
    ) => {
      if (hasWep) {
        if (visualKind === 'knife') {
          if (this.knifeWeaponBatch && knifeCount < MAX_BOTS) {
            for (let m = 0; m < this.knifeWeaponBatch.meshes.length; m++) {
              this.knifeWeaponBatch.localMats[m].multiplyToRef(wepMat, this.scratchFinalMat);
              this.scratchFinalMat.copyToArray(this.knifeWeaponBatch.buffers[m], knifeCount * 16);
            }
            knifeCount += 1;
          }
        } else if (visualKind === 'rifle' && this.atkWeaponBatch && atkCount < MAX_BOTS) {
          for (let m = 0; m < this.atkWeaponBatch.meshes.length; m++) {
            this.atkWeaponBatch.localMats[m].multiplyToRef(wepMat, this.scratchFinalMat);
            this.scratchFinalMat.copyToArray(this.atkWeaponBatch.buffers[m], atkCount * 16);
          }
          atkCount += 1;
        } else if (visualKind === 'compact' && this.defWeaponBatch && defCount < MAX_BOTS) {
          for (let m = 0; m < this.defWeaponBatch.meshes.length; m++) {
            this.defWeaponBatch.localMats[m].multiplyToRef(wepMat, this.scratchFinalMat);
            this.scratchFinalMat.copyToArray(this.defWeaponBatch.buffers[m], defCount * 16);
          }
          defCount += 1;
        }
      }
      if (aoCount < MAX_BOTS) {
        this.scratchPos.set(footPos.x, footPos.y + 0.015, footPos.z);
        Matrix.ComposeToRef(this.scratchScale, this.scratchQuat, this.scratchPos, this.scratchFinalMat);
        this.scratchFinalMat.copyToArray(this.aoBuffer, aoCount * 16);
        aoCount += 1;
      }
    };

    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.alive || !b.rig || !b.rig.isVisible()) continue;
      const hasWep = b.rig.computeWeaponWorldMatrixToRef(this.scratchMat);
      let visualKind: 'rifle' | 'compact' | 'knife' = b.team === 'attacker' ? 'rifle' : 'compact';
      if (this.activeMode === 'gun_game') {
        const wc = this.getActiveWeaponSpec(b).weaponClass;
        if (wc === 'melee') {
          visualKind = 'knife';
        } else if (wc === 'smg' || wc === 'sidearm' || wc === 'machine_pistol' || wc === 'shotgun') {
          visualKind = 'compact';
        } else {
          visualKind = 'rifle';
        }
      }
      pushBot(visualKind, hasWep, this.scratchMat, b.footPos);
    }

    if (extraWeaponTransforms) {
      for (let i = 0; i < extraWeaponTransforms.length; i++) {
        const ex = extraWeaponTransforms[i];
        pushBot(ex.team === 'attacker' ? 'rifle' : 'compact', true, ex.worldMat, ex.footPos);
      }
    }

    if (this.atkWeaponBatch) {
      for (let m = 0; m < this.atkWeaponBatch.meshes.length; m++) {
        const mesh = this.atkWeaponBatch.meshes[m];
        if (atkCount > 0) {
          mesh.isVisible = true;
          mesh.thinInstanceCount = atkCount;
          mesh.thinInstanceBufferUpdated('matrix');
        } else {
          mesh.thinInstanceCount = 0;
          mesh.isVisible = false;
        }
      }
    }
    if (this.defWeaponBatch) {
      for (let m = 0; m < this.defWeaponBatch.meshes.length; m++) {
        const mesh = this.defWeaponBatch.meshes[m];
        if (defCount > 0) {
          mesh.isVisible = true;
          mesh.thinInstanceCount = defCount;
          mesh.thinInstanceBufferUpdated('matrix');
        } else {
          mesh.thinInstanceCount = 0;
          mesh.isVisible = false;
        }
      }
    }
    if (this.knifeWeaponBatch) {
      for (let m = 0; m < this.knifeWeaponBatch.meshes.length; m++) {
        const mesh = this.knifeWeaponBatch.meshes[m];
        if (knifeCount > 0) {
          mesh.isVisible = true;
          mesh.thinInstanceCount = knifeCount;
          mesh.thinInstanceBufferUpdated('matrix');
        } else {
          mesh.thinInstanceCount = 0;
          mesh.isVisible = false;
        }
      }
    }
    if (this.aoMasterMesh) {
      if (aoCount > 0) {
        this.aoMasterMesh.isVisible = true;
        this.aoMasterMesh.thinInstanceCount = aoCount;
        this.aoMasterMesh.thinInstanceBufferUpdated('matrix');
      } else {
        this.aoMasterMesh.thinInstanceCount = 0;
        this.aoMasterMesh.isVisible = false;
      }
    }
  }

  /** Applies authoritative Host bot snapshots when running as a P2P Client. */
  public applyNetworkBotSnapshots(
    snaps: Array<{
      slotId: string;
      pos: [number, number, number];
      yawRad: number;
      hp: number;
      alive: boolean;
      animState: string;
    }>,
  ): void {
    for (let i = 0; i < snaps.length; i++) {
      const s = snaps[i];
      const bot = this.botBySlotId.get(s.slotId);
      if (!bot) continue;
      const wasAlive = bot.alive;
      if (bot.alive !== s.alive) {
        bot.setAliveState(s.alive);
      }
      bot.hp = s.hp;
      if (s.alive) {
        if (!wasAlive) {
          // Immediately snap respawned TDM bots to their new spawn point instead of gliding across the map!
          bot.footPos.set(s.pos[0], s.pos[1], s.pos[2]);
          bot.yawRad = s.yawRad;
        } else {
          bot.footPos.x += (s.pos[0] - bot.footPos.x) * 0.45;
          bot.footPos.y += (s.pos[1] - bot.footPos.y) * 0.45;
          bot.footPos.z += (s.pos[2] - bot.footPos.z) * 0.45;
        }
        bot.targetYawRad = s.yawRad;
        bot.crouch = s.animState === 'crouch';
        bot.networkAnimOverride = (s.animState as OperatorAnimState) || 'idle';
        bot.syncTransform();
      }
    }
  }

  public getTelemetry(): BotManagerTelemetry {
    let aliveAtk = 0;
    let aliveDef = 0;
    const snapshots: BotStateSnapshot[] = [];
    for (const b of this.bots) {
      if (b.alive) {
        if (b.team === 'attacker') aliveAtk += 1;
        else aliveDef += 1;
      }
      snapshots.push(b.getSnapshot());
    }
    return {
      active: this.enabled,
      mode: this.activeMode,
      totalBots: this.bots.length,
      aliveAttackers: aliveAtk,
      aliveDefenders: aliveDef,
      wallsReinforcedTotal: this.wallsReinforcedTotal,
      rotationHolesOpenedTotal: this.rotationHolesOpenedTotal,
      breachesExecutedTotal: this.breachesExecutedTotal,
      refragTradesTotal: this.refragTradesTotal,
      botShotsFired: this.botShotsFired,
      botEliminationsTotal: this.botEliminationsTotal,
      respawnsExecutedTotal: this.respawnsExecutedTotal,
      aiTickAvgMs:
        this.aiTickSamples > 0
          ? Number((this.aiTickMsAccum / this.aiTickSamples).toFixed(3))
          : 0,
      bots: snapshots,
    };
  }

  public dispose(): void {
    this.clearAllBots();
    for (const rig of this.attackerRigPool) rig.dispose();
    this.attackerRigPool.length = 0;
    for (const rig of this.defenderRigPool) rig.dispose();
    this.defenderRigPool.length = 0;
    for (const r of this.ragdollPool) r.dispose();
    this.ragdollPool.length = 0;
    if (this.atkWeaponBatch) {
      for (const m of this.atkWeaponBatch.meshes) if (!m.isDisposed()) m.dispose();
    }
    if (this.defWeaponBatch) {
      for (const m of this.defWeaponBatch.meshes) if (!m.isDisposed()) m.dispose();
    }
    if (this.knifeWeaponBatch) {
      for (const m of this.knifeWeaponBatch.meshes) if (!m.isDisposed()) m.dispose();
    }
    if (this.aoMasterMesh && !this.aoMasterMesh.isDisposed()) this.aoMasterMesh.dispose();
    for (const t of this.tracerPool) if (!t.mesh.isDisposed()) t.mesh.dispose();
    this.tracerMat.dispose();
    for (const f of this.muzzleFlashPool) if (!f.mesh.isDisposed()) f.mesh.dispose();
    this.muzzleFlashMat.dispose();
  }
}
