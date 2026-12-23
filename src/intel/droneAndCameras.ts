import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3, Matrix } from '@babylonjs/core/Maths/math.vector';
import { Ray } from '@babylonjs/core/Culling/ray';
import { Mesh } from '@babylonjs/core/Meshes/mesh';

import type { PortalSpatialAudioEngine } from '../audio/portalAudio';
import { createContactAoQuad } from '../engine/contactShadow';
import { DEFAULT_KEYBINDS, type KeybindMap } from '../player/inputSettings';

export type CameraFeedMode = 'fps' | 'drone' | 'cctv' | 'killcam';

export interface SurveillanceCameraNode {
  id: string;
  label: string;
  sourceKind: 'map_cctv' | 'argus_micro_cam';
  position: Vector3;
  baseYawRad: number;
  basePitchRad: number;
  yawOffsetRad: number;
  pitchOffsetRad: number;
  intact: boolean;
  empDisabledTimer: number;
}

export interface BombSiteZone {
  id: 'A' | 'B';
  label: string;
  callout: string;
  floor?: 'B1' | '1F' | '2F';
  center: Vector3;
  radiusM: number;
  discovered: boolean;
}

export interface TacticalPing {
  id: string;
  kind: 'yellow_waypoint' | 'red_enemy_scan' | 'defuser_planted';
  label: string;
  worldPos: Vector3;
  screenX: number;
  screenY: number;
  onScreen: boolean;
  distanceM: number;
  remainingSec: number;
}

export interface IntelHudSnapshot {
  mode: CameraFeedMode;
  droneAlive: boolean;
  droneJammed: boolean;
  droneJumpCooldownSec: number;
  dronePos: [number, number, number];
  droneCallout: string;
  activeCameraId: string | null;
  activeCameraLabel: string | null;
  activeCameraStatus: 'LIVE' | 'SIGNAL LOST' | 'EMP DISABLED' | 'RF JAMMED';
  cameras: Array<{
    id: string;
    label: string;
    sourceKind: 'map_cctv' | 'argus_micro_cam';
    intact: boolean;
    empDisabled: boolean;
  }>;
  discoveredSites: Array<'A' | 'B'>;
  scannedDefenders: string[];
  pings: Array<{
    id: string;
    kind: 'yellow_waypoint' | 'red_enemy_scan' | 'defuser_planted';
    label: string;
    screenX: number;
    screenY: number;
    onScreen: boolean;
    distanceM: number;
  }>;
}

/**
 * Milestone 4 Tactical Intel System:
 * - Attacker Jumping/Scanning Wheeled Recon Drone (0.22m height — fits cleanly through 0.55m x 0.32m floor vents!)
 * - Defender Map CCTV + ARGUS Throwable Bulletproof Micro-Cam Network (pan/tilt, scanlines, EMP/destroyed states)
 * - 3D Tactical Ping System (`Z` yellow pings & `[X]` red enemy scan markers)
 */
export class TacticalIntelSystem {
  private readonly scene: Scene;
  private readonly portalAudio: PortalSpatialAudioEngine;

  public readonly intelCamera: FreeCamera;
  private mode: CameraFeedMode = 'fps';

  // Wheeled Recon Drone state
  private readonly droneMesh: Mesh;
  private readonly droneLedMesh: Mesh;
  private readonly dronePos = new Vector3(0, 0.14, 3.0);
  private readonly droneVel = new Vector3();
  private droneYaw = 0;
  private dronePitch = 0.04;
  private droneGrounded = true;
  private droneJumpCooldown = 0;
  private droneAlive = true;
  private droneJammed = false;
  private droneWhineAccum = 0;

  // Surveillance camera network (Map CCTVs + deployed ARGUS Micro-Cams)
  private readonly cameras: SurveillanceCameraNode[] = [];
  private activeCameraIdx = 0;

  // Bomb Site discovery & scanned defender tracking
  private bombSites: BombSiteZone[] = [];
  private readonly scannedDefenders = new Set<string>();
  private readonly pings: TacticalPing[] = [];
  private pingSeq = 0;

  // Input flags when piloting drone
  private readonly keys = new Set<string>();
  private keybinds: KeybindMap = { ...DEFAULT_KEYBINDS };
  private readonly scratchRay = new Ray(Vector3.Zero(), Vector3.Forward(), 30);
  private readonly scratchFwd = new Vector3();
  private readonly scratchRight = new Vector3();
  private readonly scratchQuat = new Quaternion();

