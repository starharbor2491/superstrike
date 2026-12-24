import { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import {
  createWallStencilSignMaterial,
  forgeMultiChannelPbrMaterial,
} from '../engine/pbrMaterialForge';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * KILLBOX // SECTOR-09 — Continuous-Loop Industrial CQB Maze Arena (40m x 40m)
 *
 * Designed specifically for nonstop FFA & TDM flow with ZERO dead ends:
 * - Full 360-degree Outer Perimeter Ring (`|x| in [15.4, 19.6]`, `|z| in [15.4, 19.6]`)
 * - 4 Color-Coded Interlocking Inner Maze Quadrants forming infinite figure-8 flanking loops:
 *     NW: ALPHA // CRYO BAY (cool cyan fluorescent pools, navy container, shatterable glass lab)
 *     NE: BRAVO // FOUNDRY (warm amber sodium lights, weathered brick, ochre steel bulkhead)
 *     SW: CHARLIE // ARMORY (crimson accent strobes, stacked tactical crates, soft-wall cut-through)
 *     SE: DELTA // SERVER CORE (emerald-teal LED rails, server racks, shatterable observation bay)
 * - Central Open-Skylight 2-Level Atrium (`[-7, +7]`) with angled tactical cover island,
 *   overhead steel roof trusses casting crisp 2048px PCF sunbeam shadows, and twin inclined
 *   steel diamond-plate ramps up to a 2F Overlook Catwalk (`y = 2.80m`) with jump-down loops!
 *
 * Graphics Craft:
 * - Every architectural surface forged via `pbrMaterialForge.ts` with paired 512/256px
 *   Albedo + Sobel Normal Map + Packed AO/Roughness/Metallic Map (damp specular concrete,
 *   ribbed corrugated shipping containers, brushed structural I-beams, dark masonry).
 * - HDR emissive ceiling light bars & sector neon guide rails trigger Babylon.js 9 `FrameGraphBloomTask`.
 * - Exponential industrial distance haze (`FOGMODE_EXP2`) + drifting skylight dust motes.
 */
export function buildKillboxMazeMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'killbox_maze', assetRegistry);

  // Crisp industrial atmospheric haze for corridor depth separation without crushing contrast
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0072;
  scene.fogColor = new Color3(0.11, 0.145, 0.195);

  // =========================================================================
  // 1. MULTI-CHANNEL FORGED PBR MATERIAL PALETTE (Albedo + Normal + ORM/AO!)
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

  // Damp scuffed industrial concrete floor catching dramatic specular highlights from overhead lamps!
  const floorConcrete = registerForged(
    'floor_wet_concrete',
    'wet_concrete_floor',
    { baseHex: '#4e5866', accentHex: '#252b34', seed: 11, size: 512, normalStrength: 2.8, uvScale: 0.65 },
    false,
  );
  // Atrium lighter sun-washed concrete pad
  const floorAtrium = registerForged(
    'floor_atrium',
    'wet_concrete_floor',
    { baseHex: '#606b7b', accentHex: '#2e3642', seed: 29, size: 256, normalStrength: 2.5, uvScale: 0.72 },
    false,
  );
  // Brutalist formwork architectural concrete walls (casts crisp PCF shadows!)
  const wallConcrete = registerForged(
    'wall_formwork',
    'formwork_concrete',
    { baseHex: '#6d7888', accentHex: '#2a323e', seed: 43, size: 512, normalStrength: 3.1, uvScale: 0.58 },
    true,
  );
  // Weathered warm industrial masonry for Bravo Foundry & perimeter recesses
  const wallBrick = registerForged(
    'wall_brick',
    'tactical_brick',
    { baseHex: '#8d5644', accentHex: '#312320', seed: 61, size: 256, normalStrength: 3.4, uvScale: 0.75 },
    true,
  );
  // Heavy brushed dark gunmetal structural steel (columns, I-beams, baseboards, catwalk girders, trusses)
  const steelDark = registerForged(
    'steel_dark',
    'brushed_metal_trim',
    { baseHex: '#35404e', accentHex: '#181e26', seed: 73, size: 256, normalStrength: 2.4, uvScale: 0.8 },
    true,
  );
  // Raised diamond-plate steel for 2F catwalk & inclined ramps
  const steelCatwalk = registerForged(
    'steel_diamond',
    'diamond_plate',
    { baseHex: '#4f5c6d', accentHex: '#232a34', seed: 83, size: 256, normalStrength: 3.0, uvScale: 0.9 },
    true,
  );
  // Vibrant corrugated shipping-container & bulkhead finishes per quadrant
  const containerNavy = registerForged(
    'container_navy',
    'corrugated_steel',
    { baseHex: '#2f5d8f', accentHex: '#152b44', seed: 101, size: 256, normalStrength: 3.8, uvScale: 0.85 },
    true,
  );
  const containerAmber = registerForged(
    'container_amber',
    'corrugated_steel',
    { baseHex: '#cf8026', accentHex: '#472a0c', seed: 113, size: 256, normalStrength: 3.8, uvScale: 0.85 },
    true,
  );
  const containerCrimson = registerForged(
    'container_crimson',
    'corrugated_steel',
    { baseHex: '#b23539', accentHex: '#3e1214', seed: 127, size: 256, normalStrength: 3.8, uvScale: 0.85 },
    true,
  );
  const containerTeal = registerForged(
    'container_teal',
    'corrugated_steel',
    { baseHex: '#21837c', accentHex: '#0e3432', seed: 139, size: 256, normalStrength: 3.8, uvScale: 0.85 },
    true,
  );
  // Acoustic industrial slatted dark ceiling
  const ceilingDark = registerForged(
    'ceiling_baffle',
    'acoustic_ceiling',
    { baseHex: '#343e4c', accentHex: '#1c222b', seed: 151, size: 256, normalStrength: 2.6, uvScale: 0.65 },
    true,
  );
  // Industrial caution chevron trim
  const hazardTrim = registerForged(
    'hazard_trim',
    'hazard_stripe',
    { baseHex: '#e2a326', accentHex: '#1c2026', seed: 163, size: 256, normalStrength: 2.0, uvScale: 1.4 },
    false,
  );

  // HDR Emissive light bar materials (> 1.0 linear energy triggers authentic FrameGraphBloomTask glow!)
  const makeHdrGlowMat = (name: string, r: number, g: number, bl: number): StandardMaterial => {
    const m = new StandardMaterial(`kb_glow_${name}`, scene);
    m.emissiveColor = new Color3(r, g, bl);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    b.registerMaterial(m);
    return m;
  };
  const glowCyan = makeHdrGlowMat('cyan', 0.85, 2.25, 2.90);
  const glowWhite = makeHdrGlowMat('white', 2.25, 2.40, 2.65);
  const glowAmber = makeHdrGlowMat('amber', 2.85, 1.65, 0.55);
  const glowCrimson = makeHdrGlowMat('crimson', 2.80, 0.42, 0.35);
  const glowTeal = makeHdrGlowMat('teal', 0.45, 2.40, 1.85);

  // Crisp steel-blue industrial dawn skybox visible overhead through the central skylight truss
  b.addSkyBackdrop('#1b2a42', '#354d6d', '#5c738c');

  // Helper: architectural wall with automatic dark brushed-steel baseboard kickplate & top header beam!
  const addFramedWall = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial,
    accentGlow?: StandardMaterial,
  ): void => {
    b.addSolid(name, x0, y0, z0, x1, y1, z1, mat, 'concrete', true);
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    const padX = dx < dz ? 0.03 : 0;
    const padZ = dz < dx ? 0.03 : 0;
    // Heavy steel baseboard kickplate (eliminates raw wall-to-floor seams!)
    b.addDeco(`${name}_base`, x0 - padX, y0, z0 - padZ, x1 + padX, y0 + 0.34, z1 + padZ, steelDark);
    // Top structural header cap
    b.addDeco(`${name}_cap`, x0 - padX, y1 - 0.24, z0 - padZ, x1 + padX, y1, z1 + padZ, steelDark);
    // Optional recessed LED wayfinding rail along corridor eye-height
    if (accentGlow) {
      b.addDeco(`${name}_rail`, x0 - padX * 1.15, y0 + 2.52, z0 - padZ * 1.15, x1 + padX * 1.15, y0 + 2.64, z1 + padZ * 1.15, accentGlow);
    }
  };

  // Helper: hanging industrial steel light fixture + HDR glowing tube + clustered PointLight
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
  ): void => {
    const hw = alongX ? 1.15 : 0.16;
    const hd = alongX ? 0.16 : 1.15;
    b.addDeco(`${id}_housing`, x - hw, y + 0.05, z - hd, x + hw, y + 0.16, z + hd, steelDark);
    b.addDeco(`${id}_tube`, x - hw * 0.88, y - 0.02, z - hd * 0.72, x + hw * 0.88, y + 0.05, z + hd * 0.72, glowMat);
    b.addRoomLight({
      id,
      position: new Vector3(x, y - 0.25, z),
      color: lightColor,
      intensity,
      range,
      shootableFixture: false,
    });
  };

  // Helper: painted industrial wall sector sign mounted cleanly 0.04m proud of wall surface
  const addSectorSign = (
    name: string,
    x: number,
    y: number,
    z: number,
    yawRad: number,
    title: string,
    subtitle: string,
    accentHex: string,
  ): void => {
    const sign = createWallStencilSignMaterial(scene, `kb_sign_${name}`, title, subtitle, accentHex, true);
    b.registerMaterial(sign.material, [sign.texture], false);
    const panel = MeshBuilder.CreateBox(`kb_sign_mesh_${name}`, { width: 2.3, height: 0.82, depth: 0.05 }, scene);
    panel.position.set(x, y, z);
    panel.rotation.y = yawRad;
    panel.material = sign.material;
    panel.isPickable = false;
    panel.freezeWorldMatrix();
    b.registerDisposableMesh(panel);
  };

  // Helper: structural shipping container cover block (solid collider + roof shadow + steel corner posts)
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
    // Steel corner frame rails & top edge bumper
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

  // =========================================================================
  // 2. ARENA FLOOR SLAB, PERIMETER SHELL & OPEN-SKYLIGHT ROOF TRUSSES
  // =========================================================================
  const H = 4.6;
  // Continuous 40m x 40m ground floor (`y = 0`) + lighter central atrium pad
  b.addSolid('floor_main', -20, -0.4, -20, 20, 0.0, 20, floorConcrete, 'concrete', true);
  b.addDeco('floor_atrium_inlay', -7.2, 0.004, -7.2, 7.2, 0.014, 7.2, floorAtrium);
  // Subtle hazard border outlining central skylight killbox
  b.addDeco('atrium_stripe_n', -7.2, 0.012, -7.42, 7.2, 0.018, -7.18, hazardTrim);
  b.addDeco('atrium_stripe_s', -7.2, 0.012, 7.18, 7.2, 0.018, 7.42, hazardTrim);
  b.addDeco('atrium_stripe_w', -7.42, 0.012, -7.2, -7.18, 0.018, 7.2, hazardTrim);
  b.addDeco('atrium_stripe_e', 7.18, 0.012, -7.2, 7.42, 0.018, 7.2, hazardTrim);

  // Outer perimeter containment shell (`x = +-20`, `z = +-20`, height `7.4m` for dramatic skyline)
  addFramedWall('perim_north', -20.4, 0, -20.4, 20.4, 7.2, -19.6, wallConcrete);
  addFramedWall('perim_south', -20.4, 0, 19.6, 20.4, 7.2, 20.4, wallConcrete);
  addFramedWall('perim_west', -20.4, 0, -19.6, -19.6, 7.2, 19.6, wallConcrete);
  addFramedWall('perim_east', 19.6, 0, -19.6, 20.4, 7.2, 19.6, wallConcrete);

  // Enclosed industrial roof slabs over the 4 outer maze rings (leaving Central Atrium `[-7.5, +7.5]` OPEN to twilight sky!)
  b.addSolid('roof_north', -20, H, -20, 20, H + 0.35, -7.5, ceilingDark, 'concrete', false);
  b.addSolid('roof_south', -20, H, 7.5, 20, H + 0.35, 20, ceilingDark, 'concrete', false);
  b.addSolid('roof_west', -20, H, -7.5, -7.5, H + 0.35, 7.5, ceilingDark, 'concrete', false);
  b.addSolid('roof_east', 7.5, H, -7.5, 20, H + 0.35, 7.5, ceilingDark, 'concrete', false);

  // Dramatic atrium clerestory walls (`y = 4.6..7.2`) + Overhead Skylight Steel Roof Trusses casting diagonal sun shadows!
  b.addSolid('atrium_clere_n', -7.8, H, -7.8, 7.8, 7.2, -7.4, steelDark, 'reinforced_steel', false);
  b.addSolid('atrium_clere_s', -7.8, H, 7.4, 7.8, 7.2, 7.8, steelDark, 'reinforced_steel', false);
  b.addSolid('atrium_clere_w', -7.8, H, -7.4, -7.4, 7.2, 7.4, steelDark, 'reinforced_steel', false);
  b.addSolid('atrium_clere_e', 7.4, H, -7.4, 7.8, 7.2, 7.4, steelDark, 'reinforced_steel', false);

  // Skylight louver steel beams across the open atrium (`y = 6.75..7.15`) -> slices sunlight into dramatic striped shadows!
  for (let bz = -6.0; bz <= 6.0; bz += 2.4) {
    b.addDeco(`skylight_truss_z_${bz}`, -7.5, 6.75, bz - 0.18, 7.5, 7.12, bz + 0.18, steelDark);
  }
  for (let bx = -5.0; bx <= 5.0; bx += 5.0) {
    b.addDeco(`skylight_girder_x_${bx}`, bx - 0.16, 6.55, -7.5, bx + 0.16, 6.85, 7.5, steelDark);
  }

  // Exposed structural ceiling I-beams & overhead HVAC ducts across the outer maze ring
  for (const offset of [-17.5, -11.5, 11.5, 17.5]) {
    b.addDeco(`beam_x_${offset}`, -19.6, H - 0.34, offset - 0.14, 19.6, H, offset + 0.14, steelDark);
    b.addDeco(`beam_z_${offset}`, offset - 0.14, H - 0.34, -19.6, offset + 0.14, H, 19.6, steelDark);
  }

  // =========================================================================
  // 3. CONTINUOUS-LOOP INNER MAZE WALLS (4 COLOR-CODED INTERLOCKING QUADRANTS)
  // Every ring has wide 3.4m-4.4m continuous corridors & zero dead ends!
  // =========================================================================

  // --- NW QUADRANT: ALPHA // CRYO BAY (Cool Cyan LEDs + Navy Steel + Glass Lab) ---
  addFramedWall('nw_outer_n', -15.4, 0, -15.4, -10.4, H, -14.8, wallConcrete, glowCyan);
  addFramedWall('nw_outer_w', -15.4, 0, -14.8, -14.8, H, -10.4, wallConcrete, glowCyan);
  addShippingContainer('nw_cryo_container', -11.8, 0, -11.8, -8.4, 2.75, -9.8, containerNavy);
  addFramedWall('nw_atrium_e', -7.8, 0, -14.8, -7.2, H, -11.4, wallConcrete, glowCyan);
  b.addGlassPartition({
    id: 'kb_glass_alpha',
    position: new Vector3(-7.5, 1.55, -9.5),
    width: 3.4,
    height: 2.3,
    yawRad: Math.PI * 0.5,
  });
  b.addSolid('nw_glass_header', -7.8, 2.72, -11.4, -7.2, H, -7.6, steelDark, 'reinforced_steel', false);
  b.addSolid('nw_glass_sill', -7.8, 0, -11.4, -7.2, 0.42, -7.6, steelDark, 'concrete', true);
  b.addSoftWall({
    id: 'kb_soft_alpha_sw',
    position: new Vector3(-11.4, 0, -7.5),
    width: 3.0,
    height: 3.0,
    yawRad: 0,
  });
  b.addSolid('nw_soft_hdr', -12.9, 3.0, -7.75, -9.9, H, -7.25, steelDark, 'reinforced_steel', false);
  addFramedWall('nw_soft_flank_w', -15.2, 0, -7.8, -12.9, H, -7.2, wallConcrete);
  addSectorSign('alpha_main', -12.8, 3.35, -14.74, 0, 'SECTOR A // CRYO', 'LOOP NORTH  <-->  ATRIUM', '#38bdf8');
  addSectorSign('alpha_outer', -14.74, 3.35, -12.6, Math.PI * 0.5, 'ALPHA RING', 'PERIMETER LOOP', '#38bdf8');

  // --- NE QUADRANT: BRAVO // FOUNDRY (Warm Amber Sodium + Brick + Ochre Container) ---
  addFramedWall('ne_outer_n', 10.4, 0, -15.4, 15.4, H, -14.8, wallBrick, glowAmber);
  addFramedWall('ne_outer_e', 14.8, 0, -14.8, 15.4, H, -10.4, wallBrick, glowAmber);
  addShippingContainer('ne_foundry_container', 8.4, 0, -12.0, 11.8, 2.75, -9.8, containerAmber);
  addFramedWall('ne_atrium_w', 7.2, 0, -14.8, 7.8, H, -11.4, wallBrick, glowAmber);
  b.addSolid('ne_portal_hdr', 7.2, 3.1, -11.4, 7.8, H, -7.4, steelDark, 'reinforced_steel', false);
  b.addSoftWall({
    id: 'kb_soft_bravo_se',
    position: new Vector3(11.4, 0, -7.5),
    width: 3.0,
    height: 3.0,
    yawRad: 0,
  });
  b.addSolid('ne_soft_hdr', 9.9, 3.0, -7.75, 12.9, H, -7.25, steelDark, 'reinforced_steel', false);
  addFramedWall('ne_soft_flank_e', 12.9, 0, -7.8, 15.2, H, -7.2, wallBrick);
  addSectorSign('bravo_main', 12.8, 3.35, -14.74, 0, 'SECTOR B // FOUNDRY', 'EAST LOOP  <-->  ATRIUM', '#f59e0b');
  addSectorSign('bravo_outer', 14.74, 3.35, -12.6, -Math.PI * 0.5, 'BRAVO RING', 'PERIMETER LOOP', '#f59e0b');

  // --- SW QUADRANT: CHARLIE // ARMORY (Crimson Emergency Strobes + Red Container + Soft Breach) ---
  addFramedWall('sw_outer_s', -15.4, 0, 14.8, -10.4, H, 15.4, wallConcrete, glowCrimson);
  addFramedWall('sw_outer_w', -15.4, 0, 10.4, -14.8, H, 14.8, wallConcrete, glowCrimson);
  addShippingContainer('sw_armory_container', -11.8, 0, 9.8, -8.4, 2.75, 11.8, containerCrimson);
  addFramedWall('sw_atrium_e', -7.8, 0, 11.4, -7.2, H, 14.8, wallConcrete, glowCrimson);
  b.addSolid('sw_portal_hdr', -7.8, 3.1, 7.4, -7.2, H, 11.4, steelDark, 'reinforced_steel', false);
  b.addSoftWall({
    id: 'kb_soft_charlie_nw',
    position: new Vector3(-11.4, 0, 7.5),
    width: 3.0,
    height: 3.0,
    yawRad: 0,
  });
  b.addSolid('sw_soft_hdr', -12.9, 3.0, 7.25, -9.9, H, 7.75, steelDark, 'reinforced_steel', false);
  addFramedWall('sw_soft_flank_w', -15.2, 0, 7.2, -12.9, H, 7.8, wallConcrete);
  addSectorSign('charlie_main', -12.8, 3.35, 14.74, Math.PI, 'SECTOR C // ARMORY', 'WEST LOOP  <-->  ATRIUM', '#ef4444');

  // --- SE QUADRANT: DELTA // SERVER CORE (Teal LEDs + Server Bays + Glass Observation) ---
  addFramedWall('se_outer_s', 10.4, 0, 14.8, 15.4, H, 15.4, wallConcrete, glowTeal);
  addFramedWall('se_outer_e', 14.8, 0, 10.4, 15.4, H, 14.8, wallConcrete, glowTeal);
  addShippingContainer('se_server_container', 8.4, 0, 9.8, 11.8, 2.75, 12.0, containerTeal);
  addFramedWall('se_atrium_w', 7.2, 0, 11.4, 7.8, H, 14.8, wallConcrete, glowTeal);
  b.addGlassPartition({
    id: 'kb_glass_delta',
    position: new Vector3(7.5, 1.55, 9.5),
    width: 3.4,
    height: 2.3,
    yawRad: Math.PI * 0.5,
  });
  b.addSolid('se_glass_header', 7.2, 2.72, 7.6, 7.8, H, 11.4, steelDark, 'reinforced_steel', false);
  b.addSolid('se_glass_sill', 7.2, 0, 7.6, 7.8, 0.42, 11.4, steelDark, 'concrete', true);
  b.addSoftWall({
    id: 'kb_soft_delta_ne',
    position: new Vector3(11.4, 0, 7.5),
    width: 3.0,
    height: 3.0,
    yawRad: 0,
  });
  b.addSolid('se_soft_hdr', 9.9, 3.0, 7.25, 12.9, H, 7.75, steelDark, 'reinforced_steel', false);
  addFramedWall('se_soft_flank_e', 12.9, 0, 7.2, 15.2, H, 7.8, wallConcrete);
  addSectorSign('delta_main', 12.8, 3.35, 14.74, Math.PI, 'SECTOR D // CORE', 'SOUTH LOOP  <-->  ATRIUM', '#14b8a6');

  // --- CARDINAL LANE SIGHTLINE BREAKERS (Prevents 40m spawn-to-spawn sniping, forces tight CQB peeks!) ---
  addFramedWall('baffle_north_mid', -1.8, 0, -15.6, 1.8, 3.2, -14.6, wallConcrete, glowWhite);
  addFramedWall('baffle_south_mid', -1.8, 0, 14.6, 1.8, 3.2, 15.6, wallConcrete, glowWhite);
  addFramedWall('baffle_west_mid', -15.6, 0, -1.8, -14.6, 3.2, 1.8, wallConcrete, glowWhite);
  addFramedWall('baffle_east_mid', 14.6, 0, -1.8, 15.6, 3.2, 1.8, wallConcrete, glowWhite);

  // Corner concrete cover pillars in Outer Ring (0.9m wide -> 1.75m sprint-slide lanes on BOTH sides!)
  for (const [cx, cz, tag] of [
    [-17.5, -17.5, 'nw'],
    [17.5, -17.5, 'ne'],
    [-17.5, 17.5, 'sw'],
    [17.5, 17.5, 'se'],
  ] as const) {
    b.addSolid(`corner_pillar_${tag}`, cx - 0.45, 0, cz - 0.45, cx + 0.45, H, cz + 0.45, steelDark, 'concrete', true);
    b.addDeco(`corner_haz_${tag}`, cx - 0.48, 0.9, cz - 0.48, cx + 0.48, 1.15, cz + 0.48, hazardTrim);
  }

  // Mid-lane tactical waist-high cover blocks (vaultable & crouch-peekable!)
  const midCovers: Array<[string, number, number, number, number]> = [
    ['cov_n_w', -5.4, -17.3, 1.8, 0.65],
    ['cov_n_e', 5.4, -17.3, 1.8, 0.65],
    ['cov_s_w', -5.4, 17.3, 1.8, 0.65],
    ['cov_s_e', 5.4, 17.3, 1.8, 0.65],
    ['cov_w_n', -17.3, -5.4, 0.65, 1.8],
    ['cov_w_s', -17.3, 5.4, 0.65, 1.8],
    ['cov_e_n', 17.3, -5.4, 0.65, 1.8],
    ['cov_e_s', 17.3, 5.4, 0.65, 1.8],
    ['cov_lane_n', 0, -10.8, 2.4, 0.72],
    ['cov_lane_s', 0, 10.8, 2.4, 0.72],
    ['cov_lane_w', -10.8, 0, 0.72, 2.4],
    ['cov_lane_e', 10.8, 0, 0.72, 2.4],
  ];
  for (const [id, cx, cz, sx, sz] of midCovers) {
    b.addVaultCover(
      id,
      cx - sx * 0.5,
      0,
      cz - sz * 0.5,
      cx + sx * 0.5,
      1.12,
      cz + sz * 0.5,
      wallConcrete,
      sx > sz ? 'z' : 'x',
      'concrete',
    );
    b.addDeco(`${id}_cap`, cx - sx * 0.52, 1.06, cz - sz * 0.52, cx + sx * 0.52, 1.16, cz + sz * 0.52, steelDark);
  }

  // =========================================================================
  // 4. CENTRAL 2-LEVEL SKYLIGHT ATRIUM + CATWALK OVERLOOK + INCLINED RAMPS
  // =========================================================================
  addShippingContainer('atrium_center_box', -2.1, 0, -1.25, 2.1, 2.65, 1.25, containerAmber);
  b.addSolid('atrium_cov_n', -2.6, 0, -4.4, 0.8, 1.18, -3.7, wallConcrete, 'concrete', true);
  b.addDeco('atrium_cov_n_cap', -2.64, 1.12, -4.44, 0.84, 1.22, -3.66, hazardTrim);
  b.addSolid('atrium_cov_s', -0.8, 0, 3.7, 2.6, 1.18, 4.4, wallConcrete, 'concrete', true);
  b.addDeco('atrium_cov_s_cap', -0.84, 1.12, 3.66, 2.64, 1.22, 4.44, hazardTrim);

  // 2F Overlook Steel Catwalk (`y = 2.80m`) with FULL OPEN HEADROOM above West & East Staircases!
  const CAT_Y = 2.8;
  b.addSolid('catwalk_west_deck', -7.2, CAT_Y - 0.18, -7.2, -5.0, CAT_Y, -0.6, steelCatwalk, 'thin_metal', true);
  b.addSolid('catwalk_north_bridge', -5.0, CAT_Y - 0.18, -7.2, 5.0, CAT_Y, -5.2, steelCatwalk, 'thin_metal', true);
  b.addSolid('catwalk_east_deck', 5.0, CAT_Y - 0.18, 0.6, 7.2, CAT_Y, 7.2, steelCatwalk, 'thin_metal', true);
  b.addSolid('catwalk_south_bridge', -5.0, CAT_Y - 0.18, 5.2, 5.0, CAT_Y, 7.2, steelCatwalk, 'thin_metal', true);
  b.addSolid('catwalk_center_span', -1.2, CAT_Y - 0.18, -5.2, 1.2, CAT_Y, 5.2, steelCatwalk, 'thin_metal', true);

  // Catwalk support columns (grounded on atrium floor)
  for (const [px, pz, id] of [
    [-5.15, -5.35, 'nw'],
    [5.15, -5.35, 'ne'],
    [-5.15, 5.35, 'sw'],
    [5.15, 5.35, 'se'],
    [-1.15, -5.35, 'cn'],
    [1.15, 5.35, 'cs'],
  ] as const) {
    b.addSolid(`cat_col_${id}`, px - 0.18, 0, pz - 0.18, px + 0.18, CAT_Y - 0.18, pz + 0.18, steelDark, 'reinforced_steel', true);
  }

  // Chest-peek catwalk guardrails along overlook rims (open jump-down drops on sides!)
  b.addSolid('rail_n_w', -5.0, CAT_Y, -5.34, -1.6, CAT_Y + 0.94, -5.20, steelDark, 'thin_metal', false);
  b.addSolid('rail_n_e', 1.6, CAT_Y, -5.34, 4.8, CAT_Y + 0.94, -5.20, steelDark, 'thin_metal', false);
  b.addSolid('rail_s_w', -4.8, CAT_Y, 5.20, -1.6, CAT_Y + 0.94, 5.34, steelDark, 'thin_metal', false);
  b.addSolid('rail_s_e', 1.6, CAT_Y, 5.20, 5.0, CAT_Y + 0.94, 5.34, steelDark, 'thin_metal', false);
  b.addDeco('cat_glow_n', -4.8, CAT_Y - 0.22, -5.3, 4.8, CAT_Y - 0.16, -5.2, glowCyan);
  b.addDeco('cat_glow_s', -4.8, CAT_Y - 0.22, 5.2, 4.8, CAT_Y - 0.16, 5.3, glowAmber);

  // Twin Wide Inclined Steel Staircases climbing cleanly from 1F (`y=0`) -> 2F Catwalk (`y=2.8m`) with zero headroom block!
  b.addStaircase({
    name: 'atrium_stairs_west',
    x0: -7.0,
    z0: -0.6,
    x1: -5.15,
    z1: 4.8,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '-z',
    treadMat: steelCatwalk,
    railMat: steelDark,
    surface: 'thin_metal',
    railSides: 'max',
  });
  b.addStaircase({
    name: 'atrium_stairs_east',
    x0: 5.15,
    z0: -4.8,
    x1: 7.0,
    z1: 0.6,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '+z',
    treadMat: steelCatwalk,
    railMat: steelDark,
    surface: 'thin_metal',
    railSides: 'min',
  });

  // =========================================================================
  // 5. EDITED SKETCHFAB TACTICAL PROPS & DYNAMIC HAVOK CLUTTER (Batched!)
  // =========================================================================
  const staticCrates: Array<[number, number, number]> = [
    [-13.5, -13.5, 0.2],
    [-13.2, -11.5, 1.57],
    [13.5, -13.5, -0.3],
    [13.4, -11.2, 1.57],
    [-13.5, 13.5, 0.15],
    [-13.2, 11.3, 1.57],
    [13.5, 13.5, -0.25],
    [13.2, 11.4, 1.57],
    [-3.2, -0.6, 0.0],
    [3.2, 0.6, Math.PI],
  ];
  for (const [cx, cz, yaw] of staticCrates) {
    b.addStaticSketchfabProp('prop_crate', new Vector3(cx, 0, cz), yaw, 0.95);
  }

  // Tactical Jersey Barriers angled at high-speed loop corners
  b.addEditedJerseyBarrier('jb_nw', new Vector3(-17.4, 0, -11.8), 0.18, true);
  b.addEditedJerseyBarrier('jb_ne', new Vector3(17.4, 0, -11.8), -0.18, true);
  b.addEditedJerseyBarrier('jb_sw', new Vector3(-17.4, 0, 11.8), -0.18, true);
  b.addEditedJerseyBarrier('jb_se', new Vector3(17.4, 0, 11.8), 0.18, true);

  // Shootable pressurized fire extinguishers (rupture into CO2 smoke plumes during gunfights!)
  b.addClutter('kb_ext_nw', 'extinguisher', new Vector3(-8.4, 0, -14.2), 0);
  b.addClutter('kb_ext_ne', 'extinguisher', new Vector3(8.4, 0, -14.2), 0);
  b.addClutter('kb_ext_sw', 'extinguisher', new Vector3(-8.4, 0, 14.2), 0);
  b.addClutter('kb_ext_se', 'extinguisher', new Vector3(8.4, 0, 14.2), 0);
  b.addClutter('kb_ext_ctr_n', 'extinguisher', new Vector3(-2.5, 0, -1.6), 0);
  b.addClutter('kb_ext_ctr_s', 'extinguisher', new Vector3(2.5, 0, 1.6), 0);

  // Tactical security workbenches with shootable monitors in Cryo & Server Core
  b.addTacticalDeskOrTable('kb_desk_alpha', -13.4, 0, -9.2, 2.0, 0.85, 0.8, steelDark, wallConcrete, 'z');
  b.addClutter('kb_mon_alpha', 'monitor', new Vector3(-13.4, 0.85, -9.2), Math.PI * 0.5);
  b.addTacticalDeskOrTable('kb_desk_delta', 13.4, 0, 9.2, 2.0, 0.85, 0.8, steelDark, wallConcrete, 'z');
  b.addClutter('kb_mon_delta', 'monitor', new Vector3(13.4, 0.85, 9.2), -Math.PI * 0.5);

  // =========================================================================
  // 6. HIGH-CONTRAST CHIAROSCURO CLUSTERED LIGHTING (18 Practical Fixtures)
  // =========================================================================
  addIndustrialLight('kb_l_nw_1', -12.0, H - 0.18, -12.8, true, glowCyan, [0.62, 0.90, 1.0], 3.9, 17.5);
  addIndustrialLight('kb_l_nw_2', -17.4, H - 0.18, -12.0, false, glowCyan, [0.58, 0.88, 1.0], 3.5, 17.0);
  addIndustrialLight('kb_l_n_ring', -5.5, H - 0.18, -17.4, true, glowWhite, [0.90, 0.96, 1.0], 3.6, 17.5);

  addIndustrialLight('kb_l_ne_1', 12.0, H - 0.18, -12.8, true, glowAmber, [1.0, 0.76, 0.42], 4.2, 18.0);
  addIndustrialLight('kb_l_ne_2', 17.4, H - 0.18, -12.0, false, glowAmber, [1.0, 0.72, 0.38], 3.7, 17.0);
  addIndustrialLight('kb_l_n_ring_e', 5.5, H - 0.18, -17.4, true, glowAmber, [1.0, 0.82, 0.50], 3.6, 17.5);

  addIndustrialLight('kb_l_sw_1', -12.0, H - 0.18, 12.8, true, glowCrimson, [1.0, 0.50, 0.44], 3.9, 17.5);
  addIndustrialLight('kb_l_sw_2', -17.4, H - 0.18, 12.0, false, glowWhite, [0.92, 0.94, 1.0], 3.5, 17.0);
  addIndustrialLight('kb_l_s_ring_w', -5.5, H - 0.18, 17.4, true, glowCrimson, [1.0, 0.58, 0.48], 3.5, 17.5);

  addIndustrialLight('kb_l_se_1', 12.0, H - 0.18, 12.8, true, glowTeal, [0.48, 0.98, 0.86], 3.9, 17.5);
  addIndustrialLight('kb_l_se_2', 17.4, H - 0.18, 12.0, false, glowTeal, [0.54, 0.96, 0.88], 3.5, 17.0);
  addIndustrialLight('kb_l_s_ring_e', 5.5, H - 0.18, 17.4, true, glowWhite, [0.88, 0.96, 1.0], 3.6, 17.5);

  addIndustrialLight('kb_l_west_mid', -11.5, H - 0.18, 0.0, false, glowWhite, [0.90, 0.95, 1.0], 3.8, 17.5);
  addIndustrialLight('kb_l_east_mid', 11.5, H - 0.18, 0.0, false, glowAmber, [1.0, 0.85, 0.62], 3.8, 17.5);
  addIndustrialLight('kb_l_north_mid', 0.0, H - 0.18, -11.5, true, glowCyan, [0.80, 0.94, 1.0], 3.8, 17.5);
  addIndustrialLight('kb_l_south_mid', 0.0, H - 0.18, 11.5, true, glowWhite, [0.96, 0.90, 0.84], 3.8, 17.5);

  // Atrium skylight bounce pools illuminating the 2F catwalks, central amber container & staircases
  b.addRoomLight({
    id: 'kb_l_atrium_nw',
    position: new Vector3(-3.4, 5.4, -3.4),
    color: [0.88, 0.94, 1.0],
    intensity: 3.6,
    range: 19.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'kb_l_atrium_se',
    position: new Vector3(3.4, 5.4, 3.4),
    color: [1.0, 0.92, 0.80],
    intensity: 3.6,
    range: 19.0,
    shootableFixture: false,
  });

  // =========================================================================
  // 7. ACOUSTIC ROOMS, PORTALS & 16 CONTINUOUS-LOOP SPAWNS + 24 WAYPOINTS
  // =========================================================================
  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['kb_atrium_1f', 'CENTER ATRIUM', '1F', -7.4, 0, -7.4, 7.4, 2.75, 7.4],
    ['kb_catwalk_2f', 'ATRIUM CATWALK', '2F', -7.4, 2.75, -7.4, 7.4, 7.2, 7.4],
    ['kb_alpha', 'ALPHA CRYO', '1F', -15.4, 0, -15.4, -7.4, H, -7.4],
    ['kb_bravo', 'BRAVO FOUNDRY', '1F', 7.4, 0, -15.4, 15.4, H, -7.4],
    ['kb_charlie', 'CHARLIE ARMORY', '1F', -15.4, 0, 7.4, -7.4, H, 15.4],
    ['kb_delta', 'DELTA CORE', '1F', 7.4, 0, 7.4, 15.4, H, 15.4],
    ['kb_ring_n', 'NORTH LOOP', '1F', -19.6, 0, -19.6, 19.6, H, -15.4],
    ['kb_ring_s', 'SOUTH LOOP', '1F', -19.6, 0, 15.4, 19.6, H, 19.6],
    ['kb_ring_w', 'WEST LOOP', '1F', -19.6, 0, -15.4, -15.4, H, 15.4],
    ['kb_ring_e', 'EAST LOOP', '1F', 15.4, 0, -15.4, 19.6, H, 15.4],
    ['kb_lane_n', 'NORTH CORRIDOR', '1F', -7.4, 0, -15.4, 7.4, H, -7.4],
    ['kb_lane_s', 'SOUTH CORRIDOR', '1F', -7.4, 0, 7.4, 7.4, H, 15.4],
    ['kb_lane_w', 'WEST CORRIDOR', '1F', -15.4, 0, -7.4, -7.4, H, 7.4],
    ['kb_lane_e', 'EAST CORRIDOR', '1F', 7.4, 0, -7.4, 15.4, H, 7.4],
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

  // Open loop acoustic portals connecting all 14 continuous zones
  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['p_rn_nw', 'kb_ring_n', 'kb_ring_w', [-17.4, 1.5, -15.4]],
    ['p_rn_ne', 'kb_ring_n', 'kb_ring_e', [17.4, 1.5, -15.4]],
    ['p_rs_sw', 'kb_ring_s', 'kb_ring_w', [-17.4, 1.5, 15.4]],
    ['p_rs_se', 'kb_ring_s', 'kb_ring_e', [17.4, 1.5, 15.4]],
    ['p_rn_ln', 'kb_ring_n', 'kb_lane_n', [-4.0, 1.5, -15.4]],
    ['p_rs_ls', 'kb_ring_s', 'kb_lane_s', [4.0, 1.5, 15.4]],
    ['p_rw_lw', 'kb_ring_w', 'kb_lane_w', [-15.4, 1.5, -4.0]],
    ['p_re_le', 'kb_ring_e', 'kb_lane_e', [15.4, 1.5, 4.0]],
    ['p_ln_a', 'kb_lane_n', 'kb_alpha', [-7.4, 1.5, -13.2]],
    ['p_ln_b', 'kb_lane_n', 'kb_bravo', [7.4, 1.5, -9.5]],
    ['p_ls_c', 'kb_lane_s', 'kb_charlie', [-7.4, 1.5, 9.5]],
    ['p_ls_d', 'kb_lane_s', 'kb_delta', [7.4, 1.5, 13.2]],
    ['p_ln_ctr', 'kb_lane_n', 'kb_atrium_1f', [0, 1.5, -7.4]],
    ['p_ls_ctr', 'kb_lane_s', 'kb_atrium_1f', [0, 1.5, 7.4]],
    ['p_lw_ctr', 'kb_lane_w', 'kb_atrium_1f', [-7.4, 1.5, 0]],
    ['p_le_ctr', 'kb_lane_e', 'kb_atrium_1f', [7.4, 1.5, 0]],
    ['p_ctr_cat', 'kb_atrium_1f', 'kb_catwalk_2f', [0, 2.8, 0]],
  ];
  for (const [id, roomA, roomB, pos] of openPortals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  // 16 Widely Distributed Continuous-Loop Maze Spawns (8 attacker / 8 defender -> all 16 used for FFA!)
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'kb_sp_nw_ring', label: 'NORTH-WEST LOOP', team: 'attacker', position: new Vector3(-17.4, 0.02, -14.2), yawRad: Math.PI },
    { id: 'kb_sp_n_west', label: 'NORTH RING WEST', team: 'attacker', position: new Vector3(-8.2, 0.02, -17.4), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_w_north', label: 'WEST RING NORTH', team: 'attacker', position: new Vector3(-17.4, 0.02, -8.2), yawRad: Math.PI },
    { id: 'kb_sp_alpha', label: 'ALPHA CRYO', team: 'attacker', position: new Vector3(-13.2, 0.02, -13.2), yawRad: -Math.PI * 0.75 },
    { id: 'kb_sp_sw_ring', label: 'SOUTH-WEST LOOP', team: 'attacker', position: new Vector3(-17.4, 0.02, 14.2), yawRad: 0 },
    { id: 'kb_sp_charlie', label: 'CHARLIE ARMORY', team: 'attacker', position: new Vector3(-13.2, 0.02, 13.2), yawRad: -Math.PI * 0.25 },
    { id: 'kb_sp_w_lane', label: 'WEST CORRIDOR', team: 'attacker', position: new Vector3(-12.6, 0.02, -3.2), yawRad: -Math.PI * 0.5 },
    { id: 'kb_sp_n_lane', label: 'NORTH CORRIDOR', team: 'attacker', position: new Vector3(-3.8, 0.02, -12.6), yawRad: Math.PI },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'kb_sp_se_ring', label: 'SOUTH-EAST LOOP', team: 'defender', position: new Vector3(17.4, 0.02, 14.2), yawRad: 0 },
    { id: 'kb_sp_s_east', label: 'SOUTH RING EAST', team: 'defender', position: new Vector3(8.2, 0.02, 17.4), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_e_south', label: 'EAST RING SOUTH', team: 'defender', position: new Vector3(17.4, 0.02, 8.2), yawRad: 0 },
    { id: 'kb_sp_delta', label: 'DELTA CORE', team: 'defender', position: new Vector3(13.2, 0.02, 13.2), yawRad: Math.PI * 0.25 },
    { id: 'kb_sp_ne_ring', label: 'NORTH-EAST LOOP', team: 'defender', position: new Vector3(17.4, 0.02, -14.2), yawRad: Math.PI },
    { id: 'kb_sp_bravo', label: 'BRAVO FOUNDRY', team: 'defender', position: new Vector3(13.2, 0.02, -13.2), yawRad: Math.PI * 0.75 },
    { id: 'kb_sp_e_lane', label: 'EAST CORRIDOR', team: 'defender', position: new Vector3(12.6, 0.02, 3.2), yawRad: Math.PI * 0.5 },
    { id: 'kb_sp_s_lane', label: 'SOUTH CORRIDOR', team: 'defender', position: new Vector3(3.8, 0.02, 12.6), yawRad: 0 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.addSitePair({
    id: 'kb_core',
    label: 'Center Atrium & Flanking Loops',
    floorLabel: '1F',
    siteA: { callout: '1F · CENTER ATRIUM', floor: '1F', center: new Vector3(-3.8, 0, -2.2), radiusM: 3.4 },
    siteB: { callout: '1F · CENTER ATRIUM', floor: '1F', center: new Vector3(3.8, 0, 2.2), radiusM: 3.4 },
    defenderSpawns,
  }, false);

  // 24 Continuous Loop Patrol Waypoints so AI constantly runs the maze hunting enemies!
  const loopWaypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_rn_nw', '1F', 'roam', -17.4, 0, -14.0],
    ['wp_rn_midw', '1F', 'roam', -8.0, 0, -17.4],
    ['wp_rn_mide', '1F', 'roam', 8.0, 0, -17.4],
    ['wp_rn_ne', '1F', 'roam', 17.4, 0, -14.0],
    ['wp_re_midn', '1F', 'roam', 17.4, 0, -4.5],
    ['wp_re_mids', '1F', 'roam', 17.4, 0, 4.5],
    ['wp_rs_se', '1F', 'roam', 17.4, 0, 14.0],
    ['wp_rs_mide', '1F', 'roam', 8.0, 0, 17.4],
    ['wp_rs_midw', '1F', 'roam', -8.0, 0, 17.4],
    ['wp_rs_sw', '1F', 'roam', -17.4, 0, 14.0],
    ['wp_rw_mids', '1F', 'roam', -17.4, 0, 4.5],
    ['wp_rw_midn', '1F', 'roam', -17.4, 0, -4.5],
    ['wp_alpha_in', '1F', 'approach', -13.0, 0, -12.8],
    ['wp_bravo_in', '1F', 'approach', 13.0, 0, -12.8],
    ['wp_charlie_in', '1F', 'approach', -13.0, 0, 12.8],
    ['wp_delta_in', '1F', 'approach', 13.0, 0, 12.8],
    ['wp_lane_n', '1F', 'approach', 0.0, 0, -12.6],
    ['wp_lane_s', '1F', 'approach', 0.0, 0, 12.6],
    ['wp_lane_w', '1F', 'approach', -12.6, 0, 0.0],
    ['wp_lane_e', '1F', 'approach', 12.6, 0, 0.0],
    ['wp_atrium_nw', '1F', 'anchor', -3.6, 0, -2.8],
    ['wp_atrium_se', '1F', 'anchor', 3.6, 0, 2.8],
    ['wp_cat_n', '2F', 'roam', 0.0, CAT_Y, -6.2],
    ['wp_cat_s', '2F', 'roam', 0.0, CAT_Y, 6.2],
  ];
  for (const [id, floor, role, x, y, z] of loopWaypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  // Subtle floating dust motes catching sunlight inside the central atrium (1 merged mesh = 1 draw call!)
  const dustMat = new StandardMaterial('kb_dust_motes_mat', scene);
  dustMat.emissiveColor = new Color3(1.15, 1.05, 0.88);
  dustMat.diffuseColor = Color3.Black();
  dustMat.alpha = 0.34;
  dustMat.alphaMode = Constants.ALPHA_ADD;
  dustMat.disableLighting = true;
  b.registerMaterial(dustMat);
  for (let i = 0; i < 24; i++) {
    const dx = (((i * 73) % 120) / 120 - 0.5) * 11.5;
    const dy = 1.6 + (((i * 47) % 100) / 100) * 4.4;
    const dz = (((i * 97) % 120) / 120 - 0.5) * 11.5;
    const speck = MeshBuilder.CreateBox(`kb_mote_${i}`, { width: 0.032, height: 0.032, depth: 0.032 }, scene);
    speck.position.set(dx, dy, dz);
    speck.isPickable = false;
    b.addBucketMesh(speck, dustMat);
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(0, 1.5, 0),
    initialSitePairIndex,
  });
}
