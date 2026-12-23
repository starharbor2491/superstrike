import type { Scene } from '@babylonjs/core/scene';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Ray } from '@babylonjs/core/Culling/ray';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';

import { CollisionLayer } from '../engine/physics';
import {
  OPERATORS,
  SECONDARY_GADGETS,
  type OperatorId,
  type SecondaryGadgetId,
  type SignatureGadgetId,
  type TeamSide,
} from '../operators/operatorRoster';
import type { DestructionDebrisPool } from '../destruction/debrisPool';
import type { ExplosivesSystem, DestructionWorldRefs } from '../destruction/explosives';
import type { PortalSpatialAudioEngine } from '../audio/portalAudio';

export type DeployedGadgetKind =
  | 'signal_jammer'
  | 'shock_battery'
  | 'laser_mine'
  | 'micro_cam'
  | 'claymore'
  | 'nitro_cell'
  | 'barbed_wire'
  | 'deployable_shield';

export interface DeployedGadgetRecord {
  id: string;
  kind: DeployedGadgetKind;
  ownerTeam: TeamSide;
  ownerOperator: OperatorId;
  position: Vector3;
  normal: Vector3;
  attachedWallId?: string;
  radiusM: number;
  active: boolean;
  destroyed: boolean;
  empDisabledTimer: number;
  electrified: boolean;
  mesh: Mesh;
  fxMesh?: Mesh;
  physicsAgg?: PhysicsAggregate;
}

export interface BioScanPing {
  targetId: string;
  position: [number, number, number];
  distanceM: number;
  expiresAtSec: number;
  source: 'heartbeat' | 'footprint';
  screenX: number;
  screenY: number;
  onScreen: boolean;
  bpm: number;
}

export interface GadgetHudSnapshot {
  operatorId: OperatorId;
  callsign: string;
  signatureId: SignatureGadgetId;
  signatureLabel: string;
  signatureCharges: number;
  signatureActive: boolean;
  signatureEnergyRatio: number; // 0..1 for WRAITH Silent Step / PULSEWAVE scanner
  secondaryId: SecondaryGadgetId;
  secondaryLabel: string;
  secondaryCharges: number;
  reinforcementsRemaining: number;
  shieldEquipped: boolean;
  shieldExtended: boolean;
  flashBlindAlpha: number; // 0..1 whiteout
  concussionAlpha: number; // 0..1 blur/ringing
  bioScannerActive: boolean;
  bioScannerJammed: boolean;
  bioScanPings: BioScanPing[];
  inBarbedWire: boolean;
  shockedTimer: number;
  statusToast: string | null;
  deployedCount: number;
}

export interface GadgetSystemCallbacks {
  onArgusCamDeployed?: (cam: { id: string; position: Vector3; normal: Vector3 }) => void;
  onArgusCamDisabled?: (camId: string, disabledSec: number) => void;
  onArgusCamDestroyed?: (camId: string) => void;
  onEmpPulse?: (origin: Vector3, radiusM: number, durationSec: number) => void;
  onPlayerHeal?: (amount: number, maxOverheal: number) => void;
  onPlayerDamage?: (amount: number, sourcePos: Vector3, label: string) => void;
  onBotGadgetDamage?: (slotId: string, damage: number, sourcePos: Vector3, label: string) => void;
  onBotStunned?: (
    origin: Vector3,
    radiusM: number,
    durationSec: number,
    attackerTeam: TeamSide,
    coneDir?: Vector3,
  ) => number;
  onBotBarbedWire?: (slotId: string, electrified: boolean, wirePos: Vector3) => void;
  onCameraShake?: (trauma: number) => void;
  onVisualChanged?: () => void;
  getEnemyTargets?: () => Array<{
    id: string;
    team: TeamSide;
    position: Vector3;
    alive: boolean;
    silentStepActive?: boolean;
  }>;
}

/**
 * Full Milestone 4 Tactical Gadget Engine powering all 12 Operator Signature Gadgets
 * and all 9 Secondary Gadgets with real Siege counterplay interactions:
 * - VOLT Shock Battery electrifies reinforced walls & barbed wire -> destroys VULCAN Thermite mid-burn (Bandit Tricking!)
 * - CIPHER Signal Jammer creates 2.4m RF denial zone -> freezes drones, blocks Breach/Thermite & scrambles Pulsewave!
 * - STATIC EMP Grenade disables all electronics (VOLT, CIPHER, TRIPWIRE, ARGUS, CCTV, room lights) in 5.2m for 12s!
 * - HAMMER Breach Launcher, FLASHPOINT Concussion, PULSEWAVE Bio-Scanner, AEGIS Extendable Ballistic Shield,
 *   TRIPWIRE Entry Laser Mines, ARGUS Throwable Micro-Cams, WRAITH Silent Step, STIMPACK Overheal Stim Pistol,
 *   plus Frag, Flashbang, Smoke, Breach Charge, Claymore, Impact, Nitro Cell C4, Barbed Wire & Deployable Shield.
 */
export class TacticalGadgetSystem {
  private readonly scene: Scene;
  private readonly viewmodelCamera: Camera;
  private debris: DestructionDebrisPool;
  private world: DestructionWorldRefs;
  private readonly explosives: ExplosivesSystem;
  private readonly portalAudio: PortalSpatialAudioEngine;
  private readonly callbacks: GadgetSystemCallbacks;

  public setWorldRefs(debris: DestructionDebrisPool, world: DestructionWorldRefs): void {
    this.clearAllDeployed();
    this.debris = debris;
    this.world = world;
  }

  private operatorId: OperatorId = 'vulcan';
  private secondaryId: SecondaryGadgetId = 'smoke';
  private signatureCharges = 2;
  private secondaryCharges = 2;
  private reinforcementsRemaining = 0;

  // Toggleable / rechargeable signature gadget states
  private silentStepActive = false;
  private silentStepEnergy = 10.0; // max 10s
  private bioScannerActive = false;
  private bioScannerEnergy = 10.0; // max 10s rechargeable visor battery
  private bioScannerJammed = false;
  private bioScanPings: BioScanPing[] = [];
  private bioScanPulseAccum = 0;

  // AEGIS Extendable Ballistic Shield
  private shieldEquipped = false;
  private shieldExtended = false;
  private shieldStowed = false;
  private shieldRoot: TransformNode | null = null;
  private readonly shieldBaseMeshes: Mesh[] = [];
  private readonly shieldExtendMeshes: Mesh[] = [];
  private shieldGlassMesh: Mesh | null = null;
  private shieldFlashBurstTimer = 0;

  // Status effects on local player
  private flashBlindTimer = 0;
  private concussionTimer = 0;
  private shockedTimer = 0;
  private inBarbedWire = false;
  private statusToast: string | null = null;
  private statusToastTimer = 0;
  private simTimeSec = 0;
  private empSparkAccum = 0;

  private readonly deployed: DeployedGadgetRecord[] = [];
  private gadgetSeq = 0;

  // Shared PBR/Standard materials (lean draw-call & shader footprint)
  private readonly matDarkMetal: PBRMaterial;
  private readonly matBatteryYellow: PBRMaterial;
  private readonly matJammerPurple: PBRMaterial;
  private readonly matLaserRed: StandardMaterial;
  private readonly matElectricBlue: StandardMaterial;
  private readonly matShieldSteel: PBRMaterial;
  private readonly matShieldGlass: StandardMaterial;
  private readonly matFlashLens: PBRMaterial;
  private readonly matWireMetal: PBRMaterial;

  private readonly scratchRay = new Ray(Vector3.Zero(), Vector3.Forward(), 40);
  private readonly scratchDelta = new Vector3();
  private readonly scratchProj = new Vector3();
  private readonly unitViewport = new Viewport(0, 0, 1, 1);
  private lastWorldCamera: Camera | null = null;

  constructor(
    scene: Scene,
    viewmodelCamera: Camera,
    debris: DestructionDebrisPool,
    world: DestructionWorldRefs,
    explosives: ExplosivesSystem,
    portalAudio: PortalSpatialAudioEngine,
    callbacks: GadgetSystemCallbacks = {},
  ) {
    this.scene = scene;
    this.viewmodelCamera = viewmodelCamera;
    this.debris = debris;
    this.world = world;
    this.explosives = explosives;
    this.portalAudio = portalAudio;
    this.callbacks = callbacks;

    this.matDarkMetal = this.makePbr('gad_dark_metal', [0.16, 0.18, 0.21], 0.48, 0.52);
    this.matBatteryYellow = this.makePbr('gad_battery_yellow', [1.0, 1.0, 1.0], 0.44, 0.26);
    this.matBatteryYellow.albedoTexture = createVoltBatteryTexture(scene);
    this.matJammerPurple = this.makePbr('gad_jammer_purple', [0.22, 0.20, 0.28], 0.50, 0.42);
    this.matShieldSteel = this.makePbr('gad_shield_steel', [1.0, 1.0, 1.0], 0.48, 0.52);
    this.matShieldSteel.albedoTexture = createAegisShieldTexture(scene);
    this.matWireMetal = this.makePbr('gad_wire_metal', [0.36, 0.39, 0.42], 0.42, 0.72);
    this.matFlashLens = this.makePbr('gad_flash_lens', [0.18, 0.24, 0.30], 0.16, 0.15);
    this.matFlashLens.emissiveColor = new Color3(0.03, 0.08, 0.11);

    this.matLaserRed = new StandardMaterial('gad_laser_red', scene);
    this.matLaserRed.emissiveColor = new Color3(1.0, 0.14, 0.14);
    this.matLaserRed.disableLighting = true;
    this.matLaserRed.alpha = 0.72;

    this.matElectricBlue = new StandardMaterial('gad_electric_blue', scene);
    this.matElectricBlue.emissiveColor = new Color3(0.32, 0.90, 1.0);
    this.matElectricBlue.disableLighting = true;
    this.matElectricBlue.alpha = 0.92;

    this.matShieldGlass = new StandardMaterial('gad_shield_glass', scene);
    this.matShieldGlass.diffuseColor = new Color3(0.24, 0.48, 0.62);
    this.matShieldGlass.emissiveColor = new Color3(0.06, 0.14, 0.20);
    this.matShieldGlass.alpha = 0.14;
    this.matShieldGlass.backFaceCulling = false;

    this.buildAegisViewmodelShield();
    this.configureForOperator('vulcan', 'smoke');
  }

