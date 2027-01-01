import type { Scene } from '@babylonjs/core/scene';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Material } from '@babylonjs/core/Materials/material';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { InstantiatedEntries } from '@babylonjs/core/assetContainer';
import {
  BARRELS,
  getAfg2MountOffset,
  getMuzzleMountOffset,
  getOpticMountOffset,
  getVerticalGripMountOffset,
  NATIVE_FOREGRIP_WEAPONS,
  OPTICS,
  RETICLE_COLORS,
  WEAPON_CAMOS,
  WEAPONS,
  type OpticSpec,
  type WeaponCamoSpec,
  type WeaponId,
  type WeaponLoadout,
} from './weaponData';
import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { getNeutralOrmTexture } from '../engine/pbrMaterialForge';

export interface ViewmodelAnimInput {
  dt: number;
  adsAlpha: number;
  isSprinting: boolean;
  isSliding?: boolean;
  isFiring?: boolean;
  leanAlpha?: number;
  isMoving: boolean;
  speedHoriz: number;
  recoilKickZ: number;
  recoilKickPitch: number;
  swayX: number;
  swayY: number;
  reloadProgress: number;
  isDryReload: boolean;
  inspectProgress: number;
  meleeProgress?: number;
  meleeMode?: 'quick' | 'fast' | 'heavy';
  meleeComboIndex?: number;
  equipProgress?: number;
  boltCycleProgress?: number;
  opticZoomAlpha?: number;
}

export interface ViewmodelSurgeryAudit {
  weaponId: string;
  usingEditedGlb: boolean;
  hasEditedGloves: boolean;
  activeSockets: string[];
  meshCount: number;
  opticRailY: number;
  adsCenterY: number;
}

interface ViewmodelCamoTarget {
  mat: PBRMaterial;
  origAlbedoTex: BaseTexture | null;
  origAlbedoColor: Color3;
  origMetallicTex: BaseTexture | null;
  origRoughness: number | null;
  origMetallic: number | null;
  origUseRoughAlpha: boolean;
  origUseRoughGreen: boolean;
  origUseMetalBlue: boolean;
  origUseAoRed: boolean;
  origEnvIntensity: number;
  origDirectIntensity: number;
  origSpecularIntensity: number;
  hasUv: boolean;
}

interface CachedViewmodelRig {
  key: string;
  weaponId: WeaponId;
  appliedCamoId: string;
  rigRoot: TransformNode;
  meshes: AbstractMesh[];
  nonOpticBodyMeshes: AbstractMesh[];
  insts: InstantiatedEntries[];
  ownedProceduralMeshes: AbstractMesh[];
  ownedMaterials: Material[];
  camoTargets: ViewmodelCamoTarget[];
  boltCarrier: TransformNode;
  chargingHandle: TransformNode;
  magazine: TransformNode;
  trigger: TransformNode;
  muzzleSocket: TransformNode;
  ejectionPort: TransformNode;
  opticRailSocket: TransformNode;
  underbarrelSocket: TransformNode;
  magRestPos: Vector3;
  boltRestPos: Vector3;
  chRestPos: Vector3;
  triggerRestPos: Vector3;
  hipPos: Vector3;
  adsPos: Vector3;
  muzzleFlashMesh: AbstractMesh | null;
  opticReticleMat: StandardMaterial | null;
  opticReticleMesh: AbstractMesh | null;
  opticGlbRoot: TransformNode | null;
  opticGlbBaseScale: number;
  opticOcularZ: number;
  opticOpticalCenterY: number;
  opticAdsRelay: boolean;
  opticAdsXyBoost: number;
  opticAdsMinZRatio: number;
  opticThrowLever: TransformNode | null;
  balisongHandleL: TransformNode | null;
  balisongHandleR: TransformNode | null;
  meleeBladePivot: TransformNode | null;
  usingEditedGlb: boolean;
  hasEditedGloves: boolean;
}

const MAX_VIEWMODEL_RIG_CACHE = 12;

const REQUIRED_SOCKETS = [
  'bolt_carrier',
  'charging_handle',
  'magazine',
  'trigger',
  'muzzle_socket',
  'ejection_port',
  'optic_rail_socket',
  'underbarrel_socket',
] as const;

/**
 * First-person tactical weapon & sculpted gloved arms viewmodel rendered
 * in the FrameGraph depth-cleared pass (zero wall-clipping).
 * Uses an LRU cached rig pool + shared persistent textures/materials so
 * [1]/[2]/[3] weapon swaps execute in < 0.2 ms with ZERO GLB re-clones or shader links.
 */
export class FirstPersonViewmodel {
  public readonly root: TransformNode;
  public readonly weaponPivot: TransformNode;

  // Mandatory surgery sockets (bound to the currently active cached rig)
  public boltCarrier!: TransformNode;
  public chargingHandle!: TransformNode;
  public magazine!: TransformNode;
  public trigger!: TransformNode;
  public muzzleSocket!: TransformNode;
  public ejectionPort!: TransformNode;
  public opticRailSocket!: TransformNode;
  public underbarrelSocket!: TransformNode;

  private readonly scene: Scene;
  private readonly assetRegistry: TacticalAssetRegistry | null;
  private readonly rigCache = new Map<string, CachedViewmodelRig>();
  private activeRig: CachedViewmodelRig | null = null;
  private rigSeq = 0;

  private viewmodelMeshes: AbstractMesh[] = [];
  private currentLoadout: WeaponLoadout;
  private boltBlowback = 0;
  private triggerPull = 0;
  private bobPhase = 0;
  private swaySmoothX = 0;
  private swaySmoothY = 0;
  private sprintSmooth = 0;
  private tacStanceSmooth = 0;
  private leanSmooth = 0;
  private muzzleFlashMesh: AbstractMesh | null = null;
  private muzzleFlashTimer = 0;
  private opticReticleMat: StandardMaterial | null = null;
  private opticReticleMesh: AbstractMesh | null = null;
  private opticGlbRoot: TransformNode | null = null;
  private opticGlbBaseScale = 1.0;
  private opticOcularZ = 0;
  private opticOpticalCenterY = 0;
  private opticAdsRelay = false;
  private opticAdsXyBoost = 1.0;
  private opticAdsMinZRatio = 0.05;
  private nonOpticBodyMeshes: AbstractMesh[] = [];
  private bodyHiddenForScope = false;
  private opticThrowLever: TransformNode | null = null;
  private balisongHandleL: TransformNode | null = null;
  private balisongHandleR: TransformNode | null = null;
  private meleeBladePivot: TransformNode | null = null;

  // Persistent shared textures & materials (allocated ONCE at boot, never churned on weapon switch!)
  private gunmetalTex: DynamicTexture | null = null;
  private sleeveTex: DynamicTexture | null = null;
  private muzzleFlashTex: DynamicTexture | null = null;
  private readonly camoTexCache = new Map<string, DynamicTexture>();
  private readonly reticleTexCache = new Map<string, DynamicTexture>();
  private readonly reticleMatCache = new Map<string, StandardMaterial>();
  private readonly sharedMaterials: Material[] = [];
  private sharedSteelMat!: PBRMaterial;
  private sharedOpticBodyMat!: PBRMaterial;
  private sharedOpticAntiGlareMat!: PBRMaterial;
  private sharedGripMat!: PBRMaterial;
  private sharedSleeveMat!: PBRMaterial;
  private sharedCuffMat!: PBRMaterial;
  private sharedGloveMat!: PBRMaterial;
  private sharedMuzzleFlashMat!: StandardMaterial;
  private sharedTritiumRearMat!: StandardMaterial;
  private sharedTritiumFrontMat!: StandardMaterial;
  private sharedAcogFiberMat!: StandardMaterial;

  // Socket rest poses bound to the active rig
  private readonly magRestPos = new Vector3(0, -0.068, -0.085);
  private readonly boltRestPos = new Vector3(0.023, 0.011, -0.03);
  private readonly chRestPos = new Vector3(-0.028, 0.02, -0.06);
  private readonly triggerRestPos = new Vector3(0, -0.028, -0.004);
  private usingEditedGlb = false;
  private hasEditedGloves = false;

  // Base local rest positions (right-handed: +X right, +Y up, -Z forward)
  private readonly hipPos = new Vector3(0.185, -0.175, -0.36);
  private readonly adsPos = new Vector3(0.0, -0.066, -0.25);
  private readonly sprintPos = new Vector3(0.11, -0.24, -0.30);

  constructor(
    scene: Scene,
    viewmodelCamera: Camera,
    initialLoadout: WeaponLoadout,
    assetRegistry?: TacticalAssetRegistry,
  ) {
    this.scene = scene;
    this.assetRegistry = assetRegistry ?? null;
    this.currentLoadout = { ...initialLoadout };

    this.root = new TransformNode('fp_viewmodel_root', scene);
    this.root.parent = viewmodelCamera;

    this.weaponPivot = new TransformNode('fp_weapon_pivot', scene);
    this.weaponPivot.parent = this.root;

    this.gunmetalTex = this.createAnodizedMetalTexture();
    this.sleeveTex = this.createCombatSleeveTexture();
    this.muzzleFlashTex = this.createMuzzleFlashTexture();
    this.initSharedMaterials();

    this.rebuildWeapon(initialLoadout);
  }

  private initSharedMaterials(): void {
    this.sharedSteelMat = this.makePbr('vm_steel_mat', [0.22, 0.24, 0.27], 0.36, 0.72);
    this.sharedSteelMat.albedoTexture = this.gunmetalTex;
    this.sharedSteelMat.environmentIntensity = 0.76;
    this.sharedSteelMat.directIntensity = 0.98;

    this.sharedOpticBodyMat = this.makePbr('vm_optic_mat', [0.078, 0.084, 0.094], 0.80, 0.18);
    this.sharedOpticBodyMat.albedoTexture = this.gunmetalTex;
    this.sharedOpticBodyMat.environmentIntensity = 0.30;
    this.sharedOpticBodyMat.directIntensity = 0.62;
    this.sharedOpticBodyMat.specularIntensity = 0.18;

    this.sharedOpticAntiGlareMat = this.makePbr('vm_optic_antiglare_mat', [0.036, 0.039, 0.045], 0.96, 0.02);
    this.sharedOpticAntiGlareMat.environmentIntensity = 0.12;
    this.sharedOpticAntiGlareMat.directIntensity = 0.28;
    this.sharedOpticAntiGlareMat.specularIntensity = 0.04;

    this.sharedGripMat = this.makePbr('vm_grip_mat', [0.16, 0.14, 0.11], 0.84, 0.05);
    this.sharedGripMat.albedoTexture = this.gunmetalTex;
    this.sharedGripMat.environmentIntensity = 0.34;

    this.sharedSleeveMat = this.makePbr('vm_sleeve_mat', [0.88, 0.90, 0.86], 0.88, 0.02);
    this.sharedSleeveMat.albedoTexture = this.sleeveTex;

    this.sharedCuffMat = this.makePbr('vm_cuff_mat', [0.14, 0.15, 0.14], 0.86, 0.06);
    this.sharedGloveMat = this.makePbr('vm_glove_mat', [0.18, 0.19, 0.17], 0.74, 0.08);

    this.sharedMuzzleFlashMat = new StandardMaterial('vm_muzzle_flash_mat', this.scene);
    this.sharedMuzzleFlashMat.emissiveTexture = this.muzzleFlashTex;
    this.sharedMuzzleFlashMat.opacityTexture = this.muzzleFlashTex;
    this.sharedMuzzleFlashMat.diffuseColor = Color3.Black();
    this.sharedMuzzleFlashMat.specularColor = Color3.Black();
    this.sharedMuzzleFlashMat.disableLighting = true;
    this.sharedMuzzleFlashMat.backFaceCulling = false;
    this.sharedMuzzleFlashMat.alphaMode = 2; // ALPHA_ADD

    this.sharedTritiumRearMat = new StandardMaterial('vm_tritium_rear_mat', this.scene);
    this.sharedTritiumRearMat.emissiveColor = new Color3(0.32, 1.0, 0.52);
    this.sharedTritiumRearMat.diffuseColor = Color3.Black();
    this.sharedTritiumRearMat.specularColor = Color3.Black();
    this.sharedTritiumRearMat.disableLighting = true;

    this.sharedTritiumFrontMat = new StandardMaterial('vm_tritium_mat', this.scene);
    this.sharedTritiumFrontMat.emissiveColor = new Color3(1.0, 0.36, 0.14);
    this.sharedTritiumFrontMat.diffuseColor = Color3.Black();
    this.sharedTritiumFrontMat.specularColor = Color3.Black();
    this.sharedTritiumFrontMat.disableLighting = true;

    this.sharedAcogFiberMat = new StandardMaterial('vm_acog_fiber_mat', this.scene);
    this.sharedAcogFiberMat.emissiveColor = new Color3(0.46, 0.09, 0.04);
    this.sharedAcogFiberMat.disableLighting = true;

    this.sharedMaterials.push(
      this.sharedSteelMat,
      this.sharedOpticBodyMat,
      this.sharedOpticAntiGlareMat,
      this.sharedGripMat,
      this.sharedSleeveMat,
      this.sharedCuffMat,
      this.sharedGloveMat,
      this.sharedMuzzleFlashMat,
      this.sharedTritiumRearMat,
      this.sharedTritiumFrontMat,
      this.sharedAcogFiberMat,
    );
  }

  private visible = true;

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.setEnabled(visible);
    if (!visible && this.muzzleFlashMesh) {
      this.muzzleFlashTimer = 0;
      this.muzzleFlashMesh.setEnabled(false);
    }
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public getMeshes(): AbstractMesh[] {
    return this.viewmodelMeshes;
  }

  /** Returns all meshes across every cached rig (for boot shader warmup passes). */
  public getAllCachedMeshes(): AbstractMesh[] {
    const out: AbstractMesh[] = [];
    for (const rig of this.rigCache.values()) {
      for (let i = 0; i < rig.meshes.length; i++) {
        const m = rig.meshes[i];
        if (!m.isDisposed()) out.push(m);
      }
    }
    return out;
  }

  public getSurgeryAudit(): ViewmodelSurgeryAudit {
    const socketMap: Record<string, TransformNode | undefined> = {
      bolt_carrier: this.boltCarrier,
      charging_handle: this.chargingHandle,
      magazine: this.magazine,
      trigger: this.trigger,
      muzzle_socket: this.muzzleSocket,
      ejection_port: this.ejectionPort,
      optic_rail_socket: this.opticRailSocket,
      underbarrel_socket: this.underbarrelSocket,
    };
    const activeSockets = REQUIRED_SOCKETS.filter((s) => Boolean(socketMap[s]));
    return {
      weaponId: this.currentLoadout.weaponId,
      usingEditedGlb: this.usingEditedGlb,
      hasEditedGloves: this.hasEditedGloves,
      activeSockets,
      meshCount: this.viewmodelMeshes.length,
      opticRailY: Number((this.opticRailSocket?.position.y ?? 0).toFixed(4)),
      adsCenterY: Number((-this.adsPos.y).toFixed(4)),
    };
  }

  public triggerShotImpulse(suppressed: boolean): void {
    this.boltBlowback = 1.0;
    this.triggerPull = 1.0;
    if (!suppressed && this.muzzleFlashMesh) {
      this.muzzleFlashTimer = 0.042;
      this.muzzleFlashMesh.setEnabled(true);
      this.muzzleFlashMesh.rotation.z = Math.random() * Math.PI * 2;
      const s = 0.85 + Math.random() * 0.45;
      this.muzzleFlashMesh.scaling.set(s, s, s);
    }
  }

  private sanitizeLoadout(loadout: WeaponLoadout): {
    sanitized: WeaponLoadout;
    key: string;
    hasWeaponGlb: boolean;
    hasOpticGlb: boolean;
    hasAfgGlb: boolean;
    hasGlovesGlb: boolean;
  } {
    const spec = WEAPONS[loadout.weaponId];
    const isMelee = spec.weaponClass === 'melee';
    const safeOpticId = spec.allowedOptics.includes(loadout.optic)
      ? loadout.optic
      : spec.defaultAttachments.optic;
    const safeBarrelId = spec.allowedBarrels.includes(loadout.barrel)
      ? loadout.barrel
      : spec.defaultAttachments.barrel;
    const safeGripId = spec.allowedGrips.includes(loadout.grip)
      ? loadout.grip
      : spec.defaultAttachments.grip;
    const optic = OPTICS[safeOpticId];
    const retColorKey = loadout.reticleColor ?? 'default';
    const weaponRel = `weapons/${loadout.weaponId}.glb`;
    const hasWeaponGlb = Boolean(this.assetRegistry?.hasContainer(weaponRel));
    const hasOpticGlb = Boolean(
      !isMelee && optic.id !== 'iron' && optic.glbRel && this.assetRegistry?.hasContainer(optic.glbRel),
    );
    const hasAfgGlb = Boolean(
      !isMelee && safeGripId === 'angled_grip' && this.assetRegistry?.hasContainer('optics/grip_angled.glb'),
    );
    const hasGlovesGlb = Boolean(this.assetRegistry?.hasContainer('viewmodel/fp_gloves.glb'));
    const sanitized: WeaponLoadout = {
      ...loadout,
      optic: safeOpticId,
      barrel: safeBarrelId,
      grip: safeGripId,
    };
    const key = `${sanitized.weaponId}|${safeOpticId}|${safeBarrelId}|${safeGripId}|${retColorKey}|${hasWeaponGlb ? 1 : 0}|${hasOpticGlb ? 1 : 0}|${hasAfgGlb ? 1 : 0}|${hasGlovesGlb ? 1 : 0}`;
    return { sanitized, key, hasWeaponGlb, hasOpticGlb, hasAfgGlb, hasGlovesGlb };
  }

