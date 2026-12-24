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
import type { DestructionDebrisPool } from './debrisPool';

export interface DestructibleConcreteOptions {
  id: string;
  /** World-space min corner [x0, y0, z0] and max corner [x1, y1, z1]. */
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  /** Shared grounded PBR concrete material from the map's PBR forge. */
  material: PBRMaterial;
  /** Target voxel chunk size in meters (default 0.19m -> crisp shearable concrete chunks). */
  voxelSizeM?: number;
  /** Per-voxel HP (default 100 -> ~3 rifle rounds or 1-2 heavy sniper rounds to shear off a chunk). */
  voxelHp?: number;
  /** Optional vertical height above which structural top lintel stays anchored (e.g. ceiling capital on tall pillars). */
  solidTopAnchorFromY?: number;
  /** Whether to include internal dark steel rebar rods exposed as concrete is sheared away. */
  includeRebar?: boolean;
}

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

/**
 * True 3D voxel-destructible reinforced concrete pillar / cover barrier:
 * - Stores per-voxel HP (`nx x ny x nz`) with ZERO magical full-structure auto-collapse:
 *   unshot concrete ALWAYS stays rock-solid while sustained gunfire gradually chips & shears off
 *   corners, edges, and cover tops chunk-by-chunk into bouncing Havok concrete rubble!
 * - Exposes an internal dark rusted steel rebar cage inside chewed concrete cavities (0 idle draw calls!).
 * - 3D greedy-merges solid voxels into 1 single draw call (12 tris when intact) and rebuilds a
 *   deferred Havok `PhysicsShapeContainer` compound collider so players & bullets pass right through
 *   sheared-off sections cleanly with zero frame-time spikes.
 */
export class DestructibleConcreteVolume {
  public readonly id: string;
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
  private readonly voxelHpMax: number;
  private readonly solidTopRowStart: number;
  private readonly hpGrid: Uint8Array;
  private readonly solidSlice: Uint8Array;
  private readonly sliceVisited: Uint8Array;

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
  private cachedMergedBoxes: MergedBox3D[] = [];

  constructor(scene: Scene, debris: DestructionDebrisPool, opts: DestructibleConcreteOptions) {
    this.scene = scene;
    this.debris = debris;
    this.id = opts.id;
    this.width = Math.max(0.25, opts.x1 - opts.x0);
    this.height = Math.max(0.25, opts.y1 - opts.y0);
    this.depth = Math.max(0.25, opts.z1 - opts.z0);
    this.voxelHpMax = Math.max(20, Math.min(250, Math.round(opts.voxelHp ?? 100)));

    const vSize = Math.max(0.14, opts.voxelSizeM ?? 0.19);
    this.nx = Math.max(2, Math.min(14, Math.round(this.width / vSize)));
    this.ny = Math.max(2, Math.min(18, Math.round(this.height / vSize)));
    this.nz = Math.max(2, Math.min(14, Math.round(this.depth / vSize)));
    this.totalVoxels = this.nx * this.ny * this.nz;
    this.intactCount = this.totalVoxels;

    if (opts.solidTopAnchorFromY !== undefined && opts.solidTopAnchorFromY < opts.y1) {
      const frac = Math.max(0.5, Math.min(1.0, (opts.solidTopAnchorFromY - opts.y0) / this.height));
      this.solidTopRowStart = Math.max(1, Math.min(this.ny, Math.floor(frac * this.ny)));
    } else {
      this.solidTopRowStart = this.ny;
    }

    this.hpGrid = new Uint8Array(this.totalVoxels);
    this.hpGrid.fill(this.voxelHpMax);
    this.solidSlice = new Uint8Array(this.nx * this.nz);
    this.sliceVisited = new Uint8Array(this.nx * this.nz);

    const cx = (opts.x0 + opts.x1) * 0.5;
    const cz = (opts.z0 + opts.z1) * 0.5;
    this.root = new TransformNode(`concrete_vox_${this.id}`, scene);
    this.root.position.set(cx, opts.y0, cz);
    this.root.rotationQuaternion = Quaternion.Identity();

    this.mesh = new Mesh(`${this.id}_concrete_vox`, scene);
    this.mesh.parent = this.root;
    this.mesh.material = opts.material;
    this.mesh.receiveShadows = true;
    this.mesh.isPickable = true;
    this.mesh.checkCollisions = true;
    this.mesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'concrete' as SurfaceMaterialId,
      destructibleConcrete: this,
    };

