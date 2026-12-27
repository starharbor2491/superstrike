import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * HELIOS METRO — 96m x 80m 100% Indoor Split-Level Grand Subway Station,
 * Skylit Marble Rotunda & Armored Gold Vault, Biometric Data Center & Executive Skybridge
 *
 * Macro Topology (100% distinct from Killbox Factory, Cargo Refinery, and Mirage Tunnels):
 *  - South Half (z = +12 .. +39, full 96m width): Grand Underground Metro Station featuring a
 *    recessed dual-track subway trench (y = -1.2m), 3 level platform crossover bridges (y = 0m),
 *    4 gentle access ramps, and 2 walk-through illuminated armored Metro railcar coaches!
 *  - Center-North Hub: Soaring 9.8m skylit Veined Marble Rotunda framing a 2-Chamber Pass-Through
 *    Armored Gold Vault with iconic circular Bank Vault Door, gold bullion pallets & volumetric beams.
 *  - NW Quadrant: Cool cyan-lit Biometric Data Center Server Labyrinth with raised floor grates,
 *    server aisles, security terminals & 3 framed breachable drywall cuts.
 *  - NE Quadrant: Warm walnut & brass Executive Wing with wrap-around 2F Mezzanine (y = 3.2m) and
 *    a glass-railed 2F Skybridge overlooking the Grand Rotunda (reached via 2 grand staircases).
 */
