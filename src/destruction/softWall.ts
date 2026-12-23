import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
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

export interface SoftWallOptions {
  id: string;
  /** Center X, bottom Y (floor level), center Z in world space. */
  position: Vector3;
  /** Y-axis rotation in radians (0 = wall runs along X, front faces +Z). */
  yawRad?: number;
  width?: number;
  height?: number;
  thickness?: number;
  cols?: number;
  rows?: number;
  initiallyReinforced?: boolean;
  tintHex?: string;
  exteriorStyle?: 'drywall' | 'garage_door';
  onDestructionChange?: (wallId: string, openness: number, walkableBreach: boolean) => void;
}

interface StudSegment {
  studIndex: number;
  segIndex: number;
  xCenter: number;
  y0: number;
  y1: number;
  hp: number;
  intact: boolean;
}

const STUD_COUNT = 6;
const STUD_SEGMENTS = 3;
const COLLIDER_COLS = 8;
const COLLIDER_ROWS = 10;
const SCRATCH_BOX_CENTER = new Vector3();
const SCRATCH_BOX_EXTENTS = new Vector3();
const IDENTITY_QUAT = Quaternion.Identity();

/**
 * Multi-layer Rainbow Six Siege soft wall:
 * - Front & back cellular 3D extruded drywall skins (`24x30` greedy-merged with real bevel depth)
 * - 6 internal structural wood studs (18 destructible vertical segments) blocking movement until blown out
 * - Dynamic Havok PhysicsShapeContainer compound collider rebuilt live on every breach (zero leaks)
 * - Deployable metallic Hard Reinforcement immune to soft breachers & counterable only by Hard Breacher
 */
export class SoftWallPanel {
  public readonly id: string;
  public readonly root: TransformNode;
  public readonly width: number;
  public readonly height: number;
  public readonly thickness: number;
  public readonly cols: number;
  public readonly rows: number;
  public readonly yawRad: number;

  public readonly frontMesh: Mesh;
  public readonly backMesh: Mesh;
  public readonly studsMesh: Mesh;
  public readonly frameMesh: Mesh;
  public readonly reinforceMesh: Mesh;
  public readonly reinforceSpikesMesh: Mesh;

  private readonly scene: Scene;
  private readonly debris: DestructionDebrisPool;
  private readonly onDestructionChange?: (wallId: string, openness: number, walkableBreach: boolean) => void;

  private readonly frontGrid: Uint8Array;
  private readonly backGrid: Uint8Array;
  private readonly reinforceGrid: Uint8Array;
  private readonly walkGrid: Uint8Array;
  private readonly mergeVisited: Uint8Array;
  private readonly studs: StudSegment[] = [];

  private readonly initiallyReinforced: boolean;
  private isReinforced = false;
  private openness = 0;
  private walkableBreach = false;
  private colliderBody: PhysicsBody | null = null;
  private containerShape: PhysicsShapeContainer | null = null;
  private childShapes: PhysicsShapeBox[] = [];

  private readonly cosYaw: number;
  private readonly sinYaw: number;
  private readonly disposableMats: PBRMaterial[] = [];
  private batching = false;
  private pendingFront = false;
  private pendingBack = false;
  private pendingStuds = false;
  private pendingCollider = false;
  private deferredHavokColliderDirty = false;
  private smallBulletHitsSinceCollider = 0;

  constructor(scene: Scene, debris: DestructionDebrisPool, opts: SoftWallOptions) {
    this.scene = scene;
    this.debris = debris;
    this.id = opts.id;
    this.width = opts.width ?? 2.4;
    this.height = opts.height ?? 3.0;
    this.thickness = opts.thickness ?? 0.16;
    this.cols = opts.cols ?? 24;
    this.rows = opts.rows ?? 30;
    this.yawRad = opts.yawRad ?? 0;
    this.cosYaw = Math.cos(this.yawRad);
    this.sinYaw = Math.sin(this.yawRad);
    this.initiallyReinforced = Boolean(opts.initiallyReinforced);
    this.onDestructionChange = opts.onDestructionChange;

    this.root = new TransformNode(`softwall_${this.id}`, scene);
    this.root.position.copyFrom(opts.position);
    this.root.rotationQuaternion = Quaternion.FromEulerAngles(0, this.yawRad, 0);

    this.frontGrid = new Uint8Array(this.cols * this.rows);
    this.backGrid = new Uint8Array(this.cols * this.rows);
    this.reinforceGrid = new Uint8Array(this.cols * this.rows);
    this.walkGrid = new Uint8Array(COLLIDER_COLS * COLLIDER_ROWS);
    this.mergeVisited = new Uint8Array(this.cols * this.rows);

    this.frontGrid.fill(1);
    this.backGrid.fill(1);
    this.reinforceGrid.fill(1);

    // Initialize 6 vertical structural wooden studs x 3 vertical segments
    const usableH = this.height - 0.14;
    const segH = usableH / STUD_SEGMENTS;
    for (let s = 0; s < STUD_COUNT; s++) {
      const frac = (s + 0.5) / STUD_COUNT;
      const xCenter = -this.width * 0.5 + frac * this.width;
      for (let k = 0; k < STUD_SEGMENTS; k++) {
        this.studs.push({
          studIndex: s,
          segIndex: k,
          xCenter,
          y0: 0.07 + k * segH,
          y1: 0.07 + (k + 1) * segH,
          hp: 100,
          intact: true,
        });
      }
    }

    // Distinct, unmistakable Siege-style soft-wall material (warm oak/gypsum panel contrast vs solid plaster!)
    const drywallMat = this.createDrywallMaterial(opts.tintHex ?? '#b6976c', opts.exteriorStyle ?? 'drywall');
    const woodStudMat = this.makePbr(`${this.id}_stud_mat`, [0.58, 0.39, 0.21], 0.80, 0.04);
    const frameMat = this.makePbr(`${this.id}_frame_mat`, [0.22, 0.24, 0.28], 0.52, 0.55);
    const steelReinforceMat = this.createReinforcementMaterial();
    const spikeAmberMat = this.makePbr(`${this.id}_spike_mat`, [0.92, 0.64, 0.14], 0.38, 0.45);
    this.disposableMats.push(drywallMat, woodStudMat, frameMat, steelReinforceMat, spikeAmberMat);

    // Front & back extruded cellular drywall skins
    this.frontMesh = new Mesh(`${this.id}_front_drywall`, scene);
    this.frontMesh.parent = this.root;
    this.frontMesh.material = drywallMat;
    this.frontMesh.receiveShadows = true;
    this.frontMesh.isPickable = true;
    this.frontMesh.checkCollisions = true;
    this.frontMesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'drywall_sheet' as SurfaceMaterialId,
      softWall: this,
      wallSide: 'front',
    };

