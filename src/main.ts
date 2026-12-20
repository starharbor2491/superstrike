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
import { WEAPONS, WEAPON_IDS, type WeaponLoadout } from './weapons/weaponData';
import { computeBallisticDamage, computeWeaponTtk, stepFireClock } from './weapons/ballisticsMath';
import { TacticalAudio } from './audio/weaponAudio';
import { buildFiringRange } from './maps/firingRange';
import { RangeHud } from './ui/rangeHud';
import { ExplosivesSystem, type ExplosivesHudState } from './destruction/explosives';
import { prewarmRagdollResources } from './destruction/ragdoll';
import {
  TacticalOperatorRig,
  type OperatorAnimState,
  type OperatorRigTelemetry,
} from './operators/operatorRig';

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

  // Build M1/M2/M3 Tactical CQB Firing Range + 2-Story Killhouse Destruction Wing with edited GLB props & rigged operators
  const range = buildFiringRange(scene, assets);

  // Havok PhysicsCharacterController FPS rig + depth-cleared viewmodel camera
  const fps = new FpsController(scene, canvas, range.spawnFootPos, settings);
  fps.setVaultZones(range.getActiveVaultZones());
  fps.setRappelZones(range.rappelZones);
  fps.onFootstep = (vol) => audio.playFootstep(vol);

  range.killhouse.onVaultZonesChanged = () => {
    fps.setVaultZones(range.getActiveVaultZones());
  };

  const initialLoadout: WeaponLoadout = {
    weaponId: 'm4_cqb',
    ...WEAPONS.m4_cqb.defaultAttachments,
  };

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

  // Tactical Explosives & Breaching Manager (Frag, Impact, Soft Breach, Hard Breacher Thermite)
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
      onExplosionAudio: (intensity) => audio.playExplosion(intensity),
      onCameraShake: (trauma) => weapon.addTrauma(trauma),
      onClearDecals: (origin, radius) => weapon.clearBulletImpactsInSphere(origin, radius),
    },
  );

  // Dual-pass Babylon.js 9 FrameGraph: Sun PCF Shadows -> World -> Depth-Cleared Viewmodel
  const fg = await createTacticalFrameGraph({
    scene,
    worldCamera: fps.camera,
    viewmodelCamera: fps.viewmodelCamera,
    shadowLight: lightingRig.sunLight,
    getShadowCasters: () => lightingRig.shadowCasters,
    getWorldMeshes: () => scene.meshes.filter((m) => m.metadata?.isViewmodel !== true),
    getViewmodelMeshes: () => viewmodel.getMeshes(),
    clearColor: skyColor,
  });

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

  const hud = new RangeHud(hudRoot, uiRoot, initialLoadout, settings, {
    onRequestLock: () => {
      audio.unlock();
      fps.requestPointerLock();
    },
    onSelectLoadout: (nextLoadout) => {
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
      engineCtx.scaleSettings.renderScale = settings.renderScale;
      engineCtx.scaleSettings.dynamicResolution = settings.dynamicResolution;
      engineCtx.applyHardwareScaling();
    },
    onChangeDummyArmor: (hp) => {
      range.setDummyArmorHp(hp);
    },
    onDrawerToggle: (open) => {
      fps.setInputEnabled(!open);
    },
  });

  weapon.onHitReport = (report) => {
    hud.flashHit(report);
  };

  // M2 Tactical Explosives & Breaching Keyboard Bindings (G Frag, 4 Impact, 5 Breach, 6 Thermite)
  window.addEventListener('keydown', (e) => {
    if (e.repeat || hud.isDrawerOpen()) return;
    if (e.code === 'KeyG') {
      explosives.beginCookFrag();
    } else if (e.code === 'Digit4') {
      const aim = fps.getAimRay();
      explosives.throwImpactGrenade(aim.origin, aim.direction);
    } else if (e.code === 'Digit5') {
      const aim = fps.getAimRay();
      explosives.deployOrDetonateCharge('breach', aim.origin, aim.direction);
    } else if (e.code === 'Digit6') {
      const aim = fps.getAimRay();
      explosives.deployOrDetonateCharge('thermite', aim.origin, aim.direction);
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyG') {
      const aim = fps.getAimRay();
      explosives.releaseFrag(aim.origin, aim.direction);
    }
  });

  canvas.addEventListener('click', () => {
    if (!hud.isDrawerOpen()) {
      audio.unlock();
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
    milestone: 'M3',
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
      const aim = fps.getAimRay();
      return explosives.throwFrag(aim.origin, aim.direction, fuse, speed);
    },
    throwImpact: (speed = 20.0) => {
      const aim = fps.getAimRay();
      return explosives.throwImpactGrenade(aim.origin, aim.direction, speed);
    },
    useBreachCharge: () => {
      const aim = fps.getAimRay();
      return explosives.deployOrDetonateCharge('breach', aim.origin, aim.direction);
    },
    useThermite: () => {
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
    setSyntheticKey: (code, pressed) => fps.setSyntheticKey(code, pressed),
  };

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
      fps.fixedUpdate(FIXED_DT);
      weapon.update(FIXED_DT);
      casings.update(FIXED_DT);
      range.update(FIXED_DT);
      explosives.update(FIXED_DT, fps.getState().eyePosition);
      accumulator -= FIXED_DT;
      steps += 1;
      // Spiral-of-death guard: if a heavy destruction event step already consumed budget, defer catch-up steps to next frame
      if (accumulator >= FIXED_DT && performance.now() - simStart >= 6.5) {
        accumulator = Math.min(accumulator, FIXED_DT * 2);
        break;
      }
    }
    telemetry.recordCpuSimMs(performance.now() - simStart);

    scene.render();

    hudTelemetryAccum += frameMs;
    const snap = hudTelemetryAccum >= 220 ? telemetry.getSnapshot() : undefined;
    if (snap) hudTelemetryAccum = 0;
    hud.update(dtSec, fps.getState(), weapon.getHudSnapshot(), snap, explosives.getHudState());
  });
}

void bootstrapSuperstrike();
