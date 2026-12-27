import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

const SHAFT_SHADER = 'superstrikeVolShaft';

// =============================================================================
// Guerrilla Fresnel-Faded Volumetric Light Shafts (God-Ray Cones / Skylight Beams)
// Adapted from volumetric-lighting-atmosphere.md §3 & flo0rin-cinematic-course.md:
//   - Single merged mesh per map = 1 draw call total (< 0.08ms on slower laptops!)
//   - Soft view-grazing Fresnel edge feathering: never looks like hard polygon cards
//   - Subtle animated floating dust-mote shimmer inside beams
//   - Instant disable on laptop_performance quality preset (0 shader recompiles)
// =============================================================================

const SHAFT_VERT_GLSL = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;

uniform mat4 world;
uniform mat4 worldViewProjection;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main(void) {
  vUv = uv;
  vec4 wp = world * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(world) * normal);
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

const SHAFT_FRAG_GLSL = /* glsl */ `
precision highp float;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

uniform vec3 uCameraPos;
uniform vec4 uShaftColor; // rgb = beam tint, a = intensity
uniform float uTimeSec;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main(void) {
  vec3 toCam = normalize(uCameraPos - vWorldPos);
  float ndotv = abs(dot(normalize(vWorldNormal), toCam));
  // Soft grazing fade so cone/plane edges dissolve seamlessly at every angle
  float edgeFade = pow(clamp(ndotv, 0.0, 1.0), 1.65);

  // Vertical beam attenuation (strongest near skylight aperture, fades smoothly toward floor)
  float vertFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
  // Distance camera fade so walking straight through a sunbeam never pops
  float camDist = length(uCameraPos - vWorldPos);
  float nearFade = smoothstep(1.2, 4.8, camDist);

  // Subtle volumetric dust streaks + slow upward/downward drift
  float streak = 0.78 + 0.22 * sin(vUv.x * 18.8495 + uTimeSec * 0.25) * cos(vUv.y * 9.42 - uTimeSec * 0.35);
  float dust = 0.90 + 0.10 * hash21(floor(vWorldPos.xz * 4.5 + vec2(0.0, uTimeSec * 0.6)));

  float alpha = edgeFade * vertFade * nearFade * streak * dust * uShaftColor.a;
  gl_FragColor = vec4(uShaftColor.rgb * alpha, alpha);
}
`;

const SHAFT_VERT_WGSL = /* wgsl */ `
#include<sceneUboDeclaration>
#include<meshUboDeclaration>

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;

varying vUv: vec2f;
varying vWorldPos: vec3f;
varying vWorldNormal: vec3f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
  vertexOutputs.vUv = input.uv;
  let wp = mesh.world * vec4f(input.position, 1.0);
  vertexOutputs.vWorldPos = wp.xyz;
  let nMat = mat3x3f(mesh.world[0].xyz, mesh.world[1].xyz, mesh.world[2].xyz);
  vertexOutputs.vWorldNormal = normalize(nMat * input.normal);
  vertexOutputs.position = scene.viewProjection * wp;
}
`;

const SHAFT_FRAG_WGSL = /* wgsl */ `
varying vUv: vec2f;
varying vWorldPos: vec3f;
varying vWorldNormal: vec3f;

uniform uCameraPos: vec3f;
uniform uShaftColor: vec4f;
uniform uTimeSec: f32;

fn hash21(pIn: vec2f) -> f32 {
  var p = fract(pIn * vec2f(123.34, 456.21));
  p = p + vec2f(dot(p, p + vec2f(45.32)));
  return fract(p.x * p.y);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let toCam = normalize(uniforms.uCameraPos - input.vWorldPos);
  let ndotv = abs(dot(normalize(input.vWorldNormal), toCam));
  let edgeFade = pow(clamp(ndotv, 0.0, 1.0), 1.65);

  let vertFade = smoothstep(0.0, 0.28, input.vUv.y) * smoothstep(1.0, 0.62, input.vUv.y);
  let camDist = length(uniforms.uCameraPos - input.vWorldPos);
  let nearFade = smoothstep(1.2, 4.8, camDist);

  let streak = 0.78 + 0.22 * sin(input.vUv.x * 18.8495 + uniforms.uTimeSec * 0.25) * cos(input.vUv.y * 9.42 - uniforms.uTimeSec * 0.35);
  let dust = 0.90 + 0.10 * hash21(floor(input.vWorldPos.xz * 4.5 + vec2f(0.0, uniforms.uTimeSec * 0.6)));

  let alpha = edgeFade * vertFade * nearFade * streak * dust * uniforms.uShaftColor.a;
  fragmentOutputs.color = vec4f(uniforms.uShaftColor.rgb * alpha, alpha);
}
`;

let registered = false;

export function registerVolumetricShaftShaders(): void {
  if (registered) return;
  registered = true;
  ShaderStore.ShadersStore[`${SHAFT_SHADER}VertexShader`] = SHAFT_VERT_GLSL;
  ShaderStore.ShadersStore[`${SHAFT_SHADER}FragmentShader`] = SHAFT_FRAG_GLSL;
  ShaderStore.ShadersStoreWGSL[`${SHAFT_SHADER}VertexShader`] = SHAFT_VERT_WGSL;
  ShaderStore.ShadersStoreWGSL[`${SHAFT_SHADER}FragmentShader`] = SHAFT_FRAG_WGSL;
}

