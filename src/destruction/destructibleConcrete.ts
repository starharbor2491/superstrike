import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsShapeBox, PhysicsShapeContainer } from '@babylonjs/core/Physics/v2/physicsShape';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import { CollisionLayer } from '../engine/physics';
import { greedyMergeGrid, type SurfaceMaterialId } from './materials';
import { appendExtrudedBox, applyBoxBuffersToMesh, createBoxMeshBuffers } from './extrudedGeometry';
import type { DestructionDebrisPool, DebrisKind } from './debrisPool';

export type DestructibleMaterialKind =
  | 'concrete'
  | 'brick'
  | 'sandstone'
  | 'marble'
  | 'wood'
  | 'metal';

export interface DestructibleConcreteOptions {
  id: string;
  /** World-space min corner [x0, y0, z0] and max corner [x1, y1, z1]. */
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  /** Shared grounded PBR material from the map's PBR forge. */
  material: PBRMaterial;
  /** Structural material class controlling voxel HP, debris particles, audio, and internal core (default 'concrete'). */
  materialKind?: DestructibleMaterialKind;
  /** Target voxel chunk size in meters (default 0.19m -> crisp shearable chunks). */
  voxelSizeM?: number;
  /** Per-voxel HP (defaults by materialKind: wood 36, sandstone 78, brick 95, concrete 115, marble 130, metal 175). */
  voxelHp?: number;
  /** Optional vertical height above which structural top lintel stays anchored (e.g. ceiling capital on tall pillars). */
  solidTopAnchorFromY?: number;
  /** Whether to include internal structural core (rebar, timber studs, brick core, or steel ribs) exposed as voxels shear away. */
  includeRebar?: boolean;
}

interface MaterialDestructionProfile {
  voxelHp: number;
  damageRadiusScale: number;
  blastRadiusScale: number;
  blastDamageMult: number;
  maxCraterR: number;
  primaryDebris: DebrisKind;
  secondaryDebris: DebrisKind;
  coreRgb: readonly [number, number, number];
  coreRoughness: number;
  coreMetallic: number;
  coreRodR: number;
  coreTieR: number;
  meleeMode: 'chop' | 'chip' | 'ricochet';
}

const MATERIAL_PROFILES: Record<DestructibleMaterialKind, MaterialDestructionProfile> = {
  wood: {
    voxelHp: 36,
    damageRadiusScale: 1.05,
    blastRadiusScale: 1.38,
    blastDamageMult: 1.45,
    maxCraterR: 1.25,
    primaryDebris: 'wood',
    secondaryDebris: 'wood',
    coreRgb: [0.42, 0.27, 0.14],
    coreRoughness: 0.86,
    coreMetallic: 0.02,
    coreRodR: 0.024,
    coreTieR: 0.017,
    meleeMode: 'chop',
  },
  sandstone: {
    voxelHp: 78,
    damageRadiusScale: 0.96,
    blastRadiusScale: 1.12,
    blastDamageMult: 1.15,
    maxCraterR: 1.02,
    primaryDebris: 'sandstone',
    secondaryDebris: 'drywall',
    coreRgb: [0.50, 0.40, 0.26],
    coreRoughness: 0.92,
    coreMetallic: 0.03,
    coreRodR: 0.021,
    coreTieR: 0.014,
    meleeMode: 'chip',
  },
  brick: {
    voxelHp: 95,
    damageRadiusScale: 0.94,
    blastRadiusScale: 1.05,
    blastDamageMult: 1.06,
    maxCraterR: 0.94,
    primaryDebris: 'brick',
    secondaryDebris: 'drywall',
    coreRgb: [0.32, 0.20, 0.16],
    coreRoughness: 0.90,
    coreMetallic: 0.04,
    coreRodR: 0.021,
    coreTieR: 0.014,
    meleeMode: 'chip',
  },
  concrete: {
    voxelHp: 115,
    damageRadiusScale: 0.92,
    blastRadiusScale: 1.00,
    blastDamageMult: 1.00,
    maxCraterR: 0.88,
    primaryDebris: 'concrete',
    secondaryDebris: 'drywall',
    coreRgb: [0.20, 0.16, 0.14],
    coreRoughness: 0.72,
    coreMetallic: 0.68,
    coreRodR: 0.014,
    coreTieR: 0.010,
    meleeMode: 'ricochet',
  },
  marble: {
    voxelHp: 130,
    damageRadiusScale: 0.90,
    blastRadiusScale: 0.94,
    blastDamageMult: 0.96,
    maxCraterR: 0.82,
    primaryDebris: 'marble',
    secondaryDebris: 'drywall',
    coreRgb: [0.22, 0.24, 0.27],
    coreRoughness: 0.48,
    coreMetallic: 0.78,
    coreRodR: 0.015,
    coreTieR: 0.010,
    meleeMode: 'ricochet',
  },
  metal: {
    voxelHp: 175,
    damageRadiusScale: 0.84,
    blastRadiusScale: 0.74,
    blastDamageMult: 1.24,
    maxCraterR: 0.62,
    primaryDebris: 'metal',
    secondaryDebris: 'spark',
    coreRgb: [0.16, 0.18, 0.21],
    coreRoughness: 0.42,
    coreMetallic: 0.86,
    coreRodR: 0.020,
    coreTieR: 0.014,
    meleeMode: 'ricochet',
  },
};

