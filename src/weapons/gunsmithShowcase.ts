import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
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
  private readonly ownedMaterials: Material[] = [];
  private readonly activeInsts: InstantiatedEntries[] = [];
  private camoTex: DynamicTexture | null = null;
  private active = false;

  // Live 3D socket refs for projecting COD-style floating attachment callout pins!
  private activeOpticSocket: TransformNode | null = null;
  private activeMuzzleSocket: TransformNode | null = null;
  private activeGripSocket: TransformNode | null = null;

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
    wallMat.albedoColor = new Color3(0.028, 0.036, 0.050);
    wallMat.roughness = 0.78;
    wallMat.metallic = 0.18;
    wallMat.usePhysicalLightFalloff = false;
    wallMat.environmentIntensity = 0.32;

    const slatMat = new PBRMaterial('gs_slat_mat', this.scene);
    slatMat.albedoColor = new Color3(0.052, 0.064, 0.084);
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

    // Moody Call-of-Duty Armory Gun Wall: dark slate bench, vertical structural ribs, slatted tactical bays (ZERO floating yellow bar!)
    addStageBox('table', 6.4, 0.14, 3.0, 0, -0.07, 0, benchMat);
    addStageBox('table_mat', 1.48, 0.012, 0.56, 0.08, 0.006, 0, slatMat);
    addStageBox('pegboard_back', 8.4, 5.2, 0.16, 0, 1.6, -1.60, wallMat);
    addStageBox('floor_drop', 9.0, 0.12, 9.0, 0, -1.0, 0, wallMat);
    for (let i = 0; i < 7; i++) {
      addStageBox(`peg_rail_${i}`, 7.2, 0.022, 0.022, 0, 0.18 + i * 0.30, -1.50, slatMat);
    }
    for (const px of [-2.2, -0.95, 0.45, 1.85]) {
      addStageBox(`armory_rib_${px}`, 0.12, 4.4, 0.14, px, 1.5, -1.46, pillarMat);
    }
    // Overhead diffused studio canopy strip
    addStageBox('led_top', 2.2, 0.026, 0.045, 0.08, 1.54, -0.25, stripMat);

    // Focused 3-point COD-style Armory Studio Lighting (strictly disabled outside Gunsmith!)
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
    addStudioLight('key', 0.90, 1.30, 1.40, new Color3(0.95, 0.98, 1.0), 2.75);
    addStudioLight('rim', -1.25, 1.02, -0.82, new Color3(1.0, 0.80, 0.48), 2.25);
    addStudioLight('fill', -0.90, 0.46, 1.32, new Color3(0.68, 0.86, 1.0), 1.45);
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

    if (this.activeOpticSocket && !this.activeOpticSocket.isDisposed()) {
      projectNode('optic', 'OPTIC', this.activeOpticSocket.getAbsolutePosition(), 0, 0.075, 0);
    }
    if (this.activeMuzzleSocket && !this.activeMuzzleSocket.isDisposed()) {
      projectNode('barrel', 'MUZZLE', this.activeMuzzleSocket.getAbsolutePosition(), 0, 0.045, 0);
    }
    if (this.activeGripSocket && !this.activeGripSocket.isDisposed()) {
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

    const spec = WEAPONS[loadout.weaponId];
    const optic = OPTICS[loadout.optic];
    const barrel = BARRELS[loadout.barrel];
    const camo = WEAPON_CAMOS[loadout.camo ?? 'matte_black'] ?? WEAPON_CAMOS.matte_black;
    const isMatteBlack = camo.id === 'matte_black';
    this.camoTex = this.createCamoTexture(camo);

    // Use cloneMaterials=true, doNotInstantiate=true so Mesh clones support live independent camo finishes!
    const inst =
      this.assetRegistry?.instantiate(`weapons/${loadout.weaponId}.glb`, `gs_wep_${loadout.weaponId}`, true, true) ??
      null;
    let opticSocket: TransformNode | null = null;
    let muzzleSocket: TransformNode | null = null;
    let gripSocket: TransformNode | null = null;

    // Sleek dark anodized gunmetal attachment material
    const attMat = new PBRMaterial('gs_att_mat', this.scene);
    attMat.albedoColor = new Color3(0.085, 0.095, 0.115);
    attMat.roughness = 0.36;
    attMat.metallic = 0.72;
    attMat.usePhysicalLightFalloff = false;
    attMat.environmentIntensity = 0.95;
    this.ownedMaterials.push(attMat);

    const polymerMat = new PBRMaterial('gs_poly_mat', this.scene);
    polymerMat.albedoColor = new Color3(0.11, 0.118, 0.13);
    polymerMat.roughness = 0.72;
    polymerMat.metallic = 0.16;
    polymerMat.usePhysicalLightFalloff = false;
    polymerMat.environmentIntensity = 0.72;
    this.ownedMaterials.push(polymerMat);

    const glassTintMat = new PBRMaterial('gs_glass_tint', this.scene);
    glassTintMat.albedoColor = new Color3(0.10, 0.18, 0.24);
    glassTintMat.roughness = 0.08;
    glassTintMat.metallic = 0.25;
    glassTintMat.alpha = 0.34;
    glassTintMat.usePhysicalLightFalloff = false;
    this.ownedMaterials.push(glassTintMat);

    const addPart = (mesh: AbstractMesh, parent: TransformNode, mat: Material): void => {
      mesh.parent = parent;
      mesh.material = mat;
      mesh.isPickable = false;
      this.proceduralMeshes.push(mesh);
    };

    if (inst && inst.rootNodes.length > 0) {
      this.activeInsts.push(inst);
      const glbRoot = inst.rootNodes[0] as TransformNode;
      glbRoot.parent = this.weaponMount;
      glbRoot.position.set(0, 0, 0);
      // Display profile facing cleanly left-to-right across the Gunsmith bench, scaled to fit 100% inside viewport!
      glbRoot.rotation.set(0, Math.PI * 0.5, 0);
      const fitScale = spec.weaponClass === 'sidearm' ? 1.34 : 1.08;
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
              // True Spec-Ops Matte Black gunmetal finish across receiver, mag, grip & stock (zero tan wicker!)
              m.material.albedoTexture = this.camoTex;
              m.material.albedoColor = new Color3(1, 1, 1);
              m.material.metallicTexture = null;
              m.material.roughness = 0.42;
              m.material.metallic = 0.62;
              m.material.environmentIntensity = 0.88;
              m.material.directIntensity = 1.08;
            } else {
              m.material.albedoTexture = this.camoTex;
              m.material.albedoColor = new Color3(1, 1, 1);
              m.material.metallicTexture = null;
              m.material.roughness = camo.roughness;
              m.material.metallic = camo.metallic;
              // Clamp gold/metallic env intensity so HDR bloom stays refined (zero white blobs!)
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

      // Seal the small open trigger-well gap on M4-CQB profile view with a sleek dark anodized lower receiver core
      if (loadout.weaponId === 'm4_cqb') {
        const lowerCore = MeshBuilder.CreateBox('gs_m4_lower_core', { width: 0.028, height: 0.044, depth: 0.11 }, this.scene);
        lowerCore.position.set(0, -0.020, -0.020);
        addPart(lowerCore, glbRoot, attMat);
      }
    } else {
      const body = MeshBuilder.CreateBox('gs_fallback_body', { width: 0.06, height: 0.11, depth: spec.modelDimensions.receiverLen }, this.scene);
      body.parent = this.weaponMount;
      body.rotation.y = Math.PI * 0.5;
      const mat = new PBRMaterial('gs_fb_mat', this.scene);
      mat.albedoColor = new Color3(...camo.baseRgb);
      mat.roughness = camo.roughness;
      mat.metallic = camo.metallic;
      mat.usePhysicalLightFalloff = false;
      body.material = mat;
      this.ownedMaterials.push(mat);
      this.proceduralMeshes.push(body);
    }

    this.activeOpticSocket = opticSocket;
    this.activeMuzzleSocket = muzzleSocket;
    this.activeGripSocket = gripSocket;

    if (opticSocket && optic.id !== 'iron') {
      const retColor = RETICLE_COLORS[loadout.reticleColor ?? 'red'] ?? RETICLE_COLORS.red;
      const dotMat = new StandardMaterial('gs_optic_dot', this.scene);
      dotMat.emissiveColor = new Color3(
        retColor.hdrRgb[0] * 0.65,
        retColor.hdrRgb[1] * 0.65,
        retColor.hdrRgb[2] * 0.65,
      );
      dotMat.diffuseColor = Color3.Black();
      dotMat.disableLighting = true;
      this.ownedMaterials.push(dotMat);

      // Machined QD rail riser clamp
      const riser = MeshBuilder.CreateBox('gs_optic_riser', { width: 0.022, height: 0.009, depth: 0.056 }, this.scene);
      riser.position.set(0, 0.0045, -0.002);
      addPart(riser, opticSocket, attMat);

      if (optic.id === 'acog_2_5x' || optic.id === 'scope_1_5x' || optic.id === 'red_dot') {
        const isBig = optic.id !== 'red_dot';
        const tubeLen = optic.id === 'acog_2_5x' ? 0.132 : optic.id === 'scope_1_5x' ? 0.112 : 0.058;
        const tubeDia = isBig ? 0.032 : 0.026;
        // Saddle post connecting rail clamp to scope tube
        const post = MeshBuilder.CreateBox('gs_scope_post', { width: 0.016, height: 0.015, depth: 0.044 }, this.scene);
        post.position.set(0, 0.014, -0.004);
        addPart(post, opticSocket, polymerMat);

        const tube = MeshBuilder.CreateCylinder('gs_scope_tube', { height: tubeLen, diameter: tubeDia, tessellation: 20 }, this.scene);
        tube.rotation.x = Math.PI * 0.5;
        tube.position.set(0, 0.030, -0.008);
        addPart(tube, opticSocket, attMat);

        // Flared objective bell (front) + beveled eyepiece collar (rear)
        const bell = MeshBuilder.CreateCylinder('gs_scope_bell', { height: 0.032, diameterTop: tubeDia * 1.24, diameterBottom: tubeDia, tessellation: 20 }, this.scene);
        bell.rotation.x = Math.PI * 0.5;
        bell.position.set(0, 0.030, -0.008 - tubeLen * 0.48);
        addPart(bell, opticSocket, attMat);

        const eyeRing = MeshBuilder.CreateCylinder('gs_scope_eye_ring', { height: 0.020, diameter: tubeDia * 1.12, tessellation: 20 }, this.scene);
        eyeRing.rotation.x = Math.PI * 0.5;
        eyeRing.position.set(0, 0.030, -0.008 + tubeLen * 0.44);
        addPart(eyeRing, opticSocket, polymerMat);

        // Dual elevation + windage adjustment turrets
        const topTurret = MeshBuilder.CreateCylinder('gs_scope_turret_top', { height: 0.010, diameter: 0.012, tessellation: 12 }, this.scene);
        topTurret.position.set(0, 0.030 + tubeDia * 0.5 + 0.004, -0.006);
        addPart(topTurret, opticSocket, polymerMat);

        const sideTurret = MeshBuilder.CreateCylinder('gs_scope_turret_side', { height: 0.010, diameter: 0.011, tessellation: 12 }, this.scene);
        sideTurret.rotation.z = Math.PI * 0.5;
        sideTurret.position.set(tubeDia * 0.5 + 0.004, 0.030, -0.006);
        addPart(sideTurret, opticSocket, polymerMat);

        // Realistic dark coated glass ocular + tiny subtle illuminated reticle center (NO neon glowing plug!)
        const glass = MeshBuilder.CreateCylinder('gs_scope_glass', { height: 0.002, diameter: tubeDia * 0.88, tessellation: 18 }, this.scene);
        glass.rotation.x = Math.PI * 0.5;
        glass.position.set(0, 0.030, -0.008 + tubeLen * 0.50);
        addPart(glass, opticSocket, glassTintMat);

        const pip = MeshBuilder.CreateSphere('gs_scope_ret_pip', { diameter: 0.0042, segments: 8 }, this.scene);
        pip.position.set(0, 0.030, -0.008 + tubeLen * 0.51);
        addPart(pip, opticSocket, dotMat);
      } else {
        // Sculpted open-frame EOTech EXPS3 Holo / Reflex (thin outer armor hood + forward battery housing + open sight window!)
        const isHolo = optic.id === 'holo';
        const deckD = isHolo ? 0.068 : 0.044;
        const hoodW = 0.030;
        const hoodH = isHolo ? 0.028 : 0.024;
        const hoodD = isHolo ? 0.026 : 0.014;

        // Low-profile anti-glare base deck
        const deck = MeshBuilder.CreateBox('gs_holo_deck', { width: hoodW, height: 0.007, depth: deckD }, this.scene);
        deck.position.set(0, 0.011, -0.004);
        addPart(deck, opticSocket, polymerMat);

        // Forward transverse CR123 battery compartment (signature EOTech silhouette!)
        if (isHolo) {
          const batt = MeshBuilder.CreateCylinder('gs_holo_batt', { height: hoodW + 0.004, diameter: 0.016, tessellation: 14 }, this.scene);
          batt.rotation.z = Math.PI * 0.5;
          batt.position.set(0, 0.018, -0.026);
          addPart(batt, opticSocket, attMat);
        }

        // Thin U-shaped open sight arch (clearly open see-through aperture from side & 3/4 angles!)
        for (const sx of [-1, 1]) {
          const pillar = MeshBuilder.CreateBox(`gs_holo_pillar_${sx}`, { width: 0.0032, height: hoodH, depth: hoodD }, this.scene);
          pillar.position.set(sx * (hoodW * 0.5 - 0.0016), 0.014 + hoodH * 0.5, 0.008);
          addPart(pillar, opticSocket, attMat);
        }
        const roof = MeshBuilder.CreateBox('gs_holo_roof', { width: hoodW, height: 0.0034, depth: hoodD }, this.scene);
        roof.position.set(0, 0.014 + hoodH, 0.008);
        addPart(roof, opticSocket, attMat);

        const glass = MeshBuilder.CreateBox('gs_holo_glass', { width: hoodW - 0.007, height: hoodH - 0.004, depth: 0.0018 }, this.scene);
        glass.position.set(0, 0.014 + hoodH * 0.5, 0.008);
        addPart(glass, opticSocket, glassTintMat);

        const dot = MeshBuilder.CreateSphere('gs_holo_dot', { diameter: 0.0042, segments: 8 }, this.scene);
        dot.position.set(0, 0.014 + hoodH * 0.5, 0.009);
        addPart(dot, opticSocket, dotMat);
      }
    }

    if (muzzleSocket && barrel.id !== 'standard') {
      const len = barrel.suppressor ? 0.145 : 0.056;
      const dia = barrel.suppressor ? 0.032 : 0.023;
      const muz = MeshBuilder.CreateCylinder('gs_muzzle_dev', { height: len, diameter: dia, tessellation: 16 }, this.scene);
      muz.rotation.x = Math.PI * 0.5;
      muz.position.set(0, 0, -len * 0.46);
      addPart(muz, muzzleSocket, attMat);

      const collar = MeshBuilder.CreateCylinder('gs_muzzle_collar', { height: 0.016, diameter: dia * 1.14, tessellation: 16 }, this.scene);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(0, 0, -0.008);
      addPart(collar, muzzleSocket, polymerMat);
    }

    // Never spawn duplicate vertical grip on weapons that already have a native molded foregrip/pump!
    const hasNativeGrip = NATIVE_FOREGRIP_WEAPONS.has(loadout.weaponId);
    if (gripSocket && loadout.grip !== 'none' && !hasNativeGrip) {
      const clamp = MeshBuilder.CreateBox('gs_grip_clamp', { width: 0.024, height: 0.014, depth: 0.042 }, this.scene);
      clamp.position.set(0, 0.015, 0);
      addPart(clamp, gripSocket, attMat);

      if (loadout.grip === 'vertical_grip') {
        const shaft = MeshBuilder.CreateCylinder('gs_vgrip_shaft', { diameterTop: 0.023, diameterBottom: 0.020, height: 0.064, tessellation: 14 }, this.scene);
        shaft.position.set(0, -0.018, 0);
        addPart(shaft, gripSocket, polymerMat);
      } else {
        const angled = MeshBuilder.CreateBox('gs_agrip_body', { width: 0.024, height: 0.020, depth: 0.088 }, this.scene);
        angled.rotation.x = 0.24;
        angled.position.set(0, 0.002, 0);
        addPart(angled, gripSocket, polymerMat);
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
