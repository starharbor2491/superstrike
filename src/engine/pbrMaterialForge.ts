import type { Scene } from '@babylonjs/core/scene';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector4 } from '@babylonjs/core/Maths/math.vector';

export type ForgeMaterialKind =
  | 'wet_concrete_floor'
  | 'formwork_concrete'
  | 'corrugated_steel'
  | 'brushed_metal_trim'
  | 'diamond_plate'
  | 'tactical_brick'
  | 'acoustic_ceiling'
  | 'hazard_stripe'
  | 'plywood_softwall';

export interface ForgedPbrBundle {
  material: PBRMaterial;
  textures: Texture[];
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

interface ForgedPixelCacheEntry {
  size: number;
  albedoData: Uint8Array;
  ormData: Uint8Array;
  normalData: Uint8Array;
}

const forgedPixelCache = new Map<string, ForgedPixelCacheEntry>();
const MAX_FORGED_CACHE = 96;

function tileableValueNoise(x: number, y: number, period: number, seed: number): number {
  const gx = x * period;
  const gy = y * period;
  const ix0 = Math.floor(gx);
  const iy0 = Math.floor(gy);
  const fx = gx - ix0;
  const fy = gy - iy0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const pow2 = (period & (period - 1)) === 0;
  const mask = period - 1;
  const x0 = pow2 ? ix0 & mask : ((ix0 % period) + period) % period;
  const y0 = pow2 ? iy0 & mask : ((iy0 % period) + period) % period;
  const x1 = pow2 ? (x0 + 1) & mask : (x0 + 1) % period;
  const y1 = pow2 ? (y0 + 1) & mask : (y0 + 1) % period;
  const v00 = hash2D(x0, y0, seed);
  const v10 = hash2D(x1, y0, seed);
  const v01 = hash2D(x0, y1, seed);
  const v11 = hash2D(x1, y1, seed);
  const top = v00 + (v10 - v00) * sx;
  const bot = v01 + (v11 - v01) * sx;
  return top + (bot - top) * sy;
}

function tileableFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += tileableValueNoise(u, v, period, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Generates a tileable tangent-space Sobel normal map + packed glTF-style
 * ORM (`R=AO, G=Roughness, B=Metallic`) + rich weathered sRGB albedo texture
 * directly in memory with zero external CDN dependencies.
 * Caches generated pixel buffers by parameter signature so boot & map swaps stay fast.
 */
export function forgeMultiChannelPbrMaterial(
  scene: Scene,
  name: string,
  kind: ForgeMaterialKind,
  options: {
    baseHex: string;
    accentHex?: string;
    seed?: number;
    size?: number;
    normalStrength?: number;
    roughnessScale?: number;
    metallicBase?: number;
    uvScale?: number;
  },
): ForgedPbrBundle {
  // Clamp procedural CPU forge to <= 256px (4x faster boot than 512px while staying sharp with 8x anisotropy & mipmaps!)
  const size = Math.min(256, Math.max(64, options.size ?? 256));
  const seed = options.seed ?? 17;
  const accentHex = options.accentHex ?? '#161a20';
  const [br, bg, bb] = hexToRgb(options.baseHex);
  const [ar, ag, ab] = hexToRgb(accentHex);
  const normalStrength = options.normalStrength ?? 2.6;
  const roughScale = options.roughnessScale ?? 1.0;
  const metalBase = options.metallicBase ?? 0.06;

  const cacheKey = `${kind}|${options.baseHex}|${accentHex}|${seed}|${size}|${normalStrength}|${roughScale}|${metalBase}`;
  const cached = forgedPixelCache.get(cacheKey);
  let albedoData: Uint8Array;
  let ormData: Uint8Array;
  let normalData: Uint8Array;

  if (cached) {
    albedoData = cached.albedoData;
    ormData = cached.ormData;
    normalData = cached.normalData;
  } else {
  albedoData = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  ormData = new Uint8Array(size * size * 4);

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const idx = py * size + px;
      const p4 = idx * 4;

      const fbmCoarse = tileableFbm(u, v, 4, 3, seed);
      const fbmFine = tileableFbm(u, v, 16, 3, seed + 101);
      const micro = hash2D(px, py, seed + 211);

      let r = br;
      let g = bg;
      let b = bb;
      let h = 0.5 + (fbmCoarse - 0.5) * 0.25 + (fbmFine - 0.5) * 0.14;
      let ao = 0.92;
      let rough = 0.78;
      let metal = metalBase;

      if (kind === 'wet_concrete_floor') {
        // Large poured concrete slabs with crisp recessed expansion joints + damp specular puddles
        const tileU = (u * 2) % 1;
        const tileV = (v * 2) % 1;
        const distJoint = Math.min(tileU, 1 - tileU, tileV, 1 - tileV);
        const jointMask = distJoint < 0.014 ? 1 - distJoint / 0.014 : 0;

        // Damp/scuffed sheen islands catch overhead fluorescent lights dramatically!
        const puddleField = tileableFbm(u, v, 3, 3, seed + 57);
        const wetness = Math.max(0, Math.min(1, (puddleField - 0.46) * 3.8));
        const grime = 0.80 + fbmCoarse * 0.30 - jointMask * 0.34 - wetness * 0.16;

        r = br * grime + (micro - 0.5) * 14;
        g = bg * grime + (micro - 0.5) * 14;
        b = bb * grime + (micro - 0.5) * 14;
        h = 0.58 + (fbmFine - 0.5) * 0.18 * (1 - wetness * 0.85) - jointMask * 0.55;
        ao = 0.96 - jointMask * 0.52 - (1 - fbmCoarse) * 0.12;
        rough = (0.84 - wetness * 0.56 + (fbmFine - 0.5) * 0.12) * roughScale;
        metal = 0.05 + wetness * 0.12;
      } else if (kind === 'formwork_concrete') {
        // Architectural poured concrete panels with subtle recessed tie-rod dimples, crisp panel seams & micro surface grain
        const panelU = (u * 2) % 1;
        const panelV = (v * 2) % 1;
        const seam = Math.min(panelU, 1 - panelU, panelV, 1 - panelV) < 0.010 ? 1 : 0;
        const tieDist = Math.hypot(panelU - 0.25, panelV - 0.5);
        const tieDist2 = Math.hypot(panelU - 0.75, panelV - 0.5);
        const tieHole = tieDist < 0.015 || tieDist2 < 0.015 ? 1 : 0;
        const streak = tileableFbm(u * 3.0, v * 0.6, 6, 2, seed + 89);

        const shade = 0.86 + fbmCoarse * 0.24 - seam * 0.22 - tieHole * 0.16 - (streak > 0.64 ? (streak - 0.64) * 0.28 : 0);
        r = br * shade + (micro - 0.5) * 14;
        g = bg * shade + (micro - 0.5) * 14;
        b = bb * shade + (micro - 0.5) * 14;
        h = 0.55 + (fbmFine - 0.5) * 0.20 - seam * 0.36 - tieHole * 0.30;
        ao = 0.95 - seam * 0.36 - tieHole * 0.26 - (1 - fbmCoarse) * 0.12;
        rough = (0.78 + (fbmCoarse - 0.5) * 0.22 + seam * 0.14) * roughScale;
        metal = 0.04;
      } else if (kind === 'corrugated_steel') {
        // Crisp trapezoidal vertical steel ribs with isotropic micro-scuffing (zero stretched blotches!)
        const ribPhase = (u * 16) % 1;
        const rib = ribPhase < 0.2 ? ribPhase / 0.2 : ribPhase < 0.5 ? 1 : ribPhase < 0.7 ? 1 - (ribPhase - 0.5) / 0.2 : 0;
        const isoWeather = tileableFbm(u * 3.0, v * 3.0, 10, 3, seed + 143);
        const ribEdge = Math.abs(rib - 0.5) > 0.42 ? 1 : 0;
        const wearMask = Math.min(0.45, ribEdge * Math.max(0, (isoWeather - 0.60) * 1.45));
        const grimeBand = 0.90 + (fbmCoarse - 0.5) * 0.14 + (isoWeather - 0.5) * 0.10;

        const panelShade = (0.74 + rib * 0.28) * grimeBand;
        r = br * panelShade * (1 - wearMask) + (152 + micro * 24) * wearMask;
        g = bg * panelShade * (1 - wearMask) + (158 + micro * 24) * wearMask;
        b = bb * panelShade * (1 - wearMask) + (166 + micro * 24) * wearMask;
        h = 0.20 + rib * 0.72 + (fbmFine - 0.5) * 0.05;
        ao = 0.62 + rib * 0.36;
        rough = (0.48 - wearMask * 0.20 + (1 - rib) * 0.14 + (fbmCoarse - 0.5) * 0.10) * roughScale;
        metal = Math.min(0.92, 0.38 + wearMask * 0.48);
      } else if (kind === 'brushed_metal_trim') {
        // Fine flat anisotropic brushed gunmetal steel (zero lumpy bubbles or crinkled foil!)
        const streak = tileableFbm(u * 2.0, v * 18.0, 12, 2, seed + 71);
        const fineGrain = hash2D(px, Math.floor(py * 0.25), seed + 79);
        const seam = (v < 0.035 || v > 0.965) ? 0.16 : 0;
        const shade = 0.88 + (streak - 0.5) * 0.12 + (fineGrain - 0.5) * 0.05 + seam;
        r = br * shade;
        g = bg * shade;
        b = bb * shade;
        h = 0.50 + (streak - 0.5) * 0.06 + (fineGrain - 0.5) * 0.03;
        ao = 0.92 - (v < 0.02 || v > 0.98 ? 0.14 : 0);
        rough = (0.54 + (1 - streak) * 0.14 - seam * 0.12) * roughScale;
        metal = Math.min(0.76, 0.58 + seam * 0.12);
      } else if (kind === 'diamond_plate') {
        // Fine industrial tread-plate steel (~4cm raised diamond lugs for realistic catwalks & stairs)
        const freq = 28;
        const gx = (u * freq) % 1;
        const gy = (v * freq) % 1;
        const alt = ((Math.floor(u * freq) + Math.floor(v * freq)) & 1) === 0;
        const dx = alt ? Math.abs(gx - gy) : Math.abs(gx + gy - 1);
        const dy = alt ? Math.abs(gx + gy - 1) : Math.abs(gx - gy);
        const tread = dx < 0.12 && dy < 0.42 ? 1 : 0;
        const shade = 0.78 + tread * 0.26 + (fbmCoarse - 0.5) * 0.14;
        r = br * shade;
        g = bg * shade;
        b = bb * shade;
        h = 0.42 + tread * 0.44 + (fbmFine - 0.5) * 0.06;
        ao = 0.78 + tread * 0.20;
        rough = (0.48 - tread * 0.16 + (fbmCoarse - 0.5) * 0.12) * roughScale;
        metal = 0.68 + tread * 0.18;
      } else if (kind === 'tactical_brick') {
        // Gritty weathered industrial dark brick with deeply recessed mortar joints
        const rows = 8;
        const cols = 4;
        const row = Math.floor(v * rows);
        const rowFrac = (v * rows) % 1;
        const shiftU = (u + (row & 1) * (0.5 / cols)) % 1;
        const col = Math.floor(shiftU * cols);
        const colFrac = (shiftU * cols) % 1;
        const mortar = rowFrac < 0.09 || colFrac < 0.055 ? 1 : 0;
        const brickTint = 0.80 + hash2D(col, row, seed + 19) * 0.36;
        const grime = 0.84 + fbmCoarse * 0.28;
        if (mortar) {
          r = ar * (0.75 + fbmFine * 0.35);
          g = ag * (0.75 + fbmFine * 0.35);
          b = ab * (0.75 + fbmFine * 0.35);
          h = 0.14 + fbmFine * 0.10;
          ao = 0.46;
          rough = 0.94;
          metal = 0.02;
        } else {
          r = br * brickTint * grime + (micro - 0.5) * 14;
          g = bg * brickTint * grime + (micro - 0.5) * 14;
          b = bb * brickTint * grime + (micro - 0.5) * 14;
          h = 0.74 + (fbmFine - 0.5) * 0.22;
          ao = 0.94 - (rowFrac < 0.16 ? 0.18 : 0);
          rough = (0.82 + (fbmCoarse - 0.5) * 0.16) * roughScale;
          metal = 0.03;
        }
      } else if (kind === 'acoustic_ceiling') {
        // Dark slatted industrial ceiling baffles with deep shadow troughs
        const slat = (u * 10) % 1;
        const bar = slat < 0.72 ? 1 : 0;
        const cross = (v * 3) % 1 < 0.06 ? 1 : 0;
        const shade = bar ? 0.86 + fbmCoarse * 0.18 : 0.34;
        r = (cross ? ar : br) * shade;
        g = (cross ? ag : bg) * shade;
        b = (cross ? ab : bb) * shade;
        h = bar || cross ? 0.78 : 0.18;
        ao = bar || cross ? 0.92 : 0.38;
        rough = 0.72 * roughScale;
        metal = cross ? 0.65 : 0.25;
      } else if (kind === 'hazard_stripe') {
        // Scratched diagonal industrial black/amber caution stripes
        const diag = ((u * 4 + v * 4) % 1) < 0.5;
        const scuff = fbmFine > 0.66 ? (fbmFine - 0.66) * 1.4 : 0;
        const baseR = diag ? br : ar;
        const baseG = diag ? bg : ag;
        const baseB = diag ? bb : ab;
        const grime = 0.82 + fbmCoarse * 0.26 - scuff * 0.25;
        r = baseR * grime;
        g = baseG * grime;
        b = baseB * grime;
        h = 0.54 - scuff * 0.22 + (fbmFine - 0.5) * 0.12;
        ao = 0.90;
        rough = (0.48 + scuff * 0.38) * roughScale;
        metal = 0.18 + scuff * 0.35;
      } else {
        // plywood_softwall: rich warm tactical timber/OSB breach panel with framed cleats & grain
        const grain = tileableFbm(u * 6.0, v * 0.7, 6, 3, seed + 41);
        const plank = Math.floor(u * 4);
        const plankFrac = (u * 4) % 1;
        const seam = plankFrac < 0.024 ? 1 : 0;
        const tint = 0.86 + hash2D(plank, 3, seed) * 0.24;
        const shade = tint * (0.82 + grain * 0.34) - seam * 0.32;
        r = br * shade;
        g = bg * shade;
        b = bb * shade;
        h = 0.62 + (grain - 0.5) * 0.24 - seam * 0.45;
        ao = 0.94 - seam * 0.48;
        rough = (0.72 + (1 - grain) * 0.18) * roughScale;
        metal = 0.04;
      }

      albedoData[p4] = clampByte(r);
      albedoData[p4 + 1] = clampByte(g);
      albedoData[p4 + 2] = clampByte(b);
      albedoData[p4 + 3] = 255;

      height[idx] = h;

      ormData[p4] = clampByte(ao * 255);
      ormData[p4 + 1] = clampByte(Math.max(0.14, Math.min(0.98, rough)) * 255);
      ormData[p4 + 2] = clampByte(Math.max(0.0, Math.min(0.98, metal)) * 255);
      ormData[p4 + 3] = 255;
    }
  }

  // Sobel 3x3 tangent-space normal map computed cleanly from tileable heightfield
  normalData = new Uint8Array(size * size * 4);
  const sampleH = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const tl = sampleH(px - 1, py - 1);
      const tc = sampleH(px, py - 1);
      const tr = sampleH(px + 1, py - 1);
      const ml = sampleH(px - 1, py);
      const mr = sampleH(px + 1, py);
      const bl = sampleH(px - 1, py + 1);
      const bc = sampleH(px, py + 1);
      const brH = sampleH(px + 1, py + 1);

      const dX = (tr + 2 * mr + brH) - (tl + 2 * ml + bl);
      const dY = (bl + 2 * bc + brH) - (tl + 2 * tc + tr);
      let nx = -dX * normalStrength;
      let ny = -dY * normalStrength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const p4 = (py * size + px) * 4;
      normalData[p4] = clampByte((nx * 0.5 + 0.5) * 255);
      normalData[p4 + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      normalData[p4 + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      normalData[p4 + 3] = 255;
    }
  }
    if (forgedPixelCache.size >= MAX_FORGED_CACHE) {
      const oldestKey = forgedPixelCache.keys().next().value;
      if (oldestKey !== undefined) forgedPixelCache.delete(oldestKey);
    }
    forgedPixelCache.set(cacheKey, { size, albedoData, ormData, normalData });
  }

