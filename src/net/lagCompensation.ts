import type { HitZone } from '../weapons/ballisticsMath';

/** Maximum server-side hit-rewind window (ms) to tame peeker's advantage on high-ping peers. */
export const MAX_REWIND_MS = 250;
/** Total pose history retained per entity on the authoritative host (ms). */
export const HISTORY_WINDOW_MS = 650;
/** Remote entity interpolation render delay (ms) for 20 Hz WebRTC state streams. */
export const DEFAULT_INTERP_DELAY_MS = 85;

export interface PoseSnapshot {
  timestampMs: number;
  footX: number;
  footY: number;
  footZ: number;
  yawRad: number;
  pitchRad: number;
  crouched: boolean;
  prone: boolean;
  leanDir: -1 | 0 | 1;
  alive: boolean;
}

export interface RewoundShotResult {
  hit: boolean;
  zone: HitZone | null;
  distanceM: number;
  hitPoint: [number, number, number] | null;
  rewoundMs: number;
  requestedRewindMs: number;
  clamped: boolean;
  poseUsed: PoseSnapshot | null;
}

export interface PredictedInputSample {
  seq: number;
  timestampMs: number;
  x: number;
  y: number;
  z: number;
  yawRad: number;
}

export interface ReconciliationResult {
  correction: [number, number, number];
  errorDistM: number;
  snapped: boolean;
  smoothBlend: boolean;
}

export interface RemoteEntitySample {
  serverTimeMs: number;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  pitchRad: number;
  crouched: boolean;
  prone: boolean;
  leanDir: -1 | 0 | 1;
  alive: boolean;
  hp: number;
  animState: string;
}

export function lerpAngleRad(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function intersectRaySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  maxDist: number,
): number | null {
  const lx = ox - cx;
  const ly = oy - cy;
  const lz = oz - cz;
  const b = lx * dx + ly * dy + lz * dz;
  const c = lx * lx + ly * ly + lz * lz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  let t = -b - sqrtD;
  if (t < 0) t = -b + sqrtD;
  if (t < 0 || t > maxDist) return null;
  return t;
}

