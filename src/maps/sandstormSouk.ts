import { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import {
  createWallStencilSignFaceUV,
  createWallStencilSignMaterial,
  forgeMultiChannelPbrMaterial,
} from '../engine/pbrMaterialForge';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * MIRAGE // DESERT COMPOUND (`sandstorm_souk`) — 50m x 50m Golden-Hour Sandstone Citadel & Shaded Souk
 *
 * Inspired by Counter-Strike Mirage, R6S Border, and COD Crash with ZERO dead ends:
 * - Full 360-degree Sunlit Outer Perimeter Ring (`|x| in [20.25, 24.7]`, `|z| in [20.25, 24.7]`)
 *   framed by crenellated desert sandstone battlements & 4 corner citadel watchtowers.
 * - Sunlit Central Fountain Plaza (`[-8.4, +8.4]`): Carved marble & antique-bronze multi-tier
 *   fountain landmark at `(0, 0, 0)` flanked by 4 diagonal vaultable burlap sandbag bunker arcs
 *   and surrounded by a 1F vaulted sandstone cloister arcade.
 * - Full 360-degree 2F Parapet Terrace Loop (`y = 3.20m`) framing the Fountain Plaza with
 *   crenellated battlements, 4 shearable 3D voxel concrete parapet sections, twin rooftop
 *   sandbag overlooks, tactical drop-down gaps, and 2 wide stone staircases on East & West flanks.
 * - 4 Interconnected Sandstone Bazaar Quadrants (each with 3 wide open archways + breachable
 *   soft-wall shortcut + wooden plank barricade doorway — ZERO dead ends!):
 *     NW: CARPET SOUK       (cedar pergola shade rafters, woven bazaar awnings/rugs, supply crates)
 *     NE: CHECKPOINT YARD   (sunlit cargo container, fortified sandbags, fuel drums, jersey barriers)
 *     SW: OLD MOSQUE ARCADE (4 shearable sandstone colonnade pillars, sunlit oculus, brass lanterns)
 *     SE: SUPPLY BAZAAR     (rotated cargo container, stacked wooden pallets, fuel drums, flanking yard)
 *
 * Performance & Visual Craft:
 * - Strictly 8 static merged architectural PBR/emissive material buckets (<= 8 -> live draw calls <= 145).
 * - All Sketchfab props Thin-Instanced & grounded flush at `y = 0.0` or `y = 3.2`.
 * - Every trim/baseboard/cornice inset by >= 0.03m on wall ends & proud by 0.03m on faces (zero Z-fighting).
 */
export function buildSandstormSoukMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'sandstorm_souk', assetRegistry);

  // Subtle warm golden-hour desert dust haze preserving razor-crisp silhouette contrast at 40m
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0042;
  scene.fogColor = new Color3(0.84, 0.72, 0.56);

  // =========================================================================
  // 1. GOLDEN-HOUR DESERT MATERIAL PALETTE (EXACTLY 8 STATIC VISUAL BUCKETS!)
  // =========================================================================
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

  // Bucket 1: Sunlit warm desert sandstone cobblestone & courtyard pavers (matte, zero wet plastic glare!)
  const sandstoneFloor = registerForged(
    'sandstone_floor',
    'wet_concrete_floor',
    { baseHex: '#c7aa82', accentHex: '#7d6346', seed: 19, size: 512, normalStrength: 1.55, uvScale: 0.72 },
    false,
  );
  sandstoneFloor.roughness = 0.88;
  sandstoneFloor.specularIntensity = 0.20;
  sandstoneFloor.metallic = 0.02;

  // Bucket 2: Sun-baked pale desert stucco & plaster fortress walls (high readability backdrop for operators!)
  const sandstoneStucco = registerForged(
    'sandstone_stucco',
    'formwork_concrete',
    { baseHex: '#dec6a2', accentHex: '#947855', seed: 37, size: 512, normalStrength: 2.1, uvScale: 0.58 },
    true,
  );
  sandstoneStucco.roughness = 0.86;
  sandstoneStucco.specularIntensity = 0.22;

  // Bucket 3: Dressed desert sandstone ashlar masonry (plinths, piers, stairs, parapets & 12 destructible concrete volumes!)
  const sandstoneMasonry = registerForged(
    'sandstone_masonry',
    'tactical_brick',
    { baseHex: '#c49b6c', accentHex: '#634a31', seed: 67, size: 512, normalStrength: 3.0, uvScale: 0.78 },
    true,
  );
  sandstoneMasonry.roughness = 0.85;
  sandstoneMasonry.specularIntensity = 0.24;

  // Bucket 4: Burnt desert terracotta cornice friezes, arch keystones & souk accent trim
  const terracottaTrim = registerForged(
    'terracotta_trim',
    'formwork_concrete',
    { baseHex: '#b85f40', accentHex: '#5c2c1b', seed: 89, size: 512, normalStrength: 2.3, uvScale: 0.65 },
    true,
  );
  terracottaTrim.roughness = 0.82;
  terracottaTrim.specularIntensity = 0.24;

  // Bucket 5: Dark weathered desert cedar timber (overhead market pergolas, arcade rafters, handrails & beams)
  const cedarTimber = registerForged(
    'cedar_timber',
    'plywood_softwall',
    { baseHex: '#5c3c26', accentHex: '#2b1a0f', seed: 109, size: 512, normalStrength: 2.6, uvScale: 0.85 },
    true,
  );
  cedarTimber.roughness = 0.78;
  cedarTimber.specularIntensity = 0.26;

  // Bucket 6: Weathered dark wrought-iron / desert bronze hardware (lantern cages, window grilles, vent louvers)
  const bronzeIron = registerForged(
    'bronze_iron',
    'brushed_metal_trim',
    { baseHex: '#3c342d', accentHex: '#1b1714', seed: 131, size: 512, normalStrength: 0.85, uvScale: 0.90 },
    true,
  );
  bronzeIron.roughness = 0.48;
  bronzeIron.metallic = 0.68;

  // Bucket 7: Woven crimson & ochre-gold desert bazaar textile (draped shade canopies AND woven market carpets!)
  const bazaarTextile = b.makeMaterial('bazaar_textile', 'carpet', '#9a3228', '#d9a14a', 0.92, 0.0, 1.0, true);

  // Bucket 8: Warm HDR amber-gold lantern glass emissive (triggers soft golden bloom inside shaded souk arcades!)
  const lanternGlow = new StandardMaterial('ss_lantern_glow', scene);
  lanternGlow.emissiveColor = new Color3(2.85, 1.90, 0.75);
  lanternGlow.diffuseColor = Color3.Black();
  lanternGlow.specularColor = Color3.Black();
  lanternGlow.disableLighting = true;
  b.registerMaterial(lanternGlow);

  // Warm late-afternoon desert sky dome (cobalt zenith -> amber-peach horizon -> golden sand haze)
  b.addSkyBackdrop('#4a72a6', '#d8a675', '#e8c49a');

  // =========================================================================
  // 2. ARCHITECTURAL HELPERS (ZERO COPLANAR Z-FIGHTING, 100% GROUNDED!)
  // =========================================================================
  const ROOF_Y = 3.20;
  const SOFFIT_Y = 2.96;
  const QUAD_H = 3.90;
  const PERIM_H = 6.80;

  // Sandstone stucco wall with inset masonry base plinth & terracotta upper cornice band (>= 0.03m end inset!)
  const addDesertWall = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    withTerracottaBand = true,
  ): void => {
    b.addSolid(name, x0, y0, z0, x1, y1, z1, sandstoneStucco, 'concrete', true);
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    if (dx < 0.20 || dz < 0.20) return;
    const thinX = dx < dz;
    const tx0 = thinX ? x0 - 0.032 : x0 + 0.035;
    const tx1 = thinX ? x1 + 0.032 : x1 - 0.035;
    const tz0 = thinX ? z0 + 0.035 : z0 - 0.032;
    const tz1 = thinX ? z1 - 0.035 : z1 + 0.032;
    if (tx1 > tx0 + 0.05 && tz1 > tz0 + 0.05) {
      // Dressed sandstone plinth skirt along floor contact
      b.addDeco(`${name}_plinth`, tx0, y0, tz0, tx1, Math.min(y1, y0 + 0.52), tz1, sandstoneMasonry);
      // Coping cornice cap
      if (y1 - y0 >= 1.5) {
        b.addDeco(`${name}_cap`, tx0, y1 - 0.22, tz0, tx1, y1 + 0.03, tz1, sandstoneMasonry);
      }
      // Optional terracotta desert frieze stripe near top
      if (withTerracottaBand && y1 - y0 >= 2.6) {
        b.addDeco(`${name}_frieze`, tx0, y1 - 0.56, tz0, tx1, y1 - 0.34, tz1, terracottaTrim);
      }
    }
  };

  // Grounded sandstone masonry pier with stepped base & terracotta capital collar
  const addSandstonePier = (
    name: string,
    cx: number,
    cz: number,
    y0: number,
    y1: number,
    halfW = 0.32,
  ): void => {
    b.addSolid(name, cx - halfW, y0, cz - halfW, cx + halfW, y1, cz + halfW, sandstoneMasonry, 'concrete', true);
    b.addDeco(
      `${name}_base`,
      cx - halfW - 0.04,
      y0,
      cz - halfW - 0.04,
      cx + halfW + 0.04,
      Math.min(y1, y0 + 0.24),
      cz + halfW + 0.04,
      sandstoneMasonry,
    );
    b.addDeco(
      `${name}_cap`,
      cx - halfW - 0.05,
      y1 - 0.20,
      cz - halfW - 0.05,
      cx + halfW + 0.05,
      y1 - 0.02,
      cz + halfW + 0.05,
      terracottaTrim,
    );
  };

  // Overhead dark cedar timber pergola rafters casting golden-hour striped shadows across alleys & stalls!
  const addTimberPergola = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    yBeam: number,
    slatsAlongX: boolean,
    step = 1.05,
    withAwningBand = false,
  ): void => {
    // Two perimeter heavy support stringers resting flush on supporting walls
    if (slatsAlongX) {
      b.addDeco(`${name}_str_w`, x0 + 0.04, yBeam - 0.22, z0 + 0.04, x0 + 0.26, yBeam, z1 - 0.04, cedarTimber);
      b.addDeco(`${name}_str_e`, x1 - 0.26, yBeam - 0.22, z0 + 0.04, x1 - 0.04, yBeam, z1 - 0.04, cedarTimber);
      let idx = 0;
      for (let z = z0 + 0.45; z <= z1 - 0.35; z += step) {
        b.addDeco(`${name}_r_${idx++}`, x0 + 0.02, yBeam, z - 0.07, x1 - 0.02, yBeam + 0.16, z + 0.07, cedarTimber);
      }
      if (withAwningBand) {
        const zMid = (z0 + z1) * 0.5;
        b.addDeco(
          `${name}_awn`,
          x0 + 0.32,
          yBeam + 0.17,
          zMid - Math.min(1.6, (z1 - z0) * 0.24),
          x1 - 0.32,
          yBeam + 0.22,
          zMid + Math.min(1.6, (z1 - z0) * 0.24),
          bazaarTextile,
        );
      }
    } else {
      b.addDeco(`${name}_str_n`, x0 + 0.04, yBeam - 0.22, z0 + 0.04, x1 - 0.04, yBeam, z0 + 0.26, cedarTimber);
      b.addDeco(`${name}_str_s`, x0 + 0.04, yBeam - 0.22, z1 - 0.26, x1 - 0.04, yBeam, z1 - 0.04, cedarTimber);
      let idx = 0;
      for (let x = x0 + 0.45; x <= x1 - 0.35; x += step) {
        b.addDeco(`${name}_r_${idx++}`, x - 0.07, yBeam, z0 + 0.02, x + 0.07, yBeam + 0.16, z1 - 0.02, cedarTimber);
      }
      if (withAwningBand) {
        const xMid = (x0 + x1) * 0.5;
        b.addDeco(
          `${name}_awn`,
          xMid - Math.min(1.6, (x1 - x0) * 0.24),
          yBeam + 0.17,
          z0 + 0.32,
          xMid + Math.min(1.6, (x1 - x0) * 0.24),
          yBeam + 0.22,
          z1 - 0.32,
          bazaarTextile,
        );
      }
    }
  };

  // Hanging brass & wrought-iron souk lantern anchored to overhead soffit/rafter + warm ClusteredLight
  const addSoukLantern = (
    id: string,
    x: number,
    lanternY: number,
    z: number,
    anchorY: number,
    lightColor: [number, number, number],
    intensity: number,
    range: number,
  ): void => {
    // Iron suspension rod anchored flush to overhead ceiling/rafter (zero floating lanterns!)
    if (anchorY > lanternY + 0.22) {
      b.addDeco(`${id}_rod`, x - 0.025, lanternY + 0.20, z - 0.025, x + 0.025, anchorY, z + 0.025, bronzeIron);
    }
    // Wrought-iron lantern cap & base cradle + warm HDR amber glass core
    b.addDeco(`${id}_cap`, x - 0.16, lanternY + 0.14, z - 0.16, x + 0.16, lanternY + 0.22, z + 0.16, bronzeIron);
    b.addDeco(`${id}_base`, x - 0.15, lanternY - 0.18, z - 0.15, x + 0.15, lanternY - 0.11, z + 0.15, bronzeIron);
    b.addDeco(`${id}_glass`, x - 0.11, lanternY - 0.11, z - 0.11, x + 0.11, lanternY + 0.14, z + 0.11, lanternGlow);
    b.addRoomLight({
      id,
      position: new Vector3(x, lanternY - 0.15, z),
      color: lightColor,
      intensity,
      range,
      shootableFixture: false,
    });
  };

  // Crenellated desert sandstone parapet wall with rhythmic merlon battlements along top edge
  const addCrenellatedParapetX = (
    name: string,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    yBase: number,
    wallH = 1.06,
    merlonStep = 1.85,
  ): void => {
    b.addSolid(name, x0, yBase, z0, x1, yBase + wallH, z1, sandstoneStucco, 'concrete', true);
    b.addDeco(
      `${name}_cope`,
      x0 + 0.03,
      yBase + wallH - 0.10,
      z0 - 0.03,
      x1 - 0.03,
      yBase + wallH + 0.03,
      z1 + 0.03,
      sandstoneMasonry,
    );
    let mIdx = 0;
    for (let mx = x0 + 0.45; mx <= x1 - 0.65; mx += merlonStep) {
      b.addDeco(
        `${name}_m_${mIdx++}`,
        mx,
        yBase + wallH + 0.03,
        z0 + 0.02,
        Math.min(x1 - 0.15, mx + 0.72),
        yBase + wallH + 0.34,
        z1 - 0.02,
        sandstoneMasonry,
      );
    }
  };

  const addCrenellatedParapetZ = (
    name: string,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    yBase: number,
    wallH = 1.06,
    merlonStep = 1.85,
  ): void => {
    b.addSolid(name, x0, yBase, z0, x1, yBase + wallH, z1, sandstoneStucco, 'concrete', true);
    b.addDeco(
      `${name}_cope`,
      x0 - 0.03,
      yBase + wallH - 0.10,
      z0 + 0.03,
      x1 + 0.03,
      yBase + wallH + 0.03,
      z1 - 0.03,
      sandstoneMasonry,
    );
    let mIdx = 0;
    for (let mz = z0 + 0.45; mz <= z1 - 0.65; mz += merlonStep) {
      b.addDeco(
        `${name}_m_${mIdx++}`,
        x0 + 0.02,
        yBase + wallH + 0.03,
        mz,
        x1 - 0.02,
        yBase + wallH + 0.34,
        Math.min(z1 - 0.15, mz + 0.72),
        sandstoneMasonry,
      );
    }
  };

  // Desert quadrant stencil sign mounted cleanly 0.04m proud of wall surface
  const addBazaarSign = (
    name: string,
    x: number,
    y: number,
    z: number,
    yawRad: number,
    title: string,
    subtitle: string,
    accentHex: string,
  ): void => {
    const sign = createWallStencilSignMaterial(scene, `ss_sign_${name}`, title, subtitle, accentHex, false);
    b.registerMaterial(sign.material, [sign.texture], false);
    const panel = MeshBuilder.CreateBox(
      `ss_sign_mesh_${name}`,
      { width: 2.15, height: 0.74, depth: 0.05, faceUV: createWallStencilSignFaceUV() },
      scene,
    );
    panel.position.set(x, y, z);
    panel.rotation.y = yawRad;
    panel.material = sign.material;
    panel.isPickable = false;
    panel.freezeWorldMatrix();
    b.registerDisposableMesh(panel);
  };

  // =========================================================================
  // 3. CONTINUOUS 50m x 50m SANDSTONE GROUND SLAB & OUTER CITADEL PERIMETER
  // =========================================================================
  b.addSolid('floor_main', -25.4, -0.4, -25.4, 25.4, 0.0, 25.4, sandstoneFloor, 'concrete', true);

  // Sunlit geometric terracotta & sandstone mosaic border framing the Central Fountain Plaza (`y = 0.004..0.011`)
  b.addDeco('plaza_trim_n', -7.8, 0.004, -7.8, 7.8, 0.011, -7.45, terracottaTrim);
  b.addDeco('plaza_trim_s', -7.8, 0.004, 7.45, 7.8, 0.011, 7.8, terracottaTrim);
  b.addDeco('plaza_trim_w', -7.8, 0.004, -7.45, -7.45, 0.011, 7.45, terracottaTrim);
  b.addDeco('plaza_trim_e', 7.45, 0.004, -7.45, 7.8, 0.011, 7.45, terracottaTrim);
  // Inner octagonal-framing paving curb around fountain base (`[-4.4..+4.4]`)
  b.addDeco('fountain_border_n', -4.3, 0.004, -4.3, 4.3, 0.010, -4.02, sandstoneMasonry);
  b.addDeco('fountain_border_s', -4.3, 0.004, 4.02, 4.3, 0.010, 4.3, sandstoneMasonry);
  b.addDeco('fountain_border_w', -4.3, 0.004, -4.02, -4.02, 0.010, 4.02, sandstoneMasonry);
  b.addDeco('fountain_border_e', 4.02, 0.004, -4.02, 4.3, 0.010, 4.02, sandstoneMasonry);

  // Outer 50m x 50m desert fortress perimeter shell (`inner face at +-24.7`, `height 6.8m`) + battlements!
  addDesertWall('perim_north', -25.3, 0, -25.3, 25.3, PERIM_H, -24.7, true);
  addDesertWall('perim_south', -25.3, 0, 24.7, 25.3, PERIM_H, 25.3, true);
  addDesertWall('perim_west', -25.3, 0, -24.7, -24.7, PERIM_H, 24.7, true);
  addDesertWall('perim_east', 24.7, 0, -24.7, 25.3, PERIM_H, 24.7, true);

  // Fortress upper battlements along all 4 perimeter crowns (`y = 6.8..7.55m`)
  for (let m = -22.5; m <= 21.5; m += 2.6) {
    b.addDeco(`perim_merl_n_${m}`, m, PERIM_H + 0.03, -25.25, m + 1.2, PERIM_H + 0.72, -24.75, sandstoneMasonry);
    b.addDeco(`perim_merl_s_${m}`, m, PERIM_H + 0.03, 24.75, m + 1.2, PERIM_H + 0.72, 25.25, sandstoneMasonry);
    b.addDeco(`perim_merl_w_${m}`, -25.25, PERIM_H + 0.03, m, -24.75, PERIM_H + 0.72, m + 1.2, sandstoneMasonry);
    b.addDeco(`perim_merl_e_${m}`, 24.75, PERIM_H + 0.03, m, 25.25, PERIM_H + 0.72, m + 1.2, sandstoneMasonry);
  }

  // Shallow architectural perimeter buttresses (protruding only 0.12m, keeping >= 2.15m spawn clearance!)
  for (const offset of [-18.0, -12.0, -4.0, 4.0, 12.0, 18.0]) {
    b.addDeco(`perim_but_n_${offset}`, offset - 0.35, 0, -24.70, offset + 0.35, PERIM_H - 0.56, -24.58, sandstoneMasonry);
    b.addDeco(`perim_but_s_${offset}`, offset - 0.35, 0, 24.58, offset + 0.35, PERIM_H - 0.56, 24.70, sandstoneMasonry);
    b.addDeco(`perim_but_w_${offset}`, -24.70, 0, offset - 0.35, -24.58, PERIM_H - 0.56, offset + 0.35, sandstoneMasonry);
    b.addDeco(`perim_but_e_${offset}`, 24.58, 0, offset - 0.35, 24.70, PERIM_H - 0.56, offset + 0.35, sandstoneMasonry);
  }

  // 4 Iconic Desert Citadel Corner Watchtowers rising cleanly outside `+-24.65` into the golden skyline (`y = 0..10.4m`)
  for (const [tx, tz, tag] of [
    [-25.6, -25.6, 'nw'],
    [25.6, -25.6, 'ne'],
    [-25.6, 25.6, 'sw'],
    [25.6, 25.6, 'se'],
  ] as const) {
    b.addDeco(`tower_${tag}_body`, tx - 1.45, 0, tz - 1.45, tx + 1.45, 9.8, tz + 1.45, sandstoneStucco);
    b.addDeco(`tower_${tag}_band`, tx - 1.52, 8.6, tz - 1.52, tx + 1.52, 9.0, tz + 1.52, terracottaTrim);
    b.addDeco(`tower_${tag}_crown`, tx - 1.56, 9.8, tz - 1.56, tx + 1.56, 10.4, tz + 1.56, sandstoneMasonry);
    // Recessed wrought-iron watchtower arch grilles facing inward
    b.addDeco(`tower_${tag}_gr1`, tx - 0.45, 7.2, tz - 1.49, tx + 0.45, 8.3, tz + 1.49, bronzeIron);
    b.addDeco(`tower_${tag}_gr2`, tx - 1.49, 7.2, tz - 0.45, tx + 1.49, 8.3, tz + 0.45, bronzeIron);
  }

  // =========================================================================
  // 4. CENTRAL FOUNTAIN PLAZA (`[-8.4..+8.4]`) & 360-DEGREE 2F PARAPET TERRACE (`y = 3.20m`)
  // =========================================================================
  // Iconic central marble & bronze fountain monument landmark at `(0, 0, 0)` (GLB footprint +-3.4m)
  b.addNeoclassicalFountainMonument('ss_central_fountain', 0, 0, 0, sandstoneMasonry, bronzeIron, sandstoneFloor);

  // 4 Diagonal Vaultable Burlap Sandbag Bunker Arcs flanking the Central Fountain Plaza
  b.addSketchfabSandbags('ss_sb_plaza_nw', -5.2, 0, -5.2, -Math.PI * 0.25, 1.0, true);
  b.addSketchfabSandbags('ss_sb_plaza_ne', 5.2, 0, -5.2, Math.PI * 0.25, 1.0, true);
  b.addSketchfabSandbags('ss_sb_plaza_sw', -5.2, 0, 5.2, Math.PI * 0.25, 1.0, true);
  b.addSketchfabSandbags('ss_sb_plaza_se', 5.2, 0, 5.2, -Math.PI * 0.25, 1.0, true);

  // --- 1F Vaulted Sandstone Cloister Arcade Piers supporting the 2F Parapet Terrace (`y = 0..2.96m`) ---
  // Inner Plaza colonnade ring (`x, z in {-8.4, +8.4}` with 5.76m wide grand cardinal arches!)
  const innerCloisterPiers: Array<[string, number, number]> = [
    ['cl_in_nw', -8.4, -8.4],
    ['cl_in_ne', 8.4, -8.4],
    ['cl_in_sw', -8.4, 8.4],
    ['cl_in_se', 8.4, 8.4],
    ['cl_in_nw_mid', -3.2, -8.4],
    ['cl_in_ne_mid', 3.2, -8.4],
    ['cl_in_sw_mid', -3.2, 8.4],
    ['cl_in_se_mid', 3.2, 8.4],
    ['cl_in_wn_mid', -8.4, -3.2],
    ['cl_in_ws_mid', -8.4, 3.2],
    ['cl_in_en_mid', 8.4, -3.2],
    ['cl_in_es_mid', 8.4, 3.2],
  ];
  for (const [pid, px, pz] of innerCloisterPiers) {
    addSandstonePier(pid, px, pz, 0, SOFFIT_Y, 0.32);
  }

  // Outer Cloister ring piers (`z = +-11.68`, `x = +-11.68`) supporting outer 2F Terrace edge
  const outerCloisterPiers: Array<[string, number, number]> = [
    ['cl_out_nw', -11.68, -11.68],
    ['cl_out_ne', 11.68, -11.68],
    ['cl_out_sw', -11.68, 11.68],
    ['cl_out_se', 11.68, 11.68],
    ['cl_out_n_w', -3.2, -11.68],
    ['cl_out_n_e', 3.2, -11.68],
    ['cl_out_s_w', -3.2, 11.68],
    ['cl_out_s_e', 3.2, 11.68],
    ['cl_out_w_n', -11.68, -3.2],
    ['cl_out_w_s', -11.68, 3.2],
    ['cl_out_e_n', 11.68, -3.2],
    ['cl_out_e_s', 11.68, 3.2],
  ];
  for (const [pid, px, pz] of outerCloisterPiers) {
    addSandstonePier(pid, px, pz, 0, SOFFIT_Y, 0.32);
  }

  // Terracotta-accented cloister arch spandrel lintels (`y = 2.66..2.96`, preserving 2.66m full headroom!)
  b.addDeco('cl_arch_n', -8.1, 2.68, -8.56, 8.1, SOFFIT_Y, -8.24, terracottaTrim);
  b.addDeco('cl_arch_s', -8.1, 2.68, 8.24, 8.1, SOFFIT_Y, 8.56, terracottaTrim);
  b.addDeco('cl_arch_w', -8.56, 2.68, -8.1, -8.24, SOFFIT_Y, 8.1, terracottaTrim);
  b.addDeco('cl_arch_e', 8.24, 2.68, -8.1, 8.56, SOFFIT_Y, 8.1, terracottaTrim);
  // Cedar timber underside soffit cross-joists visible when looking up inside the shaded 1F Cloister!
  for (let bx = -10.5; bx <= 10.5; bx += 2.6) {
    b.addDeco(`cl_joist_n_${bx}`, bx - 0.10, SOFFIT_Y - 0.14, -11.6, bx + 0.10, SOFFIT_Y, -8.4, cedarTimber);
    b.addDeco(`cl_joist_s_${bx}`, bx - 0.10, SOFFIT_Y - 0.14, 8.4, bx + 0.10, SOFFIT_Y, 11.6, cedarTimber);
  }
  for (let bz = -7.2; bz <= 7.2; bz += 2.4) {
    b.addDeco(`cl_joist_w_${bz}`, -11.6, SOFFIT_Y - 0.14, bz - 0.10, -8.4, SOFFIT_Y, bz + 0.10, cedarTimber);
    b.addDeco(`cl_joist_e_${bz}`, 8.4, SOFFIT_Y - 0.14, bz - 0.10, 11.6, SOFFIT_Y, bz + 0.10, cedarTimber);
  }

  // --- 2F Sunlit Sandstone Parapet Terrace Loop Decks (`y = 2.96..3.20m`, ZERO overlapping slabs!) ---
  b.addSolid('terrace_2f_north', -12.0, SOFFIT_Y, -12.0, 12.0, ROOF_Y, -8.4, sandstoneFloor, 'concrete', true);
  b.addSolid('terrace_2f_south', -12.0, SOFFIT_Y, 8.4, 12.0, ROOF_Y, 12.0, sandstoneFloor, 'concrete', true);
  b.addSolid('terrace_2f_west', -12.0, SOFFIT_Y, -8.4, -8.4, ROOF_Y, 8.4, sandstoneFloor, 'concrete', true);
  b.addSolid('terrace_2f_east', 8.4, SOFFIT_Y, -8.4, 12.0, ROOF_Y, 8.4, sandstoneFloor, 'concrete', true);

  // Exterior terracotta fascia stringcourses wrapping the 2F terrace deck drop edge (inset 0.03m, zero Z-fighting!)
  b.addDeco('ter_fas_out_n', -11.96, SOFFIT_Y - 0.04, -12.04, 11.96, ROOF_Y + 0.02, -11.98, sandstoneMasonry);
  b.addDeco('ter_fas_out_s', -11.96, SOFFIT_Y - 0.04, 11.98, 11.96, ROOF_Y + 0.02, 12.04, sandstoneMasonry);
  b.addDeco('ter_fas_out_w', -12.04, SOFFIT_Y - 0.04, -11.96, -11.98, ROOF_Y + 0.02, 11.96, sandstoneMasonry);
  b.addDeco('ter_fas_out_e', 11.98, SOFFIT_Y - 0.04, -11.96, 12.04, ROOF_Y + 0.02, 11.96, sandstoneMasonry);
  b.addDeco('ter_fas_in_n', -8.36, SOFFIT_Y - 0.04, -8.42, 8.36, ROOF_Y + 0.02, -8.36, sandstoneMasonry);
  b.addDeco('ter_fas_in_s', -8.36, SOFFIT_Y - 0.04, 8.36, 8.36, ROOF_Y + 0.02, 8.42, sandstoneMasonry);
  b.addDeco('ter_fas_in_w', -8.42, SOFFIT_Y - 0.04, -8.36, -8.36, ROOF_Y + 0.02, 8.36, sandstoneMasonry);
  b.addDeco('ter_fas_in_e', 8.36, SOFFIT_Y - 0.04, -8.36, 8.42, ROOF_Y + 0.02, 8.36, sandstoneMasonry);

  // --- 2F Outer Crenellated Parapet Walls (`y = 3.20..4.26m`) with Staircase Landing Openings! ---
  addCrenellatedParapetX('par_out_n', -12.0, 12.0, -12.0, -11.64, ROOF_Y);
  addCrenellatedParapetX('par_out_s', -12.0, 12.0, 11.64, 12.0, ROOF_Y);
  // West outer parapet leaves `z in [-8.4, -5.6]` OPEN for the West Stone Staircase landing!
  addCrenellatedParapetZ('par_out_w_n', -12.0, -11.64, -11.64, -8.4, ROOF_Y);
  addCrenellatedParapetZ('par_out_w_s', -12.0, -11.64, -5.6, 11.64, ROOF_Y);
  // East outer parapet leaves `z in [5.6, 8.4]` OPEN for the East Stone Staircase landing!
  addCrenellatedParapetZ('par_out_e_n', 11.64, 12.0, -11.64, 5.6, ROOF_Y);
  addCrenellatedParapetZ('par_out_e_s', 11.64, 12.0, 8.4, 11.64, ROOF_Y);

  // --- 2F Inner Plaza-Facing Parapets + 4 Shearable 3D Voxel Concrete Parapet Sections + Twin Sandbag Overlooks! ---
  // North inner edge (`z = -8.76..-8.40`): corners static, `[-6.2..-3.2]` & `[3.2..6.2]` destructible concrete, center sandbag!
  addCrenellatedParapetX('par_in_nw_c', -8.4, -6.2, -8.76, -8.40, ROOF_Y);
  addCrenellatedParapetX('par_in_ne_c', 6.2, 8.4, -8.76, -8.40, ROOF_Y);
  b.addDestructibleConcrete({
    id: 'ss_vox_parapet_nw',
    x0: -6.2,
    y0: ROOF_Y,
    z0: -8.78,
    x1: -3.2,
    y1: ROOF_Y + 1.12,
    z1: -8.38,
    material: sandstoneMasonry,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'z',
  });
  b.addDestructibleConcrete({
    id: 'ss_vox_parapet_ne',
    x0: 3.2,
    y0: ROOF_Y,
    z0: -8.78,
    x1: 6.2,
    y1: ROOF_Y + 1.12,
    z1: -8.38,
    material: sandstoneMasonry,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'z',
  });
  b.addSketchfabSandbags('ss_sb_2f_north', 0.0, ROOF_Y, -8.76, 0, 0.95, true);

  // South inner edge (`z = 8.40..8.76`): exact mirror with 2 destructible concrete parapets + center sandbag!
  addCrenellatedParapetX('par_in_sw_c', -8.4, -6.2, 8.40, 8.76, ROOF_Y);
  addCrenellatedParapetX('par_in_se_c', 6.2, 8.4, 8.40, 8.76, ROOF_Y);
  b.addDestructibleConcrete({
    id: 'ss_vox_parapet_sw',
    x0: -6.2,
    y0: ROOF_Y,
    z0: 8.38,
    x1: -3.2,
    y1: ROOF_Y + 1.12,
    z1: 8.78,
    material: sandstoneMasonry,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'z',
  });
  b.addDestructibleConcrete({
    id: 'ss_vox_parapet_se',
    x0: 3.2,
    y0: ROOF_Y,
    z0: 8.38,
    x1: 6.2,
    y1: ROOF_Y + 1.12,
    z1: 8.78,
    material: sandstoneMasonry,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'z',
  });
  b.addSketchfabSandbags('ss_sb_2f_south', 0.0, ROOF_Y, 8.76, Math.PI, 0.95, true);

  // West & East inner parapets (with clean 2.4m tactical center overlook/drop-down gap at `z in [-1.2, +1.2]`!)
  addCrenellatedParapetZ('par_in_wn', -8.76, -8.40, -8.4, -1.2, ROOF_Y);
  addCrenellatedParapetZ('par_in_ws', -8.76, -8.40, 1.2, 8.4, ROOF_Y);
  addCrenellatedParapetZ('par_in_en', 8.40, 8.76, -8.4, -1.2, ROOF_Y);
  addCrenellatedParapetZ('par_in_es', 8.40, 8.76, 1.2, 8.4, ROOF_Y);

  // --- 2 Clean Wide Stone Staircases (`addStaircase`, 28 deg slope, 0 headroom blocks) on West & East Flanks! ---
  // West Stone Staircase (`x in [-14.2, -12.0], z in [-5.6, +0.4]`, rising North `-z` onto NW-West Landing `z in [-8.4, -5.6]`)
  b.addSolid('landing_2f_west', -14.2, SOFFIT_Y, -8.4, -12.0, ROOF_Y, -5.6, sandstoneFloor, 'concrete', true);
  addSandstonePier('landing_w_pier_n', -13.88, -8.08, 0, SOFFIT_Y, 0.30);
  addSandstonePier('landing_w_pier_s', -13.88, -5.92, 0, SOFFIT_Y, 0.30);
  addCrenellatedParapetX('landing_w_par_n', -14.2, -12.0, -8.4, -8.06, ROOF_Y, 1.02, 1.4);
  addCrenellatedParapetZ('landing_w_par_w', -14.2, -13.86, -8.06, -5.6, ROOF_Y, 1.02, 1.4);
  b.addStaircase({
    name: 'ss_stairs_west',
    x0: -14.2,
    z0: -5.6,
    x1: -12.0,
    z1: 0.4,
    yLow: 0.0,
    yHigh: ROOF_Y,
    riseAxis: '-z',
    treadMat: sandstoneMasonry,
    railMat: cedarTimber,
    surface: 'concrete',
    railSides: 'min',
  });
  // Solid grounded sandstone spandrel masonry cleanly enclosing the upper under-stair wedge (zero weird crawl gaps!)
  b.addSolid('stairs_w_spandrel', -14.16, 0, -5.58, -12.04, 1.45, -3.10, sandstoneStucco, 'concrete', true);

  // East Stone Staircase (`x in [12.0, 14.2], z in [-0.4, +5.6]`, rising South `+z` onto SE-East Landing `z in [5.6, 8.4]`)
  b.addSolid('landing_2f_east', 12.0, SOFFIT_Y, 5.6, 14.2, ROOF_Y, 8.4, sandstoneFloor, 'concrete', true);
  addSandstonePier('landing_e_pier_n', 13.88, 5.92, 0, SOFFIT_Y, 0.30);
  addSandstonePier('landing_e_pier_s', 13.88, 8.08, 0, SOFFIT_Y, 0.30);
  addCrenellatedParapetX('landing_e_par_s', 12.0, 14.2, 8.06, 8.4, ROOF_Y, 1.02, 1.4);
  addCrenellatedParapetZ('landing_e_par_e', 13.86, 14.2, 5.6, 8.06, ROOF_Y, 1.02, 1.4);
  b.addStaircase({
    name: 'ss_stairs_east',
    x0: 12.0,
    z0: -0.4,
    x1: 14.2,
    z1: 5.6,
    yLow: 0.0,
    yHigh: ROOF_Y,
    riseAxis: '+z',
    treadMat: sandstoneMasonry,
    railMat: cedarTimber,
    surface: 'concrete',
    railSides: 'max',
  });
  b.addSolid('stairs_e_spandrel', 12.04, 0, 3.10, 14.16, 1.45, 5.58, sandstoneStucco, 'concrete', true);

  // =========================================================================
  // 5. FOUR INTERCONNECTED SANDSTONE BAZAAR QUADRANTS (ZERO DEAD ENDS!)
  // =========================================================================

  // -------------------------------------------------------------------------
  // 5A. NW QUADRANT — CARPET SOUK (`x in [-20.0, -12.0], z in [-20.0, -12.0]`)
  // -------------------------------------------------------------------------
  // North wall (`z = -20.0`): 4.0m wide open arch `[-18.2..-14.2]` + Drone Vent `ss_vent_nw` at `x = -13.1`
  addDesertWall('nw_n_w', -20.25, 0, -20.25, -18.2, QUAD_H, -19.75);
  b.addSolid('nw_n_arch_hdr', -18.2, 3.15, -20.25, -14.2, QUAD_H, -19.75, terracottaTrim, 'concrete', false);
  b.addWallWithDroneVent({
    name: 'ss_vent_nw',
    x0: -14.2,
    z0: -20.25,
    x1: -12.0,
    z1: -19.75,
    y0: 0,
    y1: QUAD_H,
    ventOffsetAlongWall: 1.1,
    mat: sandstoneStucco,
    trimMat: bronzeIron,
    roomExt: 'ss_north_bazaar',
    roomInt: 'ss_carpet_souk',
    extNormal: new Vector3(0, 0, -1),
  });

  // West wall (`x = -20.0`): 3.8m wide open arch `[-18.4..-14.6]` + wooden plank Barricade `ss_bar_nw_west` at `z = -13.2`
  addDesertWall('nw_w_n', -20.25, 0, -19.75, -19.75, QUAD_H, -18.4);
  b.addSolid('nw_w_arch_hdr', -20.25, 3.15, -18.4, -19.75, QUAD_H, -14.6, terracottaTrim, 'concrete', false);
  addDesertWall('nw_w_mid', -20.25, 0, -14.6, -19.75, QUAD_H, -13.9);
  b.addSolid('nw_w_bar_hdr', -20.25, 2.20, -13.9, -19.75, QUAD_H, -12.5, sandstoneMasonry, 'concrete', false);
  addDesertWall('nw_w_s', -20.25, 0, -12.5, -19.75, QUAD_H, -11.75);
  b.addBarricade({
    id: 'ss_bar_nw_west',
    position: new Vector3(-20.0, 0, -13.2),
    yawRad: Math.PI * 0.5,
    width: 1.40,
    height: 2.20,
    roomA: 'ss_carpet_souk',
    roomB: 'ss_north_bazaar',
  });

  // East wall (`x = -12.0`): Breachable Soft Wall `ss_soft_carpet_e` `[-19.5..-16.9]` + 3.6m wide open arch `[-16.2..-12.6]`
  addDesertWall('nw_e_n', -12.25, 0, -19.75, -11.75, QUAD_H, -19.45, false);
  b.addSoftWall({
    id: 'ss_soft_carpet_e',
    position: new Vector3(-12.0, 0, -18.15),
    yawRad: Math.PI * 0.5,
    width: 2.60,
    height: 3.00,
    roomA: 'ss_carpet_souk',
    roomB: 'ss_north_bazaar',
  });
  b.addSolid('nw_e_soft_hdr', -12.25, 3.00, -19.45, -11.75, QUAD_H, -16.85, sandstoneMasonry, 'concrete', false);
  addDesertWall('nw_e_mid', -12.25, 0, -16.85, -11.75, QUAD_H, -16.20, false);
  b.addSolid('nw_e_arch_hdr', -12.25, 3.15, -16.20, -11.75, QUAD_H, -12.60, terracottaTrim, 'concrete', false);
  addDesertWall('nw_e_s', -12.25, 0, -12.60, -11.75, QUAD_H, -12.01, false);

  // South wall (`z = -12.0`): 3.4m wide open arch `[-19.6..-16.2]` + Breachable Soft Wall `ss_soft_carpet_s` at `x = -14.2`
  addDesertWall('nw_s_w', -19.75, 0, -12.25, -19.55, QUAD_H, -11.75, false);
  b.addSolid('nw_s_arch_hdr', -19.55, 3.15, -12.25, -16.20, QUAD_H, -11.75, terracottaTrim, 'concrete', false);
  addDesertWall('nw_s_mid', -16.20, 0, -12.25, -15.60, QUAD_H, -11.75, false);
  b.addSoftWall({
    id: 'ss_soft_carpet_s',
    position: new Vector3(-14.2, 0, -12.0),
    yawRad: 0,
    width: 2.80,
    height: 3.00,
    roomA: 'ss_carpet_souk',
    roomB: 'ss_north_bazaar',
  });
  b.addSolid('nw_s_soft_hdr', -15.60, 3.00, -12.25, -12.80, QUAD_H, -11.75, sandstoneMasonry, 'concrete', false);
  addDesertWall('nw_s_e', -12.80, 0, -12.25, -12.25, QUAD_H, -11.75, false);

  // Overhead Cedar Timber Shade Pergola & Woven Crimson-Gold Awning + Bazaar Floor Rugs in Carpet Souk!
  addTimberPergola('nw_pergola', -19.75, -19.75, -12.25, -12.25, QUAD_H - 0.16, true, 1.05, true);
  b.addDeco('nw_carpet_rug_1', -17.8, 0.004, -17.6, -14.0, 0.010, -14.0, bazaarTextile);
  // Market stall crates & dynamic clutter
  b.addSketchfabPalletCrates('ss_pc_carpet_nw', -18.7, 0, -18.7, 0.14, 1.0, true);
  b.addSketchfabPalletCrates('ss_pc_carpet_ne', -13.1, 0, -17.2, -0.22, 1.0, true);
  addBazaarSign('nw_sign', -16.2, 3.52, -20.30, 0, 'CARPET SOUK', 'NW BAZAAR  //  PLAZA ACCESS', '#d97706');

  // -------------------------------------------------------------------------
  // 5B. NE QUADRANT — CHECKPOINT COURTYARD (`x in [12.0, 20.0], z in [-20.0, -12.0]`)
  // -------------------------------------------------------------------------
  // North wall (`z = -20.0`): 4.2m wide Checkpoint Vehicle Gate `[14.0..18.2]` + Drone Vent `ss_vent_ne` at `x = 19.2`
  addDesertWall('ne_n_w', 12.0, 0, -20.25, 14.0, QUAD_H, -19.75);
  b.addSolid('ne_n_arch_hdr', 14.0, 3.25, -20.25, 18.2, QUAD_H, -19.75, terracottaTrim, 'concrete', false);
  b.addWallWithDroneVent({
    name: 'ss_vent_ne',
    x0: 18.2,
    z0: -20.25,
    x1: 20.25,
    z1: -19.75,
    y0: 0,
    y1: QUAD_H,
    ventOffsetAlongWall: 1.0,
    mat: sandstoneStucco,
    trimMat: bronzeIron,
    roomExt: 'ss_north_bazaar',
    roomInt: 'ss_checkpoint',
    extNormal: new Vector3(0, 0, -1),
  });

  // East wall (`x = 20.0`): 3.8m wide open gate `[-18.4..-14.6]` + wooden plank Barricade `ss_bar_ne_east` at `z = -13.2`
  addDesertWall('ne_e_n', 19.75, 0, -19.75, 20.25, QUAD_H, -18.4);
  b.addSolid('ne_e_arch_hdr', 19.75, 3.25, -18.4, 20.25, QUAD_H, -14.6, terracottaTrim, 'concrete', false);
  addDesertWall('ne_e_mid', 19.75, 0, -14.6, 20.25, QUAD_H, -13.9);
  b.addSolid('ne_e_bar_hdr', 19.75, 2.20, -13.9, 20.25, QUAD_H, -12.5, sandstoneMasonry, 'concrete', false);
  addDesertWall('ne_e_s', 19.75, 0, -12.5, 20.25, QUAD_H, -11.75);
  b.addBarricade({
    id: 'ss_bar_ne_east',
    position: new Vector3(20.0, 0, -13.2),
    yawRad: Math.PI * 0.5,
    width: 1.40,
    height: 2.20,
    roomA: 'ss_checkpoint',
    roomB: 'ss_north_bazaar',
  });

  // West wall (`x = 12.0`): 4.0m wide open archway `[-17.8..-13.8]` into North Bazaar Alley!
  addDesertWall('ne_w_n', 11.75, 0, -19.75, 12.25, QUAD_H, -17.8, false);
  b.addSolid('ne_w_arch_hdr', 11.75, 3.15, -17.8, 12.25, QUAD_H, -13.8, terracottaTrim, 'concrete', false);
  addDesertWall('ne_w_s', 11.75, 0, -13.8, 12.25, QUAD_H, -12.01, false);

  // South wall (`z = -12.0`): Breachable Soft Wall `ss_soft_checkpoint_s` at `x = 14.2` + 3.4m wide open arch `[16.2..19.6]`
  addDesertWall('ne_s_w', 12.25, 0, -12.25, 12.80, QUAD_H, -11.75, false);
  b.addSoftWall({
    id: 'ss_soft_checkpoint_s',
    position: new Vector3(14.2, 0, -12.0),
    yawRad: 0,
    width: 2.80,
    height: 3.00,
    roomA: 'ss_checkpoint',
    roomB: 'ss_north_bazaar',
  });
  b.addSolid('ne_s_soft_hdr', 12.80, 3.00, -12.25, 15.60, QUAD_H, -11.75, sandstoneMasonry, 'concrete', false);
  addDesertWall('ne_s_mid', 15.60, 0, -12.25, 16.20, QUAD_H, -11.75, false);
  b.addSolid('ne_s_arch_hdr', 16.20, 3.15, -12.25, 19.60, QUAD_H, -11.75, terracottaTrim, 'concrete', false);
  addDesertWall('ne_s_e', 19.60, 0, -12.25, 19.75, QUAD_H, -11.75, false);

  // Guard awning shade pergola over West side of Checkpoint Courtyard (leaving cargo container sunlit!)
  addTimberPergola('ne_guard_pergola', 12.25, -19.75, 14.6, -12.25, QUAD_H - 0.16, false, 1.10, false);

  // Sunlit Tactical Cargo Container (`4.32m x 2.30m x 2.16m`) + Fortified Sandbags + Fuel Drums!
  b.addSketchfabCargoContainer('ss_ne_container', 16.0, 0, -15.4, 0, 0.90);
  b.addSketchfabSandbags('ss_sb_ne_gate', 13.4, 0, -18.5, 0.24, 1.0, true);
  b.addSketchfabSandbags('ss_sb_ne_flank', 18.6, 0, -12.9, Math.PI * 0.5, 0.95, true);
  // 4 Fuel oil drums clustered flush against cargo container ends
  b.addSketchfabOilDrum('ss_drum_ne_1', 13.30, 0, -14.85, 0.4, 1.0);
  b.addSketchfabOilDrum('ss_drum_ne_2', 13.30, 0, -15.80, 1.9, 1.0);
  b.addSketchfabOilDrum('ss_drum_ne_3', 18.70, 0, -14.85, 2.6, 1.0);
  b.addSketchfabOilDrum('ss_drum_ne_4', 18.70, 0, -15.80, 0.8, 1.0);
  addBazaarSign('ne_sign', 16.1, 3.58, -20.30, 0, 'CHECKPOINT', 'NE YARD  //  CARGO GATE', '#ea580c');

  // -------------------------------------------------------------------------
  // 5C. SW QUADRANT — OLD MOSQUE ARCADE (`x in [-20.0, -12.0], z in [12.0, 20.0]`)
  // -------------------------------------------------------------------------
  // South wall (`z = 20.0`): 4.0m wide open arch `[-18.2..-14.2]` + Drone Vent `ss_vent_sw` at `x = -13.1`
  addDesertWall('sw_s_w', -20.25, 0, 19.75, -18.2, QUAD_H, 20.25);
  b.addSolid('sw_s_arch_hdr', -18.2, 3.15, 19.75, -14.2, QUAD_H, 20.25, terracottaTrim, 'concrete', false);
  b.addWallWithDroneVent({
    name: 'ss_vent_sw',
    x0: -14.2,
    z0: 19.75,
    x1: -12.0,
    z1: 20.25,
    y0: 0,
    y1: QUAD_H,
    ventOffsetAlongWall: 1.1,
    mat: sandstoneStucco,
    trimMat: bronzeIron,
    roomExt: 'ss_south_bazaar',
    roomInt: 'ss_mosque_arcade',
    extNormal: new Vector3(0, 0, 1),
  });

  // West wall (`x = -20.0`): Barricaded side door `ss_bar_sw_west` at `z = 13.2` + 3.8m wide open arch `[14.6..18.4]`
  addDesertWall('sw_w_n', -20.25, 0, 11.75, -19.75, QUAD_H, 12.5);
  b.addSolid('sw_w_bar_hdr', -20.25, 2.20, 12.5, -19.75, QUAD_H, 13.9, sandstoneMasonry, 'concrete', false);
  addDesertWall('sw_w_mid', -20.25, 0, 13.9, -19.75, QUAD_H, 14.6);
  b.addSolid('sw_w_arch_hdr', -20.25, 3.15, 14.6, -19.75, QUAD_H, 18.4, terracottaTrim, 'concrete', false);
  addDesertWall('sw_w_s', -20.25, 0, 18.4, -19.75, QUAD_H, 19.75);
  b.addBarricade({
    id: 'ss_bar_sw_west',
    position: new Vector3(-20.0, 0, 13.2),
    yawRad: Math.PI * 0.5,
    width: 1.40,
    height: 2.20,
    roomA: 'ss_mosque_arcade',
    roomB: 'ss_south_bazaar',
  });

  // East wall (`x = -12.0`): 4.0m wide open arch `[13.8..17.8]` into South Bazaar Alley!
  addDesertWall('sw_e_n', -12.25, 0, 12.01, -11.75, QUAD_H, 13.8, false);
  b.addSolid('sw_e_arch_hdr', -12.25, 3.15, 13.8, -11.75, QUAD_H, 17.8, terracottaTrim, 'concrete', false);
  addDesertWall('sw_e_s', -12.25, 0, 17.8, -11.75, QUAD_H, 19.75, false);

  // North wall (`z = 12.0`): 3.4m wide open arch `[-19.6..-16.2]` + Breachable Soft Wall `ss_soft_mosque_n` at `x = -14.2`
  addDesertWall('sw_n_w', -19.75, 0, 11.75, -19.55, QUAD_H, 12.25, false);
  b.addSolid('sw_n_arch_hdr', -19.55, 3.15, 11.75, -16.20, QUAD_H, 12.25, terracottaTrim, 'concrete', false);
  addDesertWall('sw_n_mid', -16.20, 0, 11.75, -15.60, QUAD_H, 12.25, false);
  b.addSoftWall({
    id: 'ss_soft_mosque_n',
    position: new Vector3(-14.2, 0, 12.0),
    yawRad: 0,
    width: 2.80,
    height: 3.00,
    roomA: 'ss_mosque_arcade',
    roomB: 'ss_south_bazaar',
  });
  b.addSolid('sw_n_soft_hdr', -15.60, 3.00, 11.75, -12.80, QUAD_H, 12.25, sandstoneMasonry, 'concrete', false);
  addDesertWall('sw_n_e', -12.80, 0, 11.75, -12.25, QUAD_H, 12.25, false);

  // Vaulted Mosque Roof Gallery with Open Sunlit Central Oculus (`[-17.7..-14.1, 14.1..17.7]`)!
  b.addSolid('sw_roof_n', -19.75, QUAD_H, 12.25, -12.25, QUAD_H + 0.24, 14.1, sandstoneStucco, 'concrete', false);
  b.addSolid('sw_roof_s', -19.75, QUAD_H, 17.7, -12.25, QUAD_H + 0.24, 19.75, sandstoneStucco, 'concrete', false);
  b.addSolid('sw_roof_w', -19.75, QUAD_H, 14.1, -17.7, QUAD_H + 0.24, 17.7, sandstoneStucco, 'concrete', false);
  b.addSolid('sw_roof_e', -14.1, QUAD_H, 14.1, -12.25, QUAD_H + 0.24, 17.7, sandstoneStucco, 'concrete', false);
  // Cedar cross-rafters framing the sunlit Mosque oculus
  addTimberPergola('sw_oculus_beams', -17.7, 14.1, -14.1, 17.7, QUAD_H + 0.04, true, 1.15, false);

  // 4 Shearable 3D Voxel Sandstone Colonnade Pillars framing the Mosque oculus (`solidTopAnchorFromY: 3.15`!)
  for (const [tag, px, pz] of [
    ['nw', -17.8, 14.0],
    ['ne', -14.0, 14.0],
    ['sw', -17.8, 17.8],
    ['se', -14.0, 17.8],
  ] as const) {
    b.addDestructibleConcrete({
      id: `ss_vox_mosque_${tag}`,
      x0: px - 0.42,
      y0: 0,
      z0: pz - 0.42,
      x1: px + 0.42,
      y1: QUAD_H,
      z1: pz + 0.42,
      material: sandstoneMasonry,
      voxelSizeM: 0.21,
      voxelHp: 90,
      solidTopAnchorFromY: 3.15,
      includeRebar: true,
      castShadow: true,
    });
    // Floor-level sandstone plinth collar (never floats even when mid-column is sheared away!)
    b.addDeco(`sw_pil_base_${tag}`, px - 0.47, 0.0, pz - 0.47, px + 0.47, 0.12, pz + 0.47, sandstoneMasonry);
  }
  // Woven Mosque floor carpet beneath the sunlit oculus + stacked alcove pallet crate
  b.addDeco('sw_mosque_rug', -17.2, 0.004, 14.6, -14.6, 0.010, 17.2, bazaarTextile);
  b.addSketchfabPalletCrates('ss_pc_mosque_sw', -18.98, 0, 18.96, 0.0, 1.0, true);
  addBazaarSign('sw_sign', -16.2, 3.52, 20.30, Math.PI, 'OLD MOSQUE', 'SW COLONNADE  //  ARCADE', '#b45309');

  // -------------------------------------------------------------------------
  // 5D. SE QUADRANT — SUPPLY BAZAAR (`x in [12.0, 20.0], z in [12.0, 20.0]`)
  // -------------------------------------------------------------------------
  // South wall (`z = 20.0`): 4.2m wide open archway `[14.0..18.2]` + Drone Vent `ss_vent_se` at `x = 19.2`
  addDesertWall('se_s_w', 12.0, 0, 19.75, 14.0, QUAD_H, 20.25);
  b.addSolid('se_s_arch_hdr', 14.0, 3.25, 19.75, 18.2, QUAD_H, 20.25, terracottaTrim, 'concrete', false);
  b.addWallWithDroneVent({
    name: 'ss_vent_se',
    x0: 18.2,
    z0: 19.75,
    x1: 20.25,
    z1: 20.25,
    y0: 0,
    y1: QUAD_H,
    ventOffsetAlongWall: 1.0,
    mat: sandstoneStucco,
    trimMat: bronzeIron,
    roomExt: 'ss_south_bazaar',
    roomInt: 'ss_supply_bazaar',
    extNormal: new Vector3(0, 0, 1),
  });

  // East wall (`x = 20.0`): Barricaded loading door `ss_bar_se_east` at `z = 13.2` + 3.8m wide open gate `[14.6..18.4]`
  addDesertWall('se_e_n', 19.75, 0, 11.75, 20.25, QUAD_H, 12.5);
  b.addSolid('se_e_bar_hdr', 19.75, 2.20, 12.5, 20.25, QUAD_H, 13.9, sandstoneMasonry, 'concrete', false);
  addDesertWall('se_e_mid', 19.75, 0, 13.9, 20.25, QUAD_H, 14.6);
  b.addSolid('se_e_arch_hdr', 19.75, 3.25, 14.6, 20.25, QUAD_H, 18.4, terracottaTrim, 'concrete', false);
  addDesertWall('se_e_s', 19.75, 0, 18.4, 20.25, QUAD_H, 19.75);
  b.addBarricade({
    id: 'ss_bar_se_east',
    position: new Vector3(20.0, 0, 13.2),
    yawRad: Math.PI * 0.5,
    width: 1.40,
    height: 2.20,
    roomA: 'ss_supply_bazaar',
    roomB: 'ss_south_bazaar',
  });

  // West wall (`x = 12.0`): 4.0m wide open archway `[13.8..17.8]` into South Bazaar Alley!
  addDesertWall('se_w_n', 11.75, 0, 12.01, 12.25, QUAD_H, 13.8, false);
  b.addSolid('se_w_arch_hdr', 11.75, 3.15, 13.8, 12.25, QUAD_H, 17.8, terracottaTrim, 'concrete', false);
  addDesertWall('se_w_s', 11.75, 0, 17.8, 12.25, QUAD_H, 19.75, false);

  // North wall (`z = 12.0`): Breachable Soft Wall `ss_soft_supply_n` at `x = 14.2` + 3.4m wide open arch `[16.2..19.6]`
  addDesertWall('se_n_w', 12.25, 0, 11.75, 12.80, QUAD_H, 12.25, false);
  b.addSoftWall({
    id: 'ss_soft_supply_n',
    position: new Vector3(14.2, 0, 12.0),
    yawRad: 0,
    width: 2.80,
    height: 3.00,
    roomA: 'ss_supply_bazaar',
    roomB: 'ss_south_bazaar',
  });
  b.addSolid('se_n_soft_hdr', 12.80, 3.00, 11.75, 15.60, QUAD_H, 12.25, sandstoneMasonry, 'concrete', false);
  addDesertWall('se_n_mid', 15.60, 0, 11.75, 16.20, QUAD_H, 12.25, false);
  b.addSolid('se_n_arch_hdr', 16.20, 3.15, 11.75, 19.60, QUAD_H, 12.25, terracottaTrim, 'concrete', false);
  addDesertWall('se_n_e', 19.60, 0, 11.75, 19.75, QUAD_H, 12.25, false);

  // Timber shade pergola over West logistics bay of Supply Bazaar
  addTimberPergola('se_supply_pergola', 12.25, 12.25, 14.6, 19.75, QUAD_H - 0.16, false, 1.10, true);

  // Rotated North-South Tactical Cargo Container (`2.16m x 2.30m x 4.32m`) + Supply Pallets + Fuel Drums!
  b.addSketchfabCargoContainer('ss_se_container', 16.2, 0, 15.8, Math.PI * 0.5, 0.90);
  b.addSketchfabPalletCrates('ss_pc_supply_ne', 18.6, 0, 13.1, -0.18, 1.0, true);
  b.addSketchfabPalletCrates('ss_pc_supply_sw', 13.2, 0, 18.6, 0.22, 1.0, true);
  b.addSketchfabPalletCrates('ss_pc_supply_e', 18.6, 0, 16.5, 1.48, 1.0, true);
  // 4 Fuel oil drums clustered flush beside SE cargo container
  b.addSketchfabOilDrum('ss_drum_se_1', 17.75, 0, 14.30, 0.5, 1.0);
  b.addSketchfabOilDrum('ss_drum_se_2', 17.75, 0, 15.25, 2.1, 1.0);
  b.addSketchfabOilDrum('ss_drum_se_3', 15.55, 0, 18.45, 1.2, 1.0);
  b.addSketchfabOilDrum('ss_drum_se_4', 16.50, 0, 18.45, 3.0, 1.0);
  addBazaarSign('se_sign', 16.1, 3.58, 20.30, Math.PI, 'SUPPLY BAZAAR', 'SE DEPOT  //  EAST FLANK', '#0d9488');

  // =========================================================================
  // 6. CARDINAL MARKET ALLEYS: SHEARABLE CONCRETE COVER, PERGOLAS, SANDBAGS & BARRIERS
  // =========================================================================
  // Overhead cedar shade pergolas spanning portions of North & South Market Alleys (dramatic golden-hour shadow stripes!)
  addTimberPergola('alley_pergola_n', -11.75, -19.6, 11.75, -16.8, QUAD_H - 0.14, false, 1.35, true);
  addTimberPergola('alley_pergola_s', -11.75, 16.8, 11.75, 19.6, QUAD_H - 0.14, false, 1.35, true);

  // 2 Cardinal North/South Bazaar Sightline-Breaker Sandstone-Concrete Walls (3D voxel destructible + rebar!)
  b.addDestructibleConcrete({
    id: 'ss_vox_north_baffle',
    x0: -1.6,
    y0: 0,
    z0: -16.3,
    x1: 1.6,
    y1: 2.6,
    z1: -15.5,
    material: sandstoneMasonry,
    voxelSizeM: 0.22,
    voxelHp: 100,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleConcrete({
    id: 'ss_vox_south_baffle',
    x0: -1.6,
    y0: 0,
    z0: 15.5,
    x1: 1.6,
    y1: 2.6,
    z1: 16.3,
    material: sandstoneMasonry,
    voxelSizeM: 0.22,
    voxelHp: 100,
    includeRebar: true,
    castShadow: true,
  });

  // 2 Cardinal West/East Market Lane Vaultable Shearable Sandstone Cover Blocks (3D voxel destructible + rebar!)
  b.addDestructibleConcrete({
    id: 'ss_vox_west_cover',
    x0: -17.5,
    y0: 0,
    z0: -1.5,
    x1: -16.7,
    y1: 1.18,
    z1: 1.5,
    material: sandstoneMasonry,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'x',
  });
  b.addDestructibleConcrete({
    id: 'ss_vox_east_cover',
    x0: 16.7,
    y0: 0,
    z0: -1.5,
    x1: 17.5,
    y1: 1.18,
    z1: 1.5,
    material: sandstoneMasonry,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'x',
  });

  // 2 Bazaar Alley Sandbag Bunkers (completing all 10 Thin-Instanced vaultable burlap sandbag bunkers!)
  b.addSketchfabSandbags('ss_sb_north_alley', -4.6, 0, -16.0, 0, 1.0, true);
  b.addSketchfabSandbags('ss_sb_south_alley', 4.6, 0, 16.0, Math.PI, 1.0, true);

  // 4 Dusty Concrete Checkpoint Jersey Barriers along the 360-degree Outer Perimeter Ring
  b.addEditedJerseyBarrier('ss_jb_north', new Vector3(15.8, 0, -22.2), 0, true);
  b.addEditedJerseyBarrier('ss_jb_east', new Vector3(22.2, 0, -15.8), Math.PI * 0.5, true);
  b.addEditedJerseyBarrier('ss_jb_south', new Vector3(-15.8, 0, 22.2), 0, true);
  b.addEditedJerseyBarrier('ss_jb_west', new Vector3(-22.2, 0, 15.8), Math.PI * 0.5, true);

  // =========================================================================
  // 7. 12 DYNAMIC HAVOK CLUTTER PROPS (CRATES, EXTINGUISHERS, MARKET CHAIRS)
  // =========================================================================
  b.addClutter('ss_cl_crate_nw', 'crate', new Vector3(-16.8, 0, -18.9), Math.PI * 0.5);
  b.addClutter('ss_cl_chair_nw', 'office_chair', new Vector3(-15.9, 0, -12.9), -0.55);
  b.addClutter('ss_cl_ext_ne', 'extinguisher', new Vector3(14.2, 0, -13.8), 0);
  b.addClutter('ss_cl_crate_ne', 'crate', new Vector3(13.1, 0, -13.0), Math.PI * 0.5);
  b.addClutter('ss_cl_ext_sw', 'extinguisher', new Vector3(-12.7, 0, 13.0), 0);
  b.addClutter('ss_cl_crate_sw', 'crate', new Vector3(-18.85, 0, 12.75), Math.PI * 0.5);
  b.addClutter('ss_cl_chair_se', 'office_chair', new Vector3(12.9, 0, 13.0), 1.15);
  b.addClutter('ss_cl_ext_se', 'extinguisher', new Vector3(15.1, 0, 13.2), 0);
  b.addClutter('ss_cl_crate_se', 'crate', new Vector3(19.0, 0, 14.5), 0.0);
  b.addClutter('ss_cl_ext_plaza_n', 'extinguisher', new Vector3(-7.75, 0, -9.05), 0);
  b.addClutter('ss_cl_ext_plaza_s', 'extinguisher', new Vector3(7.75, 0, 9.05), 0);
  b.addClutter('ss_cl_crate_2f_n', 'crate', new Vector3(-10.5, ROOF_Y, -11.20), Math.PI * 0.5);

  // =========================================================================
  // 8. 13 WARM GOLDEN-HOUR LANTERN & SUN-BOUNCE LIGHTS (ZERO DARK INTERIORS!)
  // =========================================================================
  // NW Carpet Souk hanging brass lanterns (anchored to pergola rafters at `QUAD_H - 0.16`)
  addSoukLantern('ss_l_carpet_w', -17.8, 3.10, -16.0, QUAD_H - 0.16, [1.0, 0.72, 0.34], 4.6, 17.5);
  addSoukLantern('ss_l_carpet_e', -13.8, 3.10, -14.2, QUAD_H - 0.16, [1.0, 0.76, 0.38], 4.2, 16.5);
  // NE Checkpoint guard lantern & courtyard sun-bounce fill
  addSoukLantern('ss_l_checkpoint_w', 13.4, 3.10, -16.0, QUAD_H - 0.16, [1.0, 0.78, 0.42], 4.4, 17.5);
  b.addRoomLight({
    id: 'ss_l_checkpoint_sun',
    position: new Vector3(17.8, 4.4, -13.6),
    color: [1.0, 0.88, 0.66],
    intensity: 3.8,
    range: 18.5,
    shootableFixture: false,
  });
  // SW Old Mosque Arcade warm golden lanterns (anchored to vaulted roof slab at `QUAD_H`)
  addSoukLantern('ss_l_mosque_w', -18.4, 3.12, 16.0, QUAD_H, [1.0, 0.70, 0.30], 4.8, 17.5);
  addSoukLantern('ss_l_mosque_e', -13.2, 3.12, 15.8, QUAD_H, [1.0, 0.74, 0.34], 4.6, 17.5);
  // SE Supply Bazaar hanging lantern & sunlit logistics yard bounce
  addSoukLantern('ss_l_supply_w', 13.4, 3.10, 15.8, QUAD_H - 0.16, [1.0, 0.76, 0.38], 4.4, 17.5);
  b.addRoomLight({
    id: 'ss_l_supply_sun',
    position: new Vector3(18.0, 4.4, 15.8),
    color: [1.0, 0.88, 0.64],
    intensity: 3.8,
    range: 18.5,
    shootableFixture: false,
  });
  // 4 Shaded 1F Cloister Arcade lanterns under the 2F Parapet Terraces (anchored to `SOFFIT_Y`)
  addSoukLantern('ss_l_cloister_n', 0.0, 2.52, -10.2, SOFFIT_Y, [1.0, 0.76, 0.38], 4.2, 16.5);
  addSoukLantern('ss_l_cloister_s', 0.0, 2.52, 10.2, SOFFIT_Y, [1.0, 0.76, 0.38], 4.2, 16.5);
  addSoukLantern('ss_l_cloister_w', -10.2, 2.52, 0.0, SOFFIT_Y, [1.0, 0.76, 0.38], 4.0, 16.0);
  addSoukLantern('ss_l_cloister_e', 10.2, 2.52, 0.0, SOFFIT_Y, [1.0, 0.76, 0.38], 4.0, 16.0);
  // Golden-hour ambient bounce pool over the Central Fountain Plaza
  b.addRoomLight({
    id: 'ss_l_plaza_sun',
    position: new Vector3(0.0, 5.8, 0.0),
    color: [1.0, 0.88, 0.66],
    intensity: 3.6,
    range: 22.0,
    shootableFixture: false,
  });

  // =========================================================================
  // 9. 4 MAP CCTV CAMERAS, 8 NAMED ACOUSTIC ROOMS & CONNECTING PORTALS
  // =========================================================================
  b.addMapCctv({
    id: 'ss_cam_plaza',
    label: 'CAM 01 · FOUNTAIN PLAZA',
    position: new Vector3(-8.1, 4.60, -8.1),
    lookTarget: new Vector3(2.0, 1.2, 2.0),
  });
  b.addMapCctv({
    id: 'ss_cam_north_souk',
    label: 'CAM 02 · NORTH SOUK ALLEY',
    position: new Vector3(7.8, 4.50, -12.1),
    lookTarget: new Vector3(-4.0, 1.1, -17.5),
  });
  b.addMapCctv({
    id: 'ss_cam_mosque',
    label: 'CAM 03 · OLD MOSQUE ARCADE',
    position: new Vector3(-12.2, 3.55, 12.3),
    lookTarget: new Vector3(-16.2, 1.1, 16.8),
  });
  b.addMapCctv({
    id: 'ss_cam_supply',
    label: 'CAM 04 · SUPPLY BAZAAR',
    position: new Vector3(19.4, 4.25, 12.2),
    lookTarget: new Vector3(15.2, 1.1, 16.2),
  });

  // 8 Named Acoustic Rooms covering 100% of the 50m x 50m compound (specific zones first!)
  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number, 'concrete' | 'wood' | 'carpet']> = [
    ['ss_parapet_2f', '2F PARAPET TERRACE', '2F', -14.2, 3.0, -12.0, 14.2, 8.0, 12.0, 'concrete'],
    ['ss_fountain_plaza', 'FOUNTAIN PLAZA', '1F', -12.0, 0, -12.0, 12.0, 3.0, 12.0, 'concrete'],
    ['ss_carpet_souk', 'CARPET SOUK', '1F', -20.0, 0, -20.0, -12.0, 4.4, -12.0, 'carpet'],
    ['ss_checkpoint', 'CHECKPOINT COURTYARD', '1F', 12.0, 0, -20.0, 20.0, 4.4, -12.0, 'concrete'],
    ['ss_mosque_arcade', 'OLD MOSQUE ARCADE', '1F', -20.0, 0, 12.0, -12.0, 4.4, 20.0, 'concrete'],
    ['ss_supply_bazaar', 'SUPPLY BAZAAR', '1F', 12.0, 0, 12.0, 20.0, 4.4, 20.0, 'wood'],
    ['ss_north_bazaar', 'NORTH SOUK ALLEY', '1F', -24.8, 0, -24.8, 24.8, 8.0, 0.0, 'concrete'],
    ['ss_south_bazaar', 'SOUTH SOUK ALLEY', '1F', -24.8, 0, 0.0, 24.8, 8.0, 24.8, 'concrete'],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1, surface] of rooms) {
    b.addRoom({
      id,
      calloutName,
      floor,
      min: [x0, y0, z0],
      max: [x1, y1, z1],
      surface,
    });
  }

  // Open archway acoustic portals linking all 8 zones seamlessly (in addition to soft walls, barricades & vents)
  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['p_plaza_n', 'ss_fountain_plaza', 'ss_north_bazaar', [0.0, 1.5, -12.0]],
    ['p_plaza_s', 'ss_fountain_plaza', 'ss_south_bazaar', [0.0, 1.5, 12.0]],
    ['p_plaza_wn', 'ss_fountain_plaza', 'ss_north_bazaar', [-12.0, 1.5, -6.0]],
    ['p_plaza_en', 'ss_fountain_plaza', 'ss_north_bazaar', [12.0, 1.5, -6.0]],
    ['p_plaza_ws', 'ss_fountain_plaza', 'ss_south_bazaar', [-12.0, 1.5, 6.0]],
    ['p_plaza_es', 'ss_fountain_plaza', 'ss_south_bazaar', [12.0, 1.5, 6.0]],
    ['p_plaza_2f', 'ss_fountain_plaza', 'ss_parapet_2f', [0.0, 3.2, 0.0]],
    ['p_stair_w', 'ss_north_bazaar', 'ss_parapet_2f', [-13.1, 2.2, -5.6]],
    ['p_stair_e', 'ss_south_bazaar', 'ss_parapet_2f', [13.1, 2.2, 5.6]],
    ['p_nw_n', 'ss_carpet_souk', 'ss_north_bazaar', [-16.2, 1.5, -20.0]],
    ['p_nw_w', 'ss_carpet_souk', 'ss_north_bazaar', [-20.0, 1.5, -16.5]],
    ['p_nw_e', 'ss_carpet_souk', 'ss_north_bazaar', [-12.0, 1.5, -14.4]],
    ['p_nw_s', 'ss_carpet_souk', 'ss_north_bazaar', [-17.9, 1.5, -12.0]],
    ['p_ne_n', 'ss_checkpoint', 'ss_north_bazaar', [16.1, 1.5, -20.0]],
    ['p_ne_e', 'ss_checkpoint', 'ss_north_bazaar', [20.0, 1.5, -16.5]],
    ['p_ne_w', 'ss_checkpoint', 'ss_north_bazaar', [12.0, 1.5, -15.8]],
    ['p_ne_s', 'ss_checkpoint', 'ss_north_bazaar', [17.9, 1.5, -12.0]],
    ['p_sw_s', 'ss_mosque_arcade', 'ss_south_bazaar', [-16.2, 1.5, 20.0]],
    ['p_sw_w', 'ss_mosque_arcade', 'ss_south_bazaar', [-20.0, 1.5, 16.5]],
    ['p_sw_e', 'ss_mosque_arcade', 'ss_south_bazaar', [-12.0, 1.5, 15.8]],
    ['p_sw_n', 'ss_mosque_arcade', 'ss_south_bazaar', [-17.9, 1.5, 12.0]],
    ['p_se_s', 'ss_supply_bazaar', 'ss_south_bazaar', [16.1, 1.5, 20.0]],
    ['p_se_e', 'ss_supply_bazaar', 'ss_south_bazaar', [20.0, 1.5, 16.5]],
    ['p_se_w', 'ss_supply_bazaar', 'ss_south_bazaar', [12.0, 1.5, 15.8]],
    ['p_se_n', 'ss_supply_bazaar', 'ss_south_bazaar', [17.9, 1.5, 12.0]],
    ['p_ring_w_mid', 'ss_north_bazaar', 'ss_south_bazaar', [-22.5, 1.5, 0.0]],
    ['p_ring_e_mid', 'ss_north_bazaar', 'ss_south_bazaar', [22.5, 1.5, 0.0]],
  ];
  for (const [id, roomA, roomB, pos] of openPortals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  // =========================================================================
  // 10. 16 SPAWNS (8 ATTACKER + 8 DEFENDER), DRONE SPAWNS, SITE PAIR & 24 WAYPOINTS
  // =========================================================================
  // Every spawn is grounded at `y = 0.05`, faces a clear open lane, and stays >= 2.2m clear of EVERY collider!
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'ss_sp_nw_corner', label: 'NORTH-WEST RING', team: 'attacker', position: new Vector3(-22.5, 0.05, -22.5), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_n_ring_w', label: 'NORTH RING WEST', team: 'attacker', position: new Vector3(-8.0, 0.05, -22.5), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_w_ring_n', label: 'WEST RING NORTH', team: 'attacker', position: new Vector3(-22.5, 0.05, -8.0), yawRad: Math.PI },
    { id: 'ss_sp_w_ring_mid', label: 'WEST RING MID', team: 'attacker', position: new Vector3(-22.5, 0.05, 4.0), yawRad: 0 },
    { id: 'ss_sp_sw_corner', label: 'SOUTH-WEST RING', team: 'attacker', position: new Vector3(-22.5, 0.05, 22.5), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_n_alley_w', label: 'NORTH SOUK WEST', team: 'attacker', position: new Vector3(-8.4, 0.05, -16.0), yawRad: -Math.PI * 0.75 },
    { id: 'ss_sp_w_lane_n', label: 'WEST MARKET NORTH', team: 'attacker', position: new Vector3(-17.2, 0.05, -6.5), yawRad: Math.PI },
    { id: 'ss_sp_s_alley_w', label: 'SOUTH SOUK WEST', team: 'attacker', position: new Vector3(-7.5, 0.05, 16.0), yawRad: -Math.PI * 0.25 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'ss_sp_se_corner', label: 'SOUTH-EAST RING', team: 'defender', position: new Vector3(22.5, 0.05, 22.5), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_s_ring_e', label: 'SOUTH RING EAST', team: 'defender', position: new Vector3(8.0, 0.05, 22.5), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_e_ring_s', label: 'EAST RING SOUTH', team: 'defender', position: new Vector3(22.5, 0.05, 8.0), yawRad: 0 },
    { id: 'ss_sp_e_ring_mid', label: 'EAST RING MID', team: 'defender', position: new Vector3(22.5, 0.05, -4.0), yawRad: Math.PI },
    { id: 'ss_sp_ne_corner', label: 'NORTH-EAST RING', team: 'defender', position: new Vector3(22.5, 0.05, -22.5), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_s_alley_e', label: 'SOUTH SOUK EAST', team: 'defender', position: new Vector3(8.4, 0.05, 16.0), yawRad: Math.PI * 0.25 },
    { id: 'ss_sp_e_lane_s', label: 'EAST MARKET SOUTH', team: 'defender', position: new Vector3(17.2, 0.05, 6.5), yawRad: 0 },
    { id: 'ss_sp_n_alley_e', label: 'NORTH SOUK EAST', team: 'defender', position: new Vector3(7.5, 0.05, -16.0), yawRad: Math.PI * 0.75 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-22.2, 0.14, -22.2), yawRad: -Math.PI * 0.75 },
    { pos: new Vector3(22.2, 0.14, -22.2), yawRad: Math.PI * 0.75 },
    { pos: new Vector3(-22.2, 0.14, 22.2), yawRad: -Math.PI * 0.25 },
    { pos: new Vector3(22.2, 0.14, 22.2), yawRad: Math.PI * 0.25 },
  );

  b.addSitePair(
    {
      id: 'ss_core',
      label: 'Fountain Courtyard & Parapet Loops',
      floorLabel: '1F',
      siteA: { callout: '1F · FOUNTAIN PLAZA', floor: '1F', center: new Vector3(-4.6, 0, -4.6), radiusM: 3.6 },
      siteB: { callout: '1F · FOUNTAIN PLAZA', floor: '1F', center: new Vector3(4.6, 0, 4.6), radiusM: 3.6 },
      defenderSpawns,
    },
    false,
  );

  // 24 Tactical Waypoints (18 on 1F + 6 on 2F Parapet Terraces, strictly >= 1.44m clear of EVERY collider!)
  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    // 18 Ground-Floor Continuous Loop Waypoints
    ['wp_ring_nw', '1F', 'roam', -22.5, 0, -22.5],
    ['wp_ring_n', '1F', 'roam', 0.0, 0, -22.5],
    ['wp_ring_ne', '1F', 'roam', 22.5, 0, -22.5],
    ['wp_ring_e', '1F', 'roam', 22.5, 0, 0.0],
    ['wp_ring_se', '1F', 'roam', 22.5, 0, 22.5],
    ['wp_ring_s', '1F', 'roam', 0.0, 0, 22.5],
    ['wp_ring_sw', '1F', 'roam', -22.5, 0, 22.5],
    ['wp_ring_w', '1F', 'roam', -22.5, 0, 0.0],
    ['wp_carpet_souk', '1F', 'approach', -15.8, 0, -15.8],
    ['wp_checkpoint_n', '1F', 'approach', 16.0, 0, -18.2],
    ['wp_mosque_ctr', '1F', 'approach', -15.9, 0, 15.9],
    ['wp_supply_w', '1F', 'approach', 13.6, 0, 15.8],
    ['wp_alley_n', '1F', 'approach', 0.0, 0, -13.6],
    ['wp_alley_s', '1F', 'approach', 0.0, 0, 13.6],
    ['wp_lane_w', '1F', 'approach', -17.2, 0, -5.8],
    ['wp_lane_e', '1F', 'approach', 17.2, 0, 5.8],
    ['wp_plaza_n', '1F', 'anchor', 0.0, 0, -5.8],
    ['wp_plaza_s', '1F', 'anchor', 0.0, 0, 5.8],
    // 6 Rooftop 2F Parapet Terrace Loop Waypoints (`y = 3.20m`)
    ['wp_2f_nw', '2F', 'roam', -5.5, ROOF_Y, -10.2],
    ['wp_2f_ne', '2F', 'roam', 5.5, ROOF_Y, -10.2],
    ['wp_2f_w', '2F', 'anchor', -10.2, ROOF_Y, 0.0],
    ['wp_2f_e', '2F', 'anchor', 10.2, ROOF_Y, 0.0],
    ['wp_2f_sw', '2F', 'roam', -5.5, ROOF_Y, 10.2],
    ['wp_2f_se', '2F', 'roam', 5.5, ROOF_Y, 10.2],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(0, 1.6, 0),
    initialSitePairIndex,
  });
}
