import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import {
  OPERATORS,
  type OperatorId,
  type TeamSide,
} from '../operators/operatorRoster';
import {
  TacticalOperatorRig,
  type OperatorAnimState,
} from '../operators/operatorRig';
import { WEAPONS, type WeaponSpec } from '../weapons/weaponData';
import type { HitZone } from '../weapons/ballisticsMath';
import type { TacticalBotRole } from './teamBlackboard';

export type BotBehaviorState =
  | 'idle'
  | 'prep_reinforce'
  | 'prep_rotation'
  | 'prep_drone'
  | 'hold_anchor'
  | 'roam_flank'
  | 'advance_paired'
  | 'breach_entry'
  | 'refrag_trade'
  | 'engage_combat'
  | 'plant_defuser'
  | 'hold_post_plant'
  | 'retake_disarm'
  | 'tdm_hunt'
  | 'dead';

export interface BotCombatTarget {
  id: string;
  callsign: string;
  team: TeamSide;
  footPos: Vector3;
  eyePos: Vector3;
  alive: boolean;
  isLocalPlayer: boolean;
}

export interface BotStateSnapshot {
  slotId: string;
  callsign: string;
  operatorId: OperatorId;
  team: TeamSide;
  role: TacticalBotRole;
  state: BotBehaviorState;
  floor: string;
  alive: boolean;
  hp: number;
  maxHp: number;
  pos: [number, number, number];
  yawRad: number;
  animState: OperatorAnimState;
  hasVisualTarget: boolean;
  pathWaypoints: number;
  kills: number;
  deaths: number;
  breachesExecuted: number;
  wallsReinforced: number;
  isPlanting: boolean;
  isDisarming: boolean;
}

/**
 * Individual 5v5 Tactical AI Operator:
 * - Owns a real Babylon.js 9 `TacticalOperatorRig` (`AnimatorAvatar` retargeting) with
 *   `externalWeaponManaged: true` so all 9 bots share 2 Thin-Instanced 3P firearm draw calls.
 * - Exposes precision multi-zone hitboxes (`head`, `torso`, `limb`) synced with standing/crouch stance.
 * - Executes layered Perception -> Reactive BT/Utility Decision -> Recast NavMesh Pathing -> Steering -> Animation.
 */
export class TacticalBotController {
  public readonly slotId: string;
  public readonly team: TeamSide;
  public readonly operatorId: OperatorId;
  public readonly callsign: string;
  public readonly weaponSpec: WeaponSpec;
  public role: TacticalBotRole;
  public buddySlotId: string | null = null;

  public readonly root: TransformNode;
  public readonly headMesh: Mesh;
  public readonly torsoMesh: Mesh;
  public readonly legsMesh: Mesh;
  public readonly rig: TacticalOperatorRig | null;

  public alive = true;
  public hp: number;
  public maxHp: number;
  public kills = 0;
  public deaths = 0;
  public breachesExecuted = 0;
  public wallsReinforced = 0;

  public state: BotBehaviorState = 'idle';
  public animState: OperatorAnimState = 'ads';
  public crouch = false;
  public leanDir: -1 | 0 | 1 = 0;
  public yawRad = 0;
  public targetYawRad = 0;
  public speedMps = 0;

  // Navigation & anti-stuck state
  public path: Vector3[] = [];
  public pathIndex = 0;
  public goalPos = new Vector3();
  public hasGoal = false;
  public repathCooldownSec = 0;
  public stuckCheckPos = new Vector3();
  public stuckTimerSec = 0;
  public consecutiveStuckCount = 0;

  // Perception & combat state (human-fair reaction delay + burst cadence!)
  public visibleTargetId: string | null = null;
  public visibleTargetPos = new Vector3();
  public reactionTimerSec = 0;
  public burstCooldownSec = 0;
  public burstShotsLeft = 0;
  public burstGapSec = 0;
  public magAmmo: number;
  public reloadTimerSec = 0;
  public stateHoldSec = 0;
  public strafePhase = 0;
  public patrolWaypointIndex = 0;
  public patrolHoldTimerSec = 0;
  public actionChannelSec = 0;
  public actionTargetId: string | null = null;
  public reinforceChargesLeft = 2;
  public breachChargesLeft = 2;
  // Realistic drone ingress travel delay before autonomous Attacker AI scouting pulses begin
  public dronePulseTimerSec = 11.0 + Math.random() * 5.0;
  public respawnTimerSec = 0;
  public currentFloor = '1F';
  public isPlanting = false;
  public isDisarming = false;
  // Gadget status effects applied to AI bots (Flashbang, AEGIS Strobe, Concussion, Barbed Wire)
  public blindTimerSec = 0;
  public slowTimerSec = 0;
  public wireShockCooldownSec = 0;
  /** Host-replicated animation state applied on non-authoritative P2P Clients. */
  public networkAnimOverride: OperatorAnimState | null = null;

