import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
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
  type WeaponLoadout,
} from './weaponData';

export type GunsmithFocusSlot = 'overview' | 'optic' | 'barrel' | 'grip' | 'camo';

/**
 * Dedicated 3D Call-of-Duty-style Interactive Gunsmith Workbench Showcase.
 * Renders the player's actual edited GLB weapon + optic + muzzle + underbarrel + live camo
 * floating cleanly above a brushed-steel armory bench at a dedicated isolated showcase stage
 * (`y = -32m` below the arena so world geometry never interferes) with dedicated 3-point studio
 * lighting, smooth mouse-drag 360-degree inspection, and scroll-wheel zoom.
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

  private orbitYaw = 0.28;
  private orbitPitch = 0.14;
  private orbitDist = 1.04;
  private targetYaw = 0.28;
  private targetPitch = 0.14;
  private targetDist = 1.04;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private pulseTimer = 0;

  constructor(scene: Scene, assetRegistry?: TacticalAssetRegistry, initialLoadout?: WeaponLoadout) {
    this.scene = scene;
    this.assetRegistry = assetRegistry;

    this.stageRoot = new TransformNode('gunsmith_stage_root', scene);
    this.stageRoot.position.copyFrom(this.stageOrigin);

    this.turntable = new TransformNode('gunsmith_turntable', scene);
    this.turntable.parent = this.stageRoot;
    this.turntable.position.set(0, 0.34, 0);

    this.weaponMount = new TransformNode('gunsmith_weapon_mount', scene);
    this.weaponMount.parent = this.turntable;

    this.camera = new FreeCamera('gunsmith_showcase_cam', this.stageOrigin.add(new Vector3(0.45, 0.52, 1.02)), scene);
    this.camera.minZ = 0.04;
    this.camera.maxZ = 40;
    this.camera.fov = (42 * Math.PI) / 180;

    this.buildArmoryBenchStage();
    if (initialLoadout) {
      this.rebuildPreview(initialLoadout);
    }
    this.setActive(false);
  }

  private buildArmoryBenchStage(): void {
    const benchMat = new PBRMaterial('gs_bench_mat', this.scene);
    benchMat.albedoColor = new Color3(0.09, 0.11, 0.14);
    benchMat.roughness = 0.34;
    benchMat.metallic = 0.68;
    benchMat.usePhysicalLightFalloff = false;
    benchMat.environmentIntensity = 0.9;

    const wallMat = new PBRMaterial('gs_wall_mat', this.scene);
    wallMat.albedoColor = new Color3(0.032, 0.042, 0.058);
    wallMat.roughness = 0.72;
    wallMat.metallic = 0.24;
    wallMat.usePhysicalLightFalloff = false;
    wallMat.environmentIntensity = 0.45;

    const slatMat = new PBRMaterial('gs_slat_mat', this.scene);
    slatMat.albedoColor = new Color3(0.06, 0.075, 0.10);
    slatMat.roughness = 0.48;
    slatMat.metallic = 0.52;
    slatMat.usePhysicalLightFalloff = false;
    slatMat.environmentIntensity = 0.55;

    const stripMat = new StandardMaterial('gs_strip_glow', this.scene);
    stripMat.emissiveColor = new Color3(0.55, 1.55, 2.35);
    stripMat.diffuseColor = Color3.Black();
    stripMat.disableLighting = true;

    const amberStripMat = new StandardMaterial('gs_amber_glow', this.scene);
    amberStripMat.emissiveColor = new Color3(2.15, 1.35, 0.38);
    amberStripMat.diffuseColor = Color3.Black();
    amberStripMat.disableLighting = true;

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

    // Moody obsidian-slate armory bench + slatted tactical backwall (zero protruding stand sticks!)
    addStageBox('table', 5.8, 0.14, 2.8, 0, -0.07, 0, benchMat);
    addStageBox('pegboard_back', 7.8, 4.8, 0.16, 0, 1.6, -1.55, wallMat);
    addStageBox('floor_drop', 9.0, 0.12, 9.0, 0, -1.0, 0, wallMat);
    for (let i = 0; i < 6; i++) {
      addStageBox(`peg_rail_${i}`, 6.8, 0.024, 0.025, 0, 0.22 + i * 0.34, -1.46, slatMat);
    }
    // Crisp cyan overhead studio softbox bar & recessed amber bench accent line
    addStageBox('led_top', 2.4, 0.032, 0.05, 0, 1.46, -0.25, stripMat);
    addStageBox('led_bench_edge', 1.65, 0.012, 0.02, 0, 0.008, -0.58, amberStripMat);

    // Sleek low-profile chamfered magnetic plinth pad flush on bench top
    addStageBox('stand_base', 0.68, 0.016, 0.24, 0, 0.008, 0, slatMat);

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
      light.range = 10;
      light.intensity = 0;
      light.setEnabled(false);
      this.stageLights.push({ light, activeIntensity: intensity });
    };
    addStudioLight('key', 0.85, 1.25, 1.35, new Color3(0.96, 0.98, 1.0), 3.3);
    addStudioLight('rim', -1.25, 0.95, -0.85, new Color3(1.0, 0.78, 0.42), 2.7);
    addStudioLight('fill', -0.95, 0.42, 1.25, new Color3(0.68, 0.86, 1.0), 1.8);
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.stageRoot.setEnabled(active);
    for (const entry of this.stageLights) {
      entry.light.setEnabled(active);
      entry.light.intensity = active ? entry.activeIntensity : 0;
    }
    if (active) {
      this.targetYaw = 0.26;
      this.targetPitch = 0.12;
      this.targetDist = 1.06;
      this.orbitYaw = 0.26;
      this.orbitPitch = 0.12;
      this.orbitDist = 1.06;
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

  public setLoadout(loadout: WeaponLoadout): void {
    this.rebuildPreview(loadout);
  }

  public orbitBy(dx: number, dy: number): void {
    if (!this.active) return;
    this.targetYaw -= dx * 0.009;
    this.targetPitch = Math.max(-0.45, Math.min(0.65, this.targetPitch + dy * 0.007));
  }

  public zoomBy(deltaY: number): void {
    if (!this.active) return;
    this.targetDist = Math.max(0.58, Math.min(1.52, this.targetDist + deltaY * 0.0008));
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
      this.targetYaw = 0.18;
      this.targetPitch = 0.18;
      this.targetDist = 0.80;
    } else if (slot === 'barrel') {
      this.targetYaw = 0.56;
      this.targetPitch = 0.09;
      this.targetDist = 0.90;
    } else if (slot === 'grip') {
      this.targetYaw = -0.32;
      this.targetPitch = -0.05;
      this.targetDist = 0.90;
    } else {
      this.targetYaw = 0.26;
      this.targetPitch = 0.12;
      this.targetDist = 1.06;
    }
  }

  private clearPreview(): void {
    for (const m of this.proceduralMeshes) {
      if (!m.isDisposed()) m.dispose(false, false);
    }
    this.proceduralMeshes.length = 0;

    for (const inst of this.activeInsts) {
      inst.dispose();
    }
    this.activeInsts.length = 0;

    // Dispose ONLY our owned procedural/cloned materials WITHOUT touching shared AssetContainer textures!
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
    const customCamo = camo.id !== 'matte_black';
    if (customCamo) {
      this.camoTex = this.createCamoTexture(camo);
    }

    // Use cloneMaterials=true, doNotInstantiate=true so Mesh clones support live independent camo finishes!
    const inst =
      this.assetRegistry?.instantiate(`weapons/${loadout.weaponId}.glb`, `gs_wep_${loadout.weaponId}`, true, true) ??
      null;
    let opticSocket: TransformNode | null = null;
    let muzzleSocket: TransformNode | null = null;
    let gripSocket: TransformNode | null = null;

    if (inst && inst.rootNodes.length > 0) {
      this.activeInsts.push(inst);
      const glbRoot = inst.rootNodes[0] as TransformNode;
      glbRoot.parent = this.weaponMount;
      glbRoot.position.set(0, 0, 0);
      // Display profile facing cleanly left-to-right across the Gunsmith bench
      glbRoot.rotation.set(0, Math.PI * 0.5, 0);
      glbRoot.scaling.set(1.36, 1.36, 1.36);

      for (const m of glbRoot.getChildMeshes(false)) {
        m.isPickable = false;
        if (m.material instanceof PBRMaterial) {
          if (!this.ownedMaterials.includes(m.material)) {
            this.ownedMaterials.push(m.material);
          }
          m.material.usePhysicalLightFalloff = false;
          const mLow = m.material.name.toLowerCase();
          if (customCamo && !mLow.includes('chrome') && !mLow.includes('glass') && !mLow.includes('lens')) {
            m.material.albedoTexture = this.camoTex;
            m.material.albedoColor = new Color3(1, 1, 1);
            m.material.metallicTexture = null;
            m.material.roughness = camo.roughness;
            m.material.metallic = camo.metallic;
            m.material.environmentIntensity = camo.metallic > 0.7 ? 1.55 : 1.15;
            m.material.directIntensity = 1.35;
          } else {
            m.material.environmentIntensity = 1.2;
            m.material.directIntensity = 1.25;
          }
        }
      }
      for (const n of glbRoot.getChildTransformNodes(false)) {
        const lower = n.name.toLowerCase();
        if (lower.includes('optic_rail_socket')) opticSocket = n;
        else if (lower.includes('muzzle_socket')) muzzleSocket = n;
        else if (lower.includes('underbarrel_socket')) gripSocket = n;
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

    // Sleek dark anodized gunmetal attachment material
    const attMat = new PBRMaterial('gs_att_mat', this.scene);
    attMat.albedoColor = new Color3(0.085, 0.095, 0.115);
    attMat.roughness = 0.34;
    attMat.metallic = 0.72;
    attMat.usePhysicalLightFalloff = false;
    attMat.environmentIntensity = 1.15;
    this.ownedMaterials.push(attMat);

    const polymerMat = new PBRMaterial('gs_poly_mat', this.scene);
    polymerMat.albedoColor = new Color3(0.11, 0.115, 0.125);
    polymerMat.roughness = 0.76;
    polymerMat.metallic = 0.12;
    polymerMat.usePhysicalLightFalloff = false;
    this.ownedMaterials.push(polymerMat);

    const addPart = (mesh: AbstractMesh, parent: TransformNode, mat: Material): void => {
      mesh.parent = parent;
      mesh.material = mat;
      mesh.isPickable = false;
      this.proceduralMeshes.push(mesh);
    };

    if (opticSocket && optic.id !== 'iron') {
      const retColor = RETICLE_COLORS[loadout.reticleColor ?? 'red'] ?? RETICLE_COLORS.red;
      const lensMat = new StandardMaterial('gs_optic_lens', this.scene);
      lensMat.emissiveColor = new Color3(...retColor.hdrRgb);
      lensMat.diffuseColor = Color3.Black();
      lensMat.disableLighting = true;
      this.ownedMaterials.push(lensMat);

      // Machined QD rail riser clamp
      const riser = MeshBuilder.CreateBox('gs_optic_riser', { width: 0.024, height: 0.011, depth: 0.056 }, this.scene);
      riser.position.set(0, 0.006, 0);
      addPart(riser, opticSocket, attMat);

      if (optic.id === 'acog_2_5x' || optic.id === 'scope_1_5x' || optic.id === 'red_dot') {
        const isBig = optic.id !== 'red_dot';
        const tubeLen = optic.id === 'acog_2_5x' ? 0.135 : optic.id === 'scope_1_5x' ? 0.115 : 0.064;
        const tubeDia = isBig ? 0.036 : 0.028;
        const tube = MeshBuilder.CreateCylinder('gs_scope_tube', { height: tubeLen, diameter: tubeDia, tessellation: 18 }, this.scene);
        tube.rotation.x = Math.PI * 0.5;
        tube.position.set(0, 0.028, -0.006);
        addPart(tube, opticSocket, attMat);

        // Objective bell + eyepiece rings
        const bell = MeshBuilder.CreateCylinder('gs_scope_bell', { height: 0.028, diameterTop: tubeDia * 1.18, diameterBottom: tubeDia, tessellation: 18 }, this.scene);
        bell.rotation.x = Math.PI * 0.5;
        bell.position.set(0, 0.028, -0.006 - tubeLen * 0.45);
        addPart(bell, opticSocket, attMat);

        const turret = MeshBuilder.CreateCylinder('gs_scope_turret', { height: 0.010, diameter: 0.012, tessellation: 12 }, this.scene);
        turret.position.set(0, 0.028 + tubeDia * 0.5 + 0.004, -0.004);
        addPart(turret, opticSocket, attMat);

        // Glowing illuminated lens ring at rear ocular
        const lens = MeshBuilder.CreateCylinder('gs_scope_lens', { height: 0.003, diameter: tubeDia * 0.72, tessellation: 16 }, this.scene);
        lens.rotation.x = Math.PI * 0.5;
        lens.position.set(0, 0.028, -0.006 + tubeLen * 0.5 + 0.001);
        addPart(lens, opticSocket, lensMat);
      } else {
        // Sculpted open-window EOTech Holo / Reflex hood (thin frame, NEVER a grey brick!)
        const hoodD = optic.id === 'holo' ? 0.064 : 0.044;
        const hoodW = 0.032;
        const hoodH = 0.030;
        const deck = MeshBuilder.CreateBox('gs_holo_deck', { width: hoodW, height: 0.008, depth: hoodD }, this.scene);
        deck.position.set(0, 0.012, 0);
        addPart(deck, opticSocket, attMat);
        for (const sx of [-1, 1]) {
          const wall = MeshBuilder.CreateBox(`gs_holo_wall_${sx}`, { width: 0.004, height: hoodH, depth: hoodD * 0.65 }, this.scene);
          wall.position.set(sx * (hoodW * 0.5 - 0.002), 0.016 + hoodH * 0.5, 0);
          addPart(wall, opticSocket, attMat);
        }
        const roof = MeshBuilder.CreateBox('gs_holo_roof', { width: hoodW, height: 0.004, depth: hoodD * 0.65 }, this.scene);
        roof.position.set(0, 0.016 + hoodH, 0);
        addPart(roof, opticSocket, attMat);

        const dot = MeshBuilder.CreateSphere('gs_holo_dot', { diameter: 0.0055, segments: 8 }, this.scene);
        dot.position.set(0, 0.030, 0);
        addPart(dot, opticSocket, lensMat);
      }
    }

    if (muzzleSocket && barrel.id !== 'standard') {
      const len = barrel.suppressor ? 0.145 : 0.056;
      const dia = barrel.suppressor ? 0.034 : 0.024;
      const muz = MeshBuilder.CreateCylinder('gs_muzzle_dev', { height: len, diameter: dia, tessellation: 16 }, this.scene);
      muz.rotation.x = Math.PI * 0.5;
      muz.position.set(0, 0, -len * 0.46);
      addPart(muz, muzzleSocket, attMat);

      const collar = MeshBuilder.CreateCylinder('gs_muzzle_collar', { height: 0.016, diameter: dia * 1.14, tessellation: 16 }, this.scene);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(0, 0, -0.008);
      addPart(collar, muzzleSocket, polymerMat);
    }

    if (gripSocket && loadout.grip !== 'none') {
      // Seat rail clamp cleanly into the handguard bottom rail (zero gap!)
      const clamp = MeshBuilder.CreateBox('gs_grip_clamp', { width: 0.024, height: 0.014, depth: 0.042 }, this.scene);
      clamp.position.set(0, 0.015, 0);
      addPart(clamp, gripSocket, attMat);

      if (loadout.grip === 'vertical_grip') {
        const shaft = MeshBuilder.CreateCylinder('gs_vgrip_shaft', { diameterTop: 0.023, diameterBottom: 0.020, height: 0.064, tessellation: 14 }, this.scene);
        shaft.position.set(0, -0.018, 0);
        addPart(shaft, gripSocket, attMat);
      } else {
        const angled = MeshBuilder.CreateBox('gs_agrip_body', { width: 0.024, height: 0.020, depth: 0.088 }, this.scene);
        angled.rotation.x = 0.24;
        angled.position.set(0, 0.002, 0);
        addPart(angled, gripSocket, attMat);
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
    if (camo.pattern === 'digital') {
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
        ctx.fillStyle = y % 4 === 0 ? 'rgba(255,245,200,0.18)' : 'rgba(60,42,10,0.12)';
        ctx.fillRect(0, y, 256, 1);
      }
    }
    tex.update(false);
    return tex;
  }

  public update(dt: number): void {
    if (!this.active) return;
    if (!this.dragging) {
      this.targetYaw += dt * 0.14;
    }
    const k = Math.min(1, dt * 8.5);
    this.orbitYaw += (this.targetYaw - this.orbitYaw) * k;
    this.orbitPitch += (this.targetPitch - this.orbitPitch) * k;
    this.orbitDist += (this.targetDist - this.orbitDist) * k;

    if (this.pulseTimer > 0) {
      this.pulseTimer = Math.max(0, this.pulseTimer - dt);
      const bump = 1 + Math.sin((this.pulseTimer / 0.35) * Math.PI) * 0.045;
      this.weaponMount.scaling.set(bump, bump, bump);
    } else {
      this.weaponMount.scaling.set(1, 1, 1);
    }
    this.weaponMount.position.y = Math.sin(performance.now() * 0.0018) * 0.008;
    this.updateCamera();
  }

  private updateCamera(): void {
    // Shift look target slightly left (-X) so the weapon sits dead-center in the clear band right of the left stats panel!
    const target = this.stageOrigin.add(new Vector3(-0.10, 0.30, 0));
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
