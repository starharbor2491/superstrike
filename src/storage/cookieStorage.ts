import {
  BARRELS,
  GRIPS,
  OPTICS,
  RETICLE_COLORS,
  WEAPON_CAMOS,
  WEAPONS,
  type BarrelId,
  type GripId,
  type OpticId,
  type ReticleColorId,
  type WeaponCamoId,
  type WeaponId,
  type WeaponLoadout,
} from '../weapons/weaponData';
import { TACTICAL_MAP_IDS, type MapId } from '../maps/mapTypes';
import { OPERATORS, type OperatorId } from '../operators/operatorRoster';
import type { GameMode } from '../match/roundManager';

export const COOKIE_NAMES = {
  user: 'ss_user',
  guns: 'ss_guns',
  settings: 'ss_settings',
  profile: 'ss_profile',
} as const;

const COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 365; // 1 year
const COOKIE_MAX_ENCODED_BYTES = 3600; // safely below 4096-byte RFC 6265 browser limit

const LS_PREFIX = 'superstrike.cookie_mirror.';

export interface SavedUserIdentity {
  username: string;
  lanGroup: string;
  recentUsernames: string[];
}

export interface SavedWeaponAttachments {
  optic: OpticId;
  barrel: BarrelId;
  grip: GripId;
  camo: WeaponCamoId;
  reticleColor: ReticleColorId;
}

export interface SavedGunOptions {
  primary: WeaponLoadout;
  secondary: WeaponLoadout;
  melee: WeaponLoadout;
  perWeapon: Partial<Record<WeaponId, SavedWeaponAttachments>>;
}

export interface SavedCareerStats {
  matchesPlayed: number;
  matchesWon: number;
  totalKills: number;
  totalDeaths: number;
  totalHeadshots: number;
  totalDamageDealt: number;
  bestKillStreak: number;
  bestEndlessKills: number;
  bestEndlessWave: number;
  lastPlayedIso: string;
}

export interface SavedPlayerProfile {
  mapId: MapId;
  gameMode: 'ffa' | 'tdm' | 'gun_game' | 'endless';
  operatorId: OperatorId;
  career: SavedCareerStats;
}

const VALID_PERSISTED_MODES = new Set<SavedPlayerProfile['gameMode']>([
  'ffa',
  'tdm',
  'gun_game',
  'endless',
]);

function isHttpsOrigin(): boolean {
  try {
    return typeof window !== 'undefined' && window.location?.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Reads a single cookie by name (decoded). Returns null if unavailable or absent. */
export function getCookie(name: string): string | null {
  try {
    if (typeof document === 'undefined' || typeof document.cookie !== 'string') return null;
    const target = `${encodeURIComponent(name)}=`;
    const parts = document.cookie.split(';');
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i].trim();
      if (part.startsWith(target)) {
        return decodeURIComponent(part.slice(target.length));
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Writes a persistent first-party cookie (`Path=/; SameSite=Lax; Max-Age=1yr`; adds `Secure` on HTTPS).
 * Returns false if the encoded entry would exceed RFC 6265 size limits or cookies are unavailable.
 */
export function setCookie(name: string, value: string, maxAgeSec = COOKIE_MAX_AGE_SEC): boolean {
  try {
    if (typeof document === 'undefined' || typeof document.cookie !== 'string') return false;
    const encodedName = encodeURIComponent(name);
    const encodedVal = encodeURIComponent(value);
    if (encodedName.length + 1 + encodedVal.length > COOKIE_MAX_ENCODED_BYTES) {
      return false;
    }
    const attrs = [
      `${encodedName}=${encodedVal}`,
      `Max-Age=${Math.max(0, Math.round(maxAgeSec))}`,
      'Path=/',
      'SameSite=Lax',
    ];
    if (isHttpsOrigin()) {
      attrs.push('Secure');
    }
    document.cookie = attrs.join('; ');
    return true;
  } catch {
    return false;
  }
}

/** Expires and removes a cookie cleanly across the origin path. */
export function deleteCookie(name: string): void {
  try {
    if (typeof document === 'undefined' || typeof document.cookie !== 'string') return;
    const attrs = [
      `${encodeURIComponent(name)}=`,
      'Max-Age=0',
      'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
      'Path=/',
      'SameSite=Lax',
    ];
    if (isHttpsOrigin()) {
      attrs.push('Secure');
    }
    document.cookie = attrs.join('; ');
  } catch {
    // Ignore privacy-mode storage restrictions
  }
}

function readMirrorLocalStorage(name: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(`${LS_PREFIX}${name}`);
  } catch {
    return null;
  }
}

function writeMirrorLocalStorage(name: string, raw: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (raw === null) {
      window.localStorage.removeItem(`${LS_PREFIX}${name}`);
    } else {
      window.localStorage.setItem(`${LS_PREFIX}${name}`, raw);
    }
  } catch {
    // Ignore quota or privacy restrictions
  }
}

/** Reads JSON from cookie first, falling back to localStorage mirror (and self-healing the cookie). */
export function getCookieJson<T>(name: string): T | null {
  const fromCookie = getCookie(name);
  if (fromCookie) {
    try {
      return JSON.parse(fromCookie) as T;
    } catch {
      // Fall through to mirror
    }
  }
  const fromMirror = readMirrorLocalStorage(name);
  if (fromMirror) {
    try {
      const parsed = JSON.parse(fromMirror) as T;
      setCookie(name, fromMirror);
      return parsed;
    } catch {
      return null;
    }
  }
  return null;
}

/** Writes compact JSON to cookie AND mirrors to localStorage for resilient cross-session persistence. */
export function setCookieJson(name: string, data: unknown, maxAgeSec = COOKIE_MAX_AGE_SEC): boolean {
  try {
    const raw = JSON.stringify(data);
    writeMirrorLocalStorage(name, raw);
    return setCookie(name, raw, maxAgeSec);
  } catch {
    return false;
  }
}

// ============================================================================
// 1. USERNAMES & LAN IDENTITY (`ss_user`)
// ============================================================================

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_\-. ]+/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 18)
    .trim();
}

