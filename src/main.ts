import { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Ray } from '@babylonjs/core/Culling/ray';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';

import { createGameEngine } from './engine/renderer';
import { initHavokPhysics, preloadHavokWasm } from './engine/physics';
import { createTacticalFrameGraph } from './engine/frameGraph';
import {
  SuperstrikeWorldSurfacePlugin,
  setGlobalWorldMist,
} from './engine/worldSurfacePlugin';
import {
  buildVolumetricShaftBatch,
  setGlobalVolumetricShaftsEnabled,
} from './engine/volumetricShafts';
import { createTacticalLightingRig, GUNSMITH_LAYER_MASK } from './engine/lighting';
import { TacticalAssetRegistry, type AssetLoadTelemetry } from './engine/assetLoader';
import { createProceduralTacticalIbl } from './engine/environmentIbl';
import { PerformanceTelemetry, type TelemetrySnapshot } from './engine/telemetry';
import {
  cloneDefaultSettings,
  formatKeyCodeLabel,
  loadPlayerSettings,
  savePlayerSettings,
  type PlayerSettings,
} from './player/inputSettings';
import { FpsController, type FpsControllerState, type Stance } from './player/fpsController';
import { FirstPersonViewmodel, type ViewmodelSurgeryAudit } from './weapons/viewmodel';
import { ShellCasingSystem } from './weapons/shellCasings';
import {
  WeaponController,
  type HitReport,
  type TargetHitHandler,
  type WeaponHudSnapshot,
} from './weapons/weaponController';
import {
  BARRELS,
  FIREARM_WEAPON_IDS,
  GRIPS,
  OPTICS,
  WEAPONS,
  WEAPON_CAMOS,
  WEAPON_IDS,
  computeGunsmithStats,
  isMeleeWeapon,
  isSecondaryWeapon,
  type GunsmithStatBars,
  type OpticId,
  type ReticleColorId,
  type WeaponCamoId,
  type WeaponId,
  type WeaponLoadout,
} from './weapons/weaponData';
import { GunsmithShowcaseRig, type GunsmithFocusSlot } from './weapons/gunsmithShowcase';
import { computeBallisticDamage, computeWeaponTtk, stepFireClock } from './weapons/ballisticsMath';
import { TacticalAudio } from './audio/weaponAudio';
import {
  PortalSpatialAudioEngine,
  type PropagationResult,
} from './audio/portalAudio';
import { buildMapById } from './maps/mapRegistry';
import type { MapId, TacticalMapWorld } from './maps/mapTypes';
import { TacticalNavMeshManager, type NavMeshTelemetry } from './ai/navMeshManager';
import { TacticalBotManager, type BotManagerTelemetry } from './ai/botManager';
import {
  RangeHud,
  type FriendlyIffMarker,
  type GunshotRadarBlip,
  type MinimapHudData,
  type ObjectiveHudMarker,
  type SettingsTabId,
} from './ui/rangeHud';
import { HudAvatarPaperDoll } from './ui/hudAvatarPaperDoll';
import { ExplosivesSystem, type BlastableTarget, type ExplosivesHudState } from './destruction/explosives';
import {
  flushRagdollThinInstances,
  prewarmRagdollResources,
  setRagdollsHiddenForMenu,
} from './destruction/ragdoll';
import {
  TacticalOperatorRig,
  type OperatorAnimState,
  type OperatorRigTelemetry,
} from './operators/operatorRig';
import {
  ALL_OPERATOR_IDS,
  OPERATORS,
  createDefaultOperatorSelection,
  type OperatorId,
  type OperatorSelectionState,
  type SecondaryGadgetId,
  type TeamSide,
} from './operators/operatorRoster';
import {
  TacticalGadgetSystem,
  type GadgetHudSnapshot,
} from './gadgets/gadgetSystem';
import {
  TacticalIntelSystem,
  type CameraFeedMode,
  type IntelHudSnapshot,
} from './intel/droneAndCameras';
import { KillcamSystem, type KillcamPlaybackSnapshot } from './match/killcam';
import {
  FinalBulletCutsceneController,
  type FinalKillShotRecord,
  type FinalKillcamTelemetry,
} from './match/finalKillcam';
import {
  loadGunOptionsCookie,
  loadPlayerProfileCookie,
  loadUserIdentityCookie,
  recordCompletedMatchToCookie,
  saveGunOptionsCookie,
  updatePlayerProfilePreference,
  type SavedGunOptions,
  type SavedPlayerProfile,
  type SavedUserIdentity,
  type SavedWeaponAttachments,
} from './storage/cookieStorage';
import {
  GUN_GAME_LADDER,
  TacticalRoundManager,
  getGunGameWeaponForTier,
  type GameMode,
  type GunGameTierChangeInfo,
  type MatchHudSnapshot,
} from './match/roundManager';
import { MatchStatsTracker, type MatchStatsSnapshot } from './match/matchStats';
import { P2pNetSync, type P2pNetTelemetry } from './net/netSync';
import {
  computeReservedHumanSlotIds,
  shouldSpawnBotsForMatch,
  type P2pLobbyConfig,
  type P2pTransportMode,
} from './net/p2pSession';
import {
  LanDiscoveryService,
  type LanDiscoverySnapshot,
} from './net/lanDiscovery';

export interface BallisticsAuditReport {
  fireRateFrameIndependence: Array<{
    weaponId: string;
    expected10s: number;
    fps30: number;
    fps60: number;
    fps144: number;
    withinTolerance: boolean;
  }>;
  bodyTtk110HpNear: Array<{
    weaponId: string;
    shots: number;
    ttkSeconds: number;
    withinBand: boolean;
  }>;
  headshotOneShotAudit: Array<{
    weaponId: string;
    weaponClass: string;
    headshotDamageNear: number;
    headshotDamageFar: number;
    lethalOn100Hp: boolean;
    lethalOn110Hp: boolean;
    lethalOn125Hp: boolean;
  }>;
}

export interface DestructionStateSnapshot {
  softWalls: Array<{
    id: string;
    reinforced: boolean;
    intactDrywallRatio: number;
    intactStuds: number;
    openness: number;
    walkableBreach: boolean;
    position?: [number, number, number];
  }>;
  concreteVolumes: Array<{
    id: string;
    intactRatio: number;
    brokenVoxels: number;
    rebarVisible: boolean;
    position: [number, number, number];
  }>;
  barricades: Array<{
    id: string;
    intactSegments: number;
    openness: number;
    vaultable: boolean;
    collapsed: boolean;
  }>;
  verticalFloors: Array<{
    id: string;
    intactRatio: number;
  }>;
  ceilingHatches: Array<{
    id: string;
    reinforced: boolean;
    destroyed: boolean;
  }>;
  glassPanes: Array<{
    id: string;
    shattered: boolean;
  }>;
  clutterProps: Array<{
    id: string;
    kind: string;
    position: [number, number, number];
    displacementFromStart: number;
    ruptured: boolean;
  }>;
  shootableLights: Array<{
    id: string;
    lightId: string;
    intact: boolean;
    lightEnabled: boolean;
    pos: [number, number, number];
  }>;
  ragdolls: Array<{
    id: string;
    bodyCount: number;
    constraintCount: number;
    headPos: [number, number, number];
    torsoPos: [number, number, number];
    age: number;
  }>;
  debris: {
    usesThinInstances: boolean;
    activeDebris: number;
    activeSmokePlumes: number;
  };
  explosionsTriggered: number;
  liveGrenades: number;
}

export interface AssetPipelineReport {
  assets: AssetLoadTelemetry;
  iblActive: boolean;
  iblName: string;
  iblIntensity: number;
  viewmodelSurgery: ViewmodelSurgeryAudit;
  operatorRigs: OperatorRigTelemetry[];
  editedProps: Array<{
    id: string;
    kind: string;
    usingEditedGlb: boolean;
    lodCount: number;
    fractured: boolean;
  }>;
  cctvProps: Array<{
    id: string;
    intact: boolean;
    usingEditedGlb: boolean;
    lodCount: number;
  }>;
  shootableLightProps: Array<{
    id: string;
    intact: boolean;
    usingEditedGlb: boolean;
    lodCount: number;
  }>;
  propTypeLodAudit: Array<{
    propType: string;
    usingEditedGlb: boolean;
    lodCount: number;
  }>;
  staticPropLods: number;
  shadersPrewarmed: boolean;
  scaleSettings: {
    renderScale: number;
    dynamicResolution: boolean;
    maxEffectiveDpr: number;
  };
}

export interface SuperstrikeDebugHandle {
  milestone: string;
  ready: boolean;
  havokActive: boolean;
  getTelemetry: () => TelemetrySnapshot;
  getAssetPipelineReport: () => AssetPipelineReport;
  setOperatorAnimState: (dummyId: string, state: OperatorAnimState) => boolean;
  setSuppressEngageHint: (suppress: boolean) => void;
  getPlayerState: () => FpsControllerState;
  getWeaponState: () => WeaponHudSnapshot;
  getExplosivesState: () => ExplosivesHudState;
  getDestructionState: () => DestructionStateSnapshot;
  getAvatarHudState: () => ReturnType<HudAvatarPaperDoll['getTelemetry']>;
  getRecoilState: () => {
    offsetPitchDeg: number;
    offsetYawDeg: number;
    shotIndex: number;
    timeSinceLastShot: number;
  };
  getLastHit: () => HitReport | null;
  getActiveShellCasingCount: () => number;
  getShellCasingTelemetry: () => {
    activeCount: number;
    usesThinInstances: boolean;
    thinInstanceBufferCount: number;
  };
  getCalibBullseyePos: () => [number, number, number];
  runBallisticsGateAudit: () => BallisticsAuditReport;
  getDummyStates: () => Array<{
    id: string;
    distanceMeters: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    headPos: [number, number, number];
    torsoPos: [number, number, number];
  }>;
  setLoadout: (loadout: WeaponLoadout) => void;
  setStance: (stance: Stance) => boolean;
  setLean: (dir: -1 | 0 | 1) => void;
  setAds: (active: boolean) => void;
  setTrigger: (down: boolean) => void;
  startReload: () => boolean;
  performMelee: (force?: boolean) => { hit: boolean; kind: string; detail?: string };
  throwFrag: (fuseRemaining?: number, throwSpeed?: number) => boolean;
  throwImpact: (throwSpeed?: number) => boolean;
  useBreachCharge: () => { ok: boolean; action: string };
  useThermite: () => { ok: boolean; action: string };
  deployWallReinforcement: (wallId: string) => boolean;
  deployHatchReinforcement: (hatchId: string) => boolean;
  tryVaultOrRappel: () => boolean;
  toggleRappelInvert: () => boolean;
  teleportFoot: (x: number, y: number, z: number, yawRad?: number, pitchRad?: number) => void;
  aimAtWorldPoint: (x: number, y: number, z: number) => void;
  applyRawLookDelta: (dx: number, dy: number) => void;
  setDrawerOpen: (open: boolean) => void;
  setRenderScale: (scale: number) => void;
  setDynamicResolution: (enabled: boolean) => void;
  checkRetinaDprClamp: (simulatedDpr: number) => number;
  setSyntheticKey: (code: string, pressed: boolean) => void;

  // Milestone 4 — 12 Operators, Gadgets, Intel/Drone/CCTV, Portal Audio, Round Loop & Killcam
  getOperatorRosterIds: () => readonly OperatorId[];
  selectOperator: (
    operatorId: OperatorId,
    primaryWeaponId?: WeaponId,
    secondaryGadgetId?: SecondaryGadgetId,
  ) => OperatorSelectionState;
  setOperatorSelectOpen: (open: boolean) => void;
  equipWeaponSlot: (slot: 'primary' | 'secondary' | 'melee') => void;
  startMatch: {
    (
      mode: GameMode,
      options: { localTeam?: TeamSide; roundsToWin?: number; sideSwapAfterRound?: number; mapId: MapId },
    ): Promise<MatchHudSnapshot>;
    (
      mode: GameMode,
      options?: { localTeam?: TeamSide; roundsToWin?: number; sideSwapAfterRound?: number; mapId?: MapId },
    ): MatchHudSnapshot;
  };
  confirmOperatorReady: () => boolean;
  skipMatchPhase: () => boolean;
  useSignatureGadget: () => { ok: boolean; action: string; detail?: string };
  useSecondaryGadget: () => { ok: boolean; action: string; detail?: string };
  toggleAegisShield: () => boolean;
  tryReinforceNearby: () => { ok: boolean; kind?: 'wall' | 'hatch'; id?: string };
  clearDeployedGadgets: () => void;
  setCameraFeedMode: (mode: CameraFeedMode) => boolean;
  cycleCamera: (delta: 1 | -1) => string | null;
  selectCameraById: (camId: string) => boolean;
  performIntelScan: () => { discoveredSites: Array<'A' | 'B'>; spottedIds: string[] };
  triggerDroneJump: () => boolean;
  teleportDrone: (x: number, y: number, z: number, yawRad?: number) => void;
  placeYellowPing: () => boolean;
  clearPings: () => void;
  plantDefuserNow: (siteId?: 'A' | 'B') => boolean;
  disarmDefuserNow: () => boolean;
  concludeRoundNow: (winner: TeamSide, reason?: string) => void;
  recordEliminationNow: (params: {
    killerSlotId?: string;
    killerCallsign: string;
    killerTeam: TeamSide;
    victimSlotId?: string;
    victimCallsign: string;
    victimTeam: TeamSide;
    assistCallsign?: string;
    weaponName: string;
    headshot?: boolean;
    wallbang?: boolean;
    isMelee?: boolean;
    distanceM?: number;
  }) => void;
  getMatchState: () => MatchHudSnapshot;
  getGunGameState: () => {
    active: boolean;
    tier: number;
    totalTiers: number;
    weaponId: WeaponId;
    nextWeaponId: WeaponId | null;
    equippedWeaponId: WeaponId;
    winnerLabel: string | null;
    leaderboard: Array<{
      slotId: string;
      callsign: string;
      tier: number;
      kills: number;
      deaths: number;
      isLocalPlayer: boolean;
    }>;
  };
  getGadgetState: () => GadgetHudSnapshot;
  getDeployedGadgets: () => ReturnType<TacticalGadgetSystem['getDeployedSummary']>;
  getIntelState: () => IntelHudSnapshot;
  getKillcamState: () => KillcamPlaybackSnapshot;
  getFinalKillcamState: () => FinalKillcamTelemetry;
  skipFinalKillcam: () => void;
  triggerTestFinalKillcam: (isVictory?: boolean) => FinalKillcamTelemetry;
  getViewmodelFovRad: () => number;
  getIntelCameraFovRad: () => number;
  getShieldTransformDebug: () => ReturnType<TacticalGadgetSystem['getShieldTransformDebug']>;
  getPortalAudioState: () => ReturnType<PortalSpatialAudioEngine['getTelemetry']>;
  testPortalPropagation: (
    sourcePos: [number, number, number],
    listenerPos: [number, number, number],
    maxRangeM?: number,
  ) => PropagationResult;

  // Milestone 5 — 3 Multi-Story CQB Maps + Recast NavMesh V2 Dynamic TileCache
  loadMap: (mapId: MapId, sitePairIndex?: number) => Promise<{
    mapId: MapId;
    mapName: string;
    navMeshReady: boolean;
    calloutCount: number;
    cctvCount: number;
  }>;
  setActiveSitePair: (pairIndex: number) => Array<{ id: 'A' | 'B'; callout: string; floor: string }>;
  getMapInfo: () => {
    mapId: MapId;
    mapName: string;
    activeSitePairIndex: number;
    sitePairs: Array<{ id: string; label: string; floorLabel: string }>;
    bombSites: Array<{ id: 'A' | 'B'; callout: string; floor: string; center: [number, number, number] }>;
    attackerSpawns: Array<{ id: string; label: string; position: [number, number, number] }>;
    defenderSpawns: Array<{ id: string; label: string; position: [number, number, number] }>;
    droneVentsCount: number;
    rappelZonesCount: number;
    calloutRoomCount: number;
    calloutNames: string[];
    cctvCount: number;
    softWallsCount: number;
    barricadesCount: number;
    hatchesCount: number;
    verticalFloorsCount: number;
    glassPanesCount: number;
  };
  getNavMeshTelemetry: () => NavMeshTelemetry;
  computeNavPath: (
    start: [number, number, number],
    end: [number, number, number],
  ) => { points: Array<[number, number, number]>; lengthM: number };
  checkSpawnPeekLineOfSight: (spawnIndex: number) => {
    spawnId: string;
    testedOriginCount: number;
    exposedOrigins: string[];
    safeFromSpawnPeeks: boolean;
  };

  // Milestone 6 — Tactical 5v5 AI Bots + Serverless WebRTC P2P Multiplayer & Lag Compensation
  getBotTelemetry: () => BotManagerTelemetry;
  isBotSegmentBlockedByWalls: (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    footY: number,
    radius?: number,
  ) => boolean;
  setP2pLobbyOpen: (open: boolean) => void;
  createP2pRoom: (options?: {
    roomCode?: string;
    transport?: P2pTransportMode;
    config?: Partial<P2pLobbyConfig>;
  }) => string;
  joinP2pRoom: (roomCode: string, options?: { transport?: P2pTransportMode }) => string;
  leaveP2pRoom: () => void;
  launchP2pMatch: () => boolean;
  getP2pTelemetry: () => P2pNetTelemetry;
  getLanState: () => LanDiscoverySnapshot;
  setLanUsername: (username: string) => boolean;
  getSavedCookieProfile: () => {
    user: SavedUserIdentity;
    guns: SavedGunOptions;
    profile: SavedPlayerProfile;
    settings: PlayerSettings;
    rawCookie: string;
  };
  simulateP2pShotAtPeer: (targetPeerId: string, simulatedLatencyMs?: number) => string | null;
  simulateP2pShotAtBot: (slotId: string, simulatedLatencyMs?: number) => string | null;
  triggerP2pSoftWallBreach: (wallId?: string) => boolean;
  setTdmScoreLimit: (kills: number) => void;
  getViewmodelVisible: () => boolean;
  damageLocalPlayerForTest: (damage: number, killerCallsign?: string, bypassReduction?: boolean) => boolean;
  advanceSimSeconds: (seconds: number) => Promise<number>;
  findClearViewpointNear: (
    tx: number,
    ty: number,
    tz: number,
    distM?: number,
  ) => [number, number, number] | null;
  setRenderPaused: (paused: boolean) => void;

  // Milestone 7 — Production Main Menu, Persistent Settings/Keybinds, Live Scoreboard & Asset Credits
  setMainMenuOpen: (open: boolean) => void;
  isMainMenuOpen: () => boolean;
  setSettingsOpen: (open: boolean, tab?: SettingsTabId) => void;
  setScoreboardOpen: (open: boolean) => void;
  setCreditsOpen: (open: boolean) => void;
  getPlayerSettings: () => PlayerSettings;
  setPlayerSettings: (patch: Partial<PlayerSettings>) => PlayerSettings;
  resetPlayerSettings: () => PlayerSettings;
  waitForAllAssets: () => Promise<void>;

  // SUPERSTRIKE V2 — 3D Gunsmith, FFA/TDM & Concurrent Action Verification Hooks
  setGunsmithOpen: (open: boolean, slot?: GunsmithFocusSlot) => void;
  isGunsmithOpen: () => boolean;
  setGunsmithInspectionCamera: (yaw: number, pitch: number, dist: number, lockSpin?: boolean) => void;
  setWeaponCamo: (camo: WeaponCamoId) => void;
  setReticleColor: (color: ReticleColorId) => void;
  adjustVariableZoom: (steps: number) => boolean;
  requestInstantRespawn: () => boolean;
  setFfaScoreLimit: (kills: number) => void;
  getGunsmithStats: () => GunsmithStatBars;
  getMatchStats: () => MatchStatsSnapshot;
  endEndlessRun: () => boolean;
  getOperatorSelection: () => OperatorSelectionState;
  getReloadSpeedMult: () => number;
  getConcurrentActionState: () => {
    isSprinting: boolean;
    isSliding: boolean;
    isGrounded: boolean;
    leanAlpha: number;
    leanDirection: number;
    adsAlpha: number;
    isFiring: boolean;
    ammoInMag: number;
    stance: string;
  };
}

declare global {
  interface Window {
    __SUPERSTRIKE__?: SuperstrikeDebugHandle;
  }
}

// Frame-1 boot essentials ONLY (minimal GLB download so Lobby appears in <2s!).
// Remaining optics, weapons, fractured prop variants, and extra map props stream immediately after Lobby mounts!
const CORE_BOOT_ASSETS: string[] = [
  'weapons/m4_cqb.glb',
  'weapons/p226_tac.glb',
  'weapons/mp5_k.glb',
  'weapons/knife_karambit.glb',
  'optics/optic_holo.glb',
  'optics/grip_angled.glb',
  'viewmodel/fp_gloves.glb',
  'operators/op_attacker_base.glb',
  'operators/op_defender_base.glb',
  'props/bullet_hd.glb',
];

const BACKGROUND_ASSETS: string[] = [
  // Priority tier 1: remaining scopes, retargeted anim library (firing range/legacy), & core combat weapons
  // Priority tier 1: common Gunsmith optics, V2 map props, sidearms & melee blades
  'props/prop_jersey_barrier.glb',
  'props/prop_tactical_sofa.glb',
  'props/prop_embassy_fountain.glb',
  'props/prop_hedge_bush.glb',
  'props/prop_pine_tree.glb',
  'optics/optic_red_dot.glb',
  'optics/optic_reflex.glb',
  'optics/optic_acog.glb',
  'optics/optic_lpvo.glb',
  'optics/optic_sniper.glb',
  'weapons/ak_tac.glb',
  'weapons/deagle_50.glb',
  'weapons/smg11_sec.glb',
  'weapons/super_shorty.glb',
  'weapons/knife_bayonet.glb',
  'weapons/knife_butterfly.glb',
  'weapons/knife_hatchet.glb',
  // Priority tier 2: fractured prop variants for live combat destruction
  'props/prop_extinguisher_fractured.glb',
  'props/prop_office_chair_fractured.glb',
  'props/prop_monitor_fractured.glb',
  'props/prop_crate_fractured.glb',
  'props/prop_cctv_fractured.glb',
  'props/prop_ceiling_light_fractured.glb',
  // Priority tier 3: extended armory firearms
  'weapons/awm_338.glb',
  'weapons/barrett_50.glb',
  'weapons/m249_saw.glb',
  'weapons/scar_h.glb',
  'weapons/mp7_sd.glb',
  'weapons/vector_45.glb',
  'weapons/hk417_dmr.glb',
  'weapons/m870_breach.glb',
  'weapons/sasg_auto.glb',
  // Priority tier 4: secondary map props & optional legacy animations
  'props/prop_sandbags.glb',
  'props/prop_security_terminal.glb',
  'props/prop_swat_bearcat.glb',
  'operators/tactical_anims.glb',
];

function getRequiredAssetsForMap(
  mapId: MapId,
  extraWeaponIds: WeaponId[] = [],
): string[] {
  const set = new Set<string>(CORE_BOOT_ASSETS);
  for (const wid of extraWeaponIds) {
    set.add(`weapons/${wid}.glb`);
  }
  if (mapId === 'killbox_maze') {
    set.add('props/prop_crate.glb');
    set.add('props/prop_ceiling_light.glb');
    set.add('props/prop_cargo_container.glb');
    set.add('props/prop_jersey_barrier.glb');
    set.add('props/prop_server_rack.glb');
    set.add('props/prop_oil_drum.glb');
    set.add('props/prop_pallet_crates.glb');
    set.add('props/prop_security_terminal.glb');
    set.add('props/prop_sandbags.glb');
    set.add('props/prop_extinguisher.glb');
    set.add('props/prop_monitor.glb');
    set.add('props/prop_cctv.glb');
    set.add('props/prop_swat_bearcat.glb');
    set.add('props/prop_office_chair.glb');
  } else if (mapId === 'cargo_yard') {
    set.add('props/prop_cargo_container.glb');
    set.add('props/prop_oil_drum.glb');
    set.add('props/prop_pallet_crates.glb');
    set.add('props/prop_jersey_barrier.glb');
    set.add('props/prop_sandbags.glb');
    set.add('props/prop_security_terminal.glb');
    set.add('props/prop_swat_bearcat.glb');
    set.add('props/prop_crate.glb');
    set.add('props/prop_extinguisher.glb');
    set.add('props/prop_cctv.glb');
    set.add('props/prop_monitor.glb');
    set.add('props/prop_office_chair.glb');
    set.add('props/prop_ceiling_light.glb');
  } else if (mapId === 'helios_vault') {
    set.add('props/prop_server_rack.glb');
    set.add('props/prop_security_terminal.glb');
    set.add('props/prop_tactical_sofa.glb');
    set.add('props/prop_pallet_crates.glb');
    set.add('props/prop_jersey_barrier.glb');
    set.add('props/prop_oil_drum.glb');
    set.add('props/prop_hedge_bush.glb');
    set.add('props/prop_office_chair.glb');
    set.add('props/prop_monitor.glb');
    set.add('props/prop_ceiling_light.glb');
    set.add('props/prop_cctv.glb');
    set.add('props/prop_swat_bearcat.glb');
    set.add('props/prop_extinguisher.glb');
    set.add('props/prop_crate.glb');
  } else if (mapId === 'sandstorm_souk') {
    set.add('props/prop_sandbags.glb');
    set.add('props/prop_pallet_crates.glb');
    set.add('props/prop_oil_drum.glb');
    set.add('props/prop_cargo_container.glb');
    set.add('props/prop_jersey_barrier.glb');
    set.add('props/prop_embassy_fountain.glb');
    set.add('props/prop_monitor.glb');
    set.add('props/prop_crate.glb');
    set.add('props/prop_cctv.glb');
    set.add('props/prop_ceiling_light.glb');
    set.add('props/prop_swat_bearcat.glb');
    set.add('props/prop_hedge_bush.glb');
    set.add('props/prop_office_chair.glb');
    set.add('props/prop_extinguisher.glb');
  } else if (mapId === 'suburban_compound') {
    set.add('props/prop_swat_bearcat.glb');
    set.add('props/prop_tactical_sofa.glb');
    set.add('props/prop_hedge_bush.glb');
    set.add('props/prop_pine_tree.glb');
    set.add('props/prop_crate.glb');
    set.add('props/prop_office_chair.glb');
    set.add('props/prop_monitor.glb');
    set.add('props/prop_extinguisher.glb');
    set.add('props/prop_cctv.glb');
    set.add('props/prop_ceiling_light.glb');
  } else if (mapId === 'embassy_vault') {
    set.add('props/prop_embassy_fountain.glb');
    set.add('props/prop_tactical_sofa.glb');
    set.add('props/prop_hedge_bush.glb');
    set.add('props/prop_pine_tree.glb');
    set.add('props/prop_crate.glb');
    set.add('props/prop_office_chair.glb');
    set.add('props/prop_monitor.glb');
    set.add('props/prop_extinguisher.glb');
    set.add('props/prop_cctv.glb');
    set.add('props/prop_ceiling_light.glb');
  } else if (mapId === 'mountain_chalet') {
    set.add('props/prop_pine_tree_snow.glb');
    set.add('props/prop_pine_tree.glb');
    set.add('props/prop_tactical_sofa.glb');
    set.add('props/prop_hedge_bush.glb');
    set.add('props/prop_crate.glb');
    set.add('props/prop_office_chair.glb');
    set.add('props/prop_monitor.glb');
    set.add('props/prop_extinguisher.glb');
    set.add('props/prop_cctv.glb');
    set.add('props/prop_ceiling_light.glb');
  }
  return Array.from(set);
}

interface LobbyHeroVistaSpec {
  readonly pos: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly sway: readonly [number, number, number];
}

// Geometry-verified unobstructed TTK establishing hero vistas for all 4 distinct oversized maps
const LOBBY_HERO_VISTAS: Partial<Record<MapId, LobbyHeroVistaSpec>> = {
  // Soaring Central Turbine Hall looking past the twin steam turbines & wet puddles toward the 2F Steel Gantry, Control Booth & volumetric skylight beams!
  killbox_maze: {
    pos: [-9.2, 2.55, 11.8],
    target: [4.5, 3.0, -5.5],
    sway: [0.22, 0.08, 0.14],
  },
  // Looking diagonally across the Mid Switchback Container Canyon past the Z-shaped 2F Catwalk toward the East Drydock Gantry Crane & wet tarmac!
  cargo_yard: {
    pos: [-11.4, 3.8, -4.4],
    target: [18.5, 1.8, 4.5],
    sway: [0.24, 0.09, 0.15],
  },
  // Looking across the Skylit Grand Marble Rotunda past the Swung-Open Circular Bank Vault Door toward the Gold Vault & 2F Executive Glass Skybridge!
  helios_vault: {
    pos: [-12.8, 3.6, 8.6],
    target: [3.2, 2.2, -10.5],
    sway: [0.22, 0.08, 0.14],
  },
  // Looking across the golden-hour Grand Fountain Cloister past the Neoclassical Marble Fountain toward the 2F Kasbah Rooftop Terrace & golden sunbeams!
  sandstorm_souk: {
    pos: [11.0, 3.4, 15.0],
    target: [-8.5, 2.2, -3.5],
    sway: [0.22, 0.08, 0.14],
  },
};

function setBootSplashProgress(pct: number, stage: string): void {
  const fill = document.getElementById('boot-splash-bar-fill');
  const pctEl = document.getElementById('boot-splash-pct');
  const stageEl = document.getElementById('boot-splash-stage');
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  if (fill) fill.style.width = `${clamped}%`;
  if (pctEl) pctEl.textContent = `${clamped}%`;
  if (stageEl) stageEl.textContent = stage;
}

let bootSplashHideTimer: number | null = null;
function dismissBootSplash(): void {
  const splash = document.getElementById('boot-splash');
  if (!splash) return;
  setBootSplashProgress(100, 'READY');
  splash.classList.add('hidden');
  if (bootSplashHideTimer !== null) {
    window.clearTimeout(bootSplashHideTimer);
  }
  bootSplashHideTimer = window.setTimeout(() => {
    splash.style.display = 'none';
    bootSplashHideTimer = null;
  }, 240);
}

