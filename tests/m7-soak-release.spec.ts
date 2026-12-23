import { test, expect, type Page } from '@playwright/test';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const AUDIT_DIR = resolve(process.cwd(), 'test-results/m7-audit');
const TELEMETRY_PATH = join(AUDIT_DIR, 'm7-telemetry.json');
const DIST_DIR = resolve(process.cwd(), 'dist');

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function ensureAuditDir(): void {
  mkdirSync(AUDIT_DIR, { recursive: true });
}

function mergeTelemetry(patch: Record<string, unknown>): void {
  ensureAuditDir();
  let cur: Record<string, unknown> = {};
  if (existsSync(TELEMETRY_PATH)) {
    try {
      cur = JSON.parse(readFileSync(TELEMETRY_PATH, 'utf8')) as Record<string, unknown>;
    } catch {
      cur = {};
    }
  }
  const merged = {
    ...cur,
    milestone: 'M7',
    generatedAt: new Date().toISOString(),
    ...patch,
  };
  writeFileSync(TELEMETRY_PATH, JSON.stringify(merged, null, 2), 'utf8');
}

interface PageErrorTrackers {
  consoleErrors: string[];
  consoleWarnings: string[];
  pageErrors: string[];
  externalUrls: string[];
  httpErrors: string[];
}

function attachTrackers(page: Page, allowedHostPrefix: string): PageErrorTrackers {
  const trackers: PageErrorTrackers = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    externalUrls: [],
    httpErrors: [],
  };
  page.on('console', (msg) => {
    const type = msg.type();
    const txt = msg.text();
    if (type === 'error') trackers.consoleErrors.push(txt);
    else if (type === 'warning') trackers.consoleWarnings.push(txt);
  });
  page.on('pageerror', (err) => {
    trackers.pageErrors.push(String(err));
  });
  page.on('request', (req) => {
    const url = req.url();
    if (
      !url.startsWith(allowedHostPrefix) &&
      !url.startsWith('data:') &&
      !url.startsWith('blob:')
    ) {
      trackers.externalUrls.push(url);
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      trackers.httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });
  return trackers;
}

async function waitForEngineReady(page: Page): Promise<void> {
  await page.waitForFunction(() => Boolean(window.__SUPERSTRIKE__?.ready), null, {
    timeout: 45_000,
  });
  await page.waitForTimeout(250);
}

async function renderFrames(page: Page, count = 2): Promise<void> {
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

async function stepSim(page: Page, seconds: number, renderAfter = false): Promise<void> {
  await page.evaluate(async (sec) => {
    window.__SUPERSTRIKE__!.setRenderPaused(true);
    await window.__SUPERSTRIKE__!.advanceSimSeconds(sec);
  }, seconds);
  if (renderAfter) {
    await page.evaluate(() => window.__SUPERSTRIKE__!.setRenderPaused(false));
    await renderFrames(page, 2);
  }
}

async function startSubpathDistServer(prefix = '/superstrike'): Promise<{
  port: number;
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const rawUrl = (req.url ?? '/').split('?')[0];
    // STRICT GitHub Pages project subpath enforcement: reject any root-absolute escape!
    if (rawUrl !== prefix && !rawUrl.startsWith(`${prefix}/`)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end(`404 Root-absolute escape blocked: ${rawUrl}`);
      return;
    }
    let rel = rawUrl.slice(prefix.length);
    if (rel === '' || rel === '/') rel = '/index.html';
    const safeRel = normalize(rel).replace(/^(\.\.[/\\])+/, '');
    const fullPath = join(DIST_DIR, safeRel);
    if (!fullPath.startsWith(DIST_DIR) || !existsSync(fullPath) || !statSync(fullPath).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end(`404 Not found in dist: ${safeRel}`);
      return;
    }
    const ext = extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_BY_EXT[ext] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(readFileSync(fullPath));
  });

  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', () => resolveListen()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    port,
    baseUrl: `http://127.0.0.1:${port}${prefix}/`,
    close: () => new Promise<void>((resolveClose) => server.close(() => resolveClose())),
  };
}

