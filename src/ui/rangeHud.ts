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
  private mainMenuMapId: MapId = 'suburban_compound';
  private mainMenuSide: TeamSide = 'attacker';
  private settingsOpen = false;
  private settingsTab: SettingsTabId = 'controls';
  private capturingKeybindAction: KeybindAction | null = null;
  private scoreboardOpen = false;
  private creditsOpen = false;
  private suppressEngageHint = false;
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
  private pingsLayerEl!: HTMLElement;
  private intelOverlayEl!: HTMLElement;
  private intelHeaderEl!: HTMLElement;
  private intelStaticEl!: HTMLElement;
  private intelStaticTitleEl!: HTMLElement;
  private intelStaticSubEl!: HTMLElement;
  private intelCamTabsEl!: HTMLElement;
  private intelControlsEl!: HTMLElement;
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

  // Memoization keys for zero DOM churn
  private lastGadgetsMarkup = '';
  private lastMatchBarMarkup = '';
  private lastKillfeedMarkup = '';
  private lastPingsMarkup = '';
  private lastBioPingsMarkup = '';
  private lastIntelTabsMarkup = '';
  private lastOpChipMarkup = '';
  private lastMatchEventKey = '';
  private lastScoreboardKey = '';
  private lastAutoOpSelectRound = -1;

  private hitmarkerTimer = 0;
  private hitReadoutTimer = 0;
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
        if (this.drawerOpen) this.setDrawerOpen(false);
        if (this.p2pLobbyOpen) this.setP2pLobbyOpen(false);
        if (this.scoreboardOpen) this.setScoreboardOpen(false);
        this.setOperatorSelectOpen(!this.opSelectOpen);
      } else if (e.code === kb.p2pLobby && !e.repeat) {
        if (this.settingsOpen || this.creditsOpen) return;
        if (this.opSelectOpen && this.latestMatchSnap?.phase === 'operator_select') return;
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
        if (this.drawerOpen) this.setDrawerOpen(false);
        if (this.p2pLobbyOpen) this.setP2pLobbyOpen(false);
        this.setScoreboardOpen(!this.scoreboardOpen);
      } else if (e.code === 'Escape') {
        if (this.creditsOpen) this.setCreditsOpen(false);
        else if (this.settingsOpen) this.setSettingsOpen(false);
        else if (this.scoreboardOpen) this.setScoreboardOpen(false);
        else if (this.drawerOpen) this.setDrawerOpen(false);
        else if (this.p2pLobbyOpen) this.setP2pLobbyOpen(false);
        else if (this.opSelectOpen && this.latestMatchSnap?.phase !== 'operator_select') {
          this.setOperatorSelectOpen(false);
        } else if (this.mainMenuOpen) {
          this.setMainMenuOpen(false);
        }
      }
    };
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  private mountHud(): void {
    this.hudRoot.innerHTML = `
      <div class="hud-top-left">
        <div class="title" id="hud-top-title">SUPERSTRIKE // FIRING RANGE &amp; KILLHOUSE</div>
        <div class="sub" id="hud-top-sub">WASD · Q/E Lean · C/Z Stance · [3] Gadget · [7] Drone · [8] Cams · [O] Ops · [TAB] Loadout</div>
        <div class="op-chip-row" id="hud-op-chip-row"></div>
      </div>

      <div class="hud-match-bar" id="hud-match-bar"></div>
      <div class="hud-telemetry" id="hud-telemetry-box">BOOTING...</div>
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
        <span class="compass-heading" id="hud-compass-heading">N  000°</span>
        <span class="compass-floor" id="hud-compass-floor">1F</span>
        <span class="compass-callout" id="hud-compass-callout">FIRING RANGE HALL</span>
      </div>

      <div class="hud-stance" id="hud-stance-box">
        <div class="stance-label" id="hud-stance-label">STANDING</div>
        <div class="stance-sub" id="hud-stance-sub">CENTER · 0.0 m/s</div>
        <div class="hud-hp-row">
          <span id="hud-hp-text">110 HP</span>
          <div class="hud-hp-bar"><div class="hud-hp-fill" id="hud-hp-fill"></div></div>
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

      <div class="hud-pings-layer" id="hud-pings-layer"></div>
      <div class="fx-low-hp-vignette" id="hud-fx-low-hp"></div>
      <div class="fx-damage-ring" id="hud-fx-damage-ring"><div class="fx-damage-arc"></div></div>
      <div class="fx-flash-overlay" id="hud-fx-flash"></div>
      <div class="fx-concuss-overlay" id="hud-fx-concuss"></div>
      <div class="fx-bioscanner-overlay" id="hud-fx-bio">
        <div class="fx-bioscanner-hud" id="hud-fx-bio-label">PULSEWAVE BIO-SCANNER // ACTIVE</div>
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
          <div class="intel-cam-tabs" id="hud-intel-cam-tabs"></div>
          <div class="intel-controls-hint" id="hud-intel-controls">
            [WASD] DRIVE · [SPACE] JUMP · [X] SCAN · [7] EXIT DRONE
          </div>
        </div>
      </div>

      <div class="killcam-overlay" id="hud-killcam-overlay">
        <div class="killcam-top-tag">KILLCAM // FINAL ELIMINATION REPLAY (15 Hz)</div>
        <div class="killcam-reticle" id="hud-killcam-reticle"></div>
        <div class="killcam-card">
          <div class="kc-main" id="hud-killcam-main">VULCAN -> M4-CQB -> DEFENDER</div>
          <div class="kc-sub" id="hud-killcam-sub">HEADSHOT · 15.0M · ROUND WIN</div>
          <div class="kc-track"><div class="kc-fill" id="hud-killcam-fill"></div></div>
        </div>
      </div>

      <div class="hud-eliminated-banner" id="hud-eliminated-banner">
        <div class="elim-title" id="hud-elim-title">ELIMINATED</div>
        <div class="elim-sub" id="hud-elim-sub">SPECTATING // PRESS [7] DRONE OR [8] CAMS</div>
      </div>
    `;

    this.topLeftTitleEl = document.getElementById('hud-top-title')!;
    this.topLeftSubEl = document.getElementById('hud-top-sub')!;
    this.opChipRowEl = document.getElementById('hud-op-chip-row')!;
    this.matchBarEl = document.getElementById('hud-match-bar')!;
    this.crosshairEl = document.getElementById('hud-crosshair')!;
    this.hitmarkerEl = document.getElementById('hud-hitmarker')!;
    this.hitReadoutEl = document.getElementById('hud-hit-readout')!;
    this.promptEl = document.getElementById('hud-action-prompt')!;
    this.stanceBoxEl = document.getElementById('hud-stance-box')!;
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
      <div class="lock-hint" id="ui-lock-hint">CLICK VIEWPORT TO ENGAGE · [O] OPERATORS · [L] P2P LOBBY · [TAB] LOADOUT &amp; MODES</div>
      <div class="main-menu-backdrop" id="ui-main-menu-backdrop">
        <div class="main-menu-shell" id="ui-main-menu-panel"></div>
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
    `;

    this.lockHintEl = document.getElementById('ui-lock-hint')!;
    this.mainMenuBackdropEl = document.getElementById('ui-main-menu-backdrop')!;
    this.mainMenuPanelEl = document.getElementById('ui-main-menu-panel')!;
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

    this.lockHintEl.addEventListener('click', () => {
      if (!this.isAnyModalOpen()) {
        this.callbacks.onRequestLock();
      }
    });

    this.renderMainMenuContents();
    this.renderDrawerContents();
    this.renderOperatorSelectContents();
    this.renderP2pLobbyContents();
    this.renderSettingsContents();
    this.renderCreditsContents();
  }

  public syncLoadout(loadout: WeaponLoadout): void {
    this.loadout = { ...loadout };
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
    if (this.settingsOpen) {
      this.renderSettingsContents();
    }
    if (this.drawerOpen) {
      this.renderDrawerContents();
    }
  }

  private updateLockHintText(): void {
    const kb = this.settings.keybinds;
    this.lockHintEl.textContent =
      `CLICK VIEWPORT TO ENGAGE · [${formatKeyCodeLabel(kb.operators)}] OPERATORS · ` +
      `[${formatKeyCodeLabel(kb.p2pLobby)}] P2P LOBBY · [${formatKeyCodeLabel(kb.scoreboard)}] SCOREBOARD · [TAB] LOADOUT & SETTINGS`;
  }

  public syncOperatorSelection(sel: OperatorSelectionState): void {
    this.selectedOperatorId = sel.operatorId;
    this.selectedPrimaryId = sel.primaryLoadout.weaponId;
    this.selectedPrimaryLoadout = { ...sel.primaryLoadout };
    this.selectedSecondaryGadgetId = sel.secondaryGadget;
    const op = OPERATORS[sel.operatorId];
    const chipMarkup =
      `<span class="op-badge ${op.team}">${op.callsign}</span>` +
      `<span>${op.armor}A/${op.speed}S · ${op.roleTitle.toUpperCase()}</span>`;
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

  public setMainMenuOpen(open: boolean): void {
    this.mainMenuOpen = open;
    this.mainMenuBackdropEl.classList.toggle('open', open);
    this.hudRoot.style.opacity = open ? '0' : '1';
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.drawerOpen = false;
      this.drawerBackdropEl.classList.remove('open');
      this.scoreboardOpen = false;
      this.scoreboardBackdropEl.classList.remove('open');
      this.renderMainMenuContents();
    }
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public isMainMenuOpen(): boolean {
    return this.mainMenuOpen;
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
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setCreditsOpen(open: boolean): void {
    this.creditsOpen = open;
    this.creditsBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderCreditsContents();
    }
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setDrawerOpen(open: boolean): void {
    this.drawerOpen = open;
    this.drawerBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderDrawerContents();
    }
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setOperatorSelectOpen(open: boolean): void {
    this.opSelectOpen = open;
    this.opSelectBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderOperatorSelectContents();
    }
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public setP2pLobbyOpen(open: boolean): void {
    this.p2pLobbyOpen = open;
    this.p2pBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderP2pLobbyContents();
    }
    this.callbacks.onDrawerToggle(this.isAnyModalOpen());
  }

  public isDrawerOpen(): boolean {
    return (
      this.mainMenuOpen ||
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
      this.drawerOpen ||
      this.opSelectOpen ||
      this.p2pLobbyOpen ||
      this.settingsOpen ||
      this.scoreboardOpen ||
      this.creditsOpen ||
      this.matchEventBackdropEl.classList.contains('open')
    );
  }

  public setSuppressEngageHint(suppress: boolean): void {
    this.suppressEngageHint = suppress;
  }

  private renderMainMenuContents(): void {
    const mapCards = ALL_MAP_IDS.map((mid) => {
      const m = MAP_CATALOG[mid];
      const active = mid === this.mainMenuMapId ? 'active' : '';
      return `
        <button class="mm-map-chip ${active}" data-mm-map="${mid}" id="ui-mm-map-${mid}">
          <span class="mm-map-name">${m.name}</span>
          <span class="mm-map-sub">${m.subtitle}</span>
        </button>
      `;
    }).join('');

    const selMap = MAP_CATALOG[this.mainMenuMapId];
    const isRangeSelected = this.mainMenuMapId === 'firing_range';

    this.mainMenuPanelEl.innerHTML = `
      <div class="mm-header">
        <div>
          <div class="mm-kicker">5V5 TACTICAL CQB BREACHING SHOOTER // RELEASE v1.0.0</div>
          <h1 class="mm-title">SUPERSTRIKE</h1>
          <div class="mm-stack">BABYLON.JS 9 FRAME GRAPH · CLUSTERED PBR · HAVOK WASM · RECAST NAVMESH · SERVERLESS WEBRTC P2P</div>
        </div>
        <div class="mm-badge-col">
          <div class="mm-stat-pill">12 OPERATORS · 12 FIREARMS</div>
          <div class="mm-stat-pill">3 MULTI-STORY CQB MAPS + RANGE</div>
        </div>
      </div>

      <div class="mm-grid">
        <div class="mm-col-modes">
          <div class="section-label" style="margin-top:0;">1. SELECT DEPLOYMENT MODE</div>
          <div class="mm-mode-stack">
            <button class="mm-mode-card primary" id="ui-mm-play-bomb">
              <div class="mm-mode-top">
                <span class="mm-mode-title">5V5 BOMB (STANDARD)</span>
                <span class="mm-mode-tag">TACTICAL AI / 45s PREP · 3:00 ACTION</span>
              </div>
              <div class="mm-mode-desc">Full Siege round loop: Recon Drones, Wall Reinforcements, Rotations, Breaches, 7s Defuser Plant/Disarm, Halftime Side Swap &amp; Killcam.</div>
            </button>

            <button class="mm-mode-card" id="ui-mm-play-tdm">
              <div class="mm-mode-top">
                <span class="mm-mode-title">TEAM DEATHMATCH (WARMUP)</span>
                <span class="mm-mode-tag">5V5 RESPAWN · FIRST TO 35</span>
              </div>
              <div class="mm-mode-desc">Continuous CQB gunfight warmup across active bomb sites with rapid 4-second respawn and full destruction enabled.</div>
            </button>

            <button class="mm-mode-card" id="ui-mm-play-training">
              <div class="mm-mode-top">
                <span class="mm-mode-title">TRAINING GROUNDS (SOLO / CO-OP)</span>
                <span class="mm-mode-tag">1V8 HOSTILE ELIMINATION</span>
              </div>
              <div class="mm-mode-desc">Clear 8 roaming and anchoring tactical defenders across multi-floor rooms, hatches, and soft walls.</div>
            </button>

            <div class="mm-dual-row">
              <button class="mm-mode-card compact" id="ui-mm-play-range">
                <div class="mm-mode-title">FIRING RANGE &amp; SANDBOX</div>
                <div class="mm-mode-desc">Free-roam ballistics, recoil diamonds, wallbangs &amp; gadget testing.</div>
              </button>
              <button class="mm-mode-card compact p2p" id="ui-mm-open-p2p">
                <div class="mm-mode-title">SERVERLESS P2P LOBBY</div>
                <div class="mm-mode-desc">1v1–5v5 WebRTC room codes with host hit-rewind &amp; bot backfill.</div>
              </button>
            </div>
          </div>
        </div>

        <div class="mm-col-config">
          <div class="section-label" style="margin-top:0;">2. SELECT OPERATION MAP (${selMap.name})</div>
          <div class="mm-map-grid">${mapCards}</div>

          <div class="section-label">3. STARTING SIDE (${isRangeSelected ? 'SANDBOX FREE CHOICE' : 'MATCH DEPLOYMENT'})</div>
          <div class="chip-row">
            <button class="tac-btn ${this.mainMenuSide === 'attacker' ? 'active' : ''}" id="ui-mm-side-atk">ATTACKERS (BREACH &amp; PLANT)</button>
            <button class="tac-btn ${this.mainMenuSide === 'defender' ? 'active' : ''}" id="ui-mm-side-def">DEFENDERS (FORTIFY &amp; DENY)</button>
          </div>

          <div class="mm-map-brief">
            <div class="mm-brief-title">${selMap.name}</div>
            <div class="mm-brief-sub">${selMap.subtitle}</div>
            <div class="mm-brief-sites">
              BOMB SITE PAIRS: ${selMap.sitePairs.map((p) => p.label).join(' · ')}
            </div>
          </div>
        </div>
      </div>

      <div class="mm-footer">
        <div class="mm-footer-left">
          <button class="tac-btn" id="ui-mm-open-operators">OPERATOR ROSTER (12)</button>
          <button class="tac-btn" id="ui-mm-open-settings">SETTINGS &amp; KEYBINDS</button>
          <button class="tac-btn" id="ui-mm-open-credits">ASSET CREDITS (${ASSET_CREDITS.length})</button>
        </div>
        <div class="mm-footer-right">
          <button class="tac-btn compact" id="ui-mm-resume-live">RESUME LIVE VIEWPORT [ESC]</button>
        </div>
      </div>
    `;

    this.mainMenuPanelEl.querySelectorAll<HTMLButtonElement>('[data-mm-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mainMenuMapId = btn.dataset.mmMap as MapId;
        this.renderMainMenuContents();
      });
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-side-atk')?.addEventListener('click', () => {
      this.mainMenuSide = 'attacker';
      this.renderMainMenuContents();
    });
    this.mainMenuPanelEl.querySelector('#ui-mm-side-def')?.addEventListener('click', () => {
      this.mainMenuSide = 'defender';
      this.renderMainMenuContents();
    });

    const launchMode = (mode: GameMode, forcedMapId?: MapId) => {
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
            <div class="section-label" style="margin-top:0;">INPUT MODE (TOGGLE VS HOLD)</div>
            <div class="setting-row">
              <span>Toggle Aim Down Sights (ADS)</span>
              <input type="checkbox" id="sp-tads" ${s.toggleAds ? 'checked' : ''} />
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
              Raw unaccelerated mouse deltas via Pointer Lock API. Per-optic multipliers apply monitor-distance scaling independently for 1.0x, 1.5x, and 2.5x optics.
            </div>
          </div>
        </div>
      `;
    } else if (this.settingsTab === 'display') {
      bodyHtml = `
        <div class="settings-two-col">
          <div class="settings-card">
            <div class="section-label" style="margin-top:0;">DISPLAY &amp; MACBOOK AIR M4/M5 PROFILE</div>
            <div class="setting-row">
              <span>Graphics Preset</span>
              <div class="chip-row">
                <button class="tac-btn compact ${s.graphicsPreset === 'macbook_air_balanced' ? 'active' : ''}" id="sp-preset-air" data-preset="macbook_air_balanced">MACBOOK AIR BALANCED</button>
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
              <span>Camera Trauma / Explosion Shake (<strong id="sv-shake">${Math.round(s.screenShakeStrength * 100)}%</strong>)</span>
              <input type="range" id="sp-shake" min="0" max="1" step="0.05" value="${s.screenShakeStrength}" />
            </div>
          </div>

          <div class="settings-card">
            <div class="section-label" style="margin-top:0;">PORTAL-BASED SPATIAL AUDIO</div>
            <div class="setting-row">
              <span>Master Volume (<strong id="sv-mvol">${Math.round(s.masterVolume * 100)}%</strong>)</span>
              <input type="range" id="sp-mvol" min="0" max="1" step="0.05" value="${s.masterVolume}" />
            </div>
            <div class="setting-row">
              <span>Tactical SFX &amp; Gunfire (<strong id="sv-svol">${Math.round(s.sfxVolume * 100)}%</strong>)</span>
              <input type="range" id="sp-svol" min="0" max="1" step="0.05" value="${s.sfxVolume}" />
            </div>
            <div class="settings-hint">
              MacBook Air Balanced clamps Retina DPR at ≤1.25x for locked 60+ FPS with zero thermal throttling on Safari 26+ WebGPU and Chrome. Spatial Audio routes gunfire, footsteps &amp; defuser ticks through live breach portals.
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
              : 'CLICK ANY ACTION BUTTON TO REBIND · CONFLICTS AUTOMATICALLY SWAP · SAVED TO LOCAL STORAGE'
          }
        </div>
        <div class="kb-grid">${rows}</div>
      `;
    }

    this.settingsPanelEl.innerHTML = `
      <div class="settings-header">
        <h2>TACTICAL SETTINGS &amp; PERSISTENT KEYBINDS</h2>
        <div style="display:flex;gap:8px;align-items:center;">
          <button class="tac-btn compact" id="ui-settings-reset">RESET DEFAULTS</button>
          <button class="tac-btn compact active" id="ui-settings-close">CLOSE [ESC]</button>
        </div>
      </div>
      <div class="settings-tabs">
        <button class="tac-btn ${this.settingsTab === 'controls' ? 'active' : ''}" id="ui-tab-controls" data-settings-tab="controls">CONTROLS &amp; OPTICS</button>
        <button class="tac-btn ${this.settingsTab === 'display' ? 'active' : ''}" id="ui-tab-display" data-settings-tab="display">DISPLAY &amp; AUDIO</button>
        <button class="tac-btn ${this.settingsTab === 'keybinds' ? 'active' : ''}" id="ui-tab-keybinds" data-settings-tab="keybinds">KEYBINDS (18)</button>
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
      return 'AI';
    };

    const modeLabel = !snap || snap.mode === 'sandbox'
      ? 'SANDBOX / FIRING RANGE'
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
      <div class="settings-header">
        <h2>TACTICAL SCOREBOARD // ${mapName} · ${modeLabel}</h2>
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
      <div class="settings-header">
        <h2>ASSET ATTRIBUTION &amp; SURGERY LEDGER (${ASSET_CREDITS.length} ASSETS · SELF-HOSTED)</h2>
        <button class="tac-btn compact active" id="ui-credits-close">CLOSE [ESC]</button>
      </div>
      <div class="credits-sub">
        All 22 Sketchfab CC-BY 4.0 models were surgically edited in Blender 4.0 (right-handed -Z alignment, split moving parts, LOD0–LOD2, convex Havok hulls, unified matte PBR, Meshopt + WebP compression) and bundled statically in <code>dist/assets/</code>. See <code>CREDITS.md</code> for full source URLs.
      </div>
      <div class="credits-table-wrap">
        <table class="scoreboard-table credits-table">
          <thead>
            <tr><th>#</th><th>TYPE</th><th>ASSET TITLE</th><th>CREATOR</th><th>LICENSE</th><th>SURGERY &amp; OPTIMIZATION</th></tr>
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
      <button class="tac-btn compact ${this.p2pTransport === 'nostr' ? 'active' : ''}" data-p2p-transport="nostr" ${connected ? 'disabled' : ''}>PUBLIC WEBRTC (NOSTR)</button>
      <button class="tac-btn compact ${this.p2pTransport === 'local_webrtc' ? 'active' : ''}" data-p2p-transport="local_webrtc" ${connected ? 'disabled' : ''}>LOCAL WEBRTC (LAN/TABS)</button>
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
              return `
                <div class="p2p-peer-row ${m.team === 'attacker' ? 'atk' : 'def'}">
                  <div><strong>${m.callsign}</strong> ${isMe ? '(YOU)' : ''} · ${m.isHost ? 'HOST' : 'PEER'}</div>
                  <div style="color:${m.team === 'attacker' ? 'var(--accent-atk)' : 'var(--accent-def)'};font-weight:700">${m.team.toUpperCase()}</div>
                  <div>${m.operatorId.toUpperCase()}</div>
                  <div class="p2p-rtt">${isMe ? 'LOCAL' : `${m.rttMs} ms`}</div>
                </div>
              `;
            })
            .join('')
        : `<div style="font-size:11px;color:var(--text-muted);padding:10px 0;">No peers in lobby yet. Create a shareable room code or join a friend's code.</div>`;

    this.p2pPanelEl.innerHTML = `
      <div class="p2p-lobby-header">
        <h2>SERVERLESS WEBRTC P2P LOBBY // HOST-AUTHORITATIVE LAG-COMP</h2>
        <button class="tac-btn active" id="ui-p2p-close">CLOSE [${formatKeyCodeLabel(this.settings.keybinds.p2pLobby)}]</button>
      </div>
      <div class="p2p-status-pill ${connected ? 'connected' : ''}">
        ${s?.statusMessage ?? 'OFFLINE — CREATE OR JOIN A ROOM CODE'}
        ${connected ? ` · RTC: ${s!.webrtcConnectionsOpen} · DC: ${s!.dataChannelsOpen} · TX/RX: ${s!.packetsSent}/${s!.packetsReceived}` : ''}
      </div>
      <div class="p2p-lobby-grid">
        <div class="p2p-card">
          <div class="section-label">1. ROOM CODE &amp; SIGNALING TRANSPORT</div>
          <div class="chip-row">${transportButtons}</div>
          ${
            connected && s?.roomCode
              ? `
                <div class="p2p-code-box">
                  <div>
                    <div style="font-size:10px;color:var(--text-muted);letter-spacing:0.12em;">SHAREABLE ROOM CODE</div>
                    <div class="p2p-code-value" id="ui-p2p-room-code">${s.roomCode}</div>
                  </div>
                  <div style="display:flex;gap:6px;">
                    <button class="tac-btn compact" id="ui-p2p-copy">COPY</button>
                    <button class="tac-btn compact" id="ui-p2p-leave">LEAVE</button>
                  </div>
                </div>
              `
              : `
                <button class="op-ready-btn" id="ui-p2p-create">CREATE P2P ROOM CODE</button>
                <div class="p2p-input-row">
                  <input class="p2p-input" id="ui-p2p-join-input" placeholder="STRK-XXXX" maxlength="9" />
                  <button class="tac-btn active" id="ui-p2p-join-btn">JOIN ROOM</button>
                </div>
              `
          }

          <div class="section-label" style="margin-top:4px;">2. MATCH CONFIGURATION</div>
          <div class="chip-row">${modeChips}</div>
          <div class="chip-row">${mapChips}</div>
          <div class="setting-row">
            <span>Fill Remaining 5v5 Slots with Tactical AI Bots</span>
            <input type="checkbox" id="ui-p2p-fillbots" ${cfg.fillWithBots ? 'checked' : ''} ${connected && !isHost ? 'disabled' : ''} />
          </div>
        </div>

        <div class="p2p-card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div class="section-label" style="margin:0;">CONNECTED SQUAD (${members.length} / 10)</div>
            ${connected ? `<button class="tac-btn compact" id="ui-p2p-swap-side">SWITCH SIDE (ATK/DEF)</button>` : ''}
          </div>
          <div class="p2p-peer-list">${peerRows}</div>
          <div style="font-size:10px;color:var(--text-muted);line-height:1.45;margin-top:auto;">
            NETCODE: 20 Hz Unreliable WebRTC State Channel + Reliable Events · Client Prediction &amp; Reconciliation · 85 ms Entity Interpolation · Host Hit-Rewind Capped at 250 ms.
          </div>
          ${
            connected && isHost
              ? `<button class="op-ready-btn" id="ui-p2p-launch">LAUNCH P2P MATCH (${MAP_CATALOG[cfg.mapId].name})</button>`
              : connected
                ? `<div class="p2p-status-pill">WAITING FOR HOST TO LAUNCH MATCH...</div>`
                : ''
          }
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
          return `
            <button class="op-card ${isSel ? 'selected' : ''} ${isLocked ? 'locked' : ''}" data-op-id="${id}" ${isLocked ? 'disabled' : ''}>
              <div class="op-card-top">
                <span>${op.callsign}</span>
                <span style="color:${op.accentHex}">${op.badgeCode}</span>
              </div>
              <div class="op-card-role">${op.roleTitle}</div>
              <div class="op-card-stats">${op.armor}A / ${op.speed}S · ${op.maxHp} HP · ${op.signatureGadget.shortLabel}</div>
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

    const headerTitle = isMatchLock
      ? `ROUND ${this.latestMatchSnap!.roundNumber} // SELECT ${lockedTeam!.toUpperCase()} OPERATOR (<span id="ui-opselect-timer">${Math.ceil(this.latestMatchSnap!.phaseTimeRemainingSec)}s</span>)`
      : 'OPERATOR ROSTER (12) — ATTACKERS & DEFENDERS';

    const isP2pClient = Boolean(this.p2pSnap?.connected && !this.p2pSnap.isHost);
    const waitingForHost = Boolean(isMatchLock && isP2pClient && this.latestMatchSnap?.waitingForHostReady);

    const readyText = waitingForHost
      ? `LOCKED IN ${selOp.callsign} — WAITING FOR HOST`
      : isMatchLock && isP2pClient
        ? `LOCK IN ${selOp.callsign} (READY FOR HOST)`
        : isMatchLock
          ? `LOCK IN ${selOp.callsign} & START PREP PHASE`
          : `DEPLOY AS ${selOp.callsign}`;

    this.opSelectPanelEl.innerHTML = `
      <div class="opselect-header">
        <h2>${headerTitle}</h2>
        <div style="display:flex;gap:8px;">
          ${!isMatchLock ? `<button class="tac-btn" id="ui-op-start-bomb">LAUNCH 5V5 BOMB MATCH</button>` : ''}
          ${!isMatchLock ? `<button class="tac-btn active" id="ui-op-close">CLOSE [${formatKeyCodeLabel(this.settings.keybinds.operators)}]</button>` : ''}
        </div>
      </div>
      <div class="opselect-body">
        <div>
          <div class="op-roster-group-title atk">ATTACKERS (6) — BREACH · INTEL · VANGUARD</div>
          <div class="op-grid">${renderGroup(ATTACKER_IDS)}</div>
          <div class="op-roster-group-title def">DEFENDERS (6) — DENIAL · ANCHOR · ROAM</div>
          <div class="op-grid">${renderGroup(DEFENDER_IDS)}</div>
        </div>
        <div class="op-dossier">
          <div class="dossier-name" style="color:${selOp.accentHex}">${selOp.callsign} <span style="font-size:12px;color:var(--text-muted)">// ${selOp.roleTitle.toUpperCase()}</span></div>
          <div style="font-family:var(--font-mono);font-size:11px;color:var(--accent-amber)">
            ${selOp.team.toUpperCase()} · ARMOR ${selOp.armor}/3 · SPEED ${selOp.speed}/3 · ${selOp.maxHp} HP${selOp.usesBallisticShieldPrimary ? ' · BALLISTIC SHIELD' : ''}
          </div>
          <div class="section-label" style="margin-bottom:0;">SIGNATURE: ${selOp.signatureGadget.name.toUpperCase()}</div>
          <div class="dossier-desc">${selOp.signatureGadget.description}</div>

          <div class="section-label" style="margin-bottom:0;">${selOp.usesBallisticShieldPrimary ? 'SHIELD SIDEARM' : 'PRIMARY FIREARM'}</div>
          <div class="chip-row">${primaryChips}</div>

          <div class="op-attach-block">
            <div class="op-attach-row"><span class="op-attach-label">OPTIC</span>${opticChips}</div>
            <div class="op-attach-row"><span class="op-attach-label">BARREL</span>${barrelChips}</div>
            ${priSpec.allowedGrips.length > 1 ? `<div class="op-attach-row"><span class="op-attach-label">GRIP</span>${gripChips}</div>` : ''}
          </div>

          <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted)">
            SIDEARM: <span style="color:var(--text-primary)">${WEAPONS[selOp.secondaryWeapon].name}${selOp.secondarySuppressedDefault ? ' (SUPPRESSED)' : ''}</span>
          </div>

          <div class="section-label" style="margin-bottom:0;">SECONDARY GADGET</div>
          <div class="chip-row">${secGadgetChips}</div>

          <button class="op-ready-btn" id="ui-op-ready-btn" ${waitingForHost ? 'disabled' : ''}>${readyText}</button>
        </div>
      </div>
    `;

    this.opSelectTimerEl = this.opSelectPanelEl.querySelector('#ui-opselect-timer');

    this.opSelectPanelEl.querySelector('#ui-op-close')?.addEventListener('click', () => {
      this.setOperatorSelectOpen(false);
    });
    this.opSelectPanelEl.querySelector('#ui-op-start-bomb')?.addEventListener('click', () => {
      this.setOperatorSelectOpen(false);
      this.setMainMenuOpen(false);
      this.callbacks.onStartBombMatch?.();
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
      if (isMatchLock) {
        this.callbacks.onConfirmOperatorReady?.();
        if (isP2pClient) {
          if (this.latestMatchSnap) {
            this.latestMatchSnap = { ...this.latestMatchSnap, waitingForHostReady: true };
          }
          this.renderOperatorSelectContents();
          return;
        }
      }
      this.setOperatorSelectOpen(false);
    });
  }

  private renderDrawerContents(): void {
    const panel = document.getElementById('ui-drawer-panel');
    if (!panel) return;
    const spec = WEAPONS[this.loadout.weaponId];

    const weaponBtns = WEAPON_IDS.map((id) => {
      const w = WEAPONS[id];
      const active = id === this.loadout.weaponId ? 'active' : '';
      return `<button class="tac-btn ${active}" data-weapon="${id}">${w.name}</button>`;
    }).join('');

    const opticBtns = spec.allowedOptics
      .map((id) => {
        const active = id === this.loadout.optic ? 'active' : '';
        return `<button class="tac-btn ${active}" data-optic="${id}">${OPTICS[id].name}</button>`;
      })
      .join('');

    const barrelBtns = spec.allowedBarrels
      .map((id) => {
        const active = id === this.loadout.barrel ? 'active' : '';
        return `<button class="tac-btn ${active}" data-barrel="${id}">${BARRELS[id].name}</button>`;
      })
      .join('');

    const gripBtns = spec.allowedGrips
      .map((id) => {
        const active = id === this.loadout.grip ? 'active' : '';
        return `<button class="tac-btn ${active}" data-grip="${id}">${GRIPS[id].name}</button>`;
      })
      .join('');

    const armorBtns = ([100, 110, 125] as const)
      .map((hp) => {
        const active = hp === this.dummyArmorHp ? 'active' : '';
        return `<button class="tac-btn ${active}" data-armor="${hp}">${hp} HP</button>`;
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

    const leftColumnHtml = inMatch
      ? `
        <div>
          <div class="section-label">ACTIVE MATCH OPERATOR (LOCKED DURING ROUND)</div>
          <div class="setting-row"><span>Map</span><strong>${curMapMeta.name}</strong></div>
          <div class="setting-row"><span>Operator</span><strong>${curOp.callsign} (${curOp.team.toUpperCase()})</strong></div>
          <div class="setting-row"><span>Role / Rating</span><strong>${curOp.roleTitle} · ${curOp.armor}A/${curOp.speed}S</strong></div>
          <div class="setting-row"><span>Signature Gadget</span><strong>${curOp.signatureGadget.name}</strong></div>
          <div class="setting-row"><span>Secondary Gadget</span><strong>${SECONDARY_GADGETS[this.selectedSecondaryGadgetId].name}</strong></div>
          <div class="setting-row"><span>Equipped Firearm</span><strong>${spec.name}</strong></div>
          <div class="setting-row"><span>Optic / Barrel / Grip</span><strong>${OPTICS[this.loadout.optic].name} · ${BARRELS[this.loadout.barrel].name} · ${GRIPS[this.loadout.grip].name}</strong></div>
          <div style="margin-top:14px;font-size:11px;color:var(--text-muted);line-height:1.5;">
            Loadout and operator switching are locked while a ${this.latestMatchSnap?.mode === 'tdm' ? 'Team Deathmatch' : this.latestMatchSnap?.mode === 'training_grounds' ? 'Training Grounds' : '5v5 Bomb'} match is live. Choose your next operator and kit between rounds or in Firing Range.
          </div>
        </div>
      `
      : `
        <div>
          <div class="section-label">TACTICAL CQB MAP (4)</div>
          <div class="chip-row">${mapBtns}</div>
          ${sitePairBtns ? `<div class="section-label">BOMB SITE PAIR</div><div class="chip-row">${sitePairBtns}</div>` : ''}

          <div class="section-label">PRIMARY &amp; SECONDARY FIREARMS (12)</div>
          <div class="chip-row">${weaponBtns}</div>

          <div class="section-label">OPTIC SIGHT</div>
          <div class="chip-row">${opticBtns}</div>

          <div class="section-label">BARREL ATTACHMENT</div>
          <div class="chip-row">${barrelBtns}</div>

          <div class="section-label">UNDERBARREL GRIP</div>
          <div class="chip-row">${gripBtns}</div>

          <div class="section-label">RANGE DUMMY ARMOR RATING</div>
          <div class="chip-row">${armorBtns}</div>
        </div>
      `;

    panel.innerHTML = `
      <div class="drawer-header">
        <h2 style="white-space:nowrap;">${inMatch ? 'TACTICAL SETTINGS &amp; STATUS' : 'LOADOUT &amp; TACTICAL SETTINGS'}</h2>
        <div style="display:flex;gap:5px;flex-wrap:nowrap;justify-content:flex-end;white-space:nowrap;">
          <button class="tac-btn compact" id="ui-drawer-mainmenu">MAIN MENU</button>
          <button class="tac-btn compact" id="ui-drawer-settings">SETTINGS &amp; KEYS</button>
          ${!inMatch ? `<button class="tac-btn compact" id="ui-open-opselect">OPS [${formatKeyCodeLabel(this.settings.keybinds.operators)}]</button>` : ''}
          <button class="tac-btn compact" id="ui-open-p2p">P2P [${formatKeyCodeLabel(this.settings.keybinds.p2pLobby)}]</button>
          ${
            inMatch
              ? `<button class="tac-btn compact" id="ui-return-sandbox">EXIT TO RANGE</button>`
              : `<button class="tac-btn compact active" id="ui-launch-bomb">5V5 BOMB</button><button class="tac-btn compact" id="ui-launch-tdm">TDM</button><button class="tac-btn compact" id="ui-launch-training">TRAINING</button>`
          }
          <button class="tac-btn compact active" id="ui-close-drawer">RESUME [TAB]</button>
        </div>
      </div>
      <div class="drawer-grid">
        ${leftColumnHtml}
        <div>
          <div class="section-label">CAMERA, INPUT &amp; MAC RENDER SCALE</div>
          <div class="setting-row">
            <span>Horizontal FOV (<strong id="val-fov">${this.settings.fovHorizontalDeg}°</strong>)</span>
            <input type="range" id="set-fov" min="70" max="105" step="1" value="${this.settings.fovHorizontalDeg}" />
          </div>
          <div class="setting-row">
            <span>Hip Sensitivity (<strong id="val-sens">${(this.settings.hipSensitivity * 1000).toFixed(1)}</strong>)</span>
            <input type="range" id="set-sens" min="0.5" max="6.0" step="0.1" value="${(this.settings.hipSensitivity * 1000).toFixed(1)}" />
          </div>
          <div class="setting-row">
            <span>ADS Sens Mult (<strong id="val-ads">${this.settings.adsSensitivityMultiplier.toFixed(2)}x</strong>)</span>
            <input type="range" id="set-ads" min="0.4" max="1.8" step="0.05" value="${this.settings.adsSensitivityMultiplier}" />
          </div>
          <div class="setting-row">
            <span>Render Scale (<strong id="val-scale">${Math.round(this.settings.renderScale * 100)}%</strong>)</span>
            <input type="range" id="set-scale" min="0.5" max="1.5" step="0.05" value="${this.settings.renderScale}" />
          </div>
          <div class="setting-row">
            <span>Dynamic Resolution (60 FPS Target)</span>
            <input type="checkbox" id="set-dynres" ${this.settings.dynamicResolution ? 'checked' : ''} />
          </div>
          <div class="setting-row">
            <span>Toggle ADS / Toggle Lean</span>
            <div>
              <label><input type="checkbox" id="set-tads" ${this.settings.toggleAds ? 'checked' : ''} /> ADS</label>
              &nbsp;
              <label><input type="checkbox" id="set-tlean" ${this.settings.toggleLean ? 'checked' : ''} /> Lean</label>
            </div>
          </div>
          <div class="setting-row">
            <span>Master Audio (<strong id="val-vol">${Math.round(this.settings.masterVolume * 100)}%</strong>)</span>
            <input type="range" id="set-vol" min="0" max="1" step="0.05" value="${this.settings.masterVolume}" />
          </div>

          <div class="section-label" style="margin-top:16px;">SELECTED WEAPON BALLISTICS (${spec.name})</div>
          <div class="setting-row">
            <span>Damage (Near / Far)</span>
            <strong>${spec.damageNear}${spec.pellets > 1 ? 'x' + spec.pellets : ''} / ${spec.damageFar}${spec.pellets > 1 ? 'x' + spec.pellets : ''}</strong>
          </div>
          <div class="setting-row">
            <span>Fire Rate / Magazine</span>
            <strong>${spec.rpm} RPM · ${spec.magSize}${spec.canChamberPlusOne ? '+1' : ''}</strong>
          </div>
          <div class="setting-row">
            <span>ADS Time / FSRM</span>
            <strong>${Math.round(spec.adsTime * GRIPS[this.loadout.grip].adsTimeMult * 1000)} ms · ${spec.fsrm.toFixed(2)}x</strong>
          </div>
          <div class="setting-row">
            <span>Falloff Range / Caliber</span>
            <strong>${spec.falloffStart}m–${spec.falloffEnd}m · ${spec.caliber}</strong>
          </div>
        </div>
      </div>
    `;

    panel.querySelector('#ui-close-drawer')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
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
    this.hitmarkerTimer = report.killed ? 0.24 : 0.14;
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
  }

  public update(
    dt: number,
    fpsState: FpsControllerState,
    weaponSnap: WeaponHudSnapshot,
    telemetry?: TelemetrySnapshot,
    explosives?: ExplosivesHudState,
    m4?: M4HudFrameData,
  ): void {
    const camMode = m4?.intel.mode ?? 'fps';
    const isFpsView = camMode === 'fps';
    const localDeadInMatch = Boolean(
      m4 &&
        m4.match.mode !== 'sandbox' &&
        m4.match.roster.find((r) => r.isLocalPlayer)?.alive === false,
    );
    const liveFpsHud = isFpsView && !localDeadInMatch;

    // Hide crosshair & FPS corner panels while piloting Drone, viewing CCTV, watching Killcam, eliminated, or extending AEGIS shield
    const gapPx = Math.round(7 + weaponSnap.spreadRad * 340);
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
        this.eliminatedSubEl.textContent = `TEAM DEATHMATCH // RESPAWNING IN ${Math.max(0.1, m4.match.localRespawnTimerSec).toFixed(1)}S`;
      } else if (m4.match.mode === 'training_grounds') {
        this.eliminatedSubEl.textContent = 'TRAINING GROUNDS // OPERATOR DOWN';
      } else {
        const kb = this.settings.keybinds;
        this.eliminatedSubEl.textContent =
          m4.match.localPlayerTeam === 'attacker'
            ? `SPECTATING // PRESS [${formatKeyCodeLabel(kb.drone)}] FOR RECON DRONE`
            : `SPECTATING // PRESS [${formatKeyCodeLabel(kb.cameras)}] FOR CCTV CAMERAS`;
      }
    }

    if (!liveFpsHud || this.isAnyModalOpen()) {
      this.hitmarkerTimer = 0;
      this.hitReadoutTimer = 0;
      this.damageIndicatorTimer = 0;
      this.hitmarkerEl.classList.remove('active');
      this.hitReadoutEl.classList.remove('visible');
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
      if (this.damageIndicatorTimer > 0) {
        this.damageIndicatorTimer = Math.max(0, this.damageIndicatorTimer - dt);
        this.fxDamageRingEl.style.opacity = String(
          Number(Math.min(1, this.damageIndicatorTimer / 0.55).toFixed(2)),
        );
      }
    }

    // Stance & HP
    const stanceTitle = fpsState.isRappelling
      ? fpsState.rappelInverted
        ? 'RAPPEL // INVERTED'
        : 'RAPPEL // ACTIVE'
      : fpsState.isVaulting
        ? 'VAULTING'
        : fpsState.stance.toUpperCase();
    this.stanceLabelEl.textContent = stanceTitle;

    const leanTxt =
      fpsState.leanDir < 0 ? 'LEAN LEFT' : fpsState.leanDir > 0 ? 'LEAN RIGHT' : 'CENTER';
    const paceTxt = fpsState.isSprinting
      ? 'SPRINT'
      : fpsState.isWalking
        ? 'WALK'
        : `${fpsState.speedHoriz.toFixed(1)} m/s`;
    this.stanceSubEl.textContent = `${leanTxt} · ${paceTxt}`;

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
      this.hpTextEl.textContent = `${hp} HP`;
      const pct = Math.min(100, Math.round((hp / maxHp) * 100));
      this.hpFillEl.style.width = `${pct}%`;
      this.hpFillEl.classList.toggle('overheal', hp > maxHp);
      this.hpFillEl.classList.toggle('low', hp <= 35);
      if (liveFpsHud && !this.isAnyModalOpen()) {
        this.fxLowHpEl.style.opacity = hp > 0 && hp <= 35 ? '0.85' : '0';
      }

      const chipMarkup =
        `<span class="op-badge ${op.team}">${op.callsign}</span>` +
        `<span>${op.armor}A/${op.speed}S · ${op.roleTitle.toUpperCase()}</span>`;
      if (chipMarkup !== this.lastOpChipMarkup) {
        this.lastOpChipMarkup = chipMarkup;
        this.opChipRowEl.innerHTML = chipMarkup;
      }

      const mapTitle = m4.mapName ?? MAP_CATALOG[this.currentMapId].name;
      const modeTag =
        m4.match.mode === 'tdm'
          ? 'TDM'
          : m4.match.mode === 'training_grounds'
            ? 'TRAINING GROUNDS'
            : `R${m4.match.roundNumber}`;
      this.topLeftTitleEl.textContent =
        m4.match.mode === 'sandbox'
          ? `SUPERSTRIKE // ${mapTitle}`
          : `SUPERSTRIKE // ${mapTitle} · ${modeTag}`;

      const kb = this.settings.keybinds;
      const moveLbl = `${formatKeyCodeLabel(kb.moveForward)}${formatKeyCodeLabel(kb.moveLeft)}${formatKeyCodeLabel(kb.moveBack)}${formatKeyCodeLabel(kb.moveRight)}`;
      const leanLbl = `${formatKeyCodeLabel(kb.leanLeft)}/${formatKeyCodeLabel(kb.leanRight)}`;
      const stanceLbl = `${formatKeyCodeLabel(kb.crouch)}/${formatKeyCodeLabel(kb.prone)}`;
      const droneLbl = formatKeyCodeLabel(kb.drone);
      const camsLbl = formatKeyCodeLabel(kb.cameras);
      const p2pLbl = formatKeyCodeLabel(kb.p2pLobby);
      const pingLbl = formatKeyCodeLabel(kb.ping);
      const sbLbl = formatKeyCodeLabel(kb.scoreboard);
      const intLbl = formatKeyCodeLabel(kb.interact);

      this.topLeftSubEl.textContent =
        m4.match.mode === 'sandbox'
          ? `${moveLbl} · ${leanLbl} Lean · ${stanceLbl} Stance · [3] Gadget · [${droneLbl}] Drone · [${camsLbl}] Cams · [${p2pLbl}] P2P · [TAB] Loadout`
          : op.team === 'attacker'
            ? `${moveLbl} · ${leanLbl} Lean · [3] Gadget · [G] Secondary · [${droneLbl}] Drone · [${pingLbl}] Ping · [${sbLbl}] Scoreboard`
            : `${moveLbl} · ${leanLbl} Lean · [3] Gadget · [${intLbl}] Reinforce · [${camsLbl}] Cams · [${sbLbl}] Scoreboard · [TAB] Settings`;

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
          ? 'PULSEWAVE BIO-SCANNER // RF SIGNAL JAMMED'
          : m4.gadgets.bioScanPings.length > 0
            ? `PULSEWAVE BIO-SCANNER // ${m4.gadgets.bioScanPings.length} HEARTBEAT CONTACT(S) DETECTED`
            : 'PULSEWAVE BIO-SCANNER // SCANNING (9M RADIUS)';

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
        this.intelHeaderEl.innerHTML = `<span class="intel-status-dot ${bad ? 'bad' : ''}"></span><span>${m4.intel.activeCameraLabel ?? 'CAMERA FEED'} // ${status}</span>`;
        this.intelStaticEl.classList.toggle('active', bad);
        if (bad) {
          this.intelStaticTitleEl.textContent = status;
          this.intelStaticSubEl.textContent =
            status === 'RF JAMMED'
              ? isPrepLockedDrone
                ? 'CIPHER SIGNAL JAMMER — DRONE IMMOBILIZED · AWAIT PREP PHASE END OR TEAMMATE EMP'
                : `CIPHER SIGNAL JAMMER — DRONE IMMOBILIZED · EXIT [${droneLbl}/ESC] OR EMP/DESTROY JAMMER`
              : status === 'EMP DISABLED'
                ? 'STATIC EMP DISRUPTION — REBOOTING FEED'
                : isPrepLockedDrone
                  ? 'RECON DRONE DESTROYED — AWAIT ACTION PHASE DEPLOYMENT'
                  : 'CAMERA UNIT DESTROYED';
        }
        this.intelControlsEl.textContent =
          camMode === 'drone'
            ? !m4.intel.droneAlive
              ? isPrepLockedDrone
                ? 'RECON DRONE DESTROYED — AWAIT ACTION PHASE DEPLOYMENT'
                : `[${droneLbl}/ESC] RETURN TO OPERATOR VIEW`
              : m4.intel.droneJammed
                ? isPrepLockedDrone
                  ? 'DRONE RF JAMMED — WAIT FOR PREP PHASE END OR TEAMMATE EMP'
                  : `[${droneLbl}/ESC] EXIT JAMMED DRONE · DESTROY OR EMP CIPHER JAMMER TO RESTORE SIGNAL`
                : isPrepLockedDrone
                  ? `[${moveLbl}] DRIVE · [SPACE] JUMP · [X] SCAN SITE/DEFENDERS · PREP PHASE RECON`
                  : `[${moveLbl}] DRIVE · [SPACE] JUMP · [X] SCAN SITE/DEFENDERS · [${droneLbl}/ESC] EXIT DRONE`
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
        if (nextEventOpen && document.pointerLockElement) {
          document.exitPointerLock();
        }
        this.callbacks.onDrawerToggle(this.isAnyModalOpen());
      }
      if (eventPhase && eventKey !== this.lastMatchEventKey) {
        this.lastMatchEventKey = eventKey;
        if (eventPhase === 'side_swap') {
          this.matchEventPanelEl.innerHTML = `
            <h2 style="color:var(--accent-amber)">HALFTIME // SIDE SWAP</h2>
            <p style="color:var(--text-muted);margin-bottom:10px;">YOU ARE NOW PLAYING AS <strong style="color:${m4.match.localPlayerTeam === 'attacker' ? 'var(--accent-atk)' : 'var(--accent-def)'}">${m4.match.localPlayerTeam.toUpperCase()}</strong></p>
            <div class="score-big"><span style="color:var(--accent-atk)">ATK ${m4.match.attackerScore}</span> - <span style="color:var(--accent-def)">${m4.match.defenderScore} DEF</span></div>
            <p style="font-size:12px;color:var(--text-muted);">SELECTING ROUND ${m4.match.roundNumber} OPERATORS...</p>
          `;
        } else {
          const rows = m4.match.roster
            .map(
              (r) => `
                <tr>
                  <td style="color:${r.team === 'attacker' ? 'var(--accent-atk)' : 'var(--accent-def)'};font-weight:700">${r.team.toUpperCase()}</td>
                  <td>${r.squadMemberName}</td>
                  <td>${r.callsign}</td>
                  <td>${r.kills}</td>
                  <td>${r.deaths}</td>
                  <td>${r.assists}</td>
                </tr>
              `,
            )
            .join('');
          const firstHalf = m4.match.history
            .filter((h) => h.roundNumber <= m4.match.sideSwapAfterRound)
            .map((h) => `R${h.roundNumber}: ${h.winner.toUpperCase()} (${h.reason})`)
            .join(' · ');
          const secondHalf = m4.match.history
            .filter((h) => h.roundNumber > m4.match.sideSwapAfterRound)
            .map((h) => `R${h.roundNumber}: ${h.winner.toUpperCase()} (${h.reason})`)
            .join(' · ');
          const histHtml = secondHalf
            ? `${firstHalf} <strong style="color:var(--accent-amber)">| HALFTIME SWAP |</strong> ${secondHalf}`
            : firstHalf;

          const activeMode = m4.match.mode;
          const resolvedWinner =
            m4.match.matchWinner ??
            (m4.match.defenderScore > m4.match.attackerScore ? 'defender' : 'attacker');
          const isAtkWin = resolvedWinner === 'attacker';
          let titleText = isAtkWin ? 'ATTACKER VICTORY' : 'DEFENDER VICTORY';
          let titleColor = isAtkWin ? 'var(--accent-atk)' : 'var(--accent-def)';
          let scoreBigHtml = `<span style="color:var(--accent-atk)">ATK ${m4.match.attackerScore}</span> - <span style="color:var(--accent-def)">${m4.match.defenderScore} DEF</span>`;
          let rematchLabel = 'PLAY AGAIN (5V5 BOMB)';

          if (activeMode === 'training_grounds') {
            titleText = isAtkWin ? 'TRAINING GROUNDS // CLEARED' : 'TRAINING GROUNDS // OPERATOR DOWN';
            titleColor = isAtkWin ? 'var(--accent-ok)' : 'var(--accent-danger)';
            const totalHostiles = m4.match.roster.filter((r) => r.team === 'defender').length;
            scoreBigHtml = `<span style="color:var(--accent-atk)">${m4.match.attackerScore} / ${totalHostiles} HOSTILES ELIMINATED</span> <span style="font-size:15px;color:var(--text-muted)">(${m4.match.hostilesRemaining} REMAINING)</span>`;
            rematchLabel = 'PLAY AGAIN (TRAINING GROUNDS)';
          } else if (activeMode === 'tdm') {
            titleText = isAtkWin ? 'TDM // ATTACKER VICTORY' : 'TDM // DEFENDER VICTORY';
            scoreBigHtml = `<span style="color:var(--accent-atk)">ATK ${m4.match.attackerScore} KILLS</span> - <span style="color:var(--accent-def)">${m4.match.defenderScore} DEF</span>`;
            rematchLabel = 'PLAY AGAIN (TDM)';
          }

          const p2pConnected = Boolean(this.p2pSnap?.connected);
          const p2pIsHost = Boolean(this.p2pSnap?.isHost);
          const rematchBtnText = p2pConnected && !p2pIsHost ? 'WAITING FOR HOST REMATCH' : rematchLabel;
          const rematchDisabledAttr = p2pConnected && !p2pIsHost ? 'disabled' : '';

          this.matchEventPanelEl.innerHTML = `
            <h2 style="color:${titleColor}">${titleText}</h2>
            <div class="score-big">${scoreBigHtml}</div>
            <p style="font-size:11px;color:var(--text-muted);margin-bottom:8px;line-height:1.5;">${histHtml}</p>
            <table class="scoreboard-table">
              <thead><tr><th>SIDE</th><th>PLAYER</th><th>OPERATOR</th><th>K</th><th>D</th><th>A</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
            <div style="display:flex;justify-content:center;gap:10px;">
              <button class="tac-btn active" id="ui-victory-rematch" ${rematchDisabledAttr}>${rematchBtnText}</button>
              <button class="tac-btn" id="ui-victory-range">RETURN TO FIRING RANGE</button>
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

    // Contextual action prompt (Defuser Plant/Disarm > Defender Reinforce > AEGIS Shield > Vault/Rappel)
    const interactKeyTxt = formatKeyCodeLabel(this.settings.keybinds.interact);
    let promptText = liveFpsHud ? fpsState.promptText : null;
    if (m4 && liveFpsHud) {
      if (m4.match.canPlantNow) {
        promptText = `[HOLD ${interactKeyTxt}] PLANT DEFUSER AT BOMB SITE ${m4.match.inBombSiteId}`;
      } else if (m4.match.canDisarmNow) {
        promptText = `[HOLD ${interactKeyTxt}] DISARM DEFUSER`;
      } else if (m4.reinforcePrompt) {
        promptText = m4.reinforcePrompt;
      } else if (m4.gadgets.shieldEquipped) {
        promptText =
          promptText ??
          (m4.gadgets.shieldExtended
            ? `[${interactKeyTxt}] COLLAPSE AEGIS SHIELD`
            : `[${interactKeyTxt}] EXTEND AEGIS SHIELD`);
      }
    }
    if (promptText && liveFpsHud) {
      this.promptEl.textContent = promptText;
      this.promptEl.classList.add('visible');
    } else {
      this.promptEl.classList.remove('visible');
    }

    // Bottom-Center Tactical Gadget & Loadout Strip (strict team/operator isolation in matches!)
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
        : `x${sig.signatureCharges}`;
      const secCls = sig.secondaryCharges === 0 ? 'empty' : '';
      const droneKeyTxt = formatKeyCodeLabel(this.settings.keybinds.drone);
      const camsKeyTxt = formatKeyCodeLabel(this.settings.keybinds.cameras);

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
          `<span class="gadget-pill ${sigCls}">[3] ${sig.signatureLabel} ${sigCountTxt}</span>` +
          `<span class="gadget-pill ${brCls}">[5] BREACH x${explosives.breachChargeCount}</span>` +
          (this.currentMapId === 'firing_range' && sig.operatorId !== 'vulcan'
            ? `<span class="gadget-pill ${thCls}">[6] THERMITE x${explosives.thermiteCount}</span>`
            : '') +
          `<span class="gadget-pill">[${droneKeyTxt}] DRONE</span>` +
          `<span class="gadget-pill">[${camsKeyTxt}] CAMS</span>` +
          `<span class="gadget-pill ${secCls}">[G] ${sig.secondaryLabel} x${sig.secondaryCharges}</span>`;
      } else {
        const priCls = m4.operatorSelection.activeSlot === 'primary' ? 'armed' : '';
        const sideCls = m4.operatorSelection.activeSlot === 'secondary' ? 'armed' : '';
        const priName = opSpec.usesBallisticShieldPrimary
          ? 'SHIELD'
          : WEAPONS[m4.operatorSelection.primaryLoadout.weaponId].name;
        const sideName = WEAPONS[m4.operatorSelection.secondaryLoadout.weaponId].name;
        const intelPill =
          opSpec.team === 'attacker'
            ? `<span class="gadget-pill">[${droneKeyTxt}] DRONE</span>`
            : `<span class="gadget-pill">[${camsKeyTxt}] CAMS</span>`;
        const reinfPill =
          opSpec.team === 'defender' && sig.reinforcementsRemaining > 0
            ? `<span class="gadget-pill">[${interactKeyTxt}] REINF x${sig.reinforcementsRemaining}</span>`
            : '';
        markup =
          `<span class="gadget-pill ${priCls}">[1] ${priName}</span>` +
          `<span class="gadget-pill ${sideCls}">[2] ${sideName}</span>` +
          `<span class="gadget-pill ${sigCls}">[3] ${sig.signatureLabel} ${sigCountTxt}</span>` +
          `<span class="gadget-pill ${secCls}">[G] ${sig.secondaryLabel} x${sig.secondaryCharges}</span>` +
          reinfPill +
          intelPill;
      }

      if (markup !== this.lastGadgetsMarkup) {
        this.lastGadgetsMarkup = markup;
        this.gadgetsEl.innerHTML = markup;
      }

      const bannerText = explosives.isCookingFrag
        ? `COOKING FRAG · ${explosives.cookRemainingSec.toFixed(1)}s`
        : sig.statusToast ?? explosives.statusBanner ?? (m4.match.phase !== 'sandbox' ? m4.match.phaseBanner : null);
      if (bannerText && liveFpsHud && !this.isAnyModalOpen()) {
        this.statusBannerEl.textContent = bannerText;
        this.statusBannerEl.classList.add('visible');
      } else {
        this.statusBannerEl.classList.remove('visible');
      }
    }

    // Weapon & ammo
    this.ammoMagEl.textContent = String(weaponSnap.ammoInMag);
    this.ammoMagEl.classList.toggle('low', weaponSnap.ammoInMag <= Math.ceil(weaponSnap.magCapacity * 0.25));
    this.ammoResEl.textContent = `/ ${weaponSnap.reserveAmmo}`;
    this.weaponNameEl.textContent = weaponSnap.weaponName;
    this.weaponMetaEl.textContent = `${weaponSnap.caliber} · ${weaponSnap.opticName.toUpperCase()} · ${weaponSnap.barrelName.toUpperCase()}`;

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

    if (telemetry) {
      this.telemetryEl.innerHTML = [
        `BACKEND <span class="muted">${telemetry.backend.toUpperCase()}</span> | FG <span class="muted">${telemetry.frameGraphActive ? 'ON' : 'OFF'}</span>`,
        `FPS <span class="muted">${telemetry.fps} (1% ${telemetry.onePercentLowFps})</span> | ${telemetry.avgFrameMs}ms`,
        `DPR <span class="muted">${telemetry.effectiveDpr}x</span> | DRAW <span class="muted">${telemetry.drawCalls}</span> | RH <span class="muted">${telemetry.rightHanded ? 'YES' : 'NO'}</span>`,
      ].join('<br>');
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
  }
}
