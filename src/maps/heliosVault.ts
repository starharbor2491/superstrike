import { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { forgeMultiChannelPbrMaterial } from '../engine/pbrMaterialForge';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

function hvHash2D(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function hvTileableNoise(x: number, y: number, period: number, seed: number): number {
  const gx = x * period;
  const gy = y * period;
  const ix0 = Math.floor(gx);
  const iy0 = Math.floor(gy);
  const fx = gx - ix0;
  const fy = gy - iy0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix0 % period) + period) % period;
  const y0 = ((iy0 % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const v00 = hvHash2D(x0, y0, seed);
  const v10 = hvHash2D(x1, y0, seed);
  const v01 = hvHash2D(x0, y1, seed);
  const v11 = hvHash2D(x1, y1, seed);
  return v00 + (v10 - v00) * sx + (v01 + (v11 - v01) * sx - (v00 + (v10 - v00) * sx)) * sy;
}

function hvTileableFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += hvTileableNoise(u, v, period, seed + o * 37) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function hvClampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

/**
 * Generates a tileable 256px warm gold-veined white Calacatta architectural marble PBR material
 * (Albedo + Sobel Normal Map + packed ORM/AO) for Swiss bank walls, teller counters & columns.
 */
function createVeinedMarblePbr(
  scene: Scene,
  name: string,
  uvScale = 0.65,
): { material: PBRMaterial; textures: Texture[] } {
  const size = 256;
  const albedoData = new Uint8Array(size * size * 4);
  const ormData = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const idx = py * size + px;
      const p4 = idx * 4;

      const warpA = hvTileableFbm(u, v, 4, 4, 311);
      const warpB = hvTileableFbm(u + 0.37, v + 0.19, 8, 3, 523);
      const fine = hvTileableFbm(u, v, 16, 2, 733);
      const micro = hvHash2D(px, py, 919);

      const slabU = (u * 2) % 1;
      const slabV = (v * 2) % 1;
      const distJoint = Math.min(slabU, 1 - slabU, slabV, 1 - slabV);
      const joint = distJoint < 0.011 ? 1 - distJoint / 0.011 : 0;

      const primaryPhase = Math.sin((u * 2.0 + v * 1.5) * Math.PI * 2 + (warpA - 0.5) * 6.4 + (warpB - 0.5) * 2.1);
      const primaryVein = Math.pow(Math.max(0, 1 - Math.abs(primaryPhase) * 4.4), 2.4);

      const goldPhase = Math.sin((u * 1.0 - v * 2.0) * Math.PI * 2 + (warpB - 0.5) * 5.8 + (fine - 0.5) * 1.8);
      const goldVein = Math.pow(Math.max(0, 1 - Math.abs(goldPhase) * 6.2), 2.6) * 0.85;

      const baseTone = 0.94 + (warpA - 0.5) * 0.10 + (fine - 0.5) * 0.05;
      let r = 228 * baseTone;
      let g = 223 * baseTone;
      let b = 212 * baseTone;

      r = r * (1 - primaryVein * 0.38) + 126 * (primaryVein * 0.38);
      g = g * (1 - primaryVein * 0.38) + 134 * (primaryVein * 0.38);
      b = b * (1 - primaryVein * 0.38) + 146 * (primaryVein * 0.38);

      r = r * (1 - goldVein * 0.42) + 204 * (goldVein * 0.42);
      g = g * (1 - goldVein * 0.42) + 170 * (goldVein * 0.42);
      b = b * (1 - goldVein * 0.42) + 108 * (goldVein * 0.42);

      const jointDark = 1 - joint * 0.38;
      r = r * jointDark + (micro - 0.5) * 5;
      g = g * jointDark + (micro - 0.5) * 5;
      b = b * jointDark + (micro - 0.5) * 5;

      const h = 0.60 + (fine - 0.5) * 0.07 - primaryVein * 0.08 - joint * 0.48;
      const ao = 0.96 - joint * 0.44 - primaryVein * 0.06;
      const rough = Math.min(0.86, 0.40 + primaryVein * 0.12 + joint * 0.34 + (fine - 0.5) * 0.06);
      const metal = 0.03 + goldVein * 0.14;

      albedoData[p4] = hvClampByte(r);
      albedoData[p4 + 1] = hvClampByte(g);
      albedoData[p4 + 2] = hvClampByte(b);
      albedoData[p4 + 3] = 255;

      height[idx] = h;

      ormData[p4] = hvClampByte(ao * 255);
      ormData[p4 + 1] = hvClampByte(rough * 255);
      ormData[p4 + 2] = hvClampByte(metal * 255);
      ormData[p4 + 3] = 255;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const sampleH = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };
  const normalStrength = 1.65;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const tl = sampleH(px - 1, py - 1);
      const tc = sampleH(px, py - 1);
      const tr = sampleH(px + 1, py - 1);
      const ml = sampleH(px - 1, py);
      const mr = sampleH(px + 1, py);
      const bl = sampleH(px - 1, py + 1);
      const bc = sampleH(px, py + 1);
      const br = sampleH(px + 1, py + 1);
      const dX = tr + 2 * mr + br - (tl + 2 * ml + bl);
      const dY = bl + 2 * bc + br - (tl + 2 * tc + tr);
      let nx = -dX * normalStrength;
      let ny = -dY * normalStrength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;
      const p4 = (py * size + px) * 4;
      normalData[p4] = hvClampByte((nx * 0.5 + 0.5) * 255);
      normalData[p4 + 1] = hvClampByte((ny * 0.5 + 0.5) * 255);
      normalData[p4 + 2] = hvClampByte((nz * 0.5 + 0.5) * 255);
      normalData[p4 + 3] = 255;
    }
  }

  const makeTex = (data: Uint8Array, suffix: string, gammaSpace: boolean): RawTexture => {
    const tex = new RawTexture(
      data,
      size,
      size,
      Constants.TEXTUREFORMAT_RGBA,
      scene,
      true,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
      Constants.TEXTURETYPE_UNSIGNED_BYTE,
    );
    tex.name = `${name}_${suffix}`;
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.anisotropicFilteringLevel = 8;
    tex.gammaSpace = gammaSpace;
    tex.uScale = uvScale;
    tex.vScale = uvScale;
    return tex;
  };

  const albedoTex = makeTex(albedoData, 'albedo', true);
  const normalTex = makeTex(normalData, 'normal', false);
  const ormTex = makeTex(ormData, 'orm', false);

  const mat = new PBRMaterial(`${name}_pbr`, scene);
  mat.albedoTexture = albedoTex;
  mat.bumpTexture = normalTex;
  mat.bumpTexture.level = 0.85;
  mat.metallicTexture = ormTex;
  mat.useRoughnessFromMetallicTextureAlpha = false;
  mat.useRoughnessFromMetallicTextureGreen = true;
  mat.useMetallnessFromMetallicTextureBlue = true;
  mat.useAmbientOcclusionFromMetallicTextureRed = true;
  mat.ambientTexture = ormTex;
  mat.ambientTextureStrength = 0.68;
  mat.roughness = 1.0;
  mat.metallic = 1.0;
  mat.specularIntensity = 0.44;
  mat.environmentIntensity = 0.80;
  mat.usePhysicalLightFalloff = false;

  return { material: mat, textures: [albedoTex, normalTex, ormTex] };
}

/**
 * HELIOS VAULT (`helios_vault`) — 46m x 56m Asymmetric Luxury Bank & Datacenter Vault
 * (X in [-23..+23], Z in [-28..+28], N-S Elongated!)
 *
 * Inspired by R6S Bank + CoD Highrise / Estate Interior with ZERO dead ends:
 * - North Grand Banking Atrium (Z -28..-8.5): Sunlit 8.4m double-height white-marble lobby,
 *   sweeping 2F Executive Mezzanine Balcony (y = 3.4m) with center promontory & twin 3.0m wide
 *   grand staircases (slope 0.515), shatterable glass railings, and destructible marble teller
 *   counters & fluted marble columns (`materialKind: 'marble'`).
 * - Central Vault Rotunda (X -8.5..+8.5, Z -8.5..+8.5): Iconic Armored Bullion Chamber with
 *   3 massive open blast-door arches (N/E/S) + 2 West flanking arches around the circular steel
 *   Bank Vault Blast Door, gold bullion core pedestal, 4 destructible concrete security piers
 *   (`materialKind: 'concrete'`), and 8.4m overhead octagonal skylight oculus.
 * - West Cold-Aisle Server Farm (X -23..-8.5, Z -8.5..+16): Cobalt-lit Tier-4 datacenter aisles
 *   with 10 Sketchfab server racks, security terminals, destructible sheet-metal bulkheads
 *   (`materialKind: 'metal'`), glass observation walls, and soft breach shortcuts.
 * - East Executive Suites & Boardroom (X +8.5..+23, Z -8.5..+16): Warm walnut-wood & white-marble
 *   VIP offices with destructible walnut wall dividers (`materialKind: 'wood'`), soft drywall
 *   breaches, conference table, executive sofas, chairs & monitors.
 * - South Armored Loading Dock (Z +16..+28): Concrete cash-transport garage with parked armored
 *   SWAT BearCat, destructible brick security booth (`materialKind: 'brick'`), concrete dock
 *   barriers (`materialKind: 'concrete'`), shipping pallets, and dual flanking return corridors.
 */
