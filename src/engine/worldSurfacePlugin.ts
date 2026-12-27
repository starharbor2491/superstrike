import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';

/**
 * Global zero-recompile quality controller for SuperstrikeWorldSurfacePlugin.
 * Adjusting `detailScale` (0.0 on laptop_performance -> 1.0 on balanced/high)
 * updates uniforms without dirtying defines -> 0 runtime shader links!
 */
let globalSurfaceDetailScale = 1.0;
const globalMistColor = new Color3(0.36, 0.48, 0.62);
let globalMistDensity = 0.008;
let globalMistHeightFalloff = 0.36;

export function setGlobalWorldSurfaceQuality(detailScale01: number): void {
  globalSurfaceDetailScale = Math.max(0, Math.min(1, detailScale01));
}

export function setGlobalWorldMist(color: Color3, density: number, heightFalloff = 0.36): void {
  globalMistColor.copyFrom(color);
  globalMistDensity = Math.max(0, Math.min(0.05, density));
  globalMistHeightFalloff = Math.max(0.05, Math.min(2.0, heightFalloff));
}

export interface WorldSurfacePluginOptions {
  /** World-space macro anti-tiling breakup intensity (0..1). */
  macroBreakup?: number;
  /** Floor/2F baseboard crevice AO grime intensity (0..1). */
  creviceGrime?: number;
  /** Slope-safe two-zone wet puddle coverage on upward horizontal floors (0..1). */
  wetPuddles?: number;
  /** Upward-facing ledge dust/patina accumulation (0..1). */
  topDust?: number;
  /** Enable height-graded aerial mist blending on this material. */
  aerialMist?: boolean;
}

/**
 * Zero-extra-draw-call architectural surface plugin adapting the Blender 5.2 production shader corpus
 * directly into Babylon.js 9 PBRMaterial (BOTH GLSL WebGL2 and WGSL WebGPU):
 *   1. World-space 2-octave macro anti-tiling breakup (kills visible tile repetition on 100m corridors)
 *   2. Analytic floor & 2F-slab baseboard crevice AO grime (grounds every wall & pillar with 0 SSAO cost)
 *   3. Top-facing ledge dust/patina accumulation (dot(N, up))
 *   4. Slope-safe two-zone wet puddles: 42% porous capillary damp rim + flat standing-water core
 *      with Schlick Fresnel Coat IOR 1.333 sky/horizon sheen (no extra reflection pass!)
 *   5. Height-graded ground-hugging atmospheric mist (capped < 0.62 so distant silhouettes stay crisp)
 */
export class SuperstrikeWorldSurfacePlugin extends MaterialPluginBase {
  public macroBreakup: number;
  public creviceGrime: number;
  public wetPuddles: number;
  public topDust: number;
  public aerialMist: number;

  constructor(material: PBRMaterial, opts: WorldSurfacePluginOptions = {}) {
    super(material, 'SuperstrikeWorldSurface', 200, { SS_WORLD_SURF: true }, true, true);
    this.macroBreakup = opts.macroBreakup ?? 0.65;
    this.creviceGrime = opts.creviceGrime ?? 0.55;
    this.wetPuddles = opts.wetPuddles ?? 0.0;
    this.topDust = opts.topDust ?? 0.25;
    this.aerialMist = opts.aerialMist === false ? 0.0 : 1.0;
  }

  public override getClassName(): string {
    return 'SuperstrikeWorldSurfacePlugin';
  }

  public override isCompatible(shaderLanguage: ShaderLanguage): boolean {
    return shaderLanguage === ShaderLanguage.GLSL || shaderLanguage === ShaderLanguage.WGSL;
  }

  public override prepareDefines(defines: Record<string, unknown>): void {
    defines['SS_WORLD_SURF'] = true;
  }

  public override getUniforms(): {
    ubo: Array<{ name: string; size: number; type: string }>;
    fragment: string;
  } {
    return {
      ubo: [
        { name: 'ssSurfA', size: 4, type: 'vec4' },
        { name: 'ssSurfB', size: 4, type: 'vec4' },
        { name: 'ssMistRgb', size: 4, type: 'vec4' },
      ],
      fragment: `
        #ifdef SS_WORLD_SURF
          uniform vec4 ssSurfA;
          uniform vec4 ssSurfB;
          uniform vec4 ssMistRgb;
        #endif
      `,
    };
  }

