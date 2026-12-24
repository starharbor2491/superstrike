import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { WeaponLoadout } from '../src/weapons/weaponData';

const GRID_SHOTS_DIR =
  process.env.ALIGNMENT_GRID_DIR ??
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/dffb1721-bd46-45d0-b5f2-5a3cace01e3e/scratch/alignment-grids';

mkdirSync(GRID_SHOTS_DIR, { recursive: true });

interface OverlayGridOptions {
  label?: string;
  telemetry?: string;
  minorStep?: number;
  majorStep?: number;
  showRuleOfThirds?: boolean;
  showCenterCrosshair?: boolean;
  showCenterRings?: boolean;
  ringRadii?: number[];
  compactBadge?: boolean;
  highlightRect?: { x: number; y: number; width: number; height: number; label?: string };
  cropRect?: { left: number; top: number; width: number; height: number; zoom?: number };
}

interface OverlayGridModule {
  overlayGridOnPng: (
    inputPath: string,
    outputPath: string,
    opts?: OverlayGridOptions,
  ) => Promise<{ outputPath: string; width: number; height: number }>;
  overlayGridOnBuffer: (
    inputBuffer: Buffer,
    opts?: OverlayGridOptions,
  ) => Promise<{ buffer: Buffer; width: number; height: number }>;
  composeStackedGriddedPng: (
    panels: Array<{ buffer?: Buffer; inputPath?: string; opts?: OverlayGridOptions }>,
    outputPath: string,
  ) => Promise<{ outputPath: string; width: number; height: number }>;
  composeFullWithZoomCropsPng: (
    mainPanel: { buffer: Buffer; opts?: OverlayGridOptions },
    cropPanels: Array<{
      buffer: Buffer;
      cropRect: { left: number; top: number; width: number; height: number };
      label: string;
      telemetry?: string;
      showCenterCrosshair?: boolean;
      showCenterRings?: boolean;
    }>,
    outputPath: string,
  ) => Promise<{ outputPath: string; width: number; height: number }>;
}

async function loadOverlayGridModule(): Promise<OverlayGridModule> {
  const modUrl = pathToFileURL(resolve(process.cwd(), 'scripts/assets/overlay_grid.mjs')).href;
  return (await import(modUrl)) as OverlayGridModule;
}