  private readonly isPositionJammedFn: (pos: Vector3) => boolean;
  private readonly getScanTargetsFn: () => Array<{
    id: string;
    callsign: string;
    team: 'attacker' | 'defender';
    position: Vector3;
    alive: boolean;
  }>;
  private readonly onDroneDestroyedFn?: () => void;

  constructor(
    scene: Scene,
    portalAudio: PortalSpatialAudioEngine,
    opts: {
      isPositionJammed: (pos: Vector3) => boolean;
      getScanTargets: () => Array<{
        id: string;
        callsign: string;
        team: 'attacker' | 'defender';
        position: Vector3;
        alive: boolean;
      }>;
      onDroneDestroyed?: () => void;
    },
  ) {
    this.scene = scene;
    this.portalAudio = portalAudio;
    this.isPositionJammedFn = opts.isPositionJammed;
    this.getScanTargetsFn = opts.getScanTargets;
    this.onDroneDestroyedFn = opts.onDroneDestroyed;

    this.intelCamera = new FreeCamera('tactical_intel_camera', new Vector3(0, 1.5, 0), scene);
    this.intelCamera.minZ = 0.05;
    this.intelCamera.maxZ = 120;
    this.intelCamera.fov = (72 * Math.PI) / 180;
    this.intelCamera.rotationQuaternion = Quaternion.Identity();

    // Compact 0.28m wide x 0.18m tall twin-wheeled tactical recon drone merged into 1 draw call (fits cleanly through 0.55m x 0.32m drone vents!)
    const droneMat = new PBRMaterial('recon_drone_body_mat', scene);
    droneMat.albedoColor = new Color3(0.14, 0.16, 0.19);
    droneMat.roughness = 0.54;
    droneMat.metallic = 0.38;
    droneMat.usePhysicalLightFalloff = false;

    const ledMat = new StandardMaterial('recon_drone_led_mat', scene);
    ledMat.emissiveColor = new Color3(1.0, 0.72, 0.14);
    ledMat.disableLighting = true;

    const hub = MeshBuilder.CreateCylinder(
      'recon_drone_hub',
      { diameter: 0.115, height: 0.22, tessellation: 12 },
      scene,
    );
    hub.rotation.z = Math.PI * 0.5;
    hub.material = droneMat;
    const wheelL = MeshBuilder.CreateCylinder(
      'recon_drone_wheel_l',
      { diameter: 0.18, height: 0.045, tessellation: 14 },
      scene,
    );
    wheelL.rotation.z = Math.PI * 0.5;
    wheelL.position.set(-0.115, 0, 0);
    wheelL.material = droneMat;
    const wheelR = MeshBuilder.CreateCylinder(
      'recon_drone_wheel_r',
      { diameter: 0.18, height: 0.045, tessellation: 14 },
      scene,
    );
    wheelR.rotation.z = Math.PI * 0.5;
    wheelR.position.set(0.115, 0, 0);
    wheelR.material = droneMat;
    const visor = MeshBuilder.CreateBox(
      'recon_drone_visor',
      { width: 0.11, height: 0.065, depth: 0.09 },
      scene,
    );
    visor.position.set(0, 0.015, -0.05);
    visor.material = droneMat;

    const mergedDrone = Mesh.MergeMeshes([hub, wheelL, wheelR, visor], true, true, undefined, false, false);
    this.droneMesh =
      mergedDrone ??
      MeshBuilder.CreateCylinder('attacker_recon_drone', { diameter: 0.17, height: 0.28, tessellation: 12 }, scene);
    this.droneMesh.name = 'attacker_recon_drone';
    this.droneMesh.material = droneMat;
    this.droneMesh.isPickable = true;
    this.droneMesh.setEnabled(false);
    this.droneMesh.metadata = { isViewmodel: false, isWorldCollider: false, isDrone: true, surfaceMaterial: 'thin_metal' };

    this.droneLedMesh = MeshBuilder.CreateSphere('attacker_recon_drone_led', { diameter: 0.042, segments: 8 }, scene);
    this.droneLedMesh.parent = this.droneMesh;
    this.droneLedMesh.position.set(0, 0.015, -0.095);
    this.droneLedMesh.material = ledMat;
    this.droneLedMesh.isPickable = false;

    const droneAo = createContactAoQuad(scene, 'attacker_recon_drone_ao', {
      width: 0.36,
      depth: 0.32,
      x: 0,
      y: -0.086,
      z: 0,
      parent: this.droneMesh,
    });
    droneAo.isPickable = false;
  }

