import type { Scene } from '@babylonjs/core/scene';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector4 } from '@babylonjs/core/Maths/math.vector';
import {
  SuperstrikeWorldSurfacePlugin,
  type WorldSurfacePluginOptions,
} from './worldSurfacePlugin';

export type ForgeMaterialKind =
  | 'wet_concrete_floor'
  | 'formwork_concrete'
  | 'corrugated_steel'
  | 'brushed_metal_trim'
  | 'diamond_plate'
  | 'tactical_brick'
  | 'acoustic_ceiling'
  | 'hazard_stripe'
  | 'plywood_softwall'
  | 'marble_veined'
  | 'kasbah_sandstone'
  | 'terracotta_brick'
  | 'wood_timber_slat'
  | 'painted_steel_panel'
  | 'vent_louver_grate';

export interface ForgedPbrBundle {
  material: PBRMaterial;
  textures: Texture[];
}

export function isSharedCachedResource(res: unknown): boolean {
  return (res as { metadata?: { sharedForgedCache?: boolean } } | null)?.metadata?.sharedForgedCache === true;
}

function tagSharedCachedResource(res: { metadata?: unknown }): void {
  const existing =
    res.metadata && typeof res.metadata === 'object'
      ? (res.metadata as Record<string, unknown>)
      : {};
  res.metadata = { ...existing, sharedForgedCache: true };
}

interface SceneForgedGpuCache {
  materials: Map<string, ForgedPbrBundle>;
  textures: Map<string, [RawTexture, RawTexture, RawTexture]>;
  neutralOrmTex?: RawTexture;
}

const sceneForgedGpuCache = new WeakMap<Scene, SceneForgedGpuCache>();

/**
 * Returns a cached 1x1 linear RGBA(255,255,255,255) ORM texture so custom camo materials
 * keep #define REFLECTIVITY invariant (0 runtime shader recompiles when switching finishes!).
 */
export function getNeutralOrmTexture(scene: Scene): RawTexture {
  const cache = getSceneForgedGpuCache(scene);
  if (cache.neutralOrmTex) {
    return cache.neutralOrmTex;
  }
  const tex = RawTexture.CreateRGBATexture(
    new Uint8Array([255, 255, 255, 255]),
    1,
    1,
    scene,
    false,
    false,
    Texture.NEAREST_SAMPLINGMODE,
    Constants.TEXTURETYPE_UNSIGNED_BYTE,
  );
  tex.name = 'shared_neutral_orm_1x1';
  tex.gammaSpace = false;
  tagSharedCachedResource(tex);
  tex.onDisposeObservable.addOnce(() => {
    if (cache.neutralOrmTex === tex) cache.neutralOrmTex = undefined;
  });
  cache.neutralOrmTex = tex;
  return tex;
}

function getSceneForgedGpuCache(scene: Scene): SceneForgedGpuCache {
  let cache = sceneForgedGpuCache.get(scene);
  if (!cache) {
    cache = {
      materials: new Map(),
      textures: new Map(),
    };
    sceneForgedGpuCache.set(scene, cache);
    scene.onDisposeObservable.addOnce(() => {
      sceneForgedGpuCache.delete(scene);
    });
  }
  return cache;
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) * (1 / 4294967295);
}

interface ForgedPixelCacheEntry {
  size: number;
  albedoData: Uint8Array;
  ormData: Uint8Array;
  normalData: Uint8Array;
}

const forgedPixelCache = new Map<string, ForgedPixelCacheEntry>();
const MAX_FORGED_CACHE = 96;

/** Fast hoisted-row bitmask value noise for power-of-2 periods (zero modulo, zero branch). */
function valueNoisePow2Row(
  x: number,
  period: number,
  mask: number,
  y0: number,
  y1: number,
  sy: number,
  seed: number,
): number {
  const gx = x * period;
  const ix0 = gx | 0;
  const fx = gx - ix0;
  const sx = fx * fx * (3 - 2 * fx);
  const x0 = ix0 & mask;
  const x1 = (x0 + 1) & mask;
  const v00 = hash2D(x0, y0, seed);
  const v10 = hash2D(x1, y0, seed);
  const v01 = hash2D(x0, y1, seed);
  const v11 = hash2D(x1, y1, seed);
  const top = v00 + (v10 - v00) * sx;
  const bot = v01 + (v11 - v01) * sx;
  return top + (bot - top) * sy;
}

