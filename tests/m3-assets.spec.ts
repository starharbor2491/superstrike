import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ARTIFACT_DIR = path.resolve(process.cwd(), 'test-results/m3-audit');

async function waitFrames(page: import('@playwright/test').Page, count = 8): Promise<void> {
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
}

test.describe('SUPERSTRIKE Milestone 3 — Sketchfab Asset Surgery, AnimatorAvatar Retargeting & PBR Lighting', () => {
  test('verifies all 29 edited Meshopt+WebP GLBs, all 12 weapons visually, armed 3P operators, 7 prop types + fractured swaps, flush CCTV & ceiling light, PBR shadows/AO, Gate 2 controls & zero hotlinks', async ({
    page,
  }) => {
    test.setTimeout(540_000);
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];
    const externalRequests: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      if (msg.type() === 'warning' && !msg.text().includes('No available adapters')) {
        consoleWarnings.push(msg.text());
      }
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        if (!url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost')) {
          externalRequests.push(url);
        }
      }
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__SUPERSTRIKE__?.ready), { timeout: 60_000 });
    await page.evaluate(() => window.__SUPERSTRIKE__!.setSuppressEngageHint(true));
    await waitFrames(page, 6);

    // 1. Verify Milestone 3 boot state, zero external CDN requests, PBR IBL, shader prewarm, and all 29 GLBs loaded
    const initReport = await page.evaluate(() => ({
      milestone: window.__SUPERSTRIKE__!.milestone,
      telemetry: window.__SUPERSTRIKE__!.getTelemetry(),
      assets: window.__SUPERSTRIKE__!.getAssetPipelineReport(),
      retina2xClamped: window.__SUPERSTRIKE__!.checkRetinaDprClamp(2.0),
    }));

    expect(['M3', 'M4', 'M5', 'M6', 'M7']).toContain(initReport.milestone);
    expect(externalRequests, `External runtime requests forbidden: ${externalRequests.join(', ')}`).toEqual([]);
    expect(initReport.assets.assets.failedAssets).toEqual([]);
    expect(initReport.assets.assets.loadedAssets.length).toBe(29);
    expect(initReport.assets.iblActive).toBe(true);
    expect(initReport.assets.iblName).toBe('procedural_tactical_cqb_ibl');
    expect(initReport.assets.shadersPrewarmed).toBe(true);
    expect(initReport.telemetry.rightHanded).toBe(true);
    expect(initReport.telemetry.frameGraphActive).toBe(true);
    expect(initReport.telemetry.clusteredLightsCount).toBeGreaterThanOrEqual(12);
    expect(initReport.telemetry.nanTransformCount).toBe(0);
    expect(initReport.retina2xClamped).toBeLessThanOrEqual(1.25);

    // Verify all 8 operator rigs use Babylon.js 9 AnimatorAvatar with 66 bones, 7 clips & real 3P held rifles!
    expect(initReport.assets.operatorRigs.length).toBeGreaterThanOrEqual(8);
    for (const rig of initReport.assets.operatorRigs) {
      expect(rig.usesAnimatorAvatar, `Operator ${rig.id} missing AnimatorAvatar retargeting`).toBe(true);
      expect(rig.boneCount).toBe(66);
      expect(rig.retargetedClips.length).toBe(7);
      expect(rig.hasHeldWeapon, `Operator ${rig.id} missing held 3P weapon`).toBe(true);
    }

    // Verify all 7 edited prop types use edited GLBs with 3 LOD tiers (LOD0/LOD1/LOD2)
    expect(initReport.assets.editedProps.length).toBe(5);
    for (const prop of initReport.assets.editedProps) {
      expect(prop.usingEditedGlb, `Prop ${prop.id} not using edited GLB`).toBe(true);
      expect(prop.lodCount, `Prop ${prop.id} missing LOD0/LOD1/LOD2`).toBe(3);
    }
    expect(initReport.assets.staticPropLods).toBeGreaterThanOrEqual(6);
    expect(initReport.assets.cctvProps.length).toBeGreaterThanOrEqual(2);
    for (const c of initReport.assets.cctvProps) {
      expect(c.usingEditedGlb).toBe(true);
      expect(c.intact).toBe(true);
      expect(c.lodCount).toBe(3);
    }
    expect(initReport.assets.shootableLightProps.length).toBe(1);
    expect(initReport.assets.shootableLightProps[0].usingEditedGlb).toBe(true);
    expect(initReport.assets.shootableLightProps[0].lodCount).toBe(3);
    expect(initReport.assets.propTypeLodAudit.length).toBe(7);
    for (const entry of initReport.assets.propTypeLodAudit) {
      expect(entry.usingEditedGlb, `${entry.propType} missing edited GLB`).toBe(true);
      expect(entry.lodCount, `${entry.propType} missing 3 LOD tiers`).toBe(3);
    }

    // Screenshot 01: Spawn lane view showing edited M4A1 GLB, 1P gloves & ripstop sleeves, armed S.W.A.T. & FSB 3P operators + shadows
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '01-m4-cqb-hipfire-operators.png') });

    // 2. Verify M4A1 ADS sight picture & sculpted EOTech Holo + fire a 3-round burst for Thin-Instance shell casings
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      const b = s.getCalibBullseyePos();
      s.aimAtWorldPoint(b[0], b[1], b[2]);
      s.setAds(true);
    });
    await waitFrames(page, 8);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '02-m4-cqb-ads-holo.png') });

    // Fire a 3-round burst into the calibration bullseye to verify Thin-Instance shell casings
    await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(true));
    await waitFrames(page, 4);
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.setTrigger(false);
      window.__SUPERSTRIKE__!.setAds(false);
    });
    const shellCasingsTelemetry = await page.evaluate(() => window.__SUPERSTRIKE__!.getShellCasingTelemetry());
    expect(shellCasingsTelemetry.usesThinInstances).toBe(true);
    expect(shellCasingsTelemetry.activeCount).toBeGreaterThanOrEqual(1);
    await waitFrames(page, 3);

    // 3. Audit & VISUALLY CAPTURE ALL 12 edited firearms (zero unverified weapons!)
    const weaponShowcase: Array<{
      loadout: { weaponId: string; optic: string; barrel: string; grip: string };
      shot: string;
      ads?: boolean;
    }> = [
      {
        loadout: { weaponId: 'ak_tac', optic: 'scope_1_5x', barrel: 'flash_hider', grip: 'angled_grip' },
        shot: '03-ak-tac-hipfire.png',
      },
      {
        loadout: { weaponId: 'scar_h', optic: 'acog_2_5x', barrel: 'compensator', grip: 'vertical_grip' },
        shot: '04-scar-h-acog-ads.png',
        ads: true,
      },
      {
        loadout: { weaponId: 'scar_h', optic: 'acog_2_5x', barrel: 'compensator', grip: 'vertical_grip' },
        shot: '04b-scar-h-hipfire.png',
      },
      {
        loadout: { weaponId: 'mp7_sd', optic: 'reflex', barrel: 'suppressor', grip: 'vertical_grip' },
        shot: '05-mp7-suppressed-hipfire.png',
      },
      {
        loadout: { weaponId: 'm870_breach', optic: 'red_dot', barrel: 'standard', grip: 'none' },
        shot: '06-m870-shotgun-hipfire.png',
      },
      {
        loadout: { weaponId: 'm870_breach', optic: 'red_dot', barrel: 'standard', grip: 'none' },
        shot: '06b-m870-red-dot-ads.png',
        ads: true,
      },
      {
        loadout: { weaponId: 'p226_tac', optic: 'iron', barrel: 'muzzle_brake', grip: 'none' },
        shot: '07-p226-sidearm-hipfire.png',
      },
      {
        loadout: { weaponId: 'vector_45', optic: 'holo', barrel: 'compensator', grip: 'vertical_grip' },
        shot: '08a-vector45-hipfire.png',
      },
      {
        loadout: { weaponId: 'mp5_k', optic: 'red_dot', barrel: 'flash_hider', grip: 'vertical_grip' },
        shot: '08b-mp5k-hipfire.png',
      },
      {
        loadout: { weaponId: 'hk417_dmr', optic: 'acog_2_5x', barrel: 'muzzle_brake', grip: 'vertical_grip' },
        shot: '08c-hk417-dmr-hipfire.png',
      },
      {
        loadout: { weaponId: 'sasg_auto', optic: 'reflex', barrel: 'standard', grip: 'angled_grip' },
        shot: '08d-sasg-auto-hipfire.png',
      },
      {
        loadout: { weaponId: 'smg11_sec', optic: 'holo', barrel: 'flash_hider', grip: 'vertical_grip' },
        shot: '08e-smg11-sec-hipfire.png',
      },
      {
        loadout: { weaponId: 'super_shorty', optic: 'red_dot', barrel: 'standard', grip: 'none' },
        shot: '08f-super-shorty-hipfire.png',
      },
    ];

    const weaponAudits: Array<{
      weaponId: string;
      usingEditedGlb: boolean;
      hasEditedGloves: boolean;
      sockets: number;
    }> = [
      {
        weaponId: initReport.assets.viewmodelSurgery.weaponId,
        usingEditedGlb: initReport.assets.viewmodelSurgery.usingEditedGlb,
        hasEditedGloves: initReport.assets.viewmodelSurgery.hasEditedGloves,
        sockets: initReport.assets.viewmodelSurgery.activeSockets.length,
      },
    ];

    for (const item of weaponShowcase) {
      await page.evaluate((l) => {
        const s = window.__SUPERSTRIKE__!;
        s.setAds(false);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        s.setLoadout(l as any);
        s.teleportFoot(0, 0.02, 4.0, 0, -0.02);
      }, item.loadout);
      await waitFrames(page, 3);

      if (item.ads) {
        await page.evaluate(() => {
          const s = window.__SUPERSTRIKE__!;
          const b = s.getCalibBullseyePos();
          s.aimAtWorldPoint(b[0], b[1], b[2]);
          s.setAds(true);
        });
        await waitFrames(page, 8);
      }

      const audit = await page.evaluate(() => window.__SUPERSTRIKE__!.getAssetPipelineReport().viewmodelSurgery);
      expect(audit.usingEditedGlb, `${item.loadout.weaponId} not using edited GLB`).toBe(true);
      expect(audit.hasEditedGloves, `${item.loadout.weaponId} missing edited 1P gloves`).toBe(true);
      expect(audit.activeSockets.length, `${item.loadout.weaponId} missing sockets`).toBe(8);
      if (!weaponAudits.some((w) => w.weaponId === audit.weaponId)) {
        weaponAudits.push({
          weaponId: audit.weaponId,
          usingEditedGlb: audit.usingEditedGlb,
          hasEditedGloves: audit.hasEditedGloves,
          sockets: audit.activeSockets.length,
        });
      }

      await page.screenshot({ path: path.join(ARTIFACT_DIR, item.shot) });
      if (item.ads) {
        await page.evaluate(() => window.__SUPERSTRIKE__!.setAds(false));
        await waitFrames(page, 3);
      }
    }
    expect(weaponAudits.length).toBe(12);

    // Switch back to M4A1 for ADS parallax (< 1px) + monitor-distance turn-ratio audit & 3P operator close-up
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.setLoadout({
        weaponId: 'm4_cqb',
        optic: 'holo',
        barrel: 'flash_hider',
        grip: 'vertical_grip',
      });
      s.teleportFoot(0, 0.02, 4.0, 0, 0);
    });
    await waitFrames(page, 3);

    // Verify Gate 4 monitor-distance ADS turn ratio (ACOG 2.5x) & <1px ADS reticle parallax on dummy_25m
    const adsTurnRatioAudit = await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.setLoadout({ weaponId: 'scar_h', optic: 'acog_2_5x', barrel: 'compensator', grip: 'vertical_grip' });
      s.setAds(false);
      const yawHip0 = s.getPlayerState().yawRad;
      s.applyRawLookDelta(200, 0);
      const deltaHip = Math.abs(s.getPlayerState().yawRad - yawHip0);
      s.setAds(true);
      return { deltaHip };
    });
    await waitFrames(page, 8);
    const adsTurnRatioResult = await page.evaluate((hipDelta) => {
      const s = window.__SUPERSTRIKE__!;
      const yawAds0 = s.getPlayerState().yawRad;
      s.applyRawLookDelta(200, 0);
      const deltaAds = Math.abs(s.getPlayerState().yawRad - yawAds0);
      const measuredRatio = deltaAds / Math.max(1e-6, hipDelta);
      const hipVFovRad = 2 * Math.atan(Math.tan((90 * Math.PI) / 360) / (16 / 9));
      const adsVFovRad = 2 * Math.atan(Math.tan(hipVFovRad * 0.5) / 2.5);
      const expectedRatio = Math.tan(adsVFovRad * 0.5) / Math.tan(hipVFovRad * 0.5);
      s.setAds(false);
      s.setLoadout({ weaponId: 'm4_cqb', optic: 'holo', barrel: 'flash_hider', grip: 'vertical_grip' });
      return {
        measuredRatio: Number(measuredRatio.toFixed(4)),
        expectedRatio: Number(expectedRatio.toFixed(4)),
        error: Number(Math.abs(measuredRatio - expectedRatio).toFixed(4)),
      };
    }, adsTurnRatioAudit.deltaHip);
    expect(adsTurnRatioResult.error).toBeLessThan(0.03);
    await waitFrames(page, 3);

    const target25Head = await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      const d25 = s.getDummyStates().find((d) => d.id === 'dummy_25m')!;
      s.aimAtWorldPoint(d25.headPos[0], d25.headPos[1], d25.headPos[2]);
      s.setAds(true);
      return d25.headPos;
    });
    await waitFrames(page, 8);
    await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(true));
    await page.waitForFunction(
      () => window.__SUPERSTRIKE__?.getLastHit()?.targetId === 'dummy_25m',
      null,
      { polling: 100, timeout: 15_000 },
    );
    const adsParallaxAudit = await page.evaluate((headPos) => {
      const s = window.__SUPERSTRIKE__!;
      s.setTrigger(false);
      s.setAds(false);
      const hit = s.getLastHit();
      if (!hit) return { hitFound: false, errorMeters: 999, errorPx: 999 };
      const p = hit.point as unknown as { _x?: number; _y?: number; _z?: number; x?: number; y?: number; z?: number };
      const hx = p.x ?? p._x ?? 0;
      const hy = p.y ?? p._y ?? 0;
      const errM = Math.hypot(hx - headPos[0], hy - headPos[1]);
      const hipVFovRad = 2 * Math.atan(Math.tan((90 * Math.PI) / 360) / (16 / 9));
      const adsVFovRad = 2 * Math.atan(Math.tan(hipVFovRad * 0.5) / 1.08);
      const pxPerRad = 1080 / (2 * Math.tan(adsVFovRad * 0.5));
      const errPx = (errM / Math.max(1, hit.distance)) * pxPerRad;
      return {
        hitFound: true,
        targetId: hit.targetId,
        zone: hit.zone,
        distanceM: Number(hit.distance.toFixed(3)),
        errorMeters: Number(errM.toFixed(5)),
        errorPx: Number(errPx.toFixed(3)),
      };
    }, target25Head);
    expect(adsParallaxAudit.hitFound, 'ADS parallax verification shot missed dummy_25m').toBe(true);
    expect(adsParallaxAudit.errorPx, 'ADS parallax error exceeded 1px').toBeLessThan(1.0);
    await waitFrames(page, 3);

    // 4. Close-up inspection of BOTH armed 3P Rigged Operators (Navy-Blue S.W.A.T. Attacker + M4A1, Crouching FSB Defender + AK-47M)
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.setOperatorAnimState('dummy_5m', 'ads');
      s.setOperatorAnimState('dummy_10m', 'crouch');
      s.teleportFoot(-1.35, 0.02, 2.35, 0, 0);
      s.aimAtWorldPoint(-1.55, 1.15, -3.2);
    });
    await waitFrames(page, 6);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '09-3p-operators-retargeted-closeup.png') });

    // 5. Inspect edited Jersey Barriers in West Bay with grounded cast shadows & contact AO
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.teleportFoot(-8.5, 0.02, 2.4, 0, -0.14);
      s.aimAtWorldPoint(-8.5, 0.65, -1.5);
    });
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '10-props-jersey-barrier.png') });

    // 6. Inspect Darkroom Office edited props intact (Chair, Glowing Monitor, Floor Extinguisher, Flat Crates + Contact AO)
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.teleportFoot(9.45, 0.02, -26.05, 0, 0);
      s.aimAtWorldPoint(11.20, 0.95, -27.45);
    });
    await waitFrames(page, 5);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '11-office-props-intact-lit.png') });

    // Capture dedicated intact Ceiling Light close-up BEFORE shooting it out!
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.teleportFoot(9.75, 0.02, -26.40, 0, 0);
      s.aimAtWorldPoint(11.15, 2.66, -27.35);
    });
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '12-ceiling-light-intact.png') });

    // Shoot out Ceiling Light & immediately capture shattered dark ceiling fixture!
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.aimAtWorldPoint(11.15, 2.60, -27.35);
      s.setAds(true);
    });
    await waitFrames(page, 7);
    await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(true));
    await waitFrames(page, 3);
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.setTrigger(false);
      s.setAds(false);
      s.aimAtWorldPoint(11.15, 2.66, -27.35);
    });
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '13-ceiling-light-fractured.png') });

    // Now shoot ALL 4 destructible office clutter props cleanly (ADS zero-spread) BEFORE capturing darkroom shot!
    const officeTargets: Array<[number, number, number]> = [
      [11.75, 0.96, -27.20], // Monitor
      [10.55, 0.52, -27.20], // Office Chair
      [9.95, 0.16, -29.35],  // Weapon Crate 1 (clear line of sight!)
      [11.35, 0.30, -28.30], // Floor Extinguisher (spaced clear of crates & chair!)
    ];
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.teleportFoot(9.45, 0.02, -26.05, 0, 0);
      s.setAds(true);
    });
    await waitFrames(page, 7);
    for (const [tx, ty, tz] of officeTargets) {
      await page.evaluate(
        ([x, y, z]) => {
          const s = window.__SUPERSTRIKE__!;
          if (z < -28.1) {
            // Step slightly past chair so crate_1 & extinguisher_1 have 100% unobstructed sightlines
            s.teleportFoot(9.65, 0.02, -27.85, 0, 0);
          } else {
            s.teleportFoot(9.45, 0.02, -26.05, 0, 0);
          }
          s.aimAtWorldPoint(x, y, z);
          s.setTrigger(true);
        },
        [tx, ty, tz],
      );
      await waitFrames(page, 3);
      await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(false));
      await waitFrames(page, 2);
    }
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.setAds(false);
      s.teleportFoot(9.45, 0.02, -26.05, 0, 0);
      s.aimAtWorldPoint(11.20, 0.95, -27.45);
    });
    await waitFrames(page, 10);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '14-office-props-fractured-darkroom.png') });

    // 7. Inspect & shoot flush wall-mounted CCTV camera in Killhouse hallway -> capture intact & destroyed closeups!
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.teleportFoot(6.45, 0.02, -19.85, 0, 0);
      s.aimAtWorldPoint(5.32, 2.52, -18.55);
    });
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '15-cctv-intact-closeup.png') });

    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.aimAtWorldPoint(5.36, 2.54, -18.55);
      s.setTrigger(true);
    });
    await waitFrames(page, 3);
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.setTrigger(false);
      s.aimAtWorldPoint(5.32, 2.52, -18.55);
    });
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '16-cctv-destroyed-closeup.png') });

    // 8. Verify Gate 2 in-game Render Scale slider (0.5x - 1.5x) & Dynamic Resolution toggle in Settings UI!
    await page.evaluate(() => window.__SUPERSTRIKE__!.setDrawerOpen(true));
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '17-settings-render-scale-ui.png') });

    const renderScaleAudit = await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.setRenderScale(0.5);
      const dpr05 = s.checkRetinaDprClamp(2.0);
      const rs05 = s.getAssetPipelineReport().scaleSettings.renderScale;
      s.setRenderScale(1.5);
      const dpr15 = s.checkRetinaDprClamp(2.0);
      const rs15 = s.getAssetPipelineReport().scaleSettings.renderScale;
      s.setRenderScale(1.0);
      const dpr10 = s.checkRetinaDprClamp(2.0);
      s.setDynamicResolution(false);
      const dynOff = s.getAssetPipelineReport().scaleSettings.dynamicResolution;
      s.setDynamicResolution(true);
      const dynOn = s.getAssetPipelineReport().scaleSettings.dynamicResolution;
      s.setDrawerOpen(false);
      return { dpr05, rs05, dpr10, dpr15, rs15, dynOff, dynOn };
    });
    expect(renderScaleAudit.rs05).toBe(0.5);
    expect(renderScaleAudit.rs15).toBe(1.5);
    expect(renderScaleAudit.dpr05).toBeLessThan(renderScaleAudit.dpr10);
    expect(renderScaleAudit.dpr15).toBeGreaterThan(renderScaleAudit.dpr10);
    expect(renderScaleAudit.dynOff).toBe(false);
    expect(renderScaleAudit.dynOn).toBe(true);

    // 9. Verify zero viewmodel wall clipping when pressed right against a concrete wall in ADS!
    await page.evaluate(() => {
      const s = window.__SUPERSTRIKE__!;
      s.teleportFoot(5.48, 0.02, -19.20, 0, 0);
      s.aimAtWorldPoint(5.12, 1.62, -19.20);
      s.setAds(true);
    });
    await waitFrames(page, 7);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '18-wall-pressed-ads-noclip.png') });
    await page.evaluate(() => window.__SUPERSTRIKE__!.setAds(false));
    await waitFrames(page, 3);

    // Final telemetry & state assertions
    const finalState = await page.evaluate(() => ({
      havokActive: window.__SUPERSTRIKE__!.havokActive,
      telemetry: window.__SUPERSTRIKE__!.getTelemetry(),
      assets: window.__SUPERSTRIKE__!.getAssetPipelineReport(),
      destruction: window.__SUPERSTRIKE__!.getDestructionState(),
    }));

    const extProp = finalState.assets.editedProps.find((p) => p.id === 'extinguisher_1');
    const monProp = finalState.assets.editedProps.find((p) => p.id === 'monitor_1');
    const chairProp = finalState.assets.editedProps.find((p) => p.id === 'office_chair_1');
    const crateProp = finalState.assets.editedProps.find((p) => p.id === 'crate_1');
    const cctvHall = finalState.assets.cctvProps.find((c) => c.id === 'cctv_killhouse_hall');
    const lamp1 = finalState.destruction.shootableLights.find((l) => l.id === 'killhouse_lamp_1');

    expect(extProp?.fractured).toBe(true);
    expect(monProp?.fractured).toBe(true);
    expect(chairProp?.fractured).toBe(true);
    expect(crateProp?.fractured).toBe(true);
    expect(cctvHall?.intact).toBe(false);
    expect(lamp1?.intact).toBe(false);
    expect(lamp1?.lightEnabled).toBe(false);

    // Mac M4/M5 draw-call & CPU sim gates
    expect(finalState.telemetry.drawCalls).toBeLessThanOrEqual(220);
    expect(finalState.telemetry.cpuSimAvgMs).toBeLessThan(8.0);
    expect(finalState.telemetry.cpuSimP99Ms).toBeLessThan(12.0);
    expect(finalState.telemetry.gcSpikeCountOver16ms).toBe(0);
    expect(finalState.telemetry.nanTransformCount).toBe(0);

    // Verify CREDITS.md completeness
    const creditsMd = fs.readFileSync(path.resolve(process.cwd(), 'CREDITS.md'), 'utf8');
    const catalogJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'scripts/assets/catalog.json'), 'utf8'),
    );
    for (const a of catalogJson.assets) {
      expect(creditsMd, `CREDITS.md missing entry for ${a.id}`).toContain(`\`${a.id}\``);
      expect(creditsMd, `CREDITS.md missing URL for ${a.id}`).toContain(a.uid);
    }
    expect(creditsMd, 'CREDITS.md missing tactical_anims.glb entry').toContain('tactical_anims.glb');

    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(consoleWarnings, `Console warnings: ${consoleWarnings.join(' | ')}`).toEqual([]);

    const summary = {
      gate1: {
        consoleErrors: consoleErrors.length,
        consoleWarnings: consoleWarnings.length,
        pageErrors: pageErrors.length,
        nanTransformCount: finalState.telemetry.nanTransformCount,
        rightHanded: finalState.telemetry.rightHanded,
        frameGraphActive: finalState.telemetry.frameGraphActive,
        havokActive: finalState.havokActive,
      },
      gate2Controls: {
        shadersPrewarmedAtLoad: finalState.assets.shadersPrewarmed,
        renderScaleSliderVerified: renderScaleAudit,
        dynamicResolutionToggleVerified: renderScaleAudit.dynOff === false && renderScaleAudit.dynOn === true,
        shellCasingsThinInstances: shellCasingsTelemetry,
        debrisThinInstances: finalState.destruction.debris,
      },
      loadedGlbCount: finalState.assets.assets.loadedAssets.length,
      failedGlbCount: finalState.assets.assets.failedAssets.length,
      externalRequestsCount: externalRequests.length,
      iblActive: finalState.assets.iblActive,
      adsParallaxAudit,
      adsTurnRatioAudit: adsTurnRatioResult,
      weaponsAuditedAndCaptured: weaponAudits.length,
      operatorRigsAnimatedAndArmed: finalState.assets.operatorRigs.filter((r) => r.usesAnimatorAvatar && r.hasHeldWeapon).length,
      editedPropTypesWith3Lods: finalState.assets.propTypeLodAudit.filter(
        (p) => p.usingEditedGlb && p.lodCount === 3,
      ).length,
      propTypeLodAudit: finalState.assets.propTypeLodAudit,
      fracturedSwapsVerified: {
        extinguisher: extProp?.fractured,
        monitor: monProp?.fractured,
        officeChair: chairProp?.fractured,
        crate: crateProp?.fractured,
        cctvHallDestroyed: !cctvHall?.intact,
        ceilingLightDestroyed: !lamp1?.intact,
      },
      telemetry: {
        drawCalls: finalState.telemetry.drawCalls,
        cpuSimAvgMs: finalState.telemetry.cpuSimAvgMs,
        cpuSimP99Ms: finalState.telemetry.cpuSimP99Ms,
        cpuSimMaxMs: finalState.telemetry.cpuSimMaxMs,
        gcSpikeCountOver16ms: finalState.telemetry.gcSpikeCountOver16ms,
        retina2xClamped: initReport.retina2xClamped,
        activeMeshes: finalState.telemetry.activeMeshes,
        clusteredLightsCount: finalState.telemetry.clusteredLightsCount,
      },
    };
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'm3-telemetry.json'),
      JSON.stringify(summary, null, 2),
      'utf8',
    );
    console.log('M3 AUDIT SUMMARY:', JSON.stringify(summary));
  });
});
