export interface PlayerSettings {
  fovHorizontalDeg: number;
  hipSensitivity: number;
  adsSensitivityMultiplier: number;
  toggleAds: boolean;
  toggleCrouch: boolean;
  toggleProne: boolean;
  toggleLean: boolean;
  renderScale: number;
  dynamicResolution: boolean;
  masterVolume: number;
  sfxVolume: number;
  screenShakeStrength: number;
}

export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = {
  fovHorizontalDeg: 90,
  hipSensitivity: 0.0022,
  adsSensitivityMultiplier: 1.0,
  toggleAds: false,
  toggleCrouch: true,
  toggleProne: true,
  toggleLean: true,
  renderScale: 1.0,
  dynamicResolution: false,
  masterVolume: 0.8,
  sfxVolume: 0.85,
  screenShakeStrength: 1.0,
};

const STORAGE_KEY = 'superstrike_settings_v1';

export function loadPlayerSettings(): PlayerSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLAYER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PlayerSettings>;
    return {
      ...DEFAULT_PLAYER_SETTINGS,
      ...parsed,
      fovHorizontalDeg: clamp(parsed.fovHorizontalDeg ?? 90, 70, 105),
      hipSensitivity: clamp(parsed.hipSensitivity ?? 0.0022, 0.0005, 0.01),
      adsSensitivityMultiplier: clamp(parsed.adsSensitivityMultiplier ?? 1.0, 0.25, 2.0),
      renderScale: clamp(parsed.renderScale ?? 1.0, 0.5, 1.5),
      masterVolume: clamp(parsed.masterVolume ?? 0.8, 0, 1),
      sfxVolume: clamp(parsed.sfxVolume ?? 0.85, 0, 1),
      screenShakeStrength: clamp(parsed.screenShakeStrength ?? 1.0, 0, 1),
    };
  } catch {
    return { ...DEFAULT_PLAYER_SETTINGS };
  }
}

export function savePlayerSettings(settings: PlayerSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore private-browsing storage quota exceptions
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
