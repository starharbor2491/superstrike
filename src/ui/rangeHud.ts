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
import type { PlayerSettings } from '../player/inputSettings';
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
} from '../operators/operatorRoster';
import type { GadgetHudSnapshot } from '../gadgets/gadgetSystem';
import type { IntelHudSnapshot } from '../intel/droneAndCameras';
import type { KillcamPlaybackSnapshot } from '../match/killcam';
import type { MatchHudSnapshot } from '../match/roundManager';
import { ALL_MAP_IDS, MAP_CATALOG, type MapId } from '../maps/mapTypes';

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
  onReturnToSandbox?: () => void;
  onSelectCameraId?: (camId: string) => void;
  onSelectMap?: (mapId: MapId, sitePairIndex?: number) => void;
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
  private suppressEngageHint = false;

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

  // M4 HUD elements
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

  // M4 Modal elements
  private opSelectBackdropEl!: HTMLElement;
  private opSelectPanelEl!: HTMLElement;
  private matchEventBackdropEl!: HTMLElement;
  private matchEventPanelEl!: HTMLElement;

  // Memoization keys for zero DOM churn
  private lastGadgetsMarkup = '';
  private lastMatchBarMarkup = '';
  private lastKillfeedMarkup = '';
  private lastPingsMarkup = '';
  private lastBioPingsMarkup = '';
  private lastIntelTabsMarkup = '';
  private lastOpChipMarkup = '';
  private lastMatchEventKey = '';
  private lastAutoOpSelectRound = -1;

  private hitmarkerTimer = 0;
  private hitReadoutTimer = 0;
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
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;

    this.mountHud();
    this.mountModals();

    this.onKeyDownBound = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        if (this.opSelectOpen && this.latestMatchSnap?.phase === 'operator_select') {
          return;
        }
        if (this.opSelectOpen) {
          this.setOperatorSelectOpen(false);
        }
        this.setDrawerOpen(!this.drawerOpen);
      } else if (e.code === 'KeyO' && !e.repeat) {
        const inActiveMatchRound =
          this.latestMatchSnap !== null &&
          this.latestMatchSnap.mode !== 'sandbox' &&
          this.latestMatchSnap.phase !== 'operator_select';
        if (inActiveMatchRound) return;
        if (this.drawerOpen) this.setDrawerOpen(false);
        this.setOperatorSelectOpen(!this.opSelectOpen);
      } else if (e.code === 'Escape') {
        if (this.drawerOpen) this.setDrawerOpen(false);
        else if (this.opSelectOpen && this.latestMatchSnap?.phase !== 'operator_select') {
          this.setOperatorSelectOpen(false);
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
  }

  private mountModals(): void {
    this.uiRoot.innerHTML = `
      <div class="lock-hint" id="ui-lock-hint">CLICK VIEWPORT TO ENGAGE · [O] OPERATORS · [TAB] LOADOUT &amp; 5V5 BOMB</div>
      <div class="drawer-backdrop" id="ui-drawer-backdrop">
        <div class="drawer-panel" id="ui-drawer-panel"></div>
      </div>
      <div class="modal-backdrop" id="ui-opselect-backdrop">
        <div class="opselect-panel" id="ui-opselect-panel"></div>
      </div>
      <div class="modal-backdrop" id="ui-match-event-backdrop">
        <div class="match-event-panel" id="ui-match-event-panel"></div>
      </div>
    `;

    this.lockHintEl = document.getElementById('ui-lock-hint')!;
    this.drawerBackdropEl = document.getElementById('ui-drawer-backdrop')!;
    this.opSelectBackdropEl = document.getElementById('ui-opselect-backdrop')!;
    this.opSelectPanelEl = document.getElementById('ui-opselect-panel')!;
    this.matchEventBackdropEl = document.getElementById('ui-match-event-backdrop')!;
    this.matchEventPanelEl = document.getElementById('ui-match-event-panel')!;

    this.lockHintEl.addEventListener('click', () => {
      if (!this.isAnyModalOpen()) {
        this.callbacks.onRequestLock();
      }
    });

    this.renderDrawerContents();
    this.renderOperatorSelectContents();
  }

  public syncLoadout(loadout: WeaponLoadout): void {
    this.loadout = { ...loadout };
    if (this.drawerOpen) {
      this.renderDrawerContents();
    }
  }

  public syncOperatorSelection(sel: OperatorSelectionState): void {
    this.selectedOperatorId = sel.operatorId;
    this.selectedPrimaryId = sel.primaryLoadout.weaponId;
    this.selectedPrimaryLoadout = { ...sel.primaryLoadout };
    this.selectedSecondaryGadgetId = sel.secondaryGadget;
    if (this.opSelectOpen) {
      this.renderOperatorSelectContents();
    }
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

  public isDrawerOpen(): boolean {
    return this.drawerOpen || this.opSelectOpen;
  }

  public isAnyModalOpen(): boolean {
    return (
      this.drawerOpen ||
      this.opSelectOpen ||
      this.matchEventBackdropEl.classList.contains('open')
    );
  }

  public setSuppressEngageHint(suppress: boolean): void {
    this.suppressEngageHint = suppress;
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

    const readyText = isMatchLock
      ? `LOCK IN ${selOp.callsign} & START PREP PHASE`
      : `DEPLOY AS ${selOp.callsign}`;

    this.opSelectPanelEl.innerHTML = `
      <div class="opselect-header">
        <h2>${headerTitle}</h2>
        <div style="display:flex;gap:8px;">
          ${!isMatchLock ? `<button class="tac-btn" id="ui-op-start-bomb">LAUNCH 5V5 BOMB MATCH</button>` : ''}
          ${!isMatchLock ? `<button class="tac-btn active" id="ui-op-close">CLOSE [O]</button>` : ''}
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

          <button class="op-ready-btn" id="ui-op-ready-btn">${readyText}</button>
        </div>
      </div>
    `;

    this.opSelectTimerEl = this.opSelectPanelEl.querySelector('#ui-opselect-timer');

    this.opSelectPanelEl.querySelector('#ui-op-close')?.addEventListener('click', () => {
      this.setOperatorSelectOpen(false);
    });
    this.opSelectPanelEl.querySelector('#ui-op-start-bomb')?.addEventListener('click', () => {
      this.setOperatorSelectOpen(false);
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
      this.setOperatorSelectOpen(false);
      if (isMatchLock) {
        this.callbacks.onConfirmOperatorReady?.();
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
            Loadout and operator switching are locked while a 5v5 Bomb round is live. Choose your next operator and kit during the pre-round Operator Select phase.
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
        <h2>${inMatch ? 'TACTICAL SETTINGS &amp; MATCH STATUS' : 'LOADOUT &amp; TACTICAL SETTINGS'}</h2>
        <div style="display:flex;gap:8px;">
          ${!inMatch ? `<button class="tac-btn" id="ui-open-opselect">OPERATORS [O]</button>` : ''}
          ${
            inMatch
              ? `<button class="tac-btn" id="ui-return-sandbox">EXIT TO RANGE</button>`
              : `<button class="tac-btn active" id="ui-launch-bomb">START 5V5 BOMB</button>`
          }
          <button class="tac-btn active" id="ui-close-drawer">RESUME [TAB]</button>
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
    panel.querySelector('#ui-open-opselect')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.setOperatorSelectOpen(true);
    });
    panel.querySelector('#ui-launch-bomb')?.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.callbacks.onStartBombMatch?.();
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

    // Hide crosshair & FPS corner panels while piloting Drone, viewing CCTV, watching Killcam, or extending AEGIS shield
    const gapPx = Math.round(7 + weaponSnap.spreadRad * 340);
    this.crosshairEl.style.setProperty('--gap', `${gapPx}px`);
    const hideCrosshair = !isFpsView || Boolean(m4?.gadgets.shieldExtended);
    this.crosshairEl.style.opacity = hideCrosshair
      ? '0'
      : String(Math.max(0, 1 - weaponSnap.adsAlpha * 2.2));
    this.stanceBoxEl.style.display = isFpsView ? '' : 'none';
    this.weaponBoxEl.style.display = isFpsView ? '' : 'none';
    this.gadgetsEl.style.display = isFpsView ? '' : 'none';
    this.compassEl.style.display = isFpsView ? '' : 'none';

    if (!isFpsView || this.isAnyModalOpen()) {
      this.hitmarkerTimer = 0;
      this.hitReadoutTimer = 0;
      this.hitmarkerEl.classList.remove('active');
      this.hitReadoutEl.classList.remove('visible');
    } else {
      if (this.hitmarkerTimer > 0) {
        this.hitmarkerTimer -= dt;
        if (this.hitmarkerTimer <= 0) this.hitmarkerEl.classList.remove('active');
      }
      if (this.hitReadoutTimer > 0) {
        this.hitReadoutTimer -= dt;
        if (this.hitReadoutTimer <= 0) this.hitReadoutEl.classList.remove('visible');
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

      const chipMarkup =
        `<span class="op-badge ${op.team}">${op.callsign}</span>` +
        `<span>${op.armor}A/${op.speed}S · ${op.roleTitle.toUpperCase()}</span>`;
      if (chipMarkup !== this.lastOpChipMarkup) {
        this.lastOpChipMarkup = chipMarkup;
        this.opChipRowEl.innerHTML = chipMarkup;
      }

      const mapTitle = m4.mapName ?? MAP_CATALOG[this.currentMapId].name;
      this.topLeftTitleEl.textContent =
        m4.match.mode === 'sandbox'
          ? `SUPERSTRIKE // ${mapTitle}`
          : `SUPERSTRIKE // ${mapTitle} · R${m4.match.roundNumber}`;

      this.topLeftSubEl.textContent =
        m4.match.mode === 'sandbox'
          ? 'WASD · Q/E Lean · C/Z Stance · [3] Gadget · [G] Secondary · [7] Drone · [8] Cams · [O] Ops · [TAB] Loadout'
          : op.team === 'attacker'
            ? 'WASD · Q/E Lean · C/Z Stance · [3] Gadget · [G] Secondary · [7] Drone · [B] Ping · [TAB] Loadout'
            : 'WASD · Q/E Lean · C/Z Stance · [3] Gadget · [G] Secondary · [F] Reinforce · [8] Cams · [TAB] Loadout';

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
          m4.match.phase === 'prep_phase'
            ? `PREP · SITES: ${m4.intel.discoveredSites.length > 0 ? m4.intel.discoveredSites.join('/') : '??'}`
            : m4.match.phase === 'post_plant'
              ? `DEFUSER PLANTED · SITE ${m4.match.defuser.plantedSite ?? 'A'}`
              : m4.match.phase.replace(/_/g, ' ').toUpperCase();
        const urgent = m4.match.phase === 'post_plant' || m4.match.phaseTimeRemainingSec <= 15;
        const barMarkup =
          `<div class="match-pips">${atkPips}</div>` +
          `<div class="match-score atk">${m4.match.attackerScore}</div>` +
          `<div class="match-center-clock">` +
          `<div class="match-timer ${urgent ? 'urgent' : ''}">${formatClock(m4.match.phaseTimeRemainingSec)}</div>` +
          `<div class="match-phase-lbl">R${m4.match.roundNumber} · ${phaseTxt}</div>` +
          `</div>` +
          `<div class="match-score def">${m4.match.defenderScore}</div>` +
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
      const bioVisible = m4.gadgets.bioScannerActive && isFpsView;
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
                : 'CIPHER SIGNAL JAMMER — DRONE IMMOBILIZED · EXIT [7/ESC] OR EMP/DESTROY JAMMER'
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
                : '[7/ESC] RETURN TO OPERATOR VIEW'
              : m4.intel.droneJammed
                ? isPrepLockedDrone
                  ? 'DRONE RF JAMMED — WAIT FOR PREP PHASE END OR TEAMMATE EMP'
                  : '[7/ESC] EXIT JAMMED DRONE · DESTROY OR EMP CIPHER JAMMER TO RESTORE SIGNAL'
                : isPrepLockedDrone
                  ? '[WASD] DRIVE · [SPACE] JUMP · [X] SCAN SITE/DEFENDERS · PREP PHASE RECON'
                  : '[WASD] DRIVE · [SPACE] JUMP · [X] SCAN SITE/DEFENDERS · [7/ESC] EXIT DRONE'
            : '[LEFT/RIGHT] SWITCH CAM · [MOUSE] PAN/TILT · [X] SCAN · [8/ESC] EXIT CAMS';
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
        ? `${eventPhase}_${m4.match.attackerScore}_${m4.match.defenderScore}_${m4.match.roundNumber}`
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
          this.matchEventPanelEl.innerHTML = `
            <h2 style="color:${m4.match.matchWinner === 'attacker' ? 'var(--accent-atk)' : 'var(--accent-def)'}">
              ${(m4.match.matchWinner ?? 'attacker').toUpperCase()} VICTORY
            </h2>
            <div class="score-big"><span style="color:var(--accent-atk)">ATK ${m4.match.attackerScore}</span> - <span style="color:var(--accent-def)">${m4.match.defenderScore} DEF</span></div>
            <p style="font-size:11px;color:var(--text-muted);margin-bottom:8px;line-height:1.5;">${histHtml}</p>
            <table class="scoreboard-table">
              <thead><tr><th>SIDE</th><th>PLAYER</th><th>OPERATOR</th><th>K</th><th>D</th><th>A</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
            <div style="display:flex;justify-content:center;gap:12px;">
              <button class="tac-btn active" id="ui-victory-rematch">PLAY AGAIN (5V5 BOMB)</button>
              <button class="tac-btn" id="ui-victory-range">RETURN TO FIRING RANGE</button>
            </div>
          `;
          this.matchEventPanelEl.querySelector('#ui-victory-rematch')?.addEventListener('click', () => {
            this.lastMatchEventKey = '';
            this.lastAutoOpSelectRound = -1;
            this.callbacks.onStartBombMatch?.();
          });
          this.matchEventPanelEl.querySelector('#ui-victory-range')?.addEventListener('click', () => {
            this.lastMatchEventKey = '';
            this.lastAutoOpSelectRound = -1;
            this.callbacks.onReturnToSandbox?.();
          });
        }
      } else if (!eventPhase) {
        this.lastMatchEventKey = '';
      }
    }

    // Contextual action prompt (Defuser Plant/Disarm > Defender Reinforce > AEGIS Shield > Vault/Rappel)
    let promptText = fpsState.promptText;
    if (m4 && isFpsView) {
      if (m4.match.canPlantNow) {
        promptText = `[HOLD F] PLANT DEFUSER AT BOMB SITE ${m4.match.inBombSiteId}`;
      } else if (m4.match.canDisarmNow) {
        promptText = '[HOLD F] DISARM DEFUSER';
      } else if (m4.reinforcePrompt) {
        promptText = m4.reinforcePrompt;
      } else if (m4.gadgets.shieldEquipped) {
        promptText = promptText ?? (m4.gadgets.shieldExtended ? '[F] COLLAPSE AEGIS SHIELD' : '[F] EXTEND AEGIS SHIELD');
      }
    }
    if (promptText && isFpsView) {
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
          `<span class="gadget-pill ${secCls}">[G] ${sig.secondaryLabel} x${sig.secondaryCharges}</span>` +
          `<span class="gadget-pill ${brCls}">[5] BREACH x${explosives.breachChargeCount}</span>` +
          (sig.operatorId !== 'vulcan'
            ? `<span class="gadget-pill ${thCls}">[6] THERMITE x${explosives.thermiteCount}</span>`
            : '') +
          `<span class="gadget-pill">[7] DRONE</span>` +
          `<span class="gadget-pill">[8] CAMS</span>`;
      } else {
        const priCls = m4.operatorSelection.activeSlot === 'primary' ? 'armed' : '';
        const sideCls = m4.operatorSelection.activeSlot === 'secondary' ? 'armed' : '';
        const priName = opSpec.usesBallisticShieldPrimary
          ? 'SHIELD'
          : WEAPONS[m4.operatorSelection.primaryLoadout.weaponId].name;
        const sideName = WEAPONS[m4.operatorSelection.secondaryLoadout.weaponId].name;
        const intelPill =
          opSpec.team === 'attacker'
            ? `<span class="gadget-pill">[7] DRONE</span>`
            : `<span class="gadget-pill">[8] CAMS</span>`;
        const reinfPill =
          opSpec.team === 'defender' && sig.reinforcementsRemaining > 0
            ? `<span class="gadget-pill">[F] REINF x${sig.reinforcementsRemaining}</span>`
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
      if (bannerText && isFpsView) {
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
