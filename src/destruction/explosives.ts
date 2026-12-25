import type { Scene } from '@babylonjs/core/scene';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Ray } from '@babylonjs/core/Culling/ray';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import {
  PhysicsActivationControl,
  PhysicsPrestepType,
  PhysicsShapeType,
} from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

import { CollisionLayer } from '../engine/physics';
import type { DestructionDebrisPool } from './debrisPool';
import type { SoftWallPanel } from './softWall';
import type { VerticalFloorPanel, CeilingHatch } from './verticalFloor';
import type { DoorBarricade } from './barricade';
import type { DestructibleConcreteVolume } from './destructibleConcrete';
import type { DynamicClutterProp, ShatterableGlassPane, ShootableLightFixture } from './worldPhysics';
import type { HumanoidRagdoll } from './ragdoll';

export interface BlastableTarget {
  id: string;
  getWorldPosition: () => Vector3;
  isAlive: () => boolean;
  applyBlastDamage: (damage: number, blastOrigin: Vector3, impulseStrength: number) => void;
}

export interface DestructionWorldRefs {
  softWalls: SoftWallPanel[];
  concreteVolumes?: DestructibleConcreteVolume[];
  verticalFloors: VerticalFloorPanel[];
  ceilingHatches: CeilingHatch[];
  barricades: DoorBarricade[];
  glassPanes: ShatterableGlassPane[];
  clutterProps: DynamicClutterProp[];
  shootableLights: ShootableLightFixture[];
  ragdolls: HumanoidRagdoll[];
  blastTargets: BlastableTarget[];
}

export interface RadialBlastAffected {
  breachRadius: number;
  softWallIds: string[];
  verticalFloorIds: string[];
  hatchIds: string[];
  barricadeIds: string[];
  glassIds: string[];
  lightIds: string[];
}

export interface ExplosivesHudState {
  fragCount: number;
  impactCount: number;
  breachChargeCount: number;
  thermiteCount: number;
  isCookingFrag: boolean;
  cookRemainingSec: number;
  deployedChargeKind: 'breach' | 'thermite' | null;
  statusBanner: string | null;
}

interface PooledGrenade {
  active: boolean;
  kind: 'frag' | 'impact';
  mesh: Mesh;
  agg: PhysicsAggregate;
  parkPos: Vector3;
  fuseRemaining: number;
  age: number;
  prevPos: Vector3;
}

interface DeployedCharge {
  kind: 'breach' | 'thermite';
  mesh: Mesh;
  ledMesh: Mesh;
  position: Vector3;
  normal: Vector3;
  softWall?: SoftWallPanel;
  barricade?: DoorBarricade;
  hatch?: CeilingHatch;
  verticalFloor?: VerticalFloorPanel;
  concreteVol?: DestructibleConcreteVolume;
  burnTimer: number; // > 0 while thermite is cutting steel!
}

const GRENADE_POOL_SIZE = 4;
const ZERO_VEC = Vector3.Zero();

/**
 * Tactical explosives & breaching manager:
 * - Cookable Frag Grenades (`G`, hold to cook 4.0s fuse, release to bank/roll with Havok physics)
 * - Impact Grenades (`4`, instant throw, explodes on first contact carving 1.15m Siege rotation holes)
 * - Remote Soft Breach Charges (`5`, stick to soft walls/barricades/hatches, press `5` again to blow walkable entry)
 * - Hard Breacher Thermite Cutters (`6`, breaches Hard Reinforced steel walls & reinforced hatches!)
 */
export class ExplosivesSystem {
  private readonly scene: Scene;
  private debris: DestructionDebrisPool;
  private world: DestructionWorldRefs;
  private readonly onExplosionAudio?: (intensity: number, origin: Vector3) => void;
  private readonly onCameraShake?: (trauma: number) => void;
  private readonly onClearDecals?: (origin: Vector3, radius: number) => void;
  private readonly onRadialBlast?: (
    origin: Vector3,
    radius: number,
    piercesReinforcement: boolean,
    affected: RadialBlastAffected,
  ) => void;
  private readonly onFragOvercooked?: (origin: Vector3) => void;
  private readonly onCheckChargeBlocked?: (
    pos: Vector3,
    wallId?: string,
  ) => { blocked: boolean; reason?: string; electrified?: boolean };

  public setWorldRefs(debris: DestructionDebrisPool, world: DestructionWorldRefs): void {
    this.resetForNewRound();
    this.debris = debris;
    this.world = world;
  }

  private readonly grenadePool: PooledGrenade[] = [];
  private deployedCharge: DeployedCharge | null = null;

  private fragCount = 4;
  private impactCount = 4;
  private breachChargeCount = 4;
  private thermiteCount = 2;
  private thermiteBurnSec = 0.85;
  private matchMode = false;

  private cookingFrag = false;
  private cookElapsed = 0;
  private readonly fragFuseDuration = 3.8;
  private statusBanner: string | null = null;
  private statusTimer = 0;