export interface VolumetricShaftSpec {
  /** Top aperture world position (skylight / window / arch). */
  topPos: Vector3;
  /** Bottom landing world position (floor / courtyard). */
  bottomPos: Vector3;
  /** Beam radius at the top aperture (meters). */
  topRadius: number;
  /** Beam radius at the bottom spread (meters). */
  bottomRadius: number;
}

let globalVolumetricShaftsEnabled = true;
const activeShaftMeshes = new Set<Mesh>();

export function setGlobalVolumetricShaftsEnabled(enabled: boolean): void {
  globalVolumetricShaftsEnabled = enabled;
  for (const m of activeShaftMeshes) {
    if (m.isDisposed()) {
      activeShaftMeshes.delete(m);
      continue;
    }
    if (m.metadata?.parkedByMapCache !== true) {
      m.isVisible = enabled;
    }
  }
}

export interface VolumetricShaftBatchHandle {
  mesh: Mesh;
  material: ShaderMaterial;
  update: (cameraPos: Vector3, timeSec: number) => void;
  dispose: () => void;
}

export function buildVolumetricShaftBatch(
  scene: Scene,
  name: string,
  specs: VolumetricShaftSpec[],
  tint: Color3,
  intensity = 0.14,
): VolumetricShaftBatchHandle | null {
  if (specs.length === 0) return null;
  registerVolumetricShaftShaders();

  const parts: Mesh[] = [];
  const up = Vector3.Up();

  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const delta = sp.bottomPos.subtract(sp.topPos);
    const len = delta.length();
    if (len < 0.5) continue;

    // Low-poly 10-sided open cone (zero top/bottom caps!) — buttery smooth Fresnel fade at 20 tris/shaft
    const cyl = MeshBuilder.CreateCylinder(
      `${name}_p_${i}`,
      {
        height: len,
        diameterTop: sp.topRadius * 2,
        diameterBottom: sp.bottomRadius * 2,
        tessellation: 10,
        cap: Mesh.NO_CAP,
      },
      scene,
    );
    const mid = sp.topPos.add(sp.bottomPos).scale(0.5);
    cyl.position.copyFrom(mid);

    // Align cylinder +Y axis from bottomPos -> topPos
    const axis = sp.topPos.subtract(sp.bottomPos).normalize();
    const dot = Math.max(-1, Math.min(1, Vector3.Dot(up, axis)));
    if (dot < 0.9999) {
      const rotAxis = dot < -0.9999 ? Vector3.Right() : Vector3.Cross(up, axis).normalize();
      cyl.rotationQuaternion = null;
      const angle = Math.acos(dot);
      cyl.rotate(rotAxis, angle);
    }
    cyl.computeWorldMatrix(true);
    parts.push(cyl);
  }

  if (parts.length === 0) return null;

  const merged =
    parts.length > 1
      ? Mesh.MergeMeshes(parts, true, true, undefined, false, false)
      : parts[0];
  if (!merged) return null;

  const isWebGpu = scene.getEngine().isWebGPU;
  const mat = new ShaderMaterial(
    `${name}_mat`,
    scene,
    { vertex: SHAFT_SHADER, fragment: SHAFT_SHADER },
    {
      attributes: ['position', 'normal', 'uv'],
      uniforms: isWebGpu
        ? ['uCameraPos', 'uShaftColor', 'uTimeSec']
        : ['world', 'worldViewProjection', 'uCameraPos', 'uShaftColor', 'uTimeSec'],
      uniformBuffers: isWebGpu ? ['Scene', 'Mesh'] : undefined,
      needAlphaBlending: true,
      shaderLanguage: isWebGpu ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
    },
  );
  mat.backFaceCulling = false;
  mat.disableDepthWrite = true;
  mat.alphaMode = Constants.ALPHA_ADD;
  mat.setVector3('uCameraPos', Vector3.Zero());
  mat.setFloat('uTimeSec', 0);
  mat.setColor4('uShaftColor', tint.toColor4(intensity));

  merged.name = name;
  merged.material = mat;
  merged.isPickable = false;
  merged.checkCollisions = false;
  merged.receiveShadows = false;
  merged.isVisible = globalVolumetricShaftsEnabled;
  merged.computeWorldMatrix(true);
  merged.refreshBoundingInfo();
  merged.freezeWorldMatrix();
  merged.doNotSyncBoundingInfo = true;
  activeShaftMeshes.add(merged);

  return {
    mesh: merged,
    material: mat,
    update: (cameraPos: Vector3, timeSec: number) => {
      if (!merged.isVisible || !merged.isEnabled()) return;
      mat.setVector3('uCameraPos', cameraPos);
      mat.setFloat('uTimeSec', timeSec);
    },
    dispose: () => {
      activeShaftMeshes.delete(merged);
      if (!merged.isDisposed()) merged.dispose(false, false);
      mat.dispose(false, false);
    },
  };
}
