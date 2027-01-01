import { COOKIE_NAMES, getCookie, setCookie } from '../storage/cookieStorage';

export type GraphicsPreset = 'laptop_performance' | 'macbook_air_balanced' | 'high_fidelity';

export type KeybindAction =
  | 'moveForward'
  | 'moveBack'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'sprint'
  | 'crouch'
  | 'prone'
  | 'leanLeft'
  | 'leanRight'
  | 'reload'
  | 'melee'
  | 'frag'
  | 'slotPrimary'
  | 'slotSecondary'
  | 'slotKnife'
  | 'gunsmith'
  | 'interact'
  | 'adsAlt'
  | 'ping'
  | 'scoreboard'
  | 'drone'
  | 'cameras'
  | 'operators'
  | 'p2pLobby';

export type KeybindMap = Record<KeybindAction, string>;

export const KEYBIND_LABELS: Record<KeybindAction, string> = {
  moveForward: 'Move Forward',
  moveBack: 'Move Backward',
  moveLeft: 'Strafe Left',
  moveRight: 'Strafe Right',
  jump: 'Jump / Vault / Respawn',
  sprint: 'Sprint',
  crouch: 'Crouch / Tactical Slide',
  prone: 'Prone',
  leanLeft: 'Lean Left',
  leanRight: 'Lean Right',
  reload: 'Reload',
  melee: 'Quick Melee Strike',
  frag: 'Frag Grenade',
  slotPrimary: 'Primary Weapon (Slot 1)',
  slotSecondary: 'Sidearm (Slot 2)',
  slotKnife: 'Tactical Knife (Slot 3)',
  gunsmith: 'Gunsmith / Loadout',
  interact: 'Interact',
  adsAlt: 'Aim Down Sights (Keyboard / Trackpad)',
  ping: 'Tactical Ping',
  scoreboard: 'Scoreboard',
  drone: 'Deploy / View Drone',
  cameras: 'CCTV Observation',
  operators: 'Operator Roster',
  p2pLobby: 'LAN Multiplayer',
};

export const V2_ACTIVE_KEYBIND_ACTIONS: readonly KeybindAction[] = [
  'moveForward',
  'moveBack',
  'moveLeft',
  'moveRight',
  'jump',
  'sprint',
  'crouch',
  'prone',
  'leanLeft',
  'leanRight',
  'reload',
  'melee',
  'frag',
  'slotPrimary',
  'slotSecondary',
  'slotKnife',
  'gunsmith',
  'adsAlt',
  'scoreboard',
  'p2pLobby',
] as const;

export const DEFAULT_KEYBINDS: KeybindMap = {
  moveForward: 'KeyW',
  moveBack: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  crouch: 'KeyC',
  prone: 'KeyZ',
  leanLeft: 'KeyQ',
  leanRight: 'KeyE',
  reload: 'KeyR',
  melee: 'KeyV',
  frag: 'KeyG',
  slotPrimary: 'Digit1',
  slotSecondary: 'Digit2',
  slotKnife: 'Digit3',
  gunsmith: 'KeyB',
  interact: 'KeyF',
  adsAlt: 'KeyX',
  ping: 'KeyT',
  scoreboard: 'Tab',
  drone: 'Digit7',
  cameras: 'Digit8',
  operators: 'KeyO',
  p2pLobby: 'KeyL',
};

export interface PlayerSettings {
  fovHorizontalDeg: number;
  hipSensitivity: number;
  adsSensitivityMultiplier: number;
  ads1xMultiplier: number;
  ads15xMultiplier: number;
  ads25xMultiplier: number;
  invertY: boolean;
  toggleAds: boolean;
  toggleCrouch: boolean;
  toggleProne: boolean;
  toggleLean: boolean;
  graphicsPreset: GraphicsPreset;
  renderScale: number;
  dynamicResolution: boolean;
  masterVolume: number;
  sfxVolume: number;
  screenShakeStrength: number;
  showPerformanceOverlay: boolean;
  keybinds: KeybindMap;
}

export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = {
  fovHorizontalDeg: 90,
  hipSensitivity: 0.0022,
  adsSensitivityMultiplier: 1.0,
  ads1xMultiplier: 1.0,
  ads15xMultiplier: 1.0,
  ads25xMultiplier: 1.0,
  invertY: false,
  toggleAds: false,
  toggleCrouch: true,
  toggleProne: true,
  toggleLean: false,
  graphicsPreset: 'macbook_air_balanced',
  renderScale: 1.0,
  dynamicResolution: false,
  masterVolume: 0.8,
  sfxVolume: 0.85,
  screenShakeStrength: 1.0,
  showPerformanceOverlay: false,
  keybinds: { ...DEFAULT_KEYBINDS },
};

const STORAGE_KEY = 'superstrike_settings_v2_1';
const LEGACY_V2_STORAGE_KEY = 'superstrike_settings_v2';
const LEGACY_STORAGE_KEY = 'superstrike_settings_v1';

