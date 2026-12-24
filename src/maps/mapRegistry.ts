import type { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { buildFiringRange } from './firingRange';
import { buildKillboxMazeMap } from './killboxMaze';
import { buildCargoYardMap } from './cargoYard';
import { buildHeliosVaultMap } from './heliosVault';
import { buildSandstormSoukMap } from './sandstormSouk';
import { buildSuburbanCompoundMap } from './suburbanCompound';
import { buildEmbassyVaultMap } from './embassyVault';
import { buildMountainChaletMap } from './mountainChalet';
import { MAP_CATALOG, type MapId, type TacticalMapWorld } from './mapTypes';

/**
 * Instantiates SUPERSTRIKE's 4 continuous-loop CQB maze arenas
 * (`killbox_maze`, `cargo_yard`, `helios_vault`, `sandstorm_souk`)
 * and supporting map environments under the unified `TacticalMapWorld` contract.
 */
export function buildMapById(
  scene: Scene,
  mapId: MapId,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  switch (mapId) {
    case 'killbox_maze':
      return buildKillboxMazeMap(scene, assetRegistry, initialSitePairIndex);
    case 'cargo_yard':
      return buildCargoYardMap(scene, assetRegistry, initialSitePairIndex);
    case 'helios_vault':
      return buildHeliosVaultMap(scene, assetRegistry, initialSitePairIndex);
    case 'sandstorm_souk':
      return buildSandstormSoukMap(scene, assetRegistry, initialSitePairIndex);
    case 'suburban_compound':
      return buildSuburbanCompoundMap(scene, assetRegistry, initialSitePairIndex);
    case 'embassy_vault':
      return buildEmbassyVaultMap(scene, assetRegistry, initialSitePairIndex);
    case 'mountain_chalet':
      return buildMountainChaletMap(scene, assetRegistry, initialSitePairIndex);
    case 'firing_range':
    default:
      return adaptFiringRangeToTacticalMap(scene, assetRegistry);
  }
}

function adaptFiringRangeToTacticalMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
): TacticalMapWorld {
  const range = buildFiringRange(scene, assetRegistry);
  const meta = MAP_CATALOG.firing_range;
  const navSourceMeshes: Mesh[] = scene.meshes.filter(
    (m): m is Mesh =>
      m.metadata?.isWorldCollider === true &&
      !m.metadata?.softWall &&
      !m.metadata?.barricade &&
      m.getTotalVertices() > 0,
  );

  const attackerSpawns = [
    {
      id: 'fr_spawn_atk_bay',
      label: 'FIRING BAY',
      team: 'attacker' as const,
      position: new Vector3(1.8, 0.02, -16.5),
      yawRad: -Math.PI * 0.25,
    },
  ];
  const defenderSpawns = [
    {
      id: 'fr_spawn_def_site_a',
      label: 'SITE A BREACH ROOM',
      team: 'defender' as const,
      position: new Vector3(10.2, 0.02, -21.5),
      yawRad: Math.PI * 0.5,
    },
  ];

  const sitePairs = [
    {
      id: 'kh_1f',
      label: '1F Breach Room & Darkroom Office',
      floorLabel: '1F',
      siteA: {
        callout: '1F · BREACH ROOM',
        floor: '1F' as const,
        center: range.killhouse.bombSites[0]?.center.clone() ?? new Vector3(11.8, 0, -22.8),
        radiusM: 2.9,
      },
      siteB: {
        callout: '1F · DARKROOM OFFICE',
        floor: '1F' as const,
        center: range.killhouse.bombSites[1]?.center.clone() ?? new Vector3(11.2, 0, -27.7),
        radiusM: 2.7,
      },
      defenderSpawns,
    },
  ];

  return {
    mapId: 'firing_range',
    mapName: meta.name,
    skyColor: new Color4(meta.skyColor[0], meta.skyColor[1], meta.skyColor[2], meta.skyColor[3]),
    sunDirection: new Vector3(meta.sunDirection[0], meta.sunDirection[1], meta.sunDirection[2]).normalize(),
    sunColor: new Color3(meta.sunColor[0], meta.sunColor[1], meta.sunColor[2]),
    sunIntensity: meta.sunIntensity,
    hemiIntensity: meta.hemiIntensity,
    spawnFootPos: range.spawnFootPos,
    spawnYawRad: range.spawnYawRad,
    attackerSpawns,
    defenderSpawns,
    droneSpawns: [{ pos: new Vector3(3.4, 0.14, -19.15), yawRad: -Math.PI * 0.5 }],
    droneVents: [
      {
        id: 'fr_vent_west',
        label: 'WEST ENTRY VENT',
        exteriorPos: new Vector3(3.4, 0.14, -19.15),
        interiorPos: new Vector3(6.2, 0.14, -19.15),
        yawRad: -Math.PI * 0.5,
      },
      {
        id: 'fr_vent_south',
        label: 'SOUTH SITE A VENT',
        exteriorPos: new Vector3(9.8, 0.14, -16.8),
        interiorPos: new Vector3(9.8, 0.14, -19.4),
        yawRad: 0,
      },
    ],
    sitePairs,
    activeSitePairIndex: 0,
    setActiveSitePair: () => range.killhouse.bombSites,
    calibBullseyeWorld: range.calibBullseyeWorld,
    lightSpecs: range.lightSpecs,
    shadowCasters: range.shadowCasters,
    vaultZones: range.vaultZones,
    getActiveVaultZones: range.getActiveVaultZones,
    rappelZones: range.rappelZones,
    dummies: range.dummies,
    operatorRigs: range.operatorRigs,
    editedStaticProps: range.editedStaticProps,
    killhouse: range.killhouse,
    acousticGraph: range.acousticGraph,
    mapCameras: range.mapCameras,
    navSourceMeshes,
    tacticalWaypoints: [
      { id: 'fr_wp_entry', floor: '1F', role: 'approach', position: new Vector3(6.5, 0, -21.0) },
      { id: 'fr_wp_site_a', floor: '1F', role: 'anchor', position: new Vector3(11.0, 0, -22.5) },
      { id: 'fr_wp_site_b', floor: '1F', role: 'anchor', position: new Vector3(11.0, 0, -27.5) },
      { id: 'fr_wp_2f', floor: '2F', role: 'roam', position: new Vector3(10.5, 3.15, -24.0) },
    ],
    ragdolls: range.ragdolls,
    blastTargets: range.blastTargets,
    hitHandler: range.hitHandler,
    setBlastEliminationHandler: range.setBlastEliminationHandler,
    setDummyArmorHp: range.setDummyArmorHp,
    setAutoRespawnEnabled: range.setAutoRespawnEnabled,
    setSandboxDummiesEnabled: (enabled: boolean) => {
      for (const d of range.dummies) {
        const show = enabled && d.alive;
        d.headMesh.setEnabled(show);
        d.headMesh.isPickable = show;
        d.torsoMesh.setEnabled(show);
        d.torsoMesh.isPickable = show;
        for (const lm of d.limbMeshes) {
          lm.setEnabled(show);
          lm.isPickable = show;
        }
        d.operatorRig?.setVisible(show);
        d.signMesh.setEnabled(enabled);
        d.statusBarMesh.setEnabled(false);
        if (!enabled && d.activeRagdoll) {
          d.activeRagdoll.setMeshesVisible(false);
        }
      }
    },
    setRangeDebugOverlaysVisible: range.setRangeDebugOverlaysVisible,
    setKillcamVictimVisual: range.setKillcamVictimVisual,
    bindShootableLights: (rig) => range.killhouse.bindShootableLights(rig),
    resetForNewRound: range.resetForNewRound,
    update: range.update,
    flushThinInstances: range.flushThinInstances,
    dispose: range.dispose,
  };
}