function sanitizeGroup(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '')
    .slice(0, 16);
}

export function loadUserIdentityCookie(): SavedUserIdentity {
  const parsed = getCookieJson<Partial<SavedUserIdentity>>(COOKIE_NAMES.user);
  const username = sanitizeName(parsed?.username);
  const lanGroup = sanitizeGroup(parsed?.lanGroup);
  const recentRaw = Array.isArray(parsed?.recentUsernames) ? parsed.recentUsernames : [];
  const recentSet = new Set<string>();
  const recentUsernames: string[] = [];
  if (username) {
    recentSet.add(username.toLowerCase());
    recentUsernames.push(username);
  }
  for (let i = 0; i < recentRaw.length && recentUsernames.length < 5; i++) {
    const clean = sanitizeName(recentRaw[i]);
    if (clean && !recentSet.has(clean.toLowerCase())) {
      recentSet.add(clean.toLowerCase());
      recentUsernames.push(clean);
    }
  }
  return { username, lanGroup, recentUsernames };
}

export function saveUserIdentityCookie(update: {
  username?: string;
  lanGroup?: string;
}): SavedUserIdentity {
  const prev = loadUserIdentityCookie();
  const nextUsername = update.username !== undefined ? sanitizeName(update.username) : prev.username;
  const nextGroup = update.lanGroup !== undefined ? sanitizeGroup(update.lanGroup) : prev.lanGroup;
  const recent: string[] = [];
  const seen = new Set<string>();
  if (nextUsername) {
    seen.add(nextUsername.toLowerCase());
    recent.push(nextUsername);
  }
  for (const r of prev.recentUsernames) {
    if (recent.length >= 5) break;
    if (r && !seen.has(r.toLowerCase())) {
      seen.add(r.toLowerCase());
      recent.push(r);
    }
  }
  const next: SavedUserIdentity = {
    username: nextUsername,
    lanGroup: nextGroup,
    recentUsernames: recent,
  };
  setCookieJson(COOKIE_NAMES.user, next);
  return next;
}

// ============================================================================
// 2. GUN OPTIONS & PER-WEAPON CUSTOMIZATIONS (`ss_guns`)
// ============================================================================

interface CompactLoadout {
  w: string;
  o: string;
  b: string;
  g: string;
  c: string;
  r: string;
}

interface CompactGunsPayload {
  v: 1;
  p: CompactLoadout;
  s: CompactLoadout;
  m: CompactLoadout;
  pw?: Record<string, [string, string, string, string, string]>;
}

