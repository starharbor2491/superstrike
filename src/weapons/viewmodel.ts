import type { Scene } from '@babylonjs/core/scene';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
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
  OPTICS,
  WEAPONS,
  type WeaponLoadout,
  type OpticSpec,
} from './weaponData';
import type { TacticalAssetRegistry } from '../engine/assetLoader';

export interface ViewmodelAnimInput {
  dt: number;
  adsAlpha: number;
  isSprinting: boolean;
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
 * Instantiates Blender-edited Sketchfab GLB firearms with real separated
 * child sockets (`bolt_carrier`, `charging_handle`, `magazine`, `trigger`,
 * `muzzle_socket`, `ejection_port`, `optic_rail_socket`, `underbarrel_socket`)
 * and edited 1P tactical gloves (`viewmodel/fp_gloves.glb`).
 */
export class FirstPersonViewmodel {
  public readonly root: TransformNode;
  public readonly weaponPivot: TransformNode;

  // Mandatory surgery sockets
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
  private readonly viewmodelMeshes: AbstractMesh[] = [];
  private readonly activeInstantiations: InstantiatedEntries[] = [];
  private currentLoadout: WeaponLoadout;
  private boltBlowback = 0;
  private triggerPull = 0;
  private bobPhase = 0;
  private swaySmoothX = 0;
  private swaySmoothY = 0;
  private muzzleFlashMesh: AbstractMesh | null = null;
  private muzzleFlashTimer = 0;

  // Socket rest poses captured from each Blender-edited GLB so animations work on any weapon geometry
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

    this.rebuildWeapon(initialLoadout);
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

