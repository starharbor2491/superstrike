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
