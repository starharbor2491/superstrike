import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import type { Material } from '@babylonjs/core/Materials/material';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { InstantiatedEntries } from '@babylonjs/core/assetContainer';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import {
  BARRELS,
  OPTICS,
  RETICLE_COLORS,
  WEAPON_CAMOS,
  WEAPONS,
  type WeaponCamoSpec,
  type WeaponId,
  type WeaponLoadout,
} from './weaponData';
import {
  buildCustomSculptedWeapon,
  CUSTOM_SCULPTED_WEAPONS,
} from './customWeaponSculpt';

export type GunsmithFocusSlot = 'overview' | 'optic' | 'barrel' | 'grip' | 'camo';

export interface GunsmithProjectedNode {
  slot: 'optic' | 'barrel' | 'grip' | 'camo';
  label: string;
  screenX: number;
  screenY: number;
}

const NATIVE_FOREGRIP_WEAPONS: ReadonlySet<WeaponId> = new Set([
  'vector_45',
  'mp7_sd',
  'm870_breach',
  'super_shorty',
  'awm_338',
  'barrett_50',
]);

/**
 * Dedicated 3D Call-of-Duty-style Interactive Gunsmith Workbench Showcase.
 * Renders the player's actual edited GLB weapon + sculpted optic + muzzle + underbarrel + live camo
 * centered cleanly in the open right-hand stage window (zero stats-panel occlusion!) above a dark
 * brushed-steel armory gun wall with 3-point studio lighting and live 3D-to-2D attachment callouts.
 */
export class GunsmithShowcaseRig {
  public readonly camera: FreeCamera;
  public readonly stageOrigin = new Vector3(0, -32, 0);

  private readonly scene: Scene;
  private readonly assetRegistry?: TacticalAssetRegistry;
  private readonly stageRoot: TransformNode;
  private readonly turntable: TransformNode;
  private readonly weaponMount: TransformNode;
  private readonly stageMeshes: AbstractMesh[] = [];
  private readonly stageLights: Array<{ light: PointLight; activeIntensity: number }> = [];
  private readonly proceduralMeshes: AbstractMesh[] = [];
  private readonly ownedNodes: TransformNode[] = [];
  private readonly ownedMaterials: Material[] = [];
  private readonly activeInsts: InstantiatedEntries[] = [];
  private camoTex: DynamicTexture | null = null;
  private active = false;

  // Live 3D socket refs for projecting COD-style floating attachment callout pins!
  private activeOpticSocket: TransformNode | null = null;
  private activeMuzzleSocket: TransformNode | null = null;
  private activeGripSocket: TransformNode | null = null;
  private currentWeaponId: WeaponId = 'm4_cqb';

  private orbitYaw = 0.24;
  private orbitPitch = 0.11;
  private orbitDist = 1.24;
  private targetYaw = 0.24;
  private targetPitch = 0.11;
  private targetDist = 1.24;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private pulseTimer = 0;
  private readonly projViewport = new Viewport(0, 0, 1280, 720);
  private readonly projIdentity = Matrix.Identity();
  private readonly projVp = Matrix.Identity();
  private readonly projWorld = new Vector3();
  private readonly projScreen = new Vector3();

  constructor(scene: Scene, assetRegistry?: TacticalAssetRegistry, initialLoadout?: WeaponLoadout) {
    this.scene = scene;
    this.assetRegistry = assetRegistry;

    this.stageRoot = new TransformNode('gunsmith_stage_root', scene);
    this.stageRoot.position.copyFrom(this.stageOrigin);

    this.turntable = new TransformNode('gunsmith_turntable', scene);
    this.turntable.parent = this.stageRoot;
    this.turntable.position.set(0.14, 0.36, 0);

    this.weaponMount = new TransformNode('gunsmith_weapon_mount', scene);
    this.weaponMount.parent = this.turntable;

    this.camera = new FreeCamera('gunsmith_showcase_cam', this.stageOrigin.add(new Vector3(0.45, 0.52, 1.24)), scene);
    this.camera.minZ = 0.04;
    this.camera.maxZ = 40;
    this.camera.fov = (40 * Math.PI) / 180;

    this.buildArmoryBenchStage();
    if (initialLoadout) {
      this.rebuildPreview(initialLoadout);
    }
    this.setActive(false);
  }

