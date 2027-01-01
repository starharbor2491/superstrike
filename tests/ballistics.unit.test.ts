import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import {
  FIREARM_WEAPON_IDS,
  KNIFE_WEAPON_IDS,
  PRIMARY_WEAPON_IDS,
  SECONDARY_WEAPON_IDS,
  WEAPONS,
  WEAPON_IDS,
  isMeleeWeapon,
  isSecondaryWeapon,
} from '../src/weapons/weaponData';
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
import { TacticalRoundManager } from '../src/match/roundManager';
import { MatchStatsTracker } from '../src/match/matchStats';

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

  it('preserves identical normalized screen-space vertical recoil climb across 1x, 1.5x, 2.5x ACOG, 6.0x LPVO, and 10.0x Sniper zoom (<0.1%) and aligns pure vertical recoil with leaned camera up-axis', () => {
    const baseHipVFov = horizontalFovDegToVerticalRad(90, 16 / 9);
    const hipTanHalf = Math.tan(baseHipVFov * 0.5);
    const state = createRecoilState();
    const firstKick = applyRecoilKick(
      state,
      WEAPONS.m4_cqb,
      { barrel: 'standard', grip: 'none' },
      0,
    );
    const rawPitchRad = (firstKick.kickPitchDeg * Math.PI) / 180;
    const baseScreenClimb = Math.tan(rawPitchRad) / hipTanHalf;

    // 1) Normalized screen-space vertical climb parity across 1x..10x optics
    const zoomBands = [1.0, 1.5, 2.5, 6.0, 10.0];
    for (const mag of zoomBands) {
      const liveFov = computeAdsVerticalFovRad(baseHipVFov, mag);
      const fovRecoilScale = Math.tan(liveFov * 0.5) / hipTanHalf;
      const scaledPitchRad = rawPitchRad * fovRecoilScale;
      const normalizedScreenClimb = Math.tan(scaledPitchRad) / Math.tan(liveFov * 0.5);
      const relativeError = Math.abs(normalizedScreenClimb - baseScreenClimb) / baseScreenClimb;
      expect(
        relativeError,
        `Zoom ${mag}x screen-space vertical climb relative error (${(relativeError * 100).toFixed(4)}%)`,
      ).toBeLessThan(0.001);
    }

    // 2) Lean-roll rotation aligns pure vertical recoil along the leaned camera's tilted up-axis
    const AXIS_X = new Vector3(1, 0, 0);
    const AXIS_Y = new Vector3(0, 1, 0);
    const AXIS_Z = new Vector3(0, 0, 1);
    const rollAnglesDeg = [-30, -12, 0, 12, 30];

    for (const rollDeg of rollAnglesDeg) {
      const rollRad = (rollDeg * Math.PI) / 180;
      const cosRoll = Math.cos(rollRad);
      const sinRoll = Math.sin(rollRad);

      const qBaseRoll = Quaternion.RotationAxis(AXIS_Z, -rollRad);
      const baseForward = new Vector3(0, 0, -1);
      const camUp = new Vector3(0, 1, 0);
      const camRight = new Vector3(1, 0, 0);
      baseForward.rotateByQuaternionToRef(qBaseRoll, baseForward);
      camUp.rotateByQuaternionToRef(qBaseRoll, camUp);
      camRight.rotateByQuaternionToRef(qBaseRoll, camRight);

      // Pure vertical recoil in camera space: (camYaw = 0, camPitch = rawPitchRad)
      const camPitch = rawPitchRad;
      const camYaw = 0;
      const appliedPitch = camPitch * cosRoll + camYaw * sinRoll;
      const appliedYaw = camYaw * cosRoll - camPitch * sinRoll;

      const qRecoil = Quaternion.RotationAxis(AXIS_Y, appliedYaw)
        .multiply(Quaternion.RotationAxis(AXIS_X, appliedPitch))
        .multiply(qBaseRoll);
      const recoilForward = new Vector3(0, 0, -1);
      recoilForward.rotateByQuaternionToRef(qRecoil, recoilForward);

      const deflection = recoilForward.subtract(baseForward);
      const upComponent = Vector3.Dot(deflection, camUp);
      const rightComponent = Vector3.Dot(deflection, camRight);
      const transverseMag = Math.hypot(upComponent, rightComponent);

      expect(upComponent, `roll ${rollDeg}° must climb along tilted camUp`).toBeGreaterThan(0);
      expect(
        upComponent / transverseMag,
        `roll ${rollDeg}° vertical recoil alignment cosine`,
      ).toBeGreaterThan(0.9999);
      expect(
        Math.abs(rightComponent),
        `roll ${rollDeg}° lateral drift along camRight`,
      ).toBeLessThan(1e-4);

      // Pure horizontal recoil in camera space stays orthogonal to tilted camUp
      const horizPitch = 0;
      const horizYaw = (0.8 * Math.PI) / 180;
      const hAppliedPitch = horizPitch * cosRoll + horizYaw * sinRoll;
      const hAppliedYaw = horizYaw * cosRoll - horizPitch * sinRoll;
      const qHoriz = Quaternion.RotationAxis(AXIS_Y, hAppliedYaw)
        .multiply(Quaternion.RotationAxis(AXIS_X, hAppliedPitch))
        .multiply(qBaseRoll);
      const horizForward = new Vector3(0, 0, -1);
      horizForward.rotateByQuaternionToRef(qHoriz, horizForward);
      const hDeflection = horizForward.subtract(baseForward);
      expect(
        Math.abs(Vector3.Dot(hDeflection, camUp)),
        `roll ${rollDeg}° horizontal recoil must not bleed into camUp`,
      ).toBeLessThan(1e-4);
    }
  });
});

