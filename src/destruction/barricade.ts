import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsShapeBox, PhysicsShapeContainer } from '@babylonjs/core/Physics/v2/physicsShape';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import { CollisionLayer } from '../engine/physics';
import type { VaultZone } from '../player/fpsController';
import { greedyMergeGrid, type SurfaceMaterialId } from './materials';
import { appendExtrudedBox, applyBoxBuffersToMesh, createBoxMeshBuffers } from './extrudedGeometry';
import type { DestructionDebrisPool } from './debrisPool';

export interface DoorBarricadeOptions {
  id: string;
  /** Center X, floor Y, center Z of doorway/window opening. */
  position: Vector3;
  yawRad?: number;
  width?: number;
  height?: number;
  isWindow?: boolean;
  onStateChange?: (barricadeId: string, openness: number, collapsed: boolean, vaultable: boolean) => void;
}

const PLANK_COLS = 3;
const PLANK_ROWS = 6;

/**
 * Plank-by-plank Siege doorway/window barricade:
 * - 6 horizontal yellow-X wooden planks x 3 destructible segments = 18 segments in 1 draw call
 * - Gunfire snaps individual segments for pixel peeks & 0.78x wallbangs
 * - 1 melee hit snaps a local cluster (peek/grenade gap); 2 melee hits open a vaultable breach;
 *   3 melee hits or any explosive collapses the entire barricade into flying Havok wood splinters
 */
export class DoorBarricade {
  public readonly id: string;
  public readonly root: TransformNode;
  public readonly width: number;
  public readonly height: number;
  public readonly yawRad: number;
  public readonly isWindow: boolean;
  public readonly mesh: Mesh;

  private readonly scene: Scene;
  private readonly debris: DestructionDebrisPool;
  private readonly onStateChange?: (
    barricadeId: string,
    openness: number,
    collapsed: boolean,
    vaultable: boolean,
  ) => void;

  private readonly segments = new Uint8Array(PLANK_COLS * PLANK_ROWS);
  private readonly visited = new Uint8Array(PLANK_COLS * PLANK_ROWS);
  private meleeHits = 0;
  private collapsed = false;
  private vaultable = false;
  private openness = 0;

  private colliderBody: PhysicsBody | null = null;
  private containerShape: PhysicsShapeContainer | null = null;
  private childShapes: PhysicsShapeBox[] = [];
  private readonly mat: PBRMaterial;
  private readonly cosYaw: number;
  private readonly sinYaw: number;
  private batching = false;
  private pendingRebuild = false;

  constructor(scene: Scene, debris: DestructionDebrisPool, opts: DoorBarricadeOptions) {
    this.scene = scene;
    this.debris = debris;
    this.id = opts.id;
    this.width = opts.width ?? 1.24;
    this.height = opts.height ?? 2.15;
    this.yawRad = opts.yawRad ?? 0;
    this.isWindow = opts.isWindow ?? false;
    this.cosYaw = Math.cos(this.yawRad);
    this.sinYaw = Math.sin(this.yawRad);
    this.onStateChange = opts.onStateChange;

    this.segments.fill(1);

    this.root = new TransformNode(`barricade_${this.id}`, scene);
    this.root.position.copyFrom(opts.position);
    this.root.rotationQuaternion = Quaternion.FromEulerAngles(0, this.yawRad, 0);

    this.mat = this.createBarricadeMaterial();
    this.mesh = new Mesh(`${this.id}_planks`, scene);
    this.mesh.parent = this.root;
    this.mesh.material = this.mat;
    this.mesh.receiveShadows = true;
    this.mesh.isPickable = true;
    this.mesh.checkCollisions = true;
    this.mesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'wood_barricade' as SurfaceMaterialId,
      barricade: this,
    };

