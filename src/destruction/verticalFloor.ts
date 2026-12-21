import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import { greedyMergeGrid, type SurfaceMaterialId } from './materials';
import { appendExtrudedBox, applyBoxBuffersToMesh, createBoxMeshBuffers } from './extrudedGeometry';
import type { DestructionDebrisPool } from './debrisPool';

export interface VerticalFloorOptions {
  id: string;
  /** Center X, top surface Y, center Z in world space. */
  position: Vector3;
  width: number;
  depth: number;
  thickness?: number;
  cols?: number;
  rows?: number;
  joistSpacing?: number;
}

/**
 * Destructible vertical play floor/ceiling panel:
 * - Top wooden floorboards + bottom plaster ceiling skin (cellular greedy-merged 3D geometry)
 * - Permanent indestructible internal timber/steel joists every 0.45m (shoot down/up between joists without falling!)
 * - Permanent walkable Havok floor collider aligned with the structural joists
 */
export class VerticalFloorPanel {
  public readonly id: string;
  public readonly root: TransformNode;
  public readonly width: number;
  public readonly depth: number;
  public readonly thickness: number;
  public readonly cols: number;
  public readonly rows: number;

  public readonly topMesh: Mesh;
  public readonly bottomMesh: Mesh;
  public readonly joistsMesh: Mesh;
  private readonly floorColliderMesh: Mesh;
  private readonly floorAggregate: PhysicsAggregate;

  private readonly topGrid: Uint8Array;
  private readonly bottomGrid: Uint8Array;
  private readonly mergeVisited: Uint8Array;
  private readonly scene: Scene;
  private readonly debris: DestructionDebrisPool;
  private readonly disposableMats: PBRMaterial[] = [];
  private batching = false;
  private pendingTop = false;
  private pendingBottom = false;

  constructor(scene: Scene, debris: DestructionDebrisPool, opts: VerticalFloorOptions) {
    this.scene = scene;
    this.debris = debris;
    this.id = opts.id;
    this.width = opts.width;
    this.depth = opts.depth;
    this.thickness = opts.thickness ?? 0.24;
    this.cols = opts.cols ?? 16;
    this.rows = opts.rows ?? 16;

    this.root = new TransformNode(`vfloor_${this.id}`, scene);
    this.root.position.copyFrom(opts.position);

    this.topGrid = new Uint8Array(this.cols * this.rows);
    this.bottomGrid = new Uint8Array(this.cols * this.rows);
    this.mergeVisited = new Uint8Array(this.cols * this.rows);
    this.topGrid.fill(1);
    this.bottomGrid.fill(1);

    const woodFloorMat = this.createWoodFloorMaterial();
    const ceilingPlasterMat = this.makePbr(`${this.id}_ceil_mat`, [0.68, 0.67, 0.64], 0.88, 0.02);
    const joistSteelMat = this.makePbr(`${this.id}_joist_mat`, [0.24, 0.22, 0.20], 0.48, 0.68);
    this.disposableMats.push(woodFloorMat, ceilingPlasterMat, joistSteelMat);

    this.topMesh = new Mesh(`${this.id}_top_wood`, scene);
    this.topMesh.parent = this.root;
    this.topMesh.material = woodFloorMat;
    this.topMesh.receiveShadows = true;
    this.topMesh.isPickable = true;
    this.topMesh.checkCollisions = false;
    this.topMesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'drywall_sheet' as SurfaceMaterialId,
      verticalFloor: this,
      floorSide: 'top',
    };

