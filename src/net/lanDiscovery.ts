import { joinRoom, type Room } from 'trystero';
import type { MapId } from '../maps/mapTypes';
import type { GameMode } from '../match/roundManager';
import type { P2pTransportMode } from './p2pSession';
import { loadUserIdentityCookie, saveUserIdentityCookie } from '../storage/cookieStorage';

export type ClientOsId =
  | 'macos'
  | 'windows'
  | 'linux'
  | 'ios'
  | 'ipados'
  | 'android'
  | 'chromeos'
  | 'unknown';

export interface ClientOsInfo {
  id: ClientOsId;
  label: string;
  shortBadge: string;
}

export type LanPeerStatus = 'online' | 'hosting' | 'in_match';

export interface LanPeerInfo {
  peerId: string;
  username: string;
  osId: ClientOsId;
  osLabel: string;
  osBadge: string;
  status: LanPeerStatus;
  roomCode: string | null;
  transport: P2pTransportMode;
  mapId: MapId | null;
  mode: GameMode | null;
  playerCount: number;
  maxPlayers: number;
  sameDevice: boolean;
  lastSeenMs: number;
}

export type LanNetworkMode = 'scanning' | 'wifi_nat' | 'local_lan' | 'custom_group';

export interface LanDiscoverySnapshot {
  active: boolean;
  username: string;
  usernameConfirmed: boolean;
  recentUsernames: string[];
  localPeerId: string;
  localOs: ClientOsInfo;
  networkMode: LanNetworkMode;
  networkBadge: string;
  customGroupCode: string;
  preferredTransport: P2pTransportMode;
  peers: LanPeerInfo[];
  statusMessage: string;
}

interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  userAgentData?: { platform?: string };
}

interface LanWirePayload {
  kind: 'hello' | 'heartbeat' | 'bye';
  peerId: string;
  username: string;
  osId: ClientOsId;
  osLabel: string;
  osBadge: string;
  status: LanPeerStatus;
  roomCode: string | null;
  transport: P2pTransportMode;
  mapId: MapId | null;
  mode: GameMode | null;
  playerCount: number;
  maxPlayers: number;
  groupKey: string;
}

const STORAGE_USERNAME_KEY = 'superstrike.lan.username';
const STORAGE_GROUP_KEY = 'superstrike.lan.group';
const BROADCAST_CHANNEL_NAME = 'superstrike-lan-radar-v1';
const HEARTBEAT_INTERVAL_MS = 1800;
const PEER_STALE_TIMEOUT_MS = 7500;
const STUN_PROBE_TIMEOUT_MS = 1500;

/**
 * Accurately detects the user's Operating System for the Same-Wi-Fi LAN friends roster.
 * Prefers modern `navigator.userAgentData.platform` when available, with full fallback
 * for Safari 26+ (macOS / iOS / iPadOS), Chrome, Edge, Firefox, Android, and ChromeOS.
 */
export function detectClientOs(navOverride?: NavigatorLike): ClientOsInfo {
  const nav: NavigatorLike | undefined =
    navOverride ??
    (typeof navigator !== 'undefined'
      ? (navigator as unknown as NavigatorLike)
      : undefined);

  if (!nav) {
    return { id: 'unknown', label: 'Desktop', shortBadge: 'SYS' };
  }

  const ua = (nav.userAgent ?? '').toLowerCase();
  const plat = (nav.userAgentData?.platform ?? nav.platform ?? '').toLowerCase();
  const touchPts = nav.maxTouchPoints ?? 0;

  if (ua.includes('cros') || plat.includes('chrome os') || plat.includes('chromeos')) {
    return { id: 'chromeos', label: 'ChromeOS', shortBadge: 'CRO' };
  }
  if (ua.includes('android') || plat.includes('android')) {
    return { id: 'android', label: 'Android', shortBadge: 'AND' };
  }
  if (ua.includes('ipad') || ((plat.includes('mac') || ua.includes('macintosh')) && touchPts > 1)) {
    return { id: 'ipados', label: 'iPadOS', shortBadge: 'IPAD' };
  }
  if (ua.includes('iphone') || ua.includes('ipod') || plat.includes('ios')) {
    return { id: 'ios', label: 'iOS', shortBadge: 'IOS' };
  }
  if (plat.includes('mac') || ua.includes('mac os x') || ua.includes('macintosh')) {
    return { id: 'macos', label: 'macOS', shortBadge: 'MAC' };
  }
  if (plat.includes('win') || ua.includes('windows')) {
    return { id: 'windows', label: 'Windows', shortBadge: 'WIN' };
  }
  if (plat.includes('linux') || ua.includes('linux') || ua.includes('x11')) {
    return { id: 'linux', label: 'Linux', shortBadge: 'LNX' };
  }
  return { id: 'unknown', label: 'Desktop', shortBadge: 'SYS' };
}