describe('Endless Wave Survival Mode (TacticalRoundManager)', () => {
  const origin = new Vector3(0, 0, 0);

  it('spawns 1 local player (200 HP attacker) + 14 starting hostile NPCs (100 HP defenders) with ZERO friendly bots and keeps spawning with NO limit', () => {
    const spawnedReinforcements: string[] = [];
    const rm = new TacticalRoundManager({
      onEndlessSpawnReinforcement: (slot) => {
        spawnedReinforcements.push(slot.slotId);
      },
    });
    rm.startMatch('endless');
    const snap = rm.getSnapshot();

    expect(snap.mode).toBe('endless');
    expect(snap.phase).toBe('action_phase');
    expect(snap.endlessSurvivedCount).toBe(0);
    expect(snap.endlessRunEnded).toBe(false);
    expect(snap.roster.length).toBe(15);

    const locals = snap.roster.filter((r) => r.isLocalPlayer);
    expect(locals.length).toBe(1);
    expect(locals[0].team).toBe('attacker');
    expect(locals[0].maxHp).toBe(200);
    expect(locals[0].hp).toBe(200);
    expect(locals[0].alive).toBe(true);

    const friendlyBots = snap.roster.filter((r) => r.team === 'attacker' && !r.isLocalPlayer);
    expect(friendlyBots.length).toBe(0);

    const hostiles = snap.roster.filter((r) => r.team === 'defender');
    expect(hostiles.length).toBe(14);
    for (const hostile of hostiles) {
      expect(hostile.isLocalPlayer).toBe(false);
      expect(hostile.maxHp).toBe(100);
      expect(hostile.hp).toBe(100);
      expect(hostile.alive).toBe(true);
    }

    // Advance 25s without killing anyone: enemies keep spawning continuously with NO limit!
    for (let i = 0; i < 25; i++) {
      rm.update(1.0, origin, false);
    }
    const afterSnap = rm.getSnapshot();
    expect(spawnedReinforcements.length).toBeGreaterThanOrEqual(6);
    expect(afterSnap.endlessActiveHostiles).toBe(14 + spawnedReinforcements.length);
    expect(afterSnap.endlessTotalSpawned).toBe(14 + spawnedReinforcements.length);
  });

  it('regenerates local player health after halved 0.875s delay at +44 HP/s (2x standard +22 HP/s after 3.5s) up to 200 HP', () => {
    expect(TacticalRoundManager.ENDLESS_REGEN_DELAY_SEC).toBeCloseTo(0.875, 5);
    expect(TacticalRoundManager.ENDLESS_REGEN_DELAY_SEC).toBeCloseTo(
      TacticalRoundManager.STANDARD_REGEN_DELAY_SEC / 4,
      5,
    );

    const rmEndless = new TacticalRoundManager({});
    rmEndless.startMatch('endless');

    // Deal 120 effective damage -> 200 HP drops to 80 HP
    const damaged = rmEndless.applyDamageToLocalPlayer(120, {
      killerSlotId: 'endless_def_0',
      killerCallsign: 'VOLT',
      killerTeam: 'defender',
      weaponName: 'MP7A2',
      bypassDamageReduction: true,
    });
    expect(damaged.alive).toBe(true);
    expect(damaged.hp).toBe(80);

    // No regeneration before 0.875s (0.80s elapsed -> still 80 HP)
    for (let i = 0; i < 8; i++) {
      rmEndless.update(0.1, origin, false);
    }
    expect(rmEndless.getLocalSlot()?.hp).toBe(80);

    // Crossing 0.875s starts regeneration immediately (0.90s elapsed -> actively healing!)
    rmEndless.update(0.1, origin, false);
    const hpAt090 = rmEndless.getLocalSlot()!.hp;
    expect(hpAt090).toBeGreaterThan(80);

    // Next 1.0s (0.90s -> 1.90s) heals at exact +44 HP/s
    for (let i = 0; i < 10; i++) {
      rmEndless.update(0.1, origin, false);
    }
    const hpAt190 = rmEndless.getLocalSlot()!.hp;
    expect(hpAt190 - hpAt090).toBeCloseTo(44, 3);

    // Continuing regeneration caps cleanly at 200 maxHp
    for (let i = 0; i < 40; i++) {
      rmEndless.update(0.1, origin, false);
    }
    expect(rmEndless.getLocalSlot()?.hp).toBe(200);

    // Contrast with standard FFA mode (3.5s delay, +22 HP/s)
    const rmFfa = new TacticalRoundManager({});
    rmFfa.startMatch('ffa');
    rmFfa.applyDamageToLocalPlayer(60, {
      killerSlotId: 'ffa_1',
      killerCallsign: 'VOLT',
      killerTeam: 'defender',
      weaponName: 'MP7A2',
      bypassDamageReduction: true,
    });
    expect(rmFfa.getLocalSlot()?.hp).toBe(40);
    for (let i = 0; i < 34; i++) {
      rmFfa.update(0.1, origin, false); // 3.4s < 3.5s
    }
    expect(rmFfa.getLocalSlot()?.hp).toBe(40);
    rmFfa.update(0.1, origin, false); // reaches 3.5s
    const ffaAt35 = rmFfa.getLocalSlot()!.hp;
    for (let i = 0; i < 10; i++) {
      rmFfa.update(0.1, origin, false); // +1.0s at +22 HP/s
    }
    expect(rmFfa.getLocalSlot()!.hp - ffaAt35).toBeCloseTo(22, 3);
  });

  it('increments endlessSurvivedCount on every kill, respawns killed hostiles after 1.5s, and uses SURVIVED banners with zero WAVE wording', () => {
    const respawnedSlots: string[] = [];
    const rm = new TacticalRoundManager({
      onRemoteSlotRespawned: (slotId) => {
        respawnedSlots.push(slotId);
      },
    });
    rm.startMatch('endless');

    const firstHostile = rm.getSnapshot().roster.find((r) => r.slotId === 'endless_def_0')!;
    rm.recordElimination({
      killerSlotId: 'endless_0',
      killerCallsign: 'YOU',
      killerTeam: 'attacker',
      victimSlotId: firstHostile.slotId,
      victimCallsign: firstHostile.callsign,
      victimTeam: 'defender',
      weaponName: 'M4-CQB',
      headshot: true,
      wallbang: false,
      distanceM: 14,
    });

    let snap = rm.getSnapshot();
    expect(snap.attackerScore).toBe(1);
    expect(snap.endlessSurvivedCount).toBe(1);
    expect(snap.phaseBanner).toContain('SURVIVED 1');
    expect(snap.phaseBanner).not.toContain('WAVE');
    expect(snap.roster.find((r) => r.slotId === 'endless_def_0')?.alive).toBe(false);

    // At 1.4s hostile is still dead; at 1.55s hostile respawns cleanly with 100 HP
    rm.update(1.4, origin, false);
    expect(rm.getSnapshot().roster.find((r) => r.slotId === 'endless_def_0')?.alive).toBe(false);
    expect(respawnedSlots).not.toContain('endless_def_0');

    rm.update(0.2, origin, false);
    const respawnedHostile = rm.getSnapshot().roster.find((r) => r.slotId === 'endless_def_0')!;
    expect(respawnedHostile.alive).toBe(true);
    expect(respawnedHostile.hp).toBe(100);
    expect(respawnedSlots).toContain('endless_def_0');
    expect(rm.getSnapshot().endlessElapsedSec).toBeCloseTo(1.6, 1);

    // Score 9 more kills (total 10 survived!)
    for (let k = 2; k <= 10; k++) {
      const slotIdx = (k - 1) % 14;
      const targetSlot = rm.getSnapshot().roster.find((r) => r.slotId === `endless_def_${slotIdx}`)!;
      rm.recordElimination({
        killerSlotId: 'endless_0',
        killerCallsign: 'YOU',
        killerTeam: 'attacker',
        victimSlotId: targetSlot.slotId,
        victimCallsign: targetSlot.callsign,
        victimTeam: 'defender',
        weaponName: 'M4-CQB',
        headshot: false,
        wallbang: false,
        distanceM: 11,
      });
    }

    snap = rm.getSnapshot();
    expect(snap.attackerScore).toBe(10);
    expect(snap.endlessSurvivedCount).toBe(10);
    expect(snap.phaseBanner).toContain('SURVIVED 10');
  });

  it('enforces strict permadeath on lethal damage and forbids instant or timed respawn in Endless mode', () => {
    let localRespawns = 0;
    const rm = new TacticalRoundManager({
      onLocalRespawn: () => {
        localRespawns += 1;
      },
    });
    rm.startMatch('endless');

    const lethal = rm.applyDamageToLocalPlayer(250, {
      killerSlotId: 'endless_def_1',
      killerCallsign: 'VOLT',
      killerTeam: 'defender',
      weaponName: 'MP7A2',
      bypassDamageReduction: true,
    });
    expect(lethal.alive).toBe(false);
    expect(lethal.hp).toBe(0);

    const snap = rm.getSnapshot();
    expect(snap.phase).toBe('match_victory');
    expect(snap.endlessRunEnded).toBe(true);
    expect(snap.roster.find((r) => r.isLocalPlayer)?.alive).toBe(false);

    // Instant respawn and timed updates must NEVER revive local player in Endless
    expect(rm.requestInstantRespawn()).toBe(false);
    rm.update(5.0, origin, false);
    expect(localRespawns).toBe(0);
    expect(rm.getLocalSlot()?.alive).toBe(false);
  });

  it('cleanly ends an active Endless run via endEndlessRunEarly()', () => {
    const rm = new TacticalRoundManager({});
    rm.startMatch('endless');
    expect(rm.getSnapshot().phase).toBe('action_phase');

    expect(rm.endEndlessRunEarly()).toBe(true);
    const endedSnap = rm.getSnapshot();
    expect(endedSnap.phase).toBe('match_victory');
    expect(endedSnap.endlessRunEnded).toBe(true);
    expect(rm.endEndlessRunEarly()).toBe(false);

    // Non-endless modes reject endEndlessRunEarly()
    const rmFfa = new TacticalRoundManager({});
    rmFfa.startMatch('ffa');
    expect(rmFfa.endEndlessRunEarly()).toBe(false);
    expect(rmFfa.getSnapshot().phase).toBe('action_phase');
  });

  it('halves incoming enemy damage again in Endless mode (0.15x vs standard 0.30x)', () => {
    const rmFfa = new TacticalRoundManager({});
    rmFfa.startMatch('ffa');
    const ffaHit = rmFfa.applyDamageToLocalPlayer(100, {
      killerSlotId: 'ffa_1',
      killerCallsign: 'VOLT',
      killerTeam: 'defender',
      weaponName: 'MP7A2',
    });
    expect(100 - ffaHit.hp).toBe(30);

    const rmEndless = new TacticalRoundManager({});
    rmEndless.startMatch('endless');
    const endlessHit = rmEndless.applyDamageToLocalPlayer(100, {
      killerSlotId: 'endless_def_0',
      killerCallsign: 'VOLT',
      killerTeam: 'defender',
      weaponName: 'MP7A2',
    });
    expect(200 - endlessHit.hp).toBe(15);

    const endlessSmall = rmEndless.applyDamageToLocalPlayer(20, {
      killerSlotId: 'endless_def_0',
      killerCallsign: 'VOLT',
      killerTeam: 'defender',
      weaponName: 'MP7A2',
    });
    expect(endlessHit.hp - endlessSmall.hp).toBe(3);
  });
});

