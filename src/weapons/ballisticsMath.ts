import {
  BARRELS,
  GRIPS,
  OPTICS,
  type WeaponLoadout,
  type WeaponSpec,
} from './weaponData';

export type HitZone = 'head' | 'torso' | 'limb';

export interface RecoilState {
  offsetPitchDeg: number;
  offsetYawDeg: number;
  velocityPitchDeg: number;
  velocityYawDeg: number;
  shotIndex: number;
  timeSinceLastShot: number;
}

export interface FireClockState {
  nextShotTime: number;
}

export interface SpreadSample {
  yawRad: number;
  pitchRad: number;
}

/**
 * Converts a horizontal FOV (degrees, at 16:9 reference aspect or current viewport aspect)
 * to vertical FOV in radians used by Babylon.js cameras.
 */
export function horizontalFovDegToVerticalRad(hFovDeg: number, aspect: number): number {
  const hRad = (hFovDeg * Math.PI) / 180;
  return 2 * Math.atan(Math.tan(hRad / 2) / Math.max(0.5, aspect));
}

/**
 * Computes ADS vertical FOV from hip vertical FOV and optic magnification.
 */
export function computeAdsVerticalFovRad(hipVFovRad: number, opticMagnification: number): number {
  const mag = Math.max(1.0, opticMagnification);
  return 2 * Math.atan(Math.tan(hipVFovRad / 2) / mag);
}

/**
 * Monitor-distance tangent ratio sensitivity scaling so crosshair travel on screen
 * matches between hipfire and any optic zoom level.
 */
export function computeAdsSensitivityRatio(hipVFovRad: number, adsVFovRad: number): number {
  return Math.tan(adsVFovRad / 2) / Math.tan(hipVFovRad / 2);
}

/**
 * Computes single-projectile (or single-pellet) damage at a given distance, hit zone,
 * and barrel attachment, applying linear falloff between falloffStart and falloffEnd.
 */
export function computeBallisticDamage(
  weapon: WeaponSpec,
  distanceMeters: number,
  zone: HitZone,
  loadout?: Pick<WeaponLoadout, 'barrel'>,
  penetrationAttenuation = 1.0,
): number {
  const barrel = loadout ? BARRELS[loadout.barrel] : BARRELS.standard;
  const near = weapon.damageNear * barrel.damageMult;
  const far = weapon.damageFar * barrel.damageMult;

  let baseDamage: number;
  if (distanceMeters <= weapon.falloffStart) {
    baseDamage = near;
  } else if (distanceMeters >= weapon.falloffEnd) {
    baseDamage = far;
  } else {
    const t = (distanceMeters - weapon.falloffStart) / (weapon.falloffEnd - weapon.falloffStart);
    baseDamage = near + (far - near) * t;
  }

  let zoneMult = 1.0;
  if (zone === 'head') {
    zoneMult = weapon.headshotMult;
  } else if (zone === 'limb') {
    zoneMult = weapon.limbMult;
  }

  return Math.max(1, Math.round(baseDamage * zoneMult * penetrationAttenuation));
}

/**
 * Computes shots-to-kill and time-to-kill (seconds) for a weapon against a given HP target.
 * First shot lands at t = 0, so TTK = (shots - 1) / (rpm / 60).
 */
export function computeWeaponTtk(
  weapon: WeaponSpec,
  targetHp: number,
  distanceMeters: number,
  zone: HitZone,
  loadout?: Pick<WeaponLoadout, 'barrel'>,
): { shots: number; ttkSeconds: number; damagePerTriggerPull: number } {
  const perProjectile = computeBallisticDamage(weapon, distanceMeters, zone, loadout);
  const damagePerTriggerPull = perProjectile * weapon.pellets;
  const shots = Math.ceil(targetHp / Math.max(1, damagePerTriggerPull));
  const ratePerSec = weapon.rpm / 60;
  return {
    shots,
    ttkSeconds: Number(((shots - 1) / ratePerSec).toFixed(4)),
    damagePerTriggerPull,
  };
}

/**
 * Frame-rate-independent scheduled fire clock. Returns how many shots should fire on
 * this frame (0..maxPerFrame) without losing remainder timing at 30, 60, or 144 FPS.
 */
export function stepFireClock(
  clock: FireClockState,
  nowSec: number,
  rpm: number,
  triggerActive: boolean,
  ammoInMag: number,
  maxShotsPerFrame = 3,
): number {
  const interval = 60 / rpm;
  if (!triggerActive || ammoInMag <= 0) {
    return 0;
  }
  if (clock.nextShotTime < nowSec - interval) {
    // Idle gap: do not bank historical shots
    clock.nextShotTime = nowSec;
  }
  let fired = 0;
  while (clock.nextShotTime <= nowSec + 1e-9 && ammoInMag - fired > 0 && fired < maxShotsPerFrame) {
    fired += 1;
    clock.nextShotTime += interval;
  }
  return fired;
}