  private buildArmoryBenchStage(): void {
    const benchMat = new PBRMaterial('gs_bench_mat', this.scene);
    benchMat.albedoColor = new Color3(0.065, 0.082, 0.105);
    benchMat.roughness = 0.44;
    benchMat.metallic = 0.58;
    benchMat.usePhysicalLightFalloff = false;
    benchMat.environmentIntensity = 0.65;

    const wallMat = new PBRMaterial('gs_wall_mat', this.scene);
    wallMat.albedoColor = new Color3(0.042, 0.056, 0.078);
    wallMat.roughness = 0.74;
    wallMat.metallic = 0.20;
    wallMat.usePhysicalLightFalloff = false;
    wallMat.environmentIntensity = 0.38;

    const slatMat = new PBRMaterial('gs_slat_mat', this.scene);
    slatMat.albedoColor = new Color3(0.056, 0.070, 0.092);
    slatMat.roughness = 0.54;
    slatMat.metallic = 0.48;
    slatMat.usePhysicalLightFalloff = false;
    slatMat.environmentIntensity = 0.45;

    const pillarMat = new PBRMaterial('gs_pillar_mat', this.scene);
    pillarMat.albedoColor = new Color3(0.040, 0.050, 0.068);
    pillarMat.roughness = 0.50;
    pillarMat.metallic = 0.60;
    pillarMat.usePhysicalLightFalloff = false;

    const stripMat = new StandardMaterial('gs_strip_glow', this.scene);
    stripMat.emissiveColor = new Color3(0.42, 1.15, 1.85);
    stripMat.diffuseColor = Color3.Black();
    stripMat.disableLighting = true;

    const addStageBox = (
      name: string,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: PBRMaterial | StandardMaterial,
    ): void => {
      const m = MeshBuilder.CreateBox(`gs_${name}`, { width: w, height: h, depth: d }, this.scene);
      m.parent = this.stageRoot;
      m.position.set(x, y, z);
      m.material = mat;
      m.isPickable = false;
      this.stageMeshes.push(m);
    };

    // Moody Call-of-Duty Armory Gun Wall: clear center silhouette bay (pillars pushed to outer wings!)
    addStageBox('table', 6.4, 0.14, 3.0, 0, -0.07, 0, benchMat);
    addStageBox('table_mat', 1.48, 0.012, 0.56, 0.08, 0.006, 0, slatMat);
    addStageBox('pegboard_back', 8.4, 5.2, 0.16, 0, 1.6, -1.60, wallMat);
    addStageBox('floor_drop', 9.0, 0.12, 9.0, 0, -1.0, 0, wallMat);
    for (let i = 0; i < 7; i++) {
      addStageBox(`peg_rail_${i}`, 7.2, 0.022, 0.022, 0, 0.18 + i * 0.30, -1.50, slatMat);
    }
    for (const px of [-2.65, -1.68, 1.72, 2.70]) {
      addStageBox(`armory_rib_${px}`, 0.12, 4.4, 0.14, px, 1.5, -1.46, pillarMat);
    }
    // Overhead diffused studio canopy strip
    addStageBox('led_top', 2.2, 0.026, 0.045, 0.08, 1.54, -0.25, stripMat);

    // Focused 4-point COD-style Armory Studio Lighting (strictly disabled outside Gunsmith!)
    const addStudioLight = (
      id: string,
      x: number,
      y: number,
      z: number,
      color: Color3,
      intensity: number,
    ): void => {
      const light = new PointLight(`gs_light_${id}`, new Vector3(x, y, z), this.scene);
      light.parent = this.stageRoot;
      light.diffuse = color;
      light.specular = color;
      light.range = 8.5;
      light.intensity = 0;
      light.setEnabled(false);
      this.stageLights.push({ light, activeIntensity: intensity });
    };
    addStudioLight('key', 0.90, 1.30, 1.40, new Color3(0.95, 0.98, 1.0), 2.15);
    addStudioLight('rim', -1.25, 1.02, -0.82, new Color3(1.0, 0.80, 0.48), 2.05);
    addStudioLight('fill', -0.90, 0.46, 1.32, new Color3(0.68, 0.86, 1.0), 1.45);
    // Soft cool steel backlight grazing the gun wall behind the firearm so matte-black optics & barrels silhouette cleanly!
    addStudioLight('wall_wash', 0.14, 0.58, -1.22, new Color3(0.45, 0.68, 0.96), 1.55);
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.stageRoot.setEnabled(active);
    for (const entry of this.stageLights) {
      entry.light.setEnabled(active);
      entry.light.intensity = active ? entry.activeIntensity : 0;
    }
    if (active) {
      this.targetYaw = 0.24;
      this.targetPitch = 0.11;
      this.targetDist = 1.24;
      this.orbitYaw = 0.24;
      this.orbitPitch = 0.11;
      this.orbitDist = 1.24;
      this.updateCamera();
    } else {
      this.dragging = false;
    }
  }

  public isActive(): boolean {
    return this.active;
  }

  public getPreviewMeshCount(): number {
    let count = this.proceduralMeshes.filter((m) => !m.isDisposed()).length;
    for (const inst of this.activeInsts) {
      for (const root of inst.rootNodes) {
        if (!root.isDisposed()) {
          count += root.getChildMeshes(false).filter((m) => !m.isDisposed()).length;
        }
      }
    }
    return count;
  }

  /** Projects live 3D weapon attachment sockets onto 2D screen coordinates for COD-style callout pins. */
  public getProjectedAttachmentNodes(viewportW: number, viewportH: number): GunsmithProjectedNode[] {
    if (!this.active || viewportW <= 0 || viewportH <= 0) return [];
    this.projViewport.x = 0;
    this.projViewport.y = 0;
    this.projViewport.width = viewportW;
    this.projViewport.height = viewportH;
    this.camera.getViewMatrix().multiplyToRef(this.camera.getProjectionMatrix(), this.projVp);

    const spec = WEAPONS[this.currentWeaponId];
    const isMelee = spec.weaponClass === 'melee';
    const hasUnderbarrelRail = !isMelee && !(spec.allowedGrips.length === 1 && spec.allowedGrips[0] === 'none');

    const out: GunsmithProjectedNode[] = [];
    const projectNode = (
      slot: GunsmithProjectedNode['slot'],
      label: string,
      absPos: Vector3,
      ox: number,
      oy: number,
      oz: number,
    ): void => {
      this.projWorld.set(absPos.x + ox, absPos.y + oy, absPos.z + oz);
      Vector3.ProjectToRef(
        this.projWorld,
        this.projIdentity,
        this.projVp,
        this.projViewport,
        this.projScreen,
      );
      if (
        Number.isFinite(this.projScreen.x) &&
        Number.isFinite(this.projScreen.y) &&
        this.projScreen.z >= 0 &&
        this.projScreen.z <= 1
      ) {
        out.push({ slot, label, screenX: this.projScreen.x, screenY: this.projScreen.y });
      }
    };

    if (!isMelee && this.activeOpticSocket && !this.activeOpticSocket.isDisposed()) {
      projectNode('optic', 'OPTIC', this.activeOpticSocket.getAbsolutePosition(), 0, 0.075, 0);
    }
    if (!isMelee && this.activeMuzzleSocket && !this.activeMuzzleSocket.isDisposed()) {
      projectNode('barrel', 'MUZZLE', this.activeMuzzleSocket.getAbsolutePosition(), 0, 0.045, 0);
    }
    if (hasUnderbarrelRail && this.activeGripSocket && !this.activeGripSocket.isDisposed()) {
      projectNode('grip', 'UNDERBARREL', this.activeGripSocket.getAbsolutePosition(), 0, -0.055, 0);
    }
    projectNode('camo', 'FINISH', this.weaponMount.getAbsolutePosition(), 0.24, -0.04, 0);
    return out;
  }

  public setLoadout(loadout: WeaponLoadout): void {
    this.rebuildPreview(loadout);
  }

  public orbitBy(dx: number, dy: number): void {
    if (!this.active) return;
    this.targetYaw -= dx * 0.009;
    this.targetPitch = Math.max(-0.42, Math.min(0.62, this.targetPitch + dy * 0.007));
  }