  public rebuildWeapon(loadout: WeaponLoadout): void {
    this.currentLoadout = { ...loadout };
    for (const inst of this.activeInstantiations) {
      inst.dispose();
    }
    this.activeInstantiations.length = 0;

    for (const m of this.viewmodelMeshes) {
      if (!m.isDisposed()) {
        m.dispose(false, true);
      }
    }
    this.viewmodelMeshes.length = 0;
    for (const child of this.weaponPivot.getChildTransformNodes(true)) {
      if (!child.isDisposed()) {
        child.dispose();
      }
    }

    const spec = WEAPONS[loadout.weaponId];
    const optic = OPTICS[loadout.optic];
    const barrel = BARRELS[loadout.barrel];

    // Class-tuned hipfire framing: keeps compact sidearms (P226) 100% clear above & left of the bottom-right
    // ammo HUD at 720p while framing long rifles/SMGs/shotguns so both tactical gloved hands are clearly visible!
    if (spec.weaponClass === 'sidearm') {
      this.hipPos.set(0.118, -0.104, -0.47);
    } else if (spec.weaponClass === 'machine_pistol') {
      this.hipPos.set(0.140, -0.132, -0.40);
    } else if (spec.weaponClass === 'shotgun') {
      this.hipPos.set(0.155, -0.145, -0.37);
    } else {
      this.hipPos.set(0.160, -0.148, -0.375);
    }

    const steelMat = this.makePbr('vm_steel_mat', [0.16, 0.17, 0.19], 0.48, 0.72);
    steelMat.environmentIntensity = 0.44;
    const opticBodyMat = this.makePbr('vm_optic_mat', [0.09, 0.10, 0.115], 0.60, 0.52);
    opticBodyMat.environmentIntensity = 0.34;
    const sleeveMat = this.makePbr('vm_sleeve_mat', [0.10, 0.12, 0.15], 0.88, 0.04);
    const cuffMat = this.makePbr('vm_cuff_mat', [0.09, 0.10, 0.12], 0.82, 0.08);
    const gloveMat = this.makePbr('vm_glove_mat', [0.10, 0.11, 0.13], 0.68, 0.10);

    const addPart = (mesh: AbstractMesh, parent: TransformNode = this.weaponPivot): AbstractMesh => {
      mesh.parent = parent;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.metadata = { isViewmodel: true, isWorldCollider: false };
      this.viewmodelMeshes.push(mesh);
      return mesh;
    };

    const weaponRel = `weapons/${loadout.weaponId}.glb`;
    const inst = this.assetRegistry?.instantiate(weaponRel, `vm_${loadout.weaponId}`, false) ?? null;

    let rightGripSocketPos: Vector3 | null = null;
    let leftGripSocketPos: Vector3 | null = null;

    if (inst && inst.rootNodes.length > 0) {
      this.usingEditedGlb = true;
      this.activeInstantiations.push(inst);

      const glbRoot = inst.rootNodes[0] as TransformNode;
      glbRoot.parent = this.weaponPivot;
      glbRoot.position.set(0, 0, 0);

      // Register every GLB weapon mesh into the depth-cleared viewmodel pass
      const isAk = loadout.weaponId === 'ak_tac';
      const isM4 = loadout.weaponId === 'm4_cqb';
      for (const m of glbRoot.getChildMeshes(false)) {
        m.isPickable = false;
        m.checkCollisions = false;
        m.metadata = { isViewmodel: true, isWorldCollider: false, weaponAssetId: loadout.weaponId };
        if (m.material instanceof PBRMaterial) {
          m.material.usePhysicalLightFalloff = false;
          // Uniform tactical matte gunmetal calibration across ALL 12 firearms (eliminates bright ceiling-light washout on MP7A2 & others!)
          m.material.environmentIntensity = isAk ? 0.34 : isM4 ? 0.38 : 0.30;
          m.material.directIntensity = isM4 || isAk ? 0.62 : 0.44;
          m.material.specularIntensity = isM4 || isAk ? 0.48 : 0.26;
          m.material.roughness = Math.max(isM4 || isAk ? 0.62 : 0.76, m.material.roughness ?? 0.72);
          m.material.metallic = Math.min(isM4 || isAk ? 0.28 : 0.22, m.material.metallic ?? 0.22);
          if (isAk) {
            m.material.microSurface = 0.42;
          }
        }
        if (m.getTotalVertices() > 0) {
          this.viewmodelMeshes.push(m);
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
        fb.parent = this.weaponPivot;
        fb.position.copyFrom(fallbackPos);
        return fb;
      };

      this.boltCarrier = findSocket('bolt_carrier', new Vector3(0.023, 0.011, -0.03));
      this.chargingHandle = findSocket('charging_handle', new Vector3(-0.022, 0.02, -0.055));
      this.magazine = findSocket('magazine', new Vector3(0, -0.068, -0.085));
      this.trigger = findSocket('trigger', new Vector3(0, -0.028, -0.004));
      this.muzzleSocket = findSocket('muzzle_socket', new Vector3(0, 0.004, -0.44));
      this.ejectionPort = findSocket('ejection_port', new Vector3(0.028, 0.015, -0.05));
      this.opticRailSocket = findSocket('optic_rail_socket', new Vector3(0, 0.0345, -0.045));
      this.underbarrelSocket = findSocket('underbarrel_socket', new Vector3(0, -0.018, -0.22));
      const rgNode = findOptionalSocket('right_hand_grip');
      const lgNode = findOptionalSocket('left_hand_grip');
      if (rgNode) rightGripSocketPos = rgNode.position.clone();
      if (lgNode) leftGripSocketPos = lgNode.position.clone();
    } else {
      this.usingEditedGlb = false;
      this.buildProceduralFallbackBody(loadout, steelMat, addPart);
    }

    // Record exact socket rest positions for relative procedural animations
    this.magRestPos.copyFrom(this.magazine.position);
    this.boltRestPos.copyFrom(this.boltCarrier.position);
    this.chRestPos.copyFrom(this.chargingHandle.position);
    this.triggerRestPos.copyFrom(this.trigger.position);

    // Align ADS Y strictly to the optic's optical centerline above opticRailSocket (< 1px parallax!)
    const opticOpticalY = this.opticRailSocket.position.y + (optic.adsYOffset - 0.036);
    const opticXOffset = this.opticRailSocket.position.x;
    const extraReliefZ = loadout.weaponId === 'm4_cqb' && optic.id === 'holo' ? 0.018 : 0.0;
    this.adsPos.set(-opticXOffset, -opticOpticalY, -0.27 + optic.eyeReliefOffsetZ + extraReliefZ);

    // Mount swappable barrel attachment onto muzzle_socket
    if (loadout.barrel !== 'standard') {
      const attMesh = MeshBuilder.CreateCylinder(
        `vm_barrel_${loadout.barrel}`,
        {
          diameter: barrel.suppressor ? 0.034 : 0.024,
          height: Math.max(0.045, barrel.lengthOffset + 0.02),
          tessellation: 14,
        },
        this.scene,
      );
      attMesh.rotation.x = Math.PI * 0.5;
      attMesh.position.set(0, 0, -Math.max(0.02, barrel.lengthOffset * 0.45));
      attMesh.material = steelMat;
      addPart(attMesh, this.muzzleSocket);
    }

    // Muzzle flash disc mounted cleanly ahead of muzzle_socket
    const flashMat = new StandardMaterial('vm_muzzle_flash_mat', this.scene);
    flashMat.emissiveColor = new Color3(1.0, 0.78, 0.32);
    flashMat.disableLighting = true;
    flashMat.alpha = 0.88;
    const flash = MeshBuilder.CreateDisc(
      'vm_muzzle_flash',
      { radius: 0.062, tessellation: 6 },
      this.scene,
    );
    flash.position.set(0, 0, -Math.max(0.025, barrel.lengthOffset + 0.02));
    flash.material = flashMat;
    flash.setEnabled(false);
    this.muzzleFlashMesh = addPart(flash, this.muzzleSocket);

    // Mount sculpted multi-part swappable 3D optic housing onto optic_rail_socket
    this.buildOpticHousing(optic, opticBodyMat, steelMat, addPart);

    // Mount swappable foregrip onto underbarrel_socket and compute exact ergonomic support-hand anchor
    const underPos = this.underbarrelSocket.position;
    let leftHandGripPos =
      leftGripSocketPos?.clone() ?? new Vector3(-0.002, underPos.y - 0.004, underPos.z);

    if (loadout.grip === 'vertical_grip') {
      if (loadout.weaponId === 'mp7_sd' && leftGripSocketPos) {
        // HK MP7A2 has an integrated folding vertical foregrip already sculpted into the GLB;
        // wrap support hand directly around its measured centroid without stacking a duplicate cylinder.
        leftHandGripPos = leftGripSocketPos.clone();
      } else {
        const vgrip = MeshBuilder.CreateCylinder(
          'vm_vertical_grip',
          { diameter: 0.024, height: 0.082, tessellation: 14 },
          this.scene,
        );
        vgrip.position.set(0, -0.041, 0);
        vgrip.material = opticBodyMat;
        addPart(vgrip, this.underbarrelSocket);
        // Support hand wraps directly around the middle of the vertical foregrip shaft (X=0.0 -> zero side gap!)
        leftHandGripPos = new Vector3(0.002, underPos.y - 0.044, underPos.z + 0.002);
      }
    } else if (loadout.grip === 'angled_grip') {
      const agrip = MeshBuilder.CreateBox(
        'vm_angled_grip',
        { width: 0.024, height: 0.020, depth: 0.086 },
        this.scene,
      );
      agrip.position.set(0, -0.011, 0);
      agrip.rotation.x = 0.28;
      agrip.material = opticBodyMat;
      addPart(agrip, this.underbarrelSocket);
      leftHandGripPos = new Vector3(0.0, underPos.y - 0.014, underPos.z + 0.002);
    }

    // Mount sculpted Blender-edited Sketchfab 1P tactical gloves via QUANTIZE-SAFE arm pivots!
    const rightHandPos =
      rightGripSocketPos?.clone() ??
      new Vector3(0.004, this.triggerRestPos.y - 0.026, this.triggerRestPos.z + 0.022);
    const glovesInst = this.assetRegistry?.instantiate('viewmodel/fp_gloves.glb', 'vm_gloves', false) ?? null;

    if (glovesInst && glovesInst.rootNodes.length > 0) {
      this.hasEditedGloves = true;
      this.activeInstantiations.push(glovesInst);
      const glovesRoot = glovesInst.rootNodes[0] as TransformNode;
      glovesRoot.parent = this.weaponPivot;
      glovesRoot.position.set(0, 0, 0);

      for (const m of glovesRoot.getChildMeshes(false)) {
        m.isPickable = false;
        m.checkCollisions = false;
        m.metadata = { isViewmodel: true, isWorldCollider: false, isEditedGloves: true };
        if (m.material instanceof PBRMaterial) {
          m.material.usePhysicalLightFalloff = false;
          const isSleeve = m.material.name.includes('CombatSleeve');
          m.material.environmentIntensity = isSleeve ? 0.42 : 0.72;
          if (isSleeve) {
            m.material.roughness = 0.90;
          }
        }
        if (m.getTotalVertices() > 0) {
          this.viewmodelMeshes.push(m);
        }
      }

      // Move ONLY the quantize-safe parent pivots (`right_arm_pivot`, `left_arm_pivot`) so Meshopt
      // quantization offsets on child meshes stay 100% locked to the exact (0,0,0) palm grip origin!
      const gloveNodes = [glovesRoot, ...glovesRoot.getChildTransformNodes(false)];
      const rightPivot = gloveNodes.find((n) => n.name.includes('right_arm_pivot'));
      const leftPivot = gloveNodes.find((n) => n.name.includes('left_arm_pivot'));
      const armScale = spec.weaponClass === 'sidearm' ? 0.86 : 0.94;

      if (rightPivot) {
        rightPivot.rotationQuaternion = null;
        rightPivot.position.copyFrom(rightHandPos);
        rightPivot.rotation.set(
          spec.weaponClass === 'sidearm' ? -0.06 : -0.04,
          spec.weaponClass === 'sidearm' ? -0.08 : -0.04,
          0.02,
        );
        rightPivot.scaling.set(armScale, armScale, armScale);
      }
      if (leftPivot) {
        leftPivot.rotationQuaternion = null;
        leftPivot.position.copyFrom(leftHandGripPos);
        leftPivot.rotation.set(
          spec.weaponClass === 'sidearm' ? -0.06 : -0.04,
          spec.weaponClass === 'sidearm' ? 0.08 : 0.14,
          spec.weaponClass === 'sidearm' ? -0.02 : -0.04,
        );
        leftPivot.scaling.set(armScale, armScale, armScale);
      }
    } else {
      this.hasEditedGloves = false;
      const rightShoulderPos = new Vector3(0.15, -0.22, 0.29);
      const rightGlove = MeshBuilder.CreateBox(
        'vm_right_glove',
        { width: 0.044, height: 0.056, depth: 0.062 },
        this.scene,
      );
      rightGlove.position.copyFrom(rightHandPos);
      rightGlove.material = gloveMat;
      addPart(rightGlove);
      this.buildConnectedLimb('vm_right_arm', rightHandPos, rightShoulderPos, 0.048, sleeveMat, cuffMat, addPart);

      const leftGlove = MeshBuilder.CreateBox(
        'vm_left_glove',
        { width: 0.048, height: 0.050, depth: 0.062 },
        this.scene,
      );
      leftGlove.position.copyFrom(leftHandGripPos);
      leftGlove.material = gloveMat;
      addPart(leftGlove);
      const leftElbowPos = new Vector3(-0.22, -0.26, 0.14);
      this.buildConnectedLimb('vm_left_arm', leftHandGripPos, leftElbowPos, 0.048, sleeveMat, cuffMat, addPart);
    }
  }

  private buildProceduralFallbackBody(
    loadout: WeaponLoadout,
    steelMat: PBRMaterial,
    addPart: (mesh: AbstractMesh, parent?: TransformNode) => AbstractMesh,
  ): void {
    const spec = WEAPONS[loadout.weaponId];
    const dims = spec.modelDimensions;
    const bodyMat = this.makePbr('vm_body_mat', dims.bodyColor, 0.40, 0.62);
    const accentMat = this.makePbr('vm_accent_mat', dims.accentColor, 0.54, 0.24);

    const upper = MeshBuilder.CreateBox(
      'vm_upper_receiver',
      { width: 0.044, height: 0.044, depth: dims.receiverLen },
      this.scene,
    );
    upper.position.set(0, 0.008, -dims.receiverLen * 0.25);
    upper.material = bodyMat;
    addPart(upper);

    const rail = MeshBuilder.CreateBox(
      'vm_top_rail',
      { width: 0.022, height: 0.007, depth: dims.receiverLen * 0.92 },
      this.scene,
    );
    rail.position.set(0, 0.033, -dims.receiverLen * 0.28);
    rail.material = steelMat;
    addPart(rail);

    const handguardLen = dims.barrelLen * 0.70;
    const handguardCenterZ = -dims.receiverLen * 0.75 - handguardLen * 0.45;
    const handguard = MeshBuilder.CreateBox(
      'vm_handguard',
      { width: 0.038, height: 0.032, depth: handguardLen },
      this.scene,
    );
    handguard.position.set(0, -0.004, handguardCenterZ);
    handguard.material = accentMat;
    addPart(handguard);

    const barrelStartZ = -dims.receiverLen * 0.75;
    const barrelMesh = MeshBuilder.CreateCylinder(
      'vm_barrel',
      { diameter: 0.016, height: dims.barrelLen, tessellation: 12 },
      this.scene,
    );
    barrelMesh.rotation.x = Math.PI * 0.5;
    barrelMesh.position.set(0, -0.003, barrelStartZ - dims.barrelLen * 0.5);
    barrelMesh.material = steelMat;
    addPart(barrelMesh);

    this.boltCarrier = new TransformNode('bolt_carrier', this.scene);
    this.boltCarrier.parent = this.weaponPivot;
    this.boltCarrier.position.set(0.023, 0.011, -0.03);

    this.chargingHandle = new TransformNode('charging_handle', this.scene);
    this.chargingHandle.parent = this.weaponPivot;
    this.chargingHandle.position.set(-0.028, 0.020, -0.06);

    this.magazine = new TransformNode('magazine', this.scene);
    this.magazine.parent = this.weaponPivot;
    this.magazine.position.set(0, -0.068, -0.085);

    this.trigger = new TransformNode('trigger', this.scene);
    this.trigger.parent = this.weaponPivot;
    this.trigger.position.set(0, -0.028, -0.004);

    this.ejectionPort = new TransformNode('ejection_port', this.scene);
    this.ejectionPort.parent = this.weaponPivot;
    this.ejectionPort.position.set(0.032, 0.015, -0.05);

    this.muzzleSocket = new TransformNode('muzzle_socket', this.scene);
    this.muzzleSocket.parent = this.weaponPivot;
    this.muzzleSocket.position.set(0, -0.003, barrelStartZ - dims.barrelLen);

    this.opticRailSocket = new TransformNode('optic_rail_socket', this.scene);
    this.opticRailSocket.parent = this.weaponPivot;
    this.opticRailSocket.position.set(0, 0.036, -0.045);

    this.underbarrelSocket = new TransformNode('underbarrel_socket', this.scene);
    this.underbarrelSocket.parent = this.weaponPivot;
    this.underbarrelSocket.position.set(0, -0.014, handguardCenterZ - 0.015);
  }

  private buildConnectedLimb(
    name: string,
    handPos: Vector3,
    elbowPos: Vector3,
    diameter: number,
    sleeveMat: PBRMaterial,
    cuffMat: PBRMaterial,
    addPart: (mesh: AbstractMesh, parent?: TransformNode) => AbstractMesh,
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
    addPart(wrist);

    const sleeveLen = totalLen - wristLen * 0.7;
    const sleeve = MeshBuilder.CreateBox(
      `${name}_sleeve`,
      { width: diameter * 1.15, height: diameter * 1.08, depth: sleeveLen },
      this.scene,
    );
    sleeve.position.copyFrom(handPos.add(dir.scale(wristLen * 0.7 + sleeveLen * 0.5)));
    sleeve.lookAt(elbowPos);
    sleeve.material = sleeveMat;
    addPart(sleeve);
  }

  private buildOpticHousing(
    optic: OpticSpec,
    bodyMat: PBRMaterial,
    steelMat: PBRMaterial,
    addPart: (mesh: AbstractMesh, parent?: TransformNode) => AbstractMesh,
  ): void {
    // Optical axis sits at local Y = centerY above opticRailSocket
    const centerY = optic.adsYOffset - 0.036;
    const hw = optic.housingWidth * 0.5;
    const hh = optic.housingHeight * 0.5;

    if (optic.id === 'iron') {
      const leftPost = MeshBuilder.CreateBox(
        'vm_iron_rear_l',
        { width: 0.003, height: 0.011, depth: 0.008 },
        this.scene,
      );
      leftPost.position.set(-0.0065, centerY * 0.75, 0.018);
      leftPost.material = steelMat;
      addPart(leftPost, this.opticRailSocket);

      const rightPost = MeshBuilder.CreateBox(
        'vm_iron_rear_r',
        { width: 0.003, height: 0.011, depth: 0.008 },
        this.scene,
      );
      rightPost.position.set(0.0065, centerY * 0.75, 0.018);
      rightPost.material = steelMat;
      addPart(rightPost, this.opticRailSocket);

      const localMuzzleZ = this.muzzleSocket.position.z - this.opticRailSocket.position.z;
      const frontZ = Math.max(-0.22, Math.min(-0.075, localMuzzleZ + 0.018));
      const frontTip = MeshBuilder.CreateBox(
        'vm_iron_front_tip',
        { width: 0.0028, height: 0.0085, depth: 0.004 },
        this.scene,
      );
      frontTip.position.set(0, centerY * 0.70, frontZ);
      const glow = new StandardMaterial('vm_tritium_mat', this.scene);
      glow.emissiveColor = Color3.FromHexString(optic.reticleColor);
      glow.disableLighting = true;
      frontTip.material = glow;
      addPart(frontTip, this.opticRailSocket);
      return;
    }

    // Batch static optic housing pieces by material (steel vs anodized body) into <= 2 draw calls!
    const steelParts: Mesh[] = [];
    const bodyParts: Mesh[] = [];
    const flushOpticBatches = () => {
      for (const [label, list, mat] of [
        ['vm_optic_steel_batch', steelParts, steelMat] as const,
        ['vm_optic_body_batch', bodyParts, bodyMat] as const,
      ]) {
        if (list.length === 1) {
          list[0].material = mat;
          addPart(list[0], this.opticRailSocket);
        } else if (list.length > 1) {
          for (const m of list) m.bakeCurrentTransformIntoVertices();
          const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
          if (merged) {
            merged.name = label;
            merged.material = mat;
            addPart(merged, this.opticRailSocket);
          }
        }
      }
    };

    // Shared low-profile slotted Picatinny QD rail clamp seated flush at Y = 0 on optic_rail_socket
    const mountQdRailClamp = (depth: number, width = 0.022) => {
      const clampH = 0.0068;
      const clamp = MeshBuilder.CreateBox(
        'vm_optic_qd_clamp',
        { width, height: clampH, depth },
        this.scene,
      );
      clamp.position.set(0, clampH * 0.5, -0.002);
      steelParts.push(clamp);

      const lever = MeshBuilder.CreateBox(
        'vm_optic_qd_lever',
        { width: 0.0038, height: 0.0052, depth: depth * 0.55 },
        this.scene,
      );
      lever.position.set(-width * 0.5 - 0.0018, clampH * 0.52, 0.004);
      bodyParts.push(lever);

      for (const bz of [-depth * 0.28, depth * 0.28]) {
        const bolt = MeshBuilder.CreateCylinder(
          'vm_optic_rail_bolt',
          { diameter: 0.0042, height: width + 0.003, tessellation: 8 },
          this.scene,
        );
        bolt.rotation.z = Math.PI * 0.5;
        bolt.position.set(0, clampH * 0.5, bz - 0.002);
        steelParts.push(bolt);
      }
      return clampH;
    };

    const isMagnifiedTube = optic.id === 'scope_1_5x' || optic.id === 'acog_2_5x';
    const isMicroTubeDot = optic.id === 'red_dot';

    if (isMagnifiedTube || isMicroTubeDot) {
      const rRearIn =
        optic.id === 'acog_2_5x' ? 0.0188 : optic.id === 'scope_1_5x' ? 0.0185 : 0.0132;
      const rRearOut = rRearIn + (isMicroTubeDot ? 0.0024 : 0.0019);
      const rFrontIn =
        optic.id === 'acog_2_5x' ? 0.0218 : optic.id === 'scope_1_5x' ? 0.0218 : 0.0144;
      const rFrontOut = rFrontIn + (isMicroTubeDot ? 0.0024 : 0.0021);
      const yRear = isMicroTubeDot ? 0.018 : 0.024;
      const yFront = optic.id === 'acog_2_5x' ? -0.042 : optic.id === 'scope_1_5x' ? -0.034 : -0.020;

      const clampH = mountQdRailClamp(isMicroTubeDot ? 0.032 : 0.052, 0.021);
      const tubeBottomY = centerY - rRearOut;
      const postH = Math.max(0.004, tubeBottomY - clampH + 0.003);

      if (optic.id === 'acog_2_5x') {
        // Monolithic Trijicon TA51-style contoured QD tactical riser base (zero skinny lollipop legs!)
        const riserBody = MeshBuilder.CreateBox(
          'vm_acog_ta51_riser',
          { width: 0.019, height: postH + 0.002, depth: 0.046 },
          this.scene,
        );
        riserBody.position.set(0, clampH + postH * 0.5, -0.004);
        bodyParts.push(riserBody);

        const cradle = MeshBuilder.CreateBox(
          'vm_acog_cradle',
          { width: 0.024, height: 0.0085, depth: 0.048 },
          this.scene,
        );
        cradle.position.set(0, tubeBottomY + 0.002, -0.004);
        steelParts.push(cradle);
      } else {
        const ringZs = isMicroTubeDot ? [-0.008, 0.006] : [-0.020, 0.010];
        for (const rz of ringZs) {
          const post = MeshBuilder.CreateBox(
            'vm_scope_ring_post',
            { width: 0.013, height: postH, depth: 0.0095 },
            this.scene,
          );
          post.position.set(0, clampH + postH * 0.5 - 0.001, rz);
          steelParts.push(post);

          const collarR = (rRearOut + rFrontOut) * 0.5 + 0.0012;
          const collar = MeshBuilder.CreateTorus(
            'vm_scope_ring_collar',
            { diameter: collarR * 2, thickness: 0.0032, tessellation: 24 },
            this.scene,
          );
          collar.rotation.x = Math.PI * 0.5;
          collar.position.set(0, centerY, rz);
          steelParts.push(collar);
        }
      }

      const profile = [
        new Vector3(rRearIn, yRear, 0),
        new Vector3(rRearOut + 0.0012, yRear, 0),
        new Vector3(rRearOut + 0.0012, yRear - 0.006, 0),
        new Vector3(rRearOut, yRear - 0.007, 0),
        new Vector3(rFrontOut, yFront + 0.006, 0),
        new Vector3(rFrontOut + 0.0010, yFront + 0.005, 0),
        new Vector3(rFrontOut + 0.0010, yFront, 0),
        new Vector3(rFrontIn, yFront, 0),
        new Vector3(rRearIn, yRear, 0),
      ];
      const scopeTube = MeshBuilder.CreateLathe(
        'vm_scope_tube',
        {
          shape: profile,
          tessellation: 32,
          sideOrientation: Mesh.DOUBLESIDE,
        },
        this.scene,
      );
      scopeTube.rotation.x = Math.PI * 0.5;
      scopeTube.position.set(0, centerY, 0);
      bodyParts.push(scopeTube);

      const avgOut = (rRearOut + rFrontOut) * 0.5;
      const topTurret = MeshBuilder.CreateCylinder(
        'vm_scope_elev_turret',
        { diameter: isMicroTubeDot ? 0.0072 : 0.0095, height: 0.0065, tessellation: 12 },
        this.scene,
      );
      topTurret.position.set(0, centerY + avgOut + 0.0022, -0.005);
      steelParts.push(topTurret);

      const sideTurret = MeshBuilder.CreateCylinder(
        'vm_scope_wind_turret',
        { diameter: isMicroTubeDot ? 0.0068 : 0.0085, height: 0.006, tessellation: 12 },
        this.scene,
      );
      sideTurret.rotation.z = Math.PI * 0.5;
      sideTurret.position.set(avgOut + 0.002, centerY, -0.005);
      steelParts.push(sideTurret);

      flushOpticBatches();

      if (optic.id === 'acog_2_5x') {
        const fiberMat = new StandardMaterial('vm_acog_fiber_mat', this.scene);
        fiberMat.emissiveColor = new Color3(0.95, 0.28, 0.16);
        fiberMat.disableLighting = true;
        const fiber = MeshBuilder.CreateCylinder(
          'vm_acog_fiber',
          { diameter: 0.0032, height: 0.026, tessellation: 10 },
          this.scene,
        );
        fiber.rotation.x = Math.PI * 0.5;
        fiber.position.set(0, centerY + avgOut + 0.0026, -0.024);
        fiber.material = fiberMat;
        addPart(fiber, this.opticRailSocket);
      }

      const lensRadius = (rRearIn + rFrontIn) * 0.5 * 0.98;
      const lens = MeshBuilder.CreateDisc(
        'vm_optic_reticle_lens',
        { radius: lensRadius, tessellation: 32 },
        this.scene,
      );
      lens.position.set(0, centerY, -0.004);
      const reticleTex = this.createReticleTexture(optic, false);
      const lensMat = new StandardMaterial('vm_optic_reticle_mat', this.scene);
      lensMat.emissiveTexture = reticleTex;
      lensMat.opacityTexture = reticleTex;
      lensMat.diffuseColor = Color3.Black();
      lensMat.specularColor = Color3.Black();
      lensMat.disableLighting = true;
      lensMat.backFaceCulling = false;
      lens.material = lensMat;
      addPart(lens, this.opticRailSocket);
      return;
    }

    // Sculpted Holographic 1X (EOTech EXPS3 chamfered hood + low forward battery box) & Open Reflex 1X
    const isHolo = optic.id === 'holo';
    const frameDepth = isHolo ? 0.032 : 0.014;
    const clampH = mountQdRailClamp(isHolo ? 0.056 : 0.036, 0.023);
    const windowBottomY = centerY - hh;
    const deckH = Math.max(0.0045, windowBottomY - clampH);
    const wallThick = isHolo ? 0.0026 : 0.0020;

    const baseDeck = MeshBuilder.CreateBox(
      'vm_optic_base',
      { width: optic.housingWidth + wallThick * 2.4, height: deckH, depth: isHolo ? 0.044 : 0.034 },
      this.scene,
    );
    baseDeck.position.set(0, clampH + deckH * 0.5 - 0.0005, isHolo ? -0.004 : -0.002);
    bodyParts.push(baseDeck);

    if (isHolo) {
      // Low-profile forward CR123A battery box strictly BELOW windowBottomY so Holo ADS window is 100% unobstructed!
      const battH = Math.min(0.0085, clampH + deckH - 0.002);
      const battHousing = MeshBuilder.CreateBox(
        'vm_holo_battery_box',
        { width: optic.housingWidth * 0.86, height: battH, depth: 0.024 },
        this.scene,
      );
      battHousing.position.set(0, clampH + battH * 0.32, -0.034);
      battHousing.rotation.x = 0.08;
      bodyParts.push(battHousing);

      const battCap = MeshBuilder.CreateCylinder(
        'vm_holo_battery_cap',
        { diameter: 0.0085, height: 0.005, tessellation: 12 },
        this.scene,
      );
      battCap.rotation.z = Math.PI * 0.5;
      battCap.position.set(optic.housingWidth * 0.44, clampH + battH * 0.32, -0.036);
      steelParts.push(battCap);
    }

    // Watertight beveled hood: vertical side pillars, top arch, and 45-deg corner gussets overlap deeply (>2.5mm)
    // so zero V-shaped light seams can ever appear at upper-left or upper-right corners!
    const sideH = optic.housingHeight * 0.88;
    const bevelLen = 0.0145;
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
        { width: wallThick * 1.45, height: bevelLen, depth: frameDepth },
        this.scene,
      );
      bevel.position.set(side * (hw - 0.0012), centerY + hh - 0.0012, 0);
      bevel.rotation.z = side * Math.PI * 0.25;
      bodyParts.push(bevel);
    }

