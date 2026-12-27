import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { InteriorLightSpec, TacticalLightingRig } from '../engine/lighting';
import type { RappelZone, VaultZone } from '../player/fpsController';
import type { TargetHitHandler } from '../weapons/weaponController';
import type { BlastableTarget } from '../destruction/explosives';
import type { HumanoidRagdoll } from '../destruction/ragdoll';
import type { TacticalOperatorRig } from '../operators/operatorRig';
import type { KillhouseWing } from './killhouseWing';
import type { PortalAcousticGraph } from '../audio/portalAudio';
import type { BombSiteZone } from '../intel/droneAndCameras';
import type { PropLodVisualHandle } from '../destruction/propAssetHelper';

export type MapId =
  | 'killbox_maze'
  | 'cargo_yard'
  | 'helios_vault'
  | 'sandstorm_souk'
  | 'firing_range'
  | 'suburban_compound'
  | 'embassy_vault'
  | 'mountain_chalet';

export interface SpawnPointSpec {
  id: string;
  label: string;
  team: 'attacker' | 'defender';
  position: Vector3;
  yawRad: number;
}

export interface BombSitePairSpec {
  id: string;
  label: string;
  floorLabel: string;
  siteA: {
    callout: string;
    floor: 'B1' | '1F' | '2F';
    center: Vector3;
    radiusM: number;
  };
  siteB: {
    callout: string;
    floor: 'B1' | '1F' | '2F';
    center: Vector3;
    radiusM: number;
  };
  defenderSpawns: SpawnPointSpec[];
}

export interface MapCctvFeedSpec {
  id: string;
  label: string;
  position: Vector3;
  lookTarget: Vector3;
}

export interface MapDroneVentSpec {
  id: string;
  label: string;
  exteriorPos: Vector3;
  interiorPos: Vector3;
  yawRad: number;
}

export interface MapMetadata {
  id: MapId;
  name: string;
  subtitle: string;
  floors: string[];
  sitePairs: Array<{ id: string; label: string; floorLabel: string }>;
  defaultCalloutCount: number;
  cctvCount: number;
  skyColor: [number, number, number, number];
  sunDirection: [number, number, number];
  sunColor: [number, number, number];
  sunIntensity: number;
  hemiIntensity: number;
}

