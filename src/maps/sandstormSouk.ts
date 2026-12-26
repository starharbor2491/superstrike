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
 * MIRAGE (`sandstorm_souk`) — 56m x 48m Iconic Asymmetric Desert Kasbah & Grand Bazaar
 * (X in [-28..+28], Z in [-24..+24], E-W Elongated!)
 *
 * Inspired by CS2 Mirage / Dust2 + CoD Crash / Khandor Hideout with ZERO dead ends:
 * - Center Sunlit Fountain Plaza (X -9.5..+9.5, Z -8.5..+8.5): Open golden-hour courtyard square
 *   anchored by the carved marble & bronze Fountain Monument at center, ringed by low destructible
 *   sandstone plaza walls (`materialKind: 'sandstone'`) and diagonal sandbag bunker arcs.
 * - West Kasbah Palace & Elevated Sniper Balcony (X -28..-10.8, Z -16..+14.8): Two-story sandstone
 *   palace terrace (y = 3.3m) with arched colonnade overlooking Mid Plaza, destructible sandstone
 *   parapets (`materialKind: 'sandstone'`), 1F shaded colonnade undercroft, and twin broad 3.0m
 *   stone staircases (slope 0.516) on North & South.
 * - North Covered Grand Souk Alley (X -20..+22, Z -24..-10): Shaded desert market under alternating
 *   indigo & saffron woven canopies and cedar pergola rafters, lined with destructible wooden
 *   merchant stalls (`materialKind: 'wood'`), terracotta brick arch piers (`materialKind: 'brick'`),
 *   supply crates, wooden barricade shortcut, and hanging brass lanterns.
 * - East Mosque Courtyard & Minaret Pass (X +11..+28, Z -12..+16): Stepped sunlit yard with high
 *   destructible sandstone pillars (`materialKind: 'sandstone'`), fortified sandbag checkpoints,
 *   Mosque Connector House with soft drywall interior shortcuts, elevated 2F Sniper Connector Deck
 *   (y = 3.3m) with dual 3.0m staircases, and skyline Minaret spire.
 * - South Fortified Convoy Street (X -24..+24, Z +12..+24): Wide sun-baked desert street featuring
 *   a parked armored SWAT BearCat, destructible concrete jersey barriers (`materialKind: 'concrete'`),
 *   brick roadside shop walls (`materialKind: 'brick'`), and corrugated sheet-metal shutter gates
 *   (`materialKind: 'metal'`).
 */