    this.bottomMesh = new Mesh(`${this.id}_bottom_ceiling`, scene);
    this.bottomMesh.parent = this.root;
    this.bottomMesh.material = ceilingPlasterMat;
    this.bottomMesh.receiveShadows = true;
    this.bottomMesh.isPickable = true;
    this.bottomMesh.checkCollisions = false;
    this.bottomMesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'drywall_sheet' as SurfaceMaterialId,
      verticalFloor: this,
      floorSide: 'bottom',
    };

    this.joistsMesh = new Mesh(`${this.id}_joists`, scene);
    this.joistsMesh.parent = this.root;
    this.joistsMesh.material = joistSteelMat;
    this.joistsMesh.receiveShadows = true;
    this.joistsMesh.isPickable = true;
    this.joistsMesh.checkCollisions = false;
    this.joistsMesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'reinforced_steel' as SurfaceMaterialId,
    };
    this.buildJoists(opts.joistSpacing ?? 0.45);

    // Invisible non-pickable Havok floor plane resting across the indestructible joists so players can walk over blown floors
    this.floorColliderMesh = MeshBuilder.CreateBox(
      `${this.id}_joist_walk_collider`,
      { width: this.width, height: 0.06, depth: this.depth },
      scene,
    );
    this.floorColliderMesh.parent = this.root;
    this.floorColliderMesh.position.set(0, -0.04, 0);
    this.floorColliderMesh.isVisible = false;
    this.floorColliderMesh.isPickable = false;
    this.floorColliderMesh.checkCollisions = true;
    this.floorColliderMesh.metadata = { isWorldCollider: true };
    this.floorAggregate = new PhysicsAggregate(
      this.floorColliderMesh,
      PhysicsShapeType.BOX,
      { mass: 0, friction: 0.85 },
      scene,
    );

    this.rebuildSkin('top');
    this.rebuildSkin('bottom');
  }

  private makePbr(
    name: string,
    rgb: [number, number, number],
    roughness: number,
    metallic: number,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, this.scene);
    mat.albedoColor = new Color3(rgb[0], rgb[1], rgb[2]);
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.usePhysicalLightFalloff = false;
    return mat;
  }

  private createWoodFloorMaterial(): PBRMaterial {
    const tex = new DynamicTexture(`${this.id}_wood_tex`, { width: 512, height: 512 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#8b6844';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? 'rgba(65, 42, 22, 0.22)' : 'rgba(155, 118, 76, 0.14)';
      ctx.fillRect(0, y, 512, 30);
      ctx.fillStyle = 'rgba(32, 20, 12, 0.45)';
      ctx.fillRect(0, y + 30, 512, 2);
    }
    tex.update(true);
    const mat = new PBRMaterial(`${this.id}_wood_mat`, this.scene);
    mat.albedoTexture = tex;
    mat.roughness = 0.76;
    mat.metallic = 0.04;
    mat.usePhysicalLightFalloff = false;
    return mat;
  }

  private buildJoists(spacing: number): void {
    const buf = createBoxMeshBuffers();
    const halfW = this.width * 0.5;
    const halfD = this.depth * 0.5;
    const joistW = 0.055;
    const y0 = -this.thickness + 0.032;
    const y1 = -0.032;

    const count = Math.max(2, Math.floor(this.width / spacing));
    for (let i = 0; i <= count; i++) {
      const x = -halfW + (i / count) * this.width;
      const clampedX0 = Math.max(-halfW, x - joistW * 0.5);
      const clampedX1 = Math.min(halfW, x + joistW * 0.5);
      appendExtrudedBox(buf, clampedX0, y0, -halfD, clampedX1, y1, halfD);
    }
    applyBoxBuffersToMesh(buf, this.joistsMesh);
  }

  public getAllMeshes(): AbstractMesh[] {
    return [this.topMesh, this.bottomMesh, this.joistsMesh];
  }

  public getIntactRatio(): number {
    let intact = 0;
    const total = this.cols * this.rows * 2;
    for (let i = 0; i < this.topGrid.length; i++) {
      intact += this.topGrid[i] + this.bottomGrid[i];
    }
    return Number((intact / total).toFixed(3));
  }

  public beginBatch(): void {
    this.batching = true;
  }

  public flushBatch(): void {
    if (!this.batching) return;
    this.batching = false;
    if (this.pendingTop) this.rebuildSkin('top');
    if (this.pendingBottom) this.rebuildSkin('bottom');
    this.pendingTop = false;
    this.pendingBottom = false;
  }

  public applyDamage(worldPoint: Vector3, radius: number, hitNormal: Vector3): boolean {
    const lx = worldPoint.x - this.root.position.x;
    const lz = worldPoint.z - this.root.position.z;
    if (Math.abs(lx) > this.width * 0.5 + radius || Math.abs(lz) > this.depth * 0.5 + radius) {
      return false;
    }

    const cTop = this.carveCells(this.topGrid, lx, lz, radius);
    const cBot = this.carveCells(this.bottomGrid, lx, lz, radius);
    if (this.batching) {
      if (cTop > 0) this.pendingTop = true;
      if (cBot > 0) this.pendingBottom = true;
    } else {
      if (cTop > 0) this.rebuildSkin('top');
      if (cBot > 0) this.rebuildSkin('bottom');
    }

    if (cTop > 0 || cBot > 0) {
      this.debris.spawnBurst('wood', worldPoint, hitNormal, radius > 0.4 ? 16 : 6, 4.5, 0.02);
      this.debris.spawnBurst('drywall', worldPoint, new Vector3(0, -1, 0), radius > 0.4 ? 14 : 4, 3.2, 0.02);
      return true;
    }
    return false;
  }

  private carveCells(grid: Uint8Array, lx: number, lz: number, radius: number): number {
    const cellW = this.width / this.cols;
    const cellD = this.depth / this.rows;
    const rEff = Math.max(0.11, radius);
    let carved = 0;

    for (let r = 1; r < this.rows - 1; r++) {
      const cz = -this.depth * 0.5 + (r + 0.5) * cellD;
      const dz = cz - lz;
      for (let c = 1; c < this.cols - 1; c++) {
        const idx = r * this.cols + c;
        if (grid[idx] === 0) continue;
        const cx = -this.width * 0.5 + (c + 0.5) * cellW;
        const dx = cx - lx;
        const dist = Math.hypot(dx, dz);
        const jitter = 0.88 + 0.22 * Math.abs(Math.sin(c * 17.3 + r * 31.7));
        if (dist <= rEff * jitter) {
          grid[idx] = 0;
          carved += 1;
        }
      }
    }
    return carved;
  }

  private topIsCombinedSolid = false;

  private rebuildSkin(side: 'top' | 'bottom'): void {
    const allIntact = this.getIntactRatio() >= 0.999;
    if (side === 'bottom' && !allIntact && this.topIsCombinedSolid) {
      this.rebuildSkin('top');
    }

    const grid = side === 'top' ? this.topGrid : this.bottomGrid;
    const mesh = side === 'top' ? this.topMesh : this.bottomMesh;
    const rects = greedyMergeGrid(grid, this.cols, this.rows, this.mergeVisited);
    const buf = createBoxMeshBuffers();

    const cellW = this.width / this.cols;
    const cellD = this.depth / this.rows;
    const halfW = this.width * 0.5;
    const halfD = this.depth * 0.5;
    const skinH = 0.03;
    const combineSolid = side === 'top' && allIntact;
    if (side === 'top') this.topIsCombinedSolid = combineSolid;
    const y0 = combineSolid ? -this.thickness : side === 'top' ? -skinH : -this.thickness;
    const y1 = combineSolid ? 0 : side === 'top' ? 0 : -this.thickness + skinH;

    for (let i = 0; i < rects.length; i++) {
      const rc = rects[i];
      const x0 = -halfW + rc.c0 * cellW;
      const x1 = -halfW + (rc.c0 + rc.w) * cellW;
      const z0 = -halfD + rc.r0 * cellD;
      const z1 = -halfD + (rc.r0 + rc.h) * cellD;
      appendExtrudedBox(buf, x0, y0, z0, x1, y1, z1, rc.c0 / this.cols, rc.r0 / this.rows, (rc.c0 + rc.w) / this.cols, (rc.r0 + rc.h) / this.rows);
    }

    applyBoxBuffersToMesh(buf, mesh);
    this.bottomMesh.isVisible = !allIntact;
    this.joistsMesh.isVisible = !allIntact;
  }

  /** Restores top & bottom vertical floor skins intact for a fresh match round. */
  public reset(): void {
    this.batching = false;
    this.pendingTop = false;
    this.pendingBottom = false;
    this.topGrid.fill(1);
    this.bottomGrid.fill(1);
    this.rebuildSkin('top');
    this.rebuildSkin('bottom');
    this.bottomMesh.isVisible = false;
    this.joistsMesh.isVisible = false;
  }

  public dispose(): void {
    this.floorAggregate.dispose();
    this.floorColliderMesh.dispose();
    this.topMesh.dispose();
    this.bottomMesh.dispose();
    this.joistsMesh.dispose();
    for (const m of this.disposableMats) m.dispose();
    this.root.dispose();
  }
}