  /** Pre-builds a loadout into the LRU rig cache while hidden so even the very first swap to it takes < 0.2 ms. */
  public prewarmLoadout(loadout: WeaponLoadout): void {
    const info = this.sanitizeLoadout(loadout);
    if (this.rigCache.has(info.key)) {
      const existing = this.rigCache.get(info.key)!;
      const camoSpec = WEAPON_CAMOS[info.sanitized.camo ?? 'matte_black'] ?? WEAPON_CAMOS.matte_black;
      if (existing.appliedCamoId !== camoSpec.id) {
        this.applyCamoToRig(existing, camoSpec);
      }
      return;
    }
    const prevActive = this.activeRig;
    const prevLoadout = this.currentLoadout;
    const rig = this.buildRig(info.sanitized, info.key, info.hasWeaponGlb, info.hasOpticGlb);
    rig.rigRoot.setEnabled(false);
    this.storeRigInCache(rig);
    // Restore active rig references cleanly (buildRig does not overwrite activeRig, only currentLoadout temporarily for reticle color)
    this.currentLoadout = prevLoadout;
    if (prevActive) {
      this.bindRigFields(prevActive);
    }
  }

  public rebuildWeapon(loadout: WeaponLoadout): void {
    const info = this.sanitizeLoadout(loadout);
    const camoSpec = WEAPON_CAMOS[info.sanitized.camo ?? 'matte_black'] ?? WEAPON_CAMOS.matte_black;

    // Fast-path 1: identical rig already active -> mutate camo in place (< 0.1 ms, zero allocations)
    if (this.activeRig && this.activeRig.key === info.key && !this.activeRig.rigRoot.isDisposed()) {
      this.currentLoadout = info.sanitized;
      if (this.activeRig.appliedCamoId !== camoSpec.id) {
        this.applyCamoToRig(this.activeRig, camoSpec);
      }
      this.activeRig.rigRoot.setEnabled(true);
      this.resetRigRuntimeVisuals(this.activeRig);
      return;
    }

    // Fast-path 2: LRU cache hit -> swap enabled TransformNode (< 0.15 ms, ZERO GLB clones / ZERO shader links!)
    const cached = this.rigCache.get(info.key);
    if (cached && !cached.rigRoot.isDisposed()) {
      this.rigCache.delete(info.key);
      this.rigCache.set(info.key, cached);
      this.currentLoadout = info.sanitized;
      if (cached.appliedCamoId !== camoSpec.id) {
        this.applyCamoToRig(cached, camoSpec);
      }
      this.activateRig(cached);
      return;
    }

    // Cache miss: build rig once, cache it, and activate it
    this.currentLoadout = info.sanitized;
    const rig = this.buildRig(info.sanitized, info.key, info.hasWeaponGlb, info.hasOpticGlb);
    this.storeRigInCache(rig);
    this.activateRig(rig);
  }

  private storeRigInCache(rig: CachedViewmodelRig): void {
    this.rigCache.set(rig.key, rig);
    while (this.rigCache.size > MAX_VIEWMODEL_RIG_CACHE) {
      let evicted = false;
      for (const [oldKey, oldRig] of this.rigCache.entries()) {
        if (oldKey === rig.key || oldRig === this.activeRig) continue;
        this.rigCache.delete(oldKey);
        this.disposeRig(oldRig);
        evicted = true;
        break;
      }
      if (!evicted) break;
    }
  }

  private resetRigRuntimeVisuals(rig: CachedViewmodelRig): void {
    this.boltBlowback = 0;
    this.triggerPull = 0;
    this.muzzleFlashTimer = 0;
    if (rig.muzzleFlashMesh && !rig.muzzleFlashMesh.isDisposed()) {
      rig.muzzleFlashMesh.setEnabled(false);
    }
    this.bodyHiddenForScope = false;
    for (let i = 0; i < rig.nonOpticBodyMeshes.length; i++) {
      const m = rig.nonOpticBodyMeshes[i];
      if (!m.isDisposed()) m.setEnabled(true);
    }
    if (rig.opticGlbRoot && !rig.opticGlbRoot.isDisposed()) {
      rig.opticGlbRoot.scaling.set(rig.opticGlbBaseScale, rig.opticGlbBaseScale, rig.opticGlbBaseScale);
      rig.opticGlbRoot.position.z = 0;
    }
    if (rig.opticReticleMesh && !rig.opticReticleMesh.isDisposed()) {
      rig.opticReticleMesh.scaling.setAll(1);
    }
    rig.magazine.position.copyFrom(rig.magRestPos);
    rig.boltCarrier.position.copyFrom(rig.boltRestPos);
    rig.boltCarrier.rotation.z = 0;
    rig.chargingHandle.position.copyFrom(rig.chRestPos);
    rig.trigger.position.copyFrom(rig.triggerRestPos);
    if (rig.meleeBladePivot) {
      rig.meleeBladePivot.rotation.set(0, 0, 0);
    }
  }

  private activateRig(rig: CachedViewmodelRig): void {
    if (this.activeRig && this.activeRig !== rig && !this.activeRig.rigRoot.isDisposed()) {
      this.resetRigRuntimeVisuals(this.activeRig);
      this.activeRig.rigRoot.setEnabled(false);
    }
    this.activeRig = rig;
    rig.rigRoot.setEnabled(true);
    this.bindRigFields(rig);
    this.resetRigRuntimeVisuals(rig);
  }

  private bindRigFields(rig: CachedViewmodelRig): void {
    this.boltCarrier = rig.boltCarrier;
    this.chargingHandle = rig.chargingHandle;
    this.magazine = rig.magazine;
    this.trigger = rig.trigger;
    this.muzzleSocket = rig.muzzleSocket;
    this.ejectionPort = rig.ejectionPort;
    this.opticRailSocket = rig.opticRailSocket;
    this.underbarrelSocket = rig.underbarrelSocket;
    this.magRestPos.copyFrom(rig.magRestPos);
    this.boltRestPos.copyFrom(rig.boltRestPos);
    this.chRestPos.copyFrom(rig.chRestPos);
    this.triggerRestPos.copyFrom(rig.triggerRestPos);
    this.hipPos.copyFrom(rig.hipPos);
    this.adsPos.copyFrom(rig.adsPos);
    this.viewmodelMeshes = rig.meshes;
    this.nonOpticBodyMeshes = rig.nonOpticBodyMeshes;
    this.muzzleFlashMesh = rig.muzzleFlashMesh;
    this.opticReticleMat = rig.opticReticleMat;
    this.opticReticleMesh = rig.opticReticleMesh;
    this.opticGlbRoot = rig.opticGlbRoot;
    this.opticGlbBaseScale = rig.opticGlbBaseScale;
    this.opticOcularZ = rig.opticOcularZ;
    this.opticOpticalCenterY = rig.opticOpticalCenterY;
    this.opticAdsRelay = rig.opticAdsRelay;
    this.opticAdsXyBoost = rig.opticAdsXyBoost;
    this.opticAdsMinZRatio = rig.opticAdsMinZRatio;
    this.opticThrowLever = rig.opticThrowLever;
    this.balisongHandleL = rig.balisongHandleL;
    this.balisongHandleR = rig.balisongHandleR;
    this.meleeBladePivot = rig.meleeBladePivot;
    this.usingEditedGlb = rig.usingEditedGlb;
    this.hasEditedGloves = rig.hasEditedGloves;
  }

  private getOrCreateCamoTexture(camoSpec: WeaponCamoSpec): DynamicTexture {
    let cached = this.camoTexCache.get(camoSpec.id);
    if (!cached) {
      cached = this.createWeaponCamoTexture(camoSpec);
      this.camoTexCache.set(camoSpec.id, cached);
    }
    return cached;
  }

  private applyCamoToRig(rig: CachedViewmodelRig, camoSpec: WeaponCamoSpec): void {
    const customCamoActive = camoSpec.id !== 'matte_black';
    const camoTex = customCamoActive ? this.getOrCreateCamoTexture(camoSpec) : null;
    const neutralOrmTex = getNeutralOrmTexture(this.scene);

    for (let i = 0; i < rig.camoTargets.length; i++) {
      const t = rig.camoTargets[i];
      const mat = t.mat;
      if (customCamoActive) {
        if (t.hasUv) {
          mat.albedoTexture = camoTex;
          mat.albedoColor = new Color3(1, 1, 1);
          mat.metallicTexture = neutralOrmTex;
          mat.useRoughnessFromMetallicTextureAlpha = false;
          mat.useRoughnessFromMetallicTextureGreen = true;
          mat.useMetallnessFromMetallicTextureBlue = true;
          mat.useAmbientOcclusionFromMetallicTextureRed = false;
        } else {
          mat.albedoColor = new Color3(camoSpec.baseRgb[0], camoSpec.baseRgb[1], camoSpec.baseRgb[2]);
        }
        mat.roughness = camoSpec.roughness;
        mat.metallic = camoSpec.metallic;
        mat.environmentIntensity = camoSpec.metallic > 0.7 ? 0.88 : 0.78;
        mat.directIntensity = 1.02;
        mat.specularIntensity = camoSpec.metallic > 0.5 ? 0.62 : 0.45;
      } else {
        mat.albedoTexture = t.origAlbedoTex;
        mat.albedoColor = t.origAlbedoColor.clone();
        mat.metallicTexture = t.origMetallicTex;
        mat.useRoughnessFromMetallicTextureAlpha = t.origUseRoughAlpha;
        mat.useRoughnessFromMetallicTextureGreen = t.origUseRoughGreen;
        mat.useMetallnessFromMetallicTextureBlue = t.origUseMetalBlue;
        mat.useAmbientOcclusionFromMetallicTextureRed = t.origUseAoRed;
        mat.roughness = t.origRoughness;
        mat.metallic = t.origMetallic;
        mat.environmentIntensity = t.origEnvIntensity;
        mat.directIntensity = t.origDirectIntensity;
        mat.specularIntensity = t.origSpecularIntensity;
      }
    }
    rig.appliedCamoId = camoSpec.id;
  }

  private disposeRig(rig: CachedViewmodelRig): void {
    for (const m of rig.ownedProceduralMeshes) {
      if (!m.isDisposed()) {
        m.dispose(false, false);
      }
    }
    rig.ownedProceduralMeshes.length = 0;

    for (const inst of rig.insts) {
      inst.dispose();
    }
    rig.insts.length = 0;

    for (const mat of rig.ownedMaterials) {
      if (mat instanceof PBRMaterial) {
        if (
          mat.albedoTexture === this.gunmetalTex ||
          mat.albedoTexture === this.sleeveTex ||
          (mat.albedoTexture && Array.from(this.camoTexCache.values()).includes(mat.albedoTexture as DynamicTexture))
        ) {
          mat.albedoTexture = null;
        }
      }
      mat.dispose(false, false);
    }
    rig.ownedMaterials.length = 0;

    if (!rig.rigRoot.isDisposed()) {
      rig.rigRoot.dispose(false, false);
    }
    rig.meshes.length = 0;
    rig.nonOpticBodyMeshes.length = 0;
  }

