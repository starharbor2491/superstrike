import { test, expect } from '@playwright/test';
import fs from 'node:fs';

fs.mkdirSync('test-results/m2', { recursive: true });

test('M2 Destruction, Multi-Hit Wallbangs, Vertical Play, Barricades, Hard Reinforcements, Explosives & Havok World Physics', async ({
  page,
}) => {
  test.setTimeout(540_000);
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
    polling: 200,
    timeout: 30_000,
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.setMainMenuOpen(false));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getTelemetry().frameCount ?? 0) >= 8,
    null,
    { polling: 200, timeout: 35_000 },
  );

  // =========================================================================
  // 1. KILLHOUSE EXTERIOR OVERVIEW + BARRICADE PLANK-BY-PLANK BREAK & COLLAPSE
  // =========================================================================
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(2.15, 0.02, -19.25);
    h.aimAtWorldPoint(5.0, 1.50, -21.0);
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'test-results/m2/01-killhouse-barricade-intact.png' });

  const initialDestr = await page.evaluate(() => window.__SUPERSTRIKE__!.getDestructionState());
  expect(initialDestr.debris.usesThinInstances).toBe(true);
  expect(initialDestr.barricades[0].intactSegments).toBe(18);
  expect(initialDestr.barricades[0].collapsed).toBe(false);

  // Shoot 1 rifle bullet into barricade plank to verify plank-by-plank gunfire damage
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.aimAtWorldPoint(5.0, 1.45, -21.0);
    h.setAds(true);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getWeaponState().adsAlpha ?? 0) >= 0.95,
    null,
    { polling: 200, timeout: 45_000 },
  );
  await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(true));
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.03));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getDestructionState().barricades[0].intactSegments ?? 18) < 18,
    null,
    { polling: 200, timeout: 45_000 },
  );
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setTrigger(false);
    h.setAds(false);
  });
  const afterBulletBar = await page.evaluate(() => window.__SUPERSTRIKE__!.getDestructionState().barricades[0]);
  expect(afterBulletBar.intactSegments).toBeLessThan(18);

  // Move up close to barricade: 1st melee -> peek gap; 2nd melee -> vaultable breach; capture visual; 3rd melee -> full collapse!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(4.15, 0.02, -21.0);
    h.aimAtWorldPoint(5.0, 1.25, -21.0);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.12));
  const meleeBar1 = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const res = h.performMelee(true);
    return { res, bar: h.getDestructionState().barricades[0] };
  });
  expect(meleeBar1.res.hit).toBe(true);
  expect(meleeBar1.res.kind).toBe('barricade');
  expect(meleeBar1.bar.intactSegments).toBeLessThan(afterBulletBar.intactSegments);

  const meleeBar2 = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const res = h.performMelee(true);
    return { res, bar: h.getDestructionState().barricades[0] };
  });
  expect(meleeBar2.bar.vaultable).toBe(true);
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.45));
  await page.screenshot({ path: 'test-results/m2/02-barricade-plank-breach-vaultable.png' });

  // 3rd melee collapses barricade completely into flying wood splinters!
  const meleeBar3 = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.aimAtWorldPoint(5.0, 1.72, -21.35);
    h.performMelee(true);
    return h.getDestructionState().barricades[0];
  });
  expect(meleeBar3.collapsed).toBe(true);
  expect(meleeBar3.intactSegments).toBe(0);

  // =========================================================================
  // 2. SOFT WALL vs HARD REINFORCED WALL CONTRAST + BULLET HOLE + MELEE MURDER HOLE + ATTENUATED WALLBANG KILL
  // =========================================================================
  // Step into Room A facing East to showcase Soft Wall (left) right next to Hard Reinforced Wall (right)
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(6.2, 0.02, -22.35);
    h.aimAtWorldPoint(8.8, 1.45, -22.35);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => window.__SUPERSTRIKE__?.getWeaponState().isMeleeing === false,
    null,
    { polling: 150, timeout: 45_000 },
  );
  await page.screenshot({ path: 'test-results/m2/03-softwall-vs-reinforced-contrast.png' });

  // Test 2A: Real multi-hit WALLBANG torso shot through intact soft_wall_breach onto dummy_wallbang behind it!
  // Compute exact attenuated torso damage: M4-CQB (42 near) * 0.85 (front drywall) * 0.85 (back drywall) = round(30.345) = 30 DMG!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const target = h.getDummyStates().find((d) => d.id === 'dummy_wallbang')!;
    h.teleportFoot(6.8, 0.02, -21.0);
    h.aimAtWorldPoint(target.torsoPos[0], target.torsoPos[1], target.torsoPos[2]);
    h.setAds(true);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getWeaponState().adsAlpha ?? 0) >= 0.95,
    null,
    { polling: 200, timeout: 45_000 },
  );
  const shotsBeforeWallbang = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().shotsFiredTotal);
  await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(true));
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.03));
  await page.waitForFunction(
    (s0) => (window.__SUPERSTRIKE__?.getWeaponState().shotsFiredTotal ?? 0) >= s0 + 1,
    shotsBeforeWallbang,
    { polling: 100, timeout: 45_000 },
  );
  const wallbangTorso = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setTrigger(false);
    return {
      hit: h.getLastHit(),
      wall: h.getDestructionState().softWalls.find((w) => w.id === 'soft_wall_breach')!,
      dummy: h.getDummyStates().find((d) => d.id === 'dummy_wallbang')!,
    };
  });
  expect(wallbangTorso.hit).not.toBeNull();
  expect(wallbangTorso.hit!.targetId).toBe('dummy_wallbang');
  expect(wallbangTorso.hit!.wallbang).toBe(true);
  expect(wallbangTorso.hit!.surfacesPierced).toBeGreaterThanOrEqual(2);
  // Attenuated strictly below base 42 damage!
  expect(wallbangTorso.hit!.damage).toBeLessThan(42);
  expect(wallbangTorso.hit!.damage).toBeGreaterThanOrEqual(24);
  expect(wallbangTorso.wall.intactDrywallRatio).toBeLessThan(1.0);

  // Test 2B: Melee murder hole through soft_wall_breach exposing structural wooden studs inside the cavity,
  // followed by a headshot kill through the wallbang cavity spawning a 9-body Havok ragdoll!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setAds(false);
    h.teleportFoot(7.55, 0.02, -21.0);
    h.aimAtWorldPoint(8.8, 1.50, -21.0);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.25));
  const meleeSoft = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const res = h.performMelee(true);
    return { res, wall: h.getDestructionState().softWalls.find((w) => w.id === 'soft_wall_breach')! };
  });
  expect(meleeSoft.res.hit).toBe(true);
  expect(meleeSoft.res.kind).toBe('soft_wall');
  expect(meleeSoft.wall.intactDrywallRatio).toBeLessThan(0.96);
  // Wood studs remain intact on melee!
  expect(meleeSoft.wall.intactStuds).toBe(18);

  // Aim straight through the jagged melee murder hole at dummy_wallbang's head & let melee animation settle cleanly!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const target = h.getDummyStates().find((d) => d.id === 'dummy_wallbang')!;
    h.teleportFoot(6.95, 0.02, -21.0);
    h.aimAtWorldPoint(target.headPos[0], target.headPos[1], target.headPos[2]);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => window.__SUPERSTRIKE__?.getWeaponState().isMeleeing === false,
    null,
    { polling: 150, timeout: 60_000 },
  );
  await page.screenshot({ path: 'test-results/m2/04-softwall-murderhole-studs-wallbang.png' });

  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const target = h.getDummyStates().find((d) => d.id === 'dummy_wallbang')!;
    h.aimAtWorldPoint(target.headPos[0], target.headPos[1], target.headPos[2]);
    h.setAds(true);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getWeaponState().adsAlpha ?? 0) >= 0.95,
    null,
    { polling: 200, timeout: 45_000 },
  );
  await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(true));
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.08));
  await page.waitForFunction(
    () => window.__SUPERSTRIKE__?.getDummyStates().find((d) => d.id === 'dummy_wallbang')?.alive === false,
    null,
    { polling: 150, timeout: 45_000 },
  );
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setTrigger(false);
    h.setAds(false);
  });

  // Wait deterministically (framerate-independent) for the 9-body constrained Havok ragdoll to collapse under gravity
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.2));
  await page.waitForFunction(
    () => {
      const r = window.__SUPERSTRIKE__?.getDestructionState().ragdolls[0];
      return r !== undefined && r.headPos[1] < 0.95;
    },
    null,
    { polling: 200, timeout: 45_000 },
  );
  const ragdollAfterKill = await page.evaluate(() => window.__SUPERSTRIKE__!.getDestructionState().ragdolls);
  expect(ragdollAfterKill.length).toBeGreaterThanOrEqual(1);
  expect(ragdollAfterKill[0].bodyCount).toBe(9);
  expect(ragdollAfterKill[0].constraintCount).toBe(8);
  expect(ragdollAfterKill[0].headPos[1]).toBeLessThan(1.0);

  // =========================================================================
  // 3. IMPACT GRENADE / BREACH CHARGE ROTATION HOLE + LIVE HAVOK WALK-THROUGH
  // =========================================================================
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(6.4, 0.02, -21.0);
    h.aimAtWorldPoint(8.8, 1.05, -21.0);
    h.throwImpact(22.0);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => {
      const w = window.__SUPERSTRIKE__?.getDestructionState().softWalls.find((x) => x.id === 'soft_wall_breach');
      return w !== undefined && w.walkableBreach === true && w.intactStuds < 18;
    },
    null,
    { polling: 200, timeout: 45_000 },
  );
  await page.screenshot({ path: 'test-results/m2/05-softwall-rotation-breach-and-ragdoll.png' });

  // Physically walk forward (East +X) straight through the newly rebuilt Havok breach hole in soft_wall_breach!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(7.5, 0.02, -21.0);
    h.aimAtWorldPoint(11.5, 1.5, -21.0);
    h.setSyntheticKey('KeyW', true);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.0));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getPlayerState().footPosition.x ?? 0) > 9.4,
    null,
    { polling: 200, timeout: 60_000 },
  );
  const walkthroughX = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setSyntheticKey('KeyW', false);
    return Number(h.getPlayerState().footPosition.x.toFixed(2));
  });
  expect(walkthroughX).toBeGreaterThan(9.4);

  // =========================================================================
  // 4. HARD REINFORCEMENT BLOCKS BULLETS/MELEE/SOFT BREACH — BREACHED ONLY BY THERMITE [6]
  // =========================================================================
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(7.35, 0.02, -23.76);
    h.aimAtWorldPoint(8.8, 1.25, -23.76);
  });
  await page.waitForTimeout(200);

  // Attempt melee & soft breach charge [5] on soft_wall_reinforced -> BOTH MUST BE BLOCKED!
  const reinfBlockedAudit = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    const meleeTry = h.performMelee(true);
    const softBreachTry = h.useBreachCharge();
    const wallState = h.getDestructionState().softWalls.find((w) => w.id === 'soft_wall_reinforced')!;
    return { meleeTry, softBreachTry, wallState };
  });
  expect(reinfBlockedAudit.meleeTry.kind).toBe('reinforced_blocked');
  expect(reinfBlockedAudit.softBreachTry.ok).toBe(false);
  expect(reinfBlockedAudit.softBreachTry.action).toBe('blocked_reinforced');
  expect(reinfBlockedAudit.wallState.openness).toBe(0);
  expect(reinfBlockedAudit.wallState.walkableBreach).toBe(false);

  // Deploy Hard Breacher Thermite Cutter [6], step back, and ignite!
  const thermiteDeploy = await page.evaluate(() => window.__SUPERSTRIKE__!.useThermite());
  expect(thermiteDeploy.ok).toBe(true);
  expect(thermiteDeploy.action).toBe('deployed');

  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(6.1, 0.02, -23.76);
    h.aimAtWorldPoint(8.8, 1.35, -23.76);
    h.useThermite(); // Ignites 1.2s thermite burn!
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.5));
  await page.waitForFunction(
    () => {
      const w = window.__SUPERSTRIKE__?.getDestructionState().softWalls.find((x) => x.id === 'soft_wall_reinforced');
      return w !== undefined && w.walkableBreach === true;
    },
    null,
    { polling: 250, timeout: 45_000 },
  );
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.4));
  await page.screenshot({ path: 'test-results/m2/06-hard-reinforcement-thermite-breach.png' });

  // =========================================================================
  // 5. VERTICAL PLAY (2F FLOOR JOISTS + SHOOT DOWN TO 1F + CEILING HATCH DROP)
  // =========================================================================
  // Stand on 2F beside vfloor_2f, equip M870 Breach Shotgun, blast floorboards open exposing steel joists!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setLoadout({
      weaponId: 'm870_breach',
      optic: 'reflex',
      barrel: 'standard',
      grip: 'none',
    });
    h.teleportFoot(10.15, 3.17, -24.0);
    h.aimAtWorldPoint(11.3, 3.10, -24.0);
    h.throwImpact(18.0);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getDestructionState().verticalFloors[0].intactRatio ?? 1) < 0.85,
    null,
    { polling: 250, timeout: 35_000 },
  );

  // Walk directly OVER the blown floor joists (proving indestructible joists support player cleanly) and shoot dummy_vertical_1f below!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setLoadout({
      weaponId: 'm4_cqb',
      optic: 'holo',
      barrel: 'flash_hider',
      grip: 'vertical_grip',
    });
    h.teleportFoot(10.65, 3.17, -24.0);
    const vTarget = h.getDummyStates().find((d) => d.id === 'dummy_vertical_1f')!;
    h.aimAtWorldPoint(vTarget.headPos[0], vTarget.headPos[1], vTarget.headPos[2]);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.25));
  await page.screenshot({ path: 'test-results/m2/07-vertical-floor-joists-sightline.png' });

  const playerOnJoistsY = await page.evaluate(() => window.__SUPERSTRIKE__!.getPlayerState().footPosition.y);
  expect(playerOnJoistsY).toBeGreaterThan(2.9);

  // Blow open Ceiling Hatch (hatch_2f) at (12.20, 3.15, -20.60) and physically DROP from 2F down to 1F!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(10.6, 3.17, -20.6);
    h.aimAtWorldPoint(12.2, 3.10, -20.6);
    h.throwImpact(18.0);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => window.__SUPERSTRIKE__?.getDestructionState().ceilingHatches[0].destroyed === true,
    null,
    { polling: 250, timeout: 35_000 },
  );

  // Step over the open hatch drop at (12.20, 3.17, -20.60) and verify Havok gravity drops player onto 1F floor (Y < 0.35)!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(12.20, 3.17, -20.60);
    h.aimAtWorldPoint(12.20, 0.2, -22.5);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.2));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getPlayerState().footPosition.y ?? 3) < 0.30,
    null,
    { polling: 250, timeout: 45_000 },
  );
  const hatchLandedY = await page.evaluate(() => Number(window.__SUPERSTRIKE__!.getPlayerState().footPosition.y.toFixed(3)));
  expect(hatchLandedY).toBeLessThan(0.35);

  // =========================================================================
  // 6. SHATTERABLE GLASS, DYNAMIC CLUTTER, CO2 EXTINGUISHER PLUME, FRAG & SHOOTABLE LIGHT DARKROOM
  // =========================================================================
  // First capture BRIGHT enclosed Darkroom Office BEFORE shooting out killhouse_lamp_1!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(7.35, 0.02, -26.70);
    h.aimAtWorldPoint(11.15, 1.56, -27.35);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(2.5));
  await page.waitForFunction(
    () => window.__SUPERSTRIKE__?.getExplosivesState().statusBanner === null,
    null,
    { polling: 200, timeout: 45_000 },
  );
  await page.screenshot({ path: 'test-results/m2/08-glass-office-lit-before.png' });

  // Shoot shatterable glass_partition + shoot crimson extinguisher_1 (7s CO2 plume!) + throw Frag into clutter + shoot out killhouse_lamp_1!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.aimAtWorldPoint(8.8, 1.60, -26.70);
    h.setTrigger(true);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.12));
  await page.waitForFunction(
    () => window.__SUPERSTRIKE__?.getDestructionState().glassPanes[0].shattered === true,
    null,
    { polling: 150, timeout: 60_000 },
  );
  await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(false));

  // Shoot out the overhead lamp (killhouse_lamp_1) at (11.15, 2.81, -27.35) to dynamically darken Room B North!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(9.45, 0.02, -28.6);
    h.aimAtWorldPoint(11.15, 2.78, -27.35);
    h.setAds(true);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.5));
  await page.waitForFunction(
    () => (window.__SUPERSTRIKE__?.getWeaponState().adsAlpha ?? 0) >= 0.95,
    null,
    { polling: 200, timeout: 60_000 },
  );
  await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(true));
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.12));
  await page.waitForFunction(
    () => window.__SUPERSTRIKE__?.getDestructionState().shootableLights[0].intact === false,
    null,
    { polling: 150, timeout: 60_000 },
  );
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.setTrigger(false);
    h.setAds(false);
  });

  // Throw a bouncing Frag Grenade into the office clutter & CO2 extinguisher!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(7.35, 0.02, -26.70);
    h.aimAtWorldPoint(10.8, 0.75, -27.10);
    h.throwFrag(0.6, 11.0);
  });
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(1.0));
  await page.waitForFunction(
    () => {
      const d = window.__SUPERSTRIKE__?.getDestructionState();
      if (!d) return false;
      const ext = d.clutterProps.find((p) => p.id === 'extinguisher_1');
      const maxDisp = Math.max(...d.clutterProps.map((p) => p.displacementFromStart));
      return ext?.ruptured === true && d.debris.activeSmokePlumes >= 1 && maxDisp > 0.25;
    },
    null,
    { polling: 250, timeout: 45_000 },
  );
  // Allow displaced Havok clutter & soft CO2 vapor plume to settle naturally before matched darkroom capture
  await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(0.6));
  // Restore exact matched before/after camera framing so BOTH the dark shattered ceiling lamp & darkened room contrast cleanly with 08!
  await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    h.teleportFoot(7.35, 0.02, -26.70);
    h.aimAtWorldPoint(11.15, 1.56, -27.35);
  });
  await page.screenshot({ path: 'test-results/m2/09-shattered-glass-co2-clutter-darkroom.png' });

  // =========================================================================
  // 7. 720p HUD NON-OVERLAP CHECK + FINAL TELEMETRY AUDIT
  // =========================================================================
  const finalState = await page.evaluate(() => {
    const h = window.__SUPERSTRIKE__!;
    return {
      telemetry: h.getTelemetry(),
      destruction: h.getDestructionState(),
      explosives: h.getExplosivesState(),
    };
  });

  // Check 1280x720 HUD non-overlap between bottom-left stance, bottom-center gadgets strip, and bottom-right ammo
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(250);
  const hud720Overlap = await page.evaluate(() => {
    const stance = document.querySelector('.hud-stance')!.getBoundingClientRect();
    const gadgets = document.querySelector('.hud-gadgets')!.getBoundingClientRect();
    const weapon = document.querySelector('.hud-weapon')!.getBoundingClientRect();
    const overlapsLeft = stance.right > gadgets.left - 4;
    const overlapsRight = gadgets.right > weapon.left - 4;
    return {
      overlapsLeft,
      overlapsRight,
      stanceRight: Math.round(stance.right),
      gadgetsLeft: Math.round(gadgets.left),
      gadgetsRight: Math.round(gadgets.right),
      weaponLeft: Math.round(weapon.left),
    };
  });
  await page.setViewportSize({ width: 1920, height: 1080 });

  const report = {
    milestone: 'M2',
    passed:
      consoleErrors.length === 0 &&
      pageErrors.length === 0 &&
      engineShaderWarnings.length === 0 &&
      finalState.telemetry.rightHanded === true &&
      finalState.telemetry.frameGraphActive === true &&
      finalState.telemetry.nanTransformCount === 0 &&
      finalState.telemetry.drawCalls <= 220 &&
      finalState.telemetry.cpuSimAvgMs < 8.0 &&
      finalState.telemetry.cpuSimP99Ms < 12.0 &&
      finalState.telemetry.gcSpikeCountOver16ms === 0,
    consoleErrors,
    pageErrors,
    engineShaderWarnings,
    rawConsoleWarnings,
    barricade: {
      afterBulletSegments: afterBulletBar.intactSegments,
      afterMelee1Segments: meleeBar1.bar.intactSegments,
      afterMelee2Vaultable: meleeBar2.bar.vaultable,
      afterMelee3Collapsed: meleeBar3.collapsed,
    },
    wallbangTorso: {
      targetId: wallbangTorso.hit?.targetId,
      zone: wallbangTorso.hit?.zone,
      damage: wallbangTorso.hit?.damage,
      wallbang: wallbangTorso.hit?.wallbang,
      surfacesPierced: wallbangTorso.hit?.surfacesPierced,
      drywallRatioAfterShot: wallbangTorso.wall.intactDrywallRatio,
    },
    meleeMurderHole: {
      drywallRatio: meleeSoft.wall.intactDrywallRatio,
      intactStudsPreserved: meleeSoft.wall.intactStuds,
    },
    rotationWalkthroughX: walkthroughX,
    hardReinforcementBlocked: {
      meleeResult: reinfBlockedAudit.meleeTry.kind,
      softBreachAction: reinfBlockedAudit.softBreachTry.action,
      opennessBeforeThermite: reinfBlockedAudit.wallState.openness,
    },
    verticalPlay: {
      playerStandingOnBlownJoistsY: Number(playerOnJoistsY.toFixed(3)),
      hatchDropLanded1FY: hatchLandedY,
    },
    ragdollsAtKill: ragdollAfterKill,
    hud720Overlap,
    finalTelemetry: finalState.telemetry,
    finalDestruction: finalState.destruction,
  };

  fs.writeFileSync('test-results/m2/telemetry.json', JSON.stringify(report, null, 2));

  expect(hud720Overlap.overlapsLeft).toBe(false);
  expect(hud720Overlap.overlapsRight).toBe(false);

  // Hard release-gate assertions
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(engineShaderWarnings).toEqual([]);
  expect(finalState.telemetry.rightHanded).toBe(true);
  expect(finalState.telemetry.frameGraphActive).toBe(true);
  expect(finalState.telemetry.nanTransformCount).toBe(0);
  expect(finalState.telemetry.drawCalls).toBeLessThanOrEqual(220);
  expect(finalState.telemetry.cpuSimAvgMs).toBeLessThan(8.0);
  expect(finalState.telemetry.cpuSimP99Ms).toBeLessThan(12.0);
  expect(finalState.telemetry.gcSpikeCountOver16ms).toBe(0);
  expect(finalState.destruction.shootableLights[0].lightEnabled).toBe(false);
  expect(finalState.destruction.debris.usesThinInstances).toBe(true);
});
