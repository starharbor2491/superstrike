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
import {
  createWallStencilSignFaceUV,
  createWallStencilSignMaterial,
  forgeMultiChannelPbrMaterial,
} from '../engine/pbrMaterialForge';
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
 * Generates a tileable 512px warm-veined Calacatta architectural marble PBR material
 * (Albedo + Sobel Normal Map + packed ORM/AO) for Swiss-vault structural walls & shearable pillars.
 */
function createVeinedMarblePbr(
  scene: Scene,
  name: string,
  uvScale = 0.65,
): { material: PBRMaterial; textures: Texture[] } {
  const size = 512;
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

      // Recessed architectural 2x2 honed marble slab joints
      const slabU = (u * 2) % 1;
      const slabV = (v * 2) % 1;
      const distJoint = Math.min(slabU, 1 - slabU, slabV, 1 - slabV);
      const joint = distJoint < 0.009 ? 1 - distJoint / 0.009 : 0;

      // Domain-warped Calacatta cool-slate primary veins + warm champagne-gold micro veins
      const primaryPhase = Math.sin((u * 2.0 + v * 1.5) * Math.PI * 2 + (warpA - 0.5) * 6.4 + (warpB - 0.5) * 2.1);
      const primaryVein = Math.pow(Math.max(0, 1 - Math.abs(primaryPhase) * 4.4), 2.4);

      const goldPhase = Math.sin((u * 1.0 - v * 2.0) * Math.PI * 2 + (warpB - 0.5) * 5.8 + (fine - 0.5) * 1.8);
      const goldVein = Math.pow(Math.max(0, 1 - Math.abs(goldPhase) * 6.5), 2.8) * 0.72;

      const baseTone = 0.93 + (warpA - 0.5) * 0.11 + (fine - 0.5) * 0.05;
      let r = 216 * baseTone;
      let g = 212 * baseTone;
      let b = 203 * baseTone;

      // Blend cool mineral slate vein
      r = r * (1 - primaryVein * 0.42) + 128 * (primaryVein * 0.42);
      g = g * (1 - primaryVein * 0.42) + 134 * (primaryVein * 0.42);
      b = b * (1 - primaryVein * 0.42) + 144 * (primaryVein * 0.42);

      // Blend warm champagne-gold mineral vein
      r = r * (1 - goldVein * 0.36) + 188 * (goldVein * 0.36);
      g = g * (1 - goldVein * 0.36) + 160 * (goldVein * 0.36);
      b = b * (1 - goldVein * 0.36) + 114 * (goldVein * 0.36);

      // Darken architectural panel joint seams
      const jointDark = 1 - joint * 0.40;
      r = r * jointDark + (micro - 0.5) * 6;
      g = g * jointDark + (micro - 0.5) * 6;
      b = b * jointDark + (micro - 0.5) * 6;

      const h = 0.60 + (fine - 0.5) * 0.07 - primaryVein * 0.08 - joint * 0.48;
      const ao = 0.96 - joint * 0.44 - primaryVein * 0.06;
      const rough = Math.min(0.88, 0.44 + primaryVein * 0.12 + joint * 0.34 + (fine - 0.5) * 0.06);
      const metal = 0.03 + goldVein * 0.12;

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
  mat.specularIntensity = 0.42;
  mat.environmentIntensity = 0.78;
  mat.usePhysicalLightFalloff = false;

  return { material: mat, textures: [albedoTex, normalTex, ormTex] };
}

/**
 * HELIOS // DATA VAULT (`helios_vault`) — 48m × 48m Subterranean Swiss Security Atrium & Tier-4 Datacenter
 *
 * Architectural Flow (ZERO Dead Ends!):
 * - Full 360-degree Outer Security Perimeter Loop (`|x| in [19.4, 24.0]`, `|z| in [19.4, 24.0]`)
 *   including the North Maintenance & Freight Bay with 3 vaulted shipping pallet stacks.
 * - 4 Interconnected Datacenter Wings (each opening onto 3+ flanking lanes + soft-wall & glass breaches):
 *     NW: SERVER CORE ALPHA (7× Sketchfab server racks in dual cold-aisle rows + cyan LED trays)
 *     NE: BIOMETRIC OPERATIONS (shatterable security glass walls + 2× Sketchfab security terminals)
 *     SW: EXECUTIVE LOUNGE (2× vaultable Sketchfab sofas + marble lounge divider + glass walls)
 *     SE: SERVER CORE OMEGA (mirror 7× Sketchfab server racks + overhead liquid-cooling conduits)
 * - Central Vault Rotunda (`[-7..+7, -7..+7]`): Double-height recessed Skylight Oculus (`8.4m`),
 *   iconic brushed-steel circular Bank Vault Blast Door + Safety Deposit Wall on the North bulkhead,
 *   4 shearable 3D-voxel marble/concrete columns exposing internal steel rebar, and low security desks.
 * - Continuous 360-degree 2F Glass & Titanium Mezzanine Ring (`y = 3.20m`) overlooking the Rotunda
 *   with 2 opposing East/West architectural staircases, 2F VIP Gallery sofas, and 2F Security Overlook.
 *
 * Performance Craft:
 * - Strictly 6 custom static PBR materials (+2 internal from addBankVaultDoor = 8 PBR buckets total)
 *   so live draw calls remain well under 145 with 25 Thin-Instanced Sketchfab props.
 */