  private readonly fragMat: PBRMaterial;
  private readonly impactMat: PBRMaterial;
  private readonly breachMat: PBRMaterial;
  private readonly thermiteMat: PBRMaterial;
  private readonly ledGreenMat: StandardMaterial;
  private readonly ledAmberMat: StandardMaterial;
  private readonly grenadeTemplate: Mesh;
  private readonly boxTemplate: Mesh;
  private readonly chargeMesh: Mesh;
  private readonly chargeLedMesh: Mesh;

  private lastExplosionCount = 0;

  constructor(
    scene: Scene,
    debris: DestructionDebrisPool,
    world: DestructionWorldRefs,
    callbacks?: {
      onExplosionAudio?: (intensity: number, origin: Vector3) => void;
      onCameraShake?: (trauma: number) => void;
      onClearDecals?: (origin: Vector3, radius: number) => void;
      onRadialBlast?: (
        origin: Vector3,
        radius: number,
        piercesReinforcement: boolean,
        affected: RadialBlastAffected,
      ) => void;
      onFragOvercooked?: (origin: Vector3) => void;
      onCheckChargeBlocked?: (
        pos: Vector3,
        wallId?: string,
      ) => { blocked: boolean; reason?: string; electrified?: boolean };
    },
  ) {
    this.scene = scene;
    this.debris = debris;
    this.world = world;
    this.onExplosionAudio = callbacks?.onExplosionAudio;
    this.onCameraShake = callbacks?.onCameraShake;
    this.onClearDecals = callbacks?.onClearDecals;
    this.onRadialBlast = callbacks?.onRadialBlast;
    this.onFragOvercooked = callbacks?.onFragOvercooked;
    this.onCheckChargeBlocked = callbacks?.onCheckChargeBlocked;

    this.fragMat = this.makePbr('frag_grenade_mat', [0.22, 0.30, 0.20], 0.52, 0.35);
    this.impactMat = this.makePbr('impact_grenade_mat', [0.16, 0.18, 0.22], 0.36, 0.65);
    this.breachMat = this.makePbr('breach_charge_mat', [0.24, 0.26, 0.30], 0.56, 0.32);
    this.thermiteMat = this.makePbr('thermite_charge_mat', [0.76, 0.28, 0.12], 0.44, 0.58);

    this.ledGreenMat = new StandardMaterial('charge_led_green', scene);
    this.ledGreenMat.emissiveColor = new Color3(0.24, 0.96, 0.50);
    this.ledGreenMat.disableLighting = true;

    this.ledAmberMat = new StandardMaterial('charge_led_amber', scene);
    this.ledAmberMat.emissiveColor = new Color3(1.0, 0.62, 0.14);
    this.ledAmberMat.disableLighting = true;

    this.grenadeTemplate = MeshBuilder.CreateSphere(
      'explosive_grenade_tpl',
      { diameter: 1.0, segments: 8 },
      scene,
    );
    this.grenadeTemplate.setEnabled(false);
    this.grenadeTemplate.isPickable = false;
    this.grenadeTemplate.metadata = { isWorldCollider: false, isTemplate: true };

    this.boxTemplate = MeshBuilder.CreateBox('explosive_box_tpl', { size: 1.0 }, scene);
    this.boxTemplate.setEnabled(false);
    this.boxTemplate.isPickable = false;
    this.boxTemplate.metadata = { isWorldCollider: false, isTemplate: true };

    this.chargeMesh = this.boxTemplate.clone('deployed_charge_pool', null)!;
    this.chargeMesh.setEnabled(false);
    this.chargeMesh.isPickable = false;
    this.chargeMesh.metadata = { isWorldCollider: false };

    this.chargeLedMesh = this.boxTemplate.clone('deployed_charge_led_pool', this.chargeMesh)!;
    this.chargeLedMesh.setEnabled(false);
    this.chargeLedMesh.isPickable = false;
    this.chargeLedMesh.metadata = { isWorldCollider: false };

    // Pre-allocate pooled Havok grenade slots parked inactive underground (zero mid-fight allocations!)
    for (let i = 0; i < GRENADE_POOL_SIZE; i++) {
      const parkPos = new Vector3(0, -60 - i * 2, 0);
      const mesh = this.grenadeTemplate.clone(`grenade_pool_${i}`, null)!;
      mesh.setEnabled(true);
      mesh.scaling.set(0.11, 0.11, 0.11);
      mesh.position.copyFrom(parkPos);
      mesh.rotationQuaternion = Quaternion.Identity();
      mesh.material = this.fragMat;
      mesh.isPickable = false;
      mesh.metadata = { isWorldCollider: false };
      mesh.computeWorldMatrix(true);

      const agg = new PhysicsAggregate(
        mesh,
        PhysicsShapeType.SPHERE,
        { mass: 0.45, restitution: 0.38, friction: 0.52 },
        scene,
      );
      agg.shape.filterMembershipMask = CollisionLayer.GADGET;
      agg.shape.filterCollideMask =
        CollisionLayer.WORLD_STATIC | CollisionLayer.SOFT_WALL | CollisionLayer.BARRICADE | CollisionLayer.GLASS;
      agg.body.setLinearDamping(0.22);
      agg.body.setPrestepType(PhysicsPrestepType.TELEPORT);
      agg.body.disablePreStep = true;

      const slot: PooledGrenade = {
        active: false,
        kind: 'frag',
        mesh,
        agg,
        parkPos,
        fuseRemaining: 0,
        age: 0,
        prevPos: parkPos.clone(),
      };
      this.parkGrenadeSlot(slot);
      this.grenadePool.push(slot);
    }
  }

