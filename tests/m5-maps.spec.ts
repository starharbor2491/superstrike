import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'test-results/m5-audit');

test.describe('Milestone 5 — Three Complete Multi-Story CQB Maps & Dynamic Recast NavMesh V2', () => {
  test('verifies Map Selector, Suburban Compound, Embassy Vault, Mountain Chalet, zero spawn-peeks, live NavMesh breach recalculation, 6-camera CCTV networks, and draw-call budgets', async ({
    page,
  }) => {
    test.setTimeout(480_000);
    fs.mkdirSync(OUT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];
    const externalRequests: string[] = [];

    page.on('console', (msg) => {
      const txt = msg.text();
      if (msg.type() === 'error') consoleErrors.push(txt);
      else if (msg.type() === 'warning') {
        if (
          !txt.includes('WebGPU') &&
          !txt.includes('No available adapters') &&
          !txt.includes('WEBGL_debug_renderer_info')
        ) {
          consoleWarnings.push(txt);
        }
      }
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('request', (req) => {
      const url = req.url();
      if (
        !url.startsWith('http://127.0.0.1:') &&
        !url.startsWith('http://localhost:') &&
        !url.startsWith('data:') &&
        !url.startsWith('blob:')
      ) {
        externalRequests.push(url);
      }
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__SUPERSTRIKE__?.ready), null, {
      timeout: 90_000,
    });
    await page.evaluate(() => window.__SUPERSTRIKE__?.setSuppressEngageHint(true));
    await page.waitForTimeout(350);

    const waitFrames = async (count = 2) => {
      await page.evaluate(
        (n) =>
          new Promise<void>((resolve) => {
            let left = n;
            const step = () => {
              left -= 1;
              if (left <= 0) resolve();
              else requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
          }),
        count,
      );
    };

    const shot = async (name: string) => {
      await waitFrames(2);
      await page.screenshot({ path: path.join(OUT_DIR, name) });
    };

    const poseAt = async (x: number, y: number, z: number, yaw: number, pitch = 0) => {
      await page.evaluate(
        ([px, py, pz, pyaw, ppitch]) => {
          window.__SUPERSTRIKE__?.teleportFoot(px, py, pz, pyaw, ppitch);
        },
        [x, y, z, yaw, pitch],
      );
      await waitFrames(2);
    };

    const poseLookingAt = async (
      px: number,
      py: number,
      pz: number,
      tx: number,
      ty: number,
      tz: number,
    ) => {
      await page.evaluate(
        ([x, y, z, ax, ay, az]) => {
          window.__SUPERSTRIKE__?.teleportFoot(x, y, z, 0, 0);
          window.__SUPERSTRIKE__?.aimAtWorldPoint(ax, ay, az);
        },
        [px, py, pz, tx, ty, tz],
      );
      await waitFrames(2);
    };

    const readHudCompass = async () =>
      page.evaluate(() => ({
        floor: (document.getElementById('hud-compass-floor')?.textContent ?? '').trim(),
        callout: (document.getElementById('hud-compass-callout')?.textContent ?? '').trim(),
      }));

    // =========================================================================
    // 1. MAP & BOMB SITE SELECTOR UI IN [TAB] DRAWER (1280x720 FIT CHECK)
    // =========================================================================
    await page.evaluate(() => window.__SUPERSTRIKE__?.setDrawerOpen(true));
    await page.waitForTimeout(300);

    const drawerAudit = await page.evaluate(() => {
      const backdrop = document.getElementById('ui-drawer-backdrop');
      const panel = document.getElementById('ui-drawer-panel');
      const rect = panel?.getBoundingClientRect();
      const mapBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-map-id]')).map(
        (b) => b.dataset.mapId,
      );
      return {
        open: Boolean(backdrop?.classList.contains('open')),
        fits720p: Boolean(rect && rect.top >= 0 && rect.bottom <= 720 && rect.height <= 700),
        heightPx: rect ? Math.round(rect.height) : 0,
        mapBtns,
      };
    });
    expect(drawerAudit.open).toBe(true);
    expect(drawerAudit.fits720p).toBe(true);
    expect(drawerAudit.mapBtns).toEqual([
      'firing_range',
      'suburban_compound',
      'embassy_vault',
      'mountain_chalet',
    ]);
    await shot('01-map-selector-drawer.png');
    await page.evaluate(() => window.__SUPERSTRIKE__?.setDrawerOpen(false));
    await page.waitForTimeout(200);

    // =========================================================================
    // 2. MAP 1: SUBURBAN COMPOUND (3-STORY B1 / 1F / 2F)
    // =========================================================================
    const scLoad = await page.evaluate(() => window.__SUPERSTRIKE__!.loadMap('suburban_compound', 0));
    expect(scLoad.mapId).toBe('suburban_compound');
    expect(scLoad.navMeshReady).toBe(true);

    const scInfo = await page.evaluate(() => window.__SUPERSTRIKE__!.getMapInfo());
    expect(scInfo.calloutRoomCount).toBeGreaterThanOrEqual(18);
    expect(scInfo.cctvCount).toBe(6);
    expect(scInfo.droneVentsCount).toBe(4);
    expect(scInfo.rappelZonesCount).toBe(4);
    expect(scInfo.hatchesCount).toBe(3);
    expect(scInfo.verticalFloorsCount).toBe(2);
    expect(scInfo.sitePairs.length).toBe(2);

    // Zero spawn-peek audit on ALL 3 Exterior Spawns
    const scSpawnAudits = await page.evaluate(() => [
      window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(0),
      window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(1),
      window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(2),
    ]);
    for (const sa of scSpawnAudits) {
      expect(
        sa.safeFromSpawnPeeks,
        `Suburban spawn ${sa.spawnId} exposed to: ${sa.exposedOrigins.join(', ')}`,
      ).toBe(true);
    }

    // Multi-story NavMesh path checks (1F Main Foyer -> 2F Site A via Grand Stairs, and 1F Hall -> B1 Armory via Basement Stairs)
    const scNav1FTo2F = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([0.0, 0.1, -4.0], [-4.2, 3.3, -6.0]),
    );
    expect(scNav1FTo2F.points.length).toBeGreaterThanOrEqual(4);
    expect(scNav1FTo2F.points[0][1]).toBeLessThan(0.8);
    expect(scNav1FTo2F.points[scNav1FTo2F.points.length - 1][1]).toBeGreaterThan(2.6);
    expect(scNav1FTo2F.lengthM).toBeGreaterThan(10);

    const scNav1FToB1 = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([0.0, 0.1, 4.0], [4.5, -3.1, -5.2]),
    );
    expect(scNav1FToB1.points.length).toBeGreaterThanOrEqual(4);
    expect(scNav1FToB1.points[0][1]).toBeGreaterThan(-0.8);
    expect(scNav1FToB1.points[scNav1FToB1.points.length - 1][1]).toBeLessThan(-2.5);
    expect(scNav1FToB1.lengthM).toBeGreaterThan(8);

    // Dynamic NavMesh V2 Breach Proof: 2F Master Bedroom <-> 2F Kids Dorm divider soft wall!
    const scNavBeforeBreach = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([-4.2, 3.3, -6.5], [4.2, 3.3, -6.5]),
    );
    expect(scNavBeforeBreach.lengthM).toBeGreaterThan(14.0);

    // Shot 02: Suburban Compound Exterior — North Street armored box-truck cover & 2-story cedar facade
    await poseAt(-10.2, 0.02, -16.8, -2.55, 0.08);
    const scExtCompass = await readHudCompass();
    expect(scExtCompass.floor).toBe('EXT');
    await shot('02-suburban-exterior-spawn-cover.png');

    // Equip HAMMER (soft breach launcher) and breach 2F Master <-> Kids soft wall (`sc_2f_master_kids_n` at X=0, Z=-6.6)
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.selectOperator('hammer');
      window.__SUPERSTRIKE__!.teleportFoot(-1.6, 3.22, -6.6, -Math.PI * 0.5, 0);
      window.__SUPERSTRIKE__!.aimAtWorldPoint(0.0, 4.25, -6.6);
    });
    await page.waitForTimeout(260);
    const scBreachRes = await page.evaluate(() => window.__SUPERSTRIKE__!.useSignatureGadget());
    expect(scBreachRes.ok).toBe(true);
    await page.waitForTimeout(550);

    const scNavAfterBreach = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([-4.2, 3.3, -6.5], [4.2, 3.3, -6.5]),
    );
    const scNavTelemetry = await page.evaluate(() => window.__SUPERSTRIKE__!.getNavMeshTelemetry());
    expect(scNavAfterBreach.lengthM).toBeLessThan(10.5);
    expect(scNavAfterBreach.lengthM).toBeLessThan(scNavBeforeBreach.lengthM - 3.0);
    expect(scNavTelemetry.breachedObstacles).toBeGreaterThanOrEqual(1);

    // Shot 03: Suburban 2F Master Bedroom looking across Site A canister & newly breached wall straight into Kids Dorm!
    await poseLookingAt(-8.0, 3.22, -4.4, 0.0, 4.35, -6.6);
    const sc2FCompass = await readHudCompass();
    expect(sc2FCompass.floor).toBe('2F');
    expect(sc2FCompass.callout).toContain('MASTER BEDROOM');
    await shot('03-suburban-2f-master-kids-sites.png');

    // Switch Bomb Site Pair -> Pair 1 (B1 Laundry & Armory) and verify canisters + callouts move to B1
    const scB1Sites = await page.evaluate(() => window.__SUPERSTRIKE__!.setActiveSitePair(1));
    expect(scB1Sites[0].floor).toBe('B1');
    expect(scB1Sites[1].floor).toBe('B1');
    expect(scB1Sites[0].callout).toContain('LAUNDRY');
    expect(scB1Sites[1].callout).toContain('ARMORY');

    // Shot 04: Suburban B1 Laundry & Armory brightly lit industrial basement with Bomb Site A canister & divider soft wall!
    await poseLookingAt(-9.6, -3.18, -2.0, -3.5, -2.2, -5.8);
    const scB1Compass = await readHudCompass();
    expect(scB1Compass.floor).toBe('B1');
    await shot('04-suburban-b1-laundry-armory.png');

    // Breach Ceiling Hatch `sc_hatch_kitchen_laundry` (-6.0, 0.0, -5.0) from 1F Kitchen and verify openHatchLinks >= 1!
    await poseLookingAt(-7.6, 0.02, -5.0, -6.0, 0.0, -5.0);
    const scHatchBreachRes = await page.evaluate(() => window.__SUPERSTRIKE__!.useSignatureGadget());
    expect(scHatchBreachRes.ok).toBe(true);
    await waitFrames(4);
    const scHatchNavTelemetry = await page.evaluate(() => window.__SUPERSTRIKE__!.getNavMeshTelemetry());
    expect(scHatchNavTelemetry.openHatchLinks).toBeGreaterThanOrEqual(1);

    const scTelemetry = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    expect(scTelemetry.drawCalls).toBeLessThanOrEqual(220);
    expect(scTelemetry.nanTransformCount).toBe(0);

    // =========================================================================
    // 3. MAP 2: EMBASSY VAULT (GRAND SKYLIT ATRIUM + UNDERGROUND TREASURY)
    // =========================================================================
    const evLoad = await page.evaluate(() => window.__SUPERSTRIKE__!.loadMap('embassy_vault', 0));
    expect(evLoad.mapId).toBe('embassy_vault');
    expect(evLoad.navMeshReady).toBe(true);

    const evInfo = await page.evaluate(() => window.__SUPERSTRIKE__!.getMapInfo());
    expect(evInfo.calloutRoomCount).toBeGreaterThanOrEqual(20);
    expect(evInfo.cctvCount).toBe(6);
    expect(evInfo.droneVentsCount).toBe(4);
    expect(evInfo.rappelZonesCount).toBe(3);
    expect(evInfo.hatchesCount).toBe(3);
    expect(evInfo.verticalFloorsCount).toBe(2);
    expect(evInfo.sitePairs.length).toBe(2);

    const evSpawnAudits = await page.evaluate(() => [
      window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(0),
      window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(1),
      window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(2),
    ]);
    for (const sa of evSpawnAudits) {
      expect(
        sa.safeFromSpawnPeeks,
        `Embassy spawn ${sa.spawnId} exposed to: ${sa.exposedOrigins.join(', ')}`,
      ).toBe(true);
    }

    const evNav1FTo2F = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([0.0, 0.1, 1.5], [-8.8, 3.3, -5.8]),
    );
    expect(evNav1FTo2F.points.length).toBeGreaterThanOrEqual(4);
    const evNav1FToB1 = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([-8.5, 0.1, 4.0], [-5.0, -3.1, -5.2]),
    );
    expect(evNav1FToB1.points.length).toBeGreaterThanOrEqual(4);

    // Shot 05: Embassy Exterior — Diplomatic Plaza neoclassical limestone facade, gold cornice, dual barricaded entrances & barriers
    await poseLookingAt(-10.5, 0.02, 16.5, 0.0, 2.8, 10.0);
    await shot('05-embassy-exterior-plaza.png');

    // Shot 06: Embassy 1F Grand Skylit Marble Atrium (centered vista across reception desk, skylight beams, stairs & 2F glass galleries!)
    await poseLookingAt(0.0, 0.02, 8.2, 0.0, 3.1, -4.5);
    const evAtriumCompass = await readHudCompass();
    expect(evAtriumCompass.floor).toBe('1F');
    expect(evAtriumCompass.callout).toContain('ATRIUM');
    await shot('06-embassy-1f-skylit-atrium.png');

    // Shot 07: Embassy 2F Consul Office overlooking Atrium through shatterable glass partition + Site A canister
    await poseAt(-10.8, 3.22, -2.2, -1.96, -0.04);
    const ev2FCompass = await readHudCompass();
    expect(ev2FCompass.floor).toBe('2F');
    expect(ev2FCompass.callout).toContain('CONSUL');
    await shot('07-embassy-2f-consul-glass.png');

    // Switch Site Pair -> B1 Main Vault & Server Room + Shot 08 (looking across gold bullion, Site A canister & Vault<->Server breach wall!)
    const evB1Sites = await page.evaluate(() => window.__SUPERSTRIKE__!.setActiveSitePair(1));
    expect(evB1Sites[0].floor).toBe('B1');
    expect(evB1Sites[0].callout).toContain('VAULT');
    await poseLookingAt(-10.6, -3.18, -2.0, -3.5, -2.1, -5.6);
    const evB1Compass = await readHudCompass();
    expect(evB1Compass.floor).toBe('B1');
    await shot('08-embassy-b1-vault-server.png');

    // Dynamic NavMesh V2 Breach Proof on Embassy Vault: B1 Main Vault <-> B1 Server Room divider (`ev_b1_vault_server_n` at X=0, Z=-6.6)
    const evNavBeforeBreach = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([-3.2, -3.1, -6.5], [2.6, -3.1, -6.5]),
    );
    expect(evNavBeforeBreach.lengthM).toBeGreaterThan(14.0);
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.selectOperator('hammer');
      window.__SUPERSTRIKE__!.teleportFoot(-1.6, -3.18, -6.6, -Math.PI * 0.5, 0);
      window.__SUPERSTRIKE__!.aimAtWorldPoint(0.0, -2.1, -6.6);
    });
    await waitFrames(2);
    const evBreachRes = await page.evaluate(() => window.__SUPERSTRIKE__!.useSignatureGadget());
    expect(evBreachRes.ok).toBe(true);
    await waitFrames(4);
    const evNavAfterBreach = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([-3.2, -3.1, -6.5], [2.6, -3.1, -6.5]),
    );
    const evNavTelemetry = await page.evaluate(() => window.__SUPERSTRIKE__!.getNavMeshTelemetry());
    expect(evNavAfterBreach.lengthM).toBeLessThan(8.5);
    expect(evNavAfterBreach.lengthM).toBeLessThan(evNavBeforeBreach.lengthM - 8.0);
    expect(evNavTelemetry.breachedObstacles).toBeGreaterThanOrEqual(1);

    const evTelemetry = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    expect(evTelemetry.drawCalls).toBeLessThanOrEqual(220);
    expect(evTelemetry.nanTransformCount).toBe(0);

    // =========================================================================
    // 4. MAP 3: MOUNTAIN CHALET (SNOWMOBILE GARAGE TRENCH + ALPINE LODGE)
    // =========================================================================
    const mcLoad = await page.evaluate(() => window.__SUPERSTRIKE__!.loadMap('mountain_chalet', 0));
    expect(mcLoad.mapId).toBe('mountain_chalet');
    expect(mcLoad.navMeshReady).toBe(true);

    const mcInfo = await page.evaluate(() => window.__SUPERSTRIKE__!.getMapInfo());
    expect(mcInfo.calloutRoomCount).toBeGreaterThanOrEqual(19);
    expect(mcInfo.cctvCount).toBe(6);
    expect(mcInfo.droneVentsCount).toBe(4);
    expect(mcInfo.rappelZonesCount).toBe(4);
    expect(mcInfo.hatchesCount).toBe(3);
    expect(mcInfo.verticalFloorsCount).toBe(2);
    expect(mcInfo.sitePairs.length).toBe(2);

    const mcSpawnAudits = await page.evaluate(() => [
      window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(0),
      window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(1),
      window.__SUPERSTRIKE__!.checkSpawnPeekLineOfSight(2),
    ]);
    for (const sa of mcSpawnAudits) {
      expect(
        sa.safeFromSpawnPeeks,
        `Chalet spawn ${sa.spawnId} exposed to: ${sa.exposedOrigins.join(', ')}`,
      ).toBe(true);
    }

    // Multi-story staircase + sunken driveway trench ramp NavMesh proofs on Mountain Chalet!
    const mcNav1FTo2F = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([-4.0, 0.1, -3.0], [-5.2, 3.3, -5.8]),
    );
    expect(mcNav1FTo2F.points.length).toBeGreaterThanOrEqual(4);
    expect(mcNav1FTo2F.points[0][1]).toBeLessThan(0.8);
    expect(mcNav1FTo2F.points[mcNav1FTo2F.points.length - 1][1]).toBeGreaterThan(2.6);

    const mcNav1FToB1 = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([0.0, 0.1, 4.0], [6.2, -3.1, -4.5]),
    );
    expect(mcNav1FToB1.points.length).toBeGreaterThanOrEqual(4);
    expect(mcNav1FToB1.points[0][1]).toBeGreaterThan(-0.8);
    expect(mcNav1FToB1.points[mcNav1FToB1.points.length - 1][1]).toBeLessThan(-2.5);

    const mcNavTrenchRamp = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([-3.5, 0.1, -21.5], [-3.5, -3.1, -11.4]),
    );
    expect(mcNavTrenchRamp.points.length).toBeGreaterThanOrEqual(3);
    expect(mcNavTrenchRamp.lengthM).toBeGreaterThan(9.0);
    expect(mcNavTrenchRamp.points[0][1]).toBeGreaterThan(-0.6);
    expect(mcNavTrenchRamp.points[mcNavTrenchRamp.points.length - 1][1]).toBeLessThan(-2.4);

    // Shot 09: Mountain Chalet Iconic Snowy Sunken Garage Trench facing DOUBLE-WIDE exterior Snowmobile Garage soft wall!
    await poseAt(-3.5, -3.18, -15.4, Math.PI, 0.06);
    const mcTrenchCompass = await readHudCompass();
    expect(mcTrenchCompass.floor).toBe('EXT');
    expect(mcTrenchCompass.callout).toContain('TRENCH');
    await shot('09-chalet-snowy-garage-trench.png');

    // Measure NavMesh path from exterior Garage Trench pad (-3.5, -3.1, -11.4) into B1 Snowmobile Garage (-3.5, -3.1, -6.5) BEFORE breach!
    // Because all exterior doors & double garage walls start intact/barricaded, the path CANNOT enter B1 Garage (endpoint stays outside Z <= -9.8)!
    const mcNavGarageBefore = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([-3.5, -3.1, -11.4], [-3.5, -3.1, -6.5]),
    );
    const mcBeforeEndZ =
      mcNavGarageBefore.points.length > 0
        ? mcNavGarageBefore.points[mcNavGarageBefore.points.length - 1][2]
        : -99;
    expect(mcBeforeEndZ).toBeLessThan(-9.5);

    // Breach BOTH halves of the iconic exterior Snowmobile Garage double soft wall with HAMMER!
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.selectOperator('hammer');
      window.__SUPERSTRIKE__!.teleportFoot(-4.7, -3.18, -11.5, Math.PI, 0.0);
      window.__SUPERSTRIKE__!.aimAtWorldPoint(-4.7, -2.1, -10.1);
    });
    await waitFrames(2);
    const mcBreachL = await page.evaluate(() => window.__SUPERSTRIKE__!.useSignatureGadget());
    expect(mcBreachL.ok).toBe(true);
    await waitFrames(4);
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.teleportFoot(-2.3, -3.18, -11.5, Math.PI, 0.0);
      window.__SUPERSTRIKE__!.aimAtWorldPoint(-2.3, -2.1, -10.1);
    });
    await waitFrames(2);
    const mcBreachR = await page.evaluate(() => window.__SUPERSTRIKE__!.useSignatureGadget());
    expect(mcBreachR.ok).toBe(true);
    await waitFrames(4);

    // Measure NavMesh path AFTER breaching -> MUST route straight into B1 Snowmobile Garage (endZ > -7.2 and < 7.5m)!
    const mcNavGarageAfter = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.computeNavPath([-3.5, -3.1, -11.4], [-3.5, -3.1, -6.5]),
    );
    const mcAfterEndZ =
      mcNavGarageAfter.points.length > 0
        ? mcNavGarageAfter.points[mcNavGarageAfter.points.length - 1][2]
        : -99;
    const mcNavTelemetry = await page.evaluate(() => window.__SUPERSTRIKE__!.getNavMeshTelemetry());
    expect(mcAfterEndZ).toBeGreaterThan(-7.2);
    expect(mcNavGarageAfter.lengthM).toBeGreaterThan(3.5);
    expect(mcNavGarageAfter.lengthM).toBeLessThan(7.5);
    expect(mcNavTelemetry.breachedObstacles).toBeGreaterThanOrEqual(2);

    // Shot 10: Breached Snowmobile Garage exterior soft wall looking directly into B1 Site A canister & snowmobile cover!
    await poseAt(-3.5, -3.18, -13.6, Math.PI, -0.02);
    await shot('10-chalet-garage-breached-navmesh.png');

    // Shot 11: Mountain Chalet 1F Fireplace Great Room (glowing stone hearth firebox + mantel + timber stairs with handrails!)
    await poseLookingAt(-7.2, 0.02, -5.8, -0.4, 1.35, -1.6);
    const mc1FCompass = await readHudCompass();
    expect(mc1FCompass.floor).toBe('1F');
    expect(mc1FCompass.callout).toContain('FIREPLACE');
    await shot('11-chalet-1f-fireplace-greatroom.png');

    // Switch to Site Pair 1 (2F Master Suite & Office Balcony) + Shot 12 (Site A canister + soft wall + alpine timber beams!)
    const mc2FSites = await page.evaluate(() => window.__SUPERSTRIKE__!.setActiveSitePair(1));
    expect(mc2FSites[0].floor).toBe('2F');
    expect(mc2FSites[0].callout).toContain('MASTER SUITE');
    await poseLookingAt(-9.6, 3.22, -2.2, -3.6, 4.15, -6.0);
    const mc2FCompass = await readHudCompass();
    expect(mc2FCompass.floor).toBe('2F');
    await shot('12-chalet-2f-master-balcony.png');

    // Verify 6-Camera Defender CCTV Network on Mountain Chalet (cycle all 6 live feeds!)
    const cctvAudit = await page.evaluate(() => {
      window.__SUPERSTRIKE__!.selectOperator('cipher');
      window.__SUPERSTRIKE__!.setCameraFeedMode('cctv');
      const first = window.__SUPERSTRIKE__!.getIntelState();
      const seen = new Set<string>();
      if (first.activeCameraId) seen.add(first.activeCameraId);
      for (let i = 0; i < 6; i++) {
        window.__SUPERSTRIKE__!.cycleCamera(1);
        const st = window.__SUPERSTRIKE__!.getIntelState();
        if (st.activeCameraId) seen.add(st.activeCameraId);
      }
      return {
        mode: window.__SUPERSTRIKE__!.getIntelState().mode,
        totalCameras: first.cameras.length,
        uniqueVisited: seen.size,
        activeLabel: window.__SUPERSTRIKE__!.getIntelState().activeCameraLabel,
      };
    });
    expect(cctvAudit.mode).toBe('cctv');
    expect(cctvAudit.totalCameras).toBe(6);
    expect(cctvAudit.uniqueVisited).toBe(6);
    await shot('13-chalet-6cam-cctv-network.png');

    await page.evaluate(() => window.__SUPERSTRIKE__!.setCameraFeedMode('fps'));
    await page.waitForTimeout(200);

    const mcTelemetry = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    expect(mcTelemetry.drawCalls).toBeLessThanOrEqual(220);
    expect(mcTelemetry.nanTransformCount).toBe(0);

    // =========================================================================
    // 5. GLOBAL RUNTIME HYGIENE & TELEMETRY ARTIFACT
    // =========================================================================
    const report = {
      milestone: 'M5',
      drawerAudit,
      suburbanCompound: {
        info: {
          calloutRoomCount: scInfo.calloutRoomCount,
          cctvCount: scInfo.cctvCount,
          droneVentsCount: scInfo.droneVentsCount,
          rappelZonesCount: scInfo.rappelZonesCount,
          hatchesCount: scInfo.hatchesCount,
          verticalFloorsCount: scInfo.verticalFloorsCount,
          sitePairs: scInfo.sitePairs,
        },
        spawnAudits: scSpawnAudits,
        nav1FTo2FLenM: scNav1FTo2F.lengthM,
        nav1FToB1LenM: scNav1FToB1.lengthM,
        navBreachBeforeLenM: scNavBeforeBreach.lengthM,
        navBreachAfterLenM: scNavAfterBreach.lengthM,
        navTelemetry: scHatchNavTelemetry,
        drawCalls: scTelemetry.drawCalls,
        cpuSimAvgMs: scTelemetry.cpuSimAvgMs,
        cpuSimP99Ms: scTelemetry.cpuSimP99Ms,
      },
      embassyVault: {
        info: {
          calloutRoomCount: evInfo.calloutRoomCount,
          cctvCount: evInfo.cctvCount,
          droneVentsCount: evInfo.droneVentsCount,
          rappelZonesCount: evInfo.rappelZonesCount,
          hatchesCount: evInfo.hatchesCount,
          verticalFloorsCount: evInfo.verticalFloorsCount,
          sitePairs: evInfo.sitePairs,
        },
        spawnAudits: evSpawnAudits,
        nav1FTo2FLenM: evNav1FTo2F.lengthM,
        nav1FToB1LenM: evNav1FToB1.lengthM,
        navBreachBeforeLenM: evNavBeforeBreach.lengthM,
        navBreachAfterLenM: evNavAfterBreach.lengthM,
        navTelemetry: evNavTelemetry,
        drawCalls: evTelemetry.drawCalls,
        cpuSimAvgMs: evTelemetry.cpuSimAvgMs,
        cpuSimP99Ms: evTelemetry.cpuSimP99Ms,
      },
      mountainChalet: {
        info: {
          calloutRoomCount: mcInfo.calloutRoomCount,
          cctvCount: mcInfo.cctvCount,
          droneVentsCount: mcInfo.droneVentsCount,
          rappelZonesCount: mcInfo.rappelZonesCount,
          hatchesCount: mcInfo.hatchesCount,
          verticalFloorsCount: mcInfo.verticalFloorsCount,
          sitePairs: mcInfo.sitePairs,
        },
        spawnAudits: mcSpawnAudits,
        nav1FTo2FLenM: mcNav1FTo2F.lengthM,
        nav1FToB1LenM: mcNav1FToB1.lengthM,
        navTrenchRampPathLenM: mcNavTrenchRamp.lengthM,
        navGarageBeforeBreachLenM: mcNavGarageBefore.lengthM,
        navGarageBeforeEndZ: mcBeforeEndZ,
        navGarageAfterBreachLenM: mcNavGarageAfter.lengthM,
        navGarageAfterEndZ: mcAfterEndZ,
        reachedInteriorGoal: mcAfterEndZ > -7.2,
        navTelemetry: mcNavTelemetry,
        cctvAudit,
        drawCalls: mcTelemetry.drawCalls,
        cpuSimAvgMs: mcTelemetry.cpuSimAvgMs,
        cpuSimP99Ms: mcTelemetry.cpuSimP99Ms,
      },
      runtime: {
        consoleErrors,
        consoleWarnings,
        pageErrors,
        externalRequests,
        gcSpikeCountOver16ms: mcTelemetry.gcSpikeCountOver16ms,
        nanTransformCount: mcTelemetry.nanTransformCount,
        effectiveDpr: mcTelemetry.effectiveDpr,
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, 'm5-telemetry.json'), JSON.stringify(report, null, 2));

    expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
    expect(consoleWarnings, `Console warnings: ${consoleWarnings.join('; ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(externalRequests, `External requests: ${externalRequests.join('; ')}`).toEqual([]);
    expect(mcTelemetry.nanTransformCount).toBe(0);
    expect(mcTelemetry.gcSpikeCountOver16ms).toBe(0);
  });
});
