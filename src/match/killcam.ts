import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import type { WeaponId } from '../weapons/weaponData';
import type { HitZone } from '../weapons/ballisticsMath';

export interface KillcamFrame {
  timeSec: number;
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  yawRad: number;
  pitchRad: number;
  adsAlpha: number;
  firing: boolean;
  weaponId: WeaponId;
  victimX: number;
  victimY: number;
  victimZ: number;
}

export interface KillcamMetadata {
  killerCallsign: string;
  victimCallsign: string;
  victimTargetId?: string;
  weaponName: string;
  hitZone: HitZone;
  distanceM: number;
  wallbang: boolean;
  roundReason: string;
}

export interface KillcamPlaybackSnapshot {
  active: boolean;
  progress: number; // 0..1
  elapsedSec: number;
  durationSec: number;
  recordedFrameCount: number;
  sampleRateHz: number;
  metadata: KillcamMetadata | null;
  currentEyePos: [number, number, number];
  currentAdsAlpha: number;
  currentWeaponId: WeaponId;
  currentFiring: boolean;
}

const RING_CAPACITY = 90; // 6.0 seconds @ 15 Hz (zero-GC pre-allocated slots)
const SAMPLE_INTERVAL_SEC = 1 / 15;

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Zero-GC 15 Hz ring-buffered End-of-Round Killcam recorder & interpolator.
 * Continuously records killer viewpoint transforms/ADS/firing state into 90 pre-allocated
 * slots and replays the final ~2.4s engagement at ~0.75x tactical slow-motion.
 */
export class KillcamSystem {
  private readonly ring: KillcamFrame[];
  private writeIndex = 0;
  private filledCount = 0;
  private sampleAccum = 0;
  private simTime = 0;

  // Frozen snapshot array copied on round end for deterministic slow-mo replay
  private readonly playbackFrames: KillcamFrame[] = [];
  private playbackActive = false;
  private playbackElapsed = 0;
  private playbackDuration = 3.2;
  private metadata: KillcamMetadata | null = null;

  private readonly scratchQuat = new Quaternion();
  private readonly currentEye = new Vector3();
  private currentAdsAlpha = 0;
  private currentWeaponId: WeaponId = 'm4_cqb';
  private currentFiring = false;

  constructor() {
    this.ring = Array.from({ length: RING_CAPACITY }, () => ({
      timeSec: 0,
      eyeX: 0,
      eyeY: 1.62,
      eyeZ: 0,
      yawRad: 0,
      pitchRad: 0,
      adsAlpha: 0,
      firing: false,
      weaponId: 'm4_cqb' as WeaponId,
      victimX: 0,
      victimY: 1.4,
      victimZ: -5,
    }));
  }

  public resetRecording(): void {
    this.writeIndex = 0;
    this.filledCount = 0;
    this.sampleAccum = 0;
    this.simTime = 0;
    this.playbackActive = false;
    this.playbackElapsed = 0;
    this.playbackFrames.length = 0;
    this.metadata = null;
    this.currentFiring = false;
  }

  /**
   * Called from the 60 Hz fixed sim loop; commits a frame every 1/15s (zero heap allocation).
   * Returns `true` when a sample slot was actually committed so callers can latch transient events like firing.
   */
  public recordTick(
    dt: number,
    eyePos: Vector3,
    yawRad: number,
    pitchRad: number,
    adsAlpha: number,
    firing: boolean,
    weaponId: WeaponId,
    victimPos?: Vector3,
  ): boolean {
    if (this.playbackActive) return false;
    this.simTime += dt;
    this.sampleAccum += dt;
    if (this.sampleAccum < SAMPLE_INTERVAL_SEC && this.filledCount > 0) return false;
    this.sampleAccum %= SAMPLE_INTERVAL_SEC;

    const slot = this.ring[this.writeIndex];
    slot.timeSec = this.simTime;
    slot.eyeX = eyePos.x;
    slot.eyeY = eyePos.y;
    slot.eyeZ = eyePos.z;
    slot.yawRad = yawRad;
    slot.pitchRad = pitchRad;
    slot.adsAlpha = adsAlpha;
    slot.firing = firing;
    slot.weaponId = weaponId;
    if (victimPos) {
      slot.victimX = victimPos.x;
      slot.victimY = victimPos.y;
      slot.victimZ = victimPos.z;
    }

    this.writeIndex = (this.writeIndex + 1) % RING_CAPACITY;
    if (this.filledCount < RING_CAPACITY) {
      this.filledCount += 1;
    }
    return true;
  }

