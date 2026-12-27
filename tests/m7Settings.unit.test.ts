import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYBINDS,
  DEFAULT_PLAYER_SETTINGS,
  KEYBIND_LABELS,
  cloneDefaultSettings,
  formatKeyCodeLabel,
  loadPlayerSettings,
  savePlayerSettings,
  type KeybindAction,
} from '../src/player/inputSettings';
import { ASSET_CREDITS } from '../src/ui/creditsData';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

describe('Milestone 7 — Persistent Settings, Per-Optic ADS, Keybinds & Asset Credits', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    (globalThis as unknown as { window?: { localStorage: MemoryStorage } }).window = {
      localStorage: storage,
    };
  });

  it('provides deep-cloned defaults for all 25 keybinds and MacBook Air balanced profile', () => {
    const a = cloneDefaultSettings();
    const b = cloneDefaultSettings();
    expect(Object.keys(KEYBIND_LABELS)).toHaveLength(25);
    expect(Object.keys(DEFAULT_KEYBINDS)).toHaveLength(25);
    expect(a.keybinds.adsAlt).toBe('KeyX');
    expect(a.keybinds.slotKnife).toBe('Digit3');
    expect(a.keybinds.gunsmith).toBe('KeyB');
    expect(a.toggleLean).toBe(false);
    expect(a.invertY).toBe(false);
    expect(a.graphicsPreset).toBe('macbook_air_balanced');
    expect(a.ads1xMultiplier).toBe(1.0);
    expect(a.ads15xMultiplier).toBe(1.0);
    expect(a.ads25xMultiplier).toBe(1.0);

    a.keybinds.reload = 'KeyT';
    expect(b.keybinds.reload).toBe('KeyR');
    expect(DEFAULT_PLAYER_SETTINGS.keybinds.reload).toBe('KeyR');
  });

  it('persists settings, per-optic ADS multipliers, and custom keybinds to localStorage with clamping', () => {
    const custom = cloneDefaultSettings();
    custom.fovHorizontalDeg = 102;
    custom.ads1xMultiplier = 0.85;
    custom.ads15xMultiplier = 1.15;
    custom.ads25xMultiplier = 1.35;
    custom.graphicsPreset = 'high_fidelity';
    custom.renderScale = 1.25;
    custom.masterVolume = 0.45;
    custom.sfxVolume = 0.65;
    custom.keybinds.reload = 'KeyT';
    custom.keybinds.scoreboard = 'KeyN';
    savePlayerSettings(custom);

    const loaded = loadPlayerSettings();
    expect(loaded.fovHorizontalDeg).toBe(102);
    expect(loaded.ads1xMultiplier).toBe(0.85);
    expect(loaded.ads15xMultiplier).toBe(1.15);
    expect(loaded.ads25xMultiplier).toBe(1.35);
    expect(loaded.graphicsPreset).toBe('high_fidelity');
    expect(loaded.renderScale).toBe(1.25);
    expect(loaded.masterVolume).toBe(0.45);
    expect(loaded.sfxVolume).toBe(0.65);
    expect(loaded.keybinds.reload).toBe('KeyT');
    expect(loaded.keybinds.scoreboard).toBe('KeyN');

    // Verify laptop_performance low-spec preset persists cleanly
    custom.graphicsPreset = 'laptop_performance';
    savePlayerSettings(custom);
    expect(loadPlayerSettings().graphicsPreset).toBe('laptop_performance');

    // Verify out-of-range values are clamped cleanly
    storage.setItem(
      'superstrike_settings_v2_1',
      JSON.stringify({
        fovHorizontalDeg: 999,
        ads25xMultiplier: 0.01,
        renderScale: 5.0,
        masterVolume: -2,
        graphicsPreset: 'invalid_preset',
      }),
    );
    const clamped = loadPlayerSettings();
    expect(clamped.fovHorizontalDeg).toBe(105);
    expect(clamped.ads25xMultiplier).toBe(0.3);
    expect(clamped.renderScale).toBe(1.5);
    expect(clamped.masterVolume).toBe(0);
    expect(clamped.graphicsPreset).toBe('macbook_air_balanced');
  });

  it('migrates legacy superstrike_settings_v1 and v2 payloads while adopting v2.1 Hold-to-Lean default', () => {
    storage.setItem(
      'superstrike_settings_v1',
      JSON.stringify({ fovHorizontalDeg: 84, hipSensitivity: 0.003, masterVolume: 0.6, toggleLean: true }),
    );
    const migrated = loadPlayerSettings();
    expect(migrated.fovHorizontalDeg).toBe(84);
    expect(migrated.hipSensitivity).toBe(0.003);
    expect(migrated.masterVolume).toBe(0.6);
    expect(migrated.toggleLean).toBe(false);
    expect(migrated.ads15xMultiplier).toBe(1.0);
    expect(migrated.keybinds.reload).toBe('KeyR');
  });

  it('formats key codes cleanly for HUD hints and keybind buttons', () => {
    expect(formatKeyCodeLabel('KeyR')).toBe('R');
    expect(formatKeyCodeLabel('Digit7')).toBe('7');
    expect(formatKeyCodeLabel('ShiftLeft')).toBe('L-SHIFT');
    expect(formatKeyCodeLabel('Backquote')).toBe('`');
    expect(formatKeyCodeLabel('Space')).toBe('SPACE');
    for (const action of Object.keys(DEFAULT_KEYBINDS) as KeybindAction[]) {
      expect(formatKeyCodeLabel(DEFAULT_KEYBINDS[action]).length).toBeGreaterThan(0);
    }
  });

  it('synchronizes all 37 in-game ASSET_CREDITS entries 1:1 with CREDITS.md', () => {
    const creditsMd = readFileSync(resolve(process.cwd(), 'CREDITS.md'), 'utf8');
    expect(ASSET_CREDITS).toHaveLength(37);
    const sketchfabEntries = ASSET_CREDITS.filter((c) => c.license === 'CC-BY 4.0');
    expect(sketchfabEntries).toHaveLength(30);
    for (const entry of ASSET_CREDITS) {
      expect(creditsMd).toContain(entry.id);
    }
  });
});
