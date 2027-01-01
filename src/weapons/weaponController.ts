import type { Scene } from '@babylonjs/core/scene';
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector';
import { Ray } from '@babylonjs/core/Culling/ray';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Culling/ray';

import {
  BARRELS,
  OPTICS,
  WEAPONS,
  type BarrelId,
  type OpticId,
  type WeaponClass,
  type WeaponId,
  type WeaponLoadout,
  type WeaponSpec,
} from './weaponData';
import {
  applyRecoilKick,
  computeBallisticDamage,
  createRecoilState,
  getEffectiveAdsTime,
  sampleDiscSpread,
  stepFireClock,
  stepRecoilRecovery,
  type FireClockState,
  type HitZone,
  type RecoilState,
} from './ballisticsMath';
import type { FpsController } from '../player/fpsController';
import type { FirstPersonViewmodel } from './viewmodel';
import type { ShellCasingSystem } from './shellCasings';
import type { TacticalAudio } from '../audio/weaponAudio';
import { resolvePenetrationStep, type SurfaceMaterialId } from '../destruction/materials';
import type { SoftWallPanel } from '../destruction/softWall';
import type { DoorBarricade } from '../destruction/barricade';
import type { DestructibleConcreteVolume } from '../destruction/destructibleConcrete';
import type { CeilingHatch, VerticalFloorPanel } from '../destruction/verticalFloor';
import type {
  DynamicClutterProp,
  ShatterableGlassPane,
  ShootableCctvProp,
  ShootableLightFixture,
} from '../destruction/worldPhysics';

export interface HitReport {
  targetId: string;
  zone: HitZone;
  damage: number;
  distance: number;
  killed: boolean;
  point: Vector3;
  wallbang?: boolean;
  surfacesPierced?: number;
  melee?: boolean;
  weaponId?: WeaponId;
}

export interface TargetHitHandler {
  onBulletHit: (
    mesh: AbstractMesh,
    zone: HitZone,
    damage: number,
    distance: number,
    point: Vector3,
    direction: Vector3,
    wallbang?: boolean,
    impulseStrength?: number,
  ) => { targetId: string; killed: boolean } | null;
}

export interface WeaponHudSnapshot {
  weaponId: WeaponId;
  weaponName: string;
  weaponClass: WeaponClass;
  isMeleeWeapon: boolean;
  caliber: string;
  opticId: OpticId;
  opticName: string;
  opticMagnification: number;
  opticVariableRange?: [number, number];
  barrelName: string;
  gripName: string;
  ammoInMag: number;
  magCapacity: number;
  reserveAmmo: number;
  infiniteAmmo: boolean;
  isReloading: boolean;
  isMeleeing: boolean;
  reloadProgress: number;
  adsAlpha: number;
  spreadRad: number;
  shotsFiredTotal: number;
}

interface TracerSlot {
  mesh: Mesh;
  ttl: number;
}

const MAX_IMPACTS = 256;

export class WeaponController {
  private readonly scene: Scene;
  private readonly fps: FpsController;
  private readonly viewmodel: FirstPersonViewmodel;
  private readonly casings: ShellCasingSystem;
  private readonly audio: TacticalAudio;
  private hitHandler?: TargetHitHandler;

  public setTargetHitHandler(handler?: TargetHitHandler): void {
    this.hitHandler = handler;
  }

  private loadout: WeaponLoadout;
  private ammoInMag: number;
  private reserveAmmo: number;
  private infiniteAmmo = true;

  private readonly fireClock: FireClockState = { nextShotTime: 0 };
  private readonly recoil: RecoilState = createRecoilState();
  private simTime = 0;
  private triggerDown = false;
  private queuedTriggerPress = false;
  private semiLocked = false;
  private adsWanted = false;
  private adsAlpha = 0;
  private targetVariableZoom = 1.0;
  private currentVariableZoom = 1.0;
  private sprintOutTimer = 0;
  private hipSpreadRad = 0;

  private isReloading = false;
  private isDryReload = false;
  private reloadElapsed = 0;
  private reloadDuration = 2.0;
  private reloadStage = 0;
  private reloadSpeedMult = 1.0;

  private inspectElapsed = 0;
  private readonly inspectDuration = 1.65;

  private equipElapsed = 0;
  private readonly equipDuration = 0.34;

  private boltCycleElapsed = 0;
  private readonly boltCycleDuration = 0.68;
  private boltCycleClicked = false;

  private meleeElapsed = 0;
  private meleeDuration = 0.34;
  private meleeStrikeMode: 'quick' | 'fast' | 'heavy' = 'quick';
  private meleeComboIndex = 0;
  private meleeCooldown = 0;

  private recoilKickZ = 0;
  private recoilKickPitch = 0;
  private trauma = 0;
  private shotsFiredTotal = 0;
  private lastShotHit: HitReport | null = null;

  // Pooled bullet impact decals (Thin Instances) & short tracer ribbons
  private readonly impactMesh: Mesh;
  private readonly impactMatrices = new Float32Array(MAX_IMPACTS * 16);
  private readonly impactPositions = new Float32Array(MAX_IMPACTS * 3);
  private readonly impactActive = new Uint8Array(MAX_IMPACTS);
  private impactIndex = 0;
  private impactDirty = false;
  private readonly tracers: TracerSlot[] = [];
  private readonly hiddenMatrix = Matrix.Scaling(0, 0, 0);

  // Zero-GC scratch vectors, matrix & penetration dedup sets
  private readonly scratchRight = new Vector3();
  private readonly scratchUp = new Vector3();
  private readonly scratchDir = new Vector3();
  private readonly scratchAimOrigin = new Vector3();
  private readonly scratchAimDir = new Vector3();
  private readonly scratchHitPoint = new Vector3();
  private readonly scratchImpactPos = new Vector3();
  private readonly scratchImpactRight = new Vector3();
  private readonly scratchImpactOrthoUp = new Vector3();
  private readonly scratchImpactMat = Matrix.Identity();
  private readonly scratchRay = new Ray(Vector3.Zero(), Vector3.Forward(), 140);
  private readonly visitedMeshIds = new Set<number>();
  private readonly hitTargetIds = new Set<string>();
  private readonly touchedSoftWalls = new Set<SoftWallPanel>();
  private readonly touchedConcrete = new Set<DestructibleConcreteVolume>();
  private readonly touchedFloors = new Set<VerticalFloorPanel>();
  private readonly touchedBarricades = new Set<DoorBarricade>();

  public onHitReport?: (report: HitReport) => void;
  public onWorldSurfaceHit?: (
    mesh: AbstractMesh,
    point: Vector3,
    normal: Vector3,
    direction: Vector3,
    weapon: WeaponSpec,
  ) => void;
  public onGadgetOrDroneHit?: (mesh: AbstractMesh, isMelee?: boolean) => boolean;
  public onCctvDestroyed?: (cctvId: string) => void;
  public onGunshotFired?: (muzzlePos: Vector3, weapon: WeaponSpec, suppressed: boolean) => void;
  public onFireBlockedAttempt?: (isAds: boolean) => void;
  public isNetworkClientAuthority = false;
  public onBallisticRayFired?: (
    origin: Vector3,
    direction: Vector3,
    weaponId: WeaponId,
    maxWorldDistM: number,
    barrel: BarrelId,
    isMelee?: boolean,
  ) => void;
  public onDestructionImpact?: (
    kind:
      | 'soft_wall_bullet'
      | 'soft_wall_melee'
      | 'barricade_damage'
      | 'barricade_melee'
      | 'vertical_floor'
      | 'hatch_destroy'
      | 'glass_shatter'
      | 'shootable_light'
      | 'cctv_destroy',
    targetId: string,
    point: Vector3,
    radiusM: number,
    direction: Vector3,
  ) => void;

  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onBlurBound: () => void;
  private toggleAds = false;
  private screenShakeStrength = 1.0;
  private inputEnabled = true;
  private fireBlocked = false;
  private lastWheelZoomMs = 0;

