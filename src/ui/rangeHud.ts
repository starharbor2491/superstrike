import {
  BARRELS,
  GRIPS,
  OPTICS,
  WEAPONS,
  WEAPON_IDS,
  type BarrelId,
  type GripId,
  type OpticId,
  type WeaponId,
  type WeaponLoadout,
} from '../weapons/weaponData';
import type { HitReport, WeaponHudSnapshot } from '../weapons/weaponController';
import type { FpsControllerState } from '../player/fpsController';
import {
  DEFAULT_KEYBINDS,
  KEYBIND_LABELS,
  cloneDefaultSettings,
  formatKeyCodeLabel,
  type GraphicsPreset,
  type KeybindAction,
  type PlayerSettings,
} from '../player/inputSettings';
import type { TelemetrySnapshot } from '../engine/telemetry';
import type { ExplosivesHudState } from '../destruction/explosives';
import {
  ATTACKER_IDS,
  DEFENDER_IDS,
  OPERATORS,
  SECONDARY_GADGETS,
  type OperatorId,
  type OperatorSelectionState,
  type SecondaryGadgetId,
  type TeamSide,
} from '../operators/operatorRoster';
import type { GadgetHudSnapshot } from '../gadgets/gadgetSystem';
import type { IntelHudSnapshot } from '../intel/droneAndCameras';
import type { KillcamPlaybackSnapshot } from '../match/killcam';
import type { GameMode, MatchHudSnapshot } from '../match/roundManager';
import { ALL_MAP_IDS, MAP_CATALOG, type MapId } from '../maps/mapTypes';
import type {
  P2pLobbyConfig,
  P2pSessionSnapshot,
  P2pTransportMode,
} from '../net/p2pSession';
import { ASSET_CREDITS } from './creditsData';

export type SettingsTabId = 'controls' | 'display' | 'keybinds';

export interface RangeHudCallbacks {
  onRequestLock: () => void;
  onSelectLoadout: (loadout: WeaponLoadout) => void;
  onChangeSettings: (settings: PlayerSettings) => void;
  onChangeDummyArmor: (hp: 100 | 110 | 125) => void;
  onDrawerToggle: (open: boolean) => void;
  onSelectOperator?: (
    operatorId: OperatorId,
    primaryWeaponId?: WeaponId,
    secondaryGadgetId?: SecondaryGadgetId,
  ) => void;
  onSelectPrimaryAttachment?: (
    kind: 'optic' | 'barrel' | 'grip',
    value: OpticId | BarrelId | GripId,
  ) => void;
  onConfirmOperatorReady?: () => void;
  onStartBombMatch?: () => void;
  onStartGameMode?: (mode: GameMode) => void;
  onMainMenuPlay?: (mode: GameMode, mapId: MapId, side: TeamSide) => void;
  onSkipPrepPhase?: () => void;
  onReturnToSandbox?: () => void;
  onSelectCameraId?: (camId: string) => void;
  onSelectMap?: (mapId: MapId, sitePairIndex?: number) => void;
  onP2pCreateRoom?: (transport: P2pTransportMode) => void;
  onP2pJoinRoom?: (roomCode: string, transport: P2pTransportMode) => void;
  onP2pLeaveRoom?: () => void;
  onP2pToggleTeam?: () => void;
  onP2pUpdateConfig?: (patch: Partial<P2pLobbyConfig>) => void;
  onP2pLaunchMatch?: () => void;
}

export interface FriendlyIffMarker {
  id: string;
  callsign: string;
  hp: number;
  maxHp: number;
  distanceM: number;
  screenX: number;
  screenY: number;
}

export interface ObjectiveHudMarker {
  id: string;
  badge: string;
  label: string;
  kind: 'site' | 'defuser' | 'approach';
  screenX: number;
  screenY: number;
  onScreen: boolean;
  offscreenAngleDeg?: number;
  distanceM: number;
  floorDelta: 'same' | 'above' | 'below';
  floorLabel: string;
}

export interface MinimapHudData {
  playerX: number;
  playerZ: number;
  playerYawRad: number;
  playerFloor: string;
  rooms: Array<{
    name: string;
    floor: string;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }>;
  allies: Array<{ x: number; z: number; floor: string }>;
  enemies: Array<{ x: number; z: number; floor: string; scanned: boolean }>;
  sites: Array<{ id: 'A' | 'B'; x: number; z: number; floor: string; discovered: boolean }>;
  defuser?: { x: number; z: number; floor: string } | null;
  localTeam: TeamSide;
  mode: GameMode;
}

export interface M4HudFrameData {
  match: MatchHudSnapshot;
  gadgets: GadgetHudSnapshot;
  intel: IntelHudSnapshot;
  killcam: KillcamPlaybackSnapshot;
  calloutName: string;
  calloutFloor: string;
  operatorSelection: OperatorSelectionState;
  reinforcePrompt?: string | null;
  mapName?: string;
  friendlyMarkers?: FriendlyIffMarker[];
  objectiveMarkers?: ObjectiveHudMarker[];
  minimap?: MinimapHudData;
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatCompassHeading(yawRad: number): string {
  // Right-handed: yaw=0 faces -Z (North = 000 deg), turning right (negative yaw) heads East (090 deg)
  let deg = Math.round(((-yawRad * 180) / Math.PI) % 360);
  if (deg < 0) deg += 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = dirs[Math.round(deg / 45) % 8];
  return `${cardinal.padEnd(2, ' ')} ${deg.toString().padStart(3, '0')}°`;
}

function renderStanceSvg(stance: string, leanDir: number, isRappelling: boolean): string {
  const tilt = leanDir < 0 ? 'transform="rotate(-11 16 26)"' : leanDir > 0 ? 'transform="rotate(11 16 26)"' : '';
  if (isRappelling) {
    return `<svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="16" y1="2" x2="16" y2="30" stroke-dasharray="3 3" opacity="0.55"/><circle cx="16" cy="9" r="3.2" fill="currentColor" stroke="none"/><path d="M16 13v7l-5 5M16 20l5 5M11 16l10 0"/></svg>`;
  }
  if (stance === 'prone') {
    return `<svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="25" cy="19" r="2.8" fill="currentColor" stroke="none"/><path d="M5 23h17l3-3M9 23l-4 2M18 22l4 2"/></svg>`;
  }
  if (stance === 'crouched' || stance === 'crouch') {
    return `<svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><g ${tilt}><circle cx="16" cy="10" r="3" fill="currentColor" stroke="none"/><path d="M16 14l-1 6 5 3-1 5M15 20l-4 4 1 4M12 16h8"/></g></svg>`;
  }
  return `<svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><g ${tilt}><circle cx="16" cy="6.5" r="3.1" fill="currentColor" stroke="none"/><path d="M16 10.5v9.5l-3.5 9M16 20l3.5 9M11 14l5-1 5 1"/></g></svg>`;
}

function renderSlotIconSvg(kind: 'primary' | 'shield' | 'secondary' | 'gadget' | 'throwable' | 'drone' | 'cam' | 'breach' | 'reinf'): string {
  switch (kind) {
    case 'shield':
      return `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 2.5h10v6.2c0 2.6-2.2 4.4-5 5.4-2.8-1-5-2.8-5-5.4V2.5z"/><rect x="5" y="4.5" width="6" height="2.4" fill="currentColor" stroke="none"/></svg>`;
    case 'primary':
      return `<svg viewBox="0 0 24 14" width="20" height="12" fill="currentColor"><path d="M1 6h14l2-1.5h5v2h-4l-1.5 1H14v3h-2V8H8l-1.5 3H4.5L6 8H1z"/></svg>`;
    case 'secondary':
      return `<svg viewBox="0 0 20 14" width="16" height="12" fill="currentColor"><path d="M3 4h13v3H9l-1.5 5H5l1.5-5H3z"/></svg>`;
    case 'throwable':
      return `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="8" cy="10" r="4.5"/><path d="M6 5.5V3h4v2.5M10 3l2.5 1.5"/></svg>`;
    case 'drone':
      return `<svg viewBox="0 0 20 14" width="16" height="12" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="4.5" cy="8.5" r="3"/><circle cx="15.5" cy="8.5" r="3"/><rect x="7.5" y="5" width="5" height="5" fill="currentColor" stroke="none"/></svg>`;
    case 'cam':
      return `<svg viewBox="0 0 18 14" width="15" height="12" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="9" cy="7" r="4.5"/><circle cx="9" cy="7" r="1.6" fill="currentColor" stroke="none"/></svg>`;
    case 'breach':
      return `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="2.5" width="10" height="11" rx="1"/><path d="M5.5 6h5M5.5 9.5h5"/></svg>`;
    case 'reinf':
      return `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 2.5h10v11H3zM6.5 2.5v11M9.5 2.5v11"/></svg>`;
    default:
      return `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><polygon points="8,1.8 14,5.5 14,10.5 8,14.2 2,10.5 2,5.5"/><circle cx="8" cy="8" r="1.8" fill="currentColor" stroke="none"/></svg>`;
  }
}

function renderRatingPips(value: number, max = 3): string {
  let out = '';
  for (let i = 1; i <= max; i++) {
    out += `<span class="op-pip ${i <= value ? 'filled' : ''}"></span>`;
  }
  return out;
}

export class RangeHud {
  private readonly hudRoot: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly callbacks: RangeHudCallbacks;

  private loadout: WeaponLoadout;
  private settings: PlayerSettings;
  private dummyArmorHp: 100 | 110 | 125 = 110;
  private drawerOpen = false;
  private opSelectOpen = false;
  private p2pLobbyOpen = false;
  private mainMenuOpen = false;
  private pauseMenuOpen = false;
  private mainMenuMapId: MapId = 'suburban_compound';
  private mainMenuSide: TeamSide = 'attacker';
  private launchLoading = false;
  private launchLoadingMapName = '';
  private settingsOpen = false;
  private settingsTab: SettingsTabId = 'controls';
  private capturingKeybindAction: KeybindAction | null = null;
  private scoreboardOpen = false;
  private creditsOpen = false;
  private suppressEngageHint = false;
  private lastCamMode: 'fps' | 'drone' | 'cctv' | 'killcam' = 'fps';
  private p2pTransport: P2pTransportMode =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? 'local_webrtc'
      : 'nostr';
  private p2pSnap: P2pSessionSnapshot | null = null;

  private selectedOperatorId: OperatorId = 'vulcan';
  private selectedPrimaryId: WeaponId = 'm4_cqb';
  private selectedPrimaryLoadout: WeaponLoadout = {
    weaponId: 'm4_cqb',
    ...WEAPONS.m4_cqb.defaultAttachments,
  };
  private selectedSecondaryGadgetId: SecondaryGadgetId = 'smoke';
  private currentMapId: MapId = 'firing_range';
  private currentSitePairIndex = 0;
  private opSelectTimerEl: HTMLElement | null = null;
  private latestMatchSnap: MatchHudSnapshot | null = null;

  // Base M1-M3 HUD elements
  private topLeftTitleEl!: HTMLElement;
  private topLeftSubEl!: HTMLElement;
  private opChipRowEl!: HTMLElement;
  private crosshairEl!: HTMLElement;
  private hitmarkerEl!: HTMLElement;
  private hitReadoutEl!: HTMLElement;
  private promptEl!: HTMLElement;
  private stanceBoxEl!: HTMLElement;
  private stanceSvgEl!: HTMLElement;
  private stanceLabelEl!: HTMLElement;
  private stanceSubEl!: HTMLElement;
  private hpTextEl!: HTMLElement;
  private hpFillEl!: HTMLElement;
  private weaponBoxEl!: HTMLElement;
  private ammoMagEl!: HTMLElement;
  private ammoResEl!: HTMLElement;
  private weaponNameEl!: HTMLElement;
  private weaponMetaEl!: HTMLElement;
  private reloadBarEl!: HTMLElement;
  private reloadFillEl!: HTMLElement;
  private telemetryEl!: HTMLElement;
  private lockHintEl!: HTMLElement;
  private drawerBackdropEl!: HTMLElement;
  private gadgetsEl!: HTMLElement;
  private statusBannerEl!: HTMLElement;

  // M4/M6 HUD elements
  private matchBarEl!: HTMLElement;
  private objectivePillEl!: HTMLElement;
  private compassEl!: HTMLElement;
  private compassHeadingEl!: HTMLElement;
  private compassFloorEl!: HTMLElement;
  private compassCalloutEl!: HTMLElement;
  private defuserChannelEl!: HTMLElement;
  private defuserChannelTitleEl!: HTMLElement;
  private defuserChannelPctEl!: HTMLElement;
  private defuserChannelFillEl!: HTMLElement;
  private killfeedEl!: HTMLElement;
  private fxFlashEl!: HTMLElement;
  private fxConcussEl!: HTMLElement;
  private fxBioEl!: HTMLElement;
  private fxBioHudEl!: HTMLElement;
  private fxBioPingsEl!: HTMLElement;
  private fxDamageRingEl!: HTMLElement;
  private fxLowHpEl!: HTMLElement;
  private iffLayerEl!: HTMLElement;
  private objectivesLayerEl!: HTMLElement;
  private pingsLayerEl!: HTMLElement;
  private minimapWrapEl!: HTMLElement;
  private minimapCanvasEl!: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private minimapFloorEl!: HTMLElement;
  private killBannerEl!: HTMLElement;
  private intelOverlayEl!: HTMLElement;
  private intelHeaderEl!: HTMLElement;
  private intelStaticEl!: HTMLElement;
  private intelStaticTitleEl!: HTMLElement;
  private intelStaticSubEl!: HTMLElement;
  private intelCamTabsEl!: HTMLElement;
  private intelControlsEl!: HTMLElement;
  private intelDeployBtnEl!: HTMLButtonElement;
  private killcamOverlayEl!: HTMLElement;
  private killcamReticleEl!: HTMLElement;
  private killcamMainEl!: HTMLElement;
  private killcamSubEl!: HTMLElement;
  private killcamFillEl!: HTMLElement;
  private eliminatedBannerEl!: HTMLElement;
  private eliminatedTitleEl!: HTMLElement;
  private eliminatedSubEl!: HTMLElement;

  // M4/M6/M7 Modal elements
  private mainMenuBackdropEl!: HTMLElement;
  private mainMenuPanelEl!: HTMLElement;
  private pauseBackdropEl!: HTMLElement;
  private pausePanelEl!: HTMLElement;
  private settingsBackdropEl!: HTMLElement;
  private settingsPanelEl!: HTMLElement;
  private scoreboardBackdropEl!: HTMLElement;
  private scoreboardPanelEl!: HTMLElement;
  private creditsBackdropEl!: HTMLElement;
  private creditsPanelEl!: HTMLElement;
  private opSelectBackdropEl!: HTMLElement;
  private opSelectPanelEl!: HTMLElement;
  private matchEventBackdropEl!: HTMLElement;
  private matchEventPanelEl!: HTMLElement;
  private p2pBackdropEl!: HTMLElement;
  private p2pPanelEl!: HTMLElement;
  private mapTransitionEl!: HTMLElement;
  private mapTransitionTitleEl!: HTMLElement;
  private mapTransitionSubEl!: HTMLElement;

  // Memoization keys for zero DOM churn
  private lastGadgetsMarkup = '';
  private lastMatchBarMarkup = '';
  private lastKillfeedMarkup = '';
  private lastIffMarkup = '';
  private lastObjectivesMarkup = '';
  private lastPingsMarkup = '';
  private lastBioPingsMarkup = '';
  private lastIntelTabsMarkup = '';
  private lastOpChipMarkup = '';
  private lastStanceSvgKey = '';
  private lastMatchEventKey = '';
  private lastScoreboardKey = '';
  private lastAutoOpSelectRound = -1;
  private hasEnteredLivePlay = false;

  private hitmarkerTimer = 0;
  private hitReadoutTimer = 0;
  private killBannerTimer = 0;
  private damageIndicatorTimer = 0;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(
    hudRoot: HTMLElement,
    uiRoot: HTMLElement,
    initialLoadout: WeaponLoadout,
    initialSettings: PlayerSettings,
    callbacks: RangeHudCallbacks,
  ) {
    this.hudRoot = hudRoot;
    this.uiRoot = uiRoot;
    this.loadout = { ...initialLoadout };
    this.settings = {
      ...initialSettings,
      keybinds: { ...DEFAULT_KEYBINDS, ...initialSettings.keybinds },
    };
    this.callbacks = callbacks;

    this.mountHud();
    this.mountModals();

    this.onKeyDownBound = (e: KeyboardEvent) => {
      // Active keybind rebind capture inside Settings -> Keybinds tab
      if (this.settingsOpen && this.capturingKeybindAction) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape') {
          this.capturingKeybindAction = null;
          this.renderSettingsContents();
          return;
        }
        const targetAction = this.capturingKeybindAction;
        const prevCode = this.settings.keybinds[targetAction];
        const nextKeybinds = { ...this.settings.keybinds };
        for (const action of Object.keys(nextKeybinds) as KeybindAction[]) {
          if (action !== targetAction && nextKeybinds[action] === e.code) {
            nextKeybinds[action] = prevCode;
          }
        }
        nextKeybinds[targetAction] = e.code;
        this.settings = { ...this.settings, keybinds: nextKeybinds };
        this.capturingKeybindAction = null;
        this.callbacks.onChangeSettings({
          ...this.settings,
          keybinds: { ...this.settings.keybinds },
        });
        this.renderSettingsContents();
        return;
      }

      // Never intercept typing inside P2P room code input box!
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        if (e.code === 'Escape' && this.p2pLobbyOpen) {
          this.setP2pLobbyOpen(false);
        }
        return;
      }

      const kb = this.settings.keybinds;

