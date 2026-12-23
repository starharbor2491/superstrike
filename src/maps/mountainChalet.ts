import type { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { TacticalMapWorld } from './mapTypes';

/**
 * MAP 3: MOUNTAIN CHALET (Chalet inspired)
 * 3 Complete Floors: B1 Snowmobile Garage & Wine Cellar (Y = -3.2m), 1F Fireplace Great Room (Y = 0.0m), 2F Master Suite & Office Balcony (Y = +3.2m).
 * - Signature Feature: Iconic DOUBLE-WIDE EXTERIOR B1 SNOWMOBILE GARAGE SOFT WALL
 *   (two side-by-side 2.4m destructible panels on the snowy exterior trench — prime VULCAN vs VOLT Bandit Tricking site!)
 * - 2 Selectable Bomb Site Pairs:
 *   1) B1 Snowmobile Garage (A) & B1 Wine Cellar (B)
 *   2) 2F Master Suite (A) & 2F Office Balcony (B)
 * - 3 Safe Exterior Spawns (Lakeside Pier, Helipad Landing, Campfire Ridge), 4 Rappel Faces, 4 Drone Vents, 3 Hatches, 2 Vertical Floors, 6 CCTVs, 19 Callouts
 */
export function buildMountainChaletMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'mountain_chalet', assetRegistry);

  // Crisp alpine timber, stone & snow PBR palette
  const snowMat = b.makeMaterial('snow', 'snow', '#dce4ee', '#b2c2d6', 0.86, 0.02, 10);
  const stoneMat = b.makeMaterial('alpine_stone', 'alpine_stone', '#6f7378', '#484c52', 0.86, 0.04, 3, true);
  const logMat = b.makeMaterial('timber_log', 'timber_log', '#7a5233', '#4b311d', 0.80, 0.04, 3, true);
  const pineFloorMat = b.makeMaterial('pine_floor', 'wood_plank', '#9b724b', '#6c4d30', 0.70, 0.05, 5);
  const garageConcMat = b.makeMaterial('garage_conc', 'concrete', '#585f68', '#3c424a', 0.85, 0.06, 4);
  const cellarBrickMat = b.makeMaterial('cellar_brick', 'cinderblock', '#6c493c', '#472d24', 0.88, 0.03, 3);
  const darkIronMat = b.makeMaterial('dark_iron', 'metal_trim', '#22262d', '#14171c', 0.62, 0.42, 2);
  const pineNeedleMat = b.makeMaterial('alpine_pine', 'grass', '#243c29', '#152519', 0.92, 0.0, 4, true);
  const extGlassMat = b.makeFlatMaterial('ext_win_glass', [0.16, 0.24, 0.34], 0.34, 0.28);
  const creamPillowMat = b.makeFlatMaterial('cream_pillow', [0.88, 0.85, 0.78], 0.88, 0.0);
  const amberReflectorMat = b.makeFlatMaterial('bollard_amber', [0.92, 0.62, 0.14], 0.40, 0.25);
  const snowmobileCowlMat = b.makeFlatMaterial('snowmobile_cowl', [0.76, 0.16, 0.14], 0.48, 0.24);

  b.addSkyBackdrop('#27436b', '#87a8cc', '#c6d6e6');

  // =========================================================================
  // 1. SNOWY ALPINE GROUNDS + SUNKEN GARAGE DRIVEWAY TRENCH + SAFE SPAWNS
  // =========================================================================
  // Building footprint: X[-12..12], Z[-10..10]
  // North Garage Approach Trench at X[-8.10..1.10], Z[-21..-10]: ZERO coplanar snow/retaining-wall overlap!
  b.addSolid('snow_n_west', -26, -0.30, -24, -8.10, 0.0, -10.0, snowMat);
  b.addSolid('snow_n_east', 1.10, -0.30, -24, 26, 0.0, -10.0, snowMat);
  b.addSolid('snow_n_far', -8.10, -0.30, -24, 1.10, 0.0, -21.0, snowMat);
  // Sunken concrete driveway pad directly outside B1 Snowmobile Garage double soft wall (Y = -3.20)
  b.addSolid('trench_pad', -7.8, -3.50, -13.6, 0.8, -3.20, -10.0, garageConcMat);
  // 100% Symmetric Retaining Stone Walls flush with snow at Y=0.0 + matching overhanging stone coping caps & safety bollards!
  b.addSolid('trench_retain_w', -8.10, -3.20, -21.0, -7.80, 0.0, -10.0, stoneMat);
  b.addSolid('trench_retain_e', 0.80, -3.20, -21.0, 1.10, 0.0, -10.0, stoneMat);
  b.addDeco('trench_coping_w', -8.16, 0.0, -21.04, -7.74, 0.14, -10.0, stoneMat);
  b.addDeco('trench_coping_e', 0.74, 0.0, -21.04, 1.16, 0.14, -10.0, stoneMat);
  for (const bz of [-19.8, -17.2, -14.6, -12.0]) {
    for (const bx of [-7.95, 0.95]) {
      b.addDeco(`trench_bol_${bx}_${bz}`, bx - 0.07, 0.14, bz - 0.07, bx + 0.07, 0.72, bz + 0.07, darkIronMat);
      b.addDeco(`trench_bol_ref_${bx}_${bz}`, bx - 0.078, 0.56, bz - 0.078, bx + 0.078, 0.64, bz + 0.078, amberReflectorMat);
    }
  }
  // Wide walkable driveway ramp connecting North Snow Yard (Y=0 at Z=-21.0) down to Garage Pad (Y=-3.20 at Z=-13.6) — no protruding handrails!
  b.addStaircase({
    name: 'garage_driveway_ramp',
    x0: -7.8,
    z0: -21.0,
    x1: 0.8,
    z1: -13.6,
    yLow: -3.20,
    yHigh: 0.0,
    riseAxis: '-z',
    treadMat: garageConcMat,
    railMat: darkIronMat,
    surface: 'concrete',
    includeRails: false,
  });

  // Remaining snow courtyards
  b.addSolid('snow_south', -26, -0.30, 10.0, 26, 0.0, 24, snowMat);
  b.addSolid('snow_west', -26, -0.30, -10.0, -12.0, 0.0, 10.0, snowMat);
  b.addSolid('snow_east', 12.0, -0.30, -10.0, 26, 0.0, 10.0, snowMat);

  // Alpine perimeter stone walls
  b.addSolid('perim_n', -26, 0, -24.3, 26, 2.8, -24.0, stoneMat);
  b.addSolid('perim_s', -26, 0, 24.0, 26, 2.8, 24.3, stoneMat);
  b.addSolid('perim_w', -26.3, 0, -24.0, -26.0, 2.8, 24.0, stoneMat);
  b.addSolid('perim_e', 26.0, 0, -24.0, 26.3, 2.8, 24.0, stoneMat);

  // Snow-dusted alpine pine forest framing the snowy mountain grounds (0 extra draw calls!)
  const pines: Array<[string, number, number, number]> = [
    ['p1', -14.2, -16.8, 7.6],
    ['p2', -10.8, -21.4, 8.4],
    ['p3', 5.2, -21.4, 8.2],
    ['p4', 10.8, -19.8, 7.4],
    ['p5', 15.2, -16.2, 8.6],
    ['p6', 19.2, -12.5, 7.0],
    ['p7', -18.5, -12.8, 7.8],
    ['p8', -16.5, -21.0, 8.8],
    ['p9', -17.5, 15.0, 7.5],
    ['p10', 17.5, 15.0, 7.9],
    ['p11', 19.5, 9.5, 6.8],
    ['p12', -19.5, 9.5, 7.2],
  ];
  for (const [pn, px, pz, ph] of pines) {
    b.addAlpinePineTree(`mc_${pn}`, px, 0.0, pz, ph, logMat, pineNeedleMat, snowMat);
  }

  // Anti-spawn-peek cover at Lakeside Pier Spawn (-7.2, 0, 22.0):
  // Compact 3.8m Alpine River-Stone & Timber Ski Pavilion with sloped snow-laden pitched gable roof
  // shielding 100% of 1F Lakeside Door & 2F South Panoramic Glass while opening a panoramic snowy vista
  // straight onto the real 2-story Mountain Chalet timber lodge, chimney, glowing windows & pine forest!
  b.addSolid('boathouse_kiosk_base', -5.6, 0.0, 17.5, -1.8, 1.15, 19.3, stoneMat, 'concrete');
  b.addSolid('boathouse_kiosk_wall', -5.5, 1.15, 17.6, -1.9, 2.98, 19.2, logMat, 'wood_stud');
  for (const px of [-5.55, -1.85]) {
    b.addDeco(`boathouse_pier_${px}`, px - 0.24, 0.0, 17.42, px + 0.24, 3.04, 19.38, stoneMat);
  }
  // Stepped pitched alpine gable snow-covered roof peaking at Y = 3.92m (authentic Swiss chalet ski kiosk silhouette!)
  const roofSteps: Array<[number, number, number]> = [
    [0.0, 2.98, 0.16],
    [0.34, 3.24, 0.16],
    [0.68, 3.50, 0.16],
    [1.02, 3.74, 0.18],
  ];
  for (let ri = 0; ri < roofSteps.length; ri++) {
    const [inset, ry, rh] = roofSteps[ri];
    b.addDeco(`boathouse_roof_eave_${ri}`, -6.05 + inset, ry, 17.15 + inset * 0.28, -1.35 - inset, ry + rh, 19.65 - inset * 0.28, darkIronMat);
    b.addDeco(`boathouse_roof_snow_${ri}`, -5.98 + inset, ry + rh, 17.22 + inset * 0.28, -1.42 - inset, ry + rh + 0.12, 19.58 - inset * 0.28, snowMat);
  }
  // Low stone courtyard bench & snow-dusted pine framing the left side of the lakeside clearing
  b.addAlpinePineTree('mc_p13', -12.8, 0.0, 17.4, 7.2, logMat, pineNeedleMat, snowMat);
  b.addAlpinePineTree('mc_p14', 11.4, 0.0, 17.6, 7.6, logMat, pineNeedleMat, snowMat);
  // Anti-spawn-peek cover at Helipad Landing Spawn (+21.5, 0, 0): Alpine Rock Outcrop + Helipad Pad
  b.addSolid('helipad_rock', 17.8, 0.0, -7.2, 19.2, 3.60, 7.2, stoneMat);
  b.addDeco('helipad_mark', 20.0, 0.01, -2.8, 23.8, 0.05, 2.8, darkIronMat);
  // Anti-spawn-peek cover at Campfire Ridge Spawn (-21.5, 0, 0): Alpine Stone-Pier Timber Firewood Shed with snowy roof cap
  b.addSolid('campfire_shed', -19.2, 0.0, -7.2, -17.8, 3.35, 7.2, logMat, 'wood_stud');
  for (const sz of [-7.2, -2.4, 2.4, 7.2]) {
    b.addDeco(`campfire_pier_${sz}`, -19.34, 0.0, sz - 0.24, -17.66, 3.42, sz + 0.24, stoneMat);
  }
  b.addDeco('campfire_shed_eave', -19.52, 3.35, -7.52, -17.48, 3.55, 7.52, darkIronMat);
  b.addDeco('campfire_shed_snow', -19.44, 3.55, -7.44, -17.56, 3.72, 7.44, snowMat);

  // Approach cover Jersey Barriers (including trench assault cover!)
  b.addEditedJerseyBarrier('mc_jb_trench', new Vector3(-3.5, -3.20, -12.6), 0);
  b.addEditedJerseyBarrier('mc_jb_s1', new Vector3(-5.0, 0.0, 13.4), 0.1);
  b.addEditedJerseyBarrier('mc_jb_e1', new Vector3(14.8, 0.0, -3.0), Math.PI * 0.5);
  b.addEditedJerseyBarrier('mc_jb_w1', new Vector3(-14.8, 0.0, 3.0), Math.PI * 0.5);

  // =========================================================================
  // 2. B1 SNOWMOBILE GARAGE (A) & WINE CELLAR (B) (Y = -3.20..-0.24)
  // =========================================================================
  b.addSolid('b1_floor', -12.0, -3.50, -10.0, 12.0, -3.20, 10.0, garageConcMat);

  // ICONIC NORTH B1 EXTERIOR WALL WITH DOUBLE-WIDE RIBBED ALPINE SNOWMOBILE GARAGE DOORS (X[-5.9..-1.1], 4.8m wide!)
  b.addSolid('b1_wall_n_w', -12.24, -3.20, -10.24, -5.9, -0.24, -10.0, stoneMat);
  // Dark alpine steel jamb & header framing the double-wide garage door opening
  b.addDeco('garage_jamb_l', -6.08, -3.20, -10.30, -5.88, -0.20, -9.98, darkIronMat);
  b.addDeco('garage_jamb_r', -1.12, -3.20, -10.30, -0.92, -0.20, -9.98, darkIronMat);
  b.addDeco('garage_header_trim', -6.10, -0.32, -10.32, -0.90, -0.16, -9.96, darkIronMat);
  b.addSoftWall({
    id: 'mc_garage_ext_left',
    position: new Vector3(-4.7, -3.20, -10.10),
    yawRad: 0,
    width: 2.4,
    height: 2.94,
    exteriorStyle: 'garage_door',
    roomA: 'mc_ext_trench',
    roomB: 'mc_b1_garage',
  });
  b.addSoftWall({
    id: 'mc_garage_ext_right',
    position: new Vector3(-2.3, -3.20, -10.10),
    yawRad: 0,
    width: 2.4,
    height: 2.94,
    exteriorStyle: 'garage_door',
    roomA: 'mc_ext_trench',
    roomB: 'mc_b1_garage',
  });
  b.addSolid('b1_wall_n_e', -1.1, -3.20, -10.24, 12.24, -0.24, -10.0, stoneMat);
  // Remaining B1 Foundation Walls
  b.addSolid('b1_wall_s', -12.24, -3.20, 10.0, 12.24, -0.24, 10.24, stoneMat);
  b.addSolid('b1_wall_w', -12.24, -3.20, -10.0, -12.0, -0.24, 10.0, stoneMat);
  b.addSolid('b1_wall_e', 12.0, -3.20, -10.0, 12.24, -0.24, 10.0, stoneMat);

  // B1 Divider: Snowmobile Garage (X[-12..1.0], Z[-10..0]) vs Wine Cellar (X[1.0..12], Z[-10..0])
  b.addSolid('b1_div_n', 0.88, -3.20, -10.0, 1.12, -0.24, -7.8, cellarBrickMat);
  b.addSoftWall({
    id: 'mc_b1_garage_wine_n',
    position: new Vector3(1.0, -3.20, -6.6),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 2.94,
    roomA: 'mc_b1_garage',
    roomB: 'mc_b1_wine',
  });
  b.addSolid('b1_div_m', 0.88, -3.20, -5.4, 1.12, -0.24, -4.2, cellarBrickMat);
  b.addSoftWall({
    id: 'mc_b1_garage_wine_s',
    position: new Vector3(1.0, -3.20, -3.0),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 2.94,
    roomA: 'mc_b1_garage',
    roomB: 'mc_b1_wine',
  });
  b.addSolid('b1_div_s', 0.88, -3.20, -1.8, 1.12, -0.24, 0.0, cellarBrickMat);

  // B1 South Corridor Wall Z = 0.0 separating Garage/Wine from B1 Ski Hall
  b.addSolid('b1_cor_w', -12.0, -3.20, -0.12, -7.2, -0.24, 0.12, stoneMat);
  b.addSolid('b1_cor_w_top', -7.2, -0.95, -0.12, -5.2, -0.24, 0.12, stoneMat);
  b.addSolid('b1_cor_m', -5.2, -3.20, -0.12, 5.2, -0.24, 0.12, stoneMat);
  b.addSolid('b1_cor_e_top', 5.2, -0.95, -0.12, 7.2, -0.24, 0.12, stoneMat);
  b.addSolid('b1_cor_e', 7.2, -3.20, -0.12, 12.0, -0.24, 0.12, stoneMat);

  // Iconic Sculpted Parked Snowmobile + Garage Diagnostic Cart, Workbench, Overhead Beams & Thin-Instanced Sketchfab Props!
  b.addParkedSnowmobile('mc_snowmobile', -7.6, -3.20, -5.6, darkIronMat, snowmobileCowlMat, garageConcMat);
  b.addTacticalDeskOrTable('mc_garage_bench', -11.5, -3.20, -3.4, -9.2, -2.28, -2.2, logMat, darkIronMat, 'z');
  b.addTacticalDeskOrTable('mc_garage_cart', -6.8, -3.20, -2.1, -5.0, -2.30, -1.1, darkIronMat, logMat, 'z');
  b.addAreaRug('mc_garage_mat', -6.6, -3.20, -4.2, -1.6, -2.2, '#2d3238', '#8c3b2b');
  b.addDeco('mc_garage_beam_1', -11.8, -0.46, -8.2, 0.8, -0.24, -7.9, darkIronMat);
  b.addDeco('mc_garage_beam_2', -11.8, -0.46, -3.4, 0.8, -0.24, -3.1, darkIronMat);
  b.addStaticSketchfabProp('prop_monitor', new Vector3(-5.9, -2.30, -1.6), 0);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-2.4, -3.20, -2.5), 0.35);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-0.6, -3.20, -5.8), 0.22);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-4.2, -3.20, -1.8), -0.18);
  b.addStaticSketchfabProp('prop_extinguisher', new Vector3(-0.5, -3.20, -8.8), 0);
  b.addStaticSketchfabProp('prop_extinguisher', new Vector3(-6.2, -3.20, -8.8), 0);

  b.addSolid('mc_wine_rack_1', 4.6, -3.20, -8.8, 5.6, -1.1, -6.2, logMat, 'wood_stud');
  b.addSolid('mc_wine_rack_2', 8.4, -3.20, -8.8, 9.4, -1.1, -6.2, logMat, 'wood_stud');
  b.addDeco('mc_wine_rack_1_band', 4.56, -2.15, -8.82, 5.64, -2.05, -6.18, darkIronMat);
  b.addDeco('mc_wine_rack_2_band', 8.36, -2.15, -8.82, 9.44, -2.05, -6.18, darkIronMat);

  // Two B1 -> 1F Basement Staircases (West & East rising +Z)
  b.addStaircase({
    name: 'mc_b1_stairs_w',
    x0: -11.6,
    z0: 1.4,
    x1: -9.2,
    z1: 8.2,
    yLow: -3.20,
    yHigh: 0.0,
    riseAxis: '+z',
    treadMat: pineFloorMat,
    railMat: darkIronMat,
    surface: 'wood_stud',
  });
  b.addStaircase({
    name: 'mc_b1_stairs_e',
    x0: 9.2,
    z0: 1.4,
    x1: 11.6,
    z1: 8.2,
    yLow: -3.20,
    yHigh: 0.0,
    riseAxis: '+z',
    treadMat: pineFloorMat,
    railMat: darkIronMat,
    surface: 'wood_stud',
  });

  // =========================================================================
  // 3. 1F PINE FLOOR SLAB (Y = -0.24..0.00) WITH STAIRS, 2 HATCHES & 1 VERTICAL FLOOR OVER GARAGE!
  // =========================================================================
  b.addSolid('f1_slab_w_n', -12.0, -0.24, -10.0, -9.2, 0.0, 1.4, pineFloorMat, 'wood_stud');
  b.addSolid('f1_slab_w_s', -12.0, -0.24, 8.2, -9.2, 0.0, 10.0, pineFloorMat, 'wood_stud');
  b.addSolid('f1_slab_e_n', 9.2, -0.24, -10.0, 12.0, 0.0, 1.4, pineFloorMat, 'wood_stud');
  b.addSolid('f1_slab_e_s', 9.2, -0.24, 8.2, 12.0, 0.0, 10.0, pineFloorMat, 'wood_stud');

  // Cutouts in X[-9.2..9.2]:
  //  - Vertical Floor #1 (1F Great Room -> B1 Garage): X[-6.0..-2.8], Z[-7.5..-4.9]
  //  - Hatch #1 (1F Dining -> B1 Wine Cellar):         X[ 5.36.. 6.64], Z[-5.64..-4.36]
  b.addSolid('f1_slab_c_n', -9.2, -0.24, -10.0, 9.2, 0.0, -7.5, pineFloorMat, 'wood_stud');
  b.addSolid('f1_slab_c_s', -9.2, -0.24, -4.36, 9.2, 0.0, 10.0, pineFloorMat, 'wood_stud');
  b.addSolid('f1_slab_vf_l', -9.2, -0.24, -7.5, -6.0, 0.0, -4.36, pineFloorMat, 'wood_stud');
  b.addSolid('f1_slab_vf_s', -6.0, -0.24, -4.9, -2.8, 0.0, -4.36, pineFloorMat, 'wood_stud');
  b.addSolid('f1_slab_vf_m', -2.8, -0.24, -7.5, 5.36, 0.0, -4.36, pineFloorMat, 'wood_stud');
  b.addSolid('f1_slab_h1_n', 5.36, -0.24, -7.5, 6.64, 0.0, -5.64, pineFloorMat, 'wood_stud');
  b.addSolid('f1_slab_h1_r', 6.64, -0.24, -7.5, 9.2, 0.0, -4.36, pineFloorMat, 'wood_stud');

  b.addVerticalFloor({
    id: 'mc_vfloor_greatroom_garage',
    position: new Vector3(-4.4, 0.0, -6.2),
    width: 3.18,
    depth: 2.58,
    roomUpper: 'mc_1f_great_room',
    roomLower: 'mc_b1_garage',
  });
  b.addCeilingHatch({
    id: 'mc_hatch_kitchen_wine',
    position: new Vector3(6.0, 0.0, -5.0),
    roomUpper: 'mc_1f_kitchen',
    roomLower: 'mc_b1_wine',
  });

  // =========================================================================
  // 4. 1F ALPINE EXTERIOR, STONE FIREPLACE GREAT ROOM & KITCHEN (Y = 0.00..2.96)
  // =========================================================================
  // North 1F Wall (above B1 Garage) with Barricaded Trophy Window + Drone Vent
  b.addWallWithDroneVent({
    name: 'mc_north_1f_w',
    x0: -12.24,
    z0: -10.24,
    x1: 3.36,
    z1: -10.0,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 2.4,
    mat: logMat,
    trimMat: darkIronMat,
    roomExt: 'mc_ext_trench',
    roomInt: 'mc_1f_great_room',
    extNormal: new Vector3(0, 0, -1),
  });
  b.addSolid('f1_n_win_b', 3.36, 0.0, -10.24, 4.64, 0.90, -10.0, logMat);
  b.addSolid('f1_n_win_t', 3.36, 2.35, -10.24, 4.64, 2.96, -10.0, logMat);
  b.addBarricade({
    id: 'mc_bar_1f_north_win',
    position: new Vector3(4.0, 0.90, -10.12),
    yawRad: 0,
    width: 1.28,
    height: 1.45,
    roomA: 'mc_ext_trench',
    roomB: 'mc_1f_kitchen',
  });
  b.addSolid('f1_n_e', 4.64, 0.0, -10.24, 12.24, 2.96, -10.0, logMat);

  // South 1F Wall (Lakeside Main Lodge Entrance + Drone Vent)
  b.addWallWithDroneVent({
    name: 'mc_south_1f_w',
    x0: -12.24,
    z0: 10.0,
    x1: -0.64,
    z1: 10.24,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 5.5,
    mat: logMat,
    trimMat: darkIronMat,
    roomExt: 'mc_ext_south',
    roomInt: 'mc_1f_lobby',
    extNormal: new Vector3(0, 0, 1),
  });
  b.addSolid('f1_s_d_top', -0.64, 2.16, 10.0, 0.64, 2.96, 10.24, logMat);
  b.addBarricade({
    id: 'mc_bar_lakeside_door',
    position: new Vector3(0.0, 0.0, 10.12),
    yawRad: 0,
    width: 1.28,
    height: 2.16,
    roomA: 'mc_ext_south',
    roomB: 'mc_1f_lobby',
  });
  b.addSolid('f1_s_e', 0.64, 0.0, 10.0, 12.24, 2.96, 10.24, logMat);

  // West & East 1F Facades with Barricaded Lodge Doors & Drone Vents
  b.addWallWithDroneVent({
    name: 'mc_west_1f_n',
    x0: -12.24,
    z0: -10.0,
    x1: -12.0,
    z1: -3.64,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 3.0,
    mat: logMat,
    trimMat: darkIronMat,
    roomExt: 'mc_ext_west',
    roomInt: 'mc_1f_great_room',
    extNormal: new Vector3(-1, 0, 0),
  });
  b.addSolid('f1_w_d_top', -12.24, 2.16, -3.64, -12.0, 2.96, -2.36, logMat);
  b.addBarricade({
    id: 'mc_bar_west_patio',
    position: new Vector3(-12.12, 0.0, -3.0),
    yawRad: Math.PI * 0.5,
    width: 1.28,
    height: 2.16,
    roomA: 'mc_ext_west',
    roomB: 'mc_1f_great_room',
  });
  b.addSolid('f1_w_s', -12.24, 0.0, -2.36, -12.0, 2.96, 10.0, logMat);

  b.addWallWithDroneVent({
    name: 'mc_east_1f_n',
    x0: 12.0,
    z0: -10.0,
    x1: 12.24,
    z1: -3.64,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 3.0,
    mat: logMat,
    trimMat: darkIronMat,
    roomExt: 'mc_ext_east',
    roomInt: 'mc_1f_kitchen',
    extNormal: new Vector3(1, 0, 0),
  });
  b.addSolid('f1_e_d_top', 12.0, 2.16, -3.64, 12.24, 2.96, -2.36, logMat);
  b.addBarricade({
    id: 'mc_bar_east_kitchen',
    position: new Vector3(12.12, 0.0, -3.0),
    yawRad: Math.PI * 0.5,
    width: 1.28,
    height: 2.16,
    roomA: 'mc_ext_east',
    roomB: 'mc_1f_kitchen',
  });
  b.addSolid('f1_e_s', 12.0, 0.0, -2.36, 12.24, 2.96, 10.0, logMat);

  // Real Recessed Stone Fireplace Hearth in 1F Great Room (0.55m soot-brick firebox, iron grate, charred logs, 3D flames & warm firelight!)
  b.addRecessedStoneFireplace('mc_hearth_1f', 0.0, 0.0, -1.8, stoneMat, logMat, darkIronMat);
  // Warm Alpine Hearth Rug, Leather Lodge Sofa, Pine Coffee Table, Stacked Firewood Rack & Thin-Instanced Props!
  b.addAreaRug('mc_1f_hearth_rug', -5.4, 0.0, -4.2, -1.6, -0.4, '#6b2822', '#cfa963');
  b.addTacticalSofa('mc_1f_lodge_sofa', -4.80, 0.0, -1.00, 0.0, 0.94);
  b.addTacticalDeskOrTable('mc_1f_coffee_table', -5.3, 0.0, -3.1, -3.7, 0.54, -2.2, pineFloorMat, darkIronMat, 'z');
  b.addDeco('mc_1f_log_rack', -1.92, 0.0, -2.24, -1.44, 0.66, -1.36, logMat);
  b.addDeco('mc_1f_ottoman', -2.7, 0.0, -4.5, -1.9, 0.44, -3.7, logMat);
  b.addDeco('mc_1f_ottoman_pad', -2.66, 0.44, -4.46, -1.94, 0.56, -3.74, cellarBrickMat);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-2.0, 0.0, 0.5), 0.35);
  b.addStaticSketchfabProp('prop_extinguisher', new Vector3(1.6, 0.0, -1.4), 0);

  // Structurally anchored timber partition dividing 1F Great Room & 1F Kitchen (no floating soft wall!)
  b.addSolid('f1_gk_n', 2.30, 0.0, -10.0, 2.50, 2.96, -6.8, logMat, 'wood_stud');
  b.addSoftWall({
    id: 'mc_1f_great_kitchen',
    position: new Vector3(2.4, 0.0, -5.6),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 2.94,
    roomA: 'mc_1f_great_room',
    roomB: 'mc_1f_kitchen',
  });
  b.addSolid('f1_gk_door_top', 2.30, 2.25, -4.4, 2.50, 2.96, -2.4, logMat, 'wood_stud');
  b.addSolid('f1_gk_s', 2.30, 0.0, -2.4, 2.50, 2.96, -1.0, logMat, 'wood_stud');
  b.addDeco('f1_gk_hearth_beam', 1.20, 2.35, -2.0, 2.30, 2.96, -1.6, logMat);

  // Sculpted Alpine Bar Counter + Great Room Lodge Table
  b.addTacticalDeskOrTable('mc_1f_bar_counter', 5.2, 0.0, 1.2, 8.2, 1.0, 2.1, logMat, darkIronMat, 'z');
  b.addTacticalDeskOrTable('mc_1f_hearth_table', -8.6, 0.0, -1.6, -6.4, 0.78, -0.4, pineFloorMat, darkIronMat, 'z');

  // Main Timber Lodge Staircase rising 1F (0.00) -> 2F (3.20) along X[-3.2..-1.0], Z[1.4..8.2] (+Z rise!)
  b.addStaircase({
    name: 'mc_f1_lodge_stairs',
    x0: -3.2,
    z0: 1.4,
    x1: -1.0,
    z1: 8.2,
    yLow: 0.0,
    yHigh: 3.20,
    riseAxis: '+z',
    treadMat: pineFloorMat,
    railMat: darkIronMat,
    surface: 'wood_stud',
  });

  // =========================================================================
  // 5. 2F FLOOR SLAB (Y = 2.96..3.20) WITH STAIRWELL, 2F VERTICAL FLOOR & 2F HATCHES
  // =========================================================================
  // Cutouts:
  //  - Lodge Stairs: X[-3.2..-1.0], Z[1.4..8.2]
  //  - Vertical Floor #2 (2F Office -> 1F Kitchen): X[4.8..8.0], Z[-7.5..-4.9]
  //  - Hatch #2 (2F Master -> 1F Great Room):       X[-9.64..-8.36], Z[-7.64..-6.36]
  //  - Hatch #3 (2F Hall -> 1F Lobby):              X[ 3.36.. 4.64], Z[ 3.36.. 4.64]
  b.addSolid('f2_slab_n_strip', -12.0, 2.96, -10.0, 12.0, 3.20, -7.64, pineFloorMat, 'wood_stud');
  b.addSolid('f2_slab_n_w', -12.0, 2.96, -7.64, -9.64, 3.20, -4.9, pineFloorMat, 'wood_stud');
  b.addSolid('f2_slab_h2_s', -9.64, 2.96, -6.36, -8.36, 3.20, -4.9, pineFloorMat, 'wood_stud');
  b.addSolid('f2_slab_n_m', -8.36, 2.96, -7.64, 4.8, 3.20, -4.9, pineFloorMat, 'wood_stud');
  b.addSolid('f2_slab_vf2_n', 4.8, 2.96, -7.64, 8.0, 3.20, -7.5, pineFloorMat, 'wood_stud');
  b.addSolid('f2_slab_n_e', 8.0, 2.96, -7.64, 12.0, 3.20, -4.9, pineFloorMat, 'wood_stud');

  b.addSolid('f2_slab_mid', -12.0, 2.96, -4.9, 12.0, 3.20, 1.4, pineFloorMat, 'wood_stud');
  b.addSolid('f2_slab_s_w', -12.0, 2.96, 1.4, -3.2, 3.20, 8.2, pineFloorMat, 'wood_stud');
  // East of Lodge Stairs Z[1.4..8.2] split cleanly around Hatch #3 X[3.36..4.64], Z[3.36..4.64]
  b.addSolid('f2_slab_se_n', -1.0, 2.96, 1.4, 12.0, 3.20, 3.36, pineFloorMat, 'wood_stud');
  b.addSolid('f2_slab_se_s', -1.0, 2.96, 4.64, 12.0, 3.20, 8.2, pineFloorMat, 'wood_stud');
  b.addSolid('f2_slab_se_l', -1.0, 2.96, 3.36, 3.36, 3.20, 4.64, pineFloorMat, 'wood_stud');
  b.addSolid('f2_slab_se_r', 4.64, 2.96, 3.36, 12.0, 3.20, 4.64, pineFloorMat, 'wood_stud');
  b.addSolid('f2_slab_south_end', -12.0, 2.96, 8.2, 12.0, 3.20, 10.0, pineFloorMat, 'wood_stud');

  b.addVerticalFloor({
    id: 'mc_vfloor_office_kitchen',
    position: new Vector3(6.4, 3.20, -6.2),
    width: 3.18,
    depth: 2.58,
    roomUpper: 'mc_2f_office',
    roomLower: 'mc_1f_kitchen',
  });
  b.addCeilingHatch({
    id: 'mc_hatch_master_great',
    position: new Vector3(-9.0, 3.20, -7.0),
    roomUpper: 'mc_2f_master',
    roomLower: 'mc_1f_great_room',
  });
  b.addCeilingHatch({
    id: 'mc_hatch_hall_lobby',
    position: new Vector3(4.0, 3.20, 4.0),
    roomUpper: 'mc_2f_hall',
    roomLower: 'mc_1f_lobby',
  });

  // =========================================================================
  // 6. 2F MASTER SUITE (A) & OFFICE BALCONY (B), TIMBER BEAMS & ALPINE ROOF
  // =========================================================================
  // Stone chimney embedded flush into roof ceiling slab (Y=6.32) with heavy alpine timber ceiling crown collar & stone hearth plinth!
  b.addSolid('fireplace_chimney_2f', -1.2, 3.20, -2.6, 1.2, 6.32, -1.0, stoneMat);
  b.addDeco('chimney_2f_plinth', -1.34, 3.20, -2.74, 1.34, 3.40, -0.86, stoneMat);
  b.addDeco('chimney_2f_crown_collar', -1.38, 5.94, -2.78, 1.38, 6.22, -0.82, logMat);

  // Exterior B1/1F Stone Lintel above Snowmobile Garage Trench + 1F/2F Alpine Belt Course (vertically overlapped — zero crack!)
  b.addSolid('b1_trench_lintel_n', -12.26, -0.26, -10.26, 12.26, 0.02, -10.0, stoneMat);
  b.addSolid('f2_fascia_n', -12.25, 2.94, -10.25, 12.25, 3.22, -10.0, darkIronMat);
  b.addSolid('f2_fascia_s', -12.25, 2.94, 10.0, 12.25, 3.22, 10.25, darkIronMat);
  b.addSolid('f2_fascia_w', -12.25, 2.94, -10.0, -12.0, 3.22, 10.0, darkIronMat);
  b.addSolid('f2_fascia_e', 12.0, 2.94, -10.0, 12.25, 3.22, 10.0, darkIronMat);

  // North 2F Facade (Master Rappel Window X[-6.64..-5.36]) + Alpine Framed Non-Openable Facade Windows
  b.addSolid('f2_n_w', -12.24, 3.20, -10.24, -6.64, 6.20, -10.0, logMat);
  b.addSolid('f2_n_wb', -6.64, 3.20, -10.24, -5.36, 4.05, -10.0, logMat);
  b.addSolid('f2_n_wt', -6.64, 5.75, -10.24, -5.36, 6.20, -10.0, logMat);
  b.addBarricade({
    id: 'mc_bar_2f_master_win',
    position: new Vector3(-6.0, 4.05, -10.12),
    yawRad: 0,
    width: 1.28,
    height: 1.70,
    roomA: 'mc_ext_trench',
    roomB: 'mc_2f_master',
  });
  b.addSolid('f2_n_e', -5.36, 3.20, -10.24, 12.24, 6.20, -10.0, logMat);
  // Crisp alpine timber window frames & non-openable glazed windows breaking up the North exterior timber wall
  b.addFacadeWindow({
    name: 'mc_win_1f_n_great',
    cx: -5.4,
    cy: 1.62,
    cz: -10.26,
    width: 2.1,
    height: 1.38,
    facing: 'z',
    frameMat: darkIronMat,
    accentMat: logMat,
    glassMat: extGlassMat,
  });
  b.addFacadeWindow({
    name: 'mc_win_2f_n_center',
    cx: -1.4,
    cy: 4.80,
    cz: -10.26,
    width: 1.85,
    height: 1.42,
    facing: 'z',
    frameMat: darkIronMat,
    accentMat: logMat,
    glassMat: extGlassMat,
  });
  b.addFacadeWindow({
    name: 'mc_win_2f_n_office',
    cx: 4.6,
    cy: 4.80,
    cz: -10.26,
    width: 2.1,
    height: 1.42,
    facing: 'z',
    frameMat: darkIronMat,
    accentMat: logMat,
    glassMat: extGlassMat,
  });

  // South 2F Facade with Framed Shatterable Panoramic Lodge Window
  b.addSolid('f2_s_w', -12.24, 3.20, 10.0, 2.4, 6.20, 10.24, logMat);
  b.addSolid('f2_s_wb', 2.4, 3.20, 10.0, 5.6, 4.10, 10.24, logMat);
  b.addSolid('f2_s_wt', 2.4, 5.75, 10.0, 5.6, 6.20, 10.24, logMat);
  b.addGlassPartition({
    id: 'mc_glass_2f_south_panoramic',
    position: new Vector3(4.0, 4.92, 10.12),
    yawRad: 0,
    width: 3.16,
    height: 1.62,
    roomA: 'mc_ext_south',
    roomB: 'mc_2f_hall',
    frameMat: darkIronMat,
    floorY: 4.10,
    ceilingY: 5.75,
  });
  b.addSolid('f2_s_e', 5.6, 3.20, 10.0, 12.24, 6.20, 10.24, logMat);
  // Crisp alpine timber-framed South Lodge windows & stone foundation corner quoins framing the open Lakeside vista
  for (const [wn, wx, wy, ww, wh] of [
    ['mc_win_2f_s_w1', -8.6, 4.82, 2.15, 1.48],
    ['mc_win_2f_s_w2', -3.6, 4.82, 2.05, 1.48],
    ['mc_win_2f_s_e1', 8.8, 4.82, 2.05, 1.48],
    ['mc_win_1f_s_w1', -8.6, 1.62, 2.05, 1.38],
    ['mc_win_1f_s_e1', 6.4, 1.62, 2.10, 1.38],
  ] as const) {
    b.addFacadeWindow({
      name: wn,
      cx: wx,
      cy: wy,
      cz: 10.26,
      width: ww,
      height: wh,
      facing: 'z',
      frameMat: darkIronMat,
      accentMat: stoneMat,
      glassMat: extGlassMat,
    });
  }
  // River-stone corner quoins & alpine gable timber balcony posts along South facade
  for (const sx of [-12.12, -5.8, 12.12]) {
    b.addDeco(`mc_s_pil_${sx}`, sx - 0.28, 0.0, 10.16, sx + 0.28, 6.22, 10.42, stoneMat);
  }
  // Warm overhanging snowy alpine timber balcony ledge along 2F South facade
  b.addDeco('mc_s_balc_beam', -12.35, 3.00, 10.22, 12.35, 3.24, 10.75, logMat);
  b.addDeco('mc_s_balc_snow', -12.30, 3.24, 10.26, 12.30, 3.36, 10.72, snowMat);

  // West & East 2F Facades with East Office Balcony Rappel Door
  b.addSolid('f2_w_full', -12.24, 3.20, -10.0, -12.0, 6.20, 10.0, logMat);
  b.addSolid('f2_e_n', 12.0, 3.20, -10.0, 12.24, 6.20, -5.64, logMat);
  b.addSolid('f2_e_wb', 12.0, 3.20, -5.64, 12.24, 4.05, -4.36, logMat);
  b.addSolid('f2_e_wt', 12.0, 5.75, -5.64, 12.24, 6.20, -4.36, logMat);
  b.addBarricade({
    id: 'mc_bar_2f_office_balc',
    position: new Vector3(12.12, 4.05, -5.0),
    yawRad: Math.PI * 0.5,
    width: 1.28,
    height: 1.70,
    roomA: 'mc_ext_east',
    roomB: 'mc_2f_office',
  });
  b.addSolid('f2_e_s', 12.0, 3.20, -4.36, 12.24, 6.20, 10.0, logMat);

  // 2F Divider between Master Suite & Office Balcony — full 3.00m ceiling-flush soft walls anchored straight into stone chimney!
  b.addSolid('f2_div_n', -0.1, 3.20, -10.0, 0.1, 6.20, -7.8, logMat);
  b.addSoftWall({
    id: 'mc_2f_master_office_n',
    position: new Vector3(0.0, 3.20, -6.6),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 3.00,
    roomA: 'mc_2f_master',
    roomB: 'mc_2f_office',
  });
  b.addSolid('f2_div_m1', -0.1, 3.20, -5.4, 0.1, 6.20, -5.0, logMat);
  b.addSoftWall({
    id: 'mc_2f_master_office_m',
    position: new Vector3(0.0, 3.20, -3.8),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 3.00,
    roomA: 'mc_2f_master',
    roomB: 'mc_2f_office',
  });

  // Richly Dressed 2F Master Suite (King Bed against North Wall + Nightstands + Alpine Rug + Writing Desk + Thin-Instanced Props!)
  const duvetMat = b.makeMaterial('master_duvet', 'carpet', '#5e2220', '#3d1514', 0.94, 0.0, 3);
  b.addVaultCover('mc_2f_master_bed', -4.5, 3.20, -9.8, -2.1, 3.88, -7.5, logMat, 'z', 'furniture');
  b.addDeco('mc_2f_master_headboard', -4.58, 3.20, -9.88, -2.02, 4.52, -9.68, logMat);
  b.addDeco('mc_2f_master_duvet', -4.42, 3.86, -9.56, -2.18, 4.02, -7.58, duvetMat);
  b.addDeco('mc_2f_master_pil1', -4.28, 4.00, -9.56, -3.42, 4.18, -9.08, creamPillowMat);
  b.addDeco('mc_2f_master_pil2', -3.18, 4.00, -9.56, -2.32, 4.18, -9.08, creamPillowMat);
  b.addDeco('mc_2f_nightstand_l', -5.22, 3.20, -9.76, -4.64, 3.86, -9.16, pineFloorMat);
  b.addDeco('mc_2f_nightstand_r', -1.96, 3.20, -9.76, -1.38, 3.86, -9.16, pineFloorMat);
  b.addTacticalDeskOrTable('mc_2f_master_desk', -8.4, 3.20, -9.7, -6.2, 4.10, -8.8, pineFloorMat, darkIronMat, 'z');
  b.addAreaRug('mc_2f_master_rug', -6.8, 3.20, -8.2, -1.6, -3.4, '#6b2822', '#d2af68');
  b.addStaticSketchfabProp('prop_monitor', new Vector3(-7.3, 4.10, -9.25), 0.15);
  b.addStaticSketchfabProp('prop_office_chair', new Vector3(-7.3, 3.20, -8.1), 0.4);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-1.3, 3.20, -8.3), 0.25);
  b.addStaticSketchfabProp('prop_extinguisher', new Vector3(-1.55, 3.20, -2.2), 0);
  b.addTacticalDeskOrTable('mc_2f_office_desk', 8.4, 3.20, -9.0, 11.0, 4.10, -7.8, logMat, darkIronMat, 'z');

  // Exposed Alpine Timber Ceiling Beams on 2F (including structural collar beam locking straight into the stone chimney!)
  b.addDeco('timber_beam_1', -12.0, 5.95, -5.2, 12.0, 6.18, -4.9, logMat);
  b.addDeco('timber_beam_chimney', -12.0, 5.95, -2.0, 12.0, 6.18, -1.6, logMat);
  b.addDeco('timber_beam_2', -12.0, 5.95, 2.0, 12.0, 6.18, 2.3, logMat);

  // Warm Pine Interior Ceiling + Overhanging Snow-Capped Pitched Alpine Chalet Gable Roof!
  b.addSolid('roof_ceiling_timber', -12.24, 6.20, -10.24, 12.24, 6.40, 10.24, pineFloorMat, 'wood_stud', false);
  b.addPitchedRoof({
    name: 'mc_alpine_roof',
    x0: -12.24,
    z0: -10.24,
    x1: 12.24,
    z1: 10.24,
    baseY: 6.40,
    peakHeight: 2.95,
    overhang: 0.95,
    roofMat: snowMat,
    eaveMat: logMat,
    gableMat: logMat,
    chimneyMat: stoneMat,
  });

  // 4 Exterior Rappel Faces
  b.addRappelFacade({ id: 'rappel_n', wallCenterX: -6.0, wallCenterZ: -10.24, outwardNormal: new Vector3(0, 0, -1), minY: 0.4, maxY: 6.2, halfWidth: 4.5, trimMat: darkIronMat });
  b.addRappelFacade({ id: 'rappel_s', wallCenterX: 4.0, wallCenterZ: 10.24, outwardNormal: new Vector3(0, 0, 1), minY: 0.4, maxY: 6.2, halfWidth: 4.5, trimMat: darkIronMat });
  b.addRappelFacade({ id: 'rappel_e', wallCenterX: 12.24, wallCenterZ: -5.0, outwardNormal: new Vector3(1, 0, 0), minY: 0.4, maxY: 6.2, halfWidth: 3.8, trimMat: darkIronMat });
  b.addRappelFacade({ id: 'rappel_w', wallCenterX: -12.24, wallCenterZ: 3.0, outwardNormal: new Vector3(-1, 0, 0), minY: 0.4, maxY: 6.2, halfWidth: 3.8, trimMat: darkIronMat });

  // Edited Dynamic Havok Props + 6 CCTVs + 12 Warm Alpine Clustered Lights (clear of static prop placements!)
  b.addClutter('mc_crate_garage', 'crate', new Vector3(-9.8, -3.20, -8.4), 0.3);
  b.addClutter('mc_ext_garage', 'extinguisher', new Vector3(-10.8, -3.20, -4.8), 0);
  b.addClutter('mc_chair_office', 'office_chair', new Vector3(9.6, 3.20, -6.8), -0.3);
  b.addClutter('mc_mon_office', 'monitor', new Vector3(9.6, 4.10, -8.4), 0);
  b.addClutter('mc_ext_kitchen', 'extinguisher', new Vector3(11.0, 0.0, -8.6), 0);
  b.addClutter('mc_crate_helipad', 'crate', new Vector3(16.0, 0.0, 5.2), 0.1);

  b.addMapCctv({ id: 'mc_cam_trench', label: 'CAM 01 · SNOWMOBILE DRIVEWAY', position: new Vector3(0.4, 2.2, -10.45), lookTarget: new Vector3(-3.5, -2.2, -15.0) });
  b.addMapCctv({ id: 'mc_cam_lakeside', label: 'CAM 02 · LAKESIDE COURTYARD', position: new Vector3(-11.4, 5.4, 10.45), lookTarget: new Vector3(0.0, 1.2, 16.0) });
  b.addMapCctv({ id: 'mc_cam_1f_great', label: 'CAM 03 · 1F FIREPLACE GREAT ROOM', position: new Vector3(-11.2, 2.72, -9.2), lookTarget: new Vector3(-2.0, 1.1, -3.0) });
  b.addMapCctv({ id: 'mc_cam_2f_hall', label: 'CAM 04 · 2F TIMBER GALLERY', position: new Vector3(11.2, 5.92, 9.2), lookTarget: new Vector3(-1.0, 4.1, 3.0) });
  b.addMapCctv({ id: 'mc_cam_b1_garage', label: 'CAM 05 · B1 SNOWMOBILE GARAGE', position: new Vector3(-11.2, -0.52, -9.2), lookTarget: new Vector3(-3.5, -2.0, -5.0) });
  b.addMapCctv({ id: 'mc_cam_b1_wine', label: 'CAM 06 · B1 WINE CELLAR', position: new Vector3(11.2, -0.52, -9.2), lookTarget: new Vector3(5.0, -2.0, -4.5) });

  b.addRoomLight({ id: 'mc_l_b1_garage', position: new Vector3(-8.4, -0.72, -2.6), color: [0.90, 0.96, 1.0], intensity: 2.0, range: 14, shootableFixture: true, ceilingY: -0.24 });
  b.addRoomLight({ id: 'mc_l_b1_wine', position: new Vector3(3.4, -0.72, -2.6), color: [1.0, 0.84, 0.62], intensity: 2.0, range: 14, shootableFixture: true, ceilingY: -0.24 });
  b.addRoomLight({ id: 'mc_l_b1_ski_w', position: new Vector3(-6.0, -0.68, 5.0), color: [0.94, 0.96, 1.0], intensity: 1.85, range: 13 });
  b.addRoomLight({ id: 'mc_l_b1_ski_e', position: new Vector3(6.0, -0.68, 5.0), color: [1.0, 0.90, 0.74], intensity: 1.85, range: 13 });
  b.addRoomLight({ id: 'mc_l_1f_hearth', position: new Vector3(-3.8, 2.68, -4.2), color: [1.0, 0.86, 0.64], intensity: 2.0, range: 14, shootableFixture: true, ceilingY: 2.96 });
  b.addRoomLight({ id: 'mc_l_1f_kitchen', position: new Vector3(7.2, 2.68, -2.6), color: [0.96, 0.98, 1.0], intensity: 1.9, range: 13 });
  b.addRoomLight({ id: 'mc_l_1f_lobby', position: new Vector3(0.0, 2.68, 5.2), color: [1.0, 0.90, 0.72], intensity: 1.85, range: 14 });
  b.addRoomLight({ id: 'mc_l_1f_bar', position: new Vector3(7.0, 2.68, 5.0), color: [1.0, 0.86, 0.66], intensity: 1.75, range: 12 });
  b.addRoomLight({ id: 'mc_l_2f_master', position: new Vector3(-6.0, 5.72, -5.0), color: [1.0, 0.88, 0.70], intensity: 1.75, range: 13, shootableFixture: true, ceilingY: 6.20 });
  b.addRoomLight({ id: 'mc_l_2f_office', position: new Vector3(6.0, 5.72, -5.0), color: [0.94, 0.96, 1.0], intensity: 1.75, range: 13, shootableFixture: true, ceilingY: 6.20 });
  b.addRoomLight({ id: 'mc_l_2f_hall', position: new Vector3(0.0, 5.72, 5.2), color: [1.0, 0.90, 0.74], intensity: 1.8, range: 14 });
  b.addRoomLight({ id: 'mc_l_trench', position: new Vector3(-3.5, -0.8, -11.5), color: [0.94, 0.97, 1.0], intensity: 1.85, range: 12 });

  // Spawns, Bomb Site Pairs (Pair 1 = Iconic B1 Snowmobile Garage & Wine Cellar!), Dummies & 19 Callouts
  b.attackerSpawns.push(
    { id: 'mc_spawn_lakeside', label: 'LAKESIDE PIER', team: 'attacker', position: new Vector3(-7.2, 0.02, 22.0), yawRad: 0.08 },
    { id: 'mc_spawn_helipad', label: 'HELIPAD LANDING', team: 'attacker', position: new Vector3(22.2, 0.02, 0.0), yawRad: Math.PI * 0.5 + 0.48 },
    { id: 'mc_spawn_campfire', label: 'CAMPFIRE RIDGE', team: 'attacker', position: new Vector3(-22.2, 0.02, 0.0), yawRad: -Math.PI * 0.5 - 0.48 },
  );
  b.droneSpawns.push(
    { pos: new Vector3(-6.5, 0.14, 11.6), yawRad: 0 },
    { pos: new Vector3(13.6, 0.14, -7.0), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(-13.6, 0.14, 3.0), yawRad: -Math.PI * 0.5 },
  );

  b.addSitePair({
    id: 'b1_garage',
    label: 'B1 Snowmobile Garage & Wine Cellar',
    floorLabel: 'B1',
    siteA: { callout: 'B1 · SNOWMOBILE GARAGE', floor: 'B1', center: new Vector3(-3.8, -3.20, -5.2), radiusM: 4.2 },
    siteB: { callout: 'B1 · WINE CELLAR', floor: 'B1', center: new Vector3(6.2, -3.20, -4.5), radiusM: 4.0 },
    defenderSpawns: [
      { id: 'mc_def_b1_1', label: 'B1 GARAGE', team: 'defender', position: new Vector3(-4.2, -3.18, -7.5), yawRad: Math.PI },
      { id: 'mc_def_b1_2', label: 'B1 WINE', team: 'defender', position: new Vector3(6.2, -3.18, -2.5), yawRad: Math.PI },
      { id: 'mc_def_b1_3', label: 'B1 SKI HALL', team: 'defender', position: new Vector3(0.0, -3.18, 3.0), yawRad: 0 },
      { id: 'mc_def_b1_4', label: '1F GREAT ROOM', team: 'defender', position: new Vector3(-5.0, 0.02, -3.5), yawRad: 0 },
      { id: 'mc_def_b1_5', label: '1F KITCHEN', team: 'defender', position: new Vector3(7.0, 0.02, -3.5), yawRad: 0 },
    ],
  });
  b.addSitePair({
    id: '2f_master',
    label: '2F Master Suite & Office Balcony',
    floorLabel: '2F',
    siteA: { callout: '2F · MASTER SUITE', floor: '2F', center: new Vector3(-5.2, 3.20, -5.8), radiusM: 4.0 },
    siteB: { callout: '2F · OFFICE BALCONY', floor: '2F', center: new Vector3(5.2, 3.20, -5.8), radiusM: 4.0 },
    defenderSpawns: [
      { id: 'mc_def_2f_1', label: '2F MASTER', team: 'defender', position: new Vector3(-6.2, 3.22, -2.5), yawRad: Math.PI },
      { id: 'mc_def_2f_2', label: '2F OFFICE', team: 'defender', position: new Vector3(6.2, 3.22, -2.5), yawRad: Math.PI },
      { id: 'mc_def_2f_3', label: '2F HALL', team: 'defender', position: new Vector3(0.5, 3.22, 4.8), yawRad: 0 },
      { id: 'mc_def_2f_4', label: '1F GREAT ROOM', team: 'defender', position: new Vector3(-4.5, 0.02, -4.0), yawRad: 0 },
      { id: 'mc_def_2f_5', label: '1F LOBBY', team: 'defender', position: new Vector3(0.0, 0.02, 4.5), yawRad: Math.PI },
    ],
  });

  b.addTacticalDummy({ id: 'mc_def_garage', position: new Vector3(-5.6, -3.20, -7.2), yawRad: Math.PI, team: 'defender', anim: 'ads' });
  b.addTacticalDummy({ id: 'mc_def_wine', position: new Vector3(4.2, -3.20, -3.5), yawRad: -Math.PI * 0.5, team: 'defender', anim: 'crouch' });
  b.addTacticalDummy({ id: 'mc_def_hearth', position: new Vector3(-4.5, 0.0, -3.8), yawRad: 0, team: 'defender', anim: 'idle' });
  b.addTacticalDummy({ id: 'mc_def_master', position: new Vector3(-3.2, 3.20, -6.4), yawRad: Math.PI * 0.5, team: 'defender', anim: 'ads' });

  b.tacticalWaypoints.push(
    { id: 'mc_wp_b1_garage', floor: 'B1', role: 'anchor', position: new Vector3(-4.0, -3.2, -5.0) },
    { id: 'mc_wp_b1_wine', floor: 'B1', role: 'anchor', position: new Vector3(6.0, -3.2, -4.5) },
    { id: 'mc_wp_b1_trench', floor: 'EXT', role: 'breach', position: new Vector3(-3.5, -3.2, -11.8) },
    { id: 'mc_wp_1f_great', floor: '1F', role: 'roam', position: new Vector3(-4.5, 0.0, -4.8) },
    { id: 'mc_wp_1f_kitchen', floor: '1F', role: 'roam', position: new Vector3(7.0, 0.0, -4.8) },
    { id: 'mc_wp_2f_master', floor: '2F', role: 'anchor', position: new Vector3(-5.2, 3.2, -5.2) },
    { id: 'mc_wp_2f_office', floor: '2F', role: 'anchor', position: new Vector3(5.2, 3.2, -5.2) },
    { id: 'mc_wp_ext_south', floor: 'EXT', role: 'approach', position: new Vector3(0.0, 0.0, 13.0) },
  );

  // 19 Named Compass Callout Rooms
  const rooms: Array<Parameters<CqbMapBuilder['addRoom']>[0]> = [
    { id: 'mc_ext_trench', calloutName: 'GARAGE DRIVEWAY TRENCH', floor: 'EXT', min: [-12, -3.5, -24], max: [12, 10, -10], surface: 'concrete' },
    { id: 'mc_ext_north_w', calloutName: 'NORTH CLIFFSIDE', floor: 'EXT', min: [-26, -1, -24], max: [-12, 10, -10], surface: 'carpet' },
    { id: 'mc_ext_north_e', calloutName: 'NORTH TIMBER YARD', floor: 'EXT', min: [12, -1, -24], max: [26, 10, -10], surface: 'carpet' },
    { id: 'mc_ext_south', calloutName: 'LAKESIDE PIER', floor: 'EXT', min: [-26, -1, 10], max: [26, 10, 24], surface: 'wood' },
    { id: 'mc_ext_west', calloutName: 'CAMPFIRE RIDGE', floor: 'EXT', min: [-26, -1, -10], max: [-12, 10, 10], surface: 'carpet' },
    { id: 'mc_ext_east', calloutName: 'HELIPAD LANDING', floor: 'EXT', min: [12, -1, -10], max: [26, 10, 10], surface: 'concrete' },
    { id: 'mc_b1_garage', calloutName: 'SNOWMOBILE GARAGE', floor: 'B1', min: [-12, -3.5, -10], max: [1, -0.2, 0], surface: 'concrete' },
    { id: 'mc_b1_wine', calloutName: 'WINE CELLAR', floor: 'B1', min: [1, -3.5, -10], max: [12, -0.2, 0], surface: 'tile' },
    { id: 'mc_b1_ski', calloutName: 'SKI EQUIPMENT HALL', floor: 'B1', min: [-9, -3.5, 0], max: [9, -0.2, 10], surface: 'concrete' },
    { id: 'mc_b1_wstair', calloutName: 'WEST CELLAR STAIRS', floor: 'B1', min: [-12, -3.5, 0], max: [-9, 0.1, 10], surface: 'wood' },
    { id: 'mc_b1_estair', calloutName: 'EAST CELLAR STAIRS', floor: 'B1', min: [9, -3.5, 0], max: [12, 0.1, 10], surface: 'wood' },
    { id: 'mc_1f_great_room', calloutName: 'FIREPLACE GREAT ROOM', floor: '1F', min: [-12, -0.1, -10], max: [2.4, 3.0, 0], surface: 'wood' },
    { id: 'mc_1f_kitchen', calloutName: 'LODGE KITCHEN', floor: '1F', min: [2.4, -0.1, -10], max: [12, 3.0, 0], surface: 'tile' },
    { id: 'mc_1f_lobby', calloutName: 'MAIN LODGE LOBBY', floor: '1F', min: [-4, -0.1, 0], max: [4, 3.2, 10], surface: 'wood' },
    { id: 'mc_1f_dining', calloutName: 'WEST DINING HALL', floor: '1F', min: [-12, -0.1, 0], max: [-4, 3.0, 10], surface: 'wood' },
    { id: 'mc_1f_bar', calloutName: 'ALPINE BAR LOUNGE', floor: '1F', min: [4, -0.1, 0], max: [12, 3.0, 10], surface: 'wood' },
    { id: 'mc_2f_master', calloutName: 'MASTER SUITE', floor: '2F', min: [-12, 3.1, -10], max: [0, 6.4, 0], surface: 'carpet' },
    { id: 'mc_2f_office', calloutName: 'OFFICE BALCONY', floor: '2F', min: [0, 3.1, -10], max: [12, 6.4, 0], surface: 'wood' },
    { id: 'mc_2f_hall', calloutName: 'TIMBER MEZZANINE HALL', floor: '2F', min: [-12, 3.1, 0], max: [12, 6.4, 10], surface: 'wood' },
  ];
  for (const r of rooms) b.addRoom(r);

  const openPortals: Array<Parameters<CqbMapBuilder['addPortal']>[0]> = [
    { id: 'mc_p_great_lobby', roomA: 'mc_1f_great_room', roomB: 'mc_1f_lobby', position: [-2, 1.2, 0], kind: 'open', openness: 1 },
    { id: 'mc_p_great_dining', roomA: 'mc_1f_great_room', roomB: 'mc_1f_dining', position: [-7, 1.2, 0], kind: 'open', openness: 1 },
    { id: 'mc_p_kitchen_bar', roomA: 'mc_1f_kitchen', roomB: 'mc_1f_bar', position: [7, 1.2, 0], kind: 'open', openness: 1 },
    { id: 'mc_p_lobby_dining', roomA: 'mc_1f_lobby', roomB: 'mc_1f_dining', position: [-4, 1.2, 5], kind: 'open', openness: 1 },
    { id: 'mc_p_lobby_bar', roomA: 'mc_1f_lobby', roomB: 'mc_1f_bar', position: [4, 1.2, 5], kind: 'open', openness: 1 },
    { id: 'mc_p_stairs_2f', roomA: 'mc_1f_lobby', roomB: 'mc_2f_hall', position: [-2.1, 2.2, 5], kind: 'open', openness: 1 },
    { id: 'mc_p_2f_master_hall', roomA: 'mc_2f_master', roomB: 'mc_2f_hall', position: [-5, 4.4, 0], kind: 'open', openness: 1 },
    { id: 'mc_p_2f_office_hall', roomA: 'mc_2f_office', roomB: 'mc_2f_hall', position: [5, 4.4, 0], kind: 'open', openness: 1 },
    { id: 'mc_p_b1_w_top', roomA: 'mc_1f_dining', roomB: 'mc_b1_wstair', position: [-10.4, -0.5, 8.2], kind: 'open', openness: 1 },
    { id: 'mc_p_b1_w_bot', roomA: 'mc_b1_wstair', roomB: 'mc_b1_ski', position: [-9, -2.0, 2], kind: 'open', openness: 1 },
    { id: 'mc_p_b1_e_top', roomA: 'mc_1f_bar', roomB: 'mc_b1_estair', position: [10.4, -0.5, 8.2], kind: 'open', openness: 1 },
    { id: 'mc_p_b1_e_bot', roomA: 'mc_b1_estair', roomB: 'mc_b1_ski', position: [9, -2.0, 2], kind: 'open', openness: 1 },
    { id: 'mc_p_b1_garage_d', roomA: 'mc_b1_garage', roomB: 'mc_b1_ski', position: [-6.2, -2.0, 0], kind: 'door', openness: 1 },
    { id: 'mc_p_b1_wine_d', roomA: 'mc_b1_wine', roomB: 'mc_b1_ski', position: [6.2, -2.0, 0], kind: 'door', openness: 1 },
  ];
  for (const p of openPortals) b.addPortal(p);

  return b.finalize({
    defaultSpawn: b.attackerSpawns[0],
    calibFocalPoint: new Vector3(-3.5, -2.0, -10.1),
    initialSitePairIndex,
  });
}