  constructor(
    scene: Scene,
    fps: FpsController,
    viewmodel: FirstPersonViewmodel,
    casings: ShellCasingSystem,
    audio: TacticalAudio,
    initialLoadout: WeaponLoadout,
    hitHandler?: TargetHitHandler,
  ) {
    this.scene = scene;
    this.fps = fps;
    this.viewmodel = viewmodel;
    this.casings = casings;
    this.audio = audio;
    this.hitHandler = hitHandler;

    this.loadout = { ...initialLoadout };
    const spec = WEAPONS[this.loadout.weaponId];
    const initOptic = OPTICS[this.loadout.optic] ?? OPTICS.iron;
    this.targetVariableZoom = initOptic.magnification;
    this.currentVariableZoom = initOptic.magnification;
    this.ammoInMag = spec.magSize + (spec.canChamberPlusOne ? 1 : 0);
    this.reserveAmmo = spec.reserveAmmo;
    this.hipSpreadRad = spec.hipSpreadBaseRad;
    this.fps.setExternalSpeedMultiplier(spec.moveSpeedMult ?? 1.0);

    // Pooled bullet impact discs via Thin Instances (1 draw call)
    const impact = MeshBuilder.CreateDisc(
      'bullet_impact_marks_thin',
      { radius: 0.028, tessellation: 8 },
      scene,
    );
    const impactMat = new StandardMaterial('bullet_impact_mat', scene);
    impactMat.diffuseColor = new Color3(0.06, 0.06, 0.07);
    impactMat.specularColor = Color3.Black();
    impactMat.backFaceCulling = false;
    impact.material = impactMat;
    impact.isPickable = false;
    impact.alwaysSelectAsActiveMesh = true;
    impact.metadata = { isWorldCollider: false };

    for (let i = 0; i < MAX_IMPACTS; i++) {
      this.hiddenMatrix.copyToArray(this.impactMatrices, i * 16);
    }
    impact.thinInstanceSetBuffer('matrix', this.impactMatrices, 16, false);
    impact.isVisible = false;
    this.impactMesh = impact;

    // Hairline translucent additive tracer pool (never obscures ADS sightlines)
    const tracerMat = new StandardMaterial('tracer_mat', scene);
    tracerMat.emissiveColor = new Color3(1.0, 0.88, 0.56);
    tracerMat.diffuseColor = Color3.Black();
    tracerMat.alpha = 0.48;
    tracerMat.alphaMode = Constants.ALPHA_ADD;
    tracerMat.disableLighting = true;
    for (let i = 0; i < 4; i++) {
      const m = MeshBuilder.CreateBox(
        `tracer_beam_${i}`,
        { width: 0.006, height: 0.006, depth: 1.0 },
        scene,
      );
      m.material = tracerMat;
      m.isPickable = false;
      m.setEnabled(false);
      m.metadata = { isWorldCollider: false };
      this.tracers.push({ mesh: m, ttl: 0 });
    }

    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    // Scroll wheel ONLY controls variable-zoom optics while aiming down sights (NEVER swaps firearms!)
    this.onWheelBound = (e: WheelEvent) => {
      if (!this.inputEnabled || Math.abs(e.deltaY) < 2) return;
      if (!this.adsWanted) return;
      if (this.adsAlpha < 0.25) return;
      const now = performance.now();
      if (now - this.lastWheelZoomMs < 48) return;
      this.lastWheelZoomMs = now;
      this.adjustVariableZoom(e.deltaY < 0 ? 1 : -1);
    };
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();
    this.onBlurBound = () => {
      this.triggerDown = false;
      this.queuedTriggerPress = false;
      this.semiLocked = false;
      if (!this.toggleAds) this.adsWanted = false;
    };

    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('wheel', this.onWheelBound, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('blur', this.onBlurBound);
  }

  /** Adjusts magnification on variable-zoom scopes (e.g. LPVO 1.5-6x, Sniper 4-10x) via scroll wheel. */
  public adjustVariableZoom(stepDirection: number): boolean {
    const optic = OPTICS[this.loadout.optic];
    if (!optic || optic.minMagnification === undefined || optic.maxMagnification === undefined) {
      return false;
    }
    const step = optic.zoomStep ?? 0.5;
    const prev = this.targetVariableZoom;
    const next = Math.max(
      optic.minMagnification,
      Math.min(optic.maxMagnification, Math.round((prev + stepDirection * step) * 10) / 10),
    );
    if (Math.abs(next - prev) < 1e-4) return false;
    this.targetVariableZoom = next;
    this.audio.playMechanicalClick('mag_in');
    return true;
  }

  public getMoveSpeedMultiplier(): number {
    return WEAPONS[this.loadout.weaponId].moveSpeedMult ?? 1.0;
  }

  public getCurrentOpticMagnification(): number {
    const optic = OPTICS[this.loadout.optic] ?? OPTICS.iron;
    if (optic.minMagnification !== undefined && optic.maxMagnification !== undefined) {
      return this.currentVariableZoom;
    }
    return optic.magnification;
  }

  public setPreferences(toggleAds: boolean, screenShakeStrength: number): void {
    this.toggleAds = toggleAds;
    this.screenShakeStrength = screenShakeStrength;
  }

  public getAmmoState(): { weaponId: WeaponId; ammoInMag: number; reserveAmmo: number } {
    return {
      weaponId: this.loadout.weaponId,
      ammoInMag: this.ammoInMag,
      reserveAmmo: this.reserveAmmo,
    };
  }

  private viewmodelRebuildPending = false;

  public equipLoadout(
    loadout: WeaponLoadout,
    preservedAmmo?: { ammoInMag: number; reserveAmmo: number },
    isSlotSwap = false,
    deferViewmodelRebuild = false,
  ): void {
    const spec = WEAPONS[loadout.weaponId];
    const safeOptic = spec.allowedOptics.includes(loadout.optic)
      ? loadout.optic
      : spec.defaultAttachments.optic;
    const safeBarrel = spec.allowedBarrels.includes(loadout.barrel)
      ? loadout.barrel
      : spec.defaultAttachments.barrel;
    const safeGrip = spec.allowedGrips.includes(loadout.grip)
      ? loadout.grip
      : spec.defaultAttachments.grip;
    const sanitized: WeaponLoadout = {
      ...loadout,
      optic: safeOptic,
      barrel: safeBarrel,
      grip: safeGrip,
    };
    this.loadout = sanitized;
    const optic = OPTICS[sanitized.optic] ?? OPTICS.iron;
    this.targetVariableZoom = optic.magnification;
    this.currentVariableZoom = optic.magnification;
    if (preservedAmmo) {
      this.ammoInMag = Math.max(0, Math.min(spec.magSize + (spec.canChamberPlusOne ? 1 : 0), preservedAmmo.ammoInMag));
      this.reserveAmmo = Math.max(0, Math.min(spec.reserveAmmo, preservedAmmo.reserveAmmo));
    } else {
      this.ammoInMag = spec.magSize + (spec.canChamberPlusOne ? 1 : 0);
      this.reserveAmmo = spec.reserveAmmo;
    }
    this.isReloading = false;
    this.reloadElapsed = 0;
    this.inspectElapsed = 0;
    this.boltCycleElapsed = 0;
    this.boltCycleClicked = false;
    this.equipElapsed = 0.001;
    this.triggerDown = false;
    this.queuedTriggerPress = false;
    this.semiLocked = false;
    if (spec.weaponClass === 'melee') {
      this.adsWanted = false;
      this.adsAlpha = 0;
    }
    if (isSlotSwap) {
      // Realistic weapon-draw swap delay prevents instant [2]->[1] recoil-reset fire exploits
      this.sprintOutTimer = Math.max(this.sprintOutTimer, 0.24);
    } else {
      this.recoil.offsetPitchDeg = 0;
      this.recoil.offsetYawDeg = 0;
      this.recoil.shotIndex = 0;
    }
    this.hipSpreadRad = spec.hipSpreadBaseRad;
    this.fps.setExternalSpeedMultiplier(spec.moveSpeedMult ?? 1.0);
    if (deferViewmodelRebuild) {
      this.viewmodelRebuildPending = true;
    } else {
      this.viewmodelRebuildPending = false;
      this.viewmodel.rebuildWeapon(sanitized);
    }
  }

  /** Flushes any deferred 1P viewmodel rebuild queued while browsing Gunsmith. */
  public flushDeferredViewmodelRebuild(): boolean {
    if (!this.viewmodelRebuildPending) return false;
    this.viewmodelRebuildPending = false;
    this.viewmodel.rebuildWeapon(this.loadout);
    return true;
  }

  /** Rebuilds the viewmodel mesh for the current loadout without resetting ammo, recoil, or reload state. */
  public refreshViewmodelMesh(): void {
    this.viewmodelRebuildPending = false;
    this.viewmodel.rebuildWeapon(this.loadout);
  }

  public getLoadout(): WeaponLoadout {
    return { ...this.loadout };
  }

  public setFireBlocked(blocked: boolean): void {
    this.fireBlocked = blocked;
    if (blocked) {
      this.triggerDown = false;
      this.queuedTriggerPress = false;
      this.adsWanted = false;
      this.semiLocked = false;
      this.adsAlpha = 0;
    }
  }

  public isFireBlocked(): boolean {
    return this.fireBlocked;
  }

  /** Refills magazine + reserve ammo, clears recoil/reload/trauma, hides tracers, and purges bullet impact marks. */
  public resetForNewRound(): void {
    const spec = WEAPONS[this.loadout.weaponId];
    this.ammoInMag = spec.magSize + (spec.canChamberPlusOne ? 1 : 0);
    this.reserveAmmo = spec.reserveAmmo;
    this.triggerDown = false;
    this.queuedTriggerPress = false;
    this.semiLocked = false;
    this.fireClock.nextShotTime = this.simTime;
    this.adsWanted = false;
    this.adsAlpha = 0;
    this.isReloading = false;
    this.reloadElapsed = 0;
    this.inspectElapsed = 0;
    this.meleeElapsed = 0;
    this.meleeCooldown = 0;
    this.recoil.offsetPitchDeg = 0;
    this.recoil.offsetYawDeg = 0;
    this.recoil.shotIndex = 0;
    this.recoilKickZ = 0;
    this.recoilKickPitch = 0;
    this.trauma = 0;
    this.hipSpreadRad = spec.hipSpreadBaseRad;
    for (let i = 0; i < this.tracers.length; i++) {
      this.tracers[i].ttl = 0;
      this.tracers[i].mesh.setEnabled(false);
    }
    this.clearAllBulletImpacts();
  }

  public setSyntheticTrigger(down: boolean): void {
    if (down && this.fireBlocked) {
      this.triggerDown = false;
      return;
    }
    this.triggerDown = down;
    if (!down) this.semiLocked = false;
  }

  public setSyntheticAds(active: boolean): void {
    if (active && this.fireBlocked) {
      this.adsWanted = false;
      return;
    }
    this.adsWanted = active;
  }

  public setReloadSpeedMult(mult: number): void {
    this.reloadSpeedMult = Math.max(0.25, Math.min(2.0, mult));
  }

  public getReloadSpeedMult(): number {
    return this.reloadSpeedMult;
  }

  public startReload(): boolean {
    if (this.fireBlocked) return false;
    const spec = WEAPONS[this.loadout.weaponId];
    if (spec.weaponClass === 'melee') return false;
    const maxCap = spec.magSize + (spec.canChamberPlusOne && this.ammoInMag > 0 ? 1 : 0);
    if (this.isReloading || this.ammoInMag >= maxCap || (!this.infiniteAmmo && this.reserveAmmo <= 0)) {
      return false;
    }
    this.isReloading = true;
    this.isDryReload = this.ammoInMag === 0;
    this.reloadElapsed = 0;
    const baseReload = this.isDryReload ? spec.dryReloadTime : spec.tacticalReloadTime;
    this.reloadDuration = Math.max(0.28, baseReload * this.reloadSpeedMult);
    this.reloadStage = 0;
    this.inspectElapsed = 0;
    this.audio.playMechanicalClick('mag_out');
    return true;
  }

  public startInspect(): void {
    if (this.isReloading || this.adsWanted) return;
    this.inspectElapsed = 0.001;
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(0.85, this.trauma + Math.max(0, amount));
  }

  /**
   * Tactical CQB Melee Strike (`V` quick melee, or LMB fast slash / RMB heavy stab when holding a Tactical Knife):
   * - Punches jagged ~0.42m murder holes through soft walls (leaving wood studs exposed)
   * - Breaks barricades plank-by-plank (1st peek gap -> 2nd vaultable -> 3rd full collapse)
   * - Shatters glass & lights, flings clutter props, or deals lethal damage to targets
   */
  public performMelee(
    forceIgnoreCooldown = false,
    strikeMode: 'quick' | 'fast' | 'heavy' = 'quick',
  ): {
    hit: boolean;
    kind: string;
    detail?: string;
  } {
    if (this.fireBlocked) {
      return { hit: false, kind: 'blocked' };
    }
    if (!forceIgnoreCooldown && this.meleeCooldown > 0) {
      return { hit: false, kind: 'cooldown' };
    }
    const spec = WEAPONS[this.loadout.weaponId];
    const isKnifeEquipped = spec.weaponClass === 'melee';
    this.meleeStrikeMode = strikeMode;
    if (strikeMode === 'fast') {
      this.meleeComboIndex = (this.meleeComboIndex + 1) % 2;
    }
    const mk = spec.meleeKind;
    this.meleeDuration =
      strikeMode === 'fast'
        ? mk === 'hatchet'
          ? 0.36
          : mk === 'butterfly'
            ? 0.25
            : mk === 'karambit'
              ? 0.27
              : 0.30
        : strikeMode === 'heavy'
          ? mk === 'hatchet'
            ? 0.54
            : 0.44
          : 0.34;
    this.meleeCooldown =
      strikeMode === 'fast'
        ? mk === 'hatchet'
          ? 0.38
          : mk === 'butterfly'
            ? 0.26
            : 0.30
        : strikeMode === 'heavy'
          ? mk === 'hatchet'
            ? 0.58
            : 0.50
          : 0.46;
    this.meleeElapsed = 0.001;
    this.equipElapsed = 0;
    this.isReloading = false;
    this.reloadElapsed = 0;
    this.inspectElapsed = 0;
    this.audio.playMeleeSwing();

    const reachM = isKnifeEquipped
      ? (spec.meleeRangeM ?? 2.6) + (strikeMode === 'heavy' ? 0.25 : 0)
      : 2.25;
    const meleeDamage = isKnifeEquipped
      ? strikeMode === 'heavy'
        ? (spec.meleeHeavyDamage ?? 155)
        : spec.damageNear
      : 125;
    const meleeImpulse = strikeMode === 'heavy' ? 34 : 26;

    this.fps.getAimRayToRef(this.scratchAimOrigin, this.scratchAimDir);
    const camQ = this.fps.camera.rotationQuaternion!;
    this.scratchRight.set(1, 0, 0).rotateByQuaternionToRef(camQ, this.scratchRight);
    this.scratchUp.set(0, 1, 0).rotateByQuaternionToRef(camQ, this.scratchUp);

    const meleeOffsets: ReadonlyArray<[number, number]> = [
      [0, 0],
      [0.24, 0],
      [-0.24, 0],
      [0, 0.32],
      [0, -0.32],
      [0.34, 0.24],
      [-0.34, -0.24],
    ];
    const pred = (m: AbstractMesh) =>
      m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true;

    let pick = null;
    for (let i = 0; i < meleeOffsets.length; i++) {
      const [ox, oy] = meleeOffsets[i];
      this.scratchRay.origin.set(
        this.scratchAimOrigin.x + this.scratchRight.x * ox + this.scratchUp.x * oy,
        this.scratchAimOrigin.y + this.scratchRight.y * ox + this.scratchUp.y * oy,
        this.scratchAimOrigin.z + this.scratchRight.z * ox + this.scratchUp.z * oy,
      );
      this.scratchRay.direction.copyFrom(this.scratchAimDir);
      this.scratchRay.length = reachM;
      const cand = this.scene.pickWithRay(this.scratchRay, pred);
      if (cand && cand.hit && cand.pickedMesh && cand.pickedPoint) {
        pick = cand;
        break;
      }
    }
    if (!pick || !pick.hit || !pick.pickedMesh || !pick.pickedPoint) {
      return { hit: false, kind: 'miss' };
    }

    const mesh = pick.pickedMesh;
    const point = pick.pickedPoint;
    const normal = pick.getNormal(true) ?? this.scratchAimDir.scale(-1);
    if (Vector3.Dot(normal, this.scratchAimDir) > 0) {
      normal.scaleInPlace(-1);
    }

    const meta = mesh.metadata ?? {};
    const zone = meta.hitZone as HitZone | undefined;
    if (
      zone &&
      (meta.isRemotePeer === true || (meta.isAiBot === true && this.isNetworkClientAuthority))
    ) {
      this.onBallisticRayFired?.(
        this.scratchAimOrigin,
        this.scratchAimDir,
        this.loadout.weaponId,
        Math.min(reachM + 0.2, pick.distance + 0.35),
        this.loadout.barrel,
        true,
      );
      return { hit: true, kind: 'target', detail: String(meta.peerId ?? meta.targetId ?? 'net_target') };
    }
    if (zone && this.hitHandler) {
      const appliedDmg = zone === 'head' && isKnifeEquipped ? Math.max(meleeDamage, 155) : meleeDamage;
      const result = this.hitHandler.onBulletHit(
        mesh,
        zone,
        appliedDmg,
        pick.distance,
        point,
        this.scratchAimDir,
        false,
        meleeImpulse,
      );
      if (result) {
        const report: HitReport = {
          targetId: result.targetId,
          zone,
          damage: appliedDmg,
          distance: Number(pick.distance.toFixed(1)),
          killed: result.killed,
          point: point.clone(),
          melee: true,
          weaponId: spec.id,
        };
        this.lastShotHit = report;
        this.audio.playHitmarker(zone === 'head', result.killed);
        this.onHitReport?.(report);
        return { hit: true, kind: 'target', detail: result.targetId };
      }
    }

    const softWall = meta.softWall as SoftWallPanel | undefined;
    if (softWall) {
      const punched = softWall.applyMeleeHit(point, normal);
      if (punched) {
        this.clearBulletImpactsInSphere(point, 0.52);
        this.audio.playDrywallBreak();
        this.addTrauma(0.14);
        this.onDestructionImpact?.('soft_wall_melee', softWall.id, point, 0.42, normal);
        return { hit: true, kind: 'soft_wall', detail: softWall.id };
      }
      this.audio.playMetalRicochet();
      return { hit: true, kind: 'reinforced_blocked', detail: softWall.id };
    }

    const concreteVol = meta.destructibleConcrete as DestructibleConcreteVolume | undefined;
    if (concreteVol) {
      const powerMult = mk === 'hatchet' ? 1.35 : 1.0;
      const res = concreteVol.applyMeleeDamage(point, normal, strikeMode, powerMult);
      const kind = concreteVol.materialKind;
      if (res.brokenVoxels > 0) {
        this.clearBulletImpactsInSphere(point, kind === 'wood' ? 0.42 : 0.32);
        if (kind === 'wood') {
          this.audio.playWoodSplinter();
        } else {
          this.audio.playDrywallBreak();
        }
        this.addTrauma(kind === 'wood' ? 0.13 : 0.10);
      } else if (res.chipped && !res.ricocheted) {
        this.spawnBulletImpact(point, normal);
        if (kind === 'wood') {
          this.audio.playWoodSplinter();
        } else {
          this.audio.playDrywallBreak();
        }
        this.addTrauma(0.06);
      } else {
        this.spawnBulletImpact(point, normal);
        this.audio.playMetalRicochet();
      }
      return { hit: true, kind, detail: concreteVol.id };
    }

    const barricade = meta.barricade as DoorBarricade | undefined;
    if (barricade) {
      const broke = barricade.applyMeleeHit(point, normal);
      if (broke) {
        this.clearBulletImpactsInSphere(point, 0.65);
        this.audio.playWoodSplinter();
        this.addTrauma(0.14);
        this.onDestructionImpact?.('barricade_melee', barricade.id, point, 0.45, normal);
        return { hit: true, kind: 'barricade', detail: barricade.id };
      }
    }

    const glassPane = meta.glassPane as ShatterableGlassPane | undefined;
    if (glassPane) {
      if (glassPane.shatter(point, this.scratchAimDir)) {
        this.clearBulletImpactsInSphere(point, 1.4);
        this.audio.playGlassShatter();
        this.onDestructionImpact?.('glass_shatter', glassPane.id, point, 0.4, this.scratchAimDir);
        return { hit: true, kind: 'glass', detail: glassPane.id };
      }
    }

    const shootableLight = meta.shootableLight as ShootableLightFixture | undefined;
    if (shootableLight) {
      if (shootableLight.shootOut(point)) {
        this.audio.playGlassShatter();
        this.onDestructionImpact?.('shootable_light', shootableLight.id, point, 0.25, this.scratchAimDir);
        return { hit: true, kind: 'light', detail: shootableLight.id };
      }
    }

    const clutterProp = meta.clutterProp as DynamicClutterProp | undefined;
    if (clutterProp) {
      const wasRuptured = clutterProp.isRuptured();
      clutterProp.applyBulletImpulse(point, this.scratchAimDir, 28);
      if (clutterProp.kind === 'extinguisher' && !wasRuptured && clutterProp.isRuptured()) {
        this.audio.playExtinguisherHiss();
      } else if (clutterProp.kind === 'monitor') {
        this.audio.playGlassShatter();
      } else {
        this.audio.playWoodSplinter();
      }
      return { hit: true, kind: 'clutter', detail: clutterProp.id };
    }

    const ceilingHatch = meta.ceilingHatch as CeilingHatch | undefined;
    if (ceilingHatch) {
      if (ceilingHatch.isReinforced()) {
        this.audio.playMetalRicochet();
        return { hit: true, kind: 'reinforced_blocked', detail: ceilingHatch.id };
      }
      const wasDestroyed = ceilingHatch.isDestroyed();
      ceilingHatch.applyDamage(65, false);
      this.audio.playWoodSplinter();
      if (!wasDestroyed && ceilingHatch.isDestroyed()) {
        this.onDestructionImpact?.('hatch_destroy', ceilingHatch.id, point, 0.9, normal);
      }
      return { hit: true, kind: 'hatch', detail: ceilingHatch.id };
    }

    const verticalFloor = meta.verticalFloor as VerticalFloorPanel | undefined;
    if (verticalFloor) {
      if (verticalFloor.applyDamage(point, 0.25, normal)) {
        this.audio.playWoodSplinter();
        this.onDestructionImpact?.('vertical_floor', verticalFloor.id, point, 0.25, normal);
        return { hit: true, kind: 'vertical_floor', detail: verticalFloor.id };
      }
    }

    if ((meta.gadgetId || meta.isDrone) && this.onGadgetOrDroneHit) {
      if (this.onGadgetOrDroneHit(mesh, true)) {
        this.audio.playMetalRicochet();
        return { hit: true, kind: meta.isDrone ? 'drone' : 'gadget', detail: String(meta.gadgetId ?? 'drone') };
      }
    }

    this.spawnBulletImpact(point, normal);
    return { hit: true, kind: 'world' };
  }

  public setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    if (!enabled) {
      this.triggerDown = false;
      this.queuedTriggerPress = false;
      this.semiLocked = false;
      this.adsWanted = false;
    }
  }

