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

---

## 2026-12-20 — Milestone 2 Certified (`m2-destruction` — Destruction, Multi-Hit Wallbangs & Rich Havok World Physics)

### Systems Shipped
- **Material Ballistics & Greedy Cellular Meshing (`src/destruction/materials.ts`, `src/destruction/extrudedGeometry.ts`, `tests/destruction.unit.test.ts`):** Penetration attenuation table (`glass 0.95x`, `drywall_sheet 0.85x`, `wood_barricade 0.78x`, `wood_stud 0.55x`, `furniture/thin_metal 0.65x`, `concrete/brick/reinforced_steel/ballistic_shield 0.0x`), greedy 2D rectangle merger, and zero-allocation watertight 6-face extruded geometry builder using Babylon.js right-handed CW triangle winding.
- **Multi-Layer Siege Soft Walls & Hard Reinforcements (`src/destruction/softWall.ts`):** `24×30` extruded double-skin drywall over 18 destructible vertical wood stud segments (`6 × 3`) with dynamic `10×12` Havok `PhysicsShapeContainer` compound colliders, exact sliding operator-capsule walkability checks, real see-through/shoot-through bullet holes, melee jagged murder holes preserving exposed studs, floor-reaching explosive rotation holes, corrugated steel Hard Reinforcements immune to small arms/melee/soft breaches, and dynamic anchor-bracket pruning on Hard Breacher Thermite cuts.
- **Vertical Play, Hatches & Door Barricades (`src/destruction/verticalFloor.ts`, `src/destruction/barricade.ts`):** `16×14` destructible 2F wood floorboards & ceiling plaster over permanent walkable steel joists; destructible/reinforceable `CeilingHatch` dropping players cleanly to 1F via airborne gravity integration in `FpsController`; `6×3` yellow-X `DoorBarricade` with plank-by-plank bullet breaks, 1-hit melee peek gap, 2-hit vaultable opening (`[SPACE] VAULT`), and 3-hit/blast collapse.
- **Rich Secondary Havok World Physics (`src/destruction/worldPhysics.ts`, `src/destruction/debrisPool.ts`, `src/destruction/ragdoll.ts`, `src/destruction/explosives.ts`):**
  - Procedural reflective `ShatterableGlassPane`, dynamic Havok `office_chair`/`monitor`/`crate` props & rupturable CO2 `extinguisher` venting soft-feathered volumetric billboard vapor clouds clamped below ceiling height, and `ShootableLightFixture` (HDR emissive diffuser + radial glow halo) wired directly to `TacticalLightingRig.disableLightById()`.
  - 4-channel Thin-Instance debris pool (`drywall`, `wood`, `glass`, `spark`, 640 pooled fragments in 4 draw calls) + pre-allocated blast flashes & billboard CO2 smoke plumes.
  - Zero-GC pooled 9-body, 8-`BallAndSocketConstraint` Havok `HumanoidRagdoll` rigs (teleported & woken via `HavokPlugin.setPhysicsBodyTransformation` + `PhysicsActivationControl`).
  - Pooled Havok `ExplosivesSystem`: cookable Frag (`G`), Impact (`4`), Remote Soft Breach (`5`), and Hard Breacher Thermite Cutter (`6`) with vertical floor-separation occlusion guards and `WeaponController.clearBulletImpactsInSphere()` decal purging.
- **2-Story CQB Killhouse Wing & Active FrameGraph Clustered Lighting (`src/maps/killhouseWing.ts`, `src/engine/frameGraph.ts`, `src/engine/lighting.ts`, `src/weapons/weaponController.ts`):**
  - Added 2-story CQB Killhouse East-North Wing (barricaded entry, soft/reinforced divider, Room B breach bay, sun-isolated Darkroom Office, 2F access ramp, vertical play slab & hatch, 12 total clustered lights).
  - **Key Engine Fix:** Enabled `{ enableClusteredLights: true }` on `FrameGraphObjectRendererTask('renderWorld')` (which defaults to `false` in Babylon.js 9.40) and calibrated `16×9×16` cluster tiles + per-room light ranges, unlocking true multi-room CQB clustered point lighting across the entire engine.
  - Added multi-hit penetrating raycasts (`scene.multiPickWithRay` with per-mesh dedup), 7-ray tactical melee sweep (`KeyV`), multi-pellet destruction batching (`beginBatch`/`flushBatch`), and Fiedler fixed-step budget protection (`6.5ms` cap).