interface MergedBox3D {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

const IDENTITY_QUAT = Quaternion.Identity();
const SCRATCH_CENTER = new Vector3();
const SCRATCH_EXTENTS = new Vector3();
const SCRATCH_BURST_PT = new Vector3();
const SCRATCH_OUT_N = new Vector3();

/**
 * Universal All-Material 3D Voxel Destruction Engine (`concrete`, `brick`, `sandstone`, `marble`, `wood`, `metal`):
 * - Stores per-voxel HP (`nx x ny x nz`) with ZERO magical full-structure auto-collapse:
 *   unshot bulk ALWAYS stays structurally solid while gunfire, melee (on wood/masonry), and blasts
 *   locally punch shoot-through holes or shear off corners and edges chunk-by-chunk into pooled debris!
 * - Exposes a material-matched internal core (`rebarMesh`, 0 draw calls while intact):
 *   rusted steel rebar for concrete, steel bars for marble, timber studs for wood, dark mortar/ochre
 *   core for brick/sandstone, and dark steel I-ribs for metal.
 * - 3D greedy-merges solid voxels into 1 single draw call (12 tris when intact) and rebuilds a
 *   deferred Havok `PhysicsShapeContainer` compound collider so players & bullets pass right through
 *   sheared-off sections cleanly with zero frame-time spikes.
 */
export class DestructibleConcreteVolume {
  public readonly id: string;
  public readonly materialKind: DestructibleMaterialKind;
  public readonly root: TransformNode;
  public readonly width: number;
  public readonly height: number;
  public readonly depth: number;
  public readonly nx: number;
  public readonly ny: number;
  public readonly nz: number;
  public readonly mesh: Mesh;
  public readonly rebarMesh: Mesh;

  private readonly scene: Scene;
  private readonly debris: DestructionDebrisPool;
  private readonly profile: MaterialDestructionProfile;
  private readonly voxelHpMax: number;
  private readonly solidTopRowStart: number;
  private readonly hasInternalCore: boolean;
  private readonly hpGrid: Uint8Array;
  private readonly solidSlice: Uint8Array;
  private readonly sliceVisited: Uint8Array;
  private readonly sliceMapA = new Map<number, MergedBox3D>();
  private readonly sliceMapB = new Map<number, MergedBox3D>();

  private readonly rebarMat: PBRMaterial;
  private colliderBody: PhysicsBody | null = null;
  private containerShape: PhysicsShapeContainer | null = null;
  private childShapes: PhysicsShapeBox[] = [];

  private intactCount: number;
  private readonly totalVoxels: number;
  private hasDamage = false;
  private batching = false;
  private pendingMeshRebuild = false;
  private deferredColliderDirty = false;
  private batchBrokenVoxels = 0;
  private batchChipped = false;
  private readonly batchHitPoint = new Vector3();
  private readonly batchHitNormal = new Vector3();
  private cachedMergedBoxes: MergedBox3D[] = [];

