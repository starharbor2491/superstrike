import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import { CollisionLayer } from '../engine/physics';
import type { TacticalLightingRig } from '../engine/lighting';
import type { SurfaceMaterialId } from './materials';
import type { DestructionDebrisPool } from './debrisPool';

/**
 * Shatterable glass pane (windows, office partitions, monitor screens).
 * Breaks cleanly into flying reflective shards on first bullet (0.95x penetration),
 * melee strike, or blast wave and immediately removes its Havok collider.
 */
export class ShatterableGlassPane {
  public readonly id: string;
  public readonly mesh: Mesh;
  private aggregate: PhysicsAggregate | null = null;
  private shattered = false;
  private readonly mat: PBRMaterial;
  private readonly glassTex: DynamicTexture;
  private readonly debris: DestructionDebrisPool;
  private readonly floorY: number;

  constructor(
    scene: Scene,
    debris: DestructionDebrisPool,
    opts: {
      id: string;
      position: Vector3;
      width: number;
      height: number;
      thickness?: number;
      yawRad?: number;
      floorY?: number;
    },
  ) {
    this.id = opts.id;
    this.debris = debris;
    this.floorY = opts.floorY ?? 0.02;

    // Architectural glass texture with crisp perimeter bevel & subtle diagonal specular glare streaks
    this.glassTex = new DynamicTexture(`glass_tex_${this.id}`, { width: 256, height: 256 }, scene, true);
    this.glassTex.hasAlpha = true;
    const gctx = this.glassTex.getContext() as CanvasRenderingContext2D;
    gctx.clearRect(0, 0, 256, 256);
    gctx.fillStyle = 'rgba(135, 196, 224, 0.24)';
    gctx.fillRect(0, 0, 256, 256);
    // Diagonal architectural reflection streaks
    gctx.save();
    gctx.fillStyle = 'rgba(225, 244, 255, 0.26)';
    gctx.beginPath();
    gctx.moveTo(22, 0);
    gctx.lineTo(64, 0);
    gctx.lineTo(0, 128);
    gctx.lineTo(0, 80);
    gctx.closePath();
    gctx.fill();
    gctx.fillStyle = 'rgba(215, 240, 255, 0.16)';
    gctx.beginPath();
    gctx.moveTo(118, 0);
    gctx.lineTo(148, 0);
    gctx.lineTo(24, 256);
    gctx.lineTo(0, 256);
    gctx.closePath();
    gctx.fill();
    gctx.fillStyle = 'rgba(225, 244, 255, 0.20)';
    gctx.beginPath();
    gctx.moveTo(212, 0);
    gctx.lineTo(234, 0);
    gctx.lineTo(112, 256);
    gctx.lineTo(90, 256);
    gctx.closePath();
    gctx.fill();
    gctx.restore();
    // Subtle inner gasket highlight along frame border
    gctx.strokeStyle = 'rgba(205, 232, 248, 0.42)';
    gctx.lineWidth = 6;
    gctx.strokeRect(3, 3, 250, 250);
    this.glassTex.update(true);

    this.mat = new PBRMaterial(`glass_mat_${this.id}`, scene);
    this.mat.albedoTexture = this.glassTex;
    this.mat.useAlphaFromAlbedoTexture = true;
    this.mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.mat.roughness = 0.06;
    this.mat.metallic = 0.14;
    this.mat.usePhysicalLightFalloff = false;

    this.mesh = MeshBuilder.CreateBox(
      `glass_pane_${this.id}`,
      { width: opts.width, height: opts.height, depth: opts.thickness ?? 0.024 },
      scene,
    );
    this.mesh.position.copyFrom(opts.position);
    this.mesh.rotationQuaternion = Quaternion.FromEulerAngles(0, opts.yawRad ?? 0, 0);
    this.mesh.material = this.mat;
    this.mesh.isPickable = true;
    this.mesh.checkCollisions = true;
    this.mesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'glass' as SurfaceMaterialId,
      glassPane: this,
    };

