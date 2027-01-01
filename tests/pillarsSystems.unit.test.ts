import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { FinalBulletCutsceneController } from '../src/match/finalKillcam';
import {
  LanDiscoveryService,
  detectClientOs,
  extractSrflxIpFromCandidate,
  normalizeWifiIpKey,
  sanitizeLanGroupCode,
  sanitizeLanUsername,
} from '../src/net/lanDiscovery';
import {
  FIREARM_WEAPON_IDS,
  NATIVE_FOREGRIP_WEAPONS,
  getAfg2MountOffset,
  getMuzzleMountOffset,
  getOpticMountOffset,
  getSidePeqMountOffset,
  getVerticalGripMountOffset,
} from '../src/weapons/weaponData';

class MockBroadcastChannel {
  public static readonly channels = new Map<string, Set<MockBroadcastChannel>>();
  public onmessage: ((ev: { data: unknown }) => void) | null = null;
  public readonly name: string;

  constructor(name: string) {
    this.name = name;
    let set = MockBroadcastChannel.channels.get(name);
    if (!set) {
      set = new Set();
      MockBroadcastChannel.channels.set(name, set);
    }
    set.add(this);
  }

  public postMessage(data: unknown): void {
    const set = MockBroadcastChannel.channels.get(this.name);
    if (!set) return;
    for (const peer of set) {
      if (peer !== this && peer.onmessage) {
        peer.onmessage({ data });
      }
    }
  }

  public close(): void {
    MockBroadcastChannel.channels.get(this.name)?.delete(this);
  }
}

describe('Pillar 3 — Unified 16-Firearm Attachment Alignment Offsets', () => {
  it('provides finite, bounded optic, grip, PEQ, and muzzle mount offsets for all 16 firearms', () => {
    expect(FIREARM_WEAPON_IDS.length).toBe(16);
    for (const wid of FIREARM_WEAPON_IDS) {
      const opt = getOpticMountOffset(wid);
      const vg = getVerticalGripMountOffset(wid);
      const afg = getAfg2MountOffset(wid);
      const peq = getSidePeqMountOffset(wid);
      const muz = getMuzzleMountOffset(wid);

      for (const vec of [opt, vg, afg, muz]) {
        expect(Number.isFinite(vec.y)).toBe(true);
        expect(Number.isFinite(vec.z)).toBe(true);
        expect(Math.abs(vec.y)).toBeLessThan(0.25);
        expect(Math.abs(vec.z)).toBeLessThan(0.35);
      }
      expect(Number.isFinite(peq.x)).toBe(true);
      expect(Number.isFinite(peq.y)).toBe(true);
      expect(Number.isFinite(peq.z)).toBe(true);
      expect(Math.abs(peq.x)).toBeLessThan(0.25);
    }
    // Weapons with molded native foregrips skip duplicate grip attachments
    expect(NATIVE_FOREGRIP_WEAPONS.has('sasg_auto')).toBe(true);
    expect(NATIVE_FOREGRIP_WEAPONS.has('vector_45')).toBe(true);
    expect(NATIVE_FOREGRIP_WEAPONS.has('mp7_sd')).toBe(true);
    expect(NATIVE_FOREGRIP_WEAPONS.has('awm_338')).toBe(true);
  });
});