  /**
   * Freezes the final engagement window (last <= 2.4s of recorded 15 Hz history) so Killcam
   * opens cleanly on the killer's lethal gunfight and plays at authentic ~0.75x tactical speed.
   */
  public startPlayback(meta: KillcamMetadata, durationSec = 3.2): boolean {
    this.metadata = { ...meta };
    this.playbackFrames.length = 0;

    if (this.filledCount === 0) {
      this.playbackActive = true;
      this.playbackElapsed = 0;
      this.playbackDuration = durationSec;
      return false;
    }

    // Extract chronological frames from ring buffer
    const oldestIdx = this.filledCount < RING_CAPACITY ? 0 : this.writeIndex;
    const allOrdered: KillcamFrame[] = [];
    for (let i = 0; i < this.filledCount; i++) {
      const src = this.ring[(oldestIdx + i) % RING_CAPACITY];
      allOrdered.push({ ...src });
    }

    const latestT = allOrdered[allOrdered.length - 1].timeSec;
    const windowSec = Math.min(2.4, durationSec);
    const minT = latestT - windowSec;
    for (let i = 0; i < allOrdered.length; i++) {
      if (allOrdered[i].timeSec >= minT || i >= allOrdered.length - 2) {
        this.playbackFrames.push(allOrdered[i]);
      }
    }

    const spanSec =
      this.playbackFrames.length >= 2
        ? Math.max(0.8, this.playbackFrames[this.playbackFrames.length - 1].timeSec - this.playbackFrames[0].timeSec)
        : 1.5;
    this.playbackDuration = Number(Math.max(2.2, Math.min(durationSec, spanSec * 1.45)).toFixed(2));
    this.playbackElapsed = 0;
    this.playbackActive = true;
    const first = this.playbackFrames[0];
    this.currentWeaponId = first.weaponId;
    this.currentAdsAlpha = first.adsAlpha;
    this.currentFiring = first.firing;
    return true;
  }

  /**
   * Starts a Host-synchronized Killcam replay on a P2P Client using the killer's & victim's
   * authoritative positions so `intelCamera` and the Killcam HUD render accurately even when
   * another peer scored the final round-winning elimination!
   */
  public startRemotePlayback(
    meta: KillcamMetadata,
    killerPos: [number, number, number],
    victimPos: [number, number, number],
    weaponId: WeaponId = 'm4_cqb',
    durationSec = 3.2,
  ): boolean {
    this.metadata = { ...meta };
    this.playbackFrames.length = 0;
    const eyeX = killerPos[0];
    const eyeY = killerPos[1] + 1.56;
    const eyeZ = killerPos[2];
    const dx = victimPos[0] - eyeX;
    const dy = victimPos[1] + 1.38 - eyeY;
    const dz = victimPos[2] - eyeZ;
    const horiz = Math.hypot(dx, dz);
    const yawRad = Math.atan2(-dx, -dz);
    const pitchRad = Math.atan2(dy, Math.max(0.1, horiz));
    this.playbackFrames.push(
      {
        timeSec: 0,
        eyeX,
        eyeY,
        eyeZ,
        yawRad: yawRad - 0.04,
        pitchRad,
        adsAlpha: 0.72,
        firing: false,
        weaponId,
        victimX: victimPos[0],
        victimY: victimPos[1],
        victimZ: victimPos[2],
      },
      {
        timeSec: durationSec,
        eyeX,
        eyeY,
        eyeZ,
        yawRad,
        pitchRad,
        adsAlpha: 1.0,
        firing: true,
        weaponId,
        victimX: victimPos[0],
        victimY: victimPos[1],
        victimZ: victimPos[2],
      },
    );
    this.playbackDuration = durationSec;
    this.playbackElapsed = 0;
    this.playbackActive = true;
    this.currentWeaponId = weaponId;
    this.currentAdsAlpha = 0.85;
    this.currentFiring = true;
    return true;
  }