    const topArch = MeshBuilder.CreateBox(
      'vm_optic_top',
      { width: optic.housingWidth - 0.0025, height: wallThick * 1.15, depth: frameDepth },
      this.scene,
    );
    topArch.position.set(0, centerY + hh + wallThick * 0.45, 0);
    bodyParts.push(topArch);

    flushOpticBatches();

    const lens = MeshBuilder.CreatePlane(
      'vm_optic_reticle_lens',
      { width: optic.housingWidth * 0.94, height: optic.housingHeight * 0.94 },
      this.scene,
    );
    lens.position.set(0, centerY, -0.002);
    const reticleTex = this.createReticleTexture(optic, true);
    const lensMat = new StandardMaterial('vm_optic_reticle_mat', this.scene);
    lensMat.emissiveTexture = reticleTex;
    lensMat.opacityTexture = reticleTex;
    lensMat.diffuseColor = Color3.Black();
    lensMat.specularColor = Color3.Black();
    lensMat.disableLighting = true;
    lensMat.backFaceCulling = false;
    lens.material = lensMat;
    addPart(lens, this.opticRailSocket);
  }

  private createReticleTexture(optic: OpticSpec, invertY: boolean): DynamicTexture {
    const tex = new DynamicTexture(`reticle_${optic.id}`, { width: 256, height: 256 }, this.scene, false);
    tex.hasAlpha = true;
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 256, 256);

