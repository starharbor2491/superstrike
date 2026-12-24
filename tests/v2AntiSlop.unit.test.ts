import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BARRELS,
  GRIPS,
  OPTICS,
  RETICLE_COLORS,
  WEAPONS,
  WEAPON_CAMOS,
  WEAPON_IDS,
  computeGunsmithStats,
  type WeaponLoadout,
} from '../src/weapons/weaponData';
import { TacticalRoundManager } from '../src/match/roundManager';
import { TACTICAL_MAP_IDS, MAP_CATALOG } from '../src/maps/mapTypes';

const ROOT = resolve(__dirname, '..');

describe('SUPERSTRIKE V2 — Deterministic Anti-Slop & Mechanical Invariants', () => {
  it('enforces ZERO left-border accent rectangles across index.html, src/styles/main.css, and src/ui/rangeHud.ts', () => {
    const files = [
      'index.html',
      'src/styles/main.css',
      'src/ui/rangeHud.ts',
    ];
    for (const rel of files) {
      const src = readFileSync(resolve(ROOT, rel), 'utf8');
      expect(src, `${rel} must not contain border-left rules`).not.toMatch(/border-left\s*:/i);
      expect(src, `${rel} must not contain border-left-color rules`).not.toMatch(/border-left-color\s*:/i);
      expect(src, `${rel} must not fake a left accent stripe with inset box-shadow`).not.toMatch(
        /box-shadow\s*:[^;]*inset\s+[2-9]px\s+0\s+0/i,
      );
    }
  });

  it('ships ONLY Free-For-All (FFA) and Team Deathmatch (TDM) in the Lobby & Custom Lobby UI (no Bomb/Prep/Training/Firing Range mode cards)', () => {
    const hudSrc = readFileSync(resolve(ROOT, 'src/ui/rangeHud.ts'), 'utf8');
    expect(hudSrc).toContain('FREE-FOR-ALL');
    expect(hudSrc).toContain('TEAM DEATHMATCH');
    expect(hudSrc).toContain('GUNSMITH');
    expect(hudSrc).not.toMatch(/5V5 BOMB/i);
    expect(hudSrc).not.toMatch(/TRAINING GROUNDS/i);
    expect(hudSrc).not.toMatch(/FIRING RANGE/i);
    expect(hudSrc).not.toMatch(/PREP PHASE/i);
  });

  it('registers KILLBOX // SECTOR-09 as the primary continuous-loop tactical map', () => {
    expect(TACTICAL_MAP_IDS).toContain('killbox_maze');
    expect(TACTICAL_MAP_IDS[0]).toBe('killbox_maze');
    expect(MAP_CATALOG.killbox_maze.name).toContain('KILLBOX');
  });

  it('computes bounded, monotonic MWIII Gunsmith 7-bar stats across all 12 weapons and attachments', () => {
    for (const wid of WEAPON_IDS) {
      const spec = WEAPONS[wid];
      const base: WeaponLoadout = {
        weaponId: wid,
        optic: 'iron',
        barrel: 'standard',
        grip: 'none',
        camo: 'matte_black',
        reticleColor: 'red',
      };
      const baseStats = computeGunsmithStats(base);
      for (const val of Object.values(baseStats)) {
        expect(val).toBeGreaterThanOrEqual(5);
        expect(val).toBeLessThanOrEqual(100);
      }

      const withVert = computeGunsmithStats({ ...base, grip: 'vertical_grip' });
      expect(withVert.recoilControl).toBeGreaterThanOrEqual(baseStats.recoilControl);

      const withAngled = computeGunsmithStats({ ...base, grip: 'angled_grip' });
      expect(withAngled.handling).toBeGreaterThanOrEqual(baseStats.handling);

      const withAcog = computeGunsmithStats({ ...base, optic: 'acog_2_5x' });
      expect(withAcog.range).toBeGreaterThanOrEqual(baseStats.range);
      expect(spec.name.length).toBeGreaterThan(0);
    }

    expect(Object.keys(WEAPON_CAMOS).length).toBeGreaterThanOrEqual(7);
    expect(Object.keys(RETICLE_COLORS).length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(OPTICS).length).toBe(6);
    expect(Object.keys(BARRELS).length).toBe(5);
    expect(Object.keys(GRIPS).length).toBe(3);
  });

  it('runs a full Free-For-All (10 combatants, instant Spacebar respawn, streak/multikill, winner at target kills)', () => {
    let localRespawned = 0;
    const rm = new TacticalRoundManager({
      onLocalRespawn: () => {
        localRespawned += 1;
      },
    });
    rm.startMatch('ffa', { ffaTargetKills: 3 });
    const startSnap = rm.getSnapshot();
    expect(startSnap.mode).toBe('ffa');
    expect(startSnap.phase).toBe('action_phase');
    expect(startSnap.roster.length).toBe(10);
    expect(startSnap.roster.filter((r) => r.isLocalPlayer).length).toBe(1);

    // Local player gets killed -> instant respawn works cleanly
    rm.applyDamageToLocalPlayer(120, {
      killerSlotId: 'ffa_1',
      killerCallsign: startSnap.roster[1].callsign,
      killerTeam: startSnap.roster[1].team,
      weaponName: 'MP7A2',
      distanceM: 9.5,
    });
    const deadSnap = rm.getSnapshot();
    expect(deadSnap.roster.find((r) => r.isLocalPlayer)?.alive).toBe(false);
    expect(deadSnap.lastLocalKillerWeapon).toBe('MP7A2');
    expect(rm.requestInstantRespawn()).toBe(true);
    expect(localRespawned).toBe(1);
    expect(rm.getSnapshot().roster.find((r) => r.isLocalPlayer)?.alive).toBe(true);

    // Local player scores 3 kills -> streak=3, wins FFA!
    for (let i = 1; i <= 3; i++) {
      const victim = startSnap.roster[i];
      rm.recordElimination({
        killerSlotId: 'ffa_0',
        killerCallsign: 'YOU',
        killerTeam: 'attacker',
        victimSlotId: victim.slotId,
        victimCallsign: victim.callsign,
        victimTeam: victim.team,
        weaponName: 'M4A1 CQB',
        headshot: i === 2,
        wallbang: false,
        distanceM: 12,
      });
    }

    const winSnap = rm.getSnapshot();
    expect(winSnap.phase).toBe('match_victory');
    expect(winSnap.ffaWinnerCallsign).toBe('YOU');
    expect(winSnap.localBestStreak).toBe(3);
  });

  it('unlocks concurrent run + lean + shoot in fpsController and weaponController (no artificial lockouts)', () => {
    const fpsSrc = readFileSync(resolve(ROOT, 'src/player/fpsController.ts'), 'utf8');
    const wepSrc = readFileSync(resolve(ROOT, 'src/weapons/weaponController.ts'), 'utf8');
    expect(fpsSrc).not.toContain('this.leanTarget = 0; // Siege rule');
    expect(wepSrc).not.toContain('suppressSprintForFire(');
    expect(wepSrc).not.toContain('this.sprintOutTimer > 0');
  });
});