export interface CeilingHatchOptions {
  id: string;
  /** Center X, top floor Y, center Z. */
  position: Vector3;
  size?: number;
  thickness?: number;
  initiallyReinforced?: boolean;
  onHatchStateChange?: (hatchId: string, destroyed: boolean, reinforced: boolean) => void;
}

/**
 * 1.2m x 1.2m Siege-style destructible & reinforceable Ceiling Hatch.
 * Blowing open removes the Havok collider so operators & ragdolls drop straight down to 1F!
 */
export class CeilingHatch {
  public readonly id: string;
  public readonly root: TransformNode;
  public readonly size: number;
  public readonly thickness: number;

  public readonly frameMesh: Mesh;
  public readonly panelMesh: Mesh;
  public readonly reinforceMesh: Mesh;

  private readonly scene: Scene;
  private readonly debris: DestructionDebrisPool;
  private readonly initiallyReinforced: boolean;
  private readonly onHatchStateChange?: (hatchId: string, destroyed: boolean, reinforced: boolean) => void;
  private panelAggregate: PhysicsAggregate | null = null;
  private hp = 120;
  private destroyed = false;
  private reinforced = false;
  private readonly disposableMats: PBRMaterial[] = [];

  constructor(scene: Scene, debris: DestructionDebrisPool, opts: CeilingHatchOptions) {
    this.scene = scene;
    this.debris = debris;
    this.id = opts.id;
    this.size = opts.size ?? 1.24;
    this.thickness = opts.thickness ?? 0.22;
    this.initiallyReinforced = Boolean(opts.initiallyReinforced);
    this.onHatchStateChange = opts.onHatchStateChange;

    this.root = new TransformNode(`hatch_${this.id}`, scene);
    this.root.position.copyFrom(opts.position);

    const frameMat = new PBRMaterial(`${this.id}_frame_mat`, scene);
    frameMat.albedoColor = new Color3(0.20, 0.22, 0.26);
    frameMat.roughness = 0.50;
    frameMat.metallic = 0.65;
    frameMat.usePhysicalLightFalloff = false;

    const hatchMat = this.createHatchWoodMaterial();
    const reinfMat = new PBRMaterial(`${this.id}_reinf_mat`, scene);
    reinfMat.albedoColor = new Color3(0.18, 0.22, 0.27);
    reinfMat.roughness = 0.34;
    reinfMat.metallic = 0.85;
    reinfMat.usePhysicalLightFalloff = false;

    this.disposableMats.push(frameMat, hatchMat, reinfMat);

    // Indestructible perimeter rim framing the hatch drop opening
    this.frameMesh = new Mesh(`${this.id}_rim`, scene);
    this.frameMesh.parent = this.root;
    this.frameMesh.material = frameMat;
    this.frameMesh.receiveShadows = true;
    this.frameMesh.isPickable = false;
    const hs = this.size * 0.5;
    const rim = 0.08;
    const fBuf = createBoxMeshBuffers();
    appendExtrudedBox(fBuf, -hs - rim, -this.thickness, -hs - rim, hs + rim, 0.02, -hs);
    appendExtrudedBox(fBuf, -hs - rim, -this.thickness, hs, hs + rim, 0.02, hs + rim);
    appendExtrudedBox(fBuf, -hs - rim, -this.thickness, -hs, -hs, 0.02, hs);
    appendExtrudedBox(fBuf, hs, -this.thickness, -hs, hs + rim, 0.02, hs);
    applyBoxBuffersToMesh(fBuf, this.frameMesh);

    // Destructible wooden hatch door
    this.panelMesh = MeshBuilder.CreateBox(
      `${this.id}_wood_panel`,
      { width: this.size - 0.02, height: this.thickness * 0.85, depth: this.size - 0.02 },
      scene,
    );
    this.panelMesh.parent = this.root;
    this.panelMesh.position.set(0, -this.thickness * 0.5, 0);
    this.panelMesh.material = hatchMat;
    this.panelMesh.receiveShadows = true;
    this.panelMesh.isPickable = true;
    this.panelMesh.checkCollisions = true;
    this.panelMesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'wood_barricade' as SurfaceMaterialId,
      ceilingHatch: this,
    };

