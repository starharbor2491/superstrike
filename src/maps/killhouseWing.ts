import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import type { InteriorLightSpec, TacticalLightingRig } from '../engine/lighting';
import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { createContactAoQuad } from '../engine/contactShadow';
import { CollisionLayer } from '../engine/physics';
import type { VaultZone } from '../player/fpsController';
import { DestructionDebrisPool } from '../destruction/debrisPool';
import { SoftWallPanel } from '../destruction/softWall';
import { CeilingHatch, VerticalFloorPanel } from '../destruction/verticalFloor';
import { DoorBarricade } from '../destruction/barricade';
import type { DestructibleConcreteVolume } from '../destruction/destructibleConcrete';
import {
  DynamicClutterProp,
  ShatterableGlassPane,
  ShootableCctvProp,
  ShootableLightFixture,
} from '../destruction/worldPhysics';
import type { SurfaceMaterialId } from '../destruction/materials';
import type { BombSiteZone } from '../intel/droneAndCameras';
import type { PortalAcousticGraph } from '../audio/portalAudio';
import { applyWorldBoxUvs } from './mapBuilderKit';

export interface KillhouseWing {
  debris: DestructionDebrisPool;
  softWalls: SoftWallPanel[];
  concreteVolumes?: DestructibleConcreteVolume[];
  verticalFloors: VerticalFloorPanel[];
  ceilingHatches: CeilingHatch[];
  barricades: DoorBarricade[];
  glassPanes: ShatterableGlassPane[];
  clutterProps: DynamicClutterProp[];
  shootableLights: ShootableLightFixture[];
  cctvProps: ShootableCctvProp[];
  bombSites: BombSiteZone[];
  lightSpecs: InteriorLightSpec[];
  shadowCasters: AbstractMesh[];
  /** Call once lightingRig is created to bind shootable fixtures to real ClusteredLightContainer lights. */
  bindShootableLights: (lightingRig: TacticalLightingRig) => void;
  /** Returns active vault zones produced by partially breached barricades. */
  getDynamicVaultZones: () => VaultZone[];
  /** Syncs destructible wall/barricade/hatch/glass openness into the live PortalAcousticGraph. */
  syncAcousticPortals: (graph: PortalAcousticGraph) => void;
  /** Shows or hides the physical planted Defuser briefcase on the floor. */
  setPlantedDefuserVisual: (pos: Vector3 | null) => void;
  /** Restores all soft walls, barricades, floors, hatches, glass, clutter, lights, CCTVs, and debris for a new round. */
  resetForNewRound: () => void;
  onVaultZonesChanged?: () => void;
  update: (dt: number, cameraPos?: Vector3, hideForLobbyVista?: boolean) => void;
  dispose: () => void;
}

/**
 * Builds the M2/M3 2-Story CQB Destruction Killhouse Wing in the open East-North bay
 * (`X = [4.88..13.72], Z = [-17.88..-30.12]`), preserving 100% of M1 Firing Range lanes.
 * All static walls/slabs are batched into 1 draw call per material to keep total draw calls <= 220.
 */