  constructor(scene: Scene, debris: DestructionDebrisPool, opts: DestructibleConcreteOptions) {
    this.scene = scene;
    this.debris = debris;
    this.id = opts.id;
    this.materialKind = opts.materialKind ?? 'concrete';
    this.profile = MATERIAL_PROFILES[this.materialKind] ?? MATERIAL_PROFILES.concrete;

    const minX = Math.min(opts.x0, opts.x1);
    const maxX = Math.max(opts.x0, opts.x1);
    const minY = Math.min(opts.y0, opts.y1);
    const maxY = Math.max(opts.y0, opts.y1);
    const minZ = Math.min(opts.z0, opts.z1);
    const maxZ = Math.max(opts.z0, opts.z1);

    this.width = Math.max(0.08, maxX - minX);
    this.height = Math.max(0.08, maxY - minY);
    this.depth = Math.max(0.08, maxZ - minZ);
    this.voxelHpMax = Math.max(20, Math.min(250, Math.round(opts.voxelHp ?? this.profile.voxelHp)));

    const vSize = Math.max(0.14, opts.voxelSizeM ?? 0.19);
    this.nx = Math.max(this.width < vSize * 1.4 ? 1 : 2, Math.min(14, Math.round(this.width / vSize)));
    this.ny = Math.max(this.height < vSize * 1.4 ? 1 : 2, Math.min(18, Math.round(this.height / vSize)));
    this.nz = Math.max(this.depth < vSize * 1.4 ? 1 : 2, Math.min(14, Math.round(this.depth / vSize)));
    this.totalVoxels = this.nx * this.ny * this.nz;
    this.intactCount = this.totalVoxels;

    if (opts.solidTopAnchorFromY !== undefined && opts.solidTopAnchorFromY < maxY) {
      const frac = Math.max(0.5, Math.min(1.0, (opts.solidTopAnchorFromY - minY) / this.height));
      this.solidTopRowStart = Math.max(1, Math.min(this.ny, Math.floor(frac * this.ny)));
    } else {
      this.solidTopRowStart = this.ny;
    }

    this.hpGrid = new Uint8Array(this.totalVoxels);
    this.hpGrid.fill(this.voxelHpMax);
    this.solidSlice = new Uint8Array(this.nx * this.nz);
    this.sliceVisited = new Uint8Array(this.nx * this.nz);

    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    this.root = new TransformNode(`concrete_vox_${this.id}`, scene);
    this.root.position.set(cx, minY, cz);
    this.root.rotationQuaternion = Quaternion.Identity();

    const surfaceMat: SurfaceMaterialId =
      this.materialKind === 'wood'
        ? 'wood_barricade'
        : this.materialKind === 'metal'
          ? Math.min(this.width, this.depth) <= 0.45
            ? 'thin_metal'
            : 'reinforced_steel'
          : this.materialKind === 'brick'
            ? 'brick'
            : 'concrete';

    this.mesh = new Mesh(`${this.id}_concrete_vox`, scene);
    this.mesh.parent = this.root;
    this.mesh.material = opts.material;
    this.mesh.receiveShadows = true;
    this.mesh.isPickable = true;
    this.mesh.checkCollisions = true;
    this.mesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: surfaceMat,
      destructibleConcrete: this,
      destructibleMaterialKind: this.materialKind,
    };

    // Material-matched internal structural core (hidden until first voxel shears off -> 0 idle draw calls!)
    this.rebarMat = new PBRMaterial(`${this.id}_rebar_mat`, scene);
    this.rebarMat.albedoColor = new Color3(
      this.profile.coreRgb[0],
      this.profile.coreRgb[1],
      this.profile.coreRgb[2],
    );
    this.rebarMat.roughness = this.profile.coreRoughness;
    this.rebarMat.metallic = this.profile.coreMetallic;
    this.rebarMat.usePhysicalLightFalloff = false;

    this.hasInternalCore = opts.includeRebar !== false;
    this.rebarMesh = new Mesh(`${this.id}_concrete_rebar`, scene);
    this.rebarMesh.parent = this.root;
    this.rebarMesh.material = this.rebarMat;
    this.rebarMesh.isPickable = false;
    this.rebarMesh.checkCollisions = false;
    this.rebarMesh.isVisible = false;
    this.rebarMesh.metadata = { isWorldCollider: false };
    if (this.hasInternalCore) {
      this.buildInternalRebarCage();
    }

    this.root.computeWorldMatrix(true);
    this.colliderBody = new PhysicsBody(this.root, PhysicsMotionType.STATIC, false, scene);

    this.rebuildVisualMesh();
    this.rebuildHavokCollider();
  }

  private idx(ix: number, iy: number, iz: number): number {
    return (iy * this.nz + iz) * this.nx + ix;
  }

  private buildInternalRebarCage(): void {
    const buf = createBoxMeshBuffers();
    const hw = this.width * 0.5;
    const hd = this.depth * 0.5;
    const minHalf = Math.min(hw, hd);
    const rodR = Math.min(this.profile.coreRodR, minHalf * 0.28);
    const rT = Math.min(this.profile.coreTieR, minHalf * 0.24);
    const insetX = Math.min(0.14, hw * 0.42);
    const insetZ = Math.min(0.14, hd * 0.42);

    // Vertical corner/perimeter structural bars/studs/ribs anchored safely inside the outer voxel shell
    const xCount =
      this.width < 0.24
        ? 1
        : this.width >= 1.4
          ? Math.min(4, Math.max(2, Math.round(this.width / 0.68)))
          : 2;
    const zCount =
      this.depth < 0.24
        ? 1
        : this.depth >= 1.4
          ? Math.min(4, Math.max(2, Math.round(this.depth / 0.68)))
          : 2;
    const xs: number[] = [];
    const zs: number[] = [];
    for (let i = 0; i < xCount; i++) {
      if (xCount === 1) {
        xs.push(0);
      } else {
        const t = i / (xCount - 1);
        xs.push(-hw + insetX + t * Math.max(0.04, this.width - insetX * 2));
      }
    }
    for (let k = 0; k < zCount; k++) {
      if (zCount === 1) {
        zs.push(0);
      } else {
        const t = k / (zCount - 1);
        zs.push(-hd + insetZ + t * Math.max(0.04, this.depth - insetZ * 2));
      }
    }

    const topY = Math.max(0.10, this.height - 0.06);
    for (let i = 0; i < xs.length; i++) {
      for (let k = 0; k < zs.length; k++) {
        // Perimeter bars only on wide blocks
        if (i > 0 && i < xs.length - 1 && k > 0 && k < zs.length - 1) continue;
        appendExtrudedBox(buf, xs[i] - rodR, 0.03, zs[k] - rodR, xs[i] + rodR, topY, zs[k] + rodR);
      }
    }

    // Horizontal cross-ties / timber rails / steel flange ribs every ~0.62m vertically
    const tieCount = Math.max(1, Math.min(5, Math.floor(this.height / 0.62)));
    const xMin = xs[0];
    const xMax = xs[xs.length - 1];
    const zMin = zs[0];
    const zMax = zs[zs.length - 1];
    for (let ti = 1; ti <= tieCount; ti++) {
      const ty = (ti / (tieCount + 1)) * topY;
      if (xMax - xMin > 0.02) {
        appendExtrudedBox(buf, xMin, ty - rT, zMin - rT, xMax, ty + rT, zMin + rT);
        if (zMax - zMin > 0.02) {
          appendExtrudedBox(buf, xMin, ty - rT, zMax - rT, xMax, ty + rT, zMax + rT);
        }
      }
      if (zMax - zMin > 0.02) {
        appendExtrudedBox(buf, xMin - rT, ty - rT, zMin, xMin + rT, ty + rT, zMax);
        if (xMax - xMin > 0.02) {
          appendExtrudedBox(buf, xMax - rT, ty - rT, zMin, xMax + rT, ty + rT, zMax);
        }
      }
    }

    applyBoxBuffersToMesh(buf, this.rebarMesh);
  }