    this.root.computeWorldMatrix(true);
    this.colliderBody = new PhysicsBody(this.root, PhysicsMotionType.STATIC, false, scene);
    this.rebuildVisualAndCollider();
  }

  private createBarricadeMaterial(): PBRMaterial {
    const tex = new DynamicTexture(`${this.id}_tex`, { width: 512, height: 512 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    // Unmistakable Siege tactical yellow + timber slat barricade texture
    ctx.fillStyle = '#c89b2d';
    ctx.fillRect(0, 0, 512, 512);

    // Plank horizontal seams & wood grain shading
    const rowH = 512 / PLANK_ROWS;
    for (let r = 0; r < PLANK_ROWS; r++) {
      const y = r * rowH;
      ctx.fillStyle = r % 2 === 0 ? 'rgba(92, 62, 22, 0.16)' : 'rgba(255, 224, 128, 0.12)';
      ctx.fillRect(0, y, 512, rowH - 5);
      ctx.fillStyle = '#2d2315';
      ctx.fillRect(0, y + rowH - 5, 512, 5);
    }

    // Bold dark-charcoal tactical X spray stencil across the planks
    ctx.strokeStyle = '#1b1d21';
    ctx.lineWidth = 36;
    ctx.beginPath();
    ctx.moveTo(56, 56);
    ctx.lineTo(456, 456);
    ctx.moveTo(456, 56);
    ctx.lineTo(56, 456);
    ctx.stroke();

    // Inner bright yellow diamond outline
    ctx.strokeStyle = '#f2c144';
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, 472, 472);
    tex.update(true);

    const mat = new PBRMaterial(`${this.id}_mat`, this.scene);
    mat.albedoTexture = tex;
    mat.roughness = 0.72;
    mat.metallic = 0.06;
    mat.usePhysicalLightFalloff = false;
    return mat;
  }

  public getAllMeshes(): AbstractMesh[] {
    return [this.mesh];
  }

  public isCollapsed(): boolean {
    return this.collapsed;
  }

  public isVaultable(): boolean {
    return this.vaultable && !this.collapsed;
  }

  public getIntactSegmentCount(): number {
    let c = 0;
    for (let i = 0; i < this.segments.length; i++) c += this.segments[i];
    return c;
  }

  public getOpenness(): number {
    return this.openness;
  }

  public getVaultZoneIfReady(): VaultZone | null {
    if (!this.vaultable || this.collapsed) return null;
    return {
      id: `barricade_vault_${this.id}`,
      center: new Vector3(this.root.position.x, this.root.position.y + 0.88, this.root.position.z),
      normal: new Vector3(this.sinYaw, 0, this.cosYaw),
      halfWidth: this.width * 0.45,
      depth: 0.35,
      topY: this.root.position.y + 0.88,
      floorY: this.root.position.y,
    };
  }

  private worldToLocal(worldPoint: Vector3): { lx: number; ly: number } {
    const dx = worldPoint.x - this.root.position.x;
    const dy = worldPoint.y - this.root.position.y;
    const dz = worldPoint.z - this.root.position.z;
    const lx = dx * this.cosYaw - dz * this.sinYaw;
    return { lx, ly: dy };
  }

  public beginBatch(): void {
    this.batching = true;
  }

  public flushBatch(): void {
    if (!this.batching) return;
    this.batching = false;
    if (this.pendingRebuild) {
      this.pendingRebuild = false;
      this.evaluateAndRebuild();
    }
  }

  /** Bullet hit breaks the specific struck wooden plank segment (plus adjacent on shotgun). */
  public applyBulletHit(worldPoint: Vector3, hitNormal: Vector3, heavyPellet = false): boolean {
    if (this.collapsed) return false;
    const { lx, ly } = this.worldToLocal(worldPoint);
    const col = Math.max(0, Math.min(PLANK_COLS - 1, Math.floor(((lx + this.width * 0.5) / this.width) * PLANK_COLS)));
    const row = Math.max(0, Math.min(PLANK_ROWS - 1, Math.floor((ly / this.height) * PLANK_ROWS)));

    let broke = 0;
    if (this.segments[row * PLANK_COLS + col] === 1) {
      this.segments[row * PLANK_COLS + col] = 0;
      broke += 1;
    }
    if (heavyPellet) {
      // Close-range shotgun blows adjacent segments too
      const neighbors: Array<[number, number]> = [
        [row, col - 1],
        [row, col + 1],
        [row - 1, col],
        [row + 1, col],
      ];
      for (const [nr, nc] of neighbors) {
        if (nr >= 0 && nr < PLANK_ROWS && nc >= 0 && nc < PLANK_COLS) {
          if (this.segments[nr * PLANK_COLS + nc] === 1) {
            this.segments[nr * PLANK_COLS + nc] = 0;
            broke += 1;
          }
        }
      }
    }

    if (broke > 0) {
      this.debris.spawnBurst('wood', worldPoint, hitNormal, heavyPellet ? 14 : 6, 4.6, this.root.position.y + 0.02);
      if (this.batching) {
        this.pendingRebuild = true;
      } else {
        this.evaluateAndRebuild();
      }
      return true;
    }
    return false;
  }

  /**
   * Melee strike:
   * - 1st hit: snaps local 3-4 segments (instant peek / throw gap)
   * - 2nd hit: snaps mid/lower-mid planks creating a vaultable breach
   * - 3rd hit: collapses entire barricade into flying wood splinters!
   */
  public applyMeleeHit(worldPoint: Vector3, hitNormal: Vector3): boolean {
    if (this.collapsed) return false;
    this.meleeHits += 1;

    if (this.meleeHits >= 3) {
      return this.collapse(worldPoint, hitNormal);
    }

    const { lx, ly } = this.worldToLocal(worldPoint);
    const col = Math.max(0, Math.min(PLANK_COLS - 1, Math.floor(((lx + this.width * 0.5) / this.width) * PLANK_COLS)));
    const row = Math.max(0, Math.min(PLANK_ROWS - 1, Math.floor((ly / this.height) * PLANK_ROWS)));

    if (this.meleeHits === 1) {
      // Snap local cluster of 4 plank segments
      const targets: Array<[number, number]> = [
        [row, col],
        [row, Math.min(PLANK_COLS - 1, col + 1)],
        [Math.max(0, row - 1), col],
        [Math.min(PLANK_ROWS - 1, row + 1), col],
      ];
      for (const [r, c] of targets) {
        this.segments[r * PLANK_COLS + c] = 0;
      }
      this.debris.spawnBurst('wood', worldPoint, hitNormal, 14, 4.8, this.root.position.y + 0.02, 1.2);
    } else if (this.meleeHits === 2) {
      // Clear mid-body vaultable opening (rows 1..3 = 1.07m tall), keeping bottom kicker & top header planks intact until 3rd hit!
      for (let r = 1; r <= 3; r++) {
        for (let c = 0; c < PLANK_COLS; c++) {
          this.segments[r * PLANK_COLS + c] = 0;
        }
      }
      this.vaultable = true;
      this.debris.spawnBurst('wood', worldPoint, hitNormal, 20, 5.4, this.root.position.y + 0.02, 1.3);
    }

    this.evaluateAndRebuild();
    return true;
  }

  /** Collapses the entire barricade immediately (3rd melee hit, impact/frag/breach blast, or vault-through). */
  public collapse(origin?: Vector3, normal?: Vector3): boolean {
    if (this.collapsed) return false;
    this.collapsed = true;
    this.vaultable = false;
    this.segments.fill(0);
    this.openness = 1.0;

    const p = origin ?? new Vector3(this.root.position.x, this.root.position.y + 1.1, this.root.position.z);
    const n = normal ?? new Vector3(this.sinYaw, 0.25, this.cosYaw);
    this.debris.spawnBurst('wood', p, n, 26, 6.4, this.root.position.y + 0.02, 1.35);
    this.debris.spawnBurst('wood', p, n.scale(-1), 18, 5.2, this.root.position.y + 0.02, 1.2);

    this.rebuildVisualAndCollider();
    this.onStateChange?.(this.id, 1.0, true, false);
    return true;
  }

  private evaluateAndRebuild(): void {
    const intact = this.getIntactSegmentCount();
    const total = PLANK_COLS * PLANK_ROWS;
    if (intact === 0) {
      this.collapsed = true;
      this.vaultable = false;
      this.openness = 1.0;
      this.rebuildVisualAndCollider();
      this.onStateChange?.(this.id, 1.0, true, false);
      return;
    }

    // Check if rows 1..3 are mostly broken -> becomes vaultable even from gunfire!
    let midIntact = 0;
    for (let r = 1; r <= 3; r++) {
      for (let c = 0; c < PLANK_COLS; c++) {
        midIntact += this.segments[r * PLANK_COLS + c];
      }
    }
    if (midIntact <= 2) {
      this.vaultable = true;
    }

    this.openness = Number((1 - intact / total).toFixed(3));
    this.rebuildVisualAndCollider();
    this.onStateChange?.(this.id, this.openness, this.collapsed, this.vaultable);
  }

  private rebuildVisualAndCollider(): void {
    const buf = createBoxMeshBuffers();
    const cellW = this.width / PLANK_COLS;
    const cellH = this.height / PLANK_ROWS;
    const halfW = this.width * 0.5;
    const halfD = 0.032;
    const seamGap = 0.008;

    for (let r = 0; r < PLANK_ROWS; r++) {
      for (let c = 0; c < PLANK_COLS; c++) {
        if (this.segments[r * PLANK_COLS + c] === 0) continue;
        const x0 = -halfW + c * cellW + 0.004;
        const x1 = -halfW + (c + 1) * cellW - 0.004;
        const y0 = r * cellH + seamGap;
        const y1 = (r + 1) * cellH - seamGap;
        appendExtrudedBox(
          buf,
          x0,
          y0,
          -halfD,
          x1,
          y1,
          halfD,
          c / PLANK_COLS,
          r / PLANK_ROWS,
          (c + 1) / PLANK_COLS,
          (r + 1) / PLANK_ROWS,
        );
      }
    }
    applyBoxBuffersToMesh(buf, this.mesh);

    // Rebuild Havok PhysicsShapeContainer cleanly
    const prevContainer = this.containerShape;
    const prevChildren = this.childShapes;

    if (this.collapsed) {
      this.mesh.isPickable = false;
      this.mesh.checkCollisions = false;
      if (this.colliderBody) {
        this.colliderBody.dispose();
        this.colliderBody = null;
      }
      this.containerShape = null;
      this.childShapes = [];
    } else if (this.colliderBody) {
      const rects = greedyMergeGrid(this.segments, PLANK_COLS, PLANK_ROWS, this.visited);
      const nextContainer = new PhysicsShapeContainer(this.scene);
      const memberMask = CollisionLayer.BARRICADE | CollisionLayer.WORLD_STATIC;
      const collideMask =
        CollisionLayer.PLAYER_BODY | CollisionLayer.DEBRIS | CollisionLayer.GADGET | CollisionLayer.DRONE;
      nextContainer.filterMembershipMask = memberMask;
      nextContainer.filterCollideMask = collideMask;
      const nextChildren: PhysicsShapeBox[] = [];
      for (let i = 0; i < rects.length; i++) {
        const rc = rects[i];
        const bxW = rc.w * cellW;
        const bxH = rc.h * cellH;
        const cx = -halfW + (rc.c0 + rc.w * 0.5) * cellW;
        const cy = (rc.r0 + rc.h * 0.5) * cellH;
        const box = new PhysicsShapeBox(
          new Vector3(cx, cy, 0),
          Quaternion.Identity(),
          new Vector3(bxW, bxH, 0.08),
          this.scene,
        );
        box.filterMembershipMask = memberMask;
        box.filterCollideMask = collideMask;
        nextContainer.addChild(box);
        nextChildren.push(box);
      }
      this.colliderBody.shape = nextContainer;
      this.containerShape = nextContainer;
      this.childShapes = nextChildren;
    }

    if (prevContainer) prevContainer.dispose();
    for (const ch of prevChildren) ch.dispose();
  }

  /** Restores all 18 wooden plank segments, Havok collider, and intact state for a fresh match round. */
  public reset(): void {
    this.batching = false;
    this.pendingRebuild = false;
    this.segments.fill(1);
    this.meleeHits = 0;
    this.collapsed = false;
    this.vaultable = false;
    this.openness = 0;

    this.mesh.setEnabled(true);
    this.mesh.isPickable = true;
    this.mesh.checkCollisions = true;

    if (!this.colliderBody) {
      this.root.computeWorldMatrix(true);
      this.colliderBody = new PhysicsBody(this.root, PhysicsMotionType.STATIC, false, this.scene);
    }
    this.rebuildVisualAndCollider();
    this.onStateChange?.(this.id, 0, false, false);
  }

  public dispose(): void {
    this.colliderBody?.dispose();
    this.containerShape?.dispose();
    for (const s of this.childShapes) s.dispose();
    this.mesh.dispose();
    this.mat.dispose();
    this.root.dispose();
  }
}
