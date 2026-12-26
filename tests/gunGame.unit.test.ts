import fs from 'node:fs';
import path from 'node:path';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import {
  GUN_GAME_LADDER,
  TacticalRoundManager,
  getGunGameWeaponForTier,
  isMeleeEliminationWeapon,
  type GunGameTierChangeInfo,
} from '../src/match/roundManager';
import { MatchStatsTracker } from '../src/match/matchStats';
import { WEAPONS, isMeleeWeapon } from '../src/weapons/weaponData';

const ROOT = process.cwd();
const readText = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Gun Game — 16-Tier Weapon Ladder & Progression Rules', () => {
  it('defines a valid 16-tier weapon ladder with every weapon present in WEAPONS and melee final tier', () => {
    expect(GUN_GAME_LADDER).toHaveLength(16);
    expect(new Set(GUN_GAME_LADDER).size).toBe(16);
    expect(GUN_GAME_LADDER).toEqual([
      'm4_cqb',
      'ak_tac',
      'scar_h',
      'mp5_k',
      'vector_45',
      'mp7_sd',
      'm249_saw',
      'm870_breach',
      'sasg_auto',
      'hk417_dmr',
      'awm_338',
      'barrett_50',
      'smg11_sec',
      'super_shorty',
      'deagle_50',
      'knife_karambit',
    ]);

    for (let i = 0; i < GUN_GAME_LADDER.length; i++) {
      const wid = GUN_GAME_LADDER[i];
      const spec = WEAPONS[wid];
      expect(spec, `Missing weapon spec for ${wid}`).toBeDefined();
      if (i < GUN_GAME_LADDER.length - 1) {
        expect(spec.weaponClass).not.toBe('melee');
      } else {
        expect(spec.weaponClass).toBe('melee');
        expect(isMeleeWeapon(wid)).toBe(true);
      }
    }

    expect(getGunGameWeaponForTier(-5)).toBe('m4_cqb');
    expect(getGunGameWeaponForTier(4)).toBe('vector_45');
    expect(getGunGameWeaponForTier(15)).toBe('knife_karambit');
    expect(getGunGameWeaponForTier(15, 'knife_butterfly')).toBe('knife_butterfly');
    expect(getGunGameWeaponForTier(15, 'knife_hatchet')).toBe('knife_hatchet');
    // Non-melee preferred knife safely falls back to knife_karambit
    expect(getGunGameWeaponForTier(15, 'm4_cqb')).toBe('knife_karambit');
    expect(getGunGameWeaponForTier(99, 'knife_bayonet')).toBe('knife_bayonet');
  });

  it('initializes a 10-player FFA Gun Game match at Tier 0 with 10:00 timer and instant action phase', () => {
    const rm = new TacticalRoundManager({});
    rm.startMatch('gun_game');
    const snap = rm.getSnapshot();

    expect(snap.mode).toBe('gun_game');
    expect(snap.phase).toBe('action_phase');
    expect(snap.phaseTimeRemainingSec).toBe(600);
    expect(snap.roster).toHaveLength(10);
    expect(snap.roster.filter((r) => r.isLocalPlayer)).toHaveLength(1);
    expect(snap.roster.every((r) => r.maxHp === 100 && r.hp === 100 && r.gunGameTier === 0)).toBe(true);
    expect(snap.gunGameTotalTiers).toBe(16);
    expect(snap.localGunGameTier).toBe(0);
    expect(snap.localGunGameWeaponId).toBe('m4_cqb');
    expect(snap.localGunGameNextWeaponId).toBe('ak_tac');
    expect(snap.winnerLabel).toBeNull();
  });

  it('advances +1 tier per firearm kill and triggers instant match_victory on Final Tier (15) melee kill', () => {
    const tierEvents: GunGameTierChangeInfo[] = [];
    const rm = new TacticalRoundManager({
      onGunGameTierChange: (info) => tierEvents.push(info),
    });
    rm.setLocalPreferredKnife('knife_butterfly');
    rm.startMatch('gun_game');

    const localSlot = rm.getSnapshot().roster.find((r) => r.isLocalPlayer)!;
    const rivals = rm.getSnapshot().roster.filter((r) => !r.isLocalPlayer);

    // Climb from Tier 0 through Tier 15 (15 firearm kills)
    for (let tier = 0; tier < 15; tier++) {
      const victim = rivals[tier % rivals.length];
      const weaponId = GUN_GAME_LADDER[tier];
      rm.recordElimination({
        killerSlotId: localSlot.slotId,
        killerCallsign: 'YOU',
        killerTeam: localSlot.team,
        victimSlotId: victim.slotId,
        victimCallsign: victim.callsign,
        victimTeam: victim.team,
        weaponName: WEAPONS[weaponId].name,
      });

      const snap = rm.getSnapshot();
      expect(snap.phase).toBe('action_phase');
      expect(snap.localGunGameTier).toBe(tier + 1);
      expect(snap.localGunGameWeaponId).toBe(
        tier + 1 === 15 ? 'knife_butterfly' : GUN_GAME_LADDER[tier + 1],
      );
      expect(snap.localGunGameNextWeaponId).toBe(
        tier + 1 === 15
          ? null
          : tier + 2 === 15
            ? 'knife_butterfly'
            : GUN_GAME_LADDER[tier + 2],
      );
    }

    expect(tierEvents).toHaveLength(15);
    expect(tierEvents[14]).toMatchObject({
      competitorId: localSlot.slotId,
      isLocalPlayer: true,
      newTier: 15,
      delta: 1,
      weaponId: 'knife_butterfly',
      humiliated: false,
    });

    // Final Tier (15) melee kill wins immediately!
    rm.recordElimination({
      killerSlotId: localSlot.slotId,
      killerCallsign: 'YOU',
      killerTeam: localSlot.team,
      victimSlotId: rivals[0].slotId,
      victimCallsign: rivals[0].callsign,
      victimTeam: rivals[0].team,
      weaponName: WEAPONS.knife_butterfly.name,
      isMelee: true,
    });

    const finalSnap = rm.getSnapshot();
    expect(finalSnap.phase).toBe('match_victory');
    expect(finalSnap.winnerLabel).toBe('YOU');
    expect(finalSnap.ffaWinnerCallsign).toBe('YOU');
  });

  it('demotes victims by -1 tier on melee humiliation (clamped >= 0) without advancing non-final melee killer', () => {
    const tierEvents: GunGameTierChangeInfo[] = [];
    const rm = new TacticalRoundManager({
      onGunGameTierChange: (info) => tierEvents.push(info),
    });
    rm.startMatch('gun_game');

    const localSlot = rm.getSnapshot().roster.find((r) => r.isLocalPlayer)!;
    const botA = rm.getSnapshot().roster[1];
    const botB = rm.getSnapshot().roster[2];

    // Advance local player to Tier 2, and botA to Tier 1
    for (let i = 0; i < 2; i++) {
      rm.recordElimination({
        killerSlotId: localSlot.slotId,
        killerCallsign: 'YOU',
        killerTeam: localSlot.team,
        victimSlotId: botB.slotId,
        victimCallsign: botB.callsign,
        victimTeam: botB.team,
        weaponName: WEAPONS[GUN_GAME_LADDER[i]].name,
      });
    }
    rm.recordElimination({
      killerSlotId: botA.slotId,
      killerCallsign: botA.callsign,
      killerTeam: botA.team,
      victimSlotId: botB.slotId,
      victimCallsign: botB.callsign,
      victimTeam: botB.team,
      weaponName: WEAPONS.m4_cqb.name,
    });
    expect(rm.getSnapshot().localGunGameTier).toBe(2);
    expect(rm.getSnapshot().roster.find((r) => r.slotId === botA.slotId)!.gunGameTier).toBe(1);
    tierEvents.length = 0;

    // 1) Local player humiliated by melee via weaponClass: 'melee' -> drops from Tier 2 to Tier 1; botA stays Tier 1
    rm.recordElimination({
      killerSlotId: botA.slotId,
      killerCallsign: botA.callsign,
      killerTeam: botA.team,
      victimSlotId: localSlot.slotId,
      victimCallsign: 'YOU',
      victimTeam: localSlot.team,
      weaponName: 'MELEE',
      weaponClass: 'melee',
    });
    expect(rm.getSnapshot().localGunGameTier).toBe(1);
    expect(rm.getSnapshot().roster.find((r) => r.slotId === botA.slotId)!.gunGameTier).toBe(1);
    expect(tierEvents).toHaveLength(1);
    expect(tierEvents[0]).toMatchObject({
      competitorId: localSlot.slotId,
      isLocalPlayer: true,
      newTier: 1,
      delta: -1,
      weaponId: 'ak_tac',
      humiliated: true,
    });

    // 2) Respawn, then lethal melee damage via applyDamageToLocalPlayer using knife name -> drops Tier 1 -> Tier 0
    expect(rm.requestInstantRespawn()).toBe(true);
    expect(isMeleeEliminationWeapon('KARAMBIT CARBON')).toBe(true);
    expect(isMeleeEliminationWeapon('M9 BAYONET')).toBe(true);
    expect(isMeleeEliminationWeapon('M4A1 CQB')).toBe(false);

    rm.applyDamageToLocalPlayer(150, {
      killerSlotId: botA.slotId,
      killerCallsign: botA.callsign,
      killerTeam: botA.team,
      weaponName: 'KARAMBIT CARBON',
      isMelee: true,
      bypassDamageReduction: true,
    });
    expect(rm.getSnapshot().localGunGameTier).toBe(0);

    // 3) Instant respawn + melee kill while already at Tier 0 -> stays clamped at 0 with zero negative tier
    rm.requestInstantRespawn();
    const eventsBeforeZeroClamp = tierEvents.length;
    rm.recordElimination({
      killerSlotId: botA.slotId,
      killerCallsign: botA.callsign,
      killerTeam: botA.team,
      victimSlotId: localSlot.slotId,
      victimCallsign: 'YOU',
      victimTeam: localSlot.team,
      weaponName: 'BREACH TOMAHAWK',
      isMelee: true,
    });
    expect(rm.getSnapshot().localGunGameTier).toBe(0);
    expect(tierEvents.length).toBe(eventsBeforeZeroClamp);
  });

  it('tracks bot progression, sorts Gun Game standings by tier, and crowns top-tier bot on victory or timeout', () => {
    const botEvents: GunGameTierChangeInfo[] = [];
    const rm = new TacticalRoundManager({
      onGunGameTierChange: (info) => {
        if (!info.isLocalPlayer) botEvents.push(info);
      },
    });
    rm.startMatch('gun_game');

    const roster = rm.getSnapshot().roster;
    const bot1 = roster[1];
    const bot2 = roster[2];
    const bot3 = roster[3];

    // Give bot1 4 kills (Tier 4) and bot2 2 kills (Tier 2)
    for (let i = 0; i < 4; i++) {
      rm.recordElimination({
        killerSlotId: bot1.slotId,
        killerCallsign: bot1.callsign,
        killerTeam: bot1.team,
        victimSlotId: bot3.slotId,
        victimCallsign: bot3.callsign,
        victimTeam: bot3.team,
        weaponName: WEAPONS[GUN_GAME_LADDER[i]].name,
      });
    }
    for (let i = 0; i < 2; i++) {
      rm.recordElimination({
        killerSlotId: bot2.slotId,
        killerCallsign: bot2.callsign,
        killerTeam: bot2.team,
        victimSlotId: bot3.slotId,
        victimCallsign: bot3.callsign,
        victimTeam: bot3.team,
        weaponName: WEAPONS[GUN_GAME_LADDER[i]].name,
      });
    }

    expect(botEvents.filter((e) => e.competitorId === bot1.slotId)).toHaveLength(4);
    expect(botEvents[botEvents.length - 1].weaponId).toBe(GUN_GAME_LADDER[2]);

    const sorted = [...rm.getSnapshot().roster].sort(
      (a, b) => b.gunGameTier - a.gunGameTier || b.kills - a.kills || a.deaths - b.deaths,
    );
    expect(sorted[0].slotId).toBe(bot1.slotId);
    expect(sorted[0].gunGameTier).toBe(4);
    expect(sorted[1].slotId).toBe(bot2.slotId);
    expect(sorted[1].gunGameTier).toBe(2);

    // Time expiration crowns highest-tier competitor (bot1)
    rm.update(601, Vector3.Zero(), false);
    const expiredSnap = rm.getSnapshot();
    expect(expiredSnap.phase).toBe('match_victory');
    expect(expiredSnap.winnerLabel).toBe(bot1.callsign);
    expect(expiredSnap.ffaWinnerCallsign).toBe(bot1.callsign);

    // Also verify a bot climbing all 15 firearm tiers + final melee kill wins immediately
    const rm2 = new TacticalRoundManager({});
    rm2.startMatch('gun_game');
    const r2 = rm2.getSnapshot().roster;
    const championBot = r2[1];
    const targetBot = r2[2];
    for (let t = 0; t < 15; t++) {
      rm2.recordElimination({
        killerSlotId: championBot.slotId,
        killerCallsign: championBot.callsign,
        killerTeam: championBot.team,
        victimSlotId: targetBot.slotId,
        victimCallsign: targetBot.callsign,
        victimTeam: targetBot.team,
        weaponName: WEAPONS[GUN_GAME_LADDER[t]].name,
      });
    }
    expect(rm2.getSnapshot().roster.find((r) => r.slotId === championBot.slotId)!.gunGameTier).toBe(15);
    rm2.recordElimination({
      killerSlotId: championBot.slotId,
      killerCallsign: championBot.callsign,
      killerTeam: championBot.team,
      victimSlotId: targetBot.slotId,
      victimCallsign: targetBot.callsign,
      victimTeam: targetBot.team,
      weaponName: WEAPONS.knife_karambit.name,
      isMelee: true,
    });
    expect(rm2.getSnapshot().phase).toBe('match_victory');
    expect(rm2.getSnapshot().winnerLabel).toBe(championBot.callsign);
  });

  it('tracks peak gunGameTierReached (1..16) in MatchStatsTracker across promotions, demotions, and reset', () => {
    const tracker = new MatchStatsTracker();
    tracker.reset('gun_game', 'HELIOS VAULT');

    expect(tracker.getSnapshot().gunGameTierReached).toBe(1);

    tracker.recordGunGameTier(5); // Tier 6 displayed
    expect(tracker.getSnapshot().gunGameTierReached).toBe(6);

    // Humiliation demotion does NOT lower peak gunGameTierReached
    tracker.recordGunGameTier(4);
    expect(tracker.getSnapshot().gunGameTierReached).toBe(6);

    // Tick updates gunGameTierReached when higher
    tracker.tick(1.0, 1, 15);
    expect(tracker.getSnapshot().gunGameTierReached).toBe(16);

    // Clamps cleanly at 16
    tracker.recordGunGameTier(42);
    expect(tracker.getSnapshot().gunGameTierReached).toBe(16);

    // Resets back to 1 for a new match
    tracker.reset('gun_game', 'KILLBOX');
    expect(tracker.getSnapshot().gunGameTierReached).toBe(1);
  });

  it('maintains strict UI anti-slop hygiene and bottom-left marble scrim contrast polish', () => {
    const css = readText('src/styles/main.css');
    const html = readText('index.html');
    const hud = readText('src/ui/rangeHud.ts');

    expect(css).not.toMatch(/backdrop-filter\s*:\s*blur/i);
    expect(html).not.toMatch(/backdrop-filter\s*:\s*blur/i);
    expect(css).not.toMatch(/border-left\s*:/i);
    expect(css).not.toMatch(/border-top\s*:/i);
    expect(html).not.toMatch(/border-left\s*:/i);
    expect(html).not.toMatch(/border-top\s*:/i);

    // Confirm bottom-left HUD stays transparent over the WebGL 3D corner avatar and Gun Game UI elements exist
    expect(css).toMatch(/\.hud-bottom-left[\s\S]*?background:\s*transparent/);
    expect(css).toContain('.mode-tag-pill.gun_game');
    expect(css).toContain('.hud-gungame-strip');
    expect(hud).toContain('data-mode="gun_game"');
    expect(hud).toContain('TIER REACHED');
    expect(hud).toContain('FINAL TIER');
  });
});