async function bootstrapSuperstrike(forceWebGL = false): Promise<void> {
  const initialCanvas = document.getElementById('render-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');
  const uiRoot = document.getElementById('ui-root');
  if (!initialCanvas || !hudRoot || !uiRoot) {
    throw new Error('Missing #render-canvas, #hud-root, or #ui-root in DOM');
  }

  let settings: PlayerSettings = loadPlayerSettings();
  let bootCompleted = false;
  let webGpuLostDuringBoot = false;
  let webGpuLostReason = '';
  let webGlRecoveryTriggered = false;
  const triggerWebGl2RecoveryOnce = (): void => {
    if (webGlRecoveryTriggered) return;
    webGlRecoveryTriggered = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('backend') === 'webgpu') return;
    try {
      sessionStorage.setItem('superstrike_force_webgl2', '1');
    } catch {
      // Ignore storage quota/privacy mode failures
    }
    window.location.reload();
  };

  setBootSplashProgress(10, 'INITIALIZING GRAPHICS & PHYSICS...');
  const [engineCtx] = await Promise.all([
    createGameEngine(
      initialCanvas,
      {
        maxEffectiveDpr: 1.25,
        renderScale: settings.renderScale,
        dynamicResolution: settings.dynamicResolution,
      },
      forceWebGL,
    ),
    preloadHavokWasm(),
  ]);
  const { engine, canvas } = engineCtx;
  engineCtx.onWebGpuDeviceLost = (reason: string) => {
    if (!bootCompleted) {
      webGpuLostDuringBoot = true;
      webGpuLostReason = reason;
      return;
    }
    triggerWebGl2RecoveryOnce();
  };
  (window as unknown as { __SUPERSTRIKE_ACTIVE_ENGINE_CTX__?: typeof engineCtx }).__SUPERSTRIKE_ACTIVE_ENGINE_CTX__ =
    engineCtx;

  const scene = new Scene(engine);
  // Prevent Babylon's unused InputManager from calling preventDefault() on pointerdown (which suppresses native mousedown/mouseup on canvas!)
  scene.preventDefaultOnPointerDown = false;
  scene.preventDefaultOnPointerUp = false;
  scene.detachControl();
  // Day-1 coordinate invariant: right-handed glTF coordinate system globally
  scene.useRightHandedSystem = true;
  // Every pass in SUPERSTRIKE uses <= 4 lights (World=4, Gunsmith=4, AvatarHUD=3).
  // Babylon glTFLoader sets maxSimultaneousLights = Math.max(4, scene.lights.length) (=11 after boot!),
  // which would otherwise force brand-new MAXLIGHTCOUNT=11 shader compilations on every map/weapon load!
  scene.onNewMaterialAddedObservable.add((mat) => {
    const m = mat as { maxSimultaneousLights?: number; enableSpecularAntiAliasing?: boolean };
    if (typeof m.maxSimultaneousLights === 'number' && m.maxSimultaneousLights !== 4) {
      m.maxSimultaneousLights = 4;
    }
    if (m.enableSpecularAntiAliasing === true) {
      m.enableSpecularAntiAliasing = false;
    }
  });
  const skyColor = new Color4(0.10, 0.15, 0.23, 1.0);
  scene.clearColor = skyColor;

  setBootSplashProgress(24, 'STARTING HAVOK PHYSICS...');
  await initHavokPhysics(scene);

  // Self-hosted procedural PBR IBL environment cubemap (balanced so colored quadrant lights pop!)
  const iblTex = createProceduralTacticalIbl(scene, 0.56);

  // Restore saved player profile (map, mode, operator, career) and gun options from first-party cookies
  const savedProfile = loadPlayerProfileCookie();
  const initialMapId: MapId = savedProfile.mapId;
  const bootDefaultOpSel = createDefaultOperatorSelection(savedProfile.operatorId);
  const savedGunOpts = loadGunOptionsCookie({
    primary: bootDefaultOpSel.primaryLoadout,
    secondary: bootDefaultOpSel.secondaryLoadout,
    melee: bootDefaultOpSel.knifeLoadout,
  });
  const savedPerWeaponOptions: Partial<Record<WeaponId, SavedWeaponAttachments>> = {
    ...savedGunOpts.perWeapon,
  };

  // Preload core tactical GLBs + active map props + saved custom weapons/optics in parallel with AudioEngineV2
  const assets = new TacticalAssetRegistry(scene);
  const portalAudio = new PortalSpatialAudioEngine();
  portalAudio.setVolumes(settings.masterVolume, settings.sfxVolume);
  const bootAssetSet = new Set<string>(getRequiredAssetsForMap(initialMapId));
  bootAssetSet.add(`weapons/${savedGunOpts.primary.weaponId}.glb`);
  bootAssetSet.add(`weapons/${savedGunOpts.secondary.weaponId}.glb`);
  bootAssetSet.add(`weapons/${savedGunOpts.melee.weaponId}.glb`);
  const savedPrimaryOpticGlb = OPTICS[savedGunOpts.primary.optic]?.glbRel;
  if (savedPrimaryOpticGlb) bootAssetSet.add(savedPrimaryOpticGlb);
  const savedSecondaryOpticGlb = OPTICS[savedGunOpts.secondary.optic]?.glbRel;
  if (savedSecondaryOpticGlb) bootAssetSet.add(savedSecondaryOpticGlb);
  const initialBootAssets = Array.from(bootAssetSet);
  setBootSplashProgress(28, `STREAMING TACTICAL ASSETS (0/${initialBootAssets.length})...`);
  await Promise.all([
    assets.preload(initialBootAssets, {
      concurrency: 10,
      onProgress: (loaded, total) => {
        const pct = 28 + (loaded / Math.max(1, total)) * 36;
        setBootSplashProgress(pct, `LOADING ASSETS (${loaded}/${total})`);
      },
    }),
    portalAudio.initAudioEngineV2(),
  ]);
  let operatorAnimLibPromise: Promise<boolean> | null = null;
  const ensureOperatorAnimLibraryLoaded = (): Promise<boolean> => {
    if (!operatorAnimLibPromise) {
      operatorAnimLibPromise = TacticalOperatorRig.initSharedAnimationLibrary(scene, assets).catch(() => false);
    }
    return operatorAnimLibPromise;
  };

  const audio = new TacticalAudio();
  audio.setVolumes(settings.masterVolume, settings.sfxVolume);

  const CACHEABLE_V2_MAPS: ReadonlySet<MapId> = new Set([
    'killbox_maze',
    'cargo_yard',
    'helios_vault',
    'sandstorm_souk',
  ]);

  interface HavokBodyPluginDataRef {
    hpBodyId: [bigint];
    worldRegion?: { world: bigint };
  }
  interface HavokInternalPluginRef {
    _hknp?: {
      HP_World_RemoveBody: (world: bigint, bodyId: [bigint]) => void;
      HP_World_AddBody: (world: bigint, bodyId: [bigint], startAsleep: boolean) => void;
    };
    _bodies?: Map<bigint, { body: PhysicsBody; index: number }>;
  }
  interface CachedMapWorldEntry {
    world: TacticalMapWorld;
    navMesh: TacticalNavMeshManager;
    fogDensity: number;
    fogColor: Color3;
    ownedMeshes: AbstractMesh[];
    ownedNodes: TransformNode[];
    savedMeshEnabled: Map<AbstractMesh, boolean>;
    savedNodeEnabled: Map<TransformNode, boolean>;
    parkedBodies: Array<{
      body: PhysicsBody;
      prevDisablePreStep: boolean;
      prevDisableSync: boolean;
    }>;
    parked: boolean;
    dirtyForReset: boolean;
  }

  const parkedMapMeshes = new WeakSet<AbstractMesh>();
  const mapWorldCache = new Map<MapId, CachedMapWorldEntry>();

  const buildMapFast = (mapId: MapId, sitePairIndex: number): TacticalMapWorld => {
    return buildMapById(scene, mapId, assets, sitePairIndex);
  };

  const markActiveMapDirty = (mapId: MapId): void => {
    const entry = mapWorldCache.get(mapId);
    if (entry) entry.dirtyForReset = true;
  };

  const parkMapWorld = (entry: CachedMapWorldEntry): void => {
    if (entry.parked) return;
    if (entry.dirtyForReset) {
      const preResetMeshes = new Set(scene.meshes);
      const preResetNodes = new Set(scene.transformNodes);
      entry.world.resetForNewRound();
      if (entry.navMesh.isReady()) {
        entry.navMesh.syncDestructibles();
      }
      for (let i = 0; i < scene.meshes.length; i++) {
        const m = scene.meshes[i];
        if (!preResetMeshes.has(m)) entry.ownedMeshes.push(m);
      }
      for (let i = 0; i < scene.transformNodes.length; i++) {
        const n = scene.transformNodes[i];
        if (!preResetNodes.has(n)) entry.ownedNodes.push(n);
      }
      entry.dirtyForReset = false;
    }

    // Prune disposed meshes/nodes and detach every Havok body owned by this map from the physics world
    const aliveMeshes: AbstractMesh[] = [];
    const aliveNodes: TransformNode[] = [];
    const seenBodies = new Set<PhysicsBody>();
    for (let i = 0; i < entry.ownedMeshes.length; i++) {
      const m = entry.ownedMeshes[i];
      if (!m || m.isDisposed()) continue;
      aliveMeshes.push(m);
      if (m.physicsBody) seenBodies.add(m.physicsBody);
    }
    for (let i = 0; i < entry.ownedNodes.length; i++) {
      const n = entry.ownedNodes[i];
      if (!n || n.isDisposed()) continue;
      aliveNodes.push(n);
      if (n.physicsBody) seenBodies.add(n.physicsBody);
    }
    entry.ownedMeshes = aliveMeshes;
    entry.ownedNodes = aliveNodes;

    const plugin = scene.getPhysicsEngine()?.getPhysicsPlugin() as HavokInternalPluginRef | undefined;
    const hknp = plugin?._hknp;
    const pluginBodies = plugin?._bodies;
    entry.parkedBodies.length = 0;
    for (const body of seenBodies) {
      const bAny = body as unknown as {
        _pluginData?: HavokBodyPluginDataRef;
        _pluginDataInstances?: HavokBodyPluginDataRef[];
      };
      const prevDisablePreStep = body.disablePreStep;
      const prevDisableSync = body.disableSync;
      body.disablePreStep = true;
      body.disableSync = true;
      if (hknp && pluginBodies) {
        if (bAny._pluginDataInstances && bAny._pluginDataInstances.length > 0) {
          for (let k = 0; k < bAny._pluginDataInstances.length; k++) {
            const instPd = bAny._pluginDataInstances[k];
            if (instPd?.worldRegion?.world !== undefined) {
              hknp.HP_World_RemoveBody(instPd.worldRegion.world, instPd.hpBodyId);
              pluginBodies.delete(instPd.hpBodyId[0]);
            }
          }
        }
        if (bAny._pluginData?.worldRegion?.world !== undefined) {
          hknp.HP_World_RemoveBody(bAny._pluginData.worldRegion.world, bAny._pluginData.hpBodyId);
          pluginBodies.delete(bAny._pluginData.hpBodyId[0]);
        }
      }
      entry.parkedBodies.push({ body, prevDisablePreStep, prevDisableSync });
    }

    entry.savedMeshEnabled.clear();
    for (let i = 0; i < aliveMeshes.length; i++) {
      const m = aliveMeshes[i];
      entry.savedMeshEnabled.set(m, m.isEnabled(false));
      m.setEnabled(false);
      parkedMapMeshes.add(m);
      if (m.name.endsWith('_vol_shafts')) {
        const prev = m.metadata && typeof m.metadata === 'object' ? (m.metadata as Record<string, unknown>) : {};
        m.metadata = { ...prev, parkedByMapCache: true };
      }
    }
    entry.savedNodeEnabled.clear();
    for (let i = 0; i < aliveNodes.length; i++) {
      const n = aliveNodes[i];
      entry.savedNodeEnabled.set(n, n.isEnabled(false));
      n.setEnabled(false);
    }
    entry.parked = true;
  };

  const applyWorldMistForMap = (mapId: MapId): void => {
    if (mapId === 'killbox_maze') {
      setGlobalWorldMist(new Color3(0.28, 0.38, 0.50), 0.0085, 0.36);
    } else if (mapId === 'cargo_yard') {
      setGlobalWorldMist(new Color3(0.54, 0.65, 0.78), 0.0068, 0.28);
    } else if (mapId === 'helios_vault') {
      setGlobalWorldMist(new Color3(0.38, 0.45, 0.54), 0.0062, 0.42);
    } else if (mapId === 'sandstorm_souk') {
      setGlobalWorldMist(new Color3(0.76, 0.59, 0.40), 0.0082, 0.30);
    } else {
      setGlobalWorldMist(new Color3(0.42, 0.52, 0.62), 0.0055, 0.35);
    }
  };

  const unparkMapWorld = (entry: CachedMapWorldEntry): void => {
    if (!entry.parked) return;
    for (let i = 0; i < entry.ownedNodes.length; i++) {
      const n = entry.ownedNodes[i];
      if (!n || n.isDisposed()) continue;
      n.setEnabled(entry.savedNodeEnabled.get(n) ?? true);
    }
    for (let i = 0; i < entry.ownedMeshes.length; i++) {
      const m = entry.ownedMeshes[i];
      if (!m || m.isDisposed()) continue;
      parkedMapMeshes.delete(m);
      if (m.name.endsWith('_vol_shafts')) {
        const prev = m.metadata && typeof m.metadata === 'object' ? (m.metadata as Record<string, unknown>) : {};
        m.metadata = { ...prev, parkedByMapCache: false };
      }
      m.setEnabled(entry.savedMeshEnabled.get(m) ?? true);
    }
    setGlobalVolumetricShaftsEnabled(settings.graphicsPreset !== 'laptop_performance');
    const plugin = scene.getPhysicsEngine()?.getPhysicsPlugin() as HavokInternalPluginRef | undefined;
    const hknp = plugin?._hknp;
    const pluginBodies = plugin?._bodies;
    for (let i = 0; i < entry.parkedBodies.length; i++) {
      const rec = entry.parkedBodies[i];
      const body = rec.body;
      const bAny = body as unknown as {
        _pluginData?: HavokBodyPluginDataRef;
        _pluginDataInstances?: HavokBodyPluginDataRef[];
      };
      if (hknp && pluginBodies) {
        if (bAny._pluginDataInstances && bAny._pluginDataInstances.length > 0) {
          for (let k = 0; k < bAny._pluginDataInstances.length; k++) {
            const instPd = bAny._pluginDataInstances[k];
            if (instPd?.worldRegion?.world !== undefined) {
              hknp.HP_World_AddBody(instPd.worldRegion.world, instPd.hpBodyId, body.startAsleep);
              pluginBodies.set(instPd.hpBodyId[0], { body, index: k });
            }
          }
        }
        if (bAny._pluginData?.worldRegion?.world !== undefined) {
          hknp.HP_World_AddBody(bAny._pluginData.worldRegion.world, bAny._pluginData.hpBodyId, body.startAsleep);
          pluginBodies.set(bAny._pluginData.hpBodyId[0], { body, index: 0 });
        }
      }
      body.disablePreStep = rec.prevDisablePreStep;
      body.disableSync = rec.prevDisableSync;
    }
    entry.parkedBodies.length = 0;
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = entry.fogDensity;
    scene.fogColor.copyFrom(entry.fogColor);
    entry.parked = false;
  };

  setBootSplashProgress(72, 'LOADING ARENA');
  // Active V2 Continuous-Loop CQB Maze Arena (restored from cookie or default killbox_maze; hot-swappable & cached in mapWorldCache)
  const preBootMapMeshes = new Set(scene.meshes);
  const preBootMapNodes = new Set(scene.transformNodes);
  let range: TacticalMapWorld = buildMapFast(initialMapId, 0);
  const bootMapOwnedMeshes = scene.meshes.filter((m) => !preBootMapMeshes.has(m));
  const bootMapOwnedNodes = scene.transformNodes.filter((n) => !preBootMapNodes.has(n));
  const bootMapFogDensity = scene.fogDensity;
  const bootMapFogColor = scene.fogColor.clone();
  let navMesh = new TacticalNavMeshManager();

  // Bind acoustic graph onto already-initialized Babylon.js 9 AudioEngineV2
  portalAudio.setGraph(range.acousticGraph);

  // Havok PhysicsCharacterController FPS rig + depth-cleared viewmodel camera
  const fps = new FpsController(scene, canvas, range.spawnFootPos, settings);
  fps.setVaultZones(range.getActiveVaultZones());
  fps.setRappelZones(range.rappelZones);

  range.killhouse.onVaultZonesChanged = () => {
    fps.setVaultZones(range.getActiveVaultZones());
  };

  let operatorSelection: OperatorSelectionState = {
    ...bootDefaultOpSel,
    primaryLoadout: { ...savedGunOpts.primary },
    secondaryLoadout: { ...savedGunOpts.secondary },
    knifeLoadout: { ...savedGunOpts.melee },
  };
  const initialLoadout: WeaponLoadout = {
    camo: 'matte_black',
    reticleColor: 'red',
    ...operatorSelection.primaryLoadout,
  };
  operatorSelection.primaryLoadout = { ...initialLoadout };

  const persistGunOptionsToCookie = (): void => {
    for (const l of [
      operatorSelection.primaryLoadout,
      operatorSelection.secondaryLoadout,
      operatorSelection.knifeLoadout,
    ]) {
      savedPerWeaponOptions[l.weaponId] = {
        optic: l.optic,
        barrel: l.barrel,
        grip: l.grip,
        camo: l.camo ?? 'matte_black',
        reticleColor: l.reticleColor ?? 'red',
      };
    }
    saveGunOptionsCookie({
      primary: operatorSelection.primaryLoadout,
      secondary: operatorSelection.secondaryLoadout,
      melee: operatorSelection.knifeLoadout,
      perWeapon: savedPerWeaponOptions,
    });
  };

  const viewmodel = new FirstPersonViewmodel(scene, fps.viewmodelCamera, initialLoadout, assets);
  const gunsmithShowcase = new GunsmithShowcaseRig(scene, assets, initialLoadout);
  const hudAvatarPaperDoll = new HudAvatarPaperDoll(scene, assets, {
    initialTeam: OPERATORS[operatorSelection.operatorId].team,
    initialWeaponId: initialLoadout.weaponId,
    onMeshesChanged: () => fg?.refreshAvatarHudList(),
  });
  // Pre-build secondary & melee viewmodels and corner-avatar weapons into LRU pools at boot so even the 1st [2]/[3] swap is < 0.2 ms!
  viewmodel.prewarmLoadout(operatorSelection.secondaryLoadout);
  viewmodel.prewarmLoadout(operatorSelection.knifeLoadout);
  hudAvatarPaperDoll.prewarmWeapon(operatorSelection.secondaryLoadout.weaponId);
  hudAvatarPaperDoll.prewarmWeapon(operatorSelection.knifeLoadout.weaponId);
  const gunshotRadarBlips: GunshotRadarBlip[] = [];
  const pushGunshotRadarBlip = (x: number, z: number, hostile: boolean): void => {
    gunshotRadarBlips.push({ x, z, ageSec: 0, maxAgeSec: 2.6, hostile });
    if (gunshotRadarBlips.length > 16) gunshotRadarBlips.shift();
  };
  const casings = new ShellCasingSystem(scene, (isShotgun) => audio.playShellClink(isShotgun));
  const weapon = new WeaponController(
    scene,
    fps,
    viewmodel,
    casings,
    audio,
    initialLoadout,
    range.hitHandler,
  );
  weapon.setPreferences(settings.toggleAds, settings.screenShakeStrength);

  // Respect map lighting metadata cleanly on initial boot (zero flat ambient wash over colored maze wings!)
  scene.clearColor = range.skyColor.clone();
  const lightingRig = createTacticalLightingRig(scene, range.lightSpecs, {
    sunDirection: range.sunDirection,
    sunColor: range.sunColor,
    sunIntensity: range.sunIntensity,
    hemiIntensity: range.hemiIntensity,
  });
  for (const caster of range.shadowCasters) {
    lightingRig.addShadowCaster(caster);
  }
  const preBootLightsMeshes = new Set(scene.meshes);
  const preBootLightsNodes = new Set(scene.transformNodes);
  range.killhouse.bindShootableLights(lightingRig);
  for (let i = 0; i < scene.meshes.length; i++) {
    const m = scene.meshes[i];
    if (!preBootLightsMeshes.has(m)) bootMapOwnedMeshes.push(m);
  }
  for (let i = 0; i < scene.transformNodes.length; i++) {
    const n = scene.transformNodes[i];
    if (!preBootLightsNodes.has(n)) bootMapOwnedNodes.push(n);
  }
  mapWorldCache.set('killbox_maze', {
    world: range,
    navMesh,
    fogDensity: bootMapFogDensity,
    fogColor: bootMapFogColor,
    ownedMeshes: bootMapOwnedMeshes,
    ownedNodes: bootMapOwnedNodes,
    savedMeshEnabled: new Map(),
    savedNodeEnabled: new Map(),
    parkedBodies: [],
    parked: false,
    dirtyForReset: false,
  });
  lightingRig.enforceClusteredMaterialCompatibility();

  // Late-bound references for clean cross-system callbacks
  let gadgets!: TacticalGadgetSystem;
  let intel!: TacticalIntelSystem;
  let roundManager!: TacticalRoundManager;
  let botManager!: TacticalBotManager;
  let netSync!: P2pNetSync;
  let fg!: Awaited<ReturnType<typeof createTacticalFrameGraph>>;
  let hud!: RangeHud;
  let visualListsDirty = false;
  let navMeshSyncPending = false;
  const empLightTimers = new Map<string, number>();
  let cookingSecondaryFrag = false;
  let lastExplosiveWeaponName = 'EXPLOSIVE';
  const combinedBlastTargets: BlastableTarget[] = [...range.blastTargets];
  const refreshCombinedBlastTargets = (): void => {
    combinedBlastTargets.length = 0;
    const inMatch = Boolean(roundManager && roundManager.getMode() !== 'sandbox');
    if (!inMatch) {
      combinedBlastTargets.push(...range.blastTargets);
    }
    if (botManager) {
      combinedBlastTargets.push(...botManager.getBlastTargets());
    }
  };
  const triggerDamageFeedback = (fromPos: Vector3): void => {
    const st = fps.getState();
    const dx = fromPos.x - st.footPosition.x;
    const dz = fromPos.z - st.footPosition.z;
    const worldAngleToSource = Math.atan2(-dx, -dz);
    const relAngle = st.yawRad - worldAngleToSource;
    hud?.flashIncomingDamage(relAngle);
    weapon.addTrauma(0.32);
  };

  // Tactical Explosives & Breaching Manager with Bandit Tricking & CIPHER Jammer counterplay hooks
  const explosives = new ExplosivesSystem(
    scene,
    range.killhouse.debris,
    {
      softWalls: range.killhouse.softWalls,
      concreteVolumes: range.killhouse.concreteVolumes,
      verticalFloors: range.killhouse.verticalFloors,
      ceilingHatches: range.killhouse.ceilingHatches,
      barricades: range.killhouse.barricades,
      glassPanes: range.killhouse.glassPanes,
      clutterProps: range.killhouse.clutterProps,
      shootableLights: range.killhouse.shootableLights,
      ragdolls: range.ragdolls,
      blastTargets: combinedBlastTargets,
    },
    {
      onExplosionAudio: (intensity, origin) => {
        audio.playExplosion(intensity);
        portalAudio.emitTacticalCue('breach', origin, 48);
        botManager?.notifySoundEvent(OPERATORS[operatorSelection.operatorId].team, origin, 'breach');
      },
      onCameraShake: (trauma) => weapon.addTrauma(trauma),
      onClearDecals: (origin, radius) => weapon.clearBulletImpactsInSphere(origin, radius),
      onRadialBlast: (origin, radius, piercesReinforcement, affected) => {
        gadgets?.destroyGadgetsInRadius(origin, radius);
        intel?.destroyDroneIfInRadius(origin, radius);
        const destroyedCctvIds: string[] = [];
        for (const cctv of range.killhouse.cctvProps) {
          if (cctv.isIntact() && Vector3.Distance(origin, cctv.root.position) <= radius) {
            if (cctv.destroy(origin)) {
              intel?.markCameraDestroyed(cctv.id);
              destroyedCctvIds.push(cctv.id);
            }
          }
        }
        // Replicate ONLY exact locally affected destructibles across P2P peers with exact breachRadius & piercesReinforcement!
        if (netSync?.session.isConnected()) {
          for (const id of affected.softWallIds) {
            netSync.broadcastDestruction('soft_wall_breach', id, {
              pos: origin,
              radiusM: affected.breachRadius,
              piercesReinforcement,
            });
          }
          for (const id of affected.verticalFloorIds) {
            netSync.broadcastDestruction('vertical_floor', id, {
              pos: origin,
              radiusM: affected.breachRadius * 0.95,
              dir: Vector3.Up(),
            });
          }
          for (const id of affected.barricadeIds) {
            netSync.broadcastDestruction('barricade_destroy', id, {
              pos: origin,
              radiusM: affected.breachRadius,
            });
          }
          for (const id of affected.hatchIds) {
            netSync.broadcastDestruction('hatch_destroy', id, {
              pos: origin,
              radiusM: affected.breachRadius,
              piercesReinforcement,
            });
          }
          for (const id of affected.glassIds) {
            netSync.broadcastDestruction('glass_shatter', id, { pos: origin });
          }
          for (const id of affected.lightIds) {
            netSync.broadcastDestruction('shootable_light', id, { pos: origin });
          }
          for (const id of destroyedCctvIds) {
            netSync.broadcastDestruction('cctv_destroy', id, { pos: origin });
          }
          // Host-authoritative radial explosive splash across enemy human P2P peers & AI bots!
          netSync.broadcastRadialBlastDamage({
            origin,
            radiusM: radius,
            maxDamage: piercesReinforcement ? 140 : 125,
            weaponName: lastExplosiveWeaponName || 'EXPLOSIVE',
          });
        }
      },
      onFragOvercooked: () => {
        lastExplosiveWeaponName = 'FRAG GRENADE';
        if (cookingSecondaryFrag) {
          cookingSecondaryFrag = false;
          gadgets?.consumeSecondaryCharge();
        }
        const myOp = OPERATORS[operatorSelection.operatorId];
        roundManager?.applyDamageToLocalPlayer(125, {
          killerCallsign: myOp.callsign,
          killerTeam: myOp.team,
          weaponName: 'FRAG GRENADE',
        });
        syncInputLock();
      },
      onCheckChargeBlocked: (pos, wallId) => {
        if (wallId && gadgets?.isWallElectrified(wallId)) {
          return {
            blocked: true,
            electrified: true,
            reason: 'VOLT SHOCK BATTERY — WALL ELECTRIFIED!',
          };
        }
        if (gadgets?.isPositionJammed(pos)) {
          return {
            blocked: true,
            electrified: false,
            reason: 'CIPHER RF JAMMER — DETONATION BLOCKED!',
          };
        }
        return { blocked: false };
      },
    },
  );

  // Milestone 4 — All 12 Operator Signature Gadgets + 9 Secondary Gadgets
  gadgets = new TacticalGadgetSystem(
    scene,
    fps.viewmodelCamera,
    range.killhouse.debris,
    {
      softWalls: range.killhouse.softWalls,
      concreteVolumes: range.killhouse.concreteVolumes,
      verticalFloors: range.killhouse.verticalFloors,
      ceilingHatches: range.killhouse.ceilingHatches,
      barricades: range.killhouse.barricades,
      glassPanes: range.killhouse.glassPanes,
      clutterProps: range.killhouse.clutterProps,
      shootableLights: range.killhouse.shootableLights,
      ragdolls: range.ragdolls,
      blastTargets: combinedBlastTargets,
    },
    explosives,
    portalAudio,
    {
      onArgusCamDeployed: (cam) => intel?.addArgusCamera(cam.id, cam.position, cam.normal),
      onArgusCamDisabled: (camId, sec) => intel?.disableCameraById(camId, sec),
      onArgusCamDestroyed: (camId) => intel?.markCameraDestroyed(camId),
      onEmpPulse: (origin, radiusM, durationSec) => {
        intel?.disableCamerasInRadius(origin, radiusM, durationSec);
        for (const l of range.killhouse.shootableLights) {
          if (l.isIntact() && Vector3.Distance(origin, l.root.position) <= radiusM) {
            lightingRig.interiorLights.get(l.lightId)?.setEnabled(false);
            empLightTimers.set(l.lightId, durationSec);
          }
        }
      },
      onPlayerHeal: (amount, maxOverheal) => roundManager?.healLocalPlayer(amount, maxOverheal),
      onPlayerDamage: (amount, pos, label) => {
        const myTeam = OPERATORS[operatorSelection.operatorId].team;
        const oppTeam: TeamSide = myTeam === 'attacker' ? 'defender' : 'attacker';
        const upper = (label ?? '').toUpperCase();
        const trapKiller = upper.includes('CLAYMORE')
          ? 'STATIC'
          : upper.includes('ELECTRIFIED')
            ? 'VOLT'
            : oppTeam === 'attacker'
              ? 'STATIC'
              : 'TRIPWIRE';
        roundManager?.applyDamageToLocalPlayer(amount, {
          killerCallsign: trapKiller,
          killerTeam: oppTeam,
          weaponName: label || 'TACTICAL TRAP',
        });
        triggerDamageFeedback(pos);
        syncInputLock();
      },
      onBotGadgetDamage: (slotId, amount, pos, label) => {
        botManager?.applyGadgetDamageToBot(slotId, amount, pos, label);
      },
      onBotStunned: (origin, radiusM, durationSec, attackerTeam, coneDir) =>
        botManager?.applyFlashOrConcussionToBots(origin, radiusM, durationSec, attackerTeam, coneDir) ?? 0,
      onBotBarbedWire: (slotId, electrified, wirePos) => {
        botManager?.applyBarbedWireToBot(slotId, electrified, wirePos);
      },
      onCameraShake: (trauma) => weapon.addTrauma(trauma),
      onVisualChanged: () => {
        visualListsDirty = true;
      },
      getEnemyTargets: () => {
        const myTeam = OPERATORS[operatorSelection.operatorId].team;
        const modeNow = roundManager?.getMode() ?? 'sandbox';
        const inMatch = modeNow !== 'sandbox';
        const ffaStyle = modeNow === 'ffa' || modeNow === 'gun_game';
        if (inMatch) {
          const out: Array<{ id: string; team: TeamSide; position: Vector3; alive: boolean }> = [];
          if (botManager) {
            for (const b of botManager.getAllBots()) {
              if (ffaStyle || b.team !== myTeam) {
                out.push({ id: b.slotId, team: b.team, position: b.torsoWorldPos, alive: b.alive });
              }
            }
          }
          if (netSync) {
            for (const p of netSync.getRemotePeerBotTargets()) {
              if (ffaStyle || p.team !== myTeam) {
                out.push({ id: p.id, team: p.team, position: p.eyePos, alive: p.alive });
              }
            }
          }
          return out;
        }
        return range.dummies
          .filter((d) => (d.operatorRig?.team ?? 'defender') !== myTeam)
          .map((d) => ({
            id: d.id,
            team: d.operatorRig?.team ?? 'defender',
            position: d.torsoWorldCenter,
            alive: d.alive,
          }));
      },
    },
  );

  // Milestone 4 — Recon Drone, Map CCTV & Argus Micro-Cam Network + 3D Tactical Pings
  const MATCH_ATTACKER_CALLSIGNS = ['VULCAN', 'HAMMER', 'STATIC', 'FLASHPOINT', 'PULSEWAVE'];
  const MATCH_DEFENDER_CALLSIGNS = ['VOLT', 'CIPHER', 'TRIPWIRE', 'ARGUS', 'WRAITH'];
  // Single canonical identity table per target dummy so Drone Scan, CCTV Scan, Killfeed & Killcam ALWAYS agree!
  const dummyIdentityById = new Map<string, { callsign: string; team: TeamSide }>();
  const rebuildDummyIdentities = (): void => {
    dummyIdentityById.clear();
    let atkIdx = 0;
    let defIdx = 0;
    for (const d of range.dummies) {
      const team: TeamSide = d.operatorRig?.team ?? 'defender';
      const callsign =
        team === 'attacker'
          ? MATCH_ATTACKER_CALLSIGNS[atkIdx++ % MATCH_ATTACKER_CALLSIGNS.length]
          : MATCH_DEFENDER_CALLSIGNS[defIdx++ % MATCH_DEFENDER_CALLSIGNS.length];
      dummyIdentityById.set(d.id, { callsign, team });
    }
  };
  rebuildDummyIdentities();
  intel = new TacticalIntelSystem(scene, portalAudio, {
    isPositionJammed: (pos) => gadgets.isPositionJammed(pos),
    getScanTargets: () => {
      const inMatch = roundManager && roundManager.getMode() !== 'sandbox';
      if (inMatch) {
        const out: Array<{ id: string; callsign: string; team: TeamSide; position: Vector3; alive: boolean }> = [];
        if (botManager) {
          for (const b of botManager.getAllBots()) {
            out.push({
              id: b.slotId,
              callsign: b.callsign,
              team: b.team,
              position: b.footPos,
              alive: b.alive,
            });
          }
        }
        if (netSync) {
          for (const p of netSync.getRemotePeerBotTargets()) {
            out.push({
              id: p.id,
              callsign: p.callsign,
              team: p.team,
              position: p.footPos,
              alive: p.alive,
            });
          }
        }
        return out;
      }
      return range.dummies.map((d) => {
        const ident = dummyIdentityById.get(d.id);
        const team: TeamSide = ident?.team ?? (d.operatorRig?.team ?? 'defender');
        const callsign = inMatch ? (ident?.callsign ?? d.id.toUpperCase()) : d.id.toUpperCase();
        return {
          id: d.id,
          callsign,
          team,
          position: d.root.position,
          alive: d.alive,
        };
      });
    },
    onDroneDestroyed: () => {
      if (intel.getMode() === 'drone') {
        const prepLocked =
          roundManager?.getPhase() === 'prep_phase' &&
          OPERATORS[operatorSelection.operatorId].team === 'attacker';
        if (!prepLocked) {
          applyCameraFeedMode('fps');
        }
      }
    },
  });
  intel.setBombSites(range.killhouse.bombSites);
  intel.registerMapCameras(range.mapCameras);
  intel.deployDroneAt(new Vector3(3.4, 0.14, -19.15), -Math.PI * 0.5);

  // Milestone 4 — 15 Hz Ring-Buffered Killcam System
  const killcam = new KillcamSystem();

  // Final Kill Slow-Motion Bullet-Cam Cutscene (Sketchfab HD copper spitzer `props/bullet_hd.glb`)
  const finalBulletCutscene = new FinalBulletCutsceneController(scene, assets);
  let lastLethalShot: FinalKillShotRecord | null = null;
  let finalCutsceneOpenVictoryOnComplete = false;

  const getLocalMuzzleWorldPos = (): [number, number, number] => {
    const aim = fps.getAimRay();
    try {
      viewmodel.muzzleSocket.computeWorldMatrix(true);
      const mp = viewmodel.muzzleSocket.getAbsolutePosition();
      if (
        Number.isFinite(mp.x) &&
        Number.isFinite(mp.y) &&
        Number.isFinite(mp.z) &&
        Vector3.Distance(mp, aim.origin) < 1.85
      ) {
        return [mp.x, mp.y, mp.z];
      }
    } catch {
      // Safe fallback below
    }
    return [
      aim.origin.x + aim.direction.x * 0.62,
      aim.origin.y + aim.direction.y * 0.62 - 0.04,
      aim.origin.z + aim.direction.z * 0.62,
    ];
  };

  const synthesizeFallbackFinalShot = (isVictory: boolean): FinalKillShotRecord => {
    const aim = fps.getAimRay();
    const muzzle = getLocalMuzzleWorldPos();
    const startVec = new Vector3(muzzle[0], muzzle[1], muzzle[2]);
    let dir = aim.direction.clone();
    if (dir.lengthSquared() < 1e-4) dir.set(0, 0, -1);
    else dir.normalize();

    // Pick a clean unobstructed sightline along the active arena so the slow-mo bullet flies dramatically
    const probeRay = new Ray(startVec, dir, 22);
    const wallHit = scene.pickWithRay(
      probeRay,
      (m) => m.isEnabled() && m.isVisible && m.metadata?.isWorldCollider === true,
    );
    let dist = wallHit?.hit && wallHit.distance > 4.5 ? Math.min(18, wallHit.distance - 0.45) : 14.0;
    if (wallHit?.hit && wallHit.distance <= 4.5) {
      // Rotate horizontally to find a clear corridor sightline when facing close into a wall
      for (const deg of [45, -45, 90, -90, 135, -135, 180]) {
        const rad = (deg * Math.PI) / 180;
        const c = Math.cos(rad);
        const s = Math.sin(rad);
        const altDir = new Vector3(dir.x * c - dir.z * s, 0, dir.x * s + dir.z * c).normalize();
        const altHit = scene.pickWithRay(
          new Ray(startVec, altDir, 22),
          (m) => m.isEnabled() && m.isVisible && m.metadata?.isWorldCollider === true,
        );
        const altClear = altHit?.hit ? altHit.distance - 0.45 : 16.0;
        if (altClear > dist) {
          dist = Math.min(18, Math.max(5.5, altClear));
          dir = altDir;
          if (dist >= 12) break;
        }
      }
    }

    const endVec = startVec.add(dir.scale(dist));
    const curWep = weapon.getHudSnapshot();
    const myTeam = OPERATORS[operatorSelection.operatorId].team;
    const enemyTeam: TeamSide = myTeam === 'attacker' ? 'defender' : 'attacker';
    return {
      muzzlePos: isVictory ? [startVec.x, startVec.y, startVec.z] : [endVec.x, endVec.y, endVec.z],
      hitPos: isVictory ? [endVec.x, endVec.y, endVec.z] : [startVec.x, startVec.y, startVec.z],
      shooterCallsign: isVictory ? 'YOU' : 'HOSTILE',
      shooterTeam: isVictory ? myTeam : enemyTeam,
      victimCallsign: isVictory ? 'HOSTILE' : 'YOU',
      victimTeam: isVictory ? enemyTeam : myTeam,
      weaponId: curWep.weaponId,
      weaponName: curWep.weaponName,
      headshot: true,
      wallbang: false,
      isMelee: false,
      distanceM: dist,
      timestampMs: performance.now(),
    };
  };

  const computeFinalMatchOutcome = (snap: MatchHudSnapshot): { isVictory: boolean; outcomeLabel: string } => {
    if (snap.mode === 'endless') {
      return { isVictory: false, outcomeLabel: 'RUN ENDED' };
    }
    if (snap.mode === 'ffa' || snap.mode === 'gun_game') {
      const won = snap.matchWinner === 'attacker' || snap.winnerLabel === 'YOU';
      return { isVictory: won, outcomeLabel: won ? 'VICTORY' : 'DEFEAT' };
    }
    const won = snap.matchWinner === snap.localPlayerTeam;
    return { isVictory: won, outcomeLabel: won ? 'VICTORY' : 'DEFEAT' };
  };

  const cancelFinalBulletCutscene = (): void => {
    if (!finalBulletCutscene.isPlaying()) return;
    finalCutsceneOpenVictoryOnComplete = false;
    finalBulletCutscene.stop();
    hud?.setFinalKillcamActive(false);
    if (!hud?.isGunsmithOpen()) {
      fg.setWorldCamera(intel.getMode() === 'fps' ? fps.camera : intel.intelCamera);
      fg.setViewmodelCamera(intel.getMode() === 'fps' || intel.getMode() === 'killcam' ? fps.viewmodelCamera : undefined);
    }
  };

  const startFinalBulletCutscene = (opts?: {
    overrideIsVictory?: boolean;
    overrideShot?: FinalKillShotRecord;
    openVictoryOnComplete?: boolean;
  }): FinalKillcamTelemetry => {
    const snap = roundManager.getSnapshot(fps.getState().footPosition);
    const computed = computeFinalMatchOutcome(snap);
    const isVictory = opts?.overrideIsVictory ?? computed.isVictory;
    const outcomeLabel =
      opts?.overrideIsVictory !== undefined
        ? opts.overrideIsVictory
          ? 'VICTORY'
          : 'DEFEAT'
        : computed.outcomeLabel;

    const freshLastShot =
      lastLethalShot && performance.now() - lastLethalShot.timestampMs <= 8000 ? lastLethalShot : null;
    const shot = opts?.overrideShot ?? freshLastShot ?? synthesizeFallbackFinalShot(isVictory);
    finalCutsceneOpenVictoryOnComplete = opts?.openVictoryOnComplete ?? false;

    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Headless browser safe
      }
    }

    killcam.stopPlayback();
    hud?.setPauseMenuOpen(false);
    hud?.setFinalKillcamActive(true);
    viewmodel.setVisible(false);
    gadgets.setViewmodelVisible(false);
    hudAvatarPaperDoll.setVisible(false);
    fg.setWorldCamera(finalBulletCutscene.camera);
    fg.setViewmodelCamera(undefined);
    fg.refreshWorldListOnly();

    audio.playBulletCamLaunch();

    finalBulletCutscene.start(
      { isVictory, outcomeLabel, shot },
      {
        onImpact: () => {
          audio.playBulletCamImpact();
        },
        onComplete: () => {
          const shouldShowVictory = finalCutsceneOpenVictoryOnComplete;
          finalCutsceneOpenVictoryOnComplete = false;
          hud?.setFinalKillcamActive(false);
          if (!hud?.isGunsmithOpen()) {
            fg.setWorldCamera(intel.getMode() === 'fps' ? fps.camera : intel.intelCamera);
            fg.setViewmodelCamera(
              intel.getMode() === 'fps' || intel.getMode() === 'killcam' ? fps.viewmodelCamera : undefined,
            );
          }
          if (shouldShowVictory && roundManager.getPhase() === 'match_victory') {
            botManager?.clearAllBots();
            refreshCombinedBlastTargets();
            if (!hud?.isMainMenuOpen() && !hud?.isGunsmithOpen()) {
              hud?.showVictoryOverlayNow(
                roundManager.getSnapshot(fps.getState().footPosition),
                matchStats.getSnapshot(),
              );
              staticModalSettleFrames = 1;
              wakeMenuRenderNow(true);
            }
          }
          syncInputLock();
        },
      },
    );

    syncInputLock();
    return finalBulletCutscene.getTelemetry();
  };

  lightingRig.enforceClusteredMaterialCompatibility();

  let activeBootPrewarmGsMeshes: AbstractMesh[] = [];
  let bootPrewarmAllViewmodels = false;
  // Multi-pass Babylon.js 9 FrameGraph: Sun PCF Shadows -> World -> Depth-Cleared Viewmodel -> 3D Corner Avatar HUD
  fg = await createTacticalFrameGraph({
    scene,
    worldCamera: fps.camera,
    viewmodelCamera: fps.viewmodelCamera,
    avatarHudCamera: hudAvatarPaperDoll.camera,
    shadowLight: lightingRig.sunLight,
    // Always supply real world shadow casters even while Gunsmith/menus have shadowTask.disabled = true:
    // Babylon 9's FrameGraphShadowGeneratorTask.record() copies objectList.meshes into shadowMap.renderList
    // on every resize buildAsync(), and MaterialHelper.PrepareDefinesForLight drops #define SHADOW0 whenever
    // shadowMap.renderList.length === 0, which would force 8 un-warmed no-shadow world shader re-links on exit!
    getShadowCasters: () => lightingRig.shadowCasters,
    getWorldMeshes: () =>
      gunsmithShowcase.isActive()
        ? activeBootPrewarmGsMeshes.length > 0
          ? [...gunsmithShowcase.getStageAndPreviewMeshes(), ...activeBootPrewarmGsMeshes]
          : gunsmithShowcase.getStageAndPreviewMeshes()
        : scene.meshes.filter(
            (m) =>
              !parkedMapMeshes.has(m) &&
              (m.layerMask & GUNSMITH_LAYER_MASK) === 0 &&
              m.metadata?.isViewmodel !== true &&
              m.metadata?.isAvatarHud !== true &&
              m.metadata?.isShadowOnlyProxy !== true,
          ),
    getViewmodelMeshes: () =>
      bootPrewarmAllViewmodels
        ? [...viewmodel.getAllCachedMeshes(), ...gadgets.getViewmodelMeshes()]
        : gadgets.isShieldExtended()
          ? gadgets.getViewmodelMeshes()
          : [...viewmodel.getMeshes(), ...gadgets.getViewmodelMeshes()],
    getAvatarHudMeshes: () => hudAvatarPaperDoll.getMeshes(),
    clearColor: skyColor,
  });
  fg.setQualityTier(settings.graphicsPreset);
  applyWorldMistForMap(range.mapId);

  const isModalMatchPhase = (): boolean => {
    const p = roundManager?.getPhase();
    return p === 'operator_select' || p === 'side_swap' || p === 'match_victory';
  };

  let lastMenuOverlayOpen: boolean | null = null;

  const syncInputLock = (): void => {
    const menuOpen = Boolean(hud?.isMainMenuOpen());
    const gunsmithOpen = Boolean(hud?.isGunsmithOpen());
    const finalCamOpen = finalBulletCutscene.isPlaying();
    const modalBlocked = Boolean(hud?.isAnyModalOpen()) || isModalMatchPhase() || finalCamOpen;
    const deadInMatch =
      roundManager !== undefined &&
      roundManager.getMode() !== 'sandbox' &&
      !roundManager.isLocalPlayerAlive();
    const inKillcamNow = killcam.isPlaying() || intel.getMode() === 'killcam';
    const fpsActive = intel.getMode() === 'fps' && !modalBlocked && !deadInMatch;
    fps.setInputEnabled(fpsActive);
    weapon.setInputEnabled(fpsActive);
    fps.setDownedCamera(deadInMatch && !inKillcamNow && !finalCamOpen);
    const showVm = !menuOpen && !gunsmithOpen && !finalCamOpen && (inKillcamNow || !deadInMatch);
    viewmodel.setVisible(showVm);
    gadgets.setViewmodelVisible(!menuOpen && !gunsmithOpen && !finalCamOpen && !deadInMatch && !inKillcamNow);
    hudAvatarPaperDoll.setVisible(!menuOpen && !gunsmithOpen && !finalCamOpen && !modalBlocked && !deadInMatch && !inKillcamNow);
    const hideRangeOverlays = modalBlocked || (roundManager !== undefined && roundManager.getMode() !== 'sandbox');
    if (hideRangeOverlays !== lastMenuOverlayOpen) {
      lastMenuOverlayOpen = hideRangeOverlays;
      if (hideRangeOverlays) {
        range.setRangeDebugOverlaysVisible(false);
      } else if (range.mapId === 'firing_range') {
        range.setRangeDebugOverlaysVisible(true);
      }
    }
    if (modalBlocked && document.pointerLockElement) {
      document.exitPointerLock();
    }
    if (!modalBlocked) {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== canvas && active !== document.body) {
        active.blur();
      }
      if (document.activeElement !== canvas) {
        canvas.focus({ preventScroll: true });
      }
    }
  };

  const applyCameraFeedMode = (nextMode: CameraFeedMode): boolean => {
    // Siege Prep Phase rule: Attackers remain on Recon Drone until Action Phase begins!
    if (
      nextMode === 'fps' &&
      roundManager?.getPhase() === 'prep_phase' &&
      OPERATORS[operatorSelection.operatorId].team === 'attacker'
    ) {
      return false;
    }
    const ok = intel.setMode(nextMode);
    if (!ok) return false;
    if (finalBulletCutscene.isPlaying()) {
      fg.setWorldCamera(finalBulletCutscene.camera);
      fg.setViewmodelCamera(undefined);
    } else if (hud?.isGunsmithOpen()) {
      fg.setWorldCamera(gunsmithShowcase.camera);
      fg.setViewmodelCamera(undefined);
    } else if (nextMode === 'fps') {
      fg.setWorldCamera(fps.camera);
      fg.setViewmodelCamera(fps.viewmodelCamera);
    } else if (nextMode === 'killcam') {
      // Keep depth-cleared 1P viewmodel camera active during Killcam so killer's real weapon & ADS sight picture render!
      fg.setWorldCamera(intel.intelCamera);
      fg.setViewmodelCamera(fps.viewmodelCamera);
    } else {
      fg.setWorldCamera(intel.intelCamera);
      fg.setViewmodelCamera(undefined);
    }
    syncInputLock();
    return true;
  };

  // Per-slot ammo persistence across [1]/[2] swaps (eliminates infinite ammo & instant reload/recoil exploits)
  const slotAmmo: Record<
    'primary' | 'secondary',
    { weaponId: WeaponId; ammoInMag: number; reserveAmmo: number } | null
  > = { primary: null, secondary: null };

  const clearSlotAmmo = (): void => {
    slotAmmo.primary = null;
    slotAmmo.secondary = null;
  };

  let mapLoadSeq = 0;
  let mapTransitionInFlight = false;
  let pendingMapId: MapId | null = null;
  let activeMapLoadPromise: Promise<{
    mapId: MapId;
    mapName: string;
    navMeshReady: boolean;
    calloutCount: number;
    cctvCount: number;
  }> | null = null;
  let backgroundAssetPromise: Promise<void> | null = null;
  let firingRangeNavMeshPromise: Promise<boolean> | null = null;
  let lastMenuRenderMs = 0;
  let staticModalSettleFrames = 0;
  let lastUserInteractionMs = performance.now();
  let hasRenderedOnce = false;
  let lastRenderedWasGunsmith = false;
  const wakeMenuRenderNow = (needsRedraw = true): void => {
    lastUserInteractionMs = performance.now();
    if (needsRedraw) {
      lastMenuRenderMs = 0;
    } else if (hasRenderedOnce && !lastRenderedWasGunsmith) {
      // Static overlay over an already-painted world/lobby frame: let DOM paint on frame 1 with 0 wasted 3D draws!
      lastMenuRenderMs = lastUserInteractionMs;
    }
  };

  const applyLobbyHeroCamera = (mapId: MapId, driftSec: number): void => {
    const swayX = Math.sin(driftSec * 0.24) * 0.55;
    const swayY = Math.cos(driftSec * 0.19) * 0.10;
    const swayZ = Math.cos(driftSec * 0.17);
    const q = fps.camera.rotationQuaternion;
    const vista = LOBBY_HERO_VISTAS[mapId];
    if (vista) {
      const camX = vista.pos[0] + swayX * vista.sway[0];
      const camY = vista.pos[1] + swayY * vista.sway[1];
      const camZ = vista.pos[2] + swayZ * vista.sway[2];
      fps.camera.position.set(camX, camY, camZ);
      const dx = vista.target[0] - camX;
      const dy = vista.target[1] - camY;
      const dz = vista.target[2] - camZ;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      if (q) {
        Quaternion.RotationYawPitchRollToRef(yaw, pitch, 0, q);
      }
    } else if (mapId === 'firing_range') {
      fps.camera.position.set(-3.65 + swayX * 0.3, 1.48 + swayY * 0.4, 2.08);
      const yaw = -0.32 + Math.sin(driftSec * 0.18) * 0.022;
      if (q) {
        Quaternion.RotationYawPitchRollToRef(yaw, -0.025, 0, q);
      }
    } else {
      const sp = range.spawnFootPos;
      fps.camera.position.set(sp.x + swayX * 0.3, sp.y + 1.88 + swayY * 0.4, sp.z);
      const yaw = range.spawnYawRad + Math.sin(driftSec * 0.18) * 0.035;
      if (q) {
        Quaternion.RotationYawPitchRollToRef(yaw, -0.04, 0, q);
      }
    }
  };

  let latestGunsmithPreviewLoadout: WeaponLoadout | null = null;

  const ensureWeaponAssetLoaded = (weaponId: WeaponId): void => {
    const rel = `weapons/${weaponId}.glb`;
    if (assets.hasContainer(rel)) return;
    void assets.loadContainer(rel).then((container) => {
      if (!container) return;
      const activeId = killcamActiveViewmodelWeaponId ?? weapon.getLoadout().weaponId;
      let refreshed = false;
      if (activeId === weaponId) {
        if (killcamActiveViewmodelWeaponId === weaponId) {
          viewmodel.rebuildWeapon(resolveKillcamLoadout(weaponId));
        } else {
          weapon.refreshViewmodelMesh();
        }
        refreshed = true;
      }
      if (gunsmithShowcase.isActive()) {
        const gsTarget = latestGunsmithPreviewLoadout ?? weapon.getLoadout();
        if (gsTarget.weaponId === weaponId) {
          gunsmithShowcase.setLoadout(gsTarget);
          refreshed = true;
        }
      }
      if (hudAvatarPaperDoll.refreshWeaponIfFallback(weaponId)) {
        refreshed = true;
      }
      if (refreshed) {
        lightingRig.enforceClusteredMaterialCompatibility();
        fg.refreshObjectLists();
        wakeMenuRenderNow();
      }
    });
  };

  const ensureOpticAssetLoaded = (opticId: OpticId): void => {
    const rel = OPTICS[opticId]?.glbRel;
    if (!rel || assets.hasContainer(rel)) return;
    void assets.loadContainer(rel).then((container) => {
      if (!container) return;
      let refreshed = false;
      if (weapon.getLoadout().optic === opticId) {
        weapon.refreshViewmodelMesh();
        refreshed = true;
      }
      if (gunsmithShowcase.isActive()) {
        const gsTarget = latestGunsmithPreviewLoadout ?? weapon.getLoadout();
        if (gsTarget.optic === opticId) {
          gunsmithShowcase.setLoadout(gsTarget);
          refreshed = true;
        }
      }
      if (refreshed) {
        lightingRig.enforceClusteredMaterialCompatibility();
        fg.refreshObjectLists();
        wakeMenuRenderNow();
      }
    });
  };

  const ensureLoadoutAssetsLoaded = (loadout: WeaponLoadout): void => {
    const wepRel = `weapons/${loadout.weaponId}.glb`;
    const optRel = OPTICS[loadout.optic]?.glbRel;
    const hasWep = assets.hasContainer(wepRel);
    const hasOpt = !optRel || assets.hasContainer(optRel);
    if (hasWep && hasOpt) return;
    if (!hasWep) ensureWeaponAssetLoaded(loadout.weaponId);
    if (!hasOpt) ensureOpticAssetLoaded(loadout.optic);
  };

  const buildGunGameLoadoutForTier = (tier: number): WeaponLoadout => {
    const weaponId = getGunGameWeaponForTier(tier, operatorSelection.knifeLoadout.weaponId);
    const spec = WEAPONS[weaponId];
    if (isMeleeWeapon(weaponId)) {
      return {
        weaponId,
        ...spec.defaultAttachments,
        camo: operatorSelection.knifeLoadout.camo ?? operatorSelection.primaryLoadout.camo ?? 'matte_black',
        reticleColor: operatorSelection.primaryLoadout.reticleColor ?? 'red',
      };
    }
    const pref =
      operatorSelection.primaryLoadout.weaponId === weaponId
        ? operatorSelection.primaryLoadout
        : operatorSelection.secondaryLoadout.weaponId === weaponId
          ? operatorSelection.secondaryLoadout
          : operatorSelection.primaryLoadout;
    return {
      weaponId,
      optic: spec.allowedOptics.includes(pref.optic) ? pref.optic : spec.defaultAttachments.optic,
      barrel: spec.allowedBarrels.includes(pref.barrel) ? pref.barrel : spec.defaultAttachments.barrel,
      grip: spec.allowedGrips.includes(pref.grip) ? pref.grip : spec.defaultAttachments.grip,
      camo: pref.camo ?? operatorSelection.primaryLoadout.camo ?? 'matte_black',
      reticleColor: pref.reticleColor ?? operatorSelection.primaryLoadout.reticleColor ?? 'red',
    };
  };

  const equipLocalGunGameTierWeapon = (
    tier: number,
    playSwapAnim = true,
    preservedAmmo?: { ammoInMag: number; reserveAmmo: number },
  ): WeaponLoadout => {
    const loadout = buildGunGameLoadoutForTier(tier);
    const isFinalMelee = isMeleeWeapon(loadout.weaponId);
    operatorSelection.activeSlot = isFinalMelee ? 'melee' : 'primary';
    gadgets.setShieldStowed(true);
    weapon.setFireBlocked(false);
    weapon.equipLoadout(loadout, preservedAmmo, playSwapAnim);
    ensureLoadoutAssetsLoaded(loadout);
    const nextTierId =
      tier + 1 < GUN_GAME_LADDER.length
        ? getGunGameWeaponForTier(tier + 1, operatorSelection.knifeLoadout.weaponId)
        : null;
    if (nextTierId) {
      ensureWeaponAssetLoaded(nextTierId);
      if (assets.hasContainer(`weapons/${nextTierId}.glb`)) {
        viewmodel.prewarmLoadout(buildGunGameLoadoutForTier(tier + 1));
        hudAvatarPaperDoll.prewarmWeapon(nextTierId);
      }
    }
    fg.refreshViewmodelList();
    return loadout;
  };

  const switchWeaponSlot = (targetSlot: 'primary' | 'secondary' | 'melee'): void => {
    // Gun Game weapon lock: [1]/[2] never override the active tier weapon; [3]/[V] melee still works for humiliation demotions!
    if (roundManager?.getMode() === 'gun_game' && roundManager.getPhase() === 'action_phase') {
      if (targetSlot === 'secondary') return;
      const tier = roundManager.getSnapshot().localGunGameTier;
      const isFinalMelee = tier >= GUN_GAME_LADDER.length - 1;
      if (isFinalMelee) {
        if (operatorSelection.activeSlot !== 'melee') {
          equipLocalGunGameTierWeapon(tier, true);
        }
        return;
      }
      if (operatorSelection.activeSlot === targetSlot) return;
      if (targetSlot === 'melee') {
        slotAmmo.primary = weapon.getAmmoState();
        operatorSelection.activeSlot = 'melee';
        gadgets.setShieldStowed(true);
        weapon.setFireBlocked(false);
        weapon.equipLoadout(operatorSelection.knifeLoadout, undefined, true);
        ensureWeaponAssetLoaded(operatorSelection.knifeLoadout.weaponId);
        fg.refreshViewmodelList();
        return;
      }
      const tierLoadout = buildGunGameLoadoutForTier(tier);
      const saved = slotAmmo.primary;
      const preserved =
        saved && saved.weaponId === tierLoadout.weaponId
          ? { ammoInMag: saved.ammoInMag, reserveAmmo: saved.reserveAmmo }
          : undefined;
      equipLocalGunGameTierWeapon(tier, true, preserved);
      return;
    }

    // Re-pressing the already-active slot is a strict no-op (prevents reload-cancel / ammo-refill / recoil-reset exploits!)
    if (operatorSelection.activeSlot === targetSlot) return;
    if (operatorSelection.activeSlot === 'primary' || operatorSelection.activeSlot === 'secondary') {
      const currentAmmo = weapon.getAmmoState();
      slotAmmo[operatorSelection.activeSlot] = currentAmmo;
      const sharedSidearm =
        operatorSelection.primaryLoadout.weaponId === operatorSelection.secondaryLoadout.weaponId;
      if (sharedSidearm && (targetSlot === 'primary' || targetSlot === 'secondary')) {
        // AEGIS shares a single P226 MK25 between [1] Shield and [2] Stowed Sidearm (no doubled ammo pool!)
        slotAmmo[targetSlot] = currentAmmo;
      }
    }
    operatorSelection.activeSlot = targetSlot;
    gadgets.setShieldStowed(targetSlot !== 'primary');
    weapon.setFireBlocked(targetSlot === 'primary' && gadgets.isShieldExtended());
    const nextLoadout =
      targetSlot === 'primary'
        ? operatorSelection.primaryLoadout
        : targetSlot === 'secondary'
          ? operatorSelection.secondaryLoadout
          : operatorSelection.knifeLoadout;
    const saved = targetSlot === 'melee' ? null : slotAmmo[targetSlot];
    const preserved =
      saved && saved.weaponId === nextLoadout.weaponId
        ? { ammoInMag: saved.ammoInMag, reserveAmmo: saved.reserveAmmo }
        : undefined;
    weapon.equipLoadout(nextLoadout, preserved, true);
    ensureWeaponAssetLoaded(nextLoadout.weaponId);
    hud?.syncLoadout(nextLoadout);
    hud?.syncOperatorSelection(operatorSelection);
    fg.refreshViewmodelList();
  };

  const applyOperatorSelection = (
    operatorId: OperatorId,
    primaryWeaponId?: WeaponId,
    secondaryGadgetId?: SecondaryGadgetId,
    allowTeamSync = false,
  ): OperatorSelectionState => {
    const op = OPERATORS[operatorId];
    if (
      roundManager &&
      roundManager.getMode() !== 'sandbox' &&
      !allowTeamSync &&
      op.team !== roundManager.getLocalTeam()
    ) {
      return { ...operatorSelection };
    }
    const sameOp = operatorSelection.operatorId === operatorId;
    const targetPrimaryId =
      primaryWeaponId && op.primaryOptions.includes(primaryWeaponId)
        ? primaryWeaponId
        : op.primaryOptions[0];
    const samePrimary = sameOp && operatorSelection.primaryLoadout.weaponId === targetPrimaryId;
    const nextSel = createDefaultOperatorSelection(operatorId);
    nextSel.knifeLoadout = { ...operatorSelection.knifeLoadout };
    if (samePrimary) {
      // Preserve player-customized Optic/Barrel/Grip attachments when toggling Secondary Gadget on the same weapon!
      nextSel.primaryLoadout = { ...operatorSelection.primaryLoadout };
    } else {
      nextSel.primaryLoadout = {
        weaponId: targetPrimaryId,
        ...WEAPONS[targetPrimaryId].defaultAttachments,
      };
    }
    if (secondaryGadgetId && op.secondaryGadgetOptions.includes(secondaryGadgetId)) {
      nextSel.secondaryGadget = secondaryGadgetId;
    }
    operatorSelection = nextSel;
    clearSlotAmmo();
    fps.setSpeedRating(op.speed);
    if (roundManager?.getMode() === 'sandbox') {
      explosives.refillGadgetCharges();
    }
    gadgets.configureForOperator(operatorId, nextSel.secondaryGadget);
    weapon.setFireBlocked(gadgets.isShieldExtended());
    roundManager?.setLocalOperator(operatorId, allowTeamSync);
    if (netSync?.session.isConnected()) {
      const targetTeam = roundManager?.getMode() === 'sandbox' ? op.team : roundManager.getLocalTeam();
      const me = netSync.session.getMembers().find((m) => m.peerId === netSync.session.getLocalPeerId());
      const preferredCallsign =
        lanDiscovery?.isUsernameConfirmed() && lanDiscovery.getUsername()
          ? lanDiscovery.getUsername()
          : op.callsign;
      if (me && (me.operatorId !== operatorId || me.callsign !== preferredCallsign || me.team !== targetTeam)) {
        netSync.session.updateLocalMember({
          operatorId,
          callsign: preferredCallsign,
          team: targetTeam,
          slotId: roundManager?.getLocalSlot()?.slotId ?? me.slotId,
        });
      }
    }
    weapon.equipLoadout(nextSel.primaryLoadout);
    ensureWeaponAssetLoaded(nextSel.primaryLoadout.weaponId);
    hud?.syncLoadout(nextSel.primaryLoadout);
    hud?.syncOperatorSelection(nextSel);
    lightingRig.enforceClusteredMaterialCompatibility();
    fg.refreshObjectLists();
    return { ...operatorSelection };
  };

  const reinforceRay = new Ray(Vector3.Zero(), Vector3.Forward(), 2.8);
  const findReinforceTarget = (
    footPos: Vector3,
    eyePos: Vector3,
    aimDir: Vector3,
  ):
    | { kind: 'wall'; id: string; deploy: () => boolean; position: Vector3 }
    | { kind: 'hatch'; id: string; deploy: () => boolean; position: Vector3 }
    | null => {
    if (OPERATORS[operatorSelection.operatorId].team !== 'defender') return null;
    if (gadgets.getHudSnapshot().reinforcementsRemaining <= 0) return null;

    // 1. Direct aim raycast within 2.8m first
    reinforceRay.origin.copyFrom(eyePos);
    reinforceRay.direction.copyFrom(aimDir);
    reinforceRay.length = 2.8;
    const pick = scene.pickWithRay(
      reinforceRay,
      (m) => m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true,
    );
    if (pick?.hit && pick.pickedMesh) {
      const sw = pick.pickedMesh.metadata?.softWall as (typeof range.killhouse.softWalls)[number] | undefined;
      if (sw && !sw.isWallReinforced() && sw.getIntactDrywallRatio() >= 0.35) {
        return { kind: 'wall', id: sw.id, deploy: () => sw.deployReinforcement(), position: sw.root.position };
      }
      const ch = pick.pickedMesh.metadata?.ceilingHatch as (typeof range.killhouse.ceilingHatches)[number] | undefined;
      if (ch && !ch.isDestroyed() && !ch.isReinforced()) {
        return { kind: 'hatch', id: ch.id, deploy: () => ch.deployReinforcement(), position: ch.root.position };
      }
    }

    // 2. Fallback proximity check (within 2.45m horizontal on same floor)
    let bestWall: (typeof range.killhouse.softWalls)[number] | null = null;
    let bestWallDist = 2.45;
    for (const sw of range.killhouse.softWalls) {
      if (sw.isWallReinforced() || sw.getIntactDrywallRatio() < 0.35) continue;
      if (Math.abs(footPos.y - sw.root.position.y) > 1.2) continue;
      const dist = Math.hypot(footPos.x - sw.root.position.x, footPos.z - sw.root.position.z);
      if (dist < bestWallDist) {
        bestWallDist = dist;
        bestWall = sw;
      }
    }
    if (bestWall) {
      const w = bestWall;
      return { kind: 'wall', id: w.id, deploy: () => w.deployReinforcement(), position: w.root.position };
    }

    for (const ch of range.killhouse.ceilingHatches) {
      if (ch.isDestroyed() || ch.isReinforced()) continue;
      if (Math.abs(footPos.y - ch.root.position.y) > 1.2) continue;
      const dist = Math.hypot(footPos.x - ch.root.position.x, footPos.z - ch.root.position.z);
      if (dist < 2.2) {
        return { kind: 'hatch', id: ch.id, deploy: () => ch.deployReinforcement(), position: ch.root.position };
      }
    }
    return null;
  };

  const tryReinforceNearby = (): { ok: boolean; kind?: 'wall' | 'hatch'; id?: string } => {
    const fpsSt = fps.getState();
    const aim = fps.getAimRay();
    const target = findReinforceTarget(fpsSt.footPosition, aim.origin, aim.direction);
    if (!target) return { ok: false };
    if (!target.deploy()) return { ok: false };
    gadgets.consumeReinforcement();
    audio.playMetalRicochet();
    portalAudio.emitTacticalCue('gadget', target.position, 24);
    netSync?.broadcastDestruction(
      target.kind === 'wall' ? 'soft_wall_reinforce' : 'hatch_reinforce',
      target.id,
      { pos: target.position },
    );
    const left = gadgets.getHudSnapshot().reinforcementsRemaining;
    gadgets.showToast(
      target.kind === 'wall'
        ? `WALL REINFORCED (${left} LEFT)`
        : `HATCH REINFORCED (${left} LEFT)`,
    );
    range.killhouse.syncAcousticPortals(range.acousticGraph);
    navMesh.syncDestructibles();
    lightingRig.enforceClusteredMaterialCompatibility();
    fg.refreshObjectLists();
    return { ok: true, kind: target.kind, id: target.id };
  };

  // Killcam viewmodel weapon sync helper (ensures Killcam ALWAYS renders the recorded killer weapon & optic)
  let killcamActiveViewmodelWeaponId: WeaponId | null = null;
  let lastRemoteKillcamKey = '';
  const resolveKillcamLoadout = (weaponId: WeaponId): WeaponLoadout => {
    if (operatorSelection.primaryLoadout.weaponId === weaponId) {
      return operatorSelection.primaryLoadout;
    }
    if (operatorSelection.secondaryLoadout.weaponId === weaponId) {
      return operatorSelection.secondaryLoadout;
    }
    const spec = WEAPONS[weaponId];
    return {
      weaponId,
      optic: spec.defaultAttachments.optic,
      barrel: spec.defaultAttachments.barrel,
      grip: spec.defaultAttachments.grip,
    };
  };
  const syncKillcamViewmodelWeapon = (weaponId: WeaponId): void => {
    const currentEquipped = killcamActiveViewmodelWeaponId ?? weapon.getLoadout().weaponId;
    if (currentEquipped === weaponId) return;
    killcamActiveViewmodelWeaponId = weaponId;
    viewmodel.rebuildWeapon(resolveKillcamLoadout(weaponId));
    ensureWeaponAssetLoaded(weaponId);
    visualListsDirty = true;
  };
  const restoreLiveViewmodelWeapon = (): void => {
    if (killcamActiveViewmodelWeaponId === null) return;
    const liveLoadout = weapon.getLoadout();
    const needsRebuild = killcamActiveViewmodelWeaponId !== liveLoadout.weaponId;
    killcamActiveViewmodelWeaponId = null;
    if (needsRebuild) {
      viewmodel.rebuildWeapon(liveLoadout);
      ensureWeaponAssetLoaded(liveLoadout.weaponId);
      visualListsDirty = true;
    }
  };

  let resetSimClockPending = false;
  const prewarmDefuserScratch: { planted: boolean; plantedPosition: [number, number, number] | null } = {
    planted: false,
    plantedPosition: null,
  };

  const spawnMatchBotsForActiveRound = (): void => {
    const mode = roundManager.getMode();
    const p2pConnected = Boolean(netSync?.session.isConnected());
    const p2pFillBots = p2pConnected ? netSync.session.getLobbyConfig().fillWithBots : true;
    const isP2pClient = p2pConnected && !netSync.session.getIsHost();
    botManager.setAuthorityEnabled(!isP2pClient);

    if (!shouldSpawnBotsForMatch(mode, p2pConnected, p2pFillBots)) {
      botManager?.clearAllBots();
      refreshCombinedBlastTargets();
      return;
    }

    const snap = roundManager.getSnapshot();
    const localSlot = roundManager.getLocalSlot();
    // Reserve exact canonical roster slotIds for all connected human P2P peers (zero duplicate ghost bots!)
    const humanSlotIds = p2pConnected
      ? computeReservedHumanSlotIds(
          localSlot?.slotId,
          netSync.session.getMembers(),
          netSync.session.getLocalPeerId(),
        )
      : new Set<string>(localSlot ? [localSlot.slotId] : []);

    botManager.configureForMatchRound(mode, snap.roster, humanSlotIds);
    botManager.setPhase(snap.phase);
    refreshCombinedBlastTargets();
    navMesh.syncDestructibles();
    lightingRig.enforceClusteredMaterialCompatibility();
    fg.refreshObjectLists();

    // Pre-warm newly spawned bot simulation, visibility culling & Thin-Instance buffers off the live frame clock
    const warmCam = intel.getMode() === 'fps' ? fps.camera : intel.intelCamera;
    const warmFwd = warmCam.getForwardRay().direction;
    botManager.update(1 / 60, prewarmDefuserScratch);
    botManager.updateCameraVisibility(warmCam.position, warmFwd);
    botManager.flushThinInstanceBatches(netSync.getExtraThinWeaponTransforms());
    flushRagdollThinInstances(scene);
    resetSimClockPending = true;
    telemetry?.resetSimStats();
  };

  // Live Combat Analytics & Post-Match Graphs tracker
  const matchStats = new MatchStatsTracker();

  // Milestone 4/6 — Complete Match Loop State Machine (`ffa`, `tdm`, `endless`, plus legacy modes)
  roundManager = new TacticalRoundManager({
    onPhaseChanged: (phase, _roundNum, localTeam) => {
      const inMatch = phase !== 'sandbox';
      const activeModeNow = roundManager.getMode();
      weapon.setReloadSpeedMult(activeModeNow === 'endless' ? 0.5 : 1.0);
      fps.setRappelZones(inMatch && localTeam === 'defender' ? [] : range.rappelZones);
      explosives.setMatchMode(inMatch);
      explosives.setThermiteBurnDuration(inMatch ? 3.2 : 0.85);
      range.setRangeDebugOverlaysVisible(!inMatch);
      range.setAutoRespawnEnabled(!inMatch);
      // Hide Firing Range / Sandbox training dummies during real matches (-32 draw calls!)
      range.setSandboxDummiesEnabled(!inMatch);

      if (phase === 'prep_phase') {
        const targetOp = roundManager.getLocalOperatorId();
        if (operatorSelection.operatorId !== targetOp) {
          applyOperatorSelection(targetOp);
        }
        range.setKillcamVictimVisual(null, false);
        range.killhouse.setPlantedDefuserVisual(null);
        intel.setDefuserPlantedPing('A', null);
        explosives.clearStatusBanner();
        spawnMatchBotsForActiveRound();
        const localSlotIdx = parseInt(roundManager.getLocalSlot()?.slotId.split('_')[1] ?? '0', 10) || 0;
        if (localTeam === 'attacker') {
          const atkSpawn = range.attackerSpawns[localSlotIdx % Math.max(1, range.attackerSpawns.length)];
          if (atkSpawn) fps.teleportFoot(atkSpawn.position, atkSpawn.yawRad, 0);
          const dSpawn = range.droneSpawns[localSlotIdx % Math.max(1, range.droneSpawns.length)];
          if (dSpawn) intel.deployDroneAt(dSpawn.pos, dSpawn.yawRad);
          applyCameraFeedMode('drone');
        } else {
          const defSpawn = range.defenderSpawns[localSlotIdx % Math.max(1, range.defenderSpawns.length)];
          if (defSpawn) fps.teleportFoot(defSpawn.position, defSpawn.yawRad, 0);
          applyCameraFeedMode('fps');
        }
      } else if (phase === 'action_phase') {
        const targetOp = roundManager.getLocalOperatorId();
        if (operatorSelection.operatorId !== targetOp) {
          applyOperatorSelection(targetOp);
        }
        range.setKillcamVictimVisual(null, false);
        applyCameraFeedMode('fps');
        // FFA, Gun Game, TDM, Endless & Training Grounds skip Prep Phase -> ALWAYS spawn a fresh squad on entry to Action Phase!
        if (
          botManager &&
          (activeModeNow === 'ffa' ||
            activeModeNow === 'gun_game' ||
            activeModeNow === 'tdm' ||
            activeModeNow === 'endless' ||
            activeModeNow === 'training_grounds' ||
            botManager.getAllBots().length === 0)
        ) {
          spawnMatchBotsForActiveRound();
        } else {
          botManager?.setPhase('action_phase');
        }
        if (activeModeNow === 'gun_game') {
          roundManager.setLocalPreferredKnife(operatorSelection.knifeLoadout.weaponId);
          equipLocalGunGameTierWeapon(roundManager.getSnapshot().localGunGameTier, false);
        }
        const localSlotIdx = parseInt(roundManager.getLocalSlot()?.slotId.split('_')[1] ?? '0', 10) || 0;
        if (activeModeNow === 'ffa' || activeModeNow === 'gun_game' || activeModeNow === 'endless') {
          const soloSpawn = range.attackerSpawns[0] ?? range.defenderSpawns[0];
          if (soloSpawn) fps.teleportFoot(soloSpawn.position, soloSpawn.yawRad, 0);
        } else if (localTeam === 'attacker') {
          const atkSpawn = range.attackerSpawns[localSlotIdx % Math.max(1, range.attackerSpawns.length)];
          if (atkSpawn) fps.teleportFoot(atkSpawn.position, atkSpawn.yawRad, 0);
        } else if (activeModeNow === 'tdm') {
          const defSpawn = range.defenderSpawns[localSlotIdx % Math.max(1, range.defenderSpawns.length)];
          if (defSpawn) fps.teleportFoot(defSpawn.position, defSpawn.yawRad, 0);
        }
      } else if (phase === 'post_plant') {
        botManager?.setPhase('post_plant');
        explosives.clearStatusBanner();
        const snap = roundManager.getSnapshot();
        const dp = snap.defuser.plantedPosition;
        if (dp) {
          const v = new Vector3(dp[0], dp[1], dp[2]);
          range.killhouse.setPlantedDefuserVisual(v);
          intel.setDefuserPlantedPing(snap.defuser.plantedSite ?? 'A', v);
        }
      } else if (phase === 'round_end_killcam') {
        botManager?.setPhase('round_end_killcam');
        applyCameraFeedMode('killcam');
      } else if (
        phase === 'side_swap' ||
        phase === 'operator_select' ||
        phase === 'match_victory' ||
        phase === 'sandbox'
      ) {
        botManager?.setPhase(phase);
        if (phase === 'sandbox' || phase === 'operator_select') {
          cancelFinalBulletCutscene();
          botManager?.clearAllBots();
          refreshCombinedBlastTargets();
        }
        if (phase === 'sandbox') {
          const curLoadout = weapon.getLoadout();
          const prim = operatorSelection.primaryLoadout;
          const samePrimary =
            operatorSelection.activeSlot === 'primary' &&
            curLoadout.weaponId === prim.weaponId &&
            curLoadout.optic === prim.optic &&
            curLoadout.barrel === prim.barrel &&
            curLoadout.grip === prim.grip &&
            curLoadout.camo === prim.camo &&
            curLoadout.reticleColor === prim.reticleColor;
          operatorSelection.activeSlot = 'primary';
          if (!samePrimary) {
            weapon.equipLoadout(prim, undefined, false, hud?.isMainMenuOpen() ?? false);
          }
          hud?.syncOperatorSelection(operatorSelection);
        }
        if (phase === 'match_victory') {
          const finSnap = roundManager.getSnapshot(fps.getState().footPosition);
          const finStats = matchStats.getSnapshot();
          const finMode = roundManager.getMode();
          if (finMode !== 'sandbox') {
            const localSlotFin = finSnap.roster.find((r) => r.isLocalPlayer);
            const localWonFin =
              finMode === 'endless'
                ? false
                : finMode === 'gun_game'
                  ? (finSnap.winnerLabel ?? finSnap.ffaWinnerCallsign) === 'YOU'
                  : finMode === 'ffa'
                    ? finSnap.ffaWinnerCallsign === 'YOU'
                    : finSnap.matchWinner === finSnap.localPlayerTeam;
            recordCompletedMatchToCookie({
              mode: finMode,
              won: localWonFin,
              kills: Math.max(finStats.kills, localSlotFin?.kills ?? 0),
              deaths: Math.max(finStats.deaths, localSlotFin?.deaths ?? 0),
              headshots: finStats.headshots,
              damageDealt: finStats.damageDealt,
              bestStreak: Math.max(finStats.bestStreak, finSnap.localBestStreak),
              endlessWave: finMode === 'endless' ? finSnap.endlessSurvivedCount : undefined,
            });
          }
          hud?.setPauseMenuOpen(false);
          if (document.pointerLockElement) {
            try {
              document.exitPointerLock();
            } catch {
              // Headless browser safe
            }
          }
          const canPlayFinalCutscene =
            !hud?.isMainMenuOpen() &&
            !hud?.isGunsmithOpen() &&
            roundManager.getMode() !== 'sandbox';
          if (canPlayFinalCutscene) {
            startFinalBulletCutscene({ openVictoryOnComplete: true });
          } else {
            cancelFinalBulletCutscene();
            botManager?.clearAllBots();
            refreshCombinedBlastTargets();
            hud?.showVictoryOverlayNow(
              roundManager.getSnapshot(fps.getState().footPosition),
              matchStats.getSnapshot(),
            );
            staticModalSettleFrames = 1;
            wakeMenuRenderNow(true);
          }
        }
        if (phase === 'side_swap' && netSync?.session.isConnected() && netSync.session.getIsHost()) {
          // Atomically flip every P2P peer's team, slotId, uniform & combat alignment across the mesh!
          netSync.session.swapAllMemberTeams();
        }
        killcam.stopPlayback();
        fps.viewmodelCamera.fov = (56 * Math.PI) / 180;
        restoreLiveViewmodelWeapon();
        range.setKillcamVictimVisual(null, false);
        explosives.clearStatusBanner();
        range.killhouse.setPlantedDefuserVisual(null);
        intel.setDefuserPlantedPing('A', null);
        if (!finalBulletCutscene.isPlaying()) {
          applyCameraFeedMode('fps');
        }
        if (phase === 'operator_select' || phase === 'side_swap') {
          const targetOp = roundManager.getLocalOperatorId();
          if (operatorSelection.operatorId !== targetOp) {
            applyOperatorSelection(targetOp);
          }
        }
        syncInputLock();
      }
    },
    onRoundReset: (roundNum) => {
      cancelFinalBulletCutscene();
      const modeNow = roundManager.getMode();
      if (roundNum <= 1) {
        lastLethalShot = null;
        matchStats.reset(modeNow, range.mapName);
      }
      weapon.setReloadSpeedMult(modeNow === 'endless' ? 0.5 : 1.0);
      botManager?.clearAllBots();
      refreshCombinedBlastTargets();
      gunshotRadarBlips.length = 0;
      range.resetForNewRound();
      navMesh.syncDestructibles();
      lightingRig.restoreAllLights();
      empLightTimers.clear();
      explosives.resetForNewRound();
      operatorSelection.activeSlot = 'primary';
      clearSlotAmmo();
      killcamActiveViewmodelWeaponId = null;
      intel.resetForNewRound();
      gadgets.clearAllDeployed();
      gadgets.configureForOperator(operatorSelection.operatorId, operatorSelection.secondaryGadget);
      gadgets.setShieldStowed(modeNow === 'gun_game');
      if (modeNow === 'gun_game') {
        roundManager.setLocalPreferredKnife(operatorSelection.knifeLoadout.weaponId);
        equipLocalGunGameTierWeapon(0, false);
        ensureWeaponAssetLoaded(GUN_GAME_LADDER[1]);
        ensureWeaponAssetLoaded(GUN_GAME_LADDER[2]);
        ensureWeaponAssetLoaded(operatorSelection.knifeLoadout.weaponId);
      } else {
        const curLoadout = weapon.getLoadout();
        const prim = operatorSelection.primaryLoadout;
        const samePrimary =
          curLoadout.weaponId === prim.weaponId &&
          curLoadout.optic === prim.optic &&
          curLoadout.barrel === prim.barrel &&
          curLoadout.grip === prim.grip &&
          curLoadout.camo === prim.camo &&
          curLoadout.reticleColor === prim.reticleColor;
        if (!samePrimary) {
          weapon.equipLoadout(prim);
        }
        weapon.resetForNewRound();
        weapon.setFireBlocked(gadgets.isShieldExtended());
        hud?.syncLoadout(prim);
        // Ensure all 3 equipped slots are prewarmed in LRU pools for sub-millisecond in-combat [1]/[2]/[3] switching
        viewmodel.prewarmLoadout(operatorSelection.secondaryLoadout);
        viewmodel.prewarmLoadout(operatorSelection.knifeLoadout);
        hudAvatarPaperDoll.prewarmWeapon(prim.weaponId);
        hudAvatarPaperDoll.prewarmWeapon(operatorSelection.secondaryLoadout.weaponId);
        hudAvatarPaperDoll.prewarmWeapon(operatorSelection.knifeLoadout.weaponId);
      }
      hud?.syncOperatorSelection(operatorSelection);
      killcam.resetRecording();
      range.setKillcamVictimVisual(null, false);
      range.killhouse.setPlantedDefuserVisual(null);
      intel.setDefuserPlantedPing('A', null);
      netSync?.resetRoundPeers();
      lightingRig.enforceClusteredMaterialCompatibility();
      fg.refreshObjectLists();
      resetSimClockPending = true;
      syncInputLock();
    },
    onLocalRespawn: (localTeam) => {
      const sp = botManager
        ? botManager.pickSafeLocalRespawn(localTeam)
        : { pos: range.spawnFootPos.clone(), yaw: range.spawnYawRad };
      fps.teleportFoot(sp.pos, sp.yaw, 0);
      if (roundManager.getMode() === 'gun_game') {
        clearSlotAmmo();
        equipLocalGunGameTierWeapon(roundManager.getSnapshot().localGunGameTier, false);
      } else {
        weapon.resetForNewRound();
      }
      syncInputLock();
    },
    onGunGameTierChange: (info: GunGameTierChangeInfo) => {
      if (info.isLocalPlayer) {
        matchStats.recordGunGameTier(info.newTier);
        const isFinalTier = info.newTier >= GUN_GAME_LADDER.length - 1;
        if (roundManager.getPhase() === 'action_phase') {
          clearSlotAmmo();
          equipLocalGunGameTierWeapon(info.newTier, true);
        }
        const wepName = WEAPONS[info.weaponId]?.name ?? info.weaponId.toUpperCase();
        if (info.humiliated || info.delta < 0) {
          audio.playGunGameDemote();
          hud?.showGunGameTierBanner(
            `HUMILIATED · TIER ${String(info.newTier + 1).padStart(2, '0')} (${wepName})`,
            'down',
          );
          hud?.pushScorePopup('-1 TIER', 'HUMILIATED', 'headshot');
        } else if (info.delta > 0) {
          audio.playGunGameTierUp(isFinalTier);
          if (isFinalTier) {
            hud?.showGunGameTierBanner(`FINAL TIER · ${wepName} — MELEE KILL TO WIN`, 'final');
            hud?.pushScorePopup('FINAL TIER', 'MELEE FINISHER', 'streak');
          } else {
            hud?.showGunGameTierBanner(
              `TIER ${String(info.newTier + 1).padStart(2, '0')} / ${GUN_GAME_LADDER.length} · ${wepName}`,
              'up',
            );
            hud?.pushScorePopup(`TIER ${info.newTier + 1}`, wepName, 'streak');
          }
        }
      } else {
        botManager?.setBotGunGameTier(info.competitorId, info.newTier);
      }
    },
    onRemoteSlotRespawned: (slotId) => {
      netSync?.respawnRemotePeerBySlotId(slotId);
    },
    onEndlessSpawnReinforcement: (slot) => {
      if (botManager?.spawnEndlessReinforcement(slot)) {
        refreshCombinedBlastTargets();
        lightingRig.enforceClusteredMaterialCompatibility();
        fg.refreshWorldListOnly();
      }
    },
    onClientRequestDefuserPlant: (siteId, pos) => {
      netSync?.sendObjectiveAction('defuser_plant', pos, siteId);
    },
    onClientRequestDefuserDisarm: (pos) => {
      netSync?.sendObjectiveAction('defuser_disarm', pos);
    },
    onStartKillcam: (meta) => {
      killcam.startPlayback(meta, 3.2);
      const kcSnap = killcam.getSnapshot();
      syncKillcamViewmodelWeapon(kcSnap.currentWeaponId);
      if (meta.victimTargetId) {
        range.setKillcamVictimVisual(meta.victimTargetId, true);
      }
      syncInputLock();
    },
    onDefuserPlantAudio: (pos) => {
      portalAudio.emitTacticalCue('defuser_plant', pos, 28);
      botManager?.notifySoundEvent('attacker', pos, 'defuser');
    },
    onDefuserTickAudio: (pos) => {
      portalAudio.emitTacticalCue('defuser_tick', pos, 32);
    },
  });
  roundManager.setBombSites(range.killhouse.bombSites);

  // Milestone 6 — Full Tactical AI Bots (FFA/Gun Game 10-combatant, TDM 5v5, Endless Wave, Thin-Instanced Rifles, Recast Pathing)
  botManager = new TacticalBotManager(scene, range, navMesh, portalAudio, assets, {
    getLocalPlayerState: () => {
      const st = fps.getState();
      const localSlot = roundManager.getLocalSlot();
      const op = OPERATORS[operatorSelection.operatorId];
      const modeNow = roundManager.getMode();
      return {
        footPos: st.footPosition,
        eyePos: st.eyePosition,
        team: modeNow === 'sandbox' ? op.team : roundManager.getLocalTeam(),
        callsign:
          modeNow === 'ffa' || modeNow === 'gun_game' || modeNow === 'endless' ? 'YOU' : op.callsign,
        alive: roundManager.isLocalPlayerAlive(),
        slotId: localSlot?.slotId ?? 'local_0',
      };
    },
    getRemotePeerTargets: () => (netSync ? netSync.getRemotePeerBotTargets() : []),
    onBotDamagedLocalPlayer: (ev) => {
      const st = fps.getState();
      const aim = fps.getAimRay();
      const wSnap = weapon.getHudSnapshot();
      if (
        !ev.isMelee &&
        gadgets.isFrontalShotBlockedByShield(
          ev.fromPos,
          st.eyePosition,
          aim.direction,
          wSnap.adsAlpha,
          ev.headshot,
        )
      ) {
        audio.playMetalRicochet();
        weapon.addTrauma(0.12);
        range.killhouse.debris.spawnBurst(
          'spark',
          st.eyePosition.add(aim.direction.scale(0.55)),
          aim.direction.scale(-1),
          6,
          3.2,
          0.015,
        );
        gadgets.showToast('AEGIS SHIELD BLOCKED INCOMING FIRE');
        return;
      }
      const prevHp = roundManager.getLocalSlot()?.hp ?? 0;
      const distToKiller = Vector3.Distance(st.eyePosition, ev.fromPos);
      const myTeamNow = roundManager.getLocalSlot()?.team ?? OPERATORS[operatorSelection.operatorId].team;
      const prevLethalShot = lastLethalShot;
      lastLethalShot = {
        muzzlePos: [ev.fromPos.x, ev.fromPos.y, ev.fromPos.z],
        hitPos: [st.eyePosition.x, st.eyePosition.y, st.eyePosition.z],
        shooterCallsign: ev.killerCallsign,
        shooterTeam: ev.killerTeam,
        victimCallsign: 'YOU',
        victimTeam: myTeamNow,
        weaponId: weapon.getLoadout().weaponId,
        weaponName: ev.weaponName,
        headshot: ev.headshot,
        wallbang: false,
        isMelee: Boolean(ev.isMelee),
        distanceM: distToKiller,
        timestampMs: performance.now(),
      };
      const dmgRes = roundManager.applyDamageToLocalPlayer(ev.damage, {
        killerSlotId: ev.killerSlotId,
        killerCallsign: ev.killerCallsign,
        killerTeam: ev.killerTeam,
        weaponName: ev.weaponName,
        headshot: ev.headshot,
        isMelee: ev.isMelee,
        distanceM: distToKiller,
      });
      if (dmgRes.alive) {
        lastLethalShot = prevLethalShot;
      }
      const dealtToLocal = Math.max(0, prevHp - dmgRes.hp);
      if (dealtToLocal > 0) matchStats.recordDamageTaken(dealtToLocal);
      if (!dmgRes.alive) matchStats.recordDeath();
      if (roundManager.getPhase() === 'match_victory' && !finalBulletCutscene.isPlaying()) {
        hud.showVictoryOverlayNow(
          roundManager.getSnapshot(fps.getState().footPosition),
          matchStats.getSnapshot(),
        );
      }
      triggerDamageFeedback(ev.fromPos);
      syncInputLock();
    },
    onBotDamagedRemotePeer: (ev) => netSync.applyHostBotDamageToRemotePeer(ev),
    onBotEliminatedTarget: (ev) => {
      const localSlotId = roundManager.getLocalSlot()?.slotId;
      const isLocalKiller = Boolean(localSlotId && ev.killerSlotId === localSlotId);
      const killerBot = isLocalKiller ? undefined : botManager.getBotBySlotId(ev.killerSlotId);
      const victimBot = botManager.getBotBySlotId(ev.victimSlotId);
      const muzzlePos: [number, number, number] = isLocalKiller
        ? getLocalMuzzleWorldPos()
        : killerBot
          ? [killerBot.footPos.x, killerBot.footPos.y + 1.38, killerBot.footPos.z]
          : getLocalMuzzleWorldPos();
      const hitPos: [number, number, number] = victimBot
        ? [victimBot.footPos.x, victimBot.footPos.y + (ev.headshot ? 1.56 : 1.18), victimBot.footPos.z]
        : [muzzlePos[0], muzzlePos[1], muzzlePos[2] - Math.max(6, ev.distanceM)];
      lastLethalShot = {
        muzzlePos,
        hitPos,
        shooterCallsign: isLocalKiller ? 'YOU' : ev.killerCallsign,
        shooterTeam: ev.killerTeam,
        victimCallsign: ev.victimCallsign,
        victimTeam: ev.victimTeam,
        weaponId: isLocalKiller ? weapon.getLoadout().weaponId : 'm4_cqb',
        weaponName: ev.weaponName,
        headshot: ev.headshot,
        wallbang: ev.wallbang,
        isMelee: Boolean(ev.isMelee),
        distanceM: ev.distanceM,
        timestampMs: performance.now(),
      };
      if (isLocalKiller && ev.weaponName === 'EXPLOSIVE') {
        const expName = lastExplosiveWeaponName || 'FRAG GRENADE';
        matchStats.recordHit({
          weaponId: 'm4_cqb',
          weaponName: expName,
          damage: 100,
          zone: 'torso',
        });
        matchStats.recordKill({
          weaponId: 'm4_cqb',
          weaponName: expName,
          headshot: false,
          wallbang: false,
          isMelee: false,
          distanceM: ev.distanceM,
        });
      }
      roundManager.recordElimination({
        killerSlotId: ev.killerSlotId,
        killerCallsign: ev.killerCallsign,
        killerTeam: ev.killerTeam,
        victimSlotId: ev.victimSlotId,
        victimTargetId: ev.victimSlotId,
        victimCallsign: ev.victimCallsign,
        victimTeam: ev.victimTeam,
        weaponName: ev.weaponName,
        headshot: ev.headshot,
        wallbang: ev.wallbang,
        isMelee: ev.isMelee,
        distanceM: ev.distanceM,
      });
    },
    onBotCompletedPlant: (siteId, pos) => {
      if (roundManager.getPhase() === 'action_phase') {
        roundManager.completeDefuserPlant(siteId, pos);
      }
    },
    onBotCompletedDisarm: () => {
      if (roundManager.getPhase() === 'post_plant') {
        roundManager.forceDisarmDefuser();
      }
    },
    onBotDiscoveredSite: (siteId) => {
      intel.markSiteDiscovered(siteId);
    },
    onBotDestructionChanged: () => {
      range.killhouse.syncAcousticPortals(range.acousticGraph);
      navMeshSyncPending = true;
      visualListsDirty = true;
    },
    onFriendlyFireBlocked: (allyCallsign) => {
      hud?.showCheckFireNotice(allyCallsign);
    },
    onBotDestructionEvent: (ev) => {
      if (netSync.session.isConnected() && netSync.session.getIsHost()) {
        netSync.broadcastDestruction(ev.kind, ev.targetId, {
          pos: ev.pos,
          radiusM: ev.radiusM,
          dir: ev.dir,
        });
      }
    },
    onGunshotRadarBlip: (x, z, team, slotId) => {
      const localSlotId = roundManager.getLocalSlot()?.slotId ?? 'local_0';
      const modeNow = roundManager.getMode();
      const hostile =
        modeNow === 'ffa' || modeNow === 'gun_game'
          ? slotId !== localSlotId
          : team !== roundManager.getLocalTeam();
      pushGunshotRadarBlip(x, z, hostile);
    },
  });

  // Same-Wi-Fi LAN Friends Discovery (idle on boot; starts when LAN tab opens & username is confirmed)
  const lanDiscovery = new LanDiscoveryService((snap) => {
    hud?.syncLanSnapshot(snap);
  });
  window.addEventListener('beforeunload', () => {
    lanDiscovery.dispose();
  });

  // Milestone 6 — Serverless WebRTC P2P + Host-Authoritative Lag Compensation + Entity Interpolation
  netSync = new P2pNetSync(scene, range, assets, {
    getLocalPlayerState: () => {
      const st = fps.getState();
      const op = OPERATORS[operatorSelection.operatorId];
      const slot = roundManager.getLocalSlot();
      const wSnap = weapon.getHudSnapshot();
      const animState: OperatorAnimState =
        st.leanDir < 0
          ? 'lean_left'
          : st.leanDir > 0
            ? 'lean_right'
            : wSnap.adsAlpha > 0.35
              ? 'ads'
              : st.stance === 'crouched' || st.stance === 'prone'
                ? 'crouch'
                : st.isSprinting
                  ? 'sprint'
                  : st.isMoving
                    ? 'walk'
                    : 'idle';
      const activeCallsign =
        lanDiscovery.isUsernameConfirmed() && lanDiscovery.getUsername()
          ? lanDiscovery.getUsername()
          : op.callsign;
      return {
        footPos: st.footPosition,
        eyePos: st.eyePosition,
        yawRad: st.yawRad,
        pitchRad: st.pitchRad,
        crouched: st.stance === 'crouched',
        prone: st.stance === 'prone',
        leanDir: st.leanDir,
        alive: roundManager.isLocalPlayerAlive(),
        hp: slot?.hp ?? op.maxHp,
        team: roundManager.getMode() === 'sandbox' ? op.team : roundManager.getLocalTeam(),
        operatorId: operatorSelection.operatorId,
        callsign: activeCallsign,
        weaponId: wSnap.weaponId,
        animState,
      };
    },
    getMatchHostSnapshot: () => {
      const s = roundManager.getSnapshot();
      const lastMeta = roundManager.getLastKillMeta();
      let killcamMeta = null;
      if (s.phase === 'round_end_killcam' && lastMeta) {
        const localFoot = fps.getState().footPosition;
        const localCallsign = OPERATORS[operatorSelection.operatorId].callsign;
        const remoteList = netSync.getTelemetry().remotePeers;
        const botList = botManager.getAllBots();
        const resolvePos = (
          callsign: string,
          slotIdHint: string | undefined,
          fallback: [number, number, number],
        ): [number, number, number] => {
          if (callsign === localCallsign) {
            return [Number(localFoot.x.toFixed(2)), Number(localFoot.y.toFixed(2)), Number(localFoot.z.toFixed(2))];
          }
          const rem = remoteList.find((r) => r.callsign === callsign);
          if (rem) return rem.pos;
          const bot =
            (slotIdHint ? botList.find((b) => b.slotId === slotIdHint) : undefined) ??
            botList.find((b) => b.callsign === callsign);
          if (bot) {
            return [
              Number(bot.footPos.x.toFixed(2)),
              Number(bot.footPos.y.toFixed(2)),
              Number(bot.footPos.z.toFixed(2)),
            ];
          }
          return remoteList[0]?.pos ?? fallback;
        };
        const killerPos = resolvePos(lastMeta.killerCallsign, undefined, [
          Number(localFoot.x.toFixed(2)),
          Number(localFoot.y.toFixed(2)),
          Number(localFoot.z.toFixed(2)),
        ]);
        const victimPos = resolvePos(lastMeta.victimCallsign, lastMeta.victimTargetId, [
          Number((localFoot.x + 2).toFixed(2)),
          Number(localFoot.y.toFixed(2)),
          Number(localFoot.z.toFixed(2)),
        ]);
        const killerSlot = s.roster.find((r) => r.callsign === lastMeta.killerCallsign);
        killcamMeta = {
          killerCallsign: lastMeta.killerCallsign,
          killerTeam: killerSlot?.team ?? s.killfeed[0]?.killerTeam ?? 'attacker',
          victimCallsign: lastMeta.victimCallsign,
          weaponName: lastMeta.weaponName,
          headshot: lastMeta.hitZone === 'head',
          wallbang: lastMeta.wallbang,
          distanceM: lastMeta.distanceM,
          killerPos,
          victimPos,
        };
      }
      return {
        phase: s.phase,
        roundNumber: s.roundNumber,
        attackerScore: s.attackerScore,
        defenderScore: s.defenderScore,
        phaseTimeRemainingSec: s.phaseTimeRemainingSec,
        defuserPlanted: s.defuser.planted,
        defuserSite: s.defuser.plantedSite,
        defuserPos: s.defuser.plantedPosition,
        roundWinner: s.roundWinner,
        roundWinReason: s.roundWinReason,
        matchWinner: s.matchWinner,
        sidesSwapped: s.sidesSwapped,
        killcamMeta,
        roster: s.roster.map((r) => ({
          slotId: r.slotId,
          team: r.team,
          callsign: r.callsign,
          hp: Math.round(r.hp),
          alive: r.alive,
          kills: r.kills,
          deaths: r.deaths,
          assists: r.assists,
        })),
        killfeed: s.killfeed.map((k) => ({
          id: k.id,
          killer: k.killer,
          killerTeam: k.killerTeam,
          victim: k.victim,
          victimTeam: k.victimTeam,
          weaponName: k.weaponName,
          headshot: k.headshot,
          wallbang: k.wallbang,
        })),
      };
    },
    getBotSnapshotsForNet: () =>
      botManager.getAllBots().map((b) => ({
        slotId: b.slotId,
        team: b.team,
        pos: [
          Number(b.footPos.x.toFixed(2)),
          Number(b.footPos.y.toFixed(2)),
          Number(b.footPos.z.toFixed(2)),
        ] as [number, number, number],
        yawRad: Number(b.yawRad.toFixed(3)),
        hp: Math.round(b.hp),
        alive: b.alive,
        animState: b.animState,
      })),
    applyBotSnapshotsFromHost: (bots) => {
      botManager.applyNetworkBotSnapshots(bots);
    },
    applyMatchSnapshotFromHost: (pkt) => {
      if (roundManager.getMode() !== 'sandbox') {
        roundManager.syncAuthoritativeNetworkState({
          phase: pkt.phase,
          roundNumber: pkt.roundNumber,
          attackerScore: pkt.attackerScore,
          defenderScore: pkt.defenderScore,
          phaseTimeRemainingSec: pkt.phaseTimeRemainingSec,
          defuserPlanted: pkt.defuserPlanted,
          defuserSite: pkt.defuserSite,
          defuserPos: pkt.defuserPos,
          roundWinner: pkt.roundWinner,
          roundWinReason: pkt.roundWinReason,
          matchWinner: pkt.matchWinner,
          sidesSwapped: pkt.sidesSwapped,
          roster: pkt.roster,
          killfeed: pkt.killfeed,
        });
        // Start synchronized Killcam playback on P2P Client using Host-authoritative killer POV once per round!
        if (pkt.phase === 'round_end_killcam') {
          const kcKey = pkt.killcamMeta
            ? `${pkt.roundNumber}:${pkt.killcamMeta.killerCallsign}:${pkt.killcamMeta.victimCallsign}`
            : `${pkt.roundNumber}:fallback`;
          if (lastRemoteKillcamKey !== kcKey) {
            lastRemoteKillcamKey = kcKey;
            const roundReason = pkt.roundWinReason ?? 'ROUND COMPLETE';
            if (pkt.killcamMeta) {
              const killerWeaponId =
                WEAPON_IDS.find((id) => WEAPONS[id].name === pkt.killcamMeta!.weaponName) ??
                weapon.getHudSnapshot().weaponId;
              killcam.startRemotePlayback(
                {
                  killerCallsign: pkt.killcamMeta.killerCallsign,
                  victimCallsign: pkt.killcamMeta.victimCallsign,
                  weaponName: pkt.killcamMeta.weaponName,
                  hitZone: pkt.killcamMeta.headshot ? 'head' : 'torso',
                  wallbang: pkt.killcamMeta.wallbang,
                  distanceM: pkt.killcamMeta.distanceM,
                  roundReason,
                },
                pkt.killcamMeta.killerPos,
                pkt.killcamMeta.victimPos,
                killerWeaponId,
              );
              syncKillcamViewmodelWeapon(killerWeaponId);
            } else if (!killcam.isPlaying()) {
              const st = fps.getState();
              const firstRem = netSync.getTelemetry().remotePeers[0];
              killcam.startRemotePlayback(
                {
                  killerCallsign: OPERATORS[operatorSelection.operatorId].callsign,
                  victimCallsign: firstRem?.callsign ?? 'HOSTILE',
                  weaponName: weapon.getHudSnapshot().weaponName,
                  hitZone: 'torso',
                  wallbang: false,
                  distanceM: 5.0,
                  roundReason,
                },
                [st.footPosition.x, st.footPosition.y, st.footPosition.z],
                firstRem ? firstRem.pos : [st.footPosition.x, st.footPosition.y, st.footPosition.z - 4],
                weapon.getHudSnapshot().weaponId,
              );
            }
          }
        } else if (lastRemoteKillcamKey !== '') {
          lastRemoteKillcamKey = '';
        }
        syncInputLock();
      }
    },
    onApplyPredictionCorrection: (rec) => {
      fps.applyNetworkCorrection(rec.correction[0], rec.correction[1], rec.correction[2], rec.snap);
    },
    onBotHitByPeer: (params) =>
      botManager.damageBotBySlotId({
        slotId: params.slotId,
        damage: params.damage,
        zone: params.zone,
        impulseDir: params.impulseDir,
        distanceM: params.distanceM,
        killerSlotId: params.killerPeerId,
        killerCallsign: params.killerCallsign,
        killerTeam: params.killerTeam,
        weaponName: params.weaponName,
        killerPos: params.killerPos,
      }),
    onBotHitConfirmOnClient: (hit) => {
      const eye = fps.getState().eyePosition;
      const hitPt = new Vector3(hit.hitPoint[0], hit.hitPoint[1], hit.hitPoint[2]);
      const dir = hitPt.subtract(eye);
      if (dir.lengthSquared() > 1e-4) dir.normalize();
      else dir.set(0, 0, -1);
      botManager.applyAuthoritativeBotHitOnClient({
        slotId: hit.victimId,
        damage: hit.damage,
        killed: hit.killed,
        zone: hit.zone,
        impulseDir: dir,
      });
    },
    onRemotePeerEliminatedOnHost: (ev) => {
      roundManager.recordElimination({
        killerCallsign: ev.killerCallsign,
        killerTeam: ev.killerTeam,
        victimSlotId: ev.victimSlotId,
        victimTargetId: ev.victimPeerId,
        victimCallsign: ev.victimCallsign,
        victimTeam: ev.victimTeam,
        weaponName: ev.weaponName,
        headshot: ev.headshot,
        wallbang: Boolean(ev.wallbang),
        distanceM: ev.distanceM,
      });
      syncInputLock();
    },
    onSpawnPeerRagdoll: (ev) => {
      botManager.spawnExternalRagdoll({
        id: `p2p_rag_${ev.peerId}_${Math.round(performance.now())}`,
        footPosition: ev.footPosition,
        yawRad: ev.yawRad,
        team: ev.team,
        visualRig: ev.visualRig,
        hitZone: ev.hitZone,
        impulseDir: ev.impulseDir,
      });
    },
    onRemotePeerHealthChanged: (slotId, hp, alive) => {
      roundManager.setSlotHealth(slotId, hp, alive);
    },
    onRemoteObjectiveAction: ({ team, alive, peerPos, packet }) => {
      const snap = roundManager.getSnapshot();
      if (!alive || snap.mode !== 'bomb_5v5') return;
      if (packet.action === 'defuser_plant') {
        if (team !== 'attacker' || snap.phase !== 'action_phase' || snap.defuser.planted) return;
        const validSite = range.killhouse.bombSites.find((s) => {
          const dx = peerPos.x - s.center.x;
          const dy = Math.abs(peerPos.y - s.center.y);
          const dz = peerPos.z - s.center.z;
          return dy < 2.6 && dx * dx + dz * dz <= (s.radiusM + 1.2) * (s.radiusM + 1.2);
        });
        if (!validSite) return;
        roundManager.completeDefuserPlant(validSite.id, peerPos);
        portalAudio.emitTacticalCue('defuser_plant', peerPos, 28);
      } else if (packet.action === 'defuser_disarm') {
        if (team !== 'defender' || snap.phase !== 'post_plant' || !snap.defuser.plantedPosition) return;
        const dp = snap.defuser.plantedPosition;
        const dist = Math.hypot(peerPos.x - dp[0], peerPos.y - dp[1], peerPos.z - dp[2]);
        if (dist > 3.6) return;
        roundManager.forceDisarmDefuser();
      }
    },
    onRemoteCctvDestroyed: (cctvId) => {
      intel.markCameraDestroyed(cctvId);
    },
    onMatchLaunchReceived: (pkt) => {
      void (async () => {
        const isNetClient = netSync.session.isConnected() && !netSync.session.getIsHost();
        roundManager.setNetworkClientAuthority(isNetClient);
        weapon.isNetworkClientAuthority = isNetClient;
        hud?.setP2pLobbyOpen(false);
        hud?.setMainMenuOpen(false);
        if (range.mapId !== pkt.config.mapId || range.activeSitePairIndex !== pkt.config.sitePairIndex) {
          await loadMap(pkt.config.mapId, pkt.config.sitePairIndex);
        }
        const myMember = pkt.members.find((m) => m.peerId === netSync.session.getLocalPeerId());
        const myTeam: TeamSide =
          pkt.config.mode === 'training_grounds' ? 'attacker' : (myMember?.team ?? 'attacker');
        const desiredOpId: OperatorId | undefined =
          pkt.config.mode === 'training_grounds'
            ? myMember && OPERATORS[myMember.operatorId].team === 'attacker'
              ? myMember.operatorId
              : 'vulcan'
            : myMember?.operatorId;
        if (desiredOpId && operatorSelection.operatorId !== desiredOpId) {
          applyOperatorSelection(desiredOpId, undefined, undefined, true);
        }
        const customTeamCounts =
          pkt.config.mode === 'training_grounds'
            ? { attackers: Math.max(1, pkt.members.length), defenders: 8 }
            : !pkt.config.fillWithBots
              ? {
                  attackers: Math.max(1, pkt.members.filter((m) => m.team === 'attacker').length),
                  defenders: Math.max(1, pkt.members.filter((m) => m.team === 'defender').length),
                }
              : null;
        roundManager.startMatch(pkt.config.mode, {
          localTeam: myTeam,
          localSlotId: myMember?.slotId,
          customTeamCounts,
        });
      })();
    },
    onLocalPlayerHitByPeer: (hit) => {
      const shooterMember = netSync.session.getMembers().find((m) => m.peerId === hit.shooterPeerId);
      const shooterBot = botManager.getBotBySlotId(hit.shooterPeerId);
      const hitPt = new Vector3(hit.hitPoint[0], hit.hitPoint[1], hit.hitPoint[2]);
      roundManager.applyDamageToLocalPlayer(hit.damage, {
        killerCallsign: shooterMember?.callsign ?? shooterBot?.callsign ?? 'REMOTE PEER',
        killerTeam:
          shooterMember?.team ??
          shooterBot?.team ??
          (roundManager.getLocalTeam() === 'attacker' ? 'defender' : 'attacker'),
        weaponName: hit.weaponName,
        headshot: hit.zone === 'head',
        wallbang: Boolean(hit.wallbang),
        distanceM: Number(Vector3.Distance(fps.getState().eyePosition, hitPt).toFixed(1)),
      });
      triggerDamageFeedback(hitPt);
      syncInputLock();
    },
    onHitConfirmReceived: (hit) => {
      if (hit.shooterPeerId === netSync.session.getLocalPeerId()) {
        const hitPt = new Vector3(hit.hitPoint[0], hit.hitPoint[1], hit.hitPoint[2]);
        const realDist = Number(Vector3.Distance(fps.getState().eyePosition, hitPt).toFixed(1));
        hud?.flashHit({
          targetId: hit.victimId,
          zone: hit.zone,
          damage: hit.damage,
          distance: realDist,
          killed: hit.killed,
          point: hitPt,
        });
      }
    },
    onRemoteDestructionApplied: () => {
      range.killhouse.syncAcousticPortals(range.acousticGraph);
      navMeshSyncPending = true;
      visualListsDirty = true;
    },
    onLobbyStateChanged: (snap) => {
      const isNetClient = snap.connected && !snap.isHost;
      roundManager.setNetworkClientAuthority(isNetClient);
      weapon.isNetworkClientAuthority = isNetClient;
      if (snap.connected) {
        lanDiscovery.setLocalActivity({
          status: snap.matchStarted ? 'in_match' : snap.isHost ? 'hosting' : 'online',
          roomCode: snap.roomCode,
          transport: snap.transport,
          mapId: snap.config.mapId,
          mode: snap.config.mode,
          playerCount: snap.members.length,
          maxPlayers: 10,
        });
      } else {
        lanDiscovery.setLocalActivity({
          status: 'online',
          roomCode: null,
          mapId: null,
          mode: null,
          playerCount: 1,
        });
      }
      hud?.syncP2pSnapshot(snap);
      // Keep local operator & weapon HUD synchronized whenever Host auto-balances Client's team/operator in lobby!
      const me = snap.members.find((m) => m.peerId === snap.localPeerId);
      if (me && !snap.matchStarted && operatorSelection.operatorId !== me.operatorId) {
        applyOperatorSelection(me.operatorId, undefined, undefined, true);
      }
    },
    onVisualChanged: () => {
      visualListsDirty = true;
    },
  });

  // Composite bullet hit handler dispatching cleanly across Tactical AI Bots -> P2P Remote Peers -> Range Dummies
  const compositeHitHandler: TargetHitHandler = {
    onBulletHit: (mesh, zone, damage, distance, point, direction, wallbang = false, impulseStrength = 16) => {
      if (mesh.metadata?.isAiBot) {
        const wSnap = weapon.getHudSnapshot();
        const isMeleeStrike = wSnap.isMeleeing || wSnap.isMeleeWeapon;
        const knifeName =
          WEAPONS[operatorSelection.knifeLoadout.weaponId]?.name ?? 'KARAMBIT CARBON';
        const res = botManager.handlePlayerBulletHit({
          mesh,
          zone,
          damage,
          rayDir: direction,
          distanceM: distance,
          wallbang,
          weaponName: isMeleeStrike
            ? wSnap.isMeleeWeapon
              ? wSnap.weaponName
              : knifeName
            : wSnap.weaponName,
          isMelee: isMeleeStrike,
        });
        return res ? { targetId: res.targetId, killed: res.killed } : null;
      }
      if (mesh.metadata?.isRemotePeer) {
        return netSync.handleLocalBulletOnRemotePeer(mesh, zone, damage);
      }
      return range.hitHandler.onBulletHit(
        mesh,
        zone,
        damage,
        distance,
        point,
        direction,
        wallbang,
        impulseStrength,
      );
    },
  };
  weapon.setTargetHitHandler(compositeHitHandler);

  // Wire spatial audio, AI acoustic perception, and P2P shot/destruction replication hooks cleanly
  let shotFiredSinceLastKillcamSample = false;
  fps.onFootstep = (vol, footPos) => {
    const effVol = gadgets.isSilentStepActive() ? vol * 0.15 : vol;
    audio.playFootstep(effVol);
    const room = range.acousticGraph.findRoomAt([footPos.x, footPos.y, footPos.z]);
    portalAudio.emitFootstep(footPos, room?.surface ?? 'concrete', effVol);
    if (!gadgets.isSilentStepActive() && effVol >= 0.45) {
      botManager.notifySoundEvent(OPERATORS[operatorSelection.operatorId].team, footPos, 'footstep');
    }
  };
  weapon.onGunshotFired = (muzzlePos, spec, suppressed) => {
    shotFiredSinceLastKillcamSample = true;
    matchStats.recordShot(spec.id, spec.name);
    portalAudio.emitSpatialGunshot(muzzlePos, spec, suppressed);
    lightingRig.triggerMuzzleFlash(muzzlePos, suppressed);
    if (!suppressed) {
      botManager.notifySoundEvent(OPERATORS[operatorSelection.operatorId].team, muzzlePos, 'gunshot');
    }
  };
  weapon.onBallisticRayFired = (origin, dir, weaponId, maxWorldDistM, barrel, isMelee) => {
    if (netSync.session.isConnected()) {
      netSync.sendLocalShotForLagComp({ origin, dir, weaponId, barrel, maxWorldDistM, isMelee });
    }
  };
  weapon.onDestructionImpact = (kind, targetId, point, radiusM, dir) => {
    if (netSync.session.isConnected()) {
      netSync.broadcastDestruction(kind, targetId, { pos: point, radiusM, dir });
    }
  };
  weapon.onCctvDestroyed = (cctvId) => {
    intel.markCameraDestroyed(cctvId);
  };
  weapon.onGadgetOrDroneHit = (mesh, isMelee = false) => {
    if (mesh.metadata?.isDrone) {
      intel.destroyDrone();
      return true;
    }
    return gadgets.tryShootGadget(mesh, isMelee);
  };

  const skipMenuBoot = new URLSearchParams(window.location.search).get('skipMenu') === '1';
  setBootSplashProgress(84, 'COMPILING SHADERS & MATERIALS...');
  if (botManager.getAllBots().length === 0) {
    botManager.prewarmBotRigs(10, 16);
  }
  lightingRig.enforceClusteredMaterialCompatibility();

  // Exact real FrameGraph shader warmup (ZERO approximate forceCompilationAsync mismatches!):
  // Pass 1: Gunsmith workshop + M4/optic preview + weapon GLB AO/no-AO/no-UV permutations under GUNSMITH_LAYER_MASK
  // Pass 2: Killbox world + sun shadows + clustered lights + pooled attacker/defender bots + thin weapons + viewmodel + 3D corner avatar HUD + cold-map/viewmodel/bot-weapon permutations
  // Pass 3: Clean 1st Play Lobby Hero Vista frame already painted on canvas before splash hides!
  try {
    const prewarmPermMeshes: AbstractMesh[] = [];
    const prewarmPermMats: PBRMaterial[] = [];
    const prewarmPermTex: RawTexture[] = [];
    const makePermTex = (rgba: number[], gammaSpace: boolean, hasAlpha: boolean): RawTexture => {
      const t = RawTexture.CreateRGBATexture(
        new Uint8Array(rgba),
        1,
        1,
        scene,
        false,
        false,
        Texture.NEAREST_SAMPLINGMODE,
        Constants.TEXTURETYPE_UNSIGNED_BYTE,
      );
      t.gammaSpace = gammaSpace;
      t.hasAlpha = hasAlpha;
      prewarmPermTex.push(t);
      return t;
    };
    const permAlbedoGammaOpaque = makePermTex([200, 200, 200, 255], true, false);
    const permAlbedoLinearOpaque = makePermTex([200, 200, 200, 255], false, false);
    const permAlbedoLinearAlpha = makePermTex([200, 200, 200, 255], false, true);
    const permNormal = makePermTex([128, 128, 255, 255], false, false);
    const permOrm = makePermTex([255, 200, 0, 255], false, false);
    const idMatBuf = new Float32Array(16);
    Matrix.Identity().copyToArray(idMatBuf, 0);
    const addPermProxy = (
      tag: string,
      opts: {
        albedoTex?: RawTexture;
        emissive?: boolean;
        bump?: boolean;
        forgedOrm?: boolean;
        gltfOrm?: boolean;
        ambientGrayscale?: boolean;
        twoSided?: boolean;
        alphaTest?: boolean;
        alphaBlend?: boolean;
        gltfNoOverAlpha?: boolean;
        thin?: boolean;
        instanced?: boolean;
        receiveShadows?: boolean;
        stripUv?: boolean;
        forceIrradiance?: boolean;
        nonUniformScale?: boolean;
        worldSurface?: boolean;
        layerMask?: number;
      },
    ): AbstractMesh[] => {
      const created: AbstractMesh[] = [];
      const q = MeshBuilder.CreatePlane(`__boot_perm_${tag}`, { size: 0.01 }, scene);
      if (opts.stripUv) {
        q.removeVerticesData('uv');
      }
      if (opts.layerMask !== undefined) {
        q.layerMask = opts.layerMask;
      }
      q.position.set(0, -18, 0);
      if (opts.nonUniformScale) {
        q.scaling.set(1.15, 1.15, 0.42);
      }
      q.isPickable = false;
      q.checkCollisions = false;
      q.receiveShadows = opts.receiveShadows ?? true;
      q.alwaysSelectAsActiveMesh = true;
      const pm = new PBRMaterial(`__boot_perm_mat_${tag}`, scene);
      pm.usePhysicalLightFalloff = false;
      pm.enableSpecularAntiAliasing = false;
      pm.maxSimultaneousLights = 4;
      pm.roughness = opts.forgedOrm || opts.gltfOrm ? 1.0 : 0.8;
      pm.metallic = opts.forgedOrm || opts.gltfOrm ? 1.0 : 0.0;
      if (opts.albedoTex) pm.albedoTexture = opts.albedoTex;
      if (opts.emissive) pm.emissiveTexture = permAlbedoLinearOpaque;
      if (opts.bump) pm.bumpTexture = permNormal;
      if (opts.forgedOrm) {
        pm.metallicTexture = permOrm;
        pm.useRoughnessFromMetallicTextureAlpha = false;
        pm.useRoughnessFromMetallicTextureGreen = true;
        pm.useMetallnessFromMetallicTextureBlue = true;
        pm.useAmbientOcclusionFromMetallicTextureRed = true;
        pm.ambientTexture = permOrm;
        pm.ambientTextureStrength = 0.7;
      } else if (opts.gltfOrm) {
        pm.metallicTexture = permOrm;
        pm.useRoughnessFromMetallicTextureAlpha = false;
        pm.useRoughnessFromMetallicTextureGreen = true;
        pm.useMetallnessFromMetallicTextureBlue = true;
        pm.useAmbientOcclusionFromMetallicTextureRed = false;
        pm.forceIrradianceInFragment = true;
      }
      if (opts.forceIrradiance) {
        pm.forceIrradianceInFragment = true;
      }
      if (opts.ambientGrayscale) {
        pm.ambientTexture = permOrm;
        pm.useAmbientInGrayScale = true;
        pm.ambientTextureStrength = 1.0;
      }
      if (opts.twoSided) {
        pm.backFaceCulling = false;
        pm.twoSidedLighting = true;
      }
      if (opts.alphaTest) {
        pm.useAlphaFromAlbedoTexture = true;
        pm.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        pm.alphaCutOff = 0.42;
      } else if (opts.alphaBlend) {
        pm.useAlphaFromAlbedoTexture = true;
        pm.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      }
      if (opts.gltfNoOverAlpha) {
        pm.useSpecularOverAlpha = false;
        pm.useRadianceOverAlpha = false;
      }
      if (opts.worldSurface) {
        new SuperstrikeWorldSurfacePlugin(pm, {
          macroBreakup: 0.65,
          creviceGrime: 0.54,
          wetPuddles: 0.35,
          topDust: 0.24,
          aerialMist: true,
        });
      }
      q.material = pm;
      if (opts.thin) {
        q.thinInstanceSetBuffer('matrix', idMatBuf.slice(), 16, true);
      }
      prewarmPermMeshes.push(q);
      created.push(q);
      if (opts.instanced) {
        const inst = q.createInstance(`__boot_perm_${tag}_inst`);
        if (opts.layerMask !== undefined) inst.layerMask = opts.layerMask;
        inst.position.set(0, -18, 0);
        inst.isPickable = false;
        inst.checkCollisions = false;
        inst.alwaysSelectAsActiveMesh = true;
        q.isVisible = false;
        prewarmPermMeshes.push(inst);
        created.push(inst);
      }
      prewarmPermMats.push(pm);
      return created;
    };

    // Pass 1: Gunsmith real FrameGraph frame (force all stage + prop + preview meshes active so rear/side meshes never stall on 1st open!)
    const gsPermMeshes: AbstractMesh[] = [
      ...addPermProxy('gs_gltf_ao', {
        albedoTex: permAlbedoLinearOpaque,
        bump: true,
        gltfOrm: true,
        ambientGrayscale: true,
        receiveShadows: false,
        layerMask: GUNSMITH_LAYER_MASK,
      }),
      ...addPermProxy('gs_gltf_noao', {
        albedoTex: permAlbedoLinearOpaque,
        bump: true,
        gltfOrm: true,
        receiveShadows: false,
        layerMask: GUNSMITH_LAYER_MASK,
      }),
      ...addPermProxy('gs_gltf_noao_2s', {
        albedoTex: permAlbedoLinearOpaque,
        bump: true,
        gltfOrm: true,
        twoSided: true,
        receiveShadows: false,
        layerMask: GUNSMITH_LAYER_MASK,
      }),
      ...addPermProxy('gs_gltf_ao_2s', {
        albedoTex: permAlbedoLinearOpaque,
        bump: true,
        gltfOrm: true,
        ambientGrayscale: true,
        twoSided: true,
        receiveShadows: false,
        layerMask: GUNSMITH_LAYER_MASK,
      }),
      ...addPermProxy('gs_albedo_bump', {
        albedoTex: permAlbedoLinearOpaque,
        bump: true,
        forceIrradiance: true,
        receiveShadows: false,
        layerMask: GUNSMITH_LAYER_MASK,
      }),
      ...addPermProxy('gs_albedo_bump_2s', {
        albedoTex: permAlbedoLinearOpaque,
        bump: true,
        twoSided: true,
        receiveShadows: false,
        layerMask: GUNSMITH_LAYER_MASK,
      }),
      ...addPermProxy('gs_gltf_nouv', {
        stripUv: true,
        receiveShadows: false,
        layerMask: GUNSMITH_LAYER_MASK,
      }),
    ];
    activeBootPrewarmGsMeshes = gsPermMeshes;
    gunsmithShowcase.setActive(true);
    gunsmithShowcase.focusSlot('overview', true);
    gunsmithShowcase.update(0);
    const gsMeshes = gunsmithShowcase.getStageAndPreviewMeshes();
    const savedGsAlways = new Array<boolean>(gsMeshes.length);
    for (let i = 0; i < gsMeshes.length; i++) {
      savedGsAlways[i] = gsMeshes[i].alwaysSelectAsActiveMesh;
      gsMeshes[i].alwaysSelectAsActiveMesh = true;
    }
    fg.setWorldCamera(gunsmithShowcase.camera);
    fg.setViewmodelCamera(undefined);
    fg.setShadowTaskDisabled(true);
    viewmodel.setVisible(false);
    hudAvatarPaperDoll.setVisible(false);
    fg.refreshObjectLists();
    scene.render();
    activeBootPrewarmGsMeshes = [];
    for (let i = 0; i < gsMeshes.length; i++) {
      if (!gsMeshes[i].isDisposed()) gsMeshes[i].alwaysSelectAsActiveMesh = savedGsAlways[i];
    }
    for (let i = 0; i < gsPermMeshes.length; i++) {
      const m = gsPermMeshes[i];
      m.alwaysSelectAsActiveMesh = false;
      m.isVisible = false;
      m.setEnabled(false);
    }
    gunsmithShowcase.setActive(false);

    // Pass 2: Full combat + ALL world meshes + bots + thin weapons + viewmodel (all 3 prewarmed slots) + avatar HUD + idle FX & destruction pools real FrameGraph frame
    const prewarmMeshes: AbstractMesh[] = [
      ...botManager.getPrewarmableMeshes(),
      ...viewmodel.getAllCachedMeshes(),
      ...finalBulletCutscene.getPrewarmableMeshes(),
    ];
    let sawRebar = false;
    let sawStuds = false;
    let sawReinf = false;
    for (let i = 0; i < scene.meshes.length; i++) {
      const m = scene.meshes[i];
      if (!m || m.isDisposed()) continue;
      if (
        m.name === 'brass_shell_casings_thin' ||
        m.name === 'bullet_impact_marks_thin' ||
        m.name === 'tracer_beam_0' ||
        m.name === 'blast_flash_pool_0' ||
        m.metadata?.isDebrisPool === true ||
        m.metadata?.isSmokePlume === true ||
        (!sawRebar && m.name.endsWith('_concrete_rebar') && m.getTotalVertices() > 0 && (sawRebar = true)) ||
        (!sawStuds && m.name.endsWith('_wood_studs') && m.getTotalVertices() > 0 && (sawStuds = true)) ||
        (!sawReinf && m.name.endsWith('_hard_reinforcement') && m.getTotalVertices() > 0 && (sawReinf = true))
      ) {
        prewarmMeshes.push(m);
      }
    }
    const savedMeshStates: Array<{
      mesh: AbstractMesh;
      enabled: boolean;
      visible: boolean;
      alwaysSelect: boolean;
      thinCount: number;
    }> = [];
    const seenPrewarm = new Set<AbstractMesh>();
    const reenabledParents: Array<{ node: TransformNode; prev: boolean }> = [];
    const seenParents = new Set<TransformNode>();
    for (let i = 0; i < prewarmMeshes.length; i++) {
      const m = prewarmMeshes[i];
      if (!m || m.isDisposed() || seenPrewarm.has(m)) continue;
      seenPrewarm.add(m);
      let p = m.parent;
      while (p) {
        if (p instanceof TransformNode && !seenParents.has(p) && !p.isEnabled(false)) {
          seenParents.add(p);
          reenabledParents.push({ node: p, prev: false });
          p.setEnabled(true);
        }
        p = p.parent;
      }
      const isThin =
        m instanceof Mesh &&
        (m.hasThinInstances || m.name.includes('_thin_') || m.name.includes('thin_'));
      const prevThin = isThin && m instanceof Mesh ? m.thinInstanceCount : -1;
      savedMeshStates.push({
        mesh: m,
        enabled: m.isEnabled(false),
        visible: m.isVisible,
        alwaysSelect: m.alwaysSelectAsActiveMesh,
        thinCount: prevThin,
      });
      m.setEnabled(true);
      m.isVisible = true;
      m.alwaysSelectAsActiveMesh = true;
      if (isThin && m instanceof Mesh && m.thinInstanceCount === 0) {
        m.thinInstanceCount = 1;
      }
    }

    // Enable viewmodel + avatar HUD BEFORE collecting meshes so all 1P weapon, lens, and avatar shaders compile in Pass 2!
    viewmodel.setVisible(true);
    hudAvatarPaperDoll.setVisible(true);

    // Also include every enabled visible world, viewmodel, and avatar HUD mesh so off-frustum map/viewmodel meshes never compile mid-pan or on Deploy!
    const extraAlwaysSelect: Array<{ mesh: AbstractMesh; prev: boolean }> = [];
    const worldAndHudMeshes = [
      ...scene.meshes,
      ...viewmodel.getMeshes(),
      ...hudAvatarPaperDoll.getMeshes(),
    ];
    for (let i = 0; i < worldAndHudMeshes.length; i++) {
      const m = worldAndHudMeshes[i];
      if (
        !m ||
        m.isDisposed() ||
        seenPrewarm.has(m) ||
        parkedMapMeshes.has(m) ||
        (m.layerMask & GUNSMITH_LAYER_MASK) !== 0 ||
        m.metadata?.isShadowOnlyProxy === true ||
        !m.isEnabled() ||
        !m.isVisible ||
        m.getTotalVertices() <= 0
      ) {
        continue;
      }
      seenPrewarm.add(m);
      extraAlwaysSelect.push({ mesh: m, prev: m.alwaysSelectAsActiveMesh });
      m.alwaysSelectAsActiveMesh = true;
    }

    // Prewarm the remaining cold-map, 1P viewmodel, and 3P bot-weapon PBR permutations during Boot Pass 2
    // so cold map switches, Gunsmith weapon/finish switches, and Deploy trigger ZERO shader links!
    addPermProxy('untex', {});
    addPermProxy('untex_noshadow', { receiveShadows: false });
    addPermProxy('untex_nouv', { stripUv: true });
    addPermProxy('untex_nouv_noshadow', { stripUv: true, receiveShadows: false, forceIrradiance: true });
    addPermProxy('albedo_nouv_noshadow', {
      albedoTex: permAlbedoGammaOpaque,
      stripUv: true,
      receiveShadows: false,
      forceIrradiance: true,
    });
    addPermProxy('albedo_gamma', { albedoTex: permAlbedoGammaOpaque });
    addPermProxy('forged_uv1', { albedoTex: permAlbedoGammaOpaque, bump: true, forgedOrm: true });
    addPermProxy('forged_uv1_surf', {
      albedoTex: permAlbedoGammaOpaque,
      bump: true,
      forgedOrm: true,
      worldSurface: true,
    });
    addPermProxy('forged_uv1_surf_noshadow', {
      albedoTex: permAlbedoGammaOpaque,
      bump: true,
      forgedOrm: true,
      worldSurface: true,
      receiveShadows: false,
    });
    const volShaftPrewarm = buildVolumetricShaftBatch(
      scene,
      '__boot_perm_vol_shaft',
      [{ topPos: new Vector3(0, -17, 0), bottomPos: new Vector3(0, -19, 0), topRadius: 0.1, bottomRadius: 0.2 }],
      new Color3(1, 0.96, 0.9),
      0.12,
    );
    if (volShaftPrewarm) {
      volShaftPrewarm.mesh.alwaysSelectAsActiveMesh = true;
      volShaftPrewarm.mesh.isVisible = true;
      prewarmPermMeshes.push(volShaftPrewarm.mesh);
    }
    addPermProxy('thin_2s_bump', { albedoTex: permAlbedoLinearOpaque, bump: true, twoSided: true, thin: true });
    addPermProxy('thin_2s_bump_fi', { albedoTex: permAlbedoLinearOpaque, bump: true, twoSided: true, thin: true, forceIrradiance: true });
    addPermProxy('thin_2s_emissive', { albedoTex: permAlbedoLinearOpaque, emissive: true, twoSided: true, thin: true });
    addPermProxy('thin_2s_gltf_orm', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      twoSided: true,
      thin: true,
    });
    addPermProxy('thin_2s_gltf_orm_nobump', {
      albedoTex: permAlbedoLinearOpaque,
      bump: false,
      gltfOrm: true,
      twoSided: true,
      thin: true,
    });
    // Prewarm untextured StandardMaterial (unlit + lit + non-uniformly scaled ALPHABLEND tracer) with FOG
    // so first-shot tracers, muzzles, bullet impacts, and debris incur 0 runtime shader links!
    for (const cfg of [
      { tag: 'unlit', unlit: true, alpha: 1.0, nonUnif: false },
      { tag: 'lit', unlit: false, alpha: 1.0, nonUnif: false },
      { tag: 'unlit_alpha_nonunif', unlit: true, alpha: 0.42, nonUnif: true },
    ]) {
      const sq = MeshBuilder.CreateBox(`__boot_perm_std_${cfg.tag}`, { size: 0.04 }, scene);
      sq.position.set(0, -18, 0);
      if (cfg.nonUnif) sq.scaling.set(1, 1, 2.2);
      sq.isPickable = false;
      sq.checkCollisions = false;
      sq.receiveShadows = false;
      sq.alwaysSelectAsActiveMesh = true;
      const sm = new StandardMaterial(`__boot_perm_std_mat_${cfg.tag}`, scene);
      sm.emissiveColor = new Color3(1, 0.9, 0.6);
      sm.diffuseColor = Color3.Black();
      sm.disableLighting = cfg.unlit;
      if (cfg.alpha < 1.0) {
        sm.alpha = cfg.alpha;
        sm.alphaMode = Constants.ALPHA_ADD;
      }
      sq.material = sm;
      prewarmPermMeshes.push(sq);
    }
    addPermProxy('thin_2s_alpha', {
      albedoTex: permAlbedoLinearAlpha,
      bump: true,
      twoSided: true,
      alphaTest: true,
      thin: true,
    });
    addPermProxy('thin_2s_alpha_fi', {
      albedoTex: permAlbedoLinearAlpha,
      bump: true,
      twoSided: true,
      alphaTest: true,
      thin: true,
      forceIrradiance: true,
    });
    addPermProxy('world_albedo_bump_nonunif', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      receiveShadows: true,
      nonUniformScale: true,
      gltfNoOverAlpha: true,
    });
    addPermProxy('world_albedo_alphablend_bump_2s', {
      albedoTex: permAlbedoLinearAlpha,
      bump: true,
      gltfOrm: true,
      twoSided: true,
      alphaBlend: true,
      receiveShadows: true,
      gltfNoOverAlpha: true,
    });
    addPermProxy('world_albedo_alphablend_bump_2s_nonunif', {
      albedoTex: permAlbedoLinearAlpha,
      bump: true,
      gltfOrm: true,
      twoSided: true,
      alphaBlend: true,
      receiveShadows: true,
      nonUniformScale: true,
      gltfNoOverAlpha: true,
    });
    addPermProxy('inst_noshadow', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      receiveShadows: false,
      instanced: true,
    });
    addPermProxy('thin_noshadow', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      receiveShadows: false,
      thin: true,
    });
    addPermProxy('vm_gltf_noao', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      receiveShadows: false,
    });
    addPermProxy('world_gltf_noao', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      receiveShadows: true,
    });
    addPermProxy('vm_gltf_ao', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      ambientGrayscale: true,
      receiveShadows: false,
    });
    addPermProxy('vm_gltf_noao_2s', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      twoSided: true,
      receiveShadows: false,
    });
    addPermProxy('vm_gltf_ao_2s', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      ambientGrayscale: true,
      twoSided: true,
      receiveShadows: false,
    });
    addPermProxy('vm_gltf_noao_nonunif', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      receiveShadows: false,
      nonUniformScale: true,
    });
    addPermProxy('vm_gltf_ao_nonunif', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      ambientGrayscale: true,
      receiveShadows: false,
      nonUniformScale: true,
    });
    addPermProxy('untex_noshadow_nonunif', {
      receiveShadows: false,
      nonUniformScale: true,
    });
    addPermProxy('thin_gltf_ao', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      ambientGrayscale: true,
      receiveShadows: true,
      thin: true,
    });
    addPermProxy('thin_gltf_ao_noshadow', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      ambientGrayscale: true,
      receiveShadows: false,
      thin: true,
    });
    addPermProxy('inst_gltf_ao_noshadow', {
      albedoTex: permAlbedoLinearOpaque,
      bump: true,
      gltfOrm: true,
      ambientGrayscale: true,
      receiveShadows: false,
      instanced: true,
    });

    const thinShadowPrewarm = prewarmPermMeshes.find((m) => m instanceof Mesh && m.hasThinInstances);
    if (thinShadowPrewarm) lightingRig.shadowCasters.push(thinShadowPrewarm);

    applyLobbyHeroCamera(range.mapId, 0);
    fg.setQualityTier('macbook_air_balanced');
    fg.setWorldCamera(fps.camera);
    fg.setViewmodelCamera(fps.viewmodelCamera);
    fg.setShadowTaskDisabled(false);
    bootPrewarmAllViewmodels = true;
    fg.refreshObjectLists();
    scene.render();
    bootPrewarmAllViewmodels = false;
    fg.setQualityTier(settings.graphicsPreset);

    if (thinShadowPrewarm) lightingRig.shadowCasters.pop();

    // Keep the tiny prewarm materials alive (disabled, 0 DC, 0 CPU) so Babylon 9's ref-counted effect cache
    // NEVER evicts their compiled WebGLPrograms before cold map switches, Gunsmith weapon switches, or Deploy!
    for (let i = 0; i < prewarmPermMeshes.length; i++) {
      const m = prewarmPermMeshes[i];
      m.alwaysSelectAsActiveMesh = false;
      m.isVisible = false;
      m.setEnabled(false);
    }
    void prewarmPermMats;
    void prewarmPermTex;

    // Restore pooled bot, world, & HUD prewarm states cleanly
    for (let i = 0; i < extraAlwaysSelect.length; i++) {
      const rec = extraAlwaysSelect[i];
      if (!rec.mesh.isDisposed()) rec.mesh.alwaysSelectAsActiveMesh = rec.prev;
    }
    for (let i = 0; i < savedMeshStates.length; i++) {
      const s = savedMeshStates[i];
      if (s.mesh.isDisposed()) continue;
      if (s.thinCount >= 0 && s.mesh instanceof Mesh) {
        s.mesh.thinInstanceCount = s.thinCount;
      }
      s.mesh.alwaysSelectAsActiveMesh = s.alwaysSelect;
      s.mesh.isVisible = s.visible;
      s.mesh.setEnabled(s.enabled);
    }
    for (let i = 0; i < reenabledParents.length; i++) {
      const rp = reenabledParents[i];
      if (!rp.node.isDisposed()) rp.node.setEnabled(rp.prev);
    }
    hudAvatarPaperDoll.setVisible(false);
    viewmodel.setVisible(skipMenuBoot);

    // Pass 3: Paint clean initial Lobby Hero Vista (or live FPS view if skipMenuBoot)
    range.update(0, fps.camera.position, !skipMenuBoot);
    fg.setShadowTaskDisabled(!skipMenuBoot);
    fg.refreshObjectLists();
    scene.render();
    hasRenderedOnce = true;
    lastRenderedWasGunsmith = false;
  } catch (err) {
    bootPrewarmAllViewmodels = false;
    console.warn('[SUPERSTRIKE] FrameGraph boot warmup fallback:', err);
    gunsmithShowcase.setActive(false);
    hudAvatarPaperDoll.setVisible(false);
    viewmodel.setVisible(skipMenuBoot);
    fg.setWorldCamera(fps.camera);
    fg.setViewmodelCamera(fps.viewmodelCamera);
    fg.refreshObjectLists();
  }

  if (skipMenuBoot) {
    prewarmRagdollResources(scene);
    await gadgets.prewarmMaterialsAsync();
  }

  // Pre-warm Babylon single & multi raycast caches on boot (simulation warmup runs once below)
  const warmupRay = fps.getAimRay();
  const warmRayObj = new Ray(warmupRay.origin, warmupRay.direction, 80);
  const pickPred = (m: { isEnabled: () => boolean; isPickable: boolean; metadata?: { isViewmodel?: boolean } }) =>
    m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true;
  scene.pickWithRay(warmRayObj, pickPred);
  scene.multiPickWithRay(warmRayObj, pickPred);

  const telemetry = new PerformanceTelemetry(
    scene,
    engineCtx,
    fg.active,
    lightingRig.interiorLights.size,
  );

  const applyPlayerSettings = (nextSettings: PlayerSettings): PlayerSettings => {
    settings = {
      ...nextSettings,
      keybinds: { ...nextSettings.keybinds },
    };
    savePlayerSettings(settings);
    fps.setSettings(settings);
    intel.setKeybinds(settings.keybinds);
    weapon.setPreferences(settings.toggleAds, settings.screenShakeStrength);
    weapon.reloadKeyCode = settings.keybinds.reload;
    weapon.meleeKeyCode = settings.keybinds.melee;
    weapon.adsAltKeyCode = settings.keybinds.adsAlt;
    weapon.allowInspectOnKeyI = !Object.values(settings.keybinds).includes('KeyI');
    audio.setVolumes(settings.masterVolume, settings.sfxVolume);
    portalAudio.setVolumes(settings.masterVolume, settings.sfxVolume);
    engineCtx.scaleSettings.maxEffectiveDpr =
      settings.graphicsPreset === 'high_fidelity'
        ? 1.5
        : settings.graphicsPreset === 'laptop_performance'
          ? 1.0
          : 1.25;
    engineCtx.scaleSettings.renderScale = settings.renderScale;
    engineCtx.scaleSettings.dynamicResolution = settings.dynamicResolution;
    engineCtx.applyHardwareScaling();
    fg.setQualityTier(settings.graphicsPreset);
    hud?.syncSettings(settings);
    return settings;
  };
  weapon.reloadKeyCode = settings.keybinds.reload;
  weapon.meleeKeyCode = settings.keybinds.melee;
  weapon.adsAltKeyCode = settings.keybinds.adsAlt;
  weapon.onFireBlockedAttempt = (isAds) => {
    if (gadgets.isShieldExtended()) {
      if (isAds) {
        // Right-click / [X] ADS seamlessly collapses AEGIS shield so players are NEVER trapped in shield lock!
        gadgets.toggleAegisShieldExtend();
        weapon.setFireBlocked(gadgets.isShieldExtended());
        weapon.setSyntheticAds(true);
      } else {
        audio.playMechanicalClick('dry_fire');
        gadgets.showToast('SHIELD EXTENDED — PRESS [F] OR [RMB] TO COLLAPSE & FIRE');
      }
    }
  };
  let wasPointerLocked = false;
  let suppressAutoPauseUntilMs = 0;
  fps.onPointerLockChanged = (locked) => {
    if (
      wasPointerLocked &&
      !locked &&
      performance.now() >= suppressAutoPauseUntilMs &&
      hud &&
      !hud.isAnyModalOpen() &&
      !isModalMatchPhase() &&
      !mapTransitionInFlight &&
      intel.getMode() !== 'killcam'
    ) {
      // Single-ESC pause: exiting Pointer Lock during active gameplay opens Pause Menu immediately (C8)!
      hud.setPauseMenuOpen(true);
    }
    wasPointerLocked = locked;
  };

  let mainMenuLaunchInFlight = false;

  // Interactive 360-degree weapon orbit drag & zoom while 3D Gunsmith is open
  let gunsmithDragging = false;
  let gunsmithLastX = 0;
  let gunsmithLastY = 0;
  window.addEventListener('pointerdown', (e) => {
    if (!hud?.isGunsmithOpen() || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, input, .gs-stats-panel, .gs-bottom-rack, .fps-topbar')) {
      return;
    }
    gunsmithDragging = true;
    gunsmithLastX = e.clientX;
    gunsmithLastY = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (!gunsmithDragging || !hud?.isGunsmithOpen()) return;
    const dx = e.clientX - gunsmithLastX;
    const dy = e.clientY - gunsmithLastY;
    gunsmithLastX = e.clientX;
    gunsmithLastY = e.clientY;
    gunsmithShowcase.orbitBy(dx, dy);
    wakeMenuRenderNow();
  });
  window.addEventListener('pointerup', () => {
    gunsmithDragging = false;
  });
  window.addEventListener(
    'wheel',
    (e) => {
      if (!hud?.isGunsmithOpen()) return;
      gunsmithShowcase.zoomBy(e.deltaY);
      wakeMenuRenderNow();
    },
    { passive: true },
  );

  hud = new RangeHud(hudRoot, uiRoot, initialLoadout, settings, {
    onRequestLock: () => {
      if (hud.isAnyModalOpen() || isModalMatchPhase() || mapTransitionInFlight) return;
      audio.unlock();
      portalAudio.unlock();
      fps.requestPointerLock();
    },
    onUiSound: (kind) => {
      // Never synchronously allocate AudioContext + ConvolverNode on passive mouseenter hover!
      if (kind !== 'hover') {
        audio.unlock();
      }
      if (kind === 'hover') audio.playUiHover();
      else if (kind === 'equip') audio.playUiEquip();
      else if (kind === 'confirm') audio.playUiConfirm();
      else audio.playUiClick();
    },
    onSelectLoadout: (nextLoadout, explicitSlot) => {
      const targetSlot: 'primary' | 'secondary' | 'melee' =
        explicitSlot ??
        (isMeleeWeapon(nextLoadout.weaponId)
          ? 'melee'
          : isSecondaryWeapon(nextLoadout.weaponId)
            ? 'secondary'
            : 'primary');
      const inLiveGunGame =
        roundManager.getMode() === 'gun_game' && roundManager.getPhase() === 'action_phase';
      if (targetSlot === 'melee') {
        operatorSelection.knifeLoadout = { ...nextLoadout };
        roundManager.setLocalPreferredKnife(nextLoadout.weaponId);
        if (!inLiveGunGame) {
          operatorSelection.activeSlot = 'melee';
          gadgets.setShieldStowed(true);
          weapon.setFireBlocked(false);
        }
      } else if (targetSlot === 'secondary') {
        operatorSelection.secondaryLoadout = { ...nextLoadout };
        if (!inLiveGunGame) {
          operatorSelection.activeSlot = 'secondary';
          gadgets.setShieldStowed(true);
          weapon.setFireBlocked(false);
        }
      } else {
        operatorSelection.primaryLoadout = { ...nextLoadout };
        if (!inLiveGunGame) {
          operatorSelection.activeSlot = 'primary';
          gadgets.setShieldStowed(false);
          weapon.setFireBlocked(gadgets.isShieldExtended());
        }
      }
      if (inLiveGunGame) {
        // Keep active Gun Game tier weapon locked while applying updated preferred knife/camo/reticle
        equipLocalGunGameTierWeapon(roundManager.getSnapshot().localGunGameTier, false);
      } else {
        // Defer hidden 1P FPS viewmodel rebuild while Gunsmith is open so every slot/weapon/optic/finish click stays < 3 ms!
        weapon.equipLoadout(nextLoadout, undefined, false, hud.isGunsmithOpen());
      }
      gunsmithShowcase.setLoadout(nextLoadout);
      hud.syncOperatorSelection(operatorSelection);
      persistGunOptionsToCookie();
      ensureLoadoutAssetsLoaded(nextLoadout);
      if (hud.isGunsmithOpen()) {
        fg.refreshWorldListOnly();
      } else {
        fg.refreshViewmodelList();
      }
      wakeMenuRenderNow();
    },
    onPreviewLoadout: (previewLoadout) => {
      if (!hud.isGunsmithOpen()) return;
      latestGunsmithPreviewLoadout = previewLoadout;
      const target = previewLoadout ?? weapon.getLoadout();
      gunsmithShowcase.setLoadout(target);
      ensureLoadoutAssetsLoaded(target);
      fg.refreshWorldListOnly();
      wakeMenuRenderNow();
    },
    onGunsmithStateChanged: (open, focusSlot) => {
      gunsmithShowcase.setActive(open);
      if (open) {
        latestGunsmithPreviewLoadout = null;
        const curLoadout = weapon.getLoadout();
        gunsmithShowcase.setLoadout(curLoadout);
        ensureLoadoutAssetsLoaded(curLoadout);
        gunsmithShowcase.focusSlot(focusSlot, true);
        fg.setWorldCamera(gunsmithShowcase.camera);
        fg.setViewmodelCamera(undefined);
        fg.setShadowTaskDisabled(true);
        viewmodel.setVisible(false);
        gadgets.setViewmodelVisible(false);
      } else {
        latestGunsmithPreviewLoadout = null;
        // Flush deferred 1P viewmodel rebuild ONCE when exiting Gunsmith directly back into active gameplay
        if (!hud.isMainMenuOpen()) {
          weapon.flushDeferredViewmodelRebuild();
          viewmodel.prewarmLoadout(operatorSelection.primaryLoadout);
          viewmodel.prewarmLoadout(operatorSelection.secondaryLoadout);
          viewmodel.prewarmLoadout(operatorSelection.knifeLoadout);
        }
        fg.setWorldCamera(intel.getMode() === 'fps' ? fps.camera : intel.intelCamera);
        fg.setViewmodelCamera(fps.viewmodelCamera);
        fg.setShadowTaskDisabled(hud.isMainMenuOpen() || hud.isAnyModalOpen());
        syncInputLock();
      }
      fg.refreshObjectLists();
      // Only force an immediate 3D redraw when entering Gunsmith or returning to an active 3D view (Play / In-Match);
      // opaque static modals (LAN / Settings) paint instantly on frame 1!
      wakeMenuRenderNow(open || !hud.isStaticOverlayOpen());
    },
    onRequestInstantRespawn: () => {
      roundManager.requestInstantRespawn();
    },
    onEndEndlessRun: () => {
      hud.setPauseMenuOpen(false);
      roundManager.endEndlessRunEarly();
      staticModalSettleFrames = 1;
      wakeMenuRenderNow(true);
    },
    onChangeSettings: (nextSettings) => {
      applyPlayerSettings(nextSettings);
      wakeMenuRenderNow(false);
    },
    onChangeDummyArmor: (hp) => {
      range.setDummyArmorHp(hp);
    },
    onDrawerToggle: () => {
      syncInputLock();
      // Only redraw when leaving Gunsmith into Play or when no world frame has been painted yet;
      // switching Play <-> Custom Lobby <-> Settings or In-Match -> Pause reuses the already-painted canvas frame!
      const needsRedraw = !hasRenderedOnce || (lastRenderedWasGunsmith && !hud.isGunsmithOpen() && !hud.isStaticOverlayOpen());
      wakeMenuRenderNow(needsRedraw);
    },
    onSelectOperator: (opId, primaryId, secGadgetId) => {
      applyOperatorSelection(opId, primaryId, secGadgetId, false);
      updatePlayerProfilePreference({ operatorId: opId });
      persistGunOptionsToCookie();
    },
    onSelectPrimaryAttachment: (kind, value) => {
      if (kind === 'optic') {
        operatorSelection.primaryLoadout = {
          ...operatorSelection.primaryLoadout,
          optic: value as WeaponLoadout['optic'],
        };
      } else if (kind === 'barrel') {
        operatorSelection.primaryLoadout = {
          ...operatorSelection.primaryLoadout,
          barrel: value as WeaponLoadout['barrel'],
        };
      } else {
        operatorSelection.primaryLoadout = {
          ...operatorSelection.primaryLoadout,
          grip: value as WeaponLoadout['grip'],
        };
      }
      // AEGIS shares the same P226 MK25 across [1] shield-held and [2] stowed slots — sync attachments cleanly!
      if (operatorSelection.primaryLoadout.weaponId === operatorSelection.secondaryLoadout.weaponId) {
        operatorSelection.secondaryLoadout = { ...operatorSelection.primaryLoadout };
      }
      if (
        operatorSelection.activeSlot === 'primary' &&
        roundManager.getMode() !== 'gun_game'
      ) {
        weapon.equipLoadout(operatorSelection.primaryLoadout);
        gunsmithShowcase.setLoadout(operatorSelection.primaryLoadout);
        hud.syncLoadout(operatorSelection.primaryLoadout);
        fg.refreshObjectLists();
      }
      hud.syncOperatorSelection(operatorSelection);
      persistGunOptionsToCookie();
      wakeMenuRenderNow();
    },
    onConfirmOperatorReady: () => {
      roundManager.confirmOperatorReady();
    },
    onStartBombMatch: () => {
      const team = roundManager.getMode() === 'sandbox'
        ? OPERATORS[operatorSelection.operatorId].team
        : roundManager.getLocalTeam();
      roundManager.startMatch('bomb_5v5', { localTeam: team });
    },
    onStartGameMode: (mode) => {
      const preservedTeam: TeamSide =
        mode === 'training_grounds' || mode === 'ffa' || mode === 'gun_game' || mode === 'endless'
          ? 'attacker'
          : roundManager.getMode() === 'sandbox'
            ? OPERATORS[operatorSelection.operatorId].team
            : roundManager.getLocalTeam();
      roundManager.startMatch(mode, { localTeam: preservedTeam });
    },
    onMainMenuPlay: (mode, mapId, side) => {
      if (mainMenuLaunchInFlight) return;
      mainMenuLaunchInFlight = true;
      audio.unlock();
      portalAudio.unlock();
      const needsMapWait = range.mapId !== mapId || (pendingMapId !== null && pendingMapId !== range.mapId);
      if (mode !== 'bomb_5v5' && !needsMapWait) {
        fps.requestPointerLock();
      }
      if (needsMapWait) {
        hud.setLaunchLoading(true, mapId);
      }
      void (async () => {
        try {
          if (pendingMapId === mapId && activeMapLoadPromise) {
            await activeMapLoadPromise;
          }
          if (range.mapId !== mapId) {
            await loadMap(mapId, 0);
          } else if (mode !== 'sandbox') {
            await ensureActiveNavMeshReady();
          }
          const requiredWeaponRels =
            mode === 'gun_game'
              ? [
                  `weapons/${GUN_GAME_LADDER[0]}.glb`,
                  `weapons/${GUN_GAME_LADDER[1]}.glb`,
                  `weapons/${operatorSelection.knifeLoadout.weaponId}.glb`,
                ]
              : [
                  `weapons/${operatorSelection.primaryLoadout.weaponId}.glb`,
                  `weapons/${operatorSelection.secondaryLoadout.weaponId}.glb`,
                ];
          const activeOpticRel = OPTICS[weapon.getLoadout().optic]?.glbRel;
          if (activeOpticRel) {
            requiredWeaponRels.push(activeOpticRel);
          }
          let loadedAnyRequiredAsset = false;
          for (const rel of requiredWeaponRels) {
            if (!assets.hasContainer(rel)) {
              await assets.loadContainer(rel);
              loadedAnyRequiredAsset = true;
            }
          }
          if (loadedAnyRequiredAsset) {
            weapon.refreshViewmodelMesh();
            lightingRig.enforceClusteredMaterialCompatibility();
            fg.refreshObjectLists();
          } else if (weapon.flushDeferredViewmodelRebuild()) {
            lightingRig.enforceClusteredMaterialCompatibility();
            fg.refreshObjectLists();
          }
          hud.closeAllOverlays();
          if (mode === 'sandbox') {
            roundManager.returnToSandbox();
          } else {
            const team: TeamSide =
              mode === 'training_grounds' || mode === 'ffa' || mode === 'gun_game' || mode === 'endless'
                ? 'attacker'
                : side;
            roundManager.startMatch(mode, { localTeam: team });
          }
          fps.syncCameraNow();
          hud.syncMatchSnapshot(roundManager.getSnapshot(fps.getState().footPosition));
          syncInputLock();
          if (mode !== 'bomb_5v5') {
            fps.requestPointerLock();
          }
        } catch (err) {
          console.error('[SUPERSTRIKE] Failed to launch match from menu:', err);
          hud.setMainMenuOpen(true);
        } finally {
          hud.setLaunchLoading(false);
          mainMenuLaunchInFlight = false;
        }
      })();
    },
    onSelectLobbyMap: (mapId) => {
      updatePlayerProfilePreference({ mapId });
      wakeMenuRenderNow();
      if (range.mapId === mapId && (!pendingMapId || pendingMapId === mapId)) {
        hud.setLobbyMapLoading(null);
        return;
      }
      if (!mapWorldCache.has(mapId)) {
        hud.setLobbyMapLoading(mapId);
      }
      void loadMap(mapId, 0, { deferNavMesh: true, skipWhenReady: true });
    },
    onSelectLobbyMode: (mode) => {
      updatePlayerProfilePreference({ gameMode: mode });
    },
    onSkipPrepPhase: () => {
      if (
        roundManager.getPhase() === 'prep_phase' &&
        (!netSync.session.isConnected() || netSync.session.getIsHost())
      ) {
        roundManager.skipCurrentPhaseTimer();
        fps.syncCameraNow();
        syncInputLock();
        fps.requestPointerLock();
      }
    },
    onReturnToSandbox: () => {
      roundManager.returnToSandbox();
    },
    onSelectCameraId: (camId) => {
      intel.selectCameraById(camId);
    },
    onSelectMap: (mapId, sitePairIndex = 0) => {
      updatePlayerProfilePreference({ mapId });
      wakeMenuRenderNow();
      if (mapId === range.mapId && sitePairIndex !== range.activeSitePairIndex) {
        const sites = range.setActiveSitePair(sitePairIndex);
        intel.setBombSites(sites);
        roundManager.setBombSites(sites);
        hud.syncMapSelection(mapId, sitePairIndex);
        return;
      }
      void loadMap(mapId, sitePairIndex);
    },
    onShellTabChanged: (tab, open) => {
      if (open && tab === 'lobby') {
        if (lanDiscovery.isUsernameConfirmed()) {
          lanDiscovery.startScanning();
        }
        hud.syncLanSnapshot(lanDiscovery.getSnapshot());
      } else if (!netSync.session.isConnected()) {
        lanDiscovery.stopScanning();
      }
    },
    onP2pCreateRoom: (transport, mapId, mode) => {
      if (lanDiscovery.isUsernameConfirmed()) {
        lanDiscovery.startScanning();
      }
      netSync.createRoom({
        transport,
        config: {
          mapId: mapId ?? pendingMapId ?? range.mapId,
          mode: mode ?? 'ffa',
          sitePairIndex: 0,
        },
      });
    },
    onP2pJoinRoom: (roomCode, transport) => {
      if (lanDiscovery.isUsernameConfirmed()) {
        lanDiscovery.startScanning();
      }
      netSync.joinRoom(roomCode, { transport });
    },
    onP2pLeaveRoom: () => {
      netSync.leaveRoom();
    },
    onP2pToggleTeam: () => {
      const me = netSync.session.getMembers().find((m) => m.peerId === netSync.session.getLocalPeerId());
      const nextTeam: TeamSide = me?.team === 'attacker' ? 'defender' : 'attacker';
      const nextOp: OperatorId = nextTeam === 'attacker' ? 'vulcan' : 'volt';
      applyOperatorSelection(nextOp, undefined, undefined, true);
      netSync.session.updateLocalMember({
        team: nextTeam,
        operatorId: nextOp,
        callsign:
          lanDiscovery.isUsernameConfirmed() && lanDiscovery.getUsername()
            ? lanDiscovery.getUsername()
            : OPERATORS[nextOp].callsign,
      });
    },
    onP2pUpdateConfig: (patch) => {
      netSync.session.updateLobbyConfig(patch);
    },
    onP2pLaunchMatch: () => {
      netSync.launchMatchFromHost();
    },
    onLanConfirmUsername: (username) => {
      const ok = lanDiscovery.confirmUsername(username);
      if (ok && netSync.session.isConnected()) {
        netSync.session.updateLocalMember({ callsign: lanDiscovery.getUsername() });
      }
      return ok;
    },
    onLanChangeUsername: () => {
      lanDiscovery.requestChangeUsername();
    },
    onLanSetGroupCode: (code) => {
      lanDiscovery.setCustomGroupCode(code);
    },
    onSkipFinalKillcam: () => {
      finalBulletCutscene.skip();
    },
  });
  applyPlayerSettings(settings);
  hud.syncMapSelection(range.mapId, 0);
  hud.syncSelectedMode(savedProfile.gameMode);
  hud.syncOperatorSelection(operatorSelection);
  hud.syncP2pSnapshot(netSync.session.getSnapshot());
  hud.syncLanSnapshot(lanDiscovery.getSnapshot());
  if (!skipMenuBoot) {
    hud.setMainMenuOpen(true);
  }

  const recordTargetElimination = (
    targetId: string,
    weaponName: string,
    headshot: boolean,
    wallbang: boolean,
    distanceM: number,
  ): void => {
    const myOp = OPERATORS[operatorSelection.operatorId];
    const ident = dummyIdentityById.get(targetId);
    const victimTeam: TeamSide = ident?.team ?? (myOp.team === 'attacker' ? 'defender' : 'attacker');
    const inMatch = roundManager.getMode() !== 'sandbox';
    // Guard against crediting friendly-team targets as enemy eliminations during 5v5 matches!
    if (inMatch && victimTeam === myOp.team) {
      return;
    }
    const victimCallsign = inMatch
      ? (ident?.callsign ?? targetId.toUpperCase())
      : targetId.toUpperCase();
    roundManager.recordElimination({
      killerCallsign: myOp.callsign,
      killerTeam: myOp.team,
      victimTargetId: targetId,
      victimCallsign,
      victimTeam,
      weaponName,
      headshot,
      wallbang,
      distanceM,
    });
  };

  weapon.onHitReport = (report) => {
    // AI bot & P2P peer eliminations are already recorded authoritatively via botManager/netSync!
    const isAiBotTarget = Boolean(botManager.getBotBySlotId(report.targetId));
    const isRemotePeerTarget = netSync
      .getTelemetry()
      .remotePeers.some((p) => p.peerId === report.targetId);
    const suppressOptimisticClientFlash =
      netSync.session.isConnected() &&
      !netSync.session.getIsHost() &&
      (isAiBotTarget || isRemotePeerTarget);
    if (!suppressOptimisticClientFlash) {
      hud.flashHit(report);
      const activeWepId = report.weaponId ?? weapon.getLoadout().weaponId;
      const activeSpec = WEAPONS[activeWepId];
      // Cap single-hit damage at 100 effective HP so 40x headshot lethality never inflates Damage Dealt to 1680+
      const effectiveDamage = Math.min(100, Math.max(0, report.damage));
      matchStats.recordHit({
        weaponId: activeWepId,
        weaponName: activeSpec.name,
        damage: effectiveDamage,
        zone: report.zone,
      });
      if (report.killed) {
        const myTeam = roundManager.getLocalSlot()?.team ?? OPERATORS[operatorSelection.operatorId].team;
        const botTarget = botManager.getBotBySlotId(report.targetId);
        lastLethalShot = {
          muzzlePos: getLocalMuzzleWorldPos(),
          hitPos: [report.point.x, report.point.y, report.point.z],
          shooterCallsign: 'YOU',
          shooterTeam: myTeam,
          victimCallsign: botTarget?.callsign ?? report.targetId.toUpperCase(),
          victimTeam: botTarget?.team ?? (myTeam === 'attacker' ? 'defender' : 'attacker'),
          weaponId: activeWepId,
          weaponName: activeSpec.name,
          headshot: report.zone === 'head',
          wallbang: Boolean(report.wallbang),
          isMelee: Boolean(report.melee || isMeleeWeapon(activeWepId)),
          distanceM: report.distance,
          timestampMs: performance.now(),
        };
        matchStats.recordKill({
          weaponId: activeWepId,
          weaponName: activeSpec.name,
          headshot: report.zone === 'head',
          wallbang: Boolean(report.wallbang),
          isMelee: Boolean(report.melee || isMeleeWeapon(activeWepId)),
          distanceM: report.distance,
        });
      }
      // Refresh post-match Victory stat screen immediately when this lethal hit triggered match_victory
      // (botManager.damageBot -> roundManager.recordElimination fires before weapon.onHitReport!)
      if (
        roundManager.getPhase() === 'match_victory' &&
        !finalBulletCutscene.isPlaying() &&
        !hud.isMainMenuOpen() &&
        !hud.isGunsmithOpen()
      ) {
        hud.showVictoryOverlayNow(
          roundManager.getSnapshot(fps.getState().footPosition),
          matchStats.getSnapshot(),
        );
      }
    }
    if (report.killed && !isAiBotTarget && !isRemotePeerTarget) {
      recordTargetElimination(
        report.targetId,
        weapon.getHudSnapshot().weaponName,
        report.zone === 'head',
        Boolean(report.wallbang),
        report.distance,
      );
    }
  };

  const bindBlastHandler = (): void => {
    range.setBlastEliminationHandler((targetId, distanceM) => {
      recordTargetElimination(targetId, lastExplosiveWeaponName, false, false, distanceM);
    });
  };
  bindBlastHandler();

  const buildNavMeshForActiveMap = async (expectedSeq: number): Promise<boolean> => {
    const nextNav = new TacticalNavMeshManager();
    const ok = await nextNav.buildFromMeshes(range.navSourceMeshes, {
      softWalls: range.killhouse.softWalls,
      barricades: range.killhouse.barricades,
      glassPanes: range.killhouse.glassPanes,
      hatches: range.killhouse.ceilingHatches,
      cs: 0.22,
      ch: 0.16,
      tileSize: 32,
      maxObstacles: 64,
      mapCacheKey: range.mapId,
    });
    if (expectedSeq !== mapLoadSeq) {
      nextNav.dispose();
      return false;
    }
    navMesh.dispose();
    navMesh = nextNav;
    botManager.setWorldContext(range, navMesh);
    return ok;
  };

  const ensureActiveNavMeshReady = (): Promise<boolean> => {
    if (navMesh.isReady()) return Promise.resolve(true);
    if (!firingRangeNavMeshPromise) {
      const seq = mapLoadSeq;
      firingRangeNavMeshPromise = buildNavMeshForActiveMap(seq).finally(() => {
        if (seq === mapLoadSeq) {
          firingRangeNavMeshPromise = null;
        }
      });
    }
    return firingRangeNavMeshPromise;
  };

  const loadMap = (
    mapId: MapId,
    sitePairIndex = 0,
    opts?: { deferNavMesh?: boolean; skipWhenReady?: boolean },
  ): Promise<{
    mapId: MapId;
    mapName: string;
    navMeshReady: boolean;
    calloutCount: number;
    cctvCount: number;
  }> => {
    const seq = ++mapLoadSeq;
    pendingMapId = mapId;
    const run = (async () => {
      const extraWeapons: WeaponId[] = [
        operatorSelection.primaryLoadout.weaponId,
        operatorSelection.secondaryLoadout.weaponId,
      ];
      if (!hud.isMainMenuOpen()) {
        hud.setMapTransitionOverlay(true, mapId);
      }

      const cachedIncoming = mapWorldCache.get(mapId);
      // Stream required map GLBs (plus legacy anim library for non-V2 maps) BEFORE switching worlds
      const needsAnimLib = !CACHEABLE_V2_MAPS.has(mapId);
      const requiredAssets = cachedIncoming
        ? extraWeapons.map((wid) => `weapons/${wid}.glb`)
        : getRequiredAssetsForMap(mapId, extraWeapons);
      await Promise.all([
        assets.preload(requiredAssets, { concurrency: 6 }),
        needsAnimLib ? ensureOperatorAnimLibraryLoaded() : Promise.resolve(true),
      ]);
      if (seq !== mapLoadSeq) {
        return {
          mapId: range.mapId,
          mapName: range.mapName,
          navMeshReady: navMesh.isReady(),
          calloutCount: range.acousticGraph.getAllRooms().length,
          cctvCount: range.mapCameras.length,
        };
      }

      suppressAutoPauseUntilMs = performance.now() + 1200;
      hud.setPauseMenuOpen(false);
      mapTransitionInFlight = true;
      try {
        killcam.stopPlayback();
        killcam.resetRecording();
        restoreLiveViewmodelWeapon();
        applyCameraFeedMode('fps');

        botManager.clearAllBots();
        empLightTimers.clear();
        gunshotRadarBlips.length = 0;
        cachedMinimapRoomsMapId = null;
        firingRangeNavMeshPromise = null;
        weapon.clearAllBulletImpacts();
        gadgets.clearAllDeployed();
        explosives.resetForNewRound();

        const sameMapCached = range.mapId === mapId ? mapWorldCache.get(mapId) : undefined;
        if (sameMapCached) {
          if (sameMapCached.dirtyForReset) {
            const preResetMeshes = new Set(scene.meshes);
            const preResetNodes = new Set(scene.transformNodes);
            range.resetForNewRound();
            if (navMesh.isReady()) {
              navMesh.syncDestructibles();
            }
            for (let i = 0; i < scene.meshes.length; i++) {
              const m = scene.meshes[i];
              if (!preResetMeshes.has(m)) sameMapCached.ownedMeshes.push(m);
            }
            for (let i = 0; i < scene.transformNodes.length; i++) {
              const n = scene.transformNodes[i];
              if (!preResetNodes.has(n)) sameMapCached.ownedNodes.push(n);
            }
            sameMapCached.dirtyForReset = false;
          }
          if (range.activeSitePairIndex !== sitePairIndex) {
            range.setActiveSitePair(sitePairIndex);
          }
        } else {
          const outgoingCached = mapWorldCache.get(range.mapId);
          if (outgoingCached) {
            parkMapWorld(outgoingCached);
          } else {
            range.dispose();
            navMesh.dispose();
          }

          const targetCached = mapWorldCache.get(mapId);
          if (targetCached) {
            unparkMapWorld(targetCached);
            range = targetCached.world;
            navMesh = targetCached.navMesh;
            if (range.activeSitePairIndex !== sitePairIndex) {
              range.setActiveSitePair(sitePairIndex);
            }
            scene.clearColor = range.skyColor.clone();
            fg.setClearColor(range.skyColor);
            lightingRig.rebuildForMap(range.lightSpecs, {
              sunDirection: range.sunDirection,
              sunColor: range.sunColor,
              sunIntensity: range.sunIntensity,
              hemiIntensity: range.hemiIntensity,
              shadowCasters: range.shadowCasters,
            });
          } else {
            navMesh = new TacticalNavMeshManager();
            // Keep scene.fogMode stable (FOGMODE_EXP2) so cached PBR materials never flip #define FOG across map swaps;
            // maps that don't configure fog get fogDensity = 0 instead of toggling fogMode off/on!
            scene.fogDensity = 0;
            const shouldCache = CACHEABLE_V2_MAPS.has(mapId);
            const preBuildMeshes = shouldCache ? new Set(scene.meshes) : null;
            const preBuildNodes = shouldCache ? new Set(scene.transformNodes) : null;
            range = buildMapFast(mapId, sitePairIndex);
            const mapFogDensity = scene.fogDensity;
            const mapFogColor = scene.fogColor.clone();

            scene.clearColor = range.skyColor.clone();
            fg.setClearColor(range.skyColor);
            lightingRig.rebuildForMap(range.lightSpecs, {
              sunDirection: range.sunDirection,
              sunColor: range.sunColor,
              sunIntensity: range.sunIntensity,
              hemiIntensity: range.hemiIntensity,
              shadowCasters: range.shadowCasters,
            });
            range.bindShootableLights(lightingRig);

            if (shouldCache && preBuildMeshes && preBuildNodes) {
              mapWorldCache.set(mapId, {
                world: range,
                navMesh,
                fogDensity: mapFogDensity,
                fogColor: mapFogColor,
                ownedMeshes: scene.meshes.filter((m) => !preBuildMeshes.has(m)),
                ownedNodes: scene.transformNodes.filter((n) => !preBuildNodes.has(n)),
                savedMeshEnabled: new Map(),
                savedNodeEnabled: new Map(),
                parkedBodies: [],
                parked: false,
                dirtyForReset: false,
              });
            }
          }
        }
        telemetry.setClusteredLightsCount(lightingRig.interiorLights.size);
        applyWorldMistForMap(range.mapId);

        portalAudio.setGraph(range.acousticGraph);
        refreshCombinedBlastTargets();
        const nextDestructionWorld = {
          softWalls: range.killhouse.softWalls,
          concreteVolumes: range.killhouse.concreteVolumes,
          verticalFloors: range.killhouse.verticalFloors,
          ceilingHatches: range.killhouse.ceilingHatches,
          barricades: range.killhouse.barricades,
          glassPanes: range.killhouse.glassPanes,
          clutterProps: range.killhouse.clutterProps,
          shootableLights: range.killhouse.shootableLights,
          ragdolls: range.ragdolls,
          blastTargets: combinedBlastTargets,
        };
        explosives.setWorldRefs(range.killhouse.debris, nextDestructionWorld);
        gadgets.setWorldRefs(range.killhouse.debris, nextDestructionWorld);
        weapon.setTargetHitHandler(compositeHitHandler);
        netSync.setMapWorld(range);
        bindBlastHandler();

        // Synchronously rebind botManager BEFORE any await so disposed map refs can never be touched
        botManager.setWorldContext(range, navMesh);

        range.killhouse.onVaultZonesChanged = () => {
          fps.setVaultZones(range.getActiveVaultZones());
        };
        fps.setVaultZones(range.getActiveVaultZones());
        fps.setRappelZones(range.rappelZones);
        fps.teleportFoot(range.spawnFootPos, range.spawnYawRad, 0);

        rebuildDummyIdentities();
        intel.setBombSites(range.killhouse.bombSites);
        intel.registerMapCameras(range.mapCameras);
        const dSpawn = range.droneSpawns[0];
        if (dSpawn) intel.deployDroneAt(dSpawn.pos, dSpawn.yawRad);
        roundManager.setBombSites(range.killhouse.bombSites);

        hud.syncMapSelection(mapId, range.activeSitePairIndex);
        lightingRig.enforceClusteredMaterialCompatibility();
        fg.refreshObjectLists();
        if (hud.isMainMenuOpen() && intel.getMode() === 'fps') {
          menuDriftSec = 0;
          applyLobbyHeroCamera(range.mapId, 0);
          range.update(0, fps.camera.position, true);
        }

        let navMeshReady = navMesh.isReady();
        if (!navMeshReady) {
          if (!opts?.deferNavMesh) {
            navMeshReady = await buildNavMeshForActiveMap(seq);
            if (seq !== mapLoadSeq) {
              return {
                mapId: range.mapId,
                mapName: range.mapName,
                navMeshReady: navMesh.isReady(),
                calloutCount: range.acousticGraph.getAllRooms().length,
                cctvCount: range.mapCameras.length,
              };
            }
          } else {
            window.setTimeout(() => {
              if (
                seq === mapLoadSeq &&
                !navMesh.isReady() &&
                !mapTransitionInFlight &&
                !hud.isGunsmithOpen()
              ) {
                void ensureActiveNavMeshReady();
              }
            }, 1800);
          }
        }
        if (hud.isMainMenuOpen() && intel.getMode() === 'fps') {
          applyLobbyHeroCamera(range.mapId, menuDriftSec);
          range.update(0, fps.camera.position, true);
        } else {
          fps.syncCameraNow();
          range.update(0, fps.camera.position, false);
        }
        resetSimClockPending = true;
        telemetry.resetSimStats();

        return {
          mapId: range.mapId,
          mapName: range.mapName,
          navMeshReady,
          calloutCount: range.acousticGraph.getAllRooms().length,
          cctvCount: range.mapCameras.length,
        };
      } finally {
        if (seq === mapLoadSeq) {
          suppressAutoPauseUntilMs = performance.now() + 700;
          mapTransitionInFlight = false;
          pendingMapId = null;
          activeMapLoadPromise = null;
          hud.setLobbyMapLoading(null);
          hud.setMapTransitionOverlay(false);
          wakeMenuRenderNow();
        }
      }
    })();
    activeMapLoadPromise = run;
    return run;
  };

  const getMapInfo = () => ({
    mapId: range.mapId,
    mapName: range.mapName,
    activeSitePairIndex: range.activeSitePairIndex,
    sitePairs: range.sitePairs.map((p) => ({
      id: p.id,
      label: p.label,
      floorLabel: p.floorLabel,
    })),
    bombSites: range.killhouse.bombSites.map((s) => ({
      id: s.id,
      callout: s.callout,
      floor: s.floor ?? '1F',
      center: [
        Number(s.center.x.toFixed(2)),
        Number(s.center.y.toFixed(2)),
        Number(s.center.z.toFixed(2)),
      ] as [number, number, number],
    })),
    attackerSpawns: range.attackerSpawns.map((s) => ({
      id: s.id,
      label: s.label,
      position: [
        Number(s.position.x.toFixed(2)),
        Number(s.position.y.toFixed(2)),
        Number(s.position.z.toFixed(2)),
      ] as [number, number, number],
    })),
    defenderSpawns: range.defenderSpawns.map((s) => ({
      id: s.id,
      label: s.label,
      position: [
        Number(s.position.x.toFixed(2)),
        Number(s.position.y.toFixed(2)),
        Number(s.position.z.toFixed(2)),
      ] as [number, number, number],
    })),
    droneVentsCount: range.droneVents.length,
    rappelZonesCount: range.rappelZones.length,
    calloutRoomCount: range.acousticGraph.getAllRooms().length,
    calloutNames: range.acousticGraph.getAllRooms().map((r) => `${r.floor} · ${r.calloutName}`),
    cctvCount: range.mapCameras.length,
    softWallsCount: range.killhouse.softWalls.length,
    barricadesCount: range.killhouse.barricades.length,
    hatchesCount: range.killhouse.ceilingHatches.length,
    verticalFloorsCount: range.killhouse.verticalFloors.length,
    glassPanesCount: range.killhouse.glassPanes.length,
  });

  /**
   * Verifies that every exterior building window/doorway (barricade or glass opening) is physically
   * occluded by spawn-protection cover (vans, monuments, hedges, walls) from the Attacker spawn eye!
   */
  const checkSpawnPeekLineOfSight = (spawnIndex: number) => {
    const sp = range.attackerSpawns[spawnIndex] ?? range.attackerSpawns[0];
    const targetEye = new Vector3(sp.position.x, sp.position.y + 1.62, sp.position.z);
    const exposedOrigins: string[] = [];
    const openings: Array<{ id: string; pos: Vector3 }> = [
      ...range.killhouse.barricades.map((bar) => ({
        id: bar.id,
        pos: new Vector3(bar.root.position.x, bar.root.position.y + bar.height * 0.65, bar.root.position.z),
      })),
      ...range.killhouse.glassPanes.map((g) => ({
        id: g.id,
        pos: g.mesh.position.clone(),
      })),
    ];

    for (const op of openings) {
      const toSpawn = targetEye.subtract(op.pos);
      const dist = toSpawn.length();
      if (dist < 2.0) continue;
      const dir = toSpawn.scale(1 / dist);
      // Offset 0.6m outside the opening so the barricade/glass itself doesn't count as the blocker — must be blocked by REAL solid exterior cover or wall!
      const rayStart = op.pos.add(dir.scale(0.65));
      const ray = new Ray(rayStart, dir, Math.max(0.5, dist - 0.95));
      const hit = scene.pickWithRay(
        ray,
        (m) =>
          m.isEnabled() &&
          m.isPickable &&
          m.metadata?.isWorldCollider === true &&
          !m.metadata?.barricade &&
          m.metadata?.surfaceMaterial !== 'glass',
      );
      if (!hit || !hit.hit) {
        exposedOrigins.push(op.id);
      }
    }

    return {
      spawnId: sp.id,
      testedOriginCount: openings.length,
      exposedOrigins,
      safeFromSpawnPeeks: exposedOrigins.length === 0,
    };
  };

  // Initial Firing Range NavMesh is baked asynchronously right after Main Menu renders & boot splash dismisses

  const tagExplosiveWeapon = (kind: string): void => {
    if (kind === 'frag') lastExplosiveWeaponName = 'FRAG GRENADE';
    else if (kind === 'impact') lastExplosiveWeaponName = 'IMPACT GRENADE';
    else if (kind === 'breach_charge' || kind === 'breach') lastExplosiveWeaponName = 'BREACH CHARGE';
    else if (kind === 'thermite') lastExplosiveWeaponName = 'THERMITE CUTTER';
    else if (kind === 'breach_launcher') lastExplosiveWeaponName = 'BREACH LAUNCHER';
    else if (kind === 'nitro_cell') lastExplosiveWeaponName = 'NITRO CELL';
    else if (kind === 'claymore') lastExplosiveWeaponName = 'CLAYMORE';
    else lastExplosiveWeaponName = 'EXPLOSIVE';
  };

  // Interactive Tactical Keybinds (M2 Explosives + M4 Operators, Gadgets, Drone, CCTV & Defuser Plant)
  let holdingInteractKey = false;

  window.addEventListener('keydown', (e) => {
    if (hud.isAnyModalOpen() || isModalMatchPhase()) return;
    const mode = intel.getMode();
    const inMatch = roundManager.getMode() !== 'sandbox';
    const curTeam = OPERATORS[operatorSelection.operatorId].team;
    const kb = settings.keybinds;

    // Drone / CCTV mode controls
    if (mode === 'drone' || mode === 'cctv') {
      const deadSpectator = inMatch && !roundManager.isLocalPlayerAlive();
      if (!deadSpectator) {
        intel.setDroneKey(e.code, true);
      }
      if (e.repeat) return;
      if (e.code === 'Space' && mode === 'drone' && !deadSpectator) {
        intel.triggerDroneJump();
      } else if (e.code === 'Enter' && roundManager.getPhase() === 'prep_phase' && (!netSync.session.isConnected() || netSync.session.getIsHost())) {
        roundManager.skipCurrentPhaseTimer();
      } else if (e.code === 'KeyX') {
        intel.performIntelScan();
      } else if (e.code === 'ArrowRight' && mode === 'cctv') {
        intel.cycleCamera(1);
      } else if (e.code === 'ArrowLeft' && mode === 'cctv') {
        intel.cycleCamera(-1);
      } else if (
        e.code === 'Escape' ||
        (e.code === kb.drone && mode === 'drone') ||
        (e.code === kb.cameras && mode === 'cctv')
      ) {
        // Attackers stay locked on Recon Drone during Prep Phase until Action Phase begins,
        // but pressing Escape still opens the Pause Menu cleanly so players are never trapped!
        const isPrepLockedDrone =
          mode === 'drone' && roundManager.getPhase() === 'prep_phase' && curTeam === 'attacker';
        if (isPrepLockedDrone) {
          if (e.code === 'Escape') {
            hud.setPauseMenuOpen(true);
          }
        } else {
          applyCameraFeedMode('fps');
        }
      }
      return;
    }

    if (mode === 'killcam') return;
    if (
      !e.repeat &&
      e.code === 'Enter' &&
      roundManager.getPhase() === 'prep_phase' &&
      (!netSync.session.isConnected() || netSync.session.getIsHost())
    ) {
      roundManager.skipCurrentPhaseTimer();
      return;
    }
    if (inMatch && !roundManager.isLocalPlayerAlive()) {
      if (
        !e.repeat &&
        (e.code === kb.jump || e.code === 'Space') &&
        (roundManager.getMode() === 'ffa' ||
          roundManager.getMode() === 'tdm' ||
          roundManager.getMode() === 'gun_game')
      ) {
        e.preventDefault();
        if (roundManager.requestInstantRespawn()) {
          fps.requestPointerLock();
        }
        return;
      }
      // Eliminated operator in 1-life Bomb round can view team cams/drones only, never shoot/move/plant!
      if (!e.repeat && e.code === kb.drone && curTeam === 'attacker') applyCameraFeedMode('drone');
      if (!e.repeat && e.code === kb.cameras && curTeam === 'defender') applyCameraFeedMode('cctv');
      return;
    }

    if (e.code === kb.interact) {
      holdingInteractKey = true;
      if (!e.repeat) {
        const snap = roundManager.getSnapshot(fps.getState().footPosition);
        if (gadgets.isShieldExtended()) {
          // Always allow collapsing an extended AEGIS shield even when standing inside a Bomb Site!
          gadgets.toggleAegisShieldExtend();
          weapon.setFireBlocked(gadgets.isShieldExtended());
        } else if (!snap.canPlantNow && !snap.canDisarmNow) {
          if (gadgets.isShieldBlockingFrontal()) {
            gadgets.toggleAegisShieldExtend();
            weapon.setFireBlocked(gadgets.isShieldExtended());
          } else {
            tryReinforceNearby();
          }
        }
      }
      return;
    }

    if (e.repeat) return;
    const aim = fps.getAimRay();
    const footPos = fps.getState().footPosition;

    if (e.code === kb.drone) {
      if (!inMatch || curTeam === 'attacker') applyCameraFeedMode('drone');
    } else if (e.code === kb.cameras) {
      if (!inMatch || curTeam === 'defender') applyCameraFeedMode('cctv');
    } else if (e.code === kb.ping) {
      intel.placeYellowPing(aim.origin, aim.direction);
    } else if (e.code === kb.slotPrimary) {
      switchWeaponSlot('primary');
    } else if (e.code === kb.slotSecondary) {
      switchWeaponSlot('secondary');
    } else if (e.code === kb.slotKnife) {
      switchWeaponSlot('melee');
    } else if (e.code === kb.frag) {
      // Unified across Sandbox & Match: [G] (customizable) deploys operator secondary gadget (hold-to-cook Frag!)
      const secId = gadgets.getSecondaryGadgetId();
      tagExplosiveWeapon(secId);
      if (secId === 'frag') {
        if (gadgets.getSecondaryCharges() > 0 && explosives.beginCookFrag()) {
          cookingSecondaryFrag = true;
        }
      } else {
        gadgets.activateSecondaryGadget(aim.origin, aim.direction, footPos);
      }
    } else if (e.code === 'KeyH') {
      // Sandbox-only bonus cookable frag grenade shortcut for testing frag bounces with any operator
      if (!inMatch) {
        tagExplosiveWeapon('frag');
        explosives.beginCookFrag();
      }
    } else if (e.code === 'Digit4') {
      if (!inMatch) {
        tagExplosiveWeapon('impact');
        explosives.throwImpactGrenade(aim.origin, aim.direction);
      }
    } else if (e.code === 'Digit5') {
      if (!inMatch) {
        tagExplosiveWeapon('breach');
        explosives.deployOrDetonateCharge('breach', aim.origin, aim.direction);
      }
    } else if (e.code === 'Digit6') {
      if (!inMatch) {
        tagExplosiveWeapon('thermite');
        explosives.deployOrDetonateCharge('thermite', aim.origin, aim.direction);
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    intel.setDroneKey(e.code, false);
    if (e.code === settings.keybinds.interact) {
      holdingInteractKey = false;
    } else if (e.code === settings.keybinds.frag && cookingSecondaryFrag) {
      cookingSecondaryFrag = false;
      tagExplosiveWeapon('frag');
      const aim = fps.getAimRay();
      if (explosives.releaseFrag(aim.origin, aim.direction)) {
        gadgets.consumeSecondaryCharge();
      }
    } else if (e.code === 'KeyH' && roundManager.getMode() === 'sandbox') {
      tagExplosiveWeapon('frag');
      const aim = fps.getAimRay();
      explosives.releaseFrag(aim.origin, aim.direction);
    }
  });

  window.addEventListener('blur', () => {
    holdingInteractKey = false;
    if (cookingSecondaryFrag) {
      cookingSecondaryFrag = false;
      tagExplosiveWeapon('frag');
      const aim = fps.getAimRay();
      if (explosives.releaseFrag(aim.origin, aim.direction)) {
        gadgets.consumeSecondaryCharge();
      }
    } else if (explosives.getHudState().isCookingFrag) {
      const aim = fps.getAimRay();
      explosives.releaseFrag(aim.origin, aim.direction);
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (hud.isAnyModalOpen()) return;
    if (intel.getMode() === 'drone' || intel.getMode() === 'cctv') {
      if (document.pointerLockElement === canvas || e.buttons !== 0) {
        intel.applyIntelLookDelta(e.movementX, e.movementY);
      }
    }
  });

  canvas.addEventListener('click', () => {
    if (!hud.isAnyModalOpen() && !isModalMatchPhase() && !mapTransitionInFlight) {
      audio.unlock();
      portalAudio.unlock();
      fps.requestPointerLock();
    }
  });

  const runBallisticsGateAudit = (): BallisticsAuditReport => {
    const sampleIds = ['m4_cqb', 'ak_tac', 'mp7_sd', 'vector_45'] as const;
    const fireRateFrameIndependence = sampleIds.map((wid) => {
      const w = WEAPONS[wid];
      const expected10s = Number(((w.rpm / 60) * 10).toFixed(2));
      const runAt = (fpsRate: number) => {
        const dt = 1 / fpsRate;
        const clk = { nextShotTime: 0 };
        let fired = 0;
        let t = 0;
        for (let i = 0; i < fpsRate * 10; i++) {
          fired += stepFireClock(clk, t, w.rpm, true, 1000);
          t += dt;
        }
        return fired;
      };
      const fps30 = runAt(30);
      const fps60 = runAt(60);
      const fps144 = runAt(144);
      const withinTolerance =
        Math.abs(fps30 - expected10s) <= 1 &&
        Math.abs(fps60 - expected10s) <= 1 &&
        Math.abs(fps144 - expected10s) <= 1;
      return { weaponId: wid, expected10s, fps30, fps60, fps144, withinTolerance };
    });

    const bodyTtk110HpNear = FIREARM_WEAPON_IDS.map((wid) => {
      const res = computeWeaponTtk(WEAPONS[wid], 110, 5, 'torso');
      return {
        weaponId: wid,
        shots: res.shots,
        ttkSeconds: res.ttkSeconds,
        withinBand: res.ttkSeconds <= 0.32,
      };
    });

    const headshotOneShotAudit = FIREARM_WEAPON_IDS.filter(
      (wid) => WEAPONS[wid].weaponClass !== 'shotgun',
    ).map((wid) => {
      const w = WEAPONS[wid];
      const defLoadout: WeaponLoadout = { weaponId: wid, ...w.defaultAttachments };
      const near = computeBallisticDamage(w, 10, 'head', defLoadout, 1.0);
      const far = computeBallisticDamage(w, 50, 'head', defLoadout, 1.0);
      return {
        weaponId: wid,
        weaponClass: w.weaponClass,
        headshotDamageNear: near,
        headshotDamageFar: far,
        lethalOn100Hp: near >= 100 && far >= 100,
        lethalOn110Hp: near >= 110 && far >= 110,
        lethalOn125Hp: near >= 125 && far >= 125,
      };
    });

    return { fireRateFrameIndependence, bodyTtk110HpNear, headshotOneShotAudit };
  };

  const getDestructionState = (): DestructionStateSnapshot => ({
    softWalls: range.killhouse.softWalls.map((w) => {
      const p = w.localToWorld(0, 0, 0);
      return {
        id: w.id,
        reinforced: w.isWallReinforced(),
        intactDrywallRatio: w.getIntactDrywallRatio(),
        intactStuds: w.getIntactStudCount(),
        openness: w.getOpenness(),
        walkableBreach: w.hasWalkableBreach(),
        position: [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))],
      };
    }),
    concreteVolumes: (range.killhouse.concreteVolumes ?? []).map((cv) => ({
      id: cv.id,
      intactRatio: cv.getIntactRatio(),
      brokenVoxels: cv.getBrokenCount(),
      rebarVisible: cv.rebarMesh.isVisible,
      position: [
        Number(cv.root.position.x.toFixed(2)),
        Number(cv.root.position.y.toFixed(2)),
        Number(cv.root.position.z.toFixed(2)),
      ],
    })),
    barricades: range.killhouse.barricades.map((b) => ({
      id: b.id,
      intactSegments: b.getIntactSegmentCount(),
      openness: b.getOpenness(),
      vaultable: b.isVaultable(),
      collapsed: b.isCollapsed(),
    })),
    verticalFloors: range.killhouse.verticalFloors.map((vf) => ({
      id: vf.id,
      intactRatio: vf.getIntactRatio(),
    })),
    ceilingHatches: range.killhouse.ceilingHatches.map((h) => ({
      id: h.id,
      reinforced: h.isReinforced(),
      destroyed: h.isDestroyed(),
    })),
    glassPanes: range.killhouse.glassPanes.map((g) => ({
      id: g.id,
      shattered: g.isShattered(),
    })),
    clutterProps: range.killhouse.clutterProps.map((p) => ({
      id: p.id,
      kind: p.kind,
      position: [
        Number(p.mesh.position.x.toFixed(3)),
        Number(p.mesh.position.y.toFixed(3)),
        Number(p.mesh.position.z.toFixed(3)),
      ],
      displacementFromStart: Number(p.getDisplacementFromStart().toFixed(3)),
      ruptured: p.isRuptured(),
    })),
    shootableLights: range.killhouse.shootableLights.map((l) => ({
      id: l.id,
      lightId: l.lightId,
      intact: l.isIntact(),
      lightEnabled: lightingRig.interiorLights.get(l.lightId)?.isEnabled() ?? false,
      pos: [
        Number(l.root.position.x.toFixed(2)),
        Number(l.root.position.y.toFixed(2)),
        Number(l.root.position.z.toFixed(2)),
      ],
    })),
    ragdolls: [...range.ragdolls, ...botManager.getActiveRagdolls()].map((r) => {
      const hp = r.getHeadPosition();
      const tp = r.getTorsoPosition();
      return {
        id: r.id,
        bodyCount: r.parts.length,
        constraintCount: r.getConstraintCount(),
        headPos: [Number(hp.x.toFixed(3)), Number(hp.y.toFixed(3)), Number(hp.z.toFixed(3))],
        torsoPos: [Number(tp.x.toFixed(3)), Number(tp.y.toFixed(3)), Number(tp.z.toFixed(3))],
        age: Number(r.getAge().toFixed(2)),
      };
    }),
    debris: range.killhouse.debris.getTelemetry(),
    explosionsTriggered: explosives.getExplosionCount(),
    liveGrenades: explosives.getLiveGrenadeCount(),
  });

  const getAssetPipelineReport = (): AssetPipelineReport => {
    const editedProps = range.killhouse.clutterProps.map((p) => ({
      id: p.id,
      kind: p.kind,
      usingEditedGlb: p.isUsingEditedGlb(),
      lodCount: p.getLodCount(),
      fractured: p.isFractured(),
    }));
    const cctvProps = range.killhouse.cctvProps.map((c) => ({
      id: c.id,
      intact: c.isIntact(),
      usingEditedGlb: c.isUsingEditedGlb(),
      lodCount: c.getLodCount(),
    }));
    const shootableLightProps = range.killhouse.shootableLights.map((l) => ({
      id: l.id,
      intact: l.isIntact(),
      usingEditedGlb: l.isUsingEditedGlb(),
      lodCount: l.getLodCount(),
    }));
    const jerseyLodCount = range.editedStaticProps[0]?.lodCount ?? 0;

    const findClutterKind = (kind: string) => editedProps.find((p) => p.kind === kind);
    const propTypeLodAudit = [
      {
        propType: 'prop_extinguisher',
        usingEditedGlb: Boolean(findClutterKind('extinguisher')?.usingEditedGlb),
        lodCount: findClutterKind('extinguisher')?.lodCount ?? 0,
      },
      {
        propType: 'prop_office_chair',
        usingEditedGlb: Boolean(findClutterKind('office_chair')?.usingEditedGlb),
        lodCount: findClutterKind('office_chair')?.lodCount ?? 0,
      },
      {
        propType: 'prop_monitor',
        usingEditedGlb: Boolean(findClutterKind('monitor')?.usingEditedGlb),
        lodCount: findClutterKind('monitor')?.lodCount ?? 0,
      },
      {
        propType: 'prop_crate',
        usingEditedGlb: Boolean(findClutterKind('crate')?.usingEditedGlb),
        lodCount: findClutterKind('crate')?.lodCount ?? 0,
      },
      {
        propType: 'prop_jersey_barrier',
        usingEditedGlb: range.editedStaticProps.length > 0,
        lodCount: jerseyLodCount,
      },
      {
        propType: 'prop_cctv',
        usingEditedGlb: Boolean(cctvProps[0]?.usingEditedGlb),
        lodCount: cctvProps[0]?.lodCount ?? 0,
      },
      {
        propType: 'prop_ceiling_light',
        usingEditedGlb: Boolean(shootableLightProps[0]?.usingEditedGlb),
        lodCount: shootableLightProps[0]?.lodCount ?? 0,
      },
    ];

    return {
      assets: assets.getTelemetry(),
      iblActive: scene.environmentTexture !== null,
      iblName: iblTex.name,
      iblIntensity: scene.environmentIntensity,
      viewmodelSurgery: viewmodel.getSurgeryAudit(),
      operatorRigs: range.operatorRigs.map((r) => r.getTelemetry()),
      editedProps,
      cctvProps,
      shootableLightProps,
      propTypeLodAudit,
      staticPropLods: range.editedStaticProps.reduce((acc, p) => acc + p.lodCount, 0),
      shadersPrewarmed: true,
      scaleSettings: {
        renderScale: engineCtx.scaleSettings.renderScale,
        dynamicResolution: engineCtx.scaleSettings.dynamicResolution,
        maxEffectiveDpr: engineCtx.scaleSettings.maxEffectiveDpr,
      },
    };
  };

  const dismissMainMenuForApi = (): void => {
    suppressAutoPauseUntilMs = performance.now() + 500;
    if (hud.isMainMenuOpen()) {
      hud.setMainMenuOpen(false);
      fps.syncCameraNow();
    }
    hud.setPauseMenuOpen(false);
  };

  window.__SUPERSTRIKE__ = {
    milestone: 'M7',
    ready: true,
    havokActive: scene.getPhysicsEngine() !== null,
    getTelemetry: () => telemetry.getSnapshot(),
    getAssetPipelineReport,
    setOperatorAnimState: (dummyId: string, state: OperatorAnimState) => {
      dismissMainMenuForApi();
      const rig = range.operatorRigs.find((r) => r.id === dummyId);
      if (!rig) return false;
      rig.playState(state, true);
      return true;
    },
    setSuppressEngageHint: (suppress: boolean) => {
      dismissMainMenuForApi();
      hud.setSuppressEngageHint(suppress);
    },
    getPlayerState: () => fps.getState(),
    getWeaponState: () => weapon.getHudSnapshot(),
    getExplosivesState: () => explosives.getHudState(),
    getDestructionState,
    getAvatarHudState: () => hudAvatarPaperDoll.getTelemetry(),
    getRecoilState: () => weapon.getRecoilSnapshot(),
    getLastHit: () => weapon.getLastHit(),
    getActiveShellCasingCount: () => casings.getActiveCount(),
    getShellCasingTelemetry: () => ({
      activeCount: casings.getActiveCount(),
      usesThinInstances: casings.mesh.hasThinInstances,
      thinInstanceBufferCount: casings.mesh.thinInstanceCount,
    }),
    getCalibBullseyePos: () => [
      range.calibBullseyeWorld.x,
      range.calibBullseyeWorld.y,
      range.calibBullseyeWorld.z,
    ],
    runBallisticsGateAudit,
    getDummyStates: () =>
      range.dummies.map((d) => ({
        id: d.id,
        distanceMeters: d.distanceMeters,
        hp: d.hp,
        maxHp: d.maxHp,
        alive: d.alive,
        headPos: [d.headWorldCenter.x, d.headWorldCenter.y, d.headWorldCenter.z],
        torsoPos: [d.torsoWorldCenter.x, d.torsoWorldCenter.y, d.torsoWorldCenter.z],
      })),
    setLoadout: (l) => {
      dismissMainMenuForApi();
      const safeWeaponId: WeaponId = l?.weaponId && WEAPONS[l.weaponId] ? l.weaponId : 'm4_cqb';
      const safeLoadout: WeaponLoadout = {
        weaponId: safeWeaponId,
        optic: l?.optic && OPTICS[l.optic] ? l.optic : 'holo',
        barrel: l?.barrel && BARRELS[l.barrel] ? l.barrel : 'flash_hider',
        grip: l?.grip && GRIPS[l.grip] ? l.grip : 'none',
        camo: l?.camo && WEAPON_CAMOS[l.camo] ? l.camo : 'matte_black',
        reticleColor: l?.reticleColor ?? 'red',
      };
      const wClass = WEAPONS[safeWeaponId].weaponClass;
      operatorSelection.activeSlot =
        wClass === 'melee'
          ? 'melee'
          : wClass === 'sidearm' || wClass === 'machine_pistol'
            ? 'secondary'
            : 'primary';
      weapon.equipLoadout(safeLoadout);
      ensureWeaponAssetLoaded(safeWeaponId);
      hud.syncLoadout(safeLoadout);
      lightingRig.enforceClusteredMaterialCompatibility();
      fg.refreshObjectLists();
    },
    setStance: (s) => {
      dismissMainMenuForApi();
      return fps.setStance(s);
    },
    setLean: (d) => {
      dismissMainMenuForApi();
      fps.setLean(d);
    },
    setAds: (a) => {
      dismissMainMenuForApi();
      weapon.setSyntheticAds(a);
    },
    setTrigger: (d) => {
      dismissMainMenuForApi();
      weapon.setSyntheticTrigger(d);
    },
    startReload: () => {
      dismissMainMenuForApi();
      return weapon.startReload();
    },
    performMelee: (force = false) => {
      dismissMainMenuForApi();
      return weapon.performMelee(force);
    },
    throwFrag: (fuse = 1.4, speed = 13.0) => {
      dismissMainMenuForApi();
      tagExplosiveWeapon('frag');
      const aim = fps.getAimRay();
      return explosives.throwFrag(aim.origin, aim.direction, fuse, speed);
    },
    throwImpact: (speed = 20.0) => {
      dismissMainMenuForApi();
      tagExplosiveWeapon('impact');
      const aim = fps.getAimRay();
      return explosives.throwImpactGrenade(aim.origin, aim.direction, speed);
    },
    useBreachCharge: () => {
      dismissMainMenuForApi();
      tagExplosiveWeapon('breach');
      const aim = fps.getAimRay();
      return explosives.deployOrDetonateCharge('breach', aim.origin, aim.direction);
    },
    useThermite: () => {
      dismissMainMenuForApi();
      tagExplosiveWeapon('thermite');
      const aim = fps.getAimRay();
      return explosives.deployOrDetonateCharge('thermite', aim.origin, aim.direction);
    },
    deployWallReinforcement: (wallId: string) => {
      const w = range.killhouse.softWalls.find((x) => x.id === wallId);
      return w ? w.deployReinforcement() : false;
    },
    deployHatchReinforcement: (hatchId: string) => {
      const h = range.killhouse.ceilingHatches.find((x) => x.id === hatchId);
      return h ? h.deployReinforcement() : false;
    },
    tryVaultOrRappel: () => {
      dismissMainMenuForApi();
      return fps.tryVaultOrRappel();
    },
    toggleRappelInvert: () => fps.toggleRappelInvert(),
    teleportFoot: (x, y, z, yaw, pitch) => {
      dismissMainMenuForApi();
      fps.teleportFoot(new Vector3(x, y, z), yaw, pitch);
    },
    aimAtWorldPoint: (x, y, z) => {
      dismissMainMenuForApi();
      const eye = fps.getState().eyePosition;
      const dx = x - eye.x;
      const dy = y - eye.y;
      const dz = z - eye.z;
      const horiz = Math.hypot(dx, dz);
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.max(1e-5, horiz));
      fps.setLookAngles(yaw, pitch);
    },
    applyRawLookDelta: (dx, dy) => {
      dismissMainMenuForApi();
      fps.applyRawLookDelta(dx, dy);
    },
    setDrawerOpen: (open) => {
      dismissMainMenuForApi();
      hud.setDrawerOpen(open);
    },
    setRenderScale: (scale) => {
      applyPlayerSettings({ ...settings, renderScale: scale });
    },
    setDynamicResolution: (enabled) => {
      applyPlayerSettings({ ...settings, dynamicResolution: enabled });
    },
    checkRetinaDprClamp: (simulatedDpr) => {
      const clamped = Math.min(simulatedDpr, engineCtx.scaleSettings.maxEffectiveDpr);
      return Number(Math.max(0.5, Math.min(1.75, clamped * engineCtx.scaleSettings.renderScale)).toFixed(2));
    },
    setSyntheticKey: (code, pressed) => {
      dismissMainMenuForApi();
      fps.setSyntheticKey(code, pressed);
      intel.setDroneKey(code, pressed);
    },

    // Milestone 4 APIs
    getOperatorRosterIds: () => ALL_OPERATOR_IDS,
    selectOperator: (opId, primaryId, secGadgetId) => {
      dismissMainMenuForApi();
      return applyOperatorSelection(opId, primaryId, secGadgetId, true);
    },
    setOperatorSelectOpen: (open) => {
      dismissMainMenuForApi();
      hud.setOperatorSelectOpen(open);
    },
    equipWeaponSlot: (slot) => {
      dismissMainMenuForApi();
      switchWeaponSlot(slot);
    },
    startMatch: ((
      mode: GameMode,
      options?: { localTeam?: TeamSide; roundsToWin?: number; sideSwapAfterRound?: number; mapId?: MapId },
    ) => {
      dismissMainMenuForApi();
      const wakeAfterStart = (): MatchHudSnapshot => {
        hud.hideVictoryOverlayNow();
        staticModalSettleFrames = Math.max(staticModalSettleFrames, 1);
        wakeMenuRenderNow(true);
        return roundManager.getSnapshot(fps.getState().footPosition);
      };
      if (options?.mapId && options.mapId !== range.mapId) {
        return loadMap(options.mapId, 0).then(() => {
          roundManager.startMatch(mode, options);
          fps.syncCameraNow();
          return wakeAfterStart();
        });
      }
      if (options?.mapId) {
        return ensureActiveNavMeshReady().then(() => {
          roundManager.startMatch(mode, options);
          fps.syncCameraNow();
          return wakeAfterStart();
        });
      }
      roundManager.startMatch(mode, options);
      return wakeAfterStart();
    }) as SuperstrikeDebugHandle['startMatch'],
    confirmOperatorReady: () => {
      dismissMainMenuForApi();
      hud.setOperatorSelectOpen(false);
      return roundManager.confirmOperatorReady();
    },
    skipMatchPhase: () => {
      dismissMainMenuForApi();
      return roundManager.skipCurrentPhaseTimer();
    },
    useSignatureGadget: () => {
      dismissMainMenuForApi();
      tagExplosiveWeapon(OPERATORS[operatorSelection.operatorId].signatureGadget.id);
      const aim = fps.getAimRay();
      const res = gadgets.activateSignatureGadget(aim.origin, aim.direction, fps.getState().footPosition);
      weapon.setFireBlocked(gadgets.isShieldExtended());
      return res;
    },
    useSecondaryGadget: () => {
      dismissMainMenuForApi();
      tagExplosiveWeapon(gadgets.getSecondaryGadgetId());
      const aim = fps.getAimRay();
      return gadgets.activateSecondaryGadget(aim.origin, aim.direction, fps.getState().footPosition);
    },
    toggleAegisShield: () => {
      dismissMainMenuForApi();
      const ok = gadgets.toggleAegisShieldExtend();
      weapon.setFireBlocked(gadgets.isShieldExtended());
      return ok;
    },
    tryReinforceNearby: () => {
      dismissMainMenuForApi();
      return tryReinforceNearby();
    },
    clearDeployedGadgets: () => gadgets.clearAllDeployed(),
    setCameraFeedMode: (mode) => {
      dismissMainMenuForApi();
      return applyCameraFeedMode(mode);
    },
    cycleCamera: (delta) => intel.cycleCamera(delta)?.id ?? null,
    selectCameraById: (camId) => intel.selectCameraById(camId),
    performIntelScan: () => intel.performIntelScan(),
    triggerDroneJump: () => intel.triggerDroneJump(),
    teleportDrone: (x, y, z, yaw = 0) => intel.teleportDrone(x, y, z, yaw),
    placeYellowPing: () => {
      const aim = fps.getAimRay();
      return intel.placeYellowPing(aim.origin, aim.direction) !== null;
    },
    clearPings: () => intel.clearPings(),
    plantDefuserNow: (siteId = 'A') => {
      const site = range.killhouse.bombSites.find((s) => s.id === siteId) ?? range.killhouse.bombSites[0];
      if (!site || roundManager.getPhase() !== 'action_phase') return false;
      const plantPos = site.center.add(new Vector3(-0.72, 0, 0.58));
      roundManager.completeDefuserPlant(site.id, plantPos);
      return true;
    },
    disarmDefuserNow: () => roundManager.forceDisarmDefuser(),
    concludeRoundNow: (winner, reason = 'OBJECTIVE COMPLETE') =>
      roundManager.concludeRound(winner, reason),
    recordEliminationNow: (params) => {
      const localSlotId = roundManager.getLocalSlot()?.slotId ?? 'local_player';
      const localIsKiller = params.killerSlotId === localSlotId;
      const baseShot = synthesizeFallbackFinalShot(localIsKiller);
      const distM = params.distanceM ?? baseShot.distanceM;
      lastLethalShot = {
        ...baseShot,
        shooterCallsign: params.killerCallsign,
        shooterTeam: params.killerTeam,
        victimCallsign: params.victimCallsign,
        victimTeam: params.victimTeam,
        weaponName: params.weaponName,
        headshot: Boolean(params.headshot),
        wallbang: Boolean(params.wallbang),
        isMelee: Boolean(params.isMelee),
        distanceM: distM,
        timestampMs: performance.now(),
      };
      return roundManager.recordElimination({
        killerSlotId: params.killerSlotId,
        killerCallsign: params.killerCallsign,
        killerTeam: params.killerTeam,
        victimSlotId: params.victimSlotId,
        victimCallsign: params.victimCallsign,
        victimTeam: params.victimTeam,
        assistCallsign: params.assistCallsign,
        weaponName: params.weaponName,
        headshot: Boolean(params.headshot),
        wallbang: Boolean(params.wallbang),
        isMelee: params.isMelee,
        distanceM: distM,
      });
    },
    getMatchState: () => roundManager.getSnapshot(fps.getState().footPosition),
    getGunGameState: () => {
      const snap = roundManager.getSnapshot(fps.getState().footPosition);
      const sorted = [...snap.roster].sort(
        (a, b) => b.gunGameTier - a.gunGameTier || b.kills - a.kills || a.deaths - b.deaths,
      );
      return {
        active: snap.mode === 'gun_game',
        tier: snap.localGunGameTier,
        totalTiers: snap.gunGameTotalTiers,
        weaponId: snap.localGunGameWeaponId,
        nextWeaponId: snap.localGunGameNextWeaponId,
        equippedWeaponId: weapon.getLoadout().weaponId,
        winnerLabel: snap.winnerLabel,
        leaderboard: sorted.map((r) => ({
          slotId: r.slotId,
          callsign: r.callsign,
          tier: r.gunGameTier,
          kills: r.kills,
          deaths: r.deaths,
          isLocalPlayer: r.isLocalPlayer,
        })),
      };
    },
    getGadgetState: () => gadgets.getHudSnapshot(),
    getDeployedGadgets: () => gadgets.getDeployedSummary(),
    getIntelState: () => intel.getHudSnapshot(),
    getKillcamState: () => killcam.getSnapshot(),
    getFinalKillcamState: () => finalBulletCutscene.getTelemetry(),
    skipFinalKillcam: () => finalBulletCutscene.skip(),
    triggerTestFinalKillcam: (isVictory = true) => {
      dismissMainMenuForApi();
      return startFinalBulletCutscene({
        overrideIsVictory: isVictory,
        openVictoryOnComplete: roundManager.getPhase() === 'match_victory',
      });
    },
    getViewmodelFovRad: () => Number(fps.viewmodelCamera.fov.toFixed(4)),
    getIntelCameraFovRad: () => Number(intel.intelCamera.fov.toFixed(4)),
    getShieldTransformDebug: () => gadgets.getShieldTransformDebug(),
    getPortalAudioState: () => portalAudio.getTelemetry(),
    testPortalPropagation: (src, dst, maxRangeM = 36) =>
      range.acousticGraph.solvePropagation(src, dst, maxRangeM),

    // Milestone 5 APIs
    loadMap: (mapId, sitePairIndex = 0) => {
      dismissMainMenuForApi();
      return loadMap(mapId, sitePairIndex);
    },
    setActiveSitePair: (pairIndex) => {
      const sites = range.setActiveSitePair(pairIndex);
      intel.setBombSites(sites);
      roundManager.setBombSites(sites);
      hud.syncMapSelection(range.mapId, range.activeSitePairIndex);
      return sites.map((s) => ({ id: s.id, callout: s.callout, floor: s.floor ?? '1F' }));
    },
    getMapInfo,
    getNavMeshTelemetry: () => navMesh.getTelemetry(),
    computeNavPath: (start, end) => {
      navMesh.syncDestructibles();
      const pts = navMesh.computePath(
        new Vector3(start[0], start[1], start[2]),
        new Vector3(end[0], end[1], end[2]),
      );
      return {
        points: pts.map(
          (p) =>
            [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))] as [
              number,
              number,
              number,
            ],
        ),
        lengthM: navMesh.computePathLength(pts),
      };
    },
    checkSpawnPeekLineOfSight,

    // Milestone 6 APIs — Tactical 5v5 AI + Serverless WebRTC P2P & Lag Compensation
    getBotTelemetry: () => botManager.getTelemetry(),
    isBotSegmentBlockedByWalls: (x0, z0, x1, z1, footY, radius = 0.08) =>
      botManager.isSegmentBlockedByBotWalls(x0, z0, x1, z1, footY, radius),
    setP2pLobbyOpen: (open) => {
      dismissMainMenuForApi();
      hud.setP2pLobbyOpen(open);
    },
    createP2pRoom: (options) => {
      dismissMainMenuForApi();
      return netSync.createRoom(options);
    },
    joinP2pRoom: (roomCode, options) => {
      dismissMainMenuForApi();
      return netSync.joinRoom(roomCode, options);
    },
    leaveP2pRoom: () => netSync.leaveRoom(),
    launchP2pMatch: () => {
      dismissMainMenuForApi();
      return netSync.launchMatchFromHost();
    },
    getP2pTelemetry: () => netSync.getTelemetry(),
    getLanState: () => lanDiscovery.getSnapshot(),
    setLanUsername: (username: string) => lanDiscovery.confirmUsername(username),
    getSavedCookieProfile: () => ({
      user: loadUserIdentityCookie(),
      guns: loadGunOptionsCookie({
        primary: operatorSelection.primaryLoadout,
        secondary: operatorSelection.secondaryLoadout,
        melee: operatorSelection.knifeLoadout,
      }),
      profile: loadPlayerProfileCookie(),
      settings: { ...settings, keybinds: { ...settings.keybinds } },
      rawCookie: typeof document !== 'undefined' ? document.cookie : '',
    }),
    simulateP2pShotAtPeer: (targetPeerId, simulatedLatencyMs = 120) => {
      const peer = netSync.getTelemetry().remotePeers.find((p) => p.peerId === targetPeerId);
      if (!peer) return null;
      const eye = fps.getState().eyePosition;
      const targetHead = new Vector3(peer.pos[0], peer.pos[1] + 1.62, peer.pos[2]);
      const dir = targetHead.subtract(eye).normalize();
      return netSync.sendLocalShotForLagComp({
        origin: eye,
        dir,
        weaponId: weapon.getHudSnapshot().weaponId,
        maxWorldDistM: Vector3.Distance(eye, targetHead) + 2.0,
        simulatedLatencyMs,
      });
    },
    simulateP2pShotAtBot: (slotId, simulatedLatencyMs = 100) => {
      const bot = botManager.getBotBySlotId(slotId);
      if (!bot || !bot.alive) return null;
      const eye = fps.getState().eyePosition;
      const targetHead = new Vector3(bot.footPos.x, bot.footPos.y + 1.62, bot.footPos.z);
      const dir = targetHead.subtract(eye).normalize();
      return netSync.sendLocalShotForLagComp({
        origin: eye,
        dir,
        weaponId: weapon.getHudSnapshot().weaponId,
        maxWorldDistM: Vector3.Distance(eye, targetHead) + 2.0,
        simulatedLatencyMs,
      });
    },
    triggerP2pSoftWallBreach: (wallId) => {
      const sw = wallId
        ? range.killhouse.softWalls.find((w) => w.id === wallId)
        : range.killhouse.softWalls.find((w) => !w.isWallReinforced());
      if (!sw) return false;
      const center = sw.localToWorld(0, 1.15, 0);
      sw.applyBlast(center, 1.45, 240, true);
      range.killhouse.syncAcousticPortals(range.acousticGraph);
      portalAudio.emitTacticalCue('breach', center, 40);
      navMesh.syncDestructibles();
      netSync.broadcastDestruction('soft_wall_breach', sw.id, { pos: center, radiusM: 1.45 });
      lightingRig.enforceClusteredMaterialCompatibility();
      fg.refreshObjectLists();
      return true;
    },
    setTdmScoreLimit: (kills) => roundManager.setTdmTargetKills(kills),
    getViewmodelVisible: () => viewmodel.isVisible(),
    damageLocalPlayerForTest: (damage, killerCallsign = 'VOLT', bypassReduction = true) => {
      const killerTeam: TeamSide = roundManager.getLocalTeam() === 'attacker' ? 'defender' : 'attacker';
      const prevHp = roundManager.getLocalSlot()?.hp ?? 100;
      const res = roundManager.applyDamageToLocalPlayer(damage, {
        killerCallsign,
        killerTeam,
        weaponName: killerTeam === 'attacker' ? 'M4-CQB' : 'MP7A2',
        bypassDamageReduction: bypassReduction,
      });
      const dealt = Math.max(0, prevHp - (roundManager.getLocalSlot()?.hp ?? 0));
      if (dealt > 0) matchStats.recordDamageTaken(dealt);
      if (!res.alive) matchStats.recordDeath();
      if (roundManager.getPhase() === 'match_victory' && !finalBulletCutscene.isPlaying()) {
        hud.showVictoryOverlayNow(
          roundManager.getSnapshot(fps.getState().footPosition),
          matchStats.getSnapshot(),
        );
      }
      syncInputLock();
      return !res.alive;
    },
    advanceSimSeconds: async (seconds: number) => {
      const totalSteps = Math.max(1, Math.round(seconds * 60));
      let remaining = totalSteps;
      while (remaining > 0) {
        const batch = Math.min(20, remaining);
        for (let s = 0; s < batch; s++) {
          if (finalBulletCutscene.isPlaying()) {
            finalBulletCutscene.update(FIXED_DT);
          } else {
            scene.getPhysicsEngine()?._step(FIXED_DT);
            stepFixedSimulation(FIXED_DT);
          }
        }
        if (navMeshSyncPending) {
          navMeshSyncPending = false;
          navMesh.syncDestructibles();
        }
        remaining -= batch;
        if (remaining === 0 || totalSteps - remaining >= 60) {
          await new Promise<void>((resolve) =>
            document.hidden || renderPaused ? setTimeout(() => resolve(), 0) : requestAnimationFrame(() => resolve()),
          );
        }
      }
      return totalSteps;
    },
    findClearViewpointNear: (tx: number, ty: number, tz: number, distM = 3.2) => {
      const targetEye = new Vector3(tx, ty + 1.35, tz);
      const angles = [0, Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75, Math.PI, -Math.PI * 0.75, -Math.PI * 0.5, -Math.PI * 0.25];
      for (const r of [distM, distM * 0.78, distM * 1.25]) {
        for (const ang of angles) {
          const cx = tx + Math.cos(ang) * r;
          const cz = tz + Math.sin(ang) * r;
          const rawPos = new Vector3(cx, ty, cz);
          const footPos = navMesh.isReady() ? navMesh.getClosestPoint(rawPos) : rawPos;
          if (Math.abs(footPos.y - ty) > 0.75) continue;
          const horizD = Math.hypot(footPos.x - tx, footPos.z - tz);
          if (horizD < 1.65) continue;
          const camEye = new Vector3(footPos.x, footPos.y + 1.56, footPos.z);
          const delta = targetEye.subtract(camEye);
          const len = delta.length();
          if (len < 1.2) continue;
          const ray = new Ray(camEye, delta.scale(1 / len), Math.max(0.2, len - 0.35));
          const hit = scene.pickWithRay(
            ray,
            (m) =>
              m.isEnabled() &&
              m.isPickable &&
              m.metadata?.isWorldCollider === true &&
              m.metadata?.isViewmodel !== true &&
              m.metadata?.surfaceMaterial !== 'glass',
            true,
          );
          if (!hit || !hit.hit) {
            return [footPos.x, footPos.y, footPos.z];
          }
        }
      }
      return null;
    },
    setRenderPaused: (paused: boolean) => {
      renderPaused = paused;
      if (!paused) {
        accumulator = 0;
        telemetry.onResumeFromPause();
      }
    },

    // Milestone 7 APIs — Main Menu, Persistent Settings/Keybinds, Live Scoreboard & Credits
    setMainMenuOpen: (open: boolean) => hud.setMainMenuOpen(open),
    isMainMenuOpen: () => hud.isMainMenuOpen(),
    setSettingsOpen: (open: boolean, tab?: SettingsTabId) => hud.setSettingsOpen(open, tab),
    setScoreboardOpen: (open: boolean) => hud.setScoreboardOpen(open),
    setCreditsOpen: (open: boolean) => hud.setCreditsOpen(open),
    getPlayerSettings: () => ({ ...settings, keybinds: { ...settings.keybinds } }),
    setPlayerSettings: (patch: Partial<PlayerSettings>) =>
      applyPlayerSettings({
        ...settings,
        ...patch,
        keybinds: {
          ...settings.keybinds,
          ...(patch.keybinds ?? {}),
        },
      }),
    resetPlayerSettings: () => applyPlayerSettings(cloneDefaultSettings()),
    waitForAllAssets: () => {
      if (!backgroundAssetPromise) {
        backgroundAssetPromise = assets.preload(BACKGROUND_ASSETS, { concurrency: 6 });
      }
      return backgroundAssetPromise;
    },

    // SUPERSTRIKE V2 — 3D Gunsmith, FFA/TDM & Concurrent Action Verification Hooks
    setGunsmithOpen: (open: boolean, slot?: GunsmithFocusSlot) => {
      if (open) {
        hud.openGunsmith(false);
        if (slot) gunsmithShowcase.focusSlot(slot);
      } else {
        hud.closeGunsmithAndResume();
      }
    },
    isGunsmithOpen: () => hud.isGunsmithOpen(),
    setGunsmithInspectionCamera: (yaw: number, pitch: number, dist: number, lockSpin = true) => {
      gunsmithShowcase.setInspectionCamera(yaw, pitch, dist, lockSpin);
      wakeMenuRenderNow(true);
    },
    setWeaponCamo: (camo: WeaponCamoId) => {
      const next: WeaponLoadout = { ...weapon.getLoadout(), camo };
      if (isMeleeWeapon(next.weaponId) || operatorSelection.activeSlot === 'melee') {
        operatorSelection.knifeLoadout = { ...next };
      } else if (operatorSelection.activeSlot === 'secondary') {
        operatorSelection.secondaryLoadout = { ...next };
      } else {
        operatorSelection.primaryLoadout = { ...next };
      }
      weapon.equipLoadout(next);
      gunsmithShowcase.setLoadout(next);
      hud.syncLoadout(next);
      lightingRig.enforceClusteredMaterialCompatibility();
      fg.refreshObjectLists();
    },
    setReticleColor: (color: ReticleColorId) => {
      const next: WeaponLoadout = { ...weapon.getLoadout(), reticleColor: color };
      if (operatorSelection.activeSlot === 'secondary') {
        operatorSelection.secondaryLoadout = { ...next };
      } else if (!isMeleeWeapon(next.weaponId)) {
        operatorSelection.primaryLoadout = { ...next };
      }
      weapon.equipLoadout(next);
      gunsmithShowcase.setLoadout(next);
      hud.syncLoadout(next);
    },
    adjustVariableZoom: (steps: number) => weapon.adjustVariableZoom(steps),
    requestInstantRespawn: () => roundManager.requestInstantRespawn(),
    setFfaScoreLimit: (kills: number) => roundManager.setFfaTargetKills(kills),
    getGunsmithStats: () => computeGunsmithStats(weapon.getLoadout()),
    getMatchStats: () => matchStats.getSnapshot(),
    endEndlessRun: () => roundManager.endEndlessRunEarly(),
    getOperatorSelection: () => ({
      ...operatorSelection,
      primaryLoadout: { ...operatorSelection.primaryLoadout },
      secondaryLoadout: { ...operatorSelection.secondaryLoadout },
      knifeLoadout: { ...operatorSelection.knifeLoadout },
    }),
    getReloadSpeedMult: () => weapon.getReloadSpeedMult(),
    getConcurrentActionState: () => {
      const p = fps.getState();
      const w = weapon.getHudSnapshot();
      return {
        isSprinting: p.isSprinting,
        isSliding: p.isSliding,
        isGrounded: p.grounded,
        leanAlpha: p.leanAlpha,
        leanDirection: p.leanDir,
        adsAlpha: w.adsAlpha,
        isFiring: w.shotsFiredTotal > 0,
        ammoInMag: w.ammoInMag,
        stance: p.stance,
      };
    },
  };

  // Pre-allocated scratch vectors for 60Hz hot loop (zero GC!)
  const scratchAimOrigin = new Vector3();
  const scratchAimDir = new Vector3();
  const scratchIffWorld = new Vector3();
  const scratchIffProj = new Vector3();
  const unitIffViewport = new Viewport(0, 0, 1, 1);
  const friendlyIffMarkers: FriendlyIffMarker[] = [];
  const objectiveHudMarkers: ObjectiveHudMarker[] = [];
  let cachedMinimapRoomsMapId: MapId | null = null;
  let cachedMinimapRooms: MinimapHudData['rooms'] = [];
  const minimapAlliesScratch: MinimapHudData['allies'] = [];
  const minimapEnemiesScratch: MinimapHudData['enemies'] = [];
  const minimapSitesScratch: MinimapHudData['sites'] = [];
  const minimapDataScratch: MinimapHudData = {
    mapId: 'killbox_maze',
    playerX: 0,
    playerZ: 0,
    playerYawRad: 0,
    playerFloor: '1F',
    rooms: cachedMinimapRooms,
    allies: minimapAlliesScratch,
    enemies: minimapEnemiesScratch,
    gunshotBlips: gunshotRadarBlips,
    sites: minimapSitesScratch,
    defuser: null,
    localTeam: 'attacker',
    mode: 'sandbox',
  };

  // Fixed-timestep simulation accumulator (60 Hz) + CPU simulation timer
  const FIXED_DT = 1 / 60;
  let accumulator = 0;
  let renderPaused = false;
  let renderFrameTick = 0;
  let hudTelemetryAccum = 0;
  const defuserStateScratch: { planted: boolean; plantedPosition: [number, number, number] | null } = {
    planted: false,
    plantedPosition: null,
  };

  const stepFixedSimulation = (dt: number): void => {
    const playingKillcam = killcam.isPlaying() || intel.getMode() === 'killcam';
    fps.setExternalSpeedMultiplier(
      gadgets.getMovementSpeedMultiplier() * weapon.getMoveSpeedMultiplier(),
    );
    if (!playingKillcam) {
      fps.fixedUpdate(dt);
      weapon.update(dt);
    }
    casings.update(dt);
    lightingRig.updateMuzzleFlash(dt);
    for (let i = gunshotRadarBlips.length - 1; i >= 0; i--) {
      gunshotRadarBlips[i].ageSec += dt;
      if (gunshotRadarBlips[i].ageSec >= gunshotRadarBlips[i].maxAgeSec) {
        gunshotRadarBlips.splice(i, 1);
      }
    }
    const stepCamPos = intel.getMode() === 'fps' ? fps.camera.position : intel.intelCamera.position;
    range.update(dt, stepCamPos, hud.isMainMenuOpen());

    const fpsSt = fps.getState();
    fps.getAimRayToRef(scratchAimOrigin, scratchAimDir);
    const wSnapStep = weapon.getHudSnapshot();

    explosives.update(dt, fpsSt.eyePosition);
    gadgets.update(dt, fpsSt.footPosition, fpsSt.eyePosition, scratchAimDir, fps.camera, wSnapStep.adsAlpha);
    intel.update(dt, fps.camera);
    roundManager.update(dt, fpsSt.footPosition, holdingInteractKey);
    if (roundManager.getPhase() === 'action_phase') {
      const mSnap = roundManager.getSnapshot();
      matchStats.tick(dt, mSnap.endlessWave, mSnap.localGunGameTier);
    }

    roundManager.copyDefuserStateToRef(defuserStateScratch);
    botManager.update(dt, defuserStateScratch);
    netSync.update(dt);

    // Update EMP-disabled room light restore timers
    for (const [lightId, rem] of empLightTimers.entries()) {
      const nextRem = rem - dt;
      if (nextRem <= 0) {
        empLightTimers.delete(lightId);
        const fixture = range.killhouse.shootableLights.find((l) => l.lightId === lightId);
        if (!fixture || fixture.isIntact()) {
          lightingRig.interiorLights.get(lightId)?.setEnabled(true);
        }
      } else {
        empLightTimers.set(lightId, nextRem);
      }
    }

    // 15 Hz Killcam recorder / smooth 1P viewmodel ADS playback driver (holds clean freeze-frame for entire phase!)
    if (playingKillcam) {
      killcam.updatePlayback(dt, intel.intelCamera);
      fps.viewmodelCamera.position.copyFrom(intel.intelCamera.position);
      if (intel.intelCamera.rotationQuaternion && fps.viewmodelCamera.rotationQuaternion) {
        fps.viewmodelCamera.rotationQuaternion.copyFrom(intel.intelCamera.rotationQuaternion);
      }
      const kcSnap = killcam.getSnapshot();
      syncKillcamViewmodelWeapon(kcSnap.currentWeaponId);
      // Match authentic 1P ADS viewmodel FOV (56 deg hip -> 42 deg ADS) so Holo/ACOG sight picture renders at true scale!
      const vmHipFov = (56 * Math.PI) / 180;
      const vmAdsFov = (42 * Math.PI) / 180;
      fps.viewmodelCamera.fov = vmHipFov + (vmAdsFov - vmHipFov) * kcSnap.currentAdsAlpha;
      const victimId = kcSnap.metadata?.victimTargetId ?? null;
      if (victimId) {
        range.setKillcamVictimVisual(victimId, kcSnap.progress < 0.84);
      }
      viewmodel.update({
        dt,
        adsAlpha: kcSnap.currentAdsAlpha,
        isSprinting: false,
        isMoving: false,
        speedHoriz: 0,
        swayX: 0,
        swayY: 0,
        recoilKickPitch: kcSnap.currentFiring ? 0.015 : 0,
        recoilKickZ: kcSnap.currentFiring ? 0.012 : 0,
        reloadProgress: 0,
        isDryReload: false,
        inspectProgress: 0,
        meleeProgress: 0,
      });
    } else {
      const committed = killcam.recordTick(
        dt,
        fpsSt.eyePosition,
        fpsSt.yawRad,
        fpsSt.pitchRad,
        wSnapStep.adsAlpha,
        shotFiredSinceLastKillcamSample,
        wSnapStep.weaponId,
      );
      if (committed) {
        shotFiredSinceLastKillcamSample = false;
      }
    }
  };

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      accumulator = 0;
      telemetry.onResumeFromPause();
    }
  });

  // Pre-warm single fixed simulation tick & initial FrameGraph pass (bakes Lobby shadow map cleanly in <25ms)
  setBootSplashProgress(94, 'READYING ARENA');
  stepFixedSimulation(FIXED_DT);
  scene.render();
  accumulator = 0;
  telemetry.resetSimStats();

  if (webGpuLostDuringBoot) {
    throw new Error(webGpuLostReason || 'WebGPU context lost during boot');
  }

  let menuCameraActive = false;
  let combatVisualsHiddenForMenu = false;
  let menuDriftSec = 0;
  let consecutiveRenderErrors = 0;
  let loggedSimError = false;
  let loggedRenderError = false;
  let loggedHudError = false;
  let wasMenuThrottled = false;
  let lastStaticModalActive = false;
  let lastRenderedMenuMapId: MapId | null = range.mapId;
  let lastRenderedCanvasKey = `${canvas.width}x${canvas.height}`;

  engine.runRenderLoop(() => {
    // MacBook Air thermal & multi-tab discipline: skip GPU scene rendering when tab is hidden/paused or swapping maps
    if (document.hidden || renderPaused || mapTransitionInFlight) {
      return;
    }

    const netConnected = netSync.session.isConnected();
    const finalCutscenePlaying = finalBulletCutscene.isPlaying();
    const gunsmithOpen = !finalCutscenePlaying && hud.isGunsmithOpen();
    const mainMenuOpen = !finalCutscenePlaying && hud.isMainMenuOpen();
    const anyModalOpen = !finalCutscenePlaying && (hud.isAnyModalOpen() || isModalMatchPhase());
    const anyMenuOverlayOpen = mainMenuOpen || gunsmithOpen || anyModalOpen;
    const soloMenuPowerSave = !finalCutscenePlaying && anyMenuOverlayOpen && !netConnected;
    const isStaticModal =
      soloMenuPowerSave &&
      !gunsmithOpen &&
      (hud.isStaticOverlayOpen() || !mainMenuOpen);

    // Detect resize / unrendered frame / map change so static modals reuse the live canvas at 0 GPU renders/sec!
    const curCanvasKey = `${canvas.width}x${canvas.height}`;
    const canvasResized = curCanvasKey !== lastRenderedCanvasKey;
    if (canvasResized) {
      lastRenderedCanvasKey = curCanvasKey;
      staticModalSettleFrames = 1;
    }
    if (isStaticModal !== lastStaticModalActive) {
      lastStaticModalActive = isStaticModal;
      if (isStaticModal) {
        const needsBaseFrame = !hasRenderedOnce || lastRenderedMenuMapId !== range.mapId || !mainMenuOpen ? 2 : 0;
        staticModalSettleFrames = Math.max(staticModalSettleFrames, needsBaseFrame);
      } else {
        staticModalSettleFrames = 0;
      }
    }

    // Menu thermal cap:
    // - Static modals (Pause / Settings / LAN): 0 renders/sec over existing canvas frame -> instant paint & silent fans!
    // - Idle Play Lobby or idle Gunsmith (not dragging/zooming/pulsing): gentle 24 FPS (~41ms) -> >60% less GPU load!
    // - Active Gunsmith drag/zoom/equip pulse, Final Kill Bullet-Cam, or live combat: full uncapped 60+ FPS!
    const nowMs = performance.now();
    // P0 Guard: Never skip hud.update() when match_victory has just triggered (e.g. Gun Game final melee,
    // Endless Pause END RUN & STATS, or initial-click winning shot) until #fps-victory-overlay is open!
    const victoryPendingPaint =
      !finalCutscenePlaying &&
      roundManager.getPhase() === 'match_victory' &&
      !hud.isVictoryOverlayOpen();
    if (victoryPendingPaint) {
      staticModalSettleFrames = Math.max(staticModalSettleFrames, 1);
    }
    if (soloMenuPowerSave) {
      if (isStaticModal && staticModalSettleFrames <= 0) {
        wasMenuThrottled = true;
        accumulator = 0;
        return;
      }
      const gunsmithNeedsSmooth = gunsmithOpen && gunsmithShowcase.isInteractiveMotionActive();
      if (!isStaticModal && !gunsmithNeedsSmooth && !victoryPendingPaint && nowMs - lastMenuRenderMs < 41) {
        wasMenuThrottled = true;
        return;
      }
      lastMenuRenderMs = nowMs;
      if (isStaticModal && staticModalSettleFrames > 0) {
        staticModalSettleFrames -= 1;
      }
    } else if (wasMenuThrottled) {
      wasMenuThrottled = false;
      accumulator = 0;
      telemetry.onResumeFromPause();
    }

    if (resetSimClockPending) {
      resetSimClockPending = false;
      // Warm up both alternating AI ticks (perception + Recast repath) & Havok broadphase before live telemetry starts
      try {
        stepFixedSimulation(FIXED_DT);
        stepFixedSimulation(FIXED_DT);
      } catch (err) {
        if (!loggedSimError) {
          loggedSimError = true;
          console.error('[SUPERSTRIKE] Warmup simulation step failed:', err);
        }
      }
      accumulator = 0;
      telemetry.tick();
      telemetry.resetSimStats();
    }
    const frameMs = telemetry.tick();
    const dtSec = Math.min(0.066, frameMs * 0.001);
    accumulator += dtSec;
    renderFrameTick += 1;

    // Keep 2048px PCF sun shadow pass strictly disabled whenever ANY menu/lobby/Gunsmith/modal overlay is open
    // (including LAN rooms with netConnected=true & post-match Leave to Lobby -> Play Lobby stays <= 83 DC on all 4 maps!)
    if (anyMenuOverlayOpen && !gunsmithOpen && lastRenderedMenuMapId !== range.mapId) {
      lastRenderedMenuMapId = range.mapId;
    }
    fg.setShadowTaskDisabled(!finalCutscenePlaying && anyMenuOverlayOpen);

    const simStart = performance.now();
    // Freeze Havok physics & AI stepping during solo menus or during the Final Kill Bullet-Cam slow-motion cutscene!
    const soloSimPaused = soloMenuPowerSave || finalCutscenePlaying;
    if (soloSimPaused) {
      accumulator = 0;
      if (finalCutscenePlaying) {
        finalBulletCutscene.update(dtSec);
      }
    } else {
      markActiveMapDirty(range.mapId);
      try {
        const heavyCombat = botManager.getAllBots().length > 0 || netConnected;
        let maxSteps = frameMs > 22 ? 1 : 2;
        if (
          botManager.getAllBots().length > 0 &&
          (navMeshSyncPending || navMesh.hasPendingDestructibleSync())
        ) {
          navMeshSyncPending = false;
          navMesh.syncDestructiblesIncremental();
          maxSteps = performance.now() - simStart >= 1.0 ? 0 : 1;
        }
        let steps = 0;
        while (accumulator >= FIXED_DT && steps < maxSteps) {
          const stepStart = performance.now();
          stepFixedSimulation(FIXED_DT);
          accumulator -= FIXED_DT;
          steps += 1;
          const now = performance.now();
          const elapsed = now - simStart;
          const stepMs = now - stepStart;
          const budgetElapsed = heavyCombat ? 1.2 : 2.2;
          const budgetProjected = heavyCombat ? 2.6 : 4.2;
          // Predictive spiral-of-death guard: never stack a 2nd step onto a heavy breach/combat step (<12ms p99 lock)
          if (
            accumulator >= FIXED_DT &&
            (stepMs >= 1.5 || elapsed >= budgetElapsed || elapsed + stepMs >= budgetProjected)
          ) {
            accumulator = Math.min(accumulator, FIXED_DT * 2);
            break;
          }
        }
      } catch (err) {
        accumulator = 0;
        if (!loggedSimError) {
          loggedSimError = true;
          console.error('[SUPERSTRIKE] Fixed simulation error:', err);
        }
      }
    }
    telemetry.recordCpuSimMs(performance.now() - simStart);

    // Update 3D Gunsmith smooth camera orbit/focus & projected 3D callout pins OR live 3D cinematic lobby sweep!
    if (finalCutscenePlaying) {
      range.update(0, finalBulletCutscene.camera.position, false);
    } else if (gunsmithOpen) {
      gunsmithShowcase.update(dtSec);
      hud.updateGunsmithCallouts(
        gunsmithShowcase.getProjectedAttachmentNodes(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight),
      );
    } else if (mainMenuOpen && intel.getMode() === 'fps') {
      menuCameraActive = true;
      menuDriftSec += dtSec;
      applyLobbyHeroCamera(range.mapId, menuDriftSec);
      range.update(0, fps.camera.position, true);
    } else if (menuCameraActive) {
      menuCameraActive = false;
      fps.syncCameraNow();
      range.update(0, fps.camera.position, false);
    }

    // Drive HDR ACES post-process damage vignette smoothly from local operator HP
    const localHpNow = roundManager.getLocalSlot()?.hp ?? 100;
    const damageVig =
      !anyModalOpen && !finalCutscenePlaying && localHpNow < 60
        ? Math.min(1, (60 - localHpNow) / 55)
        : 0;
    fg.setDamageVignette(damageVig);

    // Sync spatial audio listener & conservative bot rig occlusion culling ONCE per rendered frame
    try {
      const activeCam = finalBulletCutscene.isPlaying()
        ? finalBulletCutscene.camera
        : gunsmithOpen
          ? gunsmithShowcase.camera
          : intel.getMode() === 'fps'
            ? fps.camera
            : intel.intelCamera;
      const camFwd = activeCam.getForwardRay().direction;
      const wantCombatHiddenForMenu = mainMenuOpen && !gunsmithOpen;
      if (wantCombatHiddenForMenu !== combatVisualsHiddenForMenu) {
        combatVisualsHiddenForMenu = wantCombatHiddenForMenu;
        setRagdollsHiddenForMenu(scene, wantCombatHiddenForMenu);
        range.killhouse.debris.setMenuHidden(wantCombatHiddenForMenu);
        weapon.setEffectsHiddenForMenu(wantCombatHiddenForMenu);
        casings.setMenuHidden(wantCombatHiddenForMenu);
        if (wantCombatHiddenForMenu) {
          fg.setViewmodelCamera(undefined);
        } else if (!gunsmithOpen && !finalCutscenePlaying) {
          fg.setViewmodelCamera(
            intel.getMode() === 'fps' || intel.getMode() === 'killcam' ? fps.viewmodelCamera : undefined,
          );
        }
      }
      if (wantCombatHiddenForMenu) {
        botManager.hideAllRigsForMenu();
      } else if (!gunsmithOpen && (botManager.getAllBots().length > 0 || netConnected)) {
        botManager.updateCameraVisibility(activeCam.position, camFwd);
        botManager.flushThinInstanceBatches(netSync.getExtraThinWeaponTransforms());
      }
      if (!gunsmithOpen && !mainMenuOpen) {
        weapon.flushThinInstances();
        casings.flushThinInstances();
        range.killhouse.debris.flushThinInstances();
        range.flushThinInstances?.();
        flushRagdollThinInstances(scene, activeCam.position, camFwd);
      } else if (mainMenuOpen && !gunsmithOpen) {
        range.flushThinInstances?.();
      }
      portalAudio.updateListener(activeCam.position, camFwd);

      if (visualListsDirty) {
        visualListsDirty = false;
        lightingRig.enforceClusteredMaterialCompatibility();
        fg.refreshObjectLists();
      }

      scene.render();
      hasRenderedOnce = true;
      lastRenderedWasGunsmith = gunsmithOpen;
      if (soloMenuPowerSave) {
        lastMenuRenderMs = performance.now();
      }
      consecutiveRenderErrors = 0;
    } catch (err) {
      consecutiveRenderErrors += 1;
      if (!loggedRenderError) {
        loggedRenderError = true;
        console.error('[SUPERSTRIKE] Render error:', err);
      }
      if (engineCtx.backend === 'webgpu' && consecutiveRenderErrors >= 3) {
        triggerWebGl2RecoveryOnce();
        return;
      }
    }

    try {
      hudTelemetryAccum += frameMs;
      const snap = hudTelemetryAccum >= 220 ? telemetry.getSnapshot() : undefined;
      if (snap) hudTelemetryAccum = 0;

      const curFpsState = fps.getState();
      const curRoom = range.acousticGraph.findRoomAt([
        curFpsState.eyePosition.x,
        curFpsState.eyePosition.y,
        curFpsState.eyePosition.z,
      ]);
      fps.getAimRayToRef(scratchAimOrigin, scratchAimDir);
      const reinfTarget =
        intel.getMode() === 'fps'
          ? findReinforceTarget(curFpsState.footPosition, scratchAimOrigin, scratchAimDir)
          : null;
      const reinfKey = formatKeyCodeLabel(settings.keybinds.interact);
      const reinforcePrompt = reinfTarget
        ? reinfTarget.kind === 'wall'
          ? `[${reinfKey}] REINFORCE WALL`
          : `[${reinfKey}] REINFORCE HATCH`
        : null;

      const matchSnap = roundManager.getSnapshot(curFpsState.footPosition);
      const intelSnap = intel.getHudSnapshot();
      const killcamSnap = killcam.getSnapshot();
      friendlyIffMarkers.length = 0;
      objectiveHudMarkers.length = 0;
      const liveFpsHudReady =
        intel.getMode() === 'fps' && !hud.isAnyModalOpen() && !killcamSnap.active;
      const transform = fps.camera.getTransformationMatrix();
      const camPos = fps.camera.position;

      if (
        matchSnap.mode !== 'sandbox' &&
        matchSnap.mode !== 'ffa' &&
        matchSnap.mode !== 'gun_game' &&
        liveFpsHudReady
      ) {
        const localTeam = matchSnap.localPlayerTeam;
        const bots = botManager.getAllBots();
        for (let i = 0; i < bots.length; i++) {
          const b = bots[i];
          if (!b.alive || b.team !== localTeam) continue;
          const rawDist = Vector3.Distance(camPos, b.footPos);
          const tagHeight = 1.84 + Math.min(0.14, rawDist * 0.008);
          scratchIffWorld.set(b.footPos.x, b.footPos.y + tagHeight, b.footPos.z);
          const dist = Vector3.Distance(camPos, scratchIffWorld);
          if (dist < 0.75 || dist > 45) continue;
          Vector3.ProjectToRef(
            scratchIffWorld,
            Matrix.IdentityReadOnly,
            transform,
            unitIffViewport,
            scratchIffProj,
          );
          if (
            scratchIffProj.z >= 0 &&
            scratchIffProj.z <= 1 &&
            scratchIffProj.x >= 0.04 &&
            scratchIffProj.x <= 0.96 &&
            scratchIffProj.y >= 0.08 &&
            scratchIffProj.y <= 0.90
          ) {
            const reticleDist = Math.hypot(scratchIffProj.x - 0.5, scratchIffProj.y - 0.5);
            friendlyIffMarkers.push({
              id: b.slotId,
              callsign: b.callsign,
              hp: Math.round(b.hp),
              maxHp: Math.round(b.maxHp),
              distanceM: Math.round(dist),
              screenX: Math.round(scratchIffProj.x * 1000) / 1000,
              screenY: Math.round(scratchIffProj.y * 1000) / 1000,
              compact: dist > 15 && reticleDist > 0.14,
            });
          }
        }
        // Sort nearest-first and de-collide overlapping screen-space squad tags so labels never stack
        friendlyIffMarkers.sort((a, b) => a.distanceM - b.distanceM);
        for (let i = 0; i < friendlyIffMarkers.length; i++) {
          const cur = friendlyIffMarkers[i];
          for (let j = 0; j < i; j++) {
            const prev = friendlyIffMarkers[j];
            if (Math.abs(cur.screenX - prev.screenX) < 0.085 && Math.abs(cur.screenY - prev.screenY) < 0.042) {
              cur.screenY = Math.max(0.08, prev.screenY - 0.044);
              cur.compact = true;
            }
          }
        }
      }

      // Project 3D Objective Waypoints ([A], [B], [DEF], or compound [OBJ] approach)
      const pushObjectiveWaypoint = (
        id: string,
        badge: string,
        label: string,
        kind: ObjectiveHudMarker['kind'],
        wx: number,
        wy: number,
        wz: number,
        floorLabel: string,
      ): void => {
        scratchIffWorld.set(wx, wy, wz);
        const dist = Vector3.Distance(camPos, scratchIffWorld);
        Vector3.ProjectToRef(
          scratchIffWorld,
          Matrix.IdentityReadOnly,
          transform,
          unitIffViewport,
          scratchIffProj,
        );
        const behind = scratchIffProj.z < 0 || scratchIffProj.z > 1;
        let sx = scratchIffProj.x;
        let sy = scratchIffProj.y;
        const onScreen =
          !behind && sx >= 0.06 && sx <= 0.94 && sy >= 0.14 && sy <= 0.84;
        let offscreenAngleDeg: number | undefined;
        if (!onScreen) {
          let dx = sx - 0.5;
          let dy = sy - 0.5;
          if (behind) {
            dx = -dx;
            dy = -dy;
            if (Math.hypot(dx, dy) < 0.001) dy = 1;
          }
          const len = Math.max(0.0001, Math.hypot(dx, dy));
          const ux = dx / len;
          const uy = dy / len;
          const maxRx = 0.43;
          const maxRy = 0.34;
          const tScale = Math.min(
            Math.abs(ux) > 1e-4 ? maxRx / Math.abs(ux) : 10,
            Math.abs(uy) > 1e-4 ? maxRy / Math.abs(uy) : 10,
          );
          sx = Math.max(0.06, Math.min(0.94, 0.5 + ux * tScale));
          sy = Math.max(0.14, Math.min(0.84, 0.5 + uy * tScale));
          offscreenAngleDeg = (Math.atan2(uy, ux) * 180) / Math.PI + 90;
        }
        const dyWorld = wy - curFpsState.eyePosition.y;
        const floorDelta: ObjectiveHudMarker['floorDelta'] =
          dyWorld > 2.1 ? 'above' : dyWorld < -2.1 ? 'below' : 'same';
        objectiveHudMarkers.push({
          id,
          badge,
          label,
          kind,
          screenX: Math.round(sx * 1000) / 1000,
          screenY: Math.round(sy * 1000) / 1000,
          onScreen,
          offscreenAngleDeg,
          distanceM: Math.round(dist),
          floorDelta,
          floorLabel,
        });
      };

      if (liveFpsHudReady && matchSnap.mode === 'bomb_5v5') {
        const sites = range.killhouse.bombSites;
        if (matchSnap.phase === 'post_plant' && matchSnap.defuser.plantedPosition) {
          const dp = matchSnap.defuser.plantedPosition;
          const defRoom = range.acousticGraph.findRoomAt(dp);
          pushObjectiveWaypoint(
            'defuser',
            'DEF',
            'DEFUSER',
            'defuser',
            dp[0],
            dp[1] + 1.15,
            dp[2],
            defRoom?.floor ?? '1F',
          );
        } else {
          let shownSiteCount = 0;
          for (let i = 0; i < sites.length; i++) {
            const s = sites[i];
            const visibleForTeam =
              matchSnap.localPlayerTeam === 'defender' ||
              s.discovered ||
              intelSnap.discoveredSites.includes(s.id);
            if (!visibleForTeam) continue;
            shownSiteCount++;
            pushObjectiveWaypoint(
              `site_${s.id}`,
              s.id,
              s.callout,
              'site',
              s.center.x,
              s.center.y + 1.45,
              s.center.z,
              s.floor ?? '1F',
            );
          }
          if (shownSiteCount === 0 && sites.length > 0 && matchSnap.localPlayerTeam === 'attacker') {
            let cx = 0;
            let cy = 0;
            let cz = 0;
            for (let i = 0; i < sites.length; i++) {
              cx += sites[i].center.x;
              cy += sites[i].center.y;
              cz += sites[i].center.z;
            }
            const inv = 1 / sites.length;
            pushObjectiveWaypoint(
              'approach_obj',
              'OBJ',
              'BREACH COMPOUND',
              'approach',
              cx * inv,
              cy * inv + 1.45,
              cz * inv,
              sites[0].floor ?? '1F',
            );
          }
        }
      } else if (
        liveFpsHudReady &&
        matchSnap.mode === 'training_grounds' &&
        (curRoom?.floor === 'EXT' || !curRoom) &&
        range.killhouse.bombSites.length > 0
      ) {
        const s0 = range.killhouse.bombSites[0];
        pushObjectiveWaypoint(
          'tg_approach',
          'OBJ',
          'COMPOUND',
          'approach',
          s0.center.x,
          s0.center.y + 1.45,
          s0.center.z,
          s0.floor ?? '1F',
        );
      }

      // Update zero-GC tactical minimap snapshot (shown on all tactical CQB maps & match modes)
      let activeMinimap: MinimapHudData | undefined;
      if (liveFpsHudReady && (matchSnap.mode !== 'sandbox' || range.mapId !== 'firing_range')) {
        if (cachedMinimapRoomsMapId !== range.mapId) {
          cachedMinimapRoomsMapId = range.mapId;
          cachedMinimapRooms = range.acousticGraph.getAllRooms().map((r) => ({
            name: r.calloutName,
            floor: r.floor,
            minX: r.min[0],
            maxX: r.max[0],
            minZ: r.min[2],
            maxZ: r.max[2],
          }));
          minimapDataScratch.rooms = cachedMinimapRooms;
        }
        minimapDataScratch.mapId = range.mapId;
        minimapDataScratch.playerX = curFpsState.footPosition.x;
        minimapDataScratch.playerZ = curFpsState.footPosition.z;
        minimapDataScratch.playerYawRad = curFpsState.yawRad;
        minimapDataScratch.playerFloor = curRoom?.floor ?? '1F';
        minimapDataScratch.localTeam = matchSnap.localPlayerTeam;
        minimapDataScratch.mode = matchSnap.mode;
        minimapDataScratch.gunshotBlips = gunshotRadarBlips;

        minimapAlliesScratch.length = 0;
        minimapEnemiesScratch.length = 0;
        const bots = botManager.getAllBots();
        for (let i = 0; i < bots.length; i++) {
          const b = bots[i];
          if (!b.alive) continue;
          const bRoom = range.acousticGraph.findRoomAt([b.footPos.x, b.footPos.y + 1.0, b.footPos.z]);
          if (matchSnap.mode === 'tdm' && b.team === matchSnap.localPlayerTeam) {
            minimapAlliesScratch.push({
              x: b.footPos.x,
              z: b.footPos.z,
              floor: bRoom?.floor ?? '1F',
            });
          } else {
            const scanned = intelSnap.pings.some(
              (p) => p.kind === 'red_enemy_scan' && p.label.includes(b.callsign),
            );
            if (scanned) {
              minimapEnemiesScratch.push({
                x: b.footPos.x,
                z: b.footPos.z,
                floor: bRoom?.floor ?? '1F',
                scanned: true,
              });
            }
          }
        }

        minimapSitesScratch.length = 0;
        if (matchSnap.mode === 'bomb_5v5') {
          for (let i = 0; i < range.killhouse.bombSites.length; i++) {
            const s = range.killhouse.bombSites[i];
            minimapSitesScratch.push({
              id: s.id,
              x: s.center.x,
              z: s.center.z,
              floor: s.floor ?? '1F',
              discovered:
                matchSnap.localPlayerTeam === 'defender' ||
                s.discovered ||
                intelSnap.discoveredSites.includes(s.id),
            });
          }
        }
        if (matchSnap.phase === 'post_plant' && matchSnap.defuser.plantedPosition) {
          const dp = matchSnap.defuser.plantedPosition;
          const defRoom = range.acousticGraph.findRoomAt(dp);
          minimapDataScratch.defuser = {
            x: dp[0],
            z: dp[2],
            floor: defRoom?.floor ?? '1F',
          };
        } else {
          minimapDataScratch.defuser = null;
        }
        activeMinimap = minimapDataScratch;
      }

      const curWeaponSnap = weapon.getHudSnapshot();
      hud.update(
        dtSec,
        curFpsState,
        curWeaponSnap,
        snap,
        explosives.getHudState(),
        {
          match: matchSnap,
          matchStats: matchSnap.phase === 'match_victory' ? matchStats.getSnapshot() : undefined,
          gadgets: gadgets.getHudSnapshot(),
          intel: intelSnap,
          killcam: killcamSnap,
          calloutName: curRoom?.calloutName ?? range.mapName,
          calloutFloor: curRoom?.floor ?? '1F',
          operatorSelection,
          reinforcePrompt,
          mapName: range.mapName,
          friendlyMarkers: friendlyIffMarkers,
          objectiveMarkers: objectiveHudMarkers,
          minimap: activeMinimap,
        },
      );

      // Sync live 3D corner operator avatar HUD (hides cleanly at 0 draw calls during menus, scoreboard, death, or sniper scope!)
      const activeTeam =
        matchSnap && matchSnap.mode !== 'sandbox'
          ? matchSnap.localPlayerTeam
          : OPERATORS[operatorSelection.operatorId].team;
      hudAvatarPaperDoll.setTeam(activeTeam);
      const isMagnifiedScopeBlackout =
        !curWeaponSnap.isMeleeWeapon &&
        curWeaponSnap.adsAlpha > 0.55 &&
        curWeaponSnap.opticMagnification >= 2.4;
      const showAvatarHud =
        !hud.isAnyModalOpen() &&
        !hud.isScoreboardOpen() &&
        !isModalMatchPhase() &&
        !finalBulletCutscene.isPlaying() &&
        intel.getMode() === 'fps' &&
        !killcam.isPlaying() &&
        (matchSnap === undefined || matchSnap.mode === 'sandbox' || roundManager.isLocalPlayerAlive()) &&
        !isMagnifiedScopeBlackout;
      hud.setStanceTagVisible(!isMagnifiedScopeBlackout);
      hudAvatarPaperDoll.update(
        dtSec,
        curFpsState,
        curWeaponSnap,
        hud.getAvatarSlotElement(),
        canvas,
        showAvatarHud,
      );
    } catch (err) {
      if (!loggedHudError) {
        loggedHudError = true;
        console.error('[SUPERSTRIKE] HUD update error:', err);
      }
    }
  });

  bootCompleted = true;
  lastUserInteractionMs = performance.now();
  dismissBootSplash();

  const noteUserActivity = (): void => {
    lastUserInteractionMs = performance.now();
  };
  window.addEventListener('pointerdown', noteUserActivity, { capture: true, passive: true });
  window.addEventListener('keydown', noteUserActivity, { capture: true, passive: true });

  // Pre-build off-DOM Gunsmith, Custom Lobby, and Settings DOM panes right after first paint so even the 1st tab switch takes < 2ms JS!
  window.setTimeout(() => {
    try {
      hud.prewarmTabPanes();
    } catch {
      // Ignore optional DOM prewarm errors
    }
  }, 40);

  const waitUntilUserIdle = async (minIdleMs = 5000): Promise<void> => {
    for (;;) {
      const idleElapsed = performance.now() - lastUserInteractionMs;
      if (
        !document.hidden &&
        !mapTransitionInFlight &&
        !mainMenuLaunchInFlight &&
        !gunsmithShowcase.isActive() &&
        idleElapsed >= minIdleMs
      ) {
        return;
      }
      await new Promise<void>((resolve) => window.setTimeout(resolve, 350));
    }
  };

  // Prefetch remaining weapon/map GLB bytes into RAM off the WebGL thread (0.00 ms GPU/texImage2D stall!)
  window.setTimeout(() => {
    void assets.prefetchBytes(BACKGROUND_ASSETS, 4);
  }, 600);

  // Run strictly non-shader idle warmup (Recast NavMesh WASM + optional legacy operator anim GLB) only when truly idle (>= 5s)
  // so menu navigation, Gunsmith browsing, and Deploy NEVER suffer a single background WebGL stall!
  window.setTimeout(() => {
    void (async () => {
      try {
        await waitUntilUserIdle(5000);
        if (!navMesh.isReady() && !mapTransitionInFlight) {
          await ensureActiveNavMeshReady();
        }
        await waitUntilUserIdle(5000);
        await ensureOperatorAnimLibraryLoaded();
      } catch (err) {
        console.warn('[SUPERSTRIKE] Deferred idle warmup skipped:', err);
      }
    })();
  }, 5200);
}