    this.aggregate = new PhysicsAggregate(
      this.mesh,
      PhysicsShapeType.BOX,
      { mass: 0, friction: 0.3 },
      scene,
    );
    this.aggregate.shape.filterMembershipMask = CollisionLayer.GLASS | CollisionLayer.WORLD_STATIC;
  }

  public isShattered(): boolean {
    return this.shattered;
  }

  public shatter(impactPoint?: Vector3, impulseDir?: Vector3): boolean {
    if (this.shattered) return false;
    this.shattered = true;
    this.mesh.setEnabled(false);
    this.mesh.isPickable = false;
    this.mesh.checkCollisions = false;
    this.aggregate?.dispose();
    this.aggregate = null;

    const p = impactPoint ?? this.mesh.position;
    const dir = impulseDir ?? new Vector3(0, 0.25, 1);
    this.debris.spawnBurst('glass', p, dir, 26, 5.4, this.floorY, 1.15);
    this.debris.spawnBurst('glass', this.mesh.position, dir.scale(-0.6), 14, 3.6, this.floorY, 1.0);
    return true;
  }

  public dispose(): void {
    this.aggregate?.dispose();
    this.mesh.dispose();
    this.mat.dispose();
    this.glassTex.dispose();
  }
}

export type ClutterKind = 'office_chair' | 'monitor' | 'crate' | 'extinguisher';

/**
 * Dynamic Havok rigid-body clutter props (swivel chairs, monitors, boxes, and
 * rupturable CO2 fire extinguishers) responding physically to gunfire and blast waves.
 */
export class DynamicClutterProp {
  public readonly id: string;
  public readonly kind: ClutterKind;
  public readonly mesh: Mesh;
  public readonly aggregate: PhysicsAggregate;
  private readonly debris: DestructionDebrisPool;
  private readonly initialPos: Vector3;
  private ruptured = false;
  private readonly mat: PBRMaterial;

  constructor(
    scene: Scene,
    debris: DestructionDebrisPool,
    opts: {
      id: string;
      kind: ClutterKind;
      position: Vector3;
      yawRad?: number;
    },
  ) {
    this.id = opts.id;
    this.kind = opts.kind;
    this.debris = debris;
    this.initialPos = opts.position.clone();

    const spec = DynamicClutterProp.getSpec(opts.kind);
    this.mat = new PBRMaterial(`clutter_mat_${this.id}`, scene);
    this.mat.albedoColor = new Color3(spec.color[0], spec.color[1], spec.color[2]);
    this.mat.roughness = spec.roughness;
    this.mat.metallic = spec.metallic;
    this.mat.usePhysicalLightFalloff = false;

    if (opts.kind === 'extinguisher') {
      const body = MeshBuilder.CreateCylinder(
        `clutter_ext_body_${this.id}`,
        { diameter: 0.17, height: 0.56, tessellation: 14 },
        scene,
      );
      body.material = this.mat;
      const nozzle = MeshBuilder.CreateBox(
        `clutter_ext_nozzle_${this.id}`,
        { width: 0.08, height: 0.08, depth: 0.14 },
        scene,
      );
      nozzle.position.set(0, 0.31, 0.03);
      nozzle.material = this.mat;
      this.mesh = Mesh.MergeMeshes([body, nozzle], true, true, undefined, false, false)!;
      this.mesh.name = `clutter_${this.id}`;
    } else if (opts.kind === 'office_chair') {
      const seat = MeshBuilder.CreateBox(
        `clutter_seat_${this.id}`,
        { width: 0.52, height: 0.09, depth: 0.50 },
        scene,
      );
      seat.position.set(0, 0.04, 0);
      const back = MeshBuilder.CreateBox(
        `clutter_back_${this.id}`,
        { width: 0.48, height: 0.56, depth: 0.08 },
        scene,
      );
      back.position.set(0, 0.34, -0.22);
      const base = MeshBuilder.CreateCylinder(
        `clutter_base_${this.id}`,
        { diameter: 0.48, height: 0.42, tessellation: 10 },
        scene,
      );
      base.position.set(0, -0.22, 0);
      this.mesh = Mesh.MergeMeshes([seat, back, base], true, true, undefined, false, false)!;
      this.mesh.name = `clutter_${this.id}`;
    } else {
      this.mesh = MeshBuilder.CreateBox(
        `clutter_${this.id}`,
        { width: spec.size[0], height: spec.size[1], depth: spec.size[2] },
        scene,
      );
    }

    this.mesh.position.copyFrom(opts.position);
    this.mesh.rotationQuaternion = Quaternion.FromEulerAngles(0, opts.yawRad ?? 0, 0);
    this.mesh.material = this.mat;
    this.mesh.receiveShadows = true;
    this.mesh.isPickable = true;
    this.mesh.checkCollisions = false;
    this.mesh.metadata = {
      isWorldCollider: false,
      surfaceMaterial: spec.surfaceMaterial,
      clutterProp: this,
    };

    const shapeType = opts.kind === 'extinguisher' ? PhysicsShapeType.CYLINDER : PhysicsShapeType.BOX;
    this.aggregate = new PhysicsAggregate(
      this.mesh,
      shapeType,
      { mass: spec.mass, restitution: spec.restitution, friction: 0.55 },
      scene,
    );
    this.aggregate.shape.filterMembershipMask = CollisionLayer.DEBRIS;
    this.aggregate.shape.filterCollideMask =
      CollisionLayer.WORLD_STATIC | CollisionLayer.SOFT_WALL | CollisionLayer.BARRICADE | CollisionLayer.DEBRIS;
  }

