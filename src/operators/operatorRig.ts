import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Skeleton } from '@babylonjs/core/Bones/skeleton';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { AnimatorAvatar } from '@babylonjs/core/Animations/animatorAvatar';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { AssetContainer, InstantiatedEntries } from '@babylonjs/core/assetContainer';

import type { TacticalAssetRegistry } from '../engine/assetLoader';

export type OperatorTeam = 'attacker' | 'defender';
export type OperatorAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'crouch'
  | 'crouch_walk'
  | 'jump'
  | 'slide'
  | 'prone'
  | 'prone_crawl'
  | 'ads'
  | 'lean_left'
  | 'lean_right';

export type WeaponHoldStyle = 'rifle' | 'smg' | 'pistol' | 'melee';

export interface OperatorLocomotionParams {
  speedMps?: number;
  aimPitchRad?: number;
  leanAmount?: number;
  meleeSwingPhase?: number;
  weaponHoldStyle?: WeaponHoldStyle;
}

const STATE_TO_BASE_CLIP: Record<string, string> = {
  idle: 'Tactical_Idle',
  walk: 'Tactical_Walk',
  sprint: 'Tactical_Sprint',
  crouch: 'Tactical_Crouch',
  ads: 'Tactical_ADS',
  lean_left: 'Tactical_LeanLeft',
  lean_right: 'Tactical_LeanRight',
};

export interface OperatorRigTelemetry {
  id: string;
  team: OperatorTeam;
  usesAnimatorAvatar: boolean;
  boneCount: number;
  retargetedClips: string[];
  activeClip: string;
  meshCount: number;
  hasHeldWeapon: boolean;
}

export interface ArticulatedRagdollPose {
  pelvisPos: Vector3;
  pelvis: Quaternion;
  torso: Quaternion;
  head: Quaternion;
  armL: Quaternion;
  forearmL: Quaternion;
  armR: Quaternion;
  forearmR: Quaternion;
  thighL: Quaternion;
  shinL: Quaternion;
  thighR: Quaternion;
  shinR: Quaternion;
}

interface RigBoneBinding {
  node: TransformNode;
  restWorldQuat: Quaternion;
  restLocalQuat: Quaternion;
  restWorldPos: Vector3;
}

/** Zero-GC quaternion rotating unit vector `from` onto unit vector `to`. */
function quatFromUnitVectorsToRef(from: Vector3, to: Vector3, out: Quaternion): void {
  const dot = from.x * to.x + from.y * to.y + from.z * to.z;
  if (dot > 0.99995) {
    out.set(0, 0, 0, 1);
    return;
  }
  if (dot < -0.99995) {
    // 180-deg rotation around any orthogonal axis
    let ax = 0;
    let ay = 0;
    let az = 0;
    if (Math.abs(from.x) < 0.8) {
      ax = 0;
      ay = from.z;
      az = -from.y;
    } else {
      ax = -from.z;
      ay = 0;
      az = from.x;
    }
    const l = Math.hypot(ax, ay, az) || 1;
    out.set(ax / l, ay / l, az / l, 0);
    return;
  }
  const cx = from.y * to.z - from.z * to.y;
  const cy = from.z * to.x - from.x * to.z;
  const cz = from.x * to.y - from.y * to.x;
  const w = 1 + dot;
  const inv = 1 / (Math.hypot(cx, cy, cz, w) || 1);
  out.set(cx * inv, cy * inv, cz * inv, w * inv);
}

/** Zero-GC vector rotation by unit quaternion: out = q * v * conj(q). */
function rotateVecByQuatToRef(v: Vector3, q: Quaternion, out: Vector3): void {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  out.set(
    v.x + q.w * tx + (q.y * tz - q.z * ty),
    v.y + q.w * ty + (q.z * tx - q.x * tz),
    v.z + q.w * tz + (q.x * ty - q.y * tx),
  );
}

/** Zero-GC quaternion from right-handed XYZ Euler angles (pitch X, yaw Y, roll Z: R = Ry * Rx * Rz). */
function quatFromEulerYXZToRef(pitchX: number, yawY: number, rollZ: number, out: Quaternion): void {
  Quaternion.RotationYawPitchRollToRef(yawY, pitchX, rollZ, out);
}

/**
 * Third-person rigged tactical operator backed by Babylon.js 9 `AnimatorAvatar` retargeting,
 * upgraded with a full 18-bone zero-GC procedural locomotion + analytic 2-bone arm IK solver:
 * - Drives unmistakable Walk, Run, Sprint, Crouch, Crouch-Walk, Jump (with landing squash),
 *   Slide, Prone, Prone-Crawl, ADS, and Lean skeletal animations across all 3P Bots, P2P Peers,
 *   and the live 3D Corner Avatar HUD.
 * - Locks BOTH hands cleanly onto the actual 3P weapon pistol grip & handguard via analytic 2-bone IK
 *   (rifle two-handed shouldered carry, sprint cross-chest carry, pistol weaver grip, melee guard).
 * - Exposes exact barrel-tip muzzle world position (`getMuzzleWorldPositionToRef`) so NPCs fire
 *   muzzle flashes & tracers directly out of their held rifle barrels rather than their face!
 * - Transitions cleanly into 11-body articulated Havok skeletal ragdoll physics on elimination.
 */
export class TacticalOperatorRig {
  public readonly id: string;
  public readonly team: OperatorTeam;
  public readonly root: TransformNode;
  public readonly avatar: AnimatorAvatar | null = null;
  public readonly meshes: AbstractMesh[] = [];
  public readonly weaponMeshes: AbstractMesh[] = [];
  public readonly skeleton: Skeleton | null = null;
  private readonly scene: Scene;
  private readonly instantiated: InstantiatedEntries | null = null;
  private readonly weaponInstantiated: InstantiatedEntries | null = null;
  private readonly weaponHolder: TransformNode | null = null;
  private readonly weaponSyncObserver: Observer<Scene> | null = null;
  private readonly retargetedGroups = new Map<string, AnimationGroup>();
  private downedGroup: AnimationGroup | null = null;
  private activeState: OperatorAnimState = 'idle';
  private visible = true;
  private ragdollMode = false;
  private menuHidden = false;
  private ragdollSuspendedForKillcam = false;
  private ragdollUnbindCallback: (() => void) | null = null;
  private preRagdollParent: TransformNode | null = null;
  private readonly preRagdollPos = new Vector3();
  private preRagdollRotY = 0;

  // 20-bone skeletal bindings captured at identity standing bind pose
  private readonly ragBones = new Map<string, RigBoneBinding>();
  private readonly hipsRestWorldPos = new Vector3(0, 0.939, -0.027);
  private readonly hipsRestLocalPos = new Vector3();
  private hipsParentScale = 0.00974;
  private hasHipsRestLocalPos = false;
  private readonly rootJointRestWorldQuat = Quaternion.Identity();
  private readonly rootJointRestWorldQuatInv = Quaternion.Identity();

  // Bind-pose arm segment vectors & lengths for exact analytic 2-bone arm IK
  private leftUpperLen = 0.211;
  private leftForeLen = 0.183;
  private rightUpperLen = 0.211;
  private rightForeLen = 0.183;
  private readonly leftUpperRestDir = new Vector3(-0.41, -0.91, -0.08).normalize();
  private readonly leftForeRestDir = new Vector3(-0.24, -0.91, -0.33).normalize();
  private readonly rightUpperRestDir = new Vector3(0.41, -0.91, -0.06).normalize();
  private readonly rightForeRestDir = new Vector3(0.25, -0.92, -0.32).normalize();
  private readonly offSpine = new Vector3();
  private readonly offSpine1 = new Vector3();
  private readonly offSpine2 = new Vector3();
  private readonly offLeftShoulder = new Vector3();
  private readonly offLeftArm = new Vector3();
  private readonly offRightShoulder = new Vector3();
  private readonly offRightArm = new Vector3();

  // Live procedural locomotion & weapon-hold state (zero GC)
  private weaponHoldStyle: WeaponHoldStyle = 'rifle';
  private targetSpeedMps = 0;
  private targetAimPitchRad = 0;
  private targetLeanAmount = 0;
  private meleeSwingPhase = 0;
  private recoilKick = 0;

  private gaitPhase = 0;
  private breathPhase = 0;
  private wWalk = 0;
  private wRun = 0;
  private wSprint = 0;
  private wCrouch = 0;
  private wJump = 0;
  private wSlide = 0;
  private wProne = 0;
  private wAds = 0;
  private smoothLean = 0;
  private smoothAimPitch = 0;
  private landSquash = 0;
  private wasJumpState = false;

  // Unified operator-local held weapon transform (shared by 3P mesh, Thin Instances, 2-bone IK & muzzle tip!)
  private readonly localWeaponPos = new Vector3(0.115, 1.31, -0.22);
  private readonly localWeaponQuat = Quaternion.Identity();
  private localWeaponScale = 1.15;
  private weaponPoseValid = false;

  // Pre-allocated scratch vectors/matrices/quaternions for zero-GC hot path
  private readonly scratchMat = new Matrix();
  private readonly scratchRagHipLocal = new Vector3(0, 0.90, 0);
  private readonly scratchRagHipRotated = new Vector3();
  private readonly scratchRagMat = new Matrix();
  private readonly scratchBoneDelta = new Quaternion();
  private readonly scratchBoneTargetWorld = new Quaternion();
  private readonly scratchParentInv = new Quaternion();
  private readonly scratchHipsWorld = new Quaternion();
  private readonly scratchSpine2World = new Quaternion();
  private readonly scratchCurParentWorld = new Quaternion();
  private readonly scratchDecompScale = new Vector3();

