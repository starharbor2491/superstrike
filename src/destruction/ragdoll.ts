import type { Scene } from '@babylonjs/core/scene';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import {
  PhysicsActivationControl,
  PhysicsConstraintAxis,
  PhysicsPrestepType,
  PhysicsShapeType,
} from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { Physics6DoFConstraint } from '@babylonjs/core/Physics/v2/physicsConstraint';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';

import { CollisionLayer } from '../engine/physics';
import type { ArticulatedRagdollPose, TacticalOperatorRig } from '../operators/operatorRig';
import type { HitZone } from '../weapons/ballisticsMath';

export interface RagdollSpawnOptions {
  id: string;
  /** World foot position of the eliminated operator/dummy. */
  footPosition: Vector3;
  yawRad: number;
  /** Team uniform palette matching op_attacker_base (SWAT Navy) or op_defender_base (FSB Olive). */
  team?: 'attacker' | 'defender';
  /** Optional real textured 3P operator rig driven by all 11 articulated Havok rigid bodies! */
  visualRig?: TacticalOperatorRig | null;
  /** Killing hit zone so impulse applies cleanly to the exact struck part (head/torso/limb). */
  hitZone: HitZone;
  /** World-space impulse direction (normalized). */
  impulseDir: Vector3;
  /** Impulse magnitude (e.g. 16 for rifle, 32+ for sniper/shotgun/explosive). */
  impulseStrength: number;
  torsoColor?: [number, number, number];
  headColor?: [number, number, number];
}

interface RagdollPartSpec {
  name: string;
  w: number;
  h: number;
  d: number;
  lx: number;
  ly: number;
  lz: number;
  mass: number;
  matKind: 'torso' | 'head' | 'limb';
  shapeKind: 'torso' | 'pelvis' | 'helmet' | 'capsule';
}

interface RagdollPart {
  name: string;
  spec: RagdollPartSpec;
  mesh: Mesh;
  agg: PhysicsAggregate;
}

interface TeamRagdollPalette {
  torsoMat: PBRMaterial;
  headMat: PBRMaterial;
  limbMat: PBRMaterial;
}

interface RagdollThinBatch {
  mesh: Mesh;
  buf: Float32Array;
  capacity: number;
  count: number;
}

interface TeamRagdollBatches {
  torso: RagdollThinBatch;
  pelvis: RagdollThinBatch;
  helmet: RagdollThinBatch;
  capsule: RagdollThinBatch;
}

interface SharedRagdollResources {
  unitTorso: Mesh;
  unitPelvis: Mesh;
  unitHelmet: Mesh;
  unitCapsule: Mesh;
  attacker: TeamRagdollPalette;
  defender: TeamRagdollPalette;
  batches: {
    attacker: TeamRagdollBatches;
    defender: TeamRagdollBatches;
  };
  allBatches: RagdollThinBatch[];
  instances: Set<HumanoidRagdoll>;
}

const SHARED_RAGDOLL_RES = new WeakMap<Scene, SharedRagdollResources>();

// 11 anatomically proportioned articulated Havok bodies matching our 1.80m real-world metric operator rig
const PART_SPECS: ReadonlyArray<RagdollPartSpec> = [
  { name: 'pelvis', w: 0.34, h: 0.20, d: 0.26, lx: 0, ly: 0.93, lz: 0, mass: 13.0, matKind: 'limb', shapeKind: 'pelvis' },
  { name: 'torso', w: 0.42, h: 0.44, d: 0.28, lx: 0, ly: 1.26, lz: 0, mass: 22.0, matKind: 'torso', shapeKind: 'torso' },
  { name: 'head', w: 0.27, h: 0.26, d: 0.27, lx: 0, ly: 1.62, lz: 0, mass: 4.8, matKind: 'head', shapeKind: 'helmet' },
  { name: 'armL', w: 0.11, h: 0.27, d: 0.11, lx: -0.25, ly: 1.32, lz: 0, mass: 2.8, matKind: 'limb', shapeKind: 'capsule' },
  { name: 'forearmL', w: 0.095, h: 0.27, d: 0.095, lx: -0.27, ly: 1.04, lz: 0, mass: 2.0, matKind: 'limb', shapeKind: 'capsule' },
  { name: 'armR', w: 0.11, h: 0.27, d: 0.11, lx: 0.25, ly: 1.32, lz: 0, mass: 2.8, matKind: 'limb', shapeKind: 'capsule' },
  { name: 'forearmR', w: 0.095, h: 0.27, d: 0.095, lx: 0.27, ly: 1.04, lz: 0, mass: 2.0, matKind: 'limb', shapeKind: 'capsule' },
  { name: 'thighL', w: 0.15, h: 0.40, d: 0.15, lx: -0.11, ly: 0.66, lz: 0, mass: 7.5, matKind: 'limb', shapeKind: 'capsule' },
  { name: 'shinL', w: 0.125, h: 0.41, d: 0.125, lx: -0.11, ly: 0.24, lz: 0, mass: 5.0, matKind: 'limb', shapeKind: 'capsule' },
  { name: 'thighR', w: 0.15, h: 0.40, d: 0.15, lx: 0.11, ly: 0.66, lz: 0, mass: 7.5, matKind: 'limb', shapeKind: 'capsule' },
  { name: 'shinR', w: 0.125, h: 0.41, d: 0.125, lx: 0.11, ly: 0.24, lz: 0, mass: 5.0, matKind: 'limb', shapeKind: 'capsule' },
];

const ZERO_VEC = Vector3.Zero();