  public zoomBy(deltaY: number): void {
    if (!this.active) return;
    this.targetDist = Math.max(0.76, Math.min(1.68, this.targetDist + deltaY * 0.0008));
  }

  public onPointerDown(clientX: number, clientY: number): void {
    if (!this.active) return;
    this.dragging = true;
    this.lastX = clientX;
    this.lastY = clientY;
  }

  public onPointerMove(clientX: number, clientY: number): void {
    if (!this.active || !this.dragging) return;
    const dx = clientX - this.lastX;
    const dy = clientY - this.lastY;
    this.lastX = clientX;
    this.lastY = clientY;
    this.orbitBy(dx, dy);
  }

  public onPointerUp(): void {
    this.dragging = false;
  }

  public onWheel(deltaY: number): void {
    this.zoomBy(deltaY);
  }

  public focusSlot(slot: GunsmithFocusSlot): void {
    this.pulseTimer = 0.35;
    if (slot === 'optic') {
      this.targetYaw = 0.16;
      this.targetPitch = 0.14;
      this.targetDist = 1.18;
    } else if (slot === 'barrel') {
      this.targetYaw = 0.40;
      this.targetPitch = 0.09;
      this.targetDist = 1.24;
    } else if (slot === 'grip') {
      this.targetYaw = -0.24;
      this.targetPitch = -0.04;
      this.targetDist = 1.22;
    } else {
      this.targetYaw = 0.24;
      this.targetPitch = 0.11;
      this.targetDist = 1.28;
    }
  }

  private clearPreview(): void {
    this.activeOpticSocket = null;
    this.activeMuzzleSocket = null;
    this.activeGripSocket = null;

    for (const m of this.proceduralMeshes) {
      if (!m.isDisposed()) m.dispose(false, false);
    }
    this.proceduralMeshes.length = 0;

    for (const n of this.ownedNodes) {
      if (!n.isDisposed()) n.dispose(false, false);
    }
    this.ownedNodes.length = 0;

    for (const inst of this.activeInsts) {
      inst.dispose();
    }
    this.activeInsts.length = 0;

    for (const mat of this.ownedMaterials) {
      mat.dispose(false, false);
    }
    this.ownedMaterials.length = 0;

    this.camoTex?.dispose();
    this.camoTex = null;
  }