  // Pre-allocated scratch vectors (zero-GC hot path)
  public readonly footPos = new Vector3();
  public readonly eyePos = new Vector3();
  public readonly torsoWorldPos = new Vector3();
  public readonly headWorldPos = new Vector3();

  private readonly scene: Scene;
  private readonly spawnPos = new Vector3();
  private spawnYaw = 0;
  private readonly moveSpeedWalk: number;
  private readonly moveSpeedSprint: number;
  private disposed = false;

  constructor(
    scene: Scene,
    registry: TacticalAssetRegistry | undefined,
    opts: {
      slotId: string;
      team: TeamSide;
      operatorId: OperatorId;
      role: TacticalBotRole;
      spawnPos: Vector3;
      spawnYawRad: number;
      pooledRig?: TacticalOperatorRig;
    },
  ) {
    this.scene = scene;
    this.slotId = opts.slotId;
    this.team = opts.team;
    this.operatorId = opts.operatorId;
    this.role = opts.role;

    const opSpec = OPERATORS[opts.operatorId];
    this.callsign = opSpec.callsign;
    this.maxHp = opSpec.maxHp;
    this.hp = opSpec.maxHp;
    this.weaponSpec = WEAPONS[opSpec.primaryOptions[0]];
    this.magAmmo = this.weaponSpec.magSize;
    const speedMult = opSpec.speed === 3 ? 1.12 : opSpec.speed === 1 ? 0.90 : 1.0;
    this.moveSpeedWalk = 3.25 * speedMult;
    this.moveSpeedSprint = 4.65 * speedMult;

    this.spawnPos.copyFrom(opts.spawnPos);
    this.spawnYaw = opts.spawnYawRad;
    this.footPos.copyFrom(opts.spawnPos);
    this.yawRad = opts.spawnYawRad;
    this.targetYawRad = opts.spawnYawRad;
    this.stuckCheckPos.copyFrom(opts.spawnPos);
    this.strafePhase = Math.random() * Math.PI * 2;
    this.patrolWaypointIndex = Math.floor(Math.random() * 16);
    this.patrolHoldTimerSec = 0;

    this.root = new TransformNode(`ai_bot_${this.slotId}`, scene);
    this.root.position.copyFrom(this.footPos);
    this.root.rotation.y = this.yawRad;

    // Generous multi-zone hitboxes slightly larger than visual mesh for crisp, forgiving CQB hit registration
    this.headMesh = MeshBuilder.CreateSphere(
      `ai_bot_${this.slotId}_head`,
      { diameter: 0.38, segments: 8 },
      scene,
    );
    this.headMesh.parent = this.root;
    this.headMesh.position.set(0, 1.63, 0);
    this.headMesh.isVisible = false;
    this.headMesh.isPickable = true;
    this.headMesh.metadata = {
      hitZone: 'head' as HitZone,
      targetId: this.slotId,
      isAiBot: true,
      botTeam: this.team,
    };

    this.torsoMesh = MeshBuilder.CreateBox(
      `ai_bot_${this.slotId}_torso`,
      { width: 0.60, height: 0.74, depth: 0.42 },
      scene,
    );
    this.torsoMesh.parent = this.root;
    this.torsoMesh.position.set(0, 1.18, 0);
    this.torsoMesh.isVisible = false;
    this.torsoMesh.isPickable = true;
    this.torsoMesh.metadata = {
      hitZone: 'torso' as HitZone,
      targetId: this.slotId,
      isAiBot: true,
      botTeam: this.team,
    };

    this.legsMesh = MeshBuilder.CreateBox(
      `ai_bot_${this.slotId}_legs`,
      { width: 0.54, height: 0.90, depth: 0.38 },
      scene,
    );
    this.legsMesh.parent = this.root;
    this.legsMesh.position.set(0, 0.45, 0);
    this.legsMesh.isVisible = false;
    this.legsMesh.isPickable = true;
    this.legsMesh.metadata = {
      hitZone: 'limb' as HitZone,
      targetId: this.slotId,
      isAiBot: true,
      botTeam: this.team,
    };

    if (opts.pooledRig) {
      this.rig = opts.pooledRig;
      this.rig.reparentTo(this.root);
      this.rig.playState('ads', true);
      this.rig.setVisible(true);
      this.rig.forceStepPoseNow(0.016);
    } else {
      this.rig = registry
        ? new TacticalOperatorRig(scene, registry, {
            id: `bot_${this.slotId}`,
            team: this.team,
            parent: this.root,
            initialState: 'ads',
            externalWeaponManaged: true,
            skipRetarget: true,
          })
        : null;
    }

    this.syncWorldCenters();
  }

