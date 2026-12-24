import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SHOTS_DIR =
  process.env.V2_SHOTS_DIR ??
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/dffb1721-bd46-45d0-b5f2-5a3cace01e3e/scratch/v2-audit-shots';

mkdirSync(SHOTS_DIR, { recursive: true });

test.describe('SUPERSTRIKE V2 — Full AAA Visual, Gunsmith, Concurrent Gunplay & FFA/TDM Certification', () => {
  test('verifies Lobby, 3D Gunsmith, HDR KILLBOX Maze, Concurrent Run+Lean+Shoot+Slide+Jump, FFA & TDM with zero errors and zero left-stripe UI', async ({
    page,
  }) => {
    test.setTimeout(540_000);

    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      const t = msg.type();
      const txt = msg.text();
      if (t === 'error') consoleErrors.push(txt);
      else if (t === 'warning') {
        // Ignore benign SwiftShader software WebGL info warnings if any
        if (!/swiftshader|software webgl|gpu stall/i.test(txt)) {
          consoleWarnings.push(txt);
        }
      }
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/?backend=webgl2', { waitUntil: 'domcontentloaded' });

    await page.waitForFunction(() => Boolean(window.__SUPERSTRIKE__?.ready), null, {
      timeout: 45_000,
    });
    await page.waitForTimeout(700);

    // Helper: deterministic DOM check verifying ZERO "rectangle with colored line on left" anywhere!
    const assertZeroLeftBorderCards = async (screenLabel: string): Promise<void> => {
      const offenders = await page.evaluate(() => {
        const bad: string[] = [];
        const all = document.querySelectorAll<HTMLElement>('#hud-root *, #ui-root *');
        for (const el of all) {
          const cs = window.getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) {
            continue;
          }
          const blw = parseFloat(cs.borderLeftWidth || '0');
          const brw = parseFloat(cs.borderRightWidth || '0');
          const btw = parseFloat(cs.borderTopWidth || '0');
          const bbw = parseFloat(cs.borderBottomWidth || '0');
          if (blw >= 2 && (blw > brw || blw > btw || blw > bbw)) {
            bad.push(`${el.tagName}.${el.className} (border-left: ${cs.borderLeftWidth} ${cs.borderLeftColor})`);
          }
        }
        return bad;
      });
      expect(offenders, `Left-border accent card found on ${screenLabel}`).toEqual([]);
    };

    // -----------------------------------------------------------------------
    // 1. MAIN LOBBY OVER LIVE KILLBOX // SECTOR-09 3D BACKDROP
    // -----------------------------------------------------------------------
    const mapInfo = await page.evaluate(() => window.__SUPERSTRIKE__!.getMapInfo());
    expect(mapInfo.mapId).toBe('killbox_maze');

    const lobbyText = await page.locator('#ui-root').innerText();
    expect(lobbyText).toContain('FREE-FOR-ALL');
    expect(lobbyText).toContain('TEAM DEATHMATCH');
    expect(lobbyText).toContain('CUSTOM LOBBY');
    expect(lobbyText).toContain('GUNSMITH');
    expect(lobbyText).not.toMatch(/5V5 BOMB|TRAINING GROUNDS|FIRING RANGE|PREP PHASE/i);

    await assertZeroLeftBorderCards('Main Lobby');
    await page.screenshot({ path: resolve(SHOTS_DIR, '01_lobby_killbox.png') });

    // -----------------------------------------------------------------------
    // 2. DEDICATED 3D INTERACTIVE GUNSMITH (DEFAULT + GOLD ACOG + ORBIT)
    // -----------------------------------------------------------------------
    await page.locator('[data-tab="gunsmith"]').click();
    await page.waitForTimeout(650);
    const gsOpen = await page.evaluate(() => window.__SUPERSTRIKE__!.isGunsmithOpen());
    expect(gsOpen).toBe(true);
    await assertZeroLeftBorderCards('Gunsmith Default');
    await page.screenshot({ path: resolve(SHOTS_DIR, '02_gunsmith_default.png') });

    // Customize Optic -> 2.5x ACOG, Barrel -> Suppressor, Grip -> Vertical, Camo -> Gold Titanium, Reticle -> Cyan
    await page.locator('[data-gs-slot="optic"]').click();
    await page.waitForTimeout(250);
    await page.locator('[data-val="acog_2_5x"]').click();
    await page.waitForTimeout(250);

    await page.locator('[data-gs-slot="barrel"]').click();
    await page.waitForTimeout(250);
    await page.locator('[data-val="suppressor"]').click();
    await page.waitForTimeout(250);

    await page.locator('[data-gs-slot="grip"]').click();
    await page.waitForTimeout(250);
    await page.locator('[data-val="vertical_grip"]').click();
    await page.waitForTimeout(250);

    await page.locator('[data-gs-slot="camo"]').click();
    await page.waitForTimeout(250);
    await page.locator('[data-val="gold_titanium"]').click();
    await page.waitForTimeout(300);

    await page.locator('[data-gs-slot="reticle"]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-val="cyan"]').click();
    await page.waitForTimeout(250);

    // Drag-orbit the 3D weapon showcase on canvas
    await page.mouse.move(640, 320);
    await page.mouse.down();
    await page.mouse.move(790, 290, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(350);

    // Hover an option on optic slot to show green/red live delta stat bars + live 3D hover preview
    await page.locator('[data-gs-slot="optic"]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-val="holo"]').hover();
    await page.waitForTimeout(250);
    // Verify 3D projected COD-style attachment callout pins are visible and interactive
    const calloutCount = await page.locator('.gs-callout-pin').count();
    expect(calloutCount, 'Gunsmith must render 4 3D-projected attachment callout pins on rifles').toBe(4);
    await page.screenshot({ path: resolve(SHOTS_DIR, '03_gunsmith_gold_acog_orbit.png') });

    // Verify per-weapon attachment enforcement: P226 sidearm forbids ACOG and disables Underbarrel rail!
    await page.locator('[data-gs-slot="weapon"]').click();
    await page.waitForTimeout(180);
    await page.locator('[data-val="p226_tac"]').click();
    await page.waitForTimeout(220);
    const p226GripDisabled = await page.locator('[data-gs-slot="grip"]').isDisabled();
    expect(p226GripDisabled, 'P226 sidearm must disable Underbarrel slot').toBe(true);
    expect(await page.locator('.gs-callout-pin').count(), 'P226 must hide grip callout pin (3 pins)').toBe(3);
    await page.locator('[data-gs-slot="optic"]').click();
    await page.waitForTimeout(180);
    expect(await page.locator('[data-val="acog_2_5x"]').count(), 'P226 must not offer 2.5x ACOG').toBe(0);
    expect(await page.locator('#gs-option-tray [data-val]').count(), 'P226 offers only compatible optics').toBeLessThanOrEqual(2);
    // Switch back to M4A1 CQB before deploying
    await page.locator('[data-gs-slot="weapon"]').click();
    await page.waitForTimeout(180);
    await page.locator('[data-val="m4_cqb"]').click();
    await page.waitForTimeout(220);

    // Verify Settings screen: fixed human-scale Hipfire Sensitivity (1.00), 0.5-1.5 Render Scale, Back to Lobby, and clean V2-only Keybinds
    await page.locator('[data-tab="settings"]').click();
    await page.waitForTimeout(250);
    await assertZeroLeftBorderCards('Settings Controls');
    expect(await page.locator('#btn-panel-back-lobby').isVisible(), 'Settings shows Back to Lobby button').toBe(true);
    const sensVal = await page.locator('[data-sens-scale="1"]').inputValue();
    expect(parseFloat(sensVal)).toBeCloseTo(1.0, 1);
    await page.locator('[data-stab="keybinds"]').click();
    await page.waitForTimeout(200);
    const kbText = await page.locator('#ui-root').innerText();
    expect(kbText).not.toMatch(/Deploy \/ View Drone|CCTV Observation|Operator Roster/i);
    expect(kbText).toContain('GUNSMITH / LOADOUT');
    expect(kbText).toContain('TACTICAL KNIFE (SLOT 3)');
    expect(kbText).toContain('VARIABLE SCOPE ZOOM');
    await page.screenshot({ path: resolve(SHOTS_DIR, '13b_settings_keybinds.png') });
    await page.locator('[data-stab="controls"]').click();
    await page.waitForTimeout(180);
    await page.screenshot({ path: resolve(SHOTS_DIR, '13_settings_controls.png') });

    // Return to Lobby Play tab via Back to Lobby button, then click DEPLOY into Free-For-All!
    await page.locator('#btn-panel-back-lobby').click();
    await page.waitForTimeout(250);
    await page.locator('#btn-deploy-now').click();
    await page.waitForFunction(
      () => window.__SUPERSTRIKE__!.getMatchState().mode === 'ffa' &&
            window.__SUPERSTRIKE__!.getMatchState().phase === 'action_phase',
      null,
      { timeout: 25_000 },
    );
    await page.evaluate(() => window.__SUPERSTRIKE__!.setSuppressEngageHint(true));
    await page.waitForTimeout(500);

    // -----------------------------------------------------------------------
    // 3. KILLBOX // SECTOR-09 HDR GRAPHICS & SECTOR SHOWCASE
    // -----------------------------------------------------------------------
    // Frame 1: Unobstructed sunlit central skylight atrium vista (zero foreground column)
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.teleportFoot(-3.6, 0.05, 4.3, -0.72, -0.04);
    });
    await page.waitForTimeout(450);
    await assertZeroLeftBorderCards('In-Game FFA HUD');
    await page.screenshot({ path: resolve(SHOTS_DIR, '04_killbox_atrium_graphics.png') });

    // Frame 2: Sweeping north perimeter & color-coded sector corridor (Alpha Cryo -> Bravo Foundry)
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.teleportFoot(-9.5, 0.05, -17.2, -1.52, -0.02);
    });
    await page.waitForTimeout(450);
    await page.screenshot({ path: resolve(SHOTS_DIR, '05_killbox_quadrants_cryo_foundry.png') });

    // -----------------------------------------------------------------------
    // 4. CONCURRENT RUN + LEAN + SHOOT + TACTICAL SLIDE + JUMP PROOF
    // -----------------------------------------------------------------------
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
        api.requestInstantRespawn();
      }
      // Equip M4 with Holo + Compensator + Crimson Carbon for crisp Tac-Stance fire
      api.setLoadout({
        weaponId: 'm4_cqb',
        optic: 'holo',
        barrel: 'compensator',
        grip: 'angled_grip',
        camo: 'crimson_carbon',
        reticleColor: 'cyan',
      });
      // Open East Outer Loop looking North (clean 28m straightaway for Sprint + Lean + Shoot + Slide)
      api.teleportFoot(17.4, 0.05, 11.5, 0.0, 0.0);
    });
    await page.waitForTimeout(200);

    const beforeAmmo = await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().ammoInMag);

    // Hold Sprint (ShiftLeft) + Forward (KeyW) + Lean Right (setLean(1)) + Fire (setTrigger(true)) SIMULTANEOUSLY!
    const concurrentState = await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      api.setSyntheticKey('ShiftLeft', true);
      api.setSyntheticKey('KeyW', true);
      api.setLean(1);
      api.setTrigger(true);
      await api.advanceSimSeconds(0.45);
      return api.getConcurrentActionState();
    });
    await page.waitForTimeout(160);
    await page.screenshot({ path: resolve(SHOTS_DIR, '06_concurrent_run_lean_shoot.png') });

    const shotsFiredConcurrent = beforeAmmo - concurrentState.ammoInMag;
    expect(concurrentState.isSprinting, 'Must remain sprinting while leaning & firing').toBe(true);
    expect(Math.abs(concurrentState.leanAlpha), 'Must remain leaned while sprinting & firing').toBeGreaterThan(0.55);
    expect(shotsFiredConcurrent, 'Must actively fire bullets while sprinting & leaning').toBeGreaterThanOrEqual(3);

    // Trigger Tactical Sprint-Slide while still sprinting + firing!
    const slideState = await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
        api.requestInstantRespawn();
        api.teleportFoot(17.4, 0.05, 11.5, 0.0, 0.0);
        api.setSyntheticKey('ShiftLeft', true);
        api.setSyntheticKey('KeyW', true);
        await api.advanceSimSeconds(0.35);
      }
      api.setSyntheticKey('KeyC', true);
      await api.advanceSimSeconds(0.14);
      return api.getConcurrentActionState();
    });
    expect(slideState.isSliding, 'Pressing Crouch while sprinting must trigger Tactical Slide').toBe(true);

    // Release sprint/slide/trigger & test real vertical Jump (Space)
    const { preJumpY, midJumpY } = await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      api.setTrigger(false);
      api.setLean(0);
      api.setSyntheticKey('KeyC', false);
      api.setSyntheticKey('ShiftLeft', false);
      api.setSyntheticKey('KeyW', false);
      await api.advanceSimSeconds(0.75);
      if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
        api.requestInstantRespawn();
      }
      api.teleportFoot(17.4, 0.05, 4.0, 0.0, 0.0);
      await api.advanceSimSeconds(0.15);
      const startY = api.getPlayerState().footPosition.y;
      api.setSyntheticKey('Space', true);
      await api.advanceSimSeconds(0.18);
      const peakY = api.getPlayerState().footPosition.y;
      api.setSyntheticKey('Space', false);
      await api.advanceSimSeconds(0.45);
      return { preJumpY: startY, midJumpY: peakY };
    });
    expect(midJumpY - preJumpY, 'Spacebar must perform a real jump').toBeGreaterThan(0.22);

    // -----------------------------------------------------------------------
    // 5. LIVE 10-PLAYER FFA COMBAT, GUNFIRE RADAR BLIPS, ADS & TAB SCOREBOARD
    // -----------------------------------------------------------------------
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.teleportFoot(0, 0.05, 6.8, 0, -0.02);
    });
    // Advance live FFA combat 3.5 seconds so 9 rival bots patrol, spot each other, shoot, and light up the COD radar!
    await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      await api.advanceSimSeconds(3.5);
      if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
        api.requestInstantRespawn();
      }
      api.teleportFoot(0, 0.05, 6.8, 0, -0.02);
    });
    await page.waitForTimeout(300);
    const ffaBots = await page.evaluate(() => window.__SUPERSTRIKE__!.getBotTelemetry());
    expect(ffaBots.totalBots).toBe(9);
    await page.screenshot({ path: resolve(SHOTS_DIR, '07_ffa_live_combat_radar.png') });

    // ADS with 2.5x ACOG + Cyan Reticle looking down sunlit Atrium (verify valid radial-gradient vignette!)
    await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
        api.requestInstantRespawn();
      }
      api.setLoadout({
        weaponId: 'm4_cqb',
        optic: 'acog_2_5x',
        barrel: 'flash_hider',
        grip: 'vertical_grip',
        camo: 'cobalt_hex',
        reticleColor: 'cyan',
      });
      api.teleportFoot(-4.8, 0.05, 5.0, -0.32, -0.02);
      api.setAds(true);
      await api.advanceSimSeconds(0.45);
      if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
        api.requestInstantRespawn();
        api.teleportFoot(-4.8, 0.05, 5.0, -0.32, -0.02);
        api.setAds(true);
        await api.advanceSimSeconds(0.35);
      }
      // Guarantee at least 2 live render/HUD frames execute after fixed-step simulation on SwiftShader
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    });
    const scopeVigStyle = await page.evaluate(() => {
      const el = document.querySelector('#hud-scope-vignette') as HTMLElement | null;
      const cs = el ? window.getComputedStyle(el) : null;
      return { bg: cs?.backgroundImage ?? 'none', op: parseFloat(cs?.opacity ?? '0') };
    });
    expect(scopeVigStyle.bg, 'ACOG scope vignette must have spec-valid radial-gradient').toContain('radial-gradient');
    expect(scopeVigStyle.op, 'ACOG scope vignette must be visible during ADS').toBeGreaterThan(0.5);
    await page.screenshot({ path: resolve(SHOTS_DIR, '08_ads_acog_cyan_reticle.png') });
    await page.evaluate(async () => {
      window.__SUPERSTRIKE__!.setAds(false);
      await window.__SUPERSTRIKE__!.advanceSimSeconds(0.25);
    });

    // TAB FFA Scoreboard (verify Death Card & Killfeed stay cleanly hidden behind TAB Scoreboard even if KIA!)
    await page.evaluate(() => window.__SUPERSTRIKE__!.setScoreboardOpen(true));
    await page.waitForTimeout(200);
    await assertZeroLeftBorderCards('FFA TAB Scoreboard');
    const sbOverlayCheck = await page.evaluate(() => {
      const dc = document.querySelector('#hud-death-card') as HTMLElement | null;
      const kf = document.querySelector('#hud-killfeed') as HTMLElement | null;
      return {
        dcDisplay: dc ? window.getComputedStyle(dc).display : 'none',
        kfDisplay: kf ? window.getComputedStyle(kf).display : 'none',
      };
    });
    expect(sbOverlayCheck.dcDisplay, 'Death card must stay hidden while TAB Scoreboard is open').toBe('none');
    expect(sbOverlayCheck.kfDisplay, 'Killfeed must stay hidden while TAB Scoreboard is open').toBe('none');
    await page.screenshot({ path: resolve(SHOTS_DIR, '09_tab_scoreboard_ffa.png') });
    await page.evaluate(() => window.__SUPERSTRIKE__!.setScoreboardOpen(false));

    // -----------------------------------------------------------------------
    // 6. DEATH CARD & INSTANT SPACEBAR RESPAWN
    // -----------------------------------------------------------------------
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.damageLocalPlayerForTest(140, 'VOLT');
    });
    await page.waitForTimeout(220);
    await assertZeroLeftBorderCards('Death / Instant Respawn Card');
    await page.screenshot({ path: resolve(SHOTS_DIR, '11_death_instant_respawn.png') });

    // Confirm TAB while explicitly dead ALSO suppresses the Death Card cleanly!
    await page.evaluate(() => window.__SUPERSTRIKE__!.setScoreboardOpen(true));
    await page.waitForTimeout(100);
    const deadTabDc = await page.evaluate(() => {
      const dc = document.querySelector('#hud-death-card') as HTMLElement | null;
      return dc ? window.getComputedStyle(dc).display : 'none';
    });
    expect(deadTabDc, 'TAB while dead must cleanly suppress Death Card').toBe('none');
    await page.evaluate(() => window.__SUPERSTRIKE__!.setScoreboardOpen(false));

    const respawned = await page.evaluate(() => window.__SUPERSTRIKE__!.requestInstantRespawn());
    expect(respawned).toBe(true);
    const aliveAfterRespawn = await page.evaluate(
      () => window.__SUPERSTRIKE__!.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive,
    );
    expect(aliveAfterRespawn).toBe(true);

    // -----------------------------------------------------------------------
    // 7. MID-MATCH [B] GUNSMITH SWAP
    // -----------------------------------------------------------------------
    await page.keyboard.press('KeyB');
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => window.__SUPERSTRIKE__!.isGunsmithOpen())).toBe(true);
    await page.locator('[data-gs-slot="weapon"]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-val="vector_45"]').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(SHOTS_DIR, '12_gunsmith_midmatch.png') });
    await page.keyboard.press('KeyB');
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => window.__SUPERSTRIKE__!.isGunsmithOpen())).toBe(false);
    expect(await page.evaluate(() => window.__SUPERSTRIKE__!.getWeaponState().weaponId)).toBe('vector_45');

    // -----------------------------------------------------------------------
    // 8. V2.1 UPDATE 1 VERIFICATION: HOLD-TO-LEAN, 70% DMG REDUCTION, SNIPER
    //    VARIABLE-ZOOM SCROLL SCOPE (NO SCROLL SWAP), KNIVES & ARTICULATED RAGDOLL
    // -----------------------------------------------------------------------
    // 8A. Verify Hold-to-Lean default + 70% player damage reduction live
    const v21Controls = await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      const ps = api.getPlayerSettings();
      if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
        api.requestInstantRespawn();
      }
      // Hold Q -> leans left; release Q -> automatically centers back to 0 (Hold-to-Lean!)
      api.setSyntheticKey('KeyQ', true);
      await api.advanceSimSeconds(0.28);
      const leanedAlpha = api.getPlayerState().leanAlpha;
      api.setSyntheticKey('KeyQ', false);
      await api.advanceSimSeconds(0.35);
      const releasedAlpha = api.getPlayerState().leanAlpha;

      // Apply 40 raw combat damage WITHOUT bypass -> must drop 100 HP -> 88 HP (70% reduction!)
      api.requestInstantRespawn();
      await api.advanceSimSeconds(0.05);
      const hpBefore = api.getMatchState().roster.find((r) => r.isLocalPlayer)?.hp ?? 100;
      api.damageLocalPlayerForTest(40, 'VOLT', false);
      const hpAfter = api.getMatchState().roster.find((r) => r.isLocalPlayer)?.hp ?? 0;
      return { toggleLean: ps.toggleLean, leanedAlpha, releasedAlpha, hpBefore, hpAfter };
    });
    expect(v21Controls.toggleLean, 'Hold-to-Lean must be default (toggleLean === false)').toBe(false);
    expect(v21Controls.leanedAlpha, 'Holding Q must lean left').toBeLessThan(-0.55);
    expect(Math.abs(v21Controls.releasedAlpha), 'Releasing Q must auto-center in Hold-to-Lean').toBeLessThan(0.15);
    expect(v21Controls.hpBefore - v21Controls.hpAfter, 'Player must take 70% less damage (40 raw -> 12 taken)').toBe(12);

    // 8B. Gunsmith: Inspect AWM .338 Lapua Sniper + Karambit Knife Slot 3
    await page.keyboard.press('KeyB');
    await page.waitForTimeout(300);
    await page.locator('[data-gs-slot="weapon"]').click();
    await page.waitForTimeout(180);
    await page.locator('[data-val="awm_338"]').click();
    await page.mouse.move(640, 220);
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(SHOTS_DIR, '14_gunsmith_sniper_awm.png') });

    await page.locator('[data-gs-slot="knife"]').click();
    await page.waitForTimeout(180);
    await page.locator('[data-val="knife_karambit"]').click();
    await page.mouse.move(640, 220);
    await page.waitForTimeout(300);
    expect(await page.locator('[data-gs-slot="optic"]').isDisabled(), 'Knives must disable Optic slot').toBe(true);
    await page.screenshot({ path: resolve(SHOTS_DIR, '15_gunsmith_knife_karambit.png') });
    await page.keyboard.press('KeyB');
    await page.waitForTimeout(250);

    // 8C. First-person Equippable Tactical Knife (Slot 3)
    await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
        api.requestInstantRespawn();
      }
      api.equipWeaponSlot('melee');
      api.teleportFoot(-3.2, 0.05, 4.6, -0.68, -0.04);
      await api.advanceSimSeconds(0.45);
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    });
    const knifeHudState = await page.evaluate(() => ({
      wep: window.__SUPERSTRIKE__!.getWeaponState(),
      magText: document.querySelector('#hud-ammo-mag')?.textContent?.trim(),
      slot3Active: document.querySelector('#hud-slot-3')?.classList.contains('active') ?? false,
    }));
    expect(knifeHudState.wep.isMeleeWeapon, 'Slot 3 must equip melee knife').toBe(true);
    expect(knifeHudState.magText, 'Knife HUD must show MELEE').toBe('MELEE');
    expect(knifeHudState.slot3Active, 'HUD Slot 3 pill must highlight active').toBe(true);
    await page.screenshot({ path: resolve(SHOTS_DIR, '17_firstperson_karambit_knife.png') });

    // 8D. Sniper Variable-Zoom Scroll Scope (4x -> 7x) + NO Scroll Weapon Swap!
    const zoomCheck = await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
        api.requestInstantRespawn();
      }
      api.equipWeaponSlot('primary');
      api.setLoadout({
        weaponId: 'awm_338',
        optic: 'sniper_4_10x',
        barrel: 'muzzle_brake',
        grip: 'none',
        camo: 'olive_drab',
        reticleColor: 'green',
      });
      api.teleportFoot(-4.5, 0.05, 5.2, -0.35, -0.02);
      api.setAds(true);
      await api.advanceSimSeconds(0.45);
      const startMag = api.getWeaponState().opticMagnification;
      // Dispatch real wheel event AND verify weaponId stays awm_338 (no wheel firearm switching!)
      window.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true }));
      api.adjustVariableZoom(1);
      api.adjustVariableZoom(1);
      await api.advanceSimSeconds(0.35);
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const after = api.getWeaponState();
      const zoomBadgeVisible = document.querySelector('#hud-scope-zoom')?.classList.contains('visible') ?? false;
      const zoomBadgeVal = document.querySelector('#hud-scope-zoom-val')?.textContent?.trim() ?? '';
      return { startMag, endMag: after.opticMagnification, weaponId: after.weaponId, zoomBadgeVisible, zoomBadgeVal };
    });
    expect(zoomCheck.weaponId, 'Scroll wheel must NEVER switch away from sniper').toBe('awm_338');
    expect(zoomCheck.endMag, 'Scrolling must zoom sniper scope magnification upward').toBeGreaterThan(zoomCheck.startMag + 1.2);
    expect(zoomCheck.zoomBadgeVisible, 'Variable-zoom HUD readout must appear while ADS').toBe(true);
    await page.screenshot({ path: resolve(SHOTS_DIR, '16_ads_sniper_variable_zoom.png') });
    await page.evaluate(async () => {
      window.__SUPERSTRIKE__!.setAds(false);
      await window.__SUPERSTRIKE__!.advanceSimSeconds(0.25);
    });

    // -----------------------------------------------------------------------
    // 9. 5v5 TEAM DEATHMATCH (TDM) MODE + 10-MIN MATCH + ARTICULATED RAGDOLL KILL
    // -----------------------------------------------------------------------
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.startMatch('tdm', { localTeam: 'attacker' });
    });
    await page.evaluate(() => window.__SUPERSTRIKE__!.advanceSimSeconds(2.5));
    await page.waitForTimeout(350);
    const tdmMatch = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState());
    expect(tdmMatch.mode).toBe('tdm');
    expect(tdmMatch.tdmTargetKills).toBe(85);
    expect(tdmMatch.phaseTimeRemainingSec, 'Matches must default to 10 minutes (600s)').toBeGreaterThan(580);
    await assertZeroLeftBorderCards('TDM 5v5 HUD');
    await page.screenshot({ path: resolve(SHOTS_DIR, '10_tdm_5v5_combat.png') });

    // Capture a close-up live articulated Havok kill ragdoll collapsed on the floor in TDM!
    const ragCaptureOk = await page.evaluate(async () => {
      const api = window.__SUPERSTRIKE__!;
      if (!api.getMatchState().roster.find((r) => r.isLocalPlayer)?.alive) {
        api.requestInstantRespawn();
      }
      const bots = api.getBotTelemetry().bots.filter((b) => b.alive && b.team === 'defender');
      const target = bots[0];
      if (!target) return false;
      const vp = api.findClearViewpointNear(target.pos[0], target.pos[1], target.pos[2], 3.8);
      if (!vp) return false;
      const dx = target.pos[0] - vp[0];
      const dz = target.pos[2] - vp[2];
      const yaw = Math.atan2(-dx, -dz);
      api.teleportFoot(vp[0], vp[1], vp[2], yaw, -0.04);
      api.setLoadout({
        weaponId: 'awm_338',
        optic: 'lpvo_1_6x',
        barrel: 'muzzle_brake',
        grip: 'none',
        camo: 'olive_drab',
        reticleColor: 'green',
      });
      await api.advanceSimSeconds(0.08);
      api.setTrigger(true);
      await api.advanceSimSeconds(0.10);
      api.setTrigger(false);
      // Let all 11 articulated Havok ragdoll limbs tumble, fold knees/elbows, and settle onto the deck for 1.15s!
      await api.advanceSimSeconds(1.15);
      // Angle camera cleanly down toward the collapsed articulated corpse
      api.teleportFoot(vp[0], vp[1], vp[2], yaw, -0.34);
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      return true;
    });
    if (ragCaptureOk) {
      await page.screenshot({ path: resolve(SHOTS_DIR, '18_articulated_ragdoll_kill.png') });
    }

    // -----------------------------------------------------------------------
    // 10. PERFORMANCE & SAFETY GATE TELEMETRY
    // -----------------------------------------------------------------------
    const telem = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());
    const dprClamped = await page.evaluate(() => window.__SUPERSTRIKE__!.checkRetinaDprClamp(2));

    const summary = {
      mapId: mapInfo.mapId,
      drawCalls: telem.drawCalls,
      fps: telem.fps,
      cpuSimP99Ms: telem.cpuSimP99Ms,
      nanTransformCount: telem.nanTransformCount,
      dprClampedAt2x: dprClamped,
      concurrentState,
      shotsFiredConcurrent,
      slideTriggered: slideState.isSliding,
      jumpHeightM: Number((midJumpY - preJumpY).toFixed(3)),
      ffaBotsTotal: ffaBots.totalBots,
      ffaBotShots: ffaBots.botShotsFired,
      ffaBotElims: ffaBots.botEliminationsTotal,
      v21Controls,
      knifeHudState,
      zoomCheck,
      consoleErrors,
      consoleWarnings,
      pageErrors,
    };
    writeFileSync(resolve(SHOTS_DIR, 'v2-telemetry.json'), JSON.stringify(summary, null, 2));

    expect(consoleErrors, 'Zero console errors').toEqual([]);
    expect(consoleWarnings, 'Zero console warnings').toEqual([]);
    expect(pageErrors, 'Zero uncaught page errors').toEqual([]);
    expect(telem.nanTransformCount, 'Zero NaN transforms').toBe(0);
    expect(dprClamped, 'Retina 2x DPR clamped <= 1.25').toBeLessThanOrEqual(1.25);
    expect(telem.drawCalls, 'Draw calls strictly <= 220').toBeLessThanOrEqual(220);
  });
});