export const MAP_CATALOG: Record<MapId, MapMetadata> = {
  killbox_maze: {
    id: 'killbox_maze',
    name: 'KILLBOX FACTORY',
    subtitle: 'Figure-8 Twin-Loop Foundry & Turbine Plant',
    floors: ['1F', '2F'],
    sitePairs: [{ id: 'kb_circuit_core', label: 'Turbine Hall & Figure-8 Loops', floorLabel: '1F / 2F' }],
    defaultCalloutCount: 14,
    cctvCount: 6,
    skyColor: [0.28, 0.40, 0.54, 1.0],
    sunDirection: [-0.46, -0.78, -0.42],
    sunColor: [1.0, 0.95, 0.88],
    sunIntensity: 3.35,
    hemiIntensity: 0.48,
  },
  cargo_yard: {
    id: 'cargo_yard',
    name: 'CARGO REFINERY',
    subtitle: '3-Track Container Canyons, Tank Farm & Drydock',
    floors: ['B1', '1F', '2F'],
    sitePairs: [{ id: 'cy_circuit_core', label: 'Customs Bay & Sunken Drydock', floorLabel: 'B1 / 1F / 2F' }],
    defaultCalloutCount: 11,
    cctvCount: 6,
    skyColor: [0.46, 0.64, 0.82, 1.0],
    sunDirection: [-0.52, -0.72, -0.46],
    sunColor: [1.0, 0.97, 0.90],
    sunIntensity: 3.45,
    hemiIntensity: 0.54,
  },
  helios_vault: {
    id: 'helios_vault',
    name: 'HELIOS METRO',
    subtitle: 'Subway Station, Marble Rotunda & Armored Vault',
    floors: ['B1', '1F', '2F'],
    sitePairs: [{ id: 'hv_circuit_core', label: 'Armored Gold Vault & Metro Tracks', floorLabel: 'B1 / 1F / 2F' }],
    defaultCalloutCount: 12,
    cctvCount: 6,
    skyColor: [0.24, 0.36, 0.50, 1.0],
    sunDirection: [0.34, -0.86, -0.38],
    sunColor: [0.95, 0.98, 1.0],
    sunIntensity: 2.95,
    hemiIntensity: 0.46,
  },
  sandstorm_souk: {
    id: 'sandstorm_souk',
    name: 'MIRAGE TUNNELS',
    subtitle: 'Kasbah Rooftops, Cloister & Aqueduct Cisterns',
    floors: ['B1', '1F', '2F'],
    sitePairs: [{ id: 'ss_circuit_core', label: 'Fountain Cloister & Subterranean Cisterns', floorLabel: 'B1 / 1F / 2F' }],
    defaultCalloutCount: 12,
    cctvCount: 6,
    skyColor: [0.84, 0.68, 0.48, 1.0],
    sunDirection: [-0.62, -0.58, -0.52],
    sunColor: [1.0, 0.88, 0.70],
    sunIntensity: 3.55,
    hemiIntensity: 0.56,
  },
  firing_range: {
    id: 'firing_range',
    name: 'FIRING RANGE',
    subtitle: 'Tactical Ballistics Bay & 2-Story Killhouse',
    floors: ['1F', '2F'],
    sitePairs: [{ id: 'kh_1f', label: '1F Breach Room & Darkroom', floorLabel: '1F' }],
    defaultCalloutCount: 6,
    cctvCount: 3,
    skyColor: [0.30, 0.39, 0.50, 1.0],
    sunDirection: [-0.45, -0.82, -0.35],
    sunColor: [1.0, 0.96, 0.89],
    sunIntensity: 1.85,
    hemiIntensity: 0.28,
  },
  suburban_compound: {
    id: 'suburban_compound',
    name: 'SUBURBAN COMPOUND',
    subtitle: '2-Story Residential Compound + Underground Armory',
    floors: ['B1', '1F', '2F'],
    sitePairs: [
      { id: '2f_dorms', label: '2F Master Bedroom & Kids Dorm', floorLabel: '2F' },
      { id: 'b1_laundry', label: 'B1 Laundry & Armory', floorLabel: 'B1' },
    ],
    defaultCalloutCount: 18,
    cctvCount: 6,
    skyColor: [0.42, 0.56, 0.74, 1.0],
    sunDirection: [-0.56, -0.58, -0.59],
    sunColor: [1.0, 0.95, 0.86],
    sunIntensity: 2.40,
    hemiIntensity: 0.46,
  },
  embassy_vault: {
    id: 'embassy_vault',
    name: 'EMBASSY VAULT',
    subtitle: 'Skylit Diplomatic Atrium + Underground Treasury Vault',
    floors: ['B1', '1F', '2F'],
    sitePairs: [
      { id: '2f_consul', label: '2F Consul Office & Meeting Room', floorLabel: '2F' },
      { id: 'b1_vault', label: 'B1 Main Vault & Server Room', floorLabel: 'B1' },
    ],
    defaultCalloutCount: 20,
    cctvCount: 6,
    skyColor: [0.42, 0.54, 0.68, 1.0],
    sunDirection: [0.54, -0.56, -0.62],
    sunColor: [1.0, 0.97, 0.92],
    sunIntensity: 2.35,
    hemiIntensity: 0.36,
  },
  mountain_chalet: {
    id: 'mountain_chalet',
    name: 'MOUNTAIN CHALET',
    subtitle: 'Alpine Timber Lodge + Snowmobile Garage Basement',
    floors: ['B1', '1F', '2F'],
    sitePairs: [
      { id: 'b1_garage', label: 'B1 Snowmobile Garage & Wine Cellar', floorLabel: 'B1' },
      { id: '2f_master', label: '2F Master Suite & Office Balcony', floorLabel: '2F' },
    ],
    defaultCalloutCount: 19,
    cctvCount: 6,
    skyColor: [0.46, 0.58, 0.72, 1.0],
    sunDirection: [-0.52, -0.70, 0.48],
    sunColor: [0.98, 0.95, 0.92],
    sunIntensity: 1.90,
    hemiIntensity: 0.40,
  },
};

