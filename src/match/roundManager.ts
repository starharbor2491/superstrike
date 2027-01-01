import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import {
  ATTACKER_IDS,
  DEFENDER_IDS,
  OPERATORS,
  type OperatorId,
  type TeamSide,
} from '../operators/operatorRoster';
import type { BombSiteZone } from '../intel/droneAndCameras';
import type { KillcamMetadata } from './killcam';
import {
  WEAPONS,
  isMeleeWeapon,
  type WeaponClass,
  type WeaponId,
} from '../weapons/weaponData';

export type GameMode =
  | 'ffa'
  | 'tdm'
  | 'gun_game'
  | 'endless'
  | 'sandbox'
  | 'bomb_5v5'
  | 'training_grounds';

export type MatchMode = GameMode;

export const GUN_GAME_LADDER: ReadonlyArray<WeaponId> = [
  'm4_cqb',
  'ak_tac',
  'scar_h',
  'mp5_k',
  'vector_45',
  'mp7_sd',
  'm249_saw',
  'm870_breach',
  'sasg_auto',
  'hk417_dmr',
  'awm_338',
  'barrett_50',
  'smg11_sec',
  'super_shorty',
  'deagle_50',
  'knife_karambit',
];

export function getGunGameWeaponForTier(tier: number, preferredKnife?: WeaponId): WeaponId {
  const maxIdx = GUN_GAME_LADDER.length - 1;
  const clamped = Math.max(0, Math.min(maxIdx, Math.floor(tier)));
  if (clamped === maxIdx) {
    if (preferredKnife && isMeleeWeapon(preferredKnife)) {
      return preferredKnife;
    }
    return 'knife_karambit';
  }
  return GUN_GAME_LADDER[clamped];
}

const MELEE_WEAPON_NAMES_UPPER: ReadonlySet<string> = new Set(
  (Object.keys(WEAPONS) as WeaponId[])
    .filter((id) => WEAPONS[id].weaponClass === 'melee')
    .map((id) => WEAPONS[id].name.toUpperCase()),
);

export function isMeleeEliminationWeapon(
  weaponName: string,
  isMelee?: boolean,
  weaponClass?: WeaponClass,
): boolean {
  if (isMelee === true || weaponClass === 'melee') return true;
  const upper = weaponName.trim().toUpperCase();
  if (!upper) return false;
  if (MELEE_WEAPON_NAMES_UPPER.has(upper)) return true;
  return (
    upper.includes('MELEE') ||
    upper.includes('KNIFE') ||
    upper.includes('KARAMBIT') ||
    upper.includes('BAYONET') ||
    upper.includes('BALISONG') ||
    upper.includes('TOMAHAWK') ||
    upper.includes('HATCHET') ||
    upper.includes('BLADE')
  );
}

export type MatchPhase =
  | 'sandbox'
  | 'operator_select'
  | 'prep_phase'
  | 'action_phase'
  | 'post_plant'
  | 'round_end_killcam'
  | 'side_swap'
  | 'match_victory';

export interface RosterSlot {
  slotId: string;
  squadMemberName: string;
  team: TeamSide;
  operatorId: OperatorId;
  callsign: string;
  isLocalPlayer: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  kills: number;
  deaths: number;
  assists: number;
  gunGameTier: number;
}

export type MatchCompetitor = RosterSlot;

export interface KillfeedEntry {
  id: string;
  killer: string;
  killerTeam: TeamSide;
  victim: string;
  victimTeam: TeamSide;
  weaponName: string;
  headshot: boolean;
  wallbang: boolean;
  remainingSec: number;
}

export interface RoundHistoryRecord {
  roundNumber: number;
  winner: TeamSide;
  reason: string;
  localPlayerSide: TeamSide;
}

export interface DefuserState {
  carrierSlotId: string | null;
  planted: boolean;
  plantedSite: 'A' | 'B' | null;
  plantedPosition: [number, number, number] | null;
  plantProgressSec: number;
  plantRequiredSec: number;
  disarmProgressSec: number;
  disarmRequiredSec: number;
  postPlantRemainingSec: number;
  postPlantDurationSec: number;
  isPlanting: boolean;
  isDisarming: boolean;
}

export interface MatchHudSnapshot {
  mode: GameMode;
  phase: MatchPhase;
  roundNumber: number;
  roundsToWin: number;
  sideSwapAfterRound: number;
  sidesSwapped: boolean;
  localPlayerTeam: TeamSide;
  localOperatorId: OperatorId;
  attackerScore: number;
  defenderScore: number;
  phaseTimeRemainingSec: number;
  phaseBanner: string | null;
  roundWinner: TeamSide | null;
  roundWinReason: string | null;
  matchWinner: TeamSide | null;
  winnerLabel: string | null;
  defuser: DefuserState;
  roster: RosterSlot[];
  killfeed: KillfeedEntry[];
  history: RoundHistoryRecord[];
  inBombSiteId: 'A' | 'B' | null;
  canPlantNow: boolean;
  canDisarmNow: boolean;
  tdmTargetKills: number;
  ffaTargetKills: number;
  ffaWinnerCallsign: string | null;
  gunGameTotalTiers: number;
  localGunGameTier: number;
  localGunGameWeaponId: WeaponId;
  localGunGameNextWeaponId: WeaponId | null;
  endlessWave: number;
  endlessSurvivedCount: number;
  endlessActiveHostiles: number;
  endlessTotalSpawned: number;
  endlessElapsedSec: number;
  endlessRunEnded: boolean;
  localStreak: number;
  localBestStreak: number;
  localMultiKill: number;
  hostilesRemaining: number;
  localRespawnTimerSec: number;
  lastLocalKillerCallsign: string | null;
  lastLocalKillerWeapon: string | null;
  lastLocalKillerDistM: number;
  waitingForHostReady: boolean;
}

export type RoundMatchSnapshot = MatchHudSnapshot;

export interface GunGameTierChangeInfo {
  competitorId: string;
  isLocalPlayer: boolean;
  newTier: number;
  delta: number;
  weaponId: WeaponId;
  humiliated: boolean;
}

export interface RoundManagerCallbacks {
  onPhaseChanged?: (phase: MatchPhase, roundNumber: number, localTeam: TeamSide) => void;
  onDefuserTickAudio?: (pos: Vector3, urgency: number) => void;
  onDefuserPlantAudio?: (pos: Vector3) => void;
  onStartKillcam?: (meta: KillcamMetadata) => void;
  onRoundReset?: (roundNumber: number, localTeam: TeamSide) => void;
  onLocalRespawn?: (localTeam: TeamSide) => void;
  onRemoteSlotRespawned?: (slotId: string) => void;
  onEndlessSpawnReinforcement?: (slot: RosterSlot) => void;
  onClientRequestDefuserPlant?: (siteId: 'A' | 'B', pos: Vector3) => void;
  onClientRequestDefuserDisarm?: (pos: Vector3) => void;
  onGunGameTierChange?: (info: GunGameTierChangeInfo) => void;
}

/**
 * Complete SUPERSTRIKE Match State Machine (`ffa`, `tdm`, `gun_game`, `endless`, plus legacy compatibility):
 * - Free-For-All (17 combatants: player + 16 rival bots, first to 50 kills, 2.2s / instant Space respawn)
 * - Team Deathmatch (10v10: 19 bots, first to 85 kills, 2.2s / instant Space respawn)
 * - Gun Game (17 combatants FFA: player + 16 rival bots, 16-tier weapon ladder, melee humiliation demotion)
 * - Endless Survival (1 vs UNBOUNDED continuously spawning hostiles — starts with 14 active and keeps spawning
 *   more with NO limit; 200 HP, 2x regen +44 HP/s, 0.5x reload time, tracks exact hostiles survived through!)
 */
export class TacticalRoundManager {
  public static readonly OPERATOR_SELECT_SEC = 20.0;
  public static readonly PREP_PHASE_SEC = 45.0;
  public static readonly ACTION_PHASE_SEC = 180.0;
  public static readonly FFA_DURATION_SEC = 600.0;
  public static readonly TDM_DURATION_SEC = 600.0;
  public static readonly GUN_GAME_DURATION_SEC = 600.0;
  public static readonly TRAINING_DURATION_SEC = 300.0;
  public static readonly TDM_RESPAWN_SEC = 2.2;
  public static readonly ENDLESS_HOSTILE_RESPAWN_SEC = 1.5;
  public static readonly ENDLESS_INITIAL_HOSTILES = 14;
  public static readonly ENDLESS_SPAWN_INTERVAL_BASE_SEC = 3.4;
  public static readonly ENDLESS_SPAWN_INTERVAL_MIN_SEC = 1.8;
  public static readonly ENDLESS_LOCAL_MAX_HP = 200;
  public static readonly ENDLESS_REGEN_RATE_PER_SEC = 44;
  public static readonly ENDLESS_REGEN_DELAY_SEC = 0.875;
  public static readonly STANDARD_REGEN_RATE_PER_SEC = 22;
  public static readonly STANDARD_REGEN_DELAY_SEC = 3.5;
  public static readonly POST_PLANT_SEC = 45.0;
  public static readonly PLANT_CHANNEL_SEC = 7.0;
  public static readonly DISARM_CHANNEL_SEC = 7.0;
  public static readonly KILLCAM_SEC = 4.2;
  public static readonly SIDE_SWAP_SEC = 3.5;
  /** Player takes 70% less incoming combat damage (0.30x multiplier). */
  public static readonly LOCAL_PLAYER_DAMAGE_TAKEN_MULT = 0.30;
  /** Endless mode halves enemy damage to the local player again (0.30 * 0.50 = 0.15x). */
  public static readonly ENDLESS_DAMAGE_TAKEN_MULT = 0.50;

  private mode: GameMode = 'sandbox';
  private phase: MatchPhase = 'sandbox';
  private roundNumber = 1;
  private roundsToWin = 4;
  private sideSwapAfterRound = 3;
  private sidesSwapped = false;
  private tdmTargetKills = 85;
  private ffaTargetKills = 50;
  private ffaWinnerCallsign: string | null = null;
  private winnerLabel: string | null = null;
  private localPreferredKnife: WeaponId = 'knife_karambit';
  private endlessWave = 1;
  private endlessSurvivedCount = 0;
  private endlessTotalSpawned = 0;
  private endlessNextSpawnSeq = 0;
  private endlessSpawnCooldownSec = TacticalRoundManager.ENDLESS_SPAWN_INTERVAL_BASE_SEC;
  private endlessElapsedSec = 0;
  private endlessRunEnded = false;
  private localStreak = 0;
  private localBestStreak = 0;
  private localMultiKill = 0;
  private lastLocalKillTimestampMs = 0;
  private hostilesRemaining = 14;
  private localRespawnTimerSec = 0;
  private localDamageCooldownSec = 0;
  private networkClientAuthority = false;
  private localClientReadyWaiting = false;
  private clientObjectiveSentForPhase = false;