  private static getSpec(kind: ClutterKind): {
    size: [number, number, number];
    mass: number;
    restitution: number;
    color: [number, number, number];
    roughness: number;
    metallic: number;
    surfaceMaterial: SurfaceMaterialId;
  } {
    switch (kind) {
      case 'extinguisher':
        return {
          size: [0.18, 0.62, 0.18],
          mass: 4.2,
          restitution: 0.35,
          color: [0.84, 0.14, 0.12],
          roughness: 0.32,
          metallic: 0.52,
          surfaceMaterial: 'thin_metal',
        };
      case 'office_chair':
        return {
          size: [0.54, 0.90, 0.52],
          mass: 8.5,
          restitution: 0.25,
          color: [0.16, 0.20, 0.26],
          roughness: 0.68,
          metallic: 0.24,
          surfaceMaterial: 'furniture',
        };
      case 'monitor':
        return {
          size: [0.54, 0.34, 0.08],
          mass: 2.6,
          restitution: 0.22,
          color: [0.12, 0.14, 0.18],
          roughness: 0.28,
          metallic: 0.40,
          surfaceMaterial: 'glass',
        };
      case 'crate':
      default:
        return {
          size: [0.48, 0.36, 0.44],
          mass: 5.0,
          restitution: 0.2,
          color: [0.58, 0.42, 0.24],
          roughness: 0.78,
          metallic: 0.05,
          surfaceMaterial: 'furniture',
        };
    }
  }

  public isRuptured(): boolean {
    return this.ruptured;
  }

  public getDisplacementFromStart(): number {
    return Vector3.Distance(this.mesh.position, this.initialPos);
  }

  public applyBulletImpulse(hitPoint: Vector3, rayDir: Vector3, forceScalar = 16): void {
    const impulse = rayDir.scale(forceScalar);
    impulse.y += forceScalar * 0.18;
    this.aggregate.body.applyImpulse(impulse, hitPoint);

    if (this.kind === 'monitor') {
      this.debris.spawnBurst('glass', hitPoint, rayDir.scale(-1), 12, 4.2, 0.02);
    } else if (this.kind === 'extinguisher') {
      this.ruptureExtinguisher(hitPoint, rayDir);
    }
  }