  private getPhysicsPlugin(): HavokPlugin | null {
    const engine = this.scene.getPhysicsEngine();
    return engine ? (engine.getPhysicsPlugin() as HavokPlugin) : null;
  }

  private parkGrenadeSlot(slot: PooledGrenade): void {
    slot.active = false;
    slot.mesh.setEnabled(false);
    slot.mesh.position.copyFrom(slot.parkPos);
    slot.mesh.rotationQuaternion?.set(0, 0, 0, 1);
    slot.mesh.computeWorldMatrix(true);
    const body = slot.agg.body;
    body.setLinearVelocity(ZERO_VEC);
    body.setAngularVelocity(ZERO_VEC);
    body.setGravityFactor(0);
    body.disableSync = true;
    const plugin = this.getPhysicsPlugin();
    if (plugin) {
      body.setPrestepType(PhysicsPrestepType.TELEPORT);
      plugin.setPhysicsBodyTransformation(body, slot.mesh);
      body.setPrestepType(PhysicsPrestepType.DISABLED);
      plugin.setActivationControl(body, PhysicsActivationControl.ALWAYS_INACTIVE);
    }
  }

  private makePbr(name: string, rgb: [number, number, number], roughness: number, metallic: number): PBRMaterial {
    const mat = new PBRMaterial(name, this.scene);
    mat.albedoColor = new Color3(rgb[0], rgb[1], rgb[2]);
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.usePhysicalLightFalloff = false;
    return mat;
  }

  private setStatus(msg: string, seconds = 2.4): void {
    this.statusBanner = msg;
    this.statusTimer = seconds;
  }

  public clearStatusBanner(): void {
    this.statusBanner = null;
    this.statusTimer = 0;
  }

  /** Parks active grenades, clears any deployed breach/thermite charges, and refills ammo for a new match round. */
  public resetForNewRound(): void {
    for (let i = 0; i < this.grenadePool.length; i++) {
      if (this.grenadePool[i].active) {
        this.parkGrenadeSlot(this.grenadePool[i]);
      }
    }
    if (this.deployedCharge) {
      this.deployedCharge.ledMesh.setEnabled(false);
      this.deployedCharge.mesh.setEnabled(false);
      this.deployedCharge = null;
    }
    this.cookingFrag = false;
    this.cookElapsed = 0;
    this.fragCount = 4;
    this.impactCount = 4;
    this.breachChargeCount = 4;
    this.thermiteCount = 2;
    this.clearStatusBanner();
  }

  /** Refills breach/thermite charges when switching operators in Sandbox mode. */
  public refillGadgetCharges(): void {
    this.fragCount = Math.max(4, this.fragCount);
    this.impactCount = Math.max(4, this.impactCount);
    this.breachChargeCount = Math.max(4, this.breachChargeCount);
    this.thermiteCount = Math.max(2, this.thermiteCount);
  }

  public getExplosionCount(): number {
    return this.lastExplosionCount;
  }

  public getLiveGrenadeCount(): number {
    let c = 0;
    for (let i = 0; i < this.grenadePool.length; i++) {
      if (this.grenadePool[i].active) c += 1;
    }
    return c;
  }

  public getHudState(): ExplosivesHudState {
    return {
      fragCount: this.fragCount,
      impactCount: this.impactCount,
      breachChargeCount: this.breachChargeCount,
      thermiteCount: this.thermiteCount,
      isCookingFrag: this.cookingFrag,
      cookRemainingSec: Math.max(0, Number((this.fragFuseDuration - this.cookElapsed).toFixed(2))),
      deployedChargeKind: this.deployedCharge ? this.deployedCharge.kind : null,
      statusBanner: this.statusBanner,
    };
  }

  public beginCookFrag(): boolean {
    if (this.fragCount <= 0 || this.cookingFrag) return false;
    this.cookingFrag = true;
    this.cookElapsed = 0;
    this.setStatus('COOKING FRAG GRENADE...', 4.0);
    return true;
  }