/**
 * Sanitizes a user-chosen LAN username (2-18 chars, safe tactical characters).
 */
export function sanitizeLanUsername(raw: string): string {
  const cleaned = raw
    .replace(/[^A-Za-z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned;
}

export function sanitizeLanGroupCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 14);
}

/**
 * Extracts a server-reflexive (`typ srflx`) public NAT IP from a WebRTC ICE candidate line.
 * Returns null for host/mDNS/relay candidates.
 */
export function extractSrflxIpFromCandidate(candidateLine: string): string | null {
  if (!candidateLine || !candidateLine.includes(' typ srflx')) return null;
  const parts = candidateLine.trim().split(/\s+/);
  // RFC 5245: candidate:<foundation> <component> <protocol> <priority> <ip> <port> typ <type>
  if (parts.length < 8) return null;
  const ip = parts[4];
  if (!ip || ip.endsWith('.local')) return null;
  if (ip === '0.0.0.0' || ip === '::' || ip === '127.0.0.1') return null;
  return ip;
}

/**
 * Normalizes a Wi-Fi NAT IP into a shared router fingerprint key:
 * - IPv4 addresses are kept verbatim (all devices behind the same Wi-Fi NAT share the same IPv4).
 * - IPv6 addresses are normalized to their /64 LAN prefix (first 4 expanded hextets) so two Macs/PCs
 *   with SLAAC IPv6 addresses on the same Wi-Fi router still match identically!
 */
export function normalizeWifiIpKey(rawIp: string): string {
  const ip = rawIp.trim().toLowerCase();
  if (!ip.includes(':')) {
    return `v4:${ip}`;
  }
  const clean = ip.split('%')[0];
  const halves = clean.split('::');
  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const missing = Math.max(0, 8 - (left.length + right.length));
  const full = [...left, ...Array<string>(missing).fill('0'), ...right]
    .slice(0, 8)
    .map((h) => h.padStart(4, '0'));
  return `v6:${full.slice(0, 4).join(':')}`;
}

async function hashFingerprintHex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const bytes = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const view = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < 8; i++) {
        hex += view[i].toString(16).padStart(2, '0');
      }
      return hex;
    } catch {
      // Fall through to deterministic FNV-1a
    }
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function isLocalhostOrigin(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '[::1]';
}

/**
 * Discovers the shared Wi-Fi router's NAT egress address using zero-HTTP WebRTC STUN ICE gathering.
 * Produces ZERO failed HTTP requests or console errors when offline or inside sandboxed environments.
 */
async function probeWifiNatIp(timeoutMs = STUN_PROBE_TIMEOUT_MS): Promise<string | null> {
  if (typeof RTCPeerConnection === 'undefined') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  return new Promise<string | null>((resolve) => {
    let settled = false;
    let bestIpv4: string | null = null;
    let bestIpv6: string | null = null;
    let pc: RTCPeerConnection | null = null;

    const finish = (): void => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      if (pc) {
        try {
          pc.onicecandidate = null;
          pc.onicegatheringstatechange = null;
          pc.close();
        } catch {
          // ignore close errors
        }
        pc = null;
      }
      resolve(bestIpv4 ?? bestIpv6);
    };

    const timer = globalThis.setTimeout(finish, timeoutMs);

    try {
      pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      });
      pc.createDataChannel('ss-wifi-probe');
      pc.onicecandidate = (ev) => {
        if (!ev.candidate) {
          finish();
          return;
        }
        const ip = extractSrflxIpFromCandidate(ev.candidate.candidate);
        if (ip) {
          if (!ip.includes(':')) {
            bestIpv4 = ip;
            finish(); // IPv4 NAT match is immediately ideal
          } else if (!bestIpv6) {
            bestIpv6 = ip;
          }
        }
      };
      pc.onicegatheringstatechange = () => {
        if (pc?.iceGatheringState === 'complete') {
          finish();
        }
      };
      void pc
        .createOffer()
        .then((offer) => pc?.setLocalDescription(offer))
        .catch(() => finish());
    } catch {
      finish();
    }
  });
}