  public isInputEnabled(): boolean {
    return this.inputEnabled;
  }

  private tryFireImmediate(): boolean {
    const spec = WEAPONS[this.loadout.weaponId];
    if (spec.weaponClass === 'melee') {
      this.performMelee(false, 'fast');
      return true;
    }
    const fpsState = this.fps.getState();
    const canFire =
      !this.fireBlocked &&
      !this.isReloading &&
      !fpsState.isVaulting &&
      this.meleeElapsed === 0 &&
      !(spec.fireMode === 'semi' && this.semiLocked);

    if (!canFire) return false;

    if (this.ammoInMag === 0) {
      this.queuedTriggerPress = false;
      this.audio.playMechanicalClick('dry_fire');
      this.semiLocked = true;
      this.startReload();
      return false;
    }

    const shots = stepFireClock(
      this.fireClock,
      this.simTime,
      spec.rpm,
      true,
      this.ammoInMag,
      1,
    );
    if (shots <= 0) return false;

    this.queuedTriggerPress = false;
    const easedAds = this.adsAlpha * this.adsAlpha * (3 - 2 * this.adsAlpha);
    const activeSpreadRad =
      easedAds >= 0.95 ? 0 : this.hipSpreadRad * (1 - easedAds * 0.96);
    this.executeShot(spec, activeSpreadRad, fpsState.footPosition.y);
    this.fps.setRecoilOffsetDeg(this.recoil.offsetPitchDeg, this.recoil.offsetYawDeg);
    if (spec.fireMode === 'semi') {
      this.semiLocked = true;
    }
    return true;
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.inputEnabled) return;
    const isLocked = this.fps.getState().pointerLocked;
    const targetEl = e.target as HTMLElement | null;
    const clickedPlayableViewport =
      targetEl === this.fps.canvas ||
      targetEl?.id === 'ui-lock-hint' ||
      targetEl?.closest?.('#ui-lock-hint') !== null;
    if (!isLocked && !clickedPlayableViewport) return;