/** Fast general-period value noise for non-negative tileable coordinates (u >= 0, v >= 0). */
function tileableValueNoiseGeneral(x: number, y: number, period: number, seed: number): number {
  const gx = x * period;
  const gy = y * period;
  const ix0 = gx | 0;
  const iy0 = gy | 0;
  const fx = gx - ix0;
  const fy = gy - iy0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ix0 % period;
  const y0 = iy0 % period;
  const x1 = x0 + 1 === period ? 0 : x0 + 1;
  const y1 = y0 + 1 === period ? 0 : y0 + 1;
  const v00 = hash2D(x0, y0, seed);
  const v10 = hash2D(x1, y0, seed);
  const v01 = hash2D(x0, y1, seed);
  const v11 = hash2D(x1, y1, seed);
  const top = v00 + (v10 - v00) * sx;
  const bot = v01 + (v11 - v01) * sx;
  return top + (bot - top) * sy;
}

function tileableFbmGeneral(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += tileableValueNoiseGeneral(u, v, period, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0;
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
 * Caches GPU PBRMaterials & RawTextures per Scene (and pixel buffers globally)
 * so boot & map swaps stay near-instant with zero redundant `texImage2D` uploads.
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
    /** Attach SuperstrikeWorldSurfacePlugin (macro anti-tiling, crevice AO, wet puddles, mist). Set false to opt out. */
    worldSurface?: WorldSurfacePluginOptions | false;
  },
): ForgedPbrBundle {
  // Clamp procedural CPU forge resolution to <= 128px (4x faster CPU forge + 4x smaller GPU upload,
  // crisp under 8x anisotropic filtering, trilinear mipmaps, and Sobel tangent-space normals!).
  const size = Math.min(128, Math.max(64, Math.round((options.size ?? 256) * 0.5)));
  const seed = options.seed ?? 17;
  const accentHex = options.accentHex ?? '#161a20';
  const normalStrength = options.normalStrength ?? 2.6;
  const roughScale = options.roughnessScale ?? 1.0;
  const metalBase = options.metallicBase ?? 0.06;
  const uvScale = options.uvScale ?? 1.0;
  const wsKey =
    options.worldSurface === false
      ? 'nows'
      : options.worldSurface
        ? `ws:${options.worldSurface.macroBreakup ?? 0.65}:${options.worldSurface.creviceGrime ?? 0.55}:${options.worldSurface.wetPuddles ?? 0}:${options.worldSurface.topDust ?? 0.25}:${options.worldSurface.aerialMist === false ? 0 : 1}`
        : 'nows';

  const cacheKey = `${kind}|${options.baseHex}|${accentHex}|${seed}|${size}|${normalStrength}|${roughScale}|${metalBase}`;
  const texCacheKey = `${cacheKey}|${uvScale}`;
  const matCacheKey = `${name}|${texCacheKey}|${wsKey}`;

  const gpuCache = getSceneForgedGpuCache(scene);
  const cachedMatBundle = gpuCache.materials.get(matCacheKey);
  if (cachedMatBundle) {
    return cachedMatBundle;
  }

  let gpuTextures = gpuCache.textures.get(texCacheKey);
  if (!gpuTextures) {
    const cachedPixels = forgedPixelCache.get(cacheKey);
    let albedoData: Uint8Array;
    let ormData: Uint8Array;
    let normalData: Uint8Array;

    if (cachedPixels) {
      albedoData = cachedPixels.albedoData;
      ormData = cachedPixels.ormData;
      normalData = cachedPixels.normalData;
    } else {
      const [br, bg, bb] = hexToRgb(options.baseHex);
      const [ar, ag, ab] = hexToRgb(accentHex);

      albedoData = new Uint8Array(size * size * 4);
      const height = new Float32Array(size * size);
      ormData = new Uint8Array(size * size * 4);

      const invSize = 1 / size;
      const seedC0 = seed;
      const seedC1 = seed + 31;
      const seedC2 = seed + 62;
      const seedF0 = seed + 101;
      const seedF1 = seed + 132;
      const seedF2 = seed + 163;
      const seedMicro = seed + 211;
      const invFbm3 = 1 / 0.875;

      for (let py = 0; py < size; py++) {
        const v = py * invSize;
        const rowOffset = py * size;

        // Hoist all v-dependent power-of-2 octave parameters for fbmCoarse (4, 8, 16) & fbmFine (16, 32, 64)
        const gy4 = v * 4;
        const y0_4 = gy4 | 0;
        const fy4 = gy4 - y0_4;
        const sy4 = fy4 * fy4 * (3 - 2 * fy4);
        const y1_4 = (y0_4 + 1) & 3;

        const gy8 = v * 8;
        const y0_8 = gy8 | 0;
        const fy8 = gy8 - y0_8;
        const sy8 = fy8 * fy8 * (3 - 2 * fy8);
        const y1_8 = (y0_8 + 1) & 7;

        const gy16 = v * 16;
        const y0_16 = gy16 | 0;
        const fy16 = gy16 - y0_16;
        const sy16 = fy16 * fy16 * (3 - 2 * fy16);
        const y1_16 = (y0_16 + 1) & 15;

        const gy32 = v * 32;
        const y0_32 = gy32 | 0;
        const fy32 = gy32 - y0_32;
        const sy32 = fy32 * fy32 * (3 - 2 * fy32);
        const y1_32 = (y0_32 + 1) & 31;

        const gy64 = v * 64;
        const y0_64 = gy64 | 0;
        const fy64 = gy64 - y0_64;
        const sy64 = fy64 * fy64 * (3 - 2 * fy64);
        const y1_64 = (y0_64 + 1) & 63;

        // Hoist kind-specific row invariants
        const tileV = (v * 2) % 1;
        const distJointV = tileV < 1 - tileV ? tileV : 1 - tileV;
        const brushedSeam = v < 0.035 || v > 0.965 ? 0.16 : 0;
        const brushedAoEdge = v < 0.02 || v > 0.98 ? 0.14 : 0;
        const pyQuarter = (py * 0.25) | 0;
        const dpGy = (v * 12) % 1;
        const dpFloorV = (v * 12) | 0;
        const brickRow = (v * 8) | 0;
        const brickRowFrac = (v * 8) % 1;
        const brickRowShift = (brickRow & 1) * 0.125;
        const brickRowMortar = brickRowFrac < 0.09;
        const brickRowAo = brickRowFrac < 0.16 ? 0.18 : 0;
        const ceilCross = (v * 3) % 1 < 0.06 ? 1 : 0;

        for (let px = 0; px < size; px++) {
          const u = px * invSize;
          const idx = rowOffset + px;
          const p4 = idx * 4;

          const fbmCoarse =
            (valueNoisePow2Row(u, 4, 3, y0_4, y1_4, sy4, seedC0) * 0.5 +
              valueNoisePow2Row(u, 8, 7, y0_8, y1_8, sy8, seedC1) * 0.25 +
              valueNoisePow2Row(u, 16, 15, y0_16, y1_16, sy16, seedC2) * 0.125) *
            invFbm3;
          const fbmFine =
            (valueNoisePow2Row(u, 16, 15, y0_16, y1_16, sy16, seedF0) * 0.5 +
              valueNoisePow2Row(u, 32, 31, y0_32, y1_32, sy32, seedF1) * 0.25 +
              valueNoisePow2Row(u, 64, 63, y0_64, y1_64, sy64, seedF2) * 0.125) *
            invFbm3;
          const micro = hash2D(px, py, seedMicro);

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
            const distJointU = tileU < 1 - tileU ? tileU : 1 - tileU;
            const distJoint = distJointU < distJointV ? distJointU : distJointV;
            const jointMask = distJoint < 0.014 ? 1 - distJoint / 0.014 : 0;

            // Damp/scuffed sheen islands catch overhead fluorescent lights dramatically!
            const puddleField = tileableFbmGeneral(u, v, 3, 3, seed + 57);
            const wetness = Math.max(0, Math.min(1, (puddleField - 0.46) * 3.8));
            const grime = 0.80 + fbmCoarse * 0.30 - jointMask * 0.34 - wetness * 0.16;

            const microOff = (micro - 0.5) * 14;
            r = br * grime + microOff;
            g = bg * grime + microOff;
            b = bb * grime + microOff;
            h = 0.58 + (fbmFine - 0.5) * 0.18 * (1 - wetness * 0.85) - jointMask * 0.55;
            ao = 0.96 - jointMask * 0.52 - (1 - fbmCoarse) * 0.12;
            rough = (0.84 - wetness * 0.56 + (fbmFine - 0.5) * 0.12) * roughScale;
            metal = 0.05 + wetness * 0.12;
          } else if (kind === 'formwork_concrete') {
            // Architectural poured concrete panels with subtle recessed tie-rod dimples, crisp panel seams & micro surface grain
            const panelU = (u * 2) % 1;
            const distPanelU = panelU < 1 - panelU ? panelU : 1 - panelU;
            const seam = (distPanelU < distJointV ? distPanelU : distJointV) < 0.010 ? 1 : 0;
            const dv = tileV - 0.5;
            const du1 = panelU - 0.25;
            const du2 = panelU - 0.75;
            const tieHole = du1 * du1 + dv * dv < 0.000225 || du2 * du2 + dv * dv < 0.000225 ? 1 : 0;
            const streak = tileableFbmGeneral(u * 3.0, v * 0.6, 6, 2, seed + 89);

            const shade =
              0.86 +
              fbmCoarse * 0.24 -
              seam * 0.22 -
              tieHole * 0.16 -
              (streak > 0.64 ? (streak - 0.64) * 0.28 : 0);
            const microOff = (micro - 0.5) * 14;
            r = br * shade + microOff;
            g = bg * shade + microOff;
            b = bb * shade + microOff;
            h = 0.55 + (fbmFine - 0.5) * 0.20 - seam * 0.36 - tieHole * 0.30;
            ao = 0.95 - seam * 0.36 - tieHole * 0.26 - (1 - fbmCoarse) * 0.12;
            rough = (0.78 + (fbmCoarse - 0.5) * 0.22 + seam * 0.14) * roughScale;
            metal = 0.04;
          } else if (kind === 'corrugated_steel') {
            // Crisp trapezoidal vertical steel ribs with isotropic micro-scuffing (zero stretched blotches!)
            const ribPhase = (u * 16) % 1;
            const rib =
              ribPhase < 0.2
                ? ribPhase * 5
                : ribPhase < 0.5
                  ? 1
                  : ribPhase < 0.7
                    ? 1 - (ribPhase - 0.5) * 5
                    : 0;
            const isoWeather = tileableFbmGeneral(u * 3.0, v * 3.0, 10, 3, seed + 143);
            const ribEdge = Math.abs(rib - 0.5) > 0.42 ? 1 : 0;
            const wearMask = Math.min(0.45, ribEdge * Math.max(0, (isoWeather - 0.60) * 1.45));
            const grimeBand = 0.90 + (fbmCoarse - 0.5) * 0.14 + (isoWeather - 0.5) * 0.10;

            const panelShade = (0.74 + rib * 0.28) * grimeBand;
            const invWear = 1 - wearMask;
            const wearBright = micro * 24;
            r = br * panelShade * invWear + (152 + wearBright) * wearMask;
            g = bg * panelShade * invWear + (158 + wearBright) * wearMask;
            b = bb * panelShade * invWear + (166 + wearBright) * wearMask;
            h = 0.20 + rib * 0.72 + (fbmFine - 0.5) * 0.05;
            ao = 0.62 + rib * 0.36;
            rough = (0.48 - wearMask * 0.20 + (1 - rib) * 0.14 + (fbmCoarse - 0.5) * 0.10) * roughScale;
            metal = Math.min(0.92, 0.38 + wearMask * 0.48);
          } else if (kind === 'brushed_metal_trim') {
            // Fine flat anisotropic brushed gunmetal steel (zero lumpy bubbles or crinkled foil!)
            const streak = tileableFbmGeneral(u * 2.0, v * 18.0, 12, 2, seed + 71);
            const fineGrain = hash2D(px, pyQuarter, seed + 79);
            const shade = 0.88 + (streak - 0.5) * 0.12 + (fineGrain - 0.5) * 0.05 + brushedSeam;
            r = br * shade;
            g = bg * shade;
            b = bb * shade;
            h = 0.50 + (streak - 0.5) * 0.06 + (fineGrain - 0.5) * 0.03;
            ao = 0.92 - brushedAoEdge;
            rough = (0.54 + (1 - streak) * 0.14 - brushedSeam * 0.12) * roughScale;
            metal = Math.min(0.76, 0.58 + brushedSeam * 0.12);
          } else if (kind === 'diamond_plate') {
            // Smooth anti-aliased industrial tread-plate steel (12x frequency stays well below 128px Nyquist limit!)
            const gx = (u * 12) % 1;
            const alt = ((((u * 12) | 0) + dpFloorV) & 1) === 0;
            const dx = alt ? Math.abs(gx - dpGy) : Math.abs(gx + dpGy - 1);
            const dy = alt ? Math.abs(gx + dpGy - 1) : Math.abs(gx - dpGy);
            const tx = Math.max(0, 1 - dx / 0.22);
            const ty = Math.max(0, 1 - dy / 0.42);
            const tread = tx * ty;
            const shade = 0.80 + tread * 0.20 + (fbmCoarse - 0.5) * 0.14;
            r = br * shade;
            g = bg * shade;
            b = bb * shade;
            h = 0.46 + tread * 0.22 + (fbmFine - 0.5) * 0.05;
            ao = 0.84 + tread * 0.14;
            rough = (0.52 - tread * 0.12 + (fbmCoarse - 0.5) * 0.10) * roughScale;
            metal = 0.64 + tread * 0.16;
          } else if (kind === 'tactical_brick') {
            // Gritty weathered industrial dark brick with deeply recessed mortar joints
            const shiftU = (u + brickRowShift) % 1;
            const col = (shiftU * 4) | 0;
            const colFrac = (shiftU * 4) % 1;
            if (brickRowMortar || colFrac < 0.055) {
              const mShade = 0.75 + fbmFine * 0.35;
              r = ar * mShade;
              g = ag * mShade;
              b = ab * mShade;
              h = 0.14 + fbmFine * 0.10;
              ao = 0.46;
              rough = 0.94;
              metal = 0.02;
            } else {
              const brickTint = 0.80 + hash2D(col, brickRow, seed + 19) * 0.36;
              const grime = 0.84 + fbmCoarse * 0.28;
              const mult = brickTint * grime;
              const microOff = (micro - 0.5) * 14;
              r = br * mult + microOff;
              g = bg * mult + microOff;
              b = bb * mult + microOff;
              h = 0.74 + (fbmFine - 0.5) * 0.22;
              ao = 0.94 - brickRowAo;
              rough = (0.82 + (fbmCoarse - 0.5) * 0.16) * roughScale;
              metal = 0.03;
            }
          } else if (kind === 'acoustic_ceiling') {
            // Dark slatted industrial ceiling baffles with deep shadow troughs
            const bar = (u * 10) % 1 < 0.72 ? 1 : 0;
            const shade = bar ? 0.86 + fbmCoarse * 0.18 : 0.34;
            r = (ceilCross ? ar : br) * shade;
            g = (ceilCross ? ag : bg) * shade;
            b = (ceilCross ? ab : bb) * shade;
            h = bar || ceilCross ? 0.78 : 0.18;
            ao = bar || ceilCross ? 0.92 : 0.38;
            rough = 0.72 * roughScale;
            metal = ceilCross ? 0.65 : 0.25;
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
          } else if (kind === 'marble_veined') {
            // Polished architectural marble / slate tiles with organic veining & subtle recessed grout
            const tx = (u * 2) % 1;
            const ty = (v * 2) % 1;
            const grout = tx < 0.018 || ty < 0.018 ? 1 : 0;
            const veinWarp = Math.sin((u * 6.2831 + fbmCoarse * 4.2) * 2.0 + v * 3.1415);
            const vein = Math.pow(Math.max(0, 1.0 - Math.abs(veinWarp)), 6.0);
            const tileId = (((u * 2) | 0) + ((v * 2) | 0) * 3) & 7;
            const tileVar = 0.94 + hash2D(tileId, 9, seed) * 0.12;
            const mixVein = vein * 0.42;
            r = (br * (1 - mixVein) + ar * mixVein) * tileVar * (1 - grout * 0.35);
            g = (bg * (1 - mixVein) + ag * mixVein) * tileVar * (1 - grout * 0.35);
            b = (bb * (1 - mixVein) + ab * mixVein) * tileVar * (1 - grout * 0.35);
            h = 0.72 - grout * 0.55 - vein * 0.06 + (fbmFine - 0.5) * 0.06;
            ao = 0.96 - grout * 0.46;
            rough = (0.20 + vein * 0.14 + grout * 0.52 + (fbmFine - 0.5) * 0.08) * roughScale;
            metal = metalBase;
          } else if (kind === 'kasbah_sandstone') {
            // Weathered limestone / plaster masonry blocks with porous pitting & warm mortar seams
            const row = (v * 5) | 0;
            const colOff = (row & 1) * 0.5;
            const bx = (u * 3 + colOff) % 1;
            const by = (v * 5) % 1;
            const mortar = bx < 0.032 || by < 0.045 ? 1 : 0;
            const blkShade = 0.88 + hash2D((u * 3 + colOff) | 0, row, seed) * 0.22;
            const pits = fbmFine < 0.32 ? (0.32 - fbmFine) * 1.4 : 0;
            const surf = blkShade * (0.86 + fbmCoarse * 0.26) - pits * 0.22;
            r = mortar ? ar * 0.92 : br * surf;
            g = mortar ? ag * 0.92 : bg * surf;
            b = mortar ? ab * 0.92 : bb * surf;
            h = mortar ? 0.24 : 0.68 + (fbmCoarse - 0.5) * 0.22 - pits * 0.35;
            ao = mortar ? 0.52 : 0.94 - pits * 0.28;
            rough = (0.82 + (1 - fbmFine) * 0.14 + mortar * 0.10) * roughScale;
            metal = 0.02;
          } else if (kind === 'terracotta_brick') {
            // Rich fired-clay Kasbah / industrial masonry with deep mortar crevices & inverted-AO soot
            const row = (v * 8) | 0;
            const offset = (row & 1) * 0.5;
            const bx = (u * 4 + offset) % 1;
            const by = (v * 8) % 1;
            const mortar = bx < 0.055 || by < 0.095 ? 1 : 0;
            const bid = hash2D((u * 4 + offset) | 0, row, seed);
            const warm = 0.80 + bid * 0.36;
            const soot = Math.max(0, 0.42 - fbmCoarse) * 0.55;
            r = mortar ? ar * (0.88 + fbmFine * 0.18) : br * warm * (1 - soot);
            g = mortar ? ag * (0.88 + fbmFine * 0.18) : bg * (0.76 + bid * 0.34) * (1 - soot);
            b = mortar ? ab * (0.88 + fbmFine * 0.18) : bb * (0.72 + bid * 0.30) * (1 - soot);
            h = mortar ? 0.18 : 0.70 + (fbmFine - 0.5) * 0.18;
            ao = mortar ? 0.44 : 0.95 - soot * 0.30;
            rough = (0.80 + (1 - fbmFine) * 0.16 + mortar * 0.12) * roughScale;
            metal = 0.03;
          } else if (kind === 'wood_timber_slat') {
            // Architectural acoustic walnut slats / Kasbah timber beams with recessed shadow reveals
            const slatCount = 6;
            const sx = (u * slatCount) % 1;
            const sid = (u * slatCount) | 0;
            const reveal = sx < 0.14 ? 1 : 0;
            const grain = tileableFbmGeneral(u * 2.0, v * 8.0, 6, 3, seed + 59);
            const tint = 0.84 + hash2D(sid, 11, seed) * 0.28;
            const shade = tint * (0.82 + grain * 0.30);
            r = reveal ? ar * 0.55 : br * shade;
            g = reveal ? ag * 0.55 : bg * shade;
            b = reveal ? ab * 0.55 : bb * shade;
            h = reveal ? 0.12 : 0.76 + (grain - 0.5) * 0.16;
            ao = reveal ? 0.34 : 0.96;
            rough = (reveal ? 0.88 : 0.52 + (1 - grain) * 0.24) * roughScale;
            metal = 0.04;
          } else if (kind === 'painted_steel_panel') {
            // TTK modular bolted steel cladding with recessed panel seams, corner rivets & worn metal edges
            const px2 = (u * 2) % 1;
            const py2 = (v * 2) % 1;
            const seam = px2 < 0.025 || py2 < 0.025 ? 1 : 0;
            const edgeDist = Math.min(Math.min(px2, 1 - px2), Math.min(py2, 1 - py2));
            const edgeWear = edgeDist < 0.065 && fbmFine > 0.54 ? 1 : 0;
            const rvx = Math.min(Math.abs(px2 - 0.08), Math.abs(px2 - 0.92));
            const rvy = Math.min(Math.abs(py2 - 0.08), Math.abs(py2 - 0.92));
            const rivet = rvx * rvx + rvy * rvy < 0.00055 ? 1 : 0;
            const smudge = 0.88 + fbmCoarse * 0.22;
            r = seam ? ar * 0.65 : edgeWear ? 172 : rivet ? 138 : br * smudge;
            g = seam ? ag * 0.65 : edgeWear ? 178 : rivet ? 142 : bg * smudge;
            b = seam ? ab * 0.65 : edgeWear ? 186 : rivet ? 148 : bb * smudge;
            h = seam ? 0.16 : rivet ? 0.92 : 0.64 + (fbmFine - 0.5) * 0.08;
            ao = seam ? 0.42 : rivet ? 0.80 : 0.94;
            rough = (edgeWear ? 0.26 : seam ? 0.82 : 0.46 + (1 - fbmFine) * 0.22) * roughScale;
            metal = edgeWear ? 0.88 : rivet ? 0.80 : Math.max(0.28, metalBase);
          } else if (kind === 'vent_louver_grate') {
            // Industrial HVAC louver vents / catwalk drainage grates with deep recessed horizontal slats
            const slat = (v * 10) % 1;
            const frame = u < 0.06 || u > 0.94 || v < 0.06 || v > 0.94 ? 1 : 0;
            const openGap = !frame && slat < 0.36 ? 1 : 0;
            const rib = !frame && slat >= 0.36 && slat < 0.52 ? 1 : 0;
            const shade = 0.86 + fbmCoarse * 0.22;
            r = openGap ? ar * 0.38 : rib ? br * 1.15 : br * shade;
            g = openGap ? ag * 0.38 : rib ? bg * 1.15 : bg * shade;
            b = openGap ? ab * 0.38 : rib ? bb * 1.15 : bb * shade;
            h = openGap ? 0.08 : frame ? 0.82 : 0.66 + (slat - 0.5) * 0.24;
            ao = openGap ? 0.24 : frame ? 0.94 : 0.88;
            rough = (openGap ? 0.90 : 0.38 + (1 - fbmFine) * 0.18) * roughScale;
            metal = openGap ? 0.22 : Math.max(0.68, metalBase);
          } else {
            // plywood_softwall: rich warm tactical timber/OSB breach panel with framed cleats & grain
            const grain = tileableFbmGeneral(u * 6.0, v * 0.7, 6, 3, seed + 41);
            const plank = (u * 4) | 0;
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

      // Sobel 3x3 tangent-space normal map computed directly from tileable heightfield (hoisted rows, zero closures)
      // Apply Blender 5.2 empirical midpoint seam correction (0.99609375 = 1 - 1/256) to eliminate UV-seam normal tilt!
      const NEUTRAL_SEAM_FIX = 0.99609375;
      normalData = new Uint8Array(size * size * 4);
      const isPow2Size = (size & (size - 1)) === 0;
      const sizeMask = size - 1;
      for (let py = 0; py < size; py++) {
        const pyM1 = isPow2Size ? (py - 1) & sizeMask : py === 0 ? size - 1 : py - 1;
        const pyP1 = isPow2Size ? (py + 1) & sizeMask : py === size - 1 ? 0 : py + 1;
        const rowM1 = pyM1 * size;
        const row0 = py * size;
        const rowP1 = pyP1 * size;

        for (let px = 0; px < size; px++) {
          const pxM1 = isPow2Size ? (px - 1) & sizeMask : px === 0 ? size - 1 : px - 1;
          const pxP1 = isPow2Size ? (px + 1) & sizeMask : px === size - 1 ? 0 : px + 1;

          const tl = height[rowM1 + pxM1];
          const tc = height[rowM1 + px];
          const tr = height[rowM1 + pxP1];
          const ml = height[row0 + pxM1];
          const mr = height[row0 + pxP1];
          const bl = height[rowP1 + pxM1];
          const bc = height[rowP1 + px];
          const brH = height[rowP1 + pxP1];

          const dX = tr + 2 * mr + brH - (tl + 2 * ml + bl);
          const dY = bl + 2 * bc + brH - (tl + 2 * tc + tr);
          const nx = -dX * normalStrength;
          const ny = -dY * normalStrength;
          const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);

          const p4 = (row0 + px) * 4;
          normalData[p4] = clampByte((nx * invLen * 0.5 + 0.5) * NEUTRAL_SEAM_FIX * 255);
          normalData[p4 + 1] = clampByte((ny * invLen * 0.5 + 0.5) * NEUTRAL_SEAM_FIX * 255);
          normalData[p4 + 2] = clampByte((invLen * 0.5 + 0.5) * 255);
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

    if (uvScale !== 1.0) {
      albedoTex.uScale = uvScale;
      albedoTex.vScale = uvScale;
      normalTex.uScale = uvScale;
      normalTex.vScale = uvScale;
      ormTex.uScale = uvScale;
      ormTex.vScale = uvScale;
    }

    tagSharedCachedResource(albedoTex);
    tagSharedCachedResource(normalTex);
    tagSharedCachedResource(ormTex);

    gpuTextures = [albedoTex, normalTex, ormTex];
    gpuCache.textures.set(texCacheKey, gpuTextures);
    const evictTextures = () => {
      if (gpuCache.textures.get(texCacheKey) === gpuTextures) {
        gpuCache.textures.delete(texCacheKey);
      }
    };
    albedoTex.onDisposeObservable.addOnce(evictTextures);
    normalTex.onDisposeObservable.addOnce(evictTextures);
    ormTex.onDisposeObservable.addOnce(evictTextures);
  }

  const [albedoTex, normalTex, ormTex] = gpuTextures;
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
  // Babylon 9 native Oren-Nayar rough diffuse (Blender 4.3 Diffuse Roughness equivalent!) on porous matte stone/concrete/brick
  if (
    kind === 'formwork_concrete' ||
    kind === 'wet_concrete_floor' ||
    kind === 'tactical_brick' ||
    kind === 'kasbah_sandstone' ||
    kind === 'terracotta_brick' ||
    kind === 'acoustic_ceiling'
  ) {
    mat.baseDiffuseRoughness = 0.54;
  }
  if (options.worldSurface) {
    new SuperstrikeWorldSurfacePlugin(mat, options.worldSurface);
  }
  tagSharedCachedResource(mat);

  const bundle: ForgedPbrBundle = {
    material: mat,
    textures: [albedoTex, normalTex, ormTex],
  };
  gpuCache.materials.set(matCacheKey, bundle);
  mat.onDisposeObservable.addOnce(() => {
    if (gpuCache.materials.get(matCacheKey) === bundle) {
      gpuCache.materials.delete(matCacheKey);
    }
  });

  return bundle;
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