export function buildHeliosVaultMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'helios_vault', assetRegistry);

  // Sleek cool subterranean atmospheric haze for crisp depth separation without darkening rooms
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0052;
  scene.fogColor = new Color3(0.075, 0.115, 0.175);

  // =========================================================================
  // 1. ULTRA-SLEEK OBSIDIAN, MARBLE & TITANIUM PBR PALETTE (<= 8 PBR BUCKETS)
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

  // Bucket 1: Dark polished obsidian / slate floor tiles (`y = 0`)
  const floorObsidian = registerForged(
    'floor_obsidian',
    'wet_concrete_floor',
    { baseHex: '#252e3a', accentHex: '#0e131b', seed: 19, size: 512, normalStrength: 1.15, uvScale: 0.72 },
    false,
  );
  floorObsidian.roughness = 0.60;
  floorObsidian.specularIntensity = 0.44;

  // Bucket 2: Warm-veined white Calacatta architectural marble (structural walls + 12 shearable concrete volumes!)
  const marbleBundle = createVeinedMarblePbr(scene, 'hv_marble_wall', 0.64);
  b.registerMaterial(marbleBundle.material, marbleBundle.textures, true);
  const marbleWall = marbleBundle.material;

  // Bucket 3: Dark brushed architectural titanium / gunmetal steel (trims, soffits, railings, skylight trusses, conduits)
  const titaniumDark = registerForged(
    'titanium_dark',
    'brushed_metal_trim',
    { baseHex: '#2b3442', accentHex: '#121720', seed: 71, size: 512, normalStrength: 0.72, uvScale: 0.90 },
    true,
  );

  // Bucket 4: Fine brushed titanium deck plate (2F Mezzanine walking deck, stair treads, Rotunda floor inlay)
  const titaniumDeck = registerForged(
    'titanium_deck',
    'diamond_plate',
    { baseHex: '#505c6e', accentHex: '#1f2733', seed: 89, size: 512, normalStrength: 1.85, uvScale: 1.25 },
    true,
  );

  // Bucket 5: Matte obsidian-slate acoustic ceiling baffles & datacenter bulkhead cladding
  const obsidianPanel = registerForged(
    'obsidian_panel',
    'acoustic_ceiling',
    { baseHex: '#1d2532', accentHex: '#0e131b', seed: 137, size: 256, normalStrength: 2.0, uvScale: 0.72 },
    false,
  );

  // Bucket 6: Brushed warm-champagne Swiss-bank brass trim (Vault wheel, Rotunda floor inlay, planter coping)
  const champagneGold = registerForged(
    'champagne_gold',
    'brushed_metal_trim',
    {
      baseHex: '#c8a866',
      accentHex: '#6c562c',
      seed: 173,
      size: 256,
      normalStrength: 0.55,
      roughnessScale: 0.62,
      metallicBase: 0.78,
      uvScale: 1.0,
    },
    false,
  );
  champagneGold.metallic = 0.76;
  champagneGold.roughness = 0.36;

  // HDR Emissive architectural LED strips (StandardMaterial — triggers subtle FrameGraphBloomTask glow!)
  const makeHdrStripMat = (name: string, r: number, g: number, bl: number): StandardMaterial => {
    const m = new StandardMaterial(`hv_led_${name}`, scene);
    m.emissiveColor = new Color3(r, g, bl);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    b.registerMaterial(m);
    return m;
  };
  const glowCyan = makeHdrStripMat('cyan', 0.38, 1.85, 2.55);
  const glowChampagne = makeHdrStripMat('champagne', 2.30, 1.82, 1.08);

  // Deep twilight alpine sky dome visible overhead through the grand Central Vault Rotunda skylight oculus
  b.addSkyBackdrop('#0b1628', '#1a2f4d', '#2b476b');

  // Elevations
  const H = 5.4; // Outer wing ceiling height (gives generous 2.2m clearance from 2F Mezzanine overlook!)
  const MEZ_Y = 3.2; // 2F Glass & Titanium Mezzanine Ring elevation
  const H_ROT = 8.4; // Double-height Central Vault Rotunda skylight oculus elevation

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
  ): void => {
    b.addSolid(name, x0, y0, z0, x1, y1, z1, mat, 'concrete', true);
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    const thinX = dx < dz;
    const tx0 = thinX ? x0 - 0.028 : x0 + 0.024;
    const tx1 = thinX ? x1 + 0.028 : x1 - 0.024;
    const tz0 = thinX ? z0 + 0.024 : z0 - 0.028;
    const tz1 = thinX ? z1 - 0.024 : z1 + 0.028;
    // Recessed titanium plinth baseboard & top structural crown beam
    b.addDeco(`${name}_base`, tx0, y0, tz0, tx1, y0 + 0.30, tz1, titaniumDark);
    b.addDeco(`${name}_cap`, tx0, y1 - 0.24, tz0, tx1, y1, tz1, titaniumDark);
    if (accentLed && y1 - y0 >= 3.4) {
      const chx0 = thinX ? x0 - 0.026 : x0 + 0.026;
      const chx1 = thinX ? x1 + 0.026 : x1 - 0.026;
      const chz0 = thinX ? z0 + 0.026 : z0 - 0.026;
      const chz1 = thinX ? z1 - 0.026 : z1 + 0.026;
      b.addDeco(`${name}_led_ch`, chx0, y0 + 2.98, chz0, chx1, y0 + 3.16, chz1, titaniumDark);
      const lx0 = thinX ? x0 - 0.036 : x0 + 0.036;
      const lx1 = thinX ? x1 + 0.036 : x1 - 0.036;
      const lz0 = thinX ? z0 + 0.036 : z0 - 0.036;
      const lz1 = thinX ? z1 - 0.036 : z1 + 0.036;
      b.addDeco(`${name}_led`, lx0, y0 + 3.04, lz0, lx1, y0 + 3.10, lz1, accentLed);
    }
  };

  const addTitaniumPilaster = (name: string, cx: number, cz: number, height = H, halfSize = 0.24): void => {
    b.addSolid(name, cx - halfSize, 0, cz - halfSize, cx + halfSize, height, cz + halfSize, titaniumDark, 'reinforced_steel', true);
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
    length = 2.4,
  ): void => {
    const hw = alongX ? length * 0.5 : 0.16;
    const hd = alongX ? 0.16 : length * 0.5;
    b.addDeco(`${id}_frame`, x - hw, y + 0.04, z - hd, x + hw, y + 0.16, z + hd, titaniumDark);
    b.addDeco(`${id}_strip`, x - hw * 0.88, y - 0.01, z - hd * 0.68, x + hw * 0.88, y + 0.04, z + hd * 0.68, ledMat);
    b.addRoomLight({
      id,
      position: new Vector3(x, y - 0.24, z),
      color,
      intensity,
      range,
      shootableFixture: false,
    });
  };

  const addWingSign = (
    name: string,
    x: number,
    y: number,
    z: number,
    yawRad: number,
    title: string,
    subtitle: string,
    accentHex: string,
  ): void => {
    const sign = createWallStencilSignMaterial(scene, `hv_sign_${name}`, title, subtitle, accentHex, true);
    b.registerMaterial(sign.material, [sign.texture], false);
    const panel = MeshBuilder.CreateBox(
      `hv_sign_mesh_${name}`,
      { width: 2.3, height: 0.72, depth: 0.05, faceUV: createWallStencilSignFaceUV() },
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
  // 2. 48m × 48m OBSIDIAN FLOOR SLAB, ARCHITECTURAL INLAYS & OUTER SHELL
  // =========================================================================
  b.addSolid('floor_obsidian_main', -24.2, -0.4, -24.2, 24.2, 0.0, 24.2, floorObsidian, 'concrete', true);

  // Central Vault Rotunda raised architectural marble & champagne-gold perimeter framing (non-overlapping Y layers!)
  b.addDeco('rotunda_floor_frame_n', -6.8, 0.003, -6.95, 6.8, 0.011, -6.55, titaniumDeck);
  b.addDeco('rotunda_floor_frame_s', -6.8, 0.003, 6.55, 6.8, 0.011, 6.95, titaniumDeck);
  b.addDeco('rotunda_floor_frame_w', -6.95, 0.003, -6.55, -6.55, 0.011, 6.55, titaniumDeck);
  b.addDeco('rotunda_floor_frame_e', 6.55, 0.003, -6.55, 6.95, 0.011, 6.55, titaniumDeck);

  // Champagne-gold vault carpet inlay rails framing the Rotunda sightline toward the North Vault Door
  b.addDeco('rotunda_gold_inlay_n', -6.45, 0.004, -6.48, 6.45, 0.012, -6.34, champagneGold);
  b.addDeco('rotunda_gold_inlay_s', -6.45, 0.004, 6.34, 6.45, 0.012, 6.48, champagneGold);
  b.addDeco('rotunda_gold_inlay_w', -6.48, 0.004, -6.34, -6.34, 0.012, 6.34, champagneGold);
  b.addDeco('rotunda_gold_inlay_e', 6.34, 0.004, -6.34, 6.48, 0.012, 6.34, champagneGold);
  b.addDeco('rotunda_vault_runner', -2.6, 0.003, -6.30, 0.0, 0.009, 0.70, marbleWall);

  // Datacenter cold-aisle metallic floor grating strips in Server Core Alpha & Omega
  b.addDeco('alpha_cold_grate', -15.65, 0.003, -17.6, -13.55, 0.010, -12.6, titaniumDeck);
  b.addDeco('omega_cold_grate', 13.55, 0.003, 12.6, 15.65, 0.010, 17.6, titaniumDeck);
  // Subtle recessed cool-cyan floor guide strips along cold aisles
  b.addDeco('alpha_led_floor_w', -15.76, 0.004, -17.5, -15.68, 0.011, -12.7, glowCyan);
  b.addDeco('alpha_led_floor_e', -13.52, 0.004, -17.5, -13.44, 0.011, -12.7, glowCyan);
  b.addDeco('omega_led_floor_w', 13.44, 0.004, 12.7, 13.52, 0.011, 17.5, glowCyan);
  b.addDeco('omega_led_floor_e', 15.68, 0.004, 12.7, 15.76, 0.011, 17.5, glowCyan);

  // Outer 48m × 48m Perimeter Security Containment Shell (`x = ±24`, `z = ±24`, height `H = 5.4m`)
  addFramedWall('perim_north_w', -24.4, 0, -24.4, -0.25, H, -24.0, marbleWall, glowCyan);
  addFramedWall('perim_north_e', 0.25, 0, -24.4, 24.4, H, -24.0, marbleWall, glowChampagne);
  addFramedWall('perim_south_w', -24.4, 0, 24.0, -0.25, H, 24.4, marbleWall, glowChampagne);
  addFramedWall('perim_south_e', 0.25, 0, 24.0, 24.4, H, 24.4, marbleWall, glowCyan);
  addFramedWall('perim_west_n', -24.4, 0, -24.0, -24.0, H, -0.25, marbleWall, glowCyan);
  addFramedWall('perim_west_s', -24.4, 0, 0.25, -24.0, H, 24.0, marbleWall, glowChampagne);
  addFramedWall('perim_east_n', 24.0, 0, -24.0, 24.4, H, -0.25, marbleWall, glowChampagne);
  addFramedWall('perim_east_s', 24.0, 0, 0.25, 24.4, H, 24.0, marbleWall, glowCyan);

  // Mid-perimeter titanium bulkhead pilasters anchoring the LED transitions cleanly
  addTitaniumPilaster('perim_pil_n', 0.0, -24.05, H, 0.30);
  addTitaniumPilaster('perim_pil_s', 0.0, 24.05, H, 0.30);
  addTitaniumPilaster('perim_pil_w', -24.05, 0.0, H, 0.30);
  addTitaniumPilaster('perim_pil_e', 24.05, 0.0, H, 0.30);

  // Perimeter decorative structural titanium wall ribs for crisp Swiss-bank architectural rhythm
  for (const offset of [-16.0, -8.0, 8.0, 16.0]) {
    b.addDeco(`perim_rib_n_${offset}`, offset - 0.16, 0.30, -24.02, offset + 0.16, H - 0.24, -23.86, titaniumDark);
    b.addDeco(`perim_rib_s_${offset}`, offset - 0.16, 0.30, 23.86, offset + 0.16, H - 0.24, 24.02, titaniumDark);
    b.addDeco(`perim_rib_w_${offset}`, -24.02, 0.30, offset - 0.16, -23.86, H - 0.24, offset + 0.16, titaniumDark);
    b.addDeco(`perim_rib_e_${offset}`, 23.86, 0.30, offset - 0.16, 24.02, H - 0.24, offset + 0.16, titaniumDark);
  }

  // Outer wing roof slabs (`y = 5.40..5.75`) leaving double-height Rotunda + Stair Hall (`[-12..+12, -9.8..+9.8]`) open to 8.4m!
  b.addSolid('roof_wing_n', -24.2, H, -24.2, 24.2, H + 0.35, -9.8, obsidianPanel, 'concrete', false);
  b.addSolid('roof_wing_s', -24.2, H, 9.8, 24.2, H + 0.35, 24.2, obsidianPanel, 'concrete', false);
  b.addSolid('roof_wing_w', -24.2, H, -9.8, -12.0, H + 0.35, 9.8, obsidianPanel, 'concrete', false);
  b.addSolid('roof_wing_e', 12.0, H, -9.8, 24.2, H + 0.35, 9.8, obsidianPanel, 'concrete', false);

  // Sleek dark titanium ceiling beams spanning the outer corridors & wings
  for (const offset of [-21.7, -14.6, 14.6, 21.7]) {
    b.addDeco(`ceil_beam_x_${offset}`, -23.9, H - 0.32, offset - 0.14, 23.9, H, offset + 0.14, titaniumDark);
  }
  for (const offset of [-21.7, -14.6, 14.6, 21.7]) {
    b.addDeco(`ceil_beam_z_n_${offset}`, offset - 0.14, H - 0.32, -23.9, offset + 0.14, H, -9.85, titaniumDark);
    b.addDeco(`ceil_beam_z_s_${offset}`, offset - 0.14, H - 0.32, 9.85, offset + 0.14, H, 23.9, titaniumDark);
  }

  // =========================================================================
  // 3. DOUBLE-HEIGHT ROTUNDA CLERESTORY & RECESSED SKYLIGHT OCULUS (`y = 8.4m`)
  // =========================================================================
  // Clerestory perimeter walls rising from wing roof (`y = 5.40`) to Rotunda skylight roof (`y = 8.40`)
  b.addSolid('rot_clere_n', -12.2, H, -10.1, 12.2, H_ROT, -9.75, marbleWall, 'concrete', false);
  b.addSolid('rot_clere_s', -12.2, H, 9.75, 12.2, H_ROT, 10.1, marbleWall, 'concrete', false);
  b.addSolid('rot_clere_w', -12.2, H, -9.75, -11.85, H_ROT, 9.75, marbleWall, 'concrete', false);
  b.addSolid('rot_clere_e', 11.85, H, -9.75, 12.2, H_ROT, 9.75, marbleWall, 'concrete', false);
  // Warm champagne LED clerestory cove accent rings inside double-height Rotunda
  b.addDeco('rot_cove_n', -11.6, H + 0.12, -9.74, 11.6, H + 0.22, -9.66, glowChampagne);
  b.addDeco('rot_cove_s', -11.6, H + 0.12, 9.66, 11.6, H + 0.22, 9.74, glowChampagne);
  b.addDeco('rot_cove_w', -11.84, H + 0.12, -9.5, -11.76, H + 0.22, 9.5, glowCyan);
  b.addDeco('rot_cove_e', 11.76, H + 0.12, -9.5, 11.84, H + 0.22, 9.5, glowCyan);

  // Recessed Skylight Oculus ceiling surround (`y = 8.05..8.40`) framing open central `[-5.8..+5.8]` sky well
  b.addSolid('oculus_roof_n', -12.0, H_ROT - 0.35, -9.8, 12.0, H_ROT, -5.8, obsidianPanel, 'concrete', false);
  b.addSolid('oculus_roof_s', -12.0, H_ROT - 0.35, 5.8, 12.0, H_ROT, 9.8, obsidianPanel, 'concrete', false);
  b.addSolid('oculus_roof_w', -12.0, H_ROT - 0.35, -5.8, -5.8, H_ROT, 5.8, obsidianPanel, 'concrete', false);
  b.addSolid('oculus_roof_e', 5.8, H_ROT - 0.35, -5.8, 12.0, H_ROT, 5.8, obsidianPanel, 'concrete', false);

  // Sleek chamfered titanium oculus ring & architectural skylight louver ribs
  b.addDeco('oculus_curb_n', -6.0, H_ROT - 0.55, -6.0, 6.0, H_ROT - 0.08, -5.65, titaniumDark);
  b.addDeco('oculus_curb_s', -6.0, H_ROT - 0.55, 5.65, 6.0, H_ROT - 0.08, 6.0, titaniumDark);
  b.addDeco('oculus_curb_w', -6.0, H_ROT - 0.55, -5.65, -5.65, H_ROT - 0.08, 5.65, titaniumDark);
  b.addDeco('oculus_curb_e', 5.65, H_ROT - 0.55, -5.65, 6.0, H_ROT - 0.08, 5.65, titaniumDark);
  // Warm-champagne recessed LED oculus halo under skylight lip
  b.addDeco('oculus_halo_n', -5.62, H_ROT - 0.52, -5.68, 5.62, H_ROT - 0.44, -5.60, glowChampagne);
  b.addDeco('oculus_halo_s', -5.62, H_ROT - 0.52, 5.60, 5.62, H_ROT - 0.44, 5.68, glowChampagne);
  b.addDeco('oculus_halo_w', -5.68, H_ROT - 0.52, -5.60, -5.60, H_ROT - 0.44, 5.60, glowChampagne);
  b.addDeco('oculus_halo_e', 5.60, H_ROT - 0.52, -5.60, 5.68, H_ROT - 0.44, 5.60, glowChampagne);
  // Diagonal octagonal corner spandrels framing the skylight into a Swiss-vault oculus
  for (const [cx, cz, yaw] of [
    [-4.95, -4.95, Math.PI * 0.25],
    [4.95, -4.95, -Math.PI * 0.25],
    [-4.95, 4.95, -Math.PI * 0.25],
    [4.95, 4.95, Math.PI * 0.25],
  ] as const) {
    const spandrel = MeshBuilder.CreateBox(`hv_oculus_sp_${cx}_${cz}`, { width: 2.6, height: 0.42, depth: 0.55 }, scene);
    spandrel.position.set(cx, H_ROT - 0.34, cz);
    spandrel.rotation.y = yaw;
    b.addBucketMesh(spandrel, titaniumDark);
  }
  // Overhead titanium skylight louvers slicing twilight sunbeams dramatically onto the marble floor
  for (const lz of [-3.6, -1.2, 1.2, 3.6]) {
    b.addDeco(`oculus_louver_z_${lz}`, -5.65, H_ROT - 0.30, lz - 0.10, 5.65, H_ROT - 0.04, lz + 0.10, titaniumDark);
  }
  b.addDeco('oculus_spine_x_w', -2.6, H_ROT - 0.42, -5.65, -2.4, H_ROT - 0.16, 5.65, titaniumDark);
  b.addDeco('oculus_spine_x_e', 2.4, H_ROT - 0.42, -5.65, 2.6, H_ROT - 0.16, 5.65, titaniumDark);

  // =========================================================================
  // 4. CENTRAL VAULT ROTUNDA (`[-7..+7]`), BANK VAULT DOOR & 2F MEZZANINE RING
  // =========================================================================
  // Iconic North Vault Bulkhead (`x ∈ [-3.2, +4.0], z ∈ [-7.9, -7.4], y = 0..3.00`) tucked flush under North Mezzanine soffit!
  // Leaves wide 3.6m West-North Archway (`[-6.8..-3.2]`) & 2.8m East-North Archway (`[+4.0..+6.8]`) for 360-deg flanking!
  b.addSolid('vault_bulkhead_core', -3.2, 0, -7.9, 4.0, MEZ_Y - 0.20, -7.4, titaniumDark, 'reinforced_steel', true);
  b.addDeco('vault_bulkhead_marble_back', -3.14, 0.30, -7.96, 3.94, MEZ_Y - 0.26, -7.90, marbleWall);
  b.addDeco('vault_bulkhead_pil_w', -3.44, 0, -7.94, -3.20, MEZ_Y - 0.20, -7.26, marbleWall);
  b.addDeco('vault_bulkhead_pil_e', 4.00, 0, -7.94, 4.24, MEZ_Y - 0.20, -7.26, marbleWall);
  b.addDeco('vault_bulkhead_gold_hdr', -3.18, 2.80, -7.40, 3.98, 2.94, -7.24, champagneGold);
  b.addDeco('vault_bulkhead_led', -2.96, 2.94, -7.36, 3.76, 2.99, -7.28, glowChampagne);

  // Monumental Circular Brushed-Steel Bank Vault Blast Door + Safety Deposit Box Wall Bank!
  b.addBankVaultDoor('hv_main_vault_door', -1.3, 0, -7.4, '+z', titaniumDark, champagneGold);

  // 4 Shearable 3D Voxel Marble/Concrete Rotunda Columns (`±4.4, ±4.4`) + Upper Structural Titanium Shafts to Oculus!
  for (const [cx, cz, tag] of [
    [-4.4, -4.4, 'nw'],
    [4.4, -4.4, 'ne'],
    [-4.4, 4.4, 'sw'],
    [4.4, 4.4, 'se'],
  ] as const) {
    b.addDestructibleConcrete({
      id: `hv_rotunda_col_${tag}`,
      x0: cx - 0.45,
      y0: 0,
      z0: cz - 0.45,
      x1: cx + 0.45,
      y1: 3.8,
      z1: cz + 0.45,
      material: marbleWall,
      voxelSizeM: 0.22,
      voxelHp: 95,
      solidTopAnchorFromY: 3.1,
      includeRebar: true,
      castShadow: true,
    });
    // Floor marble/titanium base collar + upper structural titanium shaft climbing cleanly to Skylight Oculus (`3.8..8.1`)
    b.addDeco(`rot_col_base_${tag}`, cx - 0.52, 0.0, cz - 0.52, cx + 0.52, 0.10, cz + 0.52, titaniumDark);
    b.addDeco(`rot_col_cap_${tag}`, cx - 0.50, 3.74, cz - 0.50, cx + 0.50, 3.92, cz + 0.50, champagneGold);
    b.addSolid(`rot_col_upper_${tag}`, cx - 0.38, 3.92, cz - 0.38, cx + 0.38, H_ROT - 0.30, cz + 0.38, titaniumDark, 'reinforced_steel', false);
  }

  // 2 Shearable Marble Security Counters/Barriers in Rotunda South-Center (leaving wide 1.6m vault approach!)
  b.addDestructibleConcrete({
    id: 'hv_rotunda_desk_w',
    x0: -2.6,
    y0: 0,
    z0: 1.0,
    x1: -0.8,
    y1: 1.16,
    z1: 1.72,
    material: marbleWall,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'z',
  });
  b.addDestructibleConcrete({
    id: 'hv_rotunda_desk_e',
    x0: 0.8,
    y0: 0,
    z0: 1.0,
    x1: 2.6,
    y1: 1.16,
    z1: 1.72,
    material: marbleWall,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'z',
  });

  // Low Marble & Champagne-Gold Architectural Security Planters flanking West & East Rotunda edges (vaultable cover!)
  for (const [tag, px] of [
    ['w', -5.6],
    ['e', 5.6],
  ] as const) {
    b.addVaultCover(`rot_planter_${tag}`, px - 0.48, 0, -1.5, px + 0.48, 0.86, 1.5, marbleWall, 'x', 'concrete');
    b.addDeco(`rot_planter_base_${tag}`, px - 0.52, 0.0, -1.54, px + 0.52, 0.14, 1.54, titaniumDark);
    b.addDeco(`rot_planter_gold_${tag}`, px - 0.52, 0.78, -1.54, px + 0.52, 0.88, 1.54, champagneGold);
  }

  // --- CONTINUOUS 360-DEGREE 2F MEZZANINE RING (`y = 3.20m`) ---
  const addMezzanineDeck = (name: string, x0: number, z0: number, x1: number, z1: number): void => {
    // Structural dark-titanium underside soffit (`3.00..3.175`) + brushed titanium top deck (`3.175..3.20`)
    b.addSolid(name, x0, MEZ_Y - 0.20, z0, x1, MEZ_Y - 0.025, z1, titaniumDark, 'thin_metal', true);
    b.addSolid(`${name}_tread`, x0, MEZ_Y - 0.025, z0, x1, MEZ_Y, z1, titaniumDeck, 'thin_metal', true);
  };
  addMezzanineDeck('mez_north_bridge', -9.38, -9.38, 9.38, -7.0);
  addMezzanineDeck('mez_south_vip', -9.38, 7.0, 9.38, 9.38);
  addMezzanineDeck('mez_west_deck', -9.38, -7.0, -7.0, 7.0);
  addMezzanineDeck('mez_east_deck', 7.0, -7.0, 9.38, 7.0);
  // Opposing West & East Upper Stair Landings connecting seamlessly into the 360-degree Mezzanine Ring
  addMezzanineDeck('mez_landing_w', -11.55, -3.8, -9.38, -1.4);
  addMezzanineDeck('mez_landing_e', 9.38, 1.4, 11.55, 3.8);

  // Dark titanium perimeter fascia beams + recessed champagne underside LED coves around Rotunda well
  const addMezFasciaX = (id: string, x0: number, x1: number, zEdge: number): void => {
    b.addDeco(id, x0, MEZ_Y - 0.23, zEdge - 0.045, x1, MEZ_Y + 0.03, zEdge + 0.045, titaniumDark);
  };
  const addMezFasciaZ = (id: string, xEdge: number, z0: number, z1: number): void => {
    b.addDeco(id, xEdge - 0.045, MEZ_Y - 0.23, z0, xEdge + 0.045, MEZ_Y + 0.03, z1, titaniumDark);
  };
  addMezFasciaX('mez_fas_in_n', -7.04, 7.04, -7.0);
  addMezFasciaX('mez_fas_in_s', -7.04, 7.04, 7.0);
  addMezFasciaZ('mez_fas_in_w', -7.0, -7.04, 7.04);
  addMezFasciaZ('mez_fas_in_e', 7.0, -7.04, 7.04);
  // Recessed warm-champagne LED underside glow accent lining the 2F Mezzanine soffit
  b.addDeco('mez_glow_in_n', -6.8, MEZ_Y - 0.25, -7.04, 6.8, MEZ_Y - 0.20, -6.96, glowChampagne);
  b.addDeco('mez_glow_in_s', -6.8, MEZ_Y - 0.25, 6.96, 6.8, MEZ_Y - 0.20, 7.04, glowChampagne);
  b.addDeco('mez_glow_in_w', -7.04, MEZ_Y - 0.25, -6.8, -6.96, MEZ_Y - 0.20, 6.8, glowCyan);
  b.addDeco('mez_glow_in_e', 6.96, MEZ_Y - 0.25, -6.8, 7.04, MEZ_Y - 0.20, 6.8, glowCyan);

  // Grounded structural titanium support columns carrying the 2F Mezzanine & Stair Landings (ZERO corner wall overlaps!)
  for (const [px, pz, id] of [
    [-7.18, -7.18, 'in_nw'],
    [7.18, -7.18, 'in_ne'],
    [-7.18, 7.18, 'in_sw'],
    [7.18, 7.18, 'in_se'],
    [-9.16, -9.16, 'out_nw'],
    [9.16, -9.16, 'out_ne'],
    [-9.16, 9.16, 'out_sw'],
    [9.16, 9.16, 'out_se'],
    [-11.37, -3.62, 'land_w_n'],
    [11.37, 3.62, 'land_e_s'],
  ] as const) {
    b.addSolid(`mez_col_${id}`, px - 0.18, 0, pz - 0.18, px + 0.18, MEZ_Y - 0.20, pz + 0.18, titaniumDark, 'reinforced_steel', true);
  }

  // Open-Bar Brushed Titanium & Champagne-Gold Safety Railings along ALL 2F Mezzanine & Landing Edges!
  const addOpenMezRailX = (id: string, x0: number, x1: number, zMid: number): void => {
    b.addSolid(`${id}_top`, x0, MEZ_Y + 0.90, zMid - 0.04, x1, MEZ_Y + 0.98, zMid + 0.04, champagneGold, 'thin_metal', false);
    b.addDeco(`${id}_mid1`, x0, MEZ_Y + 0.60, zMid - 0.025, x1, MEZ_Y + 0.65, zMid + 0.025, titaniumDark);
    b.addDeco(`${id}_mid2`, x0, MEZ_Y + 0.32, zMid - 0.025, x1, MEZ_Y + 0.37, zMid + 0.025, titaniumDark);
    b.addDeco(`${id}_toe`, x0, MEZ_Y + 0.02, zMid - 0.04, x1, MEZ_Y + 0.12, zMid + 0.04, titaniumDark);
    const posts = Math.max(2, Math.round(Math.abs(x1 - x0) / 1.4));
    for (let i = 0; i <= posts; i++) {
      const px = x0 + (x1 - x0) * (i / posts);
      b.addDeco(`${id}_p${i}`, px - 0.035, MEZ_Y, zMid - 0.035, px + 0.035, MEZ_Y + 0.96, zMid + 0.035, titaniumDark);
    }
  };
  const addOpenMezRailZ = (id: string, xMid: number, z0: number, z1: number): void => {
    b.addSolid(`${id}_top`, xMid - 0.04, MEZ_Y + 0.90, z0, xMid + 0.04, MEZ_Y + 0.98, z1, champagneGold, 'thin_metal', false);
    b.addDeco(`${id}_mid1`, xMid - 0.025, MEZ_Y + 0.60, z0, xMid + 0.025, MEZ_Y + 0.65, z1, titaniumDark);
    b.addDeco(`${id}_mid2`, xMid - 0.025, MEZ_Y + 0.32, z0, xMid + 0.025, MEZ_Y + 0.37, z1, titaniumDark);
    b.addDeco(`${id}_toe`, xMid - 0.04, MEZ_Y + 0.02, z0, xMid + 0.04, MEZ_Y + 0.12, z1, titaniumDark);
    const posts = Math.max(2, Math.round(Math.abs(z1 - z0) / 1.4));
    for (let i = 0; i <= posts; i++) {
      const pz = z0 + (z1 - z0) * (i / posts);
      b.addDeco(`${id}_p${i}`, xMid - 0.035, MEZ_Y, pz - 0.035, xMid + 0.035, MEZ_Y + 0.96, pz + 0.035, titaniumDark);
    }
  };

  // Inner Rotunda Overlook Railings (full 360-deg view down into Vault Rotunda!)
  addOpenMezRailX('rail_in_n', -7.04, 7.04, -7.04);
  addOpenMezRailX('rail_in_s', -7.04, 7.04, 7.04);
  addOpenMezRailZ('rail_in_w', -7.04, -7.0, 7.0);
  addOpenMezRailZ('rail_in_e', 7.04, -7.0, 7.0);

  // Outer Mezzanine Overlook Railings (overlooking North/South Foyers & West/East Corridors, leaving stair landing portals OPEN!)
  addOpenMezRailX('rail_out_n', -9.34, 9.34, -9.34);
  addOpenMezRailX('rail_out_s', -9.34, 9.34, 9.34);
  addOpenMezRailZ('rail_out_w_n', -9.34, -9.30, -3.82);
  addOpenMezRailZ('rail_out_w_s', -9.34, -1.38, 9.30);
  addOpenMezRailZ('rail_out_e_n', 9.34, -9.30, 1.38);
  addOpenMezRailZ('rail_out_e_s', 9.34, 3.82, 9.30);
  // Stair Landing Outer Guard Railings
  addOpenMezRailX('rail_land_w_n', -11.51, -9.38, -3.76);
  addOpenMezRailZ('rail_land_w_w', -11.51, -3.76, -1.4);
  addOpenMezRailX('rail_land_e_s', 9.38, 11.51, 3.76);
  addOpenMezRailZ('rail_land_e_e', 11.51, 1.4, 3.76);

  // 2 Sleek Opposing Architectural Staircase Flights (West & East Flanks: 28.9-deg smooth rise `0 -> 3.20m`!)
  b.addStaircase({
    name: 'hv_stairs_west',
    x0: -11.55,
    z0: -1.4,
    x1: -9.42,
    z1: 4.4,
    yLow: 0,
    yHigh: MEZ_Y,
    riseAxis: '-z',
    treadMat: titaniumDeck,
    railMat: titaniumDark,
    surface: 'thin_metal',
    railSides: 'min',
  });
  b.addStaircase({
    name: 'hv_stairs_east',
    x0: 9.42,
    z0: -4.4,
    x1: 11.55,
    z1: 1.4,
    yLow: 0,
    yHigh: MEZ_Y,
    riseAxis: '+z',
    treadMat: titaniumDeck,
    railMat: titaniumDark,
    surface: 'thin_metal',
    railSides: 'max',
  });

  // =========================================================================
  // 5. 4 INTERCONNECTED DATACENTER WINGS (3+ OPEN LANES EACH + 6 SOFT WALLS + 6 GLASS WALLS)
  // =========================================================================

  // --- NW WING: SERVER CORE ALPHA (`x ∈ [-19.4, -9.6], z ∈ [-19.4, -9.6]`) ---
  // North wall (`z = -19.4`): Drone Vent #1 + 3.4m Open Portal + Shatterable Glass Gallery #5
  b.addWallWithDroneVent({
    name: 'hv_vent_alpha_n',
    x0: -19.6,
    z0: -19.6,
    x1: -16.4,
    z1: -19.2,
    y0: 0,
    y1: H,
    ventOffsetAlongWall: 1.6,
    mat: marbleWall,
    trimMat: titaniumDark,
    roomExt: 'hv_north_concourse',
    roomInt: 'hv_server_alpha',
    extNormal: new Vector3(0, 0, -1),
  });
  addTitaniumPilaster('alpha_n_jamb_l', -16.25, -19.4, H, 0.15);
  addTitaniumPilaster('alpha_n_jamb_r', -13.05, -19.4, H, 0.15);
  b.addGlassPartition({
    id: 'hv_glass_alpha_view',
    position: new Vector3(-11.4, 1.46, -19.4),
    width: 2.8,
    height: 2.76,
    yawRad: 0,
    roomA: 'hv_north_concourse',
    roomB: 'hv_server_alpha',
    frameMat: titaniumDark,
    floorY: 0,
    ceilingY: H,
  });
  addFramedWall('alpha_n_jamb_e', -9.91, 0, -19.6, -9.4, H, -19.2, marbleWall);

  // West wall (`x = -19.4`): 3.4m Open West Portal
  addFramedWall('alpha_w_n', -19.6, 0, -19.2, -19.2, H, -16.2, marbleWall, glowCyan);
  addFramedWall('alpha_w_s', -19.6, 0, -12.8, -19.2, H, -9.4, marbleWall, glowCyan);

  // South wall (`z = -9.6`): Soft Wall #2 (`hv_soft_alpha_w_corr`) + 3.6m Open South Portal
  addFramedWall('alpha_s_jamb_w', -19.2, 0, -9.8, -18.6, H, -9.4, marbleWall);
  b.addSoftWall({
    id: 'hv_soft_alpha_w_corr',
    position: new Vector3(-17.2, 0, -9.6),
    width: 2.8,
    height: 3.0,
    yawRad: 0,
    roomA: 'hv_server_alpha',
    roomB: 'hv_north_concourse',
  });
  b.addSolid('alpha_s_soft_hdr', -18.6, 3.0, -9.8, -15.8, H, -9.4, titaniumDark, 'reinforced_steel', false);
  addFramedWall('alpha_s_pier', -15.8, 0, -9.8, -15.2, H, -9.4, marbleWall);
  addFramedWall('alpha_s_e', -11.6, 0, -9.8, -9.4, H, -9.4, marbleWall, glowCyan);

  // East wall (`x = -9.6`): Soft Wall #1 (`hv_soft_alpha_n_foyer`) + 3.6m Open East Portal
  addFramedWall('alpha_e_jamb_n', -9.8, 0, -19.2, -9.4, H, -18.4, marbleWall);
  b.addSoftWall({
    id: 'hv_soft_alpha_n_foyer',
    position: new Vector3(-9.6, 0, -17.0),
    width: 2.8,
    height: 3.0,
    yawRad: Math.PI * 0.5,
    roomA: 'hv_server_alpha',
    roomB: 'hv_north_concourse',
  });
  b.addSolid('alpha_e_soft_hdr', -9.8, 3.0, -18.4, -9.4, H, -15.6, titaniumDark, 'reinforced_steel', false);
  addFramedWall('alpha_e_pier', -9.8, 0, -15.6, -9.4, H, -15.0, marbleWall);
  addFramedWall('alpha_e_s', -9.8, 0, -11.4, -9.4, H, -9.8, marbleWall);

  // Overhead datacenter cyan cable trays & liquid-cooling conduits in Server Core Alpha
  b.addDeco('alpha_tray_w', -17.1, 3.85, -18.0, -16.5, 4.02, -12.4, titaniumDark);
  b.addDeco('alpha_tray_e', -12.7, 3.85, -18.0, -12.1, 4.02, -13.6, titaniumDark);
  b.addDeco('alpha_tray_led', -14.72, 4.25, -18.2, -14.48, 4.33, -12.0, glowCyan);
  addWingSign('alpha', -17.8, 3.55, -19.16, 0, 'SERVER CORE ALPHA', 'COLD AISLE 01  <-->  VAULT', '#38bdf8');

  // --- NE WING: BIOMETRIC OPERATIONS (`x ∈ [+9.6, +19.4], z ∈ [-19.4, -9.6]`) ---
  // North wall (`z = -19.4`): 3.4m Open North Portal + Drone Vent #2
  addFramedWall('bio_n_w', 9.4, 0, -19.6, 12.8, H, -19.2, marbleWall, glowChampagne);
  b.addWallWithDroneVent({
    name: 'hv_vent_bio_n',
    x0: 16.2,
    z0: -19.6,
    x1: 19.6,
    z1: -19.2,
    y0: 0,
    y1: H,
    ventOffsetAlongWall: 1.7,
    mat: marbleWall,
    trimMat: titaniumDark,
    roomExt: 'hv_north_concourse',
    roomInt: 'hv_biometric_ops',
    extNormal: new Vector3(0, 0, -1),
  });

  // East wall (`x = +19.4`): 3.4m Open East Portal
  addFramedWall('bio_e_n', 19.2, 0, -19.2, 19.6, H, -16.2, marbleWall, glowChampagne);
  addFramedWall('bio_e_s', 19.2, 0, -12.8, 19.6, H, -9.4, marbleWall, glowChampagne);

  // West wall (`x = +9.6`): Soft Wall #3 + 2.6m Open Portal + Shatterable Security Glass #1
  addFramedWall('bio_w_jamb_n', 9.4, 0, -19.2, 9.8, H, -18.4, marbleWall);
  b.addSoftWall({
    id: 'hv_soft_bio_n_foyer',
    position: new Vector3(9.6, 0, -17.0),
    width: 2.8,
    height: 3.0,
    yawRad: Math.PI * 0.5,
    roomA: 'hv_biometric_ops',
    roomB: 'hv_north_concourse',
  });
  b.addSolid('bio_w_soft_hdr', 9.4, 3.0, -18.4, 9.8, H, -15.6, titaniumDark, 'reinforced_steel', false);
  addFramedWall('bio_w_pier', 9.4, 0, -15.6, 9.8, H, -15.2, marbleWall);
  b.addGlassPartition({
    id: 'hv_glass_bio_west',
    position: new Vector3(9.6, 1.46, -11.2),
    width: 2.6,
    height: 2.76,
    yawRad: Math.PI * 0.5,
    roomA: 'hv_biometric_ops',
    roomB: 'hv_north_concourse',
    frameMat: titaniumDark,
    floorY: 0,
    ceilingY: H,
  });
  // Single clean SW corner jamb for Biometric Ops (`[9.4..9.81] x [-9.81..-9.4]`) — ZERO overlap!
  addFramedWall('bio_sw_corner_jamb', 9.4, 0, -9.81, 9.81, H, -9.4, marbleWall);

  // South wall (`z = -9.6`): Shatterable Security Glass #2 + 3.0m Open Portal + Soft Wall #4
  b.addGlassPartition({
    id: 'hv_glass_bio_south',
    position: new Vector3(11.2, 1.46, -9.6),
    width: 2.6,
    height: 2.76,
    yawRad: 0,
    roomA: 'hv_biometric_ops',
    roomB: 'hv_north_concourse',
    frameMat: titaniumDark,
    floorY: 0,
    ceilingY: H,
  });
  addFramedWall('bio_s_pier', 15.6, 0, -9.8, 15.8, H, -9.4, marbleWall);
  b.addSoftWall({
    id: 'hv_soft_bio_e_corr',
    position: new Vector3(17.2, 0, -9.6),
    width: 2.8,
    height: 3.0,
    yawRad: 0,
    roomA: 'hv_biometric_ops',
    roomB: 'hv_north_concourse',
  });
  b.addSolid('bio_s_soft_hdr', 15.8, 3.0, -9.8, 18.6, H, -9.4, titaniumDark, 'reinforced_steel', false);
  addFramedWall('bio_s_jamb_e', 18.6, 0, -9.8, 19.2, H, -9.4, marbleWall);
  addWingSign('biometric', 11.1, 3.55, -19.16, 0, 'BIOMETRIC OPS', 'SECURITY CONTROL  <-->  ATRIUM', '#fbbf24');

  // --- SW WING: EXECUTIVE LOUNGE (`x ∈ [-19.4, -9.6], z ∈ [+9.6, +19.4]`) ---
  // South wall (`z = +19.4`): Drone Vent #3 + 3.4m Open South Portal
  b.addWallWithDroneVent({
    name: 'hv_vent_lounge_s',
    x0: -19.6,
    z0: 19.2,
    x1: -16.2,
    z1: 19.6,
    y0: 0,
    y1: H,
    ventOffsetAlongWall: 1.7,
    mat: marbleWall,
    trimMat: titaniumDark,
    roomExt: 'hv_south_concourse',
    roomInt: 'hv_exec_lounge',
    extNormal: new Vector3(0, 0, 1),
  });
  addFramedWall('lounge_s_e', -12.8, 0, 19.2, -9.4, H, 19.6, marbleWall, glowChampagne);

  // West wall (`x = -19.4`): 3.4m Open West Portal
  addFramedWall('lounge_w_n', -19.6, 0, 9.4, -19.2, H, 12.8, marbleWall, glowChampagne);
  addFramedWall('lounge_w_s', -19.6, 0, 16.2, -19.2, H, 19.2, marbleWall, glowChampagne);

  // North wall (`z = +9.6`): Soft Wall #5 + 3.0m Open Portal + Shatterable Executive Glass #4
  addFramedWall('lounge_n_jamb_w', -19.2, 0, 9.4, -18.6, H, 9.8, marbleWall);
  b.addSoftWall({
    id: 'hv_soft_lounge_w_corr',
    position: new Vector3(-17.2, 0, 9.6),
    width: 2.8,
    height: 3.0,
    yawRad: 0,
    roomA: 'hv_exec_lounge',
    roomB: 'hv_south_concourse',
  });
  b.addSolid('lounge_n_soft_hdr', -18.6, 3.0, 9.4, -15.8, H, 9.8, titaniumDark, 'reinforced_steel', false);
  addFramedWall('lounge_n_pier', -15.8, 0, 9.4, -15.6, H, 9.8, marbleWall);
  b.addGlassPartition({
    id: 'hv_glass_lounge_north',
    position: new Vector3(-11.2, 1.46, 9.6),
    width: 2.6,
    height: 2.76,
    yawRad: 0,
    roomA: 'hv_exec_lounge',
    roomB: 'hv_south_concourse',
    frameMat: titaniumDark,
    floorY: 0,
    ceilingY: H,
  });
  // Single clean NE corner jamb for Executive Lounge (`[-9.81..-9.4] x [9.4..9.81]`) — ZERO overlap!
  addFramedWall('lounge_ne_corner_jamb', -9.81, 0, 9.4, -9.4, H, 9.81, marbleWall);

  // East wall (`x = -9.6`): Shatterable Executive Glass #3 + 3.6m Open East Portal
  b.addGlassPartition({
    id: 'hv_glass_lounge_east',
    position: new Vector3(-9.6, 1.46, 11.2),
    width: 2.6,
    height: 2.76,
    yawRad: Math.PI * 0.5,
    roomA: 'hv_exec_lounge',
    roomB: 'hv_south_concourse',
    frameMat: titaniumDark,
    floorY: 0,
    ceilingY: H,
  });
  addFramedWall('lounge_e_s', -9.8, 0, 16.2, -9.4, H, 19.2, marbleWall, glowChampagne);
  addWingSign('lounge', -11.1, 3.55, 19.16, Math.PI, 'EXECUTIVE LOUNGE', 'VIP GALLERY  <-->  ATRIUM', '#f59e0b');

  // --- SE WING: SERVER CORE OMEGA (`x ∈ [+9.6, +19.4], z ∈ [+9.6, +19.4]`) ---
  // South wall (`z = +19.4`): Shatterable Glass Gallery #6 + 3.4m Open South Portal + Drone Vent #4
  addFramedWall('omega_s_jamb_w', 9.4, 0, 19.2, 9.91, H, 19.6, marbleWall);
  b.addGlassPartition({
    id: 'hv_glass_omega_view',
    position: new Vector3(11.4, 1.46, 19.4),
    width: 2.8,
    height: 2.76,
    yawRad: 0,
    roomA: 'hv_south_concourse',
    roomB: 'hv_server_omega',
    frameMat: titaniumDark,
    floorY: 0,
    ceilingY: H,
  });
  addTitaniumPilaster('omega_s_jamb_l', 13.05, 19.4, H, 0.15);
  addTitaniumPilaster('omega_s_jamb_r', 16.25, 19.4, H, 0.15);
  b.addWallWithDroneVent({
    name: 'hv_vent_omega_s',
    x0: 16.4,
    z0: 19.2,
    x1: 19.6,
    z1: 19.6,
    y0: 0,
    y1: H,
    ventOffsetAlongWall: 1.6,
    mat: marbleWall,
    trimMat: titaniumDark,
    roomExt: 'hv_south_concourse',
    roomInt: 'hv_server_omega',
    extNormal: new Vector3(0, 0, 1),
  });

  // East wall (`x = +19.4`): 3.4m Open East Portal
  addFramedWall('omega_e_n', 19.2, 0, 9.4, 19.6, H, 12.8, marbleWall, glowCyan);
  addFramedWall('omega_e_s', 19.2, 0, 16.2, 19.6, H, 19.2, marbleWall, glowCyan);

  // North wall (`z = +9.6`): 3.6m Open North Portal
  addFramedWall('omega_n_w', 9.4, 0, 9.4, 11.6, H, 9.8, marbleWall, glowCyan);
  addFramedWall('omega_n_e', 15.2, 0, 9.4, 19.2, H, 9.8, marbleWall, glowCyan);

  // West wall (`x = +9.6`): 3.6m Open West Portal + Soft Wall #6 (`hv_soft_omega_s_foyer`)
  addFramedWall('omega_w_n', 9.4, 0, 9.8, 9.8, H, 11.4, marbleWall);
  addFramedWall('omega_w_pier', 9.4, 0, 15.0, 9.8, H, 15.6, marbleWall);
  b.addSoftWall({
    id: 'hv_soft_omega_s_foyer',
    position: new Vector3(9.6, 0, 17.0),
    width: 2.8,
    height: 3.0,
    yawRad: Math.PI * 0.5,
    roomA: 'hv_server_omega',
    roomB: 'hv_south_concourse',
  });
  b.addSolid('omega_w_soft_hdr', 9.4, 3.0, 15.6, 9.8, H, 18.4, titaniumDark, 'reinforced_steel', false);
  addFramedWall('omega_w_jamb_s', 9.4, 0, 18.4, 9.8, H, 19.2, marbleWall);

  // Overhead datacenter cooling conduits & liquid manifolds in Server Core Omega
  b.addDeco('omega_conduit_e', 16.5, 3.85, 12.4, 17.1, 4.08, 18.2, titaniumDark);
  b.addDeco('omega_conduit_w', 12.1, 3.85, 13.6, 12.7, 4.08, 18.2, titaniumDark);
  b.addDeco('omega_manifold_x', 12.2, 4.18, 15.4, 17.0, 4.44, 15.85, titaniumDark);
  b.addDeco('omega_manifold_led', 14.48, 4.25, 12.0, 14.72, 4.33, 18.2, glowCyan);
  addWingSign('omega', 17.8, 3.55, 19.16, Math.PI, 'SERVER CORE OMEGA', 'COLD AISLE 02  <-->  VAULT', '#38bdf8');

  // =========================================================================
  // 6. REMAINING 6 SHEARABLE 3D-VOXEL MARBLE/CONCRETE BLAST WALLS & PILLARS (TOTAL = 12!)
  // =========================================================================
  // 4 Cardinal Corridor Marble Security Blast Walls (break long N-S & E-W sightlines; corners shear off to rebar!)
  b.addDestructibleConcrete({
    id: 'hv_baffle_north',
    x0: -1.8,
    y0: 0,
    z0: -14.8,
    x1: 1.8,
    y1: 2.8,
    z1: -13.9,
    material: marbleWall,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleConcrete({
    id: 'hv_baffle_south',
    x0: -1.8,
    y0: 0,
    z0: 13.9,
    x1: 1.8,
    y1: 2.8,
    z1: 14.8,
    material: marbleWall,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleConcrete({
    id: 'hv_baffle_west',
    x0: -15.8,
    y0: 0,
    z0: -1.8,
    x1: -14.9,
    y1: 2.8,
    z1: 1.8,
    material: marbleWall,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleConcrete({
    id: 'hv_baffle_east',
    x0: 14.9,
    y0: 0,
    z0: -1.8,
    x1: 15.8,
    y1: 2.8,
    z1: 1.8,
    material: marbleWall,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });

  // 2 Diagonal Outer-Ring Architectural Marble Pillars (NW & SE corners; solid ceiling capital above y=3.4!)
  for (const [cx, cz, tag] of [
    [-21.7, -21.7, 'nw'],
    [21.7, 21.7, 'se'],
  ] as const) {
    b.addDestructibleConcrete({
      id: `hv_ring_pillar_${tag}`,
      x0: cx - 0.45,
      y0: 0,
      z0: cz - 0.45,
      x1: cx + 0.45,
      y1: 4.2,
      z1: cz + 0.45,
      material: marbleWall,
      voxelSizeM: 0.22,
      voxelHp: 95,
      solidTopAnchorFromY: 3.4,
      includeRebar: true,
      castShadow: true,
    });
    b.addDeco(`ring_pil_base_${tag}`, cx - 0.52, 0.0, cz - 0.52, cx + 0.52, 0.10, cz + 0.52, titaniumDark);
    b.addSolid(`ring_pil_top_${tag}`, cx - 0.48, 4.2, cz - 0.48, cx + 0.48, H, cz + 0.48, titaniumDark, 'reinforced_steel', false);
  }

  // Sleek outer-ring waist-high marble & titanium security cover barriers (vaultable!)
  const ringCovers: Array<[string, number, number, number, number, 'x' | 'z']> = [
    ['hv_cov_w_n', -21.7, -6.5, 0.72, 2.0, 'x'],
    ['hv_cov_w_s', -21.7, 6.5, 0.72, 2.0, 'x'],
    ['hv_cov_e_n', 21.7, -6.5, 0.72, 2.0, 'x'],
    ['hv_cov_e_s', 21.7, 6.5, 0.72, 2.0, 'x'],
    ['hv_cov_s_w', -6.5, 21.7, 2.0, 0.72, 'z'],
    ['hv_cov_s_e', 6.5, 21.7, 2.0, 0.72, 'z'],
  ];
  for (const [id, cx, cz, sx, sz, axis] of ringCovers) {
    b.addVaultCover(id, cx - sx * 0.5, 0, cz - sz * 0.5, cx + sx * 0.5, 1.06, cz + sz * 0.5, marbleWall, axis, 'concrete');
    b.addDeco(`${id}_cap`, cx - sx * 0.52, 1.00, cz - sz * 0.52, cx + sx * 0.52, 1.09, cz + sz * 0.52, titaniumDark);
  }

  // Interior architectural desks & lounge table (grounded cleanly on floorY = 0)
  b.addTacticalDeskOrTable('hv_desk_bio', 11.4, 0, -14.6, 13.6, 0.86, -13.7, titaniumDark, marbleWall, 'z');
  b.addTacticalDeskOrTable('hv_desk_lounge', -17.6, 0, 11.0, -15.4, 0.86, 11.9, titaniumDark, marbleWall, 'z');
  b.addVaultCover('hv_table_lounge', -15.6, 0, 13.8, -13.6, 0.62, 14.8, marbleWall, 'z', 'concrete');
  b.addDeco('hv_table_lounge_trim', -15.64, 0.56, 13.76, -13.56, 0.64, 14.84, champagneGold);

  // =========================================================================
  // 7. REAL SKETCHFAB THIN-INSTANCED PROPS (ALL STRICTLY GROUNDED AT 0 OR 3.2!)
  // =========================================================================

  // 14× Datacenter Server Racks (`prop_server_rack`) arranged in clean cold aisles (7 Alpha + 7 Omega!)
  const serverRacks: Array<[string, number, number, number]> = [
    // NW Server Core Alpha — West Bank (facing +X)
    ['hv_rack_a1', -16.8, -17.0, Math.PI * 0.5],
    ['hv_rack_a2', -16.8, -15.8, Math.PI * 0.5],
    ['hv_rack_a3', -16.8, -14.6, Math.PI * 0.5],
    ['hv_rack_a4', -16.8, -13.4, Math.PI * 0.5],
    // NW Server Core Alpha — East Bank (facing -X)
    ['hv_rack_a5', -12.4, -17.0, -Math.PI * 0.5],
    ['hv_rack_a6', -12.4, -15.8, -Math.PI * 0.5],
    ['hv_rack_a7', -12.4, -14.6, -Math.PI * 0.5],
    // SE Server Core Omega — East Bank (facing -X)
    ['hv_rack_o1', 16.8, 13.4, -Math.PI * 0.5],
    ['hv_rack_o2', 16.8, 14.6, -Math.PI * 0.5],
    ['hv_rack_o3', 16.8, 15.8, -Math.PI * 0.5],
    ['hv_rack_o4', 16.8, 17.0, -Math.PI * 0.5],
    // SE Server Core Omega — West Bank (facing +X)
    ['hv_rack_o5', 12.4, 14.6, Math.PI * 0.5],
    ['hv_rack_o6', 12.4, 15.8, Math.PI * 0.5],
    ['hv_rack_o7', 12.4, 17.0, Math.PI * 0.5],
  ];
  for (const [name, rx, rz, yaw] of serverRacks) {
    b.addSketchfabServerRack(name, rx, 0, rz, yaw, 1.0);
  }

  // 4× High-Tech Security Terminals (`prop_security_terminal`) in Biometric Ops, Rotunda & 2F Overlook
  b.addSketchfabSecurityTerminal('hv_term_bio_1', 13.4, 0, -16.8, 0, 1.0);
  b.addSketchfabSecurityTerminal('hv_term_bio_2', 17.6, 0, -11.2, -Math.PI * 0.5, 1.0);
  b.addSketchfabSecurityTerminal('hv_term_rotunda', 0.0, 0, 4.8, 0, 1.0);
  b.addSketchfabSecurityTerminal('hv_term_mez_2f', 0.0, MEZ_Y, -8.78, 0, 1.0);

  // 4× Vaultable Executive Sofas (`prop_tactical_sofa`) in SW Executive Lounge & 2F South VIP Gallery
  b.addTacticalSofa('hv_sofa_lounge_s', -14.6, 0, 16.8, Math.PI, 1.0);
  b.addTacticalSofa('hv_sofa_lounge_e', -11.8, 0, 14.6, -Math.PI * 0.5, 1.0);
  b.addTacticalSofa('hv_sofa_vip_w', -3.6, MEZ_Y, 8.76, Math.PI, 1.0);
  b.addTacticalSofa('hv_sofa_vip_e', 3.6, MEZ_Y, 8.76, Math.PI, 1.0);

  // 3× Vaultable Server/Gold Shipping Pallet Crates (`prop_pallet_crates`) in North Maintenance Bay
  b.addSketchfabPalletCrates('hv_pallet_maint_w', -5.6, 0, -22.6, 0.08, 1.0, true);
  b.addSketchfabPalletCrates('hv_pallet_maint_c', 0.0, 0, -22.7, 0.0, 1.0, true);
  b.addSketchfabPalletCrates('hv_pallet_maint_e', 5.6, 0, -22.6, -0.08, 1.0, true);

  // =========================================================================
  // 8. 12× DYNAMIC HAVOK PHYSICS CLUTTER PROPS (OPS BOOTHS, LOUNGE & ROTUNDA)
  // =========================================================================
  b.addClutter('hv_mon_bio_1', 'monitor', new Vector3(12.1, 0.86, -14.15), 0);
  b.addClutter('hv_mon_bio_2', 'monitor', new Vector3(13.0, 0.86, -14.15), 0.16);
  b.addClutter('hv_chair_bio_1', 'office_chair', new Vector3(12.5, 0, -15.25), 0.12);
  b.addClutter('hv_chair_bio_2', 'office_chair', new Vector3(15.6, 0, -11.4), -1.4);
  b.addClutter('hv_mon_lounge', 'monitor', new Vector3(-16.5, 0.86, 11.45), Math.PI);
  b.addClutter('hv_chair_lounge_1', 'office_chair', new Vector3(-16.5, 0, 10.45), 3.0);
  b.addClutter('hv_chair_lounge_2', 'office_chair', new Vector3(-17.8, 0, 17.6), 0.72);
  b.addClutter('hv_ext_alpha', 'extinguisher', new Vector3(-10.3, 0, -18.5), 0);
  b.addClutter('hv_ext_omega', 'extinguisher', new Vector3(10.3, 0, 18.5), 0);
  b.addClutter('hv_ext_rotunda_w', 'extinguisher', new Vector3(-3.75, 0, -7.15), 0);
  b.addClutter('hv_ext_rotunda_e', 'extinguisher', new Vector3(4.55, 0, -7.15), 0);
  b.addClutter('hv_crate_maint', 'crate', new Vector3(-2.8, 0, -22.8), 0.12);

  // =========================================================================
  // 9. 16 BALANCED CLUSTERED INTERIOR LIGHTS (ZERO PITCH-BLACK ROOMS!)
  // =========================================================================
  // Central Vault Rotunda & 2F Mezzanine skylight/downlight rig (4 lights)
  b.addRoomLight({
    id: 'hv_l_vault_hero',
    position: new Vector3(-1.0, 2.86, -5.6),
    color: [1.0, 0.90, 0.72],
    intensity: 4.6,
    range: 18.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'hv_l_rotunda_sky_nw',
    position: new Vector3(-3.2, 6.2, -2.4),
    color: [0.76, 0.92, 1.0],
    intensity: 4.8,
    range: 22.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'hv_l_rotunda_sky_se',
    position: new Vector3(3.2, 6.2, 2.8),
    color: [1.0, 0.94, 0.84],
    intensity: 4.6,
    range: 22.0,
    shootableFixture: false,
  });
  b.addRoomLight({
    id: 'hv_l_rotunda_south',
    position: new Vector3(0.0, 2.86, 6.2),
    color: [1.0, 0.91, 0.76],
    intensity: 3.8,
    range: 17.0,
    shootableFixture: false,
  });

  // 4 Interconnected Datacenter Wings + 4 Cardinal Foyers/Corridors (8 recessed architectural luminaires)
  addArchitecturalLight('hv_l_alpha_core', -14.6, H - 0.18, -15.2, false, glowCyan, [0.30, 0.86, 1.0], 5.2, 20.0, 3.2);
  addArchitecturalLight('hv_l_bio_ops', 14.6, H - 0.18, -14.8, true, glowCyan, [0.74, 0.94, 1.0], 5.0, 20.0, 2.8);
  addArchitecturalLight('hv_l_exec_lounge', -14.6, H - 0.18, 14.8, true, glowChampagne, [1.0, 0.86, 0.62], 5.0, 20.0, 2.8);
  addArchitecturalLight('hv_l_omega_core', 14.6, H - 0.18, 15.2, false, glowCyan, [0.30, 0.86, 1.0], 5.2, 20.0, 3.2);

  addArchitecturalLight('hv_l_foyer_n', 0.0, H - 0.18, -12.2, true, glowCyan, [0.86, 0.94, 1.0], 4.2, 19.0, 2.8);
  addArchitecturalLight('hv_l_foyer_s', 0.0, H - 0.18, 12.2, true, glowChampagne, [1.0, 0.92, 0.80], 4.2, 19.0, 2.8);
  addArchitecturalLight('hv_l_corr_w', -14.2, H - 0.18, 1.2, false, glowChampagne, [0.92, 0.94, 0.98], 4.4, 19.5, 2.8);
  addArchitecturalLight('hv_l_corr_e', 14.2, H - 0.18, -1.2, false, glowCyan, [0.90, 0.94, 1.0], 4.4, 19.5, 2.8);

  // Outer 360-degree Security Perimeter Ring (4 recessed architectural luminaires)
  addArchitecturalLight('hv_l_ring_n', 0.0, H - 0.18, -21.7, true, glowCyan, [0.80, 0.92, 1.0], 4.4, 22.0, 3.6);
  addArchitecturalLight('hv_l_ring_s', 0.0, H - 0.18, 21.7, true, glowChampagne, [1.0, 0.92, 0.78], 4.4, 22.0, 3.6);
  addArchitecturalLight('hv_l_ring_w', -21.7, H - 0.18, 0.0, false, glowCyan, [0.72, 0.90, 1.0], 4.4, 22.0, 3.6);
  addArchitecturalLight('hv_l_ring_e', 21.7, H - 0.18, 0.0, false, glowChampagne, [0.95, 0.92, 0.85], 4.4, 22.0, 3.6);

  // =========================================================================
  // 10. 4 LIVE MAP CCTV CAMERAS
  // =========================================================================
  b.addMapCctv({
    id: 'hv_cam_rotunda',
    label: 'CAM 01 · VAULT ROTUNDA',
    position: new Vector3(6.4, 5.8, 6.2),
    lookTarget: new Vector3(-1.0, 1.4, -7.0),
  });
  b.addMapCctv({
    id: 'hv_cam_alpha',
    label: 'CAM 02 · SERVER CORE ALPHA',
    position: new Vector3(-18.6, 4.6, -10.4),
    lookTarget: new Vector3(-14.2, 1.2, -16.8),
  });
  b.addMapCctv({
    id: 'hv_cam_bio',
    label: 'CAM 03 · BIOMETRIC OPS',
    position: new Vector3(18.6, 4.6, -18.6),
    lookTarget: new Vector3(12.6, 1.1, -13.0),
  });
  b.addMapCctv({
    id: 'hv_cam_omega',
    label: 'CAM 04 · SERVER CORE OMEGA',
    position: new Vector3(18.6, 4.6, 10.4),
    lookTarget: new Vector3(14.2, 1.2, 16.8),
  });

  // =========================================================================
  // 11. 8 NAMED ACOUSTIC ROOMS & CONNECTING PORTALS
  // =========================================================================
  const rooms: Array<Parameters<CqbMapBuilder['addRoom']>[0]> = [
    { id: 'hv_rotunda_1f', calloutName: 'VAULT ROTUNDA', floor: '1F', min: [-9.6, 0, -9.6], max: [9.6, 3.15, 9.8], surface: 'tile' },
    { id: 'hv_mezzanine_2f', calloutName: '2F MEZZANINE RING', floor: '2F', min: [-11.8, 3.15, -9.8], max: [11.8, H_ROT, 9.8], surface: 'metal' },
    { id: 'hv_server_alpha', calloutName: 'SERVER CORE ALPHA', floor: '1F', min: [-19.4, 0, -19.4], max: [-9.6, H, -9.6], surface: 'tile' },
    { id: 'hv_biometric_ops', calloutName: 'BIOMETRIC OPS', floor: '1F', min: [9.6, 0, -19.4], max: [19.4, H, -9.6], surface: 'tile' },
    { id: 'hv_exec_lounge', calloutName: 'EXECUTIVE LOUNGE', floor: '1F', min: [-19.4, 0, 9.6], max: [-9.6, H, 19.4], surface: 'carpet' },
    { id: 'hv_server_omega', calloutName: 'SERVER CORE OMEGA', floor: '1F', min: [9.6, 0, 9.6], max: [19.4, H, 19.4], surface: 'tile' },
    { id: 'hv_north_concourse', calloutName: 'NORTH VAULT CONCOURSE', floor: '1F', min: [-24.0, 0, -24.0], max: [24.0, H, 0.0], surface: 'tile' },
    { id: 'hv_south_concourse', calloutName: 'SOUTH ATRIUM CONCOURSE', floor: '1F', min: [-24.0, 0, 0.0], max: [24.0, H, 24.0], surface: 'tile' },
  ];
  for (const room of rooms) {
    b.addRoom(room);
  }

  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['hv_p_n_s_w', 'hv_north_concourse', 'hv_south_concourse', [-21.7, 1.6, 0.0]],
    ['hv_p_n_s_e', 'hv_north_concourse', 'hv_south_concourse', [21.7, 1.6, 0.0]],
    ['hv_p_n_s_cw', 'hv_north_concourse', 'hv_south_concourse', [-13.2, 1.6, 0.0]],
    ['hv_p_n_s_ce', 'hv_north_concourse', 'hv_south_concourse', [13.2, 1.6, 0.0]],
    ['hv_p_alpha_n', 'hv_server_alpha', 'hv_north_concourse', [-14.7, 1.6, -19.4]],
    ['hv_p_alpha_w', 'hv_server_alpha', 'hv_north_concourse', [-19.4, 1.6, -14.5]],
    ['hv_p_alpha_e', 'hv_server_alpha', 'hv_north_concourse', [-9.6, 1.6, -13.2]],
    ['hv_p_alpha_s', 'hv_server_alpha', 'hv_north_concourse', [-13.4, 1.6, -9.6]],
    ['hv_p_bio_n', 'hv_biometric_ops', 'hv_north_concourse', [14.5, 1.6, -19.4]],
    ['hv_p_bio_e', 'hv_biometric_ops', 'hv_north_concourse', [19.4, 1.6, -14.5]],
    ['hv_p_bio_w', 'hv_biometric_ops', 'hv_north_concourse', [9.6, 1.6, -13.9]],
    ['hv_p_bio_s', 'hv_biometric_ops', 'hv_north_concourse', [14.1, 1.6, -9.6]],
    ['hv_p_lounge_s', 'hv_exec_lounge', 'hv_south_concourse', [-14.5, 1.6, 19.4]],
    ['hv_p_lounge_w', 'hv_exec_lounge', 'hv_south_concourse', [-19.4, 1.6, 14.5]],
    ['hv_p_lounge_e', 'hv_exec_lounge', 'hv_south_concourse', [-9.6, 1.6, 14.4]],
    ['hv_p_lounge_n', 'hv_exec_lounge', 'hv_south_concourse', [-14.1, 1.6, 9.6]],
    ['hv_p_omega_s', 'hv_server_omega', 'hv_south_concourse', [14.7, 1.6, 19.4]],
    ['hv_p_omega_e', 'hv_server_omega', 'hv_south_concourse', [19.4, 1.6, 14.5]],
    ['hv_p_omega_w', 'hv_server_omega', 'hv_south_concourse', [9.6, 1.6, 13.2]],
    ['hv_p_omega_n', 'hv_server_omega', 'hv_south_concourse', [13.4, 1.6, 9.6]],
    ['hv_p_rot_n_w', 'hv_north_concourse', 'hv_rotunda_1f', [-5.0, 1.6, -7.6]],
    ['hv_p_rot_n_e', 'hv_north_concourse', 'hv_rotunda_1f', [5.4, 1.6, -7.6]],
    ['hv_p_rot_s', 'hv_south_concourse', 'hv_rotunda_1f', [0.0, 1.6, 9.8]],
    ['hv_p_rot_w', 'hv_north_concourse', 'hv_rotunda_1f', [-9.6, 1.6, -5.2]],
    ['hv_p_rot_e', 'hv_south_concourse', 'hv_rotunda_1f', [9.6, 1.6, 5.2]],
    ['hv_p_rot_mez', 'hv_rotunda_1f', 'hv_mezzanine_2f', [0.0, MEZ_Y, 0.0]],
  ];
  for (const [id, roomA, roomB, position] of openPortals) {
    b.addPortal({ id, roomA, roomB, position, kind: 'open', openness: 1.0 });
  }

  // =========================================================================
  // 12. 16 VERIFIED SPAWNS (8 ATK + 8 DEF, y = 0.05, >= 2.1m CLEAR!) + DRONES + 24 WAYPOINTS
  // =========================================================================
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'hv_sp_atk_nw_ring', label: 'WEST RING NORTH', team: 'attacker', position: new Vector3(-21.7, 0.05, -14.5), yawRad: Math.PI },
    { id: 'hv_sp_atk_n_west', label: 'NORTH BAY WEST', team: 'attacker', position: new Vector3(-11.5, 0.05, -21.7), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_w_mid', label: 'WEST RING CENTER', team: 'attacker', position: new Vector3(-21.7, 0.05, 0.0), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_sw_corner', label: 'SOUTH-WEST CORNER', team: 'attacker', position: new Vector3(-21.7, 0.05, 21.7), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_sw_ring', label: 'WEST RING SOUTH', team: 'attacker', position: new Vector3(-21.7, 0.05, 14.5), yawRad: 0 },
    { id: 'hv_sp_atk_alpha', label: 'SERVER CORE ALPHA', team: 'attacker', position: new Vector3(-14.2, 0.05, -11.6), yawRad: Math.PI },
    { id: 'hv_sp_atk_w_corr_s', label: 'WEST CORRIDOR', team: 'attacker', position: new Vector3(-14.6, 0.05, 6.4), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_atk_n_foyer_w', label: 'NORTH VAULT FOYER', team: 'attacker', position: new Vector3(-5.6, 0.05, -14.4), yawRad: Math.PI },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'hv_sp_def_se_ring', label: 'EAST RING SOUTH', team: 'defender', position: new Vector3(21.7, 0.05, 14.5), yawRad: 0 },
    { id: 'hv_sp_def_s_east', label: 'SOUTH RING EAST', team: 'defender', position: new Vector3(12.5, 0.05, 21.7), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_e_mid', label: 'EAST RING CENTER', team: 'defender', position: new Vector3(21.7, 0.05, 0.0), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_ne_corner', label: 'NORTH-EAST CORNER', team: 'defender', position: new Vector3(21.7, 0.05, -21.7), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_ne_ring', label: 'EAST RING NORTH', team: 'defender', position: new Vector3(21.7, 0.05, -14.5), yawRad: Math.PI },
    { id: 'hv_sp_def_omega', label: 'SERVER CORE OMEGA', team: 'defender', position: new Vector3(14.2, 0.05, 11.6), yawRad: 0 },
    { id: 'hv_sp_def_e_corr_n', label: 'EAST CORRIDOR', team: 'defender', position: new Vector3(14.6, 0.05, -6.4), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_def_s_foyer_e', label: 'SOUTH ATRIUM FOYER', team: 'defender', position: new Vector3(5.6, 0.05, 14.4), yawRad: 0 },
  ];
  for (const sp of attackerSpawns) {
    b.attackerSpawns.push(sp);
  }

  // 4 Recon Drone Spawns aligned cleanly outside the 4 wing HVAC Drone Vents
  b.droneSpawns.push(
    { pos: new Vector3(-18.0, 0.14, -21.2), yawRad: Math.PI },
    { pos: new Vector3(17.9, 0.14, -21.2), yawRad: Math.PI },
    { pos: new Vector3(-17.9, 0.14, 21.2), yawRad: 0 },
    { pos: new Vector3(18.0, 0.14, 21.2), yawRad: 0 },
  );

  // 1 Site Pair matching MAP_CATALOG.helios_vault.sitePairs[0] (`hv_core`)
  b.addSitePair(
    {
      id: 'hv_core',
      label: 'Vault Rotunda & Datacenter Loops',
      floorLabel: '1F',
      siteA: { callout: '1F · VAULT ROTUNDA', floor: '1F', center: new Vector3(-2.4, 0, -2.2), radiusM: 3.6 },
      siteB: { callout: '1F · VAULT ROTUNDA', floor: '1F', center: new Vector3(2.4, 0, 2.6), radiusM: 3.6 },
      defenderSpawns,
    },
    false,
  );

  // 24 Tactical Waypoints (18 on 1F continuous loops + 6 on 2F Mezzanine Ring — 100% collider-clear!)
  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    // 1F Outer Security Ring (11)
    ['hv_wp_ring_nw', '1F', 'roam', -21.7, 0, -14.5],
    ['hv_wp_ring_n_w', '1F', 'roam', -11.5, 0, -21.7],
    ['hv_wp_ring_n_c', '1F', 'roam', 0.0, 0, -20.5],
    ['hv_wp_ring_n_e', '1F', 'roam', 11.5, 0, -21.7],
    ['hv_wp_ring_ne', '1F', 'roam', 21.7, 0, -14.5],
    ['hv_wp_ring_e_mid', '1F', 'roam', 21.7, 0, 0.0],
    ['hv_wp_ring_se', '1F', 'roam', 21.7, 0, 14.5],
    ['hv_wp_ring_s_e', '1F', 'roam', 11.5, 0, 21.7],
    ['hv_wp_ring_s_w', '1F', 'roam', -11.5, 0, 21.7],
    ['hv_wp_ring_sw', '1F', 'roam', -21.7, 0, 14.5],
    ['hv_wp_ring_w_mid', '1F', 'roam', -21.7, 0, 0.0],
    // 1F 4 Datacenter Wings & Foyers (5)
    ['hv_wp_alpha_aisle', '1F', 'approach', -14.6, 0, -15.6],
    ['hv_wp_bio_ops', '1F', 'approach', 15.6, 0, -15.0],
    ['hv_wp_lounge', '1F', 'approach', -14.2, 0, 12.2],
    ['hv_wp_omega_aisle', '1F', 'approach', 14.6, 0, 15.6],
    ['hv_wp_foyer_n', '1F', 'approach', -5.2, 0, -13.0],
    // 1F Central Vault Rotunda (2)
    ['hv_wp_rotunda_c', '1F', 'anchor', 0.0, 0, -2.4],
    ['hv_wp_rotunda_s', '1F', 'anchor', 2.8, 0, 4.8],
    // 2F Continuous Mezzanine Ring Loop (6)
    ['hv_wp_mez_n', '2F', 'roam', 0.0, MEZ_Y, -7.7],
    ['hv_wp_mez_ne', '2F', 'roam', 8.2, MEZ_Y, -8.2],
    ['hv_wp_mez_e', '2F', 'roam', 8.2, MEZ_Y, 1.8],
    ['hv_wp_mez_s', '2F', 'anchor', 0.0, MEZ_Y, 7.8],
    ['hv_wp_mez_sw', '2F', 'roam', -8.2, MEZ_Y, 8.2],
    ['hv_wp_mez_w', '2F', 'roam', -8.2, MEZ_Y, -1.8],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(-1.3, 1.45, -7.1),
    initialSitePairIndex,
  });
}
