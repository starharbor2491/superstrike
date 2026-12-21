# SUPERSTRIKE — STUDIO BIBLE (GDD & TECHNICAL ARCHITECTURE)

**Title:** SUPERSTRIKE  
**Genre:** 5v5 Tactical CQB First-Person Shooter  
**Deployment Target:** Static Web Application on GitHub Pages (`base: './'`, `dist/` < 500 MB, max single file < 50 MB)  
**Primary Hardware Baseline:** Apple Silicon Macs (Late 2024–2026), including fanless MacBook Air (M4 / M5) on Safari 26+ (WebGPU on Metal) and Chrome, locked >= 60 FPS with 1% lows >= 50 FPS at 1920x1080 effective layout.

---

## 1. LOCKED ENGINE & TOOLCHAIN STACK

| Layer | Package / Tool | Version | Role |
|---|---|---|---|
| Core Engine | `@babylonjs/core` | `9.40.0` | WebGPU primary (`WebGPUEngine`) + automatic WebGL2 (`Engine`) fallback, Frame Graph, Clustered Lighting, Animation Retargeting, AudioEngineV2 |
| Loaders | `@babylonjs/loaders` | `9.40.0` | glTF 2.0 / GLB loading with Draco & Meshopt decoders |
| Materials | `@babylonjs/materials` | `9.40.0` | Custom PBR & tactical surface shaders |
| Addons | `@babylonjs/addons` | `9.40.0` | NavigationPlugin V2 (`CreateNavigationPluginAsync`) |
| Physics | `@babylonjs/havok` | `1.3.14` | Havok WASM physics, `PhysicsCharacterController`, rigid bodies, grenades, debris, 6DoF ragdolls |
| NavMesh | `@recast-navigation/core`, `@recast-navigation/generators` | `0.44.0` | Recast/Detour TileCache dynamic navmesh with live breach/barricade obstacles |
| P2P Multiplayer | `trystero` | `0.27.0` | Serverless WebRTC P2P signaling & binary data channels via room codes |
| Build Tool | `vite`, `typescript` | `8.4.4`, `5.x` | Static bundle (`base: './'`), Havok WASM asset handling |
| Asset Pipeline | `blender` (CLI 4.0.2), `@gltf-transform/cli`, `sharp` | `4.0.2`, `4.5.1` | Automated Sketchfab surgical mesh editing, socket authoring, LODs, compression |
| Verification | `playwright` | `1.66.1` | Headless automated smoke, telemetry, visual capture, and multi-round bot soak tests |

---

## 2. ENGINE INVARIANTS & MAC M4/M5 PERFORMANCE ARCHITECTURE

### 2.1 Coordinate System Law (Day 1)
- `scene.useRightHandedSystem = true` is enforced on every scene at creation before any camera, light, mesh, or physics aggregate is instantiated.
- World scale: `1.0 unit = 1.0 meter`.
- World axes: `+X` right, `+Y` up, `-Z` forward (glTF 2.0 standard).
- Eye heights: Standing `1.62m` (capsule `1.80m`, radius `0.32m`), Crouched `1.05m` (capsule `1.22m`), Prone `0.35m` (capsule `0.52m` with leg clearance raycast behind hips so feet never clip walls).

### 2.2 Renderer & Retina / HiDPI Discipline
- **Backend Selection:** Probe `await WebGPUEngine.IsSupportedAsync`. Attempt `new WebGPUEngine(canvas, { antialias: true, powerPreference: 'high-performance', adaptToDeviceRatio: false })` + `await engine.initAsync()`. If unsupported or adapter acquisition fails (headless Chromium, older GPUs, Linux Firefox), fall back cleanly to `new Engine(canvas, true, { stencil: true, antialias: true, powerPreference: 'high-performance' }, false)`.
- **DPR Clamping:** Pass `adaptToDeviceRatio = false`. Compute `effectiveScale = Math.min(window.devicePixelRatio || 1, userRenderScaleCap)` where default `userRenderScaleCap = 1.25` (in-game slider `0.5x–1.5x` + optional Dynamic Resolution targeting 14.5ms frame time). Call `engine.setHardwareScalingLevel(1 / effectiveScale)`.
- **Depth Precision:** On WebGPU, enable `engine.useReverseDepthBuffer = true` when compatible with Frame Graph passes; keep world camera `minZ = 0.08`, `maxZ = 140`.

