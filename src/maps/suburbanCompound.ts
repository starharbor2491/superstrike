import type { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { TacticalMapWorld } from './mapTypes';

/**
 * MAP 1: SUBURBAN COMPOUND (Oregon / House inspired)
 * 3 Complete Floors: B1 (Y = -3.2m), 1F (Y = 0.0m), 2F (Y = +3.2m), Roof (Y = +6.2m).
 * - 2 Selectable Bomb Site Pairs:
 *   1) 2F Master Bedroom (A) & 2F Kids Dorm (B)
 *   2) B1 Laundry Room (A) & B1 Armory (B)
 * - 3 Safe Exterior Spawns (North Street, South Yard, West Driveway) shielded against spawn-peeks
 * - 4 Exterior Rappel Facades, 4 Drone Vents, 3 Ceiling Hatches, 2 Vertical Floors, 6 CCTVs, 18 Callouts
 */
export function buildSuburbanCompoundMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'suburban_compound', assetRegistry);

  // Cohesive residential tactical PBR material palette (1 draw call per material across all 3 stories!)
  const grassMat = b.makeMaterial('grass', 'grass', '#4c5e42', '#3a4a32', 0.94, 0.0, 12);
  const asphaltMat = b.makeMaterial('asphalt', 'asphalt', '#3b4048', '#2a2e35', 0.88, 0.04, 6);
  const cedarMat = b.makeMaterial('cedar', 'cedar_siding', '#8d6c52', '#5b4331', 0.82, 0.04, 3, true);
  const plasterMat = b.makeMaterial('plaster', 'plaster', '#c8c2b4', '#9e9788', 0.86, 0.02, 2);
  const creamTrimMat = b.makeFlatMaterial('cream_trim', [0.85, 0.83, 0.78], 0.76, 0.04);
  const woodFloorMat = b.makeMaterial('wood_floor', 'wood_plank', '#7f5b3d', '#543a25', 0.72, 0.05, 4);
  const b1ConcreteMat = b.makeMaterial('b1_conc', 'cinderblock', '#6c727a', '#4a4f56', 0.88, 0.04, 3, true);
  const slabMat = b.makeMaterial('slab', 'concrete', '#555b63', '#3d424a', 0.84, 0.06, 4);
  const shingleMat = b.makeMaterial('shingle', 'shingle', '#2c3139', '#1a1e24', 0.88, 0.04, 4, true);
  const trimMat = b.makeMaterial('trim', 'metal_trim', '#252a32', '#171a20', 0.64, 0.38, 2, true);
  const hedgeMat = b.makeMaterial('hedge', 'grass', '#30492b', '#1e301b', 0.92, 0.0, 4, true);
  const extGlassMat = b.makeFlatMaterial('ext_win_glass', [0.14, 0.22, 0.30], 0.28, 0.34);
  const vanMat = b.makeMaterial('van', 'metal_trim', '#2f3845', '#1b212a', 0.50, 0.44, 3, true);
  const roadPaintMat = b.makeFlatMaterial('road_paint', [0.84, 0.72, 0.34], 0.76, 0.04);

  b.addSkyBackdrop('#2e4c78', '#8aa9cc', '#c2d0de');

  // =========================================================================
  // 1. EXTERIOR GROUNDS, PERIMETER & ANTI-SPAWN-PEEK COVER
  // =========================================================================
  // Yard ground around building (split cleanly around building footprint X[-12..12], Z[-10..10] so B1 never intersects ground!)
  b.addSolid('yard_north', -26, -0.30, -24, 26, 0.0, -10.0, asphaltMat, 'concrete');
  b.addSolid('yard_south', -26, -0.30, 10.0, 26, 0.0, 24, grassMat, 'concrete');
  b.addSolid('yard_west', -26, -0.30, -10.0, -12.0, 0.0, 10.0, asphaltMat, 'concrete');
  b.addSolid('yard_east', 12.0, -0.30, -10.0, 26, 0.0, 10.0, grassMat, 'concrete');

  // Concrete street sidewalk curb & painted dashed yellow street lane markings along North Street
  b.addDeco('curb_north_main', -25.8, 0.0, -15.9, 25.8, 0.14, -15.4, slabMat);
  for (let rx = -22; rx <= 22; rx += 5.5) {
    b.addDeco(`road_dash_${rx}`, rx, 0.001, -20.6, rx + 2.8, 0.005, -20.42, roadPaintMat);
  }
  b.addDeco('road_edge_n', -25.5, 0.001, -23.1, 25.5, 0.005, -22.96, creamTrimMat);

  // Perimeter security fence walls with stone coping cap
  b.addSolid('perim_n', -26, 0, -24.3, 26, 2.8, -24.0, b1ConcreteMat);
  b.addSolid('perim_s', -26, 0, 24.0, 26, 2.8, 24.3, b1ConcreteMat);
  b.addSolid('perim_w', -26.3, 0, -24.0, -26.0, 2.8, 24.0, b1ConcreteMat);
  b.addSolid('perim_e', 26.0, 0, -24.0, 26.3, 2.8, 24.0, b1ConcreteMat);
  b.addDeco('perim_cap_n', -26.2, 2.8, -24.42, 26.2, 2.94, -23.88, slabMat);
  b.addDeco('perim_cap_w', -26.42, 2.8, -24.0, -25.88, 2.94, 24.0, slabMat);

  // Anti-spawn-peek cover at North Street Spawn (+5.8, 0, -22.2):
  // Sculpted Blender PBR Lenco BearCat G3 Armored SWAT Truck parked diagonally at (+2.6, 0, -18.2),
  // blocking 100% of 1F Foyer door & 2F Master window spawn-peeks while leaving the ENTIRE West-Center
  // vista WIDE OPEN onto the 2-story Suburban Compound cedar residence, porch, pitched gable roof & pines!
  b.addSwatBearCat('swat_bearcat_north', 2.6, 0.0, -18.2, -Math.PI * 0.5 + 0.22, 1.04);

  // Low residential stone curb walls (0.88m tall) topped with sculpted organic boxwood hedges framing the front yard
  b.addVaultCover('yard_curb_n_w', -11.8, 0.0, -17.3, -3.4, 0.88, -16.6, b1ConcreteMat, 'z', 'concrete');
  b.addDeco('yard_curb_n_w_cap', -11.92, 0.88, -17.40, -3.28, 0.98, -16.50, slabMat);
  b.addOrganicHedgeRow('yard_hedge_n_w', -11.4, 0.96, -17.22, -3.8, 1.48, -16.68, hedgeMat, false);
  for (const px of [-11.8, -7.6, -3.4]) {
    b.addDeco(`yard_pier_n_w_${px}`, px - 0.28, 0.0, -17.45, px + 0.28, 1.18, -16.45, b1ConcreteMat);
    b.addDeco(`yard_pcap_n_w_${px}`, px - 0.34, 1.18, -17.50, px + 0.34, 1.28, -16.40, slabMat);
  }
  b.addVaultCover('yard_curb_n_e', 7.2, 0.0, -17.3, 12.2, 0.88, -16.6, b1ConcreteMat, 'z', 'concrete');
  b.addDeco('yard_curb_n_e_cap', 7.08, 0.88, -17.40, 12.32, 0.98, -16.50, slabMat);
  b.addOrganicHedgeRow('yard_hedge_n_e', 7.6, 0.96, -17.22, 11.8, 1.48, -16.68, hedgeMat, false);
  for (const px of [7.2, 12.2]) {
    b.addDeco(`yard_pier_n_e_${px}`, px - 0.28, 0.0, -17.45, px + 0.28, 1.18, -16.45, b1ConcreteMat);
    b.addDeco(`yard_pcap_n_e_${px}`, px - 0.34, 1.18, -17.50, px + 0.34, 1.28, -16.40, slabMat);
  }
  // Tactical evergreen pines seated cleanly in raised sidewalk tree planters (never bare asphalt!)
  b.addSolid('tree_bed_nw', -20.2, 0.0, -22.4, -17.0, 0.24, -19.2, b1ConcreteMat);
  b.addDeco('tree_bed_nw_soil', -19.95, 0.24, -22.15, -17.25, 0.28, -19.45, grassMat);
  b.addAlpinePineTree('sc_tree_street_nw', -18.6, 0.26, -20.8, 6.6, cedarMat, hedgeMat);
  b.addSolid('tree_bed_ne', 16.6, 0.0, -22.4, 19.8, 0.24, -19.2, b1ConcreteMat);
  b.addDeco('tree_bed_ne_soil', 16.85, 0.24, -22.15, 19.55, 0.28, -19.45, grassMat);
  b.addAlpinePineTree('sc_tree_street_ne', 18.2, 0.26, -20.8, 6.4, cedarMat, hedgeMat);

  // Anti-spawn-peek cover at South Yard Spawn (0, 0, +20.8): Tall Organic Garden Hedge Wall + Concrete Gazebo Screen
  b.addOrganicHedgeRow('hedge_s_center', -7.6, 0.0, 17.2, 7.6, 3.55, 18.4, hedgeMat, true);
  b.addSolid('gazebo_s_w', -12.5, 0.0, 16.0, -8.0, 3.15, 16.8, b1ConcreteMat);
  b.addSolid('gazebo_s_e', 8.0, 0.0, 16.0, 12.5, 3.15, 16.8, b1ConcreteMat);

  // Anti-spawn-peek cover at West Driveway Spawn (-21.5, 0, 0): Garage Screening Wall + Organic Tactical Hedge
  b.addSolid('screen_w_mid', -19.2, 0.0, -7.2, -18.0, 3.55, 7.2, b1ConcreteMat);
  b.addOrganicHedgeRow('hedge_w_n', -19.8, 0.0, -12.0, -18.6, 3.15, -7.6, hedgeMat, true);

  // Mid-yard tactical approach cover (Thin-Instanced edited Sketchfab Jersey Barriers with vault zones!)
  b.addEditedJerseyBarrier('jb_n1', new Vector3(-6.2, 0, -13.4), 0.12);
  b.addEditedJerseyBarrier('jb_n2', new Vector3(6.2, 0, -13.4), -0.12);
  b.addEditedJerseyBarrier('jb_s1', new Vector3(-5.0, 0, 13.4), 0);
  b.addEditedJerseyBarrier('jb_w1', new Vector3(-14.6, 0, -3.5), Math.PI * 0.5);
  b.addEditedJerseyBarrier('jb_e1', new Vector3(15.2, 0, -2.5), Math.PI * 0.5);

  // Concrete front walkway, residential yard lawn edging, organic foundation shrubbery & framing evergreen trees
  b.addDeco('walkway_n', -1.45, 0.0, -16.6, 1.45, 0.04, -10.24, slabMat);
  b.addDeco('lawn_strip_nw', -12.6, 0.0, -12.2, -2.2, 0.03, -10.24, grassMat);
  b.addDeco('lawn_strip_ne', 2.2, 0.0, -12.2, 12.6, 0.03, -10.24, grassMat);
  // Keep North Drone Vent at X = -8.04 completely unobstructed!
  b.addOrganicHedgeRow('shrub_n_1', -6.8, 0.0, -11.0, -3.2, 0.78, -10.28, hedgeMat, true);
  b.addOrganicHedgeRow('shrub_n_2', 3.2, 0.0, -11.0, 9.6, 0.78, -10.28, hedgeMat, true);
  b.addOrganicHedgeRow('shrub_n_3', -11.8, 0.0, -11.0, -9.2, 0.74, -10.28, hedgeMat, true);
  b.addAlpinePineTree('sc_tree_nw', -16.8, 0.0, -13.8, 6.2, cedarMat, hedgeMat);
  b.addAlpinePineTree('sc_tree_ne', 16.8, 0.0, -13.8, 6.8, cedarMat, hedgeMat);
  b.addAlpinePineTree('sc_tree_sw', -17.2, 0.0, 14.5, 6.0, cedarMat, hedgeMat);
  b.addAlpinePineTree('sc_tree_se', 17.2, 0.0, 14.5, 6.5, cedarMat, hedgeMat);

  // =========================================================================
  // 2. BASEMENT B1 (Y = -3.20..-0.24): LAUNDRY (A), ARMORY (B) & BOILER HALL
  // =========================================================================
  b.addSolid('b1_floor', -12.0, -3.50, -10.0, 12.0, -3.20, 10.0, b1ConcreteMat);

  // B1 Perimeter Concrete Foundation Walls
  b.addSolid('b1_wall_n', -12.24, -3.20, -10.24, 12.24, -0.24, -10.0, b1ConcreteMat);
  b.addSolid('b1_wall_s', -12.24, -3.20, 10.0, 12.24, -0.24, 10.24, b1ConcreteMat);
  b.addSolid('b1_wall_w', -12.24, -3.20, -10.0, -12.0, -0.24, 10.0, b1ConcreteMat);
  b.addSolid('b1_wall_e', 12.0, -3.20, -10.0, 12.24, -0.24, 10.0, b1ConcreteMat);

  // B1 Divider: Laundry (X[-12..0], Z[-10..0]) vs Armory (X[0..12], Z[-10..0])
  // Contains TWO full destructible soft walls + concrete pillar + South doorway into Boiler Hall
  b.addSolid('b1_div_n_pier', -0.12, -3.20, -10.0, 0.12, -0.24, -7.8, b1ConcreteMat);
  b.addSoftWall({
    id: 'sc_b1_laundry_armory_n',
    position: new Vector3(0.0, -3.20, -6.6),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 2.94,
    roomA: 'sc_b1_laundry',
    roomB: 'sc_b1_armory',
  });
  b.addSolid('b1_div_mid_pier', -0.12, -3.20, -5.4, 0.12, -0.24, -4.2, b1ConcreteMat);
  b.addSoftWall({
    id: 'sc_b1_laundry_armory_s',
    position: new Vector3(0.0, -3.20, -3.0),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 2.94,
    roomA: 'sc_b1_laundry',
    roomB: 'sc_b1_armory',
  });
  b.addSolid('b1_div_s_pier', -0.12, -3.20, -1.8, 0.12, -0.24, 0.0, b1ConcreteMat);

  // B1 South Corridor Wall separating Laundry/Armory from Boiler Hall (Z = 0.0) with 2 open doorways + soft wall
  b.addSolid('b1_hall_w', -12.0, -3.20, -0.12, -7.6, -0.24, 0.12, b1ConcreteMat);
  // Open doorway X[-7.6..-5.6] into Laundry
  b.addSolid('b1_hall_w_top', -7.6, -0.95, -0.12, -5.6, -0.24, 0.12, b1ConcreteMat);
  b.addSolid('b1_hall_mid1', -5.6, -3.20, -0.12, -1.2, -0.24, 0.12, b1ConcreteMat);
  b.addSoftWall({
    id: 'sc_b1_hall_breach',
    position: new Vector3(0.0, -3.20, 0.0),
    yawRad: 0,
    width: 2.4,
    height: 2.94,
    roomA: 'sc_b1_armory',
    roomB: 'sc_b1_boiler',
  });
  b.addSolid('b1_hall_mid2', 1.2, -3.20, -0.12, 5.6, -0.24, 0.12, b1ConcreteMat);
  // Open doorway X[5.6..7.6] into Armory
  b.addSolid('b1_hall_e_top', 5.6, -0.95, -0.12, 7.6, -0.24, 0.12, b1ConcreteMat);
  b.addSolid('b1_hall_e', 7.6, -3.20, -0.12, 12.0, -0.24, 0.12, b1ConcreteMat);

  // B1 Interior Tactical Cover (Textured industrial front-loading washers/dryers, utility counter, HVAC ducts, Armory workbench, Boiler machinery)
  b.addIndustrialWasherDryer('b1_laundry_washers', -7.8, -3.20, -5.4, plasterMat, trimMat, vanMat);
  b.addTacticalDeskOrTable('b1_laundry_counter', -7.2, -3.20, -9.7, -5.0, -2.30, -8.7, woodFloorMat, trimMat, 'z');
  b.addTacticalDeskOrTable('b1_armory_bench', 6.4, -3.20, -6.2, 8.8, -2.28, -5.0, woodFloorMat, trimMat, 'z');
  b.addAreaRug('sc_b1_laundry_mat', -7.0, -3.20, -4.4, -1.6, -2.0, '#2d333b', '#88723a');
  // Overhead galvanized industrial HVAC ceiling ductwork & steel support hangers across B1
  b.addDeco('b1_hvac_main', -11.8, -0.58, -9.6, 11.8, -0.26, -8.9, slabMat);
  b.addDeco('b1_hvac_branch', -8.2, -0.56, -8.9, -7.6, -0.26, -4.0, slabMat);
  b.addDeco('b1_hvac_band_1', -5.4, -0.60, -9.64, -5.2, -0.24, -8.86, trimMat);
  b.addDeco('b1_hvac_band_2', -1.8, -0.60, -9.64, -1.6, -0.24, -8.86, trimMat);
  b.addStaticSketchfabProp('prop_monitor', new Vector3(-6.1, -2.30, -9.2), 0);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-3.4, -3.20, -8.8), 0.16);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-1.5, -3.20, -8.6), -0.22);
  b.addStaticSketchfabProp('prop_office_chair', new Vector3(-2.4, -3.20, -3.0), 2.5);
  b.addStaticSketchfabProp('prop_extinguisher', new Vector3(-0.6, -3.20, -4.8), 0);
  b.addStaticSketchfabProp('prop_monitor', new Vector3(7.6, -2.28, -5.6), 0);

  b.addSolid('b1_boiler_unit', -2.2, -3.20, 4.8, 2.2, -1.4, 7.2, trimMat, 'thin_metal');
  b.addDeco('b1_boiler_pipe_1', -1.8, -1.4, 5.4, -1.5, -0.24, 5.7, slabMat);
  b.addDeco('b1_boiler_pipe_2', 1.5, -1.4, 5.4, 1.8, -0.24, 5.7, slabMat);

  // TWO Walkable Staircases rising cleanly from B1 (-3.20) -> 1F (0.00):
  // West Basement Stairs (X[-11.6..-9.2], Z[1.2..8.2], rising +Z so top lands at 1F Dining Z=8.2!)
  b.addStaircase({
    name: 'b1_stairs_west',
    x0: -11.6,
    z0: 1.4,
    x1: -9.2,
    z1: 8.2,
    yLow: -3.20,
    yHigh: 0.0,
    riseAxis: '+z',
    treadMat: slabMat,
    railMat: trimMat,
    surface: 'concrete',
  });
  // East Basement Stairs (X[9.2..11.6], Z[1.4..8.2], rising +Z up into 1F Study)
  b.addStaircase({
    name: 'b1_stairs_east',
    x0: 9.2,
    z0: 1.4,
    x1: 11.6,
    z1: 8.2,
    yLow: -3.20,
    yHigh: 0.0,
    riseAxis: '+z',
    treadMat: slabMat,
    railMat: trimMat,
    surface: 'concrete',
  });

  // =========================================================================
  // 3. 1F FLOOR SLAB (Y = -0.24..0.00) WITH CLEAN STAIRWELL & HATCH CUTOUTS
  // =========================================================================
  // West strip X[-12..-9.2]: solid Z[-10..1.2] and landing Z[8.2..10.0], open Z[1.2..8.2] for West B1 Stairs!
  b.addSolid('f1_slab_w_n', -12.0, -0.24, -10.0, -9.2, 0.0, 1.4, woodFloorMat, 'wood_stud');
  b.addSolid('f1_slab_w_s', -12.0, -0.24, 8.2, -9.2, 0.0, 10.0, woodFloorMat, 'wood_stud');
  // East strip X[9.2..12.0]: solid Z[-10..1.4] and landing Z[8.2..10.0], open Z[1.4..8.2] for East B1 Stairs!
  b.addSolid('f1_slab_e_n', 9.2, -0.24, -10.0, 12.0, 0.0, 1.4, woodFloorMat, 'wood_stud');
  b.addSolid('f1_slab_e_s', 9.2, -0.24, 8.2, 12.0, 0.0, 10.0, woodFloorMat, 'wood_stud');

  // Center X[-9.2..9.2], Z[-10..10] with TWO B1 Ceiling Hatch Cutouts:
  //  - Hatch #1 (Kitchen -> B1 Laundry): center (-6.0, -5.0), cutout X[-6.64..-5.36], Z[-5.64..-4.36]
  //  - Hatch #2 (Living -> B1 Armory):   center ( 6.0, -5.0), cutout X[ 5.36.. 6.64], Z[-5.64..-4.36]
  b.addSolid('f1_slab_c_north', -9.2, -0.24, -10.0, 9.2, 0.0, -5.64, woodFloorMat, 'wood_stud');
  b.addSolid('f1_slab_c_south', -9.2, -0.24, -4.36, 9.2, 0.0, 10.0, woodFloorMat, 'wood_stud');
  b.addSolid('f1_slab_c_hband_w', -9.2, -0.24, -5.64, -6.64, 0.0, -4.36, woodFloorMat, 'wood_stud');
  b.addSolid('f1_slab_c_hband_m', -5.36, -0.24, -5.64, 5.36, 0.0, -4.36, woodFloorMat, 'wood_stud');
  b.addSolid('f1_slab_c_hband_e', 6.64, -0.24, -5.64, 9.2, 0.0, -4.36, woodFloorMat, 'wood_stud');

  b.addCeilingHatch({
    id: 'sc_hatch_kitchen_laundry',
    position: new Vector3(-6.0, 0.0, -5.0),
    roomUpper: 'sc_1f_kitchen',
    roomLower: 'sc_b1_laundry',
  });
  b.addCeilingHatch({
    id: 'sc_hatch_living_armory',
    position: new Vector3(6.0, 0.0, -5.0),
    roomUpper: 'sc_1f_living',
    roomLower: 'sc_b1_armory',
  });

  // =========================================================================
  // 4. 1F EXTERIOR SHELL & INTERIOR ROOMS (Y = 0.00..2.96)
  // =========================================================================
  // North Exterior Wall (Z = -10.0..-10.24): Main Barricaded Entry Door at X[-0.64..0.64], Drone Vent at X=-8.0
  b.addWallWithDroneVent({
    name: 'sc_north_1f_w',
    x0: -12.24,
    z0: -10.24,
    x1: -0.64,
    z1: -10.0,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 4.2,
    mat: cedarMat,
    trimMat,
    roomExt: 'sc_ext_north',
    roomInt: 'sc_1f_kitchen',
    extNormal: new Vector3(0, 0, -1),
  });
  b.addSolid('f1_n_door_top', -0.64, 2.16, -10.24, 0.64, 2.96, -10.0, cedarMat);
  b.addBarricade({
    id: 'sc_bar_front_door',
    position: new Vector3(0.0, 0.0, -10.12),
    yawRad: 0,
    width: 1.28,
    height: 2.16,
    roomA: 'sc_ext_north',
    roomB: 'sc_1f_foyer',
  });
  b.addSolid('f1_n_e', 0.64, 0.0, -10.24, 12.24, 2.96, -10.0, cedarMat);

  // Residential Architectural Exterior Trim: Concrete Foundation Skirting, Cream Corner Boards,
  // Covered Front Porch Canopy + Columns + Door Casing, and Recessed Framed 1F North Facade Windows!
  b.addDeco('sc_found_nw', -12.28, 0.0, -10.30, -8.50, 0.44, -10.22, slabMat);
  b.addDeco('sc_found_nm', -7.58, 0.0, -10.30, -2.05, 0.44, -10.22, slabMat);
  b.addDeco('sc_found_ne', 2.05, 0.0, -10.30, 12.28, 0.44, -10.22, slabMat);
  for (const cx of [-12.24, 12.24]) {
    for (const cz of [-10.24, 10.24]) {
      b.addDeco(`sc_corner_${cx}_${cz}`, cx - 0.14, 0.42, cz - 0.14, cx + 0.14, 6.24, cz + 0.14, creamTrimMat);
    }
  }
  // Covered Front Porch Stoop (solid walkable step so players & AI bots stand cleanly on top with zero boot clipping!), Twin Columns & Shingled Porch Canopy
  b.addSolid('sc_porch_stoop', -2.05, 0.0, -12.10, 2.05, 0.16, -10.24, slabMat, 'concrete');
  b.addDeco('sc_porch_col_l', -1.88, 0.16, -11.96, -1.66, 2.66, -11.74, creamTrimMat);
  b.addDeco('sc_porch_col_r', 1.66, 0.16, -11.96, 1.88, 2.66, -11.74, creamTrimMat);
  b.addDeco('sc_porch_beam', -2.14, 2.62, -12.16, 2.14, 2.82, -10.24, creamTrimMat);
  b.addDeco('sc_porch_roof', -2.28, 2.80, -12.30, 2.28, 3.04, -10.24, shingleMat);
  b.addDeco('sc_door_trim_l', -0.80, 0.0, -10.30, -0.64, 2.28, -10.22, creamTrimMat);
  b.addDeco('sc_door_trim_r', 0.64, 0.0, -10.30, 0.80, 2.28, -10.22, creamTrimMat);
  b.addDeco('sc_door_trim_t', -0.84, 2.16, -10.32, 0.84, 2.34, -10.22, creamTrimMat);
  // Framed 1F architectural facade windows flanking the porch (non-openable, zero spawn-peeks!)
  b.addFacadeWindow({
    name: 'sc_win_1f_n_left',
    cx: -5.4,
    cy: 1.62,
    cz: -10.26,
    width: 1.85,
    height: 1.24,
    facing: 'z',
    frameMat: creamTrimMat,
    accentMat: trimMat,
    glassMat: extGlassMat,
  });
  b.addFacadeWindow({
    name: 'sc_win_1f_n_right',
    cx: 5.8,
    cy: 1.62,
    cz: -10.26,
    width: 1.85,
    height: 1.24,
    facing: 'z',
    frameMat: creamTrimMat,
    accentMat: trimMat,
    glassMat: extGlassMat,
  });

  // South Exterior Wall (Z = 10.0..10.24): Barricaded Rear Patio Door at X[-0.64..0.64], Drone Vent at X=+6.5
  b.addSolid('f1_s_w', -12.24, 0.0, 10.0, -0.64, 2.96, 10.24, cedarMat);
  b.addSolid('f1_s_door_top', -0.64, 2.16, 10.0, 0.64, 2.96, 10.24, cedarMat);
  b.addBarricade({
    id: 'sc_bar_south_patio',
    position: new Vector3(0.0, 0.0, 10.12),
    yawRad: 0,
    width: 1.28,
    height: 2.16,
    roomA: 'sc_ext_south',
    roomB: 'sc_1f_hall',
  });
  b.addWallWithDroneVent({
    name: 'sc_south_1f_e',
    x0: 0.64,
    z0: 10.0,
    x1: 12.24,
    z1: 10.24,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 5.8,
    mat: cedarMat,
    trimMat,
    roomExt: 'sc_ext_south',
    roomInt: 'sc_1f_study',
    extNormal: new Vector3(0, 0, 1),
  });

  // West Exterior Wall (X = -12.24..-12.0): Barricaded Side Door Z[-4.64..-3.36] + Drone Vent at Z=3.0
  b.addSolid('f1_w_n', -12.24, 0.0, -10.0, -12.0, 2.96, -4.64, cedarMat);
  b.addSolid('f1_w_door_top', -12.24, 2.16, -4.64, -12.0, 2.96, -3.36, cedarMat);
  b.addBarricade({
    id: 'sc_bar_west_kitchen',
    position: new Vector3(-12.12, 0.0, -4.0),
    yawRad: Math.PI * 0.5,
    width: 1.28,
    height: 2.16,
    roomA: 'sc_ext_west',
    roomB: 'sc_1f_kitchen',
  });
  b.addWallWithDroneVent({
    name: 'sc_west_1f_s',
    x0: -12.24,
    z0: -3.36,
    x1: -12.0,
    z1: 10.0,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 6.2,
    mat: cedarMat,
    trimMat,
    roomExt: 'sc_ext_west',
    roomInt: 'sc_1f_dining',
    extNormal: new Vector3(-1, 0, 0),
  });

  // East Exterior Wall (X = 12.0..12.24): Shatterable Living Room Window Z[-6.0..-3.6] + Drone Vent at Z=2.5
  b.addSolid('f1_e_n', 12.0, 0.0, -10.0, 12.24, 2.96, -6.0, cedarMat);
  b.addSolid('f1_e_win_bot', 12.0, 0.0, -6.0, 12.24, 0.95, -3.6, cedarMat);
  b.addSolid('f1_e_win_top', 12.0, 2.35, -6.0, 12.24, 2.96, -3.6, cedarMat);
  b.addGlassPartition({
    id: 'sc_glass_1f_living',
    position: new Vector3(12.12, 1.65, -4.8),
    yawRad: Math.PI * 0.5,
    width: 2.36,
    height: 1.38,
    roomA: 'sc_ext_east',
    roomB: 'sc_1f_living',
  });
  b.addWallWithDroneVent({
    name: 'sc_east_1f_s',
    x0: 12.0,
    z0: -3.6,
    x1: 12.24,
    z1: 10.0,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 6.1,
    mat: cedarMat,
    trimMat,
    roomExt: 'sc_ext_east',
    roomInt: 'sc_1f_study',
    extNormal: new Vector3(1, 0, 0),
  });

  // 1F Interior Partitions: Kitchen (-12..-4, -10..0) | Foyer (-4..4, -10..-1) | Living (4..12, -10..0)
  // West Foyer Wall X = -4.0 (soft wall + doorway into Kitchen)
  b.addSolid('f1_int_w_n', -4.1, 0, -10.0, -3.9, 2.96, -6.8, plasterMat);
  b.addSoftWall({
    id: 'sc_1f_kitchen_foyer',
    position: new Vector3(-4.0, 0.0, -5.6),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 2.94,
    roomA: 'sc_1f_kitchen',
    roomB: 'sc_1f_foyer',
  });
  b.addSolid('f1_int_w_top', -4.1, 2.25, -4.4, -3.9, 2.96, -2.4, plasterMat);
  b.addSolid('f1_int_w_s', -4.1, 0, -2.4, -3.9, 2.96, 1.2, plasterMat);

  // East Foyer Wall X = +4.0 (soft wall + doorway into Living)
  b.addSolid('f1_int_e_n', 3.9, 0, -10.0, 4.1, 2.96, -6.8, plasterMat);
  b.addSoftWall({
    id: 'sc_1f_living_foyer',
    position: new Vector3(4.0, 0.0, -5.6),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 2.94,
    roomA: 'sc_1f_living',
    roomB: 'sc_1f_foyer',
  });
  b.addSolid('f1_int_e_top', 3.9, 2.25, -4.4, 4.1, 2.96, -2.4, plasterMat);
  b.addSolid('f1_int_e_s', 3.9, 0, -2.4, 4.1, 2.96, 1.2, plasterMat);

  // Kitchen Island, Dining Table & Living Room Sofa (sculpted furniture — 0 extra draw calls!)
  b.addTacticalDeskOrTable('f1_kitchen_island', -9.4, 0, -3.0, -6.6, 0.96, -1.8, slabMat, woodFloorMat, 'z');
  b.addTacticalDeskOrTable('f1_dining_table', -8.2, 0, 4.4, -5.6, 0.82, 5.8, woodFloorMat, trimMat, 'z');
  // Sculpted Blender PBR 3-seater woven-fabric & walnut sofa (0 primitive greybox blocks, 1 draw call!)
  b.addTacticalSofa('f1_living_sofa', 8.20, 0.0, -2.62, 0.0, 1.0);

  // Grand Central Staircase rising cleanly 1F (0.00) -> 2F (3.20) along X[-3.2..-1.0], Z[1.2..8.2] (+Z rise!)
  b.addStaircase({
    name: 'f1_grand_stairs',
    x0: -3.2,
    z0: 1.4,
    x1: -1.0,
    z1: 8.2,
    yLow: 0.0,
    yHigh: 3.20,
    riseAxis: '+z',
    treadMat: woodFloorMat,
    railMat: trimMat,
    surface: 'wood_stud',
  });

  // =========================================================================
  // 5. 2F FLOOR SLAB (Y = 2.96..3.20) WITH GRAND STAIRWELL, 2 VERTICAL FLOORS & HATCH #3
  // =========================================================================
  // Cutouts:
  //  - Grand Stairs: X[-3.2..-1.0], Z[1.4..8.2]
  //  - Vertical Floor #1 (2F Master -> 1F Kitchen): center (-6.4, -6.2), width 3.2, depth 2.6 -> X[-8.0..-4.8], Z[-7.5..-4.9]
  //  - Vertical Floor #2 (2F Kids -> 1F Living):    center ( 6.4, -6.2), width 3.2, depth 2.6 -> X[ 4.8.. 8.0], Z[-7.5..-4.9]
  //  - Hatch #3 (2F Master -> 1F Kitchen NW):       center (-9.8, -7.8), X[-10.44..-9.16], Z[-8.44..-7.16]
  b.addSolid('f2_slab_north_strip', -12.0, 2.96, -10.0, 12.0, 3.20, -8.44, woodFloorMat, 'wood_stud');
  b.addSolid('f2_slab_n_left', -12.0, 2.96, -8.44, -10.44, 3.20, -4.9, woodFloorMat, 'wood_stud');
  b.addSolid('f2_slab_n_h1_s', -10.44, 2.96, -7.16, -9.16, 3.20, -4.9, woodFloorMat, 'wood_stud');
  b.addSolid('f2_slab_n_b1', -9.16, 2.96, -8.44, -8.0, 3.20, -4.9, woodFloorMat, 'wood_stud');
  b.addSolid('f2_slab_n_vf1_n', -8.0, 2.96, -8.44, -4.8, 3.20, -7.5, woodFloorMat, 'wood_stud');
  b.addSolid('f2_slab_n_center', -4.8, 2.96, -8.44, 4.8, 3.20, -4.9, woodFloorMat, 'wood_stud');
  b.addSolid('f2_slab_n_vf2_n', 4.8, 2.96, -8.44, 8.0, 3.20, -7.5, woodFloorMat, 'wood_stud');
  b.addSolid('f2_slab_n_right', 8.0, 2.96, -8.44, 12.0, 3.20, -4.9, woodFloorMat, 'wood_stud');

  // Mid band Z[-4.9..1.4] solid across full width
  b.addSolid('f2_slab_mid', -12.0, 2.96, -4.9, 12.0, 3.20, 1.4, woodFloorMat, 'wood_stud');
  // South band Z[1.4..8.2] split around Grand Stairs X[-3.2..-1.0]
  b.addSolid('f2_slab_s_w', -12.0, 2.96, 1.4, -3.2, 3.20, 8.2, woodFloorMat, 'wood_stud');
  b.addSolid('f2_slab_s_e', -1.0, 2.96, 1.4, 12.0, 3.20, 8.2, woodFloorMat, 'wood_stud');
  // South landing strip Z[8.2..10.0]
  b.addSolid('f2_slab_south_end', -12.0, 2.96, 8.2, 12.0, 3.20, 10.0, woodFloorMat, 'wood_stud');

  b.addVerticalFloor({
    id: 'sc_vfloor_master_kitchen',
    position: new Vector3(-6.4, 3.20, -6.2),
    width: 3.18,
    depth: 2.58,
    roomUpper: 'sc_2f_master',
    roomLower: 'sc_1f_kitchen',
  });
  b.addVerticalFloor({
    id: 'sc_vfloor_kids_living',
    position: new Vector3(6.4, 3.20, -6.2),
    width: 3.18,
    depth: 2.58,
    roomUpper: 'sc_2f_kids',
    roomLower: 'sc_1f_living',
  });
  b.addCeilingHatch({
    id: 'sc_hatch_master_kitchen',
    position: new Vector3(-9.8, 3.20, -7.8),
    roomUpper: 'sc_2f_master',
    roomLower: 'sc_1f_kitchen',
  });

  // =========================================================================
  // 6. 2F EXTERIOR WALLS, RAPPEL WINDOWS, BOMB SITE PAIR 1 (MASTER A / KIDS B) & ROOF
  // =========================================================================
  // Exterior 1F/2F Structural Fascia Belt Course (vertically overlapped Y = 2.94..3.22 — eliminates T-junction seam!)
  b.addSolid('f2_fascia_n', -12.25, 2.94, -10.25, 12.25, 3.22, -10.0, trimMat);
  b.addSolid('f2_fascia_s', -12.25, 2.94, 10.0, 12.25, 3.22, 10.25, trimMat);
  b.addSolid('f2_fascia_w', -12.25, 2.94, -10.0, -12.0, 3.22, 10.0, trimMat);
  b.addSolid('f2_fascia_e', 12.0, 2.94, -10.0, 12.25, 3.22, 10.0, trimMat);

  // North 2F Facade (Z = -10.24..-10.0, Y = 3.20..6.20): Barricaded Rappel Window into Master at X[-6.64..-5.36]
  b.addSolid('f2_n_w', -12.24, 3.20, -10.24, -6.64, 6.20, -10.0, cedarMat);
  b.addSolid('f2_n_win_bot', -6.64, 3.20, -10.24, -5.36, 4.05, -10.0, cedarMat);
  b.addSolid('f2_n_win_top', -6.64, 5.75, -10.24, -5.36, 6.20, -10.0, cedarMat);
  b.addBarricade({
    id: 'sc_bar_2f_master_win',
    position: new Vector3(-6.0, 4.05, -10.12),
    yawRad: 0,
    width: 1.28,
    height: 1.70,
    roomA: 'sc_ext_north',
    roomB: 'sc_2f_master',
  });
  b.addSolid('f2_n_e', -5.36, 3.20, -10.24, 12.24, 6.20, -10.0, cedarMat);
  // Crisp residential window casing, projecting sill & decorative charcoal shutters around 2F Master Rappel Window
  b.addDeco('sc_2f_mwin_sill', -6.82, 3.94, -10.34, -5.18, 4.06, -10.22, creamTrimMat);
  b.addDeco('sc_2f_mwin_head', -6.82, 5.74, -10.34, -5.18, 5.88, -10.22, creamTrimMat);
  b.addDeco('sc_2f_mwin_shut_l', -7.24, 4.05, -10.31, -6.70, 5.75, -10.23, trimMat);
  b.addDeco('sc_2f_mwin_shut_r', -5.30, 4.05, -10.31, -4.76, 5.75, -10.23, trimMat);
  // Recessed non-openable 2F North facade windows balancing the suburban elevation (0 spawn-peeks!)
  b.addFacadeWindow({
    name: 'sc_win_2f_n_center',
    cx: 0.0,
    cy: 4.86,
    cz: -10.26,
    width: 1.55,
    height: 1.38,
    facing: 'z',
    frameMat: creamTrimMat,
    accentMat: trimMat,
    glassMat: extGlassMat,
  });
  b.addFacadeWindow({
    name: 'sc_win_2f_n_kids',
    cx: 5.8,
    cy: 4.86,
    cz: -10.26,
    width: 1.90,
    height: 1.44,
    facing: 'z',
    frameMat: creamTrimMat,
    accentMat: trimMat,
    glassMat: extGlassMat,
  });

  // South 2F Facade (Z = 10.0..10.24): Barricaded Rappel Window onto 2F Landing X[3.36..4.64]
  b.addSolid('f2_s_w', -12.24, 3.20, 10.0, 3.36, 6.20, 10.24, cedarMat);
  b.addSolid('f2_s_win_bot', 3.36, 3.20, 10.0, 4.64, 4.05, 10.24, cedarMat);
  b.addSolid('f2_s_win_top', 3.36, 5.75, 10.0, 4.64, 6.20, 10.24, cedarMat);
  b.addBarricade({
    id: 'sc_bar_2f_landing_win',
    position: new Vector3(4.0, 4.05, 10.12),
    yawRad: 0,
    width: 1.28,
    height: 1.70,
    roomA: 'sc_ext_south',
    roomB: 'sc_2f_landing',
  });
  b.addSolid('f2_s_e', 4.64, 3.20, 10.0, 12.24, 6.20, 10.24, cedarMat);

  // West 2F Facade (X = -12.24..-12.0) & East 2F Facade (X = 12.0..12.24) with Kids Rappel Window
  b.addSolid('f2_w_full', -12.24, 3.20, -10.0, -12.0, 6.20, 10.0, cedarMat);
  b.addSolid('f2_e_n', 12.0, 3.20, -10.0, 12.24, 6.20, -5.64, cedarMat);
  b.addSolid('f2_e_win_bot', 12.0, 3.20, -5.64, 12.24, 4.05, -4.36, cedarMat);
  b.addSolid('f2_e_win_top', 12.0, 5.75, -5.64, 12.24, 6.20, -4.36, cedarMat);
  b.addBarricade({
    id: 'sc_bar_2f_kids_win',
    position: new Vector3(12.12, 4.05, -5.0),
    yawRad: Math.PI * 0.5,
    width: 1.28,
    height: 1.70,
    roomA: 'sc_ext_east',
    roomB: 'sc_2f_kids',
  });
  b.addSolid('f2_e_s', 12.0, 3.20, -4.36, 12.24, 6.20, 10.0, cedarMat);

  // 2F Interior Walls: Master (X[-12..0], Z[-10..0]) vs Kids Dorm (X[0..12], Z[-10..0])
  // Separated by TWO destructible soft walls for Siege site rotation / breach play!
  b.addSolid('f2_div_n', -0.1, 3.20, -10.0, 0.1, 6.20, -7.8, plasterMat);
  b.addSoftWall({
    id: 'sc_2f_master_kids_n',
    position: new Vector3(0.0, 3.20, -6.6),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 3.00,
    roomA: 'sc_2f_master',
    roomB: 'sc_2f_kids',
  });
  b.addSolid('f2_div_m', -0.1, 3.20, -5.4, 0.1, 6.20, -4.2, plasterMat);
  b.addSoftWall({
    id: 'sc_2f_master_kids_s',
    position: new Vector3(0.0, 3.20, -3.0),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 3.00,
    roomA: 'sc_2f_master',
    roomB: 'sc_2f_kids',
  });
  b.addSolid('f2_div_s', -0.1, 3.20, -1.8, 0.1, 6.20, 0.0, plasterMat);

  // 2F Hallway Wall Z = 0.0 separating Master/Kids from 2F Landing (with doorways + soft breach wall!)
  b.addSolid('f2_hall_w', -12.0, 3.20, -0.1, -6.6, 6.20, 0.1, plasterMat);
  b.addSolid('f2_hall_w_top', -6.6, 5.45, -0.1, -4.6, 6.20, 0.1, plasterMat);
  b.addSolid('f2_hall_mid', -4.6, 3.20, -0.1, 1.6, 6.20, 0.1, plasterMat);
  b.addSoftWall({
    id: 'sc_2f_landing_kids',
    position: new Vector3(2.8, 3.20, 0.0),
    yawRad: 0,
    width: 2.4,
    height: 3.00,
    roomA: 'sc_2f_kids',
    roomB: 'sc_2f_landing',
  });
  b.addSolid('f2_hall_e_top', 4.006, 5.45, -0.1, 6.0, 6.20, 0.1, plasterMat);
  b.addSolid('f2_hall_e', 6.0, 3.20, -0.1, 12.0, 6.20, 0.1, plasterMat);

  // 2F Sculpted Residential Furniture, Woven Bedroom Rugs, Wall Artwork & Thin-Instanced Sketchfab Props!
  b.addVaultCover('f2_master_bed', -10.8, 3.20, -4.2, -8.4, 3.88, -2.2, woodFloorMat, 'x', 'furniture');
  b.addDeco('f2_master_headboard', -10.84, 3.20, -4.24, -10.64, 4.44, -2.16, cedarMat);
  b.addDeco('f2_master_mattress', -10.60, 3.84, -4.12, -8.48, 3.98, -2.28, plasterMat);
  b.addDeco('f2_master_pillow_1', -10.52, 3.98, -3.96, -10.02, 4.12, -3.30, vanMat);
  b.addDeco('f2_master_pillow_2', -10.52, 3.98, -3.10, -10.02, 4.12, -2.44, vanMat);
  b.addTacticalDeskOrTable('f2_master_dresser', -3.6, 3.20, -9.7, -1.6, 4.14, -9.0, cedarMat, trimMat, 'z');
  // Framed bedroom mirror/artwork above Master dresser + baseboards along North wall
  b.addDeco('f2_master_art_frame', -3.4, 4.58, -9.98, -1.8, 5.48, -9.90, cedarMat);
  b.addDeco('f2_master_art_canvas', -3.28, 4.68, -9.93, -1.92, 5.38, -9.88, vanMat);
  b.addDeco('f2_master_baseboard_n', -11.9, 3.20, -9.98, 11.9, 3.36, -9.92, creamTrimMat);
  // Woven Master & Kids rugs (positioned cleanly off the 2F Vertical Floor panels at X[-8..-4.8] and X[4.8..8]!)
  b.addAreaRug('sc_2f_master_rug', -4.5, 3.20, -8.6, -1.2, -4.4, '#3d4f63', '#c8aa6c');
  b.addAreaRug('sc_2f_kids_rug', 1.2, 3.20, -8.6, 4.5, -4.4, '#3d4f63', '#c8aa6c');
  b.addStaticSketchfabProp('prop_monitor', new Vector3(-2.6, 4.14, -9.35), 0);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-1.3, 3.20, -8.8), 0.22);
  b.addStaticSketchfabProp('prop_extinguisher', new Vector3(-0.55, 3.20, -4.8), 0);
  b.addStaticSketchfabProp('prop_crate', new Vector3(2.6, 3.20, -8.4), -0.25);
  b.addStaticSketchfabProp('prop_office_chair', new Vector3(9.6, 3.20, -3.95), 0.25);

  b.addTacticalDeskOrTable('f2_kids_desk', 8.4, 3.20, -3.4, 10.8, 4.12, -2.2, woodFloorMat, trimMat, 'z');
  b.addDeco('b1_laundry_shelf_1', -11.9, -1.95, -8.2, -11.4, -1.88, -5.8, trimMat);
  b.addDeco('b1_laundry_shelf_2', -11.9, -1.35, -8.2, -11.4, -1.28, -5.8, trimMat);

  // Structural 2F Ceiling Slab + Pitched Overhanging Dark-Shingle Residential Gable Roof & Masonry Chimney!
  b.addSolid('roof_slab', -12.24, 6.20, -10.24, 12.24, 6.42, 10.24, slabMat, 'concrete', false);
  b.addPitchedRoof({
    name: 'sc_residential_roof',
    x0: -12.24,
    z0: -10.24,
    x1: 12.24,
    z1: 10.24,
    baseY: 6.42,
    peakHeight: 2.55,
    overhang: 0.72,
    roofMat: shingleMat,
    eaveMat: creamTrimMat,
    gableMat: cedarMat,
    chimneyMat: b1ConcreteMat,
  });

  // =========================================================================
  // 7. 4 EXTERIOR RAPPEL FACADES
  // =========================================================================
  b.addRappelFacade({
    id: 'rappel_north',
    wallCenterX: -6.0,
    wallCenterZ: -10.24,
    outwardNormal: new Vector3(0, 0, -1),
    minY: 0.4,
    maxY: 6.2,
    halfWidth: 4.5,
    trimMat,
  });
  b.addRappelFacade({
    id: 'rappel_south',
    wallCenterX: 4.0,
    wallCenterZ: 10.24,
    outwardNormal: new Vector3(0, 0, 1),
    minY: 0.4,
    maxY: 6.2,
    halfWidth: 4.5,
    trimMat,
  });
  b.addRappelFacade({
    id: 'rappel_east',
    wallCenterX: 12.24,
    wallCenterZ: -5.0,
    outwardNormal: new Vector3(1, 0, 0),
    minY: 0.4,
    maxY: 6.2,
    halfWidth: 3.8,
    trimMat,
  });
  b.addRappelFacade({
    id: 'rappel_west',
    wallCenterX: -12.24,
    wallCenterZ: 4.0,
    outwardNormal: new Vector3(-1, 0, 0),
    minY: 0.4,
    maxY: 6.2,
    halfWidth: 3.8,
    trimMat,
  });

  // =========================================================================
  // 8. EDITED SKETCHFAB PROPS, 6 CCTVS, CLUSTERED LIGHTING & TARGET DUMMIES
  // =========================================================================
  b.addClutter('chair_2f_master', 'office_chair', new Vector3(-3.2, 3.20, -8.2), 0.4);
  b.addClutter('mon_2f_kids', 'monitor', new Vector3(9.6, 4.12, -2.8), Math.PI);
  b.addClutter('ext_1f_kitchen', 'extinguisher', new Vector3(-11.2, 0.0, -8.8), 0);
  b.addClutter('crate_b1_armory', 'crate', new Vector3(10.2, -3.20, -8.2), 0.2);
  b.addClutter('ext_b1_boiler', 'extinguisher', new Vector3(-4.5, -3.20, 6.2), 0);
  b.addClutter('chair_1f_study', 'office_chair', new Vector3(6.8, 0.0, 5.2), -0.6);

  // 6 Map CCTV Cameras (2 Exterior + 4 Interior across B1/1F/2F)
  b.addMapCctv({
    id: 'sc_cam_ext_north',
    label: 'CAM 01 · NORTH STREET APPROACH',
    position: new Vector3(-11.6, 5.4, -10.45),
    lookTarget: new Vector3(0.0, 1.2, -16.0),
  });
  b.addMapCctv({
    id: 'sc_cam_ext_south',
    label: 'CAM 02 · SOUTH BACKYARD',
    position: new Vector3(11.6, 5.4, 10.45),
    lookTarget: new Vector3(0.0, 1.2, 16.0),
  });
  b.addMapCctv({
    id: 'sc_cam_1f_foyer',
    label: 'CAM 03 · 1F MAIN FOYER',
    position: new Vector3(3.5, 2.72, -9.4),
    lookTarget: new Vector3(-1.0, 1.1, -2.0),
  });
  b.addMapCctv({
    id: 'sc_cam_2f_landing',
    label: 'CAM 04 · 2F UPPER LANDING',
    position: new Vector3(-11.2, 5.92, 9.2),
    lookTarget: new Vector3(2.0, 4.1, 2.0),
  });
  b.addMapCctv({
    id: 'sc_cam_2f_master',
    label: 'CAM 05 · 2F MASTER BEDROOM',
    position: new Vector3(-11.4, 5.92, -9.2),
    lookTarget: new Vector3(-3.5, 4.0, -3.5),
  });
  b.addMapCctv({
    id: 'sc_cam_b1_armory',
    label: 'CAM 06 · B1 ARMORY VAULT',
    position: new Vector3(11.4, -0.52, -9.2),
    lookTarget: new Vector3(3.5, -2.1, -4.0),
  });

  // 14 Clustered Interior Lights (All fixtures mounted on solid ceiling slabs > 3m clear of hatches & vertical floors!)
  b.addRoomLight({ id: 'sc_l_2f_master', position: new Vector3(-6.0, 5.75, -5.0), color: [1.0, 0.92, 0.78], intensity: 1.85, range: 13, shootableFixture: true, ceilingY: 6.20 });
  b.addRoomLight({ id: 'sc_l_2f_kids', position: new Vector3(6.0, 5.75, -5.0), color: [0.96, 0.94, 0.86], intensity: 1.85, range: 13, shootableFixture: true, ceilingY: 6.20 });
  b.addRoomLight({ id: 'sc_l_2f_landing', position: new Vector3(0.0, 5.75, 5.2), color: [0.92, 0.95, 1.0], intensity: 1.9, range: 14 });
  b.addRoomLight({ id: 'sc_l_2f_west_hall', position: new Vector3(-8.0, 5.75, 5.0), color: [1.0, 0.90, 0.76], intensity: 1.65, range: 11 });
  b.addRoomLight({ id: 'sc_l_1f_foyer', position: new Vector3(0.0, 2.68, -5.2), color: [1.0, 0.94, 0.82], intensity: 2.0, range: 13, shootableFixture: true, ceilingY: 2.96 });
  b.addRoomLight({ id: 'sc_l_1f_kitchen', position: new Vector3(-8.0, 2.68, -2.8), color: [0.96, 0.98, 1.0], intensity: 1.95, range: 12 });
  b.addRoomLight({ id: 'sc_l_1f_living', position: new Vector3(8.0, 2.68, -2.8), color: [1.0, 0.90, 0.76], intensity: 1.95, range: 12 });
  b.addRoomLight({ id: 'sc_l_1f_dining', position: new Vector3(-6.8, 2.68, 5.0), color: [1.0, 0.92, 0.80], intensity: 1.8, range: 12 });
  b.addRoomLight({ id: 'sc_l_1f_study', position: new Vector3(6.8, 2.68, 5.0), color: [0.92, 0.95, 1.0], intensity: 1.8, range: 12 });
  b.addRoomLight({ id: 'sc_l_1f_stairs', position: new Vector3(-1.5, 2.75, 5.2), color: [1.0, 0.92, 0.78], intensity: 1.75, range: 11 });
  b.addRoomLight({ id: 'sc_l_b1_laundry', position: new Vector3(-3.2, -0.68, -7.8), color: [0.88, 0.96, 1.0], intensity: 2.0, range: 14, shootableFixture: true, ceilingY: -0.24 });
  b.addRoomLight({ id: 'sc_l_b1_armory', position: new Vector3(3.2, -0.68, -7.8), color: [1.0, 0.88, 0.68], intensity: 2.0, range: 14, shootableFixture: true, ceilingY: -0.24 });
  b.addRoomLight({ id: 'sc_l_b1_boiler_w', position: new Vector3(-6.2, -0.68, 5.0), color: [0.96, 0.88, 0.74], intensity: 1.85, range: 13 });
  b.addRoomLight({ id: 'sc_l_b1_boiler_e', position: new Vector3(6.2, -0.68, 5.0), color: [0.86, 0.94, 1.0], intensity: 1.85, range: 13 });

  // =========================================================================
  // 9. BOMB SITE PAIRS, SPAWNS, DUMMIES, WAYPOINTS & 18 COMPASS CALLOUTS
  // =========================================================================
  b.attackerSpawns.push(
    { id: 'sc_spawn_north', label: 'NORTH STREET', team: 'attacker', position: new Vector3(8.2, 0.02, -22.6), yawRad: Math.PI + 0.52 },
    { id: 'sc_spawn_south', label: 'SOUTH YARD', team: 'attacker', position: new Vector3(0.0, 0.02, 22.0), yawRad: -0.46 },
    { id: 'sc_spawn_west', label: 'WEST DRIVEWAY', team: 'attacker', position: new Vector3(-22.2, 0.02, 0.0), yawRad: -Math.PI * 0.5 - 0.52 },
  );
  b.droneSpawns.push(
    { pos: new Vector3(-8.0, 0.14, -11.6), yawRad: Math.PI },
    { pos: new Vector3(6.4, 0.14, 11.6), yawRad: 0 },
    { pos: new Vector3(-13.6, 0.14, 2.8), yawRad: -Math.PI * 0.5 },
  );

  b.addSitePair({
    id: '2f_dorms',
    label: '2F Master Bedroom & Kids Dorm',
    floorLabel: '2F',
    siteA: { callout: '2F · MASTER BEDROOM', floor: '2F', center: new Vector3(-4.2, 3.20, -6.2), radiusM: 4.0 },
    siteB: { callout: '2F · KIDS DORM', floor: '2F', center: new Vector3(4.2, 3.20, -6.2), radiusM: 4.0 },
    defenderSpawns: [
      { id: 'sc_def_2f_1', label: '2F MASTER', team: 'defender', position: new Vector3(-6.5, 3.22, -2.5), yawRad: Math.PI },
      { id: 'sc_def_2f_2', label: '2F KIDS', team: 'defender', position: new Vector3(6.5, 3.22, -2.5), yawRad: Math.PI },
      { id: 'sc_def_2f_3', label: '2F LANDING', team: 'defender', position: new Vector3(2.2, 3.22, 4.8), yawRad: 0 },
      { id: 'sc_def_2f_4', label: '1F FOYER', team: 'defender', position: new Vector3(0.0, 0.02, -3.5), yawRad: 0 },
      { id: 'sc_def_2f_5', label: '1F KITCHEN', team: 'defender', position: new Vector3(-7.0, 0.02, -5.6), yawRad: 0 },
    ],
  });
  b.addSitePair({
    id: 'b1_laundry',
    label: 'B1 Laundry & Armory',
    floorLabel: 'B1',
    siteA: { callout: 'B1 · LAUNDRY ROOM', floor: 'B1', center: new Vector3(-4.5, -3.20, -5.2), radiusM: 4.2 },
    siteB: { callout: 'B1 · ARMORY', floor: 'B1', center: new Vector3(4.5, -3.20, -5.2), radiusM: 4.2 },
    defenderSpawns: [
      { id: 'sc_def_b1_1', label: 'B1 LAUNDRY', team: 'defender', position: new Vector3(-6.2, -3.18, -2.4), yawRad: Math.PI },
      { id: 'sc_def_b1_2', label: 'B1 ARMORY', team: 'defender', position: new Vector3(6.2, -3.18, -2.4), yawRad: Math.PI },
      { id: 'sc_def_b1_3', label: 'B1 BOILER', team: 'defender', position: new Vector3(0.0, -3.18, 2.8), yawRad: 0 },
      { id: 'sc_def_b1_4', label: '1F KITCHEN', team: 'defender', position: new Vector3(-7.0, 0.02, -5.6), yawRad: 0 },
      { id: 'sc_def_b1_5', label: '1F LIVING', team: 'defender', position: new Vector3(7.0, 0.02, -5.8), yawRad: 0 },
    ],
  });

  // Tactical dummies for M5 combat testing (replaced/driven by M6 AI controllers in full 5v5 matches)
  b.addTacticalDummy({ id: 'sc_def_master', position: new Vector3(-2.6, 3.20, -6.5), yawRad: Math.PI * 0.5, team: 'defender', anim: 'ads' });
  b.addTacticalDummy({ id: 'sc_def_kids', position: new Vector3(3.0, 3.20, -3.2), yawRad: -Math.PI * 0.5, team: 'defender', anim: 'idle' });
  b.addTacticalDummy({ id: 'sc_def_foyer', position: new Vector3(1.6, 0.0, -6.2), yawRad: Math.PI, team: 'defender', anim: 'ads' });
  b.addTacticalDummy({ id: 'sc_def_armory', position: new Vector3(3.2, -3.20, -6.4), yawRad: Math.PI * 0.5, team: 'defender', anim: 'crouch' });

  // Waypoints for M6 AI
  b.tacticalWaypoints.push(
    { id: 'sc_wp_2f_master', floor: '2F', role: 'anchor', position: new Vector3(-4.5, 3.2, -5.0) },
    { id: 'sc_wp_2f_kids', floor: '2F', role: 'anchor', position: new Vector3(4.5, 3.2, -5.0) },
    { id: 'sc_wp_2f_landing', floor: '2F', role: 'roam', position: new Vector3(0.5, 3.2, 5.2) },
    { id: 'sc_wp_1f_foyer', floor: '1F', role: 'roam', position: new Vector3(0.0, 0.0, -5.2) },
    { id: 'sc_wp_1f_kitchen', floor: '1F', role: 'roam', position: new Vector3(-7.2, 0.0, -5.0) },
    { id: 'sc_wp_1f_living', floor: '1F', role: 'roam', position: new Vector3(7.2, 0.0, -5.0) },
    { id: 'sc_wp_b1_laundry', floor: 'B1', role: 'anchor', position: new Vector3(-4.5, -3.2, -5.0) },
    { id: 'sc_wp_b1_armory', floor: 'B1', role: 'anchor', position: new Vector3(4.5, -3.2, -5.0) },
    { id: 'sc_wp_b1_boiler', floor: 'B1', role: 'roam', position: new Vector3(0.0, -3.2, 3.2) },
    { id: 'sc_wp_ext_front', floor: 'EXT', role: 'approach', position: new Vector3(0.0, 0.0, -13.5) },
    { id: 'sc_wp_ext_rear', floor: 'EXT', role: 'approach', position: new Vector3(0.0, 0.0, 13.5) },
  );

  // 18 Named Compass Callout Rooms (Full 3-Story + Exterior Acoustic Graph!)
  const rooms: Array<Parameters<CqbMapBuilder['addRoom']>[0]> = [
    { id: 'sc_ext_north', calloutName: 'NORTH STREET', floor: 'EXT', min: [-26, -1, -24], max: [26, 10, -10], surface: 'concrete' },
    { id: 'sc_ext_south', calloutName: 'SOUTH BACKYARD', floor: 'EXT', min: [-26, -1, 10], max: [26, 10, 24], surface: 'carpet' },
    { id: 'sc_ext_west', calloutName: 'WEST DRIVEWAY', floor: 'EXT', min: [-26, -1, -10], max: [-12, 10, 10], surface: 'concrete' },
    { id: 'sc_ext_east', calloutName: 'EAST GARDEN', floor: 'EXT', min: [12, -1, -10], max: [26, 10, 10], surface: 'carpet' },
    { id: 'sc_b1_laundry', calloutName: 'LAUNDRY ROOM', floor: 'B1', min: [-12, -3.5, -10], max: [0, -0.2, 0], surface: 'tile' },
    { id: 'sc_b1_armory', calloutName: 'ARMORY', floor: 'B1', min: [0, -3.5, -10], max: [12, -0.2, 0], surface: 'concrete' },
    { id: 'sc_b1_boiler', calloutName: 'BOILER HALL', floor: 'B1', min: [-9, -3.5, 0], max: [9, -0.2, 10], surface: 'metal' },
    { id: 'sc_b1_west_stairs', calloutName: 'WEST BASEMENT STAIRS', floor: 'B1', min: [-12, -3.5, 0], max: [-9, 0.1, 10], surface: 'concrete' },
    { id: 'sc_b1_east_stairs', calloutName: 'EAST BASEMENT STAIRS', floor: 'B1', min: [9, -3.5, 0], max: [12, 0.1, 10], surface: 'concrete' },
    { id: 'sc_1f_foyer', calloutName: 'MAIN FOYER', floor: '1F', min: [-4, -0.1, -10], max: [4, 3.0, 0], surface: 'tile' },
    { id: 'sc_1f_kitchen', calloutName: 'KITCHEN', floor: '1F', min: [-12, -0.1, -10], max: [-4, 3.0, 0], surface: 'tile' },
    { id: 'sc_1f_living', calloutName: 'LIVING ROOM', floor: '1F', min: [4, -0.1, -10], max: [12, 3.0, 0], surface: 'wood' },
    { id: 'sc_1f_dining', calloutName: 'DINING ROOM', floor: '1F', min: [-12, -0.1, 0], max: [-4, 3.0, 10], surface: 'wood' },
    { id: 'sc_1f_study', calloutName: 'STUDY OFFICE', floor: '1F', min: [4, -0.1, 0], max: [12, 3.0, 10], surface: 'carpet' },
    { id: 'sc_1f_hall', calloutName: 'CENTRAL HALL & STAIRS', floor: '1F', min: [-4, -0.1, 0], max: [4, 3.2, 10], surface: 'wood' },
    { id: 'sc_2f_master', calloutName: 'MASTER BEDROOM', floor: '2F', min: [-12, 3.1, -10], max: [0, 6.4, 0], surface: 'carpet' },
    { id: 'sc_2f_kids', calloutName: 'KIDS DORM', floor: '2F', min: [0, 3.1, -10], max: [12, 6.4, 0], surface: 'wood' },
    { id: 'sc_2f_landing', calloutName: 'UPPER LANDING', floor: '2F', min: [-12, 3.1, 0], max: [12, 6.4, 10], surface: 'wood' },
  ];
  for (const r of rooms) b.addRoom(r);

  // Open architectural doorway & stairwell acoustic portals
  const openPortals: Array<Parameters<CqbMapBuilder['addPortal']>[0]> = [
    { id: 'sc_p_foyer_hall', roomA: 'sc_1f_foyer', roomB: 'sc_1f_hall', position: [0, 1.2, 0], kind: 'open', openness: 1 },
    { id: 'sc_p_kitchen_foyer_d', roomA: 'sc_1f_kitchen', roomB: 'sc_1f_foyer', position: [-4, 1.2, -3.4], kind: 'door', openness: 1 },
    { id: 'sc_p_living_foyer_d', roomA: 'sc_1f_living', roomB: 'sc_1f_foyer', position: [4, 1.2, -3.4], kind: 'door', openness: 1 },
    { id: 'sc_p_kitchen_dining', roomA: 'sc_1f_kitchen', roomB: 'sc_1f_dining', position: [-7.5, 1.2, 0], kind: 'open', openness: 1 },
    { id: 'sc_p_living_study', roomA: 'sc_1f_living', roomB: 'sc_1f_study', position: [7.5, 1.2, 0], kind: 'open', openness: 1 },
    { id: 'sc_p_hall_dining', roomA: 'sc_1f_hall', roomB: 'sc_1f_dining', position: [-4, 1.2, 5], kind: 'open', openness: 1 },
    { id: 'sc_p_hall_study', roomA: 'sc_1f_hall', roomB: 'sc_1f_study', position: [4, 1.2, 5], kind: 'open', openness: 1 },
    { id: 'sc_p_grand_stairs', roomA: 'sc_1f_hall', roomB: 'sc_2f_landing', position: [-2.1, 2.2, 5.0], kind: 'open', openness: 1 },
    { id: 'sc_p_2f_master_d', roomA: 'sc_2f_master', roomB: 'sc_2f_landing', position: [-5.6, 4.4, 0], kind: 'door', openness: 1 },
    { id: 'sc_p_2f_kids_d', roomA: 'sc_2f_kids', roomB: 'sc_2f_landing', position: [5.0, 4.4, 0], kind: 'door', openness: 1 },
    { id: 'sc_p_b1_w_stairs_top', roomA: 'sc_1f_dining', roomB: 'sc_b1_west_stairs', position: [-10.4, -0.5, 8.2], kind: 'open', openness: 1 },
    { id: 'sc_p_b1_w_stairs_bot', roomA: 'sc_b1_west_stairs', roomB: 'sc_b1_boiler', position: [-9.0, -2.0, 2.0], kind: 'open', openness: 1 },
    { id: 'sc_p_b1_e_stairs_top', roomA: 'sc_1f_study', roomB: 'sc_b1_east_stairs', position: [10.4, -0.5, 8.2], kind: 'open', openness: 1 },
    { id: 'sc_p_b1_e_stairs_bot', roomA: 'sc_b1_east_stairs', roomB: 'sc_b1_boiler', position: [9.0, -2.0, 2.0], kind: 'open', openness: 1 },
    { id: 'sc_p_b1_laundry_d', roomA: 'sc_b1_laundry', roomB: 'sc_b1_boiler', position: [-6.6, -2.0, 0], kind: 'door', openness: 1 },
    { id: 'sc_p_b1_armory_d', roomA: 'sc_b1_armory', roomB: 'sc_b1_boiler', position: [6.6, -2.0, 0], kind: 'door', openness: 1 },
  ];
  for (const p of openPortals) b.addPortal(p);

  return b.finalize({
    defaultSpawn: b.attackerSpawns[0],
    calibFocalPoint: new Vector3(0.0, 3.8, -5.0),
    initialSitePairIndex,
  });
}
