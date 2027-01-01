import { describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import {
  TeamBlackboard,
  assignTacticalRolesForTeam,
  computeCompensatedUtility,
  inverseLerp01,
} from '../src/ai/teamBlackboard';
import {
  ClientPredictionBuffer,
  DEFAULT_INTERP_DELAY_MS,
  EntityInterpolator,
  LagCompensationHistory,
  MAX_REWIND_MS,
} from '../src/net/lagCompensation';
import { generateRoomCode, normalizeRoomCode } from '../src/net/p2pSession';

describe('Milestone 6 — Tactical AI TeamBlackboard & Utility Scoring', () => {
  it('enforces decaying enemy intel so AI never wallhacks indefinitely', () => {
    const bb = new TeamBlackboard('defender');
    bb.resetForRound('A');
    bb.reportEnemySighting('atk_0', new Vector3(4, 0, -2), 'visual');

    expect(bb.getFreshEnemyIntel().length).toBe(1);
    expect(bb.getFreshEnemyIntel()[0].confidence).toBeCloseTo(1.0, 2);

    bb.tick(4.5);
    expect(bb.getFreshEnemyIntel().length).toBe(1);
    expect(bb.getFreshEnemyIntel()[0].confidence).toBeCloseTo(0.5, 1);

    bb.tick(5.0);
    expect(bb.getFreshEnemyIntel().length).toBe(0);
  });

  it('coordinates exclusive reinforcement claims, rotation hole claims, and buddy refrag windows', () => {
    const bb = new TeamBlackboard('defender');
    bb.resetForRound('A');

    expect(bb.tryClaimReinforceWall('wall_1', 'def_1')).toBe(true);
    expect(bb.tryClaimReinforceWall('wall_1', 'def_2')).toBe(false);
    expect(bb.tryClaimReinforceWall('wall_1', 'def_1')).toBe(true);

    bb.postRefragAlert('def_1', new Vector3(1, 0, 1), 'atk_2', new Vector3(5, 0, 1));
    const activeRefrag = bb.getActiveRefragAlert(new Vector3(3, 0, 2), 12.0, 6.0);
    expect(activeRefrag).not.toBeNull();
    expect(activeRefrag!.killerId).toBe('atk_2');

    // Refrag alert expires after 6.5s so bots don't tunnel-vision stale deaths
    bb.tick(7.0);
    expect(bb.getActiveRefragAlert(new Vector3(3, 0, 2), 12.0, 6.0)).toBeNull();
  });

  it('assigns balanced paired Attacker and Anchor/Roamer Defender roles', () => {
    const atkMap = assignTacticalRolesForTeam('attacker', ['a0', 'a1', 'a2', 'a3', 'a4']);
    const defMap = assignTacticalRolesForTeam('defender', ['d0', 'd1', 'd2', 'd3', 'd4']);
    expect(Array.from(atkMap.values())).toEqual([
      'pair_1_lead',
      'pair_1_refrag',
      'pair_2_lead',
      'pair_2_refrag',
      'flank_support',
    ]);
    expect(Array.from(defMap.values())).toEqual([
      'anchor_a',
      'anchor_b',
      'roamer_1',
      'anchor_flex',
      'roamer_2',
    ]);
  });

  it('computes GDC-2015 compensated multiplicative utility with strict zero veto', () => {
    expect(computeCompensatedUtility([0.9, 0.0, 0.9])).toBe(0);
    const high = computeCompensatedUtility([0.85, 0.85, 0.85]);
    const mid = computeCompensatedUtility([0.55, 0.55, 0.55]);
    expect(high).toBeGreaterThan(mid);
    expect(high).toBeLessThanOrEqual(1);
    expect(inverseLerp01(10, 0, 20)).toBeCloseTo(0.5, 4);
  });
});

describe('Milestone 6 — Host-Authoritative Lag Compensation, Prediction & Interpolation', () => {
  it('rewinds moving target accurately for 120ms RTT client shots and lands 1-shot headshot', () => {
    const lc = new LagCompensationHistory();
    // Target strafes linearly from X = 0m to X = 4.0m over t = 1000ms..1400ms (10 m/s) at Z = -8m
    for (let t = 1000; t <= 1400; t += 20) {
      const progress = (t - 1000) / 400;
      lc.recordPose('target_1', {
        timestampMs: t,
        footX: progress * 4.0,
        footY: 0,
        footZ: -8.0,
        yawRad: 0,
        pitchRad: 0,
        crouched: false,
        prone: false,
        leanDir: 0,
        alive: true,
      });
    }

    // At nowMs = 1400ms, target is currently at X = 4.0m.
    // Shooter with 120ms RTT + 85ms interp sees target at t = 1400 - (60 + 85) = 1255ms -> X = 2.55m!
    const expectedPastX = ((1255 - 1000) / 400) * 4.0;
    const dx = expectedPastX - 0;
    const dy = 1.62 - 1.62;
    const dz = -8.0 - 0;
    const len = Math.hypot(dx, dy, dz);

    const hitRes = lc.evaluateRewoundShot({
      rayOrigin: [0, 1.62, 0],
      rayDir: [dx / len, dy / len, dz / len],
      maxDistM: 20,
      targetId: 'target_1',
      shooterRttMs: 120,
      interpDelayMs: DEFAULT_INTERP_DELAY_MS,
      nowMs: 1400,
    });

    expect(hitRes.hit).toBe(true);
    expect(hitRes.zone).toBe('head');
    expect(hitRes.rewoundMs).toBeCloseTo(145, 1);
    expect(hitRes.clamped).toBe(false);

    // Same shot with wall occlusion 3m in front of target must NOT hit through cover!
    const occluded = lc.evaluateRewoundShot({
      rayOrigin: [0, 1.62, 0],
      rayDir: [dx / len, dy / len, dz / len],
      maxDistM: 3.0,
      targetId: 'target_1',
      shooterRttMs: 120,
      interpDelayMs: DEFAULT_INTERP_DELAY_MS,
      nowMs: 1400,
    });
    expect(occluded.hit).toBe(false);
  });

  it('strictly clamps lag-compensation rewind to 250ms to tame high-ping peeker advantage', () => {
    const lc = new LagCompensationHistory();
    for (let t = 1000; t <= 1500; t += 25) {
      const progress = (t - 1000) / 500;
      lc.recordPose('peeker_victim', {
        timestampMs: t,
        footX: progress * 5.0,
        footY: 0,
        footZ: -8.0,
        yawRad: 0,
        pitchRad: 0,
        crouched: false,
        prone: false,
        leanDir: 0,
        alive: true,
      });
    }

    // High-ping client (800ms RTT -> 485ms requested) shoots at stale X=0.15m from 485ms ago.
    // Because rewind is strictly capped at 250ms (t=1250ms -> X=2.5m), stale shot MUST MISS!
    const dirLen = Math.hypot(0.15, 0, -8.0);
    const clampedRes = lc.evaluateRewoundShot({
      rayOrigin: [0, 1.62, 0],
      rayDir: [0.15 / dirLen, 0, -8.0 / dirLen],
      maxDistM: 20,
      targetId: 'peeker_victim',
      shooterRttMs: 800,
      interpDelayMs: DEFAULT_INTERP_DELAY_MS,
      nowMs: 1500,
    });

    expect(clampedRes.clamped).toBe(true);
    expect(clampedRes.rewoundMs).toBe(MAX_REWIND_MS);
    expect(clampedRes.requestedRewindMs).toBeGreaterThan(MAX_REWIND_MS);
    expect(clampedRes.hit).toBe(false);
  });

  it('reconciles client prediction smoothly for minor drift and hard-snaps major divergence', () => {
    const pred = new ClientPredictionBuffer();
    const s1 = pred.recordPredictedState(100, 1.0, 0, 2.0, 0);
    const s2 = pred.recordPredictedState(150, 2.0, 0, 2.0, 0);
    const s3 = pred.recordPredictedState(200, 3.0, 0, 2.0, 0);

    const noDrift = pred.reconcile(s1, 1.02, 0, 2.01);
    expect(noDrift.smoothBlend).toBe(false);
    expect(noDrift.snapped).toBe(false);

    const minorDrift = pred.reconcile(s2, 2.5, 0, 2.0);
    expect(minorDrift.smoothBlend).toBe(true);
    expect(minorDrift.snapped).toBe(false);
    expect(minorDrift.correction[0]).toBeCloseTo(0.175, 2);

    const majorDrift = pred.reconcile(s3, 6.0, 0, 2.0);
    expect(majorDrift.snapped).toBe(true);
    expect(majorDrift.errorDistM).toBeGreaterThan(1.5);
  });

  it('interpolates remote entities smoothly with shortest-arc yaw wraparound', () => {
    const interp = new EntityInterpolator(80);
    interp.pushSnapshot('peer_b', {
      serverTimeMs: 1000,
      x: 0,
      y: 0,
      z: 0,
      yawRad: Math.PI - 0.1,
      pitchRad: 0,
      crouched: false,
      prone: false,
      leanDir: 0,
      alive: true,
      hp: 110,
      animState: 'walk',
    });
    interp.pushSnapshot('peer_b', {
      serverTimeMs: 1100,
      x: 2,
      y: 0,
      z: -4,
      yawRad: -Math.PI + 0.1,
      pitchRad: 0,
      crouched: false,
      prone: false,
      leanDir: 0,
      alive: true,
      hp: 110,
      animState: 'walk',
    });

    // At now=1130ms -> renderTime=1050ms -> exact midpoint t=0.5
    const mid = interp.sample('peer_b', 1130)!;
    expect(mid).not.toBeNull();
    expect(mid.x).toBeCloseTo(1.0, 2);
    expect(mid.z).toBeCloseTo(-2.0, 2);
    // Shortest-arc wrap across +-PI lands at +-PI (|yaw| ~= PI), NOT 0!
    expect(Math.abs(mid.yawRad)).toBeCloseTo(Math.PI, 1);
  });

  it('generates and normalizes shareable STRK-XXXX room codes cleanly', () => {
    const code = generateRoomCode();
    expect(code).toMatch(/^STRK-[A-Z0-9]{4}$/);
    expect(normalizeRoomCode('ab12')).toBe('STRK-AB12');
    expect(normalizeRoomCode('strk-9x7z')).toBe('STRK-9X7Z');
  });
});

import { TacticalRoundManager } from '../src/match/roundManager';

describe('Milestone 6 — Training Grounds 1v14 Roster & P2P 1v1 Elimination State Machine', () => {
  it('builds exact 1v14 Training Grounds roster (th_def_0..13), tracks K/D, and ends cleanly on operator death', () => {
    const rm = new TacticalRoundManager();
    rm.startMatch('training_grounds', { localTeam: 'attacker' });
    const startSnap = rm.getSnapshot();
    expect(startSnap.mode).toBe('training_grounds');
    expect(startSnap.phase).toBe('action_phase');
    expect(startSnap.hostilesRemaining).toBe(14);
    expect(startSnap.roster.filter((r) => r.team === 'attacker').length).toBe(1);
    expect(startSnap.roster.filter((r) => r.team === 'defender').length).toBe(14);
    expect(startSnap.roster.some((r) => r.slotId === 'th_def_0')).toBe(true);
    expect(startSnap.roster.some((r) => r.slotId === 'th_def_13')).toBe(true);

    rm.recordElimination({
      killerCallsign: 'VULCAN',
      killerTeam: 'attacker',
      victimSlotId: 'th_def_0',
      victimCallsign: startSnap.roster.find((r) => r.slotId === 'th_def_0')!.callsign,
      victimTeam: 'defender',
      weaponName: 'M4-CQB',
      headshot: true,
      wallbang: false,
      distanceM: 6.4,
    });

    const midSnap = rm.getSnapshot();
    expect(midSnap.hostilesRemaining).toBe(13);
    expect(midSnap.attackerScore).toBe(1);
    expect(midSnap.roster.find((r) => r.isLocalPlayer)?.kills).toBe(1);
    expect(midSnap.roster.find((r) => r.slotId === 'th_def_0')?.deaths).toBe(1);
    expect(midSnap.roster.find((r) => r.slotId === 'th_def_0')?.alive).toBe(false);

    rm.applyDamageToLocalPlayer(200, {
      killerCallsign: 'VOLT',
      killerTeam: 'defender',
      weaponName: 'MP7-SD',
      bypassDamageReduction: true,
    });
    const endSnap = rm.getSnapshot();
    expect(endSnap.phase).toBe('match_victory');
    expect(endSnap.matchWinner).toBe('defender');
    expect(endSnap.hostilesRemaining).toBe(13);
    expect(endSnap.lastLocalKillerCallsign).toBe('VOLT');
  });

  it('ends a 1v1 customTeamCounts P2P Bomb round cleanly with zero softlock and syncs roster/killfeed to Client', () => {
    const hostRm = new TacticalRoundManager();
    hostRm.startMatch('bomb_5v5', {
      localTeam: 'attacker',
      customTeamCounts: { attackers: 1, defenders: 1 },
    });
    hostRm.confirmOperatorReady();
    hostRm.skipCurrentPhaseTimer(); // -> action_phase
    expect(hostRm.getSnapshot().roster.length).toBe(2);

    const clientRm = new TacticalRoundManager();
    clientRm.startMatch('bomb_5v5', {
      localTeam: 'defender',
      customTeamCounts: { attackers: 1, defenders: 1 },
    });
    clientRm.confirmOperatorReady();
    clientRm.skipCurrentPhaseTimer();

    hostRm.applyDamageToLocalPlayer(180, {
      killerCallsign: 'VOLT',
      killerTeam: 'defender',
      weaponName: 'MP7-SD',
      headshot: true,
      distanceM: 4.2,
      bypassDamageReduction: true,
    });

    const hostSnap = hostRm.getSnapshot();
    expect(hostSnap.phase).toBe('round_end_killcam');
    expect(hostSnap.roundWinner).toBe('defender');
    expect(hostSnap.defenderScore).toBe(1);
    expect(hostSnap.roster.find((r) => r.slotId === 'atk_0')?.alive).toBe(false);

    clientRm.syncAuthoritativeNetworkState({
      phase: hostSnap.phase,
      roundNumber: hostSnap.roundNumber,
      attackerScore: hostSnap.attackerScore,
      defenderScore: hostSnap.defenderScore,
      phaseTimeRemainingSec: hostSnap.phaseTimeRemainingSec,
      defuserPlanted: hostSnap.defuser.planted,
      defuserSite: hostSnap.defuser.plantedSite,
      defuserPos: hostSnap.defuser.plantedPosition,
      roster: hostSnap.roster.map((r) => ({
        slotId: r.slotId,
        hp: r.hp,
        alive: r.alive,
        kills: r.kills,
        deaths: r.deaths,
        assists: r.assists,
      })),
      killfeed: hostSnap.killfeed.map((k) => ({
        killer: k.killer,
        killerTeam: k.killerTeam,
        victim: k.victim,
        victimTeam: k.victimTeam,
        weaponName: k.weaponName,
        headshot: k.headshot,
        wallbang: k.wallbang,
      })),
    });

    const clientSnap = clientRm.getSnapshot();
    expect(clientSnap.phase).toBe('round_end_killcam');
    expect(clientSnap.defenderScore).toBe(1);
    expect(clientSnap.roster.find((r) => r.slotId === 'atk_0')?.alive).toBe(false);
    expect(clientSnap.killfeed.length).toBeGreaterThanOrEqual(1);
  });

  it('prevents same-team Co-Op P2P slotId collision so Host death (atk_0) never locks out living Client (atk_1), triggers Round 2 onRoundReset, and propagates matchWinner', () => {
    let clientRoundResets = 0;
    const clientRm = new TacticalRoundManager({
      onRoundReset: () => {
        clientRoundResets += 1;
      },
    });
    clientRm.startMatch('training_grounds', {
      localTeam: 'attacker',
      localSlotId: 'atk_1',
      customTeamCounts: { attackers: 2, defenders: 8 },
    });
    expect(clientRoundResets).toBe(1);
    expect(clientRm.getLocalSlot()?.slotId).toBe('atk_1');
    expect(clientRm.isLocalPlayerAlive()).toBe(true);

    // Host (atk_0) dies — Client (atk_1) MUST remain alive and unaffected!
    clientRm.syncAuthoritativeNetworkState({
      phase: 'action_phase',
      roundNumber: 1,
      attackerScore: 2,
      defenderScore: 0,
      phaseTimeRemainingSec: 210,
      defuserPlanted: false,
      defuserSite: null,
      defuserPos: null,
      roster: [
        { slotId: 'atk_0', team: 'attacker', callsign: 'VULCAN', hp: 0, alive: false, kills: 1, deaths: 1, assists: 0 },
        { slotId: 'atk_1', team: 'attacker', callsign: 'HAMMER', hp: 110, alive: true, kills: 1, deaths: 0, assists: 0 },
      ],
    });
    expect(clientRm.getLocalSlot()?.slotId).toBe('atk_1');
    expect(clientRm.isLocalPlayerAlive()).toBe(true);
    expect(clientRm.getSnapshot().roster.find((r) => r.slotId === 'atk_0')?.alive).toBe(false);

    // Host advances to Round 2 -> Client MUST invoke onRoundReset!
    clientRm.syncAuthoritativeNetworkState({
      phase: 'operator_select',
      roundNumber: 2,
      attackerScore: 1,
      defenderScore: 0,
      phaseTimeRemainingSec: 18,
      defuserPlanted: false,
      defuserSite: null,
      defuserPos: null,
      roundWinner: 'attacker',
      matchWinner: null,
    });
    expect(clientRoundResets).toBe(2);
    expect(clientRm.getSnapshot().roundNumber).toBe(2);

    // Host declares Defender match_victory -> Client must receive exact matchWinner='defender' (not default attacker!)
    clientRm.syncAuthoritativeNetworkState({
      phase: 'match_victory',
      roundNumber: 2,
      attackerScore: 1,
      defenderScore: 4,
      phaseTimeRemainingSec: 0,
      defuserPlanted: false,
      defuserSite: null,
      defuserPos: null,
      roundWinner: 'defender',
      matchWinner: 'defender',
    });
    expect(clientRm.getSnapshot().matchWinner).toBe('defender');
  });

  it('starts synchronized remote Killcam playback cleanly with valid killer/victim metadata', async () => {
    const { KillcamSystem } = await import('../src/match/killcam');
    const kc = new KillcamSystem();
    const ok = kc.startRemotePlayback(
      {
        killerCallsign: 'VOLT',
        victimCallsign: 'VULCAN',
        weaponName: 'MP7A2',
        hitZone: 'head',
        wallbang: false,
        distanceM: 4.1,
        roundReason: 'TEAM ELIMINATED',
      },
      [-1.9, 0, -4.4],
      [1.9, 0, -5.5],
      'mp7_sd',
    );
    expect(ok).toBe(true);
    expect(kc.isPlaying()).toBe(true);
    const snap = kc.getSnapshot();
    expect(snap.active).toBe(true);
    expect(snap.metadata?.killerCallsign).toBe('VOLT');
    expect(snap.metadata?.victimCallsign).toBe('VULCAN');
    expect(snap.metadata?.hitZone).toBe('head');
  });

  it('flips all P2P member teams, canonical slotIds, and operators atomically on Halftime Side Swap', async () => {
    const { P2pSessionManager } = await import('../src/net/p2pSession');
    const session = new P2pSessionManager({ onPacket: () => {} });
    session.createRoom(
      { callsign: 'VULCAN', team: 'attacker', operatorId: 'vulcan' },
      { transport: 'local_webrtc', config: { mode: 'bomb_5v5', mapId: 'suburban_compound', sitePairIndex: 0, fillWithBots: true } },
    );
    // Inject a second peer member on Defender side and assign canonical slotIds via launch packet helper
    const membersMap = (session as unknown as { members: Map<string, any> }).members;
    const hostId = session.getLocalPeerId();
    membersMap.get(hostId).slotId = 'atk_0';
    membersMap.set('peer_client', {
      peerId: 'peer_client',
      slotId: 'def_0',
      callsign: 'VOLT',
      team: 'defender',
      operatorId: 'volt',
      isHost: false,
      ready: true,
      rttMs: 24,
    });

    session.swapAllMemberTeams();
    const afterHost = session.getMembers().find((m) => m.peerId === hostId)!;
    const afterClient = session.getMembers().find((m) => m.peerId === 'peer_client')!;
    expect(afterHost.team).toBe('defender');
    expect(afterHost.slotId).toBe('def_0');
    expect(afterHost.operatorId).toBe('volt');
    expect(afterClient.team).toBe('attacker');
    expect(afterClient.slotId).toBe('atk_0');
    expect(afterClient.operatorId).toBe('vulcan');
    session.leaveRoom();
  });

  it('always spawns PvE Training Grounds hostiles even when P2P fillWithBots is unchecked', async () => {
    const { shouldSpawnBotsForMatch } = await import('../src/net/p2pSession');
    expect(shouldSpawnBotsForMatch('training_grounds', true, false)).toBe(true);
    expect(shouldSpawnBotsForMatch('training_grounds', true, true)).toBe(true);
    expect(shouldSpawnBotsForMatch('bomb_5v5', true, false)).toBe(false);
    expect(shouldSpawnBotsForMatch('tdm', true, false)).toBe(false);
    expect(shouldSpawnBotsForMatch('bomb_5v5', false, false)).toBe(true);
    expect(shouldSpawnBotsForMatch('sandbox', false, true)).toBe(false);
  });

  it('reserves exact canonical slotIds for same-team P2P peers so Client never spawns a duplicate ghost bot', async () => {
    const { computeReservedHumanSlotIds } = await import('../src/net/p2pSession');
    // Same-team P2P (Host = atk_0, Client = atk_1)
    const reserved = computeReservedHumanSlotIds(
      'atk_1',
      [
        { peerId: 'host', team: 'attacker', slotId: 'atk_0' },
        { peerId: 'client', team: 'attacker', slotId: 'atk_1' },
      ],
      'client',
    );
    expect(Array.from(reserved).sort()).toEqual(['atk_0', 'atk_1']);

    // Fallback when remote member has no explicit slotId still finds lowest unreserved slot (atk_0)
    const fallbackReserved = computeReservedHumanSlotIds(
      'atk_1',
      [
        { peerId: 'host', team: 'attacker' },
        { peerId: 'client', team: 'attacker', slotId: 'atk_1' },
      ],
      'client',
    );
    expect(Array.from(fallbackReserved).sort()).toEqual(['atk_0', 'atk_1']);
  });

  it('reaches full 250ms lag-compensation rewind cap without artificial 210ms RTT pre-clamping', () => {
    const history = new LagCompensationHistory();
    const mid = history.computeEffectiveRewindMs(300, 85);
    expect(mid.clamped).toBe(false);
    expect(mid.rewindMs).toBe(235);

    const high = history.computeEffectiveRewindMs(380, 85);
    expect(high.clamped).toBe(true);
    expect(high.rewindMs).toBe(250);
  });

  it('flips localSlotId on Halftime Side Swap so Round 4+ damage, healing, and isLocalPlayer stay intact', async () => {
    const { TacticalRoundManager } = await import('../src/match/roundManager');
    const rm = new TacticalRoundManager();
    rm.startMatch('bomb_5v5', { localTeam: 'defender' });
    expect(rm.getLocalSlot()?.slotId).toBe('def_0');

    // Play Rounds 1, 2, 3 -> Halftime Side Swap after Round 3
    for (let r = 1; r <= 3; r++) {
      rm.confirmOperatorReady();
      rm.skipCurrentPhaseTimer(); // prep -> action
      rm.concludeRound('defender', 'SITE DEFENDED');
      rm.skipCurrentPhaseTimer(); // killcam -> next round or side_swap
    }

    const swapSnap = rm.getSnapshot();
    expect(swapSnap.phase).toBe('side_swap');
    expect(swapSnap.roundNumber).toBe(4);
    expect(swapSnap.localPlayerTeam).toBe('attacker');
    const localAfterSwap = rm.getLocalSlot();
    expect(localAfterSwap).toBeDefined();
    expect(localAfterSwap?.isLocalPlayer).toBe(true);
    expect(localAfterSwap?.slotId).toBe('atk_0');
    expect(localAfterSwap?.team).toBe('attacker');

    // Advance into Round 4 Action and verify damage & healing still target local player cleanly!
    rm.skipCurrentPhaseTimer(); // side_swap -> operator_select
    rm.confirmOperatorReady(); // -> prep
    rm.skipCurrentPhaseTimer(); // -> action
    const hpBefore = rm.getLocalSlot()!.hp;
    const dmgRes = rm.applyDamageToLocalPlayer(40, {
      killerCallsign: 'VOLT',
      killerTeam: 'defender',
      weaponName: 'MP7A2',
      bypassDamageReduction: true,
    });
    expect(dmgRes.alive).toBe(true);
    expect(dmgRes.hp).toBe(hpBefore - 40);
    const healed = rm.healLocalPlayer(25);
    expect(healed).toBe(hpBefore - 15);
    expect(rm.getLocalSlot()!.hp).toBe(hpBefore - 15);
  });

  it('interpolates bot staircase elevation strictly proportional to horizontal progress (prevents mid-stair levitation)', async () => {
    const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine');
    const { Scene } = await import('@babylonjs/core/scene');
    const { TacticalBotController } = await import('../src/ai/tacticalBotController');

    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const bot = new TacticalBotController(scene, undefined, {
      slotId: 'atk_1',
      team: 'attacker',
      operatorId: 'vulcan',
      role: 'pair_1_lead',
      spawnPos: new Vector3(0, 0, 0),
      spawnYawRad: 0,
    });

    const rampStart = new Vector3(0, 0, 0);
    const rampEnd = new Vector3(0, 3.2, -7.0);
    bot.setPath([rampStart, rampEnd], rampEnd);

    // Walk along the 7.0m staircase at 3.5 m/s in 1/60s steps and assert footPos.y tracks linear slope within 0.05m
    let maxSlopeErrorM = 0;
    let steps = 0;
    while (steps < 180) {
      const arrived = bot.stepLocomotion(1 / 60, 3.5, 0, 0, true);
      steps += 1;
      if (arrived) break;
      const progress = Math.min(1, Math.max(0, -bot.footPos.z / 7.0));
      const expectedY = progress * 3.2;
      maxSlopeErrorM = Math.max(maxSlopeErrorM, Math.abs(bot.footPos.y - expectedY));
    }

    expect(maxSlopeErrorM).toBeLessThan(0.05);
    expect(bot.footPos.y).toBeCloseTo(3.2, 2);

    bot.dispose();
    scene.dispose();
    engine.dispose();
  });

  it('enforces full 3.5s TDM respawn lockstep for remote P2P slots on Host and triggers Client onLocalRespawn on revival', async () => {
    const { TacticalRoundManager } = await import('../src/match/roundManager');

    // Host side: remote peer def_0 is eliminated in TDM -> must stay dead for 3.4s, then respawn at 3.5s
    const respawnedSlots: string[] = [];
    const hostRm = new TacticalRoundManager({
      onRemoteSlotRespawned: (slotId) => respawnedSlots.push(slotId),
    });
    hostRm.startMatch('tdm', {
      localTeam: 'attacker',
      localSlotId: 'atk_0',
      customTeamCounts: { attackers: 1, defenders: 1 },
    });

    hostRm.recordElimination({
      killerCallsign: 'VULCAN',
      killerTeam: 'attacker',
      victimSlotId: 'def_0',
      victimCallsign: 'VOLT',
      victimTeam: 'defender',
      weaponName: 'M4-CQB',
      headshot: true,
      wallbang: false,
      distanceM: 6.5,
    });

    // Immediately after elimination (0ms & 50ms snapshot), remote slot MUST remain dead (alive=false, hp=0)
    const defAfterKill = hostRm.getSnapshot().roster.find((r) => r.slotId === 'def_0')!;
    expect(defAfterKill.alive).toBe(false);
    expect(defAfterKill.hp).toBe(0);
    expect(respawnedSlots).toEqual([]);

    hostRm.update(TacticalRoundManager.TDM_RESPAWN_SEC - 0.1, new Vector3(0, 0, 0), false);
    expect(hostRm.getSnapshot().roster.find((r) => r.slotId === 'def_0')!.alive).toBe(false);
    expect(respawnedSlots).toEqual([]);

    // At TDM_RESPAWN_SEC total elapsed, Host respawns def_0 cleanly
    hostRm.update(0.15, new Vector3(0, 0, 0), false);
    const defAfterRespawn = hostRm.getSnapshot().roster.find((r) => r.slotId === 'def_0')!;
    expect(defAfterRespawn.alive).toBe(true);
    expect(defAfterRespawn.hp).toBe(defAfterRespawn.maxHp);
    expect(respawnedSlots).toEqual(['def_0']);

    // Client side: syncing alive true -> false starts 3.5s respawn countdown; false -> true fires onLocalRespawn
    let clientRespawnEvents = 0;
    const clientRm = new TacticalRoundManager({
      onLocalRespawn: () => {
        clientRespawnEvents += 1;
      },
    });
    clientRm.startMatch('tdm', {
      localTeam: 'defender',
      localSlotId: 'def_0',
      customTeamCounts: { attackers: 1, defenders: 1 },
    });

    clientRm.syncAuthoritativeNetworkState({
      phase: 'action_phase',
      roundNumber: 1,
      attackerScore: 1,
      defenderScore: 0,
      phaseTimeRemainingSec: 295,
      defuserPlanted: false,
      defuserSite: null,
      defuserPos: null,
      roster: [
        { slotId: 'atk_0', team: 'attacker', callsign: 'VULCAN', hp: 110, alive: true, kills: 1, deaths: 0, assists: 0 },
        { slotId: 'def_0', team: 'defender', callsign: 'VOLT', hp: 0, alive: false, kills: 0, deaths: 1, assists: 0 },
      ],
    });
    expect(clientRm.isLocalPlayerAlive()).toBe(false);
    expect(clientRm.getSnapshot().localRespawnTimerSec).toBeGreaterThan(
      TacticalRoundManager.TDM_RESPAWN_SEC - 0.5,
    );
    expect(clientRespawnEvents).toBe(0);

    clientRm.syncAuthoritativeNetworkState({
      phase: 'action_phase',
      roundNumber: 1,
      attackerScore: 1,
      defenderScore: 0,
      phaseTimeRemainingSec: 291.5,
      defuserPlanted: false,
      defuserSite: null,
      defuserPos: null,
      roster: [
        { slotId: 'atk_0', team: 'attacker', callsign: 'VULCAN', hp: 110, alive: true, kills: 1, deaths: 0, assists: 0 },
        { slotId: 'def_0', team: 'defender', callsign: 'VOLT', hp: 100, alive: true, kills: 0, deaths: 1, assists: 0 },
      ],
    });
    expect(clientRm.isLocalPlayerAlive()).toBe(true);
    expect(clientRm.getSnapshot().localRespawnTimerSec).toBe(0);
    expect(clientRespawnEvents).toBe(1);
  });

  it('maintains authoritative P2P ballistics parity for shotgun pellets, rifle 1-shot headshots, suppressor scaling, and drywall wallbang attenuation', async () => {
    const { WEAPONS } = await import('../src/weapons/weaponData');
    const { computeBallisticDamage } = await import('../src/weapons/ballisticsMath');
    const { resolvePenetrationStep } = await import('../src/destruction/materials');

    // Single shotgun pellet headshot at 6m must NOT 1-shot a full-HP 110 HP operator (strict HP-based kill parity)
    const pelletHeadDmg = computeBallisticDamage(WEAPONS.m870_breach, 6, 'head', { barrel: 'standard' }, 1.0);
    expect(pelletHeadDmg).toBeLessThan(100);
    expect(110 - pelletHeadDmg).toBeGreaterThan(0);

    // Rifle headshot must still deal > 1000 DMG (authentic 1-shot headshot!)
    const rifleHeadDmg = computeBallisticDamage(WEAPONS.m4_cqb, 12, 'head', { barrel: 'standard' }, 1.0);
    expect(rifleHeadDmg).toBeGreaterThan(1000);

    // Suppressor barrel reduces base damage vs standard barrel
    const rifleStdTorso = computeBallisticDamage(WEAPONS.m4_cqb, 12, 'torso', { barrel: 'standard' }, 1.0);
    const rifleSupTorso = computeBallisticDamage(WEAPONS.m4_cqb, 12, 'torso', { barrel: 'suppressor' }, 1.0);
    expect(rifleSupTorso).toBeLessThan(rifleStdTorso);

    // Multi-surface drywall wallbang (front + back sheet = 2 drywall piercings) attenuates damage authentically
    const step1 = resolvePenetrationStep(1.0, 1.0, 'drywall_sheet');
    expect(step1.continues).toBe(true);
    const step2 = resolvePenetrationStep(step1.nextPenPower, step1.nextDamageMult, 'drywall_sheet');
    expect(step2.continues).toBe(true);
    expect(step2.nextDamageMult).toBeCloseTo(0.7225, 3);
    const wallbangTorso = computeBallisticDamage(WEAPONS.m4_cqb, 12, 'torso', { barrel: 'standard' }, step2.nextDamageMult);
    expect(wallbangTorso).toBeLessThan(rifleStdTorso);
    expect(wallbangTorso).toBeGreaterThan(20);

    // Concrete wall must stop rounds completely
    const concreteStep = resolvePenetrationStep(1.0, 1.0, 'concrete');
    expect(concreteStep.continues).toBe(false);
  });

  it('enforces P2P Client authority: Ready waits for Host, Plant/Disarm emit reliable requests without unilateral mutation, and fatal damage defers Killcam to Host', async () => {
    const { TacticalRoundManager } = await import('../src/match/roundManager');

    const plantRequests: Array<{ siteId: 'A' | 'B'; pos: Vector3 }> = [];
    const disarmRequests: Vector3[] = [];
    let localKillcamsStarted = 0;

    const clientRm = new TacticalRoundManager({
      onClientRequestDefuserPlant: (siteId, pos) => plantRequests.push({ siteId, pos: pos.clone() }),
      onClientRequestDefuserDisarm: (pos) => disarmRequests.push(pos.clone()),
      onStartKillcam: () => {
        localKillcamsStarted += 1;
      },
    });
    clientRm.setNetworkClientAuthority(true);
    clientRm.setBombSites([
      { id: 'A', label: 'SITE A', callout: '1F LIVING ROOM', center: new Vector3(0, 0, 0), radiusM: 4.5, discovered: true },
    ]);
    clientRm.startMatch('bomb_5v5', {
      localTeam: 'attacker',
      localSlotId: 'atk_0',
      customTeamCounts: { attackers: 1, defenders: 1 },
    });

    // P1-2: Client clicking Ready during operator_select MUST stay in operator_select with waitingForHostReady=true
    expect(clientRm.getSnapshot().phase).toBe('operator_select');
    clientRm.confirmOperatorReady();
    expect(clientRm.getSnapshot().phase).toBe('operator_select');
    expect(clientRm.getSnapshot().waitingForHostReady).toBe(true);

    // Host advances to action_phase -> waitingForHostReady clears cleanly
    clientRm.syncAuthoritativeNetworkState({
      phase: 'action_phase',
      roundNumber: 1,
      attackerScore: 0,
      defenderScore: 0,
      phaseTimeRemainingSec: 179,
      defuserPlanted: false,
      defuserSite: null,
      defuserPos: null,
    });
    expect(clientRm.getSnapshot().phase).toBe('action_phase');
    expect(clientRm.getSnapshot().waitingForHostReady).toBe(false);

    // P1-1 (Plant): Holding interact for 7.1s inside Site A emits onClientRequestDefuserPlant once WITHOUT mutating phase locally
    for (let i = 0; i < 72; i++) {
      clientRm.update(0.1, new Vector3(0.5, 0, 0.5), true);
    }
    expect(plantRequests.length).toBe(1);
    expect(plantRequests[0].siteId).toBe('A');
    expect(clientRm.getSnapshot().phase).toBe('action_phase');
    expect(clientRm.getSnapshot().defuser.planted).toBe(false);

    // P1-3 (Client victim Killcam deferral): Fatal hit drops local HP/alive without firing local victim-POV onStartKillcam
    const dmgRes = clientRm.applyDamageToLocalPlayer(150, {
      killerCallsign: 'VOLT',
      killerTeam: 'defender',
      weaponName: 'MP7A2',
      headshot: false,
      bypassDamageReduction: true,
    });
    expect(dmgRes.hp).toBe(0);
    expect(dmgRes.alive).toBe(false);
    expect(localKillcamsStarted).toBe(0);
    expect(clientRm.getSnapshot().phase).toBe('action_phase');

    // P1-1 (Disarm): Defender Client holding interact near Host-planted defuser emits onClientRequestDefuserDisarm once
    const defClientRm = new TacticalRoundManager({
      onClientRequestDefuserDisarm: (pos) => disarmRequests.push(pos.clone()),
    });
    defClientRm.setNetworkClientAuthority(true);
    defClientRm.startMatch('bomb_5v5', {
      localTeam: 'defender',
      localSlotId: 'def_0',
      customTeamCounts: { attackers: 1, defenders: 1 },
    });
    defClientRm.syncAuthoritativeNetworkState({
      phase: 'post_plant',
      roundNumber: 1,
      attackerScore: 0,
      defenderScore: 0,
      phaseTimeRemainingSec: 40,
      defuserPlanted: true,
      defuserSite: 'A',
      defuserPos: [0, 0, 0],
    });
    for (let i = 0; i < 72; i++) {
      defClientRm.update(0.1, new Vector3(0.8, 0, 0.2), true);
    }
    expect(disarmRequests.length).toBe(1);
    expect(defClientRm.getSnapshot().phase).toBe('post_plant');

    // P0-1: Host setSlotHealth updates non-lethal HP in roster immediately for 20Hz world_snapshot parity
    const hostRm = new TacticalRoundManager();
    hostRm.startMatch('bomb_5v5', {
      localTeam: 'attacker',
      localSlotId: 'atk_0',
      customTeamCounts: { attackers: 1, defenders: 1 },
    });
    hostRm.setSlotHealth('def_0', 58, true);
    expect(hostRm.getSnapshot().roster.find((r) => r.slotId === 'def_0')?.hp).toBe(58);
    expect(hostRm.getSnapshot().roster.find((r) => r.slotId === 'def_0')?.alive).toBe(true);
  });

  it('prevents 85ms double-rewind on moving remote peers, preserves TDM spawn teleports across stale dead poses, and enforces Host-authoritative P2P melee damage', async () => {
    const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine');
    const { Scene } = await import('@babylonjs/core/scene');
    const { P2pNetSync } = await import('../src/net/netSync');

    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;

    const fakeMapWorld = {
      attackerSpawns: [{ position: new Vector3(0, 0, 0), yawRad: 0 }],
      defenderSpawns: [{ position: new Vector3(0, 0, -4), yawRad: Math.PI }],
      killhouse: {
        softWalls: [],
        barricades: [],
        verticalFloors: [],
        ceilingHatches: [],
        glassPanes: [],
        shootableLights: [],
        cctvProps: [],
      },
    } as any;

    const eliminatedEvents: Array<{ weaponName: string; victimPeerId: string }> = [];
    const hitConfirms: Array<{ damage: number; weaponName: string; killed: boolean }> = [];

    const netSync = new P2pNetSync(scene, fakeMapWorld, undefined, {
      getLocalPlayerState: () => ({
        footPos: new Vector3(0, 0, 0),
        eyePos: new Vector3(0, 1.58, 0),
        yawRad: 0,
        pitchRad: 0,
        crouched: false,
        prone: false,
        leanDir: 0,
        alive: true,
        hp: 110,
        team: 'attacker',
        operatorId: 'vulcan',
        callsign: 'VULCAN',
        weaponId: 'm4_cqb',
        animState: 'idle',
      }),
      getMatchHostSnapshot: () => ({
        phase: 'action_phase',
        roundNumber: 1,
        attackerScore: 0,
        defenderScore: 0,
        phaseTimeRemainingSec: 120,
        defuserPlanted: false,
        defuserSite: null,
        defuserPos: null,
        roundWinner: null,
        roundWinReason: null,
        matchWinner: null,
        sidesSwapped: false,
        killcamMeta: null,
        roster: [],
        killfeed: [],
      }),
      getBotSnapshotsForNet: () => [],
      applyBotSnapshotsFromHost: () => {},
      applyMatchSnapshotFromHost: () => {},
      onMatchLaunchReceived: () => {},
      onLocalPlayerHitByPeer: () => {},
      onHitConfirmReceived: (hit) =>
        hitConfirms.push({ damage: hit.damage, weaponName: hit.weaponName, killed: hit.killed }),
      onRemoteDestructionApplied: () => {},
      onRemotePeerEliminatedOnHost: (ev) =>
        eliminatedEvents.push({ weaponName: ev.weaponName, victimPeerId: ev.victimPeerId }),
    });

    netSync.session.createRoom(
      { callsign: 'VULCAN', team: 'attacker', operatorId: 'vulcan' },
      { transport: 'local_webrtc', config: { mode: 'tdm', mapId: 'suburban_compound', sitePairIndex: 0, fillWithBots: false } },
    );
    netSync.session.setMatchStarted(true);

    // Seed remote Defender peer 'peer_def'
    const priv = netSync as unknown as {
      ensureRemotePeerAvatar: (id: string, m: any) => any;
      handleIncomingPacket: (pkt: any, from: string) => void;
    };
    const rem = priv.ensureRemotePeerAvatar('peer_def', {
      peerId: 'peer_def',
      slotId: 'def_0',
      callsign: 'VOLT',
      team: 'defender',
      operatorId: 'volt',
      isHost: false,
      ready: true,
      rttMs: 20,
    });

    // --- P1-1: Moving remote peer (4.5 m/s) has ZERO 85ms double-rewind! ---
    // Feed un-delayed authoritative poses into lagComp & interpolator across 100ms, then shoot rendered interpolated pos!
    const baseMs = 5000;
    for (let t = 0; t <= 120; t += 20) {
      const x = t * 0.0045; // 4.5 m/s along +X
      netSync.interpolator.pushSnapshot('peer_def', {
        serverTimeMs: baseMs + t,
        x,
        y: 0,
        z: -5,
        yawRad: 0,
        pitchRad: 0,
        crouched: false,
        prone: false,
        leanDir: 0,
        alive: true,
        hp: 100,
        animState: 'move',
      });
      netSync.lagComp.recordPose('peer_def', {
        timestampMs: baseMs + t,
        footX: x,
        footY: 0,
        footZ: -5,
        yawRad: 0,
        pitchRad: 0,
        crouched: false,
        prone: false,
        leanDir: 0,
        alive: true,
      });
    }
    const evalNow = baseMs + 120;
    const rendered = netSync.interpolator.sample('peer_def', evalNow)!;
    // Host aims directly at the rendered interpolated head (at nowMs - 85ms = baseMs + 35ms -> x = 0.1575)
    const dirToRendered = new Vector3(rendered.x - 0, 1.62 - 1.58, -5 - 0).normalize();
    const movingHit = netSync.lagComp.evaluateRewoundShot({
      rayOrigin: [0, 1.58, 0],
      rayDir: [dirToRendered.x, dirToRendered.y, dirToRendered.z],
      maxDistM: 20,
      targetId: 'peer_def',
      shooterRttMs: 0,
      nowMs: evalNow,
    });
    expect(movingHit.hit).toBe(true);
    expect(movingHit.zone).toBe('head');

    // --- P1-2: TDM Client respawn accepts 25m spawn teleport despite in-flight dead peer_pose! ---
    // Establish initial alive pose at death spot (10, 0, -10)
    rem.latestAuthoritativePos.set(10, 0, -10);
    rem.lastPoseRxTimeMs = performance.now();
    rem.poseUpdatesReceived = 5;
    rem.lastSeq = 10;
    rem.alive = false;
    rem.hp = 0;

    // Host TDM 3.5s respawn timer fires!
    netSync.respawnRemotePeerBySlotId('def_0');
    expect(rem.alive).toBe(true);
    expect(rem.awaitingRespawnPose).toBe(true);

    // Stale in-flight dead pose from death spot arrives -> MUST be ignored!
    priv.handleIncomingPacket(
      {
        type: 'peer_pose',
        peerId: 'peer_def',
        seq: 11,
        timeMs: performance.now(),
        x: 10,
        y: 0,
        z: -10,
        yawRad: 0,
        pitchRad: 0,
        crouched: false,
        prone: false,
        leanDir: 0,
        alive: false,
        hp: 0,
        weaponId: 'mp7_sd',
        animState: 'idle',
      },
      'peer_def',
    );
    expect(rem.awaitingRespawnPose).toBe(true);

    // First post-respawn alive pose arrives from new spawn (-15, 0, 12) (25m+ away) -> MUST be accepted unconditionally!
    priv.handleIncomingPacket(
      {
        type: 'peer_pose',
        peerId: 'peer_def',
        seq: 12,
        timeMs: performance.now(),
        x: -15,
        y: 0,
        z: 12,
        yawRad: 0,
        pitchRad: 0,
        crouched: false,
        prone: false,
        leanDir: 0,
        alive: true,
        hp: 100,
        weaponId: 'mp7_sd',
        animState: 'idle',
      },
      'peer_def',
    );
    expect(rem.awaitingRespawnPose).toBe(false);
    expect(rem.latestAuthoritativePos.x).toBeCloseTo(-15, 2);
    expect(rem.latestAuthoritativePos.z).toBeCloseTo(12, 2);

    // Subsequent illegal 6m warp cheat MUST STILL be hard-rejected!
    priv.handleIncomingPacket(
      {
        type: 'peer_pose',
        peerId: 'peer_def',
        seq: 13,
        timeMs: performance.now(),
        x: -9,
        y: 0,
        z: 12,
        yawRad: 0,
        pitchRad: 0,
        crouched: false,
        prone: false,
        leanDir: 0,
        alive: true,
        hp: 100,
        weaponId: 'mp7_sd',
        animState: 'idle',
      },
      'peer_def',
    );
    expect(rem.latestAuthoritativePos.x).toBeCloseTo(-15, 2);

    // --- P1-3: Host-Authoritative P2P Melee Strike (<=2.4m kills for 125 DMG; >2.4m rejected!) ---
    const nowMelee = performance.now();
    // Place peer at 5.0m (out of melee range) -> spoofed melee with maxWorldDistM=10 MUST miss!
    rem.latestAuthoritativePos.set(0, 0, -5.0);
    netSync.lagComp.recordPose('peer_def', {
      timestampMs: nowMelee - 100,
      footX: 0,
      footY: 0,
      footZ: -5.0,
      yawRad: 0,
      pitchRad: 0,
      crouched: false,
      prone: false,
      leanDir: 0,
      alive: true,
    });
    netSync.sendLocalShotForLagComp({
      origin: new Vector3(0, 1.2, 0),
      dir: new Vector3(0, 0, -1),
      weaponId: 'm4_cqb',
      maxWorldDistM: 10.0,
      isMelee: true,
    });
    expect(hitConfirms.length).toBe(0);
    expect(rem.alive).toBe(true);

    // Place peer within melee range (1.6m) -> authoritative melee deals 125 DMG & eliminates 100 HP peer!
    rem.latestAuthoritativePos.set(0, 0, -1.6);
    netSync.lagComp.clear();
    netSync.lagComp.recordPose('peer_def', {
      timestampMs: performance.now() - 100,
      footX: 0,
      footY: 0,
      footZ: -1.6,
      yawRad: 0,
      pitchRad: 0,
      crouched: false,
      prone: false,
      leanDir: 0,
      alive: true,
    });
    netSync.sendLocalShotForLagComp({
      origin: new Vector3(0, 1.2, 0),
      dir: new Vector3(0, 0, -1),
      weaponId: 'm4_cqb',
      maxWorldDistM: 2.2,
      isMelee: true,
    });
    expect(hitConfirms.length).toBe(1);
    expect(hitConfirms[0].damage).toBe(125);
    expect(hitConfirms[0].weaponName).toBe('MELEE STRIKE');
    expect(hitConfirms[0].killed).toBe(true);
    expect(rem.alive).toBe(false);
    expect(rem.hp).toBe(0);
    expect(eliminatedEvents.length).toBe(1);
    expect(eliminatedEvents[0].weaponName).toBe('MELEE STRIKE');

    netSync.dispose();
    scene.dispose();
    engine.dispose();
  });

  it('enforces Host-authoritative P2P radial explosive splash across enemy peers and AI bots, and routes P2P Client AI-bot melee to Host', async () => {
    const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine');
    const { Scene } = await import('@babylonjs/core/scene');
    const { P2pNetSync } = await import('../src/net/netSync');

    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;

    const fakeMapWorld = {
      attackerSpawns: [{ position: new Vector3(0, 0, 0), yawRad: 0 }],
      defenderSpawns: [{ position: new Vector3(0, 0, -4), yawRad: Math.PI }],
      killhouse: {
        softWalls: [],
        barricades: [],
        verticalFloors: [],
        ceilingHatches: [],
        glassPanes: [],
        shootableLights: [],
        cctvProps: [],
      },
    } as any;

    let hostLocalDamageTaken = 0;
    const botHitsOnHost: Array<{ slotId: string; damage: number; weaponName: string }> = [];
    const peerElims: Array<{ victimPeerId: string; weaponName: string }> = [];

    const netSync = new P2pNetSync(scene, fakeMapWorld, undefined, {
      getLocalPlayerState: () => ({
        footPos: new Vector3(0, 0, 0),
        eyePos: new Vector3(0, 1.58, 0),
        yawRad: 0,
        pitchRad: 0,
        crouched: false,
        prone: false,
        leanDir: 0,
        alive: true,
        hp: 110,
        team: 'attacker',
        operatorId: 'vulcan',
        callsign: 'VULCAN',
        weaponId: 'm4_cqb',
        animState: 'idle',
      }),
      getMatchHostSnapshot: () => ({
        phase: 'action_phase',
        roundNumber: 1,
        attackerScore: 0,
        defenderScore: 0,
        phaseTimeRemainingSec: 120,
        defuserPlanted: false,
        defuserSite: null,
        defuserPos: null,
        roundWinner: null,
        roundWinReason: null,
        matchWinner: null,
        sidesSwapped: false,
        killcamMeta: null,
        roster: [],
        killfeed: [],
      }),
      getBotSnapshotsForNet: () => [
        {
          slotId: 'atk_1',
          team: 'attacker',
          pos: [0.6, 0, -1.0],
          yawRad: 0,
          hp: 110,
          alive: true,
          animState: 'idle',
        },
      ],
      applyBotSnapshotsFromHost: () => {},
      applyMatchSnapshotFromHost: () => {},
      onMatchLaunchReceived: () => {},
      onLocalPlayerHitByPeer: (hit) => {
        hostLocalDamageTaken += hit.damage;
      },
      onHitConfirmReceived: () => {},
      onRemoteDestructionApplied: () => {},
      onBotHitByPeer: (ev) => {
        botHitsOnHost.push({ slotId: ev.slotId, damage: ev.damage, weaponName: ev.weaponName });
        return { hp: Math.max(0, 110 - ev.damage), killed: 110 - ev.damage <= 0 };
      },
      onRemotePeerEliminatedOnHost: (ev) => {
        peerElims.push({ victimPeerId: ev.victimPeerId, weaponName: ev.weaponName });
      },
    });

    netSync.session.createRoom(
      { callsign: 'VULCAN', team: 'attacker', operatorId: 'vulcan' },
      { transport: 'local_webrtc', config: { mode: 'bomb_5v5', mapId: 'suburban_compound', sitePairIndex: 0, fillWithBots: true } },
    );
    netSync.session.setMatchStarted(true);

    const priv = netSync as unknown as {
      ensureRemotePeerAvatar: (id: string, m: any) => any;
      handleIncomingPacket: (pkt: any, from: string) => void;
    };
    const defPeer = priv.ensureRemotePeerAvatar('peer_def', {
      peerId: 'peer_def',
      slotId: 'def_0',
      callsign: 'VOLT',
      team: 'defender',
      operatorId: 'volt',
      isHost: false,
      ready: true,
      rttMs: 25,
    });
    defPeer.latestAuthoritativePos.set(0, 0, -2.0);
    defPeer.footPos.set(0, 0, -2.0);

    // 1) Client Defender sends radial_blast (C4 NITRO CELL) near Attacker Host (0,0,0) + Attacker AI Bot (0.6,0,-1.0)
    priv.handleIncomingPacket(
      {
        type: 'radial_blast',
        blastId: 'b_client_1',
        attackerPeerId: 'peer_def',
        origin: [0.2, 0.5, -0.5],
        radiusM: 4.5,
        maxDamage: 135,
        weaponName: 'C4 NITRO CELL',
      },
      'peer_def',
    );
    expect(hostLocalDamageTaken).toBeGreaterThan(60);
    expect(botHitsOnHost.length).toBe(1);
    expect(botHitsOnHost[0].slotId).toBe('atk_1');
    expect(botHitsOnHost[0].weaponName).toBe('C4 NITRO CELL');
    expect(botHitsOnHost[0].damage).toBeGreaterThan(60);

    // 2) Host Attacker detonates FRAG GRENADE next to Defender human peer at (0, 0, -2.0) -> kills peer!
    netSync.broadcastRadialBlastDamage({
      origin: new Vector3(0, 0.5, -2.0),
      radiusM: 4.8,
      maxDamage: 145,
      weaponName: 'FRAG GRENADE',
    });
    expect(defPeer.alive).toBe(false);
    expect(defPeer.hp).toBe(0);
    expect(peerElims.length).toBe(1);
    expect(peerElims[0].victimPeerId).toBe('peer_def');
    expect(peerElims[0].weaponName).toBe('FRAG GRENADE');

    // 3) P1-2: Client Defender melees Attacker AI bot via fire_shot(isMelee=true) -> Host deals 125 DMG MELEE STRIKE!
    netSync.lagComp.recordPose('atk_1', {
      timestampMs: performance.now() - 100,
      footX: 0.6,
      footY: 0,
      footZ: -1.0,
      yawRad: 0,
      pitchRad: 0,
      crouched: false,
      prone: false,
      leanDir: 0,
      alive: true,
    });
    priv.handleIncomingPacket(
      {
        type: 'fire_shot',
        shotId: 'melee_bot_1',
        shooterPeerId: 'peer_def',
        clientTimeMs: performance.now(),
        weaponId: 'mp7_sd',
        origin: [0.6, 1.2, 0.4],
        dir: [0, 0, -1],
        maxWorldDistM: 2.2,
        isMelee: true,
      },
      'peer_def',
    );
    expect(botHitsOnHost.length).toBe(2);
    expect(botHitsOnHost[1].damage).toBe(125);
    expect(botHitsOnHost[1].weaponName).toBe('MELEE STRIKE');

    netSync.dispose();
    scene.dispose();
    engine.dispose();
  });

  it('marks intact VerticalFloorPanel top, bottom, and steel joist meshes as pickable world colliders (blocks AI ceiling wallhacks & enables P2P floor attenuation)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.resolve(__dirname, '../src/destruction/verticalFloor.ts'),
      'utf8',
    );
    // Verify topMesh, bottomMesh, and joistsMesh all declare isWorldCollider: true while floorColliderMesh stays isPickable = false
    const topBlock = src.slice(src.indexOf('this.topMesh.metadata'), src.indexOf('this.bottomMesh ='));
    const bottomBlock = src.slice(src.indexOf('this.bottomMesh.metadata'), src.indexOf('this.joistsMesh ='));
    const joistsBlock = src.slice(src.indexOf('this.joistsMesh.metadata'), src.indexOf('this.buildJoists'));
    expect(topBlock).toContain('isWorldCollider: true');
    expect(bottomBlock).toContain('isWorldCollider: true');
    expect(joistsBlock).toContain('isWorldCollider: true');
    expect(joistsBlock).toContain("surfaceMaterial: 'reinforced_steel'");
    expect(src).toContain('this.floorColliderMesh.isPickable = false');
  });
});