### 2.3 Babylon.js 9 Frame Graph & Viewmodel Depth Isolation
- Render via Babylon.js 9 `FrameGraph` (`scene.frameGraph = frameGraph`) with explicit passes:
  1. `clearWorld`: Clears main color + depth buffer.
  2. `renderWorld`: `FrameGraphObjectRendererTask` (`isMainObjectRenderer = true`) rendering map geometry, destructibles, operators, gadgets, particles with world camera (`fov = userHorizontalFov`).
  3. `clearViewmodelDepth`: Clears depth buffer ONLY (preserves world color buffer).
  4. `renderViewmodel`: `FrameGraphObjectRendererTask` rendering first-person weapon, optics, attachments, and operator sleeves/gloves with dedicated viewmodel camera (fixed viewmodel FOV `62°` hipfire, `minZ = 0.015`, `maxZ = 2.5`) — eliminates 100% of viewmodel wall clipping.
  5. `postProcess`: Lightweight ACES tone-mapping / image processing + FXAA (toggled per graphics preset).
  6. `copyToBackbuffer`: `FrameGraphCopyToBackbufferColorTask`.
- Automatic rebuild on `engine.onResizeObservable`.

### 2.4 Clustered Lighting & Draw-Call Budgets
- Primary exterior sunlight: 1 `DirectionalLight` with tight frustum `ShadowGenerator` (1024–2048px PCF, updated on shadow-caster changes).
- Interior room lighting (lamps, ceiling strips, bomb site beacons, muzzle flashes, breach sparks): `PointLight` and `SpotLight` created with `dontAddToScene = true`, tight explicit `range` (4m–14m, never default), grouped into one `ClusteredLightContainer` (`horizontalTiles = 32`, `verticalTiles = 18`, `depthSlices = 24`).
- All PBR materials enforce `usePhysicalLightFalloff = false` (or `useGLTFLightFalloff = true`) to prevent clustered light boundary artifacts.
- **Thin Instances:** Brass shell casings (pool 256), bullet hole rim splinters (pool 512), glass shards (pool 256), barricade wood planks/debris, repeated tactical props.
- **Shader Pre-Warming:** During map load screen, compile all active material shaders (`scene.whenReadyAsync(true)`) and warm particle/decal pools before round start to prevent first-gunfight stutters on Metal/WebGPU.
- **Zero-GC Hot Loops:** Pre-allocated module-scoped scratch pools (`Vector3`, `Quaternion`, `Matrix`, `Ray`, `PhysicsRaycastResult`) inside fixed-step simulation and `onBeforeRenderObservable`.

---

## 3. CORE FPS GAMEPLAY, BALLISTICS & RECOIL SPECIFICATION

### 3.1 Movement, Stances, Leaning & Input
- **Raw Mouse Input:** Pointer Lock API; raw `movementX`/`movementY` (never scaled by `dt`), pitch clamped to `[-88°, +88°]`.
- **FOV & ADS Sensitivity:** Player configures horizontal FOV (`70°–105°`, default `90°` at 16:9). ADS sensitivity scales via monitor-distance tangent ratio: `adsSens = hipSens * userAdsMultiplier * (tan(adsVFov / 2) / tan(hipVFov / 2))`.
- **Movement Speeds (Speed Rating 1 / 2 / 3):**
  - Walk (quiet, Alt): `2.1 / 2.3 / 2.5 m/s`
  - Jog (default): `3.6 / 4.0 / 4.4 m/s`
  - Sprint (Shift, gun lowered): `5.0 / 5.4 / 5.8 m/s` (sprint-out fire delay `0.18s–0.28s` by class)
  - Crouch (Ctrl/C): `2.2 / 2.4 / 2.6 m/s` (crouch-spam dampening: >2 crouches in 1.2s progressively slows transition speed from `0.16s` up to `0.42s`)
  - Prone (Z): `1.1 / 1.2 / 1.3 m/s` (blocks turning feet through walls via rear-clearance capsule sweep)
  - ADS Walk: `2.0 / 2.2 / 2.4 m/s`
