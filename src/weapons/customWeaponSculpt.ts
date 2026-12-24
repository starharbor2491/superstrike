import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Material } from '@babylonjs/core/Materials/material';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { WeaponId } from './weaponData';

/**
 * All 20 firearms and tactical melee weapons now ship as real Blender-surgerized
 * CC-BY Sketchfab GLB models under public/assets/weapons/. This fallback set stays
 * empty so every weapon & knife renders its authentic Meshopt+WebP GLB asset.
 */
export const CUSTOM_SCULPTED_WEAPONS: ReadonlySet<WeaponId> = new Set<WeaponId>();

export interface SculptedWeaponSockets {
  boltCarrier: TransformNode;
  chargingHandle: TransformNode;
  magazine: TransformNode;
  trigger: TransformNode;
  muzzleSocket: TransformNode;
  ejectionPort: TransformNode;
  opticRailSocket: TransformNode;
  underbarrelSocket: TransformNode;
  rightHandGripPos: Vector3;
  leftHandGripPos: Vector3;
  /** Optional twin articulated butterfly-knife handles for flip-draw / inspect animations. */
  balisongHandleL?: TransformNode;
  balisongHandleR?: TransformNode;
}

export interface SculptedWeaponMaterials {
  receiverMat: Material;
  steelMat: Material;
  polymerMat: Material;
  accentMat: Material;
  bladeMat?: Material;
  brassMat?: Material;
}

interface BladeStation {
  /** Spine edge point (Y, Z) in meters (dorsal back of blade). */
  spineY: number;
  spineZ: number;
  /** Cutting edge point (Y, Z) in meters (razor edge of blade). */
  edgeY: number;
  edgeZ: number;
  /** Half-thickness at spine/mid ridge (X half-width in meters). */
  halfThick: number;
  /** Fraction [0..1] from spine toward edge where the beveled grind ridge sits. */
  ridgeFrac?: number;
}

/**
 * Builds a watertight smooth-swept CNC-ground metallic blade with crisp bevel facets
 * (6-point faceted bevel profile per station: spine-L, ridge-L, sharp cutting edge,
 * ridge-R, spine-R, closed at root and tip) — ZERO blocky box segments!
 */
function createLoftedBladeMesh(
  name: string,
  stations: BladeStation[],
  scene: Scene,
): Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const n = stations.length;
  // 6 ring vertices per station around the cross-section:
  // 0: spine center-top, 1: spine-R, 2: ridge-R, 3: razor edge, 4: ridge-L, 5: spine-L
  const ringPts = 6;
  for (let i = 0; i < n; i++) {
    const s = stations[i];
    const u = n > 1 ? i / (n - 1) : 0;
    const rf = s.ridgeFrac ?? 0.42;
    const ry = s.spineY + (s.edgeY - s.spineY) * rf;
    const rz = s.spineZ + (s.edgeZ - s.spineZ) * rf;
    const ht = s.halfThick;
    const spineHt = ht * 0.78;
    const edgeHt = Math.max(0.00018, ht * 0.08);

    const ring: Array<[number, number, number, number]> = [
      [0, s.spineY, s.spineZ, 0.0],
      [spineHt, s.spineY, s.spineZ, 0.18],
      [ht, ry, rz, 0.48],
      [edgeHt * 0.0, s.edgeY, s.edgeZ, 1.0],
      [-ht, ry, rz, 0.48],
      [-spineHt, s.spineY, s.spineZ, 0.18],
    ];
    for (let k = 0; k < ringPts; k++) {
      positions.push(ring[k][0], ring[k][1], ring[k][2]);
      uvs.push(u, ring[k][3]);
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const a0 = i * ringPts;
    const b0 = (i + 1) * ringPts;
    for (let k = 0; k < ringPts; k++) {
      const kn = (k + 1) % ringPts;
      // Right-handed outward winding
      indices.push(a0 + k, b0 + k, b0 + kn);
      indices.push(a0 + k, b0 + kn, a0 + kn);
    }
  }

  // Cap start station (i = 0)
  for (let k = 1; k < ringPts - 1; k++) {
    indices.push(0, k + 1, k);
  }
  // Cap end station (i = n - 1)
  const last0 = (n - 1) * ringPts;
  for (let k = 1; k < ringPts - 1; k++) {
    indices.push(last0, last0 + k, last0 + k + 1);
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);

  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.applyToMesh(mesh, false);
  return mesh;
}

interface GripStation {
  topY: number;
  topZ: number;
  botY: number;
  botZ: number;
  halfWidth: number;
}

/**
 * Builds a smooth contoured ergonomic G10/polymer handle swept along curved top/bottom profiles
 * with an 8-point chamfered oval cross-section (organic ergonomic silhouette, zero stepped blocks!).
 */
function createLoftedGripMesh(
  name: string,
  stations: GripStation[],
  scene: Scene,
): Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringPts = 8;
  const n = stations.length;

  for (let i = 0; i < n; i++) {
    const s = stations[i];
    const u = n > 1 ? i / (n - 1) : 0;
    const cy = (s.topY + s.botY) * 0.5;
    const cz = (s.topZ + s.botZ) * 0.5;
    const dy = (s.topY - s.botY) * 0.5;
    const dz = (s.topZ - s.botZ) * 0.5;
    const hw = s.halfWidth;

    for (let k = 0; k < ringPts; k++) {
      const ang = (k / ringPts) * Math.PI * 2;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);
      const x = sinA * hw;
      const y = cy + cosA * dy;
      const z = cz + cosA * dz;
      positions.push(x, y, z);
      uvs.push(u, k / ringPts);
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const a0 = i * ringPts;
    const b0 = (i + 1) * ringPts;
    for (let k = 0; k < ringPts; k++) {
      const kn = (k + 1) % ringPts;
      indices.push(a0 + k, b0 + k, b0 + kn);
      indices.push(a0 + k, b0 + kn, a0 + kn);
    }
  }
  for (let k = 1; k < ringPts - 1; k++) {
    indices.push(0, k + 1, k);
  }
  const last0 = (n - 1) * ringPts;
  for (let k = 1; k < ringPts - 1; k++) {
    indices.push(last0, last0 + k, last0 + k + 1);
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.applyToMesh(mesh, false);
  return mesh;
}

