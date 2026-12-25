import type { GameMode } from './roundManager';
import type { HitZone } from '../weapons/ballisticsMath';

export interface KillTimelinePoint {
  tSec: number;
  cumulativeKills: number;
  headshot: boolean;
}

export interface CombatTimeBucket {
  index: number;
  label: string;
  kills: number;
  damageDealt: number;
  damageTaken: number;
}

export interface WeaponPerformanceStat {
  weaponId: string;
  weaponName: string;
  kills: number;
  headshots: number;
  shots: number;
  hits: number;
  damage: number;
}

export interface MatchStatsSnapshot {
  mode: GameMode;
  mapName: string;
  elapsedSec: number;
  waveReached: number;
  gunGameTierReached: number;
  kills: number;
  deaths: number;
  kd: number;
  headshots: number;
  headshotPct: number;
  wallbangKills: number;
  meleeKills: number;
  longestKillM: number;
  bestStreak: number;
  shotsFired: number;
  shotsHit: number;
  accuracyPct: number;
  damageDealt: number;
  damageTaken: number;
  killsPerMin: number;
  hitZones: { head: number; torso: number; limb: number };
  killsTimeline: KillTimelinePoint[];
  timeBuckets: CombatTimeBucket[];
  weaponStats: WeaponPerformanceStat[];
}

const BUCKET_SEC = 15;
const MAX_BUCKETS = 40;

/**
 * Lightweight live combat analytics collector for SUPERSTRIKE post-match stat screens & SVG graphs.
 * Tracks kills over time, damage dealt vs taken per 15s window, hit-location breakdown, accuracy,
 * streaks, and per-weapon lethality with minimal allocations during combat.
 */
export class MatchStatsTracker {
  private mode: GameMode = 'ffa';
  private mapName = 'KILLBOX';
  private elapsedSec = 0;
  private waveReached = 1;
  private gunGameTierReached = 1;

  private kills = 0;
  private deaths = 0;
  private headshots = 0;
  private wallbangKills = 0;
  private meleeKills = 0;
  private longestKillM = 0;
  private currentStreak = 0;
  private bestStreak = 0;

  private shotsFired = 0;
  private shotsHit = 0;
  private damageDealt = 0;
  private damageTaken = 0;

  private hitHead = 0;
  private hitTorso = 0;
  private hitLimb = 0;

  private readonly killsTimeline: KillTimelinePoint[] = [];
  private readonly buckets: CombatTimeBucket[] = [];
  private readonly byWeapon = new Map<string, WeaponPerformanceStat>();

  constructor() {
    this.ensureBucket(0);
  }

  public reset(mode: GameMode, mapName: string): void {
    this.mode = mode;
    this.mapName = mapName;
    this.elapsedSec = 0;
    this.waveReached = 1;
    this.gunGameTierReached = 1;

    this.kills = 0;
    this.deaths = 0;
    this.headshots = 0;
    this.wallbangKills = 0;
    this.meleeKills = 0;
    this.longestKillM = 0;
    this.currentStreak = 0;
    this.bestStreak = 0;

    this.shotsFired = 0;
    this.shotsHit = 0;
    this.damageDealt = 0;
    this.damageTaken = 0;

    this.hitHead = 0;
    this.hitTorso = 0;
    this.hitLimb = 0;

    this.killsTimeline.length = 0;
    this.buckets.length = 0;
    this.byWeapon.clear();
    this.ensureBucket(0);
  }

  public recordGunGameTier(tierZeroBased: number): void {
    const oneBased = Math.max(1, Math.min(16, Math.floor(tierZeroBased) + 1));
    if (oneBased > this.gunGameTierReached) {
      this.gunGameTierReached = oneBased;
    }
  }

  public tick(dt: number, endlessWave?: number, gunGameTierZeroBased?: number): void {
    if (dt > 0 && Number.isFinite(dt)) {
      this.elapsedSec += dt;
    }
    if (endlessWave !== undefined && endlessWave > this.waveReached) {
      this.waveReached = endlessWave;
    }
    if (gunGameTierZeroBased !== undefined) {
      this.recordGunGameTier(gunGameTierZeroBased);
    }
    const idx = Math.min(MAX_BUCKETS - 1, Math.floor(this.elapsedSec / BUCKET_SEC));
    this.ensureBucket(idx);
  }

  private ensureBucket(index: number): CombatTimeBucket {
    while (this.buckets.length <= index) {
      const i = this.buckets.length;
      const startSec = i * BUCKET_SEC;
      const m = Math.floor(startSec / 60);
      const s = startSec % 60;
      this.buckets.push({
        index: i,
        label: `${m}:${String(s).padStart(2, '0')}`,
        kills: 0,
        damageDealt: 0,
        damageTaken: 0,
      });
    }
    return this.buckets[index];
  }

