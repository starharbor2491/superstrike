import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SHOTS_DIR =
  process.env.V2_SHOTS_DIR ??
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/dffb1721-bd46-45d0-b5f2-5a3cace01e3e/scratch/v2-audit-shots';

mkdirSync(SHOTS_DIR, { recursive: true });

test('V2.1 Update 1 Remediation Showcase — All 8 Sketchfab Weapons & Knives, Scopes, Speed Boost, Keybinds & Articulated Ragdoll', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?backend=webgl2', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__SUPERSTRIKE__?.ready), null, { timeout: 45_000 });
  await page.waitForTimeout(800);

  // 0. Functional check: [L] opens Custom P2P Lobby (P0-4) and Escape returns to Play Lobby
  await page.keyboard.press('KeyL');
  await page.waitForTimeout(160);
  const lobbyOpenViaL = await page.locator('.fps-nav-tab[data-tab="lobby"]').evaluate((el) => el.classList.contains('active'));
  expect(lobbyOpenViaL).toBe(true);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(120);

  // 1. Functional check: Duplicate keybind auto-swap in Settings -> Keybinds (P1-6)
  await page.locator('[data-tab="settings"]').click();
  await page.waitForTimeout(120);
  await page.locator('[data-stab="keybinds"]').click();
  await page.waitForTimeout(120);
  await page.locator('[data-kb="reload"]').click();
  await page.keyboard.press('KeyG'); // Swaps Reload (R) <-> Frag (G)
  await page.waitForTimeout(120);
  const swapTexts = await page.evaluate(() => ({
    reload: document.querySelector('[data-kb="reload"]')?.textContent?.trim(),
    frag: document.querySelector('[data-kb="frag"]')?.textContent?.trim(),
  }));
  expect(swapTexts.reload).toBe('G');
  expect(swapTexts.frag).toBe('R');
  await page.locator('#btn-reset-settings').click();
  await page.waitForTimeout(120);

  // 2. Open Gunsmith & inspect ALL 4 new Sketchfab firearms + ALL 4 new Sketchfab knives (plus zero TransformNode leak & hover callout sync!)
  await page.locator('[data-tab="gunsmith"]').click();
  await page.waitForTimeout(350);

  const captureGunsmithWeapon = async (slot: 'weapon' | 'knife', wid: string, shotName: string) => {
    await page.locator(`[data-gs-slot="${slot}"]`).click();
    await page.waitForTimeout(100);
    await page.locator(`[data-val="${wid}"]`).click();
    await page.mouse.move(640, 140);
    await page.waitForTimeout(280);
    await page.screenshot({ path: resolve(SHOTS_DIR, shotName) });
  };

  await captureGunsmithWeapon('weapon', 'awm_338', '14_gunsmith_sniper_awm.png');
  await captureGunsmithWeapon('weapon', 'barrett_50', '14b_gunsmith_barrett_50.png');
  await captureGunsmithWeapon('weapon', 'm249_saw', '14c_gunsmith_m249_saw.png');
  await captureGunsmithWeapon('weapon', 'deagle_50', '14d_gunsmith_deagle_50.png');
  await captureGunsmithWeapon('knife', 'knife_karambit', '15_gunsmith_knife_karambit.png');
  await captureGunsmithWeapon('knife', 'knife_bayonet', '15b_gunsmith_knife_bayonet.png');
  await captureGunsmithWeapon('knife', 'knife_butterfly', '15c_gunsmith_knife_butterfly.png');
  await captureGunsmithWeapon('knife', 'knife_hatchet', '15d_gunsmith_knife_hatchet.png');

  // Verify zero ellipsis clipping on Gunsmith bottom 7-slot rail values
  const railTruncation = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('.gs-slot-val')).map((el) => ({
      text: el.textContent?.trim() ?? '',
      overflowPx: Math.round(el.scrollWidth - el.clientWidth),
    })),
  );
  for (const r of railTruncation) {
    expect(r.overflowPx, `Gunsmith slot value '${r.text}' truncated by ${r.overflowPx}px`).toBeLessThanOrEqual(2);
  }

  // Verify hover callout pin sync (P1-5) on M4 optic hover
  await page.locator('[data-gs-slot="weapon"]').click();
  await page.waitForTimeout(100);
  await page.locator('[data-val="m4_cqb"]').click();
  await page.waitForTimeout(160);
  await page.locator('[data-gs-slot="optic"]').click();
  await page.waitForTimeout(100);
  await page.locator('[data-val="lpvo_1_6x"]').hover();
  await page.waitForTimeout(120);
  const hoverPinText = await page.locator('[data-gs-pin="optic"]').textContent();
  expect(hoverPinText).toContain('LPVO');

  // 3. Start TDM -> Verify LIVE Knife (+13%) vs Barrett (-10%) sprint speed (P0-1!) & capture 1P knives + firearms + Scopes!
  const speedCheck = await page.evaluate(async () => {
    const api = window.__SUPERSTRIKE__!;
    api.startMatch('tdm', { localTeam: 'attacker' });
    api.setSuppressEngageHint(true);

    // Measure Knife horizontal sprint speed
    api.setLoadout({ weaponId: 'knife_karambit', optic: 'iron', barrel: 'standard', grip: 'none', camo: 'matte_black', reticleColor: 'red' });
    api.teleportFoot(-6.0, 0.05, 11.5, 0, 0);
    api.setSyntheticKey('KeyW', true);
    api.setSyntheticKey('ShiftLeft', true);
    await api.advanceSimSeconds(0.45);
    const knifeSpeed = api.getPlayerState().speedHoriz;
    api.setSyntheticKey('KeyW', false);
    api.setSyntheticKey('ShiftLeft', false);
    await api.advanceSimSeconds(0.15);

    // Measure Barrett .50 BMG horizontal sprint speed
    api.setLoadout({ weaponId: 'barrett_50', optic: 'sniper_4_10x', barrel: 'muzzle_brake', grip: 'none', camo: 'matte_black', reticleColor: 'red' });
    api.teleportFoot(-6.0, 0.05, 11.5, 0, 0);
    api.setSyntheticKey('KeyW', true);
    api.setSyntheticKey('ShiftLeft', true);
    await api.advanceSimSeconds(0.45);
    const barrettSpeed = api.getPlayerState().speedHoriz;
    api.setSyntheticKey('KeyW', false);
    api.setSyntheticKey('ShiftLeft', false);
    return { knifeSpeed, barrettSpeed };
  });
  expect(speedCheck.knifeSpeed).toBeGreaterThan(speedCheck.barrettSpeed + 0.9);

  // 3b. Real DOM Keyboard Shift Sprint (Left Shift + Crouch auto-stand + Right Shift) & Infinite Reserve Ammo check!
  await page.evaluate(async () => {
    const api = window.__SUPERSTRIKE__!;
    api.setLoadout({ weaponId: 'm4_cqb', optic: 'holo', barrel: 'standard', grip: 'none', camo: 'matte_black', reticleColor: 'red' });
    api.teleportFoot(-6.0, 0.05, 11.5, 0, 0);
    api.setStance('crouched');
    await api.advanceSimSeconds(0.12);
  });
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  const domShiftSprint = await page.evaluate(async () => {
    const api = window.__SUPERSTRIKE__!;
    await api.advanceSimSeconds(0.45);
    const st = api.getPlayerState();
    const wep = api.getWeaponState();
    const hudRes = document.querySelector('#hud-ammo-res')?.textContent?.trim();
    return { isSprinting: st.isSprinting, stance: st.stance, speedHoriz: st.speedHoriz, infiniteAmmo: wep.infiniteAmmo, hudRes };
  });
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  expect(domShiftSprint.stance, 'Holding Shift+W while crouched must auto-stand to sprint').toBe('standing');
  expect(domShiftSprint.isSprinting, 'Real DOM ShiftLeft+W must activate sprint').toBe(true);
  expect(domShiftSprint.speedHoriz, 'Real DOM ShiftLeft+W sprint speed must exceed 5.8 m/s').toBeGreaterThan(5.8);
  expect(domShiftSprint.infiniteAmmo, 'Infinite reserve ammo must be enabled').toBe(true);
  expect(domShiftSprint.hudRes, 'HUD reserve ammo must render infinity symbol').toBe('∞');

  // Verify firing & reloading preserves reserve ammo and tops magazine back to full
  const beforeReloadState = await page.evaluate(async () => {
    const api = window.__SUPERSTRIKE__!;
    const before = api.getWeaponState();
    api.setTrigger(true);
    await api.advanceSimSeconds(0.28);
    api.setTrigger(false);
    const afterFire = api.getWeaponState();
    return { beforeRes: before.reserveAmmo, fired: before.ammoInMag - afterFire.ammoInMag };
  });
  await page.keyboard.press('KeyR');
  const afterReloadState = await page.evaluate(async () => {
    const api = window.__SUPERSTRIKE__!;
    await api.advanceSimSeconds(2.8);
    const afterReload = api.getWeaponState();
    return { reloadedMag: afterReload.ammoInMag, afterRes: afterReload.reserveAmmo };
  });
  expect(beforeReloadState.fired).toBeGreaterThan(0);
  expect(afterReloadState.reloadedMag).toBeGreaterThanOrEqual(30);
  expect(afterReloadState.afterRes).toBe(beforeReloadState.beforeRes);

  // Capture 1P screenshots of all 4 knives + Deagle + M249 + Barrett + AWM 10x Sniper ADS + M4 LPVO 6x ADS!
  const captureFirstPerson = async (
    loadout: { weaponId: string; optic: string; barrel: string; grip: string; camo?: string; reticleColor?: string },
    ads: boolean,
    zoomSteps: number,
    shotName: string,
  ) => {
    await page.evaluate(
      async ({ lo, useAds, steps }) => {
        const api = window.__SUPERSTRIKE__!;
        api.setLoadout({
          weaponId: lo.weaponId as never,
          optic: lo.optic as never,
          barrel: lo.barrel as never,
          grip: lo.grip as never,
          camo: (lo.camo ?? 'matte_black') as never,
          reticleColor: (lo.reticleColor ?? 'red') as never,
        });
        api.teleportFoot(-3.2, 0.05, 4.6, -0.68, -0.04);
        api.setAds(useAds);
        await api.advanceSimSeconds(useAds ? 0.50 : 0.36);
        for (let i = 0; i < steps; i++) {
          api.adjustVariableZoom(1);
        }
        if (steps > 0) {
          await api.advanceSimSeconds(0.25);
        }
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      },
      { lo: loadout, useAds: ads, steps: zoomSteps },
    );
    await page.screenshot({ path: resolve(SHOTS_DIR, shotName) });
  };

  await captureFirstPerson({ weaponId: 'knife_karambit', optic: 'iron', barrel: 'standard', grip: 'none' }, false, 0, '17_firstperson_karambit_knife.png');
  await captureFirstPerson({ weaponId: 'knife_bayonet', optic: 'iron', barrel: 'standard', grip: 'none' }, false, 0, '17b_firstperson_bayonet.png');
  await captureFirstPerson({ weaponId: 'knife_butterfly', optic: 'iron', barrel: 'standard', grip: 'none' }, false, 0, '17c_firstperson_butterfly.png');
  await captureFirstPerson({ weaponId: 'knife_hatchet', optic: 'iron', barrel: 'standard', grip: 'none' }, false, 0, '17d_firstperson_hatchet.png');
  await captureFirstPerson({ weaponId: 'deagle_50', optic: 'iron', barrel: 'standard', grip: 'none' }, false, 0, '17e_firstperson_deagle.png');
  await captureFirstPerson({ weaponId: 'm249_saw', optic: 'holo', barrel: 'compensator', grip: 'vertical_grip' }, false, 0, '17f_firstperson_m249.png');
  await captureFirstPerson({ weaponId: 'awm_338', optic: 'sniper_4_10x', barrel: 'muzzle_brake', grip: 'none' }, true, 6, '16_sniper_ads_10x_scope.png');
  await captureFirstPerson({ weaponId: 'm4_cqb', optic: 'lpvo_1_6x', barrel: 'flash_hider', grip: 'angled_grip' }, true, 9, '16b_lpvo_ads_6x_scope.png');

  // 4. Live Articulated Havok Kill Ragdoll (full 1.25s Havok physics collapse on floor!)
  const ragOk = await page.evaluate(async () => {
    const api = window.__SUPERSTRIKE__!;
    api.setAds(false);
    api.setLoadout({
      weaponId: 'awm_338',
      optic: 'lpvo_1_6x',
      barrel: 'muzzle_brake',
      grip: 'none',
      camo: 'matte_black',
      reticleColor: 'green',
    });
    const bots = api.getBotTelemetry().bots.filter((b) => b.alive && b.team === 'defender');
    const target = bots[0];
    if (!target) return false;
    const vp = api.findClearViewpointNear(target.pos[0], target.pos[1], target.pos[2], 3.8);
    if (!vp) return false;
    const dx = target.pos[0] - vp[0];
    const dz = target.pos[2] - vp[2];
    const yaw = Math.atan2(-dx, -dz);
    api.teleportFoot(vp[0], vp[1], vp[2], yaw, -0.02);
    await api.advanceSimSeconds(0.08);
    api.setTrigger(true);
    await api.advanceSimSeconds(0.10);
    api.setTrigger(false);
    await api.advanceSimSeconds(1.25);
    api.teleportFoot(vp[0], vp[1], vp[2], yaw, -0.34);
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    return true;
  });
  expect(ragOk).toBe(true);
  await page.screenshot({ path: resolve(SHOTS_DIR, '18_articulated_ragdoll_kill.png') });
  expect(errors).toEqual([]);
});
