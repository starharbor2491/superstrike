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
import {
  DynamicClutterProp,
  ShatterableGlassPane,
  ShootableCctvProp,
  ShootableLightFixture,
} from '../destruction/worldPhysics';
import type { SurfaceMaterialId } from '../destruction/materials';

export interface KillhouseWing {
  debris: DestructionDebrisPool;
  softWalls: SoftWallPanel[];
  verticalFloors: VerticalFloorPanel[];
  ceilingHatches: CeilingHatch[];
  barricades: DoorBarricade[];
  glassPanes: ShatterableGlassPane[];
  clutterProps: DynamicClutterProp[];
  shootableLights: ShootableLightFixture[];
  cctvProps: ShootableCctvProp[];
  lightSpecs: InteriorLightSpec[];
  shadowCasters: AbstractMesh[];
  /** Call once lightingRig is created to bind shootable fixtures to real ClusteredLightContainer lights. */
  bindShootableLights: (lightingRig: TacticalLightingRig) => void;
  /** Returns active vault zones produced by partially breached barricades. */
  getDynamicVaultZones: () => VaultZone[];
  onVaultZonesChanged?: () => void;
  update: (dt: number) => void;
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

  const concreteMat = makePbr(scene, 'kh_concrete_mat', [0.54, 0.57, 0.61], 0.85, 0.04);
  const darkTrimMat = makePbr(scene, 'kh_dark_steel_mat', [0.18, 0.20, 0.24], 0.46, 0.62);
  const interiorWarmMat = makePbr(scene, 'kh_interior_plaster', [0.68, 0.66, 0.61], 0.84, 0.03);
  const slabMat = makePbr(scene, 'kh_2f_slab_mat', [0.40, 0.43, 0.48], 0.78, 0.08);
  const deskWoodMat = makePbr(scene, 'kh_desk_wood_mat', [0.46, 0.34, 0.22], 0.72, 0.06);
  const accentAmberMat = makePbr(scene, 'kh_amber_mat', [0.92, 0.64, 0.14], 0.42, 0.22);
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

    // Visual mesh added to material merge bucket (will become 1 draw call per material)
    const vis = MeshBuilder.CreateBox(`${name}_vis`, { width: w, height: h, depth: d }, scene);
    vis.position.set(cx, cy, cz);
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
    const vis = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    vis.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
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
  // so the dark steel doorway casing nests cleanly inside with ZERO coplanar faces!
  addWallBounds('kh_west_south', 4.88, 0.0, -20.32, 5.12, 2.91, -17.88, concreteMat);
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
  addWallBounds('kh_south_1f_w', 5.12, 0.0, -18.12, 6.00, 2.91, -17.88, concreteMat);
  addWallBounds('kh_south_1f_arch_top', 6.00, 2.35, -18.12, 8.00, 2.91, -17.88, concreteMat);
  addWallBounds('kh_south_1f_e', 8.00, 0.0, -18.12, 13.48, 2.91, -17.88, concreteMat);
  addWallBounds('kh_south_2f_rail_w', 5.12, 2.91, -18.12, 10.60, 4.25, -17.88, slabMat);
  addWallBounds('kh_south_2f_rail_e', 12.80, 2.91, -18.12, 13.48, 4.25, -17.88, slabMat);
  addWallBounds('kh_south_2f_ramp_sill', 10.60, 2.91, -18.12, 12.80, 3.15, -17.88, slabMat);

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
  rampMesh.material = slabMat;
  rampMesh.receiveShadows = true;
  rampMesh.isPickable = true;
  rampMesh.checkCollisions = true;
  rampMesh.metadata = { isWorldCollider: true, surfaceMaterial: 'concrete' as SurfaceMaterialId };
  rampMesh.computeWorldMatrix(true);
  aggregates.push(new PhysicsAggregate(rampMesh, PhysicsShapeType.BOX, { mass: 0, friction: 0.9 }, scene));
  disposableMeshes.push(rampMesh);
  shadowCasters.push(rampMesh);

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
  sctx.fillText('KILLHOUSE // BREACH WING', 320, 38);
  sctx.fillStyle = '#cfd8e3';
  sctx.font = 'bold 14px monospace';
  sctx.fillText('[V] MELEE · [G] FRAG · [4] IMPACT · [5] BREACH · [6] THERMITE', 320, 78);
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
      darkMat = mat.clone(`${mat.name}_darkroom_${officeBatchId}`);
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

  const getDynamicVaultZones = (): VaultZone[] => {
    const zones: VaultZone[] = [];
    for (const b of barricades) {
      const vz = b.getVaultZoneIfReady();
      if (vz) zones.push(vz);
    }
    return zones;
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
    lightSpecs,
    shadowCasters,
    bindShootableLights,
    getDynamicVaultZones,
    set onVaultZonesChanged(cb: (() => void) | undefined) {
      wingRef.onVaultZonesChanged = cb;
    },
    get onVaultZonesChanged() {
      return wingRef.onVaultZonesChanged;
    },
    update: (dt: number) => {
      debris.update(dt);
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