export function formatKeyCodeLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ShiftLeft') return 'L-SHIFT';
  if (code === 'ShiftRight') return 'R-SHIFT';
  if (code === 'ControlLeft') return 'L-CTRL';
  if (code === 'ControlRight') return 'R-CTRL';
  if (code === 'AltLeft') return 'L-ALT';
  if (code === 'AltRight') return 'R-ALT';
  if (code === 'Space') return 'SPACE';
  if (code === 'Backquote') return '`';
  if (code === 'Tab') return 'TAB';
  if (code === 'ArrowUp') return 'UP';
  if (code === 'ArrowDown') return 'DOWN';
  if (code === 'ArrowLeft') return 'LEFT';
  if (code === 'ArrowRight') return 'RIGHT';
  return code.toUpperCase();
}

export function cloneDefaultSettings(): PlayerSettings {
  return {
    ...DEFAULT_PLAYER_SETTINGS,
    keybinds: { ...DEFAULT_KEYBINDS },
  };
}

export function loadPlayerSettings(): PlayerSettings {
  try {
    const rawCookie = getCookie(COOKIE_NAMES.settings);
    const cookieParsed = rawCookie ? (JSON.parse(rawCookie) as Partial<PlayerSettings>) : null;
    const rawV21 = !cookieParsed ? window.localStorage.getItem(STORAGE_KEY) : null;
    const rawLegacy =
      !cookieParsed && rawV21 === null
        ? window.localStorage.getItem(LEGACY_V2_STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY)
        : null;
    const raw = rawV21 ?? rawLegacy;
    const parsed: Partial<PlayerSettings> | null = cookieParsed
      ? cookieParsed
      : raw
        ? (JSON.parse(raw) as Partial<PlayerSettings>)
        : null;
    if (!parsed) return cloneDefaultSettings();
    const mergedKeybinds: KeybindMap = { ...DEFAULT_KEYBINDS };
    if (parsed.keybinds && typeof parsed.keybinds === 'object') {
      for (const action of Object.keys(DEFAULT_KEYBINDS) as KeybindAction[]) {
        let val = parsed.keybinds[action];
        if (val === 'Shift') val = 'ShiftLeft';
        else if (val === 'Control') val = 'ControlLeft';
        else if (val === 'Alt') val = 'AltLeft';
        if (typeof val === 'string' && val.length > 0 && val.length <= 24) {
          mergedKeybinds[action] = val;
        }
      }
    }
    const preset: GraphicsPreset =
      parsed.graphicsPreset === 'high_fidelity'
        ? 'high_fidelity'
        : parsed.graphicsPreset === 'laptop_performance'
          ? 'laptop_performance'
          : 'macbook_air_balanced';
    // Migrate older v1/v2 profiles cleanly to the new Hold-to-Lean default unless saved in v2.1+ or cookie
    const toggleLean = cookieParsed || rawV21 !== null ? Boolean(parsed.toggleLean ?? false) : false;
    const resolved: PlayerSettings = {
      ...DEFAULT_PLAYER_SETTINGS,
      ...parsed,
      toggleLean,
      graphicsPreset: preset,
      invertY: Boolean(parsed.invertY ?? false),
      fovHorizontalDeg: clamp(parsed.fovHorizontalDeg ?? 90, 70, 105),
      hipSensitivity: clamp(parsed.hipSensitivity ?? 0.0022, 0.0005, 0.01),
      adsSensitivityMultiplier: clamp(parsed.adsSensitivityMultiplier ?? 1.0, 0.25, 2.0),
      ads1xMultiplier: clamp(parsed.ads1xMultiplier ?? 1.0, 0.3, 2.0),
      ads15xMultiplier: clamp(parsed.ads15xMultiplier ?? 1.0, 0.3, 2.0),
      ads25xMultiplier: clamp(parsed.ads25xMultiplier ?? 1.0, 0.3, 2.0),
      renderScale: clamp(parsed.renderScale ?? 1.0, 0.5, 1.5),
      masterVolume: clamp(parsed.masterVolume ?? 0.8, 0, 1),
      sfxVolume: clamp(parsed.sfxVolume ?? 0.85, 0, 1),
      screenShakeStrength: clamp(parsed.screenShakeStrength ?? 1.0, 0, 1),
      showPerformanceOverlay: Boolean(parsed.showPerformanceOverlay ?? false),
      keybinds: mergedKeybinds,
    };
    // Auto-migrate legacy localStorage profile into persistent browser cookie when cookies are available
    if (!cookieParsed) {
      setCookie(COOKIE_NAMES.settings, JSON.stringify(resolved));
    }
    return resolved;
  } catch {
    return cloneDefaultSettings();
  }
}

export function savePlayerSettings(settings: PlayerSettings): void {
  const serialized = JSON.stringify(settings);
  setCookie(COOKIE_NAMES.settings, serialized);
  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Ignore private-browsing storage quota exceptions
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
