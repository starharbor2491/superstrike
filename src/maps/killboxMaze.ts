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
 * KILLBOX CIRCUIT — Continuous Industrial Proving-Ground Raceway (64m x 52m)
 *
 * Racecar-track circuit layout built for nonstop circular hunting with branching shortcuts
 * and abundant rhythmic cover along every straight, chicane, and hairpin:
 * - Central Infield Core (`X in [-13..+13], Z in [-9.5..+9.5]`): Solid 2-story Command Pit
 *   structure (NOT an open arena) pierced by TWO tactical shortcut branches:
 *     * Branch A — Central Pit-Lane Cut-Through (N<->S, `X in [-3.2..+3.2]`)
 *     * Branch B — Inner Breach Cross-Cut (W<->E, `Z in [-3.0..+3.0]`)
 * - Continuous 360° Main Raceway Circuit (~205m lap around the infield core):
 *     * North Straight (`Z in [-21..-10]`) + Branch C (North Paddock Garage Bypass w/ SWAT BearCat)
 *     * West S-Chicane (`X in [-32..-13]`) carved by staggered masonry & concrete apex islands
 *     * South Backstretch (`Z in [+10..+20.5]`) + Branch D (South Service Bypass)
 *     * East Sweeper (`X in [+13..+32]`) passing beneath Branch E (2F Steel Spotter Overpass)
 */