    this.backMesh = new Mesh(`${this.id}_back_drywall`, scene);
    this.backMesh.parent = this.root;
    this.backMesh.material = drywallMat;
    this.backMesh.receiveShadows = true;
    this.backMesh.isPickable = true;
    this.backMesh.checkCollisions = true;
    this.backMesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'drywall_sheet' as SurfaceMaterialId,
      softWall: this,
      wallSide: 'back',
    };

    // Internal structural wood studs mesh (1 draw call for all 18 destructible segments)
    this.studsMesh = new Mesh(`${this.id}_wood_studs`, scene);
    this.studsMesh.parent = this.root;
    this.studsMesh.material = woodStudMat;
    this.studsMesh.receiveShadows = true;
    this.studsMesh.isPickable = true;
    this.studsMesh.checkCollisions = true;
    this.studsMesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'wood_stud' as SurfaceMaterialId,
      softWall: this,
      wallSide: 'stud',
    };

    // Indestructible top/bottom/side steel mounting channels so breaches frame cleanly without floating bits
    this.frameMesh = new Mesh(`${this.id}_channel_frame`, scene);
    this.frameMesh.parent = this.root;
    this.frameMesh.material = frameMat;
    this.frameMesh.receiveShadows = true;
    this.frameMesh.isPickable = true;
    this.frameMesh.checkCollisions = true;
    this.frameMesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'concrete' as SurfaceMaterialId,
    };
    this.buildFrameChannel();

    // Deployable metallic Hard Reinforcement plate (cellular so Hard Breacher thermite cuts real openings!)
    this.reinforceMesh = new Mesh(`${this.id}_hard_reinforcement`, scene);
    this.reinforceMesh.parent = this.root;
    this.reinforceMesh.material = steelReinforceMat;
    this.reinforceMesh.receiveShadows = true;
    this.reinforceMesh.isPickable = false;
    this.reinforceMesh.checkCollisions = false;
    this.reinforceMesh.setEnabled(false);
    this.reinforceMesh.metadata = {
      isWorldCollider: true,
      surfaceMaterial: 'reinforced_steel' as SurfaceMaterialId,
      softWall: this,
      wallSide: 'reinforcement',
    };

    // Yellow locking anchor spikes protruding slightly through front & back when reinforced (iconic Siege cue!)
    this.reinforceSpikesMesh = this.buildReinforceSpikes(spikeAmberMat);
    this.reinforceSpikesMesh.setEnabled(false);

    // Create static Havok PhysicsBody on the wall root after forcing world matrix update
    this.root.computeWorldMatrix(true);
    this.colliderBody = new PhysicsBody(this.root, PhysicsMotionType.STATIC, false, scene);

    this.rebuildDrywallMesh('front');
    this.rebuildDrywallMesh('back');
    this.rebuildStudsMesh();
    this.rebuildHavokCollider();

    if (opts.initiallyReinforced) {
      this.deployReinforcement();
    }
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

  private createDrywallMaterial(tintHex: string, style: 'drywall' | 'garage_door'): PBRMaterial {
    const tex = new DynamicTexture(`${this.id}_drywall_tex`, { width: 512, height: 512 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = style === 'garage_door' ? '#b8b2a4' : tintHex;
    ctx.fillRect(0, 0, 512, 512);

    if (style === 'garage_door') {
      // Ribbed horizontal insulated alpine sectional garage-door paneling + recessed shadow seams + hinges
      const sections = 5;
      const secH = 512 / sections;
      for (let r = 0; r < sections; r++) {
        const y0 = r * secH;
        for (let c = 0; c < 3; c++) {
          const x0 = 22 + c * 160;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.fillRect(x0, y0 + 14, 142, secH - 28);
          ctx.strokeStyle = 'rgba(42, 46, 52, 0.36)';
          ctx.lineWidth = 4;
          ctx.strokeRect(x0, y0 + 14, 142, secH - 28);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x0 + 4, y0 + 18, 134, secH - 36);
        }
        ctx.fillStyle = '#2d323a';
        ctx.fillRect(0, y0 + secH - 6, 512, 6);
        for (const hx of [14, 174, 334, 490]) {
          ctx.fillStyle = '#3b424d';
          ctx.fillRect(hx - 6, y0 + secH - 14, 12, 22);
        }
      }
      ctx.fillStyle = '#1f2329';
      ctx.fillRect(0, 476, 512, 36);
      ctx.fillStyle = 'rgba(235, 168, 52, 0.70)';
      for (let s = 0; s < STUD_COUNT; s++) {
        const sx = ((s + 0.5) / STUD_COUNT) * 512;
        ctx.fillRect(sx - 5, 484, 10, 20);
      }
    } else {
      // Unmistakable Siege-style breachable wood-panel drywall: alternating warm timber grain planks + vertical stud seams + dark kickboard!
      for (let x = 0; x < 512; x += 64) {
        ctx.fillStyle = (x / 64) % 2 === 0 ? 'rgba(62, 42, 24, 0.14)' : 'rgba(255, 244, 225, 0.06)';
        ctx.fillRect(x, 0, 64, 438);
      }
      ctx.strokeStyle = 'rgba(38, 26, 16, 0.42)';
      ctx.lineWidth = 4;
      for (let x = 64; x < 512; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 438);
        ctx.stroke();
      }
      // Subtle horizontal chair-rail trim separating upper breach panel from lower timber wainscot
      ctx.fillStyle = 'rgba(38, 28, 18, 0.62)';
      ctx.fillRect(0, 326, 512, 8);
      ctx.fillStyle = 'rgba(64, 46, 28, 0.28)';
      ctx.fillRect(0, 334, 512, 104);
      // Lower dark wooden wainscot/baseboard band
      ctx.fillStyle = 'rgba(42, 30, 20, 0.68)';
      ctx.fillRect(0, 438, 512, 74);
      ctx.fillStyle = 'rgba(22, 16, 10, 0.72)';
      ctx.fillRect(0, 434, 512, 6);

      // Clear amber stud anchor markers along lower kickboard (Siege soft-wall read!)
      ctx.fillStyle = 'rgba(242, 174, 56, 0.78)';
      for (let s = 0; s < STUD_COUNT; s++) {
        const sx = ((s + 0.5) / STUD_COUNT) * 512;
        ctx.fillRect(sx - 4, 456, 8, 24);
      }
    }
    tex.update(true);

    const mat = new PBRMaterial(`${this.id}_drywall_mat`, this.scene);
    mat.albedoTexture = tex;
    mat.roughness = style === 'garage_door' ? 0.70 : 0.86;
    mat.metallic = style === 'garage_door' ? 0.22 : 0.04;
    mat.usePhysicalLightFalloff = false;
    return mat;
  }

  private createReinforcementMaterial(): PBRMaterial {
    const tex = new DynamicTexture(`${this.id}_reinf_tex`, { width: 512, height: 512 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#485262';
    ctx.fillRect(0, 0, 512, 512);

    // High-contrast corrugated vertical steel armor ribs
    for (let x = 0; x < 512; x += 32) {
      ctx.fillStyle = x % 64 === 0 ? '#2e3642' : '#637185';
      ctx.fillRect(x, 0, 14, 512);
    }
    // Horizontal heavy locking steel crossbars
    ctx.fillStyle = '#202630';
    ctx.fillRect(0, 96, 512, 28);
    ctx.fillRect(0, 244, 512, 28);
    ctx.fillRect(0, 392, 512, 28);
    // Yellow caution chevrons & rivet accents
    ctx.fillStyle = '#f2b12e';
    for (let x = 28; x < 512; x += 64) {
      ctx.fillRect(x, 102, 16, 16);
      ctx.fillRect(x, 250, 16, 16);
      ctx.fillRect(x, 398, 16, 16);
    }
    tex.update(true);

    const mat = new PBRMaterial(`${this.id}_reinf_mat`, this.scene);
    mat.albedoTexture = tex;
    mat.roughness = 0.42;
    mat.metallic = 0.56;
    mat.usePhysicalLightFalloff = false;
    return mat;
  }

  private buildFrameChannel(): void {
    const buf = createBoxMeshBuffers();
    const hw = this.width * 0.5;
    const hd = this.thickness * 0.5 + 0.012;
    // Top header channel (0.08m tall)
    appendExtrudedBox(buf, -hw, this.height - 0.08, -hd, hw, this.height, hd);
    // Bottom track channel (0.05m tall)
    appendExtrudedBox(buf, -hw, 0, -hd, hw, 0.05, hd);
    // Left & right side channels (0.06m wide) — strictly enclose drywall sheet edges with zero coplanar z-fighting!
    appendExtrudedBox(buf, -hw, 0.05, -hd, -hw + 0.06, this.height - 0.08, hd);
    appendExtrudedBox(buf, hw - 0.06, 0.05, -hd, hw, this.height - 0.08, hd);
    applyBoxBuffersToMesh(buf, this.frameMesh);
  }

  private buildReinforceSpikes(mat: PBRMaterial): Mesh {
    const mesh = new Mesh(`${this.id}_reinforce_spikes`, this.scene);
    mesh.parent = this.root;
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.metadata = { isWorldCollider: false };
    return mesh;
  }

  private rebuildReinforceSpikesMesh(): void {
    const buf = createBoxMeshBuffers();
    const ys = [0.65, 1.55, 2.40];
    const xs = [-this.width * 0.34, 0, this.width * 0.34];
    const hd = this.thickness * 0.5 + 0.038;
    for (let yi = 0; yi < ys.length; yi++) {
      for (let xi = 0; xi < xs.length; xi++) {
        // Only render anchor spikes anchored into intact steel plate cells (ZERO floating spikes in Thermite holes!)
        if (!this.isCellSolidAt(this.reinforceGrid, xs[xi], ys[yi])) continue;
        appendExtrudedBox(buf, xs[xi] - 0.06, ys[yi] - 0.04, -hd, xs[xi] + 0.06, ys[yi] + 0.04, hd);
      }
    }
    applyBoxBuffersToMesh(buf, this.reinforceSpikesMesh);
  }

  public getAllMeshes(): AbstractMesh[] {
    return [
      this.frontMesh,
      this.backMesh,
      this.studsMesh,
      this.frameMesh,
      this.reinforceMesh,
      this.reinforceSpikesMesh,
    ];
  }

  public isWallReinforced(): boolean {
    return this.isReinforced;
  }

  public getOpenness(): number {
    return this.openness;
  }

  public hasWalkableBreach(): boolean {
    return this.walkableBreach;
  }

  public getIntactDrywallRatio(): number {
    let intact = 0;
    const total = this.cols * this.rows * 2;
    for (let i = 0; i < this.frontGrid.length; i++) {
      intact += this.frontGrid[i] + this.backGrid[i];
    }
    return Number((intact / total).toFixed(3));
  }

  public getIntactStudCount(): number {
    let c = 0;
    for (let i = 0; i < this.studs.length; i++) {
      if (this.studs[i].intact) c += 1;
    }
    return c;
  }

  public worldToLocal(worldPoint: Vector3): { lx: number; ly: number; lz: number } {
    const dx = worldPoint.x - this.root.position.x;
    const dy = worldPoint.y - this.root.position.y;
    const dz = worldPoint.z - this.root.position.z;
    // Inverse right-handed Y rotation by -yawRad
    const lx = dx * this.cosYaw - dz * this.sinYaw;
    const lz = dx * this.sinYaw + dz * this.cosYaw;
    return { lx, ly: dy, lz };
  }

  public localToWorld(lx: number, ly: number, lz: number): Vector3 {
    const wx = this.root.position.x + lx * this.cosYaw + lz * this.sinYaw;
    const wy = this.root.position.y + ly;
    const wz = this.root.position.z - lx * this.sinYaw + lz * this.cosYaw;
    return new Vector3(wx, wy, wz);
  }

  public getWorldFrontNormal(): Vector3 {
    return new Vector3(this.sinYaw, 0, this.cosYaw);
  }

  /**
   * Deploys heavy metallic Siege wall reinforcement over this soft wall.
   * Blocks bullets, melee, shotguns, impact grenades, and soft breach charges.
   */
  public deployReinforcement(): boolean {
    if (this.isReinforced) return false;
    this.isReinforced = true;
    this.reinforceGrid.fill(1);
    this.reinforceMesh.isPickable = true;
    this.reinforceMesh.checkCollisions = true;
    this.reinforceSpikesMesh.setEnabled(true);
    this.rebuildReinforceMesh();
    this.rebuildHavokCollider();
    this.updateOpennessAndNotify();
    return true;
  }

  /**
   * Hard Breacher Thermite Cutter breach: cuts a clean walkable opening through
   * metallic reinforcement plates AND underlying drywall/studs!
   */
  public breachReinforcement(worldCenter: Vector3, radiusX = 0.82, radiusY = 1.14): boolean {
    if (!this.isReinforced) {
      return this.applyBlast(worldCenter, Math.max(radiusX, radiusY), 240, true);
    }
    const { lx, ly } = this.worldToLocal(worldCenter);
    const effRy = Math.max(radiusY, 1.14);
    const carvedReinf = this.carveEllipticalCells(this.reinforceGrid, lx, ly, radiusX, effRy, false);
    this.carveEllipticalCells(this.frontGrid, lx, ly, radiusX * 1.08, effRy * 1.08, false);
    this.carveEllipticalCells(this.backGrid, lx, ly, radiusX * 1.08, effRy * 1.08, false);
    this.damageStudsInRegion(lx, ly, radiusX * 1.06, effRy * 1.08, 500);

    if (carvedReinf > 0) {
      this.rebuildReinforceMesh();
      this.rebuildDrywallMesh('front');
      this.rebuildDrywallMesh('back');
      this.rebuildStudsMesh();
      this.recomputeWalkGrid();
      this.deferredHavokColliderDirty = true;
      this.updateOpennessAndNotify();

      const normal = this.getWorldFrontNormal();
      this.debris.spawnBurst('spark', worldCenter, normal, 28, 7.5, this.root.position.y + 0.03, 1.3);
      this.debris.spawnBurst('spark', worldCenter, normal.scale(-1), 24, 7.0, this.root.position.y + 0.03, 1.3);
      this.debris.spawnBurst('drywall', worldCenter, normal, 18, 4.8, this.root.position.y + 0.03, 1.2);
      this.debris.spawnBlastFlash(worldCenter, 1.9);
      return true;
    }
    return false;
  }

  /** Defer mesh & Havok collider rebuilds across multi-pellet shotgun / front+back bullet hits in a single shot. */
  public beginBatch(): void {
    this.batching = true;
  }

  public flushBatch(): void {
    if (!this.batching) return;
    this.batching = false;
    const anyDirty = this.pendingFront || this.pendingBack || this.pendingStuds;
    if (this.pendingFront) this.rebuildDrywallMesh('front');
    if (this.pendingBack) this.rebuildDrywallMesh('back');
    if (this.pendingStuds) this.rebuildStudsMesh();
    if (this.pendingCollider) {
      this.recomputeWalkGrid();
      this.deferredHavokColliderDirty = true;
    }
    if (anyDirty) {
      this.updateOpennessAndNotify();
    }
    this.pendingFront = false;
    this.pendingBack = false;
    this.pendingStuds = false;
    this.pendingCollider = false;
  }

  /** Flushes any deferred Havok PhysicsShapeContainer rebuild on the next 60Hz tick to avoid single-frame p99 spikes. */
  public flushPendingCollider(): void {
    if (!this.deferredHavokColliderDirty) return;
    this.deferredHavokColliderDirty = false;
    this.rebuildHavokCollider(true);
  }

  /**
   * Punches a real cellular hole from ballistic impact (rifle bullet hole, shotgun chunk, DMR hole).
   * Returns true if drywall/stud was damaged; returns false if blocked by Hard Reinforcement.
   */
  public applyBulletImpact(
    worldPoint: Vector3,
    hitNormal: Vector3,
    side: 'front' | 'back' | 'stud' | 'reinforcement',
    destructionRadius: number,
    studDamage: number,
    shattersStuds: boolean,
  ): boolean {
    if (this.isReinforced) {
      const { lx, ly } = this.worldToLocal(worldPoint);
      if (this.isCellSolidAt(this.reinforceGrid, lx, ly)) {
        // Hard reinforcement completely blocks small arms & shotguns!
        this.debris.spawnBurst('spark', worldPoint, hitNormal, 7, 5.0, this.root.position.y + 0.03);
        return false;
      }
    }

    const { lx, ly } = this.worldToLocal(worldPoint);
    let dirtyFront = false;
    let dirtyBack = false;
    let dirtyStuds = false;

    const r = Math.max(0.065, destructionRadius);
    if (side === 'front' || shattersStuds) {
      dirtyFront = this.carveEllipticalCells(this.frontGrid, lx, ly, r, r, true) > 0;
    }
    if (side === 'back' || shattersStuds) {
      dirtyBack = this.carveEllipticalCells(this.backGrid, lx, ly, r, r, true) > 0;
    }
    if (side === 'stud' || shattersStuds || studDamage > 0) {
      dirtyStuds = this.damageStudsInRegion(lx, ly, r * 1.15, r * 1.15, studDamage) > 0;
    }

    const anyDirty = dirtyFront || dirtyBack || dirtyStuds;
    let needsCollider = false;
    if (anyDirty) {
      if (shattersStuds || r > 0.16) {
        needsCollider = true;
        this.smallBulletHitsSinceCollider = 0;
      } else {
        this.smallBulletHitsSinceCollider += 1;
        if (this.smallBulletHitsSinceCollider >= 4) {
          needsCollider = true;
          this.smallBulletHitsSinceCollider = 0;
        }
      }
    }

    if (this.batching) {
      if (dirtyFront) this.pendingFront = true;
      if (dirtyBack) this.pendingBack = true;
      if (dirtyStuds) this.pendingStuds = true;
      if (needsCollider) this.pendingCollider = true;
    } else {
      if (dirtyFront) this.rebuildDrywallMesh('front');
      if (dirtyBack) this.rebuildDrywallMesh('back');
      if (dirtyStuds) this.rebuildStudsMesh();
      if (needsCollider) {
        this.recomputeWalkGrid();
        this.deferredHavokColliderDirty = true;
      }
      if (anyDirty) this.updateOpennessAndNotify();
    }

    // Spawn real entry & exit dust/splinter bursts
    const kind = side === 'stud' ? 'wood' : 'drywall';
    const burstCount = shattersStuds ? 12 : 4;
    this.debris.spawnBurst(kind, worldPoint, hitNormal, burstCount, shattersStuds ? 4.8 : 2.8, this.root.position.y + 0.02);
    return true;
  }

  /**
   * Melee murder-hole strike: punches a jagged ~0.40m peek hole cleanly through both drywall skins
   * while leaving internal wood studs intact and exposed inside the cavity (authentic Siege feel!).
   */
  public applyMeleeHit(worldPoint: Vector3, hitNormal: Vector3): boolean {
    if (this.isReinforced) {
      const { lx, ly } = this.worldToLocal(worldPoint);
      if (this.isCellSolidAt(this.reinforceGrid, lx, ly)) {
        this.debris.spawnBurst('spark', worldPoint, hitNormal, 6, 3.2, this.root.position.y + 0.02);
        return false;
      }
    }

    const { lx, ly } = this.worldToLocal(worldPoint);
    const cFront = this.carveEllipticalCells(this.frontGrid, lx, ly, 0.29, 0.31, true);
    const cBack = this.carveEllipticalCells(this.backGrid, lx, ly, 0.28, 0.30, true);
    if (cFront > 0) this.rebuildDrywallMesh('front');
    if (cBack > 0) this.rebuildDrywallMesh('back');

    if (cFront > 0 || cBack > 0) {
      this.recomputeWalkGrid();
      this.deferredHavokColliderDirty = true;
      this.updateOpennessAndNotify();
      this.debris.spawnBurst('drywall', worldPoint, hitNormal, 14, 3.8, this.root.position.y + 0.02, 1.15);
      this.debris.spawnBurst('drywall', worldPoint, hitNormal.scale(-1), 10, 3.2, this.root.position.y + 0.02, 1.0);
      return true;
    }
    return false;
  }

  /**
   * Explosive blast (Impact Grenade, Frag Grenade, Breach Charge, C4):
   * Blows open a real walkable/crouchable rotation hole through drywall + structural wood studs!
   * Completely blocked if wall is Hard Reinforced (unless `piercesReinforcement === true`).
   */
  public applyBlast(
    worldCenter: Vector3,
    blastRadius: number,
    studDamage = 250,
    piercesReinforcement = false,
  ): boolean {
    const { lx, ly, lz } = this.worldToLocal(worldCenter);
    // Check wall proximity along wall thickness normal and width/height
    if (Math.abs(lz) > blastRadius + 0.35) return false;
    if (Math.abs(lx) > this.width * 0.5 + blastRadius) return false;
    if (ly < -blastRadius || ly > this.height + blastRadius) return false;

    if (this.isReinforced && !piercesReinforcement) {
      if (this.isCellSolidAt(this.reinforceGrid, Math.max(-this.width * 0.45, Math.min(this.width * 0.45, lx)), Math.max(0.2, Math.min(this.height - 0.2, ly)))) {
        const hitPt = this.localToWorld(
          Math.max(-this.width * 0.45, Math.min(this.width * 0.45, lx)),
          Math.max(0.2, Math.min(this.height - 0.2, ly)),
          lz >= 0 ? this.thickness * 0.55 : -this.thickness * 0.55,
        );
        const norm = this.getWorldFrontNormal().scale(lz >= 0 ? 1 : -1);
        this.debris.spawnBurst('spark', hitPt, norm, 20, 6.2, this.root.position.y + 0.02);
        return false;
      }
    }

    const effR = Math.max(0.45, Math.sqrt(Math.max(0.08, blastRadius * blastRadius - lz * lz * 0.45)));
    const rx = effR * 1.05;
    const ry = Math.max(effR * 1.24, 1.18);

    const cFront = this.carveEllipticalCells(this.frontGrid, lx, ly, rx, ry, true);
    const cBack = this.carveEllipticalCells(this.backGrid, lx, ly, rx, ry, true);
    const cStuds = this.damageStudsInRegion(lx, ly, rx * 0.98, ry * 1.02, studDamage);
    let cReinf = 0;
    if (this.isReinforced && piercesReinforcement) {
      cReinf = this.carveEllipticalCells(this.reinforceGrid, lx, ly, rx * 0.95, ry * 0.98, false);
    }

    if (cFront > 0) this.rebuildDrywallMesh('front');
    if (cBack > 0) this.rebuildDrywallMesh('back');
    if (cStuds > 0) this.rebuildStudsMesh();
    if (cReinf > 0) this.rebuildReinforceMesh();

    if (cFront > 0 || cBack > 0 || cStuds > 0 || cReinf > 0) {
      this.recomputeWalkGrid();
      this.deferredHavokColliderDirty = true;
      this.updateOpennessAndNotify();

      const normal = this.getWorldFrontNormal();
      const burstCenter = this.localToWorld(
        Math.max(-this.width * 0.42, Math.min(this.width * 0.42, lx)),
        Math.max(0.35, Math.min(this.height - 0.35, ly)),
        0,
      );
      this.debris.spawnBurst('drywall', burstCenter, normal, 22, 6.0, this.root.position.y + 0.02, 1.35);
      this.debris.spawnBurst('drywall', burstCenter, normal.scale(-1), 18, 5.5, this.root.position.y + 0.02, 1.25);
      if (cStuds > 0) {
        this.debris.spawnBurst('wood', burstCenter, normal, 16, 6.4, this.root.position.y + 0.02, 1.3);
        this.debris.spawnBurst('wood', burstCenter, normal.scale(-1), 12, 5.8, this.root.position.y + 0.02, 1.2);
      }
      return true;
    }
    return false;
  }

  private isCellSolidAt(grid: Uint8Array, lx: number, ly: number): boolean {
    const c = Math.floor(((lx + this.width * 0.5) / this.width) * this.cols);
    const r = Math.floor((ly / this.height) * this.rows);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return false;
    return grid[r * this.cols + c] === 1;
  }

  private carveEllipticalCells(
    grid: Uint8Array,
    lx: number,
    ly: number,
    rx: number,
    ry: number,
    jagged: boolean,
  ): number {
    const cellW = this.width / this.cols;
    const cellH = this.height / this.rows;
    let carved = 0;

    // Preserve top 1 row (steel header) so wall never leaves stray floating slivers at ceiling;
    // carve cleanly down to row 0 when blast/breach reaches floor level so players walk through smoothly!
    const maxRow = this.rows - 2;
    const minRow = ly - ry <= 0.45 ? 0 : 1;
    const minCol = 1;
    const maxCol = this.cols - 2;

    for (let r = minRow; r <= maxRow; r++) {
      const cy = (r + 0.5) * cellH;
      const ny = (cy - ly) / ry;
      if (Math.abs(ny) > 1.28) continue;

      for (let c = minCol; c <= maxCol; c++) {
        const idx = r * this.cols + c;
        if (grid[idx] === 0) continue;
        const cx = -this.width * 0.5 + (c + 0.5) * cellW;
        const nx = (cx - lx) / rx;
        const distSq = nx * nx + ny * ny;
        // Deterministic pseudo-noise edge jaggedness for authentic drywall break silhouette
        const edgeJitter = jagged
          ? 0.86 + 0.28 * Math.abs(Math.sin(c * 12.9898 + r * 78.233))
          : 1.0;
        if (distSq <= edgeJitter) {
          grid[idx] = 0;
          carved += 1;
        }
      }
    }

    // Also ensure center cell itself is always carved for pinpoint rifle bullet holes!
    const cc = Math.max(minCol, Math.min(maxCol, Math.floor(((lx + this.width * 0.5) / this.width) * this.cols)));
    const rr = Math.max(minRow, Math.min(maxRow, Math.floor((ly / this.height) * this.rows)));
    if (grid[rr * this.cols + cc] === 1) {
      grid[rr * this.cols + cc] = 0;
      carved += 1;
    }

    return carved;
  }

  private damageStudsInRegion(
    lx: number,
    ly: number,
    rx: number,
    ry: number,
    damage: number,
  ): number {
    let broken = 0;
    for (let i = 0; i < this.studs.length; i++) {
      const st = this.studs[i];
      if (!st.intact) continue;
      const dx = Math.abs(st.xCenter - lx);
      if (dx > rx + 0.04) continue;
      // Vertical overlap check between [st.y0..st.y1] and [ly - ry .. ly + ry]
      if (st.y1 < ly - ry || st.y0 > ly + ry) continue;

      const falloff = Math.max(0.35, 1 - dx / Math.max(0.12, rx + 0.06));
      st.hp -= damage * falloff;
      if (st.hp <= 0) {
        st.intact = false;
        broken += 1;
      }
    }
    return broken;
  }

  private isDrywallCompletelyIntact(): boolean {
    for (let i = 0; i < this.frontGrid.length; i++) {
      if (this.frontGrid[i] === 0 || this.backGrid[i] === 0) return false;
    }
    return true;
  }

  private isReinforcementCompletelyIntact(): boolean {
    if (!this.isReinforced) return false;
    for (let i = 0; i < this.reinforceGrid.length; i++) {
      if (this.reinforceGrid[i] === 0) return false;
    }
    return true;
  }

  private frontIsCombinedSolid = false;

  private rebuildDrywallMesh(side: 'front' | 'back'): void {
    const allIntact = this.isDrywallCompletelyIntact();
    // If transitioning from combined solid intact slab to split damaged skins via a back-only hit,
    // rebuild frontMesh into thin front skin too so internal studs show cleanly!
    if (side === 'back' && !allIntact && this.frontIsCombinedSolid) {
      this.rebuildDrywallMesh('front');
    }

    const grid = side === 'front' ? this.frontGrid : this.backGrid;
    const mesh = side === 'front' ? this.frontMesh : this.backMesh;
    const rects = greedyMergeGrid(grid, this.cols, this.rows, this.mergeVisited);
    const buf = createBoxMeshBuffers();

    const cellW = this.width / this.cols;
    const cellH = this.height / this.rows;
    const halfW = this.width * 0.5;
    const halfD = this.thickness * 0.5;
    const skinThick = 0.028;
    const combineFrontSolid = side === 'front' && allIntact;
    if (side === 'front') this.frontIsCombinedSolid = combineFrontSolid;

    const z0 = combineFrontSolid ? -halfD : side === 'front' ? halfD - skinThick : -halfD;
    const z1 = combineFrontSolid ? halfD : side === 'front' ? halfD : -halfD + skinThick;

    const inset = 0.008;
    for (let i = 0; i < rects.length; i++) {
      const rc = rects[i];
      const rawX0 = -halfW + rc.c0 * cellW;
      const rawX1 = -halfW + (rc.c0 + rc.w) * cellW;
      const rawY0 = rc.r0 * cellH;
      const rawY1 = (rc.r0 + rc.h) * cellH;
      const x0 = Math.max(-halfW + inset, rawX0);
      const x1 = Math.min(halfW - inset, rawX1);
      const y0 = Math.max(inset, rawY0);
      const y1 = Math.min(this.height - inset, rawY1);
      if (x1 <= x0 + 0.001 || y1 <= y0 + 0.001) continue;
      const u0 = rc.c0 / this.cols;
      const u1 = (rc.c0 + rc.w) / this.cols;
      const v0 = rc.r0 / this.rows;
      const v1 = (rc.r0 + rc.h) / this.rows;
      appendExtrudedBox(buf, x0, y0, z0, x1, y1, z1, u0, v0, u1, v1);
    }

    applyBoxBuffersToMesh(buf, mesh);
    this.syncStudsVisibility();
  }

  private syncStudsVisibility(): void {
    const allIntact = this.isDrywallCompletelyIntact();
    const fullyReinforced = this.isReinforcementCompletelyIntact();
    if (fullyReinforced) {
      // Unbreached metallic steel reinforcement completely encloses front/back drywall & studs!
      this.frontMesh.isVisible = false;
      this.backMesh.isVisible = false;
      this.studsMesh.isVisible = false;
      return;
    }
    this.frontMesh.isVisible = true;
    // Keep backMesh pickable for authentic 2-skin bullet attenuation, but skip drawing while intact slab covers both faces!
    this.backMesh.isVisible = !allIntact;
    this.studsMesh.isVisible = !allIntact;
  }

  private rebuildStudsMesh(): void {
    const buf = createBoxMeshBuffers();
    const halfStudW = 0.028;
    const halfStudD = Math.max(0.03, this.thickness * 0.5 - 0.031);

    for (let i = 0; i < this.studs.length; i++) {
      const st = this.studs[i];
      if (!st.intact) continue;
      appendExtrudedBox(
        buf,
        st.xCenter - halfStudW,
        st.y0,
        -halfStudD,
        st.xCenter + halfStudW,
        st.y1,
        halfStudD,
      );
    }
    applyBoxBuffersToMesh(buf, this.studsMesh);
    this.syncStudsVisibility();
  }

  private rebuildReinforceMesh(): void {
    const rects = greedyMergeGrid(this.reinforceGrid, this.cols, this.rows, this.mergeVisited);
    const buf = createBoxMeshBuffers();
    const cellW = this.width / this.cols;
    const cellH = this.height / this.rows;
    const halfW = this.width * 0.5;
    const halfD = this.thickness * 0.5 + 0.018;

    for (let i = 0; i < rects.length; i++) {
      const rc = rects[i];
      const x0 = -halfW + rc.c0 * cellW;
      const x1 = -halfW + (rc.c0 + rc.w) * cellW;
      const y0 = rc.r0 * cellH;
      const y1 = (rc.r0 + rc.h) * cellH;
      const u0 = rc.c0 / this.cols;
      const u1 = (rc.c0 + rc.w) / this.cols;
      const v0 = rc.r0 / this.rows;
      const v1 = (rc.r0 + rc.h) / this.rows;
      appendExtrudedBox(buf, x0, y0, -halfD, x1, y1, halfD, u0, v0, u1, v1);
    }
    applyBoxBuffersToMesh(buf, this.reinforceMesh);
    this.rebuildReinforceSpikesMesh();
    this.syncStudsVisibility();
  }

  private recomputeWalkGrid(): void {
    const cCellW = this.width / COLLIDER_COLS;
    const cCellH = this.height / COLLIDER_ROWS;
    const halfW = this.width * 0.5;

    for (let cr = 0; cr < COLLIDER_ROWS; cr++) {
      const y0 = cr * cCellH;
      const y1 = (cr + 1) * cCellH;
      const rStart = Math.floor((cr / COLLIDER_ROWS) * this.rows);
      const rEnd = Math.min(this.rows - 1, Math.ceil(((cr + 1) / COLLIDER_ROWS) * this.rows) - 1);

      for (let cc = 0; cc < COLLIDER_COLS; cc++) {
        const x0 = -halfW + cc * cCellW;
        const x1 = -halfW + (cc + 1) * cCellW;
        const cStart = Math.floor((cc / COLLIDER_COLS) * this.cols);
        const cEnd = Math.min(this.cols - 1, Math.ceil(((cc + 1) / COLLIDER_COLS) * this.cols) - 1);

        let blocked = false;

        // 1. Check hard reinforcement plate
        if (this.isReinforced) {
          for (let r = rStart; r <= rEnd && !blocked; r++) {
            for (let c = cStart; c <= cEnd; c++) {
              if (this.reinforceGrid[r * this.cols + c] === 1) {
                blocked = true;
                break;
              }
            }
          }
        }

        // 2. Check intact drywall skins (front or back)
        if (!blocked) {
          let solidCount = 0;
          let sampleCount = 0;
          for (let r = rStart; r <= rEnd; r++) {
            for (let c = cStart; c <= cEnd; c++) {
              sampleCount += 1;
              if (this.frontGrid[r * this.cols + c] === 1 || this.backGrid[r * this.cols + c] === 1) {
                solidCount += 1;
              }
            }
          }
          if (sampleCount > 0 && solidCount / sampleCount >= 0.45) {
            blocked = true;
          }
        }

        // 3. Check intact structural wooden studs (studs block walking until blown out!)
        if (!blocked) {
          for (let i = 0; i < this.studs.length; i++) {
            const st = this.studs[i];
            if (!st.intact) continue;
            if (st.xCenter >= x0 - 0.04 && st.xCenter <= x1 + 0.04 && st.y1 > y0 && st.y0 < y1) {
              blocked = true;
              break;
            }
          }
        }

        this.walkGrid[cr * COLLIDER_COLS + cc] = blocked ? 1 : 0;
      }
    }
  }

  /**
   * Rebuilds the wall's Havok PhysicsShapeContainer compound box collider strictly
   * from greedy-merged remaining solid regions (drywall, studs, or reinforcement),
   * disposing all old Havok shapes so players & bots walk cleanly through breach holes!
   */
  private rebuildHavokCollider(skipWalkGridRecompute = false): void {
    if (!this.colliderBody) return;

    const cCellW = this.width / COLLIDER_COLS;
    const cCellH = this.height / COLLIDER_ROWS;
    const halfW = this.width * 0.5;
    if (!skipWalkGridRecompute) {
      this.recomputeWalkGrid();
    }

    const solidRects = greedyMergeGrid(this.walkGrid, COLLIDER_COLS, COLLIDER_ROWS, this.mergeVisited);
    const prevContainer = this.containerShape;
    const prevChildren = this.childShapes;

    const newContainer = new PhysicsShapeContainer(this.scene);
    const memberMask = CollisionLayer.SOFT_WALL | CollisionLayer.WORLD_STATIC;
    const collideMask =
      CollisionLayer.PLAYER_BODY |
      CollisionLayer.DEBRIS |
      CollisionLayer.GADGET |
      CollisionLayer.DRONE;
    newContainer.filterMembershipMask = memberMask;
    newContainer.filterCollideMask = collideMask;

    const nextChildren: PhysicsShapeBox[] = [];
    const colliderDepth = this.isReinforced ? this.thickness + 0.036 : this.thickness;

    if (solidRects.length === 0) {
      // Keep thin top structural channel collider so container is never empty
      SCRATCH_BOX_CENTER.set(0, this.height - 0.04, 0);
      SCRATCH_BOX_EXTENTS.set(this.width, 0.08, colliderDepth);
      const topBox = new PhysicsShapeBox(
        SCRATCH_BOX_CENTER,
        IDENTITY_QUAT,
        SCRATCH_BOX_EXTENTS,
        this.scene,
      );
      topBox.filterMembershipMask = memberMask;
      topBox.filterCollideMask = collideMask;
      newContainer.addChild(topBox);
      nextChildren.push(topBox);
    } else {
      for (let i = 0; i < solidRects.length; i++) {
        const rc = solidRects[i];
        const bxW = rc.w * cCellW;
        const bxH = rc.h * cCellH;
        const cx = -halfW + (rc.c0 + rc.w * 0.5) * cCellW;
        const cy = (rc.r0 + rc.h * 0.5) * cCellH;
        SCRATCH_BOX_CENTER.set(cx, cy, 0);
        SCRATCH_BOX_EXTENTS.set(bxW, bxH, colliderDepth);
        const box = new PhysicsShapeBox(
          SCRATCH_BOX_CENTER,
          IDENTITY_QUAT,
          SCRATCH_BOX_EXTENTS,
          this.scene,
        );
        box.filterMembershipMask = memberMask;
        box.filterCollideMask = collideMask;
        newContainer.addChild(box);
        nextChildren.push(box);
      }
    }

    this.colliderBody.shape = newContainer;
    this.containerShape = newContainer;
    this.childShapes = nextChildren;

    // Dispose old Havok WASM shapes strictly AFTER assigning the new container
    if (prevContainer) prevContainer.dispose();
    for (let i = 0; i < prevChildren.length; i++) {
      prevChildren[i].dispose();
    }
  }

  private updateOpennessAndNotify(): void {
    // Exact sliding operator-capsule window test over walkGrid (works for circular, elliptical, and jagged holes!)
    const cCellW = this.width / COLLIDER_COLS;
    const cCellH = this.height / COLLIDER_ROWS;
    const needCols = Math.max(3, Math.ceil(0.72 / cCellW));
    const needRows = Math.max(5, Math.ceil(1.08 / cCellH));
    const maxStartRow = Math.min(COLLIDER_ROWS - needRows, Math.floor(0.65 / cCellH));

    let hasWalkable = false;
    for (let r0 = 0; r0 <= maxStartRow && !hasWalkable; r0++) {
      for (let c0 = 0; c0 <= COLLIDER_COLS - needCols && !hasWalkable; c0++) {
        let allClear = true;
        for (let r = r0; r < r0 + needRows && allClear; r++) {
          const base = r * COLLIDER_COLS;
          for (let c = c0; c < c0 + needCols; c++) {
            if (this.walkGrid[base + c] !== 0) {
              allClear = false;
              break;
            }
          }
        }
        if (allClear) {
          hasWalkable = true;
        }
      }
    }

    // Compute acoustic openness score (0.0 intact -> 0.18 bullet holes -> 0.50 murder hole -> 1.0 walkable breach)
    let brokenDrywall = 0;
    const totalDrywall = this.cols * this.rows;
    for (let i = 0; i < totalDrywall; i++) {
      if (this.frontGrid[i] === 0 && this.backGrid[i] === 0) brokenDrywall += 1;
    }
    const drywallOpenFrac = brokenDrywall / totalDrywall;

    let nextOpenness = 0;
    if (hasWalkable) {
      nextOpenness = 1.0;
    } else if (drywallOpenFrac >= 0.03) {
      nextOpenness = Math.min(0.75, 0.38 + drywallOpenFrac * 2.4);
    } else if (brokenDrywall > 0) {
      nextOpenness = 0.18;
    }

    if (this.isReinforced) {
      let brokenReinf = 0;
      for (let i = 0; i < this.reinforceGrid.length; i++) {
        if (this.reinforceGrid[i] === 0) brokenReinf += 1;
      }
      if (brokenReinf === 0) {
        nextOpenness = 0;
        hasWalkable = false;
      }
    }

    this.openness = Number(nextOpenness.toFixed(3));
    this.walkableBreach = hasWalkable;
    this.onDestructionChange?.(this.id, this.openness, this.walkableBreach);
  }

  /** Restores both drywall skins, internal wood studs, initial reinforcement state, and Havok collider for a new round. */
  public reset(): void {
    this.batching = false;
    this.pendingFront = false;
    this.pendingBack = false;
    this.pendingStuds = false;
    this.pendingCollider = false;
    this.deferredHavokColliderDirty = false;
    this.smallBulletHitsSinceCollider = 0;

    this.frontGrid.fill(1);
    this.backGrid.fill(1);
    this.reinforceGrid.fill(1);
    for (let i = 0; i < this.studs.length; i++) {
      this.studs[i].hp = 100;
      this.studs[i].intact = true;
    }

    this.isReinforced = this.initiallyReinforced;
    if (this.isReinforced) {
      this.reinforceMesh.setEnabled(true);
      this.reinforceMesh.isPickable = true;
      this.reinforceMesh.checkCollisions = true;
      this.reinforceSpikesMesh.setEnabled(true);
      this.rebuildReinforceMesh();
    } else {
      this.reinforceMesh.setEnabled(false);
      this.reinforceMesh.isPickable = false;
      this.reinforceMesh.checkCollisions = false;
      this.reinforceSpikesMesh.setEnabled(false);
    }

    this.rebuildDrywallMesh('front');
    this.rebuildDrywallMesh('back');
    this.rebuildStudsMesh();
    this.rebuildHavokCollider();
    this.updateOpennessAndNotify();
  }

  public dispose(): void {
    this.colliderBody?.dispose();
    this.containerShape?.dispose();
    for (const s of this.childShapes) s.dispose();
    this.frontMesh.dispose();
    this.backMesh.dispose();
    this.studsMesh.dispose();
    if (!this.frameMesh.isDisposed()) this.frameMesh.dispose();
    this.reinforceMesh.dispose();
    this.reinforceSpikesMesh.dispose();
    for (const m of this.disposableMats) m.dispose();
    this.root.dispose();
  }
}
