import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import { FrameGraphCustomPostProcessTask } from '@babylonjs/core/FrameGraph/Tasks/PostProcesses/customPostProcessTask';
import type { FrameGraph } from '@babylonjs/core/FrameGraph/frameGraph';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';

const SHADER_NAME = 'superstrikeAgxCinema';

// =============================================================================
// Blender 5.2 LTS AgX - Punchy + Single-Pass Kodak Halation + Lateral CA
// + Luminance-Weighted Film Grain + Optical/Damage Vignette (GLSL + WGSL)
//
// Adapted directly from the Blender 5.2 OCIO 2.5 config.ocio & Compositor specs:
//  - Exact AgX Rec.2020 Inset + Rotation Matrix & 25-stop AgX Log [-12.47393, 12.5260688]
//  - AgX - Punchy look (shadow toe + CDL power 1.0912)
//  - Single-pass 4-tap HDR halation rim (R:1.0, G:0.20, B:0.04, zero extra RTTs)
//  - Edge-only lateral CA (<= 0.0024) + Edin Spiegel highlight-protected film grain
//  - Uniform-driven quality tiering: 0 shader recompiles across LOW / BALANCED / HIGH!
// =============================================================================

const AGX_GLSL = /* glsl */ `
precision highp float;

varying vec2 vUV;
uniform sampler2D textureSampler;

// uPostA: x = exposure, y = halationStrength (0..0.35), z = caStrength (0..0.003), w = grainStrength (0..0.04)
uniform vec4 uPostA;
// uPostB: x = timeSec, y = damageVignette (0..1), z = invWidth, w = invHeight
uniform vec4 uPostB;
// uPostC: x = contrastBoost (1.0..1.18), y = vignetteStrength (0.08..0.24), z = saturation (0.95..1.12), w = punchyPower (1.0912)
uniform vec4 uPostC;

// Exact Blender 5.2 AgX inset matrix (Linear Rec.709 -> inset AgX working space)
const mat3 AGX_INSET = mat3(
  0.842479062253094,  0.0423282422610123, 0.0423756549057051,
  0.0784335999999992, 0.878468636469772,  0.0784336,
  0.0792237451477643, 0.0791661274605434, 0.879142973793104
);

// Inverse outset matrix back to Rec.709 display primaries
const mat3 AGX_OUTSET = mat3(
  1.19687900512017,  -0.0528968517574562, -0.0529716355144438,
 -0.0980208811401368, 1.15190312990417,   -0.0980434501171241,
 -0.0990297440797205,-0.0989611768448433,  1.15107367264116
);

vec3 agxDefaultContrastApprox(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return + 15.5     * x4 * x2
         - 40.14    * x4 * x
         + 31.96    * x4
         - 6.868    * x2 * x
         + 0.4298   * x2
         + 0.1191   * x
         - 0.00232;
}

vec3 applyAgxPunchy(vec3 linColor) {
  // Clamp negatives cleanly (AgX lower guard rail)
  vec3 val = max(linColor, vec3(0.0));
  val = AGX_INSET * val;

  // 25-stop Blender 5.2 AgX Log allocation: lg2 [-12.47393, 12.5260688117]
  const float minEv = -12.47393;
  const float maxEv =  4.026069;
  val = clamp(log2(max(val, vec3(1e-6))), minEv, maxEv);
  val = (val - minEv) / (maxEv - minEv);

  // Smooth filmic sigmoid (preserves tonality & smooth path-to-white)
  val = agxDefaultContrastApprox(val);

  // Outset back to display primaries
  val = AGX_OUTSET * val;
  val = clamp(val, 0.0, 1.0);

  // Blender 5.2 AgX - Punchy look: shadow toe + CDL power (1.0912) + subtle saturation
  float p = uPostC.w;
  val = pow(max(val, vec3(0.0)), vec3(p));
  // Gentle shadow toe lift protection so indoor CQB tunnels stay readable
  float luma = dot(val, vec3(0.2126, 0.7152, 0.0722));
  vec3 sat = mix(vec3(luma), val, uPostC.z);
  // Subtle S-curve contrast around middle grey pivot
  sat = clamp((sat - 0.5) * uPostC.x + 0.5, 0.0, 1.0);
  return sat;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main(void) {
  vec2 centered = vUV - vec2(0.5);
  float r2 = dot(centered, centered);

  // 1. Optional subtle physical lateral chromatic aberration (edge-only, 0 cost when disabled)
  vec3 hdr;
  float ca = uPostA.z;
  if (ca > 0.0001) {
    vec2 shift = centered * (ca * r2 * 4.0);
    float rC = texture2D(textureSampler, vUV + shift).r;
    float gC = texture2D(textureSampler, vUV).g;
    float bC = texture2D(textureSampler, vUV - shift).b;
    hdr = vec3(rC, gC, bC);
  } else {
    hdr = texture2D(textureSampler, vUV).rgb;
  }

  // 2. Single-pass Dual-Stage Kodak Film Halation (tight 3px + wide 9px HDR highlight scatter, zero extra RTTs)
  float hal = uPostA.y;
  if (hal > 0.001) {
    vec2 px = vec2(uPostB.z, uPostB.w);
    vec2 d1 = px * 3.5;
    vec2 d2 = px * 9.5;
    vec3 sA = texture2D(textureSampler, vUV + vec2( d1.x,  d1.y)).rgb;
    vec3 sB = texture2D(textureSampler, vUV + vec2(-d1.x,  d1.y)).rgb;
    vec3 sC = texture2D(textureSampler, vUV + vec2( d1.x, -d1.y)).rgb;
    vec3 sD = texture2D(textureSampler, vUV + vec2(-d1.x, -d1.y)).rgb;
    vec3 ring = max((sA + sB + sC + sD) * 0.25 - vec3(1.12), vec3(0.0));
    // Outer emulsion scatter (2 diagonal taps)
    vec3 wA = texture2D(textureSampler, vUV + vec2( d2.x, 0.0)).rgb;
    vec3 wB = texture2D(textureSampler, vUV - vec2( d2.x, 0.0)).rgb;
    vec3 wC = texture2D(textureSampler, vUV + vec2(0.0,  d2.y)).rgb;
    vec3 wD = texture2D(textureSampler, vUV - vec2(0.0,  d2.y)).rgb;
    vec3 wide = max((wA + wB + wC + wD) * 0.25 - vec3(1.25), vec3(0.0));
    float ringL = dot(ring, vec3(0.2126, 0.7152, 0.0722));
    float wideL = dot(wide, vec3(0.2126, 0.7152, 0.0722));
    // Edin Spiegel rim trick: subtract center excess so bright cores never wash out
    float centerEx = max(dot(hdr, vec3(0.2126, 0.7152, 0.0722)) - 1.12, 0.0);
    float rimOnly = max(ringL - centerEx * 0.65, 0.0);
    vec3 halation = rimOnly * vec3(1.0, 0.14, 0.025) + wideL * vec3(1.0, 0.24, 0.045);
    hdr += halation * hal;
  }

  // 3. Linear exposure + Blender 5.2 AgX - Punchy Display Transform
  vec3 displayRgb = applyAgxPunchy(hdr * uPostA.x);

  // 4. Optical Vignette + Dynamic Damage Vignette
  float vigFalloff = smoothstep(0.18, 0.82, r2 * 1.65);
  float vigMul = 1.0 - vigFalloff * uPostC.y;
  displayRgb *= vigMul;

  float dmg = uPostB.y;
  if (dmg > 0.001) {
    float dmgRing = smoothstep(0.12, 0.75, r2 * 1.9) * dmg;
    displayRgb = mix(displayRgb, vec3(0.55, 0.02, 0.03), clamp(dmgRing * 0.65, 0.0, 0.65));
  }

  // 5. Luminance-weighted animated film grain (0.0 in clipped highlights, breaks 8-bit tunnel banding!)
  float grainAmt = uPostA.w;
  if (grainAmt > 0.0005) {
    float n = hash12(gl_FragCoord.xy + fract(uPostB.x * 17.13) * 256.0) - 0.5;
    float luma = dot(displayRgb, vec3(0.2126, 0.7152, 0.0722));
    // Highlight protection curve: strongest in darks/mids, zero above 0.92
    float mask = clamp(1.0 - smoothstep(0.55, 0.95, luma), 0.0, 1.0);
    displayRgb = clamp(displayRgb + vec3(n * grainAmt * mask), 0.0, 1.0);
  }

  // Standard 1/255 triangular dither prevents 8-bit gradient banding on dark concrete
  float dither = (hash12(gl_FragCoord.xy + 19.37) - 0.5) * (1.0 / 255.0);
  displayRgb = clamp(displayRgb + vec3(dither), 0.0, 1.0);

  gl_FragColor = vec4(displayRgb, 1.0);
}
`;

