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

export interface RangeHudCallbacks {
  onRequestLock: () => void;
  onSelectLoadout: (loadout: WeaponLoadout) => void;
  onChangeSettings: (settings: PlayerSettings) => void;
  onChangeDummyArmor: (hp: 100 | 110 | 125) => void;
  onDrawerToggle: (open: boolean) => void;
}

export class RangeHud {
  private readonly hudRoot: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly callbacks: RangeHudCallbacks;

  private loadout: WeaponLoadout;
  private settings: PlayerSettings;
  private dummyArmorHp: 100 | 110 | 125 = 110;
  private drawerOpen = false;
  private suppressEngageHint = false;

  private crosshairEl!: HTMLElement;
  private hitmarkerEl!: HTMLElement;
  private hitReadoutEl!: HTMLElement;
  private promptEl!: HTMLElement;
  private stanceLabelEl!: HTMLElement;
  private stanceSubEl!: HTMLElement;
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
    this.mountDrawer();

    this.onKeyDownBound = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        this.setDrawerOpen(!this.drawerOpen);
      } else if (e.code === 'Escape' && this.drawerOpen) {
        this.setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  private mountHud(): void {
    this.hudRoot.innerHTML = `
      <div class="hud-top-left">
        <div class="title">SUPERSTRIKE // FIRING RANGE &amp; KILLHOUSE</div>
        <div class="sub">WASD Move · Q/E Lean · C Crouch · Z Prone · V Melee · G Frag · 4/5/6 Breach · TAB Loadout</div>
      </div>
      <div class="hud-telemetry" id="hud-telemetry-box">BOOTING...</div>
      <div class="crosshair" id="hud-crosshair">
        <span class="tick tick-top"></span>
        <span class="tick tick-bottom"></span>
        <span class="tick tick-left"></span>
        <span class="tick tick-right"></span>
        <span class="center-dot"></span>
      </div>
      <div class="hitmarker" id="hud-hitmarker"></div>
      <div class="hit-readout" id="hud-hit-readout"></div>
      <div class="breach-banner" id="hud-breach-banner"></div>
      <div class="action-prompt" id="hud-action-prompt"></div>
      <div class="hud-stance">
        <div class="stance-label" id="hud-stance-label">STANDING</div>
        <div class="stance-sub" id="hud-stance-sub">LEAN CENTER · 0.0 m/s</div>
      </div>
      <div class="hud-gadgets" id="hud-gadgets-strip"></div>
      <div class="hud-weapon">
        <div class="ammo-row">
          <span class="ammo-mag" id="hud-ammo-mag">31</span>
          <span class="ammo-res" id="hud-ammo-res">/ 180</span>
        </div>
        <div class="weapon-name" id="hud-weapon-name">M4-CQB</div>
        <div class="weapon-meta" id="hud-weapon-meta">5.56x45mm · HOLO · FLASH HIDER</div>
        <div class="reload-bar" id="hud-reload-bar"><div class="fill" id="hud-reload-fill"></div></div>
      </div>
    `;

    this.crosshairEl = document.getElementById('hud-crosshair')!;
    this.hitmarkerEl = document.getElementById('hud-hitmarker')!;
    this.hitReadoutEl = document.getElementById('hud-hit-readout')!;
    this.promptEl = document.getElementById('hud-action-prompt')!;
    this.stanceLabelEl = document.getElementById('hud-stance-label')!;
    this.stanceSubEl = document.getElementById('hud-stance-sub')!;
    this.ammoMagEl = document.getElementById('hud-ammo-mag')!;
    this.ammoResEl = document.getElementById('hud-ammo-res')!;
    this.weaponNameEl = document.getElementById('hud-weapon-name')!;
    this.weaponMetaEl = document.getElementById('hud-weapon-meta')!;
    this.reloadBarEl = document.getElementById('hud-reload-bar')!;
    this.reloadFillEl = document.getElementById('hud-reload-fill')!;
    this.telemetryEl = document.getElementById('hud-telemetry-box')!;
    this.gadgetsEl = document.getElementById('hud-gadgets-strip')!;
    this.statusBannerEl = document.getElementById('hud-breach-banner')!;
  }

  private mountDrawer(): void {
    this.uiRoot.innerHTML = `
      <div class="lock-hint" id="ui-lock-hint">CLICK VIEWPORT TO ENGAGE · [TAB] LOADOUT &amp; SETTINGS</div>
      <div class="drawer-backdrop" id="ui-drawer-backdrop">
        <div class="drawer-panel" id="ui-drawer-panel"></div>
      </div>
    `;

    this.lockHintEl = document.getElementById('ui-lock-hint')!;
    this.drawerBackdropEl = document.getElementById('ui-drawer-backdrop')!;

    this.lockHintEl.addEventListener('click', () => {
      if (!this.drawerOpen) {
        this.callbacks.onRequestLock();
      }
    });

    this.renderDrawerContents();
  }

  public syncLoadout(loadout: WeaponLoadout): void {
    this.loadout = { ...loadout };
    if (this.drawerOpen) {
      this.renderDrawerContents();
    }
  }

  public setDrawerOpen(open: boolean): void {
    this.drawerOpen = open;
    this.drawerBackdropEl.classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
      this.renderDrawerContents();
    }
    this.callbacks.onDrawerToggle(open);
  }

  public isDrawerOpen(): boolean {
    return this.drawerOpen;
  }

  public setSuppressEngageHint(suppress: boolean): void {
    this.suppressEngageHint = suppress;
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

    panel.innerHTML = `
      <div class="drawer-header">
        <h2>LOADOUT &amp; TACTICAL SETTINGS</h2>
        <button class="tac-btn active" id="ui-close-drawer">RESUME [TAB]</button>
      </div>
      <div class="drawer-grid">
        <div>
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

  private lastGadgetsMarkup = '';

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
  ): void {
    // Fade crosshair out cleanly when ADS so 3D optic reticle owns center screen
    const gapPx = Math.round(7 + weaponSnap.spreadRad * 340);
    this.crosshairEl.style.setProperty('--gap', `${gapPx}px`);
    this.crosshairEl.style.opacity = String(Math.max(0, 1 - weaponSnap.adsAlpha * 2.2));

    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) {
        this.hitmarkerEl.classList.remove('active');
      }
    }
    if (this.hitReadoutTimer > 0) {
      this.hitReadoutTimer -= dt;
      if (this.hitReadoutTimer <= 0) {
        this.hitReadoutEl.classList.remove('visible');
      }
    }

    // Stance & contextual prompts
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
    const paceTxt = fpsState.isSprinting ? 'SPRINT' : fpsState.isWalking ? 'WALK' : `${fpsState.speedHoriz.toFixed(1)} m/s`;
    this.stanceSubEl.textContent = `${leanTxt} · ${paceTxt}`;

    if (fpsState.promptText) {
      this.promptEl.textContent = fpsState.promptText;
      this.promptEl.classList.add('visible');
    } else {
      this.promptEl.classList.remove('visible');
    }

    // Explosives & breaching gadget strip (memoized so zero DOM churn on static frames)
    if (explosives) {
      const fragCls = explosives.isCookingFrag ? 'armed' : explosives.fragCount === 0 ? 'empty' : '';
      const impCls = explosives.impactCount === 0 ? 'empty' : '';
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
      const markup =
        `<span class="gadget-pill">[V] MELEE</span>` +
        `<span class="gadget-pill ${fragCls}">[G] FRAG x${explosives.fragCount}</span>` +
        `<span class="gadget-pill ${impCls}">[4] IMPACT x${explosives.impactCount}</span>` +
        `<span class="gadget-pill ${brCls}">[5] BREACH x${explosives.breachChargeCount}</span>` +
        `<span class="gadget-pill ${thCls}">[6] THERMITE x${explosives.thermiteCount}</span>`;
      if (markup !== this.lastGadgetsMarkup) {
        this.lastGadgetsMarkup = markup;
        this.gadgetsEl.innerHTML = markup;
      }

      const bannerText = explosives.isCookingFrag
        ? `COOKING FRAG · ${explosives.cookRemainingSec.toFixed(1)}s`
        : explosives.statusBanner;
      if (bannerText) {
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
      fpsState.pointerLocked || this.drawerOpen || weaponSnap.adsAlpha > 0.05 || weaponSnap.isReloading || this.suppressEngageHint,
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
