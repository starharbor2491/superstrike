# SUPERSTRIKE V2 — Architectural Decision & Override Log (Append-Only)

Created: 2026-12-23 (V2 Studio Transformation under `lock-in-3`, `v2`, and `game-dev-audit`)

---

## 2026-12-23 — V2 Mandate & Legacy Spec Overrides

### Overridden Legacy v1 Instructions (Justified by Explicit User V2 Directive + `v2` §0)
1. **Game Modes Simplified to FFA & TDM Only:**
   - *Legacy v1 spec:* 5v5 Bomb (Prep Phase, Defuser Plant/Disarm, Halftime Side Swap), Training Grounds 1v8, Firing Range Sandbox, 12-operator selection walls, Drones & CCTV cameras.
   - *V2 Override:* User explicitly directed *"remove all gamemodes except for a ffa and tdm where the map is a continuous loop/maze that I run through and look for enemies."*
   - *New Architecture:* Two primary live modes (**Free-For-All** — 10 combatants, first to 25 kills, every entity hostile to every other entity; **Team Deathmatch** — 5v5 squad combat, first to 40 kills) plus optional **Custom P2P Lobby** strictly hosting FFA/TDM. Zero Prep Phase wait screens, zero mandatory Operator Select walls, instant respawn (`2.2s` or `[SPACE]` skip).
