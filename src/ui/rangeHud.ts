import {
  BARRELS,
  GRIPS,
  KNIFE_WEAPON_IDS,
  OPTICS,
  PRIMARY_WEAPON_IDS,
  RETICLE_COLORS,
  SECONDARY_WEAPON_IDS,
  WEAPONS,
  WEAPON_CAMOS,
  computeGunsmithStats,
  isMeleeWeapon,
  isSecondaryWeapon,
  type BarrelId,
  type GripId,
  type GunsmithStatBars,
  type OpticId,
  type ReticleColorId,
  type WeaponCamoId,
  type WeaponClass,
  type WeaponId,
  type WeaponLoadout,
} from '../weapons/weaponData';
import type { HitReport, WeaponHudSnapshot } from '../weapons/weaponController';
import type { FpsControllerState } from '../player/fpsController';
import {
  KEYBIND_LABELS,
  V2_ACTIVE_KEYBIND_ACTIONS,
  cloneDefaultSettings,
  formatKeyCodeLabel,
  type KeybindAction,
  type PlayerSettings,
} from '../player/inputSettings';
import type { TelemetrySnapshot } from '../engine/telemetry';
import type { ExplosivesHudState } from '../destruction/explosives';
import type {
  OperatorId,
  OperatorSelectionState,
  SecondaryGadgetId,
  TeamSide,
} from '../operators/operatorRoster';
import type { GadgetHudSnapshot } from '../gadgets/gadgetSystem';
import type { IntelHudSnapshot } from '../intel/droneAndCameras';
import type { KillcamPlaybackSnapshot } from '../match/killcam';
import {
  getGunGameWeaponForTier,
  type GameMode,
  type MatchHudSnapshot,
} from '../match/roundManager';
import type { MatchStatsSnapshot } from '../match/matchStats';
import { MAP_CATALOG, TACTICAL_MAP_IDS, type MapId } from '../maps/mapTypes';
import type {
  P2pLobbyConfig,
  P2pSessionSnapshot,
  P2pTransportMode,
} from '../net/p2pSession';
import {
  detectClientOs,
  type ClientOsId,
  type LanDiscoverySnapshot,
} from '../net/lanDiscovery';
import type { GunsmithFocusSlot, GunsmithProjectedNode } from '../weapons/gunsmithShowcase';

export type SettingsTabId = 'controls' | 'display' | 'keybinds';
export type ShellTabId = 'play' | 'gunsmith' | 'lobby' | 'settings';
export type GunsmithSlotCategory = 'weapon' | 'knife' | 'optic' | 'barrel' | 'grip' | 'camo' | 'reticle';
export type GunsmithWeaponSlot = 'primary' | 'secondary' | 'melee';
export type UiSoundKind = 'hover' | 'click' | 'equip' | 'confirm';

export interface GunshotRadarBlip {
  x: number;
  z: number;
  ageSec: number;
  maxAgeSec: number;
  hostile: boolean;
}

export interface RangeHudCallbacks {
  onRequestLock: () => void;
  onSelectLoadout: (loadout: WeaponLoadout, slot?: 'primary' | 'secondary' | 'melee') => void;
  onPreviewLoadout?: (loadout: WeaponLoadout | null) => void;
  onUiSound?: (kind: 'hover' | 'click' | 'equip' | 'confirm') => void;
  onEndEndlessRun?: () => void;
  onChangeSettings: (settings: PlayerSettings) => void;
  onChangeDummyArmor: (hp: 100 | 110 | 125) => void;
  onDrawerToggle: (open: boolean) => void;
  onShellTabChanged?: (tab: ShellTabId, open: boolean) => void;
  onGunsmithStateChanged?: (open: boolean, focusSlot: GunsmithFocusSlot) => void;
  onRequestInstantRespawn?: () => void;
  onSelectOperator?: (
    operatorId: OperatorId,
    primaryWeaponId?: WeaponId,
    secondaryGadgetId?: SecondaryGadgetId,
  ) => void;
  onSelectPrimaryAttachment?: (
    kind: 'optic' | 'barrel' | 'grip',
    value: OpticId | BarrelId | GripId,
  ) => void;
  onConfirmOperatorReady?: () => void;
  onStartBombMatch?: () => void;
  onStartGameMode?: (mode: GameMode) => void;
  onMainMenuPlay?: (mode: GameMode, mapId: MapId, side: TeamSide) => void;
  onSelectLobbyMap?: (mapId: MapId) => void;
  onSelectLobbyMode?: (mode: 'ffa' | 'tdm' | 'gun_game' | 'endless') => void;
  onSkipPrepPhase?: () => void;
  onReturnToSandbox?: () => void;
  onSelectCameraId?: (camId: string) => void;
  onSelectMap?: (mapId: MapId, sitePairIndex?: number) => void;
  onP2pCreateRoom?: (transport: P2pTransportMode, mapId?: MapId, mode?: GameMode) => void;
  onP2pJoinRoom?: (roomCode: string, transport: P2pTransportMode) => void;
  onP2pLeaveRoom?: () => void;
  onP2pToggleTeam?: () => void;
  onP2pUpdateConfig?: (patch: Partial<P2pLobbyConfig>) => void;
  onP2pLaunchMatch?: () => void;
  onLanConfirmUsername?: (username: string) => boolean;
  onLanChangeUsername?: () => void;
  onLanSetGroupCode?: (groupCode: string) => void;
  onSkipFinalKillcam?: () => void;
}

export interface FriendlyIffMarker {
  id: string;
  callsign: string;
  hp: number;
  maxHp: number;
  distanceM: number;
  screenX: number;
  screenY: number;
  compact?: boolean;
}

export interface ObjectiveHudMarker {
  id: string;
  badge: string;
  label: string;
  kind: 'site' | 'defuser' | 'approach';
  screenX: number;
  screenY: number;
  onScreen: boolean;
  offscreenAngleDeg?: number;
  distanceM: number;
  floorDelta: 'same' | 'above' | 'below';
  floorLabel: string;
}

export interface MinimapHudData {
  mapId?: MapId;
  playerX: number;
  playerZ: number;
  playerYawRad: number;
  playerFloor: string;
  rooms: Array<{
    name: string;
    floor: string;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }>;
  allies: Array<{ x: number; z: number; floor: string }>;
  enemies: Array<{ x: number; z: number; floor: string; scanned: boolean }>;
  gunshotBlips?: GunshotRadarBlip[];
  sites: Array<{ id: 'A' | 'B'; x: number; z: number; floor: string; discovered: boolean }>;
  defuser?: { x: number; z: number; floor: string } | null;
  localTeam: TeamSide;
  mode: GameMode;
}

export interface M4HudFrameData {
  match: MatchHudSnapshot;
  matchStats?: MatchStatsSnapshot;
  gadgets: GadgetHudSnapshot;
  intel: IntelHudSnapshot;
  killcam: KillcamPlaybackSnapshot;
  calloutName: string;
  calloutFloor: string;
  operatorSelection: OperatorSelectionState;
  reinforcePrompt?: string | null;
  mapName?: string;
  friendlyMarkers?: FriendlyIffMarker[];
  objectiveMarkers?: ObjectiveHudMarker[];
  minimap?: MinimapHudData;
}

const OPTIC_IDS: OpticId[] = [
  'iron',
  'red_dot',
  'reflex',
  'holo',
  'scope_1_5x',
  'acog_2_5x',
  'lpvo_1_6x',
  'sniper_4_10x',
];
const BARREL_IDS: BarrelId[] = ['standard', 'suppressor', 'flash_hider', 'compensator', 'muzzle_brake'];
const GRIP_IDS: GripId[] = ['none', 'vertical_grip', 'angled_grip'];
const CAMO_IDS: WeaponCamoId[] = [
  'matte_black',
  'desert_fde',
  'olive_drab',
  'arctic_digital',
  'crimson_carbon',
  'cobalt_hex',
  'gold_titanium',
];
const RETICLE_IDS: ReticleColorId[] = ['red', 'green', 'cyan', 'amber'];

const STAT_META: Array<{ key: keyof GunsmithStatBars; label: string }> = [
  { key: 'damage', label: 'DAMAGE' },
  { key: 'fireRate', label: 'FIRE RATE' },
  { key: 'range', label: 'RANGE' },
  { key: 'accuracy', label: 'ACCURACY' },
  { key: 'recoilControl', label: 'RECOIL' },
  { key: 'mobility', label: 'MOBILITY' },
  { key: 'handling', label: 'HANDLING' },
];

const MELEE_STAT_META: Array<{ key: keyof GunsmithStatBars; label: string }> = [
  { key: 'damage', label: 'SLASH DMG' },
  { key: 'fireRate', label: 'HEAVY DMG' },
  { key: 'range', label: 'SWING RATE' },
  { key: 'accuracy', label: 'MELEE REACH' },
  { key: 'recoilControl', label: 'BREACH PWR' },
  { key: 'mobility', label: 'MOBILITY' },
  { key: 'handling', label: 'DRAW SPEED' },
];

const COMPASS_TICK_PX = 32; // 15 degrees per tick

interface LobbyMapPresentation {
  readonly id: MapId;
  readonly shortName: string;
  readonly tag: string;
  readonly sizeLabel: string;
  readonly kicker: string;
  readonly desc: string;
}

const LOBBY_MAP_META: Record<string, LobbyMapPresentation> = {
  killbox_maze: {
    id: 'killbox_maze',
    shortName: 'KILLBOX',
    tag: 'FACTORY',
    sizeLabel: '96×78M',
    kicker: '96×78M · FIGURE-8 TWIN LOOPS',
    desc: 'FOUNDRY & ASSEMBLY PLANT · 2F CONTROL GANTRY',
  },
  cargo_yard: {
    id: 'cargo_yard',
    shortName: 'CARGO',
    tag: 'REFINERY',
    sizeLabel: '104×76M',
    kicker: '104×76M · 3-TRACK CANYON & DRYDOCK',
    desc: 'TANK FARM, CONTAINER BRIDGES & B1 SUMP PIT',
  },
  helios_vault: {
    id: 'helios_vault',
    shortName: 'HELIOS',
    tag: 'METRO',
    sizeLabel: '96×80M',
    kicker: '96×80M · SUBWAY & MARBLE VAULT',
    desc: 'WALK-THROUGH RAILCARS, SERVER LAB & 2F SKYBRIDGE',
  },
  sandstorm_souk: {
    id: 'sandstorm_souk',
    shortName: 'MIRAGE',
    tag: 'KASBAH',
    sizeLabel: '96×80M',
    kicker: '96×80M · KASBAH & AQUEDUCT CISTERNS',
    desc: '2F ROOFTOPS, FOUNTAIN CLOISTER & B1 BASILICA',
  },
};

function getLobbyMapPresentation(mapId: MapId): LobbyMapPresentation {
  return (
    LOBBY_MAP_META[mapId] ?? {
      id: mapId,
      shortName: (MAP_CATALOG[mapId]?.name ?? 'KILLBOX').split(' ')[0],
      tag: 'TUNNELS',
      sizeLabel: '96×80M',
      kicker: '96×80M · TACTICAL ARENA',
      desc: (MAP_CATALOG[mapId]?.subtitle ?? 'MULTI-LEVEL CQB COMPLEX').toUpperCase(),
    }
  );
}

/* Pre-allocated static per-map architectural radar blueprints (zero per-frame allocations) */
type RadarRect = readonly [number, number, number, number];
type RadarPoly = ReadonlyArray<readonly [number, number]>;
interface RadarCircle {
  readonly cx: number;
  readonly cz: number;
  readonly r: number;
  readonly fill: string;
  readonly stroke: string;
}
interface RadarMapBlueprint {
  readonly scale: number;
  readonly perimeter: RadarRect;
  readonly bgFill: string;
  readonly borderStroke: string;
  readonly wallFill: string;
  readonly wallStroke: string;
  readonly zones: ReadonlyArray<{ readonly rect: RadarRect; readonly fill: string }>;
  readonly polygons?: ReadonlyArray<{
    readonly pts: RadarPoly;
    readonly fill: string;
    readonly stroke: string;
    readonly lineWidth?: number;
  }>;
  readonly circles?: ReadonlyArray<RadarCircle>;
  readonly walls: ReadonlyArray<RadarRect>;
  readonly cover: ReadonlyArray<{ readonly rect: RadarRect; readonly fill: string }>;
  readonly upperLevel: ReadonlyArray<RadarRect>;
}

const RADAR_BLUEPRINTS: Partial<Record<MapId, RadarMapBlueprint>> = {
  /* 1. KILLBOX FACTORY (96x78m Asymmetric Figure-8 Twin-Loop Foundry + Assembly Plant + 2F Gantry & Control Booth) */
  killbox_maze: {
    scale: 2.15,
    perimeter: [-48, -39, 48, 39],
    bgFill: 'rgba(16, 24, 36, 0.82)',
    borderStroke: 'rgba(218, 232, 248, 0.58)',
    wallFill: 'rgba(226, 236, 248, 0.50)',
    wallStroke: 'rgba(244, 248, 255, 0.64)',
    zones: [
      { rect: [-47.8, -38.8, -14.0, 38.8], fill: 'rgba(245, 130, 32, 0.13)' },
      { rect: [14.0, -38.8, 47.8, 38.8], fill: 'rgba(56, 189, 248, 0.13)' },
      { rect: [-14.0, -16.0, 14.0, 16.0], fill: 'rgba(226, 236, 248, 0.20)' },
    ],
    circles: [
      { cx: -8.0, cz: -4.2, r: 1.5, fill: 'rgba(148, 163, 184, 0.72)', stroke: 'rgba(245, 158, 11, 0.90)' },
      { cx: -8.0, cz: 4.2, r: 1.5, fill: 'rgba(148, 163, 184, 0.72)', stroke: 'rgba(245, 158, 11, 0.90)' },
    ],
    walls: [
      [-41.0, -32.2, -35.5, -14.5],
      [-31.5, -32.2, -26.0, -14.5],
      [-41.0, -8.5, -26.0, -1.8],
      [-41.0, 1.8, -26.0, 8.5],
      [-41.0, 14.5, -26.0, 24.5],
      [-20.0, -32.2, -14.0, -14.5],
      [-20.0, -8.5, -14.0, -1.8],
      [-20.0, 1.8, -14.0, 8.5],
      [-20.0, 14.5, -14.0, 32.2],
      [-7.5, -32.2, -1.8, -16.0],
      [1.8, -32.2, 7.5, -16.0],
      [-7.5, 16.0, -2.0, 32.2],
      [2.0, 16.0, 7.5, 32.2],
      [14.0, -32.2, 20.0, -14.5],
      [14.0, -8.5, 20.0, -1.8],
      [14.0, 1.8, 20.0, 8.5],
      [14.0, 14.5, 20.0, 32.2],
      [26.0, -25.5, 41.0, -14.5],
      [26.0, -8.5, 41.0, -1.8],
      [26.0, 1.8, 41.0, 8.5],
      [26.0, 14.5, 41.0, 25.5],
      [-1.4, -1.5, 1.4, 1.5],
    ],
    cover: [
      { rect: [-32.0, -35.8, -29.4, -35.0], fill: 'rgba(186, 198, 214, 0.58)' },
      { rect: [29.4, -35.8, 32.0, -35.0], fill: 'rgba(186, 198, 214, 0.58)' },
      { rect: [-10.8, -9.8, -10.0, -7.2], fill: 'rgba(186, 198, 214, 0.58)' },
      { rect: [6.2, 7.4, 8.8, 8.2], fill: 'rgba(186, 198, 214, 0.58)' },
    ],
    upperLevel: [
      [-2.8, -15.6, 2.8, 15.6],
      [2.8, -4.6, 11.6, 4.6],
    ],
  },

  /* 2. CARGO REFINERY (104x76m 4-Silo Tank Farm + 3-Track Staggered Container Switchback + B1 Recessed East Drydock) */
  cargo_yard: {
    scale: 2.05,
    perimeter: [-52, -38, 52, 38],
    bgFill: 'rgba(14, 26, 40, 0.82)',
    borderStroke: 'rgba(142, 206, 248, 0.58)',
    wallFill: 'rgba(196, 214, 232, 0.50)',
    wallStroke: 'rgba(232, 244, 255, 0.64)',
    zones: [
      { rect: [-51.8, -37.8, -26.0, 37.8], fill: 'rgba(249, 115, 22, 0.14)' },
      { rect: [-10.0, -17.0, 6.0, -7.0], fill: 'rgba(245, 184, 61, 0.18)' },
      { rect: [30.0, -18.0, 48.0, 18.0], fill: 'rgba(14, 165, 233, 0.24)' },
    ],
    circles: [
      { cx: -39.5, cz: -22.5, r: 3.1, fill: 'rgba(164, 178, 196, 0.72)', stroke: 'rgba(245, 184, 61, 0.90)' },
      { cx: -39.5, cz: 22.5, r: 3.1, fill: 'rgba(164, 178, 196, 0.72)', stroke: 'rgba(245, 184, 61, 0.90)' },
      { cx: -34.5, cz: -7.2, r: 3.1, fill: 'rgba(164, 178, 196, 0.72)', stroke: 'rgba(249, 115, 22, 0.90)' },
      { cx: -34.5, cz: 7.2, r: 3.1, fill: 'rgba(164, 178, 196, 0.72)', stroke: 'rgba(249, 115, 22, 0.90)' },
    ],
    walls: [
      [-24.0, -29.0, -14.0, -23.0],
      [-8.0, -29.0, 4.0, -23.0],
      [10.0, -29.0, 22.0, -23.0],
      [29.0, -29.0, 42.0, -23.0],
      [-24.0, -17.0, -15.5, -10.5],
      [12.0, -15.5, 23.0, -9.5],
      [-24.0, -3.0, -13.0, 3.0],
      [19.5, 5.0, 27.5, 11.5],
      [-23.0, 8.2, -13.0, 14.2],
      [-24.0, 20.0, -12.0, 26.5],
      [-5.0, 20.0, 8.0, 26.5],
      [14.0, 20.0, 26.5, 26.5],
      [30.5, 22.5, 43.0, 28.5],
      // Drydock Keel Blocks
      [37.8, -9.2, 40.4, -6.2],
      [43.2, -3.5, 45.8, 3.5],
      [37.8, 6.2, 40.4, 9.2],
    ],
    cover: [
      { rect: [-9.5, 0.4, -6.8, 1.2], fill: 'rgba(245, 184, 61, 0.62)' },
      { rect: [7.2, -2.0, 9.8, -1.2], fill: 'rgba(180, 132, 84, 0.62)' },
      { rect: [-20.0, -33.6, -17.4, -32.8], fill: 'rgba(186, 198, 214, 0.60)' },
    ],
    upperLevel: [
      [-23.0, 8.2, -13.0, 14.2],
      [-13.0, 4.0, 16.5, 8.2],
      [12.0, -15.5, 23.0, -9.5],
      [12.0, -9.5, 16.5, 4.0],
    ],
  },

  /* 3. HELIOS METRO (96x80m Split-Level Subway Station + Skylit Marble Rotunda & Gold Vault + Server Lab + 2F Skybridge) */
  helios_vault: {
    scale: 2.15,
    perimeter: [-48, -40, 48, 40],
    bgFill: 'rgba(12, 18, 28, 0.84)',
    borderStroke: 'rgba(148, 210, 255, 0.58)',
    wallFill: 'rgba(204, 224, 246, 0.50)',
    wallStroke: 'rgba(186, 230, 253, 0.66)',
    zones: [
      { rect: [-47.8, -32.0, -16.0, 12.0], fill: 'rgba(6, 182, 212, 0.16)' },
      { rect: [-16.0, -32.0, 16.0, 12.0], fill: 'rgba(226, 238, 255, 0.22)' },
      { rect: [16.0, -32.0, 47.8, 12.0], fill: 'rgba(217, 119, 6, 0.16)' },
      { rect: [-47.8, 21.5, 47.8, 31.5], fill: 'rgba(30, 64, 110, 0.34)' },
      { rect: [-7.5, -15.5, 7.5, -2.5], fill: 'rgba(234, 179, 8, 0.24)' },
    ],
    circles: [
      { cx: -3.55, cz: -0.95, r: 1.7, fill: 'rgba(234, 179, 8, 0.72)', stroke: 'rgba(255, 244, 200, 0.92)' },
    ],
    walls: [
      [-47.8, 11.4, -38.0, 12.2],
      [-31.5, 11.4, -11.0, 12.2],
      [-4.5, 11.4, 4.5, 12.2],
      [11.0, 11.4, 31.5, 12.2],
      [38.0, 11.4, 47.8, 12.2],
      // Walk-through Metro Railcar silhouettes
      [-34.5, 22.4, -20.5, 25.4],
      [4.5, 27.4, 21.5, 30.4],
      // NW Data Center walls
      [-40.0, -32.0, -34.0, -14.0],
      [-40.0, -6.5, -34.0, 5.0],
      [-28.0, -32.0, -22.0, -20.0],
      [-28.0, -12.0, -22.0, -2.0],
      [-28.0, 2.0, -22.0, 5.5],
      // Gold Vault Core perimeter
      [-7.5, -15.5, -2.2, -14.7],
      [2.2, -15.5, 7.5, -14.7],
      [-7.5, -3.3, -2.2, -2.5],
      [2.2, -3.3, 7.5, -2.5],
      // NE Executive Wing walls
      [23.0, -11.0, 29.0, 4.5],
      [35.5, -11.0, 41.0, -3.0],
      [35.5, 1.0, 41.0, 5.5],
    ],
    cover: [
      { rect: [-47.8, 21.5, -41.5, 31.5], fill: 'rgba(218, 232, 248, 0.36)' },
      { rect: [-13.5, 21.5, -7.5, 31.5], fill: 'rgba(218, 232, 248, 0.36)' },
      { rect: [41.5, 21.5, 47.8, 31.5], fill: 'rgba(218, 232, 248, 0.36)' },
    ],
    upperLevel: [
      [20.0, -32.0, 46.0, -16.0],
      [9.5, -24.5, 20.0, -18.5],
    ],
  },

  /* 4. MIRAGE TUNNELS (96x80m Kasbah Bazaar Alleys & 2F Rooftops + Fountain Cloister + B1 Roofed Aqueduct Cisterns) */
  sandstorm_souk: {
    scale: 2.15,
    perimeter: [-48, -40, 48, 40],
    bgFill: 'rgba(42, 31, 20, 0.82)',
    borderStroke: 'rgba(245, 198, 124, 0.62)',
    wallFill: 'rgba(232, 196, 146, 0.50)',
    wallStroke: 'rgba(255, 226, 180, 0.66)',
    zones: [
      { rect: [-47.8, -39.6, -14.0, 39.6], fill: 'rgba(217, 119, 6, 0.16)' },
      { rect: [-14.0, -22.0, 14.0, 22.0], fill: 'rgba(253, 224, 158, 0.22)' },
      { rect: [19.0, -26.0, 41.0, 26.0], fill: 'rgba(20, 184, 166, 0.24)' },
    ],
    circles: [
      { cx: 0.0, cz: 0.0, r: 3.0, fill: 'rgba(34, 211, 238, 0.58)', stroke: 'rgba(255, 232, 188, 0.92)' },
    ],
    walls: [
      [-41.0, -32.0, -29.0, -18.0],
      [-41.0, -11.5, -29.0, -2.6],
      [-41.0, 2.6, -29.0, 11.5],
      [-41.0, 18.0, -29.0, 32.0],
      [-23.5, -32.0, -18.0, -21.0],
      [-23.5, -6.0, -18.0, 6.0],
      [-23.5, 21.0, -18.0, 32.0],
      [14.5, -32.0, 15.6, -15.5],
      [14.5, -8.5, 15.6, -1.9],
      [14.5, 1.9, 15.6, 8.5],
      [14.5, 15.5, 15.6, 32.0],
      // Subterranean Cistern Basilica Piers
      [23.3, -18.7, 24.7, -17.3],
      [29.3, -18.7, 30.7, -17.3],
      [35.3, -18.7, 36.7, -17.3],
      [23.3, -6.7, 24.7, -5.3],
      [29.3, -6.7, 30.7, -5.3],
      [35.3, -6.7, 36.7, -5.3],
      [23.3, 5.3, 24.7, 6.7],
      [29.3, 5.3, 30.7, 6.7],
      [35.3, 5.3, 36.7, 6.7],
      [23.3, 17.3, 24.7, 18.7],
      [29.3, 17.3, 30.7, 18.7],
      [35.3, 17.3, 36.7, 18.7],
    ],
    cover: [
      { rect: [-7.6, -9.4, -4.6, -7.8], fill: 'rgba(186, 154, 108, 0.62)' },
      { rect: [4.6, -9.4, 7.6, -7.8], fill: 'rgba(186, 154, 108, 0.62)' },
      { rect: [-7.6, 7.8, -4.6, 9.4], fill: 'rgba(186, 154, 108, 0.62)' },
      { rect: [4.6, 7.8, 7.6, 9.4], fill: 'rgba(186, 154, 108, 0.62)' },
    ],
    upperLevel: [
      [-41.0, -32.0, -29.0, 32.0],
      [-29.0, -14.0, -14.0, -9.4],
      [-29.0, 9.4, -14.0, 14.0],
      [-18.0, -14.0, -14.0, 14.0],
    ],
  },
};

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toShowcaseFocusSlot(slot: GunsmithSlotCategory): GunsmithFocusSlot {
  if (slot === 'optic' || slot === 'reticle') return 'optic';
  if (slot === 'barrel') return 'barrel';
  if (slot === 'grip') return 'grip';
  if (slot === 'camo') return 'camo';
  return 'overview';
}

type HexIconKind =
  | 'crosshair'
  | 'squad'
  | 'gun_game'
  | 'endless'
  | 'custom'
  | 'gunsmith'
  | 'settings'
  | 'play'
  | 'endrun'
  | 'leave';

const HEX_PLATE_OUTLINE_PATH =
  'M 3,14 L 14,14 L 22,22 L 66,22 L 78,10 L 304,10 L 316,22 L 316,38 L 314,40 L 314,50 L 316,52 L 316,61 L 311,66 L 14,66 L 3,55 Z';

const HEX_STARBURST_SVG = `
  <svg class="hex-starburst" viewBox="0 0 100 100" aria-hidden="true">
    <g fill="rgba(255,255,255,0.88)">
      <polygon points="50,50 47,2 53,2"/>
      <polygon points="50,50 66,5 72,8"/>
      <polygon points="50,50 84,18 88,24"/>
      <polygon points="50,50 94,36 96,43"/>
      <polygon points="50,50 96,57 94,64"/>
      <polygon points="50,50 88,76 84,82"/>
      <polygon points="50,50 72,92 66,95"/>
      <polygon points="50,50 53,98 47,98"/>
      <polygon points="50,50 34,95 28,92"/>
      <polygon points="50,50 16,82 12,76"/>
      <polygon points="50,50 6,64 4,57"/>
      <polygon points="50,50 4,43 6,36"/>
      <polygon points="50,50 12,24 16,18"/>
      <polygon points="50,50 28,8 34,5"/>
    </g>
  </svg>
`;

function renderHexIconSvg(icon: HexIconKind): string {
  switch (icon) {
    case 'crosshair':
      return `<svg class="hex-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
        <circle cx="12" cy="12" r="6.5"/>
        <path d="M12 2.5v4.2M12 17.3v4.2M2.5 12h4.2M17.3 12h4.2"/>
        <path d="M4.5 4.5l15 15M16.5 19.5h3v-3"/>
      </svg>`;
    case 'squad':
      return `<svg class="hex-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
        <path d="M4 15.5L12 8.5l8 7"/>
        <path d="M4 10.5L12 3.5l8 7"/>
        <path d="M8.5 19.5L12 16.5l3.5 3"/>
      </svg>`;
    case 'gun_game':
      return `<svg class="hex-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
        <path d="M4 18.5h5v-4h5v-4h6"/>
        <path d="M16.5 6.5L20 10.5l-3.5 4"/>
        <path d="M4 6.5l5.5 0M4 10.5l3 0"/>
      </svg>`;
    case 'endless':
      return `<svg class="hex-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M18.2 8.4a3.8 3.8 0 0 1 0 7.2c-2.6 0-4.4-2.6-6.2-3.6-1.8-1-3.6-3.6-6.2-3.6a3.8 3.8 0 0 0 0 7.2c2.6 0 4.4-2.6 6.2-3.6 1.8-1 3.6-3.6 6.2-3.6z"/>
      </svg>`;
    case 'custom':
      return `<svg class="hex-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" aria-hidden="true">
        <polygon points="12,3 20,12 12,21 4,12"/>
        <circle cx="12" cy="12" r="2.2" fill="currentColor"/>
        <path d="M12 6.5v3.3M12 14.2v3.3M6.5 12h3.3M14.2 12h3.3"/>
      </svg>`;
    case 'gunsmith':
      return `<svg class="hex-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
        <path d="M3 12.5h13.5l2.5-2h2v3h-2l-1.5 1.5H13l-1 4.5H9.5l.8-4.5H6.5L4 17H2.5l1.2-4.5z"/>
        <path d="M8.5 9.5h5v2.5h-5z"/>
      </svg>`;
    case 'settings':
      return `<svg class="hex-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" aria-hidden="true">
        <circle cx="12" cy="12" r="3.4"/>
        <path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M18.5 5.5l-1.9 1.9M7.4 16.6l-1.9 1.9"/>
      </svg>`;
    case 'play':
      return `<svg class="hex-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <polygon points="7,4.5 20,12 7,19.5"/>
      </svg>`;
    case 'endrun':
      return `<svg class="hex-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true">
        <path d="M4 19h16"/>
        <path d="M6.5 19v-5.5M12 19V9.5M17.5 19V5"/>
      </svg>`;
    case 'leave':
      return `<svg class="hex-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
        <path d="M10 4.5H5v15h5"/>
        <path d="M14.5 8l4.5 4-4.5 4M9.5 12h9"/>
      </svg>`;
  }
}