  public rebuildPreview(loadout: WeaponLoadout): void {
    this.clearPreview();
    this.currentWeaponId = loadout.weaponId;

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
    const barrel = BARRELS[safeBarrelId];
    const camo = WEAPON_CAMOS[loadout.camo ?? 'matte_black'] ?? WEAPON_CAMOS.matte_black;
    const isMatteBlack = camo.id === 'matte_black';
    this.camoTex = this.createCamoTexture(camo);

    const useCustomSculpt = CUSTOM_SCULPTED_WEAPONS.has(loadout.weaponId);
    const inst = useCustomSculpt
      ? null
      : (this.assetRegistry?.instantiate(`weapons/${loadout.weaponId}.glb`, `gs_wep_${loadout.weaponId}`, true, true) ??
        null);
    let opticSocket: TransformNode | null = null;
    let muzzleSocket: TransformNode | null = null;
    let gripSocket: TransformNode | null = null;

    // Sleek dark anodized machined gunmetal & matte charcoal polymer hardware (zero pale grey Lego bricks!)
    const attMat = new PBRMaterial('gs_att_mat', this.scene);
    attMat.albedoColor = new Color3(0.068, 0.076, 0.090);
    attMat.roughness = 0.34;
    attMat.metallic = 0.78;
    attMat.usePhysicalLightFalloff = false;
    attMat.environmentIntensity = 0.85;
    this.ownedMaterials.push(attMat);

    const polymerMat = new PBRMaterial('gs_poly_mat', this.scene);
    polymerMat.albedoColor = new Color3(0.044, 0.048, 0.056);
    polymerMat.roughness = 0.72;
    polymerMat.metallic = 0.14;
    polymerMat.specularIntensity = 0.34;
    polymerMat.usePhysicalLightFalloff = false;
    polymerMat.environmentIntensity = 0.42;
    this.ownedMaterials.push(polymerMat);

    const boreDarkMat = new PBRMaterial('gs_bore_dark', this.scene);
    boreDarkMat.albedoColor = new Color3(0.015, 0.017, 0.020);
    boreDarkMat.roughness = 0.92;
    boreDarkMat.metallic = 0.08;
    boreDarkMat.usePhysicalLightFalloff = false;
    boreDarkMat.environmentIntensity = 0.15;
    this.ownedMaterials.push(boreDarkMat);

    // Active camo material matching the firearm's live finish so M4 lower receiver & sculpted guns blend seamlessly!
    const activeCamoMat = new PBRMaterial('gs_active_camo_core', this.scene);
    activeCamoMat.albedoTexture = this.camoTex;
    activeCamoMat.albedoColor = new Color3(1, 1, 1);
    activeCamoMat.roughness = isMatteBlack ? 0.42 : camo.roughness;
    activeCamoMat.metallic = isMatteBlack ? 0.62 : camo.metallic;
    activeCamoMat.usePhysicalLightFalloff = false;
    activeCamoMat.environmentIntensity = !isMatteBlack && camo.metallic > 0.7 ? 0.92 : 0.88;
    activeCamoMat.directIntensity = isMatteBlack ? 1.08 : 1.05;
    this.ownedMaterials.push(activeCamoMat);

    const bladeMat = new PBRMaterial('gs_blade_mat', this.scene);
    bladeMat.albedoTexture = isMatteBlack ? null : this.camoTex;
    bladeMat.albedoColor = isMatteBlack ? new Color3(0.72, 0.76, 0.82) : new Color3(1, 1, 1);
    bladeMat.roughness = isMatteBlack ? 0.22 : Math.max(0.22, camo.roughness * 0.75);
    bladeMat.metallic = isMatteBlack ? 0.92 : Math.max(0.55, camo.metallic);
    bladeMat.usePhysicalLightFalloff = false;
    bladeMat.environmentIntensity = 1.05;
    this.ownedMaterials.push(bladeMat);

    const brassMat = new PBRMaterial('gs_brass_mat', this.scene);
    brassMat.albedoColor = new Color3(0.80, 0.64, 0.25);
    brassMat.roughness = 0.26;
    brassMat.metallic = 0.90;
    brassMat.usePhysicalLightFalloff = false;
    brassMat.environmentIntensity = 0.95;
    this.ownedMaterials.push(brassMat);

    const glassTintMat = new PBRMaterial('gs_glass_tint', this.scene);
    glassTintMat.albedoColor = new Color3(0.10, 0.24, 0.36);
    glassTintMat.roughness = 0.06;
    glassTintMat.metallic = 0.22;
    glassTintMat.alpha = 0.36;
    glassTintMat.usePhysicalLightFalloff = false;
    this.ownedMaterials.push(glassTintMat);

    const addPart = (mesh: AbstractMesh, parent: TransformNode, mat: Material): void => {
      mesh.parent = parent;
      mesh.material = mat;
      mesh.isPickable = false;
      this.proceduralMeshes.push(mesh);
    };

    if (useCustomSculpt) {
      const sculptRoot = new TransformNode(`gs_sculpt_${loadout.weaponId}`, this.scene);
      sculptRoot.parent = this.weaponMount;
      sculptRoot.rotation.set(0, Math.PI * 0.5, 0);
      this.ownedNodes.push(sculptRoot);
      const fitScale = isMelee
        ? 1.85
        : spec.weaponClass === 'sidearm'
          ? 1.48
          : spec.weaponClass === 'sniper'
            ? 0.84
            : 1.02;
      sculptRoot.scaling.set(fitScale, fitScale, fitScale);
      const sculptRecMat = isMatteBlack
        ? (() => {
            const m = new PBRMaterial(`gs_rec_nat_${loadout.weaponId}`, this.scene);
            const c = spec.modelDimensions.bodyColor;
            m.albedoColor = new Color3(c[0], c[1], c[2]);
            m.roughness = 0.44;
            m.metallic = 0.56;
            m.usePhysicalLightFalloff = false;
            m.environmentIntensity = 0.84;
            this.ownedMaterials.push(m);
            return m;
          })()
        : activeCamoMat;
      const sculptAccMat = new PBRMaterial(`gs_acc_nat_${loadout.weaponId}`, this.scene);
      const ac = spec.modelDimensions.accentColor;
      sculptAccMat.albedoColor = new Color3(ac[0], ac[1], ac[2]);
      sculptAccMat.roughness = 0.56;
      sculptAccMat.metallic = 0.26;
      sculptAccMat.usePhysicalLightFalloff = false;
      sculptAccMat.environmentIntensity = 0.55;
      this.ownedMaterials.push(sculptAccMat);

      const sockets = buildCustomSculptedWeapon(
        this.scene,
        loadout.weaponId,
        sculptRoot,
        {
          receiverMat: sculptRecMat,
          steelMat: attMat,
          polymerMat,
          accentMat: sculptAccMat,
          bladeMat,
          brassMat,
        },
        addPart,
      );
      opticSocket = sockets.opticRailSocket;
      muzzleSocket = sockets.muzzleSocket;
      gripSocket = sockets.underbarrelSocket;
      this.ownedNodes.push(
        sockets.boltCarrier,
        sockets.chargingHandle,
        sockets.magazine,
        sockets.trigger,
        sockets.muzzleSocket,
        sockets.ejectionPort,
        sockets.opticRailSocket,
        sockets.underbarrelSocket,
      );
      if (sockets.balisongHandleL) this.ownedNodes.push(sockets.balisongHandleL);
      if (sockets.balisongHandleR) this.ownedNodes.push(sockets.balisongHandleR);
    } else if (inst && inst.rootNodes.length > 0) {
      this.activeInsts.push(inst);
      const glbRoot = inst.rootNodes[0] as TransformNode;
      glbRoot.parent = this.weaponMount;
      glbRoot.position.set(0, isMelee && spec.meleeKind === 'hatchet' ? -0.10 : 0, 0);
      glbRoot.rotation.set(0, Math.PI * 0.5, isMelee && spec.meleeKind === 'hatchet' ? -0.22 : 0);
      const fitScale = isMelee
        ? spec.meleeKind === 'hatchet'
          ? 1.48
          : spec.meleeKind === 'karambit'
            ? 2.25
            : 1.85
        : spec.weaponClass === 'sidearm'
          ? 1.42
          : spec.weaponClass === 'sniper'
            ? 0.84
            : spec.weaponClass === 'lmg'
              ? 0.94
              : 1.08;
      glbRoot.scaling.set(fitScale, fitScale, fitScale);

      for (const m of glbRoot.getChildMeshes(false)) {
        m.isPickable = false;
        if (m.material instanceof PBRMaterial) {
          if (!this.ownedMaterials.includes(m.material)) {
            this.ownedMaterials.push(m.material);
          }
          m.material.usePhysicalLightFalloff = false;
          const mLow = m.material.name.toLowerCase();
          const skipCamo = mLow.includes('chrome') || mLow.includes('glass') || mLow.includes('lens');
          if (!skipCamo) {
            if (isMatteBlack) {
              // FACTORY SPEC: preserve each edited GLB's real 1024px Sketchfab / 3-zone Blender PBR textures!
              m.material.environmentIntensity = isMelee ? 0.95 : 0.84;
              m.material.directIntensity = isMelee ? 1.12 : 1.04;
              if (!m.material.albedoTexture) {
                m.material.albedoTexture = this.camoTex;
                m.material.albedoColor = new Color3(1, 1, 1);
                m.material.roughness = 0.52;
                m.material.metallic = 0.56;
              }
            } else {
              m.material.albedoTexture = this.camoTex;
              m.material.albedoColor = new Color3(1, 1, 1);
              m.material.metallicTexture = null;
              m.material.roughness = camo.roughness;
              m.material.metallic = camo.metallic;
              m.material.environmentIntensity = camo.metallic > 0.7 ? 0.92 : 0.88;
              m.material.directIntensity = 1.05;
            }
          }
        }
      }
      for (const n of glbRoot.getChildTransformNodes(false)) {
        const lower = n.name.toLowerCase();
        if (lower.includes('optic_rail_socket')) opticSocket = n;
        else if (lower.includes('muzzle_socket')) muzzleSocket = n;
        else if (lower.includes('underbarrel_socket')) gripSocket = n;
      }

      if (loadout.weaponId === 'm4_cqb') {
        const lowerCore = MeshBuilder.CreateBox('gs_m4_lower_core', { width: 0.026, height: 0.032, depth: 0.088 }, this.scene);
        lowerCore.position.set(0, -0.011, -0.018);
        addPart(lowerCore, glbRoot, activeCamoMat);
        const bY = muzzleSocket ? muzzleSocket.position.y : 0.024;
        const heavyBarrel = MeshBuilder.CreateCylinder('gs_m4_heavy_barrel', { diameter: 0.0155, height: 0.19, tessellation: 16 }, this.scene);
        heavyBarrel.rotation.x = Math.PI * 0.5;
        heavyBarrel.position.set(0, bY, -0.39);
        addPart(heavyBarrel, glbRoot, attMat);
        const gasBlock = MeshBuilder.CreateBox('gs_m4_gas_block', { width: 0.018, height: 0.020, depth: 0.022 }, this.scene);
        gasBlock.position.set(0, bY - 0.002, -0.335);
        addPart(gasBlock, glbRoot, polymerMat);
      }
    } else {
      const body = MeshBuilder.CreateBox('gs_fallback_body', { width: 0.06, height: 0.11, depth: spec.modelDimensions.receiverLen }, this.scene);
      body.parent = this.weaponMount;
      body.rotation.y = Math.PI * 0.5;
      body.material = activeCamoMat;
      this.proceduralMeshes.push(body);
    }

    this.activeOpticSocket = opticSocket;
    this.activeMuzzleSocket = muzzleSocket;
    this.activeGripSocket = gripSocket;

    if (!isMelee && opticSocket && optic.id !== 'iron') {
      const retColor = RETICLE_COLORS[loadout.reticleColor ?? 'red'] ?? RETICLE_COLORS.red;
      const dotMat = new StandardMaterial('gs_optic_dot', this.scene);
      dotMat.emissiveColor = new Color3(
        retColor.hdrRgb[0] * 0.72,
        retColor.hdrRgb[1] * 0.72,
        retColor.hdrRgb[2] * 0.72,
      );
      dotMat.diffuseColor = Color3.Black();
      dotMat.disableLighting = true;
      this.ownedMaterials.push(dotMat);

      const isSniperScope = optic.id === 'sniper_4_10x';
      const isLpvo = optic.id === 'lpvo_1_6x';
      const isVariableScope = isSniperScope || isLpvo;
      const clampLen = isSniperScope ? 0.105 : isLpvo ? 0.088 : optic.id === 'acog_2_5x' || optic.id === 'scope_1_5x' ? 0.056 : 0.044;
      const riser = MeshBuilder.CreateBox('gs_optic_riser', { width: 0.022, height: 0.008, depth: clampLen }, this.scene);
      riser.position.set(0, 0.004, -0.004);
      addPart(riser, opticSocket, polymerMat);
      for (const bz of [-clampLen * 0.30, clampLen * 0.30]) {
        const bolt = MeshBuilder.CreateCylinder('gs_optic_bolt', { diameter: 0.0065, height: 0.026, tessellation: 10 }, this.scene);
        bolt.rotation.z = Math.PI * 0.5;
        bolt.position.set(0, 0.004, bz - 0.004);
        addPart(bolt, opticSocket, attMat);
      }

      if (
        isVariableScope ||
        optic.id === 'acog_2_5x' ||
        optic.id === 'scope_1_5x' ||
        optic.id === 'red_dot'
      ) {
        const isAcog = optic.id === 'acog_2_5x';
        const isBig = optic.id !== 'red_dot';
        const yRear = isSniperScope ? 0.072 : isLpvo ? 0.066 : isAcog ? 0.056 : isBig ? 0.048 : 0.026;
        const yFront = isSniperScope ? -0.155 : isLpvo ? -0.118 : isAcog ? -0.072 : isBig ? -0.060 : -0.030;
        const rRear = isSniperScope ? 0.0195 : isLpvo ? 0.0185 : isBig ? 0.0165 : 0.0125;
        const rMid = isSniperScope ? 0.0160 : isLpvo ? 0.0155 : isBig ? 0.0138 : 0.0115;
        const rFront = isSniperScope ? 0.0255 : isLpvo ? 0.0205 : isAcog ? 0.0205 : isBig ? 0.0185 : 0.0135;
        const centerY = isSniperScope ? 0.038 : isLpvo ? 0.035 : isBig ? 0.032 : 0.026;

        if (isAcog) {
          const post = MeshBuilder.CreateBox('gs_acog_saddle', { width: 0.016, height: 0.014, depth: 0.046 }, this.scene);
          post.position.set(0, 0.013, -0.004);
          addPart(post, opticSocket, attMat);
        } else {
          const ringZs = isSniperScope
            ? [-0.044, 0.028]
            : isLpvo
              ? [-0.038, 0.024]
              : isBig
                ? [-0.022, 0.014]
                : [-0.008, 0.008];
          for (const rz of ringZs) {
            const ringPost = MeshBuilder.CreateBox('gs_ring_post', { width: 0.014, height: centerY - rMid + 0.004, depth: 0.012 }, this.scene);
            ringPost.position.set(0, (centerY - rMid) * 0.5 + 0.005, rz);
            addPart(ringPost, opticSocket, attMat);
            const collar = MeshBuilder.CreateTorus('gs_ring_collar', { diameter: rMid * 2 + 0.0048, thickness: 0.0042, tessellation: 24 }, this.scene);
            collar.rotation.x = Math.PI * 0.5;
            collar.position.set(0, centerY, rz);
            addPart(collar, opticSocket, polymerMat);
          }
        }

        const profile = [
          new Vector3(rRear - 0.0025, yRear, 0),
          new Vector3(rRear + 0.0016, yRear, 0),
          new Vector3(rRear + 0.0016, yRear - 0.018, 0),
          new Vector3(rMid, yRear - 0.024, 0),
          new Vector3(rMid, yFront + 0.034, 0),
          new Vector3(rFront, yFront + 0.014, 0),
          new Vector3(rFront + 0.0014, yFront + 0.010, 0),
          new Vector3(rFront + 0.0014, yFront, 0),
          new Vector3(rFront - 0.0025, yFront, 0),
          new Vector3(rMid - 0.0022, yFront + 0.028, 0),
          new Vector3(rRear - 0.0025, yRear, 0),
        ];
        const scopeTube = MeshBuilder.CreateLathe(
          'gs_scope_lathe',
          { shape: profile, tessellation: 40, sideOrientation: Mesh.DOUBLESIDE },
          this.scene,
        );
        scopeTube.rotation.x = Math.PI * 0.5;
        scopeTube.position.set(0, centerY, -0.004);
        addPart(scopeTube, opticSocket, attMat);

        // Tactical elevation + windage turrets (plus left parallax turret + knurled magnification throw lever on LPVO / Sniper!)
        const topTurret = MeshBuilder.CreateCylinder('gs_scope_turret_top', { height: isVariableScope ? 0.014 : 0.009, diameter: isVariableScope ? 0.015 : 0.011, tessellation: 16 }, this.scene);
        topTurret.position.set(0, centerY + rMid + (isVariableScope ? 0.006 : 0.004), -0.004);
        addPart(topTurret, opticSocket, polymerMat);

        const sideTurret = MeshBuilder.CreateCylinder('gs_scope_turret_side', { height: isVariableScope ? 0.013 : 0.009, diameter: isVariableScope ? 0.014 : 0.010, tessellation: 16 }, this.scene);
        sideTurret.rotation.z = Math.PI * 0.5;
        sideTurret.position.set(rMid + (isVariableScope ? 0.005 : 0.004), centerY, -0.004);
        addPart(sideTurret, opticSocket, polymerMat);

        if (isVariableScope) {
          const parallaxTurret = MeshBuilder.CreateCylinder('gs_scope_parallax', { height: 0.012, diameter: 0.014, tessellation: 16 }, this.scene);
          parallaxTurret.rotation.z = Math.PI * 0.5;
          parallaxTurret.position.set(-(rMid + 0.005), centerY, -0.004);
          addPart(parallaxTurret, opticSocket, polymerMat);

          const magRing = MeshBuilder.CreateTorus('gs_mag_ring', { diameter: rRear * 2 + 0.004, thickness: 0.0052, tessellation: 24 }, this.scene);
          magRing.rotation.x = Math.PI * 0.5;
          magRing.position.set(0, centerY, -0.004 + yRear - 0.020);
          addPart(magRing, opticSocket, polymerMat);

          const throwLever = MeshBuilder.CreateCylinder('gs_throw_lever', { diameter: 0.0052, height: 0.018, tessellation: 10 }, this.scene);
          throwLever.rotation.z = -0.65;
          throwLever.position.set(rRear + 0.006, centerY + rRear * 0.62, -0.004 + yRear - 0.020);
          addPart(throwLever, opticSocket, attMat);
        }

        if (isAcog) {
          const fiberMat = new StandardMaterial('gs_acog_fiber_mat', this.scene);
          fiberMat.emissiveColor = new Color3(0.85, 0.14, 0.06);
          fiberMat.diffuseColor = Color3.Black();
          fiberMat.disableLighting = true;
          this.ownedMaterials.push(fiberMat);
          const fiber = MeshBuilder.CreateCylinder('gs_acog_fiber', { diameter: 0.0032, height: 0.036, tessellation: 12 }, this.scene);
          fiber.rotation.x = Math.PI * 0.5;
          fiber.position.set(0, centerY + rMid + 0.003, -0.030);
          addPart(fiber, opticSocket, fiberMat);
        }

        const rearGlass = MeshBuilder.CreateDisc('gs_scope_rear_glass', { radius: rRear - 0.0026, tessellation: 24 }, this.scene);
        rearGlass.position.set(0, centerY, -0.004 + yRear - 0.004);
        addPart(rearGlass, opticSocket, glassTintMat);
        const frontGlass = MeshBuilder.CreateDisc('gs_scope_front_glass', { radius: rFront - 0.0026, tessellation: 24 }, this.scene);
        frontGlass.rotation.y = Math.PI;
        frontGlass.position.set(0, centerY, -0.004 + yFront + 0.004);
        addPart(frontGlass, opticSocket, glassTintMat);
      } else {
        // Sculpted open-window EOTech EXPS3 Holo / Slim Open Reflex (narrow open frame — NEVER a solid grey Lego brick!)
        const isHolo = optic.id === 'holo';
        const deckD = isHolo ? 0.066 : 0.042;
        const hoodW = 0.028;
        const hoodH = isHolo ? 0.026 : 0.022;
        const hoodD = isHolo ? 0.015 : 0.008; // Slim side pillars so sight aperture reads open from 3/4 side view!

        const deck = MeshBuilder.CreateBox('gs_holo_deck', { width: hoodW, height: 0.0065, depth: deckD }, this.scene);
        deck.position.set(0, 0.0105, -0.004);
        addPart(deck, opticSocket, polymerMat);

        // Signature forward transverse CR123 battery compartment on EXPS3 Holo
        if (isHolo) {
          const batt = MeshBuilder.CreateCylinder('gs_holo_batt', { height: hoodW + 0.004, diameter: 0.0155, tessellation: 16 }, this.scene);
          batt.rotation.z = Math.PI * 0.5;
          batt.position.set(0, 0.0175, -0.025);
          addPart(batt, opticSocket, attMat);
          const cap = MeshBuilder.CreateCylinder('gs_holo_batt_cap', { height: 0.003, diameter: 0.012, tessellation: 12 }, this.scene);
          cap.rotation.z = Math.PI * 0.5;
          cap.position.set(hoodW * 0.5 + 0.003, 0.0175, -0.025);
          addPart(cap, opticSocket, polymerMat);
        }

        // Open U-frame protective roll-cage hood (thin pillars + top brow + clearly visible blue-tinted glass!)
        for (const sx of [-1, 1]) {
          const pillar = MeshBuilder.CreateBox(`gs_holo_pillar_${sx}`, { width: 0.0026, height: hoodH, depth: hoodD }, this.scene);
          pillar.position.set(sx * (hoodW * 0.5 - 0.0013), 0.0135 + hoodH * 0.5, 0.010);
          addPart(pillar, opticSocket, attMat);
        }
        const roof = MeshBuilder.CreateBox('gs_holo_roof', { width: hoodW, height: 0.0028, depth: hoodD }, this.scene);
        roof.position.set(0, 0.0135 + hoodH, 0.010);
        addPart(roof, opticSocket, attMat);

        const glass = MeshBuilder.CreateBox('gs_holo_glass', { width: hoodW - 0.0055, height: hoodH - 0.0035, depth: 0.0016 }, this.scene);
        glass.position.set(0, 0.0135 + hoodH * 0.5, 0.010);
        addPart(glass, opticSocket, glassTintMat);

        const dot = MeshBuilder.CreateSphere('gs_holo_dot', { diameter: 0.0038, segments: 8 }, this.scene);
        dot.position.set(0, 0.0135 + hoodH * 0.5, 0.011);
        addPart(dot, opticSocket, dotMat);
      }
    }

    // Distinct sculpted muzzle devices (Suppressor, 4-Prong Flash Hider, Ported Compensator, Twin-Baffle Brake)
    if (!isMelee && muzzleSocket && barrel.id !== 'standard') {
      const collar = MeshBuilder.CreateCylinder('gs_muzzle_collar', { height: 0.012, diameter: 0.0175, tessellation: 16 }, this.scene);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(0, 0, -0.006);
      addPart(collar, muzzleSocket, polymerMat);

      if (barrel.suppressor) {
        // Tapered QD Suppressor can with knurled rear lock ring & dark recessed bore exit
        const can = MeshBuilder.CreateCylinder('gs_sup_body', { height: 0.136, diameter: 0.028, tessellation: 24 }, this.scene);
        can.rotation.x = Math.PI * 0.5;
        can.position.set(0, 0, -0.076);
        addPart(can, muzzleSocket, attMat);

        const qdBand = MeshBuilder.CreateCylinder('gs_sup_qd', { height: 0.020, diameter: 0.0305, tessellation: 24 }, this.scene);
        qdBand.rotation.x = Math.PI * 0.5;
        qdBand.position.set(0, 0, -0.018);
        addPart(qdBand, muzzleSocket, polymerMat);

        const bore = MeshBuilder.CreateCylinder('gs_sup_bore', { height: 0.004, diameter: 0.011, tessellation: 14 }, this.scene);
        bore.rotation.x = Math.PI * 0.5;
        bore.position.set(0, 0, -0.144);
        addPart(bore, muzzleSocket, boreDarkMat);
      } else if (barrel.id === 'flash_hider') {
        // Slim 4-prong open tactical flash hider (zero blunt microphone cap!)
        const base = MeshBuilder.CreateCylinder('gs_fh_base', { height: 0.014, diameter: 0.0165, tessellation: 14 }, this.scene);
        base.rotation.x = Math.PI * 0.5;
        base.position.set(0, 0, -0.016);
        addPart(base, muzzleSocket, attMat);
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2 + Math.PI * 0.25;
          const prong = MeshBuilder.CreateBox(`gs_fh_prong_${k}`, { width: 0.0032, height: 0.0032, depth: 0.034 }, this.scene);
          prong.position.set(Math.cos(ang) * 0.0062, Math.sin(ang) * 0.0062, -0.038);
          addPart(prong, muzzleSocket, attMat);
        }
      } else if (barrel.id === 'compensator') {
        // Slim faceted rectangular ported compensator with dark recessed gas ports
        const comp = MeshBuilder.CreateBox('gs_comp_body', { width: 0.018, height: 0.016, depth: 0.044 }, this.scene);
        comp.position.set(0, 0, -0.032);
        addPart(comp, muzzleSocket, attMat);
        for (const pz of [-0.024, -0.038]) {
          const port = MeshBuilder.CreateBox(`gs_comp_port_${pz}`, { width: 0.0192, height: 0.0072, depth: 0.0075 }, this.scene);
          port.position.set(0, 0, pz);
          addPart(port, muzzleSocket, boreDarkMat);
        }
      } else {
        // Aggressive twin-baffle muzzle brake
        const spine = MeshBuilder.CreateCylinder('gs_brake_spine', { height: 0.046, diameter: 0.014, tessellation: 14 }, this.scene);
        spine.rotation.x = Math.PI * 0.5;
        spine.position.set(0, 0, -0.032);
        addPart(spine, muzzleSocket, attMat);
        for (const bz of [-0.022, -0.036, -0.050]) {
          const baffle = MeshBuilder.CreateBox(`gs_brake_baf_${bz}`, { width: 0.024, height: 0.016, depth: 0.0045 }, this.scene);
          baffle.position.set(0, 0, bz);
          addPart(baffle, muzzleSocket, attMat);
        }
      }
    }