/**
 * High-detail multi-part CNC sculpted weapon & tactical knife geometry builder
 * shared seamlessly by both 1P `FirstPersonViewmodel` and 3D `GunsmithShowcaseRig`.
 * Right-handed metric coordinates (+X right, +Y up, -Z forward muzzle/tip).
 */
export function buildCustomSculptedWeapon(
  scene: Scene,
  weaponId: WeaponId,
  parent: TransformNode,
  mats: SculptedWeaponMaterials,
  registerMesh: (mesh: AbstractMesh, targetParent: TransformNode, mat: Material) => void,
): SculptedWeaponSockets {
  const mkSocket = (name: string, x: number, y: number, z: number): TransformNode => {
    const n = new TransformNode(name, scene);
    n.parent = parent;
    n.position.set(x, y, z);
    return n;
  };

  // Batch static pieces per material on a given TransformNode so draw calls stay ultra-lean!
  const makeBatcher = (targetParent: TransformNode, prefix: string) => {
    const buckets = new Map<Material, Mesh[]>();
    const push = (mesh: Mesh, mat: Material): void => {
      let arr = buckets.get(mat);
      if (!arr) {
        arr = [];
        buckets.set(mat, arr);
      }
      arr.push(mesh);
    };
    const flush = (): void => {
      let idx = 0;
      buckets.forEach((list, mat) => {
        if (list.length === 1) {
          registerMesh(list[0], targetParent, mat);
        } else if (list.length > 1) {
          for (const m of list) m.bakeCurrentTransformIntoVertices();
          const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
          if (merged) {
            merged.name = `${prefix}_b${idx++}`;
            registerMesh(merged, targetParent, mat);
          }
        }
      });
      buckets.clear();
    };
    return { push, flush };
  };

  const bladeMat = mats.bladeMat ?? mats.steelMat;
  const brassMat = mats.brassMat ?? mats.accentMat;

  // =========================================================================
  // 1. AWM .338 LAPUA BOLT-ACTION SNIPER RIFLE
  // =========================================================================
  if (weaponId === 'awm_338') {
    const body = makeBatcher(parent, 'awm_body');

    // Accuracy International contoured thumbhole tactical chassis (beveled multi-piece profile)
    const chassisMid = MeshBuilder.CreateBox('awm_chassis_mid', { width: 0.044, height: 0.052, depth: 0.34 }, scene);
    chassisMid.position.set(0, -0.008, -0.09);
    body.push(chassisMid, mats.receiverMat);

    // Upper & lower bevel chamfers on chassis sides (breaks sharp brick silhouette!)
    const chassisBevelTop = MeshBuilder.CreateBox('awm_bevel_t', { width: 0.036, height: 0.014, depth: 0.32 }, scene);
    chassisBevelTop.position.set(0, 0.020, -0.09);
    body.push(chassisBevelTop, mats.receiverMat);

    // Tapered free-float forend chassis with recessed dark steel M-LOK ventilation slots
    const forend = MeshBuilder.CreateBox('awm_forend', { width: 0.040, height: 0.038, depth: 0.27 }, scene);
    forend.position.set(0, -0.006, -0.365);
    body.push(forend, mats.receiverMat);

    for (let slot = 0; slot < 4; slot++) {
      const vent = MeshBuilder.CreateBox(`awm_vent_${slot}`, { width: 0.0425, height: 0.011, depth: 0.032 }, scene);
      vent.position.set(0, -0.004, -0.275 - slot * 0.052);
      body.push(vent, mats.polymerMat);
    }

    // Thumbhole rear stock frame (contoured upper spine, rear bridge, lower bag-rider toe, adjustable cheek riser)
    const stockTop = MeshBuilder.CreateBox('awm_stock_top', { width: 0.036, height: 0.028, depth: 0.24 }, scene);
    stockTop.position.set(0, -0.004, 0.19);
    body.push(stockTop, mats.receiverMat);

    const stockLower = MeshBuilder.CreateBox('awm_stock_low', { width: 0.032, height: 0.022, depth: 0.21 }, scene);
    stockLower.position.set(0, -0.072, 0.20);
    stockLower.rotation.x = -0.10;
    body.push(stockLower, mats.receiverMat);

    const stockRearWeb = MeshBuilder.CreateBox('awm_stock_web', { width: 0.034, height: 0.082, depth: 0.044 }, scene);
    stockRearWeb.position.set(0, -0.042, 0.286);
    body.push(stockRearWeb, mats.receiverMat);

    const cheekRiser = MeshBuilder.CreateCylinder('awm_cheek', { diameter: 0.042, height: 0.118, tessellation: 14 }, scene);
    cheekRiser.rotation.x = Math.PI * 0.5;
    cheekRiser.scaling.set(0.95, 1.0, 0.55);
    cheekRiser.position.set(0, 0.019, 0.20);
    body.push(cheekRiser, mats.polymerMat);

    for (const kz of [0.168, 0.228]) {
      const wheel = MeshBuilder.CreateCylinder(`awm_knob_${kz}`, { diameter: 0.013, height: 0.044, tessellation: 10 }, scene);
      wheel.rotation.z = Math.PI * 0.5;
      wheel.position.set(0, 0.002, kz);
      body.push(wheel, mats.steelMat);
    }

    const buttpad = MeshBuilder.CreateBox('awm_buttpad', { width: 0.038, height: 0.108, depth: 0.022 }, scene);
    buttpad.position.set(0, -0.036, 0.315);
    body.push(buttpad, mats.polymerMat);

    const grip = MeshBuilder.CreateBox('awm_grip', { width: 0.031, height: 0.090, depth: 0.038 }, scene);
    grip.position.set(0, -0.058, 0.064);
    grip.rotation.x = 0.24;
    body.push(grip, mats.polymerMat);

    const triggerGuard = MeshBuilder.CreateBox('awm_tguard', { width: 0.018, height: 0.005, depth: 0.054 }, scene);
    triggerGuard.position.set(0, -0.056, 0.012);
    body.push(triggerGuard, mats.steelMat);

    // Machined cylindrical steel action receiver + barrel nut + notched MIL-STD-1913 Picatinny rail
    const action = MeshBuilder.CreateCylinder('awm_action', { diameter: 0.039, height: 0.23, tessellation: 18 }, scene);
    action.rotation.x = Math.PI * 0.5;
    action.position.set(0, 0.021, -0.085);
    body.push(action, mats.steelMat);

    const barrelNut = MeshBuilder.CreateCylinder('awm_bnut', { diameter: 0.034, height: 0.036, tessellation: 14 }, scene);
    barrelNut.rotation.x = Math.PI * 0.5;
    barrelNut.position.set(0, 0.021, -0.215);
    body.push(barrelNut, mats.accentMat);

    const rail = MeshBuilder.CreateBox('awm_rail', { width: 0.022, height: 0.008, depth: 0.28 }, scene);
    rail.position.set(0, 0.042, -0.10);
    body.push(rail, mats.steelMat);
    for (let r = 0; r < 10; r++) {
      const lug = MeshBuilder.CreateBox(`awm_lug_${r}`, { width: 0.0235, height: 0.0032, depth: 0.010 }, scene);
      lug.position.set(0, 0.0462, 0.022 - r * 0.025);
      body.push(lug, mats.polymerMat);
    }

    // Free-floated heavy fluted match-grade .338 barrel
    const barrel = MeshBuilder.CreateCylinder(
      'awm_barrel',
      { diameterTop: 0.025, diameterBottom: 0.0185, height: 0.52, tessellation: 18 },
      scene,
    );
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.021, -0.45);
    body.push(barrel, mats.steelMat);

    // Fluting accent ribs along barrel exterior
    for (let k = 0; k < 6; k++) {
      const ang = (k * Math.PI) / 3;
      const flute = MeshBuilder.CreateBox(`awm_flute_${k}`, { width: 0.0026, height: 0.0026, depth: 0.35 }, scene);
      flute.position.set(Math.cos(ang) * 0.0108, 0.021 + Math.sin(ang) * 0.0108, -0.47);
      body.push(flute, mats.polymerMat);
    }

    // Folded tactical Harris bipod mount & legs under forend
    const bipodBase = MeshBuilder.CreateBox('awm_bipod_base', { width: 0.036, height: 0.018, depth: 0.042 }, scene);
    bipodBase.position.set(0, -0.031, -0.445);
    body.push(bipodBase, mats.steelMat);
    for (const sx of [-0.024, 0.024]) {
      const leg = MeshBuilder.CreateCylinder(`awm_bipod_${sx}`, { diameter: 0.010, height: 0.19, tessellation: 10 }, scene);
      leg.rotation.x = Math.PI * 0.5 + 0.04;
      leg.position.set(sx, -0.033, -0.36);
      body.push(leg, mats.steelMat);
      const foot = MeshBuilder.CreateCylinder(`awm_bipod_ft_${sx}`, { diameter: 0.016, height: 0.016, tessellation: 10 }, scene);
      foot.rotation.x = Math.PI * 0.5;
      foot.position.set(sx, -0.037, -0.262);
      body.push(foot, mats.polymerMat);
    }
    body.flush();

    // Animated moving child sockets
    const boltCarrier = mkSocket('bolt_carrier', 0.020, 0.022, 0.008);
    const boltBody = MeshBuilder.CreateCylinder('awm_bolt_body', { diameter: 0.018, height: 0.115, tessellation: 14 }, scene);
    boltBody.rotation.x = Math.PI * 0.5;
    boltBody.position.set(-0.016, 0, -0.025);
    registerMesh(boltBody, boltCarrier, mats.steelMat);
    const boltArm = MeshBuilder.CreateCylinder('awm_bolt_arm', { diameter: 0.007, height: 0.042, tessellation: 10 }, scene);
    boltArm.rotation.z = Math.PI * 0.38;
    boltArm.position.set(0.016, -0.006, 0.014);
    registerMesh(boltArm, boltCarrier, mats.steelMat);
    const boltKnob = MeshBuilder.CreateSphere('awm_bolt_knob', { diameter: 0.019, segments: 12 }, scene);
    boltKnob.position.set(0.035, -0.015, 0.018);
    registerMesh(boltKnob, boltCarrier, mats.polymerMat);

    const chargingHandle = mkSocket('charging_handle', 0.034, 0.014, 0.018);

    const magazine = mkSocket('magazine', 0, -0.072, -0.105);
    const magBox = MeshBuilder.CreateBox('awm_mag', { width: 0.028, height: 0.095, depth: 0.090 }, scene);
    magBox.rotation.x = 0.05;
    registerMesh(magBox, magazine, mats.polymerMat);
    const magFloorplate = MeshBuilder.CreateBox('awm_mag_pad', { width: 0.031, height: 0.010, depth: 0.096 }, scene);
    magFloorplate.position.set(0, -0.046, 0.002);
    registerMesh(magFloorplate, magazine, mats.steelMat);

    const trigger = mkSocket('trigger', 0, -0.036, 0.012);
    const trigBlade = MeshBuilder.CreateBox('awm_trig', { width: 0.005, height: 0.022, depth: 0.008 }, scene);
    trigBlade.rotation.x = 0.25;
    registerMesh(trigBlade, trigger, mats.steelMat);

    return {
      boltCarrier,
      chargingHandle,
      magazine,
      trigger,
      muzzleSocket: mkSocket('muzzle_socket', 0, 0.021, -0.71),
      ejectionPort: mkSocket('ejection_port', 0.026, 0.024, -0.095),
      opticRailSocket: mkSocket('optic_rail_socket', 0, 0.048, -0.075),
      underbarrelSocket: mkSocket('underbarrel_socket', 0, -0.028, -0.34),
      rightHandGripPos: new Vector3(0.005, -0.058, 0.068),
      leftHandGripPos: new Vector3(-0.008, -0.024, -0.32),
    };
  }

  // =========================================================================
  // 2. M82A1 .50 BMG ANTI-MATERIEL SNIPER RIFLE
  // =========================================================================
  if (weaponId === 'barrett_50') {
    const body = makeBatcher(parent, 'm82_body');

    const upper = MeshBuilder.CreateBox('m82_upper', { width: 0.054, height: 0.060, depth: 0.56 }, scene);
    upper.position.set(0, 0.012, -0.06);
    body.push(upper, mats.receiverMat);

    const lower = MeshBuilder.CreateBox('m82_lower', { width: 0.048, height: 0.040, depth: 0.44 }, scene);
    lower.position.set(0, -0.030, -0.01);
    body.push(lower, mats.polymerMat);

    // Side structural ribs & takedown pins along Barrett receiver
    for (let pin = 0; pin < 4; pin++) {
      const boltPin = MeshBuilder.CreateCylinder(`m82_pin_${pin}`, { diameter: 0.009, height: 0.058, tessellation: 10 }, scene);
      boltPin.rotation.z = Math.PI * 0.5;
      boltPin.position.set(0, -0.016, 0.14 - pin * 0.12);
      body.push(boltPin, mats.steelMat);
    }

    // Full-length notched elevated scope rail
    const rail = MeshBuilder.CreateBox('m82_rail', { width: 0.026, height: 0.010, depth: 0.44 }, scene);
    rail.position.set(0, 0.048, -0.09);
    body.push(rail, mats.steelMat);
    for (let r = 0; r < 14; r++) {
      const lug = MeshBuilder.CreateBox(`m82_lug_${r}`, { width: 0.0275, height: 0.0035, depth: 0.011 }, scene);
      lug.position.set(0, 0.054, 0.10 - r * 0.029);
      body.push(lug, mats.polymerMat);
    }

    const buttpad = MeshBuilder.CreateBox('m82_butt', { width: 0.052, height: 0.118, depth: 0.032 }, scene);
    buttpad.position.set(0, -0.014, 0.236);
    body.push(buttpad, mats.polymerMat);

    const monopod = MeshBuilder.CreateCylinder('m82_mono', { diameter: 0.016, height: 0.075, tessellation: 10 }, scene);
    monopod.position.set(0, -0.082, 0.19);
    body.push(monopod, mats.steelMat);

    const grip = MeshBuilder.CreateBox('m82_grip', { width: 0.032, height: 0.092, depth: 0.038 }, scene);
    grip.position.set(0, -0.078, 0.030);
    grip.rotation.x = 0.28;
    body.push(grip, mats.polymerMat);

    const shroud = MeshBuilder.CreateCylinder('m82_shroud', { diameter: 0.042, height: 0.14, tessellation: 16 }, scene);
    shroud.rotation.x = Math.PI * 0.5;
    shroud.position.set(0, 0.014, -0.39);
    body.push(shroud, mats.steelMat);

    const barrel = MeshBuilder.CreateCylinder(
      'm82_barrel',
      { diameterTop: 0.032, diameterBottom: 0.026, height: 0.44, tessellation: 16 },
      scene,
    );
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.014, -0.58);
    body.push(barrel, mats.steelMat);

    // Signature Barrett twin-chamber arrowhead tank muzzle brake!
    const brakeCore = MeshBuilder.CreateBox('m82_brake_core', { width: 0.078, height: 0.040, depth: 0.105 }, scene);
    brakeCore.position.set(0, 0.014, -0.845);
    body.push(brakeCore, mats.steelMat);
    for (const pz of [-0.82, -0.865]) {
      const port = MeshBuilder.CreateBox(`m82_port_${pz}`, { width: 0.082, height: 0.022, depth: 0.022 }, scene);
      port.position.set(0, 0.014, pz);
      body.push(port, mats.polymerMat);
    }

    for (const sx of [-0.034, 0.034]) {
      const leg = MeshBuilder.CreateCylinder(`m82_bipod_${sx}`, { diameter: 0.013, height: 0.24, tessellation: 10 }, scene);
      leg.rotation.x = Math.PI * 0.5;
      leg.position.set(sx, -0.038, -0.36);
      body.push(leg, mats.steelMat);
    }
    body.flush();

    const boltCarrier = mkSocket('bolt_carrier', 0.030, 0.014, -0.08);
    const boltPlate = MeshBuilder.CreateBox('m82_bolt', { width: 0.010, height: 0.024, depth: 0.11 }, scene);
    registerMesh(boltPlate, boltCarrier, mats.steelMat);
    const chHandle = MeshBuilder.CreateCylinder('m82_ch', { diameter: 0.012, height: 0.034, tessellation: 10 }, scene);
    chHandle.rotation.z = Math.PI * 0.5;
    chHandle.position.set(0.018, 0, 0.02);
    registerMesh(chHandle, boltCarrier, mats.polymerMat);

    const chargingHandle = mkSocket('charging_handle', 0.042, 0.014, -0.06);

    const magazine = mkSocket('magazine', 0, -0.098, -0.155);
    const magBox = MeshBuilder.CreateBox('m82_mag', { width: 0.038, height: 0.125, depth: 0.145 }, scene);
    magBox.rotation.x = 0.08;
    registerMesh(magBox, magazine, mats.steelMat);

    const trigger = mkSocket('trigger', 0, -0.056, -0.015);
    const trigBlade = MeshBuilder.CreateBox('m82_trig', { width: 0.006, height: 0.024, depth: 0.009 }, scene);
    registerMesh(trigBlade, trigger, mats.steelMat);

    return {
      boltCarrier,
      chargingHandle,
      magazine,
      trigger,
      muzzleSocket: mkSocket('muzzle_socket', 0, 0.014, -0.90),
      ejectionPort: mkSocket('ejection_port', 0.034, 0.018, -0.10),
      opticRailSocket: mkSocket('optic_rail_socket', 0, 0.056, -0.07),
      underbarrelSocket: mkSocket('underbarrel_socket', 0, -0.044, -0.34),
      rightHandGripPos: new Vector3(0.005, -0.072, 0.035),
      leftHandGripPos: new Vector3(-0.010, -0.038, -0.30),
    };
  }

  // =========================================================================
  // 3. M249 SAW 100-ROUND BELT-FED LMG
  // =========================================================================
  if (weaponId === 'm249_saw') {
    const body = makeBatcher(parent, 'm249_body');

    const receiver = MeshBuilder.CreateBox('m249_rec', { width: 0.064, height: 0.074, depth: 0.36 }, scene);
    receiver.position.set(0, 0.002, -0.07);
    body.push(receiver, mats.receiverMat);

    const feedCover = MeshBuilder.CreateBox('m249_feed_cover', { width: 0.058, height: 0.022, depth: 0.22 }, scene);
    feedCover.position.set(0, 0.046, -0.08);
    body.push(feedCover, mats.steelMat);

    const rail = MeshBuilder.CreateBox('m249_rail', { width: 0.024, height: 0.008, depth: 0.20 }, scene);
    rail.position.set(0, 0.060, -0.08);
    body.push(rail, mats.steelMat);

    const handguard = MeshBuilder.CreateBox('m249_hg', { width: 0.058, height: 0.046, depth: 0.23 }, scene);
    handguard.position.set(0, -0.012, -0.345);
    body.push(handguard, mats.polymerMat);

    const heatShield = MeshBuilder.CreateCylinder('m249_shield', { diameter: 0.044, height: 0.21, tessellation: 14 }, scene);
    heatShield.rotation.x = Math.PI * 0.5;
    heatShield.position.set(0, 0.024, -0.345);
    body.push(heatShield, mats.steelMat);

    const barrel = MeshBuilder.CreateCylinder('m249_barrel', { diameter: 0.020, height: 0.34, tessellation: 14 }, scene);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.018, -0.45);
    body.push(barrel, mats.steelMat);

    const gasTube = MeshBuilder.CreateCylinder('m249_gas', { diameter: 0.018, height: 0.25, tessellation: 12 }, scene);
    gasTube.rotation.x = Math.PI * 0.5;
    gasTube.position.set(0, -0.006, -0.41);
    body.push(gasTube, mats.steelMat);

    for (const sy of [0.018, -0.032]) {
      const rod = MeshBuilder.CreateCylinder(`m249_rod_${sy}`, { diameter: 0.013, height: 0.20, tessellation: 10 }, scene);
      rod.rotation.x = Math.PI * 0.5;
      rod.position.set(0, sy, 0.19);
      body.push(rod, mats.steelMat);
    }
    const butt = MeshBuilder.CreateBox('m249_butt', { width: 0.046, height: 0.102, depth: 0.024 }, scene);
    butt.position.set(0, -0.012, 0.292);
    body.push(butt, mats.polymerMat);

    const grip = MeshBuilder.CreateBox('m249_grip', { width: 0.032, height: 0.088, depth: 0.038 }, scene);
    grip.position.set(0, -0.068, 0.048);
    grip.rotation.x = 0.24;
    body.push(grip, mats.polymerMat);

    // Linked gleaming brass 5.56mm ammo belt draping from box mag into left feed tray!
    for (let bi = 0; bi < 7; bi++) {
      const t = bi / 6;
      const cartridge = MeshBuilder.CreateCylinder(
        `m249_brass_${bi}`,
        { diameter: 0.0095, height: 0.046, tessellation: 8 },
        scene,
      );
      cartridge.rotation.x = Math.PI * 0.5;
      cartridge.rotation.z = -0.35 + t * 0.65;
      cartridge.position.set(-0.042 - Math.sin(t * Math.PI) * 0.018, -0.042 + t * 0.072, -0.115 - bi * 0.002);
      body.push(cartridge, brassMat);
    }
    body.flush();

    const boltCarrier = mkSocket('bolt_carrier', 0.034, 0.012, -0.04);
    const chKnob = MeshBuilder.CreateBox('m249_ch', { width: 0.018, height: 0.018, depth: 0.034 }, scene);
    registerMesh(chKnob, boltCarrier, mats.steelMat);

    const chargingHandle = mkSocket('charging_handle', 0.038, 0.012, -0.04);

    const magazine = mkSocket('magazine', 0, -0.092, -0.125);
    const ammoBox = MeshBuilder.CreateBox('m249_box_mag', { width: 0.098, height: 0.116, depth: 0.132 }, scene);
    registerMesh(ammoBox, magazine, mats.accentMat);
    const boxLatch = MeshBuilder.CreateBox('m249_box_latch', { width: 0.104, height: 0.018, depth: 0.096 }, scene);
    boxLatch.position.set(0, 0.042, 0);
    registerMesh(boxLatch, magazine, mats.polymerMat);

    const trigger = mkSocket('trigger', 0, -0.048, 0.005);
    const trigBlade = MeshBuilder.CreateBox('m249_trig', { width: 0.006, height: 0.022, depth: 0.008 }, scene);
    registerMesh(trigBlade, trigger, mats.steelMat);

    return {
      boltCarrier,
      chargingHandle,
      magazine,
      trigger,
      muzzleSocket: mkSocket('muzzle_socket', 0, 0.018, -0.62),
      ejectionPort: mkSocket('ejection_port', 0.038, 0.006, -0.10),
      opticRailSocket: mkSocket('optic_rail_socket', 0, 0.064, -0.065),
      underbarrelSocket: mkSocket('underbarrel_socket', 0, -0.036, -0.34),
      rightHandGripPos: new Vector3(0.006, -0.064, 0.052),
      leftHandGripPos: new Vector3(-0.012, -0.034, -0.32),
    };
  }

  // =========================================================================
  // 4. DESERT EAGLE .50 AE HEAVY HANDCANNON
  // =========================================================================
  if (weaponId === 'deagle_50') {
    const body = makeBatcher(parent, 'deagle_body');

    const barrelShroud = MeshBuilder.CreateBox('deagle_shroud', { width: 0.032, height: 0.036, depth: 0.175 }, scene);
    barrelShroud.position.set(0, 0.020, -0.135);
    body.push(barrelShroud, mats.receiverMat);

    const topRib = MeshBuilder.CreateBox('deagle_rib', { width: 0.021, height: 0.008, depth: 0.165 }, scene);
    topRib.position.set(0, 0.041, -0.132);
    body.push(topRib, mats.steelMat);

    const lowerFrame = MeshBuilder.CreateBox('deagle_frame', { width: 0.030, height: 0.026, depth: 0.22 }, scene);
    lowerFrame.position.set(0, -0.004, -0.08);
    body.push(lowerFrame, mats.receiverMat);

    const grip = MeshBuilder.CreateBox('deagle_grip', { width: 0.034, height: 0.108, depth: 0.052 }, scene);
    grip.position.set(0, -0.060, 0.006);
    grip.rotation.x = 0.26;
    body.push(grip, mats.polymerMat);

    const tguard = MeshBuilder.CreateBox('deagle_tguard', { width: 0.016, height: 0.005, depth: 0.050 }, scene);
    tguard.position.set(0, -0.044, -0.044);
    body.push(tguard, mats.steelMat);

    const hammer = MeshBuilder.CreateBox('deagle_hammer', { width: 0.009, height: 0.016, depth: 0.014 }, scene);
    hammer.position.set(0, 0.014, 0.040);
    hammer.rotation.x = -0.35;
    body.push(hammer, mats.steelMat);
    body.flush();

    const boltCarrier = mkSocket('bolt_carrier', 0, 0.021, -0.015);
    const slide = MeshBuilder.CreateBox('deagle_slide', { width: 0.034, height: 0.034, depth: 0.112 }, scene);
    registerMesh(slide, boltCarrier, mats.receiverMat);

    const chargingHandle = mkSocket('charging_handle', 0, 0.021, 0.015);

    const magazine = mkSocket('magazine', 0, -0.068, 0.008);
    const magPlate = MeshBuilder.CreateBox('deagle_mag', { width: 0.028, height: 0.095, depth: 0.042 }, scene);
    magPlate.rotation.x = 0.26;
    registerMesh(magPlate, magazine, mats.steelMat);

    const trigger = mkSocket('trigger', 0, -0.026, -0.040);
    const trigBlade = MeshBuilder.CreateBox('deagle_trig', { width: 0.006, height: 0.020, depth: 0.008 }, scene);
    trigBlade.rotation.x = 0.22;
    registerMesh(trigBlade, trigger, mats.steelMat);

    return {
      boltCarrier,
      chargingHandle,
      magazine,
      trigger,
      muzzleSocket: mkSocket('muzzle_socket', 0, 0.020, -0.225),
      ejectionPort: mkSocket('ejection_port', 0.019, 0.026, -0.055),
      opticRailSocket: mkSocket('optic_rail_socket', 0, 0.046, -0.115),
      underbarrelSocket: mkSocket('underbarrel_socket', 0, -0.018, -0.15),
      rightHandGripPos: new Vector3(0.002, -0.056, 0.014),
      leftHandGripPos: new Vector3(-0.014, -0.060, 0.008),
    };
  }

  // =========================================================================
  // 5. EQUIPPABLE TACTICAL KNIVES — SMOOTH CNC-GROUND LOFTED GEOMETRY
  // =========================================================================
  const boltCarrier = mkSocket('bolt_carrier', 0, 0, 0);
  const chargingHandle = mkSocket('charging_handle', 0, 0, 0);
  const magazine = mkSocket('magazine', 0, -0.05, 0);
  const trigger = mkSocket('trigger', 0, 0, 0);
  const ejectionPort = mkSocket('ejection_port', 0.02, 0.02, -0.04);
  const opticRailSocket = mkSocket('optic_rail_socket', 0, 0.04, -0.06);
  const underbarrelSocket = mkSocket('underbarrel_socket', 0, -0.03, -0.06);

  if (weaponId === 'knife_karambit') {
    const body = makeBatcher(parent, 'karambit_body');

    // Smooth 14-station ergonomic curved G10 Karambit handle with subtle finger grooves!
    const gripStations: GripStation[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14; // 0 = rear ring junction (+Z), 1 = forward bolster (-Z)
      const z = 0.056 - t * 0.114;
      const archY = -0.020 + Math.sin(t * Math.PI * 0.85) * 0.024 + t * 0.016;
      const fingerGroove = Math.sin(t * Math.PI * 3.0) * 0.0024 * (1 - Math.abs(t - 0.5) * 1.4);
      const thicknessH = 0.022 + Math.sin(t * Math.PI) * 0.005;
      gripStations.push({
        topY: archY + thicknessH * 0.55,
        topZ: z - 0.002,
        botY: archY - thicknessH * 0.55 - fingerGroove,
        botZ: z + 0.002,
        halfWidth: 0.0078 + Math.sin(t * Math.PI) * 0.0018,
      });
    }
    const gripMesh = createLoftedGripMesh('kar_grip_smooth', gripStations, scene);
    body.push(gripMesh, mats.polymerMat);

    // Titanium Torx handle screws + index finger guard bolster + chamfered retention ring
    for (const [sz, sy] of [
      [0.032, -0.006],
      [-0.004, 0.006],
      [-0.042, 0.004],
    ]) {
      const screw = MeshBuilder.CreateCylinder(`kar_scr_${sz}`, { diameter: 0.0052, height: 0.0195, tessellation: 10 }, scene);
      screw.rotation.z = Math.PI * 0.5;
      screw.position.set(0, sy, sz);
      body.push(screw, mats.steelMat);
    }

    const ring = MeshBuilder.CreateTorus('kar_ring', { diameter: 0.035, thickness: 0.0072, tessellation: 24 }, scene);
    ring.rotation.z = Math.PI * 0.5;
    ring.position.set(0, -0.024, 0.072);
    body.push(ring, mats.steelMat);

    // Smooth 18-station curved hawkbill talon crescent blade with razor grind & needle point!
    const bladeStations: BladeStation[] = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      // Smooth continuous parametric crescent arc curving forward (-Z) then plunging down (-Y) to razor tip
      const ang = -0.18 + t * 1.56;
      const rSpine = 0.114;
      const pivotY = -0.095;
      const pivotZ = -0.056;
      const spineZ = pivotZ - Math.sin(ang) * rSpine;
      const spineY = pivotY + Math.cos(ang) * rSpine;
      // Blade chord narrows smoothly from 28mm at choil down to a razor 0.4mm needle point!
      const chord = 0.028 * Math.pow(1 - t, 0.72) * (1 + 0.14 * Math.sin(t * Math.PI));
      const rEdge = Math.max(0.01, rSpine - chord);
      const edgeZ = pivotZ - Math.sin(ang) * rEdge;
      const edgeY = pivotY + Math.cos(ang) * rEdge;
      const halfThick = Math.max(0.00025, 0.0026 * Math.pow(1 - t, 0.85));
      bladeStations.push({
        spineY,
        spineZ,
        edgeY,
        edgeZ,
        halfThick,
        ridgeFrac: 0.36,
      });
    }
    const bladeMesh = createLoftedBladeMesh('kar_blade_smooth', bladeStations, scene);
    body.push(bladeMesh, bladeMat);
    body.flush();

    return {
      boltCarrier,
      chargingHandle,
      magazine,
      trigger,
      muzzleSocket: mkSocket('muzzle_socket', 0, -0.076, -0.168),
      ejectionPort,
      opticRailSocket,
      underbarrelSocket,
      rightHandGripPos: new Vector3(0.006, -0.022, 0.018),
      leftHandGripPos: new Vector3(-0.18, -0.14, 0.04),
    };
  }

  if (weaponId === 'knife_butterfly') {
    const blade = makeBatcher(parent, 'bali_blade');

    // Smooth CNC-beveled double-edge spear-point Balisong blade with needle tip!
    const baliStations: BladeStation[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const z = -0.020 - t * 0.168;
      const tipTaper = t > 0.72 ? Math.pow(1 - (t - 0.72) / 0.28, 0.82) : 1.0;
      const halfH = 0.0115 * tipTaper;
      baliStations.push({
        spineY: 0.002 + halfH,
        spineZ: z,
        edgeY: 0.002 - halfH,
        edgeZ: z,
        halfThick: Math.max(0.00025, 0.0023 * tipTaper),
        ridgeFrac: 0.5,
      });
    }
    blade.push(createLoftedBladeMesh('bali_blade_smooth', baliStations, scene), bladeMat);

    const tang = MeshBuilder.CreateBox('bali_tang', { width: 0.007, height: 0.021, depth: 0.022 }, scene);
    tang.position.set(0, 0.002, -0.016);
    blade.push(tang, mats.steelMat);
    blade.flush();

    // Twin articulated skeletonized handles pivoting from the tang pins!
    const balisongHandleL = mkSocket('bali_handle_l', 0, 0.009, -0.016);
    const balisongHandleR = mkSocket('bali_handle_r', 0, -0.007, -0.016);
    const buildHandle = (hRoot: TransformNode, side: number) => {
      const hb = makeBatcher(hRoot, `bali_h_${side}`);
      const hStations: GripStation[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const z = 0.004 + t * 0.122;
        const h = 0.0105 + t * 0.0025;
        hStations.push({
          topY: side * 0.003 + h * 0.5,
          topZ: z,
          botY: side * 0.003 - h * 0.5,
          botZ: z,
          halfWidth: 0.0062,
        });
      }
      hb.push(createLoftedGripMesh(`bali_hs_${side}`, hStations, scene), mats.receiverMat);
      for (const hz of [0.024, 0.052, 0.080, 0.108]) {
        const pin = MeshBuilder.CreateCylinder(`bali_pin_${hz}`, { diameter: 0.005, height: 0.014, tessellation: 10 }, scene);
        pin.rotation.z = Math.PI * 0.5;
        pin.position.set(0, side * 0.003, hz);
        hb.push(pin, mats.steelMat);
      }
      hb.flush();
    };
    buildHandle(balisongHandleL, 1);
    buildHandle(balisongHandleR, -1);

    return {
      boltCarrier,
      chargingHandle,
      magazine,
      trigger,
      muzzleSocket: mkSocket('muzzle_socket', 0, 0.002, -0.192),
      ejectionPort,
      opticRailSocket,
      underbarrelSocket,
      rightHandGripPos: new Vector3(0.006, -0.018, 0.048),
      leftHandGripPos: new Vector3(-0.18, -0.14, 0.04),
      balisongHandleL,
      balisongHandleR,
    };
  }

  if (weaponId === 'knife_hatchet') {
    const body = makeBatcher(parent, 'hatchet_body');

    // Contoured ergonomic fiberglass shaft
    const shaftStations: GripStation[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const z = 0.115 - t * 0.305;
      const y = -0.024 + t * 0.026 + Math.sin(t * Math.PI) * 0.005;
      const h = 0.030 - Math.sin(t * Math.PI) * 0.004;
      shaftStations.push({
        topY: y + h * 0.5,
        topZ: z,
        botY: y - h * 0.5,
        botZ: z,
        halfWidth: 0.0095,
      });
    }
    body.push(createLoftedGripMesh('hatch_shaft_smooth', shaftStations, scene), mats.polymerMat);

    // Cord-wrapped grip ribs
    for (let i = 0; i < 6; i++) {
      const wrap = MeshBuilder.CreateTorus(`hatch_wrap_${i}`, { diameter: 0.028, thickness: 0.0042, tessellation: 14 }, scene);
      wrap.rotation.x = Math.PI * 0.5;
      wrap.scaling.set(0.82, 1.0, 1.18);
      wrap.position.set(0, -0.021 + i * 0.003, 0.092 - i * 0.018);
      body.push(wrap, mats.accentMat);
    }

    // Forged tomahawk head collar + smoothly curved bearded axe blade + tapered steel pry spike!
    const headCollar = MeshBuilder.CreateBox('hatch_collar', { width: 0.024, height: 0.048, depth: 0.052 }, scene);
    headCollar.position.set(0, 0.004, -0.175);
    body.push(headCollar, mats.steelMat);

    const axeStations: BladeStation[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const y = -0.008 - t * 0.094;
      const bulge = Math.sin(t * Math.PI) * 0.018;
      axeStations.push({
        spineY: y,
        spineZ: -0.156 - t * 0.008,
        edgeY: y - 0.004,
        edgeZ: -0.214 - bulge - t * 0.012,
        halfThick: 0.0048 - t * 0.0012,
        ridgeFrac: 0.62,
      });
    }
    body.push(createLoftedBladeMesh('hatch_blade_smooth', axeStations, scene), bladeMat);

    // Tapered dorsal breacher spike
    const spikeStations: BladeStation[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const y = 0.024 + t * 0.064;
      const z = -0.175 + t * 0.022;
      const w = 0.015 * Math.pow(1 - t, 0.85);
      spikeStations.push({
        spineY: y,
        spineZ: z + w,
        edgeY: y,
        edgeZ: z - w,
        halfThick: Math.max(0.0005, 0.0052 * (1 - t * 0.85)),
        ridgeFrac: 0.5,
      });
    }
    body.push(createLoftedBladeMesh('hatch_spike_smooth', spikeStations, scene), mats.steelMat);
    body.flush();

    return {
      boltCarrier,
      chargingHandle,
      magazine,
      trigger,
      muzzleSocket: mkSocket('muzzle_socket', 0, -0.056, -0.235),
      ejectionPort,
      opticRailSocket,
      underbarrelSocket,
      rightHandGripPos: new Vector3(0.008, -0.024, 0.045),
      leftHandGripPos: new Vector3(-0.18, -0.14, 0.04),
    };
  }

  // Default knife: M9 BAYONET // TACTICAL — smooth CNC-beveled Bowie clip-point blade!
  const body = makeBatcher(parent, 'm9_body');
  const handle = MeshBuilder.CreateCylinder('m9_handle', { diameter: 0.027, height: 0.118, tessellation: 16 }, scene);
  handle.rotation.x = Math.PI * 0.5;
  handle.position.set(0, 0, 0.045);
  body.push(handle, mats.polymerMat);

  for (let i = 0; i < 5; i++) {
    const rib = MeshBuilder.CreateTorus(`m9_rib_${i}`, { diameter: 0.0285, thickness: 0.0038, tessellation: 16 }, scene);
    rib.rotation.x = Math.PI * 0.5;
    rib.position.set(0, 0, 0.010 + i * 0.018);
    body.push(rib, mats.accentMat);
  }

  const pommel = MeshBuilder.CreateCylinder('m9_pommel', { diameter: 0.030, height: 0.014, tessellation: 16 }, scene);
  pommel.rotation.x = Math.PI * 0.5;
  pommel.position.set(0, 0, 0.108);
  body.push(pommel, mats.steelMat);

  const guard = MeshBuilder.CreateBox('m9_guard', { width: 0.012, height: 0.056, depth: 0.009 }, scene);
  guard.position.set(0, 0.002, -0.016);
  body.push(guard, mats.steelMat);

  // Smooth 16-station Bowie clip-point blade sweeping cleanly into a razor point!
  const m9Stations: BladeStation[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const z = -0.020 - t * 0.194;
    // Bowie clip drops dorsal spine sharply on last 32% while belly curves gracefully upward into tip
    const spineY = t < 0.66 ? 0.019 : 0.019 - Math.pow((t - 0.66) / 0.34, 1.15) * 0.0185;
    const edgeY = t < 0.72 ? -0.013 : -0.013 + Math.pow((t - 0.72) / 0.28, 1.35) * 0.0132;
    const tipTaper = t > 0.78 ? Math.pow(1 - (t - 0.78) / 0.22, 0.85) : 1.0;
    m9Stations.push({
      spineY,
      spineZ: z,
      edgeY,
      edgeZ: z,
      halfThick: Math.max(0.00025, 0.0028 * tipTaper),
      ridgeFrac: 0.58,
    });
  }
  body.push(createLoftedBladeMesh('m9_blade_smooth', m9Stations, scene), bladeMat);

  for (let s = 0; s < 6; s++) {
    const tooth = MeshBuilder.CreateBox(`m9_saw_${s}`, { width: 0.0040, height: 0.0048, depth: 0.0055 }, scene);
    tooth.position.set(0, 0.021, -0.044 - s * 0.015);
    tooth.rotation.x = 0.48;
    body.push(tooth, mats.steelMat);
  }
  body.flush();

  return {
    boltCarrier,
    chargingHandle,
    magazine,
    trigger,
    muzzleSocket: mkSocket('muzzle_socket', 0, 0.0, -0.215),
    ejectionPort,
    opticRailSocket,
    underbarrelSocket,
    rightHandGripPos: new Vector3(0.006, -0.016, 0.042),
    leftHandGripPos: new Vector3(-0.18, -0.14, 0.04),
  };
}