function sanitizeLoadout(raw: Partial<WeaponLoadout> | CompactLoadout | undefined, fallback: WeaponLoadout): WeaponLoadout {
  if (!raw) return { ...fallback };
  const wCandidate = ('w' in raw ? raw.w : raw.weaponId) as WeaponId | undefined;
  const weaponId: WeaponId = wCandidate && wCandidate in WEAPONS ? wCandidate : fallback.weaponId;
  const spec = WEAPONS[weaponId];

  const oCandidate = ('o' in raw ? raw.o : raw.optic) as OpticId | undefined;
  const optic: OpticId =
    oCandidate && oCandidate in OPTICS && spec.allowedOptics.includes(oCandidate)
      ? oCandidate
      : spec.allowedOptics.includes(fallback.optic)
        ? fallback.optic
        : spec.allowedOptics[0] ?? 'iron';

  const bCandidate = ('b' in raw ? raw.b : raw.barrel) as BarrelId | undefined;
  const barrel: BarrelId =
    bCandidate && bCandidate in BARRELS && spec.allowedBarrels.includes(bCandidate)
      ? bCandidate
      : spec.allowedBarrels.includes(fallback.barrel)
        ? fallback.barrel
        : spec.allowedBarrels[0] ?? 'standard';

  const gCandidate = ('g' in raw ? raw.g : raw.grip) as GripId | undefined;
  const grip: GripId =
    gCandidate && gCandidate in GRIPS && spec.allowedGrips.includes(gCandidate)
      ? gCandidate
      : spec.allowedGrips.includes(fallback.grip)
        ? fallback.grip
        : spec.allowedGrips[0] ?? 'none';

  const cCandidate = ('c' in raw ? raw.c : raw.camo) as WeaponCamoId | undefined;
  const camo: WeaponCamoId =
    cCandidate && cCandidate in WEAPON_CAMOS ? cCandidate : fallback.camo ?? 'matte_black';

  const rCandidate = ('r' in raw ? raw.r : raw.reticleColor) as ReticleColorId | undefined;
  const reticleColor: ReticleColorId =
    rCandidate && rCandidate in RETICLE_COLORS ? rCandidate : fallback.reticleColor ?? 'red';

  return { weaponId, optic, barrel, grip, camo, reticleColor };
}

function packLoadout(l: WeaponLoadout): CompactLoadout {
  return {
    w: l.weaponId,
    o: l.optic,
    b: l.barrel,
    g: l.grip,
    c: l.camo ?? 'matte_black',
    r: l.reticleColor ?? 'red',
  };
}

export function loadGunOptionsCookie(defaults: {
  primary: WeaponLoadout;
  secondary: WeaponLoadout;
  melee: WeaponLoadout;
}): SavedGunOptions {
  const parsed = getCookieJson<Partial<CompactGunsPayload>>(COOKIE_NAMES.guns);
  if (!parsed) {
    return {
      primary: { ...defaults.primary },
      secondary: { ...defaults.secondary },
      melee: { ...defaults.melee },
      perWeapon: {},
    };
  }
  const primary = sanitizeLoadout(parsed.p, defaults.primary);
  const secondary = sanitizeLoadout(parsed.s, defaults.secondary);
  const melee = sanitizeLoadout(parsed.m, defaults.melee);
  const perWeapon: Partial<Record<WeaponId, SavedWeaponAttachments>> = {};
  if (parsed.pw && typeof parsed.pw === 'object') {
    for (const [k, tuple] of Object.entries(parsed.pw)) {
      if (!(k in WEAPONS) || !Array.isArray(tuple) || tuple.length < 5) continue;
      const wid = k as WeaponId;
      const clean = sanitizeLoadout(
        { w: wid, o: tuple[0], b: tuple[1], g: tuple[2], c: tuple[3], r: tuple[4] },
        {
          weaponId: wid,
          optic: WEAPONS[wid].allowedOptics[0] ?? 'iron',
          barrel: WEAPONS[wid].allowedBarrels[0] ?? 'standard',
          grip: WEAPONS[wid].allowedGrips[0] ?? 'none',
          camo: 'matte_black',
          reticleColor: 'red',
        },
      );
      perWeapon[wid] = {
        optic: clean.optic,
        barrel: clean.barrel,
        grip: clean.grip,
        camo: clean.camo ?? 'matte_black',
        reticleColor: clean.reticleColor ?? 'red',
      };
    }
  }
  return { primary, secondary, melee, perWeapon };
}

export function saveGunOptionsCookie(options: SavedGunOptions): boolean {
  const pw: Record<string, [string, string, string, string, string]> = {};
  const entries = Object.entries(options.perWeapon);
  // Keep up to 14 customized weapon presets so cookie stays well under 4KB
  const startIdx = Math.max(0, entries.length - 14);
  for (let i = startIdx; i < entries.length; i++) {
    const [wid, att] = entries[i];
    if (!att) continue;
    pw[wid] = [att.optic, att.barrel, att.grip, att.camo, att.reticleColor];
  }
  const payload: CompactGunsPayload = {
    v: 1,
    p: packLoadout(options.primary),
    s: packLoadout(options.secondary),
    m: packLoadout(options.melee),
    pw,
  };
  if (setCookieJson(COOKIE_NAMES.guns, payload)) {
    return true;
  }
  // Fallback if perWeapon dictionary pushed size over budget: persist active 3 slots cleanly
  return setCookieJson(COOKIE_NAMES.guns, {
    v: 1,
    p: payload.p,
    s: payload.s,
    m: payload.m,
  });
}