  public releaseFrag(origin: Vector3, dir: Vector3, throwSpeed = 14.5): boolean {
    if (!this.cookingFrag) return false;
    const remaining = Math.max(0.15, this.fragFuseDuration - this.cookElapsed);
    this.cookingFrag = false;
    this.cookElapsed = 0;
    this.fragCount = Math.max(0, this.fragCount - 1);
    this.spawnGrenade('frag', origin, dir, throwSpeed, remaining);
    this.setStatus('FRAG OUT!', 1.2);
    return true;
  }

  /** Direct throw helper (for instant grenade throw or automated tests). */
  public throwFrag(origin: Vector3, dir: Vector3, fuseRemaining = 1.6, throwSpeed = 13.5): boolean {
    if (this.fragCount <= 0) return false;
    this.fragCount -= 1;
    this.spawnGrenade('frag', origin, dir, throwSpeed, fuseRemaining);
    this.setStatus('FRAG OUT!', 1.2);
    return true;
  }

  public throwImpactGrenade(origin: Vector3, dir: Vector3, throwSpeed = 20.0): boolean {
    if (this.impactCount <= 0) return false;
    this.impactCount -= 1;
    this.spawnGrenade('impact', origin, dir, throwSpeed, 3.0);
    this.setStatus('IMPACT GRENADE OUT!', 1.2);
    return true;
  }

  private spawnGrenade(
    kind: 'frag' | 'impact',
    origin: Vector3,
    dir: Vector3,
    speed: number,
    fuse: number,
  ): void {
    const slot = this.grenadePool.find((s) => !s.active) ?? this.grenadePool[0];
    const startPos = origin.add(dir.scale(0.62));
    const diam = kind === 'frag' ? 0.11 : 0.10;

    slot.active = true;
    slot.kind = kind;
    slot.fuseRemaining = fuse;
    slot.age = 0;
    slot.prevPos.copyFrom(startPos);

    slot.mesh.setEnabled(true);
    slot.mesh.scaling.set(diam, diam, diam);
    slot.mesh.position.copyFrom(startPos);
    slot.mesh.rotationQuaternion?.set(0, 0, 0, 1);
    slot.mesh.material = kind === 'frag' ? this.fragMat : this.impactMat;
    slot.mesh.computeWorldMatrix(true);

    const body = slot.agg.body;
    body.setGravityFactor(1);
    body.disableSync = false;
    const plugin = this.getPhysicsPlugin();
    if (plugin) {
      body.setPrestepType(PhysicsPrestepType.TELEPORT);
      plugin.setPhysicsBodyTransformation(body, slot.mesh);
      body.setPrestepType(PhysicsPrestepType.DISABLED);
      plugin.setActivationControl(body, PhysicsActivationControl.SIMULATION_CONTROLLED);
    }
    body.setAngularVelocity(ZERO_VEC);

    const launchVel = dir.scale(speed);
    launchVel.y += kind === 'frag' ? 2.4 : 1.1;
    body.setLinearVelocity(launchVel);
  }

  public setThermiteBurnDuration(sec: number): void {
    this.thermiteBurnSec = Math.max(0.4, sec);
  }

  public setMatchMode(inMatch: boolean): void {
    this.matchMode = inMatch;
  }

  public hasDeployedCharge(kind?: 'breach' | 'thermite'): boolean {
    if (!this.deployedCharge) return false;
    return kind ? this.deployedCharge.kind === kind : true;
  }

  /**
   * BANDIT TRICKING counterplay: destroys any active or burning Breach/Thermite charge on `wallId`.
   */
  public destroyActiveChargeOnWall(wallId: string, reason = 'SHOCK BATTERY'): boolean {
    const ch = this.deployedCharge;
    if (!ch || ch.softWall?.id !== wallId) return false;
    const pos = ch.position.clone();
    const norm = ch.normal.clone();
    this.deployedCharge = null;
    ch.ledMesh.setEnabled(false);
    ch.mesh.setEnabled(false);
    this.debris.spawnBurst('spark', pos, norm, 28, 7.2, 0.03);
    this.setStatus(`CHARGE DESTROYED BY ${reason}!`, 2.6);
    return true;
  }

  /** Allows gadgets (HAMMER Launcher, Nitro Cell C4, Claymore, Tripwire EDD) to trigger full radial blasts. */
  public triggerExternalBlast(
    origin: Vector3,
    radius: number,
    maxDamage: number,
    piercesReinforcement = false,
  ): void {
    this.triggerRadialExplosion(origin, radius, maxDamage, piercesReinforcement);
  }