  public getHitboxMeshes(): AbstractMesh[] {
    return [this.headMesh, this.torsoMesh, this.legsMesh];
  }

  public getWalkSpeed(): number {
    return this.moveSpeedWalk;
  }

  public getSprintSpeed(): number {
    return this.moveSpeedSprint;
  }

  public setState(next: BotBehaviorState): void {
    if (this.state === next) return;
    this.state = next;
    this.stateHoldSec = 0;
    this.actionChannelSec = 0;
    if (next !== 'plant_defuser') this.isPlanting = false;
    if (next !== 'retake_disarm') this.isDisarming = false;
  }

  public setPath(pts: Vector3[], goal: Vector3): void {
    this.path = pts;
    this.pathIndex = pts.length > 1 ? 1 : 0;
    this.goalPos.copyFrom(goal);
    this.hasGoal = pts.length > 0;
  }

  public clearPath(): void {
    this.path = [];
    this.pathIndex = 0;
    this.hasGoal = false;
  }

  /** Steers along current NavMesh path with separation offset & smooth floor elevation interpolation. */
  public stepLocomotion(
    dt: number,
    desiredSpeed: number,
    sepX: number,
    sepZ: number,
    faceMovement: boolean,
  ): boolean {
    if (this.slowTimerSec > 0) {
      desiredSpeed *= 0.55;
    }
    if (!this.alive || !this.hasGoal || this.pathIndex >= this.path.length) {
      this.speedMps = 0;
      if (this.alive && this.hasGoal && Vector3.Distance(this.footPos, this.goalPos) > 1.8) {
        this.stuckTimerSec += dt;
        if (this.stuckTimerSec >= 1.1) {
          this.stuckTimerSec = 0;
          this.consecutiveStuckCount += 1;
          this.repathCooldownSec = 0;
        }
      }
      return true; // arrived or path truncated
    }

    const wp = this.path[this.pathIndex];
    const dx = wp.x - this.footPos.x;
    const dz = wp.z - this.footPos.z;
    const horizDist = Math.hypot(dx, dz);
    const advanceRadius = Math.max(0.28, desiredSpeed * dt * 1.25);

    if (horizDist <= advanceRadius) {
      this.footPos.y = wp.y;
      this.pathIndex += 1;
      if (this.pathIndex >= this.path.length) {
        this.speedMps = 0;
        this.syncTransform();
        return true;
      }
      this.syncTransform();
      return false;
    }

    const inv = 1 / Math.max(1e-4, horizDist);
    let vx = dx * inv * desiredSpeed + sepX;
    let vz = dz * inv * desiredSpeed + sepZ;
    const mag = Math.hypot(vx, vz);
    if (mag > desiredSpeed) {
      const s = desiredSpeed / mag;
      vx *= s;
      vz *= s;
    }

    const stepX = vx * dt;
    const stepZ = vz * dt;
    this.footPos.x += stepX;
    this.footPos.z += stepZ;
    // Interpolate elevation strictly proportional to horizontal progress along the NavMesh ramp/stair segment
    const stepAlong = Math.max(0, Math.min(horizDist, (stepX * dx + stepZ * dz) * inv));
    const frac = horizDist > 0.01 ? Math.min(1, stepAlong / horizDist) : 1;
    this.footPos.y += (wp.y - this.footPos.y) * frac;
    this.speedMps = Math.hypot(vx, vz);

    if (faceMovement && this.speedMps > 0.2) {
      // Right-handed Babylon.js forward (-Z) => yaw = atan2(-dx, -dz)
      this.targetYawRad = Math.atan2(-vx, -vz);
    }

    // Stuck detection per game-ai skill (< 0.45m progress over 2.0s triggers repath/alternate route)
    this.stuckTimerSec += dt;
    if (this.stuckTimerSec >= 2.0) {
      const moved = Vector3.Distance(this.footPos, this.stuckCheckPos);
      this.stuckCheckPos.copyFrom(this.footPos);
      this.stuckTimerSec = 0;
      if (moved < 0.45) {
        this.consecutiveStuckCount += 1;
        this.repathCooldownSec = 0;
      } else {
        this.consecutiveStuckCount = 0;
      }
    }

    this.syncTransform();
    return false;
  }