function createTacticalUniformTexture(
  scene: Scene,
  name: string,
  team: 'attacker' | 'defender',
  kind: 'torso' | 'head' | 'limb',
): DynamicTexture {
  const tex = new DynamicTexture(name, { width: 128, height: 128 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;

  if (team === 'attacker') {
    // Matte SWAT Charcoal-Navy BDU + Cordura Plate Carrier + Matte Combat Helmet & Balaclava (matching swat_operator.glb)
    ctx.fillStyle = kind === 'head' ? '#1e2228' : kind === 'torso' ? '#242931' : '#282e37';
    ctx.fillRect(0, 0, 128, 128);
    // Subtle ripstop weave
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 128; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 128);
      ctx.moveTo(0, i);
      ctx.lineTo(128, i);
      ctx.stroke();
    }
    if (kind === 'torso') {
      // Tactical MOLLE plate carrier webbing + matte charcoal rifle mag pouches
      ctx.fillStyle = '#1b1f25';
      ctx.fillRect(10, 12, 108, 102);
      ctx.fillStyle = '#2d333d';
      for (let row = 20; row <= 92; row += 14) {
        ctx.fillRect(14, row, 100, 7);
      }
      ctx.fillStyle = '#16191e';
      for (let col = 18; col <= 82; col += 32) {
        ctx.fillRect(col, 62, 26, 42);
      }
      // Subtle muted shoulder patch (no bright neon stripes!)
      ctx.fillStyle = '#2a4162';
      ctx.fillRect(20, 22, 24, 7);
    } else if (kind === 'head') {
      // Matte FAST ballistic helmet shell + dark smoked ballistic goggles + dark balaclava (zero glowing visor!)
      ctx.fillStyle = '#232830';
      ctx.fillRect(0, 0, 128, 56);
      ctx.fillStyle = '#13161b';
      ctx.fillRect(0, 56, 128, 72);
      ctx.fillStyle = '#2e3540';
      ctx.fillRect(24, 48, 80, 14);
      ctx.fillStyle = '#1a1e24';
      ctx.fillRect(30, 51, 30, 8);
      ctx.fillRect(68, 51, 30, 8);
    } else {
      // Matte BDU trousers, dark knee guards & combat boots
      ctx.fillStyle = '#181b20';
      ctx.fillRect(0, 86, 128, 42);
      ctx.fillStyle = '#20252d';
      ctx.fillRect(14, 40, 100, 20);
      ctx.fillStyle = '#323945';
      ctx.fillRect(14, 40, 100, 3);
    }
  } else {
    // Matte FSB Woodland Digital Camo + Olive Cordura Plate Carrier + Matte Olive Combat Helmet (matching fsb_operator.glb)
    ctx.fillStyle = kind === 'head' ? '#333b2c' : kind === 'torso' ? '#3d4431' : '#3a4630';
    ctx.fillRect(0, 0, 128, 128);
    const patches = [
      { x: 4, y: 8, w: 28, h: 18, c: '#27301f' },
      { x: 42, y: 4, w: 34, h: 20, c: '#545138' },
      { x: 84, y: 16, w: 32, h: 24, c: '#232b1c' },
      { x: 12, y: 40, w: 36, h: 22, c: '#4f5436' },
      { x: 60, y: 46, w: 42, h: 24, c: '#2b3422' },
      { x: 8, y: 80, w: 32, h: 26, c: '#222a1b' },
      { x: 52, y: 86, w: 38, h: 22, c: '#58543b' },
      { x: 94, y: 72, w: 28, h: 32, c: '#2e3825' },
    ];
    for (const p of patches) {
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x, p.y, p.w, p.h);
    }
    if (kind === 'torso') {
      ctx.fillStyle = '#323625';
      ctx.fillRect(10, 12, 108, 102);
      ctx.fillStyle = '#4a4c36';
      for (let row = 20; row <= 92; row += 14) {
        ctx.fillRect(14, row, 100, 7);
      }
      ctx.fillStyle = '#25291c';
      for (let col = 18; col <= 82; col += 32) {
        ctx.fillRect(col, 62, 26, 42);
      }
      ctx.fillStyle = '#753932';
      ctx.fillRect(80, 22, 22, 7);
    } else if (kind === 'head') {
      // Matte olive tactical helmet + charcoal balaclava + smoked tactical goggles
      ctx.fillStyle = '#343c2c';
      ctx.fillRect(0, 0, 128, 56);
      ctx.fillStyle = '#1b1f19';
      ctx.fillRect(0, 56, 128, 72);
      ctx.fillStyle = '#2c3128';
      ctx.fillRect(24, 48, 80, 14);
      ctx.fillStyle = '#171a15';
      ctx.fillRect(30, 51, 30, 8);
      ctx.fillRect(68, 51, 30, 8);
    } else {
      ctx.fillStyle = '#1e211a';
      ctx.fillRect(0, 88, 128, 40);
      ctx.fillStyle = '#3e422e';
      ctx.fillRect(14, 40, 100, 20);
    }
  }

  tex.update(true);
  return tex;
}

function buildSculptedTorsoTemplate(scene: Scene): Mesh {
  const parts: Mesh[] = [];
  // Rounded anatomical chest core (eliminates sharp cube silhouette!)
  const core = MeshBuilder.CreateCapsule('rag_t_core', { radius: 0.44, height: 0.96, tessellation: 10 }, scene);
  core.scaling.set(1.0, 1.0, 0.72);
  parts.push(core);
  // Front & rear armored ballistic plate carrier shells
  const frontPlate = MeshBuilder.CreateBox('rag_t_fp', { width: 0.74, height: 0.74, depth: 0.24 }, scene);
  frontPlate.position.set(0, 0.02, -0.32);
  parts.push(frontPlate);
  const backPack = MeshBuilder.CreateBox('rag_t_bp', { width: 0.66, height: 0.68, depth: 0.28 }, scene);
  backPack.position.set(0, 0.04, 0.34);
  parts.push(backPack);
  // Triple front rifle magazine pouches
  for (const px of [-0.22, 0, 0.22]) {
    const pouch = MeshBuilder.CreateBox(`rag_t_mag_${px}`, { width: 0.16, height: 0.28, depth: 0.14 }, scene);
    pouch.position.set(px, -0.18, -0.46);
    parts.push(pouch);
  }
  // Dual armored shoulder deltoid pads
  for (const sx of [-0.46, 0.46]) {
    const pad = MeshBuilder.CreateSphere(`rag_t_sh_${sx}`, { diameter: 0.34, segments: 8 }, scene);
    pad.position.set(sx, 0.34, 0);
    pad.scaling.set(0.85, 0.9, 1.05);
    parts.push(pad);
  }
  for (const p of parts) p.computeWorldMatrix(true);
  const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false)!;
  merged.name = 'ragdoll_unit_torso_tpl';
  merged.setEnabled(false);
  merged.isPickable = false;
  merged.checkCollisions = false;
  merged.metadata = { isWorldCollider: false, isRagdollTemplate: true };
  return merged;
}