  private makePbr(
    name: string,
    rgb: [number, number, number],
    roughness: number,
    metallic: number,
  ): PBRMaterial {
    const m = new PBRMaterial(name, this.scene);
    m.albedoColor = new Color3(rgb[0], rgb[1], rgb[2]);
    m.roughness = roughness;
    m.metallic = metallic;
    m.usePhysicalLightFalloff = false;
    m.environmentIntensity = 0.65;
    return m;
  }

  private buildAegisViewmodelShield(): void {
    const root = new TransformNode('aegis_vm_shield_root', this.scene);
    root.parent = this.viewmodelCamera;
    root.position.set(-0.20, -0.06, -0.48);

    const makeBox = (
      name: string,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: PBRMaterial | StandardMaterial,
      rotY = 0,
    ) => {
      const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, this.scene);
      m.position.set(x, y, z);
      if (rotY !== 0) m.rotation.y = rotY;
      m.material = mat;
      m.isPickable = false;
      return m;
    };

    const mergeInto = (
      name: string,
      parts: Mesh[],
      mat: PBRMaterial | StandardMaterial,
      bucket: Mesh[],
    ) => {
      const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false);
      if (merged) {
        merged.name = name;
        merged.parent = root;
        merged.material = mat;
        merged.isPickable = false;
        merged.metadata = { isViewmodel: true, isWorldCollider: false, surfaceMaterial: 'ballistic_shield' };
        bucket.push(merged);
      }
    };

    // Open ballistic glass viewport centered cleanly on optical axis: X [-0.155..+0.155], Y [-0.055..+0.095]
    // Merge base shield sub-parts by material (5 draw calls instead of 18!)
    mergeInto(
      'aegis_armor_body',
      [
        makeBox('aegis_brow_top', 0.46, 0.13, 0.028, 0, 0.16, 0, this.matShieldSteel),
        makeBox('aegis_blast_lower', 0.46, 0.42, 0.028, 0, -0.265, 0, this.matShieldSteel),
        makeBox('aegis_pillar_left', 0.075, 0.15, 0.030, -0.192, 0.02, 0, this.matShieldSteel),
        makeBox('aegis_pillar_right', 0.075, 0.15, 0.030, 0.192, 0.02, 0, this.matShieldSteel),
      ],
      this.matShieldSteel,
      this.shieldBaseMeshes,
    );

    mergeInto(
      'aegis_viewport_bezel_and_housing',
      [
        makeBox('aegis_bezel_top', 0.34, 0.016, 0.034, 0, 0.098, 0, this.matDarkMetal),
        makeBox('aegis_bezel_bot', 0.34, 0.016, 0.034, 0, -0.058, 0, this.matDarkMetal),
        makeBox('aegis_bezel_l', 0.016, 0.172, 0.034, -0.162, 0.02, 0, this.matDarkMetal),
        makeBox('aegis_bezel_r', 0.016, 0.172, 0.034, 0.162, 0.02, 0, this.matDarkMetal),
        makeBox('aegis_flash_housing', 0.23, 0.026, 0.036, 0, 0.122, -0.004, this.matDarkMetal),
      ],
      this.matDarkMetal,
      this.shieldBaseMeshes,
    );

    const flashBezelRim = makeBox('aegis_flash_bezel_rim', 0.20, 0.014, 0.038, 0, 0.122, -0.002, this.matWireMetal);
    flashBezelRim.parent = root;
    flashBezelRim.metadata = { isViewmodel: true, isWorldCollider: false, surfaceMaterial: 'ballistic_shield' };
    this.shieldBaseMeshes.push(flashBezelRim);

    // 5 discrete recessed dark-glass strobe emitter lenses merged into 1 mesh (flares only on [3] FLASH!)
    const flashLenses: Mesh[] = [];
    for (let idx = 0; idx < 5; idx++) {
      const lx = -0.072 + idx * 0.036;
      flashLenses.push(makeBox(`aegis_flash_lens_${idx}`, 0.024, 0.010, 0.040, lx, 0.122, 0.0, this.matFlashLens));
    }
    mergeInto('aegis_flash_lenses_merged', flashLenses, this.matFlashLens, this.shieldBaseMeshes);

    // Crystal-clear tinted ballistic glass pane sitting inside the open frame (alpha = 0.14)
    const glass = MeshBuilder.CreateBox(
      'aegis_shield_viewport_glass',
      { width: 0.31, height: 0.15, depth: 0.010 },
      this.scene,
    );
    glass.parent = root;
    glass.position.set(0, 0.02, 0);
    glass.material = this.matShieldGlass;
    glass.isPickable = false;
    glass.metadata = { isViewmodel: true, isWorldCollider: false, surfaceMaterial: 'ballistic_shield' };

    // Extendable armored full-body side & top flank wings merged into 1 mesh (deployed on [F])
    mergeInto(
      'aegis_extend_wings_merged',
      [
        makeBox('aegis_wing_left', 0.17, 0.78, 0.022, -0.31, -0.08, 0.03, this.matShieldSteel, 0.24),
        makeBox('aegis_wing_right', 0.17, 0.78, 0.022, 0.31, -0.08, 0.03, this.matShieldSteel, -0.24),
        makeBox('aegis_wing_top_visor', 0.62, 0.10, 0.022, 0, 0.27, 0.015, this.matShieldSteel, 0),
      ],
      this.matShieldSteel,
      this.shieldExtendMeshes,
    );

    this.shieldRoot = root;
    this.shieldGlassMesh = glass;
    this.setShieldVisibility(false, false);
  }

  private lastAdsAlpha = 0;

  private updateAegisShieldTransform(adsAlpha: number): void {
    this.lastAdsAlpha = Math.max(0, Math.min(1, adsAlpha));
    if (!this.shieldRoot) return;
    if (this.shieldExtended) {
      // Extended: full-body armored cover centered cleanly around the tinted ballistic viewport slit
      this.shieldRoot.position.set(0.0, -0.02, -0.44);
      this.shieldRoot.rotation.set(0, 0, 0);
    } else {
      // Collapsed combat stance: shield angled onto left flank (right steel edge X <= -0.13 in hipfire)
      // and smoothly tucks further left-down on ADS (X_right <= -0.34) for 100% unobstructed P226 iron sights!
      const t = this.lastAdsAlpha;
      this.shieldRoot.position.set(
        -0.36 - 0.18 * t,
        -0.08 - 0.16 * t,
        -0.46 - 0.04 * t,
      );
      this.shieldRoot.rotation.set(0, 0.26 + 0.34 * t, 0.06 * t);
    }
  }

  public getShieldTransformDebug(): {
    equipped: boolean;
    extended: boolean;
    stowed: boolean;
    rootPos: [number, number, number];
    rootRotY: number;
    estimatedRightEdgeX: number;
  } {
    const px = this.shieldRoot?.position.x ?? 0;
    const py = this.shieldRoot?.position.y ?? 0;
    const pz = this.shieldRoot?.position.z ?? 0;
    const ry = this.shieldRoot?.rotation.y ?? 0;
    // Rightmost local shield corner sits at local x = +0.23, z = ±0.015
    const rightEdgeX = px + 0.23 * Math.cos(ry) + 0.015 * Math.abs(Math.sin(ry));
    return {
      equipped: this.shieldEquipped,
      extended: this.shieldExtended,
      stowed: this.shieldStowed,
      rootPos: [Number(px.toFixed(3)), Number(py.toFixed(3)), Number(pz.toFixed(3))],
      rootRotY: Number(ry.toFixed(3)),
      estimatedRightEdgeX: Number(rightEdgeX.toFixed(3)),
    };
  }

  private viewmodelHidden = false;

  public setViewmodelVisible(visible: boolean): void {
    const nextHidden = !visible;
    if (this.viewmodelHidden === nextHidden) return;
    this.viewmodelHidden = nextHidden;
    this.setShieldVisibility(this.shieldEquipped, this.shieldExtended);
  }

  private setShieldVisibility(equipped: boolean, extended: boolean): void {
    this.shieldEquipped = equipped;
    const visible = equipped && !this.shieldStowed && !this.viewmodelHidden;
    this.shieldExtended = visible && extended;
    for (const m of this.shieldBaseMeshes) m.setEnabled(visible);
    this.shieldGlassMesh?.setEnabled(visible);
    for (const m of this.shieldExtendMeshes) m.setEnabled(this.shieldExtended);
    this.updateAegisShieldTransform(this.lastAdsAlpha);
  }

  /** Stows AEGIS ballistic shield on the operator's back when switching to `[2]` sidearm only, or restores it on `[1]`. */
  public setShieldStowed(stowed: boolean): void {
    if (!this.shieldEquipped) {
      this.shieldStowed = false;
      return;
    }
    this.shieldStowed = stowed;
    if (!stowed && this.statusToast?.includes('STROBE FLASH')) {
      this.statusToast = null;
      this.statusToastTimer = 0;
    }
    this.setShieldVisibility(true, stowed ? false : this.shieldExtended);
    this.callbacks.onVisualChanged?.();
  }

  public getViewmodelMeshes(): AbstractMesh[] {
    const out: AbstractMesh[] = [];
    if (this.shieldEquipped && !this.shieldStowed) {
      for (const m of this.shieldBaseMeshes) {
        if (!m.isDisposed()) out.push(m);
      }
      if (this.shieldGlassMesh && !this.shieldGlassMesh.isDisposed()) {
        out.push(this.shieldGlassMesh);
      }
      if (this.shieldExtended) {
        for (const m of this.shieldExtendMeshes) {
          if (!m.isDisposed()) out.push(m);
        }
      }
    }
    return out;
  }

  /** Pre-compiles AEGIS ballistic shield materials on boot so switching to AEGIS never stalls or fails mid-match. */
  public async prewarmMaterialsAsync(): Promise<void> {
    const sampleSteel = this.shieldBaseMeshes[0];
    const sampleGlass = this.shieldGlassMesh;
    const tasks: Promise<void>[] = [];
    const safeCompile = (mesh: Mesh | null | undefined, mat: PBRMaterial | StandardMaterial) => {
      if (!mesh || mesh.isDisposed()) return;
      tasks.push(
        mat.forceCompilationAsync(mesh).catch(() => {
          // Non-fatal fallback; material compiles normally on equip
        }),
      );
    };
    safeCompile(sampleSteel, this.matShieldSteel);
    safeCompile(this.shieldBaseMeshes[1], this.matDarkMetal);
    safeCompile(this.shieldBaseMeshes[2], this.matWireMetal);
    safeCompile(this.shieldBaseMeshes[3], this.matFlashLens);
    safeCompile(sampleGlass, this.matShieldGlass);
    await Promise.all(tasks);
  }

  public configureForOperator(operatorId: OperatorId, secondaryId?: SecondaryGadgetId): void {
    const op = OPERATORS[operatorId];
    this.operatorId = operatorId;
    this.secondaryId = secondaryId ?? op.secondaryGadgetOptions[0];
    this.signatureCharges = op.signatureGadget.charges;
    this.secondaryCharges = SECONDARY_GADGETS[this.secondaryId].defaultCount;
    this.reinforcementsRemaining = op.defaultReinforcements;

    this.silentStepActive = false;
    this.silentStepEnergy = 10.0;
    this.bioScannerActive = false;
    this.bioScannerEnergy = 10.0;
    this.bioScannerJammed = false;
    this.bioScanPings = [];
    this.flashBlindTimer = 0;
    this.concussionTimer = 0;
    this.shockedTimer = 0;
    this.inBarbedWire = false;
    this.statusToast = null;
    this.statusToastTimer = 0;
    this.shieldStowed = false;

    this.setShieldVisibility(Boolean(op.usesBallisticShieldPrimary), false);
    this.callbacks.onVisualChanged?.();
  }

  public clearAllDeployed(): void {
    for (const g of this.deployed) {
      g.physicsAgg?.dispose();
      g.physicsAgg = undefined;
      if (!g.mesh.isDisposed()) g.mesh.dispose();
      if (g.fxMesh && !g.fxMesh.isDisposed()) g.fxMesh.dispose();
    }
    this.deployed.length = 0;
    this.bioScanPings = [];
    this.flashBlindTimer = 0;
    this.concussionTimer = 0;
    this.shockedTimer = 0;
    this.statusToast = null;
    this.statusToastTimer = 0;
    this.callbacks.onVisualChanged?.();
  }

  public isPositionJammed(pos: Vector3): boolean {
    for (let i = 0; i < this.deployed.length; i++) {
      const g = this.deployed[i];
      if (g.kind !== 'signal_jammer' || !g.active || g.destroyed || g.empDisabledTimer > 0) continue;
      if (Vector3.DistanceSquared(pos, g.position) <= g.radiusM * g.radiusM) {
        return true;
      }
    }
    return false;
  }

  public isWallElectrified(wallId: string): boolean {
    for (let i = 0; i < this.deployed.length; i++) {
      const g = this.deployed[i];
      if (g.kind !== 'shock_battery' || !g.active || g.destroyed || g.empDisabledTimer > 0) continue;
      if (g.attachedWallId === wallId) return true;
    }
    return false;
  }

  public isSilentStepActive(): boolean {
    return this.silentStepActive && this.silentStepEnergy > 0.05;
  }

  public isShieldBlockingFrontal(): boolean {
    return this.shieldEquipped && !this.shieldStowed;
  }

  public isShieldExtended(): boolean {
    return this.shieldExtended && !this.shieldStowed;
  }

  /**
   * Evaluates whether an incoming enemy ballistic shot is intercepted by the local operator's
   * AEGIS ballistic shield (full ~150° frontal protection including headshots when extended;
   * ~85° torso/limb cover when collapsed & not ADSing so flanks and ADS head-peeks remain counterable).
   */
  public isFrontalShotBlockedByShield(
    shotFromPos: Vector3,
    playerEyePos: Vector3,
    playerForward: Vector3,
    adsAlpha: number,
    headshot: boolean,
  ): boolean {
    if (!this.shieldEquipped || this.shieldStowed) return false;
    const dx = shotFromPos.x - playerEyePos.x;
    const dz = shotFromPos.z - playerEyePos.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return this.shieldExtended;
    const fLen = Math.hypot(playerForward.x, playerForward.z) || 1;
    const dot = (dx * playerForward.x + dz * playerForward.z) / (len * fLen);
    if (this.shieldExtended) {
      // Extended full-body wings cover ~150° frontal arc including headshots!
      return dot > 0.25;
    }
    // Collapsed hipfire stance covers ~85° frontal torso/limb cone; aiming down sights exposes the right side/head!
    if (adsAlpha >= 0.45) return false;
    if (headshot) return dot > 0.90;
    return dot > 0.65;
  }

  public getMovementSpeedMultiplier(): number {
    let mult = 1.0;
    if (this.inBarbedWire) mult *= 0.55;
    if (this.shieldExtended && !this.shieldStowed) mult *= 0.68;
    if (this.concussionTimer > 0) mult *= 0.82;
    return mult;
  }

  public toggleAegisShieldExtend(): boolean {
    if (!this.shieldEquipped || this.shieldStowed) return false;
    this.setShieldVisibility(true, !this.shieldExtended);
    this.toast(this.shieldExtended ? 'AEGIS SHIELD EXTENDED — FULL FRONTAL COVER' : 'AEGIS SHIELD COLLAPSED');
    this.callbacks.onVisualChanged?.();
    return true;
  }

  /**
   * Executes the currently equipped operator's Signature Gadget (`[3]` / `[Middle Click]`).
   */
  public activateSignatureGadget(
    eyePos: Vector3,
    aimDir: Vector3,
    footPos: Vector3,
  ): { ok: boolean; action: string; detail?: string } {
    const op = OPERATORS[this.operatorId];
    const sigId = op.signatureGadget.id;

    switch (sigId) {
      case 'thermite_cutter': {
        const hasArmedThermite = this.explosives.hasDeployedCharge('thermite');
        if (!hasArmedThermite && this.signatureCharges <= 0) {
          return { ok: false, action: 'no_charges', detail: 'thermite_cutter' };
        }
        const res = this.explosives.deployOrDetonateCharge('thermite', eyePos, aimDir);
        // Decrement both on clean deployment AND when destroyed on placement by an electrified wall!
        if (res.action === 'deployed' || (!hasArmedThermite && res.action === 'blocked_electrified')) {
          this.signatureCharges = Math.max(0, this.signatureCharges - 1);
        }
        return { ok: res.ok, action: res.action, detail: 'thermite_cutter' };
      }

      case 'breach_launcher': {
        if (this.signatureCharges <= 0) return { ok: false, action: 'no_charges' };
        const hit = this.raycastWorld(eyePos, aimDir, 42);
        if (!hit) return { ok: false, action: 'no_target' };
        this.signatureCharges -= 1;
        this.explosives.triggerExternalBlast(hit.point, 3.2, 85, false);
        this.toast(`HAMMER BREACH ROUND DETONATED (${this.signatureCharges} left)`);
        return { ok: true, action: 'breach_launched', detail: hit.meshName };
      }

      case 'emp_grenade': {
        if (this.signatureCharges <= 0) return { ok: false, action: 'no_charges' };
        this.signatureCharges -= 1;
        const hit = this.raycastWorld(eyePos, aimDir, 18);
        const detPos = hit
          ? hit.point.add(hit.normal.scale(0.35))
          : eyePos.add(aimDir.scale(8.5));
        const disabledCount = this.detonateEmpPulse(detPos, 5.2, 12.0);
        this.toast(`STATIC EMP PULSE — ${disabledCount} ELECTRONICS DISABLED (12s)`);
        return { ok: true, action: 'emp_detonated', detail: `disabled:${disabledCount}` };
      }

      case 'concussion_launcher': {
        if (this.signatureCharges <= 0) return { ok: false, action: 'no_charges' };
        this.signatureCharges -= 1;
        const hit = this.raycastWorld(eyePos, aimDir, 32);
        const detPos = hit ? hit.point.add(hit.normal.scale(0.4)) : eyePos.add(aimDir.scale(10));
        this.portalAudio.emitTacticalCue('concussion', detPos, 32);
        this.debris.spawnBurst('spark', detPos, Vector3.Up(), 14, 4.5, 0.02);
        const distSelf = Vector3.Distance(eyePos, detPos);
        if (distSelf < 5.0) {
          this.concussionTimer = Math.max(this.concussionTimer, 4.0 * (1 - distSelf / 5.5));
        }
        const stunnedBots = this.callbacks.onBotStunned?.(detPos, 6.2, 4.2, op.team) ?? 0;
        this.callbacks.onCameraShake?.(0.38);
        this.toast(
          stunnedBots > 0
            ? `FLASHPOINT CONCUSSION — ${stunnedBots} HOSTILE${stunnedBots > 1 ? 'S' : ''} DISORIENTED (${this.signatureCharges} left)`
            : `FLASHPOINT CONCUSSION DETONATED (${this.signatureCharges} left)`,
        );
        return { ok: true, action: 'concussion_detonated', detail: `stunned:${stunnedBots}` };
      }

      case 'bio_scanner': {
        if (!this.bioScannerActive && this.bioScannerEnergy < 1.2) {
          this.toast('PULSEWAVE BIO-SCANNER RECHARGING');
          return { ok: false, action: 'recharging' };
        }
        this.bioScannerActive = !this.bioScannerActive;
        if (this.bioScannerActive) {
          this.runBioScanSweep(eyePos, aimDir);
          this.toast(
            this.bioScannerJammed
              ? 'PULSEWAVE SCANNER JAMMED BY RF SIGNAL!'
              : `PULSEWAVE BIO-SCANNER ONLINE (${this.bioScanPings.length} contacts)`,
          );
        } else {
          this.bioScanPings = [];
          this.toast('PULSEWAVE BIO-SCANNER STANDBY');
        }
        return { ok: true, action: this.bioScannerActive ? 'scanner_on' : 'scanner_off' };
      }

      case 'extendable_shield': {
        if (this.shieldStowed) {
          this.toast('EQUIP [1] SHIELD TO FIRE STROBE FLASH');
          return { ok: false, action: 'shield_stowed' };
        }
        if (this.signatureCharges <= 0) {
          this.toast('AEGIS STROBE DEPLETED — PRESS [F] TO EXTEND/COLLAPSE SHIELD');
          return { ok: false, action: 'no_charges' };
        }
        this.signatureCharges -= 1;
        this.shieldFlashBurstTimer = 0.35;
        const flashOrigin = eyePos.add(aimDir.scale(0.55));
        this.debris.spawnBurst('spark', flashOrigin, aimDir, 18, 5.2, 0.02);
        this.portalAudio.emitTacticalCue('gadget', flashOrigin, 22);
        const blindedBots = this.callbacks.onBotStunned?.(flashOrigin, 7.5, 3.6, op.team, aimDir) ?? 0;
        this.toast(
          blindedBots > 0
            ? `AEGIS STROBE BLINDED ${blindedBots} HOSTILE${blindedBots > 1 ? 'S' : ''} (${this.signatureCharges} left)`
            : `AEGIS SHIELD FLASH BURST (${this.signatureCharges} left)`,
        );
        return { ok: true, action: 'shield_flash', detail: `blinded:${blindedBots}` };
      }

      case 'signal_jammer': {
        if (this.signatureCharges <= 0) return { ok: false, action: 'no_charges' };
        this.signatureCharges -= 1;
        const fwdFlat = this.getFlatForward(aimDir);
        const placePos = new Vector3(footPos.x + fwdFlat.x * 1.0, footPos.y + 0.08, footPos.z + fwdFlat.z * 1.0);
        const rec = this.spawnDeployedGadget('signal_jammer', placePos, Vector3.Up(), 2.4);
        this.portalAudio.emitTacticalCue('gadget', placePos, 12);
        this.toast(`CIPHER RF JAMMER DEPLOYED (${this.signatureCharges} left)`);
        return { ok: true, action: 'jammer_deployed', detail: rec.id };
      }

      case 'shock_battery': {
        if (this.signatureCharges <= 0) return { ok: false, action: 'no_charges' };
        // Attach to nearest reinforced soft wall within 3.2m (or barbed wire within 2.5m) -> Bandit Tricking!
        let bestWallId: string | undefined;
        const fwdFlat = this.getFlatForward(aimDir);
        let placePos = new Vector3(footPos.x + fwdFlat.x * 1.0, footPos.y + 0.12, footPos.z + fwdFlat.z * 1.0);
        const placeNormal = new Vector3(-fwdFlat.x, 0, -fwdFlat.z);
        placeNormal.normalize();
        let bestDist = 3.2;
        for (const w of this.world.softWalls) {
          if (!w.isWallReinforced()) continue;
          const d = Vector3.Distance(footPos, w.root.position);
          if (d < bestDist) {
            bestDist = d;
            bestWallId = w.id;
            const nX = Math.sin(w.yawRad);
            const nZ = Math.cos(w.yawRad);
            const dx = footPos.x - w.root.position.x;
            const dz = footPos.z - w.root.position.z;
            const sideSign = dx * nX + dz * nZ >= 0 ? 1 : -1;
            placeNormal.set(nX * sideSign, 0, nZ * sideSign).normalize();
            // Place cleanly on the floor 0.34m off the wall center toward the defender side (outside steel plate!)
            placePos = new Vector3(
              w.root.position.x + placeNormal.x * 0.34,
              footPos.y + 0.12,
              w.root.position.z + placeNormal.z * 0.34,
            );
          }
        }
        // Check barbed wire nearby if no reinforced wall found
        let electrifiedWire: DeployedGadgetRecord | null = null;
        if (!bestWallId) {
          for (const g of this.deployed) {
            if (g.kind === 'barbed_wire' && !g.destroyed && Vector3.Distance(footPos, g.position) < 2.6) {
              electrifiedWire = g;
              placePos = g.position.clone();
              break;
            }
          }
        }
        this.signatureCharges -= 1;
        const rec = this.spawnDeployedGadget('shock_battery', placePos, placeNormal, 1.8, bestWallId);
        if (electrifiedWire) electrifiedWire.electrified = true;
        this.portalAudio.emitTacticalCue('shock', placePos, 18);

        // BANDIT TRICKING: immediately destroy any VULCAN Thermite Cutter currently burning on this wall!
        let tricked = false;
        if (bestWallId) {
          tricked = this.explosives.destroyActiveChargeOnWall(bestWallId, 'VOLT SHOCK BATTERY');
        }
        this.toast(
          tricked
            ? 'VOLT BANDIT TRICK! THERMITE CUTTER DESTROYED MID-BURN!'
            : bestWallId
              ? `VOLT SHOCK BATTERY ELECTRIFIED WALL ${bestWallId}`
              : `VOLT SHOCK BATTERY DEPLOYED (${this.signatureCharges} left)`,
        );
        return { ok: true, action: tricked ? 'bandit_trick_success' : 'battery_deployed', detail: bestWallId ?? rec.id };
      }

      case 'laser_mine': {
        if (this.signatureCharges <= 0) return { ok: false, action: 'no_charges' };
        const hit = this.raycastWorld(eyePos, aimDir, 3.6);
        if (!hit) {
          this.toast('AIM AT A DOORFRAME OR WALL TO MOUNT TRIPWIRE');
          return { ok: false, action: 'no_surface' };
        }
        const placePos = hit.point.add(hit.normal.scale(0.05));
        const placeNorm = hit.normal;
        this.signatureCharges -= 1;
        const rec = this.spawnDeployedGadget('laser_mine', placePos, placeNorm, 1.35);
        this.portalAudio.emitTacticalCue('gadget', placePos, 10);
        this.toast(`TRIPWIRE ENTRY LASER MINE ARMED (${this.signatureCharges} left)`);
        return { ok: true, action: 'laser_mine_deployed', detail: rec.id };
      }

      case 'micro_cam': {
        if (this.signatureCharges <= 0) return { ok: false, action: 'no_charges' };
        const hit = this.raycastWorld(eyePos, aimDir, 24);
        if (!hit) return { ok: false, action: 'no_surface' };
        this.signatureCharges -= 1;
        const placePos = hit.point.add(hit.normal.scale(0.06));
        const rec = this.spawnDeployedGadget('micro_cam', placePos, hit.normal, 0.35);
        this.callbacks.onArgusCamDeployed?.({ id: rec.id, position: placePos.clone(), normal: hit.normal.clone() });
        this.portalAudio.emitTacticalCue('gadget', placePos, 12);
        this.toast(`ARGUS BULLETPROOF MICRO-CAM ONLINE (${this.signatureCharges} left)`);
        return { ok: true, action: 'micro_cam_deployed', detail: rec.id };
      }

      case 'silent_step': {
        if (!this.silentStepActive && this.silentStepEnergy < 1.5) {
          return { ok: false, action: 'recharging' };
        }
        this.silentStepActive = !this.silentStepActive;
        this.toast(this.silentStepActive ? 'WRAITH SILENT STEP ACTIVE (-85% FOOTSTEPS)' : 'WRAITH SILENT STEP OFF');
        return { ok: true, action: this.silentStepActive ? 'silent_step_on' : 'silent_step_off' };
      }

      case 'stim_pistol': {
        if (this.signatureCharges <= 0) return { ok: false, action: 'no_charges' };
        this.signatureCharges -= 1;
        this.callbacks.onPlayerHeal?.(40, 145);
        this.portalAudio.emitTacticalCue('stim', eyePos, 14);
        this.toast(`STIMPACK TRAUMA DART: +40 HP OVERHEAL (${this.signatureCharges} left)`);
        return { ok: true, action: 'stim_fired' };
      }
    }
  }

  /**
   * Executes the equipped operator's Secondary Gadget (`[G]` in match / `[H]` in sandbox).
   */
  public activateSecondaryGadget(
    eyePos: Vector3,
    aimDir: Vector3,
    footPos: Vector3,
  ): { ok: boolean; action: string; detail?: string } {
    // Allow remote Nitro Cell C4 detonation even when 0 charges remain
    if (this.secondaryId === 'nitro_cell') {
      const armedC4 = this.deployed.find((g) => g.kind === 'nitro_cell' && g.active && !g.destroyed);
      if (armedC4) {
        // Defender Nitro Cells are ONLY disrupted by enemy EMP — friendly Defender RF Jammers NEVER block friendly C4!
        if (armedC4.empDisabledTimer > 0) {
          this.toast('NITRO CELL EMP DISABLED!');
          return { ok: false, action: 'emp_disabled' };
        }
        const pos = armedC4.position.clone();
        this.destroyGadgetRecord(armedC4);
        this.explosives.triggerExternalBlast(pos, 3.8, 155, false);
        this.toast('NITRO CELL DETONATED!');
        return { ok: true, action: 'nitro_detonated' };
      }
    }

    // Allow remote Soft Breach Charge detonation even after placing the final charge (secondaryCharges === 0)!
    if (this.secondaryId === 'breach_charge' && this.explosives.hasDeployedCharge('breach')) {
      const res = this.explosives.deployOrDetonateCharge('breach', eyePos, aimDir);
      return { ok: res.ok, action: res.action };
    }

    if (this.secondaryCharges <= 0) return { ok: false, action: 'no_charges' };

    switch (this.secondaryId) {
      case 'frag': {
        const ok = this.explosives.throwFrag(eyePos, aimDir, 1.8, 13.5);
        if (ok) this.secondaryCharges -= 1;
        return { ok, action: ok ? 'frag_thrown' : 'busy' };
      }
      case 'impact': {
        const ok = this.explosives.throwImpactGrenade(eyePos, aimDir, 20.0);
        if (ok) this.secondaryCharges -= 1;
        return { ok, action: ok ? 'impact_thrown' : 'busy' };
      }
      case 'breach_charge': {
        const res = this.explosives.deployOrDetonateCharge('breach', eyePos, aimDir);
        if (res.action === 'deployed' || res.action === 'blocked_electrified') {
          this.secondaryCharges = Math.max(0, this.secondaryCharges - 1);
        }
        return { ok: res.ok, action: res.action };
      }
      case 'smoke': {
        this.secondaryCharges -= 1;
        const hit = this.raycastWorld(eyePos, aimDir, 18);
        const pos = hit ? hit.point.add(hit.normal.scale(0.35)) : eyePos.add(aimDir.scale(8));
        this.debris.spawnSmokePlume(new Vector3(pos.x, Math.max(0.4, pos.y), pos.z), 9.0, 2.45, [0.76, 0.80, 0.84]);
        this.portalAudio.emitTacticalCue('gadget', pos, 24);
        this.toast(`TACTICAL SMOKE DEPLOYED (${this.secondaryCharges} left)`);
        return { ok: true, action: 'smoke_deployed' };
      }
      case 'flashbang': {
        this.secondaryCharges -= 1;
        const hit = this.raycastWorld(eyePos, aimDir, 16);
        const pos = hit ? hit.point.add(hit.normal.scale(0.35)) : eyePos.add(aimDir.scale(8));
        this.debris.spawnBurst('spark', pos, Vector3.Up(), 20, 5.5, 0.02);
        this.portalAudio.emitTacticalCue('concussion', pos, 32);
        const toFlash = pos.subtract(eyePos);
        const dist = toFlash.length();
        if (dist < 9.0) {
          const facing = Vector3.Dot(aimDir, toFlash.scale(1 / Math.max(0.01, dist)));
          if (facing > 0.25) {
            this.flashBlindTimer = Math.max(this.flashBlindTimer, 2.8 * (1 - dist / 10));
          }
        }
        const blindedBots =
          this.callbacks.onBotStunned?.(pos, 8.8, 3.8, OPERATORS[this.operatorId].team) ?? 0;
        this.toast(
          blindedBots > 0
            ? `FLASHBANG BLINDED ${blindedBots} HOSTILE${blindedBots > 1 ? 'S' : ''} (${this.secondaryCharges} left)`
            : `FLASHBANG DETONATED (${this.secondaryCharges} left)`,
        );
        return { ok: true, action: 'flashbang_detonated', detail: `blinded:${blindedBots}` };
      }
      case 'claymore': {
        this.secondaryCharges -= 1;
        const fwdFlat = this.getFlatForward(aimDir);
        const pos = new Vector3(footPos.x + fwdFlat.x * 1.05, footPos.y + 0.10, footPos.z + fwdFlat.z * 1.05);
        const rec = this.spawnDeployedGadget('claymore', pos, fwdFlat, 2.0);
        this.portalAudio.emitTacticalCue('gadget', pos, 10);
        this.toast(`CLAYMORE ARMED (${this.secondaryCharges} left)`);
        return { ok: true, action: 'claymore_deployed', detail: rec.id };
      }
      case 'nitro_cell': {
        this.secondaryCharges -= 1;
        const hit = this.raycastWorld(eyePos, aimDir, 10);
        let pos: Vector3;
        let norm: Vector3;
        if (hit) {
          pos = hit.point.add(hit.normal.scale(0.06));
          norm = hit.normal;
        } else {
          // Ground throw onto real floor surface below landing arc so C4 NEVER floats in mid-air!
          const flatFwd = this.getFlatForward(aimDir);
          const dropProbe = new Vector3(
            footPos.x + flatFwd.x * 5.2,
            Math.max(eyePos.y + 0.4, footPos.y + 1.8),
            footPos.z + flatFwd.z * 5.2,
          );
          const floorHit = this.raycastWorld(dropProbe, new Vector3(0, -1, 0), 18);
          if (floorHit) {
            pos = floorHit.point.add(floorHit.normal.scale(0.06));
            norm = floorHit.normal;
          } else {
            pos = new Vector3(dropProbe.x, Math.max(0.06, footPos.y + 0.06), dropProbe.z);
            norm = Vector3.Up();
          }
        }
        const rec = this.spawnDeployedGadget('nitro_cell', pos, norm, 3.8);
        this.portalAudio.emitTacticalCue('gadget', pos, 14);
        this.toast('NITRO CELL PLANTED — ACTIVATE AGAIN TO DETONATE');
        return { ok: true, action: 'nitro_planted', detail: rec.id };
      }
      case 'barbed_wire': {
        this.secondaryCharges -= 1;
        const fwdFlat = this.getFlatForward(aimDir);
        const pos = new Vector3(footPos.x + fwdFlat.x * 1.2, footPos.y + 0.08, footPos.z + fwdFlat.z * 1.2);
        const rec = this.spawnDeployedGadget('barbed_wire', pos, Vector3.Up(), 1.25);
        this.portalAudio.emitTacticalCue('gadget', pos, 14);
        this.toast(`RAZOR BARBED WIRE DEPLOYED (${this.secondaryCharges} left)`);
        return { ok: true, action: 'wire_deployed', detail: rec.id };
      }
      case 'deployable_shield': {
        this.secondaryCharges -= 1;
        const fwdFlat = this.getFlatForward(aimDir);
        const pos = new Vector3(footPos.x + fwdFlat.x * 1.25, footPos.y + 0.56, footPos.z + fwdFlat.z * 1.25);
        const rec = this.spawnDeployedGadget('deployable_shield', pos, fwdFlat, 0.9);
        this.portalAudio.emitTacticalCue('gadget', pos, 16);
        this.toast(`DEPLOYABLE BALLISTIC SHIELD SET (${this.secondaryCharges} left)`);
        return { ok: true, action: 'deployable_shield_set', detail: rec.id };
      }
    }
  }

  private getFlatForward(aimDir: Vector3): Vector3 {
    const f = new Vector3(aimDir.x, 0, aimDir.z);
    if (f.lengthSquared() < 1e-4) {
      f.set(0, 0, -1);
    } else {
      f.normalize();
    }
    return f;
  }

  public getSecondaryGadgetId(): SecondaryGadgetId {
    return this.secondaryId;
  }

  public getSecondaryCharges(): number {
    return this.secondaryCharges;
  }

  public consumeSecondaryCharge(): boolean {
    if (this.secondaryCharges <= 0) return false;
    this.secondaryCharges -= 1;
    return true;
  }

  public detonateEmpPulse(origin: Vector3, radiusM: number, durationSec: number): number {
    let disabledCount = 0;
    const rSq = radiusM * radiusM;
    for (let i = 0; i < this.deployed.length; i++) {
      const g = this.deployed[i];
      if (g.destroyed || g.kind === 'barbed_wire' || g.kind === 'deployable_shield') continue;
      if (Vector3.DistanceSquared(origin, g.position) <= rSq) {
        g.empDisabledTimer = Math.max(g.empDisabledTimer, durationSec);
        if (g.fxMesh) g.fxMesh.setEnabled(false);
        this.debris.spawnBurst('spark', g.position.add(new Vector3(0, 0.12, 0)), Vector3.Up(), 14, 3.4, 0.018);
        if (g.kind === 'micro_cam') {
          this.callbacks.onArgusCamDisabled?.(g.id, durationSec);
        }
        disabledCount += 1;
      }
    }
    this.debris.spawnBurst('spark', origin, Vector3.Up(), 26, 6.2, 0.02);
    this.portalAudio.emitTacticalCue('emp', origin, 38);
    this.callbacks.onEmpPulse?.(origin, radiusM, durationSec);
    return disabledCount;
  }

  public destroyGadgetsInRadius(origin: Vector3, radiusM: number): number {
    let count = 0;
    const rSq = radiusM * radiusM;
    for (let i = 0; i < this.deployed.length; i++) {
      const g = this.deployed[i];
      if (g.destroyed) continue;
      if (Vector3.DistanceSquared(origin, g.position) <= rSq) {
        this.destroyGadgetRecord(g);
        count += 1;
      }
    }
    return count;
  }

  public tryShootGadget(mesh: AbstractMesh, isMelee = false): boolean {
    const gid = mesh.metadata?.gadgetId as string | undefined;
    if (!gid) return false;
    const rec = this.deployed.find((g) => g.id === gid && !g.destroyed);
    if (!rec) return false;
    // Bulletproof Argus micro-cams resist bullets (broken by melee/explosives); Deployable shields resist both!
    if (rec.kind === 'deployable_shield' || (rec.kind === 'micro_cam' && !isMelee)) {
      this.debris.spawnBurst('spark', rec.position, rec.normal, 5, 3.0, 0.02);
      return true;
    }
    this.destroyGadgetRecord(rec);
    this.debris.spawnBurst('spark', rec.position, Vector3.Up(), 8, 3.4, 0.02);
    return true;
  }

  private destroyGadgetRecord(rec: DeployedGadgetRecord): void {
    rec.destroyed = true;
    rec.active = false;
    rec.physicsAgg?.dispose();
    rec.physicsAgg = undefined;
    rec.mesh.setEnabled(false);
    rec.fxMesh?.setEnabled(false);
    if (rec.kind === 'micro_cam') {
      this.callbacks.onArgusCamDestroyed?.(rec.id);
    }
    this.callbacks.onVisualChanged?.();
  }

  private spawnDeployedGadget(
    kind: DeployedGadgetKind,
    position: Vector3,
    normal: Vector3,
    radiusM: number,
    attachedWallId?: string,
  ): DeployedGadgetRecord {
    const id = `${kind}_${++this.gadgetSeq}`;
    const op = OPERATORS[this.operatorId];
    let mesh: Mesh;
    let fxMesh: Mesh | undefined;

    if (kind === 'signal_jammer') {
      mesh = MeshBuilder.CreateBox(`gad_${id}`, { width: 0.34, height: 0.16, depth: 0.24 }, this.scene);
      mesh.material = this.matJammerPurple;
      fxMesh = MeshBuilder.CreateCylinder(`gad_fx_${id}`, { diameter: 0.03, height: 0.26, tessellation: 8 }, this.scene);
      fxMesh.parent = mesh;
      fxMesh.position.set(0, 0.16, 0);
      fxMesh.material = this.matElectricBlue;
    } else if (kind === 'shock_battery') {
      mesh = MeshBuilder.CreateBox(`gad_${id}`, { width: 0.36, height: 0.22, depth: 0.22 }, this.scene);
      mesh.material = this.matBatteryYellow;

      // Positive & negative top battery posts + insulated jumper leads connecting cleanly to the reinforced wall face
      const postPos = MeshBuilder.CreateCylinder(
        `gad_${id}_post_pos`,
        { diameter: 0.042, height: 0.05, tessellation: 8 },
        this.scene,
      );
      postPos.parent = mesh;
      postPos.position.set(-0.10, 0.13, -0.04);
      postPos.material = this.matLaserRed;
      postPos.isPickable = false;

      const postNeg = MeshBuilder.CreateCylinder(
        `gad_${id}_post_neg`,
        { diameter: 0.042, height: 0.05, tessellation: 8 },
        this.scene,
      );
      postNeg.parent = mesh;
      postNeg.position.set(0.10, 0.13, -0.04);
      postNeg.material = this.matDarkMetal;
      postNeg.isPickable = false;

      const leadL = MeshBuilder.CreateBox(
        `gad_${id}_lead_l`,
        { width: 0.022, height: 0.022, depth: 0.22 },
        this.scene,
      );
      leadL.parent = mesh;
      leadL.position.set(-0.10, 0.13, -0.14);
      leadL.rotation.x = 0.18;
      leadL.material = this.matDarkMetal;
      leadL.isPickable = false;

      const leadR = MeshBuilder.CreateBox(
        `gad_${id}_lead_r`,
        { width: 0.022, height: 0.022, depth: 0.22 },
        this.scene,
      );
      leadR.parent = mesh;
      leadR.position.set(0.10, 0.13, -0.14);
      leadR.rotation.x = 0.18;
      leadR.material = this.matDarkMetal;
      leadR.isPickable = false;

      // Fine, multi-segment high-voltage branching lightning arcs:
      // Wall-mounted batteries climb the steel reinforcement; free-standing / barbed-wire batteries spark at low clamp height only!
      const arcSegs: Mesh[] = [];
      const arcPaths: Array<{ width: number; pts: Array<[number, number]> }> = attachedWallId
        ? [
            // Left primary trunk anchored directly to positive clamp tip (-0.10, 0.16)
            {
              width: 0.0085,
              pts: [
                [-0.10, 0.16],
                [-0.17, 0.34],
                [-0.11, 0.54],
                [-0.23, 0.76],
                [-0.14, 0.98],
                [-0.27, 1.22],
                [-0.16, 1.46],
                [-0.28, 1.72],
                [-0.18, 1.98],
              ],
            },
            // Right primary trunk anchored directly to negative clamp tip (+0.10, 0.16)
            {
              width: 0.0085,
              pts: [
                [0.10, 0.16],
                [0.18, 0.36],
                [0.12, 0.58],
                [0.25, 0.80],
                [0.15, 1.04],
                [0.29, 1.28],
                [0.18, 1.52],
                [0.26, 1.76],
                [0.14, 2.00],
              ],
            },
            // Left-side secondary fork branching OUT of left trunk at (-0.17, 0.34) along lower steel rib
            {
              width: 0.0055,
              pts: [
                [-0.17, 0.34],
                [-0.31, 0.48],
                [-0.44, 0.66],
                [-0.38, 0.88],
                [-0.54, 1.12],
                [-0.46, 1.38],
                [-0.58, 1.62],
              ],
            },
            // Right-side secondary fork branching OUT of right trunk at (+0.18, 0.36) along steel ribs
            {
              width: 0.0055,
              pts: [
                [0.18, 0.36],
                [0.34, 0.50],
                [0.46, 0.72],
                [0.39, 0.94],
                [0.56, 1.18],
                [0.48, 1.44],
                [0.60, 1.68],
              ],
            },
            // Mid-height cross-bridge filament crackling between the two main trunks
            {
              width: 0.005,
              pts: [
                [-0.14, 0.98],
                [-0.04, 1.06],
                [0.05, 0.97],
                [0.15, 1.04],
              ],
            },
            // Fine clamp-to-clamp discharge spark across base of steel plate
            {
              width: 0.006,
              pts: [
                [-0.10, 0.16],
                [-0.03, 0.22],
                [0.04, 0.18],
                [0.10, 0.16],
              ],
            },
          ]
        : [
            // Compact low-profile clamp-to-clamp discharge spark for barbed wire / floor placement (no floating wall arc)
            {
              width: 0.006,
              pts: [
                [-0.10, 0.16],
                [-0.04, 0.23],
                [0.03, 0.17],
                [0.10, 0.16],
              ],
            },
            {
              width: 0.005,
              pts: [
                [-0.10, 0.16],
                [-0.22, 0.11],
                [-0.32, 0.05],
              ],
            },
            {
              width: 0.005,
              pts: [
                [0.10, 0.16],
                [0.22, 0.12],
                [0.32, 0.05],
              ],
            },
          ];
      let segIdx = 0;
      for (const path of arcPaths) {
        for (let k = 0; k < path.pts.length - 1; k++) {
          const [x0, y0] = path.pts[k];
          const [x1, y1] = path.pts[k + 1];
          const dx = x1 - x0;
          const dy = y1 - y0;
          const len = Math.hypot(dx, dy);
          const seg = MeshBuilder.CreateBox(
            `gad_${id}_arc_${segIdx++}`,
            { width: path.width, height: len + 0.008, depth: 0.007 },
            this.scene,
          );
          seg.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, -0.192);
          seg.rotation.z = -Math.atan2(dx, dy);
          seg.material = this.matElectricBlue;
          seg.isPickable = false;
          arcSegs.push(seg);
        }
      }
      // Crisp bright contact spark nodes directly at the two jumper clamp tips
      for (const cx of [-0.10, 0.10]) {
        const sparkNode = MeshBuilder.CreateSphere(
          `gad_${id}_clamp_spark_${segIdx++}`,
          { diameter: 0.036, segments: 6 },
          this.scene,
        );
        sparkNode.position.set(cx, 0.16, -0.195);
        sparkNode.material = this.matElectricBlue;
        sparkNode.isPickable = false;
        arcSegs.push(sparkNode);
      }

      const mergedArcs = Mesh.MergeMeshes(arcSegs, true, true, undefined, false, false);
      if (mergedArcs) {
        mergedArcs.name = `gad_fx_${id}`;
        mergedArcs.parent = mesh;
        mergedArcs.material = this.matElectricBlue;
        mergedArcs.isPickable = false;
        fxMesh = mergedArcs;
      }
    } else if (kind === 'laser_mine' || kind === 'claymore') {
      mesh = MeshBuilder.CreateBox(`gad_${id}`, { width: 0.18, height: 0.12, depth: 0.08 }, this.scene);
      mesh.material = this.matDarkMetal;
      fxMesh = MeshBuilder.CreateBox(`gad_fx_${id}`, { width: 0.015, height: 0.015, depth: 1.25 }, this.scene);
      fxMesh.parent = mesh;
      // Right-handed lookAt(position + normal) aligns local +Z outward along +normal into the room!
      fxMesh.position.set(0, 0, 0.64);
      fxMesh.material = this.matLaserRed;
      fxMesh.isPickable = false;
    } else if (kind === 'micro_cam') {
      mesh = MeshBuilder.CreateSphere(`gad_${id}`, { diameter: 0.14, segments: 10 }, this.scene);
      mesh.material = this.matDarkMetal;
      fxMesh = MeshBuilder.CreateSphere(`gad_fx_${id}`, { diameter: 0.04, segments: 8 }, this.scene);
      fxMesh.parent = mesh;
      // Right-handed lookAt(position + normal) aligns local +Z outward along +normal into the room!
      fxMesh.position.set(0, 0, 0.065);
      fxMesh.material = this.matElectricBlue;
      fxMesh.isPickable = false;
    } else if (kind === 'barbed_wire') {
      mesh = MeshBuilder.CreateTorus(`gad_${id}`, { diameter: 1.45, thickness: 0.12, tessellation: 14 }, this.scene);
      mesh.material = this.matWireMetal;
    } else if (kind === 'deployable_shield') {
      mesh = MeshBuilder.CreateBox(`gad_${id}`, { width: 1.22, height: 1.12, depth: 0.08 }, this.scene);
      mesh.material = this.matShieldSteel;
      mesh.checkCollisions = true;
    } else {
      // nitro_cell
      mesh = MeshBuilder.CreateBox(`gad_${id}`, { width: 0.22, height: 0.10, depth: 0.14 }, this.scene);
      mesh.material = this.matDarkMetal;
      fxMesh = MeshBuilder.CreateSphere(`gad_fx_${id}`, { diameter: 0.04, segments: 8 }, this.scene);
      fxMesh.parent = mesh;
      fxMesh.position.set(0, 0.06, 0);
      fxMesh.material = this.matLaserRed;
      fxMesh.isPickable = false;
    }

    mesh.position.copyFrom(position);
    if (kind === 'shock_battery') {
      // Align local +Z with outward defender-side normal so local -Z faces the reinforced steel plate
      mesh.rotation.y = Math.atan2(normal.x, normal.z);
    } else if (
      kind === 'claymore' ||
      kind === 'deployable_shield' ||
      kind === 'laser_mine' ||
      kind === 'micro_cam'
    ) {
      mesh.lookAt(position.add(normal));
    }
    mesh.isPickable = true;
    mesh.metadata = {
      isViewmodel: false,
      isWorldCollider: kind === 'deployable_shield',
      gadgetId: id,
      surfaceMaterial: kind === 'deployable_shield' || kind === 'micro_cam' ? 'ballistic_shield' : 'thin_metal',
    };
    mesh.computeWorldMatrix(true);

    let physicsAgg: PhysicsAggregate | undefined;
    if (kind === 'deployable_shield' && this.scene.getPhysicsEngine()) {
      physicsAgg = new PhysicsAggregate(
        mesh,
        PhysicsShapeType.BOX,
        { mass: 0, restitution: 0.05, friction: 0.6 },
        this.scene,
      );
      physicsAgg.shape.filterMembershipMask = CollisionLayer.WORLD_STATIC;
    }

    const rec: DeployedGadgetRecord = {
      id,
      kind,
      ownerTeam: op.team,
      ownerOperator: this.operatorId,
      position: position.clone(),
      normal: normal.clone(),
      attachedWallId,
      radiusM,
      active: true,
      destroyed: false,
      empDisabledTimer: 0,
      electrified: kind === 'shock_battery',
      mesh,
      fxMesh,
      physicsAgg,
    };
    this.deployed.push(rec);
    this.callbacks.onVisualChanged?.();
    return rec;
  }

  private raycastWorld(
    origin: Vector3,
    direction: Vector3,
    maxDist: number,
  ): { point: Vector3; normal: Vector3; meshName: string } | null {
    this.scratchRay.origin.copyFrom(origin);
    this.scratchRay.direction.copyFrom(direction);
    this.scratchRay.length = maxDist;
    const hit = this.scene.pickWithRay(
      this.scratchRay,
      (m) => m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true,
    );
    if (!hit?.hit || !hit.pickedPoint || !hit.pickedMesh) return null;
    const n = hit.getNormal(true) ?? direction.scale(-1);
    if (Vector3.Dot(n, direction) > 0) n.scaleInPlace(-1);
    return { point: hit.pickedPoint.clone(), normal: n.normalize(), meshName: hit.pickedMesh.name };
  }

  private projectBioTarget(worldPos: Vector3): { screenX: number; screenY: number; onScreen: boolean } {
    const cam = this.lastWorldCamera;
    if (!cam) return { screenX: 0.5, screenY: 0.5, onScreen: true };
    const transform = cam.getTransformationMatrix();
    Vector3.ProjectToRef(worldPos, Matrix.IdentityReadOnly, transform, this.unitViewport, this.scratchProj);
    const inFront = this.scratchProj.z >= 0 && this.scratchProj.z <= 1;
    const sx = Math.max(0.14, Math.min(0.86, this.scratchProj.x));
    const sy = Math.max(0.20, Math.min(0.76, this.scratchProj.y));
    return {
      screenX: Number(sx.toFixed(3)),
      screenY: Number(sy.toFixed(3)),
      onScreen: inFront && this.scratchProj.x >= 0.02 && this.scratchProj.x <= 0.98 && this.scratchProj.y >= 0.02 && this.scratchProj.y <= 0.98,
    };
  }

  private runBioScanSweep(eyePos: Vector3, aimDir: Vector3): void {
    this.bioScannerJammed = this.isPositionJammed(eyePos);
    if (this.bioScannerJammed) {
      this.bioScanPings = [];
      return;
    }
    const enemies = this.callbacks.getEnemyTargets?.() ?? [];
    const nextPings: BioScanPing[] = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.silentStepActive) continue;
      e.position.subtractToRef(eyePos, this.scratchDelta);
      const dist = this.scratchDelta.length();
      if (dist > 9.5 || dist < 0.1) continue;
      const dot = Vector3.Dot(aimDir, this.scratchDelta.scale(1 / dist));
      if (dot > 0.25) {
        const proj = this.projectBioTarget(e.position);
        const bpm = 108 + ((i * 11 + Math.round(Math.sin(this.simTimeSec * 1.4 + i) * 4)) % 22);
        nextPings.push({
          targetId: e.id,
          position: [
            Number(e.position.x.toFixed(2)),
            Number(e.position.y.toFixed(2)),
            Number(e.position.z.toFixed(2)),
          ],
          distanceM: Number(dist.toFixed(1)),
          expiresAtSec: this.simTimeSec + 3.0,
          source: 'heartbeat',
          screenX: proj.screenX,
          screenY: proj.screenY,
          onScreen: proj.onScreen,
          bpm,
        });
      }
    }
    this.bioScanPings = nextPings;
  }

  public update(
    dt: number,
    playerFootPos: Vector3,
    playerEyePos: Vector3,
    playerAimDir: Vector3,
    worldCamera?: Camera,
    adsAlpha = 0,
  ): void {
    this.simTimeSec += dt;
    if (worldCamera) this.lastWorldCamera = worldCamera;
    if (this.shieldEquipped && !this.shieldStowed) {
      this.updateAegisShieldTransform(adsAlpha);
    }

    if (this.statusToastTimer > 0) {
      this.statusToastTimer = Math.max(0, this.statusToastTimer - dt);
      if (this.statusToastTimer === 0) this.statusToast = null;
    }
    if (this.flashBlindTimer > 0) this.flashBlindTimer = Math.max(0, this.flashBlindTimer - dt);
    if (this.concussionTimer > 0) this.concussionTimer = Math.max(0, this.concussionTimer - dt);
    if (this.shockedTimer > 0) this.shockedTimer = Math.max(0, this.shockedTimer - dt);

    if (this.shieldFlashBurstTimer > 0) {
      this.shieldFlashBurstTimer = Math.max(0, this.shieldFlashBurstTimer - dt);
      const t = this.shieldFlashBurstTimer / 0.35;
      this.matFlashLens.emissiveColor.set(0.03 + t * 0.95, 0.08 + t * 0.92, 0.11 + t * 0.89);
    }

    // WRAITH Silent Step 10s rechargeable energy bar
    if (this.silentStepActive) {
      this.silentStepEnergy = Math.max(0, this.silentStepEnergy - dt);
      if (this.silentStepEnergy <= 0) {
        this.silentStepActive = false;
        this.toast('WRAITH SILENT STEP DEPLETED');
      }
    } else if (this.silentStepEnergy < 10.0) {
      this.silentStepEnergy = Math.min(10.0, this.silentStepEnergy + dt * 0.65);
    }

    // PULSEWAVE Bio-Scanner 10s rechargeable visor battery + periodic 2Hz pulse & screen re-projection
    if (this.bioScannerActive) {
      this.bioScannerEnergy = Math.max(0, this.bioScannerEnergy - dt);
      if (this.bioScannerEnergy <= 0) {
        this.bioScannerActive = false;
        this.bioScanPings = [];
        this.toast('PULSEWAVE BIO-SCANNER DEPLETED');
      } else {
        this.bioScanPulseAccum += dt;
        if (this.bioScanPulseAccum >= 0.5) {
          this.bioScanPulseAccum = 0;
          this.runBioScanSweep(playerEyePos, playerAimDir);
        } else if (!this.bioScannerJammed && this.bioScanPings.length > 0 && this.lastWorldCamera) {
          for (let i = 0; i < this.bioScanPings.length; i++) {
            const p = this.bioScanPings[i];
            this.scratchDelta.set(p.position[0], p.position[1], p.position[2]);
            const proj = this.projectBioTarget(this.scratchDelta);
            p.screenX = proj.screenX;
            p.screenY = proj.screenY;
            p.onScreen = proj.onScreen;
          }
        }
      }
    } else if (this.bioScannerEnergy < 10.0) {
      this.bioScannerEnergy = Math.min(10.0, this.bioScannerEnergy + dt * 0.85);
    }

    // Update deployed gadgets (EMP timers + fizzle sparks, crackling arcs, trip-mines, barbed wire, shock contact)
    this.empSparkAccum += dt;
    const emitEmpFizzle = this.empSparkAccum >= 0.32;
    if (emitEmpFizzle) this.empSparkAccum = 0;

    const opTeam = OPERATORS[this.operatorId].team;
    const enemyTargets = this.callbacks.getEnemyTargets?.() ?? [];
    let inWire = false;
    for (let i = 0; i < this.deployed.length; i++) {
      const g = this.deployed[i];
      if (g.destroyed) continue;

      if (g.empDisabledTimer > 0) {
        g.empDisabledTimer = Math.max(0, g.empDisabledTimer - dt);
        if (emitEmpFizzle) {
          this.debris.spawnBurst('spark', g.position.add(new Vector3(0, 0.14, 0)), Vector3.Up(), 5, 2.4, 0.015);
        }
        if (g.empDisabledTimer === 0 && g.fxMesh) {
          g.fxMesh.setEnabled(true);
        }
        continue;
      }

      if (g.kind === 'shock_battery' && g.fxMesh) {
        // Subtle live high-voltage shimmer across the clamp-anchored branching arcs
        const pulse = 0.96 + Math.sin(this.simTimeSec * 32 + i * 2.1) * 0.05;
        g.fxMesh.scaling.set(pulse, 1.0, 1.0);
      }

      const dSq = Vector3.DistanceSquared(playerFootPos, g.position);
      if (g.kind === 'barbed_wire') {
        // Dynamically re-evaluate electrification so EMP-disabled or destroyed batteries immediately stop shocking wire!
        let powered = false;
        for (let b = 0; b < this.deployed.length; b++) {
          const bat = this.deployed[b];
          if (
            bat.kind === 'shock_battery' &&
            !bat.destroyed &&
            bat.empDisabledTimer <= 0 &&
            Vector3.DistanceSquared(bat.position, g.position) <= 2.75 * 2.75
          ) {
            powered = true;
            break;
          }
        }
        g.electrified = powered;
        if (dSq < g.radiusM * g.radiusM && opTeam === 'attacker') {
          inWire = true;
          if (g.electrified && this.shockedTimer <= 0) {
            this.shockedTimer = 0.6;
            this.callbacks.onPlayerDamage?.(5, g.position, 'ELECTRIFIED WIRE');
            this.portalAudio.emitTacticalCue('shock', g.position, 14);
          }
        }
        // Also slow & shock enemy AI bots crossing Defender razor wire!
        const wireR2 = g.radiusM * g.radiusM;
        for (let ei = 0; ei < enemyTargets.length; ei++) {
          const e = enemyTargets[ei];
          if (!e.alive || e.team === g.ownerTeam) continue;
          const edx = e.position.x - g.position.x;
          const edz = e.position.z - g.position.z;
          if (edx * edx + edz * edz <= wireR2 && Math.abs(e.position.y - g.position.y) <= 1.75) {
            this.callbacks.onBotBarbedWire?.(e.id, g.electrified, g.position);
          }
        }
      } else if (g.kind === 'laser_mine' || g.kind === 'claymore') {
        // True forward directional laser beam-segment intersection against both local enemies AND enemy AI bots!
        const beamLen = 1.35;
        const nLenSq = g.normal.x * g.normal.x + g.normal.z * g.normal.z;
        const bx = nLenSq > 1e-5 ? g.normal.x / Math.sqrt(nLenSq) : 0;
        const bz = nLenSq > 1e-5 ? g.normal.z / Math.sqrt(nLenSq) : 1;

        let triggered = false;
        if (g.ownerTeam !== opTeam) {
          const rx = playerFootPos.x - g.position.x;
          const rz = playerFootPos.z - g.position.z;
          const along = rx * bx + rz * bz;
          const perp = Math.abs(rx * -bz + rz * bx);
          const withinHeight = g.position.y >= playerFootPos.y - 0.15 && g.position.y <= playerFootPos.y + 1.72;
          if (along >= 0.04 && along <= beamLen && perp <= 0.42 && withinHeight) {
            const dmg = g.kind === 'claymore' ? 120 : 60;
            const pos = g.position.clone();
            const label = g.kind === 'claymore' ? 'CLAYMORE' : 'TRIPWIRE EDD';
            this.destroyGadgetRecord(g);
            this.explosives.triggerExternalBlast(pos, 2.2, dmg, false);
            this.callbacks.onPlayerDamage?.(dmg, pos, label);
            this.portalAudio.emitTacticalCue('breach', pos, 36);
            triggered = true;
          }
        }

        if (!triggered) {
          for (let ei = 0; ei < enemyTargets.length; ei++) {
            const e = enemyTargets[ei];
            if (!e.alive || e.team === g.ownerTeam) continue;
            const rx = e.position.x - g.position.x;
            const rz = e.position.z - g.position.z;
            const along = rx * bx + rz * bz;
            const perp = Math.abs(rx * -bz + rz * bx);
            if (along >= 0.04 && along <= beamLen && perp <= 0.48 && Math.abs(e.position.y - g.position.y) <= 1.75) {
              const dmg = g.kind === 'claymore' ? 120 : 60;
              const pos = g.position.clone();
              const label = g.kind === 'claymore' ? 'CLAYMORE' : 'TRIPWIRE EDD';
              this.destroyGadgetRecord(g);
              this.explosives.triggerExternalBlast(pos, 2.2, dmg, false);
              this.callbacks.onBotGadgetDamage?.(e.id, dmg, pos, label);
              this.portalAudio.emitTacticalCue('breach', pos, 36);
              this.toast(`${label} TRIGGERED — HOSTILE HIT!`);
              break;
            }
          }
        }
      }
    }
    this.inBarbedWire = inWire;
  }

  public getDeployedSummary(): Array<{
    id: string;
    kind: DeployedGadgetKind;
    ownerOperator: OperatorId;
    active: boolean;
    destroyed: boolean;
    empDisabled: boolean;
    hasPhysicsCollider: boolean;
    attachedWallId?: string;
    position: [number, number, number];
  }> {
    return this.deployed.map((g) => ({
      id: g.id,
      kind: g.kind,
      ownerOperator: g.ownerOperator,
      active: g.active && !g.destroyed && g.empDisabledTimer <= 0,
      destroyed: g.destroyed,
      empDisabled: g.empDisabledTimer > 0,
      hasPhysicsCollider: Boolean(g.physicsAgg),
      attachedWallId: g.attachedWallId,
      position: [
        Number(g.position.x.toFixed(2)),
        Number(g.position.y.toFixed(2)),
        Number(g.position.z.toFixed(2)),
      ],
    }));
  }

  public getHudSnapshot(): GadgetHudSnapshot {
    const op = OPERATORS[this.operatorId];
    const sec = SECONDARY_GADGETS[this.secondaryId];
    const shieldVis = this.shieldEquipped && !this.shieldStowed;
    return {
      operatorId: this.operatorId,
      callsign: op.callsign,
      signatureId: op.signatureGadget.id,
      signatureLabel: op.signatureGadget.shortLabel,
      signatureCharges: this.signatureCharges,
      signatureActive: this.silentStepActive || this.bioScannerActive || this.shieldFlashBurstTimer > 0,
      signatureEnergyRatio:
        op.signatureGadget.id === 'silent_step'
          ? Number((this.silentStepEnergy / 10.0).toFixed(2))
          : op.signatureGadget.id === 'bio_scanner'
            ? Number((this.bioScannerEnergy / 10.0).toFixed(2))
            : 1.0,
      secondaryId: this.secondaryId,
      secondaryLabel: sec.shortLabel,
      secondaryCharges: this.secondaryCharges,
      reinforcementsRemaining: this.reinforcementsRemaining,
      shieldEquipped: shieldVis,
      shieldExtended: shieldVis && this.shieldExtended,
      flashBlindAlpha: Number(Math.min(1, this.flashBlindTimer / 2.2).toFixed(3)),
      concussionAlpha: Number(Math.min(1, this.concussionTimer / 3.5).toFixed(3)),
      bioScannerActive: this.bioScannerActive,
      bioScannerJammed: this.bioScannerJammed,
      bioScanPings: this.bioScanPings,
      inBarbedWire: this.inBarbedWire,
      shockedTimer: Number(this.shockedTimer.toFixed(2)),
      statusToast: this.statusToast,
      deployedCount: this.deployed.filter((g) => !g.destroyed).length,
    };
  }

  public consumeReinforcement(): boolean {
    if (this.reinforcementsRemaining <= 0) return false;
    this.reinforcementsRemaining -= 1;
    return true;
  }

  public showToast(msg: string): void {
    this.toast(msg);
  }

  private toast(msg: string): void {
    this.statusToast = msg;
    this.statusToastTimer = 2.6;
  }

  public dispose(): void {
    this.clearAllDeployed();
    this.shieldRoot?.dispose();
    this.matDarkMetal.dispose();
    this.matBatteryYellow.dispose();
    this.matJammerPurple.dispose();
    this.matLaserRed.dispose();
    this.matElectricBlue.dispose();
    this.matShieldSteel.dispose();
    this.matShieldGlass.dispose();
    this.matFlashLens.dispose();
    this.matWireMetal.dispose();
  }
}

function createVoltBatteryTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('tex_volt_ced_battery', { width: 256, height: 256 }, scene, true);
  const ctx = tex.getContext();

  // Rugged dark industrial 12V battery casing with ribbed sides
  ctx.fillStyle = '#1b1f25';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#252b34';
  for (let x = 14; x < 244; x += 26) {
    ctx.fillRect(x, 14, 12, 228);
  }

  // High-voltage caution amber/yellow central label band
  ctx.fillStyle = '#d9a416';
  ctx.fillRect(16, 62, 224, 118);
  ctx.strokeStyle = '#111418';
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 62, 224, 118);

  // Diagonal hazard stripes along bottom band
  ctx.fillStyle = '#14171c';
  for (let x = -20; x < 260; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 180);
    ctx.lineTo(x + 14, 180);
    ctx.lineTo(x + 2, 206);
    ctx.lineTo(x - 12, 206);
    ctx.closePath();
    ctx.fill();
  }

  // High-voltage lightning bolt icon
  ctx.fillStyle = '#0e1116';
  ctx.beginPath();
  ctx.moveTo(56, 76);
  ctx.lineTo(36, 122);
  ctx.lineTo(54, 122);
  ctx.lineTo(42, 166);
  ctx.lineTo(78, 112);
  ctx.lineTo(58, 112);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0e1116';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('CED-12V', 90, 112);
  ctx.font = 'bold 17px monospace';
  ctx.fillText('VOLT // HV', 90, 144);
  ctx.font = 'bold 14px monospace';
  ctx.fillStyle = '#9aa8b8';
  ctx.fillText('DANGER HIGH VOLTAGE', 34, 232);

  tex.update(false);
  return tex;
}

function createAegisShieldTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('tex_aegis_ballistic_plate', { width: 512, height: 512 }, scene, true);
  const ctx = tex.getContext();

  // Layered dark gunmetal ballistic composite weave (operator-facing interior armor plate — zero mirrored text!)
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#2a323d');
  grad.addColorStop(0.5, '#202730');
  grad.addColorStop(1, '#181e26');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Fine composite carbon cross-hatch pattern
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 512; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Horizontal ballistic plate seam + recessed structural reinforcement ribs
  ctx.strokeStyle = 'rgba(10, 13, 18, 0.78)';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 476, 476);
  ctx.beginPath();
  ctx.moveTo(18, 256);
  ctx.lineTo(494, 256);
  ctx.stroke();

  // Subtle metallic highlight along panel bevel
  ctx.strokeStyle = 'rgba(155, 175, 200, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 464, 464);

  // Machined perimeter hex armor bolts
  const boltCoords = [44, 140, 256, 372, 468];
  for (const bx of boltCoords) {
    for (const by of [44, 236, 276, 468]) {
      ctx.fillStyle = '#0d1015';
      ctx.beginPath();
      ctx.arc(bx, by, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5a687a';
      ctx.beginPath();
      ctx.arc(bx - 1, by - 1, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle directional combat wear scratches (symmetric/organic, no reversed lettering)
  ctx.strokeStyle = 'rgba(185, 200, 218, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(92, 128);
  ctx.lineTo(154, 142);
  ctx.moveTo(330, 340);
  ctx.lineTo(410, 316);
  ctx.moveTo(168, 370);
  ctx.lineTo(246, 382);
  ctx.stroke();

  tex.update(false);
  return tex;
}

