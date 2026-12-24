import { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';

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

  // Grounded industrial concrete floor with restrained specular breakup (zero plastic ripple!)
  const floorConcrete = registerForged(
    'floor_wet_concrete',
    'wet_concrete_floor',
    { baseHex: '#46505e', accentHex: '#20262e', seed: 11, size: 512, normalStrength: 1.35, uvScale: 0.70 },
    false,
  );
  floorConcrete.roughness = 0.78;
  floorConcrete.specularIntensity = 0.34;
  // Atrium lighter sun-washed concrete pad
  const floorAtrium = registerForged(
    'floor_atrium',
    'wet_concrete_floor',
    { baseHex: '#5a6676', accentHex: '#2a323e', seed: 29, size: 512, normalStrength: 1.25, uvScale: 0.75 },
    false,
  );
  floorAtrium.roughness = 0.76;
  floorAtrium.specularIntensity = 0.36;
  // Brutalist formwork architectural concrete walls (casts crisp PCF shadows!)
  const wallConcrete = registerForged(
    'wall_formwork',
    'formwork_concrete',
    { baseHex: '#5e6978', accentHex: '#252d38', seed: 43, size: 512, normalStrength: 2.8, uvScale: 0.62 },
    true,
  );
  // Color-coded quadrant concrete architectural finishes (grounded military industrial concrete, never pastel!)
  const wallAlpha = registerForged(
    'wall_alpha_cryo',
    'formwork_concrete',
    { baseHex: '#3f566a', accentHex: '#182430', seed: 47, size: 512, normalStrength: 2.6, uvScale: 0.62 },
    true,
  );
  const wallCharlie = registerForged(
    'wall_charlie_armory',
    'formwork_concrete',
    { baseHex: '#634146', accentHex: '#28171a', seed: 53, size: 512, normalStrength: 2.6, uvScale: 0.62 },
    true,
  );
  const wallDelta = registerForged(
    'wall_delta_core',
    'formwork_concrete',
    { baseHex: '#375c59', accentHex: '#142625', seed: 59, size: 512, normalStrength: 2.6, uvScale: 0.62 },
    true,
  );
  // Weathered warm industrial masonry for Bravo Foundry
  const wallBrick = registerForged(
    'wall_brick',
    'tactical_brick',
    { baseHex: '#8c4e3c', accentHex: '#2e1f1b', seed: 61, size: 512, normalStrength: 3.1, uvScale: 0.85 },
    true,
  );
  // Heavy brushed dark gunmetal structural steel (columns, I-beams, baseboards, catwalk girders, trusses)
  const steelDark = registerForged(
    'steel_dark',
    'brushed_metal_trim',
    { baseHex: '#2e3846', accentHex: '#141920', seed: 73, size: 512, normalStrength: 0.65, uvScale: 0.9 },
    true,
  );
  // Matte dark architectural concrete cladding for the 15m atrium clerestory walls (zero crinkled foil!)
  const wallClerestory = registerForged(
    'wall_clerestory',
    'formwork_concrete',
    { baseHex: '#28313e', accentHex: '#141922', seed: 77, size: 512, normalStrength: 1.15, uvScale: 0.55 },
    false,
  );
  wallClerestory.roughness = 0.84;
  wallClerestory.specularIntensity = 0.24;
  // Fine 4cm industrial diamond-plate steel for 2F catwalk & inclined ramps (512px crisp!)
  const steelCatwalk = registerForged(
    'steel_diamond',
    'diamond_plate',
    { baseHex: '#495668', accentHex: '#1e252e', seed: 83, size: 512, normalStrength: 2.4, uvScale: 1.25 },
    true,
  );
  // Crisp 512px corrugated painted steel shipping-container finishes per quadrant
  const containerNavy = registerForged(
    'container_navy',
    'corrugated_steel',
    { baseHex: '#285a8f', accentHex: '#102640', seed: 101, size: 512, normalStrength: 3.2, uvScale: 1.15 },
    true,
  );
  const containerAmber = registerForged(
    'container_amber',
    'corrugated_steel',
    { baseHex: '#b8762e', accentHex: '#332518', seed: 113, size: 512, normalStrength: 3.2, uvScale: 1.15 },
    true,
  );
  containerAmber.metallic = 0.58;
  containerAmber.roughness = 0.44;
  const containerCrimson = registerForged(
    'container_crimson',
    'corrugated_steel',
    { baseHex: '#b23238', accentHex: '#3b1012', seed: 127, size: 512, normalStrength: 3.4, uvScale: 1.15 },
    true,
  );
  const containerTeal = registerForged(
    'container_teal',
    'corrugated_steel',
    { baseHex: '#1e827a', accentHex: '#0c3330', seed: 139, size: 512, normalStrength: 3.4, uvScale: 1.15 },
    true,
  );
  // Acoustic industrial slatted dark ceiling
  const ceilingDark = registerForged(
    'ceiling_baffle',
    'acoustic_ceiling',
    { baseHex: '#2b3442', accentHex: '#151a22', seed: 151, size: 256, normalStrength: 2.5, uvScale: 0.70 },
    true,
  );
  // Industrial caution chevron trim (matte painted floor/curb stencil — zero white specular glare!)
  const hazardTrim = registerForged(
    'hazard_trim',
    'hazard_stripe',
    { baseHex: '#e2a326', accentHex: '#1c2026', seed: 163, size: 256, normalStrength: 1.6, uvScale: 1.4 },
    false,
  );
  hazardTrim.roughness = 0.78;
  hazardTrim.specularIntensity = 0.22;

  // Painted matte floor wayfinding lane stripes per quadrant (instant spatial navigation!)
  const makeFloorBandMat = (name: string, hex: [number, number, number]): PBRMaterial => {
    const m = new PBRMaterial(`kb_band_${name}`, scene);
    m.albedoColor = new Color3(hex[0], hex[1], hex[2]);
    m.roughness = 0.62;
    m.metallic = 0.08;
    m.usePhysicalLightFalloff = false;
    b.registerMaterial(m);
    return m;
  };
  const bandCyan = makeFloorBandMat('cyan', [0.16, 0.68, 0.90]);
  const bandAmber = makeFloorBandMat('amber', [0.90, 0.56, 0.14]);
  const bandCrimson = makeFloorBandMat('crimson', [0.85, 0.22, 0.22]);
  const bandTeal = makeFloorBandMat('teal', [0.12, 0.78, 0.64]);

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
  const glowCyan = makeHdrGlowMat('cyan', 0.65, 2.25, 2.95);
  const glowWhite = makeHdrGlowMat('white', 2.20, 2.35, 2.60);
  const glowAmber = makeHdrGlowMat('amber', 2.90, 1.55, 0.42);
  const glowCrimson = makeHdrGlowMat('crimson', 2.90, 0.38, 0.30);
  const glowTeal = makeHdrGlowMat('teal', 0.35, 2.45, 1.90);
  // Restrained architectural LED cove accents for catwalk underside girders (zero white bloom blowout!)
  const catGlowCyan = makeHdrGlowMat('cat_cyan', 0.32, 1.18, 1.52);
  const catGlowAmber = makeHdrGlowMat('cat_amber', 1.48, 0.84, 0.22);

  // Crisp steel-blue industrial dawn skybox visible overhead through the central skylight truss
  b.addSkyBackdrop('#1b2a42', '#354d6d', '#5c738c');

  // Helper: architectural wall with automatic dark brushed-steel baseboard kickplate & top header beam!
  // Insets the long axis by 0.02m while padding thickness outward by 0.03m -> ZERO coplanar faces / ZERO Z-fighting!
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
    const thinX = dx < dz;
    const tx0 = thinX ? x0 - 0.028 : x0 + 0.022;
    const tx1 = thinX ? x1 + 0.028 : x1 - 0.022;
    const tz0 = thinX ? z0 + 0.022 : z0 - 0.028;
    const tz1 = thinX ? z1 - 0.022 : z1 + 0.028;
    // Heavy steel baseboard kickplate (eliminates raw wall-to-floor seams!)
    b.addDeco(`${name}_base`, tx0, y0, tz0, tx1, y0 + 0.34, tz1, steelDark);
    // Top structural header cap
    b.addDeco(`${name}_cap`, tx0, y1 - 0.24, tz0, tx1, y1, tz1, steelDark);
    // Optional recessed LED wayfinding rail framed inside a sleek dark steel channel (zero unframed neon tape!)
    if (accentGlow) {
      const chx0 = thinX ? x0 - 0.026 : x0 + 0.024;
      const chx1 = thinX ? x1 + 0.026 : x1 - 0.024;
      const chz0 = thinX ? z0 + 0.024 : z0 - 0.026;
      const chz1 = thinX ? z1 - 0.024 : z1 + 0.026;
      b.addDeco(`${name}_rail_ch`, chx0, y0 + 2.48, chz0, chx1, y0 + 2.68, chz1, steelDark);
      const rx0 = thinX ? x0 - 0.036 : x0 + 0.036;
      const rx1 = thinX ? x1 + 0.036 : x1 - 0.036;
      const rz0 = thinX ? z0 + 0.036 : z0 - 0.036;
      const rz1 = thinX ? z1 - 0.036 : z1 + 0.036;
      b.addDeco(`${name}_rail`, rx0, y0 + 2.54, rz0, rx1, y0 + 2.62, rz1, accentGlow);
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
    const panel = MeshBuilder.CreateBox(`kb_sign_mesh_${name}`, { width: 2.05, height: 0.74, depth: 0.05 }, scene);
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

  // Helper: full-height steel structural jamb column (eliminates any floating/unanchored ceiling header!)
  const addJambColumn = (name: string, cx: number, cz: number, height = 4.6): void => {
    b.addSolid(name, cx - 0.24, 0, cz - 0.24, cx + 0.24, height, cz + 0.24, steelDark, 'reinforced_steel', true);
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

  // Color-coded painted floor lane guide bands in each of the 4 outer rings + quadrant mouths!
  b.addDeco('fl_band_nw_1', -18.2, 0.006, -15.9, -7.6, 0.012, -15.55, bandCyan);
  b.addDeco('fl_band_nw_2', -15.9, 0.006, -15.9, -15.55, 0.012, -7.6, bandCyan);
  b.addDeco('fl_band_ne_1', 7.6, 0.006, -15.9, 18.2, 0.012, -15.55, bandAmber);
  b.addDeco('fl_band_ne_2', 15.55, 0.006, -15.9, 15.9, 0.012, -7.6, bandAmber);
  b.addDeco('fl_band_sw_1', -18.2, 0.006, 15.55, -7.6, 0.012, 15.9, bandCrimson);
  b.addDeco('fl_band_sw_2', -15.9, 0.006, 7.6, -15.55, 0.012, 15.9, bandCrimson);
  b.addDeco('fl_band_se_1', 7.6, 0.006, 15.55, 18.2, 0.012, 15.9, bandTeal);
  b.addDeco('fl_band_se_2', 15.55, 0.006, 7.6, 15.9, 0.012, 15.9, bandTeal);

  // Outer perimeter containment shell (`x = +-20`, `z = +-20`, height `7.2m`) split by sector palette!
  addFramedWall('perim_north_w', -20.4, 0, -20.4, 0.0, 7.2, -19.6, wallAlpha, glowCyan);
  addFramedWall('perim_north_e', 0.0, 0, -20.4, 20.4, 7.2, -19.6, wallBrick, glowAmber);
  addFramedWall('perim_south_w', -20.4, 0, 19.6, 0.0, 7.2, 20.4, wallCharlie, glowCrimson);
  addFramedWall('perim_south_e', 0.0, 0, 19.6, 20.4, 7.2, 20.4, wallDelta, glowTeal);
  addFramedWall('perim_west_n', -20.4, 0, -19.6, -19.6, 7.2, 0.0, wallAlpha, glowCyan);
  addFramedWall('perim_west_s', -20.4, 0, 0.0, -19.6, 7.2, 19.6, wallCharlie, glowCrimson);
  addFramedWall('perim_east_n', 19.6, 0, -19.6, 20.4, 7.2, 0.0, wallBrick, glowAmber);
  addFramedWall('perim_east_s', 19.6, 0, 0.0, 20.4, 7.2, 19.6, wallDelta, glowTeal);

  // Structural steel bulkhead pilasters at mid-perimeter sector color seams (eliminates abrupt mid-wall color snaps!)
  addJambColumn('perim_seam_n', 0, -19.65, 7.2);
  addJambColumn('perim_seam_s', 0, 19.65, 7.2);
  addJambColumn('perim_seam_w', -19.65, 0, 7.2);
  addJambColumn('perim_seam_e', 19.65, 0, 7.2);

  // Enclosed industrial roof slabs over the 4 outer maze rings (leaving Central Atrium `[-7.5, +7.5]` OPEN to twilight sky!)
  b.addSolid('roof_north', -20, H, -20, 20, H + 0.35, -7.5, ceilingDark, 'concrete', false);
  b.addSolid('roof_south', -20, H, 7.5, 20, H + 0.35, 20, ceilingDark, 'concrete', false);
  b.addSolid('roof_west', -20, H, -7.5, -7.5, H + 0.35, 7.5, ceilingDark, 'concrete', false);
  b.addSolid('roof_east', 7.5, H, -7.5, 20, H + 0.35, 7.5, ceilingDark, 'concrete', false);

  // Dramatic matte architectural concrete clerestory walls (`y = 4.6..7.2`) + Overhead Skylight Steel Roof Trusses!
  b.addSolid('atrium_clere_n', -7.8, H, -7.8, 7.8, 7.2, -7.4, wallClerestory, 'concrete', false);
  b.addSolid('atrium_clere_s', -7.8, H, 7.4, 7.8, 7.2, 7.8, wallClerestory, 'concrete', false);
  b.addSolid('atrium_clere_w', -7.8, H, -7.4, -7.4, 7.2, 7.4, wallClerestory, 'concrete', false);
  b.addSolid('atrium_clere_e', 7.4, H, -7.4, 7.8, 7.2, 7.4, wallClerestory, 'concrete', false);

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
  // Every ceiling header is structurally anchored by grounded steel jamb columns on BOTH ends!
  // =========================================================================

  // --- NW QUADRANT: ALPHA // CRYO BAY (Cool Cyan LEDs + Navy Steel + Glass Lab) ---
  addFramedWall('nw_outer_n', -15.4, 0, -15.4, -10.4, H, -14.8, wallAlpha, glowCyan);
  addFramedWall('nw_outer_w', -15.4, 0, -14.8, -14.8, H, -10.4, wallAlpha, glowCyan);
  addShippingContainer('nw_cryo_container', -11.8, 0, -11.8, -8.4, 2.75, -9.8, containerNavy);
  addFramedWall('nw_atrium_e', -7.8, 0, -14.8, -7.2, H, -11.4, wallAlpha, glowCyan);
  b.addGlassPartition({
    id: 'kb_glass_alpha',
    position: new Vector3(-7.5, 1.55, -9.5),
    width: 3.4,
    height: 2.3,
    yawRad: Math.PI * 0.5,
  });
  b.addSolid('nw_glass_header', -7.8, 2.72, -11.4, -7.2, H, -7.5, steelDark, 'reinforced_steel', false);
  b.addSolid('nw_glass_sill', -7.8, 0, -11.4, -7.2, 0.42, -7.5, steelDark, 'concrete', true);
  addJambColumn('nw_glass_col_s', -7.5, -7.5, H);
  b.addSoftWall({
    id: 'kb_soft_alpha_sw',
    position: new Vector3(-11.4, 0, -7.5),
    width: 3.0,
    height: 3.0,
    yawRad: 0,
  });
  b.addSolid('nw_soft_hdr', -12.9, 3.0, -7.75, -9.75, H, -7.25, steelDark, 'reinforced_steel', false);
  addJambColumn('nw_soft_col_e', -9.75, -7.5, H);
  addFramedWall('nw_soft_flank_w', -15.2, 0, -7.8, -12.9, H, -7.2, wallAlpha, glowCyan);
  addSectorSign('alpha_main', -13.45, 3.08, -14.74, 0, 'SECTOR A // CRYO', 'LOOP NORTH  <-->  ATRIUM', '#38bdf8');
  addSectorSign('alpha_outer', -14.74, 3.25, -12.6, Math.PI * 0.5, 'ALPHA RING', 'PERIMETER LOOP', '#38bdf8');

  // --- NE QUADRANT: BRAVO // FOUNDRY (Warm Amber Sodium + Brick + Ochre Container) ---
  addFramedWall('ne_outer_n', 10.4, 0, -15.4, 15.4, H, -14.8, wallBrick, glowAmber);
  addFramedWall('ne_outer_e', 14.8, 0, -14.8, 15.4, H, -10.4, wallBrick, glowAmber);
  addShippingContainer('ne_foundry_container', 8.4, 0, -12.0, 11.8, 2.75, -9.8, containerAmber);
  addFramedWall('ne_atrium_w', 7.2, 0, -14.8, 7.8, H, -11.4, wallBrick, glowAmber);
  b.addSolid('ne_portal_hdr', 7.2, 3.1, -11.4, 7.8, H, -7.5, steelDark, 'reinforced_steel', false);
  addJambColumn('ne_portal_col_s', 7.5, -7.5, H);
  b.addSoftWall({
    id: 'kb_soft_bravo_se',
    position: new Vector3(11.4, 0, -7.5),
    width: 3.0,
    height: 3.0,
    yawRad: 0,
  });
  b.addSolid('ne_soft_hdr', 9.75, 3.0, -7.75, 12.9, H, -7.25, steelDark, 'reinforced_steel', false);
  addJambColumn('ne_soft_col_w', 9.75, -7.5, H);
  addFramedWall('ne_soft_flank_e', 12.9, 0, -7.8, 15.2, H, -7.2, wallBrick, glowAmber);
  addSectorSign('bravo_main', 13.45, 3.08, -14.74, 0, 'SECTOR B // FOUNDRY', 'EAST LOOP  <-->  ATRIUM', '#f59e0b');
  addSectorSign('bravo_outer', 14.74, 3.25, -12.6, -Math.PI * 0.5, 'BRAVO RING', 'PERIMETER LOOP', '#f59e0b');

  // --- SW QUADRANT: CHARLIE // ARMORY (Crimson Emergency Strobes + Red Container + Soft Breach) ---
  addFramedWall('sw_outer_s', -15.4, 0, 14.8, -10.4, H, 15.4, wallCharlie, glowCrimson);
  addFramedWall('sw_outer_w', -15.4, 0, 10.4, -14.8, H, 14.8, wallCharlie, glowCrimson);
  addShippingContainer('sw_armory_container', -11.8, 0, 9.8, -8.4, 2.75, 11.8, containerCrimson);
  addFramedWall('sw_atrium_e', -7.8, 0, 11.4, -7.2, H, 14.8, wallCharlie, glowCrimson);
  b.addSolid('sw_portal_hdr', -7.8, 3.1, 7.5, -7.2, H, 11.4, steelDark, 'reinforced_steel', false);
  addJambColumn('sw_portal_col_n', -7.5, 7.5, H);
  b.addSoftWall({
    id: 'kb_soft_charlie_nw',
    position: new Vector3(-11.4, 0, 7.5),
    width: 3.0,
    height: 3.0,
    yawRad: 0,
  });
  b.addSolid('sw_soft_hdr', -12.9, 3.0, 7.25, -9.75, H, 7.75, steelDark, 'reinforced_steel', false);
  addJambColumn('sw_soft_col_e', -9.75, 7.5, H);
  addFramedWall('sw_soft_flank_w', -15.2, 0, 7.2, -12.9, H, 7.8, wallCharlie, glowCrimson);
  addSectorSign('charlie_main', -13.45, 3.08, 14.74, Math.PI, 'SECTOR C // ARMORY', 'WEST LOOP  <-->  ATRIUM', '#ef4444');

  // --- SE QUADRANT: DELTA // SERVER CORE (Teal LEDs + Server Bays + Glass Observation) ---
  addFramedWall('se_outer_s', 10.4, 0, 14.8, 15.4, H, 15.4, wallDelta, glowTeal);
  addFramedWall('se_outer_e', 14.8, 0, 10.4, 15.4, H, 14.8, wallDelta, glowTeal);
  addShippingContainer('se_server_container', 8.4, 0, 9.8, 11.8, 2.75, 12.0, containerTeal);
  addFramedWall('se_atrium_w', 7.2, 0, 11.4, 7.8, H, 14.8, wallDelta, glowTeal);
  b.addGlassPartition({
    id: 'kb_glass_delta',
    position: new Vector3(7.5, 1.55, 9.5),
    width: 3.4,
    height: 2.3,
    yawRad: Math.PI * 0.5,
  });
  b.addSolid('se_glass_header', 7.2, 2.72, 7.5, 7.8, H, 11.4, steelDark, 'reinforced_steel', false);
  b.addSolid('se_glass_sill', 7.2, 0, 7.5, 7.8, 0.42, 11.4, steelDark, 'concrete', true);
  addJambColumn('se_glass_col_n', 7.5, 7.5, H);
  b.addSoftWall({
    id: 'kb_soft_delta_ne',
    position: new Vector3(11.4, 0, 7.5),
    width: 3.0,
    height: 3.0,
    yawRad: 0,
  });
  b.addSolid('se_soft_hdr', 9.75, 3.0, 7.25, 12.9, H, 7.75, steelDark, 'reinforced_steel', false);
  addJambColumn('se_soft_col_w', 9.75, 7.5, H);
  addFramedWall('se_soft_flank_e', 12.9, 0, 7.2, 15.2, H, 7.8, wallDelta, glowTeal);
  addSectorSign('delta_main', 13.45, 3.08, 14.74, Math.PI, 'SECTOR D // CORE', 'SOUTH LOOP  <-->  ATRIUM', '#14b8a6');

  // --- CARDINAL LANE SIGHTLINE BREAKERS (Shearable 3D Voxel Reinforced Concrete with exposed steel rebar!) ---
  b.addDestructibleConcrete({
    id: 'baffle_north_mid',
    x0: -1.8,
    y0: 0,
    z0: -15.6,
    x1: 1.8,
    y1: 3.1,
    z1: -14.6,
    material: wallConcrete,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleConcrete({
    id: 'baffle_south_mid',
    x0: -1.8,
    y0: 0,
    z0: 14.6,
    x1: 1.8,
    y1: 3.1,
    z1: 15.6,
    material: wallConcrete,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleConcrete({
    id: 'baffle_west_mid',
    x0: -15.6,
    y0: 0,
    z0: -1.8,
    x1: -14.6,
    y1: 3.1,
    z1: 1.8,
    material: wallConcrete,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleConcrete({
    id: 'baffle_east_mid',
    x0: 14.6,
    y0: 0,
    z0: -1.8,
    x1: 15.6,
    y1: 3.1,
    z1: 1.8,
    material: wallConcrete,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });

  // Corner reinforced concrete cover pillars in Outer Ring — sustained fire shears off edges & exposes steel rebar!
  for (const [cx, cz, tag] of [
    [-17.5, -17.5, 'nw'],
    [17.5, -17.5, 'ne'],
    [-17.5, 17.5, 'sw'],
    [17.5, 17.5, 'se'],
  ] as const) {
    b.addDestructibleConcrete({
      id: `corner_pillar_${tag}`,
      x0: cx - 0.45,
      y0: 0,
      z0: cz - 0.45,
      x1: cx + 0.45,
      y1: H,
      z1: cz + 0.45,
      material: wallConcrete,
      voxelSizeM: 0.22,
      voxelHp: 95,
      solidTopAnchorFromY: 3.7,
      includeRebar: true,
      castShadow: true,
    });
    // Floor-level hazard curb collar (never floats even if pillar mid-section is sheared away!)
    b.addDeco(`corner_curb_${tag}`, cx - 0.50, 0.0, cz - 0.50, cx + 0.50, 0.09, cz + 0.50, hazardTrim);
  }

  // Mid-lane tactical waist-high cover blocks (outer ring static + 4 inner cardinal lane barriers shearable voxel concrete!)
  const midCovers: Array<[string, number, number, number, number, boolean]> = [
    ['cov_n_w', -5.4, -17.3, 1.8, 0.65, false],
    ['cov_n_e', 5.4, -17.3, 1.8, 0.65, false],
    ['cov_s_w', -5.4, 17.3, 1.8, 0.65, false],
    ['cov_s_e', 5.4, 17.3, 1.8, 0.65, false],
    ['cov_w_n', -17.3, -5.4, 0.65, 1.8, false],
    ['cov_w_s', -17.3, 5.4, 0.65, 1.8, false],
    ['cov_e_n', 17.3, -5.4, 0.65, 1.8, false],
    ['cov_e_s', 17.3, 5.4, 0.65, 1.8, false],
    ['cov_lane_n', 0, -10.8, 2.4, 0.72, true],
    ['cov_lane_s', 0, 10.8, 2.4, 0.72, true],
    ['cov_lane_w', -10.8, 0, 0.72, 2.4, true],
    ['cov_lane_e', 10.8, 0, 0.72, 2.4, true],
  ];
  for (const [id, cx, cz, sx, sz, destructible] of midCovers) {
    if (destructible) {
      b.addDestructibleConcrete({
        id,
        x0: cx - sx * 0.5,
        y0: 0,
        z0: cz - sz * 0.5,
        x1: cx + sx * 0.5,
        y1: 1.12,
        z1: cz + sz * 0.5,
        material: wallConcrete,
        voxelSizeM: 0.20,
        voxelHp: 90,
        includeRebar: true,
        castShadow: true,
        vaultAxis: sx > sz ? 'z' : 'x',
      });
    } else {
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
  }

  // =========================================================================
  // 4. CENTRAL 2-LEVEL SKYLIGHT ATRIUM + CATWALK OVERLOOK + INCLINED RAMPS
  // =========================================================================
  // Height 2.15m leaves a crisp 45cm structural daylight gap cleanly below the 2F center bridge (`y = 2.62..2.80m`)!
  addShippingContainer('atrium_center_box', -2.1, 0, -1.25, 2.1, 2.15, 1.25, containerAmber);
  b.addDestructibleConcrete({
    id: 'atrium_cov_n',
    x0: -2.6,
    y0: 0,
    z0: -4.4,
    x1: 0.8,
    y1: 1.18,
    z1: -3.7,
    material: wallConcrete,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'z',
  });
  b.addDestructibleConcrete({
    id: 'atrium_cov_s',
    x0: -0.8,
    y0: 0,
    z0: 3.7,
    x1: 2.6,
    y1: 1.18,
    z1: 4.4,
    material: wallConcrete,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'z',
  });

  // 2F Overlook Steel Catwalk (`y = 2.80m`) with dark gunmetal undersides, C-channel side fascias & top-only diamond plate!
  const CAT_Y = 2.8;
  const addCatwalkDeck = (name: string, x0: number, z0: number, x1: number, z1: number): void => {
    // Structural dark-steel underside soffit (`CAT_Y - 0.20 .. CAT_Y - 0.025`) — ZERO upside-down diamond-plate ceilings!
    b.addSolid(name, x0, CAT_Y - 0.20, z0, x1, CAT_Y - 0.025, z1, steelDark, 'thin_metal', true);
    // Crisp top walking diamond-plate grating (`CAT_Y - 0.025 .. CAT_Y`, flush at exact 2.80m walk elevation)
    b.addSolid(`${name}_tread`, x0, CAT_Y - 0.025, z0, x1, CAT_Y, z1, steelCatwalk, 'thin_metal', true);
  };
  addCatwalkDeck('catwalk_west_deck', -7.2, -7.2, -5.0, -0.6);
  addCatwalkDeck('catwalk_north_bridge', -5.0, -7.2, 5.0, -5.2);
  addCatwalkDeck('catwalk_east_deck', 5.0, 0.6, 7.2, 7.2);
  addCatwalkDeck('catwalk_south_bridge', -5.0, 5.2, 5.0, 7.2);
  addCatwalkDeck('catwalk_center_span', -1.2, -5.2, 1.2, 5.2);

  // Dark structural steel C-channel side fascia beams covering EVERY exposed catwalk drop edge (zero bright silver sides!)
  const addFasciaX = (id: string, x0: number, x1: number, zEdge: number): void => {
    b.addDeco(id, x0, CAT_Y - 0.23, zEdge - 0.045, x1, CAT_Y + 0.035, zEdge + 0.045, steelDark);
  };
  const addFasciaZ = (id: string, xEdge: number, z0: number, z1: number): void => {
    b.addDeco(id, xEdge - 0.045, CAT_Y - 0.23, z0, xEdge + 0.045, CAT_Y + 0.035, z1, steelDark);
  };
  addFasciaX('cat_fas_n_w', -5.04, -1.22, -5.20);
  addFasciaX('cat_fas_n_e', 1.22, 5.04, -5.20);
  addFasciaX('cat_fas_s_w', -5.04, -1.22, 5.20);
  addFasciaX('cat_fas_s_e', 1.22, 5.04, 5.20);
  addFasciaZ('cat_fas_w_deck_e', -5.00, -5.24, -0.58);
  addFasciaZ('cat_fas_e_deck_w', 5.00, 0.58, 5.24);
  addFasciaZ('cat_fas_n_end_e', 5.00, -7.20, -5.18);
  addFasciaZ('cat_fas_s_end_w', -5.00, 5.18, 7.20);
  addFasciaZ('cat_fas_span_w', -1.20, -5.22, 5.22);
  addFasciaZ('cat_fas_span_e', 1.20, -5.22, 5.22);
  // Underside I-beam steel girders along the center catwalk bridge
  b.addDeco('cat_span_girder_w', -1.16, CAT_Y - 0.32, -5.18, -1.00, CAT_Y - 0.20, 5.18, steelDark);
  b.addDeco('cat_span_girder_e', 1.00, CAT_Y - 0.32, -5.18, 1.16, CAT_Y - 0.20, 5.18, steelDark);

  // Catwalk support columns (grounded on atrium floor)
  for (const [px, pz, id] of [
    [-5.15, -5.35, 'nw'],
    [5.15, -5.35, 'ne'],
    [-5.15, 5.35, 'sw'],
    [5.15, 5.35, 'se'],
    [-1.15, -5.35, 'cn'],
    [1.15, 5.35, 'cs'],
  ] as const) {
    b.addSolid(`cat_col_${id}`, px - 0.18, 0, pz - 0.18, px + 0.18, CAT_Y - 0.20, pz + 0.18, steelDark, 'reinforced_steel', true);
  }

  // Open-bar industrial structural steel railings along ALL exposed 2F overlook & stairwell edges!
  const addOpenCatwalkRailingX = (id: string, x0: number, x1: number, zMid: number): void => {
    b.addSolid(`${id}_top`, x0, CAT_Y + 0.88, zMid - 0.04, x1, CAT_Y + 0.96, zMid + 0.04, steelDark, 'thin_metal', false);
    b.addDeco(`${id}_mid`, x0, CAT_Y + 0.46, zMid - 0.03, x1, CAT_Y + 0.52, zMid + 0.03, steelDark);
    b.addDeco(`${id}_toe`, x0, CAT_Y + 0.02, zMid - 0.04, x1, CAT_Y + 0.14, zMid + 0.04, steelDark);
    const posts = Math.max(2, Math.round(Math.abs(x1 - x0) / 1.1));
    for (let i = 0; i <= posts; i++) {
      const px = x0 + (x1 - x0) * (i / posts);
      b.addDeco(`${id}_p${i}`, px - 0.035, CAT_Y, zMid - 0.035, px + 0.035, CAT_Y + 0.96, zMid + 0.035, steelDark);
    }
  };
  const addOpenCatwalkRailingZ = (id: string, xMid: number, z0: number, z1: number): void => {
    b.addSolid(`${id}_top`, xMid - 0.04, CAT_Y + 0.88, z0, xMid + 0.04, CAT_Y + 0.96, z1, steelDark, 'thin_metal', false);
    b.addDeco(`${id}_mid`, xMid - 0.03, CAT_Y + 0.46, z0, xMid + 0.03, CAT_Y + 0.52, z1, steelDark);
    b.addDeco(`${id}_toe`, xMid - 0.04, CAT_Y + 0.02, z0, xMid + 0.04, CAT_Y + 0.14, z1, steelDark);
    const posts = Math.max(2, Math.round(Math.abs(z1 - z0) / 1.1));
    for (let i = 0; i <= posts; i++) {
      const pz = z0 + (z1 - z0) * (i / posts);
      b.addDeco(`${id}_p${i}`, xMid - 0.035, CAT_Y, pz - 0.035, xMid + 0.035, CAT_Y + 0.96, pz + 0.035, steelDark);
    }
  };
  // North & South main bridge railings
  addOpenCatwalkRailingX('rail_n_w', -5.0, -1.35, -5.24);
  addOpenCatwalkRailingX('rail_n_e', 1.35, 4.96, -5.24);
  addOpenCatwalkRailingX('rail_s_w', -4.96, -1.35, 5.24);
  addOpenCatwalkRailingX('rail_s_e', 1.35, 5.0, 5.24);
  // West & East deck inner overlook edges + NE/SW stairwell guard rails
  addOpenCatwalkRailingZ('rail_w_deck_e', -5.04, -5.24, -0.64);
  addOpenCatwalkRailingZ('rail_e_deck_w', 5.04, 0.64, 5.24);
  addOpenCatwalkRailingZ('rail_n_end_e', 4.96, -7.14, -5.24);
  addOpenCatwalkRailingZ('rail_s_end_w', -4.96, 5.24, 7.14);
  // Center bridge side guard rails (leaving 1.4m tactical drop-down openings at north/south ends!)
  addOpenCatwalkRailingZ('rail_span_w', -1.18, -3.75, 3.75);
  addOpenCatwalkRailingZ('rail_span_e', 1.18, -3.75, 3.75);

  // Subtle recessed underside LED cove strips (zero blown-out bloom hotspots!)
  b.addDeco('cat_glow_n', -4.8, CAT_Y - 0.25, -5.24, 4.8, CAT_Y - 0.21, -5.16, catGlowCyan);
  b.addDeco('cat_glow_s', -4.8, CAT_Y - 0.25, 5.16, 4.8, CAT_Y - 0.21, 5.24, catGlowAmber);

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
  // 5. EDITED SKETCHFAB TACTICAL PROPS & SECTOR-09 BLAST BARRIERS (ZERO NYPD GRAFFITI!)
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
    // Tucked snugly flush against atrium_center_box ends (zero loose props stranded mid-floor!)
    [-2.58, -0.35, 0.06],
    [2.58, 0.35, Math.PI + 0.06],
  ];
  for (const [cx, cz, yaw] of staticCrates) {
    b.addStaticSketchfabProp('prop_crate', new Vector3(cx, 0, cz), yaw, 0.95);
  }

  // SECTOR-09 Industrial Concrete & Steel Blast Barriers at outer-ring loop corners (fits sci-fi industrial art direction!)
  for (const [tag, cx, cz] of [
    ['nw', -17.4, -11.8],
    ['ne', 17.4, -11.8],
    ['sw', -17.4, 11.8],
    ['se', 17.4, 11.8],
  ] as const) {
    b.addVaultCover(`sec09_bar_${tag}`, cx - 1.1, 0, cz - 0.36, cx + 1.1, 1.06, cz + 0.36, steelDark, 'z', 'concrete');
    b.addDeco(`sec09_bar_haz_${tag}`, cx - 1.12, 0.84, cz - 0.39, cx + 1.12, 1.02, cz + 0.39, hazardTrim);
    b.addDeco(`sec09_bar_base_${tag}`, cx - 1.18, 0, cz - 0.44, cx + 1.18, 0.18, cz + 0.44, wallConcrete);
  }

  // Grounded pressurized fire extinguishers flush against cover walls & container corners (rupture into CO2 smoke!)
  for (const [id, ex, ez] of [
    ['kb_ext_nw', -8.4, -14.2],
    ['kb_ext_ne', 8.4, -14.2],
    ['kb_ext_sw', -8.4, 14.2],
    ['kb_ext_se', 8.4, 14.2],
    ['kb_ext_ctr_n', -2.32, -1.06],
    ['kb_ext_ctr_s', 2.32, 1.06],
  ] as const) {
    b.addClutter(id, 'extinguisher', new Vector3(ex, 0, ez), 0);
  }

  // Tactical security workbenches (exact 2.0m x 0.8m min/max bounds!) with shootable monitors in Cryo & Server Core
  b.addTacticalDeskOrTable('kb_desk_alpha', -14.4, 0, -9.6, -12.4, 0.85, -8.8, steelDark, wallConcrete, 'z');
  b.addClutter('kb_mon_alpha', 'monitor', new Vector3(-13.4, 0.85, -9.2), Math.PI * 0.5);
  b.addTacticalDeskOrTable('kb_desk_delta', 12.4, 0, 8.8, 14.4, 0.85, 9.6, steelDark, wallConcrete, 'z');
  b.addClutter('kb_mon_delta', 'monitor', new Vector3(13.4, 0.85, 9.2), -Math.PI * 0.5);

  // =========================================================================
  // 6. HIGH-CONTRAST 4-WING COLOR-CODED CLUSTERED LIGHTING (18 Practical Fixtures)
  // =========================================================================
  addIndustrialLight('kb_l_nw_1', -12.0, H - 0.18, -12.8, true, glowCyan, [0.28, 0.84, 1.0], 4.8, 18.0);
  addIndustrialLight('kb_l_nw_2', -17.4, H - 0.18, -12.0, false, glowCyan, [0.24, 0.80, 1.0], 4.4, 17.5);
  addIndustrialLight('kb_l_n_ring', -5.5, H - 0.18, -17.4, true, glowCyan, [0.42, 0.88, 1.0], 4.2, 17.5);

  addIndustrialLight('kb_l_ne_1', 12.0, H - 0.18, -12.8, true, glowAmber, [1.0, 0.64, 0.22], 5.0, 18.5);
  addIndustrialLight('kb_l_ne_2', 17.4, H - 0.18, -12.0, false, glowAmber, [1.0, 0.60, 0.20], 4.5, 17.5);
  addIndustrialLight('kb_l_n_ring_e', 5.5, H - 0.18, -17.4, true, glowAmber, [1.0, 0.70, 0.30], 4.2, 17.5);

  addIndustrialLight('kb_l_sw_1', -12.0, H - 0.18, 12.8, true, glowCrimson, [1.0, 0.32, 0.26], 4.8, 18.0);
  addIndustrialLight('kb_l_sw_2', -17.4, H - 0.18, 12.0, false, glowCrimson, [1.0, 0.38, 0.32], 4.4, 17.5);
  addIndustrialLight('kb_l_s_ring_w', -5.5, H - 0.18, 17.4, true, glowCrimson, [1.0, 0.42, 0.34], 4.2, 17.5);

  addIndustrialLight('kb_l_se_1', 12.0, H - 0.18, 12.8, true, glowTeal, [0.18, 0.96, 0.78], 4.8, 18.0);
  addIndustrialLight('kb_l_se_2', 17.4, H - 0.18, 12.0, false, glowTeal, [0.24, 0.94, 0.80], 4.4, 17.5);
  addIndustrialLight('kb_l_s_ring_e', 5.5, H - 0.18, 17.4, true, glowTeal, [0.34, 0.95, 0.84], 4.2, 17.5);

  addIndustrialLight('kb_l_west_mid', -11.5, H - 0.18, 0.0, false, glowWhite, [0.82, 0.92, 1.0], 3.8, 17.0);
  addIndustrialLight('kb_l_east_mid', 11.5, H - 0.18, 0.0, false, glowAmber, [1.0, 0.80, 0.50], 3.8, 17.0);
  addIndustrialLight('kb_l_north_mid', 0.0, H - 0.18, -11.5, true, glowCyan, [0.70, 0.92, 1.0], 3.8, 17.0);
  addIndustrialLight('kb_l_south_mid', 0.0, H - 0.18, 11.5, true, glowWhite, [0.96, 0.86, 0.76], 3.8, 17.0);

  // Atrium skylight bounce pools illuminating the 2F catwalks, central amber container & staircases
  b.addRoomLight({
    id: 'kb_l_atrium_nw',
    position: new Vector3(-3.4, 5.4, -3.4),
    color: [0.84, 0.93, 1.0],
    intensity: 3.6,
    range: 19.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'kb_l_atrium_se',
    position: new Vector3(3.4, 5.4, 3.4),
    color: [1.0, 0.90, 0.74],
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

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(0, 1.5, 0),
    initialSitePairIndex,
  });
}