  public applyBlastImpulse(blastCenter: Vector3, radius: number, peakImpulse: number): void {
    const pos = this.mesh.position;
    const diff = pos.subtract(blastCenter);
    const dist = diff.length();
    if (dist > radius || dist < 0.001) return;
    const falloff = 1 - dist / radius;
    const dir = diff.scale(1 / dist);
    const imp = dir.scale(peakImpulse * falloff);
    imp.y += peakImpulse * falloff * 0.55;
    this.aggregate.body.applyImpulse(imp, pos.add(new Vector3(0.08, 0.12, -0.06)));

    if (this.kind === 'extinguisher') {
      this.ruptureExtinguisher(pos, dir);
    }
  }

  public ruptureExtinguisher(hitPoint: Vector3, rayDir: Vector3): boolean {
    if (this.kind !== 'extinguisher' || this.ruptured) return false;
    this.ruptured = true;
    // Spin canister sharply & release pressurized 7-second soft volumetric CO2 vision-obscuring plume
    const kick = new Vector3(-rayDir.x * 22, 10, -rayDir.z * 22);
    this.aggregate.body.applyImpulse(kick, hitPoint.add(new Vector3(0, 0.18, 0)));
    this.debris.spawnBurst('spark', hitPoint, rayDir.scale(-1), 10, 5.5, 0.02);
    const plumeOrigin = new Vector3(
      this.mesh.position.x,
      Math.min(this.mesh.position.y, 0.88),
      this.mesh.position.z,
    );
    this.debris.spawnSmokePlume(plumeOrigin, 7.0, 1.32, [0.84, 0.89, 0.95]);
    return true;
  }

  public dispose(): void {
    this.aggregate.dispose();
    this.mesh.dispose();
    this.mat.dispose();
  }
}

/**
 * Shootable interior lamp/overhead fixture linked directly to a ClusteredLightContainer light.
 * Shooting shatters the glass diffuser, extinguishes its bright fluorescent glow & halo, and dynamically darkens the room!
 */
export class ShootableLightFixture {
  public readonly id: string;
  public readonly lightId: string;
  public readonly root: TransformNode;
  public readonly housingMesh: Mesh;
  public readonly bulbMesh: Mesh;
  private readonly haloMesh: Mesh;
  private readonly bulbMat: StandardMaterial;
  private readonly haloMat: StandardMaterial;
  private readonly haloTex: DynamicTexture;
  private readonly housingMat: PBRMaterial;
  private readonly lightingRig: TacticalLightingRig;
  private readonly debris: DestructionDebrisPool;
  private intact = true;

  constructor(
    scene: Scene,
    lightingRig: TacticalLightingRig,
    debris: DestructionDebrisPool,
    opts: {
      id: string;
      lightId: string;
      position: Vector3;
      color?: Color3;
    },
  ) {
    this.id = opts.id;
    this.lightId = opts.lightId;
    this.lightingRig = lightingRig;
    this.debris = debris;

    this.root = new TransformNode(`shootable_light_${this.id}`, scene);
    this.root.position.copyFrom(opts.position);

    this.housingMat = new PBRMaterial(`light_housing_${this.id}`, scene);
    this.housingMat.albedoColor = new Color3(0.18, 0.20, 0.24);
    this.housingMat.roughness = 0.42;
    this.housingMat.metallic = 0.72;
    this.housingMat.usePhysicalLightFalloff = false;

    const baseCol = opts.color ?? new Color3(1.0, 0.96, 0.86);
    this.bulbMat = new StandardMaterial(`light_bulb_${this.id}`, scene);
    // HDR bright emissive so the intact fluorescent tube reads unmistakably glowing under ACES tone mapping!
    this.bulbMat.emissiveColor = new Color3(baseCol.r * 2.4, baseCol.g * 2.35, baseCol.b * 2.15);
    this.bulbMat.diffuseColor = Color3.Black();
    this.bulbMat.disableLighting = true;

    // Soft radial warm glow halo right below the active fluorescent diffuser (vanishes on shootOut!)
    this.haloTex = new DynamicTexture(`light_halo_tex_${this.id}`, { width: 128, height: 128 }, scene, true);
    this.haloTex.hasAlpha = true;
    const hctx = this.haloTex.getContext() as CanvasRenderingContext2D;
    hctx.clearRect(0, 0, 128, 128);
    const grad = hctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0.0, 'rgba(255, 250, 232, 0.78)');
    grad.addColorStop(0.38, 'rgba(255, 240, 200, 0.34)');
    grad.addColorStop(1.0, 'rgba(255, 235, 190, 0.0)');
    hctx.fillStyle = grad;
    hctx.fillRect(0, 0, 128, 128);
    this.haloTex.update(true);

