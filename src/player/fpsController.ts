import type { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Ray } from '@babylonjs/core/Culling/ray';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import {
  PhysicsCharacterController,
  CharacterSupportedState,
} from '@babylonjs/core/Physics/v2/characterController';
import { CollisionLayer, GRAVITY } from '../engine/physics';
import { formatKeyCodeLabel, type PlayerSettings } from './inputSettings';
import {
  computeAdsSensitivityRatio,
  computeAdsVerticalFovRad,
  horizontalFovDegToVerticalRad,
} from '../weapons/ballisticsMath';

export type Stance = 'standing' | 'crouched' | 'prone';

export interface VaultZone {
  id: string;
  /** Center of obstacle top edge in world space. */
  center: Vector3;
  /** Normal pointing from side A to side B across the obstacle. */
  normal: Vector3;
  /** Width along obstacle tangent (meters). */
  halfWidth: number;
  /** Thickness to clear across normal (meters). */
  depth: number;
  /** Top surface Y height in world space. */
  topY: number;
  /** Base floor Y height on either side. */
  floorY: number;
}

export interface RappelZone {
  id: string;
  /** Outward-facing normal of the exterior wall (points toward exterior approach). */
  outwardNormal: Vector3;
  /** Wall surface center X/Z and bottom/top Y bounds. */
  wallPoint: Vector3;
  halfWidth: number;
  minY: number;
  maxY: number;
  /** Optional window breach entry point along the facade. */
  breachEntry?: {
    center: Vector3;
    insideLanding: Vector3;
    halfWidth: number;
    halfHeight: number;
  };
}

export interface FpsControllerState {
  stance: Stance;
  leanDir: -1 | 0 | 1;
  leanAlpha: number;
  isSprinting: boolean;
  isSliding: boolean;
  isWalking: boolean;
  isMoving: boolean;
  speedHoriz: number;
  grounded: boolean;
  isVaulting: boolean;
  isRappelling: boolean;
  rappelInverted: boolean;
  rappelInvertAlpha: number;
  promptText: string | null;
  pointerLocked: boolean;
  footPosition: Vector3;
  eyePosition: Vector3;
  yawRad: number;
  pitchRad: number;
  crouchSpamPenalty: number;
}

const STANCE_SPECS: Record<Stance, { capsuleHeight: number; radius: number; eyeOffset: number }> = {
  standing: { capsuleHeight: 1.80, radius: 0.32, eyeOffset: 1.62 },
  crouched: { capsuleHeight: 1.22, radius: 0.32, eyeOffset: 1.05 },
  prone: { capsuleHeight: 0.56, radius: 0.27, eyeOffset: 0.35 },
};

const SPEED_TABLE = {
  1: { walk: 2.4, jog: 4.3, sprint: 6.4, crouch: 2.8, prone: 1.4, ads: 3.1, adsSprint: 4.5 },
  2: { walk: 2.6, jog: 4.6, sprint: 6.8, crouch: 3.0, prone: 1.5, ads: 3.3, adsSprint: 4.8 },
  3: { walk: 2.8, jog: 4.9, sprint: 7.2, crouch: 3.2, prone: 1.6, ads: 3.6, adsSprint: 5.1 },
} as const;

const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Y = new Vector3(0, 1, 0);
const AXIS_Z = new Vector3(0, 0, 1);
const DOWN_VEC = new Vector3(0, -1, 0);
const MAX_PITCH = (88 * Math.PI) / 180;
const LEAN_LATERAL_M = 0.34;
const LEAN_ROLL_RAD = (12 * Math.PI) / 180;
const JUMP_IMPULSE_Y = 5.55;
const COYOTE_TIME_SEC = 0.11;
const JUMP_BUFFER_SEC = 0.12;
const SLIDE_DURATION_SEC = 0.54;

export class FpsController {
  public readonly camera: FreeCamera;
  public readonly viewmodelCamera: FreeCamera;
  public readonly characterController: PhysicsCharacterController;

  public readonly scene: Scene;
  public readonly canvas: HTMLCanvasElement;
  private settings: PlayerSettings;
  private speedRating: 1 | 2 | 3 = 2;
  private externalSpeedMultiplier = 1.0;
  private sprintSuppressedSec = 0;

  private yawRad = 0;
  private pitchRad = 0;
  private stance: Stance = 'standing';
  private activeCapsuleStance: Stance = 'standing';
  private currentEyeHeight = STANCE_SPECS.standing.eyeOffset;
  private smoothedFootY = Number.NaN;
  private leanTarget: -1 | 0 | 1 = 0;
  private leanAlpha = 0;
  private currentRollRad = 0;
  private sprintFovAlpha = 0;
  private isSprintingNow = false;

  // Concurrent athletic movement channels (Jump + Coyote/Buffer + Tactical Slide!)
  private coyoteTimerSec = 0;
  private jumpBufferSec = 0;
  private slideRemainingSec = 0;
  private slideCooldownSec = 0;
  private readonly slideDir = new Vector3(0, 0, -1);

  private crouchTimestamps: number[] = [];
  private crouchTransitionDuration = 0.16;
  private crouchSpamPenalty = 0;

  private keys = new Set<string>();
  private physicalKeysDown = new Set<string>();
  private syntheticKeys = new Set<string>();
  private shiftModifierDown = false;
  private pointerLocked = false;
  private adsActive = false;
  private adsAlpha = 0;
  private adsMagnification = 1.0;
  private adsNoSights = false;

  private recoilPitchRad = 0;
  private recoilYawRad = 0;
  private shakePitchRad = 0;
  private shakeYawRad = 0;
  private shakeRollRad = 0;
  private landingDip = 0;
  private wasGrounded = true;
  private walkPhase = 0;
  private swayAccumX = 0;
  private swayAccumY = 0;
  private readonly swayOut = { x: 0, y: 0 };

  // Vault state
  private vaultZones: VaultZone[] = [];
  private isVaulting = false;
  private vaultElapsed = 0;
  private readonly vaultDuration = 0.52;
  private readonly vaultStart = new Vector3();
  private readonly vaultMid = new Vector3();
  private readonly vaultEnd = new Vector3();

  // Exterior rappel state
  private rappelZones: RappelZone[] = [];
  private activeRappel: RappelZone | null = null;
  private rappelInverted = false;
  private rappelInvertAlpha = 0;
  private rappelSwinging = false;
  private rappelSwingElapsed = 0;
  private readonly rappelSwingStart = new Vector3();
  private readonly rappelSwingEnd = new Vector3();
  private rappelRopeMesh: Mesh | null = null;
  private readonly rappelPos = new Vector3();

  private promptText: string | null = null;
  private lastPlayerPitchDeltaDeg = 0;
  private inputEnabled = true;
  private downedCamera = false;
  private downedAlpha = 0;
  private dragLookActive = false;
  private lastDragClientX = 0;
  private lastDragClientY = 0;
  private readonly lastSafeFootPos = new Vector3();

  // Pre-allocated zero-GC scratch vectors/quaternions
  private readonly tmpNetPos = new Vector3();
  private readonly tmpForward = new Vector3();
  private readonly tmpRight = new Vector3();
  private readonly tmpMove = new Vector3();
  private readonly tmpDesiredVel = new Vector3();
  private readonly tmpFoot = new Vector3();
  private readonly tmpEye = new Vector3();
  private readonly tmpLeanOffset = new Vector3();
  private readonly tmpRayOrigin = new Vector3();
  private readonly tmpRayDir = new Vector3();
  private readonly tmpRay = new Ray(Vector3.Zero(), Vector3.Forward(), 1);
  private readonly qYaw = new Quaternion();
  private readonly qPitch = new Quaternion();
  private readonly qRoll = new Quaternion();
  private readonly qFinal = new Quaternion();

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onMouseMoveBound: (e: MouseEvent) => void;
  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
  private readonly onBlurBound: () => void;
  private readonly onVisibilityChangeBound: () => void;
  private readonly onForceWillBeginBound: (e: Event) => void;
  private readonly onPointerLockChangeBound: () => void;

  public onFootstep?: (volume: number, position: Vector3) => void;
  public onVaultStart?: () => void;
  public onRappelStateChange?: (rappelling: boolean, inverted: boolean) => void;
  public onPointerLockChanged?: (locked: boolean) => void;