function buildSculptedPelvisTemplate(scene: Scene): Mesh {
  const parts: Mesh[] = [];
  const core = MeshBuilder.CreateCylinder('rag_p_core', { diameterTop: 0.96, diameterBottom: 0.88, height: 0.92, tessellation: 10 }, scene);
  core.scaling.set(1.0, 1.0, 0.82);
  parts.push(core);
  // Tactical duty belt + side utility pouches
  const belt = MeshBuilder.CreateCylinder('rag_p_belt', { diameter: 1.04, height: 0.32, tessellation: 10 }, scene);
  belt.position.set(0, 0.24, 0);
  belt.scaling.set(1.0, 1.0, 0.88);
  parts.push(belt);
  for (const sx of [-0.48, 0.48]) {
    const holster = MeshBuilder.CreateBox(`rag_p_h_${sx}`, { width: 0.18, height: 0.46, depth: 0.32 }, scene);
    holster.position.set(sx, -0.05, -0.04);
    parts.push(holster);
  }
  for (const p of parts) p.computeWorldMatrix(true);
  const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false)!;
  merged.name = 'ragdoll_unit_pelvis_tpl';
  merged.setEnabled(false);
  merged.isPickable = false;
  merged.checkCollisions = false;
  merged.metadata = { isWorldCollider: false, isRagdollTemplate: true };
  return merged;
}

function buildSculptedHelmetTemplate(scene: Scene): Mesh {
  const parts: Mesh[] = [];
  // Balaclava head/jaw core
  const headCore = MeshBuilder.CreateSphere('rag_h_core', { diameter: 0.84, segments: 10 }, scene);
  headCore.scaling.set(0.92, 1.04, 0.96);
  headCore.position.set(0, -0.06, 0);
  parts.push(headCore);
  // Sculpted FAST ballistic combat helmet dome perched cleanly over upper cranium
  const dome = MeshBuilder.CreateSphere('rag_h_dome', { diameter: 1.04, segments: 10 }, scene);
  dome.scaling.set(1.02, 0.72, 1.08);
  dome.position.set(0, 0.16, 0.04);
  parts.push(dome);
  // Front NVG mount shroud + dual tactical comtac earpro muffs
  const nvgMount = MeshBuilder.CreateBox('rag_h_nvg', { width: 0.34, height: 0.22, depth: 0.24 }, scene);
  nvgMount.position.set(0, 0.22, -0.48);
  parts.push(nvgMount);
  for (const ex of [-0.46, 0.46]) {
    const ear = MeshBuilder.CreateCylinder(`rag_h_ear_${ex}`, { diameter: 0.28, height: 0.14, tessellation: 8 }, scene);
    ear.rotation.z = Math.PI * 0.5;
    ear.position.set(ex, -0.04, 0.02);
    parts.push(ear);
  }
  for (const p of parts) p.computeWorldMatrix(true);
  const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false)!;
  merged.name = 'ragdoll_unit_helmet_tpl';
  merged.setEnabled(false);
  merged.isPickable = false;
  merged.checkCollisions = false;
  merged.metadata = { isWorldCollider: false, isRagdollTemplate: true };
  return merged;
}

function getSharedRagdollResources(scene: Scene): SharedRagdollResources {
  const existing = SHARED_RAGDOLL_RES.get(scene);
  if (existing && !existing.unitTorso.isDisposed()) return existing;

  const makeMat = (
    name: string,
    team: 'attacker' | 'defender',
    kind: 'torso' | 'head' | 'limb',
    roughness: number,
  ): PBRMaterial => {
    const mat = new PBRMaterial(name, scene);
    mat.albedoColor = Color3.White();
    mat.albedoTexture = createTacticalUniformTexture(scene, `${name}_tex`, team, kind);
    mat.roughness = roughness;
    mat.metallic = 0.04;
    mat.usePhysicalLightFalloff = false;
    mat.environmentIntensity = 0.42;
    return mat;
  };

  const unitTorso = buildSculptedTorsoTemplate(scene);
  const unitPelvis = buildSculptedPelvisTemplate(scene);
  const unitHelmet = buildSculptedHelmetTemplate(scene);

  const unitCapsule = MeshBuilder.CreateCapsule(
    'ragdoll_unit_capsule_tpl',
    { radius: 0.5, height: 1.0, tessellation: 10, subdivisions: 2 },
    scene,
  );
  unitCapsule.setEnabled(false);
  unitCapsule.isPickable = false;
  unitCapsule.checkCollisions = false;
  unitCapsule.metadata = { isWorldCollider: false, isRagdollTemplate: true };

  const attacker: TeamRagdollPalette = {
    torsoMat: makeMat('rag_atk_vest_mat', 'attacker', 'torso', 0.88),
    headMat: makeMat('rag_atk_helmet_mat', 'attacker', 'head', 0.78),
    limbMat: makeMat('rag_atk_bdu_mat', 'attacker', 'limb', 0.90),
  };
  const defender: TeamRagdollPalette = {
    torsoMat: makeMat('rag_def_vest_mat', 'defender', 'torso', 0.88),
    headMat: makeMat('rag_def_helmet_mat', 'defender', 'head', 0.80),
    limbMat: makeMat('rag_def_bdu_mat', 'defender', 'limb', 0.90),
  };

  const makeThinBatch = (
    name: string,
    tpl: Mesh,
    mat: PBRMaterial,
    capacity: number,
  ): RagdollThinBatch => {
    const m = tpl.clone(name, null)!;
    m.setEnabled(true);
    m.isVisible = false;
    m.isPickable = false;
    m.checkCollisions = false;
    m.receiveShadows = true;
    m.alwaysSelectAsActiveMesh = true;
    m.material = mat;
    m.metadata = { isWorldCollider: false, isRagdoll: true, isRagdollThinMaster: true };
    const buf = new Float32Array(capacity * 16);
    m.thinInstanceSetBuffer('matrix', buf, 16, false);
    m.thinInstanceCount = 0;
    return { mesh: m, buf, capacity, count: 0 };
  };

  const makeTeamBatches = (prefix: string, pal: TeamRagdollPalette): TeamRagdollBatches => ({
    torso: makeThinBatch(`rag_ti_${prefix}_torso`, unitTorso, pal.torsoMat, 16),
    pelvis: makeThinBatch(`rag_ti_${prefix}_pelvis`, unitPelvis, pal.limbMat, 16),
    helmet: makeThinBatch(`rag_ti_${prefix}_helmet`, unitHelmet, pal.headMat, 16),
    capsule: makeThinBatch(`rag_ti_${prefix}_capsule`, unitCapsule, pal.limbMat, 96),
  });

  const attackerBatches = makeTeamBatches('atk', attacker);
  const defenderBatches = makeTeamBatches('def', defender);
  const allBatches: RagdollThinBatch[] = [
    attackerBatches.torso,
    attackerBatches.pelvis,
    attackerBatches.helmet,
    attackerBatches.capsule,
    defenderBatches.torso,
    defenderBatches.pelvis,
    defenderBatches.helmet,
    defenderBatches.capsule,
  ];

  const res: SharedRagdollResources = {
    unitTorso,
    unitPelvis,
    unitHelmet,
    unitCapsule,
    attacker,
    defender,
    batches: {
      attacker: attackerBatches,
      defender: defenderBatches,
    },
    allBatches,
    instances: new Set<HumanoidRagdoll>(),
  };
  SHARED_RAGDOLL_RES.set(scene, res);
  return res;
}