  public getAllMeshes(): AbstractMesh[] {
    return [this.mesh, this.rebarMesh];
  }

  public getIntactRatio(): number {
    return Number((this.intactCount / Math.max(1, this.totalVoxels)).toFixed(3));
  }

  public getBrokenCount(): number {
    return this.totalVoxels - this.intactCount;
  }

  public beginBatch(): void {
    this.batching = true;
    this.batchBrokenVoxels = 0;
    this.batchChipped = false;
  }

  public flushBatch(): void {
    if (!this.batching) return;
    this.batching = false;
    if (this.pendingMeshRebuild) {
      this.pendingMeshRebuild = false;
      this.rebuildVisualMesh();
      this.deferredColliderDirty = true;
    }
    if (this.batchBrokenVoxels > 0 || this.batchChipped) {
      this.emitImpactDebris(this.batchHitPoint, this.batchHitNormal, this.batchBrokenVoxels);
      this.batchBrokenVoxels = 0;
      this.batchChipped = false;
    }
  }

  public flushPendingCollider(): void {
    if (!this.deferredColliderDirty) return;
    this.deferredColliderDirty = false;
    this.rebuildHavokCollider();
  }

  private emitImpactDebris(worldPoint: Vector3, hitNormal: Vector3, brokenVoxels: number): void {
    const floorY = this.root.position.y + 0.02;
    const kind = this.materialKind;

    if (brokenVoxels > 0) {
      if (kind === 'metal') {
        this.debris.spawnBurst(
          'metal',
          worldPoint,
          hitNormal,
          Math.min(14, 4 + brokenVoxels * 3),
          5.2,
          floorY,
          1.12,
        );
        this.debris.spawnBurst(
          'spark',
          worldPoint,
          hitNormal,
          Math.min(20, 8 + brokenVoxels * 4),
          6.8,
          floorY,
          1.15,
        );
      } else if (kind === 'wood') {
        this.debris.spawnBurst(
          'wood',
          worldPoint,
          hitNormal,
          Math.min(18, 6 + brokenVoxels * 3),
          4.8,
          floorY,
          1.15,
        );
        this.debris.spawnBurst('wood', worldPoint, hitNormal, 3, 2.6, floorY, 0.65);
      } else {
        this.debris.spawnBurst(
          this.profile.primaryDebris,
          worldPoint,
          hitNormal,
          Math.min(16, 5 + brokenVoxels * 3),
          kind === 'marble' ? 4.7 : 4.4,
          floorY,
          1.15,
        );
        this.debris.spawnBurst(
          this.profile.secondaryDebris,
          worldPoint,
          hitNormal,
          3,
          2.2,
          floorY,
          0.82,
        );
      }
      return;
    }

    // Surface chipping / spall / hot sparks before voxel fully breaks off
    if (kind === 'metal') {
      this.debris.spawnBurst('spark', worldPoint, hitNormal, 7, 5.6, floorY, 0.95);
      this.debris.spawnBurst('metal', worldPoint, hitNormal, 2, 3.4, floorY, 0.68);
    } else if (kind === 'wood') {
      this.debris.spawnBurst('wood', worldPoint, hitNormal, 4, 3.2, floorY, 0.78);
    } else {
      this.debris.spawnBurst(this.profile.primaryDebris, worldPoint, hitNormal, 3, 3.1, floorY, 0.72);
    }
  }