      if (e.code === 'Tab') {
        e.preventDefault();
        if (this.mainMenuOpen || this.settingsOpen || this.creditsOpen) return;
        if (this.opSelectOpen && this.latestMatchSnap?.phase === 'operator_select') {
          return;
        }
        if (this.pauseMenuOpen) this.setPauseMenuOpen(false);
        if (this.opSelectOpen) this.setOperatorSelectOpen(false);
        if (this.p2pLobbyOpen) this.setP2pLobbyOpen(false);
        if (this.scoreboardOpen) this.setScoreboardOpen(false);
        this.setDrawerOpen(!this.drawerOpen);
      } else if (e.code === kb.operators && !e.repeat) {
        if (this.settingsOpen || this.creditsOpen) return;
        const inActiveMatchRound =
          this.latestMatchSnap !== null &&
          this.latestMatchSnap.mode !== 'sandbox' &&
          this.latestMatchSnap.phase !== 'operator_select';
        if (inActiveMatchRound) return;
        if (this.pauseMenuOpen) this.setPauseMenuOpen(false);
        if (this.drawerOpen) this.setDrawerOpen(false);
        if (this.p2pLobbyOpen) this.setP2pLobbyOpen(false);
        if (this.scoreboardOpen) this.setScoreboardOpen(false);
        this.setOperatorSelectOpen(!this.opSelectOpen);
      } else if (e.code === kb.p2pLobby && !e.repeat) {
        if (this.settingsOpen || this.creditsOpen) return;
        if (this.opSelectOpen && this.latestMatchSnap?.phase === 'operator_select') return;
        if (this.pauseMenuOpen) this.setPauseMenuOpen(false);
        if (this.drawerOpen) this.setDrawerOpen(false);
        if (this.opSelectOpen) this.setOperatorSelectOpen(false);
        if (this.scoreboardOpen) this.setScoreboardOpen(false);
        this.setP2pLobbyOpen(!this.p2pLobbyOpen);
      } else if (
        (e.code === kb.scoreboard ||
          (e.code === 'Backquote' && !Object.values(kb).includes('Backquote'))) &&
        !e.repeat
      ) {
        if (this.mainMenuOpen || this.settingsOpen || this.creditsOpen) return;
        if (this.opSelectOpen && this.latestMatchSnap?.phase === 'operator_select') return;
        if (this.pauseMenuOpen) this.setPauseMenuOpen(false);
        if (this.drawerOpen) this.setDrawerOpen(false);
        if (this.p2pLobbyOpen) this.setP2pLobbyOpen(false);
        this.setScoreboardOpen(!this.scoreboardOpen);
      } else if (e.code === 'Escape') {
        if (this.creditsOpen) {
          this.setCreditsOpen(false);
          e.stopImmediatePropagation();
        } else if (this.settingsOpen) {
          this.setSettingsOpen(false);
          e.stopImmediatePropagation();
        } else if (this.scoreboardOpen) {
          this.setScoreboardOpen(false);
          e.stopImmediatePropagation();
        } else if (this.drawerOpen) {
          this.setDrawerOpen(false);
          e.stopImmediatePropagation();
        } else if (this.p2pLobbyOpen) {
          this.setP2pLobbyOpen(false);
          e.stopImmediatePropagation();
        } else if (this.opSelectOpen && this.latestMatchSnap?.phase !== 'operator_select') {
          this.setOperatorSelectOpen(false);
          e.stopImmediatePropagation();
        } else if (this.opSelectOpen && this.latestMatchSnap?.phase === 'operator_select') {
          // Never trap the player inside mandatory round operator_select; ESC toggles Pause Menu cleanly!
          this.setPauseMenuOpen(!this.pauseMenuOpen);
          e.stopImmediatePropagation();
        } else if (this.pauseMenuOpen) {
          this.setPauseMenuOpen(false);
          e.stopImmediatePropagation();
        } else if (this.mainMenuOpen) {
          if (this.hasEnteredLivePlay) {
            this.setMainMenuOpen(false);
          }
          e.stopImmediatePropagation();
        } else if (this.lastCamMode === 'fps' && !this.matchEventBackdropEl.classList.contains('open')) {
          this.setPauseMenuOpen(true);
          e.stopImmediatePropagation();
        }
      }
    };
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  private mountHud(): void {
    this.hudRoot.innerHTML = `
      <div class="hud-top-left">
        <div class="title" id="hud-top-title">FIRING RANGE</div>
        <div class="sub" id="hud-top-sub"></div>
        <div class="op-chip-row" id="hud-op-chip-row"></div>
      </div>

      <div class="hud-minimap-wrap" id="hud-minimap-wrap">
        <canvas id="hud-minimap-canvas" width="146" height="146"></canvas>
        <div class="minimap-floor-badge" id="hud-minimap-floor">1F</div>
        <div class="minimap-scale-badge">TAC-MAP</div>
      </div>

      <div class="hud-match-bar" id="hud-match-bar"></div>
      <div class="hud-objective-pill" id="hud-objective-pill"></div>
      <div class="hud-telemetry" id="hud-telemetry-box"></div>
      <div class="hud-killfeed" id="hud-killfeed"></div>

      <div class="crosshair" id="hud-crosshair">
        <span class="tick tick-top"></span>
        <span class="tick tick-bottom"></span>
        <span class="tick tick-left"></span>
        <span class="tick tick-right"></span>
        <span class="center-dot"></span>
      </div>
      <div class="hitmarker" id="hud-hitmarker"></div>
      <div class="hit-readout" id="hud-hit-readout"></div>
      <div class="hud-kill-banner" id="hud-kill-banner"></div>

      <div class="defuser-channel" id="hud-defuser-channel">
        <div class="ch-label">
          <span id="hud-defuser-ch-title">PLANTING DEFUSER</span>
          <span id="hud-defuser-ch-pct">0%</span>
        </div>
        <div class="ch-track"><div class="ch-fill" id="hud-defuser-ch-fill"></div></div>
      </div>

      <div class="action-prompt" id="hud-action-prompt"></div>
      <div class="breach-banner" id="hud-breach-banner"></div>

      <div class="hud-compass" id="hud-compass">
        <span class="compass-heading" id="hud-compass-heading">N 000°</span>
        <span class="compass-sep">·</span>
        <span class="compass-floor" id="hud-compass-floor">1F</span>
        <span class="compass-callout" id="hud-compass-callout">FIRING RANGE HALL</span>
      </div>

      <div class="hud-stance" id="hud-stance-box">
        <div class="stance-svg" id="hud-stance-svg"></div>
        <div class="stance-vital">
          <div class="stance-hp-top">
            <span class="hud-hp-num" id="hud-hp-text">110</span>
            <span class="stance-label" id="hud-stance-label">STANDING</span>
          </div>
          <div class="hud-hp-bar"><div class="hud-hp-fill" id="hud-hp-fill"></div></div>
          <div class="stance-sub" id="hud-stance-sub">CENTER</div>
        </div>
      </div>

      <div class="hud-gadgets" id="hud-gadgets-strip"></div>

      <div class="hud-weapon" id="hud-weapon-box">
        <div class="ammo-row">
          <span class="ammo-mag" id="hud-ammo-mag">31</span>
          <span class="ammo-res" id="hud-ammo-res">/ 180</span>
        </div>
        <div class="weapon-name" id="hud-weapon-name">M4-CQB</div>
        <div class="weapon-meta" id="hud-weapon-meta">5.56x45mm · HOLO · FLASH HIDER</div>
        <div class="reload-bar" id="hud-reload-bar"><div class="fill" id="hud-reload-fill"></div></div>
      </div>

      <div class="hud-objectives-layer" id="hud-objectives-layer"></div>
      <div class="hud-iff-layer" id="hud-iff-layer"></div>
      <div class="hud-pings-layer" id="hud-pings-layer"></div>
      <div class="fx-low-hp-vignette" id="hud-fx-low-hp"></div>
      <div class="fx-damage-ring" id="hud-fx-damage-ring"><div class="fx-damage-arc"></div></div>
      <div class="fx-flash-overlay" id="hud-fx-flash"></div>
      <div class="fx-concuss-overlay" id="hud-fx-concuss"></div>
      <div class="fx-bioscanner-overlay" id="hud-fx-bio">
        <div class="fx-bioscanner-hud" id="hud-fx-bio-label">PULSEWAVE BIO-SCANNER · ACTIVE</div>
        <div class="fx-bio-pings" id="hud-fx-bio-pings"></div>
      </div>

      <div class="intel-overlay" id="hud-intel-overlay">
        <div class="intel-frame-corner tl"></div>
        <div class="intel-frame-corner tr"></div>
        <div class="intel-frame-corner bl"></div>
        <div class="intel-frame-corner br"></div>
        <div class="intel-header-pill" id="hud-intel-header">LIVE FEED</div>
        <div class="intel-static-veil" id="hud-intel-static">
          <div class="intel-static-card">
            <h3 id="hud-intel-static-title">SIGNAL LOST</h3>
            <p id="hud-intel-static-sub">INTERFERENCE DETECTED</p>
          </div>
        </div>
        <div class="intel-footer-bar">
          <button type="button" class="intel-deploy-btn" id="hud-intel-deploy-btn">DEPLOY TO ACTION <span class="intel-keycap">ENTER</span></button>
          <div class="intel-cam-tabs" id="hud-intel-cam-tabs"></div>
          <div class="intel-controls-hint" id="hud-intel-controls">
            [WASD] DRIVE · [SPACE] JUMP · [X] SCAN · [7] EXIT DRONE
          </div>
        </div>
      </div>

      <div class="killcam-overlay" id="hud-killcam-overlay">
        <div class="killcam-top-tag">FINAL KILLCAM</div>
        <div class="killcam-reticle" id="hud-killcam-reticle"></div>
        <div class="killcam-card">
          <div class="kc-main" id="hud-killcam-main">VULCAN · M4-CQB · DEFENDER</div>
          <div class="kc-sub" id="hud-killcam-sub">HEADSHOT · 15.0M · ROUND WIN</div>
          <div class="kc-track"><div class="kc-fill" id="hud-killcam-fill"></div></div>
        </div>
      </div>

      <div class="hud-eliminated-banner" id="hud-eliminated-banner">
        <div class="elim-title" id="hud-elim-title">ELIMINATED</div>
        <div class="elim-sub" id="hud-elim-sub">SPECTATING · PRESS [7] DRONE OR [8] CAMS</div>
      </div>
    `;

    this.topLeftTitleEl = document.getElementById('hud-top-title')!;
    this.topLeftSubEl = document.getElementById('hud-top-sub')!;
    this.opChipRowEl = document.getElementById('hud-op-chip-row')!;
    this.minimapWrapEl = document.getElementById('hud-minimap-wrap')!;
    this.minimapCanvasEl = document.getElementById('hud-minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = this.minimapCanvasEl.getContext('2d');
    this.minimapFloorEl = document.getElementById('hud-minimap-floor')!;
    this.matchBarEl = document.getElementById('hud-match-bar')!;
    this.objectivePillEl = document.getElementById('hud-objective-pill')!;
    this.crosshairEl = document.getElementById('hud-crosshair')!;
    this.hitmarkerEl = document.getElementById('hud-hitmarker')!;
    this.hitReadoutEl = document.getElementById('hud-hit-readout')!;
    this.killBannerEl = document.getElementById('hud-kill-banner')!;
    this.promptEl = document.getElementById('hud-action-prompt')!;
    this.stanceBoxEl = document.getElementById('hud-stance-box')!;
    this.stanceSvgEl = document.getElementById('hud-stance-svg')!;
    this.stanceLabelEl = document.getElementById('hud-stance-label')!;
    this.stanceSubEl = document.getElementById('hud-stance-sub')!;
    this.hpTextEl = document.getElementById('hud-hp-text')!;
    this.hpFillEl = document.getElementById('hud-hp-fill')!;
    this.weaponBoxEl = document.getElementById('hud-weapon-box')!;
    this.ammoMagEl = document.getElementById('hud-ammo-mag')!;
    this.ammoResEl = document.getElementById('hud-ammo-res')!;
    this.weaponNameEl = document.getElementById('hud-weapon-name')!;
    this.weaponMetaEl = document.getElementById('hud-weapon-meta')!;
    this.reloadBarEl = document.getElementById('hud-reload-bar')!;
    this.reloadFillEl = document.getElementById('hud-reload-fill')!;
    this.telemetryEl = document.getElementById('hud-telemetry-box')!;
    this.gadgetsEl = document.getElementById('hud-gadgets-strip')!;
    this.statusBannerEl = document.getElementById('hud-breach-banner')!;

    this.compassEl = document.getElementById('hud-compass')!;
    this.compassHeadingEl = document.getElementById('hud-compass-heading')!;
    this.compassFloorEl = document.getElementById('hud-compass-floor')!;
    this.compassCalloutEl = document.getElementById('hud-compass-callout')!;
    this.defuserChannelEl = document.getElementById('hud-defuser-channel')!;
    this.defuserChannelTitleEl = document.getElementById('hud-defuser-ch-title')!;
    this.defuserChannelPctEl = document.getElementById('hud-defuser-ch-pct')!;
    this.defuserChannelFillEl = document.getElementById('hud-defuser-ch-fill')!;
    this.killfeedEl = document.getElementById('hud-killfeed')!;
    this.fxFlashEl = document.getElementById('hud-fx-flash')!;
    this.fxConcussEl = document.getElementById('hud-fx-concuss')!;
    this.fxBioEl = document.getElementById('hud-fx-bio')!;
    this.fxBioHudEl = document.getElementById('hud-fx-bio-label')!;
    this.fxBioPingsEl = document.getElementById('hud-fx-bio-pings')!;
    this.fxDamageRingEl = document.getElementById('hud-fx-damage-ring')!;
    this.fxLowHpEl = document.getElementById('hud-fx-low-hp')!;
    this.objectivesLayerEl = document.getElementById('hud-objectives-layer')!;
    this.iffLayerEl = document.getElementById('hud-iff-layer')!;
    this.pingsLayerEl = document.getElementById('hud-pings-layer')!;
    this.intelOverlayEl = document.getElementById('hud-intel-overlay')!;
    this.intelHeaderEl = document.getElementById('hud-intel-header')!;
    this.intelStaticEl = document.getElementById('hud-intel-static')!;
    this.intelStaticTitleEl = document.getElementById('hud-intel-static-title')!;
    this.intelStaticSubEl = document.getElementById('hud-intel-static-sub')!;
    this.intelCamTabsEl = document.getElementById('hud-intel-cam-tabs')!;
    this.intelCamTabsEl.addEventListener('click', (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-cam-id]');
      const camId = target?.dataset.camId;
      if (camId) {
        this.callbacks.onSelectCameraId?.(camId);
      }
    });
    this.intelControlsEl = document.getElementById('hud-intel-controls')!;
    this.intelDeployBtnEl = document.getElementById('hud-intel-deploy-btn') as HTMLButtonElement;
    this.intelDeployBtnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onSkipPrepPhase?.();
    });
    this.killcamOverlayEl = document.getElementById('hud-killcam-overlay')!;
    this.killcamReticleEl = document.getElementById('hud-killcam-reticle')!;
    this.killcamMainEl = document.getElementById('hud-killcam-main')!;
    this.killcamSubEl = document.getElementById('hud-killcam-sub')!;
    this.killcamFillEl = document.getElementById('hud-killcam-fill')!;
    this.eliminatedBannerEl = document.getElementById('hud-eliminated-banner')!;
    this.eliminatedTitleEl = document.getElementById('hud-elim-title')!;
    this.eliminatedSubEl = document.getElementById('hud-elim-sub')!;
  }

  private mountModals(): void {
    this.uiRoot.innerHTML = `
      <div class="lock-hint" id="ui-lock-hint">CLICK TO PLAY &nbsp;·&nbsp; <span class="lh-key">ESC</span> MENU</div>
      <div class="main-menu-backdrop" id="ui-main-menu-backdrop">
        <div class="main-menu-shell" id="ui-main-menu-panel"></div>
      </div>
      <div class="pause-backdrop" id="ui-pause-backdrop">
        <div class="pause-panel" id="ui-pause-panel"></div>
      </div>
      <div class="drawer-backdrop" id="ui-drawer-backdrop">
        <div class="drawer-panel" id="ui-drawer-panel"></div>
      </div>
      <div class="modal-backdrop" id="ui-opselect-backdrop">
        <div class="opselect-panel" id="ui-opselect-panel"></div>
      </div>
      <div class="modal-backdrop" id="ui-p2p-backdrop">
        <div class="p2p-lobby-panel" id="ui-p2p-panel"></div>
      </div>
      <div class="modal-backdrop" id="ui-scoreboard-backdrop">
        <div class="scoreboard-panel" id="ui-scoreboard-panel"></div>
      </div>
      <div class="modal-backdrop modal-top" id="ui-settings-backdrop">
        <div class="settings-panel" id="ui-settings-panel"></div>
      </div>
      <div class="modal-backdrop modal-top" id="ui-credits-backdrop">
        <div class="credits-panel" id="ui-credits-panel"></div>
      </div>
      <div class="modal-backdrop" id="ui-match-event-backdrop">
        <div class="match-event-panel" id="ui-match-event-panel"></div>
      </div>
      <div class="map-transition-overlay" id="ui-map-transition" role="status" aria-live="polite">
        <div class="mt-card">
          <div class="mt-kicker">TACTICAL DEPLOYMENT</div>
          <div class="mt-title" id="ui-mt-title">LOADING OPERATION</div>
          <div class="mt-bar"><div class="mt-bar-fill"></div></div>
          <div class="mt-sub" id="ui-mt-sub">LOADING TACTICAL GEOMETRY &amp; NAVMESH...</div>
        </div>
      </div>
    `;

    this.lockHintEl = document.getElementById('ui-lock-hint')!;
    this.mainMenuBackdropEl = document.getElementById('ui-main-menu-backdrop')!;
    this.mainMenuPanelEl = document.getElementById('ui-main-menu-panel')!;
    this.pauseBackdropEl = document.getElementById('ui-pause-backdrop')!;
    this.pausePanelEl = document.getElementById('ui-pause-panel')!;
    this.drawerBackdropEl = document.getElementById('ui-drawer-backdrop')!;
    this.opSelectBackdropEl = document.getElementById('ui-opselect-backdrop')!;
    this.opSelectPanelEl = document.getElementById('ui-opselect-panel')!;
    this.p2pBackdropEl = document.getElementById('ui-p2p-backdrop')!;
    this.p2pPanelEl = document.getElementById('ui-p2p-panel')!;
    this.scoreboardBackdropEl = document.getElementById('ui-scoreboard-backdrop')!;
    this.scoreboardPanelEl = document.getElementById('ui-scoreboard-panel')!;
    this.settingsBackdropEl = document.getElementById('ui-settings-backdrop')!;
    this.settingsPanelEl = document.getElementById('ui-settings-panel')!;
    this.creditsBackdropEl = document.getElementById('ui-credits-backdrop')!;
    this.creditsPanelEl = document.getElementById('ui-credits-panel')!;
    this.matchEventBackdropEl = document.getElementById('ui-match-event-backdrop')!;
    this.matchEventPanelEl = document.getElementById('ui-match-event-panel')!;
    this.mapTransitionEl = document.getElementById('ui-map-transition')!;
    this.mapTransitionTitleEl = document.getElementById('ui-mt-title')!;
    this.mapTransitionSubEl = document.getElementById('ui-mt-sub')!;

    this.lockHintEl.addEventListener('click', () => {
      if (!this.isAnyModalOpen()) {
        this.callbacks.onRequestLock();
      }
    });

    this.renderMainMenuContents();
    this.renderPauseMenuContents();
    this.renderDrawerContents();
    this.renderOperatorSelectContents();
    this.renderP2pLobbyContents();
    this.renderSettingsContents();
    this.renderCreditsContents();
    this.syncTelemetryVisibility();
  }

  private syncTelemetryVisibility(): void {
    if (this.telemetryEl) {
      this.telemetryEl.style.display = this.settings.showPerformanceOverlay ? 'block' : 'none';
    }
  }

  public syncLoadout(loadout: WeaponLoadout): void {
    const weaponChanged = this.loadout.weaponId !== loadout.weaponId;
    this.loadout = { ...loadout };
    if (weaponChanged && this.hitReadoutEl) {
      this.hitReadoutTimer = 0;
      this.hitReadoutEl.classList.remove('visible', 'headshot');
    }
    if (this.drawerOpen) {
      this.renderDrawerContents();
    }
  }

  public syncSettings(next: PlayerSettings): void {
    this.settings = {
      ...next,
      keybinds: { ...DEFAULT_KEYBINDS, ...next.keybinds },
    };
    this.updateLockHintText();
    this.syncTelemetryVisibility();
    this.renderPauseMenuContents();
    if (this.settingsOpen) {
      this.renderSettingsContents();
    }
    if (this.drawerOpen) {
      this.renderDrawerContents();
    }
  }

  private updateLockHintText(): void {
    this.lockHintEl.innerHTML =
      `CLICK TO PLAY &nbsp;·&nbsp; <span class="lh-key">ESC</span> PAUSE &nbsp;·&nbsp; <span class="lh-key">TAB</span> LOADOUT`;
  }

  public syncOperatorSelection(sel: OperatorSelectionState): void {
    const opChanged = this.selectedOperatorId !== sel.operatorId;
    this.selectedOperatorId = sel.operatorId;
    this.selectedPrimaryId = sel.primaryLoadout.weaponId;
    this.selectedPrimaryLoadout = { ...sel.primaryLoadout };
    this.selectedSecondaryGadgetId = sel.secondaryGadget;
    if (opChanged) {
      this.hitReadoutTimer = 0;
      this.killBannerTimer = 0;
      this.hitReadoutEl?.classList.remove('visible', 'headshot');
      this.killBannerEl?.classList.remove('visible', 'headshot');
    }
    const op = OPERATORS[sel.operatorId];
    const chipMarkup =
      `<span class="op-badge ${op.team}">${op.callsign}</span>` +
      `<span class="op-role-meta">${op.armor}A/${op.speed}S</span>`;
    if (this.opChipRowEl && chipMarkup !== this.lastOpChipMarkup) {
      this.lastOpChipMarkup = chipMarkup;
      this.opChipRowEl.innerHTML = chipMarkup;
    }
    if (this.opSelectOpen) {
      this.renderOperatorSelectContents();
    }
  }

  public syncP2pSnapshot(snap: P2pSessionSnapshot): void {
    this.p2pSnap = snap;
    this.p2pTransport = snap.transport;
    if (this.p2pLobbyOpen) {
      this.renderP2pLobbyContents();
    }
    if (this.scoreboardOpen) {
      this.lastScoreboardKey = '';
      this.renderScoreboardContents();
    }
  }

  private syncHudModalVisibility(): void {
    const anyModal = this.isAnyModalOpen();
    this.hudRoot.style.visibility = anyModal ? 'hidden' : 'visible';
    this.hudRoot.style.opacity = anyModal ? '0' : '1';
  }

  public setMainMenuOpen(open: boolean): void {
    this.mainMenuOpen = open;
    if (!open) {
      this.hasEnteredLivePlay = true;
    }
    this.mainMenuBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.pauseMenuOpen = false;
      this.pauseBackdropEl.classList.remove('open');
      this.drawerOpen = false;
      this.drawerBackdropEl.classList.remove('open');
      this.opSelectOpen = false;
      this.opSelectBackdropEl.classList.remove('open');
      this.p2pLobbyOpen = false;
      this.p2pBackdropEl.classList.remove('open');
      this.settingsOpen = false;
      this.settingsBackdropEl.classList.remove('open');
      this.capturingKeybindAction = null;
      this.scoreboardOpen = false;
      this.scoreboardBackdropEl.classList.remove('open');
      this.creditsOpen = false;
      this.creditsBackdropEl.classList.remove('open');
      this.matchEventBackdropEl.classList.remove('open');
      this.renderMainMenuContents();
    }
    this.syncHudModalVisibility();
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setLaunchLoading(loading: boolean, mapId?: MapId): void {
    this.launchLoading = loading;
    this.launchLoadingMapName = mapId ? MAP_CATALOG[mapId].name : '';
    if (this.mainMenuOpen) {
      this.renderMainMenuContents();
    }
  }

  public setMapTransitionOverlay(visible: boolean, mapId?: MapId): void {
    if (!this.mapTransitionEl) return;
    if (visible && mapId) {
      this.mapTransitionTitleEl.textContent = MAP_CATALOG[mapId].name;
      this.mapTransitionSubEl.textContent = 'STREAMING ASSETS & GEOMETRY...';
    }
    this.mapTransitionEl.classList.toggle('open', visible);
  }

  public closeAllOverlays(): void {
    this.hasEnteredLivePlay = true;
    this.mainMenuOpen = false;
    this.mainMenuBackdropEl.classList.remove('open');
    this.pauseMenuOpen = false;
    this.pauseBackdropEl.classList.remove('open');
    this.drawerOpen = false;
    this.drawerBackdropEl.classList.remove('open');
    this.opSelectOpen = false;
    this.opSelectBackdropEl.classList.remove('open');
    this.p2pLobbyOpen = false;
    this.p2pBackdropEl.classList.remove('open');
    this.settingsOpen = false;
    this.settingsBackdropEl.classList.remove('open');
    this.capturingKeybindAction = null;
    this.scoreboardOpen = false;
    this.scoreboardBackdropEl.classList.remove('open');
    this.creditsOpen = false;
    this.creditsBackdropEl.classList.remove('open');
    this.matchEventBackdropEl.classList.remove('open');
    this.syncHudModalVisibility();
    this.callbacks.onDrawerToggle(false);
  }

  public isMainMenuOpen(): boolean {
    return this.mainMenuOpen;
  }

  public setPauseMenuOpen(open: boolean): void {
    this.pauseMenuOpen = open;
    this.pauseBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderPauseMenuContents();
    }
    this.syncHudModalVisibility();
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setSettingsOpen(open: boolean, tab?: SettingsTabId): void {
    if (tab) this.settingsTab = tab;
    this.settingsOpen = open;
    if (!open) this.capturingKeybindAction = null;
    this.settingsBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderSettingsContents();
    }
    this.syncHudModalVisibility();
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setScoreboardOpen(open: boolean): void {
    this.scoreboardOpen = open;
    this.scoreboardBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.lastScoreboardKey = '';
      this.renderScoreboardContents();
    }
    this.syncHudModalVisibility();
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setCreditsOpen(open: boolean): void {
    this.creditsOpen = open;
    this.creditsBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderCreditsContents();
    }
    this.syncHudModalVisibility();
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setDrawerOpen(open: boolean): void {
    this.drawerOpen = open;
    this.drawerBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderDrawerContents();
    }
    this.syncHudModalVisibility();
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setOperatorSelectOpen(open: boolean): void {
    this.opSelectOpen = open;
    this.opSelectBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderOperatorSelectContents();
    } else if (this.mainMenuOpen) {
      this.renderMainMenuContents();
    }
    this.syncHudModalVisibility();
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setP2pLobbyOpen(open: boolean): void {
    this.p2pLobbyOpen = open;
    this.p2pBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderP2pLobbyContents();
    }
    this.syncHudModalVisibility();
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public isDrawerOpen(): boolean {
    return (
      this.mainMenuOpen ||
      this.pauseMenuOpen ||
      this.drawerOpen ||
      this.opSelectOpen ||
      this.p2pLobbyOpen ||
      this.settingsOpen ||
      this.scoreboardOpen ||
      this.creditsOpen
    );
  }

  public isAnyModalOpen(): boolean {
    return (
      this.mainMenuOpen ||
      this.pauseMenuOpen ||
      this.drawerOpen ||
      this.opSelectOpen ||
      this.p2pLobbyOpen ||
      this.settingsOpen ||
      this.scoreboardOpen ||
      this.creditsOpen ||
      this.matchEventBackdropEl.classList.contains('open')
    );
  }

  /** True when the player intentionally opened Pause/Settings/Main Menu so offline solo combat freezes cleanly (C8). */
  public isSoloPauseModalOpen(): boolean {
    return this.pauseMenuOpen || this.settingsOpen || this.mainMenuOpen || this.creditsOpen;
  }

  public showCheckFireNotice(allyCallsign: string): void {
    this.hitReadoutTimer = 1.1;
    this.hitReadoutEl.textContent = `CHECK FIRE · FRIENDLY (${allyCallsign})`;
    this.hitReadoutEl.classList.add('visible');
    this.hitReadoutEl.classList.remove('headshot');
  }

  public setSuppressEngageHint(suppress: boolean): void {
    this.suppressEngageHint = suppress;
  }

  private renderPauseMenuContents(): void {
    const mapMeta = MAP_CATALOG[this.currentMapId];
    const inMatch = Boolean(this.latestMatchSnap && this.latestMatchSnap.mode !== 'sandbox');
    const modeTitle = !this.latestMatchSnap || this.latestMatchSnap.mode === 'sandbox'
      ? 'SANDBOX'
      : this.latestMatchSnap.mode === 'tdm'
        ? 'TEAM DEATHMATCH'
        : this.latestMatchSnap.mode === 'training_grounds'
          ? 'TRAINING GROUNDS'
          : `5V5 BOMB · ROUND ${this.latestMatchSnap.roundNumber}`;

    const kb = this.settings.keybinds;
    const mvKeys = `${formatKeyCodeLabel(kb.moveForward)}${formatKeyCodeLabel(kb.moveLeft)}${formatKeyCodeLabel(kb.moveBack)}${formatKeyCodeLabel(kb.moveRight)}`;
    const leanKeys = `${formatKeyCodeLabel(kb.leanLeft)} / ${formatKeyCodeLabel(kb.leanRight)}`;
    const stanceKeys = `${formatKeyCodeLabel(kb.crouch)} / ${formatKeyCodeLabel(kb.prone)}`;
    const actKeys = `${formatKeyCodeLabel(kb.reload)} / ${formatKeyCodeLabel(kb.melee)} / ${formatKeyCodeLabel(kb.interact)}`;
    const adsAltKey = formatKeyCodeLabel(kb.adsAlt);
    const intelKeys = `${formatKeyCodeLabel(kb.drone)} / ${formatKeyCodeLabel(kb.cameras)}`;
    const opKey = formatKeyCodeLabel(kb.operators);
    const sbKey = formatKeyCodeLabel(kb.scoreboard);
    const p2pKey = formatKeyCodeLabel(kb.p2pLobby);
    const gearLegend = inMatch ? '1–3 / Wheel / G' : '1–3 / 5 / G';
    const trackpadOn = this.settings.toggleAds;

    this.pausePanelEl.innerHTML = `
      <div class="pause-kicker">${modeTitle} · ${mapMeta.name}</div>
      <h2 class="pause-title">PAUSED</h2>
      <div class="pause-actions">
        <button class="pause-btn primary" id="ui-pause-resume"><span>RESUME OPERATION</span><span class="pause-key">[ESC]</span></button>
        <button class="pause-btn" id="ui-pause-loadout"><span>${inMatch ? 'MATCH STATUS &amp; QUICK SETTINGS' : 'LOADOUT &amp; MAP SELECT'}</span><span class="pause-key">[TAB]</span></button>
        ${!inMatch ? `<button class="pause-btn" id="ui-pause-operators"><span>OPERATORS</span><span class="pause-key">[${opKey}]</span></button>` : ''}
        <button class="pause-btn" id="ui-pause-scoreboard"><span>SCOREBOARD</span><span class="pause-key">[${sbKey}]</span></button>
        <button class="pause-btn" id="ui-pause-trackpad"><span>TRACKPAD MODE (TOGGLE ADS + [${adsAltKey}] AIM)</span><span class="pause-key">${trackpadOn ? 'ON' : 'OFF'}</span></button>
        <button class="pause-btn" id="ui-pause-settings"><span>SETTINGS &amp; CONTROLS</span></button>
        <button class="pause-btn" id="ui-pause-p2p"><span>CUSTOM SQUAD LOBBY</span><span class="pause-key">[${p2pKey}]</span></button>
        <button class="pause-btn danger" id="ui-pause-mainmenu"><span>RETURN TO MAIN MENU</span></button>
      </div>
      <div class="pause-controls-mini">
        <span><strong>${mvKeys}</strong> Move</span>
        <span><strong>LMB / RMB or ${adsAltKey}</strong> Fire / ADS</span>
        <span><strong>${leanKeys}</strong> Lean</span>
        <span><strong>${stanceKeys}</strong> Crouch / Prone</span>
        <span><strong>SPACE</strong> Vault / Rappel</span>
        <span><strong>${actKeys}</strong> Reload / Melee / Use</span>
        <span><strong>${gearLegend}</strong> Gear &amp; Weapons</span>
        <span><strong>${intelKeys}</strong> Drone / Cams</span>
      </div>
    `;

    this.pausePanelEl.querySelector('#ui-pause-resume')?.addEventListener('click', () => {
      this.setPauseMenuOpen(false);
      this.callbacks.onRequestLock();
    });
    this.pausePanelEl.querySelector('#ui-pause-loadout')?.addEventListener('click', () => {
      this.setPauseMenuOpen(false);
      this.setDrawerOpen(true);
    });
    this.pausePanelEl.querySelector('#ui-pause-operators')?.addEventListener('click', () => {
      this.setPauseMenuOpen(false);
      this.setOperatorSelectOpen(true);
    });
    this.pausePanelEl.querySelector('#ui-pause-scoreboard')?.addEventListener('click', () => {
      this.setPauseMenuOpen(false);
      this.setScoreboardOpen(true);
    });
    this.pausePanelEl.querySelector('#ui-pause-trackpad')?.addEventListener('click', () => {
      this.settings.toggleAds = !this.settings.toggleAds;
      this.callbacks.onChangeSettings({
        ...this.settings,
        keybinds: { ...this.settings.keybinds },
      });
      this.renderPauseMenuContents();
    });
    this.pausePanelEl.querySelector('#ui-pause-settings')?.addEventListener('click', () => {
      this.setPauseMenuOpen(false);
      this.setSettingsOpen(true, 'controls');
    });
    this.pausePanelEl.querySelector('#ui-pause-p2p')?.addEventListener('click', () => {
      this.setPauseMenuOpen(false);
      this.setP2pLobbyOpen(true);
    });
    this.pausePanelEl.querySelector('#ui-pause-mainmenu')?.addEventListener('click', () => {
      this.setPauseMenuOpen(false);
      this.setMainMenuOpen(true);
    });
  }

  private renderMainMenuContents(): void {
    const disAttr = this.launchLoading ? 'disabled' : '';
    const opMaps = ALL_MAP_IDS.filter((mid) => mid !== 'firing_range');
    if (this.mainMenuMapId === 'firing_range') {
      this.mainMenuMapId = 'suburban_compound';
    }
    const mapCards = opMaps.map((mid) => {
      const m = MAP_CATALOG[mid];
      const active = mid === this.mainMenuMapId ? 'active' : '';
      return `
        <button class="mm-map-chip ${active}" data-mm-map="${mid}" id="ui-mm-map-${mid}" ${disAttr}>
          <span class="mm-map-name">${m.name}</span>
          <span class="mm-map-sub">${m.subtitle}</span>
        </button>
      `;
    }).join('');

    const selMap = MAP_CATALOG[this.mainMenuMapId];
    const selOp = OPERATORS[this.selectedOperatorId];
    const resumeBtnHtml = this.hasEnteredLivePlay
      ? `<button class="mm-resume-link" id="ui-mm-resume-live" type="button" ${disAttr}>RESUME <span class="mm-keycap">ESC</span></button>`
      : '';

    this.mainMenuPanelEl.innerHTML = `
      <header class="mm-topbar">
        <div class="mm-brand-nav">
          <div class="mm-brand-mark">SUPERSTRIKE</div>
          <nav class="mm-nav" aria-label="Main Navigation">
            <button class="mm-nav-tab active" type="button">PLAY</button>
            <button class="mm-nav-tab" id="ui-mm-open-operators" type="button" ${disAttr}>OPERATORS</button>
            <button class="mm-nav-tab" id="ui-mm-open-p2p" type="button" ${disAttr}>CUSTOM LOBBY</button>
            <button class="mm-nav-tab" id="ui-mm-open-settings" type="button" ${disAttr}>SETTINGS</button>
            <button class="mm-nav-tab" id="ui-mm-open-credits" type="button" ${disAttr}>CREDITS</button>
          </nav>
        </div>
        <div class="mm-topbar-right">
          <span class="mm-active-op">${selOp.callsign} · ${this.mainMenuSide === 'attacker' ? 'ATTACK' : 'DEFEND'}</span>
          ${resumeBtnHtml}
        </div>
      </header>

      <div class="mm-stage">
        <section class="mm-blade">
          <div class="mm-hero">
            <div class="mm-kicker">CLOSE-QUARTERS TACTICAL OPERATIONS</div>
            <h1 class="mm-title">SUPERSTRIKE</h1>
          </div>

          ${
            this.launchLoading
              ? `<div class="mm-loading-bar" id="ui-mm-loading-bar"><span class="mm-loading-dot"></span><span>DEPLOYING TO ${this.launchLoadingMapName || selMap.name} · BUILDING NAVMESH &amp; LIGHTING...</span></div>`
              : ''
          }

          <div class="mm-block">
            <div class="mm-label">1 · OPERATION MAP</div>
            <div class="mm-map-grid">${mapCards}</div>
          </div>

          <div class="mm-block mm-side-block">
            <div class="mm-label">2 · STARTING SIDE</div>
            <div class="mm-side-toggle">
              <button class="mm-side-btn atk ${this.mainMenuSide === 'attacker' ? 'active' : ''}" id="ui-mm-side-atk" type="button" ${disAttr}>ATTACKERS</button>
              <button class="mm-side-btn def ${this.mainMenuSide === 'defender' ? 'active' : ''}" id="ui-mm-side-def" type="button" ${disAttr}>DEFENDERS</button>
            </div>
          </div>

          <div class="mm-block">
            <div class="mm-label">3 · DEPLOY PLAYLIST</div>
            <div class="mm-mode-stack">
              <button class="mm-mode-card primary" id="ui-mm-play-bomb" type="button" ${disAttr}>
                <div class="mm-mode-top">
                  <span class="mm-mode-title">5V5 BOMB</span>
                  <span class="mm-cta-pill primary">${this.launchLoading ? 'DEPLOYING...' : 'DEPLOY ▸'}</span>
                </div>
                <div class="mm-mode-desc">Tactical Standard · Prep drones, breaching, 7s defuser plant &amp; halftime swap.</div>
              </button>

              <button class="mm-mode-card" id="ui-mm-play-tdm" type="button" ${disAttr}>
                <div class="mm-mode-top">
                  <span class="mm-mode-title">TEAM DEATHMATCH</span>
                  <span class="mm-cta-pill">5V5 · LAUNCH ▸</span>
                </div>
                <div class="mm-mode-desc">Fast respawn CQB gunfights across all active corridors and breachable rooms.</div>
              </button>

              <button class="mm-mode-card" id="ui-mm-play-training" type="button" ${disAttr}>
                <div class="mm-mode-top">
                  <span class="mm-mode-title">TRAINING GROUNDS</span>
                  <span class="mm-cta-pill">1V8 · LAUNCH ▸</span>
                </div>
                <div class="mm-mode-desc">Clear 8 patrolling roamers and site anchors solo or co-op.</div>
              </button>

              <button class="mm-mode-card" id="ui-mm-play-range" type="button" ${disAttr}>
                <div class="mm-mode-top">
                  <span class="mm-mode-title">FIRING RANGE</span>
                  <span class="mm-cta-pill">SANDBOX ▸</span>
                </div>
                <div class="mm-mode-desc">Test recoil patterns, optics, moving targets, wallbangs and gadgets.</div>
              </button>
            </div>
          </div>
        </section>

        <aside class="mm-scene-intel">
          <div class="mm-intel-eyebrow">SELECTED OPERATION</div>
          <div class="mm-intel-name">${selMap.name}</div>
          <div class="mm-intel-sub">${selMap.subtitle}</div>
          <div class="mm-intel-sites">${selMap.sitePairs.map((p) => `<div class="mm-intel-site-row">${p.label}</div>`).join('')}</div>
        </aside>
      </div>
    `;

    this.mainMenuPanelEl.querySelectorAll<HTMLButtonElement>('[data-mm-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.launchLoading) return;
        this.mainMenuMapId = btn.dataset.mmMap as MapId;
        this.renderMainMenuContents();
      });
    });
    const syncOperatorForSide = (side: TeamSide) => {
      this.mainMenuSide = side;
      if (OPERATORS[this.selectedOperatorId].team !== side) {
        const nextOpId: OperatorId = side === 'attacker' ? 'vulcan' : 'volt';
        const nextOp = OPERATORS[nextOpId];
        this.selectedOperatorId = nextOpId;
        this.selectedPrimaryId = nextOp.primaryOptions[0];
        this.selectedPrimaryLoadout = {
          weaponId: this.selectedPrimaryId,
          ...WEAPONS[this.selectedPrimaryId].defaultAttachments,
        };
        this.selectedSecondaryGadgetId = nextOp.secondaryGadgetOptions[0];
        this.callbacks.onSelectOperator?.(
          this.selectedOperatorId,
          this.selectedPrimaryId,
          this.selectedSecondaryGadgetId,
        );
      }
      this.renderMainMenuContents();
    };
    this.mainMenuPanelEl.querySelector('#ui-mm-side-atk')?.addEventListener('click', () => {
      if (this.launchLoading) return;
      syncOperatorForSide('attacker');
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-side-def')?.addEventListener('click', () => {
      if (this.launchLoading) return;
      syncOperatorForSide('defender');
    });

    const launchMode = (mode: GameMode, forcedMapId?: MapId) => {
      if (this.launchLoading) return;
      const targetMap = forcedMapId ?? this.mainMenuMapId;
      if (this.callbacks.onMainMenuPlay) {
        this.callbacks.onMainMenuPlay(mode, targetMap, this.mainMenuSide);
      } else {
        this.setMainMenuOpen(false);
      }
    };

    this.mainMenuPanelEl.querySelector('#ui-mm-play-bomb')?.addEventListener('click', () => {
      launchMode('bomb_5v5');
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-play-tdm')?.addEventListener('click', () => {
      launchMode('tdm');
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-play-training')?.addEventListener('click', () => {
      launchMode('training_grounds');
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-play-range')?.addEventListener('click', () => {
      launchMode('sandbox', 'firing_range');
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-open-p2p')?.addEventListener('click', () => {
      this.setP2pLobbyOpen(true);
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-open-operators')?.addEventListener('click', () => {
      this.setOperatorSelectOpen(true);
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-open-settings')?.addEventListener('click', () => {
      this.setSettingsOpen(true, 'controls');
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-open-credits')?.addEventListener('click', () => {
      this.setCreditsOpen(true);
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-resume-live')?.addEventListener('click', () => {
      this.setMainMenuOpen(false);
      this.callbacks.onRequestLock();
    });
  }

  private renderSettingsContents(): void {
    const s = this.settings;
    const emit = () =>
      this.callbacks.onChangeSettings({
        ...this.settings,
        keybinds: { ...this.settings.keybinds },
      });

    let bodyHtml = '';
    if (this.settingsTab === 'controls') {
      bodyHtml = `
        <div class="settings-two-col">
          <div class="settings-card">
            <div class="section-label" style="margin-top:0;">MOUSE &amp; PER-OPTIC ADS SENSITIVITY</div>
            <div class="setting-row">
              <span>Hipfire Sensitivity (<strong id="sv-hip">${(s.hipSensitivity * 1000).toFixed(1)}</strong>)</span>
              <input type="range" id="sp-hip" min="0.5" max="6.0" step="0.1" value="${(s.hipSensitivity * 1000).toFixed(1)}" />
            </div>
            <div class="setting-row">
              <span>Global ADS Multiplier (<strong id="sv-ads">${s.adsSensitivityMultiplier.toFixed(2)}x</strong>)</span>
              <input type="range" id="sp-ads" min="0.25" max="2.0" step="0.05" value="${s.adsSensitivityMultiplier}" />
            </div>
            <div class="setting-row">
              <span>1.0x Optic (Holo / Dot) (<strong id="sv-ads1x">${s.ads1xMultiplier.toFixed(2)}x</strong>)</span>
              <input type="range" id="sp-ads1x" min="0.30" max="2.0" step="0.05" value="${s.ads1xMultiplier}" />
            </div>
            <div class="setting-row">
              <span>1.5x Tactical Scope (<strong id="sv-ads15x">${s.ads15xMultiplier.toFixed(2)}x</strong>)</span>
              <input type="range" id="sp-ads15x" min="0.30" max="2.0" step="0.05" value="${s.ads15xMultiplier}" />
            </div>
            <div class="setting-row">
              <span>2.5x ACOG Scope (<strong id="sv-ads25x">${s.ads25xMultiplier.toFixed(2)}x</strong>)</span>
              <input type="range" id="sp-ads25x" min="0.30" max="2.0" step="0.05" value="${s.ads25xMultiplier}" />
            </div>
          </div>

          <div class="settings-card">
            <div class="section-label" style="margin-top:0;">INPUT MODE (MOUSE &amp; TRACKPAD)</div>
            <div class="setting-row">
              <span>Toggle Aim Down Sights (Trackpad Mode)</span>
              <input type="checkbox" id="sp-tads" ${s.toggleAds ? 'checked' : ''} />
            </div>
            <div class="setting-row">
              <span>Invert Y-Axis (Vertical Look)</span>
              <input type="checkbox" id="sp-inverty" ${s.invertY ? 'checked' : ''} />
            </div>
            <div class="setting-row">
              <span>Toggle Crouch</span>
              <input type="checkbox" id="sp-tcrouch" ${s.toggleCrouch ? 'checked' : ''} />
            </div>
            <div class="setting-row">
              <span>Toggle Prone</span>
              <input type="checkbox" id="sp-tprone" ${s.toggleProne ? 'checked' : ''} />
            </div>
            <div class="setting-row">
              <span>Toggle Q/E Lean</span>
              <input type="checkbox" id="sp-tlean" ${s.toggleLean ? 'checked' : ''} />
            </div>
            <div class="settings-hint">
              Raw unaccelerated mouse input via Pointer Lock. On MacBook trackpads, enable Toggle ADS or press <strong>[${formatKeyCodeLabel(s.keybinds.adsAlt)}]</strong> to Aim Down Sights cleanly while clicking.
            </div>
          </div>
        </div>
      `;
    } else if (this.settingsTab === 'display') {
      bodyHtml = `
        <div class="settings-two-col">
          <div class="settings-card">
            <div class="section-label" style="margin-top:0;">VIDEO &amp; PERFORMANCE</div>
            <div class="setting-row">
              <span>Graphics Preset</span>
              <div class="chip-row">
                <button class="tac-btn compact ${s.graphicsPreset === 'macbook_air_balanced' ? 'active' : ''}" id="sp-preset-air" data-preset="macbook_air_balanced">BALANCED (60 FPS)</button>
                <button class="tac-btn compact ${s.graphicsPreset === 'high_fidelity' ? 'active' : ''}" id="sp-preset-high" data-preset="high_fidelity">HIGH FIDELITY</button>
              </div>
            </div>
            <div class="setting-row">
              <span>Horizontal Field of View (<strong id="sv-fov">${s.fovHorizontalDeg}°</strong>)</span>
              <input type="range" id="sp-fov" min="70" max="105" step="1" value="${s.fovHorizontalDeg}" />
            </div>
            <div class="setting-row">
              <span>Render Scale (<strong id="sv-scale">${Math.round(s.renderScale * 100)}%</strong>)</span>
              <input type="range" id="sp-scale" min="0.50" max="1.50" step="0.05" value="${s.renderScale}" />
            </div>
            <div class="setting-row">
              <span>Dynamic Resolution (60 FPS Target)</span>
              <input type="checkbox" id="sp-dynres" ${s.dynamicResolution ? 'checked' : ''} />
            </div>
            <div class="setting-row">
              <span>Show FPS / Performance Overlay</span>
              <input type="checkbox" id="sp-perf" ${s.showPerformanceOverlay ? 'checked' : ''} />
            </div>
            <div class="setting-row">
              <span>Camera Shake Intensity (<strong id="sv-shake">${Math.round(s.screenShakeStrength * 100)}%</strong>)</span>
              <input type="range" id="sp-shake" min="0" max="1" step="0.05" value="${s.screenShakeStrength}" />
            </div>
          </div>

          <div class="settings-card">
            <div class="section-label" style="margin-top:0;">SPATIAL AUDIO</div>
            <div class="setting-row">
              <span>Master Volume (<strong id="sv-mvol">${Math.round(s.masterVolume * 100)}%</strong>)</span>
              <input type="range" id="sp-mvol" min="0" max="1" step="0.05" value="${s.masterVolume}" />
            </div>
            <div class="setting-row">
              <span>Tactical SFX &amp; Gunfire (<strong id="sv-svol">${Math.round(s.sfxVolume * 100)}%</strong>)</span>
              <input type="range" id="sp-svol" min="0" max="1" step="0.05" value="${s.sfxVolume}" />
            </div>
            <div class="settings-hint">
              Balanced preset caps Retina DPR at 1.25x for steady 60+ FPS on integrated GPUs. Spatial audio propagates gunfire, footsteps, and defuser cues through open doors and breach holes.
            </div>
          </div>
        </div>
      `;
    } else {
      const actions = Object.keys(KEYBIND_LABELS) as KeybindAction[];
      const rows = actions
        .map((action) => {
          const isListening = this.capturingKeybindAction === action;
          const label = KEYBIND_LABELS[action];
          const keyTxt = isListening ? 'PRESS KEY...' : formatKeyCodeLabel(s.keybinds[action]);
          return `
            <div class="kb-cell">
              <span class="kb-name">${label}</span>
              <button class="tac-btn compact kb-btn ${isListening ? 'listening' : ''}" data-kb-action="${action}" id="ui-kb-${action}">${keyTxt}</button>
            </div>
          `;
        })
        .join('');
      bodyHtml = `
        <div class="kb-banner">
          ${
            this.capturingKeybindAction
              ? `LISTENING FOR NEW KEY FOR <strong>${KEYBIND_LABELS[this.capturingKeybindAction].toUpperCase()}</strong> — PRESS ANY KEY (OR ESC TO CANCEL)`
              : 'CLICK ANY ACTION TO REBIND · CONFLICTS SWAP AUTOMATICALLY · SAVED LOCALLY'
          }
        </div>
        <div class="kb-grid">${rows}</div>
      `;
    }

    this.settingsPanelEl.innerHTML = `
      <div class="modal-topbar">
        <div class="modal-title-group">
          <span class="modal-kicker">SYSTEM CONFIGURATION</span>
          <h2>SETTINGS</h2>
        </div>
        <div class="modal-actions">
          <button class="tac-btn compact" id="ui-settings-reset">RESET DEFAULTS</button>
          <button class="tac-btn compact active" id="ui-settings-close">CLOSE [ESC]</button>
        </div>
      </div>
      <div class="modal-underline-tabs">
        <button class="modal-tab ${this.settingsTab === 'controls' ? 'active' : ''}" id="ui-tab-controls" data-settings-tab="controls" type="button">CONTROLS &amp; OPTICS</button>
        <button class="modal-tab ${this.settingsTab === 'display' ? 'active' : ''}" id="ui-tab-display" data-settings-tab="display" type="button">DISPLAY &amp; AUDIO</button>
        <button class="modal-tab ${this.settingsTab === 'keybinds' ? 'active' : ''}" id="ui-tab-keybinds" data-settings-tab="keybinds" type="button">KEYBINDS</button>
      </div>
      <div class="settings-body">${bodyHtml}</div>
    `;

    this.settingsPanelEl.querySelector('#ui-settings-close')?.addEventListener('click', () => {
      this.setSettingsOpen(false);
    });
    this.settingsPanelEl.querySelector('#ui-settings-reset')?.addEventListener('click', () => {
      this.capturingKeybindAction = null;
      this.settings = cloneDefaultSettings();
      emit();
      this.renderSettingsContents();
    });
    this.settingsPanelEl.querySelectorAll<HTMLButtonElement>('[data-settings-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.capturingKeybindAction = null;
        this.settingsTab = btn.dataset.settingsTab as SettingsTabId;
        this.renderSettingsContents();
      });
    });

    // Controls tab bindings
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-hip')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.hipSensitivity = v / 1000;
      const el = this.settingsPanelEl.querySelector('#sv-hip');
      if (el) el.textContent = v.toFixed(1);
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-ads')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.adsSensitivityMultiplier = v;
      const el = this.settingsPanelEl.querySelector('#sv-ads');
      if (el) el.textContent = `${v.toFixed(2)}x`;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-ads1x')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.ads1xMultiplier = v;
      const el = this.settingsPanelEl.querySelector('#sv-ads1x');
      if (el) el.textContent = `${v.toFixed(2)}x`;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-ads15x')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.ads15xMultiplier = v;
      const el = this.settingsPanelEl.querySelector('#sv-ads15x');
      if (el) el.textContent = `${v.toFixed(2)}x`;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-ads25x')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.ads25xMultiplier = v;
      const el = this.settingsPanelEl.querySelector('#sv-ads25x');
      if (el) el.textContent = `${v.toFixed(2)}x`;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-tads')?.addEventListener('change', (e) => {
      this.settings.toggleAds = (e.target as HTMLInputElement).checked;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-inverty')?.addEventListener('change', (e) => {
      this.settings.invertY = (e.target as HTMLInputElement).checked;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-tcrouch')?.addEventListener('change', (e) => {
      this.settings.toggleCrouch = (e.target as HTMLInputElement).checked;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-tprone')?.addEventListener('change', (e) => {
      this.settings.toggleProne = (e.target as HTMLInputElement).checked;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-tlean')?.addEventListener('change', (e) => {
      this.settings.toggleLean = (e.target as HTMLInputElement).checked;
      emit();
    });

    // Display & Audio tab bindings
    this.settingsPanelEl.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset as GraphicsPreset;
        this.settings.graphicsPreset = preset;
        this.settings.renderScale = preset === 'high_fidelity' ? 1.15 : 1.0;
        this.settings.dynamicResolution = preset === 'macbook_air_balanced' ? this.settings.dynamicResolution : false;
        emit();
        this.renderSettingsContents();
      });
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-fov')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.fovHorizontalDeg = v;
      const el = this.settingsPanelEl.querySelector('#sv-fov');
      if (el) el.textContent = `${v}°`;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-scale')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.renderScale = v;
      const el = this.settingsPanelEl.querySelector('#sv-scale');
      if (el) el.textContent = `${Math.round(v * 100)}%`;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-dynres')?.addEventListener('change', (e) => {
      this.settings.dynamicResolution = (e.target as HTMLInputElement).checked;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-perf')?.addEventListener('change', (e) => {
      this.settings.showPerformanceOverlay = (e.target as HTMLInputElement).checked;
      this.syncTelemetryVisibility();
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-shake')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.screenShakeStrength = v;
      const el = this.settingsPanelEl.querySelector('#sv-shake');
      if (el) el.textContent = `${Math.round(v * 100)}%`;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-mvol')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.masterVolume = v;
      const el = this.settingsPanelEl.querySelector('#sv-mvol');
      if (el) el.textContent = `${Math.round(v * 100)}%`;
      emit();
    });
    this.settingsPanelEl.querySelector<HTMLInputElement>('#sp-svol')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.sfxVolume = v;
      const el = this.settingsPanelEl.querySelector('#sv-svol');
      if (el) el.textContent = `${Math.round(v * 100)}%`;
      emit();
    });

    // Keybinds tab bindings
    this.settingsPanelEl.querySelectorAll<HTMLButtonElement>('[data-kb-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.capturingKeybindAction = btn.dataset.kbAction as KeybindAction;
        this.renderSettingsContents();
      });
    });
  }

  private renderScoreboardContents(): void {
    const snap = this.latestMatchSnap;
    const mapName = MAP_CATALOG[this.currentMapId].name;
    const p2pMembers = this.p2pSnap?.members ?? [];

    const resolvePing = (slotId: string, isLocal: boolean): string => {
      if (isLocal) return 'LOCAL';
      const peer = p2pMembers.find((m) => m.slotId === slotId);
      if (peer) return `${peer.rttMs} ms`;
      return 'BOT';
    };

    const modeLabel = !snap || snap.mode === 'sandbox'
      ? 'SANDBOX · FIRING RANGE'
      : snap.mode === 'tdm'
        ? 'TEAM DEATHMATCH'
        : snap.mode === 'training_grounds'
          ? 'TRAINING GROUNDS'
          : `5V5 BOMB · ROUND ${snap.roundNumber}`;

    const roster = snap?.roster ?? [];
    const atkRows = roster.filter((r) => r.team === 'attacker');
    const defRows = roster.filter((r) => r.team === 'defender');

    const renderTeamTable = (title: string, cls: 'atk' | 'def', score: number, list: typeof roster) => `
      <div class="sb-team-box ${cls}">
        <div class="sb-team-hdr">
          <span>${title}</span>
          <strong class="sb-team-score">${score}</strong>
        </div>
        <table class="scoreboard-table sb-live-table">
          <thead>
            <tr><th>ST</th><th>CALLSIGN</th><th>OPERATOR</th><th>SPEC</th><th>K</th><th>D</th><th>A</th><th>PING</th></tr>
          </thead>
          <tbody>
            ${
              list.length > 0
                ? list
                    .map((r) => {
                      const op = OPERATORS[r.operatorId];
                      return `
                        <tr class="${r.isLocalPlayer ? 'sb-local-row' : ''} ${r.alive ? '' : 'sb-dead-row'}">
                          <td><span class="sb-dot ${r.alive ? 'alive' : 'dead'}"></span></td>
                          <td>${r.squadMemberName}${r.isLocalPlayer && r.squadMemberName !== 'YOU' ? ' (YOU)' : ''}</td>
                          <td>${r.callsign}</td>
                          <td>${op.armor}A/${op.speed}S</td>
                          <td><strong>${r.kills}</strong></td>
                          <td>${r.deaths}</td>
                          <td>${r.assists}</td>
                          <td>${resolvePing(r.slotId, r.isLocalPlayer)}</td>
                        </tr>
                      `;
                    })
                    .join('')
                : `<tr><td colspan="8" style="color:var(--text-muted);text-align:center;">No active operators in sandbox mode</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;

    this.scoreboardPanelEl.innerHTML = `
      <div class="modal-topbar">
        <div class="modal-title-group">
          <span class="modal-kicker">${mapName} · ${modeLabel}</span>
          <h2>TACTICAL SCOREBOARD</h2>
        </div>
        <button class="tac-btn compact active" id="ui-scoreboard-close">CLOSE [${formatKeyCodeLabel(this.settings.keybinds.scoreboard)} / ESC]</button>
      </div>
      <div class="sb-columns">
        ${renderTeamTable('ATTACKERS', 'atk', snap?.attackerScore ?? 0, atkRows)}
        ${renderTeamTable('DEFENDERS', 'def', snap?.mode === 'training_grounds' ? (snap.hostilesRemaining ?? 0) : (snap?.defenderScore ?? 0), defRows)}
      </div>
    `;

    this.scoreboardPanelEl.querySelector('#ui-scoreboard-close')?.addEventListener('click', () => {
      this.setScoreboardOpen(false);
    });
  }

  private renderCreditsContents(): void {
    const rows = ASSET_CREDITS.map(
      (c, i) => `
        <tr>
          <td style="color:var(--text-muted)">${String(i + 1).padStart(2, '0')}</td>
          <td><span class="cr-cat">${c.category.toUpperCase()}</span></td>
          <td><strong>${c.title}</strong></td>
          <td>${c.author}</td>
          <td style="color:var(--accent-ok)">${c.license}</td>
          <td style="color:var(--text-muted)">${c.notes}</td>
        </tr>
      `,
    ).join('');

    this.creditsPanelEl.innerHTML = `
      <div class="modal-topbar">
        <div class="modal-title-group">
          <span class="modal-kicker">CC-BY 4.0 ATTRIBUTION · ${ASSET_CREDITS.length} OPTIMIZED MODELS</span>
          <h2>ASSET CREDITS</h2>
        </div>
        <button class="tac-btn compact active" id="ui-credits-close">CLOSE [ESC]</button>
      </div>
      <div class="credits-sub">
        All ${ASSET_CREDITS.length} Sketchfab CC-BY 4.0 models are author-attributed, edited for tactical FPS rendering (LOD0–LOD2, Havok collision proxies, unified PBR materials), and bundled locally. Full source URLs are listed in <code>CREDITS.md</code>.
      </div>
      <div class="credits-table-wrap">
        <table class="scoreboard-table credits-table">
          <thead>
            <tr><th>#</th><th>TYPE</th><th>ASSET TITLE</th><th>CREATOR</th><th>LICENSE</th><th>NOTES</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;

    this.creditsPanelEl.querySelector('#ui-credits-close')?.addEventListener('click', () => {
      this.setCreditsOpen(false);
    });
  }

  public flashIncomingDamage(relativeAngleRad: number): void {
    this.damageIndicatorTimer = 0.72;
    const deg = Math.round((relativeAngleRad * 180) / Math.PI);
    this.fxDamageRingEl.style.transform = `rotate(${deg}deg)`;
    this.fxDamageRingEl.style.opacity = '1';
  }

  private renderP2pLobbyContents(): void {
    const s = this.p2pSnap;
    const connected = Boolean(s?.connected);
    const isHost = Boolean(s?.isHost);
    const cfg = s?.config ?? {
      mapId: this.currentMapId === 'firing_range' ? 'suburban_compound' : this.currentMapId,
      sitePairIndex: 0,
      mode: 'bomb_5v5' as GameMode,
      fillWithBots: true,
    };
    const members = s?.members ?? [];

    const transportButtons = `
      <button class="tac-btn compact ${this.p2pTransport === 'nostr' ? 'active' : ''}" data-p2p-transport="nostr" ${connected ? 'disabled' : ''}>ONLINE P2P</button>
      <button class="tac-btn compact ${this.p2pTransport === 'local_webrtc' ? 'active' : ''}" data-p2p-transport="local_webrtc" ${connected ? 'disabled' : ''}>LOCAL LAN / TABS</button>
    `;

    const cqbMaps: MapId[] = ['suburban_compound', 'embassy_vault', 'mountain_chalet', 'firing_range'];
    const mapChips = cqbMaps
      .map(
        (mid) =>
          `<button class="tac-btn compact ${cfg.mapId === mid ? 'active' : ''}" data-p2p-map="${mid}" ${connected && !isHost ? 'disabled' : ''}>${MAP_CATALOG[mid].name}</button>`,
      )
      .join('');

    const modeChips = (
      [
        ['bomb_5v5', '5V5 BOMB'],
        ['tdm', 'TEAM DEATHMATCH'],
        ['training_grounds', 'TRAINING GROUNDS'],
      ] as const
    )
      .map(
        ([modeId, label]) =>
          `<button class="tac-btn compact ${cfg.mode === modeId ? 'active' : ''}" data-p2p-mode="${modeId}" ${connected && !isHost ? 'disabled' : ''}>${label}</button>`,
      )
      .join('');

    const peerRows =
      members.length > 0
        ? members
            .map((m) => {
              const isMe = m.peerId === s?.localPeerId;
              const sideCls = m.team === 'attacker' ? 'atk' : 'def';
              return `
                <div class="p2p-peer-row ${sideCls}">
                  <div class="p2p-peer-name"><strong>${m.callsign}</strong>${isMe ? ' <span class="p2p-tag">YOU</span>' : ''}${m.isHost ? ' <span class="p2p-tag host">HOST</span>' : ''}</div>
                  <div class="p2p-peer-side ${sideCls}">${m.team === 'attacker' ? 'ATTACK' : 'DEFEND'}</div>
                  <div class="p2p-peer-op">${m.operatorId.toUpperCase()}</div>
                  <div class="p2p-rtt">${isMe ? 'LOCAL' : `${m.rttMs} ms`}</div>
                </div>
              `;
            })
            .join('')
        : `<div class="p2p-empty-state">Create a room code to host a private match, or enter a squadmate's code to join.</div>`;

    const statusText = connected
      ? `${s!.statusMessage} · ${members.length} CONNECTED${s!.webrtcConnectionsOpen > 0 ? ` · DIRECT PEER LINK ACTIVE` : ''}`
      : s?.statusMessage ?? 'OFFLINE · CREATE OR JOIN A PRIVATE ROOM CODE';

    this.p2pPanelEl.innerHTML = `
      <div class="modal-topbar">
        <div class="modal-title-group">
          <span class="modal-kicker">PRIVATE SQUAD MATCHMAKING · PEER-TO-PEER</span>
          <h2>CUSTOM MATCH LOBBY</h2>
        </div>
        <button class="tac-btn compact active" id="ui-p2p-close">CLOSE [${formatKeyCodeLabel(this.settings.keybinds.p2pLobby)} / ESC]</button>
      </div>

      <div class="p2p-status-strip ${connected ? 'connected' : ''}">
        <span class="p2p-status-dot"></span>
        <span>${statusText}</span>
      </div>

      <div class="p2p-lobby-grid">
        <div class="p2p-card">
          <div class="section-label" style="margin-top:0;">1 · SESSION ACCESS</div>
          ${
            connected && s?.roomCode
              ? `
                <div class="p2p-code-box">
                  <div>
                    <div class="p2p-code-kicker">ROOM CODE</div>
                    <div class="p2p-code-value" id="ui-p2p-room-code">${s.roomCode}</div>
                  </div>
                  <div class="modal-actions">
                    <button class="tac-btn compact active" id="ui-p2p-copy">COPY CODE</button>
                    <button class="tac-btn compact" id="ui-p2p-leave">LEAVE</button>
                  </div>
                </div>
              `
              : `
                <button class="aaa-cta-btn" id="ui-p2p-create"><span>CREATE ROOM CODE</span><span class="aaa-cta-arrow">HOST ▸</span></button>
                <div class="p2p-input-row">
                  <input class="p2p-input" id="ui-p2p-join-input" placeholder="ENTER CODE (E.G. STRK-A1B2)" maxlength="9" />
                  <button class="tac-btn active" id="ui-p2p-join-btn">JOIN</button>
                </div>
              `
          }

          <div class="section-label">2 · RULESET &amp; OPERATION MAP</div>
          <div class="chip-row">${modeChips}</div>
          <div class="chip-row">${mapChips}</div>

          <div class="section-label">3 · CONNECTION &amp; SQUAD FILL</div>
          <div class="chip-row">${transportButtons}</div>
          <div class="setting-row" style="border-bottom:none;padding-bottom:0;">
            <span>Fill Open 5v5 Slots with Tactical AI</span>
            <input type="checkbox" id="ui-p2p-fillbots" ${cfg.fillWithBots ? 'checked' : ''} ${connected && !isHost ? 'disabled' : ''} />
          </div>
        </div>

        <div class="p2p-card">
          <div class="p2p-squad-hdr">
            <div class="section-label" style="margin:0;">SQUAD ROSTER (${members.length} / 10)</div>
            ${connected ? `<button class="tac-btn compact" id="ui-p2p-swap-side">SWITCH SIDE</button>` : ''}
          </div>
          <div class="p2p-peer-list">${peerRows}</div>
          <div class="p2p-footer-slot">
            ${
              connected && isHost
                ? `<button class="aaa-cta-btn" id="ui-p2p-launch"><span>LAUNCH MATCH · ${MAP_CATALOG[cfg.mapId].name}</span><span class="aaa-cta-arrow">DEPLOY ▸</span></button>`
                : connected
                  ? `<div class="p2p-waiting-note">WAITING FOR HOST TO LAUNCH OPERATION...</div>`
                  : `<div class="p2p-waiting-note">Host-authoritative simulation with hit rewind and full 5v5 tactical bot parity.</div>`
            }
          </div>
        </div>
      </div>
    `;

    this.p2pPanelEl.querySelector('#ui-p2p-close')?.addEventListener('click', () => {
      this.setP2pLobbyOpen(false);
    });
    this.p2pPanelEl.querySelectorAll<HTMLButtonElement>('[data-p2p-transport]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.p2pTransport = btn.dataset.p2pTransport as P2pTransportMode;
        this.renderP2pLobbyContents();
      });
    });
    this.p2pPanelEl.querySelector('#ui-p2p-create')?.addEventListener('click', () => {
      this.callbacks.onP2pCreateRoom?.(this.p2pTransport);
    });
    this.p2pPanelEl.querySelector('#ui-p2p-join-btn')?.addEventListener('click', () => {
      const inp = this.p2pPanelEl.querySelector<HTMLInputElement>('#ui-p2p-join-input');
      const code = inp?.value.trim() ?? '';
      if (code.length >= 4) {
        this.callbacks.onP2pJoinRoom?.(code, this.p2pTransport);
      }
    });
    this.p2pPanelEl.querySelector('#ui-p2p-copy')?.addEventListener('click', () => {
      if (s?.roomCode && navigator.clipboard) {
        void navigator.clipboard.writeText(s.roomCode).catch(() => {});
      }
    });
    this.p2pPanelEl.querySelector('#ui-p2p-leave')?.addEventListener('click', () => {
      this.callbacks.onP2pLeaveRoom?.();
    });
    this.p2pPanelEl.querySelector('#ui-p2p-swap-side')?.addEventListener('click', () => {
      this.callbacks.onP2pToggleTeam?.();
    });
    this.p2pPanelEl.querySelectorAll<HTMLButtonElement>('[data-p2p-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onP2pUpdateConfig?.({ mapId: btn.dataset.p2pMap as MapId, sitePairIndex: 0 });
      });
    });
    this.p2pPanelEl.querySelectorAll<HTMLButtonElement>('[data-p2p-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onP2pUpdateConfig?.({ mode: btn.dataset.p2pMode as GameMode });
      });
    });
    this.p2pPanelEl.querySelector<HTMLInputElement>('#ui-p2p-fillbots')?.addEventListener('change', (e) => {
      this.callbacks.onP2pUpdateConfig?.({ fillWithBots: (e.target as HTMLInputElement).checked });
    });
    this.p2pPanelEl.querySelector('#ui-p2p-launch')?.addEventListener('click', () => {
      this.setP2pLobbyOpen(false);
      this.setMainMenuOpen(false);
      this.callbacks.onP2pLaunchMatch?.();
    });
  }

  private renderOperatorSelectContents(): void {
    const isMatchLock = this.latestMatchSnap?.phase === 'operator_select';
    const lockedTeam = isMatchLock ? this.latestMatchSnap!.localPlayerTeam : null;
    const selOp = OPERATORS[this.selectedOperatorId];
    const priSpec = WEAPONS[this.selectedPrimaryId];
    const activeLoadout =
      this.selectedPrimaryLoadout.weaponId === this.selectedPrimaryId
        ? this.selectedPrimaryLoadout
        : { weaponId: this.selectedPrimaryId, ...priSpec.defaultAttachments };

    const renderGroup = (ids: readonly OperatorId[]) =>
      ids
        .map((id) => {
          const op = OPERATORS[id];
          const isLocked = lockedTeam !== null && op.team !== lockedTeam;
          const isSel = id === this.selectedOperatorId;
          const teamCls = op.team === 'attacker' ? 'atk' : 'def';
          return `
            <button class="op-card ${teamCls} ${isSel ? 'selected' : ''} ${isLocked ? 'locked' : ''}" data-op-id="${id}" ${isLocked ? 'disabled' : ''}>
              <div class="op-card-top">
                <span class="op-card-callsign">${op.callsign}</span>
                <span class="op-card-code">${op.badgeCode}</span>
              </div>
              <div class="op-card-role">${op.roleTitle}</div>
              <div class="op-card-foot">
                <span class="op-card-gadget">${op.signatureGadget.shortLabel}</span>
                <span class="op-card-pips" title="Armor ${op.armor}/3 · Speed ${op.speed}/3">
                  <span class="op-pip-tag">A</span>${renderRatingPips(op.armor)}
                  <span class="op-pip-tag">S</span>${renderRatingPips(op.speed)}
                </span>
              </div>
            </button>
          `;
        })
        .join('');

    const primaryChips = selOp.primaryOptions
      .map((wid) => {
        const active = wid === this.selectedPrimaryId ? 'active' : '';
        return `<button class="tac-btn compact ${active}" data-op-primary="${wid}">${WEAPONS[wid].name}</button>`;
      })
      .join('');

    const opticChips = priSpec.allowedOptics
      .map((oid) => {
        const active = oid === activeLoadout.optic ? 'active' : '';
        return `<button class="tac-btn compact ${active}" data-op-optic="${oid}">${OPTICS[oid].name}</button>`;
      })
      .join('');

    const barrelChips = priSpec.allowedBarrels
      .map((bid) => {
        const active = bid === activeLoadout.barrel ? 'active' : '';
        return `<button class="tac-btn compact ${active}" data-op-barrel="${bid}">${BARRELS[bid].name}</button>`;
      })
      .join('');

    const gripChips = priSpec.allowedGrips
      .map((gid) => {
        const active = gid === activeLoadout.grip ? 'active' : '';
        return `<button class="tac-btn compact ${active}" data-op-grip="${gid}">${GRIPS[gid].name}</button>`;
      })
      .join('');

    const secGadgetChips = selOp.secondaryGadgetOptions
      .map((gid) => {
        const active = gid === this.selectedSecondaryGadgetId ? 'active' : '';
        return `<button class="tac-btn compact ${active}" data-op-secgad="${gid}">${SECONDARY_GADGETS[gid].name} (x${SECONDARY_GADGETS[gid].defaultCount})</button>`;
      })
      .join('');

    const isP2pClient = Boolean(this.p2pSnap?.connected && !this.p2pSnap.isHost);
    const waitingForHost = Boolean(isMatchLock && isP2pClient && this.latestMatchSnap?.waitingForHostReady);
    const openedFromMainMenu = !isMatchLock && this.mainMenuOpen;

    const readyText = waitingForHost
      ? `LOCKED IN ${selOp.callsign} · WAITING FOR HOST`
      : isMatchLock && isP2pClient
        ? `LOCK IN ${selOp.callsign}`
        : isMatchLock
          ? `LOCK IN ${selOp.callsign} &amp; START PREP`
          : openedFromMainMenu
            ? `CONFIRM ${selOp.callsign}`
            : `DEPLOY AS ${selOp.callsign}`;

    const readySub = waitingForHost
      ? 'STANDBY'
      : isMatchLock
        ? 'CONFIRM ▸'
        : openedFromMainMenu
          ? 'BACK TO MENU ▸'
          : 'EQUIP ▸';
    const selTeamCls = selOp.team === 'attacker' ? 'atk' : 'def';

    const barrelSpec = BARRELS[activeLoadout.barrel] ?? BARRELS.standard;
    const gripSpec = GRIPS[activeLoadout.grip] ?? GRIPS.none;
    const statParts: string[] = [];
    if (barrelSpec.fsrmMult < 0.99) statParts.push(`-${Math.round((1 - barrelSpec.fsrmMult) * 100)}% 1st-shot`);
    if (barrelSpec.verticalMult < 0.99) statParts.push(`-${Math.round((1 - barrelSpec.verticalMult) * 100)}% V-recoil`);
    if (barrelSpec.horizontalMult < 0.99) statParts.push(`-${Math.round((1 - barrelSpec.horizontalMult) * 100)}% H-recoil`);
    if (barrelSpec.suppressor) statParts.push(`Suppressed (-${Math.round((1 - barrelSpec.damageMult) * 100)}% DMG)`);
    if (gripSpec.verticalMult < 0.99) statParts.push(`-${Math.round((1 - gripSpec.verticalMult) * 100)}% Grip V-recoil`);
    if (gripSpec.adsTimeMult < 0.99) statParts.push(`+${Math.round((1 - gripSpec.adsTimeMult) * 100)}% faster ADS`);
    const attachStatSummary =
      statParts.length > 0 ? statParts.join(' · ') : 'Baseline recoil & ADS handling';

    this.opSelectPanelEl.classList.toggle('team-atk', lockedTeam === 'attacker');
    this.opSelectPanelEl.classList.toggle('team-def', lockedTeam === 'defender');

    this.opSelectPanelEl.innerHTML = `
      <div class="modal-topbar">
        <div class="modal-title-group">
          <span class="modal-kicker">${
            isMatchLock
              ? `ROUND ${this.latestMatchSnap!.roundNumber} · ${lockedTeam!.toUpperCase()} DEPLOYMENT`
              : 'TACTICAL SQUAD ROSTER · 12 OPERATORS'
          }</span>
          <h2>${isMatchLock ? `SELECT ${lockedTeam!.toUpperCase()} OPERATOR` : 'OPERATORS'}</h2>
        </div>
        <div class="modal-actions">
          ${
            isMatchLock
              ? `<button class="tac-btn compact" id="ui-op-abort-menu">MAIN MENU</button><div class="op-timer-badge">DEPLOY IN <strong id="ui-opselect-timer">${Math.ceil(this.latestMatchSnap!.phaseTimeRemainingSec)}s</strong></div>`
              : `<button class="tac-btn compact" id="ui-op-start-bomb">LAUNCH 5V5 BOMB</button><button class="tac-btn compact active" id="ui-op-close">CLOSE [${formatKeyCodeLabel(this.settings.keybinds.operators)} / ESC]</button>`
          }
        </div>
      </div>

      <div class="opselect-body">
        <div class="op-roster-col">
          <div class="op-roster-group-title atk">ATTACKERS · BREACH · INTEL · VANGUARD</div>
          <div class="op-grid">${renderGroup(ATTACKER_IDS)}</div>
          <div class="op-roster-group-title def">DEFENDERS · DENIAL · ANCHOR · ROAM</div>
          <div class="op-grid">${renderGroup(DEFENDER_IDS)}</div>
        </div>

        <div class="op-dossier ${selTeamCls}">
          <div class="dossier-head">
            <div>
              <div class="dossier-team-tag ${selTeamCls}">${selOp.team === 'attacker' ? 'ATTACKER' : 'DEFENDER'} · ${selOp.roleTitle.toUpperCase()}</div>
              <div class="dossier-name">${selOp.callsign}</div>
            </div>
            <div class="dossier-hp-badge">
              <span>${selOp.maxHp}</span>
              <small>HP</small>
            </div>
          </div>

          <div class="dossier-stats-row">
            <div class="dossier-stat-item">
              <span class="dossier-stat-lbl">ARMOR</span>
              <div class="dossier-pips">${renderRatingPips(selOp.armor)}</div>
            </div>
            <div class="dossier-stat-item">
              <span class="dossier-stat-lbl">SPEED</span>
              <div class="dossier-pips">${renderRatingPips(selOp.speed)}</div>
            </div>
            ${selOp.usesBallisticShieldPrimary ? `<div class="dossier-shield-pill">BALLISTIC SHIELD</div>` : ''}
          </div>

          <div class="dossier-gadget-box ${selTeamCls}">
            <div class="dossier-gadget-kicker">SIGNATURE GADGET</div>
            <div class="dossier-gadget-name">${selOp.signatureGadget.name.toUpperCase()}</div>
            <div class="dossier-desc">${selOp.signatureGadget.description}</div>
          </div>

          <div class="dossier-loadout-section">
            <div class="section-label" style="margin-top:0;">${selOp.usesBallisticShieldPrimary ? 'SHIELD SIDEARM' : 'PRIMARY FIREARM'}</div>
            <div class="chip-row">${primaryChips}</div>

            <div class="op-attach-block">
              <div class="op-attach-row"><span class="op-attach-label">OPTIC</span>${opticChips}</div>
              <div class="op-attach-row"><span class="op-attach-label">BARREL</span>${barrelChips}</div>
              ${priSpec.allowedGrips.length > 1 ? `<div class="op-attach-row"><span class="op-attach-label">GRIP</span>${gripChips}</div>` : ''}
              <div class="op-attach-stats">${attachStatSummary}</div>
            </div>

            <div class="dossier-sidearm-row">
              <span>SIDEARM</span>
              <strong>${WEAPONS[selOp.secondaryWeapon].name}${selOp.secondarySuppressedDefault ? ' · SUPPRESSED' : ''}</strong>
            </div>

            <div class="section-label" style="margin-top:6px;">SECONDARY GADGET</div>
            <div class="chip-row">${secGadgetChips}</div>
          </div>

          <button class="aaa-cta-btn op-ready-btn" id="ui-op-ready-btn" ${waitingForHost ? 'disabled' : ''}>
            <span>${readyText}</span>
            <span class="aaa-cta-arrow">${readySub}</span>
          </button>
        </div>
      </div>
    `;

    this.opSelectTimerEl = this.opSelectPanelEl.querySelector('#ui-opselect-timer');

    this.opSelectPanelEl.querySelector('#ui-op-abort-menu')?.addEventListener('click', () => {
      this.setOperatorSelectOpen(false);
      this.callbacks.onReturnToSandbox?.();
      this.setMainMenuOpen(true);
    });
    this.opSelectPanelEl.querySelector('#ui-op-close')?.addEventListener('click', () => {
      this.setOperatorSelectOpen(false);
    });
    this.opSelectPanelEl.querySelector('#ui-op-start-bomb')?.addEventListener('click', () => {
      this.setOperatorSelectOpen(false);
      this.setMainMenuOpen(false);
      if (this.callbacks.onMainMenuPlay) {
        const mapId: MapId =
          this.mainMenuMapId === 'firing_range' ? 'suburban_compound' : this.mainMenuMapId;
        this.callbacks.onMainMenuPlay('bomb_5v5', mapId, selOp.team);
      } else {
        this.callbacks.onStartBombMatch?.();
      }
    });

    this.opSelectPanelEl.querySelectorAll<HTMLButtonElement>('[data-op-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.opId as OperatorId;
        const op = OPERATORS[id];
        this.selectedOperatorId = id;
        this.selectedPrimaryId = op.primaryOptions[0];
        this.selectedPrimaryLoadout = {
          weaponId: this.selectedPrimaryId,
          ...WEAPONS[this.selectedPrimaryId].defaultAttachments,
        };
        this.selectedSecondaryGadgetId = op.secondaryGadgetOptions[0];
        if (!isMatchLock && this.mainMenuOpen) {
          this.mainMenuSide = op.team;
        }
        this.callbacks.onSelectOperator?.(
          this.selectedOperatorId,
          this.selectedPrimaryId,
          this.selectedSecondaryGadgetId,
        );
        this.renderOperatorSelectContents();
      });
    });

    this.opSelectPanelEl.querySelectorAll<HTMLButtonElement>('[data-op-primary]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedPrimaryId = btn.dataset.opPrimary as WeaponId;
        this.selectedPrimaryLoadout = {
          weaponId: this.selectedPrimaryId,
          ...WEAPONS[this.selectedPrimaryId].defaultAttachments,
        };
        this.callbacks.onSelectOperator?.(
          this.selectedOperatorId,
          this.selectedPrimaryId,
          this.selectedSecondaryGadgetId,
        );
        this.renderOperatorSelectContents();
      });
    });

    this.opSelectPanelEl.querySelectorAll<HTMLButtonElement>('[data-op-optic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const optic = btn.dataset.opOptic as OpticId;
        this.selectedPrimaryLoadout = { ...this.selectedPrimaryLoadout, optic };
        this.callbacks.onSelectPrimaryAttachment?.('optic', optic);
        this.renderOperatorSelectContents();
      });
    });

    this.opSelectPanelEl.querySelectorAll<HTMLButtonElement>('[data-op-barrel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const barrel = btn.dataset.opBarrel as BarrelId;
        this.selectedPrimaryLoadout = { ...this.selectedPrimaryLoadout, barrel };
        this.callbacks.onSelectPrimaryAttachment?.('barrel', barrel);
        this.renderOperatorSelectContents();
      });
    });

    this.opSelectPanelEl.querySelectorAll<HTMLButtonElement>('[data-op-grip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const grip = btn.dataset.opGrip as GripId;
        this.selectedPrimaryLoadout = { ...this.selectedPrimaryLoadout, grip };
        this.callbacks.onSelectPrimaryAttachment?.('grip', grip);
        this.renderOperatorSelectContents();
      });
    });

    this.opSelectPanelEl.querySelectorAll<HTMLButtonElement>('[data-op-secgad]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedSecondaryGadgetId = btn.dataset.opSecgad as SecondaryGadgetId;
        this.callbacks.onSelectOperator?.(
          this.selectedOperatorId,
          this.selectedPrimaryId,
          this.selectedSecondaryGadgetId,
        );
        this.renderOperatorSelectContents();
      });
    });

    this.opSelectPanelEl.querySelector('#ui-op-ready-btn')?.addEventListener('click', () => {
      if (isMatchLock && isP2pClient) {
        this.callbacks.onConfirmOperatorReady?.();
        if (this.latestMatchSnap) {
          this.latestMatchSnap = { ...this.latestMatchSnap, waitingForHostReady: true };
        }
        this.renderOperatorSelectContents();
        return;
      }
      // Close modal BEFORE confirming ready so pointer lock & input enable cleanly without fighting exitPointerLock()
      this.setOperatorSelectOpen(false);
      if (isMatchLock) {
        this.callbacks.onConfirmOperatorReady?.();
      }
      if (!this.isAnyModalOpen()) {
        this.callbacks.onRequestLock();
      }
    });
  }

  private renderDrawerContents(): void {
    const panel = document.getElementById('ui-drawer-panel');
    if (!panel) return;
    const spec = WEAPONS[this.loadout.weaponId];

    const weaponBtns = WEAPON_IDS.map((id) => {
      const w = WEAPONS[id];
      const active = id === this.loadout.weaponId ? 'active' : '';
      return `<button class="tac-btn compact ${active}" data-weapon="${id}">${w.name}</button>`;
    }).join('');

    const opticBtns = spec.allowedOptics
      .map((id) => {
        const active = id === this.loadout.optic ? 'active' : '';
        return `<button class="tac-btn compact ${active}" data-optic="${id}">${OPTICS[id].name}</button>`;
      })
      .join('');

    const barrelBtns = spec.allowedBarrels
      .map((id) => {
        const active = id === this.loadout.barrel ? 'active' : '';
        return `<button class="tac-btn compact ${active}" data-barrel="${id}">${BARRELS[id].name}</button>`;
      })
      .join('');

    const gripBtns = spec.allowedGrips
      .map((id) => {
        const active = id === this.loadout.grip ? 'active' : '';
        return `<button class="tac-btn compact ${active}" data-grip="${id}">${GRIPS[id].name}</button>`;
      })
      .join('');

    const armorBtns = ([100, 110, 125] as const)
      .map((hp) => {
        const active = hp === this.dummyArmorHp ? 'active' : '';
        return `<button class="tac-btn compact ${active}" data-armor="${hp}">${hp} HP</button>`;
      })
      .join('');

    const mapBtns = ALL_MAP_IDS.map((mid) => {
      const m = MAP_CATALOG[mid];
      const active = mid === this.currentMapId ? 'active' : '';
      return `<button class="tac-btn compact ${active}" data-map-id="${mid}">${m.name}</button>`;
    }).join('');

    const curMapMeta = MAP_CATALOG[this.currentMapId];
    const sitePairBtns =
      curMapMeta.sitePairs.length > 1
        ? curMapMeta.sitePairs
            .map((sp, idx) => {
              const active = idx === this.currentSitePairIndex ? 'active' : '';
              return `<button class="tac-btn compact ${active}" data-site-pair="${idx}">${sp.label}</button>`;
            })
            .join('')
        : '';

    const inMatch = Boolean(this.latestMatchSnap && this.latestMatchSnap.mode !== 'sandbox');
    const curOp = OPERATORS[this.selectedOperatorId];

    // Normalized 0–100 Gunsmith bar values (COD MW style)
    const effectiveDmg = spec.pellets > 1 ? Math.min(100, Math.round((spec.damageNear * spec.pellets) / 2.4)) : Math.min(100, Math.round((spec.damageNear / 72) * 100));
    const rpmPct = Math.min(100, Math.round((spec.rpm / 1100) * 100));
    const adsMs = Math.round(spec.adsTime * GRIPS[this.loadout.grip].adsTimeMult * 1000);
    const mobilityPct = Math.max(18, Math.min(100, Math.round(115 - adsMs * 0.22)));
    const rangePct = Math.min(100, Math.round((spec.falloffEnd / 45) * 100));

    const leftColumnHtml = inMatch
      ? `
        <div class="gs-card">
          <div class="section-label" style="margin-top:0;">DEPLOYED OPERATOR (LOCKED IN ROUND)</div>
          <div class="setting-row"><span>Operation Map</span><strong>${curMapMeta.name}</strong></div>
          <div class="setting-row"><span>Operator</span><strong>${curOp.callsign} · ${curOp.team.toUpperCase()}</strong></div>
          <div class="setting-row"><span>Role &amp; Rating</span><strong>${curOp.roleTitle} · ${curOp.armor}A/${curOp.speed}S</strong></div>
          <div class="setting-row"><span>Signature Gadget</span><strong>${curOp.signatureGadget.name}</strong></div>
          <div class="setting-row"><span>Secondary Gadget</span><strong>${SECONDARY_GADGETS[this.selectedSecondaryGadgetId].name}</strong></div>
          <div class="setting-row"><span>Equipped Weapon</span><strong>${spec.name}</strong></div>
          <div class="setting-row" style="border-bottom:none;"><span>Attachments</span><strong>${OPTICS[this.loadout.optic].name} · ${BARRELS[this.loadout.barrel].name} · ${GRIPS[this.loadout.grip].name}</strong></div>
          <div class="settings-hint">
            Operator &amp; weapon swaps lock during live rounds. Customize your next operator between rounds or in Firing Range.
          </div>
        </div>
      `
      : `
        <div class="gs-card">
          <div class="section-label" style="margin-top:0;">OPERATION MAP</div>
          <div class="chip-row">${mapBtns}</div>
          ${sitePairBtns ? `<div class="section-label">BOMB SITE PAIR</div><div class="chip-row">${sitePairBtns}</div>` : ''}

          <div class="section-label">ARMORY FIREARMS (12)</div>
          <div class="chip-row">${weaponBtns}</div>

          <div class="section-label">OPTIC SIGHT</div>
          <div class="chip-row">${opticBtns}</div>

          <div class="section-label">BARREL MUZZLE</div>
          <div class="chip-row">${barrelBtns}</div>

          <div class="section-label">UNDERBARREL GRIP</div>
          <div class="chip-row">${gripBtns}</div>

          <div class="section-label">TARGET ARMOR CLASS</div>
          <div class="chip-row">${armorBtns}</div>
        </div>
      `;

    panel.innerHTML = `
      <div class="modal-topbar">
        <div class="modal-title-group">
          <span class="modal-kicker">${curMapMeta.name} · ${inMatch ? 'ACTIVE MATCH' : 'SANDBOX ARMORY'}</span>
          <h2>${inMatch ? 'MATCH STATUS &amp; TUNING' : 'GUNSMITH &amp; LOADOUT'}</h2>
        </div>
        <div class="modal-actions">
          <button class="tac-btn compact" id="ui-drawer-mainmenu">MAIN MENU</button>
          <button class="tac-btn compact" id="ui-drawer-settings">SETTINGS</button>
          ${!inMatch ? `<button class="tac-btn compact" id="ui-open-opselect">OPERATORS [${formatKeyCodeLabel(this.settings.keybinds.operators)}]</button>` : ''}
          <button class="tac-btn compact" id="ui-open-p2p">CUSTOM P2P [${formatKeyCodeLabel(this.settings.keybinds.p2pLobby)}]</button>
          <button class="tac-btn compact active" id="ui-close-drawer">RESUME [TAB]</button>
        </div>
      </div>

      <div class="gs-mode-bar">
        <span class="gs-mode-lbl">${inMatch ? 'SESSION ACTIONS' : 'QUICK DEPLOY'}</span>
        <div class="modal-actions">
          ${
            inMatch
              ? `<button class="tac-btn compact" id="ui-return-sandbox">RETURN TO FIRING RANGE</button>`
              : `<button class="tac-btn compact active" id="ui-launch-bomb">5V5 BOMB</button><button class="tac-btn compact" id="ui-launch-tdm">TEAM DEATHMATCH</button><button class="tac-btn compact" id="ui-launch-training">TRAINING GROUNDS</button>`
          }
        </div>
      </div>

      <div class="drawer-grid">
        ${leftColumnHtml}
        <div class="gs-right-stack">
          <div class="gs-card">
            <div class="gs-weapon-head">
              <div>
                <div class="section-label" style="margin:0;">WEAPON TELEMETRY</div>
                <div class="gs-weapon-title">${spec.name}</div>
              </div>
              <div class="gs-caliber-badge">${spec.caliber} · ${spec.magSize}${spec.canChamberPlusOne ? '+1' : ''} RDS</div>
            </div>
            <div class="gs-bars">
              <div class="gs-bar-row">
                <span>DAMAGE</span>
                <div class="gs-bar-track"><div class="gs-bar-fill" style="width:${effectiveDmg}%"></div></div>
                <strong>${spec.damageNear}${spec.pellets > 1 ? 'x' + spec.pellets : ''}/${spec.damageFar}</strong>
              </div>
              <div class="gs-bar-row">
                <span>FIRE RATE</span>
                <div class="gs-bar-track"><div class="gs-bar-fill" style="width:${rpmPct}%"></div></div>
                <strong>${spec.rpm} RPM</strong>
              </div>
              <div class="gs-bar-row">
                <span>ADS SPEED</span>
                <div class="gs-bar-track"><div class="gs-bar-fill" style="width:${mobilityPct}%"></div></div>
                <strong>${adsMs} ms</strong>
              </div>
              <div class="gs-bar-row">
                <span>RANGE</span>
                <div class="gs-bar-track"><div class="gs-bar-fill" style="width:${rangePct}%"></div></div>
                <strong>${spec.falloffStart}–${spec.falloffEnd}m</strong>
              </div>
            </div>
          </div>

          <div class="gs-card">
            <div class="section-label" style="margin-top:0;">QUICK TUNING</div>
            <div class="setting-row">
              <span>Horizontal FOV (<strong id="val-fov">${this.settings.fovHorizontalDeg}°</strong>)</span>
              <input type="range" id="set-fov" min="70" max="105" step="1" value="${this.settings.fovHorizontalDeg}" />
            </div>
            <div class="setting-row">
              <span>Hip Sensitivity (<strong id="val-sens">${(this.settings.hipSensitivity * 1000).toFixed(1)}</strong>)</span>
              <input type="range" id="set-sens" min="0.5" max="6.0" step="0.1" value="${(this.settings.hipSensitivity * 1000).toFixed(1)}" />
            </div>
            <div class="setting-row">
              <span>ADS Multiplier (<strong id="val-ads">${this.settings.adsSensitivityMultiplier.toFixed(2)}x</strong>)</span>
              <input type="range" id="set-ads" min="0.4" max="1.8" step="0.05" value="${this.settings.adsSensitivityMultiplier}" />
            </div>
            <div class="setting-row">
              <span>Render Scale (<strong id="val-scale">${Math.round(this.settings.renderScale * 100)}%</strong>)</span>
              <input type="range" id="set-scale" min="0.5" max="1.5" step="0.05" value="${this.settings.renderScale}" />
            </div>
            <div class="setting-row">
              <span>Dynamic Resolution (60 FPS)</span>
              <input type="checkbox" id="set-dynres" ${this.settings.dynamicResolution ? 'checked' : ''} />
            </div>
            <div class="setting-row">
              <span>Toggle Modes</span>
              <div class="gs-toggle-pair">
                <label><input type="checkbox" id="set-tads" ${this.settings.toggleAds ? 'checked' : ''} /> ADS</label>
                <label><input type="checkbox" id="set-tlean" ${this.settings.toggleLean ? 'checked' : ''} /> Lean</label>
              </div>
            </div>
            <div class="setting-row" style="border-bottom:none;padding-bottom:0;">
              <span>Master Audio (<strong id="val-vol">${Math.round(this.settings.masterVolume * 100)}%</strong>)</span>
              <input type="range" id="set-vol" min="0" max="1" step="0.05" value="${this.settings.masterVolume}" />
            </div>
          </div>
        </div>
      </div>
    `;

    panel.querySelector('#ui-close-drawer')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.callbacks.onRequestLock();
    });
    panel.querySelector('#ui-drawer-mainmenu')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.setMainMenuOpen(true);
    });
    panel.querySelector('#ui-drawer-settings')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.setSettingsOpen(true, 'controls');
    });
    panel.querySelector('#ui-open-opselect')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.setOperatorSelectOpen(true);
    });
    panel.querySelector('#ui-open-p2p')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.setP2pLobbyOpen(true);
    });
    panel.querySelector('#ui-launch-bomb')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      if (this.callbacks.onStartGameMode) this.callbacks.onStartGameMode('bomb_5v5');
      else this.callbacks.onStartBombMatch?.();
    });
    panel.querySelector('#ui-launch-tdm')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.callbacks.onStartGameMode?.('tdm');
    });
    panel.querySelector('#ui-launch-training')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.callbacks.onStartGameMode?.('training_grounds');
    });
    panel.querySelector('#ui-return-sandbox')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.callbacks.onReturnToSandbox?.();
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-map-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mid = btn.dataset.mapId as MapId;
        this.currentMapId = mid;
        this.currentSitePairIndex = 0;
        this.callbacks.onSelectMap?.(mid, 0);
        this.renderDrawerContents();
      });
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-site-pair]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.sitePair);
        this.currentSitePairIndex = idx;
        this.callbacks.onSelectMap?.(this.currentMapId, idx);
        this.renderDrawerContents();
      });
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.weapon as WeaponId;
        const nextSpec = WEAPONS[id];
        this.loadout = {
          weaponId: id,
          optic: nextSpec.defaultAttachments.optic,
          barrel: nextSpec.defaultAttachments.barrel,
          grip: nextSpec.defaultAttachments.grip,
        };
        this.callbacks.onSelectLoadout({ ...this.loadout });
        this.renderDrawerContents();
      });
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-optic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.loadout.optic = btn.dataset.optic as OpticId;
        this.callbacks.onSelectLoadout({ ...this.loadout });
        this.renderDrawerContents();
      });
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-barrel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.loadout.barrel = btn.dataset.barrel as BarrelId;
        this.callbacks.onSelectLoadout({ ...this.loadout });
        this.renderDrawerContents();
      });
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-grip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.loadout.grip = btn.dataset.grip as GripId;
        this.callbacks.onSelectLoadout({ ...this.loadout });
        this.renderDrawerContents();
      });
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-armor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hp = Number(btn.dataset.armor) as 100 | 110 | 125;
        this.dummyArmorHp = hp;
        this.callbacks.onChangeDummyArmor(hp);
        this.renderDrawerContents();
      });
    });

    const emitSettings = () => this.callbacks.onChangeSettings({ ...this.settings });

    panel.querySelector<HTMLInputElement>('#set-fov')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.fovHorizontalDeg = v;
      const lbl = panel.querySelector('#val-fov');
      if (lbl) lbl.textContent = `${v}°`;
      emitSettings();
    });
    panel.querySelector<HTMLInputElement>('#set-sens')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.hipSensitivity = v / 1000;
      const lbl = panel.querySelector('#val-sens');
      if (lbl) lbl.textContent = v.toFixed(1);
      emitSettings();
    });
    panel.querySelector<HTMLInputElement>('#set-ads')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.adsSensitivityMultiplier = v;
      const lbl = panel.querySelector('#val-ads');
      if (lbl) lbl.textContent = `${v.toFixed(2)}x`;
      emitSettings();
    });
    panel.querySelector<HTMLInputElement>('#set-scale')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.renderScale = v;
      const lbl = panel.querySelector('#val-scale');
      if (lbl) lbl.textContent = `${Math.round(v * 100)}%`;
      emitSettings();
    });
    panel.querySelector<HTMLInputElement>('#set-dynres')?.addEventListener('change', (e) => {
      this.settings.dynamicResolution = (e.target as HTMLInputElement).checked;
      emitSettings();
    });
    panel.querySelector<HTMLInputElement>('#set-tads')?.addEventListener('change', (e) => {
      this.settings.toggleAds = (e.target as HTMLInputElement).checked;
      emitSettings();
    });
    panel.querySelector<HTMLInputElement>('#set-tlean')?.addEventListener('change', (e) => {
      this.settings.toggleLean = (e.target as HTMLInputElement).checked;
      emitSettings();
    });
    panel.querySelector<HTMLInputElement>('#set-vol')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.settings.masterVolume = v;
      const lbl = panel.querySelector('#val-vol');
      if (lbl) lbl.textContent = `${Math.round(v * 100)}%`;
      emitSettings();
    });
  }

  public syncMapSelection(mapId: MapId, sitePairIndex = 0): void {
    this.currentMapId = mapId;
    this.currentSitePairIndex = sitePairIndex;
    if (this.drawerOpen) {
      this.renderDrawerContents();
    }
  }

  public flashHit(report: HitReport): void {
    this.hitmarkerTimer = report.killed ? 0.26 : 0.14;
    this.hitReadoutTimer = 1.8;
    this.hitmarkerEl.classList.add('active');
    this.hitmarkerEl.classList.toggle('headshot', report.zone === 'head');

    const prefix = report.melee ? 'MELEE · ' : report.wallbang ? 'WALLBANG · ' : '';
    const killTag = report.killed ? ' // ELIMINATED' : '';
    if (report.zone === 'head' && report.killed) {
      this.hitReadoutEl.textContent = `${prefix}HEADSHOT · LETHAL · ${report.distance}M${killTag}`;
    } else {
      const zoneTag = report.zone.toUpperCase();
      this.hitReadoutEl.textContent = `${prefix}${zoneTag} ${report.damage} DMG · ${report.distance}M${killTag}`;
    }
    this.hitReadoutEl.classList.add('visible');
    this.hitReadoutEl.classList.toggle('headshot', report.zone === 'head');

    if (report.killed) {
      this.killBannerTimer = 2.0;
      const tags = [
        report.zone === 'head' ? 'HEADSHOT' : '',
        report.wallbang ? 'WALLBANG' : '',
        report.melee ? 'MELEE' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const pts = report.zone === 'head' ? '+120' : '+100';
      this.killBannerEl.textContent = tags ? `${pts} ELIMINATION · ${tags}` : `${pts} ELIMINATION`;
      this.killBannerEl.classList.add('visible');
      this.killBannerEl.classList.toggle('headshot', report.zone === 'head');
    }
  }

  private renderMinimap(data: MinimapHudData): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const w = this.minimapCanvasEl.width;
    const h = this.minimapCanvasEl.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    // Scale: ~26m radius visible across half the 146px canvas (~2.8 px per meter)
    const pxPerM = 2.85;
    const sinY = Math.sin(data.playerYawRad);
    const cosY = Math.cos(data.playerYawRad);

    const toMapX = (wx: number, wz: number): number => {
      const dx = wx - data.playerX;
      const dz = wz - data.playerZ;
      const localRight = dx * cosY - dz * sinY;
      return cx + localRight * pxPerM;
    };
    const toMapY = (wx: number, wz: number): number => {
      const dx = wx - data.playerX;
      const dz = wz - data.playerZ;
      const localForward = -dx * sinY - dz * cosY;
      return cy - localForward * pxPerM;
    };

    ctx.clearRect(0, 0, w, h);

    // Subtle radar background grid
    ctx.fillStyle = 'rgba(10, 14, 20, 0.88)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (const r of [24, 48]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw room footprints (current floor bright, other indoor floors dim)
    const activeFloor = data.playerFloor === 'EXT' ? '1F' : data.playerFloor;
    for (let i = 0; i < data.rooms.length; i++) {
      const rm = data.rooms[i];
      if (rm.floor === 'EXT') continue;
      const sameFloor = rm.floor === activeFloor;
      const c0x = toMapX(rm.minX, rm.minZ);
      const c0y = toMapY(rm.minX, rm.minZ);
      const c1x = toMapX(rm.maxX, rm.minZ);
      const c1y = toMapY(rm.maxX, rm.minZ);
      const c2x = toMapX(rm.maxX, rm.maxZ);
      const c2y = toMapY(rm.maxX, rm.maxZ);
      const c3x = toMapX(rm.minX, rm.maxZ);
      const c3y = toMapY(rm.minX, rm.maxZ);

      ctx.beginPath();
      ctx.moveTo(c0x, c0y);
      ctx.lineTo(c1x, c1y);
      ctx.lineTo(c2x, c2y);
      ctx.lineTo(c3x, c3y);
      ctx.closePath();
      ctx.fillStyle = sameFloor ? 'rgba(148, 163, 184, 0.22)' : 'rgba(71, 85, 105, 0.07)';
      ctx.fill();
      ctx.strokeStyle = sameFloor ? 'rgba(226, 232, 240, 0.42)' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = sameFloor ? 1.15 : 0.7;
      ctx.stroke();
    }

    // Bomb sites A / B
    for (let i = 0; i < data.sites.length; i++) {
      const s = data.sites[i];
      if (data.localTeam === 'attacker' && !s.discovered) continue;
      let sx = toMapX(s.x, s.z);
      let sy = toMapY(s.x, s.z);
      const vx = sx - cx;
      const vy = sy - cy;
      const distPx = Math.hypot(vx, vy);
      if (distPx > 60) {
        sx = cx + (vx / distPx) * 60;
        sy = cy + (vy / distPx) * 60;
      }
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(sx - 6, sy - 6, 12, 12);
      ctx.fillStyle = '#090a0c';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.id, sx, sy + 0.5);
    }

    // Planted defuser pulsing beacon
    if (data.defuser) {
      let dx = toMapX(data.defuser.x, data.defuser.z);
      let dy = toMapY(data.defuser.x, data.defuser.z);
      const vx = dx - cx;
      const vy = dy - cy;
      const distPx = Math.hypot(vx, vy);
      if (distPx > 60) {
        dx = cx + (vx / distPx) * 60;
        dy = cy + (vy / distPx) * 60;
      }
      ctx.beginPath();
      ctx.arc(dx, dy, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    // Friendly teammates (Blue for Attackers, Orange for Defenders — consistent with scoreboard & IFF!)
    const allyColor = data.localTeam === 'defender' ? '#fb923c' : '#38bdf8';
    for (let i = 0; i < data.allies.length; i++) {
      const a = data.allies[i];
      const ax = toMapX(a.x, a.z);
      const ay = toMapY(a.x, a.z);
      if (ax < 4 || ax > w - 4 || ay < 4 || ay > h - 4) continue;
      ctx.beginPath();
      ctx.arc(ax, ay, a.floor === data.playerFloor ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = allyColor;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Scanned / spotted enemy pings
    for (let i = 0; i < data.enemies.length; i++) {
      const en = data.enemies[i];
      if (!en.scanned) continue;
      const ex = toMapX(en.x, en.z);
      const ey = toMapY(en.x, en.z);
      if (ex < 4 || ex > w - 4 || ey < 4 || ey > h - 4) continue;
      ctx.beginPath();
      ctx.moveTo(ex, ey - 4.5);
      ctx.lineTo(ex + 4.5, ey);
      ctx.lineTo(ex, ey + 4.5);
      ctx.lineTo(ex - 4.5, ey);
      ctx.closePath();
      ctx.fillStyle = '#ef4444';
      ctx.fill();
    }

    // Player FOV cone (always pointing straight UP in player-up minimap)
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 24, -Math.PI * 0.5 - 0.52, -Math.PI * 0.5 + 0.52);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fill();

    // Player directional chevron arrow
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 4.5, cy + 4);
    ctx.lineTo(cx, cy + 1.8);
    ctx.lineTo(cx - 4.5, cy + 4);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#090a0c';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Dynamic North rim tick
    const nRight = sinY;
    const nFwd = cosY;
    const nx = cx + nRight * 63;
    const ny = cy - nFwd * 63;
    ctx.fillStyle = '#f87171';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny);
  }

  public update(
    dt: number,
    fpsState: FpsControllerState,
    weaponSnap: WeaponHudSnapshot,
    telemetry?: TelemetrySnapshot,
    explosives?: ExplosivesHudState,
    m4?: M4HudFrameData,
  ): void {
    this.syncHudModalVisibility();
    const camMode = m4?.intel.mode ?? 'fps';
    this.lastCamMode = camMode;
    const isFpsView = camMode === 'fps';
    const localDeadInMatch = Boolean(
      m4 &&
        m4.match.mode !== 'sandbox' &&
        m4.match.roster.find((r) => r.isLocalPlayer)?.alive === false,
    );
    const liveFpsHud = isFpsView && !localDeadInMatch;

    // Hide crosshair & FPS corner panels while piloting Drone, viewing CCTV, watching Killcam, eliminated, or extending AEGIS shield
    const isShotgun = weaponSnap.weaponId === 'm870_breach' || weaponSnap.weaponId === 'super_shorty';
    this.crosshairEl.classList.toggle('shotgun', isShotgun);
    const gapPx = Math.round((isShotgun ? 15 : 7) + weaponSnap.spreadRad * (isShotgun ? 220 : 340));
    this.crosshairEl.style.setProperty('--gap', `${gapPx}px`);
    const hideCrosshair = !liveFpsHud || Boolean(m4?.gadgets.shieldExtended);
    this.crosshairEl.style.opacity = hideCrosshair
      ? '0'
      : String(Math.max(0, 1 - weaponSnap.adsAlpha * 2.2));
    this.stanceBoxEl.style.display = liveFpsHud ? '' : 'none';
    this.weaponBoxEl.style.display = liveFpsHud ? '' : 'none';
    this.gadgetsEl.style.display = liveFpsHud ? '' : 'none';
    this.compassEl.style.display = liveFpsHud ? '' : 'none';

    const showEliminatedBanner = Boolean(
      localDeadInMatch &&
        isFpsView &&
        m4 &&
        m4.match.phase !== 'round_end_killcam' &&
        m4.match.phase !== 'match_victory' &&
        m4.match.phase !== 'side_swap' &&
        m4.match.phase !== 'operator_select',
    );
    this.eliminatedBannerEl.classList.toggle('active', showEliminatedBanner);
    if (showEliminatedBanner && m4) {
      this.eliminatedTitleEl.textContent = m4.match.lastLocalKillerCallsign
        ? `ELIMINATED BY ${m4.match.lastLocalKillerCallsign}`
        : 'OPERATOR ELIMINATED';
      if (m4.match.mode === 'tdm') {
        this.eliminatedSubEl.textContent = `TEAM DEATHMATCH · RESPAWNING IN ${Math.max(0.1, m4.match.localRespawnTimerSec).toFixed(1)}S`;
      } else if (m4.match.mode === 'training_grounds') {
        this.eliminatedSubEl.textContent = 'TRAINING GROUNDS · OPERATOR DOWN';
      } else {
        const kb = this.settings.keybinds;
        this.eliminatedSubEl.textContent =
          m4.match.localPlayerTeam === 'attacker'
            ? `SPECTATING · PRESS [${formatKeyCodeLabel(kb.drone)}] FOR RECON DRONE`
            : `SPECTATING · PRESS [${formatKeyCodeLabel(kb.cameras)}] FOR CCTV CAMERAS`;
      }
    }

    if (!liveFpsHud || this.isAnyModalOpen()) {
      this.hitmarkerTimer = 0;
      this.hitReadoutTimer = 0;
      this.killBannerTimer = 0;
      this.damageIndicatorTimer = 0;
      this.hitmarkerEl.classList.remove('active');
      this.hitReadoutEl.classList.remove('visible');
      this.killBannerEl.classList.remove('visible');
      this.fxDamageRingEl.style.opacity = '0';
      this.fxLowHpEl.style.opacity = '0';
    } else {
      if (this.hitmarkerTimer > 0) {
        this.hitmarkerTimer -= dt;
        if (this.hitmarkerTimer <= 0) this.hitmarkerEl.classList.remove('active');
      }
      if (this.hitReadoutTimer > 0) {
        this.hitReadoutTimer -= dt;
        if (this.hitReadoutTimer <= 0) this.hitReadoutEl.classList.remove('visible');
      }
      if (this.killBannerTimer > 0) {
        this.killBannerTimer -= dt;
        if (this.killBannerTimer <= 0) this.killBannerEl.classList.remove('visible');
      }
      if (this.damageIndicatorTimer > 0) {
        this.damageIndicatorTimer = Math.max(0, this.damageIndicatorTimer - dt);
        this.fxDamageRingEl.style.opacity = String(
          Number(Math.min(1, this.damageIndicatorTimer / 0.55).toFixed(2)),
        );
      }
    }

    // Stance SVG Silhouette & HP
    const svgKey = `${fpsState.stance}:${fpsState.leanDir}:${fpsState.isRappelling ? 1 : 0}`;
    if (svgKey !== this.lastStanceSvgKey) {
      this.lastStanceSvgKey = svgKey;
      this.stanceSvgEl.innerHTML = renderStanceSvg(fpsState.stance, fpsState.leanDir, fpsState.isRappelling);
    }
    const stanceTitle = fpsState.isRappelling
      ? fpsState.rappelInverted
        ? 'RAPPEL INVERTED'
        : 'RAPPEL'
      : fpsState.isVaulting
        ? 'VAULT'
        : fpsState.stance.toUpperCase();
    this.stanceLabelEl.textContent = stanceTitle;

    const leanTxt =
      fpsState.leanDir < 0 ? 'LEAN L' : fpsState.leanDir > 0 ? 'LEAN R' : '';
    const paceTxt = fpsState.isSprinting
      ? 'SPRINT'
      : fpsState.isWalking
        ? 'WALK'
        : '';
    const stanceMeta = [leanTxt, paceTxt].filter(Boolean).join(' · ');
    this.stanceSubEl.textContent = stanceMeta;

    // Local operator HP & badge
    if (m4) {
      this.latestMatchSnap = m4.match;
      if (this.opSelectOpen && this.opSelectTimerEl && m4.match.phase === 'operator_select') {
        this.opSelectTimerEl.textContent = `${Math.max(0, Math.ceil(m4.match.phaseTimeRemainingSec))}s`;
      }
      const op = OPERATORS[m4.gadgets.operatorId];
      const localSlot = m4.match.roster.find((r) => r.isLocalPlayer);
      const hp = Math.round(localSlot?.hp ?? op.maxHp);
      const maxHp = localSlot?.maxHp ?? op.maxHp;
      this.hpTextEl.textContent = String(hp);
      const pct = Math.min(100, Math.round((hp / maxHp) * 100));
      this.hpFillEl.style.width = `${pct}%`;
      this.hpFillEl.classList.toggle('overheal', hp > maxHp);
      this.hpFillEl.classList.toggle('low', hp <= 35);
      if (liveFpsHud && !this.isAnyModalOpen()) {
        this.fxLowHpEl.style.opacity = hp > 0 && hp <= 35 ? '0.85' : '0';
      }

      const chipMarkup =
        `<span class="op-badge ${op.team}">${op.callsign}</span>` +
        `<span class="op-role-meta">${op.armor}A/${op.speed}S</span>`;
      if (chipMarkup !== this.lastOpChipMarkup) {
        this.lastOpChipMarkup = chipMarkup;
        this.opChipRowEl.innerHTML = chipMarkup;
      }

      const mapTitle = m4.mapName ?? MAP_CATALOG[this.currentMapId].name;
      this.topLeftTitleEl.textContent = mapTitle;

      const kb = this.settings.keybinds;
      const moveLbl = `${formatKeyCodeLabel(kb.moveForward)}${formatKeyCodeLabel(kb.moveLeft)}${formatKeyCodeLabel(kb.moveBack)}${formatKeyCodeLabel(kb.moveRight)}`;
      const droneLbl = formatKeyCodeLabel(kb.drone);
      const camsLbl = formatKeyCodeLabel(kb.cameras);
      this.topLeftSubEl.textContent = '';

      if (this.scoreboardOpen) {
        const sbKey = `${m4.match.roundNumber}:${m4.match.attackerScore}:${m4.match.defenderScore}:${m4.match.roster.map((r) => `${r.alive ? 1 : 0}${r.kills}${r.deaths}`).join('')}`;
        if (sbKey !== this.lastScoreboardKey) {
          this.lastScoreboardKey = sbKey;
          this.renderScoreboardContents();
        }
      }

      // Compass & Room Callout
      this.compassHeadingEl.textContent = formatCompassHeading(fpsState.yawRad);
      this.compassFloorEl.textContent = m4.calloutFloor;
      this.compassCalloutEl.textContent = m4.calloutName;

      // Top-Center Match Bar (shown in active Bomb / TDM / Training match)
      const showMatchBar = m4.match.mode !== 'sandbox';
      this.matchBarEl.classList.toggle('visible', showMatchBar);
      if (showMatchBar) {
        const atkPips = m4.match.roster
          .filter((r) => r.team === 'attacker')
          .map(
            (r) =>
              `<span class="match-pip atk ${r.alive ? 'alive' : 'dead'} ${r.isLocalPlayer ? 'local' : ''}" title="${r.callsign}"></span>`,
          )
          .join('');
        const defPips = m4.match.roster
          .filter((r) => r.team === 'defender')
          .map(
            (r) =>
              `<span class="match-pip def ${r.alive ? 'alive' : 'dead'} ${r.isLocalPlayer ? 'local' : ''}" title="${r.callsign}"></span>`,
          )
          .join('');
        const phaseTxt =
          m4.match.mode === 'tdm'
            ? `TDM · FIRST TO ${m4.match.tdmTargetKills}${m4.match.localRespawnTimerSec > 0 ? ` · RESPAWN ${m4.match.localRespawnTimerSec.toFixed(1)}S` : ''}`
            : m4.match.mode === 'training_grounds'
              ? `TRAINING · ${m4.match.hostilesRemaining} HOSTILES LEFT`
              : m4.match.phase === 'prep_phase'
                ? m4.match.localPlayerTeam === 'defender'
                  ? 'PREP · FORTIFY SITES'
                  : `PREP · SITES: ${m4.intel.discoveredSites.length > 0 ? m4.intel.discoveredSites.join('/') : '??'}`
                : m4.match.phase === 'post_plant'
                  ? `DEFUSER PLANTED · SITE ${m4.match.defuser.plantedSite ?? 'A'}`
                  : m4.match.phase.replace(/_/g, ' ').toUpperCase();
        const urgent = m4.match.phase === 'post_plant' || m4.match.phaseTimeRemainingSec <= 15;
        const barMarkup =
          `<div class="match-pips">${atkPips}</div>` +
          `<div class="match-score atk">${m4.match.attackerScore}</div>` +
          `<div class="match-center-clock">` +
          `<div class="match-timer ${urgent ? 'urgent' : ''}">${formatClock(m4.match.phaseTimeRemainingSec)}</div>` +
          `<div class="match-phase-lbl">${m4.match.mode === 'bomb_5v5' ? `R${m4.match.roundNumber} · ` : ''}${phaseTxt}</div>` +
          `</div>` +
          `<div class="match-score def">${m4.match.mode === 'training_grounds' ? m4.match.hostilesRemaining : m4.match.defenderScore}</div>` +
          `<div class="match-pips">${defPips}</div>`;
        if (barMarkup !== this.lastMatchBarMarkup) {
          this.lastMatchBarMarkup = barMarkup;
          this.matchBarEl.innerHTML = barMarkup;
        }
      }

      // Compact Bomb Objective Strip right beneath the match bar during live Bomb FPS play
      let objText = '';
      if (liveFpsHud && m4.match.mode === 'bomb_5v5') {
        if (m4.match.phase === 'action_phase') {
          if (m4.match.localPlayerTeam === 'attacker') {
            const hasDefuser =
              localSlot !== undefined && m4.match.defuser.carrierSlotId === localSlot.slotId;
            const prefix = hasDefuser ? 'DEFUSER CARRIED · ' : '';
            objText =
              m4.intel.discoveredSites.length > 0
                ? `${prefix}BREACH & PLANT AT SITE ${m4.intel.discoveredSites.join(' / ')}`
                : `${prefix}LOCATE & PLANT AT SITE [A] / [B]`;
          } else {
            objText = 'DEFEND BOMB SITES [A] & [B] · PREVENT PLANT';
          }
        } else if (m4.match.phase === 'post_plant') {
          const siteLbl = m4.match.defuser.plantedSite ?? 'A';
          objText =
            m4.match.localPlayerTeam === 'attacker'
              ? `DEFUSER ACTIVE AT SITE ${siteLbl} · PROTECT BRIEFCASE`
              : `DEFUSER PLANTED AT SITE ${siteLbl} · RETAKE & DISARM`;
        } else if (m4.match.phase === 'prep_phase' && m4.match.localPlayerTeam === 'defender') {
          objText = 'FORTIFY SITES [A] & [B] · REINFORCE WALLS & OPEN ROTATIONS';
        }
      }
      this.objectivePillEl.classList.toggle('visible', objText.length > 0);
      this.objectivePillEl.classList.toggle('urgent', m4.match.phase === 'post_plant');
      if (objText && this.objectivePillEl.textContent !== objText) {
        this.objectivePillEl.textContent = objText;
      }

      // Auto-open Operator Select modal cleanly when entering operator_select phase
      if (m4.match.phase === 'operator_select' && this.lastAutoOpSelectRound !== m4.match.roundNumber) {
        this.lastAutoOpSelectRound = m4.match.roundNumber;
        this.syncOperatorSelection(m4.operatorSelection);
        this.setOperatorSelectOpen(true);
      } else if (m4.match.phase !== 'operator_select' && this.lastAutoOpSelectRound !== -1 && this.opSelectOpen && m4.match.mode !== 'sandbox') {
        this.setOperatorSelectOpen(false);
      }
      if (m4.match.mode === 'sandbox') {
        this.lastAutoOpSelectRound = -1;
      }

      // Defuser 7s Plant / Disarm Progress Channel Bar
      const planting = m4.match.defuser.isPlanting;
      const disarming = m4.match.defuser.isDisarming;
      this.defuserChannelEl.classList.toggle('visible', planting || disarming);
      if (planting || disarming) {
        const cur = planting ? m4.match.defuser.plantProgressSec : m4.match.defuser.disarmProgressSec;
        const req = planting ? m4.match.defuser.plantRequiredSec : m4.match.defuser.disarmRequiredSec;
        const pctVal = Math.min(100, Math.round((cur / Math.max(0.1, req)) * 100));
        this.defuserChannelTitleEl.textContent = planting
          ? `PLANTING DEFUSER · SITE ${m4.match.inBombSiteId ?? 'A'}`
          : 'DISARMING DEFUSER';
        this.defuserChannelPctEl.textContent = `${pctVal}%`;
        this.defuserChannelFillEl.style.width = `${pctVal}%`;
      }

      // Top-Right Killfeed
      const kfMarkup = m4.match.killfeed
        .map((k) => {
          const kCls = k.killerTeam === 'attacker' ? 'kf-atk' : 'kf-def';
          const vCls = k.victimTeam === 'attacker' ? 'kf-atk' : 'kf-def';
          const tags = [k.headshot ? 'HS' : '', k.wallbang ? 'WB' : ''].filter(Boolean).join('/');
          return `<div class="killfeed-row"><span class="${kCls}">${k.killer}</span><span>[${k.weaponName}${tags ? ' ' + tags : ''}]</span><span class="${vCls}">${k.victim}</span></div>`;
        })
        .join('');
      if (kfMarkup !== this.lastKillfeedMarkup) {
        this.lastKillfeedMarkup = kfMarkup;
        this.killfeedEl.innerHTML = kfMarkup;
      }

      // Fullscreen FX Overlays (Flashbang, Concussion, PULSEWAVE Bio-Scanner)
      this.fxFlashEl.style.opacity = String(m4.gadgets.flashBlindAlpha);
      this.fxConcussEl.style.opacity = String(m4.gadgets.concussionAlpha);
      const bioVisible = m4.gadgets.bioScannerActive && liveFpsHud;
      this.fxBioEl.classList.toggle('active', bioVisible);
      if (bioVisible) {
        this.fxBioHudEl.classList.toggle('jammed', m4.gadgets.bioScannerJammed);
        this.fxBioHudEl.textContent = m4.gadgets.bioScannerJammed
          ? 'PULSEWAVE BIO-SCANNER · RF SIGNAL JAMMED'
          : m4.gadgets.bioScanPings.length > 0
            ? `PULSEWAVE BIO-SCANNER · ${m4.gadgets.bioScanPings.length} CONTACT${m4.gadgets.bioScanPings.length === 1 ? '' : 'S'} DETECTED`
            : 'PULSEWAVE BIO-SCANNER · SCANNING (9M)';

        const bioPingMarkup = m4.gadgets.bioScannerJammed
          ? ''
          : m4.gadgets.bioScanPings
              .filter((p) => p.onScreen)
              .map(
                (p) =>
                  `<div class="bio-cardiac-ping" style="left:${(p.screenX * 100).toFixed(1)}%;top:${(p.screenY * 100).toFixed(1)}%">` +
                  `<div class="bio-cardiac-rings"><span class="bio-cardiac-core"></span></div>` +
                  `<div class="bio-cardiac-label">HEARTBEAT · ${p.bpm} BPM · ${p.distanceM}m</div>` +
                  `</div>`,
              )
              .join('');
        if (bioPingMarkup !== this.lastBioPingsMarkup) {
          this.lastBioPingsMarkup = bioPingMarkup;
          this.fxBioPingsEl.innerHTML = bioPingMarkup;
        }
      } else if (this.lastBioPingsMarkup !== '') {
        this.lastBioPingsMarkup = '';
        this.fxBioPingsEl.innerHTML = '';
      }

      // 3D Projected Tactical Pings (suppressed in Killcam & Bio-Scanner; deterministic screen-space anti-overlap)
      const hideWorldPings = camMode === 'killcam' || bioVisible;
      let pingMarkup = '';
      if (!hideWorldPings) {
        const priority = (k: 'defuser_planted' | 'red_enemy_scan' | 'yellow_waypoint') =>
          k === 'defuser_planted' ? 0 : k === 'red_enemy_scan' ? 1 : 2;
        const visible = m4.intel.pings
          .filter((p) => p.onScreen)
          .map((p) => ({ ...p }))
          .sort((a, b) => priority(a.kind) - priority(b.kind));

        // Deterministic screen-space collision repulsion so no two world ping labels EVER overlap!
        const placed: Array<{ x: number; y: number }> = [];
        for (const p of visible) {
          let py = p.screenY;
          for (let attempt = 0; attempt < 6; attempt++) {
            const clash = placed.find(
              (o) => Math.abs(o.x - p.screenX) < 0.21 && Math.abs(o.y - py) < 0.064,
            );
            if (!clash) break;
            py = py + 0.068 <= 0.78 ? py + 0.068 : Math.max(0.16, clash.y - 0.068);
          }
          p.screenY = Number(Math.max(0.16, Math.min(0.78, py)).toFixed(3));
          placed.push({ x: p.screenX, y: p.screenY });
        }

        pingMarkup = visible
          .map((p) => {
            const cls =
              p.kind === 'defuser_planted'
                ? 'defuser'
                : p.kind === 'red_enemy_scan'
                  ? 'red'
                  : '';
            return `<div class="tac-ping ${cls}" style="left:${(p.screenX * 100).toFixed(1)}%;top:${(p.screenY * 100).toFixed(1)}%"><span class="ping-diamond"></span><span class="ping-text">${p.label} (${p.distanceM}m)</span></div>`;
          })
          .join('');
      }
      if (pingMarkup !== this.lastPingsMarkup) {
        this.lastPingsMarkup = pingMarkup;
        this.pingsLayerEl.innerHTML = pingMarkup;
      }

      // Friendly Squad IFF Overhead Markers (Blue for Attackers, Orange for Defenders — matches scoreboard!)
      let iffMarkup = '';
      if (liveFpsHud && !hideWorldPings && m4.friendlyMarkers && m4.friendlyMarkers.length > 0) {
        const teamCls = m4.match.localPlayerTeam === 'defender' ? 'def' : 'atk';
        const sorted = [...m4.friendlyMarkers].sort((a, b) => a.distanceM - b.distanceM);
        const placedIff: Array<{ x: number; y: number }> = [];
        iffMarkup = sorted
          .map((m) => {
            let py = m.screenY;
            for (let attempt = 0; attempt < 6; attempt++) {
              const clash = placedIff.find(
                (o) => Math.abs(o.x - m.screenX) < 0.15 && Math.abs(o.y - py) < 0.058,
              );
              if (!clash) break;
              py = py - 0.060 >= 0.12 ? py - 0.060 : Math.min(0.84, clash.y + 0.060);
            }
            const clampedY = Math.max(0.12, Math.min(0.84, py));
            placedIff.push({ x: m.screenX, y: clampedY });
            const hpPct = Math.max(0, Math.min(100, Math.round((m.hp / Math.max(1, m.maxHp)) * 100)));
            const showHp = m.distanceM <= 20;
            return (
              `<div class="iff-marker ${teamCls}" style="left:${(m.screenX * 100).toFixed(1)}%;top:${(clampedY * 100).toFixed(1)}%">` +
              `<span class="iff-callsign">${m.callsign} · ${m.distanceM}m</span>` +
              (showHp ? `<span class="iff-hp-track"><span class="iff-hp-fill" style="width:${hpPct}%"></span></span>` : '') +
              `<span class="iff-chevron"></span>` +
              `</div>`
            );
          })
          .join('');
      }
      if (iffMarkup !== this.lastIffMarkup) {
        this.lastIffMarkup = iffMarkup;
        this.iffLayerEl.innerHTML = iffMarkup;
      }

      // 3D Projected Bomb Site / Defuser / Approach Objective Waypoints (C5, with screen-space anti-stack repulsion!)
      let objMarkup = '';
      if (liveFpsHud && !hideWorldPings && m4.objectiveMarkers && m4.objectiveMarkers.length > 0) {
        const placedObj: Array<{ x: number; y: number }> = [];
        objMarkup = m4.objectiveMarkers
          .map((om) => {
            let px = om.screenX;
            let py = om.screenY;
            for (let attempt = 0; attempt < 6; attempt++) {
              const clash = placedObj.find(
                (o) => Math.abs(o.x - px) < 0.065 && Math.abs(o.y - py) < 0.072,
              );
              if (!clash) break;
              px = px + 0.068 <= 0.93 ? px + 0.068 : Math.max(0.07, clash.x - 0.068);
            }
            placedObj.push({ x: px, y: py });
            const floorArrow =
              om.floorDelta === 'above'
                ? ` ▲${om.floorLabel}`
                : om.floorDelta === 'below'
                  ? ` ▼${om.floorLabel}`
                  : '';
            const dirArrow =
              !om.onScreen && om.offscreenAngleDeg !== undefined
                ? `<span class="obj-arrow" style="transform:rotate(${Math.round(om.offscreenAngleDeg)}deg)"></span>`
                : '';
            return (
              `<div class="obj-waypoint ${om.kind}" style="left:${(px * 100).toFixed(1)}%;top:${(py * 100).toFixed(1)}%">` +
              dirArrow +
              `<span class="obj-badge">${om.badge}</span>` +
              `<span class="obj-dist">${om.distanceM}m${floorArrow}</span>` +
              `</div>`
            );
          })
          .join('');
      }
      if (objMarkup !== this.lastObjectivesMarkup) {
        this.lastObjectivesMarkup = objMarkup;
        this.objectivesLayerEl.innerHTML = objMarkup;
      }

      // Top-Left Player-Up Tactical Minimap (C5)
      const showMinimap = Boolean(liveFpsHud && !this.isAnyModalOpen() && m4.minimap);
      this.minimapWrapEl.classList.toggle('visible', showMinimap);
      if (showMinimap && m4.minimap) {
        if (this.minimapFloorEl.textContent !== m4.minimap.playerFloor) {
          this.minimapFloorEl.textContent = m4.minimap.playerFloor;
        }
        this.renderMinimap(m4.minimap);
      }

      // Drone & CCTV / Argus Live Camera Overlay
      const inIntelCam = camMode === 'drone' || camMode === 'cctv';
      this.intelOverlayEl.classList.toggle('active', inIntelCam);
      if (inIntelCam) {
        const status = m4.intel.activeCameraStatus;
        const bad = status !== 'LIVE';
        const isPrepLockedDrone =
          camMode === 'drone' &&
          m4.match.phase === 'prep_phase' &&
          OPERATORS[m4.gadgets.operatorId].team === 'attacker';
        this.intelHeaderEl.innerHTML = `<span class="intel-status-dot ${bad ? 'bad' : ''}"></span><span>${m4.intel.activeCameraLabel ?? 'CAMERA FEED'} · ${status}</span>`;
        this.intelStaticEl.classList.toggle('active', bad);
        if (bad) {
          this.intelStaticTitleEl.textContent = status;
          this.intelStaticSubEl.textContent =
            status === 'RF JAMMED'
              ? isPrepLockedDrone
                ? 'CIPHER SIGNAL JAMMER · DRONE IMMOBILIZED · AWAIT PREP END OR DEPLOY NOW'
                : `CIPHER SIGNAL JAMMER · DRONE IMMOBILIZED · EXIT [${droneLbl}/ESC]`
              : status === 'EMP DISABLED'
                ? 'STATIC EMP DISRUPTION · REBOOTING FEED'
                : isPrepLockedDrone
                  ? 'RECON DRONE DESTROYED · AWAIT ACTION PHASE DEPLOYMENT'
                  : 'CAMERA UNIT DESTROYED';
        }
        const canSkipPrep = !this.p2pSnap?.connected || this.p2pSnap.isHost;
        this.intelDeployBtnEl.classList.toggle('visible', isPrepLockedDrone && canSkipPrep);
        this.intelControlsEl.textContent =
          camMode === 'drone'
            ? !m4.intel.droneAlive
              ? isPrepLockedDrone
                ? canSkipPrep
                  ? 'RECON DRONE DESTROYED · [ENTER] DEPLOY TO ACTION · [ESC] PAUSE'
                  : 'RECON DRONE DESTROYED · AWAIT ACTION PHASE DEPLOYMENT · [ESC] PAUSE'
                : `[${droneLbl}/ESC] RETURN TO OPERATOR VIEW`
              : m4.intel.droneJammed
                ? isPrepLockedDrone
                  ? canSkipPrep
                    ? 'DRONE RF JAMMED · [ENTER] DEPLOY TO ACTION · [ESC] PAUSE'
                    : 'DRONE RF JAMMED · AWAIT PREP PHASE END · [ESC] PAUSE'
                  : `[${droneLbl}/ESC] EXIT JAMMED DRONE · DESTROY OR EMP JAMMER`
                : isPrepLockedDrone
                  ? canSkipPrep
                    ? `[${moveLbl}] DRIVE · [SPACE] JUMP · [X] SCAN · [ENTER] DEPLOY · [ESC] PAUSE`
                    : `[${moveLbl}] DRIVE · [SPACE] JUMP · [X] SCAN · [ESC] PAUSE`
                  : `[${moveLbl}] DRIVE · [SPACE] JUMP · [X] SCAN · [${droneLbl}/ESC] EXIT DRONE`
            : `[LEFT/RIGHT] SWITCH CAM · [MOUSE] PAN/TILT · [X] SCAN · [${camsLbl}/ESC] EXIT CAMS`;
        const tabsMarkup =
          camMode === 'cctv'
            ? m4.intel.cameras
                .map((c) => {
                  const act = c.id === m4.intel.activeCameraId ? 'active' : '';
                  const stateCls = !c.intact ? 'offline' : c.empDisabled ? 'emp' : '';
                  return `<button type="button" class="intel-cam-tab ${act} ${stateCls}" data-cam-id="${c.id}" style="pointer-events:auto;cursor:pointer;">${c.label}</button>`;
                })
                .join('')
            : `<span class="intel-cam-tab active">RECON DRONE · ${m4.intel.droneCallout} · SITES FOUND: ${m4.intel.discoveredSites.join(', ') || 'NONE'}</span>`;
        if (tabsMarkup !== this.lastIntelTabsMarkup) {
          this.lastIntelTabsMarkup = tabsMarkup;
          this.intelCamTabsEl.innerHTML = tabsMarkup;
        }
      } else {
        this.intelDeployBtnEl.classList.remove('visible');
      }

      // End-of-Round Killcam Overlay
      const inKillcam = camMode === 'killcam' && m4.killcam.active;
      this.killcamOverlayEl.classList.toggle('active', inKillcam);
      if (inKillcam && m4.killcam.metadata) {
        const meta = m4.killcam.metadata;
        this.killcamMainEl.textContent = `${meta.killerCallsign}  [${meta.weaponName}]  ${meta.victimCallsign}`;
        this.killcamSubEl.textContent = `${meta.hitZone.toUpperCase()}${meta.wallbang ? ' · WALLBANG' : ''} · ${meta.distanceM}M · ${meta.roundReason}`;
        this.killcamFillEl.style.width = `${Math.round(m4.killcam.progress * 100)}%`;
        this.killcamReticleEl.style.display = m4.killcam.currentAdsAlpha < 0.55 ? '' : 'none';
      }

      // Side Swap & Match Victory Modal Overlay (ALWAYS release Pointer Lock & disable FPS inputs when opening!)
      const eventPhase =
        m4.match.phase === 'side_swap' || m4.match.phase === 'match_victory'
          ? m4.match.phase
          : null;
      const eventKey = eventPhase
        ? `${eventPhase}_${m4.match.mode}_${m4.match.attackerScore}_${m4.match.defenderScore}_${m4.match.hostilesRemaining}_${m4.match.roundNumber}`
        : '';
      const wasEventOpen = this.matchEventBackdropEl.classList.contains('open');
      const nextEventOpen = eventPhase !== null;
      this.matchEventBackdropEl.classList.toggle('open', nextEventOpen);
      if (nextEventOpen !== wasEventOpen) {
        if (nextEventOpen) {
          this.pauseMenuOpen = false;
          this.pauseBackdropEl.classList.remove('open');
          if (document.pointerLockElement) {
            document.exitPointerLock();
          }
        }
        this.syncHudModalVisibility();
        this.callbacks.onDrawerToggle(this.isAnyModalOpen());
      }
      if (eventPhase && eventKey !== this.lastMatchEventKey) {
        this.lastMatchEventKey = eventKey;
        if (eventPhase === 'side_swap') {
          const teamCls = m4.match.localPlayerTeam === 'attacker' ? 'atk' : 'def';
          this.matchEventPanelEl.className = `match-event-panel side-swap`;
          this.matchEventPanelEl.innerHTML = `
            <div class="me-kicker">HALFTIME INTERMISSION</div>
            <h2 class="me-title">SIDE SWAP</h2>
            <div class="me-subtitle">DEPLOYING NEXT AS <strong class="me-team ${teamCls}">${m4.match.localPlayerTeam.toUpperCase()}</strong></div>
            <div class="me-score-strip">
              <div class="me-score-side atk"><span class="me-side-lbl">ATTACKERS</span><strong>${m4.match.attackerScore}</strong></div>
              <span class="me-score-sep">—</span>
              <div class="me-score-side def"><strong>${m4.match.defenderScore}</strong><span class="me-side-lbl">DEFENDERS</span></div>
            </div>
            <div class="me-footnote">PREPARING ROUND ${m4.match.roundNumber} OPERATOR SELECTION...</div>
          `;
        } else {
          const buildTeamRows = (team: TeamSide) =>
            m4.match.roster
              .filter((r) => r.team === team)
              .map(
                (r) => `
                  <tr class="${r.isLocalPlayer ? 'sb-local-row' : ''}">
                    <td>${r.squadMemberName}${r.isLocalPlayer && r.squadMemberName !== 'YOU' ? ' (YOU)' : ''}</td>
                    <td>${r.callsign}</td>
                    <td><strong>${r.kills}</strong></td>
                    <td>${r.deaths}</td>
                    <td>${r.assists}</td>
                  </tr>
                `,
              )
              .join('');

          const passedHalftime = m4.match.history.some(
            (h) => h.roundNumber > m4.match.sideSwapAfterRound,
          );
          const roundChips = m4.match.history
            .map((h, idx) => {
              const sep =
                idx > 0 &&
                h.roundNumber > m4.match.sideSwapAfterRound &&
                m4.match.history[idx - 1].roundNumber <= m4.match.sideSwapAfterRound
                  ? `<span class="me-hist-swap">SWAP</span>`
                  : '';
              // Map pre-swap round winners onto their final post-swap team color so chip totals match final ATK/DEF score 1:1!
              const finalTeamSide: TeamSide =
                passedHalftime && h.roundNumber <= m4.match.sideSwapAfterRound
                  ? h.winner === 'attacker'
                    ? 'defender'
                    : 'attacker'
                  : h.winner;
              const wCls = finalTeamSide === 'attacker' ? 'atk' : 'def';
              const lbl = finalTeamSide === 'attacker' ? 'ATK' : 'DEF';
              return `${sep}<span class="me-hist-chip ${wCls}" title="${h.reason}">R${h.roundNumber} · ${lbl}</span>`;
            })
            .join('');

          const activeMode = m4.match.mode;
          const resolvedWinner =
            m4.match.matchWinner ??
            (m4.match.defenderScore > m4.match.attackerScore ? 'defender' : 'attacker');
          const isAtkWin = resolvedWinner === 'attacker';
          const localWon = m4.match.localPlayerTeam === resolvedWinner;
          let kickerText = `5V5 BOMB · ${isAtkWin ? 'ATTACKERS WIN' : 'DEFENDERS WIN'}`;
          let titleText = localWon ? 'VICTORY' : 'DEFEAT';
          let panelAccentCls = localWon ? 'win-ok' : 'win-danger';
          let scoreBannerHtml = `
            <div class="me-score-strip">
              <div class="me-score-side atk"><span class="me-side-lbl">ATTACKERS</span><strong>${m4.match.attackerScore}</strong></div>
              <span class="me-score-sep">—</span>
              <div class="me-score-side def"><strong>${m4.match.defenderScore}</strong><span class="me-side-lbl">DEFENDERS</span></div>
            </div>
          `;
          let rematchLabel = 'PLAY AGAIN · 5V5 BOMB';

          if (activeMode === 'training_grounds') {
            kickerText = 'TRAINING GROUNDS · AFTER-ACTION REPORT';
            titleText = isAtkWin ? 'SECTOR CLEARED' : 'OPERATOR DOWN';
            panelAccentCls = isAtkWin ? 'win-ok' : 'win-danger';
            const totalHostiles = m4.match.roster.filter((r) => r.team === 'defender').length;
            scoreBannerHtml = `
              <div class="me-score-strip">
                <div class="me-score-side atk"><span class="me-side-lbl">ELIMINATED</span><strong>${m4.match.attackerScore} / ${totalHostiles}</strong></div>
                <span class="me-score-sep">·</span>
                <div class="me-score-side def"><strong>${m4.match.hostilesRemaining}</strong><span class="me-side-lbl">REMAINING</span></div>
              </div>
            `;
            rematchLabel = 'PLAY AGAIN · TRAINING GROUNDS';
          } else if (activeMode === 'tdm') {
            kickerText = `TEAM DEATHMATCH · ${isAtkWin ? 'ATTACKERS WIN' : 'DEFENDERS WIN'}`;
            titleText = localWon ? 'VICTORY' : 'DEFEAT';
            panelAccentCls = localWon ? 'win-ok' : 'win-danger';
            scoreBannerHtml = `
              <div class="me-score-strip">
                <div class="me-score-side atk"><span class="me-side-lbl">ATTACKERS</span><strong>${m4.match.attackerScore}</strong></div>
                <span class="me-score-sep">—</span>
                <div class="me-score-side def"><strong>${m4.match.defenderScore}</strong><span class="me-side-lbl">DEFENDERS</span></div>
              </div>
            `;
            rematchLabel = 'PLAY AGAIN · TDM';
          }

          const p2pConnected = Boolean(this.p2pSnap?.connected);
          const p2pIsHost = Boolean(this.p2pSnap?.isHost);
          const rematchBtnText = p2pConnected && !p2pIsHost ? 'WAITING FOR HOST REMATCH' : rematchLabel;
          const rematchDisabledAttr = p2pConnected && !p2pIsHost ? 'disabled' : '';

          const atkRows = buildTeamRows('attacker');
          const defRows = buildTeamRows('defender');

          this.matchEventPanelEl.className = `match-event-panel victory-wide ${panelAccentCls}`;
          this.matchEventPanelEl.innerHTML = `
            <div class="me-kicker">${kickerText}</div>
            <h2 class="me-title">${titleText}</h2>
            ${scoreBannerHtml}
            ${roundChips ? `<div class="me-hist-row">${roundChips}</div>` : ''}
            <div class="me-columns">
              <div class="me-team-col atk">
                <div class="me-team-hdr"><span>ATTACKERS</span><span>${m4.match.attackerScore}</span></div>
                <table class="scoreboard-table">
                  <thead><tr><th>PLAYER</th><th>OP</th><th>K</th><th>D</th><th>A</th></tr></thead>
                  <tbody>${atkRows}</tbody>
                </table>
              </div>
              <div class="me-team-col def">
                <div class="me-team-hdr"><span>DEFENDERS</span><span>${activeMode === 'training_grounds' ? m4.match.hostilesRemaining : m4.match.defenderScore}</span></div>
                <table class="scoreboard-table">
                  <thead><tr><th>PLAYER</th><th>OP</th><th>K</th><th>D</th><th>A</th></tr></thead>
                  <tbody>${defRows}</tbody>
                </table>
              </div>
            </div>
            <div class="me-actions">
              <button class="aaa-cta-btn me-primary-btn" id="ui-victory-rematch" ${rematchDisabledAttr}><span>${rematchBtnText}</span><span class="aaa-cta-arrow">DEPLOY ▸</span></button>
              <button class="tac-btn" id="ui-victory-range">FIRING RANGE</button>
              <button class="tac-btn" id="ui-victory-mainmenu">MAIN MENU</button>
            </div>
          `;
          this.matchEventPanelEl.querySelector('#ui-victory-rematch')?.addEventListener('click', () => {
            if (p2pConnected && !p2pIsHost) return;
            this.lastMatchEventKey = '';
            this.lastAutoOpSelectRound = -1;
            if (p2pConnected && p2pIsHost) {
              this.callbacks.onP2pLaunchMatch?.();
            } else if (this.callbacks.onStartGameMode) {
              this.callbacks.onStartGameMode(activeMode);
            } else {
              this.callbacks.onStartBombMatch?.();
            }
          });
          this.matchEventPanelEl.querySelector('#ui-victory-range')?.addEventListener('click', () => {
            this.lastMatchEventKey = '';
            this.lastAutoOpSelectRound = -1;
            this.callbacks.onReturnToSandbox?.();
          });
          this.matchEventPanelEl.querySelector('#ui-victory-mainmenu')?.addEventListener('click', () => {
            this.lastMatchEventKey = '';
            this.lastAutoOpSelectRound = -1;
            this.callbacks.onReturnToSandbox?.();
            this.setMainMenuOpen(true);
          });
        }
      } else if (!eventPhase) {
        this.lastMatchEventKey = '';
      }
    }

    // Contextual action prompt (Defuser Plant/Disarm > Defender Reinforce > Defender Prep Skip > AEGIS Shield > Vault/Rappel)
    const interactKeyTxt = formatKeyCodeLabel(this.settings.keybinds.interact);
    let promptText = liveFpsHud ? fpsState.promptText : null;
    if (m4 && liveFpsHud) {
      if (m4.match.canPlantNow) {
        promptText = `[HOLD ${interactKeyTxt}] PLANT DEFUSER AT BOMB SITE ${m4.match.inBombSiteId}`;
      } else if (m4.match.canDisarmNow) {
        promptText = `[HOLD ${interactKeyTxt}] DISARM DEFUSER`;
      } else if (m4.reinforcePrompt) {
        promptText = m4.reinforcePrompt;
      } else if (
        m4.match.mode === 'bomb_5v5' &&
        m4.match.phase === 'prep_phase' &&
        m4.match.localPlayerTeam === 'defender' &&
        (!this.p2pSnap?.connected || this.p2pSnap.isHost)
      ) {
        promptText = promptText ?? 'PREP PHASE · [ENTER] START ACTION PHASE NOW';
      } else if (
        m4.gadgets.shieldEquipped &&
        !m4.gadgets.shieldExtended &&
        weaponSnap.adsAlpha < 0.25
      ) {
        // Keep sight picture crisp during ADS and avoid duplicating bottom-right prompt when already extended (P0-1, P1-3)
        promptText = promptText ?? `[${interactKeyTxt}] EXTEND AEGIS SHIELD`;
      }
    }
    if (promptText && liveFpsHud) {
      this.promptEl.textContent = promptText;
      this.promptEl.classList.add('visible');
    } else {
      this.promptEl.classList.remove('visible');
    }

    // Bottom-Center Borderless Tactical Equipment Icon Strip (R6S / COD MW style)
    if (explosives && m4) {
      const sig = m4.gadgets;
      const opSpec = OPERATORS[sig.operatorId];
      const sigCls = sig.signatureActive
        ? 'armed'
        : sig.signatureCharges === 0 && !opSpec.signatureGadget.rechargeable
          ? 'empty'
          : '';
      const sigCountTxt = opSpec.signatureGadget.rechargeable
        ? `${Math.round(sig.signatureEnergyRatio * 100)}%`
        : `${sig.signatureCharges}`;
      const secCls = sig.secondaryCharges === 0 ? 'empty' : '';
      const droneKeyTxt = formatKeyCodeLabel(this.settings.keybinds.drone);
      const camsKeyTxt = formatKeyCodeLabel(this.settings.keybinds.cameras);

      const slotHtml = (
        key: string,
        icon: Parameters<typeof renderSlotIconSvg>[0],
        label: string,
        count: string,
        cls = '',
      ) =>
        `<span class="gadget-pill ${cls}">` +
        `<span class="gp-top"><span class="gp-icon">${renderSlotIconSvg(icon)}</span>${count ? `<span class="gp-cnt">${count}</span>` : ''}</span>` +
        `<span class="gp-bot"><span class="gp-key">${key}</span><span class="gp-lbl">${label}</span></span>` +
        `</span>`;

      const priCls = m4.operatorSelection.activeSlot === 'primary' ? 'armed' : '';
      const sideCls = m4.operatorSelection.activeSlot === 'secondary' ? 'armed' : '';
      const priIcon: Parameters<typeof renderSlotIconSvg>[0] = opSpec.usesBallisticShieldPrimary
        ? 'shield'
        : 'primary';
      const priName = opSpec.usesBallisticShieldPrimary
        ? 'SHIELD+P226'
        : m4.match.mode === 'sandbox' && m4.operatorSelection.activeSlot === 'primary'
          ? weaponSnap.weaponName
          : WEAPONS[m4.operatorSelection.primaryLoadout.weaponId].name;
      const sideName = WEAPONS[m4.operatorSelection.secondaryLoadout.weaponId].name;

      let markup = '';
      if (m4.match.mode === 'sandbox') {
        const brCls =
          explosives.deployedChargeKind === 'breach'
            ? 'armed'
            : explosives.breachChargeCount === 0
              ? 'empty'
              : '';
        const thCls =
          explosives.deployedChargeKind === 'thermite'
            ? 'armed'
            : explosives.thermiteCount === 0
              ? 'empty'
              : '';
        markup =
          slotHtml('1', priIcon, priName, '', priCls) +
          slotHtml('2', 'secondary', sideName, '', sideCls) +
          slotHtml('3', 'gadget', sig.signatureLabel, sigCountTxt, sigCls) +
          slotHtml('5', 'breach', 'BREACH', String(explosives.breachChargeCount), brCls) +
          (this.currentMapId === 'firing_range' && sig.operatorId !== 'vulcan'
            ? slotHtml('6', 'breach', 'THERMITE', String(explosives.thermiteCount), thCls)
            : '') +
          slotHtml('G', 'throwable', sig.secondaryLabel, String(sig.secondaryCharges), secCls) +
          slotHtml(droneKeyTxt, 'drone', 'DRONE', '') +
          slotHtml(camsKeyTxt, 'cam', 'CAMS', '');
      } else if (m4.match.mode === 'tdm') {
        // Hide Bomb-only REINF / DRONE / CAMS pills in Team Deathmatch (G4)
        markup =
          slotHtml('1', priIcon, priName, '', priCls) +
          slotHtml('2', 'secondary', sideName, '', sideCls) +
          slotHtml('3', 'gadget', sig.signatureLabel, sigCountTxt, sigCls) +
          slotHtml('G', 'throwable', sig.secondaryLabel, String(sig.secondaryCharges), secCls);
      } else {
        const intelPill =
          opSpec.team === 'attacker'
            ? slotHtml(droneKeyTxt, 'drone', 'DRONE', '')
            : slotHtml(camsKeyTxt, 'cam', 'CAMS', '');
        const reinfPill =
          opSpec.team === 'defender' && sig.reinforcementsRemaining > 0
            ? slotHtml(interactKeyTxt, 'reinf', 'REINF', String(sig.reinforcementsRemaining))
            : '';
        markup =
          slotHtml('1', priIcon, priName, '', priCls) +
          slotHtml('2', 'secondary', sideName, '', sideCls) +
          slotHtml('3', 'gadget', sig.signatureLabel, sigCountTxt, sigCls) +
          slotHtml('G', 'throwable', sig.secondaryLabel, String(sig.secondaryCharges), secCls) +
          reinfPill +
          intelPill;
      }

      if (markup !== this.lastGadgetsMarkup) {
        this.lastGadgetsMarkup = markup;
        this.gadgetsEl.innerHTML = markup;
      }

      const objPillVisible = this.objectivePillEl.classList.contains('visible');
      const bannerText = explosives.isCookingFrag
        ? `COOKING FRAG · ${explosives.cookRemainingSec.toFixed(1)}s`
        : sig.statusToast ??
          explosives.statusBanner ??
          (!objPillVisible && m4.match.phase !== 'sandbox' ? m4.match.phaseBanner : null);
      if (bannerText && liveFpsHud && !this.isAnyModalOpen()) {
        this.statusBannerEl.textContent = bannerText;
        this.statusBannerEl.classList.add('visible');
      } else {
        this.statusBannerEl.classList.remove('visible');
      }
    }

    // Weapon & ammo (COD MW / BF borderless crisp typography; compact shield-extended readout with zero 720p overlap!)
    const shieldLocked = Boolean(m4?.gadgets.shieldExtended);
    this.ammoMagEl.textContent = shieldLocked ? '—' : String(weaponSnap.ammoInMag);
    this.ammoMagEl.classList.toggle(
      'low',
      !shieldLocked && weaponSnap.ammoInMag <= Math.ceil(weaponSnap.magCapacity * 0.25),
    );
    this.ammoResEl.textContent = shieldLocked ? 'LOCKED' : `/ ${weaponSnap.reserveAmmo}`;
    this.weaponNameEl.textContent = shieldLocked ? 'SHIELD EXTENDED' : weaponSnap.weaponName;
    this.weaponMetaEl.textContent = shieldLocked
      ? `[${interactKeyTxt}] OR [RMB] TO FIRE`
      : `${weaponSnap.opticName.toUpperCase()} · ${weaponSnap.barrelName.toUpperCase()}`;

    this.reloadBarEl.classList.toggle('active', weaponSnap.isReloading);
    if (weaponSnap.isReloading) {
      this.reloadFillEl.style.width = `${Math.min(100, Math.round(weaponSnap.reloadProgress * 100))}%`;
    }

    this.lockHintEl.classList.toggle(
      'hidden',
      fpsState.pointerLocked ||
        this.isAnyModalOpen() ||
        !isFpsView ||
        weaponSnap.adsAlpha > 0.05 ||
        weaponSnap.isReloading ||
        this.suppressEngageHint,
    );

    if (telemetry && this.settings.showPerformanceOverlay) {
      this.telemetryEl.textContent =
        `${telemetry.fps} FPS (1% ${telemetry.onePercentLowFps}) · ${telemetry.avgFrameMs}ms · ${telemetry.effectiveDpr}x · ${telemetry.backend.toUpperCase()}`;
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
  }
}