describe('Pillar 4 — Slow-Motion Final Kill Bullet-Cam Cutscene Controller', () => {
  it('plays Win & Loss slow-mo trajectories, fires impact & completion callbacks, and supports skip()', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;

    const ctrl = new FinalBulletCutsceneController(scene);
    expect(ctrl.getPrewarmableMeshes().length).toBeGreaterThanOrEqual(16);
    expect(ctrl.isPlaying()).toBe(false);

    // 1. Victory cutscene full playback
    const onImpactWin = vi.fn();
    const onCompleteWin = vi.fn();
    ctrl.start(
      {
        isVictory: true,
        outcomeLabel: 'VICTORY',
        shot: {
          muzzlePos: [0, 1.55, 0],
          hitPos: [0, 1.62, -14],
          shooterCallsign: 'YOU',
          shooterTeam: 'attacker',
          victimCallsign: 'VIPER',
          victimTeam: 'defender',
          weaponId: 'm4_cqb',
          weaponName: 'M4-CQB',
          headshot: true,
          wallbang: false,
          isMelee: false,
          distanceM: 14,
          timestampMs: 1000,
        },
      },
      { onImpact: onImpactWin, onComplete: onCompleteWin },
    );

    expect(ctrl.isPlaying()).toBe(true);
    const midTelemetry = ctrl.getTelemetry();
    expect(midTelemetry.active).toBe(true);
    expect(midTelemetry.isVictory).toBe(true);
    expect(midTelemetry.shooterCallsign).toBe('YOU');
    expect(midTelemetry.victimCallsign).toBe('VIPER');

    // Step across full 3.6s cutscene duration (80 * 0.05s = 4.0s)
    for (let i = 0; i < 85 && ctrl.isPlaying(); i++) {
      ctrl.update(0.05);
    }
    expect(ctrl.isPlaying()).toBe(false);
    expect(onImpactWin).toHaveBeenCalledTimes(1);
    expect(onCompleteWin).toHaveBeenCalledTimes(1);

    // 2. Defeat cutscene + manual skip()
    const onCompleteLoss = vi.fn();
    ctrl.start(
      {
        isVictory: false,
        outcomeLabel: 'DEFEAT',
        shot: {
          muzzlePos: [6, 1.5, -8],
          hitPos: [0, 1.58, 0],
          shooterCallsign: 'VOLT',
          shooterTeam: 'defender',
          victimCallsign: 'YOU',
          victimTeam: 'attacker',
          weaponId: 'mp7_sd',
          weaponName: 'MP7A2',
          headshot: false,
          wallbang: true,
          isMelee: false,
          distanceM: 10,
          timestampMs: 2000,
        },
      },
      { onComplete: onCompleteLoss },
    );

    expect(ctrl.isPlaying()).toBe(true);
    expect(ctrl.getTelemetry().isVictory).toBe(false);
    ctrl.update(0.04);
    ctrl.skip();
    expect(ctrl.isPlaying()).toBe(false);
    expect(onCompleteLoss).toHaveBeenCalledTimes(1);

    ctrl.dispose();
    scene.dispose();
    engine.dispose();
  });
});