  constructor(
    scene: Scene,
    canvas: HTMLCanvasElement,
    spawnFootPos: Vector3,
    settings: PlayerSettings,
  ) {
    this.scene = scene;
    this.canvas = canvas;
    this.settings = settings;
    this.lastSafeFootPos.copyFrom(spawnFootPos);

    const initCenter = new Vector3(
      spawnFootPos.x,
      spawnFootPos.y + STANCE_SPECS.standing.capsuleHeight * 0.5,
      spawnFootPos.z,
    );

    this.characterController = new PhysicsCharacterController(
      initCenter,
      {
        capsuleHeight: STANCE_SPECS.standing.capsuleHeight,
        capsuleRadius: STANCE_SPECS.standing.radius,
      },
      scene,
    );
    this.characterController.maxSlopeCosine = Math.cos((50 * Math.PI) / 180);
    this.characterController.maxStepHeight = 0.36;
    this.characterController.maxCharacterSpeedForSolver = 12;
    this.applyCharacterCollisionMask();

    this.camera = new FreeCamera(
      'fps_world_camera',
      new Vector3(spawnFootPos.x, spawnFootPos.y + STANCE_SPECS.standing.eyeOffset, spawnFootPos.z),
      scene,
    );
    this.camera.minZ = 0.08;
    this.camera.maxZ = 140;
    this.camera.rotationQuaternion = Quaternion.Identity();

    this.viewmodelCamera = new FreeCamera('fps_viewmodel_camera', Vector3.Zero(), scene);
    this.viewmodelCamera.minZ = 0.006;
    this.viewmodelCamera.maxZ = 2.5;
    this.viewmodelCamera.fov = (56 * Math.PI) / 180;
    this.viewmodelCamera.rotationQuaternion = Quaternion.Identity();

    this.createRappelRopeMesh();

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onMouseDownBound = (e: MouseEvent) => {
      this.syncShiftFromPointerEvent(e);
      if (!this.inputEnabled || this.pointerLocked) return;
      const tgt = e.target as HTMLElement | null;
      if (tgt === this.canvas || tgt?.id === 'ui-lock-hint') {
        this.dragLookActive = true;
        this.lastDragClientX = e.clientX;
        this.lastDragClientY = e.clientY;
      }
    };
    this.onMouseUpBound = (e: MouseEvent) => {
      this.syncShiftFromPointerEvent(e);
      this.dragLookActive = false;
    };
    this.onBlurBound = () => {
      this.keys.clear();
      this.physicalKeysDown.clear();
      this.syntheticKeys.clear();
      this.shiftModifierDown = false;
      this.dragLookActive = false;
    };
    this.onVisibilityChangeBound = () => {
      if (document.hidden) {
        this.onBlurBound();
      }
    };
    this.onForceWillBeginBound = (e: Event) => {
      // Prevent macOS Safari Force Touch trackpad presses from swallowing gameplay clicks
      e.preventDefault();
    };
    this.onPointerLockChangeBound = this.handlePointerLockChange.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.canvas.addEventListener('webkitmouseforcewillbegin', this.onForceWillBeginBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);

    this.updateCameraTransform(0.016);
  }

  private createRappelRopeMesh(): void {
    const rope = MeshBuilder.CreateCylinder(
      'rappel_grapple_rope',
      { diameter: 0.025, height: 1.0, tessellation: 6 },
      this.scene,
    );
    const mat = new StandardMaterial('rappel_rope_mat', this.scene);
    mat.diffuseColor = new Color3(0.18, 0.16, 0.14);
    mat.specularColor = new Color3(0.08, 0.08, 0.08);
    rope.material = mat;
    rope.isPickable = false;
    rope.setEnabled(false);
    this.rappelRopeMesh = rope;
  }

  public setSettings(settings: PlayerSettings): void {
    this.settings = settings;
  }

  public setSpeedRating(rating: 1 | 2 | 3): void {
    this.speedRating = rating;
  }

  public setExternalSpeedMultiplier(mult: number): void {
    this.externalSpeedMultiplier = Math.max(0.25, Math.min(1.5, mult));
  }