  private buildRig(
    loadout: WeaponLoadout,
    key: string,
    hasWeaponGlb: boolean,
    hasOpticGlb: boolean,
  ): CachedViewmodelRig {
    const spec = WEAPONS[loadout.weaponId];
    const isMelee = spec.weaponClass === 'melee';
    const optic = OPTICS[loadout.optic];
    const barrel = BARRELS[loadout.barrel];
    const camoSpec = WEAPON_CAMOS[loadout.camo ?? 'matte_black'] ?? WEAPON_CAMOS.matte_black;

    const rigRoot = new TransformNode(`fp_rig_${this.rigSeq++}_${loadout.weaponId}`, this.scene);
    rigRoot.parent = this.weaponPivot;

    const rigMeshes: AbstractMesh[] = [];
    const rigInsts: InstantiatedEntries[] = [];
    const rigProceduralMeshes: AbstractMesh[] = [];
    const rigOwnedMaterials: Material[] = [];
    const rigCamoTargets: ViewmodelCamoTarget[] = [];
    const seenCamoMats = new Set<PBRMaterial>();

    // Class-tuned COD/R6S/CS2 hipfire framing (knives raised & pulled inward so full gloved grip clears the MELEE HUD!)
    const hipPos = new Vector3(0.142, -0.120, -0.344);
    if (isMelee) {
      if (spec.meleeKind === 'hatchet') {
        hipPos.set(0.114, -0.072, -0.335);
      } else if (spec.meleeKind === 'karambit') {
        hipPos.set(0.088, -0.056, -0.265);
      } else if (spec.meleeKind === 'bayonet') {
        hipPos.set(0.098, -0.068, -0.295);
      } else {
        hipPos.set(0.090, -0.058, -0.275);
      }
    } else if (spec.weaponClass === 'sidearm') {
      hipPos.set(0.112, -0.098, -0.445);
    } else if (spec.weaponClass === 'machine_pistol') {
      hipPos.set(0.132, -0.118, -0.375);
    } else if (spec.weaponClass === 'sniper') {
      hipPos.set(0.148, -0.132, -0.33);
    } else if (spec.weaponClass === 'lmg') {
      hipPos.set(0.152, -0.138, -0.34);
    } else if (spec.weaponClass === 'shotgun') {
      hipPos.set(0.138, -0.118, -0.342);
    }

    const steelMat = this.sharedSteelMat;
    const opticBodyMat = this.sharedOpticBodyMat;
    const opticAntiGlareMat = this.sharedOpticAntiGlareMat;
    const gripMat = this.sharedGripMat;
    const sleeveMat = this.sharedSleeveMat;
    const cuffMat = this.sharedCuffMat;
    const gloveMat = this.sharedGloveMat;

    const addPart = (mesh: AbstractMesh, parent: TransformNode = rigRoot): AbstractMesh => {
      mesh.parent = parent;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.metadata = { isViewmodel: true, isWorldCollider: false };
      rigProceduralMeshes.push(mesh);
      rigMeshes.push(mesh);
      return mesh;
    };

    const weaponRel = `weapons/${loadout.weaponId}.glb`;
    const inst =
      hasWeaponGlb && this.assetRegistry
        ? this.assetRegistry.instantiate(weaponRel, `vm_${loadout.weaponId}`, true, true)
        : null;

    let rightGripSocketPos: Vector3 | null = null;
    let leftGripSocketPos: Vector3 | null = null;
    let usingEditedGlb = false;
    let hasEditedGloves = false;
    let meleeBladePivot: TransformNode | null = null;

    let boltCarrier!: TransformNode;
    let chargingHandle!: TransformNode;
    let magazine!: TransformNode;
    let trigger!: TransformNode;
    let muzzleSocket!: TransformNode;
    let ejectionPort!: TransformNode;
    let opticRailSocket!: TransformNode;
    let underbarrelSocket!: TransformNode;

    const melee1pScale =
      isMelee && (spec.meleeKind === 'bayonet' || spec.meleeKind === 'hatchet') ? 0.76 : 1.0;

    if (inst && inst.rootNodes.length > 0) {
      usingEditedGlb = true;
      rigInsts.push(inst);

      const glbRoot = inst.rootNodes[0] as TransformNode;
      if (isMelee) {
        meleeBladePivot = new TransformNode('fp_melee_blade_pivot', this.scene);
        meleeBladePivot.parent = rigRoot;
        meleeBladePivot.position.set(0, 0, 0);
        glbRoot.parent = meleeBladePivot;
      } else {
        glbRoot.parent = rigRoot;
      }
      glbRoot.position.set(0, 0, 0);
      if (melee1pScale !== 1.0) {
        glbRoot.scaling.set(melee1pScale, melee1pScale, melee1pScale);
      }

      const isAk = loadout.weaponId === 'ak_tac';
      const isShotgun = spec.weaponClass === 'shotgun';
      const isDarkTactical =
        spec.weaponClass === 'sidearm' || loadout.weaponId === 'mp7_sd' || loadout.weaponId === 'mp5_k';
      for (const m of glbRoot.getChildMeshes(false)) {
        m.isPickable = false;
        m.checkCollisions = false;
        m.metadata = { isViewmodel: true, isWorldCollider: false, weaponAssetId: loadout.weaponId };
        if (m.material instanceof PBRMaterial) {
          const mat = m.material;
          if (!rigOwnedMaterials.includes(mat)) {
            rigOwnedMaterials.push(mat);
          }
          mat.usePhysicalLightFalloff = false;
          const mLow = mat.name.toLowerCase();
          const isWalnutOrPolymer = mLow.includes('walnut') || mLow.includes('polymer') || mLow.includes('wood');
          const isChromeOrGlass = mLow.includes('chrome') || mLow.includes('glass') || mLow.includes('lens');
          if (mat.twoSidedLighting) {
            mat.twoSidedLighting = false;
          }
          const hasOrmMap = Boolean(mat.metallicTexture);
          const hasUv = m.isVerticesDataPresent('uv');

          // Configure factory-spec PBR baseline first so switching camo back to matte_black restores it identically!
          mat.environmentIntensity = isMelee
            ? 0.96
            : isWalnutOrPolymer
              ? 0.52
              : isDarkTactical
                ? 0.96
                : isShotgun
                  ? 0.74
                  : isAk
                    ? 0.62
                    : 0.68;
          mat.directIntensity = isMelee ? 1.14 : isWalnutOrPolymer ? 1.00 : isDarkTactical ? 1.18 : 1.06;
          mat.specularIntensity = isMelee
            ? 0.68
            : isWalnutOrPolymer
              ? 0.30
              : isDarkTactical
                ? 0.68
                : isShotgun
                  ? 0.55
                  : 0.48;
          if (!hasOrmMap && !isWalnutOrPolymer && !mLow.includes('chrome') && !isMelee) {
            mat.roughness = Math.max(0.32, Math.min(0.62, mat.roughness ?? 0.46));
            mat.metallic = Math.max(0.24, Math.min(0.76, mat.metallic ?? 0.54));
          }
          if (hasUv && !mat.albedoTexture && !mLow.includes('chrome') && this.gunmetalTex) {
            mat.albedoTexture = this.gunmetalTex;
          }
          if (isDarkTactical) {
            const c = mat.albedoColor;
            const lum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
            if (lum < 0.36) {
              mat.albedoColor = new Color3(
                Math.max(0.34, c.r * 1.45),
                Math.max(0.37, c.g * 1.48),
                Math.max(0.42, c.b * 1.54),
              );
            }
          } else if (!mat.albedoTexture) {
            const c = mat.albedoColor;
            const lum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
            if (lum < 0.22) {
              const boost = 0.26 / Math.max(0.06, lum);
              mat.albedoColor = new Color3(
                Math.min(0.42, Math.max(0.20, c.r * boost)),
                Math.min(0.44, Math.max(0.22, c.g * boost)),
                Math.min(0.48, Math.max(0.24, c.b * boost)),
              );
            }
          }

          if (!isChromeOrGlass && !seenCamoMats.has(mat)) {
            seenCamoMats.add(mat);
            rigCamoTargets.push({
              mat,
              origAlbedoTex: mat.albedoTexture,
              origAlbedoColor: mat.albedoColor ? mat.albedoColor.clone() : new Color3(1, 1, 1),
              origMetallicTex: mat.metallicTexture,
              origRoughness: mat.roughness,
              origMetallic: mat.metallic,
              origUseRoughAlpha: mat.useRoughnessFromMetallicTextureAlpha,
              origUseRoughGreen: mat.useRoughnessFromMetallicTextureGreen,
              origUseMetalBlue: mat.useMetallnessFromMetallicTextureBlue,
              origUseAoRed: mat.useAmbientOcclusionFromMetallicTextureRed,
              origEnvIntensity: mat.environmentIntensity,
              origDirectIntensity: mat.directIntensity,
              origSpecularIntensity: mat.specularIntensity,
              hasUv,
            });
          }
        }
        if (m.getTotalVertices() > 0) {
          // Standard AAA practice (COD/R6S): flip down M4 fixed front A-frame iron sight post in exact rigRoot space!
          // NOTE: m4_cqb.glb uses KHR_mesh_quantization (Int16 normalized), so we MUST call setVerticesData with Float32Array!
          if (loadout.weaponId === 'm4_cqb' && optic.id !== 'iron' && m instanceof Mesh) {
            rigRoot.computeWorldMatrix(true);
            m.computeWorldMatrix(true);
            const pivotInv = rigRoot.getWorldMatrix().clone().invert();
            const toPivot = m.getWorldMatrix().multiply(pivotInv);
            const toLocal = toPivot.clone().invert();
            const rawPos = m.getVerticesData('position', true, true);
            if (rawPos && rawPos.length >= 9) {
              const floatPos = new Float32Array(rawPos);
              const tmpLocal = new Vector3();
              const tmpPivot = new Vector3();
              let modified = false;
              for (let vi = 0; vi < floatPos.length; vi += 3) {
                tmpLocal.set(floatPos[vi], floatPos[vi + 1], floatPos[vi + 2]);
                Vector3.TransformCoordinatesToRef(tmpLocal, toPivot, tmpPivot);
                // Fold any forward sight/rail geometry ahead of optic (`z < -0.14`) down cleanly below ACOG objective rim
                if (tmpPivot.z < -0.14 && tmpPivot.y > 0.022 && Math.abs(tmpPivot.x) < 0.032) {
                  tmpPivot.y = 0.020;
                  Vector3.TransformCoordinatesToRef(tmpPivot, toLocal, tmpLocal);
                  floatPos[vi] = tmpLocal.x;
                  floatPos[vi + 1] = tmpLocal.y;
                  floatPos[vi + 2] = tmpLocal.z;
                  modified = true;
                }
              }
              if (modified) {
                m.makeGeometryUnique();
                m.setVerticesData('position', floatPos, false);
                m.refreshBoundingInfo(true);
              }
            }
          }
          rigMeshes.push(m);
        }
      }

      // Resolve all 8 Blender-authored surgical sockets + calibrated L/R hand grip sockets from GLB hierarchy
      const allNodes = [glbRoot, ...glbRoot.getChildTransformNodes(false)];
      const findOptionalSocket = (socketName: string): TransformNode | undefined =>
        allNodes.find(
          (n) =>
            n.name === socketName ||
            n.name.endsWith(`__${socketName}`) ||
            n.name.endsWith(`_${socketName}`),
        );
      const findSocket = (socketName: string, fallbackPos: Vector3): TransformNode => {
        const found = findOptionalSocket(socketName);
        if (found) {
          if (
            found.rotationQuaternion &&
            Math.abs(found.rotationQuaternion.x) < 1e-4 &&
            Math.abs(found.rotationQuaternion.y) < 1e-4 &&
            Math.abs(found.rotationQuaternion.z) < 1e-4
          ) {
            found.rotationQuaternion = null;
          }
          return found;
        }
        const fb = new TransformNode(socketName, this.scene);
        fb.parent = rigRoot;
        fb.position.copyFrom(fallbackPos);
        return fb;
      };

      boltCarrier = findSocket('bolt_carrier', new Vector3(0.023, 0.011, -0.03));
      chargingHandle = findSocket('charging_handle', new Vector3(-0.022, 0.02, -0.055));
      magazine = findSocket('magazine', new Vector3(0, -0.068, -0.085));
      trigger = findSocket('trigger', new Vector3(0, -0.028, -0.004));
      muzzleSocket = findSocket('muzzle_socket', new Vector3(0, 0.004, -0.44));
      ejectionPort = findSocket('ejection_port', new Vector3(0.028, 0.015, -0.05));
      opticRailSocket = findSocket('optic_rail_socket', new Vector3(0, 0.0345, -0.045));
      underbarrelSocket = findSocket('underbarrel_socket', new Vector3(0, -0.018, -0.22));
      const rgNode = findOptionalSocket('right_hand_grip');
      const lgNode = findOptionalSocket('left_hand_grip');
      if (rgNode) rightGripSocketPos = rgNode.position.clone();
      if (lgNode) leftGripSocketPos = lgNode.position.clone();

      if (!isMelee && muzzleSocket) {
        const mOff = getMuzzleMountOffset(loadout.weaponId);
        muzzleSocket.position.y += mOff.y;
        muzzleSocket.position.z += mOff.z;
      }
      if (!isMelee && opticRailSocket) {
        const oOff = getOpticMountOffset(loadout.weaponId);
        opticRailSocket.position.y += oOff.y;
        opticRailSocket.position.z += oOff.z;
      }

    } else {
      usingEditedGlb = false;
      const fb = this.buildProceduralFallbackBody(loadout, steelMat, rigRoot, rigOwnedMaterials, addPart);
      boltCarrier = fb.boltCarrier;
      chargingHandle = fb.chargingHandle;
      magazine = fb.magazine;
      trigger = fb.trigger;
      ejectionPort = fb.ejectionPort;
      muzzleSocket = fb.muzzleSocket;
      opticRailSocket = fb.opticRailSocket;
      underbarrelSocket = fb.underbarrelSocket;
    }

    const magRestPos = magazine.position.clone();
    const boltRestPos = boltCarrier.position.clone();
    const chRestPos = chargingHandle.position.clone();
    const triggerRestPos = trigger.position.clone();

    // Align ADS Y strictly to the optic's exact Blender-measured optical bore centerline (< 1px parallax!)
    const opticScale = optic.glbScale ?? 1.0;
    const adsRelayXyBoost =
      hasOpticGlb && optic.id === 'sniper_4_10x'
        ? 1.24
        : hasOpticGlb && (optic.id === 'lpvo_1_6x' || optic.id === 'scope_1_5x')
          ? 1.14
          : hasOpticGlb && optic.id === 'acog_2_5x'
            ? 1.12
            : 1.0;
    const localOpticalY =
      hasOpticGlb && optic.opticalCenterY !== undefined
        ? optic.opticalCenterY * (opticScale * adsRelayXyBoost) - 0.001
        : optic.adsYOffset - 0.036;
    const opticOpticalY = opticRailSocket.position.y + localOpticalY;
    const opticXOffset = opticRailSocket.position.x;
    const sidearmExtraRelief = spec.weaponClass === 'sidearm' ? -0.115 : 0.0;
    let adsZ = -0.27 + optic.eyeReliefOffsetZ + (spec.weaponClass === 'sidearm' ? -0.145 : 0.0);
    if (hasOpticGlb && optic.ocularZ !== undefined && optic.eyeReliefM !== undefined) {
      const desiredOcularWorldZ = -(optic.eyeReliefM - sidearmExtraRelief);
      adsZ = desiredOcularWorldZ - opticRailSocket.position.z - optic.ocularZ * opticScale;
      adsZ = Math.max(-0.46, Math.min(-0.04, adsZ));
    }
    const adsPos = new Vector3(-opticXOffset, -opticOpticalY, adsZ);

    // Mount sculpted swappable 1P muzzle devices (merged into <= 2 draw calls, matching Gunsmith hardware!)
    if (!isMelee && loadout.barrel !== 'standard') {
      const mParts: Mesh[] = [];
      const collar = MeshBuilder.CreateCylinder(
        'vm_muzzle_collar',
        { height: 0.012, diameter: 0.0175, tessellation: 14 },
        this.scene,
      );
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(0, 0, -0.006);
      mParts.push(collar);

      if (barrel.suppressor) {
        const can = MeshBuilder.CreateCylinder(
          'vm_sup_can',
          { height: Math.max(0.115, barrel.lengthOffset), diameter: 0.028, tessellation: 20 },
          this.scene,
        );
        can.rotation.x = Math.PI * 0.5;
        can.position.set(0, 0, -Math.max(0.064, barrel.lengthOffset * 0.55));
        mParts.push(can);

        const qdBand = MeshBuilder.CreateCylinder(
          'vm_sup_qd',
          { height: 0.018, diameter: 0.0305, tessellation: 20 },
          this.scene,
        );
        qdBand.rotation.x = Math.PI * 0.5;
        qdBand.position.set(0, 0, -0.018);
        mParts.push(qdBand);

        const bore = MeshBuilder.CreateCylinder(
          'vm_sup_bore',
          { height: 0.004, diameter: 0.011, tessellation: 12 },
          this.scene,
        );
        bore.rotation.x = Math.PI * 0.5;
        bore.position.set(0, 0, -Math.max(0.122, barrel.lengthOffset + 0.008));
        bore.material = opticAntiGlareMat;
        addPart(bore, muzzleSocket);
      } else if (loadout.barrel === 'flash_hider') {
        const base = MeshBuilder.CreateCylinder(
          'vm_fh_base',
          { height: 0.014, diameter: 0.0165, tessellation: 14 },
          this.scene,
        );
        base.rotation.x = Math.PI * 0.5;
        base.position.set(0, 0, -0.016);
        mParts.push(base);
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2 + Math.PI * 0.25;
          const prong = MeshBuilder.CreateBox(
            `vm_fh_prong_${k}`,
            { width: 0.0030, height: 0.0030, depth: 0.032 },
            this.scene,
          );
          prong.position.set(Math.cos(ang) * 0.0060, Math.sin(ang) * 0.0060, -0.036);
          mParts.push(prong);
        }
      } else if (loadout.barrel === 'compensator') {
        const comp = MeshBuilder.CreateBox(
          'vm_comp_body',
          { width: 0.018, height: 0.016, depth: 0.042 },
          this.scene,
        );
        comp.position.set(0, 0, -0.030);
        mParts.push(comp);
        for (const pz of [-0.022, -0.036]) {
          const port = MeshBuilder.CreateBox(
            `vm_comp_port_${pz}`,
            { width: 0.0190, height: 0.0070, depth: 0.0072 },
            this.scene,
          );
          port.position.set(0, 0, pz);
          port.material = opticAntiGlareMat;
          addPart(port, muzzleSocket);
        }
      } else {
        const spine = MeshBuilder.CreateCylinder(
          'vm_brake_spine',
          { height: 0.044, diameter: 0.014, tessellation: 14 },
          this.scene,
        );
        spine.rotation.x = Math.PI * 0.5;
        spine.position.set(0, 0, -0.030);
        mParts.push(spine);
        for (const bz of [-0.020, -0.034, -0.048]) {
          const baf = MeshBuilder.CreateBox(
            `vm_brake_baf_${bz}`,
            { width: 0.023, height: 0.0155, depth: 0.0044 },
            this.scene,
          );
          baf.position.set(0, 0, bz);
          mParts.push(baf);
        }
      }

      for (const mp of mParts) mp.bakeCurrentTransformIntoVertices();
      const mergedMuzzle = Mesh.MergeMeshes(mParts, true, true, undefined, false, false);
      if (mergedMuzzle) {
        mergedMuzzle.name = `vm_barrel_${loadout.barrel}`;
        mergedMuzzle.material = barrel.suppressor ? opticBodyMat : steelMat;
        addPart(mergedMuzzle, muzzleSocket);
      }
    }

    let muzzleFlashMesh: AbstractMesh | null = null;
    let opticReticleMat: StandardMaterial | null = null;
    let opticReticleMesh: AbstractMesh | null = null;
    let opticGlbRoot: TransformNode | null = null;
    let opticGlbBaseScale = 1.0;
    let opticOcularZ = 0;
    let opticOpticalCenterY = 0;
    let opticAdsRelay = false;
    let opticAdsXyBoost = 1.0;
    let opticAdsMinZRatio = 0.05;
    let opticThrowLever: TransformNode | null = null;

    if (!isMelee) {
      const flashZ = -Math.max(0.028, barrel.lengthOffset + 0.022);
      const flashFront = MeshBuilder.CreatePlane('vm_mf_front', { size: 0.14 }, this.scene);
      flashFront.position.set(0, 0, flashZ);
      const flashSideH = MeshBuilder.CreatePlane('vm_mf_h', { width: 0.17, height: 0.085 }, this.scene);
      flashSideH.rotation.y = Math.PI * 0.5;
      flashSideH.position.set(0, 0, flashZ - 0.055);
      const flashSideV = MeshBuilder.CreatePlane('vm_mf_v', { width: 0.17, height: 0.085 }, this.scene);
      flashSideV.rotation.x = Math.PI * 0.5;
      flashSideV.rotation.y = Math.PI * 0.5;
      flashSideV.position.set(0, 0, flashZ - 0.055);
      for (const p of [flashFront, flashSideH, flashSideV]) p.bakeCurrentTransformIntoVertices();
      const flash = Mesh.MergeMeshes([flashFront, flashSideH, flashSideV], true, true, undefined, false, false)!;
      flash.name = 'vm_muzzle_flash';
      flash.material = this.sharedMuzzleFlashMat;
      flash.setEnabled(false);
      muzzleFlashMesh = addPart(flash, muzzleSocket);

      const opticBuild = this.buildOpticHousing(
        optic,
        loadout.reticleColor,
        opticRailSocket,
        muzzleSocket,
        opticBodyMat,
        steelMat,
        opticAntiGlareMat,
        rigInsts,
        rigMeshes,
        addPart,
      );
      opticReticleMat = opticBuild.opticReticleMat;
      opticReticleMesh = opticBuild.opticReticleMesh;
      opticGlbRoot = opticBuild.opticGlbRoot;
      opticGlbBaseScale = opticBuild.opticGlbBaseScale;
      opticOcularZ = opticBuild.opticOcularZ;
      opticOpticalCenterY = opticBuild.opticOpticalCenterY;
      opticAdsRelay = opticBuild.opticAdsRelay;
      opticAdsXyBoost = opticBuild.opticAdsXyBoost;
      opticAdsMinZRatio = opticBuild.opticAdsMinZRatio;
      opticThrowLever = opticBuild.opticThrowLever;
    }