/**
 * Uniform disc-sampled Cone-of-Fire offset (avoids square-distribution corners).
 */
export function sampleDiscSpread(maxSpreadRad: number, randA = Math.random(), randB = Math.random()): SpreadSample {
  if (maxSpreadRad <= 0) {
    return { yawRad: 0, pitchRad: 0 };
  }
  const r = Math.sqrt(Math.max(0, Math.min(1, randA))) * maxSpreadRad;
  const theta = randB * Math.PI * 2;
  return {
    yawRad: Math.cos(theta) * r,
    pitchRad: Math.sin(theta) * r,
  };
}

export function createRecoilState(): RecoilState {
  return {
    offsetPitchDeg: 0,
    offsetYawDeg: 0,
    velocityPitchDeg: 0,
    velocityYawDeg: 0,
    shotIndex: 0,
    timeSinceLastShot: 1.0,
  };
}

/**
 * Applies a single shot's FSRM + recoil diamond kick into the decaying recoil offset.
 */
export function applyRecoilKick(
  state: RecoilState,
  weapon: WeaponSpec,
  loadout: Pick<WeaponLoadout, 'barrel' | 'grip'>,
  randHoriz = Math.random() * 2 - 1,
): { kickPitchDeg: number; kickYawDeg: number } {
  const barrel = BARRELS[loadout.barrel];
  const grip = GRIPS[loadout.grip];

  const isFirst = state.shotIndex === 0;
  const fsrmFactor = isFirst ? 1 + (weapon.fsrm - 1) * barrel.fsrmMult : 1.0;

  const kickPitchDeg =
    weapon.verticalKickDeg * fsrmFactor * barrel.verticalMult * grip.verticalMult;

  const patternIdx = state.shotIndex % weapon.horizontalPatternDeg.length;
  const patternDrift = weapon.horizontalPatternDeg[patternIdx];
  const variance = randHoriz * weapon.horizontalDiamondDeg * barrel.horizontalMult;
  const kickYawDeg = patternDrift + variance;

  state.offsetPitchDeg = Math.min(26, state.offsetPitchDeg + kickPitchDeg);
  state.offsetYawDeg = Math.max(-14, Math.min(14, state.offsetYawDeg + kickYawDeg));
  state.velocityPitchDeg = kickPitchDeg * 14;
  state.velocityYawDeg = kickYawDeg * 10;
  state.shotIndex += 1;
  state.timeSinceLastShot = 0;

  return { kickPitchDeg, kickYawDeg };
}

/**
 * Decays recoil offset smoothly after firing stops without fighting manual counter-pull.
 * If the player pulls down by `playerPitchDeltaDeg < 0` during recoil, we cancel offset
 * rather than pushing the crosshair below their intended aim point.
 */
export function stepRecoilRecovery(
  state: RecoilState,
  dtSec: number,
  weapon: WeaponSpec,
  loadout: Pick<WeaponLoadout, 'barrel'>,
  playerPitchDeltaDeg = 0,
): void {
  state.timeSinceLastShot += dtSec;

  // Player pulling down absorbs upward recoil cleanly without snapping past target
  if (playerPitchDeltaDeg < 0 && state.offsetPitchDeg > 0) {
    const absorbed = Math.min(state.offsetPitchDeg, -playerPitchDeltaDeg);
    state.offsetPitchDeg -= absorbed;
  }

  const barrel = BARRELS[loadout.barrel];
  const resetRate = weapon.recoilResetRateDegPerSec * barrel.resetSpeedMult;

  // Begin smooth recovery shortly after trigger release
  if (state.timeSinceLastShot >= 0.11) {
    const pitchStep = resetRate * dtSec;
    if (Math.abs(state.offsetPitchDeg) <= pitchStep) {
      state.offsetPitchDeg = 0;
    } else {
      state.offsetPitchDeg -= Math.sign(state.offsetPitchDeg) * pitchStep;
    }

    const yawStep = resetRate * 0.85 * dtSec;
    if (Math.abs(state.offsetYawDeg) <= yawStep) {
      state.offsetYawDeg = 0;
    } else {
      state.offsetYawDeg -= Math.sign(state.offsetYawDeg) * yawStep;
    }

    if (state.timeSinceLastShot >= 0.28) {
      state.shotIndex = 0;
    }
  }

  const damp = Math.exp(-18 * dtSec);
  state.velocityPitchDeg *= damp;
  state.velocityYawDeg *= damp;
}

export function getEffectiveAdsTime(weapon: WeaponSpec, loadout: Pick<WeaponLoadout, 'grip'>): number {
  return weapon.adsTime * (GRIPS[loadout.grip] ?? GRIPS.none).adsTimeMult;
}

export function getOpticSpec(loadout: Pick<WeaponLoadout, 'optic'>) {
  return OPTICS[loadout.optic] ?? OPTICS.iron;
}