export function buildSandstormSoukMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'sandstorm_souk', assetRegistry);

  // Subtle warm golden-hour desert atmospheric haze preserving crisp contrast at 56m
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0038;
  scene.fogColor = new Color3(0.85, 0.73, 0.56);

  // =========================================================================
  // 1. GOLDEN-HOUR MEDITERRANEAN & DESERT PBR MATERIAL PALETTE (<= 11 BUCKETS)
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

  // Bucket 1: Sunlit warm desert sandstone cobblestone pavers
  const sandstoneFloor = registerForged(
    'sandstone_floor',
    'wet_concrete_floor',
    { baseHex: '#cca97e', accentHex: '#7f6445', seed: 19, size: 256, normalStrength: 1.50, uvScale: 0.72 },
    false,
  );
  sandstoneFloor.roughness = 0.88;
  sandstoneFloor.specularIntensity = 0.18;
  sandstoneFloor.metallic = 0.02;

  // Bucket 2: Sun-bleached pale desert plaster fortress walls (high readability!)
  const plasterStucco = registerForged(
    'plaster_stucco',
    'formwork_concrete',
    { baseHex: '#e6d2b3', accentHex: '#9d815d', seed: 37, size: 256, normalStrength: 2.0, uvScale: 0.58 },
    true,
  );
  plasterStucco.roughness = 0.86;
  plasterStucco.specularIntensity = 0.20;

  // Bucket 3: Carved golden ochre sandstone ashlar masonry (parapets, piers, Kasbah arches)
  const sandstoneMasonry = registerForged(
    'sandstone_masonry',
    'tactical_brick',
    { baseHex: '#c99d6a', accentHex: '#664b30', seed: 67, size: 256, normalStrength: 2.9, uvScale: 0.78 },
    true,
  );
  sandstoneMasonry.roughness = 0.85;
  sandstoneMasonry.specularIntensity = 0.22;

  // Bucket 4: Warm terracotta desert brick (Grand Souk arches, Convoy shop walls & cornice bands!)
  const terracottaBrick = registerForged(
    'terracotta_brick',
    'tactical_brick',
    { baseHex: '#b65b3d', accentHex: '#5a2819', seed: 89, size: 256, normalStrength: 2.8, uvScale: 0.82 },
    true,
  );
  terracottaBrick.roughness = 0.84;
  terracottaBrick.specularIntensity = 0.22;

  // Bucket 5: Weathered desert cedar wood (merchant stalls, shade pergolas, stair handrails)
  const cedarWood = registerForged(
    'cedar_wood',
    'plywood_softwall',
    { baseHex: '#6a4428', accentHex: '#2f1c0f', seed: 109, size: 256, normalStrength: 2.5, uvScale: 0.85 },
    true,
  );
  cedarWood.roughness = 0.78;
  cedarWood.specularIntensity = 0.24;

  // Bucket 6: Sun-faded corrugated shutter steel & wrought-iron hardware
  const shutterSteel = registerForged(
    'shutter_steel',
    'corrugated_steel',
    { baseHex: '#566470', accentHex: '#272e36', seed: 131, size: 256, normalStrength: 2.2, uvScale: 0.90 },
    true,
  );
  shutterSteel.roughness = 0.56;
  shutterSteel.metallic = 0.62;

  // Bucket 7: Sun-baked dusty street concrete (Convoy Road & destructible jersey barriers)
  const convoyConcrete = registerForged(
    'convoy_concrete',
    'formwork_concrete',
    { baseHex: '#9d9589', accentHex: '#5c554c', seed: 157, size: 256, normalStrength: 2.1, uvScale: 0.68 },
    true,
  );
  convoyConcrete.roughness = 0.88;
  convoyConcrete.specularIntensity = 0.18;

  // Bucket 8 & 9: Woven Moroccan Indigo & Saffron-Crimson Market Canopies & Rugs
  const indigoCanopy = b.makeMaterial('indigo_canopy', 'carpet', '#224472', '#172e4f', 0.92, 0.0, 1.0, true);
  const saffronCanopy = b.makeMaterial('saffron_canopy', 'carpet', '#cc7a22', '#9b3326', 0.92, 0.0, 1.0, true);

  // Bucket 10: Mediterranean Cypress/Olive greenery fallback for planters
  const cypressFoliage = b.makeMaterial('cypress_foliage', 'grass', '#3c6238', '#223a1f', 0.88, 0.0, 1.2, true);

  // Bucket 11: Warm HDR amber-gold souk lantern emissive
  const lanternGlow = new StandardMaterial('ss_lantern_glow', scene);
  lanternGlow.emissiveColor = new Color3(2.85, 1.92, 0.76);
  lanternGlow.diffuseColor = Color3.Black();
  lanternGlow.specularColor = Color3.Black();
  lanternGlow.disableLighting = true;
  b.registerMaterial(lanternGlow);

  // Bucket 12: Burnished Moroccan antique brass for hanging souk lanterns & fountain finials (1 shared merged bucket)
  const antiqueBrass = b.makeFlatMaterial('antique_brass', [0.80, 0.62, 0.28], 0.34, 0.82, false);

  // Warm late-afternoon desert sky dome (Mediterranean cobalt zenith -> amber-gold horizon)
  b.addSkyBackdrop('#4670a8', '#dba672', '#ecc89c');

  // Elevations
  const PALACE_Y = 3.30; // West Kasbah Palace 2F Terrace & East 2F Sniper Connector Deck
  const SOFFIT_Y = 3.06;
  const PERIM_H = 6.80;

  // =========================================================================
  // 2. ARCHITECTURAL HELPERS (ZERO Z-FIGHTING, 100% GROUNDED)
  // =========================================================================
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
    b.addSolid(name, x0, y0, z0, x1, y1, z1, plasterStucco, 'concrete', true);
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    if (dx < 0.20 || dz < 0.20) return;
    const thinX = dx < dz;
    const tx0 = thinX ? x0 - 0.030 : x0 + 0.032;
    const tx1 = thinX ? x1 + 0.030 : x1 - 0.032;
    const tz0 = thinX ? z0 + 0.032 : z0 - 0.030;
    const tz1 = thinX ? z1 - 0.032 : z1 + 0.030;
    if (tx1 > tx0 + 0.05 && tz1 > tz0 + 0.05) {
      b.addDeco(`${name}_plinth`, tx0, y0, tz0, tx1, Math.min(y1, y0 + 0.50), tz1, sandstoneMasonry);
      if (y1 - y0 >= 1.5) {
        b.addDeco(`${name}_cap`, tx0, y1 - 0.22, tz0, tx1, y1 + 0.03, tz1, sandstoneMasonry);
      }
      if (withTerracottaBand && y1 - y0 >= 2.6) {
        b.addDeco(`${name}_frieze`, tx0, y1 - 0.56, tz0, tx1, y1 - 0.34, tz1, terracottaBrick);
      }
    }
  };

  const addSandstonePier = (
    name: string,
    cx: number,
    cz: number,
    y0: number,
    y1: number,
    halfW = 0.32,
  ): void => {
    b.addSolid(name, cx - halfW, y0, cz - halfW, cx + halfW, y1, cz + halfW, sandstoneMasonry, 'concrete', true);
    b.addDeco(`${name}_base`, cx - halfW - 0.04, y0, cz - halfW - 0.04, cx + halfW + 0.04, Math.min(y1, y0 + 0.24), cz + halfW + 0.04, sandstoneMasonry);
    b.addDeco(`${name}_cap`, cx - halfW - 0.05, y1 - 0.20, cz - halfW - 0.05, cx + halfW + 0.05, y1 - 0.02, cz + halfW + 0.05, terracottaBrick);
  };

  const addTimberCanopy = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    yBeam: number,
    slatsAlongX: boolean,
    canopyMat: PBRMaterial | null,
    step = 1.15,
  ): void => {
    if (slatsAlongX) {
      b.addDeco(`${name}_str_w`, x0 + 0.04, yBeam - 0.22, z0 + 0.04, x0 + 0.24, yBeam, z1 - 0.04, cedarWood);
      b.addDeco(`${name}_str_e`, x1 - 0.24, yBeam - 0.22, z0 + 0.04, x1 - 0.04, yBeam, z1 - 0.04, cedarWood);
      let idx = 0;
      for (let z = z0 + 0.45; z <= z1 - 0.35; z += step) {
        b.addDeco(`${name}_r_${idx++}`, x0 + 0.02, yBeam, z - 0.07, x1 - 0.02, yBeam + 0.16, z + 0.07, cedarWood);
      }
      if (canopyMat) {
        const zMid = (z0 + z1) * 0.5;
        const halfBand = Math.min(2.2, (z1 - z0) * 0.36);
        b.addDeco(`${name}_awn`, x0 + 0.26, yBeam + 0.17, zMid - halfBand, x1 - 0.26, yBeam + 0.22, zMid + halfBand, canopyMat);
      }
    } else {
      b.addDeco(`${name}_str_n`, x0 + 0.04, yBeam - 0.22, z0 + 0.04, x1 - 0.04, yBeam, z0 + 0.24, cedarWood);
      b.addDeco(`${name}_str_s`, x0 + 0.04, yBeam - 0.22, z1 - 0.24, x1 - 0.04, yBeam, z1 - 0.04, cedarWood);
      let idx = 0;
      for (let x = x0 + 0.45; x <= x1 - 0.35; x += step) {
        b.addDeco(`${name}_r_${idx++}`, x - 0.07, yBeam, z0 + 0.02, x + 0.07, yBeam + 0.16, z1 - 0.02, cedarWood);
      }
      if (canopyMat) {
        const xMid = (x0 + x1) * 0.5;
        const halfBand = Math.min(2.6, (x1 - x0) * 0.38);
        b.addDeco(`${name}_awn`, xMid - halfBand, yBeam + 0.17, z0 + 0.26, xMid + halfBand, yBeam + 0.22, z1 - 0.26, canopyMat);
      }
    }
  };

  // Ornate hanging Moroccan brass & glowing amber souk lantern visual assembly (0 extra DC via merged buckets!)
  const addOrnateBrassLantern = (
    id: string,
    x: number,
    lanternY: number,
    z: number,
    anchorY: number,
  ): void => {
    const chainBottom = lanternY + 0.30;
    if (anchorY > chainBottom + 0.04) {
      b.addCylinder({
        name: `${id}_chain`,
        x,
        y: chainBottom,
        z,
        height: anchorY - chainBottom,
        diameter: 0.032,
        tessellation: 6,
        mat: shutterSteel,
        grounded: true,
        castShadow: false,
      });
    }
    // Fluted Moroccan brass cupola hood
    b.addCylinder({
      name: `${id}_cupola`,
      x,
      y: lanternY + 0.16,
      z,
      height: 0.14,
      diameterTop: 0.06,
      diameterBottom: 0.30,
      tessellation: 8,
      mat: antiqueBrass,
      grounded: true,
      castShadow: false,
    });
    // Glowing octagonal amber glass core
    b.addCylinder({
      name: `${id}_glass`,
      x,
      y: lanternY - 0.12,
      z,
      height: 0.28,
      diameter: 0.19,
      tessellation: 8,
      mat: lanternGlow,
      grounded: true,
      castShadow: false,
    });
    // 4 filigree antique-brass cage ribs framing the amber glass
    for (const [rx, rz, tag] of [
      [-0.105, -0.105, 'nw'],
      [0.105, -0.105, 'ne'],
      [-0.105, 0.105, 'sw'],
      [0.105, 0.105, 'se'],
    ] as const) {
      b.addDeco(
        `${id}_rib_${tag}`,
        x + rx - 0.014,
        lanternY - 0.12,
        z + rz - 0.014,
        x + rx + 0.014,
        lanternY + 0.16,
        z + rz + 0.014,
        antiqueBrass,
        false,
      );
    }
    // Lower brass collar + tapered pendant finial drop
    b.addCylinder({
      name: `${id}_collar`,
      x,
      y: lanternY - 0.18,
      z,
      height: 0.06,
      diameterTop: 0.24,
      diameterBottom: 0.14,
      tessellation: 8,
      mat: antiqueBrass,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `${id}_drop`,
      x,
      y: lanternY - 0.28,
      z,
      height: 0.10,
      diameterTop: 0.09,
      diameterBottom: 0.02,
      tessellation: 8,
      mat: antiqueBrass,
      grounded: true,
      castShadow: false,
    });
  };

  const addSoukLantern = (
    id: string,
    x: number,
    lanternY: number,
    z: number,
    anchorY: number,
    lightColor: [number, number, number],
    intensity: number,
    range: number,
    shootable = false,
  ): void => {
    if (!shootable) {
      addOrnateBrassLantern(id, x, lanternY, z, anchorY);
    }
    b.addRoomLight({
      id,
      position: new Vector3(x, shootable ? anchorY - 0.24 : lanternY - 0.15, z),
      color: lightColor,
      intensity,
      range,
      shootableFixture: shootable,
      ceilingY: anchorY,
      flushMount: true,
      alongX: true,
    });
  };

  // Mitered multi-tone Moroccan woven carpet runner (`0.016m` thin, ZERO coplanar overlap = ZERO Z-fighting!)
  const addMoroccanCarpetRunner = (
    id: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    outerMat: PBRMaterial,
    innerMat: PBRMaterial,
    borderW = 0.28,
  ): void => {
    const y0 = 0.004;
    const y1 = 0.016;
    const minSpan = Math.min(Math.abs(x1 - x0), Math.abs(z1 - z0));
    const bw = Math.min(borderW, minSpan * 0.26);
    const ix0 = x0 + bw;
    const ix1 = x1 - bw;
    const iz0 = z0 + bw;
    const iz1 = z1 - bw;
    // 4 non-overlapping outer border strips + flush inset center field
    b.addDeco(`${id}_bn`, x0, y0, z0, x1, y1, iz0, outerMat, false);
    b.addDeco(`${id}_bs`, x0, y0, iz1, x1, y1, z1, outerMat, false);
    b.addDeco(`${id}_bw`, x0, y0, iz0, ix0, y1, iz1, outerMat, false);
    b.addDeco(`${id}_be`, ix1, y0, iz0, x1, y1, iz1, outerMat, false);
    b.addDeco(`${id}_mid`, ix0, y0, iz0, ix1, y1, iz1, innerMat, false);
  };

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
    b.addSolid(name, x0, yBase, z0, x1, yBase + wallH, z1, plasterStucco, 'concrete', true);
    b.addDeco(`${name}_cope`, x0 + 0.03, yBase + wallH - 0.10, z0 - 0.03, x1 - 0.03, yBase + wallH + 0.03, z1 + 0.03, sandstoneMasonry);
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
    b.addSolid(name, x0, yBase, z0, x1, yBase + wallH, z1, plasterStucco, 'concrete', true);
    b.addDeco(`${name}_cope`, x0 - 0.03, yBase + wallH - 0.10, z0 + 0.03, x1 + 0.03, yBase + wallH + 0.03, z1 - 0.03, sandstoneMasonry);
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

  const addMiragePlaque = (
    name: string,
    x: number,
    y: number,
    z: number,
    yawRad: number,
    title: string,
    accentHex: string,
    width = 2.6,
    height = 0.72,
  ): void => {
    b.addWallSign({
      name,
      x,
      y,
      z,
      yawRad,
      title,
      accentHex,
      width,
      height,
      bgHex: '#231b14',
      textHex: '#f8efe0',
      emissive: false,
      roughness: 0.62,
      metallic: 0.14,
      grime: false,
    });
  };

  // =========================================================================
  // 3. 56m x 48m SANDSTONE FLOOR SLAB, PERIMETER FORTRESS & SKYLINE SILHOUETTE
  // =========================================================================
  b.addSolid('floor_sandstone_main', -28.5, -0.4, -24.5, 28.5, 0.0, 24.5, sandstoneFloor, 'concrete', true);

  // Geometric Terracotta Plaza Border & Carved Sandstone Stepped Fountain Coping Rim + Corner Urn Finials
  b.addDeco('plaza_trim_n', -8.8, 0.004, -8.5, 8.8, 0.016, -8.15, terracottaBrick, false);
  b.addDeco('plaza_trim_s', -8.8, 0.004, 8.15, 8.8, 0.016, 8.5, terracottaBrick, false);
  b.addDeco('plaza_trim_w', -8.8, 0.004, -8.15, -8.45, 0.016, 8.15, terracottaBrick, false);
  b.addDeco('plaza_trim_e', 8.45, 0.004, -8.15, 8.8, 0.016, 8.15, terracottaBrick, false);

  // Stepped sandstone basin coping rim (`Y = 0..0.085` walkable perimeter step + raised corner coping returns)
  b.addDeco('fountain_curb_n', -4.42, 0.004, -4.42, 4.42, 0.085, -3.96, sandstoneMasonry, false);
  b.addDeco('fountain_curb_s', -4.42, 0.004, 3.96, 4.42, 0.085, 4.42, sandstoneMasonry, false);
  b.addDeco('fountain_curb_w', -4.42, 0.004, -3.96, -3.96, 0.085, 3.96, sandstoneMasonry, false);
  b.addDeco('fountain_curb_e', 3.96, 0.004, -3.96, 4.42, 0.085, 3.96, sandstoneMasonry, false);
  // Raised carved corner coping returns leaving 4.30m wide flat cardinal walk approaches on N/S/E/W
  for (const [sx, sz, tag] of [
    [-1, -1, 'nw'],
    [1, -1, 'ne'],
    [-1, 1, 'sw'],
    [1, 1, 'se'],
  ] as const) {
    const xa = sx < 0 ? -4.34 : 2.15;
    const xb = sx < 0 ? -2.15 : 4.34;
    const za = sz < 0 ? -4.34 : 4.00;
    const zb = sz < 0 ? -4.00 : 4.34;
    b.addDeco(`fnt_cope_x_${tag}`, xa, 0.085, za, xb, 0.21, zb, sandstoneMasonry, false);
    b.addDeco(`fnt_cope_xt_${tag}`, xa + 0.04, 0.21, za - 0.02, xb - 0.04, 0.25, zb + 0.02, terracottaBrick, false);

    const zc = sz < 0 ? -4.00 : 2.15;
    const zd = sz < 0 ? -2.15 : 4.00;
    const xc = sx < 0 ? -4.34 : 4.00;
    const xd = sx < 0 ? -4.00 : 4.34;
    b.addDeco(`fnt_cope_z_${tag}`, xc, 0.085, zc, xd, 0.21, zd, sandstoneMasonry, false);
    b.addDeco(`fnt_cope_zt_${tag}`, xc - 0.02, 0.21, zc + 0.04, xd + 0.02, 0.25, zd - 0.04, terracottaBrick, false);

    // Carved sandstone corner finial pedestal + sculpted antique-brass Moroccan urn finial (`(+-4.22, +-4.22)`)
    const px = sx * 4.22;
    const pz = sz * 4.22;
    b.addSolid(`fnt_ped_${tag}`, px - 0.30, 0.0, pz - 0.30, px + 0.30, 0.76, pz + 0.30, sandstoneMasonry, 'concrete', false, false);
    b.addDeco(`fnt_ped_cap_${tag}`, px - 0.36, 0.76, pz - 0.36, px + 0.36, 0.84, pz + 0.36, terracottaBrick, false);
    b.addCylinder({
      name: `fnt_urn_base_${tag}`,
      x: px,
      y: 0.84,
      z: pz,
      height: 0.08,
      diameterBottom: 0.32,
      diameterTop: 0.20,
      tessellation: 10,
      mat: antiqueBrass,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `fnt_urn_belly_${tag}`,
      x: px,
      y: 0.92,
      z: pz,
      height: 0.16,
      diameterBottom: 0.22,
      diameterTop: 0.36,
      tessellation: 10,
      mat: antiqueBrass,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `fnt_urn_neck_${tag}`,
      x: px,
      y: 1.08,
      z: pz,
      height: 0.12,
      diameterBottom: 0.36,
      diameterTop: 0.12,
      tessellation: 10,
      mat: antiqueBrass,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `fnt_urn_spire_${tag}`,
      x: px,
      y: 1.20,
      z: pz,
      height: 0.18,
      diameterBottom: 0.14,
      diameterTop: 0.02,
      tessellation: 10,
      mat: antiqueBrass,
      grounded: true,
      castShadow: false,
    });
  }

  // South Convoy Road concrete street surface (`Z +14.2..+22.4`)
  b.addDeco('convoy_street_slab', -24.5, 0.003, 14.2, 24.5, 0.009, 22.4, convoyConcrete, false);
  b.addDeco('convoy_curb_n', -24.5, 0.005, 14.0, 24.5, 0.016, 14.22, sandstoneMasonry, false);
  b.addDeco('convoy_curb_s', -24.5, 0.005, 22.38, 24.5, 0.016, 22.60, sandstoneMasonry, false);

  // Outer 56m x 48m Indestructible Desert Fortress Perimeter Shell (`X = +-28`, `Z = +-24`)
  addDesertWall('perim_north', -28.6, 0, -24.6, 28.6, PERIM_H, -24.0, true);
  addDesertWall('perim_south', -28.6, 0, 24.0, 28.6, PERIM_H, 24.6, true);
  addDesertWall('perim_west', -28.6, 0, -24.0, -28.0, PERIM_H, 24.0, true);
  addDesertWall('perim_east', 28.0, 0, -24.0, 28.6, PERIM_H, 24.0, true);

  // Fortress Battlements crowning all 4 perimeter walls
  for (let m = -25.5; m <= 24.5; m += 2.8) {
    b.addDeco(`perim_merl_n_${m}`, m, PERIM_H + 0.03, -24.55, m + 1.25, PERIM_H + 0.72, -24.05, sandstoneMasonry);
    b.addDeco(`perim_merl_s_${m}`, m, PERIM_H + 0.03, 24.05, m + 1.25, PERIM_H + 0.72, 24.55, sandstoneMasonry);
  }
  for (let m = -21.5; m <= 20.5; m += 2.8) {
    b.addDeco(`perim_merl_w_${m}`, -28.55, PERIM_H + 0.03, m, -28.05, PERIM_H + 0.72, m + 1.25, sandstoneMasonry);
    b.addDeco(`perim_merl_e_${m}`, 28.05, PERIM_H + 0.03, m, 28.55, PERIM_H + 0.72, m + 1.25, sandstoneMasonry);
  }

  // 4 Corner Desert Citadel Watchtowers outside `+-28, +-24` + Iconic East Minaret Spire!
  for (const [tx, tz, tag] of [
    [-29.0, -25.0, 'nw'],
    [29.0, -25.0, 'ne'],
    [-29.0, 25.0, 'sw'],
    [29.0, 25.0, 'se'],
  ] as const) {
    b.addDeco(`tower_${tag}_body`, tx - 1.5, 0, tz - 1.5, tx + 1.5, 10.2, tz + 1.5, plasterStucco);
    b.addDeco(`tower_${tag}_band`, tx - 1.58, 8.8, tz - 1.58, tx + 1.58, 9.25, tz + 1.58, terracottaBrick);
    b.addDeco(`tower_${tag}_crown`, tx - 1.62, 10.2, tz - 1.62, tx + 1.62, 10.8, tz + 1.62, sandstoneMasonry);
    b.addDeco(`tower_${tag}_gr1`, tx - 0.45, 7.2, tz - 1.54, tx + 0.45, 8.35, tz + 1.54, shutterSteel);
  }

  // Towering East Mosque Minaret Skyline Landmark (`X = +29.3, Z = +2.2`, rises to 15.5m!)
  b.addDeco('minaret_base', 27.9, 0, 0.4, 30.8, 10.6, 4.0, plasterStucco);
  b.addDeco('minaret_balcony', 27.6, 10.6, 0.1, 31.1, 11.2, 4.3, sandstoneMasonry);
  b.addDeco('minaret_upper', 28.2, 11.2, 0.8, 30.5, 14.2, 3.6, sandstoneMasonry);
  b.addDeco('minaret_band', 28.14, 13.4, 0.74, 30.56, 13.9, 3.66, terracottaBrick);
  b.addCylinder({
    name: 'ss_minaret_cupola',
    x: 29.35,
    y: 15.1,
    z: 2.2,
    height: 1.8,
    diameterTop: 0.25,
    diameterBottom: 2.3,
    tessellation: 12,
    mat: terracottaBrick,
    castShadow: false,
  });

  // =========================================================================
  // 4. CENTER SUNLIT FOUNTAIN PLAZA (`X -9.5..+9.5, Z -8.5..+8.5`)
  // =========================================================================
  // Iconic Carved Marble & Antique-Bronze Multi-Tier Fountain Monument (`prop_embassy_fountain`)
  b.addNeoclassicalFountainMonument('ss_mid_fountain', 0, 0, 0, sandstoneMasonry, shutterSteel, sandstoneFloor);

  // 2 Destructible Low Sandstone Fountain Courtyard Walls (`materialKind: 'sandstone'`, vaultable!)
  b.addDestructibleMaterial({
    id: 'ss_sandstone_plaza_nw',
    x0: -6.8,
    y0: 0,
    z0: -6.2,
    x1: -4.0,
    y1: 1.15,
    z1: -5.5,
    material: sandstoneMasonry,
    materialKind: 'sandstone',
    voxelSizeM: 0.20,
    voxelHp: 75,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'ss_sandstone_plaza_se',
    x0: 4.0,
    y0: 0,
    z0: 5.5,
    x1: 6.8,
    y1: 1.15,
    z1: 6.2,
    material: sandstoneMasonry,
    materialKind: 'sandstone',
    voxelSizeM: 0.20,
    voxelHp: 75,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });

  // Asymmetric Opposing Diagonal Sandbag Bunker Arcs (`prop_sandbags`) in Mid Plaza
  b.addSketchfabSandbags('ss_sb_plaza_ne', 5.4, 0, -5.6, Math.PI * 0.25, 1.0, true);
  b.addSketchfabSandbags('ss_sb_plaza_sw', -5.4, 0, 5.6, Math.PI * 0.25, 1.0, true);

  // Mediterranean Cypress/Olive Green Planters flanking outer courtyards
  b.addBoxwoodPlanter('ss_planter_nw', -26.2, 0, -23.4, -22.8, -22.2, sandstoneMasonry, terracottaBrick, cypressFoliage);
  b.addBoxwoodPlanter('ss_planter_sw_palace', -10.4, 0, 8.6, -9.2, 10.6, sandstoneMasonry, terracottaBrick, cypressFoliage);
  b.addBoxwoodPlanter('ss_planter_east_n', 26.4, 0, -9.6, 27.6, -6.4, sandstoneMasonry, terracottaBrick, cypressFoliage);
  b.addBoxwoodPlanter('ss_planter_east_s', 26.4, 0, 8.2, 27.6, 11.4, sandstoneMasonry, terracottaBrick, cypressFoliage);

  // =========================================================================
  // 5. WEST KASBAH PALACE & ELEVATED SNIPER BALCONY (`X -21.4..-10.8, Z -10..+8.4`)
  // =========================================================================
  // 1F Shaded Palace Colonnade Hall (`y = 0..3.06m`) — completely open arched bays on all 4 sides!
  const palacePiers: Array<[string, number, number]> = [
    ['pal_p_nw', -21.0, -9.6],
    ['pal_p_nm', -16.1, -9.6],
    ['pal_p_ne', -11.2, -9.6],
    ['pal_p_w1', -21.0, -3.6],
    ['pal_p_c1', -16.1, -3.6],
    ['pal_p_e1', -11.2, -3.6],
    ['pal_p_w2', -21.0, 2.4],
    ['pal_p_c2', -16.1, 2.4],
    ['pal_p_e2', -11.2, 2.4],
    ['pal_p_sw', -21.0, 8.0],
    ['pal_p_sm', -16.1, 8.0],
    ['pal_p_se', -11.2, 8.0],
  ];
  for (const [id, px, pz] of palacePiers) {
    addSandstonePier(id, px, pz, 0, SOFFIT_Y, 0.34);
  }
  // Terracotta 1F Palace Colonnade arch lintels & layered woven Moroccan carpet runners (0.016m thin, ZERO Z-fighting!)
  b.addDeco('pal_arch_e', -11.38, 2.74, -9.4, -11.02, SOFFIT_Y, 7.8, terracottaBrick);
  b.addDeco('pal_arch_w', -21.18, 2.74, -9.4, -20.82, SOFFIT_Y, 7.8, terracottaBrick);
  addMoroccanCarpetRunner('pal_carpet_1f', -19.2, -6.2, -13.0, 4.6, saffronCanopy, indigoCanopy, 0.42);
  addMoroccanCarpetRunner('pal_carpet_n', -19.2, -8.6, -13.0, -6.6, indigoCanopy, saffronCanopy, 0.28);
  addMoroccanCarpetRunner('pal_carpet_s', -19.2, 5.0, -13.0, 7.0, indigoCanopy, saffronCanopy, 0.28);
  b.addVaultCover('pal_1f_bench', -16.5, 0, -1.8, -15.7, 0.92, 0.8, sandstoneMasonry, 'x', 'concrete');

  // 2F Sandstone Palace Terrace Slab (`PALACE_Y = 3.30m`)
  b.addSolid('palace_2f_deck', -21.4, SOFFIT_Y, -10.0, -10.8, PALACE_Y, 8.4, sandstoneFloor, 'concrete', true);
  b.addDeco('palace_fas_e', -10.84, SOFFIT_Y - 0.04, -9.96, -10.74, PALACE_Y + 0.02, 8.36, terracottaBrick);
  b.addDeco('palace_fas_n', -21.36, SOFFIT_Y - 0.04, -10.06, -10.84, PALACE_Y + 0.02, -9.96, sandstoneMasonry);
  b.addDeco('palace_fas_s', -21.36, SOFFIT_Y - 0.04, 8.36, -10.84, PALACE_Y + 0.02, 8.46, sandstoneMasonry);

  // 2F Arched Sandstone Balcony Colonnade (`X = -11.1`, `y = 3.3..6.35m`) & Rear Shade Pergola
  for (const [id, pz] of [
    ['pal2_col_n', -9.6],
    ['pal2_col_mn', -2.7],
    ['pal2_col_ms', 1.9],
    ['pal2_col_s', 8.0],
  ] as const) {
    addSandstonePier(id, -11.1, pz, PALACE_Y, 6.35, 0.28);
  }
  b.addDeco('pal2_colonnade_beam', -11.38, 5.66, -9.8, -10.82, 6.42, 8.2, terracottaBrick);
  b.addDeco('pal2_colonnade_cap', -11.44, 6.42, -9.86, -10.76, 6.60, 8.26, sandstoneMasonry);
  // Rear 2F shade pergola over West half of Palace Terrace (`X -21.2..-16.2`)
  for (const [id, px, pz] of [
    ['pal2_perg_nw', -21.0, -9.6],
    ['pal2_perg_sw', -21.0, 8.0],
    ['pal2_perg_nm', -16.2, -9.6],
    ['pal2_perg_sm', -16.2, 8.0],
  ] as const) {
    addSandstonePier(id, px, pz, PALACE_Y, 6.20, 0.26);
  }
  addTimberCanopy('pal2_rear_pergola', -21.2, -9.8, -16.0, 8.2, 6.20, true, indigoCanopy, 1.35);

  // 2 Destructible Sandstone Palace Parapet Cover Walls (`materialKind: 'sandstone'`, overlooking Mid Plaza!)
  b.addDestructibleMaterial({
    id: 'ss_palace_parapet_n',
    x0: -11.35,
    y0: PALACE_Y,
    z0: -8.8,
    x1: -10.80,
    y1: PALACE_Y + 1.12,
    z1: -3.0,
    material: sandstoneMasonry,
    materialKind: 'sandstone',
    voxelSizeM: 0.20,
    voxelHp: 75,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'x',
  });
  b.addDestructibleMaterial({
    id: 'ss_palace_parapet_s',
    x0: -11.35,
    y0: PALACE_Y,
    z0: 2.2,
    x1: -10.80,
    y1: PALACE_Y + 1.12,
    z1: 7.6,
    material: sandstoneMasonry,
    materialKind: 'sandstone',
    voxelSizeM: 0.20,
    voxelHp: 75,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'x',
  });
  // Center 2F Palace Sandbag Sniper Nest between the two destructible parapets
  b.addSketchfabSandbags('ss_sb_palace_2f', -11.4, PALACE_Y, -0.4, Math.PI * 0.5, 0.95, true);

  // 2F Palace Outer Crenellated Parapets leaving 3.0m OPEN stair landings at `X [-20.4..-17.4]` North & South!
  addCrenellatedParapetZ('pal2_par_w', -21.4, -21.02, -10.0, 8.4, PALACE_Y);
  addCrenellatedParapetX('pal2_par_nw', -21.4, -20.4, -10.0, -9.62, PALACE_Y);
  addCrenellatedParapetX('pal2_par_ne', -17.4, -10.8, -10.0, -9.62, PALACE_Y);
  addCrenellatedParapetX('pal2_par_sw', -21.4, -20.4, 8.02, 8.4, PALACE_Y);
  addCrenellatedParapetX('pal2_par_se', -17.4, -10.8, 8.02, 8.4, PALACE_Y);

  // Twin Broad Stone Courtyard Staircases (`width = 3.0m`, `run = 6.4m`, `rise = 3.3m`, slope `0.516 <= 0.55`!)
  b.addStaircase({
    name: 'ss_kasbah_stairs_north',
    x0: -20.4,
    z0: -16.4,
    x1: -17.4,
    z1: -10.0,
    yLow: 0,
    yHigh: PALACE_Y,
    riseAxis: '+z',
    treadMat: sandstoneMasonry,
    railMat: cedarWood,
    surface: 'concrete',
    railSides: 'both',
  });
  b.addSolid('kasbah_stairs_n_soffit', -20.36, 0, -13.3, -17.44, 1.50, -10.05, plasterStucco, 'concrete', true);

  b.addStaircase({
    name: 'ss_kasbah_stairs_south',
    x0: -20.4,
    z0: 8.4,
    x1: -17.4,
    z1: 14.8,
    yLow: 0,
    yHigh: PALACE_Y,
    riseAxis: '-z',
    treadMat: sandstoneMasonry,
    railMat: cedarWood,
    surface: 'concrete',
    railSides: 'both',
  });
  b.addSolid('kasbah_stairs_s_soffit', -20.36, 0, 8.45, -17.44, 1.50, 11.7, plasterStucco, 'concrete', true);

  // Clean Plaques on Kasbah Palace overlooking Mid Plaza & North Courtyard
  addMiragePlaque('fountain_plaza', -10.76, 6.04, -0.4, Math.PI * 0.5, 'FOUNTAIN PLAZA', '#d97706', 2.6, 0.56);
  addMiragePlaque('kasbah_palace', -14.1, 3.83, -10.06, 0, 'KASBAH PALACE', '#d97706', 2.6, 0.58);

  // West Outer Kasbah Boulevard Cover (`X -28..-21.4`)
  b.addSketchfabSandbags('ss_sb_west_n', -24.6, 0, -10.4, 0.14, 1.0, true);
  b.addSketchfabSandbags('ss_sb_west_s', -24.6, 0, 6.4, -0.14, 1.0, true);
  b.addSketchfabPalletCrates('ss_pc_west_mid', -26.6, 0, -1.2, 0.10, 1.0, true);

  // =========================================================================
  // 6. NORTH COVERED GRAND SOUK ALLEY (`X -20..+22, Z -24..-10`)
  // =========================================================================
  // Overhead Alternating Indigo & Saffron Market Canopies + Dark Cedar Pergolas (`y = 4.2m`)
  for (const [tag, x0, z0, x1, z1, mat] of [
    ['souk_bay_w', -15.4, -22.8, -7.2, -15.4, indigoCanopy],
    ['souk_bay_c', -5.8, -22.8, 5.8, -15.4, saffronCanopy],
    ['souk_bay_e', 7.2, -22.8, 15.8, -15.4, indigoCanopy],
    ['souk_mid_arch', -5.4, -15.0, 5.4, -10.2, saffronCanopy],
  ] as const) {
    addTimberCanopy(tag, x0, z0, x1, z1, 4.20, false, mat, 1.25);
  }
  // Slender perimeter cedar pergola corner support posts along North Souk bays (anchored flush to ground!)
  for (const [tag, px, pz] of [
    ['sp_w1', -15.2, -22.6],
    ['sp_w2', -15.2, -15.6],
    ['sp_w3', -7.4, -22.6],
    ['sp_w4', -7.4, -15.6],
    ['sp_e1', 7.4, -22.6],
    ['sp_e2', 7.4, -15.6],
    ['sp_e3', 15.6, -22.6],
    ['sp_e4', 15.6, -15.6],
  ] as const) {
    b.addSolid(`souk_post_${tag}`, px - 0.14, 0, pz - 0.14, px + 0.14, 4.20, pz + 0.14, cedarWood, 'wood_stud', true);
  }

  // Layered Woven Cobalt & Crimson-Saffron Bazaar Carpet Runners along Grand Souk Walkways (0.016m thin, ZERO Z-fighting!)
  addMoroccanCarpetRunner('souk_rug_w', -13.6, -21.2, -9.2, -16.8, indigoCanopy, saffronCanopy, 0.34);
  addMoroccanCarpetRunner('souk_rug_c', -3.4, -14.8, 3.4, -10.6, saffronCanopy, indigoCanopy, 0.36);
  addMoroccanCarpetRunner('souk_rug_e', 9.2, -21.2, 13.6, -16.8, indigoCanopy, saffronCanopy, 0.34);
  // Long Grand Souk East-West bazaar walkway carpet runners cleanly framing the merchant alley
  addMoroccanCarpetRunner('souk_walk_w', -14.8, -16.5, -6.4, -15.1, indigoCanopy, saffronCanopy, 0.24);
  addMoroccanCarpetRunner('souk_walk_e', 6.4, -16.5, 14.8, -15.1, indigoCanopy, saffronCanopy, 0.24);

  // 3 Destructible Wooden Merchant Stalls (`materialKind: 'wood'`)
  b.addDestructibleMaterial({
    id: 'ss_wood_stall_w',
    x0: -11.6,
    y0: 0,
    z0: -19.2,
    x1: -8.0,
    y1: 1.24,
    z1: -18.1,
    material: cedarWood,
    materialKind: 'wood',
    voxelSizeM: 0.20,
    voxelHp: 38,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'ss_wood_stall_c',
    x0: -2.0,
    y0: 0,
    z0: -18.0,
    x1: 2.0,
    y1: 2.35,
    z1: -17.2,
    material: cedarWood,
    materialKind: 'wood',
    voxelSizeM: 0.22,
    voxelHp: 38,
    includeRebar: true,
    castShadow: false,
  });
  b.addDestructibleMaterial({
    id: 'ss_wood_stall_e',
    x0: 8.4,
    y0: 0,
    z0: -19.2,
    x1: 12.0,
    y1: 1.24,
    z1: -18.1,
    material: cedarWood,
    materialKind: 'wood',
    voxelSizeM: 0.20,
    voxelHp: 38,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });

  // 2 Destructible Terracotta Brick Market Arch Piers (`materialKind: 'brick'`) framing Grand Souk Plaza Arch!
  b.addDestructibleMaterial({
    id: 'ss_brick_souk_w',
    x0: -6.0,
    y0: 0,
    z0: -13.0,
    x1: -5.2,
    y1: 3.05,
    z1: -10.0,
    material: terracottaBrick,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 95,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleMaterial({
    id: 'ss_brick_souk_e',
    x0: 5.2,
    y0: 0,
    z0: -13.0,
    x1: 6.0,
    y1: 3.05,
    z1: -10.0,
    material: terracottaBrick,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 95,
    includeRebar: true,
    castShadow: true,
  });
  // Grand Terracotta Arch Header bridging the two brick piers above Fountain Plaza North Gate (`y = 3.05..4.10m`)
  b.addSolid('souk_arch_hdr', -6.1, 3.05, -10.55, 6.1, 4.10, -9.95, terracottaBrick, 'concrete', false);
  b.addDeco('souk_arch_cope', -6.2, 4.08, -10.62, 6.2, 4.24, -9.88, sandstoneMasonry);
  addMiragePlaque('grand_souk', 0.0, 3.58, -9.90, Math.PI, 'GRAND SOUK', '#ea580c', 2.8, 0.64);

  // NE Bazaar Partition with 3.4m Open Arch + Wooden Plank Barricade (`ss_bar_souk_ne`) + Drone Vent!
  b.addWallWithDroneVent({
    name: 'ss_vent_souk_ne',
    x0: 16.2,
    z0: -24.0,
    x1: 16.7,
    z1: -21.8,
    y0: 0,
    y1: 3.9,
    ventOffsetAlongWall: 1.1,
    mat: plasterStucco,
    trimMat: shutterSteel,
    roomExt: 'ss_east_courtyard',
    roomInt: 'ss_grand_souk',
    extNormal: new Vector3(1, 0, 0),
  });
  b.addSolid('souk_ne_arch_hdr', 16.2, 3.10, -21.8, 16.7, 3.9, -18.4, terracottaBrick, 'concrete', false);
  addDesertWall('souk_ne_mid', 16.2, 0, -18.4, 16.7, 3.9, -17.8, false);
  b.addSolid('souk_ne_bar_hdr', 16.2, 2.20, -17.8, 16.7, 3.9, -16.4, sandstoneMasonry, 'concrete', false);
  b.addBarricade({
    id: 'ss_bar_souk_ne',
    position: new Vector3(16.45, 0, -17.1),
    yawRad: Math.PI * 0.5,
    width: 1.40,
    height: 2.20,
    roomA: 'ss_grand_souk',
    roomB: 'ss_east_courtyard',
  });

  // Grand Souk Crate Stacks (`prop_pallet_crates`)
  b.addSketchfabPalletCrates('ss_pc_souk_w', -13.8, 0, -21.4, 0.16, 1.0, true);
  b.addSketchfabPalletCrates('ss_pc_souk_nw', -9.2, 0, -13.6, -0.22, 1.0, true);
  b.addSketchfabPalletCrates('ss_pc_souk_ne', 9.2, 0, -13.6, 0.24, 1.0, true);
  b.addSketchfabPalletCrates('ss_pc_souk_e', 13.8, 0, -21.4, -0.14, 1.0, true);

  // =========================================================================
  // 7. EAST MOSQUE COURTYARD, CONNECTOR HOUSE & 2F SNIPER DECK (`X +11..+28`)
  // =========================================================================
  // East Mosque Connector Building 1F Walls (`X +11.0..+19.0, Z -10.0..+6.4`, height `SOFFIT_Y = 3.06m`)
  // North wall (`Z = -10.0`): 3.8m Wide Open Archway `X [+12.6..+16.4]` + Drone Vent!
  addDesertWall('east_h_n_w', 10.8, 0, -10.25, 12.6, SOFFIT_Y, -9.75, false);
  b.addWallWithDroneVent({
    name: 'ss_vent_east_n',
    x0: 16.4,
    z0: -10.25,
    x1: 19.2,
    z1: -9.75,
    y0: 0,
    y1: SOFFIT_Y,
    ventOffsetAlongWall: 1.4,
    mat: plasterStucco,
    trimMat: shutterSteel,
    roomExt: 'ss_grand_souk',
    roomInt: 'ss_mosque_house',
    extNormal: new Vector3(0, 0, -1),
  });

  // West wall (`X = +11.0`, facing Fountain Plaza): Soft Wall `ss_soft_house_w` + 3.4m Open Plaza Arch!
  addDesertWall('east_h_w_n', 10.75, 0, -9.75, 11.25, SOFFIT_Y, -7.6, false);
  b.addSoftWall({
    id: 'ss_soft_house_w',
    position: new Vector3(11.0, 0, -6.2),
    yawRad: Math.PI * 0.5,
    width: 2.8,
    height: 2.95,
    roomA: 'ss_mosque_house',
    roomB: 'ss_fountain_plaza',
  });
  addDesertWall('east_h_w_mid', 10.75, 0, -4.8, 11.25, SOFFIT_Y, -1.6, false);
  // Open Plaza Arch `Z [-1.6..+1.8]` (`3.4m` wide!)
  addDesertWall('east_h_w_s', 10.75, 0, 1.8, 11.25, SOFFIT_Y, 6.65, false);

  // East wall (`X = +19.0`, facing Minaret Courtyard): 3.4m Open Yard Arch + Soft Wall `ss_soft_house_e`!
  addDesertWall('east_h_e_n', 18.75, 0, -9.75, 19.25, SOFFIT_Y, -6.8, false);
  // Open Yard Arch `Z [-6.8..-3.4]` (`3.4m` wide!)
  addDesertWall('east_h_e_mid', 18.75, 0, -3.4, 19.25, SOFFIT_Y, 1.2, false);
  b.addSoftWall({
    id: 'ss_soft_house_e',
    position: new Vector3(19.0, 0, 2.6),
    yawRad: Math.PI * 0.5,
    width: 2.8,
    height: 2.95,
    roomA: 'ss_mosque_house',
    roomB: 'ss_east_courtyard',
  });
  addDesertWall('east_h_e_s', 18.75, 0, 4.0, 19.25, SOFFIT_Y, 6.65, false);

  // South wall (`Z = +6.4`): 3.6m Wide Open Archway `X [+11.6..+15.2]` + solid pier behind SE Stairs!
  addDesertWall('east_h_s_w', 11.25, 0, 6.15, 11.6, SOFFIT_Y, 6.65, false);
  addDesertWall('east_h_s_e', 15.2, 0, 6.15, 18.75, SOFFIT_Y, 6.65, false);

  // Interior Soft Drywall Shortcut inside Mosque Connector House (`ss_soft_house_mid`, clear walk-arounds both ends!)
  b.addSoftWall({
    id: 'ss_soft_house_mid',
    position: new Vector3(15.0, 0, -1.8),
    yawRad: 0,
    width: 2.8,
    height: 2.95,
    roomA: 'ss_mosque_house',
    roomB: 'ss_mosque_house',
  });
  addMoroccanCarpetRunner('east_house_rug_n', 12.6, -8.2, 17.4, -3.8, indigoCanopy, saffronCanopy, 0.34);
  addMoroccanCarpetRunner('east_house_rug_s', 12.6, 0.4, 17.4, 4.4, saffronCanopy, indigoCanopy, 0.34);

  // Elevated 2F Sniper Connector Deck (`PALACE_Y = 3.30m`) + NE Upper Stair Landing
  b.addSolid('east_2f_deck', 10.8, SOFFIT_Y, -10.0, 19.2, PALACE_Y, 6.4, sandstoneFloor, 'concrete', true);
  b.addSolid('east_2f_ne_landing', 19.0, SOFFIT_Y, -10.0, 22.0, PALACE_Y, -7.0, sandstoneFloor, 'concrete', true);
  addSandstonePier('east_land_pier_n', 21.68, -9.68, 0, SOFFIT_Y, 0.30);
  addSandstonePier('east_land_pier_s', 21.68, -7.32, 0, SOFFIT_Y, 0.30);

  // 2F Sniper Deck Parapets (leaving wide 4.4m West Mid-Plaza Sniper Overlook + both 3.0m stair portals OPEN!)
  addCrenellatedParapetX('e2_par_n', 10.8, 19.0, -10.0, -9.64, PALACE_Y);
  addCrenellatedParapetX('e2_par_s', 10.8, 15.6, 6.04, 6.4, PALACE_Y);
  addCrenellatedParapetZ('e2_par_e', 18.84, 19.2, -7.0, 6.4, PALACE_Y);
  addCrenellatedParapetZ('e2_land_e', 21.64, 22.0, -10.0, -7.0, PALACE_Y);
  addCrenellatedParapetX('e2_land_s', 19.2, 22.0, -7.36, -7.0, PALACE_Y);
  addCrenellatedParapetZ('e2_par_wn', 10.8, 11.16, -9.64, -4.2, PALACE_Y);
  addCrenellatedParapetZ('e2_par_ws', 10.8, 11.16, 0.4, 6.04, PALACE_Y);
  // Sandbag sniper overlook centered on West edge looking straight at Kasbah Palace Balcony!
  b.addSketchfabSandbags('ss_sb_east_2f', 11.35, PALACE_Y, -1.9, -Math.PI * 0.5, 0.95, true);
  // Cedar shade pergola over Southern half of East 2F Sniper Deck (`y = 6.2m`)
  for (const [id, px, pz] of [
    ['e2_perg_nw', 11.1, 0.8],
    ['e2_perg_ne', 18.8, 0.8],
    ['e2_perg_sw', 11.1, 6.0],
    ['e2_perg_se', 18.8, 6.0],
  ] as const) {
    addSandstonePier(id, px, pz, PALACE_Y, 6.20, 0.24);
  }
  addTimberCanopy('e2_deck_pergola', 11.0, 0.6, 19.0, 6.2, 6.20, true, saffronCanopy, 1.3);
  addMiragePlaque('east_courtyard', 10.76, 3.83, 3.2, -Math.PI * 0.5, 'EAST COURTYARD', '#0d9488', 2.5, 0.58);

  // Twin Broad Stone Staircases Accessing East 2F Sniper Deck (`width = 3.0m`, `run = 6.4m`, slope `0.516 <= 0.55`!)
  b.addStaircase({
    name: 'ss_east_stairs_north',
    x0: 19.0,
    z0: -16.4,
    x1: 22.0,
    z1: -10.0,
    yLow: 0,
    yHigh: PALACE_Y,
    riseAxis: '+z',
    treadMat: sandstoneMasonry,
    railMat: cedarWood,
    surface: 'concrete',
    railSides: 'both',
  });
  b.addSolid('east_stairs_n_soffit', 19.04, 0, -13.3, 21.96, 1.50, -10.05, plasterStucco, 'concrete', true);

  b.addStaircase({
    name: 'ss_east_stairs_south',
    x0: 15.6,
    z0: 6.4,
    x1: 18.6,
    z1: 12.8,
    yLow: 0,
    yHigh: PALACE_Y,
    riseAxis: '-z',
    treadMat: sandstoneMasonry,
    railMat: cedarWood,
    surface: 'concrete',
    railSides: 'both',
  });
  b.addSolid('east_stairs_s_soffit', 15.64, 0, 6.45, 18.56, 1.50, 9.7, plasterStucco, 'concrete', true);

  // 2 High Destructible Sandstone Cover Pillars (`materialKind: 'sandstone'`) in East Minaret Courtyard!
  for (const [tag, px, pz] of [
    ['n', 23.6, -2.2],
    ['s', 23.6, 6.4],
  ] as const) {
    b.addDestructibleMaterial({
      id: `ss_mosque_pillar_${tag}`,
      x0: px - 0.48,
      y0: 0,
      z0: pz - 0.48,
      x1: px + 0.48,
      y1: 4.0,
      z1: pz + 0.48,
      material: sandstoneMasonry,
      materialKind: 'sandstone',
      voxelSizeM: 0.22,
      voxelHp: 75,
      solidTopAnchorFromY: 3.3,
      includeRebar: true,
      castShadow: true,
    });
    b.addDeco(`mp_base_${tag}`, px - 0.54, 0.0, pz - 0.54, px + 0.54, 0.14, pz + 0.54, sandstoneMasonry);
    b.addDeco(`mp_cap_${tag}`, px - 0.54, 3.92, pz - 0.54, px + 0.54, 4.14, pz + 0.54, terracottaBrick);
  }
  // Fortified Sandbag Checkpoints in East Minaret Courtyard
  b.addSketchfabSandbags('ss_sb_east_n', 23.8, 0, -7.6, 0.22, 1.0, true);
  b.addSketchfabSandbags('ss_sb_east_s', 23.2, 0, 11.8, -0.25, 1.0, true);

  // =========================================================================
  // 8. SOUTH FORTIFIED CONVOY STREET (`X -24..+24, Z +12..+24`)
  // =========================================================================
  // South Plaza Dividing Facade (`Z = +12.3`) with Brick Shops, Destructible Sheet-Metal Shutters & Grand Arch!
  // 2 Destructible Brick Roadside Shop Walls (`materialKind: 'brick'`)
  b.addDestructibleMaterial({
    id: 'ss_brick_shop_sw',
    x0: -14.2,
    y0: 0,
    z0: 12.0,
    x1: -10.8,
    y1: 2.75,
    z1: 12.65,
    material: terracottaBrick,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 95,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleMaterial({
    id: 'ss_brick_shop_se',
    x0: 9.4,
    y0: 0,
    z0: 12.0,
    x1: 12.8,
    y1: 2.75,
    z1: 12.65,
    material: terracottaBrick,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 95,
    includeRebar: true,
    castShadow: true,
  });

  // 2 Destructible Sheet-Metal Shutter Gates (`materialKind: 'metal'`) framing the Central Convoy Gate!
  b.addDestructibleMaterial({
    id: 'ss_metal_shutter_w',
    x0: -8.2,
    y0: 0,
    z0: 12.1,
    x1: -5.4,
    y1: 2.45,
    z1: 12.55,
    material: shutterSteel,
    materialKind: 'metal',
    voxelSizeM: 0.22,
    voxelHp: 155,
    includeRebar: true,
    castShadow: false,
  });
  b.addSolid('shutter_w_hdr', -8.2, 2.45, 12.0, -5.4, 3.85, 12.65, plasterStucco, 'concrete', false);

  b.addDestructibleMaterial({
    id: 'ss_metal_shutter_e',
    x0: 4.2,
    y0: 0,
    z0: 12.1,
    x1: 7.0,
    y1: 2.45,
    z1: 12.55,
    material: shutterSteel,
    materialKind: 'metal',
    voxelSizeM: 0.22,
    voxelHp: 155,
    includeRebar: true,
    castShadow: false,
  });
  b.addSolid('shutter_e_hdr', 4.2, 2.45, 12.0, 7.0, 3.85, 12.65, plasterStucco, 'concrete', false);

  // Grand Convoy Plaza Archway (`X -3.4..+3.4`, 6.8m wide!) with Drone Vent in West Pier
  b.addWallWithDroneVent({
    name: 'ss_vent_convoy_w',
    x0: -5.4,
    z0: 12.0,
    x1: -3.4,
    z1: 12.65,
    y0: 0,
    y1: 3.85,
    ventOffsetAlongWall: 1.0,
    mat: plasterStucco,
    trimMat: shutterSteel,
    roomExt: 'ss_convoy_road',
    roomInt: 'ss_fountain_plaza',
    extNormal: new Vector3(0, 0, 1),
  });
  b.addSolid('convoy_arch_pier_e', 3.4, 0, 12.0, 4.2, 3.85, 12.65, plasterStucco, 'concrete', false);
  b.addSolid('convoy_arch_hdr', -3.4, 3.15, 12.0, 3.4, 4.20, 12.65, terracottaBrick, 'concrete', false);
  b.addDeco('convoy_arch_cope', -3.5, 4.18, 11.94, 3.5, 4.34, 12.71, sandstoneMasonry);
  addMiragePlaque('convoy_road', 0.0, 3.68, 12.70, Math.PI, 'CONVOY ROAD', '#b45309', 2.8, 0.64);

  // Parked Armored Convoy Vehicle (`prop_swat_bearcat`) angled cleanly in South Street
  b.addSwatBearCat('ss_convoy_bearcat', -1.6, 0, 18.2, Math.PI * 0.46, 1.0);

  // 2 Destructible Concrete Jersey Barriers (`materialKind: 'concrete'`, vaultable!)
  b.addDestructibleMaterial({
    id: 'ss_concrete_barrier_w',
    x0: -12.2,
    y0: 0,
    z0: 17.8,
    x1: -9.2,
    y1: 1.12,
    z1: 18.5,
    material: convoyConcrete,
    materialKind: 'concrete',
    voxelSizeM: 0.20,
    voxelHp: 115,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'ss_concrete_barrier_e',
    x0: 6.8,
    y0: 0,
    z0: 17.8,
    x1: 9.8,
    y1: 1.12,
    z1: 18.5,
    material: convoyConcrete,
    materialKind: 'concrete',
    voxelSizeM: 0.20,
    voxelHp: 115,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });

  // Real Sketchfab Street Logistics: Cargo Container, Jersey Barriers, Barricaded Roadside Alley & Fuel Drums
  b.addSketchfabCargoContainer('ss_se_container', 20.8, 0, 18.6, 0.04, 0.88);
  b.addEditedJerseyBarrier('ss_jb_convoy_sw', new Vector3(-18.6, 0, 19.2), 0.18, true);
  b.addEditedJerseyBarrier('ss_jb_convoy_se', new Vector3(13.6, 0, 21.6), -0.14, true);
  b.addSketchfabOilDrum('ss_drum_c1', 17.9, 0, 18.0, 0.4, 1.0);
  b.addSketchfabOilDrum('ss_drum_c2', 17.9, 0, 19.1, 1.9, 1.0);
  b.addSketchfabOilDrum('ss_drum_c3', 23.6, 0, 18.2, 2.5, 1.0);
  b.addSketchfabOilDrum('ss_drum_bc1', 1.8, 0, 17.6, 0.8, 1.0);
  b.addSketchfabPalletCrates('ss_pc_sw_corner', -25.4, 0, 18.2, 0.12, 1.0, true);
  b.addSketchfabPalletCrates('ss_pc_se_alley', 25.4, 0, 14.8, -0.16, 1.0, true);

  // Wooden Plank Barricade in SW Convoy Roadside Checkpoint (`ss_bar_convoy_sw`) next to wide open street!
  addDesertWall('sw_road_arch_n', -14.2, 0, 12.65, -13.6, 3.6, 14.0, false);
  b.addSolid('sw_road_bar_hdr', -14.2, 2.20, 14.0, -13.6, 3.6, 15.4, sandstoneMasonry, 'concrete', false);
  addDesertWall('sw_road_arch_s', -14.2, 0, 15.4, -13.6, 3.6, 16.0, false);
  b.addBarricade({
    id: 'ss_bar_convoy_sw',
    position: new Vector3(-13.9, 0, 14.7),
    yawRad: Math.PI * 0.5,
    width: 1.40,
    height: 2.20,
    roomA: 'ss_convoy_road',
    roomB: 'ss_west_boulevard',
  });

  // =========================================================================
  // 8B. KASBAH & SOUK ARCHITECTURAL MICRO-DETAILS (0 EXTRA DRAW CALLS!)
  // =========================================================================
  // (A) Ornate hanging brass-and-amber Moroccan Souk lanterns suspended under North Souk & 2F Pergolas (0 extra PointLights!)
  for (const [tag, lx, ly, lz, ay] of [
    ['sw1', -13.4, 3.46, -16.8, 4.20],
    ['sw2', -8.8, 3.46, -21.2, 4.20],
    ['sc1', -3.4, 3.46, -19.2, 4.20],
    ['sc2', 3.4, 3.46, -19.2, 4.20],
    ['se1', 8.8, 3.46, -21.2, 4.20],
    ['se2', 13.4, 3.46, -16.8, 4.20],
    ['sa1', -3.2, 3.46, -12.6, 4.20],
    ['sa2', 3.2, 3.46, -12.6, 4.20],
    ['p2n', -18.6, 5.44, -6.2, 6.20],
    ['p2s', -18.6, 5.44, 4.6, 6.20],
    ['e2w', 12.8, 5.44, 3.4, 6.20],
    ['e2e', 17.2, 5.44, 3.4, 6.20],
  ] as const) {
    addOrnateBrassLantern(`ss_orn_lant_${tag}`, lx, ly, lz, ay);
  }

  // (B) Traditional projecting cedar roof vigas (timber beam ends) along West Kasbah Palace & East Mosque Connector
  // West Kasbah Palace East Facade (1F cornice at Y = 3.16 & 2F colonnade cornice at Y = 6.26)
  for (let vz = -8.8; vz <= 7.5; vz += 1.35) {
    const key = Math.round(vz * 10);
    b.addCylinder({
      name: `ss_viga_pal1_e_${key}`,
      x: -10.60,
      y: 3.16,
      z: vz,
      height: 0.44,
      diameter: 0.16,
      tessellation: 8,
      rotZ: Math.PI * 0.5,
      mat: cedarWood,
      castShadow: false,
    });
    b.addCylinder({
      name: `ss_viga_pal2_e_${key}`,
      x: -10.60,
      y: 6.26,
      z: vz,
      height: 0.42,
      diameter: 0.16,
      tessellation: 8,
      rotZ: Math.PI * 0.5,
      mat: cedarWood,
      castShadow: false,
    });
  }
  // West Kasbah Palace North & South cornice vigas (clear of North/South staircases at X [-20.4..-17.4])
  for (let vx = -16.6; vx <= -11.4; vx += 1.30) {
    const key = Math.round(vx * 10);
    b.addCylinder({
      name: `ss_viga_pal_n_${key}`,
      x: vx,
      y: 3.16,
      z: -10.22,
      height: 0.42,
      diameter: 0.16,
      tessellation: 8,
      rotX: Math.PI * 0.5,
      mat: cedarWood,
      castShadow: false,
    });
    b.addCylinder({
      name: `ss_viga_pal_s_${key}`,
      x: vx,
      y: 3.16,
      z: 8.62,
      height: 0.42,
      diameter: 0.16,
      tessellation: 8,
      rotX: Math.PI * 0.5,
      mat: cedarWood,
      castShadow: false,
    });
  }
  // East Mosque Connector West, East & North cornice vigas
  for (let vz = -9.0; vz <= 5.6; vz += 1.40) {
    const key = Math.round(vz * 10);
    b.addCylinder({
      name: `ss_viga_mosq_w_${key}`,
      x: 10.60,
      y: 3.16,
      z: vz,
      height: 0.44,
      diameter: 0.16,
      tessellation: 8,
      rotZ: Math.PI * 0.5,
      mat: cedarWood,
      castShadow: false,
    });
    if (vz >= -6.2) {
      b.addCylinder({
        name: `ss_viga_mosq_e_${key}`,
        x: 19.40,
        y: 3.16,
        z: vz,
        height: 0.44,
        diameter: 0.16,
        tessellation: 8,
        rotZ: Math.PI * 0.5,
        mat: cedarWood,
        castShadow: false,
      });
    }
  }
  for (let vx = 11.6; vx <= 18.4; vx += 1.35) {
    const key = Math.round(vx * 10);
    b.addCylinder({
      name: `ss_viga_mosq_n_${key}`,
      x: vx,
      y: 3.16,
      z: -10.22,
      height: 0.42,
      diameter: 0.16,
      tessellation: 8,
      rotX: Math.PI * 0.5,
      mat: cedarWood,
      castShadow: false,
    });
  }

  // (C) Carved sandstone arch keystones & stepped Moroccan arch corbel haunches (`Y >= 2.48m` clear head height!)
  const addKasbahArchDetailX = (
    id: string,
    xCenter: number,
    z0: number,
    z1: number,
    yCrownBot: number,
    yCrownTop: number,
    halfThick: number,
    includeKeystone = true,
  ): void => {
    const zMid = (z0 + z1) * 0.5;
    const x0 = xCenter - halfThick - 0.04;
    const x1 = xCenter + halfThick + 0.04;
    // Stepped Moroccan corner corbel haunches springing cleanly from both arch jambs
    b.addDeco(`${id}_ha_n1`, x0, yCrownBot - 0.24, z0, x1, yCrownBot + 0.02, z0 + 0.46, sandstoneMasonry, false);
    b.addDeco(`${id}_ha_n2`, x0, yCrownBot - 0.46, z0, x1, yCrownBot - 0.24, z0 + 0.24, sandstoneMasonry, false);
    b.addDeco(`${id}_ha_s1`, x0, yCrownBot - 0.24, z1 - 0.46, x1, yCrownBot + 0.02, z1, sandstoneMasonry, false);
    b.addDeco(`${id}_ha_s2`, x0, yCrownBot - 0.46, z1 - 0.24, x1, yCrownBot - 0.24, z1, sandstoneMasonry, false);
    if (includeKeystone) {
      // Stepped carved sandstone keystone + terracotta crown trim
      b.addDeco(`${id}_ks_lo`, x0 - 0.02, yCrownBot - 0.08, zMid - 0.24, x1 + 0.02, yCrownTop + 0.04, zMid + 0.24, sandstoneMasonry, false);
      b.addDeco(`${id}_ks_hi`, x0 - 0.03, yCrownTop - 0.12, zMid - 0.34, x1 + 0.03, yCrownTop + 0.08, zMid + 0.34, sandstoneMasonry, false);
    }
  };
  const addKasbahArchDetailZ = (
    id: string,
    zCenter: number,
    x0: number,
    x1: number,
    yCrownBot: number,
    yCrownTop: number,
    halfThick: number,
    includeKeystone = true,
  ): void => {
    const xMid = (x0 + x1) * 0.5;
    const z0 = zCenter - halfThick - 0.04;
    const z1 = zCenter + halfThick + 0.04;
    b.addDeco(`${id}_ha_w1`, x0, yCrownBot - 0.24, z0, x0 + 0.48, yCrownBot + 0.02, z1, sandstoneMasonry, false);
    b.addDeco(`${id}_ha_w2`, x0, yCrownBot - 0.46, z0, x0 + 0.26, yCrownBot - 0.24, z1, sandstoneMasonry, false);
    b.addDeco(`${id}_ha_e1`, x1 - 0.48, yCrownBot - 0.24, z0, x1, yCrownBot + 0.02, z1, sandstoneMasonry, false);
    b.addDeco(`${id}_ha_e2`, x1 - 0.26, yCrownBot - 0.46, z0, x1, yCrownBot - 0.24, z1, sandstoneMasonry, false);
    if (includeKeystone) {
      b.addDeco(`${id}_ks_lo`, xMid - 0.24, yCrownBot - 0.08, z0 - 0.02, xMid + 0.24, yCrownTop + 0.04, z1 + 0.02, sandstoneMasonry, false);
      b.addDeco(`${id}_ks_hi`, xMid - 0.34, yCrownTop - 0.12, z0 - 0.03, xMid + 0.34, yCrownTop + 0.08, z1 + 0.03, sandstoneMasonry, false);
    }
  };

  // West Kasbah Palace 1F East Colonnade arches (3 open bays) + 2F East Colonnade arches (skip center plaque overlap!)
  addKasbahArchDetailX('ss_arch_pal1_n', -11.2, -9.26, -3.94, 2.74, 3.04, 0.20, true);
  addKasbahArchDetailX('ss_arch_pal1_c', -11.2, -3.26, 2.06, 2.74, 3.04, 0.20, true);
  addKasbahArchDetailX('ss_arch_pal1_s', -11.2, 2.74, 7.66, 2.74, 3.04, 0.20, true);
  addKasbahArchDetailX('ss_arch_pal2_n', -11.1, -9.32, -2.98, 5.66, 6.42, 0.28, true);
  addKasbahArchDetailX('ss_arch_pal2_c', -11.1, -2.42, 1.62, 5.66, 6.42, 0.28, false);
  b.addDeco('ss_arch_pal2_c_crest', -11.46, 6.42, -0.82, -10.74, 6.74, 0.02, sandstoneMasonry, false);
  addKasbahArchDetailX('ss_arch_pal2_s', -11.1, 2.18, 7.72, 5.66, 6.42, 0.28, true);

  // East Mosque Connector 4 open 1F arches (West Plaza, East Courtyard, North Souk, South Convoy)
  addKasbahArchDetailX('ss_arch_mosq_w', 11.0, -1.60, 1.80, 2.76, 3.04, 0.25, true);
  addKasbahArchDetailX('ss_arch_mosq_e', 19.0, -6.80, -3.40, 2.76, 3.04, 0.25, true);
  addKasbahArchDetailZ('ss_arch_mosq_n', -10.0, 12.60, 16.40, 2.76, 3.04, 0.25, true);
  addKasbahArchDetailZ('ss_arch_mosq_s', 6.40, 11.60, 15.20, 2.76, 3.04, 0.25, true);

  // Grand Souk North Gate & Convoy Road South Gate stepped arch haunches + upper crown crests (clear of plaques!)
  addKasbahArchDetailZ('ss_arch_souk_gate', -10.25, -5.20, 5.20, 3.05, 4.10, 0.30, false);
  b.addDeco('ss_arch_souk_crest', -0.46, 4.14, -10.66, 0.46, 4.52, -9.84, sandstoneMasonry, false);
  addKasbahArchDetailZ('ss_arch_convoy_gate', 12.32, -3.40, 3.40, 3.15, 4.20, 0.32, false);
  b.addDeco('ss_arch_convoy_crest', -0.46, 4.24, 11.90, 0.46, 4.62, 12.75, sandstoneMasonry, false);

  // =========================================================================
  // 9. 12 DYNAMIC HAVOK CLUTTER PROPS (CRATES, EXTINGUISHERS, MARKET CHAIRS)
  // =========================================================================
  b.addClutter('ss_cl_crate_souk_w', 'crate', new Vector3(-10.2, 0, -20.6), 0.15);
  b.addClutter('ss_cl_chair_souk_w', 'office_chair', new Vector3(-7.2, 0, -17.6), -0.45);
  b.addClutter('ss_cl_crate_souk_e', 'crate', new Vector3(10.2, 0, -20.6), -0.12);
  b.addClutter('ss_cl_ext_souk', 'extinguisher', new Vector3(-4.5, 0, -11.2), 0);
  b.addClutter('ss_cl_crate_pal_1f', 'crate', new Vector3(-18.6, 0, -5.2), 0.28);
  b.addClutter('ss_cl_chair_pal_2f', 'office_chair', new Vector3(-15.2, PALACE_Y, 6.4), 1.4);
  b.addClutter('ss_cl_ext_pal_2f', 'extinguisher', new Vector3(-20.4, PALACE_Y, -2.0), 0);
  b.addClutter('ss_cl_crate_house', 'crate', new Vector3(13.2, 0, 2.4), 0.42);
  b.addClutter('ss_cl_chair_house', 'office_chair', new Vector3(16.8, 0, -5.8), -1.1);
  b.addClutter('ss_cl_ext_east', 'extinguisher', new Vector3(18.2, PALACE_Y, 4.8), 0);
  b.addClutter('ss_cl_crate_convoy_w', 'crate', new Vector3(-8.4, 0, 22.0), 0.08);
  b.addClutter('ss_cl_ext_convoy_e', 'extinguisher', new Vector3(10.4, 0, 14.0), 0);

  // =========================================================================
  // 10. 14 WARM GOLDEN-HOUR LANTERN & SUN-BOUNCE LIGHTS (ZERO DARK ROOMS!)
  // =========================================================================
  // Shaded 1F West Kasbah Palace Colonnade shootable soffit fixtures (anchored to `SOFFIT_Y`)
  addSoukLantern('ss_l_palace_n', -16.1, 2.58, -6.2, SOFFIT_Y, [1.0, 0.76, 0.36], 4.6, 18.0, true);
  addSoukLantern('ss_l_palace_s', -16.1, 2.58, 4.8, SOFFIT_Y, [1.0, 0.76, 0.36], 4.6, 18.0, true);
  // Shaded North Grand Souk hanging brass lanterns (anchored to 4.2m pergola rafters)
  addSoukLantern('ss_l_souk_w', -11.4, 3.42, -19.0, 4.20, [1.0, 0.74, 0.34], 4.8, 19.0);
  addSoukLantern('ss_l_souk_c', 0.0, 3.42, -13.2, 4.20, [1.0, 0.78, 0.40], 4.8, 19.5);
  addSoukLantern('ss_l_souk_e', 11.4, 3.42, -19.0, 4.20, [1.0, 0.74, 0.34], 4.8, 19.0);
  // Shaded 1F East Mosque Connector House fixtures (north fixture shootable, anchored to `SOFFIT_Y`)
  addSoukLantern('ss_l_house_n', 15.0, 2.58, -5.8, SOFFIT_Y, [1.0, 0.76, 0.38], 4.6, 17.5, true);
  addSoukLantern('ss_l_house_s', 15.0, 2.58, 2.2, SOFFIT_Y, [1.0, 0.76, 0.38], 4.6, 17.5);
  // 2F Kasbah Terrace & East Sniper Deck shaded pergola lanterns
  addSoukLantern('ss_l_palace_2f', -18.4, 5.42, -0.8, 6.20, [1.0, 0.82, 0.46], 4.0, 17.5);
  addSoukLantern('ss_l_east_2f', 15.0, 5.42, 3.4, 6.20, [1.0, 0.82, 0.46], 4.0, 17.5);

  // Warm sunlit golden-hour bounce pools across Fountain Plaza, East Minaret Courtyard, West Blvd & Convoy Road
  b.addRoomLight({
    id: 'ss_l_plaza_sun',
    position: new Vector3(0.0, 6.2, 0.0),
    color: [1.0, 0.89, 0.68],
    intensity: 4.2,
    range: 24.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'ss_l_west_blvd',
    position: new Vector3(-24.8, 5.4, -2.0),
    color: [1.0, 0.88, 0.66],
    intensity: 3.8,
    range: 22.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'ss_l_east_yard',
    position: new Vector3(23.6, 5.4, 2.0),
    color: [1.0, 0.88, 0.66],
    intensity: 3.8,
    range: 22.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'ss_l_convoy_w',
    position: new Vector3(-8.5, 5.4, 18.2),
    color: [1.0, 0.89, 0.68],
    intensity: 3.8,
    range: 22.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'ss_l_convoy_e',
    position: new Vector3(11.5, 5.4, 18.2),
    color: [1.0, 0.89, 0.68],
    intensity: 3.8,
    range: 22.0,
    shootableFixture: false,
  });

  // =========================================================================
  // 11. 4 LIVE MAP CCTV CAMERAS
  // =========================================================================
  // Bolted flush onto Kasbah 2F East terracotta colonnade beam (`pal2_colonnade_beam`, x=-11.38..-10.82, y=5.66..6.42)
  b.addDeco('ss_cam_plaza_plate', -10.88, 5.79, -9.36, -10.74, 6.11, -9.04, shutterSteel, false);
  b.addDeco('ss_cam_plaza_arm', -10.84, 5.88, -9.27, -10.62, 6.02, -9.13, shutterSteel, false);
  b.addMapCctv({
    id: 'ss_cam_plaza',
    label: 'CAM 01 FOUNTAIN PLAZA',
    position: new Vector3(-10.68, 5.95, -9.2),
    lookTarget: new Vector3(2.0, 1.3, 2.0),
  });
  // Bolted flush onto North perimeter sandstone wall (`perim_north`, z = -24.0)
  b.addDeco('ss_cam_souk_plate', 14.64, 3.84, -24.06, 14.96, 4.16, -23.92, shutterSteel, false);
  b.addDeco('ss_cam_souk_arm', 14.73, 3.93, -24.02, 14.87, 4.07, -23.78, shutterSteel, false);
  b.addMapCctv({
    id: 'ss_cam_souk',
    label: 'CAM 02 GRAND SOUK',
    position: new Vector3(14.8, 4.0, -23.84),
    lookTarget: new Vector3(-6.0, 1.2, -17.5),
  });
  // Bolted flush onto East perimeter sandstone wall (`perim_east`, x = 28.0)
  b.addDeco('ss_cam_east_plate', 27.92, 5.04, -10.96, 28.06, 5.36, -10.64, shutterSteel, false);
  b.addDeco('ss_cam_east_arm', 27.76, 5.13, -10.87, 28.02, 5.27, -10.73, shutterSteel, false);
  b.addMapCctv({
    id: 'ss_cam_east',
    label: 'CAM 03 EAST COURTYARD',
    position: new Vector3(27.82, 5.2, -10.8),
    lookTarget: new Vector3(21.5, 1.4, 6.0),
  });
  // Bolted flush onto South perimeter sandstone wall (`perim_south`, z = 24.0)
  b.addDeco('ss_cam_convoy_plate', -22.16, 5.04, 23.92, -21.84, 5.36, 24.06, shutterSteel, false);
  b.addDeco('ss_cam_convoy_arm', -22.07, 5.13, 23.76, -21.93, 5.27, 24.02, shutterSteel, false);
  b.addMapCctv({
    id: 'ss_cam_convoy',
    label: 'CAM 04 CONVOY ROAD',
    position: new Vector3(-22.0, 5.2, 23.82),
    lookTarget: new Vector3(2.0, 1.3, 18.0),
  });

  // =========================================================================
  // 12. 8 NAMED ACOUSTIC ROOMS & CONNECTING PORTALS
  // =========================================================================
  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number, 'concrete' | 'wood' | 'carpet']> = [
    ['ss_kasbah_2f', 'KASBAH PALACE', '2F', -21.4, 3.1, -10.0, -10.8, 8.0, 8.4, 'concrete'],
    ['ss_east_deck_2f', 'SNIPER DECK', '2F', 10.8, 3.1, -10.0, 22.0, 8.0, 6.4, 'concrete'],
    ['ss_kasbah_1f', 'KASBAH COLONNADE', '1F', -21.4, 0, -10.0, -10.8, 3.1, 8.4, 'carpet'],
    ['ss_mosque_house', 'MOSQUE CONNECTOR', '1F', 10.8, 0, -10.0, 19.2, 3.1, 6.4, 'carpet'],
    ['ss_fountain_plaza', 'FOUNTAIN PLAZA', '1F', -10.8, 0, -10.0, 10.8, 8.0, 12.2, 'concrete'],
    ['ss_grand_souk', 'GRAND SOUK', '1F', -28.0, 0, -24.0, 28.0, 8.0, -10.0, 'wood'],
    ['ss_west_boulevard', 'WEST BOULEVARD', '1F', -28.0, 0, -10.0, -21.4, 8.0, 24.0, 'concrete'],
    ['ss_east_courtyard', 'EAST COURTYARD', '1F', 19.2, 0, -10.0, 28.0, 8.0, 24.0, 'concrete'],
    ['ss_convoy_road', 'CONVOY ROAD', '1F', -21.4, 0, 12.2, 21.0, 8.0, 24.0, 'concrete'],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1, surface] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface });
  }

  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['p_plaza_souk', 'ss_fountain_plaza', 'ss_grand_souk', [0.0, 1.8, -10.0]],
    ['p_plaza_convoy', 'ss_fountain_plaza', 'ss_convoy_road', [0.0, 1.8, 12.2]],
    ['p_plaza_kasbah1f', 'ss_fountain_plaza', 'ss_kasbah_1f', [-10.8, 1.8, 0.0]],
    ['p_plaza_kasbah2f', 'ss_fountain_plaza', 'ss_kasbah_2f', [-10.8, 4.4, -0.4]],
    ['p_plaza_house', 'ss_fountain_plaza', 'ss_mosque_house', [10.8, 1.8, 0.0]],
    ['p_plaza_east2f', 'ss_fountain_plaza', 'ss_east_deck_2f', [10.8, 4.4, -1.9]],
    ['p_kasbah1f_west', 'ss_kasbah_1f', 'ss_west_boulevard', [-21.4, 1.8, 0.0]],
    ['p_kasbah1f_souk', 'ss_kasbah_1f', 'ss_grand_souk', [-14.2, 1.8, -10.0]],
    ['p_kasbah1f_convoy', 'ss_kasbah_1f', 'ss_convoy_road', [-14.2, 1.8, 8.4]],
    ['p_kasbah2f_n', 'ss_kasbah_2f', 'ss_grand_souk', [-18.9, 2.2, -10.0]],
    ['p_kasbah2f_s', 'ss_kasbah_2f', 'ss_convoy_road', [-18.9, 2.2, 8.4]],
    ['p_house_souk', 'ss_mosque_house', 'ss_grand_souk', [14.5, 1.8, -10.0]],
    ['p_house_east', 'ss_mosque_house', 'ss_east_courtyard', [19.2, 1.8, -5.0]],
    ['p_house_convoy', 'ss_mosque_house', 'ss_convoy_road', [13.4, 1.8, 6.4]],
    ['p_east2f_n', 'ss_east_deck_2f', 'ss_grand_souk', [20.5, 2.2, -10.0]],
    ['p_east2f_s', 'ss_east_deck_2f', 'ss_convoy_road', [17.1, 2.2, 6.4]],
    ['p_west_souk', 'ss_west_boulevard', 'ss_grand_souk', [-24.6, 1.8, -10.0]],
    ['p_west_convoy', 'ss_west_boulevard', 'ss_convoy_road', [-21.4, 1.8, 18.0]],
    ['p_east_souk', 'ss_east_courtyard', 'ss_grand_souk', [24.6, 1.8, -10.0]],
    ['p_east_convoy', 'ss_east_courtyard', 'ss_convoy_road', [19.2, 1.8, 15.0]],
  ];
  for (const [id, roomA, roomB, position] of openPortals) {
    b.addPortal({ id, roomA, roomB, position, kind: 'open', openness: 1.0 });
  }

  // =========================================================================
  // 13. 16 VERIFIED SPAWNS (8 ATK + 8 DEF) + 4 DRONES + 28 TACTICAL WAYPOINTS
  // =========================================================================
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'ss_sp_atk_w_north', label: 'WEST BOULEVARD NORTH', team: 'attacker', position: new Vector3(-25.0, 0.05, -17.5), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_w_mid', label: 'WEST BOULEVARD MID', team: 'attacker', position: new Vector3(-24.6, 0.05, -4.5), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_w_south', label: 'WEST BOULEVARD SOUTH', team: 'attacker', position: new Vector3(-24.8, 0.05, 11.2), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_sw_road', label: 'SOUTH-WEST CONVOY ROAD', team: 'attacker', position: new Vector3(-24.8, 0.05, 21.6), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_atk_souk_w', label: 'GRAND SOUK WEST', team: 'attacker', position: new Vector3(-17.8, 0.05, -21.2), yawRad: -Math.PI * 0.65 },
    { id: 'ss_sp_atk_souk_cw', label: 'GRAND SOUK NORTH', team: 'attacker', position: new Vector3(-4.2, 0.05, -21.4), yawRad: Math.PI },
    { id: 'ss_sp_atk_kasbah_n', label: 'KASBAH NORTH COURT', team: 'attacker', position: new Vector3(-13.8, 0.05, -13.4), yawRad: -Math.PI * 0.75 },
    { id: 'ss_sp_atk_palace_2f', label: '2F KASBAH PALACE', team: 'attacker', position: new Vector3(-15.2, PALACE_Y + 0.05, -4.4), yawRad: -Math.PI * 0.5 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'ss_sp_def_se_corner', label: 'SOUTH-EAST DEPOT', team: 'defender', position: new Vector3(25.2, 0.05, 21.4), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_east_mid', label: 'EAST COURTYARD MID', team: 'defender', position: new Vector3(25.2, 0.05, 2.0), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_ne_gate', label: 'NORTH-EAST COURTYARD', team: 'defender', position: new Vector3(25.2, 0.05, -14.2), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_ne_corner', label: 'NORTH-EAST CITADEL', team: 'defender', position: new Vector3(24.6, 0.05, -21.4), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_souk_e', label: 'GRAND SOUK EAST', team: 'defender', position: new Vector3(5.2, 0.05, -21.4), yawRad: Math.PI },
    { id: 'ss_sp_def_convoy_e', label: 'CONVOY ROAD EAST', team: 'defender', position: new Vector3(13.8, 0.05, 16.8), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_def_convoy_c', label: 'CONVOY ROAD SOUTH', team: 'defender', position: new Vector3(1.6, 0.05, 21.8), yawRad: 0 },
    { id: 'ss_sp_def_east_2f', label: '2F SNIPER DECK', team: 'defender', position: new Vector3(14.8, PALACE_Y + 0.05, 1.8), yawRad: Math.PI * 0.5 },
  ];
  for (const sp of attackerSpawns) {
    b.attackerSpawns.push(sp);
  }

  // 4 Recon Drone Spawns aligned cleanly outside the Drone Vents
  b.droneSpawns.push(
    { pos: new Vector3(18.6, 0.14, -22.9), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(17.8, 0.14, -12.2), yawRad: Math.PI },
    { pos: new Vector3(-4.4, 0.14, 14.4), yawRad: 0 },
    { pos: new Vector3(-24.8, 0.14, -20.5), yawRad: -Math.PI * 0.75 },
  );

  // 1 Site Pair matching MAP_CATALOG.sandstorm_souk.sitePairs[0] (`ss_core`)
  b.addSitePair(
    {
      id: 'ss_core',
      label: 'Fountain Plaza & Kasbah Loops',
      floorLabel: '1F',
      siteA: { callout: '1F FOUNTAIN PLAZA', floor: '1F', center: new Vector3(-4.8, 0, -2.2), radiusM: 3.6 },
      siteB: { callout: '1F FOUNTAIN PLAZA', floor: '1F', center: new Vector3(4.8, 0, 2.2), radiusM: 3.6 },
      defenderSpawns,
    },
    false,
  );

  // 28 Tactical Waypoints spanning 1F & 2F Continuous Loops (100% collider-clear!)
  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    // West Outer Boulevard & 1F Kasbah Colonnade (6)
    ['ss_wp_west_n', '1F', 'roam', -25.0, 0, -17.5],
    ['ss_wp_west_m', '1F', 'roam', -24.6, 0, -4.5],
    ['ss_wp_west_s', '1F', 'roam', -24.8, 0, 11.2],
    ['ss_wp_kasbah_1f_n', '1F', 'approach', -14.0, 0, -6.4],
    ['ss_wp_kasbah_1f_s', '1F', 'approach', -14.0, 0, 5.0],
    ['ss_wp_kasbah_n_ct', '1F', 'approach', -13.8, 0, -13.4],
    // 2F West Kasbah Palace Terrace (4)
    ['ss_wp_palace_2f_n', '2F', 'roam', -18.5, PALACE_Y, -7.2],
    ['ss_wp_palace_2f_nw', '2F', 'anchor', -13.6, PALACE_Y, -5.0],
    ['ss_wp_palace_2f_sw', '2F', 'anchor', -13.6, PALACE_Y, 4.2],
    ['ss_wp_palace_2f_s', '2F', 'roam', -18.5, PALACE_Y, 5.8],
    // North Covered Grand Souk Alley (5)
    ['ss_wp_souk_w', '1F', 'roam', -17.8, 0, -21.2],
    ['ss_wp_souk_cw', '1F', 'roam', -4.2, 0, -21.4],
    ['ss_wp_souk_mid', '1F', 'approach', 0.0, 0, -13.4],
    ['ss_wp_souk_ce', '1F', 'roam', 5.2, 0, -21.4],
    ['ss_wp_souk_ne', '1F', 'roam', 24.6, 0, -21.4],
    // Center Sunlit Fountain Plaza (4)
    ['ss_wp_plaza_n', '1F', 'anchor', 0.0, 0, -6.4],
    ['ss_wp_plaza_w', '1F', 'anchor', -6.8, 0, 0.0],
    ['ss_wp_plaza_e', '1F', 'anchor', 6.8, 0, 0.0],
    ['ss_wp_plaza_s', '1F', 'anchor', 0.0, 0, 6.4],
    // East Mosque Connector House, 2F Sniper Deck & Minaret Courtyard (5)
    ['ss_wp_house_1f', '1F', 'approach', 14.5, 0, -6.0],
    ['ss_wp_east_2f_n', '2F', 'roam', 15.0, PALACE_Y, -6.5],
    ['ss_wp_east_2f_s', '2F', 'anchor', 14.8, PALACE_Y, 1.8],
    ['ss_wp_east_yard_m', '1F', 'roam', 25.2, 0, 2.0],
    ['ss_wp_east_yard_s', '1F', 'roam', 25.2, 0, 11.0],
    // South Fortified Convoy Street (4)
    ['ss_wp_convoy_sw', '1F', 'roam', -22.2, 0, 21.4],
    ['ss_wp_convoy_w', '1F', 'approach', -7.2, 0, 15.4],
    ['ss_wp_convoy_c', '1F', 'approach', 1.6, 0, 21.8],
    ['ss_wp_convoy_e', '1F', 'roam', 13.8, 0, 16.8],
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