/**
 * Updates all 8 shared Thin-Instanced ragdoll master meshes from live Havok 6DoF part transforms (zero-GC).
 * Cuts active ragdoll draw calls from 9*N (36 for 4 corpses) down to <= 8 total across the entire scene!
 */
const BOUND_RAG_SCRATCH: HumanoidRagdoll[] = [];
const BOUND_RAG_DISTSQ_SCRATCH: number[] = [];

export function flushRagdollThinInstances(
  scene: Scene,
  cameraPos?: Vector3,
  cameraFwd?: Vector3,
): void {
  const shared = SHARED_RAGDOLL_RES.get(scene);
  if (!shared) return;

  const allBatches = shared.allBatches;
  for (let i = 0; i < allBatches.length; i++) {
    allBatches[i].count = 0;
  }

  let fx = 0;
  let fy = 0;
  let fz = 1;
  const hasCam = Boolean(cameraPos && cameraFwd);
  if (cameraFwd) {
    const fLen = Math.hypot(cameraFwd.x, cameraFwd.y, cameraFwd.z) || 1;
    fx = cameraFwd.x / fLen;
    fy = cameraFwd.y / fLen;
    fz = cameraFwd.z / fLen;
  }

  const MAX_VISIBLE_BOUND_RAGDOLLS = 2;
  let boundCount = 0;

  for (const rag of shared.instances) {
    if (!rag.isActive()) continue;
    if (rag.hasBoundVisualRig()) {
      if (!rag.isVisualVisible()) {
        rag.setBoundRigMenuHidden(true);
        continue;
      }
      if (hasCam && cameraPos) {
        const torso = rag.parts[1]?.mesh.position ?? rag.parts[0]?.mesh.position;
        if (torso) {
          const dx = torso.x - cameraPos.x;
          const dy = torso.y - cameraPos.y;
          const dz = torso.z - cameraPos.z;
          const distSq = dx * dx + dy * dy + dz * dz;
          if (distSq > 26 * 26) {
            rag.setBoundRigMenuHidden(true);
            continue;
          }
          if (distSq > 3.5 * 3.5) {
            const invDist = 1 / Math.sqrt(distSq);
            const dot = (dx * fx + dy * fy + dz * fz) * invDist;
            if (dot < 0.08) {
              rag.setBoundRigMenuHidden(true);
              continue;
            }
          }
          BOUND_RAG_SCRATCH[boundCount] = rag;
          BOUND_RAG_DISTSQ_SCRATCH[boundCount] = distSq;
          boundCount++;
          continue;
        }
      }
      rag.setBoundRigMenuHidden(false);
      rag.syncBoundVisualRig();
      continue;
    }
    if (!rag.isVisualVisible()) continue;
    const teamBatches = rag.team === 'defender' ? shared.batches.defender : shared.batches.attacker;
    for (let i = 0; i < rag.parts.length; i++) {
      const part = rag.parts[i];
      const batch = teamBatches[part.spec.shapeKind];
      if (batch.count >= batch.capacity) continue;
      const mat = part.mesh.computeWorldMatrix(true);
      batch.buf.set(mat.m, batch.count * 16);
      batch.count += 1;
    }
  }

  if (boundCount > 0) {
    const keep = boundCount < MAX_VISIBLE_BOUND_RAGDOLLS ? boundCount : MAX_VISIBLE_BOUND_RAGDOLLS;
    for (let k = 0; k < keep; k++) {
      let bestIdx = k;
      let bestD = BOUND_RAG_DISTSQ_SCRATCH[k];
      for (let j = k + 1; j < boundCount; j++) {
        if (BOUND_RAG_DISTSQ_SCRATCH[j] < bestD) {
          bestD = BOUND_RAG_DISTSQ_SCRATCH[j];
          bestIdx = j;
        }
      }
      if (bestIdx !== k) {
        const tmpR = BOUND_RAG_SCRATCH[k];
        BOUND_RAG_SCRATCH[k] = BOUND_RAG_SCRATCH[bestIdx];
        BOUND_RAG_SCRATCH[bestIdx] = tmpR;
        const tmpD = BOUND_RAG_DISTSQ_SCRATCH[k];
        BOUND_RAG_DISTSQ_SCRATCH[k] = BOUND_RAG_DISTSQ_SCRATCH[bestIdx];
        BOUND_RAG_DISTSQ_SCRATCH[bestIdx] = tmpD;
      }
      BOUND_RAG_SCRATCH[k].setBoundRigMenuHidden(false);
      BOUND_RAG_SCRATCH[k].syncBoundVisualRig();
    }
    for (let k = keep; k < boundCount; k++) {
      BOUND_RAG_SCRATCH[k].setBoundRigMenuHidden(true);
    }
  }

  for (let i = 0; i < allBatches.length; i++) {
    const b = allBatches[i];
    if (b.mesh.isDisposed()) continue;
    if (b.count > 0) {
      b.mesh.isVisible = true;
      b.mesh.thinInstanceCount = b.count;
      b.mesh.thinInstanceBufferUpdated('matrix');
    } else if (b.mesh.thinInstanceCount !== 0 || b.mesh.isVisible) {
      b.mesh.thinInstanceCount = 0;
      b.mesh.isVisible = false;
    }
  }
}