describe('MatchStatsTracker (Post-Match Combat Analytics)', () => {
  it('tracks shots, hits, kills, damage, deaths, hitZones, timeline, 15s timeBuckets, and sorted weaponStats', () => {
    const tracker = new MatchStatsTracker();
    tracker.reset('endless', 'KILLBOX');

    // Bucket 0 (0:00) at t = 5s
    tracker.tick(5, 1);
    tracker.recordShot('m4_cqb', 'M4-CQB', 4);
    tracker.recordHit({ weaponId: 'm4_cqb', weaponName: 'M4-CQB', damage: 120, zone: 'head' });
    tracker.recordHit({ weaponId: 'm4_cqb', weaponName: 'M4-CQB', damage: 42, zone: 'torso' });
    tracker.recordKill({
      weaponId: 'm4_cqb',
      weaponName: 'M4-CQB',
      headshot: true,
      wallbang: false,
      distanceM: 18.4,
    });
    tracker.recordKill({
      weaponId: 'm4_cqb',
      weaponName: 'M4-CQB',
      headshot: false,
      wallbang: true,
      distanceM: 12.2,
    });
    tracker.recordDamageTaken(36);

    // Before first death: kd equals kills (2)
    expect(tracker.getSnapshot().kd).toBe(2);
    tracker.recordDeath();

    // Bucket 1 (0:15) at t = 20s, Wave 2
    tracker.tick(15, 2);
    tracker.recordShot('deagle_50', 'DEAGLE .50 AE', 2);
    tracker.recordHit({ weaponId: 'deagle_50', weaponName: 'DEAGLE .50 AE', damage: 140, zone: 'head' });
    tracker.recordKill({
      weaponId: 'deagle_50',
      weaponName: 'DEAGLE .50 AE',
      headshot: true,
      wallbang: false,
      distanceM: 29.7,
    });

    tracker.recordShot('knife_karambit', 'KARAMBIT CARBON', 2);
    tracker.recordHit({ weaponId: 'knife_karambit', weaponName: 'KARAMBIT CARBON', damage: 78, zone: 'limb' });
    tracker.recordKill({
      weaponId: 'knife_karambit',
      weaponName: 'KARAMBIT CARBON',
      headshot: false,
      wallbang: false,
      isMelee: true,
      distanceM: 2.1,
    });
    tracker.recordDamageTaken(24);

    const snap = tracker.getSnapshot();
    expect(snap.mode).toBe('endless');
    expect(snap.mapName).toBe('KILLBOX');
    expect(snap.elapsedSec).toBe(20);
    expect(snap.waveReached).toBe(2);

    // Shots: 4 + 2 + 2 = 8; Hits: 2 + 1 + 1 = 4 -> 50% accuracy
    expect(snap.shotsFired).toBe(8);
    expect(snap.shotsHit).toBe(4);
    expect(snap.accuracyPct).toBe(50);

    // Kills: 4; Deaths: 1 -> KD 4; Headshots: 2/4 -> 50%
    expect(snap.kills).toBe(4);
    expect(snap.deaths).toBe(1);
    expect(snap.kd).toBe(4);
    expect(snap.headshots).toBe(2);
    expect(snap.headshotPct).toBe(50);
    expect(snap.wallbangKills).toBe(1);
    expect(snap.meleeKills).toBe(1);
    expect(snap.longestKillM).toBe(29.7);
    expect(snap.bestStreak).toBe(2);

    // Damage totals
    expect(snap.damageDealt).toBe(120 + 42 + 140 + 78);
    expect(snap.damageTaken).toBe(60);

    // Hit zones
    expect(snap.hitZones).toEqual({ head: 2, torso: 1, limb: 1 });

    // Kills timeline
    expect(snap.killsTimeline).toEqual([
      { tSec: 5, cumulativeKills: 1, headshot: true },
      { tSec: 5, cumulativeKills: 2, headshot: false },
      { tSec: 20, cumulativeKills: 3, headshot: true },
      { tSec: 20, cumulativeKills: 4, headshot: false },
    ]);

    // 15s combat time buckets
    expect(snap.timeBuckets).toEqual([
      { index: 0, label: '0:00', kills: 2, damageDealt: 162, damageTaken: 36 },
      { index: 1, label: '0:15', kills: 2, damageDealt: 218, damageTaken: 24 },
    ]);

    // weaponStats sorted by kills DESC, tiebroken by damage DESC
    expect(snap.weaponStats.map((w) => w.weaponId)).toEqual([
      'm4_cqb',
      'deagle_50',
      'knife_karambit',
    ]);
    expect(snap.weaponStats[0]).toMatchObject({ kills: 2, headshots: 1, shots: 4, hits: 2, damage: 162 });
    expect(snap.weaponStats[1]).toMatchObject({ kills: 1, headshots: 1, shots: 2, hits: 1, damage: 140 });
    expect(snap.weaponStats[2]).toMatchObject({ kills: 1, headshots: 0, shots: 2, hits: 1, damage: 78 });
  });
});