export function buildHeliosVaultMap(
  scene: Scene,
  assetRegistry: TacticalAssetRegistry | undefined,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'helios_vault', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0012;
  scene.fogColor = new Color3(0.38, 0.45, 0.54);

  // Crisp cool metropolitan atrium daylight above the Rotunda skylight
  b.addSkyBackdrop('#1a2a3d', '#405b78', '#7d98b2');
  b.configureVolumetricShafts(new Color3(0.92, 0.96, 1.0), 0.14);

  // =========================================================================
  // 1. MULTI-CHANNEL FORGED METROPOLITAN VAULT & SUBWAY PBR PALETTE
  // =========================================================================
  const marbleFloor = b.forgeMaterial('hv_marble_fl', 'marble_veined', {
    baseHex: '#d4cfc4',
    accentHex: '#7d7870',
    seed: 301,
    normalStrength: 1.4,
    roughnessScale: 0.74,
    uvScale: 0.72,
    worldSurface: { macroBreakup: 0.44, creviceGrime: 0.24, wetPuddles: 0.0, topDust: 0.06 },
  });
  const marbleWall = b.forgeMaterial('hv_marble_wl', 'marble_veined', {
    baseHex: '#c8c3b8',
    accentHex: '#726d65',
    seed: 307,
    normalStrength: 1.7,
    roughnessScale: 0.80,
    uvScale: 0.85,
    castShadow: true,
    worldSurface: { macroBreakup: 0.52, creviceGrime: 0.44, wetPuddles: 0.0, topDust: 0.16 },
  });
  const subwayTile = b.forgeMaterial('hv_sub_tile', 'formwork_concrete', {
    baseHex: '#8d969e',
    accentHex: '#505962',
    seed: 313,
    normalStrength: 2.3,
    uvScale: 0.85,
    castShadow: true,
    worldSurface: { macroBreakup: 0.65, creviceGrime: 0.62, wetPuddles: 0.0, topDust: 0.22 },
  });
  const trackBallast = b.forgeMaterial('hv_ballast', 'wet_concrete_floor', {
    baseHex: '#3c4249',
    accentHex: '#20242a',
    seed: 319,
    normalStrength: 2.3,
    uvScale: 0.62,
    worldSurface: { macroBreakup: 0.72, creviceGrime: 0.45, wetPuddles: 0.46, topDust: 0.05 },
  });
  const serverFloor = b.forgeMaterial('hv_srv_fl', 'diamond_plate', {
    baseHex: '#2b3440',
    accentHex: '#151b22',
    seed: 325,
    normalStrength: 2.6,
    metallicBase: 0.62,
    uvScale: 1.10,
    worldSurface: { macroBreakup: 0.40, creviceGrime: 0.34, wetPuddles: 0.0, topDust: 0.08 },
  });
  const walnutTimber = b.forgeMaterial('hv_walnut', 'wood_timber_slat', {
    baseHex: '#6e492c',
    accentHex: '#3c2514',
    seed: 331,
    normalStrength: 2.3,
    uvScale: 0.95,
    castShadow: true,
    worldSurface: { macroBreakup: 0.48, creviceGrime: 0.38, wetPuddles: 0.0, topDust: 0.14 },
  });
  const titaniumVault = b.forgeMaterial('hv_titanium', 'painted_steel_panel', {
    baseHex: '#4b5561',
    accentHex: '#262d36',
    seed: 337,
    normalStrength: 2.4,
    metallicBase: 0.72,
    uvScale: 0.90,
    castShadow: true,
    worldSurface: { macroBreakup: 0.45, creviceGrime: 0.42, wetPuddles: 0.0, topDust: 0.12 },
  });
  const metroCarPaint = b.forgeMaterial('hv_metro_car', 'painted_steel_panel', {
    baseHex: '#2c4c6b',
    accentHex: '#192e44',
    seed: 343,
    normalStrength: 2.0,
    metallicBase: 0.64,
    uvScale: 0.85,
    castShadow: true,
    worldSurface: { macroBreakup: 0.38, creviceGrime: 0.46, wetPuddles: 0.0, topDust: 0.16 },
  });
  const brushedBrass = b.forgeMaterial('hv_brass', 'brushed_metal_trim', {
    baseHex: '#c9a246',
    accentHex: '#7d5f1d',
    seed: 349,
    normalStrength: 1.8,
    metallicBase: 0.86,
    roughnessScale: 0.68,
    uvScale: 1.0,
    worldSurface: { macroBreakup: 0.30, creviceGrime: 0.30, wetPuddles: 0.0, topDust: 0.10 },
  });
  const darkSteel = b.forgeMaterial('hv_dark_steel', 'brushed_metal_trim', {
    baseHex: '#262c34',
    accentHex: '#14181e',
    seed: 355,
    normalStrength: 2.2,
    metallicBase: 0.70,
    uvScale: 1.0,
    castShadow: true,
    worldSurface: { macroBreakup: 0.42, creviceGrime: 0.44, wetPuddles: 0.0, topDust: 0.16 },
  });
  const ceilingAcoustic = b.forgeMaterial('hv_ceil', 'acoustic_ceiling', {
    baseHex: '#353d47',
    accentHex: '#1e242c',
    seed: 361,
    normalStrength: 2.1,
    uvScale: 0.90,
    castShadow: true,
    worldSurface: { macroBreakup: 0.50, creviceGrime: 0.22, wetPuddles: 0.0, topDust: 0.0 },
  });
  const tactileYellow = b.forgeMaterial('hv_tactile', 'hazard_stripe', {
    baseHex: '#e2a624',
    accentHex: '#282c32',
    seed: 367,
    normalStrength: 1.8,
    metallicBase: 0.24,
    uvScale: 1.15,
    worldSurface: { macroBreakup: 0.32, creviceGrime: 0.40, wetPuddles: 0.0, topDust: 0.14 },
  });

  const glowCyan = b.makeFlatMaterial('hv_glow_cyan', [0.54, 0.90, 1.0], 0.16, 0.04);
  glowCyan.emissiveColor = new Color3(0.40, 0.90, 1.18);
  const glowAmber = b.makeFlatMaterial('hv_glow_amber', [1.0, 0.82, 0.48], 0.16, 0.04);
  glowAmber.emissiveColor = new Color3(1.18, 0.80, 0.36);
  const glowWhite = b.makeFlatMaterial('hv_glow_white', [0.96, 0.98, 1.0], 0.14, 0.04);
  glowWhite.emissiveColor = new Color3(1.02, 1.05, 1.12);

  const TRACK_Y = -1.2;
  const MEZZ_Y = 3.2;
  const WING_H = 5.4;
  const METRO_H = 6.2;
  const ROTUNDA_H = 9.8;

  const addCeilingStrip = (
    id: string,
    cx: number,
    ceilY: number,
    cz: number,
    alongX: boolean,
    color: [number, number, number],
    intensity: number,
    range: number,
    shootable = false,
  ): void => {
    const hw = alongX ? 1.2 : 0.18;
    const hd = alongX ? 0.18 : 1.2;
    b.addDeco(`${id}_hs`, cx - hw, ceilY - 0.06, cz - hd, cx + hw, ceilY, cz + hd, darkSteel, false);
    if (!shootable) {
      const glow = color[2] > color[0] + 0.10 ? glowCyan : color[0] > color[2] + 0.10 ? glowAmber : glowWhite;
      b.addDeco(`${id}_gl`, cx - hw + 0.08, ceilY - 0.10, cz - hd + 0.05, cx + hw - 0.08, ceilY - 0.055, cz + hd - 0.05, glow, false);
    }
    b.addRoomLight({
      id,
      position: new Vector3(cx, ceilY - 0.55, cz),
      color,
      intensity,
      range,
      shootableFixture: shootable,
      ceilingY: ceilY,
      flushMount: true,
      alongX,
    });
  };

  const addWallCctv = (
    id: string,
    label: string,
    wx: number,
    wy: number,
    wz: number,
    axis: 'x' | 'z',
    outSign: 1 | -1,
    lookTarget: Vector3,
  ): void => {
    if (axis === 'x') {
      b.addDeco(`${id}_pl`, wx - 0.07, wy - 0.15, wz - 0.15, wx + 0.07, wy + 0.15, wz + 0.15, darkSteel, false);
      b.addMapCctv({ id, label, position: new Vector3(wx + outSign * 0.18, wy, wz), lookTarget });
    } else {
      b.addDeco(`${id}_pl`, wx - 0.15, wy - 0.15, wz - 0.07, wx + 0.15, wy + 0.15, wz + 0.07, darkSteel, false);
      b.addMapCctv({ id, label, position: new Vector3(wx, wy, wz + outSign * 0.18), lookTarget });
    }
  };

  // =========================================================================
  // 2. FLOOR SLABS & GRAND RECESSED METRO SUBWAY STATION (SOUTH HALF)
  // =========================================================================
  // North Main Level Floor (z = -40 .. +21.5): Marble Rotunda/Executive + Raised Server Floor + North Metro Platform
  b.addSolid('hv_fl_rotunda', -16.5, -0.4, -40.4, 48.4, 0.0, 21.5, marbleFloor, 'concrete', true, false);
  b.addSolid('hv_fl_datacenter', -48.4, -0.4, -40.4, -16.5, 0.0, 12.0, serverFloor, 'thin_metal', true, false);
  b.addSolid('hv_fl_nplat_w', -48.4, -0.4, 12.0, -16.5, 0.0, 21.5, marbleFloor, 'concrete', true, false);
  // South Metro Platform (z = +31.5 .. +40.4)
  b.addSolid('hv_fl_splat', -48.4, -0.4, 31.5, 48.4, 0.0, 40.4, marbleFloor, 'concrete', true, false);

  // Recessed Dual Subway Track Trench Floor (y = -1.2m, z = +21.5 .. +31.5)
  b.addSolid('hv_track_bed', -48.4, TRACK_Y - 0.4, 21.3, 48.4, TRACK_Y, 31.7, trackBallast, 'concrete', true, false);
  // Platform Retaining Curbs (y = -1.2..0.0) & Yellow Tactile Safety Strips along both 96m Subway Platforms!
  b.addSolid('hv_curb_n', -47.8, TRACK_Y, 21.2, 47.8, 0.0, 21.6, subwayTile, 'concrete', true, false);
  b.addSolid('hv_curb_s', -47.8, TRACK_Y, 31.4, 47.8, 0.0, 31.8, subwayTile, 'concrete', true, false);
  b.addDeco('hv_tact_n', -47.5, 0.006, 20.85, 47.5, 0.018, 21.45, tactileYellow, false);
  b.addDeco('hv_tact_s', -47.5, 0.006, 31.55, 47.5, 0.018, 32.15, tactileYellow, false);

  // Dual Parallel Steel Subway Rails running all 96m across the recessed track bed (0 extra DC!)
  for (const rz of [23.1, 24.7, 28.1, 29.7]) {
    b.addDeco(`hv_rail_${rz}`, -47.5, TRACK_Y, rz - 0.06, 47.5, TRACK_Y + 0.09, rz + 0.06, darkSteel, false);
  }
  // 3 Flat Level Crossover Bridges (y = 0.0m) spanning North <-> South Platforms cleanly!
  b.addSolid('hv_br_w', -47.8, -0.30, 21.5, -41.5, 0.0, 31.5, marbleFloor, 'concrete', true, false);
  b.addSolid('hv_br_c', -13.5, -0.30, 21.5, -7.5, 0.0, 31.5, marbleFloor, 'concrete', true, false);
  b.addSolid('hv_br_e', 41.5, -0.30, 21.5, 47.8, 0.0, 31.5, marbleFloor, 'concrete', true, false);
  // 4 Gentle 16-degree Sloped Ramps connecting the Bridges smoothly down onto the -1.2m Subway Track Bed!
  b.addStaircase({ name: 'hv_tr_ramp_wn', x0: -41.5, z0: 21.6, x1: -37.0, z1: 25.0, yLow: TRACK_Y, yHigh: 0.0, riseAxis: '-x', treadMat: subwayTile, railMat: tactileYellow, railSides: 'max', surface: 'concrete' });
  b.addStaircase({ name: 'hv_tr_ramp_mw', x0: -18.0, z0: 28.0, x1: -13.5, z1: 31.4, yLow: TRACK_Y, yHigh: 0.0, riseAxis: '+x', treadMat: subwayTile, railMat: tactileYellow, railSides: 'min', surface: 'concrete' });
  b.addStaircase({ name: 'hv_tr_ramp_me', x0: -7.5, z0: 21.6, x1: -3.0, z1: 25.0, yLow: TRACK_Y, yHigh: 0.0, riseAxis: '-x', treadMat: subwayTile, railMat: tactileYellow, railSides: 'max', surface: 'concrete' });
  b.addStaircase({ name: 'hv_tr_ramp_es', x0: 37.0, z0: 28.0, x1: 41.5, z1: 31.4, yLow: TRACK_Y, yHigh: 0.0, riseAxis: '+x', treadMat: subwayTile, railMat: tactileYellow, railSides: 'min', surface: 'concrete' });

  // 2 WALK-THROUGH PARKED ARMORED METRO RAILCAR COACHES on the Track Bed (players can sprint straight through!)
  const addWalkthroughMetroCar = (name: string, x0: number, x1: number, zCenter: number): void => {
    const z0 = zCenter - 1.48;
    const z1 = zCenter + 1.48;
    const flY = TRACK_Y + 0.16;
    const topY = TRACK_Y + 3.08;
    const len = x1 - x0;
    const d1a = x0 + len * 0.22;
    const d1b = d1a + 2.4;
    const d2a = x0 + len * 0.62;
    const d2b = d2a + 2.4;
    // Car floor & sloped aerodynamic steel roof
    b.addSolid(`${name}_fl`, x0, TRACK_Y, z0, x1, flY, z1, serverFloor, 'thin_metal', true, false);
    b.addSolid(`${name}_rf`, x0 - 0.1, topY - 0.24, z0 - 0.06, x1 + 0.1, topY, z1 + 0.06, metroCarPaint, 'thin_metal', false, true);
    // End cab bulkheads (with open front/rear pass-through gangway doors!)
    b.addSolid(`${name}_ew1`, x0, flY, z0, x0 + 0.24, topY - 0.24, z0 + 0.72, metroCarPaint, 'thin_metal');
    b.addSolid(`${name}_ew2`, x0, flY, z1 - 0.72, x0 + 0.24, topY - 0.24, z1, metroCarPaint, 'thin_metal');
    b.addSolid(`${name}_ee1`, x1 - 0.24, flY, z0, x1, topY - 0.24, z0 + 0.72, metroCarPaint, 'thin_metal');
    b.addSolid(`${name}_ee2`, x1 - 0.24, flY, z1 - 0.72, x1, topY - 0.24, z1, metroCarPaint, 'thin_metal');
    // North & South side body panels split by TWO wide open sliding passenger doors (`d1a..d1b` & `d2a..d2b`)!
    for (const [side, sz0, sz1] of [['n', z0, z0 + 0.22], ['s', z1 - 0.22, z1]] as const) {
      b.addSolid(`${name}_${side}1`, x0, flY, sz0, d1a, topY - 0.24, sz1, metroCarPaint, 'thin_metal');
      b.addSolid(`${name}_${side}2`, d1b, flY, sz0, d2a, topY - 0.24, sz1, metroCarPaint, 'thin_metal');
      b.addSolid(`${name}_${side}3`, d2b, flY, sz0, x1, topY - 0.24, sz1, metroCarPaint, 'thin_metal');
      // Crisp brushed brass/amber transit stripe (split cleanly around both open doorways!) + dark recessed window band
      b.addDeco(`${name}_${side}_st1`, x0, flY + 1.05, sz0 - 0.02, d1a, flY + 1.24, sz1 + 0.02, brushedBrass, false);
      b.addDeco(`${name}_${side}_st2`, d1b, flY + 1.05, sz0 - 0.02, d2a, flY + 1.24, sz1 + 0.02, brushedBrass, false);
      b.addDeco(`${name}_${side}_st3`, d2b, flY + 1.05, sz0 - 0.02, x1, flY + 1.24, sz1 + 0.02, brushedBrass, false);
      b.addDeco(`${name}_${side}_w1`, x0 + 0.45, flY + 1.38, sz0 - 0.025, d1a - 0.3, flY + 2.24, sz1 + 0.025, darkSteel, false);
      b.addDeco(`${name}_${side}_w2`, d1b + 0.3, flY + 1.38, sz0 - 0.025, d2a - 0.3, flY + 2.24, sz1 + 0.025, darkSteel, false);
      b.addDeco(`${name}_${side}_w3`, d2b + 0.3, flY + 1.38, sz0 - 0.025, x1 - 0.45, flY + 2.24, sz1 + 0.025, darkSteel, false);
    }
    // Roof-mounted Metro AC pod + interior glowing ceiling light strip inside the railcar!
    b.addDeco(`${name}_ac`, x0 + len * 0.32, topY, zCenter - 0.95, x0 + len * 0.68, topY + 0.32, zCenter + 0.95, darkSteel, false);
    b.addDeco(`${name}_lit`, x0 + 1.2, topY - 0.30, zCenter - 0.16, x1 - 1.2, topY - 0.24, zCenter + 0.16, glowWhite, false);
  };
  addWalkthroughMetroCar('hv_car_west', -34.5, -20.5, 23.9);
  addWalkthroughMetroCar('hv_car_east', 4.5, 21.5, 28.9);
  // Track maintenance utility flatcar obstacle on far east north track
  b.addSolid('hv_car_maint', 26.5, TRACK_Y, 22.7, 34.0, TRACK_Y + 1.35, 25.1, darkSteel, 'thin_metal');
  b.addDeco('hv_car_maint_hz', 26.45, TRACK_Y + 1.16, 22.65, 34.05, TRACK_Y + 1.38, 25.15, tactileYellow, false);

  // Rhythmic Metro Station Platform Marble Columns & Arched Subway Ceiling Ribs (y = 6.2m)
  for (const px of [-38.0, -26.0, -16.0, 0.0, 14.0, 26.0, 38.0]) {
    b.addSolid(`hv_sub_col_n_${px}`, px - 0.55, 0, 17.5, px + 0.55, METRO_H, 18.6, marbleWall, 'concrete', true, true);
    b.addDeco(`hv_sub_cap_n_${px}`, px - 0.64, 0, 17.4, px + 0.64, 0.36, 18.7, darkSteel, false);
    b.addSolid(`hv_sub_col_s_${px}`, px - 0.55, 0, 34.4, px + 0.55, METRO_H, 35.5, marbleWall, 'concrete', true, true);
    b.addDeco(`hv_sub_cap_s_${px}`, px - 0.64, 0, 34.3, px + 0.64, 0.36, 35.6, darkSteel, false);
    b.addDeco(`hv_sub_rib_${px}`, px - 0.36, METRO_H - 0.55, 12.0, px + 0.36, METRO_H, 39.4, subwayTile, false);
  }
  b.addSolid('hv_metro_roof', -48.2, METRO_H, 12.0, 48.2, METRO_H + 0.42, 40.2, ceilingAcoustic, 'concrete', false, true);
  b.addOverheadHvacDuct({ name: 'hv_metro_hvac_n', x0: -46.0, z0: 15.0, x1: 46.0, z1: 15.0, y: 5.5, ceilingY: METRO_H, width: 0.9, height: 0.45, ductMat: titaniumVault, flangeMat: darkSteel });
  b.addOverheadHvacDuct({ name: 'hv_metro_hvac_s', x0: -46.0, z0: 37.2, x1: 46.0, z1: 37.2, y: 5.5, ceilingY: METRO_H, width: 0.9, height: 0.45, ductMat: titaniumVault, flangeMat: darkSteel });

  // Outer Indoor Envelope Walls (96m x 80m completely enclosed subterranean metropolitan complex!)
  b.addDetailedWall({ name: 'hv_per_n', x0: -48.5, y0: 0, z0: -40.5, x1: 48.5, y1: 7.4, z1: -39.6, wallMat: marbleWall, trimMat: darkSteel, pilasterSpacing: 7.5 });
  b.addDetailedWall({ name: 'hv_per_s', x0: -48.5, y0: 0, z0: 39.6, x1: 48.5, y1: 7.4, z1: 40.5, wallMat: subwayTile, trimMat: darkSteel, pilasterSpacing: 7.5 });
  b.addDetailedWall({ name: 'hv_per_w', x0: -48.5, y0: 0, z0: -39.6, x1: -47.8, y1: 7.4, z1: 39.6, wallMat: subwayTile, trimMat: darkSteel, pilasterSpacing: 7.5 });
  b.addDetailedWall({ name: 'hv_per_e', x0: 47.8, y0: 0, z0: -39.6, x1: 48.5, y1: 7.4, z1: 39.6, wallMat: walnutTimber, trimMat: brushedBrass, pilasterSpacing: 7.5 });

  // Concourse Divider Wall separating Metro Station (z > 12) from North Complex (z < 12) with 4 Grand Ticket Portals!
  b.addDetailedWall({ name: 'hv_conc_w1', x0: -47.8, y0: 0, z0: 11.4, x1: -38.0, y1: WING_H, z1: 12.2, wallMat: marbleWall, trimMat: darkSteel });
  b.addDetailedWall({ name: 'hv_conc_w2', x0: -31.5, y0: 0, z0: 11.4, x1: -11.0, y1: WING_H, z1: 12.2, wallMat: marbleWall, trimMat: darkSteel });
  b.addDetailedWall({ name: 'hv_conc_c', x0: -4.5, y0: 0, z0: 11.4, x1: 4.5, y1: WING_H, z1: 12.2, wallMat: marbleWall, trimMat: brushedBrass, pilasterSpacing: 0 });
  b.addDetailedWall({ name: 'hv_conc_e1', x0: 11.0, y0: 0, z0: 11.4, x1: 31.5, y1: WING_H, z1: 12.2, wallMat: marbleWall, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_conc_e2', x0: 38.0, y0: 0, z0: 11.4, x1: 47.8, y1: WING_H, z1: 12.2, wallMat: walnutTimber, trimMat: brushedBrass });
  // Recessed Grand Ticket Archways linking Metro North Platform <-> Data Center / Rotunda / Executive Wing!
  b.addSolid('hv_gate_w_tr', -38.0, 4.2, 11.4, -31.5, WING_H, 12.2, marbleWall, 'concrete', false);
  b.addSolid('hv_gate_mw_tr', -11.0, 4.4, 11.4, -4.5, WING_H, 12.2, marbleWall, 'concrete', false);
  b.addSolid('hv_gate_me_tr', 4.5, 4.4, 11.4, 11.0, WING_H, 12.2, marbleWall, 'concrete', false);
  b.addSolid('hv_gate_e_tr', 31.5, 4.2, 11.4, 38.0, WING_H, 12.2, walnutTimber, 'concrete', false);
  b.addRecessedDoorway({ name: 'hv_gate_w', cx: -34.75, floorY: 0, cz: 11.8, width: 6.5, height: 4.2, wallThickness: 0.8, alongX: true, frameMat: darkSteel, accentMat: glowCyan });
  b.addRecessedDoorway({ name: 'hv_gate_mw', cx: -7.75, floorY: 0, cz: 11.8, width: 6.5, height: 4.4, wallThickness: 0.8, alongX: true, frameMat: brushedBrass, accentMat: glowAmber });
  b.addRecessedDoorway({ name: 'hv_gate_me', cx: 7.75, floorY: 0, cz: 11.8, width: 6.5, height: 4.4, wallThickness: 0.8, alongX: true, frameMat: brushedBrass, accentMat: glowAmber });
  b.addRecessedDoorway({ name: 'hv_gate_e', cx: 34.75, floorY: 0, cz: 11.8, width: 6.5, height: 4.2, wallThickness: 0.8, alongX: true, frameMat: brushedBrass, accentMat: glowAmber });

  // =========================================================================
  // 3. CENTER-NORTH: SKYLIT GRAND MARBLE ROTUNDA & 2-CHAMBER ARMORED GOLD VAULT
  // =========================================================================
  // Rotunda perimeter marble colonnade piers (x = ±16, z = -32 .. +12) rising to 9.8m Coffered Skylight!
  b.addDetailedWall({ name: 'hv_rot_nw', x0: -16.6, y0: 0, z0: -32.0, x1: -15.8, y1: ROTUNDA_H, z1: -18.5, wallMat: marbleWall, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_rot_sw', x0: -16.6, y0: 0, z0: -1.5, x1: -15.8, y1: ROTUNDA_H, z1: 5.5, wallMat: marbleWall, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_rot_ne', x0: 15.8, y0: 0, z0: -32.0, x1: 16.6, y1: ROTUNDA_H, z1: -26.0, wallMat: marbleWall, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_rot_se', x0: 15.8, y0: 0, z0: -1.5, x1: 16.6, y1: ROTUNDA_H, z1: 5.5, wallMat: marbleWall, trimMat: brushedBrass });
  // Coffered Skylight Clerestory Frame (fully enclosed on all 4 sides so every skylight cross-rib anchors cleanly into marble masonry!)
  b.addDeco('hv_sky_n', -16.6, WING_H, -32.4, 16.6, ROTUNDA_H, -31.6, marbleWall, false);
  b.addDeco('hv_sky_s', -16.6, WING_H, 11.4, 16.6, ROTUNDA_H, 12.2, marbleWall, false);
  b.addDeco('hv_sky_w1', -16.6, WING_H, -18.5, -15.8, ROTUNDA_H, -1.5, marbleWall, false);
  b.addDeco('hv_sky_w2', -16.6, WING_H, 5.5, -15.8, ROTUNDA_H, 11.4, marbleWall, false);
  b.addDeco('hv_sky_e1', 15.8, 6.8, -26.0, 16.6, ROTUNDA_H, -1.5, marbleWall, false);
  b.addDeco('hv_sky_e2', 15.8, 6.8, 5.5, 16.6, ROTUNDA_H, 11.4, marbleWall, false);
  for (const sx of [-9.5, -3.2, 3.2, 9.5]) {
    b.addDeco(`hv_sky_rib_${sx}`, sx - 0.22, ROTUNDA_H - 0.48, -32.0, sx + 0.22, ROTUNDA_H, 12.0, darkSteel, true);
  }
  for (const sz of [-24.0, -14.0, -4.0, 5.0]) {
    b.addDeco(`hv_sky_x_${sz}`, -16.0, ROTUNDA_H - 0.42, sz - 0.22, 16.0, ROTUNDA_H, sz + 0.22, darkSteel, true);
  }

  // 2-Chamber Pass-Through Armored Gold Vault Core (x=-7.5..+7.5, z=-15.5..-2.5, y=0..4.6, open N/S/E/W pass-throughs!)
  b.addDetailedWall({ name: 'hv_v_nw', x0: -7.5, y0: 0, z0: -15.5, x1: -2.2, y1: 4.6, z1: -14.7, wallMat: titaniumVault, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_v_ne', x0: 2.2, y0: 0, z0: -15.5, x1: 7.5, y1: 4.6, z1: -14.7, wallMat: titaniumVault, trimMat: brushedBrass });
  b.addSolid('hv_v_trans_n', -2.2, 3.6, -15.5, 2.2, 4.6, -14.7, titaniumVault, 'thin_metal', false);
  b.addDetailedWall({ name: 'hv_v_sw', x0: -7.5, y0: 0, z0: -3.3, x1: -2.2, y1: 4.6, z1: -2.5, wallMat: titaniumVault, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_v_se', x0: 2.2, y0: 0, z0: -3.3, x1: 7.5, y1: 4.6, z1: -2.5, wallMat: titaniumVault, trimMat: brushedBrass });
  b.addSolid('hv_v_trans_s', -2.2, 3.6, -3.3, 2.2, 4.6, -2.5, titaniumVault, 'thin_metal', false);
  b.addDetailedWall({ name: 'hv_v_wn', x0: -7.5, y0: 0, z0: -14.7, x1: -6.7, y1: 4.6, z1: -11.2, wallMat: titaniumVault, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_v_ws', x0: -7.5, y0: 0, z0: -6.8, x1: -6.7, y1: 4.6, z1: -3.3, wallMat: titaniumVault, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_v_en', x0: 6.7, y0: 0, z0: -14.7, x1: 7.5, y1: 4.6, z1: -11.2, wallMat: titaniumVault, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_v_es', x0: 6.7, y0: 0, z0: -6.8, x1: 7.5, y1: 4.6, z1: -3.3, wallMat: titaniumVault, trimMat: brushedBrass });
  b.addSolid('hv_v_roof', -7.7, 4.6, -15.7, 7.7, 5.05, -2.3, titaniumVault, 'thin_metal', false, true);
  // Iconic Swung-Open Circular Bank Vault Door anchored at South Vault Mouth (x=-2.2, z=-2.5 -> swung open into SW with heavy hinge arms!)
  b.addCylinder({ name: 'hv_vdoor_disc', x: -3.55, y: 2.0, z: -0.95, height: 0.42, diameter: 3.3, rotX: Math.PI * 0.5, rotY: 0.72, mat: titaniumVault, collider: true, castShadow: true, tessellation: 18, includeInNav: true });
  b.addCylinder({ name: 'hv_vdoor_wheel', x: -3.35, y: 2.0, z: -0.75, height: 0.52, diameter: 1.5, rotX: Math.PI * 0.5, rotY: 0.72, mat: brushedBrass, tessellation: 14 });
  b.addCylinder({ name: 'hv_vdoor_knuckle', x: -2.32, y: 0.65, z: -2.38, height: 2.70, diameter: 0.34, mat: brushedBrass, grounded: true, tessellation: 12 });
  b.addDeco('hv_vdoor_arm_lo', -2.72, 1.16, -2.52, -2.18, 1.44, -1.75, darkSteel, false);
  b.addDeco('hv_vdoor_arm_hi', -2.72, 2.56, -2.52, -2.18, 2.84, -1.75, darkSteel, false);
  // Gleaming Stacked Gold Bullion Reserve Pallets inside the Armored Vault!
  b.addSolid('hv_gold_1', -5.4, 0, -13.4, -3.4, 1.24, -11.6, brushedBrass, 'thin_metal');
  b.addSolid('hv_gold_2', 3.4, 0, -13.4, 5.4, 1.24, -11.6, brushedBrass, 'thin_metal');
  b.addSolid('hv_gold_3', -5.4, 0, -6.4, -3.4, 1.24, -4.6, brushedBrass, 'thin_metal');
  b.addSolid('hv_gold_4', 3.4, 0, -6.4, 5.4, 1.24, -4.6, brushedBrass, 'thin_metal');

  // Volumetric skylight god rays streaming down into the Grand Marble Rotunda around the Vault!
  b.addVolumetricShaft(new Vector3(-11.0, ROTUNDA_H - 0.3, -24.0), new Vector3(-7.0, 0.0, -19.5), 1.7, 4.0);
  b.addVolumetricShaft(new Vector3(9.5, ROTUNDA_H - 0.3, -24.0), new Vector3(13.0, 0.0, -19.5), 1.7, 4.0);
  b.addVolumetricShaft(new Vector3(-11.0, ROTUNDA_H - 0.3, 3.0), new Vector3(-7.0, 0.0, 7.5), 1.7, 4.0);
  b.addVolumetricShaft(new Vector3(9.5, ROTUNDA_H - 0.3, 3.0), new Vector3(13.0, 0.0, 7.5), 1.7, 4.0);
  b.addVolumetricShaft(new Vector3(0.0, ROTUNDA_H - 0.3, -27.0), new Vector3(2.5, 0.0, -21.0), 1.6, 3.6);

  // =========================================================================
  // 4. NW QUADRANT: BIOMETRIC DATA CENTER SERVER LABYRINTH (x=-47.8..-16.6)
  // =========================================================================
  b.addSolid('hv_dc_roof', -48.2, WING_H, -40.2, -16.2, WING_H + 0.36, 12.0, ceilingAcoustic, 'concrete', false, true);
  // North Security Concourse ceiling (z=-40..-32, spanning between NW Data Center and NE Executive!)
  b.addSolid('hv_nc_roof', -16.4, WING_H, -40.2, 16.4, WING_H + 0.36, -31.8, ceilingAcoustic, 'concrete', false, true);

  // Server Labyrinth Partitions carving 3 interlocking cyan corridors + 3 breachable drywall cuts!
  b.addDetailedWall({ name: 'hv_dc_w1', x0: -40.0, y0: 0, z0: -32.0, x1: -34.0, y1: WING_H, z1: -14.0, wallMat: titaniumVault, trimMat: darkSteel });
  b.addDetailedWall({ name: 'hv_dc_w2', x0: -40.0, y0: 0, z0: -6.5, x1: -34.0, y1: WING_H, z1: 5.0, wallMat: titaniumVault, trimMat: darkSteel });
  b.addDetailedWall({ name: 'hv_dc_w3', x0: -28.0, y0: 0, z0: -32.0, x1: -22.0, y1: WING_H, z1: -20.0, wallMat: subwayTile, trimMat: darkSteel });
  b.addDetailedWall({ name: 'hv_dc_w4', x0: -28.0, y0: 0, z0: -12.0, x1: -22.0, y1: WING_H, z1: -2.0, wallMat: subwayTile, trimMat: darkSteel });
  b.addDetailedWall({ name: 'hv_dc_w5', x0: -28.0, y0: 0, z0: 2.0, x1: -22.0, y1: WING_H, z1: 5.5, wallMat: titaniumVault, trimMat: darkSteel });
  // Biometric Glass Screening Wall in NW Lobby
  b.addGlassPartition({ id: 'hv_dc_glass_1', position: new Vector3(-31.0, 1.5, -16.5), width: 5.6, height: 3.0, yawRad: 0, frameMat: darkSteel, floorY: 0, ceilingY: WING_H });
  b.addGlassPartition({ id: 'hv_dc_glass_2', position: new Vector3(-16.2, 1.5, -10.0), width: 4.8, height: 3.0, yawRad: Math.PI * 0.5, frameMat: darkSteel, floorY: 0, ceilingY: WING_H });

  b.addOverheadPipeBundle({ name: 'hv_dc_pipes', x0: -47.9, z0: -36.0, x1: 47.9, z1: -36.0, y: 4.85, pipeMat: titaniumVault, bracketMat: darkSteel, count: 3, diameter: 0.16, spacing: 0.26 });
  b.addOverheadHvacDuct({ name: 'hv_dc_hvac', x0: -44.0, z0: -30.0, x1: -44.0, z1: 10.0, y: 4.8, ceilingY: WING_H, width: 0.76, height: 0.38, ductMat: titaniumVault, flangeMat: darkSteel });

  // =========================================================================
  // 5. NE QUADRANT: EXECUTIVE WALNUT & BRASS WING + 2F MEZZANINE + GLASS SKYBRIDGE
  // =========================================================================
  b.addSolid('hv_ex_roof', 16.2, 6.8, -40.2, 48.2, 7.18, 12.0, ceilingAcoustic, 'concrete', false, true);
  // 1F Executive Partition Walls (creating curved walnut hallways around Lounge, Boardroom & Gallery!)
  b.addDetailedWall({ name: 'hv_ex_w1', x0: 23.0, y0: 0, z0: -11.0, x1: 29.0, y1: 6.8, z1: 4.5, wallMat: walnutTimber, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_ex_w2', x0: 35.5, y0: 0, z0: -11.0, x1: 41.0, y1: 6.8, z1: -3.0, wallMat: marbleWall, trimMat: brushedBrass });
  b.addDetailedWall({ name: 'hv_ex_w3', x0: 35.5, y0: 0, z0: 1.0, x1: 41.0, y1: 6.8, z1: 5.5, wallMat: walnutTimber, trimMat: brushedBrass });

  // 2F Executive Mezzanine Deck (y = 3.2m, x=20.0..46.0, z=-32.0..-16.0) + Glass-Railed Skybridge into Rotunda!
  b.addSolid('hv_mezz_deck', 20.0, MEZZ_Y - 0.26, -32.0, 46.0, MEZZ_Y, -16.0, walnutTimber, 'wood_stud');
  b.addSolid('hv_skybridge', 9.5, MEZZ_Y - 0.24, -24.5, 20.0, MEZZ_Y, -18.5, marbleFloor, 'concrete');
  // Slim brushed-brass & marble columns supporting 2F Mezzanine (wide open 1F Executive Gallery underneath!)
  for (const [cx, cz] of [[20.5, -31.5], [33.0, -31.5], [45.5, -31.5], [20.5, -16.5], [33.0, -16.5], [45.5, -16.5], [9.8, -24.2], [9.8, -18.8]] as const) {
    b.addSolid(`hv_mz_col_${cx}_${cz}`, cx - 0.24, 0, cz - 0.24, cx + 0.24, MEZZ_Y - 0.26, cz + 0.24, brushedBrass, 'thin_metal');
  }
  // Waist-high walnut/brass mezzanine & skybridge balustrades (leaving both stair openings clear!)
  b.addSolid('hv_sb_rn', 12.7, MEZZ_Y, -24.5, 20.0, MEZZ_Y + 0.98, -24.28, brushedBrass, 'thin_metal');
  b.addSolid('hv_sb_rs', 9.5, MEZZ_Y, -18.72, 20.0, MEZZ_Y + 0.98, -18.5, brushedBrass, 'thin_metal');
  b.addSolid('hv_mz_rw1', 20.0, MEZZ_Y, -32.0, 20.24, MEZZ_Y + 0.98, -24.5, walnutTimber, 'wood_stud');
  b.addSolid('hv_mz_rw2', 20.0, MEZZ_Y, -18.5, 20.24, MEZZ_Y + 0.98, -16.0, walnutTimber, 'wood_stud');
  b.addSolid('hv_mz_rs1', 20.0, MEZZ_Y, -16.24, 30.0, MEZZ_Y + 0.98, -16.0, walnutTimber, 'wood_stud');
  b.addSolid('hv_mz_rs2', 33.2, MEZZ_Y, -16.24, 46.0, MEZZ_Y + 0.98, -16.0, walnutTimber, 'wood_stud');
  b.addSolid('hv_mz_rn', 20.0, MEZZ_Y, -32.0, 46.0, MEZZ_Y + 0.98, -31.76, walnutTimber, 'wood_stud');
  // Panoramic shatterable glass balcony screen on 2F Skybridge overlooking the Armored Vault!
  b.addGlassPartition({ id: 'hv_sb_glass', position: new Vector3(9.6, MEZZ_Y + 1.4, -21.5), width: 5.4, height: 2.6, yawRad: Math.PI * 0.5, frameMat: brushedBrass, floorY: MEZZ_Y });

  // 2 Grand Marble & Brass Staircases climbing smoothly to the 2F Executive Mezzanine & Skybridge (27-deg slope!)
  b.addStaircase({ name: 'hv_st_rotunda', x0: 9.5, z0: -30.8, x1: 12.7, z1: -24.5, yLow: 0, yHigh: MEZZ_Y, riseAxis: '+z', treadMat: marbleFloor, railMat: brushedBrass, railSides: 'both', surface: 'concrete' });
  b.addStaircase({ name: 'hv_st_exec', x0: 30.0, z0: -16.0, x1: 33.2, z1: -9.8, yLow: 0, yHigh: MEZZ_Y, riseAxis: '-z', treadMat: walnutTimber, railMat: brushedBrass, railSides: 'both', surface: 'wood_stud' });

  // =========================================================================
  // 6. 6 FRAMED BREACHABLE DRYWALL/TIMBER PARTITIONS & 12 VOXEL COVERS
  // =========================================================================
  // 3 in NW Data Center, 2 in NE Executive Wing, 1 linking North Concourse to Rotunda!
  b.addSoftWall({ id: 'hv_soft_dc1', position: new Vector3(-37.0, 0, -10.2), width: 3.6, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('hv_soft_dc1_hd', -37.25, 3.0, -14.0, -36.75, WING_H, -6.5, darkSteel, 'thin_metal', false);
  b.addSoftWall({ id: 'hv_soft_dc2', position: new Vector3(-25.0, 0, -16.0), width: 3.8, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('hv_soft_dc2_hd', -25.25, 3.0, -20.0, -24.75, WING_H, -12.0, darkSteel, 'thin_metal', false);
  b.addSoftWall({ id: 'hv_soft_dc3', position: new Vector3(-25.0, 0, 0.0), width: 3.8, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('hv_soft_dc3_hd', -25.25, 3.0, -2.0, -24.75, WING_H, 2.0, darkSteel, 'thin_metal', false);
  b.addSoftWall({ id: 'hv_soft_ex1', position: new Vector3(38.2, 0, -1.0), width: 3.8, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('hv_soft_ex1_hd', 38.0, 3.0, -3.0, 38.5, 6.8, 1.0, brushedBrass, 'thin_metal', false);
  b.addSoftWall({ id: 'hv_soft_ex2', position: new Vector3(26.0, 0, 8.0), width: 3.6, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('hv_soft_ex2_hd', 25.75, 3.0, 4.5, 26.25, 6.8, 11.4, brushedBrass, 'thin_metal', false);
  b.addSoftWall({ id: 'hv_soft_n_rot', position: new Vector3(-11.0, 0, -32.0), width: 3.8, height: 3.0, yawRad: 0 });
  b.addSolid('hv_soft_n_rot_p1', -15.8, 0, -32.3, -12.9, WING_H, -31.7, marbleWall, 'concrete');
  b.addSolid('hv_soft_n_rot_p2', -9.1, 0, -32.3, -6.5, WING_H, -31.7, marbleWall, 'concrete');
  b.addSolid('hv_soft_n_rot_hd', -12.9, 3.0, -32.3, -9.1, WING_H, -31.7, darkSteel, 'thin_metal', false);

  // 12 All-Material Destructible Voxel Covers (Marble, Titanium, Walnut, Concrete)
  b.addDestructibleConcrete({ id: 'hv_vox_sub1', x0: -28.0, y0: 0, z0: 14.8, x1: -25.2, y1: 1.38, z1: 15.4, material: marbleWall });
  b.addDestructibleConcrete({ id: 'hv_vox_sub2', x0: 18.0, y0: 0, z0: 14.8, x1: 20.8, y1: 1.38, z1: 15.4, material: marbleWall });
  b.addDestructibleConcrete({ id: 'hv_vox_sub3', x0: -22.0, y0: 0, z0: 36.2, x1: -19.2, y1: 1.38, z1: 36.8, material: subwayTile });
  b.addDestructibleConcrete({ id: 'hv_vox_sub4', x0: 20.0, y0: 0, z0: 36.2, x1: 22.8, y1: 1.38, z1: 36.8, material: subwayTile });
  b.addDestructibleMaterial({ id: 'hv_vox_trk1', x0: -1.2, y0: TRACK_Y, z0: 25.2, x1: 1.6, y1: TRACK_Y + 1.42, z1: 25.8, materialKind: 'metal', material: darkSteel });
  b.addDestructibleMaterial({ id: 'hv_vox_dc1', x0: -44.2, y0: 0, z0: -22.0, x1: -41.6, y1: 1.44, z1: -21.4, materialKind: 'metal', material: titaniumVault });
  b.addDestructibleMaterial({ id: 'hv_vox_dc2', x0: -32.2, y0: 0, z0: -2.0, x1: -29.6, y1: 1.44, z1: -1.4, materialKind: 'metal', material: titaniumVault });
  b.addDestructibleConcrete({ id: 'hv_vox_rot1', x0: -12.0, y0: 0, z0: -14.0, x1: -11.4, y1: 1.38, z1: -11.2, material: marbleWall });
  b.addDestructibleConcrete({ id: 'hv_vox_rot2', x0: 11.4, y0: 0, z0: -8.0, x1: 12.0, y1: 1.38, z1: -5.2, material: marbleWall });
  b.addDestructibleMaterial({ id: 'hv_vox_ex1', x0: 30.8, y0: 0, z0: -24.5, x1: 33.6, y1: 1.44, z1: -23.9, materialKind: 'wood', material: walnutTimber });
  b.addDestructibleMaterial({ id: 'hv_vox_ex2', x0: 42.6, y0: 0, z0: 2.5, x1: 45.2, y1: 1.44, z1: 3.1, materialKind: 'wood', material: walnutTimber });
  b.addDestructibleMaterial({ id: 'hv_vox_mz1', x0: 36.0, y0: MEZZ_Y, z0: -24.5, x1: 38.6, y1: MEZZ_Y + 1.40, z1: -23.9, materialKind: 'wood', material: walnutTimber });

  // =========================================================================
  // 7. SKETCHFAB PROPS, SERVER RACKS, LOUNGE SOFAS & 12 DYNAMIC HAVOK CLUTTER PROPS
  // =========================================================================
  // Data Center Server Aisles (NW Quadrant)
  b.addSketchfabServerRack('hv_srv_1', -45.5, 0, -30.0, Math.PI * 0.5);
  b.addSketchfabServerRack('hv_srv_2', -45.5, 0, -26.0, Math.PI * 0.5);
  b.addSketchfabServerRack('hv_srv_3', -45.5, 0, -14.0, Math.PI * 0.5);
  b.addSketchfabServerRack('hv_srv_4', -45.5, 0, -10.0, Math.PI * 0.5);
  b.addSketchfabServerRack('hv_srv_5', -32.2, 0, -28.0, -Math.PI * 0.5);
  b.addSketchfabServerRack('hv_srv_6', -32.2, 0, -24.0, -Math.PI * 0.5);
  b.addSketchfabSecurityTerminal('hv_term_dc1', -20.0, 0, -26.0, -Math.PI * 0.5);
  b.addSketchfabSecurityTerminal('hv_term_rot', 0.0, 0, 9.2, Math.PI);
  b.addSketchfabSecurityTerminal('hv_term_sub', -10.5, 0, 14.0, 0);

  // Executive Wing Plush Lounges & Planters (NE Quadrant + 2F Mezzanine)
  b.addTacticalSofa('hv_sofa_1', 21.5, 0, -25.0, Math.PI * 0.5);
  b.addTacticalSofa('hv_sofa_2', 44.5, 0, -25.0, -Math.PI * 0.5);
  b.addTacticalSofa('hv_sofa_mz', 41.5, MEZZ_Y, -28.5, 0);
  b.addOrganicHedgeRow('hv_bush_1', -14.3, 0, 8.4, -12.7, 1.05, 10.0, walnutTimber, false);
  b.addOrganicHedgeRow('hv_bush_2', 12.7, 0, 8.4, 14.3, 1.05, 10.0, walnutTimber, false);
  b.addOrganicHedgeRow('hv_bush_3', -14.3, 0, -29.3, -12.7, 1.05, -27.7, walnutTimber, false);
  b.addOrganicHedgeRow('hv_bush_4', 19.2, 0, 8.0, 20.8, 1.05, 9.6, walnutTimber, false);

  // Metro Concourse Security Barriers & Supplies
  b.addEditedJerseyBarrier('hv_jb_sub_w', new Vector3(-42.5, 0, 15.0), 0.12);
  b.addEditedJerseyBarrier('hv_jb_sub_e', new Vector3(42.5, 0, 15.0), -0.12);
  b.addSketchfabPalletCrates('hv_cr_sub', -36.0, 0, 36.8, 0.15);
  b.addSketchfabPalletCrates('hv_cr_n', 4.5, 0, -37.2, -0.2);
  b.addSketchfabOilDrum('hv_dr_trk', -38.0, TRACK_Y, 29.6, 0.3);
  b.addSketchfabOilDrum('hv_dr_trk2', 35.2, TRACK_Y, 24.0, -0.4);

  // 12 Dynamic Havok Clutter Props
  b.addClutter('hv_ext_1', 'extinguisher', new Vector3(-14.6, 0, 13.4), 0.2);
  b.addClutter('hv_ext_2', 'extinguisher', new Vector3(14.6, 0, 13.4), -0.2);
  b.addClutter('hv_ext_3', 'extinguisher', new Vector3(-46.6, 0, 4.0), 0.3);
  b.addClutter('hv_ext_4', 'extinguisher', new Vector3(46.6, 0, -6.0), -0.3);
  b.addTacticalDeskOrTable('hv_desk_dc', -20.6, 0, -4.5, -18.8, 0.78, -3.5, titaniumVault, darkSteel);
  b.addClutter('hv_mon_dc', 'monitor', new Vector3(-19.7, 0.78, -4.0), Math.PI);
  b.addClutter('hv_chair_dc', 'office_chair', new Vector3(-19.7, 0, -2.6), Math.PI);
  b.addTacticalDeskOrTable('hv_desk_mz', 25.0, MEZZ_Y, -28.0, 27.0, MEZZ_Y + 0.78, -26.8, walnutTimber, brushedBrass);
  b.addClutter('hv_mon_mz', 'monitor', new Vector3(26.0, MEZZ_Y + 0.78, -27.4), Math.PI);
  b.addClutter('hv_chair_mz', 'office_chair', new Vector3(26.0, MEZZ_Y, -26.0), Math.PI);
  b.addClutter('hv_crate_1', 'crate', new Vector3(-3.0, 0, 35.5), 0.2);
  b.addClutter('hv_crate_2', 'crate', new Vector3(28.0, 0, 15.8), -0.25);

  // =========================================================================
  // 8. 6 ARCHITECTURAL SIGNS & 24 POOLED CLUSTERED LIGHTS
  // =========================================================================
  b.addWallSign({ name: 'hv_sg_vault', x: 0.0, y: 4.15, z: -2.44, yawRad: 0, title: 'ARMORED GOLD VAULT', subtitle: 'HELIOS RESERVE · PASS-THROUGH', width: 4.4, height: 0.86, accentHex: '#eab308' });
  b.addWallSign({ name: 'hv_sg_metro_n', x: 0.0, y: 4.4, z: 12.26, yawRad: 0, title: 'METRO LINE A', subtitle: 'TRACKS B1 · WEST / EAST EXPRESS', width: 4.4, height: 0.86, accentHex: '#38bdf8' });
  b.addWallSign({ name: 'hv_sg_metro_s', x: 0.0, y: 4.4, z: 39.54, yawRad: Math.PI, title: 'HELIOS TRANSIT', subtitle: 'SOUTH PLATFORM CONCOURSE', width: 4.4, height: 0.86, accentHex: '#f59e0b' });
  b.addWallSign({ name: 'hv_sg_dc', x: -34.75, y: 4.75, z: 12.26, yawRad: 0, title: 'DATA CENTER', subtitle: 'BIOMETRIC SERVER LABYRINTH', width: 3.8, height: 0.78, accentHex: '#06b6d4' });
  b.addWallSign({ name: 'hv_sg_exec', x: 34.75, y: 4.75, z: 12.26, yawRad: 0, title: 'EXECUTIVE WING', subtitle: '2F MEZZANINE · SKYBRIDGE', width: 3.8, height: 0.78, accentHex: '#eab308' });
  b.addWallSign({ name: 'hv_sg_nc', x: 0.0, y: 4.2, z: -39.54, yawRad: 0, title: 'NORTH CONCOURSE', subtitle: 'DATA CENTER <-> EXECUTIVE', width: 4.2, height: 0.82, accentHex: '#94a3b8' });

  // 24 Pooled Clustered Lights (Metro cyan/white station lights, Data Center cool cyan, Executive warm amber, Rotunda skylight!)
  addCeilingStrip('hv_l_sub_nw', -32.0, METRO_H, 16.5, true, [0.80, 0.94, 1.0], 3.2, 26.0, true);
  addCeilingStrip('hv_l_sub_nc', 0.0, METRO_H, 16.5, true, [0.92, 0.96, 1.0], 3.2, 26.0, false);
  addCeilingStrip('hv_l_sub_ne', 32.0, METRO_H, 16.5, true, [1.0, 0.88, 0.66], 3.2, 26.0, false);
  addCeilingStrip('hv_l_sub_sw', -32.0, METRO_H, 35.5, true, [0.82, 0.94, 1.0], 3.1, 26.0, false);
  addCeilingStrip('hv_l_sub_sc', 0.0, METRO_H, 35.5, true, [0.92, 0.96, 1.0], 3.1, 26.0, true);
  addCeilingStrip('hv_l_sub_se', 32.0, METRO_H, 35.5, true, [1.0, 0.88, 0.66], 3.1, 26.0, false);
  addCeilingStrip('hv_l_trk_w', -24.0, METRO_H, 26.5, true, [0.76, 0.92, 1.0], 3.3, 26.0, false);
  addCeilingStrip('hv_l_trk_e', 18.0, METRO_H, 26.5, true, [1.0, 0.86, 0.60], 3.3, 26.0, false);

  // NW Data Center cool cyan fluorescent server bays
  addCeilingStrip('hv_l_dc_nw', -43.5, WING_H, -24.0, false, [0.64, 0.92, 1.0], 3.0, 24.0, true);
  addCeilingStrip('hv_l_dc_sw', -43.5, WING_H, 2.0, false, [0.64, 0.92, 1.0], 3.0, 24.0, false);
  addCeilingStrip('hv_l_dc_m1', -31.0, WING_H, -24.0, false, [0.68, 0.94, 1.0], 2.9, 22.0, false);
  addCeilingStrip('hv_l_dc_m2', -31.0, WING_H, 2.0, false, [0.68, 0.94, 1.0], 2.9, 22.0, false);
  addCeilingStrip('hv_l_dc_in', -19.0, WING_H, -10.0, false, [0.76, 0.94, 1.0], 2.8, 22.0, false);

  // NE Executive Wing warm amber walnut & brass lighting (1F + 2F Mezzanine)
  addCeilingStrip('hv_l_ex_n1', 33.0, MEZZ_Y - 0.28, -24.0, true, [1.0, 0.84, 0.56], 2.8, 22.0, false);
  addCeilingStrip('hv_l_ex_mz', 33.0, 6.78, -24.0, true, [1.0, 0.86, 0.60], 3.1, 24.0, true);
  addCeilingStrip('hv_l_ex_s1', 21.0, 6.78, 2.0, false, [1.0, 0.86, 0.62], 3.0, 24.0, false);
  addCeilingStrip('hv_l_ex_s2', 33.0, 6.78, -2.0, false, [1.0, 0.84, 0.58], 3.0, 24.0, false);
  addCeilingStrip('hv_l_ex_e', 44.5, 6.78, 0.0, false, [1.0, 0.84, 0.58], 3.0, 24.0, false);
  addCeilingStrip('hv_l_nc', 0.0, WING_H, -35.8, true, [0.90, 0.95, 1.0], 2.9, 24.0, false);

  // Grand Marble Rotunda Clerestory + Vault Interior Gold Glow
  b.addRoomLight({ id: 'hv_l_vault_in', position: new Vector3(0.0, 4.1, -9.0), color: [1.0, 0.84, 0.44], intensity: 3.4, range: 18.0, shootableFixture: false });
  b.addRoomLight({ id: 'hv_l_rot_nw', position: new Vector3(-9.5, 8.2, -22.0), color: [0.92, 0.96, 1.0], intensity: 3.5, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'hv_l_rot_ne', position: new Vector3(9.5, 8.2, -22.0), color: [1.0, 0.94, 0.82], intensity: 3.5, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'hv_l_rot_sw', position: new Vector3(-9.5, 8.2, 4.0), color: [0.92, 0.96, 1.0], intensity: 3.4, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'hv_l_rot_se', position: new Vector3(9.5, 8.2, 4.0), color: [1.0, 0.94, 0.82], intensity: 3.4, range: 28.0, shootableFixture: false });

  // =========================================================================
  // 9. 6 FLUSH CCTVS, 14 ACOUSTIC ROOMS, 24 SPAWNS & 44 PATROL WAYPOINTS
  // =========================================================================
  addWallCctv('hv_cam_sub_w', 'CAM 01 METRO WEST', -47.8, 4.8, 26.5, 'x', 1, new Vector3(-20.0, 0.2, 26.5));
  addWallCctv('hv_cam_sub_e', 'CAM 02 METRO EAST', 47.8, 4.8, 26.5, 'x', -1, new Vector3(20.0, 0.2, 26.5));
  addWallCctv('hv_cam_rot', 'CAM 03 MARBLE ROTUNDA', -15.8, 5.8, 4.0, 'x', 1, new Vector3(0.0, 1.6, -6.0));
  addWallCctv('hv_cam_dc', 'CAM 04 DATA CENTER', -47.8, 4.2, -36.0, 'x', 1, new Vector3(-32.0, 1.4, -22.0));
  addWallCctv('hv_cam_exec', 'CAM 05 EXECUTIVE 2F', 47.8, 5.6, -24.0, 'x', -1, new Vector3(26.0, 3.6, -22.0));
  addWallCctv('hv_cam_nc', 'CAM 06 NORTH CONCOURSE', 14.0, 4.4, -39.6, 'z', 1, new Vector3(-6.0, 1.4, -35.5));

  const rooms: Array<[string, string, 'B1' | '1F' | '2F', number, number, number, number, number, number]> = [
    ['hv_mezz_2f', 'EXECUTIVE MEZZANINE', '2F', 20.0, 2.9, -32.0, 46.0, 7.0, -16.0],
    ['hv_skybridge_2f', 'ROTUNDA SKYBRIDGE', '2F', 9.5, 2.9, -24.5, 20.0, 7.0, -18.5],
    ['hv_vault_core', 'ARMORED GOLD VAULT', '1F', -7.5, 0, -15.5, 7.5, 5.0, -2.5],
    ['hv_rotunda', 'GRAND MARBLE ROTUNDA', '1F', -16.0, 0, -32.0, 16.0, ROTUNDA_H, 12.0],
    ['hv_n_conc', 'NORTH CONCOURSE', '1F', -47.8, 0, -39.6, 47.8, WING_H, -32.0],
    ['hv_dc_west', 'SERVER AISLE WEST', '1F', -47.8, 0, -32.0, -34.0, WING_H, 12.0],
    ['hv_dc_east', 'BIOMETRIC LAB', '1F', -34.0, 0, -32.0, -16.0, WING_H, 12.0],
    ['hv_ex_north', 'EXECUTIVE GALLERY', '1F', 16.0, 0, -32.0, 47.8, 3.0, -11.0],
    ['hv_ex_south', 'EXECUTIVE LOUNGE', '1F', 16.0, 0, -11.0, 47.8, 6.8, 12.0],
    ['hv_metro_np', 'METRO NORTH PLATFORM', '1F', -47.8, 0, 12.0, 47.8, METRO_H, 21.5],
    ['hv_metro_trk', 'METRO SUBWAY TRACKS', 'B1', -47.8, TRACK_Y - 0.2, 21.5, 47.8, METRO_H, 31.5],
    ['hv_metro_sp', 'METRO SOUTH PLATFORM', '1F', -47.8, 0, 31.5, 47.8, METRO_H, 39.6],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: floor === '2F' ? 'wood' : 'concrete' });
  }

  const portals: Array<[string, string, string, [number, number, number]]> = [
    ['p_np_trk', 'hv_metro_np', 'hv_metro_trk', [-10.5, 0.5, 21.5]],
    ['p_trk_sp', 'hv_metro_trk', 'hv_metro_sp', [-10.5, 0.5, 31.5]],
    ['p_np_dc', 'hv_metro_np', 'hv_dc_west', [-34.75, 1.5, 11.8]],
    ['p_np_rot1', 'hv_metro_np', 'hv_rotunda', [-7.75, 1.5, 11.8]],
    ['p_np_rot2', 'hv_metro_np', 'hv_rotunda', [7.75, 1.5, 11.8]],
    ['p_np_ex', 'hv_metro_np', 'hv_ex_south', [34.75, 1.5, 11.8]],
    ['p_rot_v', 'hv_rotunda', 'hv_vault_core', [0.0, 1.5, -2.5]],
    ['p_rot_dc', 'hv_rotunda', 'hv_dc_east', [-16.0, 1.5, -10.0]],
    ['p_rot_ex', 'hv_rotunda', 'hv_ex_south', [16.0, 1.5, -10.0]],
    ['p_rot_nc', 'hv_rotunda', 'hv_n_conc', [0.0, 1.5, -32.0]],
    ['p_dc_we', 'hv_dc_west', 'hv_dc_east', [-34.0, 1.5, -10.0]],
    ['p_dc_nc', 'hv_dc_west', 'hv_n_conc', [-43.0, 1.5, -32.0]],
    ['p_ex_nc', 'hv_ex_north', 'hv_n_conc', [33.0, 1.5, -32.0]],
    ['p_ex_ns', 'hv_ex_north', 'hv_ex_south', [32.0, 1.5, -11.0]],
    ['p_rot_sb', 'hv_rotunda', 'hv_skybridge_2f', [12.0, 3.2, -21.5]],
    ['p_sb_mz', 'hv_skybridge_2f', 'hv_mezz_2f', [20.0, 3.2, -21.5]],
  ];
  for (const [id, roomA, roomB, pos] of portals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  // 24 Geometry-verified spawn points across Metro Platforms, Subway Tracks, Data Center, Rotunda & Executive!
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'hv_sp_a01', label: 'METRO SW BRIDGE', team: 'attacker', position: new Vector3(-44.5, 0.02, 26.5), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_a02', label: 'METRO SOUTH WEST', team: 'attacker', position: new Vector3(-30.0, 0.02, 36.2), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_a03', label: 'METRO SOUTH CENTER', team: 'attacker', position: new Vector3(-10.5, 0.02, 36.2), yawRad: 0 },
    { id: 'hv_sp_a04', label: 'METRO NORTH WEST', team: 'attacker', position: new Vector3(-34.8, 0.02, 16.0), yawRad: 0 },
    { id: 'hv_sp_a05', label: 'SUBWAY CAR WEST', team: 'attacker', position: new Vector3(-27.5, TRACK_Y + 0.18, 23.9), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_a06', label: 'SUBWAY TRACK MID', team: 'attacker', position: new Vector3(-25.0, TRACK_Y + 0.02, 28.8), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_a07', label: 'DATA CENTER SW', team: 'attacker', position: new Vector3(-43.5, 0.02, 4.5), yawRad: 0 },
    { id: 'hv_sp_a08', label: 'DATA CENTER NW', team: 'attacker', position: new Vector3(-43.5, 0.02, -35.8), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_a09', label: 'SERVER AISLE MID', team: 'attacker', position: new Vector3(-31.0, 0.02, -10.5), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_a10', label: 'BIOMETRIC HALL', team: 'attacker', position: new Vector3(-19.2, 0.02, -18.0), yawRad: Math.PI },
    { id: 'hv_sp_a11', label: 'NORTH CONCOURSE W', team: 'attacker', position: new Vector3(-24.0, 0.02, -35.8), yawRad: -Math.PI * 0.5 },
    { id: 'hv_sp_a12', label: 'ROTUNDA SOUTH WEST', team: 'attacker', position: new Vector3(-10.0, 0.02, 5.2), yawRad: 0 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'hv_sp_d01', label: 'METRO SE BRIDGE', team: 'defender', position: new Vector3(44.5, 0.02, 26.5), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_d02', label: 'METRO SOUTH EAST', team: 'defender', position: new Vector3(30.0, 0.02, 36.2), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_d03', label: 'METRO NORTH EAST', team: 'defender', position: new Vector3(34.8, 0.02, 16.0), yawRad: 0 },
    { id: 'hv_sp_d04', label: 'SUBWAY CAR EAST', team: 'defender', position: new Vector3(13.0, TRACK_Y + 0.18, 28.9), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_d05', label: 'SUBWAY TRACK EAST', team: 'defender', position: new Vector3(14.0, TRACK_Y + 0.02, 23.8), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_d06', label: 'GOLD VAULT CORE', team: 'defender', position: new Vector3(0.0, 0.02, -9.0), yawRad: Math.PI },
    { id: 'hv_sp_d07', label: 'NORTH CONCOURSE E', team: 'defender', position: new Vector3(24.0, 0.02, -35.8), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_d08', label: 'EXECUTIVE GALLERY N', team: 'defender', position: new Vector3(38.0, 0.02, -26.0), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_d09', label: 'EXECUTIVE EAST HALL', team: 'defender', position: new Vector3(44.5, 0.02, -12.0), yawRad: Math.PI },
    { id: 'hv_sp_d10', label: 'EXECUTIVE LOUNGE S', team: 'defender', position: new Vector3(32.5, 0.02, 6.5), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_d11', label: '2F MEZZANINE DECK', team: 'defender', position: new Vector3(33.0, MEZZ_Y + 0.02, -20.0), yawRad: Math.PI * 0.5 },
    { id: 'hv_sp_d12', label: '2F ROTUNDA SKYBRIDGE', team: 'defender', position: new Vector3(14.5, MEZZ_Y + 0.02, -21.5), yawRad: Math.PI * 0.5 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-44.5, 0.14, 26.5), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(44.5, 0.14, 26.5), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(0.0, 0.14, -35.8), yawRad: Math.PI },
  );

  b.addSitePair(
    {
      id: 'hv_circuit_core',
      label: 'Armored Gold Vault & Metro Tracks',
      floorLabel: 'B1 / 1F / 2F',
      siteA: { callout: '1F ARMORED GOLD VAULT', floor: '1F', center: new Vector3(0.0, 0, -9.0), radiusM: 3.6 },
      siteB: { callout: 'B1 METRO SUBWAY TRACKS', floor: 'B1', center: new Vector3(0.0, TRACK_Y, 26.2), radiusM: 3.6 },
      defenderSpawns,
    },
    false,
  );

  // 44 Continuous Multi-Level Patrol Waypoints (Metro Platforms + Subway Cars + Data Center + Rotunda + Vault + 2F Mezzanine!)
  const waypoints: Array<[string, 'B1' | '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_hv_sp1', '1F', 'roam', -44.5, 0, 35.8],
    ['wp_hv_sp2', '1F', 'roam', -28.0, 0, 35.8],
    ['wp_hv_sp3', '1F', 'roam', -10.5, 0, 35.8],
    ['wp_hv_sp4', '1F', 'roam', 8.0, 0, 35.8],
    ['wp_hv_sp5', '1F', 'roam', 28.0, 0, 35.8],
    ['wp_hv_sp6', '1F', 'roam', 44.5, 0, 35.8],
    ['wp_hv_np1', '1F', 'roam', -44.5, 0, 16.0],
    ['wp_hv_np2', '1F', 'roam', -34.8, 0, 16.0],
    ['wp_hv_np3', '1F', 'roam', -10.5, 0, 16.0],
    ['wp_hv_np4', '1F', 'roam', 7.8, 0, 16.0],
    ['wp_hv_np5', '1F', 'roam', 34.8, 0, 16.0],
    ['wp_hv_np6', '1F', 'roam', 44.5, 0, 16.0],
    ['wp_hv_br_w', '1F', 'approach', -44.5, 0, 26.5],
    ['wp_hv_br_c', '1F', 'approach', -10.5, 0, 26.5],
    ['wp_hv_br_e', '1F', 'approach', 44.5, 0, 26.5],
    ['wp_hv_trk1', 'B1', 'roam', -27.5, TRACK_Y, 28.2],
    ['wp_hv_trk2', 'B1', 'roam', -27.5, TRACK_Y + 0.16, 23.9],
    ['wp_hv_trk3', 'B1', 'roam', 0.0, TRACK_Y, 24.0],
    ['wp_hv_trk4', 'B1', 'roam', 13.0, TRACK_Y + 0.16, 28.9],
    ['wp_hv_trk5', 'B1', 'roam', 24.0, TRACK_Y, 28.8],
    ['wp_hv_dc1', '1F', 'roam', -43.5, 0, 4.5],
    ['wp_hv_dc2', '1F', 'roam', -43.5, 0, -14.0],
    ['wp_hv_dc3', '1F', 'roam', -43.5, 0, -35.8],
    ['wp_hv_dc4', '1F', 'approach', -31.0, 0, -24.0],
    ['wp_hv_dc5', '1F', 'approach', -31.0, 0, -10.0],
    ['wp_hv_dc6', '1F', 'approach', -31.0, 0, 6.0],
    ['wp_hv_dc7', '1F', 'approach', -19.0, 0, -24.0],
    ['wp_hv_dc8', '1F', 'approach', -19.0, 0, 6.0],
    ['wp_hv_nc1', '1F', 'roam', -22.0, 0, -35.8],
    ['wp_hv_nc2', '1F', 'roam', 0.0, 0, -35.8],
    ['wp_hv_nc3', '1F', 'roam', 22.0, 0, -35.8],
    ['wp_hv_nc4', '1F', 'roam', 44.5, 0, -35.8],
    ['wp_hv_rot1', '1F', 'anchor', -10.5, 0, -19.0],
    ['wp_hv_rot2', '1F', 'anchor', -10.5, 0, 4.5],
    ['wp_hv_rot3', '1F', 'anchor', 10.5, 0, 4.5],
    ['wp_hv_rot4', '1F', 'anchor', 0.0, 0, -21.0],
    ['wp_hv_vault', '1F', 'anchor', 0.0, 0, -9.0],
    ['wp_hv_ex1', '1F', 'roam', 19.5, 0, -10.0],
    ['wp_hv_ex2', '1F', 'roam', 32.2, 0, -18.0],
    ['wp_hv_ex3', '1F', 'roam', 32.2, 0, 6.5],
    ['wp_hv_ex4', '1F', 'roam', 44.5, 0, -16.0],
    ['wp_hv_ex5', '1F', 'roam', 44.5, 0, 6.5],
    ['wp_hv_mz1', '2F', 'anchor', 33.0, MEZZ_Y, -21.0],
    ['wp_hv_sb1', '2F', 'anchor', 14.5, MEZZ_Y, -21.5],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(-28.0, 1.5, 26.5),
    initialSitePairIndex,
  });
}
