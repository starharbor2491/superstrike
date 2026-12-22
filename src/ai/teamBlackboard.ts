import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TeamSide } from '../operators/operatorRoster';

export type TacticalBotRole =
  | 'anchor_a'
  | 'anchor_b'
  | 'anchor_flex'
  | 'roamer_1'
  | 'roamer_2'
  | 'pair_1_lead'
  | 'pair_1_refrag'
  | 'pair_2_lead'
  | 'pair_2_refrag'
  | 'flank_support';

export interface EnemyIntelRecord {
  targetId: string;
  lastKnownPos: Vector3;
  observedAtSec: number;
  confidence: number;
  source: 'visual' | 'audio' | 'drone_scan' | 'teammate_callout';
}

export interface AudioAlertRecord {
  origin: Vector3;
  kind: 'gunshot' | 'breach' | 'footstep' | 'defuser';
  timestampSec: number;
  strength: number;
}

export interface RefragAlertRecord {
  killerId: string;
  killerPos: Vector3;
  victimSlotId: string;
  deathPos: Vector3;
  timestampSec: number;
}

/**
 * Compensated multiplicative utility scorer (Dave Mark / Mike Lewis GDC 2015 formula):
 * keeps 0.0 as a strict veto while preventing N considerations from crushing scores toward zero.
 */
export function computeCompensatedUtility(factors: readonly number[]): number {
  const count = factors.length;
  if (count === 0) return 0;
  let product = 1;
  for (let i = 0; i < count; i++) {
    const f = Math.max(0, Math.min(1, factors[i]));
    if (f <= 0) return 0;
    product *= f;
  }
  const modFactor = 1 - 1 / count;
  const makeUpValue = (1 - product) * modFactor;
  return Math.max(0, Math.min(1, product + makeUpValue * product));
}

export function inverseLerp01(value: number, from: number, to: number): number {
  if (Math.abs(to - from) < 1e-6) return 0;
  return Math.max(0, Math.min(1, (value - from) / (to - from)));
}

/**
 * Shared per-team tactical intelligence Blackboard (zero omniscient wallhacking):
 * - Bots write sighted enemies, acoustic portal alerts, and buddy deaths here.
 * - Teammates read decaying intel (`8.5s` half-life) and coordinate reinforcements,
 *   site-to-site rotation holes, paired refrag pushes, and post-plant retakes.
 */
export class TeamBlackboard {
  public readonly team: TeamSide;
  private readonly enemyIntel = new Map<string, EnemyIntelRecord>();
  private readonly recentAlerts: AudioAlertRecord[] = [];
  private readonly refragAlerts: RefragAlertRecord[] = [];
  private readonly claimedReinforceWalls = new Map<string, string>(); // wallId -> slotId
  private rotationWallClaimedBy: string | null = null;
  private rotationWallOpened = false;
  private targetSiteId: 'A' | 'B' = 'A';
  private discoveredSiteIds = new Set<'A' | 'B'>();
  private defuserCarrierSlotId: string | null = null;
  private simTimeSec = 0;

  constructor(team: TeamSide) {
    this.team = team;
  }

  public resetForRound(preferredSite: 'A' | 'B' = 'A'): void {
    this.enemyIntel.clear();
    this.recentAlerts.length = 0;
    this.refragAlerts.length = 0;
    this.claimedReinforceWalls.clear();
    this.rotationWallClaimedBy = null;
    this.rotationWallOpened = false;
    this.targetSiteId = preferredSite;
    this.discoveredSiteIds.clear();
    this.defuserCarrierSlotId = null;
  }

  public tick(dt: number): void {
    this.simTimeSec += dt;
    // Expire stale enemy sightings (> 9.0s old) so AI must re-acquire sightlines naturally
    for (const [id, rec] of this.enemyIntel) {
      const age = this.simTimeSec - rec.observedAtSec;
      if (age > 9.0) {
        this.enemyIntel.delete(id);
      } else {
        rec.confidence = Math.max(0.05, 1 - age / 9.0);
      }
    }
    for (let i = this.recentAlerts.length - 1; i >= 0; i--) {
      if (this.simTimeSec - this.recentAlerts[i].timestampSec > 7.5) {
        this.recentAlerts.splice(i, 1);
      }
    }
    for (let i = this.refragAlerts.length - 1; i >= 0; i--) {
      if (this.simTimeSec - this.refragAlerts[i].timestampSec > 6.5) {
        this.refragAlerts.splice(i, 1);
      }
    }
  }

  public getTimeSec(): number {
    return this.simTimeSec;
  }

  public getTargetSiteId(): 'A' | 'B' {
    return this.targetSiteId;
  }

  public setTargetSiteId(siteId: 'A' | 'B'): void {
    this.targetSiteId = siteId;
  }

  public markSiteDiscovered(siteId: 'A' | 'B'): void {
    this.discoveredSiteIds.add(siteId);
    this.targetSiteId = siteId;
  }

  public hasDiscoveredAnySite(): boolean {
    return this.discoveredSiteIds.size > 0;
  }

  public setDefuserCarrier(slotId: string | null): void {
    this.defuserCarrierSlotId = slotId;
  }

  public getDefuserCarrier(): string | null {
    return this.defuserCarrierSlotId;
  }