export function buildKillboxMazeMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'killbox_maze', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0048;
  scene.fogColor = new Color3(0.14, 0.19, 0.26);

  // =========================================================================
  // 1. MULTI-CHANNEL FORGED PBR MATERIAL PALETTE (LEAN MERGED BUCKETS)
  // =========================================================================
  const registerForged = (
    name: string,
    kind: Parameters<typeof forgeMultiChannelPbrMaterial>[2],
    opts: Parameters<typeof forgeMultiChannelPbrMaterial>[3],
    castShadow = false,
  ): PBRMaterial => {
    const bundle = forgeMultiChannelPbrMaterial(scene, `kb_${name}`, kind, opts);
    b.registerMaterial(bundle.material, bundle.textures, castShadow);
    return bundle.material;
  };

  const floorTrack = registerForged(
    'floor_track',
    'wet_concrete_floor',
    { baseHex: '#3c4552', accentHex: '#1b2028', seed: 11, size: 256, normalStrength: 1.45, uvScale: 0.72 },
    false,
  );
  floorTrack.roughness = 0.82;
  floorTrack.specularIntensity = 0.30;

  const floorPit = registerForged(
    'floor_pit',
    'wet_concrete_floor',
    { baseHex: '#5a6676', accentHex: '#28303c', seed: 29, size: 256, normalStrength: 1.25, uvScale: 0.75 },
    false,
  );
  floorPit.roughness = 0.78;
  floorPit.specularIntensity = 0.32;

  const wallConcrete = registerForged(
    'wall_concrete',
    'formwork_concrete',
    { baseHex: '#657282', accentHex: '#29323e', seed: 43, size: 256, normalStrength: 2.7, uvScale: 0.62 },
    true,
  );

  const wallBrick = registerForged(
    'wall_brick',
    'tactical_brick',
    { baseHex: '#94503d', accentHex: '#301f1a', seed: 61, size: 256, normalStrength: 3.0, uvScale: 0.85 },
    true,
  );

  const woodTimber = registerForged(
    'wood_timber',
    'plywood_softwall',
    { baseHex: '#ad804f', accentHex: '#46301b', seed: 67, size: 256, normalStrength: 2.5, uvScale: 0.95 },
    true,
  );

  const steelSheet = registerForged(
    'steel_sheet',
    'corrugated_steel',
    { baseHex: '#3e546b', accentHex: '#182432', seed: 71, size: 256, normalStrength: 3.1, uvScale: 1.12 },
    true,
  );
  steelSheet.roughness = 0.52;
  steelSheet.metallic = 0.48;

  const steelDark = registerForged(
    'steel_dark',
    'brushed_metal_trim',
    { baseHex: '#2d3744', accentHex: '#13181f', seed: 73, size: 256, normalStrength: 0.70, uvScale: 0.90 },
    true,
  );

  const steelCatwalk = registerForged(
    'steel_diamond',
    'diamond_plate',
    { baseHex: '#526072', accentHex: '#202832', seed: 83, size: 256, normalStrength: 2.35, uvScale: 1.25 },
    true,
  );

  const kerbRed = registerForged(
    'kerb_red',
    'tactical_brick',
    { baseHex: '#b8382c', accentHex: '#421612', seed: 109, size: 256, normalStrength: 1.2, uvScale: 1.1 },
    false,
  );
  kerbRed.roughness = 0.72;

  const kerbWhite = registerForged(
    'kerb_white',
    'formwork_concrete',
    { baseHex: '#d5dde6', accentHex: '#7d8896', seed: 117, size: 256, normalStrength: 1.1, uvScale: 1.1 },
    false,
  );
  kerbWhite.roughness = 0.74;

  const ceilingDark = registerForged(
    'ceiling_baffle',
    'acoustic_ceiling',
    { baseHex: '#2a3340', accentHex: '#151a22', seed: 151, size: 256, normalStrength: 2.4, uvScale: 0.70 },
    false,
  );

  const hazardTrim = registerForged(
    'hazard_trim',
    'hazard_stripe',
    { baseHex: '#e4a424', accentHex: '#1c2026', seed: 163, size: 256, normalStrength: 1.5, uvScale: 1.4 },
    false,
  );
  hazardTrim.roughness = 0.80;
  hazardTrim.specularIntensity = 0.22;

  const makeHdrGlowMat = (name: string, r: number, g: number, bl: number): StandardMaterial => {
    const m = new StandardMaterial(`kb_glow_${name}`, scene);
    m.emissiveColor = new Color3(r, g, bl);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    b.registerMaterial(m);
    return m;
  };
  const glowCyan = makeHdrGlowMat('cyan', 0.62, 2.05, 2.75);
  const glowAmber = makeHdrGlowMat('amber', 2.75, 1.52, 0.44);
  const glowWhite = makeHdrGlowMat('white', 2.15, 2.28, 2.50);

  b.addSkyBackdrop('#1a2c44', '#395578', '#68829d');

  const addFramedWall = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial,
    castShadow = true,
  ): void => {
    b.addSolid(name, x0, y0, z0, x1, y1, z1, mat, 'concrete', true, castShadow);
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    const eX = alongX ? 0 : 0.03;
    const eZ = alongX ? 0.03 : 0;
    const trimTop = Math.min(y1 - 0.06, y0 + 0.16);
    if (trimTop > y0 + 0.04) {
      b.addDeco(`${name}_base`, x0 - eX, y0, z0 - eZ, x1 + eX, trimTop, z1 + eZ, steelDark, false);
    }
    b.addDeco(`${name}_cap`, x0 - eX - 0.02, y1 - 0.08, z0 - eZ - 0.02, x1 + eX + 0.02, y1 + 0.02, z1 + eZ + 0.02, steelDark, false);
  };

  const addApexKerb = (prefix: string, x0: number, z0: number, x1: number, z1: number, segments: number): void => {
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    for (let i = 0; i < segments; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const mat = i % 2 === 0 ? kerbRed : kerbWhite;
      if (alongX) {
        b.addDeco(`${prefix}_${i}`, x0 + (x1 - x0) * t0, 0.0, z0, x0 + (x1 - x0) * t1, 0.06, z1, mat, false);
      } else {
        b.addDeco(`${prefix}_${i}`, x0, 0.0, z0 + (z1 - z0) * t0, x1, 0.06, z0 + (z1 - z0) * t1, mat, false);
      }
    }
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

  const WALL_H = 6.8;
  const CORE_H = 5.4;
  const GARAGE_H = 4.2;
  const BRIDGE_Y = 3.2;

  // =========================================================================
  // 2. TRACK SLAB, OUTER CIRCUIT PERIMETER & PAINTED RACING LINES
  // =========================================================================
  b.addSolid('kb_floor_main', -32.2, -0.4, -26.2, 32.2, 0.0, 26.2, floorTrack, 'concrete', true, false);
  b.addDeco('kb_pit_pad_ns', -3.6, 0.004, -10.4, 3.6, 0.012, 10.4, floorPit, false);
  b.addDeco('kb_pit_pad_we', -13.4, 0.004, -3.4, 13.4, 0.012, 3.4, floorPit, false);
  b.addDeco('kb_paddock_pad', -18.5, 0.004, -25.8, 18.5, 0.012, -21.0, floorPit, false);
  b.addDeco('kb_south_bypass_pad', -16.5, 0.004, 21.0, 16.5, 0.012, 25.8, floorPit, false);

  addFramedWall('perim_north', -32.6, 0, -26.6, 32.6, WALL_H, -26.0, wallConcrete);
  addFramedWall('perim_south', -32.6, 0, 26.0, 32.6, WALL_H, 26.6, wallConcrete);
  addFramedWall('perim_west', -32.6, 0, -26.0, -32.0, WALL_H, 26.0, wallConcrete);
  addFramedWall('perim_east', 32.0, 0, -26.0, 32.6, WALL_H, 26.0, wallConcrete);

  b.addSolid('corner_nw_bunk', -32.0, 0, -26.0, -28.0, WALL_H, -22.2, wallConcrete);
  b.addSolid('corner_ne_bunk', 28.0, 0, -26.0, 32.0, WALL_H, -22.2, wallConcrete);
  b.addSolid('corner_sw_bunk', -32.0, 0, 22.2, -28.0, WALL_H, 26.0, wallConcrete);
  b.addSolid('corner_se_bunk', 28.0, 0, 22.2, 32.0, WALL_H, 26.0, wallConcrete);

  addApexKerb('kerb_nw_in', -13.9, -9.8, -13.0, -3.5, 6);
  addApexKerb('kerb_n_in', -13.0, -10.3, -3.8, -9.5, 8);
  addApexKerb('kerb_ne_in', 3.8, -10.3, 13.0, -9.5, 8);
  addApexKerb('kerb_e_in', 13.0, -9.5, 13.9, -3.5, 6);
  addApexKerb('kerb_se_in', 3.8, 9.5, 13.0, 10.3, 8);
  addApexKerb('kerb_sw_in', -13.0, 9.5, -3.8, 10.3, 8);
  addApexKerb('kerb_w_chic1', -21.2, -9.6, -20.5, -2.6, 6);
  addApexKerb('kerb_w_chic2', -25.6, 2.2, -24.9, 9.2, 6);

  b.addDeco('stripe_pit_n', -3.2, 0.015, -10.2, 3.2, 0.022, -9.6, hazardTrim, false);
  b.addDeco('stripe_pit_s', -3.2, 0.015, 9.6, 3.2, 0.022, 10.2, hazardTrim, false);
  b.addDeco('stripe_pit_w', -13.6, 0.015, -3.0, -13.0, 0.022, 3.0, hazardTrim, false);
  b.addDeco('stripe_pit_e', 13.0, 0.015, -3.0, 13.6, 0.022, 3.0, hazardTrim, false);

  // =========================================================================
  // 3. CENTRAL INFIELD CORE (SOLID COMMAND PIT BUILDING WITH 2 CROSS BRANCHES)
  // =========================================================================
  addFramedWall('core_nw_n', -13.0, 0, -9.5, -3.2, CORE_H, -8.9, wallConcrete);
  addFramedWall('core_nw_w', -13.0, 0, -8.9, -12.4, CORE_H, -3.0, wallBrick);
  addFramedWall('core_nw_s', -12.4, 0, -3.6, -3.2, CORE_H, -3.0, wallBrick);
  addFramedWall('core_nw_e_low', -3.8, 0, -8.9, -3.2, 1.15, -3.6, wallConcrete);
  addFramedWall('core_nw_e_hi', -3.8, 2.85, -8.9, -3.2, CORE_H, -3.6, wallConcrete);
  b.addSolid('core_nw_e_p1', -3.8, 1.15, -8.9, -3.2, 2.85, -7.8, steelDark, 'thin_metal');
  b.addSolid('core_nw_e_p2', -3.8, 1.15, -4.4, -3.2, 2.85, -3.6, steelDark, 'thin_metal');
  b.addGlassPartition({ id: 'kb_glass_pit_nw', position: new Vector3(-3.5, 2.0, -6.1), width: 3.3, height: 1.65, yawRad: Math.PI * 0.5 });
  b.addSolid('core_nw_roof', -13.1, CORE_H, -9.6, -3.1, CORE_H + 0.35, -3.0, steelSheet, 'thin_metal', false);

  addFramedWall('core_ne_n', 3.2, 0, -9.5, 13.0, CORE_H, -8.9, wallConcrete);
  addFramedWall('core_ne_e', 12.4, 0, -8.9, 13.0, CORE_H, -3.0, steelSheet);
  addFramedWall('core_ne_s', 3.2, 0, -3.6, 12.4, CORE_H, -3.0, wallConcrete);
  addFramedWall('core_ne_w_low', 3.2, 0, -8.9, 3.8, 1.15, -3.6, wallConcrete);
  addFramedWall('core_ne_w_hi', 3.2, 2.85, -8.9, 3.8, CORE_H, -3.6, wallConcrete);
  b.addSolid('core_ne_w_p1', 3.2, 1.15, -8.9, 3.8, 2.85, -7.8, steelDark, 'thin_metal');
  b.addSolid('core_ne_w_p2', 3.2, 1.15, -4.4, 3.8, 2.85, -3.6, steelDark, 'thin_metal');
  b.addGlassPartition({ id: 'kb_glass_pit_ne', position: new Vector3(3.5, 2.0, -6.1), width: 3.3, height: 1.65, yawRad: Math.PI * 0.5 });
  b.addSolid('core_ne_roof', 3.1, CORE_H, -9.6, 13.1, CORE_H + 0.35, -3.0, steelSheet, 'thin_metal', false);

  addFramedWall('core_sw_s', -13.0, 0, 8.9, -3.2, CORE_H, 9.5, wallConcrete);
  addFramedWall('core_sw_w', -13.0, 0, 3.0, -12.4, CORE_H, 8.9, wallBrick);
  addFramedWall('core_sw_n', -12.4, 0, 3.0, -3.2, CORE_H, 3.6, wallBrick);
  addFramedWall('core_sw_e', -3.8, 0, 3.6, -3.2, CORE_H, 8.9, wallConcrete);
  b.addSolid('core_sw_roof', -13.1, CORE_H, 3.0, -3.1, CORE_H + 0.35, 9.6, steelSheet, 'thin_metal', false);

  addFramedWall('core_se_s', 3.2, 0, 8.9, 13.0, CORE_H, 9.5, wallConcrete);
  addFramedWall('core_se_e', 12.4, 0, 3.0, 13.0, CORE_H, 8.9, steelSheet);
  addFramedWall('core_se_n', 3.2, 0, 3.0, 12.4, CORE_H, 3.6, wallConcrete);
  addFramedWall('core_se_w_low', 3.2, 0, 3.6, 3.8, 1.15, 8.9, wallConcrete);
  addFramedWall('core_se_w_hi', 3.2, 2.85, 3.6, 3.8, CORE_H, 8.9, wallConcrete);
  b.addSolid('core_se_w_p1', 3.2, 1.15, 3.6, 3.8, 2.85, 4.5, steelDark, 'thin_metal');
  b.addSolid('core_se_w_p2', 3.2, 1.15, 7.9, 3.8, 2.85, 8.9, steelDark, 'thin_metal');
  b.addGlassPartition({ id: 'kb_glass_pit_se', position: new Vector3(3.5, 2.0, 6.2), width: 3.3, height: 1.65, yawRad: Math.PI * 0.5 });
  b.addSolid('core_se_roof', 3.1, CORE_H, 3.0, 13.1, CORE_H + 0.35, 9.6, steelSheet, 'thin_metal', false);

  b.addSolid('pit_roof_ns', -3.6, 4.15, -9.5, 3.6, 4.45, 9.5, ceilingDark, 'concrete', false, false);
  b.addSolid('pit_roof_we_w', -13.0, 4.15, -3.4, -3.6, 4.45, 3.4, ceilingDark, 'concrete', false, false);
  b.addSolid('pit_roof_we_e', 3.6, 4.15, -3.4, 13.0, 4.45, 3.4, ceilingDark, 'concrete', false, false);
  b.addDeco('pit_fascia_n', -3.6, 4.10, -9.62, 3.6, 5.40, -9.40, steelDark, false);
  b.addDeco('pit_fascia_s', -3.6, 4.10, 9.40, 3.6, 5.40, 9.62, steelDark, false);
  b.addDeco('pit_fascia_w', -13.12, 4.10, -3.4, -12.90, 5.40, 3.4, steelDark, false);
  b.addDeco('pit_fascia_e', 12.90, 4.10, -3.4, 13.12, 5.40, 3.4, steelDark, false);

  // =========================================================================
  // 4. OUTER CIRCUIT BRANCHES
  // =========================================================================
  addFramedWall('pad_div_w', -18.0, 0, -21.2, -11.5, GARAGE_H, -20.6, wallConcrete);
  addFramedWall('pad_div_c1', -7.2, 0, -21.2, -2.0, GARAGE_H, -20.6, wallBrick);
  addFramedWall('pad_div_c2', 2.0, 0, -21.2, 7.2, GARAGE_H, -20.6, wallBrick);
  addFramedWall('pad_div_e', 11.5, 0, -21.2, 18.0, GARAGE_H, -20.6, wallConcrete);
  b.addSolid('pad_lintel_w', -11.5, 3.2, -21.2, -7.2, GARAGE_H, -20.6, steelDark, 'thin_metal', false);
  b.addSolid('pad_lintel_c', -2.0, 3.2, -21.2, 2.0, GARAGE_H, -20.6, steelDark, 'thin_metal', false);
  b.addSolid('pad_lintel_e', 7.2, 3.2, -21.2, 11.5, GARAGE_H, -20.6, steelDark, 'thin_metal', false);
  b.addSolid('pad_roof', -18.2, GARAGE_H, -26.0, 18.2, GARAGE_H + 0.30, -20.5, ceilingDark, 'concrete', false, false);
  b.addSwatBearCat('kb_bearcat_paddock', -12.8, 0, -23.5, Math.PI * 0.5);

  addFramedWall('w_chic1_core', -21.5, 0, -9.5, -17.5, 3.8, -3.5, wallBrick);
  addFramedWall('w_chic2_core', -28.5, 0, 2.5, -24.5, 3.8, 9.0, wallConcrete);

  addFramedWall('sbyp_div_w', -16.5, 0, 20.6, -10.5, 3.9, 21.2, steelSheet);
  addFramedWall('sbyp_div_c', -5.5, 0, 20.6, 5.5, 3.9, 21.2, wallConcrete);
  addFramedWall('sbyp_div_e', 10.5, 0, 20.6, 16.5, 3.9, 21.2, steelSheet);
  b.addSolid('sbyp_lintel_w', -10.5, 3.0, 20.6, -5.5, 3.9, 21.2, steelDark, 'thin_metal', false);
  b.addSolid('sbyp_lintel_e', 5.5, 3.0, 20.6, 10.5, 3.9, 21.2, steelDark, 'thin_metal', false);
  b.addSolid('sbyp_roof', -16.6, 3.9, 20.5, 16.6, 4.2, 26.0, ceilingDark, 'concrete', false, false);

  b.addSolid('e_bridge_deck', 18.5, BRIDGE_Y - 0.24, -5.5, 26.5, BRIDGE_Y, 5.5, steelCatwalk, 'thin_metal');
  b.addSolid('e_bridge_p_nw', 18.5, 0, -5.5, 19.3, BRIDGE_Y - 0.24, -4.5, steelDark, 'thin_metal');
  b.addSolid('e_bridge_p_sw', 18.5, 0, 4.5, 19.3, BRIDGE_Y - 0.24, 5.5, steelDark, 'thin_metal');
  b.addSolid('e_bridge_p_ne', 25.7, 0, -5.5, 26.5, BRIDGE_Y - 0.24, -4.5, steelDark, 'thin_metal');
  b.addSolid('e_bridge_p_se', 25.7, 0, 4.5, 26.5, BRIDGE_Y - 0.24, 5.5, steelDark, 'thin_metal');
  b.addSolid('e_bridge_rail_w1', 18.5, BRIDGE_Y, -5.5, 18.8, BRIDGE_Y + 1.05, -1.6, steelDark, 'thin_metal');
  b.addSolid('e_bridge_rail_w2', 18.5, BRIDGE_Y, 1.6, 18.8, BRIDGE_Y + 1.05, 5.5, steelDark, 'thin_metal');
  b.addSolid('e_bridge_rail_e1', 26.2, BRIDGE_Y, -5.5, 26.5, BRIDGE_Y + 1.05, -1.6, steelDark, 'thin_metal');
  b.addSolid('e_bridge_rail_e2', 26.2, BRIDGE_Y, 1.6, 26.5, BRIDGE_Y + 1.05, 5.5, steelDark, 'thin_metal');

  b.addStaircase({
    name: 'kb_stair_e_north',
    x0: 23.0,
    z0: -11.8,
    x1: 26.0,
    z1: -5.5,
    yLow: 0,
    yHigh: BRIDGE_Y,
    riseAxis: '+z',
    treadMat: steelCatwalk,
    railMat: steelDark,
  });
  b.addStaircase({
    name: 'kb_stair_e_south',
    x0: 23.0,
    z0: 5.5,
    x1: 26.0,
    z1: 11.8,
    yLow: 0,
    yHigh: BRIDGE_Y,
    riseAxis: '-z',
    treadMat: steelCatwalk,
    railMat: steelDark,
  });

  // =========================================================================
  // 5. SOFT DRYWALL BREACH WALLS & DESTRUCTIBLE ALL-MATERIAL VOXEL COVER
  // =========================================================================
  b.addSoftWall({ id: 'kb_soft_branch_w', position: new Vector3(-12.7, 0, -1.50), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('kb_branch_w_jamb', -13.00, 0, 0.00, -12.40, 4.15, 0.28, steelDark, 'thin_metal');
  b.addSolid('kb_branch_w_hdr', -13.00, 2.80, -3.00, -12.40, 4.15, 0.00, steelDark, 'thin_metal', false);
  b.addSoftWall({ id: 'kb_soft_branch_e', position: new Vector3(12.7, 0, 1.50), width: 3.0, height: 2.8, yawRad: Math.PI * 0.5 });
  b.addSolid('kb_branch_e_jamb', 12.40, 0, -0.28, 13.00, 4.15, 0.00, steelDark, 'thin_metal');
  b.addSolid('kb_branch_e_hdr', 12.40, 2.80, 0.00, 13.00, 4.15, 3.00, steelDark, 'thin_metal', false);
  b.addSoftWall({ id: 'kb_soft_chic_n', position: new Vector3(-15.3, 0, -6.5), width: 3.4, height: 2.8, yawRad: 0 });
  b.addSolid('kb_chic_jamb_w', -17.50, 0, -6.70, -17.00, 4.0, -6.30, steelDark, 'thin_metal');
  b.addSolid('kb_chic_jamb_e', -13.60, 0, -6.70, -13.00, 4.0, -6.30, steelDark, 'thin_metal');
  b.addSolid('kb_chic_header', -17.00, 2.80, -6.70, -13.60, 4.0, -6.30, steelDark, 'thin_metal', false);
  b.addSoftWall({ id: 'kb_soft_pit_mid', position: new Vector3(-1.9, 0, -3.30), width: 2.6, height: 2.8, yawRad: 0 });
  b.addSolid('kb_pit_jamb', -0.60, 0, -3.48, -0.36, 4.15, -3.12, steelDark, 'thin_metal');
  b.addSolid('kb_pit_header', -3.20, 2.80, -3.48, -0.60, 4.15, -3.12, steelDark, 'thin_metal', false);

  b.addDestructibleConcrete({ id: 'kb_vox_n_w', x0: -11.8, y0: 0, z0: -15.66, x1: -9.2, y1: 1.44, z1: -15.14, material: wallConcrete });
  b.addDestructibleConcrete({ id: 'kb_vox_n_e', x0: 9.2, y0: 0, z0: -15.06, x1: 11.8, y1: 1.44, z1: -14.54, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'kb_vox_w_wood1', x0: -28.0, y0: 0, z0: -7.42, x1: -25.6, y1: 1.70, z1: -6.98, materialKind: 'wood', material: woodTimber });
  b.addDestructibleMaterial({ id: 'kb_vox_w_brick', x0: -19.4, y0: 0, z0: 4.95, x1: -17.0, y1: 1.70, z1: 5.45, materialKind: 'brick', material: wallBrick });
  b.addDestructibleConcrete({ id: 'kb_vox_s_w', x0: -10.8, y0: 0, z0: 14.94, x1: -8.2, y1: 1.44, z1: 15.46, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'kb_vox_s_metal', x0: 7.2, y0: 0, z0: 15.39, x1: 9.8, y1: 1.64, z1: 15.81, materialKind: 'metal', material: steelSheet });
  b.addDestructibleConcrete({ id: 'kb_vox_e_n', x0: 16.94, y0: 0, z0: -11.2, x1: 17.46, y1: 1.44, z1: -8.8, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'kb_vox_e_wood', x0: 16.38, y0: 0, z0: 6.0, x1: 16.82, y1: 1.70, z1: 8.4, materialKind: 'wood', material: woodTimber });
  b.addDestructibleConcrete({ id: 'kb_vox_pit_n', x0: -2.4, y0: 0, z0: -5.44, x1: -0.6, y1: 1.30, z1: -4.96, material: wallConcrete });
  b.addDestructibleMaterial({ id: 'kb_vox_bridge', x0: 21.4, y0: BRIDGE_Y, z0: -0.21, x1: 23.6, y1: BRIDGE_Y + 1.24, z1: 0.21, materialKind: 'wood', material: woodTimber });

  // =========================================================================
  // 6. ABUNDANT RHYTHMIC COVER ALONG EVERY STRAIGHT, APEX & BRANCH
  // =========================================================================
  b.addEditedJerseyBarrier('kb_jb_n1', new Vector3(-20.2, 0, -14.2), 0.25);
  b.addEditedJerseyBarrier('kb_jb_n2', new Vector3(-3.8, 0, -17.2), -0.15);
  b.addEditedJerseyBarrier('kb_jb_n3', new Vector3(4.2, 0, -13.2), 0.18);
  b.addEditedJerseyBarrier('kb_jb_n4', new Vector3(19.5, 0, -16.8), -0.28);
  b.addSketchfabSandbags('kb_sb_n1', -15.5, 0, -18.2, 0.12);
  b.addSketchfabPalletCrates('kb_cr_n1', 0.0, 0, -15.4, 0.35);
  b.addSketchfabOilDrum('kb_dr_n1', 15.2, 0, -13.0, 0.2);

  b.addSketchfabPalletCrates('kb_cr_pad_e', 9.6, 0, -23.6, 0.15);
  b.addSketchfabOilDrum('kb_dr_pad_c', 0.4, 0, -24.0, 0.4);

  b.addSketchfabSandbags('kb_sb_w1', -28.4, 0, -14.8, Math.PI * 0.42);
  b.addEditedJerseyBarrier('kb_jb_w1', new Vector3(-24.8, 0, -1.8), Math.PI * 0.35);
  b.addSketchfabPalletCrates('kb_cr_w1', -15.6, 0, 0.8, 0.2);
  b.addSketchfabOilDrum('kb_dr_w1', -21.8, 0, 9.8, 0.6);
  b.addEditedJerseyBarrier('kb_jb_w2', new Vector3(-26.2, 0, 16.4), -0.42);
  b.addSketchfabSandbags('kb_sb_w2', -17.8, 0, 15.8, 0.15);

  b.addEditedJerseyBarrier('kb_jb_s1', new Vector3(-4.2, 0, 13.6), 0.15);
  b.addSketchfabPalletCrates('kb_cr_s1', 2.2, 0, 17.4, -0.2);
  b.addSketchfabSandbags('kb_sb_s1', 15.8, 0, 14.0, -0.25);
  b.addEditedJerseyBarrier('kb_jb_s2', new Vector3(22.4, 0, 18.2), 0.45);
  b.addSketchfabOilDrum('kb_dr_sbyp', -2.4, 0, 23.6, 0.5);
  b.addSketchfabPalletCrates('kb_cr_sbyp', 7.4, 0, 23.6, 0.1);

  b.addEditedJerseyBarrier('kb_jb_e1', new Vector3(28.2, 0, -10.5), Math.PI * 0.48);
  b.addSketchfabPalletCrates('kb_cr_e1', 21.8, 0, -1.8, 0.25);
  b.addSketchfabSandbags('kb_sb_e1', 28.8, 0, 2.2, Math.PI * 0.52);
  b.addEditedJerseyBarrier('kb_jb_e2', new Vector3(21.4, 0, 9.8), -0.22);
  b.addSketchfabOilDrum('kb_dr_e1', 28.6, 0, 11.4, 0.3);

  b.addSketchfabOilDrum('kb_dr_pit_s', 1.5, 0, 5.4, 0.1);
  b.addSketchfabPalletCrates('kb_cr_cros_w', -8.2, 0, 1.4, 0.15);
  b.addSketchfabPalletCrates('kb_cr_cros_e', 8.2, 0, -1.4, -0.15);

  // =========================================================================
  // 7. DYNAMIC HAVOK CLUTTER PROPS (12 GROUNDED PROPS)
  // =========================================================================
  b.addClutter('kb_ext_pit_n', 'extinguisher', new Vector3(-2.6, 0, -8.2), 0.3);
  b.addClutter('kb_ext_pad_c', 'extinguisher', new Vector3(-4.6, 0, -24.4), -0.2);
  b.addClutter('kb_ext_e_br', 'extinguisher', new Vector3(19.6, 0, -3.4), 0.5);
  b.addClutter('kb_ext_s_byp', 'extinguisher', new Vector3(-13.2, 0, 24.4), 0.1);

  b.addTacticalDeskOrTable('kb_desk_pad', 3.7, 0, -25.0, 5.3, 0.78, -24.2, woodTimber, steelDark);
  b.addClutter('kb_mon_pad', 'monitor', new Vector3(4.5, 0.78, -24.6), 0);
  b.addClutter('kb_chair_pad', 'office_chair', new Vector3(4.5, 0, -23.5), Math.PI);

  b.addTacticalDeskOrTable('kb_desk_pit', -8.15, 0, -2.18, -6.65, 0.78, -1.42, woodTimber, steelDark);
  b.addClutter('kb_mon_pit', 'monitor', new Vector3(-7.4, 0.78, -1.8), 0);
  b.addClutter('kb_chair_pit', 'office_chair', new Vector3(-7.4, 0, -0.7), Math.PI);

  b.addClutter('kb_crate_dyn_w', 'crate', new Vector3(-23.2, 0, -10.8), 0.3);
  b.addClutter('kb_crate_dyn_e', 'crate', new Vector3(16.8, 0, -16.4), -0.2);
  b.addClutter('kb_crate_dyn_s', 'crate', new Vector3(-13.8, 0, 17.8), 0.4);
  b.addClutter('kb_crate_dyn_b', 'crate', new Vector3(20.6, BRIDGE_Y, 2.8), 0.15);

  // =========================================================================
  // 8. WALL SIGNS (ALL BOLTED FLUSH 2CM OFF SOLID UNINTERRUPTED WALLS)
  // =========================================================================
  b.addWallSign({ name: 'kb_sign_pit_n', x: 0.0, y: 4.75, z: -9.64, yawRad: Math.PI, title: 'PIT LANE', subtitle: 'SECTOR 01 · CUT-THROUGH', width: 3.4, height: 0.76, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'kb_sign_pit_s', x: 0.0, y: 4.75, z: 9.64, yawRad: 0, title: 'PIT LANE', subtitle: 'SOUTH ENTRY · BREACH', width: 3.4, height: 0.76, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'kb_sign_chic_w', x: -31.98, y: 4.1, z: 0.0, yawRad: Math.PI * 0.5, title: 'WEST CHICANE', subtitle: 'TURN 1-2 · CIRCUIT', width: 3.6, height: 0.78, accentHex: '#ef4444' });
  b.addWallSign({ name: 'kb_sign_overpass_e', x: 31.98, y: 4.85, z: -10.8, yawRad: -Math.PI * 0.5, title: 'SPOTTER BRIDGE', subtitle: 'TURN 3-4 · 2F OVERPASS', width: 3.6, height: 0.78, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'kb_sign_paddock', x: 0.0, y: 3.65, z: -20.58, yawRad: 0, title: 'PADDOCK GARAGE', subtitle: 'NORTH BYPASS', width: 3.4, height: 0.72, accentHex: '#f59e0b' });

  // =========================================================================
  // 9. PRACTICAL CEILING & TRACK LIGHTING (3 FLUSH SHOOTABLE LIGHTS UNDER SOLID ROOFS)
  // =========================================================================
  addCeilingLightBar('kb_l_pit_c', 0.0, 4.15, 0.0, false, [0.92, 0.96, 1.0], 2.5, 16.0, true);
  addCeilingLightBar('kb_l_pad_c', 0.0, GARAGE_H, -23.4, true, [1.0, 0.88, 0.72], 2.4, 16.0, true);
  addCeilingLightBar('kb_l_sbyp_c', 0.0, 3.9, 23.4, true, [0.82, 0.94, 1.0], 2.4, 16.0, true);

  addCeilingLightBar('kb_l_pit_n', 0.0, 4.15, -6.4, false, [0.90, 0.95, 1.0], 2.0, 14.0, false);
  addCeilingLightBar('kb_l_pit_s', 0.0, 4.15, 6.4, false, [0.90, 0.95, 1.0], 2.0, 14.0, false);
  addCeilingLightBar('kb_l_cros_w', -8.0, 4.15, 0.0, true, [1.0, 0.86, 0.70], 2.0, 13.0, false);
  addCeilingLightBar('kb_l_cros_e', 8.0, 4.15, 0.0, true, [0.78, 0.92, 1.0], 2.0, 13.0, false);
  addCeilingLightBar('kb_l_under_br', 22.5, BRIDGE_Y - 0.24, 0.0, false, [1.0, 0.92, 0.76], 2.2, 14.0, false);

  b.addRoomLight({ id: 'kb_sky_n', position: new Vector3(-6.0, 5.8, -15.5), color: [0.94, 0.97, 1.0], intensity: 2.3, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'kb_sky_w', position: new Vector3(-25.0, 5.8, -1.0), color: [1.0, 0.92, 0.82], intensity: 2.3, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'kb_sky_s', position: new Vector3(4.0, 5.8, 15.5), color: [0.92, 0.96, 1.0], intensity: 2.3, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'kb_sky_e', position: new Vector3(22.0, 5.8, -12.0), color: [0.90, 0.96, 1.0], intensity: 2.2, range: 24.0, shootableFixture: false });

  // =========================================================================
  // 10. 4 FLUSH WALL-MOUNTED CCTVS, ACOUSTIC ROOMS, 16 SPAWNS & 28 WAYPOINTS
  // =========================================================================
  addWallCctv('kb_cam_north', 'CAM 01 NORTH STRAIGHT', -8.0, 4.2, -9.5, 'z', -1, new Vector3(-6.0, 1.2, -17.0));
  addWallCctv('kb_cam_west', 'CAM 02 WEST CHICANE', -32.0, 4.4, -4.0, 'x', 1, new Vector3(-22.0, 1.2, 2.0));
  addWallCctv('kb_cam_south', 'CAM 03 SOUTH BACKSTRETCH', 8.0, 4.2, 9.5, 'z', 1, new Vector3(4.0, 1.2, 17.0));
  addWallCctv('kb_cam_east', 'CAM 04 EAST OVERPASS', 32.0, 4.6, -6.5, 'x', -1, new Vector3(21.0, 1.8, 2.0));

  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['kb_overpass_2f', 'SPOTTER OVERPASS', '2F', 18.0, 2.9, -6.0, 27.0, WALL_H, 6.0],
    ['kb_pit_lane', 'CENTRAL PIT LANE', '1F', -3.6, 0, -9.5, 3.6, 4.4, 9.5],
    ['kb_cross_cut', 'BREACH CROSS-CUT', '1F', -13.0, 0, -3.4, 13.0, 4.4, 3.4],
    ['kb_paddock', 'PADDOCK GARAGE', '1F', -18.5, 0, -26.0, 18.5, GARAGE_H, -20.6],
    ['kb_south_byp', 'SOUTH BYPASS', '1F', -16.6, 0, 20.6, 16.6, 4.2, 26.0],
    ['kb_n_straight', 'NORTH STRAIGHT', '1F', -26.0, 0, -21.0, 26.0, WALL_H, -9.5],
    ['kb_w_chicane', 'WEST S-CHICANE', '1F', -32.0, 0, -21.0, -13.0, WALL_H, 21.0],
    ['kb_s_back', 'SOUTH BACKSTRETCH', '1F', -26.0, 0, 9.5, 26.0, WALL_H, 21.0],
    ['kb_e_sweeper', 'EAST SWEEPER', '1F', 13.0, 0, -21.0, 32.0, WALL_H, 21.0],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: floor === '2F' ? 'metal' : 'concrete' });
  }

  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['p_n_w', 'kb_n_straight', 'kb_w_chicane', [-24.0, 1.5, -15.5]],
    ['p_n_e', 'kb_n_straight', 'kb_e_sweeper', [22.0, 1.5, -15.5]],
    ['p_s_w', 'kb_s_back', 'kb_w_chicane', [-24.0, 1.5, 15.5]],
    ['p_s_e', 'kb_s_back', 'kb_e_sweeper', [22.0, 1.5, 15.5]],
    ['p_n_pit', 'kb_n_straight', 'kb_pit_lane', [0.0, 1.5, -9.5]],
    ['p_s_pit', 'kb_s_back', 'kb_pit_lane', [0.0, 1.5, 9.5]],
    ['p_w_cros', 'kb_w_chicane', 'kb_cross_cut', [-13.0, 1.5, 0.0]],
    ['p_e_cros', 'kb_e_sweeper', 'kb_cross_cut', [13.0, 1.5, 0.0]],
    ['p_pit_cros', 'kb_pit_lane', 'kb_cross_cut', [0.0, 1.5, 0.0]],
    ['p_n_pad', 'kb_n_straight', 'kb_paddock', [0.0, 1.5, -20.8]],
    ['p_s_byp', 'kb_s_back', 'kb_south_byp', [-8.0, 1.5, 20.8]],
    ['p_e_br_n', 'kb_e_sweeper', 'kb_overpass_2f', [24.5, 1.8, -9.0]],
    ['p_e_br_s', 'kb_e_sweeper', 'kb_overpass_2f', [24.5, 1.8, 9.0]],
  ];
  for (const [id, roomA, roomB, pos] of openPortals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'kb_sp_atk_nw', label: 'TURN 1 ENTRY', team: 'attacker', position: new Vector3(-24.8, 0.02, -18.5), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_n_mid', label: 'NORTH STRAIGHT', team: 'attacker', position: new Vector3(-7.0, 0.02, -13.0), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_w_n', label: 'WEST CHICANE N', team: 'attacker', position: new Vector3(-29.2, 0.02, -4.5), yawRad: Math.PI },
    { id: 'kb_sp_atk_w_mid', label: 'WEST CHICANE S', team: 'attacker', position: new Vector3(-21.8, 0.02, 2.5), yawRad: Math.PI },
    { id: 'kb_sp_atk_sw', label: 'TURN 2 HAIRPIN', team: 'attacker', position: new Vector3(-23.5, 0.02, 19.6), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_s_w', label: 'SOUTH BACKSTRETCH W', team: 'attacker', position: new Vector3(-12.5, 0.02, 13.0), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_pad', label: 'PADDOCK GARAGE', team: 'attacker', position: new Vector3(-6.2, 0.02, -23.5), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_pit', label: 'CENTRAL PIT LANE', team: 'attacker', position: new Vector3(0.0, 0.02, -7.2), yawRad: Math.PI },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'kb_sp_def_ne', label: 'TURN 4 ENTRY', team: 'defender', position: new Vector3(24.5, 0.02, -18.8), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_n_e', label: 'NORTH STRAIGHT E', team: 'defender', position: new Vector3(7.4, 0.02, -17.8), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_e_n', label: 'EAST SWEEPER N', team: 'defender', position: new Vector3(20.6, 0.02, -13.4), yawRad: Math.PI },
    { id: 'kb_sp_def_e_mid', label: 'UNDER OVERPASS', team: 'defender', position: new Vector3(22.4, 0.02, 2.4), yawRad: 0 },
    { id: 'kb_sp_def_se', label: 'TURN 3 HAIRPIN', team: 'defender', position: new Vector3(26.5, 0.02, 18.6), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_s_e', label: 'SOUTH BACKSTRETCH E', team: 'defender', position: new Vector3(11.8, 0.02, 12.6), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_sbyp', label: 'SOUTH BYPASS', team: 'defender', position: new Vector3(2.8, 0.02, 23.5), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_br_2f', label: 'SPOTTER OVERPASS', team: 'defender', position: new Vector3(22.4, BRIDGE_Y + 0.02, -3.0), yawRad: Math.PI * 0.5 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-24.8, 0.14, -15.5), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(24.5, 0.14, 15.5), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(0.0, 0.14, 18.0), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'kb_circuit_core',
      label: 'Pit Lane & Overpass Sectors',
      floorLabel: '1F',
      siteA: { callout: '1F CENTRAL PIT LANE', floor: '1F', center: new Vector3(0.0, 0, -2.5), radiusM: 3.0 },
      siteB: { callout: '1F EAST SWEEPER', floor: '1F', center: new Vector3(16.5, 0, 0.0), radiusM: 3.0 },
      defenderSpawns,
    },
    false,
  );

  const loopWaypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_kb_n1', '1F', 'roam', -22.5, 0, -17.5],
    ['wp_kb_n2', '1F', 'roam', -13.0, 0, -12.6],
    ['wp_kb_n3', '1F', 'roam', -2.0, 0, -12.6],
    ['wp_kb_n4', '1F', 'roam', 7.5, 0, -17.4],
    ['wp_kb_n5', '1F', 'roam', 17.5, 0, -13.2],
    ['wp_kb_ne', '1F', 'roam', 25.0, 0, -17.5],
    ['wp_kb_e1', '1F', 'roam', 21.0, 0, -9.5],
    ['wp_kb_e2', '1F', 'roam', 22.5, 0, 1.5],
    ['wp_kb_e3', '1F', 'roam', 16.5, 0, 11.2],
    ['wp_kb_se', '1F', 'roam', 25.5, 0, 15.5],
    ['wp_kb_s1', '1F', 'roam', 12.5, 0, 18.0],
    ['wp_kb_s2', '1F', 'roam', 1.0, 0, 13.0],
    ['wp_kb_s3', '1F', 'roam', -12.0, 0, 18.0],
    ['wp_kb_sw', '1F', 'roam', -22.5, 0, 19.2],
    ['wp_kb_w1', '1F', 'roam', -21.8, 0, 5.5],
    ['wp_kb_w2', '1F', 'roam', -29.0, 0, -2.0],
    ['wp_kb_w3', '1F', 'roam', -25.0, 0, -11.5],
    ['wp_kb_pit_n', '1F', 'approach', 0.8, 0, -7.2],
    ['wp_kb_pit_c', '1F', 'anchor', 1.4, 0, 0.0],
    ['wp_kb_pit_s', '1F', 'approach', -1.2, 0, 7.2],
    ['wp_kb_cros_w', '1F', 'approach', -8.0, 0, -0.4],
    ['wp_kb_cros_e', '1F', 'approach', 8.0, 0, 0.4],
    ['wp_kb_pad_w', '1F', 'roam', -5.5, 0, -23.5],
    ['wp_kb_pad_e', '1F', 'roam', 13.8, 0, -23.5],
    ['wp_kb_sbyp_w', '1F', 'roam', -8.2, 0, 23.5],
    ['wp_kb_sbyp_e', '1F', 'roam', 12.5, 0, 23.5],
    ['wp_kb_br_n', '2F', 'anchor', 22.5, BRIDGE_Y, -3.2],
    ['wp_kb_br_s', '2F', 'anchor', 22.5, BRIDGE_Y, 3.2],
  ];
  for (const [id, floor, role, x, y, z] of loopWaypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(-6.0, 1.5, -15.0),
    initialSitePairIndex,
  });
}