  const albedoTex = new RawTexture(
    albedoData,
    size,
    size,
    Constants.TEXTUREFORMAT_RGBA,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
    Constants.TEXTURETYPE_UNSIGNED_BYTE,
  );
  albedoTex.name = `${name}_albedo`;
  albedoTex.wrapU = Texture.WRAP_ADDRESSMODE;
  albedoTex.wrapV = Texture.WRAP_ADDRESSMODE;
  albedoTex.anisotropicFilteringLevel = 8;

  const normalTex = new RawTexture(
    normalData,
    size,
    size,
    Constants.TEXTUREFORMAT_RGBA,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
    Constants.TEXTURETYPE_UNSIGNED_BYTE,
  );
  normalTex.name = `${name}_normal`;
  normalTex.wrapU = Texture.WRAP_ADDRESSMODE;
  normalTex.wrapV = Texture.WRAP_ADDRESSMODE;
  normalTex.anisotropicFilteringLevel = 8;
  normalTex.gammaSpace = false;

  const ormTex = new RawTexture(
    ormData,
    size,
    size,
    Constants.TEXTUREFORMAT_RGBA,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
    Constants.TEXTURETYPE_UNSIGNED_BYTE,
  );
  ormTex.name = `${name}_orm`;
  ormTex.wrapU = Texture.WRAP_ADDRESSMODE;
  ormTex.wrapV = Texture.WRAP_ADDRESSMODE;
  ormTex.anisotropicFilteringLevel = 8;
  ormTex.gammaSpace = false;