// ============================================================================
// 3. PLAYER PROFILE & CAREER DATA (`ss_profile`)
// ============================================================================

export function createDefaultCareerStats(): SavedCareerStats {
  return {
    matchesPlayed: 0,
    matchesWon: 0,
    totalKills: 0,
    totalDeaths: 0,
    totalHeadshots: 0,
    totalDamageDealt: 0,
    bestKillStreak: 0,
    bestEndlessKills: 0,
    bestEndlessWave: 0,
    lastPlayedIso: '',
  };
}

function safeNonNegInt(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

export function loadPlayerProfileCookie(): SavedPlayerProfile {
  const parsed = getCookieJson<Partial<SavedPlayerProfile>>(COOKIE_NAMES.profile);
  const mapId: MapId =
    parsed?.mapId && (TACTICAL_MAP_IDS as readonly string[]).includes(parsed.mapId)
      ? parsed.mapId
      : 'killbox_maze';
  const gameMode: SavedPlayerProfile['gameMode'] =
    parsed?.gameMode && VALID_PERSISTED_MODES.has(parsed.gameMode) ? parsed.gameMode : 'ffa';
  const operatorId: OperatorId =
    parsed?.operatorId && parsed.operatorId in OPERATORS ? parsed.operatorId : 'vulcan';
  const c = parsed?.career;
  const career: SavedCareerStats = {
    matchesPlayed: safeNonNegInt(c?.matchesPlayed),
    matchesWon: safeNonNegInt(c?.matchesWon),
    totalKills: safeNonNegInt(c?.totalKills),
    totalDeaths: safeNonNegInt(c?.totalDeaths),
    totalHeadshots: safeNonNegInt(c?.totalHeadshots),
    totalDamageDealt: safeNonNegInt(c?.totalDamageDealt),
    bestKillStreak: safeNonNegInt(c?.bestKillStreak),
    bestEndlessKills: safeNonNegInt(c?.bestEndlessKills),
    bestEndlessWave: safeNonNegInt(c?.bestEndlessWave),
    lastPlayedIso: typeof c?.lastPlayedIso === 'string' ? c.lastPlayedIso.slice(0, 32) : '',
  };
  return { mapId, gameMode, operatorId, career };
}

export function savePlayerProfileCookie(profile: SavedPlayerProfile): boolean {
  return setCookieJson(COOKIE_NAMES.profile, profile);
}

export function updatePlayerProfilePreference(patch: {
  mapId?: MapId;
  gameMode?: GameMode;
  operatorId?: OperatorId;
}): SavedPlayerProfile {
  const cur = loadPlayerProfileCookie();
  if (patch.mapId && (TACTICAL_MAP_IDS as readonly string[]).includes(patch.mapId)) {
    cur.mapId = patch.mapId;
  }
  if (patch.gameMode && VALID_PERSISTED_MODES.has(patch.gameMode as SavedPlayerProfile['gameMode'])) {
    cur.gameMode = patch.gameMode as SavedPlayerProfile['gameMode'];
  }
  if (patch.operatorId && patch.operatorId in OPERATORS) {
    cur.operatorId = patch.operatorId;
  }
  savePlayerProfileCookie(cur);
  return cur;
}

export function recordCompletedMatchToCookie(summary: {
  mode: GameMode;
  won: boolean;
  kills: number;
  deaths: number;
  headshots: number;
  damageDealt: number;
  bestStreak: number;
  endlessWave?: number;
}): SavedPlayerProfile {
  const cur = loadPlayerProfileCookie();
  cur.career.matchesPlayed += 1;
  if (summary.won) cur.career.matchesWon += 1;
  cur.career.totalKills += safeNonNegInt(summary.kills);
  cur.career.totalDeaths += safeNonNegInt(summary.deaths);
  cur.career.totalHeadshots += safeNonNegInt(summary.headshots);
  cur.career.totalDamageDealt += safeNonNegInt(summary.damageDealt);
  cur.career.bestKillStreak = Math.max(cur.career.bestKillStreak, safeNonNegInt(summary.bestStreak));
  if (summary.mode === 'endless') {
    cur.career.bestEndlessKills = Math.max(cur.career.bestEndlessKills, safeNonNegInt(summary.kills));
    cur.career.bestEndlessWave = Math.max(
      cur.career.bestEndlessWave,
      safeNonNegInt(summary.endlessWave ?? 1),
    );
  }
  cur.career.lastPlayedIso = new Date().toISOString();
  savePlayerProfileCookie(cur);
  return cur;
}
