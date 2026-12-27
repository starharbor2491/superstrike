import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * KILLBOX FACTORY — Oversized Asymmetric Figure-8 Twin-Loop Heavy Foundry & Turbine Plant (96m x 78m)
 *
 * Macro Topology (100% distinct from Cargo Refinery, Helios Metro, and Mirage Tunnels):
 *  - Twin interconnected closed industrial loops (West Foundry Loop in warm sodium orange +
 *    East Assembly Loop in cool cyan fluorescent) converging on a soaring 9.4m skylit
 *    Central Turbine Hall (28m x 32m) with twin steam turbines & diagonal volumetric sunbeams.
 *  - Full-length North-South 2F Steel Gantry Spine (y = 3.2m) reached via 4 wide staircases,
 *    branching into a cantilevered East 2F Control Booth with shatterable observation windows.
 *  - TTK-grade architectural detailing (0 extra draw calls via material-bucket quadrant merging):
 *    forged Sobel-normal + ORM + WorldSurfacePlugin wet-puddle floors, baseboard grime & macro
 *    anti-tiling, recessed doorway casings, overhead pipe bundles, galvanized HVAC ducts,
 *    hanging catenary cables, floor drainage grate trenches, wall electrical breaker panels,
 *    6 framed breachable soft-wall cuts, 12 all-material voxel covers, 12 dynamic Havok props,
 *    22 clustered lights, 6 flush wall CCTVs, 24 spawns, and 44 continuous-patrol waypoints.
 */