    ctx.fillStyle = 'rgba(42, 92, 124, 0.12)';
    ctx.fillRect(0, 0, 256, 256);

    const cx = 128;
    const cy = 128;
    ctx.strokeStyle = optic.reticleColor;
    ctx.fillStyle = optic.reticleColor;
    ctx.lineWidth = 4;

    if (optic.reticleStyle === 'dot') {
      // Bright illuminated 2-MOA crimson dot + subtle outer optic glow halo (visible cleanly in both hipfire & ADS!)
      const grad = ctx.createRadialGradient(cx, cy, 3, cx, cy, 24);
      grad.addColorStop(0.0, 'rgba(255, 80, 65, 0.95)');
      grad.addColorStop(0.42, 'rgba(255, 42, 42, 0.52)');
      grad.addColorStop(1.0, 'rgba(255, 24, 24, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff3838';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd2c8';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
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
      ctx.strokeStyle = 'rgba(14, 18, 22, 0.90)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx - 108, cy);
      ctx.lineTo(cx - 18, cy);
      ctx.moveTo(cx + 18, cy);
      ctx.lineTo(cx + 108, cy);
      ctx.moveTo(cx, cy + 16);
      ctx.lineTo(cx, cy + 104);
      for (let d = 32; d <= 80; d += 16) {
        const w = 13 - d * 0.09;
        ctx.moveTo(cx - w, cy + d);
        ctx.lineTo(cx + w, cy + d);
      }
      ctx.stroke();

      ctx.strokeStyle = optic.reticleColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy + 11);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + 11, cy + 11);
      ctx.stroke();
    }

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
    const { dt, adsAlpha, isSprinting, isMoving, speedHoriz, reloadProgress, isDryReload, inspectProgress } =
      input;

    const bobWeight = (isMoving ? Math.min(1, speedHoriz / 4.2) : 0) * (1 - adsAlpha * 0.88);
    this.bobPhase += dt * (isMoving ? 4.2 + speedHoriz * 1.4 : 1.5);
    const bobX = Math.cos(this.bobPhase) * 0.008 * bobWeight;
    const bobY =
      Math.abs(Math.sin(this.bobPhase)) * -0.009 * bobWeight +
      Math.sin(this.bobPhase * 0.5) * 0.0012 * (1 - adsAlpha);

    const swayGain = 1 - adsAlpha * 0.85;
    this.swaySmoothX += (input.swayX * swayGain - this.swaySmoothX) * Math.min(1, 12 * dt);
    this.swaySmoothY += (input.swayY * swayGain - this.swaySmoothY) * Math.min(1, 12 * dt);

    const sprintBlend = isSprinting && reloadProgress === 0 ? 1 - adsAlpha : 0;
    const baseX = this.hipPos.x + (this.adsPos.x - this.hipPos.x) * adsAlpha;
    const baseY = this.hipPos.y + (this.adsPos.y - this.hipPos.y) * adsAlpha;
    const baseZ = this.hipPos.z + (this.adsPos.z - this.hipPos.z) * adsAlpha;

    let posX = baseX + (this.sprintPos.x - baseX) * sprintBlend + bobX + this.swaySmoothX;
    let posY = baseY + (this.sprintPos.y - baseY) * sprintBlend + bobY + this.swaySmoothY;
    let posZ = baseZ + (this.sprintPos.z - baseZ) * sprintBlend + input.recoilKickZ;

    let rotX = input.recoilKickPitch * (1 - adsAlpha * 0.35) - sprintBlend * 0.24;
    let rotY = sprintBlend * 0.42 - this.swaySmoothX * 2.2;
    let rotZ = sprintBlend * -0.18 + this.swaySmoothX * 1.4;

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

      if (inspectProgress > 0) {
        const arc = Math.sin(inspectProgress * Math.PI);
        posX -= arc * 0.05;
        posY += arc * 0.03;
        rotY += arc * 0.55;
        rotZ += arc * 0.42;
      }
    }

    const meleeProgress = input.meleeProgress ?? 0;
    if (meleeProgress > 0) {
      const thrust = Math.sin(meleeProgress * Math.PI);
      posZ -= thrust * 0.22;
      posX -= thrust * 0.14;
      posY += thrust * 0.025;
      rotY += thrust * 0.62;
      rotZ += thrust * 0.34;
    }

    if (this.boltBlowback > 0) {
      this.boltBlowback = Math.max(0, this.boltBlowback - dt * 16);
      this.boltCarrier.position.z = this.boltRestPos.z + this.boltBlowback * 0.048;
    } else if (reloadProgress === 0) {
      this.boltCarrier.position.z = this.boltRestPos.z;
    }

    if (this.triggerPull > 0) {
      this.triggerPull = Math.max(0, this.triggerPull - dt * 20);
      this.trigger.position.z = this.triggerRestPos.z + this.triggerPull * 0.006;
    } else {
      this.trigger.position.z = this.triggerRestPos.z;
    }

    if (this.muzzleFlashTimer > 0 && this.muzzleFlashMesh) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashMesh.setEnabled(false);
      }
    }

    this.weaponPivot.position.set(posX, posY, posZ);
    this.weaponPivot.rotation.set(rotX, rotY, rotZ);
  }

  public getLoadout(): WeaponLoadout {
    return this.currentLoadout;
  }

  public dispose(): void {
    for (const inst of this.activeInstantiations) {
      inst.dispose();
    }
    this.activeInstantiations.length = 0;
    for (const m of this.viewmodelMeshes) {
      if (!m.isDisposed()) {
        m.dispose(false, true);
      }
    }
    this.viewmodelMeshes.length = 0;
    this.weaponPivot.dispose();
    this.root.dispose();
  }
}