    // Sculpted underbarrel grips (or sleek side-rail PEQ laser module on weapons with native molded foregrips!)
    const hasNativeGrip = NATIVE_FOREGRIP_WEAPONS.has(loadout.weaponId);
    if (gripSocket && safeGripId !== 'none') {
      if (hasNativeGrip) {
        // Side-rail tactical PEQ/laser stabilizer box (gives crisp 3D hardware feedback without duplicate grip!)
        const peq = MeshBuilder.CreateBox('gs_side_peq', { width: 0.016, height: 0.020, depth: 0.064 }, this.scene);
        peq.position.set(0.024, 0.032, -0.012);
        addPart(peq, gripSocket, polymerMat);
        const peqCap = MeshBuilder.CreateCylinder('gs_side_peq_lens', { diameter: 0.008, height: 0.006, tessellation: 12 }, this.scene);
        peqCap.rotation.x = Math.PI * 0.5;
        peqCap.position.set(0.024, 0.034, -0.045);
        addPart(peqCap, gripSocket, attMat);
      } else {
        const clamp = MeshBuilder.CreateBox('gs_grip_clamp', { width: 0.022, height: 0.012, depth: 0.044 }, this.scene);
        clamp.position.set(0, 0.014, 0);
        addPart(clamp, gripSocket, attMat);
        const bolt = MeshBuilder.CreateCylinder('gs_grip_bolt', { diameter: 0.006, height: 0.026, tessellation: 10 }, this.scene);
        bolt.rotation.z = Math.PI * 0.5;
        bolt.position.set(0, 0.014, 0);
        addPart(bolt, gripSocket, polymerMat);

        if (safeGripId === 'vertical_grip') {
          const shaft = MeshBuilder.CreateCylinder('gs_vgrip_shaft', { diameterTop: 0.022, diameterBottom: 0.019, height: 0.068, tessellation: 16 }, this.scene);
          shaft.position.set(0, -0.022, 0);
          addPart(shaft, gripSocket, polymerMat);
          // Tactile grip ribs + knurled bottom cap
          for (const ry of [-0.008, -0.022, -0.036]) {
            const rib = MeshBuilder.CreateCylinder(`gs_vgrip_rib_${ry}`, { diameter: 0.0232, height: 0.004, tessellation: 16 }, this.scene);
            rib.position.set(0, ry, 0);
            addPart(rib, gripSocket, attMat);
          }
          const cap = MeshBuilder.CreateCylinder('gs_vgrip_cap', { diameterTop: 0.020, diameterBottom: 0.017, height: 0.008, tessellation: 16 }, this.scene);
          cap.position.set(0, -0.056, 0);
          addPart(cap, gripSocket, attMat);
        } else {
          // Magpul AFG ergonomic sloped wedge + front hand-stop lip
          const angled = MeshBuilder.CreateBox('gs_agrip_body', { width: 0.022, height: 0.018, depth: 0.092 }, this.scene);
          angled.rotation.x = 0.24;
          angled.position.set(0, 0.001, 0);
          addPart(angled, gripSocket, polymerMat);
          const stopLip = MeshBuilder.CreateBox('gs_agrip_stop', { width: 0.022, height: 0.022, depth: 0.012 }, this.scene);
          stopLip.position.set(0, -0.008, -0.044);
          addPart(stopLip, gripSocket, attMat);
        }
      }
    }