- **Q/E Leaning & Anti-Head-Glitch:** Smooth shoulder-pivot lean (`±0.34m` lateral, `±12°` camera roll, `0.16s` transition) that shifts both 1P camera and 3P upper torso/head hitbox symmetrically (`+0.34m` in lean direction) and fires rays from eye height aligned with optic reticle while verifying muzzle-to-barrel clearance against immediate cover.
- **Vaulting:** Contextual `Space` prompt over waist-high cover (`0.65m–1.25m` height, clear landing pad) with `0.55s` smooth parabolic arc and weapon-ready delay.
- **Exterior Wall Rappelling:** Contextual `Space` hold near exterior rappel facades: grapple line anchor, vertical/lateral facade climbing, `R` toggle inverted rappel (camera flipped upside-down with inverted vertical/horizontal controls aligned to view), and `Space` breach-entry swing through broken windows/barricades.

### 3.2 Ballistics, Fire Clock & Recoil Math
- **Scheduled Fire Clock:** `nextShotTime` advances by `60 / rpm` inside a `while (nextShotTime <= now && ammo > 0)` loop (capped at 3 shots/frame) so effective RPM matches spec identically at 30, 60, and 144 FPS.
- **Hitbox Multipliers:**
  - **Head:** `40.0x` (guaranteed 1-shot kill across all firearms at all ranges, except shotgun pellets beyond 22m which deal `1.5x` per pellet)
  - **Torso / Neck / Pelvis:** `1.0x`
  - **Arms / Legs:** `0.75x`
- **Armor / Health Bands:**
  - 1-Armor / 3-Speed: `100 HP`
  - 2-Armor / 2-Speed: `110 HP`
  - 3-Armor / 1-Speed: `125 HP`
- **Recoil System (Decaying Offset, Never Fighting Mouse):**
  - Each shot adds `kickPitch = baseVertical * (shotIndex === 0 ? fsrm : 1.0) * attachmentVertMult` and `kickYaw = deterministicPattern[shotIndex] + randomRange(-horizSpread, +horizSpread) * attachmentHorizMult`.
  - Recoil offset applies smoothly over `0.045s` kick-in and decays back toward zero after `0.12s` ceasefire (`resetRate` per weapon), stopping recovery immediately if the player manually pulls down past the offset.
- **Hipfire Cone-of-Fire (CoF):** Disc-sampled (`r = sqrt(rand()) * spreadRad`, `theta = rand() * 2π`). Tightens `0.68x` when crouched, `0.52x` when prone, and zeros (`0.0005 rad`) at full ADS (`adsAlpha >= 0.95`).
- **Multi-Hit Wallbang Penetration:**
  - Every ballistic shot casts a penetrating multi-hit ray sorted by distance.
  - Each pierced material applies attenuation:
    - `glass`: `0.95x` damage retained, `-0.05` pen power (shatters pane)
    - `drywall_sheet`: `0.85x` damage retained per sheet, `-0.18` pen power (punches real cell hole)
    - `wood_barricade`: `0.78x` damage retained, `-0.25` pen power (breaks plank segment)
    - `wood_stud`: `0.55x` damage retained, `-0.55` pen power (chipped; shotguns/DMRs splinter)
    - `thin_metal` / `furniture`: `0.65x` damage retained, `-0.45` pen power
    - `concrete` / `brick` / `reinforced_steel` / `ballistic_shield`: `0.0x` (hard stop + sparks/ricochet)

### 3.3 Weapon Roster & Verified TTK Table (Target Band: 0.16s–0.32s Body, 0.00s Headshot)