  public setBombSites(sites: BombSiteZone[]): void {
    this.bombSites = sites;
  }

  public markSiteDiscovered(siteId: 'A' | 'B'): void {
    const s = this.bombSites.find((b) => b.id === siteId);
    if (s) s.discovered = true;
  }

  public registerMapCameras(
    cams: Array<{ id: string; label: string; position: Vector3; lookTarget: Vector3 }>,
  ): void {
    // Keep any Argus micro-cams or reset cleanly on new map
    this.cameras.length = 0;
    for (const c of cams) {
      const dir = c.lookTarget.subtract(c.position);
      const horiz = Math.hypot(dir.x, dir.z);
      const baseYaw = Math.atan2(-dir.x, -dir.z);
      const basePitch = Math.atan2(dir.y, Math.max(0.01, horiz));
      this.cameras.push({
        id: c.id,
        label: c.label,
        sourceKind: 'map_cctv',
        position: c.position.clone(),
        baseYawRad: baseYaw,
        basePitchRad: basePitch,
        yawOffsetRad: 0,
        pitchOffsetRad: 0,
        intact: true,
        empDisabledTimer: 0,
      });
    }
    this.activeCameraIdx = 0;
  }

  public addArgusCamera(id: string, position: Vector3, normal: Vector3): void {
    const horiz = Math.hypot(normal.x, normal.z);
    const baseYaw = Math.atan2(-normal.x, -normal.z);
    let basePitch = Math.atan2(normal.y, Math.max(0.01, horiz));
    if (position.y > 1.7 && Math.abs(normal.y) < 0.35) {
      basePitch = -0.24;
    }
    const eyePos = position.add(normal.scale(0.16));
    this.cameras.push({
      id,
      label: `ARGUS CAM #${this.cameras.filter((c) => c.sourceKind === 'argus_micro_cam').length + 1}`,
      sourceKind: 'argus_micro_cam',
      position: eyePos,
      baseYawRad: baseYaw,
      basePitchRad: basePitch,
      yawOffsetRad: 0,
      pitchOffsetRad: 0,
      intact: true,
      empDisabledTimer: 0,
    });
  }

  public markCameraDestroyed(camId: string): void {
    const cam = this.cameras.find((c) => c.id === camId);
    if (cam) cam.intact = false;
  }

  public disableCamerasInRadius(origin: Vector3, radiusM: number, durationSec: number): number {
    let count = 0;
    const rSq = radiusM * radiusM;
    for (const c of this.cameras) {
      if (c.intact && Vector3.DistanceSquared(origin, c.position) <= rSq) {
        c.empDisabledTimer = Math.max(c.empDisabledTimer, durationSec);
        count += 1;
      }
    }
    return count;
  }

  public disableCameraById(camId: string, durationSec: number): void {
    const cam = this.cameras.find((c) => c.id === camId);
    if (cam) cam.empDisabledTimer = Math.max(cam.empDisabledTimer, durationSec);
  }

  public deployDroneAt(pos: Vector3, yawRad = 0): void {
    // Ground drone wheels flush on floor surface so Contact AO never floats on exterior lawns/concrete!
    let groundedY = Math.max(-4.5, pos.y);
    const downRay = new Ray(new Vector3(pos.x, pos.y + 0.45, pos.z), new Vector3(0, -1, 0), 1.4);
    const hit = this.scene.pickWithRay(
      downRay,
      (m) => m.isEnabled() && m.isPickable && m.metadata?.isWorldCollider === true,
    );
    if (hit?.hit && hit.pickedPoint) {
      groundedY = hit.pickedPoint.y + 0.092;
    }
    this.dronePos.set(pos.x, groundedY, pos.z);
    this.droneVel.set(0, 0, 0);
    this.droneYaw = yawRad;
    this.dronePitch = 0.04;
    this.droneGrounded = true;
    this.droneAlive = true;
    this.droneJammed = false;
    this.droneMesh.position.copyFrom(this.dronePos);
    this.droneMesh.setEnabled(true);
  }

  public destroyDrone(): void {
    const wasAlive = this.droneAlive;
    this.droneAlive = false;
    this.droneMesh.setEnabled(false);
    if (wasAlive) {
      this.onDroneDestroyedFn?.();
    }
  }