  public override bindForSubMesh(uniformBuffer: UniformBuffer): void {
    const q = globalSurfaceDetailScale;
    uniformBuffer.updateFloat4(
      'ssSurfA',
      this.macroBreakup * q,
      this.creviceGrime * q,
      this.wetPuddles * q,
      this.topDust * q,
    );
    uniformBuffer.updateFloat4(
      'ssSurfB',
      globalMistDensity * this.aerialMist * (0.45 + 0.55 * q),
      globalMistHeightFalloff,
      q,
      0.0,
    );
    uniformBuffer.updateFloat4(
      'ssMistRgb',
      globalMistColor.r,
      globalMistColor.g,
      globalMistColor.b,
      1.0,
    );
  }

  public override getCustomCode(
    shaderType: string,
    shaderLanguage: ShaderLanguage = ShaderLanguage.GLSL,
  ): { [pointName: string]: string } | null {
    if (shaderType !== 'fragment') return null;

    if (shaderLanguage === ShaderLanguage.WGSL) {
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: /* wgsl */ `
          #ifdef SS_WORLD_SURF
          fn ssHash2(p: vec2f) -> f32 {
            let h = dot(p, vec2f(127.1, 311.7));
            return fract(sin(h) * 43758.5453123);
          }
          fn ssNoise2(p: vec2f) -> f32 {
            let i = floor(p);
            let f = fract(p);
            let u = f * f * (vec2f(3.0) - 2.0 * f);
            let a = ssHash2(i);
            let b = ssHash2(i + vec2f(1.0, 0.0));
            let c = ssHash2(i + vec2f(0.0, 1.0));
            let d = ssHash2(i + vec2f(1.0, 1.0));
            return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
          }
          #endif
        `,
        CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* wgsl */ `
          #ifdef SS_WORLD_SURF
          var ssPuddleCore: f32 = 0.0;
          if (uniforms.ssSurfB.z > 0.01) {
            let wp = fragmentInputs.vPositionW;
            let nMacro = ssNoise2(wp.xz * 0.14 + vec2f(wp.y * 0.19, wp.y * 0.11));
            let nFine = ssNoise2(wp.xz * 0.52 + vec2f(wp.y * 0.43, -wp.y * 0.37));
            let nBlend = nMacro * 0.68 + nFine * 0.32;

            // 1. Macro anti-tiling breakup (prevents visible 100m corridor repetition)
            let macroAmp = uniforms.ssSurfA.x;
            let valMod = 1.0 + (nBlend - 0.5) * 0.24 * macroAmp;
            let warmShift = vec3f(1.0 + (nMacro - 0.5) * 0.06 * macroAmp, 1.0, 1.0 - (nMacro - 0.5) * 0.06 * macroAmp);
            surfaceAlbedo = clamp(surfaceAlbedo * valMod * warmShift, vec3f(0.015), vec3f(0.88));

            // 2. Analytic floor & 2F-slab baseboard crevice AO grime (vertical surfaces)
            let grimeAmp = uniforms.ssSurfA.y;
            let isVert = 1.0 - clamp(abs(normalW.y) * 2.2, 0.0, 1.0);
            let nearGround = 1.0 - smoothstep(0.0, 0.62, abs(wp.y));
            let nearSecond = 1.0 - smoothstep(0.0, 0.45, abs(wp.y - 3.2));
            let grimeMask = max(nearGround, nearSecond * 0.72) * isVert * (0.58 + 0.42 * nFine);
            surfaceAlbedo = surfaceAlbedo * (1.0 - grimeMask * 0.30 * grimeAmp);

            // 3. Top-facing ledge dust/patina accumulation
            let dustAmp = uniforms.ssSurfA.w;
            let upMask = smoothstep(0.68, 0.92, normalW.y) * smoothstep(0.35, 1.4, wp.y);
            surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * 0.84 + vec3f(0.06, 0.055, 0.048), upMask * dustAmp * (0.45 + 0.55 * nMacro));

            // 4. Slope-safe two-zone wet puddles (capillary 42% damp rim + flat standing core)
            let wetAmp = uniforms.ssSurfA.z;
            if (wetAmp > 0.01 && normalW.y > 0.86) {
              let pField = ssNoise2(wp.xz * 0.17) * 0.65 + ssNoise2(wp.xz * 0.49 + vec2f(3.7, 1.9)) * 0.35;
              let thresh = 0.78 - wetAmp * 0.28;
              let dampRim = smoothstep(thresh - 0.14, thresh + 0.02, pField);
              let puddle = smoothstep(thresh + 0.01, thresh + 0.11, pField);
              // Porous wet darkening (42% darker in damp rim + standing water)
              surfaceAlbedo = surfaceAlbedo * (1.0 - dampRim * 0.42);
              // Flatten normal smoothly toward geometric up inside standing puddle core
              normalW = normalize(mix(normalW, vec3f(0.0, 1.0, 0.0), puddle * 0.90));
              ssPuddleCore = puddle;
            }
          }
          #endif
        `,
        CUSTOM_FRAGMENT_BEFORE_FOG: /* wgsl */ `
          #ifdef SS_WORLD_SURF
          let ssWp = fragmentInputs.vPositionW;
          let ssToEye = scene.vEyePosition.xyz - ssWp;
          let ssDist = length(ssToEye);
          if (ssPuddleCore > 0.005) {
            // Physical standing-water dielectric reflection (IOR 1.333 -> F0 = 0.02): dark wet asphalt steep, crisp subtle sheen at grazing!
            let viewDir = ssToEye / max(ssDist, 0.001);
            let ndotv = clamp(dot(normalW, viewDir), 0.0, 1.0);
            let fresnel = 0.02 + 0.44 * pow(1.0 - ndotv, 4.8);
            let skyRefl = uniforms.ssMistRgb.rgb * 0.34 + vec3f(0.025, 0.032, 0.048);
            let reflDir = reflect(-viewDir, vec3f(0.0, 1.0, 0.0));
            let sunGlint = pow(clamp(dot(reflDir, normalize(vec3f(0.48, 0.72, 0.45))), 0.0, 1.0), 56.0) * 0.22;
            let darkWet = finalColor.rgb * (1.0 - ssPuddleCore * 0.28);
            finalColor = vec4f(mix(darkWet, skyRefl, clamp(ssPuddleCore * fresnel, 0.0, 0.40)) + vec3f(sunGlint * ssPuddleCore), finalColor.a);
          }
          // Height-graded atmospheric aerial mist (thickest low to ground, clear aloft, capped < 0.60)
          let mDens = uniforms.ssSurfB.x;
          if (mDens > 0.0001) {
            let hFactor = exp(-max(ssWp.y, 0.0) * uniforms.ssSurfB.y);
            let mistAmt = clamp((1.0 - exp(-max(ssDist - 6.0, 0.0) * mDens * (0.45 + 0.55 * hFactor))), 0.0, 0.60);
            finalColor = vec4f(mix(finalColor.rgb, uniforms.ssMistRgb.rgb, mistAmt), finalColor.a);
          }
          #endif
        `,
      };
    }