    // Dark rusted structural steel rebar cage (hidden until first concrete chunk shears off -> 0 idle draw calls!)
    this.rebarMat = new PBRMaterial(`${this.id}_rebar_mat`, scene);
    this.rebarMat.albedoColor = new Color3(0.20, 0.16, 0.14);
    this.rebarMat.roughness = 0.72;
    this.rebarMat.metallic = 0.68;
    this.rebarMat.usePhysicalLightFalloff = false;

    this.rebarMesh = new Mesh(`${this.id}_concrete_rebar`, scene);
    this.rebarMesh.parent = this.root;
    this.rebarMesh.material = this.rebarMat;
    this.rebarMesh.isPickable = false;
    this.rebarMesh.checkCollisions = false;
    this.rebarMesh.isVisible = false;
    this.rebarMesh.metadata = { isWorldCollider: false };
    if (opts.includeRebar !== false) {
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
    const rodR = 0.014;
    const insetX = Math.min(0.14, hw * 0.42);
    const insetZ = Math.min(0.14, hd * 0.42);

    // Vertical corner/perimeter steel rebar bars anchored safely inside the concrete shell
    const xCount = this.width >= 1.4 ? Math.min(4, Math.max(2, Math.round(this.width / 0.68))) : 2;
    const zCount = this.depth >= 1.4 ? Math.min(4, Math.max(2, Math.round(this.depth / 0.68))) : 2;
    const xs: number[] = [];
    const zs: number[] = [];
    for (let i = 0; i < xCount; i++) {
      const t = xCount === 1 ? 0.5 : i / (xCount - 1);
      xs.push(-hw + insetX + t * Math.max(0.04, this.width - insetX * 2));
    }
    for (let k = 0; k < zCount; k++) {
      const t = zCount === 1 ? 0.5 : k / (zCount - 1);
      zs.push(-hd + insetZ + t * Math.max(0.04, this.depth - insetZ * 2));
    }

    const topY = Math.max(0.15, this.height - 0.08);
    for (let i = 0; i < xs.length; i++) {
      for (let k = 0; k < zs.length; k++) {
        // Perimeter bars only on wide blocks
        if (i > 0 && i < xs.length - 1 && k > 0 && k < zs.length - 1) continue;
        appendExtrudedBox(buf, xs[i] - rodR, 0.03, zs[k] - rodR, xs[i] + rodR, topY, zs[k] + rodR);
      }
    }

    // Horizontal steel tie-stirrups every ~0.55m vertically
    const tieCount = Math.max(1, Math.min(5, Math.floor(this.height / 0.62)));
    for (let ti = 1; ti <= tieCount; ti++) {
      const ty = (ti / (tieCount + 1)) * topY;
      const xMin = xs[0];
      const xMax = xs[xs.length - 1];
      const zMin = zs[0];
      const zMax = zs[zs.length - 1];
      const rT = 0.010;
      appendExtrudedBox(buf, xMin, ty - rT, zMin - rT, xMax, ty + rT, zMin + rT);
      appendExtrudedBox(buf, xMin, ty - rT, zMax - rT, xMax, ty + rT, zMax + rT);
      appendExtrudedBox(buf, xMin - rT, ty - rT, zMin, xMin + rT, ty + rT, zMax);
      appendExtrudedBox(buf, xMax - rT, ty - rT, zMin, xMax + rT, ty + rT, zMax);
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
  }

  public flushBatch(): void {
    if (!this.batching) return;
    this.batching = false;
    if (this.pendingMeshRebuild) {
      this.pendingMeshRebuild = false;
      this.rebuildVisualMesh();
      this.deferredColliderDirty = true;
    }
  }

  public flushPendingCollider(): void {
    if (!this.deferredColliderDirty) return;
    this.deferredColliderDirty = false;
    this.rebuildHavokCollider();
  }

  /**
   * Localized ballistic concrete chipping & corner shearing:
   * - Nudges hit slightly inward along -hitNormal so surface rays land squarely inside the struck outer voxel.
   * - Applies full damage to struck voxel + softer falloff to immediate neighbors within `radiusM`.
   * - Only voxels whose HP hits 0 actually break off — NEVER magically collapses the rest of the pillar!
   */
  public applyBallisticDamage(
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

    // Step 3.5cm inside the surface along -hitNormal so grazing corner hits select the exact corner voxel
    const lx = worldPoint.x - this.root.position.x - hitNormal.x * 0.035;
    const ly = worldPoint.y - this.root.position.y - hitNormal.y * 0.035;
    const lz = worldPoint.z - this.root.position.z - hitNormal.z * 0.035;

    const effR = Math.max(0.14, radiusM);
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
      } else {
        this.rebuildVisualMesh();
        this.deferredColliderDirty = true;
      }
      this.debris.spawnBurst(
        'concrete',
        worldPoint,
        hitNormal,
        Math.min(16, 5 + brokenVoxels * 3),
        4.4,
        this.root.position.y + 0.02,
        1.15,
      );
      this.debris.spawnBurst('drywall', worldPoint, hitNormal, 3, 2.2, this.root.position.y + 0.02, 0.85);
    } else if (chipped) {
      // Surface concrete spall & micro-chips before voxel breaks off!
      this.debris.spawnBurst('concrete', worldPoint, hitNormal, 3, 3.0, this.root.position.y + 0.02, 0.72);
    }

