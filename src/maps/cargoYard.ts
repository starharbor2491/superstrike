import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * CARGO REFINERY — Container Canyon Tunnels & Industrial Pipe Alleys (48m x 38m)
 *
 * Inspired by Deadshot.io Refinery + maritime container labyrinth:
 *  - Bright coastal daylight slicing between tall 5.4m stacked shipping-container canyons,
 *    overhead steel container bridge tunnels (real roofed underpasses!), horizontal refinery
 *    pipe-racks, and twin massive vertical steel oil tanks anchoring the Central Refinery Yard!
 *  - Every route is a tight 4.2m-4.6m branching corridor with staggered exits, offset baffles,
 *    3 framed breachable customs soft walls, shatterable observation windows, and a 2F Refinery
 *    Gantry Catwalk spanning above the south oil-tank bay!
 */
export function buildCargoYardMap(
  scene: Scene,
  assetRegistry: TacticalAssetRegistry | undefined,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'cargo_yard', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0018;
  scene.fogColor = new Color3(0.54, 0.68, 0.80);

  // Crisp bright maritime daylight sky
  b.addSkyBackdrop('#4272a0', '#84b0d4', '#cfe0ec');

  // Tight 8-material maritime refinery PBR palette (merges all containers, pipes & trusses cleanly!)
  const floorConcrete = b.makeMaterial('cy_floor', 'concrete', '#7e8690', '#58606a', 0.82, 0.08, 3.6);
  const floorDock = b.makeMaterial('cy_floor_dock', 'asphalt', '#48505a', '#313840', 0.86, 0.08, 3.8);
  const contBlue = b.makeMaterial('cy_cont_blue', 'metal_trim', '#1f527a', '#133552', 0.56, 0.48, 2.6, true);
  const contOrange = b.makeMaterial('cy_cont_orange', 'metal_trim', '#c85c1e', '#863c12', 0.56, 0.44, 2.6, true);
  const contRed = b.makeMaterial('cy_cont_red', 'metal_trim', '#9c2d28', '#661c18', 0.58, 0.44, 2.6, true);
  const contTeal = b.makeMaterial('cy_cont_teal', 'metal_trim', '#266862', '#17423e', 0.58, 0.46, 2.6, true);
  const steelDark = b.makeMaterial('cy_steel_dark', 'metal_trim', '#2a323b', '#191f26', 0.44, 0.68, 2.2, true);
  const steelPipe = b.makeMaterial('cy_steel_pipe', 'metal_trim', '#909aa6', '#626c78', 0.34, 0.80, 2.0, true);
  const hazardYellow = b.makeMaterial('cy_hazard', 'metal_trim', '#df9b1c', '#9d6a10', 0.48, 0.44, 2.2, true);
  const woodCrate = b.makeMaterial('cy_wood', 'wood_plank', '#8a6946', '#5e442a', 0.84, 0.05, 2.2);

  const glowAmber = b.makeFlatMaterial('cy_glow_amber', [1.0, 0.80, 0.46], 0.16, 0.04);
  glowAmber.emissiveColor = new Color3(1.0, 0.72, 0.32);
  const glowCyan = b.makeFlatMaterial('cy_glow_cyan', [0.58, 0.90, 1.0], 0.16, 0.04);
  glowCyan.emissiveColor = new Color3(0.36, 0.82, 1.0);
  const glowWhite = b.makeFlatMaterial('cy_glow_white', [0.96, 0.98, 1.0], 0.14, 0.04);
  glowWhite.emissiveColor = new Color3(0.92, 0.96, 1.0);

  const STACK_H = 5.4;
  const UNDER_H = 3.5;
  const CAT_Y = 2.8;

  // Stacked 2-tier shipping container wall block (distinct lower/upper container colors + steel corner posts!)
  const addContainerStack = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    botMat = contBlue,
    topMat = contOrange,
  ): void => {
    const midY = 2.7;
    b.addSolid(`${name}_bot`, x0, 0, z0, x1, midY, z1, botMat, 'thin_metal', true, true);
    b.addSolid(`${name}_top`, x0, midY, z0, x1, STACK_H, z1, topMat, 'thin_metal', false, true);
    b.addDeco(`${name}_seam`, x0 - 0.04, midY - 0.08, z0 - 0.04, x1 + 0.04, midY + 0.08, z1 + 0.04, steelDark, false);
    b.addDeco(`${name}_cap`, x0 - 0.04, STACK_H - 0.12, z0 - 0.04, x1 + 0.04, STACK_H + 0.04, z1 + 0.04, steelDark, false);
  };

  // Overhead spanning container bridge forming a true roofed steel shipping-container tunnel!
  const addContainerRoof = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    mat = contRed,
    bottomY = UNDER_H,
  ): void => {
    b.addSolid(`${name}_belly`, x0, bottomY, z0, x1, bottomY + 0.28, z1, steelDark, 'thin_metal', false, true);
    b.addSolid(`${name}_box`, x0, bottomY + 0.28, z0, x1, STACK_H, z1, mat, 'thin_metal', false, true);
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
    const hw = alongX ? 0.84 : 0.16;
    const hd = alongX ? 0.16 : 0.84;
    b.addDeco(`${id}_hous`, cx - hw, ceilingBottomY - 0.05, cz - hd, cx + hw, ceilingBottomY, cz + hd, steelDark, false);
    if (!shootable) {
      const glow = color[2] > color[0] + 0.12 ? glowCyan : color[0] > color[2] + 0.12 ? glowAmber : glowWhite;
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
      b.addDeco(`${id}_pl`, px0, wy - 0.14, wz - 0.14, px1, wy + 0.14, wz + 0.14, steelDark, false);
      b.addDeco(`${id}_ar`, ax0, wy - 0.06, wz - 0.06, ax1, wy + 0.06, wz + 0.06, steelDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wx + outSign * 0.15, wy, wz), lookTarget });
    } else {
      const pz0 = outSign > 0 ? wz - 0.05 : wz - 0.07;
      const pz1 = outSign > 0 ? wz + 0.07 : wz + 0.05;
      const az0 = outSign > 0 ? wz - 0.02 : wz - 0.20;
      const az1 = outSign > 0 ? wz + 0.20 : wz + 0.02;
      b.addDeco(`${id}_pl`, wx - 0.14, wy - 0.14, pz0, wx + 0.14, wy + 0.14, pz1, steelDark, false);
      b.addDeco(`${id}_ar`, wx - 0.06, wy - 0.06, az0, wx + 0.06, wy + 0.06, az1, steelDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wx, wy, wz + outSign * 0.15), lookTarget });
    }
  };

  // =========================================================================
  // 1. PORT CONCRETE SLAB & STACKED CONTAINER PERIMETER (48m x 38m)
  // =========================================================================
  b.addSolid('cy_floor_main', -24.4, -0.4, -19.4, 24.4, 0.0, 19.4, floorConcrete, 'concrete', true, false);
  b.addDeco('cy_fl_n', -23.6, 0.004, -18.8, 23.6, 0.012, -14.0, floorDock, false);
  b.addDeco('cy_fl_s', -23.6, 0.004, 14.0, 23.6, 0.012, 18.8, floorDock, false);
  b.addDeco('cy_fl_w', -23.6, 0.004, -14.0, -19.0, 0.012, 14.0, floorDock, false);
  b.addDeco('cy_fl_e', 19.0, 0.004, -14.0, 23.6, 0.012, 14.0, floorDock, false);
  b.addDeco('cy_stripe_n', -9.4, 0.006, -7.25, 9.4, 0.014, -7.05, hazardYellow, false);
  b.addDeco('cy_stripe_s', -9.4, 0.006, 7.05, 9.4, 0.014, 7.25, hazardYellow, false);

  addContainerStack('cy_perim_n', -24.5, -19.5, 24.5, -19.0, contBlue, contTeal);
  addContainerStack('cy_perim_s', -24.5, 19.0, 24.5, 19.5, contTeal, contOrange);
  addContainerStack('cy_perim_w', -24.5, -19.0, -24.0, 19.0, contOrange, contBlue);
  addContainerStack('cy_perim_e', 24.0, -19.0, 24.5, 19.0, contRed, contBlue);

  // Offset perimeter baffles breaking end-to-end canyon sightlines cleanly
  addContainerStack('cy_baf_n', -1.8, -19.0, 1.8, -16.8, contOrange, contBlue);
  addContainerStack('cy_baf_s', -1.8, 16.8, 1.8, 19.0, contRed, contTeal);
  addContainerStack('cy_baf_w', -24.0, 4.4, -22.2, 6.8, contTeal, contOrange);
  addContainerStack('cy_baf_e', 22.2, -6.8, 24.0, -4.4, contOrange, contBlue);

  // =========================================================================
  // 2. STACKED CONTAINER BLOCKS CARVING TIGHT BRANCHING CANYONS & TUNNELS
  // =========================================================================
  // NW outer stack (separates West Pipe Alley from NW Customs Alley; West Manifold Tunnel runs z=-2.4..2.0)
  addContainerStack('cy_blk_nw_out', -19.0, -14.0, -14.2, -2.4, contRed, contBlue);
  // NW inner stack (opens NW Customs Alley into Central Yard at z=-7.2..-2.4)
  // North mid stacks (split at x=-1.6..1.6 by North Customs Breach Cut!)
  addContainerStack('cy_blk_n_w', -9.6, -14.0, -1.6, -7.2, contBlue, contOrange);
  addContainerStack('cy_blk_n_e', 1.6, -14.0, 5.2, -7.2, contTeal, contRed);
  // NE outer stack (split at z=-9.5..-6.5 by East Side Breach Cut!)
  addContainerStack('cy_blk_ne_n', 9.6, -14.0, 19.0, -9.5, contOrange, contBlue);
  addContainerStack('cy_blk_ne_s', 9.6, -6.5, 19.0, 2.2, contBlue, contTeal);
  // West lower blocks (split at z=6.5..9.5 by SW Side Breach Cut!)
  addContainerStack('cy_blk_w_mid', -19.0, 2.0, -9.6, 6.5, contTeal, contOrange);
  addContainerStack('cy_blk_sw_out', -19.0, 9.5, -14.2, 14.0, contBlue, contRed);
  addContainerStack('cy_blk_sw_in', -14.2, 10.2, -9.6, 14.0, contOrange, contBlue);
  // South center blocks (split at x=-1.7..1.7 by South Glass Customs Corridor!)
  addContainerStack('cy_blk_s_w', -5.2, 7.2, -1.7, 14.0, contRed, contOrange);
  addContainerStack('cy_blk_s_e', 1.7, 7.2, 9.6, 14.0, contBlue, contTeal);
  // SE outer stack (separates East Silo Canyon from SE Crane Alley; East Loading Tunnel runs z=2.2..6.6)
  addContainerStack('cy_blk_se_out', 14.2, 6.6, 19.0, 14.0, contOrange, contRed);

  // =========================================================================
  // 3. ROOFED CONTAINER BRIDGE TUNNELS & INDUSTRIAL REFINERY PIPELINES
  // =========================================================================
  // North & South Container Underpass Tunnels (actual stacked shipping containers bridging overhead!)
  addContainerRoof('cy_roof_n_w', -19.0, -19.0, -3.4, -14.0, contRed, UNDER_H);
  addContainerRoof('cy_roof_n_e', 3.4, -19.0, 19.0, -14.0, contOrange, UNDER_H);
  addContainerRoof('cy_roof_s_w', -19.0, 14.0, -3.4, 19.0, contBlue, UNDER_H);
  addContainerRoof('cy_roof_s_e', 3.4, 14.0, 19.0, 19.0, contTeal, UNDER_H);
  // Roofed West Manifold & East Loading Underpass Tunnels + North/South Cut roofs
  addContainerRoof('cy_roof_w_man', -19.0, -2.4, -9.6, 2.0, contOrange, UNDER_H);
  addContainerRoof('cy_roof_e_load', 9.6, 2.2, 19.0, 6.6, contRed, UNDER_H);
  addContainerRoof('cy_roof_n_cut', -1.8, -14.0, 1.8, -7.2, contTeal, UNDER_H);
  addContainerRoof('cy_roof_s_cut', -1.8, 7.2, 1.8, 14.0, contBlue, UNDER_H);
  addContainerRoof('cy_roof_w_br', -19.0, 6.5, -14.2, 9.5, contTeal, UNDER_H);
  addContainerRoof('cy_roof_e_br', 14.2, -9.5, 19.0, -6.5, contOrange, UNDER_H);

  // Overhead steel pipe-rack crossbars & twin refinery pipelines running down West & East canyons!
  for (const rz of [-12.0, -6.0, 0.0, 6.0, 12.0]) {
    b.addDeco(`cy_rack_w_${rz}`, -24.0, 3.6, rz - 0.14, -19.0, 3.82, rz + 0.14, steelDark, false);
    b.addDeco(`cy_rack_e_${rz}`, 19.0, 3.6, rz - 0.14, 24.0, 3.82, rz + 0.14, steelDark, false);
  }
  b.addCylinder({ name: 'cy_pipe_w1', x: -23.4, y: 3.32, z: 0, height: 36.8, diameter: 0.34, rotX: Math.PI * 0.5, mat: steelPipe, tessellation: 10 });
  b.addCylinder({ name: 'cy_pipe_w2', x: -22.7, y: 3.32, z: 0, height: 36.8, diameter: 0.26, rotX: Math.PI * 0.5, mat: hazardYellow, tessellation: 10 });
  b.addCylinder({ name: 'cy_pipe_e1', x: 23.4, y: 3.32, z: 0, height: 36.8, diameter: 0.34, rotX: Math.PI * 0.5, mat: steelPipe, tessellation: 10 });
  b.addCylinder({ name: 'cy_pipe_e2', x: 22.7, y: 3.32, z: 0, height: 36.8, diameter: 0.26, rotX: Math.PI * 0.5, mat: hazardYellow, tessellation: 10 });
  b.addCylinder({ name: 'cy_pipe_n1', x: 0, y: 3.24, z: -14.45, height: 46.4, diameter: 0.26, rotZ: Math.PI * 0.5, mat: steelPipe, tessellation: 10 });
  b.addCylinder({ name: 'cy_pipe_s1', x: 0, y: 3.24, z: 14.45, height: 46.4, diameter: 0.26, rotZ: Math.PI * 0.5, mat: steelPipe, tessellation: 10 });

  // =========================================================================
  // 4. CENTRAL REFINERY YARD: TWIN VERTICAL OIL TANKS & 2F GANTRY CATWALK
  // =========================================================================
  // Twin iconic Deadshot.io Refinery vertical steel storage tanks (break long angles cleanly!)
  b.addCylinder({ name: 'cy_tank_nw', x: -3.5, y: 0, z: -1.6, height: 5.2, diameter: 3.1, mat: steelPipe, grounded: true, collider: true, castShadow: true, tessellation: 16, includeInNav: true });
  b.addCylinder({ name: 'cy_tank_nw_ring', x: -3.5, y: 2.6, z: -1.6, height: 0.30, diameter: 3.24, mat: hazardYellow, tessellation: 16 });
  b.addCylinder({ name: 'cy_tank_se', x: 3.5, y: 0, z: 1.4, height: 5.2, diameter: 3.1, mat: steelPipe, grounded: true, collider: true, castShadow: true, tessellation: 16, includeInNav: true });
  b.addCylinder({ name: 'cy_tank_se_ring', x: 3.5, y: 2.6, z: 1.4, height: 0.30, diameter: 3.24, mat: contOrange, tessellation: 16 });
  // Overhead steel manifold pipes joining the twin tanks
  b.addCylinder({ name: 'cy_tank_join1', x: 0, y: 4.3, z: -0.1, height: 7.4, diameter: 0.36, rotZ: Math.PI * 0.5, rotY: -0.40, mat: steelPipe, tessellation: 10 });
  b.addCylinder({ name: 'cy_tank_join2', x: 0, y: 3.85, z: -0.1, height: 7.4, diameter: 0.26, rotZ: Math.PI * 0.5, rotY: -0.40, mat: hazardYellow, tessellation: 10 });

  // 2F South Gantry Catwalk Overpass (y = 2.8m) spanning x=-3.6..+3.6, z=4.8..7.2 (clear of South Glass Corridor & Tanks!)
  b.addSolid('cy_cat_deck', -3.6, CAT_Y - 0.22, 4.8, 3.6, CAT_Y, 7.2, steelDark, 'thin_metal');
  b.addSolid('cy_cat_post_w', -3.6, 0, 4.8, -3.28, CAT_Y - 0.22, 5.18, steelDark, 'thin_metal');
  b.addSolid('cy_cat_post_e', 3.28, 0, 4.8, 3.6, CAT_Y - 0.22, 5.18, steelDark, 'thin_metal');
  b.addSolid('cy_cat_rail_w', -3.6, CAT_Y, 4.8, -1.2, CAT_Y + 0.96, 5.0, steelDark, 'thin_metal');
  b.addSolid('cy_cat_rail_e', 1.2, CAT_Y, 4.8, 3.6, CAT_Y + 0.96, 5.0, steelDark, 'thin_metal');
  b.addDeco('cy_cat_bar_mid', -1.2, CAT_Y + 0.92, 4.82, 1.2, CAT_Y + 1.00, 4.96, hazardYellow, false);

  b.addStaircase({
    name: 'cy_stair_cat_w',
    x0: -8.6,
    z0: 4.8,
    x1: -3.6,
    z1: 7.0,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '+x',
    treadMat: steelDark,
    railMat: hazardYellow,
    railSides: 'min',
  });
  b.addStaircase({
    name: 'cy_stair_cat_e',
    x0: 3.6,
    z0: 4.8,
    x1: 8.6,
    z1: 7.0,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '-x',
    treadMat: steelDark,
    railMat: hazardYellow,
    railSides: 'min',
  });

  // =========================================================================
  // 5. 3 FRAMED BREACHABLE SOFT WALLS, GLASS CUSTOMS PANE & 7 VOXEL COVERS
  // =========================================================================
  b.addSoftWall({ id: 'cy_soft_n_mid', position: new Vector3(0, 0, -10.6), width: 3.2, height: 2.8, yawRad: 0 });
  b.addSolid('cy_soft_n_hdr', -1.6, 2.8, -10.85, 1.6, UNDER_H, -10.35, steelDark, 'thin_metal', false);

  b.addSoftWall({ id: 'cy_soft_w_s', position: new Vector3(-16.6, 0, 8.0), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('cy_soft_w_hdr', -16.85, 2.8, 6.5, -16.35, UNDER_H, 9.5, steelDark, 'thin_metal', false);

  b.addSoftWall({ id: 'cy_soft_e_n', position: new Vector3(16.6, 0, -8.0), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('cy_soft_e_hdr', 16.35, 2.8, -9.5, 16.85, UNDER_H, -6.5, steelDark, 'thin_metal', false);

  b.addGlassPartition({ id: 'cy_glass_s_mid', position: new Vector3(0, 1.4, 10.6), width: 3.4, height: 2.8, yawRad: 0, frameMat: steelDark, floorY: 0, ceilingY: UNDER_H });
  b.addSolid('cy_glass_s_hdr', -1.7, 2.8, 10.45, 1.7, UNDER_H, 10.75, steelDark, 'thin_metal', false);

  // 7 All-Material Destructible Voxel Covers (wood crates, metal bulkheads, concrete blocks)
  b.addDestructibleMaterial({ id: 'cy_vox_n_w', x0: -9.8, y0: 0, z0: -16.7, x1: -7.6, y1: 1.44, z1: -16.24, materialKind: 'wood', material: woodCrate });
  b.addDestructibleMaterial({ id: 'cy_vox_n_e', x0: 7.6, y0: 0, z0: -16.7, x1: 9.8, y1: 1.42, z1: -16.26, materialKind: 'metal', material: steelPipe });
  b.addDestructibleConcrete({ id: 'cy_vox_w_mid', x0: -22.2, y0: 0, z0: -6.8, x1: -20.2, y1: 1.38, z1: -6.3, material: floorConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_e_mid', x0: 20.2, y0: 0, z0: 7.2, x1: 22.2, y1: 1.44, z1: 7.66, materialKind: 'wood', material: woodCrate });
  b.addDestructibleConcrete({ id: 'cy_vox_yard_n', x0: 0.4, y0: 0, z0: -5.4, x1: 2.6, y1: 1.36, z1: -4.9, material: floorConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_yard_w', x0: -7.2, y0: 0, z0: 1.4, x1: -6.74, y1: 1.44, z1: 3.6, materialKind: 'wood', material: woodCrate });
  b.addDestructibleMaterial({ id: 'cy_vox_s_e', x0: 10.2, y0: 0, z0: 16.2, x1: 12.4, y1: 1.42, z1: 16.64, materialKind: 'metal', material: steelPipe });

  // =========================================================================
  // 6. TACTICAL COVER PROPS (BARRELS, PALLETS, SANDBAGS, BARRIERS & TERMINALS)
  // =========================================================================
  b.addSketchfabOilDrum('cy_dr_nw', -20.4, 0, -17.4, 0.3);
  b.addSketchfabPalletCrates('cy_cr_ne', 21.4, 0, -17.2, -0.2);
  b.addSketchfabOilDrum('cy_dr_w_man', -14.8, 0, -1.5, 0.5);
  b.addSketchfabSandbags('cy_sb_e_load', 14.6, 0, 5.6, 0.15);
  b.addSketchfabPalletCrates('cy_cr_yard_c', 0.0, 0, -0.2, 0.42);
  b.addSketchfabOilDrum('cy_dr_yard_e', 6.8, 0, -3.8, 0.15);
  b.addEditedJerseyBarrier('cy_jb_sw', new Vector3(-20.4, 0, 14.8), 0.32);
  b.addEditedJerseyBarrier('cy_jb_se', new Vector3(20.4, 0, 14.8), -0.32);
  b.addSketchfabSandbags('cy_sb_n_e', 14.8, 0, -17.4, -0.18);
  b.addSketchfabSecurityTerminal('cy_term_nw', -13.4, 0, -11.4, Math.PI * 0.5);
  b.addSketchfabSecurityTerminal('cy_term_se', 13.4, 0, 11.4, -Math.PI * 0.5);

  // =========================================================================
  // 7. 8 DYNAMIC HAVOK CLUTTER PROPS
  // =========================================================================
  b.addClutter('cy_ext_n', 'extinguisher', new Vector3(-4.2, 0, -18.2), 0.2);
  b.addClutter('cy_ext_yard', 'extinguisher', new Vector3(-1.6, 0, -3.4), 0.5);
  b.addClutter('cy_ext_s', 'extinguisher', new Vector3(4.2, 0, 18.2), -0.3);

  b.addTacticalDeskOrTable('cy_desk_e', 16.6, 0, 2.6, 18.0, 0.78, 3.3, woodCrate, steelDark);
  b.addClutter('cy_mon_e', 'monitor', new Vector3(17.3, 0.78, 2.95), 0);
  b.addClutter('cy_chair_e', 'office_chair', new Vector3(17.3, 0, 3.9), Math.PI);

  b.addClutter('cy_crate_w', 'crate', new Vector3(-20.6, 0, -11.4), 0.3);
  b.addClutter('cy_crate_e', 'crate', new Vector3(20.6, 0, 11.4), -0.25);
  b.addClutter('cy_crate_s', 'crate', new Vector3(-6.4, 0, 17.6), 0.4);

  // =========================================================================
  // 8. 4 FLUSH ARCHITECTURAL WALL SIGNS (CLEAR SIGHTLINES)
  // =========================================================================
  b.addWallSign({ name: 'cy_sign_yard_n', x: -5.6, y: 4.35, z: -7.18, yawRad: 0, title: 'REFINERY YARD', subtitle: 'SILO MANIFOLD · ZONE A', width: 3.4, height: 0.74, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'cy_sign_yard_s', x: 5.6, y: 4.35, z: 7.18, yawRad: Math.PI, title: 'GANTRY BRIDGE', subtitle: '2F OVERPASS · SOUTH DOCK', width: 3.4, height: 0.74, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'cy_sign_w_alley', x: -23.98, y: 2.95, z: -0.2, yawRad: Math.PI * 0.5, title: 'PIPE CANYON', subtitle: 'WEST MANIFOLD TUNNEL', width: 3.0, height: 0.66, accentHex: '#f97316' });
  b.addWallSign({ name: 'cy_sign_e_alley', x: 23.98, y: 2.95, z: 4.4, yawRad: -Math.PI * 0.5, title: 'EAST SILO PASS', subtitle: 'LOADING UNDERPASS', width: 3.0, height: 0.66, accentHex: '#38bdf8' });

  // =========================================================================
  // 9. PRACTICAL UNDERPASS & YARD LIGHTING (3 SHOOTABLE + CRISP DAYLIGHT FILL)
  // =========================================================================
  addCeilingLightBar('cy_l_n_w', -11.2, UNDER_H, -16.5, true, [1.0, 0.88, 0.68], 2.5, 16.0, true);
  addCeilingLightBar('cy_l_s_e', 11.2, UNDER_H, 16.5, true, [0.82, 0.94, 1.0], 2.5, 16.0, true);
  addCeilingLightBar('cy_l_w_man', -14.2, UNDER_H, -0.2, true, [1.0, 0.88, 0.68], 2.4, 14.0, true);

  addCeilingLightBar('cy_l_n_e', 11.2, UNDER_H, -16.5, true, [0.84, 0.95, 1.0], 2.2, 16.0, false);
  addCeilingLightBar('cy_l_s_w', -11.2, UNDER_H, 16.5, true, [1.0, 0.88, 0.68], 2.2, 16.0, false);
  addCeilingLightBar('cy_l_e_load', 14.2, UNDER_H, 4.4, true, [0.84, 0.95, 1.0], 2.2, 14.0, false);

  b.addRoomLight({ id: 'cy_sky_yard', position: new Vector3(0.0, 5.2, -0.5), color: [1.0, 0.96, 0.90], intensity: 2.6, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_sky_w', position: new Vector3(-21.4, 4.8, -1.0), color: [0.94, 0.97, 1.0], intensity: 2.2, range: 22.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_sky_e', position: new Vector3(21.4, 4.8, 1.0), color: [0.94, 0.97, 1.0], intensity: 2.2, range: 22.0, shootableFixture: false });

  // =========================================================================
  // 10. 4 FLUSH CCTVS, ACOUSTIC ROOMS, 16 SPAWNS & 28 CORRIDOR WAYPOINTS
  // =========================================================================
  addWallCctv('cy_cam_n', 'CAM 01 NORTH UNDERPASS', -19.0, 3.1, -18.8, 'z', 1, new Vector3(-6.0, 1.2, -16.2));
  addWallCctv('cy_cam_yard', 'CAM 02 REFINERY TANKS', 9.6, 4.1, -5.6, 'x', -1, new Vector3(0.0, 1.4, 0.0));
  addWallCctv('cy_cam_w', 'CAM 03 PIPE CANYON', -24.0, 3.2, -11.0, 'x', 1, new Vector3(-21.2, 1.2, 0.0));
  addWallCctv('cy_cam_s', 'CAM 04 SOUTH DOCK TUNNEL', 19.0, 3.1, 18.8, 'z', -1, new Vector3(6.0, 1.2, 16.2));

  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['cy_gantry_2f', '2F GANTRY OVERPASS', '2F', -4.2, 2.5, 4.6, 4.2, STACK_H, 7.2],
    ['cy_yard', 'CENTRAL REFINERY YARD', '1F', -9.6, 0, -7.2, 9.6, STACK_H, 7.2],
    ['cy_n_tun', 'NORTH CONTAINER TUNNEL', '1F', -24.0, 0, -19.0, 24.0, UNDER_H, -14.0],
    ['cy_s_tun', 'SOUTH DOCK TUNNEL', '1F', -24.0, 0, 14.0, 24.0, UNDER_H, 19.0],
    ['cy_w_alley', 'WEST PIPE CANYON', '1F', -24.0, 0, -14.0, -19.0, STACK_H, 14.0],
    ['cy_e_alley', 'EAST SILO CANYON', '1F', 19.0, 0, -14.0, 24.0, STACK_H, 14.0],
    ['cy_w_man', 'WEST MANIFOLD TUNNEL', '1F', -19.0, 0, -2.4, -9.6, UNDER_H, 2.0],
    ['cy_e_load', 'EAST LOADING TUNNEL', '1F', 9.6, 0, 2.2, 19.0, UNDER_H, 6.6],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: floor === '2F' ? 'metal' : 'concrete' });
  }

  const portals: Array<[string, string, string, [number, number, number]]> = [
    ['p_n_w', 'cy_n_tun', 'cy_w_alley', [-21.4, 1.5, -14.0]],
    ['p_n_e', 'cy_n_tun', 'cy_e_alley', [21.4, 1.5, -14.0]],
    ['p_s_w', 'cy_s_tun', 'cy_w_alley', [-21.4, 1.5, 14.0]],
    ['p_s_e', 'cy_s_tun', 'cy_e_alley', [21.4, 1.5, 14.0]],
    ['p_nw_cut', 'cy_n_tun', 'cy_yard', [-11.8, 1.5, -10.6]],
    ['p_ne_cut', 'cy_n_tun', 'cy_yard', [7.4, 1.5, -10.6]],
    ['p_w_man', 'cy_w_alley', 'cy_w_man', [-19.0, 1.5, -0.2]],
    ['p_wman_y', 'cy_w_man', 'cy_yard', [-9.6, 1.5, -0.2]],
    ['p_e_load', 'cy_e_alley', 'cy_e_load', [19.0, 1.5, 4.4]],
    ['p_eload_y', 'cy_e_load', 'cy_yard', [9.6, 1.5, 4.4]],
    ['p_sw_cut', 'cy_s_tun', 'cy_yard', [-7.4, 1.5, 10.6]],
    ['p_se_cut', 'cy_s_tun', 'cy_yard', [11.8, 1.5, 10.6]],
    ['p_y_gant', 'cy_yard', 'cy_gantry_2f', [0.0, 2.8, 5.9]],
  ];
  for (const [id, roomA, roomB, pos] of portals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'cy_sp_atk_nw', label: 'NW UNDERPASS', team: 'attacker', position: new Vector3(-21.4, 0.02, -15.4), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_n_w', label: 'NORTH TUNNEL W', team: 'attacker', position: new Vector3(-13.8, 0.02, -16.4), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_w_n', label: 'PIPE CANYON N', team: 'attacker', position: new Vector3(-21.2, 0.02, -9.2), yawRad: Math.PI },
    { id: 'cy_sp_atk_w_s', label: 'PIPE CANYON S', team: 'attacker', position: new Vector3(-21.2, 0.02, 1.8), yawRad: 0 },
    { id: 'cy_sp_atk_sw', label: 'SW DOCK TURN', team: 'attacker', position: new Vector3(-21.4, 0.02, 16.8), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_s_w', label: 'SOUTH DOCK W', team: 'attacker', position: new Vector3(-15.2, 0.02, 16.2), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_nw_cut', label: 'NW CUSTOMS ALLEY', team: 'attacker', position: new Vector3(-11.4, 0.02, -9.2), yawRad: Math.PI },
    { id: 'cy_sp_atk_sw_cut', label: 'SW FORKLIFT CUT', team: 'attacker', position: new Vector3(-7.4, 0.02, 11.4), yawRad: 0 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'cy_sp_def_ne', label: 'NE UNDERPASS', team: 'defender', position: new Vector3(21.4, 0.02, -15.2), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_n_e', label: 'NORTH TUNNEL E', team: 'defender', position: new Vector3(13.8, 0.02, -16.4), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_e_n', label: 'EAST SILO PASS N', team: 'defender', position: new Vector3(21.2, 0.02, -10.8), yawRad: Math.PI },
    { id: 'cy_sp_def_e_s', label: 'EAST SILO PASS S', team: 'defender', position: new Vector3(21.2, 0.02, 2.0), yawRad: 0 },
    { id: 'cy_sp_def_se', label: 'SE DOCK TURN', team: 'defender', position: new Vector3(21.4, 0.02, 16.8), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_s_e', label: 'SOUTH DOCK E', team: 'defender', position: new Vector3(15.2, 0.02, 16.2), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_ne_cut', label: 'NE PIPE CUT', team: 'defender', position: new Vector3(7.4, 0.02, -11.4), yawRad: Math.PI },
    { id: 'cy_sp_def_cat', label: '2F GANTRY OVERPASS', team: 'defender', position: new Vector3(0.0, CAT_Y + 0.02, 5.9), yawRad: 0 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-21.4, 0.14, -15.4), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(21.4, 0.14, 16.4), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(7.4, 0.14, -16.2), yawRad: Math.PI },
  );

  b.addSitePair(
    {
      id: 'cy_circuit_core',
      label: 'Refinery Tanks & Container Tunnels',
      floorLabel: '1F',
      siteA: { callout: '1F CENTRAL REFINERY YARD', floor: '1F', center: new Vector3(0.0, 0, 2.2), radiusM: 3.0 },
      siteB: { callout: '1F WEST MANIFOLD TUNNEL', floor: '1F', center: new Vector3(-14.2, 0, -0.2), radiusM: 2.8 },
      defenderSpawns,
    },
    false,
  );

  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_cy_nw', '1F', 'roam', -21.4, 0, -15.4],
    ['wp_cy_n1', '1F', 'roam', -12.0, 0, -15.6],
    ['wp_cy_n2', '1F', 'roam', -4.2, 0, -15.4],
    ['wp_cy_n3', '1F', 'roam', 4.2, 0, -15.4],
    ['wp_cy_n4', '1F', 'roam', 12.0, 0, -15.6],
    ['wp_cy_ne', '1F', 'roam', 21.4, 0, -15.4],
    ['wp_cy_e1', '1F', 'roam', 21.2, 0, -10.0],
    ['wp_cy_e2', '1F', 'roam', 21.2, 0, -0.5],
    ['wp_cy_e3', '1F', 'roam', 21.2, 0, 10.6],
    ['wp_cy_se', '1F', 'roam', 21.4, 0, 16.6],
    ['wp_cy_s1', '1F', 'roam', 13.8, 0, 16.0],
    ['wp_cy_s2', '1F', 'roam', 4.2, 0, 15.4],
    ['wp_cy_s3', '1F', 'roam', -4.2, 0, 15.4],
    ['wp_cy_s4', '1F', 'roam', -13.8, 0, 16.0],
    ['wp_cy_sw', '1F', 'roam', -21.4, 0, 16.6],
    ['wp_cy_w1', '1F', 'roam', -21.2, 0, 10.4],
    ['wp_cy_w2', '1F', 'roam', -21.2, 0, 0.0],
    ['wp_cy_w3', '1F', 'roam', -21.2, 0, -10.2],
    ['wp_cy_nw_cut', '1F', 'approach', -11.4, 0, -9.2],
    ['wp_cy_ne_cut', '1F', 'approach', 7.4, 0, -10.4],
    ['wp_cy_w_man', '1F', 'approach', -14.2, 0, -0.2],
    ['wp_cy_e_load', '1F', 'approach', 14.2, 0, 4.2],
    ['wp_cy_sw_cut', '1F', 'approach', -7.4, 0, 10.6],
    ['wp_cy_se_cut', '1F', 'approach', 11.4, 0, 10.4],
    ['wp_cy_y_nw', '1F', 'anchor', -6.6, 0, -4.4],
    ['wp_cy_y_ne', '1F', 'anchor', 4.6, 0, -3.4],
    ['wp_cy_y_sw', '1F', 'anchor', -3.6, 0, 2.8],
    ['wp_cy_cat_c', '2F', 'anchor', 0.0, CAT_Y, 5.9],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(-4.0, 1.5, -15.4),
    initialSitePairIndex,
  });
}