  public setMode(next: CameraFeedMode): boolean {
    if (next === 'drone' && !this.droneAlive) return false;
    if (next === 'cctv' && this.cameras.length === 0) return false;
    this.mode = next;
    if (next === 'drone' || next === 'cctv') {
      this.intelCamera.fov = (72 * Math.PI) / 180;
    }
    // Hide the drone mesh while piloting from its nose camera so it never clips its own lens
    this.droneMesh.setEnabled(this.droneAlive && next !== 'drone');
    this.syncIntelCameraTransform();
    return true;
  }

  public getMode(): CameraFeedMode {
    return this.mode;
  }

  public cycleCamera(delta: 1 | -1): SurveillanceCameraNode | null {
    if (this.cameras.length === 0) return null;
    this.activeCameraIdx = (this.activeCameraIdx + delta + this.cameras.length) % this.cameras.length;
    this.syncIntelCameraTransform();
    return this.cameras[this.activeCameraIdx];
  }

  public selectCameraById(camId: string): boolean {
    const idx = this.cameras.findIndex((c) => c.id === camId);
    if (idx === -1) return false;
    this.activeCameraIdx = idx;
    this.syncIntelCameraTransform();
    return true;
  }

  public setDroneKey(code: string, down: boolean): void {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  public applyIntelLookDelta(dx: number, dy: number): void {
    if (this.mode === 'drone') {
      if (!this.droneAlive || this.droneJammed) return;
      this.droneYaw -= dx * 0.0024;
      this.dronePitch = Math.max(-0.55, Math.min(0.75, this.dronePitch - dy * 0.0022));
    } else if (this.mode === 'cctv') {
      const cam = this.cameras[this.activeCameraIdx];
      if (!cam || !cam.intact || cam.empDisabledTimer > 0) return;
      cam.yawOffsetRad = Math.max(-1.45, Math.min(1.45, cam.yawOffsetRad - dx * 0.0022));
      cam.pitchOffsetRad = Math.max(-0.75, Math.min(0.45, cam.pitchOffsetRad - dy * 0.0020));
    }
  }

  public triggerDroneJump(): boolean {
    if (this.mode !== 'drone' || !this.droneAlive || this.droneJammed) return false;
    if (!this.droneGrounded || this.droneJumpCooldown > 0) return false;
    this.droneVel.y = 5.4;
    this.droneGrounded = false;
    this.droneJumpCooldown = 2.6;
    this.portalAudio.emitTacticalCue('drone_whine', this.dronePos, 16);
    return true;
  }

  /**
   * True camera FOV + solid-wall LOS raycast check for Bomb Site canisters so Recon Drones
   * NEVER discover Bomb Sites through solid concrete/drywall partition walls.
   */
  private hasLineOfSightToSite(
    camPos: Vector3,
    camFwd: Vector3,
    site: BombSiteZone,
    maxDist: number,
    minDot: number,
  ): boolean {
    const targetPt = new Vector3(site.center.x, site.center.y + 0.72, site.center.z);
    const toSite = targetPt.subtract(camPos);
    const dist = toSite.length();
    if (dist > maxDist || dist < 0.2) return false;
    const dir = toSite.scale(1 / dist);
    if (Vector3.Dot(camFwd, dir) < minDot) return false;

    this.scratchRay.origin.copyFrom(camPos);
    this.scratchRay.direction.copyFrom(dir);
    this.scratchRay.length = Math.max(0.1, dist - 0.12);
    const occluder = this.scene.pickWithRay(
      this.scratchRay,
      (m) =>
        m.isEnabled() &&
        m.isPickable &&
        m.metadata?.isViewmodel !== true &&
        m.metadata?.isDrone !== true &&
        !m.metadata?.hitZone &&
        m.metadata?.surfaceMaterial !== 'glass',
    );
    // Allow hits directly on the canister/frame itself (within 0.75m of site center); block on walls/doors before it!
    if (occluder && occluder.hit && occluder.distance < dist - 0.75) {
      return false;
    }
    return true;
  }

  /**
   * Executes `[X]` Intel Scan from the active Drone or CCTV/Argus camera:
   * discovers Bomb Sites A/B inside true camera LOS and red-pings enemies inside camera LOS!
   */
  public performIntelScan(): { discoveredSites: Array<'A' | 'B'>; spottedIds: string[] } {
    if (this.mode === 'drone' && (this.droneJammed || !this.droneAlive)) {
      return { discoveredSites: [], spottedIds: [] };
    }
    if (this.mode === 'cctv') {
      const cam = this.cameras[this.activeCameraIdx];
      if (!cam || !cam.intact || cam.empDisabledTimer > 0) {
        return { discoveredSites: [], spottedIds: [] };
      }
    }
    const camPos = this.intelCamera.position;
    const camFwd = this.intelCamera.getForwardRay().direction;

    const newlyDiscovered: Array<'A' | 'B'> = [];
    if (this.mode === 'drone') {
      for (const site of this.bombSites) {
        if (site.discovered) continue;
        if (this.hasLineOfSightToSite(camPos, camFwd, site, 12.5, 0.35)) {
          site.discovered = true;
          newlyDiscovered.push(site.id);
          this.addPing('yellow_waypoint', `BOMB SITE ${site.id} (${site.callout})`, site.center, 8.0);
        }
      }
    }

    const spottedIds: string[] = [];
    // Strict team isolation: Attacker Drone spots Defenders ONLY; Defender CCTV / ARGUS spots Attackers ONLY!
    const enemyTeam: 'attacker' | 'defender' = this.mode === 'drone' ? 'defender' : 'attacker';
    const targets = this.getScanTargetsFn();
    for (const target of targets) {
      if (!target.alive || target.team !== enemyTeam) continue;
      const targetCenter = target.position.add(new Vector3(0, 1.25, 0));
      const toTarget = targetCenter.subtract(camPos);
      const dist = toTarget.length();
      if (dist > 26 || dist < 0.2) continue;
      const dir = toTarget.scale(1 / dist);
      if (Vector3.Dot(camFwd, dir) < 0.45) continue;

      // True Line-of-Sight raycast check: NEVER spot enemies behind solid concrete walls!
      this.scratchRay.origin.copyFrom(camPos);
      this.scratchRay.direction.copyFrom(dir);
      this.scratchRay.length = dist - 0.15;
      const occluder = this.scene.pickWithRay(
        this.scratchRay,
        (m) =>
          m.isEnabled() &&
          m.isPickable &&
          m.metadata?.isViewmodel !== true &&
          m.metadata?.isDrone !== true &&
          !m.metadata?.hitZone &&
          m.metadata?.surfaceMaterial !== 'glass',
      );
      if (occluder && occluder.hit && occluder.distance < dist - 0.42) {
        continue;
      }

      this.scannedDefenders.add(target.id);
      spottedIds.push(target.id);
      // Replace any older ping for the same callsign to avoid duplicate stacking
      const existingIdx = this.pings.findIndex((p) => p.label === `SPOTTED: ${target.callsign}`);
      if (existingIdx !== -1) this.pings.splice(existingIdx, 1);
      this.addPing('red_enemy_scan', `SPOTTED: ${target.callsign}`, target.position.add(new Vector3(0, 1.55, 0)), 4.5);
    }

    if (newlyDiscovered.length > 0 || spottedIds.length > 0) {
      this.portalAudio.emitTacticalCue('ping', camPos, 18);
    }
    return { discoveredSites: newlyDiscovered, spottedIds };
  }

  public clearPings(): void {
    this.pings.length = 0;
  }

  public setDefuserPlantedPing(siteId: 'A' | 'B', pos: Vector3 | null): void {
    for (let i = this.pings.length - 1; i >= 0; i--) {
      if (this.pings[i].kind === 'defuser_planted') this.pings.splice(i, 1);
    }
    if (pos) {
      this.addPing('defuser_planted', `DEFUSER · SITE ${siteId}`, pos.add(new Vector3(0, 0.35, 0)), 60.0);
    }
  }

  /** Places a 3D tactical yellow ping along the active view ray (`B` key). */
  public placeYellowPing(origin: Vector3, direction: Vector3): TacticalPing | null {
    this.scratchRay.origin.copyFrom(origin);
    this.scratchRay.direction.copyFrom(direction);
    this.scratchRay.length = 45;
    const hit = this.scene.pickWithRay(
      this.scratchRay,
      (m) => m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true,
    );
    const targetPos = hit?.pickedPoint ? hit.pickedPoint.clone() : origin.add(direction.scale(18));
    // Replace prior generic PING so waypoint pings stay crisp
    const prevIdx = this.pings.findIndex((p) => p.label === 'PING');
    if (prevIdx !== -1) this.pings.splice(prevIdx, 1);
    const ping = this.addPing('yellow_waypoint', 'PING', targetPos, 6.0);
    this.portalAudio.emitTacticalCue('ping', targetPos, 14);
    return ping;
  }

  public addPing(
    kind: TacticalPing['kind'],
    label: string,
    worldPos: Vector3,
    durationSec: number,
  ): TacticalPing {
    const ping: TacticalPing = {
      id: `ping_${++this.pingSeq}`,
      kind,
      label,
      worldPos: worldPos.clone(),
      screenX: 0.5,
      screenY: 0.5,
      onScreen: true,
      distanceM: 0,
      remainingSec: durationSec,
    };
    this.pings.push(ping);
    if (this.pings.length > 8) this.pings.shift();
    return ping;
  }

  public destroyDroneIfInRadius(origin: Vector3, radiusM: number): boolean {
    if (!this.droneAlive) return false;
    if (Vector3.DistanceSquared(origin, this.dronePos) <= radiusM * radiusM) {
      this.destroyDrone();
      return true;
    }
    return false;
  }

  public resetForNewRound(): void {
    for (const s of this.bombSites) s.discovered = false;
    this.scannedDefenders.clear();
    this.pings.length = 0;
    for (const c of this.cameras) {
      if (c.sourceKind === 'map_cctv') {
        c.intact = true;
        c.empDisabledTimer = 0;
        c.yawOffsetRad = 0;
        c.pitchOffsetRad = 0;
      }
    }
    // Remove previous round's Argus micro-cams
    for (let i = this.cameras.length - 1; i >= 0; i--) {
      if (this.cameras[i].sourceKind === 'argus_micro_cam') {
        this.cameras.splice(i, 1);
      }
    }
    this.activeCameraIdx = 0;
    this.droneAlive = true;
    this.droneJammed = false;
    this.droneMesh.setEnabled(false);
    this.mode = 'fps';
    this.intelCamera.fov = (72 * Math.PI) / 180;
  }

  public setKeybinds(next: KeybindMap): void {
    this.keybinds = { ...next };
  }

  public update(dt: number, activeWorldCamera: FreeCamera): void {
    // Decrement camera EMP timers
    for (const c of this.cameras) {
      if (c.empDisabledTimer > 0) c.empDisabledTimer = Math.max(0, c.empDisabledTimer - dt);
    }

    // Update Recon Drone kinematics & jammer check
    if (this.droneAlive) {
      this.droneJammed = this.isPositionJammedFn(this.dronePos);
      if (this.droneJumpCooldown > 0) this.droneJumpCooldown = Math.max(0, this.droneJumpCooldown - dt);

      if (this.mode === 'drone' && !this.droneJammed) {
        const kb = this.keybinds;
        const moveF =
          (this.keys.has(kb.moveForward) || this.keys.has('ArrowUp') ? 1 : 0) -
          (this.keys.has(kb.moveBack) || this.keys.has('ArrowDown') ? 1 : 0);
        const moveR =
          (this.keys.has(kb.moveRight) || this.keys.has('ArrowRight') ? 1 : 0) -
          (this.keys.has(kb.moveLeft) || this.keys.has('ArrowLeft') ? 1 : 0);
        this.scratchFwd.set(-Math.sin(this.droneYaw), 0, -Math.cos(this.droneYaw));
        this.scratchRight.set(Math.cos(this.droneYaw), 0, -Math.sin(this.droneYaw));
        let vx = this.scratchFwd.x * moveF + this.scratchRight.x * moveR;
        let vz = this.scratchFwd.z * moveF + this.scratchRight.z * moveR;
        const mag = Math.hypot(vx, vz);
        const speed = 5.4;
        if (mag > 0.01) {
          vx = (vx / mag) * speed;
          vz = (vz / mag) * speed;
          this.droneWhineAccum += dt;
          if (this.droneWhineAccum >= 0.45) {
            this.droneWhineAccum = 0;
            this.portalAudio.emitTacticalCue('drone_whine', this.dronePos, 12);
          }
        }
        this.droneVel.x = vx;
        this.droneVel.z = vz;
      } else {
        this.droneVel.x *= 0.82;
        this.droneVel.z *= 0.82;
      }

      const droneCollisionFilter = (m: import('@babylonjs/core/Meshes/abstractMesh').AbstractMesh) =>
        m.isEnabled() &&
        (m.checkCollisions || m.metadata?.isWorldCollider === true) &&
        m.metadata?.isViewmodel !== true &&
        m.metadata?.isDrone !== true;

      // Axis-separated horizontal wall sweep so the drone slides smoothly along walls & through 0.32m floor vents!
      const dxStep = this.droneVel.x * dt;
      if (Math.abs(dxStep) > 0.0005) {
        this.scratchRay.origin.set(this.dronePos.x, this.dronePos.y + 0.05, this.dronePos.z);
        this.scratchRay.direction.set(Math.sign(dxStep), 0, 0);
        this.scratchRay.length = Math.abs(dxStep) + 0.14;
        const hitX = this.scene.pickWithRay(this.scratchRay, droneCollisionFilter);
        if (!hitX?.hit) {
          this.dronePos.x += dxStep;
        }
      }
      const dzStep = this.droneVel.z * dt;
      if (Math.abs(dzStep) > 0.0005) {
        this.scratchRay.origin.set(this.dronePos.x, this.dronePos.y + 0.05, this.dronePos.z);
        this.scratchRay.direction.set(0, 0, Math.sign(dzStep));
        this.scratchRay.length = Math.abs(dzStep) + 0.14;
        const hitZ = this.scene.pickWithRay(this.scratchRay, droneCollisionFilter);
        if (!hitZ?.hit) {
          this.dronePos.z += dzStep;
        }
      }

      // Gravity + true ceiling & surface floor raycasts (supports desks, crates, ramps, 2F slabs, and vent ceilings!)
      this.droneVel.y -= 13.5 * dt;
      let nextY = this.dronePos.y + this.droneVel.y * dt;

      if (this.droneVel.y > 0) {
        this.scratchRay.origin.set(this.dronePos.x, this.dronePos.y, this.dronePos.z);
        this.scratchRay.direction.set(0, 1, 0);
        this.scratchRay.length = Math.max(0.18, nextY - this.dronePos.y + 0.12);
        const ceilHit = this.scene.pickWithRay(this.scratchRay, droneCollisionFilter);
        if (ceilHit?.hit && ceilHit.pickedPoint) {
          nextY = Math.min(nextY, ceilHit.pickedPoint.y - 0.11);
          this.droneVel.y = 0;
        }
      }

      // Downward surface raycast from slight step-up height above current center
      this.scratchRay.origin.set(this.dronePos.x, this.dronePos.y + 0.18, this.dronePos.z);
      this.scratchRay.direction.set(0, -1, 0);
      this.scratchRay.length = 6.0;
      const floorHit = this.scene.pickWithRay(this.scratchRay, droneCollisionFilter);
      const supportY = floorHit?.hit && floorHit.pickedPoint ? floorHit.pickedPoint.y + 0.095 : -4.2;

      if (nextY <= supportY && this.droneVel.y <= 0) {
        this.dronePos.y = supportY;
        this.droneVel.y = 0;
        this.droneGrounded = true;
      } else {
        this.dronePos.y = Math.max(-4.2, nextY);
        this.droneGrounded = false;
      }

      this.droneMesh.position.copyFrom(this.dronePos);
      this.droneMesh.rotation.y = this.droneYaw;
    }

    this.syncIntelCameraTransform();

    // Auto-discover Bomb Sites ONLY when drone has true unobstructed camera FOV + Line-of-Sight!
    if (this.droneAlive && this.mode === 'drone' && !this.droneJammed) {
      const camPos = this.intelCamera.position;
      const camFwd = this.intelCamera.getForwardRay().direction;
      for (const site of this.bombSites) {
        if (!site.discovered && this.hasLineOfSightToSite(camPos, camFwd, site, site.radiusM + 3.2, 0.42)) {
          site.discovered = true;
          this.addPing('yellow_waypoint', `BOMB SITE ${site.id} (${site.callout})`, site.center, 7.0);
          this.portalAudio.emitTacticalCue('ping', site.center, 18);
        }
      }
    }

    // Update & project 3D tactical pings onto active camera viewport (clamped safely away from edges & top/bottom HUD!)
    const cam = this.mode === 'fps' ? activeWorldCamera : this.intelCamera;
    const viewProj = cam.getViewMatrix().multiply(cam.getProjectionMatrix());
    for (let i = this.pings.length - 1; i >= 0; i--) {
      const p = this.pings[i];
      p.remainingSec -= dt;
      if (p.remainingSec <= 0) {
        this.pings.splice(i, 1);
        continue;
      }
      p.distanceM = Number(Vector3.Distance(cam.position, p.worldPos).toFixed(1));
      const clip = Vector3.TransformCoordinates(p.worldPos, viewProj);
      const inFront = Vector3.Dot(p.worldPos.subtract(cam.position), cam.getForwardRay().direction) > 0.12;
      const rawX = (clip.x + 1) * 0.5;
      const rawY = (1 - clip.y) * 0.5;
      // Only show pings comfortably inside the camera frustum & clamp cleanly inside HUD-safe margins!
      p.onScreen = inFront && rawX >= 0.04 && rawX <= 0.96 && rawY >= 0.08 && rawY <= 0.88;
      p.screenX = Number(Math.max(0.14, Math.min(0.86, rawX)).toFixed(4));
      p.screenY = Number(Math.max(0.18, Math.min(0.76, rawY)).toFixed(4));
    }
  }

  private syncIntelCameraTransform(): void {
    if (this.mode === 'drone') {
      this.intelCamera.fov = (72 * Math.PI) / 180;
      this.intelCamera.position.set(this.dronePos.x, this.dronePos.y + 0.11, this.dronePos.z);
      Quaternion.FromEulerAnglesToRef(this.dronePitch, this.droneYaw, 0, this.scratchQuat);
      this.intelCamera.rotationQuaternion!.copyFrom(this.scratchQuat);
    } else if (this.mode === 'cctv') {
      this.intelCamera.fov = (72 * Math.PI) / 180;
      const cam = this.cameras[this.activeCameraIdx];
      if (cam) {
        this.intelCamera.position.copyFrom(cam.position);
        Quaternion.FromEulerAnglesToRef(
          cam.basePitchRad + cam.pitchOffsetRad,
          cam.baseYawRad + cam.yawOffsetRad,
          0,
          this.scratchQuat,
        );
        this.intelCamera.rotationQuaternion!.copyFrom(this.scratchQuat);
      }
    }
    this.intelCamera.computeWorldMatrix();
    void Matrix.IdentityReadOnly;
  }

  public teleportDrone(x: number, y: number, z: number, yawRad = 0): void {
    this.dronePos.set(x, y, z);
    this.droneYaw = yawRad;
    this.droneVel.set(0, 0, 0);
    this.droneMesh.position.copyFrom(this.dronePos);
    this.syncIntelCameraTransform();
  }

  public getHudSnapshot(): IntelHudSnapshot {
    const cam = this.cameras[this.activeCameraIdx] ?? null;
    let activeStatus: IntelHudSnapshot['activeCameraStatus'] = 'LIVE';
    if (this.mode === 'drone') {
      activeStatus = !this.droneAlive ? 'SIGNAL LOST' : this.droneJammed ? 'RF JAMMED' : 'LIVE';
    } else if (cam) {
      activeStatus = !cam.intact ? 'SIGNAL LOST' : cam.empDisabledTimer > 0 ? 'EMP DISABLED' : 'LIVE';
    }
    const droneRoom = this.portalAudio.graph.findRoomAt([
      this.dronePos.x,
      this.dronePos.y,
      this.dronePos.z,
    ]);
    const droneCallout = droneRoom ? `${droneRoom.floor} · ${droneRoom.calloutName}` : '1F · EXTERIOR';

    return {
      mode: this.mode,
      droneAlive: this.droneAlive,
      droneJammed: this.droneJammed,
      droneJumpCooldownSec: Number(this.droneJumpCooldown.toFixed(2)),
      dronePos: [
        Number(this.dronePos.x.toFixed(2)),
        Number(this.dronePos.y.toFixed(2)),
        Number(this.dronePos.z.toFixed(2)),
      ],
      droneCallout,
      activeCameraId: this.mode === 'drone' ? 'recon_drone_1' : cam?.id ?? null,
      activeCameraLabel: this.mode === 'drone' ? 'ATTACKER RECON DRONE' : cam?.label ?? null,
      activeCameraStatus: activeStatus,
      cameras: this.cameras.map((c) => ({
        id: c.id,
        label: c.label,
        sourceKind: c.sourceKind,
        intact: c.intact,
        empDisabled: c.empDisabledTimer > 0,
      })),
      discoveredSites: this.bombSites.filter((s) => s.discovered).map((s) => s.id),
      scannedDefenders: Array.from(this.scannedDefenders),
      pings: this.pings.map((p) => ({
        id: p.id,
        kind: p.kind,
        label: p.label,
        screenX: p.screenX,
        screenY: p.screenY,
        onScreen: p.onScreen,
        distanceM: p.distanceM,
      })),
    };
  }

  public dispose(): void {
    this.droneLedMesh.dispose();
    this.droneMesh.dispose();
    this.intelCamera.dispose();
  }
}