function makeLanPeerId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = (Date.now() & 0xffff).toString(36);
  return `lan_${ts}_${rand}`;
}

function readStorageSafe(key: string): string {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key) ?? '';
    }
  } catch {
    // Private browsing / sandbox safe
  }
  return '';
}

function writeStorageSafe(key: string, val: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (val) localStorage.setItem(key, val);
      else localStorage.removeItem(key);
    }
  } catch {
    // Private browsing / sandbox safe
  }
}

/**
 * Same-Wi-Fi LAN Discovery Service.
 *
 * Dual-layer zero-backend presence mesh:
 * 1. `BroadcastChannel` (`superstrike-lan-radar-v1`): Instant (<15ms), 100% offline discovery
 *    across tabs/windows on the same machine.
 * 2. WebRTC STUN NAT Fingerprint + Trystero Nostr presence room: Automatically groups all devices
 *    on the same Wi-Fi router (macOS, Windows, Linux, iOS, iPadOS, Android, ChromeOS) into a private
 *    hashed Wi-Fi room so friends see each other's Username, Operating System, and live Host status.
 *
 * Only activates once the user opens the LAN tab AND picks a username — 0 background overhead on boot.
 */
export class LanDiscoveryService {
  private readonly localPeerId = makeLanPeerId();
  private readonly localOs: ClientOsInfo;
  private readonly onChange?: (snap: LanDiscoverySnapshot) => void;

  private username: string;
  private usernameConfirmed = false;
  private customGroupCode: string;
  private active = false;
  private sessionSeq = 0;

  private networkMode: LanNetworkMode = 'local_lan';
  private networkBadge = 'LOCAL WI-FI';
  private activeGroupKey = 'local';
  private preferredTransport: P2pTransportMode = 'local_webrtc';
  private statusMessage = 'PICK A USERNAME TO SCAN YOUR WI-FI';

  // Local player live match/host presence
  private localStatus: LanPeerStatus = 'online';
  private localRoomCode: string | null = null;
  private localRoomTransport: P2pTransportMode = 'local_webrtc';
  private localMapId: MapId | null = null;
  private localMode: GameMode | null = null;
  private localPlayerCount = 1;
  private localMaxPlayers = 10;

  private readonly peers = new Map<string, LanPeerInfo>();
  private bc: BroadcastChannel | null = null;
  private trysteroRoom: Room | null = null;
  private trysteroSendPresence: ((data: string, opts?: { target?: string | string[] | null }) => Promise<void>) | null = null;
  private heartbeatTimer: ReturnType<typeof globalThis.setInterval> | null = null;

  private recentUsernames: string[] = [];

  constructor(onChange?: (snap: LanDiscoverySnapshot) => void, navOverride?: NavigatorLike) {
    this.onChange = onChange;
    this.localOs = detectClientOs(navOverride);
    const saved = loadUserIdentityCookie();
    const legacyName = sanitizeLanUsername(readStorageSafe(STORAGE_USERNAME_KEY));
    const legacyGroup = sanitizeLanGroupCode(readStorageSafe(STORAGE_GROUP_KEY));
    this.username = saved.username || legacyName;
    this.customGroupCode = saved.lanGroup || legacyGroup;
    this.recentUsernames = saved.recentUsernames;
    if (!saved.username && legacyName) {
      const migrated = saveUserIdentityCookie({ username: legacyName, lanGroup: this.customGroupCode });
      this.recentUsernames = migrated.recentUsernames;
    }
  }

  public getLocalPeerId(): string {
    return this.localPeerId;
  }

  public getUsername(): string {
    return this.username;
  }

  public isUsernameConfirmed(): boolean {
    return this.usernameConfirmed;
  }

  public getLocalOs(): ClientOsInfo {
    return this.localOs;
  }