### Blind Critic #2 Iterative Audit Trail (Pass 1 → Pass 2)
- **Pass 1 (`FAIL` — 2 P0, 2 P1):** Caught (1) P0 coplanar z-fighting on Killhouse entry doorway jambs (`01`, `02`), (2) P0 orphaned bullet-impact decal floating inside the Thermite opening (`06`), (3) P1 hard-edged plastic-sphere CO2 smoke plume (`09`), and (4) P1 weak lit-vs-darkroom office contrast & clipped overhead lamp (`08`, `09`).
  - **Root-Cause Fixes:** Recessed West concrete doorway around steel casing + 1cm barricade clearance; added Thin-Instance impact position tracking & `clearBulletImpactsInSphere` on every blast/breach/melee; replaced CO2 spheres with 9 soft-feathered procedural multi-lobe volumetric billboard cloud sprites; enabled `{ enableClusteredLights: true }` in `FrameGraphObjectRendererTask`, isolated Darkroom Office meshes/props from outdoor `sunLight`, upgraded `ShootableLightFixture` with HDR emissive + radial halo, added architectural glass reflections/mullions, and matched `08`/`09` camera framing + deterministic `isMeleeing` settle waits.
- **Pass 2 (`VERDICT: PASS` — 0 P0, 0 P1):**
  - `vitest`: 13/13 unit tests PASS (`destruction.unit.test.ts` + `ballistics.unit.test.ts`) | `tsc --noEmit && vite build`: PASS (`1.94s`) | `verify:dist`: PASS (`7 files, 7.03 MB total`) | `playwright`: PASS (`m1-gunplay.spec.ts` + `m2-destruction.spec.ts`).
  - Telemetry: `rightHanded: true`, `frameGraphActive: true`, `clusteredLightsCount: 12`, `effectiveDpr: 1`, `drawCalls: 195` (`<= 220`), `cpuSimAvgMs: 1.514ms` (`< 8.0ms`), `cpuSimP99Ms: 8.2ms` (`< 12.0ms`, `cpuSimMaxMs: 11.1ms`), `gcSpikeCountOver16ms: 0`, `nanTransformCount: 0`, `0` console/page/shader errors, 720p HUD non-overlap PASS (`overlapsLeft: false, overlapsRight: false`).
  - All 9 screenshots (`01` through `09`) individually audited `PASS` by Blind Critic #2 Pass 2.
- **Git Tag:** `m2-destruction`

---

## 2026-12-20 — Milestone 3 Certified (`m3-assets` — Sketchfab Asset Surgery, AnimatorAvatar Retargeting & PBR Lighting)

### Systems & Pipeline Shipped
- **Automated Sketchfab Asset Surgery Pipeline (`scripts/assets/`):**
  - `catalog.json`, `search_sketchfab.mjs`, `download_sketchfab.mjs`, `blender_weapon_surgery.py`, `blender_operator_rig.py`, `blender_prop_surgery.py`, `optimize_glb.mjs`, `update_credits.mjs`.
  - Sourced **22 verified CC-BY Sketchfab assets** (12 firearms, 2 rigged 3P operators `op_attacker_base` / `op_defender_base`, 1 1P tactical gloves/sleeves `fp_gloves`, 7 tactical props with intact + fractured variants & 3 LOD tiers + convex Havok hulls) + authored 1 in-house 7-clip tactical animation library (`tactical_anims.glb`) -> **29 compressed Meshopt + WebP self-hosted GLBs** (`60.01 MB -> 4.71 MB total`, zero external runtime URLs, complete attribution in `CREDITS.md`).
