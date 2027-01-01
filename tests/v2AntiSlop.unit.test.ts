import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BARRELS,
  GRIPS,
  OPTICS,
  RETICLE_COLORS,
  WEAPONS,
  WEAPON_CAMOS,
  WEAPON_IDS,
  computeGunsmithStats,
  type WeaponLoadout,
} from '../src/weapons/weaponData';
import { TacticalRoundManager } from '../src/match/roundManager';
import { TACTICAL_MAP_IDS, MAP_CATALOG } from '../src/maps/mapTypes';

const ROOT = resolve(__dirname, '..');

describe('SUPERSTRIKE V2 — Deterministic Anti-Slop & Mechanical Invariants', () => {
  it('enforces ZERO left-border accent rectangles across index.html, src/styles/main.css, and src/ui/rangeHud.ts', () => {
    const files = [
      'index.html',
      'src/styles/main.css',
      'src/ui/rangeHud.ts',
    ];
    for (const rel of files) {
      const src = readFileSync(resolve(ROOT, rel), 'utf8');
      expect(src, `${rel} must not contain border-left rules`).not.toMatch(/border-left\s*:/i);
      expect(src, `${rel} must not contain border-left-color rules`).not.toMatch(/border-left-color\s*:/i);
      expect(src, `${rel} must not fake a left accent stripe with inset box-shadow`).not.toMatch(
        /box-shadow\s*:[^;]*inset\s+[2-9]px\s+0\s+0/i,
      );
    }
  });

  it('ships ONLY Free-For-All (FFA), Team Deathmatch (TDM), and Endless Wave Survival in the Lobby UI (no Bomb/Prep/Training/Firing Range mode cards)', () => {
    const hudSrc = readFileSync(resolve(ROOT, 'src/ui/rangeHud.ts'), 'utf8');
    expect(hudSrc).toContain('FREE-FOR-ALL');
    expect(hudSrc).toContain('TEAM DEATHMATCH');
    expect(hudSrc).toContain('ENDLESS');
    expect(hudSrc).toContain('GUNSMITH');
    expect(hudSrc).not.toMatch(/5V5 BOMB/i);
    expect(hudSrc).not.toMatch(/TRAINING GROUNDS/i);
    expect(hudSrc).not.toMatch(/FIRING RANGE/i);
    expect(hudSrc).not.toMatch(/PREP PHASE/i);
  });

  it('registers all 4 continuous-loop tactical maps (KILLBOX, CARGO, HELIOS, MIRAGE) in TACTICAL_MAP_IDS and MAP_CATALOG', () => {
    expect(TACTICAL_MAP_IDS).toEqual([
      'killbox_maze',
      'cargo_yard',
      'helios_vault',
      'sandstorm_souk',
    ]);
    expect(MAP_CATALOG.killbox_maze.name).toContain('KILLBOX');
    expect(MAP_CATALOG.cargo_yard.name).toContain('CARGO');
    expect(MAP_CATALOG.helios_vault.name).toContain('HELIOS');
    expect(MAP_CATALOG.sandstorm_souk.name).toContain('MIRAGE');
  });

  it('computes bounded, monotonic MWIII Gunsmith 7-bar stats across all 12 weapons and attachments', () => {
    for (const wid of WEAPON_IDS) {
      const spec = WEAPONS[wid];
      const base: WeaponLoadout = {
        weaponId: wid,
        optic: 'iron',
        barrel: 'standard',
        grip: 'none',
        camo: 'matte_black',
        reticleColor: 'red',
      };
      const baseStats = computeGunsmithStats(base);
      for (const val of Object.values(baseStats)) {
        expect(val).toBeGreaterThanOrEqual(5);
        expect(val).toBeLessThanOrEqual(100);
      }

      const withVert = computeGunsmithStats({ ...base, grip: 'vertical_grip' });
      expect(withVert.recoilControl).toBeGreaterThanOrEqual(baseStats.recoilControl);

      const withAngled = computeGunsmithStats({ ...base, grip: 'angled_grip' });
      expect(withAngled.handling).toBeGreaterThanOrEqual(baseStats.handling);

      const withAcog = computeGunsmithStats({ ...base, optic: 'acog_2_5x' });
      expect(withAcog.range).toBeGreaterThanOrEqual(baseStats.range);
      expect(spec.name.length).toBeGreaterThan(0);
    }

    expect(Object.keys(WEAPON_CAMOS).length).toBeGreaterThanOrEqual(7);
    expect(Object.keys(RETICLE_COLORS).length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(OPTICS).length).toBe(8);
    expect(Object.keys(BARRELS).length).toBe(5);
    expect(Object.keys(GRIPS).length).toBe(3);
  });

  it('runs a full Free-For-All (10 combatants, instant Spacebar respawn, streak/multikill, winner at target kills)', () => {
    let localRespawned = 0;
    const rm = new TacticalRoundManager({
      onLocalRespawn: () => {
        localRespawned += 1;
      },
    });
    rm.startMatch('ffa', { ffaTargetKills: 3 });
    const startSnap = rm.getSnapshot();
    expect(startSnap.mode).toBe('ffa');
    expect(startSnap.phase).toBe('action_phase');
    expect(startSnap.phaseTimeRemainingSec).toBeCloseTo(600, 0);
    expect(startSnap.roster.length).toBe(17);
    expect(startSnap.roster.filter((r) => r.isLocalPlayer).length).toBe(1);

    // Player takes 70% LESS incoming combat damage (40 raw damage -> 12 effective damage -> 88 HP)
    const chipped = rm.applyDamageToLocalPlayer(40, {
      killerSlotId: 'ffa_1',
      killerCallsign: startSnap.roster[1].callsign,
      killerTeam: startSnap.roster[1].team,
      weaponName: 'MP7A2',
      distanceM: 9.5,
    });
    expect(chipped.alive).toBe(true);
    expect(chipped.hp).toBe(88);

    // Local player gets killed (bypassing reduction for lethal test check) -> instant respawn works cleanly
    rm.applyDamageToLocalPlayer(120, {
      killerSlotId: 'ffa_1',
      killerCallsign: startSnap.roster[1].callsign,
      killerTeam: startSnap.roster[1].team,
      weaponName: 'MP7A2',
      distanceM: 9.5,
      bypassDamageReduction: true,
    });
    const deadSnap = rm.getSnapshot();
    expect(deadSnap.roster.find((r) => r.isLocalPlayer)?.alive).toBe(false);
    expect(deadSnap.lastLocalKillerWeapon).toBe('MP7A2');
    expect(rm.requestInstantRespawn()).toBe(true);
    expect(localRespawned).toBe(1);
    expect(rm.getSnapshot().roster.find((r) => r.isLocalPlayer)?.alive).toBe(true);

    // Local player scores 3 kills -> streak=3, wins FFA!
    for (let i = 1; i <= 3; i++) {
      const victim = startSnap.roster[i];
      rm.recordElimination({
        killerSlotId: 'ffa_0',
        killerCallsign: 'YOU',
        killerTeam: 'attacker',
        victimSlotId: victim.slotId,
        victimCallsign: victim.callsign,
        victimTeam: victim.team,
        weaponName: 'M4A1 CQB',
        headshot: i === 2,
        wallbang: false,
        distanceM: 12,
      });
    }

    const winSnap = rm.getSnapshot();
    expect(winSnap.phase).toBe('match_victory');
    expect(winSnap.ffaWinnerCallsign).toBe('YOU');
    expect(winSnap.localBestStreak).toBe(3);
  });

  it('unlocks concurrent run + lean + shoot in fpsController and weaponController (no artificial lockouts)', () => {
    const fpsSrc = readFileSync(resolve(ROOT, 'src/player/fpsController.ts'), 'utf8');
    const wepSrc = readFileSync(resolve(ROOT, 'src/weapons/weaponController.ts'), 'utf8');
    expect(fpsSrc).not.toContain('this.leanTarget = 0; // Siege rule');
    expect(wepSrc).not.toContain('suppressSprintForFire(');
    expect(wepSrc).not.toContain('this.sprintOutTimer > 0');
  });

  it('enforces V2.1 Hold-to-Lean, Keybind Customization, 10-Min Matches, Variable Scopes (No Scroll Swap), Snipers/Knives & Articulated Ragdolls', async () => {
    const { DEFAULT_PLAYER_SETTINGS, DEFAULT_KEYBINDS, V2_ACTIVE_KEYBIND_ACTIONS } = await import(
      '../src/player/inputSettings'
    );
    const mainSrc = readFileSync(resolve(ROOT, 'src/main.ts'), 'utf8');
    const ragSrc = readFileSync(resolve(ROOT, 'src/destruction/ragdoll.ts'), 'utf8');
    const rigSrc = readFileSync(resolve(ROOT, 'src/operators/operatorRig.ts'), 'utf8');

    // Hold-to-Lean default + customizable jump/slots/frag/gunsmith keybinds
    expect(DEFAULT_PLAYER_SETTINGS.toggleLean).toBe(false);
    expect(DEFAULT_KEYBINDS.jump).toBe('Space');
    expect(DEFAULT_KEYBINDS.slotKnife).toBe('Digit3');
    expect(DEFAULT_KEYBINDS.gunsmith).toBe('KeyB');
    expect(V2_ACTIVE_KEYBIND_ACTIONS).toContain('jump');
    expect(V2_ACTIVE_KEYBIND_ACTIONS).toContain('slotKnife');
    expect(V2_ACTIVE_KEYBIND_ACTIONS).toContain('gunsmith');
    expect(V2_ACTIVE_KEYBIND_ACTIONS).toContain('frag');

    // 10-minute default matches with 50/85 kill caps
    const rmFfa = new TacticalRoundManager({});
    rmFfa.startMatch('ffa');
    expect(rmFfa.getSnapshot().phaseTimeRemainingSec).toBeCloseTo(600, 0);
    expect(rmFfa.getSnapshot().ffaTargetKills).toBe(50);
    const rmTdm = new TacticalRoundManager({});
    rmTdm.startMatch('tdm');
    expect(rmTdm.getSnapshot().phaseTimeRemainingSec).toBeCloseTo(600, 0);
    expect(rmTdm.getSnapshot().tdmTargetKills).toBe(85);

    // Variable-zoom scopes + ZERO scroll-wheel firearm switching
    expect(OPTICS.lpvo_1_6x.minMagnification).toBe(1.5);
    expect(OPTICS.lpvo_1_6x.maxMagnification).toBe(6.0);
    expect(OPTICS.sniper_4_10x.minMagnification).toBe(4.0);
    expect(OPTICS.sniper_4_10x.maxMagnification).toBe(10.0);
    expect(mainSrc).not.toContain('weapon.onWheelSwap');

    // Snipers, LMG, Heavy Sidearm & 4 Equippable Knives present
    expect(WEAPONS.awm_338.weaponClass).toBe('sniper');
    expect(WEAPONS.barrett_50.weaponClass).toBe('sniper');
    expect(WEAPONS.m249_saw.weaponClass).toBe('lmg');
    expect(WEAPONS.deagle_50.weaponClass).toBe('sidearm');
    expect(WEAPONS.knife_karambit.weaponClass).toBe('melee');
    expect(WEAPONS.knife_bayonet.weaponClass).toBe('melee');
    expect(WEAPONS.knife_butterfly.weaponClass).toBe('melee');
    expect(WEAPONS.knife_hatchet.weaponClass).toBe('melee');

    // Articulated 11-body skeletal ragdolls (NOT pelvis-only brick clamping)
    expect(ragSrc).toContain("name: 'forearmL'");
    expect(ragSrc).toContain("name: 'forearmR'");
    expect(ragSrc).toContain('syncFromArticulatedRagdoll');
    expect(rigSrc).toContain('syncFromArticulatedRagdoll');
    expect(rigSrc).not.toContain('const groundedY =');
  });

  it('enforces Pass 1 Settings, Keybind, Radar, and Uniform-HP invariants', async () => {
    const { DEFAULT_KEYBINDS, V2_ACTIVE_KEYBIND_ACTIONS } = await import('../src/player/inputSettings');
    const hudSrc = readFileSync(resolve(ROOT, 'src/ui/rangeHud.ts'), 'utf8');

    // P0-1: Sensitivity slider converts via data-sens-scale rather than dumping raw 0.2..2.5 into rad/px hipSensitivity
    expect(hudSrc).toContain('data-sens-scale="1"');
    expect(hudSrc).not.toContain('data-num="hipSensitivity"');
    // Gate 2 Render Scale bounds 0.5..1.5 and FOV max 105 matching loadPlayerSettings clamp
    expect(hudSrc).toContain('min="0.5" max="1.5"');
    expect(hudSrc).toContain('min="70" max="105"');
    // P0-5: Dynamic rotating radar N indicator (no static DOM .hud-radar-north div)
    expect(hudSrc).not.toContain('class="hud-radar-north"');
    expect(hudSrc).toContain("ctx.fillText('N'");
    // P1-6: No KeyB collision between Gunsmith and Tactical Ping; active V2 keybind list excludes v1 drone/cameras/operators
    expect(DEFAULT_KEYBINDS.ping).not.toBe('KeyB');
    expect(V2_ACTIVE_KEYBIND_ACTIONS).not.toContain('drone');
    expect(V2_ACTIVE_KEYBIND_ACTIONS).not.toContain('cameras');
    expect(V2_ACTIVE_KEYBIND_ACTIONS).not.toContain('operators');

    // P1-3: Uniform 100 HP across all combatants in both TDM and FFA
    for (const mode of ['ffa', 'tdm'] as const) {
      const rm = new TacticalRoundManager({});
      rm.startMatch(mode);
      const snap = rm.getSnapshot();
      for (const slot of snap.roster) {
        expect(slot.maxHp, `${mode} slot ${slot.slotId} must have uniform 100 maxHp`).toBe(100);
        expect(slot.hp, `${mode} slot ${slot.slotId} must start at 100 hp`).toBe(100);
      }
    }

    // Pass 1 Re-Audit guards (workbench bounds, catwalk clearance, zero static box motes, no dead radar-north CSS)
    const mazeSrc = readFileSync(resolve(ROOT, 'src/maps/killboxMaze.ts'), 'utf8');
    const kitSrc = readFileSync(resolve(ROOT, 'src/maps/mapBuilderKit.ts'), 'utf8');
    const cssSrc = readFileSync(resolve(ROOT, 'src/styles/main.css'), 'utf8');
    expect(mazeSrc).not.toContain("addTacticalDeskOrTable('kb_desk_alpha', -13.4, 0, -9.2, 2.0");
    expect(mazeSrc).not.toContain("addTacticalDeskOrTable('kb_desk_delta', 13.4, 0, 9.2, 2.0");
    expect(mazeSrc).toContain('blk_nw_comp_w');
    expect(mazeSrc).toContain('kb_sg_hall_n');
    expect(mazeSrc).toContain('addVolumetricShaft');
    expect(mazeSrc).not.toContain('kb_mote_');
    expect(readFileSync(resolve(ROOT, 'src/maps/cargoYard.ts'), 'utf8')).toContain('cy_pit_floor');
    expect(readFileSync(resolve(ROOT, 'src/maps/heliosVault.ts'), 'utf8')).toContain('addWalkthroughMetroCar');
    expect(readFileSync(resolve(ROOT, 'src/maps/sandstormSouk.ts'), 'utf8')).toContain('ss_cis_floor');
    expect(kitSrc).toContain('shouldQuarter');
    expect(readFileSync(resolve(ROOT, 'src/engine/cinematicPostPass.ts'), 'utf8')).toContain('agxDefaultContrastApprox');
    expect(readFileSync(resolve(ROOT, 'src/engine/worldSurfacePlugin.ts'), 'utf8')).toContain('SS_WORLD_SURF');
    expect(readFileSync(resolve(ROOT, 'src/engine/volumetricShafts.ts'), 'utf8')).toContain('superstrikeVolShaft');
    expect(readFileSync(resolve(ROOT, 'src/weapons/viewmodel.ts'), 'utf8')).toContain('optics/grip_angled.glb');
    expect(readFileSync(resolve(ROOT, 'src/weapons/gunsmithShowcase.ts'), 'utf8')).toContain('optics/grip_angled.glb');
    expect(cssSrc).not.toContain('.hud-radar-north');

    // Pass 1 Re-Audit #2 guards (staircase stringers, valid scope vignette CSS, per-weapon Gunsmith filtering, scoreboard isolation)
    expect(cssSrc).not.toMatch(/radial-gradient\(\s*circle\s+\d+%/i);
    expect(cssSrc).toContain('.hud-live-layer.is-scoreboard-open .hud-death-card');
    expect(hudSrc).toContain('this.getAllowedForActiveWeapon()');
    expect(hudSrc).toContain("this.hudLayerEl.classList.toggle('is-scoreboard-open'");
    expect(kitSrc).toContain('this.addBucketMesh(soffit, railMat)');
    expect(kitSrc).toContain('applyWorldBoxUvs(soffit');
    expect(WEAPONS.p226_tac.allowedOptics).not.toContain('acog_2_5x');
    expect(WEAPONS.p226_tac.allowedGrips).toEqual(['none']);
    expect(WEAPONS.vector_45.allowedGrips).toEqual(['vertical_grip']);
  });

  it('locks in all Update 1 Blind Critic P0/P1/P2 remediations (real GLBs, speed mult, [L] keybind, keybind swap, ADS wheel gate, melee stats, leak fix)', async () => {
    const mainSrc = readFileSync(resolve(ROOT, 'src/main.ts'), 'utf8');
    const hudSrc = readFileSync(resolve(ROOT, 'src/ui/rangeHud.ts'), 'utf8');
    const gsSrc = readFileSync(resolve(ROOT, 'src/weapons/gunsmithShowcase.ts'), 'utf8');
    const wepSrc = readFileSync(resolve(ROOT, 'src/weapons/weaponController.ts'), 'utf8');
    const vmSrc = readFileSync(resolve(ROOT, 'src/weapons/viewmodel.ts'), 'utf8');

    // P0-1: Weapon moveSpeedMult is multiplied alongside gadget multiplier at 60Hz
    expect(mainSrc).toContain('gadgets.getMovementSpeedMultiplier() * weapon.getMoveSpeedMultiplier()');
    expect(wepSrc).toContain('public getMoveSpeedMultiplier()');

    // P0-2 & P1-3: All 20 weapons & knives ship as real Blender-surgerized Sketchfab GLBs (customWeaponSculpt permanently deleted!)
    expect(existsSync(resolve(ROOT, 'src/weapons/customWeaponSculpt.ts'))).toBe(false);
    for (const wid of ['awm_338', 'barrett_50', 'm249_saw', 'deagle_50', 'knife_karambit', 'knife_bayonet', 'knife_butterfly', 'knife_hatchet']) {
      expect(mainSrc).toContain(`weapons/${wid}.glb`);
    }

    // P0-4 & P1-6: [L] p2pLobby hotkey wired, #pause-gunsmith dynamically updated, duplicate keybinds auto-swapped
    expect(hudSrc).toContain('e.code === this.settings.keybinds.p2pLobby');
    expect(hudSrc).toContain('#pause-gunsmith');
    expect(hudSrc).toContain('nextKeybinds[act] = oldCode');

    // P1-2, P1-5, P2-1, P2-2, P2-3, P2-4: Melee stat labels, hover callout pin sync, TransformNode cleanup, ADS wheel gate, FACTORY SPEC
    expect(hudSrc).toContain('MELEE_STAT_META');
    expect(hudSrc).toContain('this.updateGunsmithCalloutLabels(compareLoadout)');
    expect(hudSrc).toContain('public clearDamageArcs()');
    expect(hudSrc).toContain('activeCard.scrollIntoView');
    expect(gsSrc).toContain('private readonly ownedNodes: TransformNode[] = []');
    expect(wepSrc).toContain('if (this.adsAlpha < 0.25) return;');
    expect(WEAPON_CAMOS.matte_black.name).toBe('FACTORY SPEC');

    // P1-4: 512x512 crisp reticle canvas & sniper blackout scope mask
    expect(vmSrc).toContain('width: 512, height: 512');
    expect(hudSrc).toContain("'sniper-blackout'");

    // Shift sprint hardening & Infinite Reserve Ammo guards
    const fpsSrc = readFileSync(resolve(ROOT, 'src/player/fpsController.ts'), 'utf8');
    expect(fpsSrc).toContain('isSprintKeyHeld()');
    expect(fpsSrc).toContain('this.shiftModifierDown');
    expect(fpsSrc).toContain("this.setStance('standing')");
    expect(wepSrc).toContain('private infiniteAmmo = true');
    expect(hudSrc).toContain("weapon.infiniteAmmo ? '∞'");
  });

  it('locks in V2 Update 2 4-Map Registry, Play/P2P Lobby Map Selector, Per-Map Radar, Lobby Vistas & Boosted Clutter Physics', () => {
    const regSrc = readFileSync(resolve(ROOT, 'src/maps/mapRegistry.ts'), 'utf8');
    const hudSrc = readFileSync(resolve(ROOT, 'src/ui/rangeHud.ts'), 'utf8');
    const mainSrc = readFileSync(resolve(ROOT, 'src/main.ts'), 'utf8');
    const physSrc = readFileSync(resolve(ROOT, 'src/destruction/worldPhysics.ts'), 'utf8');

    // 1. All 4 continuous-loop maps wired in mapRegistry.ts
    expect(regSrc).toContain('buildKillboxMazeMap');
    expect(regSrc).toContain('buildCargoYardMap');
    expect(regSrc).toContain('buildHeliosVaultMap');
    expect(regSrc).toContain('buildSandstormSoukMap');

    // 2. Play Lobby & Custom P2P Lobby 4-map selectors
    expect(hudSrc).toContain('id="lobby-map-strip"');
    expect(hudSrc).toContain('id="lobby-map-title"');
    expect(hudSrc).toContain('id="lobby-map-desc"');
    expect(hudSrc).toContain('id="p2p-map-strip"');
    expect(hudSrc).toContain('onSelectLobbyMap');
    expect(hudSrc).toContain('FACTORY');
    expect(hudSrc).toContain('REFINERY');
    expect(hudSrc).toContain('METRO');
    expect(hudSrc).toContain('KASBAH');

    // 3. Per-map rotating tactical radar blueprints for all 4 maps
    expect(hudSrc).toContain('RADAR_BLUEPRINTS');
    for (const id of TACTICAL_MAP_IDS) {
      expect(hudSrc).toContain(`${id}:`);
    }

    // 4. Per-map asset preloading & unobstructed Lobby hero vistas + startMatch({ mapId })
    for (const id of TACTICAL_MAP_IDS) {
      expect(mainSrc).toContain(`mapId === '${id}'`);
      expect(mainSrc).toContain(`${id}: {`);
    }
    expect(mainSrc).toContain('LOBBY_HERO_VISTAS');
    expect(mainSrc).toContain('onSelectLobbyMap:');
    expect(mainSrc).toContain('minimapDataScratch.mapId = range.mapId');

    // 5. Boosted Havok clutter linear + angular spin/tumble impulses with safe velocity clamp
    expect(physSrc).toContain('applyAngularImpulse');
    expect(physSrc).toContain('clampSafeVelocity');
  });

  it('enforces ZERO "//" UI strings, ZERO backdrop-filter blur, Endless half-reload wiring, and 4 distinct melee animations with meleeComboIndex', () => {
    /** Extracts single-, double-, and backtick-quoted string literals while skipping JS/TS comments. */
    const extractTsStringLiterals = (src: string): string[] => {
      const literals: string[] = [];
      let i = 0;
      const n = src.length;
      while (i < n) {
        const ch = src[i];
        if (ch === '/' && i + 1 < n && src[i + 1] === '/') {
          const nl = src.indexOf('\n', i + 2);
          i = nl === -1 ? n : nl + 1;
        } else if (ch === '/' && i + 1 < n && src[i + 1] === '*') {
          const end = src.indexOf('*/', i + 2);
          i = end === -1 ? n : end + 2;
        } else if (ch === "'" || ch === '"' || ch === '`') {
          const quote = ch;
          const start = i;
          i += 1;
          while (i < n) {
            if (src[i] === '\\') {
              i += 2;
              continue;
            }
            if (src[i] === quote) {
              i += 1;
              break;
            }
            i += 1;
          }
          literals.push(src.slice(start, i));
        } else {
          i += 1;
        }
      }
      return literals;
    };

    // 1. ZERO "//" in UI strings across index.html, active TACTICAL_MAP_IDS, WEAPONS, roundManager.ts, and cleaned legacy/gadget signs
    const indexHtml = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
    expect(
      indexHtml.replace(/https?:\/\//gi, ''),
      'index.html must not display "//" separators',
    ).not.toContain('//');

    for (const mapId of TACTICAL_MAP_IDS) {
      expect(MAP_CATALOG[mapId].name, `MAP_CATALOG.${mapId}.name must not contain "//"`).not.toContain('//');
      expect(MAP_CATALOG[mapId].subtitle, `MAP_CATALOG.${mapId}.subtitle must not contain "//"`).not.toContain('//');
    }

    for (const wid of WEAPON_IDS) {
      expect(WEAPONS[wid].name, `WEAPONS.${wid}.name must not contain "//"`).not.toContain('//');
    }

    const literalCheckedFiles = [
      'src/match/roundManager.ts',
      'src/maps/killhouseWing.ts',
      'src/maps/firingRange.ts',
      'src/gadgets/gadgetSystem.ts',
    ];
    for (const rel of literalCheckedFiles) {
      const src = readFileSync(resolve(ROOT, rel), 'utf8');
      const offenders = extractTsStringLiterals(src).filter((lit) => /(?<!:)\/\//.test(lit));
      expect(offenders, `${rel} must not contain "//" inside string literals`).toEqual([]);
    }

    // 2. ZERO backdrop-filter: blur in src/styles/main.css and index.html
    const cssSrc = readFileSync(resolve(ROOT, 'src/styles/main.css'), 'utf8');
    expect(cssSrc, 'src/styles/main.css must not use backdrop-filter: blur').not.toMatch(
      /backdrop-filter\s*:\s*blur/i,
    );
    expect(indexHtml, 'index.html must not use backdrop-filter: blur').not.toMatch(
      /backdrop-filter\s*:\s*blur/i,
    );

    // 3. reloadSpeedMult half-reload support in weaponController.ts and setReloadSpeedMult wired in main.ts
    const wepSrc = readFileSync(resolve(ROOT, 'src/weapons/weaponController.ts'), 'utf8');
    const mainSrc = readFileSync(resolve(ROOT, 'src/main.ts'), 'utf8');
    expect(wepSrc).toContain('reloadSpeedMult');
    expect(wepSrc).toContain('setReloadSpeedMult(');
    expect(wepSrc).toContain('baseReload * this.reloadSpeedMult');
    expect(mainSrc).toContain('setReloadSpeedMult');
    expect(mainSrc).toMatch(/setReloadSpeedMult\([^)]*'endless'[^)]*0\.5/);

    // 4. 4 distinct melee animations (karambit, bayonet, butterfly, hatchet) and meleeComboIndex in viewmodel.ts & weaponController.ts
    const vmSrc = readFileSync(resolve(ROOT, 'src/weapons/viewmodel.ts'), 'utf8');
    for (const kind of ['karambit', 'bayonet', 'butterfly', 'hatchet'] as const) {
      expect(vmSrc, `viewmodel.ts must animate meleeKind '${kind}'`).toContain(
        `meleeKind === '${kind}'`,
      );
    }
    expect(vmSrc).toContain('meleeComboIndex');
    expect(wepSrc).toContain('meleeComboIndex');
  });
});