export function buildKillboxMazeMap(
  scene: Scene,
  assetRegistry: TacticalAssetRegistry | undefined,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'killbox_maze', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0014;
  scene.fogColor = new Color3(0.28, 0.38, 0.50);

  // Overcast northern industrial daylight streaming through clerestory skylight trusses
  b.addSkyBackdrop('#1d2e42', '#4c6985', '#87a2ba');
  b.configureVolumetricShafts(new Color3(0.88, 0.94, 1.0), 0.14);

  // =========================================================================
  // 1. MULTI-CHANNEL FORGED PBR PALETTE (Sobel Normals + ORM + WorldSurfacePlugin)
  // =========================================================================
  const floorWetConc = b.forgeMaterial('kb_floor_wet', 'wet_concrete_floor', {
    baseHex: '#5c646e',
    accentHex: '#2f353d',
    seed: 101,
    normalStrength: 2.2,
    roughnessScale: 0.96,
    uvScale: 0.65,
    worldSurface: { macroBreakup: 0.72, creviceGrime: 0.30, wetPuddles: 0.44, topDust: 0.08 },
  });
  const floorGrate = b.forgeMaterial('kb_floor_grate', 'diamond_plate', {
    baseHex: '#434b55',
    accentHex: '#1f252c',
    seed: 105,
    normalStrength: 2.8,
    metallicBase: 0.62,
    uvScale: 1.15,
    worldSurface: { macroBreakup: 0.48, creviceGrime: 0.36, wetPuddles: 0.15, topDust: 0.12 },
  });
  const wallFormwork = b.forgeMaterial('kb_wall_conc', 'formwork_concrete', {
    baseHex: '#848c96',
    accentHex: '#4f5762',
    seed: 112,
    normalStrength: 2.5,
    uvScale: 0.85,
    castShadow: true,
    worldSurface: { macroBreakup: 0.75, creviceGrime: 0.68, wetPuddles: 0.0, topDust: 0.28 },
  });
  const wallFoundryBrick = b.forgeMaterial('kb_wall_brick', 'tactical_brick', {
    baseHex: '#884c3c',
    accentHex: '#4d2b22',
    seed: 118,
    normalStrength: 2.8,
    uvScale: 1.05,
    castShadow: true,
    worldSurface: { macroBreakup: 0.68, creviceGrime: 0.72, wetPuddles: 0.0, topDust: 0.25 },
  });
  const wallAssemblySteel = b.forgeMaterial('kb_wall_steel', 'painted_steel_panel', {
    baseHex: '#4e5d6c',
    accentHex: '#2b3642',
    seed: 124,
    normalStrength: 1.65,
    metallicBase: 0.44,
    uvScale: 0.90,
    castShadow: true,
    worldSurface: { macroBreakup: 0.58, creviceGrime: 0.56, wetPuddles: 0.0, topDust: 0.20 },
  });
  const steelDark = b.forgeMaterial('kb_steel_dark', 'brushed_metal_trim', {
    baseHex: '#2d343e',
    accentHex: '#181e26',
    seed: 131,
    normalStrength: 1.35,
    metallicBase: 0.70,
    uvScale: 1.0,
    castShadow: true,
    worldSurface: { macroBreakup: 0.45, creviceGrime: 0.45, wetPuddles: 0.0, topDust: 0.18 },
  });
  const steelPipe = b.forgeMaterial('kb_steel_pipe', 'brushed_metal_trim', {
    baseHex: '#828e9b',
    accentHex: '#505b66',
    seed: 137,
    normalStrength: 2.0,
    metallicBase: 0.78,
    uvScale: 1.0,
    castShadow: true,
    worldSurface: { macroBreakup: 0.40, creviceGrime: 0.38, wetPuddles: 0.0, topDust: 0.16 },
  });
  const hazardSteel = b.forgeMaterial('kb_hazard', 'hazard_stripe', {
    baseHex: '#d9911e',
    accentHex: '#1d2126',
    seed: 141,
    normalStrength: 1.8,
    metallicBase: 0.35,
    uvScale: 1.1,
    worldSurface: { macroBreakup: 0.35, creviceGrime: 0.45, wetPuddles: 0.0, topDust: 0.18 },
  });
  const ceilingSlab = b.forgeMaterial('kb_ceil', 'acoustic_ceiling', {
    baseHex: '#373e47',
    accentHex: '#20262e',
    seed: 149,
    normalStrength: 2.2,
    uvScale: 0.95,
    castShadow: true,
    worldSurface: { macroBreakup: 0.55, creviceGrime: 0.25, wetPuddles: 0.0, topDust: 0.0 },
  });
  const woodCrateMat = b.forgeMaterial('kb_wood', 'plywood_softwall', {
    baseHex: '#846241',
    accentHex: '#503923',
    seed: 155,
    normalStrength: 2.4,
    uvScale: 1.0,
    worldSurface: { macroBreakup: 0.50, creviceGrime: 0.48, wetPuddles: 0.0, topDust: 0.22 },
  });
  const ventGrate = b.forgeMaterial('kb_vent', 'vent_louver_grate', {
    baseHex: '#4a535e',
    accentHex: '#1d2228',
    seed: 161,
    normalStrength: 3.0,
    metallicBase: 0.65,
    uvScale: 1.2,
    worldSurface: { macroBreakup: 0.38, creviceGrime: 0.40, wetPuddles: 0.0, topDust: 0.15 },
  });

  const glowAmber = b.makeFlatMaterial('kb_glow_amber', [1.0, 0.78, 0.42], 0.16, 0.04);
  glowAmber.emissiveColor = new Color3(1.15, 0.72, 0.28);
  const glowCyan = b.makeFlatMaterial('kb_glow_cyan', [0.54, 0.90, 1.0], 0.16, 0.04);
  glowCyan.emissiveColor = new Color3(0.36, 0.88, 1.15);
  const glowWhite = b.makeFlatMaterial('kb_glow_white', [0.96, 0.98, 1.0], 0.14, 0.04);
  glowWhite.emissiveColor = new Color3(1.0, 1.04, 1.10);

  const WALL_H = 6.8;
  const TUN_H = 4.6;
  const HALL_H = 9.4;
  const CAT_Y = 3.2;

  const addBlock = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    h = WALL_H,
    mat = wallFormwork,
  ): void => {
    b.addDetailedWall({
      name,
      x0,
      y0: 0,
      z0,
      x1,
      y1: h,
      z1,
      wallMat: mat,
      trimMat: steelDark,
      pilasterSpacing: 7.2,
      baseboardH: 0.28,
      crownH: 0.24,
      castShadow: true,
    });
  };

  const addCeilingLightBar = (
    id: string,
    cx: number,
    ceilingBottomY: number,
    cz: number,
    alongX: boolean,
    color: [number, number, number],
    intensity: number,
    range: number,
    shootable = false,
  ): void => {
    const hw = alongX ? 1.1 : 0.18;
    const hd = alongX ? 0.18 : 1.1;
    b.addDeco(`${id}_hous`, cx - hw, ceilingBottomY - 0.06, cz - hd, cx + hw, ceilingBottomY, cz + hd, steelDark, false);
    if (!shootable) {
      const glow = color[2] > color[0] + 0.12 ? glowCyan : color[0] > color[2] + 0.12 ? glowAmber : glowWhite;
      b.addDeco(`${id}_tube`, cx - hw + 0.08, ceilingBottomY - 0.10, cz - hd + 0.05, cx + hw - 0.08, ceilingBottomY - 0.055, cz + hd - 0.05, glow, false);
    }
    b.addRoomLight({
      id,
      position: new Vector3(cx, ceilingBottomY - 0.55, cz),
      color,
      intensity,
      range,
      shootableFixture: shootable,
      ceilingY: ceilingBottomY,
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
      const px0 = outSign > 0 ? wx - 0.05 : wx - 0.08;
      const px1 = outSign > 0 ? wx + 0.08 : wx + 0.05;
      const ax0 = outSign > 0 ? wx - 0.02 : wx - 0.22;
      const ax1 = outSign > 0 ? wx + 0.22 : wx + 0.02;
      b.addDeco(`${id}_pl`, px0, wy - 0.16, wz - 0.16, px1, wy + 0.16, wz + 0.16, steelDark, false);
      b.addDeco(`${id}_ar`, ax0, wy - 0.06, wz - 0.06, ax1, wy + 0.06, wz + 0.06, steelDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wx + outSign * 0.18, wy, wz), lookTarget });
    } else {
      const pz0 = outSign > 0 ? wz - 0.05 : wz - 0.08;
      const pz1 = outSign > 0 ? wz + 0.08 : wz + 0.05;
      const az0 = outSign > 0 ? wz - 0.02 : wz - 0.22;
      const az1 = outSign > 0 ? wz + 0.22 : wz + 0.02;
      b.addDeco(`${id}_pl`, wx - 0.16, wy - 0.16, pz0, wx + 0.16, wy + 0.16, pz1, steelDark, false);
      b.addDeco(`${id}_ar`, wx - 0.06, wy - 0.06, az0, wx + 0.06, wy + 0.06, az1, steelDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wx, wy, wz + outSign * 0.18), lookTarget });
    }
  };

  // =========================================================================
  // 2. MASSIVE WET-CONCRETE SLAB, DRAINAGE GRATES & OUTER PERIMETER (96m x 78m)
  // =========================================================================
  b.addSolid('kb_floor_main', -48.5, -0.4, -39.5, 48.5, 0.0, 39.5, floorWetConc, 'concrete', true, false);

  // Flush floor drainage grate trenches running cleanly down main industrial spines (0 extra DC!)
  b.addFloorGrateTrench({ name: 'kb_gr_n', x0: -44.0, z0: -36.0, x1: 44.0, z1: -35.1, floorY: 0, grateMat: floorGrate, curbMat: steelDark });
  b.addFloorGrateTrench({ name: 'kb_gr_s', x0: -44.0, z0: 35.1, x1: 44.0, z1: 36.0, floorY: 0, grateMat: floorGrate, curbMat: steelDark });
  b.addFloorGrateTrench({ name: 'kb_gr_w', x0: -44.9, z0: -33.0, x1: -44.0, z1: 33.0, floorY: 0, grateMat: floorGrate, curbMat: steelDark });
  b.addFloorGrateTrench({ name: 'kb_gr_e', x0: 44.0, z0: -33.0, x1: 44.9, z1: 33.0, floorY: 0, grateMat: floorGrate, curbMat: steelDark });
  b.addFloorGrateTrench({ name: 'kb_gr_hall_w', x0: -12.6, z0: -14.5, x1: -11.7, z1: 14.5, floorY: 0, grateMat: floorGrate, curbMat: steelDark });
  b.addFloorGrateTrench({ name: 'kb_gr_hall_e', x0: 11.7, z0: -14.5, x1: 12.6, z1: 14.5, floorY: 0, grateMat: floorGrate, curbMat: steelDark });
  // Hazard guide bands marking the Central Turbine Hall safety perimeter
  b.addDeco('kb_hz_n', -13.6, 0.006, -15.85, 13.6, 0.018, -15.55, hazardSteel, false);
  b.addDeco('kb_hz_s', -13.6, 0.006, 15.55, 13.6, 0.018, 15.85, hazardSteel, false);

  // Perimeter Factory Curtain Walls (West half Foundry Brick, East half Assembly Steel + Formwork Concrete)
  addBlock('perim_n_w', -48.5, -39.5, 0.0, -38.8, WALL_H + 0.6, wallFoundryBrick);
  addBlock('perim_n_e', 0.0, -39.5, 48.5, -38.8, WALL_H + 0.6, wallAssemblySteel);
  addBlock('perim_s_w', -48.5, 38.8, 0.0, 39.5, WALL_H + 0.6, wallFoundryBrick);
  addBlock('perim_s_e', 0.0, 38.8, 48.5, 39.5, WALL_H + 0.6, wallAssemblySteel);
  addBlock('perim_w', -48.5, -38.8, -47.8, 38.8, WALL_H + 0.6, wallFoundryBrick);
  addBlock('perim_e', 47.8, -38.8, 48.5, 38.8, WALL_H + 0.6, wallAssemblySteel);

  // Staggered anti-snipe baffle piers along the 96m outer tunnels (breaks full-length railgun lanes cleanly)
  addBlock('kb_baf_n1', -21.5, -38.8, -18.5, -36.4, TUN_H, wallFoundryBrick);
  addBlock('kb_baf_n2', -1.8, -38.8, 1.8, -36.2, TUN_H, wallFormwork);
  addBlock('kb_baf_n3', 20.5, -38.8, 23.5, -36.4, TUN_H, wallAssemblySteel);
  addBlock('kb_baf_s1', -23.5, 36.4, -20.5, 38.8, TUN_H, wallFoundryBrick);
  addBlock('kb_baf_s2', -1.8, 36.2, 1.8, 38.8, TUN_H, wallFormwork);
  addBlock('kb_baf_s3', 18.5, 36.4, 21.5, 38.8, TUN_H, wallAssemblySteel);
  addBlock('kb_baf_w1', -47.8, -22.5, -45.4, -19.8, TUN_H, wallFormwork);
  addBlock('kb_baf_w2', -47.8, 1.0, -45.4, 3.8, TUN_H, wallFoundryBrick);
  addBlock('kb_baf_e1', 45.4, -4.0, 47.8, -1.2, TUN_H, wallAssemblySteel);
  addBlock('kb_baf_e2', 45.4, 19.8, 47.8, 22.5, TUN_H, wallFormwork);

  // =========================================================================
  // 3. ASYMMETRIC FIGURE-8 TWIN-LOOP MASONRY BLOCKS
  // =========================================================================
  // WEST FOUNDRY LOOP (Brick + Formwork Concrete)
  // NW Compressor Bay block (split x=-35.5..-31.5 by Soft Wall #6)
  addBlock('blk_nw_comp_w', -41.0, -32.2, -35.5, -14.5, WALL_H, wallFoundryBrick);
  addBlock('blk_nw_comp_e', -31.5, -32.2, -26.0, -14.5, WALL_H, wallFormwork);
  // West Mid block (split z=-1.8..+1.8 by Soft Wall #2)
  addBlock('blk_w_mid_n', -41.0, -8.5, -26.0, -1.8, WALL_H, wallFoundryBrick);
  addBlock('blk_w_mid_s', -41.0, 1.8, -26.0, 8.5, WALL_H, wallFormwork);
  // SW Loading Bay block (leaves spacious loading dock bay z=24.5..32.2 for SWAT BearCat!)
  addBlock('blk_sw_dock', -41.0, 14.5, -26.0, 24.5, WALL_H, wallFoundryBrick);

  // West Inner Spine (separates West Inner Foundry Lane x=-26..-20 from Central Hall x=-14..+14)
  addBlock('blk_nw_in', -20.0, -32.2, -14.0, -14.5, WALL_H, wallFormwork);
  addBlock('blk_w_in_n', -20.0, -8.5, -14.0, -1.8, WALL_H, wallFoundryBrick);
  addBlock('blk_w_in_s', -20.0, 1.8, -14.0, 8.5, WALL_H, wallFormwork); // gap z=-1.8..1.8 -> Soft Wall #3
  addBlock('blk_sw_in', -20.0, 14.5, -14.0, 32.2, WALL_H, wallFoundryBrick);

  // North & South Central Hall Threshold Blocks
  addBlock('blk_n_hall_w', -7.5, -32.2, -1.8, -16.0, WALL_H, wallFormwork);
  addBlock('blk_n_hall_e', 1.8, -32.2, 7.5, -16.0, WALL_H, wallFormwork); // gap x=-1.8..1.8 -> Soft Wall #1
  addBlock('blk_s_hall_w', -7.5, 16.0, -2.0, 32.2, WALL_H, wallFormwork);
  addBlock('blk_s_hall_e', 2.0, 16.0, 7.5, 32.2, WALL_H, wallFormwork); // gap x=-2.0..2.0 -> Glass Airlock

  // EAST ASSEMBLY LOOP (Painted Steel + Formwork Concrete)
  addBlock('blk_ne_in', 14.0, -32.2, 20.0, -14.5, WALL_H, wallAssemblySteel);
  addBlock('blk_e_in_n', 14.0, -8.5, 20.0, -1.8, WALL_H, wallFormwork);
  addBlock('blk_e_in_s', 14.0, 1.8, 20.0, 8.5, WALL_H, wallAssemblySteel); // gap z=-1.8..1.8 -> Soft Wall #4
  addBlock('blk_se_in', 14.0, 14.5, 20.0, 32.2, WALL_H, wallFormwork);

  // NE Coolant Pipe Bay (leaves open Coolant Gallery plaza z=-32.2..-25.5!)
  addBlock('blk_ne_cool', 26.0, -25.5, 41.0, -14.5, WALL_H, wallAssemblySteel);
  // East Mid Generator block (split z=-1.8..+1.8 by Soft Wall #5)
  addBlock('blk_e_mid_n', 26.0, -8.5, 41.0, -1.8, WALL_H, wallAssemblySteel);
  addBlock('blk_e_mid_s', 26.0, 1.8, 41.0, 8.5, WALL_H, wallFormwork);
  // SE Substation block (leaves open Substation equipment bay z=25.5..32.2!)
  addBlock('blk_se_sub', 26.0, 14.5, 41.0, 25.5, WALL_H, wallAssemblySteel);

  // Recessed Industrial Doorway Casings framing all 8 major cross-tunnel entries into the Central Turbine Hall!
  b.addRecessedDoorway({ name: 'kb_dr_nw_h', cx: -14.0, floorY: 0, cz: -11.5, width: 5.4, height: 3.9, wallThickness: 0.5, alongX: false, frameMat: steelDark, accentMat: hazardSteel });
  b.addRecessedDoorway({ name: 'kb_dr_sw_h', cx: -14.0, floorY: 0, cz: 11.5, width: 5.4, height: 3.9, wallThickness: 0.5, alongX: false, frameMat: steelDark, accentMat: hazardSteel });
  b.addRecessedDoorway({ name: 'kb_dr_ne_h', cx: 14.0, floorY: 0, cz: -11.5, width: 5.4, height: 3.9, wallThickness: 0.5, alongX: false, frameMat: steelDark, accentMat: hazardSteel });
  b.addRecessedDoorway({ name: 'kb_dr_se_h', cx: 14.0, floorY: 0, cz: 11.5, width: 5.4, height: 3.9, wallThickness: 0.5, alongX: false, frameMat: steelDark, accentMat: hazardSteel });
  b.addRecessedDoorway({ name: 'kb_dr_nw_n', cx: -10.75, floorY: 0, cz: -16.0, width: 5.6, height: 4.1, wallThickness: 0.5, alongX: true, frameMat: steelDark, accentMat: hazardSteel });
  b.addRecessedDoorway({ name: 'kb_dr_ne_n', cx: 10.75, floorY: 0, cz: -16.0, width: 5.6, height: 4.1, wallThickness: 0.5, alongX: true, frameMat: steelDark, accentMat: hazardSteel });
  b.addRecessedDoorway({ name: 'kb_dr_sw_s', cx: -10.75, floorY: 0, cz: 16.0, width: 5.6, height: 4.1, wallThickness: 0.5, alongX: true, frameMat: steelDark, accentMat: hazardSteel });
  b.addRecessedDoorway({ name: 'kb_dr_se_s', cx: 10.75, floorY: 0, cz: 16.0, width: 5.6, height: 4.1, wallThickness: 0.5, alongX: true, frameMat: steelDark, accentMat: hazardSteel });

  // =========================================================================
  // 4. ENCLOSED TUNNEL ROOFS, CLERESTORY SKYLIGHT, PIPES, HVAC & CABLES
  // =========================================================================
  // Outer ring ceilings (y = 4.6m)
  b.addSolid('roof_n_out', -48.2, TUN_H, -39.2, 48.2, TUN_H + 0.36, -32.0, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_s_out', -48.2, TUN_H, 32.0, 48.2, TUN_H + 0.36, 39.2, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_w_out', -48.2, TUN_H, -32.0, -40.8, TUN_H + 0.36, 32.0, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_e_out', 40.8, TUN_H, -32.0, 48.2, TUN_H + 0.36, 32.0, ceilingSlab, 'concrete', false, true);
  // Inner lane & bay ceilings
  b.addSolid('roof_w_in', -26.2, TUN_H, -32.0, -19.8, TUN_H + 0.36, 32.0, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_e_in', 19.8, TUN_H, -32.0, 26.2, TUN_H + 0.36, 32.0, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_w_x1', -41.0, TUN_H, -14.7, -14.5, TUN_H + 0.36, -8.3, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_w_x2', -41.0, TUN_H, 8.3, -14.5, TUN_H + 0.36, 14.7, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_w_xc', -41.0, TUN_H, -2.0, -14.5, TUN_H + 0.36, 2.0, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_e_x1', 14.5, TUN_H, -14.7, 41.0, TUN_H + 0.36, -8.3, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_e_x2', 14.5, TUN_H, 8.3, 41.0, TUN_H + 0.36, 14.7, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_e_xc', 14.5, TUN_H, -2.0, 41.0, TUN_H + 0.36, 2.0, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_nw_cut', -35.8, TUN_H, -32.2, -31.2, TUN_H + 0.36, -14.5, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_sw_bay', -41.0, TUN_H + 1.2, 24.3, -26.0, TUN_H + 1.56, 32.2, ceilingSlab, 'concrete', false, true);
  b.addDeco('roof_sw_fk_w', -41.0, TUN_H, 24.5, -40.65, TUN_H + 1.2, 32.2, steelDark, false);
  b.addDeco('roof_sw_fk_e', -26.35, TUN_H, 24.5, -26.0, TUN_H + 1.2, 32.2, steelDark, false);
  b.addDeco('roof_sw_fk_s', -41.0, TUN_H, 31.85, -26.0, TUN_H + 1.2, 32.2, steelDark, false);
  b.addSolid('roof_ne_bay', 26.0, TUN_H + 1.0, -32.2, 41.0, TUN_H + 1.36, -25.3, ceilingSlab, 'concrete', false, true);
  b.addDeco('roof_ne_fk_w', 26.0, TUN_H, -32.2, 26.35, TUN_H + 1.0, -25.5, steelDark, false);
  b.addDeco('roof_ne_fk_e', 40.65, TUN_H, -32.2, 41.0, TUN_H + 1.0, -25.5, steelDark, false);
  b.addDeco('roof_ne_fk_n', 26.0, TUN_H, -32.2, 41.0, TUN_H + 1.0, -31.85, steelDark, false);
  b.addSolid('roof_se_bay', 26.0, TUN_H + 1.0, 25.3, 41.0, TUN_H + 1.36, 32.2, ceilingSlab, 'concrete', false, true);
  b.addDeco('roof_se_fk_w', 26.0, TUN_H, 25.5, 26.35, TUN_H + 1.0, 32.2, steelDark, false);
  b.addDeco('roof_se_fk_e', 40.65, TUN_H, 25.5, 41.0, TUN_H + 1.0, 32.2, steelDark, false);
  b.addDeco('roof_se_fk_s', 26.0, TUN_H, 31.85, 41.0, TUN_H + 1.0, 32.2, steelDark, false);
  b.addSolid('roof_n_mid', -14.2, TUN_H, -32.2, 14.2, TUN_H + 0.36, -16.5, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_s_mid', -14.2, TUN_H, 16.5, 14.2, TUN_H + 0.36, 32.2, ceilingSlab, 'concrete', false, true);

  // Solid Central Turbine Hall Perimeter Transom Spandrels & Doorway Cheeks (seals y=3.9..6.8 around all 4 hall walls & backs N/S signs!)
  // North Hall perimeter (z=-16.5..-16.0)
  b.addSolid('hall_sp_n_w', -14.0, 4.1, -16.5, -7.5, WALL_H, -16.0, wallFormwork, 'concrete', false);
  b.addSolid('hall_ch_nw1', -14.0, 0, -16.5, -13.55, 4.1, -16.0, wallFormwork, 'concrete');
  b.addSolid('hall_ch_nw2', -7.95, 0, -16.5, -7.5, 4.1, -16.0, wallFormwork, 'concrete');
  b.addSolid('hall_sp_n_mid', -1.8, TUN_H, -16.5, 1.8, WALL_H, -16.0, wallFormwork, 'concrete', false);
  b.addSolid('hall_sp_n_e', 7.5, 4.1, -16.5, 14.0, WALL_H, -16.0, wallFormwork, 'concrete', false);
  b.addSolid('hall_ch_ne1', 7.5, 0, -16.5, 7.95, 4.1, -16.0, wallFormwork, 'concrete');
  b.addSolid('hall_ch_ne2', 13.55, 0, -16.5, 14.0, 4.1, -16.0, wallFormwork, 'concrete');
  // South Hall perimeter (z=+16.0..+16.5)
  b.addSolid('hall_sp_s_w', -14.0, 4.1, 16.0, -7.5, WALL_H, 16.5, wallFormwork, 'concrete', false);
  b.addSolid('hall_ch_sw1', -14.0, 0, 16.0, -13.55, 4.1, 16.5, wallFormwork, 'concrete');
  b.addSolid('hall_ch_sw2', -7.95, 0, 16.0, -7.5, 4.1, 16.5, wallFormwork, 'concrete');
  b.addSolid('hall_sp_s_mid', -2.0, TUN_H, 16.0, 2.0, WALL_H, 16.5, wallFormwork, 'concrete', false);
  b.addSolid('hall_sp_s_e', 7.5, 4.1, 16.0, 14.0, WALL_H, 16.5, wallFormwork, 'concrete', false);
  b.addSolid('hall_ch_se1', 7.5, 0, 16.0, 7.95, 4.1, 16.5, wallFormwork, 'concrete');
  b.addSolid('hall_ch_se2', 13.55, 0, 16.0, 14.0, 4.1, 16.5, wallFormwork, 'concrete');
  // West Hall perimeter (x=-14.5..-14.0)
  b.addSolid('hall_sp_w_n', -14.5, 3.9, -14.5, -14.0, WALL_H, -8.5, wallFormwork, 'concrete', false);
  b.addSolid('hall_ch_wn1', -14.5, 0, -14.5, -14.0, 3.9, -14.2, wallFormwork, 'concrete');
  b.addSolid('hall_ch_wn2', -14.5, 0, -8.8, -14.0, 3.9, -8.5, wallFormwork, 'concrete');
  b.addSolid('hall_sp_w_mid', -14.5, TUN_H, -1.8, -14.0, WALL_H, 1.8, wallFormwork, 'concrete', false);
  b.addSolid('hall_sp_w_s', -14.5, 3.9, 8.5, -14.0, WALL_H, 14.5, wallFormwork, 'concrete', false);
  b.addSolid('hall_ch_ws1', -14.5, 0, 8.5, -14.0, 3.9, 8.8, wallFormwork, 'concrete');
  b.addSolid('hall_ch_ws2', -14.5, 0, 14.2, -14.0, 3.9, 14.5, wallFormwork, 'concrete');
  // East Hall perimeter (x=+14.0..+14.5)
  b.addSolid('hall_sp_e_n', 14.0, 3.9, -14.5, 14.5, WALL_H, -8.5, wallAssemblySteel, 'thin_metal', false);
  b.addSolid('hall_ch_en1', 14.0, 0, -14.5, 14.5, 3.9, -14.2, wallAssemblySteel, 'thin_metal');
  b.addSolid('hall_ch_en2', 14.0, 0, -8.8, 14.5, 3.9, -8.5, wallAssemblySteel, 'thin_metal');
  b.addSolid('hall_sp_e_mid', 14.0, TUN_H, -1.8, 14.5, WALL_H, 1.8, wallAssemblySteel, 'thin_metal', false);
  b.addSolid('hall_sp_e_s', 14.0, 3.9, 8.5, 14.5, WALL_H, 14.5, wallAssemblySteel, 'thin_metal', false);
  b.addSolid('hall_ch_es1', 14.0, 0, 8.5, 14.5, 3.9, 8.8, wallAssemblySteel, 'thin_metal');
  b.addSolid('hall_ch_es2', 14.0, 0, 14.2, 14.5, 3.9, 14.5, wallAssemblySteel, 'thin_metal');

  // Overhead TTK Pipe Bundles & Galvanized HVAC Ducts (wall-to-wall anchored, 0 extra draw calls!)
  b.addOverheadPipeBundle({ name: 'kb_pb_n', x0: -47.9, z0: -33.2, x1: 47.9, z1: -33.2, y: 4.18, pipeMat: steelPipe, bracketMat: steelDark, count: 3, diameter: 0.17, spacing: 0.28 });
  b.addOverheadPipeBundle({ name: 'kb_pb_s', x0: -47.9, z0: 33.2, x1: 47.9, z1: 33.2, y: 4.18, pipeMat: steelPipe, bracketMat: steelDark, count: 3, diameter: 0.17, spacing: 0.28 });
  b.addOverheadPipeBundle({ name: 'kb_pb_w', x0: -42.0, z0: -38.9, x1: -42.0, z1: 38.9, y: 4.16, pipeMat: hazardSteel, bracketMat: steelDark, count: 2, diameter: 0.20, spacing: 0.32 });
  b.addOverheadPipeBundle({ name: 'kb_pb_e', x0: 42.0, z0: -38.9, x1: 42.0, z1: 38.9, y: 4.16, pipeMat: steelPipe, bracketMat: steelDark, count: 2, diameter: 0.20, spacing: 0.32 });
  b.addOverheadHvacDuct({ name: 'kb_hvac_win', x0: -23.0, z0: -31.0, x1: -23.0, z1: 31.0, y: 4.12, ceilingY: TUN_H, width: 0.78, height: 0.42, ductMat: steelPipe, flangeMat: steelDark });
  b.addOverheadHvacDuct({ name: 'kb_hvac_ein', x0: 23.0, z0: -31.0, x1: 23.0, z1: 31.0, y: 4.12, ceilingY: TUN_H, width: 0.78, height: 0.42, ductMat: steelPipe, flangeMat: steelDark });
  b.addOverheadHvacDuct({ name: 'kb_hvac_nw', x0: -40.0, z0: -11.5, x1: -14.5, z1: -11.5, y: 4.15, ceilingY: TUN_H, width: 0.68, height: 0.36, ductMat: steelPipe, flangeMat: steelDark });
  b.addOverheadHvacDuct({ name: 'kb_hvac_se', x0: 14.5, z0: 11.5, x1: 40.0, z1: 11.5, y: 4.15, ceilingY: TUN_H, width: 0.68, height: 0.36, ductMat: steelPipe, flangeMat: steelDark });

  // Catenary power conduits strung across the soaring Central Turbine Hall & bays (anchored high in parapets clear of N/S signs!)
  b.addHangingCable({ name: 'kb_cab_1', start: new Vector3(-13.8, 7.4, -9.0), end: new Vector3(13.8, 7.4, -9.0), sag: 0.72, mat: steelDark });
  b.addHangingCable({ name: 'kb_cab_2', start: new Vector3(-13.8, 7.4, 9.0), end: new Vector3(13.8, 7.4, 9.0), sag: 0.72, mat: steelDark });
  b.addHangingCable({ name: 'kb_cab_sw', start: new Vector3(-40.9, 4.78, 28.0), end: new Vector3(-26.1, 4.78, 28.0), sag: 0.42, mat: steelDark });
  b.addHangingCable({ name: 'kb_cab_ne', start: new Vector3(26.1, 4.78, -28.5), end: new Vector3(40.9, 4.78, -28.5), sag: 0.42, mat: steelDark });

  // Central Turbine Hall Raised Clerestory Parapet, Steel Roof Trusses & Yellow Overhead Crane Beam!
  b.addDeco('hall_par_n', -14.4, WALL_H, -16.4, 14.4, HALL_H, -15.8, steelDark, false);
  b.addDeco('hall_par_s', -14.4, WALL_H, 15.8, 14.4, HALL_H, 16.4, steelDark, false);
  b.addDeco('hall_par_w', -14.4, WALL_H, -16.0, -13.8, HALL_H, 16.0, steelDark, false);
  b.addDeco('hall_par_e', 13.8, WALL_H, -16.0, 14.4, HALL_H, 16.0, steelDark, false);
  for (const tz of [-11.0, -5.5, 0.0, 5.5, 11.0]) {
    b.addDeco(`hall_tr_${tz}`, -13.8, HALL_H - 0.44, tz - 0.22, 13.8, HALL_H, tz + 0.22, steelDark, true);
  }
  // Overhead yellow industrial bridge crane spanning East-West across Central Hall
  b.addDeco('hall_crane_w', -13.8, 7.6, -2.6, 13.8, 8.2, -1.9, hazardSteel, true);
  b.addDeco('hall_crane_e', -13.8, 7.6, 1.9, 13.8, 8.2, 2.6, hazardSteel, true);
  b.addDeco('hall_crane_trol', -5.4, 7.1, -2.5, -2.4, 7.7, 2.5, steelDark, false);

  // Volumetric skylight god rays slanting into Central Turbine Hall (1 draw call total!)
  b.addVolumetricShaft(new Vector3(-7.0, HALL_H - 0.3, -8.5), new Vector3(-3.0, 0.0, -4.5), 1.6, 3.8);
  b.addVolumetricShaft(new Vector3(4.0, HALL_H - 0.3, -8.5), new Vector3(8.0, 0.0, -4.5), 1.6, 3.8);
  b.addVolumetricShaft(new Vector3(-7.0, HALL_H - 0.3, 4.5), new Vector3(-3.0, 0.0, 8.5), 1.6, 3.8);
  b.addVolumetricShaft(new Vector3(4.0, HALL_H - 0.3, 4.5), new Vector3(8.0, 0.0, 8.5), 1.6, 3.8);
  b.addVolumetricShaft(new Vector3(-34.0, TUN_H + 1.1, 27.5), new Vector3(-31.5, 0.0, 29.8), 1.0, 2.4);
  b.addVolumetricShaft(new Vector3(33.5, TUN_H + 0.9, -29.5), new Vector3(36.0, 0.0, -27.2), 1.0, 2.4);

  // =========================================================================
  // 5. CENTRAL TURBINE MACHINERY, 2F STEEL GANTRY SPINE & EAST CONTROL BOOTH
  // =========================================================================
  // Twin Heavy Industrial Steam Turbines in West half of Central Hall (clear of Gantry & Doors!)
  for (const [tag, tz] of [['n', -4.2], ['s', 4.2]] as const) {
    b.addSolid(`kb_turb_base_${tag}`, -10.2, 0, tz - 2.1, -5.8, 0.92, tz + 2.1, wallFormwork, 'concrete');
    b.addDeco(`kb_turb_hz_${tag}`, -10.26, 0.78, tz - 2.16, -5.74, 0.94, tz + 2.16, hazardSteel, false);
    b.addCylinder({ name: `kb_turb_cyl_${tag}`, x: -8.0, y: 0.92, z: tz, height: 5.2, diameter: 2.55, mat: steelPipe, grounded: true, collider: true, castShadow: true, tessellation: 14, includeInNav: true });
    b.addCylinder({ name: `kb_turb_ring_${tag}`, x: -8.0, y: 3.4, z: tz, height: 0.32, diameter: 2.74, mat: hazardSteel, tessellation: 14 });
    b.addCylinder({ name: `kb_turb_flue_${tag}`, x: -8.0, y: 6.12, z: tz, height: 3.1, diameter: 0.72, mat: steelDark, grounded: true, tessellation: 10 });
  }
  // Low valve manifold plinth under the 2F Gantry center (cover on 1F!)
  b.addSolid('kb_mid_plinth', -1.4, 0, -1.5, 1.4, 1.28, 1.5, wallFormwork, 'concrete');
  b.addDeco('kb_mid_plinth_cap', -1.46, 1.18, -1.56, 1.46, 1.32, 1.56, hazardSteel, false);

  // 2F North-South Steel Gantry Spine (y = 3.2m, x=-2.8..+2.8, z=-15.6..+15.6 -> 2.94m head clearance below!)
  b.addSolid('kb_gantry_deck', -2.8, CAT_Y - 0.26, -15.6, 2.8, CAT_Y, 15.6, floorGrate, 'thin_metal');
  // 4 Steel support I-beam columns (cleanly off-center from all doors!)
  for (const [cx, cz] of [[-2.5, -10.5], [2.5, -10.5], [-2.5, 10.5], [2.5, 10.5]] as const) {
    b.addSolid(`kb_gant_col_${cx}_${cz}`, cx - 0.22, 0, cz - 0.22, cx + 0.22, CAT_Y - 0.26, cz + 0.22, steelDark, 'thin_metal');
  }
  // Waist-high split ballistic guardrails on West & East edges of Gantry (leaving East Control Booth entry & stair openings clear!)
  b.addSolid('kb_gant_rw1', -2.8, CAT_Y, -11.6, -2.58, CAT_Y + 1.02, -3.4, steelDark, 'thin_metal');
  b.addSolid('kb_gant_rw2', -2.8, CAT_Y, 3.4, -2.58, CAT_Y + 1.02, 11.6, steelDark, 'thin_metal');
  b.addDeco('kb_gant_rw_mid', -2.76, CAT_Y + 0.94, -3.4, -2.62, CAT_Y + 1.04, 3.4, hazardSteel, false);
  b.addSolid('kb_gant_re1', 2.58, CAT_Y, -11.6, 2.8, CAT_Y + 1.02, -4.6, steelDark, 'thin_metal');
  b.addSolid('kb_gant_re2', 2.58, CAT_Y, 4.6, 2.8, CAT_Y + 1.02, 11.6, steelDark, 'thin_metal');

  // Cantilevered East 2F Control Booth (x=2.8..11.6, z=-4.6..+4.6, y=3.2..6.4) with shatterable observation glass!
  b.addSolid('kb_booth_floor', 2.8, CAT_Y - 0.26, -4.6, 11.6, CAT_Y, 4.6, floorGrate, 'thin_metal');
  b.addSolid('kb_booth_roof', 2.8, CAT_Y + 3.0, -4.7, 11.7, CAT_Y + 3.26, 4.7, steelDark, 'thin_metal', false, true);
  // Corner support columns to 1F floor (leaves 1F East Hall wide open beneath!)
  b.addSolid('kb_booth_col_n', 11.1, 0, -4.5, 11.55, CAT_Y - 0.26, -4.05, steelDark, 'thin_metal');
  b.addSolid('kb_booth_col_s', 11.1, 0, 4.05, 11.55, CAT_Y - 0.26, 4.5, steelDark, 'thin_metal');
  // Waist-high solid lower knee walls + shatterable panoramic windows on North, South & East sides!
  b.addSolid('kb_booth_kn_n', 2.8, CAT_Y, -4.6, 11.6, CAT_Y + 1.05, -4.3, wallAssemblySteel, 'thin_metal');
  b.addSolid('kb_booth_kn_s', 2.8, CAT_Y, 4.3, 11.6, CAT_Y + 1.05, 4.6, wallAssemblySteel, 'thin_metal');
  b.addSolid('kb_booth_kn_e', 11.3, CAT_Y, -4.3, 11.6, CAT_Y + 1.05, 4.3, wallAssemblySteel, 'thin_metal');
  b.addWindowBay({ name: 'kb_booth_win_n', cx: 7.2, sillY: CAT_Y + 1.05, cz: -4.45, width: 7.4, height: 1.85, wallThickness: 0.3, alongX: true, frameMat: steelDark, mullions: 2, addGlass: true });
  b.addWindowBay({ name: 'kb_booth_win_s', cx: 7.2, sillY: CAT_Y + 1.05, cz: 4.45, width: 7.4, height: 1.85, wallThickness: 0.3, alongX: true, frameMat: steelDark, mullions: 2, addGlass: true });
  b.addWindowBay({ name: 'kb_booth_win_e', cx: 11.45, sillY: CAT_Y + 1.05, cz: 0.0, width: 7.2, height: 1.85, wallThickness: 0.3, alongX: false, frameMat: steelDark, mullions: 2, addGlass: true });

  // 4 Wide Smooth 27-degree Staircases connecting 1F Central Hall up onto the 2F Gantry Spine!
  b.addStaircase({ name: 'kb_st_nw', x0: -9.0, z0: -14.2, x1: -2.8, z1: -11.6, yLow: 0, yHigh: CAT_Y, riseAxis: '+x', treadMat: steelDark, railMat: hazardSteel, railSides: 'both' });
  b.addStaircase({ name: 'kb_st_ne', x0: 2.8, z0: -14.2, x1: 9.0, z1: -11.6, yLow: 0, yHigh: CAT_Y, riseAxis: '-x', treadMat: steelDark, railMat: hazardSteel, railSides: 'both' });
  b.addStaircase({ name: 'kb_st_sw', x0: -9.0, z0: 11.6, x1: -2.8, z1: 14.2, yLow: 0, yHigh: CAT_Y, riseAxis: '+x', treadMat: steelDark, railMat: hazardSteel, railSides: 'both' });
  b.addStaircase({ name: 'kb_st_se', x0: 2.8, z0: 11.6, x1: 9.0, z1: 14.2, yLow: 0, yHigh: CAT_Y, riseAxis: '-x', treadMat: steelDark, railMat: hazardSteel, railSides: 'both' });

  // =========================================================================
  // 6. 6 FRAMED BREACHABLE SOFT WALLS, GLASS AIRLOCK & 12 VOXEL COVERS
  // =========================================================================
  // Soft Wall 1: North Central Shortcut into Turbine Hall
  b.addSoftWall({ id: 'kb_soft_n_mid', position: new Vector3(0, 0, -24.0), width: 3.6, height: 3.0, yawRad: 0 });
  b.addSolid('kb_soft_n_hdr', -1.8, 3.0, -24.25, 1.8, TUN_H, -23.75, steelDark, 'thin_metal', false);
  // Soft Wall 2: West Outer Mid Cut
  b.addSoftWall({ id: 'kb_soft_w_out', position: new Vector3(-33.5, 0, 0.0), width: 3.6, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('kb_soft_w_out_hdr', -33.75, 3.0, -1.8, -33.25, TUN_H, 1.8, steelDark, 'thin_metal', false);
  // Soft Wall 3: West Inner Hall Cut
  b.addSoftWall({ id: 'kb_soft_w_in', position: new Vector3(-17.0, 0, 0.0), width: 3.6, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('kb_soft_w_in_hdr', -17.25, 3.0, -1.8, -16.75, TUN_H, 1.8, steelDark, 'thin_metal', false);
  // Soft Wall 4: East Inner Hall Cut
  b.addSoftWall({ id: 'kb_soft_e_in', position: new Vector3(17.0, 0, 0.0), width: 3.6, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('kb_soft_e_in_hdr', 16.75, 3.0, -1.8, 17.25, TUN_H, 1.8, steelDark, 'thin_metal', false);
  // Soft Wall 5: East Outer Mid Cut
  b.addSoftWall({ id: 'kb_soft_e_out', position: new Vector3(33.5, 0, 0.0), width: 3.6, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('kb_soft_e_out_hdr', 33.25, 3.0, -1.8, 33.75, TUN_H, 1.8, steelDark, 'thin_metal', false);
  // Soft Wall 6: NW Compressor Bay Flank Cut
  b.addSoftWall({ id: 'kb_soft_nw_comp', position: new Vector3(-33.5, 0, -24.0), width: 4.0, height: 3.0, yawRad: 0 });
  b.addSolid('kb_soft_nw_comp_hdr', -35.5, 3.0, -24.25, -31.5, TUN_H, -23.75, steelDark, 'thin_metal', false);

  // Shatterable Glass Security Airlock in South Central Corridor
  b.addGlassPartition({ id: 'kb_glass_s_mid', position: new Vector3(0, 1.5, 24.0), width: 4.0, height: 3.0, yawRad: 0, frameMat: steelDark, floorY: 0, ceilingY: TUN_H });
  b.addSolid('kb_glass_s_hdr', -2.0, 3.0, 23.85, 2.0, TUN_H, 24.15, steelDark, 'thin_metal', false);

  // 12 All-Material Destructible Voxel Covers placed at tactical angles throughout both loops
  b.addDestructibleConcrete({ id: 'kb_vox_n_w', x0: -32.0, y0: 0, z0: -35.8, x1: -29.4, y1: 1.42, z1: -35.2, material: wallFormwork });
  b.addDestructibleConcrete({ id: 'kb_vox_n_e', x0: 29.4, y0: 0, z0: -35.8, x1: 32.0, y1: 1.42, z1: -35.2, material: wallFormwork });
  b.addDestructibleMaterial({ id: 'kb_vox_w_wood', x0: -45.2, y0: 0, z0: -12.2, x1: -42.8, y1: 1.50, z1: -11.7, materialKind: 'wood', material: woodCrateMat });
  b.addDestructibleMaterial({ id: 'kb_vox_w_brick', x0: -45.2, y0: 0, z0: 15.2, x1: -42.8, y1: 1.46, z1: 15.7, materialKind: 'brick', material: wallFoundryBrick });
  b.addDestructibleMaterial({ id: 'kb_vox_e_metal', x0: 42.8, y0: 0, z0: -15.4, x1: 45.2, y1: 1.44, z1: -14.9, materialKind: 'metal', material: steelPipe });
  b.addDestructibleMaterial({ id: 'kb_vox_e_brick', x0: 42.8, y0: 0, z0: 11.4, x1: 45.2, y1: 1.48, z1: 11.9, materialKind: 'brick', material: wallFoundryBrick });
  b.addDestructibleConcrete({ id: 'kb_vox_win_n', x0: -24.2, y0: 0, z0: -21.0, x1: -21.8, y1: 1.40, z1: -20.4, material: wallFormwork });
  b.addDestructibleMaterial({ id: 'kb_vox_ein_s', x0: 21.8, y0: 0, z0: 20.4, x1: 24.2, y1: 1.46, z1: 21.0, materialKind: 'metal', material: wallAssemblySteel });
  b.addDestructibleConcrete({ id: 'kb_vox_hall_nw', x0: -10.8, y0: 0, z0: -9.8, x1: -10.2, y1: 1.38, z1: -7.2, material: wallFormwork });
  b.addDestructibleMaterial({ id: 'kb_vox_hall_se', x0: 6.2, y0: 0, z0: 7.4, x1: 8.8, y1: 1.44, z1: 8.0, materialKind: 'metal', material: steelPipe });
  b.addDestructibleMaterial({ id: 'kb_vox_s_wood', x0: -14.0, y0: 0, z0: 35.0, x1: -11.4, y1: 1.48, z1: 35.5, materialKind: 'wood', material: woodCrateMat });
  b.addDestructibleConcrete({ id: 'kb_vox_s_e', x0: 11.4, y0: 0, z0: 35.0, x1: 14.0, y1: 1.40, z1: 35.6, material: wallFormwork });

  // =========================================================================
  // 7. TTK WALL GREEBLES, SKETCHFAB HERO PROPS & 12 DYNAMIC HAVOK CLUTTER PROPS
  // =========================================================================
  // Electrical breaker banks & ventilation louvers flush on corridor walls (0 extra DC!)
  for (const [gx, gz, ax] of [
    [-47.8, -28.0, '+x'], [-47.8, 22.0, '+x'], [47.8, -24.0, '-x'], [47.8, 28.0, '-x'],
    [-20.0, -18.0, '-x'], [20.0, 18.0, '+x'], [-14.0, -4.0, '+x'], [14.0, 6.5, '-x'],
    [-12.0, -38.8, '+z'], [12.0, 38.8, '-z'],
  ] as Array<[number, number, '+x' | '-x' | '+z' | '-z']>) {
    b.addWallGreeble({ name: `kb_grb_${gx}_${gz}`, x: gx, y: 1.75, z: gz, normalAxis: ax, bodyMat: ventGrate, accentMat: hazardSteel });
  }

  // Hero Sketchfab Thin-Instanced Props anchored in bays & alcoves (clear of all spawns & lanes!)
  b.addSwatBearCat('kb_bearcat_sw', -33.8, 0, 28.5, Math.PI * 0.5);
  b.addSketchfabPalletCrates('kb_cr_sw', -28.2, 0, 26.8, 0.25);
  b.addSketchfabPalletCrates('kb_cr_nw', -43.0, 0, -35.8, 0.15);
  b.addSketchfabPalletCrates('kb_cr_ne', 37.5, 0, -29.2, -0.2);
  b.addSketchfabPalletCrates('kb_cr_hall', 6.8, 0, -7.8, 0.35);
  b.addSketchfabOilDrum('kb_dr_n1', -9.2, 0, -37.2, 0.4);
  b.addSketchfabOilDrum('kb_dr_ne', 31.0, 0, -28.8, 0.2);
  b.addSketchfabOilDrum('kb_dr_w', -38.0, 0, -10.0, 0.6);
  b.addSketchfabOilDrum('kb_dr_e', 37.0, 0, 10.2, -0.3);
  b.addSketchfabOilDrum('kb_dr_hall', -4.2, 0, 7.6, 0.5);
  b.addEditedJerseyBarrier('kb_jb_sw', new Vector3(-39.0, 0, 35.6), 0.28);
  b.addEditedJerseyBarrier('kb_jb_se', new Vector3(39.0, 0, 35.6), -0.28);
  b.addEditedJerseyBarrier('kb_jb_ne', new Vector3(39.0, 0, -35.6), 0.22);
  b.addSketchfabSandbags('kb_sb_nw', -23.0, 0, -28.5, 0.1);
  b.addSketchfabSandbags('kb_sb_se', 23.0, 0, 28.5, -0.1);
  b.addSketchfabServerRack('kb_srv_se1', 30.2, 0, 27.6, 0);
  b.addSketchfabServerRack('kb_srv_se2', 33.4, 0, 27.6, 0);
  b.addSketchfabServerRack('kb_srv_se3', 36.6, 0, 27.6, 0);
  b.addSketchfabSecurityTerminal('kb_term_booth', 8.8, CAT_Y, 0.0, -Math.PI * 0.5);

  // 12 Dynamic Havok Clutter Props (extinguishers, monitors, chairs, crates)
  b.addClutter('kb_ext_n', 'extinguisher', new Vector3(-11.2, 0, -37.8), 0.2);
  b.addClutter('kb_ext_s', 'extinguisher', new Vector3(11.2, 0, 37.8), -0.2);
  b.addClutter('kb_ext_w', 'extinguisher', new Vector3(-46.8, 0, -5.0), 0.4);
  b.addClutter('kb_ext_e', 'extinguisher', new Vector3(46.8, 0, 5.0), -0.4);
  b.addClutter('kb_ext_hall', 'extinguisher', new Vector3(2.4, 0, -1.2), 0.1);

  b.addTacticalDeskOrTable('kb_desk_booth', 5.2, CAT_Y, -2.6, 7.0, CAT_Y + 0.78, -1.6, woodCrateMat, steelDark);
  b.addClutter('kb_mon_booth', 'monitor', new Vector3(6.1, CAT_Y + 0.78, -2.1), Math.PI);
  b.addClutter('kb_chair_booth', 'office_chair', new Vector3(6.1, CAT_Y, -0.7), Math.PI);

  b.addTacticalDeskOrTable('kb_desk_se', 28.0, 0, 29.8, 29.6, 0.78, 30.8, woodCrateMat, steelDark);
  b.addClutter('kb_mon_se', 'monitor', new Vector3(28.8, 0.78, 30.3), 0);
  b.addClutter('kb_chair_se', 'office_chair', new Vector3(28.8, 0, 28.9), 0);

  b.addClutter('kb_crate_1', 'crate', new Vector3(-28.0, 0, -11.6), 0.2);
  b.addClutter('kb_crate_2', 'crate', new Vector3(28.0, 0, -11.6), -0.2);
  b.addClutter('kb_crate_3', 'crate', new Vector3(-10.5, 0, 24.0), 0.3);

  // =========================================================================
  // 8. 6 FLUSH ENVIRONMENTAL WAYFINDING SIGNS
  // =========================================================================
  b.addWallSign({ name: 'kb_sg_hall_n', x: 0.0, y: 5.5, z: -15.96, yawRad: 0, title: 'TURBINE HALL', subtitle: '2F GANTRY · CONTROL BOOTH', width: 4.2, height: 0.88, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'kb_sg_hall_s', x: 0.0, y: 5.5, z: 15.96, yawRad: Math.PI, title: 'SOUTH AIRLOCK', subtitle: 'SUBWAY & LOADING BAY', width: 4.2, height: 0.88, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'kb_sg_w_loop', x: -47.76, y: 3.4, z: -11.5, yawRad: Math.PI * 0.5, title: 'WEST FOUNDRY', subtitle: 'COMPRESSOR · LOADING DOCK', width: 3.6, height: 0.78, accentHex: '#f97316' });
  b.addWallSign({ name: 'kb_sg_e_loop', x: 47.76, y: 3.4, z: 11.5, yawRad: -Math.PI * 0.5, title: 'EAST ASSEMBLY', subtitle: 'COOLANT · SUBSTATION', width: 3.6, height: 0.78, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'kb_sg_sw_bay', x: -33.5, y: 4.15, z: 24.54, yawRad: 0, title: 'LOADING DOCK', subtitle: 'ARMORED TRANSPORT BAY', width: 3.4, height: 0.72, accentHex: '#ef4444' });
  b.addWallSign({ name: 'kb_sg_ne_bay', x: 33.5, y: 3.4, z: -25.54, yawRad: Math.PI, title: 'COOLANT GALLERY', subtitle: 'HIGH PRESSURE MANIFOLD', width: 3.4, height: 0.72, accentHex: '#06b6d4' });

  // =========================================================================
  // 9. 22 POOLED CLUSTERED LIGHTS (WARM FOUNDRY vs COOL ASSEMBLY vs SKYLIGHT!)
  // =========================================================================
  // 4 Shootable fixtures
  addCeilingLightBar('kb_l_nw_out', -28.0, TUN_H, -35.5, true, [1.0, 0.80, 0.54], 3.0, 24.0, true);
  addCeilingLightBar('kb_l_ne_out', 28.0, TUN_H, -35.5, true, [0.76, 0.92, 1.0], 3.0, 24.0, true);
  addCeilingLightBar('kb_l_sw_out', -28.0, TUN_H, 35.5, true, [1.0, 0.82, 0.58], 3.0, 24.0, true);
  addCeilingLightBar('kb_l_se_out', 28.0, TUN_H, 35.5, true, [0.76, 0.92, 1.0], 3.0, 24.0, true);

  // Outer perimeter loops
  addCeilingLightBar('kb_l_n_mid', 0.0, TUN_H, -34.6, true, [0.92, 0.96, 1.0], 2.8, 24.0, false);
  addCeilingLightBar('kb_l_s_mid', 0.0, TUN_H, 34.6, true, [0.84, 0.94, 1.0], 2.8, 24.0, false);
  addCeilingLightBar('kb_l_w_n', -44.4, TUN_H, -15.0, false, [1.0, 0.78, 0.50], 3.0, 25.0, false);
  addCeilingLightBar('kb_l_w_s', -44.4, TUN_H, 15.0, false, [1.0, 0.80, 0.54], 3.0, 25.0, false);
  addCeilingLightBar('kb_l_e_n', 44.4, TUN_H, -15.0, false, [0.74, 0.92, 1.0], 3.0, 25.0, false);
  addCeilingLightBar('kb_l_e_s', 44.4, TUN_H, 15.0, false, [0.76, 0.92, 1.0], 3.0, 25.0, false);

  // Inner Figure-8 lanes & cross tunnels
  addCeilingLightBar('kb_l_win_n', -23.0, TUN_H, -16.0, false, [1.0, 0.82, 0.56], 2.9, 24.0, false);
  addCeilingLightBar('kb_l_win_s', -23.0, TUN_H, 16.0, false, [1.0, 0.82, 0.56], 2.9, 24.0, false);
  addCeilingLightBar('kb_l_ein_n', 23.0, TUN_H, -16.0, false, [0.78, 0.94, 1.0], 2.9, 24.0, false);
  addCeilingLightBar('kb_l_ein_s', 23.0, TUN_H, 16.0, false, [0.78, 0.94, 1.0], 2.9, 24.0, false);
  addCeilingLightBar('kb_l_sw_bay', -33.5, TUN_H + 1.2, 28.5, true, [1.0, 0.84, 0.62], 3.1, 22.0, false);
  addCeilingLightBar('kb_l_ne_bay', 33.5, TUN_H + 1.0, -28.8, true, [0.72, 0.94, 1.0], 3.1, 22.0, false);
  addCeilingLightBar('kb_l_se_bay', 33.5, TUN_H + 1.0, 28.8, true, [0.78, 0.92, 1.0], 3.0, 22.0, false);
  addCeilingLightBar('kb_l_booth', 7.2, CAT_Y + 2.98, 0.0, true, [0.82, 0.96, 1.0], 2.6, 16.0, false);

  // Soaring Central Turbine Hall skylight fill (warm/cool split framing the twin turbines & 2F Gantry!)
  b.addRoomLight({ id: 'kb_hall_nw', position: new Vector3(-7.0, 7.6, -7.5), color: [1.0, 0.93, 0.82], intensity: 3.4, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'kb_hall_se', position: new Vector3(7.0, 7.6, 7.5), color: [0.88, 0.96, 1.0], intensity: 3.4, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'kb_hall_sw', position: new Vector3(-7.0, 7.6, 7.5), color: [1.0, 0.90, 0.78], intensity: 3.0, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'kb_hall_ne', position: new Vector3(7.0, 7.6, -7.5), color: [0.88, 0.96, 1.0], intensity: 3.0, range: 26.0, shootableFixture: false });

  // =========================================================================
  // 10. 6 FLUSH WALL CCTVS, 14 ACOUSTIC ROOMS, 24 SPAWNS & 44 WAYPOINTS
  // =========================================================================
  addWallCctv('kb_cam_nw', 'CAM 01 NW FOUNDRY', -47.8, 3.8, -32.5, 'x', 1, new Vector3(-30.0, 1.4, -35.5));
  addWallCctv('kb_cam_ne', 'CAM 02 NE COOLANT', 47.8, 3.8, -32.5, 'x', -1, new Vector3(32.0, 1.4, -29.0));
  addWallCctv('kb_cam_hall_n', 'CAM 03 TURBINE HALL N', -13.8, 5.8, -13.0, 'x', 1, new Vector3(0.0, 2.2, 0.0));
  addWallCctv('kb_cam_hall_s', 'CAM 04 CONTROL OVERLOOK', 13.8, 5.8, 13.0, 'x', -1, new Vector3(0.0, 2.2, 0.0));
  addWallCctv('kb_cam_sw', 'CAM 05 LOADING DOCK', -47.8, 3.8, 32.5, 'x', 1, new Vector3(-33.5, 1.4, 28.5));
  addWallCctv('kb_cam_se', 'CAM 06 SE SUBSTATION', 47.8, 3.8, 32.5, 'x', -1, new Vector3(32.0, 1.4, 28.5));

  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['kb_booth_2f', 'CONTROL BOOTH', '2F', 2.8, 2.9, -4.6, 11.6, 6.6, 4.6],
    ['kb_gantry_2f', 'TURBINE GANTRY', '2F', -3.0, 2.9, -15.8, 3.0, HALL_H, 15.8],
    ['kb_hall', 'CENTRAL TURBINE HALL', '1F', -14.0, 0, -16.0, 14.0, HALL_H, 16.0],
    ['kb_n_out', 'NORTH PIPE CORRIDOR', '1F', -47.8, 0, -38.8, 47.8, TUN_H, -32.2],
    ['kb_s_out', 'SOUTH SUBWAY CORRIDOR', '1F', -47.8, 0, 32.2, 47.8, TUN_H, 38.8],
    ['kb_w_out', 'WEST FOUNDRY TUNNEL', '1F', -47.8, 0, -32.2, -41.0, TUN_H, 32.2],
    ['kb_e_out', 'EAST GENERATOR TUNNEL', '1F', 41.0, 0, -32.2, 47.8, TUN_H, 32.2],
    ['kb_w_in', 'WEST FOUNDRY LANE', '1F', -26.0, 0, -32.2, -20.0, TUN_H, 32.2],
    ['kb_e_in', 'EAST ASSEMBLY LANE', '1F', 20.0, 0, -32.2, 26.0, TUN_H, 32.2],
    ['kb_nw_comp', 'NW COMPRESSOR BAY', '1F', -41.0, 0, -32.2, -26.0, TUN_H, -8.5],
    ['kb_sw_dock', 'SW LOADING DOCK', '1F', -41.0, 0, 8.5, -26.0, TUN_H + 1.2, 32.2],
    ['kb_ne_cool', 'NE COOLANT GALLERY', '1F', 26.0, 0, -32.2, 41.0, TUN_H + 1.0, -8.5],
    ['kb_se_sub', 'SE SUBSTATION BAY', '1F', 26.0, 0, 8.5, 41.0, TUN_H + 1.0, 32.2],
    ['kb_s_airlock', 'SOUTH GLASS AIRLOCK', '1F', -14.0, 0, 16.0, 14.0, TUN_H, 32.2],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: floor === '2F' ? 'metal' : 'concrete' });
  }

  const portals: Array<[string, string, string, [number, number, number]]> = [
    ['p_nw_c', 'kb_n_out', 'kb_w_out', [-44.4, 1.5, -32.2]],
    ['p_ne_c', 'kb_n_out', 'kb_e_out', [44.4, 1.5, -32.2]],
    ['p_sw_c', 'kb_s_out', 'kb_w_out', [-44.4, 1.5, 32.2]],
    ['p_se_c', 'kb_s_out', 'kb_e_out', [44.4, 1.5, 32.2]],
    ['p_n_win', 'kb_n_out', 'kb_w_in', [-23.0, 1.5, -32.2]],
    ['p_s_win', 'kb_s_out', 'kb_w_in', [-23.0, 1.5, 32.2]],
    ['p_n_ein', 'kb_n_out', 'kb_e_in', [23.0, 1.5, -32.2]],
    ['p_s_ein', 'kb_s_out', 'kb_e_in', [23.0, 1.5, 32.2]],
    ['p_nw_h', 'kb_w_in', 'kb_hall', [-14.0, 1.5, -11.5]],
    ['p_sw_h', 'kb_w_in', 'kb_hall', [-14.0, 1.5, 11.5]],
    ['p_ne_h', 'kb_e_in', 'kb_hall', [14.0, 1.5, -11.5]],
    ['p_se_h', 'kb_e_in', 'kb_hall', [14.0, 1.5, 11.5]],
    ['p_s_air', 'kb_hall', 'kb_s_airlock', [0.0, 1.5, 16.0]],
    ['p_air_s', 'kb_s_airlock', 'kb_s_out', [-10.5, 1.5, 32.2]],
    ['p_h_gant', 'kb_hall', 'kb_gantry_2f', [0.0, 3.2, 0.0]],
    ['p_gant_b', 'kb_gantry_2f', 'kb_booth_2f', [2.8, 3.8, 0.0]],
  ];
  for (const [id, roomA, roomB, pos] of portals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  // 24 Geometry-verified spawn points (12 Attacker West/NW/SW + 12 Defender East/NE/SE)
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'kb_sp_a01', label: 'NW PIPE TURN', team: 'attacker', position: new Vector3(-44.4, 0.02, -33.2), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_a02', label: 'NORTH PIPE W', team: 'attacker', position: new Vector3(-35.5, 0.02, -35.4), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_a03', label: 'NORTH FOUNDRY LANE', team: 'attacker', position: new Vector3(-23.0, 0.02, -33.6), yawRad: Math.PI },
    { id: 'kb_sp_a04', label: 'WEST FOUNDRY N', team: 'attacker', position: new Vector3(-44.2, 0.02, -25.0), yawRad: Math.PI },
    { id: 'kb_sp_a05', label: 'WEST FOUNDRY MID', team: 'attacker', position: new Vector3(-44.0, 0.02, -4.5), yawRad: Math.PI },
    { id: 'kb_sp_a06', label: 'WEST FOUNDRY S', team: 'attacker', position: new Vector3(-44.2, 0.02, 20.5), yawRad: 0 },
    { id: 'kb_sp_a07', label: 'SW LOADING BAY', team: 'attacker', position: new Vector3(-43.6, 0.02, 34.4), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_a08', label: 'SW CONVEYOR CROSS', team: 'attacker', position: new Vector3(-33.5, 0.02, 11.5), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_a09', label: 'NW CROSS TUNNEL', team: 'attacker', position: new Vector3(-33.5, 0.02, -11.5), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_a10', label: 'WEST INNER SOUTH', team: 'attacker', position: new Vector3(-23.0, 0.02, 23.0), yawRad: 0 },
    { id: 'kb_sp_a11', label: 'SOUTH SUBWAY W', team: 'attacker', position: new Vector3(-28.0, 0.02, 35.4), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_a12', label: 'NW HALL ENTRY', team: 'attacker', position: new Vector3(-10.8, 0.02, -24.0), yawRad: Math.PI },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'kb_sp_d01', label: 'NE PIPE TURN', team: 'defender', position: new Vector3(44.4, 0.02, -33.2), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_d02', label: 'NORTH PIPE E', team: 'defender', position: new Vector3(35.5, 0.02, -35.4), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_d03', label: 'NE COOLANT BAY', team: 'defender', position: new Vector3(33.5, 0.02, -28.8), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_d04', label: 'EAST GENERATOR N', team: 'defender', position: new Vector3(44.2, 0.02, -22.0), yawRad: Math.PI },
    { id: 'kb_sp_d05', label: 'EAST GENERATOR MID', team: 'defender', position: new Vector3(44.0, 0.02, 4.5), yawRad: 0 },
    { id: 'kb_sp_d06', label: 'EAST GENERATOR S', team: 'defender', position: new Vector3(44.2, 0.02, 26.5), yawRad: 0 },
    { id: 'kb_sp_d07', label: 'SE SUBWAY TURN', team: 'defender', position: new Vector3(43.6, 0.02, 34.4), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_d08', label: 'SE CROSS TUNNEL', team: 'defender', position: new Vector3(33.5, 0.02, 11.5), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_d09', label: 'NE CROSS TUNNEL', team: 'defender', position: new Vector3(33.5, 0.02, -11.5), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_d10', label: 'EAST INNER NORTH', team: 'defender', position: new Vector3(23.0, 0.02, -23.0), yawRad: Math.PI },
    { id: 'kb_sp_d11', label: 'SOUTH SUBWAY E', team: 'defender', position: new Vector3(28.0, 0.02, 35.4), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_d12', label: '2F CONTROL BOOTH', team: 'defender', position: new Vector3(5.6, CAT_Y + 0.02, 2.2), yawRad: Math.PI * 0.5 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-44.4, 0.14, -33.2), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(44.4, 0.14, 34.4), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(-23.0, 0.14, 34.4), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'kb_circuit_core',
      label: 'Turbine Hall & Figure-8 Loops',
      floorLabel: '1F / 2F',
      siteA: { callout: '1F CENTRAL TURBINE HALL', floor: '1F', center: new Vector3(4.5, 0, -5.5), radiusM: 3.4 },
      siteB: { callout: '1F NE COOLANT GALLERY', floor: '1F', center: new Vector3(33.5, 0, -28.8), radiusM: 3.4 },
      defenderSpawns,
    },
    false,
  );

  // 44 Continuous Figure-8 + 2F Gantry Patrol Waypoints (zero stuck spots!)
  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_kb_nw', '1F', 'roam', -44.4, 0, -34.2],
    ['wp_kb_n1', '1F', 'roam', -33.5, 0, -34.2],
    ['wp_kb_n2', '1F', 'roam', -23.0, 0, -34.0],
    ['wp_kb_n3', '1F', 'roam', -10.8, 0, -34.2],
    ['wp_kb_n4', '1F', 'roam', 0.0, 0, -34.0],
    ['wp_kb_n5', '1F', 'roam', 10.8, 0, -34.2],
    ['wp_kb_n6', '1F', 'roam', 23.0, 0, -34.0],
    ['wp_kb_n7', '1F', 'roam', 33.5, 0, -34.2],
    ['wp_kb_ne', '1F', 'roam', 44.4, 0, -34.2],
    ['wp_kb_e1', '1F', 'roam', 44.4, 0, -22.0],
    ['wp_kb_e2', '1F', 'roam', 44.4, 0, -11.5],
    ['wp_kb_e3', '1F', 'roam', 44.4, 0, 2.0],
    ['wp_kb_e4', '1F', 'roam', 44.4, 0, 11.5],
    ['wp_kb_e5', '1F', 'roam', 44.4, 0, 24.0],
    ['wp_kb_se', '1F', 'roam', 44.4, 0, 34.2],
    ['wp_kb_s1', '1F', 'roam', 33.5, 0, 34.2],
    ['wp_kb_s2', '1F', 'roam', 23.0, 0, 34.0],
    ['wp_kb_s3', '1F', 'roam', 10.8, 0, 34.2],
    ['wp_kb_s4', '1F', 'roam', 0.0, 0, 34.0],
    ['wp_kb_s5', '1F', 'roam', -10.8, 0, 34.2],
    ['wp_kb_s6', '1F', 'roam', -23.0, 0, 34.0],
    ['wp_kb_s7', '1F', 'roam', -33.5, 0, 34.2],
    ['wp_kb_sw', '1F', 'roam', -44.4, 0, 34.2],
    ['wp_kb_w1', '1F', 'roam', -44.4, 0, 22.0],
    ['wp_kb_w2', '1F', 'roam', -44.4, 0, 11.5],
    ['wp_kb_w3', '1F', 'roam', -44.4, 0, -2.5],
    ['wp_kb_w4', '1F', 'roam', -44.4, 0, -11.5],
    ['wp_kb_w5', '1F', 'roam', -44.4, 0, -24.0],
    ['wp_kb_win1', '1F', 'approach', -23.0, 0, -24.0],
    ['wp_kb_win2', '1F', 'approach', -23.0, 0, -11.5],
    ['wp_kb_win3', '1F', 'approach', -23.0, 0, 0.0],
    ['wp_kb_win4', '1F', 'approach', -23.0, 0, 11.5],
    ['wp_kb_win5', '1F', 'approach', -23.0, 0, 24.0],
    ['wp_kb_ein1', '1F', 'approach', 23.0, 0, -24.0],
    ['wp_kb_ein2', '1F', 'approach', 23.0, 0, -11.5],
    ['wp_kb_ein3', '1F', 'approach', 23.0, 0, 0.0],
    ['wp_kb_ein4', '1F', 'approach', 23.0, 0, 11.5],
    ['wp_kb_ein5', '1F', 'approach', 23.0, 0, 24.0],
    ['wp_kb_hall_nw', '1F', 'anchor', -10.8, 0, -11.5],
    ['wp_kb_hall_ne', '1F', 'anchor', 8.0, 0, -9.0],
    ['wp_kb_hall_se', '1F', 'anchor', 8.0, 0, 9.0],
    ['wp_kb_gant_n', '2F', 'anchor', 0.0, CAT_Y, -11.0],
    ['wp_kb_gant_s', '2F', 'anchor', 0.0, CAT_Y, 11.0],
    ['wp_kb_booth', '2F', 'anchor', 5.8, CAT_Y, 1.8],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(-23.0, 1.6, -34.0),
    initialSitePairIndex,
  });
}
