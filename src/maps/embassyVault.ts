import type { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { TacticalMapWorld } from './mapTypes';

/**
 * MAP 2: EMBASSY VAULT (Bank / Consulate inspired)
 * 3 Complete Floors: B1 Underground Treasury (Y = -3.2m), 1F Grand Skylit Atrium (Y = 0.0m), 2F Consul Offices (Y = +3.2m).
 * - 2 Selectable Bomb Site Pairs:
 *   1) 2F Consul Office (A) & 2F Meeting Room (B)
 *   2) B1 Main Vault (A) & B1 Server Room (B)
 * - Grand double-height Skylit Marble Atrium + Shatterable Glass Executive Partitions
 * - 3 Safe Exterior Spawns (South Fountain, East Security Gate, West Plaza), 3 Rappel Walls, 4 Drone Vents, 3 Vault Hatches, 6 CCTVs, 20 Callouts
 */
export function buildEmbassyVaultMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'embassy_vault', assetRegistry);

  // Neoclassical diplomatic architectural PBR palette (satin/matte roughness bands to eliminate crosshair-washing glare!)
  const plazaMat = b.makeMaterial('plaza', 'marble_tile', '#92969c', '#6a6f78', 0.80, 0.04, 10);
  const limestoneMat = b.makeMaterial('limestone', 'limestone', '#cfc8ba', '#9c9484', 0.84, 0.03, 3, true);
  const marbleFloorMat = b.makeMaterial('marble', 'marble_tile', '#d2cec4', '#9e998e', 0.64, 0.04, 6);
  const walnutMat = b.makeMaterial('walnut', 'wood_plank', '#5e3d28', '#3c2516', 0.64, 0.05, 3);
  const carpetMat = b.makeMaterial('carpet', 'carpet', '#2b3e52', '#1d2b3a', 0.92, 0.0, 5);
  const vaultSteelMat = b.makeMaterial('vault_steel', 'cinderblock', '#4d545e', '#2f343c', 0.74, 0.34, 3);
  const darkMetalMat = b.makeMaterial('dark_metal', 'metal_trim', '#222730', '#14181e', 0.64, 0.42, 2, true);
  const goldTrimMat = b.makeFlatMaterial('gold_trim', [0.76, 0.61, 0.26], 0.54, 0.52);
  const waterMat = b.makeFlatMaterial('fountain_water', [0.18, 0.46, 0.62], 0.24, 0.14);
  const hedgeMat = b.makeMaterial('hedge', 'grass', '#2d4b2a', '#1b3119', 0.90, 0.0, 4, true);
  const extGlassMat = b.makeFlatMaterial('ext_win_glass', [0.16, 0.25, 0.35], 0.34, 0.28);

  b.addSkyBackdrop('#2b4b7a', '#93b1d4', '#cad8e6');

  // =========================================================================
  // 1. DIPLOMATIC PLAZA GROUNDS & ANTI-SPAWN-PEEK SECURITY BOOTHS
  // =========================================================================
  // Building footprint: X[-13..13], Z[-10..10]
  b.addSolid('plaza_n', -27, -0.30, -24, 27, 0.0, -10.0, plazaMat, 'concrete');
  b.addSolid('plaza_s', -27, -0.30, 10.0, 27, 0.0, 24, plazaMat, 'concrete');
  b.addSolid('plaza_w', -27, -0.30, -10.0, -13.0, 0.0, 10.0, plazaMat, 'concrete');
  b.addSolid('plaza_e', 13.0, -0.30, -10.0, 27, 0.0, 10.0, plazaMat, 'concrete');

  // Granite perimeter boundary walls with carved stone coping & diplomatic streetlamp bollards
  b.addSolid('perim_n', -27, 0, -24.3, 27, 2.8, -24.0, limestoneMat);
  b.addSolid('perim_s', -27, 0, 24.0, 27, 2.8, 24.3, limestoneMat);
  b.addSolid('perim_w', -27.3, 0, -24.0, -27.0, 2.8, 24.0, limestoneMat);
  b.addSolid('perim_e', 27.0, 0, -24.0, 27.3, 2.8, 24.0, limestoneMat);
  b.addDeco('perim_cap_w', -27.42, 2.8, -24.0, -26.88, 2.96, 24.0, goldTrimMat);
  b.addDeco('perim_cap_e', 26.88, 2.8, -24.0, 27.42, 2.96, 24.0, goldTrimMat);

  // Anti-spawn-peek cover at South Fountain Spawn (0, 0, 22.8): Open Blender-sculpted European Octagonal Marble & Bronze Fountain
  // centered at Z = 16.4 so its carved central pedestal & bowls block 100% of 1F South atrium doors while exposing the ENTIRE grand 2-story Embassy portico!
  b.addNeoclassicalFountainMonument('ev_fountain_monument', 0.0, 0.0, 16.4, limestoneMat, goldTrimMat, waterMat);
  // Anti-spawn-peek cover at East Security Gate Spawn (+22.5, 0, 0): Armored Security Checkpoint
  b.addSolid('east_sec_booth', 18.6, 0.0, -7.2, 20.0, 3.60, 7.2, limestoneMat);
  b.addDeco('east_sec_roof', 18.2, 3.60, -7.5, 20.4, 3.86, 7.5, darkMetalMat);
  // Anti-spawn-peek cover at West Courtyard Plaza Spawn (-22.5, 0, 0): Marble Colonnade Screen
  b.addSolid('west_colon_screen', -20.0, 0.0, -7.2, -18.6, 3.60, 7.2, limestoneMat);

  // Sculpted Limestone & Brass Diplomatic Boxwood Planters + Ceremonial Flagpoles + Security Bollards
  b.addBoxwoodPlanter('ev_plaza_planter_w', -6.8, 0.0, 11.4, -4.6, 12.3, limestoneMat, goldTrimMat, hedgeMat);
  b.addBoxwoodPlanter('ev_plaza_planter_e', 4.6, 0.0, 11.4, 6.8, 12.3, limestoneMat, goldTrimMat, hedgeMat);
  b.addBoxwoodPlanter('ev_plaza_planter_fw', -12.2, 0.0, 11.4, -10.2, 12.3, limestoneMat, goldTrimMat, hedgeMat);
  b.addBoxwoodPlanter('ev_plaza_planter_fe', 10.2, 0.0, 11.4, 12.2, 12.3, limestoneMat, goldTrimMat, hedgeMat);
  b.addBoxwoodPlanter('ev_plaza_approach_sw', -14.2, 0.0, 15.4, -10.4, 16.8, limestoneMat, goldTrimMat, hedgeMat);
  b.addBoxwoodPlanter('ev_plaza_approach_se', 10.4, 0.0, 15.4, 14.2, 16.8, limestoneMat, goldTrimMat, hedgeMat);
  for (const bx of [-9.4, -8.4, 8.4, 9.4]) {
    b.addDeco(`ev_bollard_${bx}`, bx - 0.14, 0.0, 16.26, bx + 0.14, 0.92, 16.54, darkMetalMat);
    b.addDeco(`ev_bollard_cap_${bx}`, bx - 0.16, 0.92, 16.24, bx + 0.16, 0.98, 16.56, goldTrimMat);
  }
  for (const fx of [-11.6, 11.6]) {
    b.addDeco(`ev_flag_base_${fx}`, fx - 0.35, 0.0, 13.05, fx + 0.35, 0.42, 13.75, limestoneMat);
    b.addDeco(`ev_flag_pole_${fx}`, fx - 0.04, 0.42, 13.36, fx + 0.04, 5.8, 13.44, darkMetalMat);
    b.addDeco(`ev_flag_fin_${fx}`, fx - 0.08, 5.8, 13.32, fx + 0.08, 5.98, 13.48, goldTrimMat);
    b.addDeco(`ev_flag_ban_${fx}`, fx + 0.04, 4.55, 13.38, fx + 1.15, 5.65, 13.43, carpetMat);
  }
  b.addEditedJerseyBarrier('ev_jb_n1', new Vector3(0.0, 0, -14.2), 0);
  b.addEditedJerseyBarrier('ev_jb_e1', new Vector3(15.6, 0, 3.5), Math.PI * 0.5);
  b.addEditedJerseyBarrier('ev_jb_w1', new Vector3(-15.6, 0, -3.5), Math.PI * 0.5);

  // =========================================================================
  // 2. B1 UNDERGROUND TREASURY (Y = -3.20..-0.24): MAIN VAULT (A) & SERVER ROOM (B)
  // =========================================================================
  b.addSolid('b1_floor', -13.0, -3.50, -10.0, 13.0, -3.20, 10.0, vaultSteelMat);
  b.addSolid('b1_wall_n', -13.24, -3.20, -10.24, 13.24, -0.24, -10.0, vaultSteelMat);
  b.addSolid('b1_wall_s', -13.24, -3.20, 10.0, 13.24, -0.24, 10.24, vaultSteelMat);
  b.addSolid('b1_wall_w', -13.24, -3.20, -10.0, -13.0, -0.24, 10.0, vaultSteelMat);
  b.addSolid('b1_wall_e', 13.0, -3.20, -10.0, 13.24, -0.24, 10.0, vaultSteelMat);

  // B1 Divider between Main Vault (X[-13..0], Z[-10..0]) & Server Room (X[0..13], Z[-10..0])
  b.addSolid('b1_div_n', -0.14, -3.20, -10.0, 0.14, -0.24, -7.8, vaultSteelMat);
  b.addSoftWall({
    id: 'ev_b1_vault_server_n',
    position: new Vector3(0.0, -3.20, -6.6),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 2.94,
    roomA: 'ev_b1_vault',
    roomB: 'ev_b1_server',
  });
  b.addSolid('b1_div_m', -0.14, -3.20, -5.4, 0.14, -0.24, -4.2, vaultSteelMat);
  b.addSoftWall({
    id: 'ev_b1_vault_server_s',
    position: new Vector3(0.0, -3.20, -3.0),
    yawRad: Math.PI * 0.5,
    width: 2.4,
    height: 2.94,
    roomA: 'ev_b1_vault',
    roomB: 'ev_b1_server',
  });
  b.addSolid('b1_div_s', -0.14, -3.20, -1.8, 0.14, -0.24, 0.0, vaultSteelMat);

  // B1 Corridor Wall Z = 0.0 separating Vault/Server from B1 Security Tunnel (Z[0..10])
  b.addSolid('b1_cor_w', -13.0, -3.20, -0.14, -8.2, -0.24, 0.14, vaultSteelMat);
  b.addSolid('b1_cor_w_top', -8.2, -0.95, -0.14, -6.0, -0.24, 0.14, vaultSteelMat);
  b.addSolid('b1_cor_m1', -6.0, -3.20, -0.14, -1.2, -0.24, 0.14, vaultSteelMat);
  b.addSoftWall({
    id: 'ev_b1_tunnel_breach',
    position: new Vector3(0.0, -3.20, 0.0),
    yawRad: 0,
    width: 2.4,
    height: 2.94,
    roomA: 'ev_b1_server',
    roomB: 'ev_b1_tunnel',
  });
  b.addSolid('b1_cor_m2', 1.2, -3.20, -0.14, 6.0, -0.24, 0.14, vaultSteelMat);
  b.addSolid('b1_cor_e_top', 6.0, -0.95, -0.14, 8.2, -0.24, 0.14, vaultSteelMat);
  b.addSolid('b1_cor_e', 8.2, -3.20, -0.14, 13.0, -0.24, 0.14, vaultSteelMat);

  // B1 Vault Centerpiece: Circular Steel Bank Vault Blast Door + Safety Deposit Wall + High-Metalness Gold Bullion Pallet!
  b.addBankVaultDoor('ev_b1_vault_blast_door', -6.8, -3.20, -10.0, '+z', darkMetalMat, goldTrimMat);
  b.addGoldBullionPallet('b1_vault_bullion', -7.4, -3.20, -5.5, walnutMat, goldTrimMat, darkMetalMat);
  b.addTacticalDeskOrTable('b1_vault_sec_desk', -3.8, -3.20, -2.0, -1.8, -2.30, -1.0, walnutMat, darkMetalMat, 'z');
  b.addAreaRug('ev_b1_vault_mat', -6.6, -3.20, -4.2, -2.4, -2.2, '#292e36', '#a88c42');
  // Overhead reinforced steel vault ceiling I-beams
  b.addDeco('b1_vault_beam_1', -12.8, -0.48, -7.2, -0.2, -0.24, -6.9, darkMetalMat);
  b.addDeco('b1_vault_beam_2', -12.8, -0.48, -3.2, -0.2, -0.24, -2.9, darkMetalMat);
  b.addStaticSketchfabProp('prop_monitor', new Vector3(-2.8, -2.30, -1.5), Math.PI);
  b.addStaticSketchfabProp('prop_office_chair', new Vector3(-2.8, -3.20, -2.7), 2.8);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-10.0, -3.20, -7.0), 0.2);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-1.4, -3.20, -8.8), -0.25);
  b.addStaticSketchfabProp('prop_extinguisher', new Vector3(-0.6, -3.20, -4.8), 0);

  b.addSolid('b1_server_rack_1', 3.4, -3.20, -7.8, 4.4, -1.05, -4.4, darkMetalMat, 'thin_metal');
  b.addSolid('b1_server_rack_2', 8.2, -3.20, -7.8, 9.2, -1.05, -4.4, darkMetalMat, 'thin_metal');
  b.addVaultCover('b1_tunnel_bar', -2.4, -3.20, 4.4, 2.4, -2.22, 5.2, darkMetalMat, 'z', 'thin_metal');

  // Two Walkable B1 -> 1F Staircases (West & East Vault Stairs rising +Z)
  b.addStaircase({
    name: 'ev_b1_stairs_w',
    x0: -12.6,
    z0: 1.4,
    x1: -10.0,
    z1: 8.2,
    yLow: -3.20,
    yHigh: 0.0,
    riseAxis: '+z',
    treadMat: vaultSteelMat,
    railMat: darkMetalMat,
    surface: 'concrete',
  });
  b.addStaircase({
    name: 'ev_b1_stairs_e',
    x0: 10.0,
    z0: 1.4,
    x1: 12.6,
    z1: 8.2,
    yLow: -3.20,
    yHigh: 0.0,
    riseAxis: '+z',
    treadMat: vaultSteelMat,
    railMat: darkMetalMat,
    surface: 'concrete',
  });

  // =========================================================================
  // 3. 1F MARBLE FLOOR SLAB (Y = -0.24..0.00) WITH STAIR & 3 VAULT HATCH CUTOUTS
  // =========================================================================
  b.addSolid('f1_slab_w_n', -13.0, -0.24, -10.0, -10.0, 0.0, 1.4, marbleFloorMat);
  b.addSolid('f1_slab_w_s', -13.0, -0.24, 8.2, -10.0, 0.0, 10.0, marbleFloorMat);
  b.addSolid('f1_slab_e_n', 10.0, -0.24, -10.0, 13.0, 0.0, 1.4, marbleFloorMat);
  b.addSolid('f1_slab_e_s', 10.0, -0.24, 8.2, 13.0, 0.0, 10.0, marbleFloorMat);

  // 3 Vault Hatches along Z = -5.0: West (-7.2), Atrium-Vault (-2.4, clear of B1 X=0 divider!), East (+7.2) -> cutouts width 1.28m
  b.addSolid('f1_slab_c_n', -10.0, -0.24, -10.0, 10.0, 0.0, -5.64, marbleFloorMat);
  b.addSolid('f1_slab_c_s', -10.0, -0.24, -4.36, 10.0, 0.0, 10.0, marbleFloorMat);
  b.addSolid('f1_slab_hb1', -10.0, -0.24, -5.64, -7.84, 0.0, -4.36, marbleFloorMat);
  b.addSolid('f1_slab_hb2', -6.56, -0.24, -5.64, -3.04, 0.0, -4.36, marbleFloorMat);
  b.addSolid('f1_slab_hb3', -1.76, -0.24, -5.64, 6.56, 0.0, -4.36, marbleFloorMat);
  b.addSolid('f1_slab_hb4', 7.84, -0.24, -5.64, 10.0, 0.0, -4.36, marbleFloorMat);

  b.addCeilingHatch({
    id: 'ev_hatch_visa_vault',
    position: new Vector3(-7.2, 0.0, -5.0),
    roomUpper: 'ev_1f_visa',
    roomLower: 'ev_b1_vault',
  });
  b.addCeilingHatch({
    id: 'ev_hatch_atrium_vault',
    position: new Vector3(-2.4, 0.0, -5.0),
    roomUpper: 'ev_1f_atrium',
    roomLower: 'ev_b1_vault',
  });
  b.addCeilingHatch({
    id: 'ev_hatch_tellers_server',
    position: new Vector3(7.2, 0.0, -5.0),
    roomUpper: 'ev_1f_tellers',
    roomLower: 'ev_b1_server',
  });

  // =========================================================================
  // 4. 1F EXTERIOR LIMESTONE SHELL, SKYLIT ATRIUM & SHATTERABLE GLASS OFFICES
  // =========================================================================
  // South Grand Entrance (Z = 10.0..10.24): Double Barricaded Doors at X = -2.2 and X = +2.2 + Drone Vent at X=-8.5
  b.addWallWithDroneVent({
    name: 'ev_south_1f_w',
    x0: -13.24,
    z0: 10.0,
    x1: -2.84,
    z1: 10.24,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 4.5,
    mat: limestoneMat,
    trimMat: darkMetalMat,
    roomExt: 'ev_ext_south',
    roomInt: 'ev_1f_press',
    extNormal: new Vector3(0, 0, 1),
  });
  b.addSolid('f1_s_d1_top', -2.84, 2.16, 10.0, -1.56, 2.96, 10.24, limestoneMat);
  b.addBarricade({
    id: 'ev_bar_main_south_w',
    position: new Vector3(-2.2, 0.0, 10.12),
    yawRad: 0,
    width: 1.28,
    height: 2.16,
    roomA: 'ev_ext_south',
    roomB: 'ev_1f_atrium',
  });
  b.addSolid('f1_s_mid', -1.56, 0.0, 10.0, 1.56, 2.96, 10.24, limestoneMat);
  b.addSolid('f1_s_d2_top', 1.56, 2.16, 10.0, 2.84, 2.96, 10.24, limestoneMat);
  b.addBarricade({
    id: 'ev_bar_main_south_e',
    position: new Vector3(2.2, 0.0, 10.12),
    yawRad: 0,
    width: 1.28,
    height: 2.16,
    roomA: 'ev_ext_south',
    roomB: 'ev_1f_atrium',
  });
  b.addSolid('f1_s_e', 2.84, 0.0, 10.0, 13.24, 2.96, 10.24, limestoneMat);

  // North Exterior Wall (Z = -10.24..-10.0) with Barricaded Staff Door & Drone Vent
  b.addWallWithDroneVent({
    name: 'ev_north_1f_w',
    x0: -13.24,
    z0: -10.24,
    x1: -0.64,
    z1: -10.0,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 5.2,
    mat: limestoneMat,
    trimMat: darkMetalMat,
    roomExt: 'ev_ext_north',
    roomInt: 'ev_1f_visa',
    extNormal: new Vector3(0, 0, -1),
  });
  b.addSolid('f1_n_d_top', -0.64, 2.16, -10.24, 0.64, 2.96, -10.0, limestoneMat);
  b.addBarricade({
    id: 'ev_bar_north_service',
    position: new Vector3(0.0, 0.0, -10.12),
    yawRad: 0,
    width: 1.28,
    height: 2.16,
    roomA: 'ev_ext_north',
    roomB: 'ev_1f_atrium',
  });
  b.addSolid('f1_n_e', 0.64, 0.0, -10.24, 13.24, 2.96, -10.0, limestoneMat);

  // West & East 1F Facades with Drone Vents & Barricaded Side Doors
  b.addWallWithDroneVent({
    name: 'ev_west_1f_n',
    x0: -13.24,
    z0: -10.0,
    x1: -13.0,
    z1: -2.64,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 3.5,
    mat: limestoneMat,
    trimMat: darkMetalMat,
    roomExt: 'ev_ext_west',
    roomInt: 'ev_1f_visa',
    extNormal: new Vector3(-1, 0, 0),
  });
  b.addSolid('f1_w_d_top', -13.24, 2.16, -2.64, -13.0, 2.96, -1.36, limestoneMat);
  b.addBarricade({
    id: 'ev_bar_west_visa',
    position: new Vector3(-13.12, 0.0, -2.0),
    yawRad: Math.PI * 0.5,
    width: 1.28,
    height: 2.16,
    roomA: 'ev_ext_west',
    roomB: 'ev_1f_visa',
  });
  b.addSolid('f1_w_s', -13.24, 0.0, -1.36, -13.0, 2.96, 10.0, limestoneMat);

  b.addWallWithDroneVent({
    name: 'ev_east_1f_n',
    x0: 13.0,
    z0: -10.0,
    x1: 13.24,
    z1: -2.64,
    y0: 0.0,
    y1: 2.96,
    ventOffsetAlongWall: 3.5,
    mat: limestoneMat,
    trimMat: darkMetalMat,
    roomExt: 'ev_ext_east',
    roomInt: 'ev_1f_tellers',
    extNormal: new Vector3(1, 0, 0),
  });
  b.addSolid('f1_e_d_top', 13.0, 2.16, -2.64, 13.24, 2.96, -1.36, limestoneMat);
  b.addBarricade({
    id: 'ev_bar_east_tellers',
    position: new Vector3(13.12, 0.0, -2.0),
    yawRad: Math.PI * 0.5,
    width: 1.28,
    height: 2.16,
    roomA: 'ev_ext_east',
    roomB: 'ev_1f_tellers',
  });
  b.addSolid('f1_e_s', 13.0, 0.0, -1.36, 13.24, 2.96, 10.0, limestoneMat);

  // Shatterable Glass Executive Partitions flanking the Grand Central Atrium (X = -5.0 and X = +5.0)
  b.addSolid('atrium_col_nw', -5.15, 0.0, -10.0, -4.85, 2.96, -7.2, limestoneMat);
  b.addGlassPartition({
    id: 'ev_glass_1f_visa_atrium',
    position: new Vector3(-5.0, 1.48, -5.6),
    yawRad: Math.PI * 0.5,
    width: 3.1,
    height: 2.86,
    roomA: 'ev_1f_visa',
    roomB: 'ev_1f_atrium',
    frameMat: darkMetalMat,
    floorY: 0.0,
    ceilingY: 2.96,
  });
  b.addSolid('atrium_col_sw', -5.15, 0.0, -4.0, -4.85, 2.96, -1.8, limestoneMat);

  b.addSolid('atrium_col_ne', 4.85, 0.0, -10.0, 5.15, 2.96, -7.2, limestoneMat);
  b.addGlassPartition({
    id: 'ev_glass_1f_tellers_atrium',
    position: new Vector3(5.0, 1.48, -5.6),
    yawRad: Math.PI * 0.5,
    width: 3.1,
    height: 2.86,
    roomA: 'ev_1f_tellers',
    roomB: 'ev_1f_atrium',
    frameMat: darkMetalMat,
    floorY: 0.0,
    ceilingY: 2.96,
  });
  b.addSolid('atrium_col_se', 4.85, 0.0, -4.0, 5.15, 2.96, -1.8, limestoneMat);

  // Atrium Reception Desk (sculpted walnut & brass diplomatic desk dressed with dual monitors, chair, planters & runner carpet!)
  b.addTacticalDeskOrTable('ev_atrium_desk', -2.4, 0.0, 3.2, 2.4, 1.02, 4.2, walnutMat, darkMetalMat, 'z');
  b.addDeco('ev_atrium_desk_trim', -2.32, 0.72, 4.16, 2.32, 0.80, 4.24, goldTrimMat);
  b.addAreaRug('ev_atrium_runner', -1.8, 0.0, -5.8, 1.8, 2.2, '#24364a', '#c9a452');
  b.addBoxwoodPlanter('ev_atrium_planter_w', -4.4, 0.0, -3.4, -3.4, -2.4, limestoneMat, goldTrimMat, hedgeMat);
  b.addBoxwoodPlanter('ev_atrium_planter_e', 3.4, 0.0, -3.4, 4.4, -2.4, limestoneMat, goldTrimMat, hedgeMat);
  b.addStaticSketchfabProp('prop_monitor', new Vector3(-1.15, 1.02, 3.7), 0);
  b.addStaticSketchfabProp('prop_monitor', new Vector3(1.15, 1.02, 3.7), 0);
  b.addStaticSketchfabProp('prop_office_chair', new Vector3(0.0, 0.0, 2.55), 0);
  b.addStaticSketchfabProp('prop_crate', new Vector3(4.1, 0.0, -7.8), 0.18);

  // Grand Atrium Ceremonial Staircases rising 1F (0.00) -> 2F (3.20) with inner-only handrails (ZERO outer parapet clipping!)
  b.addStaircase({
    name: 'ev_grand_stairs_e',
    x0: 2.4,
    z0: 0.6,
    x1: 4.6,
    z1: 7.6,
    yLow: 0.0,
    yHigh: 3.20,
    riseAxis: '+z',
    treadMat: marbleFloorMat,
    railMat: goldTrimMat,
    surface: 'concrete',
    railSides: 'min',
  });
  // Twin West Atrium Staircase rising 1F -> 2F (X[-4.6..-2.4], Z[0.6..7.6], rising +Z)
  b.addStaircase({
    name: 'ev_grand_stairs_w',
    x0: -4.6,
    z0: 0.6,
    x1: -2.4,
    z1: 7.6,
    yLow: 0.0,
    yHigh: 3.20,
    riseAxis: '+z',
    treadMat: marbleFloorMat,
    railMat: goldTrimMat,
    surface: 'concrete',
    railSides: 'max',
  });

  // =========================================================================
  // 5. 2F FLOOR SLAB (Y = 2.96..3.20) WITH DOUBLE-HEIGHT CENTRAL ATRIUM OPENING + 2 VERTICAL FLOORS
  // =========================================================================
  // Double-height open Central Atrium void: X[-4.6..4.6], Z[-6.2..7.6] (also fits both staircases!)
  // Perimeter 2F Balcony & Executive Wings wrap cleanly around the Atrium!
  b.addSolid('f2_slab_north_bridge', -13.0, 2.96, -10.0, 13.0, 3.20, -6.2, carpetMat);
  b.addSolid('f2_slab_south_bridge', -13.0, 2.96, 7.6, 13.0, 3.20, 10.0, carpetMat);

  // West Executive Wing (X[-13.0..-4.6], Z[-6.2..7.6]) with Vertical Floor Panel #1 over 1F Visa Office (X[-10.4..-7.2], Z[-4.6..-2.0])
  b.addSolid('f2_slab_w_n', -13.0, 2.96, -6.2, -4.6, 3.20, -4.6, carpetMat);
  b.addSolid('f2_slab_w_s', -13.0, 2.96, -2.0, -4.6, 3.20, 7.6, carpetMat);
  b.addSolid('f2_slab_w_l', -13.0, 2.96, -4.6, -10.4, 3.20, -2.0, carpetMat);
  b.addSolid('f2_slab_w_r', -7.2, 2.96, -4.6, -4.6, 3.20, -2.0, carpetMat);
  b.addVerticalFloor({
    id: 'ev_vfloor_consul_visa',
    position: new Vector3(-8.8, 3.20, -3.3),
    width: 3.18,
    depth: 2.58,
    roomUpper: 'ev_2f_consul',
    roomLower: 'ev_1f_visa',
  });

  // East Executive Wing (X[4.6..13.0], Z[-6.2..7.6]) with Vertical Floor Panel #2 over 1F Tellers (X[7.2..10.4], Z[-4.6..-2.0])
  b.addSolid('f2_slab_e_n', 4.6, 2.96, -6.2, 13.0, 3.20, -4.6, carpetMat);
  b.addSolid('f2_slab_e_s', 4.6, 2.96, -2.0, 13.0, 3.20, 7.6, carpetMat);
  b.addSolid('f2_slab_e_l', 4.6, 2.96, -4.6, 7.2, 3.20, -2.0, carpetMat);
  b.addSolid('f2_slab_e_r', 10.4, 2.96, -4.6, 13.0, 3.20, -2.0, carpetMat);
  b.addVerticalFloor({
    id: 'ev_vfloor_meeting_tellers',
    position: new Vector3(8.8, 3.20, -3.3),
    width: 3.18,
    depth: 2.58,
    roomUpper: 'ev_2f_meeting',
    roomLower: 'ev_1f_tellers',
  });

  // Airy Neoclassical Limestone, Bronze-Baluster & Walnut Atrium Balustrades (replaces flat yellow parapet slabs!)
  const addBalustradeRun = (
    tag: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    alongX: boolean,
  ) => {
    // Low 0.34m solid limestone plinth curb (cleanly blocks bots & players from stepping off the gallery!)
    b.addSolid(`${tag}_plinth`, x0, 3.20, z0, x1, 3.54, z1, limestoneMat, 'concrete');
    // Sculpted walnut & gold cap handrail at waist height (Y = 4.08..4.18)
    b.addDeco(`${tag}_cap`, x0 - 0.02, 4.08, z0 - 0.02, x1 + 0.02, 4.18, z1 + 0.02, walnutMat);
    b.addDeco(`${tag}_trim`, x0 - 0.01, 4.02, z0 - 0.01, x1 + 0.01, 4.08, z1 + 0.01, goldTrimMat);
    const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const posts = Math.max(2, Math.round(len / 0.62));
    for (let i = 0; i <= posts; i++) {
      const f = i / posts;
      const isEnd = i === 0 || i === posts;
      const hw = isEnd ? 0.055 : 0.026;
      if (alongX) {
        const px = x0 + (x1 - x0) * f;
        const cz = (z0 + z1) * 0.5;
        b.addDeco(`${tag}_b_${i}`, px - hw, 3.54, cz - hw, px + hw, 4.02, cz + hw, isEnd ? limestoneMat : darkMetalMat);
      } else {
        const cx = (x0 + x1) * 0.5;
        const pz = z0 + (z1 - z0) * f;
        b.addDeco(`${tag}_b_${i}`, cx - hw, 3.54, pz - hw, cx + hw, 4.02, pz + hw, isEnd ? limestoneMat : darkMetalMat);
      }
    }
  };
  addBalustradeRun('atrium_rail_n', -4.6, -6.32, 4.6, -6.12, true);
  addBalustradeRun('atrium_rail_s_mid', -2.4, 7.52, 2.4, 7.72, true);
  addBalustradeRun('atrium_rail_wn', -4.80, -6.20, -4.64, -4.29, false);
  addBalustradeRun('atrium_rail_ws', -4.80, -0.71, -4.64, 7.60, false);
  addBalustradeRun('atrium_rail_en', 4.64, -6.20, 4.80, -4.29, false);
  addBalustradeRun('atrium_rail_es', 4.64, -0.71, 4.80, 7.60, false);

  // Matching limestone, gold-trim & walnut executive knee-walls (Y = 3.20..3.90) beneath both 2F glass overlooks
  b.addSolid('ev_2f_consul_knee', -4.80, 3.20, -4.29, -4.64, 3.78, -0.71, limestoneMat, 'concrete');
  b.addDeco('ev_2f_consul_knee_trim', -4.81, 3.78, -4.30, -4.63, 3.83, -0.70, goldTrimMat);
  b.addDeco('ev_2f_consul_knee_sill', -4.83, 3.83, -4.30, -4.61, 3.90, -0.70, walnutMat);
  b.addGlassPartition({
    id: 'ev_glass_2f_consul_atrium',
    position: new Vector3(-4.72, 5.04, -2.5),
    yawRad: Math.PI * 0.5,
    width: 3.4,
    height: 2.24,
    roomA: 'ev_2f_consul',
    roomB: 'ev_2f_atrium_balc',
    frameMat: darkMetalMat,
    floorY: 3.90,
    ceilingY: 6.20,
  });

  b.addSolid('ev_2f_meeting_knee', 4.64, 3.20, -4.29, 4.80, 3.78, -0.71, limestoneMat, 'concrete');
  b.addDeco('ev_2f_meeting_knee_trim', 4.63, 3.78, -4.30, 4.81, 3.83, -0.70, goldTrimMat);
  b.addDeco('ev_2f_meeting_knee_sill', 4.61, 3.83, -4.30, 4.83, 3.90, -0.70, walnutMat);
  b.addGlassPartition({
    id: 'ev_glass_2f_meeting_atrium',
    position: new Vector3(4.72, 5.04, -2.5),
    yawRad: Math.PI * 0.5,
    width: 3.4,
    height: 2.24,
    roomA: 'ev_2f_meeting',
    roomB: 'ev_2f_atrium_balc',
    frameMat: darkMetalMat,
    floorY: 3.90,
    ceilingY: 6.20,
  });

  // =========================================================================
  // 6. 2F EXTERIOR WALLS, CONSUL (A) / MEETING (B) SOFT WALLS & SKYLIT ROOF
  // =========================================================================
  // Exterior 1F/2F Neoclassical Cornice Belt Course (vertically overlapped Y = 2.94..3.22 — eliminates T-junction white seam!)
  b.addSolid('f2_fascia_n', -13.25, 2.94, -10.25, 13.25, 3.22, -10.0, limestoneMat);
  b.addSolid('f2_fascia_s', -13.25, 2.94, 10.0, 13.25, 3.22, 10.25, limestoneMat);
  b.addSolid('f2_fascia_w', -13.25, 2.94, -10.0, -13.0, 3.22, 10.0, limestoneMat);
  b.addSolid('f2_fascia_e', 13.0, 2.94, -10.0, 13.25, 3.22, 10.0, limestoneMat);
  b.addDeco('f2_cornice_trim_s', -13.29, 3.04, 10.23, 13.29, 3.22, 10.30, goldTrimMat);
  b.addDeco('f2_cornice_trim_n', -13.29, 3.04, -10.30, 13.29, 3.22, -10.23, goldTrimMat);

  // North 2F Facade (Z = -10.24..-10.0) with Rappel Window into North Bridge
  b.addSolid('f2_n_w', -13.24, 3.20, -10.24, -0.64, 6.20, -10.0, limestoneMat);
  b.addSolid('f2_n_wbot', -0.64, 3.20, -10.24, 0.64, 4.05, -10.0, limestoneMat);
  b.addSolid('f2_n_wtop', -0.64, 5.75, -10.24, 0.64, 6.20, -10.0, limestoneMat);
  b.addBarricade({
    id: 'ev_bar_2f_north_win',
    position: new Vector3(0.0, 4.05, -10.12),
    yawRad: 0,
    width: 1.28,
    height: 1.70,
    roomA: 'ev_ext_north',
    roomB: 'ev_2f_bridge',
  });
  b.addSolid('f2_n_e', 0.64, 3.20, -10.24, 13.24, 6.20, -10.0, limestoneMat);

  // South 2F Facade (Grand Neoclassical Diplomatic Facade: 6 Fluted Pilasters, 4-Column Portico Canopy & 7 Framed Recessed Windows!)
  b.addSolid('f2_s_full', -13.24, 3.20, 10.0, 13.24, 6.20, 10.24, limestoneMat);
  for (const px of [-12.6, -7.5, -3.7, 3.7, 7.5, 12.6]) {
    b.addDeco(`ev_s_pil_${px}`, px - 0.34, 0.0, 10.22, px + 0.34, 6.24, 10.46, limestoneMat);
    b.addDeco(`ev_s_pil_base_${px}`, px - 0.42, 0.0, 10.22, px + 0.42, 0.44, 10.52, limestoneMat);
    b.addDeco(`ev_s_pil_cap_${px}`, px - 0.42, 6.02, 10.22, px + 0.42, 6.26, 10.54, goldTrimMat);
  }
  // 4-Column Neoclassical Entrance Portico Canopy over South Dual Atrium Doors
  b.addDeco('ev_portico_step', -3.85, 0.0, 10.24, 3.85, 0.14, 11.95, marbleFloorMat);
  for (const cx of [-3.45, -0.72, 0.72, 3.45]) {
    b.addDeco(`ev_port_col_${cx}`, cx - 0.22, 0.14, 11.42, cx + 0.22, 2.96, 11.86, limestoneMat);
    b.addDeco(`ev_port_cap_${cx}`, cx - 0.30, 2.86, 11.34, cx + 0.30, 3.04, 11.94, goldTrimMat);
  }
  b.addDeco('ev_portico_canopy', -3.96, 2.98, 10.24, 3.96, 3.30, 12.06, limestoneMat);
  b.addDeco('ev_portico_frieze', -4.02, 3.22, 11.98, 4.02, 3.34, 12.12, goldTrimMat);
  // 5 Framed 2F Diplomatic Facade Windows + 2 Framed 1F Flanking Windows (non-openable, zero spawn-peeks!)
  for (const wx of [-10.05, -5.60, 0.0, 5.60, 10.05]) {
    b.addFacadeWindow({
      name: `ev_win_2f_s_${wx}`,
      cx: wx,
      cy: 4.72,
      cz: 10.26,
      width: 2.05,
      height: 1.62,
      facing: 'z',
      frameMat: darkMetalMat,
      accentMat: goldTrimMat,
      glassMat: extGlassMat,
    });
  }
  for (const wx of [-5.60, 5.60]) {
    b.addFacadeWindow({
      name: `ev_win_1f_s_${wx}`,
      cx: wx,
      cy: 1.58,
      cz: 10.26,
      width: 1.95,
      height: 1.44,
      facing: 'z',
      frameMat: darkMetalMat,
      accentMat: goldTrimMat,
      glassMat: extGlassMat,
    });
  }

  // West 2F Facade (Consul Rappel Window Z[-5.64..-4.36]) & East 2F Facade (Meeting Rappel Window Z[-5.64..-4.36])
  b.addSolid('f2_w_n', -13.24, 3.20, -10.0, -13.0, 6.20, -5.64, limestoneMat);
  b.addSolid('f2_w_wb', -13.24, 3.20, -5.64, -13.0, 4.05, -4.36, limestoneMat);
  b.addSolid('f2_w_wt', -13.24, 5.75, -5.64, -13.0, 6.20, -4.36, limestoneMat);
  b.addBarricade({
    id: 'ev_bar_2f_consul_win',
    position: new Vector3(-13.12, 4.05, -5.0),
    yawRad: Math.PI * 0.5,
    width: 1.28,
    height: 1.70,
    roomA: 'ev_ext_west',
    roomB: 'ev_2f_consul',
  });
  b.addSolid('f2_w_s', -13.24, 3.20, -4.36, -13.0, 6.20, 10.0, limestoneMat);

  b.addSolid('f2_e_n', 13.0, 3.20, -10.0, 13.24, 6.20, -5.64, limestoneMat);
  b.addSolid('f2_e_wb', 13.0, 3.20, -5.64, 13.24, 4.05, -4.36, limestoneMat);
  b.addSolid('f2_e_wt', 13.0, 5.75, -5.64, 13.24, 6.20, -4.36, limestoneMat);
  b.addBarricade({
    id: 'ev_bar_2f_meeting_win',
    position: new Vector3(13.12, 4.05, -5.0),
    yawRad: Math.PI * 0.5,
    width: 1.28,
    height: 1.70,
    roomA: 'ev_ext_east',
    roomB: 'ev_2f_meeting',
  });
  b.addSolid('f2_e_s', 13.0, 3.20, -4.36, 13.24, 6.20, 10.0, limestoneMat);

  // 2F Executive Soft Walls separating Consul Office & Meeting Room from South Lounge wings (Z = 2.0)
  b.addSolid('f2_con_s_w', -13.0, 3.20, 1.9, -10.2, 6.20, 2.1, walnutMat);
  b.addSoftWall({
    id: 'ev_2f_consul_soft',
    position: new Vector3(-9.0, 3.20, 2.0),
    yawRad: 0,
    width: 2.4,
    height: 2.94,
    roomA: 'ev_2f_consul',
    roomB: 'ev_2f_west_lounge',
  });
  b.addSolid('f2_con_s_top', -7.8, 5.45, 1.9, -5.8, 6.20, 2.1, walnutMat);
  b.addSolid('f2_con_s_e', -5.8, 3.20, 1.9, -4.6, 6.20, 2.1, walnutMat);

  b.addSolid('f2_mtg_s_w', 4.6, 3.20, 1.9, 5.8, 6.20, 2.1, walnutMat);
  b.addSolid('f2_mtg_s_top', 5.8, 5.45, 1.9, 7.8, 6.20, 2.1, walnutMat);
  b.addSoftWall({
    id: 'ev_2f_meeting_soft',
    position: new Vector3(9.0, 3.20, 2.0),
    yawRad: 0,
    width: 2.4,
    height: 2.94,
    roomA: 'ev_2f_meeting',
    roomB: 'ev_2f_east_lounge',
  });
  b.addSolid('f2_mtg_s_e', 10.2, 3.20, 1.9, 13.0, 6.20, 2.1, walnutMat);

  // 2F Executive Suites Dressing: Consul Office & Meeting Room Desks, Conference Tables, Woven Rugs & Thin-Instanced Sketchfab Props!
  b.addTacticalDeskOrTable('ev_consul_desk', -11.4, 3.20, -7.8, -8.8, 4.10, -6.8, walnutMat, darkMetalMat, 'z');
  b.addDeco('ev_consul_desk_trim', -11.3, 3.84, -6.82, -8.9, 3.92, -6.76, goldTrimMat);
  b.addTacticalDeskOrTable('ev_consul_brief_table', -6.9, 3.20, -1.6, -5.3, 4.02, 0.2, walnutMat, darkMetalMat, 'x');
  b.addTacticalDeskOrTable('ev_consul_credenza', -7.0, 3.20, -8.8, -5.2, 4.08, -7.8, walnutMat, darkMetalMat, 'z');
  b.addAreaRug('ev_2f_consul_rug', -7.0, 3.20, -6.2, -5.0, -1.8, '#263a4f', '#c7a455');
  b.addStaticSketchfabProp('prop_monitor', new Vector3(-6.1, 4.02, -0.7), -Math.PI * 0.5);
  b.addStaticSketchfabProp('prop_monitor', new Vector3(-6.1, 4.08, -8.3), 0.35);
  b.addStaticSketchfabProp('prop_office_chair', new Vector3(-6.2, 3.20, -5.2), -1.1);
  b.addStaticSketchfabProp('prop_office_chair', new Vector3(-7.4, 3.20, -0.7), 1.6);
  b.addStaticSketchfabProp('prop_crate', new Vector3(-5.5, 3.20, -6.4), 0.25);
  b.addStaticSketchfabProp('prop_extinguisher', new Vector3(-5.3, 3.20, 1.35), 0);

  // 2F Meeting Room across the Atrium (visibly framed right through the executive glass partition!)
  b.addTacticalDeskOrTable('ev_meeting_table', 7.4, 3.20, -8.0, 10.6, 4.10, -6.6, walnutMat, darkMetalMat, 'z');
  b.addTacticalDeskOrTable('ev_meeting_boardroom', 5.5, 3.20, -4.6, 6.9, 4.04, -0.4, walnutMat, darkMetalMat, 'x');
  b.addAreaRug('ev_2f_meeting_rug', 5.0, 3.20, -5.6, 7.0, 0.4, '#263a4f', '#c7a455');
  b.addStaticSketchfabProp('prop_monitor', new Vector3(6.2, 4.04, -3.4), Math.PI * 0.5);
  b.addStaticSketchfabProp('prop_monitor', new Vector3(6.2, 4.04, -1.6), Math.PI * 0.5);
  b.addStaticSketchfabProp('prop_office_chair', new Vector3(5.1, 3.20, -3.6), -Math.PI * 0.5);
  b.addStaticSketchfabProp('prop_office_chair', new Vector3(5.1, 3.20, -1.6), -Math.PI * 0.5);
  b.addStaticSketchfabProp('prop_office_chair', new Vector3(7.1, 3.20, -1.2), Math.PI * 0.5);
  b.addDeco('ev_srv_led_1', 3.36, -1.55, -7.6, 3.41, -1.45, -4.6, waterMat);
  b.addDeco('ev_srv_led_2', 8.16, -1.55, -7.6, 8.21, -1.45, -4.6, waterMat);

  // Roof Slab WITH STRUCTURALLY FRAMED & GLAZED CENTRAL ATRIUM SKYLIGHT (X[-4.6..4.6], Z[-6.2..6.2]) + Neoclassical Parapet Crown
  b.addSolid('roof_n', -13.4, 6.20, -10.4, 13.4, 6.52, -6.2, limestoneMat);
  b.addSolid('roof_s', -13.4, 6.20, 6.2, 13.4, 6.52, 10.4, limestoneMat);
  b.addSolid('roof_w', -13.4, 6.20, -6.2, -4.6, 6.52, 6.2, limestoneMat);
  b.addSolid('roof_e', 4.6, 6.20, -6.2, 13.4, 6.52, 6.2, limestoneMat);
  // Neoclassical limestone & gold roof balustrade crowning the facade
  b.addDeco('roof_crown_s', -13.52, 6.52, 10.08, 13.52, 7.12, 10.48, limestoneMat);
  b.addDeco('roof_crown_n', -13.52, 6.52, -10.48, 13.52, 7.12, -10.08, limestoneMat);
  b.addDeco('roof_crown_w', -13.52, 6.52, -10.10, -13.12, 7.12, 10.10, limestoneMat);
  b.addDeco('roof_crown_e', 13.12, 6.52, -10.10, 13.52, 7.12, 10.10, limestoneMat);
  b.addDeco('roof_gold_s', -13.58, 7.06, 10.06, 13.58, 7.20, 10.54, goldTrimMat);
  b.addDeco('roof_gold_n', -13.58, 7.06, -10.54, 13.58, 7.20, -10.06, goldTrimMat);
  // Crisp steel skylight perimeter curb + architectural mullion grid + translucent skylight glazing
  b.addDeco('skylight_curb_n', -4.75, 6.18, -6.35, 4.75, 6.62, -6.12, darkMetalMat);
  b.addDeco('skylight_curb_s', -4.75, 6.18, 6.12, 4.75, 6.62, 6.35, darkMetalMat);
  b.addDeco('skylight_curb_w', -4.75, 6.18, -6.12, -4.52, 6.62, 6.12, darkMetalMat);
  b.addDeco('skylight_curb_e', 4.52, 6.18, -6.12, 4.75, 6.62, 6.12, darkMetalMat);
  b.addDeco('skylight_beam_1', -4.55, 6.30, -2.1, 4.55, 6.50, -1.9, darkMetalMat);
  b.addDeco('skylight_beam_2', -4.55, 6.30, 1.9, 4.55, 6.50, 2.1, darkMetalMat);
  b.addDeco('skylight_beam_c', -0.1, 6.30, -6.15, 0.1, 6.50, 6.15, darkMetalMat);
  b.addDeco('skylight_beam_w', -2.35, 6.34, -6.15, -2.23, 6.48, 6.15, darkMetalMat);
  b.addDeco('skylight_beam_e', 2.23, 6.34, -6.15, 2.35, 6.48, 6.15, darkMetalMat);
  const skylightGlassMat = b.makeFlatMaterial('skylight_glaze', [0.76, 0.88, 0.96], 0.72, 0.0);
  skylightGlassMat.alpha = 0.16;
  skylightGlassMat.specularIntensity = 0.10;
  skylightGlassMat.directIntensity = 0.22;
  skylightGlassMat.backFaceCulling = false;
  b.addDeco('skylight_glazing_pane', -4.54, 6.44, -6.14, 4.54, 6.47, 6.14, skylightGlassMat);

  // 3 Exterior Rappel Facades
  b.addRappelFacade({ id: 'rappel_n', wallCenterX: 0.0, wallCenterZ: -10.24, outwardNormal: new Vector3(0, 0, -1), minY: 0.4, maxY: 6.2, halfWidth: 4.5, trimMat: darkMetalMat });
  b.addRappelFacade({ id: 'rappel_w', wallCenterX: -13.24, wallCenterZ: -5.0, outwardNormal: new Vector3(-1, 0, 0), minY: 0.4, maxY: 6.2, halfWidth: 4.0, trimMat: darkMetalMat });
  b.addRappelFacade({ id: 'rappel_e', wallCenterX: 13.24, wallCenterZ: -5.0, outwardNormal: new Vector3(1, 0, 0), minY: 0.4, maxY: 6.2, halfWidth: 4.0, trimMat: darkMetalMat });

  // Edited Sketchfab Props + 6 Map CCTVs + 13 Clustered Lights (all positioned on solid ceiling slabs clear of hatches & vertical floors!)
  b.addClutter('ev_mon_consul', 'monitor', new Vector3(-10.1, 4.10, -7.3), 0);
  b.addClutter('ev_chair_consul', 'office_chair', new Vector3(-10.1, 3.20, -8.5), 0);
  b.addClutter('ev_chair_mtg', 'office_chair', new Vector3(9.0, 3.20, -5.6), Math.PI);
  b.addClutter('ev_ext_atrium', 'extinguisher', new Vector3(-4.2, 0.0, -9.2), 0);
  b.addClutter('ev_crate_vault', 'crate', new Vector3(-10.8, -3.20, -8.2), 0.15);
  b.addClutter('ev_mon_server', 'monitor', new Vector3(10.8, -3.20, -2.4), -Math.PI * 0.5);

  b.addMapCctv({ id: 'ev_cam_ext_south', label: 'CAM 01 · DIPLOMATIC FOUNTAIN', position: new Vector3(-12.4, 5.4, 10.45), lookTarget: new Vector3(0, 1.2, 16) });
  b.addMapCctv({ id: 'ev_cam_ext_north', label: 'CAM 02 · NORTH COURTYARD', position: new Vector3(12.4, 5.4, -10.45), lookTarget: new Vector3(0, 1.2, -16) });
  b.addMapCctv({ id: 'ev_cam_1f_atrium', label: 'CAM 03 · GRAND ATRIUM LOBBY', position: new Vector3(4.2, 5.65, -5.8), lookTarget: new Vector3(0, 1.0, 3.0) });
  b.addMapCctv({ id: 'ev_cam_2f_consul', label: 'CAM 04 · 2F CONSUL OFFICE', position: new Vector3(-12.2, 5.92, -9.2), lookTarget: new Vector3(-7.0, 4.0, -3.5) });
  b.addMapCctv({ id: 'ev_cam_2f_meeting', label: 'CAM 05 · 2F MEETING ROOM', position: new Vector3(12.2, 5.92, -9.2), lookTarget: new Vector3(7.0, 4.0, -3.5) });
  b.addMapCctv({ id: 'ev_cam_b1_vault', label: 'CAM 06 · B1 TREASURY VAULT', position: new Vector3(-12.2, -0.52, -9.2), lookTarget: new Vector3(-3.0, -2.0, -4.0) });

  b.addRoomLight({ id: 'ev_l_atrium', position: new Vector3(0.0, 5.1, -1.0), color: [1.0, 0.98, 0.92], intensity: 1.6, range: 16 });
  b.addRoomLight({ id: 'ev_l_2f_consul', position: new Vector3(-8.8, 5.75, -4.2), color: [1.0, 0.94, 0.82], intensity: 1.75, range: 13, shootableFixture: true, ceilingY: 6.20 });
  b.addRoomLight({ id: 'ev_l_2f_meeting', position: new Vector3(8.8, 5.75, -4.2), color: [0.94, 0.97, 1.0], intensity: 1.75, range: 13, shootableFixture: true, ceilingY: 6.20 });
  b.addRoomLight({ id: 'ev_l_2f_wlounge', position: new Vector3(-8.8, 5.75, 5.5), color: [1.0, 0.92, 0.78], intensity: 1.65, range: 12 });
  b.addRoomLight({ id: 'ev_l_2f_elounge', position: new Vector3(8.8, 5.75, 5.5), color: [1.0, 0.92, 0.78], intensity: 1.65, range: 12 });
  b.addRoomLight({ id: 'ev_l_1f_visa', position: new Vector3(-9.0, 2.68, -7.8), color: [0.94, 0.97, 1.0], intensity: 1.85, range: 13, shootableFixture: true, ceilingY: 2.96 });
  b.addRoomLight({ id: 'ev_l_1f_tellers', position: new Vector3(9.0, 2.68, -7.8), color: [1.0, 0.95, 0.86], intensity: 1.85, range: 13 });
  b.addRoomLight({ id: 'ev_l_1f_press', position: new Vector3(-8.6, 2.68, 4.5), color: [1.0, 0.92, 0.80], intensity: 1.65, range: 12 });
  b.addRoomLight({ id: 'ev_l_1f_archive', position: new Vector3(8.6, 2.68, 4.5), color: [0.92, 0.95, 1.0], intensity: 1.65, range: 12 });
  b.addRoomLight({ id: 'ev_l_b1_vault', position: new Vector3(-3.2, -0.78, -7.8), color: [1.0, 0.90, 0.72], intensity: 1.85, range: 14, shootableFixture: true, ceilingY: -0.24 });
  b.addRoomLight({ id: 'ev_l_b1_server', position: new Vector3(3.2, -0.78, -7.8), color: [0.80, 0.92, 1.0], intensity: 1.85, range: 14, shootableFixture: true, ceilingY: -0.24 });
  b.addRoomLight({ id: 'ev_l_b1_tunnel_w', position: new Vector3(-6.2, -0.68, 5.0), color: [0.92, 0.95, 1.0], intensity: 1.75, range: 13 });
  b.addRoomLight({ id: 'ev_l_b1_tunnel_e', position: new Vector3(6.2, -0.68, 5.0), color: [0.92, 0.95, 1.0], intensity: 1.75, range: 13 });

  // Spawns, Bomb Site Pairs, Dummies & 20 Named Compass Callouts
  b.attackerSpawns.push(
    { id: 'ev_spawn_south', label: 'SOUTH FOUNTAIN', team: 'attacker', position: new Vector3(0.0, 0.02, 22.8), yawRad: -0.06 },
    { id: 'ev_spawn_east', label: 'EAST SECURITY GATE', team: 'attacker', position: new Vector3(22.8, 0.02, 0.0), yawRad: Math.PI * 0.5 + 0.48 },
    { id: 'ev_spawn_west', label: 'WEST PLAZA', team: 'attacker', position: new Vector3(-22.8, 0.02, 0.0), yawRad: -Math.PI * 0.5 - 0.48 },
  );
  b.droneSpawns.push(
    { pos: new Vector3(-8.8, 0.14, 11.6), yawRad: 0 },
    { pos: new Vector3(-8.0, 0.14, -11.6), yawRad: Math.PI },
    { pos: new Vector3(14.6, 0.14, -6.5), yawRad: Math.PI * 0.5 },
  );

  b.addSitePair({
    id: '2f_consul',
    label: '2F Consul Office & Meeting Room',
    floorLabel: '2F',
    siteA: { callout: '2F · CONSUL OFFICE', floor: '2F', center: new Vector3(-8.8, 3.20, -5.8), radiusM: 4.0 },
    siteB: { callout: '2F · MEETING ROOM', floor: '2F', center: new Vector3(8.8, 3.20, -5.8), radiusM: 4.0 },
    defenderSpawns: [
      { id: 'ev_def_2f_1', label: '2F CONSUL', team: 'defender', position: new Vector3(-7.5, 3.22, -1.2), yawRad: Math.PI },
      { id: 'ev_def_2f_2', label: '2F MEETING', team: 'defender', position: new Vector3(7.5, 3.22, -1.2), yawRad: Math.PI },
      { id: 'ev_def_2f_3', label: '2F BRIDGE', team: 'defender', position: new Vector3(0.0, 3.22, -8.2), yawRad: 0 },
      { id: 'ev_def_2f_4', label: '1F ATRIUM', team: 'defender', position: new Vector3(0.0, 0.02, 1.0), yawRad: Math.PI },
      { id: 'ev_def_2f_5', label: '1F VISA', team: 'defender', position: new Vector3(-8.5, 0.02, -3.5), yawRad: 0 },
    ],
  });
  b.addSitePair({
    id: 'b1_vault',
    label: 'B1 Main Vault & Server Room',
    floorLabel: 'B1',
    siteA: { callout: 'B1 · MAIN VAULT', floor: 'B1', center: new Vector3(-5.0, -3.20, -5.2), radiusM: 4.2 },
    siteB: { callout: 'B1 · SERVER ROOM', floor: 'B1', center: new Vector3(5.8, -3.20, -5.2), radiusM: 4.2 },
    defenderSpawns: [
      { id: 'ev_def_b1_1', label: 'B1 VAULT', team: 'defender', position: new Vector3(-7.0, -3.18, -2.2), yawRad: Math.PI },
      { id: 'ev_def_b1_2', label: 'B1 SERVER', team: 'defender', position: new Vector3(7.0, -3.18, -2.2), yawRad: Math.PI },
      { id: 'ev_def_b1_3', label: 'B1 TUNNEL', team: 'defender', position: new Vector3(0.0, -3.18, 2.6), yawRad: 0 },
      { id: 'ev_def_b1_4', label: '1F ATRIUM', team: 'defender', position: new Vector3(0.0, 0.02, -2.5), yawRad: 0 },
      { id: 'ev_def_b1_5', label: '1F TELLERS', team: 'defender', position: new Vector3(8.0, 0.02, -3.5), yawRad: 0 },
    ],
  });

  b.addTacticalDummy({ id: 'ev_def_consul', position: new Vector3(-7.4, 3.20, -7.2), yawRad: -Math.PI * 0.5, team: 'defender', anim: 'ads' });
  b.addTacticalDummy({ id: 'ev_def_meeting', position: new Vector3(7.4, 3.20, -4.0), yawRad: Math.PI * 0.5, team: 'defender', anim: 'idle' });
  b.addTacticalDummy({ id: 'ev_def_atrium', position: new Vector3(0.0, 0.0, 2.2), yawRad: Math.PI, team: 'defender', anim: 'ads' });
  b.addTacticalDummy({ id: 'ev_def_vault', position: new Vector3(-3.5, -3.20, -6.5), yawRad: -Math.PI * 0.5, team: 'defender', anim: 'crouch' });

  b.tacticalWaypoints.push(
    { id: 'ev_wp_2f_consul', floor: '2F', role: 'anchor', position: new Vector3(-8.8, 3.2, -5.0) },
    { id: 'ev_wp_2f_meeting', floor: '2F', role: 'anchor', position: new Vector3(8.8, 3.2, -5.0) },
    { id: 'ev_wp_2f_bridge', floor: '2F', role: 'roam', position: new Vector3(0.0, 3.2, -8.0) },
    { id: 'ev_wp_1f_atrium', floor: '1F', role: 'roam', position: new Vector3(0.0, 0.0, 0.5) },
    { id: 'ev_wp_1f_visa', floor: '1F', role: 'roam', position: new Vector3(-8.8, 0.0, -4.5) },
    { id: 'ev_wp_1f_tellers', floor: '1F', role: 'roam', position: new Vector3(8.8, 0.0, -4.5) },
    { id: 'ev_wp_b1_vault', floor: 'B1', role: 'anchor', position: new Vector3(-5.0, -3.2, -5.0) },
    { id: 'ev_wp_b1_server', floor: 'B1', role: 'anchor', position: new Vector3(5.8, -3.2, -5.0) },
    { id: 'ev_wp_ext_south', floor: 'EXT', role: 'approach', position: new Vector3(0.0, 0.0, 13.0) },
  );

  // 20 Named Compass Callout Rooms
  const rooms: Array<Parameters<CqbMapBuilder['addRoom']>[0]> = [
    { id: 'ev_ext_south', calloutName: 'DIPLOMATIC FOUNTAIN', floor: 'EXT', min: [-27, -1, 10], max: [27, 10, 24], surface: 'concrete' },
    { id: 'ev_ext_north', calloutName: 'NORTH COURTYARD', floor: 'EXT', min: [-27, -1, -24], max: [27, 10, -10], surface: 'concrete' },
    { id: 'ev_ext_west', calloutName: 'WEST DIPLOMATIC PLAZA', floor: 'EXT', min: [-27, -1, -10], max: [-13, 10, 10], surface: 'concrete' },
    { id: 'ev_ext_east', calloutName: 'EAST SECURITY GATE', floor: 'EXT', min: [13, -1, -10], max: [27, 10, 10], surface: 'concrete' },
    { id: 'ev_b1_vault', calloutName: 'MAIN VAULT', floor: 'B1', min: [-13, -3.5, -10], max: [0, -0.2, 0], surface: 'metal' },
    { id: 'ev_b1_server', calloutName: 'SERVER ROOM', floor: 'B1', min: [0, -3.5, -10], max: [13, -0.2, 0], surface: 'tile' },
    { id: 'ev_b1_tunnel', calloutName: 'SECURITY TUNNEL', floor: 'B1', min: [-10, -3.5, 0], max: [10, -0.2, 10], surface: 'concrete' },
    { id: 'ev_b1_wstair', calloutName: 'WEST VAULT STAIRS', floor: 'B1', min: [-13, -3.5, 0], max: [-10, 0.1, 10], surface: 'concrete' },
    { id: 'ev_b1_estair', calloutName: 'EAST VAULT STAIRS', floor: 'B1', min: [10, -3.5, 0], max: [13, 0.1, 10], surface: 'concrete' },
    { id: 'ev_1f_atrium', calloutName: 'GRAND ATRIUM LOBBY', floor: '1F', min: [-5, -0.1, -10], max: [5, 3.1, 10], surface: 'tile' },
    { id: 'ev_1f_visa', calloutName: 'VISA OFFICE', floor: '1F', min: [-13, -0.1, -10], max: [-5, 3.0, 0], surface: 'carpet' },
    { id: 'ev_1f_tellers', calloutName: 'TELLERS HALL', floor: '1F', min: [5, -0.1, -10], max: [13, 3.0, 0], surface: 'tile' },
    { id: 'ev_1f_press', calloutName: 'PRESS ROOM', floor: '1F', min: [-13, -0.1, 0], max: [-5, 3.0, 10], surface: 'carpet' },
    { id: 'ev_1f_archive', calloutName: 'DIPLOMATIC ARCHIVE', floor: '1F', min: [5, -0.1, 0], max: [13, 3.0, 10], surface: 'wood' },
    { id: 'ev_2f_consul', calloutName: 'CONSUL OFFICE', floor: '2F', min: [-13, 3.1, -10], max: [-4.6, 6.4, 2], surface: 'carpet' },
    { id: 'ev_2f_meeting', calloutName: 'EXECUTIVE MEETING ROOM', floor: '2F', min: [4.6, 3.1, -10], max: [13, 6.4, 2], surface: 'carpet' },
    { id: 'ev_2f_bridge', calloutName: 'NORTH SKYLIGHT BRIDGE', floor: '2F', min: [-4.6, 3.1, -10], max: [4.6, 6.4, -6.2], surface: 'tile' },
    { id: 'ev_2f_atrium_balc', calloutName: 'SOUTH ATRIUM GALLERY', floor: '2F', min: [-4.6, 3.1, 6.2], max: [4.6, 6.4, 10], surface: 'tile' },
    { id: 'ev_2f_west_lounge', calloutName: 'WEST DELEGATE LOUNGE', floor: '2F', min: [-13, 3.1, 2], max: [-4.6, 6.4, 10], surface: 'carpet' },
    { id: 'ev_2f_east_lounge', calloutName: 'EAST DELEGATE LOUNGE', floor: '2F', min: [4.6, 3.1, 2], max: [13, 6.4, 10], surface: 'carpet' },
  ];
  for (const r of rooms) b.addRoom(r);

  const openPortals: Array<Parameters<CqbMapBuilder['addPortal']>[0]> = [
    { id: 'ev_p_atrium_press', roomA: 'ev_1f_atrium', roomB: 'ev_1f_press', position: [-5, 1.2, 4], kind: 'open', openness: 1 },
    { id: 'ev_p_atrium_arch', roomA: 'ev_1f_atrium', roomB: 'ev_1f_archive', position: [5, 1.2, 4], kind: 'open', openness: 1 },
    { id: 'ev_p_visa_press', roomA: 'ev_1f_visa', roomB: 'ev_1f_press', position: [-8.5, 1.2, 0], kind: 'open', openness: 1 },
    { id: 'ev_p_tell_arch', roomA: 'ev_1f_tellers', roomB: 'ev_1f_archive', position: [8.5, 1.2, 0], kind: 'open', openness: 1 },
    { id: 'ev_p_atrium_up_n', roomA: 'ev_1f_atrium', roomB: 'ev_2f_bridge', position: [0, 3.4, -6.2], kind: 'open', openness: 1 },
    { id: 'ev_p_atrium_up_s', roomA: 'ev_1f_atrium', roomB: 'ev_2f_atrium_balc', position: [0, 3.4, 6.5], kind: 'open', openness: 1 },
    { id: 'ev_p_bridge_consul', roomA: 'ev_2f_bridge', roomB: 'ev_2f_consul', position: [-4.6, 4.4, -8], kind: 'open', openness: 1 },
    { id: 'ev_p_bridge_mtg', roomA: 'ev_2f_bridge', roomB: 'ev_2f_meeting', position: [4.6, 4.4, -8], kind: 'open', openness: 1 },
    { id: 'ev_p_balc_wl', roomA: 'ev_2f_atrium_balc', roomB: 'ev_2f_west_lounge', position: [-4.6, 4.4, 8.5], kind: 'open', openness: 1 },
    { id: 'ev_p_balc_el', roomA: 'ev_2f_atrium_balc', roomB: 'ev_2f_east_lounge', position: [4.6, 4.4, 8.5], kind: 'open', openness: 1 },
    { id: 'ev_p_consul_wl_d', roomA: 'ev_2f_consul', roomB: 'ev_2f_west_lounge', position: [-6.8, 4.4, 2], kind: 'door', openness: 1 },
    { id: 'ev_p_mtg_el_d', roomA: 'ev_2f_meeting', roomB: 'ev_2f_east_lounge', position: [6.8, 4.4, 2], kind: 'door', openness: 1 },
    { id: 'ev_p_b1_w_top', roomA: 'ev_1f_press', roomB: 'ev_b1_wstair', position: [-11.2, -0.5, 8.2], kind: 'open', openness: 1 },
    { id: 'ev_p_b1_w_bot', roomA: 'ev_b1_wstair', roomB: 'ev_b1_tunnel', position: [-10, -2.0, 2], kind: 'open', openness: 1 },
    { id: 'ev_p_b1_e_top', roomA: 'ev_1f_archive', roomB: 'ev_b1_estair', position: [11.2, -0.5, 8.2], kind: 'open', openness: 1 },
    { id: 'ev_p_b1_e_bot', roomA: 'ev_b1_estair', roomB: 'ev_b1_tunnel', position: [10, -2.0, 2], kind: 'open', openness: 1 },
    { id: 'ev_p_b1_vault_d', roomA: 'ev_b1_vault', roomB: 'ev_b1_tunnel', position: [-7.1, -2.0, 0], kind: 'door', openness: 1 },
    { id: 'ev_p_b1_server_d', roomA: 'ev_b1_server', roomB: 'ev_b1_tunnel', position: [7.1, -2.0, 0], kind: 'door', openness: 1 },
  ];
  for (const p of openPortals) b.addPortal(p);

  return b.finalize({
    defaultSpawn: b.attackerSpawns[0],
    calibFocalPoint: new Vector3(0.0, 2.5, 0.0),
    initialSitePairIndex,
  });
}