type ModeBadgeTone = 'ffa' | 'tdm' | 'gun_game' | 'endless' | 'custom';

function renderModeBadgePill(label: string, tone: ModeBadgeTone): string {
  return `<span class="mode-tag-pill ${tone}">${escapeHtml(label)}</span>`;
}

const GS_CARD_FRAME_SVG = `<svg class="gs-card-frame" viewBox="0 0 180 100" preserveAspectRatio="none" aria-hidden="true"><path d="M1,1 L169,1 L179,11 L179,92 L172,99 L58,99 L49,94 L11,94 L1,85 Z" fill="none" vector-effect="non-scaling-stroke"/></svg>`;

function renderWeaponSilhouetteSvg(weaponId: WeaponId, weaponClass: WeaponClass): string {
  if (weaponClass === 'melee') {
    if (weaponId === 'knife_karambit') {
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M36 22a6 6 0 1 1 6-6 6 6 0 0 1-6 6zm0-9a3 3 0 1 0 3 3 3 3 0 0 0-3-3z"/>
        <path d="M41 13c7-3 15-4 22-2 10 3 18 9 24 17-8-3-16-6-25-7-8-1-15 0-21 2z"/>
      </svg>`;
    }
    if (weaponId === 'knife_butterfly') {
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M24 11h32v4H24zm0 8h32v4H24zm34-6h30l12 4-12 4H58z"/>
        <rect x="30" y="12.2" width="5" height="1.6" fill="#0c121b"/>
        <rect x="40" y="12.2" width="5" height="1.6" fill="#0c121b"/>
        <rect x="30" y="20.2" width="5" height="1.6" fill="#0c121b"/>
        <rect x="40" y="20.2" width="5" height="1.6" fill="#0c121b"/>
      </svg>`;
    }
    if (weaponId === 'knife_hatchet') {
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M24 16h54v4H24z"/>
        <path d="M68 6h14c4 5 5 12 3 19l-14-3v-7h-6l-4-3 7-6z"/>
      </svg>`;
    }
    return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
      <path d="M24 14h26v6H24zm26-3h4v12h-4zm4 2h32c7 0 12 2 16 5-5 2-11 3-17 3H54z"/>
    </svg>`;
  }

  switch (weaponClass) {
    case 'sniper':
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M6 15h17l4-3h29l3-3h18v3h38v2.6h-5v1.6h-33v2.3H61l-1 6h-8l1-6h-7l-4 7h-6l3-7H25l-4 5H6v-9.5z"/>
        <path d="M35 8h25v3H35zm41 11l6 7h-2.5l-5.5-7z"/>
      </svg>`;
    case 'dmr':
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M9 14h18l4-2.5h33l2 2h43v3H68v2.5H59l-1.5 7H50l1-7h-8l-3.5 7H34l2.5-7H24l-3 5H9z"/>
        <path d="M37 8.5h18v2.6H37z"/>
      </svg>`;
    case 'lmg':
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M8 14h16l3-3h40l3 2h38v3.5H76v2.5H65v8H49v-8h-8l-3 7h-6l2.5-7H23l-3 5H8z"/>
        <path d="M39 7.5h15v2.2H39zm45 12l5 6.5h-2.4l-4.6-6.5z"/>
      </svg>`;
    case 'shotgun':
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M12 16l16-3h77v3.2H65v2.8H40l-4 7h-6l3-7h-7l-14 4z"/>
        <rect x="64" y="16.8" width="26" height="3.2" opacity="0.82"/>
      </svg>`;
    case 'smg':
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M22 14h16l3-2.5h33l2 2h22v3.5H76v2.5h-9l-2 9h-6l1.5-9H48l-3 7h-6l2.5-7H34l-10 5-2-3.5 10-5V14z"/>
        <rect x="75" y="19.5" width="4" height="6" opacity="0.82"/>
      </svg>`;
    case 'machine_pistol':
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M32 12h40v3h14v3H72v2H56l-3 10h-7l2.5-10H38l-3 8h-6l3-10z"/>
      </svg>`;
    case 'sidearm':
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M34 11h48v6.5H56l-4 11.5h-9.5l3.5-11.5H34z"/>
        <rect x="52" y="17.5" width="9" height="4" fill="none" stroke="currentColor" stroke-width="1.6"/>
      </svg>`;
    case 'assault_rifle':
    default:
      return `<svg class="gs-opt-silhouette" viewBox="0 0 120 34" fill="currentColor" aria-hidden="true">
        <path d="M10 14h18l4-2.5h33l2 2h38v3H72v2.8H62l2.5 8.2h-7l-3-8.2H44l-3.5 7.2h-6l3-7.2H25l-3 5H10z"/>
        <path d="M38 9h14v2.3H38z"/>
      </svg>`;
  }
}

function renderHexPlateCard(opts: {
  id?: string;
  extraClass?: string;
  attrs?: string;
  icon: HexIconKind;
  title: string;
  subtitle?: string;
  badgeText?: string;
  badgeTone?: ModeBadgeTone;
  active?: boolean;
  primary?: boolean;
  danger?: boolean;
  compact?: boolean;
  cta?: boolean;
  hidden?: boolean;
}): string {
  const classes = [
    'hex-plate-btn',
    opts.compact ? 'compact' : '',
    opts.cta ? 'cta' : '',
    opts.active ? 'selected' : '',
    opts.primary ? 'primary' : '',
    opts.danger ? 'danger' : '',
    opts.extraClass ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  const idAttr = opts.id ? `id="${opts.id}"` : '';
  const styleAttr = opts.hidden ? 'style="display:none;"' : '';
  const badgeHtml =
    opts.badgeText && opts.badgeTone ? renderModeBadgePill(opts.badgeText, opts.badgeTone) : '';
  return `
    <button type="button" class="${classes}" ${idAttr} ${opts.attrs ?? ''} ${styleAttr}>
      <span class="hex-plate-glass" aria-hidden="true"><span class="hex-plate-sheen"></span></span>
      <svg class="hex-plate-outline" viewBox="0 0 320 76" preserveAspectRatio="none" aria-hidden="true">
        <path d="${HEX_PLATE_OUTLINE_PATH}" fill="none" vector-effect="non-scaling-stroke"/>
      </svg>
      <span class="hex-badge" aria-hidden="true">
        ${HEX_STARBURST_SVG}
        <svg class="hex-inner-ring" viewBox="0 0 100 112" aria-hidden="true">
          <polygon points="50,4 94,29 94,83 50,108 6,83 6,29" fill="none" vector-effect="non-scaling-stroke"/>
        </svg>
        ${renderHexIconSvg(opts.icon)}
      </span>
      <span class="hex-plate-copy">
        <span class="hex-plate-title">${escapeHtml(opts.title)}</span>
        ${
          opts.subtitle || badgeHtml
            ? `<span class="hex-plate-sub-row">${badgeHtml}${opts.subtitle ? `<span class="hex-plate-sub">${escapeHtml(opts.subtitle)}</span>` : ''}</span>`
            : ''
        }
      </span>
    </button>
  `;
}

function shortWeaponLabel(weaponId: WeaponId): string {
  const shortMap: Partial<Record<WeaponId, string>> = {
    awm_338: 'AWM .338',
    barrett_50: 'M82A1 .50',
    m249_saw: 'M249 SAW',
    deagle_50: 'DEAGLE .50',
    m870_breach: 'M870 TAC',
    super_shorty: 'SHORTY',
    knife_karambit: 'KARAMBIT',
    knife_bayonet: 'M9 BAYO',
    knife_butterfly: 'BALISONG',
    knife_hatchet: 'TOMAHAWK',
  };
  return shortMap[weaponId] ?? WEAPONS[weaponId]?.name ?? weaponId.toUpperCase();
}

interface DamageArcItem {
  el: HTMLElement;
  angleRad: number;
  lifeSec: number;
  maxLifeSec: number;
}

/**
 * SUPERSTRIKE — Frosted Ice-Glass & Pointy-Top Hex Tactical UI & 3D Gunsmith Controller.
 * Pure composited gradient glass, crisp vector SVG outlines, zero blur, zero AI filler.
 */
export class RangeHud {
  private readonly hudRoot: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly callbacks: RangeHudCallbacks;

  private loadout: WeaponLoadout;
  private primaryLoadout: WeaponLoadout;
  private secondaryLoadout: WeaponLoadout;
  private knifeLoadout: WeaponLoadout;
  private previewLoadout: WeaponLoadout | null = null;
  private settings: PlayerSettings;
  private gunsmithWeaponSlot: GunsmithWeaponSlot = 'primary';

  /* Shell & Overlay State */
  private shellOpen = false;
  private shellTab: ShellTabId = 'play';
  private gunsmithOpenedMidMatch = false;
  private activeGunsmithSlot: GunsmithSlotCategory = 'weapon';
  private selectedMode: 'ffa' | 'tdm' | 'gun_game' | 'endless' = 'ffa';
  private selectedSide: TeamSide = 'attacker';
  private currentMapId: MapId = 'killbox_maze';
  private loadingLobbyMapId: MapId | null = null;
  private pauseMenuOpen = false;
  private scoreboardOpen = false;
  private settingsTab: SettingsTabId = 'controls';
  private capturingKeybindAction: KeybindAction | null = null;
  private suppressEngageHint = false;
  private p2pTransport: P2pTransportMode =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? 'local_webrtc'
      : 'nostr';
  private p2pSnap: P2pSessionSnapshot | null = null;
  private p2pJoinCodeInput = '';
  private lanSnap: LanDiscoverySnapshot | null = null;
  private lanHostMode: 'ffa' | 'tdm' = 'ffa';
  private lanUsernameDraft = '';
  private lanUsernameError = '';
  private lanGroupDraft = '';
  private latestMatchSnap: MatchHudSnapshot | null = null;
  private lastHoverSoundMs = 0;

  /* In-Game HUD Elements */
  private hudLayerEl!: HTMLElement;
  private radarCanvas!: HTMLCanvasElement;
  private radarCtx!: CanvasRenderingContext2D;
  private sectorFloorEl!: HTMLElement;
  private sectorNameEl!: HTMLElement;
  private compassTapeEl!: HTMLElement;
  private compassHeadingEl!: HTMLElement;
  private matchClockEl!: HTMLElement;
  private ggStripEl!: HTMLElement;
  private ggTierPillEl!: HTMLElement;
  private ggNextEl!: HTMLElement;
  private ggPipsEl!: HTMLElement;
  private ggPipEls: HTMLElement[] = [];
  private phaseToastEl!: HTMLElement;
  private killfeedEl!: HTMLElement;
  private perfStripEl!: HTMLElement;
  private scoreBarsEl!: HTMLElement;
  private avatarSlotEl!: HTMLElement;
  private stanceTagEl!: HTMLElement;
  private hpNumEl!: HTMLElement;
  private hpMaxEl!: HTMLElement;
  private hpFillEl!: HTMLElement;
  private streakChipEl!: HTMLElement;
  private ammoMagEl!: HTMLElement;
  private ammoSlashEl!: HTMLElement;
  private ammoResEl!: HTMLElement;
  private weaponMetaNameEl!: HTMLElement;
  private weaponMetaTagEl!: HTMLElement;
  private slot1El!: HTMLElement;
  private slot2El!: HTMLElement;
  private slot3El!: HTMLElement;
  private slotFragEl!: HTMLElement;
  private slotGunsmithEl!: HTMLElement;
  private scopeZoomEl!: HTMLElement;
  private scopeZoomValEl!: HTMLElement;
  private scopeZoomHintEl!: HTMLElement;
  private btnInstantRespawnEl!: HTMLElement;
  private btnDeathGunsmithEl!: HTMLElement;
  private crosshairEl!: HTMLElement;
  private hitmarkerEl!: HTMLElement;
  private scorePopupsEl!: HTMLElement;
  private damageArcsEl!: HTMLElement;
  private scopeVignetteEl!: HTMLElement;
  private lowHpVignetteEl!: HTMLElement;
  private centerPromptEl!: HTMLElement;
  private iffLayerEl!: HTMLElement;
  private deathCardEl!: HTMLElement;
  private deathKillerEl!: HTMLElement;
  private deathMetaEl!: HTMLElement;
  private deathBarFillEl!: HTMLElement;

  /* Shell & Modal Elements */
  private shellEl!: HTMLElement;
  private brandSubEl!: HTMLElement;
  private topNavEl!: HTMLElement;
  private topbarRightEl!: HTMLElement;
  private shellContentEl!: HTMLElement;
  private paneElByTab!: Record<ShellTabId, HTMLElement>;
  private readonly dirtyTabs: Record<ShellTabId, boolean> = {
    play: true,
    gunsmith: true,
    lobby: true,
    settings: true,
  };
  private topNavMidMatchMode: boolean | null = null;
  private lastTopbarRightSig = '';
  private hoverPreviewTimer: number | null = null;
  private suppressHoverUntilMs = 0;
  private hoverPreviewDispatched = false;
  private scoreboardEl!: HTMLElement;
  private scoreboardInnerEl!: HTMLElement;
  private pauseEl!: HTMLElement;
  private pauseEndEndlessEl!: HTMLButtonElement;
  private victoryEl!: HTMLElement;
  private victoryInnerEl!: HTMLElement;
  private loadingEl!: HTMLElement;
  private loadingTitleEl!: HTMLElement;
  private loadingSubEl!: HTMLElement;
  private readonly gsCalloutPins = new Map<'optic' | 'barrel' | 'grip' | 'camo', HTMLButtonElement>();

  /* Timers & Diffing Caches (zero DOM thrashing per frame) */
  private finalKillcamActive = false;
  private hitmarkerTimer = 0;
  private phaseToastTimer = 0;
  private lastPhaseBannerText = '';
  private lastGunGameStripHash = '';
  private lastKillfeedHash = '';
  private lastScoreHash = '';
  private lastStanceHash = '';
  private lastIffHash = '';
  private lastVictoryHash = '';
  private lastScoreboardHash = '';
  private radarAccumSec = 0;
  private readonly damageArcs: DamageArcItem[] = [];
  private readonly keydownHandler: (e: KeyboardEvent) => void;
  private readonly keyupHandler: (e: KeyboardEvent) => void;

  constructor(
    hudRoot: HTMLElement,
    uiRoot: HTMLElement,
    initialLoadout: WeaponLoadout,
    initialSettings: PlayerSettings,
    callbacks: RangeHudCallbacks,
  ) {
    this.hudRoot = hudRoot;
    this.uiRoot = uiRoot;
    const normalizedInitial: WeaponLoadout = {
      camo: 'matte_black',
      reticleColor: 'red',
      ...initialLoadout,
    };
    this.loadout = { ...normalizedInitial };
    this.primaryLoadout =
      !isMeleeWeapon(normalizedInitial.weaponId) && !isSecondaryWeapon(normalizedInitial.weaponId)
        ? { ...normalizedInitial }
        : {
            weaponId: 'm4_cqb',
            ...WEAPONS.m4_cqb.defaultAttachments,
            camo: 'matte_black',
            reticleColor: 'red',
          };
    this.secondaryLoadout = isSecondaryWeapon(normalizedInitial.weaponId)
      ? { ...normalizedInitial }
      : {
          weaponId: 'p226_tac',
          ...WEAPONS.p226_tac.defaultAttachments,
          camo: 'matte_black',
          reticleColor: 'red',
        };
    this.knifeLoadout = isMeleeWeapon(normalizedInitial.weaponId)
      ? { ...normalizedInitial }
      : {
          weaponId: 'knife_karambit',
          ...WEAPONS.knife_karambit.defaultAttachments,
          camo: 'matte_black',
          reticleColor: 'red',
        };
    this.gunsmithWeaponSlot = isMeleeWeapon(normalizedInitial.weaponId)
      ? 'melee'
      : isSecondaryWeapon(normalizedInitial.weaponId)
        ? 'secondary'
        : 'primary';

    this.settings = {
      ...initialSettings,
      keybinds: { ...initialSettings.keybinds },
    };
    this.callbacks = callbacks;

    this.buildInGameHudDom();
    this.buildShellAndModalsDom();
    this.syncDynamicHudKeycaps();

    this.keydownHandler = (e: KeyboardEvent) => this.handleWindowKeyDown(e);
    this.keyupHandler = (e: KeyboardEvent) => this.handleWindowKeyUp(e);
    window.addEventListener('keydown', this.keydownHandler, true);
    window.addEventListener('keyup', this.keyupHandler, true);
  }

  private playUiSound(kind: UiSoundKind): void {
    if (kind === 'hover') {
      const now = performance.now();
      if (now - this.lastHoverSoundMs < 45) return;
      this.lastHoverSoundMs = now;
    }
    this.callbacks.onUiSound?.(kind);
  }

  private triggerPop(el: Element | null): void {
    if (!(el instanceof HTMLElement)) return;
    if (el.classList.contains('ui-pop')) {
      el.classList.remove('ui-pop');
      requestAnimationFrame(() => {
        if (!el.isConnected) return;
        el.classList.add('ui-pop');
        el.addEventListener('animationend', () => el.classList.remove('ui-pop'), { once: true });
      });
      return;
    }
    el.classList.add('ui-pop');
    el.addEventListener('animationend', () => el.classList.remove('ui-pop'), { once: true });
  }

  private bindHoverSound(root: ParentNode, selector: string): void {
    root.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      el.addEventListener('mouseenter', () => {
        if ((el as HTMLButtonElement).disabled) return;
        this.playUiSound('hover');
      });
    });
  }

  /* =========================================================================
   * DOM CONSTRUCTION
   * ========================================================================= */

  private buildInGameHudDom(): void {
    this.hudRoot.innerHTML = `
      <div class="hud-live-layer" id="hud-live-layer">
        <div class="hud-scope-vignette" id="hud-scope-vignette"></div>
        <div class="hud-scope-zoom" id="hud-scope-zoom">
          <span class="hud-scope-zoom-val" id="hud-scope-zoom-val">1.5X</span>
          <span class="hud-scope-zoom-hint" id="hud-scope-zoom-hint">SCROLL · 1.5–6.0X</span>
        </div>
        <div class="hud-low-hp-vignette" id="hud-low-hp-vignette"></div>
        <div class="hud-iff-layer" id="hud-iff-layer"></div>

        <!-- Top-Left: Square Tactical Radar (dynamic rotating N indicator rendered on canvas) -->
        <div class="hud-radar-cluster">
          <div class="hud-radar-frame">
            <canvas class="hud-radar-canvas" id="hud-radar-canvas" width="172" height="172"></canvas>
          </div>
          <div class="hud-sector-callout">
            <span class="hud-sector-floor" id="hud-sector-floor">1F</span>
            <span id="hud-sector-name">CENTRAL ATRIUM</span>
          </div>
        </div>

        <!-- Top-Center: Borderless Scrolling Compass Tape -->
        <div class="hud-compass-cluster">
          <div class="hud-compass-viewport">
            <div class="hud-compass-tape" id="hud-compass-tape"></div>
          </div>
          <div class="hud-compass-caret"></div>
          <div class="hud-compass-heading" id="hud-compass-heading">N 000°</div>
          <div class="hud-match-clock" id="hud-match-clock">10:00</div>
          <div class="hud-gungame-strip" id="hud-gungame-strip" style="display:none;">
            <div class="hud-gg-meta-row">
              <span class="hud-gg-tier-pill" id="hud-gg-tier-pill">TIER 01 / 16</span>
              <span class="hud-gg-sep" aria-hidden="true">·</span>
              <span class="hud-gg-next" id="hud-gg-next">NEXT: AK-12 TAC</span>
            </div>
            <div class="hud-gg-pips" id="hud-gg-pips" aria-hidden="true"></div>
          </div>
          <div class="hud-phase-toast" id="hud-phase-toast"></div>
        </div>

        <!-- Top-Right: Floating Borderless Killfeed -->
        <div class="hud-perf-strip" id="hud-perf-strip"></div>
        <div class="hud-killfeed" id="hud-killfeed"></div>

        <!-- Center Screen: Crosshair, Hitmarker, Directional Damage Arcs & Score Popups -->
        <div class="hud-crosshair" id="hud-crosshair">
          <span class="xh-line xh-top"></span>
          <span class="xh-line xh-bottom"></span>
          <span class="xh-line xh-left"></span>
          <span class="xh-line xh-right"></span>
          <span class="xh-dot"></span>
        </div>

        <div class="hud-hitmarker" id="hud-hitmarker">
          <svg viewBox="0 0 26 26" fill="none">
            <line x1="4" y1="4" x2="10" y2="10"/>
            <line x1="22" y1="4" x2="16" y2="10"/>
            <line x1="4" y1="22" x2="10" y2="16"/>
            <line x1="22" y1="22" x2="16" y2="16"/>
          </svg>
        </div>

        <div class="hud-score-popups" id="hud-score-popups"></div>
        <div class="hud-damage-arcs" id="hud-damage-arcs"></div>
        <div class="hud-center-prompt" id="hud-center-prompt"></div>

        <!-- Death / Instant Respawn Banner -->
        <div class="hud-death-card" id="hud-death-card">
          <div class="death-kicker">ELIMINATED BY</div>
          <div class="death-killer" id="death-killer">VOLT</div>
          <div class="death-meta" id="death-meta">MP7A2 · 12.4M</div>
          <div class="death-bar-track"><div class="death-bar-fill" id="death-bar-fill"></div></div>
          <div class="death-actions">
            <button type="button" class="death-btn primary" id="btn-instant-respawn">[SPACE] RESPAWN</button>
            <button type="button" class="death-btn" id="btn-death-gunsmith">[B] GUNSMITH</button>
          </div>
        </div>

        <!-- Bottom-Left: Live 3D Corner Operator Avatar + Health & Match Score Progress -->
        <div class="hud-bottom-left">
          <div class="hud-score-bars" id="hud-score-bars"></div>
          <div class="hud-hp-row">
            <div class="hud-stance-wrap">
              <div class="hud-avatar-slot" id="hud-avatar-slot"></div>
              <div class="hud-stance-tag" id="hud-stance-tag">STAND</div>
            </div>
            <div class="hud-hp-block">
              <div class="hud-hp-header">
                <div class="hud-hp-readout">
                  <div class="hud-hp-num" id="hud-hp-num">100</div>
                  <div class="hud-hp-max" id="hud-hp-max"></div>
                </div>
                <div class="hud-streak-chip" id="hud-streak-chip"></div>
              </div>
              <div class="hud-hp-track">
                <div class="hud-hp-fill" id="hud-hp-fill"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- Bottom-Right: Ammo & Keycap Strip -->
        <div class="hud-bottom-right">
          <div class="hud-ammo-readout">
            <span class="hud-ammo-mag" id="hud-ammo-mag">30</span>
            <span class="hud-ammo-slash" id="hud-ammo-slash">/</span>
            <span class="hud-ammo-reserve" id="hud-ammo-res">150</span>
          </div>
          <div class="hud-weapon-meta">
            <span id="hud-weapon-name">M4A1 CQB</span>
            <span class="hud-weapon-tag" id="hud-weapon-tag">HOLO</span>
          </div>
          <div class="hud-keycap-strip">
            <span class="hud-slot-pill active" id="hud-slot-1"><span class="hud-keycap">1</span>PRIMARY</span>
            <span class="hud-slot-pill" id="hud-slot-2"><span class="hud-keycap">2</span>SIDEARM</span>
            <span class="hud-slot-pill" id="hud-slot-3"><span class="hud-keycap">3</span>KNIFE</span>
            <span class="hud-slot-pill" id="hud-slot-frag"><span class="hud-keycap">G</span>FRAG</span>
            <span class="hud-slot-pill" id="hud-slot-gunsmith"><span class="hud-keycap">B</span>GUNSMITH</span>
          </div>
        </div>
      </div>
    `;

    this.hudLayerEl = this.hudRoot.querySelector('#hud-live-layer')!;
    this.radarCanvas = this.hudRoot.querySelector('#hud-radar-canvas')!;
    this.radarCtx = this.radarCanvas.getContext('2d')!;
    this.sectorFloorEl = this.hudRoot.querySelector('#hud-sector-floor')!;
    this.sectorNameEl = this.hudRoot.querySelector('#hud-sector-name')!;
    this.compassTapeEl = this.hudRoot.querySelector('#hud-compass-tape')!;
    this.compassHeadingEl = this.hudRoot.querySelector('#hud-compass-heading')!;
    this.matchClockEl = this.hudRoot.querySelector('#hud-match-clock')!;
    this.ggStripEl = this.hudRoot.querySelector('#hud-gungame-strip')!;
    this.ggTierPillEl = this.hudRoot.querySelector('#hud-gg-tier-pill')!;
    this.ggNextEl = this.hudRoot.querySelector('#hud-gg-next')!;
    this.ggPipsEl = this.hudRoot.querySelector('#hud-gg-pips')!;
    this.ggPipEls = [];
    for (let i = 0; i < 16; i++) {
      const pip = document.createElement('span');
      pip.className = i === 15 ? 'hud-gg-pip final-cap' : 'hud-gg-pip';
      this.ggPipsEl.appendChild(pip);
      this.ggPipEls.push(pip);
    }
    this.phaseToastEl = this.hudRoot.querySelector('#hud-phase-toast')!;
    this.killfeedEl = this.hudRoot.querySelector('#hud-killfeed')!;
    this.perfStripEl = this.hudRoot.querySelector('#hud-perf-strip')!;
    this.scoreBarsEl = this.hudRoot.querySelector('#hud-score-bars')!;
    this.avatarSlotEl = this.hudRoot.querySelector('#hud-avatar-slot')!;
    this.stanceTagEl = this.hudRoot.querySelector('#hud-stance-tag')!;
    this.hpNumEl = this.hudRoot.querySelector('#hud-hp-num')!;
    this.hpMaxEl = this.hudRoot.querySelector('#hud-hp-max')!;
    this.hpFillEl = this.hudRoot.querySelector('#hud-hp-fill')!;
    this.streakChipEl = this.hudRoot.querySelector('#hud-streak-chip')!;
    this.ammoMagEl = this.hudRoot.querySelector('#hud-ammo-mag')!;
    this.ammoSlashEl = this.hudRoot.querySelector('#hud-ammo-slash')!;
    this.ammoResEl = this.hudRoot.querySelector('#hud-ammo-res')!;
    this.weaponMetaNameEl = this.hudRoot.querySelector('#hud-weapon-name')!;
    this.weaponMetaTagEl = this.hudRoot.querySelector('#hud-weapon-tag')!;
    this.slot1El = this.hudRoot.querySelector('#hud-slot-1')!;
    this.slot2El = this.hudRoot.querySelector('#hud-slot-2')!;
    this.slot3El = this.hudRoot.querySelector('#hud-slot-3')!;
    this.slotFragEl = this.hudRoot.querySelector('#hud-slot-frag')!;
    this.slotGunsmithEl = this.hudRoot.querySelector('#hud-slot-gunsmith')!;
    this.scopeZoomEl = this.hudRoot.querySelector('#hud-scope-zoom')!;
    this.scopeZoomValEl = this.hudRoot.querySelector('#hud-scope-zoom-val')!;
    this.scopeZoomHintEl = this.hudRoot.querySelector('#hud-scope-zoom-hint')!;
    this.btnInstantRespawnEl = this.hudRoot.querySelector('#btn-instant-respawn')!;
    this.btnDeathGunsmithEl = this.hudRoot.querySelector('#btn-death-gunsmith')!;
    this.crosshairEl = this.hudRoot.querySelector('#hud-crosshair')!;
    this.hitmarkerEl = this.hudRoot.querySelector('#hud-hitmarker')!;
    this.scorePopupsEl = this.hudRoot.querySelector('#hud-score-popups')!;
    this.damageArcsEl = this.hudRoot.querySelector('#hud-damage-arcs')!;
    this.scopeVignetteEl = this.hudRoot.querySelector('#hud-scope-vignette')!;
    this.lowHpVignetteEl = this.hudRoot.querySelector('#hud-low-hp-vignette')!;
    this.centerPromptEl = this.hudRoot.querySelector('#hud-center-prompt')!;
    this.iffLayerEl = this.hudRoot.querySelector('#hud-iff-layer')!;
    this.deathCardEl = this.hudRoot.querySelector('#hud-death-card')!;
    this.deathKillerEl = this.hudRoot.querySelector('#death-killer')!;
    this.deathMetaEl = this.hudRoot.querySelector('#death-meta')!;
    this.deathBarFillEl = this.hudRoot.querySelector('#death-bar-fill')!;

    this.btnInstantRespawnEl.addEventListener('click', () => {
      this.playUiSound('confirm');
      this.callbacks.onRequestInstantRespawn?.();
      this.callbacks.onRequestLock();
    });
    this.btnDeathGunsmithEl.addEventListener('click', () => {
      this.playUiSound('click');
      this.openGunsmith(true);
    });

    const labels: Record<number, string> = {
      0: 'N',
      45: 'NE',
      90: 'E',
      135: 'SE',
      180: 'S',
      225: 'SW',
      270: 'W',
      315: 'NW',
    };
    let tapeHtml = '';
    for (let deg = 0; deg < 1080; deg += 15) {
      const norm = deg % 360;
      const card = labels[norm];
      const isCard = Boolean(card);
      tapeHtml += `<div class="hud-compass-tick ${isCard ? 'cardinal' : ''}"><span>${card ?? norm}</span><span class="tick-mark"></span></div>`;
    }
    this.compassTapeEl.innerHTML = tapeHtml;
  }

  private buildShellAndModalsDom(): void {
    const initialMapName = MAP_CATALOG[this.currentMapId]?.name ?? 'KILLBOX';
    this.uiRoot.innerHTML = `
      <!-- Main Lobby / Dedicated 3D Gunsmith / Custom Lobby / Settings Shell -->
      <div class="fps-shell" id="fps-shell">
        <header class="fps-topbar">
          <div class="fps-brand-group">
            <div class="fps-brand-title">SUPERSTRIKE</div>
            <div class="fps-brand-sub" id="fps-brand-sub">${escapeHtml(initialMapName)}</div>
          </div>
          <nav class="fps-nav-tabs" id="fps-nav-tabs"></nav>
          <div class="fps-topbar-right" id="fps-topbar-right"></div>
        </header>
        <div id="fps-shell-content" style="flex:1;display:flex;flex-direction:column;min-height:0;"></div>
      </div>

      <!-- TAB Scoreboard -->
      <div class="fps-scoreboard" id="fps-scoreboard">
        <div class="sb-container" id="fps-scoreboard-inner"></div>
      </div>

      <!-- ESC Pause Overlay -->
      <div class="fps-pause-overlay" id="fps-pause-overlay">
        <div class="pause-stack">
          <div class="pause-title">PAUSED</div>
          ${renderHexPlateCard({
            id: 'pause-resume',
            icon: 'play',
            title: 'RESUME MATCH',
            subtitle: 'RETURN TO COMBAT',
            primary: true,
            compact: true,
          })}
          ${renderHexPlateCard({
            id: 'pause-gunsmith',
            icon: 'gunsmith',
            title: 'GUNSMITH [B]',
            subtitle: 'LOADOUT & OPTICS',
            compact: true,
          })}
          ${renderHexPlateCard({
            id: 'pause-settings',
            icon: 'settings',
            title: 'SETTINGS',
            subtitle: 'CONTROLS · DISPLAY · AUDIO',
            compact: true,
          })}
          ${renderHexPlateCard({
            id: 'pause-end-endless',
            icon: 'endrun',
            title: 'END RUN & STATS',
            subtitle: 'CONCLUDE ENDLESS RUN',
            danger: true,
            compact: true,
            hidden: true,
          })}
          ${renderHexPlateCard({
            id: 'pause-lobby',
            icon: 'leave',
            title: 'LEAVE TO LOBBY',
            subtitle: 'EXIT CURRENT MATCH',
            danger: true,
            compact: true,
          })}
        </div>
      </div>

      <!-- Post-Match Analytics & Graphs Overlay -->
      <div class="fps-victory-overlay" id="fps-victory-overlay">
        <div class="victory-card" id="fps-victory-inner"></div>
      </div>

      <!-- Loading / Map Transition Overlay -->
      <div class="fps-loading-overlay" id="fps-loading-overlay">
        <div class="loading-title" id="fps-loading-title">DEPLOYING</div>
        <div class="loading-sub" id="fps-loading-sub">${escapeHtml(initialMapName)}</div>
      </div>
    `;

    this.shellEl = this.uiRoot.querySelector('#fps-shell')!;
    this.brandSubEl = this.uiRoot.querySelector('#fps-brand-sub')!;
    this.topNavEl = this.uiRoot.querySelector('#fps-nav-tabs')!;
    this.topbarRightEl = this.uiRoot.querySelector('#fps-topbar-right')!;
    this.shellContentEl = this.uiRoot.querySelector('#fps-shell-content')!;
    const makeShellPane = (tab: ShellTabId): HTMLElement => {
      const el = document.createElement('div');
      el.dataset.shellPane = tab;
      el.style.cssText = 'flex:1;display:flex;flex-direction:column;min-height:0;';
      return el;
    };
    this.paneElByTab = {
      play: makeShellPane('play'),
      gunsmith: makeShellPane('gunsmith'),
      lobby: makeShellPane('lobby'),
      settings: makeShellPane('settings'),
    };
    this.scoreboardEl = this.uiRoot.querySelector('#fps-scoreboard')!;
    this.scoreboardInnerEl = this.uiRoot.querySelector('#fps-scoreboard-inner')!;
    this.pauseEl = this.uiRoot.querySelector('#fps-pause-overlay')!;
    this.pauseEndEndlessEl = this.uiRoot.querySelector('#pause-end-endless')!;
    this.victoryEl = this.uiRoot.querySelector('#fps-victory-overlay')!;
    this.victoryInnerEl = this.uiRoot.querySelector('#fps-victory-inner')!;
    this.loadingEl = this.uiRoot.querySelector('#fps-loading-overlay')!;
    this.loadingTitleEl = this.uiRoot.querySelector('#fps-loading-title')!;
    this.loadingSubEl = this.uiRoot.querySelector('#fps-loading-sub')!;

    this.bindHoverSound(this.pauseEl, '.hex-plate-btn');

    this.uiRoot.querySelector('#pause-resume')?.addEventListener('click', (e) => {
      this.triggerPop(e.currentTarget as Element);
      this.playUiSound('confirm');
      this.setPauseMenuOpen(false);
      this.callbacks.onRequestLock();
    });
    this.uiRoot.querySelector('#pause-gunsmith')?.addEventListener('click', (e) => {
      this.triggerPop(e.currentTarget as Element);
      this.playUiSound('click');
      this.pauseMenuOpen = false;
      this.pauseEl.classList.remove('open');
      this.openGunsmith(true);
    });
    this.uiRoot.querySelector('#pause-settings')?.addEventListener('click', (e) => {
      this.triggerPop(e.currentTarget as Element);
      this.playUiSound('click');
      this.pauseMenuOpen = false;
      this.pauseEl.classList.remove('open');
      this.gunsmithOpenedMidMatch = true;
      this.openShellTab('settings');
    });
    this.pauseEndEndlessEl.addEventListener('click', (e) => {
      this.triggerPop(e.currentTarget as Element);
      this.playUiSound('confirm');
      this.pauseMenuOpen = false;
      this.pauseEl.classList.remove('open');
      this.callbacks.onEndEndlessRun?.();
    });
    this.uiRoot.querySelector('#pause-lobby')?.addEventListener('click', (e) => {
      this.triggerPop(e.currentTarget as Element);
      this.playUiSound('click');
      this.pauseMenuOpen = false;
      this.pauseEl.classList.remove('open');
      this.gunsmithOpenedMidMatch = false;
      this.callbacks.onReturnToSandbox?.();
      this.openShellTab('play');
    });
  }

  /* =========================================================================
   * SHELL NAVIGATION & STATE MANAGEMENT
   * ========================================================================= */

  private clearHoverPreview(notify = true): void {
    if (this.hoverPreviewTimer !== null) {
      window.clearTimeout(this.hoverPreviewTimer);
      this.hoverPreviewTimer = null;
    }
    const hadPreview = this.previewLoadout !== null || this.hoverPreviewDispatched;
    this.previewLoadout = null;
    this.hoverPreviewDispatched = false;
    if (notify && hadPreview) {
      this.callbacks.onPreviewLoadout?.(null);
    }
  }

  private openShellTab(tab: ShellTabId): void {
    const wasOpen = this.shellOpen;
    const wasTab = this.shellTab;
    const wasGunsmith = wasOpen && wasTab === 'gunsmith';
    if (
      wasOpen &&
      wasTab === tab &&
      !this.dirtyTabs[tab] &&
      this.topNavMidMatchMode === this.gunsmithOpenedMidMatch
    ) {
      this.clearHoverPreview(true);
      this.callbacks.onDrawerToggle(true);
      return;
    }
    this.shellOpen = true;
    this.shellTab = tab;
    this.clearHoverPreview(true);
    this.shellEl.classList.add('open');
    this.shellEl.classList.toggle('gunsmith-mode', tab === 'gunsmith');
    this.hudLayerEl.style.display = 'none';
    this.renderShell();
    this.callbacks.onDrawerToggle(true);
    this.callbacks.onShellTabChanged?.(this.shellTab, true);
    const isGunsmith = tab === 'gunsmith';
    if (isGunsmith || wasGunsmith) {
      this.callbacks.onGunsmithStateChanged?.(
        isGunsmith,
        toShowcaseFocusSlot(this.activeGunsmithSlot),
      );
    }
  }

  public openGunsmith(midMatch = false): void {
    const prevMidMatch = this.gunsmithOpenedMidMatch;
    const prevWSlot = this.gunsmithWeaponSlot;
    const prevSlot = this.activeGunsmithSlot;
    this.gunsmithOpenedMidMatch = midMatch;
    if (!midMatch && this.gunsmithWeaponSlot !== 'primary') {
      this.gunsmithWeaponSlot = 'primary';
      this.loadout = { ...this.primaryLoadout };
    }
    this.activeGunsmithSlot = this.gunsmithWeaponSlot === 'melee' ? 'knife' : 'weapon';
    if (
      prevMidMatch !== this.gunsmithOpenedMidMatch ||
      prevWSlot !== this.gunsmithWeaponSlot ||
      prevSlot !== this.activeGunsmithSlot
    ) {
      this.dirtyTabs.gunsmith = true;
    }
    this.pauseMenuOpen = false;
    this.pauseEl.classList.remove('open');
    this.scoreboardOpen = false;
    this.scoreboardEl.classList.remove('open');
    this.hudLayerEl.classList.remove('is-scoreboard-open');
    this.openShellTab('gunsmith');
  }

  public closeGunsmithAndResume(): void {
    const wasMidMatch = this.gunsmithOpenedMidMatch;
    this.gunsmithOpenedMidMatch = false;
    this.clearHoverPreview(true);
    if (wasMidMatch) {
      this.shellOpen = false;
      this.shellEl.classList.remove('open', 'gunsmith-mode');
      this.hudLayerEl.style.display = this.pauseMenuOpen ? 'none' : 'block';
      this.callbacks.onGunsmithStateChanged?.(false, 'overview');
      this.callbacks.onDrawerToggle(false);
      this.callbacks.onShellTabChanged?.(this.shellTab, false);
      this.callbacks.onRequestLock();
    } else {
      this.openShellTab('play');
    }
  }

  private renderShell(): void {
    if (this.topNavMidMatchMode !== this.gunsmithOpenedMidMatch) {
      this.topNavMidMatchMode = this.gunsmithOpenedMidMatch;
      this.dirtyTabs.gunsmith = true;
      this.dirtyTabs.lobby = true;
      this.dirtyTabs.settings = true;
      const tabs: Array<{ id: ShellTabId; label: string }> = this.gunsmithOpenedMidMatch
        ? [
            { id: 'gunsmith', label: 'GUNSMITH' },
            { id: 'settings', label: 'SETTINGS' },
          ]
        : [
            { id: 'play', label: 'PLAY' },
            { id: 'gunsmith', label: 'GUNSMITH' },
            { id: 'lobby', label: 'LAN' },
            { id: 'settings', label: 'SETTINGS' },
          ];

      this.topNavEl.innerHTML = tabs
        .map(
          (t) =>
            `<button type="button" class="fps-nav-tab ${this.shellTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`,
        )
        .join('');
      this.bindHoverSound(this.topNavEl, '[data-tab]');
      this.topNavEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this.playUiSound('click');
          this.openShellTab(btn.dataset.tab as ShellTabId);
        });
      });
    } else {
      const navBtns = this.topNavEl.querySelectorAll<HTMLButtonElement>('[data-tab]');
      for (let i = 0; i < navBtns.length; i++) {
        const btn = navBtns[i];
        btn.classList.toggle('active', btn.dataset.tab === this.shellTab);
      }
    }

    this.renderTopbarRightSlot();

    const activePane = this.paneElByTab[this.shellTab];
    if (this.shellContentEl.firstElementChild !== activePane) {
      this.shellContentEl.replaceChildren(activePane);
    }

    if (this.dirtyTabs[this.shellTab]) {
      if (this.shellTab === 'play') {
        this.renderPlayLobby();
      } else if (this.shellTab === 'gunsmith') {
        this.renderGunsmithView();
      } else if (this.shellTab === 'lobby') {
        this.renderCustomLobbyView();
      } else {
        this.renderSettingsView();
      }
    }
  }

  /** Pre-builds off-DOM Gunsmith, Custom Lobby, and Settings tab panes once after boot so even the 1st tab switch takes < 2ms JS. */
  public prewarmTabPanes(): void {
    if (this.dirtyTabs.gunsmith) {
      this.renderGunsmithView();
    }
    if (this.dirtyTabs.lobby) {
      this.renderCustomLobbyView();
    }
    if (this.dirtyTabs.settings) {
      this.renderSettingsView();
    }
  }

  private renderTopbarRightSlot(): void {
    const rightEl = this.topbarRightEl;
    if (!rightEl) return;
    const resumeKey = this.gunsmithOpenedMidMatch
      ? this.shellTab === 'settings'
        ? 'ESC'
        : formatKeyCodeLabel(this.settings.keybinds.gunsmith)
      : '';
    const sig = `${this.gunsmithOpenedMidMatch ? 1 : 0}|${this.selectedMode}|${this.currentMapId}|${resumeKey}`;
    if (sig === this.lastTopbarRightSig) return;
    this.lastTopbarRightSig = sig;

    if (this.gunsmithOpenedMidMatch) {
      rightEl.innerHTML = `<button type="button" class="fps-back-match-btn" id="btn-back-to-match">RESUME MATCH [${escapeHtml(resumeKey)}]</button>`;
      this.bindHoverSound(rightEl, '#btn-back-to-match');
      rightEl.querySelector('#btn-back-to-match')?.addEventListener('click', () => {
        this.playUiSound('confirm');
        this.closeGunsmithAndResume();
      });
      return;
    }
    const mapPres = getLobbyMapPresentation(this.currentMapId);
    const modeTone: ModeBadgeTone =
      this.selectedMode === 'gun_game'
        ? 'gun_game'
        : this.selectedMode === 'endless'
          ? 'endless'
          : this.selectedMode === 'tdm'
            ? 'tdm'
            : 'ffa';
    const modeShort =
      this.selectedMode === 'gun_game'
        ? 'GUN GAME'
        : this.selectedMode === 'endless'
          ? 'ENDLESS'
          : this.selectedMode === 'tdm'
            ? 'TDM 10V10'
            : 'FFA SOLO';
    rightEl.innerHTML = `
      <div class="fps-status-tab">
        ${renderModeBadgePill(modeShort, modeTone)}
        <span>${escapeHtml(mapPres.shortName)} · ${escapeHtml(mapPres.sizeLabel)}</span>
      </div>
    `;
  }

  private syncDynamicHudKeycaps(): void {
    const kb = this.settings.keybinds;
    const k1 = escapeHtml(formatKeyCodeLabel(kb.slotPrimary));
    const k2 = escapeHtml(formatKeyCodeLabel(kb.slotSecondary));
    const k3 = escapeHtml(formatKeyCodeLabel(kb.slotKnife));
    const kGs = escapeHtml(formatKeyCodeLabel(kb.gunsmith));
    const kJump = formatKeyCodeLabel(kb.jump);
    const kGsRaw = formatKeyCodeLabel(kb.gunsmith);
    if (this.slot1El) this.slot1El.innerHTML = `<span class="hud-keycap">${k1}</span>PRIMARY`;
    if (this.slot2El) this.slot2El.innerHTML = `<span class="hud-keycap">${k2}</span>SIDEARM`;
    if (this.slot3El) this.slot3El.innerHTML = `<span class="hud-keycap">${k3}</span>KNIFE`;
    if (this.slotGunsmithEl) this.slotGunsmithEl.innerHTML = `<span class="hud-keycap">${kGs}</span>GUNSMITH`;
    if (this.btnInstantRespawnEl) this.btnInstantRespawnEl.textContent = `[${kJump}] RESPAWN`;
    if (this.btnDeathGunsmithEl) this.btnDeathGunsmithEl.textContent = `[${kGsRaw}] GUNSMITH`;
    const pauseGsTitle = this.pauseEl?.querySelector('#pause-gunsmith .hex-plate-title');
    if (pauseGsTitle) pauseGsTitle.textContent = `GUNSMITH [${kGsRaw}]`;
  }

  /* =========================================================================
   * PLAY LOBBY (FFA · TDM · GUN GAME · ENDLESS · CUSTOM LOBBY)
   * ========================================================================= */

  private syncTopbarMapName(mapId: MapId): void {
    const mapName = MAP_CATALOG[mapId]?.name ?? 'KILLBOX';
    if (this.brandSubEl) {
      this.brandSubEl.textContent = mapName;
    }
    this.renderTopbarRightSlot();
  }

  private renderPlayLobby(): void {
    const pane = this.paneElByTab.play;
    this.dirtyTabs.play = false;
    const primarySpec = WEAPONS[this.primaryLoadout.weaponId];
    const secondarySpec = WEAPONS[this.secondaryLoadout.weaponId];
    const opticName = OPTICS[this.primaryLoadout.optic]?.name ?? 'IRON SIGHTS';
    const camoName = WEAPON_CAMOS[this.primaryLoadout.camo ?? 'matte_black'].name;
    const showSquadPicker = this.selectedMode === 'tdm';
    const gsKey = escapeHtml(formatKeyCodeLabel(this.settings.keybinds.gunsmith));
    const mapMeta = MAP_CATALOG[this.currentMapId] ?? MAP_CATALOG.killbox_maze;
    const mapPres = getLobbyMapPresentation(this.currentMapId);
    const modeDeploySub =
      this.selectedMode === 'gun_game'
        ? 'GUN GAME · 16 TIERS'
        : this.selectedMode === 'endless'
          ? 'ENDLESS SURVIVAL'
          : this.selectedMode === 'tdm'
            ? `TDM · ${this.selectedSide === 'attacker' ? 'BLUE' : 'RED'} SQUAD`
            : 'FREE-FOR-ALL';
    this.syncTopbarMapName(this.currentMapId);

    const mapTilesHtml = TACTICAL_MAP_IDS.map((mid) => {
      const pres = getLobbyMapPresentation(mid);
      const isSelected = this.currentMapId === mid;
      const isLoading = this.loadingLobbyMapId === mid;
      return `
        <button
          type="button"
          class="lobby-map-tile ${isSelected ? 'selected' : ''} ${isLoading ? 'is-loading' : ''}"
          data-map-id="${mid}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
        >
          <div class="lobby-map-tile-top">
            <span class="lobby-map-tile-tag">${escapeHtml(isLoading ? 'LOADING...' : pres.tag)}</span>
            <span class="lobby-map-tile-size">${escapeHtml(pres.sizeLabel)}</span>
          </div>
          <div class="lobby-map-tile-name">${escapeHtml(pres.shortName)}</div>
        </button>`;
    }).join('');

    pane.innerHTML = `
      <div class="lobby-body">
        <div class="lobby-main-stage">
          <div class="lobby-hero-copy">
            <div class="lobby-map-tag" id="lobby-map-tag">${escapeHtml(mapPres.kicker)}</div>
            <h1 class="lobby-map-title" id="lobby-map-title">${escapeHtml(mapMeta.name)}</h1>
            <p class="lobby-map-desc" id="lobby-map-desc">${escapeHtml(mapPres.desc)}</p>
          </div>

          <div class="lobby-mode-stack" role="radiogroup" aria-label="Game Mode">
            <div class="lobby-mode-grid">
              ${renderHexPlateCard({
                attrs: 'data-mode="ffa"',
                extraClass: 'lobby-mode-card',
                icon: 'crosshair',
                title: 'FREE-FOR-ALL',
                badgeText: '17P',
                badgeTone: 'ffa',
                subtitle: 'FIRST TO 50',
                active: this.selectedMode === 'ffa',
              })}
              ${renderHexPlateCard({
                attrs: 'data-mode="tdm"',
                extraClass: 'lobby-mode-card',
                icon: 'squad',
                title: 'TEAM DEATHMATCH',
                badgeText: '10V10',
                badgeTone: 'tdm',
                subtitle: 'FIRST TO 85',
                active: this.selectedMode === 'tdm',
              })}
              ${renderHexPlateCard({
                attrs: 'data-mode="gun_game"',
                extraClass: 'lobby-mode-card',
                icon: 'gun_game',
                title: 'GUN GAME',
                badgeText: '16 TIERS',
                badgeTone: 'gun_game',
                subtitle: '17P WEAPON LADDER',
                active: this.selectedMode === 'gun_game',
              })}
              ${renderHexPlateCard({
                attrs: 'data-mode="endless"',
                extraClass: 'lobby-mode-card',
                icon: 'endless',
                title: 'ENDLESS',
                badgeText: 'SURVIVAL',
                badgeTone: 'endless',
                subtitle: 'NO LIMIT · 200 HP',
                active: this.selectedMode === 'endless',
              })}
            </div>
            ${renderHexPlateCard({
              attrs: 'data-open-custom="1"',
              extraClass: 'lobby-custom-card',
              icon: 'custom',
              title: 'LAN',
              badgeText: 'WI-FI',
              badgeTone: 'custom',
              subtitle: 'SAME WI-FI FRIENDS',
              compact: true,
            })}
          </div>
        </div>

        <div class="lobby-bottom-row">
          <div class="lobby-left-col">
            <div class="lobby-map-strip-label">ARENA SELECT · 4 MAPS</div>
            <div class="lobby-map-strip" id="lobby-map-strip" role="group" aria-label="Arena Map Selector">
              ${mapTilesHtml}
            </div>
          </div>

          <div class="lobby-deploy-cluster">
            <button type="button" class="lobby-loadout-chip" id="btn-lobby-gunsmith">
              <div class="loadout-chip-meta">
                <div class="loadout-chip-title">${escapeHtml(primarySpec.name)} · ${escapeHtml(secondarySpec.name)}</div>
                <div class="loadout-chip-sub">${escapeHtml(opticName)} · ${escapeHtml(camoName)}</div>
              </div>
              <div class="loadout-chip-cta">GUNSMITH [${gsKey}] &rarr;</div>
            </button>

            <div class="lobby-deploy-row">
              ${
                showSquadPicker
                  ? `<div class="squad-pill-group">
                      <button type="button" class="squad-pill-btn ally ${this.selectedSide === 'attacker' ? 'active' : ''}" data-side="attacker">BLUE</button>
                      <button type="button" class="squad-pill-btn enemy ${this.selectedSide === 'defender' ? 'active' : ''}" data-side="defender">RED</button>
                    </div>`
                  : ''
              }
              ${renderHexPlateCard({
                id: 'btn-deploy-now',
                icon: 'play',
                title: 'DEPLOY',
                subtitle: modeDeploySub,
                active: true,
                cta: true,
              })}
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindHoverSound(
      pane,
      '.hex-plate-btn, .lobby-map-tile, .lobby-loadout-chip, .squad-pill-btn',
    );

    pane.querySelectorAll<HTMLButtonElement>('#lobby-map-strip [data-map-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMapId = btn.dataset.mapId as MapId | undefined;
        if (!nextMapId || !MAP_CATALOG[nextMapId]) return;
        this.playUiSound('click');
        const changed = this.currentMapId !== nextMapId;
        this.currentMapId = nextMapId;
        this.dirtyTabs.lobby = true;
        this.syncTopbarMapName(nextMapId);
        if (!this.patchPlayLobbyMapInPlace(nextMapId)) {
          this.renderPlayLobby();
        }
        this.triggerPop(pane.querySelector(`#lobby-map-strip [data-map-id="${nextMapId}"]`));
        if (changed) {
          if (this.callbacks.onSelectLobbyMap) {
            this.callbacks.onSelectLobbyMap(nextMapId);
          } else {
            this.callbacks.onSelectMap?.(nextMapId, 0);
          }
        }
      });
    });
    pane.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rawMode = btn.dataset.mode;
        this.selectedMode =
          rawMode === 'tdm'
            ? 'tdm'
            : rawMode === 'gun_game'
              ? 'gun_game'
              : rawMode === 'endless'
                ? 'endless'
                : 'ffa';
        this.playUiSound('click');
        this.callbacks.onSelectLobbyMode?.(this.selectedMode);
        this.renderPlayLobby();
        this.triggerPop(pane.querySelector(`[data-mode="${this.selectedMode}"]`));
      });
    });
    pane.querySelector('[data-open-custom]')?.addEventListener('click', () => {
      this.playUiSound('click');
      this.openShellTab('lobby');
    });
    pane.querySelector('#btn-lobby-gunsmith')?.addEventListener('click', () => {
      this.playUiSound('click');
      this.openGunsmith(false);
    });
    pane.querySelectorAll<HTMLButtonElement>('[data-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedSide = btn.dataset.side === 'defender' ? 'defender' : 'attacker';
        this.playUiSound('click');
        this.renderPlayLobby();
      });
    });
    pane.querySelector('#btn-deploy-now')?.addEventListener('click', (e) => {
      this.triggerPop(e.currentTarget as Element);
      this.playUiSound('confirm');
      this.callbacks.onMainMenuPlay?.(this.selectedMode, this.currentMapId, this.selectedSide);
    });
  }

  /**
   * Patches active/loading map state and hero copy in the Play Lobby DOM without
   * tearing down innerHTML or detaching listeners/nodes on warm or cold map switches.
   */
  private patchPlayLobbyMapInPlace(mapId: MapId): boolean {
    const pane = this.paneElByTab.play;
    const strip = pane.querySelector('#lobby-map-strip');
    const tagEl = pane.querySelector('#lobby-map-tag');
    const titleEl = pane.querySelector('#lobby-map-title');
    const descEl = pane.querySelector('#lobby-map-desc');
    if (!strip || !tagEl || !titleEl || !descEl) return false;

    const mapMeta = MAP_CATALOG[mapId] ?? MAP_CATALOG.killbox_maze;
    const mapPres = getLobbyMapPresentation(mapId);
    tagEl.textContent = mapPres.kicker;
    titleEl.textContent = mapMeta.name;
    descEl.textContent = mapPres.desc;

    strip.querySelectorAll<HTMLButtonElement>('[data-map-id]').forEach((tile) => {
      const mid = tile.dataset.mapId as MapId | undefined;
      if (!mid) return;
      const pres = getLobbyMapPresentation(mid);
      const isSelected = this.currentMapId === mid;
      const isLoading = this.loadingLobbyMapId === mid;
      tile.classList.toggle('selected', isSelected);
      tile.classList.toggle('is-loading', isLoading);
      tile.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      const tagSpan = tile.querySelector('.lobby-map-tile-tag');
      if (tagSpan) {
        tagSpan.textContent = isLoading ? 'LOADING...' : pres.tag;
      }
    });
    return true;
  }

  /* =========================================================================
   * DEDICATED 3D INTERACTIVE GUNSMITH (INDEPENDENT PRIMARY / SECONDARY / MELEE)
   * ========================================================================= */

  private switchGunsmithWeaponSlot(slot: GunsmithWeaponSlot): void {
    this.gunsmithWeaponSlot = slot;
    const target =
      slot === 'melee'
        ? { ...this.knifeLoadout }
        : slot === 'secondary'
          ? { ...this.secondaryLoadout }
          : { ...this.primaryLoadout };
    this.loadout = target;
    this.activeGunsmithSlot = slot === 'melee' ? 'knife' : 'weapon';
    this.clearHoverPreview(false);
    this.dirtyTabs.play = true;
    this.callbacks.onSelectLoadout({ ...target }, slot);
    this.callbacks.onGunsmithStateChanged?.(true, toShowcaseFocusSlot(this.activeGunsmithSlot));
    this.playUiSound('click');
    this.renderGunsmithView();
    this.triggerPop(this.paneElByTab.gunsmith.querySelector(`[data-gs-wslot="${slot}"]`));
  }

  private compactSlotValue(slot: GunsmithSlotCategory, active: WeaponLoadout): string {
    const isKnife = isMeleeWeapon(active.weaponId);
    if (slot === 'weapon') {
      const firearmId = isKnife
        ? this.gunsmithWeaponSlot === 'secondary'
          ? this.secondaryLoadout.weaponId
          : this.primaryLoadout.weaponId
        : active.weaponId;
      return shortWeaponLabel(firearmId);
    }
    if (slot === 'knife') {
      const knifeId = isKnife ? active.weaponId : this.knifeLoadout.weaponId;
      return shortWeaponLabel(knifeId);
    }
    if (isKnife && (slot === 'optic' || slot === 'barrel' || slot === 'grip' || slot === 'reticle')) {
      return 'N/A';
    }
    if (slot === 'optic') {
      const map: Record<OpticId, string> = {
        iron: 'IRONS',
        red_dot: 'RED DOT',
        reflex: 'REFLEX',
        holo: 'HOLO 1X',
        scope_1_5x: '1.5X',
        acog_2_5x: '2.5X ACOG',
        lpvo_1_6x: 'LPVO 6X',
        sniper_4_10x: '4–10X',
      };
      return map[active.optic] ?? OPTICS[active.optic].name;
    }
    if (slot === 'barrel') {
      const map: Record<BarrelId, string> = {
        standard: 'STANDARD',
        suppressor: 'SUPP',
        flash_hider: 'FLASH H.',
        compensator: 'COMP',
        muzzle_brake: 'M. BRAKE',
      };
      return map[active.barrel] ?? BARRELS[active.barrel].name;
    }
    if (slot === 'grip') {
      const spec = WEAPONS[active.weaponId];
      if (spec.allowedGrips.length === 1 && spec.allowedGrips[0] === 'none') {
        return 'N/A';
      }
      const map: Record<GripId, string> = {
        none: 'NONE',
        vertical_grip: 'VERTICAL',
        angled_grip: 'ANGLED',
      };
      return map[active.grip] ?? GRIPS[active.grip].name;
    }
    if (slot === 'camo') {
      const cid: WeaponCamoId = active.camo ?? 'matte_black';
      const map: Record<WeaponCamoId, string> = {
        matte_black: 'FACTORY',
        desert_fde: 'DESERT',
        olive_drab: 'OLIVE',
        arctic_digital: 'ARCTIC',
        crimson_carbon: 'CRIMSON',
        cobalt_hex: 'COBALT',
        gold_titanium: 'GOLD TI',
      };
      return map[cid] ?? WEAPON_CAMOS[cid].name;
    }
    const rid: ReticleColorId = active.reticleColor ?? 'red';
    const map: Record<ReticleColorId, string> = {
      red: 'CRIMSON RED',
      green: 'TRITIUM GREEN',
      cyan: 'ICE CYAN',
      amber: 'SOLAR AMBER',
    };
    return map[rid] ?? RETICLE_COLORS[rid].name;
  }

  private getAllowedForActiveWeapon(): {
    optics: OpticId[];
    barrels: BarrelId[];
    grips: GripId[];
    hasUnderbarrelRail: boolean;
    isMelee: boolean;
  } {
    const spec = WEAPONS[this.loadout.weaponId];
    const isMelee = spec.weaponClass === 'melee';
    const optics = OPTIC_IDS.filter((id) => spec.allowedOptics.includes(id));
    const barrels = BARREL_IDS.filter((id) => spec.allowedBarrels.includes(id));
    const grips = GRIP_IDS.filter((id) => spec.allowedGrips.includes(id));
    const hasUnderbarrelRail = !isMelee && !(spec.allowedGrips.length === 1 && spec.allowedGrips[0] === 'none');
    return { optics, barrels, grips, hasUnderbarrelRail, isMelee };
  }

  private updateGunsmithCalloutLabels(targetLoadout: WeaponLoadout): void {
    const opticPin = this.gsCalloutPins.get('optic');
    if (opticPin) opticPin.textContent = `OPTIC · ${this.compactSlotValue('optic', targetLoadout)}`;
    const barrelPin = this.gsCalloutPins.get('barrel');
    if (barrelPin) barrelPin.textContent = `MUZZLE · ${this.compactSlotValue('barrel', targetLoadout)}`;
    const gripPin = this.gsCalloutPins.get('grip');
    if (gripPin) gripPin.textContent = `GRIP · ${this.compactSlotValue('grip', targetLoadout)}`;
    const camoPin = this.gsCalloutPins.get('camo');
    if (camoPin) camoPin.textContent = `FINISH · ${this.compactSlotValue('camo', targetLoadout)}`;
  }

  private renderGunsmithView(): void {
    const pane = this.paneElByTab.gunsmith;
    this.dirtyTabs.gunsmith = false;
    const active = this.loadout;
    const allowed = this.getAllowedForActiveWeapon();
    const k1 = escapeHtml(formatKeyCodeLabel(this.settings.keybinds.slotPrimary));
    const k2 = escapeHtml(formatKeyCodeLabel(this.settings.keybinds.slotSecondary));
    const k3 = escapeHtml(formatKeyCodeLabel(this.settings.keybinds.slotKnife));

    if (
      allowed.isMelee &&
      (this.activeGunsmithSlot === 'weapon' ||
        this.activeGunsmithSlot === 'optic' ||
        this.activeGunsmithSlot === 'barrel' ||
        this.activeGunsmithSlot === 'grip' ||
        this.activeGunsmithSlot === 'reticle')
    ) {
      this.activeGunsmithSlot = 'knife';
    } else if (!allowed.isMelee && this.activeGunsmithSlot === 'knife') {
      this.activeGunsmithSlot = 'weapon';
    } else if (!allowed.hasUnderbarrelRail && this.activeGunsmithSlot === 'grip') {
      this.activeGunsmithSlot = 'weapon';
    }

    const weaponSlotEntry: { id: GunsmithSlotCategory; key: string; val: string; disabled?: boolean } =
      this.gunsmithWeaponSlot === 'melee'
        ? { id: 'knife', key: 'BLADE', val: this.compactSlotValue('knife', active) }
        : {
            id: 'weapon',
            key: this.gunsmithWeaponSlot === 'secondary' ? 'SIDEARM' : 'PRIMARY',
            val: this.compactSlotValue('weapon', active),
          };

    const slots: Array<{ id: GunsmithSlotCategory; key: string; val: string; disabled?: boolean }> = [
      weaponSlotEntry,
      { id: 'optic', key: 'OPTIC', val: this.compactSlotValue('optic', active), disabled: allowed.isMelee },
      { id: 'barrel', key: 'MUZZLE', val: this.compactSlotValue('barrel', active), disabled: allowed.isMelee },
      {
        id: 'grip',
        key: 'UNDERBARREL',
        val: this.compactSlotValue('grip', active),
        disabled: !allowed.hasUnderbarrelRail,
      },
      { id: 'camo', key: 'FINISH', val: this.compactSlotValue('camo', active) },
      { id: 'reticle', key: 'RETICLE', val: this.compactSlotValue('reticle', active), disabled: allowed.isMelee },
    ];

    const trayMeta: Record<GunsmithSlotCategory, { label: string; count: number }> = {
      weapon:
        this.gunsmithWeaponSlot === 'secondary'
          ? { label: `SECONDARY SIDEARMS (SLOT ${k2})`, count: SECONDARY_WEAPON_IDS.length }
          : { label: `PRIMARY FIREARMS (SLOT ${k1})`, count: PRIMARY_WEAPON_IDS.length },
      knife: { label: `TACTICAL MELEE (SLOT ${k3})`, count: KNIFE_WEAPON_IDS.length },
      optic: { label: 'COMPATIBLE OPTICS', count: allowed.optics.length },
      barrel: { label: 'COMPATIBLE MUZZLES', count: allowed.barrels.length },
      grip: { label: 'COMPATIBLE UNDERBARRELS', count: allowed.grips.length },
      camo: { label: 'WEAPON FINISHES', count: CAMO_IDS.length },
      reticle: { label: 'RETICLE COLORS', count: RETICLE_IDS.length },
    };
    const meta = trayMeta[this.activeGunsmithSlot];

    pane.innerHTML = `
      <div class="gunsmith-body">
        <div class="gs-callout-layer" id="gs-callout-layer"></div>
        <div class="gunsmith-top-row">
          <div class="gs-left-stack">
            <div class="gs-wslot-bar" role="tablist" aria-label="Loadout Weapon Slots">
              <button type="button" class="gs-wslot-btn ${this.gunsmithWeaponSlot === 'primary' ? 'active' : ''}" data-gs-wslot="primary">
                <span class="gs-wslot-tag">PRIMARY [${k1}]</span>
                <span class="gs-wslot-name">${escapeHtml(shortWeaponLabel(this.primaryLoadout.weaponId))}</span>
              </button>
              <button type="button" class="gs-wslot-btn ${this.gunsmithWeaponSlot === 'secondary' ? 'active' : ''}" data-gs-wslot="secondary">
                <span class="gs-wslot-tag">SECONDARY [${k2}]</span>
                <span class="gs-wslot-name">${escapeHtml(shortWeaponLabel(this.secondaryLoadout.weaponId))}</span>
              </button>
              <button type="button" class="gs-wslot-btn ${this.gunsmithWeaponSlot === 'melee' ? 'active' : ''}" data-gs-wslot="melee">
                <span class="gs-wslot-tag">MELEE [${k3}]</span>
                <span class="gs-wslot-name">${escapeHtml(shortWeaponLabel(this.knifeLoadout.weaponId))}</span>
              </button>
            </div>
            <div class="gs-stats-panel" id="gs-stats-panel"></div>
          </div>
          <div class="gs-orbit-hint">DRAG TO ROTATE 360° · SCROLL TO ZOOM</div>
        </div>

        <div class="gs-bottom-rack">
          <div class="gs-tray-header">
            <span class="gs-tray-count">${meta.count} ${meta.label} · CLICK TO EQUIP · HOVER TO COMPARE</span>
            <div class="gs-tray-nav">
              <button type="button" class="gs-tray-arrow" id="gs-tray-prev" aria-label="Scroll left">&lsaquo;</button>
              <button type="button" class="gs-tray-arrow" id="gs-tray-next" aria-label="Scroll right">&rsaquo;</button>
            </div>
          </div>
          <div class="gs-option-tray" id="gs-option-tray"></div>
          <div class="gs-slot-rail">
            <div class="gs-slots-group">
              ${slots
                .map(
                  (s) => `
                  <button type="button" class="gs-slot-btn ${this.activeGunsmithSlot === s.id ? 'active' : ''} ${s.disabled ? 'disabled' : ''}" data-gs-slot="${s.id}" ${s.disabled ? 'disabled' : ''}>
                    <span class="gs-slot-key">${s.key}</span>
                    <span class="gs-slot-val">${escapeHtml(s.val)}</span>
                  </button>`,
                )
                .join('')}
            </div>
            <button type="button" class="deploy-cta-btn" id="btn-gs-deploy">
              ${this.gunsmithOpenedMidMatch ? 'EQUIP' : 'DEPLOY'}
            </button>
          </div>
        </div>
      </div>
    `;

    this.gsCalloutPins.clear();
    const calloutLayer = pane.querySelector<HTMLElement>('#gs-callout-layer');
    if (calloutLayer) {
      const pinDefs: Array<{ slot: 'optic' | 'barrel' | 'grip' | 'camo'; label: string }> = allowed.isMelee
        ? [{ slot: 'camo', label: `FINISH · ${this.compactSlotValue('camo', active)}` }]
        : [
            { slot: 'optic', label: `OPTIC · ${this.compactSlotValue('optic', active)}` },
            { slot: 'barrel', label: `MUZZLE · ${this.compactSlotValue('barrel', active)}` },
            ...(allowed.hasUnderbarrelRail
              ? [{ slot: 'grip' as const, label: `GRIP · ${this.compactSlotValue('grip', active)}` }]
              : []),
            { slot: 'camo', label: `FINISH · ${this.compactSlotValue('camo', active)}` },
          ];
      for (const p of pinDefs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `gs-callout-pin ${this.activeGunsmithSlot === p.slot ? 'active' : ''}`;
        btn.dataset.gsPin = p.slot;
        btn.textContent = p.label;
        btn.style.display = 'none';
        btn.addEventListener('mouseenter', () => this.playUiSound('hover'));
        btn.addEventListener('click', () => {
          this.playUiSound('click');
          this.activeGunsmithSlot = p.slot;
          this.clearHoverPreview(true);
          this.callbacks.onGunsmithStateChanged?.(true, toShowcaseFocusSlot(this.activeGunsmithSlot));
          this.renderGunsmithView();
        });
        calloutLayer.appendChild(btn);
        this.gsCalloutPins.set(p.slot, btn);
      }
    }

    this.renderGunsmithStatsPanel();
    this.renderGunsmithOptionsTray();
    this.bindHoverSound(
      pane,
      '.gs-wslot-btn, .gs-slot-btn, .gs-tray-arrow, #btn-gs-deploy',
    );

    pane.querySelectorAll<HTMLButtonElement>('[data-gs-wslot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSlot = btn.dataset.gsWslot as GunsmithWeaponSlot;
        this.switchGunsmithWeaponSlot(nextSlot);
      });
    });

    const trayEl = pane.querySelector<HTMLElement>('#gs-option-tray');
    pane.querySelector('#gs-tray-prev')?.addEventListener('click', () => {
      this.suppressHoverUntilMs = performance.now() + 340;
      this.clearHoverPreview(true);
      this.playUiSound('click');
      trayEl?.scrollBy({ left: -340, behavior: 'smooth' });
    });
    pane.querySelector('#gs-tray-next')?.addEventListener('click', () => {
      this.suppressHoverUntilMs = performance.now() + 340;
      this.clearHoverPreview(true);
      this.playUiSound('click');
      trayEl?.scrollBy({ left: 340, behavior: 'smooth' });
    });

    pane.querySelectorAll<HTMLButtonElement>('[data-gs-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        this.playUiSound('click');
        this.activeGunsmithSlot = btn.dataset.gsSlot as GunsmithSlotCategory;
        this.clearHoverPreview(true);
        this.callbacks.onGunsmithStateChanged?.(
          true,
          toShowcaseFocusSlot(this.activeGunsmithSlot),
        );
        this.renderGunsmithView();
      });
    });

    pane.querySelector('#btn-gs-deploy')?.addEventListener('click', (e) => {
      this.triggerPop(e.currentTarget as Element);
      this.playUiSound('confirm');
      if (this.gunsmithOpenedMidMatch) {
        this.closeGunsmithAndResume();
      } else {
        this.callbacks.onMainMenuPlay?.(this.selectedMode, this.currentMapId, this.selectedSide);
      }
    });
  }

  public updateGunsmithCallouts(nodes: GunsmithProjectedNode[]): void {
    if (!this.isGunsmithOpen() || this.gsCalloutPins.size === 0) return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const minX = 476;
    const maxX = Math.max(minX + 120, vw - 110);
    const minY = 112;
    const maxY = Math.max(minY + 120, vh - 238);

    const offsets: Record<'optic' | 'barrel' | 'grip' | 'camo', [number, number]> = {
      optic: [8, -42],
      barrel: [-48, -26],
      grip: [-10, 44],
      camo: [26, 36],
    };

    const placed: Array<{ slot: 'optic' | 'barrel' | 'grip' | 'camo'; x: number; y: number }> = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!this.gsCalloutPins.has(n.slot)) continue;
      const off = offsets[n.slot];
      const x = Math.max(minX, Math.min(maxX, n.screenX + off[0]));
      const y = Math.max(minY, Math.min(maxY, n.screenY + off[1]));
      placed.push({ slot: n.slot, x, y });
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < placed.length; i++) {
        for (let j = 0; j < i; j++) {
          const a = placed[i];
          const b = placed[j];
          if (Math.abs(a.x - b.x) < 168 && Math.abs(a.y - b.y) < 34) {
            const preferDown = a.y >= b.y;
            let candY = preferDown ? b.y + 36 : b.y - 36;
            if (candY > maxY) candY = Math.max(minY, b.y - 36);
            if (candY < minY) candY = Math.min(maxY, b.y + 36);
            a.y = Math.max(minY, Math.min(maxY, candY));
          }
        }
      }
    }

    const seen = new Set<string>();
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i];
      const btn = this.gsCalloutPins.get(p.slot);
      if (!btn) continue;
      seen.add(p.slot);
      const rx = Math.round(p.x);
      const ry = Math.round(p.y);
      btn.style.display = 'inline-flex';
      btn.style.left = `${rx}px`;
      btn.style.top = `${ry}px`;
    }
    this.gsCalloutPins.forEach((btn, slot) => {
      if (!seen.has(slot)) {
        btn.style.display = 'none';
      }
    });
  }

  private renderGunsmithStatsPanel(): void {
    const panel = this.paneElByTab.gunsmith.querySelector('#gs-stats-panel');
    if (!panel) return;
    const baseStats = computeGunsmithStats(this.loadout);
    const p = this.previewLoadout;
    const isPreviewing =
      p !== null &&
      (p.weaponId !== this.loadout.weaponId ||
        p.optic !== this.loadout.optic ||
        p.barrel !== this.loadout.barrel ||
        p.grip !== this.loadout.grip ||
        p.camo !== this.loadout.camo ||
        p.reticleColor !== this.loadout.reticleColor);
    const compareLoadout = isPreviewing && p ? p : this.loadout;
    this.updateGunsmithCalloutLabels(compareLoadout);

    const nextStats = computeGunsmithStats(compareLoadout);
    const spec = WEAPONS[compareLoadout.weaponId];
    const isKnife = spec.weaponClass === 'melee';
    const baseIsKnife = isMeleeWeapon(this.loadout.weaponId);
    const sameCategoryCompare = isKnife === baseIsKnife;
    const statListMeta = isKnife ? MELEE_STAT_META : STAT_META;

    const rowsHtml = statListMeta
      .map(({ key, label }) => {
        const next = nextStats[key];
        const base = sameCategoryCompare ? baseStats[key] : next;
        const delta = next - base;
        const baseW = Math.min(base, next);
        const deltaLeft = baseW;
        const deltaW = Math.abs(delta);
        const deltaClass = delta > 0 ? 'pos' : delta < 0 ? 'neg' : '';
        const numText = delta === 0 ? `${next}` : `${next} (${delta > 0 ? '+' : ''}${delta})`;

        return `
        <div class="gs-stat-row">
          <span class="gs-stat-lbl">${label}</span>
          <div class="gs-stat-track">
            <div class="gs-stat-track-inner">
              <div class="gs-stat-base" style="width:${baseW}%"></div>
              ${delta !== 0 ? `<div class="gs-stat-delta ${deltaClass}" style="left:${deltaLeft}%;width:${deltaW}%"></div>` : ''}
            </div>
          </div>
          <span class="gs-stat-num ${deltaClass}">${numText}</span>
        </div>`;
      })
      .join('');

    const hasRail = !isKnife && !(spec.allowedGrips.length === 1 && spec.allowedGrips[0] === 'none');
    const gripMeta = hasRail ? ` · ${escapeHtml(GRIPS[compareLoadout.grip].name)}` : '';
    const speedPct = Math.round(((spec.moveSpeedMult ?? 1.12) - 1) * 100);
    const kKnife = escapeHtml(formatKeyCodeLabel(this.settings.keybinds.slotKnife));
    const slotTag =
      this.gunsmithWeaponSlot === 'secondary'
        ? 'SECONDARY'
        : this.gunsmithWeaponSlot === 'melee'
          ? `MELEE [${kKnife}]`
          : 'PRIMARY';
    const headerKicker = isKnife
      ? `${slotTag} · +${speedPct}% MOVE SPEED`
      : `${slotTag} · ${escapeHtml(spec.weaponClass.replace(/_/g, ' ').toUpperCase())} · ${spec.rpm} RPM`;
    const metaSubtitle = isKnife
      ? `SLASH ${spec.damageNear} · HEAVY ${spec.meleeHeavyDamage ?? 150} · ${(spec.meleeRangeM ?? 2.6).toFixed(1)}M · ${escapeHtml(WEAPON_CAMOS[compareLoadout.camo ?? 'matte_black'].name)}`
      : `${escapeHtml(OPTICS[compareLoadout.optic].name)} · ${escapeHtml(BARRELS[compareLoadout.barrel].name)}${gripMeta}`;

    panel.innerHTML = `
      <div class="gs-stats-header-row">
        <div class="gs-weapon-class">${headerKicker}</div>
        ${isPreviewing ? '<span class="gs-preview-badge">PREVIEW</span>' : ''}
      </div>
      <div class="gs-weapon-header-band">
        <div class="gs-weapon-name">${escapeHtml(spec.name)}</div>
        <div class="gs-hatch-badge">
          <span class="gs-caliber-lbl">${isKnife ? 'PROFILE' : 'CALIBER'}</span>
          <span class="gs-caliber-val">${escapeHtml(spec.caliber)}</span>
        </div>
      </div>
      <div class="gs-weapon-meta">${metaSubtitle}</div>
      <div class="gs-stat-list">${rowsHtml}</div>
    `;
  }

  private renderGunsmithOptionsTray(): void {
    const pane = this.paneElByTab.gunsmith;
    const tray = pane.querySelector('#gs-option-tray');
    if (!tray) return;

    const slot = this.activeGunsmithSlot;
    const allowed = this.getAllowedForActiveWeapon();
    let html = '';

    if (slot === 'weapon') {
      const weaponList =
        this.gunsmithWeaponSlot === 'secondary' ? SECONDARY_WEAPON_IDS : PRIMARY_WEAPON_IDS;
      html = weaponList
        .map((wid) => {
          const w = WEAPONS[wid];
          const eq = this.loadout.weaponId === wid;
          const classTag = w.weaponClass.replace(/_/g, ' ').toUpperCase();
          return `
          <button type="button" class="gs-option-card ${eq ? 'equipped' : ''}" data-val="${wid}">
            ${GS_CARD_FRAME_SVG}
            <span class="gs-opt-kicker">${classTag} · ${w.rpm} RPM</span>
            ${renderWeaponSilhouetteSvg(wid, w.weaponClass)}
            <span class="gs-opt-name">${escapeHtml(w.name)}</span>
            <span class="gs-opt-desc">DMG ${w.damageNear} · MAG ${w.magSize}${w.isBoltAction ? ' · BOLT' : ''}</span>
          </button>`;
        })
        .join('');
    } else if (slot === 'knife') {
      html = KNIFE_WEAPON_IDS.map((wid) => {
        const w = WEAPONS[wid];
        const eq = this.knifeLoadout.weaponId === wid;
        const speedPct = Math.round(((w.moveSpeedMult ?? 1.12) - 1) * 100);
        return `
          <button type="button" class="gs-option-card ${eq ? 'equipped' : ''}" data-val="${wid}">
            ${GS_CARD_FRAME_SVG}
            <span class="gs-opt-kicker">MELEE · +${speedPct}% SPEED</span>
            ${renderWeaponSilhouetteSvg(wid, w.weaponClass)}
            <span class="gs-opt-name">${escapeHtml(w.name)}</span>
            <span class="gs-opt-desc">SLASH ${w.damageNear} · HEAVY ${w.meleeHeavyDamage ?? 150} · ${(w.meleeRangeM ?? 2.3).toFixed(1)}M</span>
          </button>`;
      }).join('');
    } else if (slot === 'optic') {
      html = allowed.optics.map((oid) => {
        const o = OPTICS[oid];
        const eq = this.loadout.optic === oid;
        const zoomTag =
          o.minMagnification !== undefined && o.maxMagnification !== undefined
            ? `${o.minMagnification.toFixed(1)}–${o.maxMagnification.toFixed(1)}X SCROLL ZOOM`
            : `${o.magnification.toFixed(1)}X MAGNIFICATION`;
        return `
          <button type="button" class="gs-option-card ${eq ? 'equipped' : ''}" data-val="${oid}">
            ${GS_CARD_FRAME_SVG}
            <span class="gs-opt-kicker">${zoomTag}</span>
            <span class="gs-opt-name">${escapeHtml(o.name)}</span>
            <span class="gs-opt-desc">${o.reticleStyle.replace('cross_1_5', 'cross 1.5').replace(/_/g, ' ').toUpperCase()} RETICLE</span>
          </button>`;
      }).join('');
    } else if (slot === 'barrel') {
      html = allowed.barrels.map((bid) => {
        const b = BARRELS[bid];
        const eq = this.loadout.barrel === bid;
        return `
          <button type="button" class="gs-option-card ${eq ? 'equipped' : ''}" data-val="${bid}">
            ${GS_CARD_FRAME_SVG}
            <span class="gs-opt-kicker">${b.suppressor ? 'STEALTH · NO RADAR BLIP' : 'RECOIL CONTROL'}</span>
            <span class="gs-opt-name">${escapeHtml(b.name)}</span>
            <span class="gs-opt-desc">V-REC ${(b.verticalMult * 100).toFixed(0)}% · H-REC ${(b.horizontalMult * 100).toFixed(0)}%</span>
          </button>`;
      }).join('');
    } else if (slot === 'grip') {
      html = allowed.grips.map((gid) => {
        const g = GRIPS[gid];
        const eq = this.loadout.grip === gid;
        return `
          <button type="button" class="gs-option-card ${eq ? 'equipped' : ''}" data-val="${gid}">
            ${GS_CARD_FRAME_SVG}
            <span class="gs-opt-kicker">UNDERBARREL RAIL</span>
            <span class="gs-opt-name">${escapeHtml(g.name)}</span>
            <span class="gs-opt-desc">ADS ${(g.adsTimeMult * 100).toFixed(0)}% · REC ${(g.verticalMult * 100).toFixed(0)}%</span>
          </button>`;
      }).join('');
    } else if (slot === 'camo') {
      const curCamo = this.loadout.camo ?? 'matte_black';
      html = CAMO_IDS.map((cid) => {
        const c = WEAPON_CAMOS[cid];
        const eq = curCamo === cid;
        const accCss = `rgb(${Math.round(c.accentRgb[0] * 255)}, ${Math.round(c.accentRgb[1] * 255)}, ${Math.round(c.accentRgb[2] * 255)})`;
        return `
          <button type="button" class="gs-option-card ${eq ? 'equipped' : ''}" data-val="${cid}">
            ${GS_CARD_FRAME_SVG}
            <div class="gs-swatch-bar" style="background:${c.swatchHex};"><span class="gs-swatch-accent" style="background:${accCss};"></span></div>
            <span class="gs-opt-name">${escapeHtml(c.name)}</span>
            <span class="gs-opt-desc">${c.pattern.toUpperCase()} FINISH</span>
          </button>`;
      }).join('');
    } else if (slot === 'reticle') {
      const curRet = this.loadout.reticleColor ?? 'red';
      html = RETICLE_IDS.map((rid) => {
        const r = RETICLE_COLORS[rid];
        const eq = curRet === rid;
        return `
          <button type="button" class="gs-option-card ${eq ? 'equipped' : ''}" data-val="${rid}">
            ${GS_CARD_FRAME_SVG}
            <div class="gs-swatch-bar" style="background:${r.hex};box-shadow:0 0 12px ${r.hex}66;"></div>
            <span class="gs-opt-name">${escapeHtml(r.name)}</span>
            <span class="gs-opt-desc">ILLUMINATED OPTIC DOT</span>
          </button>`;
      }).join('');
    }

    tray.innerHTML = html;

    const activeCard = tray.querySelector<HTMLElement>('.gs-option-card.equipped');
    if (activeCard && typeof activeCard.scrollIntoView === 'function') {
      activeCard.scrollIntoView({ inline: 'center', block: 'nearest' });
    }

    const buildCandidate = (val: string): WeaponLoadout => {
      if (slot === 'weapon' || slot === 'knife') {
        const w = WEAPONS[val as WeaponId];
        return {
          ...this.loadout,
          weaponId: val as WeaponId,
          optic: w.defaultAttachments.optic,
          barrel: w.defaultAttachments.barrel,
          grip: w.defaultAttachments.grip,
        };
      }
      if (slot === 'optic') return { ...this.loadout, optic: val as OpticId };
      if (slot === 'barrel') return { ...this.loadout, barrel: val as BarrelId };
      if (slot === 'grip') return { ...this.loadout, grip: val as GripId };
      if (slot === 'camo') return { ...this.loadout, camo: val as WeaponCamoId };
      return { ...this.loadout, reticleColor: val as ReticleColorId };
    };

    tray.querySelectorAll<HTMLButtonElement>('[data-val]').forEach((btn) => {
      const val = btn.dataset.val!;
      btn.addEventListener('mouseenter', () => {
        if (performance.now() < this.suppressHoverUntilMs) return;
        this.playUiSound('hover');
        const cand = buildCandidate(val);
        this.previewLoadout = cand;
        this.renderGunsmithStatsPanel();
        if (this.hoverPreviewTimer !== null) {
          window.clearTimeout(this.hoverPreviewTimer);
        }
        this.hoverPreviewTimer = window.setTimeout(() => {
          this.hoverPreviewTimer = null;
          if (this.isGunsmithOpen() && this.previewLoadout === cand) {
            this.hoverPreviewDispatched = true;
            this.callbacks.onPreviewLoadout?.({ ...cand });
          }
        }, 85);
      });
      btn.addEventListener('mouseleave', () => {
        if (this.hoverPreviewTimer !== null) {
          window.clearTimeout(this.hoverPreviewTimer);
          this.hoverPreviewTimer = null;
        }
        const shouldReset3d = this.hoverPreviewDispatched;
        this.hoverPreviewDispatched = false;
        this.previewLoadout = null;
        this.renderGunsmithStatsPanel();
        if (shouldReset3d) {
          this.callbacks.onPreviewLoadout?.(null);
        }
      });
      btn.addEventListener('click', () => {
        this.suppressHoverUntilMs = performance.now() + 320;
        const next = buildCandidate(val);
        this.loadout = next;
        const targetSlot: GunsmithWeaponSlot = isMeleeWeapon(next.weaponId)
          ? 'melee'
          : isSecondaryWeapon(next.weaponId)
            ? 'secondary'
            : this.gunsmithWeaponSlot;
        this.gunsmithWeaponSlot = targetSlot;
        if (targetSlot === 'melee') {
          this.knifeLoadout = { ...next };
        } else if (targetSlot === 'secondary') {
          this.secondaryLoadout = { ...next };
        } else {
          this.primaryLoadout = { ...next };
        }
        this.clearHoverPreview(false);
        this.dirtyTabs.play = true;
        this.callbacks.onSelectLoadout({ ...next }, targetSlot);
        this.playUiSound('equip');
        if (slot === 'weapon' || slot === 'knife') {
          this.renderGunsmithView();
          this.triggerPop(pane.querySelector(`#gs-option-tray [data-val="${val}"]`));
        } else {
          tray.querySelectorAll<HTMLButtonElement>('.gs-option-card').forEach((c) => {
            c.classList.toggle('equipped', c.dataset.val === val);
          });
          const slotValEl = pane.querySelector(`[data-gs-slot="${slot}"] .gs-slot-val`);
          if (slotValEl) {
            slotValEl.textContent = this.compactSlotValue(slot, next);
          }
          this.renderGunsmithStatsPanel();
          this.triggerPop(btn);
        }
      });
    });
  }

  /* =========================================================================
   * SAME-WI-FI LAN MULTIPLAYER (USERNAME GATE -> WI-FI RADAR -> LAN ROOM)
   * ========================================================================= */

  private renderOsBadgeHtml(osId: ClientOsId, osLabel: string): string {
    const iconSvg =
      osId === 'macos' || osId === 'ios' || osId === 'ipados'
        ? `<svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M11.6 8.3c0-1.9 1.6-2.9 1.7-3-.9-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.6.8-3.3 2-.9 1.6-.2 4.1.7 5.4.5.7 1.1 1.5 1.9 1.5.7 0 1-.5 1.9-.5s1.1.5 1.9.5c.8 0 1.3-.7 1.8-1.4.6-.8.8-1.6.8-1.7-.1 0-1.9-.7-1.9-2.2zM9.7 2.8c.4-.5.7-1.2.6-1.9-.6 0-1.4.4-1.8.9-.4.4-.7 1.1-.6 1.8.7.1 1.4-.3 1.8-.8z"/></svg>`
        : osId === 'windows'
          ? `<svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1 2.7l6-.8v5.8H1V2.7zm6.8-.9L15 1v6.7H7.8V1.8zM1 8.4h6v5.7l-6-.8V8.4zm6.8 0H15V15l-7.2-.9V8.4z"/></svg>`
          : osId === 'android'
            ? `<svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.4 5.2l-1-1.7.7-.4 1 1.7a5.4 5.4 0 0 1 5.8 0l1-1.7.7.4-1 1.7A4.7 4.7 0 0 1 13.4 9H2.6a4.7 4.7 0 0 1 1.8-3.8zM6 7.4a.6.6 0 1 0 0-1.2.6.6 0 0 0 0 1.2zm4 0a.6.6 0 1 0 0-1.2.6.6 0 0 0 0 1.2zM3 9.8h10V13a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13V9.8z"/></svg>`
            : `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="9" rx="1"/><path d="M5 14h6M8 11.5V14"/></svg>`;
    return `<span class="lan-os-pill os-${escapeHtml(osId)}">${iconSvg}<span>${escapeHtml(osLabel)}</span></span>`;
  }

  private renderLanFriendsListHtml(): string {
    const peers = this.lanSnap?.peers ?? [];
    if (peers.length === 0) {
      return `
        <div class="lan-friends-empty" id="lan-friends-empty">
          NO OTHER DEVICES DETECTED YET · HAVE FRIENDS OPEN SUPERSTRIKE &rarr; LAN ON THE SAME WI-FI TO SEE THEIR USERNAME &amp; OS HERE
        </div>
      `;
    }
    return `
      <table class="p2p-member-table" id="lan-friends-table">
        <thead>
          <tr>
            <th>USERNAME</th>
            <th>OPERATING SYSTEM</th>
            <th>STATUS</th>
            <th>ACTION</th>
          </tr>
        </thead>
        <tbody>
          ${peers
            .map((p) => {
              const mapLabel = p.mapId && MAP_CATALOG[p.mapId] ? MAP_CATALOG[p.mapId].name : 'ARENA';
              const modeLabel = p.mode === 'tdm' ? 'TDM' : 'FFA';
              const statusText =
                p.status === 'hosting'
                  ? `HOSTING ${escapeHtml(mapLabel)} · ${modeLabel} (${p.playerCount}/${p.maxPlayers})`
                  : p.status === 'in_match'
                    ? `IN MATCH · ${escapeHtml(mapLabel)}`
                    : 'ONLINE · SAME WI-FI';
              const actionHtml =
                p.status === 'hosting' && p.roomCode
                  ? `<button type="button" class="deploy-cta-btn lan-mini-btn" data-lan-join-code="${escapeHtml(p.roomCode)}" data-lan-join-tr="${escapeHtml(p.transport)}">JOIN MATCH</button>`
                  : `<span class="lan-count-badge">${p.status === 'in_match' ? 'IN GAME' : 'READY'}</span>`;
              return `
                <tr data-lan-peer-id="${escapeHtml(p.peerId)}">
                  <td>
                    <strong>${escapeHtml(p.username)}</strong>
                    ${p.sameDevice ? '<span class="lan-count-badge" style="margin-left:6px;opacity:0.75;">THIS DEVICE</span>' : ''}
                  </td>
                  <td>${this.renderOsBadgeHtml(p.osId, p.osLabel)}</td>
                  <td><span class="lan-peer-status ${escapeHtml(p.status)}">${statusText}</span></td>
                  <td>${actionHtml}</td>
                </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  private bindLanJoinButtons(root: ParentNode): void {
    root.querySelectorAll<HTMLButtonElement>('[data-lan-join-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.lanJoinCode;
        const tr = (btn.dataset.lanJoinTr as P2pTransportMode | undefined) ?? this.p2pTransport;
        if (!code) return;
        this.playUiSound('confirm');
        this.callbacks.onP2pJoinRoom?.(code, tr);
      });
    });
  }

  private patchLanFriendsInPlace(): boolean {
    const pane = this.paneElByTab.lobby;
    const section = pane.querySelector<HTMLElement>('#lan-friends-section');
    if (!section || !this.lanSnap?.usernameConfirmed) return false;
    const badge = pane.querySelector<HTMLElement>('#lan-wifi-badge');
    if (badge) {
      badge.innerHTML = `<span class="lan-radar-dot"></span><span>${escapeHtml(this.lanSnap.networkBadge)}</span>`;
    }
    const countEl = pane.querySelector<HTMLElement>('#lan-friends-count');
    if (countEl) {
      const n = this.lanSnap.peers.length;
      countEl.textContent = `${n} ${n === 1 ? 'FRIEND' : 'FRIENDS'} ON WI-FI`;
    }
    section.innerHTML = this.renderLanFriendsListHtml();
    this.bindLanJoinButtons(section);
    return true;
  }

  private renderCustomLobbyView(): void {
    const pane = this.paneElByTab.lobby;
    this.dirtyTabs.lobby = false;
    const snap = this.p2pSnap;
    const lan = this.lanSnap;
    const localOs = lan?.localOs ?? detectClientOs();
    const usernameConfirmed = Boolean(lan?.usernameConfirmed);
    const connected = Boolean(snap?.connected);
    const isHost = Boolean(snap?.isHost);
    const mode = snap?.config.mode === 'tdm' ? 'tdm' : this.lanHostMode;
    const activeMapId: MapId =
      connected && snap?.config.mapId && MAP_CATALOG[snap.config.mapId]
        ? snap.config.mapId
        : this.currentMapId;
    const activeMapName = MAP_CATALOG[activeMapId]?.name ?? 'KILLBOX';
    const canPickMap = !connected || isHost;

    if (!this.lanUsernameDraft && lan?.username) {
      this.lanUsernameDraft = lan.username;
    }
    if (!this.lanGroupDraft && lan?.customGroupCode) {
      this.lanGroupDraft = lan.customGroupCode;
    }

    const p2pMapTilesHtml = TACTICAL_MAP_IDS.map((mid) => {
      const pres = getLobbyMapPresentation(mid);
      const isSelected = activeMapId === mid;
      return `
        <button
          type="button"
          class="lobby-map-tile ${isSelected ? 'selected' : ''}"
          data-p2p-map-id="${mid}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
          ${canPickMap ? '' : 'disabled'}
        >
          <div class="lobby-map-tile-top">
            <span class="lobby-map-tile-tag">${escapeHtml(pres.tag)}</span>
            <span class="lobby-map-tile-size">${escapeHtml(pres.sizeLabel)}</span>
          </div>
          <div class="lobby-map-tile-name">${escapeHtml(pres.shortName)}</div>
        </button>`;
    }).join('');

    const mapPickerHtml = `
      <div class="p2p-map-block">
        <div class="p2p-map-label">ARENA MAP ${connected && !isHost ? '· HOST SELECTED' : '· 4 CONTINUOUS-LOOP ARENAS'}</div>
        <div class="p2p-map-strip" id="p2p-map-strip" role="group" aria-label="LAN Map Selector">
          ${p2pMapTilesHtml}
        </div>
      </div>
    `;

    let bodyHtml = '';
    if (!usernameConfirmed && !connected) {
      // STEP 1: Username Setup Gate (required before entering Same-Wi-Fi Friends Radar)
      const recentNames = lan?.recentUsernames ?? [];
      const recentRowHtml =
        recentNames.length > 0
          ? `<div class="lan-recent-row">
              <span class="lan-recent-label">SAVED</span>
              ${recentNames
                .map(
                  (name) =>
                    `<button type="button" class="fps-toggle-btn lan-mini-btn" data-lan-recent="${escapeHtml(name)}">${escapeHtml(name)}</button>`,
                )
                .join('')}
            </div>`
          : '';
      bodyHtml = `
        <div class="lan-gate-card" id="lan-username-gate">
          <div class="lan-gate-kicker">SAME WI-FI MULTIPLAYER</div>
          <div class="lan-gate-title">PICK YOUR USERNAME</div>
          <div class="lan-gate-device-row">
            <span class="lan-gate-device-label">DETECTED OPERATING SYSTEM</span>
            ${this.renderOsBadgeHtml(localOs.id, localOs.label)}
          </div>
          <form class="lan-gate-form" id="lan-username-form">
            <input
              type="text"
              class="fps-input lan-username-input"
              id="lan-username-input"
              placeholder="ENTER USERNAME..."
              value="${escapeHtml(this.lanUsernameDraft)}"
              maxlength="18"
              autocomplete="off"
              spellcheck="false"
            />
            <button type="submit" class="deploy-cta-btn" id="lan-confirm-username" style="font-size:15px;padding:10px 24px;">
              SCAN WI-FI
            </button>
          </form>
          ${recentRowHtml}
          <div class="lan-gate-error" id="lan-username-error">${escapeHtml(this.lanUsernameError)}</div>
        </div>
      `;
    } else if (!connected) {
      // STEP 2: Live Same-Wi-Fi Friends Radar + 1-Click Host LAN Match
      const friendCount = lan?.peers.length ?? 0;
      bodyHtml = `
        <div class="lan-identity-bar">
          <div class="lan-identity-left">
            <span class="lan-me-name">${escapeHtml(lan?.username || 'OPERATOR')}</span>
            ${this.renderOsBadgeHtml(localOs.id, localOs.label)}
            <button type="button" class="fps-toggle-btn lan-mini-btn" id="lan-change-name">CHANGE NAME</button>
          </div>
          <div class="lan-identity-right">
            <span class="lan-wifi-pill" id="lan-wifi-badge">
              <span class="lan-radar-dot"></span>
              <span>${escapeHtml(lan?.networkBadge ?? 'SCANNING WI-FI...')}</span>
            </span>
            <div class="lan-group-row">
              <input
                type="text"
                class="fps-input lan-group-input"
                id="lan-group-input"
                placeholder="WI-FI GROUP"
                value="${escapeHtml(this.lanGroupDraft)}"
                maxlength="14"
                title="Optional shared group code if your school or office Wi-Fi splits subnets"
              />
              <button type="button" class="fps-toggle-btn lan-mini-btn" id="lan-group-apply">SET</button>
            </div>
          </div>
        </div>

        <div class="lan-section-head">
          <div class="lan-section-title">FRIENDS ON YOUR WI-FI</div>
          <div class="lan-count-badge" id="lan-friends-count">${friendCount} ${friendCount === 1 ? 'FRIEND' : 'FRIENDS'} ON WI-FI</div>
        </div>
        <div id="lan-friends-section">
          ${this.renderLanFriendsListHtml()}
        </div>

        ${mapPickerHtml}
        <div class="p2p-row" style="justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div class="p2p-row" style="margin:0;">
            <button type="button" class="fps-toggle-btn ${this.lanHostMode === 'ffa' ? 'on' : ''}" data-lan-host-mode="ffa">FREE-FOR-ALL</button>
            <button type="button" class="fps-toggle-btn ${this.lanHostMode === 'tdm' ? 'on' : ''}" data-lan-host-mode="tdm">TEAM DEATHMATCH</button>
            <button type="button" class="deploy-cta-btn" id="p2p-create" style="font-size:16px;padding:10px 24px;">HOST LAN MATCH</button>
          </div>
          <div class="p2p-row" style="margin:0;">
            <input type="text" class="fps-input" id="p2p-code-input" placeholder="ROOM CODE" value="${escapeHtml(this.p2pJoinCodeInput)}" maxlength="12" style="width:152px;" />
            <button type="button" class="pause-btn" id="p2p-join" style="padding:9px 18px;font-size:14px;">JOIN CODE</button>
          </div>
        </div>
      `;
    } else {
      // STEP 3: Active Connected LAN Match Room
      const members = snap!.members;
      const peerOsByName = new Map<string, { osId: ClientOsId; osLabel: string }>();
      for (const p of lan?.peers ?? []) {
        peerOsByName.set(p.username.toUpperCase(), { osId: p.osId, osLabel: p.osLabel });
      }
      bodyHtml = `
        <div class="lan-identity-bar">
          <div class="lan-identity-left">
            <span class="lan-me-name">${escapeHtml(lan?.username || 'OPERATOR')}</span>
            ${this.renderOsBadgeHtml(localOs.id, localOs.label)}
          </div>
          <div class="lan-identity-right">
            <span class="lan-wifi-pill" id="lan-wifi-badge">
              <span class="lan-radar-dot"></span>
              <span>${escapeHtml(lan?.networkBadge ?? 'LAN ROOM')}</span>
            </span>
            <span class="lan-count-badge" id="lan-friends-count">${lan?.peers.length ?? 0} ON WI-FI</span>
          </div>
        </div>

        ${mapPickerHtml}
        <div class="p2p-row" style="justify-content:space-between;flex-wrap:wrap;">
          <div>
            <div class="gs-weapon-class">LAN ROOM · ${isHost ? 'HOST' : 'CLIENT'}</div>
            <div class="gs-weapon-name">${escapeHtml(snap!.roomCode ?? '')}</div>
          </div>
          <div class="p2p-row" style="margin:0;">
            ${
              isHost
                ? `<button type="button" class="fps-toggle-btn ${mode === 'ffa' ? 'on' : ''}" data-p2p-mode="ffa">FREE-FOR-ALL</button>
                   <button type="button" class="fps-toggle-btn ${mode === 'tdm' ? 'on' : ''}" data-p2p-mode="tdm">TEAM DEATHMATCH</button>
                   <button type="button" class="fps-toggle-btn ${snap!.config.fillWithBots ? 'on' : ''}" id="p2p-fill-bots">BOTS: ${snap!.config.fillWithBots ? 'ON' : 'OFF'}</button>
                   <button type="button" class="deploy-cta-btn" id="p2p-launch" style="font-size:16px;padding:10px 24px;">LAUNCH MATCH</button>`
                : ''
            }
            ${mode === 'tdm' ? `<button type="button" class="fps-toggle-btn" id="p2p-swap-team">SWAP SQUAD</button>` : ''}
            <button type="button" class="pause-btn danger" id="p2p-leave" style="padding:9px 18px;font-size:14px;">LEAVE</button>
          </div>
        </div>
        <table class="p2p-member-table">
          <thead>
            <tr><th>USERNAME</th><th>OS</th><th>ROLE</th><th>SQUAD</th><th>PING</th></tr>
          </thead>
          <tbody>
            ${members
              .map((m) => {
                const isMe = m.peerId === snap!.localPeerId;
                const osMeta = isMe
                  ? { osId: localOs.id, osLabel: localOs.label }
                  : (peerOsByName.get(m.callsign.toUpperCase()) ?? { osId: 'unknown' as ClientOsId, osLabel: 'LAN' });
                return `
              <tr>
                <td>${escapeHtml(m.callsign)}${isMe ? ' (YOU)' : ''}</td>
                <td>${this.renderOsBadgeHtml(osMeta.osId, osMeta.osLabel)}</td>
                <td>${m.isHost ? 'HOST' : 'PEER'}</td>
                <td>${mode === 'ffa' ? 'FREE-FOR-ALL' : m.team === 'attacker' ? 'BLUE' : 'RED'}</td>
                <td>${Math.round(m.rttMs)} ms</td>
              </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      `;
    }

    pane.innerHTML = `
      <div class="fps-modal-panel">
        <div class="sb-header">
          <div>
            <div class="sb-title">LAN MULTIPLAYER</div>
            <div class="sb-subtitle" id="p2p-map-subtitle">${escapeHtml(activeMapName)} · SAME WI-FI FRIENDS</div>
          </div>
          ${!this.gunsmithOpenedMidMatch ? `<button type="button" class="fps-toggle-btn" id="btn-panel-back-lobby">&larr; BACK TO LOBBY</button>` : ''}
        </div>
        ${bodyHtml}
      </div>
    `;

    this.bindHoverSound(pane, 'button');

    pane.querySelector('#btn-panel-back-lobby')?.addEventListener('click', () => {
      this.playUiSound('click');
      this.openShellTab('play');
    });

    // Step 1: Username Gate events
    const usernameInput = pane.querySelector<HTMLInputElement>('#lan-username-input');
    const usernameForm = pane.querySelector<HTMLFormElement>('#lan-username-form');
    usernameInput?.addEventListener('input', () => {
      this.lanUsernameDraft = usernameInput.value;
      if (this.lanUsernameError) {
        this.lanUsernameError = '';
        const errEl = pane.querySelector<HTMLElement>('#lan-username-error');
        if (errEl) errEl.textContent = '';
      }
    });
    usernameForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = usernameInput?.value ?? this.lanUsernameDraft;
      const ok = this.callbacks.onLanConfirmUsername?.(raw) ?? false;
      if (ok) {
        this.lanUsernameError = '';
        this.playUiSound('confirm');
      } else {
        this.lanUsernameError = 'ENTER 2 TO 18 LETTERS OR NUMBERS';
        const errEl = pane.querySelector<HTMLElement>('#lan-username-error');
        if (errEl) errEl.textContent = this.lanUsernameError;
        this.playUiSound('click');
      }
    });
    pane.querySelectorAll<HTMLButtonElement>('[data-lan-recent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = btn.dataset.lanRecent ?? '';
        if (!picked) return;
        this.lanUsernameDraft = picked;
        if (usernameInput) usernameInput.value = picked;
        const ok = this.callbacks.onLanConfirmUsername?.(picked) ?? false;
        this.playUiSound(ok ? 'confirm' : 'click');
      });
    });

    // Step 2: Change Username + Optional Wi-Fi Group + Friends Join Buttons
    pane.querySelector('#lan-change-name')?.addEventListener('click', () => {
      this.playUiSound('click');
      this.lanUsernameError = '';
      this.callbacks.onLanChangeUsername?.();
    });
    const groupInput = pane.querySelector<HTMLInputElement>('#lan-group-input');
    groupInput?.addEventListener('input', () => {
      this.lanGroupDraft = groupInput.value.toUpperCase();
    });
    pane.querySelector('#lan-group-apply')?.addEventListener('click', () => {
      this.playUiSound('click');
      this.callbacks.onLanSetGroupCode?.(groupInput?.value ?? this.lanGroupDraft);
    });
    this.bindLanJoinButtons(pane);

    pane.querySelectorAll<HTMLButtonElement>('[data-lan-host-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.playUiSound('click');
        this.lanHostMode = btn.dataset.lanHostMode === 'tdm' ? 'tdm' : 'ffa';
        this.renderCustomLobbyView();
      });
    });

    pane.querySelectorAll<HTMLButtonElement>('#p2p-map-strip [data-p2p-map-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!canPickMap) return;
        const nextMapId = btn.dataset.p2pMapId as MapId | undefined;
        if (!nextMapId || !MAP_CATALOG[nextMapId]) return;
        this.playUiSound('click');
        const changed = this.currentMapId !== nextMapId;
        this.currentMapId = nextMapId;
        this.dirtyTabs.play = true;
        this.syncTopbarMapName(nextMapId);
        if (connected && isHost) {
          this.callbacks.onP2pUpdateConfig?.({ mapId: nextMapId, sitePairIndex: 0 });
        }
        if (changed) {
          if (this.callbacks.onSelectLobbyMap) {
            this.callbacks.onSelectLobbyMap(nextMapId);
          } else {
            this.callbacks.onSelectMap?.(nextMapId, 0);
          }
        }
        this.renderCustomLobbyView();
      });
    });

    const codeInput = pane.querySelector<HTMLInputElement>('#p2p-code-input');
    codeInput?.addEventListener('input', () => {
      this.p2pJoinCodeInput = codeInput.value.toUpperCase();
    });
    pane.querySelector('#p2p-create')?.addEventListener('click', () => {
      this.playUiSound('confirm');
      const transport = this.lanSnap?.preferredTransport ?? this.p2pTransport;
      this.callbacks.onP2pCreateRoom?.(transport, this.currentMapId, this.lanHostMode);
    });
    pane.querySelector('#p2p-join')?.addEventListener('click', () => {
      const code = this.p2pJoinCodeInput.trim();
      if (code) {
        this.playUiSound('confirm');
        const transport = this.lanSnap?.preferredTransport ?? this.p2pTransport;
        this.callbacks.onP2pJoinRoom?.(code, transport);
      }
    });
    pane.querySelectorAll<HTMLButtonElement>('[data-p2p-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.playUiSound('click');
        this.callbacks.onP2pUpdateConfig?.({
          mode: btn.dataset.p2pMode === 'tdm' ? 'tdm' : 'ffa',
          mapId: activeMapId,
        });
      });
    });
    pane.querySelector('#p2p-fill-bots')?.addEventListener('click', () => {
      this.playUiSound('click');
      this.callbacks.onP2pUpdateConfig?.({ fillWithBots: !snap?.config.fillWithBots });
    });
    pane.querySelector('#p2p-swap-team')?.addEventListener('click', () => {
      this.playUiSound('click');
      this.callbacks.onP2pToggleTeam?.();
    });
    pane.querySelector('#p2p-launch')?.addEventListener('click', () => {
      this.playUiSound('confirm');
      this.callbacks.onP2pLaunchMatch?.();
    });
    pane.querySelector('#p2p-leave')?.addEventListener('click', () => {
      this.playUiSound('click');
      this.callbacks.onP2pLeaveRoom?.();
    });

    if (usernameInput && this.shellOpen && this.shellTab === 'lobby') {
      usernameInput.focus();
      usernameInput.select();
    }
  }

  /* =========================================================================
   * SETTINGS VIEW
   * ========================================================================= */

  private renderSettingsView(): void {
    const pane = this.paneElByTab.settings;
    this.dirtyTabs.settings = false;
    const s = this.settings;
    const BASE_HIP_RAD_PER_PX = 0.0022;
    let bodyHtml = '';

    if (this.settingsTab === 'controls') {
      const sensScale = Math.max(0.25, Math.min(4.0, s.hipSensitivity / BASE_HIP_RAD_PER_PX));
      bodyHtml = `
        <div class="settings-grid">
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">HIPFIRE SENSITIVITY</span>
              <span class="setting-value">${sensScale.toFixed(2)}</span>
            </div>
            <input class="fps-range" type="range" min="0.25" max="4.0" step="0.05" value="${sensScale.toFixed(2)}" data-sens-scale="1" />
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">ADS SENSITIVITY</span>
              <span class="setting-value">${s.adsSensitivityMultiplier.toFixed(2)}x</span>
            </div>
            <input class="fps-range" type="range" min="0.25" max="1.25" step="0.05" value="${s.adsSensitivityMultiplier}" data-num="adsSensitivityMultiplier" />
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">TOGGLE ADS</span>
              <button type="button" class="fps-toggle-btn ${s.toggleAds ? 'on' : ''}" data-bool="toggleAds">${s.toggleAds ? 'TOGGLE' : 'HOLD'}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">LEAN MODE (${escapeHtml(formatKeyCodeLabel(s.keybinds.leanLeft))} · ${escapeHtml(formatKeyCodeLabel(s.keybinds.leanRight))})</span>
              <button type="button" class="fps-toggle-btn ${s.toggleLean ? 'on' : ''}" data-bool="toggleLean">${s.toggleLean ? 'TOGGLE' : 'HOLD'}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">TOGGLE CROUCH</span>
              <button type="button" class="fps-toggle-btn ${s.toggleCrouch ? 'on' : ''}" data-bool="toggleCrouch">${s.toggleCrouch ? 'TOGGLE' : 'HOLD'}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">INVERT Y-AXIS</span>
              <button type="button" class="fps-toggle-btn ${s.invertY ? 'on' : ''}" data-bool="invertY">${s.invertY ? 'ON' : 'OFF'}</button>
            </div>
          </div>
        </div>
      `;
    } else if (this.settingsTab === 'display') {
      bodyHtml = `
        <div class="settings-grid">
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">GRAPHICS QUALITY</span>
              <span class="setting-value">${s.graphicsPreset === 'laptop_performance' ? 'LOW' : s.graphicsPreset === 'high_fidelity' ? 'CINEMATIC' : 'BALANCED'}</span>
            </div>
            <div style="display:flex;gap:6px;margin-top:6px;">
              <button type="button" class="fps-toggle-btn ${s.graphicsPreset === 'laptop_performance' ? 'on' : ''}" data-preset="laptop_performance" style="flex:1;white-space:nowrap;">LOW</button>
              <button type="button" class="fps-toggle-btn ${s.graphicsPreset === 'macbook_air_balanced' ? 'on' : ''}" data-preset="macbook_air_balanced" style="flex:1;white-space:nowrap;">BALANCED</button>
              <button type="button" class="fps-toggle-btn ${s.graphicsPreset === 'high_fidelity' ? 'on' : ''}" data-preset="high_fidelity" style="flex:1;white-space:nowrap;">CINEMATIC</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">FIELD OF VIEW</span>
              <span class="setting-value">${Math.round(s.fovHorizontalDeg)}°</span>
            </div>
            <input class="fps-range" type="range" min="70" max="105" step="1" value="${Math.min(105, Math.max(70, s.fovHorizontalDeg))}" data-num="fovHorizontalDeg" />
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">RENDER SCALE</span>
              <span class="setting-value">${Math.round(s.renderScale * 100)}%</span>
            </div>
            <input class="fps-range" type="range" min="0.5" max="1.5" step="0.05" value="${s.renderScale}" data-num="renderScale" />
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">DYNAMIC RESOLUTION</span>
              <button type="button" class="fps-toggle-btn ${s.dynamicResolution ? 'on' : ''}" data-bool="dynamicResolution">${s.dynamicResolution ? 'ON' : 'OFF'}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">SHOW FPS · DRAW CALLS</span>
              <button type="button" class="fps-toggle-btn ${s.showPerformanceOverlay ? 'on' : ''}" data-bool="showPerformanceOverlay">${s.showPerformanceOverlay ? 'ON' : 'OFF'}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">MASTER VOLUME</span>
              <span class="setting-value">${Math.round(s.masterVolume * 100)}%</span>
            </div>
            <input class="fps-range" type="range" min="0" max="1" step="0.05" value="${s.masterVolume}" data-num="masterVolume" />
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">SFX VOLUME</span>
              <span class="setting-value">${Math.round(s.sfxVolume * 100)}%</span>
            </div>
            <input class="fps-range" type="range" min="0" max="1" step="0.05" value="${s.sfxVolume}" data-num="sfxVolume" />
          </div>
          <div class="setting-row">
            <div class="setting-row-top">
              <span class="setting-label">CAMERA SHAKE</span>
              <span class="setting-value">${Math.round(s.screenShakeStrength * 100)}%</span>
            </div>
            <input class="fps-range" type="range" min="0" max="1" step="0.1" value="${s.screenShakeStrength}" data-num="screenShakeStrength" />
          </div>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="settings-grid keybinds-grid">
          ${V2_ACTIVE_KEYBIND_ACTIONS.map((act) => {
            const listening = this.capturingKeybindAction === act;
            return `
              <div class="setting-row">
                <div class="setting-row-top">
                  <span class="setting-label">${escapeHtml(KEYBIND_LABELS[act])}</span>
                  <button type="button" class="fps-toggle-btn ${listening ? 'on' : ''}" data-kb="${act}">
                    ${listening ? 'PRESS KEY...' : escapeHtml(formatKeyCodeLabel(s.keybinds[act]))}
                  </button>
                </div>
              </div>`;
          }).join('')}
        </div>
        <div class="settings-fixed-footer">
          <span class="settings-fixed-label">MOUSE &amp; SYSTEM</span>
          <span class="settings-fixed-chip"><span class="hud-keycap">SCROLL</span>VARIABLE SCOPE ZOOM (LPVO · SNIPER)</span>
          <span class="settings-fixed-chip"><span class="hud-keycap">LMB · RMB</span>FIRE (OR KNIFE SLASH · HEAVY) · ADS</span>
          <span class="settings-fixed-chip"><span class="hud-keycap">ESC</span>PAUSE MENU · BACK</span>
        </div>
      `;
    }

    pane.innerHTML = `
      <div class="fps-modal-panel">
        <div class="sb-header">
          <div class="sb-title">SETTINGS</div>
          <div class="sb-header-actions">
            <button type="button" class="fps-toggle-btn" id="btn-reset-settings">RESET DEFAULTS</button>
            ${!this.gunsmithOpenedMidMatch ? `<button type="button" class="fps-toggle-btn" id="btn-panel-back-lobby">&larr; BACK TO LOBBY</button>` : ''}
          </div>
        </div>
        <div class="panel-subtabs">
          <button type="button" class="panel-subtab ${this.settingsTab === 'controls' ? 'active' : ''}" data-stab="controls">CONTROLS</button>
          <button type="button" class="panel-subtab ${this.settingsTab === 'display' ? 'active' : ''}" data-stab="display">DISPLAY &amp; AUDIO</button>
          <button type="button" class="panel-subtab ${this.settingsTab === 'keybinds' ? 'active' : ''}" data-stab="keybinds">KEYBINDS</button>
        </div>
        ${bodyHtml}
      </div>
    `;

    this.bindHoverSound(pane, 'button');

    pane.querySelector('#btn-panel-back-lobby')?.addEventListener('click', () => {
      this.playUiSound('click');
      this.capturingKeybindAction = null;
      this.openShellTab('play');
    });

    pane.querySelectorAll<HTMLButtonElement>('[data-stab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.playUiSound('click');
        this.capturingKeybindAction = null;
        this.settingsTab = btn.dataset.stab as SettingsTabId;
        this.renderSettingsView();
      });
    });

    pane.querySelectorAll<HTMLInputElement>('[data-sens-scale]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const scale = Math.max(0.25, Math.min(4.0, parseFloat(inp.value) || 1.0));
        const radPerPx = Math.max(0.0005, Math.min(0.01, scale * BASE_HIP_RAD_PER_PX));
        this.settings = { ...this.settings, hipSensitivity: radPerPx };
        this.callbacks.onChangeSettings({ ...this.settings, keybinds: { ...this.settings.keybinds } });
        const valEl = inp.parentElement?.querySelector('.setting-value');
        if (valEl) valEl.textContent = scale.toFixed(2);
      });
    });

    pane.querySelectorAll<HTMLInputElement>('[data-num]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const key = inp.dataset.num as keyof PlayerSettings;
        const val = parseFloat(inp.value);
        this.settings = { ...this.settings, [key]: val };
        this.callbacks.onChangeSettings({ ...this.settings, keybinds: { ...this.settings.keybinds } });
        const valEl = inp.parentElement?.querySelector('.setting-value');
        if (valEl) {
          if (key === 'fovHorizontalDeg') valEl.textContent = `${Math.round(val)}°`;
          else if (key === 'adsSensitivityMultiplier') valEl.textContent = `${val.toFixed(2)}x`;
          else valEl.textContent = `${Math.round(val * 100)}%`;
        }
      });
    });

    pane.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.playUiSound('click');
        const preset = btn.dataset.preset as PlayerSettings['graphicsPreset'];
        if (!preset) return;
        const nextScale =
          preset === 'laptop_performance' ? 0.85 : preset === 'high_fidelity' ? 1.15 : 1.0;
        const nextDyn = preset === 'laptop_performance';
        this.settings = {
          ...this.settings,
          graphicsPreset: preset,
          renderScale: nextScale,
          dynamicResolution: nextDyn,
        };
        this.callbacks.onChangeSettings({ ...this.settings, keybinds: { ...this.settings.keybinds } });
        this.renderSettingsView();
      });
    });

    pane.querySelectorAll<HTMLButtonElement>('[data-bool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.playUiSound('click');
        const key = btn.dataset.bool as keyof PlayerSettings;
        this.settings = { ...this.settings, [key]: !this.settings[key] };
        this.callbacks.onChangeSettings({ ...this.settings, keybinds: { ...this.settings.keybinds } });
        this.renderSettingsView();
      });
    });

    pane.querySelectorAll<HTMLButtonElement>('[data-kb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.playUiSound('click');
        this.capturingKeybindAction = btn.dataset.kb as KeybindAction;
        this.renderSettingsView();
      });
    });

    pane.querySelector('#btn-reset-settings')?.addEventListener('click', () => {
      this.playUiSound('confirm');
      this.capturingKeybindAction = null;
      this.settings = cloneDefaultSettings();
      this.dirtyTabs.play = true;
      this.dirtyTabs.gunsmith = true;
      this.callbacks.onChangeSettings({ ...this.settings, keybinds: { ...this.settings.keybinds } });
      this.syncDynamicHudKeycaps();
      this.renderSettingsView();
    });
  }

  /* =========================================================================
   * GLOBAL HOTKEYS (GUNSMITH, SCOREBOARD, ESC = PAUSE / BACK)
   * ========================================================================= */

  private handleWindowKeyDown(e: KeyboardEvent): void {
    if (this.capturingKeybindAction) {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') {
        const targetAction = this.capturingKeybindAction;
        const oldCode = this.settings.keybinds[targetAction];
        const nextKeybinds = { ...this.settings.keybinds };
        for (const act of V2_ACTIVE_KEYBIND_ACTIONS) {
          if (act !== targetAction && nextKeybinds[act] === e.code) {
            nextKeybinds[act] = oldCode;
          }
        }
        nextKeybinds[targetAction] = e.code;
        this.settings = {
          ...this.settings,
          keybinds: nextKeybinds,
        };
        this.dirtyTabs.play = true;
        this.dirtyTabs.gunsmith = true;
        this.callbacks.onChangeSettings({ ...this.settings, keybinds: { ...this.settings.keybinds } });
        this.syncDynamicHudKeycaps();
        this.playUiSound('equip');
      }
      this.capturingKeybindAction = null;
      this.renderSettingsView();
      return;
    }

    const activeTag = (document.activeElement?.tagName ?? '').toLowerCase();
    if (activeTag === 'input' || activeTag === 'textarea') return;

    if (this.finalKillcamActive) {
      if (!e.repeat && (e.code === 'Space' || e.code === 'Escape' || e.code === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onSkipFinalKillcam?.();
      }
      return;
    }

    const scoreboardKey = this.settings.keybinds.scoreboard;
    if (e.code === scoreboardKey && !this.shellOpen && !this.pauseMenuOpen) {
      e.preventDefault();
      if (!this.scoreboardOpen) {
        this.setScoreboardOpen(true);
      }
      return;
    }

    if (e.repeat) return;

    if (this.isGunsmithOpen()) {
      if (e.code === this.settings.keybinds.slotPrimary) {
        e.preventDefault();
        this.switchGunsmithWeaponSlot('primary');
        return;
      }
      if (e.code === this.settings.keybinds.slotSecondary) {
        e.preventDefault();
        this.switchGunsmithWeaponSlot('secondary');
        return;
      }
      if (e.code === this.settings.keybinds.slotKnife) {
        e.preventDefault();
        this.switchGunsmithWeaponSlot('melee');
        return;
      }
    }

    if (e.code === this.settings.keybinds.gunsmith) {
      e.preventDefault();
      if (this.shellOpen && this.shellTab === 'gunsmith') {
        this.playUiSound('click');
        this.closeGunsmithAndResume();
      } else if (this.shellOpen) {
        this.playUiSound('click');
        this.openGunsmith(this.gunsmithOpenedMidMatch);
      } else if (!this.victoryEl.classList.contains('open')) {
        this.playUiSound('click');
        this.openGunsmith(true);
      }
      return;
    }

    if (e.code === this.settings.keybinds.p2pLobby) {
      e.preventDefault();
      if (this.shellOpen && this.shellTab === 'lobby') {
        this.playUiSound('click');
        if (this.gunsmithOpenedMidMatch) {
          this.closeGunsmithAndResume();
        } else {
          this.openShellTab('play');
        }
      } else if (!this.victoryEl.classList.contains('open')) {
        this.playUiSound('click');
        this.pauseMenuOpen = false;
        this.pauseEl.classList.remove('open');
        if (!this.shellOpen) {
          this.gunsmithOpenedMidMatch = true;
        }
        this.openShellTab('lobby');
      }
      return;
    }

    if (e.code === 'Escape') {
      if (this.shellOpen && this.shellTab === 'gunsmith') {
        e.preventDefault();
        this.playUiSound('click');
        this.closeGunsmithAndResume();
      } else if (this.shellOpen && this.gunsmithOpenedMidMatch) {
        e.preventDefault();
        this.playUiSound('click');
        this.closeGunsmithAndResume();
      } else if (this.shellOpen && this.shellTab !== 'play') {
        e.preventDefault();
        this.playUiSound('click');
        this.openShellTab('play');
      } else if (this.pauseMenuOpen) {
        e.preventDefault();
        this.playUiSound('click');
        this.setPauseMenuOpen(false);
        this.callbacks.onRequestLock();
      } else if (!this.shellOpen && !this.victoryEl.classList.contains('open')) {
        e.preventDefault();
        this.playUiSound('click');
        this.setPauseMenuOpen(true);
      }
    }
  }

  private handleWindowKeyUp(e: KeyboardEvent): void {
    if (e.code === this.settings.keybinds.scoreboard && this.scoreboardOpen) {
      e.preventDefault();
      this.setScoreboardOpen(false);
    }
  }

  /* =========================================================================
   * PUBLIC API
   * ========================================================================= */

  public syncLoadout(loadout: WeaponLoadout): void {
    const normalized: WeaponLoadout = {
      camo: this.loadout.camo ?? 'matte_black',
      reticleColor: this.loadout.reticleColor ?? 'red',
      ...loadout,
    };
    this.loadout = normalized;
    if (isMeleeWeapon(normalized.weaponId)) {
      this.knifeLoadout = { ...normalized };
      this.gunsmithWeaponSlot = 'melee';
    } else if (isSecondaryWeapon(normalized.weaponId)) {
      this.secondaryLoadout = { ...normalized };
      this.gunsmithWeaponSlot = 'secondary';
    } else {
      this.primaryLoadout = { ...normalized };
      this.gunsmithWeaponSlot = 'primary';
    }
    this.dirtyTabs.gunsmith = true;
    this.dirtyTabs.play = true;
    if (this.shellOpen) {
      if (this.shellTab === 'gunsmith') this.renderGunsmithView();
      else if (this.shellTab === 'play') this.renderPlayLobby();
    }
  }

  public syncSettings(next: PlayerSettings): void {
    this.settings = { ...next, keybinds: { ...next.keybinds } };
    this.dirtyTabs.settings = true;
    this.dirtyTabs.gunsmith = true;
    this.dirtyTabs.play = true;
    this.syncDynamicHudKeycaps();
    if (this.shellOpen && this.shellTab === 'settings') {
      this.renderSettingsView();
    }
  }

  public syncOperatorSelection(sel: OperatorSelectionState): void {
    this.primaryLoadout = {
      camo: this.primaryLoadout.camo ?? 'matte_black',
      reticleColor: this.primaryLoadout.reticleColor ?? 'red',
      ...sel.primaryLoadout,
    };
    this.secondaryLoadout = {
      camo: this.secondaryLoadout.camo ?? 'matte_black',
      reticleColor: this.secondaryLoadout.reticleColor ?? 'red',
      ...sel.secondaryLoadout,
    };
    this.knifeLoadout = {
      camo: this.knifeLoadout.camo ?? 'matte_black',
      reticleColor: this.knifeLoadout.reticleColor ?? 'red',
      ...sel.knifeLoadout,
    };
    this.dirtyTabs.play = true;
    if (!this.isGunsmithOpen()) {
      this.gunsmithWeaponSlot = sel.activeSlot;
      this.loadout =
        sel.activeSlot === 'melee'
          ? { ...this.knifeLoadout }
          : sel.activeSlot === 'secondary'
            ? { ...this.secondaryLoadout }
            : { ...this.primaryLoadout };
      this.dirtyTabs.gunsmith = true;
    }
    if (this.shellOpen && this.shellTab === 'play') {
      this.renderPlayLobby();
    }
  }

  public syncP2pSnapshot(snap: P2pSessionSnapshot): void {
    this.p2pSnap = snap;
    this.dirtyTabs.lobby = true;
    if (this.shellOpen && this.shellTab === 'lobby') {
      this.renderCustomLobbyView();
    }
  }

  public syncLanSnapshot(snap: LanDiscoverySnapshot): void {
    const prevConfirmed = Boolean(this.lanSnap?.usernameConfirmed);
    this.lanSnap = snap;
    if (!this.lanUsernameDraft && snap.username) {
      this.lanUsernameDraft = snap.username;
    }
    this.dirtyTabs.lobby = true;
    if (this.shellOpen && this.shellTab === 'lobby') {
      const confirmedChanged = prevConfirmed !== snap.usernameConfirmed;
      if (!confirmedChanged && !this.p2pSnap?.connected && this.patchLanFriendsInPlace()) {
        this.dirtyTabs.lobby = false;
        return;
      }
      this.renderCustomLobbyView();
    }
  }

  public syncMapSelection(mapId: MapId, _sitePairIndex = 0): void {
    this.currentMapId = mapId;
    if (this.loadingLobbyMapId === mapId) {
      this.loadingLobbyMapId = null;
    }
    this.dirtyTabs.lobby = true;
    this.syncTopbarMapName(mapId);
    if (this.shellOpen) {
      if (this.shellTab === 'play') {
        if (!this.patchPlayLobbyMapInPlace(mapId)) {
          this.dirtyTabs.play = true;
          this.renderPlayLobby();
        }
      } else {
        this.dirtyTabs.play = true;
        if (this.shellTab === 'lobby') {
          this.renderCustomLobbyView();
        }
      }
    } else {
      this.dirtyTabs.play = true;
    }
  }

  public syncSelectedMode(mode: 'ffa' | 'tdm' | 'gun_game' | 'endless'): void {
    if (this.selectedMode === mode) return;
    this.selectedMode = mode;
    this.dirtyTabs.play = true;
    this.renderTopbarRightSlot();
    if (this.shellOpen && this.shellTab === 'play') {
      this.renderPlayLobby();
    }
  }

  public setLobbyMapLoading(mapId: MapId | null): void {
    if (this.loadingLobbyMapId === mapId) return;
    this.loadingLobbyMapId = mapId;
    if (this.shellOpen && this.shellTab === 'play') {
      if (!this.patchPlayLobbyMapInPlace(this.currentMapId)) {
        this.dirtyTabs.play = true;
        this.renderPlayLobby();
      }
    } else {
      this.dirtyTabs.play = true;
    }
  }

  public clearDamageArcs(): void {
    while (this.damageArcs.length > 0) {
      const arc = this.damageArcs.pop();
      arc?.el.remove();
    }
    this.hitmarkerTimer = 0;
    this.hitmarkerEl?.classList.remove('active', 'headshot', 'kill');
  }

  public setMainMenuOpen(open: boolean): void {
    this.clearDamageArcs();
    if (open) {
      this.gunsmithOpenedMidMatch = false;
      this.pauseMenuOpen = false;
      this.pauseEl.classList.remove('open');
      this.victoryEl.classList.remove('open');
      this.openShellTab('play');
    } else {
      const wasGunsmith = this.shellOpen && this.shellTab === 'gunsmith';
      this.shellOpen = false;
      this.gunsmithOpenedMidMatch = false;
      this.shellEl.classList.remove('open', 'gunsmith-mode');
      this.hudLayerEl.style.display = this.pauseMenuOpen ? 'none' : 'block';
      if (wasGunsmith) {
        this.callbacks.onGunsmithStateChanged?.(false, 'overview');
      }
      this.callbacks.onDrawerToggle(false);
      this.callbacks.onShellTabChanged?.(this.shellTab, false);
    }
  }

  public isMainMenuOpen(): boolean {
    return this.shellOpen && !this.gunsmithOpenedMidMatch;
  }

  public isGunsmithOpen(): boolean {
    return this.shellOpen && this.shellTab === 'gunsmith';
  }

  public isStaticOverlayOpen(): boolean {
    return (
      this.pauseMenuOpen ||
      this.victoryEl.classList.contains('open') ||
      (this.shellOpen && (this.shellTab === 'settings' || this.shellTab === 'lobby'))
    );
  }

  public setLaunchLoading(loading: boolean, mapId?: MapId): void {
    const resolvedId = mapId ?? this.currentMapId;
    const mapName = MAP_CATALOG[resolvedId]?.name ?? 'KILLBOX';
    this.loadingTitleEl.textContent = 'DEPLOYING';
    this.loadingSubEl.textContent = mapName;
    this.loadingEl.classList.toggle('open', loading);
  }

  public setMapTransitionOverlay(visible: boolean, mapId?: MapId): void {
    this.setLaunchLoading(visible, mapId);
  }

  public closeAllOverlays(): void {
    this.clearDamageArcs();
    const wasGunsmith = this.shellOpen && this.shellTab === 'gunsmith';
    this.shellOpen = false;
    this.gunsmithOpenedMidMatch = false;
    this.pauseMenuOpen = false;
    this.scoreboardOpen = false;
    this.clearHoverPreview(true);
    this.shellEl.classList.remove('open', 'gunsmith-mode');
    this.pauseEl.classList.remove('open');
    this.scoreboardEl.classList.remove('open');
    this.hudLayerEl.classList.remove('is-scoreboard-open');
    this.victoryEl.classList.remove('open');
    this.hudLayerEl.style.display = 'block';
    if (wasGunsmith) {
      this.callbacks.onGunsmithStateChanged?.(false, 'overview');
    }
    this.callbacks.onDrawerToggle(false);
    this.callbacks.onShellTabChanged?.(this.shellTab, false);
  }

  public syncMatchSnapshot(snap: MatchHudSnapshot): void {
    this.latestMatchSnap = snap;
    if (this.pauseEndEndlessEl) {
      const showEndEndless = Boolean(snap.mode === 'endless' && snap.phase === 'action_phase');
      this.pauseEndEndlessEl.style.display = showEndEndless ? 'flex' : 'none';
    }
  }

  public setPauseMenuOpen(open: boolean): void {
    this.pauseMenuOpen = open;
    const showEndEndless = Boolean(
      this.latestMatchSnap?.mode === 'endless' && this.latestMatchSnap.phase === 'action_phase',
    );
    if (this.pauseEndEndlessEl) {
      this.pauseEndEndlessEl.style.display = showEndEndless ? 'flex' : 'none';
    }
    this.pauseEl.classList.toggle('open', open);
    this.hudLayerEl.style.display = open || this.shellOpen ? 'none' : 'block';
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setSettingsOpen(open: boolean, tab?: SettingsTabId): void {
    if (tab && tab !== this.settingsTab) {
      this.settingsTab = tab;
      this.dirtyTabs.settings = true;
    }
    if (open) {
      this.openShellTab('settings');
    } else if (this.shellOpen && this.shellTab === 'settings') {
      this.closeGunsmithAndResume();
    }
  }

  public setScoreboardOpen(open: boolean): void {
    this.scoreboardOpen = open;
    this.scoreboardEl.classList.toggle('open', open);
    this.hudLayerEl.classList.toggle('is-scoreboard-open', open);
    if (open && this.latestMatchSnap) {
      this.renderScoreboard(this.latestMatchSnap);
    }
  }

  public setCreditsOpen(_open: boolean): void {
    /* Kept for debug API compatibility */
  }

  public setDrawerOpen(open: boolean): void {
    if (open) this.openGunsmith(true);
    else if (this.isGunsmithOpen()) this.closeGunsmithAndResume();
  }

  public setOperatorSelectOpen(_open: boolean): void {
    /* Skips operator select wall */
  }

  public setP2pLobbyOpen(open: boolean): void {
    if (open) this.openShellTab('lobby');
    else if (this.shellOpen && this.shellTab === 'lobby') this.setMainMenuOpen(false);
  }

  public isDrawerOpen(): boolean {
    return this.isGunsmithOpen();
  }

  public isAnyModalOpen(): boolean {
    return (
      this.shellOpen ||
      this.pauseMenuOpen ||
      this.victoryEl.classList.contains('open') ||
      this.loadingEl.classList.contains('open')
    );
  }

  public isVictoryOverlayOpen(): boolean {
    return this.victoryEl.classList.contains('open');
  }

  public setFinalKillcamActive(active: boolean): void {
    this.finalKillcamActive = active;
    if (active) {
      this.pauseMenuOpen = false;
      this.scoreboardOpen = false;
      this.pauseEl.classList.remove('open');
      this.scoreboardEl.classList.remove('open');
      this.hudLayerEl.classList.remove('is-scoreboard-open');
      this.victoryEl.classList.remove('open');
      this.hudLayerEl.style.display = 'none';
    }
  }

  public isScoreboardOpen(): boolean {
    return this.scoreboardOpen;
  }

  public getAvatarSlotElement(): HTMLElement {
    return this.avatarSlotEl;
  }

  public setStanceTagVisible(visible: boolean): void {
    this.stanceTagEl.style.visibility = visible ? 'visible' : 'hidden';
  }

  public isSoloPauseModalOpen(): boolean {
    return this.pauseMenuOpen || (this.shellOpen && this.gunsmithOpenedMidMatch);
  }

  public showCheckFireNotice(_allyCallsign: string): void {
    /* Subtle no-op */
  }

  public setSuppressEngageHint(suppress: boolean): void {
    this.suppressEngageHint = suppress;
  }

  // =========================================================================
  // COMBAT FEEDBACK (HITMARKERS, SCORE POPUPS, DIRECTIONAL DAMAGE ARCS)
  // =========================================================================

  public flashHit(report: HitReport): void {
    this.hitmarkerTimer = report.killed ? 0.24 : 0.14;
    this.hitmarkerEl.classList.remove('headshot', 'kill');
    this.hitmarkerEl.classList.add('active');
    if (report.killed) {
      this.hitmarkerEl.classList.add('kill');
    } else if (report.zone === 'head') {
      this.hitmarkerEl.classList.add('headshot');
    }

    if (report.killed) {
      const isHead = report.zone === 'head';
      const pts = isHead ? '+125' : '+100';
      const label = isHead ? 'HEADSHOT' : report.wallbang ? 'WALLBANG' : 'ELIMINATION';
      this.pushScorePopup(pts, label, isHead ? 'headshot' : 'normal');

      if (this.latestMatchSnap) {
        const mk = this.latestMatchSnap.localMultiKill;
        if (mk === 2) this.pushScorePopup('+50', 'DOUBLE KILL', 'streak');
        else if (mk === 3) this.pushScorePopup('+100', 'TRIPLE KILL', 'streak');
        else if (mk >= 4) this.pushScorePopup('+150', `${mk}x MULTI-KILL`, 'streak');

        const st = this.latestMatchSnap.localStreak;
        if (st >= 3 && st % 3 === 0) {
          this.pushScorePopup(`+${st * 25}`, `KILLSTREAK x${st}`, 'streak');
        }
      }
    }
  }

  public pushScorePopup(pointsText: string, label: string, variant: 'normal' | 'headshot' | 'streak' = 'normal'): void {
    const item = document.createElement('div');
    item.className = `score-popup-item ${variant}`;
    item.innerHTML = `<span class="score-popup-pts">${escapeHtml(pointsText)}</span><span class="score-popup-lbl">${escapeHtml(label)}</span>`;
    this.scorePopupsEl.appendChild(item);
    while (this.scorePopupsEl.children.length > 4) {
      this.scorePopupsEl.firstElementChild?.remove();
    }
    window.setTimeout(() => item.remove(), 1550);
  }

  public flashIncomingDamage(relativeAngleRad: number): void {
    const wrap = document.createElement('div');
    wrap.className = 'dmg-arc-wrap';
    const deg = (relativeAngleRad * 180) / Math.PI;
    wrap.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    wrap.innerHTML = `
      <svg viewBox="0 0 280 280" fill="none">
        <path d="M 96 22 A 126 126 0 0 1 184 22" stroke="#f43f5e" stroke-width="6" stroke-linecap="round" opacity="0.92"/>
      </svg>
    `;
    this.damageArcsEl.appendChild(wrap);
    this.damageArcs.push({
      el: wrap,
      angleRad: relativeAngleRad,
      lifeSec: 0.72,
      maxLifeSec: 0.72,
    });
    while (this.damageArcs.length > 6) {
      const oldest = this.damageArcs.shift();
      oldest?.el.remove();
    }
  }

  public showGunGameTierBanner(text: string, variant: 'up' | 'final' | 'down' = 'up'): void {
    this.phaseToastEl.classList.remove('gg-up', 'gg-final', 'gg-down');
    this.phaseToastEl.textContent = text;
    this.phaseToastEl.classList.add('visible', `gg-${variant}`);
    this.phaseToastTimer = variant === 'final' ? 3.4 : 2.35;
  }

  /* =========================================================================
   * PER-FRAME HUD UPDATE (ZERO-THRASH DIFFING)
   * ========================================================================= */

  public update(
    dt: number,
    fps: FpsControllerState,
    weapon: WeaponHudSnapshot,
    telemetry?: TelemetrySnapshot,
    explosives?: ExplosivesHudState,
    m4?: M4HudFrameData,
  ): void {
    const match = m4?.match ?? null;
    this.latestMatchSnap = match;

    // Hide live HUD completely when main shell, Gunsmith, or Final Kill Bullet-Cam cutscene is active
    const showLiveHud = !this.shellOpen && !this.finalKillcamActive && match?.phase !== 'match_victory';
    this.hudLayerEl.style.display = showLiveHud ? 'block' : 'none';

    if (match?.phase === 'match_victory' && !this.shellOpen && !this.finalKillcamActive) {
      this.renderVictoryOverlay(match, m4?.matchStats);
    } else if (this.victoryEl.classList.contains('open')) {
      this.victoryEl.classList.remove('open');
      this.lastVictoryHash = '';
    }

    if (!showLiveHud) return;

    /* 1. Hitmarker & directional damage arc decay */
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) {
        this.hitmarkerEl.classList.remove('active', 'headshot', 'kill');
      }
    }
    for (let i = this.damageArcs.length - 1; i >= 0; i--) {
      const arc = this.damageArcs[i];
      arc.lifeSec -= dt;
      if (arc.lifeSec <= 0) {
        arc.el.remove();
        this.damageArcs.splice(i, 1);
      } else {
        arc.el.style.opacity = (arc.lifeSec / arc.maxLifeSec).toFixed(2);
      }
    }

    /* 2. Compass scrolling tape */
    let deg = ((-fps.yawRad * 180) / Math.PI) % 360;
    if (deg < 0) deg += 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const card = dirs[Math.round(deg / 45) % 8];
    this.compassHeadingEl.textContent = `${card} ${Math.round(deg).toString().padStart(3, '0')}°`;
    const offsetDeg = deg + 360;
    const px = 170 - (offsetDeg / 15) * COMPASS_TICK_PX - COMPASS_TICK_PX * 0.5;
    this.compassTapeEl.style.transform = `translate3d(${px.toFixed(1)}px, 0, 0)`;

    /* 3. Sector callout, match clock & Gun Game ladder strip */
    if (m4) {
      this.sectorFloorEl.textContent = m4.calloutFloor;
      this.sectorNameEl.textContent = m4.calloutName;
    }
    if (match) {
      this.matchClockEl.textContent =
        match.mode === 'sandbox'
          ? 'LIVE'
          : match.mode === 'endless'
            ? formatClock(match.endlessElapsedSec)
            : formatClock(match.phaseTimeRemainingSec);
      this.updateGunGameStrip(match);
      const banner = match.phaseBanner ?? '';
      if (banner && banner !== this.lastPhaseBannerText) {
        this.lastPhaseBannerText = banner;
        this.phaseToastEl.classList.remove('gg-up', 'gg-final', 'gg-down');
        this.phaseToastEl.textContent = banner;
        this.phaseToastEl.classList.add('visible');
        this.phaseToastTimer = 3.2;
      }
    } else if (this.lastGunGameStripHash !== 'hidden') {
      this.lastGunGameStripHash = 'hidden';
      this.ggStripEl.style.display = 'none';
    }
    if (this.phaseToastTimer > 0) {
      this.phaseToastTimer -= dt;
      if (this.phaseToastTimer <= 0) {
        this.phaseToastEl.classList.remove('visible', 'gg-up', 'gg-final', 'gg-down');
      }
    }

    /* 4. Health, Low-HP Vignette, Magnified Scope Vignette, Stance & Streak */
    const localSlot = match?.roster.find((r) => r.isLocalPlayer);
    const hp = Math.max(0, Math.round(localSlot?.hp ?? 100));
    const maxHp = Math.max(1, Math.round(localSlot?.maxHp ?? 100));
    const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    const isDeadNow = Boolean(localSlot && !localSlot.alive) || hp <= 0;
    const critical = hp > 0 && hp <= Math.round(maxHp * 0.35);

    const wasDead = this.hudLayerEl.classList.contains('is-dead-hud');
    if (isDeadNow !== wasDead) {
      this.clearDamageArcs();
    }
    this.hudLayerEl.classList.toggle('is-dead-hud', isDeadNow);
    this.hudLayerEl.classList.toggle('is-scoreboard-open', this.scoreboardOpen);

    this.hpNumEl.textContent = String(hp);
    this.hpNumEl.classList.toggle('critical', critical);
    if (this.hpMaxEl) {
      this.hpMaxEl.textContent = maxHp > 100 ? `/ ${maxHp}` : '';
    }
    this.hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    this.hpFillEl.classList.toggle('critical', critical);
    const lowThreshold = Math.round(maxHp * 0.55);
    const vignetteOp = isDeadNow ? 0.42 : hp < lowThreshold ? ((lowThreshold - hp) / lowThreshold) * 0.85 : 0;
    this.lowHpVignetteEl.style.opacity = vignetteOp.toFixed(2);

    const isMagnified = weapon.opticMagnification >= 1.5 && !weapon.isMeleeWeapon;
    const isHighZoomSniper = weapon.opticMagnification >= 3.5 && !weapon.isMeleeWeapon;
    const scopeVig = isMagnified && !isDeadNow
      ? Math.max(0, (weapon.adsAlpha - 0.42) / 0.58) * (isHighZoomSniper ? 0.96 : 0.88)
      : 0;
    this.scopeVignetteEl.classList.toggle('sniper-blackout', isHighZoomSniper);
    this.scopeVignetteEl.style.opacity = scopeVig.toFixed(2);

    const varRange = weapon.opticVariableRange;
    const showScopeZoom = Boolean(varRange && !weapon.isMeleeWeapon && weapon.adsAlpha > 0.52 && !isDeadNow);
    this.scopeZoomEl.classList.toggle('visible', showScopeZoom);
    if (showScopeZoom && varRange) {
      this.scopeZoomValEl.textContent = `${weapon.opticMagnification.toFixed(1)}X`;
      this.scopeZoomHintEl.textContent = `SCROLL · ${varRange[0].toFixed(1)}–${varRange[1].toFixed(1)}X`;
    }

    const streak = match?.localStreak ?? 0;
    this.streakChipEl.textContent = streak >= 2 ? `${streak} STREAK` : '';

    const leanPart = fps.leanDir < 0 ? ' · LEAN L' : fps.leanDir > 0 ? ' · LEAN R' : '';
    const stanceLabel = fps.isSliding
      ? 'SLIDE'
      : fps.isSprinting
        ? `SPRINT${leanPart}`
        : `${fps.stance.toUpperCase()}${leanPart}`;
    const stanceHash = `${fps.stance}:${fps.leanDir}:${fps.isSliding}:${fps.isSprinting}:${stanceLabel}`;
    if (stanceHash !== this.lastStanceHash) {
      this.lastStanceHash = stanceHash;
      this.stanceTagEl.textContent = stanceLabel;
      this.stanceTagEl.classList.toggle('sprinting', fps.isSprinting || fps.isSliding);
    }

    /* 5. Match Score Progress Bars (FFA / TDM / GUN GAME / ENDLESS) */
    if (match) {
      this.updateMatchScoreBars(match);
    }

    /* 6. Ammo, Weapon Meta & Keycap Strip */
    const mag = weapon.ammoInMag;
    const magMax = Math.max(1, weapon.magCapacity);
    if (weapon.isMeleeWeapon) {
      this.ammoMagEl.textContent = 'MELEE';
      this.ammoMagEl.classList.remove('empty', 'low');
      this.ammoSlashEl.style.display = 'none';
      this.ammoResEl.style.display = 'none';
      this.weaponMetaNameEl.textContent = weapon.weaponName;
      this.weaponMetaTagEl.textContent = 'LMB SLASH · RMB HEAVY';
    } else {
      this.ammoMagEl.textContent = weapon.isReloading ? 'RLD' : String(mag);
      this.ammoMagEl.classList.toggle('empty', mag === 0 && !weapon.isReloading);
      this.ammoMagEl.classList.toggle('low', mag > 0 && mag / magMax <= 0.28 && !weapon.isReloading);
      this.ammoSlashEl.style.display = '';
      this.ammoResEl.style.display = '';
      this.ammoResEl.textContent = weapon.infiniteAmmo ? '∞' : String(weapon.reserveAmmo);
      this.weaponMetaNameEl.textContent = weapon.weaponName;
      const zoomTag = varRange ? ` ${weapon.opticMagnification.toFixed(1)}X` : '';
      const barrelTag =
        weapon.barrelName && weapon.barrelName !== 'Standard Barrel'
          ? ` · ${weapon.barrelName.toUpperCase()}`
          : '';
      this.weaponMetaTagEl.textContent = `${weapon.opticName.toUpperCase()}${zoomTag}${barrelTag}`;
    }

    const isGunGame = match?.mode === 'gun_game';
    const activeSlot = m4?.operatorSelection.activeSlot ?? (weapon.isMeleeWeapon ? 'melee' : 'primary');
    this.slot1El.classList.toggle('active', isGunGame ? !weapon.isMeleeWeapon : activeSlot === 'primary');
    this.slot2El.classList.toggle('active', !isGunGame && activeSlot === 'secondary');
    this.slot2El.classList.toggle('locked', isGunGame);
    this.slot3El.classList.toggle('active', isGunGame ? weapon.isMeleeWeapon : activeSlot === 'melee');
    const fragsLeft = explosives?.fragCount ?? m4?.gadgets.secondaryCharges ?? 2;
    const fragKey = escapeHtml(formatKeyCodeLabel(this.settings.keybinds.frag));
    this.slotFragEl.innerHTML = `<span class="hud-keycap">${fragKey}</span>FRAG ×${fragsLeft}`;

    /* 7. Dynamic 4-Prong Crosshair */
    const hideXh = weapon.adsAlpha > 0.45 || isDeadNow;
    this.crosshairEl.style.opacity = hideXh ? '0' : (1 - weapon.adsAlpha * 2).toFixed(2);
    const spreadDeg = (weapon.spreadRad * 180) / Math.PI;
    const spreadGap = weapon.isMeleeWeapon
      ? 6
      : Math.round(
          7 + Math.min(28, spreadDeg * 3.8 + (fps.isSprinting ? 6 : 0) + (fps.isSliding ? 4 : 0)),
        );
    this.crosshairEl.style.setProperty('--xh-gap', `${spreadGap}px`);

    /* 8. Center Prompt */
    let promptText = '';
    if (isDeadNow) {
      promptText = '';
    } else if (!weapon.isMeleeWeapon && weapon.isReloading) {
      promptText = `RELOADING ${Math.round(weapon.reloadProgress * 100)}%`;
    } else if (!weapon.isMeleeWeapon && mag === 0 && (weapon.infiniteAmmo || weapon.reserveAmmo > 0)) {
      promptText = `[${formatKeyCodeLabel(this.settings.keybinds.reload)}] RELOAD`;
    } else if (!fps.pointerLocked && !this.suppressEngageHint && !this.isAnyModalOpen()) {
      const gsKey = formatKeyCodeLabel(this.settings.keybinds.gunsmith);
      promptText = `CLICK TO AIM · [${gsKey}] GUNSMITH · [ESC] PAUSE`;
    }
    this.centerPromptEl.textContent = promptText;
    this.centerPromptEl.classList.toggle('visible', promptText.length > 0);

    /* 9. Death / Instant Respawn Lower-Third Card */
    const isDeadInMatch = Boolean(
      match &&
        (match.mode === 'ffa' || match.mode === 'tdm' || match.mode === 'gun_game') &&
        localSlot &&
        !localSlot.alive,
    );
    this.deathCardEl.classList.toggle('visible', isDeadInMatch);
    if (isDeadInMatch && match) {
      this.deathKillerEl.textContent = match.lastLocalKillerCallsign ?? 'HOSTILE';
      const wep = match.lastLocalKillerWeapon ?? 'RIFLE';
      const dist = match.lastLocalKillerDistM > 0 ? ` · ${match.lastLocalKillerDistM.toFixed(1)}M` : '';
      this.deathMetaEl.textContent = `${wep}${dist} · RESPAWNING IN ${match.localRespawnTimerSec.toFixed(1)}S`;
      const pct = Math.max(0, Math.min(100, (1 - match.localRespawnTimerSec / 2.2) * 100));
      this.deathBarFillEl.style.width = `${pct.toFixed(1)}%`;
    }

    /* 10. Killfeed */
    if (match) {
      this.updateKillfeed(match);
    }

    /* 11. Friendly IFF Markers (TDM only) */
    this.updateFriendlyIff(match?.mode === 'tdm' ? m4?.friendlyMarkers ?? [] : []);

    /* 12. Tactical Radar (throttled ~20 Hz) */
    this.radarAccumSec += dt;
    if (this.radarAccumSec >= 0.05 && m4?.minimap) {
      this.radarAccumSec = 0;
      this.drawTacticalRadar(m4.minimap);
    }

    /* 13. Optional Telemetry Strip */
    this.perfStripEl.classList.toggle('visible', this.settings.showPerformanceOverlay);
    if (telemetry && this.settings.showPerformanceOverlay) {
      this.perfStripEl.textContent = `${Math.round(telemetry.fps)} FPS · ${telemetry.drawCalls} DC`;
    }

    /* 14. Live Scoreboard update while held */
    if (this.scoreboardOpen && match) {
      this.renderScoreboard(match);
    }
  }

  private updateGunGameStrip(match: MatchHudSnapshot): void {
    if (match.mode !== 'gun_game') {
      if (this.lastGunGameStripHash !== 'hidden') {
        this.lastGunGameStripHash = 'hidden';
        this.ggStripEl.style.display = 'none';
        this.ggStripEl.classList.remove('final-tier');
      }
      return;
    }

    const total = Math.max(1, match.gunGameTotalTiers || 16);
    const tierIdx = Math.max(0, Math.min(total - 1, match.localGunGameTier ?? 0));
    const isFinal = tierIdx >= total - 1;
    const nextId = match.localGunGameNextWeaponId;
    const hash = `${tierIdx}:${total}:${nextId ?? 'FINAL'}`;
    if (hash === this.lastGunGameStripHash) return;
    this.lastGunGameStripHash = hash;

    this.ggStripEl.style.display = 'flex';
    this.ggStripEl.classList.toggle('final-tier', isFinal);
    if (isFinal) {
      this.ggTierPillEl.textContent = 'FINAL TIER';
      this.ggNextEl.textContent = 'MELEE KILL TO WIN';
    } else {
      this.ggTierPillEl.textContent = `TIER ${String(tierIdx + 1).padStart(2, '0')} / ${total}`;
      const nextLabel = nextId ? shortWeaponLabel(nextId) : 'KNIFE';
      this.ggNextEl.textContent = `NEXT: ${nextLabel}`;
    }

    for (let i = 0; i < this.ggPipEls.length; i++) {
      const pip = this.ggPipEls[i];
      pip.classList.toggle('done', i < tierIdx);
      pip.classList.toggle('current', i === tierIdx);
      pip.classList.toggle('final', i === tierIdx && isFinal);
    }
  }

  private updateMatchScoreBars(match: MatchHudSnapshot): void {
    let html = '';
    let hash = '';

    if (match.mode === 'gun_game') {
      const total = Math.max(1, match.gunGameTotalTiers || 16);
      const sorted = [...match.roster].sort(
        (a, b) => b.gunGameTier - a.gunGameTier || b.kills - a.kills || a.deaths - b.deaths,
      );
      const localRank = Math.max(1, sorted.findIndex((r) => r.isLocalPlayer) + 1);
      const localSlot = sorted.find((r) => r.isLocalPlayer);
      const localTierDisp = Math.min(total, Math.max(1, (localSlot?.gunGameTier ?? 0) + 1));
      const leader = sorted.find((r) => !r.isLocalPlayer) ?? sorted[0];
      const leaderTierDisp = Math.min(total, Math.max(1, (leader?.gunGameTier ?? 0) + 1));
      const leaderName = leader?.callsign ?? 'LEADER';
      hash = `gg:${localRank}:${localTierDisp}:${leaderName}:${leaderTierDisp}:${total}`;
      if (hash === this.lastScoreHash) return;
      this.lastScoreHash = hash;
      html = `
        <div class="hud-score-row">
          <span class="hud-score-tag gold">#${localRank} YOU</span>
          <div class="hud-score-track"><div class="hud-score-fill gold" style="width:${Math.min(100, (localTierDisp / total) * 100).toFixed(1)}%"></div></div>
          <span class="hud-score-val">T${String(localTierDisp).padStart(2, '0')}/${total}</span>
        </div>
        <div class="hud-score-row">
          <span class="hud-score-tag enemy">${escapeHtml(leaderName)}</span>
          <div class="hud-score-track"><div class="hud-score-fill enemy" style="width:${Math.min(100, (leaderTierDisp / total) * 100).toFixed(1)}%"></div></div>
          <span class="hud-score-val">T${String(leaderTierDisp).padStart(2, '0')}/${total}</span>
        </div>
      `;
    } else if (match.mode === 'endless') {
      const local = match.roster.find((r) => r.isLocalPlayer);
      const survived = match.endlessSurvivedCount ?? local?.kills ?? match.attackerScore;
      const activeHostiles = match.endlessActiveHostiles ?? match.hostilesRemaining;
      const totalSpawned = Math.max(activeHostiles, match.endlessTotalSpawned ?? activeHostiles);
      const elapsedSecInt = Math.floor(match.endlessElapsedSec);
      const ratioPct = Math.min(100, (survived / Math.max(1, totalSpawned)) * 100);
      hash = `endless:${survived}:${activeHostiles}:${totalSpawned}:${elapsedSecInt}`;
      if (hash === this.lastScoreHash) return;
      this.lastScoreHash = hash;
      html = `
        <div class="hud-score-row">
          <span class="hud-score-tag gold">SURVIVED ${survived}</span>
          <div class="hud-score-track"><div class="hud-score-fill gold" style="width:${ratioPct.toFixed(1)}%"></div></div>
          <span class="hud-score-val">${activeHostiles} ACTIVE</span>
        </div>
        <div class="hud-endless-badge-row">
          <span class="hud-endless-buffs">NO LIMIT · 2× REGEN · 2× RELOAD</span>
          <span class="hud-endless-clock">${formatClock(match.endlessElapsedSec)}</span>
        </div>
      `;
    } else if (match.mode === 'ffa') {
      const sorted = [...match.roster].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
      const localRank = Math.max(1, sorted.findIndex((r) => r.isLocalPlayer) + 1);
      const localKills = sorted.find((r) => r.isLocalPlayer)?.kills ?? 0;
      const leader = sorted.find((r) => !r.isLocalPlayer) ?? sorted[0];
      const leaderKills = leader?.kills ?? 0;
      const leaderName = leader?.callsign ?? 'LEADER';
      const cap = Math.max(1, match.ffaTargetKills);
      hash = `ffa:${localRank}:${localKills}:${leaderName}:${leaderKills}:${cap}`;
      if (hash === this.lastScoreHash) return;
      this.lastScoreHash = hash;
      html = `
        <div class="hud-score-row">
          <span class="hud-score-tag gold">#${localRank} YOU</span>
          <div class="hud-score-track"><div class="hud-score-fill gold" style="width:${Math.min(100, (localKills / cap) * 100).toFixed(1)}%"></div></div>
          <span class="hud-score-val">${localKills}/${cap}</span>
        </div>
        <div class="hud-score-row">
          <span class="hud-score-tag enemy">${escapeHtml(leaderName)}</span>
          <div class="hud-score-track"><div class="hud-score-fill enemy" style="width:${Math.min(100, (leaderKills / cap) * 100).toFixed(1)}%"></div></div>
          <span class="hud-score-val">${leaderKills}/${cap}</span>
        </div>
      `;
    } else if (match.mode === 'tdm') {
      const myScore = match.localPlayerTeam === 'attacker' ? match.attackerScore : match.defenderScore;
      const foeScore = match.localPlayerTeam === 'attacker' ? match.defenderScore : match.attackerScore;
      const cap = Math.max(1, match.tdmTargetKills);
      hash = `tdm:${myScore}:${foeScore}:${cap}`;
      if (hash === this.lastScoreHash) return;
      this.lastScoreHash = hash;
      html = `
        <div class="hud-score-row">
          <span class="hud-score-tag ally">SQUAD</span>
          <div class="hud-score-track"><div class="hud-score-fill ally" style="width:${Math.min(100, (myScore / cap) * 100).toFixed(1)}%"></div></div>
          <span class="hud-score-val">${myScore}/${cap}</span>
        </div>
        <div class="hud-score-row">
          <span class="hud-score-tag enemy">HOSTILE</span>
          <div class="hud-score-track"><div class="hud-score-fill enemy" style="width:${Math.min(100, (foeScore / cap) * 100).toFixed(1)}%"></div></div>
          <span class="hud-score-val">${foeScore}/${cap}</span>
        </div>
      `;
    } else {
      hash = 'none';
      if (hash === this.lastScoreHash) return;
      this.lastScoreHash = hash;
      html = '';
    }

    this.scoreBarsEl.innerHTML = html;
  }

  private updateKillfeed(match: MatchHudSnapshot): void {
    const hash = match.killfeed.map((k) => k.id).join('|');
    if (hash === this.lastKillfeedHash) return;
    this.lastKillfeedHash = hash;

    const localSlot = match.roster.find((r) => r.isLocalPlayer);
    const localName = localSlot?.callsign ?? 'YOU';

    const classFor = (name: string, team: TeamSide): string => {
      if (name === 'YOU' || name === localName) return 'self';
      if (match.mode === 'ffa' || match.mode === 'gun_game') return 'enemy';
      return team === match.localPlayerTeam ? 'ally' : 'enemy';
    };

    this.killfeedEl.innerHTML = match.killfeed
      .map((k) => {
        const kCls = classFor(k.killer, k.killerTeam);
        const vCls = classFor(k.victim, k.victimTeam);
        return `
          <div class="kf-line">
            <span class="kf-killer ${kCls}">${escapeHtml(k.killer)}</span>
            <span class="kf-weapon">
              [${escapeHtml(k.weaponName)}]
              ${k.headshot ? '<span class="kf-hs" title="Headshot">⊕</span>' : ''}
              ${k.wallbang ? '<span class="kf-wb" title="Wallbang">▤</span>' : ''}
            </span>
            <span class="kf-victim ${vCls}">${escapeHtml(k.victim)}</span>
          </div>`;
      })
      .join('');
  }

  private updateFriendlyIff(markers: FriendlyIffMarker[]): void {
    const hash = markers.map((m) => `${m.id}:${m.screenX}:${m.screenY}:${m.compact ? 1 : 0}`).join('|');
    if (hash === this.lastIffHash) return;
    this.lastIffHash = hash;
    if (markers.length === 0) {
      this.iffLayerEl.innerHTML = '';
      return;
    }
    this.iffLayerEl.innerHTML = markers
      .map(
        (m) => `
        <div class="iff-pip ${m.compact ? 'compact' : ''}" style="left:${(m.screenX * 100).toFixed(2)}%;top:${(m.screenY * 100).toFixed(2)}%;opacity:${m.compact ? '0.68' : '0.96'};">
          ${m.compact ? '' : `<span class="iff-name">${escapeHtml(m.callsign)}</span>`}
          <span class="iff-diamond"></span>
        </div>`,
      )
      .join('');
  }

  private drawTacticalRadar(mm: MinimapHudData): void {
    const ctx = this.radarCtx;
    const size = 172;
    const half = size * 0.5;
    const mapId = mm.mapId ?? this.currentMapId;
    const bp = RADAR_BLUEPRINTS[mapId];
    const scale = bp?.scale ?? 3.4;

    ctx.clearRect(0, 0, size, size);

    // Subtle radar crosshair grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, size);
    ctx.moveTo(0, half);
    ctx.lineTo(size, half);
    ctx.stroke();

    // Rotate map into player-forward-UP space (right-handed: yaw=0 faces -Z North)
    const cosY = Math.cos(mm.playerYawRad);
    const sinY = Math.sin(mm.playerYawRad);
    const rxOf = (wx: number, wz: number): number =>
      half + ((wx - mm.playerX) * cosY - (wz - mm.playerZ) * sinY) * scale;
    const ryOf = (wx: number, wz: number): number =>
      half - (-(wx - mm.playerX) * sinY - (wz - mm.playerZ) * cosY) * scale;

    const traceRect = (x0: number, z0: number, x1: number, z1: number): void => {
      ctx.beginPath();
      ctx.moveTo(rxOf(x0, z0), ryOf(x0, z0));
      ctx.lineTo(rxOf(x1, z0), ryOf(x1, z0));
      ctx.lineTo(rxOf(x1, z1), ryOf(x1, z1));
      ctx.lineTo(rxOf(x0, z1), ryOf(x0, z1));
      ctx.closePath();
    };

    const tracePolygon = (pts: RadarPoly): void => {
      if (pts.length < 3) return;
      ctx.beginPath();
      ctx.moveTo(rxOf(pts[0][0], pts[0][1]), ryOf(pts[0][0], pts[0][1]));
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(rxOf(pts[i][0], pts[i][1]), ryOf(pts[i][0], pts[i][1]));
      }
      ctx.closePath();
    };

    if (bp) {
      /* 1. Arena playable perimeter slab (exact redesigned map bounds) */
      const px0 = bp.perimeter[0];
      const pz0 = bp.perimeter[1];
      const px1 = bp.perimeter[2];
      const pz1 = bp.perimeter[3];
      traceRect(px0, pz0, px1, pz1);
      ctx.fillStyle = bp.bgFill;
      ctx.fill();
      ctx.strokeStyle = bp.borderStroke;
      ctx.lineWidth = 2;
      ctx.stroke();

      // 1b. Subtle acoustic room corridor contours matching the live map floorplan
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 0.7;
      for (let i = 0; i < mm.rooms.length; i++) {
        const r = mm.rooms[i];
        if (r.floor !== mm.playerFloor && mm.playerFloor !== '2F') continue;
        traceRect(r.minX, r.minZ, r.maxX, r.maxZ);
        ctx.stroke();
      }

      // 2. Per-map architectural floor zones (quadrants, crane bay, server wings, bazaar courtyards)
      for (let i = 0; i < bp.zones.length; i++) {
        const z = bp.zones[i];
        const zx0 = Math.max(px0 + 0.4, z.rect[0]);
        const zz0 = Math.max(pz0 + 0.4, z.rect[1]);
        const zx1 = Math.min(px1 - 0.4, z.rect[2]);
        const zz1 = Math.min(pz1 - 0.4, z.rect[3]);
        if (zx1 <= zx0 || zz1 <= zz0) continue;
        traceRect(zx0, zz0, zx1, zz1);
        ctx.fillStyle = z.fill;
        ctx.fill();
      }

      // 2b. Signature polygonal landmarks (e.g., Helios Vault octagonal central rotunda)
      if (bp.polygons) {
        for (let i = 0; i < bp.polygons.length; i++) {
          const poly = bp.polygons[i];
          tracePolygon(poly.pts);
          ctx.fillStyle = poly.fill;
          ctx.fill();
          ctx.strokeStyle = poly.stroke;
          ctx.lineWidth = poly.lineWidth ?? 1.2;
          ctx.stroke();
        }
      }

      // 2c. Signature circular landmarks (e.g., Helios core & Mirage central turquoise fountain)
      if (bp.circles) {
        for (let i = 0; i < bp.circles.length; i++) {
          const circ = bp.circles[i];
          ctx.beginPath();
          ctx.arc(rxOf(circ.cx, circ.cz), ryOf(circ.cx, circ.cz), circ.r * scale, 0, Math.PI * 2);
          ctx.fillStyle = circ.fill;
          ctx.fill();
          ctx.strokeStyle = circ.stroke;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      }

      // 3. Structural walls, archways, stanchions & sightline baffles
      ctx.fillStyle = bp.wallFill;
      ctx.strokeStyle = bp.wallStroke;
      ctx.lineWidth = 0.8;
      for (let i = 0; i < bp.walls.length; i++) {
        const w = bp.walls[i];
        traceRect(w[0], w[1], w[2], w[3]);
        ctx.fill();
        ctx.stroke();
      }

      // 4. Solid tactical cover silhouettes (containers, server racks, market stalls, sandbags)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.lineWidth = 1;
      for (let i = 0; i < bp.cover.length; i++) {
        const c = bp.cover[i];
        traceRect(c.rect[0], c.rect[1], c.rect[2], c.rect[3]);
        ctx.fillStyle = c.fill;
        ctx.fill();
        ctx.stroke();
      }

      // 5. 2F Elevated Catwalks / Gantry Bridge / Mezzanine / Rooftop Terraces
      const onUpper = mm.playerFloor === '2F';
      ctx.fillStyle = onUpper ? 'rgba(245, 184, 61, 0.30)' : 'rgba(200, 216, 234, 0.14)';
      ctx.strokeStyle = onUpper ? 'rgba(245, 184, 61, 0.74)' : 'rgba(200, 216, 234, 0.34)';
      ctx.lineWidth = onUpper ? 1.2 : 0.8;
      for (let i = 0; i < bp.upperLevel.length; i++) {
        const cw = bp.upperLevel[i];
        traceRect(cw[0], cw[1], cw[2], cw[3]);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // Dynamic acoustic-room fallback for legacy / custom maps
      for (let i = 0; i < mm.rooms.length; i++) {
        const r = mm.rooms[i];
        const sameFloor = r.floor === mm.playerFloor;
        traceRect(r.minX, r.minZ, r.maxX, r.maxZ);
        ctx.fillStyle = sameFloor ? 'rgba(38, 56, 78, 0.48)' : 'rgba(18, 26, 38, 0.24)';
        ctx.fill();
        ctx.strokeStyle = sameFloor ? 'rgba(218, 232, 248, 0.44)' : 'rgba(148, 163, 184, 0.18)';
        ctx.lineWidth = sameFloor ? 1.2 : 0.7;
        ctx.stroke();
      }
    }

    // 6. Draw TDM allies (blue dots)
    if (mm.mode === 'tdm') {
      for (let i = 0; i < mm.allies.length; i++) {
        const a = mm.allies[i];
        const cx = Math.max(6, Math.min(size - 6, rxOf(a.x, a.z)));
        const cy = Math.max(6, Math.min(size - 6, ryOf(a.x, a.z)));
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 7. Draw COD Gunfire Red Radar Blips (pulsing & fading over 2.6s!)
    const blips = mm.gunshotBlips ?? [];
    for (let i = 0; i < blips.length; i++) {
      const b = blips[i];
      if (!b.hostile) continue;
      const alpha = Math.max(0, 1 - b.ageSec / Math.max(0.1, b.maxAgeSec));
      const cx = Math.max(7, Math.min(size - 7, rxOf(b.x, b.z)));
      const cy = Math.max(7, Math.min(size - 7, ryOf(b.x, b.z)));
      const pulseR = 4.5 + (b.ageSec / b.maxAgeSec) * 6;
      ctx.strokeStyle = `rgba(244, 63, 94, ${(alpha * 0.65).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(255, 74, 102, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    /* 8. Player FOV cone & ice-white directional chevron at center */
    ctx.fillStyle = 'rgba(235, 246, 255, 0.18)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, 34, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(half, half - 6);
    ctx.lineTo(half + 4.5, half + 5);
    ctx.lineTo(half, half + 2.5);
    ctx.lineTo(half - 4.5, half + 5);
    ctx.closePath();
    ctx.fill();

    /* 9. Dynamic Rotating True-North ('N') Badge gliding cleanly along square radar rim */
    const maxAxis = Math.max(Math.abs(sinY), Math.abs(cosY)) || 1;
    const rimR = 76;
    const nx = Math.max(10, Math.min(size - 10, half + (sinY / maxAxis) * rimR));
    const ny = Math.max(10, Math.min(size - 10, half - (cosY / maxAxis) * rimR));
    ctx.fillStyle = 'rgba(11, 16, 24, 0.92)';
    ctx.strokeStyle = 'rgba(235, 246, 255, 0.86)';
    ctx.lineWidth = 1;
    ctx.fillRect(nx - 8, ny - 7, 16, 14);
    ctx.strokeRect(nx - 8, ny - 7, 16, 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 9.5px "Barlow", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
  }

  /* =========================================================================
   * SCOREBOARD & POST-MATCH ANALYTICS SCREEN
   * ========================================================================= */

  private renderScoreboard(match: MatchHudSnapshot): void {
    const hash = `${match.mode}:${match.endlessWave}:${Math.floor(match.endlessElapsedSec)}:${match.attackerScore}:${match.defenderScore}:${match.roster.map((r) => `${r.slotId}:${r.gunGameTier}:${r.kills}:${r.deaths}:${r.alive}`).join(',')}`;
    if (hash === this.lastScoreboardHash) return;
    this.lastScoreboardHash = hash;

    const kd = (k: number, d: number): string => (d === 0 ? k.toFixed(2) : (k / d).toFixed(2));

    if (match.mode === 'gun_game') {
      const total = Math.max(1, match.gunGameTotalTiers || 16);
      const sorted = [...match.roster].sort(
        (a, b) => b.gunGameTier - a.gunGameTier || b.kills - a.kills || a.deaths - b.deaths,
      );
      this.scoreboardInnerEl.innerHTML = `
        <div class="sb-header">
          <div class="sb-title-group">
            ${renderModeBadgePill('16 TIERS', 'gun_game')}
            <div class="sb-title">GUN GAME</div>
          </div>
          <div class="sb-subtitle">16-WEAPON LADDER · ${formatClock(match.phaseTimeRemainingSec)}</div>
        </div>
        <div class="sb-table-scroll">
          <table class="sb-table">
            <thead>
              <tr><th>#</th><th>COMBATANT</th><th>TIER</th><th class="num">KILLS</th><th class="num">DEATHS</th><th class="num">K/D</th></tr>
            </thead>
            <tbody>
              ${sorted
                .map((r, idx) => {
                  const tierNum = Math.min(total, Math.max(1, r.gunGameTier + 1));
                  const wepId = getGunGameWeaponForTier(
                    r.gunGameTier,
                    r.isLocalPlayer ? this.knifeLoadout.weaponId : undefined,
                  );
                  return `
                <tr class="${r.isLocalPlayer ? 'is-local' : ''} ${!r.alive ? 'is-dead' : ''}">
                  <td>#${idx + 1}</td>
                  <td>${escapeHtml(r.isLocalPlayer ? 'YOU' : r.callsign)}${!r.alive ? '<span class="sb-kia-badge">KIA</span>' : ''}</td>
                  <td class="sb-tier-cell">T${String(tierNum).padStart(2, '0')}/${total} · ${escapeHtml(shortWeaponLabel(wepId))}</td>
                  <td class="num">${r.kills}</td>
                  <td class="num">${r.deaths}</td>
                  <td class="num">${kd(r.kills, r.deaths)}</td>
                </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (match.mode === 'endless') {
      const local = match.roster.find((r) => r.isLocalPlayer);
      const hostiles = match.roster.filter((r) => !r.isLocalPlayer);
      const survived = match.endlessSurvivedCount ?? local?.kills ?? match.attackerScore;
      const activeHostiles = match.endlessActiveHostiles ?? hostiles.filter((h) => h.alive).length;
      const totalSpawned = Math.max(hostiles.length, match.endlessTotalSpawned ?? hostiles.length);
      this.scoreboardInnerEl.innerHTML = `
        <div class="sb-header">
          <div class="sb-title-group">
            ${renderModeBadgePill('ENDLESS', 'endless')}
            <div class="sb-title">ENDLESS SURVIVAL</div>
          </div>
          <div class="sb-subtitle">NO LIMIT · ${totalSpawned} SPAWNED · 2× REGEN · 2× RELOAD · 200 HP</div>
        </div>
        <div class="sb-endless-kpi">
          <div class="sb-endless-tile">
            <span class="sb-endless-val">${survived}</span>
            <span class="sb-endless-lbl">HOSTILES SURVIVED</span>
          </div>
          <div class="sb-endless-tile">
            <span class="sb-endless-val">${activeHostiles}</span>
            <span class="sb-endless-lbl">ACTIVE HOSTILES</span>
          </div>
          <div class="sb-endless-tile">
            <span class="sb-endless-val">${match.localBestStreak}</span>
            <span class="sb-endless-lbl">BEST STREAK</span>
          </div>
          <div class="sb-endless-tile">
            <span class="sb-endless-val">${formatClock(match.endlessElapsedSec)}</span>
            <span class="sb-endless-lbl">SURVIVAL TIME</span>
          </div>
        </div>
        <div class="sb-table-scroll">
          <table class="sb-table">
            <thead>
              <tr><th>UNIT</th><th>STATUS</th><th class="num">HP</th><th class="num">KILLS</th></tr>
            </thead>
            <tbody>
              ${
                local
                  ? `<tr class="is-local">
                      <td>YOU</td>
                      <td>OPERATOR</td>
                      <td class="num">${Math.round(local.hp)} / ${Math.round(local.maxHp)}</td>
                      <td class="num">${local.kills}</td>
                    </tr>`
                  : ''
              }
              ${hostiles
                .map(
                  (r) => `
                <tr class="${!r.alive ? 'is-dead' : ''}">
                  <td>${escapeHtml(r.callsign)}${!r.alive ? '<span class="sb-kia-badge">KIA</span>' : ''}</td>
                  <td>${r.alive ? 'ACTIVE' : 'ELIMINATED'}</td>
                  <td class="num">${r.alive ? Math.round(r.hp) : 0}</td>
                  <td class="num">${r.kills}</td>
                </tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (match.mode === 'ffa') {
      const sorted = [...match.roster].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
      this.scoreboardInnerEl.innerHTML = `
        <div class="sb-header">
          <div class="sb-title-group">
            ${renderModeBadgePill('SOLO', 'ffa')}
            <div class="sb-title">FREE-FOR-ALL</div>
          </div>
          <div class="sb-subtitle">FIRST TO ${match.ffaTargetKills} KILLS · ${formatClock(match.phaseTimeRemainingSec)}</div>
        </div>
        <div class="sb-table-scroll">
          <table class="sb-table">
            <thead>
              <tr><th>#</th><th>COMBATANT</th><th class="num">KILLS</th><th class="num">DEATHS</th><th class="num">K/D</th></tr>
            </thead>
            <tbody>
              ${sorted
                .map(
                  (r, idx) => `
                <tr class="${r.isLocalPlayer ? 'is-local' : ''} ${!r.alive ? 'is-dead' : ''}">
                  <td>#${idx + 1}</td>
                  <td>${escapeHtml(r.isLocalPlayer ? 'YOU' : r.callsign)}${!r.alive ? '<span class="sb-kia-badge">KIA</span>' : ''}</td>
                  <td class="num">${r.kills}</td>
                  <td class="num">${r.deaths}</td>
                  <td class="num">${kd(r.kills, r.deaths)}</td>
                </tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      const atk = match.roster.filter((r) => r.team === 'attacker').sort((a, b) => b.kills - a.kills);
      const def = match.roster.filter((r) => r.team === 'defender').sort((a, b) => b.kills - a.kills);
      const tdmBadge = `${Math.max(1, atk.length)}V${Math.max(1, def.length)}`;
      const renderTeamRows = (list: typeof atk) =>
        list
          .map(
            (r) => `
          <tr class="${r.isLocalPlayer ? 'is-local' : ''} ${!r.alive ? 'is-dead' : ''}">
            <td>${escapeHtml(r.isLocalPlayer ? 'YOU' : r.callsign)}${!r.alive ? '<span class="sb-kia-badge">KIA</span>' : ''}</td>
            <td class="num">${r.kills}</td>
            <td class="num">${r.deaths}</td>
            <td class="num">${kd(r.kills, r.deaths)}</td>
          </tr>`,
          )
          .join('');

      this.scoreboardInnerEl.innerHTML = `
        <div class="sb-header">
          <div class="sb-title-group">
            ${renderModeBadgePill(tdmBadge, 'tdm')}
            <div class="sb-title">TEAM DEATHMATCH</div>
          </div>
          <div class="sb-subtitle">FIRST TO ${match.tdmTargetKills} KILLS · ${formatClock(match.phaseTimeRemainingSec)}</div>
        </div>
        <div class="sb-team-grid">
          <div class="sb-team-col">
            <div class="sb-team-banner ally"><span>BLUE SQUAD</span><span>${match.attackerScore}</span></div>
            <div class="sb-table-scroll">
              <table class="sb-table">
                <thead><tr><th>PLAYER</th><th class="num">K</th><th class="num">D</th><th class="num">K/D</th></tr></thead>
                <tbody>${renderTeamRows(atk)}</tbody>
              </table>
            </div>
          </div>
          <div class="sb-team-col">
            <div class="sb-team-banner enemy"><span>RED SQUAD</span><span>${match.defenderScore}</span></div>
            <div class="sb-table-scroll">
              <table class="sb-table">
                <thead><tr><th>PLAYER</th><th class="num">K</th><th class="num">D</th><th class="num">K/D</th></tr></thead>
                <tbody>${renderTeamRows(def)}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }
  }

  private buildFallbackMatchStats(match: MatchHudSnapshot): MatchStatsSnapshot {
    const local = match.roster.find((r) => r.isLocalPlayer);
    const kills = local?.kills ?? (match.mode === 'endless' ? match.attackerScore : 0);
    const deaths = local?.deaths ?? 0;
    const elapsedSec =
      match.mode === 'endless'
        ? Math.max(1, match.endlessElapsedSec)
        : Math.max(1, 600 - match.phaseTimeRemainingSec);
    const kd = deaths > 0 ? Number((kills / deaths).toFixed(2)) : kills;
    const mins = Math.max(1 / 60, elapsedSec / 60);
    const gunGameTierReached = Math.min(
      Math.max(1, match.gunGameTotalTiers || 16),
      Math.max(1, (match.localGunGameTier ?? local?.gunGameTier ?? 0) + 1),
    );
    return {
      mode: match.mode,
      mapName: MAP_CATALOG[this.currentMapId]?.name ?? 'KILLBOX',
      elapsedSec,
      waveReached: Math.max(1, match.endlessWave),
      gunGameTierReached,
      kills,
      deaths,
      kd,
      headshots: 0,
      headshotPct: 0,
      wallbangKills: 0,
      meleeKills: 0,
      longestKillM: 0,
      bestStreak: match.localBestStreak,
      shotsFired: 0,
      shotsHit: 0,
      accuracyPct: 0,
      damageDealt: kills * 100,
      damageTaken: deaths * 100,
      killsPerMin: Number((kills / mins).toFixed(1)),
      hitZones: { head: 0, torso: 0, limb: 0 },
      killsTimeline: [],
      timeBuckets: [{ index: 0, label: '0:00', kills, damageDealt: kills * 100, damageTaken: deaths * 100 }],
      weaponStats: [],
    };
  }

  private renderKillsTimelineSvg(stats: MatchStatsSnapshot): string {
    const W = 360;
    const H = 152;
    const padL = 28;
    const padR = 12;
    const padT = 14;
    const padB = 22;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const timeline = stats.killsTimeline;
    const lastPt = timeline.length > 0 ? timeline[timeline.length - 1] : null;
    const totalSec = Math.max(15, stats.elapsedSec, lastPt?.tSec ?? 0);
    const peakKills = Math.max(4, stats.kills, lastPt?.cumulativeKills ?? 0);

    const xOf = (t: number): number => padL + Math.max(0, Math.min(1, t / totalSec)) * plotW;
    const yOf = (k: number): number => padT + plotH - Math.max(0, Math.min(1, k / peakKills)) * plotH;
    const yBase = padT + plotH;

    const pts: Array<{ x: number; y: number; hs?: boolean; isKill?: boolean }> = [
      { x: xOf(0), y: yOf(0) },
    ];
    for (let i = 0; i < timeline.length; i++) {
      const p = timeline[i];
      pts.push({ x: xOf(p.tSec), y: yOf(p.cumulativeKills), hs: p.headshot, isKill: true });
    }
    const endKills = lastPt ? lastPt.cumulativeKills : stats.kills;
    if (pts.length === 1 && endKills > 0) {
      pts.push({ x: xOf(totalSec * 0.5), y: yOf(Math.round(endKills * 0.5)) });
    }
    pts.push({ x: xOf(totalSec), y: yOf(endKills) });

    let lineD = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    let pathLen = 0;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      lineD += ` L ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
      pathLen += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    }
    const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${yBase.toFixed(1)} L ${pts[0].x.toFixed(1)} ${yBase.toFixed(1)} Z`;

    const midK = Math.round(peakKills * 0.5);
    const gridLevels = [0, midK, peakKills];
    const gridSvg = gridLevels
      .map((val) => {
        const y = yOf(val).toFixed(1);
        return `
          <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(218,232,248,0.12)" stroke-dasharray="3 3" stroke-width="1"/>
          <text x="${padL - 6}" y="${(parseFloat(y) + 3).toFixed(1)}" text-anchor="end" fill="rgba(196,214,232,0.62)" font-size="9" font-weight="700">${val}</text>
        `;
      })
      .join('');

    const dotsSvg = pts
      .filter((p) => p.isKill)
      .map((p) =>
        p.hs
          ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.6" fill="#ef4444" stroke="#ffffff" stroke-width="1.2"/>`
          : `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.5" fill="#8bfcf6" stroke="rgba(8,16,24,0.85)" stroke-width="0.9"/>`,
      )
      .join('');

    const midTime = formatClock(totalSec * 0.5);
    const endTime = formatClock(totalSec);

    return `
      <svg class="stat-svg-chart" viewBox="0 0 ${W} ${H}" aria-label="Kills Over Time Chart">
        <defs>
          <linearGradient id="vic-kills-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="rgba(92, 242, 234, 0.34)"/>
            <stop offset="100%" stop-color="rgba(92, 242, 234, 0.02)"/>
          </linearGradient>
        </defs>
        ${gridSvg}
        <path d="${areaD}" fill="url(#vic-kills-grad)"/>
        <path d="${lineD}" fill="none" stroke="#8bfcf6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="stat-svg-line" style="--svg-len:${Math.ceil(pathLen + 24)}"/>
        ${dotsSvg}
        <text x="${padL}" y="${H - 5}" text-anchor="start" fill="rgba(196,214,232,0.62)" font-size="9" font-weight="700">0:00</text>
        <text x="${(padL + plotW * 0.5).toFixed(1)}" y="${H - 5}" text-anchor="middle" fill="rgba(196,214,232,0.62)" font-size="9" font-weight="700">${midTime}</text>
        <text x="${W - padR}" y="${H - 5}" text-anchor="end" fill="rgba(196,214,232,0.62)" font-size="9" font-weight="700">${endTime}</text>
      </svg>
    `;
  }

  private renderHitLocationDonutSvg(stats: MatchStatsSnapshot): string {
    const head = stats.hitZones.head;
    const torso = stats.hitZones.torso;
    const limb = stats.hitZones.limb;
    const total = head + torso + limb;
    const r = 45;
    const cx = 90;
    const cy = 66;
    const C = 2 * Math.PI * r;

    let segsSvg = '';
    if (total > 0) {
      const headLen = (head / total) * C;
      const torsoLen = (torso / total) * C;
      const limbLen = (limb / total) * C;
      let offset = 0;
      const addSeg = (len: number, color: string, delayMs: number): void => {
        if (len <= 0.2) return;
        segsSvg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="6.5" stroke-linecap="butt" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" class="stat-donut-seg" style="animation-delay:${delayMs}ms"/>`;
        offset += len;
      };
      addSeg(headLen, '#ef4444', 40);
      addSeg(torsoLen, '#5cf2ea', 120);
      addSeg(limbLen, '#6484a8', 200);
    }

    const headPct = total > 0 ? Math.round((head / total) * 100) : 0;
    const torsoPct = total > 0 ? Math.round((torso / total) * 100) : 0;
    const limbPct = total > 0 ? Math.max(0, 100 - headPct - torsoPct) : 0;

    return `
      <svg class="stat-svg-chart" viewBox="0 0 180 132" aria-label="Hit Location Precision Donut">
        <circle cx="${cx}" cy="${cy}" r="${r + 6}" fill="none" stroke="rgba(218,232,248,0.16)" stroke-width="1"/>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(218,232,248,0.14)" stroke-width="6.5"/>
        ${segsSvg}
        <text x="${cx}" y="${cy + 3}" text-anchor="middle" fill="#ffffff" font-size="22" font-style="italic" font-weight="800">${stats.accuracyPct}%</text>
        <text x="${cx}" y="${cy + 17}" text-anchor="middle" fill="rgba(139,252,246,0.82)" font-size="8.5" font-weight="700" letter-spacing="1.4">ACCURACY</text>
      </svg>
      <div class="vic-donut-legend">
        <span class="vic-legend-item"><span class="vic-swatch-dot head"></span>HEAD ${headPct}%</span>
        <span class="vic-legend-item"><span class="vic-swatch-dot torso"></span>TORSO ${torsoPct}%</span>
        <span class="vic-legend-item"><span class="vic-swatch-dot limb"></span>LIMB ${limbPct}%</span>
      </div>
    `;
  }

  private renderTempoBarsSvg(stats: MatchStatsSnapshot): string {
    const raw = stats.timeBuckets.length > 0
      ? stats.timeBuckets
      : [{ index: 0, label: '0:00', kills: stats.kills, damageDealt: stats.damageDealt, damageTaken: stats.damageTaken }];
    const maxCols = 10;
    const cols: Array<{ label: string; dealt: number; taken: number }> = [];
    if (raw.length <= maxCols) {
      for (const b of raw) {
        cols.push({ label: b.label, dealt: b.damageDealt, taken: b.damageTaken });
      }
    } else {
      const stride = Math.ceil(raw.length / maxCols);
      for (let i = 0; i < raw.length; i += stride) {
        let dealt = 0;
        let taken = 0;
        for (let j = i; j < Math.min(raw.length, i + stride); j++) {
          dealt += raw[j].damageDealt;
          taken += raw[j].damageTaken;
        }
        cols.push({ label: raw[i].label, dealt, taken });
      }
    }

    const W = 300;
    const H = 68;
    const padX = 4;
    const padT = 8;
    const padB = 14;
    const plotH = H - padT - padB;
    const maxDmg = Math.max(100, ...cols.map((c) => Math.max(c.dealt, c.taken)));
    const slotW = (W - padX * 2) / Math.max(1, cols.length);
    const barW = Math.max(4, Math.min(12, slotW * 0.34));

    const barsSvg = cols
      .map((c, idx) => {
        const cx = padX + idx * slotW + slotW * 0.5;
        const hDealt = Math.max(2, (c.dealt / maxDmg) * plotH);
        const hTaken = Math.max(2, (c.taken / maxDmg) * plotH);
        const yDealt = padT + plotH - hDealt;
        const yTaken = padT + plotH - hTaken;
        const delay = idx * 35;
        return `
          <rect x="${(cx - barW - 1).toFixed(1)}" y="${yDealt.toFixed(1)}" width="${barW.toFixed(1)}" height="${hDealt.toFixed(1)}" fill="#5cf2ea" opacity="0.92" class="stat-svg-bar" style="animation-delay:${delay}ms"/>
          <rect x="${(cx + 1).toFixed(1)}" y="${yTaken.toFixed(1)}" width="${barW.toFixed(1)}" height="${hTaken.toFixed(1)}" fill="#ef4444" opacity="0.86" class="stat-svg-bar" style="animation-delay:${delay + 40}ms"/>
        `;
      })
      .join('');

    return `
      <svg class="stat-svg-chart" viewBox="0 0 ${W} ${H}" aria-label="Damage Dealt vs Taken Chart">
        <line x1="${padX}" y1="${padT + plotH}" x2="${W - padX}" y2="${padT + plotH}" stroke="rgba(218,232,248,0.18)" stroke-width="1"/>
        ${barsSvg}
        <text x="${padX}" y="${H - 2}" fill="#8bfcf6" font-size="8.5" font-weight="700">DEALT ${stats.damageDealt}</text>
        <text x="${W - padX}" y="${H - 2}" text-anchor="end" fill="#f87171" font-size="8.5" font-weight="700">TAKEN ${stats.damageTaken}</text>
      </svg>
    `;
  }

  private renderTopWeaponsHtml(stats: MatchStatsSnapshot): string {
    const top = stats.weaponStats.slice(0, 3);
    if (top.length === 0) {
      const activeName = WEAPONS[this.primaryLoadout.weaponId]?.name ?? 'M4A1 CQB';
      return `
        <div class="vic-weapons-list">
          <div class="vic-weapon-row">
            <div class="vic-weapon-top">
              <span class="vic-weapon-name">${escapeHtml(activeName)}</span>
              <span class="vic-weapon-meta">${stats.kills} K · ${stats.damageDealt} DMG</span>
            </div>
            <div class="vic-weapon-track"><div class="vic-weapon-fill" style="width:${stats.kills > 0 ? 100 : 12}%"></div></div>
          </div>
        </div>
      `;
    }

    const maxScore = Math.max(1, ...top.map((w) => w.kills * 100 + w.damage));
    return `
      <div class="vic-weapons-list">
        ${top
          .map((w, i) => {
            const pct = Math.max(10, Math.round(((w.kills * 100 + w.damage) / maxScore) * 100));
            return `
              <div class="vic-weapon-row">
                <div class="vic-weapon-top">
                  <span class="vic-weapon-name">${escapeHtml(w.weaponName)}</span>
                  <span class="vic-weapon-meta">${w.kills} K · ${w.headshots} HS · ${w.damage} DMG</span>
                </div>
                <div class="vic-weapon-track"><div class="vic-weapon-fill" style="width:${pct}%;animation-delay:${i * 75}ms"></div></div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  public showVictoryOverlayNow(match: MatchHudSnapshot, matchStats?: MatchStatsSnapshot): void {
    this.latestMatchSnap = match;
    this.hudLayerEl.style.display = 'none';
    this.pauseMenuOpen = false;
    this.pauseEl.classList.remove('open');
    this.renderVictoryOverlay(match, matchStats);
  }

  public hideVictoryOverlayNow(): void {
    this.victoryEl.classList.remove('open');
    this.lastVictoryHash = '';
    if (!this.isMainMenuOpen() && !this.pauseMenuOpen) {
      this.hudLayerEl.style.display = '';
    }
  }

  private renderVictoryOverlay(match: MatchHudSnapshot, matchStats?: MatchStatsSnapshot): void {
    const hash = [
      match.mode,
      match.matchWinner,
      match.winnerLabel,
      match.ffaWinnerCallsign,
      match.attackerScore,
      match.defenderScore,
      match.endlessSurvivedCount,
      match.endlessTotalSpawned,
      match.localGunGameTier,
      Math.floor(match.endlessElapsedSec),
      matchStats?.kills ?? -1,
      matchStats?.deaths ?? -1,
      matchStats?.shotsFired ?? -1,
      matchStats?.damageDealt ?? -1,
      matchStats?.damageTaken ?? -1,
      matchStats?.gunGameTierReached ?? -1,
    ].join(':');
    if (hash === this.lastVictoryHash && this.victoryEl.classList.contains('open')) return;
    this.lastVictoryHash = hash;

    const stats = matchStats ?? this.buildFallbackMatchStats(match);
    const local = match.roster.find((r) => r.isLocalPlayer);
    const isEndless = match.mode === 'endless';
    const isGunGame = match.mode === 'gun_game';
    const endlessSurvived = match.endlessSurvivedCount ?? stats.kills;
    const endlessSpawned = Math.max(endlessSurvived, match.endlessTotalSpawned ?? Math.max(0, match.roster.length - 1));
    const ggWinner = match.winnerLabel ?? match.ffaWinnerCallsign;
    const ggTotalTiers = Math.max(1, match.gunGameTotalTiers || 16);
    const ggTierReached = Math.min(ggTotalTiers, Math.max(1, stats.gunGameTierReached || (match.localGunGameTier + 1)));
    const localWon = isEndless
      ? Boolean(local?.alive)
      : isGunGame
        ? ggWinner === 'YOU'
        : match.mode === 'ffa'
          ? match.ffaWinnerCallsign === 'YOU'
          : match.matchWinner === match.localPlayerTeam;

    const headline = isEndless ? 'RUN ENDED' : localWon ? 'VICTORY' : 'DEFEAT';
    const headlineClass = isEndless ? (local?.alive ? '' : 'defeat') : localWon ? '' : 'defeat';
    const modeTone: ModeBadgeTone = isGunGame
      ? 'gun_game'
      : isEndless
        ? 'endless'
        : match.mode === 'tdm'
          ? 'tdm'
          : 'ffa';
    const modePillLabel = isGunGame
      ? 'GUN GAME'
      : isEndless
        ? 'ENDLESS'
        : match.mode === 'tdm'
          ? 'TEAM DEATHMATCH'
          : 'FREE-FOR-ALL';
    const kicker = isGunGame
      ? `WINNER: ${ggWinner ?? 'YOU'} · TIER ${String(ggTierReached).padStart(2, '0')} / ${ggTotalTiers}`
      : isEndless
        ? `SURVIVED ${endlessSurvived} HOSTILES · ${endlessSpawned} SPAWNED`
        : match.mode === 'ffa'
          ? `WINNER: ${match.ffaWinnerCallsign ?? 'YOU'}`
          : `FINAL SCORE · ${match.attackerScore} - ${match.defenderScore}`;

    const ringC = 2 * Math.PI * 26;
    const ringFillPct = isGunGame
      ? Math.min(1, Math.max(0.15, ggTierReached / ggTotalTiers))
      : isEndless
        ? Math.min(1, Math.max(0.18, endlessSurvived / Math.max(1, endlessSpawned)))
        : Math.min(1, Math.max(0.28, stats.elapsedSec / 600));
    const ringDash = `${(ringFillPct * ringC).toFixed(1)} ${ringC.toFixed(1)}`;
    const ringStroke = isGunGame ? '#f5b83d' : '#8bfcf6';

    const sixthTileVal = isGunGame
      ? `T${ggTierReached}`
      : isEndless
        ? String(endlessSurvived)
        : String(stats.damageDealt);
    const sixthTileLbl = isGunGame ? 'TIER REACHED' : isEndless ? 'SURVIVED' : 'DAMAGE DEALT';
    const sixthTileIcon: HexIconKind = isGunGame ? 'gun_game' : 'endrun';
    const ringBottomLbl = isGunGame
      ? `T${ggTierReached}`
      : isEndless
        ? `${endlessSurvived} SURV`
        : 'TIME';

    this.victoryInnerEl.innerHTML = `
      <div class="vic-header">
        <div class="vic-header-left">
          <div class="vic-kicker-row">
            ${renderModeBadgePill(modePillLabel, modeTone)}
            <div class="victory-kicker">${escapeHtml(kicker)}</div>
          </div>
          <div class="victory-headline ${headlineClass}">${headline}</div>
        </div>
        <div class="vic-header-meta">
          <div class="vic-meta-stack">
            <div class="vic-meta-pill">${escapeHtml(stats.mapName)}</div>
            <div class="vic-meta-sub">${stats.killsPerMin.toFixed(1)} KILLS/MIN · LONGEST ${stats.longestKillM.toFixed(1)}M</div>
          </div>
          <div class="vic-ring-badge" aria-label="Match Duration ${formatClock(stats.elapsedSec)}">
            <svg class="vic-ring-svg" viewBox="0 0 60 60" aria-hidden="true">
              <circle cx="30" cy="30" r="26" fill="none" stroke="rgba(218,232,248,0.18)" stroke-width="2.2"/>
              <circle cx="30" cy="30" r="26" fill="none" stroke="${ringStroke}" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="${ringDash}" transform="rotate(-90 30 30)" class="vic-ring-arc"/>
            </svg>
            <div class="vic-ring-copy">
              <span class="vic-ring-time">${formatClock(stats.elapsedSec)}</span>
              <span class="vic-ring-lbl">${ringBottomLbl}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="vic-kpi-grid">
        <div class="vic-kpi-tile accent">
          <span class="vic-kpi-hex" aria-hidden="true">${renderHexIconSvg('crosshair')}</span>
          <div class="vic-kpi-copy">
            <div class="vstat-num">${stats.kills}</div>
            <div class="vstat-lbl">KILLS</div>
          </div>
        </div>
        <div class="vic-kpi-tile">
          <span class="vic-kpi-hex" aria-hidden="true">${renderHexIconSvg('squad')}</span>
          <div class="vic-kpi-copy">
            <div class="vstat-num">${stats.kd.toFixed(2)}</div>
            <div class="vstat-lbl">K / D</div>
          </div>
        </div>
        <div class="vic-kpi-tile">
          <span class="vic-kpi-hex" aria-hidden="true">${renderHexIconSvg('custom')}</span>
          <div class="vic-kpi-copy">
            <div class="vstat-num">${stats.accuracyPct}%</div>
            <div class="vstat-lbl">ACCURACY</div>
          </div>
        </div>
        <div class="vic-kpi-tile">
          <span class="vic-kpi-hex crimson" aria-hidden="true">${renderHexIconSvg('crosshair')}</span>
          <div class="vic-kpi-copy">
            <div class="vstat-num crimson">${stats.headshotPct}%</div>
            <div class="vstat-lbl">HEADSHOT</div>
          </div>
        </div>
        <div class="vic-kpi-tile">
          <span class="vic-kpi-hex" aria-hidden="true">${renderHexIconSvg('endless')}</span>
          <div class="vic-kpi-copy">
            <div class="vstat-num">${stats.bestStreak}</div>
            <div class="vstat-lbl">BEST STREAK</div>
          </div>
        </div>
        <div class="vic-kpi-tile ${isGunGame ? 'gold' : ''}">
          <span class="vic-kpi-hex ${isGunGame ? 'gold' : ''}" aria-hidden="true">${renderHexIconSvg(sixthTileIcon)}</span>
          <div class="vic-kpi-copy">
            <div class="vstat-num ${isGunGame ? 'gold' : ''}">${escapeHtml(sixthTileVal)}</div>
            <div class="vstat-lbl">${sixthTileLbl}</div>
          </div>
        </div>
      </div>

      <div class="vic-charts-grid">
        <div class="vic-chart-card">
          <div class="vic-chart-head">
            <span class="vic-chart-title">KILLS &amp; MOMENTUM</span>
            <span class="vic-chart-sub">${stats.headshots} HEADSHOTS · ${stats.kills} TOTAL</span>
          </div>
          ${this.renderKillsTimelineSvg(stats)}
        </div>

        <div class="vic-chart-card">
          <div class="vic-chart-head">
            <span class="vic-chart-title">HIT PRECISION</span>
            <span class="vic-chart-sub">${stats.shotsHit} / ${stats.shotsFired} SHOTS</span>
          </div>
          ${this.renderHitLocationDonutSvg(stats)}
        </div>

        <div class="vic-chart-card">
          <div class="vic-chart-head">
            <span class="vic-chart-title">TEMPO &amp; ARSENAL</span>
            <span class="vic-chart-sub">DEALT VS TAKEN</span>
          </div>
          ${this.renderTempoBarsSvg(stats)}
          ${this.renderTopWeaponsHtml(stats)}
        </div>
      </div>

      <div class="victory-actions">
        <button type="button" class="pause-btn" id="vic-lobby">MAIN LOBBY</button>
        <button type="button" class="pause-btn" id="vic-gunsmith">GUNSMITH</button>
        <button type="button" class="deploy-cta-btn" id="vic-replay" style="font-size:17px;padding:11px 28px;">PLAY AGAIN</button>
      </div>
    `;

    this.victoryEl.classList.add('open');
    this.bindHoverSound(this.victoryInnerEl, 'button');

    const replayMode: GameMode =
      match.mode === 'gun_game'
        ? 'gun_game'
        : match.mode === 'endless'
          ? 'endless'
          : match.mode === 'tdm'
            ? 'tdm'
            : 'ffa';

    this.victoryInnerEl.querySelector('#vic-replay')?.addEventListener('click', (e) => {
      this.triggerPop(e.currentTarget as Element);
      this.playUiSound('confirm');
      this.victoryEl.classList.remove('open');
      this.callbacks.onMainMenuPlay?.(replayMode, this.currentMapId, this.selectedSide);
    });
    this.victoryInnerEl.querySelector('#vic-gunsmith')?.addEventListener('click', (e) => {
      this.triggerPop(e.currentTarget as Element);
      this.playUiSound('click');
      this.victoryEl.classList.remove('open');
      this.callbacks.onReturnToSandbox?.();
      this.openGunsmith(false);
    });
    this.victoryInnerEl.querySelector('#vic-lobby')?.addEventListener('click', (e) => {
      this.triggerPop(e.currentTarget as Element);
      this.playUiSound('click');
      this.victoryEl.classList.remove('open');
      this.callbacks.onReturnToSandbox?.();
      this.setMainMenuOpen(true);
    });
  }

  public dispose(): void {
    this.clearHoverPreview(false);
    window.removeEventListener('keydown', this.keydownHandler, true);
    window.removeEventListener('keyup', this.keyupHandler, true);
    this.hudRoot.innerHTML = '';
    this.uiRoot.innerHTML = '';
  }
}
