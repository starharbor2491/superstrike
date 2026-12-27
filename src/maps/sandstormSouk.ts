import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * MIRAGE TUNNELS — Sunlit Desert Kasbah Alleyways & Underground Cistern Passages (46m x 38m)
 *
 * Inspired by Deadshot.io Vineyard/Redrock + tight Moroccan souk tunnel geometry:
 *  - Bright golden-hour desert sunlight slashing across narrow 4.2m-4.6m sandstone & terracotta
 *    alleyways shaded by overhead timber pergola slats, vaulted stone arch ribs, and teal/crimson
 *    market canopies — contrasted with a cool, 100% roofed East Underground Cistern Tunnel!
 *  - Intimate Central Fountain Oasis anchored by the Neoclassical Marble Fountain and overlooked
 *    by a West-Wall 2F Kasbah Rooftop Terrace with twin sandstone staircases!
 */
export function buildSandstormSoukMap(
  scene: Scene,
  assetRegistry: TacticalAssetRegistry | undefined,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'sandstorm_souk', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0024;
  scene.fogColor = new Color3(0.84, 0.68, 0.48);

  // Warm golden-hour desert sky & distant sunlit sandstone haze
  b.addSkyBackdrop('#5e82a8', '#d6a472', '#edd0a4');

  // Tight 8-material sunlit Mediterranean/Kasbah PBR palette
  const floorSandstone = b.makeMaterial('ss_floor_sand', 'limestone', '#ccb088', '#9f835e', 0.86, 0.04, 3.8);
  const floorCistern = b.makeMaterial('ss_floor_cist', 'asphalt', '#685f54', '#484038', 0.84, 0.06, 3.6);
  const wallSandstone = b.makeMaterial('ss_wall_sand', 'plaster', '#d8bc90', '#ad8f64', 0.88, 0.04, 2.2, true);
  const wallTerracotta = b.makeMaterial('ss_wall_terra', 'cinderblock', '#a85a3a', '#743b24', 0.86, 0.04, 2.2, true);
  const woodBeam = b.makeMaterial('ss_wood_beam', 'wood_plank', '#66462a', '#422c18', 0.84, 0.05, 2.2, true);
  const awningTeal = b.makeMaterial('ss_awning_teal', 'carpet', '#1f7078', '#144c52', 0.78, 0.08, 2.6, true);
  const awningCrimson = b.makeMaterial('ss_awning_crim', 'carpet', '#9e3028', '#6a1f1a', 0.78, 0.08, 2.6, true);
  const ironDark = b.makeMaterial('ss_iron_dark', 'metal_trim', '#2d2824', '#1b1815', 0.48, 0.62, 2.2, true);

  const glowLantern = b.makeFlatMaterial('ss_glow_lant', [1.0, 0.80, 0.42], 0.16, 0.04);
  glowLantern.emissiveColor = new Color3(1.0, 0.68, 0.24);
  const glowCyan = b.makeFlatMaterial('ss_glow_cyan', [0.58, 0.90, 0.96], 0.16, 0.04);
  glowCyan.emissiveColor = new Color3(0.36, 0.80, 0.90);

  const WALL_H = 5.4;
  const TUN_H = 3.8;
  const TERR_Y = 2.8;

  const addKasbahBlock = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    h = WALL_H,
    mat = wallSandstone,
  ): void => {
    b.addSolid(name, x0, 0, z0, x1, h, z1, mat, 'concrete', true, true);
    b.addDeco(`${name}_plinth`, x0 - 0.03, 0, z0 - 0.03, x1 + 0.03, 0.24, z1 + 0.03, wallTerracotta, false);
    b.addDeco(`${name}_coping`, x0 - 0.05, h - 0.18, z0 - 0.05, x1 + 0.05, h + 0.04, z1 + 0.05, wallTerracotta, false);
  };

  // Overhead wooden pergola slats & stone archway lintels creating dramatic striped sun-and-shadow alleys!
  const addAlleyArchway = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    archY = TUN_H,
    mat = wallSandstone,
  ): void => {
    b.addDeco(`${name}_lintel`, x0, archY - 0.42, z0, x1, archY + 0.14, z1, mat, true);
  };

  const addLanternBar = (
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
    const hw = alongX ? 0.78 : 0.16;
    const hd = alongX ? 0.16 : 0.78;
    b.addDeco(`${id}_hous`, cx - hw, ceilingBottomY - 0.05, cz - hd, cx + hw, ceilingBottomY, cz + hd, ironDark, false);
    if (!shootable) {
      const glow = color[2] > color[0] + 0.10 ? glowCyan : glowLantern;
      b.addDeco(`${id}_tube`, cx - hw + 0.06, ceilingBottomY - 0.08, cz - hd + 0.04, cx + hw - 0.06, ceilingBottomY - 0.045, cz + hd - 0.04, glow, false);
    }
    b.addRoomLight({
      id,
      position: new Vector3(cx, ceilingBottomY - 0.42, cz),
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
      const px0 = outSign > 0 ? wx - 0.05 : wx - 0.07;
      const px1 = outSign > 0 ? wx + 0.07 : wx + 0.05;
      const ax0 = outSign > 0 ? wx - 0.02 : wx - 0.20;
      const ax1 = outSign > 0 ? wx + 0.20 : wx + 0.02;
      b.addDeco(`${id}_pl`, px0, wy - 0.14, wz - 0.14, px1, wy + 0.14, wz + 0.14, ironDark, false);
      b.addDeco(`${id}_ar`, ax0, wy - 0.06, wz - 0.06, ax1, wy + 0.06, wz + 0.06, ironDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wx + outSign * 0.15, wy, wz), lookTarget });
    } else {
      const pz0 = outSign > 0 ? wz - 0.05 : wz - 0.07;
      const pz1 = outSign > 0 ? wz + 0.07 : wz + 0.05;
      const az0 = outSign > 0 ? wz - 0.02 : wz - 0.20;
      const az1 = outSign > 0 ? wz + 0.20 : wz + 0.02;
      b.addDeco(`${id}_pl`, wx - 0.14, wy - 0.14, pz0, wx + 0.14, wy + 0.14, pz1, ironDark, false);
      b.addDeco(`${id}_ar`, wx - 0.06, wy - 0.06, az0, wx + 0.06, wy + 0.06, az1, ironDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wx, wy, wz + outSign * 0.15), lookTarget });
    }
  };

  // =========================================================================
  // 1. WARM SANDSTONE FLOOR & KASBAH PERIMETER WALLS (46m x 38m)
  // =========================================================================
  b.addSolid('ss_floor_main', -23.4, -0.4, -19.4, 23.4, 0.0, 19.4, floorSandstone, 'concrete', true, false);
  // Shaded cool stone floor inside the underground East Cistern Tunnel & North Bazaar Arcade
  b.addDeco('ss_fl_cist', 18.0, 0.004, -18.8, 22.8, 0.012, 18.8, floorCistern, false);
  b.addDeco('ss_fl_n_arc', -22.8, 0.004, -18.8, 18.0, 0.012, -14.0, floorCistern, false);
  // Decorative woven Moroccan bazaar rugs marking key alley junctions
  b.addAreaRug('ss_rug_n', -13.2, 0.014, -17.4, -9.6, -15.0, '#9c2d24', '#d8a648');
  b.addAreaRug('ss_rug_s', 9.6, 0.014, 15.0, 13.2, 17.4, '#1c646a', '#d8a648');
  b.addAreaRug('ss_rug_w', -21.6, 0.014, -3.8, -19.2, -0.2, '#8a2820', '#d8a648');

  addKasbahBlock('ss_perim_n', -23.5, -19.5, 23.5, -19.0, WALL_H, wallSandstone);
  addKasbahBlock('ss_perim_s', -23.5, 19.0, 23.5, 19.5, WALL_H, wallSandstone);
  addKasbahBlock('ss_perim_w', -23.5, -19.0, -23.0, 19.0, WALL_H, wallTerracotta);
  addKasbahBlock('ss_perim_e', 23.0, -19.0, 23.5, 19.0, WALL_H, wallSandstone);

  // Offset Kasbah wall baffles breaking long alley sightlines into intimate corner fights
  addKasbahBlock('ss_baf_n', -1.8, -19.0, 1.8, -16.8, TUN_H, wallTerracotta);
  addKasbahBlock('ss_baf_s', -1.8, 16.8, 1.8, 19.0, TUN_H, wallTerracotta);
  addKasbahBlock('ss_baf_w', -23.0, 3.2, -21.2, 5.6, TUN_H, wallSandstone);
  addKasbahBlock('ss_baf_e', 21.2, -5.6, 23.0, -3.2, TUN_H, wallTerracotta);

  // =========================================================================
  // 2. SOLID KASBAH BUILDINGS CARVING TIGHT BRANCHING ALLEYS & CISTERN TUNNELS
  // =========================================================================
  // West Oasis Wall block (x=-18.0..-9.0, z=-7.2..7.2 — clean solid backing for West 2F Rooftop Terrace!)
  addKasbahBlock('ss_blk_w_oasis', -18.0, -7.2, -9.0, 7.2, WALL_H, wallSandstone);
  // NW Bazaar block (separates West Kasbah Alley from NW Spice Alley at x=-9.0..-4.8; NW Cut runs z=-10.2..-7.2!)
  addKasbahBlock('ss_blk_nw_n', -18.0, -14.0, -9.0, -10.2, WALL_H, wallTerracotta);
  // SW Bazaar block (SW Carpet Passage runs z=7.2..10.4 linking West Alley -> SW Alley!)
  addKasbahBlock('ss_blk_sw_s', -18.0, 10.4, -9.0, 14.0, WALL_H, wallTerracotta);
  // North mid blocks (split at x=-1.6..1.6 by North Framed Plaster Breach Cut!)
  addKasbahBlock('ss_blk_n_w', -4.8, -14.0, -1.6, -7.2, WALL_H, wallSandstone);
  addKasbahBlock('ss_blk_n_e', 1.6, -14.0, 9.0, -7.2, WALL_H, wallTerracotta);
  // NE Cistern block (separates East Cistern Tunnel from NE Archway Alley x=9.0..13.6; East Cistern Cut runs z=-4.4..0.0!)
  addKasbahBlock('ss_blk_ne_out', 13.6, -14.0, 18.0, -4.4, WALL_H, wallSandstone);
  // East center block (between East Cistern Passage z=-4.4..0.0 and SE Breach Cut z=4.6..7.6!)
  addKasbahBlock('ss_blk_e_mid', 9.0, 0.0, 18.0, 4.6, WALL_H, wallTerracotta);
  addKasbahBlock('ss_blk_se_out', 13.6, 7.6, 18.0, 14.0, WALL_H, wallSandstone);
  // South center blocks (split at x=-1.7..1.7 by South Glass Bazaar Archway!)
  addKasbahBlock('ss_blk_s_w', -4.8, 7.2, -1.7, 14.0, WALL_H, wallTerracotta);
  addKasbahBlock('ss_blk_s_e', 1.7, 7.2, 9.0, 14.0, WALL_H, wallSandstone);

  // =========================================================================
  // 3. VAULTED CISTERN ROOFS, STONE ALLEY ARCHES & TIMBER PERGOLA SHADE BEAMS
  // =========================================================================
  // 100% roofed cool Underground East Cistern Tunnel & North Vaulted Bazaar Arcade!
  b.addSolid('ss_roof_cist_e', 17.8, TUN_H, -19.2, 23.2, TUN_H + 0.34, 19.2, wallSandstone, 'concrete', false, true);
  b.addSolid('ss_roof_cist_br', 9.0, TUN_H, -14.0, 18.0, TUN_H + 0.34, 14.0, wallSandstone, 'concrete', false, true);
  b.addSolid('ss_roof_n_arc', -23.2, TUN_H, -19.2, 18.0, TUN_H + 0.34, -13.8, wallSandstone, 'concrete', false, true);
  // Roofed narrow cut-through tunnels on West & North/South
  b.addSolid('ss_roof_nw_cut', -18.0, TUN_H, -10.4, -9.0, TUN_H + 0.34, -7.2, wallSandstone, 'concrete', false, true);
  b.addSolid('ss_roof_sw_cut', -18.0, TUN_H, 7.2, -9.0, TUN_H + 0.34, 10.6, wallSandstone, 'concrete', false, true);
  b.addSolid('ss_roof_n_mid', -1.8, TUN_H, -14.0, 1.8, TUN_H + 0.34, -7.2, wallSandstone, 'concrete', false, true);
  b.addSolid('ss_roof_s_mid', -1.8, TUN_H, 7.2, 1.8, TUN_H + 0.34, 14.0, wallSandstone, 'concrete', false, true);

  // Overhead stone archway lintels & timber pergola shade beams across West Kasbah & South Canyon Alleys!
  for (const rz of [-12.0, -6.0, 0.0, 6.0, 12.0]) {
    addAlleyArchway(`ss_arch_w_${rz}`, -23.0, rz - 0.30, -18.0, rz + 0.30, TUN_H, wallSandstone);
    b.addDeco(`ss_beam_w_${rz}`, -23.0, TUN_H + 0.14, rz + 1.6, -18.0, TUN_H + 0.34, rz + 2.0, woodBeam, true);
  }
  for (const rx of [-16.0, -10.0, -4.0, 4.0, 10.0, 16.0]) {
    addAlleyArchway(`ss_arch_s_${rx}`, rx - 0.30, 14.0, rx + 0.30, 19.0, TUN_H, wallTerracotta);
    b.addDeco(`ss_beam_s_${rx}`, rx + 1.6, TUN_H + 0.14, 14.0, rx + 2.0, TUN_H + 0.34, 19.0, woodBeam, true);
  }
  // Vivid teal & crimson bazaar shade awnings tucked cleanly over West & South alley stretches!
  b.addDeco('ss_awn_w_n', -23.0, 3.35, -11.5, -20.2, 3.45, -7.0, awningTeal, false);
  b.addDeco('ss_awn_w_s', -20.6, 3.35, 7.2, -18.0, 3.45, 11.4, awningCrimson, false);
  b.addDeco('ss_awn_s_w', -15.4, 3.35, 16.2, -11.0, 3.45, 19.0, awningCrimson, false);
  b.addDeco('ss_awn_s_e', 11.0, 3.35, 14.0, 15.4, 3.45, 16.6, awningTeal, false);

  // Vaulted cistern stone wall pilasters alternating cleanly along East Cistern Tunnel (open sprint centerline!)
  for (const [cx, cz] of [[18.45, -11.4], [22.45, -1.6], [18.45, 8.8]] as const) {
    b.addCylinder({ name: `ss_cist_col_${cz}`, x: cx, y: 0, z: cz, height: TUN_H, diameter: 0.68, mat: wallSandstone, grounded: true, collider: true, tessellation: 12, includeInNav: true });
  }

  // =========================================================================
  // 4. CENTRAL FOUNTAIN OASIS & WEST 2F KASBAH ROOFTOP TERRACE
  // =========================================================================
  // Iconic Sketchfab Neoclassical Marble Fountain anchoring the sunlit Central Oasis!
  b.addNeoclassicalFountainMonument('ss_fountain_core', 0.4, 0, 0.0, wallSandstone, woodBeam, awningTeal);

  // West-Wall 2F Kasbah Rooftop Terrace (y = 2.8m) spanning x=-9.0..-6.6, z=-2.2..+2.2 with twin sandstone stairs!
  b.addSolid('ss_terr_deck', -9.0, TERR_Y - 0.24, -2.2, -6.6, TERR_Y, 2.2, wallSandstone, 'concrete');
  b.addSolid('ss_terr_post_n', -6.95, 0, -2.2, -6.6, TERR_Y - 0.24, -1.85, wallTerracotta, 'concrete');
  b.addSolid('ss_terr_post_s', -6.95, 0, 1.85, -6.6, TERR_Y - 0.24, 2.2, wallTerracotta, 'concrete');
  b.addSolid('ss_terr_rail_n', -6.82, TERR_Y, -2.2, -6.6, TERR_Y + 0.96, -0.7, wallSandstone, 'concrete');
  b.addSolid('ss_terr_rail_s', -6.82, TERR_Y, 0.7, -6.6, TERR_Y + 0.96, 2.2, wallSandstone, 'concrete');
  b.addDeco('ss_terr_bar', -6.80, TERR_Y + 0.92, -2.2, -6.62, TERR_Y + 1.00, 2.2, woodBeam, false);

  b.addStaircase({
    name: 'ss_stair_terr_n',
    x0: -8.8,
    z0: -7.0,
    x1: -6.6,
    z1: -2.2,
    yLow: 0,
    yHigh: TERR_Y,
    riseAxis: '+z',
    treadMat: wallSandstone,
    railMat: woodBeam,
    railSides: 'max',
  });
  b.addStaircase({
    name: 'ss_stair_terr_s',
    x0: -8.8,
    z0: 2.2,
    x1: -6.6,
    z1: 7.0,
    yLow: 0,
    yHigh: TERR_Y,
    riseAxis: '-z',
    treadMat: wallSandstone,
    railMat: woodBeam,
    railSides: 'max',
  });

  // =========================================================================
  // 5. 3 FRAMED BREACHABLE PLASTER SOFT WALLS, 2 GLASS ARCHES & 7 VOXELS
  // =========================================================================
  b.addSoftWall({ id: 'ss_soft_n_mid', position: new Vector3(0, 0, -10.6), width: 3.2, height: 2.8, yawRad: 0 });
  b.addSolid('ss_soft_n_hdr', -1.6, 2.8, -10.85, 1.6, TUN_H, -10.35, wallTerracotta, 'concrete', false);

  b.addSoftWall({ id: 'ss_soft_nw_cut', position: new Vector3(-13.5, 0, -8.7), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('ss_soft_nw_hdr', -13.75, 2.8, -10.2, -13.25, TUN_H, -7.2, wallTerracotta, 'concrete', false);

  b.addSoftWall({ id: 'ss_soft_se_cut', position: new Vector3(15.8, 0, 6.1), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('ss_soft_se_hdr', 15.55, 2.8, 4.6, 16.05, TUN_H, 7.6, wallTerracotta, 'concrete', false);

  // Shatterable Bazaar Glass Archways (South Courtyard Arch + East Cistern Arch)
  b.addGlassPartition({ id: 'ss_glass_s_mid', position: new Vector3(0, 1.4, 10.6), width: 3.4, height: 2.8, yawRad: 0, frameMat: woodBeam, floorY: 0, ceilingY: TUN_H });
  b.addSolid('ss_glass_s_hdr', -1.7, 2.8, 10.45, 1.7, TUN_H, 10.75, wallTerracotta, 'concrete', false);

  b.addGlassPartition({ id: 'ss_glass_e_cist', position: new Vector3(13.6, 1.4, -2.2), width: 4.4, height: 2.8, yawRad: Math.PI * 0.5, frameMat: woodBeam, floorY: 0, ceilingY: TUN_H });
  b.addSolid('ss_glass_e_hdr', 13.45, 2.8, -4.4, 13.75, TUN_H, 0.0, wallTerracotta, 'concrete', false);

  // 7 All-Material Destructible Voxel Covers (sandstone, wood market stalls, terracotta brick)
  b.addDestructibleMaterial({ id: 'ss_vox_n_w', x0: -9.8, y0: 0, z0: -16.7, x1: -7.6, y1: 1.42, z1: -16.2, materialKind: 'sandstone', material: wallSandstone });
  b.addDestructibleMaterial({ id: 'ss_vox_n_e', x0: 7.6, y0: 0, z0: -16.7, x1: 9.8, y1: 1.44, z1: -16.24, materialKind: 'wood', material: woodBeam });
  b.addDestructibleMaterial({ id: 'ss_vox_w_n', x0: -21.2, y0: 0, z0: -6.8, x1: -19.2, y1: 1.44, z1: -6.34, materialKind: 'brick', material: wallTerracotta });
  b.addDestructibleMaterial({ id: 'ss_vox_e_s', x0: 19.2, y0: 0, z0: 3.4, x1: 21.2, y1: 1.42, z1: 3.9, materialKind: 'sandstone', material: wallSandstone });
  b.addDestructibleMaterial({ id: 'ss_vox_oasis_e', x0: 5.4, y0: 0, z0: -1.4, x1: 5.9, y1: 1.42, z1: 1.2, materialKind: 'sandstone', material: wallSandstone });
  b.addDestructibleMaterial({ id: 'ss_vox_oasis_n', x0: 2.2, y0: 0, z0: -5.2, x1: 4.4, y1: 1.44, z1: -4.74, materialKind: 'wood', material: woodBeam });
  b.addDestructibleMaterial({ id: 'ss_vox_s_w', x0: -12.4, y0: 0, z0: 16.0, x1: -10.2, y1: 1.42, z1: 16.5, materialKind: 'brick', material: wallTerracotta });

  // =========================================================================
  // 6. KASBAH BAZAAR PROPS (SANDBAGS, PALLETS, BARRELS, BARRIERS & HEDGES)
  // =========================================================================
  b.addSketchfabSandbags('ss_sb_nw', -20.2, 0, -17.2, 0.2);
  b.addSketchfabPalletCrates('ss_cr_ne', 21.2, 0, -16.8, -0.2);
  b.addSketchfabOilDrum('ss_dr_w_mid', -19.2, 0, -1.8, 0.35);
  b.addSketchfabSandbags('ss_sb_oasis_n', -3.6, 0, -4.6, 0.25);
  b.addSketchfabPalletCrates('ss_cr_oasis_s', 4.4, 0, 4.6, -0.18);
  b.addSketchfabOilDrum('ss_dr_cist', 11.4, 0, -9.8, 0.4);
  b.addEditedJerseyBarrier('ss_jb_sw', new Vector3(-20.0, 0, 14.8), 0.32);
  b.addEditedJerseyBarrier('ss_jb_se', new Vector3(20.0, 0, 14.8), -0.32);
  b.addSketchfabPalletCrates('ss_cr_s_e', 11.4, 0, 11.4, 0.12);
  b.addSketchfabSandbags('ss_sb_n_e', 14.8, 0, -17.4, -0.2);

  // =========================================================================
  // 7. 8 DYNAMIC HAVOK CLUTTER PROPS
  // =========================================================================
  b.addClutter('ss_ext_n', 'extinguisher', new Vector3(-4.2, 0, -18.2), 0.2);
  b.addClutter('ss_ext_cist', 'extinguisher', new Vector3(18.6, 0, -6.2), 0.5);
  b.addClutter('ss_ext_s', 'extinguisher', new Vector3(4.2, 0, 18.2), -0.2);

  b.addTacticalDeskOrTable('ss_desk_ne', 11.4, 0, -6.4, 12.8, 0.78, -5.7, woodBeam, ironDark);
  b.addClutter('ss_mon_ne', 'monitor', new Vector3(12.1, 0.78, -6.05), 0);
  b.addClutter('ss_chair_ne', 'office_chair', new Vector3(12.1, 0, -5.05), Math.PI);

  b.addClutter('ss_crate_w', 'crate', new Vector3(-20.4, 0, 10.6), 0.28);
  b.addClutter('ss_crate_oasis', 'crate', new Vector3(-3.8, 0, 4.4), -0.22);
  b.addClutter('ss_crate_sw', 'crate', new Vector3(-14.6, 0, 8.8), 0.35);

  // =========================================================================
  // 8. 4 FLUSH ARCHITECTURAL WALL SIGNS (CLEAR SIGHTLINES)
  // =========================================================================
  b.addWallSign({ name: 'ss_sign_oasis_n', x: 5.2, y: 4.35, z: -7.18, yawRad: 0, title: 'FOUNTAIN OASIS', subtitle: 'KASBAH COURT · 2F TERRACE', width: 3.4, height: 0.74, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'ss_sign_oasis_s', x: 5.2, y: 4.35, z: 7.18, yawRad: Math.PI, title: 'SOUTH CANYON', subtitle: 'BAZAAR ARCHWAYS', width: 3.4, height: 0.74, accentHex: '#14b8a6' });
  b.addWallSign({ name: 'ss_sign_w_alley', x: -22.98, y: 2.95, z: -3.0, yawRad: Math.PI * 0.5, title: 'KASBAH ALLEY', subtitle: 'SPICE ARCADE · WEST LANE', width: 3.0, height: 0.66, accentHex: '#f97316' });
  b.addWallSign({ name: 'ss_sign_e_cist', x: 22.98, y: 2.95, z: 2.4, yawRad: -Math.PI * 0.5, title: 'CISTERN TUNNEL', subtitle: 'UNDERGROUND PASSAGE', width: 3.0, height: 0.66, accentHex: '#38bdf8' });

  // =========================================================================
  // 9. PRACTICAL WARM LANTERN & GOLDEN SUNLIGHT FILL (3 SHOOTABLE)
  // =========================================================================
  addLanternBar('ss_l_n_w', -11.0, TUN_H, -16.4, true, [1.0, 0.84, 0.56], 2.4, 16.0, true);
  addLanternBar('ss_l_cist_mid', 20.4, TUN_H, 1.5, false, [0.76, 0.94, 1.0], 2.5, 16.0, true);
  addLanternBar('ss_l_cist_br', 11.4, TUN_H, -2.2, true, [1.0, 0.84, 0.56], 2.4, 14.0, true);

  addLanternBar('ss_l_n_e', 11.0, TUN_H, -16.4, true, [1.0, 0.84, 0.56], 2.2, 16.0, false);
  addLanternBar('ss_l_cist_n', 20.4, TUN_H, -9.2, false, [0.78, 0.94, 1.0], 2.2, 15.0, false);
  addLanternBar('ss_l_cist_s', 20.4, TUN_H, 11.2, false, [1.0, 0.84, 0.56], 2.2, 15.0, false);
  addLanternBar('ss_l_se_br', 11.4, TUN_H, 10.6, false, [1.0, 0.84, 0.56], 2.1, 13.0, false);

  b.addRoomLight({ id: 'ss_sun_oasis', position: new Vector3(0.4, 5.2, 0.0), color: [1.0, 0.92, 0.78], intensity: 2.8, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_sun_w', position: new Vector3(-20.4, 4.8, -1.0), color: [1.0, 0.90, 0.74], intensity: 2.2, range: 22.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_sun_s', position: new Vector3(0.0, 4.8, 16.2), color: [1.0, 0.90, 0.74], intensity: 2.2, range: 22.0, shootableFixture: false });

  // =========================================================================
  // 10. 4 FLUSH CCTVS, ACOUSTIC ROOMS, 16 SPAWNS & 28 ALLEY WAYPOINTS
  // =========================================================================
  addWallCctv('ss_cam_n', 'CAM 01 NORTH ARCADE', -18.5, 3.3, -18.8, 'z', 1, new Vector3(-5.0, 1.2, -16.2));
  addWallCctv('ss_cam_oasis', 'CAM 02 FOUNTAIN OASIS', 9.0, 4.2, -5.6, 'x', -1, new Vector3(0.4, 1.4, 0.0));
  addWallCctv('ss_cam_cist', 'CAM 03 CISTERN TUNNEL', 23.0, 3.3, 12.0, 'x', -1, new Vector3(20.4, 1.2, 0.0));
  addWallCctv('ss_cam_s', 'CAM 04 SOUTH CANYON', 18.0, 3.3, 18.8, 'z', -1, new Vector3(4.0, 1.2, 16.2));

  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['ss_terr_2f', '2F KASBAH TERRACE', '2F', -9.0, 2.5, -2.6, -6.4, WALL_H, 2.6],
    ['ss_oasis', 'CENTRAL FOUNTAIN OASIS', '1F', -9.0, 0, -7.2, 9.0, WALL_H, 7.2],
    ['ss_n_arc', 'NORTH BAZAAR ARCADE', '1F', -23.0, 0, -19.0, 23.0, TUN_H, -14.0],
    ['ss_s_can', 'SOUTH CANYON ALLEY', '1F', -23.0, 0, 14.0, 23.0, WALL_H, 19.0],
    ['ss_w_alley', 'WEST KASBAH ALLEY', '1F', -23.0, 0, -14.0, -18.0, WALL_H, 14.0],
    ['ss_e_cist', 'EAST CISTERN TUNNEL', '1F', 18.0, 0, -14.0, 23.0, TUN_H, 14.0],
    ['ss_ne_cist', 'NE CISTERN PASSAGE', '1F', 9.0, 0, -14.0, 18.0, TUN_H, 0.0],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: 'concrete' });
  }

  const portals: Array<[string, string, string, [number, number, number]]> = [
    ['p_n_w', 'ss_n_arc', 'ss_w_alley', [-20.4, 1.5, -14.0]],
    ['p_n_e', 'ss_n_arc', 'ss_e_cist', [20.4, 1.5, -14.0]],
    ['p_s_w', 'ss_s_can', 'ss_w_alley', [-20.4, 1.5, 14.0]],
    ['p_s_e', 'ss_s_can', 'ss_e_cist', [20.4, 1.5, 14.0]],
    ['p_n_nw', 'ss_n_arc', 'ss_oasis', [-7.0, 1.5, -10.6]],
    ['p_n_ne', 'ss_n_arc', 'ss_ne_cist', [11.4, 1.5, -14.0]],
    ['p_e_ne', 'ss_e_cist', 'ss_ne_cist', [18.0, 1.5, -2.2]],
    ['p_ne_oa', 'ss_ne_cist', 'ss_oasis', [9.0, 1.5, -2.2]],
    ['p_s_sw', 'ss_s_can', 'ss_oasis', [-7.0, 1.5, 10.6]],
    ['p_w_sw', 'ss_w_alley', 'ss_oasis', [-13.6, 1.5, 8.8]],
    ['p_s_se', 'ss_s_can', 'ss_oasis', [11.4, 1.5, 10.6]],
    ['p_oa_terr', 'ss_oasis', 'ss_terr_2f', [-7.8, 2.8, 0.0]],
  ];
  for (const [id, roomA, roomB, pos] of portals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'ss_sp_atk_nw', label: 'NW ARCADE', team: 'attacker', position: new Vector3(-20.4, 0.02, -15.2), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_n_w', label: 'NORTH ARCADE W', team: 'attacker', position: new Vector3(-13.4, 0.02, -16.4), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_w_n', label: 'KASBAH ALLEY N', team: 'attacker', position: new Vector3(-20.4, 0.02, -10.4), yawRad: Math.PI },
    { id: 'ss_sp_atk_w_s', label: 'KASBAH ALLEY S', team: 'attacker', position: new Vector3(-20.4, 0.02, 0.6), yawRad: 0 },
    { id: 'ss_sp_atk_sw', label: 'SW CANYON TURN', team: 'attacker', position: new Vector3(-20.4, 0.02, 16.8), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_s_w', label: 'SOUTH CANYON W', team: 'attacker', position: new Vector3(-14.2, 0.02, 16.2), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_nw_cut', label: 'NW SPICE ALLEY', team: 'attacker', position: new Vector3(-7.0, 0.02, -10.8), yawRad: Math.PI },
    { id: 'ss_sp_atk_sw_cut', label: 'SW CARPET ALLEY', team: 'attacker', position: new Vector3(-7.0, 0.02, 10.8), yawRad: 0 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'ss_sp_def_ne', label: 'NE CISTERN', team: 'defender', position: new Vector3(20.4, 0.02, -14.8), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_n_e', label: 'NORTH ARCADE E', team: 'defender', position: new Vector3(12.2, 0.02, -16.4), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_e_n', label: 'CISTERN TUNNEL N', team: 'defender', position: new Vector3(20.2, 0.02, -7.8), yawRad: Math.PI },
    { id: 'ss_sp_def_e_s', label: 'CISTERN TUNNEL S', team: 'defender', position: new Vector3(20.2, 0.02, 11.4), yawRad: 0 },
    { id: 'ss_sp_def_se', label: 'SE CANYON TURN', team: 'defender', position: new Vector3(20.4, 0.02, 16.8), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_s_e', label: 'SOUTH CANYON E', team: 'defender', position: new Vector3(13.8, 0.02, 16.4), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_se_cut', label: 'SE MOSQUE STEPS', team: 'defender', position: new Vector3(11.4, 0.02, 8.8), yawRad: 0 },
    { id: 'ss_sp_def_terr', label: '2F KASBAH TERRACE', team: 'defender', position: new Vector3(-7.8, TERR_Y + 0.02, 0.0), yawRad: -Math.PI * 0.5 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-20.4, 0.14, -15.2), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(20.4, 0.14, 16.6), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(0.0, 0.14, 15.2), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'ss_circuit_core',
      label: 'Fountain Oasis & Cistern Tunnels',
      floorLabel: '1F',
      siteA: { callout: '1F FOUNTAIN OASIS', floor: '1F', center: new Vector3(-2.6, 0, 0.0), radiusM: 2.8 },
      siteB: { callout: '1F EAST CISTERN TUNNEL', floor: '1F', center: new Vector3(20.2, 0, 1.4), radiusM: 2.6 },
      defenderSpawns,
    },
    false,
  );

  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_ss_nw', '1F', 'roam', -20.4, 0, -15.2],
    ['wp_ss_n1', '1F', 'roam', -12.0, 0, -16.2],
    ['wp_ss_n2', '1F', 'roam', -4.2, 0, -15.4],
    ['wp_ss_n3', '1F', 'roam', 4.2, 0, -15.4],
    ['wp_ss_n4', '1F', 'roam', 11.4, 0, -16.2],
    ['wp_ss_ne', '1F', 'roam', 20.4, 0, -15.2],
    ['wp_ss_e1', '1F', 'roam', 20.2, 0, -7.8],
    ['wp_ss_e2', '1F', 'roam', 19.2, 0, 0.2],
    ['wp_ss_e3', '1F', 'roam', 20.4, 0, 11.4],
    ['wp_ss_se', '1F', 'roam', 20.4, 0, 16.6],
    ['wp_ss_s1', '1F', 'roam', 11.4, 0, 16.4],
    ['wp_ss_s2', '1F', 'roam', 4.0, 0, 15.4],
    ['wp_ss_s3', '1F', 'roam', -4.0, 0, 15.4],
    ['wp_ss_s4', '1F', 'roam', -13.8, 0, 16.4],
    ['wp_ss_sw', '1F', 'roam', -20.4, 0, 16.6],
    ['wp_ss_w1', '1F', 'roam', -20.4, 0, 8.8],
    ['wp_ss_w2', '1F', 'roam', -20.4, 0, 0.2],
    ['wp_ss_w3', '1F', 'roam', -20.4, 0, -9.8],
    ['wp_ss_nw_cut', '1F', 'approach', -7.0, 0, -10.4],
    ['wp_ss_ne_cut', '1F', 'approach', 11.4, 0, -10.2],
    ['wp_ss_e_arch', '1F', 'approach', 15.6, 0, -2.2],
    ['wp_ss_se_cut', '1F', 'approach', 11.4, 0, 9.2],
    ['wp_ss_sw_pass', '1F', 'approach', -13.4, 0, 8.8],
    ['wp_ss_sw_cut', '1F', 'approach', -7.0, 0, 10.4],
    ['wp_ss_oa_n', '1F', 'anchor', 0.4, 0, -4.6],
    ['wp_ss_oa_w', '1F', 'anchor', -4.2, 0, 0.0],
    ['wp_ss_oa_s', '1F', 'anchor', 0.4, 0, 4.8],
    ['wp_ss_terr_c', '2F', 'anchor', -7.8, TERR_Y, 0.0],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(-4.0, 1.5, -15.6),
    initialSitePairIndex,
  });
}
