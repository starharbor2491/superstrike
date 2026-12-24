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