| Weapon ID | Class | Caliber | Dmg (Near / Far) | Falloff (Start–End) | RPM | Mag | ADS (s) | FSRM | Body Shots (100/110/125 HP) | Body TTK 110 HP |
|---|---|---|---|---|---|---|---|---|---|---|
| `m4_cqb` | Assault Rifle | 5.56mm | 42 / 27 | 25m–35m | 780 | 30+1 | 0.36 | 1.65 | 3 / 3 / 3 | 0.154s |
| `ak_tac` | Assault Rifle | 7.62mm | 47 / 32 | 25m–38m | 670 | 30+1 | 0.38 | 1.85 | 3 / 3 / 3 | 0.179s |
| `scar_h` | Heavy Rifle | 7.62mm | 50 / 36 | 28m–42m | 600 | 20+1 | 0.40 | 1.70 | 2 / 3 / 3 | 0.200s |
| `mp7_sd` | SMG | 4.6mm | 32 / 19 | 18m–28m | 900 | 30+1 | 0.28 | 1.45 | 4 / 4 / 4 | 0.200s |
| `vector_45` | SMG | .45 ACP | 25 / 15 | 15m–25m | 1150 | 25+1 | 0.27 | 1.40 | 4 / 5 / 5 | 0.209s |
| `mp5_k` | SMG | 9mm | 30 / 18 | 18m–28m | 800 | 30+1 | 0.29 | 1.35 | 4 / 4 / 5 | 0.225s |
| `hk417_dmr` | DMR | 7.62mm | 69 / 52 | 30m–48m | 420 (semi) | 20+1 | 0.38 | 1.40 | 2 / 2 / 2 | 0.143s |
| `m870_breach` | Pump Shotgun | 12ga (8 pel) | 38x8 / 12x8 | 6m–14m | 75 | 7 | 0.24 | 2.10 | 1 (CQB) | 0.000s |
| `sasg_auto` | Semi Shotgun | 12ga (8 pel) | 26x8 / 9x8 | 5m–12m | 260 | 10 | 0.26 | 1.90 | 1–2 (CQB) | 0.231s |
| `p226_tac` | Sidearm | 9mm | 45 / 26 | 12m–22m | 450 (semi) | 15+1 | 0.18 | 1.30 | 3 / 3 / 3 | 0.267s |
| `smg11_sec` | Machine Pistol | .380 | 33 / 18 | 12m–20m | 1200 | 16+1 | 0.24 | 2.20 | 4 / 4 / 4 | 0.150s |
| `super_shorty` | Utility Shotgun | 12ga (8 pel) | 24x8 / 8x8 | 4m–10m | 90 | 3 | 0.22 | 2.00 | 1–2 (CQB) | 0.000s |

### 3.4 Swappable Attachments
- **Optics:** Iron Sights (1.0x), Red Dot (1.0x), Reflex (1.0x), Holo (1.0x), 1.5x Tactical Scope, 2.5x ACOG (attackers & DMRs/anchors). Zero muzzle-to-reticle parallax on ADS.
- **Barrels:** Standard, Suppressor (hides threat indicator & lowers sound radius 45%, `-12%` damage, removes tracers), Flash Hider (`-25%` FSRM, `-15%` vertical), Compensator (`-30%` horizontal diamond), Muzzle Brake (`-45%` FSRM, `+30%` reset speed).
- **Underbarrel:** None, Vertical Foregrip (`-25%` vertical recoil), Angled Foregrip (`-30%` ADS transition time).

---

## 4. SIGNATURE DESTRUCTION & HAVOK WORLD PHYSICS