    // Mount swappable foregrip onto underbarrel_socket using unified weaponData mount offsets (exact 1:1 parity with Gunsmith!)
    const underPos = underbarrelSocket.position;
    let leftHandGripPos =
      leftGripSocketPos?.clone() ?? new Vector3(-0.002, underPos.y - 0.004, underPos.z);

    const isPumpShotgun = loadout.weaponId === 'm870_breach' || loadout.weaponId === 'super_shorty';
    const hasNativeGrip = NATIVE_FOREGRIP_WEAPONS.has(loadout.weaponId);
    if (!isMelee && loadout.grip === 'vertical_grip') {
      if (hasNativeGrip && leftGripSocketPos) {
        leftHandGripPos = leftGripSocketPos.clone();
      } else if (!hasNativeGrip) {
        const vgOff = getVerticalGripMountOffset(loadout.weaponId);
        const railY = vgOff.y;
        const railZ = vgOff.z;
        const mountCollar = MeshBuilder.CreateBox(
          'vm_vgrip_collar',
          { width: 0.022, height: 0.012, depth: 0.044 },
          this.scene,
        );
        mountCollar.position.set(0, railY - 0.004, railZ);
        const shaft = MeshBuilder.CreateCylinder(
          'vm_vgrip_shaft',
          { diameterTop: 0.022, diameterBottom: 0.019, height: 0.064, tessellation: 14 },
          this.scene,
        );
        shaft.position.set(0, railY - 0.040, railZ);
        const cap = MeshBuilder.CreateCylinder(
          'vm_vgrip_cap',
          { diameterTop: 0.020, diameterBottom: 0.017, height: 0.008, tessellation: 14 },
          this.scene,
        );
        cap.position.set(0, railY - 0.074, railZ);
        for (const p of [mountCollar, shaft, cap]) p.bakeCurrentTransformIntoVertices();
        const vgrip = Mesh.MergeMeshes([mountCollar, shaft, cap], true, true, undefined, false, false)!;
        vgrip.name = 'vm_vertical_grip';
        vgrip.material = gripMat;
        addPart(vgrip, underbarrelSocket);
        leftHandGripPos = new Vector3(0.0, underPos.y + railY - 0.036, underPos.z + railZ + 0.004);
      }
    } else if (!isMelee && loadout.grip === 'angled_grip' && !hasNativeGrip) {
      const agInst =
        this.assetRegistry?.hasContainer('optics/grip_angled.glb')
          ? this.assetRegistry.instantiate('optics/grip_angled.glb', 'vm_afg2_grip', false, true)
          : null;
      const afgOff = getAfg2MountOffset(loadout.weaponId);
      if (agInst && agInst.rootNodes.length > 0) {
        rigInsts.push(agInst);
        const agRoot = agInst.rootNodes[0] as TransformNode;
        agRoot.parent = underbarrelSocket;
        agRoot.position.set(0, afgOff.y, afgOff.z);
        agRoot.rotationQuaternion = null;
        agRoot.rotation.set(0, 0, 0);
        agRoot.scaling.set(1, 1, 1);
        for (const gm of agRoot.getChildMeshes(false)) {
          gm.isPickable = false;
          gm.checkCollisions = false;
          gm.metadata = { isViewmodel: true, isWorldCollider: false };
          if (gm.material instanceof PBRMaterial) {
            gm.material.usePhysicalLightFalloff = false;
            if (gm.material.sheen.isEnabled) gm.material.sheen.isEnabled = false;
            if (gm.material.anisotropy.isEnabled) gm.material.anisotropy.isEnabled = false;
            gm.material.environmentIntensity = 0.72;
            gm.material.directIntensity = 1.15;
          }
          if (gm.getTotalVertices() > 0) {
            rigMeshes.push(gm);
          }
        }
        leftHandGripPos = new Vector3(0.0, underPos.y + afgOff.y - 0.016, underPos.z + afgOff.z);
      } else {
        const vgOff = getVerticalGripMountOffset(loadout.weaponId);
        const agrip = MeshBuilder.CreateBox(
          'vm_angled_grip',
          { width: 0.022, height: 0.016, depth: 0.078 },
          this.scene,
        );
        agrip.position.set(0, vgOff.y - 0.008, vgOff.z);
        agrip.rotation.x = 0.22;
        agrip.material = gripMat;
        addPart(agrip, underbarrelSocket);
        leftHandGripPos = new Vector3(0.0, underPos.y + vgOff.y - 0.012, underPos.z + vgOff.z + 0.004);
      }
    }

    // Mount sculpted Blender-edited Sketchfab 1P tactical gloves via QUANTIZE-SAFE arm pivots!
    const rightHandPos =
      rightGripSocketPos?.clone() ??
      new Vector3(0.004, triggerRestPos.y - 0.024, triggerRestPos.z + 0.020);
    const glovesInst = this.assetRegistry?.instantiate('viewmodel/fp_gloves.glb', 'vm_gloves', false) ?? null;

    if (glovesInst && glovesInst.rootNodes.length > 0) {
      hasEditedGloves = true;
      rigInsts.push(glovesInst);
      const glovesRoot = glovesInst.rootNodes[0] as TransformNode;
      glovesRoot.parent = rigRoot;
      glovesRoot.position.set(0, 0, 0);

      for (const m of glovesRoot.getChildMeshes(false)) {
        m.isPickable = false;
        m.checkCollisions = false;
        m.metadata = { isViewmodel: true, isWorldCollider: false, isEditedGloves: true };
        if (m.material instanceof PBRMaterial) {
          m.material.usePhysicalLightFalloff = false;
          const isSleeve = m.material.name.includes('CombatSleeve');
          m.material.environmentIntensity = isSleeve ? 0.62 : 0.78;
          m.material.directIntensity = isSleeve ? 1.18 : 1.06;
          if (isSleeve) {
            m.material.roughness = 0.86;
            m.material.metallic = 0.0;
            m.material.specularIntensity = 0.18;
            m.material.albedoColor = new Color3(0.95, 0.96, 0.92);
            if (this.sleeveTex) {
              m.material.albedoTexture = this.sleeveTex;
            }
          }
        }
        if (m.getTotalVertices() > 0) {
          rigMeshes.push(m);
        }
      }

      const gloveNodes = [glovesRoot, ...glovesRoot.getChildTransformNodes(false)];
      const rightPivot = gloveNodes.find((n) => n.name.includes('right_arm_pivot'));
      const leftPivot = gloveNodes.find((n) => n.name.includes('left_arm_pivot'));
      const armScale = isMelee ? 0.88 : spec.weaponClass === 'sidearm' ? 0.86 : 0.93;

      if (rightPivot) {
        rightPivot.rotationQuaternion = null;
        const rightFinalPos = rightHandPos.clone();
        if (isPumpShotgun) {
          rightFinalPos.set(
            0.024,
            Math.min(-0.044, rightHandPos.y - 0.008),
            Math.max(0.068, rightHandPos.z + 0.022),
          );
          rightPivot.position.copyFrom(rightFinalPos);
          rightPivot.rotation.set(0.22, 0.36, -0.18);
          rightPivot.scaling.set(0.88, 0.88, 0.88);
        } else if (isMelee) {
          const isHatchet = spec.meleeKind === 'hatchet';
          const isBayonet = spec.meleeKind === 'bayonet';
          const isKarambit = spec.meleeKind === 'karambit';
          const sx = rightFinalPos.x * melee1pScale;
          const sy = rightFinalPos.y * melee1pScale;
          const sz = rightFinalPos.z * melee1pScale;
          rightPivot.position.set(
            sx + (isHatchet ? -0.008 : isBayonet ? 0.004 : 0.004),
            sy + (isHatchet ? -0.014 : isBayonet ? -0.008 : -0.004),
            sz + (isHatchet ? 0.022 : isBayonet ? 0.032 : isKarambit ? 0.004 : 0.014),
          );
          rightPivot.rotation.set(
            isHatchet ? 0.30 : isBayonet ? 0.05 : 0.05,
            isHatchet ? 0.24 : isBayonet ? 0.10 : 0.12,
            isHatchet ? -0.26 : -0.06,
          );
          rightPivot.scaling.set(armScale * 0.94, armScale * 0.90, armScale * 2.35);
        } else {
          rightFinalPos.y += spec.weaponClass === 'sidearm' ? 0.004 : 0.011;
          rightFinalPos.z -= spec.weaponClass === 'sidearm' ? 0.0 : 0.013;
          rightPivot.position.copyFrom(rightFinalPos);
          rightPivot.rotation.set(
            spec.weaponClass === 'sidearm' ? -0.02 : 0.01,
            spec.weaponClass === 'sidearm' ? -0.04 : 0.06,
            spec.weaponClass === 'sidearm' ? 0.02 : -0.02,
          );
          rightPivot.scaling.set(armScale, armScale * 0.94, armScale);
        }
      }
      if (leftPivot) {
        if (isMelee) {
          leftPivot.setEnabled(false);
        } else {
          leftPivot.rotationQuaternion = null;
          const leftFinalPos = leftHandGripPos.clone();
          if (isPumpShotgun) {
            leftFinalPos.y -= 0.008;
            leftFinalPos.z += 0.014;
          }
          leftPivot.position.copyFrom(leftFinalPos);
          leftPivot.rotation.set(
            spec.weaponClass === 'sidearm' ? 0.02 : 0.06,
            spec.weaponClass === 'sidearm' ? -0.02 : 0.09,
            spec.weaponClass === 'sidearm' ? 0.02 : 0.08,
          );
          leftPivot.scaling.set(armScale * 0.96, armScale * 0.86, armScale);
        }
      }
    } else {
      hasEditedGloves = false;
      const rightShoulderPos = new Vector3(0.15, -0.22, 0.29);
      const rightGlove = MeshBuilder.CreateBox(
        'vm_right_glove',
        { width: 0.044, height: 0.056, depth: 0.062 },
        this.scene,
      );
      rightGlove.position.copyFrom(rightHandPos);
      rightGlove.material = gloveMat;
      addPart(rightGlove, rigRoot);
      this.buildConnectedLimb('vm_right_arm', rightHandPos, rightShoulderPos, 0.048, sleeveMat, cuffMat, addPart, rigRoot);

      if (!isMelee) {
        const leftGlove = MeshBuilder.CreateBox(
          'vm_left_glove',
          { width: 0.048, height: 0.050, depth: 0.062 },
          this.scene,
        );
        leftGlove.position.copyFrom(leftHandGripPos);
        leftGlove.material = gloveMat;
        addPart(leftGlove, rigRoot);
        const leftElbowPos = new Vector3(-0.24, -0.26, 0.12);
        this.buildConnectedLimb('vm_left_arm', leftHandGripPos, leftElbowPos, 0.048, sleeveMat, cuffMat, addPart, rigRoot);
      }
    }

    const nonOpticBodyMeshes: AbstractMesh[] = [];
    for (let i = 0; i < rigMeshes.length; i++) {
      const m = rigMeshes[i];
      if (
        m.metadata?.opticAssetId === undefined &&
        m !== opticReticleMesh &&
        m !== muzzleFlashMesh
      ) {
        nonOpticBodyMeshes.push(m);
      }
    }

    const rig: CachedViewmodelRig = {
      key,
      weaponId: loadout.weaponId,
      appliedCamoId: 'matte_black',
      rigRoot,
      meshes: rigMeshes,
      nonOpticBodyMeshes,
      insts: rigInsts,
      ownedProceduralMeshes: rigProceduralMeshes,
      ownedMaterials: rigOwnedMaterials,
      camoTargets: rigCamoTargets,
      boltCarrier,
      chargingHandle,
      magazine,
      trigger,
      muzzleSocket,
      ejectionPort,
      opticRailSocket,
      underbarrelSocket,
      magRestPos,
      boltRestPos,
      chRestPos,
      triggerRestPos,
      hipPos,
      adsPos,
      muzzleFlashMesh,
      opticReticleMat,
      opticReticleMesh,
      opticGlbRoot,
      opticGlbBaseScale,
      opticOcularZ,
      opticOpticalCenterY,
      opticAdsRelay,
      opticAdsXyBoost,
      opticAdsMinZRatio,
      opticThrowLever,
      balisongHandleL: null,
      balisongHandleR: null,
      meleeBladePivot,
      usingEditedGlb,
      hasEditedGloves,
    };

    if (camoSpec.id !== 'matte_black') {
      this.applyCamoToRig(rig, camoSpec);
    }

