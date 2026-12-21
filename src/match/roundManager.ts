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

export type GameMode = 'sandbox' | 'bomb_5v5' | 'tdm' | 'training_grounds';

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
}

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
  defuser: DefuserState;
  roster: RosterSlot[];
  killfeed: KillfeedEntry[];
  history: RoundHistoryRecord[];
  inBombSiteId: 'A' | 'B' | null;
  canPlantNow: boolean;
  canDisarmNow: boolean;
}

export interface RoundManagerCallbacks {
  onPhaseChanged?: (phase: MatchPhase, roundNumber: number, localTeam: TeamSide) => void;
  onDefuserTickAudio?: (pos: Vector3, urgency: number) => void;
  onDefuserPlantAudio?: (pos: Vector3) => void;
  onStartKillcam?: (meta: KillcamMetadata) => void;
  onRoundReset?: (roundNumber: number, localTeam: TeamSide) => void;
}

/**
 * Complete Siege Tactical Match State Machine (`5v5 Bomb`, `TDM`, `Training Grounds`, `Sandbox`):
 * Operator Select (20s / Ready skip) -> Prep Phase (45s: Drones + Reinforcements)
 * -> Action Phase (180s: Breach, Engage, 7s Defuser Plant) -> Post-Plant (45s countdown + 7s Disarm)
 * -> Round-End Killcam (6s) -> Side Swap (after Round 3) -> Match Victory (First to 4).
 */
export class TacticalRoundManager {
  public static readonly OPERATOR_SELECT_SEC = 20.0;
  public static readonly PREP_PHASE_SEC = 45.0;
  public static readonly ACTION_PHASE_SEC = 180.0;
  public static readonly POST_PLANT_SEC = 45.0;
  public static readonly PLANT_CHANNEL_SEC = 7.0;
  public static readonly DISARM_CHANNEL_SEC = 7.0;
  public static readonly KILLCAM_SEC = 4.2;
  public static readonly SIDE_SWAP_SEC = 3.5;

  private mode: GameMode = 'sandbox';
  private phase: MatchPhase = 'sandbox';
  private roundNumber = 1;
  private roundsToWin = 4;
  private sideSwapAfterRound = 3;
  private sidesSwapped = false;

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
  private readonly callbacks: RoundManagerCallbacks;