  /**
   * Confirms the player's chosen username on the LAN Username Gate and starts Wi-Fi scanning.
   */
  public confirmUsername(raw: string): boolean {
    const clean = sanitizeLanUsername(raw);
    if (clean.length < 2) return false;
    this.username = clean;
    this.usernameConfirmed = true;
    const saved = saveUserIdentityCookie({ username: clean, lanGroup: this.customGroupCode });
    this.recentUsernames = saved.recentUsernames;
    writeStorageSafe(STORAGE_USERNAME_KEY, clean);
    if (!this.active) {
      this.startScanning();
    } else {
      this.broadcastPresence('hello');
      this.emitChange();
    }
    return true;
  }

  /** Re-opens the Username Picker Gate without losing the previously typed name. */
  public requestChangeUsername(): void {
    this.usernameConfirmed = false;
    this.stopScanning();
    this.statusMessage = 'CHOOSE YOUR USERNAME FOR WI-FI LAN';
    this.emitChange();
  }

  /** Sets or clears an optional manual Wi-Fi group tag (useful on split-NAT campus/office Wi-Fi). */
  public setCustomGroupCode(raw: string): void {
    const clean = sanitizeLanGroupCode(raw);
    if (clean === this.customGroupCode) return;
    this.customGroupCode = clean;
    saveUserIdentityCookie({ lanGroup: clean });
    writeStorageSafe(STORAGE_GROUP_KEY, clean);
    if (this.active && this.usernameConfirmed) {
      this.stopScanning();
      this.startScanning();
    } else {
      this.emitChange();
    }
  }

  /** Updates what friends on your Wi-Fi see as your live status (ONLINE / HOSTING / IN MATCH). */
  public setLocalActivity(patch: {
    status: LanPeerStatus;
    roomCode: string | null;
    transport?: P2pTransportMode;
    mapId?: MapId | null;
    mode?: GameMode | null;
    playerCount?: number;
    maxPlayers?: number;
  }): void {
    this.localStatus = patch.status;
    this.localRoomCode = patch.roomCode;
    this.localRoomTransport = patch.transport ?? this.preferredTransport;
    this.localMapId = patch.mapId ?? null;
    this.localMode = patch.mode ?? null;
    this.localPlayerCount = Math.max(1, patch.playerCount ?? 1);
    this.localMaxPlayers = Math.max(2, patch.maxPlayers ?? 10);
    if (this.active && this.usernameConfirmed) {
      this.broadcastPresence('heartbeat');
    }
  }