  // Procedural kinematics scratch pool
  private readonly sHipsDelta = new Quaternion();
  private readonly sSpineDelta = new Quaternion();
  private readonly sSpine1Delta = new Quaternion();
  private readonly sSpine2Delta = new Quaternion();
  private readonly sNeckDelta = new Quaternion();
  private readonly sHeadDelta = new Quaternion();
  private readonly sShLDelta = new Quaternion();
  private readonly sShRDelta = new Quaternion();
  private readonly sThighL = new Quaternion();
  private readonly sShinL = new Quaternion();
  private readonly sFootL = new Quaternion();
  private readonly sThighR = new Quaternion();
  private readonly sShinR = new Quaternion();
  private readonly sFootR = new Quaternion();
  private readonly sTmpQ1 = new Quaternion();
  private readonly sTmpQ2 = new Quaternion();
  private readonly sTmpV1 = new Vector3();
  private readonly sTmpV2 = new Vector3();
  private readonly sHipsPos = new Vector3();
  private readonly sSpinePos = new Vector3();
  private readonly sSpine1Pos = new Vector3();
  private readonly sSpine2Pos = new Vector3();
  private readonly sLeftShoulderPos = new Vector3();
  private readonly sLeftArmPos = new Vector3();
  private readonly sRightShoulderPos = new Vector3();
  private readonly sRightArmPos = new Vector3();
  private readonly sRightGripTarget = new Vector3();
  private readonly sLeftGripTarget = new Vector3();
  private readonly sWeaponFwd = new Vector3();
  private readonly sIkD = new Vector3();
  private readonly sIkU = new Vector3();
  private readonly sIkP = new Vector3();
  private readonly sIkElbow = new Vector3();
  private readonly sIkDirUpper = new Vector3();
  private readonly sIkDirFore = new Vector3();
  private readonly sIkUpperQ = new Quaternion();
  private readonly sIkForeQ = new Quaternion();
  private readonly sPoleRight = new Vector3(0.88, -0.44, 0.18);
  private readonly sPoleLeft = new Vector3(-0.78, -0.56, 0.24);
  private readonly sMuzzleLocal = new Vector3(0, 0.020, -0.505);
  private readonly sExtScale = new Vector3(1, 1, 1);
  private readonly sExtLocalMat = Matrix.Identity();
  private readonly sRootInvMat = Matrix.Identity();
  private readonly sTmpWristTarget = new Vector3();
  private readonly sTmpForeDir = new Vector3();
  private readonly sActualRightGrip = new Vector3();
  private readonly sActualLeftGrip = new Vector3();
  private readonly sRightHandGripQ = new Quaternion();
  private externalWeaponHolder: TransformNode | null = null;

  /** Operator-local delta quaternion orienting RightHand from bind pose into vertical pistol-grip pronation (knuckles +X, fingers curled around -Z, thumb forward on -X). */
  private static readonly RIGHT_HAND_PISTOL_GRIP_Q = new Quaternion(0.4624, 0.1377, -0.1387, 0.8649).normalize();

  private static readonly WEAPON_3P_RIFLE_SCALE = 0.85;
  private static readonly WEAPON_3P_SMG_SCALE = 0.88;
  private static readonly WEAPON_3P_PISTOL_SCALE = 1.04;
  private static readonly WEAPON_3P_MELEE_SCALE = 1.18;

  private static readonly styledTeamMats = new WeakSet<PBRMaterial>();

  constructor(
    scene: Scene,
    registry: TacticalAssetRegistry,
    opts: {
      id: string;
      team: OperatorTeam;
      parent?: TransformNode;
      accentTint?: Color3;
      initialState?: OperatorAnimState;
      externalWeaponManaged?: boolean;
      manualStep?: boolean;
      skipRetarget?: boolean;
    },
  ) {
    this.scene = scene;
    this.id = opts.id;
    this.team = opts.team;
    this.weaponHoldStyle = opts.team === 'defender' ? 'smg' : 'rifle';
    // Offset initial gait phase deterministically per operator so squads never march in robotic lockstep!
    let hash = 0;
    for (let i = 0; i < opts.id.length; i++) hash = (hash * 31 + opts.id.charCodeAt(i)) | 0;
    this.gaitPhase = Math.abs(hash % 628) * 0.01;
    this.breathPhase = Math.abs((hash >> 3) % 628) * 0.01;

    // IMPORTANT: Keep root unparented at identity world transform during AnimatorAvatar retargeting
    // and bind-pose capture so non-zero parent yaw never corrupts rest bone quaternions!
    this.root = new TransformNode(`op_rig_${opts.id}`, scene);

    const assetRel =
      opts.team === 'attacker'
        ? 'operators/op_attacker_base.glb'
        : 'operators/op_defender_base.glb';

    const inst = registry.instantiate(assetRel, `op_${opts.id}`, Boolean(opts.accentTint));
    if (!inst) {
      if (opts.parent) this.root.parent = opts.parent;
      return;
    }
    this.instantiated = inst;

    const modelRoot = inst.rootNodes[0] as TransformNode | undefined;
    if (modelRoot) {
      modelRoot.parent = this.root;
      modelRoot.position.set(0, 0, 0);
      modelRoot.scaling.set(1, 1, 1);

      for (const m of modelRoot.getChildMeshes(false)) {
        if (m.getTotalVertices() > 0) {
          m.isPickable = false;
          m.checkCollisions = false;
          if (m instanceof Mesh) {
            m.receiveShadows = true;
          }
          m.metadata = { isViewmodel: false, isWorldCollider: false, operatorRigId: opts.id };
          this.meshes.push(m);
          if (m.skeleton && !this.skeleton) {
            this.skeleton = m.skeleton;
          }
          if (m.material instanceof PBRMaterial) {
            if (opts.accentTint || !TacticalOperatorRig.styledTeamMats.has(m.material)) {
              m.material.usePhysicalLightFalloff = false;
              m.material.environmentIntensity = 0.58;
              const mlow = m.material.name.toLowerCase();
              const isGoggle = mlow.includes('goggle') || mlow.includes('nvg') || mlow.includes('eye') || mlow.includes('visor');
              const isPouch = mlow.includes('pouch') || mlow.includes('patch');
              const isFace = mlow.includes('face') || mlow.includes('mask');
              const isArmor =
                mlow.includes('helmet') ||
                mlow.includes('boot') ||
                mlow.includes('vest') ||
                mlow.includes('armor') ||
                mlow.includes('lambert');
              if (!isGoggle) {
                m.material.roughness = Math.max(0.74, m.material.roughness ?? 0.78);
                m.material.metallic = Math.min(0.14, m.material.metallic ?? 0.08);
                m.material.specularIntensity = 0.22;
              }
              if (opts.team === 'attacker') {
                if (isGoggle) {
                  m.material.albedoColor = new Color3(0.14, 0.24, 0.34);
                  m.material.emissiveColor = new Color3(0.03, 0.12, 0.18);
                  m.material.roughness = 0.44;
                } else if (isPouch) {
                  m.material.albedoColor = new Color3(0.95, 0.92, 0.84);
                } else if (isFace) {
                  m.material.albedoColor = new Color3(0.92, 0.88, 0.84);
                } else if (isArmor) {
                  m.material.albedoColor = new Color3(0.68, 0.76, 0.86);
                } else {
                  m.material.albedoColor = new Color3(0.72, 0.86, 1.0);
                }
              } else {
                if (isGoggle) {
                  m.material.albedoColor = new Color3(0.16, 0.16, 0.19);
                  m.material.emissiveColor = new Color3(0.04, 0.015, 0.015);
                  m.material.roughness = 0.48;
                  m.material.metallic = 0.26;
                } else if (isPouch) {
                  m.material.albedoColor = new Color3(0.62, 0.44, 0.34);
                  m.material.emissiveColor = new Color3(0.02, 0.008, 0.004);
                } else if (isArmor) {
                  m.material.albedoColor = new Color3(0.42, 0.40, 0.42);
                }
              }
              if (opts.accentTint && !m.material.albedoTexture) {
                m.material.albedoColor = Color3.Lerp(m.material.albedoColor, opts.accentTint, 0.35);
              }
              if (!opts.accentTint) {
                TacticalOperatorRig.styledTeamMats.add(m.material);
              }
            }
          }
        }
      }

      // Initialize Babylon.js 9 AnimatorAvatar & capture standing bind poses AT IDENTITY WORLD POSE!
      this.root.computeWorldMatrix(true);
      modelRoot.computeWorldMatrix(true);
      this.avatar = new AnimatorAvatar(`avatar_${opts.id}`, modelRoot, false, false);
      this.avatar.showWarnings = false;
      this.captureRagdollRestBones();

      const animLib = TacticalOperatorRig.animSourceContainer;
      if (!opts.skipRetarget && animLib && this.avatar.skeletons.size > 0) {
        this.retargetAllClips(animLib);
      }

      // Parent cleanly after bind-pose capture & retargeting
      if (opts.parent) {
        this.root.parent = opts.parent;
      }

      // Mount a real edited Sketchfab 3P firearm into this operator's hands (unless batched externally via Thin Instances!)
      if (!opts.externalWeaponManaged) {
        const weaponRel = opts.team === 'attacker' ? 'weapons/m4_cqb.glb' : 'weapons/ak_tac.glb';
        const fallbackRel = 'weapons/m4_cqb.glb';
        const chosenRel = registry.hasContainer(weaponRel) ? weaponRel : fallbackRel;
        const wInst = registry.instantiate(chosenRel, `op3p_wep_${opts.id}`, false);
        if (wInst && wInst.rootNodes.length > 0) {
          this.weaponInstantiated = wInst;
          this.weaponHolder = new TransformNode(`op3p_weapon_holder_${opts.id}`, scene);
          this.weaponHolder.parent = this.root;
          this.weaponHolder.rotationQuaternion = Quaternion.Identity();
          const wRoot = wInst.rootNodes[0] as TransformNode;
          wRoot.parent = this.weaponHolder;
          wRoot.position.set(0, 0, 0);
          wRoot.scaling.set(1, 1, 1);
          for (const wm of wRoot.getChildMeshes(false)) {
            if (wm.getTotalVertices() > 0) {
              const n = wm.name.toLowerCase();
              if (n.includes('trigger') || n.includes('bolt') || n.includes('charging')) {
                wm.setEnabled(false);
                continue;
              }
              wm.isPickable = false;
              wm.checkCollisions = false;
              if (wm instanceof Mesh) {
                wm.receiveShadows = true;
              }
              wm.metadata = { isViewmodel: false, isWorldCollider: false, operatorRigId: opts.id, is3pWeapon: true };
              this.weaponMeshes.push(wm);
            }
          }
        }
      }

      if (!opts.manualStep) {
        this.weaponSyncObserver = scene.onBeforeRenderObservable.add(() => {
          if (!this.visible || (this.ragdollMode && !this.ragdollSuspendedForKillcam)) return;
          const dt = Math.min(0.05, Math.max(0.001, scene.getEngine().getDeltaTime() * 0.001));
          this.stepProceduralSkeletonAndWeaponIK(dt);
          this.syncManagedWeaponHolder();
        });
      }
    } else if (opts.parent) {
      this.root.parent = opts.parent;
    }

    this.playState(opts.initialState ?? 'idle', true);
    this.stepProceduralSkeletonAndWeaponIK(0.016);
    this.syncManagedWeaponHolder();
  }

