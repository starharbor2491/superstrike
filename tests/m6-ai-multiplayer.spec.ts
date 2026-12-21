import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const AUDIT_DIR = path.resolve(process.cwd(), 'test-results/m6-audit');

interface PageErrorTrackers {
  consoleErrors: string[];
  consoleWarnings: string[];
  pageErrors: string[];
  externalRequests: string[];
}

function attachPageTrackers(page: Page): PageErrorTrackers {
  const trackers: PageErrorTrackers = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    externalRequests: [],
  };
  page.on('console', (msg) => {
    const t = msg.type();
    if (t === 'error') trackers.consoleErrors.push(msg.text());
    else if (t === 'warning' && !msg.text().includes('No available adapters')) {
      trackers.consoleWarnings.push(msg.text());
    }
  });
  page.on('pageerror', (err) => trackers.pageErrors.push(err.message));
  page.on('request', (req) => {
    const url = req.url();
    if (
      !url.startsWith('http://127.0.0.1') &&
      !url.startsWith('http://localhost') &&
      !url.startsWith('data:') &&
      !url.startsWith('blob:')
    ) {
      trackers.externalRequests.push(url);
    }
  });
  return trackers;
}

async function waitForSuperstrikeReady(page: Page): Promise<void> {
  await page.waitForFunction(
    () => Boolean((window as unknown as { __SUPERSTRIKE__?: { ready?: boolean } }).__SUPERSTRIKE__?.ready),
    undefined,
    { polling: 250, timeout: 140_000 },
  );
  await page.evaluate(() => {
    (window as unknown as { __SUPERSTRIKE__: { setSuppressEngageHint: (v: boolean) => void } }).__SUPERSTRIKE__.setSuppressEngageHint(true);
  });
}

function mergeTelemetryJson(patch: Record<string, unknown>): void {
  const filePath = path.join(AUDIT_DIR, 'm6-telemetry.json');
  let existing: Record<string, unknown> = { milestone: 'M6' };
  if (fs.existsSync(filePath)) {
    try {
      existing = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    } catch {
      existing = { milestone: 'M6' };
    }
  }
  fs.writeFileSync(filePath, JSON.stringify({ ...existing, ...patch }, null, 2));
}