  /**
   * Deploys or remote-detonates a Soft Breach Charge (`[G]` in match / `[5]` in sandbox)
   * or Hard Breacher Thermite Cutter (`[3]` in match / `[6]` in sandbox).
   */
  public deployOrDetonateCharge(
    kind: 'breach' | 'thermite',
    origin: Vector3,
    dir: Vector3,
  ): { ok: boolean; action: 'deployed' | 'detonated' | 'blocked_reinforced' | 'blocked_jammed' | 'blocked_electrified' | 'no_surface' } {
    const breachKey = this.matchMode ? '[G]' : '[5]';
    const thermiteKey = this.matchMode ? '[3]' : '[6]';

    if (this.deployedCharge && this.deployedCharge.kind === kind) {
      if (this.deployedCharge.burnTimer > 0) {
        return { ok: true, action: 'detonated' };
      }
      // Check CIPHER Signal Jammer or VOLT Shock Battery before remote ignition!
      const check = this.onCheckChargeBlocked?.(
        this.deployedCharge.position,
        this.deployedCharge.softWall?.id,
      );
      if (check?.blocked) {
        if (check.electrified && this.deployedCharge.softWall) {
          this.destroyActiveChargeOnWall(this.deployedCharge.softWall.id, check.reason ?? 'ELECTRIFIED WALL');
          return { ok: false, action: 'blocked_electrified' };
        }
        this.setStatus(check.reason ?? 'SIGNAL JAMMED — DETONATION BLOCKED', 2.2);
        return { ok: false, action: 'blocked_jammed' };
      }
      if (kind === 'thermite') {
        // Ignite high-heat thermite burn cutting straight through reinforced steel!
        this.deployedCharge.burnTimer = this.thermiteBurnSec;
        this.deployedCharge.ledMesh.material = this.ledAmberMat;
        this.setStatus('THERMITE IGNITED — STAND CLEAR!', 1.8);
        this.debris.spawnBurst('spark', this.deployedCharge.position, this.deployedCharge.normal, 24, 6.2, 0.03);
        return { ok: true, action: 'detonated' };
      }
      this.detonateDeployedCharge();
      return { ok: true, action: 'detonated' };
    }

    if (this.deployedCharge) {
      // Do not allow cross-kind shortcuts ([5] detonating Thermite) to bypass burn timer or jammer/electrified checks
      this.setStatus('DETONATE ACTIVE CHARGE FIRST', 1.6);
      return { ok: false, action: 'no_surface' };
    }

    if (kind === 'breach' && this.breachChargeCount <= 0) {
      return { ok: false, action: 'no_surface' };
    }
    if (kind === 'thermite' && this.thermiteCount <= 0) {
      return { ok: false, action: 'no_surface' };
    }

    const ray = new Ray(origin, dir, 2.8);
    const pick = this.scene.pickWithRay(
      ray,
      (m) => m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true,
    );
    if (!pick || !pick.hit || !pick.pickedMesh || !pick.pickedPoint) {
      this.setStatus('MOVE CLOSER TO BREACHABLE SURFACE', 1.5);
      return { ok: false, action: 'no_surface' };
    }

    const meta = pick.pickedMesh.metadata ?? {};
    const softWall = meta.softWall as SoftWallPanel | undefined;
    const barricade = meta.barricade as DoorBarricade | undefined;
    const hatch = meta.ceilingHatch as CeilingHatch | undefined;
    const verticalFloor = meta.verticalFloor as VerticalFloorPanel | undefined;
    const concreteVol = meta.destructibleConcrete as DestructibleConcreteVolume | undefined;

    if (!softWall && !barricade && !hatch && !verticalFloor && !concreteVol) {
      this.setStatus('SURFACE INDESTRUCTIBLE', 1.4);
      return { ok: false, action: 'no_surface' };
    }

    // Gate 4: Soft breach charge CANNOT breach Hard Reinforced steel walls or hatches!
    if (
      kind === 'breach' &&
      ((softWall && softWall.isWallReinforced()) || (hatch && hatch.isReinforced()))
    ) {
      this.setStatus(
        this.matchMode
          ? 'BLOCKED BY REINFORCEMENT — HARD BREACH REQUIRED'
          : `BLOCKED BY REINFORCEMENT — USE THERMITE ${thermiteKey}`,
        2.0,
      );
      return { ok: false, action: 'blocked_reinforced' };
    }

    const normal = pick.getNormal(true) ?? dir.scale(-1);
    if (Vector3.Dot(normal, dir) > 0) normal.scaleInPlace(-1);

    const pos = pick.pickedPoint.add(normal.scale(0.035));

    // Check VOLT Electrified Wall counterplay immediately on placement!
    const preCheck = this.onCheckChargeBlocked?.(pos, softWall?.id);
    if (preCheck?.blocked && preCheck.electrified) {
      this.debris.spawnBurst('spark', pos, normal, 24, 6.5, 0.03);
      this.setStatus(preCheck.reason ?? 'WALL ELECTRIFIED — CHARGE DESTROYED!', 2.4);
      if (kind === 'breach') this.breachChargeCount = Math.max(0, this.breachChargeCount - 1);
      else this.thermiteCount = Math.max(0, this.thermiteCount - 1);
      return { ok: false, action: 'blocked_electrified' };
    }

    const isHorizontal = Math.abs(normal.y) > 0.7;

    const matMesh = this.chargeMesh;
    matMesh.setEnabled(true);
    if (isHorizontal) {
      matMesh.scaling.set(0.44, 0.045, 0.56);
      matMesh.rotationQuaternion = Quaternion.Identity();
    } else {
      matMesh.scaling.set(0.44, 0.56, 0.045);
      const yaw = Math.atan2(normal.x, normal.z);
      matMesh.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, 0);
    }
    matMesh.position.copyFrom(pos);
    matMesh.material = kind === 'thermite' ? this.thermiteMat : this.breachMat;