/**
 * Hides (or restores) all active ragdoll thin-instance batches and bound ragdoll skeletal rigs while
 * a full-screen Main Menu overlay is open mid-match so Lobby draw calls stay <= 85 DC.
 */
export function setRagdollsHiddenForMenu(scene: Scene, hidden: boolean): void {
  const shared = SHARED_RAGDOLL_RES.get(scene);
  if (!shared) return;
  if (hidden) {
    for (let i = 0; i < shared.allBatches.length; i++) {
      const b = shared.allBatches[i];
      if (!b.mesh.isDisposed()) {
        b.mesh.thinInstanceCount = 0;
        b.mesh.isVisible = false;
      }
    }
    for (const rag of shared.instances) {
      rag.setBoundRigMenuHidden(true);
    }
  } else {
    for (const rag of shared.instances) {
      rag.setBoundRigMenuHidden(false);
    }
    flushRagdollThinInstances(scene);
  }
}

/** Pre-creates shared ragdoll template mesh and PBR materials at boot to eliminate mid-fight allocation & shader stalls. */
export function prewarmRagdollResources(scene: Scene): void {
  getSharedRagdollResources(scene);
}

/**
 * Poolable 11-body anatomically-constrained Havok physics humanoid ragdoll:
 * `pelvis`, `torso`, `head`, `armL`, `forearmL`, `armR`, `forearmR`, `thighL`, `shinL`, `thighR`, `shinR`
 * joined via 10 `Physics6DoFConstraint`s with real right-handed anatomical angular limits so corpses
 * tumble, bend knees/elbows, and sprawl naturally while driving all 16 major joints of the victim's
 * real textured Sketchfab `TacticalOperatorRig` (zero brick stiffness!).
 */
export class HumanoidRagdoll {
  public id: string;
  public team: 'attacker' | 'defender';
  public readonly parts: RagdollPart[] = [];
  private readonly scene: Scene;
  private readonly parkOrigin: Vector3;
  private readonly constraints: Physics6DoFConstraint[] = [];
  private readonly scratchPos = new Vector3();
  private readonly scratchQuat = new Quaternion();
  private readonly scratchImp = new Vector3();
  private readonly scratchAngVel = new Vector3();
  private readonly scratchDiff = new Vector3();
  private readonly scratchArticulatedPose: ArticulatedRagdollPose = {
    pelvisPos: new Vector3(),
    pelvis: Quaternion.Identity(),
    torso: Quaternion.Identity(),
    head: Quaternion.Identity(),
    armL: Quaternion.Identity(),
    forearmL: Quaternion.Identity(),
    armR: Quaternion.Identity(),
    forearmR: Quaternion.Identity(),
    thighL: Quaternion.Identity(),
    shinL: Quaternion.Identity(),
    thighR: Quaternion.Identity(),
    shinR: Quaternion.Identity(),
  };
  private boundVisualRig: TacticalOperatorRig | null = null;
  private active = false;
  private visualVisible = true;
  private age = 0;
  private disposed = false;