  /**
   * Localized ballistic voxel chipping & corner shearing across all materials:
   * - Nudges hit slightly inward along -hitNormal so surface rays land squarely inside the struck outer voxel.
   * - Applies full damage to struck voxel + softer falloff to immediate neighbors within material-scaled `radiusM`.
   * - Only voxels whose HP hits 0 actually break off — NEVER magically collapses the rest of the structure!
   */
  public applyBulletDamage(
    worldPoint: Vector3,
    hitNormal: Vector3,
    voxelDamage: number,
    radiusM = 0.21,
  ): { chipped: boolean; brokenVoxels: number } {
    const cellW = this.width / this.nx;
    const cellH = this.height / this.ny;
    const cellD = this.depth / this.nz;
    const hw = this.width * 0.5;
    const hd = this.depth * 0.5;

    // Step gently inside the surface along -hitNormal (clamped for thin wood/metal sheets)
    const nudge = Math.min(0.035, Math.min(hw, hd, this.height * 0.5) * 0.45);
    const lx = worldPoint.x - this.root.position.x - hitNormal.x * nudge;
    const ly = worldPoint.y - this.root.position.y - hitNormal.y * nudge;
    const lz = worldPoint.z - this.root.position.z - hitNormal.z * nudge;

    const effR = Math.max(0.12, radiusM * this.profile.damageRadiusScale);
    const ixMin = Math.max(0, Math.floor(((lx - effR + hw) / this.width) * this.nx));
    const ixMax = Math.min(this.nx - 1, Math.floor(((lx + effR + hw) / this.width) * this.nx));
    const iyMin = Math.max(0, Math.floor(((ly - effR) / this.height) * this.ny));
    const iyMax = Math.min(this.solidTopRowStart - 1, Math.floor(((ly + effR) / this.height) * this.ny));
    const izMin = Math.max(0, Math.floor(((lz - effR + hd) / this.depth) * this.nz));
    const izMax = Math.min(this.nz - 1, Math.floor(((lz + effR + hd) / this.depth) * this.nz));

    let chipped = false;
    let brokenVoxels = 0;

    // Guarantee the directly struck voxel always takes full impact even if grazing an edge
    const cIx = Math.max(0, Math.min(this.nx - 1, Math.floor(((lx + hw) / this.width) * this.nx)));
    const cIy = Math.max(0, Math.min(this.solidTopRowStart - 1, Math.floor((ly / this.height) * this.ny)));
    const cIz = Math.max(0, Math.min(this.nz - 1, Math.floor(((lz + hd) / this.depth) * this.nz)));

    for (let iy = iyMin; iy <= iyMax; iy++) {
      const vy = (iy + 0.5) * cellH;
      for (let iz = izMin; iz <= izMax; iz++) {
        const vz = -hd + (iz + 0.5) * cellD;
        for (let ix = ixMin; ix <= ixMax; ix++) {
          const i = this.idx(ix, iy, iz);
          const curHp = this.hpGrid[i];
          if (curHp === 0) continue;

          const vx = -hw + (ix + 0.5) * cellW;
          const dist = Math.hypot(vx - lx, vy - ly, vz - lz);
          const isCenter = ix === cIx && iy === cIy && iz === cIz;
          if (!isCenter && dist > effR) continue;

          const falloff = isCenter ? 1.0 : Math.max(0.28, 1 - dist / (effR * 1.15));
          const applied = Math.max(8, Math.round(voxelDamage * falloff));
          const nextHp = Math.max(0, curHp - applied);
          this.hpGrid[i] = nextHp;
          chipped = true;
          if (nextHp === 0) {
            this.intactCount = Math.max(0, this.intactCount - 1);
            brokenVoxels += 1;
          }
        }
      }
    }

    if (brokenVoxels > 0) {
      this.hasDamage = true;
      if (this.batching) {
        this.pendingMeshRebuild = true;
        this.batchBrokenVoxels += brokenVoxels;
        this.batchChipped = true;
        this.batchHitPoint.copyFrom(worldPoint);
        this.batchHitNormal.copyFrom(hitNormal);
      } else {
        this.rebuildVisualMesh();
        this.deferredColliderDirty = true;
        this.emitImpactDebris(worldPoint, hitNormal, brokenVoxels);
      }
    } else if (chipped) {
      if (this.batching) {
        this.batchChipped = true;
        this.batchHitPoint.copyFrom(worldPoint);
        this.batchHitNormal.copyFrom(hitNormal);
      } else {
        this.emitImpactDebris(worldPoint, hitNormal, 0);
      }
    }

    return { chipped, brokenVoxels };
  }

  /** Backward-compatible alias for `applyBulletDamage`. */
  public applyBallisticDamage(
    worldPoint: Vector3,
    hitNormal: Vector3,
    voxelDamage: number,
    radiusM = 0.21,
  ): { chipped: boolean; brokenVoxels: number } {
    return this.applyBulletDamage(worldPoint, hitNormal, voxelDamage, radiusM);
  }

