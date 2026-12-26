import { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { forgeMultiChannelPbrMaterial } from '../engine/pbrMaterialForge';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * CARGO DOCKYARD — Elongated Sunlit Maritime Container Port (60m x 42m)
 *
 * Inspired by CoD: Cargo / Shipment Expanded and CS: Nuke Yard with an unmistakable wide-screen
 * harbor silhouette (`X in [-30..+30], Z in [-21..+21]`) and ZERO dead ends:
 * - Bright Coastal Daylight Sky over a damp concrete pier deck marked with yellow berth aprons
 *   and embedded steel crane rail tracks.
 * - West Sector (`X in [-30..-10]`): Customs Freight Warehouse — semi-enclosed corrugated steel
 *   and brick terminal with 3 wide roll-up bay openings, 2 shatterable office windows, barricaded
 *   side doors, and destructible brick/concrete/wood interior structure.
 * - Center-Span (`X in [-6.5..+6.5]`): Soaring 2F Maritime Gantry Crane Bridge (`y = 3.40m`)
 *   spanning N-S across the port with twin 3.0m wide industrial staircases (`height/run = 0.515`),
 *   an elevated East Container-Top Catwalk spur, and destructible sheet-metal sniper shields.
 * - Center-East (`X in [+6.5..+21]`): Staggered Shipping Container Yard — crimson, navy, ochre,
 *   and forest shipping containers plus Thin-Instanced Sketchfab containers arranged into
 *   asymmetric diagonal CQB alleys, TWO walk-through open container tunnels, and wooden cargo stacks.
 * - Far-East Berth (`X in [+21..+30]`): Fuel & Hazardous Tank Farm — horizontal fuel storage tanks,
 *   oil drum clusters, parked armored SWAT BearCat checkpoint, concrete blast barrier, and steel baffle.
 *
 * All-material 3D voxel destruction (16 volumes across concrete, brick, wood, and metal) +
 * 4 soft-wall breach shortcuts + 2 shatterable windows + 2 door barricades + 12 dynamic Havok props.
 */
export function buildCargoYardMap(
  scene: Scene,
  assetRegistry?: TacticalAssetRegistry,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'cargo_yard', assetRegistry);

  // Crisp bright coastal harbor atmospheric perspective haze
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0038;
  scene.fogColor = new Color3(0.70, 0.81, 0.90);

  // =========================================================================
  // 1. MULTI-CHANNEL FORGED PBR MATERIAL PALETTE (CLEAN MERGED BUCKETS)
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

  // Wet weathered concrete maritime pier deck
  const deckConcrete = registerForged(
    'deck_pier',
    'wet_concrete_floor',
    { baseHex: '#59636e', accentHex: '#2a323b', seed: 109, size: 256, normalStrength: 1.35, uvScale: 0.68 },
    false,
  );
  deckConcrete.roughness = 0.78;
  deckConcrete.specularIntensity = 0.34;

  // Sun-washed harbor formwork concrete (seawall plinths + destructible concrete volumes)
  const concreteWall = registerForged(
    'concrete_quay',
    'formwork_concrete',
    { baseHex: '#86909a', accentHex: '#3c454f', seed: 127, size: 256, normalStrength: 2.5, uvScale: 0.62 },
    true,
  );
  concreteWall.roughness = 0.84;

  // Coastal weathered industrial warehouse brick (Customs Warehouse + destructible brick walls)
  const brickWarehouse = registerForged(
    'brick_customs',
    'tactical_brick',
    { baseHex: '#8f503f', accentHex: '#2f1e1a', seed: 137, size: 256, normalStrength: 2.95, uvScale: 0.85 },
    true,
  );

  // Marine slate-blue corrugated steel siding (Warehouse + destructible sheet-metal shields/baffles)
  const warehouseClad = registerForged(
    'warehouse_clad',
    'corrugated_steel',
    { baseHex: '#43607c', accentHex: '#1b2b3b', seed: 149, size: 256, normalStrength: 2.9, uvScale: 1.05 },
    true,
  );
  warehouseClad.roughness = 0.54;
  warehouseClad.metallic = 0.44;

  // Warm pine freight crate lumber (destructible wooden cargo stacks)
  const woodCrate = registerForged(
    'wood_freight',
    'plywood_softwall',
    { baseHex: '#b2834e', accentHex: '#4a331c', seed: 161, size: 256, normalStrength: 2.45, uvScale: 0.95 },
    true,
  );

  // Iconic maritime gantry crane safety yellow-ochre steel
  const craneYellow = registerForged(
    'crane_yellow',
    'brushed_metal_trim',
    { baseHex: '#dc9c20', accentHex: '#50370a', seed: 173, size: 256, normalStrength: 0.90, uvScale: 0.85 },
    true,
  );
  craneYellow.roughness = 0.58;
  craneYellow.metallic = 0.36;
  craneYellow.environmentIntensity = 0.56;

  // Heavy dark gunmetal marine steel (gantry rails, catwalk soffits, railings, stringers, saddles)
  const steelDark = registerForged(
    'steel_dark',
    'brushed_metal_trim',
    { baseHex: '#2d3744', accentHex: '#141a21', seed: 191, size: 256, normalStrength: 0.72, uvScale: 0.90 },
    true,
  );

  // Galvanized marine diamond-plate deck for 2F Gantry Crane Bridge & stair treads
  const steelCatwalk = registerForged(
    'steel_diamond',
    'diamond_plate',
    { baseHex: '#5e6b7a', accentHex: '#242c35', seed: 211, size: 256, normalStrength: 2.3, uvScale: 1.25 },
    true,
  );

  // Colorful corrugated maritime shipping container finishes
  const contCrimson = registerForged(
    'cont_crimson',
    'corrugated_steel',
    { baseHex: '#b6343a', accentHex: '#3b1014', seed: 223, size: 256, normalStrength: 3.1, uvScale: 1.15 },
    true,
  );
  const contNavy = registerForged(
    'cont_navy',
    'corrugated_steel',
    { baseHex: '#26598d', accentHex: '#0f243d', seed: 227, size: 256, normalStrength: 3.1, uvScale: 1.15 },
    true,
  );
  const contOchre = registerForged(
    'cont_ochre',
    'corrugated_steel',
    { baseHex: '#c67f28', accentHex: '#3f280e', seed: 233, size: 256, normalStrength: 3.1, uvScale: 1.15 },
    true,
  );
  const contForest = registerForged(
    'cont_forest',
    'corrugated_steel',
    { baseHex: '#286c4d', accentHex: '#0e2c1f', seed: 239, size: 256, normalStrength: 3.1, uvScale: 1.15 },
    true,
  );

  // Matte yellow/black harbor berth safety markings
  const hazardTrim = registerForged(
    'hazard_quay',
    'hazard_stripe',
    { baseHex: '#e6a924', accentHex: '#1c2026', seed: 229, size: 256, normalStrength: 1.4, uvScale: 1.35 },
    false,
  );
  hazardTrim.roughness = 0.80;
  hazardTrim.specularIntensity = 0.20;

  // Warm daylight harbor floodlight emissive
  const lampGlow = new StandardMaterial('cy_lamp_glow', scene);
  lampGlow.emissiveColor = new Color3(2.30, 2.12, 1.72);
  lampGlow.diffuseColor = Color3.Black();
  lampGlow.specularColor = Color3.Black();
  lampGlow.disableLighting = true;
  b.registerMaterial(lampGlow);

  // Bright coastal daylight maritime sky dome
  b.addSkyBackdrop('#216db5', '#82bce0', '#cfe2ef');

  // Helper: clean upright maritime sector sign batched into single CqbMapBuilder atlas (1 DC total, ZERO '//'!)
  const addBerthSign = (
    name: string,
    x: number,
    y: number,
    z: number,
    yawRad: number,
    title: string,
    subtitle: string,
    accentHex: string,
    width = 2.65,
    height = 0.84,
  ): void => {
    b.addWallSign({
      name,
      x,
      y,
      z,
      yawRad,
      title,
      subtitle,
      accentHex,
      width,
      height,
      emissive: true,
      grime: true,
    });
  };

  // Helper: dockyard floodlight fixture + glowing lens + clustered PointLight (0 extra DC, lean shadow pass)
  // Pass mountFixture = false for open-sky fill lights that have no roof/bridge overhead so zero boxes float in open sky.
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
    mountFixture = true,
  ): void => {
    if (mountFixture) {
      const hw = alongX ? 0.65 : 0.18;
      const hd = alongX ? 0.18 : 0.65;
      b.addDeco(`${id}_hous`, x - hw, y + 0.04, z - hd, x + hw, y + 0.16, z + hd, steelDark, false);
      if (!shootableFixture) {
        b.addDeco(`${id}_lens`, x - hw * 0.84, y - 0.03, z - hd * 0.72, x + hw * 0.84, y + 0.04, z + hd * 0.72, lampGlow, false);
      }
    }
    b.addRoomLight({
      id,
      position: new Vector3(x, y - 0.25, z),
      color: lightColor,
      intensity,
      range,
      shootableFixture,
      ceilingY: ceilingY ?? y + 0.14,
      flushMount: true,
      alongX,
    });
  };

  // Helper: solid colorful corrugated shipping container with dark steel corner rails
  const addColorContainer = (
    name: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    mat: PBRMaterial,
  ): void => {
    b.addSolid(name, x0, y0, z0, x1, y1, z1, mat, 'reinforced_steel', true);
    const t = 0.14;
    b.addDeco(`${name}_tn`, x0 - 0.02, y1 - t, z0 - 0.02, x1 + 0.02, y1 + 0.02, z0 + t, steelDark);
    b.addDeco(`${name}_ts`, x0 - 0.02, y1 - t, z1 - t, x1 + 0.02, y1 + 0.02, z1 + 0.02, steelDark);
    b.addDeco(`${name}_bn`, x0 - 0.02, y0, z0 - 0.02, x1 + 0.02, y0 + 0.14, z0 + t, steelDark);
    b.addDeco(`${name}_bs`, x0 - 0.02, y0, z1 - t, x1 + 0.02, y0 + 0.14, z1 + 0.02, steelDark);
    b.addDeco(`${name}_p1`, x0 - 0.02, y0, z0 - 0.02, x0 + t, y1, z0 + t, steelDark);
    b.addDeco(`${name}_p2`, x1 - t, y0, z0 - 0.02, x1 + 0.02, y1, z0 + t, steelDark);
    b.addDeco(`${name}_p3`, x0 - 0.02, y0, z1 - t, x0 + t, y1, z1 + 0.02, steelDark);
    b.addDeco(`${name}_p4`, x1 - t, y0, z1 - t, x1 + 0.02, y1, z1 + 0.02, steelDark);
  };

  // Helper: Walk-Through Open Shipping Container Tunnel (solid side walls + roof + open ends!)
  const addOpenContainerTunnel = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    alongX: boolean,
    mat: PBRMaterial,
  ): void => {
    const H = 2.75;
    const wt = 0.18;
    const rt = 0.18;
    if (alongX) {
      b.addSolid(`${name}_wall_n`, x0, 0, z0, x1, H, z0 + wt, mat, 'reinforced_steel', true);
      b.addSolid(`${name}_wall_s`, x0, 0, z1 - wt, x1, H, z1, mat, 'reinforced_steel', true);
      b.addSolid(`${name}_roof`, x0, H - rt, z0 + wt, x1, H, z1 - wt, mat, 'reinforced_steel', false);
      b.addDeco(`${name}_arch_w`, x0 - 0.02, H - 0.24, z0 - 0.02, x0 + 0.14, H + 0.02, z1 + 0.02, hazardTrim);
      b.addDeco(`${name}_arch_e`, x1 - 0.14, H - 0.24, z0 - 0.02, x1 + 0.02, H + 0.02, z1 + 0.02, hazardTrim);
    } else {
      b.addSolid(`${name}_wall_w`, x0, 0, z0, x0 + wt, H, z1, mat, 'reinforced_steel', true);
      b.addSolid(`${name}_wall_e`, x1 - wt, 0, z0, x1, H, z1, mat, 'reinforced_steel', true);
      b.addSolid(`${name}_roof`, x0 + wt, H - rt, z0, x1 - wt, H, z1, mat, 'reinforced_steel', false);
      b.addDeco(`${name}_arch_n`, x0 - 0.02, H - 0.24, z0 - 0.02, x1 + 0.02, H + 0.02, z0 + 0.14, hazardTrim);
      b.addDeco(`${name}_arch_s`, x0 - 0.02, H - 0.24, z1 - 0.14, x1 + 0.02, H + 0.02, z1 + 0.02, hazardTrim);
    }
    // Steel corner frame posts
    b.addDeco(`${name}_c1`, x0 - 0.02, 0, z0 - 0.02, x0 + 0.14, H, z0 + 0.14, steelDark);
    b.addDeco(`${name}_c2`, x1 - 0.14, 0, z0 - 0.02, x1 + 0.02, H, z0 + 0.14, steelDark);
    b.addDeco(`${name}_c3`, x0 - 0.02, 0, z1 - 0.14, x0 + 0.14, H, z1 + 0.02, steelDark);
    b.addDeco(`${name}_c4`, x1 - 0.14, 0, z1 - 0.14, x1 + 0.02, H, z1 + 0.02, steelDark);
  };

  // =========================================================================
  // 2. 60m x 42m CONCRETE PIER DECK, CRANE RAILS & INDESTRUCTIBLE SEAWALLS
  // =========================================================================
  const HALF_X = 30.0;
  const HALF_Z = 21.0;
  const WALL_H = 6.8;
  const WH_H = 5.8;
  const CAT_Y = 3.40;

  // Continuous 60m x 42m pier slab (`X in [-30..+30], Z in [-21..+21]`)
  b.addSolid('deck_main', -HALF_X - 0.6, -0.4, -HALF_Z - 0.6, HALF_X + 0.6, 0.0, HALF_Z + 0.6, deckConcrete, 'concrete', true);

  // Painted yellow harbor berth markings (non-overlapping at `y = 0.006..0.014`, ZERO Z-fighting!)
  b.addDeco('quay_mark_n', -28.0, 0.006, -18.25, 28.0, 0.013, -17.95, hazardTrim);
  b.addDeco('quay_mark_s', -28.0, 0.006, 17.95, 28.0, 0.013, 18.25, hazardTrim);
  b.addDeco('gantry_mark_w', -7.25, 0.006, -13.6, -6.95, 0.013, 13.6, hazardTrim);
  b.addDeco('gantry_mark_e', 6.95, 0.006, -13.6, 7.25, 0.013, 13.6, hazardTrim);
  b.addDeco('fuel_mark_w', 20.65, 0.006, -17.8, 20.95, 0.013, 17.8, hazardTrim);

  // Recessed dark steel Maritime Gantry Crane rail tracks running N-S & Wharf transfer rails E-W
  b.addDeco('rail_ns_w', -6.36, 0.004, -20.5, -6.16, 0.020, 20.5, steelDark);
  b.addDeco('rail_ns_e', 6.16, 0.004, -20.5, 6.36, 0.020, 20.5, steelDark);
  b.addDeco('rail_ew_n', -29.2, 0.004, -19.52, 29.2, 0.018, -19.34, steelDark);
  b.addDeco('rail_ew_s', -29.2, 0.004, 19.34, 29.2, 0.018, 19.52, steelDark);

  // Indestructible Outer Harbor Perimeter Containment Walls (`X = +-30`, `Z = +-21`, `H = 6.8m`)
  const addPerimeterFacade = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    inwardAxis: '+z' | '-z' | '+x' | '-x',
  ): void => {
    b.addSolid(`${name}_plinth`, x0, 0, z0, x1, 1.50, z1, concreteWall, 'concrete', true);
    b.addSolid(`${name}_upper`, x0, 1.50, z0, x1, 6.45, z1, warehouseClad, 'reinforced_steel', true);
    b.addSolid(`${name}_coping`, x0, 6.45, z0, x1, WALL_H, z1, steelDark, 'reinforced_steel', false);

    const alongX = inwardAxis === '+z' || inwardAxis === '-z';
    if (alongX) {
      const faceZ = inwardAxis === '+z' ? z1 : z0;
      const pz0 = inwardAxis === '+z' ? faceZ : faceZ - 0.08;
      const pz1 = inwardAxis === '+z' ? faceZ + 0.08 : faceZ;
      b.addDeco(`${name}_belt`, x0 + 0.05, 1.46, pz0, x1 - 0.05, 1.62, pz1, steelDark);
      for (let px = -24; px <= 24; px += 8) {
        const pilZ0 = inwardAxis === '+z' ? faceZ : faceZ - 0.22;
        const pilZ1 = inwardAxis === '+z' ? faceZ + 0.22 : faceZ;
        b.addDeco(`${name}_pil_${px}`, px - 0.22, 0.0, pilZ0, px + 0.22, WALL_H, pilZ1, steelDark);
      }
    } else {
      const faceX = inwardAxis === '+x' ? x1 : x0;
      const px0 = inwardAxis === '+x' ? faceX : faceX - 0.08;
      const px1 = inwardAxis === '+x' ? faceX + 0.08 : faceX;
      b.addDeco(`${name}_belt`, px0, 1.46, z0 + 0.05, px1, 1.62, z1 - 0.05, steelDark);
      for (let pz = -16; pz <= 16; pz += 8) {
        const pilX0 = inwardAxis === '+x' ? faceX : faceX - 0.22;
        const pilX1 = inwardAxis === '+x' ? faceX + 0.22 : faceX;
        b.addDeco(`${name}_pil_${pz}`, pilX0, 0.0, pz - 0.22, pilX1, WALL_H, pz + 0.22, steelDark);
      }
    }
  };

  addPerimeterFacade('perim_n', -30.6, -21.6, 30.6, -HALF_Z, '+z');
  addPerimeterFacade('perim_s', -30.6, HALF_Z, 30.6, 21.6, '-z');
  addPerimeterFacade('perim_w', -30.6, -HALF_Z, -HALF_X, HALF_Z, '+x');
  addPerimeterFacade('perim_e', HALF_X, -HALF_Z, 30.6, HALF_Z, '-x');

  // =========================================================================
  // 3. WEST SECTOR: CUSTOMS FREIGHT WAREHOUSE (`X in [-25.8..-10.2], Z in [-13.8..+13.8]`)
  //    Semi-enclosed brick & steel terminal with 3 wide roll-up bays + skylight spine!
  // =========================================================================
  // Skylit Warehouse Roof (`y = 5.8..6.15`, central daylight slot `X in [-20..-16], Z in [-10..+10]`)
  b.addSolid('wh_roof_w', -26.0, WH_H, -14.0, -20.0, WH_H + 0.32, 14.0, steelDark, 'reinforced_steel', false);
  b.addSolid('wh_roof_e', -16.0, WH_H, -14.0, -10.0, WH_H + 0.32, 14.0, steelDark, 'reinforced_steel', false);
  b.addSolid('wh_roof_n', -20.0, WH_H, -14.0, -16.0, WH_H + 0.32, -10.0, steelDark, 'reinforced_steel', false);
  b.addSolid('wh_roof_s', -20.0, WH_H, 10.0, -16.0, WH_H + 0.32, 14.0, steelDark, 'reinforced_steel', false);
  // Safety-yellow warehouse roof fascia trim facing the Gantry Plaza
  b.addDeco('wh_roof_fascia_e', -10.06, WH_H + 0.06, -14.05, -9.96, WH_H + 0.30, 14.05, craneYellow);
  for (const bz of [-8.8, -4.4, 0.0, 4.4, 8.8]) {
    b.addDeco(`wh_skylight_truss_${bz}`, -20.04, WH_H - 0.18, bz - 0.21, -15.96, WH_H + 0.12, bz + 0.21, steelDark);
  }

  // East Roll-Up Facade (`x = -10.75..-10.20`): 3 wide 4.4m roll-up bay openings + 2 shatterable office windows!
  // Corner piers (`Z = -13.8..-11.8` & `+11.8..+13.8`)
  b.addSolid('wh_e_cn', -10.75, 0, -13.8, -10.20, 2.8, -11.8, brickWarehouse, 'concrete', true);
  b.addSolid('wh_e_cn_hi', -10.75, 2.8, -13.8, -10.20, WH_H, -11.8, warehouseClad, 'reinforced_steel', true);
  b.addSolid('wh_e_cs', -10.75, 0, 11.8, -10.20, 2.8, 13.8, brickWarehouse, 'concrete', true);
  b.addSolid('wh_e_cs_hi', -10.75, 2.8, 11.8, -10.20, WH_H, 13.8, warehouseClad, 'reinforced_steel', true);
  // Raised ribbed steel roll-up bay shutter lintels (`y = 3.8..5.8`) over North, Center, & South bays
  for (const [id, za, zb] of [
    ['wh_bay_n', -11.8, -7.4],
    ['wh_bay_c', -2.2, 2.2],
    ['wh_bay_s', 7.4, 11.8],
  ] as const) {
    b.addSolid(`${id}_shutter`, -10.72, 3.8, za, -10.22, WH_H, zb, warehouseClad, 'reinforced_steel', false);
    b.addDeco(`${id}_lip`, -10.78, 3.68, za, -10.16, 3.84, zb, hazardTrim);
  }
  // Mid-North & Mid-South Window Piers (`Z = -7.4..-2.2` & `+2.2..+7.4`) with Shatterable Customs Glass!
  for (const [tag, zCenter] of [
    ['n', -4.8],
    ['s', 4.8],
  ] as const) {
    const zMin = zCenter - 2.6;
    const zMax = zCenter + 2.6;
    const zWin0 = zCenter - 1.4;
    const zWin1 = zCenter + 1.4;
    b.addSolid(`wh_e_wp_${tag}1`, -10.75, 0, zMin, -10.20, WH_H, zWin0, brickWarehouse, 'concrete', true);
    b.addSolid(`wh_e_wp_${tag}2`, -10.75, 0, zWin1, -10.20, WH_H, zMax, brickWarehouse, 'concrete', true);
    b.addSolid(`wh_e_sill_${tag}`, -10.72, 0, zWin0, -10.22, 1.05, zWin1, brickWarehouse, 'concrete', true);
    b.addSolid(`wh_e_hdr_${tag}`, -10.72, 2.75, zWin0, -10.22, WH_H, zWin1, warehouseClad, 'reinforced_steel', false);
    b.addGlassPartition({
      id: `cy_glass_wh_${tag}`,
      position: new Vector3(-10.48, 1.90, zCenter),
      yawRad: Math.PI * 0.5,
      width: 2.74,
      height: 1.66,
      roomA: 'cy_customs_wh',
      roomB: 'cy_gantry_1f',
      frameMat: steelDark,
      floorY: 1.05,
      ceilingY: 2.75,
    });
  }

  // West Rear Warehouse Wall (`x = -25.80..-25.25`): 2 wide 4.4m rear roll-up bays + center barricaded door!
  b.addSolid('wh_w_cn', -25.80, 0, -13.8, -25.25, WH_H, -9.6, brickWarehouse, 'concrete', true);
  b.addSolid('wh_w_hdr_n', -25.80, 3.8, -9.6, -25.25, WH_H, -5.2, warehouseClad, 'reinforced_steel', false);
  b.addSolid('wh_w_mid_n', -25.80, 0, -5.2, -25.25, WH_H, -0.7, brickWarehouse, 'concrete', true);
  b.addSolid('wh_w_door_hdr', -25.80, 2.20, -0.7, -25.25, WH_H, 0.7, steelDark, 'reinforced_steel', false);
  b.addBarricade({
    id: 'cy_bar_wh_west',
    position: new Vector3(-25.52, 0, 0.0),
    yawRad: Math.PI * 0.5,
    width: 1.38,
    height: 2.20,
    roomA: 'cy_customs_wh',
    roomB: 'cy_west_lane',
  });
  b.addSolid('wh_w_mid_s', -25.80, 0, 0.7, -25.25, WH_H, 5.2, brickWarehouse, 'concrete', true);
  b.addSolid('wh_w_hdr_s', -25.80, 3.8, 5.2, -25.25, WH_H, 9.6, warehouseClad, 'reinforced_steel', false);
  b.addSolid('wh_w_cs', -25.80, 0, 9.6, -25.25, WH_H, 13.8, brickWarehouse, 'concrete', true);

  // North & South Warehouse End Walls (`z = -13.8..-13.25` & `+13.25..+13.8`):
  // Wide 4.6m drive-through doors + destructible soft-wall freight partitions + NE barricaded side door!
  for (const [tag, z0, z1, zMid, extRoom] of [
    ['n', -13.8, -13.25, -13.52, 'cy_north_quay'],
    ['s', 13.25, 13.8, 13.52, 'cy_south_quay'],
  ] as const) {
    b.addSolid(`wh_${tag}_pw`, -25.25, 0, z0, -24.2, WH_H, z1, brickWarehouse, 'concrete', true);
    b.addSoftWall({
      id: `cy_soft_wh_${tag}`,
      position: new Vector3(-22.75, 0, zMid),
      yawRad: 0,
      width: 2.85,
      height: 3.0,
      roomA: 'cy_customs_wh',
      roomB: extRoom,
    });
    b.addSolid(`wh_${tag}_soft_hdr`, -24.2, 3.0, z0, -21.3, WH_H, z1, warehouseClad, 'reinforced_steel', false);
    b.addSolid(`wh_${tag}_pm`, -21.3, 0, z0, -20.4, WH_H, z1, brickWarehouse, 'concrete', true);
    b.addSolid(`wh_${tag}_drive_hdr`, -20.4, 3.8, z0, -15.8, WH_H, z1, warehouseClad, 'reinforced_steel', false);
    b.addDeco(`wh_${tag}_drive_lip`, -20.4, 3.68, z0 - 0.04, -15.8, 3.82, z1 + 0.04, hazardTrim);
    if (tag === 'n') {
      b.addSolid('wh_n_pe1', -15.8, 0, z0, -13.7, WH_H, z1, brickWarehouse, 'concrete', true);
      b.addSolid('wh_n_bar_hdr', -13.7, 2.20, z0, -12.3, WH_H, z1, steelDark, 'reinforced_steel', false);
      b.addBarricade({
        id: 'cy_bar_wh_ne',
        position: new Vector3(-13.0, 0, zMid),
        yawRad: 0,
        width: 1.38,
        height: 2.20,
        roomA: 'cy_customs_wh',
        roomB: 'cy_north_quay',
      });
      b.addSolid('wh_n_pe2', -12.3, 0, z0, -10.75, WH_H, z1, brickWarehouse, 'concrete', true);
    } else {
      b.addSolid('wh_s_pe', -15.8, 0, z0, -10.75, WH_H, z1, brickWarehouse, 'concrete', true);
    }
  }

  // Warehouse Interior All-Material Destruction (2 Brick Dividing Walls, 2 Concrete Columns, 2 Wood Crates!)
  b.addDestructibleMaterial({
    id: 'cy_wh_brick_n',
    x0: -18.8,
    y0: 0,
    z0: -5.8,
    x1: -14.4,
    y1: 3.0,
    z1: -5.2,
    material: brickWarehouse,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 88,
    includeRebar: true,
    castShadow: false,
  });
  b.addDestructibleMaterial({
    id: 'cy_wh_brick_s',
    x0: -22.4,
    y0: 0,
    z0: 5.2,
    x1: -18.0,
    y1: 3.0,
    z1: 5.8,
    material: brickWarehouse,
    materialKind: 'brick',
    voxelSizeM: 0.22,
    voxelHp: 88,
    includeRebar: true,
    castShadow: false,
  });
  b.addDestructibleMaterial({
    id: 'cy_wh_col_n',
    x0: -18.4,
    y0: 0,
    z0: -10.2,
    x1: -17.5,
    y1: WH_H,
    z1: -9.3,
    material: concreteWall,
    materialKind: 'concrete',
    voxelSizeM: 0.22,
    voxelHp: 110,
    solidTopAnchorFromY: 4.8,
    includeRebar: true,
    castShadow: false,
  });
  b.addDeco('cy_wh_col_n_curb', -18.46, 0, -10.26, -17.44, 0.09, -9.24, hazardTrim);

  b.addDestructibleMaterial({
    id: 'cy_wh_col_s',
    x0: -18.4,
    y0: 0,
    z0: 9.3,
    x1: -17.5,
    y1: WH_H,
    z1: 10.2,
    material: concreteWall,
    materialKind: 'concrete',
    voxelSizeM: 0.22,
    voxelHp: 110,
    solidTopAnchorFromY: 4.8,
    includeRebar: true,
    castShadow: false,
  });
  b.addDeco('cy_wh_col_s_curb', -18.46, 0, 9.24, -17.44, 0.09, 10.26, hazardTrim);

  b.addDestructibleMaterial({
    id: 'cy_wh_wood_1',
    x0: -15.4,
    y0: 0,
    z0: -1.3,
    x1: -13.6,
    y1: 1.35,
    z1: 1.3,
    material: woodCrate,
    materialKind: 'wood',
    voxelSizeM: 0.19,
    voxelHp: 38,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'x',
  });
  b.addDestructibleMaterial({
    id: 'cy_wh_wood_2',
    x0: -23.4,
    y0: 0,
    z0: -1.6,
    x1: -21.6,
    y1: 1.35,
    z1: 1.6,
    material: woodCrate,
    materialKind: 'wood',
    voxelSizeM: 0.19,
    voxelHp: 38,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'x',
  });

  // Clean Customs Bay Sign mounted on East Warehouse Facade above center roll-up bay (ZERO '//'!)
  addBerthSign('customs_bay', -10.14, 4.82, 0.0, Math.PI * 0.5, 'CUSTOMS BAY', 'WEST TERMINAL', '#38bdf8');

  // =========================================================================
  // 4. CENTER-SPAN: SOARING 2F MARITIME GANTRY CRANE BRIDGE (`y = 3.40m`)
  //    + TWIN 3.0m WIDE STAIRCASES (`run = 6.6m`, `slope = 0.515`) + EAST CATWALK SPUR
  // =========================================================================
  const addCatwalkDeck = (name: string, x0: number, z0: number, x1: number, z1: number): void => {
    b.addSolid(name, x0, CAT_Y - 0.22, z0, x1, CAT_Y - 0.025, z1, steelDark, 'thin_metal', true);
    b.addSolid(`${name}_tread`, x0, CAT_Y - 0.025, z0, x1, CAT_Y, z1, steelCatwalk, 'thin_metal', true);
  };

  // Main N-S Gantry Bridge (`3.6m` wide, `27.2m` span) + North/South 2F Platforms + East Container-Top Spur!
  addCatwalkDeck('gantry_bridge_spine', -1.8, -13.6, 1.8, 13.6);
  addCatwalkDeck('gantry_plat_north', -5.2, -17.6, 5.2, -13.6);
  addCatwalkDeck('gantry_plat_south', -5.2, 13.6, 5.2, 17.6);
  addCatwalkDeck('gantry_spur_east', 1.8, -2.0, 8.4, 2.0);

  // Dark steel side fascias eliminating bright slab edges
  b.addDeco('g_fas_nw', -5.24, CAT_Y - 0.25, -17.64, 5.24, CAT_Y + 0.04, -17.56, steelDark);
  b.addDeco('g_fas_sw', -5.24, CAT_Y - 0.25, 17.56, 5.24, CAT_Y + 0.04, 17.64, steelDark);
  b.addDeco('g_fas_sp_w', -1.84, CAT_Y - 0.25, -13.6, -1.76, CAT_Y + 0.04, 13.6, steelDark);
  b.addDeco('g_fas_sp_en', 1.76, CAT_Y - 0.25, -13.6, 1.84, CAT_Y + 0.04, -2.0, steelDark);
  b.addDeco('g_fas_sp_es', 1.76, CAT_Y - 0.25, 2.0, 1.84, CAT_Y + 0.04, 13.6, steelDark);
  b.addDeco('g_fas_spur_n', 1.8, CAT_Y - 0.25, -2.04, 8.44, CAT_Y + 0.04, -1.96, steelDark);
  b.addDeco('g_fas_spur_s', 1.8, CAT_Y - 0.25, 1.96, 8.44, CAT_Y + 0.04, 2.04, steelDark);

  // Grounded Support Columns for North & South 2F Platforms
  for (const [cx, cz, tag] of [
    [-5.0, -17.4, 'pnw'],
    [5.0, -17.4, 'pne'],
    [-5.0, -13.8, 'psw'],
    [5.0, -13.8, 'pse'],
    [-5.0, 13.8, 'snw'],
    [5.0, 13.8, 'sne'],
    [-5.0, 17.4, 'ssw'],
    [5.0, 17.4, 'sse'],
  ] as const) {
    b.addSolid(`g_plat_col_${tag}`, cx - 0.20, 0, cz - 0.20, cx + 0.20, CAT_Y - 0.22, cz + 0.20, steelDark, 'reinforced_steel', true);
  }

  // Open-Bar Industrial Steel Railings along exposed 2F edges (leaving wide open stair & spur entries!)
  const addOpenRailX = (id: string, x0: number, x1: number, zMid: number): void => {
    b.addSolid(`${id}_top`, x0, CAT_Y + 0.88, zMid - 0.04, x1, CAT_Y + 0.96, zMid + 0.04, steelDark, 'thin_metal', false);
    b.addDeco(`${id}_mid`, x0, CAT_Y + 0.46, zMid - 0.03, x1, CAT_Y + 0.52, zMid + 0.03, steelDark);
    b.addDeco(`${id}_toe`, x0, CAT_Y + 0.02, zMid - 0.04, x1, CAT_Y + 0.14, zMid + 0.04, craneYellow);
    const posts = Math.max(2, Math.round(Math.abs(x1 - x0) / 1.3));
    for (let i = 0; i <= posts; i++) {
      const px = x0 + (x1 - x0) * (i / posts);
      b.addDeco(`${id}_p${i}`, px - 0.035, CAT_Y, zMid - 0.035, px + 0.035, CAT_Y + 0.96, zMid + 0.035, steelDark);
    }
  };
  const addOpenRailZ = (id: string, xMid: number, z0: number, z1: number): void => {
    b.addSolid(`${id}_top`, xMid - 0.04, CAT_Y + 0.88, z0, xMid + 0.04, CAT_Y + 0.96, z1, steelDark, 'thin_metal', false);
    b.addDeco(`${id}_mid`, xMid - 0.03, CAT_Y + 0.46, z0, xMid + 0.03, CAT_Y + 0.52, z1, steelDark);
    b.addDeco(`${id}_toe`, xMid - 0.04, CAT_Y + 0.02, z0, xMid + 0.04, CAT_Y + 0.14, z1, craneYellow);
    const posts = Math.max(2, Math.round(Math.abs(z1 - z0) / 1.3));
    for (let i = 0; i <= posts; i++) {
      const pz = z0 + (z1 - z0) * (i / posts);
      b.addDeco(`${id}_p${i}`, xMid - 0.035, CAT_Y, pz - 0.035, xMid + 0.035, CAT_Y + 0.96, pz + 0.035, steelDark);
    }
  };

  // North 2F Platform railings (East edge `z = -17.6..-14.6` completely OPEN for North-East Staircase!)
  addOpenRailX('r_pn_n', -5.16, 5.16, -17.56);
  addOpenRailZ('r_pn_w', -5.16, -17.56, -13.64);
  addOpenRailX('r_pn_sw', -5.16, -1.84, -13.64);
  addOpenRailX('r_pn_se', 1.84, 5.16, -13.64);
  // South 2F Platform railings (West edge `z = +14.6..+17.6` completely OPEN for South-West Staircase!)
  addOpenRailX('r_ps_s', -5.16, 5.16, 17.56);
  addOpenRailZ('r_ps_e', 5.16, 13.64, 17.56);
  addOpenRailX('r_ps_nw', -5.16, -1.84, 13.64);
  addOpenRailX('r_ps_ne', 1.84, 5.16, 13.64);
  // Bridge spine railings (leaving clean gaps where destructible metal sniper shields sit & East Spur opens!)
  addOpenRailZ('r_sp_wn', -1.76, -13.56, -8.50);
  addOpenRailZ('r_sp_ws', -1.76, -4.90, 13.56);
  addOpenRailZ('r_sp_en', 1.76, -13.56, -2.04);
  addOpenRailZ('r_sp_es1', 1.76, 2.04, 4.90);
  addOpenRailZ('r_sp_es2', 1.76, 8.50, 13.56);
  // East Container-Top Catwalk Spur railings (with tactical drop-down gap on South end `x = 2.2..4.6`!)
  addOpenRailX('r_spur_n', 1.84, 8.36, -1.96);
  addOpenRailX('r_spur_s', 4.80, 8.36, 1.96);

  // Twin Wide 3.0m Industrial Steel Staircases (`run = 6.6m`, `rise = 3.40m` -> smooth `0.515` slope!)
  b.addStaircase({
    name: 'cy_stairs_ne',
    x0: 5.2,
    z0: -17.6,
    x1: 11.8,
    z1: -14.6,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '-x',
    treadMat: steelCatwalk,
    railMat: steelDark,
    surface: 'thin_metal',
    railSides: 'both',
  });
  b.addStaircase({
    name: 'cy_stairs_sw',
    x0: -11.8,
    z0: 14.6,
    x1: -5.2,
    z1: 17.6,
    yLow: 0,
    yHigh: CAT_Y,
    riseAxis: '+x',
    treadMat: steelCatwalk,
    railMat: steelDark,
    surface: 'thin_metal',
    railSides: 'both',
  });

  // 3 Destructible Sheet-Metal Sniper Shields on the 2F Gantry Bridge & Container-Top Spur (`materialKind: 'metal'`)
  b.addDestructibleMaterial({
    id: 'cy_gantry_shield_nw',
    x0: -1.78,
    y0: CAT_Y,
    z0: -8.4,
    x1: -1.46,
    y1: CAT_Y + 1.35,
    z1: -5.0,
    material: warehouseClad,
    materialKind: 'metal',
    voxelSizeM: 0.21,
    voxelHp: 140,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'x',
  });
  b.addDestructibleMaterial({
    id: 'cy_gantry_shield_se',
    x0: 1.46,
    y0: CAT_Y,
    z0: 5.0,
    x1: 1.78,
    y1: CAT_Y + 1.35,
    z1: 8.4,
    material: warehouseClad,
    materialKind: 'metal',
    voxelSizeM: 0.21,
    voxelHp: 140,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'x',
  });
  b.addDestructibleMaterial({
    id: 'cy_gantry_shield_spur',
    x0: 7.96,
    y0: CAT_Y,
    z0: -1.6,
    x1: 8.36,
    y1: CAT_Y + 1.25,
    z1: 1.6,
    material: warehouseClad,
    materialKind: 'metal',
    voxelSizeM: 0.21,
    voxelHp: 135,
    includeRebar: true,
    castShadow: true,
    vaultAxis: 'x',
  });

  // 1F Under-Bridge Destructible Concrete Pilings & Center Blast Barrier (`materialKind: 'concrete'`)
  b.addDestructibleMaterial({
    id: 'cy_piling_n',
    x0: -2.2,
    y0: 0,
    z0: -6.4,
    x1: -1.3,
    y1: CAT_Y - 0.22,
    z1: -5.5,
    material: concreteWall,
    materialKind: 'concrete',
    voxelSizeM: 0.22,
    voxelHp: 110,
    solidTopAnchorFromY: 2.6,
    includeRebar: true,
    castShadow: false,
  });
  b.addDeco('cy_piling_n_curb', -2.26, 0, -6.46, -1.24, 0.09, -5.44, hazardTrim);

  b.addDestructibleMaterial({
    id: 'cy_piling_s',
    x0: 1.3,
    y0: 0,
    z0: 5.5,
    x1: 2.2,
    y1: CAT_Y - 0.22,
    z1: 6.4,
    material: concreteWall,
    materialKind: 'concrete',
    voxelSizeM: 0.22,
    voxelHp: 110,
    solidTopAnchorFromY: 2.6,
    includeRebar: true,
    castShadow: false,
  });
  b.addDeco('cy_piling_s_curb', 1.24, 0, 5.44, 2.26, 0.09, 6.46, hazardTrim);

  b.addDestructibleMaterial({
    id: 'cy_mid_blast_wall',
    x0: -4.4,
    y0: 0,
    z0: -1.6,
    x1: -3.7,
    y1: 1.22,
    z1: 1.6,
    material: concreteWall,
    materialKind: 'concrete',
    voxelSizeM: 0.20,
    voxelHp: 100,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'x',
  });

  // Iconic Overhead Yellow Maritime Gantry Crane Portal Frame spanning N-S across the port!
  for (const [gx, gz, tag] of [
    [-6.26, -13.6, 'nw'],
    [6.26, -13.6, 'ne'],
    [-6.26, 13.6, 'sw'],
    [6.26, 13.6, 'se'],
  ] as const) {
    b.addSolid(`crane_leg_${tag}`, gx - 0.30, 0, gz - 0.30, gx + 0.30, 9.1, gz + 0.30, craneYellow, 'reinforced_steel', true);
    b.addDeco(`crane_leg_base_${tag}`, gx - 0.38, 0, gz - 0.38, gx + 0.38, 0.28, gz + 0.38, hazardTrim);
  }
  // Twin longitudinal yellow gantry crane rail girders (`Z = -19.8..+19.8` at `y = 8.35..9.15`)
  b.addDeco('crane_girder_w', -6.62, 8.35, -19.8, -5.90, 9.15, 19.8, craneYellow);
  b.addDeco('crane_girder_e', 5.90, 8.35, -19.8, 6.62, 9.15, 19.8, craneYellow);
  // North & South Portal Crossbeams (`y = 6.25..7.25`) + Overhead Trolley & Container Spreader over `(0, 0)`
  b.addDeco('crane_portal_n', -6.26, 6.25, -13.84, 6.26, 7.25, -13.36, craneYellow);
  b.addDeco('crane_portal_s', -6.26, 6.25, 13.36, 6.26, 7.25, 13.84, craneYellow);
  for (const cz of [-13.6, -5.0, 5.0, 13.6]) {
    b.addDeco(`crane_tie_${cz}`, -5.90, 8.48, cz - 0.22, 5.90, 8.98, cz + 0.22, steelDark);
  }
  b.addDeco('crane_trolley', -5.90, 8.20, -2.2, 5.90, 8.62, 2.2, steelDark);
  b.addDeco('crane_winch', -1.8, 7.75, -1.6, 1.8, 8.22, 1.6, craneYellow);
  b.addDeco('crane_spreader', -1.35, 7.15, -2.6, 1.35, 7.38, 2.6, craneYellow);
  for (const [cx, cz, tag] of [
    [-1.0, -1.8, 'nw'],
    [1.0, -1.8, 'ne'],
    [-1.0, 1.8, 'sw'],
    [1.0, 1.8, 'se'],
  ] as const) {
    b.addDeco(`crane_cable_${tag}`, cx - 0.04, 7.38, cz - 0.04, cx + 0.04, 7.78, cz + 0.04, steelDark);
  }

  // Clean Gantry Bridge Signs on North & South Crane Portal Crossbeams (ZERO '//'!)
  addBerthSign('gantry_n', 0.0, 6.75, -13.88, Math.PI, 'GANTRY BRIDGE', '2F OVERPASS', '#f59e0b', 2.9, 0.88);
  addBerthSign('gantry_s', 0.0, 6.75, 13.88, 0, 'GANTRY BRIDGE', '2F OVERPASS', '#f59e0b', 2.9, 0.88);

  // =========================================================================
  // 5. CENTER-EAST: STAGGERED SHIPPING CONTAINER YARD (`X in [+6.5..+21]`)
  //    Colorful asymmetric containers + 2 Walk-Through Open Container Tunnels + Wood Stacks!
  // =========================================================================
  // High-Cube Navy Container supporting the East end of the 2F Container-Top Catwalk Spur (`y = 0..3.16`)
  addColorContainer('cy_cont_spur_base', 5.6, 0, -2.5, 8.4, CAT_Y - 0.22, 2.5, contNavy);

  // 2 Walk-Through Open Container Tunnels (Crimson E-W North Tunnel + Forest N-S South Tunnel!)
  addOpenContainerTunnel('cy_tunnel_crimson_n', 7.6, -10.8, 13.6, -8.0, true, contCrimson);
  addOpenContainerTunnel('cy_tunnel_forest_s', 12.0, 5.4, 14.8, 11.4, false, contForest);

  // Colorful Solid Corrugated Containers (Navy NE + Double-Stacked Crimson/Ochre SE Landmark!)
  addColorContainer('cy_box_navy_ne', 16.0, 0, -14.2, 18.6, 2.65, -8.4, contNavy);
  addColorContainer('cy_box_crimson_se', 15.8, 0, 13.4, 20.6, 2.65, 16.0, contCrimson);
  addColorContainer('cy_box_ochre_se_top', 15.8, 2.65, 13.4, 20.6, 5.30, 16.0, contOchre);

  // Thin-Instanced Blender-Surgerized Sketchfab Shipping Containers (staggered diagonal alleys + double stack!)
  b.addSketchfabCargoContainer('cy_sk_cont_mid', 13.4, 0, -3.4, 0.22, 1.0);
  b.addSketchfabCargoContainer('cy_sk_cont_e_lo', 18.6, 0, -2.0, Math.PI * 0.5 - 0.14, 1.0);
  b.addSketchfabCargoContainer('cy_sk_cont_e_hi', 18.6, 2.55, -2.0, Math.PI * 0.5 - 0.14, 1.0);
  b.addSketchfabCargoContainer('cy_sk_cont_sw', 8.0, 0, 11.6, -0.20, 1.0);
  b.addSketchfabCargoContainer('cy_sk_cont_se', 18.2, 0, 6.4, 0.18, 1.0);

  // 2 Destructible Wooden Freight Cargo Stacks inside Container Yard (`materialKind: 'wood'`)
  b.addDestructibleMaterial({
    id: 'cy_yard_wood_1',
    x0: 9.6,
    y0: 0,
    z0: -6.3,
    x1: 12.2,
    y1: 1.35,
    z1: -5.4,
    material: woodCrate,
    materialKind: 'wood',
    voxelSizeM: 0.19,
    voxelHp: 38,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'cy_yard_wood_2',
    x0: 14.4,
    y0: 0,
    z0: 1.2,
    x1: 16.4,
    y1: 1.40,
    z1: 2.4,
    material: woodCrate,
    materialKind: 'wood',
    voxelSizeM: 0.19,
    voxelHp: 40,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });

  // 2 Framed Plywood Crate Soft-Wall Breach Shortcuts between container lanes (wide bypasses on both sides!)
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
      b.addSolid(`${id}_pa`, cx - 0.14, 0, cz - hw - 0.20, cx + 0.14, h + 0.26, cz - hw, steelDark, 'reinforced_steel', true);
      b.addSolid(`${id}_pb`, cx - 0.14, 0, cz + hw, cx + 0.14, h + 0.26, cz + hw + 0.20, steelDark, 'reinforced_steel', true);
      b.addSolid(`${id}_hd`, cx - 0.14, h, cz - hw, cx + 0.14, h + 0.26, cz + hw, steelDark, 'reinforced_steel', false);
    } else {
      b.addSolid(`${id}_pa`, cx - hw - 0.20, 0, cz - 0.14, cx - hw, h + 0.26, cz + 0.14, steelDark, 'reinforced_steel', true);
      b.addSolid(`${id}_pb`, cx + hw, 0, cz - 0.14, cx + hw + 0.20, h + 0.26, cz + 0.14, steelDark, 'reinforced_steel', true);
      b.addSolid(`${id}_hd`, cx - hw, h, cz - 0.14, cx + hw, h + 0.26, cz + 0.14, steelDark, 'reinforced_steel', false);
    }
  };
  addFramedSoftShortcut('cy_soft_yard_n', 14.8, -9.4, 0, 2.0, 'cy_north_quay', 'cy_container_yard');
  addFramedSoftShortcut('cy_soft_yard_s', 9.2, 6.4, 0, 2.2, 'cy_gantry_1f', 'cy_container_yard');

  // Clean Container Yard Sign mounted on SE Double-Stack Container facing North (ZERO '//'!)
  addBerthSign('container_yard', 18.2, 4.05, 13.34, 0, 'CONTAINER YARD', 'EAST ALLEYS', '#22c55e');

  // =========================================================================
  // 6. FAR-EAST BERTH: FUEL & HAZARDOUS TANK FARM (`X in [+21..+30]`)
  // =========================================================================
  // Hero Landmark: Parked Armored SWAT BearCat Checkpoint guarding SE Fuel Berth
  b.addSwatBearCat('cy_bearcat_east', 25.4, 0, 10.6, -0.18, 1.0);

  // Two Horizontal Industrial Fuel Storage Tanks on Concrete Cradles flush against East Seawall
  for (const [id, z0, z1] of [
    ['fuel_tank_n', -13.6, -7.8],
    ['fuel_tank_s', -4.4, 1.4],
  ] as const) {
    // Concrete saddle supports
    b.addSolid(`${id}_sad_1`, 27.6, 0, z0 + 0.6, 29.8, 0.72, z0 + 1.3, concreteWall, 'concrete', true);
    b.addSolid(`${id}_sad_2`, 27.6, 0, z1 - 1.3, 29.8, 0.72, z1 - 0.6, concreteWall, 'concrete', true);
    // Tank body & hazard collar bands
    b.addSolid(`${id}_body`, 27.5, 0.72, z0, 29.85, 2.85, z1, concreteWall, 'reinforced_steel', true);
    b.addDeco(`${id}_band_1`, 27.44, 1.45, z0 + 0.15, 29.88, 1.95, z0 + 0.75, hazardTrim);
    b.addDeco(`${id}_band_2`, 27.44, 1.45, z1 - 0.75, 29.88, 1.95, z1 - 0.15, hazardTrim);
    b.addDeco(`${id}_cap`, 27.65, 2.85, z0 + 0.25, 29.75, 3.08, z1 - 0.25, craneYellow);
  }

  // Destructible Concrete Blast Barrier (`'concrete'`) + Steel Blast Baffle (`'metal'`) in Fuel Berth
  b.addDestructibleMaterial({
    id: 'cy_fuel_conc_bar',
    x0: 22.8,
    y0: 0,
    z0: -6.4,
    x1: 26.0,
    y1: 1.25,
    z1: -5.6,
    material: concreteWall,
    materialKind: 'concrete',
    voxelSizeM: 0.20,
    voxelHp: 105,
    includeRebar: true,
    castShadow: false,
    vaultAxis: 'z',
  });
  b.addDestructibleMaterial({
    id: 'cy_fuel_metal_baf',
    x0: 22.4,
    y0: 0,
    z0: 2.8,
    x1: 25.8,
    y1: 2.35,
    z1: 3.35,
    material: warehouseClad,
    materialKind: 'metal',
    voxelSizeM: 0.22,
    voxelHp: 140,
    includeRebar: true,
    castShadow: true,
  });

  // North & South Quay Harbor Checkpost Bunkers breaking full-length 60m cross-map quay snipes (4.6m bypass in front!)
  b.addSolid('cy_checkpost_n', -13.8, 0, -20.95, -11.4, 2.65, -18.4, concreteWall, 'concrete', true);
  b.addDeco('cy_checkpost_n_cap', -13.95, 2.65, -21.0, -11.25, 2.90, -18.28, craneYellow);
  b.addDeco('cy_checkpost_n_curb', -13.88, 0.0, -20.98, -11.32, 0.14, -18.32, hazardTrim);
  b.addSolid('cy_checkpost_s', 11.4, 0, 18.4, 13.8, 2.65, 20.95, concreteWall, 'concrete', true);
  b.addDeco('cy_checkpost_s_cap', 11.25, 2.65, 18.28, 13.95, 2.90, 21.0, craneYellow);
  b.addDeco('cy_checkpost_s_curb', 11.32, 0.0, 18.32, 13.88, 0.14, 20.98, hazardTrim);

  // Clean Fuel Berth Sign mounted on East Seawall facing West (ZERO '//'!)
  addBerthSign('fuel_berth', 29.92, 4.55, 4.2, -Math.PI * 0.5, 'FUEL BERTH', 'HAZMAT DOCK', '#ef4444');

  // =========================================================================
  // 6B. MARITIME ARCHITECTURAL MICRO-DETAILS (0 EXTRA DRAW CALLS!)
  // =========================================================================
  // (A) Cast-iron harbor T-head mooring bollards & yellow-black safety curbing lining South & West waterfront aprons
  // Curbs sit 0.02m clear of perimeter pilaster faces (Z = 20.78 / X = -29.78) and clear of crane rails & spawns
  b.addDeco('cy_curb_s_w', -29.40, 0, 20.46, 11.24, 0.14, 20.76, hazardTrim, false);
  b.addDeco('cy_curb_s_e', 13.96, 0, 20.46, 29.40, 0.14, 20.76, hazardTrim, false);
  b.addDeco('cy_curb_w', -29.76, 0, -19.20, -29.46, 0.14, 19.20, hazardTrim, false);

  const addMooringBollard = (id: string, bx: number, bz: number): void => {
    // Grounded cast-iron anchor plate + hazard safety collar + flared T-head cleat post
    b.addCylinder({
      name: `${id}_plinth`,
      x: bx,
      y: 0,
      z: bz,
      height: 0.08,
      diameter: 0.44,
      tessellation: 10,
      mat: steelDark,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `${id}_ring`,
      x: bx,
      y: 0.08,
      z: bz,
      height: 0.12,
      diameter: 0.34,
      tessellation: 10,
      mat: hazardTrim,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `${id}_shaft`,
      x: bx,
      y: 0.20,
      z: bz,
      height: 0.34,
      diameterBottom: 0.28,
      diameterTop: 0.24,
      tessellation: 10,
      mat: steelDark,
      grounded: true,
      castShadow: false,
      collider: true,
      surfaceMaterial: 'reinforced_steel',
      includeInNav: false,
    });
    b.addCylinder({
      name: `${id}_head`,
      x: bx,
      y: 0.54,
      z: bz,
      height: 0.12,
      diameterBottom: 0.26,
      diameterTop: 0.40,
      tessellation: 10,
      mat: steelDark,
      grounded: true,
      castShadow: false,
    });
  };
  for (const bx of [-20.0, -12.0, -4.0, 4.0, 9.8, 17.8, 22.8]) {
    addMooringBollard(`cy_moor_s_${bx}`, bx, 20.36);
  }
  for (const bz of [-12.0, -4.0, 4.0, 12.0]) {
    addMooringBollard(`cy_moor_w_${bz}`, -29.34, bz);
  }

  // (B) Overhead gantry crane trolley rails, hoist beam machinery & under-bridge girders / hanging cable guides
  b.addDeco('cy_crane_rail_w', -6.34, 9.15, -19.65, -6.18, 9.28, 19.65, steelCatwalk, false);
  b.addDeco('cy_crane_rail_e', 6.18, 9.15, -19.65, 6.34, 9.28, 19.65, steelCatwalk, false);
  for (const bz of [-19.45, 19.45]) {
    b.addDeco(`cy_rail_stop_w_${bz}`, -6.48, 9.15, bz - 0.18, -6.04, 9.52, bz + 0.18, hazardTrim, false);
    b.addDeco(`cy_rail_stop_e_${bz}`, 6.04, 9.15, bz - 0.18, 6.48, 9.52, bz + 0.18, hazardTrim, false);
  }
  // Cylindrical hoist winch drums + spreader hydraulic twist-locks + crane leg vertical power conduits
  for (const [tag, dz] of [
    ['n', -0.78],
    ['s', 0.78],
  ] as const) {
    b.addCylinder({
      name: `cy_hoist_drum_${tag}`,
      x: 0,
      y: 7.72,
      z: dz,
      height: 2.8,
      diameter: 0.42,
      tessellation: 10,
      rotZ: Math.PI * 0.5,
      mat: steelCatwalk,
      castShadow: false,
    });
  }
  for (const [cx, cz, tag] of [
    [-1.18, -2.35, 'nw'],
    [1.18, -2.35, 'ne'],
    [-1.18, 2.35, 'sw'],
    [1.18, 2.35, 'se'],
  ] as const) {
    b.addDeco(`cy_twistlock_${tag}`, cx - 0.14, 7.02, cz - 0.14, cx + 0.14, 7.16, cz + 0.14, steelDark, false);
  }
  for (const [gx, gz, tag] of [
    [-5.88, -13.6, 'nw'],
    [5.88, -13.6, 'ne'],
    [-5.88, 13.6, 'sw'],
    [5.88, 13.6, 'se'],
  ] as const) {
    b.addCylinder({
      name: `cy_leg_cond_${tag}`,
      x: gx,
      y: 0.28,
      z: gz,
      height: 8.05,
      diameter: 0.10,
      tessellation: 8,
      mat: steelDark,
      grounded: true,
      castShadow: false,
    });
  }
  // Underslung structural steel box girders, cross-diaphragms & hanging cable festoon guides beneath 2F Gantry Bridge
  b.addDeco('cy_bridge_ibeam_w', -1.52, 2.88, -13.5, -1.32, 3.18, 13.5, steelDark, false);
  b.addDeco('cy_bridge_ibeam_e', 1.32, 2.88, -13.5, 1.52, 3.18, 13.5, steelDark, false);
  for (const bz of [-11.2, -8.0, -4.8, -1.6, 1.6, 4.8, 8.0, 11.2]) {
    b.addDeco(`cy_bridge_rib_${bz}`, -1.32, 2.94, bz - 0.09, 1.32, 3.18, bz + 0.09, steelDark, false);
  }
  for (const [tag, cx] of [
    ['w', -1.70],
    ['e', 1.70],
  ] as const) {
    b.addCylinder({
      name: `cy_bridge_cable_${tag}`,
      x: cx,
      y: 2.98,
      z: 0,
      height: 26.8,
      diameter: 0.08,
      tessellation: 8,
      rotX: Math.PI * 0.5,
      mat: steelCatwalk,
      castShadow: false,
    });
    for (const hz of [-10.0, -6.0, -2.0, 2.0, 6.0, 10.0]) {
      b.addDeco(`cy_cable_guide_${tag}_${hz}`, cx - 0.06, 2.92, hz - 0.04, cx + 0.06, 3.18, hz + 0.04, craneYellow, false);
    }
  }

  // (C) Industrial pipe manifold racks & pressure-gauge stanchions along East Fuel Tank Farm (`X = 27.2..29.3`)
  for (const [tag, px, mat] of [
    ['p1', 28.05, steelCatwalk],
    ['p2', 28.45, craneYellow],
    ['p3', 28.85, steelCatwalk],
  ] as const) {
    b.addCylinder({
      name: `cy_fuel_pipe_${tag}`,
      x: px,
      y: 3.38,
      z: -6.1,
      height: 14.2,
      diameter: 0.16,
      tessellation: 8,
      rotX: Math.PI * 0.5,
      mat,
      castShadow: false,
    });
    for (const rz of [-12.6, -8.8, -3.4, 0.4]) {
      b.addCylinder({
        name: `cy_fuel_riser_${tag}_${rz}`,
        x: px,
        y: 2.85,
        z: rz,
        height: 0.55,
        diameter: 0.13,
        tessellation: 8,
        mat: steelDark,
        grounded: true,
        castShadow: false,
      });
    }
  }
  // H-frame support stanchions & waist-high pressure-gauge manifold tucked between fuel_tank_n & fuel_tank_s
  for (const sz of [-6.85, -5.25]) {
    b.addDeco(`cy_fuel_st_w_${sz}`, 27.98, 0, sz - 0.07, 28.12, 3.48, sz + 0.07, steelDark, false);
    b.addDeco(`cy_fuel_st_e_${sz}`, 29.08, 0, sz - 0.07, 29.22, 3.48, sz + 0.07, steelDark, false);
    b.addDeco(`cy_fuel_st_top_${sz}`, 27.94, 3.22, sz - 0.08, 29.26, 3.32, sz + 0.08, steelDark, false);
    b.addDeco(`cy_fuel_st_mid_${sz}`, 27.94, 1.18, sz - 0.06, 29.26, 1.28, sz + 0.06, steelDark, false);
  }
  b.addCylinder({
    name: 'cy_fuel_manif_hdr',
    x: 28.05,
    y: 1.26,
    z: -6.05,
    height: 1.85,
    diameter: 0.18,
    tessellation: 8,
    rotX: Math.PI * 0.5,
    mat: craneYellow,
    castShadow: false,
  });
  for (const [idx, gz] of [
    [1, -6.50],
    [2, -6.05],
    [3, -5.60],
  ] as const) {
    b.addCylinder({
      name: `cy_fuel_gstem_${idx}`,
      x: 28.05,
      y: 1.34,
      z: gz,
      height: 0.24,
      diameter: 0.045,
      tessellation: 8,
      mat: steelDark,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `cy_fuel_gdial_${idx}`,
      x: 28.05,
      y: 1.66,
      z: gz,
      height: 0.09,
      diameter: 0.22,
      tessellation: 10,
      rotZ: Math.PI * 0.5,
      mat: steelCatwalk,
      castShadow: false,
    });
  }
  // 4 corner impact guard bollards protecting West corners of fuel storage tanks
  for (const [tag, bz] of [
    ['nn', -13.65],
    ['ns', -7.75],
    ['sn', -4.45],
    ['ss', 1.45],
  ] as const) {
    b.addCylinder({
      name: `cy_fuel_bol_${tag}_b`,
      x: 27.20,
      y: 0,
      z: bz,
      height: 0.06,
      diameter: 0.28,
      tessellation: 10,
      mat: steelDark,
      grounded: true,
      castShadow: false,
    });
    b.addCylinder({
      name: `cy_fuel_bol_${tag}_p`,
      x: 27.20,
      y: 0.06,
      z: bz,
      height: 0.84,
      diameter: 0.20,
      tessellation: 10,
      mat: hazardTrim,
      grounded: true,
      castShadow: false,
      collider: true,
      surfaceMaterial: 'reinforced_steel',
      includeInNav: false,
    });
  }

  // (D) Customs Warehouse loading-bay steel bumper guards & overhead galvanized ventilation runs
  for (const [tag, zb] of [
    ['e1', -11.92],
    ['e2', -7.28],
    ['e3', -2.32],
    ['e4', 2.32],
    ['e5', 7.28],
    ['e6', 11.92],
  ] as const) {
    b.addDeco(`cy_wh_bmp_${tag}_s`, -10.20, 0, zb - 0.11, -10.04, 1.18, zb + 0.11, steelDark, false);
    b.addDeco(`cy_wh_bmp_${tag}_h`, -10.04, 0.14, zb - 0.09, -10.00, 1.06, zb + 0.09, hazardTrim, false);
  }
  for (const [tag, z0, z1, hz0, hz1] of [
    ['n', -13.98, -13.80, -14.02, -13.98],
    ['s', 13.80, 13.98, 13.98, 14.02],
  ] as const) {
    for (const [side, xb] of [
      ['w', -20.52],
      ['e', -15.68],
    ] as const) {
      b.addDeco(`cy_wh_dbmp_${tag}_${side}_s`, xb - 0.11, 0, z0, xb + 0.11, 1.18, z1, steelDark, false);
      b.addDeco(`cy_wh_dbmp_${tag}_${side}_h`, xb - 0.09, 0.14, hz0, xb + 0.09, 1.06, hz1, hazardTrim, false);
    }
  }
  // Twin interior warehouse HVAC ducts (outside skylight slot X [-20..-16]) + flanking skylight conduits
  for (const [tag, x0, x1] of [
    ['w', -23.60, -22.80],
    ['e', -13.20, -12.40],
  ] as const) {
    b.addDeco(`cy_wh_hvac_${tag}`, x0, 5.20, -13.0, x1, 5.76, 13.0, steelCatwalk, false);
    for (const fz of [-9.5, -4.5, 0.5, 5.5, 10.0]) {
      b.addDeco(`cy_wh_hvac_${tag}_f_${fz}`, x0 - 0.05, 5.16, fz - 0.07, x1 + 0.05, 5.79, fz + 0.07, steelDark, false);
    }
  }
  for (const [tag, cx] of [
    ['w', -20.22],
    ['e', -15.78],
  ] as const) {
    b.addCylinder({
      name: `cy_wh_cond_${tag}`,
      x: cx,
      y: 5.62,
      z: 0,
      height: 25.8,
      diameter: 0.08,
      tessellation: 8,
      rotX: Math.PI * 0.5,
      mat: steelDark,
      castShadow: false,
    });
  }

  // =========================================================================
  // 7. THIN-INSTANCED SKETCHFAB DOCK PROPS & 12 DYNAMIC HAVOK CLUTTER PROPS
  // =========================================================================
  // 10x Ribbed Steel Oil Drums clustered cleanly across Fuel Berth & Dock Corners
  b.addSketchfabOilDrum('cy_drum_f1', 23.2, 0, -11.4, 0.25);
  b.addSketchfabOilDrum('cy_drum_f2', 24.0, 0, -11.6, 1.40);
  b.addSketchfabOilDrum('cy_drum_f3', 23.6, 0, -10.6, 2.65);
  b.addSketchfabOilDrum('cy_drum_f4', 23.2, 0, -3.4, 0.85);
  b.addSketchfabOilDrum('cy_drum_f5', 24.0, 0, -3.6, 2.10);
  b.addSketchfabOilDrum('cy_drum_f6', 23.6, 0, -2.6, 1.20);
  b.addSketchfabOilDrum('cy_drum_f7', 22.2, 0, 15.8, 0.55);
  b.addSketchfabOilDrum('cy_drum_f8', 23.0, 0, 16.0, 1.90);
  b.addSketchfabOilDrum('cy_drum_f9', 26.2, 0, -16.8, 2.80);
  b.addSketchfabOilDrum('cy_drum_f10', 27.0, 0, -16.6, 0.45);

  // 2x Security Terminals (Customs Warehouse Control + 2F Gantry Bridge North Platform)
  b.addSketchfabSecurityTerminal('cy_term_customs', -24.5, 0.0, -12.6, 0);
  b.addSketchfabSecurityTerminal('cy_term_gantry_2f', 0.0, CAT_Y, -16.6, 0);

  // 6x Vaultable Wooden Pallet & Supply Crate Stacks
  b.addSketchfabPalletCrates('cy_pallet_wh_n', -14.8, 0, -10.4, 0.14, 1.0, true);
  b.addSketchfabPalletCrates('cy_pallet_wh_s', -14.6, 0, 10.6, -0.18, 1.0, true);
  b.addSketchfabPalletCrates('cy_pallet_mid', 1.4, 0, -0.4, 0.22, 1.0, true);
  b.addSketchfabPalletCrates('cy_pallet_yard_n', 10.4, 0, -12.6, -0.12, 1.0, true);
  b.addSketchfabPalletCrates('cy_pallet_yard_s', 9.2, 0, 17.0, 0.16, 1.0, true);
  b.addSketchfabPalletCrates('cy_pallet_fuel_n', 21.8, 0, -14.4, -0.10, 1.0, true);

  // 6x Concrete Jersey Barriers breaking full-length 60m North/South Quay & West Alley insta-snipes!
  b.addEditedJerseyBarrier('cy_jb_n_w', new Vector3(-16.0, 0, -17.4), 0.18, true);
  b.addEditedJerseyBarrier('cy_jb_n_e', new Vector3(17.4, 0, -17.8), -0.16, true);
  b.addEditedJerseyBarrier('cy_jb_s_w', new Vector3(-16.4, 0, 18.2), -0.15, true);
  b.addEditedJerseyBarrier('cy_jb_s_e', new Vector3(17.4, 0, 18.4), 0.18, true);
  b.addEditedJerseyBarrier('cy_jb_w_lane', new Vector3(-27.8, 0, -0.6), 0.12, true);
  b.addEditedJerseyBarrier('cy_jb_mid_s', new Vector3(-4.2, 0, 9.2), -0.20, true);

  // Customs Warehouse Office Workstations + 12 Dynamic Havok Clutter Props
  b.addTacticalDeskOrTable('cy_desk_wh_n', -13.2, 0, -12.6, -11.4, 0.85, -11.8, steelDark, concreteWall, 'z');
  b.addTacticalDeskOrTable('cy_desk_wh_s', -13.2, 0, 11.8, -11.4, 0.85, 12.6, steelDark, concreteWall, 'z');
  b.addClutter('cy_mon_wh_n', 'monitor', new Vector3(-12.3, 0.85, -12.2), Math.PI);
  b.addClutter('cy_mon_wh_s', 'monitor', new Vector3(-12.3, 0.85, 12.2), 0);
  b.addClutter('cy_chair_wh_n', 'office_chair', new Vector3(-12.3, 0.0, -10.9), 0.20);
  b.addClutter('cy_chair_wh_s', 'office_chair', new Vector3(-12.3, 0.0, 10.9), Math.PI - 0.18);
  b.addClutter('cy_chair_gantry', 'office_chair', new Vector3(1.5, CAT_Y, -16.2), -0.35);
  b.addClutter('cy_ext_gantry', 'extinguisher', new Vector3(-1.5, CAT_Y, -16.8), 0);
  b.addClutter('cy_ext_wh', 'extinguisher', new Vector3(-11.2, 0.0, -3.4), 0);
  b.addClutter('cy_ext_fuel_n', 'extinguisher', new Vector3(26.6, 0.0, -6.0), 0);
  b.addClutter('cy_ext_fuel_s', 'extinguisher', new Vector3(26.2, 0.0, 3.0), 0);
  b.addClutter('cy_crate_wh', 'crate', new Vector3(-24.2, 0.0, 4.0), 0.14);
  b.addClutter('cy_crate_yard', 'crate', new Vector3(9.4, 0.0, 3.4), Math.PI * 0.5 + 0.08);
  b.addClutter('cy_crate_mid', 'crate', new Vector3(-3.0, 0.0, -5.8), 0.10);

  // =========================================================================
  // 8. 14 CLUSTERED HARBOR FLOODLIGHTS & WAREHOUSE BAYS (ZERO DARK POCKETS!)
  // =========================================================================
  // Customs Freight Warehouse interior high-bay lamps bolted solidly into the underside of the z=-8.8/0/+8.8 skylight trusses!
  addFloodLight('cy_l_wh_n', -18.0, WH_H - 0.26, -8.8, true, [0.94, 0.97, 1.0], 4.4, 18.0, false, WH_H);
  addFloodLight('cy_l_wh_c', -18.0, WH_H - 0.26, 0.0, true, [1.0, 0.92, 0.78], 4.4, 18.0, true, WH_H - 0.12);
  addFloodLight('cy_l_wh_s', -18.0, WH_H - 0.26, 8.8, true, [0.94, 0.97, 1.0], 4.4, 18.0, false, WH_H);
  // Central Gantry Crane Plaza & Under-Bridge Soffit Fill Lights
  // (Open-sky fills omit physical ceiling boxes; only under-bridge soffit lamps bolt onto the gantry underside!)
  addFloodLight('cy_l_gantry_n', 0.0, 6.10, -8.5, true, [0.94, 0.98, 1.0], 3.8, 20.0, false, undefined, false);
  addFloodLight('cy_l_gantry_s', 0.0, 6.10, 8.5, true, [1.0, 0.92, 0.78], 3.8, 20.0, false, undefined, false);
  addFloodLight('cy_l_under_bridge_n', 0.0, CAT_Y - 0.34, -3.0, false, [1.0, 0.88, 0.68], 3.2, 14.0, true, CAT_Y - 0.20, true);
  addFloodLight('cy_l_under_bridge_s', 0.0, CAT_Y - 0.34, 3.0, false, [1.0, 0.88, 0.68], 3.2, 14.0, true, CAT_Y - 0.20, true);
  // Container Yard & Walk-Through Tunnel Alley Open-Sky Fills
  addFloodLight('cy_l_yard_nw', 11.2, 5.4, -7.2, true, [0.90, 0.96, 1.0], 3.6, 18.5, false, undefined, false);
  addFloodLight('cy_l_yard_se', 14.8, 5.4, 7.6, true, [1.0, 0.90, 0.72], 3.6, 18.5, false, undefined, false);
  // Fuel Berth & Perimeter Quay Open-Sky Fills
  addFloodLight('cy_l_fuel_n', 25.0, 5.8, -10.5, false, [1.0, 0.86, 0.64], 3.8, 19.5, false, undefined, false);
  addFloodLight('cy_l_fuel_s', 25.0, 5.8, 9.5, false, [0.92, 0.96, 1.0], 3.8, 19.5, false, undefined, false);
  addFloodLight('cy_l_west_lane', -27.8, 5.8, 0.0, false, [0.88, 0.95, 1.0], 3.6, 19.0, false, undefined, false);
  addFloodLight('cy_l_quay_n', 0.0, 5.8, -19.2, true, [0.92, 0.97, 1.0], 3.4, 19.0, false, undefined, false);
  addFloodLight('cy_l_quay_s', 0.0, 5.8, 19.2, true, [1.0, 0.92, 0.76], 3.4, 19.0, false, undefined, false);

  // =========================================================================
  // 9. 4 CCTV CAMERAS, ACOUSTIC ROOMS, 16 CLEAR SPAWNS & 28 WAYPOINTS
  // =========================================================================
  // Steel wall mounting brackets keep all 4 CCTVs solidly bolted to masonry, crane steel, container walls & perimeter steel!
  b.addDeco('cy_cam_customs_brk', -25.28, 4.84, -13.28, -24.96, 4.98, -12.96, steelDark, false);
  b.addMapCctv({
    id: 'cy_cam_customs',
    label: 'CAM 01 CUSTOMS BAY',
    position: new Vector3(-25.02, 4.9, -13.02),
    lookTarget: new Vector3(-14.5, 1.2, 2.5),
  });
  // Bolted flush onto NW gantry crane leg (`crane_leg_nw`, X -6.56..-5.96, Z -13.90..-13.30) via steel flange + arm
  b.addDeco('cy_cam_gantry_plate', -6.04, 5.64, -13.56, -5.90, 5.96, -13.26, steelDark, false);
  b.addDeco('cy_cam_gantry_arm', -6.02, 5.73, -13.44, -5.78, 5.87, -13.20, steelDark, false);
  b.addMapCctv({
    id: 'cy_cam_gantry',
    label: 'CAM 02 GANTRY BRIDGE',
    position: new Vector3(-5.82, 5.8, -13.24),
    lookTarget: new Vector3(2.5, 2.0, 3.0),
  });
  // Bolted flush onto the upper Ochre container North face (`cy_box_ochre_se_top`, X 15.8..20.6, Y 2.65..5.30, Z 13.4..16.0)
  b.addDeco('cy_cam_yard_plate', 15.90, 4.94, 13.34, 16.22, 5.24, 13.48, steelDark, false);
  b.addDeco('cy_cam_yard_arm', 15.98, 5.02, 13.18, 16.14, 5.16, 13.42, steelDark, false);
  b.addMapCctv({
    id: 'cy_cam_yard',
    label: 'CAM 03 CONTAINER YARD',
    position: new Vector3(16.06, 5.10, 13.22),
    lookTarget: new Vector3(10.5, 1.2, -3.0),
  });
  // Bolted flush onto the East corrugated steel perimeter wall (`x = 30.0`) with mounting flange & arm
  b.addDeco('cy_cam_fuel_plate', 29.92, 5.24, -17.66, 30.06, 5.56, -17.34, steelDark, false);
  b.addDeco('cy_cam_fuel_arm', 29.74, 5.33, -17.58, 30.02, 5.47, -17.42, steelDark, false);
  b.addMapCctv({
    id: 'cy_cam_fuel',
    label: 'CAM 04 FUEL BERTH',
    position: new Vector3(29.80, 5.4, -17.5),
    lookTarget: new Vector3(24.0, 1.2, 4.0),
  });

  // 8 Named Acoustic Rooms (enclosed Warehouse & 2F Gantry Bridge evaluated first!)
  const rooms: Array<[string, string, '1F' | '2F', number, number, number, number, number, number]> = [
    ['cy_gantry_2f', 'GANTRY BRIDGE', '2F', -5.4, 3.25, -17.8, 8.6, 9.2, 17.8],
    ['cy_customs_wh', 'CUSTOMS BAY', '1F', -25.8, 0, -13.8, -10.2, WH_H, 13.8],
    ['cy_west_lane', 'WEST DOCK', '1F', -30.0, 0, -17.8, -25.8, WALL_H, 17.8],
    ['cy_north_quay', 'NORTH QUAY', '1F', -30.0, 0, -21.0, 30.0, WALL_H, -13.8],
    ['cy_south_quay', 'SOUTH QUAY', '1F', -30.0, 0, 13.8, 30.0, WALL_H, 21.0],
    ['cy_gantry_1f', 'GANTRY PLAZA', '1F', -10.2, 0, -13.8, 6.8, 3.25, 13.8],
    ['cy_container_yard', 'CONTAINER YARD', '1F', 6.8, 0, -13.8, 21.0, WALL_H, 13.8],
    ['cy_fuel_berth', 'FUEL BERTH', '1F', 21.0, 0, -21.0, 30.0, WALL_H, 21.0],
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

  const openPortals: Array<[string, string, string, [number, number, number]]> = [
    ['p_wh_gp_n', 'cy_customs_wh', 'cy_gantry_1f', [-10.5, 1.5, -9.6]],
    ['p_wh_gp_c', 'cy_customs_wh', 'cy_gantry_1f', [-10.5, 1.5, 0.0]],
    ['p_wh_gp_s', 'cy_customs_wh', 'cy_gantry_1f', [-10.5, 1.5, 9.6]],
    ['p_wh_wl_n', 'cy_customs_wh', 'cy_west_lane', [-25.5, 1.5, -7.4]],
    ['p_wh_wl_s', 'cy_customs_wh', 'cy_west_lane', [-25.5, 1.5, 7.4]],
    ['p_wh_nq', 'cy_customs_wh', 'cy_north_quay', [-18.1, 1.5, -13.6]],
    ['p_wh_sq', 'cy_customs_wh', 'cy_south_quay', [-18.1, 1.5, 13.6]],
    ['p_wl_nq', 'cy_west_lane', 'cy_north_quay', [-27.8, 1.5, -14.2]],
    ['p_wl_sq', 'cy_west_lane', 'cy_south_quay', [-27.8, 1.5, 14.2]],
    ['p_gp_nq', 'cy_gantry_1f', 'cy_north_quay', [-3.0, 1.5, -13.8]],
    ['p_gp_sq', 'cy_gantry_1f', 'cy_south_quay', [3.0, 1.5, 13.8]],
    ['p_gp_cy_n', 'cy_gantry_1f', 'cy_container_yard', [6.8, 1.5, -9.4]],
    ['p_gp_cy_s', 'cy_gantry_1f', 'cy_container_yard', [6.8, 1.5, 5.2]],
    ['p_cy_fb_n', 'cy_container_yard', 'cy_fuel_berth', [21.0, 1.5, -7.2]],
    ['p_cy_fb_s', 'cy_container_yard', 'cy_fuel_berth', [21.0, 1.5, 3.2]],
    ['p_cy_nq', 'cy_container_yard', 'cy_north_quay', [13.5, 1.5, -13.8]],
    ['p_cy_sq', 'cy_container_yard', 'cy_south_quay', [13.4, 1.5, 13.8]],
    ['p_g2f_ne', 'cy_north_quay', 'cy_gantry_2f', [8.5, 1.8, -16.1]],
    ['p_g2f_sw', 'cy_south_quay', 'cy_gantry_2f', [-8.5, 1.8, 16.1]],
  ];
  for (const [id, roomA, roomB, pos] of openPortals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  // 16 Widely Distributed Clear Spawns (8 Attacker West/Warehouse + 8 Defender East/Yard/Fuel!)
  // Every single spawn strictly >= 1.4m clear of ALL walls, containers, tanks, BearCat & stairs + zero spawn-snipe LOS!
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'cy_sp_atk_nw', label: 'NW QUAY APRON', team: 'attacker', position: new Vector3(-27.6, 0.05, -16.2), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_w_north', label: 'WEST DOCK NORTH', team: 'attacker', position: new Vector3(-28.0, 0.05, -7.4), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_w_south', label: 'WEST DOCK SOUTH', team: 'attacker', position: new Vector3(-28.0, 0.05, 7.4), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_sw', label: 'SW QUAY APRON', team: 'attacker', position: new Vector3(-27.6, 0.05, 16.2), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_wh_n', label: 'CUSTOMS BAY NORTH', team: 'attacker', position: new Vector3(-21.8, 0.05, -9.8), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_wh_c', label: 'CUSTOMS BAY MID', team: 'attacker', position: new Vector3(-16.8, 0.05, -3.2), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_wh_s', label: 'CUSTOMS BAY SOUTH', team: 'attacker', position: new Vector3(-21.8, 0.05, 9.8), yawRad: -Math.PI * 0.5 },
    { id: 'cy_sp_atk_nq_w', label: 'NORTH QUAY WEST', team: 'attacker', position: new Vector3(-18.8, 0.05, -19.2), yawRad: -Math.PI * 0.55 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'cy_sp_def_ne', label: 'NE FUEL BERTH', team: 'defender', position: new Vector3(27.4, 0.05, -19.2), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_fuel_n', label: 'FUEL BERTH NORTH', team: 'defender', position: new Vector3(24.8, 0.05, -14.2), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_fuel_mid', label: 'FUEL BERTH MID', team: 'defender', position: new Vector3(24.6, 0.05, 5.2), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_se', label: 'SE FUEL BERTH', team: 'defender', position: new Vector3(27.4, 0.05, 19.2), yawRad: Math.PI * 0.45 },
    { id: 'cy_sp_def_sq_e', label: 'SOUTH QUAY EAST', team: 'defender', position: new Vector3(20.0, 0.05, 19.2), yawRad: Math.PI * 0.35 },
    { id: 'cy_sp_def_yard_n', label: 'CONTAINER YARD NORTH', team: 'defender', position: new Vector3(19.6, 0.05, -19.2), yawRad: Math.PI * 0.65 },
    { id: 'cy_sp_def_yard_c', label: 'CONTAINER YARD MID', team: 'defender', position: new Vector3(11.4, 0.05, 1.8), yawRad: Math.PI * 0.5 },
    { id: 'cy_sp_def_gantry_2f', label: 'GANTRY BRIDGE', team: 'defender', position: new Vector3(2.8, CAT_Y + 0.02, 15.6), yawRad: 0 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-27.8, 0.14, -15.0), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(27.8, 0.14, 15.0), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(0.0, 0.14, -19.8), yawRad: Math.PI },
  );

  b.addSitePair(
    {
      id: 'cy_core',
      label: 'Gantry Plaza & Container Yard',
      floorLabel: '1F',
      siteA: { callout: '1F CUSTOMS BAY', floor: '1F', center: new Vector3(-16.2, 0, 0.0), radiusM: 3.4 },
      siteB: { callout: '1F CONTAINER YARD', floor: '1F', center: new Vector3(11.4, 0, -1.8), radiusM: 3.4 },
      defenderSpawns,
    },
    false,
  );

  // 28 Continuous-Loop Tactical Waypoints (20 on 1F + 8 on 2F Gantry Bridge & Container-Top Spur!)
  const waypoints: Array<[string, '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    // 1F West Dock & Customs Warehouse
    ['wp_cy_nw_quay', '1F', 'roam', -27.4, 0, -17.6],
    ['wp_cy_w_lane_n', '1F', 'roam', -27.8, 0, -7.4],
    ['wp_cy_w_lane_s', '1F', 'roam', -27.8, 0, 7.4],
    ['wp_cy_sw_quay', '1F', 'roam', -27.4, 0, 17.6],
    ['wp_cy_wh_n', '1F', 'approach', -21.2, 0, -9.2],
    ['wp_cy_wh_c', '1F', 'anchor', -18.2, 0, 0.0],
    ['wp_cy_wh_s', '1F', 'approach', -21.2, 0, 9.2],
    // 1F North & South Quay Loops + Stair Approaches
    ['wp_cy_nq_w', '1F', 'roam', -8.8, 0, -18.4],
    ['wp_cy_nq_stair', '1F', 'approach', 13.6, 0, -16.1],
    ['wp_cy_sq_stair', '1F', 'approach', -13.6, 0, 16.1],
    ['wp_cy_sq_e', '1F', 'roam', 20.2, 0, 18.8],
    // 1F Central Gantry Plaza
    ['wp_cy_plaza_n', '1F', 'approach', -4.2, 0, -9.4],
    ['wp_cy_plaza_c', '1F', 'anchor', -0.8, 0, 0.8],
    ['wp_cy_plaza_s', '1F', 'approach', 2.4, 0, 10.6],
    // 1F Container Yard & Open Container Tunnels
    ['wp_cy_tun_crimson', '1F', 'approach', 10.6, 0, -9.4],
    ['wp_cy_yard_mid', '1F', 'anchor', 11.4, 0, 1.8],
    ['wp_cy_tun_forest', '1F', 'approach', 13.4, 0, 8.4],
    // 1F Far-East Fuel Berth
    ['wp_cy_fuel_n', '1F', 'roam', 24.4, 0, -14.0],
    ['wp_cy_fuel_mid', '1F', 'roam', 24.8, 0, 0.6],
    ['wp_cy_fuel_s', '1F', 'roam', 24.6, 0, 17.6],
    // 2F Maritime Gantry Crane Bridge & East Container-Top Catwalk (`y = 3.40m`)
    ['wp_cy_2f_pn_e', '2F', 'approach', 3.4, CAT_Y, -15.8],
    ['wp_cy_2f_pn_w', '2F', 'roam', -3.0, CAT_Y, -15.6],
    ['wp_cy_2f_bridge_n', '2F', 'anchor', 0.0, CAT_Y, -7.6],
    ['wp_cy_2f_bridge_c', '2F', 'anchor', 0.0, CAT_Y, 0.0],
    ['wp_cy_2f_bridge_s', '2F', 'anchor', 0.0, CAT_Y, 7.6],
    ['wp_cy_2f_spur_e', '2F', 'anchor', 5.8, CAT_Y, 0.0],
    ['wp_cy_2f_ps_w', '2F', 'approach', -3.4, CAT_Y, 15.8],
    ['wp_cy_2f_ps_e', '2F', 'roam', 3.0, CAT_Y, 15.6],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(0, 2.0, 0),
    initialSitePairIndex,
  });
}