    // GLSL (WebGL2) path
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: /* glsl */ `
        #ifdef SS_WORLD_SURF
        float ssHash2(vec2 p) {
          float h = dot(p, vec2(127.1, 311.7));
          return fract(sin(h) * 43758.5453123);
        }
        float ssNoise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = ssHash2(i);
          float b = ssHash2(i + vec2(1.0, 0.0));
          float c = ssHash2(i + vec2(0.0, 1.0));
          float d = ssHash2(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }
        #endif
      `,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
        #ifdef SS_WORLD_SURF
        float ssPuddleCore = 0.0;
        if (ssSurfB.z > 0.01) {
          vec3 wp = vPositionW;
          float nMacro = ssNoise2(wp.xz * 0.14 + vec2(wp.y * 0.19, wp.y * 0.11));
          float nFine = ssNoise2(wp.xz * 0.52 + vec2(wp.y * 0.43, -wp.y * 0.37));
          float nBlend = nMacro * 0.68 + nFine * 0.32;

          // 1. Macro anti-tiling breakup
          float macroAmp = ssSurfA.x;
          float valMod = 1.0 + (nBlend - 0.5) * 0.24 * macroAmp;
          vec3 warmShift = vec3(1.0 + (nMacro - 0.5) * 0.06 * macroAmp, 1.0, 1.0 - (nMacro - 0.5) * 0.06 * macroAmp);
          surfaceAlbedo = clamp(surfaceAlbedo * valMod * warmShift, vec3(0.015), vec3(0.88));

          // 2. Analytic floor & 2F-slab baseboard crevice AO grime
          float grimeAmp = ssSurfA.y;
          float isVert = 1.0 - clamp(abs(normalW.y) * 2.2, 0.0, 1.0);
          float nearGround = 1.0 - smoothstep(0.0, 0.62, abs(wp.y));
          float nearSecond = 1.0 - smoothstep(0.0, 0.45, abs(wp.y - 3.2));
          float grimeMask = max(nearGround, nearSecond * 0.72) * isVert * (0.58 + 0.42 * nFine);
          surfaceAlbedo *= (1.0 - grimeMask * 0.30 * grimeAmp);

          // 3. Top-facing ledge dust/patina accumulation
          float dustAmp = ssSurfA.w;
          float upMask = smoothstep(0.68, 0.92, normalW.y) * smoothstep(0.35, 1.4, wp.y);
          surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * 0.84 + vec3(0.06, 0.055, 0.048), upMask * dustAmp * (0.45 + 0.55 * nMacro));