  /**
   * Localized melee damage:
   * - `'wood'`: chops clean jagged peek holes immediately!
   * - `'sandstone'` / `'brick'`: chips masonry corners lightly under repeated strikes.
   * - `'metal'` / `'concrete'` / `'marble'`: ricochets cleanly with sparks/micro-spall!
   */
  public applyMeleeDamage(
    worldPoint: Vector3,
    hitNormal: Vector3,
    strikeMode: 'quick' | 'fast' | 'heavy' = 'quick',
    powerMult = 1.0,
  ): { chipped: boolean; brokenVoxels: number; ricocheted: boolean } {
    const mode = this.profile.meleeMode;
    if (mode === 'ricochet') {
      const floorY = this.root.position.y + 0.02;
      this.debris.spawnBurst(
        'spark',
        worldPoint,
        hitNormal,
        this.materialKind === 'metal' ? 10 : 5,
        4.8,
        floorY,
        0.92,
      );
      if (this.materialKind !== 'metal') {
        this.debris.spawnBurst(this.profile.primaryDebris, worldPoint, hitNormal, 2, 2.5, floorY, 0.62);
      }
      return { chipped: false, brokenVoxels: 0, ricocheted: true };
    }

    if (mode === 'chop') {
      // Wood: crisp melee chop punches clean jagged peek holes!
      const baseDmg = strikeMode === 'heavy' ? 86 : strikeMode === 'fast' ? 56 : 64;
      const radius = strikeMode === 'heavy' ? 0.30 : 0.25;
      const res = this.applyBulletDamage(worldPoint, hitNormal, Math.round(baseDmg * powerMult), radius);
      return { chipped: res.chipped, brokenVoxels: res.brokenVoxels, ricocheted: false };
    }

    // Sandstone / Brick: light localized masonry chipping
    const isSandstone = this.materialKind === 'sandstone';
    const baseDmg =
      strikeMode === 'heavy'
        ? isSandstone
          ? 48
          : 40
        : isSandstone
          ? 28
          : 24;
    const radius = strikeMode === 'heavy' ? 0.21 : 0.18;
    const res = this.applyBulletDamage(worldPoint, hitNormal, Math.round(baseDmg * powerMult), radius);
    return { chipped: res.chipped, brokenVoxels: res.brokenVoxels, ricocheted: false };
  }