export function buildKillhouseWing(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
): KillhouseWing {
  const debris = new DestructionDebrisPool(scene);
  const aggregates: PhysicsAggregate[] = [];
  const disposableMeshes: AbstractMesh[] = [];
  const disposableMats: Array<PBRMaterial | StandardMaterial> = [];
  const shadowCasters: AbstractMesh[] = [];
  const visualBuckets = new Map<PBRMaterial | StandardMaterial, Mesh[]>();

  const khConcTex = createKillhouseSurfaceTexture(scene, 'kh_conc_tex', '#5a6069', '#383d45', 'concrete');
  const khPlasterTex = createKillhouseSurfaceTexture(scene, 'kh_plaster_tex', '#7f7a70', '#5a554c', 'plaster');
  const khSlabTex = createKillhouseSurfaceTexture(scene, 'kh_slab_tex', '#454a52', '#2b2f36', 'concrete');

  const concreteMat = makePbr(scene, 'kh_concrete_mat', [0.92, 0.93, 0.95], 0.85, 0.04);
  concreteMat.albedoTexture = khConcTex;
  const darkTrimMat = makePbr(scene, 'kh_dark_steel_mat', [0.19, 0.21, 0.25], 0.46, 0.62);
  const interiorWarmMat = makePbr(scene, 'kh_interior_plaster', [0.92, 0.90, 0.86], 0.84, 0.03);
  interiorWarmMat.albedoTexture = khPlasterTex;
  const slabMat = makePbr(scene, 'kh_2f_slab_mat', [0.90, 0.92, 0.95], 0.78, 0.08);
  slabMat.albedoTexture = khSlabTex;
  const deskWoodMat = makePbr(scene, 'kh_desk_wood_mat', [0.46, 0.34, 0.22], 0.72, 0.06);
  const accentAmberMat = makePbr(scene, 'kh_amber_mat', [0.64, 0.48, 0.18], 0.66, 0.18);
  disposableMats.push(concreteMat, darkTrimMat, interiorWarmMat, slabMat, deskWoodMat, accentAmberMat);

  /**
   * Adds a static box defined by exact axis-aligned bounds `[x0..x1, y0..y1, z0..z1]`.
   * Visuals are batched per material (zero draw-call bloat) while Havok gets exact static box colliders.
   */
  const addWallBounds = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial | StandardMaterial,
    surfaceMaterial: SurfaceMaterialId = 'concrete',
  ): void => {
    const w = Math.abs(x1 - x0);
    const h = Math.abs(y1 - y0);
    const d = Math.abs(z1 - z0);
    if (w < 1e-4 || h < 1e-4 || d < 1e-4) return;
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    const cz = (z0 + z1) * 0.5;

    // Visual mesh added to material merge bucket with seamless world-space triplanar UVs!
    const vis = MeshBuilder.CreateBox(`${name}_vis`, { width: w, height: h, depth: d }, scene);
    vis.position.set(cx, cy, cz);
    applyWorldBoxUvs(vis, cx, cy, cz, 2.2);
    vis.material = mat;
    let bucket = visualBuckets.get(mat);
    if (!bucket) {
      bucket = [];
      visualBuckets.set(mat, bucket);
    }
    bucket.push(vis);

    // Lightweight invisible Havok physics + raycast collider (0 draw calls!)
    const col = MeshBuilder.CreateBox(`${name}_col`, { width: w, height: h, depth: d }, scene);
    col.position.set(cx, cy, cz);
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.8 }, scene);
    aggregates.push(agg);
    disposableMeshes.push(col);
  };

  const addDecoBounds = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial | StandardMaterial,
  ): void => {
    const w = Math.abs(x1 - x0);
    const h = Math.abs(y1 - y0);
    const d = Math.abs(z1 - z0);
    if (w < 1e-4 || h < 1e-4 || d < 1e-4) return;
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    const vis = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    vis.position.set(cx, cy, cz);
    applyWorldBoxUvs(vis, cx, cy, cz, 2.2);
    vis.material = mat;
    let bucket = visualBuckets.get(mat);
    if (!bucket) {
      bucket = [];
      visualBuckets.set(mat, bucket);
    }
    bucket.push(vis);
  };

  const officeInteriorMeshes: Mesh[] = [];
  const officeBuckets = new Map<PBRMaterial | StandardMaterial, Mesh[]>();

  const addOfficeWallBounds = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial | StandardMaterial,
    surfaceMaterial: SurfaceMaterialId = 'concrete',
  ): void => {
    const w = Math.abs(x1 - x0);
    const h = Math.abs(y1 - y0);
    const d = Math.abs(z1 - z0);
    if (w < 1e-4 || h < 1e-4 || d < 1e-4) return;
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    const cz = (z0 + z1) * 0.5;

    const vis = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    vis.position.set(cx, cy, cz);
    vis.material = mat;
    let bucket = officeBuckets.get(mat);
    if (!bucket) {
      bucket = [];
      officeBuckets.set(mat, bucket);
    }
    bucket.push(vis);

    const col = MeshBuilder.CreateBox(`${name}_col`, { width: w, height: h, depth: d }, scene);
    col.position.set(cx, cy, cz);
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true, surfaceMaterial };
    col.computeWorldMatrix(true);
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.9 }, scene);
    agg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    aggregates.push(agg);
    disposableMeshes.push(col);
  };

  const addOfficeDecoBounds = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial | StandardMaterial,
  ): void => {
    const w = Math.abs(x1 - x0);
    const h = Math.abs(y1 - y0);
    const d = Math.abs(z1 - z0);
    if (w < 1e-4 || h < 1e-4 || d < 1e-4) return;
    const vis = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    vis.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
    vis.material = mat;
    let bucket = officeBuckets.get(mat);
    if (!bucket) {
      bucket = [];
      officeBuckets.set(mat, bucket);
    }
    bucket.push(vis);
  };

  // =========================================================================
  // 1. EXTERIOR SHELL (X [4.88..13.72], Z [-17.88..-30.12], 1F H=2.91, 2F Y=3.15)
  // =========================================================================
  // West Facade (X [4.88..5.12]) with recessed concrete opening Z [-21.68..-20.32], Y [0..2.21]
  // + Floor-level Recon Drone Vent at Z [-19.45..-18.85], Y [0.0..0.34] (0.60m x 0.34m opening!)
  addWallBounds('kh_west_south_s', 4.88, 0.0, -18.85, 5.12, 2.91, -17.88, concreteMat);
  addWallBounds('kh_west_south_vent_lintel', 4.88, 0.34, -19.45, 5.12, 2.91, -18.85, concreteMat);
  addWallBounds('kh_west_south_n', 4.88, 0.0, -20.32, 5.12, 2.91, -19.45, concreteMat);
  addDecoBounds('kh_vent_w_frame_top', 4.86, 0.34, -19.48, 5.14, 0.39, -18.82, darkTrimMat);
  addWallBounds('kh_west_door_lintel', 4.88, 2.21, -21.68, 5.12, 2.91, -20.32, concreteMat);
  addWallBounds('kh_west_north', 4.88, 0.0, -30.12, 5.12, 2.91, -21.68, concreteMat);
  // West 2F slab fascia + low 2F safety parapet (protrudes cleanly with 0 overlap)
  addWallBounds('kh_west_fascia', 4.88, 2.91, -30.12, 5.12, 4.25, -17.88, slabMat);
  addDecoBounds('kh_west_parapet_cap', 4.84, 4.25, -30.14, 5.16, 4.33, -17.86, accentAmberMat);
  // Crisp steel doorway casing around barricade_entry (exact non-coplanar fit inside recessed opening)
  addDecoBounds('kh_door_jamb_s', 4.85, 0.0, -20.38, 5.15, 2.21, -20.32, darkTrimMat);
  addDecoBounds('kh_door_jamb_n', 4.85, 0.0, -21.68, 5.15, 2.21, -21.62, darkTrimMat);
  addDecoBounds('kh_door_header', 4.85, 2.15, -21.68, 5.15, 2.21, -20.32, darkTrimMat);

  // South Facade (Z [-17.88..-18.12], strictly inside X [5.12..13.48])
  // + Floor-level Recon Drone Vent into Bomb Site A at X [9.50..10.10], Y [0.0..0.34]
  addWallBounds('kh_south_1f_w', 5.12, 0.0, -18.12, 6.00, 2.91, -17.88, concreteMat);
  addWallBounds('kh_south_1f_arch_top', 6.00, 2.35, -18.12, 8.00, 2.91, -17.88, concreteMat);
  addWallBounds('kh_south_1f_e_w', 8.00, 0.0, -18.12, 9.50, 2.91, -17.88, concreteMat);
  addWallBounds('kh_south_1f_e_vent_lintel', 9.50, 0.34, -18.12, 10.10, 2.91, -17.88, concreteMat);
  addWallBounds('kh_south_1f_e_e', 10.10, 0.0, -18.12, 13.48, 2.91, -17.88, concreteMat);
  addDecoBounds('kh_vent_s_frame_top', 9.47, 0.34, -18.14, 10.13, 0.39, -17.86, darkTrimMat);
  addWallBounds('kh_south_2f_rail_w', 5.12, 2.91, -18.12, 10.60, 4.25, -17.88, slabMat);
  addWallBounds('kh_south_2f_rail_e', 12.80, 2.91, -18.12, 13.48, 4.25, -17.88, slabMat);
  addWallBounds('kh_south_2f_ramp_sill', 10.60, 2.91, -18.12, 12.80, 3.15, -17.88, slabMat);

  const bombCoreMat = makePbr(scene, 'kh_bomb_canister_mat', [1.0, 1.0, 1.0], 0.42, 0.28);
  bombCoreMat.albedoTexture = createBombCanisterTexture(scene);
  disposableMats.push(bombCoreMat);

  const buildBombCanister = (
    prefix: string,
    cx: number,
    floorY: number,
    cz: number,
    isOffice: boolean,
  ): void => {
    const wallFn = isOffice ? addOfficeWallBounds : addWallBounds;
    const decoFn = isOffice ? addOfficeDecoBounds : addDecoBounds;
    const bucketMap = isOffice ? officeBuckets : visualBuckets;
    const pushBucket = (mat: PBRMaterial | StandardMaterial, mesh: Mesh) => {
      mesh.material = mat;
      let b = bucketMap.get(mat);
      if (!b) {
        b = [];
        bucketMap.set(mat, b);
      }
      b.push(mesh);
    };

    // Base plinth + top steel frame plate + 4 steel corner protective roll-cage posts
    wallFn(`${prefix}_base`, cx - 0.40, floorY, cz - 0.38, cx + 0.40, floorY + 0.12, cz + 0.38, darkTrimMat, 'thin_metal');
    decoFn(`${prefix}_cap`, cx - 0.38, floorY + 0.96, cz - 0.36, cx + 0.38, floorY + 1.06, cz + 0.36, darkTrimMat);
    decoFn(`${prefix}_strut_1`, cx - 0.37, floorY + 0.12, cz - 0.35, cx - 0.31, floorY + 0.96, cz - 0.29, darkTrimMat);
    decoFn(`${prefix}_strut_2`, cx + 0.31, floorY + 0.12, cz - 0.35, cx + 0.37, floorY + 0.96, cz - 0.29, darkTrimMat);
    decoFn(`${prefix}_strut_3`, cx - 0.37, floorY + 0.12, cz + 0.29, cx - 0.31, floorY + 0.96, cz + 0.35, darkTrimMat);
    decoFn(`${prefix}_strut_4`, cx + 0.31, floorY + 0.12, cz + 0.29, cx + 0.37, floorY + 0.96, cz + 0.35, darkTrimMat);

    // 12-sided pressurized industrial chemical cylinder (360-deg upright UVs — zero sideways side-face rotation!)
    const cyl = MeshBuilder.CreateCylinder(
      `${prefix}_core_cyl`,
      { diameter: 0.58, height: 0.84, tessellation: 12 },
      scene,
    );
    cyl.position.set(cx, floorY + 0.54, cz);
    cyl.rotation.y = Math.PI * 0.25;
    pushBucket(bombCoreMat, cyl);

    // Top pressure manifold neck + flanged shutoff valve handwheel (replaces plain yellow block!)
    const neck = MeshBuilder.CreateCylinder(
      `${prefix}_valve_neck`,
      { diameter: 0.16, height: 0.14, tessellation: 10 },
      scene,
    );
    neck.position.set(cx, floorY + 1.13, cz);
    pushBucket(darkTrimMat, neck);

    const wheel = MeshBuilder.CreateTorus(
      `${prefix}_valve_wheel`,
      { diameter: 0.26, thickness: 0.036, tessellation: 14 },
      scene,
    );
    wheel.position.set(cx, floorY + 1.21, cz);
    pushBucket(accentAmberMat, wheel);

    const spoke1 = MeshBuilder.CreateBox(`${prefix}_spoke_1`, { width: 0.24, height: 0.022, depth: 0.024 }, scene);
    spoke1.position.set(cx, floorY + 1.21, cz);
    pushBucket(darkTrimMat, spoke1);

    const spoke2 = MeshBuilder.CreateBox(`${prefix}_spoke_2`, { width: 0.024, height: 0.022, depth: 0.24 }, scene);
    spoke2.position.set(cx, floorY + 1.21, cz);
    pushBucket(darkTrimMat, spoke2);
  };

  // Bomb Site A Chemical Canister Objective (X=11.80, Z=-22.80)
  buildBombCanister('bomb_a', 11.80, 0.0, -22.80, false);

  // Bomb Site B Chemical Canister Objective inside Darkroom Office (X=10.05, Z=-28.15 — sun-excluded office batch!)
  buildBombCanister('bomb_b', 10.05, 0.008, -28.15, true);

  // North & East Walls: split Room B North Darkroom Office (1F, X>=8.92, Z<=-25.52) into sun-excluded interior batch
  // so shooting out the interior office light plunges the enclosed darkroom into dramatic localized darkness!
  addWallBounds('kh_north_wall_west_1f', 5.12, 0.0, -30.12, 8.92, 2.91, -29.88, interiorWarmMat);
  addOfficeWallBounds('kh_office_north_1f', 8.92, 0.0, -30.12, 13.72, 2.91, -29.88, interiorWarmMat);
  addWallBounds('kh_north_wall_2f', 5.12, 2.91, -30.12, 13.72, 5.92, -29.88, interiorWarmMat);

  addWallBounds('kh_east_wall_south_1f', 13.48, 0.0, -25.52, 13.72, 2.91, -17.88, interiorWarmMat);
  addOfficeWallBounds('kh_office_east_1f', 13.48, 0.0, -29.88, 13.72, 2.91, -25.52, interiorWarmMat);
  addWallBounds('kh_east_wall_2f', 13.48, 2.91, -29.88, 13.72, 5.92, -17.88, interiorWarmMat);

  // =========================================================================
  // 2. CENTRAL TACTICAL BREACH DIVIDER WALL (X [8.68..8.92], Y [0..2.91])
  //    Hosts: soft_wall_breach | soft_wall_reinforced | glass_partition | North doorway
  // =========================================================================
  addWallBounds('kh_div_p1', 8.68, 0.0, -19.80, 8.92, 2.91, -18.12, interiorWarmMat);
  // Z [-19.80 .. -22.20] -> soft_wall_breach (2.40m wide x 2.91m tall)
  addWallBounds('kh_div_center_pier', 8.68, 0.0, -22.56, 8.92, 2.91, -22.20, darkTrimMat);
  // Z [-22.56 .. -24.96] -> soft_wall_reinforced (2.40m wide x 2.91m tall)
  addWallBounds('kh_div_p3', 8.68, 0.0, -25.60, 8.92, 2.91, -24.96, interiorWarmMat);
  // Z [-25.60 .. -27.80] -> Office Glass Partition bay (knee wall + top header + recessed steel mullions)
  addWallBounds('kh_div_glass_knee', 8.68, 0.0, -27.80, 8.92, 0.89, -25.60, interiorWarmMat);
  addWallBounds('kh_div_glass_head', 8.68, 2.30, -27.80, 8.92, 2.91, -25.60, interiorWarmMat);
  addDecoBounds('kh_glass_sill', 8.65, 0.89, -27.80, 8.95, 0.94, -25.60, darkTrimMat);
  addDecoBounds('kh_glass_mullion_s', 8.75, 0.94, -25.64, 8.85, 2.30, -25.60, darkTrimMat);
  addDecoBounds('kh_glass_mullion_n', 8.75, 0.94, -27.80, 8.85, 2.30, -27.76, darkTrimMat);
  addDecoBounds('kh_glass_mullion_top', 8.75, 2.26, -27.76, 8.85, 2.30, -25.64, darkTrimMat);
  addWallBounds('kh_div_p4', 8.68, 0.0, -28.10, 8.92, 2.91, -27.80, interiorWarmMat);
  // Z [-28.10 .. -29.60] -> Open Room A <-> Room B North doorway
  addWallBounds('kh_div_north_door_top', 8.68, 2.25, -29.60, 8.92, 2.91, -28.10, interiorWarmMat);
  addWallBounds('kh_div_p5', 8.68, 0.0, -29.88, 8.92, 2.91, -29.60, interiorWarmMat);

  // Room B Interior Partition separating South Breach Zone from North Darkroom Office (Z [-25.52..-25.28])
  addOfficeWallBounds('kh_roomb_split_wall', 8.92, 0.0, -25.52, 11.90, 2.91, -25.28, interiorWarmMat);
  addOfficeWallBounds('kh_roomb_split_lintel', 11.90, 2.25, -25.52, 13.48, 2.91, -25.28, interiorWarmMat);

  // =========================================================================
  // 3. 2F FLOOR SLAB (Y [2.91..3.15], 6 disjoint rectangles framing vfloor_2f & hatch_2f)
  // =========================================================================
  addWallBounds('kh_slab_west', 5.12, 2.91, -29.88, 9.70, 3.15, -18.12, slabMat);
  addWallBounds('kh_slab_east', 12.90, 2.91, -29.88, 13.48, 3.15, -18.12, slabMat);
  addWallBounds('kh_slab_south', 9.70, 2.91, -19.90, 12.90, 3.15, -18.12, slabMat);
  addWallBounds('kh_slab_hatch_w', 9.70, 2.91, -21.30, 11.50, 3.15, -19.90, slabMat);
  // Hatch cutout: X [11.50..12.90], Z [-19.90..-21.30] -> hatch_2f at (12.20, 3.15, -20.60)
  addWallBounds('kh_slab_mid', 9.70, 2.91, -22.60, 12.90, 3.15, -21.30, slabMat);
  // Vertical floor cutout: X [9.70..12.90], Z [-22.60..-25.40] -> vfloor_2f at (11.30, 3.15, -24.00)
  addWallBounds('kh_slab_north', 9.70, 2.91, -29.88, 12.90, 3.15, -25.40, slabMat);
  // Enclosed Darkroom Office sun-excluded ceiling soffit (2cm below 2F slab) & tiled floor overlay (6mm above floor)
  addOfficeDecoBounds('kh_office_ceiling_soffit', 8.93, 2.89, -29.87, 13.47, 2.908, -25.53, slabMat);
  addOfficeDecoBounds('kh_office_floor_tile', 8.93, 0.002, -29.87, 13.47, 0.008, -25.53, slabMat);

  // Static Office Desk in Room B North (sun-excluded so darkroom lighting matches room lamp!)
  addOfficeWallBounds('kh_office_desk_top', 11.10, 0.70, -27.60, 12.50, 0.76, -26.80, deskWoodMat, 'furniture');
  addOfficeDecoBounds('kh_office_desk_leg_l', 11.14, 0.008, -27.56, 11.24, 0.70, -26.84, darkTrimMat);
  addOfficeDecoBounds('kh_office_desk_leg_r', 12.36, 0.008, -27.56, 12.46, 0.70, -26.84, darkTrimMat);

  // Walkable Tactical Access Ramp climbing from South Courtyard (Y=0, Z=-10.6) to Killhouse 2F (Y=3.15, Z=-17.88)
  const rampRun = 7.28;
  const rampRise = 3.15;
  const rampLen = Math.hypot(rampRun, rampRise);
  const rampAngle = Math.atan2(rampRise, rampRun); // ~23.4 deg (easily walkable under 50 deg maxSlope)
  const rampMesh = MeshBuilder.CreateBox(
    'kh_2f_access_ramp',
    { width: 2.1, height: 0.22, depth: rampLen },
    scene,
  );
  rampMesh.position.set(11.7, rampRise * 0.5 - 0.11, -17.88 + rampRun * 0.5);
  rampMesh.rotationQuaternion = Quaternion.FromEulerAngles(rampAngle, 0, 0);
  rampMesh.material = concreteMat;
  rampMesh.receiveShadows = true;
  rampMesh.isPickable = true;
  rampMesh.checkCollisions = true;
  rampMesh.metadata = { isWorldCollider: true, surfaceMaterial: 'concrete' as SurfaceMaterialId };
  rampMesh.computeWorldMatrix(true);
  aggregates.push(new PhysicsAggregate(rampMesh, PhysicsShapeType.BOX, { mass: 0, friction: 0.9 }, scene));
  disposableMeshes.push(rampMesh);
  shadowCasters.push(rampMesh);

  // Industrial steel stair treads, side stringers & twin safety handrails on the 2F access ramp (merged into 1 draw call!)
  const rampDecoParts: Mesh[] = [];
  const zRampBot = -17.88 + rampRun;
  const treadSteps = 14;
  for (let s = 1; s < treadSteps; s++) {
    const t = s / treadSteps;
    const ty = t * rampRise;
    const tz = zRampBot - t * rampRun;
    const tread = MeshBuilder.CreateBox(`kh_ramp_tread_${s}`, { width: 2.04, height: 0.045, depth: 0.24 }, scene);
    tread.position.set(11.7, ty + 0.02, tz);
    rampDecoParts.push(tread);
  }
  for (const side of [-1.02, 1.02]) {
    const rail = MeshBuilder.CreateBox(`kh_ramp_rail_${side}`, { width: 0.06, height: 0.07, depth: rampLen }, scene);
    rail.position.set(11.7 + side, rampRise * 0.5 + 0.88, -17.88 + rampRun * 0.5);
    rail.rotationQuaternion = Quaternion.FromEulerAngles(rampAngle, 0, 0);
    rampDecoParts.push(rail);

    const stringer = MeshBuilder.CreateBox(`kh_ramp_str_${side}`, { width: 0.07, height: 0.26, depth: rampLen }, scene);
    stringer.position.set(11.7 + side, rampRise * 0.5 - 0.06, -17.88 + rampRun * 0.5);
    stringer.rotationQuaternion = Quaternion.FromEulerAngles(rampAngle, 0, 0);
    rampDecoParts.push(stringer);

    for (let p = 0; p <= 4; p++) {
      const t = p / 4;
      const post = MeshBuilder.CreateBox(`kh_ramp_post_${side}_${p}`, { width: 0.06, height: 0.96, depth: 0.06 }, scene);
      post.position.set(11.7 + side, t * rampRise + 0.44, zRampBot - t * rampRun);
      rampDecoParts.push(post);
    }
  }
  for (const p of rampDecoParts) p.bakeCurrentTransformIntoVertices();
  const rampSteelMerged = Mesh.MergeMeshes(rampDecoParts, true, true, undefined, false, false);
  if (rampSteelMerged) {
    rampSteelMerged.name = 'kh_2f_ramp_railings_treads';
    rampSteelMerged.material = darkTrimMat;
    rampSteelMerged.isPickable = false;
    rampSteelMerged.receiveShadows = true;
    disposableMeshes.push(rampSteelMerged);
    shadowCasters.push(rampSteelMerged);
  }

  // Overhead Signage Plaque on West Facade ("KILLHOUSE // DESTRUCTION WING")
  const signTex = new DynamicTexture('kh_wing_sign_tex', { width: 640, height: 112 }, scene, true);
  const sctx = signTex.getContext() as CanvasRenderingContext2D;
  sctx.fillStyle = '#12161e';
  sctx.fillRect(0, 0, 640, 112);
  sctx.strokeStyle = '#eba834';
  sctx.lineWidth = 6;
  sctx.strokeRect(5, 5, 630, 102);
  sctx.fillStyle = '#eba834';
  sctx.font = 'bold 34px monospace';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText('KILLHOUSE · BREACH WING', 320, 38);
  sctx.fillStyle = '#cfd8e3';
  sctx.font = 'bold 14px monospace';
  sctx.fillText('[V] MELEE · [3] GADGET · [G] SECONDARY · [F] REINFORCE', 320, 78);
  signTex.update(true);
  const signMat = new StandardMaterial('kh_wing_sign_mat', scene);
  signMat.emissiveTexture = signTex;
  signMat.disableLighting = true;
  signMat.backFaceCulling = false;
  disposableMats.push(signMat);

  const signPlane = MeshBuilder.CreatePlane('kh_wing_sign', { width: 2.6, height: 0.56 }, scene);
  signPlane.position.set(4.84, 2.58, -21.0);
  signPlane.rotation.y = -Math.PI * 0.5; // Right-handed -90 deg rotates +Z front to face -X West toward firing range
  signPlane.material = signMat;
  signPlane.isPickable = false;
  disposableMeshes.push(signPlane);

  // Merge all static architectural visual boxes into 1 draw call per material!
  let batchId = 0;
  for (const [mat, list] of visualBuckets.entries()) {
    if (list.length === 1) {
      list[0].receiveShadows = true;
      list[0].isPickable = false;
      list[0].metadata = { isWorldCollider: false };
      disposableMeshes.push(list[0]);
    } else if (list.length > 1) {
      const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (merged) {
        merged.name = `kh_arch_batch_${batchId++}`;
        merged.material = mat;
        merged.receiveShadows = true;
        merged.isPickable = false;
        merged.metadata = { isWorldCollider: false };
        disposableMeshes.push(merged);
      }
    }
  }

  // Merge Darkroom Office interior visual boxes into dedicated sun-excluded & low-IBL batches
  let officeBatchId = 0;
  for (const [mat, list] of officeBuckets.entries()) {
    let darkMat: PBRMaterial | StandardMaterial = mat;
    if (mat instanceof PBRMaterial) {
      const sharedAlbedo = mat.albedoTexture;
      mat.albedoTexture = null;
      darkMat = mat.clone(`${mat.name}_darkroom_${officeBatchId}`);
      mat.albedoTexture = sharedAlbedo;
      darkMat.albedoTexture = sharedAlbedo;
      darkMat.environmentIntensity = 0.08;
      darkMat.usePhysicalLightFalloff = false;
      disposableMats.push(darkMat);
    }
    if (list.length === 1) {
      list[0].material = darkMat;
      list[0].receiveShadows = true;
      list[0].isPickable = false;
      list[0].metadata = { isWorldCollider: false };
      officeInteriorMeshes.push(list[0]);
      disposableMeshes.push(list[0]);
    } else if (list.length > 1) {
      const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (merged) {
        merged.name = `kh_office_batch_${officeBatchId++}`;
        merged.material = darkMat;
        merged.receiveShadows = true;
        merged.isPickable = false;
        merged.metadata = { isWorldCollider: false };
        officeInteriorMeshes.push(merged);
        disposableMeshes.push(merged);
      }
    }
  }

  // =========================================================================
  // 4. INTERACTIVE DESTRUCTIBLE SYSTEMS (Soft Walls, Barricade, Floor, Hatch, Glass, Clutter)
  // =========================================================================
  const softWallBreach = new SoftWallPanel(scene, debris, {
    id: 'soft_wall_breach',
    position: new Vector3(8.80, 0.0, -21.00),
    yawRad: -Math.PI * 0.5, // Front faces -X (Room A), Back faces +X (Room B)
    width: 2.40,
    height: 2.91,
    thickness: 0.16,
    initiallyReinforced: false,
    tintHex: '#cfc3ab',
  });

  const softWallReinforced = new SoftWallPanel(scene, debris, {
    id: 'soft_wall_reinforced',
    position: new Vector3(8.80, 0.0, -23.76),
    yawRad: -Math.PI * 0.5,
    width: 2.40,
    height: 2.91,
    thickness: 0.16,
    initiallyReinforced: true,
    tintHex: '#cfc3ab',
  });

  const softWalls = [softWallBreach, softWallReinforced];

  const wingRef: { onVaultZonesChanged?: () => void } = {};

  const barricadeEntry = new DoorBarricade(scene, debris, {
    id: 'barricade_entry',
    position: new Vector3(5.00, 0.0, -21.00),
    yawRad: -Math.PI * 0.5, // Faces West (-X) into Firing Range
    width: 1.22,
    height: 2.14,
    onStateChange: () => {
      wingRef.onVaultZonesChanged?.();
    },
  });
  const barricades = [barricadeEntry];

  const vfloor2f = new VerticalFloorPanel(scene, debris, {
    id: 'vfloor_2f',
    position: new Vector3(11.30, 3.15, -24.00),
    width: 3.20,
    depth: 2.80,
    thickness: 0.24,
    cols: 16,
    rows: 14,
    joistSpacing: 0.45,
  });
  const verticalFloors = [vfloor2f];

  const hatch2f = new CeilingHatch(scene, debris, {
    id: 'hatch_2f',
    position: new Vector3(12.20, 3.15, -20.60),
    size: 1.24,
    thickness: 0.24,
    initiallyReinforced: false,
  });
  const ceilingHatches = [hatch2f];

  const glassPartition = new ShatterableGlassPane(scene, debris, {
    id: 'glass_partition',
    position: new Vector3(8.80, 1.60, -26.70),
    width: 2.12,
    height: 1.32,
    thickness: 0.024,
    yawRad: -Math.PI * 0.5,
    floorY: 0.02,
  });
  const glassPanes = [glassPartition];

  // Dynamic Havok Clutter & Rupturable CO2 Extinguisher inside Room B North Office (edited Sketchfab LOD0/1/2 + fractured GLBs)
  const clutterProps: DynamicClutterProp[] = [
    new DynamicClutterProp(scene, debris, {
      id: 'office_chair_1',
      kind: 'office_chair',
      position: new Vector3(10.55, 0.48, -27.20),
      yawRad: Math.PI * 0.5,
      assetRegistry,
      darkroomMode: true,
    }),
    new DynamicClutterProp(scene, debris, {
      id: 'monitor_1',
      kind: 'monitor',
      position: new Vector3(11.75, 0.98, -27.20),
      yawRad: Math.PI * 0.60,
      assetRegistry,
      darkroomMode: true,
    }),
    new DynamicClutterProp(scene, debris, {
      id: 'crate_1',
      kind: 'crate',
      position: new Vector3(9.95, 0.16, -29.35),
      yawRad: Math.PI * 0.5,
      assetRegistry,
      darkroomMode: true,
    }),
    new DynamicClutterProp(scene, debris, {
      id: 'crate_2',
      kind: 'crate',
      position: new Vector3(12.40, 0.16, -29.35),
      yawRad: Math.PI * 0.5,
      assetRegistry,
      darkroomMode: true,
    }),
    new DynamicClutterProp(scene, debris, {
      id: 'extinguisher_1',
      kind: 'extinguisher',
      position: new Vector3(11.35, 0.30, -28.30),
      yawRad: 0.45,
      assetRegistry,
      darkroomMode: true,
    }),
  ];

  // Add contact-AO ground occlusion discs beneath desk, chair, crates, monitor stand & floor extinguisher!
  const deskAo = createContactAoQuad(scene, 'kh_desk_ao', { width: 1.75, depth: 1.15, x: 11.80, y: 0.012, z: -27.20 });
  const chairAo = createContactAoQuad(scene, 'kh_chair_ao', { width: 0.85, depth: 0.85, x: 10.55, y: 0.012, z: -27.20 });
  const monitorAo = createContactAoQuad(scene, 'kh_monitor_ao', { width: 0.56, depth: 0.38, x: 11.75, y: 0.764, z: -27.20 });
  const crate1Ao = createContactAoQuad(scene, 'kh_crate1_ao', { width: 1.48, depth: 0.56, x: 9.95, y: 0.012, z: -29.35 });
  const crate2Ao = createContactAoQuad(scene, 'kh_crate2_ao', { width: 1.48, depth: 0.56, x: 12.40, y: 0.012, z: -29.35 });
  const extAo = createContactAoQuad(scene, 'kh_ext_ao', { width: 0.44, depth: 0.44, x: 11.35, y: 0.012, z: -28.30 });
  clutterProps[0].setContactAoMesh(chairAo);
  clutterProps[1].setContactAoMesh(monitorAo);
  clutterProps[2].setContactAoMesh(crate1Ao);
  clutterProps[3].setContactAoMesh(crate2Ao);
  clutterProps[4].setContactAoMesh(extAo);
  disposableMeshes.push(deskAo, chairAo, monitorAo, crate1Ao, crate2Ao, extAo);

  // Shootable edited Sketchfab CCTV Surveillance Cameras — steel wall-mount flange bolted 100% flush onto concrete walls!
  const cctvProps: ShootableCctvProp[] = [
    new ShootableCctvProp(scene, debris, {
      id: 'cctv_killhouse_hall',
      position: new Vector3(5.125, 2.48, -18.55),
      yawRad: Math.PI * 0.5,
      pitchRad: 0.0,
      assetRegistry,
    }),
    new ShootableCctvProp(scene, debris, {
      id: 'cctv_range_east',
      position: new Vector3(4.875, 3.55, -18.80),
      yawRad: -Math.PI * 0.5,
      pitchRad: 0.0,
      assetRegistry,
    }),
    new ShootableCctvProp(scene, debris, {
      id: 'cctv_site_a_breach',
      position: new Vector3(13.475, 2.55, -18.60),
      yawRad: -Math.PI * 0.5,
      pitchRad: 0.0,
      assetRegistry,
    }),
  ];

  const shootableLights: ShootableLightFixture[] = [];

  // Dedicated Killhouse ClusteredLightContainer light definitions
  // Ranges are room-isolated so shooting out killhouse_darkroom_light visibly plunges the office into darkness!
  const lightSpecs: InteriorLightSpec[] = [
    {
      id: 'killhouse_hall_light',
      position: new Vector3(6.8, 2.65, -21.2),
      color: new Color3(0.92, 0.96, 1.0),
      intensity: 1.45,
      range: 5.5,
    },
    {
      id: 'killhouse_breach_room_light',
      position: new Vector3(11.1, 2.65, -21.6),
      color: new Color3(1.0, 0.94, 0.84),
      intensity: 1.5,
      range: 4.8,
    },
    {
      id: 'killhouse_darkroom_light',
      position: new Vector3(11.15, 2.48, -27.35),
      color: new Color3(1.0, 0.96, 0.84),
      intensity: 3.1,
      range: 5.8,
      shootable: true,
    },
    {
      id: 'killhouse_2f_light',
      position: new Vector3(10.6, 4.9, -23.4),
      color: new Color3(0.96, 0.96, 0.92),
      intensity: 1.7,
      range: 5.2,
    },
  ];

  const bindShootableLights = (lightingRig: TacticalLightingRig) => {
    if (shootableLights.length > 0) return;
    const lamp = new ShootableLightFixture(scene, lightingRig, debris, {
      id: 'killhouse_lamp_1',
      lightId: 'killhouse_darkroom_light',
      position: new Vector3(11.15, 2.81, -27.35),
      color: new Color3(1.0, 0.96, 0.86),
      assetRegistry,
    });
    shootableLights.push(lamp);

    // Exclude enclosed indoor Darkroom Office walls, ceiling, floor pad, desk, and edited GLB clutter props
    // from the outdoor directional sunLight so shooting out the ceiling lamp produces true darkroom contrast!
    const excluded = lightingRig.sunLight.excludedMeshes;
    for (const m of officeInteriorMeshes) excluded.push(m);
    for (const prop of clutterProps) {
      for (const pm of prop.getAllVisualMeshes()) excluded.push(pm);
    }
    for (const lm of lamp.getAllMeshes()) excluded.push(lm);
  };

  const bombSites: BombSiteZone[] = [
    {
      id: 'A',
      label: 'BOMB SITE A',
      callout: '1F · BREACH ROOM',
      center: new Vector3(11.80, 0.02, -22.80),
      radiusM: 2.85,
      discovered: false,
    },
    {
      id: 'B',
      label: 'BOMB SITE B',
      callout: '1F · DARKROOM OFFICE',
      center: new Vector3(10.05, 0.02, -28.15),
      radiusM: 2.65,
      discovered: false,
    },
  ];

  // Detailed tactical Planted Defuser briefcase (0 draw calls until planted in Post-Plant!)
  const defuserScreenMat = new StandardMaterial('planted_defuser_screen_mat', scene);
  defuserScreenMat.emissiveTexture = createDefuserScreenTexture(scene);
  defuserScreenMat.disableLighting = true;
  disposableMats.push(defuserScreenMat);

  const plantedDefuserMesh = MeshBuilder.CreateBox(
    'planted_defuser_case',
    { width: 0.44, height: 0.11, depth: 0.32 },
    scene,
  );
  plantedDefuserMesh.material = darkTrimMat;
  plantedDefuserMesh.isPickable = false;
  plantedDefuserMesh.setEnabled(false);
  plantedDefuserMesh.metadata = { isWorldCollider: false };
  disposableMeshes.push(plantedDefuserMesh);

  const plantedDefuserLid = MeshBuilder.CreateBox(
    'planted_defuser_lid',
    { width: 0.42, height: 0.24, depth: 0.03 },
    scene,
  );
  plantedDefuserLid.parent = plantedDefuserMesh;
  plantedDefuserLid.position.set(0, 0.145, -0.14);
  plantedDefuserLid.rotation.x = -0.32;
  plantedDefuserLid.material = darkTrimMat;
  plantedDefuserLid.isPickable = false;
  plantedDefuserLid.setEnabled(false);
  disposableMeshes.push(plantedDefuserLid);

  const plantedDefuserLed = MeshBuilder.CreatePlane(
    'planted_defuser_screen',
    { width: 0.36, height: 0.18 },
    scene,
  );
  plantedDefuserLed.parent = plantedDefuserLid;
  plantedDefuserLed.position.set(0, 0.0, 0.018);
  plantedDefuserLed.material = defuserScreenMat;
  plantedDefuserLed.isPickable = false;
  plantedDefuserLed.setEnabled(false);
  disposableMeshes.push(plantedDefuserLed);

  const plantedDefuserAntenna = MeshBuilder.CreateCylinder(
    'planted_defuser_antenna',
    { diameter: 0.016, height: 0.34, tessellation: 6 },
    scene,
  );
  plantedDefuserAntenna.parent = plantedDefuserMesh;
  plantedDefuserAntenna.position.set(0.18, 0.22, -0.12);
  plantedDefuserAntenna.material = accentAmberMat;
  plantedDefuserAntenna.isPickable = false;
  plantedDefuserAntenna.setEnabled(false);
  disposableMeshes.push(plantedDefuserAntenna);

  const setPlantedDefuserVisual = (pos: Vector3 | null): void => {
    const show = pos !== null;
    if (pos) {
      plantedDefuserMesh.position.set(pos.x, pos.y + 0.055, pos.z);
      // Face the open glowing laptop screen cleanly toward Breach Room center (+X / +Z viewer)
      plantedDefuserMesh.rotation.y = Math.PI * 0.22;
      plantedDefuserLid.position.set(0, 0.145, -0.14);
      plantedDefuserLid.rotation.x = -0.26;
      plantedDefuserLed.position.set(0, 0.0, 0.018);
      defuserScreenMat.backFaceCulling = false;
    }
    plantedDefuserMesh.setEnabled(show);
    plantedDefuserLid.setEnabled(show);
    plantedDefuserLed.setEnabled(show);
    plantedDefuserAntenna.setEnabled(show);
  };

  const syncAcousticPortals = (graph: PortalAcousticGraph): void => {
    graph.setPortalOpenness('portal_barricade_entry', barricadeEntry.getOpenness());
    graph.setPortalOpenness('portal_soft_wall_breach', softWallBreach.getOpenness());
    graph.setPortalOpenness('portal_soft_wall_reinforced', softWallReinforced.getOpenness());
    graph.setPortalOpenness('portal_glass_office', glassPartition.isShattered() ? 0.96 : 0.06);
    graph.setPortalOpenness('portal_hatch_2f', hatch2f.isDestroyed() ? 1.0 : 0.0);
    graph.setPortalOpenness('portal_vfloor_2f', Math.min(1.0, Math.max(0, 1.0 - vfloor2f.getIntactRatio()) * 1.6));
  };

  const getDynamicVaultZones = (): VaultZone[] => {
    const zones: VaultZone[] = [];
    for (const b of barricades) {
      const vz = b.getVaultZoneIfReady();
      if (vz) zones.push(vz);
    }
    return zones;
  };

  const resetForNewRound = (): void => {
    for (const sw of softWalls) sw.reset();
    for (const vf of verticalFloors) vf.reset();
    for (const ch of ceilingHatches) ch.reset();
    for (const b of barricades) b.reset();
    for (const g of glassPanes) g.reset();
    for (const p of clutterProps) p.reset();
    for (const l of shootableLights) l.reset();
    for (const c of cctvProps) c.reset();
    debris.clearAll();
    setPlantedDefuserVisual(null);
    wingRef.onVaultZonesChanged?.();
  };

  const wing: KillhouseWing = {
    debris,
    softWalls,
    verticalFloors,
    ceilingHatches,
    barricades,
    glassPanes,
    clutterProps,
    shootableLights,
    cctvProps,
    bombSites,
    lightSpecs,
    shadowCasters,
    bindShootableLights,
    getDynamicVaultZones,
    syncAcousticPortals,
    setPlantedDefuserVisual,
    resetForNewRound,
    set onVaultZonesChanged(cb: (() => void) | undefined) {
      wingRef.onVaultZonesChanged = cb;
    },
    get onVaultZonesChanged() {
      return wingRef.onVaultZonesChanged;
    },
    update: (dt: number, cameraPos?: Vector3) => {
      for (let i = 0; i < softWalls.length; i++) {
        softWalls[i].flushPendingCollider();
      }
      debris.update(dt, cameraPos);
    },
    dispose: () => {
      for (const sw of softWalls) sw.dispose();
      for (const vf of verticalFloors) vf.dispose();
      for (const ch of ceilingHatches) ch.dispose();
      for (const b of barricades) b.dispose();
      for (const g of glassPanes) g.dispose();
      for (const p of clutterProps) p.dispose();
      for (const l of shootableLights) l.dispose();
      for (const c of cctvProps) c.dispose();
      debris.dispose();
      for (const agg of aggregates) agg.dispose();
      for (const m of disposableMeshes) m.dispose();
      for (const mat of disposableMats) mat.dispose();
    },
  };

  return wing;
}

function createBombCanisterTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('kh_bomb_canister_tex', { width: 512, height: 256 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  // Brushed industrial chemical hazard yellow housing wrapping 360 deg around cylindrical tank
  ctx.fillStyle = '#c8921c';
  ctx.fillRect(0, 0, 512, 256);

  // Horizontal metallic seam bands
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, y, 512, 4);
  }

  // Top & bottom black/amber diagonal hazmat chevrons across full 512px circumference
  ctx.fillStyle = '#181c22';
  ctx.fillRect(0, 0, 512, 32);
  ctx.fillRect(0, 224, 512, 32);
  ctx.fillStyle = '#eab308';
  for (let x = -32; x < 544; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 14, 0);
    ctx.lineTo(x + 2, 32);
    ctx.lineTo(x - 12, 32);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 224);
    ctx.lineTo(x + 14, 224);
    ctx.lineTo(x + 2, 256);
    ctx.lineTo(x - 12, 256);
    ctx.closePath();
    ctx.fill();
  }

  // Two opposing recessed pressure-gauge & status LED panels (visible upright from every side!)
  for (const offsetX of [0, 256]) {
    ctx.fillStyle = '#171b21';
    ctx.fillRect(offsetX + 36, 62, 184, 132);
    ctx.strokeStyle = '#3c4552';
    ctx.lineWidth = 4;
    ctx.strokeRect(offsetX + 38, 64, 180, 128);

    // Circular analog pressure dial
    ctx.beginPath();
    ctx.arc(offsetX + 92, 118, 28, 0, Math.PI * 2);
    ctx.fillStyle = '#0e1217';
    ctx.fill();
    ctx.strokeStyle = '#9aa8b8';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(offsetX + 92, 118);
    ctx.lineTo(offsetX + 110, 102);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Digital telemetry bars & armed stencil
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(offsetX + 138, 84, 62, 14);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(offsetX + 138, 106, 48, 10);
    ctx.fillRect(offsetX + 138, 122, 56, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CHEM-C4 · ARMED', offsetX + 128, 174);
  }

  // Cylindrical side UV has v=1 at top -> invertY=true keeps text and pressure gauges upright on every angle!
  tex.update(true);
  return tex;
}

function createDefuserScreenTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('kh_defuser_screen_tex', { width: 256, height: 128 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = '#08141e';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('DEFUSER ACTIVE', 16, 30);

  // Signal decryption waveform
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 16; x <= 240; x += 12) {
    const y = 66 + Math.sin(x * 0.14) * 18;
    if (x === 16) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Progress bar + LED status row
  ctx.fillStyle = 'rgba(56,189,248,0.22)';
  ctx.fillRect(16, 94, 224, 16);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(16, 94, 148, 16);
  tex.update(true);
  return tex;
}

function createKillhouseSurfaceTexture(
  scene: Scene,
  name: string,
  baseHex: string,
  darkHex: string,
  style: 'concrete' | 'plaster',
): DynamicTexture {
  const tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  let seed = name.length * 4129 + 73;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 1800; i++) {
    const x = Math.floor(rand() * 256);
    const y = Math.floor(rand() * 256);
    const sz = 2 + Math.floor(rand() * 5);
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,245,0.05)' : 'rgba(10,12,16,0.08)';
    ctx.fillRect(x, y, sz, sz);
  }
  if (style === 'concrete') {
    ctx.strokeStyle = darkHex;
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 124, 124);
    ctx.strokeRect(130, 2, 124, 124);
    ctx.strokeRect(2, 130, 124, 124);
    ctx.strokeRect(130, 130, 124, 124);
    ctx.fillStyle = darkHex;
    for (const cx of [28, 100, 156, 228]) {
      for (const cy of [28, 100, 156, 228]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    ctx.strokeStyle = 'rgba(30, 26, 20, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 256);
    ctx.stroke();
    ctx.fillStyle = 'rgba(24, 20, 16, 0.14)';
    ctx.fillRect(0, 232, 256, 24);
  }
  tex.uScale = 2;
  tex.vScale = 2;
  tex.update(true);
  return tex;
}

function makePbr(
  scene: Scene,
  name: string,
  rgb: [number, number, number],
  roughness: number,
  metallic: number,
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoColor = new Color3(rgb[0], rgb[1], rgb[2]);
  mat.roughness = roughness;
  mat.metallic = metallic;
  mat.usePhysicalLightFalloff = false;
  return mat;
}