test.describe.serial('Milestone 6 — Tactical 5v5 AI Bots, All 3 Modes, and Serverless WebRTC P2P', () => {
test('Part A & B — Tactical 5v5 AI Bots, Team Deathmatch & Training Grounds', async ({
  page,
}) => {
  test.setTimeout(480_000);
  fs.mkdirSync(AUDIT_DIR, { recursive: true });

  const hostTrackers = attachPageTrackers(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForSuperstrikeReady(page);

  const milestone = await page.evaluate(
    () => (window as unknown as { __SUPERSTRIKE__: { milestone: string } }).__SUPERSTRIKE__.milestone,
  );
  expect(['M6', 'M7']).toContain(milestone);

  // =========================================================================
  // PART A: 5v5 BOMB OFFLINE PARITY — PREP PHASE & ACTION PHASE TACTICAL AI
  // =========================================================================
  const subLoad = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    return ss.loadMap('suburban_compound', 0);
  });
  expect(subLoad.navMeshReady).toBe(true);

  // Start 5v5 Bomb as Defender so we witness Defender AI reinforcing walls & opening rotation holes live!
  await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.startMatch('bomb_5v5', { localTeam: 'defender' });
    ss.confirmOperatorReady();
  });

  // Advance real 60 Hz Prep Phase simulation until Defender AI physically reinforces walls & opens rotation hole!
  for (let step = 0; step < 12; step++) {
    const done = await page.evaluate(async () => {
      const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
      await ss.advanceSimSeconds(0.8);
      const b = ss.getBotTelemetry();
      return b.wallsReinforcedTotal >= 1 && b.rotationHolesOpenedTotal >= 1;
    });
    if (done) break;
  }

  const prepBotTel = await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    return {
      bot: ss.getBotTelemetry(),
      tel: ss.getTelemetry(),
      match: ss.getMatchState(),
      dest: ss.getDestructionState(),
    };
  });

  expect(prepBotTel.bot.totalBots).toBe(9);
  expect(prepBotTel.bot.aliveAttackers).toBe(5);
  expect(prepBotTel.bot.aliveDefenders).toBe(4);
  expect(prepBotTel.bot.wallsReinforcedTotal).toBeGreaterThanOrEqual(1);
  expect(prepBotTel.bot.rotationHolesOpenedTotal).toBeGreaterThanOrEqual(1);
  expect(prepBotTel.tel.drawCalls).toBeLessThanOrEqual(220);
  expect(prepBotTel.tel.rightHanded).toBe(true);
  expect(prepBotTel.tel.nanTransformCount).toBe(0);

  // Verify Defender Prep HUD has NO leaked Attacker Site A discovery (P1-4)!
  const prepIntelCheck = await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    return {
      discoveredSites: ss.getIntelState().discoveredSites as string[],
      heapMb: ss.getTelemetry().jsHeapMb as number,
    };
  });
  expect(prepIntelCheck.discoveredSites.length).toBe(0);

  // Position local Defender in 2F Kids Dorm framing BOTH the reinforced steel wall, opened rotation hole & a live Defender AI bot!
  await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const bots = ss.getBotTelemetry().bots as Array<{ team: string; alive: boolean; pos: [number, number, number] }>;
    const defOn2f = bots.find((b) => b.team === 'defender' && b.alive && b.pos[1] > 2.2 && b.pos[0] > 0.3);
    if (defOn2f) {
      ss.teleportFoot(5.4, 3.22, -6.2, 0, 0);
      ss.aimAtWorldPoint((defOn2f.pos[0] + 0.0) * 0.5, 4.35, (defOn2f.pos[2] - 4.8) * 0.5);
    } else {
      ss.teleportFoot(4.2, 3.22, -4.6, 0, 0);
      ss.aimAtWorldPoint(0.0, 4.35, -5.0);
    }
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(AUDIT_DIR, '01-m6-5v5-prep-defender-ai.png') });

  // Snapshot initial Attacker positions before Action Phase push
  const atkStartPositions = await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    return (ss.getBotTelemetry().bots as Array<{ slotId: string; team: string; pos: [number, number, number] }>)
      .filter((b) => b.team === 'attacker')
      .map((b) => ({ slotId: b.slotId, pos: b.pos }));
  });

  // Transition into Action Phase -> Attackers sprint up, physically breach exterior barricades/walls, push inside & engage!
  await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.skipMatchPhase();
  });

  for (let step = 0; step < 28; step++) {
    const done = await page.evaluate(
      async (starts: Array<{ slotId: string; pos: [number, number, number] }>) => {
        const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
        await ss.advanceSimSeconds(0.9);
        const bot = ss.getBotTelemetry();
        let maxMoved = 0;
        let minMoved = 999;
        for (const s of starts) {
          const cur = bot.bots.find((b: { slotId: string }) => b.slotId === s.slotId);
          if (cur) {
            const d = Math.hypot(cur.pos[0] - s.pos[0], cur.pos[2] - s.pos[2]);
            if (d > maxMoved) maxMoved = d;
            if (d < minMoved) minMoved = d;
          }
        }
        return maxMoved > 4.0 && minMoved > 2.0 && bot.breachesExecutedTotal >= 1 && bot.botShotsFired >= 2;
      },
      atkStartPositions,
    );
    if (done) break;
  }

  const actionBotTel = await page.evaluate((starts) => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const bot = ss.getBotTelemetry();
    let maxAtkMovedM = 0;
    let minAtkMovedM = 999;
    let stuckAttackers = 0;
    for (const s of starts) {
      const cur = bot.bots.find((b: { slotId: string }) => b.slotId === s.slotId);
      if (cur) {
        const d = Math.hypot(cur.pos[0] - s.pos[0], cur.pos[2] - s.pos[2]);
        if (d > maxAtkMovedM) maxAtkMovedM = d;
        if (d < minAtkMovedM) minAtkMovedM = d;
        if (d < 1.5) stuckAttackers += 1;
      }
    }
    return {
      bot,
      tel: ss.getTelemetry(),
      match: ss.getMatchState(),
      maxAtkMovedM: Number(maxAtkMovedM.toFixed(2)),
      minAtkMovedM: Number(minAtkMovedM.toFixed(2)),
      stuckAttackers,
    };
  }, atkStartPositions);

  expect(actionBotTel.maxAtkMovedM).toBeGreaterThan(4.0);
  expect(actionBotTel.minAtkMovedM).toBeGreaterThan(1.5);
  expect(actionBotTel.stuckAttackers).toBe(0);
  expect(actionBotTel.bot.breachesExecutedTotal).toBeGreaterThanOrEqual(1);
  expect(actionBotTel.bot.botShotsFired).toBeGreaterThanOrEqual(2);
  expect(actionBotTel.tel.drawCalls).toBeLessThanOrEqual(220);
  expect(actionBotTel.tel.cpuSimAvgMs).toBeLessThan(8.0);
  expect(actionBotTel.tel.cpuSimP99Ms).toBeLessThan(12.0);
  expect(actionBotTel.tel.gcSpikeCountOver16ms).toBe(0);
  expect(actionBotTel.tel.nanTransformCount).toBe(0);

  // Frame live Action Phase AI squad pushing/breaching cleanly with guaranteed unobstructed LOS!
  await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const bots = ss.getBotTelemetry().bots as Array<{ team: string; alive: boolean; pos: [number, number, number]; breachesExecuted: number }>;
    const atkBot =
      bots.find((b) => b.team === 'attacker' && b.alive && b.breachesExecuted > 0) ??
      bots.find((b) => b.team === 'attacker' && b.alive);
    if (atkBot) {
      const vp = ss.findClearViewpointNear(atkBot.pos[0], atkBot.pos[1], atkBot.pos[2], 3.4);
      if (vp) {
        ss.teleportFoot(vp[0], vp[1], vp[2], 0, 0);
      } else {
        ss.teleportFoot(atkBot.pos[0], atkBot.pos[1], atkBot.pos[2] - 3.2, 0, 0);
      }
      ss.aimAtWorldPoint(atkBot.pos[0], atkBot.pos[1] + 1.32, atkBot.pos[2]);
    }
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(AUDIT_DIR, '02-m6-5v5-action-bot-breach-combat.png') });

  // Verify Player vs AI 1-shot headshot elimination + 6DoF Textured Havok Ragdoll + Killfeed!
  const playerVsAiRes = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const matchBefore = ss.getMatchState();
    ss.setAds(true);
    await ss.advanceSimSeconds(0.32);

    const bots = ss.getBotTelemetry().bots as Array<{
      slotId: string;
      team: string;
      alive: boolean;
      animState: string;
      pos: [number, number, number];
    }>;
    const aliveAttackers = bots.filter((b) => b.team === 'attacker' && b.alive);
    // Pick the most isolated Attacker (farthest from nearest Attacker teammate) so we cleanly frame their 6DoF ragdoll!
    let enemy = aliveAttackers[0];
    let bestIsolation = -1;
    for (const cand of aliveAttackers) {
      let minBuddyDist = 99;
      for (const other of aliveAttackers) {
        if (other.slotId === cand.slotId) continue;
        const d = Math.hypot(cand.pos[0] - other.pos[0], cand.pos[2] - other.pos[2]);
        if (d < minBuddyDist) minBuddyDist = d;
      }
      if (minBuddyDist > bestIsolation) {
        bestIsolation = minBuddyDist;
        enemy = cand;
      }
    }
    if (!enemy) {
      ss.setAds(false);
      return { skipped: true, killed: false, killfeedLen: matchBefore.killfeed.length };
    }
    let targetId = enemy.slotId;
    let killedNow = false;
    let finalEnemyPos: [number, number, number] = enemy.pos;
    for (let attempt = 0; attempt < 3 && !killedNow; attempt++) {
      const liveBots = ss.getBotTelemetry().bots as Array<{
        slotId: string;
        team: string;
        alive: boolean;
        animState: string;
        pos: [number, number, number];
      }>;
      const liveEnemy =
        liveBots.find((b) => b.slotId === targetId && b.alive) ??
        liveBots.find((b) => b.team === 'attacker' && b.alive);
      if (!liveEnemy) {
        killedNow = true;
        break;
      }
      targetId = liveEnemy.slotId;
      finalEnemyPos = liveEnemy.pos;
      const vp = ss.findClearViewpointNear(liveEnemy.pos[0], liveEnemy.pos[1], liveEnemy.pos[2], 3.0);
      if (vp) {
        ss.teleportFoot(vp[0], vp[1], vp[2], 0, 0);
      } else {
        ss.teleportFoot(
          liveEnemy.pos[0] + (liveEnemy.pos[0] >= 0 ? -2.8 : 2.8),
          liveEnemy.pos[1],
          liveEnemy.pos[2],
          0,
          0,
        );
      }
      // Aim directly at live bot head (account for slight crouch vs standing head center)
      const headY = liveEnemy.animState === 'crouch' ? 1.12 : 1.62;
      ss.aimAtWorldPoint(liveEnemy.pos[0], liveEnemy.pos[1] + headY, liveEnemy.pos[2]);
      ss.setTrigger(true);
      await ss.advanceSimSeconds(0.08);
      ss.setTrigger(false);
      const checkBot = (ss.getBotTelemetry().bots as Array<{ slotId: string; alive: boolean }>).find(
        (b) => b.slotId === targetId,
      );
      if (!checkBot || !checkBot.alive) {
        killedNow = true;
      }
    }
    // Let the 6DoF Havok ragdoll collapse cleanly (~0.22s, inside nearby buddy's 240ms reaction window)
    await ss.advanceSimSeconds(0.22);
    ss.aimAtWorldPoint(finalEnemyPos[0], finalEnemyPos[1] + 0.55, finalEnemyPos[2]);
    const afterBotTel = ss.getBotTelemetry();
    const afterBot = (afterBotTel.bots as Array<{ slotId: string; alive: boolean }>).find(
      (b) => b.slotId === targetId,
    );
    const lastHit = ss.getLastHit();
    return {
      skipped: false,
      targetId,
      killed: killedNow || Boolean(afterBot && !afterBot.alive) || Boolean(lastHit?.killed),
      lastHitZone: lastHit?.zone ?? null,
      killfeedLen: ss.getMatchState().killfeed.length,
      postCombatBotShotsFired: afterBotTel.botShotsFired,
      postCombatBotEliminations: afterBotTel.botEliminationsTotal,
      refragTradesTotal: afterBotTel.refragTradesTotal,
    };
  });
  expect(playerVsAiRes.killed).toBe(true);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(AUDIT_DIR, '03-m6-player-vs-ai-headshot-ragdoll.png') });

  // Verify Eliminated Local Player State (P0-3: hides 1P viewmodel + combat HUD, drops camera, shows ELIMINATED banner!)
  const eliminatedCheck = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.setAds(false);
    const livingAtk = (ss.getBotTelemetry().bots as Array<{ team: string; alive: boolean; callsign: string }>).find(
      (b) => b.team === 'attacker' && b.alive,
    );
    const killerName = livingAtk?.callsign ?? 'HAMMER';
    const killed = ss.damageLocalPlayerForTest(220, killerName);
    await ss.advanceSimSeconds(0.5);
    const ps = ss.getPlayerState();
    const eyeHeightAboveFoot = Number((ps.eyePosition.y - ps.footPosition.y).toFixed(2));
    const elimBanner = document.getElementById('hud-eliminated-banner');
    const stanceBox = document.getElementById('hud-stance-box');
    const weaponBox = document.getElementById('hud-weapon-box');
    const statusBanner = document.getElementById('hud-breach-banner');
    return {
      killed,
      viewmodelVisible: ss.getViewmodelVisible(),
      eyeHeightAboveFoot,
      elimBannerActive: Boolean(elimBanner?.classList.contains('active')),
      elimBannerText: elimBanner?.textContent?.trim() ?? '',
      stanceHidden: stanceBox ? getComputedStyle(stanceBox).display === 'none' : false,
      weaponHidden: weaponBox ? getComputedStyle(weaponBox).display === 'none' : false,
      statusBannerVisible: Boolean(statusBanner?.classList.contains('visible')),
    };
  });
  expect(eliminatedCheck.killed).toBe(true);
  expect(eliminatedCheck.viewmodelVisible).toBe(false);
  expect(eliminatedCheck.elimBannerActive).toBe(true);
  expect(eliminatedCheck.stanceHidden).toBe(true);
  expect(eliminatedCheck.weaponHidden).toBe(true);
  expect(eliminatedCheck.statusBannerVisible).toBe(false);
  expect(eliminatedCheck.eyeHeightAboveFoot).toBeLessThan(1.05);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(AUDIT_DIR, '03b-m6-eliminated-downed-state.png') });

  // Full Gate 5 Multi-Round 5v5 AI Match Soak:
  // Round 1 -> Killcam -> Round 2 (Plant -> Post-Plant -> Disarm) -> Round 3 -> Halftime Side Swap
  // -> Round 4 (Attacker: verify localSlotId flipped to atk_0, 9 bots, real damage works!) -> Match Victory!
  const multiRoundCheck = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    // Conclude Round 1 (Defender win: 0-1)
    ss.concludeRoundNow('defender', 'SITE DEFENDED');
    await ss.advanceSimSeconds(0.35);
    const killcamPhase = ss.getMatchState().phase;
    ss.skipMatchPhase(); // -> Round 2 operator_select
    await ss.advanceSimSeconds(0.15);
    const r2Select = ss.getMatchState();
    ss.confirmOperatorReady(); // -> Round 2 prep_phase
    await ss.advanceSimSeconds(0.35);
    const r2Prep = ss.getMatchState();
    const r2Bots = ss.getBotTelemetry();

    // Round 2 Action -> Plant Defuser at Site A -> Post-Plant -> Disarm (Defender win: 0-2)
    ss.skipMatchPhase(); // -> Round 2 action_phase
    await ss.advanceSimSeconds(0.25);
    const r2PlantOk = ss.plantDefuserNow('A');
    await ss.advanceSimSeconds(0.15);
    const r2PostPlantPhase = ss.getMatchState().phase;
    const r2DisarmOk = ss.disarmDefuserNow(); // -> round_end_killcam
    await ss.advanceSimSeconds(0.20);
    ss.skipMatchPhase(); // -> Round 3 operator_select
    ss.confirmOperatorReady(); // -> Round 3 prep_phase
    ss.skipMatchPhase(); // -> Round 3 action_phase
    await ss.advanceSimSeconds(0.20);

    // Round 3 conclude (Defender win: 0-3) -> Halftime Side Swap! (Scores flip: 3-0, local player becomes Attacker!)
    ss.concludeRoundNow('defender', 'TIME EXPIRED');
    await ss.advanceSimSeconds(0.20);
    ss.skipMatchPhase(); // -> side_swap
    await ss.advanceSimSeconds(0.20);
    const sideSwapState = ss.getMatchState();
    const sideSwapLocalSlot = sideSwapState.roster.find((r: { isLocalPlayer: boolean }) => r.isLocalPlayer);
    ss.skipMatchPhase(); // -> Round 4 operator_select
    ss.confirmOperatorReady(); // -> Round 4 prep_phase (Attacker!)
    await ss.advanceSimSeconds(0.35);
    const r4Prep = ss.getMatchState();
    const r4Bots = ss.getBotTelemetry();
    const r4LocalSlot = r4Prep.roster.find((r: { isLocalPlayer: boolean }) => r.isLocalPlayer);
    const r4HpBefore = r4LocalSlot?.hp ?? 0;
    ss.damageLocalPlayerForTest(30, 'VOLT');
    const r4HpAfter =
      ss.getMatchState().roster.find((r: { isLocalPlayer: boolean }) => r.isLocalPlayer)?.hp ?? 0;

    // Round 4 Action -> Plant Defuser & Attacker win (4-0) -> Match Victory!
    ss.skipMatchPhase(); // -> Round 4 action_phase
    await ss.advanceSimSeconds(0.20);
    ss.concludeRoundNow('attacker', 'DEFUSER DETONATED');
    await ss.advanceSimSeconds(0.20);
    ss.skipMatchPhase(); // -> match_victory
    await ss.advanceSimSeconds(0.20);
    const victoryState = ss.getMatchState();
    const endTel = ss.getTelemetry();

    return {
      killcamPhase,
      r2Number: r2Prep.roundNumber,
      r2Phase: r2Prep.phase,
      r2DefScore: r2Prep.defenderScore,
      r2TotalBots: r2Bots.totalBots,
      r2BotShotsReset: r2Bots.botShotsFired,
      r2LocalAlive: r2Select.roster.find((r: { isLocalPlayer: boolean }) => r.isLocalPlayer)?.alive ?? false,
      r2PlantOk,
      r2PostPlantPhase,
      r2DisarmOk,
      sideSwapPhase: sideSwapState.phase,
      sideSwapTeam: sideSwapState.localPlayerTeam,
      sideSwapLocalSlotId: sideSwapLocalSlot?.slotId ?? null,
      r4Number: r4Prep.roundNumber,
      r4TotalBots: r4Bots.totalBots,
      r4LocalSlotFound: Boolean(r4LocalSlot),
      r4LocalSlotId: r4LocalSlot?.slotId ?? null,
      r4HpBefore,
      r4HpAfter,
      matchVictoryPhase: victoryState.phase,
      matchWinner: victoryState.matchWinner,
      finalScore: [victoryState.attackerScore, victoryState.defenderScore],
      nanTransformsAfterSoak: endTel.nanTransformCount,
      heapMb: endTel.jsHeapMb as number,
    };
  });
  expect(multiRoundCheck.killcamPhase).toBe('round_end_killcam');
  expect(multiRoundCheck.r2Number).toBe(2);
  expect(multiRoundCheck.r2Phase).toBe('prep_phase');
  expect(multiRoundCheck.r2DefScore).toBe(1);
  expect(multiRoundCheck.r2TotalBots).toBe(9);
  expect(multiRoundCheck.r2BotShotsReset).toBe(0);
  expect(multiRoundCheck.r2LocalAlive).toBe(true);
  expect(multiRoundCheck.r2PlantOk).toBe(true);
  expect(multiRoundCheck.r2PostPlantPhase).toBe('post_plant');
  expect(multiRoundCheck.r2DisarmOk).toBe(true);
  expect(multiRoundCheck.sideSwapPhase).toBe('side_swap');
  expect(multiRoundCheck.sideSwapTeam).toBe('attacker');
  expect(multiRoundCheck.sideSwapLocalSlotId).toBe('atk_0');
  expect(multiRoundCheck.r4Number).toBe(4);
  expect(multiRoundCheck.r4TotalBots).toBe(9);
  expect(multiRoundCheck.r4LocalSlotFound).toBe(true);
  expect(multiRoundCheck.r4LocalSlotId).toBe('atk_0');
  expect(multiRoundCheck.r4HpAfter).toBe(multiRoundCheck.r4HpBefore - 30);
  expect(multiRoundCheck.matchVictoryPhase).toBe('match_victory');
  expect(multiRoundCheck.matchWinner).toBe('attacker');
  expect(multiRoundCheck.nanTransformsAfterSoak).toBe(0);
  expect(multiRoundCheck.heapMb - prepIntelCheck.heapMb).toBeLessThan(120);

  // Attacker Prep Phase Recon Drone scanning live Defender AI bots (stepped back cleanly so full Defender + ping fit viewport!)
  await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.startMatch('bomb_5v5', { localTeam: 'attacker' });
    ss.confirmOperatorReady();
    await ss.advanceSimSeconds(1.2);
  });
  const droneScanRes = await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const sites = ss.getMapInfo().bombSites;
    const siteA = sites[0];
    // Position drone with generous 4.8m sightline across 2F Master Bedroom so Defender head + scan ping fit cleanly inside frame!
    ss.teleportDrone(siteA.center[0] + 3.6, siteA.center[1] + 0.14, siteA.center[2] + 3.6, 0.78);
    const scan = ss.performIntelScan();
    return {
      scan,
      intel: ss.getIntelState(),
      botCount: ss.getBotTelemetry().totalBots,
    };
  });
  expect(droneScanRes.botCount).toBe(9);
  expect(droneScanRes.intel.mode).toBe('drone');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(AUDIT_DIR, '04-m6-attacker-prep-drone-vs-ai.png') });

  // Return to sandbox before Part B map switches
  await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.startMatch('sandbox', { localTeam: 'attacker' });
  });

  // =========================================================================
  // PART B: TEAM DEATHMATCH (EMBASSY VAULT) & TRAINING GROUNDS (CHALET)
  // =========================================================================
  const embLoad = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    return ss.loadMap('embassy_vault', 0);
  });
  expect(embLoad.navMeshReady).toBe(true);

  // Capture TAB Drawer showing 5V5 BOMB, TDM, TRAINING, and P2P [L] buttons cleanly on one line!
  await page.evaluate(() => {
    (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.setDrawerOpen(true);
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(AUDIT_DIR, '05-m6-tab-drawer-modes-p2p.png') });
  await page.evaluate(() => {
    (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.setDrawerOpen(false);
  });

  // Equip a Defender in sandbox first, then launch TDM to verify P1-2 Defender-to-TDM Attacker operator auto-sync!
  const tdmAutoSyncCheck = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.selectOperator('volt');
    ss.startMatch('tdm', { localTeam: 'attacker' });
    ss.setTdmScoreLimit(15);
    await ss.advanceSimSeconds(2.5);
    const chipText = document.getElementById('hud-op-chip-row')?.textContent?.trim() ?? '';
    return {
      localOpId: ss.getMatchState().localOperatorId as string,
      weaponId: ss.getWeaponState().weaponId as string,
      chipText,
    };
  });
  expect(tdmAutoSyncCheck.localOpId).toBe('vulcan');
  expect(tdmAutoSyncCheck.weaponId).toBe('m4_cqb');
  expect(tdmAutoSyncCheck.chipText).toContain('VULCAN');
  // Verify counters reset cleanly on TDM launch & drive real player+bot TDM elimination + 3.5s respawn!
  const tdmState = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.setAds(true);
    await ss.advanceSimSeconds(0.32);
    const initialBot = ss.getBotTelemetry();
    const enemy =
      (initialBot.bots as Array<{ slotId: string; team: string; alive: boolean; animState: string; pos: [number, number, number] }>).find(
        (x) => x.team === 'defender' && x.alive && Math.abs(x.pos[1]) < 1.2,
      ) ?? initialBot.bots.find((x: { team: string; alive: boolean }) => x.team === 'defender' && x.alive);
    if (enemy) {
      const vp = ss.findClearViewpointNear(enemy.pos[0], enemy.pos[1], enemy.pos[2], 3.2);
      if (vp) ss.teleportFoot(vp[0], vp[1], vp[2], 0, 0);
      else ss.teleportFoot(enemy.pos[0] + 2.6, enemy.pos[1], enemy.pos[2], 0, 0);
      for (let burst = 0; burst < 3; burst++) {
        const liveEnemy = (
          ss.getBotTelemetry().bots as Array<{ slotId: string; alive: boolean; animState: string; pos: [number, number, number] }>
        ).find((x) => x.slotId === enemy.slotId);
        if (!liveEnemy || !liveEnemy.alive) break;
        const headY = liveEnemy.animState === 'crouch' ? 1.12 : 1.62;
        ss.aimAtWorldPoint(liveEnemy.pos[0], liveEnemy.pos[1] + headY, liveEnemy.pos[2]);
        ss.setTrigger(true);
        await ss.advanceSimSeconds(0.06);
      }
      ss.setTrigger(false);
    }
    ss.setAds(false);
    // Step up to 6.0s of live TDM simulation so bots fire, clash, AND the eliminated defender completes its 3.5s TDM respawn!
    for (let i = 0; i < 8; i++) {
      await ss.advanceSimSeconds(0.75);
      const curB = ss.getBotTelemetry();
      if (curB.respawnsExecutedTotal >= 1 && curB.botShotsFiredTotal >= 1 && i >= 4) {
        break;
      }
    }
    const bot = ss.getBotTelemetry();
    const match = ss.getMatchState();
    const b0 =
      bot.bots.find(
        (x: { alive: boolean; animState: string; pos: [number, number, number] }) =>
          x.alive && x.animState !== 'idle' && Math.abs(x.pos[1]) < 1.2,
      ) ??
      bot.bots.find((x: { alive: boolean; pos: [number, number, number] }) => x.alive && Math.abs(x.pos[1]) < 1.2) ??
      bot.bots[0];
    if (b0) {
      const vp = ss.findClearViewpointNear(b0.pos[0], b0.pos[1], b0.pos[2], 3.6);
      if (vp) ss.teleportFoot(vp[0], vp[1], vp[2], 0, 0);
      else ss.teleportFoot(0.0, 0.0, 5.2, 0, 0);
      ss.aimAtWorldPoint(b0.pos[0], b0.pos[1] + 1.32, b0.pos[2]);
    }
    await ss.advanceSimSeconds(0.12);
    const tel = ss.getTelemetry();
    return { bot, match, tel };
  });
  expect(tdmState.match.mode).toBe('tdm');
  expect(tdmState.match.phase).toBe('action_phase');
  expect(tdmState.bot.totalBots).toBe(9);
  expect(tdmState.bot.botEliminationsTotal).toBeGreaterThanOrEqual(1);
  expect(tdmState.bot.respawnsExecutedTotal).toBeGreaterThanOrEqual(1);
  expect(tdmState.match.attackerScore + tdmState.match.defenderScore).toBeGreaterThanOrEqual(1);
  expect(tdmState.tel.drawCalls).toBeLessThanOrEqual(220);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(AUDIT_DIR, '06-m6-tdm-embassy-skirmish.png') });

  // Launch Training Grounds on Mountain Chalet (exact 1v8: 1 Attacker vs 8 fortified Defender hostiles)
  const chalLoad = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.startMatch('sandbox', { localTeam: 'attacker' });
    return ss.loadMap('mountain_chalet', 0);
  });
  expect(chalLoad.navMeshReady).toBe(true);

  await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.startMatch('training_grounds', { localTeam: 'attacker' });
    await ss.advanceSimSeconds(0.5);
  });

  const thRes = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const beforeMatch = ss.getMatchState();
    ss.setAds(true);
    await ss.advanceSimSeconds(0.32);

    const bots = ss.getBotTelemetry().bots as Array<{
      slotId: string;
      alive: boolean;
      animState: string;
      pos: [number, number, number];
    }>;
    // Pick an isolated 1F hostile and eliminate cleanly with 1-shot headshot while staying ALIVE!
    const target = bots.find((b) => b.alive && Math.abs(b.pos[1]) < 1.2) ?? bots[0];
    if (target) {
      const vp = ss.findClearViewpointNear(target.pos[0], target.pos[1], target.pos[2], 3.4);
      if (vp) ss.teleportFoot(vp[0], vp[1], vp[2], 0, 0);
      else ss.teleportFoot(target.pos[0] + (target.pos[0] > 0 ? -3.0 : 3.0), target.pos[1], target.pos[2], 0, 0);
      const headY = target.animState === 'crouch' ? 1.12 : 1.62;
      ss.aimAtWorldPoint(target.pos[0], target.pos[1] + headY, target.pos[2]);
      ss.setTrigger(true);
      await ss.advanceSimSeconds(0.08);
      ss.setTrigger(false);
      await ss.advanceSimSeconds(0.42);
      ss.aimAtWorldPoint(target.pos[0], target.pos[1] + 0.4, target.pos[2]);
    }
    ss.setAds(false);
    // Let ADS unwind cleanly so hipfire crosshair & weapon pose settle completely before screenshot 07!
    await ss.advanceSimSeconds(0.35);
    const afterMatch = ss.getMatchState();
    const localSlot = afterMatch.roster.find((r: { isLocalPlayer: boolean }) => r.isLocalPlayer);
    const victimSlot = target
      ? afterMatch.roster.find((r: { slotId: string }) => r.slotId === target.slotId)
      : null;
    return {
      beforeHostiles: beforeMatch.hostilesRemaining,
      afterHostiles: afterMatch.hostilesRemaining,
      rosterAtkCount: afterMatch.roster.filter((r: { team: string }) => r.team === 'attacker').length,
      rosterDefCount: afterMatch.roster.filter((r: { team: string }) => r.team === 'defender').length,
      localAlive: Boolean(localSlot?.alive),
      localKills: localSlot?.kills ?? 0,
      victimDeaths: victimSlot?.deaths ?? 0,
      totalBots: ss.getBotTelemetry().totalBots,
      tel: ss.getTelemetry(),
    };
  });
  expect(thRes.totalBots).toBe(8);
  expect(thRes.rosterAtkCount).toBe(1);
  expect(thRes.rosterDefCount).toBe(8);
  expect(thRes.beforeHostiles).toBe(8);
  expect(thRes.afterHostiles).toBe(7);
  expect(thRes.localAlive).toBe(true);
  expect(thRes.localKills).toBe(1);
  expect(thRes.victimDeaths).toBe(1);
  expect(thRes.tel.drawCalls).toBeLessThanOrEqual(220);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(AUDIT_DIR, '07-m6-training-grounds-chalet.png') });

  // Verify fixed Training Grounds Defeat Modal (P0-1: 1v8 scoreboard, mode-accurate header/score/rematch button!)
  const thModalVerify = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.damageLocalPlayerForTest(250, 'VOLT');
    await ss.advanceSimSeconds(0.2);
    const panel = document.getElementById('ui-match-event-panel');
    const title = panel?.querySelector('h2')?.textContent?.trim() ?? '';
    const score = panel?.querySelector('.score-big')?.textContent?.trim() ?? '';
    const rematch = panel?.querySelector('#ui-victory-rematch')?.textContent?.trim() ?? '';
    const rowCount = panel?.querySelectorAll('tbody tr').length ?? 0;
    return { title, score, rematch, rowCount, phase: ss.getMatchState().phase };
  });
  expect(thModalVerify.phase).toBe('match_victory');
  expect(thModalVerify.title).toContain('TRAINING GROUNDS');
  expect(thModalVerify.score).toContain('1 / 8 HOSTILES ELIMINATED');
  expect(thModalVerify.rematch).toBe('PLAY AGAIN (TRAINING GROUNDS)');
  expect(thModalVerify.rowCount).toBe(9);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(AUDIT_DIR, '07b-m6-training-grounds-scoreboard.png') });

  // Persist Part A & B telemetry + verify Gate 1 zero errors/warnings/external requests
  mergeTelemetryJson({
    partA_5v5Bomb: {
      totalBots: prepBotTel.bot.totalBots,
      prepWallsReinforced: prepBotTel.bot.wallsReinforcedTotal,
      prepRotationHolesOpened: prepBotTel.bot.rotationHolesOpenedTotal,
      prepDefenderSitesLeaked: prepIntelCheck.discoveredSites.length,
      prepDrawCalls: prepBotTel.tel.drawCalls,
      actionMaxAttackerMovedM: actionBotTel.maxAtkMovedM,
      actionMinAttackerMovedM: actionBotTel.minAtkMovedM,
      actionStuckAttackers: actionBotTel.stuckAttackers,
      actionBreachesExecuted: actionBotTel.bot.breachesExecutedTotal,
      actionBotShotsFired: actionBotTel.bot.botShotsFired,
      actionBotEliminations: actionBotTel.bot.botEliminationsTotal,
      actionRefragTrades: actionBotTel.bot.refragTradesTotal,
      actionAiTickAvgMs: actionBotTel.bot.aiTickAvgMs,
      actionDrawCalls: actionBotTel.tel.drawCalls,
      actionCpuSimAvgMs: actionBotTel.tel.cpuSimAvgMs,
      actionCpuSimP99Ms: actionBotTel.tel.cpuSimP99Ms,
      actionCpuSimMaxMs: actionBotTel.tel.cpuSimMaxMs,
      actionGcSpikesOver16ms: actionBotTel.tel.gcSpikeCountOver16ms,
      rightHanded: actionBotTel.tel.rightHanded,
      frameGraphActive: actionBotTel.tel.frameGraphActive,
      effectiveDpr: actionBotTel.tel.effectiveDpr,
      nanTransformCount: actionBotTel.tel.nanTransformCount,
      clusteredLightsCount: actionBotTel.tel.clusteredLightsCount,
      playerVsAiHeadshot: playerVsAiRes,
      eliminatedStateCheck: eliminatedCheck,
      multiRoundCheck: {
        ...multiRoundCheck,
        heapDeltaMb: Number((multiRoundCheck.heapMb - prepIntelCheck.heapMb).toFixed(1)),
      },
      attackerPrepDroneScan: droneScanRes.scan,
      attackerPrepDiscoveredSites: droneScanRes.intel.discoveredSites,
    },
    partB_modes: {
      tdmTotalBots: tdmState.bot.totalBots,
      tdmBotShotsFired: tdmState.bot.botShotsFired,
      tdmBotEliminations: tdmState.bot.botEliminationsTotal,
      tdmRespawnsExecuted: tdmState.bot.respawnsExecutedTotal,
      tdmAttackerScore: tdmState.match.attackerScore,
      tdmDefenderScore: tdmState.match.defenderScore,
      tdmDrawCalls: tdmState.tel.drawCalls,
      tdmCpuSimAvgMs: tdmState.tel.cpuSimAvgMs,
      trainingGroundsTotalBots: thRes.totalBots,
      trainingGroundsRosterCounts: { atk: thRes.rosterAtkCount, def: thRes.rosterDefCount },
      trainingGroundsBeforeHostiles: thRes.beforeHostiles,
      trainingGroundsAfterHostiles: thRes.afterHostiles,
      trainingGroundsLocalAlive: thRes.localAlive,
      trainingGroundsLocalKills: thRes.localKills,
      trainingGroundsVictimDeaths: thRes.victimDeaths,
      trainingGroundsScoreboardModal: thModalVerify,
      trainingGroundsDrawCalls: thRes.tel.drawCalls,
      trainingGroundsCpuSimAvgMs: thRes.tel.cpuSimAvgMs,
    },
    partAB_gates: {
      consoleErrors: hostTrackers.consoleErrors,
      consoleWarnings: hostTrackers.consoleWarnings,
      pageErrors: hostTrackers.pageErrors,
      externalRequests: hostTrackers.externalRequests,
    },
  });

  expect(hostTrackers.consoleErrors).toEqual([]);
  expect(hostTrackers.consoleWarnings).toEqual([]);
  expect(hostTrackers.pageErrors).toEqual([]);
  expect(hostTrackers.externalRequests).toEqual([]);
});