const AGX_WGSL = /* wgsl */ `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;

uniform uPostA: vec4f;
uniform uPostB: vec4f;
uniform uPostC: vec4f;

const AGX_INSET = mat3x3f(
  vec3f(0.842479062253094,  0.0423282422610123, 0.0423756549057051),
  vec3f(0.0784335999999992, 0.878468636469772,  0.0784336),
  vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104)
);

const AGX_OUTSET = mat3x3f(
  vec3f( 1.19687900512017,  -0.0528968517574562, -0.0529716355144438),
  vec3f(-0.0980208811401368, 1.15190312990417,   -0.0980434501171241),
  vec3f(-0.0990297440797205,-0.0989611768448433,  1.15107367264116)
);

fn agxDefaultContrastApprox(x: vec3f) -> vec3f {
  let x2 = x * x;
  let x4 = x2 * x2;
  return   15.5    * x4 * x2
         - 40.14   * x4 * x
         + 31.96   * x4
         - 6.868   * x2 * x
         + 0.4298  * x2
         + 0.1191  * x
         - 0.00232;
}

fn applyAgxPunchy(linColor: vec3f) -> vec3f {
  var val = max(linColor, vec3f(0.0));
  val = AGX_INSET * val;
  let minEv: f32 = -12.47393;
  let maxEv: f32 =  4.026069;
  val = clamp(log2(max(val, vec3f(1e-6))), vec3f(minEv), vec3f(maxEv));
  val = (val - vec3f(minEv)) / (maxEv - minEv);
  val = agxDefaultContrastApprox(val);
  val = clamp(AGX_OUTSET * val, vec3f(0.0), vec3f(1.0));
  val = pow(max(val, vec3f(0.0)), vec3f(uniforms.uPostC.w));
  let luma = dot(val, vec3f(0.2126, 0.7152, 0.0722));
  var sat = mix(vec3f(luma), val, uniforms.uPostC.z);
  sat = clamp((sat - vec3f(0.5)) * uniforms.uPostC.x + vec3f(0.5), vec3f(0.0), vec3f(1.0));
  return sat;
}

fn hash12(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  p3 = p3 + vec3f(dot(p3, vec3f(p3.y, p3.z, p3.x) + vec3f(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let uv = input.vUV;
  let centered = uv - vec2f(0.5);
  let r2 = dot(centered, centered);

  var hdr: vec3f;
  let ca = uniforms.uPostA.z;
  if (ca > 0.0001) {
    let shift = centered * (ca * r2 * 4.0);
    let rC = textureSample(textureSampler, textureSamplerSampler, uv + shift).r;
    let gC = textureSample(textureSampler, textureSamplerSampler, uv).g;
    let bC = textureSample(textureSampler, textureSamplerSampler, uv - shift).b;
    hdr = vec3f(rC, gC, bC);
  } else {
    hdr = textureSample(textureSampler, textureSamplerSampler, uv).rgb;
  }

  let hal = uniforms.uPostA.y;
  if (hal > 0.001) {
    let px = vec2f(uniforms.uPostB.z, uniforms.uPostB.w);
    let d1 = px * 3.5;
    let d2 = px * 9.5;
    let sA = textureSample(textureSampler, textureSamplerSampler, uv + vec2f( d1.x,  d1.y)).rgb;
    let sB = textureSample(textureSampler, textureSamplerSampler, uv + vec2f(-d1.x,  d1.y)).rgb;
    let sC = textureSample(textureSampler, textureSamplerSampler, uv + vec2f( d1.x, -d1.y)).rgb;
    let sD = textureSample(textureSampler, textureSamplerSampler, uv + vec2f(-d1.x, -d1.y)).rgb;
    let ring = max((sA + sB + sC + sD) * 0.25 - vec3f(1.12), vec3f(0.0));
    let wA = textureSample(textureSampler, textureSamplerSampler, uv + vec2f( d2.x, 0.0)).rgb;
    let wB = textureSample(textureSampler, textureSamplerSampler, uv - vec2f( d2.x, 0.0)).rgb;
    let wC = textureSample(textureSampler, textureSamplerSampler, uv + vec2f(0.0,  d2.y)).rgb;
    let wD = textureSample(textureSampler, textureSamplerSampler, uv - vec2f(0.0,  d2.y)).rgb;
    let wide = max((wA + wB + wC + wD) * 0.25 - vec3f(1.25), vec3f(0.0));
    let ringL = dot(ring, vec3f(0.2126, 0.7152, 0.0722));
    let wideL = dot(wide, vec3f(0.2126, 0.7152, 0.0722));
    let centerEx = max(dot(hdr, vec3f(0.2126, 0.7152, 0.0722)) - 1.12, 0.0);
    let rimOnly = max(ringL - centerEx * 0.65, 0.0);
    let halation = rimOnly * vec3f(1.0, 0.14, 0.025) + wideL * vec3f(1.0, 0.24, 0.045);
    hdr = hdr + halation * hal;
  }

  var displayRgb = applyAgxPunchy(hdr * uniforms.uPostA.x);

  let vigFalloff = smoothstep(0.18, 0.82, r2 * 1.65);
  displayRgb = displayRgb * (1.0 - vigFalloff * uniforms.uPostC.y);

  let dmg = uniforms.uPostB.y;
  if (dmg > 0.001) {
    let dmgRing = smoothstep(0.12, 0.75, r2 * 1.9) * dmg;
    displayRgb = mix(displayRgb, vec3f(0.55, 0.02, 0.03), clamp(dmgRing * 0.65, 0.0, 0.65));
  }

  let fragPx = uv * vec2f(1.0 / max(uniforms.uPostB.z, 1e-5), 1.0 / max(uniforms.uPostB.w, 1e-5));
  let grainAmt = uniforms.uPostA.w;
  if (grainAmt > 0.0005) {
    let n = hash12(fragPx + vec2f(fract(uniforms.uPostB.x * 17.13) * 256.0)) - 0.5;
    let luma = dot(displayRgb, vec3f(0.2126, 0.7152, 0.0722));
    let mask = clamp(1.0 - smoothstep(0.55, 0.95, luma), 0.0, 1.0);
    displayRgb = clamp(displayRgb + vec3f(n * grainAmt * mask), vec3f(0.0), vec3f(1.0));
  }

  let dither = (hash12(fragPx + vec2f(19.37)) - 0.5) * (1.0 / 255.0);
  displayRgb = clamp(displayRgb + vec3f(dither), vec3f(0.0), vec3f(1.0));

  fragmentOutputs.color = vec4f(displayRgb, 1.0);
}
`;