          // 4. Slope-safe two-zone wet puddles (capillary 42% damp rim + flat standing core)
          float wetAmp = ssSurfA.z;
          if (wetAmp > 0.01 && normalW.y > 0.86) {
            float pField = ssNoise2(wp.xz * 0.17) * 0.65 + ssNoise2(wp.xz * 0.49 + vec2(3.7, 1.9)) * 0.35;
            float thresh = 0.78 - wetAmp * 0.28;
            float dampRim = smoothstep(thresh - 0.14, thresh + 0.02, pField);
            float puddle = smoothstep(thresh + 0.01, thresh + 0.11, pField);
            surfaceAlbedo *= (1.0 - dampRim * 0.42);
            normalW = normalize(mix(normalW, vec3(0.0, 1.0, 0.0), puddle * 0.90));
            ssPuddleCore = puddle;
          }
        }
        #endif
      `,
      CUSTOM_FRAGMENT_BEFORE_FOG: /* glsl */ `
        #ifdef SS_WORLD_SURF
        vec3 ssToEye = vEyePosition.xyz - vPositionW;
        float ssDist = length(ssToEye);
        if (ssPuddleCore > 0.005) {
          // Physical standing-water dielectric reflection (IOR 1.333 -> F0 = 0.02): dark wet asphalt steep, crisp subtle sheen at grazing!
          vec3 viewDir = ssToEye / max(ssDist, 0.001);
          float ndotv = clamp(dot(normalW, viewDir), 0.0, 1.0);
          float fresnel = 0.02 + 0.44 * pow(1.0 - ndotv, 4.8);
          vec3 skyRefl = ssMistRgb.rgb * 0.34 + vec3(0.025, 0.032, 0.048);
          vec3 reflDir = reflect(-viewDir, vec3(0.0, 1.0, 0.0));
          float sunGlint = pow(clamp(dot(reflDir, normalize(vec3(0.48, 0.72, 0.45))), 0.0, 1.0), 56.0) * 0.22;
          vec3 darkWet = finalColor.rgb * (1.0 - ssPuddleCore * 0.28);
          finalColor.rgb = mix(darkWet, skyRefl, clamp(ssPuddleCore * fresnel, 0.0, 0.40)) + vec3(sunGlint * ssPuddleCore);
        }
        float mDens = ssSurfB.x;
        if (mDens > 0.0001) {
          float hFactor = exp(-max(vPositionW.y, 0.0) * ssSurfB.y);
          float mistAmt = clamp((1.0 - exp(-max(ssDist - 6.0, 0.0) * mDens * (0.45 + 0.55 * hFactor))), 0.0, 0.60);
          finalColor.rgb = mix(finalColor.rgb, ssMistRgb.rgb, mistAmt);
        }
        #endif
      `,
    };
  }
}