function intersectRayAabb(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist: number,
): number | null {
  let tMin = 0;
  let tMax = maxDist;

  const axes: ReadonlyArray<[number, number, number, number]> = [
    [ox, dx, minX, maxX],
    [oy, dy, minY, maxY],
    [oz, dz, minZ, maxZ],
  ];

  for (let i = 0; i < 3; i++) {
    const [o, d, bMin, bMax] = axes[i];
    if (Math.abs(d) < 1e-8) {
      if (o < bMin || o > bMax) return null;
    } else {
      const invD = 1 / d;
      let t1 = (bMin - o) * invD;
      let t2 = (bMax - o) * invD;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }
  return tMin >= 0 && tMin <= maxDist ? tMin : null;
}

/**
 * Authoritative Host-side lag-compensation pose history (650 ms rolling buffer)
 * with strictly capped 250 ms hit-rewind evaluation to tame peeker's advantage.
 */
export class LagCompensationHistory {
  private readonly history = new Map<string, PoseSnapshot[]>();
  private readonly maxRewindMs: number;
  private readonly historyWindowMs: number;

  constructor(maxRewindMs = MAX_REWIND_MS, historyWindowMs = HISTORY_WINDOW_MS) {
    this.maxRewindMs = maxRewindMs;
    this.historyWindowMs = historyWindowMs;
  }

  public recordPose(entityId: string, pose: PoseSnapshot): void {
    let list = this.history.get(entityId);
    if (!list) {
      list = [];
      this.history.set(entityId, list);
    }
    if (list.length > 0 && pose.timestampMs <= list[list.length - 1].timestampMs) {
      // Replace latest if same/older timestamp to keep strictly monotonic time
      list[list.length - 1] = { ...pose };
    } else {
      list.push({ ...pose });
    }
    const cutoff = pose.timestampMs - this.historyWindowMs;
    while (list.length > 2 && list[1].timestampMs < cutoff) {
      list.shift();
    }
  }

  public removeEntity(entityId: string): void {
    this.history.delete(entityId);
  }

  public clear(): void {
    this.history.clear();
  }

  public getSampleCount(entityId: string): number {
    return this.history.get(entityId)?.length ?? 0;
  }

  public computeEffectiveRewindMs(
    shooterRttMs: number,
    interpDelayMs = DEFAULT_INTERP_DELAY_MS,
  ): { rewindMs: number; requestedMs: number; clamped: boolean } {
    const requestedMs = Math.max(0, shooterRttMs * 0.5 + interpDelayMs);
    const clamped = requestedMs > this.maxRewindMs;
    const rewindMs = Math.min(this.maxRewindMs, requestedMs);
    return {
      rewindMs: Number(rewindMs.toFixed(1)),
      requestedMs: Number(requestedMs.toFixed(1)),
      clamped,
    };
  }

  public samplePoseAt(entityId: string, queryTimeMs: number): PoseSnapshot | null {
    const list = this.history.get(entityId);
    if (!list || list.length === 0) return null;
    if (queryTimeMs <= list[0].timestampMs) {
      return { ...list[0] };
    }
    const last = list[list.length - 1];
    if (queryTimeMs >= last.timestampMs) {
      return { ...last };
    }

    // Locate bracketing snapshots [a, b]
    for (let i = list.length - 1; i >= 1; i--) {
      const b = list[i];
      const a = list[i - 1];
      if (queryTimeMs >= a.timestampMs && queryTimeMs <= b.timestampMs) {
        const span = Math.max(1e-4, b.timestampMs - a.timestampMs);
        const t = Math.max(0, Math.min(1, (queryTimeMs - a.timestampMs) / span));
        return {
          timestampMs: queryTimeMs,
          footX: a.footX + (b.footX - a.footX) * t,
          footY: a.footY + (b.footY - a.footY) * t,
          footZ: a.footZ + (b.footZ - a.footZ) * t,
          yawRad: lerpAngleRad(a.yawRad, b.yawRad, t),
          pitchRad: a.pitchRad + (b.pitchRad - a.pitchRad) * t,
          crouched: t < 0.5 ? a.crouched : b.crouched,
          prone: t < 0.5 ? a.prone : b.prone,
          leanDir: t < 0.5 ? a.leanDir : b.leanDir,
          alive: a.alive && b.alive,
        };
      }
    }
    return { ...last };
  }

  /**
   * Authoritatively evaluates a client's ballistic ray against a target's historical hitbox
   * rewound by `clamp(rttMs / 2 + interpDelayMs, 0, MAX_REWIND_MS)`.
   */
  public evaluateRewoundShot(params: {
    rayOrigin: [number, number, number];
    rayDir: [number, number, number];
    maxDistM: number;
    targetId: string;
    shooterRttMs: number;
    interpDelayMs?: number;
    nowMs: number;
  }): RewoundShotResult {
    const { rewindMs, requestedMs, clamped } = this.computeEffectiveRewindMs(
      params.shooterRttMs,
      params.interpDelayMs ?? DEFAULT_INTERP_DELAY_MS,
    );
    const queryTimeMs = params.nowMs - rewindMs;
    const pose = this.samplePoseAt(params.targetId, queryTimeMs);
    if (!pose || !pose.alive) {
      return {
        hit: false,
        zone: null,
        distanceM: 0,
        hitPoint: null,
        rewoundMs: rewindMs,
        requestedRewindMs: requestedMs,
        clamped,
        poseUsed: pose,
      };
    }

    // Normalize ray direction
    const len = Math.hypot(params.rayDir[0], params.rayDir[1], params.rayDir[2]);
    if (len < 1e-6) {
      return {
        hit: false,
        zone: null,
        distanceM: 0,
        hitPoint: null,
        rewoundMs: rewindMs,
        requestedRewindMs: requestedMs,
        clamped,
        poseUsed: pose,
      };
    }
    const dx = params.rayDir[0] / len;
    const dy = params.rayDir[1] / len;
    const dz = params.rayDir[2] / len;
    const [ox, oy, oz] = params.rayOrigin;

    // Right-handed local right axis for symmetric shoulder lean offset (yaw=0 faces -Z, right is +X)
    const rightX = Math.cos(pose.yawRad);
    const rightZ = -Math.sin(pose.yawRad);
    const leanOff = pose.prone ? 0 : pose.leanDir * 0.28;

    const headY = pose.footY + (pose.prone ? 0.36 : pose.crouched ? 1.08 : 1.63);
    const headX = pose.footX + rightX * leanOff;
    const headZ = pose.footZ + rightZ * leanOff;

    const torsoCenterY = pose.footY + (pose.prone ? 0.24 : pose.crouched ? 0.72 : 1.18);
    const torsoHalfH = pose.prone ? 0.22 : pose.crouched ? 0.30 : 0.37;
    const torsoX = pose.footX + rightX * (leanOff * 0.55);
    const torsoZ = pose.footZ + rightZ * (leanOff * 0.55);

    const legsCenterY = pose.footY + (pose.prone ? 0.16 : pose.crouched ? 0.28 : 0.45);
    const legsHalfH = pose.prone ? 0.16 : pose.crouched ? 0.28 : 0.45;

    const hitHead = intersectRaySphere(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      headX,
      headY,
      headZ,
      0.195,
      params.maxDistM,
    );
    const hitTorso = intersectRayAabb(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      torsoX - 0.30,
      torsoCenterY - torsoHalfH,
      torsoZ - 0.24,
      torsoX + 0.30,
      torsoCenterY + torsoHalfH,
      torsoZ + 0.24,
      params.maxDistM,
    );
    const hitLegs = intersectRayAabb(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      pose.footX - 0.27,
      legsCenterY - legsHalfH,
      pose.footZ - 0.22,
      pose.footX + 0.27,
      legsCenterY + legsHalfH,
      pose.footZ + 0.22,
      params.maxDistM,
    );

    let bestZone: HitZone | null = null;
    let bestDist = Infinity;

    if (hitHead !== null && hitHead < bestDist) {
      bestDist = hitHead;
      bestZone = 'head';
    }
    if (hitTorso !== null && hitTorso < bestDist) {
      bestDist = hitTorso;
      bestZone = 'torso';
    }
    if (hitLegs !== null && hitLegs < bestDist) {
      bestDist = hitLegs;
      bestZone = 'limb';
    }

    if (bestZone === null) {
      return {
        hit: false,
        zone: null,
        distanceM: 0,
        hitPoint: null,
        rewoundMs: rewindMs,
        requestedRewindMs: requestedMs,
        clamped,
        poseUsed: pose,
      };
    }

    return {
      hit: true,
      zone: bestZone,
      distanceM: Number(bestDist.toFixed(2)),
      hitPoint: [
        Number((ox + dx * bestDist).toFixed(3)),
        Number((oy + dy * bestDist).toFixed(3)),
        Number((oz + dz * bestDist).toFixed(3)),
      ],
      rewoundMs: rewindMs,
      requestedRewindMs: requestedMs,
      clamped,
      poseUsed: pose,
    };
  }
}

/**
 * Client-side prediction & authoritative reconciliation ring buffer.
 * Smoothly blends minor drift (`0.06m–1.5m`) and hard-snaps major divergence (`> 1.5m`).
 */
export class ClientPredictionBuffer {
  private readonly samples: PredictedInputSample[] = [];
  private readonly maxSamples: number;
  private nextSeq = 1;

  constructor(maxSamples = 120) {
    this.maxSamples = maxSamples;
  }

  public recordPredictedState(
    timestampMs: number,
    x: number,
    y: number,
    z: number,
    yawRad: number,
  ): number {
    const seq = this.nextSeq++;
    this.samples.push({ seq, timestampMs, x, y, z, yawRad });
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
    return seq;
  }

  public getPendingCount(): number {
    return this.samples.length;
  }

  public reconcile(
    ackSeq: number,
    authX: number,
    authY: number,
    authZ: number,
  ): ReconciliationResult {
    let matched: PredictedInputSample | null = null;
    while (this.samples.length > 0 && this.samples[0].seq <= ackSeq) {
      const s = this.samples.shift()!;
      if (s.seq === ackSeq) matched = s;
    }
    if (!matched) {
      return { correction: [0, 0, 0], errorDistM: 0, snapped: false, smoothBlend: false };
    }
    const dx = authX - matched.x;
    const dy = authY - matched.y;
    const dz = authZ - matched.z;
    const err = Math.hypot(dx, dy, dz);
    if (err <= 0.06) {
      return { correction: [0, 0, 0], errorDistM: Number(err.toFixed(4)), snapped: false, smoothBlend: false };
    }
    if (err > 1.5) {
      // Shift remaining predicted samples by full snap delta
      for (const s of this.samples) {
        s.x += dx;
        s.y += dy;
        s.z += dz;
      }
      return {
        correction: [dx, dy, dz],
        errorDistM: Number(err.toFixed(3)),
        snapped: true,
        smoothBlend: false,
      };
    }
    const blend = 0.35;
    const cx = dx * blend;
    const cy = dy * blend;
    const cz = dz * blend;
    for (const s of this.samples) {
      s.x += cx;
      s.y += cy;
      s.z += cz;
    }
    return {
      correction: [cx, cy, cz],
      errorDistM: Number(err.toFixed(3)),
      snapped: false,
      smoothBlend: true,
    };
  }

  public clear(): void {
    this.samples.length = 0;
  }
}

/**
 * Remote entity snapshot interpolation buffer (smooths 20 Hz WebRTC updates into
 * jitter-free 60+ FPS motion with bounded 100 ms extrapolation cushion).
 */
export class EntityInterpolator {
  private readonly queues = new Map<string, RemoteEntitySample[]>();
  private readonly interpDelayMs: number;
  private readonly maxQueueSize: number;

  constructor(interpDelayMs = DEFAULT_INTERP_DELAY_MS, maxQueueSize = 24) {
    this.interpDelayMs = interpDelayMs;
    this.maxQueueSize = maxQueueSize;
  }

  public pushSnapshot(entityId: string, sample: RemoteEntitySample): void {
    let q = this.queues.get(entityId);
    if (!q) {
      q = [];
      this.queues.set(entityId, q);
    }
    if (q.length > 0 && sample.serverTimeMs <= q[q.length - 1].serverTimeMs) {
      q[q.length - 1] = { ...sample };
    } else {
      q.push({ ...sample });
    }
    while (q.length > this.maxQueueSize) {
      q.shift();
    }
  }

  public removeEntity(entityId: string): void {
    this.queues.delete(entityId);
  }

  public clear(): void {
    this.queues.clear();
  }

  public sample(entityId: string, nowServerTimeMs?: number): RemoteEntitySample | null {
    const q = this.queues.get(entityId);
    if (!q || q.length === 0) return null;
    if (q.length === 1) return { ...q[0] };

    const latestTime = nowServerTimeMs ?? q[q.length - 1].serverTimeMs;
    const renderTime = latestTime - this.interpDelayMs;

    if (renderTime <= q[0].serverTimeMs) {
      return { ...q[0] };
    }

    for (let i = q.length - 1; i >= 1; i--) {
      const b = q[i];
      const a = q[i - 1];
      if (renderTime >= a.serverTimeMs && renderTime <= b.serverTimeMs) {
        const span = Math.max(1e-4, b.serverTimeMs - a.serverTimeMs);
        const t = Math.max(0, Math.min(1, (renderTime - a.serverTimeMs) / span));
        return {
          serverTimeMs: renderTime,
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
          yawRad: lerpAngleRad(a.yawRad, b.yawRad, t),
          pitchRad: a.pitchRad + (b.pitchRad - a.pitchRad) * t,
          crouched: t < 0.5 ? a.crouched : b.crouched,
          prone: t < 0.5 ? a.prone : b.prone,
          leanDir: t < 0.5 ? a.leanDir : b.leanDir,
          alive: b.alive,
          hp: b.hp,
          animState: b.animState,
        };
      }
    }

    // Gentle bounded extrapolation (max 100 ms) if renderTime slightly leads latest snapshot
    const prev = q[q.length - 2];
    const last = q[q.length - 1];
    const dtPrev = Math.max(10, last.serverTimeMs - prev.serverTimeMs);
    const extraMs = Math.min(100, Math.max(0, renderTime - last.serverTimeMs));
    const ratio = extraMs / dtPrev;
    return {
      ...last,
      serverTimeMs: renderTime,
      x: last.x + (last.x - prev.x) * ratio * 0.5,
      y: last.y + (last.y - prev.y) * ratio * 0.5,
      z: last.z + (last.z - prev.z) * ratio * 0.5,
    };
  }
}