- **Weapon Surgery & 1P Viewmodel (`src/weapons/viewmodel.ts`, `scripts/assets/blender_weapon_surgery.py`):**
  - All 12 firearms aligned to right-handed `-Z` forward with top rail `Z = 0.036m`, 8 named child sockets (`bolt_carrier`, `charging_handle`, `magazine`, `trigger`, `muzzle_socket`, `ejection_port`, `optic_rail_socket`, `underbarrel_socket`), calibrated L/R hand grip sockets, matte parkerized micro-grain PBR calibration, watertight chamfered EOTech Holo 1x hood, monolithic Trijicon TA51 ACOG 2.5x riser, and seamless 10-ring lofted 1P gloved sleeves (`fp_gloves.glb`) rendered in a depth-cleared Frame Graph pass.
- **Babylon.js 9 `AnimatorAvatar` Retargeting & Armed 3P Operators (`src/operators/operatorRig.ts`, `scripts/assets/blender_operator_rig.py`):**
  - Standardized 66-bone canonical humanoid rigs (1.80m metric scale, 4-bone normalized skin weights) retargeting 7 tactical clips (`idle`, `walk`, `sprint`, `crouch`, `prone`, `lean_left`, `ads`) with curled gripping fingers and real mounted 3P edited firearms (`m4_cqb.glb` / `ak_tac.glb`).
- **Edited Props, Fractured Swaps, Contact AO & Procedural IBL (`src/engine/assetLoader.ts`, `src/engine/environmentIbl.ts`, `src/engine/contactShadow.ts`, `src/destruction/propAssetHelper.ts`, `src/destruction/ragdoll.ts`):**
  - All 7 edited prop types (`extinguisher`, `office_chair`, `monitor`, `crate`, `jersey_barrier`, `cctv`, `ceiling_light`) load 3 LOD tiers (`LOD0/LOD1/LOD2`), convex Havok colliders, grounded Contact-AO quads, and instant fractured GLB mesh swaps on destruction (plus per-team matte sculpted tactical Havok ragdolls).
  - Added procedural CQB environment IBL (`procedural_tactical_cqb_ibl`), shader pre-warming at load, and verified Mac M4/M5 Retina DPR clamping (`<= 1.25x`), Render Scale slider (`0.5x–1.5x`), and Dynamic Resolution toggle.

### Blind Critic #3 Iterative Audit Trail (Pass 1 → Pass 8)
- **Passes 1–4 (`FAIL`):** Resolved raw Sketchfab junk geometry (laser beams, floating spheres, static iron sights blocking optics), inverted 1P glove wrist-loft geometry, floating Vector .45 / SMG-11 optics, unlit Red Dot 1x glow, clipped ceiling-light halo box, darkroom office chair ghosting / crate-extinguisher overlap, and upward CCTV droop.
- **Pass 5 (`FAIL` — 2 P0, 4 P1):** Resolved `sasg_auto` over-aggressive sight-trim amputation (`4,824 tris`, `0.84m`), `m4_cqb` floating handguard side-rail bars (octagonal solid RIS shroud + coaxial flash hider), `mp7_sd` integrated folding foregrip socket, `operatorRig.ts` line 389 finger-track stripping + 3P rifle scaling, and `scar_h` ACOG perspective clearance + coaxial compensator.
- **Pass 6 (`FAIL` — 1 P0, 2 P1):** Resolved `m4_cqb` ADS near-plane slicing (`minZ = 0.006`, unclipped eye relief), watertight overlapped Holographic 1x hood corner gussets, monolithic TA51 ACOG riser, CO2 canister tracking, and matte per-team sculpted tactical ragdolls.
- **Pass 7 (`FAIL` — 1 P0, 1 P1):** Rebuilt `m4_cqb` rear upper receiver via whole-face surgery (eliminating extracted open-dustcover slivers & vertex-pinch artifacts) with flush Mil-Spec flat-top rail, cylindrical buffer tube, flush T-latch charging handle, and linear `0.048` (~25% sRGB) matte parkerized charcoal calibration matching the entire 12-weapon armory.
- **Pass 8 (`VERDICT: PASS` — 0 P0, 0 P1, 25/25 Screenshots PASS):**
  - `npm run typecheck`: `EXIT=0` | `npm run build`: `EXIT=0` (`2.67s`) | `npm run verify:dist`: `EXIT=0` (`39 files, 13.24 MB`, max file `3.90 MiB`) | `npm run test:unit`: `13/13 PASS` | `tests/m3-assets.spec.ts`: `1 passed`.
  - Telemetry: `consoleErrors: 0`, `consoleWarnings: 0`, `pageErrors: 0`, `nanTransformCount: 0`, `rightHanded: true`, `frameGraphActive: true`, `havokActive: true`, `loadedGlbCount: 29`, `failedGlbCount: 0`, `externalRequestsCount: 0`, `iblActive: true`, `adsParallaxAudit.errorPx: 0.256`, `adsTurnRatioAudit: 0.4000 / 0.4000 (error 0)`, `drawCalls: 207 (<= 220)`, `cpuSimAvgMs: 0.892ms`, `cpuSimP99Ms: 6.0ms`, `cpuSimMaxMs: 8.9ms`, `gcSpikeCountOver16ms: 0`, `retina2xClamped: 1.25`, `clusteredLightsCount: 12`, `shadersPrewarmedAtLoad: true`.
