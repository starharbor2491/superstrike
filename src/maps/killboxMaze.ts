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
 * KILLBOX — Asymmetric Industrial Killhouse Arena (52m x 44m)
 *
 * Inspired by Shoot House, Killhouse, and Oregon Laundry with 3 lanes + diagonal breach routes
 * and ZERO dead ends:
 * - Center Atrium (`X in [-8..+8], Z in [-7.8..+8.4]`): Open-sky skylight killbox anchored by
 *   `atrium_center_box` amber shipping container, shearable concrete columns, and diagonal cover.
 * - North Wing (`Z in [-22..-7.8]`): Elevated 2F Steel Control Office & Boiler Catwalk (`y = 3.20m`)
 *   with 3 shatterable observation windows, destructible wooden parapet cover, and twin wide 3.0m
 *   inclined staircases (`height/run = 0.516`) descending to West & East service loops.
 * - West Wing (`X in [-26..-8]`): Tight CQB Breach Shoothouse built with destructible brick
 *   partitions, soft drywall breach panels, splinterable plywood barricades, and office clutter.
 * - East Wing (`X in [+8..+26]`): High-Bay Industrial Loading Dock with parked SWAT BearCat,
 *   stacked wooden pallets, destructible concrete jersey cover, and sheet-metal dividers.
 * - South Lane (`Z in [+8.4..+22]`): Open-air Junkyard & Firing Lane with destructible steel
 *   blast baffles, oil drum clusters, sandbag nests, and twin SW/SE flanking tunnels.
 *
 * All-material 3D voxel destruction (16 volumes across concrete, brick, wood, and metal) +
 * 4 soft drywall breach walls + 3 shatterable glass panes + 12 dynamic Havok clutter props.
 */
