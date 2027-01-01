import type { Scene } from '@babylonjs/core/scene';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Quaternion, Matrix } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';

interface ShellSlot {
  active: boolean;
  settled: boolean;
  age: number;
  bounces: number;
  isShotgun: boolean;
  pos: Vector3;
  vel: Vector3;
  rot: Quaternion;
  angVel: Vector3;
  scale: Vector3;
}

const MAX_CASINGS = 256;
const GRAVITY_Y = -9.81;

/**
 * Pooled physical brass shell casings rendered in 1 draw call via Babylon.js
 * Thin Instances with real ejection velocity, spin, floor bounces, and metallic clinks.
 */
export class ShellCasingSystem {
  public readonly mesh: Mesh;
  private readonly slots: ShellSlot[] = [];
  private readonly matrixBuffer = new Float32Array(MAX_CASINGS * 16);
  private readonly hiddenMatrix = Matrix.Scaling(0, 0, 0);
  private readonly scratchMat = new Matrix();
  private readonly scratchDeltaQ = new Quaternion();
  private nextSlot = 0;
  private activeCount = 0;
  private dirty = false;
  private floorY = 0;
  private readonly onClink?: (isShotgun: boolean) => void;

  constructor(scene: Scene, onClink?: (isShotgun: boolean) => void) {
    this.onClink = onClink;

    const mesh = MeshBuilder.CreateCylinder(
      'brass_shell_casings_thin',
      { diameter: 0.0072, height: 0.028, tessellation: 8 },
      scene,
    );
    const mat = new PBRMaterial('brass_casing_mat', scene);
    mat.albedoColor = new Color3(0.84, 0.66, 0.28);
    mat.metallic = 0.85;
    mat.roughness = 0.34;
    mat.usePhysicalLightFalloff = false;
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.metadata = { isWorldCollider: false };

    for (let i = 0; i < MAX_CASINGS; i++) {
      this.slots.push({
        active: false,
        settled: false,
        age: 0,
        bounces: 0,
        isShotgun: false,
        pos: new Vector3(0, -100, 0),
        vel: new Vector3(),
        rot: Quaternion.Identity(),
        angVel: new Vector3(),
        scale: new Vector3(1, 1, 1),
      });
      this.hiddenMatrix.copyToArray(this.matrixBuffer, i * 16);
    }

    mesh.thinInstanceSetBuffer('matrix', this.matrixBuffer, 16, false);
    mesh.isVisible = false;
    this.mesh = mesh;
  }

  public setDefaultFloorY(y: number): void {
    this.floorY = y;
  }

  public spawn(
    worldOrigin: Vector3,
    rightAxis: Vector3,
    upAxis: Vector3,
    forwardAxis: Vector3,
    isShotgun: boolean,
    floorHeight?: number,
  ): void {
    const slot = this.slots[this.nextSlot];
    this.nextSlot = (this.nextSlot + 1) % MAX_CASINGS;

    if (!slot.active) {
      this.activeCount += 1;
    }
    this.mesh.isVisible = true;

    slot.active = true;
    slot.settled = false;
    slot.age = 0;
    slot.bounces = 0;
    slot.isShotgun = isShotgun;
    slot.pos.set(
      worldOrigin.x + rightAxis.x * 0.045 + forwardAxis.x * 0.08,
      worldOrigin.y + rightAxis.y * 0.045 + forwardAxis.y * 0.08,
      worldOrigin.z + rightAxis.z * 0.045 + forwardAxis.z * 0.08,
    );

    const sideSpeed = 2.35 + Math.random() * 0.9;
    const upSpeed = 1.05 + Math.random() * 0.55;
    const backSpeed = -0.22 - Math.random() * 0.3;

    slot.vel.set(
      rightAxis.x * sideSpeed + upAxis.x * upSpeed + forwardAxis.x * backSpeed,
      rightAxis.y * sideSpeed + upAxis.y * upSpeed + forwardAxis.y * backSpeed,
      rightAxis.z * sideSpeed + upAxis.z * upSpeed + forwardAxis.z * backSpeed,
    );

    Quaternion.RotationYawPitchRollToRef(
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2,
      slot.rot,
    );

    slot.angVel.set(
      (Math.random() - 0.5) * 24,
      (Math.random() - 0.5) * 24,
      (Math.random() - 0.5) * 24,
    );

    if (isShotgun) {
      slot.scale.set(1.65, 1.35, 1.65);
    } else {
      slot.scale.set(1.0, 1.0, 1.0);
    }

    if (floorHeight !== undefined) {
      this.floorY = floorHeight;
    }

    this.writeSlotMatrix(slot, (this.nextSlot + MAX_CASINGS - 1) % MAX_CASINGS);
    this.dirty = true;
  }

  private writeSlotMatrix(slot: ShellSlot, idx: number): void {
    if (!slot.active) {
      this.hiddenMatrix.copyToArray(this.matrixBuffer, idx * 16);
      return;
    }
    Matrix.ComposeToRef(slot.scale, slot.rot, slot.pos, this.scratchMat);
    this.scratchMat.copyToArray(this.matrixBuffer, idx * 16);
  }

  public update(dt: number): void {
    let anyMoved = false;
    const minGround = this.floorY + 0.008;

    for (let i = 0; i < MAX_CASINGS; i++) {
      const s = this.slots[i];
      if (!s.active) continue;

      s.age += dt;
      if (s.age > 14.0) {
        s.active = false;
        this.activeCount = Math.max(0, this.activeCount - 1);
        this.hiddenMatrix.copyToArray(this.matrixBuffer, i * 16);
        anyMoved = true;
        continue;
      }

      if (s.settled) continue;

      s.vel.y += GRAVITY_Y * dt;
      s.pos.x += s.vel.x * dt;
      s.pos.y += s.vel.y * dt;
      s.pos.z += s.vel.z * dt;

      // Integrate angular velocity into quaternion
      const ax = s.angVel.x * dt;
      const ay = s.angVel.y * dt;
      const az = s.angVel.z * dt;
      Quaternion.RotationYawPitchRollToRef(ay, ax, az, this.scratchDeltaQ);
      s.rot.multiplyInPlace(this.scratchDeltaQ);
      s.rot.normalize();

      if (s.pos.y <= minGround) {
        s.pos.y = minGround;
        if (Math.abs(s.vel.y) > 0.45 && s.bounces < 4) {
          s.vel.y = -s.vel.y * 0.42;
          s.vel.x *= 0.62;
          s.vel.z *= 0.62;
          s.angVel.scaleInPlace(0.55);
          if (s.bounces === 0) {
            this.onClink?.(s.isShotgun);
          }
          s.bounces += 1;
        } else {
          // Rest flat on floor
          s.vel.set(0, 0, 0);
          s.angVel.set(0, 0, 0);
          Quaternion.RotationYawPitchRollToRef(
            Math.atan2(s.rot.y, s.rot.w) * 2,
            Math.PI * 0.5,
            0,
            s.rot,
          );
          s.settled = true;
        }
      }

      this.writeSlotMatrix(s, i);
      anyMoved = true;
    }

    if (anyMoved) {
      this.dirty = true;
    }
    if (this.activeCount <= 0 && this.mesh.isVisible) {
      this.mesh.isVisible = false;
    }
  }

  public flushThinInstances(): void {
    if (this.dirty) {
      this.mesh.thinInstanceBufferUpdated('matrix');
      this.dirty = false;
    }
  }

  public setMenuHidden(hidden: boolean): void {
    this.mesh.isVisible = !hidden && this.activeCount > 0;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public dispose(): void {
    this.mesh.dispose();
  }
}
