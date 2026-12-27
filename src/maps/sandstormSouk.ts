import { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { forgeMultiChannelPbrMaterial } from '../engine/pbrMaterialForge';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * MIRAGE RALLY — Continuous Golden-Hour Desert Kasbah & Souk Circuit (64m x 52m)
 */
export function buildSandstormSoukMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'sandstorm_souk', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0040;
  scene.fogColor = new Color3(0.74, 0.59, 0.42);

  const registerForged = (
    name: string,
    kind: Parameters<typeof forgeMultiChannelPbrMaterial>[2],
    opts: Parameters<typeof forgeMultiChannelPbrMaterial>[3],
    castShadow = false,
  ): PBRMaterial => {
    const bundle = forgeMultiChannelPbrMaterial(scene, `ss_${name}`, kind, opts);
    b.registerMaterial(bundle.material, bundle.textures, castShadow);
    return bundle.material;
  };

  const floorSand = registerForged(
    'floor_sand',
    'wet_concrete_floor',
    { baseHex: '#b48f62', accentHex: '#6c5032', seed: 401, size: 256, normalStrength: 1.85, uvScale: 0.72 },
    false,
  );
  floorSand.roughness = 0.90;
  floorSand.specularIntensity = 0.16;

  const floorTile = registerForged(
    'floor_tile',
    'tactical_brick',
    { baseHex: '#a56e4c', accentHex: '#4f301e', seed: 409, size: 256, normalStrength: 1.5, uvScale: 0.90 },
    false,
  );
  floorTile.roughness = 0.82;

  const wallSandstone = registerForged(
    'wall_sandstone',
    'formwork_concrete',
    { baseHex: '#cc9f68', accentHex: '#775632', seed: 419, size: 256, normalStrength: 2.6, uvScale: 0.68 },
    true,
  );
  wallSandstone.roughness = 0.88;

  const wallTerracotta = registerForged(
    'wall_terracotta',
    'tactical_brick',
    { baseHex: '#aa5b3e', accentHex: '#4a2315', seed: 421, size: 256, normalStrength: 2.8, uvScale: 0.85 },
    true,
  );
  wallTerracotta.roughness = 0.86;

  const woodCedar = registerForged(
    'wood_cedar',
    'plywood_softwall',
    { baseHex: '#7d502d', accentHex: '#352010', seed: 431, size: 256, normalStrength: 2.5, uvScale: 0.95 },
    true,
  );

  const shutterSteel = registerForged(
    'shutter_steel',
    'brushed_metal_trim',
    { baseHex: '#343b42', accentHex: '#171b1f', seed: 433, size: 256, normalStrength: 0.85, uvScale: 0.95 },
    true,
  );

  const brassBronze = registerForged(
    'brass_bronze',
    'brushed_metal_trim',
    { baseHex: '#b8893c', accentHex: '#4d3614', seed: 437, size: 256, normalStrength: 0.70, uvScale: 0.95 },
    false,
  );
  brassBronze.metallic = 0.72;
  brassBronze.roughness = 0.36;

  const ceilingCoffered = registerForged(
    'ceiling_coffered',
    'acoustic_ceiling',
    { baseHex: '#6c4d32', accentHex: '#2f1e10', seed: 439, size: 256, normalStrength: 2.2, uvScale: 0.78 },
    false,
  );

  const clothTeal = registerForged(
    'cloth_teal',
    'tactical_brick',
    { baseHex: '#2c7678', accentHex: '#113a3b', seed: 443, size: 256, normalStrength: 1.4, uvScale: 1.2 },
    false,
  );
  clothTeal.roughness = 0.92;

  const clothCrimson = registerForged(
    'cloth_crimson',
    'tactical_brick',
    { baseHex: '#9e362c', accentHex: '#431410', seed: 449, size: 256, normalStrength: 1.4, uvScale: 1.2 },
    false,
  );
  clothCrimson.roughness = 0.92;

  const makeHdrGlowMat = (name: string, r: number, g: number, bl: number): StandardMaterial => {
    const m = new StandardMaterial(`ss_glow_${name}`, scene);
    m.emissiveColor = new Color3(r, g, bl);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    b.registerMaterial(m);
    return m;
  };
  const glowAmber = makeHdrGlowMat('amber', 2.85, 1.85, 0.78);

  b.addSkyBackdrop('#2e5c8a', '#c9884f', '#ecc28b');

  const addKasbahWall = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial,
  ): void => {
    b.addSolid(name, x0, y0, z0, x1, y1, z1, mat, 'concrete');
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    const eX = alongX ? 0 : 0.04;
    const eZ = alongX ? 0.04 : 0;
    b.addDeco(`${name}_coping`, x0 - eX, y1 - 0.14, z0 - eZ, x1 + eX, y1 + 0.04, z1 + eZ, wallTerracotta, false);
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
    const hw = alongX ? 0.84 : 0.17;
    const hd = alongX ? 0.17 : 0.84;
    b.addDeco(`${id}_hous`, cx - hw, ceilingBottomY - 0.06, cz - hd, cx + hw, ceilingBottomY, cz + hd, shutterSteel, false);
    if (!shootable) {
      b.addDeco(`${id}_tube`, cx - hw + 0.08, ceilingBottomY - 0.10, cz - hd + 0.05, cx + hw - 0.08, ceilingBottomY - 0.06, cz + hd - 0.05, glowAmber, false);
    }
    b.addRoomLight({
      id,
      position: new Vector3(cx, ceilingBottomY - 0.04, cz),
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
    wallFaceX: number,
    wallFaceY: number,
    wallFaceZ: number,
    axis: 'x' | 'z',
    outSign: 1 | -1,
    lookTarget: Vector3,
  ): void => {
    if (axis === 'x') {
      const px0 = outSign > 0 ? wallFaceX - 0.06 : wallFaceX - 0.08;
      const px1 = outSign > 0 ? wallFaceX + 0.08 : wallFaceX + 0.06;
      const ax0 = outSign > 0 ? wallFaceX - 0.02 : wallFaceX - 0.22;
      const ax1 = outSign > 0 ? wallFaceX + 0.22 : wallFaceX + 0.02;
      b.addDeco(`${id}_plate`, px0, wallFaceY - 0.16, wallFaceZ - 0.16, px1, wallFaceY + 0.16, wallFaceZ + 0.16, shutterSteel, false);
      b.addDeco(`${id}_arm`, ax0, wallFaceY - 0.07, wallFaceZ - 0.07, ax1, wallFaceY + 0.07, wallFaceZ + 0.07, shutterSteel, false);
      b.addMapCctv({ id, label, position: new Vector3(wallFaceX + outSign * 0.16, wallFaceY, wallFaceZ), lookTarget });
    } else {
      const pz0 = outSign > 0 ? wallFaceZ - 0.06 : wallFaceZ - 0.08;
      const pz1 = outSign > 0 ? wallFaceZ + 0.08 : wallFaceZ + 0.06;
      const az0 = outSign > 0 ? wallFaceZ - 0.02 : wallFaceZ - 0.22;
      const az1 = outSign > 0 ? wallFaceZ + 0.22 : wallFaceZ + 0.02;
      b.addDeco(`${id}_plate`, wallFaceX - 0.16, wallFaceY - 0.16, pz0, wallFaceX + 0.16, wallFaceY + 0.16, pz1, shutterSteel, false);
      b.addDeco(`${id}_arm`, wallFaceX - 0.07, wallFaceY - 0.07, az0, wallFaceX + 0.07, wallFaceY + 0.07, az1, shutterSteel, false);
      b.addMapCctv({ id, label, position: new Vector3(wallFaceX, wallFaceY, wallFaceZ + outSign * 0.16), lookTarget });
    }
  };

  const WALL_H = 6.6;
  const CORE_H = 5.5;
  const BRIDGE_Y = 3.2;

  b.addSolid('ss_floor_main', -32.2, -0.4, -26.2, 32.2, 0.0, 26.2, floorSand, 'concrete', true, false);
  b.addDeco('ss_fountain_pad', -4.8, 0.004, -9.8, 4.8, 0.012, 9.8, floorTile, false);
  b.addDeco('ss_souk_pad', -13.4, 0.004, -3.4, 13.4, 0.012, 3.4, floorTile, false);
  b.addDeco('ss_arcade_pad', -17.5, 0.004, -25.8, 17.5, 0.012, -20.5, floorTile, false);

  b.addAreaRug('ss_rug_n', -5.2, 0.0, -13.2, 1.2, -11.2, '#9e362c', '#e4a424');
  b.addAreaRug('ss_rug_e', 20.5, 0.0, -5.1, 22.5, 1.1, '#2c7678', '#e4a424');
  b.addAreaRug('ss_rug_w', -22.5, 0.0, -1.1, -20.5, 5.1, '#9e362c', '#e4a424');

  addKasbahWall('perim_north', -32.6, 0, -26.6, 32.6, WALL_H, -26.0, wallSandstone);
  addKasbahWall('perim_south', -32.6, 0, 26.0, 32.6, WALL_H, 26.6, wallSandstone);
  addKasbahWall('perim_west', -32.6, 0, -26.0, -32.0, WALL_H, 26.0, wallSandstone);
  addKasbahWall('perim_east', 32.0, 0, -26.0, 32.6, WALL_H, 26.0, wallSandstone);
  addKasbahWall('corner_nw', -32.0, 0, -26.0, -28.0, WALL_H, -22.2, wallTerracotta);
  addKasbahWall('corner_ne', 28.0, 0, -26.0, 32.0, WALL_H, -22.2, wallTerracotta);
  addKasbahWall('corner_sw', -32.0, 0, 22.2, -28.0, WALL_H, 26.0, wallTerracotta);
  addKasbahWall('corner_se', 28.0, 0, 22.2, 32.0, WALL_H, 26.0, wallTerracotta);

  // CENTRAL INFIELD CORE
  addKasbahWall('core_nw_n', -13.0, 0, -9.5, -4.5, CORE_H, -8.8, wallSandstone);
  addKasbahWall('core_nw_w', -13.0, 0, -8.8, -12.3, CORE_H, -3.0, wallTerracotta);
  addKasbahWall('core_nw_s', -12.3, 0, -3.7, -4.5, CORE_H, -3.0, wallSandstone);
  addKasbahWall('core_nw_e', -5.2, 0, -8.8, -4.5, CORE_H, -3.7, wallTerracotta);
  b.addSolid('core_nw_roof', -13.1, CORE_H, -9.6, -4.4, CORE_H + 0.35, -3.0, wallSandstone, 'concrete', false);

  addKasbahWall('core_ne_n', 4.5, 0, -9.5, 13.0, CORE_H, -8.8, wallSandstone);
  addKasbahWall('core_ne_e', 12.3, 0, -8.8, 13.0, CORE_H, -3.0, wallTerracotta);
  addKasbahWall('core_ne_s', 4.5, 0, -3.7, 12.3, CORE_H, -3.0, wallSandstone);
  addKasbahWall('core_ne_w', 4.5, 0, -8.8, 5.2, CORE_H, -3.7, wallTerracotta);
  b.addSolid('core_ne_roof', 4.4, CORE_H, -9.6, 13.1, CORE_H + 0.35, -3.0, wallSandstone, 'concrete', false);

  addKasbahWall('core_sw_s', -13.0, 0, 8.8, -4.5, CORE_H, 9.5, wallSandstone);
  addKasbahWall('core_sw_w', -13.0, 0, 3.0, -12.3, CORE_H, 8.8, wallTerracotta);
  addKasbahWall('core_sw_n', -12.3, 0, 3.0, -4.5, CORE_H, 3.7, wallSandstone);
  addKasbahWall('core_sw_e', -5.2, 0, 3.7, -4.5, CORE_H, 8.8, wallTerracotta);
  b.addSolid('core_sw_roof', -13.1, CORE_H, 3.0, -4.4, CORE_H + 0.35, 9.6, wallSandstone, 'concrete', false);

  addKasbahWall('core_se_s', 4.5, 0, 8.8, 13.0, CORE_H, 9.5, wallSandstone);
  addKasbahWall('core_se_e', 12.3, 0, 3.0, 13.0, CORE_H, 8.8, wallTerracotta);
  addKasbahWall('core_se_n', 4.5, 0, 3.0, 12.3, CORE_H, 3.7, wallSandstone);
  addKasbahWall('core_se_w', 4.5, 0, 3.7, 5.2, CORE_H, 8.8, wallTerracotta);
  b.addSolid('core_se_roof', 4.4, CORE_H, 3.0, 13.1, CORE_H + 0.35, 9.6, wallSandstone, 'concrete', false);

  b.addNeoclassicalFountainMonument('ss_fountain_center', 0.0, 0, 0.0, wallSandstone, brassBronze, clothTeal);

  b.addSolid('ss_souk_roof_w', -13.0, 4.2, -3.4, -4.5, 4.55, 3.4, ceilingCoffered, 'concrete', false, false);
  b.addSolid('ss_souk_roof_e', 4.5, 4.2, -3.4, 13.0, 4.55, 3.4, ceilingCoffered, 'concrete', false, false);
  b.addDeco('ss_arch_n', -4.5, 4.25, -9.62, 4.5, 5.50, -8.80, wallTerracotta, false);
  b.addDeco('ss_arch_s', -4.5, 4.25, 8.80, 4.5, 5.50, 9.62, wallTerracotta, false);
  b.addDeco('ss_arch_w', -13.12, 4.20, -3.4, -12.30, 5.45, 3.4, wallTerracotta, false);
  b.addDeco('ss_arch_e', 12.30, 4.20, -3.4, 13.12, 5.45, 3.4, wallTerracotta, false);

  // OUTER CIRCUIT BRANCHES
  addKasbahWall('ss_arc_w', -17.5, 0, -21.0, -11.0, 4.1, -20.3, wallSandstone);
  addKasbahWall('ss_arc_c', -5.5, 0, -21.0, 5.5, 4.1, -20.3, wallTerracotta);
  addKasbahWall('ss_arc_e', 11.0, 0, -21.0, 17.5, 4.1, -20.3, wallSandstone);
  b.addSolid('ss_arc_lint_w', -11.0, 3.1, -21.0, -5.5, 4.1, -20.3, wallTerracotta, 'concrete', false);
  b.addSolid('ss_arc_lint_e', 5.5, 3.1, -21.0, 11.0, 4.1, -20.3, wallTerracotta, 'concrete', false);
  b.addSolid('ss_arc_roof', -17.6, 4.1, -26.0, 17.6, 4.4, -20.2, ceilingCoffered, 'concrete', false, false);
  b.addDeco('ss_awning_w', -16.8, 3.15, -20.3, -11.4, 3.30, -18.5, clothTeal, false);
  b.addDeco('ss_awning_e', 11.4, 3.15, -20.3, 16.8, 3.30, -18.5, clothCrimson, false);
  // Wrought-iron wall-mount corbels + corner stanchions grounding both market awnings cleanly to the arcade facade
  for (const ax of [-16.65, -14.10, -11.55, 11.55, 14.10, 16.65]) {
    b.addDeco(`ss_awn_bar_${ax}`, ax - 0.06, 3.04, -20.3, ax + 0.06, 3.16, -18.55, shutterSteel, false);
    b.addDeco(`ss_awn_corb_${ax}`, ax - 0.06, 2.55, -20.3, ax + 0.06, 3.05, -20.12, shutterSteel, false);
  }
  for (const px of [-16.65, -11.55, 11.55, 16.65]) {
    b.addSolid(`ss_awn_post_${px}`, px - 0.07, 0.0, -18.72, px + 0.07, 3.15, -18.58, woodCedar, 'wood_stud');
  }

  addKasbahWall('ss_w_mesa1', -21.5, 0, -9.5, -17.5, 4.0, -3.5, wallSandstone);
  addKasbahWall('ss_w_mesa2', -28.0, 0, 2.5, -24.0, 4.0, 8.8, wallTerracotta);
  addKasbahWall('ss_e_souk1', 24.0, 0, -8.8, 28.0, 4.0, -2.5, wallTerracotta);
  addKasbahWall('ss_e_souk2', 17.5, 0, 3.5, 21.5, 4.0, 9.5, wallSandstone);

  b.addSolid('ss_rampart_deck', -7.5, BRIDGE_Y - 0.24, 13.5, 7.5, BRIDGE_Y, 19.5, floorTile);
  b.addSolid('ss_ramp_p_nw', -7.5, 0, 13.5, -6.7, BRIDGE_Y - 0.24, 14.3, wallTerracotta);
  b.addSolid('ss_ramp_p_sw', -7.5, 0, 18.7, -6.7, BRIDGE_Y - 0.24, 19.5, wallTerracotta);
  b.addSolid('ss_ramp_p_ne', 6.7, 0, 13.5, 7.5, BRIDGE_Y - 0.24, 14.3, wallTerracotta);
  b.addSolid('ss_ramp_p_se', 6.7, 0, 18.7, 7.5, BRIDGE_Y - 0.24, 19.5, wallTerracotta);
  b.addSolid('ss_ramp_par_n1', -7.5, BRIDGE_Y, 13.5, -2.0, BRIDGE_Y + 1.02, 13.8, wallSandstone);
  b.addSolid('ss_ramp_par_n2', 2.0, BRIDGE_Y, 13.5, 7.5, BRIDGE_Y + 1.02, 13.8, wallSandstone);
  b.addSolid('ss_ramp_par_s1', -7.5, BRIDGE_Y, 19.2, -2.0, BRIDGE_Y + 1.02, 19.5, wallSandstone);
  b.addSolid('ss_ramp_par_s2', 2.0, BRIDGE_Y, 19.2, 7.5, BRIDGE_Y + 1.02, 19.5, wallSandstone);

  b.addStaircase({
    name: 'ss_stair_ramp_w',
    x0: -13.8,
    z0: 16.5,
    x1: -7.5,
    z1: 19.5,
    yLow: 0,
    yHigh: BRIDGE_Y,
    riseAxis: '+x',
    treadMat: wallSandstone,
    railMat: wallTerracotta,
  });
  b.addStaircase({
    name: 'ss_stair_ramp_e',
    x0: 7.5,
    z0: 16.5,
    x1: 13.8,
    z1: 19.5,
    yLow: 0,
    yHigh: BRIDGE_Y,
    riseAxis: '-x',
    treadMat: wallSandstone,
    railMat: wallTerracotta,
  });

  b.addGlassPartition({ id: 'ss_glass_souk_w', position: new Vector3(-8.8, 1.5, -2.8), width: 2.8, height: 2.2, yawRad: 0 });
  b.addGlassPartition({ id: 'ss_glass_souk_e', position: new Vector3(8.8, 1.5, 2.8), width: 2.8, height: 2.2, yawRad: 0 });

  // SOFT WALLS & DESTRUCTIBLE VOXEL COVER
  b.addSoftWall({ id: 'ss_soft_souk_w', position: new Vector3(-12.65, 0, -1.50), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('ss_souk_w_jamb', -13.00, 0, 0.00, -12.30, 4.20, 0.28, wallTerracotta);
  b.addSolid('ss_souk_w_hdr', -13.00, 2.80, -3.00, -12.30, 4.20, 0.00, wallSandstone, 'concrete', false);
  b.addSoftWall({ id: 'ss_soft_souk_e', position: new Vector3(12.65, 0, 1.50), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('ss_souk_e_jamb', 12.30, 0, -0.28, 13.00, 4.20, 0.00, wallTerracotta);
  b.addSolid('ss_souk_e_hdr', 12.30, 2.80, 0.00, 13.00, 4.20, 3.00, wallSandstone, 'concrete', false);
  b.addSoftWall({ id: 'ss_soft_courtyard_n', position: new Vector3(-3.0, 0, -9.15), width: 3.0, height: 2.8, yawRad: 0 });
  b.addSolid('ss_court_jamb', -1.50, 0, -9.50, -1.18, 4.25, -8.80, wallTerracotta);
  b.addSolid('ss_court_header', -4.50, 2.80, -9.50, -1.50, 4.25, -8.80, wallSandstone, 'concrete', false);

  b.addDestructibleMaterial({ id: 'ss_vox_n_w', x0: -11.5, y0: 0, z0: -15.06, x1: -8.9, y1: 1.44, z1: -14.54, materialKind: 'sandstone', material: wallSandstone });
  b.addDestructibleMaterial({ id: 'ss_vox_n_e', x0: 8.9, y0: 0, z0: -15.06, x1: 11.5, y1: 1.44, z1: -14.54, materialKind: 'sandstone', material: wallSandstone });
  b.addDestructibleMaterial({ id: 'ss_vox_w_wood', x0: -27.7, y0: 0, z0: -7.22, x1: -25.3, y1: 1.60, z1: -6.78, materialKind: 'wood', material: woodCedar });
  b.addDestructibleMaterial({ id: 'ss_vox_w_brick', x0: -18.04, y0: 0, z0: 4.0, x1: -17.56, y1: 1.60, z1: 6.4, materialKind: 'brick', material: wallTerracotta });
  b.addDestructibleMaterial({ id: 'ss_vox_s_w', x0: -20.1, y0: 0, z0: 16.24, x1: -17.5, y1: 1.44, z1: 16.76, materialKind: 'sandstone', material: wallSandstone });
  b.addDestructibleMaterial({ id: 'ss_vox_s_e', x0: 17.5, y0: 0, z0: 16.24, x1: 20.1, y1: 1.44, z1: 16.76, materialKind: 'sandstone', material: wallSandstone });
  b.addDestructibleMaterial({ id: 'ss_vox_e_wood', x0: 17.58, y0: 0, z0: -6.4, x1: 18.02, y1: 1.60, z1: -4.0, materialKind: 'wood', material: woodCedar });
  b.addDestructibleMaterial({ id: 'ss_vox_e_brick', x0: 25.3, y0: 0, z0: 5.96, x1: 27.7, y1: 1.60, z1: 6.44, materialKind: 'brick', material: wallTerracotta });
  b.addDestructibleMaterial({ id: 'ss_vox_ramp', x0: -1.1, y0: BRIDGE_Y, z0: 16.26, x1: 1.1, y1: BRIDGE_Y + 1.24, z1: 16.74, materialKind: 'sandstone', material: wallSandstone });
  b.addDestructibleMaterial({ id: 'ss_vox_court', x0: 0.8, y0: 0, z0: 5.56, x1: 2.8, y1: 1.36, z1: 6.04, materialKind: 'sandstone', material: wallSandstone });

  // ABUNDANT DESERT BAZAAR & CONVOY COVER
  b.addSketchfabSandbags('ss_sb_n1', -20.4, 0, -14.8, 0.25);
  b.addSketchfabPalletCrates('ss_cr_n1', -3.2, 0, -16.8, 0.18);
  b.addSketchfabSandbags('ss_sb_n2', 3.6, 0, -13.2, -0.15);
  b.addEditedJerseyBarrier('ss_jb_n1', new Vector3(20.2, 0, -15.4), -0.28);
  b.addSketchfabPalletCrates('ss_cr_arc_w', -13.2, 0, -23.4, 0.12);
  b.addSketchfabOilDrum('ss_dr_arc_c', 0.2, 0, -23.6, 0.4);
  b.addSketchfabPalletCrates('ss_cr_arc_e', 13.2, 0, -23.4, -0.15);

  b.addEditedJerseyBarrier('ss_jb_w1', new Vector3(-28.4, 0, -14.2), Math.PI * 0.42);
  b.addSketchfabOilDrum('ss_dr_w1', -25.4, 0, -1.2, 0.3);
  b.addSketchfabPalletCrates('ss_cr_w1', -15.8, 0, 1.0, 0.2);
  b.addSketchfabSandbags('ss_sb_w1', -21.2, 0, 9.6, 0.22);
  b.addEditedJerseyBarrier('ss_jb_w2', new Vector3(-26.4, 0, 16.5), -0.4);

  b.addSketchfabSandbags('ss_sb_s1', -11.2, 0, 12.6, 0.15);
  b.addEditedJerseyBarrier('ss_jb_s1', new Vector3(-2.6, 0, 16.2), 0.12);
  b.addSketchfabPalletCrates('ss_cr_s1', 3.2, 0, 16.4, -0.18);
  b.addSketchfabSandbags('ss_sb_s2', 11.2, 0, 12.6, -0.15);
  b.addEditedJerseyBarrier('ss_jb_s2', new Vector3(25.0, 0, 17.5), 0.4);
  b.addSketchfabOilDrum('ss_dr_s1', 0.0, 0, 22.8, 0.5);

  b.addSketchfabSandbags('ss_sb_e1', 28.4, 0, -14.0, -Math.PI * 0.42);
  b.addSketchfabPalletCrates('ss_cr_e1', 21.4, 0, -9.8, 0.25);
  b.addSketchfabOilDrum('ss_dr_e1', 25.2, 0, 1.2, 0.4);
  b.addEditedJerseyBarrier('ss_jb_e1', new Vector3(15.8, 0, -1.0), Math.PI * 0.48);
  b.addSketchfabPalletCrates('ss_cr_e2', 28.4, 0, 12.2, -0.2);

  b.addSketchfabOilDrum('ss_dr_souk_w', -7.6, 0, 1.4, 0.2);
  b.addSketchfabOilDrum('ss_dr_souk_e', 7.6, 0, -1.4, 0.5);

  // DYNAMIC HAVOK CLUTTER PROPS (12 GROUNDED)
  b.addClutter('ss_ext_souk_w', 'extinguisher', new Vector3(-10.4, 0, 2.2), 0.2);
  b.addClutter('ss_ext_souk_e', 'extinguisher', new Vector3(10.4, 0, -2.2), -0.2);
  b.addClutter('ss_ext_arc', 'extinguisher', new Vector3(-4.2, 0, -24.4), 0.3);
  b.addClutter('ss_ext_ramp', 'extinguisher', new Vector3(-5.8, 0, 14.6), 0.1);

  b.addTacticalDeskOrTable('ss_desk_arc', 3.75, 0, -24.98, 5.25, 0.78, -24.22, woodCedar, shutterSteel);
  b.addClutter('ss_mon_arc', 'monitor', new Vector3(4.5, 0.78, -24.6), 0);
  b.addClutter('ss_chair_arc', 'office_chair', new Vector3(4.5, 0, -23.5), Math.PI);

  b.addTacticalDeskOrTable('ss_desk_court', -3.7, 0, 5.82, -2.3, 0.78, 6.58, woodCedar, shutterSteel);
  b.addClutter('ss_mon_court', 'monitor', new Vector3(-3.0, 0.78, 6.2), Math.PI * 0.5);
  b.addClutter('ss_chair_court', 'office_chair', new Vector3(-1.9, 0, 6.2), -Math.PI * 0.5);

  b.addClutter('ss_crate_n', 'crate', new Vector3(-14.6, 0, -16.8), 0.3);
  b.addClutter('ss_crate_s', 'crate', new Vector3(-15.5, 0, 23.0), -0.2);
  b.addClutter('ss_crate_e', 'crate', new Vector3(22.4, 0, 12.2), 0.4);
  b.addClutter('ss_crate_br', 'crate', new Vector3(4.2, BRIDGE_Y, 15.0), 0.15);

  // WALL SIGNS (FLUSH 2CM OFF SOLID WALLS)
  b.addWallSign({ name: 'ss_sign_court_n', x: 0.0, y: 4.88, z: -9.64, yawRad: Math.PI, title: 'FOUNTAIN OASIS', subtitle: 'SECTOR 01 · CITADEL CUT', width: 3.6, height: 0.76, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'ss_sign_court_s', x: 0.0, y: 4.88, z: 9.64, yawRad: 0, title: 'KASBAH CITADEL', subtitle: 'SOUTH ENTRY · SOUK', width: 3.6, height: 0.76, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'ss_sign_west', x: -31.98, y: 4.2, z: 0.0, yawRad: Math.PI * 0.5, title: 'CANYON HAIRPIN', subtitle: 'WEST RALLY CIRCUIT', width: 3.6, height: 0.78, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'ss_sign_east', x: 31.98, y: 4.2, z: 0.0, yawRad: -Math.PI * 0.5, title: 'SOUK S-BENDS', subtitle: 'EAST RALLY CIRCUIT', width: 3.6, height: 0.78, accentHex: '#ef4444' });
  b.addWallSign({ name: 'ss_sign_ramp', x: 0.0, y: 5.55, z: 25.98, yawRad: Math.PI, title: 'RAMPART OVERPASS', subtitle: 'CONVOY BACKSTRETCH · 2F', width: 3.8, height: 0.76, accentHex: '#f59e0b' });

  // PRACTICAL LIGHTING (3 FLUSH SHOOTABLE LIGHTS UNDER SOLID ROOFS)
  addCeilingLightBar('ss_l_souk_w', -8.8, 4.2, 0.0, true, [1.0, 0.88, 0.68], 2.5, 16.0, true);
  addCeilingLightBar('ss_l_arc_c', 0.0, 4.1, -23.2, true, [1.0, 0.90, 0.72], 2.5, 16.0, true);
  addCeilingLightBar('ss_l_under_ramp', 0.0, BRIDGE_Y - 0.24, 16.5, true, [1.0, 0.86, 0.66], 2.5, 16.0, true);

  addCeilingLightBar('ss_l_souk_e', 8.8, 4.2, 0.0, true, [1.0, 0.88, 0.68], 2.2, 15.0, false);

  b.addRoomLight({ id: 'ss_sky_n', position: new Vector3(0.0, 6.2, -15.0), color: [1.0, 0.92, 0.78], intensity: 2.3, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_sky_w', position: new Vector3(-25.0, 6.2, 0.0), color: [1.0, 0.90, 0.74], intensity: 2.3, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_sky_e', position: new Vector3(25.0, 6.2, 0.0), color: [1.0, 0.90, 0.74], intensity: 2.3, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_sky_c', position: new Vector3(0.0, 6.0, 0.0), color: [1.0, 0.93, 0.80], intensity: 2.1, range: 18.0, shootableFixture: false });

  // 4 FLUSH WALL-MOUNTED CCTVS, ACOUSTIC ROOMS, 16 SPAWNS & 28 WAYPOINTS
  addWallCctv('ss_cam_north', 'CAM 01 BAZAAR STRAIGHT', -8.8, 4.3, -9.5, 'z', -1, new Vector3(-6.0, 1.2, -17.0));
  addWallCctv('ss_cam_west', 'CAM 02 CANYON HAIRPIN', -32.0, 4.3, -3.5, 'x', 1, new Vector3(-22.0, 1.2, 3.0));
  addWallCctv('ss_cam_south', 'CAM 03 CONVOY ROAD', 8.8, 4.3, 9.5, 'z', 1, new Vector3(4.0, 1.4, 17.5));
  addWallCctv('ss_cam_east', 'CAM 04 SOUK S-BENDS', 32.0, 4.3, 3.5, 'x', -1, new Vector3(22.0, 1.2, -3.0));

  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['ss_rampart_2f', 'RAMPART OVERPASS', '2F', -8.0, 2.9, 13.0, 8.0, WALL_H, 20.0],
    ['ss_fountain', 'FOUNTAIN OASIS', '1F', -4.8, 0, -9.5, 4.8, WALL_H, 9.5],
    ['ss_souk_tun', 'COVERED SOUK', '1F', -13.0, 0, -3.4, 13.0, 4.5, 3.4],
    ['ss_arcade', 'MERCHANT ARCADE', '1F', -17.6, 0, -26.0, 17.6, 4.4, -20.3],
    ['ss_n_bazaar', 'NORTH BAZAAR', '1F', -26.0, 0, -20.3, 26.0, WALL_H, -9.5],
    ['ss_w_canyon', 'CANYON HAIRPIN', '1F', -32.0, 0, -20.0, -13.0, WALL_H, 20.0],
    ['ss_s_convoy', 'CONVOY ROAD', '1F', -26.0, 0, 9.5, 26.0, WALL_H, 26.0],
    ['ss_e_souk', 'SOUK S-BENDS', '1F', 13.0, 0, -20.0, 32.0, WALL_H, 20.0],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: 'concrete' });
  }

  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['p_n_w', 'ss_n_bazaar', 'ss_w_canyon', [-24.0, 1.5, -15.0]],
    ['p_n_e', 'ss_n_bazaar', 'ss_e_souk', [24.0, 1.5, -15.0]],
    ['p_s_w', 'ss_s_convoy', 'ss_w_canyon', [-24.0, 1.5, 15.0]],
    ['p_s_e', 'ss_s_convoy', 'ss_e_souk', [24.0, 1.5, 15.0]],
    ['p_n_fnt', 'ss_n_bazaar', 'ss_fountain', [0.0, 1.5, -9.5]],
    ['p_s_fnt', 'ss_s_convoy', 'ss_fountain', [0.0, 1.5, 9.5]],
    ['p_w_sk', 'ss_w_canyon', 'ss_souk_tun', [-13.0, 1.5, 0.0]],
    ['p_e_sk', 'ss_e_souk', 'ss_souk_tun', [13.0, 1.5, 0.0]],
    ['p_fnt_sk', 'ss_fountain', 'ss_souk_tun', [0.0, 1.5, 0.0]],
    ['p_n_arc', 'ss_n_bazaar', 'ss_arcade', [-8.0, 1.5, -20.5]],
    ['p_s_rmp_w', 'ss_s_convoy', 'ss_rampart_2f', [-11.0, 1.8, 18.0]],
    ['p_s_rmp_e', 'ss_s_convoy', 'ss_rampart_2f', [11.0, 1.8, 18.0]],
  ];
  for (const [id, roomA, roomB, pos] of openPortals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'ss_sp_atk_nw', label: 'NORTHWEST BAZAAR', team: 'attacker', position: new Vector3(-24.8, 0.05, -18.2), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_n_w', label: 'NORTH BAZAAR W', team: 'attacker', position: new Vector3(-6.2, 0.05, -12.6), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_arc_w', label: 'MERCHANT ARCADE W', team: 'attacker', position: new Vector3(-8.2, 0.05, -23.4), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_w_n', label: 'CANYON HAIRPIN N', team: 'attacker', position: new Vector3(-28.8, 0.05, -4.5), yawRad: Math.PI },
    { id: 'ss_sp_atk_w_s', label: 'CANYON HAIRPIN S', team: 'attacker', position: new Vector3(-21.2, 0.05, 3.0), yawRad: Math.PI },
    { id: 'ss_sp_atk_sw', label: 'SOUTHWEST CONVOY', team: 'attacker', position: new Vector3(-24.8, 0.05, 20.0), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_s_w', label: 'CONVOY ROAD W', team: 'attacker', position: new Vector3(-11.5, 0.05, 22.8), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_fnt', label: 'FOUNTAIN OASIS N', team: 'attacker', position: new Vector3(1.8, 0.05, -6.2), yawRad: Math.PI },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'ss_sp_def_ne', label: 'NORTHEAST BAZAAR', team: 'defender', position: new Vector3(24.8, 0.05, -18.2), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_n_e', label: 'NORTH BAZAAR E', team: 'defender', position: new Vector3(6.8, 0.05, -17.4), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_arc_e', label: 'MERCHANT ARCADE E', team: 'defender', position: new Vector3(8.6, 0.05, -23.4), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_e_n', label: 'SOUK S-BENDS N', team: 'defender', position: new Vector3(20.6, 0.05, -5.5), yawRad: Math.PI },
    { id: 'ss_sp_def_e_s', label: 'SOUK S-BENDS S', team: 'defender', position: new Vector3(28.6, 0.05, 3.5), yawRad: 0 },
    { id: 'ss_sp_def_se', label: 'SOUTHEAST CONVOY', team: 'defender', position: new Vector3(24.8, 0.05, 21.0), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_s_e', label: 'CONVOY ROAD E', team: 'defender', position: new Vector3(11.5, 0.05, 22.8), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_rmp_2f', label: 'RAMPART OVERPASS', team: 'defender', position: new Vector3(-3.5, BRIDGE_Y + 0.05, 16.5), yawRad: Math.PI },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-24.8, 0.14, -15.5), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(24.8, 0.14, 15.5), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(0.0, 0.14, 22.5), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'ss_circuit_core',
      label: 'Fountain Oasis & Rampart Road',
      floorLabel: '1F',
      siteA: { callout: '1F FOUNTAIN OASIS', floor: '1F', center: new Vector3(0.0, 0, -4.5), radiusM: 3.0 },
      siteB: { callout: '1F CONVOY ROAD', floor: '1F', center: new Vector3(0.0, 0, 16.5), radiusM: 3.0 },
      defenderSpawns,
    },
    false,
  );

  const loopWaypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_ss_n1', '1F', 'roam', -23.5, 0, -17.5],
    ['wp_ss_n2', '1F', 'roam', -13.0, 0, -12.6],
    ['wp_ss_n3', '1F', 'roam', 0.0, 0, -13.5],
    ['wp_ss_n4', '1F', 'roam', 13.0, 0, -17.5],
    ['wp_ss_ne', '1F', 'roam', 24.5, 0, -17.5],
    ['wp_ss_e1', '1F', 'roam', 20.5, 0, -6.0],
    ['wp_ss_e2', '1F', 'roam', 21.5, 0, 0.5],
    ['wp_ss_e3', '1F', 'roam', 28.0, 0, 8.0],
    ['wp_ss_se', '1F', 'roam', 24.5, 0, 20.5],
    ['wp_ss_s1', '1F', 'roam', 14.0, 0, 22.6],
    ['wp_ss_s2', '1F', 'roam', 0.0, 0, 16.5],
    ['wp_ss_s3', '1F', 'roam', -14.0, 0, 22.6],
    ['wp_ss_sw', '1F', 'roam', -24.5, 0, 20.5],
    ['wp_ss_w1', '1F', 'roam', -21.0, 0, 5.5],
    ['wp_ss_w2', '1F', 'roam', -28.5, 0, -2.0],
    ['wp_ss_w3', '1F', 'roam', -25.0, 0, -11.5],
    ['wp_ss_fnt_n', '1F', 'approach', 2.4, 0, -5.8],
    ['wp_ss_fnt_e', '1F', 'anchor', 3.4, 0, 0.0],
    ['wp_ss_fnt_w', '1F', 'anchor', -3.4, 0, 0.0],
    ['wp_ss_fnt_s', '1F', 'approach', -1.8, 0, 6.2],
    ['wp_ss_sk_w', '1F', 'approach', -8.0, 0, -0.5],
    ['wp_ss_sk_e', '1F', 'approach', 8.0, 0, 0.5],
    ['wp_ss_arc_w', '1F', 'roam', -8.0, 0, -23.4],
    ['wp_ss_arc_e', '1F', 'roam', 8.5, 0, -23.4],
    ['wp_ss_rmp_w', '2F', 'anchor', -4.2, BRIDGE_Y, 16.5],
    ['wp_ss_rmp_e', '2F', 'anchor', 4.2, BRIDGE_Y, 16.5],
    ['wp_ss_s_in_w', '1F', 'roam', -9.5, 0, 12.2],
    ['wp_ss_s_in_e', '1F', 'roam', 9.5, 0, 12.2],
  ];
  for (const [id, floor, role, x, y, z] of loopWaypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(0.0, 1.5, -15.0),
    initialSitePairIndex,
  });
}
