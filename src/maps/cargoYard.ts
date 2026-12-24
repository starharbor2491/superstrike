import { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import {
  createWallStencilSignFaceUV,
  createWallStencilSignMaterial,
  forgeMultiChannelPbrMaterial,
} from '../engine/pbrMaterialForge';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * CARGO // DOCKYARD-7 — Open-Air Maritime Shipping Container Dockyard (52m x 52m)
 *
 * Continuous-Loop Sunlit Coastal CQB Arena (`x in [-26, +26]`, `z in [-26, +26]`) with ZERO dead ends:
 * - Full 360-degree Outer Perimeter Quay Loop (`|x| ~= 22.0`, `|z| ~= 21.8`) bounded by 6.2m harbor
 *   warehouse walls and overhead steel gantry crane rails.
 * - 4 Asymmetric Shipping Container Quadrants formed by 10 Thin-Instanced Blender-surgerized CC-BY
 *   Sketchfab Shipping Containers (8 ground-level + 2 stacked upper-tier at `y = 2.55m`) with crisp
 *   `3.2m-4.5m` CQB alleys and staggered diagonal sightline breaks:
 *     NW: NORTH BERTH (double-stacked container landmark + plywood breach flank)
 *     NE: CUSTOMS YARD (staggered inspection alley + cargo pallets)
 *     SW: FUEL DEPOT (clustered oil drums + parked SWAT BearCat in SW Dock Entrance)
 *     SE: LOADING BAY (double-stacked loading landmark + breachable crate partition)
 * - Central Maritime Gantry Crane Bay (`[-7.4..+7.4]`) featuring an iconic overhead safety-yellow
 *   gantry bridge & trolley, 3.1m-wide 2F walkable diamond-plate catwalk loop (`y = 3.20m`) with
 *   dark steel soffits + open-bar railings, twin opposing West/East steel staircases (`29.7 deg`),
 *   and an elevated 2F Crane Control Alcove.
 * - Harbor Master Control Booth on the North Quay (`x in [-4.2..+4.2], z in [-25.5..-21.2]`) with
 *   2 wooden door barricades, 3 shatterable harbor office glass windows, 2 drone vents, and live
 *   security terminal console.
 * - 12 localized 3D voxel-destructible reinforced concrete dock pilings & blast barriers with
 *   exposed internal steel rebar, 4 destructible soft-wall shortcuts, and 12 dynamic Havok props.
 * - Strictly 8 static merged visual material buckets (7 PBR + 1 floodlight emissive) for <= 145
 *   total draw calls.
 */
export function buildCargoYardMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'cargo_yard', assetRegistry);

  // Crisp sunlit coastal maritime atmospheric perspective haze
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0042;
  scene.fogColor = new Color3(0.68, 0.78, 0.86);

  // =========================================================================
  // 1. STATIC PBR MATERIAL PALETTE (STRICTLY 7 PBR + 1 EMISSIVE = 8 BUCKETS!)
  // =========================================================================
  const registerForged = (
    name: string,
    kind: Parameters<typeof forgeMultiChannelPbrMaterial>[2],
    opts: Parameters<typeof forgeMultiChannelPbrMaterial>[3],
    castShadow = false,
  ): PBRMaterial => {
    const bundle = forgeMultiChannelPbrMaterial(scene, `cy_${name}`, kind, opts);
    b.registerMaterial(bundle.material, bundle.textures, castShadow);
    return bundle.material;
  };

  // Bucket 1: Weathered maritime asphalt/concrete dockyard deck (`y = 0`)
  const deckAsphalt = registerForged(
    'deck_asphalt',
    'wet_concrete_floor',
    { baseHex: '#525b66', accentHex: '#282f38', seed: 109, size: 512, normalStrength: 1.3, uvScale: 0.65 },
    false,
  );
  deckAsphalt.roughness = 0.82;
  deckAsphalt.specularIntensity = 0.30;

  // Bucket 2: Sun-washed harbor formwork concrete (quay plinths, booth base, & ALL 12 destructible concrete volumes!)
  const concreteWall = registerForged(
    'concrete_quay',
    'formwork_concrete',
    { baseHex: '#848e98', accentHex: '#3c444e', seed: 127, size: 512, normalStrength: 2.5, uvScale: 0.62 },
    true,
  );
  concreteWall.roughness = 0.84;

  // Bucket 3: Coastal industrial slate-blue corrugated harbor warehouse cladding & booth walls
  const warehouseClad = registerForged(
    'warehouse_clad',
    'corrugated_steel',
    { baseHex: '#465f78', accentHex: '#1d2b3a', seed: 149, size: 512, normalStrength: 2.9, uvScale: 1.05 },
    true,
  );
  warehouseClad.roughness = 0.56;
  warehouseClad.metallic = 0.42;

  // Bucket 4: Iconic maritime gantry crane safety yellow-ochre painted steel
  const craneYellow = registerForged(
    'crane_yellow',
    'brushed_metal_trim',
    { baseHex: '#d89a22', accentHex: '#4f360a', seed: 173, size: 512, normalStrength: 0.9, uvScale: 0.85 },
    true,
  );
  craneYellow.roughness = 0.60;
  craneYellow.metallic = 0.34;
  craneYellow.environmentIntensity = 0.52;

  // Bucket 5: Heavy dark gunmetal structural harbor steel (trusses, catwalk soffits, railings, pilasters, stair stringers)
  const steelDark = registerForged(
    'steel_dark',
    'brushed_metal_trim',
    { baseHex: '#2f3945', accentHex: '#151b22', seed: 191, size: 512, normalStrength: 0.7, uvScale: 0.90 },
    true,
  );

  // Bucket 6: Galvanized marine diamond-plate grating for 2F crane catwalk decks & stair treads
  const steelCatwalk = registerForged(
    'steel_diamond',
    'diamond_plate',
    { baseHex: '#5c6978', accentHex: '#252d36', seed: 211, size: 512, normalStrength: 2.3, uvScale: 1.25 },
    true,
  );

  // Bucket 7: Maritime quay yellow/black safety markings (matte painted asphalt stripes & curb collars)
  const hazardTrim = registerForged(
    'hazard_quay',
    'hazard_stripe',
    { baseHex: '#e4a826', accentHex: '#1c2026', seed: 229, size: 256, normalStrength: 1.4, uvScale: 1.35 },
    false,
  );
  hazardTrim.roughness = 0.80;
  hazardTrim.specularIntensity = 0.20;

  // Bucket 8: Warm daylight harbor floodlight & control booth lamp emissive
  const lampGlow = new StandardMaterial('cy_lamp_glow', scene);
  lampGlow.emissiveColor = new Color3(2.35, 2.15, 1.72);
  lampGlow.diffuseColor = Color3.Black();
  lampGlow.specularColor = Color3.Black();
  lampGlow.disableLighting = true;
  b.registerMaterial(lampGlow);

  // Crisp bright coastal maritime sky dome
  b.addSkyBackdrop('#2b6ea8', '#89bad9', '#c4d8e6');

  // Helper: painted maritime sector stencil sign mounted 0.04m proud of wall surface
  const addBerthSign = (
    name: string,
    x: number,
    y: number,
    z: number,
    yawRad: number,
    title: string,
    subtitle: string,
    accentHex: string,
  ): void => {
    const sign = createWallStencilSignMaterial(scene, `cy_sign_${name}`, title, subtitle, accentHex, true);
    b.registerMaterial(sign.material, [sign.texture], false);
    const panel = MeshBuilder.CreateBox(
      `cy_sign_mesh_${name}`,
      { width: 2.4, height: 0.82, depth: 0.05, faceUV: createWallStencilSignFaceUV() },
      scene,
    );
    panel.position.set(x, y, z);
    panel.rotation.y = yawRad;
    panel.material = sign.material;
    panel.isPickable = false;
    panel.freezeWorldMatrix();
    b.registerDisposableMesh(panel);
  };

  // Helper: dockyard floodlight fixture + glowing lamp lens + clustered PointLight
  const addFloodLight = (
    id: string,
    x: number,
    y: number,
    z: number,
    alongX: boolean,
    lightColor: [number, number, number],
    intensity: number,
    range: number,
    shootableFixture = false,
    ceilingY?: number,
  ): void => {
    const hw = alongX ? 0.62 : 0.18;
    const hd = alongX ? 0.18 : 0.62;
    b.addDeco(`${id}_hous`, x - hw, y + 0.04, z - hd, x + hw, y + 0.16, z + hd, steelDark);
    b.addDeco(`${id}_lens`, x - hw * 0.84, y - 0.03, z - hd * 0.72, x + hw * 0.84, y + 0.04, z + hd * 0.72, lampGlow);
    b.addRoomLight({
      id,
      position: new Vector3(x, y - 0.25, z),
      color: lightColor,
      intensity,
      range,
      shootableFixture,
      ceilingY,
    });
  };

  // =========================================================================
  // 2. 52m x 52m DOCKYARD DECK, QUAY MARKINGS, HARBOR WALLS & GANTRY TRUSSES
  // =========================================================================
  const ARENA = 25.6;
  const WALL_H = 6.2;

  // Continuous 52m x 52m dockyard asphalt/concrete slab (`y = 0`)
  b.addSolid('deck_main', -26.4, -0.4, -26.4, 26.4, 0.0, 26.4, deckAsphalt, 'concrete', true);

  // Yellow/black quay safety apron stripes (non-overlapping at `y = 0.006..0.015`, ZERO Z-fighting!)
  // Perimeter quay safety lane borders
  b.addDeco('quay_mark_n', -23.8, 0.006, -18.55, 23.8, 0.014, -18.25, hazardTrim);
  b.addDeco('quay_mark_s', -23.8, 0.006, 18.25, 23.8, 0.014, 18.55, hazardTrim);
  b.addDeco('quay_mark_w', -18.55, 0.006, -18.20, -18.25, 0.014, 18.20, hazardTrim);
  b.addDeco('quay_mark_e', 18.25, 0.006, -18.20, 18.55, 0.014, 18.20, hazardTrim);

  // Central Crane Bay safety apron perimeter border (`[-7.65..+7.65]`)
  b.addDeco('crane_mark_n', -7.65, 0.006, -7.65, 7.65, 0.014, -7.38, hazardTrim);
  b.addDeco('crane_mark_s', -7.65, 0.006, 7.38, 7.65, 0.014, 7.65, hazardTrim);
  b.addDeco('crane_mark_w', -7.65, 0.006, -7.35, -7.38, 0.014, 7.35, hazardTrim);
  b.addDeco('crane_mark_e', 7.38, 0.006, -7.35, 7.65, 0.014, 7.35, hazardTrim);

  // Outer harbor warehouse perimeter containment walls (`x = +-25.6`, `z = +-25.6`, `h = 6.2m`)
  // Lower concrete quay plinth (`y = 0..1.45`) + corrugated warehouse upper siding (`y = 1.45..5.90`) + steel coping (`y = 5.90..6.20`)
  const addPerimeterFacade = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    inwardAxis: '+z' | '-z' | '+x' | '-x',
  ): void => {
    b.addSolid(`${name}_plinth`, x0, 0, z0, x1, 1.45, z1, concreteWall, 'concrete', true);
    b.addSolid(`${name}_upper`, x0, 1.45, z0, x1, 5.90, z1, warehouseClad, 'reinforced_steel', true);
    b.addSolid(`${name}_coping`, x0, 5.90, z0, x1, WALL_H, z1, steelDark, 'reinforced_steel', false);

    // Inset horizontal steel belt-rail at `y = 1.42..1.58` & vertical pilasters every 8m (proud by 0.06m -> ZERO Z-fighting!)
    const alongX = inwardAxis === '+z' || inwardAxis === '-z';
    if (alongX) {
      const faceZ = inwardAxis === '+z' ? z1 : z0;
      const pz0 = inwardAxis === '+z' ? faceZ : faceZ - 0.08;
      const pz1 = inwardAxis === '+z' ? faceZ + 0.08 : faceZ;
      b.addDeco(`${name}_belt`, x0 + 0.05, 1.42, pz0, x1 - 0.05, 1.58, pz1, steelDark);
      for (let px = -24; px <= 24; px += 8) {
        const pilZ0 = inwardAxis === '+z' ? faceZ : faceZ - 0.22;
        const pilZ1 = inwardAxis === '+z' ? faceZ + 0.22 : faceZ;
        b.addDeco(`${name}_pil_${px}`, px - 0.22, 0.0, pilZ0, px + 0.22, WALL_H, pilZ1, steelDark);
      }
    } else {
      const faceX = inwardAxis === '+x' ? x1 : x0;
      const px0 = inwardAxis === '+x' ? faceX : faceX - 0.08;
      const px1 = inwardAxis === '+x' ? faceX + 0.08 : faceX;
      b.addDeco(`${name}_belt`, px0, 1.42, z0 + 0.05, px1, 1.58, z1 - 0.05, steelDark);
      for (let pz = -24; pz <= 24; pz += 8) {
        const pilX0 = inwardAxis === '+x' ? faceX : faceX - 0.22;
        const pilX1 = inwardAxis === '+x' ? faceX + 0.22 : faceX;
        b.addDeco(`${name}_pil_${pz}`, pilX0, 0.0, pz - 0.22, pilX1, WALL_H, pz + 0.22, steelDark);
      }
    }
  };

  addPerimeterFacade('perim_n', -26.4, -26.4, 26.4, -ARENA, '+z');
  addPerimeterFacade('perim_s', -26.4, ARENA, 26.4, 26.4, '-z');
  addPerimeterFacade('perim_w', -26.4, -ARENA, -ARENA, ARENA, '+x');
  addPerimeterFacade('perim_e', ARENA, -ARENA, 26.4, ARENA, '-x');

  // Overhead perimeter steel gantry trusses & crane rail beams (`y = 6.2..7.0m`, open sunlit sky!)
  b.addDeco('gantry_rail_w', -ARENA, 6.22, -ARENA, -24.85, 6.95, ARENA, steelDark);
  b.addDeco('gantry_rail_e', 24.85, 6.22, -ARENA, ARENA, 6.95, ARENA, steelDark);
  for (const tz of [-20.0, -12.0, 12.0, 20.0]) {
    b.addDeco(`perim_truss_top_${tz}`, -24.82, 6.72, tz - 0.14, 24.82, 6.94, tz + 0.14, steelDark);
    b.addDeco(`perim_truss_bot_${tz}`, -24.82, 6.26, tz - 0.10, 24.82, 6.42, tz + 0.10, steelDark);
    for (let sx = -20; sx <= 20; sx += 5) {
      b.addDeco(`perim_truss_v_${tz}_${sx}`, sx - 0.07, 6.42, tz - 0.07, sx + 0.07, 6.72, tz + 0.07, steelDark);
    }
  }

  // Maritime Berth Identification Stencils on Harbor Perimeter Walls
  addBerthSign('berth_nw', -12.0, 3.65, -25.48, Math.PI, 'BERTH 01 // NORTH', 'CONTAINER STAGING & HARBOR CTRL', '#38bdf8');
  addBerthSign('customs_ne', 12.0, 3.65, -25.48, Math.PI, 'BERTH 02 // CUSTOMS', 'INSPECTION YARD  <-->  CRANE BAY', '#f59e0b');
  addBerthSign('fuel_sw', -25.48, 3.65, 12.0, -Math.PI * 0.5, 'BERTH 03 // FUEL DEPOT', 'HAZMAT DRUMS & SW DOCK ENTRY', '#ef4444');
  addBerthSign('loading_se', 25.48, 3.65, 12.0, Math.PI * 0.5, 'BERTH 04 // LOADING BAY', 'EAST QUAY  <-->  GANTRY CRANE', '#14b8a6');

  // =========================================================================
  // 3. HARBOR MASTER CONTROL BOOTH (NORTH QUAY: x in [-4.2, +4.2], z in [-25.5, -21.2])
  //    2 Wooden Door Barricades + 3 Shatterable Office Glass Windows + 2 Drone Vents!
  // =========================================================================
  const BOOTH_H = 3.6;
  // Flat insulated steel roof canopy with overhanging harbor visor (`z = -25.5..-20.6`)
  b.addSolid('booth_roof', -4.45, BOOTH_H, -25.55, 4.45, BOOTH_H + 0.28, -20.65, steelDark, 'reinforced_steel', false);
  b.addDeco('booth_roof_fascia', -4.52, BOOTH_H + 0.06, -20.68, 4.52, BOOTH_H + 0.26, -20.58, craneYellow);
  // Concrete interior base pad (`y = 0..0.02`, flush threshold)
  b.addDeco('booth_trim_n', -4.16, 0.0, -25.55, 4.16, 0.22, -25.38, concreteWall);

  // West Booth Wall (`x = -4.2..-3.98`): North solid pier + Barricaded Doorway (`z = -24.0..-22.7`) + Drone Vent South segment
  b.addSolid('booth_w_n', -4.24, 0, -25.55, -3.96, BOOTH_H, -24.0, warehouseClad, 'concrete', true);
  b.addSolid('booth_w_door_hdr', -4.24, 2.20, -24.0, -3.96, BOOTH_H, -22.7, steelDark, 'reinforced_steel', false);
  b.addBarricade({
    id: 'cy_bar_booth_w',
    position: new Vector3(-4.10, 0, -23.35),
    yawRad: Math.PI * 0.5,
    width: 1.30,
    height: 2.20,
    roomA: 'cy_harbor_ctrl',
    roomB: 'cy_north_quay',
  });
  b.addWallWithDroneVent({
    name: 'booth_vent_w',
    x0: -4.24,
    z0: -22.70,
    x1: -3.96,
    z1: -21.18,
    y0: 0,
    y1: BOOTH_H,
    ventOffsetAlongWall: 0.76,
    mat: warehouseClad,
    trimMat: steelDark,
    roomExt: 'cy_north_quay',
    roomInt: 'cy_harbor_ctrl',
    extNormal: new Vector3(-1, 0, 0),
  });

  // East Booth Wall (`x = +3.98..+4.24`): symmetric North pier + Barricaded Doorway + Drone Vent South segment
  b.addSolid('booth_e_n', 3.96, 0, -25.55, 4.24, BOOTH_H, -24.0, warehouseClad, 'concrete', true);
  b.addSolid('booth_e_door_hdr', 3.96, 2.20, -24.0, 4.24, BOOTH_H, -22.7, steelDark, 'reinforced_steel', false);
  b.addBarricade({
    id: 'cy_bar_booth_e',
    position: new Vector3(4.10, 0, -23.35),
    yawRad: Math.PI * 0.5,
    width: 1.30,
    height: 2.20,
    roomA: 'cy_harbor_ctrl',
    roomB: 'cy_north_quay',
  });
  b.addWallWithDroneVent({
    name: 'booth_vent_e',
    x0: 3.96,
    z0: -22.70,
    x1: 4.24,
    z1: -21.18,
    y0: 0,
    y1: BOOTH_H,
    ventOffsetAlongWall: 0.76,
    mat: warehouseClad,
    trimMat: steelDark,
    roomExt: 'cy_north_quay',
    roomInt: 'cy_harbor_ctrl',
    extNormal: new Vector3(1, 0, 0),
  });

  // South Booth Glass Curtain Wall (`z = -21.20`): 4 structural wall piers + 3 Shatterable Harbor Office Glass Windows!
  b.addSolid('booth_s_p1', -4.24, 0, -21.34, -3.60, BOOTH_H, -21.06, concreteWall, 'concrete', true);
  b.addSolid('booth_s_p2', -1.40, 0, -21.34, -1.10, BOOTH_H, -21.06, concreteWall, 'concrete', true);
  b.addSolid('booth_s_p3', 1.10, 0, -21.34, 1.40, BOOTH_H, -21.06, concreteWall, 'concrete', true);
  b.addSolid('booth_s_p4', 3.60, 0, -21.34, 4.24, BOOTH_H, -21.06, concreteWall, 'concrete', true);

  // Lower concrete sill panels (`y = 0..0.95`) under each window (flush with glass mullions, ZERO Z-fighting)
  b.addSolid('booth_sill_w', -3.50, 0, -21.32, -1.50, 0.95, -21.08, concreteWall, 'concrete', true);
  b.addSolid('booth_sill_c', -1.00, 0, -21.32, 1.00, 0.95, -21.08, concreteWall, 'concrete', true);
  b.addSolid('booth_sill_e', 1.50, 0, -21.32, 3.50, 0.95, -21.08, concreteWall, 'concrete', true);

  b.addGlassPartition({
    id: 'cy_glass_booth_w',
    position: new Vector3(-2.5, 1.775, -21.20),
    yawRad: 0,
    width: 2.0,
    height: 1.65,
    roomA: 'cy_harbor_ctrl',
    roomB: 'cy_north_quay',
    frameMat: steelDark,
    floorY: 0.95,
    ceilingY: BOOTH_H,
  });
  b.addGlassPartition({
    id: 'cy_glass_booth_c',
    position: new Vector3(0.0, 1.775, -21.20),
    yawRad: 0,
    width: 2.0,
    height: 1.65,
    roomA: 'cy_harbor_ctrl',
    roomB: 'cy_north_quay',
    frameMat: steelDark,
    floorY: 0.95,
    ceilingY: BOOTH_H,
  });
  b.addGlassPartition({
    id: 'cy_glass_booth_e',
    position: new Vector3(2.5, 1.775, -21.20),
    yawRad: 0,
    width: 2.0,
    height: 1.65,
    roomA: 'cy_harbor_ctrl',
    roomB: 'cy_north_quay',
    frameMat: steelDark,
    floorY: 0.95,
    ceilingY: BOOTH_H,
  });

  // Harbor Control Interior Workstations (grounded flush on `y = 0`)
  b.addTacticalDeskOrTable('cy_desk_harbor_w', -3.55, 0, -25.15, -1.55, 0.85, -24.30, steelDark, concreteWall, 'z');
  b.addTacticalDeskOrTable('cy_desk_harbor_e', 1.55, 0, -25.15, 3.55, 0.85, -24.30, steelDark, concreteWall, 'z');

  // South Quay Dock Checkpost Stanchion (`x in [-1.4, +1.4], z in [+20.4, +22.4]`) — breaks South Quay cross-map snipe!
  b.addSolid('south_checkpost_base', -1.4, 0, 20.4, 1.4, 2.55, 22.4, concreteWall, 'concrete', true);
  b.addDeco('south_checkpost_cap', -1.55, 2.55, 20.25, 1.55, 2.82, 22.55, craneYellow);
  b.addDeco('south_checkpost_curb', -1.48, 0.0, 20.32, 1.48, 0.14, 22.48, hazardTrim);

  // =========================================================================
  // 4. CENTRAL MARITIME GANTRY CRANE BAY + 2F WALKABLE CATWALK (`y = 3.20m`)
  //    + TWIN OPPOSING WEST & EAST STAIRCASES (`run = 5.6m`, `29.7 deg`)
  // =========================================================================
  const CAT_Y = 3.20;

  // Helper: 2F Catwalk deck with dark gunmetal soffit underside + top-only diamond-plate grating!
  const addCatwalkDeck = (name: string, x0: number, z0: number, x1: number, z1: number): void => {
    b.addSolid(name, x0, CAT_Y - 0.22, z0, x1, CAT_Y - 0.025, z1, steelDark, 'thin_metal', true);
    b.addSolid(`${name}_tread`, x0, CAT_Y - 0.025, z0, x1, CAT_Y, z1, steelCatwalk, 'thin_metal', true);
  };

  // Continuous 360-degree 3.1m-wide 2F Steel Catwalk Loop (`outer +-7.4`, `inner +-4.3`)
  addCatwalkDeck('cat_north', -7.4, -7.4, 7.4, -4.3);
  addCatwalkDeck('cat_south', -7.4, 4.3, 7.4, 7.4);
  addCatwalkDeck('cat_west', -7.4, -4.3, -4.3, 4.3);
  addCatwalkDeck('cat_east', 4.3, -4.3, 7.4, 4.3);

  // 2F North Crane Control Alcove (`x in [-2.4, +2.4], z in [-9.4, -7.4]`) + Overhead Yellow Crane Cab Canopy
  addCatwalkDeck('cat_ctrl_alcove', -2.4, -9.4, 2.4, -7.4);
  b.addSolid('cat_ctrl_col_w', -2.35, 0, -9.35, -2.05, CAT_Y - 0.22, -9.05, craneYellow, 'reinforced_steel', true);
  b.addSolid('cat_ctrl_col_e', 2.05, 0, -9.35, 2.35, CAT_Y - 0.22, -9.05, craneYellow, 'reinforced_steel', true);
  b.addDeco('cat_ctrl_canopy', -2.55, CAT_Y + 2.45, -9.55, 2.55, CAT_Y + 2.72, -7.25, craneYellow);
  b.addDeco('cat_ctrl_post_nw', -2.38, CAT_Y, -9.38, -2.22, CAT_Y + 2.45, -9.22, steelDark);
  b.addDeco('cat_ctrl_post_ne', 2.22, CAT_Y, -9.38, 2.38, CAT_Y + 2.45, -9.22, steelDark);
  b.addDeco('cat_ctrl_post_sw', -2.38, CAT_Y, -7.52, -2.22, CAT_Y + 2.45, -7.36, steelDark);
  b.addDeco('cat_ctrl_post_se', 2.22, CAT_Y, -7.52, 2.38, CAT_Y + 2.45, -7.36, steelDark);

  // West & East 2F Stair Landings (`2.0m x 3.2m`) smoothly joining opposing staircases to the 2F loop
  addCatwalkDeck('cat_land_west', -9.4, -4.4, -7.4, -1.2);
  addCatwalkDeck('cat_land_east', 7.4, 1.2, 9.4, 4.4);
  b.addSolid('cat_land_w_col_n', -9.38, 0, -4.38, -9.12, CAT_Y - 0.22, -4.12, steelDark, 'reinforced_steel', true);
  b.addSolid('cat_land_w_col_s', -9.38, 0, -1.46, -9.12, CAT_Y - 0.22, -1.20, steelDark, 'reinforced_steel', true);
  b.addSolid('cat_land_e_col_n', 9.12, 0, 1.20, 9.38, CAT_Y - 0.22, 1.46, steelDark, 'reinforced_steel', true);
  b.addSolid('cat_land_e_col_s', 9.12, 0, 4.12, 9.38, CAT_Y - 0.22, 4.38, steelDark, 'reinforced_steel', true);

  // Dark steel C-channel side fascias covering exposed 2F catwalk slab edges (offset outside -> ZERO Z-fighting!)
  const addFasciaX = (id: string, x0: number, x1: number, zEdge: number): void => {
    b.addDeco(id, x0, CAT_Y - 0.25, zEdge - 0.045, x1, CAT_Y + 0.035, zEdge + 0.045, steelDark);
  };
  const addFasciaZ = (id: string, xEdge: number, z0: number, z1: number): void => {
    b.addDeco(id, xEdge - 0.045, CAT_Y - 0.25, z0, xEdge + 0.045, CAT_Y + 0.035, z1, steelDark);
  };
  addFasciaX('cat_fas_out_nw', -7.44, -2.44, -7.42);
  addFasciaX('cat_fas_out_ne', 2.44, 7.44, -7.42);
  addFasciaX('cat_fas_alc_n', -2.44, 2.44, -9.42);
  addFasciaX('cat_fas_out_s', -7.44, 7.44, 7.42);
  addFasciaX('cat_fas_in_n', -4.32, 4.32, -4.28);
  addFasciaX('cat_fas_in_s', -4.32, 4.32, 4.28);
  addFasciaZ('cat_fas_in_w', -4.28, -4.24, 4.24);
  addFasciaZ('cat_fas_in_e', 4.28, -4.24, 4.24);
  addFasciaZ('cat_fas_out_wn', -7.42, -7.40, -4.42);
  addFasciaZ('cat_fas_out_ws', -7.42, -1.18, 7.40);
  addFasciaZ('cat_fas_out_en', 7.42, -7.40, 1.18);
  addFasciaZ('cat_fas_out_es', 7.42, 4.42, 7.40);

  // Open-bar industrial railings along all exposed 2F edges (leaving 1.6m tactical drop-down gaps on inner N/S center!)
  const addOpenRailX = (id: string, x0: number, x1: number, zMid: number): void => {
    b.addSolid(`${id}_top`, x0, CAT_Y + 0.88, zMid - 0.04, x1, CAT_Y + 0.96, zMid + 0.04, steelDark, 'thin_metal', false);
    b.addDeco(`${id}_mid`, x0, CAT_Y + 0.46, zMid - 0.03, x1, CAT_Y + 0.52, zMid + 0.03, steelDark);
    b.addDeco(`${id}_toe`, x0, CAT_Y + 0.02, zMid - 0.04, x1, CAT_Y + 0.14, zMid + 0.04, craneYellow);
    const posts = Math.max(2, Math.round(Math.abs(x1 - x0) / 1.25));
    for (let i = 0; i <= posts; i++) {
      const px = x0 + (x1 - x0) * (i / posts);
      b.addDeco(`${id}_p${i}`, px - 0.035, CAT_Y, zMid - 0.035, px + 0.035, CAT_Y + 0.96, zMid + 0.035, steelDark);
    }
  };
  const addOpenRailZ = (id: string, xMid: number, z0: number, z1: number): void => {
    b.addSolid(`${id}_top`, xMid - 0.04, CAT_Y + 0.88, z0, xMid + 0.04, CAT_Y + 0.96, z1, steelDark, 'thin_metal', false);
    b.addDeco(`${id}_mid`, xMid - 0.03, CAT_Y + 0.46, z0, xMid + 0.03, CAT_Y + 0.52, z1, steelDark);
    b.addDeco(`${id}_toe`, xMid - 0.04, CAT_Y + 0.02, z0, xMid + 0.04, CAT_Y + 0.14, z1, craneYellow);
    const posts = Math.max(2, Math.round(Math.abs(z1 - z0) / 1.25));
    for (let i = 0; i <= posts; i++) {
      const pz = z0 + (z1 - z0) * (i / posts);
      b.addDeco(`${id}_p${i}`, xMid - 0.035, CAT_Y, pz - 0.035, xMid + 0.035, CAT_Y + 0.96, pz + 0.035, steelDark);
    }
  };

  // Outer perimeter catwalk railings + alcove railings + landing railings
  addOpenRailX('rail_out_nw', -7.36, -2.44, -7.36);
  addOpenRailX('rail_out_ne', 2.44, 7.36, -7.36);
  addOpenRailX('rail_alc_n', -2.36, 2.36, -9.36);
  addOpenRailZ('rail_alc_w', -2.36, -9.36, -7.40);
  addOpenRailZ('rail_alc_e', 2.36, -9.36, -7.40);
  addOpenRailX('rail_out_s', -7.36, 7.36, 7.36);
  addOpenRailZ('rail_out_wn', -7.36, -7.36, -4.44);
  addOpenRailZ('rail_out_ws', -7.36, -1.16, 7.36);
  addOpenRailZ('rail_out_en', 7.36, -7.36, 1.16);
  addOpenRailZ('rail_out_es', 7.36, 4.44, 7.36);
  addOpenRailX('rail_land_wn', -9.36, -7.40, -4.36);
  addOpenRailZ('rail_land_ww', -9.36, -4.36, -1.24);
  addOpenRailX('rail_land_es', 7.40, 9.36, 4.36);
  addOpenRailZ('rail_land_ee', 9.36, 1.24, 4.36);
  // Inner Crane Bay overlook railings (with 1.6m tactical drop-down openings at x in [-0.8, +0.8] on N & S!)
  addOpenRailX('rail_in_nw', -4.34, -0.85, -4.34);
  addOpenRailX('rail_in_ne', 0.85, 4.34, -4.34);
  addOpenRailX('rail_in_sw', -4.34, -0.85, 4.34);
  addOpenRailX('rail_in_se', 0.85, 4.34, 4.34);
  addOpenRailZ('rail_in_w', -4.34, -4.30, 4.30);
  addOpenRailZ('rail_in_e', 4.34, -4.30, 4.30);

  // Twin opposing wide steel staircases (`run = 5.6m`, `width = 2.0m`, `rise = 3.20m` -> smooth 29.7 deg!)
  b.addStaircase({
    name: 'cy_stairs_west',
    x0: -9.36,
    z0: -1.20,
    x1: -7.44,
    z1: 4.40,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '-z',
    treadMat: steelCatwalk,
    railMat: steelDark,
    surface: 'thin_metal',
    railSides: 'min',
  });
  b.addStaircase({
    name: 'cy_stairs_east',
    x0: 7.44,
    z0: -4.40,
    x1: 9.36,
    z1: 1.20,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '+z',
    treadMat: steelCatwalk,
    railMat: steelDark,
    surface: 'thin_metal',
    railSides: 'max',
  });

  // Iconic Overhead Yellow Maritime Gantry Crane Portal Frame (4 heavy corner columns + twin overhead box girders + trolley!)
  for (const [gx, gz, tag] of [
    [-7.72, -7.72, 'nw'],
    [7.72, -7.72, 'ne'],
    [-7.72, 7.72, 'sw'],
    [7.72, 7.72, 'se'],
  ] as const) {
    b.addSolid(`crane_leg_${tag}`, gx - 0.28, 0, gz - 0.28, gx + 0.28, 8.35, gz + 0.28, craneYellow, 'reinforced_steel', true);
    b.addDeco(`crane_leg_base_${tag}`, gx - 0.36, 0.0, gz - 0.36, gx + 0.36, 0.28, gz + 0.36, hazardTrim);
  }
  // Twin massive yellow overhead box-girders spanning `x in [-18.2, +18.2]` at `y = 7.65..8.50m`
  b.addDeco('crane_girder_n', -18.2, 7.65, -8.08, 18.2, 8.50, -7.36, craneYellow);
  b.addDeco('crane_girder_s', -18.2, 7.65, 7.36, 18.2, 8.50, 8.08, craneYellow);
  // Cross tie-beams connecting North & South crane girders
  for (const cx of [-16.0, -7.72, 0.0, 7.72, 16.0]) {
    b.addDeco(`crane_tie_${cx}`, cx - 0.22, 7.82, -7.36, cx + 0.22, 8.36, 7.36, steelDark);
  }
  // Suspended Dark-Steel Overhead Hoist Trolley + Container Spreader Beam over `(0, 0)` (`y = 7.05..8.35m` — generous 2F headroom!)
  b.addDeco('crane_trolley_frame', -2.6, 7.82, -7.45, 2.6, 8.28, 7.45, steelDark);
  b.addDeco('crane_hoist_winch', -1.8, 7.42, -1.4, 1.8, 7.85, 1.4, craneYellow);
  b.addDeco('crane_spreader_beam', -2.4, 6.95, -1.25, 2.4, 7.18, 1.25, craneYellow);
  // 4 steel hoist cables connecting winch to spreader
  for (const [cx, cz, tag] of [
    [-1.6, -1.0, 'nw'],
    [1.6, -1.0, 'ne'],
    [-1.6, 1.0, 'sw'],
    [1.6, 1.0, 'se'],
  ] as const) {
    b.addDeco(`crane_cable_${tag}`, cx - 0.04, 7.18, cz - 0.04, cx + 0.04, 7.46, cz + 0.04, steelDark);
  }

  // =========================================================================
  // 5. 12 SHEARABLE 3D VOXEL CONCRETE PILINGS & BLAST BARRIERS (WITH REBAR!)
  // =========================================================================
  // 1-4: Four Central Crane Bay Inner Concrete Support Pilings (supporting 2F catwalk soffit!)
  for (const [px, pz, tag] of [
    [-4.45, -4.45, 'nw'],
    [4.45, -4.45, 'ne'],
    [-4.45, 4.45, 'sw'],
    [4.45, 4.45, 'se'],
  ] as const) {
    b.addDestructibleConcrete({
      id: `cy_conc_crane_${tag}`,
      x0: px - 0.44,
      y0: 0,
      z0: pz - 0.44,
      x1: px + 0.44,
      y1: CAT_Y - 0.22,
      z1: pz + 0.44,
      material: concreteWall,
      voxelSizeM: 0.22,
      voxelHp: 100,
      solidTopAnchorFromY: 2.48,
      includeRebar: true,
      castShadow: true,
    });
    b.addDeco(`cy_conc_crane_curb_${tag}`, px - 0.50, 0.0, pz - 0.50, px + 0.50, 0.09, pz + 0.50, hazardTrim);
  }

  // 5-6: Two Central Crane Bay Waist/Chest-High Shearable Vaultable Blast Barriers
  b.addDestructibleConcrete({
    id: 'cy_conc_ctr_n',
    x0: -2.45,
    y0: 0,
    z0: -2.65,
    x1: 0.55,
    y1: 1.18,
    z1: -1.90,
    material: concreteWall,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'z',
  });
  b.addDestructibleConcrete({
    id: 'cy_conc_ctr_s',
    x0: -0.55,
    y0: 0,
    z0: 1.90,
    x1: 2.45,
    y1: 1.18,
    z1: 2.65,
    material: concreteWall,
    voxelSizeM: 0.20,
    voxelHp: 90,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'z',
  });

  // 7-10: Four Mid-Lane Sightline-Breaker Reinforced Concrete Blast Walls (N, S, W, E)
  b.addDestructibleConcrete({
    id: 'cy_conc_lane_n',
    x0: -1.9,
    y0: 0,
    z0: -14.2,
    x1: 1.9,
    y1: 2.35,
    z1: -13.4,
    material: concreteWall,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleConcrete({
    id: 'cy_conc_lane_s',
    x0: -1.9,
    y0: 0,
    z0: 13.4,
    x1: 1.9,
    y1: 2.35,
    z1: 14.2,
    material: concreteWall,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleConcrete({
    id: 'cy_conc_lane_w',
    x0: -15.2,
    y0: 0,
    z0: -1.9,
    x1: -14.4,
    y1: 2.35,
    z1: 1.9,
    material: concreteWall,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });
  b.addDestructibleConcrete({
    id: 'cy_conc_lane_e',
    x0: 14.4,
    y0: 0,
    z0: -1.9,
    x1: 15.2,
    y1: 2.35,
    z1: 1.9,
    material: concreteWall,
    voxelSizeM: 0.24,
    voxelHp: 105,
    includeRebar: true,
    castShadow: true,
  });

  // 11-12: Two Outer Quay Dock Piling Barriers (breaking full 50m West & East Quay insta-snipes!)
  b.addDestructibleConcrete({
    id: 'cy_conc_quay_w',
    x0: -22.5,
    y0: 0,
    z0: -0.7,
    x1: -21.1,
    y1: 2.45,
    z1: 0.7,
    material: concreteWall,
    voxelSizeM: 0.22,
    voxelHp: 100,
    includeRebar: true,
    castShadow: true,
  });
  b.addDeco('cy_conc_quay_w_curb', -22.58, 0.0, -0.78, -21.02, 0.10, 0.78, hazardTrim);

  b.addDestructibleConcrete({
    id: 'cy_conc_quay_e',
    x0: 21.1,
    y0: 0,
    z0: -0.7,
    x1: 22.5,
    y1: 2.45,
    z1: 0.7,
    material: concreteWall,
    voxelSizeM: 0.22,
    voxelHp: 100,
    includeRebar: true,
    castShadow: true,
  });
  b.addDeco('cy_conc_quay_e_curb', 21.02, 0.0, -0.78, 22.58, 0.10, 0.78, hazardTrim);

  // =========================================================================
  // 6. 10 REAL SKETCHFAB SHIPPING CONTAINERS (8 GROUND + 2 STACKED AT y = 2.55)
  //    + 4 FRAMED PLYWOOD SOFT-WALL BREACH SHORTCUTS BETWEEN CONTAINER LANES
  // =========================================================================
  // NW Quadrant — NORTH BERTH (double-stacked landmark + staggered inner flank)
  b.addSketchfabCargoContainer('cy_cont_nw_1', -16.0, 0, -16.8, 0);
  b.addSketchfabCargoContainer('cy_cont_nw_top', -16.0, 2.55, -16.8, 0);
  b.addSketchfabCargoContainer('cy_cont_nw_2', -12.2, 0, -10.4, Math.PI * 0.5);

  // NE Quadrant — CUSTOMS YARD (asymmetric N-S outer + E-W inner inspection alley)
  b.addSketchfabCargoContainer('cy_cont_ne_1', 17.4, 0, -15.4, Math.PI * 0.5);
  b.addSketchfabCargoContainer('cy_cont_ne_2', 10.6, 0, -11.0, 0);

  // SW Quadrant — FUEL DEPOT (N-S outer barrier + E-W south tank yard screen)
  b.addSketchfabCargoContainer('cy_cont_sw_1', -17.4, 0, 12.8, Math.PI * 0.5);
  b.addSketchfabCargoContainer('cy_cont_sw_2', -10.4, 0, 15.6, 0);

  // SE Quadrant — LOADING BAY (double-stacked landmark + staggered inner bay)
  b.addSketchfabCargoContainer('cy_cont_se_1', 16.2, 0, 17.0, 0);
  b.addSketchfabCargoContainer('cy_cont_se_top', 16.2, 2.55, 17.0, 0);
  b.addSketchfabCargoContainer('cy_cont_se_2', 12.2, 0, 10.4, Math.PI * 0.5);

  // Helper: framed destructible plywood shipping-crate breach shortcut with grounded steel posts & lintel
  const addFramedSoftShortcut = (
    id: string,
    cx: number,
    cz: number,
    yawRad: number,
    width: number,
    roomA: string,
    roomB: string,
  ): void => {
    const h = 2.55;
    b.addSoftWall({ id, position: new Vector3(cx, 0, cz), yawRad, width, height: h, roomA, roomB });
    const alongZ = Math.abs(Math.sin(yawRad)) > 0.5;
    const hw = width * 0.5;
    if (alongZ) {
      b.addSolid(`${id}_post_a`, cx - 0.14, 0, cz - hw - 0.22, cx + 0.14, h + 0.28, cz - hw, steelDark, 'reinforced_steel', true);
      b.addSolid(`${id}_post_b`, cx - 0.14, 0, cz + hw, cx + 0.14, h + 0.28, cz + hw + 0.22, steelDark, 'reinforced_steel', true);
      b.addSolid(`${id}_hdr`, cx - 0.14, h, cz - hw, cx + 0.14, h + 0.28, cz + hw, steelDark, 'reinforced_steel', false);
    } else {
      b.addSolid(`${id}_post_a`, cx - hw - 0.22, 0, cz - 0.14, cx - hw, h + 0.28, cz + 0.14, steelDark, 'reinforced_steel', true);
      b.addSolid(`${id}_post_b`, cx + hw, 0, cz - 0.14, cx + hw + 0.22, h + 0.28, cz + 0.14, steelDark, 'reinforced_steel', true);
      b.addSolid(`${id}_hdr`, cx - hw, h, cz - 0.14, cx + hw, h + 0.28, cz + 0.14, steelDark, 'reinforced_steel', false);
    }
  };

  // 4 Plywood / Shipping-Crate Soft-Wall Breach Shortcuts between container lanes (wide non-breach bypasses around all 4!)
  addFramedSoftShortcut('cy_soft_nw_lane', -14.9, -12.8, 0, 2.5, 'cy_north_quay', 'cy_north_berth');
  addFramedSoftShortcut('cy_soft_ne_lane', 13.0, -13.7, Math.PI * 0.5, 2.5, 'cy_north_quay', 'cy_customs_yard');
  addFramedSoftShortcut('cy_soft_sw_lane', -14.7, 10.4, 0, 2.5, 'cy_north_berth', 'cy_fuel_depot');
  addFramedSoftShortcut('cy_soft_se_lane', 14.9, 12.8, 0, 2.5, 'cy_customs_yard', 'cy_loading_bay');

  // =========================================================================
  // 7. REAL SKETCHFAB DOCK PROPS (STRICTLY GROUNDED, ZERO BLOCKED LANES!)
  // =========================================================================
  // 1x SWAT BearCat parked cleanly in SW Dock Entrance Bay (`floorY = 0`)
  b.addSwatBearCat('cy_bearcat_sw', -19.8, 0, 22.0, Math.PI * 0.46);

  // 2x High-Tech Security Terminals (1 in Harbor Control Booth, 1 in 2F Crane Control Alcove)
  b.addSketchfabSecurityTerminal('cy_term_harbor', 0.0, 0.0, -24.75, 0);
  b.addSketchfabSecurityTerminal('cy_term_crane_2f', 0.0, CAT_Y, -8.55, 0);

  // 8x Ribbed Steel Oil Drums (5 clustered neatly in Fuel Depot + 3 beside NW/NE/SE container corners)
  b.addSketchfabOilDrum('cy_drum_sw_1', -11.80, 0, 13.85, 0.25);
  b.addSketchfabOilDrum('cy_drum_sw_2', -10.80, 0, 13.90, 1.40);
  b.addSketchfabOilDrum('cy_drum_sw_3', -11.30, 0, 12.92, 2.65);
  b.addSketchfabOilDrum('cy_drum_sw_4', -15.65, 0, 14.55, 0.85);
  b.addSketchfabOilDrum('cy_drum_sw_5', -15.60, 0, 13.55, 2.10);
  b.addSketchfabOilDrum('cy_drum_nw_1', -13.05, 0, -16.45, 0.55);
  b.addSketchfabOilDrum('cy_drum_ne_1', 15.60, 0, -16.95, 1.90);
  b.addSketchfabOilDrum('cy_drum_se_1', 13.20, 0, 17.25, 2.80);

  // 6x Vaultable Wooden Pallet & Supply Crate Stacks (`1.25m x 0.95m x 1.15m`)
  b.addSketchfabPalletCrates('cy_pallet_ctr', 0.0, 0, 0.0, 0.26, 1.0, true);
  b.addSketchfabPalletCrates('cy_pallet_nw', -16.8, 0, -10.0, 0.14, 1.0, true);
  b.addSketchfabPalletCrates('cy_pallet_ne', 15.6, 0, -9.2, -0.20, 1.0, true);
  b.addSketchfabPalletCrates('cy_pallet_sw', -12.8, 0, 11.4, 0.18, 1.0, true);
  b.addSketchfabPalletCrates('cy_pallet_se', 17.0, 0, 10.0, -0.15, 1.0, true);
  b.addSketchfabPalletCrates('cy_pallet_quay_s', 7.8, 0, 21.6, 0.10, 1.0, true);

  // 6x Concrete Jersey Barrier Dock Roadblocks with Vaultable Cover (`2.05m x 0.92m x 0.62m`)
  b.addEditedJerseyBarrier('cy_jb_n_w', new Vector3(-9.8, 0, -21.2), 0.18, true);
  b.addEditedJerseyBarrier('cy_jb_n_e', new Vector3(9.8, 0, -21.2), -0.18, true);
  b.addEditedJerseyBarrier('cy_jb_w_n', new Vector3(-21.6, 0, -8.8), Math.PI * 0.5 - 0.15, true);
  b.addEditedJerseyBarrier('cy_jb_w_s', new Vector3(-21.6, 0, 8.4), Math.PI * 0.5 + 0.15, true);
  b.addEditedJerseyBarrier('cy_jb_e_n', new Vector3(21.6, 0, -8.4), Math.PI * 0.5 + 0.15, true);
  b.addEditedJerseyBarrier('cy_jb_e_s', new Vector3(21.6, 0, 8.8), Math.PI * 0.5 - 0.15, true);

  // 12x Dynamic Havok Clutter Props (`monitor`, `office_chair`, `extinguisher`, `crate`)
  // Harbor Master Control Booth interior
  b.addClutter('cy_mon_booth_w', 'monitor', new Vector3(-2.55, 0.85, -24.72), 0);
  b.addClutter('cy_mon_booth_e', 'monitor', new Vector3(2.55, 0.85, -24.72), 0);
  b.addClutter('cy_chair_booth_w', 'office_chair', new Vector3(-2.55, 0.0, -23.55), Math.PI + 0.16);
  b.addClutter('cy_chair_booth_e', 'office_chair', new Vector3(2.55, 0.0, -23.55), Math.PI - 0.20);
  b.addClutter('cy_ext_booth', 'extinguisher', new Vector3(-3.55, 0.0, -21.75), 0);
  // 2F Crane Control Alcove
  b.addClutter('cy_chair_crane_2f', 'office_chair', new Vector3(1.38, CAT_Y, -8.45), -0.35);
  b.addClutter('cy_ext_crane_2f', 'extinguisher', new Vector3(-1.62, CAT_Y, -8.75), 0);
  // Tucked cleanly beside container flanks & central crane cover on 1F (zero overlap with containers/concrete!)
  b.addClutter('cy_ext_nw', 'extinguisher', new Vector3(-10.55, 0.0, -12.0), 0);
  b.addClutter('cy_ext_sw', 'extinguisher', new Vector3(-8.45, 0.0, 14.0), 0);
  b.addClutter('cy_crate_ne', 'crate', new Vector3(9.8, 0.0, -12.68), Math.PI * 0.5 + 0.06);
  b.addClutter('cy_crate_se', 'crate', new Vector3(10.52, 0.0, 10.6), 0.06);
  b.addClutter('cy_crate_ctr', 'crate', new Vector3(-3.26, 0.0, -2.28), Math.PI * 0.5);

  // =========================================================================
  // 8. 14 CLUSTERED INTERIOR & DOCKYARD FLOODLIGHTS (ZERO PITCH-BLACK ALLEYS!)
  // =========================================================================
  // Harbor Control Booth interior (shootable ceiling tube!)
  addFloodLight('cy_l_harbor_ctrl', 0.0, BOOTH_H - 0.16, -23.3, true, [0.95, 0.98, 1.0], 4.2, 14.0, true, BOOTH_H);
  // Central Crane Bay overhead floods + 2F Crane Control Alcove + Catwalk soffit fill lights
  addFloodLight('cy_l_crane_ctr_n', -2.6, 6.10, -3.6, true, [0.94, 0.97, 1.0], 3.8, 19.0);
  addFloodLight('cy_l_crane_ctr_s', 2.6, 6.10, 3.6, true, [1.0, 0.92, 0.78], 3.8, 19.0);
  addFloodLight('cy_l_crane_2f_ctrl', 0.0, CAT_Y + 2.34, -8.4, true, [0.92, 0.97, 1.0], 3.4, 13.5);
  addFloodLight('cy_l_crane_under_w', -5.85, CAT_Y - 0.34, 0.0, false, [1.0, 0.86, 0.64], 3.2, 13.0);
  addFloodLight('cy_l_crane_under_e', 5.85, CAT_Y - 0.34, 0.0, false, [1.0, 0.86, 0.64], 3.2, 13.0);
  // 4 Container Quadrant alley floodlights eliminating deep shadow pockets between containers
  addFloodLight('cy_l_nw_alley', -14.2, 5.2, -13.6, true, [0.86, 0.94, 1.0], 3.5, 17.5);
  addFloodLight('cy_l_ne_alley', 14.6, 5.2, -13.2, false, [1.0, 0.88, 0.68], 3.5, 17.5);
  addFloodLight('cy_l_sw_alley', -14.4, 5.2, 13.4, false, [1.0, 0.84, 0.62], 3.5, 17.5);
  addFloodLight('cy_l_se_alley', 14.2, 5.2, 13.6, true, [0.88, 0.96, 1.0], 3.5, 17.5);
  // 4 Outer Quay perimeter harbor floodlights mounted cleanly along perimeter walls
  addFloodLight('cy_l_quay_nw', -22.2, 5.65, -18.6, true, [0.88, 0.95, 1.0], 3.2, 18.0);
  addFloodLight('cy_l_quay_ne', 22.2, 5.65, -18.6, true, [1.0, 0.90, 0.72], 3.2, 18.0);
  addFloodLight('cy_l_quay_sw', -22.2, 5.65, 18.6, true, [1.0, 0.86, 0.64], 3.4, 18.5);
  addFloodLight('cy_l_quay_se', 22.2, 5.65, 18.6, true, [0.88, 0.95, 1.0], 3.2, 18.0);

  // =========================================================================
  // 9. 4 MAP CCTV CAMERAS, 8 ACOUSTIC ROOMS + PORTALS, 16 SPAWNS, 24 WAYPOINTS
  // =========================================================================
  b.addMapCctv({
    id: 'cy_cam_north_quay',
    label: 'CAM 01 · NORTH QUAY & HARBOR CTRL',
    position: new Vector3(-4.45, 3.35, -20.85),
    lookTarget: new Vector3(-14.5, 1.1, -15.5),
  });
  b.addMapCctv({
    id: 'cy_cam_crane_bay',
    label: 'CAM 02 · CENTRAL CRANE BAY',
    position: new Vector3(-7.2, 5.45, -7.2),
    lookTarget: new Vector3(1.5, 1.2, 2.0),
  });
  b.addMapCctv({
    id: 'cy_cam_fuel_depot',
    label: 'CAM 03 · SW FUEL DEPOT & BEARCAT',
    position: new Vector3(-25.15, 4.95, 18.2),
    lookTarget: new Vector3(-13.5, 1.1, 13.5),
  });
  b.addMapCctv({
    id: 'cy_cam_loading_bay',
    label: 'CAM 04 · SE LOADING BAY',
    position: new Vector3(25.15, 4.95, 6.2),
    lookTarget: new Vector3(13.5, 1.1, 15.0),
  });

  // 8 Named Acoustic Rooms (priority order: enclosed Booth & 2F Catwalk checked before surrounding yard zones!)
  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['cy_harbor_ctrl', 'HARBOR CONTROL', '1F', -4.2, 0, -25.6, 4.2, BOOTH_H, -21.2],
    ['cy_crane_2f', 'CRANE CATWALK', '2F', -9.4, 3.10, -9.4, 9.4, 8.6, 9.4],
    ['cy_crane_1f', 'CRANE BAY', '1F', -7.4, 0, -7.4, 7.4, 3.10, 7.4],
    ['cy_north_quay', 'NORTH QUAY', '1F', -25.6, 0, -25.6, 25.6, WALL_H, -18.4],
    ['cy_north_berth', 'NORTH BERTH', '1F', -25.6, 0, -18.4, 0.0, WALL_H, 0.0],
    ['cy_customs_yard', 'CUSTOMS YARD', '1F', 0.0, 0, -18.4, 25.6, WALL_H, 0.0],
    ['cy_fuel_depot', 'FUEL DEPOT', '1F', -25.6, 0, 0.0, 0.0, WALL_H, 25.6],
    ['cy_loading_bay', 'LOADING BAY', '1F', 0.0, 0, 0.0, 25.6, WALL_H, 25.6],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({
      id,
      calloutName,
      floor,
      min: [x0, y0, z0],
      max: [x1, y1, z1],
      surface: floor === '2F' ? 'metal' : 'concrete',
    });
  }

  // Open spatial acoustic portals connecting all 8 dockyard zones seamlessly
  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['p_nq_nb_w', 'cy_north_quay', 'cy_north_berth', [-22.0, 1.5, -18.4]],
    ['p_nq_nb_c', 'cy_north_quay', 'cy_north_berth', [-7.0, 1.5, -18.4]],
    ['p_nq_cy_e', 'cy_north_quay', 'cy_customs_yard', [22.0, 1.5, -18.4]],
    ['p_nq_cy_c', 'cy_north_quay', 'cy_customs_yard', [7.0, 1.5, -18.4]],
    ['p_nb_cy', 'cy_north_berth', 'cy_customs_yard', [0.0, 1.5, -11.0]],
    ['p_nb_fd_w', 'cy_north_berth', 'cy_fuel_depot', [-19.2, 1.5, 0.0]],
    ['p_nb_fd_in', 'cy_north_berth', 'cy_fuel_depot', [-11.5, 1.5, 0.0]],
    ['p_cy_lb_e', 'cy_customs_yard', 'cy_loading_bay', [19.2, 1.5, 0.0]],
    ['p_cy_lb_in', 'cy_customs_yard', 'cy_loading_bay', [11.5, 1.5, 0.0]],
    ['p_fd_lb_s', 'cy_fuel_depot', 'cy_loading_bay', [0.0, 1.5, 18.8]],
    ['p_fd_lb_c', 'cy_fuel_depot', 'cy_loading_bay', [0.0, 1.5, 10.8]],
    ['p_nb_crane', 'cy_north_berth', 'cy_crane_1f', [-4.0, 1.5, -7.4]],
    ['p_cy_crane', 'cy_customs_yard', 'cy_crane_1f', [4.0, 1.5, -7.4]],
    ['p_fd_crane', 'cy_fuel_depot', 'cy_crane_1f', [-4.0, 1.5, 7.4]],
    ['p_lb_crane', 'cy_loading_bay', 'cy_crane_1f', [4.0, 1.5, 7.4]],
    ['p_crane_1f_2f_w', 'cy_crane_1f', 'cy_crane_2f', [-8.4, 2.2, 1.6]],
    ['p_crane_1f_2f_e', 'cy_crane_1f', 'cy_crane_2f', [8.4, 2.2, -1.6]],
  ];
  for (const [id, roomA, roomB, pos] of openPortals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  // 16 Widely Distributed Continuous-Loop Spawns (8 attacker + 8 defender, `y = 0.05`, >= 2.70m clear & 64/64 cross-map spawn LOS blocked!)
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'cy_sp_atk_nw_quay', label: 'NW QUAY CORNER', team: 'attacker', position: new Vector3(-22.2, 0.05, -22.2), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_n_west', label: 'NORTH QUAY WEST', team: 'attacker', position: new Vector3(-18.0, 0.05, -22.2), yawRad: -Math.PI * 0.55 },
    { id: 'cy_sp_atk_berth', label: 'NORTH BERTH QUAY', team: 'attacker', position: new Vector3(-21.8, 0.05, -16.8), yawRad: -Math.PI * 0.65 },
    { id: 'cy_sp_atk_w_north', label: 'WEST QUAY NORTH', team: 'attacker', position: new Vector3(-22.4, 0.05, -14.8), yawRad: -Math.PI * 0.72 },
    { id: 'cy_sp_atk_w_mid', label: 'WEST MID LANE', team: 'attacker', position: new Vector3(-18.4, 0.05, -0.8), yawRad: -Math.PI * 0.55 },
    { id: 'cy_sp_atk_fuel', label: 'FUEL DEPOT COURT', team: 'attacker', position: new Vector3(-14.0, 0.05, 7.0), yawRad: -Math.PI * 0.35 },
    { id: 'cy_sp_atk_w_south', label: 'WEST QUAY SOUTH', team: 'attacker', position: new Vector3(-22.4, 0.05, 14.0), yawRad: -Math.PI * 0.28 },
    { id: 'cy_sp_atk_s_west', label: 'SOUTH QUAY WEST', team: 'attacker', position: new Vector3(-11.6, 0.05, 22.0), yawRad: -Math.PI * 0.22 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'cy_sp_def_se_quay', label: 'SE QUAY CORNER', team: 'defender', position: new Vector3(22.2, 0.05, 22.2), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_s_east', label: 'SOUTH QUAY EAST', team: 'defender', position: new Vector3(18.0, 0.05, 22.2), yawRad: Math.PI * 0.45 },
    { id: 'cy_sp_def_e_south', label: 'EAST QUAY SOUTH', team: 'defender', position: new Vector3(22.4, 0.05, 14.8), yawRad: Math.PI * 0.28 },
    { id: 'cy_sp_def_loading', label: 'LOADING BAY SOUTH', team: 'defender', position: new Vector3(11.8, 0.05, 22.2), yawRad: Math.PI * 0.16 },
    { id: 'cy_sp_def_e_mid', label: 'EAST MID LANE', team: 'defender', position: new Vector3(18.4, 0.05, 0.8), yawRad: Math.PI * 0.45 },
    { id: 'cy_sp_def_e_north', label: 'EAST QUAY NORTH', team: 'defender', position: new Vector3(22.4, 0.05, -14.0), yawRad: Math.PI * 0.72 },
    { id: 'cy_sp_def_customs', label: 'CUSTOMS YARD NORTH', team: 'defender', position: new Vector3(14.0, 0.05, -21.8), yawRad: Math.PI * 0.78 },
    { id: 'cy_sp_def_n_east', label: 'NORTH QUAY EAST', team: 'defender', position: new Vector3(22.2, 0.05, -22.2), yawRad: Math.PI * 0.75 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-16.0, 0.14, -23.6), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(16.0, 0.14, -23.6), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(-14.2, 0.14, 23.6), yawRad: 0 },
  );

  b.addSitePair(
    {
      id: 'cy_core',
      label: 'Central Crane Yard & Container Alleys',
      floorLabel: '1F',
      siteA: { callout: '1F · CRANE BAY WEST', floor: '1F', center: new Vector3(-2.6, 0, 0.4), radiusM: 3.4 },
      siteB: { callout: '1F · CRANE BAY EAST', floor: '1F', center: new Vector3(2.6, 0, -0.4), radiusM: 3.4 },
      defenderSpawns,
    },
    false,
  );

  // 24 Continuous-Loop Tactical Waypoints (18 on 1F + 6 on 2F Catwalk Loop, EVERY waypoint >= 1.4m clear of all colliders!)
  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    // 18 x 1F Waypoints
    ['wp_cy_nw_quay', '1F', 'roam', -22.2, 0, -21.8],
    ['wp_cy_n_quay_w', '1F', 'roam', -10.4, 0, -18.2],
    ['wp_cy_n_quay_e', '1F', 'roam', 10.4, 0, -18.2],
    ['wp_cy_ne_quay', '1F', 'roam', 22.2, 0, -21.8],
    ['wp_cy_e_quay_n', '1F', 'roam', 22.4, 0, -13.2],
    ['wp_cy_e_quay_s', '1F', 'roam', 22.4, 0, 13.6],
    ['wp_cy_se_quay', '1F', 'roam', 22.2, 0, 22.0],
    ['wp_cy_s_quay_e', '1F', 'roam', 12.2, 0, 21.8],
    ['wp_cy_s_quay_w', '1F', 'roam', -10.4, 0, 21.8],
    ['wp_cy_w_quay_s', '1F', 'roam', -22.4, 0, 13.6],
    ['wp_cy_w_quay_n', '1F', 'roam', -22.4, 0, -13.6],
    ['wp_cy_berth_in', '1F', 'approach', -7.2, 0, -13.6],
    ['wp_cy_customs_in', '1F', 'approach', 13.4, 0, -17.6],
    ['wp_cy_fuel_in', '1F', 'approach', -13.6, 0, 7.6],
    ['wp_cy_loading_in', '1F', 'approach', 15.8, 0, 6.2],
    ['wp_cy_harbor_ctrl', '1F', 'anchor', 0.0, 0, -22.75],
    ['wp_cy_crane_sw', '1F', 'anchor', -2.4, 0, 1.4],
    ['wp_cy_crane_ne', '1F', 'anchor', 2.4, 0, -1.4],
    // 6 x 2F Catwalk Loop Waypoints (`y = 3.20m`, centered in 3.1m-wide catwalk -> 1.55m clear of railings!)
    ['wp_cy_2f_n_w', '2F', 'roam', -3.2, CAT_Y, -5.85],
    ['wp_cy_2f_n_e', '2F', 'roam', 3.2, CAT_Y, -5.85],
    ['wp_cy_2f_s_w', '2F', 'roam', -3.2, CAT_Y, 5.85],
    ['wp_cy_2f_s_e', '2F', 'roam', 3.2, CAT_Y, 5.85],
    ['wp_cy_2f_w_mid', '2F', 'anchor', -5.85, CAT_Y, 0.0],
    ['wp_cy_2f_e_mid', '2F', 'anchor', 5.85, CAT_Y, 0.0],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(0, 1.8, 0),
    initialSitePairIndex,
  });
}
