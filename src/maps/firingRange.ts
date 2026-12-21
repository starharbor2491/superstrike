import type { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';

import type { InteriorLightSpec } from '../engine/lighting';
import type { TacticalAssetRegistry } from '../engine/assetLoader';
import type { VaultZone, RappelZone } from '../player/fpsController';
import type { HitZone } from '../weapons/ballisticsMath';
import type { TargetHitHandler } from '../weapons/weaponController';
import { buildKillhouseWing, type KillhouseWing } from './killhouseWing';
import { HumanoidRagdoll } from '../destruction/ragdoll';
import type { BlastableTarget } from '../destruction/explosives';
import { mountEditedPropVisual, type PropLodVisualHandle } from '../destruction/propAssetHelper';
import {
  TacticalOperatorRig,
  type OperatorAnimState,
  type OperatorTeam,
} from '../operators/operatorRig';
import { createContactAoQuad } from '../engine/contactShadow';
import { PortalAcousticGraph } from '../audio/portalAudio';

export interface TargetDummy {
  id: string;
  distanceMeters: number;
  root: TransformNode;
  maxHp: number;
  hp: number;
  alive: boolean;
  respawnTimer: number;
  baseMesh: Mesh;
  headMesh: Mesh;
  torsoMesh: Mesh;
  limbMeshes: Mesh[];
  statusBarMesh: Mesh;
  signMesh: Mesh;
  statusBarMat: StandardMaterial;
  headWorldCenter: Vector3;
  torsoWorldCenter: Vector3;
  activeRagdoll: HumanoidRagdoll | null;
  operatorRig: TacticalOperatorRig | null;
}

export interface MapCctvFeedSpec {
  id: string;
  label: string;
  position: Vector3;
  lookTarget: Vector3;
}

export interface FiringRangeWorld {
  spawnFootPos: Vector3;
  spawnYawRad: number;
  calibBullseyeWorld: Vector3;
  lightSpecs: InteriorLightSpec[];
  shadowCasters: AbstractMesh[];
  vaultZones: VaultZone[];
  getActiveVaultZones: () => VaultZone[];
  rappelZones: RappelZone[];
  dummies: TargetDummy[];
  operatorRigs: TacticalOperatorRig[];
  editedStaticProps: PropLodVisualHandle[];
  killhouse: KillhouseWing;
  acousticGraph: PortalAcousticGraph;
  mapCameras: MapCctvFeedSpec[];
  ragdolls: HumanoidRagdoll[];
  blastTargets: BlastableTarget[];
  hitHandler: TargetHitHandler;
  setDummyArmorHp: (hp: 100 | 110 | 125) => void;
  setAutoRespawnEnabled: (enabled: boolean) => void;
  setBlastEliminationHandler: (cb: ((targetId: string, distanceM: number) => void) | null) => void;
  setRangeDebugOverlaysVisible: (visible: boolean) => void;
  setKillcamVictimVisual: (targetId: string | null, showAlivePose: boolean) => void;
  resetForNewRound: () => void;
  update: (dt: number, cameraPos?: Vector3) => void;
  dispose: () => void;
}

const MAX_ACTIVE_RAGDOLLS = 3;

export function buildFiringRange(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
): FiringRangeWorld {
  const shadowCasters: AbstractMesh[] = [];
  const disposableMeshes: AbstractMesh[] = [];
  const aggregates: PhysicsAggregate[] = [];
  const dummies: TargetDummy[] = [];
  const operatorRigs: TacticalOperatorRig[] = [];
  const editedStaticProps: PropLodVisualHandle[] = [];
  const dummyByMeshId = new Map<number, TargetDummy>();
  const decoBuckets = new Map<PBRMaterial | StandardMaterial, Mesh[]>();
  const ragdolls: HumanoidRagdoll[] = [];

  // Build M2/M3 2-Story CQB Destruction Killhouse Wing in open East-North bay
  const killhouse = buildKillhouseWing(scene, assetRegistry);
  for (const caster of killhouse.shadowCasters) {
    shadowCasters.push(caster);
  }

  // High-contrast grounded CQB architectural palette
  const floorTex = createRangeFloorTexture(scene);
  const floorMat = new PBRMaterial('range_floor_mat', scene);
  floorMat.albedoTexture = floorTex;
  floorMat.roughness = 0.68;
  floorMat.metallic = 0.10;
  floorMat.usePhysicalLightFalloff = false;

  const lightConcreteMat = makePbr(scene, 'range_light_concrete', [0.56, 0.59, 0.63], 0.84, 0.04);
  const backWallMat = makePbr(scene, 'range_back_wall_mat', [0.34, 0.38, 0.43], 0.86, 0.06);
  const coverCharcoalMat = makePbr(scene, 'range_cover_charcoal', [0.16, 0.19, 0.23], 0.55, 0.42);
  const steelMat = makePbr(scene, 'range_steel_mat', [0.22, 0.25, 0.29], 0.36, 0.78);
  const accentAmberMat = makePbr(scene, 'range_amber_mat', [0.92, 0.62, 0.14], 0.46, 0.16);
  const brickTowerMat = makePbr(scene, 'range_brick_mat', [0.52, 0.34, 0.27], 0.86, 0.03);
  const warmRoomMat = makePbr(scene, 'range_2f_plaster', [0.76, 0.72, 0.64], 0.82, 0.02);
  const ceilingMat = makePbr(scene, 'range_ceiling_mat', [0.26, 0.29, 0.34], 0.88, 0.06);
  const woodCrateMat = makePbr(scene, 'range_crate_wood', [0.58, 0.42, 0.24], 0.78, 0.05);

  const fixtureGlowMat = new StandardMaterial('range_led_fixture_mat', scene);
  fixtureGlowMat.emissiveColor = new Color3(0.96, 0.94, 0.88);
  fixtureGlowMat.disableLighting = true;

  const addStaticBox = (
    name: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: PBRMaterial | StandardMaterial,
    castsShadow = false,
    keepUnmergedVisual = false,
  ): Mesh => {
    if (keepUnmergedVisual) {
      const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
      m.position.set(x, y, z);
      m.material = mat;
      m.receiveShadows = true;
      m.checkCollisions = true;
      m.metadata = { isWorldCollider: true };
      const agg = new PhysicsAggregate(m, PhysicsShapeType.BOX, { mass: 0, friction: 0.8 }, scene);
      aggregates.push(agg);
      disposableMeshes.push(m);
      if (castsShadow) shadowCasters.push(m);
      return m;
    }

    // Batch visual box into material merge bucket (1 draw call per architectural material!)
    const vis = MeshBuilder.CreateBox(`${name}_vis`, { width: w, height: h, depth: d }, scene);
    vis.position.set(x, y, z);
    vis.material = mat;
    let bucket = decoBuckets.get(mat);
    if (!bucket) {
      bucket = [];
      decoBuckets.set(mat, bucket);
    }
    bucket.push(vis);

    // Lightweight invisible Havok physics + raycast collider (0 draw calls!)
    const col = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    col.position.set(x, y, z);
    col.isVisible = false;
    col.isPickable = true;
    col.checkCollisions = true;
    col.metadata = { isWorldCollider: true };
    const agg = new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0, friction: 0.8 }, scene);
    aggregates.push(agg);
    disposableMeshes.push(col);
    return col;
  };

  const addDecoBox = (
    name: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: PBRMaterial | StandardMaterial,
  ): void => {
    const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z);
    m.material = mat;
    let bucket = decoBuckets.get(mat);
    if (!bucket) {
      bucket = [];
      decoBuckets.set(mat, bucket);
    }
    bucket.push(m);
  };

  // --- Main Range Hall Geometry (Right-Handed: player spawns at Z=+4 looking toward -Z) ---
  // Floor: X [-14, +14] (28m wide), Z [-46, +12] (58m long)
  addStaticBox('range_floor', 28, 0.4, 58, 0, -0.2, -17, floorMat, false, true);

  // Full enclosed indoor ceiling over the firing bays + crisp fascia beam transitioning cleanly to east daylight rappel courtyard
  addStaticBox('range_roof', 21.6, 0.4, 58, -3.4, 6.2, -17, ceilingMat, false);
  addDecoBox('range_east_courtyard_fascia', 0.45, 1.0, 58, 7.2, 5.9, -17, steelMat);
  // Subtle sunlit courtyard ceiling soffit strip on east perimeter so no dark unlit seam appears
  addDecoBox('range_east_soffit', 7.2, 0.3, 58, 10.8, 6.25, -17, lightConcreteMat);

  // Perimeter Walls
  addStaticBox('range_backstop_wall', 28, 6.4, 0.6, 0, 3.0, -46.3, backWallMat, false);
  addStaticBox('range_rear_wall', 28, 6.4, 0.6, 0, 3.0, 12.3, lightConcreteMat, false);
  addStaticBox('range_west_wall', 0.6, 6.4, 58, -14.3, 3.0, -17, lightConcreteMat, false);
  addStaticBox('range_east_wall', 0.6, 6.4, 58, 14.3, 3.0, -17, lightConcreteMat, false);

  // Firing Line Benches with crisp yellow tactical edge trim (high floor-to-cover contrast!)
  addStaticBox('firing_bench_left', 4.6, 0.92, 0.8, -3.8, 0.46, 1.4, coverCharcoalMat, true);
  addDecoBox('firing_bench_left_trim', 4.62, 0.06, 0.84, -3.8, 0.90, 1.4, accentAmberMat);
  addStaticBox('firing_bench_right', 4.6, 0.92, 0.8, 3.8, 0.46, 1.4, coverCharcoalMat, true);
  addDecoBox('firing_bench_right_trim', 4.62, 0.06, 0.84, 3.8, 0.90, 1.4, accentAmberMat);

  // Overhead structural trusses + physical glowing LED light bars under each bay (matte finish, zero specular streaks!)
  for (let z = 4; z >= -36; z -= 8) {
    addDecoBox(`ceiling_beam_${z}`, 21.4, 0.28, 0.32, -3.5, 5.88, z, ceilingMat);
  }
  for (let z = -2; z >= -36; z -= 8) {
    addDecoBox(`led_bar_${z}`, 4.8, 0.08, 0.24, 0, 5.70, z, fixtureGlowMat);
  }

  // --- Grounded Steel-Mounted Recoil Calibration Target Board at 15m (X = 4.6, Z = -11.0) ---
  // Heavy floor baseplate + dual steel vertical legs resting cleanly on Y = 0.0 (ZERO floating!)
  addStaticBox('calib_baseplate', 2.68, 0.08, 0.88, 4.6, 0.04, -11.0, steelMat, true);
  addDecoBox('calib_leg_l', 0.14, 0.42, 0.18, 3.55, 0.25, -11.0, steelMat);
  addDecoBox('calib_leg_r', 0.14, 0.42, 0.18, 5.65, 0.25, -11.0, steelMat);
  addDecoBox('calib_frame_l', 0.08, 2.72, 0.20, 3.38, 1.72, -11.0, coverCharcoalMat);
  addDecoBox('calib_frame_r', 0.08, 2.72, 0.20, 5.82, 1.72, -11.0, coverCharcoalMat);
  addDecoBox('calib_frame_top', 2.52, 0.08, 0.20, 4.6, 3.08, -11.0, accentAmberMat);

  const calibBoard = addStaticBox(
    'recoil_calib_board',
    2.4,
    2.64,
    0.16,
    4.6,
    1.72,
    -11.0,
    lightConcreteMat,
    true,
  );
  calibBoard.metadata = { isWorldCollider: true, surfaceMaterial: 'drywall' };

  const calibFace = MeshBuilder.CreatePlane('recoil_calib_face', { width: 2.34, height: 2.58 }, scene);
  calibFace.position.set(4.6, 1.72, -10.916);
  calibFace.material = createCalibrationMaterial(scene);
  calibFace.isPickable = true;
  calibFace.metadata = { isWorldCollider: false, surfaceMaterial: 'drywall' };
  disposableMeshes.push(calibFace);

  // Bullseye center on 512x512 canvas is at y=280/512 from top -> slightly below board center
  const calibBullseyeWorld = new Vector3(4.6, 1.60, -10.916);

  // --- 5 Articulated Multi-Zone Tactical 3P Operator Targets at 5m, 10m, 15m, 25m, 40m ---
  const dummyPlacements: Array<{
    id: string;
    dist: number;
    x: number;
    z: number;
    team: OperatorTeam;
    anim: OperatorAnimState;
  }> = [
    { id: 'dummy_5m', dist: 5, x: -2.2, z: -1.0, team: 'attacker', anim: 'ads' },
    { id: 'dummy_10m', dist: 10, x: -0.9, z: -6.0, team: 'defender', anim: 'idle' },
    { id: 'dummy_15m', dist: 15, x: 0.0, z: -11.0, team: 'attacker', anim: 'lean_right' },
    { id: 'dummy_25m', dist: 25, x: 1.4, z: -21.0, team: 'defender', anim: 'lean_left' },
    { id: 'dummy_40m', dist: 40, x: -1.4, z: -36.0, team: 'attacker', anim: 'idle' },
  ];

  for (const dp of dummyPlacements) {
    const dummy = createTargetDummy(
      scene,
      dp.id,
      dp.dist,
      dp.x,
      0,
      dp.z,
      shadowCasters,
      disposableMeshes,
      undefined,
      assetRegistry,
      dp.team,
      dp.anim,
    );
    dummies.push(dummy);
    if (dummy.operatorRig) operatorRigs.push(dummy.operatorRig);
    registerDummyMeshes(dummy, dummyByMeshId);
  }

  // --- Movement & Cover Course (West Bay: X = -12 to -6) ---
  // 1. Waist-high Jersey Barrier for Contextual Vaulting (topY = 0.96m) using edited Sketchfab Jersey Barrier GLBs!
  const vaultBarrierBox = addStaticBox('vault_barrier_concrete', 3.4, 0.96, 0.45, -8.5, 0.48, -1.5, coverCharcoalMat, false, true);
  if (assetRegistry?.hasContainer('props/prop_jersey_barrier.glb')) {
    vaultBarrierBox.isVisible = false;
    for (const [idx, ox] of [-0.88, 0.88].entries()) {
      const anchor = new TransformNode(`jersey_barrier_anchor_${idx}`, scene);
      anchor.position.set(-8.5 + ox, 0.0, -1.5);
      if (idx === 1) {
        anchor.rotation.y = Math.PI;
      }
      const vis = mountEditedPropVisual(scene, assetRegistry, {
        assetId: 'prop_jersey_barrier',
        instanceName: `range_jersey_${idx}`,
        parent: anchor,
        destructible: false,
        lod1Distance: 10,
        lod2Distance: 20,
      });
      if (vis) {
        editedStaticProps.push(vis);
        for (const vm of vis.meshes) {
          shadowCasters.push(vm);
        }
      }
      disposableMeshes.push(
        createContactAoQuad(scene, `jersey_ao_${idx}`, {
          width: 2.05,
          depth: 1.02,
          x: -8.5 + ox,
          y: 0.008,
          z: -1.5,
        }),
      );
    }
  } else {
    addDecoBox('vault_barrier_stripe', 3.42, 0.10, 0.47, -8.5, 0.92, -1.5, accentAmberMat);
  }

  const vaultZones: VaultZone[] = [
    {
      id: 'range_jersey_barrier',
      center: new Vector3(-8.5, 0.96, -1.5),
      normal: new Vector3(0, 0, 1),
      halfWidth: 1.65,
      depth: 0.48,
      topY: 0.96,
      floorY: 0,
    },
  ];

  // 2. High-Contrast CQB Lean Peek Pillar (Z = -6.0, X = -8.5) — zero coplanar overlap with edge trim or wing
  addStaticBox('lean_peek_pillar', 0.82, 3.1, 0.66, -8.5, 1.55, -6.0, coverCharcoalMat, true);
  addDecoBox('lean_peek_edge_trim', 0.06, 3.104, 0.68, -8.06, 1.552, -6.0, accentAmberMat);
  addStaticBox('lean_cover_wing', 2.18, 3.08, 0.30, -10.01, 1.54, -6.0, lightConcreteMat, true);

  // 3. Crouch & Prone Clearance Tunnel (X = -8.5, Z = -12 to -16) — lintels fit strictly inside inner wall faces (X [-10.03..-6.97]) and inset from Z ends
  addStaticBox('tunnel_wall_left', 0.34, 2.7, 5.2, -10.2, 1.35, -13.5, coverCharcoalMat, true);
  addStaticBox('tunnel_wall_right', 0.34, 2.7, 5.2, -6.8, 1.35, -13.5, coverCharcoalMat, true);
  addStaticBox('tunnel_crouch_lintel', 3.04, 1.24, 2.12, -8.5, 2.04, -12.02, lightConcreteMat, true);
  addStaticBox('tunnel_prone_lintel', 3.04, 1.88, 2.12, -8.5, 1.72, -14.98, accentAmberMat, true);

  // --- 2-Story Exterior Rappel Tower (East Bay: X = +9.8, facing -X) ---
  // Tall architectural 2F breach window: Y [3.15, 5.05] (1.90m high), Z [-3.45, -1.55] (1.90m wide)
  addStaticBox('rappel_tower_1f_front', 0.35, 3.15, 8.0, 9.8, 1.575, -2.5, brickTowerMat, true);
  addStaticBox('rappel_tower_2f_front_south', 0.35, 2.95, 3.05, 9.8, 4.625, -0.025, brickTowerMat, true);
  addStaticBox('rappel_tower_2f_front_north', 0.35, 2.95, 3.05, 9.8, 4.625, -4.975, brickTowerMat, true);
  addStaticBox('rappel_tower_2f_lintel', 0.35, 1.05, 1.90, 9.8, 5.575, -2.5, brickTowerMat, true);

  // Crisp steel window frame casing (sill, top header, and non-overlapping vertical jambs) around open 2F breach window
  addDecoBox('rappel_win_sill', 0.44, 0.10, 1.98, 9.8, 3.16, -2.5, coverCharcoalMat);
  addDecoBox('rappel_win_header', 0.44, 0.10, 1.98, 9.8, 5.04, -2.5, coverCharcoalMat);
  addDecoBox('rappel_win_jamb_s', 0.44, 1.78, 0.10, 9.8, 4.10, -1.56, coverCharcoalMat);
  addDecoBox('rappel_win_jamb_n', 0.44, 1.78, 0.10, 9.8, 4.10, -3.44, coverCharcoalMat);

  // Brightly lit 2F interior room behind the breach window (floor, warm plaster walls, cover crate + target!)
  addStaticBox('rappel_tower_2f_floor', 4.2, 0.25, 8.0, 11.9, 3.025, -2.5, lightConcreteMat, true);
  addDecoBox('rappel_tower_2f_ceiling', 4.2, 0.25, 8.0, 11.9, 5.98, -2.5, ceilingMat);
  addStaticBox('rappel_tower_south_wall', 4.2, 6.0, 0.35, 11.9, 3.0, 1.5, warmRoomMat, true);
  addStaticBox('rappel_tower_north_wall', 4.2, 6.0, 0.35, 11.9, 3.0, -6.5, warmRoomMat, true);
  addDecoBox('rappel_tower_2f_back_wall', 0.30, 3.0, 8.0, 13.85, 4.5, -2.5, warmRoomMat);

  // Tactical wooden cover crate & interior 2F target dummy clearly visible when inverted rappelling!
  addStaticBox('rappel_2f_crate', 0.95, 0.85, 1.25, 12.2, 3.575, -1.7, woodCrateMat, true);
  addDecoBox('rappel_2f_led', 1.6, 0.08, 0.35, 11.8, 5.80, -2.5, fixtureGlowMat);

  const towerDummy = createTargetDummy(
    scene,
    'dummy_2f_tower',
    12,
    12.75,
    3.15,
    -2.9,
    shadowCasters,
    disposableMeshes,
    undefined,
    assetRegistry,
    'defender',
    'ads',
  );
  towerDummy.root.rotation.y = -Math.PI * 0.5;
  dummies.push(towerDummy);
  if (towerDummy.operatorRig) operatorRigs.push(towerDummy.operatorRig);
  registerDummyMeshes(towerDummy, dummyByMeshId);

  // Yellow tactical rappel facade stripes flanking the open 2F breach window
  addDecoBox('rappel_facade_marker_l', 0.08, 5.8, 0.16, 9.6, 2.9, -1.25, accentAmberMat);
  addDecoBox('rappel_facade_marker_r', 0.08, 5.8, 0.16, 9.6, 2.9, -3.75, accentAmberMat);
  addDecoBox('rappel_roof_parapet', 0.5, 0.4, 8.2, 9.8, 6.1, -2.5, steelMat);

  // Merge all static decorative buckets into 1 draw call per material
  let bucketIdx = 0;
  for (const [mat, list] of decoBuckets.entries()) {
    if (list.length === 1) {
      list[0].receiveShadows = mat !== fixtureGlowMat;
      list[0].isPickable = false;
      list[0].metadata = { isWorldCollider: false };
      disposableMeshes.push(list[0]);
    } else if (list.length > 1) {
      const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (merged) {
        merged.name = `range_deco_batch_${bucketIdx++}`;
        merged.material = mat;
        merged.receiveShadows = mat !== fixtureGlowMat;
        merged.isPickable = false;
        merged.metadata = { isWorldCollider: false };
        disposableMeshes.push(merged);
      }
    }
  }

  const rappelZones: RappelZone[] = [
    {
      id: 'range_rappel_tower',
      outwardNormal: new Vector3(-1, 0, 0),
      wallPoint: new Vector3(9.62, 0, -2.5),
      halfWidth: 3.4,
      minY: 0.1,
      maxY: 5.4,
      breachEntry: {
        center: new Vector3(9.62, 3.45, -2.5),
        insideLanding: new Vector3(11.1, 3.18, -2.5),
        halfWidth: 0.95,
        halfHeight: 1.1,
      },
    },
  ];

  // --- High-Contrast Clustered Interior Lighting (real light pools + bright target illumination) ---
  const lightSpecs: InteriorLightSpec[] = [
    {
      id: 'bay_spawn_light',
      position: new Vector3(0, 5.3, 4.2),
      color: new Color3(1.0, 0.96, 0.88),
      intensity: 1.35,
      range: 14,
    },
    {
      id: 'bay_5m_10m_light',
      position: new Vector3(-0.8, 5.2, -4.5),
      color: new Color3(0.88, 0.94, 1.0),
      intensity: 1.45,
      range: 14,
    },
    {
      id: 'bay_15m_calib_light',
      position: new Vector3(3.4, 4.6, -9.8),
      color: new Color3(1.0, 0.94, 0.82),
      intensity: 1.65,
      range: 13,
    },
    {
      id: 'bay_25m_light',
      position: new Vector3(0.5, 5.2, -20.5),
      color: new Color3(0.88, 0.95, 1.0),
      intensity: 1.4,
      range: 14,
    },
    {
      id: 'bay_40m_light',
      position: new Vector3(-0.5, 5.2, -35.0),
      color: new Color3(1.0, 0.90, 0.74),
      intensity: 1.6,
      range: 15,
    },
    {
      id: 'course_vault_light',
      position: new Vector3(-8.5, 4.8, -3.5),
      color: new Color3(1.0, 0.88, 0.70),
      intensity: 1.5,
      range: 12,
    },
    {
      id: 'course_tunnel_light',
      position: new Vector3(-8.5, 4.5, -11.8),
      color: new Color3(0.80, 0.92, 1.0),
      intensity: 1.45,
      range: 11,
    },
    {
      id: 'rappel_tower_2f_light',
      position: new Vector3(11.8, 5.35, -2.5),
      color: new Color3(1.0, 0.88, 0.66),
      intensity: 1.85,
      range: 11,
    },
    ...killhouse.lightSpecs,
  ];

  // Killhouse tactical dummies: one directly behind soft_wall_breach (wallbang test) and one below 2F vertical joists
  const killhouseDummiesSpec: Array<{
    id: string;
    label: string;
    dist: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    team: OperatorTeam;
    anim: OperatorAnimState;
  }> = [
    { id: 'dummy_wallbang', label: 'WALLBANG', dist: 18, x: 10.45, y: 0, z: -21.0, yaw: -Math.PI * 0.5, team: 'defender', anim: 'ads' },
    { id: 'dummy_vertical_1f', label: 'VERT 1F', dist: 22, x: 11.30, y: 0, z: -24.0, yaw: -Math.PI * 0.5, team: 'defender', anim: 'idle' },
  ];
  const indoorNoSunShadow: AbstractMesh[] = [];
  for (const kd of killhouseDummiesSpec) {
    const dummy = createTargetDummy(
      scene,
      kd.id,
      kd.dist,
      kd.x,
      kd.y,
      kd.z,
      indoorNoSunShadow,
      disposableMeshes,
      kd.label,
      assetRegistry,
      kd.team,
      kd.anim,
    );
    dummy.root.rotation.y = kd.yaw;
    dummies.push(dummy);
    if (dummy.operatorRig) operatorRigs.push(dummy.operatorRig);
    registerDummyMeshes(dummy, dummyByMeshId);
  }

  // Pre-allocate 3 pooled 9-body Havok ragdolls at boot (parked inactive underground) for zero mid-fight GC/allocation spikes!
  const ragdollPool: HumanoidRagdoll[] = [];
  for (let i = 0; i < MAX_ACTIVE_RAGDOLLS; i++) {
    ragdollPool.push(new HumanoidRagdoll(scene, i));
  }

  const removeRagdoll = (rag: HumanoidRagdoll) => {
    const idx = ragdolls.indexOf(rag);
    if (idx !== -1) ragdolls.splice(idx, 1);
    rag.deactivate();
  };

  let rangeDebugVisible = true;

  const setDummyVisualState = (dummy: TargetDummy, alive: boolean) => {
    dummy.headMesh.setEnabled(alive);
    dummy.headMesh.isPickable = alive;
    dummy.torsoMesh.setEnabled(alive);
    dummy.torsoMesh.isPickable = alive;
    for (const lm of dummy.limbMeshes) {
      lm.setEnabled(alive);
      lm.isPickable = alive;
    }
    dummy.operatorRig?.setVisible(alive);
    dummy.signMesh.setEnabled(alive && rangeDebugVisible);
    dummy.statusBarMesh.setEnabled(alive && rangeDebugVisible);
    for (const child of dummy.root.getChildMeshes(true)) {
      if (child.metadata?.isContactAo) {
        child.setEnabled(alive);
      }
    }
  };

  const setRangeDebugOverlaysVisible = (visible: boolean) => {
    rangeDebugVisible = visible;
    for (const d of dummies) {
      d.signMesh.setEnabled(d.alive && visible);
      d.statusBarMesh.setEnabled(d.alive && visible);
    }
  };

  const eliminateDummy = (
    dummy: TargetDummy,
    zone: HitZone,
    impulseDir: Vector3,
    impulseStrength: number,
  ) => {
    dummy.alive = false;
    dummy.hp = 0;
    const isKillhouseDummy = dummy.id === 'dummy_wallbang' || dummy.id === 'dummy_vertical_1f';
    dummy.respawnTimer = isKillhouseDummy ? 8.5 : 3.2;
    setDummyVisualState(dummy, false);

    // Replace previous ragdoll on this dummy & recycle from the pre-allocated pool (zero PhysicsAggregate churn!)
    if (dummy.activeRagdoll) {
      removeRagdoll(dummy.activeRagdoll);
      dummy.activeRagdoll = null;
    }
    let rag = ragdollPool.find((r) => !r.isActive());
    if (!rag) {
      rag = ragdolls.shift()!;
      for (const d of dummies) {
        if (d.activeRagdoll === rag) d.activeRagdoll = null;
      }
      rag.deactivate();
    }

    rag.activate({
      id: `${dummy.id}_${Date.now()}`,
      footPosition: dummy.root.position.clone(),
      yawRad: dummy.root.rotation.y,
      team: dummy.operatorRig?.team ?? 'defender',
      hitZone: zone,
      impulseDir: impulseDir.lengthSquared() > 1e-5 ? impulseDir.normalize() : new Vector3(0, 0, -1),
      impulseStrength,
    });
    dummy.activeRagdoll = rag;
    ragdolls.push(rag);
  };

  // --- Hit Registration Handler for Multi-Zone Dummies ---
  const hitHandler: TargetHitHandler = {
    onBulletHit: (
      mesh: AbstractMesh,
      zone: HitZone,
      damage: number,
      _distance: number,
      _point: Vector3,
      direction: Vector3,
      _wallbang?: boolean,
      impulseStrength = 18,
    ) => {
      const dummy = dummyByMeshId.get(mesh.uniqueId);
      if (!dummy || !dummy.alive) return null;

      dummy.hp = Math.max(0, dummy.hp - damage);
      const killed = dummy.hp <= 0;
      if (killed) {
        eliminateDummy(dummy, zone, direction.clone(), impulseStrength);
      } else {
        const ratio = dummy.hp / dummy.maxHp;
        dummy.statusBarMat.emissiveColor = new Color3(1 - ratio, ratio * 0.85, 0.18);
      }

      return { targetId: dummy.id, killed };
    },
  };

  let blastEliminationHandler: ((targetId: string, distanceM: number) => void) | null = null;
  const setBlastEliminationHandler = (
    cb: ((targetId: string, distanceM: number) => void) | null,
  ) => {
    blastEliminationHandler = cb;
  };

  // Explosive splash targets for Frag/Impact/Breach/Thermite shockwaves
  const blastTargets: BlastableTarget[] = dummies.map((dummy) => ({
    id: dummy.id,
    getWorldPosition: () => dummy.torsoWorldCenter.clone(),
    isAlive: () => dummy.alive,
    applyBlastDamage: (damage: number, blastOrigin: Vector3, impulseStrength: number) => {
      if (!dummy.alive) return;
      dummy.hp = Math.max(0, dummy.hp - damage);
      if (dummy.hp <= 0) {
        const dist = Vector3.Distance(blastOrigin, dummy.torsoWorldCenter);
        const dir = dummy.torsoWorldCenter.subtract(blastOrigin);
        dir.y = Math.max(0.25, dir.y + 0.35);
        eliminateDummy(dummy, 'torso', dir.normalize(), impulseStrength);
        blastEliminationHandler?.(dummy.id, dist);
      } else {
        const ratio = dummy.hp / dummy.maxHp;
        dummy.statusBarMat.emissiveColor = new Color3(1 - ratio, ratio * 0.85, 0.18);
      }
    },
  }));

  const setDummyArmorHp = (hp: 100 | 110 | 125) => {
    for (const d of dummies) {
      d.maxHp = hp;
      d.hp = hp;
      d.alive = true;
      d.respawnTimer = 0;
      if (d.activeRagdoll) {
        removeRagdoll(d.activeRagdoll);
        d.activeRagdoll = null;
      }
      setDummyVisualState(d, true);
      d.statusBarMat.emissiveColor = new Color3(0.24, 0.88, 0.5);
    }
  };

  const acousticGraph = createFiringRangeAcousticGraph();
  killhouse.syncAcousticPortals(acousticGraph);

  const mapCameras: MapCctvFeedSpec[] = [
    {
      id: 'cctv_killhouse_hall',
      label: 'CAM 01 · KILLHOUSE ENTRY HALL',
      position: new Vector3(5.35, 2.42, -18.75),
      lookTarget: new Vector3(8.5, 1.35, -23.5),
    },
    {
      id: 'cctv_range_east',
      label: 'CAM 02 · FIRING RANGE LANE',
      position: new Vector3(4.55, 3.45, -18.80),
      lookTarget: new Vector3(-0.8, 1.35, -9.0),
    },
    {
      id: 'cctv_site_a_breach',
      label: 'CAM 03 · BOMB SITE A BREACH ROOM',
      position: new Vector3(13.20, 2.55, -18.60),
      lookTarget: new Vector3(9.4, 1.15, -22.5),
    },
  ];

  let killcamVictimTargetId: string | null = null;

  const setKillcamVictimVisual = (targetId: string | null, showAlivePose: boolean) => {
    // Restore previous override first if clearing or changing target
    if (killcamVictimTargetId && killcamVictimTargetId !== targetId) {
      const prev = dummies.find((d) => d.id === killcamVictimTargetId);
      if (prev) {
        setDummyVisualState(prev, prev.alive);
        prev.activeRagdoll?.setMeshesVisible(!prev.alive);
      }
    }
    killcamVictimTargetId = targetId;
    if (!targetId) return;

    const target = dummies.find((d) => d.id === targetId);
    if (!target) return;
    if (showAlivePose) {
      // Restore standing combat-ready 3P operator rig in killer's ADS sightline & hide post-death ragdoll
      target.operatorRig?.setVisible(true);
      target.operatorRig?.playState('ads', true);
      target.activeRagdoll?.setMeshesVisible(false);
    } else {
      // At lethal impact moment -> drop into post-elimination ragdoll!
      target.operatorRig?.setVisible(false);
      target.activeRagdoll?.setMeshesVisible(true);
    }
  };

  const getActiveVaultZones = (): VaultZone[] => [...vaultZones, ...killhouse.getDynamicVaultZones()];

  let autoRespawnEnabled = true;

  const setAutoRespawnEnabled = (enabled: boolean) => {
    autoRespawnEnabled = enabled;
  };

  const resetForNewRound = () => {
    killcamVictimTargetId = null;
    killhouse.resetForNewRound();
    for (const d of dummies) {
      d.alive = true;
      d.hp = d.maxHp;
      d.respawnTimer = 0;
      if (d.activeRagdoll) {
        removeRagdoll(d.activeRagdoll);
        d.activeRagdoll = null;
      }
      setDummyVisualState(d, true);
      d.statusBarMat.emissiveColor = new Color3(0.24, 0.88, 0.5);
    }
    killhouse.syncAcousticPortals(acousticGraph);
  };

  const update = (dt: number, cameraPos?: Vector3) => {
    killhouse.update(dt, cameraPos);
    killhouse.syncAcousticPortals(acousticGraph);
    for (let i = ragdolls.length - 1; i >= 0; i--) {
      ragdolls[i].update(dt);
    }
    for (const d of dummies) {
      if (autoRespawnEnabled && !d.alive && d.id !== killcamVictimTargetId) {
        d.respawnTimer -= dt;
        if (d.respawnTimer <= 0) {
          d.alive = true;
          d.hp = d.maxHp;
          if (d.activeRagdoll) {
            removeRagdoll(d.activeRagdoll);
            d.activeRagdoll = null;
          }
          setDummyVisualState(d, true);
          d.statusBarMat.emissiveColor = new Color3(0.24, 0.88, 0.5);
        }
      }
    }
  };

  return {
    spawnFootPos: new Vector3(0, 0.02, 4.0),
    spawnYawRad: 0,
    calibBullseyeWorld,
    lightSpecs,
    shadowCasters,
    vaultZones,
    getActiveVaultZones,
    rappelZones,
    dummies,
    operatorRigs,
    editedStaticProps,
    killhouse,
    acousticGraph,
    mapCameras,
    ragdolls,
    blastTargets,
    hitHandler,
    setBlastEliminationHandler,
    setDummyArmorHp,
    setAutoRespawnEnabled,
    setRangeDebugOverlaysVisible,
    setKillcamVictimVisual,
    resetForNewRound,
    update,
    dispose: () => {
      for (const r of ragdollPool) r.dispose();
      ragdollPool.length = 0;
      ragdolls.length = 0;
      for (const rig of operatorRigs) rig.dispose();
      for (const sp of editedStaticProps) sp.dispose();
      killhouse.dispose();
      for (const agg of aggregates) agg.dispose();
      for (const m of disposableMeshes) m.dispose();
      for (const d of dummies) d.root.dispose();
    },
  };
}