- **Git Tag:** `m3-assets`

---

## 2026-12-21 — Milestone 4 Certified (`m4-operators-loop` — 12 Operators, Gadgets, Intel Feeds, Portal Audio, Killcam & 5v5 Bomb Loop)

### Systems Shipped
- **12 Distinct Operators (`src/operators/operatorRoster.ts`):** 6 Attackers (`VULCAN`, `HAMMER`, `STATIC`, `FLASHPOINT`, `PULSEWAVE`, `AEGIS`) and 6 Defenders (`CIPHER`, `VOLT`, `TRIPWIRE`, `ARGUS`, `WRAITH`, `STIMPACK`) with 1–3 Armor/Speed HP bands (`100/110/125 HP`), speed multipliers, 2 primary options each, secondary sidearms/machine pistols/utility shotguns, swappable Optic/Barrel/Grip attachments inside Operator Select, and 9 tactical secondary gadgets (`frag`, `flashbang`, `smoke`, `breach_charge`, `claymore`, `impact`, `nitro_cell`, `barbed_wire`, `deployable_shield`).
- **Tactical Gadget Counterplay Triangle (`src/gadgets/gadgetSystem.ts`, `src/destruction/explosives.ts`):**
  - Hard Breach (`VULCAN` Thermite Cutter) vs. Wall Electrification (`VOLT` textured CED-12V Shock Battery with crackling cyan arcs + Bandit Tricking mid-burn destruction) & RF Jamming (`CIPHER` Signal Jammer freezing drones/breach charges/bio-scanners without blocking friendly Defender C4) vs. EMP (`STATIC` 5.2m EMP pulse disabling electronics, micro-cams & room lights for 12s).
  - Full-body extendable `AEGIS` ballistic shield (collapsed hipfire/ADS left-flank clearance, extended frontal cover & combat lock, `[2]` back-stow, 3 strobe flash charges), `PULSEWAVE` 9m cardiac visor bio-scanner, `HAMMER` remote breach launcher, `FLASHPOINT` concussion launcher, `TRIPWIRE` wall-mounted directional entry-denial laser mines, `ARGUS` throwable bulletproof micro-cams, `WRAITH` silent step (`-85%` footsteps), `STIMPACK` +40 HP overheal stim pistol, and Havok-collidable `deployable_shield` + grounded `nitro_cell`.