  public aimTowardWorldPoint(pt: Vector3, isTargetEyeOrChest = false): void {
    const dx = pt.x - this.footPos.x;
    const dz = pt.z - this.footPos.z;
    const horiz = Math.hypot(dx, dz);
    if (horiz > 1e-2) {
      this.targetYawRad = Math.atan2(-dx, -dz);
      if (isTargetEyeOrChest) {
        const dy = pt.y - this.eyePos.y;
        // Deadband minor standing-vs-crouch eye delta so flat-ground combat rifles aim crisply level!
        const effDy = Math.abs(dy) < 0.35 ? 0 : dy;
        const pitch = Math.atan2(effDy, horiz);
        this.aimPitchRad = Math.max(-0.36, Math.min(0.44, pitch));
      } else {
        // Floor-level waypoint/lastKnownPos/killerFootPos: only tilt vertically for genuine multi-floor elevation deltas (>1.35m)
        const floorDy = pt.y - this.footPos.y;
        const effDy = Math.abs(floorDy) > 1.35 ? floorDy : 0;
        const pitch = Math.atan2(effDy, horiz);
        this.aimPitchRad = Math.max(-0.36, Math.min(0.44, pitch));
      }
    }
  }

  public aimPitchRad = 0;

  public updateRotationAndAnimation(dt: number): void {
    if (!this.alive) return;

    // Shortest-angle smooth yaw turn (no instant unnatural snapping!)
    let diff = this.targetYawRad - this.yawRad;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxTurn = 9.5 * dt;
    this.yawRad += Math.max(-maxTurn, Math.min(maxTurn, diff));

    // Gently relax vertical aim pitch toward horizon when not actively engaging a vertical target
    if (!this.visibleTargetId) {
      this.aimPitchRad *= Math.exp(-6 * dt);
    }

    const isCrouched = this.crouch || this.isPlanting || this.isDisarming;
    let desiredAnim: OperatorAnimState = 'idle';
    if (this.networkAnimOverride !== null) {
      desiredAnim = this.networkAnimOverride;
    } else if (isCrouched) {
      desiredAnim = this.speedMps > 0.25 ? 'crouch_walk' : 'crouch';
    } else if (this.speedMps > this.moveSpeedWalk * 1.12) {
      desiredAnim = 'sprint';
    } else if (this.speedMps > this.moveSpeedWalk * 0.72) {
      desiredAnim = 'run';
    } else if (this.speedMps > 0.22) {
      desiredAnim = 'walk';
    } else if (this.state === 'engage_combat' || this.state === 'hold_anchor' || this.state === 'hold_post_plant') {
      if (this.leanDir < 0) desiredAnim = 'lean_left';
      else if (this.leanDir > 0) desiredAnim = 'lean_right';
      else desiredAnim = 'ads';
    } else {
      desiredAnim = 'idle';
    }

    if (desiredAnim !== this.animState) {
      this.animState = desiredAnim;
      this.rig?.playState(desiredAnim);
    }
    this.rig?.setLocomotionParams({
      speedMps: this.speedMps,
      aimPitchRad: this.aimPitchRad,
      leanAmount: this.leanDir,
      weaponHoldStyle: this.team === 'defender' ? 'smg' : 'rifle',
    });

    this.syncTransform();
  }

  public syncTransform(): void {
    this.root.position.copyFrom(this.footPos);
    this.root.rotation.y = this.yawRad;

    // Lower head & torso hitboxes authentically when crouched/planting/disarming
    const isLow = this.crouch || this.isPlanting || this.isDisarming;
    const leanShift = this.leanDir * 0.16;
    this.headMesh.position.set(leanShift, isLow ? 1.12 : 1.62, 0);
    this.torsoMesh.position.set(leanShift * 0.5, isLow ? 0.78 : 1.18, 0);
    this.legsMesh.position.set(0, isLow ? 0.28 : 0.43, 0);

    // CRITICAL: Invisible (isVisible=false) pickable hitbox meshes are skipped by Babylon's active-mesh pass,
    // so explicitly refresh their world matrices & bounding info every transform sync for pixel-exact raycasts!
    this.root.computeWorldMatrix(true);
    this.headMesh.computeWorldMatrix(true);
    this.torsoMesh.computeWorldMatrix(true);
    this.legsMesh.computeWorldMatrix(true);

    this.syncWorldCenters();
  }