/**
 * Pure convex Room-Portal Acoustic Graph for the Firing Range + 2-Story Killhouse Wing.
 * Sound occlusion & low-pass filtering update dynamically as barricades, soft walls,
 * glass partitions, hatches, and vertical floors are breached.
 */
export function createFiringRangeAcousticGraph(): PortalAcousticGraph {
  return new PortalAcousticGraph(
    [
      {
        id: 'kh_entry',
        calloutName: 'KILLHOUSE ENTRY',
        floor: '1F',
        min: [5.0, 0.0, -30.0],
        max: [8.8, 2.95, -18.0],
        surface: 'concrete',
      },
      {
        id: 'kh_site_a',
        calloutName: 'BOMB SITE A — BREACH ROOM',
        floor: '1F',
        min: [8.8, 0.0, -25.4],
        max: [13.6, 2.95, -18.0],
        surface: 'wood',
      },
      {
        id: 'kh_site_b',
        calloutName: 'BOMB SITE B — DARKROOM OFFICE',
        floor: '1F',
        min: [8.8, 0.0, -30.0],
        max: [13.6, 2.95, -25.4],
        surface: 'tile',
      },
      {
        id: 'kh_2f_catwalk',
        calloutName: 'KILLHOUSE 2F CATWALK',
        floor: '2F',
        min: [5.0, 2.95, -30.0],
        max: [13.6, 6.2, -18.0],
        surface: 'metal',
      },
      {
        id: 'rappel_2f_room',
        calloutName: 'RAPPEL TOWER 2F',
        floor: '2F',
        min: [9.7, 3.0, -6.5],
        max: [14.0, 6.1, 1.5],
        surface: 'wood',
      },
      {
        id: 'range_hall',
        calloutName: 'FIRING RANGE HALL',
        floor: '1F',
        min: [-14.2, 0.0, -46.2],
        max: [14.2, 6.4, 12.2],
        surface: 'concrete',
      },
    ],
    [
      {
        id: 'portal_barricade_entry',
        roomA: 'range_hall',
        roomB: 'kh_entry',
        position: [5.0, 1.1, -21.0],
        kind: 'barricade',
        openness: 0.0,
      },
      {
        id: 'portal_vent_west',
        roomA: 'range_hall',
        roomB: 'kh_entry',
        position: [5.0, 0.2, -19.15],
        kind: 'vent',
        openness: 0.35,
      },
      {
        id: 'portal_vent_site_a',
        roomA: 'range_hall',
        roomB: 'kh_site_a',
        position: [9.8, 0.2, -18.0],
        kind: 'vent',
        openness: 0.35,
      },
      {
        id: 'portal_soft_wall_breach',
        roomA: 'kh_entry',
        roomB: 'kh_site_a',
        position: [8.8, 1.2, -21.0],
        kind: 'soft_wall',
        openness: 0.0,
      },
      {
        id: 'portal_soft_wall_reinforced',
        roomA: 'kh_entry',
        roomB: 'kh_site_a',
        position: [8.8, 1.2, -23.76],
        kind: 'soft_wall',
        openness: 0.0,
      },
      {
        id: 'portal_glass_office',
        roomA: 'kh_entry',
        roomB: 'kh_site_b',
        position: [8.8, 1.6, -26.7],
        kind: 'window',
        openness: 0.06,
      },
      {
        id: 'portal_north_doorway',
        roomA: 'kh_entry',
        roomB: 'kh_site_b',
        position: [8.8, 1.1, -28.85],
        kind: 'door',
        openness: 1.0,
      },
      {
        id: 'portal_site_split_door',
        roomA: 'kh_site_a',
        roomB: 'kh_site_b',
        position: [12.7, 1.1, -25.4],
        kind: 'door',
        openness: 1.0,
      },
      {
        id: 'portal_hatch_2f',
        roomA: 'kh_site_a',
        roomB: 'kh_2f_catwalk',
        position: [12.2, 3.1, -20.6],
        kind: 'hatch',
        openness: 0.0,
      },
      {
        id: 'portal_vfloor_2f',
        roomA: 'kh_site_a',
        roomB: 'kh_2f_catwalk',
        position: [11.3, 3.1, -24.0],
        kind: 'soft_wall',
        openness: 0.0,
      },
      {
        id: 'portal_ramp_2f',
        roomA: 'range_hall',
        roomB: 'kh_2f_catwalk',
        position: [11.7, 3.1, -17.9],
        kind: 'open',
        openness: 1.0,
      },
      {
        id: 'portal_rappel_window',
        roomA: 'range_hall',
        roomB: 'rappel_2f_room',
        position: [9.8, 4.1, -2.5],
        kind: 'window',
        openness: 1.0,
      },
    ],
  );
}

