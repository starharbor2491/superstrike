import {
  BARRELS,
  FIREARM_WEAPON_IDS,
  GRIPS,
  KNIFE_WEAPON_IDS,
  OPTICS,
  RETICLE_COLORS,
  WEAPONS,
  WEAPON_CAMOS,
  computeGunsmithStats,
  isMeleeWeapon,
  type BarrelId,
  type GripId,
  type GunsmithStatBars,
  type OpticId,
  type ReticleColorId,
  type WeaponCamoId,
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
import type { GameMode, MatchHudSnapshot } from '../match/roundManager';
import { MAP_CATALOG, TACTICAL_MAP_IDS, type MapId } from '../maps/mapTypes';
import type {
  P2pLobbyConfig,
  P2pSessionSnapshot,
  P2pTransportMode,
} from '../net/p2pSession';
import type { GunsmithFocusSlot, GunsmithProjectedNode } from '../weapons/gunsmithShowcase';

export type SettingsTabId = 'controls' | 'display' | 'keybinds';
export type ShellTabId = 'play' | 'gunsmith' | 'lobby' | 'settings';
export type GunsmithSlotCategory = 'weapon' | 'knife' | 'optic' | 'barrel' | 'grip' | 'camo' | 'reticle';

export interface GunshotRadarBlip {
  x: number;
  z: number;
  ageSec: number;
  maxAgeSec: number;
  hostile: boolean;
}

export interface RangeHudCallbacks {
  onRequestLock: () => void;
  onSelectLoadout: (loadout: WeaponLoadout) => void;
  onPreviewLoadout?: (loadout: WeaponLoadout | null) => void;
  onChangeSettings: (settings: PlayerSettings) => void;
  onChangeDummyArmor: (hp: 100 | 110 | 125) => void;
  onDrawerToggle: (open: boolean) => void;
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
  onSkipPrepPhase?: () => void;
  onReturnToSandbox?: () => void;
  onSelectCameraId?: (camId: string) => void;
  onSelectMap?: (mapId: MapId, sitePairIndex?: number) => void;
  onP2pCreateRoom?: (transport: P2pTransportMode, mapId?: MapId) => void;
  onP2pJoinRoom?: (roomCode: string, transport: P2pTransportMode) => void;
  onP2pLeaveRoom?: () => void;
  onP2pToggleTeam?: () => void;
  onP2pUpdateConfig?: (patch: Partial<P2pLobbyConfig>) => void;
  onP2pLaunchMatch?: () => void;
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
    tag: 'INDUSTRIAL',
    sizeLabel: '48M',
    kicker: 'CONTINUOUS CQB MAZE ARENA · 48×48M',
    desc: 'Zero dead ends. Four color-coded sectors, two-level open skylight atrium, destructible drywall shortcuts, variable-zoom snipers, tactical knives, and unrestricted run-lean-slide gunplay.',
  },
  cargo_yard: {
    id: 'cargo_yard',
    shortName: 'CARGO',
    tag: 'DOCKYARD',
    sizeLabel: '52M',
    kicker: 'OPEN-AIR MARITIME CONTAINER ARENA · 52×52M',
    desc: 'Sunlit waterfront dockyard packed with interlocking shipping-container alleys, elevated gantry crane catwalks, armored staging yards, and high-tempo multi-angle flanking lanes.',
  },
  helios_vault: {
    id: 'helios_vault',
    shortName: 'HELIOS',
    tag: 'DATACENTER',
    sizeLabel: '48M',
    kicker: 'OBSIDIAN MARBLE SECURITY VAULT · 48×48M',
    desc: 'Octagonal central vault rotunda ringed by four precision server-core cold aisles, glass observation corridors, mezzanine overlooks, and rapid vertical flank loops.',
  },
  sandstorm_souk: {
    id: 'sandstorm_souk',
    shortName: 'MIRAGE',
    tag: 'DESERT',
    sizeLabel: '50M',
    kicker: 'GOLDEN-HOUR SANDSTONE COMPOUND · 50×50M',
    desc: 'Sun-baked desert bazaar centered on a historic fountain courtyard, linked by four shaded market arcades, fortified sandbag chokepoints, and elevated rooftop terraces.',
  },
};

function getLobbyMapPresentation(mapId: MapId): LobbyMapPresentation {
  return (
    LOBBY_MAP_META[mapId] ?? {
      id: mapId,
      shortName: (MAP_CATALOG[mapId]?.name ?? 'KILLBOX').split(' ')[0],
      tag: 'ARENA',
      sizeLabel: '48M',
      kicker: 'CONTINUOUS CQB ARENA',
      desc: MAP_CATALOG[mapId]?.subtitle ?? LOBBY_MAP_META.killbox_maze.desc,
    }
  );
}

// Pre-allocated static per-map architectural radar blueprints (zero per-frame allocations)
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

function makeRegularOctagon(r: number): RadarPoly {
  const pts: Array<readonly [number, number]> = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    pts.push([Number((Math.cos(a) * r).toFixed(2)), Number((Math.sin(a) * r).toFixed(2))]);
  }
  return pts;
}

const HELIOS_ROTUNDA_OUTER = makeRegularOctagon(8.8);
const HELIOS_ROTUNDA_MEZZ = makeRegularOctagon(6.6);

