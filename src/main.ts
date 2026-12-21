import { Scene } from '@babylonjs/core/scene';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Ray } from '@babylonjs/core/Culling/ray';

import { createGameEngine } from './engine/renderer';
import { initHavokPhysics } from './engine/physics';
import { createTacticalFrameGraph } from './engine/frameGraph';
import { createTacticalLightingRig } from './engine/lighting';
import { TacticalAssetRegistry, type AssetLoadTelemetry } from './engine/assetLoader';
import { createProceduralTacticalIbl } from './engine/environmentIbl';
import { PerformanceTelemetry, type TelemetrySnapshot } from './engine/telemetry';
import {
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
  type WeaponHudSnapshot,
} from './weapons/weaponController';
import { WEAPONS, WEAPON_IDS, type WeaponId, type WeaponLoadout } from './weapons/weaponData';
import { computeBallisticDamage, computeWeaponTtk, stepFireClock } from './weapons/ballisticsMath';
import { TacticalAudio } from './audio/weaponAudio';
import {
  PortalSpatialAudioEngine,
  type PropagationResult,
} from './audio/portalAudio';
import { buildMapById } from './maps/mapRegistry';
import type { MapId, TacticalMapWorld } from './maps/mapTypes';
import { TacticalNavMeshManager, type NavMeshTelemetry } from './ai/navMeshManager';
import { RangeHud } from './ui/rangeHud';
import { ExplosivesSystem, type ExplosivesHudState } from './destruction/explosives';
import { prewarmRagdollResources } from './destruction/ragdoll';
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
  TacticalRoundManager,
  type GameMode,
  type MatchHudSnapshot,
} from './match/roundManager';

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
  equipWeaponSlot: (slot: 'primary' | 'secondary') => void;
  startMatch: (
    mode: GameMode,
    options?: { localTeam?: TeamSide; roundsToWin?: number; sideSwapAfterRound?: number },
  ) => MatchHudSnapshot;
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
    killerCallsign: string;
    killerTeam: TeamSide;
    victimCallsign: string;
    victimTeam: TeamSide;
    assistCallsign?: string;
    weaponName: string;
    headshot?: boolean;
    wallbang?: boolean;
    distanceM?: number;
  }) => void;
  getMatchState: () => MatchHudSnapshot;
  getGadgetState: () => GadgetHudSnapshot;
  getDeployedGadgets: () => ReturnType<TacticalGadgetSystem['getDeployedSummary']>;
  getIntelState: () => IntelHudSnapshot;
  getKillcamState: () => KillcamPlaybackSnapshot;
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
}

declare global {
  interface Window {
    __SUPERSTRIKE__?: SuperstrikeDebugHandle;
  }
}