  /** Starts Same-Wi-Fi LAN discovery (idempotent; only runs after username confirmation). */
  public startScanning(): void {
    if (!this.usernameConfirmed || this.username.length < 2) {
      this.emitChange();
      return;
    }
    if (this.active) return;

    this.active = true;
    const seq = ++this.sessionSeq;
    this.peers.clear();
    this.networkMode = 'scanning';
    this.networkBadge = 'SCANNING WI-FI...';
    this.statusMessage = 'SCANNING YOUR WI-FI NETWORK FOR FRIENDS...';

    // 1. Instant same-device BroadcastChannel layer (0ms setup, 100% offline capable)
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        this.bc.onmessage = (ev) => {
          this.handleWireMessage(ev.data, true);
        };
      } catch {
        this.bc = null;
      }
    }

    // 2. Heartbeat & stale peer reaper
    this.heartbeatTimer = globalThis.setInterval(() => {
      if (!this.active) return;
      this.pruneStalePeers();
      this.broadcastPresence('heartbeat');
    }, HEARTBEAT_INTERVAL_MS);

    this.emitChange();

    // 3. Resolve Wi-Fi network fingerprint (STUN NAT IP or manual group code)
    void this.initWifiMeshLayer(seq);
  }

  private async initWifiMeshLayer(seq: number): Promise<void> {
    if (this.customGroupCode) {
      const hash = await hashFingerprintHex(`superstrike-lan-group-v1:${this.customGroupCode}`);
      if (!this.active || seq !== this.sessionSeq) return;
      this.activeGroupKey = `grp-${hash}`;
      this.networkMode = 'custom_group';
      this.networkBadge = `WI-FI GROUP · ${this.customGroupCode}`;
      this.preferredTransport = isLocalhostOrigin() ? 'local_webrtc' : 'nostr';
      this.statusMessage = `LIVE ON WI-FI GROUP ${this.customGroupCode}`;
      if (!isLocalhostOrigin()) {
        this.joinTrysteroRadarRoom(`ss-lan-grp-${hash}`);
      }
      this.broadcastPresence('hello');
      this.emitChange();
      return;
    }

    if (isLocalhostOrigin()) {
      this.activeGroupKey = 'local';
      this.networkMode = 'local_lan';
      this.networkBadge = 'SAME WI-FI · LOCAL';
      this.preferredTransport = 'local_webrtc';
      this.statusMessage = 'SCANNING SAME WI-FI NETWORK';
      this.broadcastPresence('hello');
      this.emitChange();
      return;
    }

    const natIp = await probeWifiNatIp(STUN_PROBE_TIMEOUT_MS);
    if (!this.active || seq !== this.sessionSeq) return;

    if (natIp) {
      const normalized = normalizeWifiIpKey(natIp);
      const hash = await hashFingerprintHex(`superstrike-wifi-nat-v1:${normalized}`);
      if (!this.active || seq !== this.sessionSeq) return;
      this.activeGroupKey = `wifi-${hash}`;
      this.networkMode = 'wifi_nat';
      this.networkBadge = `SAME WI-FI · ${hash.slice(0, 4).toUpperCase()}`;
      this.preferredTransport = 'nostr';
      this.statusMessage = 'LIVE ON YOUR WI-FI NETWORK — FRIENDS ON THIS WI-FI APPEAR AUTOMATICALLY';
      this.joinTrysteroRadarRoom(`ss-lan-wifi-${hash}`);
    } else {
      this.activeGroupKey = 'local';
      this.networkMode = 'local_lan';
      this.networkBadge = 'LOCAL WI-FI';
      this.preferredTransport = 'local_webrtc';
      this.statusMessage = 'LOCAL LAN RADAR ACTIVE (OFFLINE / SAME-DEVICE MODE)';
    }
    this.broadcastPresence('hello');
    this.emitChange();
  }

  private joinTrysteroRadarRoom(roomName: string): void {
    this.leaveTrysteroRadarRoom();
    try {
      const room = joinRoom(
        {
          appId: 'superstrike-lan-radar-v1',
          relayConfig: {
            urls: [
              'wss://offchain.pub',
              'wss://nos.lol',
              'wss://relay.primal.net',
              'wss://nostr.mom',
              'wss://relay.snort.social',
            ],
            redundancy: 3,
            warnOnRelayFailure: false,
          },
          rtcConfig: {
            iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
          },
        },
        roomName,
      );
      this.trysteroRoom = room;
      const presenceAction = room.makeAction<string>('lan');
      this.trysteroSendPresence = presenceAction.send;
      presenceAction.onMessage((raw) => {
        try {
          const parsed = JSON.parse(raw) as LanWirePayload;
          this.handleWireMessage(parsed, false);
        } catch {
          // ignore malformed peer packet
        }
      });
      room.onPeerJoin(({ peerId }) => {
        if (!this.active) return;
        const payload = JSON.stringify(this.buildWirePayload('hello'));
        void this.trysteroSendPresence?.(payload, { target: peerId }).catch(() => {});
      });
      room.onError(() => {
        // Silent on transient relay disconnects
      });
    } catch {
      this.trysteroRoom = null;
      this.trysteroSendPresence = null;
    }
  }

  private leaveTrysteroRadarRoom(): void {
    if (this.trysteroRoom) {
      void this.trysteroRoom.leave().catch(() => {});
      this.trysteroRoom = null;
      this.trysteroSendPresence = null;
    }
  }

  public stopScanning(): void {
    if (this.active) {
      this.broadcastPresence('bye');
    }
    this.active = false;
    this.sessionSeq += 1;
    if (this.heartbeatTimer !== null) {
      globalThis.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // ignore
      }
      this.bc = null;
    }
    this.leaveTrysteroRadarRoom();
    this.peers.clear();
  }

  public dispose(): void {
    this.stopScanning();
  }

  private buildWirePayload(kind: LanWirePayload['kind']): LanWirePayload {
    return {
      kind,
      peerId: this.localPeerId,
      username: this.username,
      osId: this.localOs.id,
      osLabel: this.localOs.label,
      osBadge: this.localOs.shortBadge,
      status: this.localStatus,
      roomCode: this.localRoomCode,
      transport: this.localRoomCode ? this.localRoomTransport : this.preferredTransport,
      mapId: this.localMapId,
      mode: this.localMode,
      playerCount: this.localPlayerCount,
      maxPlayers: this.localMaxPlayers,
      groupKey: this.activeGroupKey,
    };
  }

  private broadcastPresence(kind: LanWirePayload['kind']): void {
    if (!this.usernameConfirmed || !this.username) return;
    const payload = this.buildWirePayload(kind);
    if (this.bc) {
      try {
        this.bc.postMessage(payload);
      } catch {
        // ignore closed channel race
      }
    }
    if (this.trysteroSendPresence) {
      try {
        void this.trysteroSendPresence(JSON.stringify(payload)).catch(() => {});
      } catch {
        // ignore
      }
    }
  }

  private handleWireMessage(raw: unknown, viaBroadcastChannel: boolean): void {
    if (!this.active || !raw || typeof raw !== 'object') return;
    const msg = raw as Partial<LanWirePayload>;
    if (!msg.peerId || msg.peerId === this.localPeerId) return;

    // Respect manual group code filter on BroadcastChannel too so separate test groups stay isolated
    if (this.customGroupCode && msg.groupKey && msg.groupKey !== this.activeGroupKey) {
      return;
    }

    if (msg.kind === 'bye') {
      if (this.peers.delete(msg.peerId)) {
        this.emitChange();
      }
      return;
    }

    const username = sanitizeLanUsername(msg.username ?? '');
    if (username.length < 2) return;

    const prev = this.peers.get(msg.peerId);
    const next: LanPeerInfo = {
      peerId: msg.peerId,
      username,
      osId: (msg.osId as ClientOsId) ?? 'unknown',
      osLabel: typeof msg.osLabel === 'string' && msg.osLabel ? msg.osLabel : 'Desktop',
      osBadge: typeof msg.osBadge === 'string' && msg.osBadge ? msg.osBadge : 'SYS',
      status: msg.status === 'hosting' || msg.status === 'in_match' ? msg.status : 'online',
      roomCode: typeof msg.roomCode === 'string' ? msg.roomCode : null,
      transport: msg.transport === 'nostr' ? 'nostr' : 'local_webrtc',
      mapId: msg.mapId ?? null,
      mode: msg.mode ?? null,
      playerCount: Math.max(1, Number(msg.playerCount ?? 1)),
      maxPlayers: Math.max(2, Number(msg.maxPlayers ?? 10)),
      sameDevice: viaBroadcastChannel || Boolean(prev?.sameDevice),
      lastSeenMs: Date.now(),
    };

    const changed =
      !prev ||
      prev.username !== next.username ||
      prev.osLabel !== next.osLabel ||
      prev.status !== next.status ||
      prev.roomCode !== next.roomCode ||
      prev.mapId !== next.mapId ||
      prev.mode !== next.mode ||
      prev.playerCount !== next.playerCount;

    this.peers.set(msg.peerId, next);

    // Reply immediately on first hello so newly opened peers discover us in <15ms!
    if (msg.kind === 'hello' || !prev) {
      this.broadcastPresence('heartbeat');
    }

    if (changed) {
      this.emitChange();
    }
  }

  private pruneStalePeers(): void {
    const now = Date.now();
    let removed = false;
    for (const [id, peer] of this.peers.entries()) {
      if (now - peer.lastSeenMs > PEER_STALE_TIMEOUT_MS) {
        this.peers.delete(id);
        removed = true;
      }
    }
    if (removed) {
      this.emitChange();
    }
  }

  public getSnapshot(): LanDiscoverySnapshot {
    const sortedPeers = Array.from(this.peers.values()).sort((a, b) => {
      const rank = (s: LanPeerStatus) => (s === 'hosting' ? 0 : s === 'online' ? 1 : 2);
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      return a.username.localeCompare(b.username);
    });
    return {
      active: this.active,
      username: this.username,
      usernameConfirmed: this.usernameConfirmed,
      recentUsernames: [...this.recentUsernames],
      localPeerId: this.localPeerId,
      localOs: this.localOs,
      networkMode: this.networkMode,
      networkBadge: this.networkBadge,
      customGroupCode: this.customGroupCode,
      preferredTransport: this.preferredTransport,
      peers: sortedPeers,
      statusMessage: this.statusMessage,
    };
  }

  private emitChange(): void {
    this.onChange?.(this.getSnapshot());
  }
}