  public reportEnemySighting(
    targetId: string,
    pos: Vector3,
    source: EnemyIntelRecord['source'] = 'visual',
  ): void {
    const existing = this.enemyIntel.get(targetId);
    if (existing) {
      existing.lastKnownPos.copyFrom(pos);
      existing.observedAtSec = this.simTimeSec;
      existing.confidence = source === 'visual' ? 1.0 : source === 'drone_scan' ? 0.92 : 0.72;
      existing.source = source;
    } else {
      this.enemyIntel.set(targetId, {
        targetId,
        lastKnownPos: pos.clone(),
        observedAtSec: this.simTimeSec,
        confidence: source === 'visual' ? 1.0 : source === 'drone_scan' ? 0.92 : 0.72,
        source,
      });
    }
  }

  public clearEnemyIntel(targetId: string): void {
    this.enemyIntel.delete(targetId);
  }

  public getFreshEnemyIntel(maxAgeSec = 8.0): EnemyIntelRecord[] {
    const out: EnemyIntelRecord[] = [];
    for (const rec of this.enemyIntel.values()) {
      if (this.simTimeSec - rec.observedAtSec <= maxAgeSec) {
        out.push(rec);
      }
    }
    return out;
  }

  public getNearestEnemyIntel(fromPos: Vector3, maxAgeSec = 7.0): EnemyIntelRecord | null {
    let best: EnemyIntelRecord | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;
    for (const rec of this.enemyIntel.values()) {
      if (this.simTimeSec - rec.observedAtSec > maxAgeSec) continue;
      const dSq = Vector3.DistanceSquared(fromPos, rec.lastKnownPos);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = rec;
      }
    }
    return best;
  }

  public postAudioAlert(origin: Vector3, kind: AudioAlertRecord['kind'], strength = 1.0): void {
    this.recentAlerts.push({
      origin: origin.clone(),
      kind,
      timestampSec: this.simTimeSec,
      strength,
    });
    if (this.recentAlerts.length > 10) {
      this.recentAlerts.shift();
    }
  }

  public getLatestAudioAlert(maxAgeSec = 5.5): AudioAlertRecord | null {
    for (let i = this.recentAlerts.length - 1; i >= 0; i--) {
      if (this.simTimeSec - this.recentAlerts[i].timestampSec <= maxAgeSec) {
        return this.recentAlerts[i];
      }
    }
    return null;
  }

  public postRefragAlert(
    victimSlotId: string,
    deathPos: Vector3,
    killerId: string,
    killerPos: Vector3,
  ): void {
    this.refragAlerts.push({
      victimSlotId,
      deathPos: deathPos.clone(),
      killerId,
      killerPos: killerPos.clone(),
      timestampSec: this.simTimeSec,
    });
    this.reportEnemySighting(killerId, killerPos, 'teammate_callout');
    if (this.refragAlerts.length > 6) this.refragAlerts.shift();
  }

  public getActiveRefragAlert(
    nearPos: Vector3,
    maxDistM = 18.0,
    maxAgeSec = 6.0,
  ): RefragAlertRecord | null {
    const maxSq = maxDistM * maxDistM;
    for (let i = this.refragAlerts.length - 1; i >= 0; i--) {
      const r = this.refragAlerts[i];
      if (this.simTimeSec - r.timestampSec > maxAgeSec) continue;
      if (Vector3.DistanceSquared(nearPos, r.deathPos) <= maxSq) {
        return r;
      }
    }
    return null;
  }

  public tryClaimReinforceWall(wallId: string, slotId: string): boolean {
    const existing = this.claimedReinforceWalls.get(wallId);
    if (existing && existing !== slotId) return false;
    // Enforce strict 1-wall-per-bot claim invariant so one Defender can never hoard multiple site walls!
    for (const [wid, owner] of this.claimedReinforceWalls) {
      if (owner === slotId && wid !== wallId) {
        this.claimedReinforceWalls.delete(wid);
      }
    }
    this.claimedReinforceWalls.set(wallId, slotId);
    return true;
  }

  public getClaimedReinforceWall(slotId: string): string | null {
    for (const [wid, owner] of this.claimedReinforceWalls) {
      if (owner === slotId) return wid;
    }
    return null;
  }

  public releaseReinforceClaim(wallId: string): void {
    this.claimedReinforceWalls.delete(wallId);
  }

  public isReinforceWallClaimedByOther(wallId: string, slotId: string): boolean {
    const existing = this.claimedReinforceWalls.get(wallId);
    return Boolean(existing && existing !== slotId);
  }

  public tryClaimRotationHole(slotId: string): boolean {
    if (this.rotationWallOpened) return false;
    if (this.rotationWallClaimedBy && this.rotationWallClaimedBy !== slotId) return false;
    this.rotationWallClaimedBy = slotId;
    return true;
  }

  public markRotationHoleOpened(): void {
    this.rotationWallOpened = true;
  }

  public isRotationHoleOpened(): boolean {
    return this.rotationWallOpened;
  }
}

export function assignTacticalRolesForTeam(
  team: TeamSide,
  botSlotIds: string[],
): Map<string, TacticalBotRole> {
  const map = new Map<string, TacticalBotRole>();
  const defOrder: TacticalBotRole[] = [
    'anchor_a',
    'anchor_b',
    'roamer_1',
    'anchor_flex',
    'roamer_2',
  ];
  const atkOrder: TacticalBotRole[] = [
    'pair_1_lead',
    'pair_1_refrag',
    'pair_2_lead',
    'pair_2_refrag',
    'flank_support',
  ];
  const list = team === 'defender' ? defOrder : atkOrder;
  for (let i = 0; i < botSlotIds.length; i++) {
    map.set(botSlotIds[i], list[i % list.length]);
  }
  return map;
}