    this.pulseTimer = 0.28;
  }

  private createCamoTexture(camo: WeaponCamoSpec): DynamicTexture {
    const tex = new DynamicTexture(`gs_camo_${camo.id}`, { width: 256, height: 256 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    const toCss = (rgb: [number, number, number]): string =>
      `rgb(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)})`;
    ctx.fillStyle = toCss(camo.baseRgb);
    ctx.fillRect(0, 0, 256, 256);
    const acc = toCss(camo.accentRgb);
    if (camo.pattern === 'solid') {
      // Subtle machined Cerakote anodized grain for Spec-Ops Black & Desert FDE
      for (let y = 0; y < 256; y += 3) {
        ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(0, y, 256, 1);
      }
    } else if (camo.pattern === 'digital') {
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = i % 2 === 0 ? acc : 'rgba(255,255,255,0.12)';
        ctx.fillRect(((i * 53) % 32) * 8, ((i * 37) % 32) * 8, (1 + (i % 4)) * 8, (1 + (i % 3)) * 8);
      }
    } else if (camo.pattern === 'carbon') {
      ctx.fillStyle = acc;
      for (let y = 0; y < 256; y += 8) {
        for (let x = 0; x < 256; x += 8) {
          if (((x + y) / 8) % 2 === 0) ctx.fillRect(x, y, 6, 4);
        }
      }
    } else if (camo.pattern === 'hex') {
      ctx.strokeStyle = acc;
      ctx.lineWidth = 2.5;
      for (let r = -1; r < 14; r++) {
        for (let c = -1; c < 14; c++) {
          const cx = c * 21;
          const cy = r * 24 + (c % 2 === 0 ? 0 : 12);
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3;
            const px = cx + Math.cos(a) * 14;
            const py = cy + Math.sin(a) * 14;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
    } else if (camo.pattern === 'brushed') {
      for (let y = 0; y < 256; y += 2) {
        ctx.fillStyle = y % 4 === 0 ? 'rgba(255,240,185,0.14)' : 'rgba(60,42,10,0.12)';
        ctx.fillRect(0, y, 256, 1);
      }
    }
    tex.update(false);
    return tex;
  }

  public update(dt: number): void {
    if (!this.active) return;
    if (!this.dragging) {
      this.targetYaw += dt * 0.12;
    }
    const k = Math.min(1, dt * 8.5);
    this.orbitYaw += (this.targetYaw - this.orbitYaw) * k;
    this.orbitPitch += (this.targetPitch - this.orbitPitch) * k;
    this.orbitDist += (this.targetDist - this.orbitDist) * k;

    if (this.pulseTimer > 0) {
      this.pulseTimer = Math.max(0, this.pulseTimer - dt);
      const bump = 1 + Math.sin((this.pulseTimer / 0.35) * Math.PI) * 0.04;
      this.weaponMount.scaling.set(bump, bump, bump);
    } else {
      this.weaponMount.scaling.set(1, 1, 1);
    }
    this.weaponMount.position.y = Math.sin(performance.now() * 0.0018) * 0.006;
    this.updateCamera();
  }

  private updateCamera(): void {
    // Frame weapon squarely in the open center-right zone (zero overlap with left stats panel or bottom rack!)
    const target = this.stageOrigin.add(new Vector3(-0.18, 0.30, 0));
    const cosP = Math.cos(this.orbitPitch);
    this.camera.position.set(
      target.x + Math.sin(this.orbitYaw) * cosP * this.orbitDist,
      target.y + Math.sin(this.orbitPitch) * this.orbitDist + 0.06,
      target.z + Math.cos(this.orbitYaw) * cosP * this.orbitDist,
    );
    this.camera.setTarget(target);
  }

  public dispose(): void {
    this.clearPreview();
    for (const entry of this.stageLights) {
      entry.light.dispose();
    }
    this.stageLights.length = 0;
    for (const m of this.stageMeshes) if (!m.isDisposed()) m.dispose(false, true);
    this.weaponMount.dispose();
    this.turntable.dispose();
    this.stageRoot.dispose();
    this.camera.dispose();
  }
}
