import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * CARGO REFINERY — 104m x 76m 3-Track Maritime Container-Canyon Switchback,
 * 4-Silo Coastal Tank Farm & Recessed East Drydock Sump Basin
 *
 * Macro Topology (100% distinct from Killbox Factory, Helios Metro, and Mirage Tunnels):
 *  - Three true elevation tiers: B1 Sunken East Drydock Pit (y = -1.6m with wet standing rainwater,
 *    keel blocks & 3 gentle drive-in ramps), 1F Staggered Container Canyons + West 4-Silo Tank Farm
 *    (y = 0.0m), and 2F Z-Shaped Container-Top Catwalk Bridge (y = 3.2m) reached via 4 staircases.
 *  - Center 3-Track Maritime Switchback carved by double-stacked corrugated navy/rust/ochre/teal
 *    cargo containers, 5 shadowed overhead container-bridge underpasses, and a Customs X-Ray
 *    Inspection Warehouse with shatterable glass booths.
 *  - Bright coastal morning sun with volumetric marine sunbeams, rain-slick wet asphalt puddles,
 *    6 framed breachable plywood gates, 12 voxel covers, 12 dynamic Havok props, 20 pooled lights,
 *    6 flush CCTVs, 24 spawns, and 44 patrol waypoints.
 */
export function buildCargoYardMap(
  scene: Scene,
  assetRegistry: TacticalAssetRegistry | undefined,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'cargo_yard', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0012;
  scene.fogColor = new Color3(0.54, 0.65, 0.78);

  // Crisp bright coastal harbor morning sky
  b.addSkyBackdrop('#2e5378', '#6892b8', '#b8cfe0');
  b.configureVolumetricShafts(new Color3(1.0, 0.96, 0.88), 0.12);

  // =========================================================================
  // 1. MULTI-CHANNEL FORGED COASTAL REFINERY PBR PALETTE
  // =========================================================================
  const floorTarmac = b.forgeMaterial('cy_tarmac', 'wet_concrete_floor', {
    baseHex: '#4b525a',
    accentHex: '#272c33',
    seed: 201,
    normalStrength: 2.0,
    roughnessScale: 0.94,
    uvScale: 0.58,
    worldSurface: { macroBreakup: 0.74, creviceGrime: 0.30, wetPuddles: 0.48, topDust: 0.08 },
  });
  const floorDrydock = b.forgeMaterial('cy_drydock_fl', 'wet_concrete_floor', {
    baseHex: '#565d62',
    accentHex: '#262d32',
    seed: 207,
    normalStrength: 2.2,
    roughnessScale: 0.88,
    uvScale: 0.62,
    worldSurface: { macroBreakup: 0.68, creviceGrime: 0.42, wetPuddles: 0.66, topDust: 0.04 },
  });
  const wallConcrete = b.forgeMaterial('cy_conc', 'formwork_concrete', {
    baseHex: '#9299a0',
    accentHex: '#5b626b',
    seed: 213,
    normalStrength: 2.5,
    uvScale: 0.82,
    castShadow: true,
    worldSurface: { macroBreakup: 0.74, creviceGrime: 0.64, wetPuddles: 0.0, topDust: 0.28 },
  });
  const contNavy = b.forgeMaterial('cy_cont_navy', 'corrugated_steel', {
    baseHex: '#2e4e6e',
    accentHex: '#1b3147',
    seed: 221,
    normalStrength: 2.9,
    metallicBase: 0.56,
    uvScale: 1.0,
    castShadow: true,
    worldSurface: { macroBreakup: 0.52, creviceGrime: 0.54, wetPuddles: 0.0, topDust: 0.22 },
  });
  const contRust = b.forgeMaterial('cy_cont_rust', 'corrugated_steel', {
    baseHex: '#924330',
    accentHex: '#572518',
    seed: 227,
    normalStrength: 2.9,
    metallicBase: 0.50,
    uvScale: 1.0,
    castShadow: true,
    worldSurface: { macroBreakup: 0.58, creviceGrime: 0.58, wetPuddles: 0.0, topDust: 0.24 },
  });
  const contOchre = b.forgeMaterial('cy_cont_ochre', 'corrugated_steel', {
    baseHex: '#b87d28',
    accentHex: '#724a14',
    seed: 233,
    normalStrength: 2.8,
    metallicBase: 0.48,
    uvScale: 1.0,
    castShadow: true,
    worldSurface: { macroBreakup: 0.54, creviceGrime: 0.52, wetPuddles: 0.0, topDust: 0.22 },
  });
  const contTeal = b.forgeMaterial('cy_cont_teal', 'corrugated_steel', {
    baseHex: '#2b6661',
    accentHex: '#173d3a',
    seed: 239,
    normalStrength: 2.8,
    metallicBase: 0.52,
    uvScale: 1.0,
    castShadow: true,
    worldSurface: { macroBreakup: 0.52, creviceGrime: 0.52, wetPuddles: 0.0, topDust: 0.22 },
  });
  const steelFrame = b.forgeMaterial('cy_steel', 'brushed_metal_trim', {
    baseHex: '#313942',
    accentHex: '#1b2128',
    seed: 245,
    normalStrength: 2.2,
    metallicBase: 0.74,
    uvScale: 1.0,
    castShadow: true,
    worldSurface: { macroBreakup: 0.44, creviceGrime: 0.44, wetPuddles: 0.0, topDust: 0.18 },
  });
  const tankSteel = b.forgeMaterial('cy_tank', 'painted_steel_panel', {
    baseHex: '#b8bec5',
    accentHex: '#737c86',
    seed: 251,
    normalStrength: 2.0,
    metallicBase: 0.48,
    uvScale: 0.90,
    castShadow: true,
    worldSurface: { macroBreakup: 0.62, creviceGrime: 0.58, wetPuddles: 0.0, topDust: 0.26 },
  });
  const deckGrate = b.forgeMaterial('cy_grate', 'diamond_plate', {
    baseHex: '#49525c',
    accentHex: '#21272e',
    seed: 257,
    normalStrength: 2.8,
    metallicBase: 0.66,
    uvScale: 1.15,
    worldSurface: { macroBreakup: 0.42, creviceGrime: 0.35, wetPuddles: 0.16, topDust: 0.12 },
  });
  const hazardMat = b.forgeMaterial('cy_hazard', 'hazard_stripe', {
    baseHex: '#df991f',
    accentHex: '#1d2126',
    seed: 263,
    normalStrength: 1.8,
    metallicBase: 0.32,
    uvScale: 1.1,
    worldSurface: { macroBreakup: 0.35, creviceGrime: 0.42, wetPuddles: 0.0, topDust: 0.16 },
  });
  const woodPlywood = b.forgeMaterial('cy_wood', 'plywood_softwall', {
    baseHex: '#8a6743',
    accentHex: '#563e25',
    seed: 269,
    normalStrength: 2.4,
    uvScale: 1.0,
    worldSurface: { macroBreakup: 0.50, creviceGrime: 0.46, wetPuddles: 0.0, topDust: 0.20 },
  });

  const glowWarm = b.makeFlatMaterial('cy_glow_warm', [1.0, 0.84, 0.54], 0.16, 0.04);
  glowWarm.emissiveColor = new Color3(1.15, 0.84, 0.40);
  const glowCool = b.makeFlatMaterial('cy_glow_cool', [0.78, 0.94, 1.0], 0.16, 0.04);
  glowCool.emissiveColor = new Color3(0.65, 0.92, 1.15);

  const CAT_Y = 3.2;
  const PIT_Y = -1.6;
  const PERIM_H = 6.2;

  /** Builds a shipping container stack with recessed corner castings and top lock rails (0 extra DC!). */
  const addContainerStack = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    tiers: 1 | 2,
    mat: typeof contNavy,
    yBase = 0,
  ): void => {
    const h = tiers === 1 ? CAT_Y : 5.8;
    b.addSolid(name, x0, yBase, z0, x1, yBase + h, z1, mat, 'thin_metal', true, true);
    // Steel ISO corner castings & top/bottom frame beams
    b.addDeco(`${name}_bot`, x0 - 0.04, yBase, z0 - 0.04, x1 + 0.04, yBase + 0.20, z1 + 0.04, steelFrame, false);
    b.addDeco(`${name}_top`, x0 - 0.04, yBase + h - 0.20, z0 - 0.04, x1 + 0.04, yBase + h + 0.02, z1 + 0.04, steelFrame, false);
    if (tiers === 2) {
      b.addDeco(`${name}_mid`, x0 - 0.05, yBase + 2.82, z0 - 0.05, x1 + 0.05, yBase + 3.04, z1 + 0.05, steelFrame, false);
    }
    for (const cx of [x0, x1]) {
      for (const cz of [z0, z1]) {
        b.addDeco(`${name}_c_${cx}_${cz}`, cx - 0.14, yBase, cz - 0.14, cx + 0.14, yBase + h, cz + 0.14, steelFrame, false);
      }
    }
  };

  /** Builds an elevated container bridged over a ground roadway (3.2m tunnel clearance underneath!). */
  const addContainerBridge = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    mat: typeof contNavy,
  ): void => {
    b.addSolid(name, x0, CAT_Y, z0, x1, 5.8, z1, mat, 'thin_metal', false, true);
    b.addDeco(`${name}_bot`, x0 - 0.04, CAT_Y - 0.16, z0 - 0.04, x1 + 0.04, CAT_Y + 0.08, z1 + 0.04, steelFrame, false);
    b.addDeco(`${name}_top`, x0 - 0.04, 5.62, z0 - 0.04, x1 + 0.04, 5.84, z1 + 0.04, steelFrame, false);
  };

  const addUnderpassLight = (
    id: string,
    cx: number,
    ceilY: number,
    cz: number,
    alongX: boolean,
    color: [number, number, number],
    intensity: number,
    range: number,
    shootable = false,
  ): void => {
    const hw = alongX ? 0.95 : 0.18;
    const hd = alongX ? 0.18 : 0.95;
    b.addDeco(`${id}_hs`, cx - hw, ceilY - 0.07, cz - hd, cx + hw, ceilY, cz + hd, steelFrame, false);
    if (!shootable) {
      const glow = color[0] > color[2] + 0.08 ? glowWarm : glowCool;
      b.addDeco(`${id}_gl`, cx - hw + 0.08, ceilY - 0.11, cz - hd + 0.05, cx + hw - 0.08, ceilY - 0.06, cz + hd - 0.05, glow, false);
    }
    b.addRoomLight({
      id,
      position: new Vector3(cx, ceilY - 0.48, cz),
      color,
      intensity,
      range,
      shootableFixture: shootable,
      ceilingY: ceilY,
      flushMount: true,
      alongX,
    });
  };

  const addWallCctv = (
    id: string,
    label: string,
    wx: number,
    wy: number,
    wz: number,
    axis: 'x' | 'z',
    outSign: 1 | -1,
    lookTarget: Vector3,
  ): void => {
    if (axis === 'x') {
      b.addDeco(`${id}_pl`, wx - 0.07, wy - 0.15, wz - 0.15, wx + 0.07, wy + 0.15, wz + 0.15, steelFrame, false);
      b.addMapCctv({ id, label, position: new Vector3(wx + outSign * 0.18, wy, wz), lookTarget });
    } else {
      b.addDeco(`${id}_pl`, wx - 0.15, wy - 0.15, wz - 0.07, wx + 0.15, wy + 0.15, wz + 0.07, steelFrame, false);
      b.addMapCctv({ id, label, position: new Vector3(wx, wy, wz + outSign * 0.18), lookTarget });
    }
  };

  // =========================================================================
  // 2. HARBOR TARMAC SLABS + RECESSED EAST DRYDOCK SUMP BASIN (104m x 76m)
  // =========================================================================
  // Main 1F Tarmac Decks framing the sunken East Drydock Pit cutout (x=30..48, z=-18..+18)
  b.addSolid('cy_fl_main', -52.4, -0.4, -38.4, 30.0, 0.0, 38.4, floorTarmac, 'concrete', true, false);
  b.addSolid('cy_fl_en', 30.0, -0.4, -38.4, 52.4, 0.0, -18.0, floorTarmac, 'concrete', true, false);
  b.addSolid('cy_fl_es', 30.0, -0.4, 18.0, 52.4, 0.0, 38.4, floorTarmac, 'concrete', true, false);
  b.addSolid('cy_fl_ewharf', 48.0, -0.4, -18.0, 52.4, 0.0, 18.0, floorTarmac, 'concrete', true, false);

  // Sunken East Drydock Basin Floor (y = -1.6m) with wet rainwater reflection puddles!
  b.addSolid('cy_pit_floor', 29.8, PIT_Y - 0.4, -18.2, 48.2, PIT_Y, 18.2, floorDrydock, 'concrete', true, false);
  // Drydock Retaining Walls (split cleanly for the 3 drive-in access ramps!)
  b.addSolid('cy_pit_wn1', 30.0, PIT_Y, -18.3, 36.5, 0.0, -17.9, wallConcrete, 'concrete', true, false);
  b.addSolid('cy_pit_wn2', 41.5, PIT_Y, -18.3, 48.0, 0.0, -17.9, wallConcrete, 'concrete', true, false);
  b.addSolid('cy_pit_ws1', 30.0, PIT_Y, 17.9, 36.5, 0.0, 18.3, wallConcrete, 'concrete', true, false);
  b.addSolid('cy_pit_ws2', 41.5, PIT_Y, 17.9, 48.0, 0.0, 18.3, wallConcrete, 'concrete', true, false);
  b.addSolid('cy_pit_ww1', 29.7, PIT_Y, -18.0, 30.1, 0.0, -2.6, wallConcrete, 'concrete', true, false);
  b.addSolid('cy_pit_ww2', 29.7, PIT_Y, 2.6, 30.1, 0.0, 18.0, wallConcrete, 'concrete', true, false);
  b.addSolid('cy_pit_we', 47.9, PIT_Y, -18.0, 48.3, 0.0, 18.0, wallConcrete, 'concrete', true, false);
  // Yellow hazard safety curbs around drydock edge + East Wharf waist-high parapet overlooking the pit
  b.addDeco('cy_pit_hz_e', 47.85, 0.0, -18.0, 48.3, 0.96, 18.0, steelFrame, false);
  b.addDeco('cy_pit_hz_w1', 29.55, 0.0, -18.0, 30.0, 0.04, -2.6, hazardMat, false);
  b.addDeco('cy_pit_hz_w2', 29.55, 0.0, 2.6, 30.0, 0.04, 18.0, hazardMat, false);

  // 3 Wide Gentle Sloped Concrete Access Ramps into the Drydock Pit (16.5 deg -> effortless sprint & bot nav!)
  b.addStaircase({ name: 'cy_ramp_n', x0: 36.5, z0: -18.0, x1: 41.5, z1: -12.6, yLow: PIT_Y, yHigh: 0.0, riseAxis: '-z', treadMat: wallConcrete, railMat: hazardMat, railSides: 'both', surface: 'concrete' });
  b.addStaircase({ name: 'cy_ramp_s', x0: 36.5, z0: 12.6, x1: 41.5, z1: 18.0, yLow: PIT_Y, yHigh: 0.0, riseAxis: '+z', treadMat: wallConcrete, railMat: hazardMat, railSides: 'both', surface: 'concrete' });
  b.addStaircase({ name: 'cy_ramp_w', x0: 30.0, z0: -2.6, x1: 35.4, z1: 2.6, yLow: PIT_Y, yHigh: 0.0, riseAxis: '-x', treadMat: wallConcrete, railMat: hazardMat, railSides: 'both', surface: 'concrete' });

  // Drydock Keel Blocks & Drainage Grates inside the Sunken Pit (chest-high concrete tactical cover!)
  b.addFloorGrateTrench({ name: 'cy_pit_gr', x0: 41.2, z0: -11.5, x1: 42.4, z1: 11.5, floorY: PIT_Y, grateMat: deckGrate, curbMat: steelFrame });
  b.addSolid('cy_keel_1', 37.8, PIT_Y, -9.2, 40.4, PIT_Y + 1.38, -6.2, wallConcrete, 'concrete');
  b.addSolid('cy_keel_2', 43.2, PIT_Y, -3.5, 45.8, PIT_Y + 1.48, 3.5, wallConcrete, 'concrete');
  b.addSolid('cy_keel_3', 37.8, PIT_Y, 6.2, 40.4, PIT_Y + 1.38, 9.2, wallConcrete, 'concrete');
  b.addDeco('cy_keel_hz1', 37.76, PIT_Y + 1.24, -9.24, 40.44, PIT_Y + 1.40, -6.16, hazardMat, false);
  b.addDeco('cy_keel_hz2', 43.16, PIT_Y + 1.34, -3.54, 45.84, PIT_Y + 1.50, 3.54, hazardMat, false);
  b.addDeco('cy_keel_hz3', 37.76, PIT_Y + 1.24, 6.16, 40.44, PIT_Y + 1.40, 9.24, hazardMat, false);

  // Towering Steel Drydock Gantry Crane Portal straddling the pit (iconic harbor landmark!)
  for (const cz of [-10.0, 10.0]) {
    b.addSolid(`cy_crane_leg_w_${cz}`, 28.8, 0, cz - 0.55, 29.8, 8.2, cz + 0.55, hazardMat, 'thin_metal');
    b.addSolid(`cy_crane_leg_e_${cz}`, 48.4, 0, cz - 0.55, 49.4, 8.2, cz + 0.55, hazardMat, 'thin_metal');
    b.addDeco(`cy_crane_bm_${cz}`, 28.6, 7.4, cz - 0.45, 49.6, 8.2, cz + 0.45, hazardMat, true);
  }
  b.addDeco('cy_crane_rail_w', 35.0, 7.0, -10.5, 36.2, 7.6, 10.5, steelFrame, true);
  b.addDeco('cy_crane_rail_e', 42.0, 7.0, -10.5, 43.2, 7.6, 10.5, steelFrame, true);

  // Outer Perimeter Concrete Sea-Wall & Industrial Fence Line (104m x 76m)
  b.addDetailedWall({ name: 'cy_per_n', x0: -52.5, y0: 0, z0: -38.5, x1: 52.5, y1: PERIM_H, z1: -37.8, wallMat: wallConcrete, trimMat: steelFrame, pilasterSpacing: 8.5 });
  b.addDetailedWall({ name: 'cy_per_s', x0: -52.5, y0: 0, z0: 37.8, x1: 52.5, y1: PERIM_H, z1: 38.5, wallMat: wallConcrete, trimMat: steelFrame, pilasterSpacing: 8.5 });
  b.addDetailedWall({ name: 'cy_per_w', x0: -52.5, y0: 0, z0: -37.8, x1: -51.8, y1: PERIM_H, z1: 37.8, wallMat: wallConcrete, trimMat: steelFrame, pilasterSpacing: 8.5 });
  b.addDetailedWall({ name: 'cy_per_e', x0: 51.8, y0: 0, z0: -37.8, x1: 52.5, y1: PERIM_H, z1: 37.8, wallMat: wallConcrete, trimMat: steelFrame, pilasterSpacing: 8.5 });

  // Harbor lane roadway markings & south pipeline grating
  b.addFloorGrateTrench({ name: 'cy_gr_n', x0: -48.0, z0: -34.0, x1: 48.0, z1: -33.2, floorY: 0, grateMat: deckGrate, curbMat: steelFrame });
  b.addFloorGrateTrench({ name: 'cy_gr_s', x0: -48.0, z0: 32.0, x1: 48.0, z1: 32.8, floorY: 0, grateMat: deckGrate, curbMat: steelFrame });

  // =========================================================================
  // 3. WEST 4-SILO COASTAL REFINERY TANK FARM (x = -51 .. -26)
  // =========================================================================
  const tankPositions: Array<[string, number, number]> = [
    ['t_nw', -39.5, -22.5],
    ['t_sw', -39.5, 22.5],
    ['t_mnw', -34.5, -7.2],
    ['t_msw', -34.5, 7.2],
  ];
  for (const [tag, tx, tz] of tankPositions) {
    // Grounded concrete bund ring + massive brushed painted steel storage silo
    b.addCylinder({ name: `cy_${tag}_pad`, x: tx, y: 0, z: tz, height: 0.65, diameter: 6.8, mat: wallConcrete, grounded: true, collider: true, tessellation: 14, includeInNav: true });
    b.addCylinder({ name: `cy_${tag}_body`, x: tx, y: 0.65, z: tz, height: 7.8, diameter: 5.9, mat: tankSteel, grounded: true, collider: true, castShadow: true, tessellation: 16, includeInNav: true });
    b.addCylinder({ name: `cy_${tag}_band`, x: tx, y: 5.2, z: tz, height: 0.45, diameter: 6.08, mat: hazardMat, tessellation: 16 });
    b.addCylinder({ name: `cy_${tag}_rim`, x: tx, y: 8.45, z: tz, height: 0.35, diameter: 6.1, mat: steelFrame, grounded: true, tessellation: 16 });
  }
  // Elevated Steel Pipe Rack Bridges linking the 4 Silos (grounded on steel H-frame stanchions) & Wall-Mounted Perimeter Pipelines!
  b.addOverheadPipeBundle({ name: 'cy_tank_p1', x0: -39.5, z0: -22.5, x1: -39.5, z1: 22.5, y: 4.5, pipeMat: tankSteel, bracketMat: steelFrame, count: 3, diameter: 0.30, spacing: 0.48, ceilingHangers: false });
  for (const sz of [-9.0, 0.0, 9.0]) {
    b.addSolid(`cy_tp1_l_${sz}`, -40.35, 0, sz - 0.16, -40.05, 4.55, sz + 0.16, steelFrame, 'thin_metal');
    b.addSolid(`cy_tp1_r_${sz}`, -38.95, 0, sz - 0.16, -38.65, 4.55, sz + 0.16, steelFrame, 'thin_metal');
    b.addDeco(`cy_tp1_c_${sz}`, -40.35, 4.15, sz - 0.16, -38.65, 4.45, sz + 0.16, steelFrame, true);
  }
  b.addOverheadPipeBundle({ name: 'cy_tank_p2', x0: -34.5, z0: -7.2, x1: -34.5, z1: 7.2, y: 4.5, pipeMat: contRust, bracketMat: steelFrame, count: 2, diameter: 0.28, spacing: 0.46, ceilingHangers: false });
  b.addSolid('cy_tp2_l', -35.12, 0, -0.16, -34.84, 4.55, 0.16, steelFrame, 'thin_metal');
  b.addSolid('cy_tp2_r', -34.16, 0, -0.16, -33.88, 4.55, 0.16, steelFrame, 'thin_metal');
  b.addDeco('cy_tp2_c', -35.12, 4.15, -0.16, -33.88, 4.45, 0.16, steelFrame, true);
  // Wall-mounted perimeter pipelines spanning wall-to-wall flush along South & North Sea-Walls (x=-51.8..+51.8)
  b.addOverheadPipeBundle({ name: 'cy_south_pipe', x0: -51.8, z0: 37.35, x1: 51.8, z1: 37.35, y: 3.65, pipeMat: contRust, bracketMat: steelFrame, count: 3, diameter: 0.24, spacing: 0.34, ceilingHangers: false });
  b.addOverheadPipeBundle({ name: 'cy_north_pipe', x0: -51.8, z0: -37.35, x1: 51.8, z1: -37.35, y: 3.65, pipeMat: tankSteel, bracketMat: steelFrame, count: 2, diameter: 0.24, spacing: 0.34, ceilingHangers: false });
  for (let bx = -46.0; bx <= 46.0; bx += 11.5) {
    b.addDeco(`cy_sp_br_${bx}`, bx - 0.12, 3.30, 36.85, bx + 0.12, 3.55, 37.85, steelFrame, false);
    b.addDeco(`cy_np_br_${bx}`, bx - 0.12, 3.30, -37.85, bx + 0.12, 3.55, -36.85, steelFrame, false);
  }

  // West Tank Farm Security Pump House (x=-51.8..-45.0, z=-22.0..-12.0, open south doorway + roof!)
  b.addDetailedWall({ name: 'cy_ph_n', x0: -51.8, y0: 0, z0: -22.0, x1: -45.0, y1: 4.2, z1: -21.5, wallMat: wallConcrete, trimMat: steelFrame, pilasterSpacing: 4.0 });
  b.addDetailedWall({ name: 'cy_ph_e', x0: -45.5, y0: 0, z0: -21.5, x1: -45.0, y1: 4.2, z1: -12.0, wallMat: wallConcrete, trimMat: steelFrame, pilasterSpacing: 0 });
  b.addSolid('cy_ph_roof', -51.8, 4.2, -22.1, -44.8, 4.55, -11.9, steelFrame, 'thin_metal', false, true);

  // =========================================================================
  // 4. CENTER 3-TRACK STAGGERED CONTAINER-CANYON SWITCHBACK & CUSTOMS BUILDING
  // =========================================================================
  // TRACK 1 — NORTH PIER CONTAINER ROW (z = -29 .. -23) + 2 Bridged Underpasses
  addContainerStack('cy_a1', -24.0, -29.0, -14.0, -23.0, 2, contNavy);
  addContainerStack('cy_a2', -8.0, -29.0, 4.0, -23.0, 2, contRust);
  addContainerStack('cy_a3', 10.0, -29.0, 22.0, -23.0, 2, contOchre);
  addContainerStack('cy_a4', 29.0, -29.0, 42.0, -23.0, 2, contTeal);
  // Overhead Bridged Containers creating shadowed North Underpass Tunnels!
  addContainerBridge('cy_br_n1', -14.0, -29.0, -8.0, -23.0, contTeal);
  addContainerBridge('cy_br_n2', 4.0, -29.0, 10.0, -23.0, contNavy);
  addContainerBridge('cy_br_n3', 22.0, -29.0, 29.0, -23.0, contRust);

  // TRACK 2 — CUSTOMS X-RAY INSPECTION WAREHOUSE & MID SWITCHBACK CONTAINERS
  addContainerStack('cy_b1', -24.0, -17.0, -15.5, -10.5, 2, contTeal);
  // Customs X-Ray Warehouse (x=-10..+6, z=-17..-7, roof y=4.8m, wide pass-through East/West & North/South doorways!)
  b.addDetailedWall({ name: 'cy_cust_nw', x0: -10.0, y0: 0, z0: -17.0, x1: -4.2, y1: 4.8, z1: -16.4, wallMat: wallConcrete, trimMat: steelFrame });
  b.addDetailedWall({ name: 'cy_cust_ne', x0: 0.2, y0: 0, z0: -17.0, x1: 6.0, y1: 4.8, z1: -16.4, wallMat: wallConcrete, trimMat: steelFrame });
  b.addSolid('cy_cust_trans_n', -4.2, 3.6, -17.0, 0.2, 4.8, -16.4, wallConcrete, 'concrete', false);
  b.addDetailedWall({ name: 'cy_cust_sw', x0: -10.0, y0: 0, z0: -7.6, x1: -4.2, y1: 4.8, z1: -7.0, wallMat: wallConcrete, trimMat: steelFrame });
  b.addDetailedWall({ name: 'cy_cust_se', x0: 0.2, y0: 0, z0: -7.6, x1: 6.0, y1: 4.8, z1: -7.0, wallMat: wallConcrete, trimMat: steelFrame });
  b.addSolid('cy_cust_trans_s', -4.2, 3.6, -7.6, 0.2, 4.8, -7.0, wallConcrete, 'concrete', false);
  b.addSolid('cy_cust_roof', -10.2, 4.8, -17.2, 6.2, 5.18, -6.8, steelFrame, 'thin_metal', false, true);
  b.addRecessedDoorway({ name: 'cy_cust_dn', cx: -2.0, floorY: 0, cz: -16.7, width: 4.4, height: 3.6, wallThickness: 0.6, alongX: true, frameMat: steelFrame, accentMat: hazardMat });
  b.addRecessedDoorway({ name: 'cy_cust_ds', cx: -2.0, floorY: 0, cz: -7.3, width: 4.4, height: 3.6, wallThickness: 0.6, alongX: true, frameMat: steelFrame, accentMat: hazardMat });
  b.addOverheadHvacDuct({ name: 'cy_cust_hvac', x0: -9.5, z0: -12.0, x1: 5.5, z1: -12.0, y: 4.3, ceilingY: 4.8, width: 0.72, height: 0.38, ductMat: tankSteel, flangeMat: steelFrame });
  // Shatterable Glass Inspection Booth inside Customs Warehouse (clear of N/S walk lane!)
  b.addGlassPartition({ id: 'cy_cust_glass', position: new Vector3(2.8, 1.5, -12.0), width: 3.6, height: 2.9, yawRad: Math.PI * 0.5, frameMat: steelFrame, floorY: 0, ceilingY: 4.8 });

  // NE 1-High Walkable Navy Container (forms NE landing of 2F Z-Catwalk!)
  addContainerStack('cy_b2_deck', 12.0, -15.5, 23.0, -9.5, 1, contNavy);

  // Mid Canyon Stacks (staggered to create curvy sightlines and open vista into the East Drydock Pit!)
  addContainerStack('cy_c1', -24.0, -3.0, -13.0, 3.0, 2, contOchre);
  addContainerStack('cy_c2', 19.5, 5.0, 27.5, 11.5, 2, contRust);

  // SW 1-High Walkable Rust Container (forms SW landing of 2F Z-Catwalk!)
  addContainerStack('cy_d1_deck', -23.0, 8.2, -13.0, 14.2, 1, contRust);

  // TRACK 3 — SOUTH PIPELINE ALLEY CONTAINER ROW (z = +20 .. +26.5) + 2 Bridged Underpasses
  addContainerStack('cy_d2', -24.0, 20.0, -12.0, 26.5, 2, contNavy);
  addContainerStack('cy_d3', -5.0, 20.0, 8.0, 26.5, 2, contTeal);
  addContainerStack('cy_d4', 14.0, 20.0, 26.5, 26.5, 2, contOchre);
  addContainerStack('cy_d5', 30.5, 22.5, 43.0, 28.5, 2, contRust);
  addContainerBridge('cy_br_s1', -12.0, 20.0, -5.0, 26.5, contOchre);
  addContainerBridge('cy_br_s2', 8.0, 20.0, 14.0, 26.5, contNavy);

  // Outer perimeter container baffles breaking long N/S perimeter snipe angles
  addContainerStack('cy_baf_n', -32.0, -37.8, -26.0, -34.2, 1, contOchre);
  addContainerStack('cy_baf_s', 25.0, 34.2, 31.0, 37.8, 1, contTeal);

  // =========================================================================
  // 5. Z-SHAPED 2F ELEVATED CONTAINER CATWALK BRIDGE (SW -> MID -> NE, y=3.2m)
  // =========================================================================
  // East-West Span overlapping 4.5m along the North edge of SW 1-High Container (-17.5..-13, z=8.2) -> Mid East (+16.5, z=4.0..8.2)
  b.addSolid('cy_cat_ew', -17.5, CAT_Y - 0.24, 4.0, 16.5, CAT_Y, 8.2, deckGrate, 'thin_metal');
  // North-South Span connecting Mid East (+12..+16.5, +4.0) -> NE 1-High Container (+12..+23, -9.5)
  b.addSolid('cy_cat_ns', 12.0, CAT_Y - 0.24, -9.5, 16.5, CAT_Y, 4.0, deckGrate, 'thin_metal');
  // Slim steel support columns under the catwalk spans (never blocking vehicle lanes!)
  for (const [cx, cz] of [[-17.2, 4.3], [-17.2, 7.9], [-12.6, 4.3], [-12.6, 7.9], [0.5, 4.3], [0.5, 7.9], [12.3, 4.3], [16.2, 4.3], [16.2, -3.0]] as const) {
    b.addSolid(`cy_cat_col_${cx}_${cz}`, cx - 0.20, 0, cz - 0.20, cx + 0.20, CAT_Y - 0.24, cz + 0.20, steelFrame, 'thin_metal');
  }
  // Waist-high split ballistic guardrails on catwalk edges (clear of SW container throat x=-17.5..-13.0 & all 4 stair landings!)
  b.addSolid('cy_cat_w_end', -17.5, CAT_Y, 4.0, -17.28, CAT_Y + 0.98, 8.2, steelFrame, 'thin_metal');
  b.addSolid('cy_cat_rn1', -17.5, CAT_Y, 4.0, -3.5, CAT_Y + 0.98, 4.22, steelFrame, 'thin_metal');
  b.addSolid('cy_cat_rn2', -0.5, CAT_Y, 4.0, 12.0, CAT_Y + 0.98, 4.22, steelFrame, 'thin_metal');
  b.addSolid('cy_cat_rs1', -13.0, CAT_Y, 7.98, 3.5, CAT_Y + 0.98, 8.2, steelFrame, 'thin_metal');
  b.addSolid('cy_cat_rs2', 6.5, CAT_Y, 7.98, 16.5, CAT_Y + 0.98, 8.2, steelFrame, 'thin_metal');
  b.addSolid('cy_cat_rw', 12.0, CAT_Y, -9.5, 12.22, CAT_Y + 0.98, 4.0, steelFrame, 'thin_metal');
  b.addSolid('cy_cat_re', 16.28, CAT_Y, -9.5, 16.5, CAT_Y + 0.98, 7.98, steelFrame, 'thin_metal');
  // Low protective rims on the two 1-high walkable container roofs
  b.addSolid('cy_sw_roof_r', -23.0, CAT_Y, 13.98, -13.0, CAT_Y + 0.92, 14.2, steelFrame, 'thin_metal');
  b.addSolid('cy_ne_roof_r', 12.0, CAT_Y, -15.5, 23.0, CAT_Y + 0.92, -15.28, steelFrame, 'thin_metal');

  // 4 Clean Unobstructed Staircases climbing to the 2F Container Catwalk (27-deg slope!)
  b.addStaircase({ name: 'cy_st_sw', x0: -29.0, z0: 9.8, x1: -23.0, z1: 12.6, yLow: 0, yHigh: CAT_Y, riseAxis: '+x', treadMat: deckGrate, railMat: hazardMat, railSides: 'both' });
  b.addStaircase({ name: 'cy_st_ne', x0: 23.0, z0: -15.0, x1: 29.0, z1: -12.2, yLow: 0, yHigh: CAT_Y, riseAxis: '-x', treadMat: deckGrate, railMat: hazardMat, railSides: 'both' });
  b.addStaircase({ name: 'cy_st_mid_n', x0: -3.5, z0: -2.2, x1: -0.5, z1: 4.0, yLow: 0, yHigh: CAT_Y, riseAxis: '+z', treadMat: deckGrate, railMat: hazardMat, railSides: 'both' });
  b.addStaircase({ name: 'cy_st_mid_s', x0: 3.5, z0: 8.2, x1: 6.5, z1: 14.4, yLow: 0, yHigh: CAT_Y, riseAxis: '-z', treadMat: deckGrate, railMat: hazardMat, railSides: 'both' });

  // Overhead marine power cables (every endpoint firmly anchored into container walls, Customs roof, or Drydock crane rails!) & volumetric coastal sunbeams
  b.addHangingCable({ name: 'cy_cab_1', start: new Vector3(-15.5, 5.5, -14.0), end: new Vector3(-10.0, 4.95, -14.0), sag: 0.35, mat: steelFrame });
  b.addHangingCable({ name: 'cy_cab_2', start: new Vector3(6.0, 4.95, -12.0), end: new Vector3(12.0, 3.05, -12.0), sag: 0.25, mat: steelFrame });
  b.addHangingCable({ name: 'cy_cab_3', start: new Vector3(35.6, 7.3, 0.0), end: new Vector3(42.6, 7.3, 0.0), sag: 0.38, mat: steelFrame });
  b.addVolumetricShaft(new Vector3(-18.0, 9.5, -6.5), new Vector3(-12.0, 0.0, -1.5), 1.8, 4.4);
  b.addVolumetricShaft(new Vector3(4.0, 9.5, -2.5), new Vector3(10.0, 0.0, 2.5), 1.8, 4.4);
  b.addVolumetricShaft(new Vector3(34.0, 9.5, -6.0), new Vector3(40.5, PIT_Y, 0.5), 2.0, 4.8);
  b.addVolumetricShaft(new Vector3(34.0, 9.5, 4.0), new Vector3(40.5, PIT_Y, 10.5), 2.0, 4.8);
  b.addVolumetricShaft(new Vector3(-42.0, 10.0, -14.0), new Vector3(-35.0, 0.0, -8.5), 1.9, 4.5);

  // =========================================================================
  // 6. 6 FRAMED BREACHABLE PLYWOOD SHIPPING GATES & 12 VOXEL COVERS
  // =========================================================================
  const addFramedPlywoodGate = (id: string, cx: number, cz: number, alongX: boolean): void => {
    const yaw = alongX ? 0 : Math.PI * 0.5;
    b.addSoftWall({ id, position: new Vector3(cx, 0, cz), width: 3.6, height: 3.0, yawRad: yaw });
    if (alongX) {
      b.addSolid(`${id}_pl`, cx - 3.0, 0, cz - 0.35, cx - 1.8, CAT_Y, cz + 0.35, steelFrame, 'thin_metal');
      b.addSolid(`${id}_pr`, cx + 1.8, 0, cz - 0.35, cx + 3.0, CAT_Y, cz + 0.35, steelFrame, 'thin_metal');
      b.addSolid(`${id}_hd`, cx - 1.8, 3.0, cz - 0.35, cx + 1.8, CAT_Y, cz + 0.35, steelFrame, 'thin_metal', false);
    } else {
      b.addSolid(`${id}_pl`, cx - 0.35, 0, cz - 3.0, cx + 0.35, CAT_Y, cz - 1.8, steelFrame, 'thin_metal');
      b.addSolid(`${id}_pr`, cx - 0.35, 0, cz + 1.8, cx + 0.35, CAT_Y, cz + 3.0, steelFrame, 'thin_metal');
      b.addSolid(`${id}_hd`, cx - 0.35, 3.0, cz - 1.8, cx + 0.35, CAT_Y, cz + 1.8, steelFrame, 'thin_metal', false);
    }
  };
  addFramedPlywoodGate('cy_soft_n1', -11.0, -26.0, true);
  addFramedPlywoodGate('cy_soft_n2', 7.0, -26.0, true);
  addFramedPlywoodGate('cy_soft_s1', -8.5, 23.2, true);
  addFramedPlywoodGate('cy_soft_s2', 11.0, 23.2, true);
  // Side soft-wall cuts flanking Customs & Tank Farm
  b.addSoftWall({ id: 'cy_soft_cust_w', position: new Vector3(-12.8, 0, -13.5), width: 3.6, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('cy_soft_cust_w_p1', -13.1, 0, -16.8, -12.5, 3.2, -15.3, steelFrame, 'thin_metal');
  b.addSolid('cy_soft_cust_w_p2', -13.1, 0, -11.7, -12.5, 3.2, -10.5, steelFrame, 'thin_metal');
  b.addSoftWall({ id: 'cy_soft_tank_s', position: new Vector3(-26.5, 0, 17.0), width: 3.6, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('cy_soft_tank_s_p1', -26.8, 0, 14.0, -26.2, 3.2, 15.2, steelFrame, 'thin_metal');
  b.addSolid('cy_soft_tank_s_p2', -26.8, 0, 18.8, -26.2, 3.2, 20.2, steelFrame, 'thin_metal');

  // 12 All-Material Destructible Voxel Covers across Tank Farm, Canyons & Drydock
  b.addDestructibleConcrete({ id: 'cy_vox_n1', x0: -20.0, y0: 0, z0: -33.6, x1: -17.4, y1: 1.40, z1: -33.0, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_n2', x0: 15.0, y0: 0, z0: -33.6, x1: 17.6, y1: 1.44, z1: -33.0, materialKind: 'metal', material: contNavy });
  b.addDestructibleMaterial({ id: 'cy_vox_w1', x0: -45.5, y0: 0, z0: -7.5, x1: -43.0, y1: 1.48, z1: -7.0, materialKind: 'wood', material: woodPlywood });
  b.addDestructibleConcrete({ id: 'cy_vox_w2', x0: -45.5, y0: 0, z0: 11.0, x1: -43.0, y1: 1.42, z1: 11.6, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_mid1', x0: -9.5, y0: 0, z0: 0.4, x1: -6.8, y1: 1.46, z1: 1.0, materialKind: 'metal', material: contOchre });
  b.addDestructibleMaterial({ id: 'cy_vox_mid2', x0: 7.2, y0: 0, z0: -2.0, x1: 9.8, y1: 1.48, z1: -1.4, materialKind: 'wood', material: woodPlywood });
  b.addDestructibleConcrete({ id: 'cy_vox_mid3', x0: -9.5, y0: 0, z0: 14.8, x1: -6.8, y1: 1.40, z1: 15.4, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_mid4', x0: 13.5, y0: 0, z0: 14.4, x1: 16.2, y1: 1.44, z1: 15.0, materialKind: 'brick', material: contRust });
  b.addDestructibleConcrete({ id: 'cy_vox_s1', x0: -18.0, y0: 0, z0: 31.2, x1: -15.4, y1: 1.42, z1: 31.8, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_s2', x0: 16.0, y0: 0, z0: 31.2, x1: 18.6, y1: 1.46, z1: 31.8, materialKind: 'wood', material: woodPlywood });
  b.addDestructibleConcrete({ id: 'cy_vox_pit_n', x0: 32.8, y0: PIT_Y, z0: -11.0, x1: 35.2, y1: PIT_Y + 1.38, z1: -10.4, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_pit_s', x0: 32.8, y0: PIT_Y, z0: 10.4, x1: 35.2, y1: PIT_Y + 1.44, z1: 11.0, materialKind: 'metal', material: contTeal });

  // =========================================================================
  // 7. SKETCHFAB HARBOR PROPS, WALL GREEBLES & 12 DYNAMIC HAVOK CLUTTER PROPS
  // =========================================================================
  b.addSwatBearCat('cy_bearcat_w', -46.8, 0, 1.5, 0);
  b.addSketchfabCargoContainer('cy_prop_c1', -46.8, 0, 31.0, Math.PI * 0.5, 0.92);
  b.addSketchfabCargoContainer('cy_prop_c2', 46.8, 0, -32.2, Math.PI * 0.5, 0.92);
  b.addSketchfabPalletCrates('cy_cr_1', -29.0, 0, -25.5, 0.25);
  b.addSketchfabPalletCrates('cy_cr_2', 26.2, 0, -33.2, -0.2);
  b.addSketchfabPalletCrates('cy_cr_3', -28.0, 0, 30.2, 0.35);
  b.addSketchfabPalletCrates('cy_cr_4', 44.5, 0, 33.0, -0.15);
  b.addSketchfabPalletCrates('cy_cr_pit', 45.2, PIT_Y, -13.2, 0.4);
  b.addSketchfabOilDrum('cy_dr_1', -44.2, 0, -27.0, 0.2);
  b.addSketchfabOilDrum('cy_dr_2', -29.5, 0, -14.2, 0.5);
  b.addSketchfabOilDrum('cy_dr_3', -29.5, 0, 4.2, -0.3);
  b.addSketchfabOilDrum('cy_dr_4', 25.0, 0, 15.8, 0.6);
  b.addSketchfabOilDrum('cy_dr_5', 45.2, PIT_Y, 12.8, 0.2);
  b.addEditedJerseyBarrier('cy_jb_1', new Vector3(-43.0, 0, -33.0), 0.22);
  b.addEditedJerseyBarrier('cy_jb_2', new Vector3(1.5, 0, -33.2), -0.18);
  b.addEditedJerseyBarrier('cy_jb_3', new Vector3(-1.5, 0, 32.8), 0.16);
  b.addEditedJerseyBarrier('cy_jb_4', new Vector3(45.5, 0, 20.4), 0.0);
  b.addSketchfabSandbags('cy_sb_1', -18.5, 0, -6.5, 0.1);
  b.addSketchfabSandbags('cy_sb_2', 17.5, 0, -19.2, -0.12);
  b.addSketchfabSandbags('cy_sb_3', 10.5, 0, 16.5, 0.08);
  b.addSketchfabSecurityTerminal('cy_term_cust', 4.2, 0, -14.8, -Math.PI * 0.5);

  for (const [gx, gz, ax] of [
    [-51.8, -28.0, '+x'], [-51.8, 16.0, '+x'], [51.8, -26.0, '-x'], [51.8, 26.0, '-x'],
    [-7.5, -17.0, '-z'], [3.5, -7.0, '+z'],
  ] as Array<[number, number, '+x' | '-x' | '+z' | '-z']>) {
    b.addWallGreeble({ name: `cy_grb_${gx}_${gz}`, x: gx, y: 1.75, z: gz, normalAxis: ax, bodyMat: steelFrame, accentMat: hazardMat });
  }

  // 12 Dynamic Havok Clutter Props
  b.addClutter('cy_ext_1', 'extinguisher', new Vector3(-44.6, 0, -15.0), 0.2);
  b.addClutter('cy_ext_2', 'extinguisher', new Vector3(-8.8, 0, -15.5), 0.4);
  b.addClutter('cy_ext_3', 'extinguisher', new Vector3(26.5, 0, -5.0), -0.2);
  b.addClutter('cy_ext_4', 'extinguisher', new Vector3(46.8, PIT_Y, -5.0), 0.5);
  b.addTacticalDeskOrTable('cy_desk_cust', 0.8, 0, -15.6, 2.4, 0.78, -14.6, woodPlywood, steelFrame);
  b.addClutter('cy_mon_cust', 'monitor', new Vector3(1.6, 0.78, -15.1), Math.PI);
  b.addClutter('cy_chair_cust', 'office_chair', new Vector3(1.6, 0, -13.7), Math.PI);
  b.addTacticalDeskOrTable('cy_desk_ph', -50.6, 0, -19.8, -49.0, 0.78, -18.8, woodPlywood, steelFrame);
  b.addClutter('cy_mon_ph', 'monitor', new Vector3(-49.8, 0.78, -19.3), Math.PI);
  b.addClutter('cy_chair_ph', 'office_chair', new Vector3(-49.8, 0, -17.9), Math.PI);
  b.addClutter('cy_crate_1', 'crate', new Vector3(-11.0, 0, -19.5), 0.2);
  b.addClutter('cy_crate_2', 'crate', new Vector3(11.0, 0, 11.2), -0.3);
  b.addClutter('cy_crate_3', 'crate', new Vector3(33.5, PIT_Y, 6.2), 0.4);

  // =========================================================================
  // 8. 6 FLUSH HARBOR WAYFINDING SIGNS & 20 POOLED CLUSTERED LIGHTS
  // =========================================================================
  b.addWallSign({ name: 'cy_sg_cust', x: -2.0, y: 4.28, z: -6.96, yawRad: 0, title: 'CUSTOMS X-RAY', subtitle: 'CARGO INSPECTION BAY', width: 3.8, height: 0.78, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'cy_sg_tank', x: -44.96, y: 3.2, z: -16.8, yawRad: Math.PI * 0.5, title: 'TANK FARM', subtitle: 'WEST REFINERY SILOS', width: 3.4, height: 0.72, accentHex: '#ef4444' });
  b.addWallSign({ name: 'cy_sg_pit', x: 51.76, y: 3.8, z: 0.0, yawRad: -Math.PI * 0.5, title: 'DRYDOCK BASIN', subtitle: 'B1 SUMP · RAMPS N/W/S', width: 4.0, height: 0.82, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'cy_sg_n', x: -2.0, y: 4.4, z: -22.96, yawRad: 0, title: 'NORTH PIER', subtitle: 'UNDERPASS SECTOR 01', width: 3.4, height: 0.72, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'cy_sg_s', x: 1.5, y: 4.4, z: 19.96, yawRad: Math.PI, title: 'PIPELINE ALLEY', subtitle: 'SOUTH MANIFOLD ROUTE', width: 3.4, height: 0.72, accentHex: '#f97316' });
  b.addWallSign({ name: 'cy_sg_cat', x: 17.5, y: 2.35, z: -9.46, yawRad: 0, title: '2F CATWALK', subtitle: 'CONTAINER BRIDGE ACCESS', width: 3.2, height: 0.68, accentHex: '#f59e0b' });

  // 20 Pooled Clustered Lights (3 shootable underpass/customs lights + warm/cool harbor floods!)
  addUnderpassLight('cy_l_br_n1', -11.0, CAT_Y - 0.16, -26.0, false, [1.0, 0.84, 0.56], 2.9, 20.0, true);
  addUnderpassLight('cy_l_cust', -2.0, 4.78, -12.0, true, [0.80, 0.94, 1.0], 3.2, 22.0, true);
  addUnderpassLight('cy_l_br_s1', -8.5, CAT_Y - 0.16, 23.2, false, [1.0, 0.84, 0.56], 2.9, 20.0, true);

  addUnderpassLight('cy_l_br_n2', 7.0, CAT_Y - 0.16, -26.0, false, [0.80, 0.94, 1.0], 2.7, 20.0, false);
  addUnderpassLight('cy_l_br_n3', 25.5, CAT_Y - 0.16, -26.0, false, [1.0, 0.86, 0.62], 2.7, 20.0, false);
  addUnderpassLight('cy_l_br_s2', 11.0, CAT_Y - 0.16, 23.2, false, [0.80, 0.94, 1.0], 2.7, 20.0, false);
  addUnderpassLight('cy_l_under_cat', -2.0, CAT_Y - 0.24, 6.1, true, [1.0, 0.86, 0.60], 2.8, 22.0, false);
  addUnderpassLight('cy_l_under_cat2', 14.2, CAT_Y - 0.24, -2.5, false, [0.82, 0.94, 1.0], 2.6, 20.0, false);
  addUnderpassLight('cy_l_ph', -48.4, 4.18, -17.0, false, [1.0, 0.84, 0.56], 2.6, 16.0, false);

  // Exterior yard floodlights & drydock pit lighting
  b.addRoomLight({ id: 'cy_l_tf_n', position: new Vector3(-37.0, 6.5, -15.0), color: [1.0, 0.92, 0.78], intensity: 3.1, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_l_tf_s', position: new Vector3(-37.0, 6.5, 15.0), color: [1.0, 0.92, 0.78], intensity: 3.1, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_l_np_w', position: new Vector3(-22.0, 6.2, -33.5), color: [0.86, 0.95, 1.0], intensity: 2.8, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_l_np_e', position: new Vector3(20.0, 6.2, -33.5), color: [0.86, 0.95, 1.0], intensity: 2.8, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_l_sp_w', position: new Vector3(-22.0, 6.2, 32.0), color: [1.0, 0.90, 0.74], intensity: 2.8, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_l_sp_e', position: new Vector3(20.0, 6.2, 32.0), color: [1.0, 0.90, 0.74], intensity: 2.8, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_l_mid_w', position: new Vector3(-11.0, 6.4, -2.0), color: [0.94, 0.97, 1.0], intensity: 2.9, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_l_mid_e', position: new Vector3(12.0, 6.4, 15.0), color: [0.94, 0.97, 1.0], intensity: 2.9, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_l_pit_n', position: new Vector3(39.0, 4.6, -8.0), color: [0.82, 0.94, 1.0], intensity: 3.3, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_l_pit_s', position: new Vector3(39.0, 4.6, 8.0), color: [1.0, 0.90, 0.76], intensity: 3.3, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_l_cat_top', position: new Vector3(2.0, 6.6, 6.0), color: [1.0, 0.95, 0.86], intensity: 2.7, range: 24.0, shootableFixture: false });

  // =========================================================================
  // 9. 6 FLUSH CCTVS, 13 ACOUSTIC ROOMS, 24 SPAWNS & 44 WAYPOINTS
  // =========================================================================
  addWallCctv('cy_cam_nw', 'CAM 01 TANK FARM N', -51.8, 4.2, -31.0, 'x', 1, new Vector3(-35.0, 1.5, -20.0));
  addWallCctv('cy_cam_sw', 'CAM 02 TANK FARM S', -51.8, 4.2, 29.0, 'x', 1, new Vector3(-35.0, 1.5, 18.0));
  addWallCctv('cy_cam_cust', 'CAM 03 CUSTOMS X-RAY', -7.5, 3.9, -7.6, 'z', -1, new Vector3(0.0, 1.4, -12.0));
  addWallCctv('cy_cam_mid', 'CAM 04 MID SWITCHBACK', -13.0, 4.8, 2.2, 'x', 1, new Vector3(6.0, 1.8, 4.0));
  addWallCctv('cy_cam_pit_n', 'CAM 05 DRYDOCK NORTH', 51.8, 4.4, -15.0, 'x', -1, new Vector3(39.0, -0.5, 0.0));
  addWallCctv('cy_cam_pit_s', 'CAM 06 DRYDOCK SOUTH', 51.8, 4.4, 15.0, 'x', -1, new Vector3(39.0, -0.5, 0.0));

  const rooms: Array<[string, string, 'B1' | '1F' | '2F', number, number, number, number, number, number]> = [
    ['cy_catwalk_2f', 'CONTAINER CATWALK', '2F', -23.0, 2.9, -15.5, 23.0, 6.5, 14.2],
    ['cy_drydock_b1', 'EAST DRYDOCK SUMP', 'B1', 30.0, -1.8, -18.0, 48.0, 4.5, 18.0],
    ['cy_tanks_n', 'NW TANK FARM', '1F', -51.8, 0, -37.8, -26.0, 9.0, 0.0],
    ['cy_tanks_s', 'SW TANK FARM', '1F', -51.8, 0, 0.0, -26.0, 9.0, 37.8],
    ['cy_n_pier', 'NORTH PIER CANYON', '1F', -26.0, 0, -37.8, 51.8, 8.0, -23.0],
    ['cy_customs', 'CUSTOMS X-RAY BAY', '1F', -10.0, 0, -17.0, 6.0, 5.2, -7.0],
    ['cy_mid_w', 'WEST CONTAINER CANYON', '1F', -26.0, 0, -23.0, -10.0, 8.0, 20.0],
    ['cy_mid_c', 'MID SWITCHBACK YARD', '1F', -10.0, 0, -7.0, 19.5, 8.0, 20.0],
    ['cy_mid_e', 'EAST DOCK APPROACH', '1F', 19.5, 0, -23.0, 30.0, 8.0, 20.0],
    ['cy_s_alley', 'SOUTH PIPELINE ALLEY', '1F', -26.0, 0, 20.0, 51.8, 8.0, 37.8],
    ['cy_e_wharf', 'EAST WHARF OVERLOOK', '1F', 48.0, 0, -18.0, 51.8, 8.0, 18.0],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: floor === '2F' ? 'metal' : 'concrete' });
  }

  const portals: Array<[string, string, string, [number, number, number]]> = [
    ['p_tf_ns', 'cy_tanks_n', 'cy_tanks_s', [-42.0, 1.5, 0.0]],
    ['p_tf_np', 'cy_tanks_n', 'cy_n_pier', [-26.0, 1.5, -31.5]],
    ['p_tf_mw', 'cy_tanks_n', 'cy_mid_w', [-26.0, 1.5, -7.0]],
    ['p_tf_sp', 'cy_tanks_s', 'cy_s_alley', [-26.0, 1.5, 31.5]],
    ['p_np_cust', 'cy_n_pier', 'cy_customs', [-2.0, 1.5, -17.0]],
    ['p_cust_mid', 'cy_customs', 'cy_mid_c', [-2.0, 1.5, -7.0]],
    ['p_mw_mid', 'cy_mid_w', 'cy_mid_c', [-10.0, 1.5, 6.0]],
    ['p_mid_me', 'cy_mid_c', 'cy_mid_e', [19.5, 1.5, 0.0]],
    ['p_me_pit', 'cy_mid_e', 'cy_drydock_b1', [30.0, 0.2, 0.0]],
    ['p_np_pit', 'cy_n_pier', 'cy_drydock_b1', [39.0, 0.2, -18.0]],
    ['p_sp_pit', 'cy_s_alley', 'cy_drydock_b1', [39.0, 0.2, 18.0]],
    ['p_pit_wh', 'cy_drydock_b1', 'cy_e_wharf', [48.0, 1.2, 0.0]],
    ['p_mid_cat', 'cy_mid_c', 'cy_catwalk_2f', [0.0, 3.2, 6.0]],
  ];
  for (const [id, roomA, roomB, pos] of portals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  // 24 Geometry-verified spawn points across Tank Farm, 3 Container Tracks, Catwalk & Drydock Pit
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'cy_sp_a01', label: 'WEST TANK GATE', team: 'attacker', position: new Vector3(-47.5, 0.02, -7.0), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a02', label: 'NW SILO LANE', team: 'attacker', position: new Vector3(-47.0, 0.02, -29.0), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a03', label: 'NORTH SILO PASS', team: 'attacker', position: new Vector3(-34.0, 0.02, -31.5), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a04', label: 'SW SILO ALLEY', team: 'attacker', position: new Vector3(-47.0, 0.02, 16.5), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a05', label: 'SOUTH SILO TURN', team: 'attacker', position: new Vector3(-34.0, 0.02, 32.0), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a06', label: 'WEST MANIFOLD', team: 'attacker', position: new Vector3(-28.5, 0.02, 0.0), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a07', label: 'NORTH PIER WEST', team: 'attacker', position: new Vector3(-16.0, 0.02, -32.2), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a08', label: 'WEST CANYON N', team: 'attacker', position: new Vector3(-18.5, 0.02, -20.0), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a09', label: 'WEST CANYON MID', team: 'attacker', position: new Vector3(-19.0, 0.02, 5.8), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a10', label: 'SOUTH ALLEY WEST', team: 'attacker', position: new Vector3(-19.5, 0.02, 30.5), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a11', label: 'CUSTOMS WEST LANE', team: 'attacker', position: new Vector3(-7.0, 0.02, -12.0), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_a12', label: '2F SW CONTAINER', team: 'attacker', position: new Vector3(-18.0, CAT_Y + 0.02, 11.2), yawRad: -Math.PI * 0.5 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'cy_sp_d01', label: 'EAST WHARF N', team: 'defender', position: new Vector3(49.8, 0.02, -12.0), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d02', label: 'EAST WHARF S', team: 'defender', position: new Vector3(49.8, 0.02, 12.0), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d03', label: 'B1 DRYDOCK NORTH', team: 'defender', position: new Vector3(36.0, PIT_Y + 0.02, -7.5), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d04', label: 'B1 DRYDOCK SOUTH', team: 'defender', position: new Vector3(36.0, PIT_Y + 0.02, 7.5), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d05', label: 'NORTH PIER EAST', team: 'defender', position: new Vector3(36.0, 0.02, -32.2), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d06', label: 'NE DOCK LANE', team: 'defender', position: new Vector3(35.0, 0.02, -20.5), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d07', label: 'SOUTH ALLEY EAST', team: 'defender', position: new Vector3(36.0, 0.02, 32.0), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d08', label: 'SE DOCK LANE', team: 'defender', position: new Vector3(34.0, 0.02, 20.2), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d09', label: 'EAST APPROACH N', team: 'defender', position: new Vector3(24.5, 0.02, -4.5), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d10', label: 'EAST APPROACH S', team: 'defender', position: new Vector3(24.5, 0.02, 16.0), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d11', label: 'MID SWITCHBACK E', team: 'defender', position: new Vector3(8.5, 0.02, 1.5), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_d12', label: '2F NE CONTAINER', team: 'defender', position: new Vector3(17.5, CAT_Y + 0.02, -12.5), yawRad: Math.PI * 0.5 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-47.5, 0.14, -7.0), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(49.8, 0.14, 12.0), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(-19.5, 0.14, 30.5), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'cy_circuit_core',
      label: 'Customs Bay & Sunken Drydock',
      floorLabel: 'B1 / 1F / 2F',
      siteA: { callout: '1F CUSTOMS X-RAY BAY', floor: '1F', center: new Vector3(-2.5, 0, -12.0), radiusM: 3.5 },
      siteB: { callout: 'B1 EAST DRYDOCK SUMP', floor: 'B1', center: new Vector3(39.0, PIT_Y, 0.0), radiusM: 3.6 },
      defenderSpawns,
    },
    false,
  );

  // 44 Continuous Multi-Elevation Patrol Waypoints (Tank Farm + 3 Container Tracks + 2F Catwalk + B1 Drydock!)
  const waypoints: Array<[string, 'B1' | '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_cy_tf1', '1F', 'roam', -47.2, 0, -29.0],
    ['wp_cy_tf2', '1F', 'roam', -47.2, 0, -7.0],
    ['wp_cy_tf3', '1F', 'roam', -47.2, 0, 12.0],
    ['wp_cy_tf4', '1F', 'roam', -47.2, 0, 29.0],
    ['wp_cy_tf5', '1F', 'roam', -33.0, 0, -31.5],
    ['wp_cy_tf6', '1F', 'roam', -33.0, 0, -15.0],
    ['wp_cy_tf7', '1F', 'roam', -29.0, 0, 0.0],
    ['wp_cy_tf8', '1F', 'roam', -33.0, 0, 15.0],
    ['wp_cy_tf9', '1F', 'roam', -33.0, 0, 31.5],
    ['wp_cy_np1', '1F', 'roam', -20.0, 0, -32.2],
    ['wp_cy_np2', '1F', 'roam', -6.0, 0, -32.2],
    ['wp_cy_np3', '1F', 'roam', 8.0, 0, -32.2],
    ['wp_cy_np4', '1F', 'roam', 24.0, 0, -32.2],
    ['wp_cy_np5', '1F', 'roam', 39.0, 0, -32.2],
    ['wp_cy_np6', '1F', 'roam', 47.0, 0, -22.0],
    ['wp_cy_sp1', '1F', 'roam', -20.0, 0, 31.5],
    ['wp_cy_sp2', '1F', 'roam', -6.0, 0, 31.5],
    ['wp_cy_sp3', '1F', 'roam', 8.0, 0, 31.5],
    ['wp_cy_sp4', '1F', 'roam', 22.0, 0, 31.5],
    ['wp_cy_sp5', '1F', 'roam', 39.0, 0, 31.5],
    ['wp_cy_sp6', '1F', 'roam', 47.0, 0, 20.5],
    ['wp_cy_c1', '1F', 'approach', -19.0, 0, -20.0],
    ['wp_cy_c2', '1F', 'approach', -19.0, 0, -6.5],
    ['wp_cy_c3', '1F', 'approach', -19.0, 0, 5.8],
    ['wp_cy_c4', '1F', 'approach', -19.0, 0, 17.2],
    ['wp_cy_c5', '1F', 'approach', -2.0, 0, -20.0],
    ['wp_cy_c6', '1F', 'anchor', -2.0, 0, -12.0],
    ['wp_cy_c7', '1F', 'approach', -2.0, 0, -3.5],
    ['wp_cy_c8', '1F', 'approach', -6.0, 0, 6.0],
    ['wp_cy_c9', '1F', 'approach', 8.5, 0, -4.5],
    ['wp_cy_c10', '1F', 'approach', 8.5, 0, 6.0],
    ['wp_cy_c11', '1F', 'approach', 11.0, 0, 16.5],
    ['wp_cy_c12', '1F', 'approach', 25.5, 0, -20.0],
    ['wp_cy_c13', '1F', 'approach', 25.5, 0, -3.5],
    ['wp_cy_c14', '1F', 'approach', 25.5, 0, 16.0],
    ['wp_cy_wh1', '1F', 'roam', 49.8, 0, 0.0],
    ['wp_cy_pit1', 'B1', 'anchor', 39.0, PIT_Y, -10.5],
    ['wp_cy_pit2', 'B1', 'anchor', 39.0, PIT_Y, 0.0],
    ['wp_cy_pit3', 'B1', 'anchor', 39.0, PIT_Y, 10.5],
    ['wp_cy_pit4', 'B1', 'roam', 45.8, PIT_Y, -7.0],
    ['wp_cy_pit5', 'B1', 'roam', 45.8, PIT_Y, 7.0],
    ['wp_cy_cat1', '2F', 'anchor', -18.0, CAT_Y, 11.2],
    ['wp_cy_cat2', '2F', 'anchor', 1.5, CAT_Y, 6.1],
    ['wp_cy_cat3', '2F', 'anchor', 17.5, CAT_Y, -12.5],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(-28.5, 1.6, 0.0),
    initialSitePairIndex,
  });
}
