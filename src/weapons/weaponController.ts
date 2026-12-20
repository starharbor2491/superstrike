import type { Scene } from '@babylonjs/core/scene';
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector';
import { Ray } from '@babylonjs/core/Culling/ray';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Culling/ray';

import {
  BARRELS,
  OPTICS,
  WEAPONS,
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

export interface HitReport {
  targetId: string;
  zone: HitZone;
  damage: number;
  distance: number;
  killed: boolean;
  point: Vector3;
}

export interface TargetHitHandler {
  onBulletHit: (
    mesh: AbstractMesh,
    zone: HitZone,
    damage: number,
    distance: number,
    point: Vector3,
    direction: Vector3,
  ) => { targetId: string; killed: boolean } | null;
}

export interface WeaponHudSnapshot {
  weaponId: WeaponId;
  weaponName: string;
  caliber: string;
  opticName: string;
  barrelName: string;
  gripName: string;
  ammoInMag: number;
  magCapacity: number;
  reserveAmmo: number;
  isReloading: boolean;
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
  private readonly hitHandler?: TargetHitHandler;

  private loadout: WeaponLoadout;
  private ammoInMag: number;
  private reserveAmmo: number;

  private readonly fireClock: FireClockState = { nextShotTime: 0 };
  private readonly recoil: RecoilState = createRecoilState();
  private simTime = 0;
  private triggerDown = false;
  private semiLocked = false;
  private adsWanted = false;
  private adsAlpha = 0;
  private sprintOutTimer = 0;
  private hipSpreadRad = 0;

  private isReloading = false;
  private isDryReload = false;
  private reloadElapsed = 0;
  private reloadDuration = 2.0;
  private reloadStage = 0;

  private inspectElapsed = 0;
  private readonly inspectDuration = 1.45;

  private recoilKickZ = 0;
  private recoilKickPitch = 0;
  private trauma = 0;
  private shotsFiredTotal = 0;
  private lastShotHit: HitReport | null = null;

  // Pooled bullet impact decals (Thin Instances) & short tracer ribbons
  private readonly impactMesh: Mesh;
  private readonly impactMatrices = new Float32Array(MAX_IMPACTS * 16);
  private impactIndex = 0;
  private readonly tracers: TracerSlot[] = [];
  private readonly hiddenMatrix = Matrix.Scaling(0, 0, 0);

  // Zero-GC scratch vectors & matrix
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

  public onHitReport?: (report: HitReport) => void;
  public onWorldSurfaceHit?: (
    mesh: AbstractMesh,
    point: Vector3,
    normal: Vector3,
    direction: Vector3,
    weapon: WeaponSpec,
  ) => void;

  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private toggleAds = false;
  private screenShakeStrength = 1.0;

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
    this.ammoInMag = spec.magSize + (spec.canChamberPlusOne ? 1 : 0);
    this.reserveAmmo = spec.reserveAmmo;
    this.hipSpreadRad = spec.hipSpreadBaseRad;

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
    this.impactMesh = impact;

    // Small tracer pool
    const tracerMat = new StandardMaterial('tracer_mat', scene);
    tracerMat.emissiveColor = new Color3(1.0, 0.88, 0.48);
    tracerMat.disableLighting = true;
    for (let i = 0; i < 8; i++) {
      const m = MeshBuilder.CreateBox(
        `tracer_beam_${i}`,
        { width: 0.012, height: 0.012, depth: 1.0 },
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
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();

    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('contextmenu', this.onContextMenuBound);
  }

  public setPreferences(toggleAds: boolean, screenShakeStrength: number): void {
    this.toggleAds = toggleAds;
    this.screenShakeStrength = screenShakeStrength;
  }

  public equipLoadout(loadout: WeaponLoadout): void {
    this.loadout = { ...loadout };
    const spec = WEAPONS[loadout.weaponId];
    this.ammoInMag = spec.magSize + (spec.canChamberPlusOne ? 1 : 0);
    this.reserveAmmo = spec.reserveAmmo;
    this.isReloading = false;
    this.reloadElapsed = 0;
    this.inspectElapsed = 0;
    this.recoil.offsetPitchDeg = 0;
    this.recoil.offsetYawDeg = 0;
    this.recoil.shotIndex = 0;
    this.hipSpreadRad = spec.hipSpreadBaseRad;
    this.viewmodel.rebuildWeapon(loadout);
  }

  public getLoadout(): WeaponLoadout {
    return { ...this.loadout };
  }

  public setSyntheticTrigger(down: boolean): void {
    this.triggerDown = down;
    if (!down) this.semiLocked = false;
  }

  public setSyntheticAds(active: boolean): void {
    this.adsWanted = active;
  }

  public startReload(): boolean {
    const spec = WEAPONS[this.loadout.weaponId];
    const maxCap = spec.magSize + (spec.canChamberPlusOne && this.ammoInMag > 0 ? 1 : 0);
    if (this.isReloading || this.ammoInMag >= maxCap || this.reserveAmmo <= 0) {
      return false;
    }
    this.isReloading = true;
    this.isDryReload = this.ammoInMag === 0;
    this.reloadElapsed = 0;
    this.reloadDuration = this.isDryReload ? spec.dryReloadTime : spec.tacticalReloadTime;
    this.reloadStage = 0;
    this.inspectElapsed = 0;
    this.audio.playMechanicalClick('mag_out');
    return true;
  }

  public startInspect(): void {
    if (this.isReloading || this.adsWanted) return;
    this.inspectElapsed = 0.001;
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.fps.getState().pointerLocked) return;
    this.audio.unlock();
    if (e.button === 0) {
      this.triggerDown = true;
      this.inspectElapsed = 0;
    } else if (e.button === 2) {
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

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (e.code === 'KeyR') {
      this.startReload();
    } else if (e.code === 'KeyI') {
      this.startInspect();
    }
  }

  public update(dt: number): void {
    this.simTime += dt;
    const spec = WEAPONS[this.loadout.weaponId];
    const optic = OPTICS[this.loadout.optic];
    const fpsState = this.fps.getState();

    // Sprint-out penalty timer
    if (fpsState.isSprinting) {
      this.sprintOutTimer = spec.sprintOutTime;
    } else if (this.sprintOutTimer > 0) {
      this.sprintOutTimer = Math.max(0, this.sprintOutTimer - dt);
    }

    // ADS transition curve
    const canAds = !fpsState.isSprinting && !fpsState.isVaulting && !this.isReloading;
    const targetAds = canAds && this.adsWanted ? 1 : 0;
    const adsTime = Math.max(0.08, getEffectiveAdsTime(spec, this.loadout));
    const adsStep = dt / adsTime;
    if (this.adsAlpha < targetAds) {
      this.adsAlpha = Math.min(targetAds, this.adsAlpha + adsStep);
    } else if (this.adsAlpha > targetAds) {
      this.adsAlpha = Math.max(targetAds, this.adsAlpha - adsStep * 1.25);
    }

    // Smooth ease-in-out curve for visual optic presentation
    const easedAds = this.adsAlpha * this.adsAlpha * (3 - 2 * this.adsAlpha);
    this.fps.setAdsState(targetAds > 0.5, easedAds, optic.magnification);

    // Reload timer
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
        const needed = Math.max(0, targetCap - this.ammoInMag);
        const loaded = Math.min(needed, this.reserveAmmo);
        this.ammoInMag += loaded;
        this.reserveAmmo -= loaded;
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

    // Hipfire Cone-of-Fire calculation (tightens on crouch/prone, zeros on ADS)
    let stanceSpreadMult = 1.0;
    if (fpsState.stance === 'crouched') stanceSpreadMult = spec.crouchSpreadMult;
    else if (fpsState.stance === 'prone') stanceSpreadMult = spec.proneSpreadMult;

    const moveAdd = fpsState.isMoving
      ? spec.moveSpreadAddRad * Math.min(1, fpsState.speedHoriz / 4.2)
      : 0;
    const minSpread = spec.hipSpreadBaseRad * stanceSpreadMult + moveAdd;
    this.hipSpreadRad = Math.max(
      minSpread,
      this.hipSpreadRad - spec.hipSpreadDecayPerSec * dt,
    );
    const activeSpreadRad =
      easedAds >= 0.95 ? 0 : this.hipSpreadRad * (1 - easedAds * 0.96);

    // Scheduled frame-independent fire clock
    const canFire =
      !this.isReloading &&
      !fpsState.isVaulting &&
      this.sprintOutTimer <= 0 &&
      !(spec.fireMode === 'semi' && this.semiLocked);

    if (this.triggerDown && canFire && this.ammoInMag === 0) {
      this.audio.playMechanicalClick('dry_fire');
      this.semiLocked = true;
      this.startReload();
    }

    const shotsThisFrame = stepFireClock(
      this.fireClock,
      this.simTime,
      spec.rpm,
      this.triggerDown && canFire,
      this.ammoInMag,
    );

    if (shotsThisFrame > 0) {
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
    const kickDecay = Math.exp(-20 * dt);
    this.recoilKickZ *= kickDecay;
    this.recoilKickPitch *= kickDecay;

    this.viewmodel.update({
      dt,
      adsAlpha: easedAds,
      isSprinting: fpsState.isSprinting,
      isMoving: fpsState.isMoving,
      speedHoriz: fpsState.speedHoriz,
      recoilKickZ: this.recoilKickZ,
      recoilKickPitch: this.recoilKickPitch,
      swayX: 0,
      swayY: 0,
      reloadProgress: this.isReloading ? this.reloadElapsed / this.reloadDuration : 0,
      isDryReload: this.isDryReload,
      inspectProgress: this.inspectElapsed > 0 ? this.inspectElapsed / this.inspectDuration : 0,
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

    // 1. Audio + viewmodel bolt impulse
    this.audio.playGunshot(spec, barrel.suppressor);
    this.viewmodel.triggerShotImpulse(barrel.suppressor);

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

    // 3. Ballistic raycast(s) from exact camera optical center (zero allocation, zero parallax in ADS!)
    this.fps.getAimRayToRef(this.scratchAimOrigin, this.scratchAimDir);
    const muzzleWorld = this.viewmodel.muzzleSocket.getAbsolutePosition();
    const pelletCount = spec.pellets;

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

      const pick = this.scene.pickWithRay(
        this.scratchRay,
        (m) => m.isEnabled() && m.isPickable && m.metadata?.isViewmodel !== true,
      );

      this.scratchHitPoint.set(
        this.scratchAimOrigin.x + this.scratchDir.x * 80,
        this.scratchAimOrigin.y + this.scratchDir.y * 80,
        this.scratchAimOrigin.z + this.scratchDir.z * 80,
      );
      if (pick && pick.hit && pick.pickedMesh && pick.pickedPoint) {
        this.scratchHitPoint.copyFrom(pick.pickedPoint);
        const dist = pick.distance;
        const zone = pick.pickedMesh.metadata?.hitZone as HitZone | undefined;

        if (zone && this.hitHandler) {
          const dmg = computeBallisticDamage(spec, dist, zone, this.loadout, 1.0);
          const result = this.hitHandler.onBulletHit(
            pick.pickedMesh,
            zone,
            dmg,
            dist,
            pick.pickedPoint,
            this.scratchDir,
          );
          if (result) {
            const report: HitReport = {
              targetId: result.targetId,
              zone,
              damage: dmg,
              distance: Number(dist.toFixed(1)),
              killed: result.killed,
              point: pick.pickedPoint.clone(),
            };
            this.lastShotHit = report;
            this.audio.playHitmarker(zone === 'head', result.killed);
            this.onHitReport?.(report);
          }
        } else {
          const normal = pick.getNormal(true) ?? this.scratchDir.scale(-1);
          if (Vector3.Dot(normal, this.scratchDir) > 0) {
            normal.scaleInPlace(-1);
          }
          this.spawnBulletImpact(pick.pickedPoint, normal);
          this.onWorldSurfaceHit?.(pick.pickedMesh, pick.pickedPoint, normal, this.scratchDir, spec);
        }
      }

      // Brief tracer streak for unsuppressed rounds
      if (!barrel.suppressor && p === 0) {
        this.spawnTracer(muzzleWorld, this.scratchHitPoint);
      }
    }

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
    this.impactMesh.thinInstanceBufferUpdated('matrix');
  }

  private spawnTracer(from: Vector3, to: Vector3): void {
    const slot = this.tracers.find((t) => t.ttl <= 0) ?? this.tracers[0];
    const diff = to.subtract(from);
    const len = Math.min(40, diff.length());
    if (len < 1.2) return;
    const mid = from.add(diff.scale(0.5));
    slot.mesh.position.copyFrom(mid);
    slot.mesh.scaling.set(1, 1, Math.min(6.0, len * 0.45));
    slot.mesh.lookAt(to);
    slot.mesh.setEnabled(true);
    slot.ttl = 0.036;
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
    const optic = OPTICS[this.loadout.optic];
    const barrel = BARRELS[this.loadout.barrel];
    return {
      weaponId: this.loadout.weaponId,
      weaponName: spec.name,
      caliber: spec.caliber,
      opticName: optic.name,
      barrelName: barrel.name,
      gripName: this.loadout.grip.replace('_', ' ').toUpperCase(),
      ammoInMag: this.ammoInMag,
      magCapacity: spec.magSize,
      reserveAmmo: this.reserveAmmo,
      isReloading: this.isReloading,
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
    window.removeEventListener('contextmenu', this.onContextMenuBound);
    this.impactMesh.dispose();
    for (const t of this.tracers) {
      t.mesh.dispose();
    }
  }
}