  public stopPlayback(): void {
    this.playbackActive = false;
    this.playbackElapsed = 0;
    this.currentFiring = false;
  }

  public isPlaying(): boolean {
    return this.playbackActive;
  }

  /**
   * Advances killcam playback and drives `targetCamera` smoothly along the killer's recorded path.
   * Holds cleanly on the final lethal freeze-frame once `playbackElapsed >= playbackDuration`
   * until `stopPlayback()` is invoked when the round transitions out of `round_end_killcam`.
   */
  public updatePlayback(dt: number, targetCamera: FreeCamera): boolean {
    if (!this.playbackActive) return false;
    this.playbackElapsed = Math.min(this.playbackDuration, this.playbackElapsed + dt);
    const heldAtEnd = this.playbackElapsed >= this.playbackDuration;

    const count = this.playbackFrames.length;
    if (count === 0) return true;

    const progress = Math.max(0, Math.min(1, this.playbackElapsed / Math.max(0.1, this.playbackDuration)));
    const exactIdx = progress * (count - 1);
    const i0 = Math.floor(exactIdx);
    const i1 = Math.min(count - 1, i0 + 1);
    const alpha = exactIdx - i0;

    const f0 = this.playbackFrames[i0];
    const f1 = this.playbackFrames[i1];

    const ex = f0.eyeX + (f1.eyeX - f0.eyeX) * alpha;
    const ey = f0.eyeY + (f1.eyeY - f0.eyeY) * alpha;
    const ez = f0.eyeZ + (f1.eyeZ - f0.eyeZ) * alpha;
    const yaw = lerpAngle(f0.yawRad, f1.yawRad, alpha);
    const pitch = f0.pitchRad + (f1.pitchRad - f0.pitchRad) * alpha;
    this.currentAdsAlpha = f0.adsAlpha + (f1.adsAlpha - f0.adsAlpha) * alpha;
    this.currentWeaponId = f1.weaponId;
    this.currentFiring = !heldAtEnd && (f0.firing || f1.firing);
    this.currentEye.set(ex, ey, ez);

    targetCamera.position.copyFrom(this.currentEye);
    Quaternion.FromEulerAnglesToRef(pitch, yaw, 0, this.scratchQuat);
    if (targetCamera.rotationQuaternion) {
      targetCamera.rotationQuaternion.copyFrom(this.scratchQuat);
    } else {
      targetCamera.rotationQuaternion = this.scratchQuat.clone();
    }

    // Match killer's ADS zoom cleanly during replay
    const hipFov = (64 * Math.PI) / 180;
    const zoomFov = hipFov * (1 - this.currentAdsAlpha * 0.28);
    targetCamera.fov = zoomFov;
    return true;
  }

  public getSnapshot(): KillcamPlaybackSnapshot {
    return {
      active: this.playbackActive,
      progress: Number(
        Math.max(0, Math.min(1, this.playbackElapsed / Math.max(0.1, this.playbackDuration))).toFixed(3),
      ),
      elapsedSec: Number(this.playbackElapsed.toFixed(2)),
      durationSec: Number(this.playbackDuration.toFixed(2)),
      recordedFrameCount: this.playbackActive ? this.playbackFrames.length : this.filledCount,
      sampleRateHz: 15,
      metadata: this.metadata,
      currentEyePos: [
        Number(this.currentEye.x.toFixed(2)),
        Number(this.currentEye.y.toFixed(2)),
        Number(this.currentEye.z.toFixed(2)),
      ],
      currentAdsAlpha: Number(this.currentAdsAlpha.toFixed(2)),
      currentWeaponId: this.currentWeaponId,
      currentFiring: this.currentFiring,
    };
  }
}
