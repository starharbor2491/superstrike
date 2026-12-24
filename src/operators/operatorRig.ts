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
  | 'sprint'
  | 'crouch'
  | 'ads'
  | 'lean_left'
  | 'lean_right';

const STATE_TO_CLIP: Record<OperatorAnimState, string> = {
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

interface RagdollBoneBinding {
  node: TransformNode;
  restWorldQuat: Quaternion;
  restLocalQuat: Quaternion;
}

/**
 * Third-person rigged tactical operator driven by Babylon.js 9 `AnimatorAvatar`
 * Animation Retargeting (`retargetAnimationGroup`) from the unified `tactical_anims.glb`
 * skeletal library onto normalized 1.80m CC-BY Sketchfab S.W.A.T. / FSB operator rigs,
 * armed with a real edited Sketchfab 3P rifle aligned cleanly between RightHand & LeftHand,
 * with real articulated Havok skeletal ragdoll driving on elimination.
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
  private readonly rightHandNode: TransformNode | null = null;
  private readonly leftHandNode: TransformNode | null = null;
  private readonly weaponSyncObserver: Observer<Scene> | null = null;
  private readonly retargetedGroups = new Map<OperatorAnimState, AnimationGroup>();
  private downedGroup: AnimationGroup | null = null;
  private activeState: OperatorAnimState = 'idle';
  private activeGroup: AnimationGroup | null = null;
  private prevBlendGroup: AnimationGroup | null = null;
  private blendElapsedSec = 1;
  private static readonly ANIM_BLEND_DURATION_SEC = 0.18;
  private visible = true;
  private ragdollMode = false;
  private ragdollSuspendedForKillcam = false;
  private ragdollUnbindCallback: (() => void) | null = null;
  private preRagdollParent: TransformNode | null = null;
  private readonly preRagdollPos = new Vector3();
  private preRagdollRotY = 0;

  // Articulated skeletal ragdoll bindings (captured at identity standing bind pose!)
  private readonly ragBones = new Map<string, RagdollBoneBinding>();
  private readonly hipsRestWorldPos = new Vector3(0, 0.939, -0.027);
  private readonly hipsRestLocalPos = new Vector3();
  private hasHipsRestLocalPos = false;
  private readonly rootJointRestWorldQuat = Quaternion.Identity();

  // Pre-allocated scratch vectors/matrices/quaternions for zero-GC 3P weapon, blending & articulated ragdoll sync
  private readonly scratchR = new Vector3();
  private readonly scratchL = new Vector3();
  private readonly scratchDir = new Vector3();
  private readonly scratchUp = new Vector3(0, 1, 0);
  private readonly scratchRight = new Vector3();
  private readonly scratchOrthoUp = new Vector3();
  private readonly scratchMat = new Matrix();
  private readonly scratchQuat = new Quaternion();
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

  // Verified right-handed metric 3P carbine socket constants:
  // m4_cqb right_hand_grip sits at local (0, -0.046, +0.033); at 1.18x scale, offsetting by
  // (0, +0.052, -0.046) seats the pistol grip dead-center inside RightHand palm, keeps magazine
  // 9.3cm clear forward of the wrist, and rests the buttstock cleanly at the right shoulder pocket.
  private static readonly WEAPON_3P_SCALE = 1.18;
  private static readonly WEAPON_3P_OFFSET_Y = 0.052;
  private static readonly WEAPON_3P_OFFSET_Z = -0.046;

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
    },
  ) {
    this.scene = scene;
    this.id = opts.id;
    this.team = opts.team;
    // IMPORTANT: Keep root unparented at identity world transform during AnimatorAvatar retargeting
    // so non-zero parent yaw (e.g. Math.PI, +-Math.PI/2) NEVER corrupts bind-pose retarget deltas!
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
          m.isPickable = false; // Hitboxes own precision head/torso/limb raycast picking!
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
            // Clamp matte tactical gear so overhead lights never blow out white plastic hotspots on helmets!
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
                // Readable CTU Cobalt-Navy BDU with subtle cyan shoulder/vest pop
                m.material.albedoColor = new Color3(0.72, 0.86, 1.0);
              }
            } else {
              // Grounded matte charcoal & dark gunmetal NVG housing (zero glowing peach duck-bill!)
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
          }
        }
      }

      // Initialize Babylon.js 9 AnimatorAvatar & capture standing rest bone poses AT IDENTITY WORLD POSE!
      this.root.computeWorldMatrix(true);
      modelRoot.computeWorldMatrix(true);
      this.avatar = new AnimatorAvatar(`avatar_${opts.id}`, modelRoot, false, false);
      this.avatar.showWarnings = false;
      this.captureRagdollRestBones();

      const animLib = TacticalOperatorRig.animSourceContainer;
      if (animLib && this.avatar.skeletons.size > 0) {
        this.retargetAllClips(animLib);
      }

      // NOW parent to opts.parent safely after retargeting bind-pose deltas are locked!
      if (opts.parent) {
        this.root.parent = opts.parent;
      }

      // Resolve RightHand & LeftHand transform nodes for real 3P weapon mounting
      const rBone =
        this.avatar.findBoneByTransformNode(`op_${this.id}__RightHand`) ??
        this.avatar.findBoneByName('RightHand');
      const lBone =
        this.avatar.findBoneByTransformNode(`op_${this.id}__LeftHand`) ??
        this.avatar.findBoneByName('LeftHand');
      this.rightHandNode = rBone?.getTransformNode() ?? null;
      this.leftHandNode = lBone?.getTransformNode() ?? null;

      // Mount a real edited Sketchfab 3P firearm into this operator's hands (unless batched externally via Thin Instances!)
      if (!opts.externalWeaponManaged) {
        const weaponRel = opts.team === 'attacker' ? 'weapons/m4_cqb.glb' : 'weapons/ak_tac.glb';
        const wInst = registry.instantiate(weaponRel, `op3p_wep_${opts.id}`, false);
        if (wInst && wInst.rootNodes.length > 0 && this.rightHandNode && this.leftHandNode) {
          this.weaponInstantiated = wInst;
          this.weaponHolder = new TransformNode(`op3p_weapon_holder_${opts.id}`, scene);
          this.weaponHolder.rotationQuaternion = Quaternion.Identity();
          const wRoot = wInst.rootNodes[0] as TransformNode;
          wRoot.parent = this.weaponHolder;
          // Seat pistol grip squarely inside RightHand palm and tuck stock cleanly into right shoulder pocket
          wRoot.position.set(0.0, TacticalOperatorRig.WEAPON_3P_OFFSET_Y, TacticalOperatorRig.WEAPON_3P_OFFSET_Z);
          wRoot.scaling.set(
            TacticalOperatorRig.WEAPON_3P_SCALE,
            TacticalOperatorRig.WEAPON_3P_SCALE,
            TacticalOperatorRig.WEAPON_3P_SCALE,
          );
          for (const wm of wRoot.getChildMeshes(false)) {
            if (wm.getTotalVertices() > 0) {
              // Keep Receiver & Magazine for full 3P silhouette while hiding tiny 4mm internal FP sub-parts (saves 24+ draw calls!)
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

      this.weaponSyncObserver = scene.onBeforeRenderObservable.add(() => {
        if (this.prevBlendGroup) {
          const dt = Math.min(0.05, Math.max(0.001, scene.getEngine().getDeltaTime() * 0.001));
          this.stepAnimBlend(dt);
        }
        if (this.weaponHolder) {
          this.syncWeaponToHands();
        }
      });
    } else if (opts.parent) {
      this.root.parent = opts.parent;
    }

    this.playState(opts.initialState ?? 'idle', true);
    this.syncWeaponToHands();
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
      'RightShoulder',
      'RightArm',
      'RightForeArm',
      'LeftUpLeg',
      'LeftLeg',
      'RightUpLeg',
      'RightLeg',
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
      this.ragBones.set(name, { node, restWorldQuat, restLocalQuat });
      if (name === 'Hips') {
        this.hipsRestWorldPos.copyFrom(restWorldPos);
        this.hipsRestLocalPos.copyFrom(node.position);
        this.hasHipsRestLocalPos = true;
        const parentNode = node.parent as TransformNode | null;
        if (parentNode && typeof parentNode.computeWorldMatrix === 'function') {
          const pwm = parentNode.computeWorldMatrix(true);
          pwm.decompose(this.scratchDecompScale, this.rootJointRestWorldQuat, restWorldPos);
          this.rootJointRestWorldQuat.normalize();
        }
      }
    }
  }

  private stepAnimBlend(dt: number): void {
    if (!this.prevBlendGroup) return;
    this.blendElapsedSec += dt;
    const t = Math.min(1, this.blendElapsedSec / TacticalOperatorRig.ANIM_BLEND_DURATION_SEC);
    const smooth = t * t * (3 - 2 * t);
    if (this.activeGroup) {
      this.activeGroup.setWeightForAllAnimatables(smooth);
    }
    this.prevBlendGroup.setWeightForAllAnimatables(1 - smooth);
    if (t >= 1) {
      this.prevBlendGroup.stop();
      this.prevBlendGroup.setWeightForAllAnimatables(1);
      this.prevBlendGroup = null;
      if (this.activeGroup) {
        this.activeGroup.setWeightForAllAnimatables(1);
      }
    }
  }

  private computeHandWeaponPose(outPos: Vector3, outQuat: Quaternion): boolean {
    if (!this.visible || (this.ragdollMode && !this.ragdollSuspendedForKillcam) || !this.rightHandNode || !this.leftHandNode) {
      return false;
    }
    this.root.computeWorldMatrix(true);
    this.rightHandNode.computeWorldMatrix(true);
    this.leftHandNode.computeWorldMatrix(true);
    this.scratchR.copyFrom(this.rightHandNode.getAbsolutePosition());
    this.scratchL.copyFrom(this.leftHandNode.getAbsolutePosition());

    // Aim weapon -Z forward axis from RightHand (pistol grip) through LeftHand (handguard)
    this.scratchL.subtractToRef(this.scratchR, this.scratchDir);
    const len = this.scratchDir.length();
    if (len < 0.04) return false;
    this.scratchDir.scaleInPlace(1 / len);

    // Strict tactical shouldered weapon discipline: aim cleanly downrange along operator forward (-Z local)
    // with <= 2 deg natural carry cant so 3P rifles align crisply parallel to the bladed shoulders!
    const rootWorld = this.root.getWorldMatrix();
    const bodyFwdX = -rootWorld.m[8];
    const bodyFwdZ = -rootWorld.m[10];
    const bodyHorizLen = Math.hypot(bodyFwdX, bodyFwdZ);
    if (bodyHorizLen > 1e-4) {
      const bfX = bodyFwdX / bodyHorizLen;
      const bfZ = bodyFwdZ / bodyHorizLen;
      const dotFwd = this.scratchDir.x * bfX + this.scratchDir.z * bfZ;
      if (dotFwd < 0.999) {
        const handLatX = this.scratchDir.x - bfX * dotFwd;
        const handLatZ = this.scratchDir.z - bfZ * dotFwd;
        const latLen = Math.hypot(handLatX, handLatZ);
        if (latLen > 1e-4) {
          const maxLat = 0.035;
          const latScale = Math.min(latLen, maxLat) / latLen;
          this.scratchDir.x = bfX * 0.999 + handLatX * latScale;
          this.scratchDir.z = bfZ * 0.999 + handLatZ * latScale;
        } else {
          this.scratchDir.x = bfX;
          this.scratchDir.z = bfZ;
        }
      }
    }

    // Level tactical pitch clamp (-1.5 deg to +1.5 deg) so 3P rifles aim crisply downrange
    this.scratchDir.y = Math.max(-0.025, Math.min(0.025, this.scratchDir.y));
    this.scratchDir.normalize();

    const negFwdX = -this.scratchDir.x;
    const negFwdY = -this.scratchDir.y;
    const negFwdZ = -this.scratchDir.z;
    this.scratchRight.set(
      this.scratchUp.y * negFwdZ - this.scratchUp.z * negFwdY,
      this.scratchUp.z * negFwdX - this.scratchUp.x * negFwdZ,
      this.scratchUp.x * negFwdY - this.scratchUp.y * negFwdX,
    );
    if (this.scratchRight.lengthSquared() < 1e-6) return false;
    this.scratchRight.normalize();
    this.scratchOrthoUp.set(
      negFwdY * this.scratchRight.z - negFwdZ * this.scratchRight.y,
      negFwdZ * this.scratchRight.x - negFwdX * this.scratchRight.z,
      negFwdX * this.scratchRight.y - negFwdY * this.scratchRight.x,
    );
    this.scratchOrthoUp.normalize();

    Matrix.FromValuesToRef(
      this.scratchRight.x, this.scratchRight.y, this.scratchRight.z, 0,
      this.scratchOrthoUp.x, this.scratchOrthoUp.y, this.scratchOrthoUp.z, 0,
      negFwdX, negFwdY, negFwdZ, 0,
      0, 0, 0, 1,
      this.scratchMat,
    );
    Quaternion.FromRotationMatrixToRef(this.scratchMat, outQuat);
    // Anchor at RightHand palm nudged slightly forward/outboard so stock clears plate carrier cleanly
    outPos.set(
      this.scratchR.x + this.scratchDir.x * 0.025 + this.scratchRight.x * 0.018,
      this.scratchR.y + this.scratchDir.y * 0.025,
      this.scratchR.z + this.scratchDir.z * 0.025 + this.scratchRight.z * 0.018,
    );
    return true;
  }

  private readonly scratchExtPos = new Vector3();
  private readonly scratchExtOne = new Vector3(1, 1, 1);
  // Exact match to managed wRoot: scale by 1.18 FIRST, THEN translate by (0, +0.052, -0.046) in holder space!
  private readonly scratchExtLocalMat = Matrix.Compose(
    new Vector3(
      TacticalOperatorRig.WEAPON_3P_SCALE,
      TacticalOperatorRig.WEAPON_3P_SCALE,
      TacticalOperatorRig.WEAPON_3P_SCALE,
    ),
    Quaternion.Identity(),
    new Vector3(0.0, TacticalOperatorRig.WEAPON_3P_OFFSET_Y, TacticalOperatorRig.WEAPON_3P_OFFSET_Z),
  );
  private readonly scratchExtHolder = Matrix.Identity();

  /** Writes this operator's held 3P firearm world transform for Thin-Instanced 5v5 weapon batching (zero GC). */
  public computeWeaponWorldMatrixToRef(outMat: Matrix): boolean {
    if (!this.computeHandWeaponPose(this.scratchExtPos, this.scratchQuat)) return false;
    Matrix.ComposeToRef(this.scratchExtOne, this.scratchQuat, this.scratchExtPos, this.scratchExtHolder);
    this.scratchExtLocalMat.multiplyToRef(this.scratchExtHolder, outMat);
    return true;
  }

  private syncWeaponToHands(): void {
    if (!this.weaponHolder) return;
    if (!this.computeHandWeaponPose(this.weaponHolder.position, this.scratchQuat)) return;
    if (this.weaponHolder.rotationQuaternion) {
      this.weaponHolder.rotationQuaternion.copyFrom(this.scratchQuat);
    } else {
      this.weaponHolder.rotationQuaternion = this.scratchQuat.clone();
    }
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

    const pruneRetargetedGroup = (retargeted: AnimationGroup): void => {
      const toRemove: Array<{ target: unknown; anim: unknown }> = [];
      for (const ta of retargeted.targetedAnimations) {
        const keys = ta.animation.getKeys();
        if (keys.length <= 1) {
          toRemove.push({ target: ta.target, anim: ta.animation });
          continue;
        }
        const first = keys[0].value;
        let varies = false;
        for (let k = 1; k < keys.length; k++) {
          const cur = keys[k].value;
          if (typeof first === 'number' && typeof cur === 'number') {
            if (Math.abs(cur - first) > 1e-4) {
              varies = true;
              break;
            }
          } else if (first && cur && typeof first.equalsWithEpsilon === 'function') {
            if (!first.equalsWithEpsilon(cur, 1e-4)) {
              varies = true;
              break;
            }
          } else {
            varies = true;
            break;
          }
        }
        const tName = (ta.target as { name?: string })?.name ?? '';
        const prop = ta.animation.targetProperty ?? '';
        const isFinger =
          tName.includes('HandThumb') ||
          tName.includes('HandIndex') ||
          tName.includes('HandMiddle') ||
          tName.includes('HandRing') ||
          tName.includes('HandPinky');
        if (
          prop === 'scaling' ||
          (isFinger && prop !== 'rotationQuaternion') ||
          (!varies && prop === 'position' && !tName.endsWith('Hips'))
        ) {
          toRemove.push({ target: ta.target, anim: ta.animation });
        }
      }
      for (const item of toRemove) {
        retargeted.removeTargetedAnimation(item.anim as Parameters<AnimationGroup['removeTargetedAnimation']>[0]);
      }
      retargeted.stop();
    };

    const entries = Object.entries(STATE_TO_CLIP) as Array<[OperatorAnimState, string]>;
    for (const [stateKey, clipName] of entries) {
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
      pruneRetargetedGroup(retargeted);
      this.retargetedGroups.set(stateKey, retargeted);
    }

    // Retarget optional relaxed ragdoll-downed clip (stored separately so combat locomotion clip count stays 7)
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
      pruneRetargetedGroup(retargetedDowned);
      this.downedGroup = retargetedDowned;
    }
  }

  public isInRagdollMode(): boolean {
    return this.ragdollMode;
  }

  private stopAllAnimGroups(): void {
    if (this.prevBlendGroup) {
      this.prevBlendGroup.stop();
      this.prevBlendGroup.setWeightForAllAnimatables(1);
      this.prevBlendGroup = null;
    }
    if (this.activeGroup) {
      this.activeGroup.stop();
      this.activeGroup.setWeightForAllAnimatables(1);
    }
    if (this.downedGroup) {
      this.downedGroup.stop();
      this.downedGroup.setWeightForAllAnimatables(1);
    }
    this.blendElapsedSec = 1;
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
    // qTargetWorld = qHavokDelta * qRestWorld; qLocal = conj(qParentWorld) * qTargetWorld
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
   * detaches `root` into world space, stops all animation clips (no frozen brick pose!), hides the
   * held 3P firearm, and prepares all 16 skeleton joints to be driven directly by Havok 6DoF limbs.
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
    // Stop ALL animation clips so live Havok rigid bodies own every limb joint freely!
    this.stopAllAnimGroups();
    this.restoreRestBones();
  }

  /**
   * Drives ALL 16 major joints of this textured Sketchfab operator skeleton directly from the
   * 11 articulated Havok physics rigid bodies (`pelvis`, `torso`, `head`, upper/lower arms & legs)
   * with zero per-frame allocations and zero rigid-brick floor clamping!
   */
  public syncFromArticulatedRagdoll(pose: ArticulatedRagdollPose): void {
    if (!this.ragdollMode || this.ragdollSuspendedForKillcam || this.root.isDisposed()) return;
    if (this.ragBones.size < 6) {
      this.syncFromRagdollPelvis(pose.pelvisPos, pose.pelvis);
      return;
    }

    // Keep root at world identity rotation & align Hips joint exactly to Havok pelvis world center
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

    // 1. Hips (root of articulated chain)
    this.applyRagdollBone('Hips', pose.pelvis, this.rootJointRestWorldQuat, this.scratchHipsWorld);

    // 2. Spine -> Spine1 -> Spine2 -> Neck -> Head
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

    // 3. Left Arm: LeftShoulder -> LeftArm -> LeftForeArm
    this.scratchCurParentWorld.copyFrom(this.scratchSpine2World);
    Quaternion.SlerpToRef(pose.torso, pose.armL, 0.30, this.scratchBoneDelta);
    this.applyRagdollBone('LeftShoulder', this.scratchBoneDelta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('LeftArm', pose.armL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('LeftForeArm', pose.forearmL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    // 4. Right Arm: RightShoulder -> RightArm -> RightForeArm
    this.scratchCurParentWorld.copyFrom(this.scratchSpine2World);
    Quaternion.SlerpToRef(pose.torso, pose.armR, 0.30, this.scratchBoneDelta);
    this.applyRagdollBone('RightShoulder', this.scratchBoneDelta, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('RightArm', pose.armR, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('RightForeArm', pose.forearmR, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    // 5. Left Leg: LeftUpLeg -> LeftLeg
    this.scratchCurParentWorld.copyFrom(this.scratchHipsWorld);
    this.applyRagdollBone('LeftUpLeg', pose.thighL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);
    this.scratchCurParentWorld.copyFrom(this.scratchBoneTargetWorld);
    this.applyRagdollBone('LeftLeg', pose.shinL, this.scratchCurParentWorld, this.scratchBoneTargetWorld);

    // 6. Right Leg: RightUpLeg -> RightLeg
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
      this.syncWeaponToHands();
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

    this.activeGroup = this.retargetedGroups.get(this.activeState) ?? this.retargetedGroups.get('idle') ?? null;

    // Notify owning HumanoidRagdoll so it drops its reference immediately
    cb?.();

    // Sync mesh enabled state to requested post-exit visibility
    this.visible = !restoreVisible;
    this.setVisible(restoreVisible);
    if (restoreVisible) {
      this.syncWeaponToHands();
    }
  }

  public playState(state: OperatorAnimState, loop = true): void {
    if (this.ragdollMode && !this.ragdollSuspendedForKillcam) return;
    const next = this.retargetedGroups.get(state) ?? this.retargetedGroups.get('idle') ?? null;
    if (next === this.activeGroup && this.activeState === state) return;

    const prev = this.activeGroup;
    if (this.prevBlendGroup && this.prevBlendGroup !== next) {
      this.prevBlendGroup.stop();
      this.prevBlendGroup.setWeightForAllAnimatables(1);
      this.prevBlendGroup = null;
    }

    this.activeState = state;
    this.activeGroup = next;
    if (next && this.visible) {
      if (prev && prev !== next && prev.isPlaying) {
        // Smooth 0.18s skeletal crossfade between locomotion / ADS / lean clips!
        this.prevBlendGroup = prev;
        this.blendElapsedSec = 0;
        next.start(loop, 1.0, next.from, next.to, false);
        next.goToFrame(next.from);
        next.setWeightForAllAnimatables(0.01);
        prev.setWeightForAllAnimatables(0.99);
      } else {
        prev?.stop();
        next.start(loop, 1.0, next.from, next.to, false);
        next.goToFrame(next.from);
        next.setWeightForAllAnimatables(1);
        this.prevBlendGroup = null;
        this.blendElapsedSec = 1;
      }
    } else if (prev) {
      prev.stop();
      prev.setWeightForAllAnimatables(1);
      this.prevBlendGroup = null;
    }
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setVisible(visible: boolean): void {
    if (this.ragdollMode) {
      // Keep the fallen textured corpse visible while dead; respawn (`setVisible(true)`) cleanly exits ragdoll mode!
      if (!visible) return;
      this.exitRagdollVisualMode(true);
      return;
    }
    if (this.visible === visible) return;
    this.visible = visible;
    for (const m of this.meshes) {
      m.setEnabled(visible);
    }
    for (const wm of this.weaponMeshes) {
      wm.setEnabled(visible);
    }
    if (!visible) {
      this.stopAllAnimGroups();
    } else if (this.activeGroup) {
      this.activeGroup.start(true, 1.0, this.activeGroup.from, this.activeGroup.to, false);
      this.activeGroup.goToFrame(this.activeGroup.from);
      this.activeGroup.setWeightForAllAnimatables(1);
    }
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
      activeClip: this.activeGroup ? this.activeGroup.name : 'none',
      meshCount: this.meshes.length + this.weaponMeshes.length,
      hasHeldWeapon: this.weaponMeshes.length > 0,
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