  private localPlayerTeam: TeamSide = 'attacker';
  private localOperatorId: OperatorId = 'vulcan';
  private attackerScore = 0;
  private defenderScore = 0;

  private phaseTimer = 0;
  private phaseBanner: string | null = null;
  private roundWinner: TeamSide | null = null;
  private roundWinReason: string | null = null;
  private matchWinner: TeamSide | null = null;

  private readonly roster: RosterSlot[] = [];
  private readonly cumulativeStats = new Map<string, { kills: number; deaths: number; assists: number }>();
  private readonly gunGameTiers = new Map<string, number>();
  private readonly slotRespawnTimers = new Map<string, number>();
  private readonly killfeed: KillfeedEntry[] = [];
  private readonly history: RoundHistoryRecord[] = [];
  private killfeedSeq = 0;

  private bombSites: BombSiteZone[] = [];
  private inBombSiteId: 'A' | 'B' | null = null;

  private defuser: DefuserState = {
    carrierSlotId: 'atk_0',
    planted: false,
    plantedSite: null,
    plantedPosition: null,
    plantProgressSec: 0,
    plantRequiredSec: TacticalRoundManager.PLANT_CHANNEL_SEC,
    disarmProgressSec: 0,
    disarmRequiredSec: TacticalRoundManager.DISARM_CHANNEL_SEC,
    postPlantRemainingSec: TacticalRoundManager.POST_PLANT_SEC,
    postPlantDurationSec: TacticalRoundManager.POST_PLANT_SEC,
    isPlanting: false,
    isDisarming: false,
  };

  private defuserTickAccum = 0;
  private lastKillMeta: KillcamMetadata | null = null;
  private lastLocalKillerCallsign: string | null = null;
  private lastLocalKillerWeapon: string | null = null;
  private lastLocalKillerDistM = 0;
  private customTeamCounts: { attackers: number; defenders: number } | null = null;
  private localSlotId: string | null = null;
  private readonly callbacks: RoundManagerCallbacks;

  constructor(callbacks: RoundManagerCallbacks = {}) {
    this.callbacks = callbacks;
    this.buildRosterForRound();
  }

  public setLocalPreferredKnife(weaponId: WeaponId): void {
    if (isMeleeWeapon(weaponId)) {
      this.localPreferredKnife = weaponId;
    }
  }

  public getLastKillMeta(): KillcamMetadata | null {
    return this.lastKillMeta;
  }

  public setBombSites(sites: BombSiteZone[]): void {
    this.bombSites = sites;
  }

