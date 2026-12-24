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

/**
 * Third-person rigged tactical operator driven by Babylon.js 9 `AnimatorAvatar`
 * Animation Retargeting (`retargetAnimationGroup`) from the unified `tactical_anims.glb`
 * skeletal library onto normalized 1.80m CC-BY Sketchfab S.W.A.T. / FSB operator rigs,
 * armed with a real edited Sketchfab 3P rifle aligned cleanly between RightHand & LeftHand.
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
  private visible = true;
  private ragdollMode = false;
  private ragdollSuspendedForKillcam = false;
  private ragdollUnbindCallback: (() => void) | null = null;
  private preRagdollParent: TransformNode | null = null;
  private readonly preRagdollPos = new Vector3();
  private preRagdollRotY = 0;

  // Pre-allocated scratch vectors/matrices for zero-GC 3P weapon-to-hand & ragdoll pelvis sync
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

      // Initialize Babylon.js 9 AnimatorAvatar & retarget unified tactical_anims.glb library AT IDENTITY WORLD POSE!
      this.root.computeWorldMatrix(true);
      modelRoot.computeWorldMatrix(true);
      this.avatar = new AnimatorAvatar(`avatar_${opts.id}`, modelRoot, false, false);
      this.avatar.showWarnings = false;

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
          this.weaponSyncObserver = scene.onBeforeRenderObservable.add(() => {
            this.syncWeaponToHands();
          });
        }
      }
    } else if (opts.parent) {
      this.root.parent = opts.parent;
    }

    this.playState(opts.initialState ?? 'idle', true);
    this.syncWeaponToHands();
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

  /**
   * Transitions this real textured Sketchfab operator rig into Havok ragdoll visual mode:
   * detaches `root` into world space so dead parent nodes cannot hide it, hides only the held 3P
   * firearm, relaxes limbs into `Tactical_Downed`, and awaits pelvis transforms via `syncFromRagdollPelvis`.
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
    if (this.activeGroup) {
      this.activeGroup.stop();
    }
    const poseGroup = this.downedGroup ?? this.retargetedGroups.get('idle') ?? null;
    this.activeGroup = poseGroup;
    if (poseGroup) {
      // Let Tactical_Downed play out into collapsed floor pose (not frozen standing at frame 0!)
      poseGroup.start(false, 1.45, poseGroup.from, poseGroup.to, false);
    }
  }

  /** Drives this textured operator rig directly from the live Havok ragdoll pelvis rigid body (zero-GC). */
  public syncFromRagdollPelvis(pelvisPos: Vector3, pelvisQuat: Quaternion): void {
    if (!this.ragdollMode || this.ragdollSuspendedForKillcam || this.root.isDisposed()) return;
    Matrix.FromQuaternionToRef(pelvisQuat, this.scratchRagMat);
    Vector3.TransformNormalToRef(this.scratchRagHipLocal, this.scratchRagMat, this.scratchRagHipRotated);
    // Keep collapsed rig firmly grounded to the local floor deck (prevents rigid mid-air floating planks)
    const targetY = pelvisPos.y - this.scratchRagHipRotated.y;
    const groundedY = pelvisPos.y < 2.2 ? Math.min(0.28, Math.max(-0.04, targetY)) : Math.min(3.08, Math.max(2.74, targetY));
    this.root.position.set(
      pelvisPos.x - this.scratchRagHipRotated.x,
      groundedY,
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
      if (this.activeGroup) this.activeGroup.stop();
      const poseGroup = this.downedGroup ?? this.retargetedGroups.get('idle') ?? null;
      this.activeGroup = poseGroup;
      if (poseGroup) {
        poseGroup.start(false, 1.0, poseGroup.from, poseGroup.to, false);
        poseGroup.goToFrame(poseGroup.from);
        poseGroup.pause();
      }
    }
  }

  /** Restores this operator rig cleanly back onto its owning bot/dummy/peer TransformNode. */
  public exitRagdollVisualMode(restoreVisible = false): void {
    if (!this.ragdollMode) return;
    const cb = this.ragdollUnbindCallback;
    this.ragdollUnbindCallback = null;
    this.ragdollMode = false;
    this.ragdollSuspendedForKillcam = false;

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

    if (this.downedGroup && this.activeGroup === this.downedGroup) {
      this.downedGroup.stop();
      this.activeGroup = this.retargetedGroups.get(this.activeState) ?? this.retargetedGroups.get('idle') ?? null;
    }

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
    if (this.activeGroup) {
      this.activeGroup.stop();
    }
    this.activeState = state;
    this.activeGroup = next;
    if (next && this.visible) {
      next.start(loop, 1.0, next.from, next.to, false);
      next.goToFrame(next.from);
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
    if (!visible && this.activeGroup) {
      this.activeGroup.stop();
    } else if (visible && this.activeGroup) {
      this.activeGroup.start(true, 1.0, this.activeGroup.from, this.activeGroup.to, false);
      this.activeGroup.goToFrame(this.activeGroup.from);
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
