import { describe, expect, it } from 'vitest';
import { FIREARM_WEAPON_IDS, KNIFE_WEAPON_IDS, WEAPONS } from '../src/weapons/weaponData';
import {
  applyRecoilKick,
  computeAdsSensitivityRatio,
  computeAdsVerticalFovRad,
  computeBallisticDamage,
  computeWeaponTtk,
  createRecoilState,
  horizontalFovDegToVerticalRad,
  sampleDiscSpread,
  stepFireClock,
  stepRecoilRecovery,
} from '../src/weapons/ballisticsMath';

describe('SUPERSTRIKE Ballistics & Gunplay Math (M1 Gate 4)', () => {
  it('enforces 1-shot headshots across all non-shotgun firearms against 100/110/125 HP armor bands', () => {
    const hps = [100, 110, 125];
    for (const id of FIREARM_WEAPON_IDS) {
      const w = WEAPONS[id];
      if (w.weaponClass === 'shotgun') continue;
      for (const hp of hps) {
        const nearHead = computeWeaponTtk(w, hp, 10, 'head');
        const farHead = computeWeaponTtk(w, hp, 45, 'head');
        expect(nearHead.shots, `${id} near headshot vs ${hp}HP`).toBe(1);
        expect(nearHead.ttkSeconds).toBe(0);
        expect(farHead.shots, `${id} far headshot vs ${hp}HP`).toBe(1);
      }
    }
  });

  it('keeps near-range body TTK within tactical CQB band (0.0s–0.32s) against 110 HP and validates tactical knives', () => {
    for (const id of FIREARM_WEAPON_IDS) {
      const w = WEAPONS[id];
      const torso = computeWeaponTtk(w, 110, 5, 'torso');
      expect(torso.ttkSeconds, `${id} torso TTK`).toBeLessThanOrEqual(0.32);
      expect(torso.damagePerTriggerPull).toBeGreaterThan(0);
    }
    expect(KNIFE_WEAPON_IDS.length).toBeGreaterThanOrEqual(4);
    for (const kid of KNIFE_WEAPON_IDS) {
      const k = WEAPONS[kid];
      expect(k.weaponClass).toBe('melee');
      expect(k.damageNear).toBeGreaterThanOrEqual(70);
      expect(k.meleeHeavyDamage ?? 0).toBeGreaterThanOrEqual(145);
      expect(k.moveSpeedMult ?? 1).toBeGreaterThan(1.08);
    }
  });

  it('applies linear damage falloff between falloffStart and falloffEnd', () => {
    const m4 = WEAPONS.m4_cqb;
    expect(computeBallisticDamage(m4, 10, 'torso')).toBe(42);
    expect(computeBallisticDamage(m4, 30, 'torso')).toBe(35); // midpoint between 42 and 27 -> 34.5 -> 35
    expect(computeBallisticDamage(m4, 45, 'torso')).toBe(27);
  });

  it('matches scheduled RPM within ±1 round over 10 seconds at 30, 60, and 144 FPS', () => {
    const testWeapons = [WEAPONS.m4_cqb, WEAPONS.mp7_sd, WEAPONS.vector_45, WEAPONS.ak_tac];
    const frameRates = [30, 60, 144];

    for (const w of testWeapons) {
      const expected = (w.rpm / 60) * 10;
      for (const fps of frameRates) {
        const dt = 1 / fps;
        const clock = { nextShotTime: 0 };
        let totalFired = 0;
        let now = 0;
        const steps = fps * 10;
        for (let i = 0; i < steps; i++) {
          totalFired += stepFireClock(clock, now, w.rpm, true, 1000);
          now += dt;
        }
        expect(
          Math.abs(totalFired - expected),
          `${w.id} @ ${fps} FPS fired ${totalFired} vs expected ${expected}`,
        ).toBeLessThanOrEqual(1);
      }
    }
  });

  it('scales ADS sensitivity by exact monitor-distance tangent ratio', () => {
    const hipVFov = horizontalFovDegToVerticalRad(90, 16 / 9);
    const adsVFov = computeAdsVerticalFovRad(hipVFov, 2.5);
    const ratio = computeAdsSensitivityRatio(hipVFov, adsVFov);
    expect(ratio).toBeCloseTo(1 / 2.5, 5);
  });

  it('samples hipfire spread inside a circular disc (never square corners)', () => {
    const maxSpread = 0.05;
    for (let i = 0; i < 500; i++) {
      const sample = sampleDiscSpread(maxSpread);
      const radius = Math.hypot(sample.yawRad, sample.pitchRad);
      expect(radius).toBeLessThanOrEqual(maxSpread + 1e-9);
    }
  });

  it('applies FSRM on shot 0 and resets recoil smoothly without fighting player counter-pull', () => {
    const m4 = WEAPONS.m4_cqb;
    const loadout = { barrel: 'standard' as const, grip: 'none' as const };
    const state = createRecoilState();

    const first = applyRecoilKick(state, m4, loadout, 0);
    const second = applyRecoilKick(state, m4, loadout, 0);
    expect(first.kickPitchDeg).toBeGreaterThan(second.kickPitchDeg * 1.4);

    // Player pulls down manually; offset shrinks and never goes negative
    stepRecoilRecovery(state, 0.016, m4, loadout, -5.0);
    expect(state.offsetPitchDeg).toBe(0);

    // Full ceasefire resets shotIndex and offset cleanly
    applyRecoilKick(state, m4, loadout, 0.5);
    for (let i = 0; i < 60; i++) {
      stepRecoilRecovery(state, 1 / 60, m4, loadout, 0);
    }
    expect(state.offsetPitchDeg).toBe(0);
    expect(state.offsetYawDeg).toBe(0);
    expect(state.shotIndex).toBe(0);
  });
});