const RADAR_BLUEPRINTS: Partial<Record<MapId, RadarMapBlueprint>> = {
  // 1. KILLBOX // SECTOR-09 (48x48m outer / 40x40m core industrial CQB maze)
  killbox_maze: {
    scale: 3.45,
    perimeter: [-24, -24, 24, 24],
    bgFill: 'rgba(16, 24, 36, 0.74)',
    borderStroke: 'rgba(218, 232, 248, 0.52)',
    wallFill: 'rgba(226, 236, 248, 0.42)',
    wallStroke: 'rgba(244, 248, 255, 0.56)',
    zones: [
      { rect: [-23.4, -23.4, -7.5, -7.5], fill: 'rgba(56, 189, 248, 0.14)' }, // NW Alpha Cryo
      { rect: [7.5, -23.4, 23.4, -7.5], fill: 'rgba(245, 158, 11, 0.14)' }, // NE Bravo Foundry
      { rect: [-23.4, 7.5, -7.5, 23.4], fill: 'rgba(244, 63, 94, 0.14)' }, // SW Charlie Armory
      { rect: [7.5, 7.5, 23.4, 23.4], fill: 'rgba(20, 184, 166, 0.14)' }, // SE Delta Core
      { rect: [-7.5, -7.5, 7.5, 7.5], fill: 'rgba(226, 236, 248, 0.17)' }, // Central Atrium
    ],
    walls: [
      // NW Alpha L-walls
      [-15.4, -15.4, -10.4, -14.8],
      [-15.4, -14.8, -14.8, -10.4],
      [-7.8, -14.8, -7.2, -11.4],
      [-15.2, -7.8, -12.9, -7.2],
      // NE Bravo L-walls
      [10.4, -15.4, 15.4, -14.8],
      [14.8, -14.8, 15.4, -10.4],
      [7.2, -14.8, 7.8, -11.4],
      [12.9, -7.8, 15.2, -7.2],
      // SW Charlie L-walls
      [-15.4, 14.8, -10.4, 15.4],
      [-15.4, 10.4, -14.8, 14.8],
      [-7.8, 11.4, -7.2, 14.8],
      [-15.2, 7.2, -12.9, 7.8],
      // SE Delta L-walls
      [10.4, 14.8, 15.4, 15.4],
      [14.8, 10.4, 15.4, 14.8],
      [7.2, 11.4, 7.8, 14.8],
      [12.9, 7.2, 15.2, 7.8],
      // Cardinal sightline baffles + corner pillars
      [-1.8, -15.6, 1.8, -14.6],
      [-1.8, 14.6, 1.8, 15.6],
      [-15.6, -1.8, -14.6, 1.8],
      [14.6, -1.8, 15.6, 1.8],
      [-17.95, -17.95, -17.05, -17.05],
      [17.05, -17.95, 17.95, -17.05],
      [-17.95, 17.05, -17.05, 17.95],
      [17.05, 17.05, 17.95, 17.95],
    ],
    cover: [
      { rect: [-11.8, -11.8, -8.4, -9.8], fill: 'rgba(56, 189, 248, 0.48)' },
      { rect: [8.4, -12.0, 11.8, -9.8], fill: 'rgba(245, 158, 11, 0.50)' },
      { rect: [-11.8, 9.8, -8.4, 11.8], fill: 'rgba(244, 63, 94, 0.48)' },
      { rect: [8.4, 9.8, 11.8, 12.0], fill: 'rgba(20, 184, 166, 0.48)' },
      { rect: [-2.1, -1.25, 2.1, 1.25], fill: 'rgba(245, 184, 61, 0.54)' },
    ],
    upperLevel: [
      [-7.2, -7.2, -5.0, -0.6],
      [-5.0, -7.2, 5.0, -5.2],
      [5.0, 0.6, 7.2, 7.2],
      [-5.0, 5.2, 5.0, 7.2],
      [-1.2, -5.2, 1.2, 5.2],
      [-7.0, -0.6, -5.15, 4.8],
      [5.15, -4.8, 7.0, 0.6],
    ],
  },

  // 2. CARGO // DOCKYARD-7 (52x52m: x,z in [-26, +26] exact container blocks, harbor booth & central crane bay)
  cargo_yard: {
    scale: 3.15,
    perimeter: [-26, -26, 26, 26],
    bgFill: 'rgba(14, 26, 40, 0.78)',
    borderStroke: 'rgba(142, 206, 248, 0.58)',
    wallFill: 'rgba(196, 214, 232, 0.42)',
    wallStroke: 'rgba(232, 244, 255, 0.56)',
    zones: [
      { rect: [-25.6, -25.6, 25.6, -18.4], fill: 'rgba(56, 189, 248, 0.12)' }, // North Harbor Quay
      { rect: [-25.6, -18.4, 0, 0], fill: 'rgba(56, 189, 248, 0.08)' }, // NW North Berth
      { rect: [0, -18.4, 25.6, 0], fill: 'rgba(245, 158, 11, 0.08)' }, // NE Customs Yard
      { rect: [-25.6, 0, 0, 25.6], fill: 'rgba(244, 63, 94, 0.08)' }, // SW Fuel Depot
      { rect: [0, 0, 25.6, 25.6], fill: 'rgba(20, 184, 166, 0.08)' }, // SE Loading Bay
      { rect: [-7.4, -7.4, 7.4, 7.4], fill: 'rgba(245, 184, 61, 0.15)' }, // Central Crane Bay
    ],
    walls: [
      // Harbor Master Control Booth on North Quay (`x in [-4.2..+4.2], z in [-25.5..-21.1]`)
      [-4.24, -25.55, 4.24, -21.06],
      // South Quay Checkpost (`[-1.4..1.4, 20.4..22.4]`)
      [-1.4, 20.4, 1.4, 22.4],
      // 4 Gantry Crane Portal Legs (`+-7.72`)
      [-8.0, -8.0, -7.44, -7.44],
      [7.44, -8.0, 8.0, -7.44],
      [-8.0, 7.44, -7.44, 8.0],
      [7.44, 7.44, 8.0, 8.0],
      // 4 Central Crane Inner Support Pilings (`+-4.45`)
      [-4.9, -4.9, -4.0, -4.0],
      [4.0, -4.9, 4.9, -4.0],
      [-4.9, 4.0, -4.0, 4.9],
      [4.0, 4.0, 4.9, 4.9],
      // Central Crane Bay Shearable Blast Barriers + Mid-Lane Concrete Sightline Walls
      [-2.45, -2.65, 0.55, -1.90],
      [-0.55, 1.90, 2.45, 2.65],
      [-1.9, -14.2, 1.9, -13.4],
      [-1.9, 13.4, 1.9, 14.2],
    ],
    cover: [
      // Exact 8 Ground-Level (+ 2 Double-Stacked) Sketchfab Shipping Containers (6.0m x 2.45m)
      { rect: [-19.0, -18.0, -13.0, -15.6], fill: 'rgba(37, 99, 184, 0.62)' }, // NW Double-Stack
      { rect: [-13.4, -13.4, -11.0, -7.4], fill: 'rgba(217, 119, 6, 0.56)' }, // NW Inner
      { rect: [16.2, -18.4, 18.6, -12.4], fill: 'rgba(220, 58, 72, 0.56)' }, // NE Outer
      { rect: [7.6, -12.2, 13.6, -9.8], fill: 'rgba(245, 158, 11, 0.56)' }, // NE Inner
      { rect: [-18.6, 9.8, -16.2, 15.8], fill: 'rgba(20, 184, 166, 0.56)' }, // SW Outer
      { rect: [-13.4, 14.4, -7.4, 16.8], fill: 'rgba(220, 58, 72, 0.56)' }, // SW Inner
      { rect: [13.2, 15.8, 19.2, 18.2], fill: 'rgba(245, 158, 11, 0.62)' }, // SE Double-Stack
      { rect: [11.0, 7.4, 13.4, 13.4], fill: 'rgba(37, 99, 184, 0.56)' }, // SE Inner
      // Parked SWAT BearCat in SW Dock Entrance (`-19.8, 22.0`)
      { rect: [-22.4, 20.8, -17.2, 23.2], fill: 'rgba(96, 165, 250, 0.62)' },
    ],
    upperLevel: [
      // Continuous 360-deg 2F Catwalk Loop (`outer +-7.4`, `inner +-4.3`) + Control Alcove + Twin Stairs
      [-7.4, -7.4, 7.4, -4.3],
      [-7.4, 4.3, 7.4, 7.4],
      [-7.4, -4.3, -4.3, 4.3],
      [4.3, -4.3, 7.4, 4.3],
      [-2.4, -9.4, 2.4, -7.4], // North Crane Control Alcove
      [-9.4, -4.4, -7.4, 4.4], // West Stair & Landing
      [7.4, -4.4, 9.4, 4.4], // East Stair & Landing
    ],
  },

  // 3. HELIOS // DATA VAULT (48x48m: x,z in [-24, +24] exact vault rotunda, bank door & 4 server wings)
  helios_vault: {
    scale: 3.35,
    perimeter: [-24, -24, 24, 24],
    bgFill: 'rgba(11, 16, 26, 0.80)',
    borderStroke: 'rgba(148, 210, 255, 0.56)',
    wallFill: 'rgba(204, 224, 246, 0.42)',
    wallStroke: 'rgba(186, 230, 253, 0.62)',
    zones: [
      { rect: [-19.4, -19.4, -9.6, -9.6], fill: 'rgba(56, 189, 248, 0.15)' }, // NW Server Core Alpha
      { rect: [9.6, -19.4, 19.4, -9.6], fill: 'rgba(99, 102, 241, 0.15)' }, // NE Biometric Ops
      { rect: [-19.4, 9.6, -9.6, 19.4], fill: 'rgba(245, 184, 61, 0.14)' }, // SW Executive Lounge
      { rect: [9.6, 9.6, 19.4, 19.4], fill: 'rgba(20, 184, 166, 0.15)' }, // SE Server Core Omega
    ],
    polygons: [
      {
        pts: HELIOS_ROTUNDA_OUTER,
        fill: 'rgba(218, 236, 255, 0.18)',
        stroke: 'rgba(148, 210, 255, 0.72)',
        lineWidth: 1.5,
      },
      {
        pts: HELIOS_ROTUNDA_MEZZ,
        fill: 'rgba(14, 22, 36, 0.18)',
        stroke: 'rgba(245, 184, 61, 0.46)',
        lineWidth: 1.0,
      },
    ],
    circles: [
      {
        cx: -1.3,
        cz: -7.1,
        r: 1.35,
        fill: 'rgba(245, 184, 61, 0.48)',
        stroke: 'rgba(255, 242, 200, 0.90)',
      },
    ],
    walls: [
      // Monumental North Bank Vault Bulkhead (`[-3.2..4.0, -7.9..-7.4]`)
      [-3.2, -7.9, 4.0, -7.4],
      // 4 Shearable Marble Rotunda Columns (`+-4.4`)
      [-4.85, -4.85, -3.95, -3.95],
      [3.95, -4.85, 4.85, -3.95],
      [-4.85, 3.95, -3.95, 4.85],
      [3.95, 3.95, 4.85, 4.85],
      // 4 Interconnected Wing Partition Enclosures (`+-9.6` to `+-19.4`)
      [-19.5, -19.5, -16.4, -19.1],
      [-19.5, -9.8, -15.6, -9.4],
      [-9.8, -19.5, -9.4, -15.6],
      [16.4, -19.5, 19.5, -19.1],
      [15.6, -9.8, 19.5, -9.4],
      [9.4, -19.5, 9.8, -15.6],
      [-19.5, 19.1, -16.4, 19.5],
      [-19.5, 9.4, -15.6, 9.8],
      [-9.8, 15.6, -9.4, 19.5],
      [16.4, 19.1, 19.5, 19.5],
      [15.6, 9.4, 19.5, 9.8],
      [9.4, 15.6, 9.8, 19.5],
    ],
    cover: [
      // NW Server Core Alpha Cold-Aisle Racks
      { rect: [-17.4, -17.8, -16.0, -11.6], fill: 'rgba(56, 189, 248, 0.56)' },
      { rect: [-13.2, -17.8, -11.8, -11.6], fill: 'rgba(56, 189, 248, 0.56)' },
      // SE Server Core Omega Cold-Aisle Racks
      { rect: [11.8, 11.6, 13.2, 17.8], fill: 'rgba(45, 212, 191, 0.56)' },
      { rect: [16.0, 11.6, 17.4, 17.8], fill: 'rgba(45, 212, 191, 0.56)' },
      // NE Biometric Ops Console & SW Executive Lounge Sofas
      { rect: [12.8, -16.2, 16.4, -13.6], fill: 'rgba(129, 140, 248, 0.54)' },
      { rect: [-16.6, 13.4, -12.6, 15.6], fill: 'rgba(245, 184, 61, 0.52)' },
      // Rotunda South Security Desks & West/East Marble Planters
      { rect: [-2.6, 1.0, -0.8, 1.72], fill: 'rgba(226, 236, 248, 0.54)' },
      { rect: [0.8, 1.0, 2.6, 1.72], fill: 'rgba(226, 236, 248, 0.54)' },
      { rect: [-6.08, -1.5, -5.12, 1.5], fill: 'rgba(245, 184, 61, 0.48)' },
      { rect: [5.12, -1.5, 6.08, 1.5], fill: 'rgba(245, 184, 61, 0.48)' },
    ],
    upperLevel: [
      // Continuous 360-deg 2F Mezzanine Ring (`outer +-9.38`, `inner +-7.0`) + Twin Architectural Stairs
      [-9.38, -9.38, 9.38, -7.0],
      [-9.38, 7.0, 9.38, 9.38],
      [-9.38, -7.0, -7.0, 7.0],
      [7.0, -7.0, 9.38, 7.0],
      [-11.55, -3.8, -9.38, 4.4],
      [9.38, -4.4, 11.55, 3.8],
    ],
  },

  // 4. MIRAGE // DESERT COMPOUND (50x50m: x,z in [-25, +25] exact fountain plaza, 4 bazaar quadrants & 2F parapet)
  sandstorm_souk: {
    scale: 3.25,
    perimeter: [-25, -25, 25, 25],
    bgFill: 'rgba(42, 31, 20, 0.78)',
    borderStroke: 'rgba(245, 198, 124, 0.60)',
    wallFill: 'rgba(232, 196, 146, 0.44)',
    wallStroke: 'rgba(255, 226, 180, 0.60)',
    zones: [
      { rect: [-20.0, -20.0, -12.0, -12.0], fill: 'rgba(234, 88, 12, 0.17)' }, // NW Carpet Souk
      { rect: [12.0, -20.0, 20.0, -12.0], fill: 'rgba(245, 158, 11, 0.16)' }, // NE Checkpoint Courtyard
      { rect: [-20.0, 12.0, -12.0, 20.0], fill: 'rgba(180, 83, 9, 0.17)' }, // SW Old Mosque Arcade
      { rect: [12.0, 12.0, 20.0, 20.0], fill: 'rgba(217, 119, 6, 0.16)' }, // SE Supply Bazaar
      { rect: [-8.4, -8.4, 8.4, 8.4], fill: 'rgba(253, 224, 158, 0.18)' }, // Central Fountain Plaza
    ],
    circles: [
      {
        cx: 0,
        cz: 0,
        r: 3.2,
        fill: 'rgba(217, 174, 118, 0.46)',
        stroke: 'rgba(255, 232, 188, 0.80)',
      },
      {
        cx: 0,
        cz: 0,
        r: 2.1,
        fill: 'rgba(34, 211, 238, 0.50)',
        stroke: 'rgba(165, 243, 252, 0.84)',
      },
    ],
    walls: [
      // 4 Bazaar Courtyard Sandstone Enclosure Walls (`+-12..+-20`)
      [-20.2, -12.2, -18.5, -11.8],
      [-16.4, -12.2, -12.0, -11.8],
      [-12.2, -20.2, -11.8, -16.4],
      [12.0, -12.2, 16.4, -11.8],
      [18.5, -12.2, 20.2, -11.8],
      [11.8, -20.2, 12.2, -16.4],
      [-20.2, 11.8, -18.5, 12.2],
      [-16.4, 11.8, -12.0, 12.2],
      [-12.2, 16.4, -11.8, 20.2],
      [12.0, 11.8, 16.4, 12.2],
      [18.5, 11.8, 20.2, 12.2],
      [11.8, 16.4, 12.2, 20.2],
      // 4 Corner Citadel Watchtowers (`+-23.4`)
      [-24.8, -24.8, -22.0, -22.0],
      [22.0, -24.8, 24.8, -22.0],
      [-24.8, 22.0, -22.0, 24.8],
      [22.0, 22.0, 24.8, 24.8],
    ],
    cover: [
      // NE Checkpoint Yard & SE Supply Bazaar Shipping Containers
      { rect: [13.3, -16.5, 18.7, -14.3], fill: 'rgba(217, 119, 6, 0.58)' },
      { rect: [15.1, 13.1, 17.3, 18.5], fill: 'rgba(20, 168, 148, 0.56)' },
      // NW Carpet Souk & SW Mosque Arcade Crate/Pallet Cover
      { rect: [-19.4, -19.4, -17.8, -17.8], fill: 'rgba(220, 68, 55, 0.56)' },
      { rect: [-19.6, 18.2, -18.2, 19.6], fill: 'rgba(180, 132, 68, 0.56)' },
      // 4 Diagonal Sandbag Bunker Arcs flanking Fountain Plaza (`+-5.2, +-5.2`)
      { rect: [-6.1, -6.1, -4.3, -4.3], fill: 'rgba(214, 182, 126, 0.64)' },
      { rect: [4.3, -6.1, 6.1, -4.3], fill: 'rgba(214, 182, 126, 0.64)' },
      { rect: [-6.1, 4.3, -4.3, 6.1], fill: 'rgba(214, 182, 126, 0.64)' },
      { rect: [4.3, 4.3, 6.1, 6.1], fill: 'rgba(214, 182, 126, 0.64)' },
      // North & South Alley Sandbag Fighting Positions
      { rect: [-5.8, -16.5, -3.4, -15.5], fill: 'rgba(214, 182, 126, 0.60)' },
      { rect: [3.4, 15.5, 5.8, 16.5], fill: 'rgba(214, 182, 126, 0.60)' },
    ],
    upperLevel: [
      // Continuous 360-deg 2F Parapet Terrace (`outer +-12.0`, `inner +-8.4`) + Twin Stone Stairs
      [-12.0, -12.0, 12.0, -8.4],
      [-12.0, 8.4, 12.0, 12.0],
      [-12.0, -8.4, -8.4, 8.4],
      [8.4, -8.4, 12.0, 8.4],
      [-14.2, -8.4, -12.0, 0.4],
      [12.0, -0.4, 14.2, 8.4],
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

interface DamageArcItem {
  el: HTMLElement;
  angleRad: number;
  lifeSec: number;
  maxLifeSec: number;
}

/**
 * SUPERSTRIKE V2 — Complete AAA Shipped FPS UI & 3D Interactive Gunsmith Controller.
 * Visual grammar derived from Call of Duty MWIII/BO6, Battlefield 2042, and CS2.
 * Strict invariant: ZERO left-border accent rectangles anywhere.
 */
export class RangeHud {
  private readonly hudRoot: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly callbacks: RangeHudCallbacks;

  private loadout: WeaponLoadout;
  private previewLoadout: WeaponLoadout | null = null;
  private settings: PlayerSettings;
  private equippedKnifeId: WeaponId = 'knife_karambit';
  private lastEquippedFirearmId: WeaponId = 'm4_cqb';

  // Shell & Overlay State
  private shellOpen = false;
  private shellTab: ShellTabId = 'play';
  private gunsmithOpenedMidMatch = false;
  private activeGunsmithSlot: GunsmithSlotCategory = 'weapon';
  private selectedMode: 'ffa' | 'tdm' = 'ffa';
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
  private latestMatchSnap: MatchHudSnapshot | null = null;

  // In-Game HUD Elements
  private hudLayerEl!: HTMLElement;
  private radarCanvas!: HTMLCanvasElement;
  private radarCtx!: CanvasRenderingContext2D;
  private sectorFloorEl!: HTMLElement;
  private sectorNameEl!: HTMLElement;
  private compassTapeEl!: HTMLElement;
  private compassHeadingEl!: HTMLElement;
  private matchClockEl!: HTMLElement;
  private phaseToastEl!: HTMLElement;
  private killfeedEl!: HTMLElement;
  private perfStripEl!: HTMLElement;
  private scoreBarsEl!: HTMLElement;
  private avatarSlotEl!: HTMLElement;
  private stanceTagEl!: HTMLElement;
  private hpNumEl!: HTMLElement;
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

  // Shell & Modal Elements
  private shellEl!: HTMLElement;
  private brandSubEl!: HTMLElement;
  private topNavEl!: HTMLElement;
  private shellContentEl!: HTMLElement;
  private scoreboardEl!: HTMLElement;
  private scoreboardInnerEl!: HTMLElement;
  private pauseEl!: HTMLElement;
  private victoryEl!: HTMLElement;
  private victoryInnerEl!: HTMLElement;
  private loadingEl!: HTMLElement;
  private loadingTitleEl!: HTMLElement;
  private loadingSubEl!: HTMLElement;
  private readonly gsCalloutPins = new Map<'optic' | 'barrel' | 'grip' | 'camo', HTMLButtonElement>();

  // Timers & Diffing Caches (zero DOM thrashing per frame)
  private hitmarkerTimer = 0;
  private phaseToastTimer = 0;
  private lastPhaseBannerText = '';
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
    this.loadout = {
      camo: 'matte_black',
      reticleColor: 'red',
      ...initialLoadout,
    };
    if (!isMeleeWeapon(initialLoadout.weaponId)) {
      this.lastEquippedFirearmId = initialLoadout.weaponId;
    }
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

  // =========================================================================
  // DOM CONSTRUCTION
  // =========================================================================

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

        <!-- Top-Left: COD Square Tactical Radar (dynamic rotating N indicator rendered on canvas!) -->
        <div class="hud-radar-cluster">
          <div class="hud-radar-frame">
            <canvas class="hud-radar-canvas" id="hud-radar-canvas" width="172" height="172"></canvas>
          </div>
          <div class="hud-sector-callout">
            <span class="hud-sector-floor" id="hud-sector-floor">1F</span>
            <span id="hud-sector-name">CENTRAL ATRIUM</span>
          </div>
        </div>

        <!-- Top-Center: Borderless COD/BF Scrolling Compass Tape -->
        <div class="hud-compass-cluster">
          <div class="hud-compass-viewport">
            <div class="hud-compass-tape" id="hud-compass-tape"></div>
          </div>
          <div class="hud-compass-caret"></div>
          <div class="hud-compass-heading" id="hud-compass-heading">N 000°</div>
          <div class="hud-match-clock" id="hud-match-clock">10:00</div>
          <div class="hud-phase-toast" id="hud-phase-toast"></div>
        </div>

        <!-- Top-Right: Floating Borderless CS2/COD Killfeed -->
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

        <!-- Bottom-Left: Live 3D Corner Operator Avatar + Borderless Health & Match Score Progress -->
        <div class="hud-bottom-left">
          <div class="hud-score-bars" id="hud-score-bars"></div>
          <div class="hud-hp-row">
            <div class="hud-stance-wrap">
              <div class="hud-avatar-slot" id="hud-avatar-slot"></div>
              <div class="hud-stance-tag" id="hud-stance-tag">STAND</div>
            </div>
            <div class="hud-hp-block">
              <div class="hud-hp-header">
                <div class="hud-hp-num" id="hud-hp-num">100</div>
                <div class="hud-streak-chip" id="hud-streak-chip"></div>
              </div>
              <div class="hud-hp-track">
                <div class="hud-hp-fill" id="hud-hp-fill"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- Bottom-Right: Borderless BF2042/COD Ammo & Keycap Strip -->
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
    this.phaseToastEl = this.hudRoot.querySelector('#hud-phase-toast')!;
    this.killfeedEl = this.hudRoot.querySelector('#hud-killfeed')!;
    this.perfStripEl = this.hudRoot.querySelector('#hud-perf-strip')!;
    this.scoreBarsEl = this.hudRoot.querySelector('#hud-score-bars')!;
    this.avatarSlotEl = this.hudRoot.querySelector('#hud-avatar-slot')!;
    this.stanceTagEl = this.hudRoot.querySelector('#hud-stance-tag')!;
    this.hpNumEl = this.hudRoot.querySelector('#hud-hp-num')!;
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
      this.callbacks.onRequestInstantRespawn?.();
      this.callbacks.onRequestLock();
    });
    this.btnDeathGunsmithEl.addEventListener('click', () => {
      this.openGunsmith(true);
    });

    // Populate continuous 1080-degree compass tape (0..1080 in 15-deg increments) so centering at deg+360 never clips!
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
    this.uiRoot.innerHTML = `
      <!-- Main Lobby / Dedicated 3D Gunsmith / Custom Lobby / Settings Shell -->
      <div class="fps-shell" id="fps-shell">
        <header class="fps-topbar">
          <div class="fps-brand-group">
            <div class="fps-brand-title">SUPERSTRIKE</div>
            <div class="fps-brand-sub" id="fps-brand-sub">${escapeHtml(MAP_CATALOG[this.currentMapId]?.name ?? 'KILLBOX // SECTOR-09')}</div>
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
          <button type="button" class="pause-btn primary" id="pause-resume">RESUME MATCH</button>
          <button type="button" class="pause-btn" id="pause-gunsmith">GUNSMITH [B]</button>
          <button type="button" class="pause-btn" id="pause-settings">SETTINGS</button>
          <button type="button" class="pause-btn danger" id="pause-lobby">LEAVE TO LOBBY</button>
        </div>
      </div>

      <!-- Match Victory Overlay -->
      <div class="fps-victory-overlay" id="fps-victory-overlay">
        <div class="victory-card" id="fps-victory-inner"></div>
      </div>

      <!-- Loading / Map Transition Overlay -->
      <div class="fps-loading-overlay" id="fps-loading-overlay">
        <div class="loading-title" id="fps-loading-title">DEPLOYING</div>
        <div class="loading-sub" id="fps-loading-sub">KILLBOX // SECTOR-09</div>
      </div>
    `;

    this.shellEl = this.uiRoot.querySelector('#fps-shell')!;
    this.brandSubEl = this.uiRoot.querySelector('#fps-brand-sub')!;
    this.topNavEl = this.uiRoot.querySelector('#fps-nav-tabs')!;
    this.shellContentEl = this.uiRoot.querySelector('#fps-shell-content')!;
    this.scoreboardEl = this.uiRoot.querySelector('#fps-scoreboard')!;
    this.scoreboardInnerEl = this.uiRoot.querySelector('#fps-scoreboard-inner')!;
    this.pauseEl = this.uiRoot.querySelector('#fps-pause-overlay')!;
    this.victoryEl = this.uiRoot.querySelector('#fps-victory-overlay')!;
    this.victoryInnerEl = this.uiRoot.querySelector('#fps-victory-inner')!;
    this.loadingEl = this.uiRoot.querySelector('#fps-loading-overlay')!;
    this.loadingTitleEl = this.uiRoot.querySelector('#fps-loading-title')!;
    this.loadingSubEl = this.uiRoot.querySelector('#fps-loading-sub')!;

    this.uiRoot.querySelector('#pause-resume')?.addEventListener('click', () => {
      this.setPauseMenuOpen(false);
      this.callbacks.onRequestLock();
    });
    this.uiRoot.querySelector('#pause-gunsmith')?.addEventListener('click', () => {
      this.pauseMenuOpen = false;
      this.pauseEl.classList.remove('open');
      this.openGunsmith(true);
    });
    this.uiRoot.querySelector('#pause-settings')?.addEventListener('click', () => {
      this.pauseMenuOpen = false;
      this.pauseEl.classList.remove('open');
      this.gunsmithOpenedMidMatch = true;
      this.openShellTab('settings');
    });
    this.uiRoot.querySelector('#pause-lobby')?.addEventListener('click', () => {
      this.pauseMenuOpen = false;
      this.pauseEl.classList.remove('open');
      this.gunsmithOpenedMidMatch = false;
      this.callbacks.onReturnToSandbox?.();
      this.openShellTab('play');
    });
  }

  // =========================================================================
  // SHELL NAVIGATION & STATE MANAGEMENT
  // =========================================================================

  private openShellTab(tab: ShellTabId): void {
    const wasGunsmith = this.shellOpen && this.shellTab === 'gunsmith';
    if (tab !== 'gunsmith') {
      this.gsCalloutPins.clear();
    }
    this.shellOpen = true;
    this.shellTab = tab;
    this.previewLoadout = null;
    this.callbacks.onPreviewLoadout?.(null);
    this.shellEl.classList.add('open');
    this.shellEl.classList.toggle('gunsmith-mode', tab === 'gunsmith');
    this.renderShell();
    this.callbacks.onDrawerToggle(true);
    const isGunsmith = tab === 'gunsmith';
    if (isGunsmith || wasGunsmith) {
      this.callbacks.onGunsmithStateChanged?.(
        isGunsmith,
        toShowcaseFocusSlot(this.activeGunsmithSlot),
      );
    }
  }

  public openGunsmith(midMatch = false): void {
    this.gunsmithOpenedMidMatch = midMatch;
    this.activeGunsmithSlot = 'weapon';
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
    this.previewLoadout = null;
    this.callbacks.onPreviewLoadout?.(null);
    if (wasMidMatch) {
      this.shellOpen = false;
      this.shellEl.classList.remove('open', 'gunsmith-mode');
      this.callbacks.onGunsmithStateChanged?.(false, 'overview');
      this.callbacks.onDrawerToggle(false);
      this.callbacks.onRequestLock();
    } else {
      this.openShellTab('play');
    }
  }

  private renderShell(): void {
    const tabs: Array<{ id: ShellTabId; label: string }> = this.gunsmithOpenedMidMatch
      ? [
          { id: 'gunsmith', label: 'GUNSMITH' },
          { id: 'settings', label: 'SETTINGS' },
        ]
      : [
          { id: 'play', label: 'PLAY' },
          { id: 'gunsmith', label: 'GUNSMITH' },
          { id: 'lobby', label: 'CUSTOM LOBBY' },
          { id: 'settings', label: 'SETTINGS' },
        ];

    this.topNavEl.innerHTML = tabs
      .map(
        (t) =>
          `<button type="button" class="fps-nav-tab ${this.shellTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`,
      )
      .join('');
    this.topNavEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.openShellTab(btn.dataset.tab as ShellTabId);
      });
    });

    const rightEl = this.uiRoot.querySelector('#fps-topbar-right')!;
    if (this.gunsmithOpenedMidMatch) {
      const resumeKey =
        this.shellTab === 'settings' ? 'ESC' : formatKeyCodeLabel(this.settings.keybinds.gunsmith);
      rightEl.innerHTML = `<button type="button" class="fps-back-match-btn" id="btn-back-to-match">RESUME MATCH [${escapeHtml(resumeKey)}]</button>`;
      rightEl.querySelector('#btn-back-to-match')?.addEventListener('click', () => {
        this.closeGunsmithAndResume();
      });
    } else {
      rightEl.innerHTML = '';
    }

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
    const pauseGsBtn = this.pauseEl?.querySelector('#pause-gunsmith');
    if (pauseGsBtn) pauseGsBtn.textContent = `GUNSMITH [${kGsRaw}]`;
  }

  // =========================================================================
  // PLAY LOBBY (ONLY FFA, TDM, AND CUSTOM LOBBY)
  // =========================================================================

  private syncTopbarMapName(mapId: MapId): void {
    const mapName = MAP_CATALOG[mapId]?.name ?? 'KILLBOX // SECTOR-09';
    if (this.brandSubEl) {
      this.brandSubEl.textContent = mapName;
    }
  }

  private renderPlayLobby(): void {
    const spec = WEAPONS[this.loadout.weaponId];
    const isKnife = isMeleeWeapon(this.loadout.weaponId);
    const opticName = isKnife ? 'TACTICAL BLADE' : OPTICS[this.loadout.optic].name;
    const camoName = WEAPON_CAMOS[this.loadout.camo ?? 'matte_black'].name;
    const showSquadPicker = this.selectedMode === 'tdm';
    const gsKey = escapeHtml(formatKeyCodeLabel(this.settings.keybinds.gunsmith));
    const mapMeta = MAP_CATALOG[this.currentMapId] ?? MAP_CATALOG.killbox_maze;
    const mapPres = getLobbyMapPresentation(this.currentMapId);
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

    this.shellContentEl.innerHTML = `
      <div class="lobby-body">
        <div class="lobby-hero-copy">
          <div class="lobby-map-tag" id="lobby-map-tag">${escapeHtml(mapPres.kicker)}</div>
          <h1 class="lobby-map-title" id="lobby-map-title">${escapeHtml(mapMeta.name)}</h1>
          <p class="lobby-map-desc" id="lobby-map-desc">${escapeHtml(mapPres.desc)}</p>
        </div>

        <div class="lobby-bottom-row">
          <div class="lobby-left-col">
            <div class="lobby-map-strip-label">ARENA SELECT // 4 CONTINUOUS-LOOP MAPS</div>
            <div class="lobby-map-strip" id="lobby-map-strip" role="group" aria-label="Arena Map Selector">
              ${mapTilesHtml}
            </div>

            <div class="playlist-strip">
              <button type="button" class="playlist-tile ${this.selectedMode === 'ffa' ? 'selected' : ''}" data-mode="ffa">
                <div>
                  <div class="playlist-kicker">10 PLAYERS · EVERY OPERATOR FOR THEMSELVES</div>
                  <div class="playlist-name">FREE-FOR-ALL</div>
                </div>
                <div class="playlist-meta">10 MIN · FIRST TO 50 KILLS · INSTANT RESPAWN</div>
              </button>

              <button type="button" class="playlist-tile ${this.selectedMode === 'tdm' ? 'selected' : ''}" data-mode="tdm">
                <div>
                  <div class="playlist-kicker">5V5 SQUAD COMBAT · CONTINUOUS FLOW</div>
                  <div class="playlist-name">TEAM DEATHMATCH</div>
                </div>
                <div class="playlist-meta">10 MIN · FIRST TO 85 KILLS · INSTANT RESPAWN</div>
              </button>

              <button type="button" class="playlist-tile" data-open-custom="1">
                <div>
                  <div class="playlist-kicker">WEBRTC P2P · SHAREABLE ROOM CODE</div>
                  <div class="playlist-name">CUSTOM LOBBY</div>
                </div>
                <div class="playlist-meta">HOST OR JOIN FFA / TDM WITH FRIENDS</div>
              </button>
            </div>
          </div>

          <div class="lobby-deploy-cluster">
            <button type="button" class="lobby-loadout-chip" id="btn-lobby-gunsmith">
              <div class="loadout-chip-meta">
                <div class="loadout-chip-title">${escapeHtml(spec.name)}</div>
                <div class="loadout-chip-sub">${escapeHtml(opticName)} · ${escapeHtml(camoName)}</div>
              </div>
              <div class="loadout-chip-cta">GUNSMITH [${gsKey}] →</div>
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
              <button type="button" class="deploy-cta-btn" id="btn-deploy-now">DEPLOY</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.shellContentEl.querySelectorAll<HTMLButtonElement>('#lobby-map-strip [data-map-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMapId = btn.dataset.mapId as MapId | undefined;
        if (!nextMapId || !MAP_CATALOG[nextMapId]) return;
        const changed = this.currentMapId !== nextMapId;
        this.currentMapId = nextMapId;
        this.syncTopbarMapName(nextMapId);
        this.renderPlayLobby();
        if (changed) {
          if (this.callbacks.onSelectLobbyMap) {
            this.callbacks.onSelectLobbyMap(nextMapId);
          } else {
            this.callbacks.onSelectMap?.(nextMapId, 0);
          }
        }
      });
    });
    this.shellContentEl.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMode = btn.dataset.mode === 'tdm' ? 'tdm' : 'ffa';
        this.renderPlayLobby();
      });
    });
    this.shellContentEl.querySelector('[data-open-custom]')?.addEventListener('click', () => {
      this.openShellTab('lobby');
    });
    this.shellContentEl.querySelector('#btn-lobby-gunsmith')?.addEventListener('click', () => {
      this.openGunsmith(false);
    });
    this.shellContentEl.querySelectorAll<HTMLButtonElement>('[data-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedSide = btn.dataset.side === 'defender' ? 'defender' : 'attacker';
        this.renderPlayLobby();
      });
    });
    this.shellContentEl.querySelector('#btn-deploy-now')?.addEventListener('click', () => {
      this.callbacks.onMainMenuPlay?.(this.selectedMode, this.currentMapId, this.selectedSide);
    });
  }

  // =========================================================================
  // DEDICATED 3D INTERACTIVE GUNSMITH (MWIII STYLE)
  // =========================================================================

  private compactSlotValue(slot: GunsmithSlotCategory, active: WeaponLoadout): string {
    const isKnife = isMeleeWeapon(active.weaponId);
    if (slot === 'weapon') {
      const firearmId = isKnife ? this.lastEquippedFirearmId : active.weaponId;
      const shortFirearm: Partial<Record<WeaponId, string>> = {
        awm_338: 'AWM .338',
        barrett_50: 'M82A1 .50',
        m249_saw: 'M249 SAW',
        deagle_50: 'DEAGLE .50',
        m870_breach: 'M870 TAC',
        super_shorty: 'SHORTY',
      };
      return shortFirearm[firearmId] ?? WEAPONS[firearmId].name;
    }
    if (slot === 'knife') {
      const knifeId = isKnife ? active.weaponId : this.equippedKnifeId;
      const shortMap: Partial<Record<WeaponId, string>> = {
        knife_karambit: 'KARAMBIT',
        knife_bayonet: 'M9 BAYO',
        knife_butterfly: 'BALISONG',
        knife_hatchet: 'TOMAHAWK',
      };
      return shortMap[knifeId] ?? WEAPONS[knifeId].name;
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
      red: 'CRIMSON',
      green: 'EMERALD',
      cyan: 'CYAN',
      amber: 'AMBER',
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
    const active = this.loadout;
    const allowed = this.getAllowedForActiveWeapon();
    const kKnife = escapeHtml(formatKeyCodeLabel(this.settings.keybinds.slotKnife));
    if (
      allowed.isMelee &&
      (this.activeGunsmithSlot === 'optic' ||
        this.activeGunsmithSlot === 'barrel' ||
        this.activeGunsmithSlot === 'grip' ||
        this.activeGunsmithSlot === 'reticle')
    ) {
      this.activeGunsmithSlot = 'knife';
    } else if (!allowed.hasUnderbarrelRail && this.activeGunsmithSlot === 'grip') {
      this.activeGunsmithSlot = 'weapon';
    }

    const slots: Array<{ id: GunsmithSlotCategory; key: string; val: string; disabled?: boolean }> = [
      { id: 'weapon', key: 'FIREARM', val: this.compactSlotValue('weapon', active) },
      { id: 'knife', key: `MELEE [${kKnife}]`, val: this.compactSlotValue('knife', active) },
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
      weapon: { label: 'FIREARMS (AR · SMG · SNIPER · LMG · SHOTGUN · PISTOL)', count: FIREARM_WEAPON_IDS.length },
      knife: { label: `TACTICAL KNIVES (SLOT ${kKnife})`, count: KNIFE_WEAPON_IDS.length },
      optic: { label: 'COMPATIBLE OPTICS', count: allowed.optics.length },
      barrel: { label: 'COMPATIBLE MUZZLES', count: allowed.barrels.length },
      grip: { label: 'COMPATIBLE UNDERBARRELS', count: allowed.grips.length },
      camo: { label: 'WEAPON FINISHES', count: CAMO_IDS.length },
      reticle: { label: 'RETICLE COLORS', count: RETICLE_IDS.length },
    };
    const meta = trayMeta[this.activeGunsmithSlot];

    this.shellContentEl.innerHTML = `
      <div class="gunsmith-body">
        <div class="gs-callout-layer" id="gs-callout-layer"></div>
        <div class="gunsmith-top-row">
          <div class="gs-stats-panel" id="gs-stats-panel"></div>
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

    // Create persistent clickable 3D callout pins (repositioned in-place per frame — zero DOM churn!)
    this.gsCalloutPins.clear();
    const calloutLayer = this.shellContentEl.querySelector<HTMLElement>('#gs-callout-layer');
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
        btn.addEventListener('click', () => {
          this.activeGunsmithSlot = p.slot;
          this.previewLoadout = null;
          this.callbacks.onPreviewLoadout?.(null);
          this.callbacks.onGunsmithStateChanged?.(true, toShowcaseFocusSlot(this.activeGunsmithSlot));
          this.renderGunsmithView();
        });
        calloutLayer.appendChild(btn);
        this.gsCalloutPins.set(p.slot, btn);
      }
    }

    this.renderGunsmithStatsPanel();
    this.renderGunsmithOptionsTray();

    const trayEl = this.shellContentEl.querySelector<HTMLElement>('#gs-option-tray');
    this.shellContentEl.querySelector('#gs-tray-prev')?.addEventListener('click', () => {
      trayEl?.scrollBy({ left: -340, behavior: 'smooth' });
    });
    this.shellContentEl.querySelector('#gs-tray-next')?.addEventListener('click', () => {
      trayEl?.scrollBy({ left: 340, behavior: 'smooth' });
    });

    this.shellContentEl.querySelectorAll<HTMLButtonElement>('[data-gs-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        this.activeGunsmithSlot = btn.dataset.gsSlot as GunsmithSlotCategory;
        this.previewLoadout = null;
        this.callbacks.onPreviewLoadout?.(null);
        this.callbacks.onGunsmithStateChanged?.(
          true,
          toShowcaseFocusSlot(this.activeGunsmithSlot),
        );
        this.renderGunsmithView();
      });
    });

    this.shellContentEl.querySelector('#btn-gs-deploy')?.addEventListener('click', () => {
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
    const minX = 448; // Stay cleanly right of the 304px stats panel even for wide 180px muzzle callout pills
    const maxX = Math.max(minX + 120, vw - 110);
    const minY = 112;
    const maxY = Math.max(minY + 120, vh - 238); // Stay cleanly above bottom option tray

    // Muzzle points LEFT (-X) on screen -> push barrel callout outward-left (-48, -26) so it NEVER collides with OPTIC!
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
      let x = Math.max(minX, Math.min(maxX, n.screenX + off[0]));
      let y = Math.max(minY, Math.min(maxY, n.screenY + off[1]));
      // Simple de-collision against already placed pins so callouts never stack
      for (let j = 0; j < placed.length; j++) {
        const prev = placed[j];
        if (Math.abs(x - prev.x) < 146 && Math.abs(y - prev.y) < 32) {
          y = Math.max(minY, Math.min(maxY, prev.y + (y >= prev.y ? 34 : -34)));
        }
      }
      placed.push({ slot: n.slot, x, y });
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
    const panel = this.shellContentEl.querySelector('#gs-stats-panel');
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
            <div class="gs-stat-base" style="width:${baseW}%"></div>
            ${delta !== 0 ? `<div class="gs-stat-delta ${deltaClass}" style="left:${deltaLeft}%;width:${deltaW}%"></div>` : ''}
          </div>
          <span class="gs-stat-num ${deltaClass}">${numText}</span>
        </div>`;
      })
      .join('');

    const hasRail = !isKnife && !(spec.allowedGrips.length === 1 && spec.allowedGrips[0] === 'none');
    const gripMeta = hasRail ? ` · ${escapeHtml(GRIPS[compareLoadout.grip].name)}` : '';
    const speedPct = Math.round(((spec.moveSpeedMult ?? 1.12) - 1) * 100);
    const kKnife = escapeHtml(formatKeyCodeLabel(this.settings.keybinds.slotKnife));
    const headerKicker = isKnife
      ? `MELEE SLOT [${kKnife}] · +${speedPct}% MOVE SPEED`
      : `${escapeHtml(spec.weaponClass.replace(/_/g, ' ').toUpperCase())} · ${spec.rpm} RPM · ${spec.magSize} RND`;
    const metaSubtitle = isKnife
      ? `SLASH ${spec.damageNear} · HEAVY ${spec.meleeHeavyDamage ?? 150} · ${(spec.meleeRangeM ?? 2.6).toFixed(1)}M · ${escapeHtml(WEAPON_CAMOS[compareLoadout.camo ?? 'matte_black'].name)}`
      : `${escapeHtml(OPTICS[compareLoadout.optic].name)} · ${escapeHtml(BARRELS[compareLoadout.barrel].name)}${gripMeta}`;

    panel.innerHTML = `
      <div class="gs-stats-header-row">
        <div class="gs-weapon-class">${headerKicker}</div>
        ${isPreviewing ? '<span class="gs-preview-badge">PREVIEWING</span>' : ''}
      </div>
      <div class="gs-weapon-name">${escapeHtml(spec.name)}</div>
      <div class="gs-weapon-meta">${metaSubtitle}</div>
      <div class="gs-stat-list">${rowsHtml}</div>
    `;
  }

  private renderGunsmithOptionsTray(): void {
    const tray = this.shellContentEl.querySelector('#gs-option-tray');
    if (!tray) return;

    const slot = this.activeGunsmithSlot;
    const allowed = this.getAllowedForActiveWeapon();
    let html = '';

    if (slot === 'weapon') {
      html = FIREARM_WEAPON_IDS.map((wid) => {
        const w = WEAPONS[wid];
        const eq = this.loadout.weaponId === wid;
        const classTag = w.weaponClass.replace(/_/g, ' ').toUpperCase();
        return `
          <button type="button" class="gs-option-card ${eq ? 'equipped' : ''}" data-val="${wid}">
            <span class="gs-opt-kicker">${classTag} · ${w.rpm} RPM</span>
            <span class="gs-opt-name">${escapeHtml(w.name)}</span>
            <span class="gs-opt-desc">DMG ${w.damageNear} · MAG ${w.magSize}${w.isBoltAction ? ' · BOLT' : ''}</span>
          </button>`;
      }).join('');
    } else if (slot === 'knife') {
      html = KNIFE_WEAPON_IDS.map((wid) => {
        const w = WEAPONS[wid];
        const eq = this.loadout.weaponId === wid || (!isMeleeWeapon(this.loadout.weaponId) && this.equippedKnifeId === wid);
        const speedPct = Math.round(((w.moveSpeedMult ?? 1.12) - 1) * 100);
        return `
          <button type="button" class="gs-option-card ${eq ? 'equipped' : ''}" data-val="${wid}">
            <span class="gs-opt-kicker">MELEE · +${speedPct}% SPEED</span>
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
            <span class="gs-opt-kicker">${zoomTag}</span>
            <span class="gs-opt-name">${escapeHtml(o.name)}</span>
            <span class="gs-opt-desc">${o.reticleStyle.replace(/_/g, ' ').toUpperCase()} RETICLE</span>
          </button>`;
      }).join('');
    } else if (slot === 'barrel') {
      html = allowed.barrels.map((bid) => {
        const b = BARRELS[bid];
        const eq = this.loadout.barrel === bid;
        return `
          <button type="button" class="gs-option-card ${eq ? 'equipped' : ''}" data-val="${bid}">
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
            <div class="gs-swatch-bar" style="background:linear-gradient(120deg, ${c.swatchHex} 0%, ${accCss} 100%);"></div>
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
            <div class="gs-swatch-bar" style="background:${r.hex};box-shadow:0 0 12px ${r.hex}66;"></div>
            <span class="gs-opt-name">${escapeHtml(r.name)}</span>
            <span class="gs-opt-desc">ILLUMINATED OPTIC DOT</span>
          </button>`;
      }).join('');
    }

    tray.innerHTML = html;

    // Auto-scroll active equipped option card smoothly into view (prevents hidden active selection!)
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
        const cand = buildCandidate(val);
        this.previewLoadout = cand;
        this.renderGunsmithStatsPanel();
        this.callbacks.onPreviewLoadout?.({ ...cand });
      });
      btn.addEventListener('mouseleave', () => {
        this.previewLoadout = null;
        this.renderGunsmithStatsPanel();
        this.callbacks.onPreviewLoadout?.(null);
      });
      btn.addEventListener('click', () => {
        const next = buildCandidate(val);
        this.loadout = next;
        if (isMeleeWeapon(next.weaponId)) {
          this.equippedKnifeId = next.weaponId;
        } else {
          this.lastEquippedFirearmId = next.weaponId;
        }
        this.previewLoadout = null;
        this.callbacks.onPreviewLoadout?.(null);
        this.callbacks.onSelectLoadout({ ...next });
        this.renderGunsmithView();
      });
    });
  }

  // =========================================================================
  // CUSTOM P2P LOBBY (STRICTLY FFA / TDM)
  // =========================================================================

  private renderCustomLobbyView(): void {
    const snap = this.p2pSnap;
    const connected = Boolean(snap?.connected);
    const isHost = Boolean(snap?.isHost);
    const mode = snap?.config.mode === 'tdm' ? 'tdm' : 'ffa';
    const activeMapId: MapId =
      connected && snap?.config.mapId && MAP_CATALOG[snap.config.mapId]
        ? snap.config.mapId
        : this.currentMapId;
    const activeMapName = MAP_CATALOG[activeMapId]?.name ?? 'KILLBOX // SECTOR-09';
    const canPickMap = !connected || isHost;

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
        <div class="p2p-map-strip" id="p2p-map-strip" role="group" aria-label="Custom Lobby Map Selector">
          ${p2pMapTilesHtml}
        </div>
      </div>
    `;

    let bodyHtml = '';
    if (!connected) {
      bodyHtml = `
        ${mapPickerHtml}
        <div class="p2p-row">
          <button type="button" class="deploy-cta-btn" id="p2p-create" style="font-size:18px;padding:11px 28px;">CREATE ROOM</button>
          <input type="text" class="fps-input" id="p2p-code-input" placeholder="ROOM CODE" value="${escapeHtml(this.p2pJoinCodeInput)}" maxlength="12" />
          <button type="button" class="pause-btn" id="p2p-join" style="padding:10px 22px;font-size:15px;">JOIN ROOM</button>
        </div>
        <div class="p2p-row">
          <span class="setting-label" style="font-size:13px;color:var(--fps-muted);">TRANSPORT:</span>
          <button type="button" class="fps-toggle-btn ${this.p2pTransport === 'nostr' ? 'on' : ''}" data-tr="nostr">NOSTR P2P</button>
          <button type="button" class="fps-toggle-btn ${this.p2pTransport === 'local_webrtc' ? 'on' : ''}" data-tr="local_webrtc">LOCAL WEBRTC</button>
        </div>
      `;
    } else {
      const members = snap!.members;
      bodyHtml = `
        ${mapPickerHtml}
        <div class="p2p-row" style="justify-content:space-between;">
          <div>
            <div class="gs-weapon-class">ROOM CODE · ${isHost ? 'HOST' : 'CLIENT'}</div>
            <div class="gs-weapon-name">${escapeHtml(snap!.roomCode ?? '')}</div>
          </div>
          <div class="p2p-row" style="margin:0;">
            ${
              isHost
                ? `<button type="button" class="fps-toggle-btn ${mode === 'ffa' ? 'on' : ''}" data-p2p-mode="ffa">FREE-FOR-ALL</button>
                   <button type="button" class="fps-toggle-btn ${mode === 'tdm' ? 'on' : ''}" data-p2p-mode="tdm">TEAM DEATHMATCH</button>
                   <button type="button" class="fps-toggle-btn ${snap!.config.fillWithBots ? 'on' : ''}" id="p2p-fill-bots">BOTS: ${snap!.config.fillWithBots ? 'ON' : 'OFF'}</button>
                   <button type="button" class="deploy-cta-btn" id="p2p-launch" style="font-size:18px;padding:10px 28px;">LAUNCH MATCH</button>`
                : ''
            }
            ${mode === 'tdm' ? `<button type="button" class="fps-toggle-btn" id="p2p-swap-team">SWAP SQUAD</button>` : ''}
            <button type="button" class="pause-btn danger" id="p2p-leave" style="padding:9px 18px;font-size:14px;">LEAVE</button>
          </div>
        </div>
        <table class="p2p-member-table">
          <thead>
            <tr><th>CALLSIGN</th><th>ROLE</th><th>SQUAD</th><th>PING</th></tr>
          </thead>
          <tbody>
            ${members
              .map(
                (m) => `
              <tr>
                <td>${escapeHtml(m.callsign)}${m.peerId === snap!.localPeerId ? ' (YOU)' : ''}</td>
                <td>${m.isHost ? 'HOST' : 'PEER'}</td>
                <td>${mode === 'ffa' ? 'FREE-FOR-ALL' : m.team === 'attacker' ? 'BLUE' : 'RED'}</td>
                <td>${Math.round(m.rttMs)} ms</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    this.shellContentEl.innerHTML = `
      <div class="fps-modal-panel">
        <div class="sb-header">
          <div>
            <div class="sb-title">CUSTOM P2P LOBBY</div>
            <div class="sb-subtitle" id="p2p-map-subtitle">${escapeHtml(activeMapName)} · SERVERLESS WEBRTC</div>
          </div>
          ${!this.gunsmithOpenedMidMatch ? `<button type="button" class="fps-toggle-btn" id="btn-panel-back-lobby">&larr; BACK TO LOBBY</button>` : ''}
        </div>
        ${bodyHtml}
      </div>
    `;

    this.shellContentEl.querySelector('#btn-panel-back-lobby')?.addEventListener('click', () => {
      this.openShellTab('play');
    });

    this.shellContentEl.querySelectorAll<HTMLButtonElement>('#p2p-map-strip [data-p2p-map-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!canPickMap) return;
        const nextMapId = btn.dataset.p2pMapId as MapId | undefined;
        if (!nextMapId || !MAP_CATALOG[nextMapId]) return;
        const changed = this.currentMapId !== nextMapId;
        this.currentMapId = nextMapId;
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

    const codeInput = this.shellContentEl.querySelector<HTMLInputElement>('#p2p-code-input');
    codeInput?.addEventListener('input', () => {
      this.p2pJoinCodeInput = codeInput.value.toUpperCase();
    });
    this.shellContentEl.querySelector('#p2p-create')?.addEventListener('click', () => {
      this.callbacks.onP2pCreateRoom?.(this.p2pTransport, this.currentMapId);
    });
    this.shellContentEl.querySelector('#p2p-join')?.addEventListener('click', () => {
      const code = this.p2pJoinCodeInput.trim();
      if (code) this.callbacks.onP2pJoinRoom?.(code, this.p2pTransport);
    });
    this.shellContentEl.querySelectorAll<HTMLButtonElement>('[data-tr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.p2pTransport = btn.dataset.tr as P2pTransportMode;
        this.renderCustomLobbyView();
      });
    });
    this.shellContentEl.querySelectorAll<HTMLButtonElement>('[data-p2p-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onP2pUpdateConfig?.({
          mode: btn.dataset.p2pMode === 'tdm' ? 'tdm' : 'ffa',
          mapId: activeMapId,
        });
      });
    });
    this.shellContentEl.querySelector('#p2p-fill-bots')?.addEventListener('click', () => {
      this.callbacks.onP2pUpdateConfig?.({ fillWithBots: !snap?.config.fillWithBots });
    });
    this.shellContentEl.querySelector('#p2p-swap-team')?.addEventListener('click', () => {
      this.callbacks.onP2pToggleTeam?.();
    });
    this.shellContentEl.querySelector('#p2p-launch')?.addEventListener('click', () => {
      this.callbacks.onP2pLaunchMatch?.();
    });
    this.shellContentEl.querySelector('#p2p-leave')?.addEventListener('click', () => {
      this.callbacks.onP2pLeaveRoom?.();
    });
  }

  // =========================================================================
  // SETTINGS VIEW
  // =========================================================================

  private renderSettingsView(): void {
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
              <span class="setting-label">LEAN MODE (${escapeHtml(formatKeyCodeLabel(s.keybinds.leanLeft))} / ${escapeHtml(formatKeyCodeLabel(s.keybinds.leanRight))})</span>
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
              <span class="setting-label">SHOW FPS / DRAW CALLS</span>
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
          <span class="settings-fixed-chip"><span class="hud-keycap">SCROLL</span>VARIABLE SCOPE ZOOM (LPVO / SNIPER)</span>
          <span class="settings-fixed-chip"><span class="hud-keycap">LMB / RMB</span>FIRE (OR KNIFE SLASH / HEAVY) · ADS</span>
          <span class="settings-fixed-chip"><span class="hud-keycap">ESC</span>PAUSE MENU / BACK</span>
        </div>
      `;
    }

    this.shellContentEl.innerHTML = `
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
          <button type="button" class="panel-subtab ${this.settingsTab === 'display' ? 'active' : ''}" data-stab="display">DISPLAY & AUDIO</button>
          <button type="button" class="panel-subtab ${this.settingsTab === 'keybinds' ? 'active' : ''}" data-stab="keybinds">KEYBINDS</button>
        </div>
        ${bodyHtml}
      </div>
    `;

    this.shellContentEl.querySelector('#btn-panel-back-lobby')?.addEventListener('click', () => {
      this.capturingKeybindAction = null;
      this.openShellTab('play');
    });

    this.shellContentEl.querySelectorAll<HTMLButtonElement>('[data-stab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.capturingKeybindAction = null;
        this.settingsTab = btn.dataset.stab as SettingsTabId;
        this.renderSettingsView();
      });
    });

    this.shellContentEl.querySelectorAll<HTMLInputElement>('[data-sens-scale]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const scale = Math.max(0.25, Math.min(4.0, parseFloat(inp.value) || 1.0));
        const radPerPx = Math.max(0.0005, Math.min(0.01, scale * BASE_HIP_RAD_PER_PX));
        this.settings = { ...this.settings, hipSensitivity: radPerPx };
        this.callbacks.onChangeSettings({ ...this.settings, keybinds: { ...this.settings.keybinds } });
        const valEl = inp.parentElement?.querySelector('.setting-value');
        if (valEl) valEl.textContent = scale.toFixed(2);
      });
    });

    this.shellContentEl.querySelectorAll<HTMLInputElement>('[data-num]').forEach((inp) => {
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

    this.shellContentEl.querySelectorAll<HTMLButtonElement>('[data-bool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.bool as keyof PlayerSettings;
        this.settings = { ...this.settings, [key]: !this.settings[key] };
        this.callbacks.onChangeSettings({ ...this.settings, keybinds: { ...this.settings.keybinds } });
        this.renderSettingsView();
      });
    });

    this.shellContentEl.querySelectorAll<HTMLButtonElement>('[data-kb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.capturingKeybindAction = btn.dataset.kb as KeybindAction;
        this.renderSettingsView();
      });
    });

    this.shellContentEl.querySelector('#btn-reset-settings')?.addEventListener('click', () => {
      this.capturingKeybindAction = null;
      this.settings = cloneDefaultSettings();
      this.callbacks.onChangeSettings({ ...this.settings, keybinds: { ...this.settings.keybinds } });
      this.syncDynamicHudKeycaps();
      this.renderSettingsView();
    });
  }

  // =========================================================================
  // GLOBAL HOTKEYS (GUNSMITH, SCOREBOARD, ESC = PAUSE / BACK)
  // =========================================================================

  private handleWindowKeyDown(e: KeyboardEvent): void {
    if (this.capturingKeybindAction) {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') {
        const targetAction = this.capturingKeybindAction;
        const oldCode = this.settings.keybinds[targetAction];
        const nextKeybinds = { ...this.settings.keybinds };
        // AAA keybind conflict resolution: auto-swap if another active action already uses e.code!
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
        this.callbacks.onChangeSettings({ ...this.settings, keybinds: { ...this.settings.keybinds } });
        this.syncDynamicHudKeycaps();
      }
      this.capturingKeybindAction = null;
      this.renderSettingsView();
      return;
    }

    const activeTag = (document.activeElement?.tagName ?? '').toLowerCase();
    if (activeTag === 'input' || activeTag === 'textarea') return;

    const scoreboardKey = this.settings.keybinds.scoreboard;
    if (e.code === scoreboardKey && !this.shellOpen && !this.pauseMenuOpen) {
      e.preventDefault();
      if (!this.scoreboardOpen) {
        this.setScoreboardOpen(true);
      }
      return;
    }

    if (e.repeat) return;

    if (e.code === this.settings.keybinds.gunsmith) {
      e.preventDefault();
      if (this.shellOpen && this.shellTab === 'gunsmith') {
        this.closeGunsmithAndResume();
      } else if (this.shellOpen) {
        this.openGunsmith(this.gunsmithOpenedMidMatch);
      } else if (!this.victoryEl.classList.contains('open')) {
        this.openGunsmith(true);
      }
      return;
    }

    if (e.code === this.settings.keybinds.p2pLobby) {
      e.preventDefault();
      if (this.shellOpen && this.shellTab === 'lobby') {
        if (this.gunsmithOpenedMidMatch) {
          this.closeGunsmithAndResume();
        } else {
          this.openShellTab('play');
        }
      } else if (!this.victoryEl.classList.contains('open')) {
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
        this.closeGunsmithAndResume();
      } else if (this.shellOpen && this.gunsmithOpenedMidMatch) {
        e.preventDefault();
        this.closeGunsmithAndResume();
      } else if (this.shellOpen && this.shellTab !== 'play') {
        e.preventDefault();
        this.openShellTab('play');
      } else if (this.pauseMenuOpen) {
        e.preventDefault();
        this.setPauseMenuOpen(false);
        this.callbacks.onRequestLock();
      } else if (!this.shellOpen && !this.victoryEl.classList.contains('open')) {
        e.preventDefault();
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

  // =========================================================================
  // PUBLIC API (BACKWARD-COMPATIBLE + V2 EXTENSIONS)
  // =========================================================================

  public syncLoadout(loadout: WeaponLoadout): void {
    this.loadout = {
      camo: this.loadout.camo ?? 'matte_black',
      reticleColor: this.loadout.reticleColor ?? 'red',
      ...loadout,
    };
    if (isMeleeWeapon(loadout.weaponId)) {
      this.equippedKnifeId = loadout.weaponId;
    } else {
      this.lastEquippedFirearmId = loadout.weaponId;
    }
    if (this.shellOpen) {
      if (this.shellTab === 'gunsmith') this.renderGunsmithView();
      else if (this.shellTab === 'play') this.renderPlayLobby();
    }
  }

  public syncSettings(next: PlayerSettings): void {
    this.settings = { ...next, keybinds: { ...next.keybinds } };
    this.syncDynamicHudKeycaps();
    if (this.shellOpen && this.shellTab === 'settings') {
      this.renderSettingsView();
    }
  }

  public syncOperatorSelection(sel: OperatorSelectionState): void {
    this.equippedKnifeId = sel.knifeLoadout.weaponId;
    if (!isMeleeWeapon(sel.primaryLoadout.weaponId)) {
      this.lastEquippedFirearmId = sel.primaryLoadout.weaponId;
    }
  }

  public syncP2pSnapshot(snap: P2pSessionSnapshot): void {
    this.p2pSnap = snap;
    if (this.shellOpen && this.shellTab === 'lobby') {
      this.renderCustomLobbyView();
    }
  }

  public syncMapSelection(mapId: MapId, _sitePairIndex = 0): void {
    this.currentMapId = mapId;
    if (this.loadingLobbyMapId === mapId) {
      this.loadingLobbyMapId = null;
    }
    this.syncTopbarMapName(mapId);
    if (this.shellOpen) {
      if (this.shellTab === 'play') {
        this.renderPlayLobby();
      } else if (this.shellTab === 'lobby') {
        this.renderCustomLobbyView();
      }
    }
  }

  public setLobbyMapLoading(mapId: MapId | null): void {
    if (this.loadingLobbyMapId === mapId) return;
    this.loadingLobbyMapId = mapId;
    if (this.shellOpen && this.shellTab === 'play') {
      this.renderPlayLobby();
    }
  }

  public clearDamageArcs(): void {
    while (this.damageArcs.length > 0) {
      const arc = this.damageArcs.pop();
      arc?.el.remove();
    }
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
      if (wasGunsmith) {
        this.callbacks.onGunsmithStateChanged?.(false, 'overview');
      }
      this.callbacks.onDrawerToggle(false);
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
      (this.shellOpen && (this.shellTab === 'settings' || this.shellTab === 'lobby'))
    );
  }

  public setLaunchLoading(loading: boolean, mapId?: MapId): void {
    const resolvedId = mapId ?? this.currentMapId;
    const mapName = MAP_CATALOG[resolvedId]?.name ?? 'KILLBOX // SECTOR-09';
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
    this.previewLoadout = null;
    this.callbacks.onPreviewLoadout?.(null);
    this.shellEl.classList.remove('open', 'gunsmith-mode');
    this.pauseEl.classList.remove('open');
    this.scoreboardEl.classList.remove('open');
    this.hudLayerEl.classList.remove('is-scoreboard-open');
    this.victoryEl.classList.remove('open');
    if (wasGunsmith) {
      this.callbacks.onGunsmithStateChanged?.(false, 'overview');
    }
    this.callbacks.onDrawerToggle(false);
  }

  public setPauseMenuOpen(open: boolean): void {
    this.pauseMenuOpen = open;
    this.pauseEl.classList.toggle('open', open);
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setSettingsOpen(open: boolean, tab?: SettingsTabId): void {
    if (tab) this.settingsTab = tab;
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
    // Kept for debug API compatibility
  }

  public setDrawerOpen(open: boolean): void {
    if (open) this.openGunsmith(true);
    else if (this.isGunsmithOpen()) this.closeGunsmithAndResume();
  }

  public setOperatorSelectOpen(_open: boolean): void {
    // V2 skips operator select wall
  }

  public setP2pLobbyOpen(open: boolean): void {
    if (open) this.openShellTab('lobby');
    else if (this.shellOpen && this.shellTab === 'lobby') this.setMainMenuOpen(false);
  }

  public isDrawerOpen(): boolean {
    return this.isGunsmithOpen();
  }

  public isAnyModalOpen(): boolean {
    return this.shellOpen || this.pauseMenuOpen || this.loadingEl.classList.contains('open');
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
    // Subtle no-op or light prompt in TDM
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

  // =========================================================================
  // PER-FRAME HUD UPDATE (ZERO-THRASH DIFFING)
  // =========================================================================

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

    // Hide live HUD completely when main shell or Gunsmith is open
    const showLiveHud = !this.shellOpen && match?.phase !== 'match_victory';
    this.hudLayerEl.style.display = showLiveHud ? 'block' : 'none';

    if (match?.phase === 'match_victory') {
      this.renderVictoryOverlay(match);
    } else if (this.victoryEl.classList.contains('open')) {
      this.victoryEl.classList.remove('open');
      this.lastVictoryHash = '';
    }

    if (!showLiveHud) return;

    // 1. Hitmarker & directional damage arc decay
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

    // 2. Compass scrolling tape (right-handed yaw: 0 = North, negative yaw turns right toward East)
    let deg = ((-fps.yawRad * 180) / Math.PI) % 360;
    if (deg < 0) deg += 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const card = dirs[Math.round(deg / 45) % 8];
    this.compassHeadingEl.textContent = `${card} ${Math.round(deg).toString().padStart(3, '0')}°`;
    const offsetDeg = deg + 360; // center inside 0..1080 strip (N=360°, E=450°, S=540°, W=630°)
    const px = 170 - (offsetDeg / 15) * COMPASS_TICK_PX - COMPASS_TICK_PX * 0.5;
    this.compassTapeEl.style.transform = `translate3d(${px.toFixed(1)}px, 0, 0)`;

    // 3. Sector callout & match clock
    if (m4) {
      this.sectorFloorEl.textContent = m4.calloutFloor;
      this.sectorNameEl.textContent = m4.calloutName;
    }
    if (match) {
      this.matchClockEl.textContent =
        match.mode === 'sandbox' ? 'LIVE' : formatClock(match.phaseTimeRemainingSec);
      const banner = match.phaseBanner ?? '';
      if (banner && banner !== this.lastPhaseBannerText) {
        this.lastPhaseBannerText = banner;
        this.phaseToastEl.textContent = banner;
        this.phaseToastEl.classList.add('visible');
        this.phaseToastTimer = 3.2;
      }
    }
    if (this.phaseToastTimer > 0) {
      this.phaseToastTimer -= dt;
      if (this.phaseToastTimer <= 0) {
        this.phaseToastEl.classList.remove('visible');
      }
    }

    // 4. Health, Low-HP Vignette, Magnified Scope Vignette, Stance & Streak
    const localSlot = match?.roster.find((r) => r.isLocalPlayer);
    const hp = Math.max(0, Math.round(localSlot?.hp ?? 100));
    const maxHp = Math.max(1, Math.round(localSlot?.maxHp ?? 100));
    const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    const isDeadNow = Boolean(localSlot && !localSlot.alive) || hp <= 0;
    const critical = hp > 0 && hp <= 35;

    const wasDead = this.hudLayerEl.classList.contains('is-dead-hud');
    if (isDeadNow !== wasDead) {
      this.clearDamageArcs();
    }
    this.hudLayerEl.classList.toggle('is-dead-hud', isDeadNow);
    this.hudLayerEl.classList.toggle('is-scoreboard-open', this.scoreboardOpen);

    this.hpNumEl.textContent = String(hp);
    this.hpNumEl.classList.toggle('critical', critical);
    this.hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    this.hpFillEl.classList.toggle('critical', critical);
    const vignetteOp = isDeadNow ? 0.42 : hp < 55 ? ((55 - hp) / 55) * 0.85 : 0;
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

    // 5. Match Score Progress Bars (FFA vs TDM)
    if (match) {
      this.updateMatchScoreBars(match);
    }

    // 6. Ammo, Weapon Meta & Keycap Strip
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

    const activeSlot = m4?.operatorSelection.activeSlot ?? (weapon.isMeleeWeapon ? 'melee' : 'primary');
    this.slot1El.classList.toggle('active', activeSlot === 'primary');
    this.slot2El.classList.toggle('active', activeSlot === 'secondary');
    this.slot3El.classList.toggle('active', activeSlot === 'melee');
    const fragsLeft = explosives?.fragCount ?? m4?.gadgets.secondaryCharges ?? 2;
    const fragKey = escapeHtml(formatKeyCodeLabel(this.settings.keybinds.frag));
    this.slotFragEl.innerHTML = `<span class="hud-keycap">${fragKey}</span>FRAG ×${fragsLeft}`;

    // 7. Dynamic 4-Prong Crosshair (smoothly fades out during ADS)
    const hideXh = weapon.adsAlpha > 0.45 || isDeadNow;
    this.crosshairEl.style.opacity = hideXh ? '0' : (1 - weapon.adsAlpha * 2).toFixed(2);
    const spreadDeg = (weapon.spreadRad * 180) / Math.PI;
    const spreadGap = weapon.isMeleeWeapon
      ? 6
      : Math.round(
          7 + Math.min(28, spreadDeg * 3.8 + (fps.isSprinting ? 6 : 0) + (fps.isSliding ? 4 : 0)),
        );
    this.crosshairEl.style.setProperty('--xh-gap', `${spreadGap}px`);

    // 8. Center Prompt (Reload / Click to lock)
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

    // 9. Death / Instant Respawn Lower-Third Card
    const isDeadInMatch = Boolean(
      match && (match.mode === 'ffa' || match.mode === 'tdm') && localSlot && !localSlot.alive,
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

    // 10. Killfeed
    if (match) {
      this.updateKillfeed(match);
    }

    // 11. Friendly IFF Markers (TDM only)
    this.updateFriendlyIff(match?.mode === 'tdm' ? m4?.friendlyMarkers ?? [] : []);

    // 12. Tactical Radar (throttled ~20 Hz for zero CPU overhead)
    this.radarAccumSec += dt;
    if (this.radarAccumSec >= 0.05 && m4?.minimap) {
      this.radarAccumSec = 0;
      this.drawTacticalRadar(m4.minimap);
    }

    // 13. Optional Telemetry Strip (only shown when enabled in Settings -> Display & Audio)
    this.perfStripEl.classList.toggle('visible', this.settings.showPerformanceOverlay);
    if (telemetry && this.settings.showPerformanceOverlay) {
      this.perfStripEl.textContent = `${Math.round(telemetry.fps)} FPS · ${telemetry.drawCalls} DC`;
    }

    // 14. Live Scoreboard update while held
    if (this.scoreboardOpen && match) {
      this.renderScoreboard(match);
    }
  }

  private updateMatchScoreBars(match: MatchHudSnapshot): void {
    let html = '';
    let hash = '';

    if (match.mode === 'ffa') {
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
      if (match.mode === 'ffa') return 'enemy';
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
      // 1. Arena playable perimeter slab (respect exact map bounds: ±24m Killbox, ±26m Cargo, ±24m Helios, ±25m Mirage)
      let px0 = bp.perimeter[0];
      let pz0 = bp.perimeter[1];
      let px1 = bp.perimeter[2];
      let pz1 = bp.perimeter[3];
      if (mapId === 'killbox_maze' && mm.rooms.length > 0) {
        let maxRoomAbs = 0;
        for (let i = 0; i < mm.rooms.length; i++) {
          const r = mm.rooms[i];
          const a = Math.max(Math.abs(r.minX), Math.abs(r.maxX), Math.abs(r.minZ), Math.abs(r.maxZ));
          if (a > maxRoomAbs) maxRoomAbs = a;
        }
        if (maxRoomAbs > 1 && maxRoomAbs <= 20.5) {
          px0 = -20;
          pz0 = -20;
          px1 = 20;
          pz1 = 20;
        }
      }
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

    // 8. Player FOV cone & gold directional chevron at center
    ctx.fillStyle = 'rgba(245, 184, 61, 0.18)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, 34, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f5b83d';
    ctx.beginPath();
    ctx.moveTo(half, half - 6);
    ctx.lineTo(half + 4.5, half + 5);
    ctx.lineTo(half, half + 2.5);
    ctx.lineTo(half - 4.5, half + 5);
    ctx.closePath();
    ctx.fill();

    // 9. Dynamic Rotating True-North ('N') Badge gliding cleanly along square radar rim!
    // World North = (0, -1) -> radar vector (rx = sinY, fwd = cosY) -> screen (half + sinY*R, half - cosY*R)
    const maxAxis = Math.max(Math.abs(sinY), Math.abs(cosY)) || 1;
    const rimR = 76;
    const nx = Math.max(10, Math.min(size - 10, half + (sinY / maxAxis) * rimR));
    const ny = Math.max(10, Math.min(size - 10, half - (cosY / maxAxis) * rimR));
    ctx.fillStyle = 'rgba(8, 12, 18, 0.92)';
    ctx.strokeStyle = 'rgba(245, 184, 61, 0.85)';
    ctx.lineWidth = 1;
    ctx.fillRect(nx - 8, ny - 7, 16, 14);
    ctx.strokeRect(nx - 8, ny - 7, 16, 14);
    ctx.fillStyle = '#f5b83d';
    ctx.font = '800 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
  }

  // =========================================================================
  // SCOREBOARD & VICTORY SCREEN
  // =========================================================================

  private renderScoreboard(match: MatchHudSnapshot): void {
    const hash = `${match.mode}:${match.attackerScore}:${match.defenderScore}:${match.roster.map((r) => `${r.slotId}:${r.kills}:${r.deaths}:${r.alive}`).join(',')}`;
    if (hash === this.lastScoreboardHash) return;
    this.lastScoreboardHash = hash;

    const kd = (k: number, d: number): string => (d === 0 ? k.toFixed(2) : (k / d).toFixed(2));

    if (match.mode === 'ffa') {
      const sorted = [...match.roster].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
      this.scoreboardInnerEl.innerHTML = `
        <div class="sb-header">
          <div class="sb-title">FREE-FOR-ALL</div>
          <div class="sb-subtitle">FIRST TO ${match.ffaTargetKills} KILLS · ${formatClock(match.phaseTimeRemainingSec)}</div>
        </div>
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
      `;
    } else {
      const atk = match.roster.filter((r) => r.team === 'attacker').sort((a, b) => b.kills - a.kills);
      const def = match.roster.filter((r) => r.team === 'defender').sort((a, b) => b.kills - a.kills);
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
          <div class="sb-title">TEAM DEATHMATCH</div>
          <div class="sb-subtitle">FIRST TO ${match.tdmTargetKills} KILLS · ${formatClock(match.phaseTimeRemainingSec)}</div>
        </div>
        <div class="sb-team-grid">
          <div>
            <div class="sb-team-banner ally"><span>BLUE SQUAD</span><span>${match.attackerScore}</span></div>
            <table class="sb-table">
              <thead><tr><th>PLAYER</th><th class="num">K</th><th class="num">D</th><th class="num">K/D</th></tr></thead>
              <tbody>${renderTeamRows(atk)}</tbody>
            </table>
          </div>
          <div>
            <div class="sb-team-banner enemy"><span>RED SQUAD</span><span>${match.defenderScore}</span></div>
            <table class="sb-table">
              <thead><tr><th>PLAYER</th><th class="num">K</th><th class="num">D</th><th class="num">K/D</th></tr></thead>
              <tbody>${renderTeamRows(def)}</tbody>
            </table>
          </div>
        </div>
      `;
    }
  }

  private renderVictoryOverlay(match: MatchHudSnapshot): void {
    const hash = `${match.mode}:${match.matchWinner}:${match.ffaWinnerCallsign}:${match.attackerScore}:${match.defenderScore}`;
    if (hash === this.lastVictoryHash && this.victoryEl.classList.contains('open')) return;
    this.lastVictoryHash = hash;

    const local = match.roster.find((r) => r.isLocalPlayer);
    const localWon =
      match.mode === 'ffa'
        ? match.ffaWinnerCallsign === 'YOU'
        : match.matchWinner === match.localPlayerTeam;
    const kills = local?.kills ?? 0;
    const deaths = local?.deaths ?? 0;
    const kdVal = deaths === 0 ? kills.toFixed(2) : (kills / deaths).toFixed(2);
    const kicker =
      match.mode === 'ffa'
        ? `FREE-FOR-ALL WINNER: ${match.ffaWinnerCallsign ?? 'YOU'}`
        : `TEAM DEATHMATCH · FINAL SCORE ${match.attackerScore} - ${match.defenderScore}`;

    this.victoryInnerEl.innerHTML = `
      <div class="victory-kicker">${escapeHtml(kicker)}</div>
      <div class="victory-headline ${localWon ? '' : 'defeat'}">${localWon ? 'VICTORY' : 'DEFEAT'}</div>
      <div class="victory-stats-row">
        <div class="vstat-box"><div class="vstat-num">${kills}</div><div class="vstat-lbl">KILLS</div></div>
        <div class="vstat-box"><div class="vstat-num">${deaths}</div><div class="vstat-lbl">DEATHS</div></div>
        <div class="vstat-box"><div class="vstat-num">${kdVal}</div><div class="vstat-lbl">K / D</div></div>
        <div class="vstat-box"><div class="vstat-num">${match.localBestStreak}</div><div class="vstat-lbl">BEST STREAK</div></div>
      </div>
      <div class="victory-actions">
        <button type="button" class="deploy-cta-btn" id="vic-replay" style="font-size:18px;padding:12px 30px;">PLAY AGAIN</button>
        <button type="button" class="pause-btn" id="vic-gunsmith" style="padding:12px 22px;font-size:16px;">GUNSMITH</button>
        <button type="button" class="pause-btn" id="vic-lobby" style="padding:12px 22px;font-size:16px;">MAIN LOBBY</button>
      </div>
    `;

    this.victoryEl.classList.add('open');
    this.victoryInnerEl.querySelector('#vic-replay')?.addEventListener('click', () => {
      this.victoryEl.classList.remove('open');
      this.callbacks.onMainMenuPlay?.(
        match.mode === 'tdm' ? 'tdm' : 'ffa',
        this.currentMapId,
        this.selectedSide,
      );
    });
    this.victoryInnerEl.querySelector('#vic-gunsmith')?.addEventListener('click', () => {
      this.victoryEl.classList.remove('open');
      this.openGunsmith(false);
    });
    this.victoryInnerEl.querySelector('#vic-lobby')?.addEventListener('click', () => {
      this.victoryEl.classList.remove('open');
      this.callbacks.onReturnToSandbox?.();
      this.setMainMenuOpen(true);
    });
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.keydownHandler, true);
    window.removeEventListener('keyup', this.keyupHandler, true);
    this.hudRoot.innerHTML = '';
    this.uiRoot.innerHTML = '';
  }
}