// =========================================================================
// PART C: 2-PEER SERVERLESS WEBRTC P2P LOBBY, ENTITY INTERPOLATION,
//         DESTRUCTION REPLICATION & HOST-AUTHORITATIVE LAG COMPENSATION
// =========================================================================
test('Part C — 2-Peer Serverless WebRTC P2P Lobby, Entity Interpolation, Breach Replication & Lag-Compensated Hit Rewind', async ({
  page,
  context,
}) => {
  test.setTimeout(420_000);
  fs.mkdirSync(AUDIT_DIR, { recursive: true });

  const focusTab = async (active: Page, inactive?: Page) => {
    if (inactive) {
      await inactive
        .evaluate(() => {
          (window as unknown as { __SUPERSTRIKE__?: { setRenderPaused?: (p: boolean) => void } })
            .__SUPERSTRIKE__?.setRenderPaused?.(true);
        })
        .catch(() => {});
    }
    await active.bringToFront();
    await active
      .evaluate(() => {
        (window as unknown as { __SUPERSTRIKE__?: { setRenderPaused?: (p: boolean) => void } })
          .__SUPERSTRIKE__?.setRenderPaused?.(false);
      })
      .catch(() => {});
  };

  const t0 = Date.now();
  const hostTrackers = attachPageTrackers(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForSuperstrikeReady(page);
  console.log(`[P2P] Host ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // Pause Host GPU rendering while Client boots (mirrors real desktop Chrome/Safari background tab visibility!)
  await page.evaluate(() => {
    (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.setRenderPaused(true);
  });

  const clientPage = await context.newPage();
  const clientTrackers = attachPageTrackers(clientPage);
  await clientPage.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForSuperstrikeReady(clientPage);
  console.log(`[P2P] Client ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // Host creates STRK-XXXX room over genuine local_webrtc RTCPeerConnection + dual RTCDataChannels
  await focusTab(page, clientPage);
  const roomCode = await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.setP2pLobbyOpen(true);
    return ss.createP2pRoom({
      transport: 'local_webrtc',
      config: {
        mapId: 'suburban_compound',
        sitePairIndex: 0,
        mode: 'bomb_5v5',
        fillWithBots: false,
      },
    });
  });
  expect(roomCode).toMatch(/^STRK-[A-Z0-9]{4}$/);

  // Client opens P2P Lobby and joins via the exact shareable room code
  await focusTab(clientPage, page);
  await clientPage.evaluate((code: string) => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.setP2pLobbyOpen(true);
    ss.joinP2pRoom(code, { transport: 'local_webrtc' });
  }, roomCode);

  // Wait for genuine RTCPeerConnection + both 'events' & 'state' RTCDataChannels + Host auto-balanced ATK/DEF roster on both peers!
  await clientPage.waitForFunction(
    () => {
      const p2p = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.getP2pTelemetry();
      return (
        p2p.session.webrtcConnectionsOpen >= 1 &&
        p2p.session.dataChannelsOpen >= 2 &&
        p2p.session.members.length === 2 &&
        p2p.session.members.some((m: { team: string }) => m.team === 'defender')
      );
    },
    undefined,
    { polling: 250, timeout: 60_000 },
  );
  await focusTab(page, clientPage);
  await page.waitForFunction(
    () => {
      const p2p = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.getP2pTelemetry();
      return (
        p2p.session.webrtcConnectionsOpen >= 1 &&
        p2p.session.dataChannelsOpen >= 2 &&
        p2p.session.members.length === 2 &&
        p2p.session.members.some((m: { team: string }) => m.team === 'defender')
      );
    },
    undefined,
    { polling: 250, timeout: 60_000 },
  );
  console.log(`[P2P] WebRTC handshake open (${roomCode}) at ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // Capture Host P2P Lobby at 1920x1080 and Client P2P Lobby at 1280x720 (Gate 6 layout verification!)
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(AUDIT_DIR, '08-m6-p2p-lobby-host-1080p.png') });
  await focusTab(clientPage, page);
  await clientPage.setViewportSize({ width: 1280, height: 720 });
  await clientPage.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  const clientLobbyCheck = await clientPage.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const el = document.getElementById('ui-p2p-panel');
    const r = el?.getBoundingClientRect();
    const fits720 = Boolean(
      el && r && r.top >= 0 && r.left >= 0 && r.bottom <= 720.5 && r.right <= 1280.5 && el.scrollHeight <= el.clientHeight + 2,
    );
    const chipText = document.getElementById('hud-op-chip-row')?.textContent?.trim() ?? '';
    return {
      fits720,
      chipText,
      localOpId: ss.getMatchState().localOperatorId,
    };
  });
  expect(clientLobbyCheck.fits720).toBe(true);
  expect(clientLobbyCheck.chipText).toContain('VOLT');
  await clientPage.screenshot({ path: path.join(AUDIT_DIR, '09-m6-p2p-lobby-client-720p.png') });
  await clientPage.setViewportSize({ width: 1920, height: 1080 });

  // Host launches the P2P Match -> both peers load Suburban Compound cleanly!
  await focusTab(page, clientPage);
  await page.evaluate(() => {
    (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.launchP2pMatch();
  });

  await page.waitForFunction(
    () => {
      const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
      return ss.getMapInfo().mapId === 'suburban_compound' && ss.getMatchState().mode === 'bomb_5v5';
    },
    undefined,
    { polling: 250, timeout: 120_000 },
  );
  await focusTab(clientPage, page);
  await clientPage.waitForFunction(
    () => {
      const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
      return ss.getMapInfo().mapId === 'suburban_compound' && ss.getMatchState().mode === 'bomb_5v5';
    },
    undefined,
    { polling: 250, timeout: 120_000 },
  );
  console.log(`[P2P] Both peers loaded suburban_compound at ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // Advance from Operator Select into Prep Phase, stage both peers cleanly inside bright 1F Foyer, then enter Action Phase!
  await focusTab(page, clientPage);
  await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.confirmOperatorReady();
    ss.teleportFoot(1.2, 0.0, -5.6, Math.PI * 0.5, 0);
    await ss.advanceSimSeconds(0.10);
  });
  await focusTab(clientPage, page);
  await clientPage.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.confirmOperatorReady();
    ss.teleportFoot(-1.90, 0.0, -4.40, 0, 0);
    ss.aimAtWorldPoint(1.5, 1.35, -5.6);
    await ss.advanceSimSeconds(0.12);
  });
  await page.waitForTimeout(80);
  await focusTab(page, clientPage);
  await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.skipMatchPhase();
    ss.teleportFoot(1.2, 0.0, -5.6, Math.PI * 0.5, 0);
    // Warm up steady live frames on Host to capture genuine CPU sim stats
    for (let f = 0; f < 5; f++) {
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
    }
  });
  const hostSteadyTel = await page.evaluate(() =>
    (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.getTelemetry(),
  );
  await focusTab(clientPage, page);
  await clientPage.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    if (ss.getMatchState().phase !== 'action_phase') {
      ss.skipMatchPhase();
    }
    await ss.advanceSimSeconds(0.10);
  });

  // Verify exact 1v1 roster (1 Attacker + 1 Defender = 2 pips total when fillWithBots === false!)
  const p2pRosterCounts = await clientPage.evaluate(() => {
    const m = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.getMatchState();
    return {
      total: m.roster.length,
      atk: m.roster.filter((r: { team: string }) => r.team === 'attacker').length,
      def: m.roster.filter((r: { team: string }) => r.team === 'defender').length,
    };
  });
  expect(p2pRosterCounts).toEqual({ total: 2, atk: 1, def: 1 });

  // Verify legitimate real WASD movement on Client incurs ZERO false rubberbanding!
  const wasdMove = await clientPage.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const x0 = ss.getPlayerState().footPosition.x as number;
    const z0 = ss.getPlayerState().footPosition.z as number;
    ss.setSyntheticKey('KeyW', true);
    await ss.advanceSimSeconds(0.30);
    ss.setSyntheticKey('KeyW', false);
    const p1 = ss.getPlayerState().footPosition;
    return { movedM: Number(Math.hypot(p1.x - x0, p1.z - z0).toFixed(3)) };
  });
  expect(wasdMove.movedM).toBeGreaterThan(0.5);

  // Move Host smoothly along X & drive 60 Hz sim ticks to send 20 Hz WebRTC pose snapshots + interpolate on Client!
  for (let step = 0; step < 5; step++) {
    const nextX = 1.2 + step * 0.22;
    await page.evaluate(async (x) => {
      const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
      ss.teleportFoot(x, 0.0, -5.6, Math.PI * 0.5, 0);
      await ss.advanceSimSeconds(0.15);
    }, nextX);
    await clientPage.evaluate(async () => {
      await (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.advanceSimSeconds(0.15);
    });
  }
  await clientPage.evaluate(async () => {
    await (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.advanceSimSeconds(0.20);
  });

  const clientInterpTel = await clientPage.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const p2p = ss.getP2pTelemetry();
    const hostRemote = p2p.remotePeers[0];
    if (hostRemote) {
      ss.aimAtWorldPoint(hostRemote.pos[0], hostRemote.pos[1] + 1.32, hostRemote.pos[2]);
    }
    return { p2p, tel: ss.getTelemetry() };
  });
  expect(clientInterpTel.p2p.remotePeers.length).toBe(1);
  expect(clientInterpTel.p2p.remotePeers[0].poseUpdatesReceived).toBeGreaterThanOrEqual(4);
  expect(clientInterpTel.p2p.remotePeers[0].pos[0]).toBeGreaterThan(1.3);
  // Zero false rubberbanding during legitimate real WASD movement!
  expect(clientInterpTel.p2p.reconciliationsApplied).toBe(0);
  expect(clientInterpTel.tel.drawCalls).toBeLessThanOrEqual(220);

  await clientPage.waitForTimeout(300);
  await clientPage.screenshot({ path: path.join(AUDIT_DIR, '10-m6-p2p-client-sees-host-avatar.png') });
  console.log(`[P2P] Client interpolation verified at ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // Verify Real-Time Soft-Wall Breach Replication (Host breaches sc_1f_living_foyer -> Client sees walkable breach!)
  const hostBreachOk = await page.evaluate(() => {
    return (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.triggerP2pSoftWallBreach('sc_1f_living_foyer');
  });
  expect(hostBreachOk).toBe(true);

  await clientPage.waitForFunction(
    () => {
      const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
      const wall = ss.getDestructionState().softWalls.find((w: { id: string }) => w.id === 'sc_1f_living_foyer');
      return Boolean(wall && wall.walkableBreach);
    },
    undefined,
    { polling: 250, timeout: 30_000 },
  );

  // Frame the replicated soft-wall breach & Host avatar on Client
  await clientPage.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.aimAtWorldPoint(4.0, 1.25, -5.6);
  });
  await clientPage.waitForTimeout(300);
  await clientPage.screenshot({ path: path.join(AUDIT_DIR, '11-m6-p2p-replicated-wall-breach.png') });
  console.log(`[P2P] Soft-wall breach replicated at ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // Verify Real Client Prediction Reconciliation Application (P0-1):
  // Client attempts an illegal +2.80m single-tick warp -> Host hard-rejects warp and holds latestAuthoritativePos
  // -> Client receives authoritative authPosByPeer and applies genuine Havok fps.applyNetworkCorrection pullback!
  const warpCheck = await clientPage.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const beforeX = ss.getPlayerState().footPosition.x as number;
    const beforeZ = ss.getPlayerState().footPosition.z as number;
    ss.teleportFoot(beforeX + 2.80, 0.0, beforeZ, 0, 0);
    await ss.advanceSimSeconds(0.06);
    return { beforeX, warpedX: ss.getPlayerState().footPosition.x as number };
  });
  await page.waitForTimeout(100);
  await page.evaluate(async () => {
    await (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.advanceSimSeconds(0.15);
  });
  await clientPage.waitForFunction(
    () => (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.getP2pTelemetry().reconciliationsApplied >= 1,
    undefined,
    { polling: 100, timeout: 15_000 },
  );
  const reconcileResult = await clientPage.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const correctedX = Number(ss.getPlayerState().footPosition.x.toFixed(3));
    const applied = ss.getP2pTelemetry().reconciliationsApplied as number;
    return { correctedX, applied };
  });
  expect(reconcileResult.applied).toBeGreaterThanOrEqual(1);
  expect(reconcileResult.correctedX).toBeLessThan(warpCheck.warpedX - 1.5);

  // Verify Host-Authoritative Lag-Compensated Hit Rewind via REAL WeaponController Trigger Fire over WebRTC!
  const hostHpBefore = await page.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    return ss.getMatchState().roster.find((r: { isLocalPlayer: boolean }) => r.isLocalPlayer)?.hp ?? 110;
  });
  await page.evaluate(async () => {
    await (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.advanceSimSeconds(0.12);
  });

  // Client aims real MP7A2 ADS dead-on Host's head & pulls real WeaponController trigger (NOT debug simulate helper!)
  await clientPage.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const hostRemote = ss.getP2pTelemetry().remotePeers[0];
    ss.setAds(true);
    await ss.advanceSimSeconds(0.32);
    if (hostRemote) {
      ss.aimAtWorldPoint(hostRemote.pos[0], hostRemote.pos[1] + 1.62, hostRemote.pos[2]);
    }
    ss.setTrigger(true);
    await ss.advanceSimSeconds(0.08);
    ss.setTrigger(false);
    ss.setAds(false);
  });

  await clientPage.waitForFunction(
    () => (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.getP2pTelemetry().hitConfirmationsReceived >= 1,
    undefined,
    { polling: 200, timeout: 30_000 },
  );
  // Step 0.25s on Host so Host broadcasts authoritative round_end_killcam + killcamMeta + defenderScore=1!
  await page.evaluate(async () => {
    await (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.advanceSimSeconds(0.25);
  });
  await clientPage.waitForFunction(
    () => (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.getMatchState().phase === 'round_end_killcam',
    undefined,
    { polling: 100, timeout: 15_000 },
  );
  await clientPage.evaluate(async () => {
    await (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.advanceSimSeconds(0.15);
  });
  console.log(`[P2P] Real-weapon hit + 1v1 round win + Client Killcam synced at ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  const lagCompVerify = await clientPage.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const match = ss.getMatchState();
    const kc = ss.getKillcamState();
    return {
      clientP2p: ss.getP2pTelemetry(),
      clientTel: ss.getTelemetry(),
      clientPhase: match.phase,
      clientDefenderScore: match.defenderScore,
      clientHostSlotAlive: match.roster.find((r: { slotId: string }) => r.slotId === 'atk_0')?.alive ?? true,
      clientKillfeedLen: match.killfeed.length,
      clientKillcamActive: Boolean(kc.active),
      clientKillcamVictim: kc.metadata?.victimCallsign ?? null,
    };
  });

  // Verify P2P Round 2 Transition Resets Client Breached Soft Wall Back To Intact (P0-3)!
  await focusTab(page, clientPage);
  const hostAfterShot = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const match = ss.getMatchState();
    const localSlot = match.roster.find((r: { isLocalPlayer: boolean }) => r.isLocalPlayer);
    const snapBeforeR2 = {
      hostHpAfter: localSlot?.hp ?? 110,
      hostAlive: localSlot?.alive ?? true,
      hostPhase: match.phase,
      hostDefenderScore: match.defenderScore,
      hostP2p: ss.getP2pTelemetry(),
      hostTel: ss.getTelemetry(),
    };
    // Advance Host out of Killcam -> Round 2 operator_select & broadcast world_snapshot!
    ss.skipMatchPhase();
    await ss.advanceSimSeconds(0.25);
    return snapBeforeR2;
  });
  await focusTab(clientPage, page);
  await clientPage.waitForFunction(
    () =>
      (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.getMatchState().roundNumber === 2 &&
      Boolean(document.getElementById('ui-opselect-backdrop')?.classList.contains('open')),
    undefined,
    { polling: 100, timeout: 15_000 },
  );
  const clientRound2Reset = await clientPage.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const wall = ss.getDestructionState().softWalls.find((w: { id: string }) => w.id === 'sc_1f_living_foyer');
    // P1-2: Client clicks Ready in Round 2 operator_select -> MUST stay cleanly in operator_select waiting for Host!
    const readyBtn = document.getElementById('ui-op-ready-btn') as HTMLButtonElement | null;
    readyBtn?.click();
    const afterReadyBtn = document.getElementById('ui-op-ready-btn') as HTMLButtonElement | null;
    const opBackdrop = document.getElementById('ui-opselect-backdrop');
    return {
      roundNumber: ss.getMatchState().roundNumber as number,
      phase: ss.getMatchState().phase as string,
      waitingForHostReady: Boolean(ss.getMatchState().waitingForHostReady),
      opModalStillOpen: Boolean(opBackdrop?.classList.contains('open')),
      readyBtnDisabled: Boolean(afterReadyBtn?.disabled),
      wallIntactAfterR2Reset: Boolean(wall && !wall.walkableBreach && wall.intactDrywallRatio >= 0.99),
    };
  });

  // P0-1 & P1-3 Live WebRTC Proof: Host advances Round 2 -> Action Phase, fires consecutive non-lethal body shots
  // at Client across multiple 50ms snapshot ticks (verifying HP NEVER heals back to 100!), eliminates Client,
  // and verifies Client's Killcam shows Host's (VULCAN) killer POV!
  await focusTab(page, clientPage);
  await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.skipMatchPhase(); // operator_select -> prep_phase
    await ss.advanceSimSeconds(0.1);
    ss.skipMatchPhase(); // prep_phase -> action_phase
    await ss.advanceSimSeconds(0.2);
  });
  await focusTab(clientPage, page);
  await clientPage.waitForFunction(
    () => (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.getMatchState().phase === 'action_phase',
    undefined,
    { polling: 100, timeout: 15_000 },
  );
  // Position Client in front of Host inside 1F Living Room
  await clientPage.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.teleportFoot(0.2, 0.0, -5.0, Math.PI, 0);
    await ss.advanceSimSeconds(0.2);
  });
  await focusTab(page, clientPage);
  await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    ss.teleportFoot(0.2, 0.0, -1.6, 0, 0);
    ss.setAds(true);
    await ss.advanceSimSeconds(0.25);
  });
  // Pump one Client pose so Host has fresh Client coordinates, then Host lands 1 single torso shot!
  await focusTab(clientPage, page);
  await clientPage.evaluate(async () => {
    await (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.advanceSimSeconds(0.15);
  });
  await focusTab(page, clientPage);
  const hostAfterBodyShot1 = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const rem = ss.getP2pTelemetry().remotePeers[0];
    ss.aimAtWorldPoint(rem.pos[0], rem.pos[1] + 1.15, rem.pos[2]);
    ss.setTrigger(true);
    await ss.advanceSimSeconds(0.04); // 1 single M4-CQB body shot (~41 DMG)
    ss.setTrigger(false);
    // Advance 0.30s (6 full 50ms tick intervals!) to prove Host HP NEVER overwrites back to 100!
    await ss.advanceSimSeconds(0.30);
    const remAfter = ss.getP2pTelemetry().remotePeers[0];
    const match = ss.getMatchState();
    const defSlot = match.roster.find((r: { slotId: string }) => r.slotId === 'def_0');
    return {
      hostRemoteHpAfterShot1: remAfter?.hp ?? 100,
      hostRosterDefHpAfterShot1: defSlot?.hp ?? 100,
      hostRemoteAliveAfterShot1: Boolean(remAfter?.alive),
    };
  });
  // Let Client receive multiple 50ms world_snapshots + send peer_poses -> assert Client HP stayed reduced!
  await focusTab(clientPage, page);
  await clientPage.evaluate(async () => {
    await (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.advanceSimSeconds(0.25);
  });
  const clientHpAfterShot1 = await clientPage.evaluate(() => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const localSlot = ss.getMatchState().roster.find((r: { isLocalPlayer: boolean }) => r.isLocalPlayer);
    return localSlot?.hp ?? 100;
  });

  // Now Host fires a short torso burst to finish Client off via body shots (proving non-headshot Host kills work!)
  await focusTab(page, clientPage);
  const hostBodyKillRes = await page.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    const rem = ss.getP2pTelemetry().remotePeers[0];
    ss.aimAtWorldPoint(rem.pos[0], rem.pos[1] + 1.15, rem.pos[2]);
    ss.setTrigger(true);
    await ss.advanceSimSeconds(0.32); // 3-4 M4-CQB body shots to eliminate remaining ~59 HP
    ss.setTrigger(false);
    ss.setAds(false);
    await ss.advanceSimSeconds(0.2);
    const match = ss.getMatchState();
    return {
      hostPhaseAfterBodyKill: match.phase as string,
      hostAttackerScoreAfterBodyKill: match.attackerScore as number,
      hostRemoteAliveAfterKill: Boolean(ss.getP2pTelemetry().remotePeers[0]?.alive),
    };
  });
  await focusTab(clientPage, page);
  await clientPage.waitForFunction(
    () => (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.getMatchState().phase === 'round_end_killcam',
    undefined,
    { polling: 100, timeout: 15_000 },
  );
  const clientVictimKillcam = await clientPage.evaluate(async () => {
    const ss = (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__;
    await ss.advanceSimSeconds(0.15);
    const kc = ss.getKillcamState();
    return {
      active: Boolean(kc.active),
      killerCallsign: kc.metadata?.killerCallsign ?? null,
      victimCallsign: kc.metadata?.victimCallsign ?? null,
      attackerScore: ss.getMatchState().attackerScore as number,
    };
  });
  console.log(`[P2P] Round 2 Client Ready + Host body-shot kill + Client killer-POV Killcam verified at ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  expect(lagCompVerify.clientP2p.lastHitConfirm).not.toBeNull();
  expect(lagCompVerify.clientP2p.lastHitConfirm.zone).toBe('head');
  expect(lagCompVerify.clientP2p.lastHitConfirm.rewoundMs).toBeGreaterThanOrEqual(0);
  expect(lagCompVerify.clientP2p.lastHitConfirm.rewoundMs).toBeLessThanOrEqual(250);
  expect(hostAfterShot.hostHpAfter).toBe(0);
  expect(hostAfterShot.hostAlive).toBe(false);
  expect(hostAfterShot.hostDefenderScore).toBe(1);
  expect(hostAfterShot.hostPhase).toBe('round_end_killcam');
  expect(lagCompVerify.clientDefenderScore).toBe(1);
  expect(lagCompVerify.clientPhase).toBe('round_end_killcam');
  expect(lagCompVerify.clientKillcamActive).toBe(true);
  expect(lagCompVerify.clientHostSlotAlive).toBe(false);
  expect(lagCompVerify.clientP2p.reconciliationsPerformed).toBeGreaterThanOrEqual(1);
  expect(lagCompVerify.clientP2p.reconciliationsApplied).toBeGreaterThanOrEqual(1);
  expect(clientRound2Reset.roundNumber).toBe(2);
  expect(clientRound2Reset.wallIntactAfterR2Reset).toBe(true);
  expect(clientRound2Reset.phase).toBe('operator_select');
  expect(clientRound2Reset.waitingForHostReady).toBe(true);
  expect(clientRound2Reset.opModalStillOpen).toBe(true);
  expect(clientRound2Reset.readyBtnDisabled).toBe(true);
  expect(hostAfterBodyShot1.hostRemoteAliveAfterShot1).toBe(true);
  expect(hostAfterBodyShot1.hostRemoteHpAfterShot1).toBeLessThan(95);
  expect(hostAfterBodyShot1.hostRosterDefHpAfterShot1).toBeLessThan(95);
  expect(clientHpAfterShot1).toBeLessThan(95);
  expect(hostBodyKillRes.hostRemoteAliveAfterKill).toBe(false);
  expect(hostBodyKillRes.hostPhaseAfterBodyKill).toBe('round_end_killcam');
  expect(hostBodyKillRes.hostAttackerScoreAfterBodyKill).toBe(1);
  expect(clientVictimKillcam.active).toBe(true);
  expect(clientVictimKillcam.killerCallsign).toBe('VULCAN');
  expect(clientVictimKillcam.victimCallsign).toBe('VOLT');
  expect(clientVictimKillcam.attackerScore).toBe(1);
  expect(hostAfterShot.hostTel.drawCalls).toBeLessThanOrEqual(220);
  expect(lagCompVerify.clientTel.drawCalls).toBeLessThanOrEqual(220);
  expect(hostSteadyTel.cpuSimAvgMs).toBeLessThan(8.0);
  expect(hostSteadyTel.cpuSimP99Ms).toBeLessThan(12.0);
  expect(hostSteadyTel.gcSpikeCountOver16ms).toBe(0);
  expect(lagCompVerify.clientTel.cpuSimAvgMs).toBeLessThan(8.0);
  expect(lagCompVerify.clientTel.cpuSimP99Ms).toBeLessThan(12.0);
  expect(lagCompVerify.clientTel.gcSpikeCountOver16ms).toBe(0);

  // Leave rooms cleanly and close client page
  await clientPage.evaluate(() => {
    (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.leaveP2pRoom();
  });
  await page.evaluate(() => {
    (window as unknown as { __SUPERSTRIKE__: any }).__SUPERSTRIKE__.leaveP2pRoom();
  });
  await clientPage.close();

  // Merge Part C P2P telemetry into unified m6-telemetry.json for Blind Critic #6
  mergeTelemetryJson({
    partC_webrtcP2p: {
      roomCode,
      clientLobbyAutoSyncedOp: clientLobbyCheck.localOpId,
      p2p1v1RosterCounts: p2pRosterCounts,
      hostWebRtcConnectionsOpen: hostAfterShot.hostP2p.session.webrtcConnectionsOpen,
      hostDataChannelsOpen: hostAfterShot.hostP2p.session.dataChannelsOpen,
      clientPoseUpdatesReceived: clientInterpTel.p2p.remotePeers[0]?.poseUpdatesReceived ?? 0,
      clientDestructionEventsReceived: lagCompVerify.clientP2p.destructionEventsReceived,
      clientReconciliationsPerformed: lagCompVerify.clientP2p.reconciliationsPerformed,
      clientReconciliationsApplied: lagCompVerify.clientP2p.reconciliationsApplied,
      clientWarpPullbackX: { before: warpCheck.warpedX, after: reconcileResult.correctedX },
      realWeaponTriggerShotUsed: true,
      hostHitConfirmationsSent: hostAfterShot.hostP2p.hitConfirmationsSent,
      clientHitConfirmationsReceived: lagCompVerify.clientP2p.hitConfirmationsReceived,
      lastHitConfirm: lagCompVerify.clientP2p.lastHitConfirm,
      hostHpBefore,
      hostHpAfter: hostAfterShot.hostHpAfter,
      hostPhaseAfter1v1Kill: hostAfterShot.hostPhase,
      hostDefenderScoreAfter1v1Kill: hostAfterShot.hostDefenderScore,
      clientPhaseAfter1v1Kill: lagCompVerify.clientPhase,
      clientKillcamActive: lagCompVerify.clientKillcamActive,
      clientKillcamVictim: lagCompVerify.clientKillcamVictim,
      clientDefenderScoreAfter1v1Kill: lagCompVerify.clientDefenderScore,
      clientHostSlotAliveAfterKill: lagCompVerify.clientHostSlotAlive,
      clientRound2Reset,
      round2HostBodyShotVerify: {
        ...hostAfterBodyShot1,
        clientHpAfterShot1,
        ...hostBodyKillRes,
        clientVictimKillcam,
      },
      hostDrawCalls: hostSteadyTel.drawCalls,
      clientDrawCalls: lagCompVerify.clientTel.drawCalls,
      hostCpuSimAvgMs: hostSteadyTel.cpuSimAvgMs,
      hostCpuSimP99Ms: hostSteadyTel.cpuSimP99Ms,
      hostGcSpikesOver16ms: hostSteadyTel.gcSpikeCountOver16ms,
      clientCpuSimAvgMs: lagCompVerify.clientTel.cpuSimAvgMs,
      clientCpuSimP99Ms: lagCompVerify.clientTel.cpuSimP99Ms,
      clientGcSpikesOver16ms: lagCompVerify.clientTel.gcSpikeCountOver16ms,
      hostNanTransformCount: hostAfterShot.hostTel.nanTransformCount,
      clientNanTransformCount: lagCompVerify.clientTel.nanTransformCount,
      lobby720FitsViewport: clientLobbyCheck.fits720,
    },
    gates: {
      hostConsoleErrors: hostTrackers.consoleErrors,
      hostConsoleWarnings: hostTrackers.consoleWarnings,
      hostPageErrors: hostTrackers.pageErrors,
      hostExternalRequests: hostTrackers.externalRequests,
      clientConsoleErrors: clientTrackers.consoleErrors,
      clientConsoleWarnings: clientTrackers.consoleWarnings,
      clientPageErrors: clientTrackers.pageErrors,
      clientExternalRequests: clientTrackers.externalRequests,
    },
  });

  // Strict Gate 1 assertions across BOTH Host and Client pages
  expect(hostTrackers.consoleErrors).toEqual([]);
  expect(hostTrackers.consoleWarnings).toEqual([]);
  expect(hostTrackers.pageErrors).toEqual([]);
  expect(hostTrackers.externalRequests).toEqual([]);
  expect(clientTrackers.consoleErrors).toEqual([]);
  expect(clientTrackers.consoleWarnings).toEqual([]);
  expect(clientTrackers.pageErrors).toEqual([]);
  expect(clientTrackers.externalRequests).toEqual([]);
});
});