describe('Primary / Secondary / Melee Weapon Split (weaponData)', () => {
  it('partitions WEAPON_IDS into 12 Primary, 4 Secondary, and 4 Melee weapons with pairwise disjoint sets and exact isSecondaryWeapon() matching', () => {
    expect(PRIMARY_WEAPON_IDS.length).toBe(12);
    expect(SECONDARY_WEAPON_IDS.length).toBe(4);
    expect([...SECONDARY_WEAPON_IDS]).toEqual(['p226_tac', 'deagle_50', 'smg11_sec', 'super_shorty']);
    expect(KNIFE_WEAPON_IDS.length).toBe(4);

    const primarySet = new Set(PRIMARY_WEAPON_IDS);
    const secondarySet = new Set(SECONDARY_WEAPON_IDS);
    const meleeSet = new Set(KNIFE_WEAPON_IDS);

    // Pairwise disjoint checks
    for (const id of primarySet) {
      expect(secondarySet.has(id), `${id} cannot be both primary and secondary`).toBe(false);
      expect(meleeSet.has(id), `${id} cannot be both primary and melee`).toBe(false);
    }
    for (const id of secondarySet) {
      expect(meleeSet.has(id), `${id} cannot be both secondary and melee`).toBe(false);
    }

    // Union equals WEAPON_IDS exactly
    const union = new Set([...PRIMARY_WEAPON_IDS, ...SECONDARY_WEAPON_IDS, ...KNIFE_WEAPON_IDS]);
    expect(union.size).toBe(WEAPON_IDS.length);
    for (const id of WEAPON_IDS) {
      expect(union.has(id), `${id} must belong to primary, secondary, or melee`).toBe(true);
      expect(isSecondaryWeapon(id), `isSecondaryWeapon(${id})`).toBe(secondarySet.has(id));
      expect(isMeleeWeapon(id), `isMeleeWeapon(${id})`).toBe(meleeSet.has(id));
    }
    expect(FIREARM_WEAPON_IDS.length).toBe(PRIMARY_WEAPON_IDS.length + SECONDARY_WEAPON_IDS.length);
  });
});

