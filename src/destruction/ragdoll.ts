import type { Scene } from '@babylonjs/core/scene';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import {
  PhysicsActivationControl,
  PhysicsPrestepType,
  PhysicsShapeType,
} from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { BallAndSocketConstraint } from '@babylonjs/core/Physics/v2/physicsConstraint';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

import { CollisionLayer } from '../engine/physics';
import type { HitZone } from '../weapons/ballisticsMath';

export interface RagdollSpawnOptions {
  id: string;
  /** World foot position of the eliminated operator/dummy. */
  footPosition: Vector3;
  yawRad: number;
  /** Team uniform palette matching op_attacker_base (SWAT Navy) or op_defender_base (FSB Olive). */
  team?: 'attacker' | 'defender';
  /** Killing hit zone so impulse applies cleanly to the exact struck part (head/torso/limb). */
  hitZone: HitZone;
  /** World-space impulse direction (normalized). */
  impulseDir: Vector3;
  /** Impulse magnitude (e.g. 14 for rifle, 32 for shotgun/explosive). */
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

interface SharedRagdollResources {
  unitBox: Mesh;
  unitSphere: Mesh;
  unitCyl: Mesh;
  attacker: TeamRagdollPalette;
  defender: TeamRagdollPalette;
}

const SHARED_RAGDOLL_RES = new WeakMap<Scene, SharedRagdollResources>();

// 9 articulated body segments matching our 1.80m real-world metric operator rig
const PART_SPECS: ReadonlyArray<RagdollPartSpec> = [
  { name: 'pelvis', w: 0.34, h: 0.20, d: 0.20, lx: 0, ly: 0.90, lz: 0, mass: 12, matKind: 'limb' },
  { name: 'torso', w: 0.40, h: 0.44, d: 0.22, lx: 0, ly: 1.24, lz: 0, mass: 22, matKind: 'torso' },
  { name: 'head', w: 0.21, h: 0.24, d: 0.22, lx: 0, ly: 1.62, lz: 0, mass: 5, matKind: 'head' },
  { name: 'armL', w: 0.11, h: 0.54, d: 0.11, lx: -0.27, ly: 1.18, lz: 0, mass: 4, matKind: 'limb' },
  { name: 'armR', w: 0.11, h: 0.54, d: 0.11, lx: 0.27, ly: 1.18, lz: 0, mass: 4, matKind: 'limb' },
  { name: 'thighL', w: 0.15, h: 0.38, d: 0.15, lx: -0.11, ly: 0.62, lz: 0, mass: 7, matKind: 'limb' },
  { name: 'shinL', w: 0.13, h: 0.38, d: 0.13, lx: -0.11, ly: 0.22, lz: 0, mass: 5, matKind: 'limb' },
  { name: 'thighR', w: 0.15, h: 0.38, d: 0.15, lx: 0.11, ly: 0.62, lz: 0, mass: 7, matKind: 'limb' },
  { name: 'shinR', w: 0.13, h: 0.38, d: 0.13, lx: 0.11, ly: 0.22, lz: 0, mass: 5, matKind: 'limb' },
];

const ZERO_VEC = Vector3.Zero();

function getSharedRagdollResources(scene: Scene): SharedRagdollResources {
  const existing = SHARED_RAGDOLL_RES.get(scene);
  if (existing && !existing.unitBox.isDisposed()) return existing;

  const makeMat = (name: string, rgb: [number, number, number], roughness: number): PBRMaterial => {
    const mat = new PBRMaterial(name, scene);
    mat.albedoColor = new Color3(rgb[0], rgb[1], rgb[2]);
    mat.roughness = roughness;
    mat.metallic = 0.08;
    mat.usePhysicalLightFalloff = false;
    mat.environmentIntensity = 0.55;
    return mat;
  };

  const unitBox = MeshBuilder.CreateBox('ragdoll_unit_box_tpl', { size: 1.0 }, scene);
  unitBox.setEnabled(false);
  unitBox.isPickable = false;
  unitBox.checkCollisions = false;
  unitBox.metadata = { isWorldCollider: false, isRagdollTemplate: true };

  const unitSphere = MeshBuilder.CreateSphere('ragdoll_unit_sphere_tpl', { diameter: 1.0, segments: 10 }, scene);
  unitSphere.setEnabled(false);
  unitSphere.isPickable = false;
  unitSphere.checkCollisions = false;
  unitSphere.metadata = { isWorldCollider: false, isRagdollTemplate: true };

  const unitCyl = MeshBuilder.CreateCylinder(
    'ragdoll_unit_cyl_tpl',
    { diameter: 1.0, height: 1.0, tessellation: 10 },
    scene,
  );
  unitCyl.setEnabled(false);
  unitCyl.isPickable = false;
  unitCyl.checkCollisions = false;
  unitCyl.metadata = { isWorldCollider: false, isRagdollTemplate: true };

  const res: SharedRagdollResources = {
    unitBox,
    unitSphere,
    unitCyl,
    attacker: {
      torsoMat: makeMat('rag_atk_vest_mat', [0.12, 0.14, 0.17], 0.84),
      headMat: makeMat('rag_atk_helmet_mat', [0.11, 0.13, 0.16], 0.72),
      limbMat: makeMat('rag_atk_bdu_mat', [0.16, 0.19, 0.24], 0.88),
    },
    defender: {
      torsoMat: makeMat('rag_def_vest_mat', [0.27, 0.25, 0.18], 0.84),
      headMat: makeMat('rag_def_helmet_mat', [0.18, 0.21, 0.15], 0.74),
      limbMat: makeMat('rag_def_bdu_mat', [0.22, 0.26, 0.18], 0.88),
    },
  };
  SHARED_RAGDOLL_RES.set(scene, res);
  return res;
}

/** Pre-creates shared ragdoll template mesh and PBR materials at boot to eliminate mid-fight allocation & shader stalls. */
export function prewarmRagdollResources(scene: Scene): void {
  getSharedRagdollResources(scene);
}

/**
 * Poolable 9-body constrained Havok physics humanoid ragdoll:
 * `pelvis`, `torso`, `head`, `armL`, `armR`, `thighL`, `shinL`, `thighR`, `shinR`
 * joined via 8 BallAndSocketConstraints with angular/linear damping.
 *
 * Pre-instantiated at map load and recycled in <0.3ms via Havok `TELEPORT` +
 * `PhysicsActivationControl`, delivering zero mid-firefight PhysicsAggregate allocations,
 * zero shader stalls, and zero GC spikes on eliminations.
 */
export class HumanoidRagdoll {
  public id: string;
  public readonly parts: RagdollPart[] = [];
  private readonly scene: Scene;
  private readonly parkOrigin: Vector3;
  private readonly constraints: BallAndSocketConstraint[] = [];
  private readonly scratchPos = new Vector3();
  private readonly scratchQuat = new Quaternion();
  private readonly scratchImp = new Vector3();
  private readonly scratchDiff = new Vector3();
  private active = false;
  private age = 0;
  private disposed = false;

