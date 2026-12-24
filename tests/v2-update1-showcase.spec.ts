import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SHOTS_DIR =
  process.env.V2_SHOTS_DIR ??
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/dffb1721-bd46-45d0-b5f2-5a3cace01e3e/scratch/v2-audit-shots';

mkdirSync(SHOTS_DIR, { recursive: true });

test('V2.1 Update 1 Polish Showcase — Smooth CNC Karambit/AWM, Sniper Scroll Zoom, Full 1.15s Articulated Havok Ragdoll', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?backend=webgl2', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__SUPERSTRIKE__?.ready), null, { timeout: 45_000 });
  await page.waitForTimeout(400);

  // 1. Gunsmith AWM .338 Lapua (zero callout overlap, no stray hover preview)
  await page.locator('[data-tab="gunsmith"]').click();
  await page.waitForTimeout(400);
  await page.locator('[data-gs-slot="weapon"]').click();
  await page.waitForTimeout(160);
  await page.locator('[data-val="awm_338"]').click();
  await page.mouse.move(640, 180);
  await page.waitForTimeout(300);
  await page.screenshot({ path: resolve(SHOTS_DIR, '14_gunsmith_sniper_awm.png') });

  // 2. Gunsmith Smooth CNC Karambit
  await page.locator('[data-gs-slot="knife"]').click();
  await page.waitForTimeout(160);
  await page.locator('[data-val="knife_karambit"]').click();
  await page.mouse.move(640, 180);
  await page.waitForTimeout(300);
  await page.screenshot({ path: resolve(SHOTS_DIR, '15_gunsmith_knife_karambit.png') });

  // 3. Start TDM -> 1P Smooth CNC Karambit
  await page.evaluate(async () => {
    const api = window.__SUPERSTRIKE__!;
    api.startMatch('tdm', { localTeam: 'attacker' });
    api.setSuppressEngageHint(true);
    api.equipWeaponSlot('melee');
    api.teleportFoot(-3.2, 0.05, 4.6, -0.68, -0.04);
    await api.advanceSimSeconds(0.45);
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
  await page.screenshot({ path: resolve(SHOTS_DIR, '17_firstperson_karambit_knife.png') });

  // 4. Live Articulated Havok Kill Ragdoll (full 1.15s Havok physics collapse on floor!)
  const ragOk = await page.evaluate(async () => {
    const api = window.__SUPERSTRIKE__!;
    api.equipWeaponSlot('primary');
    api.setLoadout({
      weaponId: 'awm_338',
      optic: 'lpvo_1_6x',
      barrel: 'muzzle_brake',
      grip: 'none',
      camo: 'olive_drab',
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
    // Simulate 1.25s of real 60Hz Havok physics so all 11 rigid bodies collapse, bend elbows/knees, and rest on floor!
    await api.advanceSimSeconds(1.25);
    api.teleportFoot(vp[0], vp[1], vp[2], yaw, -0.34);
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    return true;
  });
  expect(ragOk).toBe(true);
  await page.screenshot({ path: resolve(SHOTS_DIR, '18_articulated_ragdoll_kill.png') });
  expect(errors).toEqual([]);
});