### 4.1 Multi-Layer Soft Walls
- Standard destructible panel: `2.4m W × 3.0m H × 0.16m D`.
- **Front & Back Drywall Skins:** Each skin owns a `24 × 30` (10cm cell) boolean occupancy bitmap (`Uint8Array(720)`). Destroying cells triggers a greedy-merged rectangle mesh rebuild for ONLY that panel (`< 0.35ms`, pre-allocated typed buffers, real thickness bevel edges so bullet holes look deep, never flat planes).
- **Structural Wood Studs:** 6 internal vertical wooden studs (`0.05m × 0.11m`), each split into 3 destructible vertical segments (bottom/mid/top). Rifle bullets punch see-through drywall holes and chip studs; melee punches jagged 0.38m murder holes; shotguns (close range), impact grenades, breach charges, and sledgehammers shatter studs cleanly.
- **Dynamic Collision & NavMesh Sync:** When a stud segment breaks and creates a clear opening (`>= 0.7m` crouchable or `>= 1.1m` walkable), the wall panel rebuilds its Havok compound box collider from greedy-merged remaining solid regions, opens its Portal Audio link (`openness 0.0 → 1.0`), and removes/splits its Recast TileCache dynamic obstacle so bots immediately navigate the breach.

### 4.2 Vertical Floors, Ceilings & Hatches
- Destructible ceiling/floor panels use top/bottom wood subfloor skins over permanent indestructible steel/timber joists spaced every `0.45m`, enabling vertical sightlines and floor-bang denial without letting players fall through standard floors.
- Destructible **Ceiling Hatches** (`1.2m × 1.2m`): Can be reinforced by Defenders from above or blown completely open by soft/hard breachers for vertical drop-ins (spawning a NavMesh off-mesh drop link!).

### 4.3 Barricades, Reinforcements & Secondary Havok Physics
- **Door/Window Barricades:** 6 horizontal wooden planks, each split into 3 destructible segments (18 segments total). 1 melee hit snaps 3–4 planks locally (peek/throw gap); 2 hits create a vaultable opening; 3 hits or explosive collapses the entire barricade into flying Havok wood splinters.
- **Hard Reinforcements:** Metallic wall shields deployed over soft walls (3.5s channel with rising hydraulic animation + anchor bolts). Immune to bullets, melee, shotguns, impacts, and soft breach charges. Destroyed ONLY by **VULCAN** Thermite Cutters (counterable by **VOLT** wall electrification / Bandit tricking or **CIPHER** jammer; counter-countered by **STATIC** EMP!).
- **Shatterable Glass:** Windows, partitions, monitors, framed art shatter into Havok shard clusters on gunfire/melee.
- **Dynamic Clutter & Blast Shockwaves:** Chairs, monitors, laptops, bottles, boxes, lamps have dynamic Havok bodies responding to gunfire impulse and explosive radial shockwaves. Fire extinguishers rupture into a 7-second dense CO2 smoke cloud.
- **Physical Brass Casings:** Ejected from `ejection_port` with weapon-specific velocity/spin, simulated as pooled Havok/kinematic bouncy instances via Thin Instances with material-matched metallic clinks.
- **Shootable Interior Lights:** Overhead bulbs/desk lamps can be shot out to disable their `ClusteredLightContainer` light and shatter their glass fixture, dynamically darkening the room.
- **Havok Ragdolls:** Eliminated operators switch from retargeted skeleton animation to a 9-body constrained Havok ragdoll (pelvis, spine, head, L/R upper+lower arms, L/R upper+lower legs) inheriting exact killing-shot or explosion impulse.

---

## 5. PORTAL-BASED ACOUSTIC PROPAGATION (SIEGE AUDIO)

- Built on Babylon.js 9 `AudioEngineV2` (`CreateAudioEngineAsync`) + WebAudio `PannerNode` (`panningModel = 'HRTF'`) + `BiquadFilterNode` (low-pass occlusion) + procedural impulse-response `ConvolverNode` (indoor CQB reverb).
- **Room-Portal Graph:** Every map defines convex room volumes connected by acoustic portals (doorways, windows, drone vents, hatches, soft wall panels).
- Each portal carries an `openness` weight (`0.0` sealed wall, `0.18` bullet holes, `0.50` melee/partial barricade, `1.0` open doorway/rotation hole/shattered window).
- When a sound emits in Room A and the listener is in Room B:
  1. Run lightweight Dijkstra (<= 32 nodes, `< 0.02ms`) over the room-portal graph minimizing acoustic path distance + occlusion penalty (`(1 - openness) * 14m`).
  2. Position the virtual HRTF audio source in the direction of the **final portal entering the listener's room** (so footsteps or gunfire from down the hall arrive accurately from the doorway or newly blown breach hole, not straight through solid concrete!).
  3. Set gain from total propagated distance and low-pass filter frequency (`650 Hz` heavy wall occlusion -> `18000 Hz` direct unobstructed path).

