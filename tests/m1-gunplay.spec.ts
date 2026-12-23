import { test, expect } from '@playwright/test';
import fs from 'node:fs';

fs.mkdirSync('test-results/m1', { recursive: true });

test('M1 Firing Range: FPS feel, ADS optics, recoil diamonds, 1-shot headshots, Thin-Instance casings, lean, stances, vault, inverted rappel, zero errors', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const consoleErrors: string[] = [];
  const rawConsoleWarnings: string[] = [];
  const engineShaderWarnings: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') {
      consoleErrors.push(text);
    } else if (msg.type() === 'warning') {
      rawConsoleWarnings.push(text);
      // Exclude Chromium headless SwiftShader's built-in GPU adapter probe line
      if (!text.includes('No available adapters')) {
        engineShaderWarnings.push(text);
      }
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');
  await page.waitForFunction(() => window.__SUPERSTRIKE__?.ready === true, null, {
    timeout: 30_000,
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.setMainMenuOpen(false));

  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getTelemetry().frameCount ?? 0) >= 8,
    null,
    { timeout: 20_000 },
  );

  // 1. Core engine invariants + Hipfire range screenshot
  const bootTelemetry = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
  expect(bootTelemetry.rightHanded).toBe(true);
  expect(bootTelemetry.frameGraphActive).toBe(true);
  expect(bootTelemetry.nanTransformCount).toBe(0);
  expect(bootTelemetry.activeMeshes).toBeGreaterThan(20);
  expect(bootTelemetry.effectiveDpr).toBeLessThanOrEqual(1.25);
  expect(bootTelemetry.clusteredLightsCount).toBeGreaterThanOrEqual(8);

  await page.screenshot({ path: 'test-results/m1/01-hipfire-range.png' });

  // 2. ADS Holo sight picture + exact 1-shot headshot kill on 15m dummy + Thin Instance casings
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const d = h.getDummyStates().find((x) => x.id === 'dummy_15m')!;
    h.aimAtWorldPoint(d.headPos[0], d.headPos[1], d.headPos[2]);
    h.setAds(true);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getWeaponState().adsAlpha ?? 0) >= 0.96,
    null,
    { polling: 200, timeout: 45_000 },
  );
  await page.screenshot({ path: 'test-results/m1/02-ads-holo-headshot-aim.png' });

  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const d = h.getDummyStates().find((x) => x.id === 'dummy_15m')!;
    h.aimAtWorldPoint(d.headPos[0], d.headPos[1], d.headPos[2]);
    h.setTrigger(true);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.08));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getWeaponState().shotsFiredTotal ?? 0) >= 1,
    null,
    { timeout: 25_000 },
  );
  await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(false));

  const shotResult = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const raw = h.getLastHit();
    const dummy15 = h.getDummyStates().find((x) => x.id === 'dummy_15m')!;
    let hit: null | {
      targetId: string;
      zone: string;
      damage: number;
      distance: number;
      killed: boolean;
      point: { x: number; y: number; z: number };
      totalErrorPx: number;
    } = null;
    if (raw) {
      const p = raw.point as unknown as { _x?: number; _y?: number; _z?: number; x?: number; y?: number; z?: number };
      const hx = p.x ?? p._x ?? 0;
      const hy = p.y ?? p._y ?? 0;
      const hz = p.z ?? p._z ?? 0;
      const errM = Math.hypot(hx - dummy15.headPos[0], hy - dummy15.headPos[1]);
      const hipVFovRad = 2 * Math.atan(Math.tan((90 * Math.PI) / 360) / (16 / 9));
      const adsVFovRad = 2 * Math.atan(Math.tan(hipVFovRad * 0.5) / 1.08);
      const pxPerRad = 1080 / (2 * Math.tan(adsVFovRad * 0.5));
      const totalErrorPx = (errM / Math.max(1, raw.distance)) * pxPerRad;
      hit = {
        targetId: raw.targetId,
        zone: raw.zone,
        damage: raw.damage,
        distance: raw.distance,
        killed: raw.killed,
        point: { x: Number(hx.toFixed(4)), y: Number(hy.toFixed(4)), z: Number(hz.toFixed(4)) },
        totalErrorPx: Number(totalErrorPx.toFixed(3)),
      };
    }
    return {
      hit,
      casings: h.getShellCasingTelemetry(),
      dummy15,
    };
  });

  expect(shotResult.hit).not.toBeNull();
  expect(shotResult.hit!.zone).toBe('head');
  expect(shotResult.hit!.killed).toBe(true);
  expect(shotResult.hit!.damage).toBeGreaterThanOrEqual(500);
  expect(shotResult.hit!.totalErrorPx).toBeLessThan(1.0);
  expect(shotResult.casings.usesThinInstances).toBe(true);
  expect(shotResult.casings.activeCount).toBeGreaterThanOrEqual(1);
  expect(shotResult.dummy15.alive).toBe(false);

  // 3. Live 10-round full-auto recoil burst into RECOIL CALIBRATION // 15M board
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const [bx, by, bz] = h.getCalibBullseyePos();
    h.aimAtWorldPoint(bx, by, bz);
    h.setAds(true);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.2));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getRecoilState().offsetPitchDeg ?? 1) === 0,
    null,
    { timeout: 25_000 },
  );

  const startShots = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal);
  await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(true));
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.95));
  await page.waitForFunction(
    (base) => (window.__SUPERSTRIKE__?.getWeaponState().shotsFiredTotal ?? 0) >= base + 10,
    startShots,
    { timeout: 30_000 },
  );
  const peakRecoil = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const rec = h.getRecoilState();
    h.setTrigger(false);
    return {
      ...rec,
      casings: h.getShellCasingTelemetry(),
    };
  });
  expect(peakRecoil.offsetPitchDeg).toBeGreaterThan(2.5);
  expect(peakRecoil.casings.activeCount).toBeGreaterThanOrEqual(10);

  // Wait for smooth recoil recovery reset back to 0.0 deg
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.8));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getRecoilState().offsetPitchDeg ?? 1) === 0,
    null,
    { timeout: 30_000 },
  );
  const recoveredRecoil = await page.evaluate(() => window.__SUPERSTRIKE__!.getRecoilState());
  expect(recoveredRecoil.offsetPitchDeg).toBe(0);
  expect(recoveredRecoil.offsetYawDeg).toBe(0);

  // Capture close-up ADS view of real bullet grouping on the grounded calibration board
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const [bx, by, bz] = h.getCalibBullseyePos();
    h.aimAtWorldPoint(bx, by + 0.3, bz);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/m1/08-recoil-burst-grouping.png' });

  // 4. Equip AK-12 TAC + Tubular ACOG 2.5x and verify ADS sensitivity ratio + sight picture
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setAds(false);
    h.setLoadout({
      weaponId: 'ak_tac',
      optic: 'acog_2_5x',
      barrel: 'compensator',
      grip: 'vertical_grip',
    });
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getWeaponState().adsAlpha ?? 1) <= 0.05,
    null,
    { polling: 200, timeout: 45_000 },
  );

  const hipTurn = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const yaw0 = h.getPlayerState().yawRad;
    h.applyRawLookDelta(100, 0);
    return Math.abs(h.getPlayerState().yawRad - yaw0);
  });

  // Aim ACOG 2.5x red chevron tip dead-center on 25M dummy head, capture screenshot, then fire WITHOUT moving aim!
  await page.evaluate(() => window.__SUPERSTRIKE__!.setAds(true));
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.55));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getWeaponState().adsAlpha ?? 0) >= 0.96,
    null,
    { polling: 200, timeout: 25_000 },
  );
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const d25 = h.getDummyStates().find((x) => x.id === 'dummy_25m')!;
    h.aimAtWorldPoint(d25.headPos[0], d25.headPos[1], d25.headPos[2]);
  });
  await page.screenshot({ path: 'test-results/m1/03-ads-acog-25m.png' });

  // Fire single shot from the EXACT captured sight picture to verify < 1px vertical & lateral reticle parallax
  const acogTargetHeadPos = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const d25 = h.getDummyStates().find((x) => x.id === 'dummy_25m')!;
    h.aimAtWorldPoint(d25.headPos[0], d25.headPos[1], d25.headPos[2]);
    h.setTrigger(true);
    return d25.headPos;
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.035));
  await page.waitForFunction(
    () => window.__SUPERSTRIKE__?.getLastHit()?.targetId === 'dummy_25m',
    null,
    { polling: 100, timeout: 15_000 },
  );
  const acogHitResult = await page.evaluate((targetHeadPos) => {
    const h = window.__SUPERSTRIKE__!;
    h.setTrigger(false);
    const hit = h.getLastHit()!;
    const p = hit.point as unknown as { _x?: number; _y?: number; _z?: number; x?: number; y?: number; z?: number };
    const hx = p.x ?? p._x ?? 0;
    const hy = p.y ?? p._y ?? 0;
    const hz = p.z ?? p._z ?? 0;
    const dx = Math.abs(hx - targetHeadPos[0]);
    const dy = Math.abs(hy - targetHeadPos[1]);
    const totalErrM = Math.hypot(dx, dy);
    // Compute exact screen-space pixel error at 1080p under ACOG 2.5x ADS vertical FOV (~25.5 deg)
    const hipVFovRad = 2 * Math.atan(Math.tan((90 * Math.PI) / 360) / (16 / 9));
    const adsVFovRad = 2 * Math.atan(Math.tan(hipVFovRad * 0.5) / 2.5);
    const pxPerRad = 1080 / (2 * Math.tan(adsVFovRad * 0.5));
    const totalErrorPx = (totalErrM / Math.max(1, hit.distance)) * pxPerRad;
    return {
      targetId: hit.targetId,
      zone: hit.zone,
      damage: hit.damage,
      killed: hit.killed,
      distance: hit.distance,
      targetHeadPos,
      point: { x: Number(hx.toFixed(4)), y: Number(hy.toFixed(4)), z: Number(hz.toFixed(4)) },
      lateralErrorMeters: Number(dx.toFixed(4)),
      verticalErrorMeters: Number(dy.toFixed(4)),
      totalErrorMeters: Number(totalErrM.toFixed(4)),
      totalErrorPx: Number(totalErrorPx.toFixed(3)),
    };
  }, acogTargetHeadPos);
  expect(acogHitResult.zone).toBe('head');
  expect(acogHitResult.killed).toBe(true);
  expect(acogHitResult.lateralErrorMeters).toBeLessThan(0.015);
  expect(acogHitResult.verticalErrorMeters).toBeLessThan(0.015);
  expect(acogHitResult.totalErrorPx).toBeLessThan(1.0);

  const adsTurn = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const yaw0 = h.getPlayerState().yawRad;
    h.applyRawLookDelta(100, 0);
    return Math.abs(h.getPlayerState().yawRad - yaw0);
  });
  expect(adsTurn / hipTurn).toBeGreaterThan(0.32);
  expect(adsTurn / hipTurn).toBeLessThan(0.50);

  // Verify Mac Render Scale slider clamping across 0.5x, 1.0x, 1.25x, 1.5x
  const renderScaleAudit = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const samples: Array<{ requestedScale: number; effectiveDpr: number }> = [];
    for (const s of [0.5, 1.0, 1.25, 1.5]) {
      h.setRenderScale(s);
      samples.push({ requestedScale: s, effectiveDpr: h.getTelemetry().effectiveDpr });
    }
    h.setRenderScale(1.0);
    return samples;
  });
  expect(renderScaleAudit[0].effectiveDpr).toBeLessThan(renderScaleAudit[1].effectiveDpr);

  // 5. Q/E Lean Peek + Anti-Viewmodel-Wall-Clipping Check
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setAds(false);
    h.teleportFoot(-8.0, 0.02, -5.25, 0, 0);
    h.setLean(1);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getPlayerState().leanAlpha ?? 0) >= 0.85,
    null,
    { polling: 200, timeout: 45_000 },
  );
  await page.screenshot({ path: 'test-results/m1/04-lean-right-cover.png' });

  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setLean(0);
    // Stand pressed 0.45m directly against the textured charcoal+amber lean pillar facing -Z
    h.teleportFoot(-8.22, 0.02, -5.22, 0, 0);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.4));
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'test-results/m1/05-viewmodel-wall-noclip.png' });

  // 6. Crouch & Prone Clearance Tunnel
  const stanceCheck = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(-8.5, 0.02, -9.8, 0, 0);
    const crouchedOk = h.setStance('crouched');
    const proneOk = h.setStance('prone');
    h.teleportFoot(-8.5, 0.02, -14.8, 0, 0);
    h.setStance('prone');
    const standBlockedUnderLintel = !h.setStance('standing');
    return { crouchedOk, proneOk, standBlockedUnderLintel };
  });
  expect(stanceCheck.crouchedOk).toBe(true);
  expect(stanceCheck.proneOk).toBe(true);
  expect(stanceCheck.standBlockedUnderLintel).toBe(true);

  // 7. Contextual Vault over Waist-High Jersey Barrier
  const vaultStarted = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(-8.5, 0.02, -0.55, 0, 0);
    return h.tryVaultOrRappel();
  });
  expect(vaultStarted).toBe(true);
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.1));
  await page.waitForFunction(
    () => {
      const s = window.__SUPERSTRIKE__!.getPlayerState();
      return !s.isVaulting && s.footPosition.z < -2.0;
    },
    null,
    { polling: 200, timeout: 25_000 },
  );

  // 8. Exterior Wall Rappel + True 180° Inverted Rappel Looking Through 2F Window + Breach Swing
  const rappelAttached = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    // Approach East Rappel Tower facing +X straight at the framed 2F breach window
    h.teleportFoot(8.4, 0.02, -2.5, -Math.PI * 0.5, -0.08);
    return h.tryVaultOrRappel();
  });
  expect(rappelAttached).toBe(true);

  // Fast-climb cleanly (Shift+W) to 2F window harness height (Y >= 3.35 -> inverted eye hangs at Y ≈ 4.39 inside window [3.15..5.05])
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setSyntheticKey('ShiftLeft', true);
    h.setSyntheticKey('KeyW', true);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.95));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getPlayerState().footPosition.y ?? 0) >= 3.32,
    null,
    { polling: 200, timeout: 30_000 },
  );
  // Verify pressing R (Reload) while rappelling does NOT toggle rappel invert (invert is cleanly on C)
  const rappelReloadCheck = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setSyntheticKey('KeyW', false);
    h.setSyntheticKey('ShiftLeft', false);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', bubbles: true }));
    const invertedAfterR = h.getPlayerState().rappelInverted;
    const reloadingAfterR = h.getWeaponState().isReloading;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', bubbles: true }));
    const invertedAfterC = h.getPlayerState().rappelInverted;
    return { invertedAfterR, reloadingAfterR, invertedAfterC };
  });
  expect(rappelReloadCheck.invertedAfterR).toBe(false);
  expect(rappelReloadCheck.reloadingAfterR).toBe(true);
  expect(rappelReloadCheck.invertedAfterC).toBe(true);

  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.8));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getPlayerState().rappelInvertAlpha ?? 0) >= 0.96,
    null,
    { polling: 200, timeout: 25_000 },
  );
  // Look straight into the lit 2F room while fully inverted (upside-down ceiling at bottom, 2F crate & target upside-down at top!)
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const d2f = h.getDummyStates().find((x) => x.id === 'dummy_2f_tower')!;
    h.aimAtWorldPoint(d2f.torsoPos[0], d2f.torsoPos[1], d2f.torsoPos[2]);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/m1/06-rappel-inverted-2f.png' });

  // Breach-swing cleanly inside 2F room
  const swingStarted = await page.evaluate(() => window.__SUPERSTRIKE__!.tryVaultOrRappel());
  expect(swingStarted).toBe(true);
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.2));
  await page.waitForFunction(
    () => {
      const s = window.__SUPERSTRIKE__!.getPlayerState();
      return !s.isRappelling && s.footPosition.x > 10.6 && s.footPosition.y > 2.9;
    },
    null,
    { polling: 200, timeout: 25_000 },
  );

  // 9. Loadout & Settings UI Drawer Screenshot at 1920x1080 + 1280x720 containment check
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(0, 0.02, 4.0, 0, 0);
    h.setDrawerOpen(true);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/m1/07-loadout-settings-drawer.png' });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(250);
  const drawer720Check = await page.evaluate(() => {
    const card = document.querySelector('.drawer-panel') as HTMLElement | null;
    if (!card) return { fits720p: false, width: 0, height: 0 };
    const rect = card.getBoundingClientRect();
    return {
      fits720p: rect.left >= 0 && rect.top >= 0 && rect.right <= 1280 && rect.bottom <= 720,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  });
  expect(drawer720Check.fits720p).toBe(true);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(200);

  // Retina DPR=2 default clamping + Dynamic Resolution verification
  const retinaDpr2DefaultClamp = await page.evaluate(() =>
    window.__SUPERSTRIKE__!.checkRetinaDprClamp(2.0),
  );
  expect(retinaDpr2DefaultClamp).toBeLessThanOrEqual(1.25);

  await page.evaluate(() => window.__SUPERSTRIKE__!.setDynamicResolution(true));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getTelemetry().effectiveDpr ?? 1) < 1.0,
    null,
    { polling: 250, timeout: 10_000 },
  );
  const dynamicResReducedDpr = await page.evaluate(() => {
    const dpr = window.__SUPERSTRIKE__!.getTelemetry().effectiveDpr;
    window.__SUPERSTRIKE__!.setDynamicResolution(false);
    return dpr;
  });
  expect(dynamicResReducedDpr).toBeLessThan(1.0);

  // 10. Full Gate 1/2/4 Runtime Telemetry & Ballistics Audit Export for Blind Critic #1 Pass 5
  const { endTelemetry, ballisticsAudit } = await page.evaluate(() => ({
    endTelemetry: window.__SUPERSTRIKE__!.getTelemetry(),
    ballisticsAudit: window.__SUPERSTRIKE__!.runBallisticsGateAudit(),
  }));

  for (const fr of ballisticsAudit.fireRateFrameIndependence) {
    expect(fr.withinTolerance).toBe(true);
  }
  for (const ttk of ballisticsAudit.bodyTtk110HpNear) {
    expect(ttk.withinBand).toBe(true);
  }
  for (const hs of ballisticsAudit.headshotOneShotAudit) {
    expect(hs.lethalOn100Hp).toBe(true);
    expect(hs.lethalOn110Hp).toBe(true);
    expect(hs.lethalOn125Hp).toBe(true);
  }

  fs.writeFileSync(
    'test-results/m1/telemetry.json',
    JSON.stringify(
      {
        milestone: 'M1-Pass5',
        bootTelemetry,
        endTelemetry,
        shotResult,
        acogHitResult,
        renderScaleAudit,
        retinaAndDynamicResAudit: {
          simulatedRetinaDpr2Clamped: retinaDpr2DefaultClamp,
          dynamicResolutionReducedDpr: dynamicResReducedDpr,
        },
        drawer720Check,
        rappelReloadCheck,
        recoilBurstAudit: {
          roundsFired: 10,
          peakPitchDeg: peakRecoil.offsetPitchDeg,
          peakYawDeg: peakRecoil.offsetYawDeg,
          recoveredPitchDeg: recoveredRecoil.offsetPitchDeg,
          recoveredYawDeg: recoveredRecoil.offsetYawDeg,
          shellCasingsAfterBurst: peakRecoil.casings,
        },
        adsSensitivityRatio: Number((adsTurn / hipTurn).toFixed(4)),
        ballisticsAudit,
        stanceCheck,
        vaultPassed: true,
        rappelInvertedAndBreachPassed: true,
        consoleErrors,
        engineShaderWarnings,
        rawConsoleWarnings,
        pageErrors,
      },
      null,
      2,
    ),
  );

  expect(endTelemetry.cpuSimAvgMs).toBeLessThan(8.0);
  expect(endTelemetry.cpuSimP99Ms).toBeLessThan(12.0);
  expect(endTelemetry.gcSpikeCountOver16ms).toBe(0);
  expect(endTelemetry.nanTransformCount).toBe(0);
  expect(endTelemetry.activeMeshes).toBeGreaterThan(20);
  expect(engineShaderWarnings).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