  private captureRagdollRestBones(): void {
    if (!this.avatar) return;
    const boneNames = [
      'Hips',
      'Spine',
      'Spine1',
      'Spine2',
      'Neck',
      'Head',
      'LeftShoulder',
      'LeftArm',
      'LeftForeArm',
      'LeftHand',
      'RightShoulder',
      'RightArm',
      'RightForeArm',
      'RightHand',
      'LeftUpLeg',
      'LeftLeg',
      'LeftFoot',
      'RightUpLeg',
      'RightLeg',
      'RightFoot',
    ];
    for (const name of boneNames) {
      const bone =
        this.avatar.findBoneByTransformNode(`op_${this.id}__${name}`) ??
        this.avatar.findBoneByName(name);
      const node = bone?.getTransformNode();
      if (!node) continue;
      const wm = node.computeWorldMatrix(true);
      const restWorldQuat = new Quaternion();
      const restWorldPos = new Vector3();
      wm.decompose(this.scratchDecompScale, restWorldQuat, restWorldPos);
      restWorldQuat.normalize();
      const restLocalQuat = node.rotationQuaternion
        ? node.rotationQuaternion.clone().normalize()
        : Quaternion.FromEulerAngles(node.rotation.x, node.rotation.y, node.rotation.z);
      this.ragBones.set(name, { node, restWorldQuat, restLocalQuat, restWorldPos });
      if (name === 'Hips') {
        this.hipsRestWorldPos.copyFrom(restWorldPos);
        this.hipsRestLocalPos.copyFrom(node.position);
        this.hasHipsRestLocalPos = true;
        const parentNode = node.parent as TransformNode | null;
        if (parentNode && typeof parentNode.computeWorldMatrix === 'function') {
          const pwm = parentNode.computeWorldMatrix(true);
          pwm.decompose(this.scratchDecompScale, this.rootJointRestWorldQuat, this.sTmpV1);
          this.rootJointRestWorldQuat.normalize();
          this.rootJointRestWorldQuat.conjugateToRef(this.rootJointRestWorldQuatInv);
          const avgScale =
            (Math.abs(this.scratchDecompScale.x) +
              Math.abs(this.scratchDecompScale.y) +
              Math.abs(this.scratchDecompScale.z)) /
            3;
          if (avgScale > 1e-5) {
            this.hipsParentScale = avgScale;
          }
        }
      }
    }

    // Measure exact bind-pose bone offsets & arm lengths for exact 2-bone IK!
    const getPos = (n: string): Vector3 | null => this.ragBones.get(n)?.restWorldPos ?? null;
    const pHips = getPos('Hips');
    const pSpine = getPos('Spine');
    const pSpine1 = getPos('Spine1');
    const pSpine2 = getPos('Spine2');
    const pShL = getPos('LeftShoulder');
    const pArmL = getPos('LeftArm');
    const pForeL = getPos('LeftForeArm');
    const pHandL = getPos('LeftHand');
    const pShR = getPos('RightShoulder');
    const pArmR = getPos('RightArm');
    const pForeR = getPos('RightForeArm');
    const pHandR = getPos('RightHand');

    if (pHips && pSpine) pSpine.subtractToRef(pHips, this.offSpine);
    if (pSpine && pSpine1) pSpine1.subtractToRef(pSpine, this.offSpine1);
    if (pSpine1 && pSpine2) pSpine2.subtractToRef(pSpine1, this.offSpine2);
    if (pSpine2 && pShL) pShL.subtractToRef(pSpine2, this.offLeftShoulder);
    if (pShL && pArmL) pArmL.subtractToRef(pShL, this.offLeftArm);
    if (pSpine2 && pShR) pShR.subtractToRef(pSpine2, this.offRightShoulder);
    if (pShR && pArmR) pArmR.subtractToRef(pShR, this.offRightArm);

    if (pArmL && pForeL && pHandL) {
      pForeL.subtractToRef(pArmL, this.leftUpperRestDir);
      this.leftUpperLen = Math.max(0.12, this.leftUpperRestDir.length());
      this.leftUpperRestDir.scaleInPlace(1 / this.leftUpperLen);
      pHandL.subtractToRef(pForeL, this.leftForeRestDir);
      this.leftForeLen = Math.max(0.10, this.leftForeRestDir.length());
      this.leftForeRestDir.scaleInPlace(1 / this.leftForeLen);
    }
    if (pArmR && pForeR && pHandR) {
      pForeR.subtractToRef(pArmR, this.rightUpperRestDir);
      this.rightUpperLen = Math.max(0.12, this.rightUpperRestDir.length());
      this.rightUpperRestDir.scaleInPlace(1 / this.rightUpperLen);
      pHandR.subtractToRef(pForeR, this.rightForeRestDir);
      this.rightForeLen = Math.max(0.10, this.rightForeRestDir.length());
      this.rightForeRestDir.scaleInPlace(1 / this.rightForeLen);
    }

    // Curl all 4 fingers + thumb into a closed tactical weapon grip (vertical pistol grip on RightHand, forend cradle on LeftHand)
    const leftFingerCurlQ = Quaternion.FromEulerAngles(0.72, 0, 0);
    const rightFingerCurlQ = Quaternion.FromEulerAngles(0.84, 0, 0);
    const leftThumbCurlQ = Quaternion.FromEulerAngles(0.35, 0, -0.25);
    const rightThumbCurlQ = Quaternion.FromEulerAngles(-0.34, 0, 0.44);
    const fingerSpecs = [
      'Index1', 'Index2', 'Index3',
      'Middle1', 'Middle2', 'Middle3',
      'Ring1', 'Ring2', 'Ring3',
      'Pinky1', 'Pinky2', 'Pinky3',
    ];
    for (const side of ['LeftHand', 'RightHand'] as const) {
      const fCurlQ = side === 'RightHand' ? rightFingerCurlQ : leftFingerCurlQ;
      const tCurlQ = side === 'RightHand' ? rightThumbCurlQ : leftThumbCurlQ;
      for (const f of fingerSpecs) {
        const bone =
          this.avatar.findBoneByTransformNode(`op_${this.id}__${side}${f}`) ??
          this.avatar.findBoneByName(`${side}${f}`);
        const tn = bone?.getTransformNode();
        if (!tn) continue;
        const baseQ = tn.rotationQuaternion
          ? tn.rotationQuaternion.clone()
          : Quaternion.FromEulerAngles(tn.rotation.x, tn.rotation.y, tn.rotation.z);
        tn.rotationQuaternion = baseQ.multiply(fCurlQ).normalize();
      }
      for (const t of ['Thumb1', 'Thumb2']) {
        const bone =
          this.avatar.findBoneByTransformNode(`op_${this.id}__${side}${t}`) ??
          this.avatar.findBoneByName(`${side}${t}`);
        const tn = bone?.getTransformNode();
        if (!tn) continue;
        const baseQ = tn.rotationQuaternion
          ? tn.rotationQuaternion.clone()
          : Quaternion.FromEulerAngles(tn.rotation.x, tn.rotation.y, tn.rotation.z);
        tn.rotationQuaternion = baseQ.multiply(tCurlQ).normalize();
      }
    }
  }

  /** Updates dynamic locomotion / aiming / weapon-grip parameters cleanly every frame (zero GC). */
  public setLocomotionParams(params: OperatorLocomotionParams): void {
    if (params.speedMps !== undefined) {
      this.targetSpeedMps = Math.max(0, Math.min(12, params.speedMps));
    }
    if (params.aimPitchRad !== undefined) {
      this.targetAimPitchRad = Math.max(-0.68, Math.min(0.68, params.aimPitchRad));
    }
    if (params.leanAmount !== undefined) {
      this.targetLeanAmount = Math.max(-1, Math.min(1, params.leanAmount));
    }
    if (params.meleeSwingPhase !== undefined) {
      this.meleeSwingPhase = Math.max(0, Math.min(1, params.meleeSwingPhase));
    }
    if (params.weaponHoldStyle !== undefined) {
      this.weaponHoldStyle = params.weaponHoldStyle;
    }
  }

  /** Pulses visible 3P weapon kickback & upper-body recoil impulse when firing. */
  public triggerShotRecoil(strength = 0.72): void {
    this.recoilKick = Math.min(1.0, this.recoilKick + strength);
  }

  /** Applies an exact operator-local delta rotation onto bone `name` relative to its standing bind pose. */
  private applyOpDeltaBone(
    name: string,
    opDeltaQuat: Quaternion,
    parentOpWorldQuat: Quaternion,
    outOpWorldQuat: Quaternion,
  ): void {
    const binding = this.ragBones.get(name);
    if (!binding || binding.node.isDisposed()) {
      outOpWorldQuat.copyFrom(parentOpWorldQuat);
      return;
    }
    opDeltaQuat.multiplyToRef(binding.restWorldQuat, outOpWorldQuat);
    outOpWorldQuat.normalize();
    parentOpWorldQuat.conjugateToRef(this.scratchParentInv);
    if (!binding.node.rotationQuaternion) {
      binding.node.rotationQuaternion = new Quaternion();
    }
    this.scratchParentInv.multiplyToRef(outOpWorldQuat, binding.node.rotationQuaternion);
    binding.node.rotationQuaternion.normalize();
  }