  /**
   * Localized explosive cratering scaled by material toughness — carves wide holes in wood,
   * substantial blast craters in sandstone/brick/concrete/marble, and tight jagged breaches
   * in metal panels without magically deleting the entire structure!
   */
  public applyExplosion(worldCenter: Vector3, blastRadius: number, damage = 135): boolean {
    const hw = this.width * 0.5;
    const hd = this.depth * 0.5;
    const lx = worldCenter.x - this.root.position.x;
    const ly = worldCenter.y - this.root.position.y;
    const lz = worldCenter.z - this.root.position.z;

    const craterR = Math.min(
      this.profile.maxCraterR,
      Math.max(0.45, blastRadius * 0.42) * this.profile.blastRadiusScale,
    );

    // Tight AABB distance check to volume
    const dx = Math.max(0, Math.abs(lx) - hw);
    const dy = ly < 0 ? -ly : ly > this.height ? ly - this.height : 0;
    const dz = Math.max(0, Math.abs(lz) - hd);
    if (Math.hypot(dx, dy, dz) > craterR + 0.35) return false;

    const cellW = this.width / this.nx;
    const cellH = this.height / this.ny;
    const cellD = this.depth / this.nz;
    const scaledDamage = damage * this.profile.blastDamageMult;
    let dented = 0;
    let broken = 0;

    for (let iy = 0; iy < this.solidTopRowStart; iy++) {
      const vy = (iy + 0.5) * cellH;
      if (Math.abs(vy - ly) > craterR + cellH) continue;
      for (let iz = 0; iz < this.nz; iz++) {
        const vz = -hd + (iz + 0.5) * cellD;
        if (Math.abs(vz - lz) > craterR + cellD) continue;
        for (let ix = 0; ix < this.nx; ix++) {
          const i = this.idx(ix, iy, iz);
          const curHp = this.hpGrid[i];
          if (curHp === 0) continue;
          const vx = -hw + (ix + 0.5) * cellW;
          const dist = Math.hypot(vx - lx, vy - ly, vz - lz);
          const jitter = 0.85 + 0.30 * Math.abs(Math.sin(ix * 17.3 + iy * 31.7 + iz * 47.1));
          if (dist > craterR * jitter) continue;
          const falloff = Math.max(0.35, 1 - dist / (craterR * 1.22));
          const nextHp = Math.max(0, curHp - Math.round(scaledDamage * falloff));
          this.hpGrid[i] = nextHp;
          dented += 1;
          if (nextHp === 0) {
            this.intactCount = Math.max(0, this.intactCount - 1);
            broken += 1;
          }
        }
      }
    }

    if (broken > 0 || dented > 0) {
      const clampedX = Math.max(-hw, Math.min(hw, lx));
      const clampedY = Math.max(0.10, Math.min(this.height - 0.10, ly));
      const clampedZ = Math.max(-hd, Math.min(hd, lz));
      SCRATCH_BURST_PT.set(
        this.root.position.x + clampedX,
        this.root.position.y + clampedY,
        this.root.position.z + clampedZ,
      );
      SCRATCH_OUT_N.set(
        worldCenter.x - SCRATCH_BURST_PT.x,
        worldCenter.y - SCRATCH_BURST_PT.y,
        worldCenter.z - SCRATCH_BURST_PT.z,
      );
      if (SCRATCH_OUT_N.lengthSquared() < 1e-4) SCRATCH_OUT_N.set(0, 1, 0);
      else SCRATCH_OUT_N.normalize();
      const floorY = this.root.position.y + 0.02;

      if (broken > 0) {
        this.hasDamage = true;
        this.rebuildVisualMesh();
        this.deferredColliderDirty = true;

        if (this.materialKind === 'metal') {
          this.debris.spawnBurst('metal', SCRATCH_BURST_PT, SCRATCH_OUT_N, Math.min(24, 8 + broken * 3), 7.0, floorY, 1.32);
          this.debris.spawnBurst('spark', SCRATCH_BURST_PT, SCRATCH_OUT_N, 24, 7.8, floorY, 1.25);
        } else if (this.materialKind === 'wood') {
          this.debris.spawnBurst('wood', SCRATCH_BURST_PT, SCRATCH_OUT_N, Math.min(32, 12 + broken * 3), 6.8, floorY, 1.35);
          this.debris.spawnBurst('drywall', SCRATCH_BURST_PT, SCRATCH_OUT_N, 8, 3.8, floorY, 0.95);
        } else {
          this.debris.spawnBurst(
            this.profile.primaryDebris,
            SCRATCH_BURST_PT,
            SCRATCH_OUT_N,
            Math.min(28, 9 + broken * 2),
            this.materialKind === 'marble' ? 6.5 : 6.2,
            floorY,
            1.35,
          );
          this.debris.spawnBurst(this.profile.secondaryDebris, SCRATCH_BURST_PT, SCRATCH_OUT_N, 10, 4.2, floorY, 1.12);
        }
        return true;
      }

      // Blast dented surface without fully breaching (e.g. distant grenade sparking against heavy steel)
      if (this.materialKind === 'metal') {
        this.debris.spawnBurst('spark', SCRATCH_BURST_PT, SCRATCH_OUT_N, 14, 6.4, floorY, 1.05);
        this.debris.spawnBurst('metal', SCRATCH_BURST_PT, SCRATCH_OUT_N, 4, 4.4, floorY, 0.85);
      } else {
        this.debris.spawnBurst(this.profile.primaryDebris, SCRATCH_BURST_PT, SCRATCH_OUT_N, 5, 4.0, floorY, 0.85);
      }
    }
    return false;
  }

  /** Backward-compatible alias for `applyExplosion`. */
  public applyBlast(worldCenter: Vector3, blastRadius: number, damage = 135): boolean {
    return this.applyExplosion(worldCenter, blastRadius, damage);
  }

  /** 3D greedy-merge: merges each Y slice (nx x nz) then merges identical adjacent Y slices vertically! */
  private computeMergedBoxes3D(): MergedBox3D[] {
    if (this.intactCount === this.totalVoxels) {
      return [
        {
          x0: -this.width * 0.5,
          x1: this.width * 0.5,
          y0: 0,
          y1: this.height,
          z0: -this.depth * 0.5,
          z1: this.depth * 0.5,
        },
      ];
    }

    const cellW = this.width / this.nx;
    const cellH = this.height / this.ny;
    const cellD = this.depth / this.nz;
    const hw = this.width * 0.5;
    const hd = this.depth * 0.5;

    const boxes: MergedBox3D[] = [];
    // Active map of boxes from previous Y slice keyed by bit-packed (c0,r0,w,h) for zero-string vertical extrusion merging
    let prevSliceMap = this.sliceMapA;
    let nextSliceMap = this.sliceMapB;
    prevSliceMap.clear();
    nextSliceMap.clear();

    for (let iy = 0; iy < this.ny; iy++) {
      let anySolid = false;
      const base = iy * this.nz * this.nx;
      for (let k = 0; k < this.nx * this.nz; k++) {
        const solid = this.hpGrid[base + k] > 0 ? 1 : 0;
        this.solidSlice[k] = solid;
        if (solid) anySolid = true;
      }

      nextSliceMap.clear();
      if (anySolid) {
        const rects = greedyMergeGrid(this.solidSlice, this.nx, this.nz, this.sliceVisited);
        const y0 = iy * cellH;
        const y1 = (iy + 1) * cellH;
        for (let i = 0; i < rects.length; i++) {
          const rc = rects[i];
          const key = (rc.c0 << 12) | (rc.r0 << 8) | (rc.w << 4) | rc.h;
          const prev = prevSliceMap.get(key);
          if (prev) {
            prev.y1 = y1;
            nextSliceMap.set(key, prev);
          } else {
            const b: MergedBox3D = {
              x0: -hw + rc.c0 * cellW,
              x1: -hw + (rc.c0 + rc.w) * cellW,
              y0,
              y1,
              z0: -hd + rc.r0 * cellD,
              z1: -hd + (rc.r0 + rc.h) * cellD,
            };
            boxes.push(b);
            nextSliceMap.set(key, b);
          }
        }
      }
      const swap = prevSliceMap;
      prevSliceMap = nextSliceMap;
      nextSliceMap = swap;
    }

    return boxes;
  }