---

## 6. FULL 12-OPERATOR ROSTER (6 ATTACKERS, 6 DEFENDERS)

### Attackers
| Callsign | Armor/Speed | HP | Primary Options | Secondary | Secondary Gadgets | Signature Gadget |
|---|---|---|---|---|---|---|
| **VULCAN** | 2 / 2 | 110 | `m4_cqb`, `m870_breach` | `p226_tac` | Smoke, Flashbang | **Thermite Cutter (x2):** Cuts walkable breach through reinforced steel walls & hatches (3.2s burn; disrupted by jammer/electricity) |
| **HAMMER** | 2 / 2 | 110 | `ak_tac`, `m870_breach` | `smg11_sec` | Frag, Flashbang | **Tactical Breaching Hammer / Ash-Style Breach Launcher (x3):** Instant long-range soft wall, barricade, floor & bulletproof gadget destruction |
| **STATIC** | 2 / 2 | 110 | `m4_cqb`, `hk417_dmr` | `p226_tac` | Breach Charge, Claymore | **EMP Grenades (x3):** 5.2m spherical pulse disabling jammers, wall batteries, laser mines, cameras, and flickering room lights for 12s |
| **FLASHPOINT** | 1 / 3 | 100 | `ak_tac`, `scar_h` | `p226_tac` | Breach Charge, Flashbang | **Concussion Launcher (x3):** Proximity/timed concussion rounds that ring ears, blur vision, and knock defenders off plant-denial angles |
| **PULSEWAVE** | 2 / 2 | 110 | `scar_h`, `hk417_dmr` | `super_shorty` | Smoke, Claymore | **Visor Bio-Scanner:** Short-range (9m) tactical scanner revealing recent defender footprints & heartbeat pings through soft walls for 3s |
| **AEGIS** | 3 / 1 | 125 | **Extendable Ballistic Shield** | `p226_tac` | Smoke, Breach Charge | **Full-Body Extendable Shield:** Blocks all small-arms frontally, expands into mobile cover for teammate executes, emits tactical flash burst (x3) |

### Defenders
| Callsign | Armor/Speed | HP | Primary Options | Secondary | Secondary Gadgets | Signature Gadget |
|---|---|---|---|---|---|---|
| **CIPHER** | 2 / 2 | 110 | `mp5_k`, `m870_breach` | `smg11_sec` | Nitro Cell (C4), Barbed Wire | **Signal Jammers (x4):** 2.4m radius RF jammer freezing attacker drones, blocking remote breach charges, thermite cutters, and bio-scanners |
| **VOLT** | 1 / 3 | 100 | `mp7_sd`, `m870_breach` | `p226_tac` | Nitro Cell (C4), Barbed Wire | **Shock Batteries (x4):** Electrifies reinforced walls & barbed wire, destroying thermite cutters mid-burn (enables Bandit Tricking!) and shocking attackers |
| **TRIPWIRE** | 2 / 2 | 110 | `vector_45`, `sasg_auto` | `p226_tac` | Impact Grenade, Nitro Cell | **Entry Denial Laser Mines (x5):** Doorframe/windowframe explosive trip-lasers dealing 60 damage + audio alert when crossed |
| **ARGUS** | 2 / 2 | 110 | `mp5_k`, `sasg_auto` | `p226_tac` | Nitro Cell (C4), Impact Grenade | **Throwable Bulletproof Micro-Cams (x3):** Stick to any wall/ceiling for 360° intel & live enemy pinging (vulnerable to EMP/explosives/melee) |
| **WRAITH** | 1 / 3 | 100 | `vector_45`, `sasg_auto` | `p226_tac` (suppressed) | Impact Grenade, Deployable Shield | **Silent Step:** 10s rechargeable stealth mode reducing footstep audio by 85% and masking footprints from Pulsewave for deep roaming flanks |
| **STIMPACK** | 3 / 1 | 125 | `mp5_k`, `m870_breach` | `super_shorty` | Deployable Shield, Barbed Wire | **Tactical Trauma Stim Pistol (x3) + Ceramic Plate Pack:** Heals/overheals (+40 HP) or revives downed teammates at range |

