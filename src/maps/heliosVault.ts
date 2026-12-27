import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * HELIOS METRO — 100% Roofed TTK-Style Tactical Indoor Complex & Vault Tunnels (46m x 38m)
 *
 * Inspired by Roblox TTK indoor CQB & Deadshot.io Neo-Tech corridors:
 *  - Fully enclosed tactical facility with 4.2m-4.6m wide marble/titanium corridors, recessed
 *    linear LED ceiling coves (cool ice-cyan Security/Server wing vs warm gold Executive/Metro
 *    wing for instant mental navigation), structural subway columns, and shatterable glass
 *    airlock partitions!
 *  - Central 6.4m skylit Vault Atrium featuring a PASS-THROUGH Armored Gold Vault Core (sprint
 *    straight past the swung-open Bank Vault Door & Gold Bullion!) overlooked by an East-wall
 *    2F Executive Mezzanine with twin marble staircases!
 */
export function buildHeliosVaultMap(
  scene: Scene,
  assetRegistry: TacticalAssetRegistry | undefined,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'helios_vault', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0016;
  scene.fogColor = new Color3(0.24, 0.34, 0.46);

  // Crisp cool architectural twilight/daylight skylight above the central glass atrium
  b.addSkyBackdrop('#1a2b44', '#426080', '#7c9cb8');

  // Tight 8-material sleek architectural PBR palette (merges all corridors, ribs & trims cleanly!)
  const floorSlate = b.makeMaterial('hv_floor_slate', 'marble_tile', '#3a424d', '#242a32', 0.34, 0.12, 3.6);
  const floorMarble = b.makeMaterial('hv_floor_marb', 'marble_tile', '#cfd5dc', '#a5aeb8', 0.28, 0.08, 3.4);
  const wallMarble = b.makeMaterial('hv_wall_marb', 'marble_tile', '#d8dde3', '#b0b8c2', 0.36, 0.08, 2.2, true);
  const wallWood = b.makeMaterial('hv_wall_wood', 'wood_plank', '#6d4a32', '#482e1c', 0.56, 0.08, 2.2, true);
  const titaniumDark = b.makeMaterial('hv_titanium', 'metal_trim', '#2b323d', '#191f28', 0.34, 0.78, 2.2, true);
  const titaniumLight = b.makeMaterial('hv_ti_light', 'metal_trim', '#7e8996', '#56606d', 0.30, 0.82, 2.0, true);
  const brassGold = b.makeMaterial('hv_brass', 'metal_trim', '#cfa144', '#946d22', 0.28, 0.86, 2.0, true);
  const ceilingAcoustic = b.makeMaterial('hv_ceil', 'concrete', '#2c333d', '#1c222a', 0.84, 0.08, 2.8, true);

  const glowCyan = b.makeFlatMaterial('hv_glow_cyan', [0.46, 0.88, 1.0], 0.14, 0.04);
  glowCyan.emissiveColor = new Color3(0.24, 0.80, 1.0);
  const glowGold = b.makeFlatMaterial('hv_glow_gold', [1.0, 0.82, 0.44], 0.14, 0.04);
  glowGold.emissiveColor = new Color3(1.0, 0.72, 0.26);
  const glowWhite = b.makeFlatMaterial('hv_glow_white', [0.96, 0.98, 1.0], 0.14, 0.04);
  glowWhite.emissiveColor = new Color3(0.92, 0.96, 1.0);

  const WALL_H = 5.4;
  const TUN_H = 3.8;
  const ATRIUM_H = 6.4;
  const MEZZ_Y = 2.8;

  const addBlock = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    h = WALL_H,
    mat = wallMarble,
    trimMat = titaniumDark,
  ): void => {
    b.addSolid(name, x0, 0, z0, x1, h, z1, mat, 'concrete', true, true);
    b.addDeco(`${name}_base`, x0 - 0.03, 0, z0 - 0.03, x1 + 0.03, 0.22, z1 + 0.03, titaniumDark, false);
    b.addDeco(`${name}_trim`, x0 - 0.04, h - 0.16, z0 - 0.04, x1 + 0.04, h + 0.04, z1 + 0.04, trimMat, false);
  };

  const addCeilingLedBar = (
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
    const hw = alongX ? 0.92 : 0.14;
    const hd = alongX ? 0.14 : 0.92;
    b.addDeco(`${id}_hous`, cx - hw, ceilingBottomY - 0.05, cz - hd, cx + hw, ceilingBottomY, cz + hd, titaniumDark, false);
    if (!shootable) {
      const glow = color[2] > color[0] + 0.10 ? glowCyan : color[0] > color[2] + 0.10 ? glowGold : glowWhite;
      b.addDeco(`${id}_tube`, cx - hw + 0.05, ceilingBottomY - 0.08, cz - hd + 0.04, cx + hw - 0.05, ceilingBottomY - 0.045, cz + hd - 0.04, glow, false);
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
      b.addDeco(`${id}_pl`, px0, wy - 0.14, wz - 0.14, px1, wy + 0.14, wz + 0.14, titaniumDark, false);
      b.addDeco(`${id}_ar`, ax0, wy - 0.06, wz - 0.06, ax1, wy + 0.06, wz + 0.06, titaniumDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wx + outSign * 0.15, wy, wz), lookTarget });
    } else {
      const pz0 = outSign > 0 ? wz - 0.05 : wz - 0.07;
      const pz1 = outSign > 0 ? wz + 0.07 : wz + 0.05;
      const az0 = outSign > 0 ? wz - 0.02 : wz - 0.20;
      const az1 = outSign > 0 ? wz + 0.20 : wz + 0.02;
      b.addDeco(`${id}_pl`, wx - 0.14, wy - 0.14, pz0, wx + 0.14, wy + 0.14, pz1, titaniumDark, false);
      b.addDeco(`${id}_ar`, wx - 0.06, wy - 0.06, az0, wx + 0.06, wy + 0.06, az1, titaniumDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wx, wy, wz + outSign * 0.15), lookTarget });
    }
  };

  // =========================================================================
  // 1. FLOORING & ENCLOSED FACILITY PERIMETER WALLS (46m x 38m)
  // =========================================================================
  b.addSolid('hv_floor_main', -23.4, -0.4, -19.4, 23.4, 0.0, 19.4, floorSlate, 'concrete', true, false);
  // Bright polished marble floor inside Central Vault Atrium & Executive Wing
  b.addDeco('hv_fl_atrium', -9.2, 0.004, -7.2, 9.2, 0.012, 7.2, floorMarble, false);
  b.addDeco('hv_fl_exec', 18.0, 0.004, -14.0, 22.8, 0.012, 14.0, floorMarble, false);
  // Subtle brass floor threshold strips marking Vault Atrium approaches
  b.addDeco('hv_brass_n', -9.0, 0.006, -7.25, 9.0, 0.014, -7.08, brassGold, false);
  b.addDeco('hv_brass_s', -9.0, 0.006, 7.08, 9.0, 0.014, 7.25, brassGold, false);

  addBlock('hv_perim_n', -23.5, -19.5, 23.5, -19.0, WALL_H, wallMarble, titaniumLight);
  addBlock('hv_perim_s', -23.5, 19.0, 23.5, 19.5, WALL_H, wallMarble, brassGold);
  addBlock('hv_perim_w', -23.5, -19.0, -23.0, 19.0, WALL_H, wallMarble, titaniumLight);
  addBlock('hv_perim_e', 23.0, -19.0, 23.5, 19.0, WALL_H, wallWood, brassGold);

  // Offset corridor bulkhead baffles (keep corridor fights crisp 10-18m CQB duels!)
  addBlock('hv_baf_n', -1.8, -19.0, 1.8, -16.8, TUN_H, titaniumDark, titaniumLight);
  addBlock('hv_baf_s', -1.8, 16.8, 1.8, 19.0, TUN_H, titaniumDark, brassGold);
  addBlock('hv_baf_w', -23.0, -2.4, -21.2, 0.0, TUN_H, wallMarble, titaniumLight);
  addBlock('hv_baf_e', 21.2, 0.0, 23.0, 2.4, TUN_H, wallWood, brassGold);

  // =========================================================================
  // 2. SOLID ARCHITECTURAL CORRIDOR BLOCKS CARVING THE INDOOR TUNNEL NETWORK
  // =========================================================================
  // NW Server Wing block (separates West Data Tunnel from NW Security Cut at x=-13.6..-9.2)
  addBlock('hv_blk_nw', -18.0, -14.0, -13.6, -4.4, WALL_H, wallMarble, titaniumLight);
  // West Center block (between West Server Passage z=-4.4..0.0 and SW Security Cut z=4.6..9.0!)
  addBlock('hv_blk_w_mid', -18.0, 0.0, -9.2, 4.6, WALL_H, wallMarble, titaniumLight);
  // SW block (split at z=4.6..7.6 by West Framed Breach Cut -> leads into SW Escalator Hall x=-13.6..-9.2!)
  addBlock('hv_blk_sw_out', -18.0, 7.6, -13.6, 14.0, WALL_H, wallMarble, titaniumLight);
  // North mid blocks (split at x=-1.6..1.6 by North Framed Breach Cut into Vault Atrium!)
  addBlock('hv_blk_n_w', -9.2, -14.0, -1.6, -7.2, WALL_H, wallMarble, titaniumLight);
  addBlock('hv_blk_n_e', 1.6, -14.0, 4.8, -7.2, WALL_H, wallMarble, brassGold);
  // NE block (separates NE Briefing Cut x=4.8..9.2 from East Executive Hallway x=18.0..23.0; East Cut runs z=-10.2..-7.2!)
  addBlock('hv_blk_ne_n', 9.2, -14.0, 18.0, -10.2, WALL_H, wallWood, brassGold);
  // East Atrium Wall block (x=9.2..18.0, z=-7.2..7.2 — clean uninterrupted backing for East 2F Executive Mezzanine!)
  addBlock('hv_blk_e_atrium', 9.2, -7.2, 18.0, 7.2, WALL_H, wallWood, brassGold);
  // SE block (separates SE Turnstile Hall x=4.8..9.2 from East Executive Hallway; SE Passage runs z=7.2..10.4!)
  addBlock('hv_blk_se_s', 9.2, 10.4, 18.0, 14.0, WALL_H, wallWood, brassGold);
  // South center blocks (split at x=-1.7..1.7 by South Glass Metro Airlock Corridor!)
  addBlock('hv_blk_s_w', -9.2, 7.2, -1.7, 14.0, WALL_H, wallMarble, brassGold);
  addBlock('hv_blk_s_e', 1.7, 7.2, 4.8, 14.0, WALL_H, wallWood, brassGold);

  // =========================================================================
  // 3. 100% ENCLOSED CEILINGS, METRO SUBWAY COLUMNS & SKYLIGHT ATRIUM BEAMS
  // =========================================================================
  b.addSolid('hv_roof_n', -23.2, TUN_H, -19.2, 23.2, TUN_H + 0.30, -13.8, ceilingAcoustic, 'concrete', false, true);
  b.addSolid('hv_roof_s', -23.2, TUN_H, 13.8, 23.2, TUN_H + 0.30, 19.2, ceilingAcoustic, 'concrete', false, true);
  b.addSolid('hv_roof_w', -23.2, TUN_H, -13.8, -17.8, TUN_H + 0.30, 13.8, ceilingAcoustic, 'concrete', false, true);
  b.addSolid('hv_roof_e', 17.8, TUN_H, -13.8, 23.2, TUN_H + 0.30, 13.8, ceilingAcoustic, 'concrete', false, true);
  // Enclosed roofs over EVERY interior branch hallway
  b.addSolid('hv_roof_nw_w', -18.0, TUN_H, -14.0, -9.2, TUN_H + 0.30, 14.0, ceilingAcoustic, 'concrete', false, true);
  b.addSolid('hv_roof_n_cut', -9.2, TUN_H, -14.0, 9.2, TUN_H + 0.30, -7.2, ceilingAcoustic, 'concrete', false, true);
  b.addSolid('hv_roof_s_cut', -9.2, TUN_H, 7.2, 9.2, TUN_H + 0.30, 14.0, ceilingAcoustic, 'concrete', false, true);
  b.addSolid('hv_roof_e_br', 9.2, TUN_H, -14.0, 18.0, TUN_H + 0.30, 14.0, ceilingAcoustic, 'concrete', false, true);

  // Structural architectural ceiling soffit ribs inside every corridor
  for (const rx of [-16.0, -10.0, -4.5, 4.5, 10.0, 16.0]) {
    b.addDeco(`hv_rib_n_${rx}`, rx - 0.16, TUN_H - 0.22, -19.0, rx + 0.16, TUN_H, -14.0, titaniumDark, false);
    b.addDeco(`hv_rib_s_${rx}`, rx - 0.16, TUN_H - 0.22, 14.0, rx + 0.16, TUN_H, 19.0, titaniumDark, false);
  }
  for (const rz of [-11.0, -4.5, 4.5, 11.0]) {
    b.addDeco(`hv_rib_w_${rz}`, -23.0, TUN_H - 0.22, rz - 0.16, -18.0, TUN_H, rz + 0.16, titaniumDark, false);
    b.addDeco(`hv_rib_e_${rz}`, 18.0, TUN_H - 0.22, rz - 0.16, 23.0, TUN_H, rz + 0.16, brassGold, false);
  }

  // Cylindrical titanium Metro Transit pilasters alternating cleanly along South Metro walls (open sprint lane!)
  for (const [cx, cz] of [[-15.2, 14.55], [-7.2, 18.45], [7.2, 14.55], [15.2, 18.45]] as const) {
    b.addCylinder({ name: `hv_metro_col_${cx}`, x: cx, y: 0, z: cz, height: TUN_H, diameter: 0.64, mat: titaniumLight, grounded: true, collider: true, tessellation: 12, includeInNav: true });
    b.addCylinder({ name: `hv_metro_ring_${cx}`, x: cx, y: 2.8, z: cz, height: 0.14, diameter: 0.72, mat: brassGold, tessellation: 12 });
  }

  // Skylit Glass Atrium upper clerestory frame (6.4m dramatic high ceiling over Central Vault!)
  b.addDeco('hv_atrium_n', -9.6, WALL_H, -7.6, 9.6, ATRIUM_H, -7.2, titaniumDark, false);
  b.addDeco('hv_atrium_s', -9.6, WALL_H, 7.2, 9.6, ATRIUM_H, 7.6, titaniumDark, false);
  b.addDeco('hv_atrium_w', -9.6, WALL_H, -7.2, -9.2, ATRIUM_H, 7.2, titaniumDark, false);
  b.addDeco('hv_atrium_e', 9.2, WALL_H, -7.2, 9.6, ATRIUM_H, 7.2, titaniumDark, false);
  for (const ax of [-5.2, 0.0, 5.2]) {
    b.addDeco(`hv_sky_beam_${ax}`, ax - 0.14, ATRIUM_H - 0.30, -7.2, ax + 0.14, ATRIUM_H, 7.2, titaniumLight, true);
  }
  b.addDeco('hv_sky_cross', -9.2, ATRIUM_H - 0.26, -0.14, 9.2, ATRIUM_H, 0.14, brassGold, false);

  // =========================================================================
  // 4. CENTRAL PASS-THROUGH GOLD VAULT CORE & EAST 2F EXECUTIVE MEZZANINE
  // =========================================================================
  // Armored Titanium Vault Tunnel right in the center of the Atrium (open North & South!)
  b.addSolid('hv_vault_w', -3.0, 0, -2.6, -2.2, 3.6, 2.6, titaniumDark, 'thin_metal');
  b.addSolid('hv_vault_e', 2.2, 0, -2.6, 3.0, 3.6, 2.6, titaniumDark, 'thin_metal');
  b.addSolid('hv_vault_roof', -3.0, 3.6, -2.6, 3.0, 4.05, 2.6, titaniumLight, 'thin_metal', false, false);
  b.addDeco('hv_vault_crown', -3.08, 3.92, -2.68, 3.08, 4.10, 2.68, brassGold, false);
  // Signature circular Bank Vault Door mounted prominently on the North Atrium wall facing +Z + Gold Bullion inside vault!
  b.addBankVaultDoor('hv_vault_door_n', -5.4, 0, -7.18, '+z', titaniumLight, brassGold);
  b.addGoldBullionPallet('hv_bullion_core', 1.15, 0, 0.0, wallWood, brassGold, titaniumDark);

  // East-Wall 2F Executive Mezzanine (y = 2.8m) spanning x=6.6..9.2, z=-2.2..+2.2 with twin marble staircases!
  b.addSolid('hv_mezz_deck', 6.6, MEZZ_Y - 0.22, -2.2, 9.2, MEZZ_Y, 2.2, floorMarble, 'concrete');
  b.addSolid('hv_mezz_post_n', 6.6, 0, -2.2, 6.95, MEZZ_Y - 0.22, -1.85, titaniumDark, 'thin_metal');
  b.addSolid('hv_mezz_post_s', 6.6, 0, 1.85, 6.95, MEZZ_Y - 0.22, 2.2, titaniumDark, 'thin_metal');
  b.addSolid('hv_mezz_rail_n', 6.6, MEZZ_Y, -2.2, 6.82, MEZZ_Y + 0.96, -0.7, wallMarble, 'concrete');
  b.addSolid('hv_mezz_rail_s', 6.6, MEZZ_Y, 0.7, 6.82, MEZZ_Y + 0.96, 2.2, wallMarble, 'concrete');
  b.addDeco('hv_mezz_bar', 6.64, MEZZ_Y + 0.92, -2.2, 6.80, MEZZ_Y + 1.00, 2.2, brassGold, false);

  b.addStaircase({
    name: 'hv_stair_mezz_n',
    x0: 6.8,
    z0: -7.0,
    x1: 9.0,
    z1: -2.2,
    yLow: 0,
    yHigh: MEZZ_Y,
    riseAxis: '+z',
    treadMat: floorMarble,
    railMat: brassGold,
    railSides: 'min',
  });
  b.addStaircase({
    name: 'hv_stair_mezz_s',
    x0: 6.8,
    z0: 2.2,
    x1: 9.0,
    z1: 7.0,
    yLow: 0,
    yHigh: MEZZ_Y,
    riseAxis: '-z',
    treadMat: floorMarble,
    railMat: brassGold,
    railSides: 'min',
  });

  // =========================================================================
  // 5. 3 FRAMED BREACHABLE SOFT WALLS, 2 SHATTERABLE GLASS PANES & 7 VOXELS
  // =========================================================================
  b.addSoftWall({ id: 'hv_soft_n_mid', position: new Vector3(0, 0, -10.6), width: 3.2, height: 2.8, yawRad: 0 });
  b.addSolid('hv_soft_n_hdr', -1.6, 2.8, -10.85, 1.6, TUN_H, -10.35, titaniumDark, 'thin_metal', false);

  b.addSoftWall({ id: 'hv_soft_w_s', position: new Vector3(-15.8, 0, 6.1), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('hv_soft_w_hdr', -16.05, 2.8, 4.6, -15.55, TUN_H, 7.6, titaniumDark, 'thin_metal', false);

  b.addSoftWall({ id: 'hv_soft_e_n', position: new Vector3(13.6, 0, -8.7), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('hv_soft_e_hdr', 13.35, 2.8, -10.2, 13.85, TUN_H, -7.2, titaniumDark, 'thin_metal', false);

  // Shatterable Glass Security Partitions (South Metro Airlock + West Server Airlock)
  b.addGlassPartition({ id: 'hv_glass_s_mid', position: new Vector3(0, 1.4, 10.6), width: 3.4, height: 2.8, yawRad: 0, frameMat: titaniumDark, floorY: 0, ceilingY: TUN_H });
  b.addSolid('hv_glass_s_hdr', -1.7, 2.8, 10.45, 1.7, TUN_H, 10.75, titaniumDark, 'thin_metal', false);

  b.addGlassPartition({ id: 'hv_glass_w_mid', position: new Vector3(-13.6, 1.4, -2.2), width: 4.4, height: 2.8, yawRad: Math.PI * 0.5, frameMat: titaniumDark, floorY: 0, ceilingY: TUN_H });
  b.addSolid('hv_glass_w_hdr', -13.75, 2.8, -4.4, -13.45, TUN_H, 0.0, titaniumDark, 'thin_metal', false);

  // 7 All-Material Destructible Voxel Covers (marble, concrete, wood)
  b.addDestructibleMaterial({ id: 'hv_vox_n_w', x0: -9.6, y0: 0, z0: -16.7, x1: -7.4, y1: 1.38, z1: -16.22, materialKind: 'marble', material: wallMarble });
  b.addDestructibleMaterial({ id: 'hv_vox_n_e', x0: 7.4, y0: 0, z0: -16.7, x1: 9.6, y1: 1.38, z1: -16.22, materialKind: 'marble', material: wallMarble });
  b.addDestructibleConcrete({ id: 'hv_vox_w_n', x0: -21.2, y0: 0, z0: -8.6, x1: -19.2, y1: 1.38, z1: -8.1, material: wallMarble });
  b.addDestructibleMaterial({ id: 'hv_vox_e_s', x0: 19.2, y0: 0, z0: 6.4, x1: 21.2, y1: 1.42, z1: 6.86, materialKind: 'wood', material: wallWood });
  b.addDestructibleMaterial({ id: 'hv_vox_atr_w', x0: -6.2, y0: 0, z0: -1.4, x1: -5.72, y1: 1.38, z1: 1.2, materialKind: 'marble', material: wallMarble });
  b.addDestructibleMaterial({ id: 'hv_vox_atr_s', x0: -4.2, y0: 0, z0: 4.4, x1: -2.0, y1: 1.38, z1: 4.88, materialKind: 'marble', material: wallMarble });
  b.addDestructibleConcrete({ id: 'hv_vox_s_mid', x0: 10.2, y0: 0, z0: 16.0, x1: 12.4, y1: 1.38, z1: 16.5, material: wallMarble });

  // =========================================================================
  // 6. TACTICAL INTERIOR PROPS (SERVER RACKS, SOFAS, TERMINALS & PLANTERS)
  // =========================================================================
  b.addSketchfabServerRack('hv_srv_w1', -18.7, 0, -11.4, -Math.PI * 0.5);
  b.addSketchfabServerRack('hv_srv_w2', -18.7, 0, 2.2, -Math.PI * 0.5);
  b.addSketchfabServerRack('hv_srv_nw', -12.9, 0, -11.6, Math.PI * 0.5);
  b.addSketchfabSecurityTerminal('hv_term_n', -14.8, 0, -18.2, 0);
  b.addSketchfabSecurityTerminal('hv_term_ne', 7.0, 0, -11.6, Math.PI);
  b.addTacticalSofa('hv_sofa_e1', 18.8, 0, -4.0, Math.PI * 0.5);
  b.addTacticalSofa('hv_sofa_e2', 18.8, 0, 4.0, Math.PI * 0.5);
  b.addTacticalSofa('hv_sofa_atr', -5.4, 0, 5.8, Math.PI);
  b.addEditedJerseyBarrier('hv_jb_sw', new Vector3(-19.8, 0, 14.8), 0.32);
  b.addEditedJerseyBarrier('hv_jb_se', new Vector3(19.8, 0, 14.8), -0.32);
  b.addSketchfabPalletCrates('hv_cr_s', -11.4, 0, 11.4, 0.18);

  // =========================================================================
  // 7. 8 DYNAMIC HAVOK CLUTTER PROPS
  // =========================================================================
  b.addClutter('hv_ext_n', 'extinguisher', new Vector3(4.2, 0, -18.2), -0.2);
  b.addClutter('hv_ext_atr', 'extinguisher', new Vector3(-3.4, 0, -2.0), 0.4);
  b.addClutter('hv_ext_s', 'extinguisher', new Vector3(-4.2, 0, 18.2), 0.2);

  b.addTacticalDeskOrTable('hv_desk_nw', -12.8, 0, -6.4, -11.4, 0.78, -5.7, wallWood, titaniumDark);
  b.addClutter('hv_mon_nw', 'monitor', new Vector3(-12.1, 0.78, -6.05), 0);
  b.addClutter('hv_chair_nw', 'office_chair', new Vector3(-12.1, 0, -5.05), Math.PI);

  b.addClutter('hv_crate_ne', 'crate', new Vector3(20.6, 0, -16.6), 0.25);
  b.addClutter('hv_crate_sw', 'crate', new Vector3(-20.4, 0, 10.6), -0.2);
  b.addClutter('hv_crate_se', 'crate', new Vector3(14.8, 0, 8.8), 0.35);

  // =========================================================================
  // 8. 4 FLUSH ARCHITECTURAL WALL SIGNS (CLEAR SIGHTLINES)
  // =========================================================================
  b.addWallSign({ name: 'hv_sign_atr_n', x: -5.2, y: 4.55, z: -7.18, yawRad: 0, title: 'VAULT ATRIUM', subtitle: 'GOLD CORE · 2F MEZZANINE', width: 3.4, height: 0.74, accentHex: '#eab308' });
  b.addWallSign({ name: 'hv_sign_atr_s', x: -5.2, y: 4.55, z: 7.18, yawRad: Math.PI, title: 'METRO TRANSIT', subtitle: 'SOUTH CONCOURSE', width: 3.4, height: 0.74, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'hv_sign_w_srv', x: -22.98, y: 2.95, z: -4.2, yawRad: Math.PI * 0.5, title: 'SERVER TUNNEL', subtitle: 'DATA CORE · AIRLOCK', width: 3.0, height: 0.66, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'hv_sign_e_exec', x: 22.98, y: 2.95, z: -3.2, yawRad: -Math.PI * 0.5, title: 'EXECUTIVE WING', subtitle: 'BRIEFING & VAULT ACCESS', width: 3.0, height: 0.66, accentHex: '#f59e0b' });

  // =========================================================================
  // 9. PRACTICAL LINEAR LED COVE LIGHTING (COOL CYAN W/N · WARM GOLD E/S)
  // =========================================================================
  addCeilingLedBar('hv_l_n_w', -11.0, TUN_H, -16.4, true, [0.76, 0.94, 1.0], 2.5, 16.0, true);
  addCeilingLedBar('hv_l_s_c', 0.0, TUN_H, 16.0, true, [1.0, 0.88, 0.68], 2.5, 16.0, true);
  addCeilingLedBar('hv_l_vault', 0.0, 3.6, 0.0, false, [1.0, 0.86, 0.56], 2.4, 12.0, true);

  addCeilingLedBar('hv_l_n_e', 11.0, TUN_H, -16.4, true, [0.80, 0.94, 1.0], 2.3, 16.0, false);
  addCeilingLedBar('hv_l_w_n', -20.4, TUN_H, -6.0, false, [0.74, 0.92, 1.0], 2.3, 15.0, false);
  addCeilingLedBar('hv_l_w_s', -20.4, TUN_H, 6.0, false, [0.78, 0.94, 1.0], 2.3, 15.0, false);
  addCeilingLedBar('hv_l_e_n', 20.4, TUN_H, -6.0, false, [1.0, 0.86, 0.64], 2.3, 15.0, false);
  addCeilingLedBar('hv_l_e_s', 20.4, TUN_H, 6.0, false, [1.0, 0.86, 0.64], 2.3, 15.0, false);
  addCeilingLedBar('hv_l_sw_br', -11.4, TUN_H, 10.6, false, [0.82, 0.94, 1.0], 2.1, 13.0, false);
  addCeilingLedBar('hv_l_ne_br', 7.0, TUN_H, -10.6, false, [1.0, 0.88, 0.68], 2.1, 13.0, false);

  b.addRoomLight({ id: 'hv_atr_sky_w', position: new Vector3(-4.2, 5.4, 0.0), color: [0.92, 0.96, 1.0], intensity: 2.8, range: 22.0, shootableFixture: false });
  b.addRoomLight({ id: 'hv_atr_sky_e', position: new Vector3(4.2, 5.4, 0.0), color: [1.0, 0.94, 0.84], intensity: 2.8, range: 22.0, shootableFixture: false });

  // =========================================================================
  // 10. 4 FLUSH CCTVS, ACOUSTIC ROOMS, 16 SPAWNS & 28 CORRIDOR WAYPOINTS
  // =========================================================================
  addWallCctv('hv_cam_n', 'CAM 01 NORTH CONCOURSE', -18.5, 3.3, -18.8, 'z', 1, new Vector3(-5.0, 1.2, -16.2));
  addWallCctv('hv_cam_atr', 'CAM 02 VAULT ATRIUM', -9.2, 4.3, 5.6, 'x', 1, new Vector3(0.0, 1.4, 0.0));
  addWallCctv('hv_cam_e', 'CAM 03 EXECUTIVE HALL', 23.0, 3.3, -11.0, 'x', -1, new Vector3(20.4, 1.2, 0.0));
  addWallCctv('hv_cam_s', 'CAM 04 METRO TRANSIT', 18.0, 3.3, 18.8, 'z', -1, new Vector3(4.0, 1.2, 16.2));

  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['hv_mezz_2f', '2F EXECUTIVE MEZZANINE', '2F', 6.4, 2.5, -2.6, 9.2, ATRIUM_H, 2.6],
    ['hv_vault_core', 'ARMORED GOLD VAULT', '1F', -2.6, 0, -2.6, 2.6, 3.6, 2.6],
    ['hv_atrium', 'CENTRAL VAULT ATRIUM', '1F', -9.2, 0, -7.2, 9.2, ATRIUM_H, 7.2],
    ['hv_n_conc', 'NORTH SECURITY CONCOURSE', '1F', -23.0, 0, -19.0, 23.0, TUN_H, -14.0],
    ['hv_s_metro', 'SOUTH METRO TUNNEL', '1F', -23.0, 0, 14.0, 23.0, TUN_H, 19.0],
    ['hv_w_srv', 'WEST SERVER TUNNEL', '1F', -23.0, 0, -14.0, -18.0, TUN_H, 14.0],
    ['hv_e_exec', 'EAST EXECUTIVE HALLWAY', '1F', 18.0, 0, -14.0, 23.0, TUN_H, 14.0],
    ['hv_nw_cut', 'NW SERVER AIRLOCK', '1F', -18.0, 0, -14.0, -9.2, TUN_H, 0.0],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: 'concrete' });
  }

  const portals: Array<[string, string, string, [number, number, number]]> = [
    ['p_n_w', 'hv_n_conc', 'hv_w_srv', [-20.4, 1.5, -14.0]],
    ['p_n_e', 'hv_n_conc', 'hv_e_exec', [20.4, 1.5, -14.0]],
    ['p_s_w', 'hv_s_metro', 'hv_w_srv', [-20.4, 1.5, 14.0]],
    ['p_s_e', 'hv_s_metro', 'hv_e_exec', [20.4, 1.5, 14.0]],
    ['p_n_nw', 'hv_n_conc', 'hv_nw_cut', [-11.4, 1.5, -14.0]],
    ['p_w_nw', 'hv_w_srv', 'hv_nw_cut', [-18.0, 1.5, -2.2]],
    ['p_nw_atr', 'hv_nw_cut', 'hv_atrium', [-9.2, 1.5, -2.2]],
    ['p_n_ne', 'hv_n_conc', 'hv_atrium', [7.0, 1.5, -10.6]],
    ['p_s_sw', 'hv_s_metro', 'hv_atrium', [-11.4, 1.5, 10.6]],
    ['p_s_se', 'hv_s_metro', 'hv_atrium', [7.0, 1.5, 10.6]],
    ['p_e_se', 'hv_e_exec', 'hv_atrium', [14.0, 1.5, 8.8]],
    ['p_atr_v_n', 'hv_atrium', 'hv_vault_core', [0.0, 1.5, -2.6]],
    ['p_atr_v_s', 'hv_atrium', 'hv_vault_core', [0.0, 1.5, 2.6]],
    ['p_atr_mezz', 'hv_atrium', 'hv_mezz_2f', [7.8, 2.8, 0.0]],
  ];
  for (const [id, roomA, roomB, pos] of portals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'hv_sp_atk_nw', label: 'NW CONCOURSE', team: 'attacker', position: new Vector3(-20.4, 0.02, -16.4), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_n_w', label: 'NORTH CONCOURSE W', team: 'attacker', position: new Vector3(-12.2, 0.02, -16.4), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_w_n', label: 'SERVER TUNNEL N', team: 'attacker', position: new Vector3(-20.4, 0.02, -11.4), yawRad: Math.PI },
    { id: 'hv_sp_atk_w_s', label: 'SERVER TUNNEL S', team: 'attacker', position: new Vector3(-20.4, 0.02, 5.4), yawRad: 0 },
    { id: 'hv_sp_atk_sw', label: 'SW METRO TURN', team: 'attacker', position: new Vector3(-20.4, 0.02, 16.8), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_s_w', label: 'METRO TUNNEL W', team: 'attacker', position: new Vector3(-11.4, 0.02, 16.4), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_nw_cut', label: 'NW SERVER HALL', team: 'attacker', position: new Vector3(-11.4, 0.02, -9.2), yawRad: Math.PI },
    { id: 'hv_sp_atk_sw_cut', label: 'SW ESCALATOR HALL', team: 'attacker', position: new Vector3(-11.4, 0.02, 8.8), yawRad: 0 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'hv_sp_def_ne', label: 'NE CONCOURSE', team: 'defender', position: new Vector3(20.4, 0.02, -14.8), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_n_e', label: 'NORTH CONCOURSE E', team: 'defender', position: new Vector3(13.2, 0.02, -16.4), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_e_n', label: 'EXECUTIVE HALL N', team: 'defender', position: new Vector3(20.6, 0.02, -8.8), yawRad: Math.PI },
    { id: 'hv_sp_def_e_s', label: 'EXECUTIVE HALL S', team: 'defender', position: new Vector3(20.6, 0.02, 10.6), yawRad: 0 },
    { id: 'hv_sp_def_se', label: 'SE METRO TURN', team: 'defender', position: new Vector3(20.4, 0.02, 16.8), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_s_e', label: 'METRO TUNNEL E', team: 'defender', position: new Vector3(13.8, 0.02, 16.4), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_se_cut', label: 'SE TURNSTILE HALL', team: 'defender', position: new Vector3(7.0, 0.02, 10.6), yawRad: 0 },
    { id: 'hv_sp_def_mezz', label: '2F MEZZANINE', team: 'defender', position: new Vector3(7.9, MEZZ_Y + 0.02, 0.0), yawRad: Math.PI * 0.5 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-20.4, 0.14, -16.4), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(20.4, 0.14, 16.6), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(0.0, 0.14, 15.2), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'hv_circuit_core',
      label: 'Gold Vault Core & Metro Tunnels',
      floorLabel: '1F',
      siteA: { callout: '1F ARMORED GOLD VAULT', floor: '1F', center: new Vector3(-0.6, 0, 0.0), radiusM: 2.6 },
      siteB: { callout: '1F SOUTH METRO TUNNEL', floor: '1F', center: new Vector3(-3.0, 0, 15.2), radiusM: 2.8 },
      defenderSpawns,
    },
    false,
  );

  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_hv_nw', '1F', 'roam', -20.4, 0, -16.2],
    ['wp_hv_n1', '1F', 'roam', -11.4, 0, -16.2],
    ['wp_hv_n2', '1F', 'roam', -4.2, 0, -15.4],
    ['wp_hv_n3', '1F', 'roam', 4.2, 0, -15.4],
    ['wp_hv_n4', '1F', 'roam', 12.6, 0, -16.2],
    ['wp_hv_ne', '1F', 'roam', 20.4, 0, -15.2],
    ['wp_hv_e1', '1F', 'roam', 20.4, 0, -7.8],
    ['wp_hv_e2', '1F', 'roam', 20.2, 0, 0.0],
    ['wp_hv_e3', '1F', 'roam', 20.4, 0, 9.2],
    ['wp_hv_se', '1F', 'roam', 20.4, 0, 16.6],
    ['wp_hv_s1', '1F', 'roam', 11.4, 0, 17.4],
    ['wp_hv_s2', '1F', 'roam', 4.0, 0, 15.4],
    ['wp_hv_s3', '1F', 'roam', -4.0, 0, 15.4],
    ['wp_hv_s4', '1F', 'roam', -11.4, 0, 16.4],
    ['wp_hv_sw', '1F', 'roam', -20.4, 0, 16.6],
    ['wp_hv_w1', '1F', 'roam', -20.4, 0, 6.2],
    ['wp_hv_w2', '1F', 'roam', -20.2, 0, -2.2],
    ['wp_hv_w3', '1F', 'roam', -20.4, 0, -10.8],
    ['wp_hv_nw_cut', '1F', 'approach', -11.4, 0, -9.2],
    ['wp_hv_w_air', '1F', 'approach', -15.6, 0, -2.2],
    ['wp_hv_ne_cut', '1F', 'approach', 7.0, 0, -10.0],
    ['wp_hv_se_cut', '1F', 'approach', 7.0, 0, 10.2],
    ['wp_hv_se_pass', '1F', 'approach', 13.8, 0, 8.8],
    ['wp_hv_sw_cut', '1F', 'approach', -11.4, 0, 9.6],
    ['wp_hv_atr_n', '1F', 'anchor', -0.4, 0, -4.6],
    ['wp_hv_vault_c', '1F', 'anchor', -0.5, 0, 0.0],
    ['wp_hv_atr_s', '1F', 'anchor', -0.4, 0, 4.8],
    ['wp_hv_mezz_c', '2F', 'anchor', 7.9, MEZZ_Y, 0.0],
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