  private getWeaponEntry(weaponId: string, weaponName: string): WeaponPerformanceStat {
    let entry = this.byWeapon.get(weaponId);
    if (!entry) {
      entry = {
        weaponId,
        weaponName,
        kills: 0,
        headshots: 0,
        shots: 0,
        hits: 0,
        damage: 0,
      };
      this.byWeapon.set(weaponId, entry);
    }
    return entry;
  }

  public recordShot(weaponId: string, weaponName: string, count = 1): void {
    const n = Math.max(1, Math.round(count));
    this.shotsFired += n;
    this.getWeaponEntry(weaponId, weaponName).shots += n;
  }

  public recordHit(params: {
    weaponId: string;
    weaponName: string;
    damage: number;
    zone: HitZone;
    countAsShotHit?: boolean;
  }): void {
    const dmg = Math.max(0, Math.round(params.damage));
    if (params.countAsShotHit !== false) {
      this.shotsHit += 1;
    }
    this.damageDealt += dmg;

    if (params.zone === 'head') this.hitHead += 1;
    else if (params.zone === 'torso') this.hitTorso += 1;
    else this.hitLimb += 1;

    const w = this.getWeaponEntry(params.weaponId, params.weaponName);
    if (params.countAsShotHit !== false) w.hits += 1;
    w.damage += dmg;

    const bucket = this.ensureBucket(Math.min(MAX_BUCKETS - 1, Math.floor(this.elapsedSec / BUCKET_SEC)));
    bucket.damageDealt += dmg;
  }

  public recordKill(params: {
    weaponId: string;
    weaponName: string;
    headshot: boolean;
    wallbang: boolean;
    isMelee?: boolean;
    distanceM: number;
  }): void {
    this.kills += 1;
    this.currentStreak += 1;
    if (this.currentStreak > this.bestStreak) this.bestStreak = this.currentStreak;
    if (params.headshot) this.headshots += 1;
    if (params.wallbang) this.wallbangKills += 1;
    if (params.isMelee) this.meleeKills += 1;
    if (params.distanceM > this.longestKillM) {
      this.longestKillM = Number(params.distanceM.toFixed(1));
    }

    const w = this.getWeaponEntry(params.weaponId, params.weaponName);
    w.kills += 1;
    if (params.headshot) w.headshots += 1;

    this.killsTimeline.push({
      tSec: Number(this.elapsedSec.toFixed(1)),
      cumulativeKills: this.kills,
      headshot: params.headshot,
    });

    const bucket = this.ensureBucket(Math.min(MAX_BUCKETS - 1, Math.floor(this.elapsedSec / BUCKET_SEC)));
    bucket.kills += 1;
  }

  public recordDamageTaken(effectiveDamage: number): void {
    const dmg = Math.max(0, Math.round(effectiveDamage));
    if (dmg <= 0) return;
    this.damageTaken += dmg;
    const bucket = this.ensureBucket(Math.min(MAX_BUCKETS - 1, Math.floor(this.elapsedSec / BUCKET_SEC)));
    bucket.damageTaken += dmg;
  }

  public recordDeath(): void {
    this.deaths += 1;
    this.currentStreak = 0;
  }

  public getSnapshot(): MatchStatsSnapshot {
    const kd = this.deaths > 0 ? Number((this.kills / this.deaths).toFixed(2)) : this.kills;
    const accuracyPct =
      this.shotsFired > 0
        ? Math.min(100, Math.round((this.shotsHit / this.shotsFired) * 100))
        : 0;
    const headshotPct =
      this.kills > 0 ? Math.min(100, Math.round((this.headshots / this.kills) * 100)) : 0;
    const mins = Math.max(1 / 60, this.elapsedSec / 60);
    const killsPerMin = Number((this.kills / mins).toFixed(1));

    const weaponStats = Array.from(this.byWeapon.values()).sort(
      (a, b) => b.kills - a.kills || b.damage - a.damage,
    );

    return {
      mode: this.mode,
      mapName: this.mapName,
      elapsedSec: Number(this.elapsedSec.toFixed(1)),
      waveReached: this.waveReached,
      gunGameTierReached: this.gunGameTierReached,
      kills: this.kills,
      deaths: this.deaths,
      kd,
      headshots: this.headshots,
      headshotPct,
      wallbangKills: this.wallbangKills,
      meleeKills: this.meleeKills,
      longestKillM: this.longestKillM,
      bestStreak: this.bestStreak,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      accuracyPct,
      damageDealt: this.damageDealt,
      damageTaken: this.damageTaken,
      killsPerMin,
      hitZones: {
        head: this.hitHead,
        torso: this.hitTorso,
        limb: this.hitLimb,
      },
      killsTimeline: this.killsTimeline.map((p) => ({ ...p })),
      timeBuckets: this.buckets.map((b) => ({ ...b })),
      weaponStats: weaponStats.map((w) => ({ ...w })),
    };
  }
}