2. **Map Architecture Replaced by Continuous-Loop CQB Maze (*KILLBOX // SECTOR-09*):**
   - *Legacy v1 spec:* 3 multi-story Siege house/embassy/chalet maps with exterior spawn-peek approaches and dead-end rooms.
   - *V2 Override:* Built one high-density, deeply detailed, continuous-loop figure-8 + outer-ring + 2-story skylight atrium CQB maze arena with zero dead ends, 4 color-coded lighting wings (Cyan Lab, Amber Foundry, Crimson Security Core, Daylight Skylight Atrium), destructible soft-wall shortcuts, shatterable glass partitions, overhead trusses casting `2048px` PCF shadows, and 16 spread maze spawns for constant gunfights.
3. **Concurrent Multi-Action FPS Controller (Zero Artificial Lockouts):**
   - *Legacy v1 spec:* Sprinting cancelled leaning, blocked ADS, and imposed sprint-to-fire lockout; shooting suppressed sprinting; no ground jump or slide.
   - *V2 Override:* User explicitly directed *"let me do multiple things at a time (e.g. run, lean, and shoot)."* Replaced mutually exclusive action locks with orthogonal concurrent channels: omnidirectional sprint + Q/E leaning + instant firing (MW3-style canted Tac-Stance while sprinting+firing) + ADS + jump (`Space`) + tactical slide (`C`/`Ctrl` while sprinting) + reload-cancel on fire.
4. **Complete AAA FPS UI & Dedicated 3D Gunsmith Rewrite (Zero Left-Stripe Rectangles):**
   - *Legacy v1 spec:* 50+ CSS `border-left: 2px/3px/4px` dark-card rectangles across menus, HUD, banners, and scoreboard.
   - *V2 Override:* User explicitly banned left-line rectangle UI forever and requested real shipped FPS UI conventions + dedicated weapon customization. Rebuilt entire UI strictly from Call of Duty MWIII / Black Ops 6, Battlefield 2042, and CS2 conventions (full-bleed 3D lobby with bottom mode tiles, live orbitable 3D Gunsmith with attachment callout nodes, camos, reticle colors, and live comparison stat bars, plus borderless in-game HUD with gunfire radar, floating compass tape, drop-shadow killfeed, curved red damage arcs, crisp hitmarkers, and floating score popups). Enforced mechanically via `tests/v2AntiSlop.unit.test.ts`.
5. **Graphics Pipeline Upgraded from Flat LDR Boxes to HDR PBR + Post-Processing:**
   - *Legacy v1 deficit:* 256×256 flat canvas diffuse rectangles, zero normal/roughness/AO maps, bright flat `HemisphericLight` wash, 8-bit LDR FrameGraph with zero bloom, zero ACES tone mapping, zero FXAA.
   - *V2 Upgrade:* Babylon.js 9 `FrameGraph` upgraded to `HALF_FLOAT` HDR color target + `FrameGraphBloomTask` + `FrameGraphImageProcessingTask` (ACES Filmic tone mapping, exposure/contrast, vignette) + `FrameGraphFXAATask`, `2048px` PCF shadows on full architecture, dynamic muzzle-flash light, exponential atmospheric haze, skylight dust motes, and `pbrMaterialForge.ts` generating 512×512 multi-channel Albedo + Sobel Normal + MetallicRoughness + Crevice AO PBR textures.

### Preserved Hard Safety & Performance Invariants
- Global right-handed coordinates (`scene.useRightHandedSystem = true`).
- Zero runtime console errors/warnings/page errors and zero `NaN` transforms.
- Mac M4/M5 Retina DPR clamping (`<= 1.25x` default), Render Scale slider, Dynamic Resolution, draw-call batching (`<= 220`), Thin Instances for debris/casings/props, and zero-GC hot loops.
- Static GitHub Pages bundle (`base: './'`, `dist/` < 500 MB, max file < 50 MB, zero external CDN/Sketchfab hotlinks).

---

## 2026-12-24 — V2 Production Build & Initial 12-Shot Verification Complete

- **Quality Gates Passed:**
  - `npm run typecheck`: PASS (`0` errors)
  - `npm run test:unit`: PASS (`7/7` files, `55/55` tests including `tests/v2AntiSlop.unit.test.ts`)
  - `npm run build && npm run verify:dist`: PASS (`51` files, `20.65 MB` total, `<= 50 MB` per file)
  - `npx playwright test tests/v2-overhaul.spec.ts`: PASS (`1/1`, `0` console errors, `0` warnings, `0` page errors, `0` NaN transforms, `0` left-border accent cards across every screen)
- **Telemetry (`v2-telemetry.json`):**
  - `mapId`: `killbox_maze` (**KILLBOX // SECTOR-09**)
  - `drawCalls`: `101` (`<= 220` budget) | `cpuSimP99Ms`: `2.1 ms` | `dprClampedAt2x`: `1.25`
  - Concurrent Multi-Action Proof: `isSprinting: true`, `leanAlpha: 1`, `isFiring: true`, `shotsFiredConcurrent: 6`, `slideTriggered: true`, `jumpHeightM: 0.987`
  - Live 10-Player FFA Combat: `ffaBotsTotal: 9`, `ffaBotShots: 120`, `ffaBotElims: 7`
  - Full 12 visual captures audited before push: Lobby, 3D Gunsmith (default + Gold Titanium ACOG/Suppressor/Ice Cyan orbit + mid-match `[B]` Vector .45 Cobalt Hex), KILLBOX Atrium & Sector Corridors, Concurrent `RUN R` Crimson Carbon Tac-Stance, Live FFA Combat + Gunfire Radar, 2.5x ACOG Ice Cyan ADS, FFA TAB Scoreboard, 5v5 TDM Squad Combat, and Death / Instant `[SPACE]` Respawn Card.

---

## 2026-12-24 — Blind Critic Pass 1 Audit & Complete P0/P1 Remediation

- **Blind Critic Pass 1 (Visual Quality, Graphics & Shipped-FPS UX) Verdict on `4f5d8bf`:** `FAIL` (5 P0, 7 P1, 5 P2).
- **Every P0 & P1 Defect Resolved & Verified:**
  1. **P0-1 Settings Sensitivity & Render Scale:** Converted Hipfire Sensitivity slider to human multiplier (`0.25–4.00`, default `1.00` = `0.0022 rad/px`, clamped `[0.0005, 0.01]` rad/px), aligned FOV slider max to `105°`, expanded Render Scale slider to `0.5–1.5`, added opt-in `SHOW FPS / DRAW CALLS` toggle.
  2. **P0-2 Gunsmith Framing, Duplicate Vector Grip & Material Polish:** Pulled framing right & back so long suppressed rifles never clip `.gs-stats-panel`, suppressed duplicate vertical grip on `vector_45`/`mp7_sd`/shotguns, restored matte `SPEC-OPS BLACK` finish on M4 + sealed receiver trigger-well core, toned down Gold Titanium bloom, replaced blocky optic placeholders with sculpted EOTech EXPS3 / multi-stage ACOG scopes, added dark COD MWIII armory gun wall, added 4 live zero-GC 3D-projected clickable attachment callout pins (`OPTIC`, `MUZZLE`, `GRIP`, `FINISH`), compact non-truncating slot labels, tray header count + `<`/`>` arrows, and diff-checked `PREVIEWING` badge.
  3. **P0-3 KILLBOX Geometry, Textures & Props:** Fixed `corrugated_steel` isotropic weathering, scaled `diamond_plate` to fine 4cm treads, softened `formwork_concrete` tie holes, grounded all concrete floor roughness/normals, anchored every ceiling portal/soft-wall/glass header into full-height steel jamb columns, grounded all fire extinguishers onto steel plinths, and replaced NYPD barriers with SECTOR-09 industrial blast barriers.
  4. **P0-4 Color-Coded Lighting & Boot Override:** Fixed `main.ts` boot lighting override (passes `range.sunIntensity`/`hemiIntensity` cleanly), added 4 dedicated sector concrete wall palettes + matte painted floor lane bands + deeper saturated quadrant lighting.
  5. **P0-5 & P1-4 Rotating Architectural Tactical Radar:** Replaced static DOM `N` label with a canvas-rendered dynamic True-North (`N`) badge gliding cleanly around the square radar rim in 1:1 sync with the top compass, and rendered the full KILLBOX architectural floorplan (40×40m perimeter, color-coded quadrants, 5 shipping containers, walls/baffles, 2F catwalks/stairs).
  6. **P1-1, P1-3, P1-5, P1-6, P1-7 Polish:** Raised ACOG 2.5x / 1.5x `adsYOffset` clear of M4 front sight post + added magnified peripheral scope vignette + enlarged directional damage arc ring (`440px`); hid stale HP/ammo/crosshair while dead behind Death Card; enforced uniform `100` HP across both FFA & TDM; standardized 2-decimal K/D + `KIA` badges on Scoreboard; clamped matte roughness on 3P operator armor/helmets & 1P Cordura combat sleeves; fixed `[B]`/`[T]` keybind collision & filtered Keybinds tab to active V2 actions; elevated Lobby camera to an unobstructed SW Atrium overlook vista + sized playlist tiles cleanly.
- **Verification Results:** `tsc --noEmit` PASS, `vitest run` `7/7` files / `56/56` tests PASS, `vite build` + `verify:dist` `51` files / `20.66 MB` PASS, Playwright 13-shot `tests/v2-overhaul.spec.ts` PASS (`105` draw calls, `3.7 ms` CPU sim p99, `0` console errors/warnings/page errors, `0` NaN transforms, `0` left-border cards).

---

## 2026-12-24 — Blind Critic Pass 1 Re-Audit Remediation (4 P0 + 5 P1 + P2 Polish)

- **Blind Critic Pass 1 Re-Audit Verdict on `40e3e81`:** `FAIL` (4 P0, 5 P1, 4 P2).
- **Every P0, P1 & Key P2 Defect Resolved:**
  1. **P0-1 Mis-Parameterized Workbenches (`killboxMaze.ts`):** Fixed `kb_desk_alpha` (`-14.4, 0, -9.6, -12.4, 0.85, -8.8`) & `kb_desk_delta` (`12.4, 0, 8.8, 14.4, 0.85, 9.6`) explicit min/max bounds, eliminating the two 15.4m×10.0m / 11.4m×8.4m solid monolith slabs across ~250 m² of the Atrium.
  2. **P0-2 Catwalk-to-Container Clearance & Lobby Vista (`killboxMaze.ts`, `main.ts`):** Lowered `atrium_center_box` to `2.15m` (45cm structural clearance gap below `catwalk_center_span`), added underside I-beam steel girders + low-profile side curbs + open-bar structural steel railings, and placed the Lobby camera cleanly at `(3.4, 3.85, 4.7)` clear of the south railing.
  3. **P0-3 Framed Wall Z-Fighting & Sector Seam Pilasters (`killboxMaze.ts`):** Inset non-padded length axis by `0.022m`/`0.032m` on `_base`, `_cap`, and `_rail` (100% zero coplanar faces / zero Z-fighting) and added 4 structural bulkhead pilasters at mid-perimeter sector color seams.
  4. **P0-4 Gunsmith M4 Camo Lower Core & Sculpted Hardware (`gunsmithShowcase.ts`):** Applied active weapon camo to `gs_m4_lower_core` (eliminating the dark hole on Gold Titanium), darkened `polymerMat`/`attMat`, sculpted lathe-turned stepped ACOG 2.5x with glowing red fiber-optic collector, slim open-window EOTech EXPS3 Holo, 4 distinct muzzle devices (QD suppressor, 4-prong open flash hider, ported compensator, twin-baffle brake), ribbed vertical/angled foregrips, and side-rail PEQ module on native-foregrip SMGs/shotguns.
  5. **P1-1 through P1-5 & P2-4:** Replaced lumpy `brushed_metal_trim` with fine flat anisotropic brushed steel + matte architectural charcoal `wallClerestory`; folded down M4 front iron sight post vertices on unique mesh copy when optics are mounted so ACOG sits at authentic low TA51 height (`0.073`) with `48`-segment lathe bezel + deeper peripheral scope vignette; removed upward ragdoll launch impulse & played `Tactical_Downed` grounded collapse; added screen-space de-collision & compact distant diamonds for TDM friendly IFF tags; grounded all 6 fire extinguishers flush at `y = 0` and removed all 24 static white box dust motes; sized `.fps-modal-panel` snugly to content height with separated `.settings-fixed-footer` bar and deleted dead `.hud-radar-north` CSS.
- **Verification Results:** `tsc --noEmit` PASS | `vitest run` `7/7` files / `56/56` tests PASS | `vite build && verify:dist` `51` files / `20.67 MB` PASS | Playwright 13-shot `tests/v2-overhaul.spec.ts` PASS (`drawCalls: 105`, `cpuSimP99Ms: 3.2 ms`, `0` errors/warnings/NaN/left-border cards).

### Pass 1 Re-Audit #2 Remediation (Stairs/Catwalks, Scoreboard Isolation, Gunsmith Per-Weapon Rules, Quantized M4 Sight Fold & 3P Bot Rifles)
- **Trigger:** Context-isolated Blind Critic Pass 1 Re-Audit #2 audited deployed `940187a` (`VERDICT: FAIL` — 4 P0, 6 P1, 5 P2).
- **Root-Cause Fixes:**
  1. **Stairs & 2F Catwalk Architecture (P0-1, P1-5, P2-5 — `src/maps/mapBuilderKit.ts`, `src/maps/killboxMaze.ts`):** Switched staircase soffits & stringers to flush dark `railMat` (`0.16m`/`0.22m`) with `applyWorldBoxUvs` + anchored top handrail post (`tEnd=0.99`); wrapped all 5 2F catwalk decks in dark `steelDark` underside soffits & C-channel side fascias so only the top walking surface displays diamond-plate; added open-bar steel railings to every exposed 2F overlook, stairwell corner, and center span; framed wall LED rails inside dark steel channels; calmed `hazardTrim` glare; moved quadrant wall signs clear of doorway jambs; tucked Atrium crates & extinguishers flush against cover.
  2. **TAB Scoreboard Layer Isolation (P0-2 — `src/ui/rangeHud.ts`, `src/styles/main.css`):** Toggled `.is-scoreboard-open` on `#hud-live-layer` to hide `.hud-death-card`, `.hud-killfeed`, `.hud-compass-cluster`, `.hud-center-prompt`, `.hud-crosshair`, and `.hud-iff-layer` (`display: none !important`) whenever TAB Scoreboard is held — eliminating Death Card overlap and clipped killfeed even while KIA.
  3. **Per-Weapon Gunsmith Enforcement, Live 3D Hover Preview & Armory Framing (P0-3, P1-2, P1-6, P2-1/2/3 — `src/weapons/weaponData.ts`, `src/weapons/gunsmithShowcase.ts`, `src/ui/rangeHud.ts`, `src/main.ts`):** Filtered Gunsmith tray options by each weapon's `allowedOptics`/`allowedBarrels`/`allowedGrips`, disabled Underbarrel slot and hid grip callout pin on sidearms without a rail (`p226_tac`), locked `vector_45.allowedGrips` to `['vertical_grip']`, flipped left-facing muzzle callout pin offset (`[-48, -26]`), wired `onPreviewLoadout` so hovering any Gunsmith card updates the live 3D weapon showcase in real time, shifted Armory backdrop pillars clear of the weapon silhouette + added concentric M4 heavy barrel jacket + balanced Spec-Ops Black key light, used full finish names, made mid-match resume label context-accurate (`[ESC]` on Settings / `[B]` on Gunsmith), and added `← BACK TO LOBBY` buttons to Settings & Custom Lobby headers.
  4. **ACOG Peripheral Vignette, Quantized M4 Front Sight Fold, Sleek 1P ACOG & 1P Sleeves (P0-4, P1-2, P1-4 — `src/styles/main.css`, `src/weapons/weaponController.ts`, `src/weapons/viewmodel.ts`, `src/weapons/weaponData.ts`):** Fixed invalid CSS `radial-gradient(circle 26% ...)` -> spec-valid `radial-gradient(circle at 50% 50%, ...)`, exposed `opticMagnification` on `WeaponHudSnapshot` as single source of truth, removed redundant CSS opacity lag, replaced `updateVerticesData` with `setVerticesData('position', new Float32Array(...), false)` so M4 front-sight folding works on `KHR_mesh_quantization` `Int16` buffers (eliminating 100% of front-sight stub inside ACOG glass), cleared diagonal glass wash in `createReticleTexture`, sculpted sleek tapered 11cm 1P ACOG lathe & 4 distinct 1P muzzle devices, and bound Crye G3 MultiCam ripstop texture cleanly onto 1P combat sleeves.
  5. **3P Bot Combat Readiness, NVG Realism & Lobby Vista (P1-1, P1-3 — `src/operators/operatorRig.ts`, `src/ai/tacticalBotController.ts`, `src/ai/botManager.ts`, `src/main.ts`):** Replaced glowing peach defender goggles with matte gunmetal NVG lenses, locked spawned/stationary/respawned bots to rifle-ready `'ads'` combat stance, fixed 3P thin-instanced rifle material batching & texture brightness so every bot visibly holds a shouldered rifle, and shifted Lobby hero camera to unobstructed East Atrium vista `(4.05, 2.05, 5.2)`.
- **Verification:** `tsc --noEmit` PASS | `vitest run` `7/7` files / `56/56` tests PASS | `vite build && verify:dist` `51` files / `20.68 MB` PASS | Playwright `tests/v2-overhaul.spec.ts` PASS (`drawCalls: 108`, `cpuSimP99Ms: 3 ms`, `0` errors/warnings/NaN/left-border cards, ACOG vignette + P226 constraints + dead-state TAB isolation verified).
