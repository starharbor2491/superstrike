# SUPERSTRIKE — STUDIO LEDGER (APPEND-ONLY)

## 2026-12-20 — Milestone 0 Start (Pre-Production, Skills & Harness)

### Environment & Toolchain Audit
- **Repository:** `starharbor2491/superstrike` (initial commit `d6f6bcd`)
- **Host Toolchain:** Node `v22.23.5`, npm `12.2.2`, Python `3.12.16`, Google Chrome (`/usr/bin/google-chrome`), Playwright (`1.66.1`), Blender CLI (`4.0.2`, installed via apt).
- **Antigravity Skills Imported:** Installed 31 curated game-dev, FPS, 3D, physics, AI, audio, Blender asset-surgery, glTF audit, and Playwright skills from `sickn33/agentic-awesome-skills` into `.agents/skills/`. Also audited `starharbor2491/starharbor2491-skills` coding conventions.
- **Locked Web Research Findings (2026-12-20):**
  - `@babylonjs/core@9.40.0`, `@babylonjs/loaders@9.40.0`, `@babylonjs/materials@9.40.0`, `@babylonjs/addons@9.40.0`
  - `@babylonjs/havok@1.3.14` (requires Vite `optimizeDeps.exclude: ['@babylonjs/havok']` and WASM static asset copy/locateFile for reliable GitHub Pages subpath loading)
  - `@recast-navigation/core@0.44.0` + `@recast-navigation/generators@0.44.0` with Babylon NavigationPlugin V2 (`CreateNavigationPluginAsync`)
  - `trystero@0.27.0` for serverless WebRTC P2P room-code lobbies
  - Babylon.js 9 `ClusteredLightContainer` (`dontAddToScene = true`, explicit ranges, `usePhysicalLightFalloff = false`), `FrameGraph` (`FrameGraphClearTextureTask`, `FrameGraphObjectRendererTask`, `FrameGraphCopyToBackbufferColorTask`), `AnimatorAvatar.retargetAnimationGroup`, `AudioEngineV2` (`CreateAudioEngineAsync`)
  - Safari 26+ WebGPU on Metal supported; fallback to WebGL2 mandatory when `requestAdapter()` returns null; Retina DPR explicitly clamped via `adaptToDeviceRatio = false` + `setHardwareScalingLevel`.
- **Sketchfab API Access Audit:**
  - Public search endpoint `https://api.sketchfab.com/v3/search` returns HTTP 200.
  - Authenticated endpoints `https://api.sketchfab.com/v3/me` and `/v3/models/{uid}/download` with `Authorization: Token ${SKETCHFAB_API_TOKEN}` currently return `HTTP 401 {"detail":"Invalid API token"}`.
  - Action: Flagged for token refresh prior to Milestone 3 Sketchfab asset downloads (M0–M2 do not require Sketchfab downloads).

### Governance Files Created
- `STUDIO_BIBLE.md`
- `BENCHMARK.lock.md` (locked)
- `STUDIO_LEDGER.md` (this file)

### Milestone 0 Verification & Tag (`m0-harness`)
- **Build & Bundle Audit:** `tsc --noEmit` (0 errors), `vite build` (1.83s, `dist/` = 6.69 MB, 7 files, `HavokPhysics.wasm` staged cleanly at `./wasm/HavokPhysics.wasm`).
- **Babylon.js 9 Fixes Discovered & Locked In:**
  - Explicitly call `RegisterJoinedPhysicsEngineComponent()` and `RegisterPhysicsV2PhysicsEngineComponent()` in `src/engine/physics.ts` so Vite 8/Rollup never tree-shakes `Scene.prototype.enablePhysics`.
  - Explicitly call `RegisterEnginesExtensionsEngineMultiRender()`, `RegisterEnginesExtensionsEngineRenderTargetTexture()`, and their WebGPU counterparts in `src/engine/renderer.ts` so Babylon.js 9 `FrameGraph` runs natively without fallback (`FG ON`).
  - Wired `FrameGraphShadowGeneratorTask` inside `src/engine/frameGraph.ts` for real PCF directional shadows under Frame Graph.
- **Playwright E2E (`tests/m0-harness.spec.ts`):** PASS (`1 passed`, 0 page errors, 0 console errors, `rightHanded=true`, `frameGraphActive=true`, `havokActive=true`, Havok crate settled on floor `y ≈ 0.5`, `DRAW 7`, `nanTransformCount=0`).
- **Git Tag:** `m0-harness`

---

## 2026-12-20 — Milestone 1 Certified (`m1-gunplay` — Core FPS Feel & Ballistics)