describe('Pillar 5 — Same-Wi-Fi LAN Discovery & OS Detection', () => {
  it('accurately detects macOS, Windows, Linux, iOS, iPadOS, Android, and ChromeOS', () => {
    expect(
      detectClientOs({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 }),
    ).toEqual({ id: 'macos', label: 'macOS', shortBadge: 'MAC' });

    expect(
      detectClientOs({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }),
    ).toEqual({ id: 'ipados', label: 'iPadOS', shortBadge: 'IPAD' });

    expect(
      detectClientOs({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', userAgentData: { platform: 'Windows' } }),
    ).toEqual({ id: 'windows', label: 'Windows', shortBadge: 'WIN' });

    expect(
      detectClientOs({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux x86_64' }),
    ).toEqual({ id: 'linux', label: 'Linux', shortBadge: 'LNX' });

    expect(
      detectClientOs({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)' }),
    ).toEqual({ id: 'ios', label: 'iOS', shortBadge: 'IOS' });

    expect(
      detectClientOs({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 10)' }),
    ).toEqual({ id: 'android', label: 'Android', shortBadge: 'AND' });

    expect(
      detectClientOs({ userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)' }),
    ).toEqual({ id: 'chromeos', label: 'ChromeOS', shortBadge: 'CRO' });
  });

  it('sanitizes usernames/groups, parses WebRTC STUN srflx IPs, and normalizes IPv6 /64 prefixes', () => {
    expect(sanitizeLanUsername('  Ghost_99!!  ')).toBe('Ghost_99');
    expect(sanitizeLanUsername('A')).toBe('A');
    expect(sanitizeLanGroupCode('dorm 4b!')).toBe('DORM4B');

    expect(
      extractSrflxIpFromCandidate('candidate:1 1 udp 1686052607 73.162.44.91 54321 typ srflx raddr 0.0.0.0 rport 0'),
    ).toBe('73.162.44.91');
    expect(
      extractSrflxIpFromCandidate('candidate:2 1 udp 2122260223 192.168.1.5 54321 typ host'),
    ).toBeNull();

    expect(normalizeWifiIpKey('73.162.44.91')).toBe('v4:73.162.44.91');
    expect(normalizeWifiIpKey('2601:646:8900:1234:aaaa:1111:2222:3333')).toBe(
      normalizeWifiIpKey('2601:646:8900:1234:bbbb:9999:8888:7777'),
    );
  });

  it('discovers peers with Username, OS, and Hosting status across same-Wi-Fi LAN instances', async () => {
    const origBC = globalThis.BroadcastChannel;
    MockBroadcastChannel.channels.clear();
    (globalThis as unknown as { BroadcastChannel: typeof MockBroadcastChannel }).BroadcastChannel = MockBroadcastChannel;

    try {
      const peerA = new LanDiscoveryService(undefined, {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
      });
      const peerB = new LanDiscoveryService(undefined, {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        userAgentData: { platform: 'Windows' },
      });

      expect(peerA.confirmUsername('x')).toBe(false);
      expect(peerA.confirmUsername('Maverick')).toBe(true);
      expect(peerB.confirmUsername('Valkyrie')).toBe(true);

      // Wait a microtask for async initWifiMeshLayer -> hello broadcast
      await new Promise((r) => setTimeout(r, 25));

      const snapA = peerA.getSnapshot();
      const snapB = peerB.getSnapshot();

      expect(snapA.peers.length).toBe(1);
      expect(snapA.peers[0].username).toBe('Valkyrie');
      expect(snapA.peers[0].osLabel).toBe('Windows');

      expect(snapB.peers.length).toBe(1);
      expect(snapB.peers[0].username).toBe('Maverick');
      expect(snapB.peers[0].osLabel).toBe('macOS');

      // Peer A hosts a LAN match -> Peer B sees hosting roomCode immediately
      peerA.setLocalActivity({
        status: 'hosting',
        roomCode: 'STRK-99AB',
        transport: 'local_webrtc',
        mapId: 'killbox_maze',
        mode: 'tdm',
        playerCount: 1,
        maxPlayers: 10,
      });

      const snapBAfterHost = peerB.getSnapshot();
      expect(snapBAfterHost.peers[0].status).toBe('hosting');
      expect(snapBAfterHost.peers[0].roomCode).toBe('STRK-99AB');
      expect(snapBAfterHost.peers[0].mode).toBe('tdm');

      // Peer A leaves -> Peer B removes them cleanly via 'bye'
      peerA.dispose();
      expect(peerB.getSnapshot().peers.length).toBe(0);
      peerB.dispose();
    } finally {
      (globalThis as unknown as { BroadcastChannel: typeof BroadcastChannel }).BroadcastChannel = origBC;
      MockBroadcastChannel.channels.clear();
    }
  });
});

import {
  COOKIE_NAMES,
  deleteCookie,
  getCookie,
  loadGunOptionsCookie,
  loadPlayerProfileCookie,
  loadUserIdentityCookie,
  recordCompletedMatchToCookie,
  saveGunOptionsCookie,
  saveUserIdentityCookie,
  updatePlayerProfilePreference,
} from '../src/storage/cookieStorage';
import { TacticalRoundManager } from '../src/match/roundManager';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

describe('Cookie Persistence (Usernames, Gun Options, Profile & Career Data)', () => {
  function installMockCookieJar(): () => void {
    const jar = new Map<string, string>();
    const origDoc = (globalThis as { document?: unknown }).document;
    const mockDoc = {
      get cookie(): string {
        return Array.from(jar.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join('; ');
      },
      set cookie(entry: string) {
        const parts = entry.split(';').map((s) => s.trim());
        const eq = parts[0].indexOf('=');
        if (eq <= 0) return;
        const name = parts[0].slice(0, eq);
        const val = parts[0].slice(eq + 1);
        const expired = parts.some((p) => /^Max-Age=0$/i.test(p));
        if (expired) jar.delete(name);
        else jar.set(name, val);
      },
    };
    (globalThis as { document?: unknown }).document = mockDoc;
    return () => {
      (globalThis as { document?: unknown }).document = origDoc;
    };
  }

  it('round-trips usernames, recent usernames, gun loadouts, map/mode preferences, and career stats via document.cookie', () => {
    const restore = installMockCookieJar();
    try {
      // 1. Usernames & LAN group cookie (`ss_user`)
      saveUserIdentityCookie({ username: 'Maverick_Mac', lanGroup: 'DORM4B' });
      saveUserIdentityCookie({ username: 'Ghost_07' });
      const user = loadUserIdentityCookie();
      expect(user.username).toBe('Ghost_07');
      expect(user.lanGroup).toBe('DORM4B');
      expect(user.recentUsernames).toEqual(['Ghost_07', 'Maverick_Mac']);
      expect(getCookie(COOKIE_NAMES.user)).toContain('Ghost_07');

      // 2. Gun options cookie (`ss_guns`)
      const defaults = {
        primary: { weaponId: 'm4_cqb' as const, optic: 'holo' as const, barrel: 'standard' as const, grip: 'none' as const, camo: 'matte_black' as const, reticleColor: 'red' as const },
        secondary: { weaponId: 'p226_tac' as const, optic: 'iron' as const, barrel: 'standard' as const, grip: 'none' as const, camo: 'matte_black' as const, reticleColor: 'red' as const },
        melee: { weaponId: 'knife_karambit' as const, optic: 'iron' as const, barrel: 'standard' as const, grip: 'none' as const, camo: 'matte_black' as const, reticleColor: 'red' as const },
      };
      const savedOk = saveGunOptionsCookie({
        primary: { weaponId: 'ak_tac', optic: 'lpvo_1_6x', barrel: 'suppressor', grip: 'angled_grip', camo: 'desert_fde', reticleColor: 'cyan' },
        secondary: { weaponId: 'deagle_50', optic: 'reflex', barrel: 'muzzle_brake', grip: 'none', camo: 'arctic_digital', reticleColor: 'green' },
        melee: { weaponId: 'knife_butterfly', optic: 'iron', barrel: 'standard', grip: 'none', camo: 'crimson_carbon', reticleColor: 'amber' },
        perWeapon: {
          ak_tac: { optic: 'lpvo_1_6x', barrel: 'suppressor', grip: 'angled_grip', camo: 'desert_fde', reticleColor: 'cyan' },
        },
      });
      expect(savedOk).toBe(true);
      const guns = loadGunOptionsCookie(defaults);
      expect(guns.primary.weaponId).toBe('ak_tac');
      expect(guns.primary.optic).toBe('lpvo_1_6x');
      expect(guns.primary.grip).toBe('angled_grip');
      expect(guns.primary.camo).toBe('desert_fde');
      expect(guns.secondary.weaponId).toBe('deagle_50');
      expect(guns.melee.weaponId).toBe('knife_butterfly');
      expect(guns.perWeapon.ak_tac?.barrel).toBe('suppressor');

      // 3. Player profile & career data cookie (`ss_profile`)
      updatePlayerProfilePreference({ mapId: 'sandstorm_souk', gameMode: 'endless', operatorId: 'volt' });
      recordCompletedMatchToCookie({
        mode: 'endless',
        won: false,
        kills: 28,
        deaths: 1,
        headshots: 11,
        damageDealt: 2800,
        bestStreak: 19,
        endlessWave: 28,
      });
      const prof = loadPlayerProfileCookie();
      expect(prof.mapId).toBe('sandstorm_souk');
      expect(prof.gameMode).toBe('endless');
      expect(prof.operatorId).toBe('volt');
      expect(prof.career.matchesPlayed).toBe(1);
      expect(prof.career.totalKills).toBe(28);
      expect(prof.career.bestEndlessKills).toBe(28);

      deleteCookie(COOKIE_NAMES.user);
      expect(getCookie(COOKIE_NAMES.user)).toBeNull();
    } finally {
      restore();
    }
  });
});

describe('Expanded Enemy Rosters & Unbounded Endless Spawning', () => {
  it('spawns significantly larger enemy rosters in FFA (16 bots), Gun Game (16 bots), TDM (10v10 = 19 bots), and Endless (14+ unbounded)', () => {
    const rm = new TacticalRoundManager();

    rm.startMatch('ffa');
    expect(rm.getSnapshot().roster.length).toBe(17);

    rm.startMatch('gun_game');
    expect(rm.getSnapshot().roster.length).toBe(17);

    rm.startMatch('tdm', { localTeam: 'attacker' });
    const tdmSnap = rm.getSnapshot();
    expect(tdmSnap.roster.length).toBe(20);
    expect(tdmSnap.roster.filter((r) => r.team === 'attacker').length).toBe(10);
    expect(tdmSnap.roster.filter((r) => r.team === 'defender').length).toBe(10);

    // Endless: starts with 14 hostiles and spawns well past 30+ with ZERO limit!
    rm.startMatch('endless');
    const origin = new Vector3(0, 0, 0);
    for (let s = 0; s < 65; s++) {
      rm.update(1.0, origin, false);
    }
    const endlessSnap = rm.getSnapshot();
    expect(endlessSnap.endlessActiveHostiles).toBeGreaterThanOrEqual(32);
    expect(endlessSnap.endlessTotalSpawned).toBeGreaterThanOrEqual(32);
    expect(endlessSnap.phaseBanner).toContain('SURVIVED 0');
    expect(endlessSnap.phaseBanner).not.toContain('WAVE');
  });

  it('enforces Pass 8 invariants: zero HOSTILE WAVE UI text, healthy Nostr relays, non-collidable merged softwall frames, and bounded scoreboard scroll', () => {
    const root = process.cwd();
    const hudSrc = fs.readFileSync(path.join(root, 'src/ui/rangeHud.ts'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(root, 'src/styles/main.css'), 'utf8');
    const lanSrc = fs.readFileSync(path.join(root, 'src/net/lanDiscovery.ts'), 'utf8');
    const p2pSrc = fs.readFileSync(path.join(root, 'src/net/p2pSession.ts'), 'utf8');
    const kitSrc = fs.readFileSync(path.join(root, 'src/maps/mapBuilderKit.ts'), 'utf8');
    const botSrc = fs.readFileSync(path.join(root, 'src/ai/botManager.ts'), 'utf8');

    expect(hudSrc).not.toContain('HOSTILE WAVE');
    expect(hudSrc).toContain('sb-table-scroll');
    expect(cssSrc).toContain('.sb-table-scroll');
    expect(cssSrc).toContain('max-height: calc(100vh - 48px)');

    expect(lanSrc).toContain('relayConfig:');
    expect(lanSrc).not.toContain('overmind.lol');
    expect(p2pSrc).toContain('relayConfig:');
    expect(p2pSrc).not.toContain('overmind.lol');

    expect(kitSrc).toContain('isMergedVisualBatch: true');
    expect(botSrc).toContain('m.getTotalVertices() === 24');
    expect(botSrc).toContain('!m.metadata?.isMergedVisualBatch');
    expect(botSrc).toContain('MAX_VISIBLE_BOT_RIGS');
  });
});


