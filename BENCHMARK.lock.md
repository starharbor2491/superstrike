# SUPERSTRIKE — BENCHMARK.lock.md (IMMUTABLE RELEASE GATES)

> **LOCK NOTICE:** Written in Milestone 0. Criteria in this file are immutable and serve as the objective pass/fail specification for Playwright automation and every context-isolated Blind Critic review.

---

## GATE 1 — ZERO RUNTIME & GRAPHICS ERRORS
- **Console Errors:** `0` uncaught exceptions (`pageerror`), `0` `console.error` entries during boot, menu navigation, map load, gunfights, breaches, drone/camera switching, killcam, and round resets.
- **Console Warnings:** `0` WebGPU/WebGL validation errors, shader compilation warnings, or Havok NaN transform warnings.
- **Coordinate Integrity:** `scene.useRightHandedSystem === true` verified on every active scene; `0` `NaN` or `Infinity` mesh/camera/physics transforms across all frames.

## GATE 2 — MAC M4/M5 PERFORMANCE & FRAME PACING
- **Target Frame Rate:** Sustained **>= 60 FPS** with **1% low >= 50 FPS** at `1920x1080` layout viewport during active gunfights, particle bursts, and soft-wall breaches on target Mac M4/M5 hardware (and in headless benchmark verification, CPU frame simulation cost `< 8.0 ms` avg, `< 12.0 ms` p99, zero GC spikes > 16ms).
- **Retina / HiDPI Clamping:** Default hardware scaling clamps effective DPR to `<= 1.25x` (`adaptToDeviceRatio: false`) with working in-game Render Scale slider (`0.5x–1.5x`) and Dynamic Resolution toggle.
- **Draw-Call & Allocation Discipline:** Active draw calls `<= 220` per frame in CQB rooms; Thin Instances active for shell casings and debris; `ClusteredLightContainer` active for interior lights; shader pre-warming executed before round start.

## GATE 3 — GITHUB PAGES STATIC BUNDLE INTEGRITY
- `npm run typecheck` exits `0` with zero TypeScript errors.
- `npm run build` exits `0` with `base: './'` relative asset paths working from both root and subpath (`/superstrike/`).
- Total `dist/` size strictly `< 500 MB`.
- Every individual file inside `dist/` strictly `< 50 MB`.
- Zero external runtime hotlinks to Sketchfab CDN or remote model URLs (100% self-hosted in `public/assets/`).
- `CREDITS.md` lists title, author, source URL, and CC0/CC-BY license for every Sketchfab asset shipped.

## GATE 4 — GUNPLAY, BALLISTICS & DESTRUCTION VERIFICATION
- **Fire-Rate Frame Independence:** 10s full-auto simulation at 30, 60, and 144 FPS produces shot counts within `±1` round of `(rpm / 60) * 10`.
- **ADS & Sensitivity Integrity:** ADS transition completes smoothly with illuminated reticle centered (`< 1px` parallax error on target hit), zero viewmodel wall clipping when pressed against walls, and mouse turn ratio matches `tan(adsVFov/2) / tan(hipVFov/2)`.
- **1-Shot Headshot & TTK:** Headshot on any rifle/SMG/DMR/pistol deals lethal damage on 100/110/125 HP operators; body TTK falls inside `0.14s–0.32s` near range.
- **Real Wall Destruction & Wallbangs:**
  - Gunfire on soft walls removes actual drywall cells (real see-through/shoot-through hole, NOT flat decals) and passes attenuated wallbang damage to targets behind the wall.
  - Melee punches jagged peek holes; shotguns/impacts/breach charges shatter structural wooden studs, rebuild Havok collision so players/bots walk straight through, open acoustic portals, and update Recast NavMesh obstacles.
  - Hard reinforcements block soft breachers/bullets and are breached ONLY by Hard Breacher thermite cutters (disrupted when electrified/jammed).
  - Barricades break plank-by-plank; glass shatters into physics shards; interior lights can be shot out; grenades bounce/detonate with blast impulses; eliminated operators ragdoll with Havok constraints.

## GATE 5 — FULL CONTENT & MULTI-ROUND SOAK STABILITY
- **12 Distinct Operators** (6 Attackers, 6 Defenders) playable with functioning signature gadgets, primary/secondary weapons, swappable attachments, and secondary gadgets.
- **3 Complete Multi-Story CQB Maps** (*Suburban Compound*, *Embassy Vault*, *Mountain Chalet*) each with 2 bomb site pairs, safe exterior spawns, rappel facades, drone vents, vertical floors/hatches, destructible walls, CCTV cameras, and named compass callouts.
- **3 Game Modes:** 5v5 Bomb, Team Deathmatch, Training Grounds.
- **Automated Playwright Soak Test:** Completes a full multi-round 5v5 bot match (Operator Select → Prep Phase with drones/reinforcements → Action Phase with breaches/gunfights → Plant/Defuse or Elimination → Killcam → Side Swap → Match Victory) with:
  - `0` softlocks, `0` stuck AI agents (progress check), `0` NaN transforms, `0` uncaught errors, and stable JS heap memory (no unbounded leak across rounds).
- **WebRTC P2P Lobby Verification:** Shareable room code lobby initializes cleanly, host/client sync state & lag-compensated hit rewind passes automated two-context verification.

## GATE 6 — BLIND CRITIC VISUAL & PLAYABILITY AUDIT
Every milestone Blind Critic inspects screenshots, telemetry, and live Playwright interaction against these hard rejection triggers (**P0 = automatic fail**):
- **P0 — Unedited/Broken Assets:** Floating props, inverted normals, z-fighting, raw unedited Sketchfab models lacking working weapon sub-nodes/optics, or missing textures/magenta fallbacks.
- **P0 — Lighting / Readability Failure:** Pitch-black unlit rooms, blown-out bloom washing out sightlines, unreadable crosshairs/reticles, or viewmodel clipping into walls.
- **P0 — Broken Core Loop / UI Overlap:** Overlapping HUD elements, cut-off buttons at 1920x1080 or 1280x720, non-functional controls, or stuck match states.
- **P1 — Polish / Gameplay Defects:** Jarring animation pops, sluggish/broken lean or ADS transitions, muted/missing spatial audio cues, or poor visual contrast between soft walls, reinforced walls, barricades, and operators.

**Release Rule:** A milestone is certified complete ONLY when the context-isolated Blind Critic reports `0 P0` and `0 P1` defects and all automated Playwright checks pass.
