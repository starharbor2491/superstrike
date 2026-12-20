import { Scene } from '@babylonjs/core/scene';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Ray } from '@babylonjs/core/Culling/ray';

import { createGameEngine } from './engine/renderer';
import { initHavokPhysics } from './engine/physics';
import { createTacticalFrameGraph } from './engine/frameGraph';
import { createTacticalLightingRig } from './engine/lighting';
import { PerformanceTelemetry, type TelemetrySnapshot } from './engine/telemetry';
import {
  loadPlayerSettings,
  savePlayerSettings,
  type PlayerSettings,
} from './player/inputSettings';
import { FpsController, type FpsControllerState, type Stance } from './player/fpsController';
import { FirstPersonViewmodel } from './weapons/viewmodel';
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

export interface SuperstrikeDebugHandle {
  milestone: string;
  ready: boolean;
  havokActive: boolean;
  getTelemetry: () => TelemetrySnapshot;
  getPlayerState: () => FpsControllerState;
  getWeaponState: () => WeaponHudSnapshot;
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

async function bootstrapM1FiringRange(): Promise<void> {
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

  const audio = new TacticalAudio();
  audio.setVolumes(settings.masterVolume, settings.sfxVolume);

  // Build M1 Tactical CQB Firing Range
  const range = buildFiringRange(scene);

  // Havok PhysicsCharacterController FPS rig + depth-cleared viewmodel camera
  const fps = new FpsController(scene, canvas, range.spawnFootPos, settings);
  fps.setVaultZones(range.vaultZones);
  fps.setRappelZones(range.rappelZones);
  fps.onFootstep = (vol) => audio.playFootstep(vol);

  const initialLoadout: WeaponLoadout = {
    weaponId: 'm4_cqb',
    ...WEAPONS.m4_cqb.defaultAttachments,
  };

  const viewmodel = new FirstPersonViewmodel(scene, fps.viewmodelCamera, initialLoadout);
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
  lightingRig.enforceClusteredMaterialCompatibility();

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

  await scene.whenReadyAsync(true);

  // Pre-warm Havok physics, Babylon raycast caches, and simulation JIT paths during map load (zero mid-session stutter!)
  const warmupRay = fps.getAimRay();
  scene.pickWithRay(
    new Ray(warmupRay.origin, warmupRay.direction, 80),
    (m) => m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true,
  );
  for (let i = 0; i < 8; i++) {
    fps.fixedUpdate(1 / 60);
    weapon.update(1 / 60);
    casings.update(1 / 60);
    range.update(1 / 60);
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

  window.__SUPERSTRIKE__ = {
    milestone: 'M1',
    ready: true,
    havokActive: scene.getPhysicsEngine() !== null,
    getTelemetry: () => telemetry.getSnapshot(),
    getPlayerState: () => fps.getState(),
    getWeaponState: () => weapon.getHudSnapshot(),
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
    const dtSec = Math.min(0.05, frameMs * 0.001);
    accumulator += dtSec;

    const simStart = performance.now();
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < 4) {
      fps.fixedUpdate(FIXED_DT);
      weapon.update(FIXED_DT);
      casings.update(FIXED_DT);
      range.update(FIXED_DT);
      accumulator -= FIXED_DT;
      steps += 1;
    }
    telemetry.recordCpuSimMs(performance.now() - simStart);

    scene.render();

    hudTelemetryAccum += frameMs;
    const snap = hudTelemetryAccum >= 220 ? telemetry.getSnapshot() : undefined;
    if (snap) hudTelemetryAccum = 0;
    hud.update(dtSec, fps.getState(), weapon.getHudSnapshot(), snap);
  });
}

void bootstrapM1FiringRange();
