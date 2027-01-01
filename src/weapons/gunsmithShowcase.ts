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
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { InstantiatedEntries } from '@babylonjs/core/assetContainer';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { GUNSMITH_LAYER_MASK } from '../engine/lighting';
import { getNeutralOrmTexture } from '../engine/pbrMaterialForge';
import {
  BARRELS,
  getAfg2MountOffset,
  getMuzzleMountOffset,
  getOpticMountOffset,
  getSidePeqMountOffset,
  getVerticalGripMountOffset,
  NATIVE_FOREGRIP_WEAPONS,
  OPTICS,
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

interface GunsmithCamoMaterialTarget {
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
  isMelee: boolean;
  hasUv: boolean;
}

interface GunsmithPreviewEntry {
  key: string;
  weaponId: WeaponId;
  appliedCamoId: string;
  rootNode: TransformNode;
  meshes: AbstractMesh[];
  insts: InstantiatedEntries[];
  proceduralMeshes: AbstractMesh[];
  camoProceduralMeshes: AbstractMesh[];
  camoTargets: GunsmithCamoMaterialTarget[];
  ownedMaterials: Material[];
  opticSocket: TransformNode | null;
  muzzleSocket: TransformNode | null;
  gripSocket: TransformNode | null;
}

const MAX_PREVIEW_CACHE_ENTRIES = 16;

/**
 * Dedicated 3D Tactical Armory Gunsmith Workshop Showcase.
 * Renders the player's actual edited GLB weapon + sculpted optic + muzzle + underbarrel + live camo
 * inside a fully enclosed 360-degree armored tactical workshop (concrete/steel walls, ceiling trusses,
 * perforated pegboard gun wall, butcher-block workbench with schematic cleaning mat, red mechanic's
 * tool chest, gear lockers, and instantiated Sketchfab props) with studio lighting and 3D callout pins.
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
  private readonly stageMaterials: Material[] = [];
  private readonly stageTextures: DynamicTexture[] = [];
  private readonly stagePropInsts: InstantiatedEntries[] = [];
  private readonly placedStagePropKeys = new Set<string>();
  private readonly stageLights: Array<{ light: PointLight; activeIntensity: number }> = [];
  private readonly previewCache = new Map<string, GunsmithPreviewEntry>();
  private readonly ownedNodes: TransformNode[] = [];
  private activePreviewKey: string | null = null;
  private previewEntrySeq = 0;
  private readonly camoTexCache = new Map<string, DynamicTexture>();
  private readonly camoMatCache = new Map<string, PBRMaterial>();
  private attMat!: PBRMaterial;
  private polymerMat!: PBRMaterial;
  private boreDarkMat!: PBRMaterial;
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
  private spinLocked = false;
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
    this.camera.layerMask = GUNSMITH_LAYER_MASK;

    this.buildArmoryBenchStage();
    this.ensureArmoryPropsLoaded();
    if (initialLoadout) {
      this.rebuildPreview(initialLoadout);
    }
    this.setActive(false);
  }

  private createArmoryPegboardTexture(): DynamicTexture {
    const tex = new DynamicTexture('gs_pegboard_tex', { width: 512, height: 256 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.save();
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = '#151b23';
    ctx.fillRect(0, 0, 1024, 512);

    // Subtle vertical brushed-metal panel seams
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    for (const sx of [256, 512, 768]) {
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, 512);
      ctx.stroke();
    }

    // Perforated steel pegboard hole matrix across the center bay
    ctx.fillStyle = '#070a0e';
    for (let y = 78; y <= 430; y += 18) {
      for (let x = 44; x <= 980; x += 18) {
        ctx.beginPath();
        ctx.arc(x, y, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle rim bevel around pegboard holes
    ctx.strokeStyle = 'rgba(180,210,245,0.07)';
    ctx.lineWidth = 1;
    ctx.strokeRect(28, 60, 968, 390);

    // Subtle technical calibration grid lines + ARMORY BAY 04 stencil (zero //)
    ctx.strokeStyle = 'rgba(215, 232, 250, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(36, 46);
    ctx.lineTo(988, 46);
    ctx.stroke();

    ctx.fillStyle = 'rgba(225, 238, 252, 0.42)';
    ctx.font = '700 22px sans-serif';
    ctx.fillText('ARMORY BAY 04', 42, 34);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.72)';
    ctx.fillRect(216, 20, 8, 12);
    ctx.fillStyle = 'rgba(200, 218, 238, 0.28)';
    ctx.font = '600 15px sans-serif';
    ctx.fillText('TACTICAL ORDNANCE BENCH', 236, 32);
    ctx.fillText('UNIT 04', 918, 32);
    ctx.restore();

    tex.update(false);
    this.stageTextures.push(tex);
    return tex;
  }

  private createArmoryWoodBenchTexture(): DynamicTexture {
    const tex = new DynamicTexture('gs_bench_wood_tex', { width: 256, height: 128 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.save();
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = '#473322';
    ctx.fillRect(0, 0, 512, 256);

    // Oiled butcher-block laminated hardwood staves
    const staveH = 16;
    for (let r = 0; r < 16; r++) {
      const shade = ((r * 37) % 19) - 9;
      ctx.fillStyle = `rgb(${74 + shade}, ${52 + Math.round(shade * 0.7)}, ${34 + Math.round(shade * 0.45)})`;
      ctx.fillRect(0, r * staveH, 512, staveH - 1);
      ctx.fillStyle = 'rgba(18, 10, 4, 0.45)';
      ctx.fillRect(0, (r + 1) * staveH - 1, 512, 1);
      // Wood grain streaks
      ctx.fillStyle = 'rgba(255, 224, 182, 0.05)';
      for (let g = 0; g < 6; g++) {
        const gy = r * staveH + 2 + ((g * 7 + r * 3) % (staveH - 4));
        ctx.fillRect((g * 97 + r * 43) % 440, gy, 72, 1);
      }
    }
    ctx.restore();
    tex.update(false);
    this.stageTextures.push(tex);
    return tex;
  }

  private createCleaningMatTexture(): DynamicTexture {
    const tex = new DynamicTexture('gs_cleaning_mat_tex', { width: 512, height: 192 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.save();
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = '#11161d';
    ctx.fillRect(0, 0, 1024, 384);

    // Subtle vulcanized rubber stipple border & recessed parts tray bays
    ctx.strokeStyle = 'rgba(215, 232, 252, 0.26)';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, 988, 348);

    // Molded magnetic hardware tray compartments along top edge
    ctx.fillStyle = '#0a0e13';
    ctx.strokeStyle = 'rgba(215, 232, 252, 0.16)';
    ctx.lineWidth = 2;
    for (const bx of [36, 156, 276, 748, 868]) {
      ctx.fillRect(bx, 34, 106, 48);
      ctx.strokeRect(bx, 34, 106, 48);
    }

    // Center crosshair target + subtle metric schematic lines
    ctx.strokeStyle = 'rgba(220, 236, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(60, 200);
    ctx.lineTo(964, 200);
    ctx.moveTo(512, 92);
    ctx.lineTo(512, 308);
    ctx.stroke();

    // Fine metric ruler markings along lower edge
    ctx.strokeStyle = 'rgba(225, 238, 252, 0.36)';
    ctx.lineWidth = 1.5;
    for (let x = 64; x <= 960; x += 16) {
      const major = (x - 64) % 80 === 0;
      ctx.beginPath();
      ctx.moveTo(x, 356);
      ctx.lineTo(x, major ? 332 : 344);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(225, 238, 252, 0.34)';
    ctx.font = '700 18px sans-serif';
    ctx.fillText('SUPERSTRIKE ARMORY', 404, 64);
    ctx.font = '600 13px sans-serif';
    ctx.fillText('METRIC BENCH MAT 1500MM', 776, 326);
    ctx.restore();

    tex.update(false);
    this.stageTextures.push(tex);
    return tex;
  }

  private createWorkshopFloorTexture(): DynamicTexture {
    const tex = new DynamicTexture('gs_floor_tex', { width: 256, height: 256 }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.save();
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = '#181e26';
    ctx.fillRect(0, 0, 512, 512);

    // Concrete slab control joints
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Subtle aggregate grit variation
    for (let i = 0; i < 420; i++) {
      const x = (i * 79) % 512;
      const y = (i * 131) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, 4, 4);
    }

    // Painted work-bay perimeter line around bench zone
    ctx.strokeStyle = 'rgba(226, 178, 62, 0.38)';
    ctx.lineWidth = 5;
    ctx.strokeRect(56, 56, 400, 400);
    ctx.restore();

    tex.update(false);
    this.stageTextures.push(tex);
    return tex;
  }

  private buildArmoryBenchStage(): void {
    const makePbr = (
      name: string,
      color: Color3,
      roughness: number,
      metallic: number,
      envIntensity: number,
      albedoTex?: DynamicTexture,
    ): PBRMaterial => {
      const m = new PBRMaterial(`gs_${name}`, this.scene);
      m.albedoColor = color;
      if (albedoTex) m.albedoTexture = albedoTex;
      m.roughness = roughness;
      m.metallic = metallic;
      m.usePhysicalLightFalloff = false;
      m.environmentIntensity = envIntensity;
      this.stageMaterials.push(m);
      return m;
    };

    const concreteWallMat = makePbr('wall_concrete', new Color3(0.11, 0.13, 0.16), 0.84, 0.08, 0.42);
    const darkSteelMat = makePbr('steel_frame', new Color3(0.075, 0.092, 0.116), 0.44, 0.72, 0.62);
    const lockerMat = makePbr('locker_slate', new Color3(0.125, 0.155, 0.19), 0.52, 0.48, 0.52);
    const brushedAluminumMat = makePbr('al_trim', new Color3(0.48, 0.53, 0.59), 0.30, 0.88, 0.85);
    const redChestMat = makePbr('tool_chest_red', new Color3(0.56, 0.095, 0.105), 0.34, 0.56, 0.70);
    const hazardMat = makePbr('hazard_yellow', new Color3(0.74, 0.55, 0.12), 0.52, 0.15, 0.50);
    const brassMat = makePbr('brass_rounds', new Color3(0.78, 0.62, 0.24), 0.24, 0.92, 0.90);

    const woodTex = this.createArmoryWoodBenchTexture();
    const woodBenchMat = makePbr('bench_wood', new Color3(1, 1, 1), 0.58, 0.06, 0.55, woodTex);

    const matTex = this.createCleaningMatTexture();
    const cleanMatMat = makePbr('clean_mat', new Color3(1, 1, 1), 0.78, 0.08, 0.36, matTex);

    const pegTex = this.createArmoryPegboardTexture();
    const pegboardMat = makePbr('pegboard_mat', new Color3(1, 1, 1), 0.52, 0.56, 0.55, pegTex);

    const floorTex = this.createWorkshopFloorTexture();
    const floorMat = makePbr('floor_mat', new Color3(1, 1, 1), 0.74, 0.12, 0.45, floorTex);

    const stripMat = new StandardMaterial('gs_strip_glow', this.scene);
    stripMat.emissiveColor = new Color3(0.76, 0.90, 1.0);
    stripMat.diffuseColor = Color3.Black();
    stripMat.disableLighting = true;
    this.stageMaterials.push(stripMat);

    const redBeaconMat = new StandardMaterial('gs_beacon_glow', this.scene);
    redBeaconMat.emissiveColor = new Color3(0.95, 0.18, 0.18);
    redBeaconMat.diffuseColor = Color3.Black();
    redBeaconMat.disableLighting = true;
    this.stageMaterials.push(redBeaconMat);

    // Bucket meshes by material and merge into clean static chunks so the entire 360° room stays super-low draw-call!
    const buckets = new Map<Material, Mesh[]>();
    const pushBox = (
      name: string,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: Material,
      rotY = 0,
    ): void => {
      const m = MeshBuilder.CreateBox(`gs_b_${name}`, { width: w, height: h, depth: d }, this.scene);
      m.position.set(x, y, z);
      if (rotY !== 0) m.rotation.y = rotY;
      m.computeWorldMatrix(true);
      let arr = buckets.get(mat);
      if (!arr) {
        arr = [];
        buckets.set(mat, arr);
      }
      arr.push(m);
    };

    const pushCyl = (
      name: string,
      diam: number,
      height: number,
      x: number,
      y: number,
      z: number,
      mat: Material,
      rotX = 0,
      rotZ = 0,
    ): void => {
      const m = MeshBuilder.CreateCylinder(`gs_c_${name}`, { diameter: diam, height, tessellation: 12 }, this.scene);
      m.position.set(x, y, z);
      m.rotation.set(rotX, 0, rotZ);
      m.computeWorldMatrix(true);
      let arr = buckets.get(mat);
      if (!arr) {
        arr = [];
        buckets.set(mat, arr);
      }
      arr.push(m);
    };

    // === 1. FULL 360° ENCLOSED BUNKER WORKSHOP SHELL (Floor y=-0.88, Ceiling y=+2.42) ===
    // Floor slab + ceiling deck
    pushBox('room_floor', 7.4, 0.16, 5.8, 0, -0.96, 0.90, floorMat);
    pushBox('room_ceil', 7.4, 0.16, 5.8, 0, 2.50, 0.90, concreteWallMat);
    // 4 full perimeter walls (Back z=-1.82, Front z=+3.62, Left x=-3.52, Right x=+3.52)
    pushBox('wall_back', 7.4, 3.6, 0.22, 0, 0.80, -1.86, concreteWallMat);
    pushBox('wall_front', 7.4, 3.6, 0.22, 0, 0.80, 3.66, concreteWallMat);
    pushBox('wall_left', 0.22, 3.6, 5.8, -3.56, 0.80, 0.90, concreteWallMat);
    pushBox('wall_right', 0.22, 3.6, 5.8, 3.56, 0.80, 0.90, concreteWallMat);

    // Lower protective steel wainscot dado + thin hazard stripe along perimeter walls
    pushBox('dado_back', 7.0, 0.72, 0.06, 0, -0.52, -1.72, darkSteelMat);
    pushBox('dado_left', 0.06, 0.72, 5.4, -3.42, -0.52, 0.90, darkSteelMat);
    pushBox('dado_right', 0.06, 0.72, 5.4, 3.42, -0.52, 0.90, darkSteelMat);
    pushBox('dado_front', 7.0, 0.72, 0.06, 0, -0.52, 3.52, darkSteelMat);
    pushBox('hazard_back', 7.0, 0.045, 0.07, 0, -0.14, -1.71, hazardMat);
    pushBox('hazard_left', 0.07, 0.045, 5.4, -3.41, -0.14, 0.90, hazardMat);
    pushBox('hazard_right', 0.07, 0.045, 5.4, 3.41, -0.14, 0.90, hazardMat);

    // Structural vertical steel H-columns framing the walls
    for (const cx of [-3.35, -1.78, 1.82, 3.35]) {
      pushBox(`col_back_${cx}`, 0.16, 3.32, 0.18, cx, 0.78, -1.68, darkSteelMat);
      pushBox(`col_front_${cx}`, 0.16, 3.32, 0.18, cx, 0.78, 3.48, darkSteelMat);
    }
    for (const cz of [-0.45, 1.05, 2.55]) {
      pushBox(`col_left_${cz}`, 0.16, 3.32, 0.16, -3.38, 0.78, cz, darkSteelMat);
      pushBox(`col_right_${cz}`, 0.16, 3.32, 0.16, 3.38, 0.78, cz, darkSteelMat);
    }

    // Ceiling structural steel roof trusses + overhead ventilation duct
    for (const tz of [-1.1, 0.35, 1.85, 3.1]) {
      pushBox(`truss_${tz}`, 7.0, 0.18, 0.12, 0, 2.32, tz, darkSteelMat);
    }
    pushBox('hvac_duct', 7.0, 0.28, 0.34, 0, 2.24, -1.30, lockerMat);
    // Suspended studio overhead light fixture housing + glowing LED diffuser bar
    pushBox('light_hood', 2.45, 0.08, 0.24, 0.08, 1.72, -0.12, darkSteelMat);
    pushCyl('light_rod_l', 0.025, 0.68, -0.96, 2.06, -0.12, brushedAluminumMat);
    pushCyl('light_rod_r', 0.025, 0.68, 1.12, 2.06, -0.12, brushedAluminumMat);
    pushBox('led_top', 2.30, 0.024, 0.12, 0.08, 1.67, -0.12, stripMat);
    // Secondary rear ambient ceiling light bar so 360° orbits look well-lit everywhere
    pushBox('light_hood_rear', 2.2, 0.07, 0.20, 0, 2.22, 2.10, darkSteelMat);
    pushBox('led_rear', 2.05, 0.02, 0.10, 0, 2.18, 2.10, stripMat);

    // === 2. HERO BACK ARMORY WALL: PERFORATED PEGBOARD + UPPER STEEL CABINETS ===
    // Textured perforated pegboard center panel (`ARMORY BAY 04` stencil!)
    pushBox('pegboard_center', 3.44, 1.56, 0.06, 0.02, 0.72, -1.69, pegboardMat);
    // Mounting rails + subtle backlit accent strip tucked behind top of pegboard
    pushBox('peg_frame_top', 3.48, 0.05, 0.09, 0.02, 1.51, -1.67, darkSteelMat);
    pushBox('peg_frame_bot', 3.48, 0.05, 0.09, 0.02, -0.07, -1.67, darkSteelMat);
    pushBox('peg_underglow', 3.20, 0.018, 0.02, 0.02, 1.47, -1.63, stripMat);

    // Overhead locked armory wall cabinets flanking above pegboard
    for (const wx of [-2.55, -0.82, 0.86, 2.58]) {
      pushBox(`upper_cab_${wx}`, 1.48, 0.54, 0.42, wx, 1.84, -1.52, lockerMat);
      pushBox(`upper_cab_handle_${wx}`, 0.34, 0.022, 0.035, wx, 1.66, -1.30, brushedAluminumMat);
    }

    // Gun rack pegs & stocked tactical silhouettes mounted on outer pegboard wings (clear of center weapon!)
    for (const rx of [-1.25, 1.32]) {
      for (const ry of [0.35, 0.72, 1.08]) {
        pushBox(`rack_bar_${rx}_${ry}`, 0.62, 0.03, 0.07, rx, ry, -1.63, darkSteelMat);
      }
      // Wall-mounted spare mags / ammo cans on side rack shelves
      pushBox(`wall_mag_1_${rx}`, 0.06, 0.18, 0.04, rx - 0.18, 0.46, -1.61, darkSteelMat);
      pushBox(`wall_mag_2_${rx}`, 0.06, 0.18, 0.04, rx - 0.08, 0.46, -1.61, darkSteelMat);
      pushBox(`wall_ammo_${rx}`, 0.28, 0.16, 0.14, rx + 0.12, 0.82, -1.59, lockerMat);
    }

    // === 3. ARMORED BLAST DOOR ON REAR WALL (visible when user orbits behind weapon!) ===
    pushBox('blast_door_frame', 1.86, 2.44, 0.16, 0, 0.34, 3.50, darkSteelMat);
    pushBox('blast_door_leaf', 1.56, 2.28, 0.10, 0, 0.28, 3.52, lockerMat);
    pushBox('blast_door_bar', 1.36, 0.09, 0.14, 0, 0.36, 3.44, brushedAluminumMat);
    pushBox('blast_beacon', 0.24, 0.05, 0.08, 0, 1.62, 3.44, redBeaconMat);

    // === 4. LEFT WALL TACTICAL GEAR LOCKERS & RIGHT WALL SHELVING ===
    for (let i = 0; i < 3; i++) {
      const lz = -0.95 + i * 0.86;
      pushBox(`locker_body_${i}`, 0.56, 2.04, 0.78, -3.14, 0.14, lz, lockerMat);
      pushBox(`locker_handle_${i}`, 0.03, 0.22, 0.03, -2.85, 0.22, lz + 0.26, brushedAluminumMat);
      pushBox(`locker_vent_${i}`, 0.03, 0.16, 0.48, -2.85, 0.86, lz, darkSteelMat);
    }
    // Right wall heavy steel ordnance rack shelving
    for (const sy of [-0.36, 0.34, 1.04, 1.72]) {
      pushBox(`r_shelf_${sy}`, 0.62, 0.045, 2.30, 3.12, sy, 0.35, darkSteelMat);
    }
    for (const sz of [-0.76, 1.46]) {
      pushBox(`r_post_${sz}`, 0.06, 2.66, 0.06, 2.84, 0.45, sz, darkSteelMat);
      pushBox(`r_post_b_${sz}`, 0.06, 2.66, 0.06, 3.38, 0.45, sz, darkSteelMat);
    }
    // Stacked olive/slate ammo cases on right shelves
    pushBox('r_case_1', 0.44, 0.24, 0.56, 3.10, 0.48, -0.15, lockerMat);
    pushBox('r_case_2', 0.44, 0.24, 0.56, 3.10, 0.48, 0.62, lockerMat);
    pushBox('r_case_3', 0.38, 0.20, 0.48, 3.10, 1.16, 0.25, redChestMat);

    // === 5. HERO ARMORER'S WORKBENCH (Butcher-block top at y=0.0, legs to floor y=-0.88) ===
    // Heavy oiled butcher-block tabletop + welded steel outer rim
    pushBox('bench_top_wood', 3.24, 0.075, 1.08, 0.04, -0.038, -0.02, woodBenchMat);
    pushBox('bench_rim_front', 3.28, 0.082, 0.024, 0.04, -0.04, 0.53, darkSteelMat);
    pushBox('bench_rim_back', 3.28, 0.082, 0.024, 0.04, -0.04, -0.57, darkSteelMat);
    // 4 heavy steel bench legs + lower crossbar shelf
    for (const lx of [-1.50, 1.58]) {
      for (const lz of [-0.48, 0.44]) {
        pushBox(`bench_leg_${lx}_${lz}`, 0.08, 0.84, 0.08, lx, -0.46, lz, darkSteelMat);
      }
    }
    pushBox('bench_lower_shelf', 3.04, 0.04, 0.88, 0.04, -0.72, -0.02, darkSteelMat);

    // Red Mechanic's Rolling Tool Chest tucked cleanly under left bay of workbench!
    pushBox('tool_chest_body', 0.94, 0.72, 0.66, -0.96, -0.44, -0.02, redChestMat);
    for (let d = 0; d < 4; d++) {
      const dy = -0.20 - d * 0.16;
      pushBox(`tool_drawer_pull_${d}`, 0.76, 0.024, 0.028, -0.96, dy, 0.32, brushedAluminumMat);
    }

    // Ruled Neoprene Armorer's Schematic Cleaning Mat centered on bench
    pushBox('table_cleaning_mat', 1.56, 0.008, 0.58, 0.08, 0.004, 0.0, cleanMatMat);

    // Machined Rubberized Rifle Vise / Display Cradle Bases flanking under weapon
    pushBox('vise_base_l', 0.09, 0.024, 0.24, -0.20, 0.018, 0.0, darkSteelMat);
    pushBox('vise_base_r', 0.09, 0.024, 0.24, 0.36, 0.018, 0.0, darkSteelMat);
    pushBox('vise_post_l', 0.036, 0.09, 0.07, -0.20, 0.068, 0.0, brushedAluminumMat);
    pushBox('vise_post_r', 0.036, 0.09, 0.07, 0.36, 0.068, 0.0, brushedAluminumMat);

    // Authentic armorer tabletop details (angled spare mag, torque driver, brass cartridge row)
    pushBox('prop_spare_mag', 0.072, 0.028, 0.19, 1.10, 0.015, 0.16, darkSteelMat, 0.34);
    pushBox('prop_tool_case', 0.28, 0.055, 0.20, 1.24, 0.028, -0.22, redChestMat, -0.18);
    pushCyl('prop_driver_shaft', 0.008, 0.14, 0.96, 0.012, -0.18, brushedAluminumMat, Math.PI * 0.5, 0.42);
    for (let k = 0; k < 5; k++) {
      pushCyl(`brass_rd_${k}`, 0.011, 0.052, 0.94 + k * 0.022, 0.026, 0.28, brassMat);
    }

    // Shared procedural attachment hardware PBR materials (allocated once, never rebuilt per preview!)
    this.attMat = makePbr('att_mat', new Color3(0.068, 0.076, 0.090), 0.34, 0.78, 0.85);
    this.polymerMat = makePbr('poly_mat', new Color3(0.044, 0.048, 0.056), 0.72, 0.14, 0.42);
    this.polymerMat.specularIntensity = 0.34;
    this.boreDarkMat = makePbr('bore_dark', new Color3(0.015, 0.017, 0.020), 0.92, 0.08, 0.15);

    // Merge each material bucket into a single ultra-fast GPU mesh with frozen static matrices (Mac M4/M5 optimization)!
    this.stageRoot.computeWorldMatrix(true);
    let bucketIdx = 0;
    for (const [mat, list] of buckets.entries()) {
      const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (merged) {
        merged.name = `gs_armory_chunk_${bucketIdx++}`;
        merged.parent = this.stageRoot;
        merged.material = mat;
        merged.layerMask = GUNSMITH_LAYER_MASK;
        merged.isPickable = false;
        merged.checkCollisions = false;
        merged.computeWorldMatrix(true);
        merged.refreshBoundingInfo();
        merged.freezeWorldMatrix();
        merged.doNotSyncBoundingInfo = true;
        this.stageMeshes.push(merged);
      }
    }

    // Focused 4-point Armory Studio Lighting: permanently enabled & strictly isolated via GUNSMITH_LAYER_MASK!
    // Positioned directly in world space around stageOrigin (NOT parented to stageRoot) so toggling stageRoot
    // visibility never disables lights or triggers world/stage shader recompilations!
    const addStudioLight = (
      id: string,
      x: number,
      y: number,
      z: number,
      color: Color3,
      intensity: number,
      range = 9.5,
    ): void => {
      const light = new PointLight(
        `gs_light_${id}`,
        new Vector3(this.stageOrigin.x + x, this.stageOrigin.y + y, this.stageOrigin.z + z),
        this.scene,
      );
      light.includeOnlyWithLayerMask = GUNSMITH_LAYER_MASK;
      light.diffuse = color;
      light.specular = color;
      light.range = range;
      light.intensity = intensity;
      light.setEnabled(true);
      this.stageLights.push({ light, activeIntensity: intensity });
    };
    addStudioLight('key', 0.85, 1.38, 1.35, new Color3(0.97, 0.99, 1.0), 2.25, 10.5);
    addStudioLight('rim', -1.25, 1.05, -0.82, new Color3(1.0, 0.84, 0.56), 2.0, 9.5);
    addStudioLight('fill', -0.95, 0.56, 1.48, new Color3(0.74, 0.88, 1.0), 1.55, 10.0);
    addStudioLight('wall_wash', 0.08, 0.86, -1.16, new Color3(0.56, 0.78, 1.0), 1.65, 9.0);
  }

  /** Lazily instantiates real CC-BY Sketchfab workshop props once loaded in the asset registry. */
  private ensureArmoryPropsLoaded(): void {
    if (!this.assetRegistry) return;
    this.stageRoot.computeWorldMatrix(true);
    const placements: Array<{
      key: string;
      rel: string;
      pos: [number, number, number];
      rotY: number;
      scale: number;
    }> = [
      { key: 'terminal', rel: 'props/prop_security_terminal.glb', pos: [2.42, -0.88, -1.12], rotY: -0.58, scale: 0.92 },
      { key: 'crate_bench', rel: 'props/prop_crate.glb', pos: [0.84, -0.70, -0.06], rotY: 0.14, scale: 0.58 },
    ];

    for (const p of placements) {
      if (this.placedStagePropKeys.has(p.key)) continue;
      if (!this.assetRegistry.hasContainer(p.rel)) continue;
      const inst = this.assetRegistry.instantiate(p.rel, `gs_prop_${p.key}`, false, true);
      if (!inst || inst.rootNodes.length === 0) continue;
      this.placedStagePropKeys.add(p.key);
      this.stagePropInsts.push(inst);
      const root = inst.rootNodes[0] as TransformNode;
      root.parent = this.stageRoot;
      root.position.set(p.pos[0], p.pos[1], p.pos[2]);
      root.rotationQuaternion = null;
      root.rotation.set(0, p.rotY, 0);
      root.scaling.set(p.scale, p.scale, p.scale);
      root.computeWorldMatrix(true);
      for (const m of root.getChildMeshes(false)) {
        m.layerMask = GUNSMITH_LAYER_MASK;
        const pn = m.parent?.name ?? '';
        const isNonLod0 =
          m.name.includes('_COL') ||
          m.name.includes('_LOD1') ||
          m.name.includes('_LOD2') ||
          pn.includes('_COL') ||
          pn.includes('_LOD1') ||
          pn.includes('_LOD2');
        if (isNonLod0 || m.getTotalVertices() <= 0) {
          m.isVisible = false;
          m.setEnabled(false);
          continue;
        }
        m.isPickable = false;
        m.checkCollisions = false;
        if (m.material instanceof PBRMaterial) {
          m.material.usePhysicalLightFalloff = false;
          if (m.material.sheen.isEnabled) m.material.sheen.isEnabled = false;
          if (m.material.anisotropy.isEnabled) m.material.anisotropy.isEnabled = false;
          m.material.environmentIntensity = 0.65;
        }
        m.computeWorldMatrix(true);
        m.refreshBoundingInfo({});
        m.freezeWorldMatrix();
        m.doNotSyncBoundingInfo = true;
      }
    }
  }

  public setActive(active: boolean): void {
    this.active = active;
    if (active) {
      this.ensureArmoryPropsLoaded();
    }
    this.stageRoot.setEnabled(active);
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

  /** True when the user is actively dragging, camera-easing, or playing an equip bounce in Gunsmith. */
  public isInteractiveMotionActive(): boolean {
    if (!this.active) return false;
    if (this.dragging || this.pulseTimer > 0.005) return true;
    return (
      Math.abs(this.targetPitch - this.orbitPitch) > 0.004 ||
      Math.abs(this.targetDist - this.orbitDist) > 0.004
    );
  }

  /** Returns ONLY Gunsmith Armory stage + active preview weapon meshes so the main arena can be 100% culled while Gunsmith is open! */
  public getStageAndPreviewMeshes(): AbstractMesh[] {
    const out: AbstractMesh[] = [];
    for (let i = 0; i < this.stageMeshes.length; i++) {
      const m = this.stageMeshes[i];
      if (!m.isDisposed()) out.push(m);
    }
    for (let i = 0; i < this.stagePropInsts.length; i++) {
      const inst = this.stagePropInsts[i];
      for (let r = 0; r < inst.rootNodes.length; r++) {
        const root = inst.rootNodes[r];
        if (root.isDisposed()) continue;
        const kids = root.getChildMeshes(false);
        for (let k = 0; k < kids.length; k++) {
          const km = kids[k];
          if (!km.isDisposed() && km.isEnabled(false) && km.isVisible) out.push(km);
        }
      }
    }
    const activeEntry = this.activePreviewKey ? this.previewCache.get(this.activePreviewKey) : undefined;
    if (activeEntry && !activeEntry.rootNode.isDisposed()) {
      for (let i = 0; i < activeEntry.meshes.length; i++) {
        const m = activeEntry.meshes[i];
        if (!m.isDisposed() && m.isEnabled(false) && m.isVisible) out.push(m);
      }
    }
    return out;
  }

  /** Pre-compiles Gunsmith stage & active preview shaders under GUNSMITH_LAYER_MASK with exact camera/light context so 1st Gunsmith open triggers 0 shader links. */
  public async precompileStageShadersAsync(): Promise<void> {
    this.ensureArmoryPropsLoaded();
    const prevCam = this.scene.activeCamera;
    const prevEnabled = this.stageRoot.isEnabled();
    this.scene.activeCamera = this.camera;
    this.stageRoot.setEnabled(true);
    try {
      const meshes = this.getStageAndPreviewMeshes();
      const seen = new Set<string>();
      const tasks: Array<Promise<void>> = [];
      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i];
        if (m.isDisposed() || m.getTotalVertices() <= 0) continue;
        if (m.layerMask !== GUNSMITH_LAYER_MASK) {
          m.layerMask = GUNSMITH_LAYER_MASK;
        }
        (m as unknown as { _resyncLightSources?: () => void })._resyncLightSources?.();
        const mat = m.material;
        if (!mat) continue;
        if ('maxSimultaneousLights' in mat && typeof (mat as PBRMaterial).maxSimultaneousLights === 'number') {
          (mat as PBRMaterial).maxSimultaneousLights = 4;
        }
        const useInstances = m instanceof Mesh && m.hasThinInstances;
        const hasUv = m.isVerticesDataPresent('uv') ? 1 : 0;
        const hasTan = m.isVerticesDataPresent('tangent') ? 1 : 0;
        const hasCol = m.isVerticesDataPresent('color') ? 1 : 0;
        const sig = `${mat.uniqueId}|${useInstances ? 1 : 0}|${hasUv}|${hasTan}|${hasCol}`;
        if (seen.has(sig)) continue;
        seen.add(sig);
        tasks.push(
          mat.forceCompilationAsync(m, { useInstances }).catch(() => {
            /* ignore optional shader precompile errors */
          }),
        );
      }
      if (tasks.length > 0) {
        await Promise.allSettled(tasks);
      }
    } finally {
      this.stageRoot.setEnabled(prevEnabled);
      this.scene.activeCamera = prevCam;
    }
  }

  public getPreviewMeshCount(): number {
    const activeEntry = this.activePreviewKey ? this.previewCache.get(this.activePreviewKey) : undefined;
    if (!activeEntry || activeEntry.rootNode.isDisposed()) return 0;
    let count = 0;
    for (let i = 0; i < activeEntry.meshes.length; i++) {
      if (!activeEntry.meshes[i].isDisposed()) count++;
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
      this.projWorld.set(absPos.x + ox, absPos.y + oy - this.weaponMount.position.y, absPos.z + oz);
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
    if (loadout.weaponId === 'awm_338' || loadout.weaponId === 'barrett_50') {
      this.targetDist = Math.max(this.targetDist, 1.44);
    }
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

  public focusSlot(slot: GunsmithFocusSlot, immediate = false): void {
    this.pulseTimer = immediate ? 0 : 0.35;
    const longSniperExtra =
      this.currentWeaponId === 'awm_338' || this.currentWeaponId === 'barrett_50' ? 0.24 : 0;
    if (slot === 'optic') {
      this.targetYaw = 0.16;
      this.targetPitch = 0.14;
      this.targetDist = 1.18 + longSniperExtra;
    } else if (slot === 'barrel') {
      this.targetYaw = 0.40;
      this.targetPitch = 0.09;
      this.targetDist = 1.24 + longSniperExtra;
    } else if (slot === 'grip') {
      this.targetYaw = -0.24;
      this.targetPitch = -0.04;
      this.targetDist = 1.22 + longSniperExtra;
    } else {
      this.targetYaw = 0.24;
      this.targetPitch = 0.11;
      this.targetDist = 1.28 + longSniperExtra;
    }
    if (immediate) {
      this.orbitYaw = this.targetYaw;
      this.orbitPitch = this.targetPitch;
      this.orbitDist = this.targetDist;
      this.updateCamera();
    }
  }

  private disposePreviewEntry(entry: GunsmithPreviewEntry): void {
    for (const m of entry.proceduralMeshes) {
      if (!m.isDisposed()) m.dispose(false, false);
    }
    entry.proceduralMeshes.length = 0;

    for (const inst of entry.insts) {
      inst.dispose();
    }
    entry.insts.length = 0;

    for (const mat of entry.ownedMaterials) {
      mat.dispose(false, false);
    }
    entry.ownedMaterials.length = 0;

    if (!entry.rootNode.isDisposed()) {
      entry.rootNode.dispose(false, false);
    }
    const nodeIdx = this.ownedNodes.indexOf(entry.rootNode);
    if (nodeIdx >= 0) {
      this.ownedNodes.splice(nodeIdx, 1);
    }
    entry.meshes.length = 0;
  }

  private clearAllPreviewCaches(): void {
    this.activeOpticSocket = null;
    this.activeMuzzleSocket = null;
    this.activeGripSocket = null;
    this.activePreviewKey = null;
    for (const entry of this.previewCache.values()) {
      this.disposePreviewEntry(entry);
    }
    this.previewCache.clear();
    for (const n of this.ownedNodes) {
      if (!n.isDisposed()) n.dispose(false, false);
    }
    this.ownedNodes.length = 0;
  }

  private getOrCreateCamoMaterial(camo: WeaponCamoSpec): PBRMaterial {
    const cached = this.camoMatCache.get(camo.id);
    if (cached) return cached;
    const isMatteBlack = camo.id === 'matte_black';
    const camoTex = this.getOrCreateCamoTexture(camo);
    const activeCamoMat = new PBRMaterial(`gs_active_camo_${camo.id}`, this.scene);
    activeCamoMat.albedoTexture = camoTex;
    activeCamoMat.albedoColor = new Color3(1, 1, 1);
    activeCamoMat.roughness = isMatteBlack ? 0.42 : camo.roughness;
    activeCamoMat.metallic = isMatteBlack ? 0.62 : camo.metallic;
    activeCamoMat.usePhysicalLightFalloff = false;
    activeCamoMat.environmentIntensity = !isMatteBlack && camo.metallic > 0.7 ? 0.92 : 0.88;
    activeCamoMat.directIntensity = isMatteBlack ? 1.08 : 1.05;
    this.camoMatCache.set(camo.id, activeCamoMat);
    return activeCamoMat;
  }

  public rebuildPreview(loadout: WeaponLoadout): void {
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

    const weaponRel = `weapons/${loadout.weaponId}.glb`;
    const hasWeaponGlb = Boolean(this.assetRegistry?.hasContainer(weaponRel));
    const hasOpticGlb = Boolean(
      !isMelee && optic.id !== 'iron' && optic.glbRel && this.assetRegistry?.hasContainer(optic.glbRel),
    );
    const key = `${loadout.weaponId}|${safeOpticId}|${safeBarrelId}|${safeGripId}|${hasWeaponGlb ? 1 : 0}|${hasOpticGlb ? 1 : 0}`;

    // Fast-path 1: identical geometry is already active — mutate finish in place (< 0.3 ms, 0 GLB clones, 0 shader links!)
    if (key === this.activePreviewKey) {
      const activeEntry = this.previewCache.get(key);
      if (activeEntry && !activeEntry.rootNode.isDisposed()) {
        this.currentWeaponId = loadout.weaponId;
        activeEntry.rootNode.setEnabled(true);
        if (activeEntry.appliedCamoId !== camo.id) {
          this.applyCamoToEntry(activeEntry, camo);
          this.pulseTimer = 0.22;
        }
        return;
      }
    }

    // Fast-path 2: LRU cache hit (< 0.5 ms, 0 GLB instantiations, 0 shader compiles)
    const cached = this.previewCache.get(key);
    if (cached && !cached.rootNode.isDisposed()) {
      if (this.activePreviewKey && this.activePreviewKey !== key) {
        const prev = this.previewCache.get(this.activePreviewKey);
        if (prev && !prev.rootNode.isDisposed()) {
          prev.rootNode.setEnabled(false);
        }
      }
      // Refresh LRU insertion order
      this.previewCache.delete(key);
      this.previewCache.set(key, cached);
      cached.rootNode.setEnabled(true);
      if (cached.appliedCamoId !== camo.id) {
        this.applyCamoToEntry(cached, camo);
      }
      this.activePreviewKey = key;
      this.currentWeaponId = cached.weaponId;
      this.activeOpticSocket = cached.opticSocket;
      this.activeMuzzleSocket = cached.muzzleSocket;
      this.activeGripSocket = cached.gripSocket;
      this.pulseTimer = 0.24;
      return;
    }

    // Disable previously active preview entry before building new cache entry
    if (this.activePreviewKey) {
      const prev = this.previewCache.get(this.activePreviewKey);
      if (prev && !prev.rootNode.isDisposed()) {
        prev.rootNode.setEnabled(false);
      }
    }

    this.currentWeaponId = loadout.weaponId;
    const camoTex = this.getOrCreateCamoTexture(camo);
    const activeCamoMat = this.getOrCreateCamoMaterial(camo);
    const neutralOrmTex = getNeutralOrmTexture(this.scene);
    const attMat = this.attMat;
    const polymerMat = this.polymerMat;
    const boreDarkMat = this.boreDarkMat;

    const entryRoot = new TransformNode(`gs_prev_${this.previewEntrySeq++}`, this.scene);
    entryRoot.parent = this.weaponMount;
    this.ownedNodes.push(entryRoot);

    const entryMeshes: AbstractMesh[] = [];
    const entryInsts: InstantiatedEntries[] = [];
    const entryProceduralMeshes: AbstractMesh[] = [];
    const entryCamoProceduralMeshes: AbstractMesh[] = [];
    const entryCamoTargets: GunsmithCamoMaterialTarget[] = [];
    const seenCamoMats = new Set<PBRMaterial>();
    const entryOwnedMaterials: Material[] = [];

    const inst =
      hasWeaponGlb && this.assetRegistry
        ? this.assetRegistry.instantiate(weaponRel, `gs_wep_${loadout.weaponId}`, true, true)
        : null;
    let opticSocket: TransformNode | null = null;
    let muzzleSocket: TransformNode | null = null;
    let gripSocket: TransformNode | null = null;

    // Batch procedural attachment primitives per (parent, material) to cut 4-8 draw calls on Gunsmith previews!
    const partBuckets = new Map<TransformNode, Map<Material, Mesh[]>>();
    const addPart = (mesh: Mesh, parent: TransformNode, mat: Material): void => {
      mesh.material = mat;
      mesh.layerMask = GUNSMITH_LAYER_MASK;
      mesh.isPickable = false;
      mesh.computeWorldMatrix(true);
      let matMap = partBuckets.get(parent);
      if (!matMap) {
        matMap = new Map<Material, Mesh[]>();
        partBuckets.set(parent, matMap);
      }
      let arr = matMap.get(mat);
      if (!arr) {
        arr = [];
        matMap.set(mat, arr);
      }
      arr.push(mesh);
    };

    if (inst && inst.rootNodes.length > 0) {
      entryInsts.push(inst);
      const glbRoot = inst.rootNodes[0] as TransformNode;
      glbRoot.parent = entryRoot;
      glbRoot.position.set(0, isMelee && spec.meleeKind === 'hatchet' ? -0.04 : 0, 0);
      glbRoot.rotation.set(0, Math.PI * 0.5, isMelee && spec.meleeKind === 'hatchet' ? -0.22 : 0);
      const fitScale = isMelee
        ? spec.meleeKind === 'hatchet'
          ? 1.42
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
        m.layerMask = GUNSMITH_LAYER_MASK;
        m.isPickable = false;
        if (m.material instanceof PBRMaterial) {
          if (!entryOwnedMaterials.includes(m.material)) {
            entryOwnedMaterials.push(m.material);
          }
          m.material.usePhysicalLightFalloff = false;
          if (m.material.sheen.isEnabled) m.material.sheen.isEnabled = false;
          if (m.material.anisotropy.isEnabled) m.material.anisotropy.isEnabled = false;
          const mLow = m.material.name.toLowerCase();
          const skipCamo = mLow.includes('chrome') || mLow.includes('glass') || mLow.includes('lens');
          if (m.material.twoSidedLighting) {
            m.material.twoSidedLighting = false;
          }
          const hasUv = m.isVerticesDataPresent('uv');
          if (!skipCamo) {
            if (!seenCamoMats.has(m.material)) {
              seenCamoMats.add(m.material);
              entryCamoTargets.push({
                mat: m.material,
                origAlbedoTex: m.material.albedoTexture,
                origAlbedoColor: m.material.albedoColor ? m.material.albedoColor.clone() : new Color3(1, 1, 1),
                origMetallicTex: m.material.metallicTexture,
                origRoughness: m.material.roughness,
                origMetallic: m.material.metallic,
                origUseRoughAlpha: m.material.useRoughnessFromMetallicTextureAlpha,
                origUseRoughGreen: m.material.useRoughnessFromMetallicTextureGreen,
                origUseMetalBlue: m.material.useMetallnessFromMetallicTextureBlue,
                origUseAoRed: m.material.useAmbientOcclusionFromMetallicTextureRed,
                isMelee,
                hasUv,
              });
            }
            if (isMatteBlack) {
              // FACTORY SPEC: preserve each edited GLB's real 1024px Sketchfab / 3-zone Blender PBR textures!
              m.material.environmentIntensity = isMelee ? 0.95 : 0.84;
              m.material.directIntensity = isMelee ? 1.12 : 1.04;
              if (!m.material.albedoTexture && hasUv) {
                m.material.albedoTexture = camoTex;
                m.material.albedoColor = new Color3(1, 1, 1);
                m.material.roughness = 0.52;
                m.material.metallic = 0.56;
              }
            } else {
              if (hasUv) {
                m.material.albedoTexture = camoTex;
                m.material.albedoColor = new Color3(1, 1, 1);
                m.material.metallicTexture = neutralOrmTex;
                m.material.useRoughnessFromMetallicTextureAlpha = false;
                m.material.useRoughnessFromMetallicTextureGreen = true;
                m.material.useMetallnessFromMetallicTextureBlue = true;
                m.material.useAmbientOcclusionFromMetallicTextureRed = false;
              } else {
                m.material.albedoColor = new Color3(camo.baseRgb[0], camo.baseRgb[1], camo.baseRgb[2]);
              }
              m.material.roughness = camo.roughness;
              m.material.metallic = camo.metallic;
              m.material.environmentIntensity = camo.metallic > 0.7 ? 0.92 : 0.88;
              m.material.directIntensity = 1.05;
            }
          }
        }
        if (m.isEnabled(false) && m.isVisible && m.getTotalVertices() > 0) {
          entryMeshes.push(m);
        }
      }
      for (const n of glbRoot.getChildTransformNodes(false)) {
        const lower = n.name.toLowerCase();
        if (lower.includes('optic_rail_socket')) opticSocket = n;
        else if (lower.includes('muzzle_socket')) muzzleSocket = n;
        else if (lower.includes('underbarrel_socket')) gripSocket = n;
      }

      if (!isMelee && muzzleSocket) {
        const mOff = getMuzzleMountOffset(loadout.weaponId);
        muzzleSocket.position.y += mOff.y;
        muzzleSocket.position.z += mOff.z;
      }
      if (!isMelee && opticSocket) {
        const oOff = getOpticMountOffset(loadout.weaponId);
        opticSocket.position.y += oOff.y;
        opticSocket.position.z += oOff.z;
      }

      if (loadout.weaponId === 'm4_cqb') {
        const lowerCore = MeshBuilder.CreateBox('gs_m4_lower_core', { width: 0.026, height: 0.032, depth: 0.088 }, this.scene);
        lowerCore.position.set(0, -0.011, -0.018);
        addPart(lowerCore, glbRoot, activeCamoMat);
      }
    } else {
      const body = MeshBuilder.CreateBox('gs_fallback_body', { width: 0.06, height: 0.11, depth: spec.modelDimensions.receiverLen }, this.scene);
      body.parent = entryRoot;
      body.rotation.y = Math.PI * 0.5;
      body.material = activeCamoMat;
      body.layerMask = GUNSMITH_LAYER_MASK;
      body.isPickable = false;
      entryProceduralMeshes.push(body);
      entryMeshes.push(body);
    }

    if (!isMelee && opticSocket && optic.id !== 'iron') {
      const opticGlbInst =
        hasOpticGlb && optic.glbRel && this.assetRegistry
          ? this.assetRegistry.instantiate(optic.glbRel, `gs_opt_${optic.id}`, false, true)
          : null;

      if (opticGlbInst && opticGlbInst.rootNodes.length > 0) {
        entryInsts.push(opticGlbInst);
        const optRoot = opticGlbInst.rootNodes[0] as TransformNode;
        optRoot.parent = opticSocket;
        const optScale = optic.glbScale ?? 1.0;
        // Seat 1mm firmly onto rail top so there is ZERO floating seam under high-zoom grid inspection!
        optRoot.position.set(0, -0.001, 0);
        optRoot.rotationQuaternion = null;
        optRoot.rotation.set(0, 0, 0);
        optRoot.scaling.set(optScale, optScale, optScale);
        for (const om of optRoot.getChildMeshes(false)) {
          om.layerMask = GUNSMITH_LAYER_MASK;
          om.isPickable = false;
          om.checkCollisions = false;
          if (om.material instanceof PBRMaterial) {
            om.material.usePhysicalLightFalloff = false;
            if (om.material.sheen.isEnabled) om.material.sheen.isEnabled = false;
            if (om.material.anisotropy.isEnabled) om.material.anisotropy.isEnabled = false;
            om.material.environmentIntensity = 0.78;
            om.material.directIntensity = 1.08;
          }
          if (om.isEnabled(false) && om.isVisible && om.getTotalVertices() > 0) {
            entryMeshes.push(om);
          }
        }
      } else {
        const isSniperScope = optic.id === 'sniper_4_10x';
        const isLpvo = optic.id === 'lpvo_1_6x';
        const clampLen = isSniperScope ? 0.105 : isLpvo ? 0.088 : 0.048;
        const riser = MeshBuilder.CreateBox('gs_optic_riser', { width: 0.022, height: 0.008, depth: clampLen }, this.scene);
        riser.position.set(0, 0.004, -0.004);
        addPart(riser, opticSocket, polymerMat);
        const body = MeshBuilder.CreateCylinder('gs_optic_fb', { diameter: 0.032, height: clampLen * 1.4, tessellation: 18 }, this.scene);
        body.rotation.x = Math.PI * 0.5;
        body.position.set(0, 0.028, -0.004);
        addPart(body, opticSocket, attMat);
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
        const peqOff = getSidePeqMountOffset(loadout.weaponId);
        const peq = MeshBuilder.CreateBox('gs_side_peq', { width: 0.016, height: 0.020, depth: 0.064 }, this.scene);
        peq.position.set(peqOff.x, peqOff.y, peqOff.z);
        addPart(peq, gripSocket, polymerMat);
        const peqCap = MeshBuilder.CreateCylinder('gs_side_peq_lens', { diameter: 0.008, height: 0.006, tessellation: 12 }, this.scene);
        peqCap.rotation.x = Math.PI * 0.5;
        peqCap.position.set(peqOff.x, peqOff.y + 0.002, peqOff.z - 0.033);
        addPart(peqCap, gripSocket, attMat);
      } else if (safeGripId === 'angled_grip') {
        const agGlbInst =
          this.assetRegistry?.hasContainer('optics/grip_angled.glb')
            ? this.assetRegistry.instantiate('optics/grip_angled.glb', 'gs_afg2_grip', false, true)
            : null;
        if (agGlbInst && agGlbInst.rootNodes.length > 0) {
          entryInsts.push(agGlbInst);
          const agRoot = agGlbInst.rootNodes[0] as TransformNode;
          agRoot.parent = gripSocket;
          // Seat AFG-2 Picatinny rail flush underneath each rifle's handguard with zero forward overhang or air gap
          const afgOff = getAfg2MountOffset(loadout.weaponId);
          agRoot.position.set(0, afgOff.y, afgOff.z);
          agRoot.rotationQuaternion = null;
          agRoot.rotation.set(0, 0, 0);
          agRoot.scaling.set(1, 1, 1);
          for (const gm of agRoot.getChildMeshes(false)) {
            gm.layerMask = GUNSMITH_LAYER_MASK;
            gm.isPickable = false;
            gm.checkCollisions = false;
            if (gm.material instanceof PBRMaterial) {
              gm.material.usePhysicalLightFalloff = false;
              if (gm.material.sheen.isEnabled) gm.material.sheen.isEnabled = false;
              if (gm.material.anisotropy.isEnabled) gm.material.anisotropy.isEnabled = false;
              gm.material.environmentIntensity = 0.78;
              gm.material.directIntensity = 1.12;
            }
            if (gm.isEnabled(false) && gm.isVisible && gm.getTotalVertices() > 0) {
              entryMeshes.push(gm);
            }
          }
        } else {
          const vgOff = getVerticalGripMountOffset(loadout.weaponId);
          const angled = MeshBuilder.CreateBox('gs_agrip_body', { width: 0.022, height: 0.018, depth: 0.092 }, this.scene);
          angled.rotation.x = 0.24;
          angled.position.set(0, vgOff.y - 0.010, vgOff.z);
          addPart(angled, gripSocket, polymerMat);
        }
      } else if (safeGripId === 'vertical_grip') {
        // Unified vertical grip geometry: rail clamp top sits +2mm into lower handguard rail (ZERO air gap!)
        const vgOff = getVerticalGripMountOffset(loadout.weaponId);
        const railY = vgOff.y;
        const railZ = vgOff.z;
        const clamp = MeshBuilder.CreateBox('gs_grip_clamp', { width: 0.022, height: 0.012, depth: 0.044 }, this.scene);
        clamp.position.set(0, railY - 0.004, railZ);
        addPart(clamp, gripSocket, attMat);
        const bolt = MeshBuilder.CreateCylinder('gs_grip_bolt', { diameter: 0.006, height: 0.026, tessellation: 10 }, this.scene);
        bolt.rotation.z = Math.PI * 0.5;
        bolt.position.set(0, railY - 0.004, railZ);
        addPart(bolt, gripSocket, polymerMat);

        const shaft = MeshBuilder.CreateCylinder('gs_vgrip_shaft', { diameterTop: 0.022, diameterBottom: 0.019, height: 0.064, tessellation: 16 }, this.scene);
        shaft.position.set(0, railY - 0.040, railZ);
        addPart(shaft, gripSocket, polymerMat);
        // Tactile grip ribs + knurled bottom cap
        for (const ry of [-0.024, -0.039, -0.054]) {
          const rib = MeshBuilder.CreateCylinder(`gs_vgrip_rib_${ry}`, { diameter: 0.0232, height: 0.004, tessellation: 16 }, this.scene);
          rib.position.set(0, railY + ry, railZ);
          addPart(rib, gripSocket, attMat);
        }
        const cap = MeshBuilder.CreateCylinder('gs_vgrip_cap', { diameterTop: 0.020, diameterBottom: 0.017, height: 0.008, tessellation: 16 }, this.scene);
        cap.position.set(0, railY - 0.074, railZ);
        addPart(cap, gripSocket, attMat);
      }
    }

    // Flush merged procedural attachment meshes per (parent, material)
    let attBatchIdx = 0;
    for (const [parent, matMap] of partBuckets.entries()) {
      for (const [mat, list] of matMap.entries()) {
        if (list.length === 1) {
          const single = list[0];
          single.parent = parent;
          single.material = mat;
          single.layerMask = GUNSMITH_LAYER_MASK;
          single.isPickable = false;
          entryProceduralMeshes.push(single);
          entryMeshes.push(single);
          if (mat === activeCamoMat) entryCamoProceduralMeshes.push(single);
        } else if (list.length > 1) {
          for (let i = 0; i < list.length; i++) list[i].computeWorldMatrix(true);
          const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
          if (merged) {
            merged.name = `gs_att_batch_${attBatchIdx++}`;
            merged.parent = parent;
            merged.material = mat;
            merged.layerMask = GUNSMITH_LAYER_MASK;
            merged.isPickable = false;
            entryProceduralMeshes.push(merged);
            entryMeshes.push(merged);
            if (mat === activeCamoMat) entryCamoProceduralMeshes.push(merged);
          }
        }
      }
    }

    const entry: GunsmithPreviewEntry = {
      key,
      weaponId: loadout.weaponId,
      appliedCamoId: camo.id,
      rootNode: entryRoot,
      meshes: entryMeshes,
      insts: entryInsts,
      proceduralMeshes: entryProceduralMeshes,
      camoProceduralMeshes: entryCamoProceduralMeshes,
      camoTargets: entryCamoTargets,
      ownedMaterials: entryOwnedMaterials,
      opticSocket,
      muzzleSocket,
      gripSocket,
    };
    entryRoot.setEnabled(true);
    this.previewCache.set(key, entry);
    this.activePreviewKey = key;
    this.activeOpticSocket = opticSocket;
    this.activeMuzzleSocket = muzzleSocket;
    this.activeGripSocket = gripSocket;

    // LRU eviction: keep cache bounded to MAX_PREVIEW_CACHE_ENTRIES (16), never evicting the active entry
    while (this.previewCache.size > MAX_PREVIEW_CACHE_ENTRIES) {
      let evicted = false;
      for (const [oldKey, oldEntry] of this.previewCache.entries()) {
        if (oldKey === key) continue;
        this.previewCache.delete(oldKey);
        this.disposePreviewEntry(oldEntry);
        evicted = true;
        break;
      }
      if (!evicted) break;
    }

    this.pulseTimer = 0.28;
  }

  /** Mutates finish textures & roughness/metallic in place (< 0.3 ms, 0 GLB clones, 0 shader links!). */
  private applyCamoToEntry(entry: GunsmithPreviewEntry, camo: WeaponCamoSpec): void {
    const isMatteBlack = camo.id === 'matte_black';
    const camoTex = this.getOrCreateCamoTexture(camo);
    const activeCamoMat = this.getOrCreateCamoMaterial(camo);
    const neutralOrmTex = getNeutralOrmTexture(this.scene);

    for (let i = 0; i < entry.camoTargets.length; i++) {
      const t = entry.camoTargets[i];
      const mat = t.mat;
      if (isMatteBlack) {
        mat.albedoTexture = t.origAlbedoTex ?? (t.hasUv ? camoTex : null);
        mat.albedoColor = t.origAlbedoTex || !t.hasUv ? t.origAlbedoColor.clone() : new Color3(1, 1, 1);
        mat.metallicTexture = t.origMetallicTex;
        mat.useRoughnessFromMetallicTextureAlpha = t.origUseRoughAlpha;
        mat.useRoughnessFromMetallicTextureGreen = t.origUseRoughGreen;
        mat.useMetallnessFromMetallicTextureBlue = t.origUseMetalBlue;
        mat.useAmbientOcclusionFromMetallicTextureRed = t.origUseAoRed;
        mat.roughness = t.origAlbedoTex ? t.origRoughness : 0.52;
        mat.metallic = t.origAlbedoTex ? t.origMetallic : 0.56;
        mat.environmentIntensity = t.isMelee ? 0.95 : 0.84;
        mat.directIntensity = t.isMelee ? 1.12 : 1.04;
      } else {
        if (t.hasUv) {
          mat.albedoTexture = camoTex;
          mat.albedoColor = new Color3(1, 1, 1);
          mat.metallicTexture = neutralOrmTex;
          mat.useRoughnessFromMetallicTextureAlpha = false;
          mat.useRoughnessFromMetallicTextureGreen = true;
          mat.useMetallnessFromMetallicTextureBlue = true;
          mat.useAmbientOcclusionFromMetallicTextureRed = false;
        } else {
          mat.albedoColor = new Color3(camo.baseRgb[0], camo.baseRgb[1], camo.baseRgb[2]);
        }
        mat.roughness = camo.roughness;
        mat.metallic = camo.metallic;
        mat.environmentIntensity = camo.metallic > 0.7 ? 0.92 : 0.88;
        mat.directIntensity = 1.05;
      }
    }
    for (let i = 0; i < entry.camoProceduralMeshes.length; i++) {
      const pm = entry.camoProceduralMeshes[i];
      if (!pm.isDisposed()) {
        pm.material = activeCamoMat;
      }
    }
    entry.appliedCamoId = camo.id;
  }

  private getOrCreateCamoTexture(camo: WeaponCamoSpec): DynamicTexture {
    const cached = this.camoTexCache.get(camo.id);
    if (cached) return cached;
    const tex = new DynamicTexture(`gs_camo_${camo.id}`, { width: 128, height: 128 }, this.scene, true);
    tex.gammaSpace = false;
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.save();
    ctx.scale(0.5, 0.5);
    const toLinearCss = (rgb: [number, number, number]): string =>
      `rgb(${Math.round(Math.pow(rgb[0], 2.2) * 255)}, ${Math.round(Math.pow(rgb[1], 2.2) * 255)}, ${Math.round(Math.pow(rgb[2], 2.2) * 255)})`;
    ctx.fillStyle = toLinearCss(camo.baseRgb);
    ctx.fillRect(0, 0, 256, 256);
    const acc = toLinearCss(camo.accentRgb);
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
    ctx.restore();
    tex.update(false);
    this.camoTexCache.set(camo.id, tex);
    return tex;
  }

  public setInspectionCamera(yaw: number, pitch: number, dist: number, lockSpin = true): void {
    this.spinLocked = lockSpin;
    this.orbitYaw = yaw;
    this.targetYaw = yaw;
    this.orbitPitch = pitch;
    this.targetPitch = pitch;
    this.orbitDist = dist;
    this.targetDist = dist;
    this.pulseTimer = 0;
    this.weaponMount.scaling.set(1, 1, 1);
    this.weaponMount.position.y = 0;
    this.updateCamera();
  }

  public update(dt: number): void {
    if (!this.active) return;
    if (!this.dragging && !this.spinLocked) {
      this.targetYaw += dt * 0.12;
    }
    const k = Math.min(1, dt * 8.5);
    this.orbitYaw += (this.targetYaw - this.orbitYaw) * k;
    this.orbitPitch += (this.targetPitch - this.orbitPitch) * k;
    this.orbitDist += (this.targetDist - this.orbitDist) * k;

    if (this.pulseTimer > 0 && !this.spinLocked) {
      this.pulseTimer = Math.max(0, this.pulseTimer - dt);
      const bump = 1 + Math.sin((this.pulseTimer / 0.35) * Math.PI) * 0.04;
      this.weaponMount.scaling.set(bump, bump, bump);
    } else {
      this.weaponMount.scaling.set(1, 1, 1);
    }
    this.weaponMount.position.y = this.spinLocked ? 0 : Math.sin(performance.now() * 0.0018) * 0.006;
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
    this.clearAllPreviewCaches();
    for (const mat of this.camoMatCache.values()) {
      mat.dispose(false, false);
    }
    this.camoMatCache.clear();
    for (const tex of this.camoTexCache.values()) {
      tex.dispose();
    }
    this.camoTexCache.clear();
    for (const entry of this.stageLights) {
      entry.light.dispose();
    }
    this.stageLights.length = 0;
    for (const inst of this.stagePropInsts) inst.dispose();
    this.stagePropInsts.length = 0;
    this.placedStagePropKeys.clear();
    for (const m of this.stageMeshes) if (!m.isDisposed()) m.dispose(false, true);
    this.stageMeshes.length = 0;
    for (const mat of this.stageMaterials) mat.dispose(false, false);
    this.stageMaterials.length = 0;
    for (const tex of this.stageTextures) tex.dispose();
    this.stageTextures.length = 0;
    this.weaponMount.dispose();
    this.turntable.dispose();
    this.stageRoot.dispose();
    this.camera.dispose();
  }
}