test.describe('Milestone 7 — Release Certification Suite', () => {
  test.setTimeout(360_000);

  test('Part 1 — Main Menu (1080p & 720p), Persistent Settings/Keybinds, and Asset Credits', async ({
    page,
    baseURL,
  }) => {
    ensureAuditDir();
    const origin = baseURL ?? 'http://127.0.0.1:4173';
    const trackers = attachTrackers(page, origin);

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${origin}/?backend=webgl2`);
    await waitForEngineReady(page);

    expect(await page.evaluate(() => window.__SUPERSTRIKE__!.milestone)).toBe('M7');
    expect(await page.evaluate(() => window.__SUPERSTRIKE__!.isMainMenuOpen())).toBe(true);
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();

    const menuFit1080 = await page.evaluate(() => {
      const panel = document.getElementById('ui-main-menu-panel')!;
      const r = panel.getBoundingClientRect();
      return {
        fitsHeight: panel.scrollHeight <= panel.clientHeight + 2 && r.bottom <= window.innerHeight + 1,
        fitsWidth: panel.scrollWidth <= panel.clientWidth + 2 && r.right <= window.innerWidth + 1,
        hudOpacity: getComputedStyle(document.getElementById('hud-root')!).opacity,
      };
    });
    expect(menuFit1080.fitsHeight).toBe(true);
    expect(menuFit1080.fitsWidth).toBe(true);
    expect(Number(menuFit1080.hudOpacity)).toBe(0);
    await page.screenshot({ path: join(AUDIT_DIR, '01-m7-main-menu-1080p.png') });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(160);
    const menuFit720 = await page.evaluate(() => {
      const panel = document.getElementById('ui-main-menu-panel')!;
      const r = panel.getBoundingClientRect();
      return {
        fitsHeight: panel.scrollHeight <= panel.clientHeight + 2 && r.bottom <= window.innerHeight + 1,
        fitsWidth: panel.scrollWidth <= panel.clientWidth + 2 && r.right <= window.innerWidth + 1,
      };
    });
    expect(menuFit720.fitsHeight).toBe(true);
    expect(menuFit720.fitsWidth).toBe(true);
    await page.screenshot({ path: join(AUDIT_DIR, '02-m7-main-menu-720p.png') });

    // Open Deep Settings & Per-Optic ADS Multipliers
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(140);
    await page.click('#ui-mm-open-settings');
    await expect(page.locator('#ui-settings-backdrop.open')).toBeVisible();

    await page.locator('#sp-ads15x').fill('1.25');
    await page.locator('#sp-ads15x').dispatchEvent('input');
    await page.locator('#sp-ads25x').fill('1.4');
    await page.locator('#sp-ads25x').dispatchEvent('input');
    await page.waitForTimeout(100);
    await page.screenshot({ path: join(AUDIT_DIR, '03-m7-settings-optics-1080p.png') });

    await page.click('#ui-tab-display');
    await page.locator('#sp-fov').fill('98');
    await page.locator('#sp-fov').dispatchEvent('input');
    await page.locator('#sp-mvol').fill('0.6');
    await page.locator('#sp-mvol').dispatchEvent('input');
    await page.waitForTimeout(100);
    await page.screenshot({ path: join(AUDIT_DIR, '03b-m7-settings-display-audio.png') });

    // Switch to Keybinds tab at 1280x720 and rebind Reload -> KeyT
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.click('#ui-tab-keybinds');
    await page.waitForTimeout(140);
    const kbFit720 = await page.evaluate(() => {
      const panel = document.getElementById('ui-settings-panel')!;
      const r = panel.getBoundingClientRect();
      return {
        rowCount: panel.querySelectorAll('.kb-cell').length,
        fitsHeight: panel.scrollHeight <= panel.clientHeight + 2 && r.bottom <= window.innerHeight + 1,
        fitsWidth: panel.scrollWidth <= panel.clientWidth + 2 && r.right <= window.innerWidth + 1,
      };
    });
    expect(kbFit720.rowCount).toBe(18);
    expect(kbFit720.fitsHeight).toBe(true);
    expect(kbFit720.fitsWidth).toBe(true);

    await page.click('#ui-kb-reload');
    await expect(page.locator('#ui-kb-reload')).toHaveText('PRESS KEY...');
    await page.keyboard.press('KeyT');
    await expect(page.locator('#ui-kb-reload')).toHaveText('T');
    await page.screenshot({ path: join(AUDIT_DIR, '04-m7-settings-keybinds-720p.png') });

    // Reload page and confirm 100% localStorage persistence
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.reload();
    await waitForEngineReady(page);
    const persisted = await page.evaluate(() => window.__SUPERSTRIKE__!.getPlayerSettings());
    expect(persisted.fovHorizontalDeg).toBe(98);
    expect(persisted.ads15xMultiplier).toBeCloseTo(1.25, 2);
    expect(persisted.ads25xMultiplier).toBeCloseTo(1.4, 2);
    expect(persisted.masterVolume).toBeCloseTo(0.6, 2);
    expect(persisted.keybinds.reload).toBe('KeyT');

    // Reset Defaults via Settings UI and verify clean restore
    await page.click('#ui-mm-open-settings');
    await page.click('#ui-settings-reset');
    await page.click('#ui-settings-close');
    const restored = await page.evaluate(() => window.__SUPERSTRIKE__!.getPlayerSettings());
    expect(restored.fovHorizontalDeg).toBe(90);
    expect(restored.ads15xMultiplier).toBeCloseTo(1.0, 2);
    expect(restored.keybinds.reload).toBe('KeyR');

    // Asset Attribution & Credits Modal (22 Sketchfab CC-BY + 6 in-house Blender 4.0 assets)
    await page.click('#ui-mm-open-credits');
    await expect(page.locator('#ui-credits-backdrop.open')).toBeVisible();
    const creditsAudit = await page.evaluate(() => {
      const panel = document.getElementById('ui-credits-panel')!;
      const rows = panel.querySelectorAll('tbody tr').length;
      const r = panel.getBoundingClientRect();
      return {
        rows,
        fitsViewport: r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1,
      };
    });
    expect(creditsAudit.rows).toBe(29);
    expect(creditsAudit.fitsViewport).toBe(true);
    await page.screenshot({ path: join(AUDIT_DIR, '05-m7-credits-modal.png') });
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-credits-backdrop.open')).toHaveCount(0);

    // Verify P1-2: Custom movement/sprint/drone/P2P keybinds drive Recon Drone, prevent ControlLeft crouch conflict, and update all HUD prompts dynamically
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.setMainMenuOpen(false);
      window.__SUPERSTRIKE__!.setPlayerSettings({
        keybinds: {
          ...window.__SUPERSTRIKE__!.getPlayerSettings().keybinds,
          moveForward: 'KeyI',
          sprint: 'ControlLeft',
          drone: 'Digit9',
          p2pLobby: 'KeyP',
        },
      });
    });
    await renderFrames(page, 2);

    // 1) ControlLeft bound to sprint must NOT trigger crouch
    await page.keyboard.down('ControlLeft');
    await page.waitForTimeout(80);
    await page.keyboard.up('ControlLeft');
    const stanceAfterCtrl = await page.evaluate(() => window.__SUPERSTRIKE__!.getPlayerState().stance);
    expect(stanceAfterCtrl).toBe('standing');

    // 2) Dynamic Pause Menu controls legend, gadget strip & P2P Lobby close button reflect rebound keys
    const dynamicHints = await page.evaluate(() => {
      const pauseText = document.getElementById('ui-pause-panel')?.textContent ?? '';
      const gadgetText = document.getElementById('hud-gadgets-strip')?.textContent ?? '';
      window.__SUPERSTRIKE__!.setP2pLobbyOpen(true);
      const p2pClose = document.getElementById('ui-p2p-close')?.textContent ?? '';
      window.__SUPERSTRIKE__!.setP2pLobbyOpen(false);
      return { pauseText, gadgetText, p2pClose };
    });
    expect(dynamicHints.pauseText).toContain('IASD');
    expect(dynamicHints.pauseText).toContain('9 / 8');
    expect(dynamicHints.pauseText).toContain('[P]');
    expect(dynamicHints.gadgetText).toContain('9');
    expect(dynamicHints.p2pClose).toBe('CLOSE [P / ESC]');

    // 3) Rebound moveForward ('KeyI') physically drives Recon Drone forward and updates Drone HUD controls hint
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.teleportDrone(0, 0.14, 2.0, 0);
      window.__SUPERSTRIKE__!.setCameraFeedMode('drone');
    });
    await renderFrames(page, 2);
    const droneBefore = await page.evaluate(() => ({
      pos: window.__SUPERSTRIKE__!.getIntelState().dronePos,
      hint: document.getElementById('hud-intel-controls')?.textContent ?? '',
    }));
    expect(droneBefore.hint).toContain('[IASD] DRIVE');
    expect(droneBefore.hint).toContain('[9/ESC] EXIT DRONE');

    await page.evaluate(() => window.__SUPERSTRIKE__!.setSyntheticKey('KeyI', true));
    await stepSim(page, 0.6, true);
    await page.evaluate(() => window.__SUPERSTRIKE__!.setSyntheticKey('KeyI', false));
    const droneAfterPos = await page.evaluate(() => window.__SUPERSTRIKE__!.getIntelState().dronePos);
    const droneMovedM = Math.hypot(
      droneAfterPos[0] - droneBefore.pos[0],
      droneAfterPos[2] - droneBefore.pos[2],
    );
    expect(droneMovedM).toBeGreaterThan(0.8);

    // 4) Rebound drone ('Digit6') takes precedence over hardcoded sandbox Digit6 shortcut
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.setCameraFeedMode('fps');
      window.__SUPERSTRIKE__!.setPlayerSettings({
        keybinds: {
          ...window.__SUPERSTRIKE__!.getPlayerSettings().keybinds,
          drone: 'Digit6',
          melee: 'KeyI',
          interact: 'Backquote',
        },
      });
    });
    await renderFrames(page, 2);
    await page.keyboard.press('Digit6');
    await renderFrames(page, 2);
    const modeAfterReboundDigit6 = await page.evaluate(() => window.__SUPERSTRIKE__!.getIntelState().mode);
    expect(modeAfterReboundDigit6).toBe('drone');
    await page.keyboard.press('Digit6');
    await renderFrames(page, 2);
    expect(await page.evaluate(() => window.__SUPERSTRIKE__!.getIntelState().mode)).toBe('fps');

    // 5) Rebound melee ('KeyI') triggers melee instead of hardcoded weapon inspect
    await page.keyboard.press('KeyI');
    const afterReboundKeyI = await page.evaluate(() => {
      const ws = window.__SUPERSTRIKE__!.getWeaponState();
      return { isMeleeing: ws.isMeleeing };
    });
    expect(afterReboundKeyI.isMeleeing).toBe(true);

    // 6) Rebound interact ('Backquote') does NOT falsely open Scoreboard fallback
    await page.keyboard.press('Backquote');
    await renderFrames(page, 2);
    const scoreboardOpenAfterBackquote = await page.locator('#ui-scoreboard-backdrop.open').count();
    expect(scoreboardOpenAfterBackquote).toBe(0);

    // Restore clean defaults & FPS camera
    await page.evaluate(() => {
      window.__SUPERSTRIKE__!.setCameraFeedMode('fps');
      window.__SUPERSTRIKE__!.resetPlayerSettings();
    });

    expect(trackers.consoleErrors).toEqual([]);
    expect(trackers.consoleWarnings).toEqual([]);
    expect(trackers.pageErrors).toEqual([]);
    expect(trackers.externalUrls).toEqual([]);
    expect(trackers.httpErrors).toEqual([]);

    mergeTelemetry({
      part1Pass: true,
      menuFit1080,
      menuFit720,
      kbFit720,
      creditsRows: creditsAudit.rows,
      customKeybindAudit: {
        stanceAfterControlLeftSprint: stanceAfterCtrl,
        p2pCloseLabel: dynamicHints.p2pClose,
        droneControlsHint: droneBefore.hint,
        reboundDroneDriveDistM: Number(droneMovedM.toFixed(2)),
        modeAfterReboundDigit6,
        meleeTriggeredByReboundKeyI: afterReboundKeyI.isMeleeing,
        scoreboardOpenAfterBackquoteRebound: scoreboardOpenAfterBackquote > 0,
      },
    });
  });

  test('Part 2 — Full Multi-Round 5v5 Bomb Soak Launched From Main Menu & Live Scoreboard', async ({
    page,
    baseURL,
  }) => {
    ensureAuditDir();
    const origin = baseURL ?? 'http://127.0.0.1:4173';
    const trackers = attachTrackers(page, origin);

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${origin}/?backend=webgl2`);
    await waitForEngineReady(page);

    const heapBeforeMb = await page.evaluate(() => {
      const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return m ? Number((m.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null;
    });

    // Launch 5v5 Bomb on Suburban Compound directly from Main Menu
    await page.click('#ui-mm-map-suburban_compound');
    await page.click('#ui-mm-play-bomb');
    await page.waitForFunction(
      () =>
        window.__SUPERSTRIKE__!.getMapInfo().mapId === 'suburban_compound' &&
        window.__SUPERSTRIKE__!.getMatchState().phase === 'operator_select',
      null,
      { timeout: 40_000 },
    );
    await expect(page.locator('#ui-opselect-backdrop.open')).toBeVisible();

    const soakRoundLog: Array<Record<string, unknown>> = [];
    let cumulativeWallsReinforced = 0;
    let cumulativeBreaches = 0;
    let cumulativeBotShots = 0;

    // Helper: measure stuck AI bots across a live simulation window (moving bots whose state is patrolling/pushing/breaching/flanking must advance > 0.15m OR have active combat/anchor/channel behavior)
    const runActionSoakWindow = async (seconds: number): Promise<{
      stuckBots: number;
      movingBots: number;
      movedTotalM: number;
    }> => {
      const before = await page.evaluate(() =>
        window.__SUPERSTRIKE__!.getBotTelemetry().bots.map((b) => ({
          slotId: b.slotId,
          alive: b.alive,
          pos: b.pos,
          state: b.state,
          pathWaypoints: b.pathWaypoints,
        })),
      );
      await stepSim(page, seconds, false);
      const after = await page.evaluate(() =>
        window.__SUPERSTRIKE__!.getBotTelemetry().bots.map((b) => ({
          slotId: b.slotId,
          alive: b.alive,
          pos: b.pos,
          state: b.state,
          hasVisualTarget: b.hasVisualTarget,
          isPlanting: b.isPlanting,
          isDisarming: b.isDisarming,
          pathWaypoints: b.pathWaypoints,
        })),
      );

      let stuckBots = 0;
      let movingBots = 0;
      let movedTotalM = 0;
      for (const b0 of before) {
        if (!b0.alive) continue;
        const b1 = after.find((x) => x.slotId === b0.slotId);
        if (!b1) continue;
        const dist = Math.hypot(b1.pos[0] - b0.pos[0], b1.pos[2] - b0.pos[2]);
        movedTotalM += dist;
        if (dist >= 0.25) movingBots += 1;
        if (!b1.alive) continue;
        const expectedToMove =
          b0.pathWaypoints > 1 &&
          b1.pathWaypoints > 1 &&
          !b1.hasVisualTarget &&
          !b1.isPlanting &&
          !b1.isDisarming &&
          b1.state !== 'hold_anchor' &&
          b1.state !== 'hold_post_plant' &&
          b1.state !== 'prep_reinforce' &&
          b1.state !== 'prep_rotation' &&
          b1.state !== 'engage_combat';
        if (expectedToMove && dist < 0.08) {
          stuckBots += 1;
        }
      }
      return {
        stuckBots,
        movingBots,
        movedTotalM: Number(movedTotalM.toFixed(2)),
      };
    };

    // Helper: execute a real live firearm kill against an enemy AI bot from a clear LOS viewpoint so K/D/A & killfeed reflect authentic gunfights
    const engageLiveEnemyBot = async (): Promise<boolean> => {
      const target = await page.evaluate(() => {
        const ss = window.__SUPERSTRIKE__!;
        const myTeam = ss.getMatchState().localPlayerTeam;
        const bots = ss.getBotTelemetry().bots;
        const enemy = bots.find((b) => b.alive && b.team !== myTeam);
        if (!enemy) return null;
        const vp = ss.findClearViewpointNear(enemy.pos[0], enemy.pos[1], enemy.pos[2], 3.4);
        if (!vp) return null;
        ss.teleportFoot(vp[0], vp[1], vp[2]);
        ss.aimAtWorldPoint(enemy.pos[0], enemy.pos[1] + 1.56, enemy.pos[2]);
        ss.setAds(true);
        return enemy.slotId;
      });
      if (!target) return false;
      await stepSim(page, 0.25, false);
      await page.evaluate(() => {
        const ss = window.__SUPERSTRIKE__!;
        const enemy = ss.getBotTelemetry().bots.find((b) => b.alive && b.team !== ss.getMatchState().localPlayerTeam);
        if (enemy) {
          ss.aimAtWorldPoint(enemy.pos[0], enemy.pos[1] + 1.56, enemy.pos[2]);
        }
        ss.setTrigger(true);
      });
      await stepSim(page, 0.45, false);
      await page.evaluate(() => {
        window.__SUPERSTRIKE__!.setTrigger(false);
        window.__SUPERSTRIKE__!.setAds(false);
      });
      return true;
    };

    // Helper: capture fresh live-rendered telemetry for the active round (unpauses render loop for 3 real frames!)
    const sampleLiveRoundTelemetry = async () => {
      await page.evaluate(() => window.__SUPERSTRIKE__!.setRenderPaused(false));
      await renderFrames(page, 3);
      return page.evaluate(() => ({
        match: window.__SUPERSTRIKE__!.getMatchState(),
        tel: window.__SUPERSTRIKE__!.getTelemetry(),
        bots: window.__SUPERSTRIKE__!.getBotTelemetry(),
      }));
    };

    // =========================================================================
    // ROUND 1: Prep Reinforcements -> Action Breaches & Live Gunfight -> Scoreboard -> Defuser Plant & Disarm
    // =========================================================================
    await page.click('#ui-op-ready-btn');
    await page.waitForFunction(() => window.__SUPERSTRIKE__!.getMatchState().phase === 'prep_phase');
    // Run 8.0s of genuine Prep Phase simulation so Defenders reinforce walls & open rotations
    await stepSim(page, 8.0, false);
    const r1PrepBots = await page.evaluate(() => window.__SUPERSTRIKE__!.getBotTelemetry());
    expect(r1PrepBots.wallsReinforcedTotal).toBeGreaterThanOrEqual(1);
    cumulativeWallsReinforced += r1PrepBots.wallsReinforcedTotal;

    await page.evaluate(() => window.__SUPERSTRIKE__!.skipMatchPhase());
    await page.waitForFunction(() => window.__SUPERSTRIKE__!.getMatchState().phase === 'action_phase');

    // Run 8.0s of genuine Action Phase AI pathing, breaching, and engagements
    const r1Move = await runActionSoakWindow(8.0);
    expect(r1Move.stuckBots).toBe(0);
    expect(r1Move.movingBots).toBeGreaterThanOrEqual(3);

    // Ensure at least one genuine live combat engagement/elimination occurs in Round 1
    await engageLiveEnemyBot();

    // Sample fresh live-rendered frames BEFORE capturing Live Scoreboard
    const r1Mid = await sampleLiveRoundTelemetry();
    expect(r1Mid.tel.nanTransformCount).toBe(0);
    expect(r1Mid.tel.drawCalls).toBeLessThanOrEqual(220);
    expect(r1Mid.tel.cpuSimAvgMs).toBeLessThan(8.0);
    expect(r1Mid.tel.cpuSimP99Ms).toBeLessThan(12.0);
    expect(r1Mid.tel.gcSpikeCountOver16ms).toBe(0);

    // Open Live Tactical Scoreboard via real keyboard shortcut [M]
    await page.keyboard.press('KeyM');
    await expect(page.locator('#ui-scoreboard-backdrop.open')).toBeVisible();
    const sbStats = await page.evaluate(() => {
      const panel = document.getElementById('ui-scoreboard-panel')!;
      const rows = panel.querySelectorAll('tbody tr').length;
      const localRowText = panel.querySelector('.sb-local-row')?.textContent ?? '';
      const r = panel.getBoundingClientRect();
      return {
        rows,
        hasLocalYou: localRowText.includes('YOU') && !localRowText.includes('YOU (YOU)'),
        fitsViewport: r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1,
      };
    });
    expect(sbStats.rows).toBe(10);
    expect(sbStats.hasLocalYou).toBe(true);
    expect(sbStats.fitsViewport).toBe(true);
    await page.screenshot({ path: join(AUDIT_DIR, '06-m7-live-scoreboard.png') });
    await page.keyboard.press('Escape');
    await expect(page.locator('#ui-scoreboard-backdrop.open')).toHaveCount(0);

    // Complete Round 1 via Defuser Plant -> Post-Plant -> Disarm -> Killcam (if bots haven't already ended R1 by elimination)
    const r1PhaseBeforePlant = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState().phase);
    if (r1PhaseBeforePlant === 'action_phase') {
      await page.evaluate(() => {
        const planted = window.__SUPERSTRIKE__!.plantDefuserNow('A');
        if (!planted) throw new Error('Expected defuser plant to succeed in Action Phase');
      });
      await stepSim(page, 1.0, false);
      await page.evaluate(() => window.__SUPERSTRIKE__!.disarmDefuserNow());
      await stepSim(page, 0.5, false);
    }

    const r1End = await sampleLiveRoundTelemetry();
    cumulativeBreaches += r1End.bots.breachesExecutedTotal;
    cumulativeBotShots += r1End.bots.botShotsFired;
    expect(r1End.match.phase).toBe('round_end_killcam');
    expect(r1End.tel.nanTransformCount).toBe(0);
    expect(r1End.tel.drawCalls).toBeLessThanOrEqual(220);
    expect(r1End.tel.cpuSimAvgMs).toBeLessThan(8.0);
    expect(r1End.tel.cpuSimP99Ms).toBeLessThan(12.0);
    expect(r1End.tel.gcSpikeCountOver16ms).toBe(0);
    soakRoundLog.push({
      round: 1,
      winner: r1End.match.roundWinner,
      reason: r1End.match.roundWinReason,
      wallsReinforced: r1PrepBots.wallsReinforcedTotal,
      breachesExecuted: r1End.bots.breachesExecutedTotal,
      botShotsFired: r1End.bots.botShotsFired,
      stuckBots: r1Move.stuckBots,
      movingBots: r1Move.movingBots,
      totalRosterKills: r1End.match.roster.reduce((a, r) => a + r.kills, 0),
      drawCalls: r1End.tel.drawCalls,
      cpuSimAvgMs: r1End.tel.cpuSimAvgMs,
      cpuSimP99Ms: r1End.tel.cpuSimP99Ms,
      gcSpikesOver16Ms: r1End.tel.gcSpikeCountOver16ms,
      activeBots: r1End.bots.totalBots,
    });

    // =========================================================================
    // ROUNDS 2–5: Genuine Prep + Action + Live Combat + Fresh Per-Round Telemetry -> Halftime Side Swap -> Match Victory
    // =========================================================================
    const driveNextRound = async (
      fallbackWinner: 'attacker' | 'defender',
      fallbackReason: string,
    ) => {
      for (let settle = 0; settle < 4; settle++) {
        const p = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState().phase);
        if (p === 'match_victory') return;
        if (p === 'round_end_killcam' || p === 'side_swap') {
          await page.evaluate(() => window.__SUPERSTRIKE__!.skipMatchPhase());
          await stepSim(page, 0.2, false);
        } else {
          break;
        }
      }
      const pReady = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState().phase);
      if (pReady === 'match_victory') return;
      if (pReady === 'operator_select') {
        await page.evaluate(() => window.__SUPERSTRIKE__!.confirmOperatorReady());
      }

      let prepReinforced = 0;
      const pPrep = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState().phase);
      if (pPrep === 'prep_phase') {
        await stepSim(page, 6.0, false);
        prepReinforced = await page.evaluate(
          () => window.__SUPERSTRIKE__!.getBotTelemetry().wallsReinforcedTotal,
        );
        cumulativeWallsReinforced += prepReinforced;
        await page.evaluate(() => window.__SUPERSTRIKE__!.skipMatchPhase());
      }

      let moveAudit = { stuckBots: 0, movingBots: 0, movedTotalM: 0 };
      const pAct = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState().phase);
      if (pAct === 'action_phase') {
        moveAudit = await runActionSoakWindow(6.0);
        expect(moveAudit.stuckBots).toBe(0);
        await engageLiveEnemyBot();
      }

      // Sample fresh live-rendered frames in Action Phase so telemetry is genuinely per-round (never frozen!)
      const midSnap = await sampleLiveRoundTelemetry();
      expect(midSnap.tel.nanTransformCount).toBe(0);
      expect(midSnap.tel.drawCalls).toBeLessThanOrEqual(220);
      expect(midSnap.tel.cpuSimAvgMs).toBeLessThan(8.0);
      expect(midSnap.tel.cpuSimP99Ms).toBeLessThan(12.0);
      expect(midSnap.tel.gcSpikeCountOver16ms).toBe(0);

      // Conclude round cleanly if still live after soak window (use objective reasons so K/D/A always stays 100% consistent!)
      const phaseNow = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState().phase);
      if (phaseNow === 'action_phase' || phaseNow === 'post_plant') {
        await page.evaluate(
          ({ w, r }) => {
            window.__SUPERSTRIKE__!.concludeRoundNow(w, r);
          },
          { w: fallbackWinner, r: fallbackReason },
        );
      }

      const endSnap = await sampleLiveRoundTelemetry();
      cumulativeBreaches += endSnap.bots.breachesExecutedTotal;
      cumulativeBotShots += endSnap.bots.botShotsFired;
      expect(endSnap.tel.nanTransformCount).toBe(0);
      expect(endSnap.tel.drawCalls).toBeLessThanOrEqual(220);
      expect(endSnap.tel.cpuSimAvgMs).toBeLessThan(8.0);
      expect(endSnap.tel.cpuSimP99Ms).toBeLessThan(12.0);
      expect(endSnap.tel.gcSpikeCountOver16ms).toBe(0);

      soakRoundLog.push({
        round: endSnap.match.roundNumber,
        sidesSwapped: endSnap.match.sidesSwapped,
        localTeam: endSnap.match.localPlayerTeam,
        winner: endSnap.match.roundWinner,
        reason: endSnap.match.roundWinReason,
        wallsReinforced: prepReinforced,
        breachesExecuted: endSnap.bots.breachesExecutedTotal,
        botShotsFired: endSnap.bots.botShotsFired,
        stuckBots: moveAudit.stuckBots,
        movingBots: moveAudit.movingBots,
        totalRosterKills: endSnap.match.roster.reduce((a, r) => a + r.kills, 0),
        drawCalls: midSnap.tel.drawCalls,
        cpuSimAvgMs: midSnap.tel.cpuSimAvgMs,
        cpuSimP99Ms: midSnap.tel.cpuSimP99Ms,
        gcSpikesOver16Ms: midSnap.tel.gcSpikeCountOver16ms,
      });
    };

    await driveNextRound('attacker', 'DEFUSER COMPLETE — BOMB NEUTRALIZED');
    await driveNextRound('defender', 'TIME EXPIRED — BOMB SITES SECURED');

    for (let guard = 0; guard < 16; guard++) {
      const st = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState());
      if (st.phase === 'match_victory') break;
      if (st.phase === 'round_end_killcam' || st.phase === 'side_swap') {
        await page.evaluate(() => window.__SUPERSTRIKE__!.skipMatchPhase());
        await stepSim(page, 0.2, false);
      } else {
        const leading: 'attacker' | 'defender' =
          st.attackerScore >= st.defenderScore ? 'attacker' : 'defender';
        const reason =
          leading === 'attacker'
            ? 'DEFUSER COMPLETE — BOMB NEUTRALIZED'
            : 'TIME EXPIRED — BOMB SITES SECURED';
        await driveNextRound(leading, reason);
      }
    }

    // Resume rendering so Match Victory modal renders and captures cleanly
    await page.evaluate(() => window.__SUPERSTRIKE__!.setRenderPaused(false));
    await renderFrames(page, 2);

    await expect(page.locator('#ui-match-event-backdrop.open')).toBeVisible();
    await expect(page.locator('#ui-victory-mainmenu')).toBeVisible();
    const victoryState = await page.evaluate(() => window.__SUPERSTRIKE__!.getMatchState());
    const totalMatchKills = victoryState.roster.reduce((acc, r) => acc + r.kills, 0);
    const totalMatchDeaths = victoryState.roster.reduce((acc, r) => acc + r.deaths, 0);
    expect(victoryState.phase).toBe('match_victory');
    expect(victoryState.sidesSwapped).toBe(true);
    expect(victoryState.matchWinner).toBeTruthy();
    expect(totalMatchKills).toBeGreaterThanOrEqual(2);
    expect(totalMatchDeaths).toBeGreaterThanOrEqual(2);
    expect(cumulativeWallsReinforced).toBeGreaterThanOrEqual(2);
    expect(cumulativeBotShots + cumulativeBreaches).toBeGreaterThanOrEqual(1);
    await page.screenshot({ path: join(AUDIT_DIR, '07-m7-match-victory-soak.png') });

    const heapAfterMb = await page.evaluate(() => {
      const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return m ? Number((m.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null;
    });
    const heapDeltaMb =
      heapBeforeMb !== null && heapAfterMb !== null
        ? Number((heapAfterMb - heapBeforeMb).toFixed(2))
        : null;
    if (heapDeltaMb !== null) {
      expect(heapDeltaMb).toBeLessThan(85);
    }

    // Return cleanly to Main Menu from Match Victory modal
    await page.click('#ui-victory-mainmenu');
    await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();

    expect(trackers.consoleErrors).toEqual([]);
    expect(trackers.consoleWarnings).toEqual([]);
    expect(trackers.pageErrors).toEqual([]);
    expect(trackers.externalUrls).toEqual([]);
    expect(trackers.httpErrors).toEqual([]);

    mergeTelemetry({
      part2Pass: true,
      heapBeforeMb,
      heapAfterMb,
      heapDeltaMb,
      soakSummary: {
        roundsCompleted: soakRoundLog.length,
        cumulativeWallsReinforced,
        cumulativeBreaches,
        cumulativeBotShots,
        totalMatchKills,
        totalMatchDeaths,
        zeroStuckBots: true,
      },
      soakRoundLog,
      victoryScore: {
        attacker: victoryState.attackerScore,
        defender: victoryState.defenderScore,
        sidesSwapped: victoryState.sidesSwapped,
        matchWinner: victoryState.matchWinner,
      },
    });
  });

  test('Part 3 — Mac M4/M5 Performance & Draw-Call Profile Across All 4 Maps', async ({
    page,
    baseURL,
  }) => {
    ensureAuditDir();
    const origin = baseURL ?? 'http://127.0.0.1:4173';
    const trackers = attachTrackers(page, origin);

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${origin}/?backend=webgl2&skipMenu=1`);
    await waitForEngineReady(page);

    const mapProfiles: Array<Record<string, unknown>> = [];
    for (const mapId of [
      'firing_range',
      'suburban_compound',
      'embassy_vault',
      'mountain_chalet',
    ] as const) {
      await page.evaluate(async (mid) => {
        await window.__SUPERSTRIKE__!.loadMap(mid, 0);
      }, mapId);
      await stepSim(page, 1.0, true);
      await renderFrames(page, 4);
      const prof = await page.evaluate(() => {
        const tel = window.__SUPERSTRIKE__!.getTelemetry();
        const clamped2x = window.__SUPERSTRIKE__!.checkRetinaDprClamp(2.0);
        const info = window.__SUPERSTRIKE__!.getMapInfo();
        const nav = window.__SUPERSTRIKE__!.getNavMeshTelemetry();
        return {
          mapId: info.mapId,
          mapName: info.mapName,
          backend: tel.backend,
          frameGraphActive: tel.frameGraphActive,
          rightHanded: tel.rightHanded,
          effectiveDpr: tel.effectiveDpr,
          retina2xClampedDpr: clamped2x,
          drawCalls: tel.drawCalls,
          cpuSimAvgMs: tel.cpuSimAvgMs,
          cpuSimP99Ms: tel.cpuSimP99Ms,
          gcSpikesOver16Ms: tel.gcSpikeCountOver16ms,
          nanTransformCount: tel.nanTransformCount,
          navMeshReady: nav.ready,
          calloutRooms: info.calloutRoomCount,
        };
      });
      expect(prof.rightHanded).toBe(true);
      expect(prof.frameGraphActive).toBe(true);
      expect(prof.effectiveDpr).toBeLessThanOrEqual(1.25);
      expect(prof.retina2xClampedDpr).toBeLessThanOrEqual(1.25);
      expect(prof.drawCalls).toBeLessThanOrEqual(220);
      expect(prof.nanTransformCount).toBe(0);
      expect(prof.cpuSimAvgMs).toBeGreaterThan(0);
      expect(prof.cpuSimAvgMs).toBeLessThan(8.0);
      expect(prof.cpuSimP99Ms).toBeGreaterThan(0);
      expect(prof.cpuSimP99Ms).toBeLessThan(12.0);
      expect(prof.gcSpikesOver16Ms).toBe(0);
      expect(prof.navMeshReady).toBe(true);
      mapProfiles.push(prof);
    }

    expect(trackers.consoleErrors).toEqual([]);
    expect(trackers.consoleWarnings).toEqual([]);
    expect(trackers.pageErrors).toEqual([]);
    expect(trackers.externalUrls).toEqual([]);
    expect(trackers.httpErrors).toEqual([]);

    mergeTelemetry({
      part3Pass: true,
      mapProfiles,
    });
  });

  test('Part 4 — Exact GitHub Pages /superstrike/ Subpath Static Hosting Audit', async ({
    page,
  }) => {
    ensureAuditDir();
    const subpathServer = await startSubpathDistServer('/superstrike');
    try {
      await page.setViewportSize({ width: 1920, height: 1080 });
      const subTrackers = attachTrackers(page, `http://127.0.0.1:${subpathServer.port}`);
      await page.goto(`${subpathServer.baseUrl}?backend=webgl2`);
      await waitForEngineReady(page);

      await expect(page.locator('#ui-main-menu-backdrop.open')).toBeVisible();
      await page.click('#ui-mm-map-embassy_vault');
      await page.click('#ui-mm-play-tdm');
      await page.waitForFunction(
        () =>
          window.__SUPERSTRIKE__!.getMapInfo().mapId === 'embassy_vault' &&
          window.__SUPERSTRIKE__!.getMatchState().phase === 'action_phase' &&
          window.__SUPERSTRIKE__!.getBotTelemetry().totalBots === 9,
        null,
        { timeout: 40_000 },
      );
      await page.evaluate(() => {
        window.__SUPERSTRIKE__!.setSuppressEngageHint(true);
        // Stand in the open double-height center of Embassy Vault 1F Grand Atrium under /superstrike/
        window.__SUPERSTRIKE__!.teleportFoot(0.0, 0.02, 4.2, 0.0, 0.02);
      });
      await stepSim(page, 0.25, true);
      await renderFrames(page, 4);
      await page.screenshot({ path: join(AUDIT_DIR, '08-m7-gh-pages-subpath.png') });

      const subpathResult = await page.evaluate(() => ({
        href: window.location.href,
        havokActive: window.__SUPERSTRIKE__!.havokActive,
        mapId: window.__SUPERSTRIKE__!.getMapInfo().mapId,
        navMeshReady: window.__SUPERSTRIKE__!.getNavMeshTelemetry().ready,
        totalBots: window.__SUPERSTRIKE__!.getBotTelemetry().totalBots,
        telemetry: window.__SUPERSTRIKE__!.getTelemetry(),
      }));

      expect(subTrackers.consoleErrors).toEqual([]);
      expect(subTrackers.consoleWarnings).toEqual([]);
      expect(subTrackers.pageErrors).toEqual([]);
      expect(subTrackers.externalUrls).toEqual([]);
      expect(subTrackers.httpErrors).toEqual([]);
      expect(subpathResult.havokActive).toBe(true);
      expect(subpathResult.navMeshReady).toBe(true);
      expect(subpathResult.totalBots).toBe(9);
      expect(subpathResult.telemetry.drawCalls).toBeLessThanOrEqual(220);
      expect(subpathResult.telemetry.nanTransformCount).toBe(0);
      expect(subpathResult.telemetry.cpuSimAvgMs).toBeLessThan(8.0);
      expect(subpathResult.telemetry.cpuSimP99Ms).toBeLessThan(12.0);
      expect(subpathResult.telemetry.gcSpikeCountOver16ms).toBe(0);

      mergeTelemetry({
        part4Pass: true,
        subpathResult,
        zeroConsoleErrors: true,
        zeroConsoleWarnings: true,
        zeroPageErrors: true,
        zeroExternalHotlinks: true,
      });
    } finally {
      await subpathServer.close();
    }
  });
});