    const ledMesh = this.chargeLedMesh;
    ledMesh.setEnabled(true);
    // Compensate for matMesh non-uniform scaling so LED indicator retains exact world size
    if (isHorizontal) {
      ledMesh.scaling.set(0.14 / 0.44, 0.05 / 0.045, 0.05 / 0.56);
      ledMesh.position.set(0, 0.035 / 0.045, 0);
    } else {
      ledMesh.scaling.set(0.14 / 0.44, 0.05 / 0.56, 0.05 / 0.045);
      ledMesh.position.set(0, 0.14 / 0.56, 0.03 / 0.045);
    }
    ledMesh.material = this.ledGreenMat;

    if (kind === 'breach') this.breachChargeCount -= 1;
    else this.thermiteCount -= 1;

    this.deployedCharge = {
      kind,
      mesh: matMesh,
      ledMesh,
      position: pos,
      normal,
      softWall,
      barricade,
      hatch,
      verticalFloor,
      concreteVol,
      burnTimer: 0,
    };

    this.setStatus(
      kind === 'thermite'
        ? `THERMITE PLACED — PRESS ${thermiteKey} TO IGNITE`
        : `BREACH CHARGE ARMED — PRESS ${breachKey} TO DETONATE`,
      3.0,
    );
    return { ok: true, action: 'deployed' };
  }

  public detonateDeployedCharge(): boolean {
    const ch = this.deployedCharge;
    if (!ch) return false;
    this.deployedCharge = null;

    const isThermite = ch.kind === 'thermite';
    const blastPos = ch.position.clone();
    const normal = ch.normal.clone();
    ch.ledMesh.setEnabled(false);
    ch.mesh.setEnabled(false);

    const preAffected: RadialBlastAffected = {
      breachRadius: isThermite ? 0.90 : 0.92,
      softWallIds: [],
      verticalFloorIds: [],
      hatchIds: [],
      barricadeIds: [],
      glassIds: [],
      lightIds: [],
    };
    if (ch.softWall) {
      if (isThermite) {
        if (ch.softWall.breachReinforcement(blastPos, 0.78, 1.02)) {
          preAffected.softWallIds.push(ch.softWall.id);
        }
        this.onClearDecals?.(blastPos, 1.65);
      } else {
        if (ch.softWall.applyBlast(blastPos, 0.92, 320, false)) {
          preAffected.softWallIds.push(ch.softWall.id);
        }
        this.onClearDecals?.(blastPos, 1.45);
      }
    }
    if (ch.barricade) {
      if (ch.barricade.collapse(blastPos, normal.scale(-1))) {
        preAffected.barricadeIds.push(ch.barricade.id);
      }
      this.onClearDecals?.(blastPos, 1.6);
    }
    if (ch.hatch) {
      if (ch.hatch.destroy(isThermite)) {
        preAffected.hatchIds.push(ch.hatch.id);
      }
      this.onClearDecals?.(blastPos, 1.4);
    }
    if (ch.verticalFloor) {
      if (ch.verticalFloor.applyDamage(blastPos, 0.95, normal)) {
        preAffected.verticalFloorIds.push(ch.verticalFloor.id);
      }
      this.onClearDecals?.(blastPos, 1.4);
    }
    if (ch.concreteVol) {
      ch.concreteVol.applyExplosion(blastPos, isThermite ? 3.2 : 2.6, isThermite ? 290 : 195);
      this.onClearDecals?.(blastPos, 1.5);
    }

    // Directional breach shockwave across the wall without rebuilding ch.softWall/ch.concreteVol twice or bleeding into separate rooms
    this.triggerRadialExplosion(
      blastPos,
      2.2,
      isThermite ? 140 : 120,
      isThermite,
      ch.softWall,
      preAffected,
      ch.concreteVol,
    );
    this.setStatus(isThermite ? 'THERMITE BREACH COMPLETE!' : 'BREACH DETONATED!', 1.8);
    return true;
  }

  /**
   * Executes a full tactical explosion:
   * - Soft walls (blocked if reinforced unless `piercesReinforcement`), all-material 3D voxel volumes,
   *   vertical floors, hatches, barricades
   * - Shatterable glass, shootable lights, dynamic Havok clutter & CO2 extinguishers, Havok ragdolls
   * - Line-of-sight occluded splash damage on targets
   */
  public triggerRadialExplosion(
    origin: Vector3,
    radius: number,
    maxDamage: number,
    piercesReinforcement = false,
    skipSoftWall?: SoftWallPanel,
    seedAffected?: RadialBlastAffected,
    skipConcreteVol?: DestructibleConcreteVolume,
  ): void {
    this.lastExplosionCount += 1;
    this.onClearDecals?.(origin, Math.max(1.6, radius * 0.75));
    this.debris.spawnBlastFlash(origin, radius * 0.65);
    this.debris.spawnBurst('spark', origin, Vector3.Up(), 18, 7.5, Math.max(0.02, origin.y - 0.8));
    this.onExplosionAudio?.(Math.min(1.0, radius / 3.5), origin);
    this.onCameraShake?.(0.65);

    const breachRadius = Math.min(1.05, radius * 0.34);
    const affected: RadialBlastAffected = seedAffected
      ? {
          breachRadius: Math.max(seedAffected.breachRadius, breachRadius),
          softWallIds: [...seedAffected.softWallIds],
          verticalFloorIds: [...seedAffected.verticalFloorIds],
          hatchIds: [...seedAffected.hatchIds],
          barricadeIds: [...seedAffected.barricadeIds],
          glassIds: [...seedAffected.glassIds],
          lightIds: [...seedAffected.lightIds],
        }
      : {
          breachRadius,
          softWallIds: [],
          verticalFloorIds: [],
          hatchIds: [],
          barricadeIds: [],
          glassIds: [],
          lightIds: [],
        };

    // 1. Soft walls
    for (const wall of this.world.softWalls) {
      if (wall === skipSoftWall) continue;
      if (wall.applyBlast(origin, breachRadius, 300, piercesReinforcement)) {
        if (!affected.softWallIds.includes(wall.id)) affected.softWallIds.push(wall.id);
      }
    }

    // 1b. Universal all-material 3D voxel destruction (wood, sandstone, brick, concrete, marble, metal)
    // Passes realistic yield-scaled blast damage so grenades blow huge holes in wood, crater stone/brick/concrete/marble, and breach metal panels!
    if (this.world.concreteVolumes) {
      const baseVoxelBlastDmg = piercesReinforcement
        ? Math.max(255, Math.round(maxDamage * 1.75))
        : Math.max(165, Math.round(maxDamage * 1.25));
      for (let i = 0; i < this.world.concreteVolumes.length; i++) {
        const cv = this.world.concreteVolumes[i];
        if (cv === skipConcreteVol) continue;
        cv.applyExplosion(origin, radius, baseVoxelBlastDmg);
      }
    }

    // 2. Vertical floors
    for (const vf of this.world.verticalFloors) {
      const distY = Math.abs(origin.y - vf.root.position.y);
      if (distY <= radius * 0.7) {
        if (vf.applyDamage(origin, breachRadius * 0.95, Vector3.Up())) {
          if (!affected.verticalFloorIds.includes(vf.id)) affected.verticalFloorIds.push(vf.id);
        }
      }
    }

    // 3. Ceiling hatches
    for (const hatch of this.world.ceilingHatches) {
      if (!hatch.isDestroyed() && Vector3.Distance(origin, hatch.root.position) <= radius * 0.75) {
        if (hatch.destroy(piercesReinforcement)) {
          if (!affected.hatchIds.includes(hatch.id)) affected.hatchIds.push(hatch.id);
        }
      }
    }

    // 4. Barricades
    for (const bar of this.world.barricades) {
      if (!bar.isCollapsed() && Vector3.Distance(origin, bar.root.position.add(new Vector3(0, 1.0, 0))) <= radius * 0.85) {
        if (bar.collapse(origin, bar.root.position.subtract(origin).normalize())) {
          if (!affected.barricadeIds.includes(bar.id)) affected.barricadeIds.push(bar.id);
        }
      }
    }

    // 5. Shatterable glass (respect vertical floor separation)
    for (const g of this.world.glassPanes) {
      if (
        !g.isShattered() &&
        Math.abs(g.mesh.position.y - origin.y) <= 2.2 &&
        Vector3.Distance(origin, g.mesh.position) <= radius * 0.95
      ) {
        if (g.shatter(g.mesh.position, g.mesh.position.subtract(origin).normalize())) {
          if (!affected.glassIds.includes(g.id)) affected.glassIds.push(g.id);
        }
      }
    }

    // 6. Shootable lights
    for (const l of this.world.shootableLights) {
      if (
        l.isIntact() &&
        Math.abs(l.root.position.y - origin.y) <= 2.4 &&
        Vector3.Distance(origin, l.root.position) <= radius * 0.85
      ) {
        if (l.shootOut(l.root.position)) {
          if (!affected.lightIds.includes(l.id)) affected.lightIds.push(l.id);
        }
      }
    }

    // Notify listeners AFTER all local destruction applied so P2P replication matches local physics 1:1!
    this.onRadialBlast?.(origin, radius, piercesReinforcement, affected);

    // 7. Dynamic Havok clutter & CO2 extinguishers (never bleed through 2F/1F concrete slabs!)
    for (const prop of this.world.clutterProps) {
      if (Math.abs(prop.mesh.position.y - origin.y) <= 2.2) {
        prop.applyBlastImpulse(origin, radius * 1.05, 38);
      }
    }

    // 8. Existing Havok ragdolls
    for (const rag of this.world.ragdolls) {
      rag.applyBlastImpulse(origin, radius * 1.4, 36);
    }

    // 9. Occlusion-checked splash damage on living targets
    for (const target of this.world.blastTargets) {
      if (!target.isAlive()) continue;
      const tPos = target.getWorldPosition();
      const dist = Vector3.Distance(origin, tPos);
      if (dist > radius) continue;
      const falloff = Math.max(0.15, 1 - dist / radius);
      const dmg = Math.round(maxDamage * falloff);
      target.applyBlastDamage(dmg, origin, 32 * falloff);
    }
  }

  public update(dt: number, playerEyePos: Vector3): void {
    if (this.statusTimer > 0) {
      this.statusTimer -= dt;
      if (this.statusTimer <= 0) {
        this.statusBanner = null;
      }
    }

    // Handle frag grenade cooking fuse (detonates in hand if overcooked!)
    if (this.cookingFrag) {
      this.cookElapsed += dt;
      if (this.cookElapsed >= this.fragFuseDuration) {
        this.cookingFrag = false;
        this.cookElapsed = 0;
        this.fragCount = Math.max(0, this.fragCount - 1);
        this.triggerRadialExplosion(playerEyePos, 3.6, 150, false);
        this.onFragOvercooked?.(playerEyePos);
        this.setStatus('FRAG OVERCOOKED!', 1.8);
      }
    }

    // Handle active Thermite burn countdown
    if (this.deployedCharge && this.deployedCharge.burnTimer > 0) {
      this.deployedCharge.burnTimer -= dt;
      if (Math.random() < dt * 16) {
        this.debris.spawnBurst('spark', this.deployedCharge.position, this.deployedCharge.normal, 5, 5.8, 0.03);
      }
      if (this.deployedCharge.burnTimer <= 0) {
        this.detonateDeployedCharge();
      }
    }

    // Update flying/rolling pooled Havok grenades
    for (let i = 0; i < this.grenadePool.length; i++) {
      const g = this.grenadePool[i];
      if (!g.active) continue;
      g.age += dt;
      g.fuseRemaining -= dt;

      const curPos = g.mesh.position;
      let shouldDetonate = g.fuseRemaining <= 0;

      if (g.kind === 'impact' && !shouldDetonate && g.age > 0.03) {
        // Swept ray check along step delta for crisp immediate impact detonation on walls/barricades/floors!
        const stepVec = curPos.subtract(g.prevPos);
        const stepLen = stepVec.length();
        if (stepLen > 0.005) {
          const sweepRay = new Ray(g.prevPos, stepVec.scale(1 / stepLen), stepLen + 0.14);
          const hit = this.scene.pickWithRay(
            sweepRay,
            (m) => m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true,
          );
          if (hit && hit.hit && hit.pickedPoint) {
            curPos.copyFrom(hit.pickedPoint);
            shouldDetonate = true;
          }
        }
        // Also detonate if Havok bounced/slowed the impact grenade sharply
        const vel = g.agg.body.getLinearVelocity();
        if (vel.length() < 4.5 && g.age > 0.08) {
          shouldDetonate = true;
        }
      }

      g.prevPos.copyFrom(curPos);

      if (shouldDetonate) {
        const blastPos = curPos.clone();
        const kind = g.kind;
        this.parkGrenadeSlot(g);

        if (kind === 'impact') {
          // Impact grenade carves a crisp 1.15m Siege rotation hole
          this.triggerRadialExplosion(blastPos, 2.85, 65, false);
        } else {
          // Frag grenade deals lethal radial splash + destruction
          this.triggerRadialExplosion(blastPos, 4.0, 155, false);
        }
      }
    }
  }

  public dispose(): void {
    for (const g of this.grenadePool) {
      g.agg.dispose();
      g.mesh.dispose();
    }
    this.grenadePool.length = 0;
    this.deployedCharge = null;
    this.chargeLedMesh.dispose();
    this.chargeMesh.dispose();
    this.fragMat.dispose();
    this.impactMat.dispose();
    this.breachMat.dispose();
    this.thermiteMat.dispose();
    this.ledGreenMat.dispose();
    this.ledAmberMat.dispose();
    this.grenadeTemplate.dispose();
    this.boxTemplate.dispose();
  }
}
