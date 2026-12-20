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
import {
  BARRELS,
  OPTICS,
  WEAPONS,
  type WeaponLoadout,
  type OpticSpec,
} from './weaponData';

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

/**
 * First-person tactical weapon & anatomically connected gloved arms viewmodel rendered
 * in the FrameGraph depth-cleared pass (zero wall-clipping).
 * Exposes standard weapon surgery sockets (`bolt_carrier`, `charging_handle`, `magazine`,
 * `trigger`, `muzzle_socket`, `ejection_port`, `optic_rail_socket`, `underbarrel_socket`)
 * that map 1:1 to Blender-edited Sketchfab GLBs in M3.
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
  private readonly viewmodelMeshes: AbstractMesh[] = [];
  private currentLoadout: WeaponLoadout;
  private boltBlowback = 0;
  private bobPhase = 0;
  private swaySmoothX = 0;
  private swaySmoothY = 0;
  private muzzleFlashMesh: AbstractMesh | null = null;
  private muzzleFlashTimer = 0;

  // Base local rest positions (right-handed: +X right, +Y up, -Z forward)
  private readonly hipPos = new Vector3(0.185, -0.175, -0.36);
  private readonly adsPos = new Vector3(0.0, -0.066, -0.25);
  private readonly sprintPos = new Vector3(0.11, -0.24, -0.30);

  constructor(scene: Scene, viewmodelCamera: Camera, initialLoadout: WeaponLoadout) {
    this.scene = scene;
    this.currentLoadout = { ...initialLoadout };

    this.root = new TransformNode('fp_viewmodel_root', scene);
    this.root.parent = viewmodelCamera;

    this.weaponPivot = new TransformNode('fp_weapon_pivot', scene);
    this.weaponPivot.parent = this.root;

    this.rebuildWeapon(initialLoadout);
  }

  public getMeshes(): AbstractMesh[] {
    return this.viewmodelMeshes;
  }

  public triggerShotImpulse(suppressed: boolean): void {
    this.boltBlowback = 1.0;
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
    for (const m of this.viewmodelMeshes) {
      m.dispose(false, true);
    }
    this.viewmodelMeshes.length = 0;
    for (const child of this.weaponPivot.getChildTransformNodes(true)) {
      child.dispose();
    }

    const spec = WEAPONS[loadout.weaponId];
    const optic = OPTICS[loadout.optic];
    const barrel = BARRELS[loadout.barrel];
    const dims = spec.modelDimensions;

    // Align ADS Y exactly with the chosen optic's optical centerline (< 1px parallax)
    this.adsPos.set(0.0, -optic.adsYOffset, -0.24 + optic.eyeReliefOffsetZ);

    const bodyMat = this.makePbr('vm_body_mat', dims.bodyColor, 0.40, 0.62);
    const accentMat = this.makePbr('vm_accent_mat', dims.accentColor, 0.54, 0.24);
    const steelMat = this.makePbr('vm_steel_mat', [0.22, 0.24, 0.27], 0.28, 0.86);
    const opticBodyMat = this.makePbr('vm_optic_mat', [0.13, 0.14, 0.16], 0.34, 0.72);
    const sleeveMat = this.makePbr('vm_sleeve_mat', [0.15, 0.18, 0.21], 0.86, 0.04);
    const cuffMat = this.makePbr('vm_cuff_mat', [0.11, 0.13, 0.15], 0.80, 0.08);
    const gloveMat = this.makePbr('vm_glove_mat', [0.09, 0.10, 0.11], 0.68, 0.10);

    const addPart = (mesh: AbstractMesh, parent: TransformNode = this.weaponPivot): AbstractMesh => {
      mesh.parent = parent;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.metadata = { isViewmodel: true, isWorldCollider: false };
      this.viewmodelMeshes.push(mesh);
      return mesh;
    };

    // Upper & lower receiver silhouette differentiated by weapon family
    const upper = MeshBuilder.CreateBox(
      'vm_upper_receiver',
      { width: 0.044, height: 0.044, depth: dims.receiverLen },
      this.scene,
    );
    upper.position.set(0, 0.008, -dims.receiverLen * 0.25);
    upper.material = bodyMat;
    addPart(upper);

    // Picatinny top rail
    const rail = MeshBuilder.CreateBox(
      'vm_top_rail',
      { width: 0.022, height: 0.007, depth: dims.receiverLen * 0.92 },
      this.scene,
    );
    rail.position.set(0, 0.033, -dims.receiverLen * 0.28);
    rail.material = steelMat;
    addPart(rail);

    // Handguard / Shroud lowered cleanly below optic riser line so high-mag optics never clip barrel/handguard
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

    // AK-family gas tube / Shotgun underbarrel tube silhouette cue
    if (loadout.weaponId === 'ak_tac' || loadout.weaponId === 'sasg_auto') {
      const gasTube = MeshBuilder.CreateCylinder(
        'vm_gas_tube',
        { diameter: 0.013, height: handguardLen * 0.88, tessellation: 10 },
        this.scene,
      );
      gasTube.rotation.x = Math.PI * 0.5;
      gasTube.position.set(0, 0.011, handguardCenterZ - 0.01);
      gasTube.material = steelMat;
      addPart(gasTube);
    } else if (spec.weaponClass === 'shotgun') {
      const magTube = MeshBuilder.CreateCylinder(
        'vm_mag_tube',
        { diameter: 0.021, height: dims.barrelLen * 0.85, tessellation: 10 },
        this.scene,
      );
      magTube.rotation.x = Math.PI * 0.5;
      magTube.position.set(0, -0.015, -dims.receiverLen * 0.75 - dims.barrelLen * 0.42);
      magTube.material = steelMat;
      addPart(magTube);
    }

    // Pistol grip + trigger guard
    const grip = MeshBuilder.CreateBox(
      'vm_pistol_grip',
      { width: 0.032, height: 0.095, depth: 0.042 },
      this.scene,
    );
    grip.position.set(0, -0.056, 0.03);
    grip.rotation.x = 0.26;
    grip.material = accentMat;
    addPart(grip);

    if (spec.weaponClass !== 'sidearm') {
      const stock = MeshBuilder.CreateBox(
        'vm_stock',
        { width: 0.036, height: 0.062, depth: 0.22 },
        this.scene,
      );
      stock.position.set(0, -0.006, dims.receiverLen * 0.25 + 0.11);
      stock.material = accentMat;
      addPart(stock);
    }

    // Barrel cylinder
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

    // --- Named Surgery Sockets ---
    this.boltCarrier = new TransformNode('bolt_carrier', this.scene);
    this.boltCarrier.parent = this.weaponPivot;
    this.boltCarrier.position.set(0.023, 0.011, -0.03);
    const boltPlate = MeshBuilder.CreateBox(
      'vm_bolt_plate',
      { width: 0.006, height: 0.015, depth: 0.068 },
      this.scene,
    );
    boltPlate.material = steelMat;
    addPart(boltPlate, this.boltCarrier);

    this.chargingHandle = new TransformNode('charging_handle', this.scene);
    this.chargingHandle.parent = this.weaponPivot;
    this.chargingHandle.position.set(-0.028, 0.020, -0.06);
    const chMesh = MeshBuilder.CreateBox(
      'vm_charging_handle',
      { width: 0.024, height: 0.009, depth: 0.014 },
      this.scene,
    );
    chMesh.material = steelMat;
    addPart(chMesh, this.chargingHandle);

    this.magazine = new TransformNode('magazine', this.scene);
    this.magazine.parent = this.weaponPivot;
    this.magazine.position.set(0, -0.068, -0.085);
    const isCurvedAk = loadout.weaponId === 'ak_tac';
    const magMesh = MeshBuilder.CreateBox(
      'vm_magazine_mesh',
      {
        width: spec.weaponClass === 'shotgun' ? 0.024 : 0.026,
        height: spec.weaponClass === 'shotgun' ? 0.042 : isCurvedAk ? 0.155 : 0.132,
        depth: isCurvedAk ? 0.062 : 0.054,
      },
      this.scene,
    );
    magMesh.rotation.x = isCurvedAk ? -0.28 : -0.14;
    magMesh.material = isCurvedAk ? accentMat : bodyMat;
    addPart(magMesh, this.magazine);

    this.trigger = new TransformNode('trigger', this.scene);
    this.trigger.parent = this.weaponPivot;
    this.trigger.position.set(0, -0.028, -0.004);
    const trigMesh = MeshBuilder.CreateBox(
      'vm_trigger',
      { width: 0.006, height: 0.020, depth: 0.008 },
      this.scene,
    );
    trigMesh.material = steelMat;
    addPart(trigMesh, this.trigger);

    this.ejectionPort = new TransformNode('ejection_port', this.scene);
    this.ejectionPort.parent = this.weaponPivot;
    this.ejectionPort.position.set(0.032, 0.015, -0.05);

    const muzzleZ = barrelStartZ - dims.barrelLen - barrel.lengthOffset;
    this.muzzleSocket = new TransformNode('muzzle_socket', this.scene);
    this.muzzleSocket.parent = this.weaponPivot;
    this.muzzleSocket.position.set(0, -0.003, muzzleZ);

    if (loadout.barrel !== 'standard') {
      const attMesh = MeshBuilder.CreateCylinder(
        `vm_barrel_${loadout.barrel}`,
        {
          diameter: barrel.suppressor ? 0.035 : 0.025,
          height: Math.max(0.045, barrel.lengthOffset + 0.02),
          tessellation: 12,
        },
        this.scene,
      );
      attMesh.rotation.x = Math.PI * 0.5;
      attMesh.position.set(0, 0, barrel.lengthOffset * 0.5);
      attMesh.material = steelMat;
      addPart(attMesh, this.muzzleSocket);
    }

    const flashMat = new StandardMaterial('vm_muzzle_flash_mat', this.scene);
    flashMat.emissiveColor = new Color3(1.0, 0.78, 0.32);
    flashMat.disableLighting = true;
    flashMat.alpha = 0.88;
    const flash = MeshBuilder.CreateDisc(
      'vm_muzzle_flash',
      { radius: 0.062, tessellation: 6 },
      this.scene,
    );
    flash.position.set(0, 0, -0.025);
    flash.material = flashMat;
    flash.setEnabled(false);
    this.muzzleFlashMesh = addPart(flash, this.muzzleSocket);

    // Optic rail socket + precision-fitted 3D Optic Housing (cylindrical tube for 1.5x/ACOG!)
    this.opticRailSocket = new TransformNode('optic_rail_socket', this.scene);
    this.opticRailSocket.parent = this.weaponPivot;
    this.opticRailSocket.position.set(0, 0.036, -0.045);
    this.buildOpticHousing(optic, opticBodyMat, steelMat, addPart);

    // Underbarrel socket + Foregrip + Support Hand Contact Point
    const underZ = handguardCenterZ - 0.015;
    this.underbarrelSocket = new TransformNode('underbarrel_socket', this.scene);
    this.underbarrelSocket.parent = this.weaponPivot;
    this.underbarrelSocket.position.set(0, -0.014, underZ);

    let leftHandGripPos = new Vector3(-0.008, -0.018, underZ);

    if (loadout.grip === 'vertical_grip') {
      const vgrip = MeshBuilder.CreateCylinder(
        'vm_vertical_grip',
        { diameter: 0.026, height: 0.090, tessellation: 10 },
        this.scene,
      );
      vgrip.position.set(0, -0.045, 0);
      vgrip.material = opticBodyMat;
      addPart(vgrip, this.underbarrelSocket);
      // Gloved left hand wraps directly around the vertical foregrip!
      leftHandGripPos = new Vector3(0.0, -0.056, underZ);
    } else if (loadout.grip === 'angled_grip') {
      const agrip = MeshBuilder.CreateBox(
        'vm_angled_grip',
        { width: 0.026, height: 0.026, depth: 0.092 },
        this.scene,
      );
      agrip.position.set(0, -0.014, 0);
      agrip.rotation.x = 0.32;
      agrip.material = opticBodyMat;
      addPart(agrip, this.underbarrelSocket);
      leftHandGripPos = new Vector3(-0.006, -0.028, underZ);
    }

    // --- Anatomically Connected Gloved Arms & Sleeves (Zero Floating Gaps!) ---
    // Right hand wraps pistol grip, connected continuously back to right shoulder
    const rightHandPos = new Vector3(0.006, -0.056, 0.032);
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

    // Left hand wraps vertical foregrip / angled grip / handguard, connected continuously to left shoulder
    const leftGlove = MeshBuilder.CreateBox(
      'vm_left_glove',
      { width: 0.048, height: 0.050, depth: 0.062 },
      this.scene,
    );
    leftGlove.position.copyFrom(leftHandGripPos);
    leftGlove.material = gloveMat;
    addPart(leftGlove);

    // Elbow tucked low and naturally down-left so it NEVER floats in bottom-center or intrudes on ADS!
    const leftElbowPos = new Vector3(-0.22, -0.26, 0.14);
    this.buildConnectedLimb('vm_left_arm', leftHandGripPos, leftElbowPos, 0.048, sleeveMat, cuffMat, addPart);
  }

  /**
   * Constructs a watertight wrist cuff + forearm sleeve cylinder directly connecting
   * `handPos` to `elbowPos` with zero separation gaps.
   */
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
    const limbRoot = new TransformNode(`${name}_root`, this.scene);
    limbRoot.parent = this.weaponPivot;
    limbRoot.position.copyFrom(handPos);
    limbRoot.lookAt(elbowPos);

    // Note: in right-handed lookAt, +Z points toward target or -Z depending on Babylon convention;
    // align using exact midpoint + lookAt on a child mesh stretched along Z.
    const wristLen = Math.min(0.055, totalLen * 0.25);
    const wrist = MeshBuilder.CreateBox(
      `${name}_wrist`,
      { width: diameter * 0.92, height: diameter * 0.88, depth: wristLen },
      this.scene,
    );
    const wristMid = handPos.add(dir.scale(wristLen * 0.5));
    wrist.position.copyFrom(wristMid);
    wrist.lookAt(elbowPos);
    wrist.material = cuffMat;
    addPart(wrist);

    const sleeveLen = totalLen - wristLen * 0.7;
    const sleeve = MeshBuilder.CreateBox(
      `${name}_sleeve`,
      { width: diameter * 1.15, height: diameter * 1.08, depth: sleeveLen },
      this.scene,
    );
    const sleeveMid = handPos.add(dir.scale(wristLen * 0.7 + sleeveLen * 0.5));
    sleeve.position.copyFrom(sleeveMid);
    sleeve.lookAt(elbowPos);
    sleeve.material = sleeveMat;
    addPart(sleeve);

    limbRoot.dispose();
  }

  private buildOpticHousing(
    optic: OpticSpec,
    bodyMat: PBRMaterial,
    steelMat: PBRMaterial,
    addPart: (mesh: AbstractMesh, parent?: TransformNode) => AbstractMesh,
  ): void {
    // Optical axis sits at local Y = centerY above opticRailSocket (socket is at Y=0.036)
    const centerY = optic.adsYOffset - 0.036;
    const hw = optic.housingWidth * 0.5;
    const hh = optic.housingHeight * 0.5;

    if (optic.id === 'iron') {
      const leftPost = MeshBuilder.CreateBox(
        'vm_iron_rear_l',
        { width: 0.004, height: 0.015, depth: 0.012 },
        this.scene,
      );
      leftPost.position.set(-0.0085, centerY, 0.02);
      leftPost.material = steelMat;
      addPart(leftPost, this.opticRailSocket);

      const rightPost = MeshBuilder.CreateBox(
        'vm_iron_rear_r',
        { width: 0.004, height: 0.015, depth: 0.012 },
        this.scene,
      );
      rightPost.position.set(0.0085, centerY, 0.02);
      rightPost.material = steelMat;
      addPart(rightPost, this.opticRailSocket);

      const frontTip = MeshBuilder.CreateBox(
        'vm_iron_front_tip',
        { width: 0.003, height: 0.013, depth: 0.004 },
        this.scene,
      );
      frontTip.position.set(0, centerY - 0.002, -0.26);
      const glow = new StandardMaterial('vm_tritium_mat', this.scene);
      glow.emissiveColor = Color3.FromHexString(optic.reticleColor);
      glow.disableLighting = true;
      frontTip.material = glow;
      addPart(frontTip, this.opticRailSocket);
      return;
    }

    const isMagnifiedTube = optic.id === 'scope_1_5x' || optic.id === 'acog_2_5x';

    if (isMagnifiedTube) {
      // Sculpted 36-segment flared Trijicon-style hollow scope tube (1 draw call, sleek ~12px tactical rim!)
      const rRearIn = optic.id === 'acog_2_5x' ? 0.0238 : 0.0222;
      const rRearOut = rRearIn + 0.0020;
      const rFrontIn = optic.id === 'acog_2_5x' ? 0.0315 : 0.0286;
      const rFrontOut = rFrontIn + 0.0022;
      const yRear = 0.026;
      const yFront = optic.id === 'acog_2_5x' ? -0.044 : -0.036;

      // Seated rail mount riser connecting cleanly from Picatinny rail (Y=0) up to scope bottom
      const tubeBottomY = centerY - rRearOut;
      const riserHeight = Math.max(0.008, tubeBottomY + 0.002);
      const riser = MeshBuilder.CreateBox(
        'vm_scope_riser',
        { width: 0.020, height: riserHeight, depth: 0.048 },
        this.scene,
      );
      riser.position.set(0, riserHeight * 0.5, -0.006);
      riser.material = steelMat;
      addPart(riser, this.opticRailSocket);

      // Hollow flared lathe revolved around Y, then rotated +90 deg around X so +Y -> +Z (rear) and -Y -> -Z (front)
      const profile = [
        new Vector3(rRearIn, yRear, 0),
        new Vector3(rRearOut, yRear, 0),
        new Vector3(rFrontOut, yFront, 0),
        new Vector3(rFrontIn, yFront, 0),
        new Vector3(rRearIn, yRear, 0),
      ];
      const scopeTube = MeshBuilder.CreateLathe(
        'vm_scope_tube',
        {
          shape: profile,
          tessellation: 36,
          sideOrientation: Mesh.DOUBLESIDE,
        },
        this.scene,
      );
      scopeTube.rotation.x = Math.PI * 0.5;
      scopeTube.position.set(0, centerY, 0);
      scopeTube.material = bodyMat;
      addPart(scopeTube, this.opticRailSocket);

      // Top elevation turret + fiber-optic collector rod on ACOG for authentic silhouette
      const turret = MeshBuilder.CreateCylinder(
        'vm_scope_turret',
        { diameter: 0.010, height: 0.007, tessellation: 12 },
        this.scene,
      );
      turret.position.set(0, centerY + (rRearOut + rFrontOut) * 0.5 + 0.0025, -0.008);
      turret.material = steelMat;
      addPart(turret, this.opticRailSocket);

      // Circular reticle glass disc centered EXACTLY on (0, centerY, 0)
      // Note: CreateDisc UVs invert V relative to CreatePlane, so pass invertY=false to render upright!
      const lensRadius = (rRearIn + rFrontIn) * 0.5 * 0.985;
      const lens = MeshBuilder.CreateDisc(
        'vm_optic_reticle_lens',
        { radius: lensRadius, tessellation: 36 },
        this.scene,
      );
      lens.position.set(0, centerY, -0.006);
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

    // Precision 1x Holographic / Red Dot / Reflex open housing — sleek low-profile deck + narrow rail clamp stem!
    const windowBottomY = centerY - hh;
    const deckHeight = 0.0085;
    const stemHeight = Math.max(0.004, windowBottomY - deckHeight);
    const frameDepth = optic.id === 'holo' ? 0.042 : 0.032;
    const wallThick = 0.0020;

    // Narrow rail clamp riser stem connecting Picatinny rail (Y=0) to optic deck (leaves lower peripheral view wide open!)
    const stem = MeshBuilder.CreateBox(
      'vm_optic_stem',
      { width: 0.017, height: stemHeight + 0.001, depth: frameDepth + 0.008 },
      this.scene,
    );
    stem.position.set(0, stemHeight * 0.5, 0);
    stem.material = steelMat;
    addPart(stem, this.opticRailSocket);

    // Slim EOTech-style housing deck right beneath the sight glass
    const base = MeshBuilder.CreateBox(
      'vm_optic_base',
      { width: optic.housingWidth + wallThick * 2, height: deckHeight, depth: frameDepth + 0.010 },
      this.scene,
    );
    base.position.set(0, windowBottomY - deckHeight * 0.5, 0);
    base.material = bodyMat;
    addPart(base, this.opticRailSocket);

    // Sleek 2.0mm side pillars start strictly at `windowBottomY` and end flush at `centerY + hh`
    const leftWall = MeshBuilder.CreateBox(
      'vm_optic_l',
      { width: wallThick, height: optic.housingHeight, depth: frameDepth },
      this.scene,
    );
    leftWall.position.set(-hw - wallThick * 0.5, centerY, 0);
    leftWall.material = bodyMat;
    addPart(leftWall, this.opticRailSocket);

    const rightWall = MeshBuilder.CreateBox(
      'vm_optic_r',
      { width: wallThick, height: optic.housingHeight, depth: frameDepth },
      this.scene,
    );
    rightWall.position.set(hw + wallThick * 0.5, centerY, 0);
    rightWall.material = bodyMat;
    addPart(rightWall, this.opticRailSocket);

    const topHood = MeshBuilder.CreateBox(
      'vm_optic_top',
      { width: optic.housingWidth + wallThick * 2, height: wallThick, depth: frameDepth },
      this.scene,
    );
    topHood.position.set(0, centerY + hh + wallThick * 0.5, 0);
    topHood.material = bodyMat;
    addPart(topHood, this.opticRailSocket);

    const lens = MeshBuilder.CreatePlane(
      'vm_optic_reticle_lens',
      { width: optic.housingWidth * 0.96, height: optic.housingHeight * 0.96 },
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

    // Subtle crisp optical glass tint so lenses read naturally without obscuring dark interiors
    ctx.fillStyle = 'rgba(42, 92, 124, 0.12)';
    ctx.fillRect(0, 0, 256, 256);

    const cx = 128;
    const cy = 128;
    ctx.strokeStyle = optic.reticleColor;
    ctx.fillStyle = optic.reticleColor;
    ctx.lineWidth = 4;

    if (optic.reticleStyle === 'dot') {
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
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
      // Crisp black BDC stadia lines descending BELOW the upward-pointing illuminated red chevron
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

      // Upward-pointing illuminated red chevron (^), tip dead-center on optical axis (cx, cy)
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
        this.magazine.position.y = -0.068 - (reloadProgress / 0.32) * 0.16;
      } else if (reloadProgress < 0.68) {
        this.magazine.position.y = -0.068 - (1 - (reloadProgress - 0.32) / 0.36) * 0.16;
      } else {
        this.magazine.position.y = -0.068;
      }

      if (isDryReload && reloadProgress > 0.72) {
        const pull = Math.sin(((reloadProgress - 0.72) / 0.28) * Math.PI);
        this.chargingHandle.position.z = -0.06 + pull * 0.065;
        this.boltCarrier.position.z = -0.03 + pull * 0.055;
      } else {
        this.chargingHandle.position.z = -0.06;
      }
    } else {
      this.magazine.position.y = -0.068;
      this.chargingHandle.position.z = -0.06;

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
      this.boltCarrier.position.z = -0.03 + this.boltBlowback * 0.048;
    } else if (reloadProgress === 0) {
      this.boltCarrier.position.z = -0.03;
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
    for (const m of this.viewmodelMeshes) {
      m.dispose(false, true);
    }
    this.viewmodelMeshes.length = 0;
    this.weaponPivot.dispose();
    this.root.dispose();
  }
}
