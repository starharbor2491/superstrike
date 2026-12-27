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
 * CARGO PORTWAY — Continuous Maritime Container-Terminal Raceway (66m x 48m)
 */
export function buildCargoYardMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'cargo_yard', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0034;
  scene.fogColor = new Color3(0.42, 0.56, 0.68);

  const registerForged = (
    name: string,
    kind: Parameters<typeof forgeMultiChannelPbrMaterial>[2],
    opts: Parameters<typeof forgeMultiChannelPbrMaterial>[3],
    castShadow = false,
  ): PBRMaterial => {
    const bundle = forgeMultiChannelPbrMaterial(scene, `cy_${name}`, kind, opts);
    b.registerMaterial(bundle.material, bundle.textures, castShadow);
    return bundle.material;
  };

  const floorAsphalt = registerForged(
    'floor_asphalt',
    'wet_concrete_floor',
    { baseHex: '#4b5561', accentHex: '#252c34', seed: 211, size: 256, normalStrength: 1.45, uvScale: 0.72 },
    false,
  );
  floorAsphalt.roughness = 0.84;
  floorAsphalt.specularIntensity = 0.26;

  const floorApron = registerForged(
    'floor_apron',
    'wet_concrete_floor',
    { baseHex: '#687380', accentHex: '#353e48', seed: 223, size: 256, normalStrength: 1.25, uvScale: 0.78 },
    false,
  );
  floorApron.roughness = 0.80;

  const containerRed = registerForged(
    'cont_red',
    'corrugated_steel',
    { baseHex: '#a83c32', accentHex: '#3a1410', seed: 229, size: 256, normalStrength: 3.1, uvScale: 1.15 },
    true,
  );
  containerRed.roughness = 0.48;
  containerRed.metallic = 0.52;

  const containerBlue = registerForged(
    'cont_blue',
    'corrugated_steel',
    { baseHex: '#2d5c8c', accentHex: '#10243a', seed: 233, size: 256, normalStrength: 3.1, uvScale: 1.15 },
    true,
  );
  containerBlue.roughness = 0.48;
  containerBlue.metallic = 0.52;

  const containerAmber = registerForged(
    'cont_amber',
    'corrugated_steel',
    { baseHex: '#c6822d', accentHex: '#462a0e', seed: 239, size: 256, normalStrength: 3.1, uvScale: 1.15 },
    true,
  );
  containerAmber.roughness = 0.46;
  containerAmber.metallic = 0.50;

  const gantryYellow = registerForged(
    'gantry_yellow',
    'brushed_metal_trim',
    { baseHex: '#d89d22', accentHex: '#4a350a', seed: 241, size: 256, normalStrength: 1.2, uvScale: 0.95 },
    true,
  );
  gantryYellow.roughness = 0.44;
  gantryYellow.metallic = 0.58;

  const wallConcrete = registerForged(
    'wall_concrete',
    'formwork_concrete',
    { baseHex: '#76818e', accentHex: '#343c46', seed: 251, size: 256, normalStrength: 2.6, uvScale: 0.65 },
    true,
  );

  const steelDark = registerForged(
    'steel_dark',
    'brushed_metal_trim',
    { baseHex: '#2c3642', accentHex: '#121820', seed: 257, size: 256, normalStrength: 0.75, uvScale: 0.92 },
    true,
  );

  const steelDeck = registerForged(
    'steel_deck',
    'diamond_plate',
    { baseHex: '#566575', accentHex: '#222a34', seed: 263, size: 256, normalStrength: 2.3, uvScale: 1.25 },
    true,
  );

  const woodCrate = registerForged(
    'wood_crate',
    'plywood_softwall',
    { baseHex: '#b28452', accentHex: '#4a321a', seed: 269, size: 256, normalStrength: 2.4, uvScale: 0.95 },
    true,
  );

  const tankSteel = registerForged(
    'tank_steel',
    'corrugated_steel',
    { baseHex: '#7d8e9e', accentHex: '#333d47', seed: 271, size: 256, normalStrength: 1.8, uvScale: 1.0 },
    true,
  );
  tankSteel.metallic = 0.64;
  tankSteel.roughness = 0.40;

  const hazardTrim = registerForged(
    'hazard_trim',
    'hazard_stripe',
    { baseHex: '#e6a822', accentHex: '#1c2026', seed: 277, size: 256, normalStrength: 1.5, uvScale: 1.4 },
    false,
  );
  hazardTrim.roughness = 0.80;

  const ceilingDark = registerForged(
    'ceiling_baffle',
    'acoustic_ceiling',
    { baseHex: '#2c3542', accentHex: '#161c24', seed: 281, size: 256, normalStrength: 2.2, uvScale: 0.72 },
    false,
  );

  const makeHdrGlowMat = (name: string, r: number, g: number, bl: number): StandardMaterial => {
    const m = new StandardMaterial(`cy_glow_${name}`, scene);
    m.emissiveColor = new Color3(r, g, bl);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    b.registerMaterial(m);
    return m;
  };
  const glowWarm = makeHdrGlowMat('warm', 2.65, 2.05, 1.15);
  const glowCool = makeHdrGlowMat('cool', 1.85, 2.25, 2.65);

  b.addSkyBackdrop('#32679c', '#74a8cf', '#b8d2e6');

  const addContainerBlock = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial,
  ): void => {
    b.addSolid(name, x0, y0, z0, x1, y1, z1, mat, 'thin_metal');
    b.addDeco(`${name}_top`, x0 - 0.03, y1 - 0.12, z0 - 0.03, x1 + 0.03, y1 + 0.02, z1 + 0.03, steelDark, false);
    b.addDeco(`${name}_bot`, x0 - 0.02, y0, z0 - 0.02, x1 + 0.02, y0 + 0.12, z1 + 0.02, steelDark, false);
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
    b.addDeco(`${id}_hous`, cx - hw, ceilingBottomY - 0.06, cz - hd, cx + hw, ceilingBottomY, cz + hd, steelDark, false);
    if (!shootable) {
      b.addDeco(`${id}_tube`, cx - hw + 0.08, ceilingBottomY - 0.10, cz - hd + 0.05, cx + hw - 0.08, ceilingBottomY - 0.06, cz + hd - 0.05, color[0] > color[2] ? glowWarm : glowCool, false);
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
      b.addDeco(`${id}_plate`, px0, wallFaceY - 0.16, wallFaceZ - 0.16, px1, wallFaceY + 0.16, wallFaceZ + 0.16, steelDark, false);
      b.addDeco(`${id}_arm`, ax0, wallFaceY - 0.07, wallFaceZ - 0.07, ax1, wallFaceY + 0.07, wallFaceZ + 0.07, steelDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wallFaceX + outSign * 0.16, wallFaceY, wallFaceZ), lookTarget });
    } else {
      const pz0 = outSign > 0 ? wallFaceZ - 0.06 : wallFaceZ - 0.08;
      const pz1 = outSign > 0 ? wallFaceZ + 0.08 : wallFaceZ + 0.06;
      const az0 = outSign > 0 ? wallFaceZ - 0.02 : wallFaceZ - 0.22;
      const az1 = outSign > 0 ? wallFaceZ + 0.22 : wallFaceZ + 0.02;
      b.addDeco(`${id}_plate`, wallFaceX - 0.16, wallFaceY - 0.16, pz0, wallFaceX + 0.16, wallFaceY + 0.16, pz1, steelDark, false);
      b.addDeco(`${id}_arm`, wallFaceX - 0.07, wallFaceY - 0.07, az0, wallFaceX + 0.07, wallFaceY + 0.07, az1, steelDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wallFaceX, wallFaceY, wallFaceZ + outSign * 0.16), lookTarget });
    }
  };

  const WALL_H = 6.2;
  const CORE_H = 5.4;
  const BRIDGE_Y = 3.3;

  b.addSolid('cy_floor_main', -33.2, -0.4, -24.2, 33.2, 0.0, 24.2, floorAsphalt, 'concrete', true, false);
  b.addDeco('cy_customs_pad', -4.2, 0.004, -9.6, 4.2, 0.012, 9.6, floorApron, false);
  b.addDeco('cy_alley_pad', -14.4, 0.004, -3.4, 14.4, 0.012, 3.4, floorApron, false);
  b.addDeco('cy_pier_pad', -21.0, 0.004, -23.8, 21.0, 0.012, -18.6, floorApron, false);

  b.addSolid('perim_north', -33.6, 0, -24.6, 33.6, WALL_H, -24.0, containerBlue, 'thin_metal');
  b.addSolid('perim_south', -33.6, 0, 24.0, 33.6, WALL_H, 24.6, wallConcrete, 'concrete');
  b.addSolid('perim_west', -33.6, 0, -24.0, -33.0, WALL_H, 24.0, containerRed, 'thin_metal');
  b.addSolid('perim_east', 33.0, 0, -24.0, 33.6, WALL_H, 24.0, containerBlue, 'thin_metal');
  addContainerBlock('corner_nw', -33.0, 0, -24.0, -28.8, 5.2, -20.2, containerAmber);
  addContainerBlock('corner_ne', 28.8, 0, -24.0, 33.0, 5.2, -20.2, containerRed);
  addContainerBlock('corner_sw', -33.0, 0, 20.2, -28.8, 5.2, 24.0, containerBlue);
  addContainerBlock('corner_se', 28.8, 0, 20.2, 33.0, 5.2, 24.0, containerAmber);

  b.addDeco('curb_n_in', -14.2, 0.0, -9.6, -4.0, 0.06, -9.0, hazardTrim, false);
  b.addDeco('curb_ne_in', 4.0, 0.0, -9.6, 14.2, 0.06, -9.0, hazardTrim, false);
  b.addDeco('curb_s_in', -14.2, 0.0, 9.0, -4.0, 0.06, 9.6, hazardTrim, false);
  b.addDeco('curb_se_in', 4.0, 0.0, 9.0, 14.2, 0.06, 9.6, hazardTrim, false);

  // CENTRAL INFIELD CORE
  addContainerBlock('core_nw_bot', -14.0, 0, -9.0, -4.4, 2.7, -3.0, containerBlue);
  addContainerBlock('core_nw_top', -13.8, 2.7, -8.8, -4.4, CORE_H, -3.2, containerAmber);
  b.addSolid('core_nw_e_low', -4.4, 0, -9.0, -3.8, 1.15, -3.0, wallConcrete);
  b.addSolid('core_nw_e_hi', -4.4, 2.85, -9.0, -3.8, CORE_H, -3.0, wallConcrete);
  b.addSolid('core_nw_p1', -4.4, 1.15, -9.0, -3.8, 2.85, -7.8, steelDark, 'thin_metal');
  b.addSolid('core_nw_p2', -4.4, 1.15, -4.2, -3.8, 2.85, -3.0, steelDark, 'thin_metal');
  b.addGlassPartition({ id: 'cy_glass_customs_nw', position: new Vector3(-4.1, 2.0, -6.0), width: 3.5, height: 1.65, yawRad: Math.PI * 0.5 });

  addContainerBlock('core_ne_bot', 3.8, 0, -9.0, 14.0, 2.7, -3.0, containerRed);
  addContainerBlock('core_ne_top', 4.0, 2.7, -8.8, 13.8, CORE_H, -3.2, containerBlue);

  addContainerBlock('core_sw_bot', -14.0, 0, 3.0, -3.8, 2.7, 9.0, containerAmber);
  addContainerBlock('core_sw_top', -13.8, 2.7, 3.2, -4.0, CORE_H, 8.8, containerRed);

  addContainerBlock('core_se_bot', 4.4, 0, 3.0, 14.0, 2.7, 9.0, containerBlue);
  addContainerBlock('core_se_top', 4.4, 2.7, 3.2, 13.8, CORE_H, 8.8, containerAmber);
  b.addSolid('core_se_w_low', 3.8, 0, 3.0, 4.4, 1.15, 9.0, wallConcrete);
  b.addSolid('core_se_w_hi', 3.8, 2.85, 3.0, 4.4, CORE_H, 9.0, wallConcrete);
  b.addSolid('core_se_p1', 3.8, 1.15, 3.0, 4.4, 2.85, 4.2, steelDark, 'thin_metal');
  b.addSolid('core_se_p2', 3.8, 1.15, 7.8, 4.4, 2.85, 9.0, steelDark, 'thin_metal');
  b.addGlassPartition({ id: 'cy_glass_customs_se', position: new Vector3(4.1, 2.0, 6.0), width: 3.5, height: 1.65, yawRad: Math.PI * 0.5 });

  b.addSolid('cy_cust_roof_ns', -4.2, 4.35, -9.0, 4.2, 4.65, 9.0, ceilingDark, 'concrete', false, false);
  b.addSolid('cy_alley_roof_w', -14.0, 4.35, -3.2, -4.2, 4.65, 3.2, ceilingDark, 'concrete', false, false);
  b.addSolid('cy_alley_roof_e', 4.2, 4.35, -3.2, 14.0, 4.65, 3.2, ceilingDark, 'concrete', false, false);
  b.addDeco('cy_arch_n', -4.2, 4.25, -9.18, 4.2, 5.40, -8.92, gantryYellow, false);
  b.addDeco('cy_arch_s', -4.2, 4.25, 8.92, 4.2, 5.40, 9.18, gantryYellow, false);
  b.addDeco('cy_arch_w', -14.18, 4.25, -3.2, -13.92, 5.40, 3.2, gantryYellow, false);
  b.addDeco('cy_arch_e', 13.92, 4.25, -3.2, 14.18, 5.40, 3.2, gantryYellow, false);

  // OUTER CIRCUIT BRANCHES
  addContainerBlock('pier_div_w', -19.5, 0, -18.8, -12.0, 2.8, -16.8, containerRed);
  addContainerBlock('pier_div_c', -5.2, 0, -18.8, 5.2, 2.8, -16.8, containerAmber);
  addContainerBlock('pier_div_e', 12.0, 0, -18.8, 19.5, 2.8, -16.8, containerBlue);
  b.addDeco('pier_beam_n', -20.0, 5.2, -18.1, 20.0, 5.65, -17.5, gantryYellow, false);
  b.addSolid('pier_leg_w', -19.5, 2.8, -18.2, -18.9, 5.2, -17.4, gantryYellow, 'thin_metal', false);
  b.addSolid('pier_leg_e', 18.9, 2.8, -18.2, 19.5, 5.2, -17.4, gantryYellow, 'thin_metal', false);

  addContainerBlock('w_hairpin_bot', -25.5, 0, -5.5, -20.5, 2.7, 5.5, containerRed);
  addContainerBlock('w_hairpin_top', -25.3, 2.7, -4.5, -20.7, 5.2, 4.5, containerBlue);

  b.addSolid('s_gantry_deck', -7.5, BRIDGE_Y - 0.25, 12.5, 7.5, BRIDGE_Y, 18.5, steelDeck, 'thin_metal');
  b.addSolid('s_crane_nw', -7.5, 0, 12.5, -6.7, BRIDGE_Y - 0.25, 13.3, gantryYellow, 'thin_metal');
  b.addSolid('s_crane_sw', -7.5, 0, 17.7, -6.7, BRIDGE_Y - 0.25, 18.5, gantryYellow, 'thin_metal');
  b.addSolid('s_crane_ne', 6.7, 0, 12.5, 7.5, BRIDGE_Y - 0.25, 13.3, gantryYellow, 'thin_metal');
  b.addSolid('s_crane_se', 6.7, 0, 17.7, 7.5, BRIDGE_Y - 0.25, 18.5, gantryYellow, 'thin_metal');
  b.addSolid('s_rail_n1', -7.5, BRIDGE_Y, 12.5, -2.0, BRIDGE_Y + 1.05, 12.8, gantryYellow, 'thin_metal');
  b.addSolid('s_rail_n2', 2.0, BRIDGE_Y, 12.5, 7.5, BRIDGE_Y + 1.05, 12.8, gantryYellow, 'thin_metal');
  b.addSolid('s_rail_s1', -7.5, BRIDGE_Y, 18.2, -2.0, BRIDGE_Y + 1.05, 18.5, gantryYellow, 'thin_metal');
  b.addSolid('s_rail_s2', 2.0, BRIDGE_Y, 18.2, 7.5, BRIDGE_Y + 1.05, 18.5, gantryYellow, 'thin_metal');

  b.addStaircase({
    name: 'cy_stair_s_west',
    x0: -14.0,
    z0: 15.5,
    x1: -7.5,
    z1: 18.5,
    yLow: 0,
    yHigh: BRIDGE_Y,
    riseAxis: '+x',
    treadMat: steelDeck,
    railMat: gantryYellow,
  });
  b.addStaircase({
    name: 'cy_stair_s_east',
    x0: 7.5,
    z0: 15.5,
    x1: 14.0,
    z1: 18.5,
    yLow: 0,
    yHigh: BRIDGE_Y,
    riseAxis: '-x',
    treadMat: steelDeck,
    railMat: gantryYellow,
  });

  b.addCylinder({ name: 'cy_tank_ne', x: 23.5, y: 0, z: -7.2, diameter: 4.6, height: 4.8, tessellation: 18, mat: tankSteel, grounded: true, collider: true, surfaceMaterial: 'thin_metal' });
  b.addCylinder({ name: 'cy_tank_se', x: 26.2, y: 0, z: 6.2, diameter: 4.6, height: 4.8, tessellation: 18, mat: tankSteel, grounded: true, collider: true, surfaceMaterial: 'thin_metal' });
  b.addDeco('cy_pipe_bridge', 23.2, 4.35, -7.2, 26.5, 4.75, 6.2, gantryYellow, false);

  // SOFT WALLS & DESTRUCTIBLE VOXEL COVER
  b.addSoftWall({ id: 'cy_soft_alley_w', position: new Vector3(-13.7, 0, -1.50), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('cy_alley_w_jamb', -14.00, 0, 0.00, -13.40, 4.35, 0.28, steelDark, 'thin_metal');
  b.addSolid('cy_alley_w_hdr', -14.00, 2.80, -3.00, -13.40, 4.35, 0.00, steelDark, 'thin_metal', false);
  b.addSoftWall({ id: 'cy_soft_alley_e', position: new Vector3(13.7, 0, 1.50), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('cy_alley_e_jamb', 13.40, 0, -0.28, 14.00, 4.35, 0.00, steelDark, 'thin_metal');
  b.addSolid('cy_alley_e_hdr', 13.40, 2.80, 0.00, 14.00, 4.35, 3.00, steelDark, 'thin_metal', false);
  b.addSoftWall({ id: 'cy_soft_customs_c', position: new Vector3(-2.5, 0, -3.30), width: 2.6, height: 2.8, yawRad: 0 });
  b.addSolid('cy_cust_jamb', -1.20, 0, -3.48, -0.96, 4.35, -3.12, steelDark, 'thin_metal');
  b.addSolid('cy_cust_header', -3.80, 2.80, -3.48, -1.20, 4.35, -3.12, steelDark, 'thin_metal', false);

  b.addDestructibleConcrete({ id: 'cy_vox_n_w', x0: -10.8, y0: 0, z0: -13.26, x1: -8.2, y1: 1.44, z1: -12.74, material: wallConcrete });
  b.addDestructibleConcrete({ id: 'cy_vox_n_e', x0: 8.2, y0: 0, z0: -13.26, x1: 10.8, y1: 1.44, z1: -12.74, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_w_wood1', x0: -29.8, y0: 0, z0: -8.22, x1: -27.4, y1: 1.64, z1: -7.78, materialKind: 'wood', material: woodCrate });
  b.addDestructibleConcrete({ id: 'cy_vox_w_conc', x0: -17.66, y0: 0, z0: 5.3, x1: -17.14, y1: 1.44, z1: 7.7, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_s_metal', x0: -20.8, y0: 0, z0: 16.28, x1: -18.2, y1: 1.64, z1: 16.72, materialKind: 'metal', material: containerRed });
  b.addDestructibleConcrete({ id: 'cy_vox_s_e', x0: 18.2, y0: 0, z0: 16.24, x1: 20.8, y1: 1.44, z1: 16.76, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_e_metal', x0: 17.58, y0: 0, z0: -2.7, x1: 18.02, y1: 1.64, z1: -0.3, materialKind: 'metal', material: containerBlue });
  b.addDestructibleMaterial({ id: 'cy_vox_e_wood', x0: 28.1, y0: 0, z0: -1.42, x1: 30.3, y1: 1.64, z1: -0.98, materialKind: 'wood', material: woodCrate });
  b.addDestructibleConcrete({ id: 'cy_vox_cust', x0: -2.7, y0: 0, z0: 4.96, x1: -0.9, y1: 1.30, z1: 5.44, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'cy_vox_bridge', x0: -1.1, y0: BRIDGE_Y, z0: 15.28, x1: 1.1, y1: BRIDGE_Y + 1.24, z1: 15.72, materialKind: 'wood', material: woodCrate });

  // ABUNDANT CONTAINER-TERMINAL COVER
  b.addEditedJerseyBarrier('cy_jb_n1', new Vector3(-22.0, 0, -12.6), 0.25);
  b.addSketchfabPalletCrates('cy_cr_n1', -2.5, 0, -12.8, 0.2);
  b.addEditedJerseyBarrier('cy_jb_n2', new Vector3(3.4, 0, -13.2), -0.18);
  b.addSketchfabOilDrum('cy_dr_n1', 15.6, 0, -12.5, 0.4);
  b.addEditedJerseyBarrier('cy_jb_n3', new Vector3(22.6, 0, -14.8), -0.35);
  b.addSketchfabPalletCrates('cy_cr_pier_w', -8.8, 0, -21.4, 0.12);
  b.addSketchfabSandbags('cy_sb_pier_e', 8.8, 0, -21.4, -0.1);
  b.addSketchfabOilDrum('cy_dr_pier_c', 0.0, 0, -21.8, 0.3);

  b.addSketchfabSandbags('cy_sb_w1', -29.2, 0, -14.0, Math.PI * 0.45);
  b.addSketchfabOilDrum('cy_dr_w1', -29.2, 0, 1.5, 0.2);
  b.addEditedJerseyBarrier('cy_jb_w1', new Vector3(-17.4, 0, -5.8), Math.PI * 0.5);
  b.addSketchfabPalletCrates('cy_cr_w1', -28.8, 0, 11.4, 0.25);
  b.addEditedJerseyBarrier('cy_jb_w2', new Vector3(-22.8, 0, 14.5), 0.35);

  b.addSketchfabSandbags('cy_sb_s1', -11.8, 0, 12.2, 0.18);
  b.addEditedJerseyBarrier('cy_jb_s1', new Vector3(-2.4, 0, 15.2), 0.12);
  b.addSketchfabPalletCrates('cy_cr_s1', 3.2, 0, 15.6, -0.2);
  b.addSketchfabSandbags('cy_sb_s2', 11.8, 0, 12.2, -0.18);
  b.addEditedJerseyBarrier('cy_jb_s2', new Vector3(25.2, 0, 15.4), -0.4);
  b.addSketchfabOilDrum('cy_dr_s1', 0.2, 0, 21.4, 0.5);

  b.addSketchfabPalletCrates('cy_cr_e1', 29.0, 0, -11.2, 0.3);
  b.addEditedJerseyBarrier('cy_jb_e1', new Vector3(18.0, 0, -9.2), Math.PI * 0.42);
  b.addSketchfabOilDrum('cy_dr_e1', 21.4, 0, 0.8, 0.4);
  b.addSketchfabSandbags('cy_sb_e1', 18.4, 0, 8.6, Math.PI * 0.55);
  b.addSketchfabPalletCrates('cy_cr_e2', 29.2, 0, 11.8, -0.2);

  b.addSketchfabPalletCrates('cy_cr_cust_n', 1.8, 0, -5.0, 0.15);
  b.addSketchfabOilDrum('cy_dr_alley_w', -8.8, 0, 1.4, 0.25);
  b.addSketchfabOilDrum('cy_dr_alley_e', 8.8, 0, -1.4, 0.55);

  // DYNAMIC HAVOK CLUTTER PROPS (12 GROUNDED)
  b.addClutter('cy_ext_cust_n', 'extinguisher', new Vector3(-3.0, 0, -7.8), 0.2);
  b.addClutter('cy_ext_tank_e', 'extinguisher', new Vector3(20.6, 0, -6.8), -0.3);
  b.addClutter('cy_ext_gantry', 'extinguisher', new Vector3(-5.8, 0, 13.6), 0.4);
  b.addClutter('cy_ext_pier', 'extinguisher', new Vector3(-15.5, 0, -22.2), 0.1);

  b.addTacticalDeskOrTable('cy_desk_cust', -9.15, 0, -2.18, -7.65, 0.78, -1.42, woodCrate, steelDark);
  b.addClutter('cy_mon_cust', 'monitor', new Vector3(-8.4, 0.78, -1.8), 0);
  b.addClutter('cy_chair_cust', 'office_chair', new Vector3(-8.4, 0, -0.7), Math.PI);

  b.addTacticalDeskOrTable('cy_desk_e', 7.65, 0, 1.42, 9.15, 0.78, 2.18, woodCrate, steelDark);
  b.addClutter('cy_mon_e', 'monitor', new Vector3(8.4, 0.78, 1.8), Math.PI);
  b.addClutter('cy_chair_e', 'office_chair', new Vector3(8.4, 0, 0.7), 0);

  b.addClutter('cy_crate_dyn_n', 'crate', new Vector3(-15.6, 0, -13.6), 0.25);
  b.addClutter('cy_crate_dyn_s', 'crate', new Vector3(-16.0, 0, 21.6), -0.2);
  b.addClutter('cy_crate_dyn_w', 'crate', new Vector3(-28.4, 0, -2.5), 0.4);
  b.addClutter('cy_crate_dyn_br', 'crate', new Vector3(4.2, BRIDGE_Y, 14.0), 0.15);

  // WALL SIGNS (FLUSH 2CM OFF SOLID WALLS)
  b.addWallSign({ name: 'cy_sign_cust_n', x: 0.0, y: 4.85, z: -9.20, yawRad: Math.PI, title: 'CUSTOMS BAY', subtitle: 'SECTOR 01 · PIT CUT', width: 3.6, height: 0.76, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'cy_sign_cust_s', x: 0.0, y: 4.85, z: 9.20, yawRad: 0, title: 'CUSTOMS BAY', subtitle: 'QUAY ENTRY · BREACH', width: 3.6, height: 0.76, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'cy_sign_west', x: -32.98, y: 4.2, z: 0.0, yawRad: Math.PI * 0.5, title: 'WEST HAIRPIN', subtitle: 'CONTAINER CIRCUIT', width: 3.6, height: 0.78, accentHex: '#ef4444' });
  b.addWallSign({ name: 'cy_sign_east', x: 32.98, y: 4.2, z: 0.0, yawRad: -Math.PI * 0.5, title: 'TANK FARM CHICANE', subtitle: 'EAST CIRCUIT', width: 3.8, height: 0.78, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'cy_sign_gantry', x: 0.0, y: 5.45, z: 23.98, yawRad: Math.PI, title: 'GANTRY OVERPASS', subtitle: 'SOUTH QUAY · 2F', width: 3.6, height: 0.76, accentHex: '#38bdf8' });

  // PRACTICAL LIGHTING (3 FLUSH SHOOTABLE LIGHTS UNDER SOLID ROOFS)
  addCeilingLightBar('cy_l_cust_c', 0.0, 4.35, 0.0, false, [1.0, 0.94, 0.84], 2.5, 16.0, true);
  addCeilingLightBar('cy_l_alley_w', -9.0, 4.35, 0.0, true, [0.92, 0.96, 1.0], 2.3, 15.0, true);
  addCeilingLightBar('cy_l_under_br', 0.0, BRIDGE_Y - 0.25, 15.5, true, [1.0, 0.90, 0.72], 2.5, 16.0, true);

  addCeilingLightBar('cy_l_cust_n', 0.0, 4.35, -6.0, false, [0.96, 0.96, 0.98], 2.0, 14.0, false);
  addCeilingLightBar('cy_l_cust_s', 0.0, 4.35, 6.0, false, [0.96, 0.96, 0.98], 2.0, 14.0, false);
  addCeilingLightBar('cy_l_alley_e', 9.0, 4.35, 0.0, true, [0.90, 0.96, 1.0], 2.0, 14.0, false);

  b.addRoomLight({ id: 'cy_sky_n', position: new Vector3(0.0, 6.0, -13.5), color: [1.0, 0.97, 0.92], intensity: 2.2, range: 26.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_sky_w', position: new Vector3(-27.0, 6.0, 0.0), color: [0.95, 0.98, 1.0], intensity: 2.2, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_sky_e', position: new Vector3(24.0, 6.0, 0.0), color: [1.0, 0.96, 0.90], intensity: 2.2, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'cy_sky_s', position: new Vector3(0.0, 6.0, 21.0), color: [0.96, 0.98, 1.0], intensity: 2.1, range: 24.0, shootableFixture: false });

  // 4 FLUSH WALL-MOUNTED CCTVS, ACOUSTIC ROOMS, 16 SPAWNS & 28 WAYPOINTS
  addWallCctv('cy_cam_north', 'CAM 01 NORTH BERTH', -9.0, 4.2, -9.0, 'z', -1, new Vector3(-6.0, 1.2, -16.0));
  addWallCctv('cy_cam_west', 'CAM 02 WEST HAIRPIN', -33.0, 4.4, -3.5, 'x', 1, new Vector3(-23.0, 1.2, 4.0));
  addWallCctv('cy_cam_south', 'CAM 03 SOUTH QUAY', 9.0, 4.2, 9.0, 'z', 1, new Vector3(4.0, 1.4, 17.0));
  addWallCctv('cy_cam_east', 'CAM 04 TANK CHICANE', 33.0, 4.4, -4.5, 'x', -1, new Vector3(22.0, 1.2, 2.0));

  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['cy_gantry_2f', 'GANTRY OVERPASS', '2F', -8.0, 3.0, 12.0, 8.0, WALL_H, 19.0],
    ['cy_customs', 'CUSTOMS BAY', '1F', -4.2, 0, -9.0, 4.2, 4.6, 9.0],
    ['cy_alley', 'FREIGHT ALLEY', '1F', -14.0, 0, -3.2, 14.0, 4.6, 3.2],
    ['cy_pier', 'NORTH PIER BYPASS', '1F', -21.0, 0, -24.0, 21.0, WALL_H, -18.6],
    ['cy_n_berth', 'NORTH BERTH', '1F', -28.0, 0, -18.6, 28.0, WALL_H, -9.0],
    ['cy_w_hairpin', 'WEST HAIRPIN', '1F', -33.0, 0, -19.0, -14.0, WALL_H, 19.0],
    ['cy_s_quay', 'SOUTH QUAY', '1F', -28.0, 0, 9.0, 28.0, WALL_H, 24.0],
    ['cy_e_tanks', 'TANK CHICANE', '1F', 14.0, 0, -19.0, 33.0, WALL_H, 19.0],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: floor === '2F' ? 'metal' : 'concrete' });
  }

  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['p_n_w', 'cy_n_berth', 'cy_w_hairpin', [-24.0, 1.5, -13.5]],
    ['p_n_e', 'cy_n_berth', 'cy_e_tanks', [24.0, 1.5, -13.5]],
    ['p_s_w', 'cy_s_quay', 'cy_w_hairpin', [-24.0, 1.5, 13.5]],
    ['p_s_e', 'cy_s_quay', 'cy_e_tanks', [24.0, 1.5, 13.5]],
    ['p_n_cust', 'cy_n_berth', 'cy_customs', [0.0, 1.5, -9.0]],
    ['p_s_cust', 'cy_s_quay', 'cy_customs', [0.0, 1.5, 9.0]],
    ['p_w_all', 'cy_w_hairpin', 'cy_alley', [-14.0, 1.5, 0.0]],
    ['p_e_all', 'cy_e_tanks', 'cy_alley', [14.0, 1.5, 0.0]],
    ['p_cust_all', 'cy_customs', 'cy_alley', [0.0, 1.5, 0.0]],
    ['p_n_pier', 'cy_n_berth', 'cy_pier', [-8.5, 1.5, -18.2]],
    ['p_s_br_w', 'cy_s_quay', 'cy_gantry_2f', [-11.0, 1.8, 17.0]],
    ['p_s_br_e', 'cy_s_quay', 'cy_gantry_2f', [11.0, 1.8, 17.0]],
  ];
  for (const [id, roomA, roomB, pos] of openPortals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'cy_sp_atk_nw', label: 'NORTHWEST BERTH', team: 'attacker', position: new Vector3(-25.8, 0.05, -16.2), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_n_w', label: 'NORTH STRAIGHT W', team: 'attacker', position: new Vector3(-6.2, 0.05, -11.4), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_pier_w', label: 'NORTH PIER W', team: 'attacker', position: new Vector3(-18.0, 0.05, -21.4), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_w_out', label: 'WEST HAIRPIN OUTER', team: 'attacker', position: new Vector3(-29.2, 0.05, -5.2), yawRad: Math.PI },
    { id: 'cy_sp_atk_w_in', label: 'WEST HAIRPIN INNER', team: 'attacker', position: new Vector3(-17.4, 0.05, 1.8), yawRad: Math.PI },
    { id: 'cy_sp_atk_sw', label: 'SOUTHWEST QUAY', team: 'attacker', position: new Vector3(-25.8, 0.05, 18.8), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_s_w', label: 'SOUTH QUAY W', team: 'attacker', position: new Vector3(-11.5, 0.05, 21.4), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_cust', label: 'CUSTOMS BAY N', team: 'attacker', position: new Vector3(-1.2, 0.05, -6.8), yawRad: Math.PI },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'cy_sp_def_ne', label: 'NORTHEAST BERTH', team: 'defender', position: new Vector3(25.8, 0.05, -16.8), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_n_e', label: 'NORTH STRAIGHT E', team: 'defender', position: new Vector3(6.8, 0.05, -11.2), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_pier_e', label: 'NORTH PIER E', team: 'defender', position: new Vector3(17.6, 0.05, -21.4), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_e_n', label: 'TANK CHICANE N', team: 'defender', position: new Vector3(29.0, 0.05, -6.2), yawRad: Math.PI },
    { id: 'cy_sp_def_e_s', label: 'TANK CHICANE S', team: 'defender', position: new Vector3(20.6, 0.05, 5.2), yawRad: 0 },
    { id: 'cy_sp_def_se', label: 'SOUTHEAST QUAY', team: 'defender', position: new Vector3(25.8, 0.05, 20.0), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_s_e', label: 'SOUTH QUAY E', team: 'defender', position: new Vector3(11.5, 0.05, 21.4), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_br_2f', label: 'GANTRY OVERPASS', team: 'defender', position: new Vector3(-3.2, BRIDGE_Y + 0.05, 15.5), yawRad: Math.PI },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-26.0, 0.14, -14.0), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(26.0, 0.14, 14.0), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(0.0, 0.14, 21.0), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'cy_circuit_core',
      label: 'Customs Bay & Gantry Quay',
      floorLabel: '1F',
      siteA: { callout: '1F CUSTOMS BAY', floor: '1F', center: new Vector3(0.0, 0, -2.5), radiusM: 3.0 },
      siteB: { callout: '1F SOUTH QUAY', floor: '1F', center: new Vector3(0.0, 0, 15.5), radiusM: 3.0 },
      defenderSpawns,
    },
    false,
  );

  const loopWaypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_cy_n1', '1F', 'roam', -24.0, 0, -15.5],
    ['wp_cy_n2', '1F', 'roam', -13.0, 0, -12.0],
    ['wp_cy_n3', '1F', 'roam', 0.0, 0, -12.0],
    ['wp_cy_n4', '1F', 'roam', 13.0, 0, -12.0],
    ['wp_cy_ne', '1F', 'roam', 25.0, 0, -15.5],
    ['wp_cy_e1', '1F', 'roam', 29.0, 0, -6.5],
    ['wp_cy_e2', '1F', 'roam', 23.0, 0, 0.0],
    ['wp_cy_e3', '1F', 'roam', 20.5, 0, 6.5],
    ['wp_cy_se', '1F', 'roam', 25.0, 0, 18.5],
    ['wp_cy_s1', '1F', 'roam', 14.0, 0, 21.2],
    ['wp_cy_s2', '1F', 'roam', 0.0, 0, 15.2],
    ['wp_cy_s3', '1F', 'roam', -14.0, 0, 21.2],
    ['wp_cy_sw', '1F', 'roam', -25.0, 0, 18.5],
    ['wp_cy_w1', '1F', 'roam', -29.0, 0, 6.5],
    ['wp_cy_w2', '1F', 'roam', -29.0, 0, -5.0],
    ['wp_cy_w_in', '1F', 'approach', -17.4, 0, 0.0],
    ['wp_cy_cust_n', '1F', 'approach', -1.2, 0, -6.8],
    ['wp_cy_cust_c', '1F', 'anchor', 1.4, 0, 0.0],
    ['wp_cy_cust_s', '1F', 'approach', 1.4, 0, 6.8],
    ['wp_cy_all_w', '1F', 'approach', -8.5, 0, 0.0],
    ['wp_cy_all_e', '1F', 'approach', 8.5, 0, 0.0],
    ['wp_cy_pier_w', '1F', 'roam', -15.0, 0, -21.4],
    ['wp_cy_pier_c', '1F', 'roam', 0.0, 0, -21.4],
    ['wp_cy_pier_e', '1F', 'roam', 15.0, 0, -21.4],
    ['wp_cy_br_w', '2F', 'anchor', -4.2, BRIDGE_Y, 15.5],
    ['wp_cy_br_e', '2F', 'anchor', 4.2, BRIDGE_Y, 15.5],
    ['wp_cy_s_in_w', '1F', 'roam', -10.5, 0, 11.2],
    ['wp_cy_s_in_e', '1F', 'roam', 10.5, 0, 11.2],
  ];
  for (const [id, floor, role, x, y, z] of loopWaypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(0.0, 1.5, -13.0),
    initialSitePairIndex,
  });
}