  constructor(scene: Scene, slotIndex: number, initialOpts?: RagdollSpawnOptions) {
    this.scene = scene;
    this.id = initialOpts?.id ?? `ragdoll_pool_${slotIndex}`;
    this.team = initialOpts?.team === 'defender' ? 'defender' : 'attacker';
    this.parkOrigin = new Vector3(0, -40 - slotIndex * 5, 0);

    const shared = getSharedRagdollResources(scene);
    shared.instances.add(this);

    const makePart = (spec: RagdollPartSpec): RagdollPart => {
      // Invisible lightweight Havok physics rigid body driving real skinned TacticalOperatorRig bones!
      const m = MeshBuilder.CreateBox(`rag_slot${slotIndex}_${spec.name}`, { size: 1.0 }, scene);
      m.setEnabled(true);
      m.isVisible = false;
      m.scaling.set(spec.w, spec.h, spec.d);
      m.position.set(
        this.parkOrigin.x + spec.lx,
        this.parkOrigin.y + spec.ly,
        this.parkOrigin.z + spec.lz,
      );
      m.rotationQuaternion = Quaternion.Identity();
      m.isPickable = false;
      m.checkCollisions = false;
      m.metadata = { isWorldCollider: false, isRagdoll: true };
      m.computeWorldMatrix(true);

      const agg = new PhysicsAggregate(
        m,
        PhysicsShapeType.BOX,
        { mass: spec.mass, friction: 0.64, restitution: 0.14 },
        scene,
      );
      // Responsive fluid ragdoll damping (limbs swing, fold, and settle naturally instead of stiffening!)
      agg.body.setLinearDamping(0.28);
      agg.body.setAngularDamping(0.72);
      agg.body.setPrestepType(PhysicsPrestepType.TELEPORT);
      agg.body.disablePreStep = true;
      // Collide ONLY with world architecture (never self-collide ragdoll limbs or trap player capsule!)
      agg.shape.filterMembershipMask = CollisionLayer.DEBRIS;
      agg.shape.filterCollideMask =
        CollisionLayer.WORLD_STATIC | CollisionLayer.SOFT_WALL | CollisionLayer.BARRICADE;

      const part: RagdollPart = { name: spec.name, spec, mesh: m, agg };
      this.parts.push(part);
      return part;
    };

    const byName = new Map<string, RagdollPart>();
    for (const spec of PART_SPECS) {
      byName.set(spec.name, makePart(spec));
    }

    const pelvis = byName.get('pelvis')!;
    const torso = byName.get('torso')!;
    const head = byName.get('head')!;
    const armL = byName.get('armL')!;
    const forearmL = byName.get('forearmL')!;
    const armR = byName.get('armR')!;
    const forearmR = byName.get('forearmR')!;
    const thighL = byName.get('thighL')!;
    const shinL = byName.get('shinL')!;
    const thighR = byName.get('thighR')!;
    const shinR = byName.get('shinR')!;

    const linkAnatomical = (
      parent: RagdollPart,
      child: RagdollPart,
      pivotA: Vector3,
      pivotB: Vector3,
      angX: [number, number],
      angY: [number, number],
      angZ: [number, number],
    ) => {
      const c = new Physics6DoFConstraint(
        {
          pivotA,
          pivotB,
          axisA: new Vector3(1, 0, 0),
          axisB: new Vector3(1, 0, 0),
          perpAxisA: new Vector3(0, 1, 0),
          perpAxisB: new Vector3(0, 1, 0),
          collision: false,
        },
        [
          { axis: PhysicsConstraintAxis.LINEAR_X, minLimit: 0, maxLimit: 0 },
          { axis: PhysicsConstraintAxis.LINEAR_Y, minLimit: 0, maxLimit: 0 },
          { axis: PhysicsConstraintAxis.LINEAR_Z, minLimit: 0, maxLimit: 0 },
          { axis: PhysicsConstraintAxis.ANGULAR_X, minLimit: angX[0], maxLimit: angX[1] },
          { axis: PhysicsConstraintAxis.ANGULAR_Y, minLimit: angY[0], maxLimit: angY[1] },
          { axis: PhysicsConstraintAxis.ANGULAR_Z, minLimit: angZ[0], maxLimit: angZ[1] },
        ],
        scene,
      );
      parent.agg.body.addConstraint(child.agg.body, c);
      c.isCollisionsEnabled = false;
      this.constraints.push(c);
    };

    // Verified right-handed anatomical joint limits (Forward = -Z, Right = +X, Up = +Y):
    // - Spine: -X bends chest forward, +X arches backward
    // - Shoulders: full ball-socket sprawl; Elbows: +X bends forearm forward toward -Z
    // - Hips: +X lifts thigh forward toward -Z; Knees: -X bends shin backward toward +Z!
    linkAnatomical(pelvis, torso, new Vector3(0, 0.11, 0), new Vector3(0, -0.22, 0), [-0.85, 0.65], [-0.55, 0.55], [-0.52, 0.52]);
    linkAnatomical(torso, head, new Vector3(0, 0.23, 0), new Vector3(0, -0.13, 0), [-0.75, 0.72], [-0.75, 0.75], [-0.55, 0.55]);
    linkAnatomical(torso, armL, new Vector3(-0.23, 0.17, 0), new Vector3(0, 0.13, 0), [-1.45, 1.85], [-0.95, 0.95], [-1.75, 0.45]);
    linkAnatomical(armL, forearmL, new Vector3(0, -0.14, 0), new Vector3(0, 0.14, 0), [0.0, 2.05], [-0.25, 0.25], [-0.15, 0.15]);
    linkAnatomical(torso, armR, new Vector3(0.23, 0.17, 0), new Vector3(0, 0.13, 0), [-1.45, 1.85], [-0.95, 0.95], [-0.45, 1.75]);
    linkAnatomical(armR, forearmR, new Vector3(0, -0.14, 0), new Vector3(0, 0.14, 0), [0.0, 2.05], [-0.25, 0.25], [-0.15, 0.15]);
    linkAnatomical(pelvis, thighL, new Vector3(-0.11, -0.09, 0), new Vector3(0, 0.20, 0), [-0.55, 1.60], [-0.45, 0.45], [-0.75, 0.25]);
    linkAnatomical(thighL, shinL, new Vector3(0, -0.21, 0), new Vector3(0, 0.21, 0), [-2.15, 0.05], [-0.12, 0.12], [-0.10, 0.10]);
    linkAnatomical(pelvis, thighR, new Vector3(0.11, -0.09, 0), new Vector3(0, 0.20, 0), [-0.55, 1.60], [-0.45, 0.45], [-0.25, 0.75]);
    linkAnatomical(thighR, shinR, new Vector3(0, -0.21, 0), new Vector3(0, 0.21, 0), [-2.15, 0.05], [-0.12, 0.12], [-0.10, 0.10]);

    if (initialOpts) {
      this.activate(initialOpts);
    } else {
      this.deactivate();
    }
  }

  private getPlugin(): HavokPlugin | null {
    const engine = this.scene.getPhysicsEngine();
    return engine ? (engine.getPhysicsPlugin() as HavokPlugin) : null;
  }

  public isActive(): boolean {
    return this.active && !this.disposed;
  }

  public isVisualVisible(): boolean {
    return this.visualVisible;
  }

  public hasBoundVisualRig(): boolean {
    return this.boundVisualRig !== null;
  }

  private unbindVisualRig(): void {
    const rig = this.boundVisualRig;
    if (!rig) return;
    this.boundVisualRig = null;
    rig.exitRagdollVisualMode(false);
  }