    return rig;
  }

  private buildProceduralFallbackBody(
    loadout: WeaponLoadout,
    steelMat: PBRMaterial,
    rigRoot: TransformNode,
    rigOwnedMaterials: Material[],
    addPart: (mesh: AbstractMesh, parent?: TransformNode) => AbstractMesh,
  ): {
    boltCarrier: TransformNode;
    chargingHandle: TransformNode;
    magazine: TransformNode;
    trigger: TransformNode;
    ejectionPort: TransformNode;
    muzzleSocket: TransformNode;
    opticRailSocket: TransformNode;
    underbarrelSocket: TransformNode;
  } {
    const spec = WEAPONS[loadout.weaponId];
    const dims = spec.modelDimensions;
    const bodyMat = this.makePbr('vm_body_mat', dims.bodyColor, 0.40, 0.62);
    const accentMat = this.makePbr('vm_accent_mat', dims.accentColor, 0.54, 0.24);
    rigOwnedMaterials.push(bodyMat, accentMat);

    const upper = MeshBuilder.CreateBox(
      'vm_upper_receiver',
      { width: 0.044, height: 0.044, depth: dims.receiverLen },
      this.scene,
    );
    upper.position.set(0, 0.008, -dims.receiverLen * 0.25);
    upper.material = bodyMat;
    addPart(upper, rigRoot);

    const rail = MeshBuilder.CreateBox(
      'vm_top_rail',
      { width: 0.022, height: 0.007, depth: dims.receiverLen * 0.92 },
      this.scene,
    );
    rail.position.set(0, 0.033, -dims.receiverLen * 0.28);
    rail.material = steelMat;
    addPart(rail, rigRoot);

    const handguardLen = dims.barrelLen * 0.70;
    const handguardCenterZ = -dims.receiverLen * 0.75 - handguardLen * 0.45;
    const handguard = MeshBuilder.CreateBox(
      'vm_handguard',
      { width: 0.038, height: 0.032, depth: handguardLen },
      this.scene,
    );
    handguard.position.set(0, -0.004, handguardCenterZ);
    handguard.material = accentMat;
    addPart(handguard, rigRoot);

    const barrelStartZ = -dims.receiverLen * 0.75;
    const barrelMesh = MeshBuilder.CreateCylinder(
      'vm_barrel',
      { diameter: 0.016, height: dims.barrelLen, tessellation: 12 },
      this.scene,
    );
    barrelMesh.rotation.x = Math.PI * 0.5;
    barrelMesh.position.set(0, -0.003, barrelStartZ - dims.barrelLen * 0.5);
    barrelMesh.material = steelMat;
    addPart(barrelMesh, rigRoot);

    const boltCarrier = new TransformNode('bolt_carrier', this.scene);
    boltCarrier.parent = rigRoot;
    boltCarrier.position.set(0.023, 0.011, -0.03);

    const chargingHandle = new TransformNode('charging_handle', this.scene);
    chargingHandle.parent = rigRoot;
    chargingHandle.position.set(-0.028, 0.020, -0.06);

    const magazine = new TransformNode('magazine', this.scene);
    magazine.parent = rigRoot;
    magazine.position.set(0, -0.068, -0.085);

    const trigger = new TransformNode('trigger', this.scene);
    trigger.parent = rigRoot;
    trigger.position.set(0, -0.028, -0.004);

    const ejectionPort = new TransformNode('ejection_port', this.scene);
    ejectionPort.parent = rigRoot;
    ejectionPort.position.set(0.032, 0.015, -0.05);

    const muzzleSocket = new TransformNode('muzzle_socket', this.scene);
    muzzleSocket.parent = rigRoot;
    muzzleSocket.position.set(0, -0.003, barrelStartZ - dims.barrelLen);

    const opticRailSocket = new TransformNode('optic_rail_socket', this.scene);
    opticRailSocket.parent = rigRoot;
    opticRailSocket.position.set(0, 0.036, -0.045);

    const underbarrelSocket = new TransformNode('underbarrel_socket', this.scene);
    underbarrelSocket.parent = rigRoot;
    underbarrelSocket.position.set(0, -0.014, handguardCenterZ - 0.015);

    return {
      boltCarrier,
      chargingHandle,
      magazine,
      trigger,
      ejectionPort,
      muzzleSocket,
      opticRailSocket,
      underbarrelSocket,
    };
  }

  private buildConnectedLimb(
    name: string,
    handPos: Vector3,
    elbowPos: Vector3,
    diameter: number,
    sleeveMat: PBRMaterial,
    cuffMat: PBRMaterial,
    addPart: (mesh: AbstractMesh, parent?: TransformNode) => AbstractMesh,
    parentNode: TransformNode,
  ): void {
    const diff = elbowPos.subtract(handPos);
    const totalLen = diff.length();
    if (totalLen < 0.05) return;
    const dir = diff.scale(1 / totalLen);

    const wristLen = Math.min(0.055, totalLen * 0.25);
    const wrist = MeshBuilder.CreateBox(
      `${name}_wrist`,
      { width: diameter * 0.92, height: diameter * 0.88, depth: wristLen },
      this.scene,
    );
    wrist.position.copyFrom(handPos.add(dir.scale(wristLen * 0.5)));
    wrist.lookAt(elbowPos);
    wrist.material = cuffMat;
    addPart(wrist, parentNode);

    const sleeveLen = totalLen - wristLen * 0.7;
    const sleeve = MeshBuilder.CreateBox(
      `${name}_sleeve`,
      { width: diameter * 1.15, height: diameter * 1.08, depth: sleeveLen },
      this.scene,
    );
    sleeve.position.copyFrom(handPos.add(dir.scale(wristLen * 0.7 + sleeveLen * 0.5)));
    sleeve.lookAt(elbowPos);
    sleeve.material = sleeveMat;
    addPart(sleeve, parentNode);
  }

  private getOrCreateReticleMaterial(
    optic: OpticSpec,
    reticleColor: WeaponLoadout['reticleColor'],
    invertY: boolean,
    initialAlpha: number,
  ): StandardMaterial {
    const retColorHex = reticleColor
      ? RETICLE_COLORS[reticleColor]?.hex ?? optic.reticleColor
      : optic.reticleColor;
    const key = `${optic.id}|${retColorHex}|${invertY ? 1 : 0}`;
    let mat = this.reticleMatCache.get(key);
    if (!mat) {
      let tex = this.reticleTexCache.get(key);
      if (!tex) {
        tex = this.createReticleTexture(optic, retColorHex, invertY);
        this.reticleTexCache.set(key, tex);
      }
      mat = new StandardMaterial(`vm_optic_reticle_mat_${optic.id}_${reticleColor ?? 'def'}`, this.scene);
      mat.emissiveTexture = tex;
      mat.opacityTexture = tex;
      mat.diffuseColor = Color3.Black();
      mat.specularColor = Color3.Black();
      mat.disableLighting = true;
      mat.backFaceCulling = false;
      this.reticleMatCache.set(key, mat);
    }
    mat.alpha = initialAlpha;
    return mat;
  }

  private buildOpticHousing(
    optic: OpticSpec,
    reticleColor: WeaponLoadout['reticleColor'],
    opticRailSocket: TransformNode,
    muzzleSocket: TransformNode,
    bodyMat: PBRMaterial,
    steelMat: PBRMaterial,
    antiGlareMat: PBRMaterial,
    rigInsts: InstantiatedEntries[],
    rigMeshes: AbstractMesh[],
    addPart: (mesh: AbstractMesh, parent?: TransformNode) => AbstractMesh,
  ): {
    opticReticleMat: StandardMaterial | null;
    opticReticleMesh: AbstractMesh | null;
    opticGlbRoot: TransformNode | null;
    opticGlbBaseScale: number;
    opticOcularZ: number;
    opticOpticalCenterY: number;
    opticAdsRelay: boolean;
    opticAdsXyBoost: number;
    opticAdsMinZRatio: number;
    opticThrowLever: TransformNode | null;
  } {
    const result = {
      opticReticleMat: null as StandardMaterial | null,
      opticReticleMesh: null as AbstractMesh | null,
      opticGlbRoot: null as TransformNode | null,
      opticGlbBaseScale: 1.0,
      opticOcularZ: 0,
      opticOpticalCenterY: 0,
      opticAdsRelay: false,
      opticAdsXyBoost: 1.0,
      opticAdsMinZRatio: 0.05,
      opticThrowLever: null as TransformNode | null,
    };

    // Optical axis sits at local Y = centerY above opticRailSocket
    const centerY = optic.adsYOffset - 0.036;
    const hw = optic.housingWidth * 0.5;
    const hh = optic.housingHeight * 0.5;

    if (optic.id === 'iron') {
      const rearZ = 0.022;
      const rearPostH = Math.max(0.011, centerY * 0.95);
      const leftPost = MeshBuilder.CreateBox(
        'vm_iron_rear_l',
        { width: 0.0040, height: rearPostH, depth: 0.0085 },
        this.scene,
      );
      leftPost.position.set(-0.0080, centerY - rearPostH * 0.36, rearZ);
      leftPost.material = steelMat;
      addPart(leftPost, opticRailSocket);

      const rightPost = MeshBuilder.CreateBox(
        'vm_iron_rear_r',
        { width: 0.0040, height: rearPostH, depth: 0.0085 },
        this.scene,
      );
      rightPost.position.set(0.0080, centerY - rearPostH * 0.36, rearZ);
      rightPost.material = steelMat;
      addPart(rightPost, opticRailSocket);

      for (const side of [-1, 1]) {
        const rearDot = MeshBuilder.CreateSphere(
          side < 0 ? 'vm_iron_dot_l' : 'vm_iron_dot_r',
          { diameter: 0.0036, segments: 8 },
          this.scene,
        );
        rearDot.position.set(side * 0.0080, centerY, rearZ + 0.0044);
        rearDot.material = this.sharedTritiumRearMat;
        addPart(rearDot, opticRailSocket);
      }

      const localMuzzleZ = muzzleSocket.position.z - opticRailSocket.position.z;
      const frontZ = Math.max(-0.22, Math.min(-0.075, localMuzzleZ + 0.018));
      const frontPostH = Math.max(0.011, centerY * 0.95);
      const frontPost = MeshBuilder.CreateBox(
        'vm_iron_front_post',
        { width: 0.0036, height: frontPostH, depth: 0.0050 },
        this.scene,
      );
      frontPost.position.set(0, centerY - frontPostH * 0.36, frontZ);
      frontPost.material = steelMat;
      addPart(frontPost, opticRailSocket);

      const frontTip = MeshBuilder.CreateSphere(
        'vm_iron_front_tip',
        { diameter: 0.0042, segments: 8 },
        this.scene,
      );
      frontTip.position.set(0, centerY, frontZ + 0.0026);
      frontTip.material = this.sharedTritiumFrontMat;
      addPart(frontTip, opticRailSocket);
      return result;
    }

    // Mount real Blender-surgerized CC-BY Sketchfab tactical optic GLB directly onto optic_rail_socket!
    if (optic.glbRel && this.assetRegistry?.hasContainer(optic.glbRel)) {
      const optInst = this.assetRegistry.instantiate(optic.glbRel, `vm_opt_${optic.id}`, false, true);
      if (optInst && optInst.rootNodes.length > 0) {
        rigInsts.push(optInst);
        const optRoot = optInst.rootNodes[0] as TransformNode;
        const optScale = optic.glbScale ?? 1.0;
        const isMagnifiedGlb =
          optic.id === 'scope_1_5x' ||
          optic.id === 'acog_2_5x' ||
          optic.id === 'lpvo_1_6x' ||
          optic.id === 'sniper_4_10x';
        optRoot.parent = opticRailSocket;
        // Seat 1mm firmly onto rail top so there is ZERO floating air gap from any angle!
        optRoot.position.set(0, -0.001, 0);
        optRoot.rotationQuaternion = null;
        optRoot.rotation.set(0, 0, 0);
        optRoot.scaling.set(optScale, optScale, optScale);
        for (const om of optRoot.getChildMeshes(false)) {
          om.isPickable = false;
          om.checkCollisions = false;
          om.metadata = { isViewmodel: true, isWorldCollider: false, opticAssetId: optic.id };
          if (om.material instanceof PBRMaterial) {
            om.material.usePhysicalLightFalloff = false;
            if (isMagnifiedGlb) {
              om.material.environmentIntensity = 0.42;
              om.material.directIntensity = 0.86;
              om.material.specularIntensity = 0.24;
            } else {
              om.material.environmentIntensity = 0.72;
              om.material.directIntensity = 1.04;
            }
          }
          if (om.getTotalVertices() > 0) {
            rigMeshes.push(om);
          }
        }

        result.opticGlbRoot = optRoot;
        result.opticGlbBaseScale = optScale;
        result.opticOcularZ = optic.ocularZ ?? 0.04;
        result.opticOpticalCenterY = optic.opticalCenterY ?? 0.030;
        result.opticAdsRelay = isMagnifiedGlb;
        result.opticAdsXyBoost =
          optic.id === 'sniper_4_10x'
            ? 1.24
            : optic.id === 'lpvo_1_6x' || optic.id === 'scope_1_5x'
              ? 1.14
              : optic.id === 'acog_2_5x'
                ? 1.12
                : 1.0;
        result.opticAdsMinZRatio =
          optic.id === 'sniper_4_10x'
            ? 0.042
            : optic.id === 'lpvo_1_6x'
              ? 0.045
              : 0.055;

        const exactCenterY = (optic.opticalCenterY ?? 0.030) * optScale - 0.001;
        const retRadius = (optic.reticleRadius ?? 0.014) * optScale;
        const isRectWindow = optic.id === 'holo' || optic.id === 'reflex';
        const isVariableScope = optic.id === 'lpvo_1_6x' || optic.id === 'sniper_4_10x';
        const lens = isRectWindow
          ? MeshBuilder.CreatePlane(
              'vm_optic_reticle_lens',
              { width: retRadius * 2.0, height: retRadius * 2.0 },
              this.scene,
            )
          : MeshBuilder.CreateDisc(
              'vm_optic_reticle_lens',
              { radius: retRadius, tessellation: 48 },
              this.scene,
            );
        const ocularScaled = (optic.ocularZ ?? 0.04) * optScale;
        const retZ = isRectWindow ? 0.0 : isVariableScope ? ocularScaled - 0.0035 : ocularScaled * 0.25;
        lens.position.set(0, exactCenterY, retZ);
        const lensMat = this.getOrCreateReticleMaterial(optic, reticleColor, isRectWindow, 0.0);
        result.opticReticleMat = lensMat;
        lens.material = lensMat;
        result.opticReticleMesh = addPart(lens, opticRailSocket);
        return result;
      }
    }

    // Batch static optic housing pieces by material (steel vs rubberized body vs ultra-matte anti-glare deck) into <= 3 draw calls!
    const steelParts: Mesh[] = [];
    const bodyParts: Mesh[] = [];
    const antiGlareParts: Mesh[] = [];
    const flushOpticBatches = () => {
      for (const [label, list, mat] of [
        ['vm_optic_steel_batch', steelParts, steelMat] as const,
        ['vm_optic_body_batch', bodyParts, bodyMat] as const,
        ['vm_optic_antiglare_batch', antiGlareParts, antiGlareMat] as const,
      ]) {
        if (list.length === 1) {
          list[0].material = mat;
          addPart(list[0], opticRailSocket);
        } else if (list.length > 1) {
          for (const m of list) m.bakeCurrentTransformIntoVertices();
          const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
          if (merged) {
            merged.name = label;
            merged.material = mat;
            addPart(merged, opticRailSocket);
          }
        }
      }
    };

    // Shared low-profile slotted Picatinny QD rail clamp with machined cross-slots seated flush at Y = 0
    const mountQdRailClamp = (depth: number, width = 0.022) => {
      const clampH = 0.0062;
      const clamp = MeshBuilder.CreateBox(
        'vm_optic_qd_clamp',
        { width, height: clampH, depth },
        this.scene,
      );
      clamp.position.set(0, clampH * 0.5, -0.002);
      antiGlareParts.push(clamp);

      // Machined MIL-STD-1913 Picatinny rail teeth catching subtle directional highlights behind and ahead of mount
      const railSpan = Math.max(depth + 0.052, 0.092);
      const slotPitch = 0.010;
      const toothCount = Math.floor(railSpan / slotPitch);
      for (let ti = 0; ti < toothCount; ti++) {
        const tz = 0.030 - ti * slotPitch;
        const tooth = MeshBuilder.CreateBox(
          `vm_pic_tooth_${ti}`,
          { width: 0.0195, height: 0.0020, depth: 0.0050 },
          this.scene,
        );
        tooth.position.set(0, 0.0004, tz);
        antiGlareParts.push(tooth);
      }

      const lever = MeshBuilder.CreateBox(
        'vm_optic_qd_lever',
        { width: 0.0020, height: 0.0042, depth: depth * 0.48 },
        this.scene,
      );
      lever.position.set(-width * 0.5 - 0.0008, clampH * 0.50, 0.004);
      steelParts.push(lever);

      for (const bz of [-depth * 0.28, depth * 0.28]) {
        const bolt = MeshBuilder.CreateCylinder(
          'vm_optic_rail_bolt',
          { diameter: 0.0040, height: width + 0.003, tessellation: 8 },
          this.scene,
        );
        bolt.rotation.z = Math.PI * 0.5;
        bolt.position.set(0, clampH * 0.5, bz - 0.002);
        steelParts.push(bolt);
      }
      return clampH;
    };

    const isLpvo = optic.id === 'lpvo_1_6x';
    const isSniperScope = optic.id === 'sniper_4_10x';
    const isVariableScope = isLpvo || isSniperScope;
    const isMagnifiedTube =
      optic.id === 'scope_1_5x' || optic.id === 'acog_2_5x' || isVariableScope;
    const isMicroTubeDot = optic.id === 'red_dot';

    if (isMagnifiedTube || isMicroTubeDot) {
      const isAcog = optic.id === 'acog_2_5x';
      const rRearIn = isSniperScope
        ? 0.0268
        : isLpvo
          ? 0.0230
          : isAcog
            ? 0.0176
            : optic.id === 'scope_1_5x'
              ? 0.0172
              : 0.0132;
      const rRearOut = rRearIn + (isMicroTubeDot ? 0.0022 : 0.0022);
      const rMidOut = isMicroTubeDot ? rRearOut - 0.0002 : rRearIn + 0.0020;
      const rFrontIn = isSniperScope
        ? 0.0332
        : isLpvo
          ? 0.0268
          : isAcog
            ? 0.0206
            : optic.id === 'scope_1_5x'
              ? 0.0196
              : 0.0144;
      const rFrontOut = rFrontIn + (isMicroTubeDot ? 0.0022 : 0.0022);
      const yRear = isSniperScope
        ? 0.048
        : isLpvo
          ? 0.044
          : isAcog
            ? 0.036
            : optic.id === 'scope_1_5x'
              ? 0.032
              : 0.018;
      const yFront = isSniperScope
        ? -0.104
        : isLpvo
          ? -0.088
          : isAcog
            ? -0.072
            : optic.id === 'scope_1_5x'
              ? -0.060
              : -0.022;

      const clampH = mountQdRailClamp(
        isSniperScope ? 0.095 : isLpvo ? 0.078 : isMicroTubeDot ? 0.032 : 0.056,
        0.021,
      );
      const tubeBottomY = centerY - rMidOut;
      const postH = Math.max(0.003, tubeBottomY - clampH);

      if (isAcog) {
        const riserBody = MeshBuilder.CreateBox(
          'vm_acog_ta51_riser',
          { width: 0.018, height: Math.max(0.003, postH - 0.001), depth: 0.050 },
          this.scene,
        );
        riserBody.position.set(0, clampH + Math.max(0.003, postH - 0.001) * 0.5, -0.006);
        bodyParts.push(riserBody);

        const cradle = MeshBuilder.CreateBox(
          'vm_acog_cradle',
          { width: 0.021, height: 0.0044, depth: 0.050 },
          this.scene,
        );
        cradle.position.set(0, tubeBottomY - 0.0024, -0.006);
        steelParts.push(cradle);
      } else {
        const ringZs = isSniperScope
          ? [-0.036, 0.014]
          : isLpvo
            ? [-0.032, 0.012]
            : isMicroTubeDot
              ? [-0.008, 0.006]
              : [-0.024, 0.010];
        for (const rz of ringZs) {
          const post = MeshBuilder.CreateBox(
            'vm_scope_ring_post',
            { width: 0.013, height: postH, depth: 0.0095 },
            this.scene,
          );
          post.position.set(0, clampH + postH * 0.5, rz);
          steelParts.push(post);

          const collarR = rMidOut + 0.0016;
          const collar = MeshBuilder.CreateTorus(
            'vm_scope_ring_collar',
            { diameter: collarR * 2, thickness: 0.0030, tessellation: 24 },
            this.scene,
          );
          collar.rotation.x = Math.PI * 0.5;
          collar.position.set(0, centerY, rz);
          steelParts.push(collar);
        }
      }

      const profile = isMicroTubeDot
        ? [
            new Vector3(rRearIn, yRear, 0),
            new Vector3(rRearOut + 0.0010, yRear, 0),
            new Vector3(rRearOut + 0.0010, yRear - 0.005, 0),
            new Vector3(rRearOut, yRear - 0.006, 0),
            new Vector3(rFrontOut, yFront + 0.005, 0),
            new Vector3(rFrontOut + 0.0010, yFront + 0.004, 0),
            new Vector3(rFrontOut + 0.0010, yFront, 0),
            new Vector3(rFrontIn, yFront, 0),
            new Vector3(rRearIn, yRear, 0),
          ]
        : [
            new Vector3(rRearIn, yRear, 0),
            new Vector3(rRearOut + 0.0012, yRear, 0),
            new Vector3(rRearOut + 0.0012, yRear - 0.014, 0),
            new Vector3(rMidOut, yRear - 0.020, 0),
            new Vector3(rMidOut, yFront + 0.028, 0),
            new Vector3(rFrontOut, yFront + 0.012, 0),
            new Vector3(rFrontOut + 0.0012, yFront + 0.008, 0),
            new Vector3(rFrontOut + 0.0012, yFront, 0),
            new Vector3(rFrontIn, yFront, 0),
            new Vector3(rFrontIn, yFront + 0.012, 0),
            new Vector3(rRearIn, yFront + 0.028, 0),
            new Vector3(rRearIn, yRear, 0),
          ];
      const scopeTube = MeshBuilder.CreateLathe(
        'vm_scope_tube',
        {
          shape: profile,
          tessellation: 48,
          sideOrientation: Mesh.DOUBLESIDE,
        },
        this.scene,
      );
      scopeTube.rotation.x = Math.PI * 0.5;
      scopeTube.position.set(0, centerY, -0.004);
      bodyParts.push(scopeTube);

      const elevH = isVariableScope ? 0.0085 : isMicroTubeDot ? 0.0060 : 0.0065;
      const topTurret = MeshBuilder.CreateCylinder(
        'vm_scope_elev_turret',
        { diameter: isVariableScope ? 0.0115 : isMicroTubeDot ? 0.0072 : 0.0090, height: elevH, tessellation: 16 },
        this.scene,
      );
      topTurret.position.set(0, centerY + rMidOut + elevH * 0.5 - 0.0004, -0.010);
      steelParts.push(topTurret);

      const windH = isVariableScope ? 0.0080 : isMicroTubeDot ? 0.0055 : 0.0060;
      const sideTurret = MeshBuilder.CreateCylinder(
        'vm_scope_wind_turret',
        { diameter: isVariableScope ? 0.0108 : isMicroTubeDot ? 0.0068 : 0.0082, height: windH, tessellation: 16 },
        this.scene,
      );
      sideTurret.rotation.z = Math.PI * 0.5;
      sideTurret.position.set(rMidOut + windH * 0.5 - 0.0004, centerY, -0.010);
      steelParts.push(sideTurret);

      if (isVariableScope) {
        const paraH = 0.0075;
        const parallaxTurret = MeshBuilder.CreateCylinder(
          'vm_scope_parallax_turret',
          { diameter: 0.0105, height: paraH, tessellation: 16 },
          this.scene,
        );
        parallaxTurret.rotation.z = Math.PI * 0.5;
        parallaxTurret.position.set(-(rMidOut + paraH * 0.5 - 0.0004), centerY, -0.010);
        steelParts.push(parallaxTurret);
      }

      flushOpticBatches();

      // Animated rotating magnification ring + throw-lever for scroll-wheel variable optics!
      if (isVariableScope) {
        const leverPivot = new TransformNode('vm_optic_throw_lever', this.scene);
        leverPivot.parent = opticRailSocket;
        leverPivot.position.set(0, centerY, -0.004 + yRear - 0.016);
        const knurlRing = MeshBuilder.CreateTorus(
          'vm_zoom_knurl_ring',
          { diameter: rRearOut * 2 + 0.0028, thickness: 0.0034, tessellation: 28 },
          this.scene,
        );
        knurlRing.rotation.x = Math.PI * 0.5;
        knurlRing.material = steelMat;
        addPart(knurlRing, leverPivot);
        const leverPin = MeshBuilder.CreateCylinder(
          'vm_zoom_lever_pin',
          { diameter: 0.0042, height: 0.013, tessellation: 10 },
          this.scene,
        );
        leverPin.position.set(0, rRearOut + 0.006, 0);
        leverPin.material = steelMat;
        addPart(leverPin, leverPivot);
        result.opticThrowLever = leverPivot;
      }

      if (isAcog) {
        const fiber = MeshBuilder.CreateCylinder(
          'vm_acog_fiber',
          { diameter: 0.0024, height: 0.032, tessellation: 12 },
          this.scene,
        );
        fiber.rotation.x = Math.PI * 0.5;
        fiber.position.set(0, centerY + rMidOut + 0.0014, -0.032);
        fiber.material = this.sharedAcogFiberMat;
        addPart(fiber, opticRailSocket);
      }

      const lensRadius = rRearIn * 0.99;
      const lens = MeshBuilder.CreateDisc(
        'vm_optic_reticle_lens',
        { radius: lensRadius, tessellation: 48 },
        this.scene,
      );
      lens.position.set(0, centerY, isVariableScope ? 0.018 : -0.006);
      const lensMat = this.getOrCreateReticleMaterial(optic, reticleColor, false, 0.14);
      result.opticReticleMat = lensMat;
      lens.material = lensMat;
      result.opticReticleMesh = addPart(lens, opticRailSocket);
      return result;
    }

    // Sleek EOTech EXPS3 / Open Reflex 1X: ultra-matte anti-glare lower deck (ZERO white specular bar in ADS!) + slim beveled armor hood
    const isHolo = optic.id === 'holo';
    const frameDepth = isHolo ? 0.024 : 0.010;
    const clampH = mountQdRailClamp(isHolo ? 0.048 : 0.032, 0.020);
    const windowBottomY = centerY - hh;
    const deckH = Math.max(0.0036, windowBottomY - clampH);
    const wallThick = isHolo ? 0.00165 : 0.00135;

    const baseDeck = MeshBuilder.CreateBox(
      'vm_optic_base',
      { width: optic.housingWidth + wallThick * 2.0, height: deckH, depth: isHolo ? 0.036 : 0.026 },
      this.scene,
    );
    baseDeck.position.set(0, clampH + deckH * 0.5 - 0.0006, isHolo ? -0.004 : -0.002);
    antiGlareParts.push(baseDeck);

    if (isHolo) {
      // Sleek matte forward CR123A battery cowl strictly BELOW windowBottomY using anti-glare finish
      const battH = Math.min(0.0068, clampH + deckH - 0.0025);
      const battHousing = MeshBuilder.CreateBox(
        'vm_holo_battery_box',
        { width: optic.housingWidth * 0.78, height: battH, depth: 0.020 },
        this.scene,
      );
      battHousing.position.set(0, clampH + battH * 0.28, -0.029);
      battHousing.rotation.x = 0.08;
      antiGlareParts.push(battHousing);

      const battCap = MeshBuilder.CreateCylinder(
        'vm_holo_battery_cap',
        { diameter: 0.0072, height: 0.0042, tessellation: 12 },
        this.scene,
      );
      battCap.rotation.z = Math.PI * 0.5;
      battCap.position.set(optic.housingWidth * 0.40, clampH + battH * 0.28, -0.031);
      steelParts.push(battCap);
    }

    // Slim watertight chamfered armor hood (thin sight pillars keep wide-open R6S/COD ADS peripheral visibility!)
    const topDrop = isHolo ? 0.0020 : 0;
    const sideH = optic.housingHeight * 0.86 - topDrop;
    const bevelLen = 0.0112;
    for (const side of [-1, 1]) {
      const cheek = MeshBuilder.CreateBox(
        side < 0 ? 'vm_optic_l' : 'vm_optic_r',
        { width: wallThick, height: sideH, depth: frameDepth },
        this.scene,
      );
      cheek.position.set(side * (hw + wallThick * 0.5), windowBottomY + sideH * 0.5 - 0.0005, 0);
      bodyParts.push(cheek);

      const bevel = MeshBuilder.CreateBox(
        side < 0 ? 'vm_optic_bevel_l' : 'vm_optic_bevel_r',
        { width: wallThick * 1.32, height: bevelLen, depth: frameDepth },
        this.scene,
      );
      bevel.position.set(side * (hw - 0.0009), centerY + hh - topDrop - 0.0009, 0);
      bevel.rotation.z = side * Math.PI * 0.25;
      bodyParts.push(bevel);

      if (isHolo) {
        // Signature EOTech EXPS3 secondary outer aluminum protective roll-cage cowl (2mm offset)
        const outerWall = MeshBuilder.CreateBox(
          side < 0 ? 'vm_holo_shroud_l' : 'vm_holo_shroud_r',
          { width: 0.0014, height: sideH * 0.94, depth: frameDepth * 0.84 },
          this.scene,
        );
        outerWall.position.set(side * (hw + wallThick + 0.0020), windowBottomY + sideH * 0.49, -0.001);
        bodyParts.push(outerWall);
      }
    }

    const topArch = MeshBuilder.CreateBox(
      'vm_optic_top',
      { width: optic.housingWidth - 0.0020, height: wallThick * 1.08, depth: frameDepth },
      this.scene,
    );
    topArch.position.set(0, centerY + hh - topDrop + wallThick * 0.42, 0);
    bodyParts.push(topArch);

    if (isHolo) {
      const outerTop = MeshBuilder.CreateBox(
        'vm_holo_shroud_top',
        { width: optic.housingWidth + wallThick * 2.4, height: 0.0014, depth: frameDepth * 0.84 },
        this.scene,
      );
      outerTop.position.set(0, centerY + hh - topDrop + wallThick + 0.0020, -0.001);
      bodyParts.push(outerTop);
    }

    // Subtle matte protective hood ribs & metallic windage screw (batched with zero extra glare!)
    for (const side of [-1, 1]) {
      const rib = MeshBuilder.CreateBox(
        side < 0 ? 'vm_optic_rib_l' : 'vm_optic_rib_r',
        { width: 0.0012, height: sideH * 0.68, depth: frameDepth * 0.60 },
        this.scene,
      );
      rib.position.set(side * (hw + wallThick + (isHolo ? 0.0030 : 0.0004)), windowBottomY + sideH * 0.44, -0.001);
      antiGlareParts.push(rib);
    }
    const windDial = MeshBuilder.CreateCylinder(
      'vm_optic_wind_dial',
      { diameter: 0.0046, height: 0.0028, tessellation: 10 },
      this.scene,
    );
    windDial.rotation.z = Math.PI * 0.5;
    windDial.position.set(hw + wallThick + (isHolo ? 0.0040 : 0.0015), windowBottomY + 0.004, -0.004);
    steelParts.push(windDial);

    const rearBtnRow = MeshBuilder.CreateBox(
      'vm_optic_rear_ctrl',
      { width: optic.housingWidth * 0.50, height: 0.0030, depth: 0.0028 },
      this.scene,
    );
    rearBtnRow.position.set(0, clampH + deckH * 0.48, isHolo ? 0.015 : 0.011);
    antiGlareParts.push(rearBtnRow);

    flushOpticBatches();

    const lens = MeshBuilder.CreatePlane(
      'vm_optic_reticle_lens',
      { width: optic.housingWidth * 0.94, height: optic.housingHeight * 0.94 },
      this.scene,
    );
    lens.position.set(0, centerY, -0.002);
    const lensMat = this.getOrCreateReticleMaterial(optic, reticleColor, true, 0.14);
    result.opticReticleMat = lensMat;
    lens.material = lensMat;
    result.opticReticleMesh = addPart(lens, opticRailSocket);
    return result;
  }

  private createAnodizedMetalTexture(): DynamicTexture {
    const tex = new DynamicTexture('vm_anodized_metal_tex', { width: 256, height: 256 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#a4aab2';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle directional CNC brushed-aluminum streaks + parkerized micro-grain
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let y = 0; y < 256; y += 2) {
      const v = 148 + Math.floor(rand() * 28);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(0, y, 256, 2);
    }
    for (let i = 0; i < 2400; i++) {
      const x = Math.floor(rand() * 256);
      const y = Math.floor(rand() * 256);
      const v = 122 + Math.floor(rand() * 64);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.28)`;
      ctx.fillRect(x, y, 2, 1);
    }
    // Subtle machined panel bevel lines & recessed Allen screw heads
    ctx.strokeStyle = 'rgba(42, 46, 52, 0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 248, 248);
    ctx.strokeStyle = 'rgba(215, 224, 234, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(6, 6, 244, 244);

    tex.uScale = 2;
    tex.vScale = 2;
    tex.update(true);
    return tex;
  }

  private createCombatSleeveTexture(): DynamicTexture {
    const tex = new DynamicTexture('vm_combat_sleeve_tex', { width: 256, height: 256 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    // Crye G3 Ranger-Olive tactical BDU ripstop base (harmonized with tan-olive mechanix gloves)
    ctx.fillStyle = '#384036';
    ctx.fillRect(0, 0, 256, 256);

    // Angular shattered MultiCam / Digital BDU fabric polygons (zero stretched oval blobs!)
    const camoPolys: Array<{ col: string; pts: Array<[number, number]> }> = [
      { col: '#262b26', pts: [[0, 12], [58, 4], [84, 38], [52, 64], [8, 52]] },
      { col: '#555a48', pts: [[96, 8], [174, 0], [198, 44], [154, 72], [108, 48]] },
      { col: '#232825', pts: [[182, 42], [256, 28], [256, 92], [204, 102], [170, 74]] },
      { col: '#69644e', pts: [[24, 92], [104, 82], [132, 126], [88, 152], [16, 134]] },
      { col: '#292e29', pts: [[134, 106], [218, 96], [244, 150], [186, 174], [122, 146]] },
      { col: '#4c5241', pts: [[0, 168], [76, 156], [110, 202], [68, 244], [0, 224]] },
      { col: '#242926', pts: [[116, 186], [204, 178], [238, 226], [176, 256], [102, 242]] },
      { col: '#625e49', pts: [[196, 148], [256, 138], [256, 204], [212, 212]] },
    ];
    for (const poly of camoPolys) {
      ctx.fillStyle = poly.col;
      ctx.beginPath();
      poly.pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
    }

    // Fine micro-splinter digital fabric grain
    let seed = 4201;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 420; i++) {
      const x = Math.floor(rand() * 32) * 8;
      const y = Math.floor(rand() * 32) * 8;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(20,24,20,0.22)' : i % 3 === 1 ? 'rgba(116,112,88,0.16)' : 'rgba(42,48,40,0.20)';
      ctx.fillRect(x, y, 8, 4);
    }

    // Crisp woven ripstop square micro-grid
    ctx.strokeStyle = 'rgba(235, 240, 225, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 256; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }

    // Subtle fabric fold shadows + highlight creases
    for (let k = 0; k < 5; k++) {
      const yBase = 36 + k * 46;
      ctx.strokeStyle = 'rgba(10, 12, 11, 0.34)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, yBase);
      ctx.quadraticCurveTo(128, yBase - 12, 256, yBase + 6);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(218, 220, 200, 0.10)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, yBase + 3);
      ctx.quadraticCurveTo(128, yBase - 9, 256, yBase + 9);
      ctx.stroke();
    }

    // Twin double-stitched Cordura sleeve seam
    ctx.strokeStyle = 'rgba(215, 220, 198, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(122, 0);
    ctx.lineTo(122, 256);
    ctx.moveTo(132, 0);
    ctx.lineTo(132, 256);
    ctx.stroke();
    ctx.setLineDash([]);

    tex.uScale = 1.8;
    tex.vScale = 1.8;
    tex.update(true);
    return tex;
  }

  private createMuzzleFlashTexture(): DynamicTexture {
    const tex = new DynamicTexture('vm_muzzle_flash_tex', { width: 128, height: 128 }, this.scene, false);
    tex.hasAlpha = true;
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 128, 128);
    const cx = 64;
    const cy = 64;

    // 4-point tactical flash-hider starburst + white-hot core
    const spikes = 6;
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < spikes; i++) {
      ctx.rotate((Math.PI * 2) / spikes);
      const grad = ctx.createLinearGradient(0, 0, 58, 0);
      grad.addColorStop(0.0, 'rgba(255, 250, 224, 0.98)');
      grad.addColorStop(0.32, 'rgba(255, 198, 92, 0.82)');
      grad.addColorStop(0.75, 'rgba(255, 118, 28, 0.34)');
      grad.addColorStop(1.0, 'rgba(255, 76, 12, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(58, 0);
      ctx.lineTo(0, 10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const core = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26);
    core.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
    core.addColorStop(0.45, 'rgba(255, 222, 130, 0.85)');
    core.addColorStop(1.0, 'rgba(255, 140, 30, 0.0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fill();

    tex.update(true);
    return tex;
  }

  private createWeaponCamoTexture(camo: WeaponCamoSpec): DynamicTexture {
    const tex = new DynamicTexture(`vm_camo_${camo.id}`, { width: 256, height: 256 }, this.scene, true);
    tex.gammaSpace = false;
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    const toLinearCss = (rgb: [number, number, number]): string =>
      `rgb(${Math.round(Math.pow(rgb[0], 2.2) * 255)}, ${Math.round(Math.pow(rgb[1], 2.2) * 255)}, ${Math.round(Math.pow(rgb[2], 2.2) * 255)})`;
    ctx.fillStyle = toLinearCss(camo.baseRgb);
    ctx.fillRect(0, 0, 256, 256);

    const acc = toLinearCss(camo.accentRgb);
    if (camo.pattern === 'digital') {
      for (let i = 0; i < 180; i++) {
        const x = ((i * 53) % 32) * 8;
        const y = ((i * 37) % 32) * 8;
        const w = (1 + (i % 4)) * 8;
        const h = (1 + ((i * 3) % 3)) * 8;
        ctx.fillStyle = i % 3 === 0 ? acc : i % 3 === 1 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.18)';
        ctx.fillRect(x, y, w, h);
      }
    } else if (camo.pattern === 'carbon') {
      ctx.fillStyle = acc;
      for (let y = 0; y < 256; y += 8) {
        for (let x = 0; x < 256; x += 8) {
          if (((x + y) / 8) % 2 === 0) {
            ctx.fillRect(x, y, 6, 4);
          } else {
            ctx.fillStyle = 'rgba(255,255,255,0.10)';
            ctx.fillRect(x, y + 4, 5, 3);
            ctx.fillStyle = acc;
          }
        }
      }
    } else if (camo.pattern === 'hex') {
      ctx.strokeStyle = acc;
      ctx.lineWidth = 2.5;
      const r = 14;
      const hStep = r * 1.732;
      for (let row = -1; row < 14; row++) {
        for (let col = -1; col < 14; col++) {
          const cx = col * r * 1.5;
          const cy = row * hStep + (col % 2 === 0 ? 0 : hStep * 0.5);
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3;
            const px = cx + Math.cos(a) * r;
            const py = cy + Math.sin(a) * r;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
    } else if (camo.pattern === 'brushed') {
      for (let y = 0; y < 256; y += 2) {
        ctx.fillStyle = y % 4 === 0 ? 'rgba(255,245,200,0.14)' : 'rgba(60,42,10,0.10)';
        ctx.fillRect(0, y, 256, 1);
      }
    } else {
      for (let i = 0; i < 240; i++) {
        const x = (i * 71) % 256;
        const y = (i * 43) % 256;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(x, y, 8, 2);
      }
    }
    tex.update(false);
    return tex;
  }

  private createReticleTexture(optic: OpticSpec, retColorHex: string, invertY: boolean): DynamicTexture {
    // High-definition 512x512 optical reticle texture (crisp sharp Mil-Dot / FFP stadia at 1080p/4K!)
    const tex = new DynamicTexture(`reticle_${optic.id}`, { width: 512, height: 512 }, this.scene, false);
    tex.hasAlpha = true;
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 512, 512);
    ctx.save();
    ctx.scale(2, 2); // Draw cleanly in 256x256 logical space at 2x retina pixel sharpness!

    // 100% crystal-clear unobstructed glass — ZERO translucent smudge rings around optic edges!
    const cx = 128;
    const cy = 128;
    if (!invertY) {
      // Strictly clip all circular scope duplex bars inside the clear optical bore aperture (0px bezel bleed!)
      ctx.beginPath();
      ctx.arc(cx, cy, 120, 0, Math.PI * 2);
      ctx.clip();
    }
    ctx.strokeStyle = retColorHex;
    ctx.fillStyle = retColorHex;
    ctx.lineWidth = 4;

    if (optic.reticleStyle === 'dot') {
      const grad = ctx.createRadialGradient(cx, cy, 3, cx, cy, 24);
      grad.addColorStop(0.0, retColorHex);
      grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.24)');
      grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = retColorHex;
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.0, 0, Math.PI * 2);
      ctx.fill();
    } else if (optic.reticleStyle === 'triangle') {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - 12, cy + 16);
      ctx.lineTo(cx + 12, cy + 16);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (optic.reticleStyle === 'holo_ring') {
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 44);
      ctx.lineTo(cx, cy - 28);
      ctx.moveTo(cx, cy + 28);
      ctx.lineTo(cx, cy + 44);
      ctx.moveTo(cx - 44, cy);
      ctx.lineTo(cx - 28, cy);
      ctx.moveTo(cx + 28, cy);
      ctx.lineTo(cx + 44, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (optic.reticleStyle === 'cross_1_5') {
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 94, cy);
      ctx.lineTo(cx - 26, cy);
      ctx.moveTo(cx + 26, cy);
      ctx.lineTo(cx + 94, cy);
      ctx.moveTo(cx, cy + 26);
      ctx.lineTo(cx, cy + 94);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (optic.reticleStyle === 'acog_chevron') {
      ctx.strokeStyle = 'rgba(10, 14, 18, 0.94)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(cx - 114, cy);
      ctx.lineTo(cx - 18, cy);
      ctx.moveTo(cx + 18, cy);
      ctx.lineTo(cx + 114, cy);
      ctx.moveTo(cx, cy + 16);
      ctx.lineTo(cx, cy + 112);
      for (let d = 32; d <= 84; d += 16) {
        const w = 14 - d * 0.09;
        ctx.moveTo(cx - w, cy + d);
        ctx.lineTo(cx + w, cy + d);
      }
      ctx.stroke();

      ctx.strokeStyle = retColorHex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy + 11);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + 11, cy + 11);
      ctx.stroke();
    } else if (optic.reticleStyle === 'lpvo_ffp') {
      // Vortex Razor FFP LPVO: bold outer duplex bars + crisp high-contrast BDC drop ladder + illuminated horseshoe & center dot
      ctx.strokeStyle = 'rgba(6, 10, 14, 0.96)';
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.moveTo(cx - 126, cy);
      ctx.lineTo(cx - 66, cy);
      ctx.moveTo(cx + 66, cy);
      ctx.lineTo(cx + 126, cy);
      ctx.moveTo(cx, cy + 72);
      ctx.lineTo(cx, cy + 126);
      ctx.stroke();

      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx - 66, cy);
      ctx.lineTo(cx - 28, cy);
      ctx.moveTo(cx + 28, cy);
      ctx.lineTo(cx + 66, cy);
      ctx.moveTo(cx, cy + 26);
      ctx.lineTo(cx, cy + 120);
      ctx.moveTo(cx, cy - 120);
      ctx.lineTo(cx, cy - 36);
      for (let d = 36; d <= 96; d += 15) {
        const w = Math.max(6, 18 - d * 0.10);
        ctx.moveTo(cx - w, cy + d);
        ctx.lineTo(cx + w, cy + d);
      }
      for (const hx of [-62, -44, 44, 62]) {
        ctx.moveTo(cx + hx, cy - 5.5);
        ctx.lineTo(cx + hx, cy + 5.5);
      }
      ctx.stroke();

      ctx.strokeStyle = retColorHex;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.arc(cx, cy, 22, -Math.PI * 0.78, Math.PI * 0.22);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 22, Math.PI * 0.78, Math.PI * 1.22);
      ctx.stroke();
      ctx.fillStyle = retColorHex;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (optic.reticleStyle === 'sniper_mil') {
      // Precision Nightforce / Horus Mil-Dot Sniper Reticle (512x512 crisp duplex posts, legible mil-dots & illuminated center cross!)
      ctx.strokeStyle = 'rgba(4, 8, 12, 0.98)';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(cx - 128, cy);
      ctx.lineTo(cx - 68, cy);
      ctx.moveTo(cx + 68, cy);
      ctx.lineTo(cx + 128, cy);
      ctx.moveTo(cx, cy + 72);
      ctx.lineTo(cx, cy + 128);
      ctx.moveTo(cx, cy - 128);
      ctx.lineTo(cx, cy - 74);
      ctx.stroke();

      // Subtle bright contrast backing behind inner etched hairlines so Mil-Dot stadia remain crystal-clear in dark rooms!
      ctx.strokeStyle = 'rgba(240, 248, 255, 0.22)';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(cx - 68, cy);
      ctx.lineTo(cx + 68, cy);
      ctx.moveTo(cx, cy - 74);
      ctx.lineTo(cx, cy + 72);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(6, 10, 14, 0.98)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - 68, cy);
      ctx.lineTo(cx + 68, cy);
      ctx.moveTo(cx, cy - 74);
      ctx.lineTo(cx, cy + 72);
      for (const m of [-56, -42, -28, -14, 14, 28, 42, 56]) {
        ctx.moveTo(cx + m, cy - 4.8);
        ctx.lineTo(cx + m, cy + 4.8);
      }
      for (let d = 14; d <= 68; d += 14) {
        const span = 7 + d * 0.26;
        ctx.moveTo(cx - span, cy + d);
        ctx.lineTo(cx + span, cy + d);
      }
      ctx.stroke();

      // Crisp etched mil-dot nodes along horizontal windage axis
      ctx.fillStyle = 'rgba(6, 10, 14, 0.98)';
      for (const m of [-56, -42, -28, -14, 14, 28, 42, 56]) {
        ctx.beginPath();
        ctx.arc(cx + m, cy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Illuminated crisp center aiming cross + glowing white-hot pinpoint
      ctx.strokeStyle = retColorHex;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy);
      ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx, cy + 12);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    tex.update(invertY);
    return tex;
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
    mat.environmentIntensity = 0.85;
    return mat;
  }

  public update(input: ViewmodelAnimInput): void {
    const {
      dt,
      adsAlpha,
      isSprinting,
      isSliding = false,
      isFiring = false,
      leanAlpha = 0,
      isMoving,
      speedHoriz,
      reloadProgress,
      isDryReload,
      inspectProgress,
      meleeMode = 'quick',
      meleeComboIndex = 0,
      equipProgress = 1,
      boltCycleProgress = 0,
      opticZoomAlpha = 0,
    } = input;

    const spec = WEAPONS[this.currentLoadout.weaponId];
    const isMelee = spec.weaponClass === 'melee';
    const meleeKind = spec.meleeKind;

    // Silky frame-rate-independent exponential smoothing for stance, sprint, lean, and sway transitions!
    const bobWeight = (isMoving && !isSliding ? Math.min(1, speedHoriz / 4.6) : 0) * (1 - adsAlpha * 0.90);
    this.bobPhase += dt * (isMoving ? 4.4 + speedHoriz * 1.48 : 1.55);
    const bobX = Math.cos(this.bobPhase) * 0.0075 * bobWeight;
    const bobY =
      Math.abs(Math.sin(this.bobPhase)) * -0.0085 * bobWeight +
      Math.sin(this.bobPhase * 0.5) * 0.0014 * (1 - adsAlpha);

    const swayGain = 1 - adsAlpha * 0.86;
    const swayAlpha = 1 - Math.exp(-14 * dt);
    this.swaySmoothX += (input.swayX * swayGain - this.swaySmoothX) * swayAlpha;
    this.swaySmoothY += (input.swayY * swayGain - this.swaySmoothY) * swayAlpha;

    const targetTacStance = !isMelee && (isSliding || (isSprinting && isFiring)) && reloadProgress === 0 ? 1 - adsAlpha : 0;
    const targetSprint = isSprinting && !isFiring && !isSliding && reloadProgress === 0 ? 1 - adsAlpha : 0;
    const blendRate = 1 - Math.exp(-15 * dt);
    this.tacStanceSmooth += (targetTacStance - this.tacStanceSmooth) * blendRate;
    this.sprintSmooth += (targetSprint - this.sprintSmooth) * blendRate;
    this.leanSmooth += (leanAlpha - this.leanSmooth) * (1 - Math.exp(-18 * dt));

    const tacStanceBlend = this.tacStanceSmooth;
    const sprintBlend = this.sprintSmooth;

    const baseX = this.hipPos.x + (this.adsPos.x - this.hipPos.x) * adsAlpha;
    const baseY = this.hipPos.y + (this.adsPos.y - this.hipPos.y) * adsAlpha;
    const baseZ = this.hipPos.z + (this.adsPos.z - this.hipPos.z) * adsAlpha;

    let posX = baseX + (this.sprintPos.x - baseX) * sprintBlend - tacStanceBlend * 0.048 + bobX + this.swaySmoothX;
    let posY = baseY + (this.sprintPos.y - baseY) * sprintBlend + tacStanceBlend * 0.014 + bobY + this.swaySmoothY;
    let posZ = baseZ + (this.sprintPos.z - baseZ) * sprintBlend + tacStanceBlend * 0.025 + input.recoilKickZ;

    const hipWeight = (1 - adsAlpha) * (1 - sprintBlend);
    // Per-melee idle stance character (distinct carry angles & weight feel)
    let meleeIdleRotX = 0;
    let meleeIdleRotY = isMelee ? 0.22 : 0.036;
    let meleeIdleRotZ = isMelee ? 0.16 : -0.022;
    if (isMelee && meleeKind === 'karambit') {
      // Reverse-grip talon poised low & slightly curved inward with subtle finger-ring sway
      meleeIdleRotX = 0.08 + Math.sin(this.bobPhase * 0.65) * 0.03;
      meleeIdleRotY = 0.34;
      meleeIdleRotZ = 0.28 + Math.cos(this.bobPhase * 0.5) * 0.025;
    } else if (isMelee && meleeKind === 'bayonet') {
      // Upright military saber-grip combat hold
      meleeIdleRotX = -0.04;
      meleeIdleRotY = 0.16;
      meleeIdleRotZ = 0.06;
    } else if (isMelee && meleeKind === 'butterfly') {
      // Nimble high-ready Balisong poise
      meleeIdleRotX = 0.04;
      meleeIdleRotY = 0.26 + Math.sin(this.bobPhase * 0.8) * 0.035;
      meleeIdleRotZ = 0.18;
    } else if (isMelee && meleeKind === 'hatchet') {
      // Heavy breaching tomahawk cocked slightly rearward with shoulder weight
      posX += 0.024 * hipWeight;
      posY -= 0.012 * hipWeight;
      meleeIdleRotX = 0.14;
      meleeIdleRotY = 0.12;
      meleeIdleRotZ = -0.14;
    }

    let rotX =
      input.recoilKickPitch * (1 - adsAlpha * 0.35) +
      hipWeight * meleeIdleRotX -
      sprintBlend * (isMelee ? (meleeKind === 'hatchet' ? 0.24 : 0.10) : 0.22) -
      this.swaySmoothY * 1.15;
    let rotY = hipWeight * meleeIdleRotY + sprintBlend * (isMelee ? 0.22 : 0.38) - this.swaySmoothX * 2.1;
    let rotZ =
      hipWeight * meleeIdleRotZ +
      sprintBlend * (isMelee && meleeKind === 'hatchet' ? -0.32 : -0.16) +
      tacStanceBlend * 0.36 +
      this.leanSmooth * (1 - adsAlpha) * 0.09 +
      this.swaySmoothX * 1.35;

    const meleeProgress = input.meleeProgress ?? 0;
    let bladeRotX = 0;
    let bladeRotY = 0;
    let bladeRotZ = 0;

    // Smooth bespoke weapon draw / equip sweep (4 unique melee draws — blade spins isolated on meleeBladePivot!)
    // Skipped immediately when a melee swing is active so quick-switch attacks NEVER stack draw + slash transforms.
    if (equipProgress < 0.999 && meleeProgress === 0) {
      const p = Math.max(0, Math.min(1, equipProgress));
      const eOut = 1 - Math.pow(1 - p, 3);
      const rem = 1 - eOut;
      if (isMelee && meleeKind === 'karambit') {
        // Reverse-grip 360° finger-ring whip spin on blade pivot while arm lifts cleanly from bottom-right
        posX += Math.sin(p * Math.PI) * 0.032;
        posY -= rem * 0.14;
        posZ += rem * 0.04;
        rotX -= rem * 0.24;
        rotZ += Math.sin(p * Math.PI) * 0.16;
        bladeRotX += (1 - eOut) * Math.PI * 2.0;
        bladeRotZ += Math.sin(p * Math.PI) * 0.42;
      } else if (isMelee && meleeKind === 'bayonet') {
        // CS2 palm-roll flip-catch on blade pivot while arm rises smoothly off bottom-right
        const arc = Math.sin(p * Math.PI);
        posY -= rem * 0.14 - arc * 0.035;
        posZ += rem * 0.05;
        rotX -= rem * 0.22;
        rotY += arc * 0.14;
        rotZ -= arc * 0.18;
        bladeRotY += (1 - eOut) * Math.PI * 1.0;
        bladeRotZ -= arc * 1.45;
      } else if (isMelee && meleeKind === 'butterfly') {
        // Multi-beat Y2K aerial Balisong flip-open on blade pivot + twin handle fan
        const beat = Math.sin(p * Math.PI * 2.0);
        const arc = Math.sin(p * Math.PI);
        posX -= arc * 0.025;
        posY -= rem * 0.13 - arc * 0.03;
        posZ += rem * 0.04;
        rotX += arc * 0.12 - rem * 0.18;
        rotZ += arc * 0.16;
        bladeRotX += beat * 0.78;
        bladeRotY += arc * 0.65;
        bladeRotZ += Math.sin(p * Math.PI * 1.5) * 1.35;
      } else if (isMelee && meleeKind === 'hatchet') {
        // Heavy shoulder-heft breaching draw with weighty settle overshoot
        const settle = Math.sin(p * Math.PI) * 0.035;
        posX += rem * 0.06;
        posY -= rem * 0.18 - settle;
        posZ += rem * 0.06;
        rotX -= rem * 0.36;
        rotZ -= rem * 0.24;
        bladeRotX -= rem * 0.42;
      } else {
        posY -= rem * 0.16;
        posZ += rem * 0.08;
        rotX -= rem * 0.42;
      }
    }

    // Articulated Balisong twin-handle choreography across draw, slash, heavy, and inspect!
    if (this.balisongHandleL && this.balisongHandleR) {
      let fanAngle = 0;
      if (equipProgress < 0.999 && meleeProgress === 0) {
        fanAngle = Math.abs(Math.sin(equipProgress * Math.PI * 2.0)) * 2.65;
      } else if (meleeProgress > 0 && isMelee && meleeKind === 'butterfly') {
        fanAngle = Math.sin(meleeProgress * Math.PI) * (meleeMode === 'heavy' ? 1.85 : 1.05);
      } else if (inspectProgress > 0) {
        fanAngle = Math.abs(Math.sin(inspectProgress * Math.PI * 3.0)) * 2.85;
      }
      this.balisongHandleL.rotation.x = fanAngle;
      this.balisongHandleR.rotation.x = -fanAngle;
    }

    if (reloadProgress > 0) {
      const tilt = Math.sin(reloadProgress * Math.PI);
      rotZ += tilt * 0.36;
      rotX += tilt * 0.16;
      posY -= tilt * 0.04;

      if (reloadProgress < 0.32) {
        this.magazine.position.y = this.magRestPos.y - (reloadProgress / 0.32) * 0.16;
      } else if (reloadProgress < 0.68) {
        this.magazine.position.y = this.magRestPos.y - (1 - (reloadProgress - 0.32) / 0.36) * 0.16;
      } else {
        this.magazine.position.y = this.magRestPos.y;
      }

      if (isDryReload && reloadProgress > 0.72) {
        const pull = Math.sin(((reloadProgress - 0.72) / 0.28) * Math.PI);
        this.chargingHandle.position.z = this.chRestPos.z + pull * 0.065;
        this.boltCarrier.position.z = this.boltRestPos.z + pull * 0.055;
      } else {
        this.chargingHandle.position.z = this.chRestPos.z;
      }
    } else {
      this.magazine.position.y = this.magRestPos.y;
      this.chargingHandle.position.z = this.chRestPos.z;

      if (inspectProgress > 0 && meleeProgress === 0) {
        const arc = Math.sin(inspectProgress * Math.PI);
        if (isMelee && meleeKind === 'karambit') {
          // Continuous double-revolution 720° finger-ring spin on blade pivot with anchored wrist presentation
          posX -= arc * 0.055;
          posY += arc * 0.04;
          posZ -= arc * 0.02;
          rotY += arc * 0.18;
          rotZ += Math.sin(inspectProgress * Math.PI * 2) * 0.14;
          bladeRotX += inspectProgress * Math.PI * 4.0;
          bladeRotY += arc * 0.32;
        } else if (isMelee && meleeKind === 'bayonet') {
          // Flat edge-tilt military blade inspection on blade pivot
          posX -= arc * 0.06;
          posY += arc * 0.035;
          posZ -= arc * 0.03;
          rotY += arc * 0.22;
          rotZ += Math.sin(inspectProgress * Math.PI * 2) * 0.18;
          bladeRotY += arc * 0.85;
          bladeRotZ += Math.sin(inspectProgress * Math.PI * 2) * 0.78;
          bladeRotX -= arc * 0.22;
        } else if (isMelee && meleeKind === 'butterfly') {
          // Hypnotic 3-beat Balisong roll & aerial catch inspect on blade pivot
          posX -= arc * 0.05;
          posY += arc * 0.045 + Math.abs(Math.sin(inspectProgress * Math.PI * 3)) * 0.02;
          rotY += arc * 0.16;
          rotZ += Math.cos(inspectProgress * Math.PI * 2) * 0.16;
          bladeRotX += Math.sin(inspectProgress * Math.PI * 3) * 0.92;
          bladeRotY += inspectProgress * Math.PI * 2.0;
          bladeRotZ += Math.cos(inspectProgress * Math.PI * 2) * 0.55;
        } else if (isMelee && meleeKind === 'hatchet') {
          // Weighty tomahawk balance check & pry-bar head tilt inspect
          posX -= arc * 0.065;
          posY += arc * 0.04;
          posZ -= arc * 0.025;
          rotY += arc * 0.22;
          rotZ += arc * 0.24;
          bladeRotX += Math.sin(inspectProgress * Math.PI * 2) * 0.32;
          bladeRotY += arc * 0.65;
          bladeRotZ += arc * 0.52;
        } else {
          posX -= arc * 0.05;
          posY += arc * 0.03;
          rotY += arc * 0.55;
          rotZ += arc * 0.42;
        }
      }
    }

    // Crisp bolt-action sniper manual bolt-cycling animation (lift handle -> pull back -> push forward -> lock down!)
    if (boltCycleProgress > 0 && reloadProgress === 0) {
      const swayTilt = Math.sin(boltCycleProgress * Math.PI);
      rotZ -= swayTilt * 0.16 * (1 - adsAlpha * 0.65);
      rotX += swayTilt * 0.05 * (1 - adsAlpha * 0.65);
      const lift =
        boltCycleProgress < 0.22
          ? boltCycleProgress / 0.22
          : boltCycleProgress > 0.78
            ? (1 - boltCycleProgress) / 0.22
            : 1;
      const pull =
        boltCycleProgress > 0.22 && boltCycleProgress < 0.78
          ? Math.sin(((boltCycleProgress - 0.22) / 0.56) * Math.PI)
          : 0;
      this.boltCarrier.rotation.z = lift * 0.95;
      this.boltCarrier.position.z = this.boltRestPos.z + pull * 0.072;
    } else if (this.boltBlowback > 0) {
      this.boltBlowback = Math.max(0, this.boltBlowback - dt * 16);
      this.boltCarrier.rotation.z = 0;
      this.boltCarrier.position.z = this.boltRestPos.z + this.boltBlowback * 0.048;
    } else if (reloadProgress === 0) {
      this.boltCarrier.rotation.z = 0;
      this.boltCarrier.position.z = this.boltRestPos.z;
    }

    if (meleeProgress > 0) {
      const t = Math.max(0, Math.min(1, meleeProgress));
      const thrust = Math.sin(t * Math.PI);
      const isAlt = meleeComboIndex % 2 === 1;

      if (isMelee && meleeMode === 'fast') {
        if (meleeKind === 'karambit') {
          // Curved reverse-grip talon hook (anchored forearm + fierce wrist snap on blade pivot)
          const sweep = Math.sin(t * Math.PI * 1.1);
          const dir = isAlt ? -1 : 1;
          posX += isAlt ? -0.08 + sweep * 0.12 : -sweep * 0.13;
          posY += isAlt ? -0.04 + sweep * 0.09 : 0.02 - sweep * 0.07;
          posZ -= thrust * 0.06;
          rotX += dir * sweep * 0.34;
          rotY += dir * sweep * 0.28;
          rotZ += dir * sweep * 0.52;
          bladeRotX += dir * sweep * 0.26;
          bladeRotY += dir * sweep * 0.32;
          bladeRotZ += dir * sweep * 0.42;
        } else if (meleeKind === 'bayonet') {
          // Crisp CQB diagonal saber-slash (forearm strictly anchored past right viewport edge!)
          const sweep = Math.sin(t * Math.PI);
          if (!isAlt) {
            posX -= sweep * 0.12;
            posY += Math.cos(t * Math.PI) * 0.065;
            posZ -= thrust * 0.075;
            rotX -= sweep * 0.36;
            rotY += sweep * 0.24;
            rotZ += sweep * 0.46;
            bladeRotY += sweep * 0.28;
            bladeRotZ += sweep * 0.34;
          } else {
            posX += -0.09 * (1 - t) + sweep * 0.11;
            posY += -0.06 + sweep * 0.11;
            posZ -= thrust * 0.07;
            rotX += sweep * 0.30;
            rotY -= sweep * 0.24;
            rotZ -= sweep * 0.44;
            bladeRotY -= sweep * 0.26;
            bladeRotZ -= sweep * 0.32;
          }
        } else if (meleeKind === 'butterfly') {
          // Rapid Balisong whip-flick with anchored sleeve + crisp wrist blade snap
          const snap = Math.sin(Math.pow(t, 0.72) * Math.PI);
          const dir = isAlt ? -1 : 1;
          posX -= dir * snap * 0.11 + (isAlt ? 0.04 * thrust : 0);
          posY += Math.sin(t * Math.PI * 2) * 0.045;
          posZ -= thrust * 0.065;
          rotX += snap * (isAlt ? 0.30 : -0.28);
          rotY += dir * snap * 0.26;
          rotZ += dir * snap * 0.50;
          bladeRotY += dir * snap * 0.34;
          bladeRotZ += dir * snap * 0.48;
        } else if (meleeKind === 'hatchet') {
          // Brutal weighted diagonal breaching-axe cleave
          const swing =
            t < 0.24 ? -(t / 0.24) * 0.42 : Math.sin(((t - 0.24) / 0.76) * Math.PI);
          if (!isAlt) {
            posX += swing < 0 ? -swing * 0.08 : -swing * 0.13;
            posY += swing < 0 ? -swing * 0.12 : -swing * 0.10;
            posZ -= Math.max(0, swing) * 0.08;
            rotX -= swing * 0.62;
            rotY += Math.max(0, swing) * 0.24;
            rotZ += swing * 0.44;
            bladeRotX -= swing * 0.42;
            bladeRotZ += swing * 0.24;
          } else {
            posX += swing < 0 ? swing * 0.07 : -0.07 + swing * 0.12;
            posY += swing < 0 ? -swing * 0.08 : -swing * 0.06;
            posZ -= Math.max(0, swing) * 0.075;
            rotX -= swing * 0.52;
            rotY -= Math.max(0, swing) * 0.24;
            rotZ -= swing * 0.46;
            bladeRotX -= swing * 0.34;
            bladeRotZ -= swing * 0.26;
          }
        } else {
          const sweep = Math.sin(t * Math.PI * 1.15);
          posX -= sweep * 0.12;
          posZ -= thrust * 0.07;
          rotY += sweep * 0.26;
          rotZ += sweep * 0.46;
        }
      } else if (isMelee && meleeMode === 'heavy') {
        if (meleeKind === 'karambit') {
          // High-pull downward hooked talon rip with reverse wrist roll
          const drive =
            t < 0.26 ? -(t / 0.26) : Math.sin(((t - 0.26) / 0.74) * Math.PI);
          posX -= Math.max(0, drive) * 0.11;
          posY += drive < 0 ? -drive * 0.09 : -drive * 0.11;
          posZ -= drive * 0.095;
          rotX -= drive * 0.58;
          rotY += Math.max(0, drive) * 0.26;
          rotZ += drive * 0.48;
          bladeRotX -= drive * 0.52;
          bladeRotZ += drive * 0.34;
        } else if (meleeKind === 'bayonet') {
          // Lethal horizontal-blade straight lunging bayonet thrust stab!
          const drive =
            t < 0.24 ? -(t / 0.24) * 0.55 : Math.sin(((t - 0.24) / 0.76) * Math.PI);
          posX -= Math.max(0, drive) * 0.08;
          posY += drive < 0 ? -drive * 0.025 : 0.012 * drive;
          posZ -= drive * 0.15;
          rotX -= Math.max(0, drive) * 0.18;
          rotY += Math.max(0, drive) * 0.14;
          rotZ += Math.max(0, drive) * 0.54;
          bladeRotZ += Math.max(0, drive) * 0.52;
        } else if (meleeKind === 'butterfly') {
          // Flashy Balisong wrist-flip & downward icepick drive!
          const drive =
            t < 0.30 ? -(t / 0.30) : Math.sin(((t - 0.30) / 0.70) * Math.PI);
          posX -= Math.max(0, drive) * 0.10;
          posY += drive < 0 ? -drive * 0.08 : -drive * 0.08;
          posZ -= drive * 0.11;
          rotX -= drive * 0.52;
          rotY += (t < 0.30 ? (t / 0.30) : (1 - (t - 0.30) / 0.70)) * 0.24;
          rotZ += Math.max(0, drive) * 0.44;
          bladeRotX -= drive * 0.42;
          bladeRotY += (t < 0.30 ? (t / 0.30) : (1 - (t - 0.30) / 0.70)) * 0.45;
          bladeRotZ += Math.max(0, drive) * 0.38;
        } else if (meleeKind === 'hatchet') {
          // Crushing two-beat overhead breaching tomahawk slam!
          const drive =
            t < 0.34
              ? -(t / 0.34)
              : Math.sin(Math.pow((t - 0.34) / 0.66, 0.72) * Math.PI);
          posX -= Math.max(0, drive) * 0.08;
          posY += drive < 0 ? -drive * 0.14 : -drive * 0.15;
          posZ -= drive * 0.11;
          rotX -= drive * 0.78;
          rotZ += Math.max(0, drive) * 0.20;
          bladeRotX -= drive * 0.68;
        } else {
          const windup = t < 0.28 ? -(t / 0.28) : Math.sin(((t - 0.28) / 0.72) * Math.PI);
          posZ -= windup * 0.11;
          posX -= Math.max(0, windup) * 0.10;
          posY += windup < 0 ? -windup * 0.06 : -windup * 0.05;
          rotX -= windup * 0.48;
          rotZ += Math.max(0, windup) * 0.36;
        }
      } else {
        // Quick gun-butt / knife bash (`V` while holding a firearm)
        posZ -= thrust * 0.18;
        posX -= thrust * 0.12;
        posY += thrust * 0.025;
        rotY += thrust * 0.42;
        rotZ += thrust * 0.28;
      }
    }

    if (this.meleeBladePivot) {
      this.meleeBladePivot.rotation.set(bladeRotX, bladeRotY, bladeRotZ);
    }

    if (this.triggerPull > 0) {
      this.triggerPull = Math.max(0, this.triggerPull - dt * 20);
      this.trigger.position.z = this.triggerRestPos.z + this.triggerPull * 0.006;
    } else {
      this.trigger.position.z = this.triggerRestPos.z;
    }

    if (this.opticThrowLever) {
      // Smoothly pivot LPVO / Sniper magnification throw-lever across 115 deg arc as player scrolls zoom!
      this.opticThrowLever.rotation.z = -0.95 + opticZoomAlpha * 2.0;
    }

    if (this.muzzleFlashTimer > 0 && this.muzzleFlashMesh) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashMesh.setEnabled(false);
      }
    }

    if (this.opticReticleMat) {
      this.opticReticleMat.alpha = Math.min(1, Math.max(0, (input.adsAlpha - 0.15) * 1.45));
    }

    if (this.opticGlbRoot && this.opticAdsRelay) {
      // Optical lens relay: 100% realistic full-length riflescope in hipfire -> thin wide crystal-clear sight picture in ADS!
      const t = adsAlpha * adsAlpha * (3 - 2 * adsAlpha);
      const zRatio = 1.0 - t * (1.0 - this.opticAdsMinZRatio);
      const xyMult = 1.0 + t * (this.opticAdsXyBoost - 1.0);
      const sXY = this.opticGlbBaseScale * xyMult;
      const sZ = this.opticGlbBaseScale * zRatio;
      this.opticGlbRoot.scaling.set(sXY, sXY, sZ);
      // Anchor rear ocular rim at exact eyeReliefM while front objective smoothly relays rearward
      this.opticGlbRoot.position.z = this.opticOcularZ * this.opticGlbBaseScale * (1.0 - zRatio);
      if (this.opticReticleMesh) {
        this.opticReticleMesh.position.y = this.opticOpticalCenterY * sXY - 0.001;
        this.opticReticleMesh.position.z = this.opticOcularZ * this.opticGlbBaseScale - 0.0035;
        this.opticReticleMesh.scaling.setAll(xyMult);
      }
    }

    const hideBodyForScope = this.opticAdsRelay && adsAlpha > 0.80;
    if (hideBodyForScope !== this.bodyHiddenForScope) {
      this.bodyHiddenForScope = hideBodyForScope;
      for (let i = 0; i < this.nonOpticBodyMeshes.length; i++) {
        const m = this.nonOpticBodyMeshes[i];
        if (!m.isDisposed()) {
          m.setEnabled(!hideBodyForScope);
        }
      }
    }

    this.weaponPivot.position.set(posX, posY, posZ);
    this.weaponPivot.rotation.set(rotX, rotY, rotZ);
  }

  public getLoadout(): WeaponLoadout {
    return this.currentLoadout;
  }

  public dispose(): void {
    this.activeRig = null;
    for (const rig of this.rigCache.values()) {
      this.disposeRig(rig);
    }
    this.rigCache.clear();
    this.viewmodelMeshes = [];
    this.nonOpticBodyMeshes = [];
    for (const mat of this.reticleMatCache.values()) {
      mat.dispose(false, false);
    }
    this.reticleMatCache.clear();
    for (const tex of this.reticleTexCache.values()) {
      tex.dispose();
    }
    this.reticleTexCache.clear();
    for (const mat of this.sharedMaterials) {
      mat.dispose(false, false);
    }
    this.sharedMaterials.length = 0;
    this.muzzleFlashTex?.dispose();
    this.muzzleFlashTex = null;
    this.gunmetalTex?.dispose();
    this.gunmetalTex = null;
    for (const tex of this.camoTexCache.values()) {
      tex.dispose();
    }
    this.camoTexCache.clear();
    this.sleeveTex?.dispose();
    this.sleeveTex = null;
    this.weaponPivot.dispose();
    this.root.dispose();
  }
}