### Systems Shipped
- **Weapon Data & Pure Ballistics Math (`src/weapons/weaponData.ts`, `src/weapons/ballisticsMath.ts`, `tests/ballistics.unit.test.ts`):** Complete 12-weapon roster (`m4_cqb`, `ak_tac`, `scar_h`, `mp7_sd`, `vector_45`, `mp5_k`, `hk417_dmr`, `m870_breach`, `sasg_auto`, `p226_tac`, `smg11_sec`, `super_shorty`), 6 swappable 3D optics (`iron`, `red_dot`, `reflex`, `holo`, `scope_1_5x`, `acog_2_5x`), 5 barrel attachments, 3 grips. Frame-independent scheduled fire clock, 1-shot headshot multiplier across 100/110/125 HP armor bands, linear damage falloff, near-range body TTK (`0.1429s–0.2667s`), monitor-distance tangent ADS sensitivity scaling, circular disc hipfire CoF, and decaying recoil diamonds that never fight manual downward mouse pull.
- **Tactical FPS Controller (`src/player/fpsController.ts`, `src/player/inputSettings.ts`):** Havok `PhysicsCharacterController` with standing/crouch/prone capsules (`1.80m / 1.22m / 0.56m`), overhead clearance raycast, prone rear leg-clearance nudge, crouch-spam dampening, smooth Q/E shoulder-pivot leaning with wall-clearance sweep, Bezier vaulting over waist-high cover, and exterior wall rappelling with 180° inverted hang (`-0.58m` drop, bound cleanly to `C` so `R` reloads anytime) and breach-entry swing.
- **Depth-Cleared 1P Viewmodel, Shell Casings & Procedural Audio (`src/weapons/viewmodel.ts`, `src/weapons/weaponController.ts`, `src/weapons/shellCasings.ts`, `src/audio/weaponAudio.ts`):** All 8 surgical sockets (`bolt_carrier`, `charging_handle`, `magazine`, `trigger`, `muzzle_socket`, `ejection_port`, `optic_rail_socket`, `underbarrel_socket`), 36-segment flared Trijicon-style lathe scopes, low-profile 1x EOTech deck + narrow rail stem, zero-GC scratch ray/impact pools, 256-slot Thin Instance physical brass/shotgun shell casings (1 draw call), procedural WebAudio gunshots/reverb/clinks/reloads.
- **Tactical Firing Range & HUD (`src/maps/firingRange.ts`, `src/ui/rangeHud.ts`, `src/styles/main.css`):** Grounded CQB range with 5 multi-zone distance dummies (5m–40m) + 2F tower dummy, steel-mounted high-contrast `RECOIL CALIBRATION // 15M` paper board, vault jersey barrier, lean peek pillar, crouch/prone clearance tunnel, 2-story exterior rappel tower, 8 clustered interior lights, batched static trim/limb draw calls (`132` active draw calls), and 1080p/720p Loadout & Settings drawer.

### Blind Critic #1 Iterative Audit Trail (Pass 1 → Pass 5)
- **Pass 1 (`FAIL` — 2 P0, 4 P1):** Caught inverted rappel looking at brick wall above 2F window, floating calibration board, detached left forearm, misaligned rectangular ACOG duct, flat lighting, and missing recoil/RPM/TTK/warning telemetry. Fixed all geometry, rigging, 2F window framing, and telemetry exports.
- **Pass 2 (`FAIL` — 1 P0, 1 P1):** Caught `CreateDisc` UV vertical flip inverting ACOG 2.5x chevron/BDC across target head, plus chunky 12-sided ACOG bezel and barrel intrusion into lens. Fixed via `tex.update(false)` for disc reticles, 36-segment flared lathe housing, and raised optic risers + lowered barrel/handguard clearance.
- **Pass 3 (`FAIL` — 2 P0, 0 P1):** Self-review also caught and fixed a Babylon.js 9 `FrameGraph` resize bug (refactored to serialized atomic `buildFreshGraph()` swap). Critic caught coplanar z-fighting on crouch/prone tunnel lintels and ACOG screenshot aiming chest before off-camera headshot. Eliminated all coplanar overlaps across lintels/trims/jambs and captured `03-ads-acog-25m.png` directly on the 25M head prior to firing with full 3D + pixel parallax export.
- **Pass 4 (`FAIL` — 1 P0, 2 P1):** Caught `cpuSimP99Ms: 12.7ms` (> 12ms budget), missing `cpuSimMaxMs`/`gcSpikeCountOver16ms`, bulky Holo 1x base, and `[R]` rappel invert colliding with Reload. Root-caused the 12.7ms spike to `canvas.clientWidth/clientHeight` forcing Chromium DOM layout reflows inside `fixedUpdate()` — switched to `engine.getRenderWidth()/getRenderHeight()`, eliminated hot-loop Vector3/Matrix allocations, pre-warmed raycast caches, slimmed Holo base (~70% reduction), rebound rappel invert to `C` (`R` reloads anytime on rappel), and zeroed full-ADS micro-spread.
- **Pass 5 (`VERDICT: PASS` — 0 P0, 0 P1):**
  - `vitest`: 7/7 unit tests PASS | `tsc --noEmit && vite build`: PASS (`1.91s`) | `verify:dist`: PASS (`7 files, 6.93 MB total`) | `playwright`: PASS (`m1-gunplay.spec.ts`)
  - Telemetry: `rightHanded: true`, `frameGraphActive: true`, `clusteredLightsCount: 8`, `drawCalls: 132`, `cpuSimAvgMs: 0.835ms`, `cpuSimP99Ms: 6.3ms`, `cpuSimMaxMs: 6.9ms`, `gcSpikeCountOver16ms: 0`, `nanTransformCount: 0`, `0` console/page/shader errors.
  - Ballistics: Holo 15M headshot `0.000px` error, ACOG 25M headshot `0.594px` error (`0m` vertical), ADS sens ratio `0.4001`, 10-round recoil burst & `0°` recovery, Retina DPR=2 clamped to `1.25`, Dynamic Resolution reduced DPR to `0.70`, `drawer720Check.fits720p: true`.
- **Git Tag:** `m1-gunplay`