  /** Synchronizes all 16 major skeleton joints of the bound operator rig from all 11 live Havok bodies (zero-GC). */
  public syncBoundVisualRig(): void {
    if (!this.active || !this.boundVisualRig || !this.visualVisible) return;
    if (this.parts.length < 11) return;

    const p = this.parts;
    const pose = this.scratchArticulatedPose;
    pose.pelvisPos.copyFrom(p[0].mesh.position);
    if (p[0].mesh.rotationQuaternion) pose.pelvis.copyFrom(p[0].mesh.rotationQuaternion);
    if (p[1].mesh.rotationQuaternion) pose.torso.copyFrom(p[1].mesh.rotationQuaternion);
    if (p[2].mesh.rotationQuaternion) pose.head.copyFrom(p[2].mesh.rotationQuaternion);
    if (p[3].mesh.rotationQuaternion) pose.armL.copyFrom(p[3].mesh.rotationQuaternion);
    if (p[4].mesh.rotationQuaternion) pose.forearmL.copyFrom(p[4].mesh.rotationQuaternion);
    if (p[5].mesh.rotationQuaternion) pose.armR.copyFrom(p[5].mesh.rotationQuaternion);
    if (p[6].mesh.rotationQuaternion) pose.forearmR.copyFrom(p[6].mesh.rotationQuaternion);
    if (p[7].mesh.rotationQuaternion) pose.thighL.copyFrom(p[7].mesh.rotationQuaternion);
    if (p[8].mesh.rotationQuaternion) pose.shinL.copyFrom(p[8].mesh.rotationQuaternion);
    if (p[9].mesh.rotationQuaternion) pose.thighR.copyFrom(p[9].mesh.rotationQuaternion);
    if (p[10].mesh.rotationQuaternion) pose.shinR.copyFrom(p[10].mesh.rotationQuaternion);

    this.boundVisualRig.syncFromArticulatedRagdoll(pose);
  }

  /**
   * Teleports this pooled ragdoll directly into the eliminated operator's exact metric pose,
   * wakes its 11 Havok bodies, binds the real textured operator rig if supplied, and applies
   * visceral killing-shot linear + angular torque momentum so limbs fold and tumble authentically!
   */
  public activate(opts: RagdollSpawnOptions): void {
    if (this.disposed) return;
    this.unbindVisualRig();
    this.id = opts.id;
    this.team = opts.team === 'defender' ? 'defender' : 'attacker';
    this.age = 0;
    this.active = true;
    this.visualVisible = true;

    const base = opts.footPosition;
    const cosY = Math.cos(opts.yawRad);
    const sinY = Math.sin(opts.yawRad);
    Quaternion.FromEulerAnglesToRef(0, opts.yawRad, 0, this.scratchQuat);
    const plugin = this.getPlugin();

    for (let i = 0; i < this.parts.length; i++) {
      const part = this.parts[i];
      const s = part.spec;
      part.mesh.position.set(
        base.x + s.lx * cosY + s.lz * sinY,
        base.y + s.ly,
        base.z - s.lx * sinY + s.lz * cosY,
      );
      if (part.mesh.rotationQuaternion) {
        part.mesh.rotationQuaternion.copyFrom(this.scratchQuat);
      } else {
        part.mesh.rotationQuaternion = this.scratchQuat.clone();
      }
      part.mesh.setEnabled(true);
      part.mesh.computeWorldMatrix(true);

      const body = part.agg.body;
      body.setGravityFactor(1);
      body.disableSync = false;
      if (plugin) {
        body.setPrestepType(PhysicsPrestepType.TELEPORT);
        plugin.setPhysicsBodyTransformation(body, part.mesh);
        body.setPrestepType(PhysicsPrestepType.DISABLED);
        plugin.setActivationControl(body, PhysicsActivationControl.SIMULATION_CONTROLLED);
      }
      // Subtle asymmetric initial collapse jitter so legs buckle and arms separate naturally on frame 1!
      const limbJitter = i >= 3 ? ((i % 2 === 0 ? 1 : -1) * 0.42) : 0;
      this.scratchPos.set(
        opts.impulseDir.x * 0.65 + limbJitter * cosY,
        -0.25,
        opts.impulseDir.z * 0.65 - limbJitter * sinY,
      );
      body.setLinearVelocity(this.scratchPos);
      body.setAngularVelocity(ZERO_VEC);
    }

    const pelvis = this.parts[0];
    const torso = this.parts[1];
    const head = this.parts[2];
    const armL = this.parts[3];
    const armR = this.parts[5];
    const thighL = this.parts[7];
    const shinL = this.parts[8];
    const shinR = this.parts[10];

    const strength = Math.min(23, Math.max(10, opts.impulseStrength));
    const dir = opts.impulseDir;
    const hitPart = opts.hitZone === 'head' ? head : opts.hitZone === 'limb' ? thighL : torso;

    // 1. Primary impact impulse on exact struck body zone (capped against wall-tunneling while keeping visceral punch!)
    const primaryScale = opts.hitZone === 'head' ? 0.78 : 0.96;
    this.scratchImp.set(
      dir.x * strength * primaryScale,
      Math.max(0.06, dir.y * 0.35 + 0.14) * strength * 0.36,
      dir.z * strength * primaryScale,
    );
    hitPart.agg.body.applyImpulse(this.scratchImp, hitPart.mesh.position);

    // 2. Follow-through chest/pelvis momentum + opposing leg buckle so corpse folds instead of tipping like a statue!
    this.scratchImp.set(
      dir.x * strength * 0.64,
      Math.max(0.04, dir.y * 0.25 + 0.08) * strength * 0.22,
      dir.z * strength * 0.64,
    );
    torso.agg.body.applyImpulse(this.scratchImp, torso.mesh.position);

    // Counter-drag on shins sweeps feet underneath the falling torso so knees fold dramatically
    this.scratchImp.set(-dir.x * strength * 0.14, 0.28, -dir.z * strength * 0.14);
    shinL.agg.body.applyImpulse(this.scratchImp, shinL.mesh.position);
    shinR.agg.body.applyImpulse(this.scratchImp, shinR.mesh.position);

    // Outward arm fling + chest spin torque so every elimination produces a distinct organic silhouette
    const spinSign = ((base.x * 13.7 + base.z * 7.3) % 2 >= 0 ? 1 : -1);
    this.scratchAngVel.set(-dir.z * 3.2, spinSign * 2.3, dir.x * 3.2);
    torso.agg.body.setAngularVelocity(this.scratchAngVel);
    this.scratchAngVel.set(-dir.z * 4.4, spinSign * 2.9, dir.x * 4.4);
    head.agg.body.setAngularVelocity(this.scratchAngVel);
    this.scratchAngVel.set(1.5, -2.0, -3.2);
    armL.agg.body.setAngularVelocity(this.scratchAngVel);
    this.scratchAngVel.set(1.5, 2.0, 3.2);
    armR.agg.body.setAngularVelocity(this.scratchAngVel);
    this.scratchAngVel.set(-dir.z * 1.3, -spinSign * 1.0, dir.x * 1.3);
    pelvis.agg.body.setAngularVelocity(this.scratchAngVel);

    // Clamp post-impulse linear speed on every body <= 5.8 m/s to eliminate wall penetration tunneling
    for (let i = 0; i < this.parts.length; i++) {
      this.parts[i].agg.body.getLinearVelocityToRef(this.scratchPos);
      const spd = this.scratchPos.length();
      if (spd > 5.8) {
        this.scratchPos.scaleInPlace(5.8 / spd);
        this.parts[i].agg.body.setLinearVelocity(this.scratchPos);
      }
    }

    if (opts.visualRig) {
      const rig = opts.visualRig;
      this.boundVisualRig = rig;
      rig.enterRagdollVisualMode(() => {
        if (this.boundVisualRig === rig) {
          this.boundVisualRig = null;
          // Park Havok ragdoll immediately on external respawn/dispose so primitive fallback never flashes!
          if (this.active && !this.disposed) {
            this.deactivate();
          }
        }
      });
      this.syncBoundVisualRig();
    }
  }