export function buildKillboxMazeMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'killbox_maze', assetRegistry);

  // Crisp steel-blue industrial atmospheric depth without crushing contrast
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0056;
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

  // Industrial poured shop floor
  const floorConcrete = registerForged(
    'floor_shop',
    'wet_concrete_floor',
    { baseHex: '#485260', accentHex: '#20262e', seed: 11, size: 256, normalStrength: 1.35, uvScale: 0.72 },
    false,
  );
  floorConcrete.roughness = 0.80;
  floorConcrete.specularIntensity = 0.32;

  // Lighter sun-washed concrete pad for open-sky Atrium & South Junkyard
  const floorAtrium = registerForged(
    'floor_atrium',
    'wet_concrete_floor',
    { baseHex: '#606c7c', accentHex: '#2c3440', seed: 29, size: 256, normalStrength: 1.25, uvScale: 0.75 },
    false,
  );
  floorAtrium.roughness = 0.76;
  floorAtrium.specularIntensity = 0.34;

  // Brutalist architectural formwork concrete (perimeter shell + destructible concrete volumes)
  const wallConcrete = registerForged(
    'wall_concrete',
    'formwork_concrete',
    { baseHex: '#636f7e', accentHex: '#27303b', seed: 43, size: 256, normalStrength: 2.7, uvScale: 0.62 },
    true,
  );

  // Weathered warm terracotta-oxblood masonry (West Breach Shoothouse + destructible brick walls)
  const wallBrick = registerForged(
    'wall_brick',
    'tactical_brick',
    { baseHex: '#924f3c', accentHex: '#301f1a', seed: 61, size: 256, normalStrength: 3.0, uvScale: 0.85 },
    true,
  );

  // Tactical plywood & timber framing (destructible wood barricades & 2F Control Tower parapet)
  const woodTimber = registerForged(
    'wood_timber',
    'plywood_softwall',
    { baseHex: '#ab7e4e', accentHex: '#46301b', seed: 67, size: 256, normalStrength: 2.5, uvScale: 0.95 },
    true,
  );

  // Corrugated slate-steel warehouse cladding (Loading Bay + South Tunnels + destructible metal)
  const steelSheet = registerForged(
    'steel_sheet',
    'corrugated_steel',
    { baseHex: '#3e546b', accentHex: '#182432', seed: 71, size: 256, normalStrength: 3.1, uvScale: 1.12 },
    true,
  );
  steelSheet.roughness = 0.52;
  steelSheet.metallic = 0.48;

  // Heavy brushed dark gunmetal structural steel (columns, I-beams, baseboards, catwalk soffits, trusses)
  const steelDark = registerForged(
    'steel_dark',
    'brushed_metal_trim',
    { baseHex: '#2d3744', accentHex: '#13181f', seed: 73, size: 256, normalStrength: 0.70, uvScale: 0.90 },
    true,
  );

  // Galvanized industrial diamond-plate grating for 2F Control Office, Boiler Catwalks & stairs
  const steelCatwalk = registerForged(
    'steel_diamond',
    'diamond_plate',
    { baseHex: '#505e70', accentHex: '#202832', seed: 83, size: 256, normalStrength: 2.35, uvScale: 1.25 },
    true,
  );

  // Corrugated painted ochre & navy shipping containers
  const containerAmber = registerForged(
    'container_amber',
    'corrugated_steel',
    { baseHex: '#c07a2c', accentHex: '#3a2614', seed: 113, size: 256, normalStrength: 3.2, uvScale: 1.15 },
    true,
  );
  containerAmber.metallic = 0.56;
  containerAmber.roughness = 0.45;

  const containerNavy = registerForged(
    'container_navy',
    'corrugated_steel',
    { baseHex: '#295b8e', accentHex: '#102640', seed: 101, size: 256, normalStrength: 3.2, uvScale: 1.15 },
    true,
  );

  // Dark slatted acoustic ceiling baffles
  const ceilingDark = registerForged(
    'ceiling_baffle',
    'acoustic_ceiling',
    { baseHex: '#2a3340', accentHex: '#151a22', seed: 151, size: 256, normalStrength: 2.4, uvScale: 0.70 },
    false,
  );

  // Matte industrial yellow/black caution trim
  const hazardTrim = registerForged(
    'hazard_trim',
    'hazard_stripe',
    { baseHex: '#e4a424', accentHex: '#1c2026', seed: 163, size: 256, normalStrength: 1.5, uvScale: 1.4 },
    false,
  );
  hazardTrim.roughness = 0.80;
  hazardTrim.specularIntensity = 0.22;

  // HDR emissive practical light tubes (3 clean hues for instant wing orientation)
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

  // Steel-blue industrial dawn sky visible through the open Atrium & South Junkyard
  b.addSkyBackdrop('#1a2c44', '#395578', '#68829d');

  // Helper: architectural wall with steel kickplate baseboard & top cap (zero coplanar Z-fighting!)
  const addFramedWall = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial,
    surface: 'concrete' | 'reinforced_steel' = 'concrete',
  ): void => {
    b.addSolid(name, x0, y0, z0, x1, y1, z1, mat, surface, true);
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    const thinX = dx < dz;
    const tx0 = thinX ? x0 - 0.026 : x0 + 0.02;
    const tx1 = thinX ? x1 + 0.026 : x1 - 0.02;
    const tz0 = thinX ? z0 + 0.02 : z0 - 0.026;
    const tz1 = thinX ? z1 - 0.02 : z1 + 0.026;
    b.addDeco(`${name}_base`, tx0, y0, tz0, tx1, y0 + 0.30, tz1, steelDark);
    b.addDeco(`${name}_cap`, tx0, y1 - 0.22, tz0, tx1, y1, tz1, steelDark);
  };

  // Helper: shipping container block with dark steel corner posts & hazard sill
  const addShippingContainer = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    containerMat: PBRMaterial,
  ): void => {
    b.addSolid(name, x0, y0, z0, x1, y1, z1, containerMat, 'reinforced_steel', true);
    const t = 0.14;
    b.addDeco(`${name}_top_n`, x0 - 0.02, y1 - t, z0 - 0.02, x1 + 0.02, y1 + 0.02, z0 + t, steelDark);
    b.addDeco(`${name}_top_s`, x0 - 0.02, y1 - t, z1 - t, x1 + 0.02, y1 + 0.02, z1 + 0.02, steelDark);
    b.addDeco(`${name}_bot_n`, x0 - 0.02, y0, z0 - 0.02, x1 + 0.02, y0 + 0.16, z0 + t, hazardTrim);
    b.addDeco(`${name}_bot_s`, x0 - 0.02, y0, z1 - t, x1 + 0.02, y0 + 0.16, z1 + 0.02, hazardTrim);
    b.addDeco(`${name}_p1`, x0 - 0.02, y0, z0 - 0.02, x0 + t, y1, z0 + t, steelDark);
    b.addDeco(`${name}_p2`, x1 - t, y0, z0 - 0.02, x1 + 0.02, y1, z0 + t, steelDark);
    b.addDeco(`${name}_p3`, x0 - 0.02, y0, z1 - t, x0 + t, y1, z1 + 0.02, steelDark);
    b.addDeco(`${name}_p4`, x1 - t, y0, z1 - t, x1 + 0.02, y1, z1 + 0.02, steelDark);
  };

  // Helper: clean upright sector sign batched into single CqbMapBuilder atlas (1 DC total, ZERO '//'!)
  const addSectorSign = (
    name: string,
    x: number,
    y: number,
    z: number,
    yawRad: number,
    title: string,
    subtitle: string,
    accentHex: string,
    width = 2.4,
    height = 0.80,
  ): void => {
    b.addWallSign({
      name,
      x,
      y,
      z,
      yawRad,
      title,
      subtitle,
      accentHex,
      width,
      height,
      emissive: true,
      grime: true,
    });
  };

  // Helper: practical ceiling light housing + glowing tube + clustered PointLight (0 extra DC, lean shadow pass)
  const addIndustrialLight = (
    id: string,
    x: number,
    y: number,
    z: number,
    alongX: boolean,
    glowMat: StandardMaterial,
    lightColor: [number, number, number],
    intensity: number,
    range: number,
    shootable = false,
  ): void => {
    const hw = alongX ? 1.10 : 0.16;
    const hd = alongX ? 0.16 : 1.10;
    b.addDeco(`${id}_hous`, x - hw, y + 0.05, z - hd, x + hw, y + 0.16, z + hd, steelDark, false);
    if (!shootable) {
      b.addDeco(`${id}_tube`, x - hw * 0.88, y - 0.02, z - hd * 0.72, x + hw * 0.88, y + 0.05, z + hd * 0.72, glowMat, false);
    }
    b.addRoomLight({
      id,
      position: new Vector3(x, y - 0.25, z),
      color: lightColor,
      intensity,
      range,
      shootableFixture: shootable,
      ceilingY: y + 0.14,
      flushMount: true,
      alongX,
    });
  };

  // =========================================================================
  // 2. 52m x 44m FLOOR SLAB, INDESTRUCTIBLE PERIMETER SHELL & ASYMMETRIC ROOF
  // =========================================================================
  const WALL_H = 7.4;
  const SHOOT_H = 4.6;
  const CAT_Y = 3.20;

  // Continuous 52m x 44m ground slab (`X in [-26..+26], Z in [-22..+22]`)
  b.addSolid('floor_main', -26.6, -0.4, -22.6, 26.6, 0.0, 22.6, floorConcrete, 'concrete', true);
  // Lighter sun-washed concrete pads in open-sky Center Atrium & South Junkyard
  b.addDeco('floor_atrium_pad', -8.0, 0.004, -7.8, 8.0, 0.012, 8.0, floorAtrium);
  b.addDeco('floor_south_pad', -14.2, 0.004, 8.02, 14.2, 0.012, 21.8, floorAtrium);

  // Subtle floor caution border framing the Central Killhouse Atrium
  b.addDeco('atrium_mark_n', -8.0, 0.013, -7.85, 8.0, 0.018, -7.60, hazardTrim);
  b.addDeco('atrium_mark_s', -8.0, 0.013, 7.60, 8.0, 0.018, 7.85, hazardTrim);
  b.addDeco('atrium_mark_w', -8.0, 0.013, -7.58, -7.75, 0.018, 7.58, hazardTrim);
  b.addDeco('atrium_mark_e', 7.75, 0.013, -7.58, 8.0, 0.018, 7.58, hazardTrim);

  // Loading Bay yellow parking box around the SWAT BearCat
  b.addDeco('bay_mark_n', 15.2, 0.008, -5.0, 21.4, 0.014, -4.78, hazardTrim);
  b.addDeco('bay_mark_s', 15.2, 0.008, 3.6, 21.4, 0.014, 3.82, hazardTrim);

  // Indestructible Outer Perimeter Containment Shell (`X = +-26`, `Z = +-22`, `H = 7.4m`)
  // North Control/Service wall (formwork concrete), West Breach wall (brick lower + concrete upper),
  // East Loading Hangar wall (corrugated steel), South Junkyard wall (formwork concrete)
  addFramedWall('perim_north', -26.6, 0, -22.6, 26.6, WALL_H, -22.0, wallConcrete);
  addFramedWall('perim_south', -26.6, 0, 22.0, 26.6, WALL_H, 22.6, wallConcrete);
  b.addSolid('perim_west_lo', -26.6, 0, -22.0, -26.0, SHOOT_H, 22.0, wallBrick, 'concrete', true);
  b.addSolid('perim_west_hi', -26.6, SHOOT_H, -22.0, -26.0, WALL_H, 22.0, wallConcrete, 'concrete', false);
  b.addDeco('perim_west_belt', -26.0, SHOOT_H - 0.14, -21.95, -25.92, SHOOT_H + 0.14, 21.95, steelDark);
  b.addSolid('perim_east_lo', 26.0, 0, -22.0, 26.6, 1.5, 22.0, wallConcrete, 'concrete', true);
  b.addSolid('perim_east_hi', 26.0, 1.5, -22.0, 26.6, WALL_H, 22.0, steelSheet, 'reinforced_steel', true);
  b.addDeco('perim_east_belt', 25.92, 1.44, -21.95, 26.0, 1.62, 21.95, steelDark);

  // Perimeter structural steel pilasters for crisp vertical rhythm
  for (let px = -20; px <= 20; px += 10) {
    b.addDeco(`pil_n_${px}`, px - 0.22, 0, -22.0, px + 0.22, WALL_H, -21.78, steelDark);
    b.addDeco(`pil_s_${px}`, px - 0.22, 0, 21.78, px + 0.22, WALL_H, 22.0, steelDark);
  }
  for (let pz = -16; pz <= 16; pz += 8) {
    b.addDeco(`pil_w_${pz}`, -26.0, 0, pz - 0.22, -25.78, WALL_H, pz + 0.22, steelDark);
    b.addDeco(`pil_e_${pz}`, 25.78, 0, pz - 0.22, 26.0, WALL_H, pz + 0.22, steelDark);
  }

  // Asymmetric Multi-Height Roof Composition:
  // 1) North High-Bay Control Hall Roof (`y = 7.4..7.75`)
  b.addSolid('roof_north_bay', -26.2, WALL_H, -22.2, 26.2, WALL_H + 0.35, -7.8, ceilingDark, 'concrete', false);
  // 2) West Breach Shoothouse Low CQB Ceiling (`y = 4.6..4.95`) + Clerestory Drop Fascia (`y = 4.95..7.4` at `z = -7.8`)
  b.addSolid('roof_west_shoot', -26.2, SHOOT_H, -7.8, -8.0, SHOOT_H + 0.35, 8.4, ceilingDark, 'concrete', false);
  b.addSolid('clere_west_n', -26.0, SHOOT_H + 0.35, -8.1, -8.0, WALL_H, -7.7, steelDark, 'reinforced_steel', false);
  // 3) East Loading Bay High Hangar Roof (`y = 7.4..7.75`) with open skylight bay over the BearCat (`X in [14..21], Z in [-5..+4]`)
  b.addSolid('roof_east_w', 8.0, WALL_H, -7.8, 14.0, WALL_H + 0.35, 8.4, ceilingDark, 'concrete', false);
  b.addSolid('roof_east_e', 21.0, WALL_H, -7.8, 26.2, WALL_H + 0.35, 8.4, ceilingDark, 'concrete', false);
  b.addSolid('roof_east_n', 14.0, WALL_H, -7.8, 21.0, WALL_H + 0.35, -5.0, ceilingDark, 'concrete', false);
  b.addSolid('roof_east_s', 14.0, WALL_H, 4.0, 21.0, WALL_H + 0.35, 8.4, ceilingDark, 'concrete', false);
  // 4) South-West & South-East Flanking Tunnel Roofs (`y = 4.2..4.55`), leaving Center South Junkyard OPEN SKY!
  b.addSolid('roof_sw_tunnel', -26.2, 4.2, 15.6, -14.4, 4.55, 22.2, ceilingDark, 'concrete', false);
  b.addSolid('roof_se_tunnel', 14.4, 4.2, 15.6, 26.2, 4.55, 22.2, ceilingDark, 'concrete', false);

  // Open-Sky Atrium Steel Roof Trusses slicing dramatic directional sunlight across `atrium_center_box`
  for (const bz of [-6.0, -3.0, 0.0, 3.0, 6.0]) {
    b.addDeco(`atrium_truss_z_${bz}`, -8.0, 6.95, bz - 0.16, 8.0, 7.32, bz + 0.16, steelDark);
  }
  for (const bx of [-4.5, 4.5]) {
    b.addDeco(`atrium_girder_x_${bx}`, bx - 0.15, 6.72, -7.8, bx + 0.15, 7.00, 8.4, steelDark);
  }
  // East Loading Bay skylight overhead crossbeams
  for (const bz of [-3.5, -0.5, 2.5]) {
    b.addDeco(`bay_truss_${bz}`, 14.0, 7.12, bz - 0.14, 21.0, 7.42, bz + 0.14, steelDark);
  }

  // =========================================================================
  // 3. CENTRAL KILLHOUSE ATRIUM (`X in [-8..+8], Z in [-7.8..+8.4]`)
  // =========================================================================
  // Iconic central amber container landmark (preserved exact geometry)
  addShippingContainer('atrium_center_box', -2.1, 0, -1.25, 2.1, 2.15, 1.25, containerAmber);

  // 4 Atrium Corner Columns: 2 Shearable 3D Voxel Concrete Columns (NW & SE) + 2 Heavy Steel Columns (NE & SW)
  b.addDestructibleMaterial({
    id: 'kb_col_nw',
    x0: -6.8,
    y0: 0,
    z0: -6.4,
    x1: -5.8,
    y1: 4.6,
    z1: -5.4,
    material: wallConcrete,
    materialKind: 'concrete',
    voxelSizeM: 0.22,
    voxelHp: 105,
    solidTopAnchorFromY: 3.9,
    includeRebar: true,
    castShadow: true,
  });
  b.addDeco('kb_col_nw_curb', -6.86, 0, -6.46, -5.74, 0.09, -5.34, hazardTrim);

  b.addDestructibleMaterial({
    id: 'kb_col_se',
    x0: 5.8,
    y0: 0,
    z0: 5.4,
    x1: 6.8,
    y1: 4.6,
    z1: 6.4,
    material: wallConcrete,
    materialKind: 'concrete',
    voxelSizeM: 0.22,
    voxelHp: 105,
    solidTopAnchorFromY: 3.9,
    includeRebar: true,
    castShadow: true,
  });
  b.addDeco('kb_col_se_curb', 5.74, 0, 5.34, 6.86, 0.09, 6.46, hazardTrim);

  b.addSolid('kb_steel_col_ne', 5.95, 0, -6.25, 6.65, WALL_H, -5.55, steelDark, 'reinforced_steel', true);
  b.addDeco('kb_steel_col_ne_curb', 5.88, 0, -6.32, 6.72, 0.12, -5.48, hazardTrim);
  b.addSolid('kb_steel_col_sw', -6.65, 0, 5.55, -5.95, SHOOT_H, 6.25, steelDark, 'reinforced_steel', true);
  b.addDeco('kb_steel_col_sw_curb', -6.72, 0, 5.48, -5.88, 0.12, 6.32, hazardTrim);

  // Diagonal Asymmetric Atrium Vaultable Cover (NW Concrete Jersey + SE Timber Training Wall)
  b.addDestructibleMaterial({
    id: 'kb_atrium_cov_nw',
    x0: -4.4,
    y0: 0,
    z0: -3.9,
    x1: -1.4,
    y1: 1.15,
    z1: -3.15,
    material: wallConcrete,
    materialKind: 'concrete',
    voxelSizeM: 0.20,
    voxelHp: 95,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'kb_atrium_cov_se',
    x0: 1.4,
    y0: 0,
    z0: 3.15,
    x1: 4.4,
    y1: 1.18,
    z1: 3.75,
    material: woodTimber,
    materialKind: 'wood',
    voxelSizeM: 0.19,
    voxelHp: 40,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });

  // =========================================================================
  // 4. NORTH WING: 2F STEEL CONTROL OFFICE & BOILER CATWALK (`y = 3.20m`)
  //    + TWIN WIDE 3.0m INCLINED STAIRCASES (`run = 6.2m`, `slope = 0.516`)
  // =========================================================================
  const addCatwalkDeck = (name: string, x0: number, z0: number, x1: number, z1: number): void => {
    b.addSolid(name, x0, CAT_Y - 0.22, z0, x1, CAT_Y - 0.025, z1, steelDark, 'thin_metal', true);
    b.addSolid(`${name}_tread`, x0, CAT_Y - 0.025, z0, x1, CAT_Y, z1, steelCatwalk, 'thin_metal', true);
  };

  // Main 2F Control Office Deck (`15.2m x 6.4m`) + West & East Boiler Catwalk Landings (`6.0m x 3.6m` each)
  addCatwalkDeck('ctrl_deck_main', -7.6, -14.2, 7.6, -7.8);
  addCatwalkDeck('ctrl_deck_west', -13.6, -14.2, -7.6, -10.6);
  addCatwalkDeck('ctrl_deck_east', 7.6, -14.2, 13.6, -10.6);

  // Dark steel side fascias eliminating bright edge seams
  b.addDeco('ctrl_fas_s', -7.64, CAT_Y - 0.25, -7.82, 7.64, CAT_Y + 0.04, -7.73, steelDark);
  b.addDeco('ctrl_fas_n', -13.64, CAT_Y - 0.25, -14.26, 13.64, CAT_Y + 0.04, -14.17, steelDark);
  b.addDeco('ctrl_fas_ws', -13.64, CAT_Y - 0.25, -10.64, -7.58, CAT_Y + 0.04, -10.55, steelDark);
  b.addDeco('ctrl_fas_es', 7.58, CAT_Y - 0.25, -10.64, 13.64, CAT_Y + 0.04, -10.55, steelDark);

  // Grounded 1F structural columns supporting Control Office & Boiler Catwalks (leaving 1F open flow!)
  for (const [cx, cz, tag] of [
    [-7.4, -14.0, 'nw'],
    [-7.4, -8.0, 'sw'],
    [-3.6, -14.0, 'cnw'],
    [3.6, -14.0, 'cne'],
    [7.4, -14.0, 'ne'],
    [7.4, -8.0, 'se'],
    [-13.4, -14.0, 'wln'],
    [-13.4, -10.8, 'wls'],
    [13.4, -14.0, 'eln'],
    [13.4, -10.8, 'els'],
  ] as const) {
    b.addSolid(`ctrl_col_${tag}`, cx - 0.20, 0, cz - 0.20, cx + 0.20, CAT_Y - 0.22, cz + 0.20, steelDark, 'reinforced_steel', true);
  }

  // North Service Hall Shearable Concrete Shear Wall (`baffle_north_mid` — breaks North loop snipe & guards test!)
  b.addDestructibleMaterial({
    id: 'baffle_north_mid',
    x0: -1.8,
    y0: 0,
    z0: -15.6,
    x1: 1.8,
    y1: 3.1,
    z1: -14.6,
    material: wallConcrete,
    materialKind: 'concrete',
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: false,
  });
  // Solid North Boiler Room Electrical Bulkhead against North Perimeter (`z = -22.0..-18.0`, leaves 2.4m walk-through behind baffle_north_mid!)
  addFramedWall('kb_north_boiler_bulkhead', -1.8, 0, -21.95, 1.8, 3.4, -18.0, steelSheet, 'reinforced_steel');
  b.addDeco('kb_north_boiler_cap', -1.9, 3.4, -22.0, 1.9, 3.58, -17.92, hazardTrim);

  // North Service Sightline Refinement (`Z ≈ -18.5` & staggered `-17.2`):
  // Twin grounded waist-to-chest tactical cover clusters breaking the 45m straight-line spawn corridor
  // while preserving >= 2.1m smooth flanking lanes on BOTH North and South sides and >= 3.0m clear of waypoints!
  b.addVaultCover('kb_ns_cov_w_bar', -5.80, 0, -18.50, -4.55, 1.12, -17.85, wallConcrete, 'z', 'concrete');
  b.addDeco('kb_ns_cov_w_curb', -5.84, 0, -18.54, -4.51, 0.09, -17.81, hazardTrim, false);
  b.addDeco('kb_ns_cov_w_cap', -5.82, 1.12, -18.52, -4.53, 1.16, -17.83, steelDark, false);
  b.addSolid('kb_ns_cov_w_cab', -4.55, 0, -18.55, -3.90, 1.42, -17.80, steelDark, 'reinforced_steel', true, false);
  b.addDeco('kb_ns_cov_w_cab_fn', -4.50, 0.16, -18.575, -3.95, 1.28, -18.545, containerAmber, false);
  b.addDeco('kb_ns_cov_w_cab_fs', -4.50, 0.16, -17.805, -3.95, 1.28, -17.775, containerAmber, false);
  b.addDeco('kb_ns_cov_w_cab_top', -4.57, 1.42, -18.57, -3.88, 1.46, -17.78, steelCatwalk, false);

  b.addSolid('kb_ns_cov_e_cab', 3.90, 0, -17.55, 4.55, 1.42, -16.80, steelDark, 'reinforced_steel', true, false);
  b.addDeco('kb_ns_cov_e_cab_fn', 3.95, 0.16, -17.575, 4.50, 1.28, -17.545, containerNavy, false);
  b.addDeco('kb_ns_cov_e_cab_fs', 3.95, 0.16, -16.805, 4.50, 1.28, -16.775, containerNavy, false);
  b.addDeco('kb_ns_cov_e_cab_top', 3.88, 1.42, -17.57, 4.57, 1.46, -16.78, steelCatwalk, false);
  b.addVaultCover('kb_ns_cov_e_bar', 4.55, 0, -17.50, 5.80, 1.12, -16.85, wallConcrete, 'z', 'concrete');
  b.addDeco('kb_ns_cov_e_curb', 4.51, 0, -17.54, 5.84, 0.09, -16.81, hazardTrim, false);
  b.addDeco('kb_ns_cov_e_cap', 4.53, 1.12, -17.52, 5.82, 1.16, -16.83, steelDark, false);

  // Twin Wide 3.0m Staircases climbing cleanly from 1F (`y=0`) to 2F Boiler Catwalks (`y=3.20m`)
  // West Concrete Stairwell (`run = 6.2m`, `width = 3.0m`, `height/run = 0.516`)
  b.addStaircase({
    name: 'kb_stairs_west_concrete',
    x0: -19.8,
    z0: -14.0,
    x1: -13.6,
    z1: -11.0,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '+x',
    treadMat: wallConcrete,
    railMat: steelDark,
    surface: 'concrete',
    railSides: 'both',
  });
  // East Steel Ramp/Staircase (`run = 6.2m`, `width = 3.0m`, `height/run = 0.516`)
  b.addStaircase({
    name: 'kb_stairs_east_steel',
    x0: 13.6,
    z0: -14.0,
    x1: 19.8,
    z1: -11.0,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '-x',
    treadMat: steelCatwalk,
    railMat: steelDark,
    surface: 'thin_metal',
    railSides: 'both',
  });

  // 2F Control Office South Overlook Facade (`z = -7.90`, `y = 3.20..7.40`):
  // 4 Structural Piers + Upper Fascia Header + 3 Shatterable Observation Glass Panes + 2 Destructible Wood Parapets!
  b.addSolid('ctrl_fac_p1', -7.6, CAT_Y, -8.12, -6.8, WALL_H, -7.76, steelDark, 'reinforced_steel', true);
  b.addSolid('ctrl_fac_p2', -2.3, CAT_Y, -8.12, -1.8, WALL_H, -7.76, steelDark, 'reinforced_steel', true);
  b.addSolid('ctrl_fac_p3', 1.8, CAT_Y, -8.12, 2.3, WALL_H, -7.76, steelDark, 'reinforced_steel', true);
  b.addSolid('ctrl_fac_p4', 6.8, CAT_Y, -8.12, 7.6, WALL_H, -7.76, steelDark, 'reinforced_steel', true);
  b.addSolid('ctrl_fac_hdr', -7.6, 5.95, -8.14, 7.6, WALL_H, -7.74, steelSheet, 'reinforced_steel', false);
  b.addDeco('ctrl_fac_trim', -7.62, 5.90, -8.16, 7.62, 6.06, -7.70, steelDark);
  // Side enclosure walls of Control Office (leaving huge 3.6m open entrances from West & East Boiler Catwalks!)
  b.addSolid('ctrl_side_w', -7.6, CAT_Y, -10.6, -7.32, WALL_H, -7.8, steelSheet, 'reinforced_steel', true);
  b.addSolid('ctrl_side_e', 7.32, CAT_Y, -10.6, 7.6, WALL_H, -7.8, steelSheet, 'reinforced_steel', true);

  // Destructible Wooden Railing Cover beneath West & East Observation Windows (`materialKind: 'wood'`)
  b.addDestructibleMaterial({
    id: 'kb_ctrl_wood_w',
    x0: -6.8,
    y0: CAT_Y,
    z0: -8.10,
    x1: -2.3,
    y1: CAT_Y + 1.05,
    z1: -7.78,
    material: woodTimber,
    materialKind: 'wood',
    voxelSizeM: 0.20,
    voxelHp: 40,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'kb_ctrl_wood_e',
    x0: 2.3,
    y0: CAT_Y,
    z0: -8.10,
    x1: 6.8,
    y1: CAT_Y + 1.05,
    z1: -7.78,
    material: woodTimber,
    materialKind: 'wood',
    voxelSizeM: 0.20,
    voxelHp: 40,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  // Low center drop-down sill (`y = 3.20..3.38`) so shattering center glass opens a fast jump-down into Atrium!
  b.addSolid('ctrl_center_sill', -1.8, CAT_Y, -8.06, 1.8, CAT_Y + 0.18, -7.82, steelDark, 'thin_metal', false);

  // 3 Shatterable Observation Glass Windows overlooking the Central Atrium
  b.addGlassPartition({
    id: 'kb_glass_ctrl_w',
    position: new Vector3(-4.55, CAT_Y + 1.90, -7.94),
    yawRad: 0,
    width: 4.35,
    height: 1.66,
    roomA: 'kb_ctrl_2f',
    roomB: 'kb_atrium',
    frameMat: steelDark,
    floorY: CAT_Y + 1.05,
    ceilingY: 5.95,
  });
  b.addGlassPartition({
    id: 'kb_glass_ctrl_c',
    position: new Vector3(0.0, CAT_Y + 1.46, -7.94),
    yawRad: 0,
    width: 3.45,
    height: 2.52,
    roomA: 'kb_ctrl_2f',
    roomB: 'kb_atrium',
    frameMat: steelDark,
    floorY: CAT_Y + 0.18,
    ceilingY: 5.95,
  });
  b.addGlassPartition({
    id: 'kb_glass_ctrl_e',
    position: new Vector3(4.55, CAT_Y + 1.90, -7.94),
    yawRad: 0,
    width: 4.35,
    height: 1.66,
    roomA: 'kb_ctrl_2f',
    roomB: 'kb_atrium',
    frameMat: steelDark,
    floorY: CAT_Y + 1.05,
    ceilingY: 5.95,
  });

  // Open-bar steel guardrails along 2F Boiler Catwalks & Control Office North edge
  const addOpenRailX = (id: string, x0: number, x1: number, zMid: number): void => {
    b.addSolid(`${id}_top`, x0, CAT_Y + 0.88, zMid - 0.04, x1, CAT_Y + 0.96, zMid + 0.04, steelDark, 'thin_metal', false);
    b.addDeco(`${id}_mid`, x0, CAT_Y + 0.46, zMid - 0.03, x1, CAT_Y + 0.52, zMid + 0.03, steelDark);
    b.addDeco(`${id}_toe`, x0, CAT_Y + 0.02, zMid - 0.04, x1, CAT_Y + 0.14, zMid + 0.04, hazardTrim);
    const posts = Math.max(2, Math.round(Math.abs(x1 - x0) / 1.3));
    for (let i = 0; i <= posts; i++) {
      const px = x0 + (x1 - x0) * (i / posts);
      b.addDeco(`${id}_p${i}`, px - 0.035, CAT_Y, zMid - 0.035, px + 0.035, CAT_Y + 0.96, zMid + 0.035, steelDark);
    }
  };
  addOpenRailX('rail_ctrl_nw', -13.55, -1.65, -14.14);
  addOpenRailX('rail_ctrl_ne', 1.65, 13.55, -14.14);
  addOpenRailX('rail_cat_ws', -13.55, -7.60, -10.66);
  addOpenRailX('rail_cat_es', 7.60, 13.55, -10.66);

  // Rear 2F Control Office Soft-Wall Breach Screen (players on North Loop can wallbang or breach the back!)
  b.addSoftWall({
    id: 'kb_soft_ctrl_n',
    position: new Vector3(0.0, CAT_Y, -14.14),
    width: 3.0,
    height: 2.75,
    yawRad: 0,
    roomA: 'kb_ctrl_2f',
    roomB: 'kb_north_hall',
  });
  b.addSolid('ctrl_soft_pl', -1.66, CAT_Y, -14.24, -1.50, CAT_Y + 2.95, -14.04, steelDark, 'reinforced_steel', true);
  b.addSolid('ctrl_soft_pr', 1.50, CAT_Y, -14.24, 1.66, CAT_Y + 2.95, -14.04, steelDark, 'reinforced_steel', true);
  b.addSolid('ctrl_soft_hd', -1.66, CAT_Y + 2.75, -14.24, 1.66, CAT_Y + 2.95, -14.04, steelDark, 'reinforced_steel', false);

  // Clean Control Tower Sign centered on upper Atrium-facing fascia (zero edge bleed, ZERO '//'!)
  addSectorSign('control_tower', 0.0, 6.62, -7.70, 0, 'CONTROL TOWER', 'UPPER OVERLOOK', '#38bdf8', 2.8, 0.86);

  // =========================================================================
  // 5. WEST WING: BREACH SHOOTHOUSE CQB LABYRINTH (`X in [-26..-8], Z in [-8.4..+8.4]`)
  // =========================================================================
  // East Shoothouse Wall (`x = -8.4..-7.9`) facing Central Atrium:
  // Open North Door (`z = -7.2..-4.4`), Destructible Brick Wall (`-4.4..-1.6`),
  // Soft Breach Wall (`-1.5..+1.5`), Brick Pier (`+1.6..+4.4`), Open South Door (`+4.4..+7.6`)!
  addFramedWall('sh_e_corner_n', -8.4, 0, -8.4, -7.9, SHOOT_H, -7.2, wallBrick);
  b.addDestructibleMaterial({
    id: 'kb_brick_shoothouse_mid',
    x0: -8.42,
    y0: 0,
    z0: -4.4,
    x1: -7.88,
    y1: 3.0,
    z1: -1.6,
    material: wallBrick,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 88,
    includeRebar: true,
    castShadow: false,
  });
  b.addSolid('sh_e_mid_hdr', -8.42, 3.0, -7.2, -7.88, SHOOT_H, 1.6, steelDark, 'reinforced_steel', false);
  b.addSoftWall({
    id: 'kb_soft_shoothouse_e',
    position: new Vector3(-8.15, 0, 0.0),
    width: 3.0,
    height: 3.0,
    yawRad: Math.PI * 0.5,
    roomA: 'kb_shoothouse',
    roomB: 'kb_atrium',
  });
  addFramedWall('sh_e_pier_s', -8.4, 0, 1.55, -7.9, SHOOT_H, 4.4, wallBrick);
  b.addSolid('sh_e_s_hdr', -8.42, 3.1, 4.4, -7.88, SHOOT_H, 7.6, steelDark, 'reinforced_steel', false);
  addFramedWall('sh_e_corner_s', -8.4, 0, 7.6, -7.9, SHOOT_H, 8.4, wallBrick);

  // North Shoothouse Wall (`z = -8.4..-7.9`): wide West & East doors + central Soft Breach Wall!
  addFramedWall('sh_n_pier_w', -22.2, 0, -8.4, -20.8, SHOOT_H, -7.9, wallBrick);
  b.addSolid('sh_n_hdr_w', -20.8, 3.1, -8.4, -17.4, SHOOT_H, -7.9, steelDark, 'reinforced_steel', false);
  b.addSoftWall({
    id: 'kb_soft_shoothouse_n',
    position: new Vector3(-15.9, 0, -8.15),
    width: 3.0,
    height: 3.0,
    yawRad: 0,
    roomA: 'kb_shoothouse',
    roomB: 'kb_north_hall',
  });
  b.addSolid('sh_n_hdr_soft', -17.4, 3.0, -8.4, -14.3, SHOOT_H, -7.9, steelDark, 'reinforced_steel', false);
  addFramedWall('sh_n_pier_mid', -14.3, 0, -8.4, -11.4, SHOOT_H, -7.9, wallBrick);
  b.addSolid('sh_n_hdr_e', -11.4, 3.1, -8.4, -8.4, SHOOT_H, -7.9, steelDark, 'reinforced_steel', false);

  // South Shoothouse Wall (`z = 7.9..8.4`): wide West & East doors + Destructible Brick Breach Wall!
  addFramedWall('sh_s_pier_w', -22.2, 0, 7.9, -20.8, SHOOT_H, 8.4, wallBrick);
  b.addSolid('sh_s_hdr_w', -20.8, 3.1, 7.9, -17.4, SHOOT_H, 8.4, steelDark, 'reinforced_steel', false);
  b.addDestructibleMaterial({
    id: 'kb_brick_south_wall',
    x0: -17.4,
    y0: 0,
    z0: 7.88,
    x1: -14.2,
    y1: 3.0,
    z1: 8.42,
    material: wallBrick,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 88,
    includeRebar: true,
    castShadow: false,
  });
  b.addSolid('sh_s_hdr_mid', -17.4, 3.0, 7.9, -14.2, SHOOT_H, 8.4, steelDark, 'reinforced_steel', false);
  addFramedWall('sh_s_pier_mid', -14.2, 0, 7.9, -11.4, SHOOT_H, 8.4, wallBrick);
  b.addSolid('sh_s_hdr_e', -11.4, 3.1, 7.9, -8.4, SHOOT_H, 8.4, steelDark, 'reinforced_steel', false);

  // West Shoothouse Wall (`x = -22.2..-21.7`) separating Shoothouse from wide 3.8m West Perimeter Flank Alley!
  b.addSolid('sh_w_hdr_n', -22.2, 3.1, -7.9, -21.7, SHOOT_H, -4.4, steelDark, 'reinforced_steel', false);
  addFramedWall('sh_w_pier_n', -22.2, 0, -4.4, -21.7, SHOOT_H, -1.55, wallBrick);
  b.addSoftWall({
    id: 'kb_soft_shoothouse_w',
    position: new Vector3(-21.95, 0, 0.0),
    width: 3.0,
    height: 3.0,
    yawRad: Math.PI * 0.5,
    roomA: 'kb_shoothouse',
    roomB: 'kb_west_alley',
  });
  b.addSolid('sh_w_hdr_soft', -22.2, 3.0, -1.55, -21.7, SHOOT_H, 1.55, steelDark, 'reinforced_steel', false);
  addFramedWall('sh_w_pier_s', -22.2, 0, 1.55, -21.7, SHOOT_H, 4.4, wallBrick);
  b.addSolid('sh_w_hdr_s', -22.2, 3.1, 4.4, -21.7, SHOOT_H, 7.9, steelDark, 'reinforced_steel', false);

  // Shoothouse Interior Destructible Brick Cross-Wall (`materialKind: 'brick'`) + 2 Wooden Plywood Barricades (`'wood'`)
  b.addDestructibleMaterial({
    id: 'kb_brick_shoothouse_cross',
    x0: -17.6,
    y0: 0,
    z0: -0.28,
    x1: -13.8,
    y1: 2.95,
    z1: 0.28,
    material: wallBrick,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 85,
    includeRebar: true,
    castShadow: false,
  });
  b.addDestructibleMaterial({
    id: 'kb_wood_shoot_n',
    x0: -18.8,
    y0: 0,
    z0: -4.95,
    x1: -15.8,
    y1: 1.32,
    z1: -4.40,
    material: woodTimber,
    materialKind: 'wood',
    voxelSizeM: 0.19,
    voxelHp: 38,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'kb_wood_shoot_s',
    x0: -18.8,
    y0: 0,
    z0: 4.40,
    x1: -15.8,
    y1: 1.32,
    z1: 4.95,
    material: woodTimber,
    materialKind: 'wood',
    voxelSizeM: 0.19,
    voxelHp: 38,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });

  // Clean Breach Wing Sign mounted on East Shoothouse brick pier facing Central Atrium (ZERO '//'!)
  addSectorSign('breach_wing', -7.85, 3.45, 2.95, Math.PI * 0.5, 'BREACH WING', 'CQB SHOOTHOUSE', '#ef4444', 2.35, 0.78);

  // =========================================================================
  // 6. EAST WING: OPEN INDUSTRIAL LOADING BAY (`X in [+8..+26], Z in [-8.4..+10]`)
  // =========================================================================
  // Hero Landmark: Parked Armored SWAT BearCat angled cleanly in center of Loading Bay
  b.addSwatBearCat('kb_bearcat_bay', 18.2, 0, -0.6, 0.22, 1.0);

  // Destructible Concrete Jersey Barrier + 2 Destructible Sheet-Metal Storage Dividers (`'concrete'` & `'metal'`)
  b.addDestructibleMaterial({
    id: 'kb_bay_jersey_n',
    x0: 10.2,
    y0: 0,
    z0: -2.55,
    x1: 13.2,
    y1: 1.15,
    z1: -1.85,
    material: wallConcrete,
    materialKind: 'concrete',
    voxelSizeM: 0.20,
    voxelHp: 100,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'kb_bay_metal_div',
    x0: 12.4,
    y0: 0,
    z0: 2.3,
    x1: 12.95,
    y1: 2.55,
    z1: 5.7,
    material: steelSheet,
    materialKind: 'metal',
    voxelSizeM: 0.22,
    voxelHp: 135,
    includeRebar: true,
    castShadow: false,
  });
  b.addDestructibleMaterial({
    id: 'kb_bay_metal_e',
    x0: 20.8,
    y0: 0,
    z0: -6.85,
    x1: 24.2,
    y1: 2.45,
    z1: -6.30,
    material: steelSheet,
    materialKind: 'metal',
    voxelSizeM: 0.22,
    voxelHp: 135,
    includeRebar: true,
    castShadow: false,
  });

  // Loading Bay Decorative Roll-Up Shutter Doors recessed cleanly on East Wall (`x = 25.88`, zero Z-fighting!)
  for (const [id, zc] of [
    ['bay_door_1', -3.2],
    ['bay_door_2', 3.2],
  ] as const) {
    b.addDeco(`${id}_frame_n`, 25.78, 0, zc - 2.35, 25.98, 4.4, zc - 2.15, steelDark);
    b.addDeco(`${id}_frame_s`, 25.78, 0, zc + 2.15, 25.98, 4.4, zc + 2.35, steelDark);
    b.addDeco(`${id}_frame_t`, 25.78, 4.15, zc - 2.35, 25.98, 4.50, zc + 2.35, hazardTrim);
  }

  // Clean Loading Bay Sign mounted on East Wall above roll-up doors facing West (ZERO '//'!)
  addSectorSign('loading_bay', 25.74, 5.45, 0.0, -Math.PI * 0.5, 'LOADING BAY', 'EAST HANGAR', '#f59e0b', 2.65, 0.84);

  // =========================================================================
  // 7. SOUTH LANE: OPEN-AIR JUNKYARD, FIRING LANE & FLANKING TUNNELS (`Z in [+8.4..+22]`)
  // =========================================================================
  // SW & SE Corrugated Flanking Tunnel Walls (`Z = 15.6..16.2`) creating fast covered flank routes!
  addFramedWall('sw_tunnel_wall', -21.8, 0, 15.6, -14.6, 4.2, 16.2, steelSheet, 'reinforced_steel');
  addFramedWall('se_tunnel_wall', 14.6, 0, 15.6, 21.8, 4.2, 16.2, steelSheet, 'reinforced_steel');

  // SW Navy Shipping Container breaking N-S West Alley insta-snipes + South Center Container breaking E-W South spawn LOS
  addShippingContainer('kb_south_cont_sw', -20.4, 0, 10.8, -15.6, 2.55, 13.0, containerNavy);
  addShippingContainer('kb_south_cont_ctr', -2.4, 0, 17.6, 2.4, 2.45, 19.6, containerNavy);

  // 2 Destructible Sheet-Metal Firing-Lane Blast Baffles (`materialKind: 'metal'`)
  b.addDestructibleMaterial({
    id: 'kb_south_baffle_w',
    x0: -9.4,
    y0: 0,
    z0: 12.75,
    x1: -6.0,
    y1: 2.25,
    z1: 13.30,
    material: steelSheet,
    materialKind: 'metal',
    voxelSizeM: 0.22,
    voxelHp: 130,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleMaterial({
    id: 'kb_south_baffle_e',
    x0: 6.0,
    y0: 0,
    z0: 14.65,
    x1: 9.4,
    y1: 2.25,
    z1: 15.20,
    material: steelSheet,
    materialKind: 'metal',
    voxelSizeM: 0.22,
    voxelHp: 130,
    includeRebar: true,
    castShadow: true,
  });

  // Clean South Lane Sign mounted flush on South Wall (z = 22.00) facing North (centered in pilaster bay [-10..0]!)
  addSectorSign('south_lane', -5.0, 3.65, 21.96, Math.PI, 'SOUTH LANE', 'JUNKYARD FLANK', '#14b8a6', 2.6, 0.82);

  // =========================================================================
  // 7B. ARCHITECTURAL MICRO-DETAILS (0 EXTRA DRAW CALLS VIA MERGED BUCKETS!)
  // =========================================================================
  // (A) Overhead rectangular ventilation ducts + paired ceiling conduit pipes (North Service & East Loading Bay)
  b.addDeco('kb_hvac_north_trunk', -25.4, 6.76, -20.55, 25.4, 7.36, -19.75, steelCatwalk, false);
  for (const fx of [-20, -14, -8, -2, 4, 10, 16, 22]) {
    b.addDeco(`kb_hvac_n_flg_${fx}`, fx - 0.08, 6.72, -20.60, fx + 0.08, 7.39, -19.70, steelDark, false);
  }
  for (const dx of [-10, 10]) {
    b.addDeco(`kb_hvac_n_diff_${dx}`, dx - 0.55, 6.66, -20.42, dx + 0.55, 6.76, -19.88, steelDark, false);
  }
  for (const [tag, cz] of [
    ['n1', -16.15],
    ['n2', -15.90],
  ] as const) {
    b.addCylinder({
      name: `kb_cond_${tag}`,
      x: 0,
      y: 7.22,
      z: cz,
      height: 50.8,
      diameter: 0.08,
      tessellation: 8,
      rotZ: Math.PI * 0.5,
      mat: steelDark,
      castShadow: false,
    });
  }
  for (const cx of [-20, -12, -4, 4, 12, 20]) {
    b.addDeco(`kb_cond_n_clp_${cx}`, cx - 0.05, 7.16, -16.24, cx + 0.05, 7.38, -15.81, steelCatwalk, false);
  }

  // East Loading Bay HVAC duct (outside skylight X [14..21]) + paired West-Bay ceiling conduits
  b.addDeco('kb_hvac_east_trunk', 24.45, 6.72, -7.4, 25.35, 7.36, 8.0, steelCatwalk, false);
  for (const fz of [-5.5, -2.0, 1.5, 5.0]) {
    b.addDeco(`kb_hvac_e_flg_${fz}`, 24.40, 6.68, fz - 0.08, 25.40, 7.39, fz + 0.08, steelDark, false);
  }
  for (const [tag, cx] of [
    ['e1', 9.15],
    ['e2', 9.40],
  ] as const) {
    b.addCylinder({
      name: `kb_cond_${tag}`,
      x: cx,
      y: 7.22,
      z: 0.3,
      height: 15.6,
      diameter: 0.08,
      tessellation: 8,
      rotX: Math.PI * 0.5,
      mat: steelDark,
      castShadow: false,
    });
  }
  for (const cz of [-5.5, -1.5, 2.5, 6.5]) {
    b.addDeco(`kb_cond_e_clp_${cz}`, 9.06, 7.16, cz - 0.05, 9.49, 7.38, cz + 0.05, steelCatwalk, false);
  }

  // (B) Yellow-black steel safety bollards (`r = 0.10m, h = 0.85m`, grounded, merged into existing buckets)
  const addSafetyBollard = (id: string, bx: number, bz: number): void => {
    b.addCylinder({
      name: `${id}_base`,
      x: bx,
      y: 0,
      z: bz,
      height: 0.05,
      diameter: 0.28,
      tessellation: 10,
      mat: steelDark,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `${id}_post`,
      x: bx,
      y: 0.05,
      z: bz,
      height: 0.76,
      diameter: 0.20,
      tessellation: 10,
      mat: hazardTrim,
      grounded: true,
      castShadow: false,
      collider: true,
      surfaceMaterial: 'reinforced_steel',
      includeInNav: false,
    });
    b.addCylinder({
      name: `${id}_cap`,
      x: bx,
      y: 0.81,
      z: bz,
      height: 0.04,
      diameterBottom: 0.20,
      diameterTop: 0.14,
      tessellation: 10,
      mat: steelDark,
      grounded: true,
      castShadow: false,
    });
  };
  // Guarding both 2F staircase bases + Atrium center shipping container corners (clear of extinguishers/crates)
  for (const [tag, bx, bz] of [
    ['st_wn', -20.08, -14.12],
    ['st_ws', -20.08, -10.88],
    ['st_en', 20.08, -14.12],
    ['st_es', 20.08, -10.88],
    ['atr_nw', -2.22, -1.54],
    ['atr_sw', -2.22, 1.54],
    ['atr_ne', 2.22, -1.54],
    ['atr_se', 2.22, 1.54],
  ] as const) {
    addSafetyBollard(`kb_bol_${tag}`, bx, bz);
  }

  // (C) Wall-mounted dark-steel electrical breaker boxes with vertical conduit drops on major pilasters
  const addPilasterBreaker = (
    id: string,
    x: number,
    z: number,
    normalAxis: '+z' | '-z' | '+x' | '-x',
    topY: number,
  ): void => {
    const y0 = 1.26;
    const y1 = 1.98;
    const depth = 0.20;
    const halfW = 0.27;
    if (normalAxis === '+z' || normalAxis === '-z') {
      const dir = normalAxis === '+z' ? 1 : -1;
      const za = dir > 0 ? z : z - depth;
      const zb = dir > 0 ? z + depth : z;
      const frontA = dir > 0 ? zb : za - 0.025;
      const frontB = dir > 0 ? zb + 0.025 : za;
      b.addDeco(`${id}_box`, x - halfW, y0, za, x + halfW, y1, zb, steelDark, false);
      b.addDeco(`${id}_badge`, x - 0.16, y0 + 0.34, frontA, x + 0.16, y0 + 0.50, frontB, hazardTrim, false);
      for (const ox of [-0.14, 0.14]) {
        b.addCylinder({
          name: `${id}_c_${ox > 0 ? 'r' : 'l'}`,
          x: x + ox,
          y: y1,
          z: z + dir * 0.09,
          height: Math.max(0.4, topY - y1),
          diameter: 0.055,
          tessellation: 8,
          mat: steelCatwalk,
          grounded: true,
          castShadow: false,
        });
      }
    } else {
      const dir = normalAxis === '+x' ? 1 : -1;
      const xa = dir > 0 ? x : x - depth;
      const xb = dir > 0 ? x + depth : x;
      const frontA = dir > 0 ? xb : xa - 0.025;
      const frontB = dir > 0 ? xb + 0.025 : xa;
      b.addDeco(`${id}_box`, xa, y0, z - halfW, xb, y1, z + halfW, steelDark, false);
      b.addDeco(`${id}_badge`, frontA, y0 + 0.34, z - 0.16, frontB, y0 + 0.50, z + 0.16, hazardTrim, false);
      for (const oz of [-0.14, 0.14]) {
        b.addCylinder({
          name: `${id}_c_${oz > 0 ? 's' : 'n'}`,
          x: x + dir * 0.09,
          y: y1,
          z: z + oz,
          height: Math.max(0.4, topY - y1),
          diameter: 0.055,
          tessellation: 8,
          mat: steelCatwalk,
          grounded: true,
          castShadow: false,
        });
      }
    }
  };
  addPilasterBreaker('kb_brk_nw', -10, -21.78, '+z', WALL_H - 0.04);
  addPilasterBreaker('kb_brk_ne', 10, -21.78, '+z', WALL_H - 0.04);
  addPilasterBreaker('kb_brk_sw', -10, 21.78, '-z', 4.65);
  addPilasterBreaker('kb_brk_se', 10, 21.78, '-z', 4.65);
  addPilasterBreaker('kb_brk_wn', -25.78, -8, '+x', SHOOT_H - 0.04);
  addPilasterBreaker('kb_brk_ws', -25.78, 8, '+x', SHOOT_H - 0.04);
  addPilasterBreaker('kb_brk_en', 25.78, -8, '-x', WALL_H - 0.04);
  addPilasterBreaker('kb_brk_es', 25.78, 8, '-x', WALL_H - 0.04);

  // (D) Wooden tactical shoothouse target frames, timber wall bracing & rafters inside West Breach Shoothouse
  const addShoothouseTargetZ = (id: string, cx: number, wallZ: number, dirZ: 1 | -1): void => {
    const za = dirZ > 0 ? wallZ + 0.02 : wallZ - 0.08;
    const zb = dirZ > 0 ? wallZ + 0.08 : wallZ - 0.02;
    const pa = dirZ > 0 ? zb : za - 0.025;
    const pb = dirZ > 0 ? zb + 0.025 : za;
    // Vertical timber target posts + crossbars
    b.addDeco(`${id}_pl`, cx - 0.62, 0.40, za, cx - 0.52, 2.08, zb, woodTimber, false);
    b.addDeco(`${id}_pr`, cx + 0.52, 0.40, za, cx + 0.62, 2.08, zb, woodTimber, false);
    b.addDeco(`${id}_bt`, cx - 0.64, 0.68, za, cx + 0.64, 0.80, zb, woodTimber, false);
    b.addDeco(`${id}_tp`, cx - 0.64, 1.96, za, cx + 0.64, 2.08, zb, woodTimber, false);
    // Steel silhouette torso + head + hazard bullseye stripe
    b.addDeco(`${id}_torso`, cx - 0.34, 0.92, pa, cx + 0.34, 1.66, pb, steelDark, false);
    b.addDeco(`${id}_head`, cx - 0.14, 1.66, pa, cx + 0.14, 1.90, pb, steelDark, false);
    b.addDeco(`${id}_zone`, cx - 0.22, 1.24, dirZ > 0 ? pb : pa - 0.02, cx + 0.22, 1.40, dirZ > 0 ? pb + 0.02 : pa, hazardTrim, false);
  };
  const addShoothouseTargetX = (id: string, wallX: number, cz: number, dirX: 1 | -1): void => {
    const xa = dirX > 0 ? wallX + 0.02 : wallX - 0.08;
    const xb = dirX > 0 ? wallX + 0.08 : wallX - 0.02;
    const pa = dirX > 0 ? xb : xa - 0.025;
    const pb = dirX > 0 ? xb + 0.025 : xa;
    b.addDeco(`${id}_pl`, xa, 0.40, cz - 0.56, xb, 2.08, cz - 0.46, woodTimber, false);
    b.addDeco(`${id}_pr`, xa, 0.40, cz + 0.46, xb, 2.08, cz + 0.56, woodTimber, false);
    b.addDeco(`${id}_bt`, xa, 0.68, cz - 0.58, xb, 0.80, cz + 0.58, woodTimber, false);
    b.addDeco(`${id}_tp`, xa, 1.96, cz - 0.58, xb, 2.08, cz + 0.58, woodTimber, false);
    b.addDeco(`${id}_torso`, pa, 0.92, cz - 0.32, pb, 1.66, cz + 0.32, steelDark, false);
    b.addDeco(`${id}_head`, pa, 1.66, cz - 0.13, pb, 1.90, cz + 0.13, steelDark, false);
    b.addDeco(`${id}_zone`, dirX > 0 ? pb : pa - 0.02, 1.24, cz - 0.20, dirX > 0 ? pb + 0.02 : pa, 1.40, cz + 0.20, hazardTrim, false);
  };
  // Mounted exclusively on solid Shoothouse brick piers (100% clear of doors, soft walls & extinguisher)
  addShoothouseTargetZ('kb_tgt_n', -12.85, -7.90, 1);
  b.addDeco('kb_sh_brace_n', -14.22, 2.38, -7.88, -11.48, 2.54, -7.80, woodTimber, false);
  addShoothouseTargetZ('kb_tgt_s', -12.80, 7.90, -1);
  b.addDeco('kb_sh_brace_s', -14.12, 2.38, 7.80, -11.48, 2.54, 7.88, woodTimber, false);
  addShoothouseTargetX('kb_tgt_e', -8.40, 2.98, -1);
  b.addDeco('kb_sh_brace_e', -8.48, 2.38, 1.65, -8.40, 2.54, 4.30, woodTimber, false);
  addShoothouseTargetX('kb_tgt_wn', -21.70, -2.50, 1);
  b.addDeco('kb_sh_brace_wn', -21.70, 2.38, -4.30, -21.62, 2.54, -1.65, woodTimber, false);
  addShoothouseTargetX('kb_tgt_ws', -21.70, 2.98, 1);
  b.addDeco('kb_sh_brace_ws', -21.70, 2.38, 1.65, -21.62, 2.54, 4.30, woodTimber, false);
  // Overhead timber ceiling rafters across West Breach Shoothouse (`Y = 4.40..4.58`)
  for (const rz of [-5.6, -2.0, 2.0, 5.6]) {
    b.addDeco(`kb_sh_rafter_${rz}`, -21.65, 4.40, rz - 0.11, -8.45, 4.58, rz + 0.11, woodTimber, false);
  }

  // =========================================================================
  // 8. THIN-INSTANCED SKETCHFAB PROPS & DYNAMIC HAVOK CLUTTER
  // =========================================================================
  // Loading Bay Stacked Wooden Pallet Crates (vaultable cover!)
  b.addSketchfabPalletCrates('kb_bay_pallet_1', 10.6, 0, -6.2, 0.14, 1.0, true);
  b.addSketchfabPalletCrates('kb_bay_pallet_2', 12.1, 0, -6.0, -0.18, 1.0, true);
  b.addSketchfabPalletCrates('kb_bay_pallet_3', 23.2, 0, 4.2, 0.08, 1.0, true);
  b.addSketchfabPalletCrates('kb_bay_pallet_4', 10.6, 0, 6.4, -0.22, 1.0, true);
  b.addSketchfabPalletCrates('kb_north_pallet_w', -15.8, 0, -19.8, 0.10, 1.0, true);
  b.addSketchfabPalletCrates('kb_north_pallet_e', 15.8, 0, -19.8, -0.12, 1.0, true);

  // South Firing Lane & Loading Bay Oil Drums
  b.addSketchfabOilDrum('kb_drum_s1', -4.8, 0, 18.2, 0.25, 1.0);
  b.addSketchfabOilDrum('kb_drum_s2', -3.9, 0, 18.5, 1.40, 1.0);
  b.addSketchfabOilDrum('kb_drum_s3', -4.3, 0, 19.3, 2.65, 1.0);
  b.addSketchfabOilDrum('kb_drum_s4', 11.8, 0, 12.8, 0.60, 1.0);
  b.addSketchfabOilDrum('kb_drum_s5', 12.6, 0, 12.4, 1.85, 1.0);
  b.addSketchfabOilDrum('kb_drum_s6', 22.0, 0, 13.4, 0.40, 1.0);
  b.addSketchfabOilDrum('kb_drum_s7', 22.8, 0, 13.1, 2.20, 1.0);
  b.addSketchfabOilDrum('kb_drum_n1', 8.8, 0, -20.4, 0.80, 1.0);
  b.addSketchfabOilDrum('kb_drum_n2', 9.6, 0, -20.4, 1.95, 1.0);

  // South Junkyard Tactical Sandbag Firing Nests (vaultable cover breaking pure N-S mid snipes!)
  b.addSketchfabSandbags('kb_sb_south_ctr', 0.0, 0, 14.8, 0.08, 1.0, true);
  b.addSketchfabSandbags('kb_sb_south_mid', 0.0, 0, 10.6, -0.10, 1.0, true);

  // 2F Control Office Security Terminal + North Service Hall Server Racks
  b.addSketchfabSecurityTerminal('kb_ctrl_term', 0.0, CAT_Y, -12.6, 0, 1.0);
  b.addSketchfabServerRack('kb_north_rack_1', -7.2, 0, -21.2, 0, 1.0);
  b.addSketchfabServerRack('kb_north_rack_2', -6.2, 0, -21.2, 0, 1.0);
  b.addSketchfabServerRack('kb_north_rack_3', 6.2, 0, -21.2, 0, 1.0);
  b.addSketchfabServerRack('kb_north_rack_4', 7.2, 0, -21.2, 0, 1.0);

  // Static tactical crates tucked cleanly against `atrium_center_box` & shoothouse corners
  for (const [cx, cz, yaw] of [
    [-2.58, -0.35, 0.06],
    [2.58, 0.35, Math.PI + 0.06],
    [-10.2, -6.6, 0.15],
    [-20.4, -6.4, -0.20],
    [24.4, -1.2, Math.PI * 0.5],
  ] as const) {
    b.addStaticSketchfabProp('prop_crate', new Vector3(cx, 0, cz), yaw, 0.95);
  }

  // Workbenches & 12 Dynamic Havok Clutter Props (shootable monitors, office chairs, CO2 extinguishers, crates)
  // 2F Control Office Workstations
  b.addTacticalDeskOrTable('kb_desk_ctrl_w', -5.6, CAT_Y, -13.6, -3.6, CAT_Y + 0.85, -12.8, steelDark, wallConcrete, 'z');
  b.addTacticalDeskOrTable('kb_desk_ctrl_e', 3.6, CAT_Y, -13.6, 5.6, CAT_Y + 0.85, -12.8, steelDark, wallConcrete, 'z');
  b.addClutter('kb_mon_ctrl_w', 'monitor', new Vector3(-4.6, CAT_Y + 0.85, -13.2), 0);
  b.addClutter('kb_mon_ctrl_e', 'monitor', new Vector3(4.6, CAT_Y + 0.85, -13.2), 0);
  b.addClutter('kb_chair_ctrl_w', 'office_chair', new Vector3(-4.6, CAT_Y, -11.9), Math.PI + 0.18);
  b.addClutter('kb_chair_ctrl_e', 'office_chair', new Vector3(4.6, CAT_Y, -11.9), Math.PI - 0.15);
  // West Breach Shoothouse Briefing Desk + Office Clutter
  b.addTacticalDeskOrTable('kb_desk_shoot', -13.4, 0, 4.6, -11.4, 0.85, 5.4, steelDark, wallConcrete, 'z');
  b.addClutter('kb_mon_shoot', 'monitor', new Vector3(-12.4, 0.85, 5.0), Math.PI);
  b.addClutter('kb_chair_shoot', 'office_chair', new Vector3(-12.4, 0.0, 3.85), 0.25);
  // Grounded Pressurized Fire Extinguishers (rupture into CO2 smoke!) + Loose Crates
  b.addClutter('kb_ext_ctr_n', 'extinguisher', new Vector3(-2.34, 0.0, -0.95), 0);
  b.addClutter('kb_ext_ctr_s', 'extinguisher', new Vector3(2.34, 0.0, 0.95), 0);
  b.addClutter('kb_ext_shoot', 'extinguisher', new Vector3(-21.1, 0.0, -3.6), 0);
  b.addClutter('kb_ext_bay', 'extinguisher', new Vector3(13.4, 0.0, 2.7), 0);
  b.addClutter('kb_crate_shoot', 'crate', new Vector3(-12.6, 0.0, -6.2), 0.18);
  b.addClutter('kb_crate_south', 'crate', new Vector3(-16.2, 0.0, 17.8), 0.06);

  // =========================================================================
  // 9. ASYMMETRIC ARCHITECTURAL LIGHTING (16 PRACTICAL FIXTURES)
  // =========================================================================
  // North Control Office (2F cool tactical cyan/white) & 1F Service Hall
  addIndustrialLight('kb_l_ctrl_2f_w', -4.2, WALL_H - 0.22, -11.0, true, glowCyan, [0.46, 0.88, 1.0], 4.4, 18.0);
  addIndustrialLight('kb_l_ctrl_2f_e', 4.2, WALL_H - 0.22, -11.0, true, glowCyan, [0.46, 0.88, 1.0], 4.4, 18.0);
  addIndustrialLight('kb_l_north_w', -14.0, WALL_H - 0.22, -18.2, true, glowWhite, [0.80, 0.90, 1.0], 4.2, 19.0);
  addIndustrialLight('kb_l_north_c', 0.0, WALL_H - 0.22, -18.2, true, glowCyan, [0.58, 0.88, 1.0], 4.2, 18.0);
  addIndustrialLight('kb_l_north_e', 14.0, WALL_H - 0.22, -18.2, true, glowAmber, [1.0, 0.78, 0.48], 4.2, 19.0);
  addIndustrialLight('kb_l_under_ctrl', 0.0, CAT_Y - 0.34, -10.8, true, glowWhite, [0.84, 0.92, 1.0], 3.8, 15.0, true);

  // West Breach Shoothouse (warm CQB tungsten + crisp overhead bars)
  addIndustrialLight('kb_l_shoot_nw', -15.0, SHOOT_H - 0.18, -4.4, true, glowAmber, [1.0, 0.68, 0.34], 4.8, 17.5, true);
  addIndustrialLight('kb_l_shoot_sw', -15.0, SHOOT_H - 0.18, 4.4, true, glowAmber, [1.0, 0.64, 0.30], 4.8, 17.5);
  addIndustrialLight('kb_l_west_alley', -24.0, SHOOT_H - 0.18, 0.0, false, glowCyan, [0.44, 0.86, 1.0], 4.2, 18.5);

  // East Loading Bay (dramatic high-bay warm sodium + daylight skylight fill)
  addIndustrialLight('kb_l_bay_w', 11.4, WALL_H - 0.22, 0.0, false, glowWhite, [0.92, 0.95, 1.0], 4.4, 19.0, true);
  addIndustrialLight('kb_l_bay_e', 23.4, WALL_H - 0.22, 0.0, false, glowAmber, [1.0, 0.72, 0.34], 4.6, 19.5);

  // South Flanking Tunnels (covered ceilings) & Open-Sky Junkyard Courtyard fill
  addIndustrialLight('kb_l_sw_tun', -19.0, 4.02, 18.8, true, glowAmber, [1.0, 0.66, 0.30], 4.4, 16.5);
  addIndustrialLight('kb_l_se_tun', 19.0, 4.02, 18.8, true, glowCyan, [0.40, 0.90, 0.86], 4.4, 16.5);
  b.addRoomLight({
    id: 'kb_l_south_ctr',
    position: new Vector3(0.0, 5.8, 15.2),
    color: [0.96, 0.90, 0.80],
    intensity: 3.6,
    range: 20.0,
    shootableFixture: false,
  });

  // Central Skylight Atrium bounce fills illuminating `atrium_center_box` & Control Tower glass
  b.addRoomLight({
    id: 'kb_l_atrium_n',
    position: new Vector3(-2.6, 5.8, -3.2),
    color: [0.84, 0.93, 1.0],
    intensity: 3.8,
    range: 20.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'kb_l_atrium_s',
    position: new Vector3(2.8, 5.8, 3.4),
    color: [1.0, 0.90, 0.74],
    intensity: 3.8,
    range: 20.0,
    shootableFixture: false,
  });

  // =========================================================================
  // 10. 4 CCTV CAMERAS, ACOUSTIC ROOMS, 16 CLEAR SPAWNS & 28 WAYPOINTS
  // =========================================================================
  // Bolted flush onto Control Tower West corner steel pier (`ctrl_fac_p1`, x=-7.6..-6.8, z=-8.12..-7.76)
  b.addDeco('kb_cam_atrium_plate', -7.31, 5.29, -7.82, -6.99, 5.61, -7.68, steelDark, false);
  b.addDeco('kb_cam_atrium_arm', -7.22, 5.38, -7.78, -7.08, 5.52, -7.54, steelDark, false);
  b.addMapCctv({
    id: 'kb_cam_atrium',
    label: 'CAM 01 ATRIUM OVERLOOK',
    position: new Vector3(-7.15, 5.45, -7.60),
    lookTarget: new Vector3(1.5, 1.2, 2.0),
  });
  // Bolted flush onto Breach Wing North brick pier (`sh_n_pier_w`, x=-22.2..-20.8, z=-8.4..-7.9)
  b.addDeco('kb_cam_shoothouse_plate', -21.51, 3.94, -7.96, -21.19, 4.26, -7.82, steelDark, false);
  b.addDeco('kb_cam_shoothouse_arm', -21.42, 4.03, -7.92, -21.28, 4.17, -7.68, steelDark, false);
  b.addMapCctv({
    id: 'kb_cam_shoothouse',
    label: 'CAM 02 BREACH WING',
    position: new Vector3(-21.35, 4.10, -7.74),
    lookTarget: new Vector3(-13.5, 1.2, 2.5),
  });
  // Bolted flush onto East Loading Hangar perimeter wall (`perim_east`, x = 26.0)
  b.addDeco('kb_cam_loading_plate', 25.92, 5.64, -7.36, 26.06, 5.96, -7.04, steelDark, false);
  b.addDeco('kb_cam_loading_arm', 25.78, 5.73, -7.27, 26.02, 5.87, -7.13, steelDark, false);
  b.addMapCctv({
    id: 'kb_cam_loading',
    label: 'CAM 03 LOADING BAY',
    position: new Vector3(25.84, 5.80, -7.20),
    lookTarget: new Vector3(16.0, 1.2, 1.0),
  });
  // Bolted flush onto South concrete perimeter wall (`perim_south`, z = 22.0)
  b.addDeco('kb_cam_south_plate', 13.94, 4.04, 21.92, 14.26, 4.36, 22.06, steelDark, false);
  b.addDeco('kb_cam_south_arm', 14.03, 4.13, 21.78, 14.17, 4.27, 22.02, steelDark, false);
  b.addMapCctv({
    id: 'kb_cam_south',
    label: 'CAM 04 SOUTH LANE',
    position: new Vector3(14.10, 4.20, 21.84),
    lookTarget: new Vector3(-3.0, 1.2, 13.5),
  });

  // Acoustic Rooms (2F Control Office checked first before lower North zones!)
  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['kb_ctrl_2f', 'CONTROL TOWER', '2F', -13.6, 3.10, -14.2, 13.6, WALL_H, -7.8],
    ['kb_atrium', 'CENTER ATRIUM', '1F', -8.0, 0, -7.8, 8.0, WALL_H, 8.4],
    ['kb_north_hall', 'NORTH SERVICE', '1F', -26.0, 0, -22.0, 26.0, 3.10, -7.8],
    ['kb_shoothouse', 'BREACH WING', '1F', -21.8, 0, -8.4, -8.0, SHOOT_H, 8.4],
    ['kb_west_alley', 'WEST ALLEY', '1F', -26.0, 0, -8.4, -21.8, SHOOT_H, 15.6],
    ['kb_loading_bay', 'LOADING BAY', '1F', 8.0, 0, -8.4, 26.0, WALL_H, 10.4],
    ['kb_south_lane', 'SOUTH LANE', '1F', -26.0, 0, 8.4, 26.0, WALL_H, 22.0],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({
      id,
      calloutName,
      floor,
      min: [x0, y0, z0],
      max: [x1, y1, z1],
      surface: floor === '2F' ? 'metal' : 'concrete',
    });
  }

  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['p_atr_n', 'kb_atrium', 'kb_north_hall', [0.0, 1.5, -7.8]],
    ['p_atr_s', 'kb_atrium', 'kb_south_lane', [0.0, 1.5, 8.4]],
    ['p_atr_sh_n', 'kb_atrium', 'kb_shoothouse', [-8.1, 1.5, -5.8]],
    ['p_atr_sh_s', 'kb_atrium', 'kb_shoothouse', [-8.1, 1.5, 6.0]],
    ['p_atr_bay', 'kb_atrium', 'kb_loading_bay', [8.0, 1.5, 0.0]],
    ['p_sh_wa_n', 'kb_shoothouse', 'kb_west_alley', [-21.9, 1.5, -6.0]],
    ['p_sh_wa_s', 'kb_shoothouse', 'kb_west_alley', [-21.9, 1.5, 6.0]],
    ['p_sh_n', 'kb_shoothouse', 'kb_north_hall', [-19.0, 1.5, -8.2]],
    ['p_sh_s', 'kb_shoothouse', 'kb_south_lane', [-19.0, 1.5, 8.2]],
    ['p_wa_n', 'kb_west_alley', 'kb_north_hall', [-24.0, 1.5, -8.4]],
    ['p_wa_s', 'kb_west_alley', 'kb_south_lane', [-24.0, 1.5, 15.6]],
    ['p_bay_n', 'kb_loading_bay', 'kb_north_hall', [16.5, 1.5, -8.4]],
    ['p_bay_s', 'kb_loading_bay', 'kb_south_lane', [16.5, 1.5, 10.4]],
    ['p_ctrl_w', 'kb_north_hall', 'kb_ctrl_2f', [-16.5, 1.8, -12.5]],
    ['p_ctrl_e', 'kb_north_hall', 'kb_ctrl_2f', [16.5, 1.8, -12.5]],
  ];
  for (const [id, roomA, roomB, pos] of openPortals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  // 16 Widely Distributed Clear Spawns (8 Attacker West/SW + 8 Defender East/NE -> all 16 used for FFA!)
  // Every single spawn strictly >= 1.4m clear of ALL walls, props, cover, and stairs + shielded from cross-spawn snipes!
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'kb_sp_atk_nw', label: 'WEST SERVICE BAY', team: 'attacker', position: new Vector3(-23.4, 0.02, -19.2), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_w_alley_n', label: 'WEST ALLEY NORTH', team: 'attacker', position: new Vector3(-24.0, 0.02, -6.2), yawRad: Math.PI },
    { id: 'kb_sp_atk_w_alley_s', label: 'WEST ALLEY SOUTH', team: 'attacker', position: new Vector3(-24.0, 0.02, 7.6), yawRad: 0 },
    { id: 'kb_sp_atk_shoot_n', label: 'BREACH WING NORTH', team: 'attacker', position: new Vector3(-13.8, 0.02, -3.0), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_shoot_s', label: 'BREACH WING SOUTH', team: 'attacker', position: new Vector3(-11.4, 0.02, 2.2), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_sw_tun', label: 'SW FLANK TUNNEL', team: 'attacker', position: new Vector3(-20.2, 0.02, 19.2), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_atk_s_west', label: 'SOUTH LANE WEST', team: 'attacker', position: new Vector3(-23.6, 0.02, 12.2), yawRad: -Math.PI * 0.35 },
    { id: 'kb_sp_atk_n_west', label: 'NORTH LOOP WEST', team: 'attacker', position: new Vector3(-11.6, 0.02, -19.2), yawRad: -Math.PI * 0.55 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'kb_sp_def_ne', label: 'EAST SERVICE BAY', team: 'defender', position: new Vector3(23.4, 0.02, -19.2), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_n_east', label: 'NORTH LOOP EAST', team: 'defender', position: new Vector3(11.6, 0.02, -19.2), yawRad: Math.PI * 0.55 },
    { id: 'kb_sp_def_bay_ne', label: 'LOADING BAY NORTH', team: 'defender', position: new Vector3(22.8, 0.02, -10.2), yawRad: Math.PI * 0.65 },
    { id: 'kb_sp_def_bay_e', label: 'LOADING BAY EAST', team: 'defender', position: new Vector3(22.8, 0.02, 0.4), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_bay_s', label: 'LOADING BAY SOUTH', team: 'defender', position: new Vector3(17.4, 0.02, 8.8), yawRad: Math.PI * 0.35 },
    { id: 'kb_sp_def_se_tun', label: 'SE FLANK TUNNEL', team: 'defender', position: new Vector3(19.2, 0.02, 19.2), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_def_s_east', label: 'SOUTH LANE EAST', team: 'defender', position: new Vector3(11.8, 0.02, 18.8), yawRad: Math.PI * 0.35 },
    { id: 'kb_sp_def_ctrl_2f', label: 'CONTROL TOWER', team: 'defender', position: new Vector3(2.4, CAT_Y + 0.02, -10.2), yawRad: Math.PI },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-23.8, 0.14, -15.5), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(23.8, 0.14, 15.5), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(0.0, 0.14, 20.8), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'kb_core',
      label: 'Center Atrium & Flanking Loops',
      floorLabel: '1F',
      siteA: { callout: '1F CENTER ATRIUM', floor: '1F', center: new Vector3(-3.8, 0, 1.8), radiusM: 3.4 },
      siteB: { callout: '1F LOADING BAY', floor: '1F', center: new Vector3(13.8, 0, -3.6), radiusM: 3.4 },
      defenderSpawns,
    },
    false,
  );

  // 28 Continuous-Loop Tactical Waypoints (22 on 1F + 6 on 2F Control Tower & Boiler Catwalks)
  const loopWaypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    // 1F North Service Loop & Stair Approaches
    ['wp_kb_n_nw', '1F', 'roam', -22.6, 0, -18.4],
    ['wp_kb_n_stair_w', '1F', 'approach', -21.8, 0, -12.5],
    ['wp_kb_n_midw', '1F', 'roam', -8.8, 0, -18.2],
    ['wp_kb_n_mide', '1F', 'roam', 8.8, 0, -18.2],
    ['wp_kb_n_stair_e', '1F', 'approach', 21.8, 0, -12.5],
    ['wp_kb_n_ne', '1F', 'roam', 22.6, 0, -18.4],
    ['wp_kb_under_ctrl', '1F', 'approach', 0.0, 0, -11.2],
    // 1F West Breach Wing & West Alley
    ['wp_kb_wa_n', '1F', 'roam', -24.0, 0, -5.8],
    ['wp_kb_wa_s', '1F', 'roam', -24.0, 0, 6.2],
    ['wp_kb_shoot_n', '1F', 'approach', -14.2, 0, -4.6],
    ['wp_kb_shoot_mid', '1F', 'anchor', -11.4, 0, 0.0],
    ['wp_kb_shoot_s', '1F', 'approach', -15.4, 0, 2.6],
    // 1F Central Atrium
    ['wp_kb_atr_nw', '1F', 'anchor', -4.2, 0, -0.4],
    ['wp_kb_atr_ne', '1F', 'anchor', 4.2, 0, -2.4],
    ['wp_kb_atr_sw', '1F', 'anchor', -3.6, 0, 4.2],
    ['wp_kb_atr_se', '1F', 'anchor', 4.4, 0, 0.6],
    // 1F East Loading Bay
    ['wp_kb_bay_nw', '1F', 'approach', 14.2, 0, -4.4],
    ['wp_kb_bay_e', '1F', 'roam', 22.8, 0, -1.0],
    ['wp_kb_bay_s', '1F', 'approach', 16.4, 0, 6.4],
    // 1F South Junkyard & Flanking Tunnels
    ['wp_kb_sw_tun', '1F', 'roam', -18.8, 0, 19.0],
    ['wp_kb_s_mid', '1F', 'roam', 0.0, 0, 12.8],
    ['wp_kb_se_tun', '1F', 'roam', 18.8, 0, 19.0],
    // 2F Control Office & Boiler Catwalks (`y = 3.20m`)
    ['wp_kb_2f_w_cat', '2F', 'approach', -11.2, CAT_Y, -12.4],
    ['wp_kb_2f_ctrl_w', '2F', 'anchor', -4.6, CAT_Y, -10.0],
    ['wp_kb_2f_ctrl_c', '2F', 'anchor', 0.0, CAT_Y, -10.0],
    ['wp_kb_2f_ctrl_e', '2F', 'anchor', 4.6, CAT_Y, -10.0],
    ['wp_kb_2f_e_cat', '2F', 'approach', 11.2, CAT_Y, -12.4],
    ['wp_kb_2f_rear', '2F', 'roam', 2.2, CAT_Y, -11.2],
  ];
  for (const [id, floor, role, x, y, z] of loopWaypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(0, 1.5, 0),
    initialSitePairIndex,
  });
}