    this.audio.unlock();
    if (!isLocked && clickedPlayableViewport) {
      this.fps.requestPointerLock();
    }

    if (this.fireBlocked) {
      if (e.button === 0 || e.button === 2) {
        if (e.button === 2) e.preventDefault();
        this.onFireBlockedAttempt?.(e.button === 2);
      }
      return;
    }

    const spec = WEAPONS[this.loadout.weaponId];
    if (spec.weaponClass === 'melee') {
      if (e.button === 0) {
        this.inspectElapsed = 0;
        this.performMelee(false, 'fast');
      } else if (e.button === 2) {
        e.preventDefault();
        this.inspectElapsed = 0;
        this.performMelee(false, 'heavy');
      }
      return;
    }

    if (e.button === 0) {
      // Instant reload cancel on trigger pull when at least 1 round remains in mag
      if (this.isReloading && this.ammoInMag > 0) {
        this.isReloading = false;
        this.reloadElapsed = 0;
      }
      this.triggerDown = true;
      this.queuedTriggerPress = true;
      this.inspectElapsed = 0;
      this.tryFireImmediate();
    } else if (e.button === 2) {
      e.preventDefault();
      if (this.toggleAds) {
        this.adsWanted = !this.adsWanted;
      } else {
        this.adsWanted = true;
      }
      this.inspectElapsed = 0;
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 0) {
      this.triggerDown = false;
      this.semiLocked = false;
    } else if (e.button === 2 && !this.toggleAds) {
      this.adsWanted = false;
    }
  }

  public reloadKeyCode = 'KeyR';
  public meleeKeyCode = 'KeyV';
  public adsAltKeyCode = 'KeyX';
  public allowInspectOnKeyI = true;

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.inputEnabled || e.repeat) return;
    if (e.code === this.reloadKeyCode) {
      if (WEAPONS[this.loadout.weaponId].weaponClass !== 'melee') {
        this.startReload();
      }
    } else if (e.code === this.meleeKeyCode) {
      this.performMelee(false, WEAPONS[this.loadout.weaponId].weaponClass === 'melee' ? 'heavy' : 'quick');
    } else if (e.code === this.adsAltKeyCode) {
      if (WEAPONS[this.loadout.weaponId].weaponClass === 'melee') return;
      if (this.fireBlocked) {
        this.onFireBlockedAttempt?.(true);
        return;
      }
      if (this.toggleAds) {
        this.adsWanted = !this.adsWanted;
      } else {
        this.adsWanted = true;
      }
      this.inspectElapsed = 0;
    } else if (this.allowInspectOnKeyI && e.code === 'KeyI') {
      this.startInspect();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (e.code === this.adsAltKeyCode && !this.toggleAds) {
      this.adsWanted = false;
    }
  }

  public update(dt: number): void {
    this.simTime += dt;
    const spec = WEAPONS[this.loadout.weaponId];
    const optic = OPTICS[this.loadout.optic] ?? OPTICS.iron;
    const isMeleeEquipped = spec.weaponClass === 'melee';

    // Smooth variable-zoom interpolation (for LPVO 1.5-6x & Sniper 4-10x scroll scopes)
    if (optic.minMagnification !== undefined && optic.maxMagnification !== undefined) {
      const clampedTarget = Math.max(
        optic.minMagnification,
        Math.min(optic.maxMagnification, this.targetVariableZoom),
      );
      this.currentVariableZoom +=
        (clampedTarget - this.currentVariableZoom) * (1 - Math.exp(-16 * dt));
    } else {
      this.currentVariableZoom = optic.magnification;
      this.targetVariableZoom = optic.magnification;
    }
    const activeMag = this.currentVariableZoom;
    const zoomAlpha =
      optic.minMagnification !== undefined &&
      optic.maxMagnification !== undefined &&
      optic.maxMagnification > optic.minMagnification
        ? Math.max(
            0,
            Math.min(
              1,
              (activeMag - optic.minMagnification) /
                (optic.maxMagnification - optic.minMagnification),
            ),
          )
        : 0;

    // Concurrent multi-action: firing/ADSing NEVER cancels sprint or lean!
    const wantsFire = !isMeleeEquipped && (this.triggerDown || this.queuedTriggerPress);
    if (wantsFire && !this.fireBlocked && this.isReloading && this.ammoInMag > 0) {
      this.isReloading = false;
      this.reloadElapsed = 0;
    }

    const fpsState = this.fps.getState();

    // Weapon equip draw sweep timer
    if (this.equipElapsed > 0) {
      this.equipElapsed += dt;
      if (this.equipElapsed >= this.equipDuration) {
        this.equipElapsed = 0;
      }
    }

    // Bolt-action sniper manual cycling timer
    if (this.boltCycleElapsed > 0) {
      this.boltCycleElapsed += dt;
      const bp = this.boltCycleElapsed / this.boltCycleDuration;
      if (!this.boltCycleClicked && bp >= 0.36) {
        this.boltCycleClicked = true;
        this.audio.playMechanicalClick('bolt_rack');
      }
      if (this.boltCycleElapsed >= this.boltCycleDuration) {
        this.boltCycleElapsed = 0;
        this.boltCycleClicked = false;
      }
    }

    // Melee timers
    if (this.meleeCooldown > 0) {
      this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    }
    if (this.meleeElapsed > 0) {
      this.meleeElapsed += dt;
      if (this.meleeElapsed >= this.meleeDuration) {
        this.meleeElapsed = 0;
      }
    }

    // Zero artificial sprint-out lockout — players can fire smoothly out of sprint/slide/lean immediately!
    this.sprintOutTimer = 0;

    // ADS works concurrently with sprint, lean, jump, and slide (disabled for melee knives)
    const canAds =
      !isMeleeEquipped &&
      !this.fireBlocked &&
      !fpsState.isVaulting &&
      !this.isReloading &&
      this.meleeElapsed === 0;
    const targetAds = canAds && this.adsWanted ? 1 : 0;
    const adsTime = Math.max(0.08, getEffectiveAdsTime(spec, this.loadout));
    const adsStep = dt / adsTime;
    if (this.adsAlpha < targetAds) {
      this.adsAlpha = Math.min(targetAds, this.adsAlpha + adsStep);
    } else if (this.adsAlpha > targetAds) {
      this.adsAlpha = Math.max(targetAds, this.adsAlpha - adsStep * 1.25);
    }

    const easedAds = this.adsAlpha * this.adsAlpha * (3 - 2 * this.adsAlpha);
    this.fps.setAdsState(targetAds > 0.5, easedAds, activeMag, optic.id === 'iron');

    // Reload timer (works concurrently while sprinting, leaning, sliding, or jumping!)
    if (this.isReloading) {
      this.reloadElapsed += dt;
      const p = this.reloadElapsed / this.reloadDuration;
      if (p >= 0.55 && this.reloadStage === 0) {
        this.reloadStage = 1;
        this.audio.playMechanicalClick('mag_in');
      }
      if (this.isDryReload && p >= 0.78 && this.reloadStage === 1) {
        this.reloadStage = 2;
        this.audio.playMechanicalClick('bolt_rack');
      }
      if (this.reloadElapsed >= this.reloadDuration) {
        const hadRoundInChamber = !this.isDryReload && spec.canChamberPlusOne;
        const targetCap = spec.magSize + (hadRoundInChamber ? 1 : 0);
        if (this.infiniteAmmo) {
          this.ammoInMag = targetCap;
        } else {
          const needed = Math.max(0, targetCap - this.ammoInMag);
          const loaded = Math.min(needed, this.reserveAmmo);
          this.ammoInMag += loaded;
          this.reserveAmmo -= loaded;
        }
        this.isReloading = false;
        this.reloadElapsed = 0;
      }
    }

    // Weapon inspect timer
    if (this.inspectElapsed > 0) {
      this.inspectElapsed += dt;
      if (this.inspectElapsed >= this.inspectDuration) {
        this.inspectElapsed = 0;
      }
    }

    // Hipfire Cone-of-Fire calculation (tightens on crouch/prone/slide, zeros on ADS)
    let stanceSpreadMult = 1.0;
    if (fpsState.isSliding || fpsState.stance === 'crouched') stanceSpreadMult = spec.crouchSpreadMult;
    else if (fpsState.stance === 'prone') stanceSpreadMult = spec.proneSpreadMult;

    const moveAdd = fpsState.isMoving
      ? spec.moveSpreadAddRad * Math.min(1, fpsState.speedHoriz / 4.6)
      : 0;
    const minSpread = spec.hipSpreadBaseRad * stanceSpreadMult + moveAdd;
    this.hipSpreadRad = Math.max(
      minSpread,
      this.hipSpreadRad - spec.hipSpreadDecayPerSec * dt,
    );
    const activeSpreadRad =
      easedAds >= 0.95 ? 0 : this.hipSpreadRad * (1 - easedAds * 0.96);

    // Frame-independent concurrent fire clock (zero sprint-out lockout!)
    const canFire =
      !isMeleeEquipped &&
      !this.fireBlocked &&
      !this.isReloading &&
      !fpsState.isVaulting &&
      this.meleeElapsed === 0 &&
      !(spec.fireMode === 'semi' && this.semiLocked);

    if (wantsFire && (this.fireBlocked || this.isReloading || fpsState.isVaulting || this.meleeElapsed > 0)) {
      this.queuedTriggerPress = false;
    }

    if (wantsFire && canFire && this.ammoInMag === 0) {
      this.queuedTriggerPress = false;
      this.audio.playMechanicalClick('dry_fire');
      this.semiLocked = true;
      this.startReload();
    }

    const shotsThisFrame = stepFireClock(
      this.fireClock,
      this.simTime,
      spec.rpm,
      wantsFire && canFire,
      this.ammoInMag,
    );

    if (shotsThisFrame > 0) {
      this.queuedTriggerPress = false;
      for (let s = 0; s < shotsThisFrame; s++) {
        this.executeShot(spec, activeSpreadRad, fpsState.footPosition.y);
      }
      if (spec.fireMode === 'semi') {
        this.semiLocked = true;
      }
    }

    // Recoil recovery without fighting manual downward mouse compensation
    const playerPitchDeltaDeg = this.fps.consumePlayerPitchDeltaDeg();
    stepRecoilRecovery(this.recoil, dt, spec, this.loadout, playerPitchDeltaDeg);
    this.fps.setRecoilOffsetDeg(this.recoil.offsetPitchDeg, this.recoil.offsetYawDeg);

    // Trauma screen shake decay
    this.trauma = Math.max(0, this.trauma - dt * 3.8);
    const shakeSq = this.trauma * this.trauma * this.screenShakeStrength;
    this.fps.setScreenShakeRad(
      (Math.random() - 0.5) * 0.018 * shakeSq,
      (Math.random() - 0.5) * 0.014 * shakeSq,
      (Math.random() - 0.5) * 0.022 * shakeSq,
    );

    // Viewmodel kickback decay
    const kickDecay = Math.exp(-19 * dt);
    this.recoilKickZ *= kickDecay;
    this.recoilKickPitch *= kickDecay;

    const lookSway = this.fps.consumeLookSway();
    this.viewmodel.update({
      dt,
      adsAlpha: easedAds,
      isSprinting: fpsState.isSprinting,
      isSliding: fpsState.isSliding,
      isFiring: wantsFire || this.recoilKickZ > 0.008,
      leanAlpha: fpsState.leanAlpha,
      isMoving: fpsState.isMoving,
      speedHoriz: fpsState.speedHoriz,
      recoilKickZ: this.recoilKickZ,
      recoilKickPitch: this.recoilKickPitch,
      swayX: lookSway.x,
      swayY: lookSway.y,
      reloadProgress: this.isReloading ? this.reloadElapsed / this.reloadDuration : 0,
      isDryReload: this.isDryReload,
      inspectProgress: this.inspectElapsed > 0 ? this.inspectElapsed / this.inspectDuration : 0,
      meleeProgress: this.meleeElapsed > 0 ? this.meleeElapsed / this.meleeDuration : 0,
      meleeMode: this.meleeStrikeMode,
      meleeComboIndex: this.meleeComboIndex,
      equipProgress: this.equipElapsed > 0 ? this.equipElapsed / this.equipDuration : 1,
      boltCycleProgress: this.boltCycleElapsed > 0 ? this.boltCycleElapsed / this.boltCycleDuration : 0,
      opticZoomAlpha: zoomAlpha,
    });

    // Update short tracer beams
    for (let i = 0; i < this.tracers.length; i++) {
      const tr = this.tracers[i];
      if (tr.ttl > 0) {
        tr.ttl -= dt;
        if (tr.ttl <= 0) {
          tr.mesh.setEnabled(false);
        }
      }
    }
  }

  private executeShot(spec: WeaponSpec, activeSpreadRad: number, floorY: number): void {
    const barrel = BARRELS[this.loadout.barrel];
    this.ammoInMag = Math.max(0, this.ammoInMag - 1);
    this.shotsFiredTotal += 1;

    // 1. Audio + viewmodel bolt impulse (and bolt-action manual cycling for AWM .338!)
    this.audio.playGunshot(spec, barrel.suppressor);
    this.viewmodel.triggerShotImpulse(barrel.suppressor);
    if (spec.isBoltAction && this.ammoInMag > 0) {
      this.boltCycleElapsed = 0.001;
      this.boltCycleClicked = false;
    }

    // 2. Eject physical brass shell casing from ejection_port socket
    this.viewmodel.ejectionPort.computeWorldMatrix(true);
    const ejectWorld = this.viewmodel.ejectionPort.getAbsolutePosition();
    const camQ = this.fps.camera.rotationQuaternion!;
    this.scratchRight.set(1, 0, 0);
    this.scratchUp.set(0, 1, 0);
    this.scratchDir.set(0, 0, -1);
    this.scratchRight.rotateByQuaternionToRef(camQ, this.scratchRight);
    this.scratchUp.rotateByQuaternionToRef(camQ, this.scratchUp);
    this.scratchDir.rotateByQuaternionToRef(camQ, this.scratchDir);
    this.casings.spawn(
      ejectWorld,
      this.scratchRight,
      this.scratchUp,
      this.scratchDir,
      spec.weaponClass === 'shotgun',
      floorY,
    );

    // 3. Multi-hit penetrating ballistic raycast(s) from exact camera optical center (zero ADS parallax!)
    this.fps.getAimRayToRef(this.scratchAimOrigin, this.scratchAimDir);
    this.viewmodel.muzzleSocket.computeWorldMatrix(true);
    const muzzleWorld = this.viewmodel.muzzleSocket.getAbsolutePosition();
    this.onGunshotFired?.(muzzleWorld, spec, barrel.suppressor);
    const pelletCount = spec.pellets;
    const isShotgun = spec.weaponClass === 'shotgun';
    const impulseStrength =
      spec.weaponClass === 'sniper'
        ? 36
        : isShotgun
          ? 28
          : spec.weaponClass === 'dmr'
            ? 24
            : 18;

    this.touchedSoftWalls.clear();
    this.touchedConcrete.clear();
    this.touchedFloors.clear();
    const queuedDestructionImpacts: Array<{
      kind:
        | 'soft_wall_bullet'
        | 'barricade_damage'
        | 'vertical_floor'
        | 'hatch_destroy'
        | 'glass_shatter'
        | 'shootable_light'
        | 'cctv_destroy';
      targetId: string;
      pos: Vector3;
      radiusM: number;
      dir: Vector3;
    }> = [];
    this.touchedBarricades.clear();

    for (let p = 0; p < pelletCount; p++) {
      const totalSpread = activeSpreadRad + (pelletCount > 1 ? spec.pelletSpreadRad : 0);
      this.scratchDir.copyFrom(this.scratchAimDir);
      if (totalSpread > 0) {
        const offset = sampleDiscSpread(totalSpread);
        if (offset.yawRad !== 0 || offset.pitchRad !== 0) {
          this.scratchDir.addInPlaceFromFloats(
            this.scratchRight.x * offset.yawRad + this.scratchUp.x * offset.pitchRad,
            this.scratchRight.y * offset.yawRad + this.scratchUp.y * offset.pitchRad,
            this.scratchRight.z * offset.yawRad + this.scratchUp.z * offset.pitchRad,
          );
          this.scratchDir.normalize();
        }
      }

      this.scratchRay.origin.copyFrom(this.scratchAimOrigin);
      this.scratchRay.direction.copyFrom(this.scratchDir);
      this.scratchRay.length = 140;

      const picks = this.scene.multiPickWithRay(
        this.scratchRay,
        (m) => m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true,
      );

      this.scratchHitPoint.set(
        this.scratchAimOrigin.x + this.scratchDir.x * 80,
        this.scratchAimOrigin.y + this.scratchDir.y * 80,
        this.scratchAimOrigin.z + this.scratchDir.z * 80,
      );

      if (picks && picks.length > 0) {
        picks.sort((a, b) => a.distance - b.distance);

        let penPower = spec.penetrationPower;
        let damageMult = 1.0;
        let surfacesPierced = 0;
        this.visitedMeshIds.clear();
        this.hitTargetIds.clear();

        for (let hi = 0; hi < picks.length; hi++) {
          const pick = picks[hi];
          if (!pick.hit || !pick.pickedMesh || !pick.pickedPoint) continue;
          const mesh = pick.pickedMesh;
          if (this.visitedMeshIds.has(mesh.uniqueId)) continue;
          this.visitedMeshIds.add(mesh.uniqueId);

          const point = pick.pickedPoint;
          const dist = pick.distance;
          this.scratchHitPoint.copyFrom(point);
          const meta = mesh.metadata ?? {};
          const zone = meta.hitZone as HitZone | undefined;

          // Case 1: Target hitbox (supports attenuated WALLBANG kills through soft walls/barricades/glass!)
          if (zone && this.hitHandler) {
            const targetId = (meta.targetId as string | undefined) ?? String(mesh.uniqueId);
            if (this.hitTargetIds.has(targetId)) continue;
            this.hitTargetIds.add(targetId);

            const dmg = computeBallisticDamage(spec, dist, zone, this.loadout, damageMult);
            const result = this.hitHandler.onBulletHit(
              mesh,
              zone,
              dmg,
              dist,
              point,
              this.scratchDir,
              surfacesPierced > 0,
              impulseStrength,
            );
            if (result) {
              const report: HitReport = {
                targetId: result.targetId,
                zone,
                damage: dmg,
                distance: Number(dist.toFixed(1)),
                killed: result.killed,
                point: point.clone(),
                wallbang: surfacesPierced > 0,
                surfacesPierced,
                weaponId: spec.id,
              };
              this.lastShotHit = report;
              this.audio.playHitmarker(zone === 'head', result.killed);
              this.onHitReport?.(report);
            }
            break;
          }

          const normal = pick.getNormal(true) ?? this.scratchDir.scale(-1);
          if (Vector3.Dot(normal, this.scratchDir) > 0) {
            normal.scaleInPlace(-1);
          }

          const matId = (meta.surfaceMaterial as SurfaceMaterialId | undefined) ?? 'concrete';

          // Case 2: Multi-layer Siege Soft Wall (or Hard Reinforcement plate)
          const softWall = meta.softWall as SoftWallPanel | undefined;
          if (softWall) {
            if (!this.touchedSoftWalls.has(softWall)) {
              softWall.beginBatch();
              this.touchedSoftWalls.add(softWall);
            }
            const wallSide = (meta.wallSide as 'front' | 'back' | 'stud' | 'reinforcement') ?? 'front';
            const shattersStuds = isShotgun && dist < 8.5;
            const carved = softWall.applyBulletImpact(
              point,
              normal,
              wallSide,
              spec.destructionRadius,
              isShotgun ? 55 : 22,
              shattersStuds,
            );
            if (!carved) {
              // Blocked cleanly by Hard Reinforcement steel!
              if (p === 0) this.audio.playMetalRicochet();
              this.spawnBulletImpact(point, normal);
              break;
            }
            if (p === 0) {
              if (wallSide === 'stud') this.audio.playWoodSplinter();
              else this.audio.playDrywallBreak();
              queuedDestructionImpacts.push({
                kind: 'soft_wall_bullet',
                targetId: softWall.id,
                pos: point.clone(),
                radiusM: spec.destructionRadius,
                dir: this.scratchDir.clone(),
              });
            }
            const step = resolvePenetrationStep(penPower, damageMult, matId);
            surfacesPierced += 1;
            if (!step.continues) break;
            penPower = step.nextPenPower;
            damageMult = step.nextDamageMult;
            continue;
          }

          // Case 3: Plank-by-plank Door/Window Barricade
          const barricade = meta.barricade as DoorBarricade | undefined;
          if (barricade) {
            if (!this.touchedBarricades.has(barricade)) {
              barricade.beginBatch();
              this.touchedBarricades.add(barricade);
            }
            barricade.applyBulletHit(point, normal, isShotgun && dist < 8.5);
            if (p === 0) {
              this.audio.playWoodSplinter();
              queuedDestructionImpacts.push({
                kind: 'barricade_damage',
                targetId: barricade.id,
                pos: point.clone(),
                radiusM: 0.35,
                dir: this.scratchDir.clone(),
              });
            }
            const step = resolvePenetrationStep(penPower, damageMult, 'wood_barricade');
            surfacesPierced += 1;
            if (!step.continues) break;
            penPower = step.nextPenPower;
            damageMult = step.nextDamageMult;
            continue;
          }

          // Case 4: Destructible Vertical Play Floor/Ceiling Panel
          const verticalFloor = meta.verticalFloor as VerticalFloorPanel | undefined;
          if (verticalFloor) {
            if (!this.touchedFloors.has(verticalFloor)) {
              verticalFloor.beginBatch();
              this.touchedFloors.add(verticalFloor);
            }
            const floorRadius = isShotgun ? 0.36 : 0.13;
            verticalFloor.applyDamage(point, floorRadius, normal);
            if (p === 0) {
              this.audio.playWoodSplinter();
              queuedDestructionImpacts.push({
                kind: 'vertical_floor',
                targetId: verticalFloor.id,
                pos: point.clone(),
                radiusM: floorRadius,
                dir: normal.clone(),
              });
            }
            const step = resolvePenetrationStep(penPower, damageMult, 'drywall_sheet');
            surfacesPierced += 1;
            if (!step.continues) break;
            penPower = step.nextPenPower;
            damageMult = step.nextDamageMult;
            continue;
          }

          // Case 5: Destructible / Reinforceable Ceiling Hatch
          const ceilingHatch = meta.ceilingHatch as CeilingHatch | undefined;
          if (ceilingHatch) {
            if (ceilingHatch.isReinforced()) {
              ceilingHatch.applyDamage(20, false);
              if (p === 0) this.audio.playMetalRicochet();
              this.spawnBulletImpact(point, normal);
              break;
            }
            const wasDestroyed = ceilingHatch.isDestroyed();
            ceilingHatch.applyDamage(isShotgun ? 38 : 24, false);
            if (p === 0) this.audio.playWoodSplinter();
            if (!wasDestroyed && ceilingHatch.isDestroyed()) {
              queuedDestructionImpacts.push({
                kind: 'hatch_destroy',
                targetId: ceilingHatch.id,
                pos: point.clone(),
                radiusM: 0.9,
                dir: normal.clone(),
              });
            }
            const step = resolvePenetrationStep(penPower, damageMult, 'wood_barricade');
            surfacesPierced += 1;
            if (!step.continues) break;
            penPower = step.nextPenPower;
            damageMult = step.nextDamageMult;
            continue;
          }

          // Case 6: Shatterable Glass Pane
          const glassPane = meta.glassPane as ShatterableGlassPane | undefined;
          if (glassPane) {
            if (glassPane.shatter(point, this.scratchDir) && p === 0) {
              this.audio.playGlassShatter();
              queuedDestructionImpacts.push({
                kind: 'glass_shatter',
                targetId: glassPane.id,
                pos: point.clone(),
                radiusM: 0.4,
                dir: this.scratchDir.clone(),
              });
            }
            const step = resolvePenetrationStep(penPower, damageMult, 'glass');
            surfacesPierced += 1;
            if (!step.continues) break;
            penPower = step.nextPenPower;
            damageMult = step.nextDamageMult;
            continue;
          }

          // Case 7: Shootable Overhead Light Fixture
          const shootableLight = meta.shootableLight as ShootableLightFixture | undefined;
          if (shootableLight) {
            if (shootableLight.shootOut(point) && p === 0) {
              this.audio.playGlassShatter();
              queuedDestructionImpacts.push({
                kind: 'shootable_light',
                targetId: shootableLight.id,
                pos: point.clone(),
                radiusM: 0.25,
                dir: this.scratchDir.clone(),
              });
            }
            const step = resolvePenetrationStep(penPower, damageMult, 'glass');
            surfacesPierced += 1;
            if (!step.continues) break;
            penPower = step.nextPenPower;
            damageMult = step.nextDamageMult;
            continue;
          }

          // Case 7b: Shootable CCTV Camera
          const cctvProp = meta.cctvProp as ShootableCctvProp | undefined;
          if (cctvProp) {
            if (cctvProp.destroy(point)) {
              if (p === 0) this.audio.playGlassShatter();
              this.onCctvDestroyed?.(cctvProp.id);
              queuedDestructionImpacts.push({
                kind: 'cctv_destroy',
                targetId: cctvProp.id,
                pos: point.clone(),
                radiusM: 0.25,
                dir: this.scratchDir.clone(),
              });
            }
            break;
          }

          // Case 7c: Deployed Tactical Gadgets & Attacker Recon Drones
          if ((meta.gadgetId || meta.isDrone) && this.onGadgetOrDroneHit) {
            if (this.onGadgetOrDroneHit(mesh)) {
              if (p === 0) this.audio.playMetalRicochet();
              break;
            }
          }

          // Case 8: Dynamic Havok Clutter Props & Rupturable CO2 Fire Extinguishers
          const clutterProp = meta.clutterProp as DynamicClutterProp | undefined;
          if (clutterProp) {
            const wasRuptured = clutterProp.isRuptured();
            clutterProp.applyBulletImpulse(point, this.scratchDir, isShotgun ? 14 : 18);
            if (p === 0) {
              if (clutterProp.kind === 'extinguisher' && !wasRuptured && clutterProp.isRuptured()) {
                this.audio.playExtinguisherHiss();
              } else if (clutterProp.kind === 'monitor') {
                this.audio.playGlassShatter();
              }
            }
            const step = resolvePenetrationStep(penPower, damageMult, matId);
            surfacesPierced += 1;
            if (!step.continues) break;
            penPower = step.nextPenPower;
            damageMult = step.nextDamageMult;
            continue;
          }

          // Case 8b: Universal All-Material 3D Voxel Destruction (wood, sandstone, brick, concrete, marble, metal — zero full-collapse!)
          const concreteVol = meta.destructibleConcrete as DestructibleConcreteVolume | undefined;
          if (concreteVol) {
            if (!this.touchedConcrete.has(concreteVol)) {
              concreteVol.beginBatch();
              this.touchedConcrete.add(concreteVol);
            }
            const voxelChipDmg =
              spec.id === 'barrett_50'
                ? 105
                : spec.weaponClass === 'sniper'
                  ? 78
                  : spec.weaponClass === 'dmr' || spec.id === 'deagle_50'
                    ? 46
                    : spec.weaponClass === 'assault_rifle' || spec.weaponClass === 'lmg'
                      ? 34
                      : isShotgun
                        ? 16
                        : 24;
            const voxelRadius =
              spec.id === 'barrett_50'
                ? 0.25
                : spec.weaponClass === 'sniper'
                  ? 0.22
                  : isShotgun
                    ? 0.19
                    : spec.weaponClass === 'dmr' || spec.id === 'deagle_50'
                      ? 0.18
                      : spec.weaponClass === 'assault_rifle' || spec.weaponClass === 'lmg'
                        ? 0.17
                        : 0.16;
            const res = concreteVol.applyBulletDamage(point, normal, voxelChipDmg, voxelRadius);
            if (res.brokenVoxels > 0) {
              this.clearBulletImpactsInSphere(point, 0.32);
            } else {
              this.spawnBulletImpact(point, normal);
            }
            if (p === 0) {
              const mk = concreteVol.materialKind;
              if (mk === 'wood') {
                this.audio.playWoodSplinter();
              } else if (mk === 'metal') {
                this.audio.playMetalRicochet();
              } else {
                this.audio.playDrywallBreak();
              }
            }
            this.onWorldSurfaceHit?.(mesh, point, normal, this.scratchDir, spec);
            const step = resolvePenetrationStep(penPower, damageMult, matId);
            if (!step.continues) break;
            surfacesPierced += 1;
            penPower = step.nextPenPower;
            damageMult = step.nextDamageMult;
            continue;
          }

          // Case 9: Static architectural surfaces (indestructible concrete/brick/steel joists or calibration board)
          this.spawnBulletImpact(point, normal);
          this.onWorldSurfaceHit?.(mesh, point, normal, this.scratchDir, spec);
          if (matId === 'reinforced_steel' && p === 0) {
            this.audio.playMetalRicochet();
          }
          break;
        }
      }

      // Brief tracer streak for unsuppressed rounds (primary pellet)
      if (p === 0 && !barrel.suppressor) {
        this.spawnTracer(muzzleWorld, this.scratchHitPoint);
      }
      // Dispatch EVERY ballistic pellet BEFORE destruction packets so P2P Host evaluates opening wallbangs against intact drywall!
      const hitDist = Vector3.Distance(this.scratchAimOrigin, this.scratchHitPoint);
      this.onBallisticRayFired?.(
        this.scratchAimOrigin,
        this.scratchDir,
        spec.id,
        Math.max(2.0, hitDist + 0.5),
        this.loadout.barrel,
      );
      for (let d = 0; d < queuedDestructionImpacts.length; d++) {
        const imp = queuedDestructionImpacts[d];
        this.onDestructionImpact?.(imp.kind, imp.targetId, imp.pos, imp.radiusM, imp.dir);
      }
      queuedDestructionImpacts.length = 0;
    }

    // Flush batched geometry + Havok collider rebuilds ONCE per touched destructible
    for (const sw of this.touchedSoftWalls) sw.flushBatch();
    for (const cv of this.touchedConcrete) cv.flushBatch();
    for (const vf of this.touchedFloors) vf.flushBatch();
    for (const bar of this.touchedBarricades) bar.flushBatch();

    // 4. Recoil kick, spread bloom & camera trauma (applied AFTER this shot's ray so shot 0 lands dead-on reticle)
    applyRecoilKick(this.recoil, spec, this.loadout);
    this.hipSpreadRad = Math.min(spec.hipSpreadMaxRad, this.hipSpreadRad + spec.hipSpreadBloomPerShotRad);
    this.recoilKickZ = Math.min(0.055, this.recoilKickZ + 0.022);
    this.recoilKickPitch = Math.min(0.14, this.recoilKickPitch + 0.042);
    this.trauma = Math.min(0.42, this.trauma + 0.16);
  }

  private spawnBulletImpact(point: Vector3, normal: Vector3): void {
    const idx = this.impactIndex;
    this.impactIndex = (this.impactIndex + 1) % MAX_IMPACTS;

    this.scratchImpactPos.set(
      point.x + normal.x * 0.008,
      point.y + normal.y * 0.008,
      point.z + normal.z * 0.008,
    );
    const refUp = Math.abs(normal.y) > 0.9 ? Vector3.RightReadOnly : Vector3.UpReadOnly;
    Vector3.CrossToRef(refUp, normal, this.scratchImpactRight);
    this.scratchImpactRight.normalize();
    Vector3.CrossToRef(normal, this.scratchImpactRight, this.scratchImpactOrthoUp);
    this.scratchImpactOrthoUp.normalize();

    // Right-handed basis matrix aligning disc (+Z normal) onto surface normal (zero Matrix allocation!)
    Matrix.FromValuesToRef(
      this.scratchImpactRight.x,
      this.scratchImpactRight.y,
      this.scratchImpactRight.z,
      0,
      this.scratchImpactOrthoUp.x,
      this.scratchImpactOrthoUp.y,
      this.scratchImpactOrthoUp.z,
      0,
      normal.x,
      normal.y,
      normal.z,
      0,
      this.scratchImpactPos.x,
      this.scratchImpactPos.y,
      this.scratchImpactPos.z,
      1,
      this.scratchImpactMat,
    );
    this.scratchImpactMat.copyToArray(this.impactMatrices, idx * 16);
    this.impactPositions[idx * 3] = this.scratchImpactPos.x;
    this.impactPositions[idx * 3 + 1] = this.scratchImpactPos.y;
    this.impactPositions[idx * 3 + 2] = this.scratchImpactPos.z;
    this.impactActive[idx] = 1;
    this.impactMesh.isVisible = true;
    this.impactDirty = true;
  }

  /**
   * Purges all Thin-Instance bullet-impact decals inside a breached/destroyed world sphere
   * so bullet marks never float in mid-air after walls, reinforcements, barricades, floors, or glass shatter.
   */
  public clearBulletImpactsInSphere(center: Vector3, radius: number): void {
    const rSq = radius * radius;
    const cx = center.x;
    const cy = center.y;
    const cz = center.z;
    let cleared = false;
    for (let i = 0; i < MAX_IMPACTS; i++) {
      if (this.impactActive[i] === 0) continue;
      const dx = this.impactPositions[i * 3] - cx;
      const dy = this.impactPositions[i * 3 + 1] - cy;
      const dz = this.impactPositions[i * 3 + 2] - cz;
      if (dx * dx + dy * dy + dz * dz <= rSq) {
        this.impactActive[i] = 0;
        this.hiddenMatrix.copyToArray(this.impactMatrices, i * 16);
        cleared = true;
      }
    }
    if (cleared) {
      this.impactDirty = true;
    }
  }

  /** Purges every bullet impact mark on the map for a clean new match round. */
  public clearAllBulletImpacts(): void {
    let cleared = false;
    for (let i = 0; i < MAX_IMPACTS; i++) {
      if (this.impactActive[i] !== 0) {
        this.impactActive[i] = 0;
        this.hiddenMatrix.copyToArray(this.impactMatrices, i * 16);
        cleared = true;
      }
    }
    this.impactIndex = 0;
    this.impactMesh.isVisible = false;
    if (cleared) {
      this.impactDirty = true;
    }
  }

  public flushThinInstances(): void {
    if (this.impactDirty) {
      this.impactMesh.thinInstanceBufferUpdated('matrix');
      this.impactDirty = false;
    }
  }

  public setEffectsHiddenForMenu(hidden: boolean): void {
    if (hidden) {
      this.impactMesh.isVisible = false;
      for (let i = 0; i < this.tracers.length; i++) {
        this.tracers[i].mesh.setEnabled(false);
      }
    } else {
      let hasAny = false;
      for (let i = 0; i < MAX_IMPACTS; i++) {
        if (this.impactActive[i] !== 0) {
          hasAny = true;
          break;
        }
      }
      this.impactMesh.isVisible = hasAny;
    }
  }

  private spawnTracer(from: Vector3, to: Vector3): void {
    const slot = this.tracers.find((t) => t.ttl <= 0) ?? this.tracers[0];
    const diff = to.subtract(from);
    const len = Math.min(40, diff.length());
    if (len < 2.4) return;
    const invLen = 1 / len;
    const streakLen = Math.min(2.2, Math.max(0.8, len * 0.18));
    const centerDist = Math.min(len - streakLen * 0.5, Math.max(2.2 + streakLen * 0.5, len * 0.45));
    slot.mesh.position.set(
      from.x + diff.x * invLen * centerDist,
      from.y + diff.y * invLen * centerDist,
      from.z + diff.z * invLen * centerDist,
    );
    slot.mesh.scaling.set(1, 1, streakLen);
    slot.mesh.lookAt(to);
    slot.mesh.setEnabled(true);
    slot.ttl = 0.032;
  }

  public getLastHit(): HitReport | null {
    return this.lastShotHit;
  }

  public getRecoilSnapshot(): {
    offsetPitchDeg: number;
    offsetYawDeg: number;
    shotIndex: number;
    timeSinceLastShot: number;
  } {
    return {
      offsetPitchDeg: Number(this.recoil.offsetPitchDeg.toFixed(3)),
      offsetYawDeg: Number(this.recoil.offsetYawDeg.toFixed(3)),
      shotIndex: this.recoil.shotIndex,
      timeSinceLastShot: Number(this.recoil.timeSinceLastShot.toFixed(3)),
    };
  }

  public getHudSnapshot(): WeaponHudSnapshot {
    const spec = WEAPONS[this.loadout.weaponId];
    const optic = OPTICS[this.loadout.optic] ?? OPTICS.iron;
    const barrel = BARRELS[this.loadout.barrel] ?? BARRELS.standard;
    const hasVarZoom =
      optic.minMagnification !== undefined && optic.maxMagnification !== undefined;
    const activeMag = hasVarZoom ? Number(this.currentVariableZoom.toFixed(1)) : optic.magnification;
    return {
      weaponId: this.loadout.weaponId,
      weaponName: spec.name,
      weaponClass: spec.weaponClass,
      isMeleeWeapon: spec.weaponClass === 'melee',
      caliber: spec.caliber,
      opticId: optic.id,
      opticName: optic.name,
      opticMagnification: activeMag,
      opticVariableRange: hasVarZoom
        ? [optic.minMagnification!, optic.maxMagnification!]
        : undefined,
      barrelName: barrel.name,
      gripName: this.loadout.grip.replace('_', ' ').toUpperCase(),
      ammoInMag: this.ammoInMag,
      magCapacity: spec.magSize,
      reserveAmmo: this.reserveAmmo,
      infiniteAmmo: this.infiniteAmmo,
      isReloading: this.isReloading,
      isMeleeing: this.meleeElapsed > 0,
      reloadProgress: this.isReloading ? this.reloadElapsed / this.reloadDuration : 0,
      adsAlpha: Number(this.adsAlpha.toFixed(3)),
      spreadRad: Number(this.hipSpreadRad.toFixed(4)),
      shotsFiredTotal: this.shotsFiredTotal,
    };
  }

  public dispose(): void {
    window.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('wheel', this.onWheelBound);
    window.removeEventListener('contextmenu', this.onContextMenuBound);
    window.removeEventListener('blur', this.onBlurBound);
    this.impactMesh.dispose();
    for (const t of this.tracers) {
      t.mesh.dispose();
    }
  }
}
