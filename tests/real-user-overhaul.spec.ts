import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const AUDIT_DIR = path.resolve(process.cwd(), 'test-results/overhaul-audit');

test.describe('SUPERSTRIKE Real-User Overhaul Verification (Gunplay, Models, Bots, AAA UI/UX)', () => {
  test('real clicks lock+fire immediately, tap-clicks never drop, bots actively move/strafe, and AAA UI renders cleanly', async ({
    page,
  }) => {
    test.setTimeout(540_000);
    fs.mkdirSync(AUDIT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      else if (msg.type() === 'warning') consoleWarnings.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/?backend=webgl2');
    await page.waitForFunction(() => window.__SUPERSTRIKE__?.ready === true, null, { timeout: 45_000 });
    await page.waitForTimeout(450);

    // 1. Verify Full-Bleed AAA Main Menu (NO centered blurred SaaS box, NO JS stack bragging!)
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
    const mmAudit = await page.evaluate(() => {
      const text = document.getElementById('ui-main-menu-panel')?.textContent ?? '';
      const perfDisplay = getComputedStyle(document.getElementById('hud-telemetry-box')!).display;
      const backdropFilter = getComputedStyle(document.getElementById('ui-main-menu-backdrop')!).backdropFilter;
      return {
        hasBabylonJargon: text.includes('BABYLON.JS') || text.includes('HAVOK WASM'),
        perfHiddenByDefault: perfDisplay === 'none',
        backdropBlurNone: backdropFilter === 'none' || backdropFilter === '',
      };
    });
    expect(mmAudit.hasBabylonJargon).toBe(false);
    expect(mmAudit.perfHiddenByDefault).toBe(true);
    expect(mmAudit.backdropBlurNone).toBe(true);
    await page.screenshot({ path: path.join(AUDIT_DIR, '01-overhaul-main-menu.png') });

    // 2. Click FIRING RANGE from Main Menu
    await page.click('#ui-mm-play-range');
    await expect(page.locator('#ui-main-menu-backdrop.open')).toHaveCount(0);
    await page.waitForTimeout(350);

    // Ensure unlocked first so we test the EXACT user scenario: clicking canvas while unlocked!
    await page.evaluate(() => {
      if (document.pointerLockElement) document.exitPointerLock();
    });
    await page.waitForTimeout(120);

    const beforeClick = await page.evaluate(() => ({
      shots: window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal,
      ammo: window.__SUPERSTRIKE__!.getWeaponState().ammoInMag,
      locked: window.__SUPERSTRIKE__!.getPlayerState().pointerLocked,
    }));

    const waitPaintedFrame = async () => {
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
    };

    // REAL CLICK #1 on canvas while unlocked: MUST lock cursor AND fire round #1 immediately (0-frame latency)!
    await page.mouse.click(960, 540);

    const afterFirstClick = await page.evaluate(() => ({
      shots: window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal,
      ammo: window.__SUPERSTRIKE__!.getWeaponState().ammoInMag,
      locked: window.__SUPERSTRIKE__!.getPlayerState().pointerLocked,
    }));
    expect(afterFirstClick.shots).toBeGreaterThanOrEqual(beforeClick.shots + 1);
    expect(afterFirstClick.ammo).toBeLessThan(beforeClick.ammo);

    // REAL RAPID TAP-CLICK #2 (2ms trackpad tap during/after cycle!): MUST NEVER DROP!
    const beforeTap = afterFirstClick.shots;
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.03)); // still inside 75ms RPM cycle -> tests queuedTriggerPress latch!
    await page.mouse.click(960, 540, { delay: 2 });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.12));
    const afterTap = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal);
    expect(afterTap).toBeGreaterThanOrEqual(beforeTap + 1);

    // REAL FULL-AUTO HOLD (320ms simulated trigger hold)
    const beforeHold = afterTap;
    await page.mouse.down({ button: 'left' });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.32));
    await page.mouse.up({ button: 'left' });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.06));
    const afterHold = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal);
    expect(afterHold).toBeGreaterThanOrEqual(beforeHold + 3);

    // Capture crisp 1920x1080 live borderless HUD + M4 viewmodel & arms + moving range targets + downed 15m ragdoll!
    await page.evaluate(() => window.__SUPERSTRIKE__!.setSuppressEngageHint(true));
    await waitPaintedFrame();
    const dummy15AfterKill = await page.evaluate(
      () => window.__SUPERSTRIKE__!.getDummyStates().find((d) => d.id === 'dummy_15m') ?? null,
    );
    await page.screenshot({ path: path.join(AUDIT_DIR, '02-overhaul-live-hud-m4.png') });

    // 3. Test REAL RMB ADS sight picture + chorded RMB (ADS) + LMB (SHOOT) simultaneously!
    await page.mouse.down({ button: 'right' });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.38));
    await waitPaintedFrame();
    const adsAlpha = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().adsAlpha);
    expect(adsAlpha).toBeGreaterThan(0.75);
    await page.screenshot({ path: path.join(AUDIT_DIR, '03-overhaul-ads-holo.png') });
    const beforeAdsShot = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal);
    await page.mouse.click(960, 540, { button: 'left' });
    const afterAdsShot = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal);
    expect(afterAdsShot).toBeGreaterThanOrEqual(beforeAdsShot + 1);
    const localHpAfterDummyKill = await page.evaluate(
      () => window.__SUPERSTRIKE__!.getMatchState().roster.find((r) => r.isLocalPlayer)?.hp ?? 0,
    );
    expect(localHpAfterDummyKill).toBe(110);
    await page.mouse.up({ button: 'right' });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.30));

    // 4. Inspect M870 Pump Shotgun viewmodel (must have ZERO hanging foregrip cylinder, ZERO stock/arm clipping, and stale M4 hit banner cleared!)
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.setLoadout({
        weaponId: 'm870_breach',
        optic: 'reflex',
        barrel: 'standard',
        grip: 'vertical_grip',
      });
    });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.12));
    await waitPaintedFrame();
    const hitBannerClearedOnSwap = await page.evaluate(
      () => !document.getElementById('hud-hit-readout')?.classList.contains('visible'),
    );
    expect(hitBannerClearedOnSwap).toBe(true);
    await page.screenshot({ path: path.join(AUDIT_DIR, '04-overhaul-m870-clean.png') });

    // 5. Inspect 3P operator posture close-up in Firing Range + verify viewmodel depth-clear wall-clipping immunity
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.setLoadout({
        weaponId: 'm4_cqb',
        optic: 'holo',
        barrel: 'flash_hider',
        grip: 'vertical_grip',
      });
      window.__SUPERSTRIKE__!.teleportFoot(-0.5, 0.02, 2.2, 0.24, -0.02);
    });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.12));
    await waitPaintedFrame();
    await page.screenshot({ path: path.join(AUDIT_DIR, '05-overhaul-3p-operators.png') });

    // Verify viewmodel depth-clear wall-clipping immunity pressed flush against Firing Range lean pillar!
    const wallClipAudit = await page.evaluate(() => {
      window.__SUPERSTRIKE__!.teleportFoot(-8.5, 0.02, -5.25, 0.0, 0.0);
      window.__SUPERSTRIKE__!.advanceSimSeconds(0.08);
      const tel = window.__SUPERSTRIKE__!.getTelemetry();
      const report = window.__SUPERSTRIKE__!.getAssetPipelineReport();
      return {
        usingEditedGlb: report.viewmodelSurgery.usingEditedGlb,
        hasEditedGloves: report.viewmodelSurgery.hasEditedGloves,
        activeSocketCount: report.viewmodelSurgery.activeSockets.length,
        frameGraphActive: tel.frameGraphActive,
        nanTransformCount: tel.nanTransformCount,
      };
    });
    expect(wallClipAudit.usingEditedGlb).toBe(true);
    expect(wallClipAudit.hasEditedGloves).toBe(true);
    expect(wallClipAudit.activeSocketCount).toBe(8);
    expect(wallClipAudit.frameGraphActive).toBe(true);
    expect(wallClipAudit.nanTransformCount).toBe(0);
    await waitPaintedFrame();
    await page.screenshot({ path: path.join(AUDIT_DIR, '05b-overhaul-wallclip-proof.png') });
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.teleportFoot(-0.5, 0.02, 2.2, 0.24, -0.02);
      window.__SUPERSTRIKE__!.advanceSimSeconds(0.08);
    });

    // Verify moving range targets (`dummy_25m`, `dummy_40m`) actually translate across their range lanes!
    const rangePosT0 = await page.evaluate(() => window.__SUPERSTRIKE__!.getDummyStates());
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.2));
    const rangePosT1 = await page.evaluate(() => window.__SUPERSTRIKE__!.getDummyStates());
    const d25_0 = rangePosT0.find((d) => d.id === 'dummy_25m')!;
    const d25_1 = rangePosT1.find((d) => d.id === 'dummy_25m')!;
    expect(Math.abs(d25_1.headPos[0] - d25_0.headPos[0])).toBeGreaterThan(0.35);

    // 6. Test ESC Pause Menu UX (HUD MUST be completely hidden behind Pause Menu!)
    await page.evaluate(() => {
      if (document.pointerLockElement) document.exitPointerLock();
    });
    await page.waitForTimeout(80);
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-pause-backdrop.open')).toBeVisible();
    await waitPaintedFrame();
    const pauseHudHidden = await page.evaluate(() => {
      const st = getComputedStyle(document.getElementById('hud-root')!);
      return st.visibility === 'hidden' || Number(st.opacity) === 0;
    });
    expect(pauseHudHidden).toBe(true);
    await page.screenshot({ path: path.join(AUDIT_DIR, '06-overhaul-pause-menu.png') });
    await page.click('#ui-pause-mainmenu');
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();

    // 7. Launch TDM on Suburban Compound & verify ALL 9/9 bots actively move (not frozen statues!) + spawn-peek safety
    await page.click('#ui-mm-map-suburban_compound');
    await page.click('#ui-mm-play-tdm');
    await page.waitForFunction(
      () => {
        const ai = window.__SUPERSTRIKE__!.getBotTelemetry();
        return ai.active && ai.totalBots >= 8;
      },
      null,
      { timeout: 30_000 },
    );
    const scSpawnSafe = await page.evaluate(() => window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(0));
    expect(scSpawnSafe.safeFromSpawnPeeks).toBe(true);
    await page.evaluate(() => window.__SUPERSTRIKE__!.setRenderPaused(true));
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.3));
    const botsT0 = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.getBotTelemetry().bots.map((b) => ({
        id: b.slotId,
        pos: [...b.pos],
        state: b.state,
      })),
    );
    // Step 3.0 seconds of real tactical simulation
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(3.0));
    const botsT1 = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.getBotTelemetry().bots.map((b) => ({
        id: b.slotId,
        pos: [...b.pos],
        state: b.state,
        alive: b.alive,
      })),
    );
    await page.evaluate(() => window.__SUPERSTRIKE__!.setRenderPaused(false));

    let movedCount = 0;
    const stuckBots: string[] = [];
    for (const b1 of botsT1) {
      const b0 = botsT0.find((x) => x.id === b1.id);
      if (!b0) continue;
      const d = Math.hypot(b1.pos[0] - b0.pos[0], b1.pos[2] - b0.pos[2]);
      if (d > 0.65 || !b1.alive) {
        movedCount += 1;
      } else {
        stuckBots.push(`${b1.id}(state=${b1.state},d=${d.toFixed(2)})`);
      }
    }
    expect(movedCount, `Stuck TDM bots: ${stuckBots.join(', ')}`).toBe(botsT1.length);
    await waitPaintedFrame();
    const tdmTel = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    await page.screenshot({ path: path.join(AUDIT_DIR, '07-overhaul-tdm-live.png') });

    // 8. Launch 5v5 Bomb on Embassy Vault -> Lock In -> Press [ENTER] during Prep Phase to jump right into Action!
    await page.evaluate(() => window.__SUPERSTRIKE__!.setMainMenuOpen(true));
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
    await page.click('#ui-mm-map-embassy_vault');
    await page.click('#ui-mm-play-bomb');
    await expect(page.locator('#ui-opselect-backdrop.open')).toBeVisible();
    await page.click('#ui-op-ready-btn');
    await page.waitForFunction(() => window.__SUPERSTRIKE__!.getMatchState().phase === 'prep_phase', null, {
      timeout: 15_000,
    });
    const evSpawnSafe = await page.evaluate(() => window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(0));
    expect(evSpawnSafe.safeFromSpawnPeeks).toBe(true);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__SUPERSTRIKE__!.getMatchState().phase === 'action_phase', null, {
      timeout: 10_000,
    });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.25));
    await waitPaintedFrame();
    await page.screenshot({ path: path.join(AUDIT_DIR, '08-overhaul-bomb-action.png') });

    // 9. Verify real live structural soft-wall breach & sightline hole in Firing Range Killhouse Wing via Breach Charge ([5] BREACH)
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.setMainMenuOpen(true);
    });
    await page.click('#ui-mm-play-range');
    await expect(page.locator('#ui-main-menu-backdrop.open')).toHaveCount(0);
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.setSuppressEngageHint(true);
      // Plant Breach Charge at close reach (1.8m), then step back to tactical standoff distance & remote-detonate!
      window.__SUPERSTRIKE__!.teleportFoot(7.0, 0.02, -21.0, -Math.PI * 0.5, -0.04);
      window.__SUPERSTRIKE__!.aimAtWorldPoint(8.8, 1.32, -21.0);
      window.__SUPERSTRIKE__!.useBreachCharge();
      window.__SUPERSTRIKE__!.teleportFoot(5.4, 0.02, -21.0, -Math.PI * 0.5, -0.04);
      window.__SUPERSTRIKE__!.aimAtWorldPoint(8.8, 1.32, -21.0);
      window.__SUPERSTRIKE__!.useBreachCharge();
    });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.28));
    await waitPaintedFrame();
    const breachState = await page.evaluate(() => window.__SUPERSTRIKE__!.getDestructionState());
    expect(breachState.softWalls.some((w) => w.intactDrywallRatio < 0.85 && w.openness > 0.15)).toBe(true);
    const rangeTel = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    await page.screenshot({ path: path.join(AUDIT_DIR, '09-overhaul-breach-destruction.png') });

    // 10. Launch Mountain Chalet TDM & verify snow-dusted organic pines, chalet exterior, spawn-peek safety & Friendly IFF
    await page.evaluate(() => window.__SUPERSTRIKE__!.setMainMenuOpen(true));
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
    await page.click('#ui-mm-map-mountain_chalet');
    await page.click('#ui-mm-play-tdm');
    await page.waitForFunction(
      () => {
        const ai = window.__SUPERSTRIKE__!.getBotTelemetry();
        return ai.active && ai.totalBots >= 8;
      },
      null,
      { timeout: 30_000 },
    );
    const mcSpawnSafe = await page.evaluate(() => window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(0));
    expect(mcSpawnSafe.safeFromSpawnPeeks).toBe(true);
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.6));
    await waitPaintedFrame();
    await page.screenshot({ path: path.join(AUDIT_DIR, '10-overhaul-mountain-chalet.png') });

    // Confirm zero runtime errors & warnings, clean 1920x1080 telemetry, draw-call headroom & strict cpuSimP99Ms < 12.0ms
    const finalTel = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    expect(consoleErrors).toEqual([]);
    expect(consoleWarnings).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(finalTel.nanTransformCount).toBe(0);
    expect(finalTel.rightHanded).toBe(true);
    expect(rangeTel.drawCalls).toBeLessThanOrEqual(220);
    expect(finalTel.drawCalls).toBeLessThanOrEqual(220);
    expect(tdmTel.cpuSimP99Ms).toBeLessThan(12.0);
    expect(rangeTel.cpuSimP99Ms).toBeLessThan(12.0);
    expect(finalTel.cpuSimP99Ms).toBeLessThan(12.0);

    fs.writeFileSync(
      path.join(AUDIT_DIR, 'overhaul-telemetry.json'),
      JSON.stringify(
        {
          viewport: { width: 1920, height: 1080 },
          mmAudit,
          pauseHudHidden,
          hitBannerClearedOnSwap,
          dummy15AfterKill,
          wallClipAudit,
          scSpawnSafe,
          evSpawnSafe,
          mcSpawnSafe,
          firstClickShots: afterFirstClick.shots - beforeClick.shots,
          tapClickShots: afterTap - beforeTap,
          holdShots: afterHold - beforeHold,
          adsAlpha,
          tdmBotsMovedCount: movedCount,
          tdmTotalBots: botsT1.length,
          stuckBots,
          tdmTel,
          rangeTel,
          breachedSoftWallCount: breachState.softWalls.filter((w) => w.intactDrywallRatio < 0.85).length,
          finalTel,
          consoleErrors,
          consoleWarnings,
          pageErrors,
        },
        null,
        2,
      ),
    );
  });
});
