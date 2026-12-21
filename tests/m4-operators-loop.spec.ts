import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const AUDIT_DIR = path.resolve('test-results/m4-audit');

async function waitFrames(page: import('@playwright/test').Page, count = 8): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const step = () => {
          if (--left <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count,
  );
}

test.describe('Milestone 4 — 12 Operators, Gadgets, Drones/CCTVs, Portal Audio, Killcam & 5v5 Bomb Loop', () => {
  test('verifies all 12 operators, counterplay triangle, intel feeds, portal acoustics, killcam, side swap, match victory & clean UI', async ({
    page,
  }) => {
    test.setTimeout(540_000);
    fs.mkdirSync(AUDIT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];
    const externalRequests: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      else if (msg.type() === 'warning' && !msg.text().includes('No available adapters')) {
        consoleWarnings.push(msg.text());
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('http://localhost:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__SUPERSTRIKE__?.ready), { timeout: 60_000 });
    await page.evaluate(() => window.__SUPERSTRIKE__!.setSuppressEngageHint(true));
    await waitFrames(page, 4);

    // =========================================================================
    // 1. 12-OPERATOR ROSTER & OPERATOR SELECT MODAL (720p + 1080p NON-OVERLAP)
    // =========================================================================
    const rosterIds = await page.evaluate(() => window.__SUPERSTRIKE__!.getOperatorRosterIds());
    expect(rosterIds).toHaveLength(12);

    await page.evaluate(() => window.__SUPERSTRIKE__!.setOperatorSelectOpen(true));
    await waitFrames(page, 3);

    // Verify all 12 operator cards exist and none clip/overlap outside viewport at 1280x720
    const opModal720Check = await page.evaluate(() => {
      const panel = document.getElementById('ui-opselect-panel');
      const cards = Array.from(document.querySelectorAll('.op-card'));
      const readyBtn = document.getElementById('ui-op-ready-btn');
      const pRect = panel?.getBoundingClientRect();
      const rRect = readyBtn?.getBoundingClientRect();
      return {
        cardCount: cards.length,
        panelFitsViewport: Boolean(pRect && pRect.top >= 0 && pRect.bottom <= window.innerHeight + 2 && pRect.left >= 0 && pRect.right <= window.innerWidth + 2),
        readyVisible: Boolean(rRect && rRect.height > 20 && rRect.bottom <= window.innerHeight + 2),
      };
    });
    expect(opModal720Check.cardCount).toBe(12);
    expect(opModal720Check.panelFitsViewport).toBe(true);
    expect(opModal720Check.readyVisible).toBe(true);
    await page.screenshot({ path: path.join(AUDIT_DIR, '01b-operator-select-720p.png') });

    // Also capture 1920x1080 Operator Select layout proof
    await page.setViewportSize({ width: 1920, height: 1080 });
    await waitFrames(page, 3);
    await page.screenshot({ path: path.join(AUDIT_DIR, '01-operator-select-12-roster.png') });

    // Return to fast 1280x720 viewport for SwiftShader gameplay sequence
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => window.__SUPERSTRIKE__!.setOperatorSelectOpen(false));
    await waitFrames(page, 3);

    // Verify Sandbox [G] triggers the HUD-displayed operator secondary gadget (NOT a conflicting frag cook!)
    const sandboxSecondaryBefore = await page.evaluate(() => ({
      secCharges: window.__SUPERSTRIKE__!.getGadgetState().secondaryCharges,
      fragCount: window.__SUPERSTRIKE__!.getExplosivesState().fragCount,
      cctvSiteA: window.__SUPERSTRIKE__!.getAssetPipelineReport().cctvProps.find(
        (c) => c.id === 'cctv_site_a_breach',
      ),
    }));
    expect(sandboxSecondaryBefore.cctvSiteA?.intact).toBe(true);
    expect(sandboxSecondaryBefore.cctvSiteA?.usingEditedGlb).toBe(true);
    await page.keyboard.press('KeyG');
    await waitFrames(page, 2);
    const sandboxSecondaryAfter = await page.evaluate(() => ({
      secCharges: window.__SUPERSTRIKE__!.getGadgetState().secondaryCharges,
      fragCount: window.__SUPERSTRIKE__!.getExplosivesState().fragCount,
      cookingFrag: window.__SUPERSTRIKE__!.getExplosivesState().isCookingFrag,
    }));
    expect(sandboxSecondaryAfter.secCharges).toBe(sandboxSecondaryBefore.secCharges - 1);
    expect(sandboxSecondaryAfter.fragCount).toBe(sandboxSecondaryBefore.fragCount);
    expect(sandboxSecondaryAfter.cookingFrag).toBe(false);

    // =========================================================================
    // 2. LAUNCH 5V5 BOMB MATCH -> OPERATOR SELECT ATTACHMENTS -> PREP DRONE SCAN
    // =========================================================================
    const matchStart = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.startMatch('bomb_5v5', {
        localTeam: 'attacker',
        roundsToWin: 4,
        sideSwapAfterRound: 3,
      }),
    );
    expect(matchStart.phase).toBe('operator_select');
    expect(matchStart.roster).toHaveLength(10);

    // Verify 5v5 match Operator Select exposes swappable Optic/Barrel/Grip controls & live timer, and carries them into the match!
    await page.evaluate(() => window.__SUPERSTRIKE__!.setOperatorSelectOpen(true));
    await waitFrames(page, 3);
    const matchAttachSelect = await page.evaluate(() => {
      const timerEl = document.getElementById('ui-opselect-timer');
      const opticBtn = document.querySelector<HTMLButtonElement>('[data-op-optic="acog_2_5x"]');
      const barrelBtn = document.querySelector<HTMLButtonElement>('[data-op-barrel="suppressor"]');
      const gripBtn = document.querySelector<HTMLButtonElement>('[data-op-grip="angled_grip"]');
      opticBtn?.click();
      barrelBtn?.click();
      gripBtn?.click();
      const readyBtn = document.getElementById('ui-op-ready-btn') as HTMLButtonElement | null;
      const timerText = timerEl?.textContent ?? '';
      readyBtn?.click();
      return {
        timerText,
        weaponAfterReady: window.__SUPERSTRIKE__!.getWeaponState(),
      };
    });
    expect(matchAttachSelect.timerText).toMatch(/^\d+s$/);
    expect(matchAttachSelect.weaponAfterReady.opticName).toContain('2.5');
    expect(matchAttachSelect.weaponAfterReady.barrelName.toLowerCase()).toContain('suppressor');
    expect(matchAttachSelect.weaponAfterReady.gripName.toLowerCase()).toContain('angled');
    await waitFrames(page, 3);

    const prepState = await page.evaluate(() => ({
      match: window.__SUPERSTRIKE__!.getMatchState(),
      intel: window.__SUPERSTRIKE__!.getIntelState(),
    }));
    expect(prepState.match.phase).toBe('prep_phase');
    expect(prepState.intel.mode).toBe('drone');

    // Pilot drone inside Bomb Site A framing Site A Canister (11.8,-22.8) & Defender (10.45,-21.0) cleanly with ZERO Site B wall-hack!
    const droneScan = await page.evaluate(() => {
      window.__SUPERSTRIKE__!.teleportDrone(12.65, 0.14, -19.35, 0.42);
      const jumped = window.__SUPERSTRIKE__!.triggerDroneJump();
      const scan = window.__SUPERSTRIKE__!.performIntelScan();
      return { jumped, scan };
    });
    await waitFrames(page, 4);
    const intelAfterScan = await page.evaluate(() => window.__SUPERSTRIKE__!.getIntelState());
    expect(droneScan.jumped).toBe(true);
    expect(intelAfterScan.discoveredSites).toContain('A');
    expect(intelAfterScan.discoveredSites).not.toContain('B');
    await page.screenshot({ path: path.join(AUDIT_DIR, '02-prep-drone-scan-site.png') });

    // =========================================================================
    // 3. CIPHER RF SIGNAL JAMMER FREEZING RECON DRONE + STATIC SNOW OVERLAY
    // =========================================================================
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      // Defender CIPHER operates in FPS during Prep Phase to deploy RF Jammer next to the drone
      api.selectOperator('cipher', 'mp5_k', 'barbed_wire');
      api.setCameraFeedMode('fps');
      api.teleportFoot(12.2, 0.02, -19.5, 0, 0);
      api.useSignatureGadget(); // Deploy RF Jammer right next to drone
      // Switch back to Attacker VULCAN before viewing jammed Attacker Recon Drone!
      api.selectOperator('vulcan', 'm4_cqb', 'smoke');
      api.setCameraFeedMode('drone');
    });
    await waitFrames(page, 4);
    const jammedIntel = await page.evaluate(() => ({
      ...window.__SUPERSTRIKE__!.getIntelState(),
      staticSubText: document.getElementById('hud-intel-static-sub')?.textContent ?? '',
    }));
    expect(jammedIntel.droneJammed).toBe(true);
    expect(jammedIntel.activeCameraStatus).toBe('RF JAMMED');
    expect(jammedIntel.staticSubText).not.toContain('EXIT [7/ESC]');
    await page.screenshot({ path: path.join(AUDIT_DIR, '03-cipher-jammer-drone-static.png') });

    // Verify P1-3a (Prep Phase Attacker Drone Lock: [7] / [ESC] CANNOT drop Attacker into live FPS during Prep!)
    await page.keyboard.press('Digit7');
    await page.keyboard.press('Escape');
    await waitFrames(page, 2);
    const prepDroneLockedMode = await page.evaluate(() => window.__SUPERSTRIKE__!.getIntelState().mode);
    expect(prepDroneLockedMode).toBe('drone');

    // Verify P1-6 (Recon Drone true vertical surface raycast: lands on 2F floor slab at Y ~ 3.24m instead of falling to 0.14m!)
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.clearDeployedGadgets();
      api.teleportDrone(11.0, 3.65, -24.0, 0);
    });
    await waitFrames(page, 12);
    const drone2fY = await page.evaluate(() => window.__SUPERSTRIKE__!.getIntelState().dronePos[1]);
    expect(drone2fY).toBeGreaterThan(3.10);

    // Advance cleanly from Prep Phase -> Action Phase for live combat, counterplay, breaching & defuser tests!
    await page.evaluate(() => window.__SUPERSTRIKE__!.skipMatchPhase());
    await waitFrames(page, 2);

    // =========================================================================
    // 4. SIEGE COUNTERPLAY TRIANGLE: BANDIT TRICKING + LIVE ARGUS CAM + STATIC EMP
    // =========================================================================
    const banditSetup = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.setCameraFeedMode('fps');
      api.clearPings();
      api.clearDeployedGadgets();

      // Step A: VULCAN deploys & ignites Thermite Cutter on reinforced steel wall
      api.selectOperator('vulcan', 'm4_cqb', 'smoke');
      api.teleportFoot(7.1, 0.02, -23.76, -Math.PI * 0.5, 0);
      api.aimAtWorldPoint(8.80, 1.35, -23.76);
      const placed = api.useSignatureGadget();
      const ignited = api.useSignatureGadget();

      // Step B: VOLT deploys textured CED-12V Shock Battery mid-burn (Bandit Trick!)
      api.selectOperator('volt', 'mp7_sd', 'nitro_cell');
      api.teleportFoot(9.6, 0.02, -23.76, Math.PI * 0.5, 0);
      const banditTrick = api.useSignatureGadget();

      // Frame textured CED-12V battery + jumper leads + non-clipping crackling zigzag electric arcs on steel face (keep adjacent defender out of frame!)
      api.teleportFoot(10.55, 0.02, -22.95, Math.PI * 0.5, -0.08);
      api.aimAtWorldPoint(8.98, 0.88, -23.76);
      const matchSnap = api.getMatchState();
      return {
        placed,
        ignited,
        banditTrick,
        voltTeamCheck: {
          localPlayerTeam: matchSnap.localPlayerTeam,
          canPlantNow: matchSnap.canPlantNow,
        },
      };
    });
    expect(banditSetup.voltTeamCheck.localPlayerTeam).toBe('defender');
    expect(banditSetup.voltTeamCheck.canPlantNow).toBe(false);
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(AUDIT_DIR, '04a-volt-bandit-trick-electrified.png') });

    // Step C: ARGUS deploys Bulletproof Micro-Cam inside Breach Room -> verify LIVE feed BEFORE EMP!
    const argusLiveAudit = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.selectOperator('argus', 'mp5_k', 'impact');
      api.teleportFoot(10.0, 0.02, -22.2, Math.PI * 0.5, 0.25);
      api.aimAtWorldPoint(8.88, 2.25, -23.1);
      const argusDeployed = api.useSignatureGadget();
      const argusId = argusDeployed.detail ?? '';
      api.setCameraFeedMode('cctv');
      const selected = api.selectCameraById(argusId);
      return { argusDeployed, argusId, selected };
    });
    await waitFrames(page, 4);
    const argusLiveSnap = await page.evaluate(() => window.__SUPERSTRIKE__!.getIntelState());
    expect(argusLiveAudit.argusDeployed.action).toBe('micro_cam_deployed');
    expect(argusLiveAudit.selected).toBe(true);
    expect(argusLiveSnap.activeCameraStatus).toBe('LIVE');
    await page.screenshot({ path: path.join(AUDIT_DIR, '05b-argus-microcam-live.png') });

    // Step D: STATIC throws EMP Grenade -> disables VOLT Shock Battery (arcs OFF!) & ARGUS Micro-Cam!
    const empStage = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.setCameraFeedMode('fps');
      api.selectOperator('static', 'm4_cqb', 'breach_charge');
      api.teleportFoot(10.65, 0.02, -22.95, Math.PI * 0.5, -0.08);
      api.aimAtWorldPoint(9.05, 0.65, -23.76);
      const empResult = api.useSignatureGadget();
      const deployedAfterEmp = api.getDeployedGadgets();
      return { empResult, deployedAfterEmp };
    });
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(AUDIT_DIR, '04b-static-emp-disabled-gadgets.png') });

    const counterplayAudit = await page.evaluate((prev) => {
      const api = window.__SUPERSTRIKE__!;
      // Verify remaining operator signature gadgets: STIMPACK overheal, WRAITH Silent Step, TRIPWIRE Mine
      api.selectOperator('stimpack', 'mp5_k', 'deployable_shield');
      const stimRes = api.useSignatureGadget();
      const hpAfterStim = api.getMatchState().roster.find((r) => r.isLocalPlayer)?.hp ?? 0;

      api.selectOperator('wraith', 'vector_45', 'impact');
      const wraithRes = api.useSignatureGadget();

      api.selectOperator('tripwire', 'vector_45', 'nitro_cell');
      // Place TRIPWIRE laser mine on east face of soft_wall_breach so red beam visibly projects OUTWARD into Breach Room on CAM 03!
      api.teleportFoot(10.2, 0.02, -21.8, Math.PI * 0.5, 0);
      api.aimAtWorldPoint(8.88, 1.05, -21.8);
      const tripwireRes = api.useSignatureGadget();

      return {
        ...prev,
        empDisabledCount: prev.deployedAfterEmp.filter((g) => g.empDisabled).length,
        stimRes,
        hpAfterStim,
        wraithRes,
        tripwireRes,
      };
    }, { ...banditSetup, argusDeployed: argusLiveAudit.argusDeployed, ...empStage });

    expect(counterplayAudit.placed.action).toBe('deployed');
    expect(counterplayAudit.ignited.action).toBe('detonated');
    expect(counterplayAudit.banditTrick.action).toBe('bandit_trick_success');
    expect(counterplayAudit.empResult.action).toBe('emp_detonated');
    expect(counterplayAudit.empDisabledCount).toBeGreaterThanOrEqual(2);
    expect(counterplayAudit.hpAfterStim).toBeGreaterThanOrEqual(140);
    expect(counterplayAudit.wraithRes.action).toBe('silent_step_on');
    expect(counterplayAudit.tripwireRes.action).toBe('laser_mine_deployed');

    // =========================================================================
    // 5. DEFENDER LIVE CCTV FEED (STRICT ENEMY-ONLY LOS SCAN + OUTWARD TRIPWIRE BEAM!)
    // =========================================================================
    const cam03Scan = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.clearPings();
      api.setCameraFeedMode('cctv');
      api.selectCameraById('cctv_site_a_breach');
      return api.performIntelScan();
    });
    await waitFrames(page, 4);
    const cctvState = await page.evaluate(() => window.__SUPERSTRIKE__!.getIntelState());
    expect(cctvState.mode).toBe('cctv');
    expect(cctvState.cameras.length).toBeGreaterThanOrEqual(4); // 3 map CCTVs + 1 EMP-disabled ARGUS Micro-Cam
    // CAM 03 sees ONLY friendly Defenders inside Breach Room -> MUST produce 0 hostile spot tags!
    expect(cam03Scan.spottedIds).toHaveLength(0);
    expect(cctvState.pings).toHaveLength(0);
    await page.screenshot({ path: path.join(AUDIT_DIR, '05-defender-cctv-argus-feed.png') });

    // Switch to CAM 02 (Firing Range Lane) where BOTH Attackers and Defenders stand -> spots ONLY hostile Attackers!
    const cam02Scan = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.selectCameraById('cctv_range_east');
      return api.performIntelScan();
    });
    await waitFrames(page, 4);
    const cctvAtkState = await page.evaluate(() => window.__SUPERSTRIKE__!.getIntelState());
    expect(cam02Scan.spottedIds.length).toBeGreaterThanOrEqual(1);
    const attackerNames = ['VULCAN', 'HAMMER', 'STATIC', 'FLASHPOINT', 'PULSEWAVE'];
    expect(
      cctvAtkState.pings.every((p) => attackerNames.some((n) => p.label.includes(n))),
    ).toBe(true);
    await page.screenshot({ path: path.join(AUDIT_DIR, '05c-defender-cctv-spots-attackers.png') });

    // =========================================================================
    // 6. AEGIS EXTENDABLE BALLISTIC SHIELD (COMBAT LOCK, NO CROSSHAIR, NO FALSE FLASH ARMED, [2] STOW)
    // =========================================================================
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.setCameraFeedMode('fps');
      api.clearPings();
      api.clearDeployedGadgets();
      api.selectOperator('aegis', 'p226_tac', 'smoke');
      api.teleportFoot(0.0, 0.02, 2.5, 0, 0);
      api.toggleAegisShield();
    });
    await waitFrames(page, 4);

    // Attempt firing & ADS while extended -> MUST stay blocked (zero shots fired, adsAlpha === 0, crosshair opacity === 0)!
    const ammoBeforeExtended = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      const ammo = api.getWeaponState().ammoInMag;
      api.setAds(true);
      api.setTrigger(true);
      return ammo;
    });
    await waitFrames(page, 5);
    const aegisCombatLock = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.setTrigger(false);
      api.setAds(false);
      const crosshairOpacity = document.getElementById('hud-crosshair')?.style.opacity ?? '';
      return {
        gadget: api.getGadgetState(),
        weapon: api.getWeaponState(),
        crosshairOpacity,
      };
    });
    expect(aegisCombatLock.gadget.shieldEquipped).toBe(true);
    expect(aegisCombatLock.gadget.shieldExtended).toBe(true);
    expect(aegisCombatLock.gadget.signatureActive).toBe(false); // [3] FLASH must NOT highlight amber just from extending!
    expect(aegisCombatLock.crosshairOpacity).toBe('0');
    expect(aegisCombatLock.weapon.ammoInMag).toBe(ammoBeforeExtended);
    expect(aegisCombatLock.weapon.adsAlpha).toBe(0);
    await page.screenshot({ path: path.join(AUDIT_DIR, '06-aegis-shield-extended.png') });

    // Verify [2] sidearm cleanly stows the AEGIS shield, blocks stowed [3] flash, and [1] restores it!
    await page.keyboard.press('Digit2');
    await waitFrames(page, 3);
    const aegisStowed = await page.evaluate(() => ({
      gadget: window.__SUPERSTRIKE__!.getGadgetState(),
      stowedFlash: window.__SUPERSTRIKE__!.useSignatureGadget(),
    }));
    expect(aegisStowed.gadget.shieldEquipped).toBe(false);
    expect(aegisStowed.gadget.shieldExtended).toBe(false);
    expect(aegisStowed.stowedFlash.ok).toBe(false);
    expect(aegisStowed.stowedFlash.action).toBe('shield_stowed');
    await page.keyboard.press('Digit1');
    await waitFrames(page, 3);
    const aegisRestored = await page.evaluate(() => window.__SUPERSTRIKE__!.getGadgetState());
    expect(aegisRestored.shieldEquipped).toBe(true);
    expect(aegisRestored.statusToast ?? '').not.toContain('STROBE FLASH');

    // Verify AEGIS collapsed combat stance: shield clears screen center at hipfire (X_right < -0.10) AND tucks away on ADS (X_right < -0.25)!
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      if (api.getGadgetState().shieldExtended) api.toggleAegisShield();
      api.setAds(false);
    });
    await waitFrames(page, 4);
    const aegisCollapsedHipSettled = await page.evaluate(() => window.__SUPERSTRIKE__!.getShieldTransformDebug());
    expect(aegisCollapsedHipSettled.extended).toBe(false);
    expect(aegisCollapsedHipSettled.estimatedRightEdgeX).toBeLessThan(-0.10);

    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.teleportFoot(6.4, 0.02, -21.0, -Math.PI * 0.5, 0);
      api.aimAtWorldPoint(8.8, 1.35, -21.0);
      api.setAds(true);
    });
    await waitFrames(page, 18);
    const aegisCollapsedAds = await page.evaluate(() => ({
      shield: window.__SUPERSTRIKE__!.getShieldTransformDebug(),
      weapon: window.__SUPERSTRIKE__!.getWeaponState(),
    }));
    expect(aegisCollapsedAds.weapon.adsAlpha).toBeGreaterThan(0.85);
    expect(aegisCollapsedAds.shield.estimatedRightEdgeX).toBeLessThan(-0.25);
    await page.screenshot({ path: path.join(AUDIT_DIR, '06b-aegis-collapsed-ads.png') });
    await page.evaluate(() => window.__SUPERSTRIKE__!.setAds(false));
    await waitFrames(page, 4);

    // Exhaust AEGIS 3 flash charges -> pressing [3] at 0 charges toggles extend AND MUST sync weapon.fireBlocked!
    const aegisZeroChargeSync = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.useSignatureGadget(); // 3 -> 2
      api.useSignatureGadget(); // 2 -> 1
      api.useSignatureGadget(); // 1 -> 0
      const ammoBefore = api.getWeaponState().ammoInMag;
      const toggled = api.useSignatureGadget(); // 0 charges -> toggles extended!
      api.setTrigger(true);
      return { toggled, ammoBefore, extended: api.getGadgetState().shieldExtended };
    });
    await waitFrames(page, 5);
    const aegisZeroChargeAfter = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.setTrigger(false);
      return {
        ammoAfter: api.getWeaponState().ammoInMag,
        extended: api.getGadgetState().shieldExtended,
      };
    });
    expect(aegisZeroChargeSync.toggled.action).toBe('shield_toggled');
    expect(aegisZeroChargeSync.extended).toBe(true);
    expect(aegisZeroChargeAfter.ammoAfter).toBe(aegisZeroChargeSync.ammoBefore);

    // =========================================================================
    // 6b. STRICT TEAM, KEYBIND, MID-ROUND [O]/[TAB] LOCKDOWN & FINAL BREACH CHARGE DETONATION
    // =========================================================================
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.selectOperator('vulcan', 'm4_cqb', 'smoke');
      api.teleportFoot(6.4, 0.02, -21.0, -Math.PI * 0.5, 0);
      api.aimAtWorldPoint(8.8, 1.2, -21.0);
    });
    const expBeforeIsolatedKeys = await page.evaluate(() => window.__SUPERSTRIKE__!.getExplosivesState());
    await page.keyboard.press('Digit8'); // Attacker pressing Defender CCTV key -> BLOCKED!
    await page.keyboard.press('Digit4'); // Sandbox Impact key -> BLOCKED!
    await page.keyboard.press('Digit5'); // Sandbox Breach key -> BLOCKED!
    await page.keyboard.press('Digit6'); // Sandbox Thermite key -> BLOCKED!
    await page.keyboard.press('KeyO'); // Mid-round Operator Select key -> BLOCKED!
    await waitFrames(page, 2);
    const midRoundOpSelectOpen = await page.evaluate(() =>
      document.getElementById('ui-opselect-backdrop')?.classList.contains('open') ?? false,
    );
    expect(midRoundOpSelectOpen).toBe(false);

    // Open [TAB] drawer during active match -> MUST lock out all 12-weapon swap, operator switch, and dummy armor revive controls!
    await page.keyboard.press('Tab');
    await waitFrames(page, 2);
    const midRoundDrawerLock = await page.evaluate(() => ({
      open: document.getElementById('ui-drawer-backdrop')?.classList.contains('open') ?? false,
      weaponButtons: document.querySelectorAll('#ui-drawer-panel [data-weapon]').length,
      armorButtons: document.querySelectorAll('#ui-drawer-panel [data-armor]').length,
      opSwitchBtn: Boolean(document.getElementById('ui-open-opselect')),
    }));
    expect(midRoundDrawerLock.open).toBe(true);
    expect(midRoundDrawerLock.weaponButtons).toBe(0);
    expect(midRoundDrawerLock.armorButtons).toBe(0);
    expect(midRoundDrawerLock.opSwitchBtn).toBe(false);
    await page.keyboard.press('Tab');
    await waitFrames(page, 2);

    const attackerIsolationCheck = await page.evaluate(() => ({
      intelMode: window.__SUPERSTRIKE__!.getIntelState().mode,
      explosives: window.__SUPERSTRIKE__!.getExplosivesState(),
    }));
    expect(attackerIsolationCheck.intelMode).toBe('fps');
    expect(attackerIsolationCheck.explosives.impactCount).toBe(expBeforeIsolatedKeys.impactCount);
    expect(attackerIsolationCheck.explosives.breachChargeCount).toBe(expBeforeIsolatedKeys.breachChargeCount);
    expect(attackerIsolationCheck.explosives.thermiteCount).toBe(expBeforeIsolatedKeys.thermiteCount);

    // Verify STATIC's Soft Breach Charges (x3): match-mode [G] prompt (NOT [5]) AND final 3rd charge (secondaryCharges===0) detonates cleanly via [G]!
    const finalBreachAudit = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.selectOperator('static', 'm4_cqb', 'breach_charge');
      // 1) Trying Breach Charge on reinforced wall -> match prompt must NOT mention [6]!
      api.teleportFoot(7.1, 0.02, -23.76, -Math.PI * 0.5, 0);
      api.aimAtWorldPoint(8.80, 1.35, -23.76);
      const blockedReinf = api.useSecondaryGadget();
      const blockedBanner = api.getExplosivesState().statusBanner ?? '';

      // 2) Exhaust all 3 charges cleanly on barricade_entry / soft_wall_breach (using barricade_entry first so soft_wall_breach stays intact for Portal Audio test!)
      api.teleportFoot(3.6, 0.02, -21.0, -Math.PI * 0.5, 0);
      api.aimAtWorldPoint(5.0, 1.1, -21.0);
      const p1 = api.useSecondaryGadget(); // 3 -> 2
      const promptMatchG = api.getExplosivesState().statusBanner ?? '';
      const d1 = api.useSecondaryGadget(); // detonate #1 on barricade_entry

      // Use opposite corners of upper floor panel vfloor_2f (3.41m apart) for charges #2 & #3 so soft_wall_breach stays 100% intact for Step 8!
      api.teleportFoot(10.0, 3.17, -22.8, 0, -1.45);
      api.aimAtWorldPoint(10.0, 3.15, -22.9);
      const p2 = api.useSecondaryGadget(); // 2 -> 1
      const d2 = api.useSecondaryGadget(); // detonate #2
      api.teleportFoot(12.6, 3.17, -25.0, 0, -1.45);
      api.aimAtWorldPoint(12.6, 3.15, -25.1);
      const p3 = api.useSecondaryGadget(); // 1 -> 0 (FINAL CHARGE!)
      const chargesAfterFinalPlace = api.getGadgetState().secondaryCharges;
      const d3 = api.useSecondaryGadget(); // MUST detonate even though secondaryCharges === 0!
      return {
        blockedReinf,
        blockedBanner,
        p1,
        promptMatchG,
        d1,
        p2,
        d2,
        p3,
        chargesAfterFinalPlace,
        d3,
      };
    });
    expect(finalBreachAudit.blockedReinf.action).toBe('blocked_reinforced');
    expect(finalBreachAudit.blockedBanner).not.toContain('[6]');
    expect(finalBreachAudit.p1.action).toBe('deployed');
    expect(finalBreachAudit.promptMatchG).toContain('[G]');
    expect(finalBreachAudit.promptMatchG).not.toContain('[5]');
    expect(finalBreachAudit.d1.action).toBe('detonated');
    expect(finalBreachAudit.p3.action).toBe('deployed');
    expect(finalBreachAudit.chargesAfterFinalPlace).toBe(0);
    expect(finalBreachAudit.d3.ok).toBe(true);
    expect(finalBreachAudit.d3.action).toBe('detonated');

    // =========================================================================
    // 7. PULSEWAVE VISOR BIO-SCANNER WITH EMERALD CARDIAC RADAR PULSE RINGS
    // =========================================================================
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.clearPings();
      api.selectOperator('pulsewave', 'scar_h', 'smoke');
      api.teleportFoot(6.8, 0.02, -21.0, -Math.PI * 0.5, 0);
      api.aimAtWorldPoint(10.45, 1.25, -21.0); // Facing Breach Room defender through soft_wall_breach
      api.useSignatureGadget();
    });
    await waitFrames(page, 6);
    const pulseState = await page.evaluate(() => window.__SUPERSTRIKE__!.getGadgetState());
    expect(pulseState.bioScannerActive).toBe(true);
    expect(pulseState.signatureEnergyRatio).toBeLessThan(1.0);
    expect(pulseState.bioScanPings.length).toBeGreaterThanOrEqual(1);
    expect(pulseState.bioScanPings[0].onScreen).toBe(true);
    await page.screenshot({ path: path.join(AUDIT_DIR, '07-pulsewave-bioscanner.png') });

    // Turn off bio-scanner before acoustic & round loop verification
    await page.evaluate(() => window.__SUPERSTRIKE__!.useSignatureGadget());

    // =========================================================================
    // 8. PORTAL-BASED SPATIAL AUDIO: MUFFLED SEALED DETOUR vs CRISP OPEN BREACH
    // =========================================================================
    const audioBeforeBreach = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.testPortalPropagation([11.0, 1.2, -21.0], [6.8, 1.5, -21.0], 36),
    );
    expect(audioBeforeBreach.entryPortalId).not.toBe('portal_soft_wall_breach');
    expect(audioBeforeBreach.occlusion).toBeGreaterThan(0.45);
    expect(audioBeforeBreach.lowpassCutoffHz).toBeLessThan(5500);

    // Blow open soft_wall_breach with HAMMER Breach Launcher!
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.selectOperator('hammer', 'ak_tac', 'frag');
      api.teleportFoot(6.5, 0.02, -21.0, -Math.PI * 0.5, 0);
      api.aimAtWorldPoint(8.80, 1.2, -21.0);
      api.useSignatureGadget();
    });
    await waitFrames(page, 5);

    const audioAfterBreach = await page.evaluate(() => ({
      prop: window.__SUPERSTRIKE__!.testPortalPropagation([11.0, 1.2, -21.0], [6.8, 1.5, -21.0], 36),
      state: window.__SUPERSTRIKE__!.getPortalAudioState(),
    }));
    expect(audioAfterBreach.prop.entryPortalId).toBe('portal_soft_wall_breach');
    expect(audioAfterBreach.prop.lowpassCutoffHz).toBeGreaterThan(12000);
    expect(audioAfterBreach.prop.gain).toBeGreaterThan(audioBeforeBreach.gain);
    expect(audioAfterBreach.prop.routedDistanceM).toBeLessThan(audioBeforeBreach.routedDistanceM - 6);

    // =========================================================================
    // 9. ACTION PHASE -> DEFUSER PLANT -> POST-PLANT HUD -> PASS 8 INTEGRITY -> 1P ADS KILLCAM -> RESET -> SIDE SWAP -> VICTORY
    // =========================================================================
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.clearPings();
      api.selectOperator('vulcan', 'm4_cqb', 'smoke');
      api.plantDefuserNow('A');
      // Frame upgraded cylindrical Bomb Site A Canister + Pelican/Laptop Defuser briefcase with clean non-overlapping pings!
      api.teleportFoot(12.55, 0.02, -20.05, 0, 0);
      api.aimAtWorldPoint(11.45, 0.35, -22.55);
      api.placeYellowPing();
    });
    await waitFrames(page, 5);
    const postPlantSnap = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState());
    expect(postPlantSnap.phase).toBe('post_plant');
    expect(postPlantSnap.defuser.planted).toBe(true);
    await page.screenshot({ path: path.join(AUDIT_DIR, '08-post-plant-defuser-hud.png') });

    // Stage VULCAN aiming down M4-CQB Holographic sights through the breached soft wall at Defender for 1P ADS Killcam!
    // First shoot physical Site A CCTV prop (13.475, 2.55, -18.60) to verify CAM 03 becomes SIGNAL LOST!
    const cctvSiteAShotAudit = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.teleportFoot(11.6, 0.02, -20.0, 0, 0);
      api.aimAtWorldPoint(13.255, 2.61, -18.60);
      api.setAds(true);
      return api.getIntelState().cameras.find((c) => c.id === 'cctv_site_a_breach')?.intact ?? false;
    });
    expect(cctvSiteAShotAudit).toBe(true);
    await waitFrames(page, 16);
    await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(true));
    await waitFrames(page, 3);
    const cctvSiteAAfterShot = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.setTrigger(false);
      api.setAds(false);
      return {
        camIntact: api.getIntelState().cameras.find((c) => c.id === 'cctv_site_a_breach')?.intact ?? true,
        propIntact: api.getAssetPipelineReport().cctvProps.find((c) => c.id === 'cctv_site_a_breach')?.intact ?? true,
      };
    });
    expect(cctvSiteAAfterShot.camIntact).toBe(false);
    expect(cctvSiteAAfterShot.propIntact).toBe(false);

    // Verify P1-2 ([1]/[2] slot-swap ammo persistence — no infinite ammo/reload exploit),
    // P1-3 (dead SIGNAL LOST CCTV cannot scan/red-ping),
    // P1-4 + P1-5 (deployable_shield Havok collider + downward-aim clearance >= 1.15m),
    // P1-1 + P1-4 Audio (standard explosive destroys deployable_shield AND routes audio from blast origin, NOT player eye!),
    // and P1-2 Traps (chest-height laser mine triggers when crossing beam, Claymore does NOT trigger from behind)!
    const pass7IntegrityAudit = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      const ammoAfterShot = api.getWeaponState().ammoInMag;
      api.equipWeaponSlot('primary'); // no-op re-press
      const ammoAfterSameSlot = api.getWeaponState().ammoInMag;
      api.equipWeaponSlot('secondary');
      api.equipWeaponSlot('primary');
      const ammoAfterRoundTrip = api.getWeaponState().ammoInMag;

      api.setCameraFeedMode('cctv');
      api.selectCameraById('cctv_site_a_breach');
      const deadCamScan = api.performIntelScan();
      api.setCameraFeedMode('fps');

      // P1-5: Aim straight DOWN (-1.45 rad pitch) and deploy shield -> MUST still spawn >= 1.15m ahead horizontally!
      api.selectOperator('stimpack', 'mp5_k', 'deployable_shield');
      api.teleportFoot(7.0, 0.02, -24.5, 0, -1.45);
      api.useSecondaryGadget();
      const deployableShield = api.getDeployedGadgets().find((g) => g.kind === 'deployable_shield');
      const shieldHorizDistFromFeet = deployableShield
        ? Math.hypot(deployableShield.position[0] - 7.0, deployableShield.position[2] - -24.5)
        : 0;

      // P1-1 & P1-4 Audio: Throw Impact Grenade from 3.5m away at the deployable shield -> MUST destroy shield & route blast audio from shield origin!
      api.teleportFoot(7.0, 0.02, -21.0, Math.PI, 0);
      api.aimAtWorldPoint(deployableShield?.position[0] ?? 7.0, 0.5, deployableShield?.position[2] ?? -25.75);
      api.throwImpact(22);

      return {
        ammoAfterShot,
        ammoAfterSameSlot,
        ammoAfterRoundTrip,
        deadCamScan,
        deployableShieldCollider: Boolean(deployableShield?.hasPhysicsCollider),
        shieldHorizDistFromFeet: Number(shieldHorizDistFromFeet.toFixed(2)),
        shieldId: deployableShield?.id ?? '',
      };
    });
    await waitFrames(page, 18);
    const pass8BlastAndTrapAudit = await page.evaluate((shieldId) => {
      const api = window.__SUPERSTRIKE__!;
      const shieldAfterBlast = api.getDeployedGadgets().find((g) => g.id === shieldId);
      const lastBlastEv = api.getPortalAudioState().lastEvent;
      const eyeNow = api.getPlayerState().eyePosition;
      const blastSourceDistFromEye = lastBlastEv
        ? Math.hypot(
            lastBlastEv.sourcePos[0] - eyeNow.x,
            lastBlastEv.sourcePos[1] - eyeNow.y,
            lastBlastEv.sourcePos[2] - eyeNow.z,
          )
        : 0;

      // P1-2 Traps: Mount chest-height Tripwire laser mine (y ~ 1.32m) on west concrete wall facing East (+X), then cross in front as Attacker!
      api.clearDeployedGadgets();
      api.selectOperator('tripwire', 'vector_45', 'impact');
      api.teleportFoot(6.0, 0.02, -24.0, Math.PI * 0.5, 0);
      api.aimAtWorldPoint(5.12, 1.32, -24.0);
      api.useSignatureGadget();
      const mountedMine = api.getDeployedGadgets().find((g) => g.kind === 'laser_mine');
      const mineY = mountedMine?.position[1] ?? 0;

      // Switch to Attacker VULCAN and step directly through the 1.32m chest-height laser beam at X = 5.85!
      api.selectOperator('vulcan', 'm4_cqb', 'smoke');
      const hpBeforeMine = api.getMatchState().roster.find((r) => r.isLocalPlayer)?.hp ?? 110;
      api.teleportFoot(5.85, 0.02, -24.0, 0, 0);
      return {
        shieldDestroyedByImpact: Boolean(shieldAfterBlast?.destroyed),
        blastSourceDistFromEye: Number(blastSourceDistFromEye.toFixed(2)),
        mineId: mountedMine?.id ?? '',
        mineY: Number(mineY.toFixed(2)),
        hpBeforeMine,
      };
    }, pass7IntegrityAudit.shieldId);
    await waitFrames(page, 4);
    const pass8MineTriggered = await page.evaluate(({ mineId, hpBeforeMine }) => {
      const api = window.__SUPERSTRIKE__!;
      const mineNow = api.getDeployedGadgets().find((g) => g.id === mineId);
      const hpAfterMine = api.getMatchState().roster.find((r) => r.isLocalPlayer)?.hp ?? 110;
      api.clearDeployedGadgets();
      return {
        mineTriggered: Boolean(mineNow?.destroyed),
        tookDamage: hpAfterMine < hpBeforeMine,
        hpAfterMine,
      };
    }, { mineId: pass8BlastAndTrapAudit.mineId, hpBeforeMine: pass8BlastAndTrapAudit.hpBeforeMine });

    expect(pass7IntegrityAudit.ammoAfterShot).toBeLessThan(31);
    expect(pass7IntegrityAudit.ammoAfterSameSlot).toBe(pass7IntegrityAudit.ammoAfterShot);
    expect(pass7IntegrityAudit.ammoAfterRoundTrip).toBe(pass7IntegrityAudit.ammoAfterShot);
    expect(pass7IntegrityAudit.deadCamScan.spottedIds).toHaveLength(0);
    expect(pass7IntegrityAudit.deadCamScan.discoveredSites).toHaveLength(0);
    expect(pass7IntegrityAudit.deployableShieldCollider).toBe(true);
    expect(pass7IntegrityAudit.shieldHorizDistFromFeet).toBeGreaterThanOrEqual(1.15);
    expect(pass8BlastAndTrapAudit.shieldDestroyedByImpact).toBe(true);
    expect(pass8BlastAndTrapAudit.blastSourceDistFromEye).toBeGreaterThan(1.0);
    expect(pass8BlastAndTrapAudit.mineY).toBeGreaterThan(1.12);
    expect(pass8MineTriggered.mineTriggered).toBe(true);
    expect(pass8MineTriggered.tookDamage).toBe(true);

    // Pass 9 P1-3: Destroying an actively piloted Recon Drone via blast during Action Phase MUST restore FPS camera & controls cleanly!
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.teleportDrone(7.0, 0.14, -24.5, 0);
      api.teleportFoot(7.0, 0.02, -21.0, Math.PI, 0);
      api.aimAtWorldPoint(7.0, 0.18, -24.5);
      api.throwImpact(14);
      api.setCameraFeedMode('drone');
    });
    await waitFrames(page, 22);
    const pass9DroneBlastRecovery = await page.evaluate(() => ({
      intel: window.__SUPERSTRIKE__!.getIntelState(),
      matchPhase: window.__SUPERSTRIKE__!.getMatchState().phase,
    }));
    expect(pass9DroneBlastRecovery.intel.droneAlive).toBe(false);
    expect(pass9DroneBlastRecovery.intel.mode).toBe('fps');

    // Pass 9 P0-1: Explosive blast elimination MUST register in match killfeed & mark enemy roster pip dead!
    const pass9BlastElimAudit = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.selectOperator('hammer', 'ak_tac', 'frag');
      api.teleportFoot(9.45, 0.02, -24.0, -Math.PI * 0.5, 0);
      api.aimAtWorldPoint(11.30, 0.85, -24.0);
      api.useSignatureGadget();
      api.useSignatureGadget();
      const matchSnap = api.getMatchState();
      const vertDummy = api.getDummyStates().find((d) => d.id === 'dummy_vertical_1f');
      const blastKillEntry = matchSnap.killfeed.find(
        (k) => k.killer === 'HAMMER' && k.weaponName === 'BREACH LAUNCHER',
      );
      const deadDefRoster = matchSnap.roster.filter((r) => r.team === 'defender' && !r.alive).length;
      // Restore VULCAN M4-CQB for the 1P ADS Killcam sequence
      api.selectOperator('vulcan', 'm4_cqb', 'smoke');
      return {
        vertDummyAlive: Boolean(vertDummy?.alive),
        blastKillEntry: blastKillEntry ?? null,
        deadDefRoster,
      };
    });
    expect(pass9BlastElimAudit.vertDummyAlive).toBe(false);
    expect(pass9BlastElimAudit.blastKillEntry).not.toBeNull();
    expect(pass9BlastElimAudit.blastKillEntry?.victim).toBe('WRAITH');
    expect(pass9BlastElimAudit.deadDefRoster).toBeGreaterThanOrEqual(1);

    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.teleportFoot(6.45, 0.02, -21.0, -Math.PI * 0.5, 0);
      api.aimAtWorldPoint(10.45, 1.48, -21.0);
      api.setAds(true);
    });
    await waitFrames(page, 34);
    await page.evaluate(() => window.__SUPERSTRIKE__!.setTrigger(true));
    await waitFrames(page, 3);
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.setTrigger(false);
      api.setAds(false);
      // Also switch to secondary right before round ends to test P1-3 between-round primary slot reset!
      api.equipWeaponSlot('secondary');
      // Only add synthetic elimination if live shot didn't already log the final elimination into the killfeed
      if (api.getMatchState().killfeed.length === 0) {
        api.recordEliminationNow({
          killerCallsign: 'VULCAN',
          killerTeam: 'attacker',
          victimCallsign: 'ARGUS',
          victimTeam: 'defender',
          assistCallsign: 'HAMMER',
          weaponName: 'M4-CQB',
          headshot: true,
          wallbang: true,
          distanceM: 4.1,
        });
      }
      api.concludeRoundNow('attacker', 'DEFENDERS ELIMINATED');
    });
    await waitFrames(page, 8);
    const killcamSnap = await page.evaluate(() => ({
      match: window.__SUPERSTRIKE__!.getMatchState(),
      killcam: window.__SUPERSTRIKE__!.getKillcamState(),
      intel: window.__SUPERSTRIKE__!.getIntelState(),
      viewmodelFovRad: window.__SUPERSTRIKE__!.getViewmodelFovRad(),
    }));
    expect(killcamSnap.match.phase).toBe('round_end_killcam');
    expect(killcamSnap.killcam.active).toBe(true);
    expect(killcamSnap.killcam.sampleRateHz).toBe(15);
    expect(killcamSnap.killcam.recordedFrameCount).toBeGreaterThanOrEqual(24);
    expect(killcamSnap.killcam.durationSec).toBeLessThanOrEqual(3.5);
    expect(killcamSnap.killcam.currentAdsAlpha).toBeGreaterThan(0.7);
    // True 1P ADS viewmodel FOV (~42 deg = 0.733 rad) rather than hipfire 56 deg (0.977 rad)!
    expect(killcamSnap.viewmodelFovRad).toBeLessThan(0.80);
    expect(killcamSnap.killcam.metadata?.victimTargetId).toBe('dummy_wallbang');
    // Canonical identity match: Drone spotted dummy_wallbang as ARGUS -> Killcam & Killfeed MUST match ARGUS!
    expect(killcamSnap.killcam.metadata?.victimCallsign).toBe('ARGUS');
    expect(killcamSnap.intel.mode).toBe('killcam');
    expect(killcamSnap.match.killfeed.every((k) => !k.victim.includes('DUMMY'))).toBe(true);
    // All 5 defenders must be marked dead when round ends via DEFENDERS ELIMINATED
    expect(killcamSnap.match.roster.filter((r) => r.team === 'defender' && r.alive)).toHaveLength(0);
    await page.screenshot({ path: path.join(AUDIT_DIR, '09-end-of-round-killcam.png') });

    // Wait past killcam durationSec -> verify freeze-frame hold keeps Killcam overlay active & camera locked until phase ends!
    await page.waitForFunction(
      () => {
        const kc = window.__SUPERSTRIKE__!.getKillcamState();
        return kc.progress >= 1.0 || window.__SUPERSTRIKE__!.getMatchState().phase !== 'round_end_killcam';
      },
      { timeout: 15_000 },
    );
    const killcamHoldCheck = await page.evaluate(() => ({
      phase: window.__SUPERSTRIKE__!.getMatchState().phase,
      killcam: window.__SUPERSTRIKE__!.getKillcamState(),
      intelMode: window.__SUPERSTRIKE__!.getIntelState().mode,
      overlayVisible: document.getElementById('hud-killcam-overlay')?.classList.contains('active') ?? false,
    }));
    if (killcamHoldCheck.phase === 'round_end_killcam') {
      expect(killcamHoldCheck.killcam.active).toBe(true);
      expect(killcamHoldCheck.killcam.progress).toBe(1);
      expect(killcamHoldCheck.intelMode).toBe('killcam');
      expect(killcamHoldCheck.overlayVisible).toBe(true);
    }

    // Advance to Round 2 -> VERIFY FULL BETWEEN-ROUND DESTRUCTION, ACOUSTIC PORTAL, AMMO & PRIMARY SLOT RESET!
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      if (api.getMatchState().phase === 'round_end_killcam') {
        api.skipMatchPhase(); // -> R2 operator_select
      }
      api.confirmOperatorReady(); // -> R2 prep (triggers full world + primary slot reset!)
    });
    await waitFrames(page, 4);
    const round2ResetCheck = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      const d = api.getDestructionState();
      const breachWall = d.softWalls.find((w) => w.id === 'soft_wall_breach');
      const audioReset = api.testPortalPropagation([11.0, 1.2, -21.0], [6.8, 1.5, -21.0], 36);
      const wep = api.getWeaponState();
      const intelCameraFovRad = api.getIntelCameraFovRad();
      return {
        breachWall,
        audioReset,
        weaponId: wep.weaponId,
        ammoInMag: wep.ammoInMag,
        magCapacity: wep.magCapacity,
        intelCameraFovRad,
      };
    });
    expect(round2ResetCheck.breachWall?.intactDrywallRatio).toBe(1);
    expect(round2ResetCheck.breachWall?.walkableBreach).toBe(false);
    expect(round2ResetCheck.breachWall?.reinforced).toBe(false);
    expect(round2ResetCheck.audioReset.lowpassCutoffHz).toBeLessThan(5500);
    // Must restore primary firearm (m4_cqb) instead of carrying over [2] sidearm (p226_tac)!
    expect(round2ResetCheck.weaponId).toBe('m4_cqb');
    expect(round2ResetCheck.ammoInMag).toBeGreaterThanOrEqual(round2ResetCheck.magCapacity);
    // Pass 10 P1-1: Round 2 Prep Recon Drone FOV MUST reset cleanly to 72 deg (~1.2566 rad), NOT stay stuck at ~46 deg post-Killcam!
    expect(round2ResetCheck.intelCameraFovRad).toBeGreaterThan(1.23);
    expect(round2ResetCheck.intelCameraFovRad).toBeLessThan(1.28);

    // Pass 10 P1-2 & P1-3: CIPHER C4 works inside own friendly RF Jammer; TRIPWIRE rejects mid-air sky mount; open-air C4 drops cleanly to floor!
    const pass10GadgetPlacementAudit = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.skipMatchPhase(); // -> R2 action
      api.selectOperator('tripwire', 'vector_45', 'nitro_cell');
      api.teleportFoot(0.0, 0.02, 4.0, 0, 0.05); // Aim horizontally down open 45m range lane (>10m to any surface)
      const chargesBeforeSkyMine = api.getGadgetState().signatureCharges;
      const skyMineRes = api.useSignatureGadget();
      const chargesAfterSkyMine = api.getGadgetState().signatureCharges;

      // Open-air Nitro Cell throw down >10m lane -> MUST drop physically onto floor (Y < 0.35), never float at eye height!
      const openAirC4Plant = api.useSecondaryGadget();
      const openAirC4 = api.getDeployedGadgets().find((g) => g.id === openAirC4Plant.detail);
      const openAirC4Y = openAirC4?.position[1] ?? 99;
      api.clearDeployedGadgets();

      // CIPHER deploys friendly RF Signal Jammer + plants Nitro Cell right beside it -> C4 MUST detonate cleanly (NOT self-jammed)!
      api.selectOperator('cipher', 'mp5_k', 'nitro_cell');
      api.teleportFoot(0.0, 0.02, 2.0, 0, -0.4);
      const jammerPlaced = api.useSignatureGadget();
      const c4Planted = api.useSecondaryGadget();
      const c4Detonated = api.useSecondaryGadget();
      api.clearDeployedGadgets();

      // Restore Round 2 local Attacker VULCAN before completing R2
      api.selectOperator('vulcan', 'm4_cqb', 'smoke');
      return {
        skyMineRes,
        chargesBeforeSkyMine,
        chargesAfterSkyMine,
        openAirC4Y: Number(openAirC4Y.toFixed(2)),
        jammerPlaced,
        c4Planted,
        c4Detonated,
      };
    });
    expect(pass10GadgetPlacementAudit.skyMineRes.ok).toBe(false);
    expect(pass10GadgetPlacementAudit.skyMineRes.action).toBe('no_surface');
    expect(pass10GadgetPlacementAudit.chargesAfterSkyMine).toBe(pass10GadgetPlacementAudit.chargesBeforeSkyMine);
    expect(pass10GadgetPlacementAudit.openAirC4Y).toBeLessThan(0.35);
    expect(pass10GadgetPlacementAudit.c4Planted.action).toBe('nitro_planted');
    expect(pass10GadgetPlacementAudit.c4Detonated.ok).toBe(true);
    expect(pass10GadgetPlacementAudit.c4Detonated.action).toBe('nitro_detonated');

    // Complete Rounds 2 & 3 -> Halftime SIDE SWAP banner!
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.recordEliminationNow({
        killerCallsign: 'CIPHER',
        killerTeam: 'defender',
        victimCallsign: 'STATIC',
        victimTeam: 'attacker',
        assistCallsign: 'ARGUS',
        weaponName: 'MP5-K',
        headshot: false,
      });
      api.recordEliminationNow({
        killerCallsign: 'VOLT',
        killerTeam: 'defender',
        victimCallsign: 'VULCAN',
        victimTeam: 'attacker',
        weaponName: 'MP7-SD',
        headshot: true,
      });
      api.concludeRoundNow('defender', 'DEFUSER DISABLED');

      api.skipMatchPhase(); // -> R3 operator_select
      api.confirmOperatorReady(); // -> R3 prep
      api.skipMatchPhase(); // -> R3 action
      api.recordEliminationNow({
        killerCallsign: 'VULCAN',
        killerTeam: 'attacker',
        victimCallsign: 'TRIPWIRE',
        victimTeam: 'defender',
        assistCallsign: 'PULSEWAVE',
        weaponName: 'M4-CQB',
        headshot: true,
      });
      api.recordEliminationNow({
        killerCallsign: 'FLASHPOINT',
        killerTeam: 'attacker',
        victimCallsign: 'WRAITH',
        victimTeam: 'defender',
        weaponName: 'AK-TAC',
        headshot: false,
      });
      api.concludeRoundNow('attacker', 'DEFUSER COMPLETE');
      api.skipMatchPhase(); // -> SIDE SWAP!
    });
    await waitFrames(page, 3);
    const sideSwapSnap = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState());
    expect(sideSwapSnap.phase).toBe('side_swap');
    expect(sideSwapSnap.sidesSwapped).toBe(true);
    expect(sideSwapSnap.localPlayerTeam).toBe('defender');
    await page.screenshot({ path: path.join(AUDIT_DIR, '10-side-swap-banner.png') });

    // Round 4 Prep (local player is now DEFENDER!):
    // Verify Defender keybind isolation ([7] Drone BLOCKED, [8] Cams ALLOWED) AND real [F] Wall Reinforcement!
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.skipMatchPhase(); // -> R4 operator_select
      api.confirmOperatorReady(); // -> R4 prep (local player is DEFENDER!)
      api.teleportFoot(9.95, 0.02, -21.0, Math.PI * 0.5, 0);
      api.aimAtWorldPoint(8.80, 1.35, -21.0);
    });
    await waitFrames(page, 4);

    // Defender pressing [7] Drone MUST stay in FPS; contextual prompt MUST show [F] REINFORCE WALL!
    await page.keyboard.press('Digit7');
    await waitFrames(page, 2);
    const defenderPreReinforce = await page.evaluate(() => ({
      intelMode: window.__SUPERSTRIKE__!.getIntelState().mode,
      reinfBefore: window.__SUPERSTRIKE__!.getGadgetState().reinforcementsRemaining,
      promptText: document.getElementById('hud-action-prompt')?.textContent ?? '',
    }));
    expect(defenderPreReinforce.intelMode).toBe('fps');
    expect(defenderPreReinforce.reinfBefore).toBe(2);
    expect(defenderPreReinforce.promptText).toContain('[F] REINFORCE WALL');

    // Press real keyboard KeyF to deploy metallic reinforcement onto soft_wall_breach!
    await page.keyboard.press('KeyF');
    await waitFrames(page, 4);
    const defenderPostReinforce = await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      const wall = api.getDestructionState().softWalls.find((w) => w.id === 'soft_wall_breach');
      return {
        reinfAfter: api.getGadgetState().reinforcementsRemaining,
        wallReinforced: Boolean(wall?.reinforced),
      };
    });
    expect(defenderPostReinforce.reinfAfter).toBe(1);
    expect(defenderPostReinforce.wallReinforced).toBe(true);

    // Complete Rounds 4 & 5 -> verify Round 5 cleanly resets soft_wall_breach back to unreinforced, then MATCH VICTORY!
    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.skipMatchPhase(); // -> R4 action
      api.recordEliminationNow({
        killerCallsign: 'CIPHER',
        killerTeam: 'defender',
        victimCallsign: 'VULCAN',
        victimTeam: 'attacker',
        assistCallsign: 'VOLT',
        weaponName: 'MP5-K',
        headshot: true,
      });
      api.concludeRoundNow('defender', 'TIME EXPIRED');

      api.skipMatchPhase(); // -> R5 operator_select
      api.confirmOperatorReady(); // -> R5 prep (resets soft_wall_breach reinforcement!)
    });
    await waitFrames(page, 3);
    const round5ResetWall = await page.evaluate(() =>
      window.__SUPERSTRIKE__!.getDestructionState().softWalls.find((w) => w.id === 'soft_wall_breach'),
    );
    expect(round5ResetWall?.reinforced).toBe(false);
    expect(round5ResetWall?.intactDrywallRatio).toBe(1);

    await page.evaluate(() => {
      const api = window.__SUPERSTRIKE__!;
      api.skipMatchPhase(); // -> R5 action
      api.recordEliminationNow({
        killerCallsign: 'CIPHER',
        killerTeam: 'defender',
        victimCallsign: 'HAMMER',
        victimTeam: 'attacker',
        assistCallsign: 'TRIPWIRE',
        weaponName: 'MP5-K',
        headshot: true,
      });
      api.recordEliminationNow({
        killerCallsign: 'VOLT',
        killerTeam: 'defender',
        victimCallsign: 'FLASHPOINT',
        victimTeam: 'attacker',
        weaponName: 'MP7-SD',
        headshot: false,
      });
      api.concludeRoundNow('defender', 'ATTACKERS ELIMINATED');
      api.skipMatchPhase(); // -> MATCH VICTORY!
    });
    await waitFrames(page, 3);
    const victorySnap = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState());
    expect(victorySnap.phase).toBe('match_victory');
    expect(victorySnap.matchWinner).toBe('defender');
    expect(victorySnap.defenderScore).toBe(4);
    const localEndRow = victorySnap.roster.find((r) => r.isLocalPlayer);
    expect(localEndRow?.kills).toBeGreaterThanOrEqual(3);
    // P0 check: Match Victory modal is open, Pointer Lock is released, and both action buttons are clickable!
    const victoryModalCheck = await page.evaluate(() => ({
      backdropOpen: document.getElementById('ui-match-event-backdrop')?.classList.contains('open') ?? false,
      pointerLocked: Boolean(document.pointerLockElement),
      playAgainVisible: Boolean(document.getElementById('ui-victory-rematch')),
      returnRangeVisible: Boolean(document.getElementById('ui-victory-range')),
    }));
    expect(victoryModalCheck.backdropOpen).toBe(true);
    expect(victoryModalCheck.pointerLocked).toBe(false);
    expect(victoryModalCheck.playAgainVisible).toBe(true);
    expect(victoryModalCheck.returnRangeVisible).toBe(true);
    await page.screenshot({ path: path.join(AUDIT_DIR, '11-match-victory-scoreboard.png') });

    // Collect final engine telemetry after full M4 loop (click RETURN TO FIRING RANGE directly!)
    await page.click('#ui-victory-range');
    await waitFrames(page, 6);
    const finalTelemetry = await page.evaluate(() => window.__SUPERSTRIKE__!.getTelemetry());

    const report = {
      milestone: 'M4',
      pass: 10,
      consoleErrors,
      consoleWarnings,
      pageErrors,
      externalRequests,
      rosterCount: rosterIds.length,
      opModal720Check,
      sandboxSecondaryAfter,
      matchAttachSelect,
      prepDroneLockedMode,
      jammedStaticSubText: jammedIntel.staticSubText,
      voltTeamCheck: banditSetup.voltTeamCheck,
      drone2fY: Number(drone2fY.toFixed(2)),
      droneLosDiscovery: intelAfterScan.discoveredSites,
      counterplayAudit,
      aegisCombatLock,
      aegisCollapsedHipSettled,
      aegisCollapsedAds,
      aegisZeroChargeSync,
      cctvSiteAAfterShot,
      pass7IntegrityAudit,
      pass8BlastAndTrapAudit,
      pass8MineTriggered,
      pass9DroneBlastRecovery,
      pass9BlastElimAudit,
      pass10GadgetPlacementAudit,
      victoryModalCheck,
      attackerIsolationCheck,
      midRoundDrawerLock,
      finalBreachAudit,
      killcamHoldCheck,
      killcamViewmodelFovRad: killcamSnap.viewmodelFovRad,
      round2ResetCheck,
      defenderPreReinforce,
      defenderPostReinforce,
      portalAudioBeforeBreach: audioBeforeBreach,
      portalAudioAfterBreach: audioAfterBreach.prop,
      portalAudioTelemetry: audioAfterBreach.state,
      killcamSnap: killcamSnap.killcam,
      sideSwapSummary: {
        sidesSwapped: sideSwapSnap.sidesSwapped,
        localPlayerTeam: sideSwapSnap.localPlayerTeam,
        attackerScore: sideSwapSnap.attackerScore,
        defenderScore: sideSwapSnap.defenderScore,
      },
      matchVictorySummary: {
        matchWinner: victorySnap.matchWinner,
        attackerScore: victorySnap.attackerScore,
        defenderScore: victorySnap.defenderScore,
        historyLength: victorySnap.history.length,
        localPlayerKda: localEndRow ? `${localEndRow.kills}/${localEndRow.deaths}/${localEndRow.assists}` : '0/0/0',
      },
      finalTelemetry,
    };

    fs.writeFileSync(path.join(AUDIT_DIR, 'm4-telemetry.json'), JSON.stringify(report, null, 2));

    expect(consoleErrors).toEqual([]);
    expect(consoleWarnings).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
    expect(finalTelemetry.nanTransformCount).toBe(0);
    expect(finalTelemetry.rightHanded).toBe(true);
    expect(finalTelemetry.frameGraphActive).toBe(true);
    expect(finalTelemetry.drawCalls).toBeLessThanOrEqual(220);
  });
});