export function buildHeliosVaultMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'helios_vault', assetRegistry);

  // Crisp cool subterranean twilight atmosphere preserving razor contrast across 56m N-S sightlines
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0044;
  scene.fogColor = new Color3(0.08, 0.12, 0.18);

  // =========================================================================
  // 1. LUXURY MARBLE, OBSIDIAN, WALNUT, COBALT STEEL & GARAGE PBR PALETTE
  // =========================================================================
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

  // Bucket 1: Honed dark obsidian-slate lobby floor (`y = 0`)
  const floorObsidian = registerForged(
    'floor_obsidian',
    'wet_concrete_floor',
    { baseHex: '#232c38', accentHex: '#0d121a', seed: 19, size: 256, normalStrength: 1.15, uvScale: 0.72 },
    false,
  );
  floorObsidian.roughness = 0.56;
  floorObsidian.specularIntensity = 0.46;

  // Bucket 2: Warm gold-veined white Calacatta architectural marble (Atrium, Vault, destructible counters & columns!)
  const marbleBundle = createVeinedMarblePbr(scene, 'hv_marble_wall', 0.62);
  b.registerMaterial(marbleBundle.material, marbleBundle.textures, true);
  const marbleWall = marbleBundle.material;

  // Bucket 3: Dark brushed architectural titanium / steel (frames, skylight trusses, server bulkheads)
  const titaniumDark = registerForged(
    'titanium_dark',
    'brushed_metal_trim',
    { baseHex: '#293342', accentHex: '#10151e', seed: 71, size: 256, normalStrength: 0.78, uvScale: 0.90 },
    true,
  );

  // Bucket 4: Fine brushed titanium deck plate (2F Mezzanine walking surface, stair treads, cold-aisle grating)
  const titaniumDeck = registerForged(
    'titanium_deck',
    'diamond_plate',
    { baseHex: '#505e70', accentHex: '#1f2834', seed: 89, size: 256, normalStrength: 1.80, uvScale: 1.25 },
    true,
  );

  // Bucket 5: Matte obsidian-slate acoustic ceiling & clerestory cladding
  const obsidianCeiling = registerForged(
    'obsidian_ceiling',
    'acoustic_ceiling',
    { baseHex: '#1c2432', accentHex: '#0e131b', seed: 137, size: 256, normalStrength: 1.9, uvScale: 0.72 },
    false,
  );

  // Bucket 6: Brushed warm champagne-gold Swiss-bank brass trim
  const champagneGold = registerForged(
    'champagne_gold',
    'brushed_metal_trim',
    {
      baseHex: '#d2b068',
      accentHex: '#70582a',
      seed: 173,
      size: 256,
      normalStrength: 0.55,
      roughnessScale: 0.60,
      metallicBase: 0.80,
      uvScale: 1.0,
    },
    false,
  );
  champagneGold.metallic = 0.78;
  champagneGold.roughness = 0.34;

  // Bucket 7: Rich architectural walnut wood paneling (East Executive Suites & destructible wood dividers!)
  const walnutWood = registerForged(
    'walnut_wood',
    'plywood_softwall',
    { baseHex: '#70472b', accentHex: '#331d0f', seed: 211, size: 256, normalStrength: 2.2, uvScale: 0.82 },
    true,
  );
  walnutWood.roughness = 0.68;
  walnutWood.specularIntensity = 0.32;

  // Bucket 8: Reinforced structural concrete (Vault security piers & South Armored Loading Dock!)
  const concreteGarage = registerForged(
    'concrete_garage',
    'formwork_concrete',
    { baseHex: '#707780', accentHex: '#3c424b', seed: 241, size: 256, normalStrength: 2.3, uvScale: 0.64 },
    true,
  );
  concreteGarage.roughness = 0.82;
  concreteGarage.specularIntensity = 0.24;

  // Bucket 9: Security masonry red-brown brick (South Loading Dock guard booth!)
  const brickSecurity = registerForged(
    'brick_security',
    'tactical_brick',
    { baseHex: '#8d4838', accentHex: '#3e1e17', seed: 277, size: 256, normalStrength: 2.8, uvScale: 0.84 },
    true,
  );
  brickSecurity.roughness = 0.84;

  // Bucket 10 & 11: HDR Emissive architectural LED strips (Cobalt Server Blue + Warm Champagne Gold)
  const makeHdrStripMat = (name: string, r: number, g: number, bl: number): StandardMaterial => {
    const m = new StandardMaterial(`hv_led_${name}`, scene);
    m.emissiveColor = new Color3(r, g, bl);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    b.registerMaterial(m);
    return m;
  };
  const glowCobalt = makeHdrStripMat('cobalt', 0.26, 1.55, 2.70);
  const glowChampagne = makeHdrStripMat('champagne', 2.40, 1.86, 1.02);

  // Alpine twilight sky backdrop visible through Grand Atrium & Vault Rotunda skylights
  b.addSkyBackdrop('#0c182c', '#1f3658', '#33537b');

  // Elevations
  const MEZ_Y = 3.4; // 2F Executive Mezzanine Balcony elevation
  const H_WING = 5.6; // West Server Farm, East Executive Suites & South Loading Dock height
  const H_ATRIUM = 8.4; // Double-height North Grand Banking Atrium & Central Vault Rotunda height

  // =========================================================================
  // ARCHITECTURAL HELPERS (ZERO COPLANAR Z-FIGHTING — INSET LONG AXIS!)
  // =========================================================================
  const addFramedWall = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial,
    accentLed?: StandardMaterial,
    ledHeight = 3.15,
  ): void => {
    b.addSolid(name, x0, y0, z0, x1, y1, z1, mat, 'concrete', true);
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    if (dx < 0.16 || dz < 0.16) return;
    const thinX = dx < dz;
    const tx0 = thinX ? x0 - 0.026 : x0 + 0.024;
    const tx1 = thinX ? x1 + 0.026 : x1 - 0.024;
    const tz0 = thinX ? z0 + 0.024 : z0 - 0.026;
    const tz1 = thinX ? z1 - 0.024 : z1 + 0.026;
    if (tx1 > tx0 + 0.04 && tz1 > tz0 + 0.04) {
      b.addDeco(`${name}_base`, tx0, y0, tz0, tx1, Math.min(y1, y0 + 0.28), tz1, titaniumDark);
      b.addDeco(`${name}_cap`, tx0, y1 - 0.24, tz0, tx1, y1, tz1, titaniumDark);
      if (accentLed && y1 - y0 >= ledHeight + 0.4) {
        const lx0 = thinX ? x0 - 0.034 : x0 + 0.030;
        const lx1 = thinX ? x1 + 0.034 : x1 - 0.030;
        const lz0 = thinX ? z0 + 0.030 : z0 - 0.034;
        const lz1 = thinX ? z1 - 0.030 : z1 + 0.034;
        b.addDeco(`${name}_led`, lx0, y0 + ledHeight, lz0, lx1, y0 + ledHeight + 0.06, lz1, accentLed);
      }
    }
  };

  const addArchitecturalLight = (
    id: string,
    x: number,
    y: number,
    z: number,
    alongX: boolean,
    ledMat: StandardMaterial,
    color: [number, number, number],
    intensity: number,
    range: number,
    length = 2.6,
    shootable = false,
  ): void => {
    const hw = alongX ? length * 0.5 : 0.16;
    const hd = alongX ? 0.16 : length * 0.5;
    b.addDeco(`${id}_frame`, x - hw, y + 0.04, z - hd, x + hw, y + 0.16, z + hd, titaniumDark, false);
    if (!shootable) {
      b.addDeco(`${id}_strip`, x - hw * 0.88, y - 0.01, z - hd * 0.68, x + hw * 0.88, y + 0.04, z + hd * 0.68, ledMat, false);
    }
    b.addRoomLight({
      id,
      position: new Vector3(x, y - 0.24, z),
      color,
      intensity,
      range,
      shootableFixture: shootable,
      ceilingY: y + 0.14,
      flushMount: true,
      alongX,
    });
  };

  const addWingPlaque = (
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
      bgHex: '#11161f',
      textHex: '#f3f6fb',
      emissive: true,
      roughness: 0.42,
      metallic: 0.28,
      grime: false,
    });
  };

  // =========================================================================
  // 2. 46m x 56m FLOOR SLAB, ARCHITECTURAL INLAYS & OUTER PERIMETER SHELL
  // =========================================================================
  b.addSolid('floor_obsidian_main', -23.4, -0.4, -28.4, 23.4, 0.0, 28.4, floorObsidian, 'concrete', true);

  // North Grand Banking Atrium marble & brushed gold/brass ceremonial floor inlays (0.016m relief, ZERO Z-fighting!)
  b.addDeco('atrium_marble_runner', -3.6, 0.002, -23.8, 3.6, 0.008, -8.6, marbleWall, false);
  b.addDeco('atrium_gold_rail_w', -3.86, 0.004, -23.8, -3.62, 0.016, -8.6, champagneGold, false);
  b.addDeco('atrium_gold_rail_e', 3.62, 0.004, -23.8, 3.86, 0.016, -8.6, champagneGold, false);
  // Inner recessed-step gold pinstripes & transverse ceremonial bay dividers across the marble aisle
  b.addDeco('atrium_gold_inner_w', -3.26, 0.009, -23.6, -3.14, 0.024, -8.8, champagneGold, false);
  b.addDeco('atrium_gold_inner_e', 3.14, 0.009, -23.6, 3.26, 0.024, -8.8, champagneGold, false);
  for (const gz of [-23.6, -19.8, -16.0, -12.2, -8.8]) {
    b.addDeco(`atrium_gold_bar_${gz}`, -3.14, 0.009, gz - 0.06, 3.14, 0.024, gz + 0.06, champagneGold, false);
  }
  // Lateral brushed-brass floor guides leading cleanly from Atrium aisle to West & East Grand Staircases
  b.addDeco('atrium_stair_guide_w', -19.4, 0.004, -10.88, -3.88, 0.016, -10.72, champagneGold, false);
  b.addDeco('atrium_stair_guide_e', 3.88, 0.004, -10.88, 19.4, 0.016, -10.72, champagneGold, false);

  // Central Vault Rotunda brushed gold/brass dual-ring perimeter inlays & cardinal sanctuary strips (0.016m proud)
  b.addDeco('rotunda_frame_n', -6.95, 0.004, -6.95, 6.95, 0.016, -6.58, champagneGold, false);
  b.addDeco('rotunda_frame_s', -6.95, 0.004, 6.58, 6.95, 0.016, 6.95, champagneGold, false);
  b.addDeco('rotunda_frame_w', -6.95, 0.004, -6.56, -6.58, 0.016, 6.56, champagneGold, false);
  b.addDeco('rotunda_frame_e', 6.58, 0.004, -6.56, 6.95, 0.016, 6.56, champagneGold, false);
  // Inner concentric Rotunda perimeter brass inlay ring (`+-5.86..+-6.02`) + 4 cardinal leads to Vault Core dais
  b.addDeco('rotunda_inner_n', -6.02, 0.004, -6.02, 6.02, 0.016, -5.86, champagneGold, false);
  b.addDeco('rotunda_inner_s', -6.02, 0.004, 5.86, 6.02, 0.016, 6.02, champagneGold, false);
  b.addDeco('rotunda_inner_w', -6.02, 0.004, -5.84, -5.86, 0.016, 5.84, champagneGold, false);
  b.addDeco('rotunda_inner_e', 5.86, 0.004, -5.84, 6.02, 0.016, 5.84, champagneGold, false);
  b.addDeco('rotunda_lead_n', -0.10, 0.004, -5.84, 0.10, 0.016, -1.96, champagneGold, false);
  b.addDeco('rotunda_lead_s', -0.10, 0.004, 1.96, 0.10, 0.016, 5.84, champagneGold, false);
  b.addDeco('rotunda_lead_w', -5.84, 0.004, -0.10, -1.96, 0.016, 0.10, champagneGold, false);
  b.addDeco('rotunda_lead_e', 1.96, 0.004, -0.10, 5.14, 0.016, 0.10, champagneGold, false);
  // Glowing gold/cobalt core pedestal dais under central bullion stack
  b.addDeco('vault_core_dais', -1.85, 0.003, -1.45, 1.85, 0.011, 1.45, titaniumDeck);
  b.addDeco('vault_core_halo_n', -1.92, 0.005, -1.52, 1.92, 0.014, -1.44, glowCobalt);
  b.addDeco('vault_core_halo_s', -1.92, 0.005, 1.44, 1.92, 0.014, 1.52, glowCobalt);
  b.addDeco('vault_core_halo_w', -1.92, 0.005, -1.44, -1.84, 0.014, 1.44, glowChampagne);
  b.addDeco('vault_core_halo_e', 1.84, 0.005, -1.44, 1.92, 0.014, 1.44, glowChampagne);

  // West Server Farm cold-aisle titanium floor grating & cobalt guide strips
  b.addDeco('srv_grate_n', -16.6, 0.003, -6.4, -14.2, 0.010, -1.6, titaniumDeck);
  b.addDeco('srv_grate_s', -16.6, 0.003, 2.0, -14.2, 0.010, 12.2, titaniumDeck);
  b.addDeco('srv_led_w', -16.72, 0.004, -6.2, -16.64, 0.011, 12.0, glowCobalt);
  b.addDeco('srv_led_e', -14.16, 0.004, -6.2, -14.08, 0.011, 12.0, glowCobalt);

  // East Executive Suites warm walnut floor inlay & VIP carpet runner
  b.addDeco('exec_wood_inlay_n', 10.6, 0.003, -6.6, 17.8, 0.009, 2.2, walnutWood);
  b.addDeco('exec_wood_inlay_s', 10.6, 0.003, 5.6, 17.8, 0.009, 14.4, walnutWood);

  // South Armored Loading Dock raw concrete garage apron (`Z +16.2..+27.8`)
  b.addDeco('dock_concrete_slab', -22.6, 0.003, 16.4, 22.6, 0.009, 27.6, concreteGarage);
  b.addDeco('dock_bay_stripe_n', -12.0, 0.005, 19.2, 4.0, 0.011, 19.38, champagneGold);
  b.addDeco('dock_bay_stripe_s', -12.0, 0.005, 24.6, 4.0, 0.011, 24.78, champagneGold);

  // Outer 46m x 56m Indestructible Perimeter Containment Shell (`X = +-23`, `Z = +-28`)
  addFramedWall('perim_north', -23.4, 0, -28.4, 23.4, H_ATRIUM, -28.0, marbleWall, glowChampagne, 3.6);
  addFramedWall('perim_south', -23.4, 0, 28.0, 23.4, H_WING, 28.4, concreteGarage, glowChampagne, 3.3);
  addFramedWall('perim_west_atrium', -23.4, 0, -28.0, -23.0, H_ATRIUM, -9.0, marbleWall, glowChampagne, 3.6);
  addFramedWall('perim_west_srv', -23.4, 0, -9.0, -23.0, H_WING, 16.0, titaniumDark, glowCobalt, 3.15);
  addFramedWall('perim_west_dock', -23.4, 0, 16.0, -23.0, H_WING, 28.0, concreteGarage);
  addFramedWall('perim_east_atrium', 23.0, 0, -28.0, 23.4, H_ATRIUM, -9.0, marbleWall, glowChampagne, 3.6);
  addFramedWall('perim_east_exec', 23.0, 0, -9.0, 23.4, H_WING, 16.0, walnutWood, glowChampagne, 3.15);
  addFramedWall('perim_east_dock', 23.0, 0, 16.0, 23.4, H_WING, 28.0, concreteGarage);

  // Rolled armored steel garage bay doors recessed decoratively along South Perimeter (`Z = +27.95`)
  for (const bx of [-14.0, 0.0, 14.0]) {
    b.addDeco(`dock_bay_door_${bx}`, bx - 3.6, 0.02, 27.86, bx + 3.6, 4.2, 28.0, titaniumDark);
    b.addDeco(`dock_bay_hdr_${bx}`, bx - 3.8, 4.2, 27.78, bx + 3.8, 4.5, 28.0, champagneGold);
  }

  // Rhythmic architectural wall pilasters along North Atrium & Wings
  for (const px of [-16.0, -8.0, 0.0, 8.0, 16.0]) {
    b.addDeco(`perim_rib_n_${px}`, px - 0.22, 0.28, -28.02, px + 0.22, H_ATRIUM - 0.24, -27.84, titaniumDark);
  }
  for (const pz of [-22.0, -14.0, -4.0, 4.0, 12.0, 22.0]) {
    const hMax = pz < -9.0 ? H_ATRIUM - 0.24 : H_WING - 0.24;
    b.addDeco(`perim_rib_w_${pz}`, -23.02, 0.28, pz - 0.20, -22.86, hMax, pz + 0.20, titaniumDark);
    b.addDeco(`perim_rib_e_${pz}`, 22.86, 0.28, pz - 0.20, 23.02, hMax, pz + 0.20, titaniumDark);
  }

  // =========================================================================
  // 3. ROOFS, DOUBLE-HEIGHT ATRIUM SKYLIGHT & VAULT ROTUNDA OCULUS (y = 8.4m)
  // =========================================================================
  // 5.6m Roofs over West Server Farm, East Executive Suites, South Apron & South Loading Dock
  b.addSolid('roof_west_srv', -23.2, H_WING, -9.0, -9.0, H_WING + 0.35, 16.0, obsidianCeiling, 'concrete', false);
  b.addSolid('roof_east_exec', 9.0, H_WING, -9.0, 23.2, H_WING + 0.35, 16.0, obsidianCeiling, 'concrete', false);
  b.addSolid('roof_south_dock', -23.2, H_WING, 16.0, 23.2, H_WING + 0.35, 28.2, obsidianCeiling, 'concrete', false);
  b.addSolid('roof_south_apron', -9.0, H_WING, 9.0, 9.0, H_WING + 0.35, 16.0, obsidianCeiling, 'concrete', false);

  // Structural ceiling beams inside 5.6m wings
  for (const bz of [-4.0, 4.0, 12.0]) {
    b.addDeco(`wing_beam_w_${bz}`, -22.9, H_WING - 0.30, bz - 0.15, -9.1, H_WING, bz + 0.15, titaniumDark);
    b.addDeco(`wing_beam_e_${bz}`, 9.1, H_WING - 0.30, bz - 0.15, 22.9, H_WING, bz + 0.15, titaniumDark);
  }
  for (const bx of [-15.0, -5.0, 5.0, 15.0]) {
    b.addDeco(`dock_beam_${bx}`, bx - 0.16, H_WING - 0.32, 16.1, bx + 0.16, H_WING, 27.9, titaniumDark);
  }

  // Clerestory Vertical Seals rising from Wing Roof (5.6m) to Double-Height Skylight Roof (8.4m)
  b.addSolid('clere_atrium_sw', -23.2, H_WING, -9.2, -9.0, H_ATRIUM, -8.85, marbleWall, 'concrete', false);
  b.addSolid('clere_atrium_se', 9.0, H_WING, -9.2, 23.2, H_ATRIUM, -8.85, marbleWall, 'concrete', false);
  b.addSolid('clere_vault_w', -9.2, H_WING, -9.0, -8.85, H_ATRIUM, 9.2, marbleWall, 'concrete', false);
  b.addSolid('clere_vault_e', 8.85, H_WING, -9.0, 9.2, H_ATRIUM, 9.2, marbleWall, 'concrete', false);
  b.addSolid('clere_vault_s', -9.2, H_WING, 8.85, 9.2, H_ATRIUM, 9.2, marbleWall, 'concrete', false);

  // Clerestory glowing cove strips
  b.addDeco('clere_cove_w', -8.84, H_WING + 0.12, -8.6, -8.76, H_WING + 0.22, 8.6, glowCobalt);
  b.addDeco('clere_cove_e', 8.76, H_WING + 0.12, -8.6, 8.84, H_WING + 0.22, 8.6, glowChampagne);
  b.addDeco('clere_cove_s', -8.6, H_WING + 0.12, 8.76, 8.6, H_WING + 0.22, 8.84, glowChampagne);

  // North Grand Banking Atrium Roof (`Y = 8.05..8.40`) framing massive sunlit central skylight (`X [-12..+12], Z [-21.5..-11.5]`)
  b.addSolid('atrium_roof_n', -23.2, H_ATRIUM - 0.35, -28.2, 23.2, H_ATRIUM, -21.5, obsidianCeiling, 'concrete', false);
  b.addSolid('atrium_roof_s', -23.2, H_ATRIUM - 0.35, -11.5, 23.2, H_ATRIUM, -8.9, obsidianCeiling, 'concrete', false);
  b.addSolid('atrium_roof_w', -23.2, H_ATRIUM - 0.35, -21.5, -12.0, H_ATRIUM, -11.5, obsidianCeiling, 'concrete', false);
  b.addSolid('atrium_roof_e', 12.0, H_ATRIUM - 0.35, -21.5, 23.2, H_ATRIUM, -11.5, obsidianCeiling, 'concrete', false);

  // Atrium Skylight Curbs, Titanium Louvers & Champagne Halo
  b.addDeco('atr_sky_n', -12.2, H_ATRIUM - 0.52, -21.7, 12.2, H_ATRIUM - 0.08, -21.35, titaniumDark);
  b.addDeco('atr_sky_s', -12.2, H_ATRIUM - 0.52, -11.65, 12.2, H_ATRIUM - 0.08, -11.3, titaniumDark);
  b.addDeco('atr_sky_w', -12.2, H_ATRIUM - 0.52, -21.35, -11.85, H_ATRIUM - 0.08, -11.65, titaniumDark);
  b.addDeco('atr_sky_e', 11.85, H_ATRIUM - 0.52, -21.35, 12.2, H_ATRIUM - 0.08, -11.65, titaniumDark);
  b.addDeco('atr_halo_n', -11.8, H_ATRIUM - 0.50, -21.40, 11.8, H_ATRIUM - 0.42, -21.32, glowChampagne);
  b.addDeco('atr_halo_s', -11.8, H_ATRIUM - 0.50, -11.68, 11.8, H_ATRIUM - 0.42, -11.60, glowChampagne);
  for (const lx of [-8.0, -4.0, 0.0, 4.0, 8.0]) {
    b.addDeco(`atr_louver_${lx}`, lx - 0.12, H_ATRIUM - 0.34, -21.4, lx + 0.12, H_ATRIUM - 0.06, -11.6, titaniumDark);
  }
  b.addDeco('atr_spine_z', -11.9, H_ATRIUM - 0.42, -16.65, 11.9, H_ATRIUM - 0.18, -16.35, titaniumDark);

  // Vault Rotunda Overhead Skylight Ring (`Y = 8.05..8.40`, open well `X [-5.6..+5.6], Z [-5.6..+5.6]`)
  b.addSolid('rot_roof_n', -9.1, H_ATRIUM - 0.35, -8.9, 9.1, H_ATRIUM, -5.6, obsidianCeiling, 'concrete', false);
  b.addSolid('rot_roof_s', -9.1, H_ATRIUM - 0.35, 5.6, 9.1, H_ATRIUM, 9.1, obsidianCeiling, 'concrete', false);
  b.addSolid('rot_roof_w', -9.1, H_ATRIUM - 0.35, -5.6, -5.6, H_ATRIUM, 5.6, obsidianCeiling, 'concrete', false);
  b.addSolid('rot_roof_e', 5.6, H_ATRIUM - 0.35, -5.6, 9.1, H_ATRIUM, 5.6, obsidianCeiling, 'concrete', false);

  b.addDeco('oculus_curb_n', -5.85, H_ATRIUM - 0.54, -5.85, 5.85, H_ATRIUM - 0.08, -5.50, titaniumDark);
  b.addDeco('oculus_curb_s', -5.85, H_ATRIUM - 0.54, 5.50, 5.85, H_ATRIUM - 0.08, 5.85, titaniumDark);
  b.addDeco('oculus_curb_w', -5.85, H_ATRIUM - 0.54, -5.50, -5.50, H_ATRIUM - 0.08, 5.50, titaniumDark);
  b.addDeco('oculus_curb_e', 5.50, H_ATRIUM - 0.54, -5.50, 5.85, H_ATRIUM - 0.08, 5.50, titaniumDark);
  b.addDeco('oculus_halo_n', -5.48, H_ATRIUM - 0.52, -5.54, 5.48, H_ATRIUM - 0.44, -5.46, glowChampagne);
  b.addDeco('oculus_halo_s', -5.48, H_ATRIUM - 0.52, 5.46, 5.48, H_ATRIUM - 0.44, 5.54, glowChampagne);
  b.addDeco('oculus_halo_w', -5.54, H_ATRIUM - 0.52, -5.46, -5.46, H_ATRIUM - 0.44, 5.46, glowCobalt);
  b.addDeco('oculus_halo_e', 5.46, H_ATRIUM - 0.52, -5.46, 5.54, H_ATRIUM - 0.44, 5.46, glowCobalt);

  // Diagonal octagonal oculus spandrels & skylight cross-ribs
  for (const [cx, cz, yaw] of [
    [-4.85, -4.85, Math.PI * 0.25],
    [4.85, -4.85, -Math.PI * 0.25],
    [-4.85, 4.85, -Math.PI * 0.25],
    [4.85, 4.85, Math.PI * 0.25],
  ] as const) {
    const spandrel = MeshBuilder.CreateBox(`hv_oculus_sp_${cx}_${cz}`, { width: 2.5, height: 0.42, depth: 0.52 }, scene);
    spandrel.position.set(cx, H_ATRIUM - 0.34, cz);
    spandrel.rotation.y = yaw;
    b.addBucketMesh(spandrel, titaniumDark, false);
  }
  for (const lz of [-2.8, 0.0, 2.8]) {
    b.addDeco(`oculus_rib_${lz}`, -5.55, H_ATRIUM - 0.30, lz - 0.10, 5.55, H_ATRIUM - 0.05, lz + 0.10, titaniumDark, false);
  }

  // =========================================================================
  // 4. NORTH GRAND BANKING ATRIUM: 2F MEZZANINE, TWIN GRAND STAIRS & MARBLE COVER
  // =========================================================================
  const addMezzanineDeck = (name: string, x0: number, z0: number, x1: number, z1: number): void => {
    b.addSolid(name, x0, MEZ_Y - 0.22, z0, x1, MEZ_Y - 0.03, z1, titaniumDark, 'thin_metal', true);
    b.addSolid(`${name}_tread`, x0, MEZ_Y - 0.03, z0, x1, MEZ_Y, z1, titaniumDeck, 'thin_metal', true);
  };

  // Sweeping North Executive Mezzanine Balcony (`y = 3.4m`)
  addMezzanineDeck('mez_north_main', -17.4, -27.95, 17.4, -22.2);
  addMezzanineDeck('mez_west_spur', -22.95, -27.95, -17.4, -16.0);
  addMezzanineDeck('mez_east_spur', 17.4, -27.95, 22.95, -16.0);
  addMezzanineDeck('mez_center_prom', -4.4, -22.2, 4.4, -18.8);

  // Champagne-gold underside fascia & LED cove along Mezzanine edge
  b.addDeco('mez_fas_w', -17.4, MEZ_Y - 0.26, -22.26, -4.4, MEZ_Y + 0.02, -22.14, champagneGold);
  b.addDeco('mez_fas_e', 4.4, MEZ_Y - 0.26, -22.26, 17.4, MEZ_Y + 0.02, -22.14, champagneGold);
  b.addDeco('mez_fas_c', -4.46, MEZ_Y - 0.26, -18.86, 4.46, MEZ_Y + 0.02, -18.74, champagneGold);
  b.addDeco('mez_led_c', -4.1, MEZ_Y - 0.28, -18.84, 4.1, MEZ_Y - 0.22, -18.76, glowChampagne);

  // Grounded structural colonnade columns supporting the 2F Mezzanine (`y = 0..3.18m`)
  // Enriched with molded stepped marble plinths & upper brushed-brass capitals (>= 0.04m outset, ZERO Z-fighting!)
  for (const [cx, cz, tag] of [
    [-17.4, -22.4, 'mw'],
    [-4.4, -22.4, 'mcw'],
    [4.4, -22.4, 'mce'],
    [17.4, -22.4, 'me'],
    [-4.15, -19.05, 'pw'],
    [4.15, -19.05, 'pe'],
    [-17.6, -16.25, 'sw'],
    [17.6, -16.25, 'se'],
  ] as const) {
    b.addSolid(`mez_col_${tag}`, cx - 0.24, 0, cz - 0.24, cx + 0.24, MEZ_Y - 0.22, cz + 0.24, marbleWall, 'concrete', true);
    // Molded lower marble base plinth + dark titanium reveal + brushed-brass astragal ring
    b.addDeco(`mez_col_plinth_${tag}`, cx - 0.34, 0.0, cz - 0.34, cx + 0.34, 0.20, cz + 0.34, marbleWall, false);
    b.addDeco(`mez_col_neck_${tag}`, cx - 0.29, 0.20, cz - 0.29, cx + 0.29, 0.32, cz + 0.29, titaniumDark, false);
    b.addDeco(`mez_col_ring_${tag}`, cx - 0.31, 0.32, cz - 0.31, cx + 0.31, 0.38, cz + 0.31, champagneGold, false);
    // Upper molded capital: brass astragal collar + marble echinus flare + stepped brass abacus crown
    b.addDeco(`mez_col_ast_${tag}`, cx - 0.28, MEZ_Y - 0.66, cz - 0.28, cx + 0.28, MEZ_Y - 0.58, cz + 0.28, champagneGold, false);
    b.addDeco(`mez_col_ech_${tag}`, cx - 0.31, MEZ_Y - 0.58, cz - 0.31, cx + 0.31, MEZ_Y - 0.40, cz + 0.31, marbleWall, false);
    b.addDeco(`mez_col_cap_${tag}`, cx - 0.35, MEZ_Y - 0.40, cz - 0.35, cx + 0.35, MEZ_Y - 0.22, cz + 0.35, champagneGold, false);
  }

  // Twin Wide Grand Staircases (`width = 3.0m`, `run = 6.6m`, `rise = 3.4m`, slope `0.515 <= 0.55`!)
  b.addStaircase({
    name: 'hv_grand_stairs_west',
    x0: -22.9,
    z0: -16.0,
    x1: -19.9,
    z1: -9.4,
    yLow: 0,
    yHigh: MEZ_Y,
    riseAxis: '-z',
    treadMat: titaniumDeck,
    railMat: titaniumDark,
    surface: 'thin_metal',
    railSides: 'max',
  });
  // Solid marble under-stair soffit enclosure eliminating low crawl wedge beneath West Grand Stairs
  b.addSolid('hv_stairs_west_soffit', -22.88, 0, -15.96, -19.94, 1.48, -13.0, marbleWall, 'concrete', true);

  b.addStaircase({
    name: 'hv_grand_stairs_east',
    x0: 19.9,
    z0: -16.0,
    x1: 22.9,
    z1: -9.4,
    yLow: 0,
    yHigh: MEZ_Y,
    riseAxis: '-z',
    treadMat: titaniumDeck,
    railMat: titaniumDark,
    surface: 'thin_metal',
    railSides: 'min',
  });
  b.addSolid('hv_stairs_east_soffit', 19.94, 0, -15.96, 22.88, 1.48, -13.0, marbleWall, 'concrete', true);

  // Shatterable Glass Mezzanine Railings overlooking North Grand Atrium (`y = 3.4..4.46m`!)
  const mezGlassSpecs: Array<[string, number, number, number]> = [
    ['hv_glass_mez_w1', -14.2, -22.25, 3.6],
    ['hv_glass_mez_w2', -8.0, -22.25, 3.6],
    ['hv_glass_mez_center', 0.0, -18.85, 5.2],
    ['hv_glass_mez_e1', 8.0, -22.25, 3.6],
    ['hv_glass_mez_e2', 14.2, -22.25, 3.6],
  ];
  for (const [id, gx, gz, w] of mezGlassSpecs) {
    b.addGlassPartition({
      id,
      position: new Vector3(gx, MEZ_Y + 0.54, gz),
      yawRad: 0,
      width: w,
      height: 1.02,
      roomA: 'hv_mezzanine_2f',
      roomB: 'hv_grand_atrium',
      frameMat: titaniumDark,
      floorY: MEZ_Y,
      ceilingY: MEZ_Y + 1.08,
    });
  }

  // Open titanium-gold side guard railings along Mezzanine spurs & center promontory sides
  const addMezSideRailZ = (id: string, xMid: number, z0: number, z1: number): void => {
    b.addSolid(`${id}_top`, xMid - 0.04, MEZ_Y + 0.96, z0, xMid + 0.04, MEZ_Y + 1.04, z1, champagneGold, 'thin_metal', false);
    b.addDeco(`${id}_mid`, xMid - 0.025, MEZ_Y + 0.54, z0, xMid + 0.025, MEZ_Y + 0.60, z1, titaniumDark);
    b.addDeco(`${id}_toe`, xMid - 0.04, MEZ_Y + 0.02, z0, xMid + 0.04, MEZ_Y + 0.12, z1, titaniumDark);
    const posts = Math.max(2, Math.round(Math.abs(z1 - z0) / 1.4));
    for (let i = 0; i <= posts; i++) {
      const pz = z0 + (z1 - z0) * (i / posts);
      b.addDeco(`${id}_p${i}`, xMid - 0.035, MEZ_Y, pz - 0.035, xMid + 0.035, MEZ_Y + 1.02, pz + 0.035, titaniumDark);
    }
  };
  addMezSideRailZ('rail_prom_w', -4.38, -22.2, -18.85);
  addMezSideRailZ('rail_prom_e', 4.38, -22.2, -18.85);
  addMezSideRailZ('rail_spur_w', -17.42, -22.2, -17.4);
  addMezSideRailZ('rail_spur_e', 17.42, -22.2, -17.4);

  // Destructible Marble Bank Teller Counters (`materialKind: 'marble'`, 2 volumes, vaultable!)
  b.addDestructibleMaterial({
    id: 'hv_marble_teller_w',
    x0: -12.2,
    y0: 0,
    z0: -18.2,
    x1: -6.0,
    y1: 1.18,
    z1: -17.3,
    material: marbleWall,
    materialKind: 'marble',
    voxelSizeM: 0.22,
    voxelHp: 120,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'hv_marble_teller_e',
    x0: 6.0,
    y0: 0,
    z0: -18.2,
    x1: 12.2,
    y1: 1.18,
    z1: -17.3,
    material: marbleWall,
    materialKind: 'marble',
    voxelSizeM: 0.22,
    voxelHp: 120,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });

  // Destructible Fluted Marble Atrium Columns (`materialKind: 'marble'`, 2 hero columns + molded plinths & brass skylight capitals!)
  for (const [cx, cz, tag] of [
    [-9.2, -13.0, 'nw'],
    [9.2, -13.0, 'ne'],
  ] as const) {
    b.addDestructibleMaterial({
      id: `hv_marble_col_${tag}`,
      x0: cx - 0.48,
      y0: 0,
      z0: cz - 0.48,
      x1: cx + 0.48,
      y1: 4.0,
      z1: cz + 0.48,
      material: marbleWall,
      materialKind: 'marble',
      voxelSizeM: 0.22,
      voxelHp: 125,
      solidTopAnchorFromY: 3.3,
      includeRebar: true,
      castShadow: true,
    });
    // Stepped molded base plinth (titanium toe + carved marble dado + brushed brass torus collar)
    b.addDeco(`atr_col_base_${tag}`, cx - 0.62, 0.0, cz - 0.62, cx + 0.62, 0.14, cz + 0.62, titaniumDark, false);
    b.addDeco(`atr_col_dado_${tag}`, cx - 0.56, 0.14, cz - 0.56, cx + 0.56, 0.34, cz + 0.56, marbleWall, false);
    b.addDeco(`atr_col_torus_${tag}`, cx - 0.54, 0.34, cz - 0.54, cx + 0.54, 0.42, cz + 0.54, champagneGold, false);
    // Mid-height brushed brass gallery capital
    b.addDeco(`atr_col_ast_${tag}`, cx - 0.54, 3.92, cz - 0.54, cx + 0.54, 4.00, cz + 0.54, champagneGold, false);
    b.addDeco(`atr_col_cap_${tag}`, cx - 0.60, 4.00, cz - 0.60, cx + 0.60, 4.16, cz + 0.60, champagneGold, false);
    b.addSolid(`atr_col_upper_${tag}`, cx - 0.42, 4.16, cz - 0.42, cx + 0.42, H_ATRIUM - 0.30, cz + 0.42, marbleWall, 'concrete', false);
    // Upper double-height skylight crown capital
    b.addDeco(`atr_col_hi_ast_${tag}`, cx - 0.48, H_ATRIUM - 0.76, cz - 0.48, cx + 0.48, H_ATRIUM - 0.64, cz + 0.48, champagneGold, false);
    b.addDeco(`atr_col_hi_frz_${tag}`, cx - 0.52, H_ATRIUM - 0.64, cz - 0.52, cx + 0.52, H_ATRIUM - 0.46, cz + 0.52, marbleWall, false);
    b.addDeco(`atr_col_hi_ab_${tag}`, cx - 0.58, H_ATRIUM - 0.46, cz - 0.58, cx + 0.58, H_ATRIUM - 0.30, cz + 0.58, champagneGold, false);
  }

  // Clean Grand Atrium Plaque mounted flush inside the solid North Atrium marble wall above 2F Mezzanine
  addWingPlaque('atrium', 0.0, 5.95, -27.80, 0, 'GRAND ATRIUM', '#d4b26a', 3.0, 0.72);

  // =========================================================================
  // 5. CENTRAL VAULT ROTUNDA (`X -8.5..+8.5, Z -8.5..+8.5`)
  // =========================================================================
  // North Vault Partition Wall (`Z = -8.5`) — leaves huge 8.8m Open Vault North Archway `X [-4.4..+4.4]`!
  addFramedWall('vault_n_wing_w', -8.7, 0, -8.75, -4.4, H_WING, -8.25, marbleWall, glowChampagne);
  addFramedWall('vault_n_wing_e', 4.4, 0, -8.75, 8.7, H_WING, -8.25, marbleWall, glowChampagne);
  b.addSolid('vault_n_arch_hdr', -4.4, 4.45, -8.75, 4.4, H_WING, -8.25, titaniumDark, 'reinforced_steel', false);
  b.addDeco('vault_n_arch_gold', -4.36, 4.38, -8.79, 4.36, 4.50, -8.21, champagneGold);
  addWingPlaque('vault', 0.0, 5.02, -8.80, 0, 'VAULT ROTUNDA', '#d4b26a', 2.8, 0.72);

  // South Vault Partition Wall (`Z = +8.5`) — leaves huge 8.8m Open Vault South Archway `X [-4.4..+4.4]`!
  addFramedWall('vault_s_wing_w', -8.7, 0, 8.25, -4.4, H_WING, 8.75, marbleWall, glowChampagne);
  addFramedWall('vault_s_wing_e', 4.4, 0, 8.25, 8.7, H_WING, 8.75, marbleWall, glowChampagne);
  b.addSolid('vault_s_arch_hdr', -4.4, 4.45, 8.25, 4.4, H_WING, 8.75, titaniumDark, 'reinforced_steel', false);
  b.addDeco('vault_s_arch_gold', -4.36, 4.38, 8.21, 4.36, 4.50, 8.79, champagneGold);

  // West Vault Armored Bulkhead (`X = -8.5, Z [-3.4..+3.4]`) hosting Monumental Circular Bank Vault Blast Door
  // Leaves wide 4.4m NW Blast Arch `[-7.8..-3.4]` & 4.4m SW Blast Arch `[+3.4..+7.8]` into Server Farm!
  b.addSolid('vault_w_bulkhead', -8.70, 0, -3.4, -8.10, 4.45, 3.4, titaniumDark, 'reinforced_steel', true);
  b.addSolid('vault_w_arch_hdr', -8.70, 4.45, -8.25, -8.10, H_WING, 8.25, titaniumDark, 'reinforced_steel', false);
  b.addDeco('vault_w_gold_hdr', -8.74, 4.38, -3.4, -8.06, 4.50, 3.4, champagneGold);
  b.addDeco('vault_w_led', -8.06, 4.26, -3.2, -8.00, 4.34, 3.2, glowChampagne);
  b.addBankVaultDoor('hv_main_vault_door', -8.10, 0, -1.6, '+x', titaniumDark, champagneGold);

  // East Vault Wall (`X = +8.5`) — huge 8.4m Open East Blast Arch `[-4.2..+4.2]` + twin Shatterable Glass Walls!
  b.addSolid('vault_e_pier_n', 8.25, 0, -4.8, 8.75, H_WING, -4.2, marbleWall, 'concrete', true);
  b.addSolid('vault_e_pier_s', 8.25, 0, 4.2, 8.75, H_WING, 4.8, marbleWall, 'concrete', true);
  b.addSolid('vault_e_arch_hdr', 8.25, 4.45, -4.2, 8.75, H_WING, 4.2, titaniumDark, 'reinforced_steel', false);
  b.addDeco('vault_e_gold_hdr', 8.21, 4.38, -4.16, 8.79, 4.50, 4.16, champagneGold);
  b.addGlassPartition({
    id: 'hv_glass_boardroom_w',
    position: new Vector3(8.5, 1.48, -6.5),
    yawRad: Math.PI * 0.5,
    width: 3.0,
    height: 2.8,
    roomA: 'hv_vault_rotunda',
    roomB: 'hv_exec_suites',
    frameMat: titaniumDark,
    floorY: 0,
    ceilingY: H_WING,
  });
  b.addGlassPartition({
    id: 'hv_glass_lounge_w',
    position: new Vector3(8.5, 1.48, 6.5),
    yawRad: Math.PI * 0.5,
    width: 3.0,
    height: 2.8,
    roomA: 'hv_vault_rotunda',
    roomB: 'hv_exec_suites',
    frameMat: titaniumDark,
    floorY: 0,
    ceilingY: H_WING,
  });

  // Glowing Gold Bullion Core Pedestal at Rotunda Center `(0, 0, 0)`
  b.addGoldBullionPallet('hv_vault_bullion', 0.0, 0, 0.0, walnutWood, champagneGold, titaniumDark);

  // 4 Destructible Reinforced Concrete Security Piers (`materialKind: 'concrete'`) framing Vault Corners (`+-4.9, +-4.9`)
  for (const [cx, cz, tag] of [
    [-4.9, -4.9, 'nw'],
    [4.9, -4.9, 'ne'],
    [-4.9, 4.9, 'sw'],
    [4.9, 4.9, 'se'],
  ] as const) {
    b.addDestructibleMaterial({
      id: `hv_vault_pier_${tag}`,
      x0: cx - 0.46,
      y0: 0,
      z0: cz - 0.46,
      x1: cx + 0.46,
      y1: 3.9,
      z1: cz + 0.46,
      material: concreteGarage,
      materialKind: 'concrete',
      voxelSizeM: 0.22,
      voxelHp: 115,
      solidTopAnchorFromY: 3.2,
      includeRebar: true,
      castShadow: true,
    });
    b.addDeco(`vp_base_${tag}`, cx - 0.52, 0.0, cz - 0.52, cx + 0.52, 0.12, cz + 0.52, titaniumDark);
    b.addDeco(`vp_cap_${tag}`, cx - 0.52, 3.84, cz - 0.52, cx + 0.52, 4.02, cz + 0.52, champagneGold);
    b.addSolid(`vp_upper_${tag}`, cx - 0.38, 4.02, cz - 0.38, cx + 0.38, H_ATRIUM - 0.30, cz + 0.38, titaniumDark, 'reinforced_steel', false);
  }

  // Low vaultable champagne-trimmed marble security planters flanking Vault East & South-West approaches
  b.addVaultCover('hv_rot_planter_e', 5.2, 0, -1.4, 6.1, 0.88, 1.4, marbleWall, 'x', 'concrete');
  b.addDeco('hv_rot_planter_e_gold', 5.16, 0.80, -1.44, 6.14, 0.90, 1.44, champagneGold);

  // =========================================================================
  // 6. WEST COLD-AISLE SERVER FARM (`X -23..-8.5, Z -8.5..+16.0`)
  // =========================================================================
  // North Bulkhead (`Z = -8.5`): 3.6m West Corridor Portal + 3.0m Cold-Aisle Portal + Glass Wall + Drone Vent
  addFramedWall('srv_n_pier_w', -19.4, 0, -8.75, -18.4, H_WING, -8.25, titaniumDark);
  b.addSolid('srv_n_hdr_w', -23.0, 4.2, -8.75, -19.4, H_WING, -8.25, titaniumDark, 'reinforced_steel', false);
  b.addSolid('srv_n_hdr_mid', -18.4, 4.2, -8.75, -15.4, H_WING, -8.25, titaniumDark, 'reinforced_steel', false);
  b.addGlassPartition({
    id: 'hv_glass_srv_north',
    position: new Vector3(-13.8, 1.48, -8.5),
    yawRad: 0,
    width: 3.0,
    height: 2.8,
    roomA: 'hv_grand_atrium',
    roomB: 'hv_server_farm',
    frameMat: titaniumDark,
    floorY: 0,
    ceilingY: H_WING,
  });
  b.addWallWithDroneVent({
    name: 'hv_vent_srv_n',
    x0: -12.2,
    z0: -8.75,
    x1: -8.7,
    z1: -8.25,
    y0: 0,
    y1: H_WING,
    ventOffsetAlongWall: 1.75,
    mat: titaniumDark,
    trimMat: champagneGold,
    roomExt: 'hv_grand_atrium',
    roomInt: 'hv_server_farm',
    extNormal: new Vector3(0, 0, -1),
  });
  addWingPlaque('server_core', -16.9, 4.88, -8.80, 0, 'SERVER CORE', '#38bdf8', 2.6, 0.68);

  // West Outer Maintenance Corridor Partition (`X = -19.4`) with Soft Wall + 3 Wide Open Portals!
  addFramedWall('srv_w_seg_n', -19.65, 0, -5.0, -19.15, H_WING, -1.6, titaniumDark, glowCobalt);
  b.addSoftWall({
    id: 'hv_soft_srv_west',
    position: new Vector3(-19.4, 0, -0.2),
    yawRad: Math.PI * 0.5,
    width: 2.8,
    height: 3.0,
    roomA: 'hv_server_farm',
    roomB: 'hv_west_corridor',
  });
  b.addSolid('srv_w_soft_hdr', -19.65, 3.0, -1.6, -19.15, H_WING, 1.2, titaniumDark, 'reinforced_steel', false);
  addFramedWall('srv_w_seg_s', -19.65, 0, 6.6, -19.15, H_WING, 11.6, titaniumDark, glowCobalt);

  // Overhead Cobalt Datacenter Cable Trays
  b.addDeco('srv_tray_w', -18.2, 4.05, -6.8, -17.6, 4.24, 13.6, titaniumDark, false);
  b.addDeco('srv_tray_e', -12.8, 4.05, -6.8, -12.2, 4.24, 13.6, titaniumDark, false);
  b.addDeco('srv_tray_led', -15.52, 4.32, -6.8, -15.28, 4.40, 13.6, glowCobalt, false);

  // 2 Destructible Sheet-Metal Server Bulkheads (`materialKind: 'metal'`) breaking N-S server sightlines!
  b.addDestructibleMaterial({
    id: 'hv_metal_bulkhead_n',
    x0: -16.7,
    y0: 0,
    z0: -5.8,
    x1: -14.1,
    y1: 2.35,
    z1: -5.2,
    material: titaniumDark,
    materialKind: 'metal',
    voxelSizeM: 0.22,
    voxelHp: 165,
    includeRebar: true,
    castShadow: false,
  });
  b.addDestructibleMaterial({
    id: 'hv_metal_bulkhead_s',
    x0: -16.7,
    y0: 0,
    z0: 6.2,
    x1: -14.1,
    y1: 2.35,
    z1: 6.8,
    material: titaniumDark,
    materialKind: 'metal',
    voxelSizeM: 0.22,
    voxelHp: 165,
    includeRebar: true,
    castShadow: false,
  });

  // 10 Real Sketchfab Server Racks (`prop_server_rack`) in crisp dual cold-aisle rows
  const serverRacks: Array<[string, number, number, number]> = [
    ['hv_rack_w1', -17.9, -4.4, Math.PI * 0.5],
    ['hv_rack_w2', -17.9, -3.1, Math.PI * 0.5],
    ['hv_rack_w3', -17.9, 2.4, Math.PI * 0.5],
    ['hv_rack_w4', -17.9, 3.7, Math.PI * 0.5],
    ['hv_rack_w5', -17.9, 8.8, Math.PI * 0.5],
    ['hv_rack_w6', -17.9, 10.1, Math.PI * 0.5],
    ['hv_rack_e1', -12.8, -4.4, -Math.PI * 0.5],
    ['hv_rack_e2', -12.8, -3.1, -Math.PI * 0.5],
    ['hv_rack_e3', -12.8, 8.8, -Math.PI * 0.5],
    ['hv_rack_e4', -12.8, 10.1, -Math.PI * 0.5],
  ];
  for (const [name, rx, rz, yaw] of serverRacks) {
    b.addSketchfabServerRack(name, rx, 0, rz, yaw, 1.0);
  }

  // High-Tech Security Terminals (`prop_security_terminal`) in Server Core, South Vault Apron & 2F Mezzanine
  b.addSketchfabSecurityTerminal('hv_term_srv_mid', -15.4, 0, 0.2, 0, 1.0);
  b.addSketchfabSecurityTerminal('hv_term_srv_s', -15.4, 0, 13.2, Math.PI, 1.0);
  b.addSketchfabSecurityTerminal('hv_term_apron', 0.0, 0, 11.8, Math.PI, 1.0);
  b.addSketchfabSecurityTerminal('hv_term_mez_2f', 0.0, MEZ_Y, -21.2, 0, 1.0);

  // =========================================================================
  // 7. EAST EXECUTIVE SUITES & BOARDROOM (`X +8.5..+23, Z -8.5..+16.0`)
  // =========================================================================
  // North Bulkhead (`Z = -8.5`): 4.2m Boardroom Portal + Soft Wall + 3.6m East Gallery Portal
  addFramedWall('exec_n_pier_w', 8.7, 0, -8.75, 10.2, H_WING, -8.25, walnutWood);
  b.addSolid('exec_n_hdr_mid', 10.2, 4.2, -8.75, 14.4, H_WING, -8.25, walnutWood, 'concrete', false);
  addFramedWall('exec_n_pier_c', 14.4, 0, -8.75, 15.6, H_WING, -8.25, marbleWall);
  b.addSoftWall({
    id: 'hv_soft_exec_north',
    position: new Vector3(17.0, 0, -8.5),
    yawRad: 0,
    width: 2.8,
    height: 3.0,
    roomA: 'hv_grand_atrium',
    roomB: 'hv_exec_suites',
  });
  b.addSolid('exec_n_soft_hdr', 15.6, 3.0, -8.75, 18.4, H_WING, -8.25, walnutWood, 'concrete', false);
  addFramedWall('exec_n_pier_e', 18.4, 0, -8.75, 19.4, H_WING, -8.25, marbleWall);
  b.addSolid('exec_n_hdr_e', 19.4, 4.2, -8.75, 23.0, H_WING, -8.25, walnutWood, 'concrete', false);
  addWingPlaque('exec_wing', 12.3, 4.88, -8.80, 0, 'EXECUTIVE WING', '#f59e0b', 2.8, 0.68);

  // Destructible Walnut-Wood Wall Dividers (`materialKind: 'wood'`, 2 volumes!)
  b.addDestructibleMaterial({
    id: 'hv_wood_div_boardroom',
    x0: 11.4,
    y0: 0,
    z0: 3.4,
    x1: 16.8,
    y1: 2.65,
    z1: 3.92,
    material: walnutWood,
    materialKind: 'wood',
    voxelSizeM: 0.22,
    voxelHp: 38,
    includeRebar: true,
    castShadow: false,
  });
  b.addDestructibleMaterial({
    id: 'hv_wood_div_gallery',
    x0: 19.1,
    y0: 0,
    z0: -3.0,
    x1: 19.62,
    y1: 2.80,
    z1: 1.6,
    material: walnutWood,
    materialKind: 'wood',
    voxelSizeM: 0.22,
    voxelHp: 38,
    includeRebar: true,
    castShadow: false,
  });
  b.addSolid('exec_gal_wood_hdr', 19.1, 2.80, -3.0, 19.62, H_WING, 1.6, walnutWood, 'concrete', false);

  // East Outer Gallery South Partition (`X = +19.4`) with Soft Wall + wide open portals!
  b.addSoftWall({
    id: 'hv_soft_exec_gallery_s',
    position: new Vector3(19.4, 0, 8.0),
    yawRad: Math.PI * 0.5,
    width: 2.8,
    height: 3.0,
    roomA: 'hv_exec_suites',
    roomB: 'hv_east_gallery',
  });
  b.addSolid('exec_gal_soft_hdr', 19.15, 3.0, 6.6, 19.65, H_WING, 9.4, walnutWood, 'concrete', false);
  addFramedWall('exec_gal_pier_s', 19.15, 0, 9.4, 19.65, H_WING, 11.4, marbleWall);

  // Boardroom Conference Table, VIP Sofas (`prop_tactical_sofa`) & Executive Desk
  b.addTacticalDeskOrTable('hv_boardroom_table', 12.6, 0, -4.4, 15.8, 0.86, -1.0, walnutWood, titaniumDark, 'z');
  b.addTacticalDeskOrTable('hv_exec_desk', 10.8, 0, 6.6, 13.0, 0.86, 7.6, walnutWood, marbleWall, 'z');
  b.addTacticalSofa('hv_sofa_vip_s', 14.0, 0, 13.0, Math.PI, 1.0);
  b.addTacticalSofa('hv_sofa_vip_e', 17.2, 0, 9.6, -Math.PI * 0.5, 1.0);
  b.addTacticalSofa('hv_sofa_mez_w', -10.8, MEZ_Y, -26.8, 0, 1.0);
  b.addTacticalSofa('hv_sofa_mez_e', 10.8, MEZ_Y, -26.8, 0, 1.0);

  // =========================================================================
  // 8. SOUTH ARMORED LOADING DOCK (`X -23..+23, Z +16.0..+28.0`)
  // =========================================================================
  // North Bulkhead of Loading Dock (`Z = +16.0`) connecting all 5 North-South lanes!
  b.addSolid('dock_n_hdr_w', -23.0, 4.2, 15.75, -19.4, H_WING, 16.25, concreteGarage, 'concrete', false);
  b.addWallWithDroneVent({
    name: 'hv_vent_dock_w',
    x0: -19.4,
    z0: 15.75,
    x1: -16.2,
    z1: 16.25,
    y0: 0,
    y1: H_WING,
    ventOffsetAlongWall: 1.6,
    mat: concreteGarage,
    trimMat: titaniumDark,
    roomExt: 'hv_loading_dock',
    roomInt: 'hv_server_farm',
    extNormal: new Vector3(0, 0, 1),
  });
  b.addGlassPartition({
    id: 'hv_glass_srv_south',
    position: new Vector3(-14.6, 1.48, 16.0),
    yawRad: 0,
    width: 3.0,
    height: 2.8,
    roomA: 'hv_server_farm',
    roomB: 'hv_loading_dock',
    frameMat: titaniumDark,
    floorY: 0,
    ceilingY: H_WING,
  });
  addFramedWall('dock_n_pier_wl', -13.0, 0, 15.75, -12.0, H_WING, 16.25, concreteGarage);
  addFramedWall('dock_n_bulk_w', -8.5, 0, 15.75, -4.6, H_WING, 16.25, concreteGarage, glowChampagne);
  b.addSolid('dock_n_center_hdr', -4.6, 4.25, 15.75, 4.6, H_WING, 16.25, titaniumDark, 'reinforced_steel', false);
  b.addDeco('dock_n_center_gold', -4.56, 4.18, 15.71, 4.56, 4.30, 16.29, champagneGold);
  addWingPlaque('armored_dock', 0.0, 4.92, 16.30, Math.PI, 'ARMORED DOCK', '#f59e0b', 2.8, 0.72);
  addFramedWall('dock_n_bulk_e', 4.6, 0, 15.75, 8.5, H_WING, 16.25, concreteGarage, glowChampagne);
  addFramedWall('dock_n_pier_el', 12.2, 0, 15.75, 13.0, H_WING, 16.25, concreteGarage);
  b.addSoftWall({
    id: 'hv_soft_exec_south',
    position: new Vector3(14.4, 0, 16.0),
    yawRad: 0,
    width: 2.8,
    height: 3.0,
    roomA: 'hv_exec_suites',
    roomB: 'hv_loading_dock',
  });
  b.addSolid('dock_n_soft_hdr', 13.0, 3.0, 15.75, 15.8, H_WING, 16.25, concreteGarage, 'concrete', false);
  b.addWallWithDroneVent({
    name: 'hv_vent_dock_e',
    x0: 15.8,
    z0: 15.75,
    x1: 19.4,
    z1: 16.25,
    y0: 0,
    y1: H_WING,
    ventOffsetAlongWall: 1.8,
    mat: concreteGarage,
    trimMat: titaniumDark,
    roomExt: 'hv_loading_dock',
    roomInt: 'hv_exec_suites',
    extNormal: new Vector3(0, 0, 1),
  });
  b.addSolid('dock_n_hdr_e', 19.4, 4.2, 15.75, 23.0, H_WING, 16.25, concreteGarage, 'concrete', false);

  // Armored Cash-Transport Cover (`prop_swat_bearcat`) parked cleanly in South Garage Bay
  b.addSwatBearCat('hv_dock_bearcat', -4.2, 0, 22.0, Math.PI * 0.44, 1.0);

  // Destructible Brick Security Guard Booth (`materialKind: 'brick'`, 2 L-shaped open-backed walls — ZERO dead end!)
  b.addDestructibleMaterial({
    id: 'hv_brick_booth_w',
    x0: 5.2,
    y0: 0,
    z0: 19.4,
    x1: 5.8,
    y1: 2.75,
    z1: 23.2,
    material: brickSecurity,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 95,
    includeRebar: true,
    castShadow: false,
  });
  b.addDestructibleMaterial({
    id: 'hv_brick_booth_n',
    x0: 5.8,
    y0: 0,
    z0: 19.4,
    x1: 9.2,
    y1: 2.75,
    z1: 20.0,
    material: brickSecurity,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 95,
    includeRebar: true,
    castShadow: false,
  });
  b.addTacticalDeskOrTable('hv_booth_desk', 6.4, 0, 20.4, 8.6, 0.86, 21.3, titaniumDark, concreteGarage, 'z');

  // Destructible Concrete Loading Dock Barriers (`materialKind: 'concrete'`, 2 vaultable barriers!)
  b.addDestructibleMaterial({
    id: 'hv_dock_barrier_w',
    x0: -14.2,
    y0: 0,
    z0: 21.4,
    x1: -11.0,
    y1: 1.16,
    z1: 22.2,
    material: concreteGarage,
    materialKind: 'concrete',
    voxelSizeM: 0.20,
    voxelHp: 115,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'hv_dock_barrier_e',
    x0: 12.6,
    y0: 0,
    z0: 21.4,
    x1: 15.8,
    y1: 1.16,
    z1: 22.2,
    material: concreteGarage,
    materialKind: 'concrete',
    voxelSizeM: 0.20,
    voxelHp: 115,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });

  // Vaultable Shipping Pallet Crates (`prop_pallet_crates`) framing Loading Dock corners
  b.addSketchfabPalletCrates('hv_dock_pallet_w', -18.2, 0, 26.0, 0.08, 1.0, true);
  b.addSketchfabPalletCrates('hv_dock_pallet_c', 3.6, 0, 26.0, 0.0, 1.0, true);
  b.addSketchfabPalletCrates('hv_dock_pallet_e', 18.2, 0, 26.0, -0.10, 1.0, true);

  // =========================================================================
  // 8B. LUXURY BANK & DATACENTER MICRO-DETAILS (0 EXTRA DRAW CALLS!)
  // =========================================================================
  // (A) Sleek brushed-titanium security scanner bollards with glowing cyan status bands framing Vault Rotunda portals
  const addSecurityScannerBollard = (id: string, bx: number, bz: number): void => {
    b.addCylinder({
      name: `${id}_base`,
      x: bx,
      y: 0,
      z: bz,
      height: 0.08,
      diameter: 0.34,
      tessellation: 12,
      mat: titaniumDark,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `${id}_body`,
      x: bx,
      y: 0.08,
      z: bz,
      height: 0.86,
      diameter: 0.24,
      tessellation: 12,
      mat: titaniumDeck,
      grounded: true,
      castShadow: false,
      collider: true,
      surfaceMaterial: 'reinforced_steel',
      includeInNav: false,
    });
    b.addCylinder({
      name: `${id}_gold`,
      x: bx,
      y: 0.94,
      z: bz,
      height: 0.05,
      diameter: 0.26,
      tessellation: 12,
      mat: champagneGold,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `${id}_scan`,
      x: bx,
      y: 0.99,
      z: bz,
      height: 0.14,
      diameter: 0.245,
      tessellation: 12,
      mat: glowCobalt,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `${id}_cap`,
      x: bx,
      y: 1.13,
      z: bz,
      height: 0.15,
      diameterBottom: 0.25,
      diameterTop: 0.18,
      tessellation: 12,
      mat: titaniumDark,
      grounded: true,
      castShadow: false,
    });
  };
  // Framing North, South, East & West Vault Rotunda entry portals (hugging jambs -> leaves >= 4.0m–7.8m clear!)
  for (const [tag, bx, bz] of [
    ['n_w', -4.10, -8.50],
    ['n_e', 4.10, -8.50],
    ['s_w', -4.10, 8.50],
    ['s_e', 4.10, 8.50],
    ['e_n', 8.50, -3.90],
    ['e_s', 8.50, 3.90],
    ['w_n', -8.50, -3.72],
    ['w_s', -8.50, 3.72],
  ] as const) {
    addSecurityScannerBollard(`hv_scan_${tag}`, bx, bz);
  }

  // (B) Overhead perforated server cable-tray bridges & waterfall risers above West Server Farm racks
  for (const [idx, bz] of [
    [1, -4.4],
    [2, -3.1],
    [3, 2.4],
    [4, 8.8],
    [5, 10.1],
  ] as const) {
    // Perforated brushed-titanium bridge bed + dark side rails + slim cobalt diagnostic underside strip
    b.addDeco(`hv_ctb_bed_${idx}`, -17.6, 4.10, bz - 0.26, -12.8, 4.18, bz + 0.26, titaniumDeck, false);
    b.addDeco(`hv_ctb_rn_${idx}`, -17.6, 4.08, bz - 0.30, -12.8, 4.26, bz - 0.24, titaniumDark, false);
    b.addDeco(`hv_ctb_rs_${idx}`, -17.6, 4.08, bz + 0.24, -12.8, 4.26, bz + 0.30, titaniumDark, false);
    b.addDeco(`hv_ctb_led_${idx}`, -17.4, 4.04, bz - 0.04, -13.0, 4.08, bz + 0.04, glowCobalt, false);
    for (const hx of [-17.2, -13.2]) {
      b.addCylinder({
        name: `hv_ctb_hng_${idx}_${hx < -15 ? 'w' : 'e'}`,
        x: hx,
        y: 4.24,
        z: bz,
        height: H_WING - 4.24,
        diameter: 0.05,
        tessellation: 6,
        mat: titaniumDark,
        grounded: true,
        castShadow: false,
      });
    }
  }
  // Vertical cable waterfall risers linking overhead trays directly into the tops of the server rack banks
  for (const [tag, rx, rz] of [
    ['w1', -17.9, -3.75],
    ['w2', -17.9, 3.05],
    ['w3', -17.9, 9.45],
    ['e1', -12.8, -3.75],
    ['e2', -12.8, 9.45],
  ] as const) {
    b.addCylinder({
      name: `hv_rack_riser_${tag}`,
      x: rx,
      y: 2.15,
      z: rz,
      height: 1.92,
      diameter: 0.14,
      tessellation: 8,
      mat: titaniumDark,
      grounded: true,
      castShadow: false,
    });
  }

  // (C) Architectural brushed-titanium & champagne-gold wall sconces along East Executive Gallery & Suites
  const addExecutiveSconceX = (id: string, wallX: number, cz: number, dirX: 1 | -1): void => {
    const ba = dirX > 0 ? wallX : wallX - 0.06;
    const bb = dirX > 0 ? wallX + 0.06 : wallX;
    const ca = dirX > 0 ? bb : ba - 0.12;
    const cb = dirX > 0 ? bb + 0.12 : ba;
    b.addDeco(`${id}_plate`, ba, 2.08, cz - 0.10, bb, 2.84, cz + 0.10, titaniumDark, false);
    b.addDeco(`${id}_bot`, ca, 2.12, cz - 0.08, cb, 2.19, cz + 0.08, champagneGold, false);
    b.addDeco(`${id}_top`, ca, 2.73, cz - 0.08, cb, 2.80, cz + 0.08, champagneGold, false);
    b.addCylinder({
      name: `${id}_tube`,
      x: wallX + dirX * 0.12,
      y: 2.19,
      z: cz,
      height: 0.54,
      diameter: 0.10,
      tessellation: 10,
      mat: glowChampagne,
      grounded: true,
      castShadow: false,
    });
  };
  for (const [idx, sz] of [
    [1, -6.4],
    [2, -1.6],
    [3, 1.6],
    [4, 6.4],
    [5, 9.6],
    [6, 14.0],
  ] as const) {
    addExecutiveSconceX(`hv_sconce_eg_${idx}`, 22.98, sz, -1);
  }
  addExecutiveSconceX('hv_sconce_ve_n', 8.76, -4.50, 1);
  addExecutiveSconceX('hv_sconce_ve_s', 8.76, 4.50, 1);
  addExecutiveSconceX('hv_sconce_vip_e', 19.14, 10.40, -1);

  // =========================================================================
  // 9. 12 DYNAMIC HAVOK CLUTTER PROPS (MONITORS, CHAIRS, CRATES, EXTINGUISHERS)
  // =========================================================================
  b.addClutter('hv_mon_board_1', 'monitor', new Vector3(13.6, 0.86, -2.7), -Math.PI * 0.5);
  b.addClutter('hv_mon_board_2', 'monitor', new Vector3(14.8, 0.86, -2.7), Math.PI * 0.5);
  b.addClutter('hv_chair_board_1', 'office_chair', new Vector3(11.6, 0, -2.7), Math.PI * 0.5);
  b.addClutter('hv_chair_board_2', 'office_chair', new Vector3(16.8, 0, -2.7), -Math.PI * 0.5);
  b.addClutter('hv_mon_exec', 'monitor', new Vector3(11.9, 0.86, 7.1), 0);
  b.addClutter('hv_chair_exec', 'office_chair', new Vector3(11.9, 0, 8.4), Math.PI);
  b.addClutter('hv_mon_booth', 'monitor', new Vector3(7.5, 0.86, 20.85), Math.PI);
  b.addClutter('hv_chair_booth', 'office_chair', new Vector3(7.5, 0, 22.1), 0);
  b.addClutter('hv_ext_atrium_w', 'extinguisher', new Vector3(-12.8, 0, -17.8), 0);
  b.addClutter('hv_ext_atrium_e', 'extinguisher', new Vector3(12.8, 0, -17.8), 0);
  b.addClutter('hv_ext_srv', 'extinguisher', new Vector3(-10.2, 0, -6.8), 0);
  b.addClutter('hv_crate_dock', 'crate', new Vector3(-16.2, 0, 26.2), 0.14);

  // =========================================================================
  // 10. 16 CLUSTERED ARCHITECTURAL LIGHTS (DRAMATIC GOLD vs COBALT CONTRAST!)
  // =========================================================================
  // North Grand Banking Atrium & 2F Executive Mezzanine (4 warm sunlit luxury lights)
  b.addRoomLight({
    id: 'hv_l_atrium_sky_w',
    position: new Vector3(-6.2, 6.4, -15.6),
    color: [1.0, 0.95, 0.86],
    intensity: 5.2,
    range: 25.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'hv_l_atrium_sky_e',
    position: new Vector3(6.2, 6.4, -15.6),
    color: [1.0, 0.94, 0.84],
    intensity: 5.2,
    range: 25.0,
    shootableFixture: false,
  });
  addArchitecturalLight('hv_l_mez_w', -10.6, H_ATRIUM - 0.50, -24.8, true, glowChampagne, [1.0, 0.90, 0.72], 4.4, 21.0, 3.2);
  addArchitecturalLight('hv_l_mez_e', 10.6, H_ATRIUM - 0.50, -24.8, true, glowChampagne, [1.0, 0.90, 0.72], 4.4, 21.0, 3.2);

  // Central Vault Rotunda & Bullion Core (3 hero lights)
  b.addRoomLight({
    id: 'hv_l_vault_core',
    position: new Vector3(0.0, 5.8, 0.0),
    color: [1.0, 0.92, 0.76],
    intensity: 5.4,
    range: 23.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'hv_l_vault_door',
    position: new Vector3(-6.0, 3.1, -1.2),
    color: [0.68, 0.90, 1.0],
    intensity: 4.5,
    range: 17.5,
    shootableFixture: false,
  });
  addArchitecturalLight('hv_l_south_apron', 0.0, H_WING - 0.18, 12.2, true, glowChampagne, [0.96, 0.92, 0.84], 4.2, 18.5, 3.0);

  // West Cold-Aisle Server Farm (3 crisp cobalt datacenter luminaires)
  addArchitecturalLight('hv_l_srv_n', -15.4, H_WING - 0.18, -3.2, false, glowCobalt, [0.24, 0.82, 1.0], 5.4, 21.0, 3.4, true);
  addArchitecturalLight('hv_l_srv_s', -15.4, H_WING - 0.18, 9.6, false, glowCobalt, [0.24, 0.82, 1.0], 5.4, 21.0, 3.4);
  addArchitecturalLight('hv_l_west_corr', -21.2, H_WING - 0.18, 4.0, false, glowCobalt, [0.58, 0.88, 1.0], 4.4, 20.0, 3.2);

  // East Executive Suites & Boardroom (3 warm champagne VIP luminaires)
  addArchitecturalLight('hv_l_boardroom', 14.2, H_WING - 0.18, -2.8, true, glowChampagne, [1.0, 0.88, 0.66], 5.0, 20.0, 3.2);
  addArchitecturalLight('hv_l_vip_lounge', 14.2, H_WING - 0.18, 10.2, true, glowChampagne, [1.0, 0.86, 0.62], 5.0, 20.0, 3.2, true);
  addArchitecturalLight('hv_l_east_gal', 21.2, H_WING - 0.18, 4.0, false, glowChampagne, [1.0, 0.90, 0.72], 4.4, 20.0, 3.2);

  // South Armored Loading Dock (3 industrial garage bays)
  addArchitecturalLight('hv_l_dock_w', -14.2, H_WING - 0.18, 22.0, true, glowCobalt, [0.84, 0.92, 1.0], 4.6, 22.0, 3.6, true);
  addArchitecturalLight('hv_l_dock_c', -1.0, H_WING - 0.18, 22.0, true, glowChampagne, [1.0, 0.94, 0.82], 5.0, 23.0, 3.6);
  addArchitecturalLight('hv_l_dock_e', 14.2, H_WING - 0.18, 22.0, true, glowChampagne, [0.96, 0.92, 0.84], 4.6, 22.0, 3.6);

  // =========================================================================
  // 11. 4 LIVE MAP CCTV CAMERAS
  // =========================================================================
  // Bolted flush onto West Atrium architectural pilaster (`perim_rib_w_-22.0`, x=-23.02..-22.86, z=-22.2..-21.8)
  b.addDeco('hv_cam_atrium_plate', -23.02, 6.04, -22.16, -22.80, 6.36, -21.84, titaniumDark, false);
  b.addDeco('hv_cam_atrium_arm', -22.90, 6.13, -22.07, -22.64, 6.27, -21.93, titaniumDark, false);
  b.addMapCctv({
    id: 'hv_cam_atrium',
    label: 'CAM 01 GRAND ATRIUM',
    position: new Vector3(-22.70, 6.2, -22.0),
    lookTarget: new Vector3(0.0, 1.4, -10.0),
  });
  // Bolted flush onto Vault Rotunda East marble clerestory wall (`clere_vault_e`, x=8.85..9.2, y=5.6..8.4)
  b.addDeco('hv_cam_vault_plate', 8.77, 6.19, 6.64, 8.92, 6.51, 6.96, titaniumDark, false);
  b.addDeco('hv_cam_vault_arm', 8.61, 6.28, 6.73, 8.87, 6.42, 6.87, titaniumDark, false);
  b.addMapCctv({
    id: 'hv_cam_vault',
    label: 'CAM 02 VAULT ROTUNDA',
    position: new Vector3(8.67, 6.35, 6.8),
    lookTarget: new Vector3(-6.0, 1.4, -1.6),
  });
  // Bolted flush onto Server Core South bulkhead wall (`hv_vent_dock_w`, x=-19.4..-16.2, z=15.75..16.25)
  b.addDeco('hv_cam_servers_plate', -18.56, 4.44, 15.67, -18.24, 4.76, 15.81, titaniumDark, false);
  b.addDeco('hv_cam_servers_arm', -18.47, 4.53, 15.53, -18.33, 4.67, 15.77, titaniumDark, false);
  b.addMapCctv({
    id: 'hv_cam_servers',
    label: 'CAM 03 SERVER CORE',
    position: new Vector3(-18.4, 4.6, 15.59),
    lookTarget: new Vector3(-14.6, 1.2, -2.0),
  });
  // Bolted flush onto Armored Dock East perimeter wall (`perim_east_dock`, x = 23.0)
  b.addDeco('hv_cam_dock_plate', 22.92, 4.44, 26.44, 23.06, 4.76, 26.76, titaniumDark, false);
  b.addDeco('hv_cam_dock_arm', 22.78, 4.53, 26.53, 23.02, 4.67, 26.67, titaniumDark, false);
  b.addMapCctv({
    id: 'hv_cam_dock',
    label: 'CAM 04 ARMORED DOCK',
    position: new Vector3(22.84, 4.6, 26.6),
    lookTarget: new Vector3(-3.0, 1.3, 21.6),
  });

  // =========================================================================
  // 12. 8 NAMED ACOUSTIC ROOMS & CONNECTING PORTALS
  // =========================================================================
  const rooms: Array<Parameters<CqbMapBuilder['addRoom']>[0]> = [
    { id: 'hv_mezzanine_2f', calloutName: 'EXECUTIVE MEZZANINE', floor: '2F', min: [-23.0, 3.2, -28.0], max: [23.0, H_ATRIUM, -16.0], surface: 'metal' },
    { id: 'hv_grand_atrium', calloutName: 'GRAND ATRIUM', floor: '1F', min: [-23.0, 0, -28.0], max: [23.0, H_ATRIUM, -8.5], surface: 'tile' },
    { id: 'hv_vault_rotunda', calloutName: 'VAULT ROTUNDA', floor: '1F', min: [-8.5, 0, -8.5], max: [8.5, H_ATRIUM, 8.5], surface: 'tile' },
    { id: 'hv_west_corridor', calloutName: 'WEST SERVICE HALL', floor: '1F', min: [-23.0, 0, -8.5], max: [-19.4, H_WING, 16.0], surface: 'tile' },
    { id: 'hv_server_farm', calloutName: 'SERVER CORE', floor: '1F', min: [-19.4, 0, -8.5], max: [-8.5, H_WING, 16.0], surface: 'metal' },
    { id: 'hv_east_gallery', calloutName: 'EAST EXECUTIVE GALLERY', floor: '1F', min: [19.4, 0, -8.5], max: [23.0, H_WING, 16.0], surface: 'wood' },
    { id: 'hv_exec_suites', calloutName: 'EXECUTIVE WING', floor: '1F', min: [8.5, 0, -8.5], max: [19.4, H_WING, 16.0], surface: 'wood' },
    { id: 'hv_loading_dock', calloutName: 'ARMORED DOCK', floor: '1F', min: [-23.0, 0, 8.5], max: [23.0, H_WING, 28.0], surface: 'concrete' },
  ];
  for (const room of rooms) {
    b.addRoom(room);
  }

  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['hv_p_atr_mez', 'hv_grand_atrium', 'hv_mezzanine_2f', [0.0, MEZ_Y, -18.8]],
    ['hv_p_atr_vault', 'hv_grand_atrium', 'hv_vault_rotunda', [0.0, 1.8, -8.5]],
    ['hv_p_atr_srv', 'hv_grand_atrium', 'hv_server_farm', [-16.9, 1.8, -8.5]],
    ['hv_p_atr_wcorr', 'hv_grand_atrium', 'hv_west_corridor', [-21.2, 1.8, -8.5]],
    ['hv_p_atr_exec', 'hv_grand_atrium', 'hv_exec_suites', [12.3, 1.8, -8.5]],
    ['hv_p_atr_egal', 'hv_grand_atrium', 'hv_east_gallery', [21.2, 1.8, -8.5]],
    ['hv_p_vault_srv_n', 'hv_vault_rotunda', 'hv_server_farm', [-8.5, 1.8, -5.6]],
    ['hv_p_vault_srv_s', 'hv_vault_rotunda', 'hv_server_farm', [-8.5, 1.8, 5.6]],
    ['hv_p_vault_exec', 'hv_vault_rotunda', 'hv_exec_suites', [8.5, 1.8, 0.0]],
    ['hv_p_vault_dock', 'hv_vault_rotunda', 'hv_loading_dock', [0.0, 1.8, 8.5]],
    ['hv_p_srv_wcorr_n', 'hv_server_farm', 'hv_west_corridor', [-19.4, 1.8, -6.8]],
    ['hv_p_srv_wcorr_m', 'hv_server_farm', 'hv_west_corridor', [-19.4, 1.8, 3.8]],
    ['hv_p_srv_wcorr_s', 'hv_server_farm', 'hv_west_corridor', [-19.4, 1.8, 13.8]],
    ['hv_p_exec_egal_n', 'hv_exec_suites', 'hv_east_gallery', [19.4, 1.8, -5.8]],
    ['hv_p_exec_egal_m', 'hv_exec_suites', 'hv_east_gallery', [19.4, 1.8, 4.2]],
    ['hv_p_exec_egal_s', 'hv_exec_suites', 'hv_east_gallery', [19.4, 1.8, 13.6]],
    ['hv_p_srv_dock', 'hv_server_farm', 'hv_loading_dock', [-10.2, 1.8, 16.0]],
    ['hv_p_wcorr_dock', 'hv_west_corridor', 'hv_loading_dock', [-21.2, 1.8, 16.0]],
    ['hv_p_exec_dock', 'hv_exec_suites', 'hv_loading_dock', [10.4, 1.8, 16.0]],
    ['hv_p_egal_dock', 'hv_east_gallery', 'hv_loading_dock', [21.2, 1.8, 16.0]],
  ];
  for (const [id, roomA, roomB, position] of openPortals) {
    b.addPortal({ id, roomA, roomB, position, kind: 'open', openness: 1.0 });
  }

  // =========================================================================
  // 13. 16 VERIFIED SPAWNS (8 ATK + 8 DEF) + 4 DRONES + 28 TACTICAL WAYPOINTS
  // =========================================================================
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'hv_sp_atk_north_c', label: 'GRAND ATRIUM NORTH', team: 'attacker', position: new Vector3(0.0, 0.05, -25.4), yawRad: Math.PI },
    { id: 'hv_sp_atk_north_w', label: 'NORTH ARCADE WEST', team: 'attacker', position: new Vector3(-13.5, 0.05, -25.4), yawRad: Math.PI },
    { id: 'hv_sp_atk_north_e', label: 'NORTH ARCADE EAST', team: 'attacker', position: new Vector3(13.5, 0.05, -25.4), yawRad: Math.PI },
    { id: 'hv_sp_atk_atrium_w', label: 'ATRIUM WEST FLOOR', team: 'attacker', position: new Vector3(-15.8, 0.05, -13.0), yawRad: Math.PI * 0.85 },
    { id: 'hv_sp_atk_atrium_e', label: 'ATRIUM EAST FLOOR', team: 'attacker', position: new Vector3(15.8, 0.05, -13.0), yawRad: -Math.PI * 0.85 },
    { id: 'hv_sp_atk_w_corr', label: 'WEST SERVICE HALL', team: 'attacker', position: new Vector3(-21.2, 0.05, -5.2), yawRad: Math.PI },
    { id: 'hv_sp_atk_mez_w', label: '2F MEZZANINE WEST', team: 'attacker', position: new Vector3(-10.8, MEZ_Y + 0.05, -24.4), yawRad: Math.PI },
    { id: 'hv_sp_atk_mez_e', label: '2F MEZZANINE EAST', team: 'attacker', position: new Vector3(10.8, MEZ_Y + 0.05, -24.4), yawRad: Math.PI },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'hv_sp_def_dock_c', label: 'ARMORED DOCK CENTER', team: 'defender', position: new Vector3(-0.6, 0.05, 25.8), yawRad: 0 },
    { id: 'hv_sp_def_dock_w', label: 'ARMORED DOCK WEST', team: 'defender', position: new Vector3(-13.2, 0.05, 25.6), yawRad: 0 },
    { id: 'hv_sp_def_dock_e', label: 'ARMORED DOCK EAST', team: 'defender', position: new Vector3(13.2, 0.05, 25.6), yawRad: 0 },
    { id: 'hv_sp_def_dock_sw', label: 'SOUTH-WEST GARAGE', team: 'defender', position: new Vector3(-21.2, 0.05, 19.6), yawRad: 0 },
    { id: 'hv_sp_def_dock_se', label: 'SOUTH-EAST GARAGE', team: 'defender', position: new Vector3(21.2, 0.05, 19.6), yawRad: 0 },
    { id: 'hv_sp_def_e_gal', label: 'EAST EXECUTIVE GALLERY', team: 'defender', position: new Vector3(21.2, 0.05, 4.4), yawRad: 0 },
    { id: 'hv_sp_def_w_mid', label: 'WEST SERVICE MID', team: 'defender', position: new Vector3(-21.2, 0.05, 4.4), yawRad: 0 },
    { id: 'hv_sp_def_vip', label: 'EXECUTIVE VIP LOUNGE', team: 'defender', position: new Vector3(14.0, 0.05, 9.6), yawRad: 0 },
  ];
  for (const sp of attackerSpawns) {
    b.attackerSpawns.push(sp);
  }

  // 4 Recon Drone Spawns aligned cleanly outside the Drone Vents
  b.droneSpawns.push(
    { pos: new Vector3(-10.4, 0.14, -10.8), yawRad: Math.PI },
    { pos: new Vector3(-17.8, 0.14, 18.2), yawRad: 0 },
    { pos: new Vector3(17.6, 0.14, 18.2), yawRad: 0 },
    { pos: new Vector3(0.0, 0.14, -22.5), yawRad: Math.PI },
  );

  // 1 Site Pair matching MAP_CATALOG.helios_vault.sitePairs[0] (`hv_core`)
  b.addSitePair(
    {
      id: 'hv_core',
      label: 'Vault Rotunda & Datacenter Core',
      floorLabel: '1F',
      siteA: { callout: '1F VAULT ROTUNDA', floor: '1F', center: new Vector3(-2.6, 0, -2.6), radiusM: 3.6 },
      siteB: { callout: '1F VAULT ROTUNDA', floor: '1F', center: new Vector3(2.8, 0, 2.8), radiusM: 3.6 },
      defenderSpawns,
    },
    false,
  );

  // 28 Tactical Waypoints spanning 1F & 2F Continuous Loops (100% collider-clear!)
  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    // North Grand Banking Atrium 1F (6)
    ['hv_wp_atr_nw', '1F', 'roam', -13.5, 0, -25.4],
    ['hv_wp_atr_nc', '1F', 'roam', 0.0, 0, -25.4],
    ['hv_wp_atr_ne', '1F', 'roam', 13.5, 0, -25.4],
    ['hv_wp_atr_mid_w', '1F', 'approach', -15.8, 0, -13.0],
    ['hv_wp_atr_mid_c', '1F', 'approach', 0.0, 0, -14.2],
    ['hv_wp_atr_mid_e', '1F', 'approach', 15.8, 0, -13.0],
    // 2F Executive Mezzanine Loop (6)
    ['hv_wp_mez_w_spur', '2F', 'roam', -20.2, MEZ_Y, -18.5],
    ['hv_wp_mez_nw', '2F', 'roam', -15.2, MEZ_Y, -24.6],
    ['hv_wp_mez_w', '2F', 'anchor', -6.8, MEZ_Y, -24.4],
    ['hv_wp_mez_prom', '2F', 'anchor', 0.0, MEZ_Y, -20.0],
    ['hv_wp_mez_e', '2F', 'anchor', 6.8, MEZ_Y, -24.4],
    ['hv_wp_mez_e_spur', '2F', 'roam', 20.2, MEZ_Y, -18.5],
    // Central Vault Rotunda & South Apron (4)
    ['hv_wp_vault_n', '1F', 'anchor', 0.0, 0, -4.4],
    ['hv_wp_vault_e', '1F', 'anchor', 3.4, 0, 0.0],
    ['hv_wp_vault_s', '1F', 'anchor', 0.0, 0, 4.4],
    ['hv_wp_apron_s', '1F', 'approach', 3.6, 0, 12.0],
    // West Cold-Aisle Server Farm & West Service Corridor (4)
    ['hv_wp_srv_n', '1F', 'approach', -15.4, 0, -3.2],
    ['hv_wp_srv_mid', '1F', 'approach', -15.4, 0, 3.6],
    ['hv_wp_srv_s', '1F', 'approach', -10.4, 0, 12.6],
    ['hv_wp_wcorr_mid', '1F', 'roam', -21.2, 0, 4.4],
    // East Executive Suites & East Gallery (4)
    ['hv_wp_board_n', '1F', 'approach', 14.2, 0, -6.4],
    ['hv_wp_exec_mid', '1F', 'approach', 10.2, 0, 2.0],
    ['hv_wp_vip_s', '1F', 'approach', 14.0, 0, 9.6],
    ['hv_wp_egal_mid', '1F', 'roam', 21.2, 0, 4.4],
    // South Armored Loading Dock (4)
    ['hv_wp_dock_w', '1F', 'roam', -18.5, 0, 19.6],
    ['hv_wp_dock_sw', '1F', 'roam', -12.6, 0, 25.4],
    ['hv_wp_dock_c', '1F', 'roam', -0.6, 0, 25.8],
    ['hv_wp_dock_e', '1F', 'roam', 14.2, 0, 25.4],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(0.0, 1.4, 0.0),
    initialSitePairIndex,
  });
}