test.describe('SUPERSTRIKE — Visual Alignment Calibration Grid Inspection Suite', () => {
  test('captures all 19 gridded alignment PNGs across Gunsmith, 1P Knives, 1P ADS Optics, 3D Corner Avatar HUD & Sheared Concrete Rebar with zero errors', async ({
    page,
  }) => {
    test.setTimeout(600_000);

    const gridMod = await loadOverlayGridModule();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/?backend=webgl2', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__SUPERSTRIKE__?.ready), null, {
      timeout: 45_000,
    });
    // Guarantee every background weapon & knife GLB is preloaded before capturing any Gunsmith or 1P shot
    await page.evaluate(() => window.__SUPERSTRIKE__!.waitForAllAssets());
    await page.waitForTimeout(500);

    const manifest: Array<{
      file: string;
      label: string;
      width: number;
      height: number;
      telemetry: string;
    }> = [];

    const saveSingleGridded = async (
      filename: string,
      label: string,
      telemetry: string,
      extraOpts?: Partial<OverlayGridOptions>,
    ): Promise<void> => {
      const rawBuf = await page.screenshot({ type: 'png' });
      const { buffer, width, height } = await gridMod.overlayGridOnBuffer(rawBuf, {
        label,
        telemetry,
        ...extraOpts,
      });
      const outPath = resolve(GRID_SHOTS_DIR, filename);
      writeFileSync(outPath, buffer);
      manifest.push({ file: filename, label, width, height, telemetry });
    };

    // =========================================================================
    // 1. GUNSMITH SHOWCASE ALIGNMENT SHOTS (grid_01 .. grid_09)
    // =========================================================================
    const openGunsmithWithLoadout = async (loadout: WeaponLoadout): Promise<{ weaponName: string; drawCalls: number }> => {
      const info = await page.evaluate(async (lo) => {
        const api = window.__SUPERSTRIKE__!;
        api.setGunsmithOpen(false);
        api.setLoadout(lo);
        api.setGunsmithOpen(true, 'overview');
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        const wep = api.getWeaponState();
        const tel = api.getTelemetry();
        return {
          open: api.isGunsmithOpen(),
          weaponId: wep.weaponId,
          weaponName: wep.weaponName,
          drawCalls: tel.drawCalls,
        };
      }, loadout);
      expect(info.open, 'Gunsmith must be open for showcase inspection').toBe(true);
      expect(info.weaponId, `Gunsmith must equip ${loadout.weaponId}`).toBe(loadout.weaponId);
      await page.mouse.move(640, 100);
      await page.waitForTimeout(300);
      return { weaponName: info.weaponName, drawCalls: info.drawCalls };
    };

    const dragGunsmithStage = async (
      fromX: number,
      fromY: number,
      toX: number,
      toY: number,
    ): Promise<void> => {
      await page.mouse.move(fromX, fromY);
      await page.mouse.down();
      await page.mouse.move(toX, toY, { steps: 10 });
      await page.mouse.up();
      await page.mouse.move(640, 100);
      await page.waitForTimeout(340);
      await page.evaluate(
        () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      );
    };

    // Shot 01: M4-CQB + Holo optic — Stacked Side Profile + 3/4 Orbit View (both full 1280x720!)
    {
      const lo: WeaponLoadout = {
        weaponId: 'm4_cqb',
        optic: 'holo',
        barrel: 'flash_hider',
        grip: 'vertical_grip',
        camo: 'matte_black',
        reticleColor: 'red',
      };
      const meta = await openGunsmithWithLoadout(lo);
      // Orbit smoothly toward flat broadside profile (yaw ~ 0)
      await dragGunsmithStage(710, 310, 742, 316);
      const sideBuf = await page.screenshot({ type: 'png' });
      // Orbit smoothly to front 3/4 inspection angle
      await dragGunsmithStage(742, 316, 662, 302);
      const threeQuarterBuf = await page.screenshot({ type: 'png' });

      const outPath = resolve(GRID_SHOTS_DIR, 'grid_01_gunsmith_m4_holo.png');
      const composed = await gridMod.composeStackedGriddedPng(
        [
          {
            buffer: sideBuf,
            opts: {
              label: '01A GUNSMITH M4-CQB + HOLO (SIDE PROFILE)',
              telemetry: `WEAPON: ${meta.weaponName} | OPTIC: HOLO 1X | VIEW: SIDE | DC: ${meta.drawCalls}`,
            },
          },
          {
            buffer: threeQuarterBuf,
            opts: {
              label: '01B GUNSMITH M4-CQB + HOLO (3/4 ORBIT)',
              telemetry: `WEAPON: ${meta.weaponName} | OPTIC: HOLO 1X | VIEW: 3/4 | DC: ${meta.drawCalls}`,
            },
          },
        ],
        outPath,
      );
      manifest.push({
        file: 'grid_01_gunsmith_m4_holo.png',
        label: '01 GUNSMITH M4-CQB + HOLO (SIDE & 3/4)',
        width: composed.width,
        height: composed.height,
        telemetry: `WEAPON: ${meta.weaponName} | OPTIC: HOLO 1X | VIEWS: SIDE + 3/4`,
      });
    }

    // Shots 02 .. 09: Gunsmith firearms & all 4 Sketchfab knives
    const gunsmithShots: Array<{
      file: string;
      label: string;
      opticLabel: string;
      loadout: WeaponLoadout;
    }> = [
      {
        file: 'grid_02_gunsmith_ak_acog.png',
        label: '02 GUNSMITH AK-47M TAC + ACOG 2.5X',
        opticLabel: 'ACOG 2.5X',
        loadout: {
          weaponId: 'ak_tac',
          optic: 'acog_2_5x',
          barrel: 'compensator',
          grip: 'vertical_grip',
          camo: 'matte_black',
          reticleColor: 'red',
        },
      },
      {
        file: 'grid_03_gunsmith_awm_sniper.png',
        label: '03 GUNSMITH AWM .338 + BALLISTIC 4-10X',
        opticLabel: 'BALLISTIC 4-10X',
        loadout: {
          weaponId: 'awm_338',
          optic: 'sniper_4_10x',
          barrel: 'muzzle_brake',
          grip: 'none',
          camo: 'olive_drab',
          reticleColor: 'green',
        },
      },
      {
        file: 'grid_04_gunsmith_barrett_lpvo.png',
        label: '04 GUNSMITH M82A1 .50 + LPVO 1.5-6X',
        opticLabel: 'LPVO 1.5-6X',
        loadout: {
          weaponId: 'barrett_50',
          optic: 'lpvo_1_6x',
          barrel: 'muzzle_brake',
          grip: 'none',
          camo: 'matte_black',
          reticleColor: 'red',
        },
      },
      {
        file: 'grid_05_gunsmith_deagle_reddot.png',
        label: '05 GUNSMITH DEAGLE .50 + RED DOT',
        opticLabel: 'RED DOT 1X',
        loadout: {
          weaponId: 'deagle_50',
          optic: 'red_dot',
          barrel: 'muzzle_brake',
          grip: 'none',
          camo: 'matte_black',
          reticleColor: 'red',
        },
      },
      {
        file: 'grid_06_gunsmith_knives_karambit.png',
        label: '06 GUNSMITH KNIFE — KARAMBIT',
        opticLabel: 'MELEE',
        loadout: {
          weaponId: 'knife_karambit',
          optic: 'iron',
          barrel: 'standard',
          grip: 'none',
          camo: 'matte_black',
          reticleColor: 'red',
        },
      },
      {
        file: 'grid_07_gunsmith_knives_bayonet.png',
        label: '07 GUNSMITH KNIFE — M9 BAYONET',
        opticLabel: 'MELEE',
        loadout: {
          weaponId: 'knife_bayonet',
          optic: 'iron',
          barrel: 'standard',
          grip: 'none',
          camo: 'matte_black',
          reticleColor: 'red',
        },
      },
      {
        file: 'grid_08_gunsmith_knives_butterfly.png',
        label: '08 GUNSMITH KNIFE — BALISONG BUTTERFLY',
        opticLabel: 'MELEE',
        loadout: {
          weaponId: 'knife_butterfly',
          optic: 'iron',
          barrel: 'standard',
          grip: 'none',
          camo: 'matte_black',
          reticleColor: 'red',
        },
      },
      {
        file: 'grid_09_gunsmith_knives_hatchet.png',
        label: '09 GUNSMITH KNIFE — TOMAHAWK HATCHET',
        opticLabel: 'MELEE',
        loadout: {
          weaponId: 'knife_hatchet',
          optic: 'iron',
          barrel: 'standard',
          grip: 'none',
          camo: 'matte_black',
          reticleColor: 'red',
        },
      },
    ];

    for (const shot of gunsmithShots) {
      const meta = await openGunsmithWithLoadout(shot.loadout);
      await saveSingleGridded(
        shot.file,
        shot.label,
        `WEAPON: ${meta.weaponName} | OPTIC: ${shot.opticLabel} | VIEW: GUNSMITH | DC: ${meta.drawCalls}`,
      );
    }

    // Close Gunsmith and enter clean bot-free KILLBOX sandbox for deterministic 1P grip & ADS calibration
    await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      api.setGunsmithOpen(false);
      api.startMatch('sandbox', { localTeam: 'attacker' });
      api.setSuppressEngageHint(true);
      api.setAds(false);
      await api.advanceSimSeconds(0.25);
    });

    // =========================================================================
    // 2. FIRST-PERSON GLOVED HAND GRIP CHECKS (grid_10 .. grid_13)
    // =========================================================================
    const fpKnifeShots: Array<{ file: string; label: string; weaponId: WeaponLoadout['weaponId'] }> = [
      { file: 'grid_10_fp_knives_karambit.png', label: '10 1P GRIP — KARAMBIT', weaponId: 'knife_karambit' },
      { file: 'grid_11_fp_knives_bayonet.png', label: '11 1P GRIP — M9 BAYONET', weaponId: 'knife_bayonet' },
      { file: 'grid_12_fp_knives_butterfly.png', label: '12 1P GRIP — BALISONG BUTTERFLY', weaponId: 'knife_butterfly' },
      { file: 'grid_13_fp_knives_hatchet.png', label: '13 1P GRIP — TOMAHAWK HATCHET', weaponId: 'knife_hatchet' },
    ];

    for (const kShot of fpKnifeShots) {
      const state = await page.evaluate(async (wid) => {
        const api = window.__SUPERSTRIKE__!;
        api.setAds(false);
        api.setStance('standing');
        api.setLean(0);
        api.setLoadout({
          weaponId: wid,
          optic: 'iron',
          barrel: 'standard',
          grip: 'none',
          camo: 'matte_black',
          reticleColor: 'red',
        });
        // Sunlit central KILLBOX Atrium backdrop so dark gloves & knife silhouettes stand out cleanly
        api.teleportFoot(-3.2, 0.05, 4.6, -0.68, -0.04);
        await api.advanceSimSeconds(0.42);
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        const wep = api.getWeaponState();
        return {
          weaponName: wep.weaponName,
          isMelee: wep.isMeleeWeapon,
          vmVisible: api.getViewmodelVisible(),
          vmFovDeg: Number(((api.getViewmodelFovRad() * 180) / Math.PI).toFixed(1)),
        };
      }, kShot.weaponId);

      expect(state.isMelee, `${kShot.weaponId} must report isMeleeWeapon === true`).toBe(true);
      expect(state.vmVisible, `${kShot.weaponId} first-person viewmodel must be visible`).toBe(true);

      await saveSingleGridded(
        kShot.file,
        kShot.label,
        `WEAPON: ${state.weaponName} | POSE: 1P HIP GRIP | VM FOV: ${state.vmFovDeg}deg`,
      );
    }

    // =========================================================================
    // 3. FIRST-PERSON ADS OPTICAL CENTER & SIGHT PICTURE (grid_14 .. grid_17)
    // =========================================================================
    const fpAdsShots: Array<{
      file: string;
      label: string;
      opticLabel: string;
      loadout: WeaponLoadout;
      zoomSteps: number;
      minExpectedMag: number;
    }> = [
      {
        file: 'grid_14_fp_ads_m4_holo.png',
        label: '14 1P ADS — M4-CQB HOLO 1X',
        opticLabel: 'HOLO 1X',
        loadout: {
          weaponId: 'm4_cqb',
          optic: 'holo',
          barrel: 'flash_hider',
          grip: 'vertical_grip',
          camo: 'matte_black',
          reticleColor: 'red',
        },
        zoomSteps: 0,
        minExpectedMag: 1.0,
      },
      {
        file: 'grid_15_fp_ads_ak_acog.png',
        label: '15 1P ADS — AK-47M ACOG 2.5X',
        opticLabel: 'ACOG 2.5X',
        loadout: {
          weaponId: 'ak_tac',
          optic: 'acog_2_5x',
          barrel: 'compensator',
          grip: 'vertical_grip',
          camo: 'matte_black',
          reticleColor: 'cyan',
        },
        zoomSteps: 0,
        minExpectedMag: 2.4,
      },
      {
        file: 'grid_16_fp_ads_awm_10x.png',
        label: '16 1P ADS — AWM .338 BALLISTIC 10X',
        opticLabel: 'BALLISTIC 4-10X',
        loadout: {
          weaponId: 'awm_338',
          optic: 'sniper_4_10x',
          barrel: 'muzzle_brake',
          grip: 'none',
          camo: 'olive_drab',
          reticleColor: 'green',
        },
        zoomSteps: 6,
        minExpectedMag: 9.5,
      },
      {
        file: 'grid_17_fp_ads_dmr_lpvo_6x.png',
        label: '17 1P ADS — HK417 DMR LPVO 6X',
        opticLabel: 'LPVO 1.5-6X',
        loadout: {
          weaponId: 'hk417_dmr',
          optic: 'lpvo_1_6x',
          barrel: 'muzzle_brake',
          grip: 'vertical_grip',
          camo: 'matte_black',
          reticleColor: 'red',
        },
        zoomSteps: 9,
        minExpectedMag: 5.5,
      },
    ];

    for (const adsShot of fpAdsShots) {
      const adsState = await page.evaluate(
        async ({ lo, steps }) => {
          const api = window.__SUPERSTRIKE__!;
          api.setAds(false);
          api.setStance('standing');
          api.setLean(0);
          api.setLoadout(lo);
          api.teleportFoot(-4.5, 0.05, 5.2, -0.35, -0.02);
          await api.advanceSimSeconds(0.15);
          api.setAds(true);
          await api.advanceSimSeconds(0.55);
          for (let i = 0; i < steps; i++) {
            api.adjustVariableZoom(1);
          }
          if (steps > 0) {
            await api.advanceSimSeconds(0.25);
          }
          await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
          const wep = api.getWeaponState();
          return {
            weaponName: wep.weaponName,
            adsAlpha: Number(wep.adsAlpha.toFixed(2)),
            mag: Number(wep.opticMagnification.toFixed(2)),
          };
        },
        { lo: adsShot.loadout, steps: adsShot.zoomSteps },
      );

      expect(adsState.adsAlpha, `${adsShot.file} must reach full ADS (>= 0.95)`).toBeGreaterThanOrEqual(0.95);
      expect(
        adsState.mag,
        `${adsShot.file} must reach magnification >= ${adsShot.minExpectedMag}x`,
      ).toBeGreaterThanOrEqual(adsShot.minExpectedMag);

      await saveSingleGridded(
        adsShot.file,
        adsShot.label,
        `WEAPON: ${adsState.weaponName} | OPTIC: ${adsShot.opticLabel} | MAG: ${adsState.mag}x | ADS: ${adsState.adsAlpha}`,
      );
    }

    // Drop ADS cleanly before HUD Avatar check
    await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      api.setAds(false);
      await api.advanceSimSeconds(0.25);
    });

    // =========================================================================
    // 4. LIVE 3D CORNER OPERATOR AVATAR HUD CHECK (grid_18)
    // =========================================================================
    {
      await page.evaluate(async () => {
        const api = window.__SUPERSTRIKE__!;
        api.startMatch('tdm', { localTeam: 'attacker' });
        api.setSuppressEngageHint(true);
        api.setAds(false);
        api.setLoadout({
          weaponId: 'm4_cqb',
          optic: 'holo',
          barrel: 'flash_hider',
          grip: 'vertical_grip',
          camo: 'matte_black',
          reticleColor: 'red',
        });
        api.teleportFoot(17.4, 0.05, 11.5, 0.0, 0.0);
        api.setStance('standing');
        api.setLean(0);
        await api.advanceSimSeconds(0.30);
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      });

      // Verify ZERO SVG stick figure in bottom-left operator HUD and measure live 3D avatar slot geometry
      const avatarDomAudit = await page.evaluate(() => {
        const bottomLeft = document.querySelector<HTMLElement>('.hud-bottom-left');
        const svgCount = bottomLeft ? bottomLeft.querySelectorAll('svg').length : -1;
        const legacyStanceSvgCount = document.querySelectorAll('#hud-stance-svg').length;
        const slot = document.querySelector<HTMLElement>('#hud-avatar-slot');
        const slotRect = slot?.getBoundingClientRect();
        const tagText = document.querySelector('#hud-stance-tag')?.textContent?.trim() ?? '';
        return {
          svgCount,
          legacyStanceSvgCount,
          hasAvatarSlot: Boolean(slot),
          slotRect: slotRect
            ? {
                x: Math.round(slotRect.x),
                y: Math.round(slotRect.y),
                w: Math.round(slotRect.width),
                h: Math.round(slotRect.height),
              }
            : null,
          tagText,
        };
      });

      expect(avatarDomAudit.svgCount, 'Bottom-left HUD must have ZERO SVG stick figures').toBe(0);
      expect(avatarDomAudit.legacyStanceSvgCount, 'Legacy #hud-stance-svg element must be removed').toBe(0);
      expect(avatarDomAudit.hasAvatarSlot, 'Live 3D #hud-avatar-slot container must exist').toBe(true);
      expect(avatarDomAudit.slotRect?.w ?? 0, '#hud-avatar-slot width must be >= 60px').toBeGreaterThanOrEqual(60);
      expect(avatarDomAudit.slotRect?.h ?? 0, '#hud-avatar-slot height must be >= 80px').toBeGreaterThanOrEqual(80);

      // State A: STANDING
      const standState = await page.evaluate(async () => {
        const api = window.__SUPERSTRIKE__!;
        if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
          api.requestInstantRespawn();
        }
        api.teleportFoot(17.4, 0.05, 11.5, 0.0, 0.0);
        api.setStance('standing');
        await api.advanceSimSeconds(0.25);
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        const st = api.getPlayerState();
        return {
          stance: st.stance,
          isSprinting: st.isSprinting,
          tag: document.querySelector('#hud-stance-tag')?.textContent?.trim() ?? '',
        };
      });
      expect(standState.stance).toBe('standing');
      const standBuf = await page.screenshot({ type: 'png' });

      // State B: SPRINTING
      const sprintState = await page.evaluate(async () => {
        const api = window.__SUPERSTRIKE__!;
        if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
          api.requestInstantRespawn();
        }
        api.teleportFoot(17.4, 0.05, 11.5, 0.0, 0.0);
        api.setStance('standing');
        api.setSyntheticKey('ShiftLeft', true);
        api.setSyntheticKey('KeyW', true);
        await api.advanceSimSeconds(0.45);
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        const st = api.getPlayerState();
        return {
          stance: st.stance,
          isSprinting: st.isSprinting,
          speedHoriz: Number(st.speedHoriz.toFixed(2)),
          tag: document.querySelector('#hud-stance-tag')?.textContent?.trim() ?? '',
        };
      });
      expect(sprintState.isSprinting, 'Player must actively sprint for sprint avatar pose').toBe(true);
      const sprintBuf = await page.screenshot({ type: 'png' });

      // State C: CROUCHED
      const crouchState = await page.evaluate(async () => {
        const api = window.__SUPERSTRIKE__!;
        api.setSyntheticKey('KeyW', false);
        api.setSyntheticKey('ShiftLeft', false);
        await api.advanceSimSeconds(0.18);
        if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
          api.requestInstantRespawn();
        }
        api.teleportFoot(17.4, 0.05, 11.5, 0.0, 0.0);
        api.setStance('crouched');
        await api.advanceSimSeconds(0.32);
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        const st = api.getPlayerState();
        return {
          stance: st.stance,
          isSprinting: st.isSprinting,
          tag: document.querySelector('#hud-stance-tag')?.textContent?.trim() ?? '',
        };
      });
      expect(crouchState.stance).toBe('crouched');
      const crouchBuf = await page.screenshot({ type: 'png' });

      await page.evaluate(() => {
        window.__SUPERSTRIKE__!.setStance('standing');
      });

      // Bottom-left HUD crop bounds covering #hud-avatar-slot + score bars + HP bar
      const hudCrop = { left: 0, top: 460, width: 380, height: 260 };
      const slotDesc = avatarDomAudit.slotRect
        ? `${avatarDomAudit.slotRect.x},${avatarDomAudit.slotRect.y} ${avatarDomAudit.slotRect.w}x${avatarDomAudit.slotRect.h}`
        : 'N/A';

      const outPath = resolve(GRID_SHOTS_DIR, 'grid_18_hud_avatar_standing_sprint_crouch.png');
      const composed = await gridMod.composeFullWithZoomCropsPng(
        {
          buffer: standBuf,
          opts: {
            label: '18 3D OPERATOR AVATAR HUD (FULL + STANCE CROPS)',
            telemetry: `SLOT: ${slotDesc} | SVG: ${avatarDomAudit.svgCount} | STAND / SPRINT / CROUCH`,
            highlightRect: {
              x: hudCrop.left,
              y: hudCrop.top,
              width: hudCrop.width,
              height: hudCrop.height,
              label: 'BOTTOM-LEFT 3D AVATAR CROP',
            },
          },
        },
        [
          {
            buffer: standBuf,
            cropRect: hudCrop,
            label: 'A) STANDING',
            telemetry: `TAG: ${standState.tag} | STANCE: ${standState.stance.toUpperCase()}`,
          },
          {
            buffer: sprintBuf,
            cropRect: hudCrop,
            label: 'B) SPRINTING',
            telemetry: `TAG: ${sprintState.tag} | SPD: ${sprintState.speedHoriz} m/s`,
          },
          {
            buffer: crouchBuf,
            cropRect: hudCrop,
            label: 'C) CROUCHED',
            telemetry: `TAG: ${crouchState.tag} | STANCE: ${crouchState.stance.toUpperCase()}`,
          },
        ],
        outPath,
      );
      manifest.push({
        file: 'grid_18_hud_avatar_standing_sprint_crouch.png',
        label: '18 3D OPERATOR AVATAR HUD (STANDING / SPRINT / CROUCH)',
        width: composed.width,
        height: composed.height,
        telemetry: `SLOT: ${slotDesc} | SVG: ${avatarDomAudit.svgCount}`,
      });
    }

    // =========================================================================
    // 5. SHEARED VOXEL CONCRETE PILLAR + EXPOSED REBAR CHECK (grid_19)
    // =========================================================================
    {
      const concreteResult = await page.evaluate(async () => {
        const api = window.__SUPERSTRIKE__!;
        // Clean bot-free KILLBOX sandbox so all 24 rounds strike baffle_north_mid cleanly
        api.startMatch('sandbox', { localTeam: 'attacker' });
        api.setSuppressEngageHint(true);
        api.setStance('standing');
        api.setLean(0);
        api.setLoadout({
          weaponId: 'm4_cqb',
          optic: 'holo',
          barrel: 'compensator',
          grip: 'vertical_grip',
          camo: 'matte_black',
          reticleColor: 'red',
        });

        // Stand in sunlit North Corridor facing the SE vertical corner edge of baffle_north_mid
        // baffle_north_mid spans x in [-1.8, 1.8], y in [0, 3.1], z in [-15.6, -14.6]
        api.teleportFoot(2.85, 0.05, -12.60, 0.55, -0.05);
        api.setAds(true);
        await api.advanceSimSeconds(0.45);

        const startShots = api.getWeaponState().shotsFiredTotal;
        let fired = 0;
        // 4 vertical corner edge clusters x 6 rounds = 24 rounds cleanly shearing the concrete corner & exposing rebar
        const edgeTargets: Array<[number, number, number]> = [
          [1.72, 1.62, -14.66],
          [1.72, 1.40, -14.66],
          [1.72, 1.18, -14.66],
          [1.72, 0.96, -14.66],
        ];

        for (let b = 0; b < edgeTargets.length && fired < 24; b++) {
          const [tx, ty, tz] = edgeTargets[b];
          const targetShots = Math.min(24, (b + 1) * 6);
          let guard = 0;
          api.setTrigger(true);
          while (fired < targetShots && guard < 40) {
            api.aimAtWorldPoint(tx, ty, tz);
            await api.advanceSimSeconds(0.085);
            fired = api.getWeaponState().shotsFiredTotal - startShots;
            guard += 1;
          }
          api.setTrigger(false);
          await api.advanceSimSeconds(0.08);
        }

        // Release ADS, let flying concrete chunks settle on the deck, and move closer for a crisp gridded close-up
        api.setAds(false);
        await api.advanceSimSeconds(0.40);
        api.teleportFoot(2.55, 0.05, -13.15, 0.55, -0.08);
        api.aimAtWorldPoint(1.62, 1.28, -14.68);
        await api.advanceSimSeconds(0.15);
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

        const destruction = api.getDestructionState();
        const pillar = destruction.concreteVolumes.find((cv) => cv.id === 'baffle_north_mid') ?? null;
        return { fired, pillar };
      });

      expect(concreteResult.fired, 'Must fire at least 24 rounds into baffle_north_mid edge').toBeGreaterThanOrEqual(24);
      expect(concreteResult.pillar, 'baffle_north_mid concrete volume must exist in KILLBOX').not.toBeNull();
      const pillar = concreteResult.pillar!;
      expect(pillar.brokenVoxels, 'Sustained gunfire must shear off concrete voxels').toBeGreaterThan(0);
      expect(
        pillar.intactRatio,
        'Unshot bulk of concrete pillar must remain structurally intact (> 0.45)',
      ).toBeGreaterThan(0.45);
      expect(pillar.rebarVisible, 'Exposed internal steel rebar cage must become visible').toBe(true);

      await saveSingleGridded(
        'grid_19_concrete_pillar_sheared.png',
        '19 SHEARED CONCRETE PILLAR + EXPOSED REBAR',
        `TARGET: ${pillar.id} | ROUNDS: ${concreteResult.fired} | BROKEN VOXELS: ${pillar.brokenVoxels} | INTACT: ${Math.round(pillar.intactRatio * 100)}% | REBAR: ${pillar.rebarVisible ? 'VISIBLE' : 'HIDDEN'}`,
      );
    }

    // Final safety & zero-error assertions
    const finalTelem = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    writeFileSync(
      resolve(GRID_SHOTS_DIR, 'alignment-grids-manifest.json'),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          outputDir: GRID_SHOTS_DIR,
          shotCount: manifest.length,
          shots: manifest,
          finalTelemetry: finalTelem,
          consoleErrors,
          pageErrors,
        },
        null,
        2,
      ),
    );

    expect(manifest.length, 'Must generate all 19 visual alignment grid PNGs').toBe(19);
    expect(finalTelem.nanTransformCount, 'Zero NaN transforms across entire alignment suite').toBe(0);
    expect(consoleErrors, 'Zero console errors during alignment grid capture').toEqual([]);
    expect(pageErrors, 'Zero uncaught page errors during alignment grid capture').toEqual([]);
  });
});