  public getPhase(): MatchPhase {
    return this.phase;
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public getLocalTeam(): TeamSide {
    return this.localPlayerTeam;
  }

  public getLocalOperatorId(): OperatorId {
    return this.localOperatorId;
  }

  public getLocalSlot(): RosterSlot | undefined {
    return this.roster.find((r) => r.isLocalPlayer);
  }

  public setLocalOperator(operatorId: OperatorId, allowTeamSync = false): void {
    const op = OPERATORS[operatorId];
    if (this.mode !== 'sandbox' && op.team !== this.localPlayerTeam) {
      if (!allowTeamSync) {
        // Strict match invariant: normal operator selection cannot place an enemy-team operator on localPlayerTeam!
        return;
      }
      // Explicit viewpoint/team sync (used by audit/debug or sandbox) moves the local player ring cleanly onto the matching team!
      const prevLocal = this.getLocalSlot();
      const targetSlot =
        this.roster.find((r) => r.team === op.team && r.operatorId === operatorId) ??
        this.roster.find((r) => r.team === op.team);
      if (prevLocal && targetSlot && prevLocal !== targetSlot) {
        const k = prevLocal.kills;
        const d = prevLocal.deaths;
        const a = prevLocal.assists;
        const prevIdx = Number(prevLocal.slotId.split('_')[1] ?? 0);
        prevLocal.isLocalPlayer = false;
        prevLocal.squadMemberName = this.getSquadMemberName(prevLocal.team, prevIdx, false);
        prevLocal.kills = targetSlot.kills;
        prevLocal.deaths = targetSlot.deaths;
        prevLocal.assists = targetSlot.assists;
        targetSlot.isLocalPlayer = true;
        targetSlot.squadMemberName = 'YOU';
        targetSlot.kills = k;
        targetSlot.deaths = d;
        targetSlot.assists = a;
        this.localSlotId = targetSlot.slotId;
      }
      this.localPlayerTeam = op.team;
    }
    this.localOperatorId = operatorId;
    if (this.mode === 'sandbox') {
      this.localPlayerTeam = op.team;
    }
    const local = this.getLocalSlot();
    if (local) {
      local.operatorId = operatorId;
      local.callsign = op.callsign;
      const modeMaxHp =
        this.mode === 'endless'
          ? TacticalRoundManager.ENDLESS_LOCAL_MAX_HP
          : this.mode === 'ffa' || this.mode === 'tdm' || this.mode === 'gun_game'
            ? 100
            : op.maxHp;
      local.maxHp = modeMaxHp;
      local.hp = modeMaxHp;
    }
  }

  /**
   * Launches Free-For-All (`ffa`), Team Deathmatch (`tdm`), Gun Game (`gun_game`), Endless, or legacy modes cleanly.
   */
  public startMatch(
    mode: GameMode,
    options?: {
      localTeam?: TeamSide;
      localSlotId?: string;
      roundsToWin?: number;
      sideSwapAfterRound?: number;
      tdmTargetKills?: number;
      ffaTargetKills?: number;
      preferredKnife?: WeaponId;
      customTeamCounts?: { attackers: number; defenders: number } | null;
    },
  ): void {
    this.mode = mode;
    this.roundNumber = 1;
    this.roundsToWin = options?.roundsToWin ?? 4;
    this.sideSwapAfterRound = options?.sideSwapAfterRound ?? 3;
    this.tdmTargetKills = options?.tdmTargetKills ?? 85;
    this.ffaTargetKills = options?.ffaTargetKills ?? 50;
    this.ffaWinnerCallsign = null;
    this.winnerLabel = null;
    if (options?.preferredKnife && isMeleeWeapon(options.preferredKnife)) {
      this.localPreferredKnife = options.preferredKnife;
    }
    this.endlessWave = 1;
    this.endlessSurvivedCount = 0;
    this.endlessTotalSpawned = 0;
    this.endlessNextSpawnSeq = 0;
    this.endlessSpawnCooldownSec = TacticalRoundManager.ENDLESS_SPAWN_INTERVAL_BASE_SEC;
    this.endlessElapsedSec = 0;
    this.endlessRunEnded = false;
    this.localStreak = 0;
    this.localBestStreak = 0;
    this.localMultiKill = 0;
    this.lastLocalKillTimestampMs = 0;
    this.customTeamCounts = options?.customTeamCounts ?? null;
    this.hostilesRemaining =
      mode === 'training_grounds'
        ? (this.customTeamCounts?.defenders ?? 14)
        : TacticalRoundManager.ENDLESS_INITIAL_HOSTILES;
    this.localRespawnTimerSec = 0;
    this.localDamageCooldownSec = 0;
    this.lastLocalKillerCallsign = null;
    this.lastLocalKillerWeapon = null;
    this.lastLocalKillerDistM = 0;
    this.lastKillMeta = null;
    this.sidesSwapped = false;
    this.attackerScore = 0;
    this.defenderScore = 0;
    this.roundWinner = null;
    this.roundWinReason = null;
    this.matchWinner = null;
    this.history.length = 0;
    this.killfeed.length = 0;
    this.cumulativeStats.clear();
    this.gunGameTiers.clear();
    this.slotRespawnTimers.clear();
    this.localPlayerTeam =
      mode === 'training_grounds' || mode === 'ffa' || mode === 'gun_game' || mode === 'endless'
        ? 'attacker'
        : (options?.localTeam ?? 'attacker');
    this.localSlotId =
      options?.localSlotId ??
      (mode === 'ffa'
        ? 'ffa_0'
        : mode === 'gun_game'
          ? 'gg_0'
          : mode === 'endless'
            ? 'endless_0'
            : this.localPlayerTeam === 'attacker'
              ? 'atk_0'
              : 'def_0');

    // Ensure local operator matches side
    if (OPERATORS[this.localOperatorId].team !== this.localPlayerTeam) {
      this.localOperatorId = this.localPlayerTeam === 'attacker' ? 'vulcan' : 'volt';
    }

    if (mode === 'sandbox') {
      this.customTeamCounts = null;
      this.localSlotId = this.localPlayerTeam === 'attacker' ? 'atk_0' : 'def_0';
      this.buildRosterForRound();
      this.callbacks.onRoundReset?.(1, this.localPlayerTeam);
      this.transitionTo('sandbox', 0, null);
      return;
    }

    this.buildRosterForRound();
    this.resetDefuserForRound();
    this.callbacks.onRoundReset?.(1, this.localPlayerTeam);

    if (mode === 'ffa') {
      this.transitionTo(
        'action_phase',
        TacticalRoundManager.FFA_DURATION_SEC,
        `FREE-FOR-ALL · FIRST TO ${this.ffaTargetKills}`,
      );
      return;
    }

    if (mode === 'gun_game') {
      this.transitionTo(
        'action_phase',
        TacticalRoundManager.GUN_GAME_DURATION_SEC,
        'GUN GAME · 16 TIERS · MELEE FINISHER WINS',
      );
      return;
    }

    if (mode === 'tdm') {
      this.transitionTo(
        'action_phase',
        TacticalRoundManager.TDM_DURATION_SEC,
        `TEAM DEATHMATCH · FIRST TO ${this.tdmTargetKills}`,
      );
      return;
    }

    if (mode === 'endless') {
      this.transitionTo(
        'action_phase',
        0,
        `ENDLESS · SURVIVED 0 · ${this.hostilesRemaining} ACTIVE`,
      );
      return;
    }

    if (mode === 'training_grounds') {
      this.transitionTo(
        'action_phase',
        TacticalRoundManager.TRAINING_DURATION_SEC,
        `TRAINING GROUNDS · ${this.hostilesRemaining} HOSTILES`,
      );
      return;
    }

    this.transitionTo('operator_select', TacticalRoundManager.OPERATOR_SELECT_SEC, `ROUND ${this.roundNumber} · SELECT OPERATOR`);
  }

  /** Allows the player to voluntarily conclude an Endless Survival run and inspect their post-match stats. */
  public endEndlessRunEarly(): boolean {
    if (this.mode !== 'endless' || this.phase === 'match_victory') return false;
    this.endlessRunEnded = true;
    this.matchWinner = 'defender';
    this.winnerLabel = 'ENDLESS';
    this.transitionTo(
      'match_victory',
      0,
      `ENDLESS ENDED · SURVIVED ${this.endlessSurvivedCount} HOSTILES`,
    );
    return true;
  }

  public setTdmTargetKills(kills: number): void {
    this.tdmTargetKills = Math.max(1, Math.round(kills));
    if (this.mode === 'tdm' && this.phase === 'action_phase') {
      this.phaseBanner = `TEAM DEATHMATCH · FIRST TO ${this.tdmTargetKills}`;
    }
  }

  public setFfaTargetKills(kills: number): void {
    this.ffaTargetKills = Math.max(1, Math.round(kills));
    if (this.mode === 'ffa' && this.phase === 'action_phase') {
      this.phaseBanner = `FREE-FOR-ALL · FIRST TO ${this.ffaTargetKills}`;
    }
  }

  /** Instant respawn (Spacebar) in FFA, Gun Game & TDM while eliminated (offline / Host authority). Never in Endless! */
  public requestInstantRespawn(): boolean {
    if (
      (this.mode !== 'ffa' && this.mode !== 'tdm' && this.mode !== 'gun_game') ||
      this.phase !== 'action_phase' ||
      this.networkClientAuthority
    ) {
      return false;
    }
    const local = this.getLocalSlot();
    if (!local || local.alive) return false;
    this.localRespawnTimerSec = 0;
    local.alive = true;
    local.hp = local.maxHp;
    this.localDamageCooldownSec = 0;
    this.callbacks.onLocalRespawn?.(this.localPlayerTeam);
    return true;
  }

  public returnToSandbox(): void {
    this.startMatch('sandbox', { localTeam: this.localPlayerTeam });
  }

  public setNetworkClientAuthority(isClient: boolean): void {
    this.networkClientAuthority = isClient;
    if (!isClient) {
      this.localClientReadyWaiting = false;
      this.clientObjectiveSentForPhase = false;
    }
  }

  public isNetworkClient(): boolean {
    return this.networkClientAuthority;
  }

  /** Synchronizes Host-authoritative non-lethal or lethal HP into roster immediately for 20Hz world_snapshot parity. */
  public setSlotHealth(slotId: string, hp: number, alive: boolean): void {
    const slot = this.roster.find((r) => r.slotId === slotId);
    if (!slot) return;
    slot.hp = Math.max(0, Math.min(slot.maxHp + 45, Math.round(hp)));
    slot.alive = alive;
  }

  /** Player clicks READY in Operator Select -> Host/Offline enters 45s Prep Phase; P2P Client locks in & waits cleanly for Host. */
  public confirmOperatorReady(): boolean {
    if (this.phase !== 'operator_select') return false;
    if (this.networkClientAuthority) {
      this.localClientReadyWaiting = true;
      this.phaseBanner = 'OPERATOR LOCKED · WAITING FOR HOST';
      return true;
    }
    this.localClientReadyWaiting = false;
    this.enterPrepPhase();
    return true;
  }

  public enterPrepPhase(): void {
    this.killfeed.length = 0;
    this.resetDefuserForRound();
    this.buildRosterForRound();
    this.callbacks.onRoundReset?.(this.roundNumber, this.localPlayerTeam);
    this.transitionTo(
      'prep_phase',
      TacticalRoundManager.PREP_PHASE_SEC,
      this.localPlayerTeam === 'attacker'
        ? 'PREP PHASE · LOCATE BOMB SITES'
        : 'PREP PHASE · REINFORCE SITE',
    );
  }

  public enterActionPhase(): void {
    this.transitionTo(
      'action_phase',
      TacticalRoundManager.ACTION_PHASE_SEC,
      this.localPlayerTeam === 'attacker'
        ? 'ACTION PHASE · BREACH & PLANT'
        : 'ACTION PHASE · DEFEND SITES',
    );
  }

  /** Fast-forward timer helper for testing & training drills (or skipping remaining prep). */
  public skipCurrentPhaseTimer(): boolean {
    if (this.phase === 'operator_select') {
      this.enterPrepPhase();
      return true;
    }
    if (this.phase === 'prep_phase') {
      this.enterActionPhase();
      return true;
    }
    if (this.phase === 'round_end_killcam') {
      this.advanceAfterKillcam();
      return true;
    }
    if (this.phase === 'side_swap') {
      this.startNextRound();
      return true;
    }
    return false;
  }

  private getSquadKey(team: TeamSide, index: number): string {
    // Squad A starts on ATK (swaps to DEF after halftime); Squad B starts on DEF (swaps to ATK)
    const squad = this.sidesSwapped
      ? team === 'defender'
        ? 'squadA'
        : 'squadB'
      : team === 'attacker'
        ? 'squadA'
        : 'squadB';
    return `${squad}_${index}`;
  }

  private getSquadMemberName(team: TeamSide, index: number, isLocal: boolean): string {
    if (isLocal) return 'YOU';
    const isSquadA = this.sidesSwapped ? team === 'defender' : team === 'attacker';
    return isSquadA ? `ALPHA-${index + 1}` : `BRAVO-${index + 1}`;
  }

  private getOrCreateStat(key: string): { kills: number; deaths: number; assists: number } {
    let st = this.cumulativeStats.get(key);
    if (!st) {
      st = { kills: 0, deaths: 0, assists: 0 };
      this.cumulativeStats.set(key, st);
    }
    return st;
  }

  private buildRosterForRound(): void {
    this.roster.length = 0;
    this.lastLocalKillerCallsign = null;

    if (this.mode === 'endless') {
      // Solo player (200 HP) vs UNBOUNDED continuously spawning hostiles (starts with 14 active, NO CAP!)
      const localOp = OPERATORS[this.localOperatorId];
      const localSt = this.getOrCreateStat('endless_0');
      this.roster.push({
        slotId: 'endless_0',
        squadMemberName: 'YOU',
        team: 'attacker',
        operatorId: this.localOperatorId,
        callsign: 'YOU',
        isLocalPlayer: true,
        alive: true,
        hp: TacticalRoundManager.ENDLESS_LOCAL_MAX_HP,
        maxHp: TacticalRoundManager.ENDLESS_LOCAL_MAX_HP,
        kills: localSt.kills,
        deaths: localSt.deaths,
        assists: localSt.assists,
        gunGameTier: 0,
      });
      void localOp;

      const hostileCount = TacticalRoundManager.ENDLESS_INITIAL_HOSTILES;
      this.hostilesRemaining = hostileCount;
      this.endlessTotalSpawned = hostileCount;
      this.endlessNextSpawnSeq = hostileCount;
      this.endlessSpawnCooldownSec = TacticalRoundManager.ENDLESS_SPAWN_INTERVAL_BASE_SEC;
      const allHostileOps: OperatorId[] = [...DEFENDER_IDS, ...ATTACKER_IDS];
      for (let i = 0; i < hostileCount; i++) {
        const slotId = `endless_def_${i}`;
        const opId = allHostileOps[i % allHostileOps.length];
        const op = OPERATORS[opId];
        const st = this.getOrCreateStat(slotId);
        this.roster.push({
          slotId,
          squadMemberName: `HOSTILE-${i + 1}`,
          team: 'defender',
          operatorId: opId,
          callsign: op.callsign,
          isLocalPlayer: false,
          alive: true,
          hp: 100,
          maxHp: 100,
          kills: st.kills,
          deaths: st.deaths,
          assists: st.assists,
          gunGameTier: 0,
        });
      }
      return;
    }

    if (this.mode === 'ffa' || this.mode === 'gun_game') {
      const ffaCount = 17; // Player + 16 rival combatants!
      const prefix = this.mode === 'gun_game' ? 'gg' : 'ffa';
      const targetLocalSlotId = this.localSlotId ?? `${prefix}_0`;
      const allOps: OperatorId[] = [...ATTACKER_IDS, ...DEFENDER_IDS];
      const botOps = allOps.filter((id) => id !== this.localOperatorId);
      for (let i = 0; i < ffaCount; i++) {
        const slotId = `${prefix}_${i}`;
        const isLocal = slotId === targetLocalSlotId;
        const opId = isLocal ? this.localOperatorId : botOps[(i - 1 + botOps.length) % botOps.length];
        const op = OPERATORS[opId];
        const st = this.getOrCreateStat(slotId);
        const tier = this.mode === 'gun_game' ? (this.gunGameTiers.get(slotId) ?? 0) : 0;
        if (this.mode === 'gun_game' && !this.gunGameTiers.has(slotId)) {
          this.gunGameTiers.set(slotId, 0);
        }
        const suffix = i > botOps.length ? `-${Math.floor((i - 1) / botOps.length) + 1}` : '';
        this.roster.push({
          slotId,
          squadMemberName: isLocal ? 'YOU' : `${op.callsign}${suffix}`,
          team: isLocal ? 'attacker' : i % 2 === 0 ? 'attacker' : 'defender',
          operatorId: opId,
          callsign: isLocal ? 'YOU' : `${op.callsign}${suffix}`,
          isLocalPlayer: isLocal,
          alive: true,
          hp: 100,
          maxHp: 100,
          kills: st.kills,
          deaths: st.deaths,
          assists: st.assists,
          gunGameTier: tier,
        });
      }
      return;
    }

    if (this.mode === 'training_grounds') {
      const atkCount = Math.max(1, Math.min(5, this.customTeamCounts?.attackers ?? 1));
      const defCount = Math.max(1, Math.min(24, this.customTeamCounts?.defenders ?? 14));
      this.hostilesRemaining = defCount;

      const targetLocalSlotId = this.localSlotId ?? 'atk_0';
      const atkPool: OperatorId[] = [
        this.localPlayerTeam === 'attacker' ? this.localOperatorId : 'vulcan',
        ...ATTACKER_IDS.filter((id) => id !== (this.localPlayerTeam === 'attacker' ? this.localOperatorId : 'vulcan')),
      ];
      for (let i = 0; i < atkCount; i++) {
        const slotId = `atk_${i}`;
        const isLocal = slotId === targetLocalSlotId;
        const opId = isLocal ? this.localOperatorId : atkPool[i % atkPool.length];
        const op = OPERATORS[opId];
        const st = this.getOrCreateStat(this.getSquadKey('attacker', i));
        this.roster.push({
          slotId,
          squadMemberName: isLocal ? 'YOU' : `ALPHA-${i + 1}`,
          team: 'attacker',
          operatorId: opId,
          callsign: op.callsign,
          isLocalPlayer: isLocal,
          alive: true,
          hp: op.maxHp,
          maxHp: op.maxHp,
          kills: st.kills,
          deaths: st.deaths,
          assists: st.assists,
          gunGameTier: 0,
        });
      }

      // Exact 1-to-1 match with TacticalBotManager Training Grounds slot IDs (`th_def_0`..`th_def_N`)!
      for (let i = 0; i < defCount; i++) {
        const opId = DEFENDER_IDS[i % DEFENDER_IDS.length];
        const op = OPERATORS[opId];
        const st = this.getOrCreateStat(`th_def_${i}`);
        this.roster.push({
          slotId: `th_def_${i}`,
          squadMemberName: `HOSTILE-${i + 1}`,
          team: 'defender',
          operatorId: opId,
          callsign: op.callsign,
          isLocalPlayer: false,
          alive: true,
          hp: op.maxHp,
          maxHp: op.maxHp,
          kills: st.kills,
          deaths: st.deaths,
          assists: st.assists,
          gunGameTier: 0,
        });
      }
      return;
    }

    const defaultSideCount = this.mode === 'tdm' ? 10 : 5;
    const maxSideCount = this.mode === 'tdm' ? 16 : 5;
    const atkCount =
      this.customTeamCounts !== null
        ? Math.max(1, Math.min(maxSideCount, this.customTeamCounts.attackers))
        : defaultSideCount;
    const defCount =
      this.customTeamCounts !== null
        ? Math.max(1, Math.min(maxSideCount, this.customTeamCounts.defenders))
        : defaultSideCount;
    const targetLocalSlotId =
      this.localSlotId ?? (this.localPlayerTeam === 'attacker' ? 'atk_0' : 'def_0');

    const atkPool: OperatorId[] = [
      this.localPlayerTeam === 'attacker' ? this.localOperatorId : 'vulcan',
      ...ATTACKER_IDS.filter((id) => id !== (this.localPlayerTeam === 'attacker' ? this.localOperatorId : 'vulcan')),
    ];
    const defPool: OperatorId[] = [
      this.localPlayerTeam === 'defender' ? this.localOperatorId : 'volt',
      ...DEFENDER_IDS.filter((id) => id !== (this.localPlayerTeam === 'defender' ? this.localOperatorId : 'volt')),
    ];

    const useUniformArenaHp = this.mode === 'tdm';
    for (let i = 0; i < atkCount; i++) {
      const slotId = `atk_${i}`;
      const isLocal = this.localPlayerTeam === 'attacker' && slotId === targetLocalSlotId;
      const effectiveOpId = isLocal ? this.localOperatorId : atkPool[i % atkPool.length];
      const op = OPERATORS[effectiveOpId];
      const st = this.getOrCreateStat(this.getSquadKey('attacker', i));
      const slotMaxHp = useUniformArenaHp ? 100 : op.maxHp;
      this.roster.push({
        slotId,
        squadMemberName: this.getSquadMemberName('attacker', i, isLocal),
        team: 'attacker',
        operatorId: effectiveOpId,
        callsign: op.callsign,
        isLocalPlayer: isLocal,
        alive: true,
        hp: slotMaxHp,
        maxHp: slotMaxHp,
        kills: st.kills,
        deaths: st.deaths,
        assists: st.assists,
        gunGameTier: 0,
      });
    }

    for (let i = 0; i < defCount; i++) {
      const slotId = `def_${i}`;
      const isLocal = this.localPlayerTeam === 'defender' && slotId === targetLocalSlotId;
      const effectiveOpId = isLocal ? this.localOperatorId : defPool[i % defPool.length];
      const op = OPERATORS[effectiveOpId];
      const st = this.getOrCreateStat(this.getSquadKey('defender', i));
      const slotMaxHp = useUniformArenaHp ? 100 : op.maxHp;
      this.roster.push({
        slotId,
        squadMemberName: this.getSquadMemberName('defender', i, isLocal),
        team: 'defender',
        operatorId: effectiveOpId,
        callsign: op.callsign,
        isLocalPlayer: isLocal,
        alive: true,
        hp: slotMaxHp,
        maxHp: slotMaxHp,
        kills: st.kills,
        deaths: st.deaths,
        assists: st.assists,
        gunGameTier: 0,
      });
    }
  }

  private resetDefuserForRound(): void {
    this.defuser = {
      carrierSlotId: 'atk_0',
      planted: false,
      plantedSite: null,
      plantedPosition: null,
      plantProgressSec: 0,
      plantRequiredSec: TacticalRoundManager.PLANT_CHANNEL_SEC,
      disarmProgressSec: 0,
      disarmRequiredSec: TacticalRoundManager.DISARM_CHANNEL_SEC,
      postPlantRemainingSec: TacticalRoundManager.POST_PLANT_SEC,
      postPlantDurationSec: TacticalRoundManager.POST_PLANT_SEC,
      isPlanting: false,
      isDisarming: false,
    };
    this.defuserTickAccum = 0;
  }

  public recordElimination(params: {
    killerSlotId?: string;
    killerCallsign: string;
    killerTeam: TeamSide;
    assistCallsign?: string;
    victimSlotId?: string;
    victimTargetId?: string;
    victimCallsign: string;
    victimTeam: TeamSide;
    weaponName: string;
    weaponClass?: WeaponClass;
    isMelee?: boolean;
    headshot?: boolean;
    wallbang?: boolean;
    distanceM?: number;
  }): void {
    const isHeadshot = Boolean(params.headshot);
    const isWallbang = Boolean(params.wallbang);
    const distM = Number((params.distanceM ?? 10.0).toFixed(1));
    this.killfeed.unshift({
      id: `kf_${++this.killfeedSeq}`,
      killer: params.killerCallsign,
      killerTeam: params.killerTeam,
      victim: params.victimCallsign,
      victimTeam: params.victimTeam,
      weaponName: params.weaponName,
      headshot: isHeadshot,
      wallbang: isWallbang,
      remainingSec: 6.5,
    });
    if (this.killfeed.length > 5) this.killfeed.pop();

    const getStatKeyForSlot = (slot: RosterSlot): string => {
      if (
        slot.slotId.startsWith('th_def_') ||
        slot.slotId.startsWith('ffa_') ||
        slot.slotId.startsWith('gg_') ||
        slot.slotId.startsWith('endless_')
      ) {
        return slot.slotId;
      }
      const idx = Number(slot.slotId.split('_').pop() ?? 0);
      return this.getSquadKey(slot.team, idx);
    };

    const isFreeForAll = this.mode === 'ffa' || this.mode === 'gun_game';
    const killerSlot =
      (params.killerSlotId ? this.roster.find((r) => r.slotId === params.killerSlotId) : undefined) ??
      this.roster.find(
        (r) =>
          (r.callsign === params.killerCallsign || r.squadMemberName === params.killerCallsign) &&
          (isFreeForAll || r.team === params.killerTeam),
      ) ??
      this.roster.find((r) => r.team === params.killerTeam && r.alive);

    const victimSlot = params.victimSlotId
      ? this.roster.find((r) => r.slotId === params.victimSlotId)
      : this.mode === 'sandbox'
        ? undefined
        : this.roster.find(
            (r) =>
              !r.isLocalPlayer &&
              r.callsign === params.victimCallsign &&
              (isFreeForAll || r.team === params.victimTeam) &&
              r.alive,
          ) ?? this.roster.find((r) => !r.isLocalPlayer && r.team === params.victimTeam && r.alive);

    if (killerSlot && killerSlot !== victimSlot) {
      killerSlot.kills += 1;
      this.getOrCreateStat(getStatKeyForSlot(killerSlot)).kills = killerSlot.kills;
      if (killerSlot.isLocalPlayer) {
        this.localStreak += 1;
        if (this.localStreak > this.localBestStreak) this.localBestStreak = this.localStreak;
        const now = Date.now();
        this.localMultiKill = now - this.lastLocalKillTimestampMs <= 4500 ? this.localMultiKill + 1 : 1;
        this.lastLocalKillTimestampMs = now;
      }
    }

    if (params.assistCallsign) {
      const assistSlot = this.roster.find(
        (r) => r.callsign === params.assistCallsign && r.team === params.killerTeam && r !== killerSlot,
      );
      if (assistSlot) {
        assistSlot.assists += 1;
        this.getOrCreateStat(getStatKeyForSlot(assistSlot)).assists = assistSlot.assists;
      }
    }

    if (victimSlot) {
      victimSlot.alive = false;
      victimSlot.hp = 0;
      victimSlot.deaths += 1;
      this.getOrCreateStat(getStatKeyForSlot(victimSlot)).deaths = victimSlot.deaths;
      if (victimSlot.isLocalPlayer) {
        this.localStreak = 0;
        this.localMultiKill = 0;
        this.lastLocalKillerCallsign = params.killerCallsign;
        this.lastLocalKillerWeapon = params.weaponName;
        this.lastLocalKillerDistM = distM;
      }
    }

    this.lastKillMeta = {
      killerCallsign: params.killerCallsign,
      victimCallsign: params.victimCallsign,
      victimTargetId: params.victimTargetId,
      weaponName: params.weaponName,
      hitZone: isHeadshot ? 'head' : 'torso',
      distanceM: distM,
      wallbang: isWallbang,
      roundReason: 'TEAM ELIMINATED',
    };

    if (this.phase === 'action_phase' || this.phase === 'post_plant') {
      if (this.mode === 'endless') {
        if (victimSlot?.isLocalPlayer) {
          // Strict Endless Permadeath: dying immediately concludes the run with ZERO respawn!
          this.localRespawnTimerSec = 0;
          this.endlessRunEnded = true;
          this.matchWinner = 'defender';
          this.winnerLabel = 'ENDLESS';
          this.transitionTo(
            'match_victory',
            0,
            `ELIMINATED · SURVIVED ${this.endlessSurvivedCount} HOSTILES`,
          );
          return;
        }
        if (victimSlot && victimSlot.team === 'defender') {
          this.attackerScore += 1;
          this.endlessSurvivedCount += 1;
          const nextWave = 1 + Math.floor(this.attackerScore / 10);
          if (nextWave > this.endlessWave) {
            this.endlessWave = nextWave;
          }
          victimSlot.alive = false;
          victimSlot.hp = 0;
          const liveNow = this.roster.filter((r) => r.team === 'defender' && r.alive).length;
          this.hostilesRemaining = liveNow;
          this.phaseBanner = `ENDLESS · SURVIVED ${this.endlessSurvivedCount} · ${liveNow} ACTIVE`;
          // Nonstop enemy respawn loop (1.5s) in addition to unbounded continuous new spawns!
          this.slotRespawnTimers.set(victimSlot.slotId, TacticalRoundManager.ENDLESS_HOSTILE_RESPAWN_SEC);
        }
        return;
      }

      if (this.mode === 'gun_game') {
        const finalTier = GUN_GAME_LADDER.length - 1;
        const isMeleeKill = isMeleeEliminationWeapon(
          params.weaponName,
          params.isMelee,
          params.weaponClass,
        );

        if (victimSlot?.isLocalPlayer) {
          this.localRespawnTimerSec = TacticalRoundManager.TDM_RESPAWN_SEC;
        } else if (victimSlot) {
          victimSlot.alive = false;
          victimSlot.hp = 0;
          this.slotRespawnTimers.set(victimSlot.slotId, 3.0);
        }

        // 1) Melee Humiliation Demotion (-1 tier, clamped >= 0)
        if (isMeleeKill && victimSlot && killerSlot && killerSlot !== victimSlot) {
          const prevTier = victimSlot.gunGameTier;
          const nextTier = Math.max(0, prevTier - 1);
          if (nextTier !== prevTier) {
            victimSlot.gunGameTier = nextTier;
            this.gunGameTiers.set(victimSlot.slotId, nextTier);
            const demotedWeapon = getGunGameWeaponForTier(
              nextTier,
              victimSlot.isLocalPlayer ? this.localPreferredKnife : undefined,
            );
            this.callbacks.onGunGameTierChange?.({
              competitorId: victimSlot.slotId,
              isLocalPlayer: victimSlot.isLocalPlayer,
              newTier: nextTier,
              delta: nextTier - prevTier,
              weaponId: demotedWeapon,
              humiliated: true,
            });
          }
        }

        // 2) Killer Progression (+1 tier on firearm/explosive kill) or Final Tier Win (Tier 15 melee kill!)
        if (killerSlot && killerSlot !== victimSlot) {
          if (killerSlot.gunGameTier >= finalTier && isMeleeKill) {
            const winLabel = killerSlot.isLocalPlayer ? 'YOU' : killerSlot.callsign;
            this.ffaWinnerCallsign = winLabel;
            this.winnerLabel = winLabel;
            this.matchWinner = killerSlot.isLocalPlayer ? 'attacker' : 'defender';
            const local = this.getLocalSlot();
            this.attackerScore = local?.gunGameTier ?? 0;
            let topRivalTier = 0;
            for (const r of this.roster) {
              if (!r.isLocalPlayer && r.gunGameTier > topRivalTier) topRivalTier = r.gunGameTier;
            }
            this.defenderScore = topRivalTier;
            this.transitionTo(
              'match_victory',
              0,
              `${winLabel} WINS GUN GAME · FINAL TIER MELEE`,
            );
            return;
          }

          if (!isMeleeKill) {
            const nextTier = Math.min(finalTier, killerSlot.gunGameTier + 1);
            killerSlot.gunGameTier = nextTier;
            this.gunGameTiers.set(killerSlot.slotId, nextTier);
            const nextWeapon = getGunGameWeaponForTier(
              nextTier,
              killerSlot.isLocalPlayer ? this.localPreferredKnife : undefined,
            );
            this.callbacks.onGunGameTierChange?.({
              competitorId: killerSlot.slotId,
              isLocalPlayer: killerSlot.isLocalPlayer,
              newTier: nextTier,
              delta: 1,
              weaponId: nextWeapon,
              humiliated: false,
            });
          }
        }

        const local = this.getLocalSlot();
        this.attackerScore = local?.gunGameTier ?? 0;
        let topRivalTier = 0;
        for (const r of this.roster) {
          if (!r.isLocalPlayer && r.gunGameTier > topRivalTier) topRivalTier = r.gunGameTier;
        }
        this.defenderScore = topRivalTier;
        return;
      }

      if (this.mode === 'ffa') {
        const local = this.getLocalSlot();
        this.attackerScore = local?.kills ?? 0;
        let topRival = 0;
        for (const r of this.roster) {
          if (!r.isLocalPlayer && r.kills > topRival) topRival = r.kills;
        }
        this.defenderScore = topRival;

        if (victimSlot?.isLocalPlayer) {
          this.localRespawnTimerSec = TacticalRoundManager.TDM_RESPAWN_SEC;
        } else if (victimSlot) {
          victimSlot.alive = false;
          victimSlot.hp = 0;
          this.slotRespawnTimers.set(victimSlot.slotId, TacticalRoundManager.TDM_RESPAWN_SEC);
        }

        if (killerSlot && killerSlot.kills >= this.ffaTargetKills) {
          this.ffaWinnerCallsign = killerSlot.isLocalPlayer ? 'YOU' : killerSlot.callsign;
          this.winnerLabel = this.ffaWinnerCallsign;
          this.matchWinner = killerSlot.isLocalPlayer ? 'attacker' : 'defender';
          this.transitionTo(
            'match_victory',
            0,
            `${this.ffaWinnerCallsign} WINS FREE-FOR-ALL · ${killerSlot.kills} KILLS`,
          );
        }
        return;
      }

      if (this.mode === 'tdm') {
        if (params.killerTeam === 'attacker') this.attackerScore += 1;
        else this.defenderScore += 1;
        if (victimSlot?.isLocalPlayer) {
          this.localRespawnTimerSec = TacticalRoundManager.TDM_RESPAWN_SEC;
        } else if (victimSlot) {
          // Hold non-local TDM victim dead for respawn timer (prevents P2P Client resurrection & avatar desync!)
          victimSlot.alive = false;
          victimSlot.hp = 0;
          this.slotRespawnTimers.set(victimSlot.slotId, TacticalRoundManager.TDM_RESPAWN_SEC);
        }
        if (this.attackerScore >= this.tdmTargetKills || this.defenderScore >= this.tdmTargetKills) {
          this.matchWinner = this.attackerScore >= this.tdmTargetKills ? 'attacker' : 'defender';
          this.winnerLabel = this.matchWinner === 'attacker' ? 'BLUE SQUAD' : 'RED SQUAD';
          this.transitionTo(
            'match_victory',
            0,
            `TDM ${this.matchWinner.toUpperCase()} VICTORY · ${this.attackerScore} - ${this.defenderScore}`,
          );
        }
        return;
      }

      if (this.mode === 'training_grounds') {
        if (params.victimTeam === 'defender') {
          this.hostilesRemaining = Math.max(0, this.hostilesRemaining - 1);
          this.attackerScore += 1;
          this.phaseBanner = `TRAINING GROUNDS · ${this.hostilesRemaining} HOSTILES REMAINING`;
          if (this.hostilesRemaining <= 0) {
            this.matchWinner = 'attacker';
            this.winnerLabel = 'YOU';
            this.transitionTo('match_victory', 0, 'TRAINING GROUNDS COMPLETE · ALL HOSTILES ELIMINATED');
          }
        } else {
          const aliveAtkTh = this.roster.filter((r) => r.team === 'attacker' && r.alive).length;
          if (aliveAtkTh === 0) {
            this.matchWinner = 'defender';
            this.winnerLabel = 'HOSTILES';
            this.transitionTo('match_victory', 0, 'TRAINING GROUNDS FAILED · OPERATOR ELIMINATED');
          }
        }
        return;
      }

      const aliveAtk = this.roster.filter((r) => r.team === 'attacker' && r.alive).length;
      const aliveDef = this.roster.filter((r) => r.team === 'defender' && r.alive).length;

      if (aliveDef === 0) {
        this.concludeRound('attacker', 'DEFENDERS ELIMINATED');
      } else if (aliveAtk === 0 && !this.defuser.planted) {
        this.concludeRound('defender', 'ATTACKERS ELIMINATED');
      }
    }
  }

  public applyDamageToLocalPlayer(
    amount: number,
    source?: {
      killerSlotId?: string;
      killerCallsign: string;
      killerTeam: TeamSide;
      weaponName: string;
      weaponClass?: WeaponClass;
      isMelee?: boolean;
      headshot?: boolean;
      wallbang?: boolean;
      distanceM?: number;
      bypassDamageReduction?: boolean;
    },
  ): { hp: number; alive: boolean } {
    const slot = this.getLocalSlot();
    if (!slot || !slot.alive) return { hp: 0, alive: false };
    const damageMult =
      this.mode === 'endless'
        ? TacticalRoundManager.LOCAL_PLAYER_DAMAGE_TAKEN_MULT *
          TacticalRoundManager.ENDLESS_DAMAGE_TAKEN_MULT
        : TacticalRoundManager.LOCAL_PLAYER_DAMAGE_TAKEN_MULT;
    const effectiveAmount =
      source?.bypassDamageReduction === true
        ? Math.max(0, amount)
        : amount <= 0
          ? 0
          : Math.max(1, Math.round(amount * damageMult));
    this.localDamageCooldownSec =
      this.mode === 'endless'
        ? TacticalRoundManager.ENDLESS_REGEN_DELAY_SEC
        : TacticalRoundManager.STANDARD_REGEN_DELAY_SEC;
    slot.hp = Math.max(0, slot.hp - effectiveAmount);
    if (slot.hp <= 0) {
      slot.alive = false;
      this.localStreak = 0;
      this.localMultiKill = 0;
      if (source?.killerCallsign) {
        this.lastLocalKillerCallsign = source.killerCallsign;
        this.lastLocalKillerWeapon = source.weaponName;
        this.lastLocalKillerDistM = Number((source.distanceM ?? 1.0).toFixed(1));
      }
      // On a P2P Client, Host is strictly authoritative for round conclusions & Killcam POV;
      // do NOT locally call recordElimination/concludeRound/onStartKillcam (which would replay victim POV!).
      if (this.networkClientAuthority) {
        if (
          (this.mode === 'tdm' || this.mode === 'ffa' || this.mode === 'gun_game') &&
          this.localRespawnTimerSec <= 0
        ) {
          this.localRespawnTimerSec = TacticalRoundManager.TDM_RESPAWN_SEC;
        }
        return { hp: 0, alive: false };
      }
      if (this.phase === 'action_phase' || this.phase === 'post_plant') {
        const oppTeam: TeamSide = slot.team === 'attacker' ? 'defender' : 'attacker';
        this.recordElimination({
          killerSlotId: source?.killerSlotId,
          killerCallsign: source?.killerCallsign ?? (oppTeam === 'attacker' ? 'VULCAN' : 'TRIPWIRE'),
          killerTeam: source?.killerTeam ?? oppTeam,
          victimSlotId: slot.slotId,
          victimCallsign: slot.callsign,
          victimTeam: slot.team,
          weaponName: source?.weaponName ?? 'TACTICAL TRAP',
          weaponClass: source?.weaponClass,
          isMelee: source?.isMelee,
          headshot: Boolean(source?.headshot),
          wallbang: Boolean(source?.wallbang),
          distanceM: source?.distanceM ?? 1.0,
        });
      }
    }
    return { hp: slot.hp, alive: slot.alive };
  }

  public healLocalPlayer(amount: number, maxOverheal = 145): number {
    const slot = this.getLocalSlot();
    if (!slot || !slot.alive) return 0;
    const cap = Math.max(slot.maxHp, maxOverheal);
    slot.hp = Math.min(cap, slot.hp + amount);
    return slot.hp;
  }

  /**
   * Evaluates player proximity to Bomb Sites A/B, FFA/TDM/Gun Game/Endless regeneration & respawns, and timers.
   */
  public update(dt: number, playerFootPos: Vector3, holdingInteractKey: boolean): void {
    // Decay killfeed entries
    for (let i = this.killfeed.length - 1; i >= 0; i--) {
      this.killfeed[i].remainingSec -= dt;
      if (this.killfeed[i].remainingSec <= 0) this.killfeed.splice(i, 1);
    }

    // Overheal decay above maxHp & out-of-combat HP regeneration (FFA/TDM/Gun Game: +22 HP/s; Endless: 2x regen +44 HP/s after 0.875s)
    const local = this.getLocalSlot();
    if (this.localDamageCooldownSec > 0) {
      this.localDamageCooldownSec = Math.max(0, this.localDamageCooldownSec - dt);
    }
    if (local && local.alive) {
      if (local.hp > local.maxHp) {
        local.hp = Math.max(local.maxHp, local.hp - dt * 0.65);
      } else if (
        (this.mode === 'tdm' ||
          this.mode === 'ffa' ||
          this.mode === 'gun_game' ||
          this.mode === 'endless') &&
        this.phase === 'action_phase' &&
        local.hp < local.maxHp &&
        this.localDamageCooldownSec <= 0
      ) {
        const regenRate =
          this.mode === 'endless'
            ? TacticalRoundManager.ENDLESS_REGEN_RATE_PER_SEC
            : TacticalRoundManager.STANDARD_REGEN_RATE_PER_SEC;
        local.hp = Math.min(local.maxHp, local.hp + dt * regenRate);
      }
    }

    // FFA, Gun Game, TDM & Endless respawn countdowns (Endless ONLY respawns hostile NPCs; NEVER respawns local player!)
    if (
      (this.mode === 'tdm' ||
        this.mode === 'ffa' ||
        this.mode === 'gun_game' ||
        this.mode === 'endless') &&
      this.phase === 'action_phase'
    ) {
      if (this.mode !== 'endless' && local && !local.alive) {
        this.localRespawnTimerSec = Math.max(0, this.localRespawnTimerSec - dt);
        if (this.localRespawnTimerSec <= 0) {
          local.alive = true;
          local.hp = local.maxHp;
          this.localDamageCooldownSec = 0;
          this.callbacks.onLocalRespawn?.(this.localPlayerTeam);
        }
      }
      if (this.slotRespawnTimers.size > 0) {
        for (const [slotId, rem] of this.slotRespawnTimers.entries()) {
          const next = rem - dt;
          if (next <= 0) {
            this.slotRespawnTimers.delete(slotId);
            const s = this.roster.find((r) => r.slotId === slotId);
            if (s) {
              s.alive = true;
              s.hp = s.maxHp;
            }
            this.callbacks.onRemoteSlotRespawned?.(slotId);
          } else {
            this.slotRespawnTimers.set(slotId, next);
          }
        }
      }
    }

    // Determine whether player stands inside Bomb Site A or B
    this.inBombSiteId = null;
    for (let i = 0; i < this.bombSites.length; i++) {
      const s = this.bombSites[i];
      const dx = playerFootPos.x - s.center.x;
      const dy = Math.abs(playerFootPos.y - s.center.y);
      const dz = playerFootPos.z - s.center.z;
      if (dy < 2.2 && dx * dx + dz * dz <= s.radiusM * s.radiusM) {
        this.inBombSiteId = s.id;
        break;
      }
    }

    if (this.phase === 'sandbox' || this.phase === 'match_victory') return;

    if (this.mode === 'endless' && this.phase === 'action_phase') {
      // Endless counts UP survival duration and spawns brand-new hostiles continuously with NO LIMIT!
      this.endlessElapsedSec += dt;
      this.phaseTimer = this.endlessElapsedSec;
      this.defuser.isPlanting = false;
      this.defuser.plantProgressSec = 0;

      if (!this.networkClientAuthority) {
        this.endlessSpawnCooldownSec -= dt;
        const allHostileOps: OperatorId[] = [...DEFENDER_IDS, ...ATTACKER_IDS];
        while (this.endlessSpawnCooldownSec <= 0) {
          const seq = this.endlessNextSpawnSeq++;
          const slotId = `endless_def_${seq}`;
          const opId = allHostileOps[seq % allHostileOps.length];
          const op = OPERATORS[opId];
          const st = this.getOrCreateStat(slotId);
          const newSlot: RosterSlot = {
            slotId,
            squadMemberName: `HOSTILE-${seq + 1}`,
            team: 'defender',
            operatorId: opId,
            callsign: op.callsign,
            isLocalPlayer: false,
            alive: true,
            hp: 100,
            maxHp: 100,
            kills: st.kills,
            deaths: st.deaths,
            assists: st.assists,
            gunGameTier: 0,
          };
          this.roster.push(newSlot);
          this.endlessTotalSpawned += 1;
          this.callbacks.onEndlessSpawnReinforcement?.(newSlot);
          const nextInterval = Math.max(
            TacticalRoundManager.ENDLESS_SPAWN_INTERVAL_MIN_SEC,
            TacticalRoundManager.ENDLESS_SPAWN_INTERVAL_BASE_SEC - this.endlessSurvivedCount * 0.04,
          );
          this.endlessSpawnCooldownSec += nextInterval;
        }
        const liveNow = this.roster.filter((r) => r.team === 'defender' && r.alive).length;
        this.hostilesRemaining = liveNow;
        this.phaseBanner = `ENDLESS · SURVIVED ${this.endlessSurvivedCount} · ${liveNow} ACTIVE`;
      }
      return;
    }

    this.phaseTimer = Math.max(0, this.phaseTimer - dt);

    if (this.phase === 'operator_select') {
      if (!this.networkClientAuthority && this.phaseTimer <= 0) {
        this.enterPrepPhase();
      }
      return;
    }

    if (this.phase === 'prep_phase') {
      if (!this.networkClientAuthority && this.phaseTimer <= 0) {
        this.enterActionPhase();
      }
      return;
    }

    if (this.phase === 'action_phase') {
      if (
        this.mode === 'ffa' ||
        this.mode === 'gun_game' ||
        this.mode === 'tdm' ||
        this.mode === 'training_grounds'
      ) {
        this.defuser.isPlanting = false;
        this.defuser.plantProgressSec = 0;
        if (!this.networkClientAuthority && this.phaseTimer <= 0) {
          if (this.mode === 'gun_game') {
            const sorted = [...this.roster].sort(
              (a, b) => b.gunGameTier - a.gunGameTier || b.kills - a.kills || a.deaths - b.deaths,
            );
            const top = sorted[0];
            const winLabel = top ? (top.isLocalPlayer ? 'YOU' : top.callsign) : 'YOU';
            this.ffaWinnerCallsign = winLabel;
            this.winnerLabel = winLabel;
            this.matchWinner = top?.isLocalPlayer ? 'attacker' : 'defender';
            this.transitionTo(
              'match_victory',
              0,
              `TIME UP · ${winLabel} WINS GUN GAME · TIER ${(top?.gunGameTier ?? 0) + 1}/${GUN_GAME_LADDER.length}`,
            );
          } else if (this.mode === 'ffa') {
            const sorted = [...this.roster].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
            const top = sorted[0];
            this.ffaWinnerCallsign = top ? (top.isLocalPlayer ? 'YOU' : top.callsign) : 'YOU';
            this.winnerLabel = this.ffaWinnerCallsign;
            this.matchWinner = top?.isLocalPlayer ? 'attacker' : 'defender';
            this.transitionTo(
              'match_victory',
              0,
              `TIME UP · ${this.ffaWinnerCallsign} WINS WITH ${top?.kills ?? 0} KILLS`,
            );
          } else if (this.mode === 'tdm') {
            this.matchWinner = this.attackerScore >= this.defenderScore ? 'attacker' : 'defender';
            this.winnerLabel = this.matchWinner === 'attacker' ? 'BLUE SQUAD' : 'RED SQUAD';
            this.transitionTo(
              'match_victory',
              0,
              `TDM TIME UP · ${this.matchWinner.toUpperCase()} WINS ${this.attackerScore} - ${this.defenderScore}`,
            );
          } else {
            this.matchWinner = 'defender';
            this.winnerLabel = 'HOSTILES';
            this.transitionTo('match_victory', 0, 'TRAINING GROUNDS TIME EXPIRED');
          }
        }
        return;
      }

      // Attacker 7s Defuser Plant channel inside Bomb Site A or B (requires living Attacker operator!)
      const localAlive = this.isLocalPlayerAlive();
      const opTeamMatches = OPERATORS[this.localOperatorId].team === this.localPlayerTeam;
      const canPlant =
        localAlive &&
        opTeamMatches &&
        this.localPlayerTeam === 'attacker' &&
        this.inBombSiteId !== null &&
        !this.defuser.planted;
      if (canPlant && holdingInteractKey) {
        if (!this.defuser.isPlanting) {
          this.defuser.isPlanting = true;
          this.callbacks.onDefuserPlantAudio?.(playerFootPos);
        }
        this.defuser.plantProgressSec = Math.min(
          this.defuser.plantRequiredSec,
          this.defuser.plantProgressSec + dt,
        );
        if (this.defuser.plantProgressSec >= this.defuser.plantRequiredSec) {
          if (this.networkClientAuthority) {
            if (!this.clientObjectiveSentForPhase) {
              this.clientObjectiveSentForPhase = true;
              this.callbacks.onClientRequestDefuserPlant?.(this.inBombSiteId!, playerFootPos);
            }
          } else {
            this.completeDefuserPlant(this.inBombSiteId!, playerFootPos);
          }
          return;
        }
      } else {
        this.defuser.isPlanting = false;
        this.defuser.plantProgressSec = 0;
      }

      if (!this.networkClientAuthority && this.phaseTimer <= 0 && !this.defuser.isPlanting) {
        this.concludeRound('defender', 'TIME EXPIRED — BOMB SITES SECURED');
      }
      return;
    }

    if (this.phase === 'post_plant') {
      this.defuser.postPlantRemainingSec = this.phaseTimer;
      const plantedVec = this.defuser.plantedPosition
        ? new Vector3(
            this.defuser.plantedPosition[0],
            this.defuser.plantedPosition[1],
            this.defuser.plantedPosition[2],
          )
        : playerFootPos;

      // Escalating post-plant audio ticks (1.2s -> 0.25s as timer runs out)
      const urgency = 1 - this.phaseTimer / this.defuser.postPlantDurationSec;
      const tickPeriod = Math.max(0.24, 1.15 - urgency * 0.88);
      this.defuserTickAccum += dt;
      if (this.defuserTickAccum >= tickPeriod) {
        this.defuserTickAccum = 0;
        this.callbacks.onDefuserTickAudio?.(plantedVec, urgency);
      }

      // Defender 7s Disarm channel within 2.6m of planted Defuser (requires living Defender operator!)
      const distToDefuser = Vector3.Distance(playerFootPos, plantedVec);
      const opTeamMatches = OPERATORS[this.localOperatorId].team === this.localPlayerTeam;
      const canDisarm =
        this.isLocalPlayerAlive() &&
        opTeamMatches &&
        this.localPlayerTeam === 'defender' &&
        distToDefuser <= 2.6;
      if (canDisarm && holdingInteractKey) {
        this.defuser.isDisarming = true;
        this.defuser.disarmProgressSec = Math.min(
          this.defuser.disarmRequiredSec,
          this.defuser.disarmProgressSec + dt,
        );
        if (this.defuser.disarmProgressSec >= this.defuser.disarmRequiredSec) {
          if (this.networkClientAuthority) {
            if (!this.clientObjectiveSentForPhase) {
              this.clientObjectiveSentForPhase = true;
              this.callbacks.onClientRequestDefuserDisarm?.(playerFootPos);
            }
          } else {
            this.concludeRound('defender', 'DEFUSER DISABLED');
          }
          return;
        }
      } else {
        this.defuser.isDisarming = false;
        this.defuser.disarmProgressSec = 0;
      }

      if (!this.networkClientAuthority && this.phaseTimer <= 0 && !this.defuser.isDisarming) {
        this.concludeRound('attacker', 'DEFUSER COMPLETE — BOMB NEUTRALIZED');
      }
      return;
    }

    if (this.phase === 'round_end_killcam') {
      if (!this.networkClientAuthority && this.phaseTimer <= 0) {
        this.advanceAfterKillcam();
      }
      return;
    }

    if (this.phase === 'side_swap') {
      if (!this.networkClientAuthority && this.phaseTimer <= 0) {
        this.startNextRound();
      }
    }
  }

  public completeDefuserPlant(siteId: 'A' | 'B', pos: Vector3): void {
    this.defuser.planted = true;
    this.defuser.plantedSite = siteId;
    this.defuser.plantedPosition = [
      Number(pos.x.toFixed(2)),
      Number(pos.y.toFixed(2)),
      Number(pos.z.toFixed(2)),
    ];
    this.defuser.isPlanting = false;
    this.defuser.plantProgressSec = this.defuser.plantRequiredSec;
    this.defuser.postPlantRemainingSec = TacticalRoundManager.POST_PLANT_SEC;
    this.callbacks.onDefuserPlantAudio?.(pos);
    this.transitionTo(
      'post_plant',
      TacticalRoundManager.POST_PLANT_SEC,
      `DEFUSER PLANTED AT SITE ${siteId} — 45s POST-PLANT`,
    );
  }

  public forceDisarmDefuser(): boolean {
    if (this.phase !== 'post_plant') return false;
    this.defuser.disarmProgressSec = this.defuser.disarmRequiredSec;
    this.concludeRound('defender', 'DEFUSER DISABLED');
    return true;
  }

  public concludeRound(winner: TeamSide, reason: string): void {
    if (this.phase === 'round_end_killcam' || this.phase === 'match_victory') return;

    this.roundWinner = winner;
    this.roundWinReason = reason;
    if (winner === 'attacker') this.attackerScore += 1;
    else this.defenderScore += 1;

    // Synchronize losing team alive pips when round concludes by elimination
    if (reason.toUpperCase().includes('ELIMINATED')) {
      const losingTeam: TeamSide = winner === 'attacker' ? 'defender' : 'attacker';
      for (const slot of this.roster) {
        if (slot.team === losingTeam) {
          slot.alive = false;
          slot.hp = 0;
        }
      }
    }

    this.history.push({
      roundNumber: this.roundNumber,
      winner,
      reason,
      localPlayerSide: this.localPlayerTeam,
    });

    const meta: KillcamMetadata = this.lastKillMeta
      ? { ...this.lastKillMeta, roundReason: reason }
      : {
          killerCallsign: OPERATORS[this.localOperatorId].callsign,
          victimCallsign: winner === 'attacker' ? 'DEFENSE' : 'ATTACK',
          weaponName: 'TACTICAL OBJECTIVE',
          hitZone: 'torso',
          distanceM: 12.0,
          wallbang: false,
          roundReason: reason,
        };
    this.callbacks.onStartKillcam?.(meta);

    this.transitionTo(
      'round_end_killcam',
      TacticalRoundManager.KILLCAM_SEC,
      `${winner.toUpperCase()}S WIN ROUND ${this.roundNumber} · ${reason}`,
    );
  }

  private advanceAfterKillcam(): void {
    // Check Match Victory (First to 4)
    if (this.attackerScore >= this.roundsToWin || this.defenderScore >= this.roundsToWin) {
      this.matchWinner = this.attackerScore >= this.roundsToWin ? 'attacker' : 'defender';
      this.killfeed.length = 0;
      this.transitionTo(
        'match_victory',
        0,
        `${this.matchWinner.toUpperCase()} VICTORY · ${this.attackerScore} - ${this.defenderScore}`,
      );
      return;
    }

    // Side Swap after Round 3!
    if (!this.sidesSwapped && this.roundNumber === this.sideSwapAfterRound) {
      this.sidesSwapped = true;
      this.localPlayerTeam = this.localPlayerTeam === 'attacker' ? 'defender' : 'attacker';
      if (this.localSlotId) {
        const idx = this.localSlotId.split('_')[1] ?? '0';
        this.localSlotId = `${this.localPlayerTeam === 'attacker' ? 'atk' : 'def'}_${idx}`;
      }
      this.localOperatorId = this.localPlayerTeam === 'attacker' ? 'vulcan' : 'volt';
      // Swap team score labels so each squad keeps its earned round wins!
      const prevAtk = this.attackerScore;
      this.attackerScore = this.defenderScore;
      this.defenderScore = prevAtk;
      this.roundNumber += 1;
      this.killfeed.length = 0;
      this.buildRosterForRound(); // Reset fresh 5v5 alive pips for Halftime Swap!
      this.transitionTo(
        'side_swap',
        TacticalRoundManager.SIDE_SWAP_SEC,
        `SIDE SWAP · YOU ARE NOW ${this.localPlayerTeam.toUpperCase()}`,
      );
      return;
    }

    this.roundNumber += 1;
    this.startNextRound();
  }

  private startNextRound(): void {
    this.roundWinner = null;
    this.roundWinReason = null;
    this.lastKillMeta = null;
    this.killfeed.length = 0;
    this.resetDefuserForRound();
    this.buildRosterForRound();
    this.transitionTo(
      'operator_select',
      TacticalRoundManager.OPERATOR_SELECT_SEC,
      `ROUND ${this.roundNumber} · SELECT ${this.localPlayerTeam.toUpperCase()} OPERATOR`,
    );
  }

  private transitionTo(next: MatchPhase, durationSec: number, banner: string | null): void {
    this.phase = next;
    this.phaseTimer = durationSec;
    this.phaseBanner = banner;
    this.callbacks.onPhaseChanged?.(next, this.roundNumber, this.localPlayerTeam);
  }

  public isLocalPlayerAlive(): boolean {
    const local = this.roster.find((r) => r.isLocalPlayer);
    return local ? local.alive : true;
  }

  /** Synchronizes authoritative match phase/scores/timer/defuser/roster/killfeed state from P2P Host snapshots. */
  public syncAuthoritativeNetworkState(snap: {
    phase: MatchPhase;
    roundNumber: number;
    attackerScore: number;
    defenderScore: number;
    phaseTimeRemainingSec: number;
    defuserPlanted: boolean;
    defuserSite: 'A' | 'B' | null;
    defuserPos: [number, number, number] | null;
    roundWinner?: TeamSide | null;
    roundWinReason?: string | null;
    matchWinner?: TeamSide | null;
    sidesSwapped?: boolean;
    roster?: Array<{
      slotId: string;
      team?: TeamSide;
      callsign?: string;
      hp: number;
      alive: boolean;
      kills: number;
      deaths: number;
      assists: number;
      gunGameTier?: number;
    }>;
    killfeed?: Array<{
      id?: string;
      killer: string;
      killerTeam: TeamSide;
      victim: string;
      victimTeam: TeamSide;
      weaponName: string;
      headshot: boolean;
      wallbang: boolean;
    }>;
  }): void {
    if (this.mode !== 'sandbox' && snap.phase === 'sandbox') {
      return;
    }

    const prevRound = this.roundNumber;
    const prevPhase = this.phase;
    const phaseChanged = snap.phase !== this.phase;
    const roundAdvanced = snap.roundNumber > prevRound;

    if (snap.sidesSwapped !== undefined && snap.sidesSwapped !== this.sidesSwapped) {
      this.sidesSwapped = snap.sidesSwapped;
      this.localPlayerTeam = this.localPlayerTeam === 'attacker' ? 'defender' : 'attacker';
      if (this.localSlotId) {
        const idx = this.localSlotId.split('_')[1] ?? '0';
        this.localSlotId = `${this.localPlayerTeam === 'attacker' ? 'atk' : 'def'}_${idx}`;
      }
      if (OPERATORS[this.localOperatorId].team !== this.localPlayerTeam) {
        this.localOperatorId = this.localPlayerTeam === 'attacker' ? 'vulcan' : 'volt';
      }
    }

    this.roundNumber = snap.roundNumber;
    this.attackerScore = snap.attackerScore;
    this.defenderScore = snap.defenderScore;
    this.phaseTimer = snap.phaseTimeRemainingSec;
    this.defuser.planted = snap.defuserPlanted;
    this.defuser.plantedSite = snap.defuserSite;
    this.defuser.plantedPosition = snap.defuserPos;
    if (snap.roundWinner !== undefined) this.roundWinner = snap.roundWinner;
    if (snap.roundWinReason !== undefined) this.roundWinReason = snap.roundWinReason;
    if (snap.matchWinner !== undefined) this.matchWinner = snap.matchWinner;

    // Trigger full world/ammo/gadget/peer reset on Client whenever Host advances to a new round!
    if (
      roundAdvanced ||
      (phaseChanged &&
        (snap.phase === 'operator_select' || snap.phase === 'prep_phase') &&
        (prevPhase === 'round_end_killcam' || prevPhase === 'side_swap' || prevPhase === 'match_victory'))
    ) {
      this.lastLocalKillerCallsign = null;
      this.resetDefuserForRound();
      this.buildRosterForRound();
      this.callbacks.onRoundReset?.(this.roundNumber, this.localPlayerTeam);
    }

    if (snap.roster && snap.roster.length > 0) {
      const authoritativeIds = new Set<string>();
      for (const netSlot of snap.roster) {
        authoritativeIds.add(netSlot.slotId);
        let localSlot = this.roster.find((r) => r.slotId === netSlot.slotId);
        if (!localSlot && netSlot.team) {
          const isLocal = netSlot.slotId === this.localSlotId;
          const fallbackOp: OperatorId = netSlot.team === 'attacker' ? 'vulcan' : 'volt';
          const op = OPERATORS[fallbackOp];
          localSlot = {
            slotId: netSlot.slotId,
            squadMemberName: isLocal ? 'YOU' : netSlot.slotId.toUpperCase(),
            team: netSlot.team,
            operatorId: fallbackOp,
            callsign: netSlot.callsign ?? op.callsign,
            isLocalPlayer: isLocal,
            alive: netSlot.alive,
            hp: netSlot.hp,
            maxHp: op.maxHp,
            kills: netSlot.kills,
            deaths: netSlot.deaths,
            assists: netSlot.assists,
            gunGameTier: netSlot.gunGameTier ?? 0,
          };
          this.roster.push(localSlot);
        }
        if (localSlot) {
          const wasAlive = localSlot.alive;
          localSlot.hp = netSlot.hp;
          localSlot.alive = netSlot.alive;
          localSlot.kills = netSlot.kills;
          localSlot.deaths = netSlot.deaths;
          localSlot.assists = netSlot.assists;
          if (netSlot.gunGameTier !== undefined) {
            localSlot.gunGameTier = netSlot.gunGameTier;
          }
          if (!localSlot.isLocalPlayer && netSlot.callsign) {
            localSlot.callsign = netSlot.callsign;
          }
          if (
            (this.mode === 'tdm' || this.mode === 'ffa' || this.mode === 'gun_game') &&
            localSlot.isLocalPlayer
          ) {
            if (wasAlive && !netSlot.alive && this.localRespawnTimerSec <= 0) {
              this.localRespawnTimerSec = TacticalRoundManager.TDM_RESPAWN_SEC;
            } else if (!wasAlive && netSlot.alive) {
              this.localRespawnTimerSec = 0;
              this.callbacks.onLocalRespawn?.(this.localPlayerTeam);
            }
          }
        }
      }
      for (let i = this.roster.length - 1; i >= 0; i--) {
        if (!authoritativeIds.has(this.roster[i].slotId)) {
          this.roster.splice(i, 1);
        }
      }
      if (this.mode === 'training_grounds') {
        this.hostilesRemaining = this.roster.filter((r) => r.team === 'defender' && r.alive).length;
      }
    }

    if (snap.killfeed) {
      this.killfeed.length = 0;
      for (let i = 0; i < snap.killfeed.length; i++) {
        const k = snap.killfeed[i];
        this.killfeed.push({
          id: k.id ?? `net_kf_${i}_${k.killer}_${k.victim}`,
          killer: k.killer,
          killerTeam: k.killerTeam,
          victim: k.victim,
          victimTeam: k.victimTeam,
          weaponName: k.weaponName,
          headshot: k.headshot,
          wallbang: k.wallbang,
          remainingSec: 5.0,
        });
      }
    }

    if (phaseChanged) {
      let nextBanner: string | null = null;
      if (snap.phase === 'operator_select') {
        nextBanner = `ROUND ${snap.roundNumber} · SELECT ${this.localPlayerTeam.toUpperCase()} OPERATOR`;
      } else if (snap.phase === 'prep_phase') {
        nextBanner =
          this.localPlayerTeam === 'attacker'
            ? 'PREP PHASE · LOCATE BOMB SITES'
            : 'PREP PHASE · REINFORCE SITE';
      } else if (snap.phase === 'action_phase') {
        nextBanner =
          this.mode === 'ffa'
            ? `FREE-FOR-ALL · FIRST TO ${this.ffaTargetKills}`
            : this.mode === 'gun_game'
              ? 'GUN GAME · 16 TIERS · MELEE FINISHER WINS'
              : this.mode === 'tdm'
                ? `TEAM DEATHMATCH · FIRST TO ${this.tdmTargetKills}`
                : this.mode === 'endless'
                  ? `ENDLESS · SURVIVED ${this.endlessSurvivedCount} · ${this.hostilesRemaining} ACTIVE`
                  : this.mode === 'training_grounds'
                    ? `TRAINING GROUNDS · ${this.hostilesRemaining} HOSTILES`
                    : this.localPlayerTeam === 'attacker'
                      ? 'ACTION PHASE · BREACH & PLANT'
                      : 'ACTION PHASE · DEFEND SITES';
      } else if (snap.phase === 'post_plant') {
        nextBanner = `DEFUSER PLANTED AT SITE ${snap.defuserSite ?? 'A'} · 45S TIMER`;
      } else if (snap.phase === 'round_end_killcam') {
        nextBanner = snap.roundWinReason ?? 'ROUND COMPLETE';
      }
      if (snap.phase !== 'operator_select') {
        this.localClientReadyWaiting = false;
      }
      this.clientObjectiveSentForPhase = false;
      this.transitionTo(snap.phase, snap.phaseTimeRemainingSec, nextBanner);
    }
  }

  public copyDefuserStateToRef(out: {
    planted: boolean;
    plantedPosition: [number, number, number] | null;
  }): void {
    out.planted = this.defuser.planted;
    out.plantedPosition = this.defuser.plantedPosition;
  }

  public getSnapshot(playerFootPos?: Vector3): MatchHudSnapshot {
    const localAlive = this.isLocalPlayerAlive();
    const localSlot = this.getLocalSlot();
    const localTier = localSlot?.gunGameTier ?? 0;
    const totalTiers = GUN_GAME_LADDER.length;
    const localGunGameWeaponId = getGunGameWeaponForTier(localTier, this.localPreferredKnife);
    const localGunGameNextWeaponId =
      localTier < totalTiers - 1
        ? getGunGameWeaponForTier(localTier + 1, this.localPreferredKnife)
        : null;
    const opTeamMatches = OPERATORS[this.localOperatorId].team === this.localPlayerTeam;
    let canDisarmNow = false;
    if (
      this.mode === 'bomb_5v5' &&
      localAlive &&
      opTeamMatches &&
      this.phase === 'post_plant' &&
      this.localPlayerTeam === 'defender' &&
      this.defuser.plantedPosition &&
      playerFootPos
    ) {
      const p = this.defuser.plantedPosition;
      const d = Math.hypot(playerFootPos.x - p[0], playerFootPos.y - p[1], playerFootPos.z - p[2]);
      canDisarmNow = d <= 2.6;
    }
    const endlessActiveHostiles =
      this.mode === 'endless'
        ? this.roster.filter((r) => r.team === 'defender' && r.alive).length
        : 0;
    return {
      mode: this.mode,
      phase: this.phase,
      roundNumber: this.roundNumber,
      roundsToWin: this.roundsToWin,
      sideSwapAfterRound: this.sideSwapAfterRound,
      sidesSwapped: this.sidesSwapped,
      localPlayerTeam: this.localPlayerTeam,
      localOperatorId: this.localOperatorId,
      attackerScore: this.attackerScore,
      defenderScore: this.defenderScore,
      phaseTimeRemainingSec: Number(this.phaseTimer.toFixed(1)),
      phaseBanner: this.phaseBanner,
      roundWinner: this.roundWinner,
      roundWinReason: this.roundWinReason,
      matchWinner: this.matchWinner,
      winnerLabel: this.winnerLabel,
      defuser: { ...this.defuser },
      roster: this.roster.map((r) => ({ ...r })),
      killfeed: this.killfeed.map((k) => ({ ...k })),
      history: this.history.map((h) => ({ ...h })),
      inBombSiteId: this.inBombSiteId,
      canPlantNow:
        this.mode === 'bomb_5v5' &&
        localAlive &&
        opTeamMatches &&
        this.phase === 'action_phase' &&
        this.localPlayerTeam === 'attacker' &&
        this.inBombSiteId !== null,
      canDisarmNow,
      tdmTargetKills: this.tdmTargetKills,
      ffaTargetKills: this.ffaTargetKills,
      ffaWinnerCallsign: this.ffaWinnerCallsign,
      gunGameTotalTiers: totalTiers,
      localGunGameTier: localTier,
      localGunGameWeaponId,
      localGunGameNextWeaponId,
      endlessWave: this.endlessWave,
      endlessSurvivedCount: this.endlessSurvivedCount,
      endlessActiveHostiles,
      endlessTotalSpawned: this.endlessTotalSpawned,
      endlessElapsedSec: Number(this.endlessElapsedSec.toFixed(1)),
      endlessRunEnded: this.endlessRunEnded,
      localStreak: this.localStreak,
      localBestStreak: this.localBestStreak,
      localMultiKill: this.localMultiKill,
      hostilesRemaining: this.hostilesRemaining,
      localRespawnTimerSec: Number(this.localRespawnTimerSec.toFixed(1)),
      lastLocalKillerCallsign: this.lastLocalKillerCallsign,
      lastLocalKillerWeapon: this.lastLocalKillerWeapon,
      lastLocalKillerDistM: this.lastLocalKillerDistM,
      waitingForHostReady: this.localClientReadyWaiting && this.phase === 'operator_select',
    };
  }
}