async function bootstrapSuperstrike(): Promise<void> {
  const canvas = document.getElementById('render-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !hudRoot || !uiRoot) {
    throw new Error('Missing #render-canvas, #hud-root, or #ui-root in DOM');
  }

  let settings: PlayerSettings = loadPlayerSettings();
  const engineCtx = await createGameEngine(canvas, {
    maxEffectiveDpr: 1.25,
    renderScale: settings.renderScale,
    dynamicResolution: settings.dynamicResolution,
  });
  const { engine } = engineCtx;

  const scene = new Scene(engine);
  // Day-1 coordinate invariant: right-handed glTF coordinate system globally
  scene.useRightHandedSystem = true;
  const skyColor = new Color4(0.30, 0.39, 0.50, 1.0);
  scene.clearColor = skyColor;

  await initHavokPhysics(scene);

  // Self-hosted procedural PBR IBL environment cubemap (zero external CDN .env requests)
  const iblTex = createProceduralTacticalIbl(scene, 0.46);

  // Preload all Blender-edited, Meshopt+WebP compressed Sketchfab GLBs from public/assets/
  const assets = new TacticalAssetRegistry(scene);
  const preloadList = [
    ...WEAPON_IDS.map((wid) => `weapons/${wid}.glb`),
    'viewmodel/fp_gloves.glb',
    'operators/op_attacker_base.glb',
    'operators/op_defender_base.glb',
    'operators/tactical_anims.glb',
    'props/prop_extinguisher.glb',
    'props/prop_extinguisher_fractured.glb',
    'props/prop_office_chair.glb',
    'props/prop_office_chair_fractured.glb',
    'props/prop_monitor.glb',
    'props/prop_monitor_fractured.glb',
    'props/prop_crate.glb',
    'props/prop_crate_fractured.glb',
    'props/prop_cctv.glb',
    'props/prop_cctv_fractured.glb',
    'props/prop_jersey_barrier.glb',
    'props/prop_ceiling_light.glb',
    'props/prop_ceiling_light_fractured.glb',
  ];
  await assets.preload(preloadList);
  await TacticalOperatorRig.initSharedAnimationLibrary(scene, assets);

  const audio = new TacticalAudio();
  audio.setVolumes(settings.masterVolume, settings.sfxVolume);

  // Active Tactical Map World (starts on Firing Range for backward-compatible M1-M4 boot; hot-swappable to all 3 CQB maps!)
  let range: TacticalMapWorld = buildMapById(scene, 'firing_range', assets, 0);
  let navMesh = new TacticalNavMeshManager();

  // Babylon.js 9 AudioEngineV2 + Room-Portal Spatial Audio Engine
  const portalAudio = new PortalSpatialAudioEngine(range.acousticGraph);
  portalAudio.setVolumes(settings.masterVolume, settings.sfxVolume);
  await portalAudio.initAudioEngineV2();

  // Havok PhysicsCharacterController FPS rig + depth-cleared viewmodel camera
  const fps = new FpsController(scene, canvas, range.spawnFootPos, settings);
  fps.setVaultZones(range.getActiveVaultZones());
  fps.setRappelZones(range.rappelZones);

  range.killhouse.onVaultZonesChanged = () => {
    fps.setVaultZones(range.getActiveVaultZones());
  };

  let operatorSelection: OperatorSelectionState = createDefaultOperatorSelection('vulcan');
  const initialLoadout: WeaponLoadout = { ...operatorSelection.primaryLoadout };

  const viewmodel = new FirstPersonViewmodel(scene, fps.viewmodelCamera, initialLoadout, assets);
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

  // High-contrast clustered interior lighting + directional shadows
  const lightingRig = createTacticalLightingRig(scene, range.lightSpecs, {
    sunIntensity: 1.85,
    hemiIntensity: 0.26,
  });
  for (const caster of range.shadowCasters) {
    lightingRig.addShadowCaster(caster);
  }
  range.killhouse.bindShootableLights(lightingRig);
  lightingRig.enforceClusteredMaterialCompatibility();

  // Late-bound references for clean cross-system callbacks
  let gadgets!: TacticalGadgetSystem;
  let intel!: TacticalIntelSystem;
  let roundManager!: TacticalRoundManager;
  let fg!: Awaited<ReturnType<typeof createTacticalFrameGraph>>;
  let hud!: RangeHud;
  const empLightTimers = new Map<string, number>();
  let cookingSecondaryFrag = false;
  let lastExplosiveWeaponName = 'EXPLOSIVE';

  // Tactical Explosives & Breaching Manager with Bandit Tricking & CIPHER Jammer counterplay hooks
  const explosives = new ExplosivesSystem(
    scene,
    range.killhouse.debris,
    {
      softWalls: range.killhouse.softWalls,
      verticalFloors: range.killhouse.verticalFloors,
      ceilingHatches: range.killhouse.ceilingHatches,
      barricades: range.killhouse.barricades,
      glassPanes: range.killhouse.glassPanes,
      clutterProps: range.killhouse.clutterProps,
      shootableLights: range.killhouse.shootableLights,
      ragdolls: range.ragdolls,
      blastTargets: range.blastTargets,
    },
    {
      onExplosionAudio: (intensity, origin) => {
        audio.playExplosion(intensity);
        portalAudio.emitTacticalCue('breach', origin, 48);
      },
      onCameraShake: (trauma) => weapon.addTrauma(trauma),
      onClearDecals: (origin, radius) => weapon.clearBulletImpactsInSphere(origin, radius),
      onRadialBlast: (origin, radius) => {
        gadgets?.destroyGadgetsInRadius(origin, radius);
        intel?.destroyDroneIfInRadius(origin, radius);
        for (const cctv of range.killhouse.cctvProps) {
          if (cctv.isIntact() && Vector3.Distance(origin, cctv.root.position) <= radius) {
            if (cctv.destroy(origin)) {
              intel?.markCameraDestroyed(cctv.id);
            }
          }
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
      verticalFloors: range.killhouse.verticalFloors,
      ceilingHatches: range.killhouse.ceilingHatches,
      barricades: range.killhouse.barricades,
      glassPanes: range.killhouse.glassPanes,
      clutterProps: range.killhouse.clutterProps,
      shootableLights: range.killhouse.shootableLights,
      ragdolls: range.ragdolls,
      blastTargets: range.blastTargets,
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
      onPlayerDamage: (amount, _pos, label) => {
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
        weapon.addTrauma(0.45);
        syncInputLock();
      },
      onCameraShake: (trauma) => weapon.addTrauma(trauma),
      onVisualChanged: () => {
        lightingRig.enforceClusteredMaterialCompatibility();
        fg?.refreshObjectLists();
      },
      getEnemyTargets: () => {
        const myTeam = OPERATORS[operatorSelection.operatorId].team;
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

  lightingRig.enforceClusteredMaterialCompatibility();

  // Dual-pass Babylon.js 9 FrameGraph: Sun PCF Shadows -> World -> Depth-Cleared Viewmodel (+ AEGIS Shield)
  fg = await createTacticalFrameGraph({
    scene,
    worldCamera: fps.camera,
    viewmodelCamera: fps.viewmodelCamera,
    shadowLight: lightingRig.sunLight,
    getShadowCasters: () => lightingRig.shadowCasters,
    getWorldMeshes: () => scene.meshes.filter((m) => m.metadata?.isViewmodel !== true),
    getViewmodelMeshes: () =>
      gadgets.isShieldExtended()
        ? gadgets.getViewmodelMeshes()
        : [...viewmodel.getMeshes(), ...gadgets.getViewmodelMeshes()],
    clearColor: skyColor,
  });

  const isModalMatchPhase = (): boolean => {
    const p = roundManager?.getPhase();
    return p === 'operator_select' || p === 'side_swap' || p === 'match_victory';
  };

  const syncInputLock = (): void => {
    const modalBlocked = Boolean(hud?.isAnyModalOpen()) || isModalMatchPhase();
    const deadInMatch =
      roundManager !== undefined &&
      roundManager.getMode() !== 'sandbox' &&
      !roundManager.isLocalPlayerAlive();
    const fpsActive = intel.getMode() === 'fps' && !modalBlocked && !deadInMatch;
    fps.setInputEnabled(fpsActive);
    weapon.setInputEnabled(fpsActive);
    if (modalBlocked && document.pointerLockElement) {
      document.exitPointerLock();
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
    if (nextMode === 'fps') {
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

  const switchWeaponSlot = (targetSlot: 'primary' | 'secondary'): void => {
    // Re-pressing the already-active slot is a strict no-op (prevents reload-cancel / ammo-refill / recoil-reset exploits!)
    if (operatorSelection.activeSlot === targetSlot) return;
    const currentAmmo = weapon.getAmmoState();
    slotAmmo[operatorSelection.activeSlot] = currentAmmo;
    const sharedSidearm =
      operatorSelection.primaryLoadout.weaponId === operatorSelection.secondaryLoadout.weaponId;
    if (sharedSidearm) {
      // AEGIS shares a single P226 MK25 between [1] Shield and [2] Stowed Sidearm (no doubled ammo pool!)
      slotAmmo[targetSlot] = currentAmmo;
    }
    operatorSelection.activeSlot = targetSlot;
    gadgets.setShieldStowed(targetSlot === 'secondary');
    weapon.setFireBlocked(targetSlot === 'primary' && gadgets.isShieldExtended());
    const nextLoadout =
      targetSlot === 'primary' ? operatorSelection.primaryLoadout : operatorSelection.secondaryLoadout;
    const saved = slotAmmo[targetSlot];
    const preserved =
      saved && saved.weaponId === nextLoadout.weaponId
        ? { ammoInMag: saved.ammoInMag, reserveAmmo: saved.reserveAmmo }
        : undefined;
    weapon.equipLoadout(nextLoadout, preserved, true);
    hud?.syncLoadout(nextLoadout);
    fg.refreshObjectLists();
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
    weapon.equipLoadout(nextSel.primaryLoadout);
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
    const left = gadgets.getHudSnapshot().reinforcementsRemaining;
    gadgets.showToast(
      target.kind === 'wall'
        ? `WALL REINFORCED (${left} LEFT)`
        : `HATCH REINFORCED (${left} LEFT)`,
    );
    range.killhouse.syncAcousticPortals(range.acousticGraph);
    lightingRig.enforceClusteredMaterialCompatibility();
    fg.refreshObjectLists();
    return { ok: true, kind: target.kind, id: target.id };
  };

  // Killcam viewmodel weapon sync helper (ensures Killcam ALWAYS renders the recorded killer weapon & optic)
  let killcamActiveViewmodelWeaponId: WeaponId | null = null;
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
    if (killcamActiveViewmodelWeaponId === weaponId) return;
    killcamActiveViewmodelWeaponId = weaponId;
    viewmodel.rebuildWeapon(resolveKillcamLoadout(weaponId));
    fg.refreshObjectLists();
  };
  const restoreLiveViewmodelWeapon = (): void => {
    if (killcamActiveViewmodelWeaponId === null) return;
    killcamActiveViewmodelWeaponId = null;
    viewmodel.rebuildWeapon(weapon.getLoadout());
    fg.refreshObjectLists();
  };

  // Milestone 4 — Complete Siege Match Loop State Machine
  roundManager = new TacticalRoundManager({
    onPhaseChanged: (phase, _roundNum, localTeam) => {
      const inMatch = phase !== 'sandbox';
      explosives.setMatchMode(inMatch);
      explosives.setThermiteBurnDuration(inMatch ? 3.2 : 0.85);
      range.setRangeDebugOverlaysVisible(!inMatch);
      range.setAutoRespawnEnabled(!inMatch);

      if (phase === 'prep_phase') {
        range.setKillcamVictimVisual(null, false);
        range.killhouse.setPlantedDefuserVisual(null);
        intel.setDefuserPlantedPing('A', null);
        explosives.clearStatusBanner();
        if (localTeam === 'attacker') {
          const atkSpawn = range.attackerSpawns[0];
          if (atkSpawn) fps.teleportFoot(atkSpawn.position, atkSpawn.yawRad, 0);
          const dSpawn = range.droneSpawns[0];
          if (dSpawn) intel.deployDroneAt(dSpawn.pos, dSpawn.yawRad);
          applyCameraFeedMode('drone');
        } else {
          const defSpawn = range.defenderSpawns[0];
          if (defSpawn) fps.teleportFoot(defSpawn.position, defSpawn.yawRad, 0);
          applyCameraFeedMode('fps');
        }
      } else if (phase === 'action_phase') {
        range.setKillcamVictimVisual(null, false);
        applyCameraFeedMode('fps');
        if (localTeam === 'attacker') {
          const atkSpawn = range.attackerSpawns[0];
          if (atkSpawn) fps.teleportFoot(atkSpawn.position, atkSpawn.yawRad, 0);
        }
      } else if (phase === 'post_plant') {
        explosives.clearStatusBanner();
        const snap = roundManager.getSnapshot();
        const dp = snap.defuser.plantedPosition;
        if (dp) {
          const v = new Vector3(dp[0], dp[1], dp[2]);
          range.killhouse.setPlantedDefuserVisual(v);
          intel.setDefuserPlantedPing(snap.defuser.plantedSite ?? 'A', v);
        }
      } else if (phase === 'round_end_killcam') {
        applyCameraFeedMode('killcam');
      } else if (
        phase === 'side_swap' ||
        phase === 'operator_select' ||
        phase === 'match_victory' ||
        phase === 'sandbox'
      ) {
        killcam.stopPlayback();
        fps.viewmodelCamera.fov = (56 * Math.PI) / 180;
        restoreLiveViewmodelWeapon();
        range.setKillcamVictimVisual(null, false);
        explosives.clearStatusBanner();
        range.killhouse.setPlantedDefuserVisual(null);
        intel.setDefuserPlantedPing('A', null);
        applyCameraFeedMode('fps');
        if (phase === 'operator_select' || phase === 'side_swap') {
          const targetOp = roundManager.getLocalOperatorId();
          if (operatorSelection.operatorId !== targetOp) {
            applyOperatorSelection(targetOp);
          }
        }
        syncInputLock();
      }
    },
    onRoundReset: () => {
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
      gadgets.setShieldStowed(false);
      weapon.equipLoadout(operatorSelection.primaryLoadout);
      weapon.resetForNewRound();
      weapon.setFireBlocked(gadgets.isShieldExtended());
      hud?.syncLoadout(operatorSelection.primaryLoadout);
      hud?.syncOperatorSelection(operatorSelection);
      killcam.resetRecording();
      range.setKillcamVictimVisual(null, false);
      range.killhouse.setPlantedDefuserVisual(null);
      intel.setDefuserPlantedPing('A', null);
      lightingRig.enforceClusteredMaterialCompatibility();
      fg.refreshObjectLists();
    },
    onStartKillcam: (meta) => {
      killcam.startPlayback(meta, 3.2);
      const kcSnap = killcam.getSnapshot();
      syncKillcamViewmodelWeapon(kcSnap.currentWeaponId);
      if (meta.victimTargetId) {
        range.setKillcamVictimVisual(meta.victimTargetId, true);
      }
    },
    onDefuserPlantAudio: (pos) => {
      portalAudio.emitTacticalCue('defuser_plant', pos, 28);
    },
    onDefuserTickAudio: (pos) => {
      portalAudio.emitTacticalCue('defuser_tick', pos, 32);
    },
  });
  roundManager.setBombSites(range.killhouse.bombSites);

  // Wire spatial audio & combat hooks cleanly
  let shotFiredSinceLastKillcamSample = false;
  fps.onFootstep = (vol, footPos) => {
    const effVol = gadgets.isSilentStepActive() ? vol * 0.15 : vol;
    audio.playFootstep(effVol);
    const room = range.acousticGraph.findRoomAt([footPos.x, footPos.y, footPos.z]);
    portalAudio.emitFootstep(footPos, room?.surface ?? 'concrete', effVol);
  };
  weapon.onGunshotFired = (muzzlePos, spec, suppressed) => {
    shotFiredSinceLastKillcamSample = true;
    portalAudio.emitSpatialGunshot(muzzlePos, spec, suppressed);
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

  prewarmRagdollResources(scene);
  await scene.whenReadyAsync(true);

  // Pre-warm Havok physics, Babylon single & multi raycast caches, and simulation JIT paths on boot!
  const warmupRay = fps.getAimRay();
  const warmRayObj = new Ray(warmupRay.origin, warmupRay.direction, 80);
  const pickPred = (m: { isEnabled: () => boolean; isPickable: boolean; metadata?: { isViewmodel?: boolean } }) =>
    m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true;
  scene.pickWithRay(warmRayObj, pickPred);
  scene.multiPickWithRay(warmRayObj, pickPred);
  for (let i = 0; i < 8; i++) {
    fps.fixedUpdate(1 / 60);
    weapon.update(1 / 60);
    casings.update(1 / 60);
    range.update(1 / 60);
    explosives.update(1 / 60, fps.getState().eyePosition);
  }

  const telemetry = new PerformanceTelemetry(
    scene,
    engineCtx,
    fg.active,
    lightingRig.interiorLights.size,
  );

  hud = new RangeHud(hudRoot, uiRoot, initialLoadout, settings, {
    onRequestLock: () => {
      audio.unlock();
      portalAudio.unlock();
      fps.requestPointerLock();
    },
    onSelectLoadout: (nextLoadout) => {
      if (operatorSelection.activeSlot === 'primary') {
        operatorSelection.primaryLoadout = { ...nextLoadout };
      } else {
        operatorSelection.secondaryLoadout = { ...nextLoadout };
      }
      weapon.equipLoadout(nextLoadout);
      lightingRig.enforceClusteredMaterialCompatibility();
      fg.refreshObjectLists();
    },
    onChangeSettings: (nextSettings) => {
      settings = nextSettings;
      savePlayerSettings(settings);
      fps.setSettings(settings);
      weapon.setPreferences(settings.toggleAds, settings.screenShakeStrength);
      audio.setVolumes(settings.masterVolume, settings.sfxVolume);
      portalAudio.setVolumes(settings.masterVolume, settings.sfxVolume);
      engineCtx.scaleSettings.renderScale = settings.renderScale;
      engineCtx.scaleSettings.dynamicResolution = settings.dynamicResolution;
      engineCtx.applyHardwareScaling();
    },
    onChangeDummyArmor: (hp) => {
      range.setDummyArmorHp(hp);
    },
    onDrawerToggle: () => {
      syncInputLock();
    },
    onSelectOperator: (opId, primaryId, secGadgetId) => {
      applyOperatorSelection(opId, primaryId, secGadgetId, false);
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
      if (operatorSelection.activeSlot === 'primary') {
        weapon.equipLoadout(operatorSelection.primaryLoadout);
        hud.syncLoadout(operatorSelection.primaryLoadout);
        fg.refreshObjectLists();
      }
      hud.syncOperatorSelection(operatorSelection);
    },
    onConfirmOperatorReady: () => {
      roundManager.confirmOperatorReady();
    },
    onStartBombMatch: () => {
      roundManager.startMatch('bomb_5v5', { localTeam: 'attacker' });
    },
    onReturnToSandbox: () => {
      roundManager.returnToSandbox();
    },
    onSelectCameraId: (camId) => {
      intel.selectCameraById(camId);
    },
    onSelectMap: (mapId, sitePairIndex = 0) => {
      if (mapId === range.mapId && sitePairIndex !== range.activeSitePairIndex) {
        const sites = range.setActiveSitePair(sitePairIndex);
        intel.setBombSites(sites);
        roundManager.setBombSites(sites);
        hud.syncMapSelection(mapId, sitePairIndex);
        return;
      }
      void loadMap(mapId, sitePairIndex);
    },
  });
  hud.syncOperatorSelection(operatorSelection);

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
    hud.flashHit(report);
    if (report.killed) {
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

  const buildNavMeshForActiveMap = async (): Promise<boolean> => {
    navMesh.dispose();
    navMesh = new TacticalNavMeshManager();
    return navMesh.buildFromMeshes(range.navSourceMeshes, {
      softWalls: range.killhouse.softWalls,
      barricades: range.killhouse.barricades,
      hatches: range.killhouse.ceilingHatches,
      cs: 0.28,
      ch: 0.16,
      tileSize: 32,
      maxObstacles: 64,
    });
  };

  const loadMap = async (
    mapId: MapId,
    sitePairIndex = 0,
  ): Promise<{
    mapId: MapId;
    mapName: string;
    navMeshReady: boolean;
    calloutCount: number;
    cctvCount: number;
  }> => {
    killcam.stopPlayback();
    killcam.resetRecording();
    restoreLiveViewmodelWeapon();
    applyCameraFeedMode('fps');

    empLightTimers.clear();
    weapon.clearAllBulletImpacts();
    gadgets.clearAllDeployed();
    explosives.resetForNewRound();

    range.dispose();
    range = buildMapById(scene, mapId, assets, sitePairIndex);

    scene.clearColor = range.skyColor.clone();
    lightingRig.rebuildForMap(range.lightSpecs, {
      sunDirection: range.sunDirection,
      sunColor: range.sunColor,
      sunIntensity: range.sunIntensity,
      hemiIntensity: range.hemiIntensity,
      shadowCasters: range.shadowCasters,
    });
    range.bindShootableLights(lightingRig);
    telemetry.setClusteredLightsCount(lightingRig.interiorLights.size);

    portalAudio.setGraph(range.acousticGraph);
    const nextDestructionWorld = {
      softWalls: range.killhouse.softWalls,
      verticalFloors: range.killhouse.verticalFloors,
      ceilingHatches: range.killhouse.ceilingHatches,
      barricades: range.killhouse.barricades,
      glassPanes: range.killhouse.glassPanes,
      clutterProps: range.killhouse.clutterProps,
      shootableLights: range.killhouse.shootableLights,
      ragdolls: range.ragdolls,
      blastTargets: range.blastTargets,
    };
    explosives.setWorldRefs(range.killhouse.debris, nextDestructionWorld);
    gadgets.setWorldRefs(range.killhouse.debris, nextDestructionWorld);
    weapon.setTargetHitHandler(range.hitHandler);
    bindBlastHandler();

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

    const navMeshReady = await buildNavMeshForActiveMap();
    await scene.whenReadyAsync(true);
    telemetry.resetSimStats();

    return {
      mapId: range.mapId,
      mapName: range.mapName,
      navMeshReady,
      calloutCount: range.acousticGraph.getAllRooms().length,
      cctvCount: range.mapCameras.length,
    };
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

  // Bake Firing Range initial NavMesh cleanly at boot (non-blocking fast TileCache)
  await buildNavMeshForActiveMap();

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

    // Drone / CCTV mode controls
    if (mode === 'drone' || mode === 'cctv') {
      const deadSpectator = inMatch && !roundManager.isLocalPlayerAlive();
      if (!deadSpectator) {
        intel.setDroneKey(e.code, true);
      }
      if (e.repeat) return;
      if (e.code === 'Space' && mode === 'drone' && !deadSpectator) {
        intel.triggerDroneJump();
      } else if (e.code === 'KeyX') {
        intel.performIntelScan();
      } else if (e.code === 'ArrowRight' && mode === 'cctv') {
        intel.cycleCamera(1);
      } else if (e.code === 'ArrowLeft' && mode === 'cctv') {
        intel.cycleCamera(-1);
      } else if (
        e.code === 'Escape' ||
        (e.code === 'Digit7' && mode === 'drone') ||
        (e.code === 'Digit8' && mode === 'cctv')
      ) {
        // Attackers stay locked on Recon Drone during Prep Phase until Action Phase begins!
        if (!(mode === 'drone' && roundManager.getPhase() === 'prep_phase' && curTeam === 'attacker')) {
          applyCameraFeedMode('fps');
        }
      }
      return;
    }

    if (mode === 'killcam') return;
    if (inMatch && !roundManager.isLocalPlayerAlive()) {
      // Eliminated operator in 1-life Bomb round can view team cams/drones only, never shoot/move/plant!
      if (!e.repeat && e.code === 'Digit7' && curTeam === 'attacker') applyCameraFeedMode('drone');
      if (!e.repeat && e.code === 'Digit8' && curTeam === 'defender') applyCameraFeedMode('cctv');
      return;
    }

    if (e.code === 'KeyF') {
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

    if (e.code === 'Digit1') {
      switchWeaponSlot('primary');
    } else if (e.code === 'Digit2') {
      switchWeaponSlot('secondary');
    } else if (e.code === 'Digit3') {
      tagExplosiveWeapon(OPERATORS[operatorSelection.operatorId].signatureGadget.id);
      gadgets.activateSignatureGadget(aim.origin, aim.direction, footPos);
      weapon.setFireBlocked(gadgets.isShieldExtended());
    } else if (e.code === 'KeyG') {
      // Unified across Sandbox & Match: [G] deploys operator secondary gadget (with hold-to-cook for Frag Grenades!)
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
    } else if (e.code === 'Digit7') {
      if (!inMatch || curTeam === 'attacker') applyCameraFeedMode('drone');
    } else if (e.code === 'Digit8') {
      if (!inMatch || curTeam === 'defender') applyCameraFeedMode('cctv');
    } else if (e.code === 'KeyB') {
      intel.placeYellowPing(aim.origin, aim.direction);
    }
  });

  window.addEventListener('keyup', (e) => {
    intel.setDroneKey(e.code, false);
    if (e.code === 'KeyF') {
      holdingInteractKey = false;
    } else if (e.code === 'KeyG' && cookingSecondaryFrag) {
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
    if (document.pointerLockElement === canvas && (intel.getMode() === 'drone' || intel.getMode() === 'cctv')) {
      intel.applyIntelLookDelta(e.movementX, e.movementY);
    }
  });

  canvas.addEventListener('click', () => {
    if (!hud.isAnyModalOpen()) {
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

    const bodyTtk110HpNear = WEAPON_IDS.map((wid) => {
      const res = computeWeaponTtk(WEAPONS[wid], 110, 5, 'torso');
      return {
        weaponId: wid,
        shots: res.shots,
        ttkSeconds: res.ttkSeconds,
        withinBand: res.ttkSeconds <= 0.32,
      };
    });

    const headshotOneShotAudit = WEAPON_IDS.filter(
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
    softWalls: range.killhouse.softWalls.map((w) => ({
      id: w.id,
      reinforced: w.isWallReinforced(),
      intactDrywallRatio: w.getIntactDrywallRatio(),
      intactStuds: w.getIntactStudCount(),
      openness: w.getOpenness(),
      walkableBreach: w.hasWalkableBreach(),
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
    })),
    ragdolls: range.ragdolls.map((r) => {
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

  window.__SUPERSTRIKE__ = {
    milestone: 'M5',
    ready: true,
    havokActive: scene.getPhysicsEngine() !== null,
    getTelemetry: () => telemetry.getSnapshot(),
    getAssetPipelineReport,
    setOperatorAnimState: (dummyId: string, state: OperatorAnimState) => {
      const rig = range.operatorRigs.find((r) => r.id === dummyId);
      if (!rig) return false;
      rig.playState(state, true);
      return true;
    },
    setSuppressEngageHint: (suppress: boolean) => hud.setSuppressEngageHint(suppress),
    getPlayerState: () => fps.getState(),
    getWeaponState: () => weapon.getHudSnapshot(),
    getExplosivesState: () => explosives.getHudState(),
    getDestructionState,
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
      weapon.equipLoadout(l);
      hud.syncLoadout(l);
      lightingRig.enforceClusteredMaterialCompatibility();
      fg.refreshObjectLists();
    },
    setStance: (s) => fps.setStance(s),
    setLean: (d) => fps.setLean(d),
    setAds: (a) => weapon.setSyntheticAds(a),
    setTrigger: (d) => weapon.setSyntheticTrigger(d),
    startReload: () => weapon.startReload(),
    performMelee: (force = false) => weapon.performMelee(force),
    throwFrag: (fuse = 1.4, speed = 13.0) => {
      tagExplosiveWeapon('frag');
      const aim = fps.getAimRay();
      return explosives.throwFrag(aim.origin, aim.direction, fuse, speed);
    },
    throwImpact: (speed = 20.0) => {
      tagExplosiveWeapon('impact');
      const aim = fps.getAimRay();
      return explosives.throwImpactGrenade(aim.origin, aim.direction, speed);
    },
    useBreachCharge: () => {
      tagExplosiveWeapon('breach');
      const aim = fps.getAimRay();
      return explosives.deployOrDetonateCharge('breach', aim.origin, aim.direction);
    },
    useThermite: () => {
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
    tryVaultOrRappel: () => fps.tryVaultOrRappel(),
    toggleRappelInvert: () => fps.toggleRappelInvert(),
    teleportFoot: (x, y, z, yaw, pitch) => fps.teleportFoot(new Vector3(x, y, z), yaw, pitch),
    aimAtWorldPoint: (x, y, z) => {
      const eye = fps.getState().eyePosition;
      const dx = x - eye.x;
      const dy = y - eye.y;
      const dz = z - eye.z;
      const horiz = Math.hypot(dx, dz);
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.max(1e-5, horiz));
      fps.setLookAngles(yaw, pitch);
    },
    applyRawLookDelta: (dx, dy) => fps.applyRawLookDelta(dx, dy),
    setDrawerOpen: (open) => hud.setDrawerOpen(open),
    setRenderScale: (scale) => {
      settings.renderScale = scale;
      engineCtx.scaleSettings.renderScale = scale;
      engineCtx.applyHardwareScaling();
    },
    setDynamicResolution: (enabled) => {
      settings.dynamicResolution = enabled;
      engineCtx.scaleSettings.dynamicResolution = enabled;
      engineCtx.applyHardwareScaling();
    },
    checkRetinaDprClamp: (simulatedDpr) => {
      const clamped = Math.min(simulatedDpr, engineCtx.scaleSettings.maxEffectiveDpr);
      return Number(Math.max(0.5, Math.min(1.75, clamped * engineCtx.scaleSettings.renderScale)).toFixed(2));
    },
    setSyntheticKey: (code, pressed) => {
      fps.setSyntheticKey(code, pressed);
      intel.setDroneKey(code, pressed);
    },

    // Milestone 4 APIs
    getOperatorRosterIds: () => ALL_OPERATOR_IDS,
    selectOperator: (opId, primaryId, secGadgetId) =>
      applyOperatorSelection(opId, primaryId, secGadgetId, true),
    setOperatorSelectOpen: (open) => hud.setOperatorSelectOpen(open),
    equipWeaponSlot: (slot) => {
      switchWeaponSlot(slot);
    },
    startMatch: (mode, options) => {
      roundManager.startMatch(mode, options);
      return roundManager.getSnapshot(fps.getState().footPosition);
    },
    confirmOperatorReady: () => {
      hud.setOperatorSelectOpen(false);
      return roundManager.confirmOperatorReady();
    },
    skipMatchPhase: () => roundManager.skipCurrentPhaseTimer(),
    useSignatureGadget: () => {
      tagExplosiveWeapon(OPERATORS[operatorSelection.operatorId].signatureGadget.id);
      const aim = fps.getAimRay();
      const res = gadgets.activateSignatureGadget(aim.origin, aim.direction, fps.getState().footPosition);
      weapon.setFireBlocked(gadgets.isShieldExtended());
      return res;
    },
    useSecondaryGadget: () => {
      tagExplosiveWeapon(gadgets.getSecondaryGadgetId());
      const aim = fps.getAimRay();
      return gadgets.activateSecondaryGadget(aim.origin, aim.direction, fps.getState().footPosition);
    },
    toggleAegisShield: () => {
      const ok = gadgets.toggleAegisShieldExtend();
      weapon.setFireBlocked(gadgets.isShieldExtended());
      return ok;
    },
    tryReinforceNearby: () => tryReinforceNearby(),
    clearDeployedGadgets: () => gadgets.clearAllDeployed(),
    setCameraFeedMode: (mode) => applyCameraFeedMode(mode),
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
    recordEliminationNow: (params) =>
      roundManager.recordElimination({
        killerCallsign: params.killerCallsign,
        killerTeam: params.killerTeam,
        victimCallsign: params.victimCallsign,
        victimTeam: params.victimTeam,
        assistCallsign: params.assistCallsign,
        weaponName: params.weaponName,
        headshot: Boolean(params.headshot),
        wallbang: Boolean(params.wallbang),
        distanceM: params.distanceM ?? 14.0,
      }),
    getMatchState: () => roundManager.getSnapshot(fps.getState().footPosition),
    getGadgetState: () => gadgets.getHudSnapshot(),
    getDeployedGadgets: () => gadgets.getDeployedSummary(),
    getIntelState: () => intel.getHudSnapshot(),
    getKillcamState: () => killcam.getSnapshot(),
    getViewmodelFovRad: () => Number(fps.viewmodelCamera.fov.toFixed(4)),
    getIntelCameraFovRad: () => Number(intel.intelCamera.fov.toFixed(4)),
    getShieldTransformDebug: () => gadgets.getShieldTransformDebug(),
    getPortalAudioState: () => portalAudio.getTelemetry(),
    testPortalPropagation: (src, dst, maxRangeM = 36) =>
      range.acousticGraph.solvePropagation(src, dst, maxRangeM),

    // Milestone 5 APIs
    loadMap: (mapId, sitePairIndex = 0) => loadMap(mapId, sitePairIndex),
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
  };

  // Pre-allocated scratch vectors for 60Hz hot loop (zero GC!)
  const scratchAimOrigin = new Vector3();
  const scratchAimDir = new Vector3();

  // Fixed-timestep simulation accumulator (60 Hz) + CPU simulation timer
  const FIXED_DT = 1 / 60;
  let accumulator = 0;
  let hudTelemetryAccum = 0;

  engine.runRenderLoop(() => {
    const frameMs = telemetry.tick();
    const dtSec = Math.min(0.066, frameMs * 0.001);
    accumulator += dtSec;

    const simStart = performance.now();
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < 4) {
      const playingKillcam = killcam.isPlaying() || intel.getMode() === 'killcam';
      fps.setExternalSpeedMultiplier(gadgets.getMovementSpeedMultiplier());
      if (!playingKillcam) {
        fps.fixedUpdate(FIXED_DT);
        weapon.update(FIXED_DT);
      }
      casings.update(FIXED_DT);
      const stepCamPos = intel.getMode() === 'fps' ? fps.camera.position : intel.intelCamera.position;
      range.update(FIXED_DT, stepCamPos);
      navMesh.syncDestructibles();

      const fpsSt = fps.getState();
      fps.getAimRayToRef(scratchAimOrigin, scratchAimDir);
      const wSnapStep = weapon.getHudSnapshot();

      explosives.update(FIXED_DT, fpsSt.eyePosition);
      gadgets.update(FIXED_DT, fpsSt.footPosition, fpsSt.eyePosition, scratchAimDir, fps.camera, wSnapStep.adsAlpha);
      intel.update(FIXED_DT, fps.camera);
      roundManager.update(FIXED_DT, fpsSt.footPosition, holdingInteractKey);

      // Update EMP-disabled room light restore timers
      for (const [lightId, rem] of empLightTimers.entries()) {
        const nextRem = rem - FIXED_DT;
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
        killcam.updatePlayback(FIXED_DT, intel.intelCamera);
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
          dt: FIXED_DT,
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
          FIXED_DT,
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

      accumulator -= FIXED_DT;
      steps += 1;
      // Spiral-of-death guard: if a heavy destruction event step already consumed budget, defer catch-up steps to next frame
      if (accumulator >= FIXED_DT && performance.now() - simStart >= 6.5) {
        accumulator = Math.min(accumulator, FIXED_DT * 2);
        break;
      }
    }
    telemetry.recordCpuSimMs(performance.now() - simStart);

    // Sync spatial audio listener once per rendered frame to active world camera
    const activeCam = intel.getMode() === 'fps' ? fps.camera : intel.intelCamera;
    portalAudio.updateListener(activeCam.position, activeCam.getForwardRay().direction);

    scene.render();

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
    const reinforcePrompt = reinfTarget
      ? reinfTarget.kind === 'wall'
        ? '[F] REINFORCE WALL'
        : '[F] REINFORCE HATCH'
      : null;

    hud.update(
      dtSec,
      curFpsState,
      weapon.getHudSnapshot(),
      snap,
      explosives.getHudState(),
      {
        match: roundManager.getSnapshot(curFpsState.footPosition),
        gadgets: gadgets.getHudSnapshot(),
        intel: intel.getHudSnapshot(),
        killcam: killcam.getSnapshot(),
        calloutName: curRoom?.calloutName ?? range.mapName,
        calloutFloor: curRoom?.floor ?? '1F',
        operatorSelection,
        reinforcePrompt,
        mapName: range.mapName,
      },
    );
  });
}

void bootstrapSuperstrike();
