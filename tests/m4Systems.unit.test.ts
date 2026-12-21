import { describe, it, expect } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import {
  ALL_OPERATOR_IDS,
  ATTACKER_IDS,
  DEFENDER_IDS,
  OPERATORS,
  SECONDARY_GADGETS,
  SPEED_PROFILES,
  createDefaultOperatorSelection,
} from '../src/operators/operatorRoster';
import { WEAPONS } from '../src/weapons/weaponData';
import { createFiringRangeAcousticGraph } from '../src/maps/firingRange';
import { TacticalRoundManager } from '../src/match/roundManager';
import { KillcamSystem } from '../src/match/killcam';

describe('Milestone 4 — 12-Operator Roster, Portal Acoustics, Killcam & Round Loop', () => {
  it('defines all 12 distinct operators (6 ATK, 6 DEF) with valid weapons, armor/speed, and gadgets', () => {
    expect(ATTACKER_IDS).toHaveLength(6);
    expect(DEFENDER_IDS).toHaveLength(6);
    expect(ALL_OPERATOR_IDS).toHaveLength(12);
    expect(new Set(ALL_OPERATOR_IDS).size).toBe(12);

    const sigIds = new Set<string>();
    for (const id of ALL_OPERATOR_IDS) {
      const op = OPERATORS[id];
      expect(op.id).toBe(id);
      expect(op.armor + op.speed).toBe(4);
      expect([100, 110, 125]).toContain(op.maxHp);
      expect(SPEED_PROFILES[op.speed].sprintSpeed).toBeGreaterThan(SPEED_PROFILES[op.speed].jogSpeed);
      for (const pw of op.primaryOptions) {
        expect(WEAPONS[pw]).toBeDefined();
      }
      expect(WEAPONS[op.secondaryWeapon]).toBeDefined();
      for (const sg of op.secondaryGadgetOptions) {
        expect(SECONDARY_GADGETS[sg]).toBeDefined();
        expect(SECONDARY_GADGETS[sg].side).toBe(op.team);
      }
      sigIds.add(op.signatureGadget.id);

      const sel = createDefaultOperatorSelection(id);
      expect(sel.operatorId).toBe(id);
      expect(WEAPONS[sel.primaryLoadout.weaponId]).toBeDefined();
    }
    // Every operator has a unique signature gadget
    expect(sigIds.size).toBe(12);
  });

  it('routes PortalAcousticGraph through doors/walls and immediately drops occlusion & lifts low-pass cutoff on breach', () => {
    const graph = createFiringRangeAcousticGraph();
    const srcInSiteA: [number, number, number] = [11.0, 1.2, -21.0];
    const listenerInEntry: [number, number, number] = [6.8, 1.5, -21.0];

    // Before breach: soft_wall_breach is sealed (0.0), so sound wraps through corridor corners with heavy acoustic muffling
    const sealed = graph.solvePropagation(srcInSiteA, listenerInEntry, 36);
    expect(sealed.sourceRoomId).toBe('kh_site_a');
    expect(sealed.listenerRoomId).toBe('kh_entry');
    expect(sealed.routedDistanceM).toBeGreaterThan(12.0);
    expect(sealed.entryPortalId).not.toBe('portal_soft_wall_breach');
    expect(sealed.occlusion).toBeGreaterThan(0.45);
    expect(sealed.lowpassCutoffHz).toBeLessThan(5500);

    // Bullet holes partially open the wall (0.18) -> still occluded relative to full breach
    graph.setPortalOpenness('portal_soft_wall_breach', 0.18);
    const bulletHole = graph.solvePropagation(srcInSiteA, listenerInEntry, 36);

    // Full rotation/breach hole opens portal_soft_wall_breach to 1.0 -> sound snaps straight through the breach hole!
    graph.setPortalOpenness('portal_soft_wall_breach', 1.0);
    const breached = graph.solvePropagation(srcInSiteA, listenerInEntry, 36);

    expect(breached.entryPortalId).toBe('portal_soft_wall_breach');
    expect(breached.routedDistanceM).toBeLessThan(sealed.routedDistanceM - 8.0);
    expect(breached.occlusion).toBeLessThan(0.15);
    expect(breached.lowpassCutoffHz).toBeGreaterThan(12000);
    expect(breached.gain).toBeGreaterThan(sealed.gain);
    expect(breached.gain).toBeGreaterThan(bulletHole.gain);
  });

  it('executes full 5v5 Bomb match lifecycle: Operator Select -> Prep -> Action -> Plant -> Post-Plant -> Killcam -> Side Swap -> Match Victory', () => {
    const phases: string[] = [];
    let killcamStarts = 0;

    const rm = new TacticalRoundManager({
      onPhaseChanged: (p) => phases.push(p),
      onStartKillcam: () => {
        killcamStarts += 1;
      },
    });
    const siteA = new Vector3(11.8, 0.02, -22.8);
    rm.setBombSites([
      { id: 'A', label: 'SITE A', callout: 'BREACH ROOM', center: siteA, radiusM: 2.8, discovered: false },
    ]);

    rm.startMatch('bomb_5v5', { localTeam: 'attacker', roundsToWin: 4, sideSwapAfterRound: 3 });
    expect(rm.getPhase()).toBe('operator_select');

    // Round 1: Operator Select -> Prep -> Action -> 7s Plant -> Post-Plant -> Defuser Disarm (DEF wins 0-1)
    expect(rm.confirmOperatorReady()).toBe(true);
    expect(rm.getPhase()).toBe('prep_phase');
    expect(rm.skipCurrentPhaseTimer()).toBe(true);
    expect(rm.getPhase()).toBe('action_phase');

    // Hold interact inside Bomb Site A for 7.1s -> completes defuser plant!
    for (let i = 0; i < 71; i++) {
      rm.update(0.1, siteA, true);
    }
    expect(rm.getPhase()).toBe('post_plant');
    expect(rm.getSnapshot().defuser.planted).toBe(true);

    // Force disarm -> Defenders win Round 1 -> enters round_end_killcam!
    expect(rm.forceDisarmDefuser()).toBe(true);
    expect(rm.getPhase()).toBe('round_end_killcam');
    expect(killcamStarts).toBe(1);
    expect(rm.getSnapshot().defenderScore).toBe(1);

    // Round 2 & Round 3: Attackers win via elimination -> after Round 3 triggers SIDE SWAP!
    rm.skipCurrentPhaseTimer(); // -> operator_select R2
    expect(rm.getSnapshot().roundNumber).toBe(2);
    rm.confirmOperatorReady();
    rm.skipCurrentPhaseTimer(); // -> action_phase R2
    rm.concludeRound('attacker', 'DEFENDERS ELIMINATED');
    rm.skipCurrentPhaseTimer(); // -> operator_select R3

    expect(rm.getSnapshot().roundNumber).toBe(3);
    rm.confirmOperatorReady();
    rm.skipCurrentPhaseTimer(); // -> action_phase R3
    rm.concludeRound('attacker', 'DEFUSER COMPLETE');
    expect(rm.getSnapshot().attackerScore).toBe(2);
    expect(rm.getSnapshot().defenderScore).toBe(1);

    // Finishing Round 3 Killcam triggers Side Swap!
    rm.skipCurrentPhaseTimer();
    expect(rm.getPhase()).toBe('side_swap');
    expect(rm.getSnapshot().sidesSwapped).toBe(true);
    expect(rm.getLocalTeam()).toBe('defender');
    // Score labels swapped cleanly so your squad keeps its 2 wins (now DEF=2, ATK=1)
    expect(rm.getSnapshot().defenderScore).toBe(2);
    expect(rm.getSnapshot().attackerScore).toBe(1);

    // Round 4 & Round 5: Defenders win 2 more -> Match Victory at 4 wins!
    rm.skipCurrentPhaseTimer(); // -> operator_select R4
    rm.confirmOperatorReady();
    rm.skipCurrentPhaseTimer();
    rm.concludeRound('defender', 'TIME EXPIRED');
    rm.skipCurrentPhaseTimer(); // -> operator_select R5

    rm.confirmOperatorReady();
    rm.skipCurrentPhaseTimer();
    rm.concludeRound('defender', 'ATTACKERS ELIMINATED');
    rm.skipCurrentPhaseTimer(); // -> match_victory!

    expect(rm.getPhase()).toBe('match_victory');
    expect(rm.getSnapshot().matchWinner).toBe('defender');
    expect(rm.getSnapshot().defenderScore).toBe(4);
    expect(phases).toContain('side_swap');
    expect(phases).toContain('match_victory');
  });

  it('records 15 Hz zero-GC Killcam frames and smoothly interpolates playback over 5 seconds', () => {
    const kc = new KillcamSystem();
    for (let i = 0; i < 360; i++) {
      // 6 seconds @ 60 Hz
      kc.recordTick(
        1 / 60,
        new Vector3(i * 0.01, 1.62, -2.0),
        i * 0.002,
        0.05,
        i > 240 ? 1.0 : 0.0,
        i > 340,
        'm4_cqb',
      );
    }
    expect(kc.getSnapshot().recordedFrameCount).toBe(90);

    const started = kc.startPlayback(
      {
        killerCallsign: 'VULCAN',
        victimCallsign: 'VOLT',
        weaponName: 'M4-CQB',
        hitZone: 'head',
        distanceM: 14.5,
        wallbang: true,
        roundReason: 'DEFENDERS ELIMINATED',
      },
      5.0,
    );
    expect(started).toBe(true);
    expect(kc.isPlaying()).toBe(true);
    expect(kc.getSnapshot().sampleRateHz).toBe(15);
    expect(kc.getSnapshot().metadata?.wallbang).toBe(true);
  });
});