    // Reinforce steel plate overlay
    this.reinforceMesh = MeshBuilder.CreateBox(
      `${this.id}_steel_plate`,
      { width: this.size + 0.06, height: 0.06, depth: this.size + 0.06 },
      scene,
    );
    this.reinforceMesh.parent = this.root;
    this.reinforceMesh.position.set(0, 0.03, 0);
    this.reinforceMesh.material = reinfMat;
    this.reinforceMesh.isPickable = false;
    this.reinforceMesh.setEnabled(false);
    this.reinforceMesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'reinforced_steel' as SurfaceMaterialId,
      ceilingHatch: this,
    };

    this.createCollider();

    if (opts.initiallyReinforced) {
      this.deployReinforcement();
    }
  }

  private createHatchWoodMaterial(): PBRMaterial {
    const tex = new DynamicTexture(`${this.id}_tex`, { width: 256, height: 256 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#9a7144';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#4e351c';
    ctx.lineWidth = 6;
    for (let y = 32; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    // Bold amber tactical border + hatch icon cross-brace
    ctx.strokeStyle = '#eba834';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 232, 232);
    ctx.beginPath();
    ctx.moveTo(28, 28);
    ctx.lineTo(228, 228);
    ctx.moveTo(228, 28);
    ctx.lineTo(28, 228);
    ctx.stroke();
    tex.update(true);

    const mat = new PBRMaterial(`${this.id}_wood_mat`, this.scene);
    mat.albedoTexture = tex;
    mat.roughness = 0.78;
    mat.metallic = 0.05;
    mat.usePhysicalLightFalloff = false;
    return mat;
  }

  private createCollider(): void {
    this.panelAggregate?.dispose();
    this.panelMesh.rotationQuaternion = Quaternion.Identity();
    this.root.computeWorldMatrix(true);
    this.panelMesh.computeWorldMatrix(true);
    this.panelAggregate = new PhysicsAggregate(
      this.panelMesh,
      PhysicsShapeType.BOX,
      { mass: 0, friction: 0.8 },
      this.scene,
    );
  }

  public getAllMeshes(): AbstractMesh[] {
    return [this.frameMesh, this.panelMesh, this.reinforceMesh];
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public isReinforced(): boolean {
    return this.reinforced;
  }

  public deployReinforcement(): boolean {
    if (this.destroyed || this.reinforced) return false;
    this.reinforced = true;
    this.reinforceMesh.setEnabled(true);
    this.reinforceMesh.isPickable = true;
    this.panelMesh.metadata.surfaceMaterial = 'reinforced_steel';
    this.onHatchStateChange?.(this.id, false, true);
    return true;
  }

  public applyDamage(damage: number, piercesReinforcement = false): boolean {
    if (this.destroyed) return false;
    if (this.reinforced && !piercesReinforcement) {
      this.debris.spawnBurst('spark', this.root.position, Vector3.Up(), 10, 4.8, this.root.position.y + 0.04);
      return false;
    }

    this.hp -= damage;
    this.debris.spawnBurst('wood', this.root.position, Vector3.Up(), 8, 3.8, this.root.position.y + 0.04);
    if (this.hp <= 0) {
      this.destroy(piercesReinforcement);
      return true;
    }
    return false;
  }

  public destroy(forceThroughReinforcement = false): boolean {
    if (this.destroyed) return false;
    if (this.reinforced && !forceThroughReinforcement) return false;

    this.destroyed = true;
    this.panelMesh.setEnabled(false);
    this.panelMesh.isPickable = false;
    this.panelMesh.checkCollisions = false;
    this.reinforceMesh.setEnabled(false);
    this.reinforceMesh.isPickable = false;
    this.panelAggregate?.dispose();
    this.panelAggregate = null;

    const p = this.root.position;
    this.debris.spawnBurst('wood', p, Vector3.Up(), 26, 5.5, 0.03, 1.35);
    this.debris.spawnBurst('wood', p, Vector3.Down(), 18, 4.2, 0.03, 1.25);
    if (this.reinforced) {
      this.debris.spawnBurst('spark', p, Vector3.Up(), 24, 7.0, 0.03, 1.3);
    }
    this.onHatchStateChange?.(this.id, true, this.reinforced);
    return true;
  }

  /** Restores the ceiling hatch intact (and its initial reinforcement state) for a new match round. */
  public reset(): void {
    this.hp = 120;
    this.destroyed = false;
    this.reinforced = false;
    this.panelMesh.setEnabled(true);
    this.panelMesh.isPickable = true;
    this.panelMesh.checkCollisions = true;
    this.panelMesh.metadata.surfaceMaterial = 'wood_barricade';
    this.reinforceMesh.setEnabled(false);
    this.reinforceMesh.isPickable = false;
    this.createCollider();
    if (this.initiallyReinforced) {
      this.deployReinforcement();
    } else {
      this.onHatchStateChange?.(this.id, false, false);
    }
  }

  public dispose(): void {
    this.panelAggregate?.dispose();
    if (!this.frameMesh.isDisposed()) this.frameMesh.dispose();
    if (!this.panelMesh.isDisposed()) this.panelMesh.dispose();
    if (!this.reinforceMesh.isDisposed()) this.reinforceMesh.dispose();
    for (const m of this.disposableMats) m.dispose();
    if (!this.root.isDisposed()) this.root.dispose();
  }
}