    this.haloMat = new StandardMaterial(`light_halo_mat_${this.id}`, scene);
    this.haloMat.emissiveTexture = this.haloTex;
    this.haloMat.opacityTexture = this.haloTex;
    this.haloMat.diffuseColor = Color3.Black();
    this.haloMat.specularColor = Color3.Black();
    this.haloMat.disableLighting = true;
    this.haloMat.backFaceCulling = false;
    this.haloMat.disableDepthWrite = true;

    this.housingMesh = MeshBuilder.CreateBox(
      `light_housing_mesh_${this.id}`,
      { width: 0.78, height: 0.08, depth: 0.36 },
      scene,
    );
    this.housingMesh.parent = this.root;
    this.housingMesh.position.set(0, 0.06, 0);
    this.housingMesh.material = this.housingMat;
    this.housingMesh.isPickable = true;
    this.housingMesh.metadata = {
      isWorldCollider: false,
      surfaceMaterial: 'glass' as SurfaceMaterialId,
      shootableLight: this,
    };

    this.bulbMesh = MeshBuilder.CreateBox(
      `light_bulb_mesh_${this.id}`,
      { width: 0.68, height: 0.14, depth: 0.28 },
      scene,
    );
    this.bulbMesh.parent = this.root;
    this.bulbMesh.position.set(0, -0.04, 0);
    this.bulbMesh.material = this.bulbMat;
    this.bulbMesh.isPickable = true;
    this.bulbMesh.metadata = {
      isWorldCollider: false,
      surfaceMaterial: 'glass' as SurfaceMaterialId,
      shootableLight: this,
    };

    this.haloMesh = MeshBuilder.CreatePlane(`light_halo_mesh_${this.id}`, { size: 1.45 }, scene);
    this.haloMesh.parent = this.root;
    this.haloMesh.position.set(0, -0.10, 0);
    this.haloMesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.haloMesh.material = this.haloMat;
    this.haloMesh.isPickable = false;
    this.haloMesh.checkCollisions = false;
    this.haloMesh.metadata = { isWorldCollider: false };
  }

  public getAllMeshes(): AbstractMesh[] {
    return [this.housingMesh, this.bulbMesh, this.haloMesh];
  }

  public isIntact(): boolean {
    return this.intact;
  }

  public shootOut(hitPoint?: Vector3): boolean {
    if (!this.intact) return false;
    this.intact = false;
    this.lightingRig.disableLightById(this.lightId);
    this.haloMesh.setEnabled(false);
    this.bulbMat.emissiveColor = new Color3(0.015, 0.018, 0.022);
    this.bulbMat.diffuseColor = new Color3(0.07, 0.08, 0.10);
    this.bulbMat.disableLighting = false;
    const p = hitPoint ?? this.root.position;
    this.debris.spawnBurst('glass', p, Vector3.Down(), 18, 4.4, 0.02);
    this.debris.spawnBurst('spark', p, Vector3.Down(), 12, 5.2, 0.02);
    return true;
  }

  public dispose(): void {
    this.haloMesh.dispose();
    this.housingMesh.dispose();
    this.bulbMesh.dispose();
    this.haloMat.dispose();
    this.haloTex.dispose();
    this.housingMat.dispose();
    this.bulbMat.dispose();
    this.root.dispose();
  }
}