  private syncWorldCenters(): void {
    const isLow = this.crouch || this.isPlanting || this.isDisarming;
    const eyeH = isLow ? 1.06 : 1.58;
    const cosY = Math.cos(this.yawRad);
    const sinY = Math.sin(this.yawRad);
    const leanX = this.leanDir * 0.16;
    const wx = this.footPos.x + leanX * cosY;
    const wz = this.footPos.z - leanX * sinY;
    this.eyePos.set(wx, this.footPos.y + eyeH, wz);
    this.headWorldPos.set(wx, this.footPos.y + (isLow ? 1.12 : 1.62), wz);
    this.torsoWorldPos.set(this.footPos.x, this.footPos.y + (isLow ? 0.78 : 1.18), this.footPos.z);
  }

  public applyDamage(amount: number): { hp: number; killed: boolean } {
    if (!this.alive) return { hp: 0, killed: false };
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) {
      this.setAliveState(false);
      this.deaths += 1;
      return { hp: 0, killed: true };
    }
    return { hp: this.hp, killed: false };
  }

  public setAliveState(alive: boolean): void {
    this.alive = alive;
    if (!alive) {
      this.state = 'dead';
      this.isPlanting = false;
      this.isDisarming = false;
      this.speedMps = 0;
      this.visibleTargetId = null;
      this.clearPath();
    }
    this.headMesh.setEnabled(alive);
    this.headMesh.isPickable = alive;
    this.torsoMesh.setEnabled(alive);
    this.torsoMesh.isPickable = alive;
    this.legsMesh.setEnabled(alive);
    this.legsMesh.isPickable = alive;
    this.rig?.setVisible(alive);
  }

  public respawnAt(pos: Vector3, yawRad: number): void {
    this.spawnPos.copyFrom(pos);
    this.spawnYaw = yawRad;
    this.footPos.copyFrom(pos);
    this.yawRad = yawRad;
    this.targetYawRad = yawRad;
    this.hp = this.maxHp;
    this.magAmmo = this.weaponSpec.magSize;
    this.reloadTimerSec = 0;
    this.blindTimerSec = 0;
    this.slowTimerSec = 0;
    this.wireShockCooldownSec = 0;
    this.burstShotsLeft = 0;
    this.burstCooldownSec = 0;
    this.reactionTimerSec = 0;
    this.visibleTargetId = null;
    this.crouch = false;
    this.leanDir = 0;
    this.isPlanting = false;
    this.isDisarming = false;
    this.reinforceChargesLeft = this.team === 'defender' ? 2 : 0;
    this.breachChargesLeft = this.team === 'attacker' ? 2 : 0;
    this.dronePulseTimerSec = 1.8 + Math.random() * 1.4;
    this.patrolHoldTimerSec = 0;
    this.patrolWaypointIndex = Math.floor(Math.random() * 16);
    this.stuckTimerSec = 0;
    this.consecutiveStuckCount = 0;
    this.stuckCheckPos.copyFrom(pos);
    this.clearPath();
    this.setAliveState(true);
    this.state = 'idle';
    this.animState = 'ads';
    this.rig?.playState('ads', true);
    this.syncTransform();
  }

  public resetToSpawn(): void {
    this.respawnAt(this.spawnPos, this.spawnYaw);
  }

  public getSnapshot(): BotStateSnapshot {
    return {
      slotId: this.slotId,
      callsign: this.callsign,
      operatorId: this.operatorId,
      team: this.team,
      role: this.role,
      state: this.state,
      floor: this.currentFloor,
      alive: this.alive,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      pos: [
        Number(this.footPos.x.toFixed(2)),
        Number(this.footPos.y.toFixed(2)),
        Number(this.footPos.z.toFixed(2)),
      ],
      yawRad: Number(this.yawRad.toFixed(2)),
      animState: this.animState,
      hasVisualTarget: this.visibleTargetId !== null,
      pathWaypoints: this.path.length,
      kills: this.kills,
      deaths: this.deaths,
      breachesExecuted: this.breachesExecuted,
      wallsReinforced: this.wallsReinforced,
      isPlanting: this.isPlanting,
      isDisarming: this.isDisarming,
    };
  }

  public dispose(detachRigForPool?: (rig: TacticalOperatorRig) => void): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rig) {
      if (detachRigForPool) {
        this.rig.exitRagdollVisualMode(false);
        this.rig.reparentTo(null);
        this.rig.setVisible(false);
        detachRigForPool(this.rig);
      } else {
        this.rig.dispose();
      }
    }
    if (!this.headMesh.isDisposed()) this.headMesh.dispose();
    if (!this.torsoMesh.isDisposed()) this.torsoMesh.dispose();
    if (!this.legsMesh.isDisposed()) this.legsMesh.dispose();
    if (!this.root.isDisposed()) this.root.dispose();
    void this.scene;
  }
}