    return { chipped, brokenVoxels };
  }

  /** Localized explosive concrete cratering — chews a jagged crater without magically deleting the entire pillar! */
  public applyBlast(worldCenter: Vector3, blastRadius: number, damage = 135): boolean {
    const hw = this.width * 0.5;
    const hd = this.depth * 0.5;
    const lx = worldCenter.x - this.root.position.x;
    const ly = worldCenter.y - this.root.position.y;
    const lz = worldCenter.z - this.root.position.z;

    // Tight AABB distance check to concrete volume
    const dx = Math.max(0, Math.abs(lx) - hw);
    const dy = ly < 0 ? -ly : ly > this.height ? ly - this.height : 0;
    const dz = Math.max(0, Math.abs(lz) - hd);
    const craterR = Math.min(0.85, Math.max(0.45, blastRadius * 0.42));
    if (Math.hypot(dx, dy, dz) > craterR + 0.35) return false;

    const cellW = this.width / this.nx;
    const cellH = this.height / this.ny;
    const cellD = this.depth / this.nz;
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
          const falloff = Math.max(0.35, 1 - dist / (craterR * 1.18));
          const nextHp = Math.max(0, curHp - Math.round(damage * falloff));
          this.hpGrid[i] = nextHp;
          if (nextHp === 0) {
            this.intactCount = Math.max(0, this.intactCount - 1);
            broken += 1;
          }
        }
      }
    }

    if (broken > 0) {
      this.hasDamage = true;
      this.rebuildVisualMesh();
      this.deferredColliderDirty = true;
      const clampedX = Math.max(-hw, Math.min(hw, lx));
      const clampedY = Math.max(0.15, Math.min(this.height - 0.15, ly));
      const clampedZ = Math.max(-hd, Math.min(hd, lz));
      const burstPt = new Vector3(
        this.root.position.x + clampedX,
        this.root.position.y + clampedY,
        this.root.position.z + clampedZ,
      );
      const outN = worldCenter.subtract(burstPt);
      if (outN.lengthSquared() < 1e-4) outN.set(0, 1, 0);
      else outN.normalize();
      this.debris.spawnBurst('concrete', burstPt, outN, Math.min(26, 8 + broken * 2), 6.2, this.root.position.y + 0.02, 1.35);
      this.debris.spawnBurst('drywall', burstPt, outN, 10, 4.2, this.root.position.y + 0.02, 1.15);
      return true;
    }
    return false;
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
    // Active map of boxes from previous Y slice keyed by "c0,r0,w,h" for vertical extrusion merging
    let prevSliceMap = new Map<string, MergedBox3D>();

    for (let iy = 0; iy < this.ny; iy++) {
      let anySolid = false;
      const base = iy * this.nz * this.nx;
      for (let k = 0; k < this.nx * this.nz; k++) {
        const solid = this.hpGrid[base + k] > 0 ? 1 : 0;
        this.solidSlice[k] = solid;
        if (solid) anySolid = true;
      }

      const nextSliceMap = new Map<string, MergedBox3D>();
      if (anySolid) {
        const rects = greedyMergeGrid(this.solidSlice, this.nx, this.nz, this.sliceVisited);
        const y0 = iy * cellH;
        const y1 = (iy + 1) * cellH;
        for (let i = 0; i < rects.length; i++) {
          const rc = rects[i];
          const key = `${rc.c0},${rc.r0},${rc.w},${rc.h}`;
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
      prevSliceMap = nextSliceMap;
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
    this.rebarMesh.isVisible = this.hasDamage && this.intactCount < this.totalVoxels;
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