  const uvScale = options.uvScale ?? 1.0;
  if (uvScale !== 1.0) {
    albedoTex.uScale = uvScale;
    albedoTex.vScale = uvScale;
    normalTex.uScale = uvScale;
    normalTex.vScale = uvScale;
    ormTex.uScale = uvScale;
    ormTex.vScale = uvScale;
  }

  const mat = new PBRMaterial(`${name}_pbr`, scene);
  mat.albedoTexture = albedoTex;
  mat.bumpTexture = normalTex;
  mat.bumpTexture.level = 0.95;
  mat.metallicTexture = ormTex;
  mat.useRoughnessFromMetallicTextureAlpha = false;
  mat.useRoughnessFromMetallicTextureGreen = true;
  mat.useMetallnessFromMetallicTextureBlue = true;
  mat.useAmbientOcclusionFromMetallicTextureRed = true;
  mat.ambientTexture = ormTex;
  mat.ambientTextureStrength = 0.72;
  mat.roughness = 1.0;
  mat.metallic = 1.0;
  mat.environmentIntensity = 0.85;
  mat.usePhysicalLightFalloff = false;

  return {
    material: mat,
    textures: [albedoTex, normalTex, ormTex],
  };
}

/**
 * Creates a crisp painted industrial sector sign / directional stencil decal material
 * (e.g. "SECTOR A // CRYO", "LOOP ->", "CATWALK ^") mounted directly on maze walls
 * for zero-HUD environmental wayfinding.
 */
