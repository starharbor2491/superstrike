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
import { PhysicsPrestepType, PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import { CollisionLayer } from '../engine/physics';
import type { TacticalLightingRig } from '../engine/lighting';
import type { TacticalAssetRegistry } from '../engine/assetLoader';
import type { SurfaceMaterialId } from './materials';
import type { DestructionDebrisPool } from './debrisPool';
import { mountEditedPropVisual, type PropLodVisualHandle } from './propAssetHelper';

/**
 * Shatterable glass pane (windows, office partitions, monitor screens).
 * Breaks cleanly into flying reflective shards on first bullet (0.95x penetration),
 * melee strike, or blast wave and immediately removes its Havok collider.
 */
export class ShatterableGlassPane {
  public readonly id: string;
  public readonly mesh: Mesh;
  public readonly width: number;
  public readonly height: number;
  public readonly yawRad: number;
  private readonly scene: Scene;
  private aggregate: PhysicsAggregate | null = null;
  private shattered = false;
  private readonly mat: PBRMaterial;
  private readonly glassTex: DynamicTexture;
  private readonly debris: DestructionDebrisPool;
  public readonly floorY: number;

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
    this.scene = scene;
    this.id = opts.id;
    this.width = opts.width;
    this.height = opts.height;
    this.yawRad = opts.yawRad ?? 0;
    this.debris = debris;
    this.floorY = opts.floorY ?? 0.02;

    // Architectural glass texture with crisp perimeter bevel & subtle diagonal specular glare streaks
    this.glassTex = new DynamicTexture(`glass_tex_${this.id}`, { width: 256, height: 256 }, scene, true);
    this.glassTex.hasAlpha = true;
    const gctx = this.glassTex.getContext() as CanvasRenderingContext2D;
    gctx.clearRect(0, 0, 256, 256);
    gctx.fillStyle = 'rgba(135, 196, 224, 0.24)';
    gctx.fillRect(0, 0, 256, 256);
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
    gctx.strokeStyle = 'rgba(205, 232, 248, 0.42)';
    gctx.lineWidth = 6;
    gctx.strokeRect(3, 3, 250, 250);
    this.glassTex.update(true);

    this.mat = new PBRMaterial(`glass_mat_${this.id}`, scene);
    this.mat.albedoTexture = this.glassTex;
    this.mat.useAlphaFromAlbedoTexture = true;
    this.mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.mat.roughness = 0.56;
    this.mat.metallic = 0.04;
    this.mat.specularIntensity = 0.16;
    this.mat.directIntensity = 0.28;
    this.mat.environmentIntensity = 0.25;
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

  public reset(): void {
    if (!this.shattered) return;
    this.shattered = false;
    this.mesh.setEnabled(true);
    this.mesh.isPickable = true;
    this.mesh.checkCollisions = true;
    this.mesh.computeWorldMatrix(true);
    this.aggregate?.dispose();
    this.aggregate = new PhysicsAggregate(
      this.mesh,
      PhysicsShapeType.BOX,
      { mass: 0, friction: 0.3 },
      this.scene,
    );
    this.aggregate.shape.filterMembershipMask = CollisionLayer.GLASS | CollisionLayer.WORLD_STATIC;
  }

  public dispose(): void {
    this.aggregate?.dispose();
    this.mesh.dispose();
    this.mat.dispose();
    this.glassTex.dispose();
  }
}

export type ClutterKind = 'office_chair' | 'monitor' | 'crate' | 'extinguisher';

const CLUTTER_KIND_TO_ASSET: Record<ClutterKind, string> = {
  office_chair: 'prop_office_chair',
  monitor: 'prop_monitor',
  crate: 'prop_crate',
  extinguisher: 'prop_extinguisher',
};

/**
 * Dynamic Havok rigid-body clutter props (swivel chairs, monitors, weapon crates, and
 * rupturable CO2 fire extinguishers) driven by Havok physics with Blender-edited Sketchfab
 * LOD0/LOD1/LOD2 visuals and zero-GC fractured variant swaps on impact/rupture.
 */
export class DynamicClutterProp {
  public readonly id: string;
  public readonly kind: ClutterKind;
  public readonly mesh: Mesh;
  public readonly aggregate: PhysicsAggregate;
  private readonly scene: Scene;
  private readonly debris: DestructionDebrisPool;
  private readonly initialPos: Vector3;
  private readonly initialYawRad: number;
  private ruptured = false;
  private fractured = false;
  private readonly mat: PBRMaterial;
  private readonly propVisual: PropLodVisualHandle | null = null;
  private contactAoMesh: Mesh | null = null;
  private readonly scratchLinVel = new Vector3();
  private readonly scratchAngVel = new Vector3();

  constructor(
    scene: Scene,
    debris: DestructionDebrisPool,
    opts: {
      id: string;
      kind: ClutterKind;
      position: Vector3;
      yawRad?: number;
      assetRegistry?: TacticalAssetRegistry;
      darkroomMode?: boolean;
    },
  ) {
    this.scene = scene;
    this.id = opts.id;
    this.kind = opts.kind;
    this.debris = debris;
    this.initialPos = opts.position.clone();
    this.initialYawRad = opts.yawRad ?? 0;

    const spec = DynamicClutterProp.getSpec(opts.kind);
    this.mat = new PBRMaterial(`clutter_mat_${this.id}`, scene);
    this.mat.albedoColor = new Color3(spec.color[0], spec.color[1], spec.color[2]);
    this.mat.roughness = spec.roughness;
    this.mat.metallic = spec.metallic;
    this.mat.usePhysicalLightFalloff = false;
    if (opts.darkroomMode) {
      this.mat.environmentIntensity = 0.14;
    }

    this.mesh = MeshBuilder.CreateBox(
      `clutter_${this.id}`,
      { width: spec.size[0], height: spec.size[1], depth: spec.size[2] },
      scene,
    );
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

    const assetId = CLUTTER_KIND_TO_ASSET[opts.kind];
    if (opts.assetRegistry && opts.assetRegistry.hasContainer(`props/${assetId}.glb`)) {
      this.propVisual = mountEditedPropVisual(scene, opts.assetRegistry, {
        assetId,
        instanceName: this.id,
        parent: this.mesh,
        destructible: true,
        lod1Distance: 8,
        lod2Distance: 16,
        darkroomMode: opts.darkroomMode,
      });
      if (this.propVisual) {
        // Physics box remains pickable & active in Havok while edited GLB LOD meshes render!
        this.mesh.isVisible = false;
      }
    }

    const shapeType = opts.kind === 'extinguisher' ? PhysicsShapeType.CYLINDER : PhysicsShapeType.BOX;
    this.aggregate = new PhysicsAggregate(
      this.mesh,
      shapeType,
      { mass: spec.mass, restitution: spec.restitution, friction: spec.friction },
      scene,
    );
    this.aggregate.body.setLinearDamping(spec.linearDamping);
    this.aggregate.body.setAngularDamping(spec.angularDamping);
    this.aggregate.shape.filterMembershipMask = CollisionLayer.DEBRIS;
    this.aggregate.shape.filterCollideMask =
      CollisionLayer.WORLD_STATIC | CollisionLayer.SOFT_WALL | CollisionLayer.BARRICADE | CollisionLayer.DEBRIS;
  }

  public getAllVisualMeshes(): AbstractMesh[] {
    return this.propVisual ? [this.mesh, ...this.propVisual.meshes] : [this.mesh];
  }

  public isUsingEditedGlb(): boolean {
    return this.propVisual !== null;
  }

  public isFractured(): boolean {
    return this.fractured;
  }

  public getLodCount(): number {
    return this.propVisual?.lodCount ?? 0;
  }

  public updateCameraLod(cameraPos: Vector3, hideForLobbyVista = false): boolean {
    if (!this.propVisual) return !hideForLobbyVista;
    if (hideForLobbyVista) {
      if (this.propVisual.root.isEnabled(false)) {
        this.propVisual.root.setEnabled(false);
      }
      return false;
    }
    const maxDist =
      this.kind === 'crate'
        ? 22
        : this.kind === 'office_chair'
          ? 18
          : 16;
    const p = this.mesh.position;
    const dx = p.x - cameraPos.x;
    const dy = p.y - cameraPos.y;
    const dz = p.z - cameraPos.z;
    const vis = dx * dx + dy * dy + dz * dz <= maxDist * maxDist;
    if (this.propVisual.root.isEnabled(false) !== vis) {
      this.propVisual.root.setEnabled(vis);
    }
    return vis;
  }

  private static getSpec(kind: ClutterKind): {
    size: [number, number, number];
    mass: number;
    restitution: number;
    friction: number;
    linearDamping: number;
    angularDamping: number;
    color: [number, number, number];
    roughness: number;
    metallic: number;
    surfaceMaterial: SurfaceMaterialId;
  } {
    switch (kind) {
      case 'extinguisher':
        return {
          size: [0.22, 0.62, 0.22],
          mass: 4.2,
          restitution: 0.30,
          friction: 0.46,
          linearDamping: 0.62,
          angularDamping: 0.68,
          color: [0.84, 0.14, 0.12],
          roughness: 0.32,
          metallic: 0.52,
          surfaceMaterial: 'thin_metal',
        };
      case 'office_chair':
        return {
          size: [0.58, 0.94, 0.58],
          mass: 6.8,
          restitution: 0.28,
          friction: 0.42,
          linearDamping: 0.55,
          angularDamping: 0.42,
          color: [0.16, 0.20, 0.26],
          roughness: 0.68,
          metallic: 0.24,
          surfaceMaterial: 'furniture',
        };
      case 'monitor':
        return {
          size: [0.48, 0.42, 0.16],
          mass: 3.4,
          restitution: 0.24,
          friction: 0.52,
          linearDamping: 1.15,
          angularDamping: 1.20,
          color: [0.12, 0.14, 0.18],
          roughness: 0.28,
          metallic: 0.40,
          surfaceMaterial: 'concrete',
        };
      case 'crate':
      default:
        return {
          size: [0.34, 0.30, 1.26],
          mass: 7.8,
          restitution: 0.22,
          friction: 0.56,
          linearDamping: 0.72,
          angularDamping: 0.82,
          color: [0.58, 0.42, 0.24],
          roughness: 0.78,
          metallic: 0.05,
          surfaceMaterial: 'furniture',
        };
    }
  }

  public setContactAoMesh(mesh: Mesh): void {
    this.contactAoMesh = mesh;
  }

  public isRuptured(): boolean {
    return this.ruptured;
  }

  public getDisplacementFromStart(): number {
    return Vector3.Distance(this.mesh.position, this.initialPos);
  }

  /**
   * Clamps linear and angular velocities after gunfire/blast impulses so props react
   * dramatically without ever tunneling through 60Hz Havok walls or floor slabs.
   */
  private clampSafeVelocity(
    maxLinearSpeed = 14.5,
    maxUpwardSpeed = 8.5,
    maxAngularSpeed = 16.0,
  ): void {
    const body = this.aggregate.body;
    body.getLinearVelocityToRef(this.scratchLinVel);
    let linChanged = false;
    if (this.scratchLinVel.y > maxUpwardSpeed) {
      this.scratchLinVel.y = maxUpwardSpeed;
      linChanged = true;
    }
    const linSq = this.scratchLinVel.lengthSquared();
    if (linSq > maxLinearSpeed * maxLinearSpeed) {
      this.scratchLinVel.scaleInPlace(maxLinearSpeed / Math.sqrt(linSq));
      linChanged = true;
    }
    if (linChanged) {
      body.setLinearVelocity(this.scratchLinVel);
    }

    body.getAngularVelocityToRef(this.scratchAngVel);
    const angSq = this.scratchAngVel.lengthSquared();
    if (angSq > maxAngularSpeed * maxAngularSpeed) {
      this.scratchAngVel.scaleInPlace(maxAngularSpeed / Math.sqrt(angSq));
      body.setAngularVelocity(this.scratchAngVel);
    }
  }

  public applyBulletImpulse(hitPoint: Vector3, rayDir: Vector3, forceScalar = 22): void {
    // Crisp, physically reactive per-kind impulse & angular spin/topple torque
    const dirLen = rayDir.length();
    const ndx = dirLen > 0.0001 ? rayDir.x / dirLen : 0;
    const ndy = dirLen > 0.0001 ? rayDir.y / dirLen : 0;
    const ndz = dirLen > 0.0001 ? rayDir.z / dirLen : -1;

    let effForce: number;
    let upwardLift: number;
    let toppleGain: number;
    let spinGain: number;
    if (this.kind === 'office_chair') {
      effForce = Math.min(forceScalar * 1.48, 42);
      upwardLift = 0.26;
      toppleGain = 0.24;
      spinGain = 0.44;
    } else if (this.kind === 'monitor') {
      effForce = Math.min(forceScalar * 0.78, 16);
      upwardLift = 0.36;
      toppleGain = 0.20;
      spinGain = 0.22;
    } else if (this.kind === 'extinguisher') {
      effForce = Math.min(forceScalar * 1.15, 24);
      upwardLift = 0.30;
      toppleGain = 0.24;
      spinGain = 0.28;
    } else {
      // Heavy weapon crate: punchy hop, skid & twist on bullet strikes
      effForce = Math.min(forceScalar * 1.38, 38);
      upwardLift = 0.25;
      toppleGain = 0.19;
      spinGain = 0.24;
    }

    const impulse = new Vector3(
      ndx * effForce,
      ndy * effForce + effForce * upwardLift,
      ndz * effForce,
    );
    // Apply slightly high on the strike point so chairs & crates rock/topple authentically
    const strikePos = hitPoint.add(new Vector3(0, 0.08, 0));
    this.aggregate.body.applyImpulse(impulse, strikePos);

    // Explicit angular spin/topple impulse derived from impact offset & bullet heading
    const relX = hitPoint.x - this.mesh.position.x;
    const relZ = hitPoint.z - this.mesh.position.z;
    const crossY = relZ * ndx - relX * ndz;
    const spinDir = crossY >= 0 ? 1 : -1;
    // Perpendicular horizontal axis (UP x rayDir = (ndz, 0, -ndx)) pitches/topples away from shot
    const angImpulse = new Vector3(
      ndz * effForce * toppleGain,
      spinDir * effForce * spinGain,
      -ndx * effForce * toppleGain,
    );
    this.aggregate.body.applyAngularImpulse(angImpulse);
    this.clampSafeVelocity();

    if (this.contactAoMesh) {
      this.contactAoMesh.setEnabled(false);
    }

    if (!this.fractured && this.propVisual?.hasFracturedVariant) {
      this.fractured = true;
      this.propVisual.setFractured(true);
    }

    if (this.kind === 'monitor') {
      this.debris.spawnBurst('glass', hitPoint, rayDir.scale(-1), 10, 2.8, 0.77);
    } else if (this.kind === 'extinguisher') {
      this.ruptureExtinguisher(hitPoint, rayDir);
    }
  }

  public applyBlastImpulse(blastCenter: Vector3, radius: number, peakImpulse: number): void {
    const pos = this.mesh.position;
    const diff = pos.subtract(blastCenter);
    const dist = diff.length();
    if (dist > radius || dist < 0.001) return;
    // Punchier shockwave falloff so frag/C4 detonations launch nearby clutter dramatically
    const falloff = Math.pow(Math.max(0, 1 - dist / radius), 0.72);
    const dir = diff.scale(1 / dist);
    const kindBoost =
      this.kind === 'office_chair'
        ? 1.65
        : this.kind === 'crate'
          ? 1.55
          : this.kind === 'extinguisher'
            ? 1.50
            : 1.35;
    const effPeak = peakImpulse * kindBoost * falloff;
    const imp = dir.scale(effPeak);
    imp.y += effPeak * 0.68;
    this.aggregate.body.applyImpulse(imp, pos.add(new Vector3(0.10, 0.16, -0.08)));

    // Energetic end-over-end blast tumble + yaw spin torque
    const tumbleSpin = this.kind === 'office_chair' ? 0.52 : 0.36;
    const yawDir = (dir.x * 1.7 - dir.z * 1.3) >= 0 ? 1 : -1;
    this.aggregate.body.applyAngularImpulse(
      new Vector3(
        dir.z * effPeak * 0.34,
        yawDir * effPeak * tumbleSpin,
        -dir.x * effPeak * 0.34,
      ),
    );
    this.clampSafeVelocity();

    if (this.contactAoMesh) {
      this.contactAoMesh.setEnabled(false);
    }

    if (!this.fractured && this.propVisual?.hasFracturedVariant) {
      this.fractured = true;
      this.propVisual.setFractured(true);
    }

    if (this.kind === 'extinguisher') {
      this.ruptureExtinguisher(pos, dir);
    }
  }

  public ruptureExtinguisher(hitPoint: Vector3, rayDir: Vector3): boolean {
    if (this.kind !== 'extinguisher' || this.ruptured) return false;
    this.ruptured = true;
    if (!this.fractured && this.propVisual?.hasFracturedVariant) {
      this.fractured = true;
      this.propVisual.setFractured(true);
    }
    const kick = new Vector3(-rayDir.x * 11.2, 5.4, -rayDir.z * 11.2);
    this.aggregate.body.applyImpulse(kick, hitPoint.add(new Vector3(0, 0.18, 0)));
    this.aggregate.body.applyAngularImpulse(
      new Vector3(-rayDir.z * 5.2, 6.8, rayDir.x * 5.2),
    );
    this.clampSafeVelocity();
    this.debris.spawnBurst('spark', hitPoint, rayDir.scale(-1), 10, 5.5, 0.02);
    const plumeOrigin = new Vector3(
      this.mesh.position.x - rayDir.x * 0.28,
      Math.min(this.mesh.position.y, 0.82),
      this.mesh.position.z - rayDir.z * 0.28,
    );
    this.debris.spawnSmokePlume(plumeOrigin, 7.0, 1.32, [0.84, 0.89, 0.95]);
    return true;
  }

  /** Teleports rigid body back to start pose with zero velocity and restores intact visual variant for a new round. */
  public reset(): void {
    this.ruptured = false;
    this.fractured = false;
    this.propVisual?.setFractured(false);
    this.contactAoMesh?.setEnabled(true);

    this.mesh.position.copyFrom(this.initialPos);
    this.mesh.rotationQuaternion = Quaternion.FromEulerAngles(0, this.initialYawRad, 0);
    this.mesh.computeWorldMatrix(true);

    const body = this.aggregate.body;
    body.setLinearVelocity(Vector3.ZeroReadOnly);
    body.setAngularVelocity(Vector3.ZeroReadOnly);
    const engine = this.scene.getPhysicsEngine();
    const plugin = engine ? (engine.getPhysicsPlugin() as HavokPlugin) : null;
    if (plugin) {
      body.setPrestepType(PhysicsPrestepType.TELEPORT);
      plugin.setPhysicsBodyTransformation(body, this.mesh);
      body.setPrestepType(PhysicsPrestepType.DISABLED);
    }
  }

  public dispose(): void {
    this.propVisual?.dispose();
    this.aggregate.dispose();
    this.mesh.dispose();
    this.mat.dispose();
  }
}

/**
 * Shootable interior lamp/overhead fixture linked directly to a ClusteredLightContainer light.
 * Mounts Blender-edited Sketchfab `prop_ceiling_light.glb` + fractured variant alongside an HDR
 * emissive bulb & halo; shooting shatters the fixture, swaps to its fractured mesh, and dynamically darkens the room.
 */
const SHARED_LIGHT_HALO_TEX = new WeakMap<Scene, DynamicTexture>();

function getSharedLightHaloTexture(scene: Scene): DynamicTexture {
  const existing = SHARED_LIGHT_HALO_TEX.get(scene);
  if (existing) return existing;
  const tex = new DynamicTexture('shared_light_halo_tex', { width: 64, height: 64 }, scene, true);
  tex.hasAlpha = true;
  const hctx = tex.getContext() as CanvasRenderingContext2D;
  hctx.clearRect(0, 0, 64, 64);
  const grad = hctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0.0, 'rgba(255, 250, 232, 0.78)');
  grad.addColorStop(0.38, 'rgba(255, 240, 200, 0.34)');
  grad.addColorStop(1.0, 'rgba(255, 235, 190, 0.0)');
  hctx.fillStyle = grad;
  hctx.fillRect(0, 0, 64, 64);
  tex.update(true);
  tex.onDisposeObservable.addOnce(() => {
    if (SHARED_LIGHT_HALO_TEX.get(scene) === tex) SHARED_LIGHT_HALO_TEX.delete(scene);
  });
  SHARED_LIGHT_HALO_TEX.set(scene, tex);
  return tex;
}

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
  private readonly propVisual: PropLodVisualHandle | null = null;
  private readonly initialBulbEmissive: Color3;
  private readonly flushMount: boolean;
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
      assetRegistry?: TacticalAssetRegistry;
      flushMount?: boolean;
      alongX?: boolean;
    },
  ) {
    this.id = opts.id;
    this.lightId = opts.lightId;
    this.lightingRig = lightingRig;
    this.debris = debris;
    this.flushMount = Boolean(opts.flushMount);

    this.root = new TransformNode(`shootable_light_${this.id}`, scene);
    this.root.position.copyFrom(opts.position);

    this.housingMat = new PBRMaterial(`light_housing_${this.id}`, scene);
    this.housingMat.albedoColor = new Color3(0.18, 0.20, 0.24);
    this.housingMat.roughness = 0.42;
    this.housingMat.metallic = 0.72;
    this.housingMat.usePhysicalLightFalloff = false;
    this.housingMat.environmentIntensity = 0.16;

    const baseCol = opts.color ?? new Color3(1.0, 0.96, 0.86);
    this.initialBulbEmissive = new Color3(baseCol.r * 2.4, baseCol.g * 2.35, baseCol.b * 2.15);
    this.bulbMat = new StandardMaterial(`light_bulb_${this.id}`, scene);
    this.bulbMat.emissiveColor = this.initialBulbEmissive.clone();
    this.bulbMat.diffuseColor = Color3.Black();
    this.bulbMat.disableLighting = true;

    this.haloTex = getSharedLightHaloTexture(scene);

    this.haloMat = new StandardMaterial(`light_halo_mat_${this.id}`, scene);
    this.haloMat.emissiveTexture = this.haloTex;
    this.haloMat.opacityTexture = this.haloTex;
    this.haloMat.diffuseColor = Color3.Black();
    this.haloMat.specularColor = Color3.Black();
    this.haloMat.disableLighting = true;
    this.haloMat.backFaceCulling = false;
    this.haloMat.disableDepthWrite = true;

    const alongX = opts.alongX ?? true;
    const hW = this.flushMount ? (alongX ? 1.56 : 0.28) : 0.78;
    const hD = this.flushMount ? (alongX ? 0.28 : 1.56) : 0.36;
    this.housingMesh = MeshBuilder.CreateBox(
      `light_housing_mesh_${this.id}`,
      { width: hW, height: 0.08, depth: hD },
      scene,
    );
    this.housingMesh.parent = this.root;
    this.housingMesh.position.set(0, this.flushMount ? 0.02 : 0.06, 0);
    this.housingMesh.material = this.housingMat;
    this.housingMesh.isPickable = true;
    this.housingMesh.metadata = {
      isWorldCollider: false,
      surfaceMaterial: 'glass' as SurfaceMaterialId,
      shootableLight: this,
    };

    if (!this.flushMount && opts.assetRegistry?.hasContainer('props/prop_ceiling_light.glb')) {
      this.propVisual = mountEditedPropVisual(scene, opts.assetRegistry, {
        assetId: 'prop_ceiling_light',
        instanceName: `light_glb_${this.id}`,
        parent: this.root,
        destructible: true,
        yOffset: 0.10,
        scale: [2.2, 0.72, 2.2],
        darkroomMode: true,
      });
      // Hide procedural fallback box when edited Sketchfab pendant light GLB is active (keep pickable hitbox!)
      this.housingMesh.isVisible = false;
    }

    if (this.flushMount) {
      // Architectural ceiling housing is already merged at 0 DC; keep housingMesh as generous pickable hitbox!
      this.housingMesh.isVisible = false;
      const bW = alongX ? 1.38 : 0.20;
      const bD = alongX ? 0.20 : 1.38;
      this.bulbMesh = MeshBuilder.CreateBox(
        `light_bulb_mesh_${this.id}`,
        { width: bW, height: 0.08, depth: bD },
        scene,
      );
      this.bulbMesh.parent = this.root;
      this.bulbMesh.position.set(0, -0.04, 0);
    } else {
      this.bulbMesh = MeshBuilder.CreateSphere(
        `light_bulb_mesh_${this.id}`,
        { diameter: 0.14, segments: 10 },
        scene,
      );
      this.bulbMesh.parent = this.root;
      this.bulbMesh.position.set(0, -0.22, 0);
    }
    this.bulbMesh.material = this.bulbMat;
    this.bulbMesh.isPickable = true;
    this.bulbMesh.metadata = {
      isWorldCollider: false,
      surfaceMaterial: 'glass' as SurfaceMaterialId,
      shootableLight: this,
    };

    // Keep halo strictly smaller than ceiling clearance so zero straight cutoff line appears!
    this.haloMesh = MeshBuilder.CreatePlane(`light_halo_mesh_${this.id}`, { size: this.flushMount ? 0.36 : 0.44 }, scene);
    this.haloMesh.parent = this.root;
    this.haloMesh.position.set(0, this.flushMount ? -0.10 : -0.22, 0);
    this.haloMesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.haloMesh.material = this.haloMat;
    this.haloMesh.isPickable = false;
    this.haloMesh.checkCollisions = false;
    this.haloMesh.metadata = { isWorldCollider: false };
    if (this.flushMount) {
      // Flush ceiling bars already emit HDR bloom via bulbMat; keep halo disabled on flush mounts for lean DC!
      this.haloMesh.setEnabled(false);
    }
  }

  public getAllMeshes(): AbstractMesh[] {
    const base: AbstractMesh[] = [this.housingMesh, this.bulbMesh, this.haloMesh];
    if (this.propVisual) base.push(...this.propVisual.meshes);
    return base;
  }

  public isIntact(): boolean {
    return this.intact;
  }

  public isUsingEditedGlb(): boolean {
    return this.propVisual !== null;
  }

  public getLodCount(): number {
    return this.propVisual?.lodCount ?? 0;
  }

  public shootOut(hitPoint?: Vector3): boolean {
    if (!this.intact) return false;
    this.intact = false;
    this.lightingRig.disableLightById(this.lightId);
    this.haloMesh.setEnabled(false);
    this.propVisual?.setFractured(true);
    this.bulbMat.emissiveColor = new Color3(0.02, 0.024, 0.03);
    this.bulbMat.diffuseColor = Color3.Black();
    const p = hitPoint ?? this.root.position;
    this.debris.spawnBurst('glass', p, Vector3.Down(), 18, 4.4, 0.02);
    this.debris.spawnBurst('spark', p, Vector3.Down(), 12, 5.2, 0.02);
    return true;
  }

  public updateCameraLod(cameraPos: Vector3, hideForLobbyVista = false): void {
    const p = this.root.position;
    const dx = p.x - cameraPos.x;
    const dy = Math.abs(p.y - cameraPos.y);
    const dz = p.z - cameraPos.z;
    const horizSq = dx * dx + dz * dz;
    // Keep double-height / high-bay ceiling fixtures (up to 8.4m) brightly lit & visible during gameplay;
    // skip extra shootable overlay bulbs in Play Lobby Hero Vistas (merged architectural bars remain lit at 0 DC).
    const occludedOffFloor = hideForLobbyVista || dy > 8.2 || (dy > 6.8 && horizSq > 18.0 * 18.0);
    const vis = !occludedOffFloor;
    this.bulbMesh.isVisible = vis;
    if (this.propVisual) {
      this.propVisual.root.setEnabled(vis);
    }
    if (!this.flushMount) {
      const showHalo = vis && this.intact && horizSq + dy * dy <= 13.5 * 13.5;
      if (this.haloMesh.isEnabled() !== showHalo) {
        this.haloMesh.setEnabled(showHalo);
      }
    }
  }

  public reset(): void {
    this.intact = true;
    this.bulbMesh.isVisible = true;
    if (!this.flushMount) {
      this.haloMesh.setEnabled(true);
    }
    this.propVisual?.setFractured(false);
    if (this.propVisual) {
      this.propVisual.root.setEnabled(true);
      for (const m of this.propVisual.meshes) m.isVisible = true;
    }
    this.bulbMat.emissiveColor.copyFrom(this.initialBulbEmissive);
    this.bulbMat.diffuseColor = Color3.Black();
    this.bulbMat.disableLighting = true;
  }

  public dispose(): void {
    this.propVisual?.dispose();
    this.haloMesh.dispose();
    this.housingMesh.dispose();
    this.bulbMesh.dispose();
    this.haloMat.dispose();
    this.housingMat.dispose();
    this.bulbMat.dispose();
    this.root.dispose();
  }
}

