import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';

import type { TacticalAssetRegistry } from '../engine/assetLoader';
import { CqbMapBuilder } from './mapBuilderKit';
import type { SpawnPointSpec, TacticalMapWorld } from './mapTypes';

/**
 * MIRAGE TUNNELS — 96m x 80m Golden-Hour Old-Town Kasbah Bazaar & 2F Rooftop Circuit,
 * Sun-Drenched Grand Cloister Fountain Courtyard & 100% Roofed Subterranean Aqueduct Cisterns
 *
 * Macro Topology (100% distinct from Killbox Factory, Cargo Refinery, and Helios Metro):
 *  - West Half: Organic staggered sandstone & terracotta Kasbah Bazaar Alleys shaded by timber
 *    pergola beams & crimson/teal market awnings, topped by a connected 2F Sandstone Rooftop
 *    Circuit (y = 3.2m) and dual Archway Overpass Bridges overlooking the Cloister!
 *  - Center Hub: Open-sky Grand Cloister Courtyard anchored by the Neoclassical Marble Fountain,
 *    ringed by a 4-sided vaulted colonnade arcade and golden-hour volumetric sunbeams.
 *  - East Half: 100% roofed subterranean Roman/Moorish Aqueduct Cistern Basilica recessed to
 *    y = -1.4m with wet reflective water-channel floors, 12 vaulted terracotta piers, hanging
 *    brass lanterns, elevated 0m overlook galleries, and 4 gentle stone stepped-hall ramps!
 */