  public setInputEnabled(enabled: boolean): void {
    const wasEnabled = this.inputEnabled;
    this.inputEnabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.syntheticKeys.clear();
      this.dragLookActive = false;
      // Note: physicalKeysDown and shiftModifierDown remain live via unconditional keyup/pointer
      // tracking so holding non-repeating Shift across respawn/menu close sprints immediately!
    } else if (!wasEnabled) {
      // Restore continuously held movement/sprint keys immediately upon respawn or menu close
      const kb = this.settings.keybinds;
      const carryCodes = [
        kb.moveForward,
        kb.moveBack,
        kb.moveLeft,
        kb.moveRight,
        kb.sprint,
        'ShiftLeft',
        'ShiftRight',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
      ];
      for (const c of carryCodes) {
        if (this.physicalKeysDown.has(c)) {
          this.keys.add(c);
        }
      }
    }
  }

  public isInputEnabled(): boolean {
    return this.inputEnabled;
  }

  /** Snaps camera and viewmodel transform immediately without stepping Havok PhysicsCharacterController with dt=0. */
  public syncCameraNow(): void {
    this.updateCameraTransform(1 / 60);
  }

  public setDownedCamera(downed: boolean): void {
    this.downedCamera = downed;
    if (!downed) {
      this.downedAlpha = 0;
    }
  }

  /**
   * Applies authoritative P2P Host reconciliation position correction onto the
   * Havok PhysicsCharacterController (snap for large divergence, smooth blend for jitter).
   */
  public applyNetworkCorrection(dx: number, dy: number, dz: number, snap: boolean): void {
    if (this.activeRappel || this.isVaulting) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) return;
    // ClientPredictionBuffer.reconcile() already applies smooth 0.35x damping for minor drift & 1.0x for snaps
    const cur = this.characterController.getPosition();
    this.tmpNetPos.set(cur.x + dx, cur.y + dy, cur.z + dz);
    this.characterController.setPosition(this.tmpNetPos);
    if (snap) {
      this.characterController.setVelocity(Vector3.Zero());
    }
    this.updateCameraTransform(0.016);
  }

  public setVaultZones(zones: VaultZone[]): void {
    this.vaultZones = zones;
  }

  public setRappelZones(zones: RappelZone[]): void {
    this.rappelZones = zones;
  }

  public setAdsState(active: boolean, alpha: number, magnification: number, isNoSights = false): void {
    this.adsActive = active;
    this.adsAlpha = alpha;
    this.adsMagnification = magnification;
    this.adsNoSights = isNoSights;
  }

  public setRecoilOffsetDeg(pitchDeg: number, yawDeg: number): void {
    this.recoilPitchRad = (pitchDeg * Math.PI) / 180;
    this.recoilYawRad = (yawDeg * Math.PI) / 180;
  }

  public setScreenShakeRad(pitchRad: number, yawRad: number, rollRad: number): void {
    this.shakePitchRad = pitchRad;
    this.shakeYawRad = yawRad;
    this.shakeRollRad = rollRad;
  }

  public consumePlayerPitchDeltaDeg(): number {
    const v = this.lastPlayerPitchDeltaDeg;
    this.lastPlayerPitchDeltaDeg = 0;
    return v;
  }

  public requestPointerLock(): void {
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      try {
        // Call standard requestPointerLock() without options for maximum Safari/macOS Tahoe compatibility
        const res = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Ignore transient browser lock gesture denials or ESC cooldown
          });
        }
      } catch {
        // Ignore
      }
    }
  }

  public teleportFoot(pos: Vector3, yawRad?: number, pitchRad?: number): void {
    this.activeRappel = null;
    this.rappelInverted = false;
    this.rappelInvertAlpha = 0;
    this.rappelSwinging = false;
    this.isVaulting = false;
    this.downedCamera = false;
    this.downedAlpha = 0;
    this.stance = 'standing';
    this.applyCapsuleStance('standing', false);
    this.currentEyeHeight = STANCE_SPECS.standing.eyeOffset;
    this.smoothedFootY = pos.y;
    this.leanTarget = 0;
    this.leanAlpha = 0;
    this.lastSafeFootPos.copyFrom(pos);
    this.characterController.setPosition(
      new Vector3(pos.x, pos.y + STANCE_SPECS.standing.capsuleHeight * 0.5, pos.z),
    );
    this.characterController.setVelocity(Vector3.Zero());
    if (yawRad !== undefined) this.yawRad = yawRad;
    if (pitchRad !== undefined) this.pitchRad = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitchRad));
    if (this.rappelRopeMesh) this.rappelRopeMesh.setEnabled(false);
    this.updateCameraTransform(0.016);
  }

  public suppressSprintForFire(durationSec = 0.28): void {
    this.sprintSuppressedSec = Math.max(this.sprintSuppressedSec, durationSec);
  }

  public consumeLookSway(): { x: number; y: number } {
    this.swayOut.x = this.swayAccumX;
    this.swayOut.y = this.swayAccumY;
    this.swayAccumX = 0;
    this.swayAccumY = 0;
    return this.swayOut;
  }

  /** Programmatic look delta (raw pixels) for testing and mouse input parity. */
  public applyRawLookDelta(dx: number, dy: number): void {
    const aspect = this.getViewportAspect();
    const hipVFov = horizontalFovDegToVerticalRad(this.settings.fovHorizontalDeg, aspect);
    const adsVFov = computeAdsVerticalFovRad(hipVFov, this.adsMagnification);
    const fovScale = computeAdsSensitivityRatio(hipVFov, adsVFov);
    const adsBlend = this.adsAlpha;
    const opticMult =
      this.adsMagnification >= 2.2
        ? this.settings.ads25xMultiplier
        : this.adsMagnification >= 1.35
          ? this.settings.ads15xMultiplier
          : this.settings.ads1xMultiplier;
    const effectiveSens =
      this.settings.hipSensitivity *
      (1 - adsBlend + adsBlend * fovScale * this.settings.adsSensitivityMultiplier * opticMult);

    const invertSign = this.rappelInverted ? -1 : 1;
    const ySign = this.settings.invertY ? -1 : 1;
    const dYaw = -dx * effectiveSens * invertSign;
    const dPitch = -dy * effectiveSens * invertSign * ySign;

    this.yawRad += dYaw;
    this.pitchRad = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitchRad + dPitch));
    this.lastPlayerPitchDeltaDeg += (dPitch * 180) / Math.PI;
    this.swayAccumX = Math.max(-0.022, Math.min(0.022, this.swayAccumX - dx * 0.00018));
    this.swayAccumY = Math.max(-0.016, Math.min(0.016, this.swayAccumY + dy * 0.00014));
  }

  public setLookAngles(yawRad: number, pitchRad: number): void {
    this.yawRad = yawRad;
    this.pitchRad = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitchRad));
    this.updateCameraTransform(0.016);
  }

  public setStance(next: Stance): boolean {
    if (this.activeRappel || this.isVaulting) return false;
    if (next === this.stance) return true;

    // Overhead clearance check when raising stance
    const currentH = STANCE_SPECS[this.stance].capsuleHeight;
    const targetH = STANCE_SPECS[next].capsuleHeight;
    if (targetH > currentH && !this.hasOverheadClearance(targetH)) {
      return false;
    }

    // Rear leg clearance check when going prone against a wall
    if (next === 'prone') {
      this.nudgeForProneLegClearance();
    }

    if (next === 'crouched' || this.stance === 'crouched') {
      const now = performance.now() * 0.001;
      this.crouchTimestamps = this.crouchTimestamps.filter((t) => now - t < 1.25);
      this.crouchTimestamps.push(now);
      const excess = Math.max(0, this.crouchTimestamps.length - 2);
      this.crouchSpamPenalty = Math.min(1, excess * 0.35);
      this.crouchTransitionDuration = 0.15 + this.crouchSpamPenalty * 0.30;
    }

    this.stance = next;
    this.applyCapsuleStance(next, true);
    return true;
  }

  public setLean(dir: -1 | 0 | 1): void {
    if (this.isVaulting) return;
    this.leanTarget = dir;
  }

  public tryVaultOrRappel(): boolean {
    if (this.isVaulting || this.rappelSwinging) return false;

    if (this.activeRappel) {
      // Check if aligned with breach window entry to swing inside
      const breach = this.activeRappel.breachEntry;
      if (breach) {
        const dx = Math.abs(this.rappelPos.x - breach.center.x);
        const dz = Math.abs(this.rappelPos.z - breach.center.z);
        const dy = Math.abs(this.rappelPos.y - breach.center.y);
        if (Math.hypot(dx, dz) <= breach.halfWidth + 0.8 && dy <= breach.halfHeight + 0.65) {
          this.rappelSwinging = true;
          this.rappelSwingElapsed = 0;
          this.rappelSwingStart.copyFrom(this.rappelPos);
          this.rappelSwingEnd.copyFrom(breach.insideLanding);
          this.rappelInverted = false;
          this.onVaultStart?.();
          return true;
        }
      }
      // Otherwise detach if near bottom or top of facade
      if (this.rappelPos.y <= this.activeRappel.minY + 0.85) {
        this.detachRappel(this.rappelPos.clone());
        return true;
      }
      if (this.rappelPos.y >= this.activeRappel.maxY - 0.65) {
        const roofLanding = new Vector3(
          this.rappelPos.x - this.activeRappel.outwardNormal.x * 1.15,
          this.activeRappel.maxY + 0.08,
          this.rappelPos.z - this.activeRappel.outwardNormal.z * 1.15,
        );
        this.detachRappel(roofLanding);
        return true;
      }
      return false;
    }

    // 1. Check contextual vault over nearby waist-high cover
    const vault = this.findNearestVaultZone();
    if (vault) {
      this.startVault(vault);
      return true;
    }

    // 2. Check exterior rappel zone attachment
    const rappel = this.findNearestRappelZone();
    if (rappel) {
      this.attachRappel(rappel);
      return true;
    }

    return false;
  }

  public toggleRappelInvert(): boolean {
    if (!this.activeRappel || this.rappelSwinging) return false;
    this.rappelInverted = !this.rappelInverted;
    this.onRappelStateChange?.(true, this.rappelInverted);
    return true;
  }

  public setSyntheticKey(code: string, pressed: boolean): void {
    const wasPressed = this.keys.has(code);
    const kb = this.settings.keybinds;
    if (pressed) {
      this.keys.add(code);
      this.syntheticKeys.add(code);
      if (!wasPressed && this.inputEnabled) {
        if (code === kb.leanLeft) {
          if (this.settings.toggleLean) {
            this.leanTarget = this.leanTarget === -1 ? 0 : -1;
          } else {
            this.leanTarget = -1;
          }
        } else if (code === kb.leanRight) {
          if (this.settings.toggleLean) {
            this.leanTarget = this.leanTarget === 1 ? 0 : 1;
          } else {
            this.leanTarget = 1;
          }
        } else if (code === kb.crouch || (code === 'ControlLeft' && this.isControlLeftFallbackAllowed())) {
          if (this.activeRappel) {
            this.toggleRappelInvert();
          } else if (this.tryStartSlide()) {
            // Initiated tactical sprint-slide
          } else if (this.settings.toggleCrouch) {
            this.setStance(this.stance === 'crouched' ? 'standing' : 'crouched');
          } else {
            this.setStance('crouched');
          }
        } else if (code === kb.prone) {
          if (this.settings.toggleProne) {
            this.setStance(this.stance === 'prone' ? 'standing' : 'prone');
          } else {
            this.setStance('prone');
          }
        } else if (code === kb.jump) {
          if (this.activeRappel || this.findNearestVaultZone() || this.findNearestRappelZone()) {
            this.tryVaultOrRappel();
          } else {
            this.requestJump();
          }
        }
      }
    } else {
      this.keys.delete(code);
      this.syntheticKeys.delete(code);
      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        this.shiftModifierDown = false;
      }
      if (!this.settings.toggleLean && (code === kb.leanLeft || code === kb.leanRight)) {
        const qDown = this.keys.has(kb.leanLeft);
        const eDown = this.keys.has(kb.leanRight);
        this.leanTarget = qDown ? -1 : eDown ? 1 : 0;
      }
      if (
        wasPressed &&
        !this.settings.toggleCrouch &&
        (code === kb.crouch || (code === 'ControlLeft' && this.isControlLeftFallbackAllowed()))
      ) {
        if (this.stance === 'crouched') this.setStance('standing');
      }
      if (wasPressed && !this.settings.toggleProne && code === kb.prone) {
        if (this.stance === 'prone') this.setStance('standing');
      }
    }
  }

  private handlePointerLockChange(): void {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (this.pointerLocked) {
      this.dragLookActive = false;
    }
    this.onPointerLockChanged?.(this.pointerLocked);
  }

  private syncShiftFromPointerEvent(e: MouseEvent): void {
    if (typeof e.shiftKey !== 'boolean') return;
    this.shiftModifierDown = e.shiftKey;
    if (!e.shiftKey && !this.syntheticKeys.has('ShiftLeft') && !this.syntheticKeys.has('ShiftRight')) {
      this.keys.delete('ShiftLeft');
      this.keys.delete('ShiftRight');
      this.physicalKeysDown.delete('ShiftLeft');
      this.physicalKeysDown.delete('ShiftRight');
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    this.syncShiftFromPointerEvent(e);
    if (!this.inputEnabled) return;
    if (this.pointerLocked) {
      // Raw unaccelerated mouse delta (never multiplied by dt)
      this.applyRawLookDelta(e.movementX, e.movementY);
      return;
    }
    // Unlocked fallback: dragging with a mouse button pressed rotates camera even if browser blocks Pointer Lock
    if (this.dragLookActive && e.buttons !== 0) {
      const dx = Number.isFinite(e.movementX) && e.movementX !== 0 ? e.movementX : e.clientX - this.lastDragClientX;
      const dy = Number.isFinite(e.movementY) && e.movementY !== 0 ? e.movementY : e.clientY - this.lastDragClientY;
      this.lastDragClientX = e.clientX;
      this.lastDragClientY = e.clientY;
      this.applyRawLookDelta(dx, dy);
    }
  }

  private isControlLeftFallbackAllowed(): boolean {
    const kb = this.settings.keybinds;
    for (const val of Object.values(kb)) {
      if (val === 'ControlLeft') return false;
    }
    return true;
  }

  private isArrowFallbackAllowed(arrowCode: string): boolean {
    const kb = this.settings.keybinds;
    for (const val of Object.values(kb)) {
      if (val === arrowCode) return false;
    }
    return true;
  }

  private isSprintBoundToShift(): boolean {
    const s = this.settings.keybinds.sprint;
    return s === 'ShiftLeft' || s === 'ShiftRight' || s === 'Shift';
  }

  private isSprintKeyHeld(): boolean {
    const sprintCode = this.settings.keybinds.sprint;
    if (this.keys.has(sprintCode)) return true;
    if (this.isSprintBoundToShift()) {
      return (
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.shiftModifierDown
      );
    }
    return false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code || (e.key === 'Shift' ? 'ShiftLeft' : '');
    const isShiftKey = code === 'ShiftLeft' || code === 'ShiftRight' || e.key === 'Shift';
    if (code) {
      this.physicalKeysDown.add(code);
    }
    if (isShiftKey) {
      this.shiftModifierDown = true;
    } else if (typeof e.shiftKey === 'boolean') {
      this.shiftModifierDown = e.shiftKey;
      if (!e.shiftKey && !this.syntheticKeys.has('ShiftLeft') && !this.syntheticKeys.has('ShiftRight')) {
        this.keys.delete('ShiftLeft');
        this.keys.delete('ShiftRight');
        this.physicalKeysDown.delete('ShiftLeft');
        this.physicalKeysDown.delete('ShiftRight');
      }
    }
    if (!this.inputEnabled) return;
    const kb = this.settings.keybinds;
    // Register held key BEFORE e.repeat check so holding W/A/S/D/Shift across transitions moves immediately
    if (code) {
      this.keys.add(code);
    }
    if (code === 'Space' || code === kb.jump || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
      e.preventDefault();
    }
    if (e.repeat) return;

    if (code === kb.leanLeft) {
      if (this.settings.toggleLean) {
        this.leanTarget = this.leanTarget === -1 ? 0 : -1;
      } else {
        this.leanTarget = -1;
      }
    } else if (code === kb.leanRight) {
      if (this.settings.toggleLean) {
        this.leanTarget = this.leanTarget === 1 ? 0 : 1;
      } else {
        this.leanTarget = 1;
      }
    } else if (code === kb.crouch || (code === 'ControlLeft' && this.isControlLeftFallbackAllowed())) {
      if (this.activeRappel) {
        this.toggleRappelInvert();
      } else if (this.tryStartSlide()) {
        // Initiated tactical sprint-slide
      } else if (this.settings.toggleCrouch) {
        this.setStance(this.stance === 'crouched' ? 'standing' : 'crouched');
      } else {
        this.setStance('crouched');
      }
    } else if (code === kb.prone) {
      if (this.settings.toggleProne) {
        this.setStance(this.stance === 'prone' ? 'standing' : 'prone');
      } else {
        this.setStance('prone');
      }
    } else if (code === kb.jump) {
      if (this.activeRappel || this.findNearestVaultZone() || this.findNearestRappelZone()) {
        this.tryVaultOrRappel();
      } else {
        this.requestJump();
      }
    }
  }

  public tryStartSlide(): boolean {
    if (this.activeRappel || this.isVaulting || this.slideRemainingSec > 0 || this.slideCooldownSec > 0) {
      return false;
    }
    if (!this.wasGrounded || this.stance !== 'standing') return false;
    const vel = this.characterController.getVelocity();
    const speedHoriz = Math.hypot(vel.x, vel.z);
    if (!this.isSprintKeyHeld() || speedHoriz < 4.4) return false;
    this.slideDir.set(vel.x / speedHoriz, 0, vel.z / speedHoriz);
    this.slideRemainingSec = SLIDE_DURATION_SEC;
    this.slideCooldownSec = 0.85;
    this.applyCapsuleStance('crouched', true);
    return true;
  }

  public requestJump(): void {
    if (this.slideRemainingSec > 0) {
      this.slideRemainingSec = 0;
    }
    if (this.stance !== 'standing') {
      this.setStance('standing');
    }
    this.jumpBufferSec = JUMP_BUFFER_SEC;
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = e.code || (e.key === 'Shift' ? 'ShiftLeft' : '');
    const kb = this.settings.keybinds;
    if (code) {
      this.keys.delete(code);
      this.physicalKeysDown.delete(code);
    }
    const isShiftKey = code === 'ShiftLeft' || code === 'ShiftRight' || e.key === 'Shift';
    if (isShiftKey) {
      this.shiftModifierDown = Boolean(e.shiftKey);
      if (!e.shiftKey && !this.syntheticKeys.has('ShiftLeft') && !this.syntheticKeys.has('ShiftRight')) {
        this.keys.delete('ShiftLeft');
        this.keys.delete('ShiftRight');
        this.physicalKeysDown.delete('ShiftLeft');
        this.physicalKeysDown.delete('ShiftRight');
      }
    } else if (typeof e.shiftKey === 'boolean') {
      this.shiftModifierDown = e.shiftKey;
      if (!e.shiftKey && !this.syntheticKeys.has('ShiftLeft') && !this.syntheticKeys.has('ShiftRight')) {
        this.keys.delete('ShiftLeft');
        this.keys.delete('ShiftRight');
        this.physicalKeysDown.delete('ShiftLeft');
        this.physicalKeysDown.delete('ShiftRight');
      }
    }

    if (!this.settings.toggleLean && (code === kb.leanLeft || code === kb.leanRight)) {
      const qDown = this.keys.has(kb.leanLeft);
      const eDown = this.keys.has(kb.leanRight);
      this.leanTarget = qDown ? -1 : eDown ? 1 : 0;
    }
    if (
      !this.settings.toggleCrouch &&
      (code === kb.crouch || (code === 'ControlLeft' && this.isControlLeftFallbackAllowed()))
    ) {
      if (this.stance === 'crouched') this.setStance('standing');
    }
    if (!this.settings.toggleProne && code === kb.prone) {
      if (this.stance === 'prone') this.setStance('standing');
    }
  }

  private applyCharacterCollisionMask(): void {
    const shape = this.characterController.shape;
    shape.filterMembershipMask = CollisionLayer.PLAYER_BODY;
    shape.filterCollideMask =
      CollisionLayer.WORLD_STATIC |
      CollisionLayer.SOFT_WALL |
      CollisionLayer.BARRICADE |
      CollisionLayer.GLASS;
  }

  private applyCapsuleStance(next: Stance, preserveFoot: boolean): void {
    if (next === this.activeCapsuleStance && preserveFoot) return;
    const spec = STANCE_SPECS[next];
    this.characterController.setShapeOptions(
      { capsuleHeight: spec.capsuleHeight, capsuleRadius: spec.radius },
      preserveFoot,
    );
    this.applyCharacterCollisionMask();
    this.activeCapsuleStance = next;
  }

  private getFootPositionToRef(out: Vector3): Vector3 {
    if (this.activeRappel) {
      return out.copyFrom(this.rappelPos);
    }
    const center = this.characterController.getPosition();
    const halfH = STANCE_SPECS[this.activeCapsuleStance].capsuleHeight * 0.5;
    out.set(center.x, center.y - halfH, center.z);
    return out;
  }

  private hasOverheadClearance(targetHeight: number): boolean {
    const foot = this.getFootPositionToRef(this.tmpFoot);
    const currentH = STANCE_SPECS[this.activeCapsuleStance].capsuleHeight;
    const needed = targetHeight - currentH + 0.08;
    if (needed <= 0) return true;

    this.tmpRayOrigin.set(foot.x, foot.y + currentH - 0.05, foot.z);
    this.tmpRayDir.set(0, 1, 0);
    this.tmpRay.origin.copyFrom(this.tmpRayOrigin);
    this.tmpRay.direction.copyFrom(this.tmpRayDir);
    this.tmpRay.length = needed;

    const hit = this.scene.pickWithRay(
      this.tmpRay,
      (m) => m.isEnabled() && m.checkCollisions && m.metadata?.isWorldCollider !== false,
    );
    return !(hit && hit.hit);
  }

  private nudgeForProneLegClearance(): void {
    // Cast backwards along body axis so prone legs (0.85m behind hips) never clip walls
    const foot = this.getFootPositionToRef(this.tmpFoot);
    const backX = Math.sin(this.yawRad);
    const backZ = Math.cos(this.yawRad);
    this.tmpRay.origin.set(foot.x, foot.y + 0.25, foot.z);
    this.tmpRay.direction.set(backX, 0, backZ);
    this.tmpRay.length = 0.88;

    const hit = this.scene.pickWithRay(
      this.tmpRay,
      (m) => m.isEnabled() && m.checkCollisions && m.metadata?.isWorldCollider !== false,
    );
    if (hit && hit.hit && hit.distance < 0.85) {
      const push = 0.85 - hit.distance;
      const center = this.characterController.getPosition();
      this.characterController.setPosition(
        new Vector3(center.x - backX * push, center.y, center.z - backZ * push),
      );
    }
  }

  private findNearestVaultZone(): VaultZone | null {
    const foot = this.getFootPositionToRef(this.tmpFoot);
    this.computeHorizontalBasis();

    for (let i = 0; i < this.vaultZones.length; i++) {
      const z = this.vaultZones[i];
      const dx = foot.x - z.center.x;
      const dz = foot.z - z.center.z;
      const distAlongNormal = dx * z.normal.x + dz * z.normal.z;
      // Tangent orthogonal to normal on XZ plane
      const tx = -z.normal.z;
      const tz = z.normal.x;
      const distAlongTangent = Math.abs(dx * tx + dz * tz);
      const heightDiff = z.topY - foot.y;

      if (
        Math.abs(distAlongNormal) <= z.depth * 0.5 + 1.15 &&
        distAlongTangent <= z.halfWidth &&
        heightDiff >= 0.45 &&
        heightDiff <= 1.35
      ) {
        // Player should be generally facing the obstacle
        const toObstacleDot =
          this.tmpForward.x * (-Math.sign(distAlongNormal || 1) * z.normal.x) +
          this.tmpForward.z * (-Math.sign(distAlongNormal || 1) * z.normal.z);
        if (toObstacleDot > 0.35) {
          return z;
        }
      }
    }
    return null;
  }

  private startVault(zone: VaultZone): void {
    const foot = this.getFootPositionToRef(this.tmpFoot);
    const dx = foot.x - zone.center.x;
    const dz = foot.z - zone.center.z;
    const sideSign = dx * zone.normal.x + dz * zone.normal.z >= 0 ? 1 : -1;
    const tx = -zone.normal.z;
    const tz = zone.normal.x;
    const alongT = Math.max(-zone.halfWidth + 0.35, Math.min(zone.halfWidth - 0.35, dx * tx + dz * tz));

    const landingDist = zone.depth * 0.5 + 0.65;
    this.vaultStart.copyFrom(foot);
    this.vaultMid.set(
      zone.center.x + tx * alongT,
      zone.topY + 0.16,
      zone.center.z + tz * alongT,
    );
    this.vaultEnd.set(
      zone.center.x + tx * alongT - sideSign * zone.normal.x * landingDist,
      zone.floorY,
      zone.center.z + tz * alongT - sideSign * zone.normal.z * landingDist,
    );

    this.stance = 'standing';
    this.applyCapsuleStance('standing', true);
    this.leanTarget = 0;
    this.isVaulting = true;
    this.vaultElapsed = 0;
    this.onVaultStart?.();
  }

  private findNearestRappelZone(): RappelZone | null {
    const foot = this.getFootPositionToRef(this.tmpFoot);
    for (let i = 0; i < this.rappelZones.length; i++) {
      const r = this.rappelZones[i];
      const dx = foot.x - r.wallPoint.x;
      const dz = foot.z - r.wallPoint.z;
      const distOut = dx * r.outwardNormal.x + dz * r.outwardNormal.z;
      const tx = -r.outwardNormal.z;
      const tz = r.outwardNormal.x;
      const along = Math.abs(dx * tx + dz * tz);
      if (
        distOut >= 0.2 &&
        distOut <= 2.3 &&
        along <= r.halfWidth &&
        foot.y >= r.minY - 0.5 &&
        foot.y <= r.maxY + 0.5
      ) {
        return r;
      }
    }
    return null;
  }

  private attachRappel(zone: RappelZone): void {
    const foot = this.getFootPositionToRef(this.tmpFoot);
    const tx = -zone.outwardNormal.z;
    const tz = zone.outwardNormal.x;
    const dx = foot.x - zone.wallPoint.x;
    const dz = foot.z - zone.wallPoint.z;
    const along = Math.max(-zone.halfWidth + 0.4, Math.min(zone.halfWidth - 0.4, dx * tx + dz * tz));

    this.activeRappel = zone;
    this.rappelInverted = false;
    this.rappelSwinging = false;
    this.stance = 'standing';
    this.leanTarget = 0;
    this.rappelPos.set(
      zone.wallPoint.x + tx * along + zone.outwardNormal.x * 0.55,
      Math.max(zone.minY + 0.1, Math.min(zone.maxY - 0.5, foot.y + 0.4)),
      zone.wallPoint.z + tz * along + zone.outwardNormal.z * 0.55,
    );
    this.onRappelStateChange?.(true, false);
  }

  private detachRappel(footPos: Vector3): void {
    this.activeRappel = null;
    this.rappelInverted = false;
    this.rappelSwinging = false;
    if (this.rappelRopeMesh) this.rappelRopeMesh.setEnabled(false);
    this.characterController.setPosition(
      new Vector3(footPos.x, footPos.y + STANCE_SPECS.standing.capsuleHeight * 0.5, footPos.z),
    );
    this.characterController.setVelocity(Vector3.Zero());
    this.onRappelStateChange?.(false, false);
  }

  private computeHorizontalBasis(): void {
    const sinY = Math.sin(this.yawRad);
    const cosY = Math.cos(this.yawRad);
    this.tmpForward.set(-sinY, 0, -cosY);
    this.tmpRight.set(cosY, 0, -sinY);
  }

  public getViewportAspect(): number {
    // Pure JS engine dimensions (ZERO DOM layout reflows inside 60Hz fixedUpdate!)
    const engine = this.scene.getEngine();
    const w = engine.getRenderWidth() || 1920;
    const h = engine.getRenderHeight() || 1080;
    return w / Math.max(1, h);
  }

  public fixedUpdate(dt: number): void {
    // CRITICAL: Never pass dt <= 0 into Havok PhysicsCharacterController.integrate(dt),
    // which computes `invDeltaTime = 1 / dt = Infinity` and poisons `_lastDisplacement` with `0 * Infinity = NaN`!
    if (!Number.isFinite(dt) || dt <= 1e-5) {
      this.updateCameraTransform(1 / 60);
      return;
    }

    // 1. Handle vault parabolic arc
    if (this.isVaulting) {
      this.vaultElapsed += dt;
      const t = Math.min(1, this.vaultElapsed / this.vaultDuration);
      // Quadratic Bezier through vaultStart -> vaultMid -> vaultEnd
      const u = 1 - t;
      const fx = u * u * this.vaultStart.x + 2 * u * t * this.vaultMid.x + t * t * this.vaultEnd.x;
      const fy = u * u * this.vaultStart.y + 2 * u * t * this.vaultMid.y + t * t * this.vaultEnd.y;
      const fz = u * u * this.vaultStart.z + 2 * u * t * this.vaultMid.z + t * t * this.vaultEnd.z;
      const halfH = STANCE_SPECS.standing.capsuleHeight * 0.5;
      this.characterController.setPosition(new Vector3(fx, fy + halfH, fz));
      this.characterController.setVelocity(Vector3.Zero());
      this.lastSafeFootPos.set(fx, fy, fz);
      if (t >= 1) {
        this.isVaulting = false;
      }
      this.promptText = null;
      this.updateCameraTransform(dt);
      return;
    }

    // 2. Handle exterior wall rappelling
    if (this.activeRappel) {
      this.updateRappel(dt);
      this.updateCameraTransform(dt);
      return;
    }

    // 3. Normal Havok PhysicsCharacterController ground & air movement
    this.computeHorizontalBasis();
    const kb = this.settings.keybinds;
    const fwdDown =
      this.keys.has(kb.moveForward) ||
      (this.keys.has('ArrowUp') && this.isArrowFallbackAllowed('ArrowUp'));
    const backDown =
      this.keys.has(kb.moveBack) ||
      (this.keys.has('ArrowDown') && this.isArrowFallbackAllowed('ArrowDown'));
    const rightDown =
      this.keys.has(kb.moveRight) ||
      (this.keys.has('ArrowRight') && this.isArrowFallbackAllowed('ArrowRight'));
    const leftDown =
      this.keys.has(kb.moveLeft) ||
      (this.keys.has('ArrowLeft') && this.isArrowFallbackAllowed('ArrowLeft'));
    const moveFwd = (fwdDown ? 1 : 0) - (backDown ? 1 : 0);
    const moveRight = (rightDown ? 1 : 0) - (leftDown ? 1 : 0);

    this.tmpMove.set(
      this.tmpForward.x * moveFwd + this.tmpRight.x * moveRight,
      0,
      this.tmpForward.z * moveFwd + this.tmpRight.z * moveRight,
    );
    const lenSq = this.tmpMove.lengthSquared();
    const isMoving = lenSq > 1e-4;
    if (isMoving) {
      this.tmpMove.scaleInPlace(1 / Math.sqrt(lenSq));
    }

    if (this.sprintSuppressedSec > 0) {
      this.sprintSuppressedSec = Math.max(0, this.sprintSuppressedSec - dt);
    }
    if (this.slideCooldownSec > 0) {
      this.slideCooldownSec = Math.max(0, this.slideCooldownSec - dt);
    }

    const speeds = SPEED_TABLE[this.speedRating];
    const sprintHeld = this.isSprintKeyHeld();
    const crouchHeld =
      this.keys.has(kb.crouch) ||
      (this.keys.has('ControlLeft') && this.isControlLeftFallbackAllowed());
    const allowAutoStand =
      this.stance === 'prone'
        ? this.settings.toggleProne || !this.keys.has(kb.prone)
        : this.settings.toggleCrouch || !crouchHeld;
    if (sprintHeld && isMoving && this.slideRemainingSec <= 0 && this.stance !== 'standing' && allowAutoStand) {
      // Universal AAA FPS ergonomics: sprinting while crouched or prone stands you up automatically when clear overhead
      this.setStance('standing');
    }

    // Full concurrent omnidirectional sprint: works while leaning, ADSing, and firing!
    const wantsSprint =
      this.sprintSuppressedSec <= 0 &&
      sprintHeld &&
      isMoving &&
      this.stance === 'standing';
    this.isSprintingNow = wantsSprint && this.slideRemainingSec <= 0;
    const wantsWalk = this.keys.has('AltLeft') && !wantsSprint;

    const support = this.characterController.checkSupport(dt, DOWN_VEC);
    const grounded = support.supportedState === CharacterSupportedState.SUPPORTED;

    if (grounded) {
      this.coyoteTimerSec = COYOTE_TIME_SEC;
    } else {
      this.coyoteTimerSec = Math.max(0, this.coyoteTimerSec - dt);
    }
    if (this.jumpBufferSec > 0) {
      this.jumpBufferSec = Math.max(0, this.jumpBufferSec - dt);
    }

    if (grounded && !this.wasGrounded) {
      const vyPrev = this.characterController.getVelocity().y;
      if (vyPrev < -2.2) {
        this.landingDip = Math.min(0.14, -vyPrev * 0.02);
      }
    }
    this.wasGrounded = grounded;

    let targetVx = 0;
    let targetVz = 0;
    if (this.slideRemainingSec > 0) {
      this.slideRemainingSec = Math.max(0, this.slideRemainingSec - dt);
      const slideT = this.slideRemainingSec / SLIDE_DURATION_SEC;
      const slideSpeed = (3.4 + slideT * 4.5) * this.externalSpeedMultiplier;
      targetVx = this.slideDir.x * slideSpeed;
      targetVz = this.slideDir.z * slideSpeed;
      if (this.slideRemainingSec === 0) {
        if (this.stance === 'standing' && this.hasOverheadClearance(STANCE_SPECS.standing.capsuleHeight)) {
          this.applyCapsuleStance('standing', true);
        } else {
          this.stance = 'crouched';
        }
      }
    } else {
      let maxSpeed: number;
      if (this.stance === 'prone') {
        maxSpeed = speeds.prone;
      } else if (this.stance === 'crouched') {
        maxSpeed = this.adsActive ? speeds.crouch * 0.88 : speeds.crouch;
      } else if (wantsSprint && this.adsActive) {
        maxSpeed = speeds.adsSprint;
      } else if (wantsSprint) {
        maxSpeed = speeds.sprint;
      } else if (this.adsActive) {
        maxSpeed = speeds.ads;
      } else if (wantsWalk) {
        maxSpeed = speeds.walk;
      } else {
        maxSpeed = speeds.jog;
      }
      maxSpeed *= this.externalSpeedMultiplier;
      targetVx = isMoving ? this.tmpMove.x * maxSpeed : 0;
      targetVz = isMoving ? this.tmpMove.z * maxSpeed : 0;
    }

    const currentVel = this.characterController.getVelocity();
    const safeVelX = Number.isFinite(currentVel.x) ? currentVel.x : 0;
    const safeVelY = Number.isFinite(currentVel.y) ? currentVel.y : 0;
    const safeVelZ = Number.isFinite(currentVel.z) ? currentVel.z : 0;
    const accel = this.slideRemainingSec > 0 ? 12.0 : grounded ? 20.0 : 5.5;
    const blend = Math.min(1, accel * dt);

    let vy = safeVelY;
    if (this.jumpBufferSec > 0 && this.coyoteTimerSec > 0) {
      vy = JUMP_IMPULSE_Y;
      this.jumpBufferSec = 0;
      this.coyoteTimerSec = 0;
      this.slideRemainingSec = 0;
      if (this.activeCapsuleStance !== 'standing' && this.hasOverheadClearance(STANCE_SPECS.standing.capsuleHeight)) {
        this.applyCapsuleStance('standing', true);
      }
    } else if (grounded) {
      vy = Math.max(-0.5, vy);
    } else {
      vy = Math.max(-24.0, vy + GRAVITY.y * dt);
    }

    this.tmpDesiredVel.set(
      safeVelX + (targetVx - safeVelX) * blend,
      vy,
      safeVelZ + (targetVz - safeVelZ) * blend,
    );

    this.characterController.setVelocity(this.tmpDesiredVel);
    this.characterController.integrate(dt, support, GRAVITY);

    // Self-heal if Havok solver ever emits a non-finite coordinate
    const postPos = this.characterController.getPosition();
    const halfH = STANCE_SPECS[this.activeCapsuleStance].capsuleHeight * 0.5;
    if (!Number.isFinite(postPos.x) || !Number.isFinite(postPos.y) || !Number.isFinite(postPos.z)) {
      this.characterController.setPosition(
        new Vector3(this.lastSafeFootPos.x, this.lastSafeFootPos.y + halfH, this.lastSafeFootPos.z),
      );
      this.characterController.setVelocity(Vector3.Zero());
    } else {
      this.lastSafeFootPos.set(postPos.x, postPos.y - halfH, postPos.z);
    }

    // Footstep cadence
    const horizSpeed = Math.hypot(this.tmpDesiredVel.x, this.tmpDesiredVel.z);
    if (grounded && horizSpeed > 0.65) {
      const prevSin = Math.sin(this.walkPhase);
      this.walkPhase += dt * (2.6 + horizSpeed * 1.45);
      const currSin = Math.sin(this.walkPhase);
      if (prevSin >= 0 && currSin < 0) {
        const vol =
          this.stance === 'prone'
            ? 0.22
            : this.stance === 'crouched' || wantsWalk
              ? 0.34
              : wantsSprint
                ? 0.95
                : 0.62;
        this.onFootstep?.(vol, this.getFootPositionToRef(this.tmpFoot));
      }
    }

    // Contextual prompt check
    const vault = this.findNearestVaultZone();
    if (vault) {
      this.promptText = '[SPACE] VAULT';
    } else {
      const rappel = this.findNearestRappelZone();
      this.promptText = rappel ? '[SPACE] RAPPEL' : null;
    }

    this.updateCameraTransform(dt);
  }

  private updateRappel(dt: number): void {
    const zone = this.activeRappel!;
    if (this.rappelSwinging) {
      this.rappelSwingElapsed += dt;
      const t = Math.min(1, this.rappelSwingElapsed / 0.45);
      Vector3.LerpToRef(this.rappelSwingStart, this.rappelSwingEnd, t, this.rappelPos);
      this.rappelPos.y += Math.sin(t * Math.PI) * 0.25;
      if (t >= 1) {
        this.detachRappel(this.rappelSwingEnd.clone());
      }
      this.promptText = 'BREACH ENTRY...';
      return;
    }

    const tx = -zone.outwardNormal.z;
    const tz = zone.outwardNormal.x;
    const kb = this.settings.keybinds;
    const moveUp = (this.keys.has(kb.moveForward) ? 1 : 0) - (this.keys.has(kb.moveBack) ? 1 : 0);
    const moveSide = (this.keys.has(kb.moveRight) ? 1 : 0) - (this.keys.has(kb.moveLeft) ? 1 : 0);
    const climbSign = this.rappelInverted ? -1 : 1;
    const climbSpeed = this.isSprintKeyHeld() ? 4.4 : 2.8;

    this.rappelPos.y = Math.max(
      zone.minY,
      Math.min(zone.maxY, this.rappelPos.y + moveUp * climbSign * climbSpeed * dt),
    );

    const dx = this.rappelPos.x - zone.wallPoint.x;
    const dz = this.rappelPos.z - zone.wallPoint.z;
    const currAlong = dx * tx + dz * tz;
    const nextAlong = Math.max(
      -zone.halfWidth + 0.4,
      Math.min(zone.halfWidth - 0.4, currAlong + moveSide * climbSign * 2.2 * dt),
    );
    this.rappelPos.x = zone.wallPoint.x + tx * nextAlong + zone.outwardNormal.x * 0.55;
    this.rappelPos.z = zone.wallPoint.z + tz * nextAlong + zone.outwardNormal.z * 0.55;

    // Keep Havok controller synced to rappel position
    this.characterController.setPosition(
      new Vector3(this.rappelPos.x, this.rappelPos.y + 0.9, this.rappelPos.z),
    );
    this.characterController.setVelocity(Vector3.Zero());

    // Position visible grapple rope offset to the upper-left side so center breach sightline stays clear
    if (this.rappelRopeMesh) {
      const anchorY = zone.maxY + 1.2;
      const harnessY = this.rappelPos.y + 1.55;
      const ropeLen = Math.max(0.2, anchorY - harnessY);
      this.rappelRopeMesh.setEnabled(true);
      this.rappelRopeMesh.scaling.set(1, ropeLen, 1);
      this.rappelRopeMesh.position.set(
        this.rappelPos.x - zone.outwardNormal.x * 0.25 - tx * 0.36,
        harnessY + ropeLen * 0.5,
        this.rappelPos.z - zone.outwardNormal.z * 0.25 - tz * 0.36,
      );
    }

    const invertLbl = formatKeyCodeLabel(this.settings.keybinds.crouch);
    const breach = zone.breachEntry;
    if (
      breach &&
      Math.hypot(this.rappelPos.x - breach.center.x, this.rappelPos.z - breach.center.z) <=
        breach.halfWidth + 0.8 &&
      Math.abs(this.rappelPos.y - breach.center.y) <= breach.halfHeight + 0.65
    ) {
      this.promptText = `[SPACE] BREACH SWING IN | [${invertLbl}] INVERT`;
    } else if (this.rappelPos.y <= zone.minY + 0.85) {
      this.promptText = `[SPACE] DETACH | [${invertLbl}] INVERT RAPPEL`;
    } else if (this.rappelPos.y >= zone.maxY - 0.65) {
      this.promptText = `[SPACE] EXIT ONTO ROOF | [${invertLbl}] INVERT`;
    } else {
      this.promptText = this.rappelInverted
        ? `RAPPEL INVERTED | [${invertLbl}] UPRIGHT`
        : `RAPPELLING | [${invertLbl}] INVERT`;
    }
  }

  private updateCameraTransform(dt: number): void {
    const downedTarget = this.downedCamera ? 1 : 0;
    this.downedAlpha += (downedTarget - this.downedAlpha) * Math.min(1, 7.5 * dt);
    if (!this.downedCamera && this.downedAlpha < 0.002) {
      this.downedAlpha = 0;
    }

    const standEye = this.slideRemainingSec > 0 ? 0.86 : STANCE_SPECS[this.stance].eyeOffset;
    const targetEye = standEye + (0.42 - standEye) * this.downedAlpha;
    const stanceRate = 1 / Math.max(0.08, this.crouchTransitionDuration);
    this.currentEyeHeight += (targetEye - this.currentEyeHeight) * (1 - Math.exp(-stanceRate * 3.1 * dt));

    // Smooth landing dip decay
    this.landingDip *= Math.exp(-13.5 * dt);

    // Snappy frame-rate-independent exponential lean transition — works concurrently with sprint, slide, jump, ADS, and firing!
    const leanBlend = 1 - Math.exp(-19.5 * dt);
    this.leanAlpha += (this.leanTarget - this.leanAlpha) * leanBlend;
    if (Math.abs(this.leanAlpha) < 0.002 && this.leanTarget === 0) {
      this.leanAlpha = 0;
    }

    this.computeHorizontalBasis();
    const foot = this.getFootPositionToRef(this.tmpFoot);

    // Smooth small stair step-ups (<= 0.45m) so climbing staircases feels silky instead of snapping vertically
    if (!Number.isFinite(this.smoothedFootY) || Math.abs(foot.y - this.smoothedFootY) > 0.55) {
      this.smoothedFootY = foot.y;
    } else {
      this.smoothedFootY += (foot.y - this.smoothedFootY) * (1 - Math.exp(-22 * dt));
    }

    // Clamp lateral lean distance if a wall is directly beside the player's shoulder
    let effectiveLeanDist = this.leanAlpha * LEAN_LATERAL_M;
    if (Math.abs(effectiveLeanDist) > 0.01) {
      const sign = Math.sign(effectiveLeanDist);
      this.tmpRay.origin.set(foot.x, this.smoothedFootY + this.currentEyeHeight, foot.z);
      this.tmpRay.direction.set(this.tmpRight.x * sign, 0, this.tmpRight.z * sign);
      this.tmpRay.length = Math.abs(effectiveLeanDist) + 0.22;
      const hit = this.scene.pickWithRay(
        this.tmpRay,
        (m) => m.isEnabled() && m.checkCollisions && m.metadata?.isWorldCollider !== false,
      );
      if (hit && hit.hit) {
        const safeDist = Math.max(0, hit.distance - 0.22);
        effectiveLeanDist = sign * Math.min(Math.abs(effectiveLeanDist), safeDist);
      }
    }

    this.tmpLeanOffset.set(
      this.tmpRight.x * effectiveLeanDist,
      -Math.abs(effectiveLeanDist) * 0.14 - this.landingDip,
      this.tmpRight.z * effectiveLeanDist,
    );

    const invertTarget = this.rappelInverted ? 1 : 0;
    this.rappelInvertAlpha += (invertTarget - this.rappelInvertAlpha) * Math.min(1, 8 * dt);
    const invertHangDropY = this.activeRappel ? -0.58 * this.rappelInvertAlpha : 0;

    this.tmpEye.set(
      foot.x + this.tmpLeanOffset.x,
      this.smoothedFootY + this.currentEyeHeight + this.tmpLeanOffset.y + invertHangDropY,
      foot.z + this.tmpLeanOffset.z,
    );
    this.camera.position.copyFrom(this.tmpEye);

    // Subtle kinetic +4.5 deg FOV surge while sprinting hipfire (0 during ADS so optic zoom stays 100% exact!)
    const sprintFovTarget = this.isSprintingNow && !this.adsActive ? 1 : 0;
    this.sprintFovAlpha += (sprintFovTarget - this.sprintFovAlpha) * (1 - Math.exp(-9.5 * dt));
    if (this.sprintFovAlpha < 0.002 && sprintFovTarget === 0) this.sprintFovAlpha = 0;

    const aspect = this.getViewportAspect();
    const baseHipVFov = horizontalFovDegToVerticalRad(this.settings.fovHorizontalDeg, aspect);
    const dynamicHipVFov = horizontalFovDegToVerticalRad(
      this.settings.fovHorizontalDeg + this.sprintFovAlpha * 4.5,
      aspect,
    );
    const adsVFov = computeAdsVerticalFovRad(baseHipVFov, this.adsMagnification);
    this.camera.fov = dynamicHipVFov + (adsVFov - dynamicHipVFov) * this.adsAlpha;

    // Camera-relative recoil & trauma shake:
    // 1) Scale angular recoil by tan(liveFov/2) / tan(hipFov/2) so screen-space recoil kick while ADS at 1.5x–10x
    //    is 100% identical to non-ADS hipfire recoil (no massive magnified jump!).
    // 2) Rotate recoil vector by active lean/slide camera roll so vertical kick always rises straight UP in screen space!
    const hipTanHalf = Math.max(1e-4, Math.tan(baseHipVFov * 0.5));
    const fovRecoilScale = Math.max(0.06, Math.min(1.15, Math.tan(this.camera.fov * 0.5) / hipTanHalf));
    const slideTiltRad = this.slideRemainingSec > 0 ? 0.075 : 0;
    const baseCameraRoll =
      (effectiveLeanDist / LEAN_LATERAL_M) * LEAN_ROLL_RAD +
      slideTiltRad +
      this.rappelInvertAlpha * Math.PI +
      this.downedAlpha * 0.26;
    const cosRoll = Math.cos(baseCameraRoll);
    const sinRoll = Math.sin(baseCameraRoll);
    const camSpacePitch = (this.recoilPitchRad + this.shakePitchRad) * fovRecoilScale;
    const camSpaceYaw = (this.recoilYawRad + this.shakeYawRad) * fovRecoilScale;
    const appliedRecoilPitch = camSpacePitch * cosRoll + camSpaceYaw * sinRoll;
    const appliedRecoilYaw = camSpaceYaw * cosRoll - camSpacePitch * sinRoll;

    const totalYaw = this.yawRad + appliedRecoilYaw;
    const totalPitch = Math.max(
      -MAX_PITCH,
      Math.min(MAX_PITCH, this.pitchRad + appliedRecoilPitch + this.downedAlpha * 0.18),
    );
    this.currentRollRad = baseCameraRoll + this.shakeRollRad * fovRecoilScale;

    Quaternion.RotationAxisToRef(AXIS_Y, totalYaw, this.qYaw);
    Quaternion.RotationAxisToRef(AXIS_X, totalPitch, this.qPitch);
    Quaternion.RotationAxisToRef(AXIS_Z, -this.currentRollRad, this.qRoll);

    this.qYaw.multiplyToRef(this.qPitch, this.qFinal);
    this.qFinal.multiplyInPlace(this.qRoll);
    this.camera.rotationQuaternion!.copyFrom(this.qFinal);

    this.viewmodelCamera.position.copyFrom(this.camera.position);
    this.viewmodelCamera.rotationQuaternion!.copyFrom(this.qFinal);
    const vmHipFov = (56 * Math.PI) / 180;
    const vmAdsFov = ((this.adsNoSights ? 52.5 : 42) * Math.PI) / 180;
    this.viewmodelCamera.fov = vmHipFov + (vmAdsFov - vmHipFov) * this.adsAlpha;
  }

  public getAimRayToRef(outOrigin: Vector3, outDir: Vector3): void {
    outOrigin.copyFrom(this.camera.position);
    outDir.set(0, 0, -1);
    outDir.rotateByQuaternionToRef(this.camera.rotationQuaternion!, outDir);
    outDir.normalize();
  }

  public getAimRay(): { origin: Vector3; direction: Vector3 } {
    const origin = new Vector3();
    const direction = new Vector3();
    this.getAimRayToRef(origin, direction);
    return { origin, direction };
  }

  private readonly cachedStateFoot = new Vector3();
  private readonly cachedStateEye = new Vector3();
  private readonly cachedState: FpsControllerState = {
    stance: 'standing',
    leanDir: 0,
    leanAlpha: 0,
    isSprinting: false,
    isSliding: false,
    isWalking: false,
    isMoving: false,
    speedHoriz: 0,
    grounded: true,
    isVaulting: false,
    isRappelling: false,
    rappelInverted: false,
    rappelInvertAlpha: 0,
    promptText: null,
    pointerLocked: false,
    footPosition: new Vector3(),
    eyePosition: new Vector3(),
    yawRad: 0,
    pitchRad: 0,
    crouchSpamPenalty: 0,
  };

  /** Zero-allocation read-only state view for hot-loop physics/weapon ticks. */
  public getState(): FpsControllerState {
    const vel = this.characterController.getVelocity();
    const speedHoriz = Math.hypot(vel.x, vel.z);
    const isMoving = speedHoriz > 0.25;
    const isSliding = this.slideRemainingSec > 0;
    const isSprinting =
      !isSliding &&
      this.sprintSuppressedSec <= 0 &&
      this.isSprintKeyHeld() &&
      this.stance === 'standing' &&
      !this.activeRappel &&
      isMoving;
    const isWalking = this.keys.has('AltLeft') && !isSprinting && !isSliding && isMoving;

    this.getFootPositionToRef(this.cachedStateFoot);
    this.cachedStateEye.copyFrom(this.camera.position);

    const s = this.cachedState;
    s.stance = this.stance;
    s.leanDir = this.leanTarget;
    s.leanAlpha = Number(this.leanAlpha.toFixed(3));
    s.isSprinting = isSprinting;
    s.isSliding = isSliding;
    s.isWalking = isWalking;
    s.isMoving = isMoving;
    s.speedHoriz = Number(speedHoriz.toFixed(2));
    s.grounded = this.wasGrounded;
    s.isVaulting = this.isVaulting;
    s.isRappelling = this.activeRappel !== null;
    s.rappelInverted = this.rappelInverted;
    s.rappelInvertAlpha = Number(this.rappelInvertAlpha.toFixed(3));
    s.promptText = this.promptText;
    s.pointerLocked = this.pointerLocked;
    s.footPosition = this.cachedStateFoot;
    s.eyePosition = this.cachedStateEye;
    s.yawRad = this.yawRad;
    s.pitchRad = this.pitchRad;
    s.crouchSpamPenalty = this.crouchSpamPenalty;
    return s;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.canvas.removeEventListener('webkitmouseforcewillbegin', this.onForceWillBeginBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    this.characterController.dispose();
    this.rappelRopeMesh?.dispose();
    this.viewmodelCamera.dispose();
    this.camera.dispose();
  }
}