/**
 * Shootable tactical CCTV surveillance camera using edited `props/prop_cctv.glb` +
 * fractured variant (`props/prop_cctv_fractured.glb`) with glowing active recording LED.
 */
export class ShootableCctvProp {
  public readonly id: string;
  public readonly root: TransformNode;
  public readonly hitboxMesh: Mesh;
  private readonly ledMesh: Mesh;
  private readonly ledMat: StandardMaterial;
  private readonly propVisual: PropLodVisualHandle | null = null;
  private readonly debris: DestructionDebrisPool;
  private intact = true;

  constructor(
    scene: Scene,
    debris: DestructionDebrisPool,
    opts: {
      id: string;
      position: Vector3;
      yawRad: number;
      pitchRad?: number;
      assetRegistry?: TacticalAssetRegistry;
    },
  ) {
    this.id = opts.id;
    this.debris = debris;

    this.root = new TransformNode(`cctv_${this.id}`, scene);
    this.root.position.copyFrom(opts.position);
    this.root.rotation.set(opts.pitchRad ?? 0.25, opts.yawRad, 0);

    this.hitboxMesh = MeshBuilder.CreateBox(
      `cctv_hit_${this.id}`,
      { width: 0.24, height: 0.24, depth: 0.44 },
      scene,
    );
    this.hitboxMesh.parent = this.root;
    this.hitboxMesh.position.set(0, 0.06, 0.22);
    this.hitboxMesh.isVisible = false;
    this.hitboxMesh.isPickable = true;
    this.hitboxMesh.metadata = {
      isWorldCollider: false,
      surfaceMaterial: 'thin_metal' as SurfaceMaterialId,
      cctvProp: this,
    };

    if (opts.assetRegistry?.hasContainer('props/prop_cctv.glb')) {
      this.propVisual = mountEditedPropVisual(scene, opts.assetRegistry, {
        assetId: 'prop_cctv',
        instanceName: `cctv_${this.id}`,
        parent: this.root,
        destructible: true,
        lod1Distance: 10,
        lod2Distance: 20,
      });
    } else {
      this.hitboxMesh.isVisible = true;
    }

    this.ledMat = new StandardMaterial(`cctv_led_mat_${this.id}`, scene);
    this.ledMat.emissiveColor = new Color3(1.0, 0.14, 0.14);
    this.ledMat.disableLighting = true;
    this.ledMesh = MeshBuilder.CreateSphere(`cctv_led_${this.id}`, { diameter: 0.028, segments: 8 }, scene);
    this.ledMesh.parent = this.root;
    this.ledMesh.position.set(0, 0.072, 0.415);
    this.ledMesh.material = this.ledMat;
    this.ledMesh.isPickable = false;
  }