export const TACTICAL_MAP_IDS: readonly MapId[] = [
  'killbox_maze',
  'cargo_yard',
  'helios_vault',
  'sandstorm_souk',
] as const;

export const ALL_MAP_IDS: readonly MapId[] = [
  'killbox_maze',
  'cargo_yard',
  'helios_vault',
  'sandstorm_souk',
  'firing_range',
  'suburban_compound',
  'embassy_vault',
  'mountain_chalet',
] as const;

export interface MapDummyEntry {
  id: string;
  distanceMeters: number;
  root: import('@babylonjs/core/Meshes/transformNode').TransformNode;
  headMesh: AbstractMesh;
  torsoMesh: AbstractMesh;
  limbMeshes: AbstractMesh[];
  operatorRig: TacticalOperatorRig | null;
  signMesh: AbstractMesh;
  statusBarMesh: AbstractMesh;
  statusBarMat: import('@babylonjs/core/Materials/standardMaterial').StandardMaterial;
  maxHp: number;
  hp: number;
  alive: boolean;
  respawnTimer: number;
  headWorldCenter: Vector3;
  torsoWorldCenter: Vector3;
  activeRagdoll: HumanoidRagdoll | null;
}

/**
 * Unified map world contract implemented by Firing Range AND all 3 multi-story CQB maps
 * (Suburban Compound, Embassy Vault, Mountain Chalet).
 */
export interface TacticalMapWorld {
  mapId: MapId;
  mapName: string;
  skyColor: Color4;
  sunDirection: Vector3;
  sunColor: Color3;
  sunIntensity: number;
  hemiIntensity: number;
  spawnFootPos: Vector3;
  spawnYawRad: number;
  attackerSpawns: SpawnPointSpec[];
  defenderSpawns: SpawnPointSpec[];
  droneSpawns: Array<{ pos: Vector3; yawRad: number }>;
  droneVents: MapDroneVentSpec[];
  sitePairs: BombSitePairSpec[];
  activeSitePairIndex: number;
  setActiveSitePair: (pairIndex: number) => BombSiteZone[];
  /** Firing Range calibration bullseye (or main breach focal target on tactical maps). */
  calibBullseyeWorld: Vector3;
  lightSpecs: InteriorLightSpec[];
  shadowCasters: AbstractMesh[];
  vaultZones: VaultZone[];
  getActiveVaultZones: () => VaultZone[];
  rappelZones: RappelZone[];
  dummies: MapDummyEntry[];
  operatorRigs: TacticalOperatorRig[];
  editedStaticProps: PropLodVisualHandle[];
  /** Shared destruction & Bomb Site subsystem (soft walls, barricades, hatches, vertical floors, glass, clutter, CCTVs, lights). */
  killhouse: KillhouseWing;
  acousticGraph: PortalAcousticGraph;
  mapCameras: MapCctvFeedSpec[];
  /** Static walkable/blocking meshes used to bake the Recast NavMesh V2 TileCache (excludes soft walls & barricades!). */
  navSourceMeshes: Mesh[];
  /** Waypoints per floor & site for M6 tactical AI anchors, roamers, and flank routes. */
  tacticalWaypoints: Array<{ id: string; floor: 'B1' | '1F' | '2F' | 'EXT'; role: 'anchor' | 'roam' | 'approach' | 'breach'; position: Vector3 }>;
  ragdolls: HumanoidRagdoll[];
  blastTargets: BlastableTarget[];
  hitHandler: TargetHitHandler;
  setBlastEliminationHandler: (cb: ((targetId: string, distanceM: number) => void) | null) => void;
  setDummyArmorHp: (hp: 100 | 110 | 125) => void;
  setAutoRespawnEnabled: (enabled: boolean) => void;
  setSandboxDummiesEnabled: (enabled: boolean) => void;
  setRangeDebugOverlaysVisible: (visible: boolean) => void;
  setKillcamVictimVisual: (targetId: string | null, showAlivePose: boolean) => void;
  bindShootableLights: (lightingRig: TacticalLightingRig) => void;
  resetForNewRound: () => void;
  update: (dt: number, cameraPos?: Vector3, hideForLobbyVista?: boolean) => void;
  flushThinInstances?: () => void;
  dispose: () => void;
}