---

## 7. MATCH LOOP, MODES & KILLCAM

1. **Modes:**
   - **5v5 Tactical Bomb (Standard):** First to 4 rounds (side swap after round 3; overtime at 3-3).
   - **Team Deathmatch (Warmup):** 5v5 instant respawns, first to 35 eliminations or 5:00 timer.
   - **Training Grounds (Solo / Co-op):** Firing Range + Terrorist Hunt elimination / bomb-defuse drill against AI squads.
2. **Bomb Round Flow:**
   - **Operator & Loadout Select (20s / Ready Skip):** Pick operator, primary/secondary, optic/barrel/grip, secondary gadget, spawn/site vote.
   - **Prep Phase (45s):** Attackers pilot jumping/scanning wheeled drones through exterior drone vents to discover Bomb Sites A & B and scan defenders; Defenders reinforce walls/hatches, make site rotation holes, place barricades/gadgets, and position.
   - **Action Phase (180s):** Attackers approach, rappel/breach, roam-clear, execute onto Site A or B, and plant the **Defuser** (7s channel). Once planted, 45s defuse timer begins; Defenders must disable the defuser (7s channel) or eliminate all Attackers pre-plant.
   - **End-of-Round Killcam (6s):** Ring-buffered 15Hz transform/pose/event playback replaying the final 5 seconds from the killer's exact ADS viewpoint before transitioning to scoreboard / side swap / victory screen.

---

## 8. THREE COMPLETE MULTI-STORY CQB MAPS

1. **SUBURBAN COMPOUND** *(2 Stories + Basement — Oregon/House inspired)*
   - **Sites:** (1) 2F Master Bedroom & Kids Dorm; (2) Basement Laundry & Armory.
   - **Design:** Exterior street/yard spawns protected by concrete planters, parked tactical vans, and perimeter hedges (zero instant spawn-peeks). Rappelable north/south facades, 4 exterior drone vents, 3 ceiling hatches into Basement/1F, destructible 2F floors above Kitchen/Living Room, 6 CCTV cameras, 18 named compass callouts.
2. **EMBASSY VAULT** *(2 Stories + Underground Vault — Bank/Consulate inspired)*
   - **Sites:** (1) 2F Consul Office & Meeting Room; (2) B1 Vault & Server Room.
   - **Design:** Grand central atrium lobby with skylight, glass office partitions (shatterable!), exterior courtyard spawns shielded by security booths and barricades, 3 rappel walls, 3 vault hatches, destructible executive soft walls, 6 CCTV cameras, 20 named compass callouts.
3. **MOUNTAIN CHALET** *(2 Stories + Snowmobile Garage Basement — Chalet inspired)*
   - **Sites:** (1) B1 Snowmobile Garage & Wine Cellar; (2) 2F Master Suite & Office Balcony.
   - **Design:** Iconic double-wide exterior garage soft wall (prime Hard Breacher vs Wall Electrifier tricking battleground!), fireplace great room with vertical floor play, timber beams, lakeside/helipad/campfire safe spawns, 4 rappel faces, 6 CCTV cameras, 19 named compass callouts.

---

## 9. SKETCHFAB ASSET SURGERY PIPELINE