export function buildSandstormSoukMap(
  scene: Scene,
  assetRegistry: TacticalAssetRegistry | undefined,
  initialSitePairIndex = 0,
): TacticalMapWorld {
  const b = new CqbMapBuilder(scene, 'sandstorm_souk', assetRegistry);

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0014;
  scene.fogColor = new Color3(0.76, 0.59, 0.40);

  // Warm late-afternoon Saharan golden-hour desert sky
  b.addSkyBackdrop('#5e6b8a', '#c9935f', '#f0c98e');
  b.configureVolumetricShafts(new Color3(1.0, 0.88, 0.66), 0.15);

  // =========================================================================
  // 1. MULTI-CHANNEL FORGED KASBAH SANDSTONE, TERRACOTTA & CISTERN PBR PALETTE
  // =========================================================================
  const floorSandstone = b.forgeMaterial('ss_fl_sand', 'kasbah_sandstone', {
    baseHex: '#cfb082',
    accentHex: '#8d6c45',
    seed: 401,
    normalStrength: 2.1,
    roughnessScale: 0.96,
    uvScale: 0.78,
    worldSurface: { macroBreakup: 0.76, creviceGrime: 0.34, wetPuddles: 0.0, topDust: 0.14 },
  });
  const floorCisternWet = b.forgeMaterial('ss_fl_cistern', 'wet_concrete_floor', {
    baseHex: '#5e6b6b',
    accentHex: '#28363a',
    seed: 407,
    normalStrength: 2.2,
    roughnessScale: 0.84,
    uvScale: 0.62,
    worldSurface: { macroBreakup: 0.64, creviceGrime: 0.42, wetPuddles: 0.72, topDust: 0.04 },
  });
  const wallSandstone = b.forgeMaterial('ss_wl_sand', 'kasbah_sandstone', {
    baseHex: '#d8b786',
    accentHex: '#947148',
    seed: 413,
    normalStrength: 2.5,
    uvScale: 0.88,
    castShadow: true,
    worldSurface: { macroBreakup: 0.78, creviceGrime: 0.62, wetPuddles: 0.0, topDust: 0.30 },
  });
  const wallTerracotta = b.forgeMaterial('ss_wl_terra', 'terracotta_brick', {
    baseHex: '#ab5c3e',
    accentHex: '#63311e',
    seed: 419,
    normalStrength: 2.8,
    uvScale: 0.96,
    castShadow: true,
    worldSurface: { macroBreakup: 0.68, creviceGrime: 0.68, wetPuddles: 0.0, topDust: 0.26 },
  });
  const wallCisternStone = b.forgeMaterial('ss_wl_cistern', 'formwork_concrete', {
    baseHex: '#7d776c',
    accentHex: '#47433b',
    seed: 425,
    normalStrength: 2.6,
    uvScale: 0.84,
    castShadow: true,
    worldSurface: { macroBreakup: 0.70, creviceGrime: 0.74, wetPuddles: 0.0, topDust: 0.18 },
  });
  const timberCedar = b.forgeMaterial('ss_timber', 'wood_timber_slat', {
    baseHex: '#6e4b2e',
    accentHex: '#3c2614',
    seed: 431,
    normalStrength: 2.4,
    uvScale: 1.0,
    castShadow: true,
    worldSurface: { macroBreakup: 0.50, creviceGrime: 0.44, wetPuddles: 0.0, topDust: 0.20 },
  });
  const ironDark = b.forgeMaterial('ss_iron', 'brushed_metal_trim', {
    baseHex: '#2f2c29',
    accentHex: '#181614',
    seed: 437,
    normalStrength: 2.2,
    metallicBase: 0.72,
    uvScale: 1.0,
    castShadow: true,
    worldSurface: { macroBreakup: 0.42, creviceGrime: 0.44, wetPuddles: 0.0, topDust: 0.16 },
  });
  const brassLantern = b.forgeMaterial('ss_brass', 'brushed_metal_trim', {
    baseHex: '#cf9f42',
    accentHex: '#7c5a1a',
    seed: 443,
    normalStrength: 1.9,
    metallicBase: 0.84,
    uvScale: 1.0,
    worldSurface: { macroBreakup: 0.32, creviceGrime: 0.34, wetPuddles: 0.0, topDust: 0.12 },
  });
  const fabricCrimson = b.forgeMaterial('ss_fab_red', 'painted_steel_panel', {
    baseHex: '#8f3028',
    accentHex: '#591b16',
    seed: 449,
    normalStrength: 1.5,
    metallicBase: 0.02,
    roughnessScale: 1.15,
    uvScale: 0.90,
    castShadow: true,
    worldSurface: { macroBreakup: 0.48, creviceGrime: 0.30, wetPuddles: 0.0, topDust: 0.24 },
  });
  const fabricIndigo = b.forgeMaterial('ss_fab_teal', 'painted_steel_panel', {
    baseHex: '#285a64',
    accentHex: '#16363d',
    seed: 455,
    normalStrength: 1.5,
    metallicBase: 0.02,
    roughnessScale: 1.15,
    uvScale: 0.90,
    castShadow: true,
    worldSurface: { macroBreakup: 0.48, creviceGrime: 0.30, wetPuddles: 0.0, topDust: 0.24 },
  });

  const glowLantern = b.makeFlatMaterial('ss_glow_lan', [1.0, 0.78, 0.40], 0.18, 0.04);
  glowLantern.emissiveColor = new Color3(1.25, 0.78, 0.30);
  const glowAqua = b.makeFlatMaterial('ss_glow_aqua', [0.16, 0.56, 0.64], 0.22, 0.04);
  glowAqua.emissiveColor = new Color3(0.05, 0.36, 0.46);

  const ROOF_Y = 3.2;
  const CIST_Y = -1.4;
  const CIST_H = 6.2;
  const PERIM_H = 6.6;

  const addHangingLantern = (
    id: string,
    cx: number,
    ceilY: number,
    cz: number,
    color: [number, number, number],
    intensity: number,
    range: number,
    shootable = false,
  ): void => {
    const lanY = ceilY - 0.85;
    b.addDeco(`${id}_rod`, cx - 0.035, lanY + 0.22, cz - 0.035, cx + 0.035, ceilY, cz + 0.035, ironDark, false);
    b.addDeco(`${id}_cap`, cx - 0.22, lanY + 0.16, cz - 0.22, cx + 0.22, lanY + 0.26, cz + 0.22, brassLantern, false);
    if (!shootable) {
      const gl = color[2] > color[0] + 0.12 ? glowAqua : glowLantern;
      b.addDeco(`${id}_gl`, cx - 0.16, lanY - 0.18, cz - 0.16, cx + 0.16, lanY + 0.16, cz + 0.16, gl, false);
    }
    b.addRoomLight({
      id,
      position: new Vector3(cx, lanY - 0.25, cz),
      color,
      intensity,
      range,
      shootableFixture: shootable,
      ceilingY: ceilY,
      flushMount: false,
      alongX: true,
    });
  };

  /** Builds striped overhead Kasbah timber pergola shade beams casting dramatic golden-hour sunlight bars! */
  const addTimberPergola = (
    name: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    y: number,
    alongX: boolean,
  ): void => {
    const span = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const count = Math.max(3, Math.floor(span / 1.45));
    const step = span / count;
    for (let i = 0; i <= count; i++) {
      if (alongX) {
        const rx = x0 + i * step;
        b.addDeco(`${name}_b${i}`, rx - 0.09, y, z0, rx + 0.09, y + 0.22, z1, timberCedar, true);
      } else {
        const rz = z0 + i * step;
        b.addDeco(`${name}_b${i}`, x0, y, rz - 0.09, x1, y + 0.22, rz + 0.09, timberCedar, true);
      }
    }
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
      b.addDeco(`${id}_pl`, wx - 0.07, wy - 0.15, wz - 0.15, wx + 0.07, wy + 0.15, wz + 0.15, ironDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wx + outSign * 0.18, wy, wz), lookTarget });
    } else {
      b.addDeco(`${id}_pl`, wx - 0.15, wy - 0.15, wz - 0.07, wx + 0.15, wy + 0.15, wz + 0.07, ironDark, false);
      b.addMapCctv({ id, label, position: new Vector3(wx, wy, wz + outSign * 0.18), lookTarget });
    }
  };

  // =========================================================================
  // 2. SANDSTONE FLOOR SLABS + SUNKEN EAST AQUEDUCT CISTERN BASIN (96m x 80m)
  // =========================================================================
  // Main 1F Kasbah & Cloister Slabs framing the recessed East Cistern Basin cutout (x=19..41, z=-26..+26)
  b.addSolid('ss_fl_west_mid', -48.4, -0.4, -40.4, 19.0, 0.0, 40.4, floorSandstone, 'concrete', true, false);
  b.addSolid('ss_fl_en', 19.0, -0.4, -40.4, 48.4, 0.0, -26.0, floorSandstone, 'concrete', true, false);
  b.addSolid('ss_fl_es', 19.0, -0.4, 26.0, 48.4, 0.0, 40.4, floorSandstone, 'concrete', true, false);
  b.addSolid('ss_fl_e_gal', 41.0, -0.4, -26.0, 48.4, 0.0, 26.0, floorSandstone, 'concrete', true, false);

  // Subterranean Cistern Basilica Recessed Wet Floor (y = -1.4m, wetPuddles = 0.72 mirror reflection!)
  b.addSolid('ss_cis_floor', 18.8, CIST_Y - 0.4, -26.2, 41.2, CIST_Y, 26.2, floorCisternWet, 'concrete', true, false);
  // Subtle recessed glowing turquoise aqueduct water-channel strips running North-South inside the Cistern!
  b.addDeco('ss_aqua_ch_w', 25.4, CIST_Y + 0.006, -24.5, 26.6, CIST_Y + 0.022, 24.5, glowAqua, false);
  b.addDeco('ss_aqua_ch_e', 33.4, CIST_Y + 0.006, -24.5, 34.6, CIST_Y + 0.022, 24.5, glowAqua, false);

  // Cistern Basin Retaining Walls (split cleanly for the 4 wide stone access ramps!)
  b.addSolid('ss_cis_wn1', 19.0, CIST_Y, -26.3, 28.0, 0.0, -25.9, wallCisternStone, 'concrete', true, false);
  b.addSolid('ss_cis_wn2', 32.0, CIST_Y, -26.3, 41.0, 0.0, -25.9, wallCisternStone, 'concrete', true, false);
  b.addSolid('ss_cis_ws1', 19.0, CIST_Y, 25.9, 28.0, 0.0, 26.3, wallCisternStone, 'concrete', true, false);
  b.addSolid('ss_cis_ws2', 32.0, CIST_Y, 25.9, 41.0, 0.0, 26.3, wallCisternStone, 'concrete', true, false);
  b.addSolid('ss_cis_ww1', 18.7, CIST_Y, -26.0, 19.1, 0.0, -14.0, wallCisternStone, 'concrete', true, false);
  b.addSolid('ss_cis_ww2', 18.7, CIST_Y, -10.2, 19.1, 0.0, 10.2, wallCisternStone, 'concrete', true, false);
  b.addSolid('ss_cis_ww3', 18.7, CIST_Y, 14.0, 19.1, 0.0, 26.0, wallCisternStone, 'concrete', true, false);
  b.addSolid('ss_cis_we', 40.9, CIST_Y, -26.0, 41.3, 0.0, 26.0, wallCisternStone, 'concrete', true, false);
  // Waist-high sandstone overlook balustrade along the East Upper Cistern Gallery
  b.addSolid('ss_cis_rail_e1', 40.9, 0.0, -26.0, 41.3, 0.94, -4.0, wallSandstone, 'concrete');
  b.addSolid('ss_cis_rail_e2', 40.9, 0.0, 4.0, 41.3, 0.94, 26.0, wallSandstone, 'concrete');

  // 4 Wide Gentle Stone Ramps descending smoothly into the -1.4m Subterranean Cistern Basilica!
  b.addStaircase({ name: 'ss_cis_rw1', x0: 19.0, z0: -14.0, x1: 23.8, z1: -10.2, yLow: CIST_Y, yHigh: 0.0, riseAxis: '-x', treadMat: wallCisternStone, railMat: wallSandstone, railSides: 'both', surface: 'concrete' });
  b.addStaircase({ name: 'ss_cis_rw2', x0: 19.0, z0: 10.2, x1: 23.8, z1: 14.0, yLow: CIST_Y, yHigh: 0.0, riseAxis: '-x', treadMat: wallCisternStone, railMat: wallSandstone, railSides: 'both', surface: 'concrete' });
  b.addStaircase({ name: 'ss_cis_rn', x0: 28.0, z0: -26.0, x1: 32.0, z1: -21.2, yLow: CIST_Y, yHigh: 0.0, riseAxis: '-z', treadMat: wallCisternStone, railMat: wallSandstone, railSides: 'both', surface: 'concrete' });
  b.addStaircase({ name: 'ss_cis_rs', x0: 28.0, z0: 21.2, x1: 32.0, z1: 26.0, yLow: CIST_Y, yHigh: 0.0, riseAxis: '+z', treadMat: wallCisternStone, railMat: wallSandstone, railSides: 'both', surface: 'concrete' });

  // Outer Kasbah Fortress Curtain Walls (96m x 80m, even pilaster counts leave clean centerpiece bays at x=0 and z=0!)
  b.addDetailedWall({ name: 'ss_per_n', x0: -48.5, y0: 0, z0: -40.5, x1: 48.5, y1: PERIM_H, z1: -39.6, wallMat: wallSandstone, trimMat: wallTerracotta, pilasterSpacing: 7.8 });
  b.addDetailedWall({ name: 'ss_per_s', x0: -48.5, y0: 0, z0: 39.6, x1: 48.5, y1: PERIM_H, z1: 40.5, wallMat: wallSandstone, trimMat: wallTerracotta, pilasterSpacing: 7.8 });
  b.addDetailedWall({ name: 'ss_per_w', x0: -48.5, y0: 0, z0: -39.6, x1: -47.8, y1: PERIM_H, z1: 39.6, wallMat: wallTerracotta, trimMat: wallSandstone, pilasterSpacing: 7.9 });
  b.addDetailedWall({ name: 'ss_per_e', x0: 47.8, y0: 0, z0: -39.6, x1: 48.5, y1: PERIM_H, z1: 39.6, wallMat: wallCisternStone, trimMat: wallTerracotta, pilasterSpacing: 7.9 });

  // =========================================================================
  // 3. WEST HALF: ORGANIC KASBAH BAZAAR ALLEYS, AWNINGS & 2F ROOFTOP CIRCUIT
  // =========================================================================
  // 3 Walkable Flat-Roofed Kasbah Bazaar Houses (y = 0..3.2m) with vaulted underside Carpet Tunnel through middle house!
  b.addDetailedWall({ name: 'ss_kas_nw', x0: -41.0, y0: 0, z0: -32.0, x1: -29.0, y1: ROOF_Y, z1: -18.0, wallMat: wallSandstone, trimMat: wallTerracotta });
  b.addDetailedWall({ name: 'ss_kas_mid_n', x0: -41.0, y0: 0, z0: -11.5, x1: -29.0, y1: ROOF_Y, z1: -2.6, wallMat: wallTerracotta, trimMat: wallSandstone });
  b.addDetailedWall({ name: 'ss_kas_mid_s', x0: -41.0, y0: 0, z0: 2.6, x1: -29.0, y1: ROOF_Y, z1: 11.5, wallMat: wallTerracotta, trimMat: wallSandstone });
  // Arched Carpet Tunnel Roof Slab bridging mid-N & mid-S at y=3.2m (2.94m clear bazaar tunnel underneath!)
  b.addSolid('ss_kas_mid_arch', -41.0, ROOF_Y - 0.26, -2.6, -29.0, ROOF_Y, 2.6, floorSandstone, 'concrete', true, true);
  b.addDetailedWall({ name: 'ss_kas_sw', x0: -41.0, y0: 0, z0: 18.0, x1: -29.0, y1: ROOF_Y, z1: 32.0, wallMat: wallSandstone, trimMat: wallTerracotta });

  // Mid-West Bazaar Shop Alcoves (x = -23.5 .. -18.0, creating staggered winding souk lanes!)
  b.addDetailedWall({ name: 'ss_shop_n', x0: -23.5, y0: 0, z0: -32.0, x1: -18.0, y1: 4.8, z1: -21.0, wallMat: wallTerracotta, trimMat: wallSandstone });
  b.addDetailedWall({ name: 'ss_shop_m', x0: -23.5, y0: 0, z0: -6.0, x1: -18.0, y1: 4.8, z1: 6.0, wallMat: wallSandstone, trimMat: wallTerracotta });
  b.addDetailedWall({ name: 'ss_shop_s', x0: -23.5, y0: 0, z0: 21.0, x1: -18.0, y1: 4.8, z1: 32.0, wallMat: wallTerracotta, trimMat: wallSandstone });

  // Connected 2F Kasbah Rooftop Bridges & Cloister West Balcony Terrace (y = 3.2m!)
  b.addSolid('ss_rf_br_n', -37.2, ROOF_Y - 0.26, -18.0, -32.2, ROOF_Y, -11.5, floorSandstone, 'concrete', true, true);
  b.addSolid('ss_rf_br_s', -37.2, ROOF_Y - 0.26, 11.5, -32.2, ROOF_Y, 18.0, floorSandstone, 'concrete', true, true);
  b.addSolid('ss_rf_cl_n', -29.0, ROOF_Y - 0.26, -14.0, -18.0, ROOF_Y, -9.4, floorSandstone, 'concrete', true, true);
  b.addSolid('ss_rf_cl_s', -29.0, ROOF_Y - 0.26, 9.4, -18.0, ROOF_Y, 14.0, floorSandstone, 'concrete', true, true);
  b.addSolid('ss_rf_terrace', -18.0, ROOF_Y - 0.26, -14.0, -14.0, ROOF_Y, 14.0, floorSandstone, 'concrete', true, true);
  // Grounded sandstone corner piers supporting ss_rf_cl_n & ss_rf_cl_s overhangs (clear of Mid Souk Lane & Cloister Stairs!)
  b.addSolid('ss_rf_cl_pnw', -29.0, 0, -14.0, -28.1, ROOF_Y - 0.24, -13.1, wallSandstone, 'concrete', true, true);
  b.addSolid('ss_rf_cl_psw', -29.0, 0, 13.1, -28.1, ROOF_Y - 0.24, 14.0, wallSandstone, 'concrete', true, true);
  b.addSolid('ss_rf_cl_pne1', -18.9, 0, -14.0, -18.0, ROOF_Y - 0.24, -13.1, wallSandstone, 'concrete', true, true);
  b.addSolid('ss_rf_cl_pne2', -18.9, 0, -10.3, -18.0, ROOF_Y - 0.24, -9.4, wallSandstone, 'concrete', true, true);
  b.addSolid('ss_rf_cl_pse1', -18.9, 0, 13.1, -18.0, ROOF_Y - 0.24, 14.0, wallSandstone, 'concrete', true, true);
  b.addSolid('ss_rf_cl_pse2', -18.9, 0, 9.4, -18.0, ROOF_Y - 0.24, 10.3, wallSandstone, 'concrete', true, true);

  // Authentic Sandstone Rooftop Parapet Walls (carefully leaving EVERY stair landing & bridge junction open!)
  b.addSolid('ss_par_nw_w', -41.0, ROOF_Y, -32.0, -40.72, ROOF_Y + 0.96, -18.0, wallSandstone, 'concrete');
  b.addSolid('ss_par_nw_n1', -41.0, ROOF_Y, -32.0, -37.5, ROOF_Y + 0.96, -31.72, wallSandstone, 'concrete');
  b.addSolid('ss_par_nw_n2', -34.5, ROOF_Y, -32.0, -29.0, ROOF_Y + 0.96, -31.72, wallSandstone, 'concrete');
  b.addSolid('ss_par_nw_e', -29.28, ROOF_Y, -32.0, -29.0, ROOF_Y + 0.96, -18.0, wallSandstone, 'concrete');
  b.addSolid('ss_par_mid_w', -41.0, ROOF_Y, -11.5, -40.72, ROOF_Y + 0.96, 11.5, wallSandstone, 'concrete');
  b.addSolid('ss_par_mid_e', -29.28, ROOF_Y, -9.4, -29.0, ROOF_Y + 0.96, 9.4, wallSandstone, 'concrete');
  b.addSolid('ss_par_sw_w', -41.0, ROOF_Y, 18.0, -40.72, ROOF_Y + 0.96, 32.0, wallSandstone, 'concrete');
  b.addSolid('ss_par_sw_s1', -41.0, ROOF_Y, 31.72, -37.5, ROOF_Y + 0.96, 32.0, wallSandstone, 'concrete');
  b.addSolid('ss_par_sw_s2', -34.5, ROOF_Y, 31.72, -29.0, ROOF_Y + 0.96, 32.0, wallSandstone, 'concrete');
  b.addSolid('ss_par_sw_e', -29.28, ROOF_Y, 18.0, -29.0, ROOF_Y + 0.96, 32.0, wallSandstone, 'concrete');
  // Cloister West Terrace Crenellated Balcony Parapet overlooking the Grand Fountain Courtyard!
  b.addSolid('ss_par_ter_e1', -14.28, ROOF_Y, -14.0, -14.0, ROOF_Y + 0.96, -3.5, wallSandstone, 'concrete');
  b.addSolid('ss_par_ter_e2', -14.28, ROOF_Y, 3.5, -14.0, ROOF_Y + 0.96, 14.0, wallSandstone, 'concrete');
  b.addDeco('ss_par_ter_em', -14.24, ROOF_Y, -3.5, -14.04, ROOF_Y + 0.86, 3.5, timberCedar, false);

  // 4 Wide Stone Kasbah Staircases climbing cleanly to the 2F Rooftop Circuit!
  b.addStaircase({ name: 'ss_st_nw', x0: -37.5, z0: -37.8, x1: -34.5, z1: -32.0, yLow: 0, yHigh: ROOF_Y, riseAxis: '+z', treadMat: wallSandstone, railMat: wallTerracotta, railSides: 'both', surface: 'concrete' });
  b.addStaircase({ name: 'ss_st_sw', x0: -37.5, z0: 32.0, x1: -34.5, z1: 37.8, yLow: 0, yHigh: ROOF_Y, riseAxis: '-z', treadMat: wallSandstone, railMat: wallTerracotta, railSides: 'both', surface: 'concrete' });
  b.addStaircase({ name: 'ss_st_cl_n', x0: -17.9, z0: -20.2, x1: -14.9, z1: -14.0, yLow: 0, yHigh: ROOF_Y, riseAxis: '+z', treadMat: wallSandstone, railMat: wallTerracotta, railSides: 'both', surface: 'concrete' });
  b.addStaircase({ name: 'ss_st_cl_s', x0: -17.9, z0: 14.0, x1: -14.9, z1: 20.2, yLow: 0, yHigh: ROOF_Y, riseAxis: '-z', treadMat: wallSandstone, railMat: wallTerracotta, railSides: 'both', surface: 'concrete' });

  // Overhead Timber Pergola Shade Beams & Crimson/Indigo Market Fabric Awnings — 100% wall-anchored & post-supported!
  // West Perimeter <-> NW/SW Kasbah Parapets (seated 26cm below 4.16m rooftop parapet coping, zero overhang!)
  addTimberPergola('ss_perg_w1', -47.85, -31.6, -40.75, -18.4, 3.68, false);
  addTimberPergola('ss_perg_w2', -47.85, 18.4, -40.75, 31.6, 3.68, false);
  // North & South Souk Arcades: anchored into North/South Fortress Curtain Walls & supported on grounded Cedar Arcade Posts + Carrier Beams!
  addTimberPergola('ss_perg_n', -29.0, -39.75, 14.0, -32.0, 3.92, true);
  b.addDeco('ss_perg_n_beam', -29.1, 3.70, -32.22, 14.1, 3.94, -31.94, timberCedar, true);
  for (const px of [-28.8, -23.5, -18.0, -10.0, -2.0, 6.0, 13.8]) {
    b.addSolid(`ss_perg_n_post_${px}`, px - 0.14, 0, -32.22, px + 0.14, 3.72, -31.94, timberCedar, 'wood_stud');
  }
  addTimberPergola('ss_perg_s', -29.0, 32.0, 14.0, 39.75, 3.92, true);
  b.addDeco('ss_perg_s_beam', -29.1, 3.70, 31.94, 14.1, 3.94, 32.22, timberCedar, true);
  for (const px of [-28.8, -23.5, -18.0, -10.0, -2.0, 6.0, 13.8]) {
    b.addSolid(`ss_perg_s_post_${px}`, px - 0.14, 0, 31.94, px + 0.14, 3.72, 32.22, timberCedar, 'wood_stud');
  }

  // Woven Crimson & Indigo Bazaar Shade Canopies — every awning spans wall-to-wall with solid timber end tie-beams (0 floating edges, 0 extra DC!)
  const addAnchoredAwning = (
    name: string,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    y: number,
    mat: typeof fabricCrimson,
  ): void => {
    b.addDeco(name, x0, y, z0, x1, y + 0.16, z1, mat, true);
    b.addDeco(`${name}_tn`, x0, y - 0.04, z0 - 0.10, x1, y + 0.18, z0 + 0.10, timberCedar, true);
    b.addDeco(`${name}_ts`, x0, y - 0.04, z1 - 0.10, x1, y + 0.18, z1 + 0.10, timberCedar, true);
  };
  // West Carpet Alley awnings: anchored directly into ss_per_w (x=-47.8) & ss_par_mid_w (x=-41.0..-40.72)
  addAnchoredAwning('ss_awn_1', -47.86, -40.76, -10.8, -3.2, 3.56, fabricCrimson);
  addAnchoredAwning('ss_awn_2', -47.86, -40.76, 3.2, 10.8, 3.56, fabricIndigo);
  // Mid-West Bazaar Lane awnings: anchored directly into Kasbah East Parapets (x=-29.28..-29.0) & Shop West Walls (x=-23.5)
  addAnchoredAwning('ss_awn_3', -29.22, -23.42, -30.5, -22.2, 3.62, fabricCrimson);
  addAnchoredAwning('ss_awn_4', -29.22, -23.42, 22.2, 30.5, 3.62, fabricIndigo);
  addAnchoredAwning('ss_awn_5', -29.22, -23.42, -5.4, 5.4, 3.62, fabricCrimson);

  // =========================================================================
  // 4. CENTER HUB: GRAND SUN-DRENCHED CLOISTER FOUNTAIN COURTYARD
  // =========================================================================
  // 4-Sided Vaulted Sandstone Colonnade Arcade enclosing the Fountain Plaza (x=-14..+14, z=-22..+22)
  // West columns under the 2F Terrace (|z| < 14) terminate cleanly beneath the 2F deck; corner (±22) & terrace-junction (±14) piers carry full-height frieze beams!
  for (const cz of [-22.0, -18.0, -14.0, -10.0, -2.5, 2.5, 10.0, 14.0, 18.0, 22.0]) {
    const westColH = Math.abs(cz) < 13.5 ? ROOF_Y - 0.24 : 4.35;
    b.addSolid(`ss_col_w_${cz}`, -14.8, 0, cz - 0.52, -13.8, westColH, cz + 0.52, wallSandstone, 'concrete', true, true);
    if (Math.abs(cz) !== 14.0 && Math.abs(cz) !== 10.0) {
      b.addSolid(`ss_col_e_${cz}`, 13.8, 0, cz - 0.52, 14.8, 4.2, cz + 0.52, wallSandstone, 'concrete', true, true);
    }
  }
  for (const cx of [-9.0, -3.5, 3.5, 9.0]) {
    b.addSolid(`ss_col_n_${cx}`, cx - 0.52, 0, -22.5, cx + 0.52, 4.2, -21.5, wallSandstone, 'concrete', true, true);
    b.addSolid(`ss_col_s_${cx}`, cx - 0.52, 0, 21.5, cx + 0.52, 4.2, 22.5, wallSandstone, 'concrete', true, true);
  }
  // Outer North & South Cloister Arcade Columns grounding the exterior edge (z=±27.0) of ss_cl_roof_n & ss_cl_roof_s!
  for (const cx of [-14.3, -9.0, -3.5, 3.5, 9.0, 14.3]) {
    b.addSolid(`ss_col_no_${cx}`, cx - 0.48, 0, -27.45, cx + 0.48, 4.2, -26.55, wallSandstone, 'concrete', true, true);
    b.addSolid(`ss_col_so_${cx}`, cx - 0.48, 0, 26.55, cx + 0.48, 4.2, 27.45, wallSandstone, 'concrete', true, true);
  }
  // Cloister Colonnade Upper Frieze Beams & North/South Shaded Arcade Roofs!
  // West frieze spans cleanly pier-to-pier (-22..-14 & +14..+22, clear of stairs x<=-14.9 & terrace parapet), with under-deck soffit architrave beneath the balcony!
  b.addDeco('ss_cl_beam_wn', -14.78, 3.5, -22.5, -13.82, 4.35, -14.0, wallTerracotta, true);
  b.addDeco('ss_cl_beam_ws', -14.78, 3.5, 14.0, -13.82, 4.35, 22.5, wallTerracotta, true);
  b.addDeco('ss_cl_beam_w_sub', -14.78, 2.58, -14.0, -13.82, ROOF_Y - 0.24, 14.0, wallTerracotta, true);
  b.addDeco('ss_cl_beam_e', 13.7, 3.5, -22.5, 14.9, 4.35, 22.5, wallTerracotta, true);
  b.addDeco('ss_cl_beam_n', -14.9, 3.5, -22.6, 14.9, 4.35, -21.4, wallTerracotta, true);
  b.addDeco('ss_cl_beam_s', -14.9, 3.5, 21.4, 14.9, 4.35, 22.6, wallTerracotta, true);
  b.addSolid('ss_cl_roof_n', -14.9, 4.2, -27.5, 14.9, 4.55, -21.5, wallSandstone, 'concrete', false, true);
  b.addSolid('ss_cl_roof_s', -14.9, 4.2, 21.5, 14.9, 4.55, 27.5, wallSandstone, 'concrete', false, true);

  // Neoclassical Marble Fountain Hero Centerpiece + 4 Courtyard Planter Benches
  b.addNeoclassicalFountainMonument('ss_fountain', 0.0, 0.0, 0.0, wallSandstone, brassLantern, floorCisternWet);
  b.addSolid('ss_pl_nw', -7.6, 0, -9.4, -4.6, 0.88, -7.8, wallSandstone, 'concrete');
  b.addSolid('ss_pl_ne', 4.6, 0, -9.4, 7.6, 0.88, -7.8, wallSandstone, 'concrete');
  b.addSolid('ss_pl_sw', -7.6, 0, 7.8, -4.6, 0.88, 9.4, wallSandstone, 'concrete');
  b.addSolid('ss_pl_se', 4.6, 0, 7.8, 7.6, 0.88, 9.4, wallSandstone, 'concrete');

  // Golden-hour volumetric sunbeams slanting diagonally from West Kasbah Rooftops across the Fountain Cloister!
  b.addVolumetricShaft(new Vector3(-16.0, 8.8, -11.0), new Vector3(-4.0, 0.0, -5.0), 1.8, 4.5);
  b.addVolumetricShaft(new Vector3(-15.0, 8.8, 4.0), new Vector3(-2.0, 0.0, 9.5), 1.8, 4.5);
  b.addVolumetricShaft(new Vector3(-6.0, 9.2, -4.0), new Vector3(6.5, 0.0, 2.0), 1.9, 4.8);
  b.addVolumetricShaft(new Vector3(-35.0, 8.5, -16.0), new Vector3(-25.5, 0.0, -10.5), 1.5, 3.6);
  b.addVolumetricShaft(new Vector3(-35.0, 8.5, 12.0), new Vector3(-25.5, 0.0, 17.5), 1.5, 3.6);

  // =========================================================================
  // 5. EAST HALF: 100% ROOFED SUBTERRANEAN AQUEDUCT CISTERN BASILICA (x=14.5..48.2)
  // =========================================================================
  // Continuous Vaulted Stone Basilica Ceiling over ENTIRE East Half (y = 6.2m -> cool atmospheric darkness!)
  b.addSolid('ss_cis_roof', 14.5, CIST_H, -40.2, 48.4, CIST_H + 0.45, 40.2, wallCisternStone, 'concrete', false, true);
  // East Entrance Dividing Wall between Sunlit Cloister & Subterranean Cistern (3 dramatic recessed arched entryways!)
  b.addDetailedWall({ name: 'ss_cis_ent_1', x0: 14.5, y0: 0, z0: -32.0, x1: 15.6, y1: CIST_H, z1: -15.5, wallMat: wallTerracotta, trimMat: wallSandstone });
  b.addDetailedWall({ name: 'ss_cis_ent_2a', x0: 14.5, y0: 0, z0: -8.5, x1: 15.6, y1: CIST_H, z1: -1.9, wallMat: wallTerracotta, trimMat: wallSandstone });
  b.addDetailedWall({ name: 'ss_cis_ent_2b', x0: 14.5, y0: 0, z0: 1.9, x1: 15.6, y1: CIST_H, z1: 8.5, wallMat: wallTerracotta, trimMat: wallSandstone });
  b.addDetailedWall({ name: 'ss_cis_ent_3', x0: 14.5, y0: 0, z0: 15.5, x1: 15.6, y1: CIST_H, z1: 32.0, wallMat: wallTerracotta, trimMat: wallSandstone });
  b.addSolid('ss_cis_tr_n', 14.5, 4.4, -15.5, 15.6, CIST_H, -8.5, wallTerracotta, 'concrete', false);
  b.addSolid('ss_cis_tr_s', 14.5, 4.4, 8.5, 15.6, CIST_H, 15.5, wallTerracotta, 'concrete', false);
  b.addRecessedDoorway({ name: 'ss_cis_arch_n', cx: 15.05, floorY: 0, cz: -12.0, width: 7.0, height: 4.4, wallThickness: 1.1, alongX: false, frameMat: wallSandstone, accentMat: brassLantern });
  b.addRecessedDoorway({ name: 'ss_cis_arch_s', cx: 15.05, floorY: 0, cz: 12.0, width: 7.0, height: 4.4, wallThickness: 1.1, alongX: false, frameMat: wallSandstone, accentMat: brassLantern });

  // 12 Iconic Vaulted Subterranean Cistern Basilica Columns rising from y=-1.4m floor to 6.2m ceiling!
  for (const cx of [24.0, 30.0, 36.0]) {
    for (const cz of [-18.0, -6.0, 6.0, 18.0]) {
      b.addSolid(`ss_bpier_${cx}_${cz}`, cx - 0.72, CIST_Y, cz - 0.72, cx + 0.72, CIST_H, cz + 0.72, wallTerracotta, 'concrete', true, true);
      b.addDeco(`ss_bplinth_${cx}_${cz}`, cx - 0.88, CIST_Y, cz - 0.88, cx + 0.88, CIST_Y + 0.45, cz + 0.88, wallSandstone, false);
      b.addDeco(`ss_bcap_${cx}_${cz}`, cx - 0.90, CIST_H - 0.55, cz - 0.90, cx + 0.90, CIST_H, cz + 0.90, wallSandstone, false);
    }
  }
  // Vaulted Basilica Ceiling Cross-Ribs spanning every pier row (dramatic cathedral-like underground scale!)
  for (const cz of [-18.0, -6.0, 6.0, 18.0]) {
    b.addDeco(`ss_vrib_ew_${cz}`, 15.6, CIST_H - 0.65, cz - 0.38, 47.8, CIST_H, cz + 0.38, wallSandstone, false);
  }
  for (const cx of [24.0, 30.0, 36.0]) {
    b.addDeco(`ss_vrib_ns_${cx}`, cx - 0.38, CIST_H - 0.65, -39.6, cx + 0.38, CIST_H, 39.6, wallSandstone, false);
  }
  // Overhead Stone Aqueduct Conduit Pipe Runs anchored wall-to-wall along North & South Cistern Galleries
  b.addOverheadPipeBundle({ name: 'ss_aq_p1', x0: 15.5, z0: -33.0, x1: 47.9, z1: -33.0, y: 5.2, pipeMat: wallCisternStone, bracketMat: ironDark, count: 2, diameter: 0.36, spacing: 0.58 });
  b.addOverheadPipeBundle({ name: 'ss_aq_p2', x0: 15.5, z0: 33.0, x1: 47.9, z1: 33.0, y: 5.2, pipeMat: wallCisternStone, bracketMat: ironDark, count: 2, diameter: 0.36, spacing: 0.58 });
  // Decorative hanging market festoon cables — every endpoint firmly embedded inside flanking masonry walls/parapets & clear of signage!
  b.addHangingCable({ name: 'ss_cab_1', start: new Vector3(-47.85, 4.55, -24.0), end: new Vector3(-40.95, 3.98, -24.0), sag: 0.32, mat: ironDark });
  b.addHangingCable({ name: 'ss_cab_2', start: new Vector3(-29.05, 4.00, -1.5), end: new Vector3(-23.45, 4.00, -1.5), sag: 0.28, mat: ironDark });
  b.addHangingCable({ name: 'ss_cab_3', start: new Vector3(-13.8, 4.15, 16.8), end: new Vector3(13.8, 4.15, 16.8), sag: 0.72, mat: ironDark });

  // =========================================================================
  // 6. 6 FRAMED BREACHABLE PLASTER/TIMBER PARTITIONS & 12 VOXEL COVERS
  // =========================================================================
  // 3 in Kasbah Bazaar Alleys + 3 in Cistern & Cloister Cut-Throughs!
  b.addSoftWall({ id: 'ss_soft_w1', position: new Vector3(-20.8, 0, -16.2), width: 3.6, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('ss_soft_w1_p1', -21.1, 0, -21.0, -20.5, 4.6, -18.0, wallSandstone, 'concrete');
  b.addSolid('ss_soft_w1_p2', -21.1, 0, -14.4, -20.5, ROOF_Y - 0.26, -13.6, wallSandstone, 'concrete');
  b.addSoftWall({ id: 'ss_soft_w2', position: new Vector3(-20.8, 0, 16.2), width: 3.6, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('ss_soft_w2_p1', -21.1, 0, 13.6, -20.5, ROOF_Y - 0.26, 14.4, wallSandstone, 'concrete');
  b.addSolid('ss_soft_w2_p2', -21.1, 0, 18.0, -20.5, 4.6, 21.0, wallSandstone, 'concrete');
  b.addSoftWall({ id: 'ss_soft_n', position: new Vector3(-44.4, 0, -14.5), width: 3.8, height: 3.0, yawRad: 0 });
  b.addSolid('ss_soft_n_p1', -47.8, 0, -14.8, -46.3, 4.4, -14.2, wallTerracotta, 'concrete');
  b.addSolid('ss_soft_n_p2', -42.5, 0, -14.8, -41.0, 4.4, -14.2, wallTerracotta, 'concrete');
  // 3 Cistern Basilica Breach Cuts (open direct flank corridors between the Vaulted Piers!)
  b.addSoftWall({ id: 'ss_soft_cis1', position: new Vector3(27.0, CIST_Y, -6.0), width: 4.4, height: 3.2, yawRad: 0 });
  b.addSolid('ss_soft_cis1_hd', 24.7, CIST_Y + 3.2, -6.3, 29.3, CIST_H, -5.7, wallCisternStone, 'concrete', false);
  b.addSoftWall({ id: 'ss_soft_cis2', position: new Vector3(33.0, CIST_Y, 6.0), width: 4.4, height: 3.2, yawRad: 0 });
  b.addSolid('ss_soft_cis2_hd', 30.7, CIST_Y + 3.2, 5.7, 35.3, CIST_H, 6.3, wallCisternStone, 'concrete', false);
  b.addSoftWall({ id: 'ss_soft_cis_ent', position: new Vector3(15.0, 0, 0.0), width: 3.8, height: 3.0, yawRad: Math.PI * 0.5 });
  b.addSolid('ss_soft_cis_hd', 14.7, 3.0, -2.0, 15.3, CIST_H, 2.0, wallSandstone, 'concrete', false);

  // 12 All-Material Destructible Voxel Covers (Sandstone, Terracotta, Cedar, Cistern Stone)
  b.addDestructibleConcrete({ id: 'ss_vox_w1', x0: -45.4, y0: 0, z0: -28.0, x1: -42.8, y1: 1.40, z1: -27.4, material: wallSandstone });
  b.addDestructibleMaterial({ id: 'ss_vox_w2', x0: -45.4, y0: 0, z0: 25.0, x1: -42.8, y1: 1.44, z1: 25.6, materialKind: 'brick', material: wallTerracotta });
  b.addDestructibleMaterial({ id: 'ss_vox_b1', x0: -27.2, y0: 0, z0: -7.5, x1: -24.8, y1: 1.46, z1: -6.9, materialKind: 'wood', material: timberCedar });
  b.addDestructibleMaterial({ id: 'ss_vox_b2', x0: -27.2, y0: 0, z0: 7.0, x1: -24.8, y1: 1.44, z1: 7.6, materialKind: 'brick', material: wallTerracotta });
  b.addDestructibleConcrete({ id: 'ss_vox_n1', x0: -10.5, y0: 0, z0: -35.8, x1: -7.8, y1: 1.40, z1: -35.2, material: wallSandstone });
  b.addDestructibleConcrete({ id: 'ss_vox_s1', x0: 7.8, y0: 0, z0: 35.2, x1: 10.5, y1: 1.40, z1: 35.8, material: wallSandstone });
  b.addDestructibleConcrete({ id: 'ss_vox_cl1', x0: -10.4, y0: 0, z0: -1.4, x1: -9.8, y1: 1.38, z1: 1.4, material: wallSandstone });
  b.addDestructibleConcrete({ id: 'ss_vox_cl2', x0: 9.8, y0: 0, z0: -1.4, x1: 10.4, y1: 1.38, z1: 1.4, material: wallSandstone });
  b.addDeco('ss_vox_cis1_base', 26.08, CIST_Y, -14.62, 28.92, CIST_Y + 0.09, -13.78, ironDark, false);
  b.addDestructibleConcrete({ id: 'ss_vox_cis1', x0: 26.2, y0: CIST_Y, z0: -14.5, x1: 28.8, y1: CIST_Y + 1.42, z1: -13.9, material: wallCisternStone });
  b.addDeco('ss_vox_cis2_base', 31.08, CIST_Y, 13.78, 33.92, CIST_Y + 0.09, 14.62, ironDark, false);
  b.addDestructibleMaterial({ id: 'ss_vox_cis2', x0: 31.2, y0: CIST_Y, z0: 13.9, x1: 33.8, y1: CIST_Y + 1.44, z1: 14.5, materialKind: 'brick', material: wallTerracotta });
  b.addDestructibleMaterial({ id: 'ss_vox_rf1', x0: -36.0, y0: ROOF_Y, z0: -6.2, x1: -33.4, y1: ROOF_Y + 1.36, z1: -5.6, materialKind: 'wood', material: timberCedar });
  b.addDestructibleConcrete({ id: 'ss_vox_eg', x0: 43.2, y0: 0, z0: -8.5, x1: 45.8, y1: 1.40, z1: -7.9, material: wallCisternStone });

  // =========================================================================
  // 7. SKETCHFAB BAZAAR PROPS, HEDGE PLANTERS & 12 DYNAMIC HAVOK CLUTTER PROPS
  // =========================================================================
  b.addSwatBearCat('ss_bearcat_s', -24.5, 0, 35.6, Math.PI * 0.5);
  b.addOrganicHedgeRow('ss_bush_1', -7.2, 0.88, -9.2, -5.0, 1.68, -8.0, timberCedar, false);
  b.addOrganicHedgeRow('ss_bush_2', 5.0, 0.88, -9.2, 7.2, 1.68, -8.0, timberCedar, false);
  b.addOrganicHedgeRow('ss_bush_3', -7.2, 0.88, 8.0, -5.0, 1.68, 9.2, timberCedar, false);
  b.addOrganicHedgeRow('ss_bush_4', 5.0, 0.88, 8.0, 7.2, 1.68, 9.2, timberCedar, false);

  b.addSketchfabSandbags('ss_sb_1', -44.2, 0, -2.5, 0.15);
  b.addSketchfabSandbags('ss_sb_2', -26.2, 0, -35.2, -0.1);
  b.addSketchfabSandbags('ss_sb_3', 22.0, 0, -34.0, 0.18);
  b.addSketchfabSandbags('ss_sb_4', 22.0, 0, 34.0, -0.18);
  b.addSketchfabSandbags('ss_sb_rf', -35.0, ROOF_Y, 6.2, 0.08);
  b.addSketchfabPalletCrates('ss_cr_1', -44.0, 0, -35.8, 0.25);
  b.addSketchfabPalletCrates('ss_cr_2', -26.5, 0, 12.2, -0.2);
  b.addSketchfabPalletCrates('ss_cr_3', 44.5, 0, -34.2, 0.3);
  b.addSketchfabPalletCrates('ss_cr_4', 44.5, 0, 34.2, -0.3);
  b.addSketchfabPalletCrates('ss_cr_cis', 37.8, CIST_Y, 0.0, 0.2);
  b.addSketchfabOilDrum('ss_dr_1', -37.2, 0, 0.0, 0.4);
  b.addSketchfabOilDrum('ss_dr_2', 11.2, 0, -29.5, -0.3);
  b.addSketchfabOilDrum('ss_dr_3', 11.2, 0, 29.5, 0.5);
  b.addSketchfabOilDrum('ss_dr_4', 21.8, CIST_Y, 0.0, 0.2);
  b.addEditedJerseyBarrier('ss_jb_n', new Vector3(-2.0, 0, -35.6), 0.12);
  b.addEditedJerseyBarrier('ss_jb_s', new Vector3(-2.0, 0, 35.6), -0.12);

  // 12 Dynamic Havok Clutter Props
  b.addClutter('ss_ext_1', 'extinguisher', new Vector3(-13.4, 0, -14.2), 0.2);
  b.addClutter('ss_ext_2', 'extinguisher', new Vector3(13.4, 0, 14.2), -0.2);
  b.addClutter('ss_ext_3', 'extinguisher', new Vector3(46.5, 0, 0.0), 0.4);
  b.addClutter('ss_ext_4', 'extinguisher', new Vector3(-46.5, 0, 12.0), -0.3);
  b.addTacticalDeskOrTable('ss_stall_n', -8.0, 0, -26.6, -5.8, 0.78, -25.4, timberCedar, ironDark);
  b.addClutter('ss_mon_n', 'monitor', new Vector3(-6.9, 0.78, -26.0), 0);
  b.addClutter('ss_chair_n', 'office_chair', new Vector3(-6.9, 0, -24.6), Math.PI);
  b.addTacticalDeskOrTable('ss_stall_s', 5.8, 0, 25.4, 8.0, 0.78, 26.6, timberCedar, ironDark);
  b.addClutter('ss_mon_s', 'monitor', new Vector3(6.9, 0.78, 26.0), Math.PI);
  b.addClutter('ss_chair_s', 'office_chair', new Vector3(6.9, 0, 24.6), 0);
  b.addClutter('ss_crate_1', 'crate', new Vector3(-26.2, 0, -17.5), 0.25);
  b.addClutter('ss_crate_2', 'crate', new Vector3(29.8, CIST_Y, 0.0), -0.3);

  // =========================================================================
  // 8. 6 ARCHITECTURAL SIGNS & 22 POOLED CLUSTERED LIGHTS
  // =========================================================================
  b.addWallSign({ name: 'ss_sg_cl', x: 0.0, y: 4.0, z: -21.38, yawRad: 0, title: 'FOUNTAIN CLOISTER', subtitle: 'GRAND COURTYARD · 2F TERRACE', width: 4.4, height: 0.84, accentHex: '#f59e0b', bgHex: '#2b1e14', textHex: '#fef3c7' });
  b.addWallSign({ name: 'ss_sg_cis', x: 14.46, y: 5.20, z: -12.0, yawRad: -Math.PI * 0.5, title: 'AQUEDUCT CISTERN', subtitle: 'B1 SUBTERRANEAN BASILICA', width: 4.2, height: 0.82, accentHex: '#22d3ee', bgHex: '#13242c', textHex: '#e0f2fe' });
  b.addWallSign({ name: 'ss_sg_souk', x: -47.76, y: 3.6, z: 0.0, yawRad: Math.PI * 0.5, title: 'KASBAH BAZAAR', subtitle: 'CARPET TUNNEL · 2F ROOFTOPS', width: 4.0, height: 0.80, accentHex: '#ef4444', bgHex: '#2c1714', textHex: '#fef2f2' });
  b.addWallSign({ name: 'ss_sg_n', x: 0.0, y: 3.15, z: -39.54, yawRad: 0, title: 'CARPET MARKET', subtitle: 'NORTH BAZAAR PASSAGE', width: 3.8, height: 0.76, accentHex: '#f59e0b', bgHex: '#2b1e14', textHex: '#fef3c7' });
  b.addWallSign({ name: 'ss_sg_s', x: 0.0, y: 3.15, z: 39.54, yawRad: Math.PI, title: 'CARAVAN GATE', subtitle: 'SOUTH ARCHWAY CORRIDOR', width: 3.8, height: 0.76, accentHex: '#f59e0b', bgHex: '#2b1e14', textHex: '#fef3c7' });
  b.addWallSign({ name: 'ss_sg_eg', x: 47.76, y: 4.2, z: 0.0, yawRad: -Math.PI * 0.5, title: 'EAST AQUEDUCT', subtitle: 'CISTERN OVERLOOK GALLERY', width: 3.8, height: 0.78, accentHex: '#22d3ee', bgHex: '#13242c', textHex: '#e0f2fe' });

  // 22 Pooled Clustered Lights (Warm golden lantern glow in Kasbah vs Cool Turquoise + Warm Lanterns in Roofed Cistern!)
  addHangingLantern('ss_l_cis_nw', 24.0, CIST_H, -12.0, [1.0, 0.78, 0.44], 3.3, 24.0, true);
  addHangingLantern('ss_l_cis_ne', 36.0, CIST_H, -12.0, [0.46, 0.88, 0.96], 3.2, 24.0, false);
  addHangingLantern('ss_l_cis_c1', 30.0, CIST_H, 0.0, [1.0, 0.80, 0.46], 3.6, 26.0, true);
  addHangingLantern('ss_l_cis_sw', 24.0, CIST_H, 12.0, [0.46, 0.88, 0.96], 3.2, 24.0, false);
  addHangingLantern('ss_l_cis_se', 36.0, CIST_H, 12.0, [1.0, 0.78, 0.44], 3.3, 24.0, true);
  addHangingLantern('ss_l_cis_gn', 30.0, CIST_H, -33.0, [1.0, 0.82, 0.52], 3.1, 24.0, false);
  addHangingLantern('ss_l_cis_gs', 30.0, CIST_H, 33.0, [1.0, 0.82, 0.52], 3.1, 24.0, false);
  addHangingLantern('ss_l_cis_ge1', 44.5, CIST_H, -14.0, [0.56, 0.90, 0.98], 3.0, 22.0, false);
  addHangingLantern('ss_l_cis_ge2', 44.5, CIST_H, 14.0, [0.56, 0.90, 0.98], 3.0, 22.0, false);
  addHangingLantern('ss_l_cis_ent', 17.5, CIST_H, 0.0, [1.0, 0.82, 0.52], 3.0, 20.0, false);

  // Shaded Carpet Tunnel & Cloister Arcade warm lanterns
  addHangingLantern('ss_l_carpet', -35.0, ROOF_Y - 0.26, 0.0, [1.0, 0.78, 0.44], 3.0, 18.0, false);
  addHangingLantern('ss_l_cl_n', 0.0, 4.18, -24.5, [1.0, 0.84, 0.56], 3.0, 22.0, false);
  addHangingLantern('ss_l_cl_s', 0.0, 4.18, 24.5, [1.0, 0.84, 0.56], 3.0, 22.0, false);
  addHangingLantern('ss_l_cl_w', -16.0, ROOF_Y - 0.26, 0.0, [1.0, 0.82, 0.52], 2.9, 20.0, false);

  // Warm Desert Golden-Hour Sun & Bounce Fill across West Kasbah Alleys & Central Cloister Fountain
  b.addRoomLight({ id: 'ss_l_baz_nw', position: new Vector3(-35.0, 6.4, -35.0), color: [1.0, 0.88, 0.68], intensity: 3.0, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_l_baz_w', position: new Vector3(-44.4, 5.8, 0.0), color: [1.0, 0.86, 0.64], intensity: 3.1, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_l_baz_sw', position: new Vector3(-35.0, 6.4, 35.0), color: [1.0, 0.88, 0.68], intensity: 3.0, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_l_baz_mn', position: new Vector3(-26.0, 6.2, -16.0), color: [1.0, 0.88, 0.66], intensity: 2.9, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_l_baz_ms', position: new Vector3(-26.0, 6.2, 16.0), color: [1.0, 0.88, 0.66], intensity: 2.9, range: 24.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_l_fnt_n', position: new Vector3(0.0, 7.6, -8.5), color: [1.0, 0.90, 0.72], intensity: 3.3, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_l_fnt_s', position: new Vector3(0.0, 7.6, 8.5), color: [1.0, 0.90, 0.72], intensity: 3.3, range: 28.0, shootableFixture: false });
  b.addRoomLight({ id: 'ss_l_rf_top', position: new Vector3(-35.0, 6.6, 0.0), color: [1.0, 0.90, 0.70], intensity: 2.8, range: 26.0, shootableFixture: false });

  // =========================================================================
  // 9. 6 FLUSH CCTVS, 13 ACOUSTIC ROOMS, 24 SPAWNS & 44 PATROL WAYPOINTS
  // =========================================================================
  addWallCctv('ss_cam_nw', 'CAM 01 KASBAH WEST N', -47.8, 4.4, -34.0, 'x', 1, new Vector3(-30.0, 1.5, -34.0));
  addWallCctv('ss_cam_sw', 'CAM 02 KASBAH WEST S', -47.8, 4.4, 34.0, 'x', 1, new Vector3(-30.0, 1.5, 34.0));
  addWallCctv('ss_cam_cl', 'CAM 03 FOUNTAIN CLOISTER', -13.8, 3.95, 16.0, 'x', 1, new Vector3(0.0, 1.4, 0.0));
  addWallCctv('ss_cam_cis_n', 'CAM 04 CISTERN NORTH', 47.8, 4.8, -18.0, 'x', -1, new Vector3(30.0, -0.4, -4.0));
  addWallCctv('ss_cam_cis_s', 'CAM 05 CISTERN SOUTH', 47.8, 4.8, 18.0, 'x', -1, new Vector3(30.0, -0.4, 4.0));
  addWallCctv('ss_cam_mid', 'CAM 06 SOUK ALLEY', -23.5, 4.2, -22.5, 'x', -1, new Vector3(-26.5, 1.5, -14.0));

  const rooms: Array<[string, string, 'B1' | '1F' | '2F', number, number, number, number, number, number]> = [
    ['ss_roof_2f', 'KASBAH ROOFTOPS', '2F', -41.0, 2.9, -32.0, -14.0, 7.2, 32.0],
    ['ss_cistern_b1', 'AQUEDUCT CISTERN BASILICA', 'B1', 19.0, CIST_Y - 0.2, -26.0, 41.0, CIST_H, 26.0],
    ['ss_cloister', 'GRAND FOUNTAIN CLOISTER', '1F', -14.0, 0, -22.0, 14.0, 9.0, 22.0],
    ['ss_n_market', 'NORTH CARPET MARKET', '1F', -47.8, 0, -39.6, 15.0, 7.0, -22.0],
    ['ss_s_caravan', 'SOUTH CARAVAN GATE', '1F', -47.8, 0, 22.0, 15.0, 7.0, 39.6],
    ['ss_w_alley', 'WEST BAZAAR ALLEY', '1F', -47.8, 0, -22.0, -41.0, 7.0, 22.0],
    ['ss_carpet_tun', 'CARPET TUNNEL', '1F', -41.0, 0, -2.8, -29.0, 3.0, 2.8],
    ['ss_mid_souk', 'MID SOUK PASSAGE', '1F', -29.0, 0, -22.0, -14.0, 7.0, 22.0],
    ['ss_cis_gn', 'NORTH AQUEDUCT GALLERY', '1F', 15.0, 0, -39.6, 47.8, CIST_H, -26.0],
    ['ss_cis_gs', 'SOUTH AQUEDUCT GALLERY', '1F', 15.0, 0, 26.0, 47.8, CIST_H, 39.6],
    ['ss_cis_ge', 'EAST CISTERN OVERLOOK', '1F', 41.0, 0, -26.0, 47.8, CIST_H, 26.0],
    ['ss_cis_ent', 'CISTERN ANTECHAMBER', '1F', 14.5, 0, -26.0, 19.0, CIST_H, 26.0],
  ];
  for (const [id, calloutName, floor, x0, y0, z0, x1, y1, z1] of rooms) {
    b.addRoom({ id, calloutName, floor, min: [x0, y0, z0], max: [x1, y1, z1], surface: 'concrete' });
  }

  const portals: Array<[string, string, string, [number, number, number]]> = [
    ['p_w_nm', 'ss_w_alley', 'ss_n_market', [-44.4, 1.5, -22.0]],
    ['p_w_sc', 'ss_w_alley', 'ss_s_caravan', [-44.4, 1.5, 22.0]],
    ['p_w_ct', 'ss_w_alley', 'ss_carpet_tun', [-41.0, 1.5, 0.0]],
    ['p_ct_ms', 'ss_carpet_tun', 'ss_mid_souk', [-29.0, 1.5, 0.0]],
    ['p_ms_cl', 'ss_mid_souk', 'ss_cloister', [-14.0, 1.5, 0.0]],
    ['p_nm_cl', 'ss_n_market', 'ss_cloister', [0.0, 1.5, -22.0]],
    ['p_sc_cl', 'ss_s_caravan', 'ss_cloister', [0.0, 1.5, 22.0]],
    ['p_cl_ce', 'ss_cloister', 'ss_cis_ent', [15.0, 1.5, -12.0]],
    ['p_ce_b1', 'ss_cis_ent', 'ss_cistern_b1', [19.0, 0.0, -12.0]],
    ['p_nm_gn', 'ss_n_market', 'ss_cis_gn', [15.0, 1.5, -34.0]],
    ['p_sc_gs', 'ss_s_caravan', 'ss_cis_gs', [15.0, 1.5, 34.0]],
    ['p_gn_b1', 'ss_cis_gn', 'ss_cistern_b1', [30.0, 0.0, -26.0]],
    ['p_gs_b1', 'ss_cis_gs', 'ss_cistern_b1', [30.0, 0.0, 26.0]],
    ['p_gn_ge', 'ss_cis_gn', 'ss_cis_ge', [44.4, 1.5, -26.0]],
    ['p_gs_ge', 'ss_cis_gs', 'ss_cis_ge', [44.4, 1.5, 26.0]],
    ['p_ms_rf', 'ss_mid_souk', 'ss_roof_2f', [-16.0, 3.2, -14.0]],
  ];
  for (const [id, roomA, roomB, pos] of portals) {
    b.addPortal({ id, roomA, roomB, position: pos, kind: 'open', openness: 1.0 });
  }

  // 24 Geometry-verified spawn points across Kasbah Alleys, Rooftops, Cloister & Sunken Aqueduct Cisterns!
  const attackerSpawns: SpawnPointSpec[] = [
    { id: 'ss_sp_a01', label: 'NW KASBAH CORNER', team: 'attacker', position: new Vector3(-44.4, 0.02, -35.8), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_a02', label: 'WEST BAZAAR NORTH', team: 'attacker', position: new Vector3(-44.4, 0.02, -19.0), yawRad: Math.PI },
    { id: 'ss_sp_a03', label: 'WEST BAZAAR MID', team: 'attacker', position: new Vector3(-44.4, 0.02, 5.5), yawRad: 0 },
    { id: 'ss_sp_a04', label: 'SW KASBAH CORNER', team: 'attacker', position: new Vector3(-44.4, 0.02, 33.5), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_a05', label: 'NORTH CARPET ALLEY', team: 'attacker', position: new Vector3(-32.0, 0.02, -35.8), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_a06', label: 'NORTH BAZAAR GATE', team: 'attacker', position: new Vector3(-13.5, 0.02, -35.8), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_a07', label: 'SOUTH CARAVAN W', team: 'attacker', position: new Vector3(-16.0, 0.02, 35.8), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_a08', label: 'MID SOUK NORTH', team: 'attacker', position: new Vector3(-26.2, 0.02, -14.0), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_a09', label: 'MID SOUK SOUTH', team: 'attacker', position: new Vector3(-26.2, 0.02, 16.5), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_a10', label: 'CARPET TUNNEL', team: 'attacker', position: new Vector3(-34.0, 0.02, 0.0), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_a11', label: '2F KASBAH ROOF N', team: 'attacker', position: new Vector3(-35.0, ROOF_Y + 0.02, -23.0), yawRad: -Math.PI * 0.5 },
    { id: 'ss_sp_a12', label: '2F CLOISTER TERRACE', team: 'attacker', position: new Vector3(-16.0, ROOF_Y + 0.02, 0.0), yawRad: -Math.PI * 0.5 },
  ];
  const defenderSpawns: SpawnPointSpec[] = [
    { id: 'ss_sp_d01', label: 'NE AQUEDUCT CORNER', team: 'defender', position: new Vector3(44.4, 0.02, -30.5), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d02', label: 'EAST OVERLOOK N', team: 'defender', position: new Vector3(44.4, 0.02, -16.0), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d03', label: 'EAST OVERLOOK S', team: 'defender', position: new Vector3(44.4, 0.02, 16.0), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d04', label: 'SE AQUEDUCT CORNER', team: 'defender', position: new Vector3(44.4, 0.02, 30.5), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d05', label: 'NORTH AQUEDUCT GAL', team: 'defender', position: new Vector3(28.0, 0.02, -33.5), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d06', label: 'SOUTH AQUEDUCT GAL', team: 'defender', position: new Vector3(28.0, 0.02, 33.5), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d07', label: 'B1 CISTERN NW', team: 'defender', position: new Vector3(27.0, CIST_Y + 0.02, -18.5), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d08', label: 'B1 CISTERN CENTER', team: 'defender', position: new Vector3(33.0, CIST_Y + 0.02, 0.0), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d09', label: 'B1 CISTERN SW', team: 'defender', position: new Vector3(27.0, CIST_Y + 0.02, 18.5), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d10', label: 'B1 CISTERN EAST', team: 'defender', position: new Vector3(38.2, CIST_Y + 0.02, -12.0), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d11', label: 'CLOISTER ARCADE E', team: 'defender', position: new Vector3(11.0, 0.02, -12.0), yawRad: Math.PI * 0.5 },
    { id: 'ss_sp_d12', label: 'CLOISTER ARCADE S', team: 'defender', position: new Vector3(0.0, 0.02, 17.5), yawRad: 0 },
  ];
  for (const sp of attackerSpawns) b.attackerSpawns.push(sp);

  b.droneSpawns.push(
    { pos: new Vector3(-44.4, 0.14, -32.0), yawRad: -Math.PI * 0.5 },
    { pos: new Vector3(44.4, 0.14, 30.5), yawRad: Math.PI * 0.5 },
    { pos: new Vector3(0.0, 0.14, -35.8), yawRad: Math.PI },
  );

  b.addSitePair(
    {
      id: 'ss_circuit_core',
      label: 'Fountain Cloister & Subterranean Cisterns',
      floorLabel: 'B1 / 1F / 2F',
      siteA: { callout: '1F GRAND FOUNTAIN CLOISTER', floor: '1F', center: new Vector3(0.0, 0, -13.5), radiusM: 3.6 },
      siteB: { callout: 'B1 AQUEDUCT CISTERN BASILICA', floor: 'B1', center: new Vector3(30.0, CIST_Y, 0.0), radiusM: 3.8 },
      defenderSpawns,
    },
    false,
  );

  // 44 Continuous Multi-Elevation Patrol Waypoints (Kasbah Alleys + 2F Rooftops + Fountain Cloister + B1 Cisterns!)
  const waypoints: Array<[string, 'B1' | '1F' | '2F', 'roam' | 'approach' | 'anchor', number, number, number]> = [
    ['wp_ss_w1', '1F', 'roam', -44.4, 0, -32.0],
    ['wp_ss_w2', '1F', 'roam', -44.4, 0, -18.0],
    ['wp_ss_w3', '1F', 'roam', -44.4, 0, 2.0],
    ['wp_ss_w4', '1F', 'roam', -44.4, 0, 18.0],
    ['wp_ss_w5', '1F', 'roam', -44.4, 0, 33.5],
    ['wp_ss_n1', '1F', 'roam', -31.0, 0, -35.8],
    ['wp_ss_n2', '1F', 'roam', -14.0, 0, -35.8],
    ['wp_ss_n3', '1F', 'roam', 4.0, 0, -35.8],
    ['wp_ss_n4', '1F', 'roam', 24.0, 0, -34.0],
    ['wp_ss_n5', '1F', 'roam', 44.4, 0, -30.5],
    ['wp_ss_s1', '1F', 'roam', -31.0, 0, 35.8],
    ['wp_ss_s2', '1F', 'roam', -14.0, 0, 35.8],
    ['wp_ss_s3', '1F', 'roam', 4.0, 0, 35.8],
    ['wp_ss_s4', '1F', 'roam', 24.0, 0, 34.0],
    ['wp_ss_s5', '1F', 'roam', 44.4, 0, 30.5],
    ['wp_ss_ms1', '1F', 'approach', -26.2, 0, -24.0],
    ['wp_ss_ms2', '1F', 'approach', -26.2, 0, -12.0],
    ['wp_ss_ms3', '1F', 'approach', -26.2, 0, 0.0],
    ['wp_ss_ms4', '1F', 'approach', -26.2, 0, 12.0],
    ['wp_ss_ms5', '1F', 'approach', -26.2, 0, 24.0],
    ['wp_ss_ct', '1F', 'approach', -35.0, 0, 0.0],
    ['wp_ss_cl1', '1F', 'anchor', -10.5, 0, -14.0],
    ['wp_ss_cl2', '1F', 'anchor', 0.0, 0, -16.0],
    ['wp_ss_cl3', '1F', 'anchor', 10.5, 0, -14.0],
    ['wp_ss_cl4', '1F', 'anchor', -10.5, 0, 14.0],
    ['wp_ss_cl5', '1F', 'anchor', 0.0, 0, 16.0],
    ['wp_ss_cl6', '1F', 'anchor', 10.5, 0, 14.0],
    ['wp_ss_ce1', '1F', 'approach', 17.0, 0, -12.0],
    ['wp_ss_ce2', '1F', 'approach', 17.0, 0, 12.0],
    ['wp_ss_ge1', '1F', 'roam', 44.4, 0, -16.0],
    ['wp_ss_ge2', '1F', 'roam', 44.4, 0, 0.0],
    ['wp_ss_ge3', '1F', 'roam', 44.4, 0, 16.0],
    ['wp_ss_cis1', 'B1', 'anchor', 27.0, CIST_Y, -18.5],
    ['wp_ss_cis2', 'B1', 'anchor', 27.0, CIST_Y, -11.5],
    ['wp_ss_cis3', 'B1', 'anchor', 27.0, CIST_Y, 0.0],
    ['wp_ss_cis4', 'B1', 'anchor', 27.0, CIST_Y, 11.5],
    ['wp_ss_cis5', 'B1', 'anchor', 27.0, CIST_Y, 18.5],
    ['wp_ss_cis6', 'B1', 'roam', 33.0, CIST_Y, -12.0],
    ['wp_ss_cis7', 'B1', 'roam', 33.0, CIST_Y, 0.0],
    ['wp_ss_cis8', 'B1', 'roam', 33.0, CIST_Y, 12.0],
    ['wp_ss_rf1', '2F', 'anchor', -35.0, ROOF_Y, -24.0],
    ['wp_ss_rf2', '2F', 'anchor', -35.0, ROOF_Y, 0.0],
    ['wp_ss_rf3', '2F', 'anchor', -35.0, ROOF_Y, 24.0],
    ['wp_ss_rf4', '2F', 'anchor', -16.0, ROOF_Y, 0.0],
  ];
  for (const [id, floor, role, x, y, z] of waypoints) {
    b.tacticalWaypoints.push({ id, floor, role, position: new Vector3(x, y, z) });
  }

  return b.finalize({
    defaultSpawn: attackerSpawns[0],
    calibFocalPoint: new Vector3(-26.2, 1.5, -14.0),
    initialSitePairIndex,
  });
}
