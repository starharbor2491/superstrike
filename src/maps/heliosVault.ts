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
 * HELIOS CONCOURSE — Continuous Marble & Titanium Vault Street-Circuit (60m x 56m)
 */
export function buildHeliosVaultMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'helios_vault', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0038;
  scene.fogColor = new Color3(0.18, 0.22, 0.28);

  const registerForged = (
    name: string,
    kind: Parameters<typeof forgeMultiChannelPbrMaterial>[2],
    opts: Parameters<typeof forgeMultiChannelPbrMaterial>[3],
    castShadow = false,
  ): PBRMaterial => {
    const bundle = forgeMultiChannelPbrMaterial(scene, `hv_${name}`, kind, opts);
    b.registerMaterial(bundle.material, bundle.textures, castShadow);
    return bundle.material;
  };

  const floorObsidian = registerForged(
    'floor_obsidian',
    'wet_concrete_floor',
    { baseHex: '#2f3744', accentHex: '#151a22', seed: 307, size: 256, normalStrength: 1.0, uvScale: 0.72 },
    false,
  );
  floorObsidian.roughness = 0.44;
  floorObsidian.specularIntensity = 0.50;

  const floorMarble = registerForged(
    'floor_marble',
    'wet_concrete_floor',
    { baseHex: '#d4dce4', accentHex: '#7d8a99', seed: 311, size: 256, normalStrength: 0.75, uvScale: 0.85 },
    false,
  );
  floorMarble.roughness = 0.36;

  const wallMarble = registerForged(
    'wall_marble',
    'formwork_concrete',
    { baseHex: '#cdd6df', accentHex: '#6c7a89', seed: 313, size: 256, normalStrength: 1.35, uvScale: 0.72 },
    true,
  );
  wallMarble.roughness = 0.42;

  const titaniumDark = registerForged(
    'titanium_dark',
    'brushed_metal_trim',
    { baseHex: '#26303d', accentHex: '#0f141c', seed: 317, size: 256, normalStrength: 0.85, uvScale: 0.92 },
    true,
  );
  titaniumDark.metallic = 0.72;
  titaniumDark.roughness = 0.38;

  const brassGold = registerForged(
    'brass_gold',
    'brushed_metal_trim',
    { baseHex: '#cfa14b', accentHex: '#6b4e1c', seed: 331, size: 256, normalStrength: 0.65, uvScale: 0.95 },
    false,
  );
  brassGold.metallic = 0.78;
  brassGold.roughness = 0.34;

  const wallConcrete = registerForged(
    'wall_concrete',
    'formwork_concrete',
    { baseHex: '#5c6674', accentHex: '#242b34', seed: 337, size: 256, normalStrength: 2.5, uvScale: 0.65 },
    true,
  );

  const walnutWood = registerForged(
    'walnut_wood',
    'plywood_softwall',
    { baseHex: '#7e5638', accentHex: '#332014', seed: 347, size: 256, normalStrength: 2.0, uvScale: 0.95 },
    true,
  );

  const ceilingDark = registerForged(
    'ceiling_baffle',
    'acoustic_ceiling',
    { baseHex: '#202834', accentHex: '#10151c', seed: 349, size: 256, normalStrength: 2.0, uvScale: 0.75 },
    false,
  );

  const serverPanel = registerForged(
    'server_panel',
    'corrugated_steel',
    { baseHex: '#30445a', accentHex: '#121d2a', seed: 353, size: 256, normalStrength: 2.6, uvScale: 1.1 },
    true,
  );
  serverPanel.metallic = 0.56;
  serverPanel.roughness = 0.44;

  const hedgeGreen = registerForged(
    'hedge_green',
    'tactical_brick',
    { baseHex: '#2d5c38', accentHex: '#122918', seed: 359, size: 256, normalStrength: 2.0, uvScale: 1.3 },
    false,
  );
  hedgeGreen.roughness = 0.88;

  const makeHdrGlowMat = (name: string, r: number, g: number, bl: number): StandardMaterial => {
    const m = new StandardMaterial(`hv_glow_${name}`, scene);
    m.emissiveColor = new Color3(r, g, bl);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    b.registerMaterial(m);
    return m;
  };
  const glowCyan = makeHdrGlowMat('cyan', 0.48, 2.25, 2.85);
  const glowWarm = makeHdrGlowMat('warm', 2.45, 2.15, 1.55);

  b.addSkyBackdrop('#162944', '#39618a', '#7c9eb8');

  const addVaultWall = (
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
    const eX = alongX ? 0 : 0.03;
    const eZ = alongX ? 0.03 : 0;
    b.addDeco(`${name}_base`, x0 - eX, y0, z0 - eZ, x1 + eX, Math.min(y1 - 0.1, y0 + 0.18), z1 + eZ, titaniumDark, false);
    b.addDeco(`${name}_cap`, x0 - eX - 0.02, y1 - 0.10, z0 - eZ - 0.02, x1 + eX + 0.02, y1 + 0.02, z1 + eZ + 0.02, brassGold, false);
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
    b.addDeco(`${id}_hous`, cx - hw, ceilingBottomY - 0.06, cz - hd, cx + hw, ceilingBottomY, cz + hd, titaniumDark, false);
    if (!shootable) {
      b.addDeco(`${id}_tube`, cx - hw + 0.08, ceilingBottomY - 0.10, cz - hd + 0.05, cx + hw - 0.08, ceilingBottomY - 0.06, cz + hd - 0.05, color[2] > color[0] + 0.1 ? glowCyan : glowWarm, false);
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
      b.addDeco(`${id}_plate`, px0, wallFaceY - 0.16, wallFaceZ - 0.16, px1, wallFaceY + 0.16, wallFaceZ + 0.16, titaniumDark, false);
      b.addDeco(`${id}_arm`, ax0, wallFaceY - 0.07, wallFaceZ - 0.07, ax1, wallFaceY + 0.07, wallFaceZ + 0.07, titaniumDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wallFaceX + outSign * 0.16, wallFaceY, wallFaceZ), lookTarget });
    } else {
      const pz0 = outSign > 0 ? wallFaceZ - 0.06 : wallFaceZ - 0.08;
      const pz1 = outSign > 0 ? wallFaceZ + 0.08 : wallFaceZ + 0.06;
      const az0 = outSign > 0 ? wallFaceZ - 0.02 : wallFaceZ - 0.22;
      const az1 = outSign > 0 ? wallFaceZ + 0.22 : wallFaceZ + 0.02;
      b.addDeco(`${id}_plate`, wallFaceX - 0.16, wallFaceY - 0.16, pz0, wallFaceX + 0.16, wallFaceY + 0.16, pz1, titaniumDark, false);
      b.addDeco(`${id}_arm`, wallFaceX - 0.07, wallFaceY - 0.07, az0, wallFaceX + 0.07, wallFaceY + 0.07, az1, titaniumDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wallFaceX, wallFaceY, wallFaceZ + outSign * 0.16), lookTarget });
    }
  };

  const WALL_H = 6.8;
  const CORE_H = 5.8;
  const BRIDGE_Y = 3.3;

  b.addSolid('hv_floor_main', -30.2, -0.4, -28.2, 30.2, 0.0, 28.2, floorObsidian, 'concrete', true, false);
  b.addDeco('hv_vault_floor_ns', -3.8, 0.004, -11.4, 3.8, 0.012, 11.4, floorMarble, false);
  b.addDeco('hv_server_floor_we', -12.4, 0.004, -3.5, 12.4, 0.012, 3.5, floorMarble, false);
  b.addDeco('hv_gold_line_n', -21.0, 0.006, -15.6, 21.0, 0.012, -15.2, brassGold, false);
  b.addDeco('hv_gold_line_s', -21.0, 0.006, 15.2, 21.0, 0.012, 15.6, brassGold, false);
  b.addDeco('hv_gold_line_w', -21.0, 0.006, -15.2, -20.6, 0.012, 15.2, brassGold, false);
  b.addDeco('hv_gold_line_e', 20.6, 0.006, -15.2, 21.0, 0.012, 15.2, brassGold, false);

  addVaultWall('perim_north', -30.6, 0, -28.6, 30.6, WALL_H, -28.0, wallMarble);
  addVaultWall('perim_south', -30.6, 0, 28.0, 30.6, WALL_H, 28.6, wallConcrete);
  addVaultWall('perim_west', -30.6, 0, -28.0, -30.0, WALL_H, 28.0, wallMarble);
  addVaultWall('perim_east', 30.0, 0, -28.0, 30.6, WALL_H, 28.0, wallMarble);
  addVaultWall('corner_nw', -30.0, 0, -28.0, -26.0, WALL_H, -24.0, titaniumDark);
  addVaultWall('corner_ne', 26.0, 0, -28.0, 30.0, WALL_H, -24.0, titaniumDark);
  addVaultWall('corner_sw', -30.0, 0, 24.0, -26.0, WALL_H, 28.0, wallConcrete);
  addVaultWall('corner_se', 26.0, 0, 24.0, 30.0, WALL_H, 28.0, wallConcrete);

  // CENTRAL INFIELD CORE
  addVaultWall('core_nw_n', -12.0, 0, -11.0, -3.4, CORE_H, -10.3, wallMarble);
  addVaultWall('core_nw_w', -12.0, 0, -10.3, -11.3, CORE_H, -3.2, wallMarble);
  addVaultWall('core_nw_s', -11.3, 0, -3.9, -3.4, CORE_H, -3.2, serverPanel);
  b.addSolid('core_nw_e_low', -4.0, 0, -10.3, -3.4, 1.15, -3.9, titaniumDark, 'thin_metal');
  b.addSolid('core_nw_e_hi', -4.0, 2.9, -10.3, -3.4, CORE_H, -3.9, titaniumDark, 'thin_metal');
  b.addSolid('core_nw_p1', -4.0, 1.15, -10.3, -3.4, 2.9, -8.8, titaniumDark, 'thin_metal');
  b.addSolid('core_nw_p2', -4.0, 1.15, -5.2, -3.4, 2.9, -3.9, titaniumDark, 'thin_metal');
  b.addGlassPartition({ id: 'hv_glass_vault_nw', position: new Vector3(-3.7, 2.02, -7.0), width: 3.5, height: 1.7, yawRad: Math.PI * 0.5 });
  b.addSolid('core_nw_roof', -12.1, CORE_H, -11.1, -3.3, CORE_H + 0.35, -3.2, titaniumDark, 'thin_metal', false);

  addVaultWall('core_ne_n', 3.4, 0, -11.0, 12.0, CORE_H, -10.3, wallMarble);
  addVaultWall('core_ne_e', 11.3, 0, -10.3, 12.0, CORE_H, -3.2, wallMarble);
  addVaultWall('core_ne_s', 3.4, 0, -3.9, 11.3, CORE_H, -3.2, serverPanel);
  addVaultWall('core_ne_w', 3.4, 0, -10.3, 4.0, CORE_H, -3.9, titaniumDark);
  b.addSolid('core_ne_roof', 3.3, CORE_H, -11.1, 12.1, CORE_H + 0.35, -3.2, titaniumDark, 'thin_metal', false);

  addVaultWall('core_sw_s', -12.0, 0, 10.3, -3.4, CORE_H, 11.0, wallConcrete);
  addVaultWall('core_sw_w', -12.0, 0, 3.2, -11.3, CORE_H, 10.3, wallMarble);
  addVaultWall('core_sw_n', -11.3, 0, 3.2, -3.4, CORE_H, 3.9, serverPanel);
  addVaultWall('core_sw_e', -4.0, 0, 3.9, -3.4, CORE_H, 10.3, titaniumDark);
  b.addSolid('core_sw_roof', -12.1, CORE_H, 3.2, -3.3, CORE_H + 0.35, 11.1, titaniumDark, 'thin_metal', false);

  addVaultWall('core_se_s', 3.4, 0, 10.3, 12.0, CORE_H, 11.0, wallConcrete);
  addVaultWall('core_se_e', 11.3, 0, 3.2, 12.0, CORE_H, 10.3, wallMarble);
  addVaultWall('core_se_n', 3.4, 0, 3.2, 11.3, CORE_H, 3.9, serverPanel);
  b.addSolid('core_se_w_low', 3.4, 0, 3.9, 4.0, 1.15, 10.3, titaniumDark, 'thin_metal');
  b.addSolid('core_se_w_hi', 3.4, 2.9, 3.9, 4.0, CORE_H, 10.3, titaniumDark, 'thin_metal');
  b.addSolid('core_se_p1', 3.4, 1.15, 3.9, 4.0, 2.9, 5.2, titaniumDark, 'thin_metal');
  b.addSolid('core_se_p2', 3.4, 1.15, 8.8, 4.0, 2.9, 10.3, titaniumDark, 'thin_metal');
  b.addGlassPartition({ id: 'hv_glass_vault_se', position: new Vector3(3.7, 2.02, 7.0), width: 3.5, height: 1.7, yawRad: Math.PI * 0.5 });
  b.addSolid('core_se_roof', 3.3, CORE_H, 3.2, 12.1, CORE_H + 0.35, 11.1, titaniumDark, 'thin_metal', false);

  b.addBankVaultDoor('hv_vault_door_e', 12.05, 0, 6.8, '+x', titaniumDark, brassGold);
  b.addBankVaultDoor('hv_vault_door_s', -7.6, 0, 11.05, '+z', titaniumDark, brassGold);

  b.addSolid('hv_vault_roof_ns', -3.8, 4.35, -11.0, 3.8, 4.65, 11.0, ceilingDark, 'concrete', false, false);
  b.addSolid('hv_server_roof_w', -12.0, 4.35, -3.5, -3.8, 4.65, 3.5, ceilingDark, 'concrete', false, false);
  b.addSolid('hv_server_roof_e', 3.8, 4.35, -3.5, 12.0, 4.65, 3.5, ceilingDark, 'concrete', false, false);
  b.addDeco('hv_port_n', -3.8, 4.30, -11.18, 3.8, 5.75, -10.90, titaniumDark, false);
  b.addDeco('hv_port_s', -3.8, 4.30, 10.90, 3.8, 5.75, 11.18, titaniumDark, false);
  b.addDeco('hv_port_w', -12.18, 4.30, -3.5, -11.90, 5.75, 3.5, titaniumDark, false);
  b.addDeco('hv_port_e', 11.90, 4.30, -3.5, 12.18, 5.75, 3.5, titaniumDark, false);
  b.addDeco('hv_led_n', -3.4, 4.34, -11.20, 3.4, 4.44, -11.16, glowCyan, false);
  b.addDeco('hv_led_s', -3.4, 4.34, 11.16, 3.4, 4.44, 11.20, glowCyan, false);

  // OUTER CIRCUIT BRANCHES
  b.addSolid('hv_mezz_deck', -8.5, BRIDGE_Y - 0.24, -23.5, 8.5, BRIDGE_Y, -17.5, floorMarble);
  b.addSolid('hv_mezz_p_nw', -8.5, 0, -23.5, -7.7, BRIDGE_Y - 0.24, -22.7, titaniumDark, 'thin_metal');
  b.addSolid('hv_mezz_p_sw', -8.5, 0, -18.3, -7.7, BRIDGE_Y - 0.24, -17.5, titaniumDark, 'thin_metal');
  b.addSolid('hv_mezz_p_ne', 7.7, 0, -23.5, 8.5, BRIDGE_Y - 0.24, -22.7, titaniumDark, 'thin_metal');
  b.addSolid('hv_mezz_p_se', 7.7, 0, -18.3, 8.5, BRIDGE_Y - 0.24, -17.5, titaniumDark, 'thin_metal');
  b.addSolid('hv_mezz_rail_n1', -8.5, BRIDGE_Y, -23.5, -2.2, BRIDGE_Y + 1.02, -23.2, wallMarble);
  b.addSolid('hv_mezz_rail_n2', 2.2, BRIDGE_Y, -23.5, 8.5, BRIDGE_Y + 1.02, -23.2, wallMarble);
  b.addSolid('hv_mezz_rail_s1', -8.5, BRIDGE_Y, -17.8, -2.2, BRIDGE_Y + 1.02, -17.5, wallMarble);
  b.addSolid('hv_mezz_rail_s2', 2.2, BRIDGE_Y, -17.8, 8.5, BRIDGE_Y + 1.02, -17.5, wallMarble);

  b.addStaircase({
    name: 'hv_stair_mezz_w',
    x0: -15.0,
    z0: -23.5,
    x1: -8.5,
    z1: -20.5,
    yLow: 0,
    yHigh: BRIDGE_Y,
    riseAxis: '+x',
    treadMat: floorMarble,
    railMat: titaniumDark,
  });
  b.addStaircase({
    name: 'hv_stair_mezz_e',
    x0: 8.5,
    z0: -23.5,
    x1: 15.0,
    z1: -20.5,
    yLow: 0,
    yHigh: BRIDGE_Y,
    riseAxis: '-x',
    treadMat: floorMarble,
    railMat: titaniumDark,
  });

  addVaultWall('hv_w_isl1', -21.5, 0, -10.5, -17.5, 3.8, -4.5, wallMarble);
  addVaultWall('hv_w_isl2', -26.5, 0, 3.5, -22.5, 3.8, 10.0, titaniumDark);
  addVaultWall('hv_e_isl1', 22.5, 0, -10.0, 26.5, 3.8, -3.5, titaniumDark);
  addVaultWall('hv_e_isl2', 17.5, 0, 4.5, 21.5, 3.8, 10.5, wallMarble);

  addVaultWall('hv_sbay_w', -16.0, 0, 21.2, -10.0, 4.0, 21.8, wallConcrete);
  addVaultWall('hv_sbay_c', -5.0, 0, 21.2, 5.0, 4.0, 21.8, wallConcrete);
  addVaultWall('hv_sbay_e', 10.0, 0, 21.2, 16.0, 4.0, 21.8, wallConcrete);
  b.addSolid('hv_sbay_lint_w', -10.0, 3.1, 21.2, -5.0, 4.0, 21.8, titaniumDark, 'thin_metal', false);
  b.addSolid('hv_sbay_lint_e', 5.0, 3.1, 21.2, 10.0, 4.0, 21.8, titaniumDark, 'thin_metal', false);
  b.addSolid('hv_sbay_roof', -16.2, 4.0, 21.1, 16.2, 4.3, 28.0, ceilingDark, 'concrete', false, false);

  // SOFT WALLS & DESTRUCTIBLE VOXEL COVER
  b.addSoftWall({ id: 'hv_soft_srv_w', position: new Vector3(-11.65, 0, -1.70), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('hv_srv_w_jamb', -12.00, 0, -0.20, -11.30, 4.35, 0.08, titaniumDark, 'thin_metal');
  b.addSolid('hv_srv_w_hdr', -12.00, 2.80, -3.20, -11.30, 4.35, -0.20, titaniumDark, 'thin_metal', false);
  b.addSoftWall({ id: 'hv_soft_srv_e', position: new Vector3(11.65, 0, 1.70), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('hv_srv_e_jamb', 11.30, 0, -0.08, 12.00, 4.35, 0.20, titaniumDark, 'thin_metal');
  b.addSolid('hv_srv_e_hdr', 11.30, 2.80, 0.20, 12.00, 4.35, 3.20, titaniumDark, 'thin_metal', false);
  b.addSoftWall({ id: 'hv_soft_vault_c', position: new Vector3(-2.1, 0, -3.55), width: 2.6, height: 2.8, yawRad: 0 });
  b.addSolid('hv_vault_jamb', -0.80, 0, -3.73, -0.56, 4.35, -3.37, titaniumDark, 'thin_metal');
  b.addSolid('hv_vault_header', -3.40, 2.80, -3.73, -0.80, 4.35, -3.37, titaniumDark, 'thin_metal', false);

  b.addDestructibleMaterial({ id: 'hv_vox_n_w', x0: -12.5, y0: 0, z0: -14.45, x1: -9.9, y1: 1.44, z1: -13.95, materialKind: 'marble', material: wallMarble });
  b.addDestructibleMaterial({ id: 'hv_vox_n_e', x0: 9.9, y0: 0, z0: -14.45, x1: 12.5, y1: 1.44, z1: -13.95, materialKind: 'marble', material: wallMarble });
  b.addDestructibleMaterial({ id: 'hv_vox_w_m1', x0: -27.6, y0: 0, z0: -6.74, x1: -25.2, y1: 1.60, z1: -6.26, materialKind: 'marble', material: wallMarble });
  b.addDestructibleMaterial({ id: 'hv_vox_w_wood', x0: -16.42, y0: 0, z0: 5.0, x1: -15.98, y1: 1.56, z1: 7.4, materialKind: 'wood', material: walnutWood });
  b.addDestructibleConcrete({ id: 'hv_vox_s_w', x0: -11.8, y0: 0, z0: 16.24, x1: -9.2, y1: 1.44, z1: 16.76, material: wallConcrete });
  b.addDestructibleConcrete({ id: 'hv_vox_s_e', x0: 9.2, y0: 0, z0: 16.24, x1: 11.8, y1: 1.44, z1: 16.76, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'hv_vox_e_wood', x0: 15.98, y0: 0, z0: -7.4, x1: 16.42, y1: 1.56, z1: -5.0, materialKind: 'wood', material: walnutWood });
  b.addDestructibleMaterial({ id: 'hv_vox_e_m2', x0: 25.0, y0: 0, z0: 6.26, x1: 27.4, y1: 1.60, z1: 6.74, materialKind: 'marble', material: wallMarble });
  b.addDestructibleMaterial({ id: 'hv_vox_mezz', x0: -1.2, y0: BRIDGE_Y, z0: -20.72, x1: 1.2, y1: BRIDGE_Y + 1.24, z1: -20.28, materialKind: 'marble', material: wallMarble });
  b.addDestructibleConcrete({ id: 'hv_vox_vault', x0: -2.4, y0: 0, z0: -6.04, x1: -0.6, y1: 1.30, z1: -5.56, material: wallConcrete });

  // ABUNDANT EXECUTIVE CONCOURSE & VAULT COVER
  b.addBoxwoodPlanter('hv_pl_n1', -21.4, 0, -18.0, -19.0, -17.0, wallMarble, brassGold, hedgeGreen);
  b.addBoxwoodPlanter('hv_pl_n2', 19.0, 0, -18.0, 21.4, -17.0, wallMarble, brassGold, hedgeGreen);
  b.addTacticalSofa('hv_sofa_n_w', -4.0, 0, -14.2, 0.12);
  b.addTacticalSofa('hv_sofa_n_e', 4.0, 0, -14.2, -0.12);
  b.addSketchfabSecurityTerminal('hv_term_mezz_u', 0.0, 0, -20.5, 0);
  b.addEditedJerseyBarrier('hv_jb_n_w', new Vector3(-22.5, 0, -23.0), 0.45);
  b.addEditedJerseyBarrier('hv_jb_n_e', new Vector3(22.5, 0, -23.0), -0.45);

  b.addBoxwoodPlanter('hv_pl_w1', -27.3, 0, -15.0, -25.1, -14.0, wallMarble, brassGold, hedgeGreen);
  b.addTacticalSofa('hv_sofa_w1', -24.8, 0, -0.5, Math.PI * 0.45);
  b.addSketchfabServerRack('hv_sr_w1', -15.5, 0, -1.0, Math.PI * 0.5);
  b.addBoxwoodPlanter('hv_pl_w2', -27.9, 0, 14.0, -25.7, 15.0, wallMarble, brassGold, hedgeGreen);
  b.addEditedJerseyBarrier('hv_jb_w2', new Vector3(-18.2, 0, 14.2), 0.25);

  b.addEditedJerseyBarrier('hv_jb_s1', new Vector3(-4.2, 0, 14.8), 0.15);
  b.addSketchfabPalletCrates('hv_cr_s1', 3.2, 0, 17.8, -0.18);
  b.addEditedJerseyBarrier('hv_jb_s2', new Vector3(17.8, 0, 14.8), -0.32);
  b.addSketchfabPalletCrates('hv_cr_sbay_w', -12.4, 0, 24.8, 0.12);
  b.addSketchfabPalletCrates('hv_cr_sbay_e', 12.4, 0, 24.8, -0.15);
  b.addSketchfabOilDrum('hv_dr_sbay_c', 0.0, 0, 25.0, 0.4);

  b.addBoxwoodPlanter('hv_pl_e1', 24.9, 0, -15.0, 27.1, -14.0, wallMarble, brassGold, hedgeGreen);
  b.addTacticalSofa('hv_sofa_e1', 24.8, 0, 0.5, -Math.PI * 0.45);
  b.addSketchfabSecurityTerminal('hv_term_e1', 15.6, 0, 1.0, -Math.PI * 0.5);
  b.addBoxwoodPlanter('hv_pl_e2', 25.1, 0, 14.0, 27.3, 15.0, wallMarble, brassGold, hedgeGreen);

  b.addGoldBullionPallet('hv_gold_s', 1.5, 0, 5.8, walnutWood, brassGold, titaniumDark);
  b.addSketchfabServerRack('hv_sr_tun_w', -7.6, 0, 1.6, 0);
  b.addSketchfabServerRack('hv_sr_tun_e', 7.6, 0, -1.6, Math.PI);

  // DYNAMIC HAVOK CLUTTER PROPS (12 GROUNDED)
  b.addClutter('hv_ext_vault_n', 'extinguisher', new Vector3(-2.6, 0, -9.5), 0.2);
  b.addClutter('hv_ext_srv_w', 'extinguisher', new Vector3(-9.8, 0, 2.2), -0.2);
  b.addClutter('hv_ext_sbay', 'extinguisher', new Vector3(-6.2, 0, 26.2), 0.4);
  b.addClutter('hv_ext_mezz', 'extinguisher', new Vector3(6.2, BRIDGE_Y, -19.2), 0.1);

  b.addTacticalDeskOrTable('hv_desk_w', -16.8, 0, -12.98, -15.2, 0.78, -12.22, walnutWood, titaniumDark);
  b.addClutter('hv_mon_w', 'monitor', new Vector3(-16.0, 0.78, -12.6), Math.PI);
  b.addClutter('hv_chair_w', 'office_chair', new Vector3(-16.0, 0, -13.7), 0);

  b.addTacticalDeskOrTable('hv_desk_e', 15.2, 0, -12.98, 16.8, 0.78, -12.22, walnutWood, titaniumDark);
  b.addClutter('hv_mon_e', 'monitor', new Vector3(16.0, 0.78, -12.6), Math.PI);
  b.addClutter('hv_chair_e', 'office_chair', new Vector3(16.0, 0, -13.7), 0);

  b.addClutter('hv_crate_s1', 'crate', new Vector3(-22.2, 0, 20.6), 0.25);
  b.addClutter('hv_crate_s2', 'crate', new Vector3(22.2, 0, 20.6), -0.2);
  b.addClutter('hv_chair_e2', 'office_chair', new Vector3(22.2, 0, -1.6), 0.6);
  b.addClutter('hv_chair_w2', 'office_chair', new Vector3(-22.2, 0, 1.6), -0.6);

  // WALL SIGNS (FLUSH 2CM OFF SOLID WALLS)
  b.addWallSign({ name: 'hv_sign_vault_n', x: 0.0, y: 5.05, z: -11.20, yawRad: Math.PI, title: 'HELIOS VAULT', subtitle: 'SECTOR 01 · BULLION CUT', width: 3.6, height: 0.76, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'hv_sign_vault_s', x: 0.0, y: 5.05, z: 11.20, yawRad: 0, title: 'ARMORED DOCK', subtitle: 'SOUTH CIRCUIT · BAY', width: 3.6, height: 0.76, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'hv_sign_west', x: -29.98, y: 4.3, z: 0.0, yawRad: Math.PI * 0.5, title: 'WEST GALLERY', subtitle: 'MARBLE S-CURVES', width: 3.6, height: 0.78, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'hv_sign_east', x: 29.98, y: 4.3, z: 0.0, yawRad: -Math.PI * 0.5, title: 'EAST ROTUNDA', subtitle: 'CONCOURSE CHICANE', width: 3.6, height: 0.78, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'hv_sign_north', x: 0.0, y: 5.65, z: -27.98, yawRad: 0, title: 'GRAND CONCOURSE', subtitle: 'EXECUTIVE MEZZANINE', width: 3.8, height: 0.78, accentHex: '#38bdf8' });

  // PRACTICAL LIGHTING (3 FLUSH SHOOTABLE LIGHTS UNDER SOLID ROOFS)
  addCeilingLightBar('hv_l_vault_c', 0.0, 4.35, 0.0, false, [0.76, 0.94, 1.0], 2.5, 16.0, true);
  addCeilingLightBar('hv_l_sbay_c', 0.0, 4.0, 24.6, true, [1.0, 0.90, 0.76], 2.5, 16.0, true);
  addCeilingLightBar('hv_l_under_mezz', 0.0, BRIDGE_Y - 0.24, -20.5, true, [0.82, 0.95, 1.0], 2.5, 16.0, true);

  addCeilingLightBar('hv_l_vault_n', 0.0, 4.35, -7.0, false, [0.80, 0.95, 1.0], 2.0, 14.0, false);
  addCeilingLightBar('hv_l_vault_s', 0.0, 4.35, 7.0, false, [0.80, 0.95, 1.0], 2.0, 14.0, false);
  addCeilingLightBar('hv_l_srv_w', -7.8, 4.35, 0.0, true, [0.72, 0.92, 1.0], 2.0, 14.0, false);
  addCeilingLightBar('hv_l_srv_e', 7.8, 4.35, 0.0, true, [0.72, 0.92, 1.0], 2.0, 14.0, false);

  b.addRoomLight({ id: 'hv_sky_n', position: new Vector3(0.0, 6.2, -14.0), color: [0.92, 0.96, 1.0], intensity: 2.3, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'hv_sky_w', position: new Vector3(-22.0, 6.2, 0.0), color: [0.95, 0.96, 1.0], intensity: 2.3, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'hv_sky_e', position: new Vector3(22.0, 6.2, 0.0), color: [1.0, 0.95, 0.88], intensity: 2.3, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'hv_sky_s', position: new Vector3(0.0, 6.2, 16.0), color: [0.94, 0.97, 1.0], intensity: 2.2, range: 24.0, shootableFixture: false });

  // 4 FLUSH WALL-MOUNTED CCTVS, ACOUSTIC ROOMS, 16 SPAWNS & 28 WAYPOINTS
  addWallCctv('hv_cam_north', 'CAM 01 GRAND CONCOURSE', -7.5, 4.4, -11.0, 'z', -1, new Vector3(-5.0, 1.4, -20.0));
  addWallCctv('hv_cam_west', 'CAM 02 WEST GALLERY', -30.0, 4.4, -3.5, 'x', 1, new Vector3(-20.0, 1.2, 4.0));
  addWallCctv('hv_cam_south', 'CAM 03 ARMORED DOCK', 7.5, 4.4, 11.0, 'z', 1, new Vector3(4.0, 1.2, 19.0));
  addWallCctv('hv_cam_east', 'CAM 04 EAST ROTUNDA', 30.0, 4.4, 3.5, 'x', -1, new Vector3(20.0, 1.2, -4.0));

  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['hv_mezz_2f', 'EXECUTIVE MEZZANINE', '2F', -9.0, 3.0, -24.0, 9.0, WALL_H, -17.0],
    ['hv_vault_pass', 'BULLION PASSAGE', '1F', -3.8, 0, -11.0, 3.8, 4.6, 11.0],
    ['hv_srv_tun', 'SERVER CORE TUNNEL', '1F', -12.0, 0, -3.5, 12.0, 4.6, 3.5],
    ['hv_sbay', 'SOUTH ARMORED BAY', '1F', -16.2, 0, 21.2, 16.2, 4.3, 28.0],
    ['hv_n_conc', 'GRAND CONCOURSE', '1F', -26.0, 0, -28.0, 26.0, WALL_H, -11.0],
    ['hv_w_gal', 'WEST GALLERY', '1F', -30.0, 0, -22.0, -12.0, WALL_H, 22.0],
    ['hv_s_dock', 'ARMORED DOCK', '1F', -26.0, 0, 11.0, 26.0, WALL_H, 21.2],
    ['hv_e_rot', 'EAST ROTUNDA', '1F', 12.0, 0, -22.0, 30.0, WALL_H, 22.0],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: floor === '2F' ? 'tile' : 'concrete' });
  }

  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['p_n_w', 'hv_n_conc', 'hv_w_gal', [-22.0, 1.5, -16.0]],
    ['p_n_e', 'hv_n_conc', 'hv_e_rot', [22.0, 1.5, -16.0]],
    ['p_s_w', 'hv_s_dock', 'hv_w_gal', [-22.0, 1.5, 16.0]],
    ['p_s_e', 'hv_s_dock', 'hv_e_rot', [22.0, 1.5, 16.0]],
    ['p_n_v', 'hv_n_conc', 'hv_vault_pass', [0.0, 1.5, -11.0]],
    ['p_s_v', 'hv_s_dock', 'hv_vault_pass', [0.0, 1.5, 11.0]],
    ['p_w_srv', 'hv_w_gal', 'hv_srv_tun', [-12.0, 1.5, 0.0]],
    ['p_e_srv', 'hv_e_rot', 'hv_srv_tun', [12.0, 1.5, 0.0]],
    ['p_v_srv', 'hv_vault_pass', 'hv_srv_tun', [0.0, 1.5, 0.0]],
    ['p_s_sbay', 'hv_s_dock', 'hv_sbay', [-7.5, 1.5, 21.4]],
    ['p_n_mz_w', 'hv_n_conc', 'hv_mezz_2f', [-12.0, 1.8, -22.0]],
    ['p_n_mz_e', 'hv_n_conc', 'hv_mezz_2f', [12.0, 1.8, -22.0]],
  ];
  for (const [id, roomA, roomB, pos] of openPortals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'hv_sp_atk_nw', label: 'NORTHWEST CONCOURSE', team: 'attacker', position: new Vector3(-23.5, 0.05, -20.0), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_n_c', label: 'NORTH CONCOURSE', team: 'attacker', position: new Vector3(-2.5, 0.05, -25.8), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_w_n', label: 'WEST GALLERY N', team: 'attacker', position: new Vector3(-26.8, 0.05, -2.5), yawRad: Math.PI },
    { id: 'hv_sp_atk_w_s', label: 'WEST GALLERY S', team: 'attacker', position: new Vector3(-19.5, 0.05, 6.2), yawRad: Math.PI },
    { id: 'hv_sp_atk_sw', label: 'SOUTHWEST DOCK', team: 'attacker', position: new Vector3(-23.0, 0.05, 24.5), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_s_w', label: 'ARMORED DOCK W', team: 'attacker', position: new Vector3(-13.5, 0.05, 14.0), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_sbay', label: 'SOUTH BAY W', team: 'attacker', position: new Vector3(-7.5, 0.05, 24.8), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_vault', label: 'BULLION PASSAGE', team: 'attacker', position: new Vector3(1.2, 0.05, -8.2), yawRad: Math.PI },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'hv_sp_def_ne', label: 'NORTHEAST CONCOURSE', team: 'defender', position: new Vector3(23.5, 0.05, -20.0), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_n_e', label: 'NORTH CONCOURSE E', team: 'defender', position: new Vector3(5.5, 0.05, -25.8), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_e_n', label: 'EAST ROTUNDA N', team: 'defender', position: new Vector3(19.2, 0.05, -6.5), yawRad: Math.PI },
    { id: 'hv_sp_def_e_s', label: 'EAST ROTUNDA S', team: 'defender', position: new Vector3(26.2, 0.05, 2.5), yawRad: 0 },
    { id: 'hv_sp_def_se', label: 'SOUTHEAST DOCK', team: 'defender', position: new Vector3(23.0, 0.05, 24.5), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_s_e', label: 'ARMORED DOCK E', team: 'defender', position: new Vector3(13.5, 0.05, 14.0), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_sbay_e', label: 'SOUTH BAY E', team: 'defender', position: new Vector3(7.5, 0.05, 24.8), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_mezz', label: 'MEZZANINE OVERPASS', team: 'defender', position: new Vector3(4.5, BRIDGE_Y + 0.05, -20.5), yawRad: 0 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-23.0, 0.14, -18.0), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(23.0, 0.14, 18.0), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(0.0, 0.14, 24.5), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'hv_circuit_core',
      label: 'Bullion Passage & Grand Concourse',
      floorLabel: '1F',
      siteA: { callout: '1F BULLION PASSAGE', floor: '1F', center: new Vector3(0.0, 0, -2.5), radiusM: 3.0 },
      siteB: { callout: '1F ARMORED DOCK', floor: '1F', center: new Vector3(0.0, 0, 17.5), radiusM: 3.0 },
      defenderSpawns,
    },
    false,
  );

  const loopWaypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_hv_n1', '1F', 'roam', -22.0, 0, -19.5],
    ['wp_hv_n2', '1F', 'roam', -8.0, 0, -14.2],
    ['wp_hv_n3', '1F', 'roam', 0.0, 0, -25.6],
    ['wp_hv_n4', '1F', 'roam', 8.0, 0, -14.2],
    ['wp_hv_ne', '1F', 'roam', 22.0, 0, -19.5],
    ['wp_hv_e1', '1F', 'roam', 19.2, 0, -7.0],
    ['wp_hv_e2', '1F', 'roam', 20.5, 0, 0.5],
    ['wp_hv_e3', '1F', 'roam', 25.5, 0, 10.5],
    ['wp_hv_se', '1F', 'roam', 22.0, 0, 19.5],
    ['wp_hv_s1', '1F', 'roam', 14.0, 0, 18.2],
    ['wp_hv_s2', '1F', 'roam', 0.0, 0, 14.6],
    ['wp_hv_s3', '1F', 'roam', -14.0, 0, 18.2],
    ['wp_hv_sw', '1F', 'roam', -22.0, 0, 19.5],
    ['wp_hv_w1', '1F', 'roam', -19.2, 0, 7.0],
    ['wp_hv_w2', '1F', 'roam', -20.5, 0, -0.5],
    ['wp_hv_w3', '1F', 'roam', -26.0, 0, -10.5],
    ['wp_hv_v_n', '1F', 'approach', 1.2, 0, -7.8],
    ['wp_hv_v_c', '1F', 'anchor', 1.4, 0, 0.0],
    ['wp_hv_v_s', '1F', 'approach', -1.2, 0, 7.8],
    ['wp_hv_srv_w', '1F', 'approach', -7.5, 0, -0.5],
    ['wp_hv_srv_e', '1F', 'approach', 7.5, 0, 0.5],
    ['wp_hv_mz_w', '2F', 'anchor', -4.8, BRIDGE_Y, -20.5],
    ['wp_hv_mz_e', '2F', 'anchor', 4.8, BRIDGE_Y, -20.5],
    ['wp_hv_sb_w', '1F', 'roam', -8.0, 0, 24.8],
    ['wp_hv_sb_e', '1F', 'roam', 8.0, 0, 24.8],
    ['wp_hv_u_mz_w', '1F', 'roam', -5.5, 0, -20.5],
    ['wp_hv_u_mz_e', '1F', 'roam', 5.5, 0, -20.5],
    ['wp_hv_s_mid_out', '1F', 'roam', -0.5, 0, 18.6],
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