void (async () => {
  try {
    await bootstrapSuperstrike(false);
  } catch (err) {
    const win = window as unknown as {
      __SUPERSTRIKE_ACTIVE_ENGINE_CTX__?: { backend?: string; dispose?: () => void };
    };
    const activeCtx = win.__SUPERSTRIKE_ACTIVE_ENGINE_CTX__;
    const wasWebGpu = activeCtx?.backend === 'webgpu' || !activeCtx;
    const alreadyForcedWebGl =
      new URLSearchParams(window.location.search).get('backend') === 'webgl2';
    if (wasWebGpu && !alreadyForcedWebGl) {
      setBootSplashProgress(18, 'SWITCHING TO WEBGL2 COMPATIBILITY MODE...');
      try {
        activeCtx?.dispose?.();
      } catch {
        // Ignore disposal errors from failed WebGPU context
      }
      win.__SUPERSTRIKE_ACTIVE_ENGINE_CTX__ = undefined;
      const oldCanvas = document.getElementById('render-canvas');
      if (oldCanvas?.parentElement) {
        const fresh = document.createElement('canvas');
        fresh.id = 'render-canvas';
        fresh.setAttribute('tabindex', '0');
        oldCanvas.replaceWith(fresh);
      }
      const hudRoot = document.getElementById('hud-root');
      const uiRoot = document.getElementById('ui-root');
      if (hudRoot) hudRoot.innerHTML = '';
      if (uiRoot) uiRoot.innerHTML = '';
      await bootstrapSuperstrike(true);
      return;
    }
    throw err;
  }
})();