  /** Parks this pooled ragdoll inactive underground with zero Havok solver overhead. */
  public deactivate(): void {
    if (this.disposed) return;
    this.unbindVisualRig();
    this.active = false;
    this.visualVisible = false;
    this.age = 0;
    const plugin = this.getPlugin();
    this.scratchQuat.set(0, 0, 0, 1);

    for (let i = 0; i < this.parts.length; i++) {
      const part = this.parts[i];
      const s = part.spec;
      part.mesh.setEnabled(false);
      part.mesh.position.set(
        this.parkOrigin.x + s.lx,
        this.parkOrigin.y + s.ly,
        this.parkOrigin.z + s.lz,
      );
      part.mesh.rotationQuaternion?.copyFrom(this.scratchQuat);
      part.mesh.computeWorldMatrix(true);

      const body = part.agg.body;
      body.setLinearVelocity(ZERO_VEC);
      body.setAngularVelocity(ZERO_VEC);
      body.setGravityFactor(0);
      body.disableSync = true;
      if (plugin) {
        body.setPrestepType(PhysicsPrestepType.TELEPORT);
        plugin.setPhysicsBodyTransformation(body, part.mesh);
        body.setPrestepType(PhysicsPrestepType.DISABLED);
        plugin.setActivationControl(body, PhysicsActivationControl.ALWAYS_INACTIVE);
      }
    }
  }

  public setMeshesVisible(visible: boolean): void {
    if (this.disposed || !this.active) return;
    this.visualVisible = visible;
    if (this.boundVisualRig) {
      this.boundVisualRig.setRagdollKillcamPose(!visible);
      if (visible) {
        this.syncBoundVisualRig();
      }
      return;
    }
    flushRagdollThinInstances(this.scene);
  }

  public setBoundRigMenuHidden(hidden: boolean): void {
    if (this.disposed || !this.active || !this.boundVisualRig) return;
    this.boundVisualRig.setMenuHidden(hidden || !this.visualVisible);
  }

  public getHeadPosition(): Vector3 {
    const head = this.parts[2];
    return head ? head.mesh.position.clone() : Vector3.Zero();
  }

  public getTorsoPosition(): Vector3 {
    const torso = this.parts[1];
    return torso ? torso.mesh.position.clone() : Vector3.Zero();
  }

  public getConstraintCount(): number {
    return this.constraints.length;
  }

  public applyBlastImpulse(blastCenter: Vector3, radius: number, peakImpulse: number): void {
    if (this.disposed || !this.active) return;
    for (let i = 0; i < this.parts.length; i++) {
      const part = this.parts[i];
      const pos = part.mesh.position;
      this.scratchDiff.copyFrom(pos).subtractInPlace(blastCenter);
      const dist = this.scratchDiff.length();
      if (dist > radius || dist < 0.001) continue;
      const f = (1 - dist / radius) * peakImpulse * 0.35;
      this.scratchPos.set(
        (this.scratchDiff.x / dist) * f,
        (this.scratchDiff.y / dist) * f + f * 0.45,
        (this.scratchDiff.z / dist) * f,
      );
      part.agg.body.applyImpulse(this.scratchPos, pos);
    }
  }

  public update(dt: number): void {
    if (!this.active) return;
    this.age += dt;
    this.syncBoundVisualRig();
  }

  public getAge(): number {
    return this.age;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.unbindVisualRig();
    this.disposed = true;
    this.active = false;
    this.visualVisible = false;
    const shared = SHARED_RAGDOLL_RES.get(this.scene);
    shared?.instances.delete(this);
    for (const c of this.constraints) c.dispose();
    for (const p of this.parts) {
      p.agg.dispose();
      p.mesh.dispose();
    }
    this.constraints.length = 0;
    this.parts.length = 0;
    flushRagdollThinInstances(this.scene);
  }
}