  /**
   * Analytic 2-bone IK solver pinning Arm -> ForeArm -> Hand so the gloved curled PALM CENTER
   * (`wrist + forearmDir * palmOffsetM`) lands within ~1.5 mm of `targetPalmPos` in operator-local space.
   */
  private solveTwoBonePalmIK(
    upperBoneName: string,
    foreBoneName: string,
    handBoneName: string,
    shoulderWorldQuat: Quaternion,
    shoulderPos: Vector3,
    targetPalmPos: Vector3,
    poleDir: Vector3,
    upperLen: number,
    foreLen: number,
    upperRestDir: Vector3,
    foreRestDir: Vector3,
    palmOffsetM = 0.062,
    explicitHandDeltaQ?: Quaternion,
  ): void {
    const minDist = Math.abs(upperLen - foreLen) + 0.04;
    const maxDist = (upperLen + foreLen) * 0.985;

    // 3-pass zero-GC wrist-backstep iteration so forearm direction converges and palm center seats dead-on grip!
    this.sTmpForeDir.set(0, 0, -1);
    this.sTmpWristTarget.set(
      targetPalmPos.x - this.sTmpForeDir.x * palmOffsetM,
      targetPalmPos.y - this.sTmpForeDir.y * palmOffsetM,
      targetPalmPos.z - this.sTmpForeDir.z * palmOffsetM,
    );

    let d = maxDist;
    for (let pass = 0; pass < 3; pass++) {
      this.sTmpWristTarget.subtractToRef(shoulderPos, this.sIkD);
      const rawDist = this.sIkD.length();
      if (rawDist < 1e-4) return;
      d = Math.max(minDist, Math.min(maxDist, rawDist));
      this.sIkU.set(this.sIkD.x / rawDist, this.sIkD.y / rawDist, this.sIkD.z / rawDist);

      const dotPole = poleDir.x * this.sIkU.x + poleDir.y * this.sIkU.y + poleDir.z * this.sIkU.z;
      this.sIkP.set(
        poleDir.x - this.sIkU.x * dotPole,
        poleDir.y - this.sIkU.y * dotPole,
        poleDir.z - this.sIkU.z * dotPole,
      );
      const pLen = this.sIkP.length();
      if (pLen > 1e-4) {
        this.sIkP.scaleInPlace(1 / pLen);
      } else {
        this.sIkP.set(0, -1, 0);
      }

      const cosAlpha = Math.max(
        -1,
        Math.min(1, (upperLen * upperLen + d * d - foreLen * foreLen) / (2 * upperLen * d)),
      );
      const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
      const along = upperLen * cosAlpha;
      const perp = upperLen * sinAlpha;

      this.sIkElbow.set(
        shoulderPos.x + this.sIkU.x * along + this.sIkP.x * perp,
        shoulderPos.y + this.sIkU.y * along + this.sIkP.y * perp,
        shoulderPos.z + this.sIkU.z * along + this.sIkP.z * perp,
      );

      this.sIkDirFore.set(
        shoulderPos.x + this.sIkU.x * d - this.sIkElbow.x,
        shoulderPos.y + this.sIkU.y * d - this.sIkElbow.y,
        shoulderPos.z + this.sIkU.z * d - this.sIkElbow.z,
      );
      const fLen = this.sIkDirFore.length() || 1;
      this.sIkDirFore.scaleInPlace(1 / fLen);

      if (pass < 2 && palmOffsetM > 0) {
        this.sTmpWristTarget.set(
          targetPalmPos.x - this.sIkDirFore.x * palmOffsetM,
          targetPalmPos.y - this.sIkDirFore.y * palmOffsetM,
          targetPalmPos.z - this.sIkDirFore.z * palmOffsetM,
        );
      }
    }

    this.sIkElbow.subtractToRef(shoulderPos, this.sIkDirUpper);
    const uLen = this.sIkDirUpper.length() || 1;
    this.sIkDirUpper.scaleInPlace(1 / uLen);

    quatFromUnitVectorsToRef(upperRestDir, this.sIkDirUpper, this.sIkUpperQ);
    quatFromUnitVectorsToRef(foreRestDir, this.sIkDirFore, this.sIkForeQ);

    this.applyOpDeltaBone(upperBoneName, this.sIkUpperQ, shoulderWorldQuat, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyOpDeltaBone(foreBoneName, this.sIkForeQ, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyOpDeltaBone(
      handBoneName,
      explicitHandDeltaQ ?? this.sIkForeQ,
      this.scratchCurParentWorld,
      this.scratchBoneTargetWorld,
    );
  }

  /** Reads the TRUE posed operator-local 3D position of a skeleton bone directly from Babylon's transform hierarchy (zero FK drift!). */
  private readPosedBoneLocalPosToRef(boneName: string, out: Vector3): boolean {
    const binding = this.ragBones.get(boneName);
    if (!binding || binding.node.isDisposed()) return false;
    binding.node.computeWorldMatrix(true);
    Vector3.TransformCoordinatesToRef(binding.node.getAbsolutePosition(), this.sRootInvMat, out);
    return true;
  }

  /**
   * Computes full 20-bone procedural locomotion + 2-bone weapon-grip IK for this operator (zero GC).
   * Right-handed metric space: +X right, +Y up, -Z forward.
   */
  private stepProceduralSkeletonAndWeaponIK(dt: number): void {
    if (this.ragBones.size < 10) return;

    const st = this.activeState;
    const isJump = st === 'jump';
    if (this.wasJumpState && !isJump) {
      this.landSquash = 1.0;
    }
    this.wasJumpState = isJump;
    this.landSquash *= Math.exp(-11.5 * dt);
    this.recoilKick *= Math.exp(-18.0 * dt);

    const tWalk = st === 'walk' || st === 'crouch_walk' ? 1 : 0;
    const tRun = st === 'run' ? 1 : 0;
    const tSprint = st === 'sprint' ? 1 : 0;
    const tCrouch = st === 'crouch' || st === 'crouch_walk' ? 1 : 0;
    const tJump = isJump ? 1 : 0;
    const tSlide = st === 'slide' ? 1 : 0;
    const tProne = st === 'prone' || st === 'prone_crawl' ? 1 : 0;
    const tAds = st === 'ads' || st === 'lean_left' || st === 'lean_right' ? 1 : 0;
    const stateLean = st === 'lean_left' ? -1 : st === 'lean_right' ? 1 : this.targetLeanAmount;

    const k = 1 - Math.exp(-13.5 * dt);
    this.wWalk += (tWalk - this.wWalk) * k;
    this.wRun += (tRun - this.wRun) * k;
    this.wSprint += (tSprint - this.wSprint) * k;
    this.wCrouch += (tCrouch - this.wCrouch) * k;
    this.wJump += (tJump - this.wJump) * k;
    this.wSlide += (tSlide - this.wSlide) * k;
    this.wProne += (tProne - this.wProne) * k;
    this.wAds += (tAds - this.wAds) * k;
    this.smoothLean += (stateLean - this.smoothLean) * k;
    this.smoothAimPitch += (this.targetAimPitchRad - this.smoothAimPitch) * k;

    // Advance gait phase smoothly proportional to movement speed & active locomotion mode
    const isProneCrawl = st === 'prone_crawl';
    const baseRate =
      tSprint > 0.5
        ? 12.8
        : tRun > 0.5
          ? 9.6
          : st === 'crouch_walk'
            ? 7.2
            : tWalk > 0.5
              ? 6.8
              : isProneCrawl
                ? 5.0
                : 0;
    const speedFactor = this.targetSpeedMps > 0.1 ? Math.max(0.75, Math.min(1.38, this.targetSpeedMps / 4.2)) : 1.0;
    this.gaitPhase = (this.gaitPhase + dt * baseRate * speedFactor) % (Math.PI * 2);
    this.breathPhase = (this.breathPhase + dt * 2.15) % (Math.PI * 2);

    const sL = Math.sin(this.gaitPhase);
    const cL = Math.cos(this.gaitPhase);
    const sR = -sL;
    const cR = -cL;
    const moveEnergy = Math.min(1, this.wWalk + this.wRun + this.wSprint);
    const breath = Math.sin(this.breathPhase);

    // -------------------------------------------------------------------------
    // 1. HIPS TRANSLATION & ROTATION
    // -------------------------------------------------------------------------
    const bounceAmp = this.wWalk * 0.026 + this.wRun * 0.052 + this.wSprint * 0.076;
    const strideBounce = Math.abs(sL) * bounceAmp * (1 - this.wProne) * (1 - this.wSlide);
    const crouchDrop = this.wCrouch * -0.34;
    const slideDrop = this.wSlide * -0.50;
    const proneDrop = this.wProne * -0.74;
    const jumpLift = this.wJump * 0.12 - this.landSquash * 0.14;
    const hipOffY = crouchDrop + slideDrop + proneDrop + jumpLift + strideBounce + breath * 0.006 * (1 - moveEnergy);
    const hipOffX = this.smoothLean * 0.10 + (isProneCrawl ? sL * 0.035 : 0);
    const hipOffZ = this.wProne * 0.22 + this.wSlide * -0.06;

    // Right-handed X pitch: negative leans torso forward toward -Z; positive leans back toward +Z!
    const hipPitch =
      this.wCrouch * -0.14 +
      this.wRun * -0.08 +
      this.wSprint * -0.16 +
      this.wSlide * 0.50 +
      this.wProne * -1.42;
    const hipYaw =
      cL * (this.wWalk * 0.08 + this.wRun * 0.14 + this.wSprint * 0.20) * (1 - this.wProne) +
      (isProneCrawl ? sL * 0.12 : 0);
    const hipRoll =
      this.smoothLean * -0.10 +
      this.wSlide * 0.18 +
      sL * (this.wWalk * 0.03 + this.wRun * 0.05 + this.wSprint * 0.07) * (1 - this.wProne);

    quatFromEulerYXZToRef(hipPitch, hipYaw, hipRoll, this.sHipsDelta);

    // Apply operator-local hip translation in Hips node's parent space (100% scale & axis invariant!)
    const hipsBinding = this.ragBones.get('Hips');
    if (hipsBinding && this.hasHipsRestLocalPos) {
      this.sTmpV1.set(hipOffX, hipOffY, hipOffZ);
      rotateVecByQuatToRef(this.sTmpV1, this.rootJointRestWorldQuatInv, this.sTmpV2);
      const invScale = 1 / Math.max(1e-5, this.hipsParentScale);
      hipsBinding.node.position.set(
        this.hipsRestLocalPos.x + this.sTmpV2.x * invScale,
        this.hipsRestLocalPos.y + this.sTmpV2.y * invScale,
        this.hipsRestLocalPos.z + this.sTmpV2.z * invScale,
      );
    }
    this.applyOpDeltaBone('Hips', this.sHipsDelta, this.rootJointRestWorldQuat, this.scratchHipsWorld);

    // Track exact posed operator-local Hips position for forward-kinematic shoulder chain
    this.sHipsPos.set(
      this.hipsRestWorldPos.x + hipOffX,
      this.hipsRestWorldPos.y + hipOffY,
      this.hipsRestWorldPos.z + hipOffZ,
    );

    // -------------------------------------------------------------------------
    // 2. LOWER BODY LEGS (Walk / Run / Sprint / Crouch / Jump / Slide / Prone)
    // Right-handed X axis: +angle swings leg forward (-Z), -angle swings leg back (+Z) & bends knee!
    // -------------------------------------------------------------------------
    const standStrideAmp = this.wWalk * 0.44 + this.wRun * 0.72 + this.wSprint * 1.02;
    const standKneeAmp = this.wWalk * 0.68 + this.wRun * 1.08 + this.wSprint * 1.48;
    const crouchWalkAmp = st === 'crouch_walk' ? 0.42 : 0;

    // Standing + locomotion base leg angles
    const standThighL = 0.08 + sL * standStrideAmp;
    const standThighR = -0.08 + sR * standStrideAmp;
    const standKneeL = -(0.12 + this.landSquash * 0.45 + Math.max(0, -cL) * standKneeAmp + Math.max(0, sL) * 0.24 * moveEnergy);
    const standKneeR = -(0.12 + this.landSquash * 0.45 + Math.max(0, -cR) * standKneeAmp + Math.max(0, sR) * 0.24 * moveEnergy);

    // Blended target leg angles across all stances
    const nonStand = Math.min(1, this.wCrouch + this.wJump + this.wSlide + this.wProne);
    const standW = Math.max(0, 1 - nonStand);

    const crouchThighL = 1.02 + sL * crouchWalkAmp;
    const crouchThighR = 0.72 + sR * crouchWalkAmp;
    const crouchKneeL = -(1.56 + Math.max(0, -cL) * crouchWalkAmp * 0.6);
    const crouchKneeR = -(1.52 + Math.max(0, -cR) * crouchWalkAmp * 0.6);

    const jumpThighL = 0.96;
    const jumpThighR = -0.22;
    const jumpKneeL = -1.42;
    const jumpKneeR = -0.92;

    const slideThighL = 1.38;
    const slideThighR = -0.22;
    const slideKneeL = -0.22;
    const slideKneeR = -1.75;

    const proneKickL = isProneCrawl ? sL * 0.26 : 0;
    const proneKickR = isProneCrawl ? sR * 0.26 : 0;
    const proneThighL = -1.40 + proneKickL;
    const proneThighR = -1.40 + proneKickR;
    const proneKneeL = -0.20 - Math.max(0, proneKickL) * 0.5;
    const proneKneeR = -0.20 - Math.max(0, proneKickR) * 0.5;

    const thighAngleL =
      standThighL * standW +
      crouchThighL * this.wCrouch +
      jumpThighL * this.wJump +
      slideThighL * this.wSlide +
      proneThighL * this.wProne;
    const thighAngleR =
      standThighR * standW +
      crouchThighR * this.wCrouch +
      jumpThighR * this.wJump +
      slideThighR * this.wSlide +
      proneThighR * this.wProne;
    const kneeAngleL =
      standKneeL * standW +
      crouchKneeL * this.wCrouch +
      jumpKneeL * this.wJump +
      slideKneeL * this.wSlide +
      proneKneeL * this.wProne;
    const kneeAngleR =
      standKneeR * standW +
      crouchKneeR * this.wCrouch +
      jumpKneeR * this.wJump +
      slideKneeR * this.wSlide +
      proneKneeR * this.wProne;

    const legSplay = this.wCrouch * 0.14 + this.wProne * 0.12 + this.wSlide * 0.12;
    quatFromEulerYXZToRef(thighAngleL, 0.04, -legSplay, this.sThighL);
    quatFromEulerYXZToRef(thighAngleL + kneeAngleL, 0.04, -legSplay * 0.5, this.sShinL);
    quatFromEulerYXZToRef((thighAngleL + kneeAngleL) * 0.32, 0.04, 0, this.sFootL);

    quatFromEulerYXZToRef(thighAngleR, -0.04, legSplay, this.sThighR);
    quatFromEulerYXZToRef(thighAngleR + kneeAngleR, -0.04, legSplay * 0.5, this.sShinR);
    quatFromEulerYXZToRef((thighAngleR + kneeAngleR) * 0.32, -0.04, 0, this.sFootR);

    // Apply Left Leg chain
    this.scratchCurParentWorld.copyFrom(this.scratchHipsWorld);
    this.applyOpDeltaBone('LeftUpLeg', this.sThighL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyOpDeltaBone('LeftLeg', this.sShinL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyOpDeltaBone('LeftFoot', this.sFootL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    // Apply Right Leg chain
    this.scratchCurParentWorld.copyFrom(this.scratchHipsWorld);
    this.applyOpDeltaBone('RightUpLeg', this.sThighR, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyOpDeltaBone('RightLeg', this.sShinR, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyOpDeltaBone('RightFoot', this.sFootR, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    // -------------------------------------------------------------------------
    // 3. UPPER BODY SPINE -> NECK -> HEAD (Bladed Rifle Stance + Lean + Aim Pitch!)
    // -------------------------------------------------------------------------
    // Negative Y yaw brings LeftShoulder forward toward -Z & RightShoulder back (classic bladed CQB stance!)
    const isShoulderWeapon = this.weaponHoldStyle === 'rifle' || this.weaponHoldStyle === 'smg';
    const baseBladedYaw = isShoulderWeapon
      ? -0.44 * (1 - this.wSprint * 0.28)
      : this.weaponHoldStyle === 'pistol'
        ? -0.10
        : -0.18 + Math.sin(this.meleeSwingPhase * Math.PI) * 0.55;
    const sprintTwist = cL * (this.wRun * 0.08 + this.wSprint * 0.14);
    const torsoYaw = baseBladedYaw + sprintTwist;

    // Torso pitch (forward lean while running/sprinting/crouching; lifted chest while prone; leaned back while sliding)
    const torsoPitch =
      -0.06 +
      this.wWalk * -0.05 +
      this.wRun * -0.15 +
      this.wSprint * -0.22 +
      this.wCrouch * -0.22 +
      this.wJump * -0.14 +
      this.wSlide * 0.24 +
      this.wProne * -1.08 +
      this.smoothAimPitch * 0.52 +
      this.recoilKick * 0.055 +
      breath * 0.012;
    const torsoRoll = this.smoothLean * -0.34 + this.wSlide * 0.14;

    const sPitch1 = hipPitch + (torsoPitch - hipPitch) * 0.35;
    const sPitch2 = hipPitch + (torsoPitch - hipPitch) * 0.70;
    const sPitch3 = torsoPitch;
    const sYaw1 = hipYaw + (torsoYaw - hipYaw) * 0.35;
    const sYaw2 = hipYaw + (torsoYaw - hipYaw) * 0.70;
    const sYaw3 = torsoYaw;
    const sRoll1 = hipRoll + (torsoRoll - hipRoll) * 0.35;
    const sRoll2 = hipRoll + (torsoRoll - hipRoll) * 0.70;
    const sRoll3 = torsoRoll;

    quatFromEulerYXZToRef(sPitch1, sYaw1, sRoll1, this.sSpineDelta);
    quatFromEulerYXZToRef(sPitch2, sYaw2, sRoll2, this.sSpine1Delta);
    quatFromEulerYXZToRef(sPitch3, sYaw3, sRoll3, this.sSpine2Delta);

    // Head stays locked straight downrange (yaw ~ 0!) & levels out roll/prone lift!
    const headPitch =
      this.wProne * -0.16 +
      this.smoothAimPitch * 0.92 +
      this.recoilKick * 0.03;
    const headRoll = this.smoothLean * -0.14;
    quatFromEulerYXZToRef((sPitch3 + headPitch) * 0.5, sYaw3 * 0.45, (sRoll3 + headRoll) * 0.5, this.sNeckDelta);
    quatFromEulerYXZToRef(headPitch, 0, headRoll, this.sHeadDelta);

    // Apply Spine chain & shoulders onto actual Babylon bone TransformNodes
    this.scratchCurParentWorld.copyFrom(this.scratchHipsWorld);
    this.applyOpDeltaBone('Spine', this.sSpineDelta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyOpDeltaBone('Spine1', this.sSpine1Delta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyOpDeltaBone('Spine2', this.sSpine2Delta, this.scratchCurParentWorld, this.scratchSpine2World);

    this.scratchCurParentWorld.copyFrom(this.scratchSpine2World);
    this.applyOpDeltaBone('Neck', this.sNeckDelta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyOpDeltaBone('Head', this.sHeadDelta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    // Clavicle protraction: LeftShoulder leads forward toward handguard; RightShoulder seats buttstock cleanly!
    quatFromEulerYXZToRef(0.06, -0.28, 0.04, this.sTmpQ1);
    this.sSpine2Delta.multiplyToRef(this.sTmpQ1, this.sShLDelta);
    quatFromEulerYXZToRef(0.04, 0.08, -0.04, this.sTmpQ2);
    this.sSpine2Delta.multiplyToRef(this.sTmpQ2, this.sShRDelta);

    this.applyOpDeltaBone('LeftShoulder', this.sShLDelta, this.scratchSpine2World, this.sTmpQ1);
    const leftShWorldQ = this.sTmpQ1;
    this.applyOpDeltaBone('RightShoulder', this.sShRDelta, this.scratchSpine2World, this.sTmpQ2);
    const rightShWorldQ = this.sTmpQ2;

    // Read TRUE posed Spine2, LeftArm, and RightArm positions directly from Babylon's scene graph in operator-local space!
    // This eliminates ANY manual-FK vs rendered-skeleton drift across crouch, lean-left, lean-right, prone, and slide!
    this.root.computeWorldMatrix(true);
    this.root.getWorldMatrix().invertToRef(this.sRootInvMat);
    const hipsNode = this.ragBones.get('Hips')?.node;
    if (hipsNode && !hipsNode.isDisposed()) hipsNode.computeWorldMatrix(true);
    this.ragBones.get('Spine')?.node.computeWorldMatrix(true);
    this.ragBones.get('Spine1')?.node.computeWorldMatrix(true);
    const gotSpine2 = this.readPosedBoneLocalPosToRef('Spine2', this.sSpine2Pos);
    this.ragBones.get('LeftShoulder')?.node.computeWorldMatrix(true);
    const gotLeftArm = this.readPosedBoneLocalPosToRef('LeftArm', this.sLeftArmPos);
    this.ragBones.get('RightShoulder')?.node.computeWorldMatrix(true);
    const gotRightArm = this.readPosedBoneLocalPosToRef('RightArm', this.sRightArmPos);

    if (!gotSpine2 || !gotLeftArm || !gotRightArm) {
      // Fallback FK only if skeleton nodes are absent in NullEngine tests
      rotateVecByQuatToRef(this.offSpine, this.sHipsDelta, this.sTmpV1);
      this.sHipsPos.addToRef(this.sTmpV1, this.sSpinePos);
      rotateVecByQuatToRef(this.offSpine1, this.sSpineDelta, this.sTmpV1);
      this.sSpinePos.addToRef(this.sTmpV1, this.sSpine1Pos);
      rotateVecByQuatToRef(this.offSpine2, this.sSpine1Delta, this.sTmpV1);
      this.sSpine1Pos.addToRef(this.sTmpV1, this.sSpine2Pos);
      rotateVecByQuatToRef(this.offLeftShoulder, this.sSpine2Delta, this.sTmpV1);
      this.sSpine2Pos.addToRef(this.sTmpV1, this.sLeftShoulderPos);
      rotateVecByQuatToRef(this.offLeftArm, this.sShLDelta, this.sTmpV1);
      this.sLeftShoulderPos.addToRef(this.sTmpV1, this.sLeftArmPos);
      rotateVecByQuatToRef(this.offRightShoulder, this.sSpine2Delta, this.sTmpV1);
      this.sSpine2Pos.addToRef(this.sTmpV1, this.sRightShoulderPos);
      rotateVecByQuatToRef(this.offRightArm, this.sShRDelta, this.sTmpV1);
      this.sRightShoulderPos.addToRef(this.sTmpV1, this.sRightArmPos);
    }

    // -------------------------------------------------------------------------
    // 4. WEAPON HOLD TRANSFORM + EXACT 3-PASS PALM-CENTER 2-BONE ARM IK!
    // -------------------------------------------------------------------------
    const sprintPumpX = sL * 0.026 * this.wSprint;
    const sprintPumpY = Math.abs(cL) * 0.020 * this.wSprint;
    const walkBobY = Math.sin(this.gaitPhase * 2) * (this.wWalk * 0.009 + this.wRun * 0.015);
    const aimPitch = this.smoothAimPitch * (1 - this.wSprint * 0.7);
    const recoilZ = this.recoilKick * 0.042;
    const recoilPitch = this.recoilKick * 0.10;
    let rightPalmOffset = 0.062;
    let leftPalmOffset = 0.062;

    if (this.weaponHoldStyle === 'melee') {
      this.localWeaponScale = TacticalOperatorRig.WEAPON_3P_MELEE_SCALE;
      const swingSin = Math.sin(this.meleeSwingPhase * Math.PI);
      const swingYaw = -0.35 + swingSin * 1.45;
      const swingPitch = -0.20 - swingSin * 0.55;
      const swingRoll = 0.25 + swingSin * 0.85;
      quatFromEulerYXZToRef(swingPitch, swingYaw, swingRoll, this.localWeaponQuat);

      // Right hand holds knife dynamically forward-right of chest, sweeping across on slash!
      this.localWeaponPos.set(
        this.sRightArmPos.x - 0.04 - swingSin * 0.24 + sprintPumpX,
        this.sRightArmPos.y - 0.12 + walkBobY + swingSin * 0.06,
        this.sRightArmPos.z - 0.27 - swingSin * 0.08,
      );
      this.sRightGripTarget.copyFrom(this.localWeaponPos);
      // Left hand held up in athletic close-quarters guard / sprint pump
      this.sLeftGripTarget.set(
        this.sLeftArmPos.x + 0.06 - sprintPumpX,
        this.sLeftArmPos.y - 0.11 + (this.wSprint > 0.2 ? -sL * 0.08 : 0.02),
        this.sLeftArmPos.z - 0.22 + (this.wSprint > 0.2 ? sL * 0.09 : 0),
      );
      this.sMuzzleLocal.set(0, 0, -0.18);
      rightPalmOffset = 0.045;
      leftPalmOffset = 0.0;
    } else if (this.weaponHoldStyle === 'pistol') {
      this.localWeaponScale = TacticalOperatorRig.WEAPON_3P_PISTOL_SCALE;
      const wPitch = aimPitch + recoilPitch - this.wSprint * 0.42;
      const wYaw = -this.wSprint * 0.35;
      const wRoll = this.wSlide * -0.45 + this.smoothLean * -0.18;
      quatFromEulerYXZToRef(wPitch, wYaw, wRoll, this.localWeaponQuat);

      // Centered extended two-handed weaver/isosceles pistol hold!
      const chestCenterX = (this.sLeftArmPos.x + this.sRightArmPos.x) * 0.5;
      const chestCenterY = (this.sLeftArmPos.y + this.sRightArmPos.y) * 0.5;
      const chestCenterZ = (this.sLeftArmPos.z + this.sRightArmPos.z) * 0.5;
      this.localWeaponPos.set(
        chestCenterX + 0.032 + sprintPumpX,
        chestCenterY - 0.015 - this.wSprint * 0.10 + walkBobY + this.wAds * 0.035,
        chestCenterZ - 0.31 + this.wSprint * 0.06 + recoilZ,
      );

      // Measured p226_tac.glb pistol grip sockets (`right_hand_grip` & `left_hand_grip`)
      this.sTmpV1.set(0.004 * this.localWeaponScale, -0.047 * this.localWeaponScale, 0.011 * this.localWeaponScale);
      rotateVecByQuatToRef(this.sTmpV1, this.localWeaponQuat, this.sTmpV2);
      this.localWeaponPos.addToRef(this.sTmpV2, this.sRightGripTarget);

      this.sTmpV1.set(-0.012 * this.localWeaponScale, -0.045 * this.localWeaponScale, 0.003 * this.localWeaponScale);
      rotateVecByQuatToRef(this.sTmpV1, this.localWeaponQuat, this.sTmpV2);
      this.localWeaponPos.addToRef(this.sTmpV2, this.sLeftGripTarget);
      this.sMuzzleLocal.set(0, 0.026, -0.172);
    } else {
      // RIFLE (M4-CQB / AR / DMR / Sniper / LMG / Shotgun) & SMG (MP5-K / Vector / MP7):
      // Realistic 1:1 metric scale + forward shoulder-pocket mount so buttstock clears right bicep AND chest vest cleanly!
      const isSmg = this.weaponHoldStyle === 'smg';
      this.localWeaponScale = isSmg
        ? TacticalOperatorRig.WEAPON_3P_SMG_SCALE
        : TacticalOperatorRig.WEAPON_3P_RIFLE_SCALE;
      const wPitch = aimPitch + recoilPitch + this.wSprint * -0.08;
      const yawBase = isSmg ? 0.28 : 0.30;
      const wYaw = yawBase * (1 - this.wAds * 0.22) + this.wSprint * 0.34;
      const wRoll = this.wSlide * -0.42 + this.wSprint * -0.14 + this.smoothLean * -0.22;
      quatFromEulerYXZToRef(wPitch, wYaw, wRoll, this.localWeaponQuat);

      const adsLiftY = this.wAds * 0.020;
      const sprintShiftX = this.wSprint * -0.025 + sprintPumpX;
      const sprintShiftY = this.wSprint * -0.035 + sprintPumpY;
      const baseOffY = isSmg ? 0.046 : 0.030;
      const baseOffZ = isSmg ? -0.295 : -0.325;
      this.localWeaponPos.set(
        this.sSpine2Pos.x + 0.095 + sprintShiftX,
        this.sSpine2Pos.y + baseOffY + adsLiftY + sprintShiftY + walkBobY,
        this.sSpine2Pos.z + baseOffZ + this.wSprint * 0.020 + recoilZ,
      );

      // EXACT measured GLB pistol-grip centers (`mp5_k`: [0,-0.118,+0.004], `m4_cqb`: [0,-0.068,+0.064])
      // + exact unscaled vertical-pistol-grip wrist offset (+0.044, +0.024, +0.104) so RightHand's closed curled
      // fingers wrap squarely around the right/front/left faces of the angled pistol grip and thumb wraps forward!
      if (isSmg) {
        this.sTmpV1.set(
          0.044,
          -0.118 * this.localWeaponScale + 0.024,
          0.004 * this.localWeaponScale + 0.104,
        );
      } else {
        this.sTmpV1.set(
          0.044,
          -0.068 * this.localWeaponScale + 0.024,
          0.064 * this.localWeaponScale + 0.104,
        );
      }
      rotateVecByQuatToRef(this.sTmpV1, this.localWeaponQuat, this.sTmpV2);
      this.localWeaponPos.addToRef(this.sTmpV2, this.sRightGripTarget);
      rightPalmOffset = 0.0; // sRightGripTarget is already the exact wrist coordinate for vertical pistol-grip orientation!

      if (isSmg) {
        this.sTmpV1.set(-0.004 * this.localWeaponScale, -0.054 * this.localWeaponScale, -0.195 * this.localWeaponScale);
      } else {
        this.sTmpV1.set(-0.004 * this.localWeaponScale, -0.038 * this.localWeaponScale, -0.185 * this.localWeaponScale);
      }
      rotateVecByQuatToRef(this.sTmpV1, this.localWeaponQuat, this.sTmpV2);
      this.localWeaponPos.addToRef(this.sTmpV2, this.sLeftGripTarget);

      // Exact measured GLB barrel tip muzzle_socket so 3P flashes & tracers fire squarely from the muzzle!
      if (isSmg) {
        this.sMuzzleLocal.set(0, 0.010, -0.388);
      } else {
        this.sMuzzleLocal.set(0, 0.024, -0.488);
      }
    }

    this.sActualRightGrip.copyFrom(this.sRightGripTarget);
    this.sActualLeftGrip.copyFrom(this.sLeftGripTarget);

    // Orient RightHand explicitly to weapon-space vertical pistol-grip pronation on firearms (zero supinated palm-up grip!)
    let rightHandOverrideQ: Quaternion | undefined;
    if (this.weaponHoldStyle !== 'melee') {
      this.localWeaponQuat.multiplyToRef(
        TacticalOperatorRig.RIGHT_HAND_PISTOL_GRIP_Q,
        this.sRightHandGripQ,
      );
      this.sRightHandGripQ.normalize();
      rightHandOverrideQ = this.sRightHandGripQ;
    }

    // Solve BOTH arms cleanly via 3-pass palm-center analytic 2-bone IK!
    this.sPoleRight.set(0.84, -0.50, 0.16).normalize();
    this.sPoleLeft.set(-0.74, -0.62, 0.22).normalize();
    this.solveTwoBonePalmIK(
      'RightArm',
      'RightForeArm',
      'RightHand',
      rightShWorldQ,
      this.sRightArmPos,
      this.sRightGripTarget,
      this.sPoleRight,
      this.rightUpperLen,
      this.rightForeLen,
      this.rightUpperRestDir,
      this.rightForeRestDir,
      rightPalmOffset,
      rightHandOverrideQ,
    );
    this.solveTwoBonePalmIK(
      'LeftArm',
      'LeftForeArm',
      'LeftHand',
      leftShWorldQ,
      this.sLeftArmPos,
      this.sLeftGripTarget,
      this.sPoleLeft,
      this.leftUpperLen,
      this.leftForeLen,
      this.leftUpperRestDir,
      this.leftForeRestDir,
      leftPalmOffset,
    );

    this.weaponPoseValid = true;
  }

  /** Attaches an external weapon container (e.g. Paper-Doll HUD weaponHolder) directly under `this.root` for zero-lag atomic sync. */
  public attachExternalWeaponHolder(holder: TransformNode | null): void {
    this.externalWeaponHolder = holder;
    if (holder && !holder.isDisposed()) {
      holder.parent = this.root;
      if (!holder.rotationQuaternion) {
        holder.rotationQuaternion = Quaternion.Identity();
      }
      this.syncManagedWeaponHolder();
    }
  }

  /** Forces an immediate skeleton + IK + weapon-holder update (used by Paper-Doll HUD right after stance/lean updates). */
  public forceStepPoseNow(dt: number): void {
    if (!this.visible || (this.ragdollMode && !this.ragdollSuspendedForKillcam)) return;
    this.stepProceduralSkeletonAndWeaponIK(Math.min(0.05, Math.max(0.001, dt)));
    this.syncManagedWeaponHolder();
  }

  private applyLocalWeaponTransform(target: TransformNode | null): void {
    if (!target || target.isDisposed() || !this.weaponPoseValid) return;
    target.position.copyFrom(this.localWeaponPos);
    if (target.rotationQuaternion) {
      target.rotationQuaternion.copyFrom(this.localWeaponQuat);
    } else {
      target.rotationQuaternion = this.localWeaponQuat.clone();
    }
    target.scaling.set(this.localWeaponScale, this.localWeaponScale, this.localWeaponScale);
  }

  private syncManagedWeaponHolder(): void {
    this.applyLocalWeaponTransform(this.weaponHolder);
    this.applyLocalWeaponTransform(this.externalWeaponHolder);
  }

  /** Returns exact posed palm-to-grip error diagnostics in operator-local meters for automated regression audits. */
  public getWeaponGripDiagnostics(): {
    state: OperatorAnimState;
    holdStyle: WeaponHoldStyle;
    spine2: [number, number, number];
    weaponPos: [number, number, number];
    rightHand: [number, number, number];
    leftHand: [number, number, number];
    rightGrip: [number, number, number];
    leftGrip: [number, number, number];
    rightHandToGripM: number;
    leftHandToGripM: number;
  } {
    this.root.computeWorldMatrix(true);
    this.root.getWorldMatrix().invertToRef(this.sRootInvMat);
    const rh = new Vector3();
    const lh = new Vector3();
    const rNodes = ['Hips', 'Spine', 'Spine1', 'Spine2', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand'];
    for (const n of rNodes) this.ragBones.get(n)?.node.computeWorldMatrix(true);
    const lNodes = ['LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand'];
    for (const n of lNodes) this.ragBones.get(n)?.node.computeWorldMatrix(true);
    this.readPosedBoneLocalPosToRef('RightHand', rh);
    this.readPosedBoneLocalPosToRef('LeftHand', lh);
    const round3 = (v: Vector3): [number, number, number] => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
    return {
      state: this.activeState,
      holdStyle: this.weaponHoldStyle,
      spine2: round3(this.sSpine2Pos),
      weaponPos: round3(this.localWeaponPos),
      rightHand: round3(rh),
      leftHand: round3(lh),
      rightGrip: round3(this.sActualRightGrip),
      leftGrip: round3(this.sActualLeftGrip),
      rightHandToGripM: +Vector3.Distance(rh, this.sActualRightGrip).toFixed(3),
      leftHandToGripM: +Vector3.Distance(lh, this.sActualLeftGrip).toFixed(3),
    };
  }

  /** Writes this operator's held 3P firearm world transform for Thin-Instanced 5v5 weapon batching & Paper-Doll HUD (zero GC). */
  public computeWeaponWorldMatrixToRef(outMat: Matrix): boolean {
    if (!this.visible || (this.ragdollMode && !this.ragdollSuspendedForKillcam) || !this.weaponPoseValid) {
      return false;
    }
    this.root.computeWorldMatrix(true);
    this.sExtScale.set(this.localWeaponScale, this.localWeaponScale, this.localWeaponScale);
    Matrix.ComposeToRef(this.sExtScale, this.localWeaponQuat, this.localWeaponPos, this.sExtLocalMat);
    this.sExtLocalMat.multiplyToRef(this.root.getWorldMatrix(), outMat);
    return true;
  }

  /** Writes the EXACT 3D world position of the held firearm's barrel muzzle tip (so NPCs shoot from their gun barrel, NEVER their face!). */
  public getMuzzleWorldPositionToRef(out: Vector3): boolean {
    if (!this.computeWeaponWorldMatrixToRef(this.scratchMat)) return false;
    Vector3.TransformCoordinatesToRef(this.sMuzzleLocal, this.scratchMat, out);
    return true;
  }

  /** Writes the unit world forward vector of the held firearm's barrel (-Z in weapon local space). */
  public getWeaponBarrelForwardToRef(out: Vector3): boolean {
    if (!this.computeWeaponWorldMatrixToRef(this.scratchMat)) return false;
    this.sWeaponFwd.set(0, 0, -1);
    Vector3.TransformNormalToRef(this.sWeaponFwd, this.scratchMat, out);
    out.normalize();
    return true;
  }

  public getAllShadowMeshes(): AbstractMesh[] {
    return this.meshes.filter((m) => m.isEnabled() && m.isVisible && m.getTotalVertices() > 0);
  }

  private static animSourceContainer: AssetContainer | null = null;
  private static animSourceHostRoot: TransformNode | null = null;

  /**
   * Loads `operators/tactical_anims.glb` once per scene and materializes its hidden
   * source transform hierarchy so `AnimatorAvatar.retargetAnimationGroup` can retarget
   * every clip onto any operator rig in < 1ms.
   */
  public static async initSharedAnimationLibrary(
    scene: Scene,
    registry: TacticalAssetRegistry,
  ): Promise<boolean> {
    if (TacticalOperatorRig.animSourceContainer) return true;
    const container = await registry.loadContainer('operators/tactical_anims.glb');
    if (!container) return false;

    const host = new TransformNode('shared_tactical_anim_source_root', scene);
    host.setEnabled(false);
    const inst = container.instantiateModelsToScene((n) => n, false, { doNotInstantiate: false });
    for (const rn of inst.rootNodes) {
      rn.parent = host;
    }
    for (const ag of inst.animationGroups) {
      ag.stop();
    }

    TacticalOperatorRig.animSourceContainer = {
      ...container,
      animationGroups: inst.animationGroups,
    } as AssetContainer;
    TacticalOperatorRig.animSourceHostRoot = host;
    return inst.animationGroups.length > 0;
  }

  public static resetSharedAnimationLibrary(): void {
    TacticalOperatorRig.animSourceHostRoot?.dispose();
    TacticalOperatorRig.animSourceHostRoot = null;
    TacticalOperatorRig.animSourceContainer = null;
  }

  private retargetAllClips(animContainer: AssetContainer): void {
    if (!this.avatar) return;
    const mapNodeNames = new Map<string, string>();
    const prefix = `op_${this.id}__`;
    for (const skel of this.avatar.skeletons) {
      for (const bone of skel.bones) {
        const tn = bone.getTransformNode();
        const linkedName = tn ? tn.name : bone.name;
        const canonical = linkedName.startsWith(prefix)
          ? linkedName.slice(prefix.length)
          : bone.name.startsWith(prefix)
            ? bone.name.slice(prefix.length)
            : bone.name;
        mapNodeNames.set(canonical, linkedName);
      }
    }

    for (const [stateKey, clipName] of Object.entries(STATE_TO_BASE_CLIP)) {
      const srcGroup = animContainer.animationGroups.find(
        (ag) => ag.name === clipName || ag.name.endsWith(clipName),
      );
      if (!srcGroup) continue;
      const retargeted = this.avatar.retargetAnimationGroup(srcGroup, {
        animationGroupName: `${this.id}_${clipName}`,
        fixAnimations: true,
        checkHierarchy: false,
        retargetAnimationKeys: true,
        fixRootPosition: false,
        fixGroundReference: false,
        rootNodeName: 'Hips',
        mapNodeNames,
      });
      retargeted.stop();
      this.retargetedGroups.set(stateKey, retargeted);
    }

    const downedSrc = animContainer.animationGroups.find(
      (ag) => ag.name === 'Tactical_Downed' || ag.name.endsWith('Tactical_Downed'),
    );
    if (downedSrc) {
      const retargetedDowned = this.avatar.retargetAnimationGroup(downedSrc, {
        animationGroupName: `${this.id}_Tactical_Downed`,
        fixAnimations: true,
        checkHierarchy: false,
        retargetAnimationKeys: true,
        fixRootPosition: false,
        fixGroundReference: false,
        rootNodeName: 'Hips',
        mapNodeNames,
      });
      retargetedDowned.stop();
      this.downedGroup = retargetedDowned;
    }
  }

  public isInRagdollMode(): boolean {
    return this.ragdollMode;
  }

  private stopAllAnimGroups(): void {
    for (const ag of this.retargetedGroups.values()) {
      ag.stop();
    }
    if (this.downedGroup) {
      this.downedGroup.stop();
    }
  }

  private restoreRestBones(): void {
    for (const [name, b] of this.ragBones) {
      if (b.node.isDisposed()) continue;
      if (b.node.rotationQuaternion) {
        b.node.rotationQuaternion.copyFrom(b.restLocalQuat);
      } else {
        b.node.rotationQuaternion = b.restLocalQuat.clone();
      }
      if (name === 'Hips' && this.hasHipsRestLocalPos) {
        b.node.position.copyFrom(this.hipsRestLocalPos);
      }
    }
  }

  private applyRagdollBone(
    name: string,
    havokDeltaWorldQuat: Quaternion,
    parentWorldQuat: Quaternion,
    outTargetWorld: Quaternion,
  ): void {
    const binding = this.ragBones.get(name);
    if (!binding || binding.node.isDisposed()) {
      outTargetWorld.copyFrom(parentWorldQuat);
      return;
    }
    havokDeltaWorldQuat.multiplyToRef(binding.restWorldQuat, outTargetWorld);
    outTargetWorld.normalize();
    parentWorldQuat.conjugateToRef(this.scratchParentInv);
    if (!binding.node.rotationQuaternion) {
      binding.node.rotationQuaternion = new Quaternion();
    }
    this.scratchParentInv.multiplyToRef(outTargetWorld, binding.node.rotationQuaternion);
    binding.node.rotationQuaternion.normalize();
  }

  /**
   * Transitions this real textured Sketchfab operator rig into live articulated Havok ragdoll mode:
   * detaches `root` into world space, stops all locomotion driving, hides the held 3P firearm,
   * and lets the 11 Havok 6DoF rigid bodies drive all 16 major skeleton joints freely!
   */
  public enterRagdollVisualMode(onExternalExit?: () => void): void {
    if (this.ragdollMode && this.ragdollUnbindCallback && this.ragdollUnbindCallback !== onExternalExit) {
      const prevCb = this.ragdollUnbindCallback;
      this.ragdollUnbindCallback = null;
      prevCb();
    }
    if (!this.ragdollMode) {
      this.preRagdollParent = (this.root.parent as TransformNode | null) ?? null;
      this.preRagdollPos.copyFrom(this.root.position);
      this.preRagdollRotY = this.root.rotation.y;
    }
    this.ragdollUnbindCallback = onExternalExit ?? null;
    this.ragdollMode = true;
    this.ragdollSuspendedForKillcam = false;
    this.visible = true;

    this.root.parent = null;
    this.root.setEnabled(true);
    for (const m of this.meshes) {
      m.setEnabled(true);
    }
    for (const wm of this.weaponMeshes) {
      wm.setEnabled(false);
    }
    this.stopAllAnimGroups();
    this.restoreRestBones();
  }

  /** Drives ALL 16 major joints of this textured Sketchfab operator skeleton from 11 Havok rigid bodies. */
  public syncFromArticulatedRagdoll(pose: ArticulatedRagdollPose): void {
    if (!this.ragdollMode || this.ragdollSuspendedForKillcam || this.root.isDisposed()) return;
    if (this.ragBones.size < 6) {
      this.syncFromRagdollPelvis(pose.pelvisPos, pose.pelvis);
      return;
    }

    if (this.root.rotationQuaternion) {
      this.root.rotationQuaternion.set(0, 0, 0, 1);
    } else {
      this.root.rotationQuaternion = Quaternion.Identity();
    }
    this.root.position.set(
      pose.pelvisPos.x - this.hipsRestWorldPos.x,
      pose.pelvisPos.y - this.hipsRestWorldPos.y,
      pose.pelvisPos.z - this.hipsRestWorldPos.z,
    );

    const hipsBinding = this.ragBones.get('Hips');
    if (hipsBinding && this.hasHipsRestLocalPos) {
      hipsBinding.node.position.copyFrom(this.hipsRestLocalPos);
    }

    this.applyRagdollBone('Hips', pose.pelvis, this.rootJointRestWorldQuat, this.scratchHipsWorld);

    this.scratchCurParentWorld.copyFrom(this.scratchHipsWorld);
    Quaternion.SlerpToRef(pose.pelvis, pose.torso, 0.35, this.scratchBoneDelta);
    this.applyRagdollBone('Spine', this.scratchBoneDelta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);

    Quaternion.SlerpToRef(pose.pelvis, pose.torso, 0.70, this.scratchBoneDelta);
    this.applyRagdollBone('Spine1', this.scratchBoneDelta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);

    this.applyRagdollBone('Spine2', pose.torso, this.scratchCurParentWorld, this.scratchSpine2World);

    this.scratchCurParentWorld.copyFrom(this.scratchSpine2World);
    Quaternion.SlerpToRef(pose.torso, pose.head, 0.45, this.scratchBoneDelta);
    this.applyRagdollBone('Neck', this.scratchBoneDelta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('Head', pose.head, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    this.scratchCurParentWorld.copyFrom(this.scratchSpine2World);
    Quaternion.SlerpToRef(pose.torso, pose.armL, 0.30, this.scratchBoneDelta);
    this.applyRagdollBone('LeftShoulder', this.scratchBoneDelta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('LeftArm', pose.armL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('LeftForeArm', pose.forearmL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    this.scratchCurParentWorld.copyFrom(this.scratchSpine2World);
    Quaternion.SlerpToRef(pose.torso, pose.armR, 0.30, this.scratchBoneDelta);
    this.applyRagdollBone('RightShoulder', this.scratchBoneDelta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('RightArm', pose.armR, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('RightForeArm', pose.forearmR, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    this.scratchCurParentWorld.copyFrom(this.scratchHipsWorld);
    this.applyRagdollBone('LeftUpLeg', pose.thighL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('LeftLeg', pose.shinL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    this.scratchCurParentWorld.copyFrom(this.scratchHipsWorld);
    this.applyRagdollBone('RightUpLeg', pose.thighR, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('RightLeg', pose.shinR, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    this.root.computeWorldMatrix(true);
  }

  /** Fallback pelvis-only ragdoll sync used only if skeleton bone nodes are unavailable. */
  public syncFromRagdollPelvis(pelvisPos: Vector3, pelvisQuat: Quaternion): void {
    if (!this.ragdollMode || this.ragdollSuspendedForKillcam || this.root.isDisposed()) return;
    Matrix.FromQuaternionToRef(pelvisQuat, this.scratchRagMat);
    Vector3.TransformNormalToRef(this.scratchRagHipLocal, this.scratchRagMat, this.scratchRagHipRotated);
    this.root.position.set(
      pelvisPos.x - this.scratchRagHipRotated.x,
      pelvisPos.y - this.scratchRagHipRotated.y,
      pelvisPos.z - this.scratchRagHipRotated.z,
    );
    if (this.root.rotationQuaternion) {
      this.root.rotationQuaternion.copyFrom(pelvisQuat);
    } else {
      this.root.rotationQuaternion = pelvisQuat.clone();
    }
    this.root.computeWorldMatrix(true);
  }

  /** Toggles between standing ADS pose (pre-impact killcam) and collapsed ragdoll pose (post-impact). */
  public setRagdollKillcamPose(showAliveStandingPose: boolean): void {
    if (!this.ragdollMode || this.root.isDisposed()) return;
    if (showAliveStandingPose) {
      this.ragdollSuspendedForKillcam = true;
      this.restoreRestBones();
      if (this.preRagdollParent && !this.preRagdollParent.isDisposed()) {
        this.root.parent = this.preRagdollParent;
      }
      this.root.rotationQuaternion = null;
      this.root.position.copyFrom(this.preRagdollPos);
      this.root.rotation.set(0, this.preRagdollRotY, 0);
      this.root.computeWorldMatrix(true);
      for (const m of this.meshes) m.setEnabled(true);
      for (const wm of this.weaponMeshes) wm.setEnabled(true);
      this.playState('ads', true);
      this.stepProceduralSkeletonAndWeaponIK(0.016);
      this.syncManagedWeaponHolder();
    } else {
      this.ragdollSuspendedForKillcam = false;
      this.root.parent = null;
      for (const m of this.meshes) m.setEnabled(true);
      for (const wm of this.weaponMeshes) wm.setEnabled(false);
      this.stopAllAnimGroups();
      this.restoreRestBones();
    }
  }

  /** Restores this operator rig cleanly back onto its owning bot/dummy/peer TransformNode. */
  public exitRagdollVisualMode(restoreVisible = false): void {
    if (!this.ragdollMode) return;
    const cb = this.ragdollUnbindCallback;
    this.ragdollUnbindCallback = null;
    this.ragdollMode = false;
    this.ragdollSuspendedForKillcam = false;

    this.stopAllAnimGroups();
    this.restoreRestBones();

    if (!this.root.isDisposed()) {
      if (this.preRagdollParent && !this.preRagdollParent.isDisposed()) {
        this.root.parent = this.preRagdollParent;
      } else {
        this.root.parent = null;
      }
      this.root.rotationQuaternion = null;
      this.root.position.copyFrom(this.preRagdollPos);
      this.root.rotation.set(0, this.preRagdollRotY, 0);
      this.root.computeWorldMatrix(true);
    }

    cb?.();

    this.visible = !restoreVisible;
    this.setVisible(restoreVisible);
    if (restoreVisible) {
      this.stepProceduralSkeletonAndWeaponIK(0.016);
      this.syncManagedWeaponHolder();
    }
  }

  public playState(state: OperatorAnimState, _loop = true): void {
    if (this.ragdollMode && !this.ragdollSuspendedForKillcam) return;
    this.activeState = state;
  }

  public getActiveState(): OperatorAnimState {
    return this.activeState;
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setVisible(visible: boolean): void {
    if (this.ragdollMode) {
      if (!visible) return;
      this.menuHidden = false;
      this.exitRagdollVisualMode(true);
      return;
    }
    if (this.visible === visible && !this.menuHidden) return;
    this.visible = visible;
    this.menuHidden = false;
    for (const m of this.meshes) {
      m.setEnabled(visible);
    }
    for (const wm of this.weaponMeshes) {
      wm.setEnabled(visible);
    }
    if (visible) {
      this.stepProceduralSkeletonAndWeaponIK(0.016);
      this.syncManagedWeaponHolder();
    }
  }

  /** Force-hides or restores rig meshes even while in articulated ragdoll mode (e.g. behind full-screen Main Menu). */
  public setMenuHidden(hidden: boolean): void {
    if (this.menuHidden === hidden) return;
    this.menuHidden = hidden;
    const show = !hidden && (this.ragdollMode || this.visible);
    for (const m of this.meshes) {
      m.setEnabled(show);
    }
    for (const wm of this.weaponMeshes) {
      wm.setEnabled(show && !this.ragdollMode);
    }
  }

  /** Cleanly attaches or detaches this rig for bot pooling without destroying skeletons or meshes. */
  public reparentTo(parent: TransformNode | null): void {
    if (this.root.isDisposed()) return;
    if (this.ragdollMode) {
      this.exitRagdollVisualMode(false);
    }
    this.preRagdollParent = parent;
    this.root.parent = parent;
    this.root.rotationQuaternion = null;
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.scaling.set(1, 1, 1);
    this.recoilKick = 0;
    this.landSquash = 0;
    this.wasJumpState = false;
    this.targetSpeedMps = 0;
    this.targetAimPitchRad = 0;
    this.targetLeanAmount = 0;
    this.meleeSwingPhase = 0;
    this.smoothLean = 0;
    this.smoothAimPitch = 0;
    this.wWalk = 0;
    this.wRun = 0;
    this.wSprint = 0;
    this.wCrouch = 0;
    this.wJump = 0;
    this.wSlide = 0;
    this.wProne = 0;
    this.wAds = 0;
    this.root.computeWorldMatrix(true);
  }

  public getHeadWorldPosition(fallback: Vector3): Vector3 {
    const bone = this.avatar?.findBoneByName('Head') ?? this.avatar?.findBoneByTransformNode(`op_${this.id}__Head`);
    const tn = bone?.getTransformNode();
    if (tn) {
      return tn.getAbsolutePosition();
    }
    return fallback;
  }

  public getTelemetry(): OperatorRigTelemetry {
    return {
      id: this.id,
      team: this.team,
      usesAnimatorAvatar: this.avatar !== null && this.retargetedGroups.size > 0,
      boneCount: this.skeleton ? this.skeleton.bones.length : 0,
      retargetedClips: Array.from(this.retargetedGroups.values()).map((g) => g.name),
      activeClip: `${this.id}_${this.activeState}`,
      meshCount: this.meshes.length + this.weaponMeshes.length,
      hasHeldWeapon: this.weaponMeshes.length > 0 || this.weaponPoseValid,
    };
  }

  public dispose(): void {
    this.exitRagdollVisualMode(false);
    if (this.weaponSyncObserver) {
      this.scene.onBeforeRenderObservable.remove(this.weaponSyncObserver);
    }
    if (this.downedGroup) {
      this.downedGroup.stop();
      this.downedGroup.dispose();
      this.downedGroup = null;
    }
    for (const ag of this.retargetedGroups.values()) {
      ag.stop();
      ag.dispose();
    }
    this.retargetedGroups.clear();
    this.avatar?.dispose();
    this.weaponInstantiated?.dispose();
    this.weaponHolder?.dispose();
    this.instantiated?.dispose();
    this.root.dispose();
  }
}