- **No raw unedited dumps.** Every asset flows through `scripts/assets/`:
  1. `search_sketchfab.mjs`: Queries Sketchfab API v3 (`downloadable=true`, license filter `cc0,by`), validates polygon budget and license, writes `CREDITS.md` entries.
  2. `download_sketchfab.mjs`: Downloads glTF/GLB archive using `SKETCHFAB_API_TOKEN` into temporary `assets_raw/` (gitignored).
  3. `blender_weapon_surgery.py`: Runs `blender --background --python` to separate/rename child sub-meshes (`bolt_carrier`, `charging_handle`, `magazine`, `trigger`), create socket empties (`muzzle_socket`, `ejection_port`, `optic_rail_socket`, `underbarrel_socket`), align barrel to `-Z` right-handed, recenter ADS pivot, strip interior waste faces, bake clean PBR roughness/metalness ranges, export clean GLB.
  4. `blender_operator_rig.py`: Normalizes 3P operator models to 1.80m real-world metric height, standardizes humanoid bone naming for Babylon.js 9 `AnimatorAvatar.retargetAnimationGroup`, fixes normals/bind poses, generates dedicated 1P gloved sleeve viewmodel.
  5. `blender_prop_surgery.py`: Unifies texel density and roughness/metalness palette, builds LOD0/LOD1/LOD2 + simplified convex Havok collision hull + intact/fractured variants for destructible props.
  6. `optimize_glb.mjs`: Runs `@gltf-transform/cli` (`prune`, `dedup`, `weld`, `draco`/`meshopt`, WebP texture resize <= 1024px) into `public/assets/`, verifying every file << 50 MB and total `dist/` << 500 MB.

---

## 10. TACTICAL 5v5 AI & WEBRTC P2P MULTIPLAYER

### 10.1 Tactical AI Architecture
- **Perception (8 Hz):** Vision cone (`100°`, range 32m) with raycast LOS through real wall holes/barricades + portal-propagated audio hearing events + teammate callouts written to a shared Team Blackboard.
- **Role Assignments:**
  - *Defenders:* 2–3 Anchors (reinforce priority site walls, open site rotation hole with shotgun/impact, deploy gadgets, hold pixel crossfires), 2–3 Roamers (contest vertical floors/entry hallways, flank after first breach/contact).
  - *Attackers:* Prep-phase drone scouting, paired 2-man entry squads (`Entry` + `Refrag/Support` maintaining 4–6m spacing to immediately trade kills), Hard/Soft breacher utility execution on reinforced/soft site walls, smoke + defuser plant, post-plant crossfire hold.
- **Navigation:** Recast NavMesh V2 (`@babylonjs/addons` + `@recast-navigation`) with dynamic `TileCache` obstacles updated in real time on every wall breach/barricade break.
- **Fair Aim Model:** Human reaction delay (`240ms–420ms` scaled by difficulty), initial angular acquisition slew, first-shot offset narrowing over 0.35s, realistic recoil bursts (zero instant wallhack snapping).

### 10.2 Serverless WebRTC P2P Netcode
- **Signaling:** `trystero` (zero-config public Nostr relay + local BroadcastChannel WebRTC transport for LAN/multi-tab testing) creating shareable room codes (`STRK-XXXX`).
- **Topology:** Host-authoritative star topology (host simulates bots, destruction state, bomb timer, hit validation; clients run full local movement/weapon prediction at 60Hz and sync state snapshots at 20Hz over unreliable WebRTC DataChannels plus reliable match/destruction/objective events).
- **Reconciliation & Interpolation:** Client stores last 64 predicted states for rollback/smoothing on host delta mismatch; remote operators interpolate smoothly with an 85ms jitter buffer.
- **Lag Compensation (Hit Rewind):** Host keeps a 500ms ring buffer of all operator hitbox poses (`head`, `torso`, `limbs`). On receiving a client shot timestamped to their render clock, host rewinds targets by `min(rtt/2 + interpDelay, 250ms)` to validate fair hits while capping peeker's advantage.