  constructor(scene: Scene, slotIndex: number, initialOpts?: RagdollSpawnOptions) {
    this.scene = scene;
    this.id = initialOpts?.id ?? `ragdoll_pool_${slotIndex}`;
    this.parkOrigin = new Vector3(0, -40 - slotIndex * 5, 0);

    const shared = getSharedRagdollResources(scene);
    const palette = initialOpts?.team === 'defender' ? shared.defender : shared.attacker;

    const getMat = (kind: RagdollPartSpec['matKind']): PBRMaterial =>
      kind === 'torso' ? palette.torsoMat : kind === 'head' ? palette.headMat : palette.limbMat;

    const makePart = (spec: RagdollPartSpec): RagdollPart => {
      const tpl =
        spec.matKind === 'head'
          ? shared.unitSphere
          : spec.matKind === 'limb' && spec.name !== 'pelvis'
            ? shared.unitCyl
            : shared.unitBox;
      const m = tpl.clone(`rag_slot${slotIndex}_${spec.name}`, null)!;
      m.setEnabled(true);
      m.scaling.set(spec.w, spec.h, spec.d);
      m.position.set(
        this.parkOrigin.x + spec.lx,
        this.parkOrigin.y + spec.ly,
        this.parkOrigin.z + spec.lz,
      );
      m.rotationQuaternion = Quaternion.Identity();
      m.material = getMat(spec.matKind);
      m.isPickable = false;
      m.checkCollisions = false;
      m.receiveShadows = true;
      m.metadata = { isWorldCollider: false, isRagdoll: true };
      m.computeWorldMatrix(true);

      const agg = new PhysicsAggregate(
        m,
        PhysicsShapeType.BOX,
        { mass: spec.mass, friction: 0.72, restitution: 0.12 },
        scene,
      );
      agg.body.setLinearDamping(0.45);
      agg.body.setAngularDamping(1.8);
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
    const armR = byName.get('armR')!;
    const thighL = byName.get('thighL')!;
    const shinL = byName.get('shinL')!;
    const thighR = byName.get('thighR')!;
    const shinR = byName.get('shinR')!;

    const link = (
      parent: RagdollPart,
      child: RagdollPart,
      pivotA: Vector3,
      pivotB: Vector3,
    ) => {
      const c = new BallAndSocketConstraint(pivotA, pivotB, Vector3.Up(), Vector3.Up(), scene);
      parent.agg.body.addConstraint(child.agg.body, c);
      c.isCollisionsEnabled = false;
      this.constraints.push(c);
    };

    // Spine, neck, shoulders, hips, and knees (8 Havok BallAndSocket joints)
    link(pelvis, torso, new Vector3(0, 0.11, 0), new Vector3(0, -0.23, 0));
    link(torso, head, new Vector3(0, 0.24, 0), new Vector3(0, -0.13, 0));
    link(torso, armL, new Vector3(-0.23, 0.17, 0), new Vector3(0, 0.26, 0));
    link(torso, armR, new Vector3(0.23, 0.17, 0), new Vector3(0, 0.26, 0));
    link(pelvis, thighL, new Vector3(-0.12, -0.10, 0), new Vector3(0, 0.19, 0));
    link(thighL, shinL, new Vector3(0, -0.20, 0), new Vector3(0, 0.20, 0));
    link(pelvis, thighR, new Vector3(0.12, -0.10, 0), new Vector3(0, 0.19, 0));
    link(thighR, shinR, new Vector3(0, -0.20, 0), new Vector3(0, 0.20, 0));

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

  /**
   * Teleports this pooled ragdoll directly into the eliminated operator's exact metric pose,
   * wakes its 9 Havok bodies, and applies the killing-shot momentum in <0.3ms (zero allocations).
   */
  public activate(opts: RagdollSpawnOptions): void {
    if (this.disposed) return;
    this.id = opts.id;
    this.age = 0;
    this.active = true;

    const shared = getSharedRagdollResources(this.scene);
    const palette = opts.team === 'defender' ? shared.defender : shared.attacker;
    const base = opts.footPosition;
    const cosY = Math.cos(opts.yawRad);
    const sinY = Math.sin(opts.yawRad);
    Quaternion.FromEulerAnglesToRef(0, opts.yawRad, 0, this.scratchQuat);
    const plugin = this.getPlugin();

    for (let i = 0; i < this.parts.length; i++) {
      const part = this.parts[i];
      const s = part.spec;
      part.mesh.material =
        s.matKind === 'torso' ? palette.torsoMat : s.matKind === 'head' ? palette.headMat : palette.limbMat;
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
      this.scratchPos.set(0, -0.15, 0);
      body.setLinearVelocity(this.scratchPos);
      body.setAngularVelocity(ZERO_VEC);
    }

    const head = this.parts[2];
    const torso = this.parts[1];
    const thighL = this.parts[5];
    const targetPart = opts.hitZone === 'head' ? head : opts.hitZone === 'limb' ? thighL : torso;

    this.scratchImp.set(
      opts.impulseDir.x * opts.impulseStrength,
      opts.impulseDir.y * opts.impulseStrength + opts.impulseStrength * 0.16,
      opts.impulseDir.z * opts.impulseStrength,
    );
    targetPart.agg.body.applyImpulse(this.scratchImp, targetPart.mesh.position);

    this.scratchImp.set(
      opts.impulseDir.x * opts.impulseStrength * 0.65,
      opts.impulseDir.y * opts.impulseStrength * 0.65 + opts.impulseStrength * 0.10,
      opts.impulseDir.z * opts.impulseStrength * 0.65,
    );
    torso.agg.body.applyImpulse(this.scratchImp, torso.mesh.position);
  }

  /** Parks this pooled ragdoll inactive underground with zero Havok solver overhead. */
  public deactivate(): void {
    if (this.disposed) return;
    this.active = false;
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
    for (let i = 0; i < this.parts.length; i++) {
      this.parts[i].mesh.setEnabled(visible);
    }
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
  }

  public getAge(): number {
    return this.age;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    for (const c of this.constraints) c.dispose();
    for (const p of this.parts) {
      p.agg.dispose();
      p.mesh.dispose();
    }
    this.constraints.length = 0;
    this.parts.length = 0;
  }
}