export function createWallStencilSignMaterial(
  scene: Scene,
  name: string,
  title: string,
  subtitle: string,
  accentHex: string,
  emissive = false,
): { material: PBRMaterial; texture: DynamicTexture } {
  const tex = new DynamicTexture(`${name}_tex`, { width: 512, height: 192 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = '#12161c';
  ctx.fillRect(0, 0, 512, 192);

  // Weathered subtle border & metallic rivets (top & bottom horizontal rule — NEVER left stripe!)
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillRect(0, 178, 512, 14);

  // Subtle grime flecks
  for (let i = 0; i < 160; i++) {
    const gx = ((i * 73) % 500) + 6;
    const gy = ((i * 41) % 160) + 16;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(gx, gy, 10, 4);
  }

  const maxTextW = 464;
  const fitFont = (text: string, weight: number, startPx: number, minPx: number, family: string): string => {
    let px = startPx;
    ctx.font = `${weight} ${px}px ${family}`;
    while (px > minPx && ctx.measureText(text).width > maxTextW) {
      px -= 2;
      ctx.font = `${weight} ${px}px ${family}`;
    }
    return ctx.font;
  };

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#eef3f9';
  fitFont(title, 900, 56, 26, '"Arial Narrow", "Roboto Condensed", Impact, sans-serif');
  ctx.fillText(title, 256, 80, maxTextW);

  ctx.fillStyle = accentHex;
  fitFont(subtitle, 700, 26, 15, '"Arial Narrow", "Roboto Condensed", sans-serif');
  ctx.fillText(subtitle, 256, 138, maxTextW);

  tex.update(false);

  const mat = new PBRMaterial(`${name}_mat`, scene);
  mat.albedoTexture = tex;
  mat.roughness = 0.45;
  mat.metallic = 0.25;
  mat.usePhysicalLightFalloff = false;
  if (emissive) {
    mat.emissiveTexture = tex;
    mat.emissiveColor = new Color3(1.15, 1.15, 1.15);
  }
  return { material: mat, texture: tex };
}

/**
 * Right-handed Babylon.js `MeshBuilder.CreateBox` flips Face 1 (`-Z`) UVs 180° relative to Face 0 (`+Z`).
 * Pass this `faceUV` array so BOTH front (`+Z`) and back (`-Z`) faces of every stencil sign read upright
 * left-to-right at any `yawRad`, while the 4 thin edges sample clean dark matte frame steel.
 */
export function createWallStencilSignFaceUV(): Vector4[] {
  const edge = new Vector4(0, 0, 0.04, 0.04);
  return [
    new Vector4(0, 0, 1, 1), // +Z upright left-to-right
    new Vector4(1, 1, 0, 0), // -Z upright left-to-right (undoes Babylon's 180° Face 1 flip)
    edge,
    edge,
    edge,
    edge,
  ];
}
