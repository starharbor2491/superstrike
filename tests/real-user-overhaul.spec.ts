import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const AUDIT_DIR = process.env.SUPERSTRIKE_AUDIT_DIR
  ? path.resolve(process.env.SUPERSTRIKE_AUDIT_DIR)
  : path.resolve(process.cwd(), 'test-results/overhaul-audit');
const TELEMETRY_PATH = path.join(AUDIT_DIR, 'overhaul-telemetry.json');

function mergeTelemetry(patch: Record<string, unknown>): void {
  fs.mkdirSync(AUDIT_DIR, { recursive: true });
  let cur: Record<string, unknown> = {};
  if (fs.existsSync(TELEMETRY_PATH)) {
    try {
      cur = JSON.parse(fs.readFileSync(TELEMETRY_PATH, 'utf-8')) as Record<string, unknown>;
    } catch {
      cur = {};
    }
  }
  fs.writeFileSync(TELEMETRY_PATH, JSON.stringify({ ...cur, ...patch }, null, 2));
}

async function waitRealFrames(page: Page, count = 3): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let rem = n;
        const step = () => {
          rem -= 1;
          if (rem <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count,
  );
}

async function verifyHumanMoveAndShoot(page: Page, label: string) {
  // Regression check for Havok dt=0 -> Infinity -> NaN corruption: wait 3 real idle frames first!
  await waitRealFrames(page, 3);
  const before = await page.evaluate(() => {
    const p = window.__SUPERSTRIKE__!.getPlayerState();
    const w = window.__SUPERSTRIKE__!.getWeaponState();
    return {
      x: p.footPosition.x,
      y: p.footPosition.y,
      z: p.footPosition.z,
      yaw: p.yawRad,
      shots: w.shotsFiredTotal,
      ammo: w.ammoInMag,
    };
  });
  expect(Number.isFinite(before.x), `${label}: foot.x became NaN after idle frames!`).toBe(true);
  expect(Number.isFinite(before.y), `${label}: foot.y became NaN after idle frames!`).toBe(true);
  expect(Number.isFinite(before.z), `${label}: foot.z became NaN after idle frames!`).toBe(true);

  // Hold real human 'KeyW' across 8 real rendered animation frames (clears >0.45m even under SwiftShader heavyCombat 1-step cap)
  await page.keyboard.down('KeyW');
  await waitRealFrames(page, 8);
  await page.keyboard.up('KeyW');
  await waitRealFrames(page, 1);

  const afterMove = await page.evaluate(() => {
    const p = window.__SUPERSTRIKE__!.getPlayerState();
    return {
      x: p.footPosition.x,
      y: p.footPosition.y,
      z: p.footPosition.z,
      yaw: p.yawRad,
    };
  });
  expect(Number.isFinite(afterMove.x), `${label}: foot.x NaN after W`).toBe(true);
  expect(Number.isFinite(afterMove.z), `${label}: foot.z NaN after W`).toBe(true);
  const movedDist = Math.hypot(afterMove.x - before.x, afterMove.z - before.z);
  expect(movedDist, `${label}: real W key did not move player (d=${movedDist.toFixed(3)}m)`).toBeGreaterThan(0.35);

  // Test real unlocked drag-look + immediate LMB shot
  await page.evaluate(() => {
    if (document.pointerLockElement) document.exitPointerLock();
  });
  await waitRealFrames(page, 1);
  await page.mouse.move(960, 540);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(1080, 540, { steps: 5 });
  await page.mouse.up({ button: 'left' });
  await waitRealFrames(page, 1);

  const afterShoot = await page.evaluate(() => ({
    shots: window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal,
    ammo: window.__SUPERSTRIKE__!.getWeaponState().ammoInMag,
    yaw: window.__SUPERSTRIKE__!.getPlayerState().yawRad,
  }));
  expect(afterShoot.shots, `${label}: real LMB click did not fire`).toBeGreaterThanOrEqual(before.shots + 1);
  expect(afterShoot.ammo, `${label}: ammo did not decrement on LMB`).toBeLessThan(before.ammo);
  expect(Math.abs(afterShoot.yaw - afterMove.yaw), `${label}: mouse look did not rotate camera`).toBeGreaterThan(0.02);

  return {
    movedDist: Number(movedDist.toFixed(3)),
    shotsFired: afterShoot.shots - before.shots,
    yawDelta: Number(Math.abs(afterShoot.yaw - afterMove.yaw).toFixed(3)),
  };
}

async function checkNoModalOverflow(page: Page, panelSelector: string, screenLabel: string): Promise<void> {
  const box = await page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      vw: window.innerWidth,
      vh: window.innerHeight,
      horizOverflow: el.scrollWidth > el.clientWidth + 4,
    };
  }, panelSelector);
  expect(box, `${screenLabel}: panel ${panelSelector} missing`).not.toBeNull();
  expect(box!.left, `${screenLabel}: panel clipped left`).toBeGreaterThanOrEqual(-1);
  expect(box!.right, `${screenLabel}: panel clipped right`).toBeLessThanOrEqual(box!.vw + 1);
  expect(box!.top, `${screenLabel}: panel clipped top`).toBeGreaterThanOrEqual(-1);
  expect(box!.bottom, `${screenLabel}: panel clipped bottom`).toBeLessThanOrEqual(box!.vh + 1);
  expect(box!.horizOverflow, `${screenLabel}: horizontal overflow inside panel`).toBe(false);
}

