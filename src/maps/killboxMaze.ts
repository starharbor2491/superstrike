import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * KILLBOX FACTORY — Enclosed Industrial Tunnel & Branching Workshop Complex (48m x 38m)
 *
 * Inspired by Deadshot.io Factory/Refinery + Roblox TTK CQB corridor flow:
 *  - Compact 48m x 38m footprint carved into real 4.2m-4.8m wide roofed concrete/brick tunnels
 *    lined with overhead steel pipes, structural ceiling ribs, warm/cool practical light fixtures,
 *    and framed doorways — ZERO open parking lots or dead ends!
 *  - Continuous outer tunnel loop (North Pipe Tunnel -> East Turbine Gallery -> South Subway ->
 *    West Foundry Tunnel) branching every 10-14m into staggered connecting tunnels, 3 framed
 *    breachable soft-wall flank cuts, a shatterable glass security corridor, and a skylit
 *    Central Boiler Hall with twin vertical turbine cylinders & a 2F Steel Catwalk Overpass!
 */
export function buildKillboxMazeMap(
  scene: Scene,
  assetRegistry: TacticalAssetRegistry | undefined,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'killbox_maze', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0020;
  scene.fogColor = new Color3(0.32, 0.42, 0.54);

  // Bright industrial overcast daylight backdrop streaming into the central clerestory skylight
  b.addSkyBackdrop('#243850', '#5a7896', '#8ea8bf');

  // Tight 8-material PBR palette (all static walls, floors, ceilings, pipes & trusses merge into ~10 DC!)
  const floorConcrete = b.makeMaterial('kb_floor', 'concrete', '#6e7680', '#48505a', 0.80, 0.08, 3.6);
  const floorTunnel = b.makeMaterial('kb_floor_tun', 'asphalt', '#444b54', '#2e343c', 0.84, 0.08, 3.8);
  const wallConcrete = b.makeMaterial('kb_wall_conc', 'concrete', '#8c949e', '#5d656f', 0.82, 0.06, 2.2, true);
  const wallBrick = b.makeMaterial('kb_wall_brick', 'cinderblock', '#8a4c3e', '#583028', 0.86, 0.05, 2.1, true);
  const steelDark = b.makeMaterial('kb_steel_dark', 'metal_trim', '#2d343e', '#1a2028', 0.44, 0.68, 2.2, true);
  const steelPipe = b.makeMaterial('kb_steel_pipe', 'metal_trim', '#808b96', '#555f6b', 0.36, 0.78, 2.0, true);
  const hazardSteel = b.makeMaterial('kb_hazard', 'metal_trim', '#d48c1c', '#986012', 0.48, 0.46, 2.2);
  const ceilingSlab = b.makeMaterial('kb_ceil', 'concrete', '#3a414a', '#262c34', 0.88, 0.06, 2.8, true);
  const woodTimber = b.makeMaterial('kb_wood', 'wood_plank', '#7c5d40', '#523b26', 0.84, 0.05, 2.2);

  const glowAmber = b.makeFlatMaterial('kb_glow_amber', [1.0, 0.78, 0.44], 0.16, 0.04);
  glowAmber.emissiveColor = new Color3(1.0, 0.68, 0.28);
  const glowCyan = b.makeFlatMaterial('kb_glow_cyan', [0.56, 0.90, 1.0], 0.16, 0.04);
  glowCyan.emissiveColor = new Color3(0.34, 0.82, 1.0);
  const glowWhite = b.makeFlatMaterial('kb_glow_white', [0.96, 0.98, 1.0], 0.14, 0.04);
  glowWhite.emissiveColor = new Color3(0.92, 0.96, 1.0);

  const WALL_H = 5.4;
  const TUN_H = 3.8;
  const HALL_H = 6.2;
  const CAT_Y = 2.8;

  const addBlock = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    h = WALL_H,
    mat = wallConcrete,
  ): void => {
    b.addSolid(name, x0, 0, z0, x1, h, z1, mat, 'concrete', true, true);
    b.addDeco(`${name}_base`, x0 - 0.03, 0, z0 - 0.03, x1 + 0.03, 0.24, z1 + 0.03, steelDark, false);
    b.addDeco(`${name}_cap`, x0 - 0.04, h - 0.14, z0 - 0.04, x1 + 0.04, h + 0.04, z1 + 0.04, steelDark, false);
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

  const addTunnelArchRib = (name: string, x0: number, z0: number, x1: number, z1: number, ceilY: number): void => {
    b.addDeco(`${name}_top`, x0, ceilY - 0.22, z0, x1, ceilY, z1, steelDark, false);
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
  // 1. FLOOR SLAB & OUTER FACTORY PERIMETER WALLS (48m x 38m)
  // =========================================================================
  b.addSolid('kb_floor_main', -24.4, -0.4, -19.4, 24.4, 0.0, 19.4, floorConcrete, 'concrete', true, false);
  // Distinct darker industrial tunnel floor runners along outer loop
  b.addDeco('kb_fl_n', -23.8, 0.004, -18.8, 23.8, 0.012, -14.2, floorTunnel, false);
  b.addDeco('kb_fl_s', -23.8, 0.004, 14.2, 23.8, 0.012, 18.8, floorTunnel, false);
  b.addDeco('kb_fl_w', -23.8, 0.004, -14.2, -19.2, 0.012, 14.2, floorTunnel, false);
  b.addDeco('kb_fl_e', 19.2, 0.004, -14.2, 23.8, 0.012, 14.2, floorTunnel, false);
  // Subtle yellow industrial safety guide bands flanking the Central Boiler Hall thresholds
  b.addDeco('kb_line_n', -9.4, 0.006, -7.25, 9.4, 0.014, -7.05, hazardSteel, false);
  b.addDeco('kb_line_s', -9.4, 0.006, 7.05, 9.4, 0.014, 7.25, hazardSteel, false);

  addBlock('perim_n', -24.5, -19.5, 24.5, -19.0, WALL_H, wallConcrete);
  addBlock('perim_s', -24.5, 19.0, 24.5, 19.5, WALL_H, wallConcrete);
  addBlock('perim_w', -24.5, -19.0, -24.0, 19.0, WALL_H, wallBrick);
  addBlock('perim_e', 24.0, -19.0, 24.5, 19.0, WALL_H, wallBrick);

  // Offset tunnel baffle piers on outer perimeter walls (break 48m end-to-end snipe lines cleanly!)
  addBlock('kb_baffle_n', -1.8, -19.0, 1.8, -16.8, TUN_H, wallBrick);
  addBlock('kb_baffle_s', -1.8, 16.8, 1.8, 19.0, TUN_H, wallBrick);
  addBlock('kb_baffle_w1', -24.0, -8.4, -22.2, -6.4, TUN_H, wallConcrete);
  addBlock('kb_baffle_w2', -24.0, 9.2, -22.2, 11.2, TUN_H, wallConcrete);
  addBlock('kb_baffle_e1', 22.2, -11.2, 24.0, -9.2, TUN_H, wallConcrete);
  addBlock('kb_baffle_e2', 22.2, 6.4, 24.0, 8.4, TUN_H, wallConcrete);

  // =========================================================================
  // 2. SOLID FACTORY MASONRY BLOCKS CARVING THE BRANCHING TUNNEL NETWORK
  // =========================================================================
  // North-West outer blocks (split at z=-9.5..-6.5 by framed West Side Breach Cut)
  addBlock('blk_nw_out_n', -19.2, -14.2, -14.0, -9.5, WALL_H, wallBrick);
  addBlock('blk_nw_out_s', -19.2, -6.5, -14.0, 1.8, WALL_H, wallConcrete);
  // Inner West partition between NW Tunnel entry (z=-7.2..-2.8) and West Conveyor (z=1.8..6.2)
  addBlock('blk_w_mid', -14.0, -2.8, -9.6, 1.8, WALL_H, wallBrick);
  // North central blocks (split at x=-1.6..1.6 by framed North Breach Cut into Central Hall)
  addBlock('blk_n_mid_w', -9.6, -14.2, -1.6, -7.2, WALL_H, wallConcrete);
  addBlock('blk_n_mid_e', 1.6, -14.2, 9.6, -7.2, WALL_H, wallConcrete);
  // North-East outer block (separates East Gallery from NE Tunnel; East Conveyor runs z=-6.2..-1.8)
  addBlock('blk_ne_out', 14.0, -14.2, 19.2, -6.2, WALL_H, wallBrick);
  // East middle block (separates East Gallery from Central Hall; split at z=6.5..9.5 by East Breach Cut)
  addBlock('blk_e_mid', 9.6, -1.8, 19.2, 6.5, WALL_H, wallConcrete);
  addBlock('blk_se_out_s', 14.0, 9.5, 19.2, 14.2, WALL_H, wallBrick);
  addBlock('blk_se_corner', 9.6, 10.2, 14.0, 14.2, WALL_H, wallConcrete);
  // South-West solid block (separates West Tunnel, West Conveyor, SW Storage Tunnel & South Subway)
  addBlock('blk_sw_out', -19.2, 6.2, -9.6, 14.2, WALL_H, wallBrick);
  // South central blocks (split at x=-1.7..1.7 by Glass Security Airlock Corridor!)
  addBlock('blk_s_mid_w', -5.2, 7.2, -1.7, 14.2, WALL_H, wallConcrete);
  addBlock('blk_s_mid_e', 1.7, 7.2, 5.2, 14.2, WALL_H, wallConcrete);

  // =========================================================================
  // 3. TUNNEL ROOFS, SKYLIGHT CLERESTORY TRUSSES & OVERHEAD PRESSURIZED PIPES
  // =========================================================================
  // Continuous enclosed ceilings (y=3.8m) over EVERY tunnel & branch corridor!
  b.addSolid('roof_n_tun', -24.2, TUN_H, -19.2, 24.2, TUN_H + 0.32, -14.0, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_s_tun', -24.2, TUN_H, 14.0, 24.2, TUN_H + 0.32, 19.2, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_w_tun', -24.2, TUN_H, -14.0, -19.0, TUN_H + 0.32, 14.0, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_e_tun', 19.0, TUN_H, -14.0, 24.2, TUN_H + 0.32, 14.0, ceilingSlab, 'concrete', false, true);
  // Branch tunnel roofs (linking outer loop cleanly to the Central Skylit Boiler Hall)
  b.addSolid('roof_nw_br', -19.0, TUN_H, -14.0, -9.6, TUN_H + 0.32, -2.8, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_ne_br', 9.6, TUN_H, -14.0, 19.0, TUN_H + 0.32, -1.8, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_n_cut', -1.8, TUN_H, -14.0, 1.8, TUN_H + 0.32, -7.2, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_w_conv', -19.0, TUN_H, 1.8, -9.6, TUN_H + 0.32, 6.2, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_sw_br', -9.6, TUN_H, 7.2, -5.2, TUN_H + 0.32, 14.0, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_s_cut', -1.8, TUN_H, 7.2, 1.8, TUN_H + 0.32, 14.0, ceilingSlab, 'concrete', false, true);
  b.addSolid('roof_se_br', 5.2, TUN_H, 6.5, 19.0, TUN_H + 0.32, 14.0, ceilingSlab, 'concrete', false, true);

  // Structural steel ceiling ribs inside tunnels for rhythmic sense of speed while sprinting!
  for (const rx of [-18.0, -12.0, -6.0, 6.0, 12.0, 18.0]) {
    addTunnelArchRib(`rib_n_${rx}`, rx - 0.16, -19.0, rx + 0.16, -14.2, TUN_H);
    addTunnelArchRib(`rib_s_${rx}`, rx - 0.16, 14.2, rx + 0.16, 19.0, TUN_H);
  }
  for (const rz of [-12.0, -4.0, 4.0, 12.0]) {
    addTunnelArchRib(`rib_w_${rz}`, -24.0, rz - 0.16, -19.2, rz + 0.16, TUN_H);
    addTunnelArchRib(`rib_e_${rz}`, 19.2, rz - 0.16, 24.0, rz + 0.16, TUN_H);
  }

  // Overhead factory steel pipes running cleanly along tunnel ceilings (ZERO extra draw calls!)
  b.addCylinder({ name: 'pipe_n1', x: 0, y: 3.44, z: -18.55, height: 46.8, diameter: 0.28, rotZ: Math.PI * 0.5, mat: steelPipe, tessellation: 10 });
  b.addCylinder({ name: 'pipe_n2', x: 0, y: 3.44, z: -14.65, height: 46.8, diameter: 0.22, rotZ: Math.PI * 0.5, mat: hazardSteel, tessellation: 10 });
  b.addCylinder({ name: 'pipe_s1', x: 0, y: 3.44, z: 18.55, height: 46.8, diameter: 0.28, rotZ: Math.PI * 0.5, mat: steelPipe, tessellation: 10 });
  b.addCylinder({ name: 'pipe_s2', x: 0, y: 3.44, z: 14.65, height: 46.8, diameter: 0.22, rotZ: Math.PI * 0.5, mat: hazardSteel, tessellation: 10 });
  b.addCylinder({ name: 'pipe_w1', x: -23.55, y: 3.44, z: 0, height: 36.8, diameter: 0.26, rotX: Math.PI * 0.5, mat: steelPipe, tessellation: 10 });
  b.addCylinder({ name: 'pipe_e1', x: 23.55, y: 3.44, z: 0, height: 36.8, diameter: 0.26, rotX: Math.PI * 0.5, mat: steelPipe, tessellation: 10 });
  b.addCylinder({ name: 'pipe_wconv', x: -14.4, y: 3.46, z: 2.25, height: 9.6, diameter: 0.22, rotZ: Math.PI * 0.5, mat: hazardSteel, tessellation: 8 });
  b.addCylinder({ name: 'pipe_econv', x: 14.4, y: 3.46, z: -2.25, height: 9.6, diameter: 0.22, rotZ: Math.PI * 0.5, mat: hazardSteel, tessellation: 8 });

  // Central Boiler Hall raised clerestory steel truss beams (dramatic sunlit industrial roof frame!)
  b.addDeco('hall_parapet_n', -10.0, WALL_H, -7.6, 10.0, HALL_H, -7.2, steelDark, false);
  b.addDeco('hall_parapet_s', -10.0, WALL_H, 7.2, 10.0, HALL_H, 7.6, steelDark, false);
  b.addDeco('hall_parapet_w', -10.0, WALL_H, -7.2, -9.6, HALL_H, 7.2, steelDark, false);
  b.addDeco('hall_parapet_e', 9.6, WALL_H, -7.2, 10.0, HALL_H, 7.2, steelDark, false);
  for (const tx of [-6.4, -2.2, 2.2, 6.4]) {
    b.addDeco(`hall_truss_${tx}`, tx - 0.16, HALL_H - 0.36, -7.2, tx + 0.16, HALL_H, 7.2, steelDark, true);
  }
  b.addDeco('hall_truss_mid', -9.6, HALL_H - 0.30, -0.16, 9.6, HALL_H, 0.16, steelDark, false);

  // =========================================================================
  // 4. CENTRAL BOILER CORE & 2F STEEL CATWALK OVERPASS (ZERO BLOCKED DOORS)
  // =========================================================================
  // Twin vertical industrial steel boiler tanks on solid concrete plinth (breaks cross-hall sightlines!)
  b.addSolid('kb_boiler_base', -2.5, 0, -1.7, 2.5, 0.85, 1.7, wallConcrete, 'concrete');
  b.addDeco('kb_boiler_trim', -2.56, 0.72, -1.76, 2.56, 0.88, 1.76, hazardSteel, false);
  b.addCylinder({ name: 'kb_boiler_w', x: -1.15, y: 0.85, z: 0, height: 3.9, diameter: 1.95, mat: steelPipe, grounded: true, collider: true, castShadow: true, tessellation: 14, includeInNav: true });
  b.addCylinder({ name: 'kb_boiler_e', x: 1.15, y: 0.85, z: 0, height: 3.9, diameter: 1.95, mat: steelPipe, grounded: true, collider: true, castShadow: true, tessellation: 14, includeInNav: true });
  b.addCylinder({ name: 'kb_boiler_band_w', x: -1.15, y: 2.8, z: 0, height: 0.24, diameter: 2.08, mat: hazardSteel, tessellation: 14 });
  b.addCylinder({ name: 'kb_boiler_band_e', x: 1.15, y: 2.8, z: 0, height: 0.24, diameter: 2.08, mat: hazardSteel, tessellation: 14 });
  b.addCylinder({ name: 'kb_boiler_flue_w', x: -1.15, y: 4.75, z: 0, height: 1.45, diameter: 0.56, mat: steelDark, grounded: true, tessellation: 10 });
  b.addCylinder({ name: 'kb_boiler_flue_e', x: 1.15, y: 4.75, z: 0, height: 1.45, diameter: 0.56, mat: steelDark, grounded: true, tessellation: 10 });

  // 2F North Catwalk Overpass (y = 2.8m) spanning x=-3.6..+3.6, z=-7.2..-4.8 (2.56m underpass below!)
  b.addSolid('kb_cat_deck', -3.6, CAT_Y - 0.22, -7.2, 3.6, CAT_Y, -4.8, steelDark, 'thin_metal');
  b.addSolid('kb_cat_post_w', -3.6, 0, -5.2, -3.28, CAT_Y - 0.22, -4.8, steelDark, 'thin_metal');
  b.addSolid('kb_cat_post_e', 3.28, 0, -5.2, 3.6, CAT_Y - 0.22, -4.8, steelDark, 'thin_metal');
  // Low waist-high protective steel parapet along south edge of 2F catwalk (clean peek height!)
  b.addSolid('kb_cat_rail_w', -3.6, CAT_Y, -5.0, -1.2, CAT_Y + 0.96, -4.8, steelDark, 'thin_metal');
  b.addSolid('kb_cat_rail_e', 1.2, CAT_Y, -5.0, 3.6, CAT_Y + 0.96, -4.8, steelDark, 'thin_metal');
  b.addDeco('kb_cat_bar_mid', -1.2, CAT_Y + 0.92, -4.96, 1.2, CAT_Y + 1.00, -4.82, hazardSteel, false);

  b.addStaircase({
    name: 'kb_stair_cat_w',
    x0: -8.6,
    z0: -7.0,
    x1: -3.6,
    z1: -4.8,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '+x',
    treadMat: steelDark,
    railMat: hazardSteel,
    railSides: 'max',
  });
  b.addStaircase({
    name: 'kb_stair_cat_e',
    x0: 3.6,
    z0: -7.0,
    x1: 8.6,
    z1: -4.8,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '-x',
    treadMat: steelDark,
    railMat: hazardSteel,
    railSides: 'max',
  });

  // =========================================================================
  // 5. 3 FRAMED BREACHABLE SOFT WALLS, 2 GLASS AIRLOCK PANES & 8 VOXEL COVERS
  // =========================================================================
  // Soft Wall 1: North-Center Breach Cut (x=-1.6..1.6, z=-10.7, flush header 2.8..3.8)
  b.addSoftWall({ id: 'kb_soft_n_mid', position: new Vector3(0, 0, -10.7), width: 3.2, height: 2.8, yawRad: 0 });
  b.addSolid('kb_soft_n_hdr', -1.6, 2.8, -10.95, 1.6, TUN_H, -10.45, steelDark, 'thin_metal', false);

  // Soft Wall 2: West Side Breach Cut (z=-9.5..-6.5, x=-16.6, flush header 2.8..3.8)
  b.addSoftWall({ id: 'kb_soft_w_mid', position: new Vector3(-16.6, 0, -8.0), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('kb_soft_w_hdr', -16.85, 2.8, -9.5, -16.35, TUN_H, -6.5, steelDark, 'thin_metal', false);

  // Soft Wall 3: East Side Breach Cut (z=6.5..9.5, x=16.6, flush header 2.8..3.8)
  b.addSoftWall({ id: 'kb_soft_e_mid', position: new Vector3(16.6, 0, 8.0), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('kb_soft_e_hdr', 16.35, 2.8, 6.5, 16.85, TUN_H, 9.5, steelDark, 'thin_metal', false);

  // Shatterable Glass Security Airlock in South-Center Corridor (peek & smash through!)
  b.addGlassPartition({ id: 'kb_glass_s_mid', position: new Vector3(0, 1.4, 10.6), width: 3.4, height: 2.8, yawRad: 0, frameMat: steelDark, floorY: 0, ceilingY: TUN_H });
  b.addSolid('kb_glass_s_hdr', -1.7, 2.8, 10.45, 1.7, TUN_H, 10.75, steelDark, 'thin_metal', false);

  // 8 All-Material Destructible Voxel Covers tucked cleanly at corridor corners & hub angles
  b.addDestructibleConcrete({ id: 'kb_vox_n_w', x0: -9.8, y0: 0, z0: -16.8, x1: -7.6, y1: 1.38, z1: -16.3, material: wallConcrete });
  b.addDestructibleConcrete({ id: 'kb_vox_n_e', x0: 7.6, y0: 0, z0: -16.8, x1: 9.8, y1: 1.38, z1: -16.3, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'kb_vox_w_wood', x0: -22.2, y0: 0, z0: -0.6, x1: -20.2, y1: 1.48, z1: -0.16, materialKind: 'wood', material: woodTimber });
  b.addDestructibleMaterial({ id: 'kb_vox_e_brick', x0: 20.2, y0: 0, z0: -0.6, x1: 22.2, y1: 1.48, z1: -0.14, materialKind: 'brick', material: wallBrick });
  b.addDestructibleConcrete({ id: 'kb_vox_hall_w', x0: -6.4, y0: 0, z0: 0.2, x1: -5.9, y1: 1.36, z1: 2.6, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'kb_vox_hall_e', x0: 5.9, y0: 0, z0: -1.8, x1: 6.4, y1: 1.42, z1: 0.6, materialKind: 'metal', material: steelPipe });
  b.addDestructibleMaterial({ id: 'kb_vox_s_wood', x0: -12.6, y0: 0, z0: 16.2, x1: -10.4, y1: 1.48, z1: 16.64, materialKind: 'wood', material: woodTimber });
  b.addDestructibleConcrete({ id: 'kb_vox_s_e', x0: 10.4, y0: 0, z0: 16.2, x1: 12.6, y1: 1.38, z1: 16.7, material: wallConcrete });

  // =========================================================================
  // 6. TACTICAL COVER PROPS TUCKED INTO ALCOVES & JUNCTION ANGLES
  // =========================================================================
  b.addSketchfabPalletCrates('kb_cr_nw', -20.4, 0, -17.4, 0.2);
  b.addSketchfabOilDrum('kb_dr_n_e', 15.8, 0, -17.6, 0.4);
  b.addEditedJerseyBarrier('kb_jb_w_s', new Vector3(-20.4, 0, 14.8), 0.35);
  b.addSketchfabSandbags('kb_sb_w_conv', -14.6, 0, 5.2, 0.15);
  b.addSketchfabSandbags('kb_sb_e_conv', 14.6, 0, -5.2, -0.15);
  b.addSketchfabPalletCrates('kb_cr_hall_s', 0.0, 0, 4.4, 0.12);
  b.addSketchfabOilDrum('kb_dr_hall_nw', -5.2, 0, -3.2, 0.3);
  b.addSketchfabOilDrum('kb_dr_hall_se', 4.8, 0, 4.6, 0.5);
  b.addEditedJerseyBarrier('kb_jb_se', new Vector3(20.6, 0, 14.8), -0.38);
  b.addSketchfabPalletCrates('kb_cr_ne', 21.8, 0, -16.8, -0.25);
  b.addSketchfabServerRack('kb_srv_nw', -13.3, 0, -11.4, Math.PI * 0.5);
  b.addSketchfabServerRack('kb_srv_ne', 13.3, 0, -11.4, -Math.PI * 0.5);

  // =========================================================================
  // 7. 8 DYNAMIC HAVOK CLUTTER PROPS (GROUNDED ON FLOOR & DESKS)
  // =========================================================================
  b.addClutter('kb_ext_n', 'extinguisher', new Vector3(-4.2, 0, -18.2), 0.2);
  b.addClutter('kb_ext_hall', 'extinguisher', new Vector3(-2.9, 0, 0.0), 0.5);
  b.addClutter('kb_ext_s', 'extinguisher', new Vector3(4.2, 0, 18.2), -0.2);

  b.addTacticalDeskOrTable('kb_desk_w', -18.4, 0, 2.3, -17.0, 0.78, 3.0, woodTimber, steelDark);
  b.addClutter('kb_mon_w', 'monitor', new Vector3(-17.7, 0.78, 2.65), 0);
  b.addClutter('kb_chair_w', 'office_chair', new Vector3(-17.7, 0, 3.6), Math.PI);

  b.addClutter('kb_crate_n', 'crate', new Vector3(4.6, 0, -15.2), 0.25);
  b.addClutter('kb_crate_hall', 'crate', new Vector3(3.6, 0, -3.2), -0.2);
  b.addClutter('kb_crate_s', 'crate', new Vector3(-6.4, 0, 17.6), 0.35);

  // =========================================================================
  // 8. 4 FLUSH ARCHITECTURAL WALL SIGNS (CLEAR SIGHTLINES, 2CM OFF SOLID WALLS)
  // =========================================================================
  b.addWallSign({ name: 'kb_sign_hall_n', x: 0.0, y: 4.55, z: -7.18, yawRad: 0, title: 'BOILER HALL', subtitle: 'CENTRAL HUB · 2F CATWALK', width: 3.4, height: 0.74, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'kb_sign_hall_s', x: 0.0, y: 4.55, z: 7.18, yawRad: Math.PI, title: 'SOUTH AIRLOCK', subtitle: 'SUBWAY TUNNEL ACCESS', width: 3.4, height: 0.74, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'kb_sign_w_tun', x: -23.98, y: 2.95, z: 4.0, yawRad: Math.PI * 0.5, title: 'WEST FOUNDRY', subtitle: 'CONVEYOR BRANCH', width: 3.0, height: 0.66, accentHex: '#ef4444' });
  b.addWallSign({ name: 'kb_sign_e_tun', x: 23.98, y: 2.95, z: -4.0, yawRad: -Math.PI * 0.5, title: 'TURBINE GALLERY', subtitle: 'PIPE BRANCH', width: 3.0, height: 0.66, accentHex: '#38bdf8' });

  // =========================================================================
  // 9. PRACTICAL TUNNEL & SKYLIGHT LIGHTING (3 SHOOTABLE + WARM/COOL CONTRAST)
  // =========================================================================
  addCeilingLightBar('kb_l_n_w', -11.5, TUN_H, -16.6, true, [1.0, 0.86, 0.66], 2.5, 16.0, true);
  addCeilingLightBar('kb_l_s_c', 0.0, TUN_H, 16.2, true, [0.80, 0.94, 1.0], 2.5, 16.0, true);
  addCeilingLightBar('kb_l_w_conv', -14.4, TUN_H, 4.0, true, [0.80, 0.94, 1.0], 2.4, 15.0, true);

  addCeilingLightBar('kb_l_n_e', 11.5, TUN_H, -16.6, true, [1.0, 0.86, 0.66], 2.3, 16.0, false);
  addCeilingLightBar('kb_l_s_w', -11.5, TUN_H, 16.6, true, [0.82, 0.94, 1.0], 2.3, 16.0, false);
  addCeilingLightBar('kb_l_w_mid', -21.6, TUN_H, -2.0, false, [1.0, 0.88, 0.70], 2.3, 16.0, false);
  addCeilingLightBar('kb_l_e_mid', 21.6, TUN_H, 2.0, false, [0.82, 0.94, 1.0], 2.3, 16.0, false);
  addCeilingLightBar('kb_l_e_conv', 14.4, TUN_H, -4.0, true, [1.0, 0.88, 0.70], 2.2, 14.0, false);
  addCeilingLightBar('kb_l_nw_br', -11.8, TUN_H, -10.5, false, [0.84, 0.95, 1.0], 2.1, 13.0, false);
  addCeilingLightBar('kb_l_se_br', 7.4, TUN_H, 10.6, false, [1.0, 0.88, 0.70], 2.1, 13.0, false);

  // Crisp clerestory daylight fill in Central Boiler Hall
  b.addRoomLight({ id: 'kb_hall_sky_w', position: new Vector3(-4.0, 5.2, 0.5), color: [0.94, 0.97, 1.0], intensity: 2.8, range: 22.0, shootableFixture: false });
  b.addRoomLight({ id: 'kb_hall_sky_e', position: new Vector3(4.0, 5.2, -0.5), color: [1.0, 0.95, 0.88], intensity: 2.8, range: 22.0, shootableFixture: false });

  // =========================================================================
  // 10. 4 FLUSH WALL CCTVS, ACOUSTIC ROOMS, 16 SPAWNS & 28 TUNNEL WAYPOINTS
  // =========================================================================
  addWallCctv('kb_cam_n', 'CAM 01 NORTH PIPE TUNNEL', -19.0, 3.3, -18.8, 'z', 1, new Vector3(-6.0, 1.2, -16.4));
  addWallCctv('kb_cam_hall', 'CAM 02 BOILER HALL', -9.6, 4.2, 5.6, 'x', 1, new Vector3(0.0, 1.4, 0.0));
  addWallCctv('kb_cam_e', 'CAM 03 TURBINE GALLERY', 24.0, 3.3, 12.0, 'x', -1, new Vector3(21.4, 1.2, 0.0));
  addWallCctv('kb_cam_s', 'CAM 04 SOUTH SUBWAY', 18.0, 3.3, 19.0, 'z', -1, new Vector3(4.0, 1.2, 16.4));

  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['kb_catwalk_2f', '2F BOILER CATWALK', '2F', -4.2, 2.5, -7.2, 4.2, HALL_H, -4.6],
    ['kb_hall', 'CENTRAL BOILER HALL', '1F', -9.6, 0, -7.2, 9.6, HALL_H, 7.2],
    ['kb_n_tun', 'NORTH PIPE TUNNEL', '1F', -24.0, 0, -19.0, 24.0, TUN_H, -14.2],
    ['kb_s_tun', 'SOUTH SUBWAY TUNNEL', '1F', -24.0, 0, 14.2, 24.0, TUN_H, 19.0],
    ['kb_w_tun', 'WEST FOUNDRY TUNNEL', '1F', -24.0, 0, -14.2, -19.2, TUN_H, 14.2],
    ['kb_e_tun', 'EAST TURBINE GALLERY', '1F', 19.2, 0, -14.2, 24.0, TUN_H, 14.2],
    ['kb_nw_br', 'NW MAINTENANCE TUNNEL', '1F', -14.0, 0, -14.2, -9.6, TUN_H, -2.8],
    ['kb_w_conv', 'WEST CONVEYOR TUNNEL', '1F', -19.2, 0, 1.8, -9.6, TUN_H, 6.2],
    ['kb_e_conv', 'EAST CONVEYOR TUNNEL', '1F', 9.6, 0, -14.2, 19.2, TUN_H, -1.8],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: floor === '2F' ? 'metal' : 'concrete' });
  }

  const portals: Array<[string, string, string, [number, number, number]]> = [
    ['p_n_w', 'kb_n_tun', 'kb_w_tun', [-21.6, 1.5, -14.2]],
    ['p_n_e', 'kb_n_tun', 'kb_e_tun', [21.6, 1.5, -14.2]],
    ['p_s_w', 'kb_s_tun', 'kb_w_tun', [-21.6, 1.5, 14.2]],
    ['p_s_e', 'kb_s_tun', 'kb_e_tun', [21.6, 1.5, 14.2]],
    ['p_n_nw', 'kb_n_tun', 'kb_nw_br', [-11.8, 1.5, -14.2]],
    ['p_nw_hall', 'kb_nw_br', 'kb_hall', [-9.6, 1.5, -5.0]],
    ['p_w_conv', 'kb_w_tun', 'kb_w_conv', [-19.2, 1.5, 4.0]],
    ['p_wconv_hall', 'kb_w_conv', 'kb_hall', [-9.6, 1.5, 4.0]],
    ['p_n_ne', 'kb_n_tun', 'kb_e_conv', [11.8, 1.5, -14.2]],
    ['p_e_conv', 'kb_e_tun', 'kb_e_conv', [19.2, 1.5, -4.0]],
    ['p_econv_hall', 'kb_e_conv', 'kb_hall', [9.6, 1.5, -4.0]],
    ['p_s_sw', 'kb_s_tun', 'kb_hall', [-7.4, 1.5, 10.6]],
    ['p_s_se', 'kb_s_tun', 'kb_hall', [7.4, 1.5, 10.6]],
    ['p_hall_cat', 'kb_hall', 'kb_catwalk_2f', [0.0, 2.8, -5.8]],
  ];
  for (const [id, roomA, roomB, pos] of portals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  // 16 verified corridor/alcove spawn points (all strictly clear of walls, boilers, stairs & props!)
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'kb_sp_atk_nw', label: 'NW PIPE JUNCTION', team: 'attacker', position: new Vector3(-21.6, 0.02, -15.4), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_n_w', label: 'NORTH TUNNEL W', team: 'attacker', position: new Vector3(-13.8, 0.02, -16.6), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_w_n', label: 'WEST FOUNDRY N', team: 'attacker', position: new Vector3(-21.2, 0.02, -11.2), yawRad: Math.PI },
    { id: 'kb_sp_atk_w_mid', label: 'WEST FOUNDRY S', team: 'attacker', position: new Vector3(-21.2, 0.02, 5.4), yawRad: 0 },
    { id: 'kb_sp_atk_sw', label: 'SW SUBWAY TURN', team: 'attacker', position: new Vector3(-21.6, 0.02, 17.0), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_s_w', label: 'SOUTH SUBWAY W', team: 'attacker', position: new Vector3(-15.5, 0.02, 16.4), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_nw_br', label: 'NW MAINTENANCE', team: 'attacker', position: new Vector3(-11.4, 0.02, -8.2), yawRad: Math.PI },
    { id: 'kb_sp_atk_sw_br', label: 'SW STORAGE CUT', team: 'attacker', position: new Vector3(-7.4, 0.02, 11.4), yawRad: 0 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'kb_sp_def_ne', label: 'NE VALVE BAY', team: 'defender', position: new Vector3(21.6, 0.02, -15.2), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_n_e', label: 'NORTH TUNNEL E', team: 'defender', position: new Vector3(13.8, 0.02, -16.6), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_e_n', label: 'TURBINE GALLERY N', team: 'defender', position: new Vector3(21.2, 0.02, -5.8), yawRad: Math.PI },
    { id: 'kb_sp_def_e_s', label: 'TURBINE GALLERY S', team: 'defender', position: new Vector3(21.2, 0.02, 10.8), yawRad: 0 },
    { id: 'kb_sp_def_se', label: 'SE SUBWAY TURN', team: 'defender', position: new Vector3(21.6, 0.02, 17.0), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_s_e', label: 'SOUTH SUBWAY E', team: 'defender', position: new Vector3(15.5, 0.02, 16.4), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_se_br', label: 'SE VALVE CUT', team: 'defender', position: new Vector3(7.4, 0.02, 11.4), yawRad: 0 },
    { id: 'kb_sp_def_cat', label: '2F BOILER CATWALK', team: 'defender', position: new Vector3(0.0, CAT_Y + 0.02, -5.9), yawRad: Math.PI },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-21.6, 0.14, -15.4), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(21.6, 0.14, 16.6), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(-7.4, 0.14, 16.6), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'kb_circuit_core',
      label: 'Boiler Hall & Pipe Tunnels',
      floorLabel: '1F',
      siteA: { callout: '1F CENTRAL BOILER HALL', floor: '1F', center: new Vector3(0.0, 0, -3.2), radiusM: 3.0 },
      siteB: { callout: '1F EAST CONVEYOR', floor: '1F', center: new Vector3(14.0, 0, -4.0), radiusM: 2.8 },
      defenderSpawns,
    },
    false,
  );

  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_kb_nw', '1F', 'roam', -21.4, 0, -15.6],
    ['wp_kb_n1', '1F', 'roam', -12.0, 0, -15.6],
    ['wp_kb_n2', '1F', 'roam', -4.2, 0, -15.4],
    ['wp_kb_n3', '1F', 'roam', 4.2, 0, -15.4],
    ['wp_kb_n4', '1F', 'roam', 12.0, 0, -15.6],
    ['wp_kb_ne', '1F', 'roam', 21.4, 0, -15.6],
    ['wp_kb_e1', '1F', 'roam', 21.4, 0, -5.0],
    ['wp_kb_e2', '1F', 'roam', 21.4, 0, 3.2],
    ['wp_kb_e3', '1F', 'roam', 21.4, 0, 11.4],
    ['wp_kb_se', '1F', 'roam', 21.4, 0, 16.6],
    ['wp_kb_s1', '1F', 'roam', 13.8, 0, 16.2],
    ['wp_kb_s2', '1F', 'roam', 4.2, 0, 15.4],
    ['wp_kb_s3', '1F', 'roam', -4.2, 0, 15.4],
    ['wp_kb_s4', '1F', 'roam', -13.8, 0, 16.2],
    ['wp_kb_sw', '1F', 'roam', -21.4, 0, 16.6],
    ['wp_kb_w1', '1F', 'roam', -21.4, 0, 4.5],
    ['wp_kb_w2', '1F', 'roam', -21.4, 0, -3.5],
    ['wp_kb_w3', '1F', 'roam', -21.4, 0, -11.4],
    ['wp_kb_nw_br', '1F', 'approach', -11.4, 0, -9.2],
    ['wp_kb_nw_ent', '1F', 'approach', -10.8, 0, -4.6],
    ['wp_kb_w_conv', '1F', 'approach', -14.2, 0, 3.6],
    ['wp_kb_ne_br', '1F', 'approach', 11.4, 0, -9.2],
    ['wp_kb_e_conv', '1F', 'approach', 14.2, 0, -3.6],
    ['wp_kb_sw_br', '1F', 'approach', -7.4, 0, 10.6],
    ['wp_kb_se_br', '1F', 'approach', 7.4, 0, 10.6],
    ['wp_kb_hall_nw', '1F', 'anchor', -4.8, 0, -2.6],
    ['wp_kb_hall_se', '1F', 'anchor', 4.8, 0, 2.8],
    ['wp_kb_cat_c', '2F', 'anchor', 0.0, CAT_Y, -5.9],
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