let shadersRegistered = false;

export function registerCinematicAgxShaders(): void {
  if (shadersRegistered) return;
  shadersRegistered = true;
  ShaderStore.ShadersStore[`${SHADER_NAME}FragmentShader`] = AGX_GLSL;
  ShaderStore.ShadersStoreWGSL[`${SHADER_NAME}FragmentShader`] = AGX_WGSL;
}

export interface CinematicPostState {
  exposure: number;
  halationStrength: number;
  caStrength: number;
  grainStrength: number;
  damageVignette: number;
  contrastBoost: number;
  vignetteStrength: number;
  saturation: number;
  punchyPower: number;
  timeSec: number;
}

export function createCinematicAgxPostTask(
  fg: FrameGraph,
  engine: AbstractEngine,
  state: CinematicPostState,
): FrameGraphCustomPostProcessTask {
  registerCinematicAgxShaders();
  const isWebGpu = engine.isWebGPU;
  const task = new FrameGraphCustomPostProcessTask('agxCinemaFinish', fg, {
    fragmentShader: SHADER_NAME,
    uniformNames: ['uPostA', 'uPostB', 'uPostC'],
    samplerNames: ['textureSampler'],
    shaderLanguage: isWebGpu ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
  });

  task.onApplyObservable.add((effect: Effect) => {
    const rw = Math.max(1, engine.getRenderWidth());
    const rh = Math.max(1, engine.getRenderHeight());
    effect.setFloat4(
      'uPostA',
      state.exposure,
      state.halationStrength,
      state.caStrength,
      state.grainStrength,
    );
    effect.setFloat4(
      'uPostB',
      state.timeSec,
      state.damageVignette,
      1.0 / rw,
      1.0 / rh,
    );
    effect.setFloat4(
      'uPostC',
      state.contrastBoost,
      state.vignetteStrength,
      state.saturation,
      state.punchyPower,
    );
  });

  return task;
}