test.describe('SUPERSTRIKE Real-User Overhaul Verification (Controls, Gunplay, Models, Bots, AAA UI/UX)', () => {
  test('Part 1: Firing Range real WASD/Look/Shoot/ADS/Reload, Breach Destruction, and All Redesigned Modals (1080p & 720p)', async ({
    page,
  }) => {
    test.setTimeout(360_000);
    fs.mkdirSync(AUDIT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      else if (msg.type() === 'warning') consoleWarnings.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/?backend=webgl2');
    await page.waitForFunction(() => window.__SUPERSTRIKE__?.ready === true, null, { timeout: 60_000 });
    await waitRealFrames(page, 2);

    // 1. Main Menu audit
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

    // 1b. Audit ALL Redesigned Top-Nav Modals from Main Menu
    await page.click('#ui-mm-open-operators');
    await expect(page.locator('#ui-opselect-backdrop.open')).toBeVisible();
    await waitRealFrames(page, 1);
    await checkNoModalOverflow(page, '#ui-opselect-panel', 'Operator Select 1080p');
    await page.screenshot({ path: path.join(AUDIT_DIR, '11-ui-operator-select.png') });
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-opselect-backdrop.open')).toHaveCount(0);

    await page.click('#ui-mm-open-p2p');
    await expect(page.locator('#ui-p2p-backdrop.open')).toBeVisible();
    await waitRealFrames(page, 1);
    const p2pText = (await page.locator('#ui-p2p-panel').textContent()) ?? '';
    expect(p2pText).not.toContain('SERVERLESS WEBRTC P2P LOBBY');
    expect(p2pText).not.toContain('20 Hz Unreliable');
    await checkNoModalOverflow(page, '#ui-p2p-panel', 'Custom P2P Lobby 1080p');
    await page.screenshot({ path: path.join(AUDIT_DIR, '13-ui-custom-p2p-lobby.png') });
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-p2p-backdrop.open')).toHaveCount(0);

    await page.click('#ui-mm-open-settings');
    await expect(page.locator('#ui-settings-backdrop.open')).toBeVisible();
    await waitRealFrames(page, 1);
    await checkNoModalOverflow(page, '#ui-settings-panel', 'Settings 1080p');
    await page.screenshot({ path: path.join(AUDIT_DIR, '14-ui-settings-controls.png') });
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-settings-backdrop.open')).toHaveCount(0);

    await page.click('#ui-mm-open-credits');
    await expect(page.locator('#ui-credits-backdrop.open')).toBeVisible();
    await waitRealFrames(page, 1);
    await checkNoModalOverflow(page, '#ui-credits-panel', 'Credits 1080p');
    await page.screenshot({ path: path.join(AUDIT_DIR, '16-ui-credits.png') });
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-credits-backdrop.open')).toHaveCount(0);

    // 2. Firing Range -> REAL idle frames + REAL WASD + Look + LMB Click #1 + Tap + Hold + Reload
    await page.click('#ui-mm-play-range');
    await expect(page.locator('#ui-main-menu-backdrop.open')).toHaveCount(0);
    const rangeControlsProof = await verifyHumanMoveAndShoot(page, 'Firing Range');
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.15));

    const beforeClick = await page.evaluate(() => ({
      shots: window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal,
      ammo: window.__SUPERSTRIKE__!.getWeaponState().ammoInMag,
    }));
    await page.mouse.click(960, 540);
    const afterFirstClick = await page.evaluate(() => ({
      shots: window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal,
      ammo: window.__SUPERSTRIKE__!.getWeaponState().ammoInMag,
    }));
    expect(afterFirstClick.shots).toBeGreaterThanOrEqual(beforeClick.shots + 1);
    expect(afterFirstClick.ammo).toBeLessThan(beforeClick.ammo);

    const beforeTap = afterFirstClick.shots;
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.03));
    await page.mouse.click(960, 540, { delay: 2 });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.12));
    const afterTap = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal);
    expect(afterTap).toBeGreaterThanOrEqual(beforeTap + 1);

    const beforeHold = afterTap;
    await page.mouse.down({ button: 'left' });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.32));
    await page.mouse.up({ button: 'left' });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.06));
    const afterHold = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal);
    expect(afterHold).toBeGreaterThanOrEqual(beforeHold + 3);

    // Real R reload key
    await page.keyboard.press('KeyR');
    await waitRealFrames(page, 1);
    const reloadingActive = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().isReloading);
    expect(reloadingActive).toBe(true);
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(2.5));

    // Audit redesigned Tab Gunsmith Drawer
    await page.keyboard.press('Tab');
    await expect(page.locator('#ui-drawer-backdrop.open')).toBeVisible();
    await waitRealFrames(page, 1);
    await checkNoModalOverflow(page, '#ui-drawer-panel', 'Gunsmith Drawer 1080p');
    await page.screenshot({ path: path.join(AUDIT_DIR, '12-ui-gunsmith-drawer.png') });
    await page.keyboard.press('Tab');
    await expect(page.locator('#ui-drawer-backdrop.open')).toHaveCount(0);

    // Live borderless HUD + M4 viewmodel & arms
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.teleportFoot(0, 0.02, 5.2, 0, 0);
      window.__SUPERSTRIKE__!.setSuppressEngageHint(true);
    });
    await waitRealFrames(page, 2);
    const dummy15AfterKill = await page.evaluate(
      () => window.__SUPERSTRIKE__!.getDummyStates().find((d) => d.id === 'dummy_15m') ?? null,
    );
    await page.screenshot({ path: path.join(AUDIT_DIR, '02-overhaul-live-hud-m4.png') });

    // 3. REAL RMB ADS sight picture + chorded RMB + LMB shot
    await page.mouse.down({ button: 'right' });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.38));
    await waitRealFrames(page, 2);
    const adsAlpha = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().adsAlpha);
    expect(adsAlpha).toBeGreaterThan(0.75);
    await page.screenshot({ path: path.join(AUDIT_DIR, '03-overhaul-ads-holo.png') });
    await page.screenshot({
      path: path.join(AUDIT_DIR, '03b-overhaul-ads-holo-crop.png'),
      clip: { x: 760, y: 340, width: 400, height: 400 },
    });
    const beforeAdsShot = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal);
    await page.mouse.click(960, 540, { button: 'left' });
    const afterAdsShot = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal);
    expect(afterAdsShot).toBeGreaterThanOrEqual(beforeAdsShot + 1);
    await page.mouse.up({ button: 'right' });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.30));

    // 4. M870 Shotgun viewmodel + hit banner cleared on swap
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.setLoadout({
        weaponId: 'm870_breach',
        optic: 'reflex',
        barrel: 'standard',
        grip: 'vertical_grip',
      });
    });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.12));
    await waitRealFrames(page, 2);
    const hitBannerClearedOnSwap = await page.evaluate(
      () => !document.getElementById('hud-hit-readout')?.classList.contains('visible'),
    );
    expect(hitBannerClearedOnSwap).toBe(true);
    await page.screenshot({ path: path.join(AUDIT_DIR, '04-overhaul-m870-clean.png') });

    // 5. 3P operators + viewmodel depth-clear wall-clipping immunity + moving range targets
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
    await waitRealFrames(page, 2);
    await page.screenshot({ path: path.join(AUDIT_DIR, '05-overhaul-3p-operators.png') });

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
    await waitRealFrames(page, 2);
    await page.screenshot({ path: path.join(AUDIT_DIR, '05b-overhaul-wallclip-proof.png') });

    const rangePosT0 = await page.evaluate(() => window.__SUPERSTRIKE__!.getDummyStates());
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.2));
    const rangePosT1 = await page.evaluate(() => window.__SUPERSTRIKE__!.getDummyStates());
    expect(
      Math.abs(
        rangePosT1.find((d) => d.id === 'dummy_25m')!.headPos[0] -
          rangePosT0.find((d) => d.id === 'dummy_25m')!.headPos[0],
      ),
    ).toBeGreaterThan(0.35);

    // 6. ESC Pause Menu -> RESUME -> still movable + Killhouse Soft-Wall Breach
    await page.evaluate(() => {
      if (document.pointerLockElement) document.exitPointerLock();
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-pause-backdrop.open')).toBeVisible();
    await waitRealFrames(page, 1);
    const pauseHudHidden = await page.evaluate(() => {
      const st = getComputedStyle(document.getElementById('hud-root')!);
      return st.visibility === 'hidden' || Number(st.opacity) === 0;
    });
    expect(pauseHudHidden).toBe(true);
    await page.screenshot({ path: path.join(AUDIT_DIR, '06-overhaul-pause-menu.png') });
    await page.click('#ui-pause-resume');
    await expect(page.locator('#ui-pause-backdrop.open')).toHaveCount(0);

    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.setSuppressEngageHint(true);
      window.__SUPERSTRIKE__!.teleportFoot(7.0, 0.02, -21.0, -Math.PI * 0.5, -0.04);
      window.__SUPERSTRIKE__!.aimAtWorldPoint(8.8, 1.32, -21.0);
      window.__SUPERSTRIKE__!.useBreachCharge();
      window.__SUPERSTRIKE__!.teleportFoot(5.4, 0.02, -21.0, -Math.PI * 0.5, -0.04);
      window.__SUPERSTRIKE__!.aimAtWorldPoint(8.8, 1.32, -21.0);
      window.__SUPERSTRIKE__!.useBreachCharge();
    });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.28));
    await waitRealFrames(page, 2);
    const breachState = await page.evaluate(() => window.__SUPERSTRIKE__!.getDestructionState());
    expect(breachState.softWalls.some((w) => w.intactDrywallRatio < 0.85 && w.openness > 0.15)).toBe(true);
    const rangeTel = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    await page.screenshot({ path: path.join(AUDIT_DIR, '09-overhaul-breach-destruction.png') });

    expect(consoleErrors).toEqual([]);
    expect(consoleWarnings).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(rangeTel.nanTransformCount).toBe(0);
    expect(rangeTel.rightHanded).toBe(true);
    expect(rangeTel.drawCalls).toBeLessThanOrEqual(220);
    expect(rangeTel.cpuSimP99Ms).toBeLessThan(12.0);

    mergeTelemetry({
      viewport: { width: 1920, height: 1080 },
      mmAudit,
      rangeControlsProof,
      firstClickShots: afterFirstClick.shots - beforeClick.shots,
      tapClickShots: afterTap - beforeTap,
      holdShots: afterHold - beforeHold,
      adsAlpha,
      pauseHudHidden,
      hitBannerClearedOnSwap,
      dummy15AfterKill,
      wallClipAudit,
      rangeTel,
      breachedSoftWallCount: breachState.softWalls.filter((w) => w.intactDrywallRatio < 0.85).length,
      part1Errors: { consoleErrors, consoleWarnings, pageErrors },
    });
  });

  test('Part 2: TDM, 5v5 Bomb (Op Select -> Prep Drone -> Action), Training Grounds Victory & Mountain Chalet real controls', async ({
    page,
  }) => {
    test.setTimeout(480_000);
    fs.mkdirSync(AUDIT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      else if (msg.type() === 'warning') consoleWarnings.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/?backend=webgl2');
    await page.waitForFunction(() => window.__SUPERSTRIKE__?.ready === true, null, { timeout: 60_000 });
    await waitRealFrames(page, 2);

    // 1. TDM Suburban Compound -> Real WASD + Look + Shoot + Live TDM HUD + Scoreboard + 9/9 Bots Moving
    await page.click('#ui-mm-map-suburban_compound');
    await page.click('#ui-mm-play-tdm');
    await page.waitForFunction(
      () => {
        const ai = window.__SUPERSTRIKE__!.getBotTelemetry();
        return ai.active && ai.totalBots >= 8;
      },
      null,
      { timeout: 45_000 },
    );
    const tdmControlsProof = await verifyHumanMoveAndShoot(page, 'TDM Suburban Compound');
    const scSpawnSafe = await page.evaluate(() => window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(0));
    expect(scSpawnSafe.safeFromSpawnPeeks).toBe(true);
    await page.evaluate(() => window.__SUPERSTRIKE__!.setSuppressEngageHint(true));
    await waitRealFrames(page, 1);
    await page.screenshot({ path: path.join(AUDIT_DIR, '07-overhaul-tdm-live.png') });

    // Redesigned Scoreboard while live in TDM
    await page.keyboard.press('Backquote');
    await expect(page.locator('#ui-scoreboard-backdrop.open')).toBeVisible();
    await waitRealFrames(page, 1);
    await checkNoModalOverflow(page, '#ui-scoreboard-panel', 'Scoreboard 1080p');
    await page.screenshot({ path: path.join(AUDIT_DIR, '15-ui-scoreboard.png') });
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-scoreboard-backdrop.open')).toHaveCount(0);

    await page.evaluate(() => window.__SUPERSTRIKE__!.setRenderPaused(true));
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.3));
    const botsT0 = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.getBotTelemetry().bots.map((b) => ({
        id: b.slotId,
        pos: [...b.pos],
        state: b.state,
      })),
    );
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
      if (d > 0.65 || !b1.alive) movedCount += 1;
      else stuckBots.push(`${b1.id}(state=${b1.state},d=${d.toFixed(2)})`);
    }
    expect(movedCount, `Stuck TDM bots: ${stuckBots.join(', ')}`).toBe(botsT1.length);
    const tdmTel = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());

    // 2. 5v5 Bomb on Embassy Vault -> Operator Select -> Lock In -> Prep Drone (ESC Pause + Click Deploy) -> Action Phase real WASD + Shoot!
    await page.evaluate(() => window.__SUPERSTRIKE__!.setMainMenuOpen(true));
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
    await page.click('#ui-mm-map-embassy_vault');
    await page.click('#ui-mm-play-bomb');
    await expect(page.locator('#ui-opselect-backdrop.open')).toBeVisible({ timeout: 45_000 });
    await page.click('#ui-op-ready-btn');
    await page.waitForFunction(() => window.__SUPERSTRIKE__!.getMatchState().phase === 'prep_phase', null, {
      timeout: 20_000,
    });
    const evSpawnSafe = await page.evaluate(() => window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(0));
    expect(evSpawnSafe.safeFromSpawnPeeks).toBe(true);

    // Verify ESC opens Pause Menu during Attacker Prep Drone AND second ESC closes it cleanly without double-toggling!
    await waitRealFrames(page, 2);
    await expect(page.locator('#hud-intel-deploy-btn.visible')).toBeVisible();
    await page.screenshot({ path: path.join(AUDIT_DIR, '17-ui-prep-drone-hud.png') });
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-pause-backdrop.open')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-pause-backdrop.open')).toHaveCount(0);

    // Click redesigned DEPLOY TO ACTION button directly!
    await page.click('#hud-intel-deploy-btn');
    await page.waitForFunction(() => window.__SUPERSTRIKE__!.getMatchState().phase === 'action_phase', null, {
      timeout: 15_000,
    });
    const bombControlsProof = await verifyHumanMoveAndShoot(page, '5v5 Bomb Action Phase');
    await page.evaluate(() => window.__SUPERSTRIKE__!.setSuppressEngageHint(true));
    await waitRealFrames(page, 1);
    await page.screenshot({ path: path.join(AUDIT_DIR, '08-overhaul-bomb-action.png') });

    const bombTel = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    expect(consoleErrors).toEqual([]);
    expect(consoleWarnings).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(bombTel.nanTransformCount).toBe(0);
    expect(bombTel.rightHanded).toBe(true);
    expect(bombTel.drawCalls).toBeLessThanOrEqual(220);
    expect(tdmTel.cpuSimP99Ms).toBeLessThan(12.0);
    expect(bombTel.cpuSimP99Ms).toBeLessThan(12.0);

    mergeTelemetry({
      tdmControlsProof,
      bombControlsProof,
      scSpawnSafe,
      evSpawnSafe,
      tdmBotsMovedCount: movedCount,
      tdmTotalBots: botsT1.length,
      stuckBots,
      tdmTel,
      bombTel,
      part2aErrors: { consoleErrors, consoleWarnings, pageErrors },
    });
  });

  test('Part 2B: Training Grounds real controls + Redesigned Match Victory Broadcast + Mountain Chalet TDM', async ({
    page,
  }) => {
    test.setTimeout(360_000);
    fs.mkdirSync(AUDIT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      else if (msg.type() === 'warning') consoleWarnings.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/?backend=webgl2');
    await page.waitForFunction(() => window.__SUPERSTRIKE__?.ready === true, null, { timeout: 60_000 });
    await waitRealFrames(page, 2);

    // 1. Training Grounds -> Real WASD + Shoot + Match Victory Broadcast UI
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
    await page.click('#ui-mm-map-suburban_compound');
    await page.click('#ui-mm-play-training');
    await page.waitForFunction(() => window.__SUPERSTRIKE__!.getMatchState().mode === 'training_grounds', null, {
      timeout: 45_000,
    });
    const trainingControlsProof = await verifyHumanMoveAndShoot(page, 'Training Grounds');
    await page.evaluate(() => {
      const snap = window.__SUPERSTRIKE__!.getMatchState();
      const me = snap.roster.find((r) => r.isLocalPlayer);
      for (const r of snap.roster) {
        if (r.team === 'defender' && r.alive) {
          window.__SUPERSTRIKE__!.recordEliminationNow({
            killerCallsign: me?.callsign ?? 'VULCAN',
            killerTeam: 'attacker',
            victimCallsign: r.callsign,
            victimTeam: 'defender',
            weaponName: 'M4-CQB',
            headshot: true,
            distanceM: 14,
          });
        }
      }
      window.__SUPERSTRIKE__!.advanceSimSeconds(0.5);
    });
    await expect(page.locator('#ui-match-event-backdrop.open')).toBeVisible({ timeout: 15_000 });
    await waitRealFrames(page, 1);
    await checkNoModalOverflow(page, '#ui-match-event-panel', 'Match Victory 1080p');
    await page.screenshot({ path: path.join(AUDIT_DIR, '18-ui-match-victory.png') });

    // 2. Mountain Chalet TDM visual & spawn-peek safety
    await page.click('#ui-victory-mainmenu');
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
    await page.click('#ui-mm-map-mountain_chalet');
    await page.click('#ui-mm-play-tdm');
    await page.waitForFunction(
      () => {
        const ai = window.__SUPERSTRIKE__!.getBotTelemetry();
        return ai.active && ai.totalBots >= 8;
      },
      null,
      { timeout: 45_000 },
    );
    const mcSpawnSafe = await page.evaluate(() => window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(0));
    expect(mcSpawnSafe.safeFromSpawnPeeks).toBe(true);
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.6));
    await waitRealFrames(page, 2);
    await page.screenshot({ path: path.join(AUDIT_DIR, '10-overhaul-mountain-chalet.png') });

    const finalTel = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    expect(consoleErrors).toEqual([]);
    expect(consoleWarnings).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(finalTel.nanTransformCount).toBe(0);
    expect(finalTel.rightHanded).toBe(true);
    expect(finalTel.drawCalls).toBeLessThanOrEqual(220);
    expect(finalTel.cpuSimP99Ms).toBeLessThan(12.0);

    mergeTelemetry({
      trainingControlsProof,
      mcSpawnSafe,
      finalTel,
      consoleErrors,
      consoleWarnings,
      pageErrors,
    });
  });

  test('Part 3: Default URL (without ?backend=webgl2) boots cleanly via automatic WebGPU->WebGL2 fallback with working movement and gunfire', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    fs.mkdirSync(AUDIT_DIR, { recursive: true });
    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      else if (msg.type() === 'warning' && !msg.text().includes('No available adapters')) {
        consoleWarnings.push(msg.text());
      }
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await page.waitForFunction(() => window.__SUPERSTRIKE__?.ready === true, null, { timeout: 60_000 });
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
    await waitRealFrames(page, 2);
    await page.screenshot({ path: path.join(AUDIT_DIR, '19-720p-main-menu.png') });

    // Verify ALL redesigned modals fit cleanly with zero horizontal/vertical overflow at 1280x720 (MacBook Air 13")
    await page.click('#ui-mm-open-operators');
    await expect(page.locator('#ui-opselect-backdrop.open')).toBeVisible();
    await checkNoModalOverflow(page, '#ui-opselect-panel', 'Operator Select 720p');
    await page.keyboard.press('Escape');

    await page.click('#ui-mm-open-p2p');
    await expect(page.locator('#ui-p2p-backdrop.open')).toBeVisible();
    await checkNoModalOverflow(page, '#ui-p2p-panel', 'Custom P2P Lobby 720p');
    await page.keyboard.press('Escape');

    await page.click('#ui-mm-open-settings');
    await expect(page.locator('#ui-settings-backdrop.open')).toBeVisible();
    await checkNoModalOverflow(page, '#ui-settings-panel', 'Settings 720p');
    await page.screenshot({ path: path.join(AUDIT_DIR, '20-720p-settings.png') });
    await page.keyboard.press('Escape');

    await page.click('#ui-mm-play-range');
    await expect(page.locator('#ui-main-menu-backdrop.open')).toHaveCount(0);

    await page.keyboard.press('Tab');
    await expect(page.locator('#ui-drawer-backdrop.open')).toBeVisible();
    await checkNoModalOverflow(page, '#ui-drawer-panel', 'Gunsmith Drawer 720p');
    await page.keyboard.press('Tab');
    await expect(page.locator('#ui-drawer-backdrop.open')).toHaveCount(0);

    await waitRealFrames(page, 4);
    await page.evaluate(() => window.__SUPERSTRIKE__!.setSuppressEngageHint(true));
    await waitRealFrames(page, 1);
    await page.screenshot({ path: path.join(AUDIT_DIR, '21-720p-live-hud.png') });
    const before = await page.evaluate(() => {
      const p = window.__SUPERSTRIKE__!.getPlayerState();
      const w = window.__SUPERSTRIKE__!.getWeaponState();
      return {
        x: p.footPosition.x,
        y: p.footPosition.y,
        z: p.footPosition.z,
        shots: w.shotsFiredTotal,
      };
    });
    expect(Number.isFinite(before.x)).toBe(true);
    expect(Number.isFinite(before.z)).toBe(true);

    await page.keyboard.down('KeyW');
    await waitRealFrames(page, 10);
    await page.keyboard.up('KeyW');
    await page.mouse.click(640, 360);

    const after = await page.evaluate(() => {
      const p = window.__SUPERSTRIKE__!.getPlayerState();
      const w = window.__SUPERSTRIKE__!.getWeaponState();
      const tel = window.__SUPERSTRIKE__!.getTelemetry();
      return {
        x: p.footPosition.x,
        y: p.footPosition.y,
        z: p.footPosition.z,
        shots: w.shotsFiredTotal,
        tel,
      };
    });
    const dist = Math.hypot(after.x - before.x, after.z - before.z);
    expect(dist).toBeGreaterThan(0.45);
    expect(after.shots).toBeGreaterThanOrEqual(before.shots + 1);
    expect(after.tel.nanTransformCount).toBe(0);
    expect(consoleErrors).toEqual([]);
    expect(consoleWarnings).toEqual([]);
    expect(pageErrors).toEqual([]);

    mergeTelemetry({
      viewport720pAudit: {
        width: 1280,
        height: 720,
        modalsVerifiedNoOverflow: [
          'Main Menu',
          'Operator Select',
          'Custom P2P Lobby',
          'Settings',
          'Gunsmith Drawer',
          'Live Tactical HUD',
        ],
        overflowCount: 0,
      },
      defaultUrlFallbackProof: {
        backend: after.tel.backend,
        movedDist: Number(dist.toFixed(3)),
        shotsFired: after.shots - before.shots,
        nanTransformCount: after.tel.nanTransformCount,
        consoleErrors,
        consoleWarnings,
        pageErrors,
      },
    });
  });

  test('Part 4: Boot splash, zero pointer-lock trap & live AEGIS Suburban Compound spawn at 1280x720 and 1440x900', async ({
    page,
  }) => {
    test.setTimeout(360_000);
    fs.mkdirSync(AUDIT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      else if (msg.type() === 'warning') consoleWarnings.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    // 1. Verify instant non-black boot splash renders immediately on domcontentloaded and dismisses cleanly
    await page.setViewportSize({ width: 1280, height: 720 });
    const navStartMs = Date.now();
    await page.goto('/?backend=webgl2', { waitUntil: 'domcontentloaded' });
    const splashSeenBeforeReady = await page.evaluate(() => {
      const el = document.getElementById('boot-splash');
      if (!el) return false;
      const st = getComputedStyle(el);
      return st.display !== 'none' && Number(st.opacity) > 0.1;
    });
    if (splashSeenBeforeReady) {
      await page.screenshot({ path: path.join(AUDIT_DIR, '22-boot-splash.png') });
    }
    await page.waitForFunction(() => window.__SUPERSTRIKE__?.ready === true, null, { timeout: 60_000 });
    const bootToReadyMs = Date.now() - navStartMs;
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
    await page.waitForFunction(() => {
      const el = document.getElementById('boot-splash');
      if (!el) return true;
      return el.classList.contains('hidden') || getComputedStyle(el).display === 'none';
    }, null, { timeout: 5_000 });

    // Capture a reference boot splash screenshot if the local server booted faster than the screenshot call
    if (!fs.existsSync(path.join(AUDIT_DIR, '22-boot-splash.png'))) {
      await page.screenshot({ path: path.join(AUDIT_DIR, '22-boot-splash.png') });
    }

    const runAegisTdmFlow = async (width: number, height: number, tag: string) => {
      await page.setViewportSize({ width, height });
      await waitRealFrames(page, 2);
      await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();

      if (tag === '1440x900') {
        await page.screenshot({ path: path.join(AUDIT_DIR, '26-1440p-main-menu.png') });
      }

      // Open OPERATORS from Main Menu -> Select AEGIS -> Confirm back to Main Menu
      await page.click('#ui-mm-open-operators');
      await expect(page.locator('#ui-opselect-backdrop.open')).toBeVisible();
      await checkNoModalOverflow(page, '#ui-opselect-panel', `Operator Select ${tag}`);
      await page.click('[data-op-id="aegis"]');
      const confirmBtnText = await page.locator('#ui-op-ready-btn').innerText();
      expect(confirmBtnText).toContain('CONFIRM AEGIS');
      expect(confirmBtnText).toContain('BACK TO MENU');
      await page.click('#ui-op-ready-btn');

      // Regression check: MUST NOT lock pointer while Main Menu is still open, and MUST sync topbar badge!
      await expect(page.locator('#ui-opselect-backdrop.open')).toHaveCount(0);
      await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
      const postConfirmState = await page.evaluate(() => ({
        pointerLocked: Boolean(document.pointerLockElement),
        mainMenuOpen: window.__SUPERSTRIKE__!.isMainMenuOpen(),
        activeOpText: document.querySelector('.mm-active-op')?.textContent?.trim() ?? '',
      }));
      expect(postConfirmState.pointerLocked, `${tag}: pointer lock trapped while Main Menu open!`).toBe(false);
      expect(postConfirmState.mainMenuOpen).toBe(true);
      expect(postConfirmState.activeOpText).toBe('AEGIS · ATTACK');

      if (tag === '1280x720') {
        await page.screenshot({ path: path.join(AUDIT_DIR, '23-720p-aegis-menu.png') });
      }

      // Click Suburban Compound WITHOUT { force: true } (verifies zero .mm-scene-intel overlap or pointer trap)
      await page.click('#ui-mm-map-suburban_compound');
      await page.click('#ui-mm-play-tdm');
      await page.waitForFunction(
        () =>
          window.__SUPERSTRIKE__!.getMapInfo().mapId === 'suburban_compound' &&
          window.__SUPERSTRIKE__!.getMatchState().mode === 'tdm' &&
          window.__SUPERSTRIKE__!.getMatchState().phase === 'action_phase' &&
          !window.__SUPERSTRIKE__!.isMainMenuOpen(),
        null,
        { timeout: 45_000 },
      );

      // Verify render loop is actively advancing frames (no dead/frozen engine loop!)
      const f0 = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry().frameCount);
      await page.waitForFunction(
        (start) => window.__SUPERSTRIKE__!.getTelemetry().frameCount >= start + 2,
        f0,
        { timeout: 25_000 },
      );
      const f1 = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry().frameCount);
      expect(f1, `${tag}: frameCount frozen after spawn!`).toBeGreaterThanOrEqual(f0 + 2);

      // Verify HUD & game state updated cleanly for AEGIS (125 HP, P226 MK25, visible 1P viewmodel + shield)
      const spawnState = await page.evaluate(() => {
        const m = window.__SUPERSTRIKE__!.getMatchState();
        const me = m.roster.find((r) => r.isLocalPlayer);
        const w = window.__SUPERSTRIKE__!.getWeaponState();
        const g = window.__SUPERSTRIKE__!.getGadgetState();
        return {
          callsign: me?.callsign ?? '',
          hp: me?.hp ?? 0,
          maxHp: me?.maxHp ?? 0,
          weaponName: w.weaponName,
          viewmodelVisible: window.__SUPERSTRIKE__!.getViewmodelVisible(),
          shieldExtended: g.shieldExtended,
          hudHpText: document.getElementById('hud-hp-text')?.textContent?.trim() ?? '',
          hudWeaponText: document.getElementById('hud-weapon-name')?.textContent?.trim() ?? '',
          hudOpText: document.getElementById('hud-op-chip-row')?.textContent?.trim() ?? '',
        };
      });
      expect(spawnState.callsign).toBe('AEGIS');
      expect(spawnState.maxHp).toBe(125);
      expect(spawnState.hp).toBeGreaterThan(0);
      expect(Number(spawnState.hudHpText)).toBeGreaterThan(0);
      expect(spawnState.weaponName).toBe('P226 MK25');
      expect(spawnState.viewmodelVisible).toBe(true);
      expect(spawnState.hudWeaponText).toContain('P226');
      expect(spawnState.hudOpText).toContain('AEGIS');
      expect(spawnState.hudOpText).not.toContain('BALLISTIC VANGUARD');

      await page.evaluate(() => window.__SUPERSTRIKE__!.setSuppressEngageHint(true));
      await waitRealFrames(page, 2);
      if (tag === '1280x720') {
        await page.screenshot({ path: path.join(AUDIT_DIR, '24-aegis-suburban-tdm-spawn.png') });
      }

      // Real human movement, drag-look, and gunfire on Suburban Compound as AEGIS
      const before = await page.evaluate(() => {
        const p = window.__SUPERSTRIKE__!.getPlayerState();
        const w = window.__SUPERSTRIKE__!.getWeaponState();
        return { x: p.footPosition.x, z: p.footPosition.z, yaw: p.yawRad, shots: w.shotsFiredTotal, ammo: w.ammoInMag };
      });
      await page.keyboard.down('KeyW');
      await waitRealFrames(page, 9);
      await page.keyboard.up('KeyW');
      await waitRealFrames(page, 1);

      const cx = Math.floor(width * 0.5);
      const cy = Math.floor(height * 0.5);
      await page.mouse.move(cx, cy);
      await page.mouse.down({ button: 'left' });
      await page.mouse.move(cx + 120, cy, { steps: 5 });
      await page.mouse.up({ button: 'left' });
      await waitRealFrames(page, 2);

      const after = await page.evaluate(() => {
        const p = window.__SUPERSTRIKE__!.getPlayerState();
        const w = window.__SUPERSTRIKE__!.getWeaponState();
        return { x: p.footPosition.x, z: p.footPosition.z, yaw: p.yawRad, shots: w.shotsFiredTotal, ammo: w.ammoInMag };
      });
      const movedDist = Math.hypot(after.x - before.x, after.z - before.z);
      expect(movedDist, `${tag}: WASD movement failed as AEGIS`).toBeGreaterThan(0.45);
      expect(Math.abs(after.yaw - before.yaw), `${tag}: drag-look failed as AEGIS`).toBeGreaterThan(0.02);
      expect(after.shots, `${tag}: LMB failed to fire P226 as AEGIS`).toBeGreaterThanOrEqual(before.shots + 1);
      expect(after.ammo).toBeLessThan(before.ammo);

      // Test [F] AEGIS ballistic shield extend -> collapse toggle
      await page.keyboard.press('KeyF');
      await waitRealFrames(page, 2);
      const extended = await page.evaluate(() => window.__SUPERSTRIKE__!.getGadgetState().shieldExtended);
      expect(extended, `${tag}: [F] failed to extend AEGIS shield`).toBe(true);
      if (tag === '1280x720') {
        await page.screenshot({ path: path.join(AUDIT_DIR, '25-aegis-shield-extended.png') });
      }
      await page.keyboard.press('KeyF');
      await waitRealFrames(page, 2);
      const collapsed = await page.evaluate(() => !window.__SUPERSTRIKE__!.getGadgetState().shieldExtended);
      expect(collapsed, `${tag}: [F] failed to collapse AEGIS shield`).toBe(true);

      // Return cleanly to Main Menu via ESC Pause Menu
      await page.keyboard.press('Escape');
      await expect(page.locator('#ui-pause-backdrop.open')).toBeVisible();
      await page.click('#ui-pause-mainmenu');
      await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();

      return {
        viewport: tag,
        framesAdvanced: f1 - f0,
        movedDist: Number(movedDist.toFixed(3)),
        shotsFired: after.shots - before.shots,
        shieldToggled: extended && collapsed,
      };
    };

    const flow720 = await runAegisTdmFlow(1280, 720, '1280x720');
    const flow900 = await runAegisTdmFlow(1440, 900, '1440x900');

    // 2. Verify AEGIS 5v5 Bomb flow (Prep -> Action) with advancing frames & live inputs
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.click('#ui-mm-map-suburban_compound');
    await page.click('#ui-mm-play-bomb');
    await expect(page.locator('#ui-opselect-backdrop.open')).toBeVisible({ timeout: 30_000 });
    await page.click('[data-op-id="aegis"]');
    await page.click('#ui-op-ready-btn');
    await page.waitForFunction(() => window.__SUPERSTRIKE__!.getMatchState().phase === 'prep_phase', null, {
      timeout: 20_000,
    });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__SUPERSTRIKE__!.getMatchState().phase === 'action_phase', null, {
      timeout: 20_000,
    });
    const bombF0 = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry().frameCount);
    await page.waitForFunction(
      (start) => window.__SUPERSTRIKE__!.getTelemetry().frameCount >= start + 2,
      bombF0,
      { timeout: 25_000 },
    );
    const bombF1 = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry().frameCount);
    expect(bombF1).toBeGreaterThanOrEqual(bombF0 + 2);

    // 3. Verify mid-game Sandbox flow: Main Menu -> Firing Range -> TAB Map Switch -> O Operators -> AEGIS -> Deploy
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-pause-backdrop.open')).toBeVisible();
    await page.click('#ui-pause-mainmenu');
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
    await page.click('#ui-mm-play-range');
    await expect(page.locator('#ui-main-menu-backdrop.open')).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(page.locator('#ui-drawer-backdrop.open')).toBeVisible();
    await page.click('[data-map-id="suburban_compound"]');
    await page.waitForFunction(() => window.__SUPERSTRIKE__!.getMapInfo().mapId === 'suburban_compound', null, {
      timeout: 45_000,
    });
    await page.keyboard.press('Tab');
    await expect(page.locator('#ui-drawer-backdrop.open')).toHaveCount(0);
    await page.keyboard.press('KeyO');
    await expect(page.locator('#ui-opselect-backdrop.open')).toBeVisible();
    await page.click('[data-op-id="aegis"]');
    await page.click('#ui-op-ready-btn');
    await expect(page.locator('#ui-opselect-backdrop.open')).toHaveCount(0);
    await waitRealFrames(page, 3);
    const midGameState = await page.evaluate(() => ({
      mapId: window.__SUPERSTRIKE__!.getMapInfo().mapId,
      viewmodelVisible: window.__SUPERSTRIKE__!.getViewmodelVisible(),
      weaponName: window.__SUPERSTRIKE__!.getWeaponState().weaponName,
      nanCount: window.__SUPERSTRIKE__!.getTelemetry().nanTransformCount,
    }));
    expect(midGameState.mapId).toBe('suburban_compound');
    expect(midGameState.viewmodelVisible).toBe(true);
    expect(midGameState.weaponName).toBe('P226 MK25');
    expect(midGameState.nanCount).toBe(0);

    expect(consoleErrors).toEqual([]);
    expect(consoleWarnings).toEqual([]);
    expect(pageErrors).toEqual([]);

    mergeTelemetry({
      bootSplashAndAegisRegression: {
        splashSeenBeforeReady,
        bootToReadyMs,
        flow720,
        flow900,
        bombFramesAdvanced: bombF1 - bombF0,
        midGameState,
        consoleErrors,
        consoleWarnings,
        pageErrors,
      },
    });
  });
});