- **Recon Drone, CCTV/Argus Intel & 3D Pings (`src/intel/droneAndCameras.ts`):** Twin-wheeled 0.22m Recon Drone threading 0.55m floor vents with true floor/ceiling raycasts (1F & 2F), LOS-gated Bomb Site A/B discovery, Prep Phase Attacker drone lock, blast-recovery handoff back to FPS, 3 physical destructible map CCTVs + throwable ARGUS micro-cams, single-line clickable camera tabs (`LIVE` / `EMP DISABLED` / `SIGNAL LOST`), and team-isolated red enemy scans + yellow waypoint pings.
- **Babylon.js 9 `AudioEngineV2` Portal-Based Spatial Audio (`src/audio/portalAudio.ts`, `tests/m4Systems.unit.test.ts`):** Convex room-portal Dijkstra solver driving WebAudio HRTF spatialization, low-pass occlusion (`2549 Hz` sealed detour `18.04m` -> `15238 Hz` open breach `4.22m`), and indoor CQB reverb with live updates on wall breaches, barricades, hatches, glass, and round resets.
- **15 Hz Ring-Buffered 1P ADS Killcam & Complete 5v5 Bomb Match Loop (`src/match/killcam.ts`, `src/match/roundManager.ts`, `src/ui/rangeHud.ts`):** Operator Select (with live timer & attachment swaps at 1080p/720p) -> 45s Prep Phase -> 3:00 Action Phase -> 7s Defuser Plant / 45s Post-Plant / 7s Disarm -> 15 Hz 1P ADS Killcam with exact killer weapon/optic sync & post-killcam `72°` intel FOV restore -> full between-round destruction/reinforcement/ammo/slot reset -> Halftime Side Swap -> Match Victory 5v5 K/D/A scoreboard with Pointer Lock release.

### Blind Critic #4 Iterative Audit Trail (Pass 1 → Pass 10)
- **Passes 1–8:** Systematically resolved Operator Select 720p fit & attachment wiring, Recon Drone LOS-gated site discovery & 2F surface landing, Prep Phase Attacker drone lock, VOLT Bandit Trick visuals, AEGIS collapsed/ADS flank clearance & combat lock, physical Site A CCTV prop & dead-cam scan blocking, per-slot `[1]`/`[2]` ammo persistence, directional laser-mine triggers, `deployable_shield` Havok collision & downward-aim clearance, explosive gadget/drone blast hooks & blast-origin portal audio, 1P ADS Killcam killer weapon sync, and Match Victory Pointer Lock release.
- **Pass 9 (`FAIL` — 0 P0, 3 P1):** Caught post-Killcam `intelCamera.fov` stuck at ~46° on Round 2+ drones/CCTVs, CIPHER RF jammer self-jamming friendly Defender Nitro Cells, and mid-air placement on missed `laser_mine`/`nitro_cell` raycasts. Fixed all 3 P1s plus trap killfeed attribution and dead-spectator drone movement lock.
- **Pass 10 (`VERDICT: PASS` — 0 P0, 0 P1, 16/16 Screenshots PASS):**
  - `tsc --noEmit`: `EXIT=0` | `npm run test:unit`: `17/17 PASS` | `npm run build`: `EXIT=0` (`2.71s`) | `npm run verify:dist`: `EXIT=0` (`39 files, 13.40 MB`) | `playwright test tests/m4-operators-loop.spec.ts`: `1 passed`.
  - Telemetry: `consoleErrors: 0`, `consoleWarnings: 0`, `pageErrors: 0`, `externalRequests: 0`, `rightHanded: true`, `frameGraphActive: true`, `clusteredLightsCount: 12`, `effectiveDpr: 1`, `drawCalls: 211 (<= 220)`, `cpuSimAvgMs: 1.762ms`, `cpuSimP99Ms: 7.3ms`, `cpuSimMaxMs: 9.2ms`, `gcSpikeCountOver16ms: 0`, `nanTransformCount: 0`, `round2ResetCheck.intelCameraFovRad: 1.2566`, `openAirC4Y: 0.06`.
- **Git Tag:** `m4-operators-loop`