  private rebuildVisualMesh(): void {
    const boxes = this.computeMergedBoxes3D();
    this.cachedMergedBoxes = boxes;
    const buf = createBoxMeshBuffers();
    const uvScale = 0.42;

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const u0 = (b.x0 + this.width * 0.5) * uvScale;
      const u1 = (b.x1 + this.width * 0.5) * uvScale;
      const v0 = b.y0 * uvScale;
      const v1 = b.y1 * uvScale;
      // Offset w by +0.18 so +Y/-Y horizontal ledges never land directly on the dark v=0 formwork seam line
      const w0 = (b.z0 + this.depth * 0.5) * uvScale + 0.18;
      const w1 = (b.z1 + this.depth * 0.5) * uvScale + 0.18;
      appendExtrudedBox(buf, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, u0, v0, u1, v1, w0, w1);
    }

    applyBoxBuffersToMesh(buf, this.mesh);
    const hasSolidMesh = boxes.length > 0;
    this.mesh.isVisible = hasSolidMesh;
    this.mesh.isPickable = hasSolidMesh;
    const keepCoreWhenEmpty =
      this.materialKind === 'concrete' || this.materialKind === 'marble' || this.materialKind === 'metal';
    this.rebarMesh.isVisible =
      this.hasInternalCore &&
      this.hasDamage &&
      this.intactCount < this.totalVoxels &&
      (this.intactCount > 0 || keepCoreWhenEmpty);
  }

  private rebuildHavokCollider(): void {
    if (!this.colliderBody) return;
    const prevContainer = this.containerShape;
    const prevChildren = this.childShapes;

    const newContainer = new PhysicsShapeContainer(this.scene);
    const memberMask = CollisionLayer.WORLD_STATIC;
    const collideMask =
      CollisionLayer.PLAYER_BODY |
      CollisionLayer.DEBRIS |
      CollisionLayer.GADGET |
      CollisionLayer.DRONE;
    newContainer.filterMembershipMask = memberMask;
    newContainer.filterCollideMask = collideMask;

    const nextChildren: PhysicsShapeBox[] = [];
    const boxes = this.cachedMergedBoxes;
    if (boxes.length === 0) {
      // Minimal floor stub so PhysicsShapeContainer is never empty
      SCRATCH_CENTER.set(0, 0.02, 0);
      SCRATCH_EXTENTS.set(0.1, 0.04, 0.1);
      const stub = new PhysicsShapeBox(SCRATCH_CENTER, IDENTITY_QUAT, SCRATCH_EXTENTS, this.scene);
      stub.filterMembershipMask = memberMask;
      stub.filterCollideMask = collideMask;
      newContainer.addChild(stub);
      nextChildren.push(stub);
    } else {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        SCRATCH_CENTER.set((b.x0 + b.x1) * 0.5, (b.y0 + b.y1) * 0.5, (b.z0 + b.z1) * 0.5);
        SCRATCH_EXTENTS.set(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0);
        const box = new PhysicsShapeBox(SCRATCH_CENTER, IDENTITY_QUAT, SCRATCH_EXTENTS, this.scene);
        box.filterMembershipMask = memberMask;
        box.filterCollideMask = collideMask;
        newContainer.addChild(box);
        nextChildren.push(box);
      }
    }

    this.colliderBody.shape = newContainer;
    this.containerShape = newContainer;
    this.childShapes = nextChildren;

    if (prevContainer) prevContainer.dispose();
    for (let i = 0; i < prevChildren.length; i++) {
      prevChildren[i].dispose();
    }
  }

  public reset(): void {
    this.batching = false;
    this.pendingMeshRebuild = false;
    this.deferredColliderDirty = false;
    this.batchBrokenVoxels = 0;
    this.batchChipped = false;
    this.hasDamage = false;
    this.hpGrid.fill(this.voxelHpMax);
    this.intactCount = this.totalVoxels;
    this.rebuildVisualMesh();
    this.rebuildHavokCollider();
  }

  public dispose(): void {
    this.colliderBody?.dispose();
    this.containerShape?.dispose();
    for (const s of this.childShapes) s.dispose();
    this.mesh.dispose();
    this.rebarMesh.dispose();
    this.rebarMat.dispose();
    this.root.dispose();
  }
}