  public isIntact(): boolean {
    return this.intact;
  }

  public isUsingEditedGlb(): boolean {
    return this.propVisual !== null;
  }

  public getLodCount(): number {
    return this.propVisual?.lodCount ?? 0;
  }

  public destroy(hitPoint?: Vector3): boolean {
    if (!this.intact) return false;
    this.intact = false;
    this.ledMesh.setEnabled(false);
    this.propVisual?.setFractured(true);
    const p = hitPoint ?? this.root.position;
    this.debris.spawnBurst('spark', p, Vector3.Down(), 14, 4.8, 0.02);
    this.debris.spawnBurst('glass', p, Vector3.Down(), 8, 3.6, 0.02);
    return true;
  }

  public updateCameraLod(cameraPos: Vector3, hideForLobbyVista = false): void {
    const p = this.root.position;
    const dx = p.x - cameraPos.x;
    const dy = Math.abs(p.y - cameraPos.y);
    const dz = p.z - cameraPos.z;
    const horizSq = dx * dx + dz * dz;
    const occludedOffFloor =
      hideForLobbyVista ||
      horizSq > 34.0 * 34.0 ||
      dy > 8.2 ||
      (dy > 6.8 && horizSq > 18.0 * 18.0);
    const vis = !occludedOffFloor;
    if (this.propVisual) {
      // Toggle root enabled so native Babylon LOD1/LOD2 levels on lod0Mesh never draw while hidden in Lobby Vista
      if (this.propVisual.root.isEnabled(false) !== vis) {
        this.propVisual.root.setEnabled(vis);
      }
    }
    const showLed = vis && this.intact && horizSq + dy * dy <= 14.0 * 14.0;
    if (this.ledMesh.isEnabled() !== showLed) {
      this.ledMesh.setEnabled(showLed);
    }
  }

  public reset(): void {
    this.intact = true;
    this.ledMesh.setEnabled(true);
    this.propVisual?.setFractured(false);
    if (this.propVisual) {
      this.propVisual.root.setEnabled(true);
      for (const m of this.propVisual.meshes) m.isVisible = true;
    }
  }

  public dispose(): void {
    this.propVisual?.dispose();
    this.ledMesh.dispose();
    this.ledMat.dispose();
    this.hitboxMesh.dispose();
    this.root.dispose();
  }
}