function registerDummyMeshes(dummy: TargetDummy, map: Map<number, TargetDummy>): void {
  map.set(dummy.headMesh.uniqueId, dummy);
  map.set(dummy.torsoMesh.uniqueId, dummy);
  for (const lm of dummy.limbMeshes) {
    map.set(lm.uniqueId, dummy);
  }
}

function createTargetDummy(
  scene: Scene,
  id: string,
  dist: number,
  x: number,
  baseY: number,
  z: number,
  shadowCasters: AbstractMesh[],
  disposables: AbstractMesh[],
  customLabel?: string,
  assetRegistry?: TacticalAssetRegistry,
  team: OperatorTeam = 'defender',
  initialAnim: OperatorAnimState = 'idle',
): TargetDummy {
  const root = new TransformNode(`target_${id}`, scene);
  root.position.set(x, baseY, z);

  const standMat = makePbr(scene, `${id}_stand_mat`, [0.14, 0.16, 0.19], 0.48, 0.72);
  const torsoMat = makePbr(scene, `${id}_torso_mat`, [0.18, 0.34, 0.52], 0.58, 0.16);
  const headMat = makePbr(scene, `${id}_head_mat`, [0.94, 0.34, 0.20], 0.42, 0.10);
  const limbMat = makePbr(scene, `${id}_limb_mat`, [0.24, 0.27, 0.32], 0.70, 0.12);

  const base = MeshBuilder.CreateBox(`${id}_base`, { width: 0.75, height: 0.08, depth: 0.55 }, scene);
  base.position.set(0, 0.04, 0);
  base.parent = root;
  base.material = standMat;
  base.isPickable = false;
  disposables.push(base);

  const legL = MeshBuilder.CreateBox(`${id}_leg_l`, { width: 0.16, height: 0.78, depth: 0.16 }, scene);
  legL.position.set(-0.13, 0.47, 0);
  legL.material = limbMat;

  const legR = MeshBuilder.CreateBox(`${id}_leg_r`, { width: 0.16, height: 0.78, depth: 0.16 }, scene);
  legR.position.set(0.13, 0.47, 0);
  legR.material = limbMat;

  const armL = MeshBuilder.CreateBox(`${id}_arm_l`, { width: 0.12, height: 0.56, depth: 0.13 }, scene);
  armL.position.set(-0.29, 1.16, 0);
  armL.material = limbMat;

  const armR = MeshBuilder.CreateBox(`${id}_arm_r`, { width: 0.12, height: 0.56, depth: 0.13 }, scene);
  armR.position.set(0.29, 1.16, 0);
  armR.material = limbMat;

  const mergedLimbs = Mesh.MergeMeshes([legL, legR, armL, armR], true, true, undefined, false, false)!;
  mergedLimbs.name = `${id}_limbs`;
  mergedLimbs.parent = root;
  mergedLimbs.material = limbMat;
  mergedLimbs.metadata = { hitZone: 'limb' as HitZone, targetId: id, isWorldCollider: false };
  disposables.push(mergedLimbs);

  const torso = MeshBuilder.CreateBox(`${id}_torso`, { width: 0.44, height: 0.62, depth: 0.22 }, scene);
  torso.position.set(0, 1.17, 0);
  torso.parent = root;
  torso.material = torsoMat;
  torso.metadata = { hitZone: 'torso' as HitZone, targetId: id, isWorldCollider: false };
  disposables.push(torso);

  const head = MeshBuilder.CreateBox(`${id}_head`, { width: 0.22, height: 0.25, depth: 0.22 }, scene);
  head.position.set(0, 1.64, 0);
  head.parent = root;
  head.material = headMat;
  head.metadata = { hitZone: 'head' as HitZone, targetId: id, isWorldCollider: false };
  disposables.push(head);

  // Mount real edited Sketchfab 3P rigged operator driven by Babylon.js 9 AnimatorAvatar!
  let operatorRig: TacticalOperatorRig | null = null;
  const assetKey = team === 'attacker' ? 'operators/op_attacker_base.glb' : 'operators/op_defender_base.glb';
  if (assetRegistry && assetRegistry.hasContainer(assetKey)) {
    operatorRig = new TacticalOperatorRig(scene, assetRegistry, {
      id,
      team,
      parent: root,
      initialState: initialAnim,
    });
    // Canonical glTF operators face -Z; rotate 180 deg around Y so range dummies face +Z toward shooter!
    operatorRig.root.rotation.y = Math.PI;
    // Register edited 3P operator body + held 3P rifle as directional shadow casters!
    for (const sm of operatorRig.getAllShadowMeshes()) {
      shadowCasters.push(sm);
    }
    // Keep precision hitboxes active & pickable while hiding greybox visuals (saves draw calls!)
    base.isVisible = false;
    mergedLimbs.isVisible = false;
    torso.isVisible = false;
    head.isVisible = false;
  } else {
    shadowCasters.push(mergedLimbs, torso, head);
  }

  // Grounded soft radial contact-AO shadow disc directly beneath operator's boots!
  disposables.push(
    createContactAoQuad(scene, `${id}_contact_ao`, {
      width: 0.88,
      depth: 0.78,
      x: 0,
      y: 0.008,
      z: 0,
      parent: root,
    }),
  );

  const statusBarMat = new StandardMaterial(`${id}_status_mat`, scene);
  statusBarMat.emissiveColor = new Color3(0.24, 0.88, 0.5);
  statusBarMat.disableLighting = true;
  const statusBar = MeshBuilder.CreateBox(`${id}_status`, { width: 0.44, height: 0.05, depth: 0.04 }, scene);
  statusBar.position.set(0, 1.92, 0);
  statusBar.parent = root;
  statusBar.material = statusBarMat;
  statusBar.isPickable = false;
  disposables.push(statusBar);

  const signTex = new DynamicTexture(`${id}_sign_tex`, { width: 320, height: 112 }, scene, true);
  signTex.anisotropicFilteringLevel = 8;
  const sctx = signTex.getContext() as CanvasRenderingContext2D;
  sctx.fillStyle = '#0d121a';
  sctx.fillRect(0, 0, 320, 112);
  sctx.strokeStyle = team === 'attacker' ? '#38bdf8' : '#eba834';
  sctx.lineWidth = 8;
  sctx.strokeRect(5, 5, 310, 102);
  sctx.fillStyle = '#f8fafc';
  sctx.font = 'bold 52px monospace';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText(customLabel ?? (id === 'dummy_2f_tower' ? '2F ROOM' : `${dist}M`), 160, 58);
  signTex.update(true);

  const signMat = new StandardMaterial(`${id}_sign_mat`, scene);
  signMat.emissiveTexture = signTex;
  signMat.disableLighting = true;
  signMat.backFaceCulling = true;
  const sign = MeshBuilder.CreatePlane(`${id}_sign`, { width: 0.72, height: 0.25 }, scene);
  sign.position.set(0, 2.22, 0);
  sign.parent = root;
  sign.material = signMat;
  sign.isPickable = false;
  disposables.push(sign);

  return {
    id,
    distanceMeters: dist,
    root,
    maxHp: 110,
    hp: 110,
    alive: true,
    respawnTimer: 0,
    baseMesh: base,
    headMesh: head,
    torsoMesh: torso,
    limbMeshes: [mergedLimbs],
    statusBarMesh: statusBar,
    signMesh: sign,
    statusBarMat,
    headWorldCenter: new Vector3(x, baseY + 1.64, z),
    torsoWorldCenter: new Vector3(x, baseY + 1.17, z),
    activeRagdoll: null,
    operatorRig,
  };
}

function createRangeFloorTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('range_floor_tex', { width: 1024, height: 1024 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = '#222730';
  ctx.fillRect(0, 0, 1024, 1024);

  // Darker recessed concrete tile grid for clear floor depth cues
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 1024; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }

  // Painted yellow range distance lines
  ctx.strokeStyle = 'rgba(235, 168, 52, 0.50)';
  ctx.lineWidth = 5;
  for (let y = 128; y < 1024; y += 192) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }

  tex.update();
  tex.uScale = 2;
  tex.vScale = 4;
  return tex;
}

function createCalibrationMaterial(scene: Scene): PBRMaterial {
  const tex = new DynamicTexture('recoil_calib_tex', { width: 512, height: 512 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = '#e8e3d6';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(25, 30, 38, 0.24)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const cx = 256;
  const cy = 280;
  const rings = [160, 120, 80, 40];
  for (let i = 0; i < rings.length; i++) {
    ctx.strokeStyle = i === rings.length - 1 ? '#d43a2f' : '#202630';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, rings[i], 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#d43a2f';
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#181c22';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('RECOIL CALIBRATION // 15M', 256, 46);
  tex.update(true);

  const mat = new PBRMaterial('recoil_calib_mat', scene);
  mat.albedoTexture = tex;
  mat.roughness = 0.85;
  mat.metallic = 0.0;
  mat.emissiveColor = new Color3(0.08, 0.08, 0.075);
  mat.backFaceCulling = false;
  mat.twoSidedLighting = true;
  mat.usePhysicalLightFalloff = false;
  return mat;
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