  constructor(callbacks: RoundManagerCallbacks = {}) {
    this.callbacks = callbacks;
    this.buildRosterForRound();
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
      local.maxHp = op.maxHp;
      local.hp = op.maxHp;
    }
  }

  /**
   * Launches a full 5v5 Bomb match (or TDM / Training Grounds) starting at Operator Select.
   */
  public startMatch(
    mode: GameMode,
    options?: {
      localTeam?: TeamSide;
      roundsToWin?: number;
      sideSwapAfterRound?: number;
    },
  ): void {
    this.mode = mode;
    this.roundNumber = 1;
    this.roundsToWin = options?.roundsToWin ?? 4;
    this.sideSwapAfterRound = options?.sideSwapAfterRound ?? 3;
    this.sidesSwapped = false;
    this.attackerScore = 0;
    this.defenderScore = 0;
    this.roundWinner = null;
    this.roundWinReason = null;
    this.matchWinner = null;
    this.history.length = 0;
    this.killfeed.length = 0;
    this.cumulativeStats.clear();
    this.localPlayerTeam = options?.localTeam ?? 'attacker';

    // Ensure local operator matches side
    if (OPERATORS[this.localOperatorId].team !== this.localPlayerTeam) {
      this.localOperatorId = this.localPlayerTeam === 'attacker' ? 'vulcan' : 'volt';
    }

    if (mode === 'sandbox') {
      this.buildRosterForRound();
      this.callbacks.onRoundReset?.(1, this.localPlayerTeam);
      this.transitionTo('sandbox', 0, null);
      return;
    }

    this.buildRosterForRound();
    this.resetDefuserForRound();
    this.callbacks.onRoundReset?.(1, this.localPlayerTeam);
    this.transitionTo('operator_select', TacticalRoundManager.OPERATOR_SELECT_SEC, `ROUND ${this.roundNumber} // SELECT OPERATOR`);
  }

  public returnToSandbox(): void {
    this.startMatch('sandbox', { localTeam: this.localPlayerTeam });
  }

  /** Player clicks READY in Operator Select -> jumps straight into 45s Prep Phase. */
  public confirmOperatorReady(): boolean {
    if (this.phase !== 'operator_select') return false;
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
        ? 'PREP PHASE // PILOT DRONE TO LOCATE BOMB SITES'
        : 'PREP PHASE // REINFORCE WALLS & DEPLOY GADGETS',
    );
  }

  public enterActionPhase(): void {
    this.transitionTo(
      'action_phase',
      TacticalRoundManager.ACTION_PHASE_SEC,
      this.localPlayerTeam === 'attacker'
        ? 'ACTION PHASE // BREACH & PLANT DEFUSER'
        : 'ACTION PHASE // DEFEND BOMB SITES',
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
    const atkOps: OperatorId[] = [
      this.localPlayerTeam === 'attacker' ? this.localOperatorId : 'vulcan',
      ...ATTACKER_IDS.filter((id) => id !== (this.localPlayerTeam === 'attacker' ? this.localOperatorId : 'vulcan')),
    ].slice(0, 5);
    const defOps: OperatorId[] = [
      this.localPlayerTeam === 'defender' ? this.localOperatorId : 'volt',
      ...DEFENDER_IDS.filter((id) => id !== (this.localPlayerTeam === 'defender' ? this.localOperatorId : 'volt')),
    ].slice(0, 5);

    atkOps.forEach((opId, i) => {
      const op = OPERATORS[opId];
      const isLocal = this.localPlayerTeam === 'attacker' && i === 0;
      const st = this.getOrCreateStat(this.getSquadKey('attacker', i));
      this.roster.push({
        slotId: `atk_${i}`,
        squadMemberName: this.getSquadMemberName('attacker', i, isLocal),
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
      });
    });

    defOps.forEach((opId, i) => {
      const op = OPERATORS[opId];
      const isLocal = this.localPlayerTeam === 'defender' && i === 0;
      const st = this.getOrCreateStat(this.getSquadKey('defender', i));
      this.roster.push({
        slotId: `def_${i}`,
        squadMemberName: this.getSquadMemberName('defender', i, isLocal),
        team: 'defender',
        operatorId: opId,
        callsign: op.callsign,
        isLocalPlayer: isLocal,
        alive: true,
        hp: op.maxHp,
        maxHp: op.maxHp,
        kills: st.kills,
        deaths: st.deaths,
        assists: st.assists,
      });
    });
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
    killerCallsign: string;
    killerTeam: TeamSide;
    assistCallsign?: string;
    victimSlotId?: string;
    victimTargetId?: string;
    victimCallsign: string;
    victimTeam: TeamSide;
    weaponName: string;
    headshot: boolean;
    wallbang: boolean;
    distanceM: number;
  }): void {
    this.killfeed.unshift({
      id: `kf_${++this.killfeedSeq}`,
      killer: params.killerCallsign,
      killerTeam: params.killerTeam,
      victim: params.victimCallsign,
      victimTeam: params.victimTeam,
      weaponName: params.weaponName,
      headshot: params.headshot,
      wallbang: params.wallbang,
      remainingSec: 6.5,
    });
    if (this.killfeed.length > 5) this.killfeed.pop();

    const killerSlot =
      this.roster.find((r) => r.callsign === params.killerCallsign && r.team === params.killerTeam) ??
      this.roster.find((r) => r.team === params.killerTeam && r.alive);
    if (killerSlot) {
      killerSlot.kills += 1;
      const idx = Number(killerSlot.slotId.split('_')[1] ?? 0);
      this.getOrCreateStat(this.getSquadKey(killerSlot.team, idx)).kills = killerSlot.kills;
    }

    if (params.assistCallsign) {
      const assistSlot = this.roster.find(
        (r) => r.callsign === params.assistCallsign && r.team === params.killerTeam && r !== killerSlot,
      );
      if (assistSlot) {
        assistSlot.assists += 1;
        const idx = Number(assistSlot.slotId.split('_')[1] ?? 0);
        this.getOrCreateStat(this.getSquadKey(assistSlot.team, idx)).assists = assistSlot.assists;
      }
    }

    const victimSlot = params.victimSlotId
      ? this.roster.find((r) => r.slotId === params.victimSlotId)
      : this.roster.find((r) => r.callsign === params.victimCallsign && r.team === params.victimTeam && r.alive) ??
        this.roster.find((r) => r.team === params.victimTeam && r.alive);
    if (victimSlot) {
      victimSlot.alive = false;
      victimSlot.hp = 0;
      victimSlot.deaths += 1;
      const idx = Number(victimSlot.slotId.split('_')[1] ?? 0);
      this.getOrCreateStat(this.getSquadKey(victimSlot.team, idx)).deaths = victimSlot.deaths;
    }

    this.lastKillMeta = {
      killerCallsign: params.killerCallsign,
      victimCallsign: params.victimCallsign,
      victimTargetId: params.victimTargetId,
      weaponName: params.weaponName,
      hitZone: params.headshot ? 'head' : 'torso',
      distanceM: Number(params.distanceM.toFixed(1)),
      wallbang: params.wallbang,
      roundReason: 'TEAM ELIMINATED',
    };

    if (this.phase === 'action_phase' || this.phase === 'post_plant') {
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
    source?: { killerCallsign: string; killerTeam: TeamSide; weaponName: string },
  ): { hp: number; alive: boolean } {
    const slot = this.getLocalSlot();
    if (!slot || !slot.alive) return { hp: 0, alive: false };
    slot.hp = Math.max(0, slot.hp - amount);
    if (slot.hp <= 0) {
      slot.alive = false;
      if (this.phase === 'action_phase' || this.phase === 'post_plant') {
        const oppTeam: TeamSide = slot.team === 'attacker' ? 'defender' : 'attacker';
        this.recordElimination({
          killerCallsign: source?.killerCallsign ?? (oppTeam === 'attacker' ? 'VULCAN' : 'TRIPWIRE'),
          killerTeam: source?.killerTeam ?? oppTeam,
          victimSlotId: slot.slotId,
          victimCallsign: slot.callsign,
          victimTeam: slot.team,
          weaponName: source?.weaponName ?? 'TACTICAL TRAP',
          headshot: false,
          wallbang: false,
          distanceM: 1.0,
        });
      }
    }
    return { hp: slot.hp, alive: slot.alive };
  }

  public healLocalPlayer(amount: number, maxOverheal = 145): number {
    const slot = this.getLocalSlot();
    if (!slot || !slot.alive) return 0;
    slot.hp = Math.min(maxOverheal, slot.hp + amount);
    return slot.hp;
  }

  /**
   * Evaluates player proximity to Bomb Sites A/B and updates 7s Defuser Plant / 7s Disarm channel.
   */
  public update(dt: number, playerFootPos: Vector3, holdingInteractKey: boolean): void {
    // Decay killfeed entries
    for (let i = this.killfeed.length - 1; i >= 0; i--) {
      this.killfeed[i].remainingSec -= dt;
      if (this.killfeed[i].remainingSec <= 0) this.killfeed.splice(i, 1);
    }

    // Overheal decay above maxHp (1 HP / 1.5s)
    const local = this.getLocalSlot();
    if (local && local.alive && local.hp > local.maxHp) {
      local.hp = Math.max(local.maxHp, local.hp - dt * 0.65);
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

    this.phaseTimer = Math.max(0, this.phaseTimer - dt);

    if (this.phase === 'operator_select') {
      if (this.phaseTimer <= 0) {
        this.enterPrepPhase();
      }
      return;
    }

    if (this.phase === 'prep_phase') {
      if (this.phaseTimer <= 0) {
        this.enterActionPhase();
      }
      return;
    }

    if (this.phase === 'action_phase') {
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
          this.completeDefuserPlant(this.inBombSiteId!, playerFootPos);
          return;
        }
      } else {
        this.defuser.isPlanting = false;
        this.defuser.plantProgressSec = 0;
      }

      if (this.phaseTimer <= 0 && !this.defuser.isPlanting) {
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
          this.concludeRound('defender', 'DEFUSER DISABLED');
          return;
        }
      } else {
        this.defuser.isDisarming = false;
        this.defuser.disarmProgressSec = 0;
      }

      if (this.phaseTimer <= 0 && !this.defuser.isDisarming) {
        this.concludeRound('attacker', 'DEFUSER COMPLETE — BOMB NEUTRALIZED');
      }
      return;
    }

    if (this.phase === 'round_end_killcam') {
      if (this.phaseTimer <= 0) {
        this.advanceAfterKillcam();
      }
      return;
    }

    if (this.phase === 'side_swap') {
      if (this.phaseTimer <= 0) {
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
      `${winner.toUpperCase()}S WIN ROUND ${this.roundNumber} // ${reason}`,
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
        `${this.matchWinner.toUpperCase()} VICTORY // ${this.attackerScore} - ${this.defenderScore}`,
      );
      return;
    }

    // Side Swap after Round 3!
    if (!this.sidesSwapped && this.roundNumber === this.sideSwapAfterRound) {
      this.sidesSwapped = true;
      this.localPlayerTeam = this.localPlayerTeam === 'attacker' ? 'defender' : 'attacker';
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
        `SIDE SWAP // YOU ARE NOW ${this.localPlayerTeam.toUpperCase()}`,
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
      `ROUND ${this.roundNumber} // SELECT ${this.localPlayerTeam.toUpperCase()} OPERATOR`,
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

  public getSnapshot(playerFootPos?: Vector3): MatchHudSnapshot {
    const localAlive = this.isLocalPlayerAlive();
    const opTeamMatches = OPERATORS[this.localOperatorId].team === this.localPlayerTeam;
    let canDisarmNow = false;
    if (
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
      defuser: { ...this.defuser },
      roster: this.roster.map((r) => ({ ...r })),
      killfeed: this.killfeed.map((k) => ({ ...k })),
      history: this.history.map((h) => ({ ...h })),
      inBombSiteId: this.inBombSiteId,
      canPlantNow:
        localAlive &&
        opTeamMatches &&
        this.phase === 'action_phase' &&
        this.localPlayerTeam === 'attacker' &&
        this.inBombSiteId !== null,
      canDisarmNow,
    };
  }
}
