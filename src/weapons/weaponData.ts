export type WeaponClass =
  | 'assault_rifle'
  | 'smg'
  | 'dmr'
  | 'sniper'
  | 'lmg'
  | 'shotgun'
  | 'sidearm'
  | 'machine_pistol'
  | 'melee';

export type FireMode = 'auto' | 'semi';

export type OpticId =
  | 'iron'
  | 'red_dot'
  | 'reflex'
  | 'holo'
  | 'scope_1_5x'
  | 'acog_2_5x'
  | 'lpvo_1_6x'
  | 'sniper_4_10x';
export type BarrelId = 'standard' | 'suppressor' | 'flash_hider' | 'compensator' | 'muzzle_brake';
export type GripId = 'none' | 'vertical_grip' | 'angled_grip';
export type WeaponCamoId =
  | 'matte_black'
  | 'desert_fde'
  | 'olive_drab'
  | 'arctic_digital'
  | 'crimson_carbon'
  | 'cobalt_hex'
  | 'gold_titanium';
export type ReticleColorId = 'red' | 'green' | 'cyan' | 'amber';

export interface WeaponCamoSpec {
  id: WeaponCamoId;
  name: string;
  swatchHex: string;
  baseRgb: [number, number, number];
  accentRgb: [number, number, number];
  roughness: number;
  metallic: number;
  pattern: 'solid' | 'digital' | 'carbon' | 'hex' | 'brushed';
}

export const WEAPON_CAMOS: Record<WeaponCamoId, WeaponCamoSpec> = {
  matte_black: {
    id: 'matte_black',
    name: 'FACTORY SPEC',
    swatchHex: '#1f242c',
    baseRgb: [0.22, 0.24, 0.27],
    accentRgb: [0.13, 0.15, 0.18],
    roughness: 0.36,
    metallic: 0.72,
    pattern: 'solid',
  },
  desert_fde: {
    id: 'desert_fde',
    name: 'DESERT FDE',
    swatchHex: '#9c8360',
    baseRgb: [0.62, 0.52, 0.38],
    accentRgb: [0.42, 0.34, 0.24],
    roughness: 0.54,
    metallic: 0.28,
    pattern: 'solid',
  },
  olive_drab: {
    id: 'olive_drab',
    name: 'RANGER OLIVE',
    swatchHex: '#4b5b43',
    baseRgb: [0.30, 0.37, 0.26],
    accentRgb: [0.18, 0.23, 0.16],
    roughness: 0.56,
    metallic: 0.24,
    pattern: 'digital',
  },
  arctic_digital: {
    id: 'arctic_digital',
    name: 'ARCTIC DIGITAL',
    swatchHex: '#cfd8e3',
    baseRgb: [0.78, 0.82, 0.87],
    accentRgb: [0.42, 0.48, 0.56],
    roughness: 0.48,
    metallic: 0.22,
    pattern: 'digital',
  },
  crimson_carbon: {
    id: 'crimson_carbon',
    name: 'CRIMSON CARBON',
    swatchHex: '#991b1b',
    baseRgb: [0.56, 0.11, 0.12],
    accentRgb: [0.14, 0.14, 0.16],
    roughness: 0.32,
    metallic: 0.58,
    pattern: 'carbon',
  },
  cobalt_hex: {
    id: 'cobalt_hex',
    name: 'COBALT HEX',
    swatchHex: '#1d4ed8',
    baseRgb: [0.14, 0.32, 0.68],
    accentRgb: [0.07, 0.14, 0.28],
    roughness: 0.34,
    metallic: 0.64,
    pattern: 'hex',
  },
  gold_titanium: {
    id: 'gold_titanium',
    name: 'GOLD TITANIUM',
    swatchHex: '#d4a12a',
    baseRgb: [0.78, 0.61, 0.22],
    accentRgb: [0.46, 0.34, 0.11],
    roughness: 0.34,
    metallic: 0.84,
    pattern: 'brushed',
  },
};

export const RETICLE_COLORS: Record<ReticleColorId, { id: ReticleColorId; name: string; hex: string; hdrRgb: [number, number, number] }> = {
  red: { id: 'red', name: 'CRIMSON RED', hex: '#ff3b30', hdrRgb: [2.4, 0.32, 0.22] },
  green: { id: 'green', name: 'TRITIUM GREEN', hex: '#34d399', hdrRgb: [0.28, 2.35, 0.92] },
  cyan: { id: 'cyan', name: 'ICE CYAN', hex: '#38bdf8', hdrRgb: [0.35, 1.95, 2.55] },
  amber: { id: 'amber', name: 'SOLAR AMBER', hex: '#fbbf24', hdrRgb: [2.45, 1.72, 0.24] },
};

export interface OpticSpec {
  id: OpticId;
  name: string;
  magnification: number;
  /** Optional scroll-wheel variable magnification bounds (e.g. LPVO 1.5-6x, Sniper 4-10x). */
  minMagnification?: number;
  maxMagnification?: number;
  zoomStep?: number;
  reticleColor: string;
  reticleStyle:
    | 'iron'
    | 'dot'
    | 'triangle'
    | 'holo_ring'
    | 'cross_1_5'
    | 'acog_chevron'
    | 'lpvo_ffp'
    | 'sniper_mil';
  housingHeight: number;
  housingWidth: number;
  eyeReliefOffsetZ: number;
  adsYOffset: number;
  /** Real Blender-surgerized CC-BY Sketchfab optic GLB path relative to public/assets/. */
  glbRel?: string;
  /** Uniform scale applied when mounting the metric optic GLB onto weapon optic_rail_socket. */
  glbScale?: number;
  /** Unscaled optical bore centerline height above Picatinny rail base Y=0 (from optics_manifest.json). */
  opticalCenterY?: number;
  /** Unscaled rear ocular lens Z coordinate (+Z is rear toward eye, from optics_manifest.json). */
  ocularZ?: number;
  /** Desired ADS camera-to-ocular eye relief distance in meters. */
  eyeReliefM?: number;
  /** Reticle plane radius/half-extent in meters (scaled with optic). */
  reticleRadius?: number;
}

export interface BarrelSpec {
  id: BarrelId;
  name: string;
  fsrmMult: number;
  verticalMult: number;
  horizontalMult: number;
  resetSpeedMult: number;
  damageMult: number;
  soundRangeMult: number;
  suppressor: boolean;
  lengthOffset: number;
}

export interface GripSpec {
  id: GripId;
  name: string;
  verticalMult: number;
  adsTimeMult: number;
}

export interface WeaponLoadout {
  weaponId: WeaponId;
  optic: OpticId;
  barrel: BarrelId;
  grip: GripId;
  camo?: WeaponCamoId;
  reticleColor?: ReticleColorId;
}

export interface GunsmithStatBars {
  damage: number;
  fireRate: number;
  range: number;
  accuracy: number;
  recoilControl: number;
  mobility: number;
  handling: number;
}

export type WeaponId =
  | 'm4_cqb'
  | 'ak_tac'
  | 'scar_h'
  | 'mp7_sd'
  | 'vector_45'
  | 'mp5_k'
  | 'hk417_dmr'
  | 'awm_338'
  | 'barrett_50'
  | 'm249_saw'
  | 'm870_breach'
  | 'sasg_auto'
  | 'p226_tac'
  | 'deagle_50'
  | 'smg11_sec'
  | 'super_shorty'
  | 'knife_karambit'
  | 'knife_bayonet'
  | 'knife_butterfly'
  | 'knife_hatchet';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  weaponClass: WeaponClass;
  caliber: string;
  fireMode: FireMode;
  damageNear: number;
  damageFar: number;
  falloffStart: number;
  falloffEnd: number;
  headshotMult: number;
  limbMult: number;
  pellets: number;
  pelletSpreadRad: number;
  rpm: number;
  magSize: number;
  canChamberPlusOne: boolean;
  reserveAmmo: number;
  tacticalReloadTime: number;
  dryReloadTime: number;
  adsTime: number;
  sprintOutTime: number;
  fsrm: number;
  verticalKickDeg: number;
  horizontalDiamondDeg: number;
  /** Deterministic horizontal drift bias per shot index (deg). */
  horizontalPatternDeg: readonly number[];
  recoilResetRateDegPerSec: number;
  hipSpreadBaseRad: number;
  hipSpreadBloomPerShotRad: number;
  hipSpreadMaxRad: number;
  hipSpreadDecayPerSec: number;
  crouchSpreadMult: number;
  proneSpreadMult: number;
  moveSpreadAddRad: number;
  penetrationPower: number;
  destructionRadius: number;
  /** True for bolt-action sniper rifles (triggers crisp manual bolt-cycle animation after each shot). */
  isBoltAction?: boolean;
  /** Movement speed multiplier when equipped (e.g. 1.13 for tactical knives, 0.92 for heavy LMGs). */
  moveSpeedMult?: number;
  /** Melee reach & heavy attack damage for equippable melee weapons. */
  meleeRangeM?: number;
  meleeHeavyDamage?: number;
  meleeKind?: 'karambit' | 'bayonet' | 'butterfly' | 'hatchet';
  allowedOptics: readonly OpticId[];
  allowedBarrels: readonly BarrelId[];
  allowedGrips: readonly GripId[];
  defaultAttachments: {
    optic: OpticId;
    barrel: BarrelId;
    grip: GripId;
  };
  /** Visual proportions for procedural sculpted models & socket alignment. */
  modelDimensions: {
    receiverLen: number;
    barrelLen: number;
    bodyColor: [number, number, number];
    accentColor: [number, number, number];
  };
  audioProfile: {
    baseFreqHz: number;
    crackGain: number;
    tailMs: number;
  };
}

export const OPTICS: Record<OpticId, OpticSpec> = {
  iron: {
    id: 'iron',
    name: 'Iron Sights',
    magnification: 1.0,
    reticleColor: '#48ff78',
    reticleStyle: 'iron',
    housingHeight: 0.024,
    housingWidth: 0.022,
    eyeReliefOffsetZ: 0.0,
    adsYOffset: 0.053,
  },
  red_dot: {
    id: 'red_dot',
    name: 'Aimpoint PRO 1x',
    magnification: 1.05,
    reticleColor: '#ff3b3b',
    reticleStyle: 'dot',
    housingHeight: 0.028,
    housingWidth: 0.028,
    eyeReliefOffsetZ: 0.012,
    adsYOffset: 0.062,
    glbRel: 'optics/optic_red_dot.glb',
    glbScale: 0.95,
    opticalCenterY: 0.0268,
    ocularZ: 0.039,
    eyeReliefM: 0.145,
    reticleRadius: 0.0125,
  },
  reflex: {
    id: 'reflex',
    name: 'Romeo3 Reflex 1x',
    magnification: 1.05,
    reticleColor: '#3ef58c',
    reticleStyle: 'triangle',
    housingHeight: 0.028,
    housingWidth: 0.032,
    eyeReliefOffsetZ: 0.010,
    adsYOffset: 0.062,
    glbRel: 'optics/optic_reflex.glb',
    glbScale: 0.94,
    opticalCenterY: 0.0282,
    ocularZ: 0.028,
    eyeReliefM: 0.140,
    reticleRadius: 0.0115,
  },
  holo: {
    id: 'holo',
    name: 'EOTech XPS2 1x',
    magnification: 1.08,
    reticleColor: '#ff4646',
    reticleStyle: 'holo_ring',
    housingHeight: 0.032,
    housingWidth: 0.034,
    eyeReliefOffsetZ: 0.012,
    adsYOffset: 0.072,
    glbRel: 'optics/optic_holo.glb',
    glbScale: 0.78,
    opticalCenterY: 0.0465,
    ocularZ: 0.0475,
    eyeReliefM: 0.142,
    reticleRadius: 0.0145,
  },
  scope_1_5x: {
    id: 'scope_1_5x',
    name: 'Compact Prism 1.5x',
    magnification: 1.5,
    reticleColor: '#56e8ff',
    reticleStyle: 'cross_1_5',
    housingHeight: 0.038,
    housingWidth: 0.038,
    eyeReliefOffsetZ: 0.056,
    adsYOffset: 0.070,
    glbRel: 'optics/optic_acog.glb',
    glbScale: 0.80,
    opticalCenterY: 0.042,
    ocularZ: 0.074,
    eyeReliefM: 0.070,
    reticleRadius: 0.0114,
  },
  acog_2_5x: {
    id: 'acog_2_5x',
    name: 'ACOG TA31 2.5x',
    magnification: 2.5,
    reticleColor: '#ff5238',
    reticleStyle: 'acog_chevron',
    housingHeight: 0.038,
    housingWidth: 0.038,
    eyeReliefOffsetZ: 0.088,
    adsYOffset: 0.074,
    glbRel: 'optics/optic_acog.glb',
    glbScale: 0.92,
    opticalCenterY: 0.042,
    ocularZ: 0.074,
    eyeReliefM: 0.070,
    reticleRadius: 0.0114,
  },
  lpvo_1_6x: {
    id: 'lpvo_1_6x',
    name: 'Vortex LPVO 1.5–6x',
    magnification: 1.5,
    minMagnification: 1.5,
    maxMagnification: 6.0,
    zoomStep: 0.5,
    reticleColor: '#ff3b30',
    reticleStyle: 'lpvo_ffp',
    housingHeight: 0.044,
    housingWidth: 0.044,
    eyeReliefOffsetZ: 0.148,
    adsYOffset: 0.079,
    glbRel: 'optics/optic_lpvo.glb',
    glbScale: 0.86,
    opticalCenterY: 0.0501,
    ocularZ: 0.1325,
    eyeReliefM: 0.066,
    reticleRadius: 0.0098,
  },
  sniper_4_10x: {
    id: 'sniper_4_10x',
    name: 'Ballistic 4–10x',
    magnification: 4.0,
    minMagnification: 4.0,
    maxMagnification: 10.0,
    zoomStep: 1.0,
    reticleColor: '#ff3b30',
    reticleStyle: 'sniper_mil',
    housingHeight: 0.048,
    housingWidth: 0.048,
    eyeReliefOffsetZ: 0.165,
    adsYOffset: 0.068,
    glbRel: 'optics/optic_sniper.glb',
    glbScale: 0.90,
    opticalCenterY: 0.0341,
    ocularZ: 0.1575,
    eyeReliefM: 0.062,
    reticleRadius: 0.0086,
  },
};

export const BARRELS: Record<BarrelId, BarrelSpec> = {
  standard: {
    id: 'standard',
    name: 'Standard',
    fsrmMult: 1.0,
    verticalMult: 1.0,
    horizontalMult: 1.0,
    resetSpeedMult: 1.0,
    damageMult: 1.0,
    soundRangeMult: 1.0,
    suppressor: false,
    lengthOffset: 0.0,
  },
  suppressor: {
    id: 'suppressor',
    name: 'Suppressor',
    fsrmMult: 0.96,
    verticalMult: 0.96,
    horizontalMult: 0.96,
    resetSpeedMult: 1.0,
    damageMult: 0.88,
    soundRangeMult: 0.55,
    suppressor: true,
    lengthOffset: 0.14,
  },
  flash_hider: {
    id: 'flash_hider',
    name: 'Flash Hider',
    fsrmMult: 0.75,
    verticalMult: 0.85,
    horizontalMult: 0.95,
    resetSpeedMult: 1.1,
    damageMult: 1.0,
    soundRangeMult: 1.0,
    suppressor: false,
    lengthOffset: 0.04,
  },
  compensator: {
    id: 'compensator',
    name: 'Compensator',
    fsrmMult: 1.0,
    verticalMult: 0.96,
    horizontalMult: 0.7,
    resetSpeedMult: 1.0,
    damageMult: 1.0,
    soundRangeMult: 1.05,
    suppressor: false,
    lengthOffset: 0.045,
  },
  muzzle_brake: {
    id: 'muzzle_brake',
    name: 'Muzzle Brake',
    fsrmMult: 0.55,
    verticalMult: 0.92,
    horizontalMult: 1.0,
    resetSpeedMult: 1.3,
    damageMult: 1.0,
    soundRangeMult: 1.08,
    suppressor: false,
    lengthOffset: 0.04,
  },
};

export const GRIPS: Record<GripId, GripSpec> = {
  none: {
    id: 'none',
    name: 'None',
    verticalMult: 1.0,
    adsTimeMult: 1.0,
  },
  vertical_grip: {
    id: 'vertical_grip',
    name: 'Vertical Grip',
    verticalMult: 0.75,
    adsTimeMult: 1.0,
  },
  angled_grip: {
    id: 'angled_grip',
    name: 'Angled Grip',
    verticalMult: 1.0,
    adsTimeMult: 0.7,
  },
};

/** Weapons whose GLB already includes a native molded foregrip or pump slide (mount side PEQ instead of a duplicate grip). */
export const NATIVE_FOREGRIP_WEAPONS: ReadonlySet<WeaponId> = new Set([
  'vector_45',
  'mp7_sd',
  'm870_breach',
  'super_shorty',
  'sasg_auto',
  'awm_338',
  'barrett_50',
]);

/**
 * Exact per-weapon local (Y, Z) corrections for `optic_rail_socket` in weapon GLB meters so EVERY optic GLB
 * (whose base sits at local Y=0) seats flush on the actual receiver/slide top rail with zero sinking and zero air gap.
 */
const OPTIC_MOUNT_OFFSETS: Partial<Record<WeaponId, { y: number; z: number }>> = {
  m4_cqb: { y: 0.0015, z: -0.012 },
  ak_tac: { y: 0.0065, z: 0.0 },
  scar_h: { y: 0.0055, z: 0.0 },
  mp7_sd: { y: 0.0022, z: -0.006 },
  vector_45: { y: 0.0015, z: -0.004 },
  mp5_k: { y: 0.0020, z: 0.014 },
  hk417_dmr: { y: 0.0061, z: -0.036 },
  awm_338: { y: 0.0015, z: -0.010 },
  barrett_50: { y: 0.0015, z: 0.0 },
  m249_saw: { y: 0.0018, z: -0.005 },
  m870_breach: { y: 0.0020, z: -0.004 },
  sasg_auto: { y: 0.0015, z: 0.0 },
  p226_tac: { y: 0.0045, z: -0.006 },
  deagle_50: { y: 0.0128, z: -0.015 },
  smg11_sec: { y: 0.0015, z: 0.012 },
  super_shorty: { y: 0.0015, z: 0.0 },
};

/** Returns per-weapon local (Y, Z) correction applied to `optic_rail_socket` in both 1P viewmodel and Gunsmith. */
export function getOpticMountOffset(weaponId: WeaponId): { y: number; z: number } {
  return OPTIC_MOUNT_OFFSETS[weaponId] ?? { y: 0.0015, z: 0.0 };
}

/**
 * Exact per-weapon local (Y, Z) shift from `underbarrel_socket` to the actual handguard lower Picatinny rail
 * bottom surface, verified visually via 16-firearm metric grid inspection.
 */
const UNDERBARREL_RAIL_OFFSETS: Partial<Record<WeaponId, { y: number; z: number }>> = {
  m4_cqb: { y: 0.0178, z: 0.050 },
  ak_tac: { y: -0.0010, z: 0.046 },
  scar_h: { y: 0.0096, z: 0.072 },
  hk417_dmr: { y: 0.0050, z: 0.055 },
  mp5_k: { y: 0.0105, z: -0.046 },
  m249_saw: { y: 0.0050, z: 0.023 },
  sasg_auto: { y: 0.0, z: 0.0 },
  smg11_sec: { y: 0.0060, z: -0.060 },
  mp7_sd: { y: 0.0, z: 0.0 },
  vector_45: { y: 0.0, z: 0.0 },
  awm_338: { y: 0.0, z: 0.0 },
  barrett_50: { y: 0.0, z: 0.0 },
};

/** Returns per-weapon local (Y, Z) anchor for vertical foregrips (clamp top meets handguard bottom flush). */
export function getVerticalGripMountOffset(weaponId: WeaponId): { y: number; z: number } {
  return UNDERBARREL_RAIL_OFFSETS[weaponId] ?? { y: 0.0, z: 0.0 };
}

/** Returns per-weapon local (Y, Z) rail seat offset for `optics/grip_angled.glb` (zero floating gap or overhang). */
export function getAfg2MountOffset(weaponId: WeaponId): { y: number; z: number } {
  const base = UNDERBARREL_RAIL_OFFSETS[weaponId] ?? { y: 0.0, z: 0.0 };
  // Lift +2.5mm so grip_angled.glb Picatinny clamp cheeks lock flush around the lower rail with zero daylight seam.
  return { y: base.y + 0.0025, z: base.z };
}

/** Returns per-weapon local (X, Y, Z) mount position for side-rail PEQ laser stabilizer on native-grip weapons. */
export function getSidePeqMountOffset(weaponId: WeaponId): { x: number; y: number; z: number } {
  if (weaponId === 'vector_45') return { x: 0.025, y: 0.032, z: -0.012 };
  if (weaponId === 'mp7_sd') return { x: 0.024, y: 0.044, z: -0.010 };
  if (weaponId === 'sasg_auto') return { x: 0.038, y: 0.034, z: -0.065 };
  return { x: 0.024, y: 0.032, z: -0.012 };
}

/**
 * Exact per-weapon muzzle_socket corrections (in local weapon GLB meters):
 * - +Z shifts the muzzle collar back onto the barrel crown (all GLB sockets sit 4mm ahead of minZ),
 *   creating positive thread engagement with ZERO floating air gap.
 * - Y centers muzzle devices coaxially on the true barrel crown bore (correcting front-sight centroid bias).
 */
const MUZZLE_MOUNT_OFFSETS: Partial<Record<WeaponId, { y: number; z: number }>> = {
  ak_tac: { y: -0.0084, z: 0.0072 },
  scar_h: { y: 0.0024, z: 0.0072 },
  m4_cqb: { y: 0.0055, z: 0.0072 },
  mp5_k: { y: -0.0133, z: 0.0068 },
  mp7_sd: { y: -0.0008, z: 0.0068 },
  vector_45: { y: 0.0, z: 0.0068 },
  hk417_dmr: { y: 0.0, z: 0.0072 },
  awm_338: { y: 0.0, z: 0.0072 },
  barrett_50: { y: 0.0, z: 0.0072 },
  sasg_auto: { y: -0.0065, z: 0.0068 },
  deagle_50: { y: 0.0055, z: 0.0068 },
  p226_tac: { y: 0.0035, z: 0.0068 },
  smg11_sec: { y: -0.0040, z: 0.0068 },
  m249_saw: { y: -0.0030, z: 0.0068 },
};

/** Returns per-weapon local (Y, Z) correction to seat muzzle attachments flush & coaxial with the barrel crown. */
export function getMuzzleMountOffset(weaponId: WeaponId): { y: number; z: number } {
  return MUZZLE_MOUNT_OFFSETS[weaponId] ?? { y: 0.0, z: 0.0068 };
}

const ALL_RIFLE_OPTICS: readonly OpticId[] = [
  'iron',
  'red_dot',
  'reflex',
  'holo',
  'scope_1_5x',
  'acog_2_5x',
  'lpvo_1_6x',
];
const DMR_OPTICS: readonly OpticId[] = [
  'iron',
  'red_dot',
  'holo',
  'scope_1_5x',
  'acog_2_5x',
  'lpvo_1_6x',
  'sniper_4_10x',
];
const SNIPER_OPTICS: readonly OpticId[] = [
  'iron',
  'acog_2_5x',
  'lpvo_1_6x',
  'sniper_4_10x',
];
const CQB_OPTICS: readonly OpticId[] = ['iron', 'red_dot', 'reflex', 'holo', 'scope_1_5x'];
const SHOTGUN_OPTICS: readonly OpticId[] = ['iron', 'red_dot', 'reflex', 'holo'];
const ALL_BARRELS: readonly BarrelId[] = [
  'standard',
  'suppressor',
  'flash_hider',
  'compensator',
  'muzzle_brake',
];
const ALL_GRIPS: readonly GripId[] = ['none', 'vertical_grip', 'angled_grip'];

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  m4_cqb: {
    id: 'm4_cqb',
    name: 'M4-CQB',
    weaponClass: 'assault_rifle',
    caliber: '5.56x45mm',
    fireMode: 'auto',
    damageNear: 42,
    damageFar: 27,
    falloffStart: 25,
    falloffEnd: 35,
    headshotMult: 40,
    limbMult: 0.75,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 780,
    magSize: 30,
    canChamberPlusOne: true,
    reserveAmmo: 180,
    tacticalReloadTime: 1.05,
    dryReloadTime: 1.33,
    adsTime: 0.36,
    sprintOutTime: 0.24,
    fsrm: 1.65,
    verticalKickDeg: 0.62,
    horizontalDiamondDeg: 0.24,
    horizontalPatternDeg: [0.02, 0.05, 0.08, 0.04, -0.05, -0.09, -0.06, 0.04, 0.09, 0.07],
    recoilResetRateDegPerSec: 12.5,
    hipSpreadBaseRad: 0.026,
    hipSpreadBloomPerShotRad: 0.0085,
    hipSpreadMaxRad: 0.092,
    hipSpreadDecayPerSec: 0.14,
    crouchSpreadMult: 0.68,
    proneSpreadMult: 0.52,
    moveSpreadAddRad: 0.02,
    penetrationPower: 1.0,
    destructionRadius: 0.09,
    allowedOptics: ALL_RIFLE_OPTICS,
    allowedBarrels: ALL_BARRELS,
    allowedGrips: ALL_GRIPS,
    defaultAttachments: { optic: 'holo', barrel: 'flash_hider', grip: 'vertical_grip' },
    modelDimensions: {
      receiverLen: 0.38,
      barrelLen: 0.30,
      bodyColor: [0.16, 0.17, 0.19],
      accentColor: [0.34, 0.31, 0.26],
    },
    audioProfile: { baseFreqHz: 150, crackGain: 0.9, tailMs: 260 },
  },
  ak_tac: {
    id: 'ak_tac',
    name: 'AK-47M TAC',
    weaponClass: 'assault_rifle',
    caliber: '7.62x39mm',
    fireMode: 'auto',
    damageNear: 47,
    damageFar: 32,
    falloffStart: 25,
    falloffEnd: 38,
    headshotMult: 40,
    limbMult: 0.75,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 670,
    magSize: 30,
    canChamberPlusOne: true,
    reserveAmmo: 180,
    tacticalReloadTime: 1.13,
    dryReloadTime: 1.43,
    adsTime: 0.38,
    sprintOutTime: 0.25,
    fsrm: 1.85,
    verticalKickDeg: 0.76,
    horizontalDiamondDeg: 0.30,
    horizontalPatternDeg: [0.05, 0.09, 0.12, 0.06, -0.07, -0.11, -0.04, 0.08, 0.10, -0.06],
    recoilResetRateDegPerSec: 11.5,
    hipSpreadBaseRad: 0.029,
    hipSpreadBloomPerShotRad: 0.01,
    hipSpreadMaxRad: 0.105,
    hipSpreadDecayPerSec: 0.13,
    crouchSpreadMult: 0.68,
    proneSpreadMult: 0.52,
    moveSpreadAddRad: 0.022,
    penetrationPower: 1.15,
    destructionRadius: 0.11,
    allowedOptics: ALL_RIFLE_OPTICS,
    allowedBarrels: ALL_BARRELS,
    allowedGrips: ALL_GRIPS,
    defaultAttachments: { optic: 'acog_2_5x', barrel: 'compensator', grip: 'vertical_grip' },
    modelDimensions: {
      receiverLen: 0.42,
      barrelLen: 0.33,
      bodyColor: [0.14, 0.14, 0.15],
      accentColor: [0.42, 0.28, 0.18],
    },
    audioProfile: { baseFreqHz: 118, crackGain: 1.0, tailMs: 310 },
  },
  scar_h: {
    id: 'scar_h',
    name: 'MK17 SCAR-H',
    weaponClass: 'assault_rifle',
    caliber: '7.62x51mm',
    fireMode: 'auto',
    damageNear: 50,
    damageFar: 36,
    falloffStart: 28,
    falloffEnd: 42,
    headshotMult: 40,
    limbMult: 0.75,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 600,
    magSize: 20,
    canChamberPlusOne: true,
    reserveAmmo: 140,
    tacticalReloadTime: 1.15,
    dryReloadTime: 1.45,
    adsTime: 0.40,
    sprintOutTime: 0.27,
    fsrm: 1.70,
    verticalKickDeg: 0.82,
    horizontalDiamondDeg: 0.26,
    horizontalPatternDeg: [0.03, 0.06, -0.04, -0.07, 0.05, 0.09, -0.05, -0.06],
    recoilResetRateDegPerSec: 11.0,
    hipSpreadBaseRad: 0.032,
    hipSpreadBloomPerShotRad: 0.011,
    hipSpreadMaxRad: 0.11,
    hipSpreadDecayPerSec: 0.13,
    crouchSpreadMult: 0.68,
    proneSpreadMult: 0.52,
    moveSpreadAddRad: 0.024,
    penetrationPower: 1.35,
    destructionRadius: 0.12,
    allowedOptics: ALL_RIFLE_OPTICS,
    allowedBarrels: ALL_BARRELS,
    allowedGrips: ALL_GRIPS,
    defaultAttachments: { optic: 'scope_1_5x', barrel: 'flash_hider', grip: 'vertical_grip' },
    modelDimensions: {
      receiverLen: 0.44,
      barrelLen: 0.34,
      bodyColor: [0.56, 0.48, 0.35],
      accentColor: [0.17, 0.17, 0.18],
    },
    audioProfile: { baseFreqHz: 105, crackGain: 1.05, tailMs: 330 },
  },
  mp7_sd: {
    id: 'mp7_sd',
    name: 'MP7A2',
    weaponClass: 'smg',
    caliber: '4.6x30mm',
    fireMode: 'auto',
    damageNear: 32,
    damageFar: 19,
    falloffStart: 18,
    falloffEnd: 28,
    headshotMult: 40,
    limbMult: 0.75,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 900,
    magSize: 30,
    canChamberPlusOne: true,
    reserveAmmo: 180,
    tacticalReloadTime: 0.93,
    dryReloadTime: 1.18,
    adsTime: 0.28,
    sprintOutTime: 0.19,
    fsrm: 1.45,
    verticalKickDeg: 0.46,
    horizontalDiamondDeg: 0.22,
    horizontalPatternDeg: [0.02, -0.03, 0.04, 0.06, -0.05, -0.07, 0.03, 0.05],
    recoilResetRateDegPerSec: 15.0,
    hipSpreadBaseRad: 0.02,
    hipSpreadBloomPerShotRad: 0.006,
    hipSpreadMaxRad: 0.075,
    hipSpreadDecayPerSec: 0.17,
    crouchSpreadMult: 0.68,
    proneSpreadMult: 0.52,
    moveSpreadAddRad: 0.015,
    penetrationPower: 0.75,
    destructionRadius: 0.075,
    allowedOptics: CQB_OPTICS,
    allowedBarrels: ALL_BARRELS,
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'reflex', barrel: 'flash_hider', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.30,
      barrelLen: 0.16,
      bodyColor: [0.15, 0.16, 0.18],
      accentColor: [0.24, 0.26, 0.3],
    },
    audioProfile: { baseFreqHz: 210, crackGain: 0.78, tailMs: 190 },
  },
  vector_45: {
    id: 'vector_45',
    name: 'VECTOR .45',
    weaponClass: 'smg',
    caliber: '.45 ACP',
    fireMode: 'auto',
    damageNear: 25,
    damageFar: 15,
    falloffStart: 15,
    falloffEnd: 25,
    headshotMult: 40,
    limbMult: 0.75,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 1150,
    magSize: 25,
    canChamberPlusOne: true,
    reserveAmmo: 175,
    tacticalReloadTime: 0.9,
    dryReloadTime: 1.15,
    adsTime: 0.27,
    sprintOutTime: 0.18,
    fsrm: 1.40,
    verticalKickDeg: 0.40,
    horizontalDiamondDeg: 0.26,
    horizontalPatternDeg: [0.04, 0.06, -0.05, -0.08, 0.07, 0.05, -0.06, -0.04],
    recoilResetRateDegPerSec: 16.0,
    hipSpreadBaseRad: 0.019,
    hipSpreadBloomPerShotRad: 0.0055,
    hipSpreadMaxRad: 0.078,
    hipSpreadDecayPerSec: 0.18,
    crouchSpreadMult: 0.68,
    proneSpreadMult: 0.52,
    moveSpreadAddRad: 0.014,
    penetrationPower: 0.7,
    destructionRadius: 0.07,
    allowedOptics: CQB_OPTICS,
    allowedBarrels: ALL_BARRELS,
    allowedGrips: ['vertical_grip'],
    defaultAttachments: { optic: 'holo', barrel: 'compensator', grip: 'vertical_grip' },
    modelDimensions: {
      receiverLen: 0.32,
      barrelLen: 0.15,
      bodyColor: [0.18, 0.19, 0.22],
      accentColor: [0.46, 0.44, 0.40],
    },
    audioProfile: { baseFreqHz: 240, crackGain: 0.72, tailMs: 165 },
  },
  mp5_k: {
    id: 'mp5_k',
    name: 'MP5-TAC',
    weaponClass: 'smg',
    caliber: '9x19mm',
    fireMode: 'auto',
    damageNear: 30,
    damageFar: 18,
    falloffStart: 18,
    falloffEnd: 28,
    headshotMult: 40,
    limbMult: 0.75,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 800,
    magSize: 30,
    canChamberPlusOne: true,
    reserveAmmo: 180,
    tacticalReloadTime: 1,
    dryReloadTime: 1.27,
    adsTime: 0.29,
    sprintOutTime: 0.20,
    fsrm: 1.35,
    verticalKickDeg: 0.44,
    horizontalDiamondDeg: 0.19,
    horizontalPatternDeg: [0.01, 0.03, -0.02, -0.04, 0.03, 0.04, -0.03, -0.02],
    recoilResetRateDegPerSec: 15.5,
    hipSpreadBaseRad: 0.021,
    hipSpreadBloomPerShotRad: 0.0065,
    hipSpreadMaxRad: 0.078,
    hipSpreadDecayPerSec: 0.16,
    crouchSpreadMult: 0.68,
    proneSpreadMult: 0.52,
    moveSpreadAddRad: 0.016,
    penetrationPower: 0.72,
    destructionRadius: 0.075,
    allowedOptics: ALL_RIFLE_OPTICS,
    allowedBarrels: ALL_BARRELS,
    allowedGrips: ALL_GRIPS,
    defaultAttachments: { optic: 'scope_1_5x', barrel: 'flash_hider', grip: 'vertical_grip' },
    modelDimensions: {
      receiverLen: 0.35,
      barrelLen: 0.22,
      bodyColor: [0.13, 0.14, 0.16],
      accentColor: [0.22, 0.24, 0.27],
    },
    audioProfile: { baseFreqHz: 195, crackGain: 0.80, tailMs: 200 },
  },
  hk417_dmr: {
    id: 'hk417_dmr',
    name: 'HK417 DMR',
    weaponClass: 'dmr',
    caliber: '7.62x51mm NATO',
    fireMode: 'semi',
    damageNear: 69,
    damageFar: 52,
    falloffStart: 30,
    falloffEnd: 48,
    headshotMult: 40,
    limbMult: 0.75,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 420,
    magSize: 20,
    canChamberPlusOne: true,
    reserveAmmo: 100,
    tacticalReloadTime: 1.18,
    dryReloadTime: 1.48,
    adsTime: 0.38,
    sprintOutTime: 0.27,
    fsrm: 1.40,
    verticalKickDeg: 1.35,
    horizontalDiamondDeg: 0.18,
    horizontalPatternDeg: [0.02, -0.02, 0.03, -0.03],
    recoilResetRateDegPerSec: 13.5,
    hipSpreadBaseRad: 0.038,
    hipSpreadBloomPerShotRad: 0.016,
    hipSpreadMaxRad: 0.12,
    hipSpreadDecayPerSec: 0.16,
    crouchSpreadMult: 0.65,
    proneSpreadMult: 0.45,
    moveSpreadAddRad: 0.026,
    penetrationPower: 1.6,
    destructionRadius: 0.14,
    allowedOptics: DMR_OPTICS,
    allowedBarrels: ['standard', 'suppressor', 'muzzle_brake'],
    allowedGrips: ALL_GRIPS,
    defaultAttachments: { optic: 'lpvo_1_6x', barrel: 'muzzle_brake', grip: 'vertical_grip' },
    modelDimensions: {
      receiverLen: 0.44,
      barrelLen: 0.42,
      bodyColor: [0.16, 0.17, 0.17],
      accentColor: [0.28, 0.31, 0.27],
    },
    audioProfile: { baseFreqHz: 92, crackGain: 1.12, tailMs: 360 },
  },
  awm_338: {
    id: 'awm_338',
    name: 'AWM .338 LAPUA',
    weaponClass: 'sniper',
    caliber: '.338 Lapua Mag',
    fireMode: 'semi',
    damageNear: 120,
    damageFar: 98,
    falloffStart: 45,
    falloffEnd: 90,
    headshotMult: 40,
    limbMult: 0.72,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 52,
    magSize: 5,
    canChamberPlusOne: false,
    reserveAmmo: 35,
    tacticalReloadTime: 1.33,
    dryReloadTime: 1.68,
    adsTime: 0.34,
    sprintOutTime: 0.28,
    fsrm: 1.4,
    verticalKickDeg: 3.2,
    horizontalDiamondDeg: 0.22,
    horizontalPatternDeg: [0.02, -0.02, 0.03, -0.02],
    recoilResetRateDegPerSec: 12.0,
    hipSpreadBaseRad: 0.056,
    hipSpreadBloomPerShotRad: 0.03,
    hipSpreadMaxRad: 0.13,
    hipSpreadDecayPerSec: 0.18,
    crouchSpreadMult: 0.65,
    proneSpreadMult: 0.42,
    moveSpreadAddRad: 0.034,
    penetrationPower: 2.15,
    destructionRadius: 0.24,
    isBoltAction: true,
    moveSpeedMult: 0.96,
    allowedOptics: SNIPER_OPTICS,
    allowedBarrels: ['standard', 'suppressor', 'muzzle_brake'],
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'sniper_4_10x', barrel: 'muzzle_brake', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.48,
      barrelLen: 0.56,
      bodyColor: [0.28, 0.34, 0.24],
      accentColor: [0.14, 0.15, 0.17],
    },
    audioProfile: { baseFreqHz: 68, crackGain: 1.32, tailMs: 490 },
  },
  barrett_50: {
    id: 'barrett_50',
    name: 'M82A1 .50 BMG',
    weaponClass: 'sniper',
    caliber: '.50 BMG',
    fireMode: 'semi',
    damageNear: 135,
    damageFar: 115,
    falloffStart: 55,
    falloffEnd: 110,
    headshotMult: 40,
    limbMult: 0.80,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 110,
    magSize: 5,
    canChamberPlusOne: true,
    reserveAmmo: 30,
    tacticalReloadTime: 1.55,
    dryReloadTime: 1.9,
    adsTime: 0.42,
    sprintOutTime: 0.32,
    fsrm: 1.55,
    verticalKickDeg: 4.1,
    horizontalDiamondDeg: 0.32,
    horizontalPatternDeg: [0.04, -0.04, 0.05, -0.03],
    recoilResetRateDegPerSec: 11.5,
    hipSpreadBaseRad: 0.068,
    hipSpreadBloomPerShotRad: 0.035,
    hipSpreadMaxRad: 0.145,
    hipSpreadDecayPerSec: 0.16,
    crouchSpreadMult: 0.65,
    proneSpreadMult: 0.40,
    moveSpreadAddRad: 0.04,
    penetrationPower: 3.0,
    destructionRadius: 0.24,
    moveSpeedMult: 0.90,
    allowedOptics: SNIPER_OPTICS,
    allowedBarrels: ['standard'],
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'sniper_4_10x', barrel: 'standard', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.56,
      barrelLen: 0.58,
      bodyColor: [0.16, 0.18, 0.20],
      accentColor: [0.24, 0.26, 0.28],
    },
    audioProfile: { baseFreqHz: 54, crackGain: 1.45, tailMs: 560 },
  },
  m249_saw: {
    id: 'm249_saw',
    name: 'M249 SAW',
    weaponClass: 'lmg',
    caliber: '5.56x45mm Belt',
    fireMode: 'auto',
    damageNear: 39,
    damageFar: 28,
    falloffStart: 28,
    falloffEnd: 46,
    headshotMult: 40,
    limbMult: 0.75,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 800,
    magSize: 100,
    canChamberPlusOne: false,
    reserveAmmo: 300,
    tacticalReloadTime: 1.78,
    dryReloadTime: 2.13,
    adsTime: 0.42,
    sprintOutTime: 0.30,
    fsrm: 1.50,
    verticalKickDeg: 0.60,
    horizontalDiamondDeg: 0.32,
    horizontalPatternDeg: [0.04, 0.07, -0.05, -0.08, 0.06, 0.09, -0.07, -0.05],
    recoilResetRateDegPerSec: 11.5,
    hipSpreadBaseRad: 0.036,
    hipSpreadBloomPerShotRad: 0.007,
    hipSpreadMaxRad: 0.115,
    hipSpreadDecayPerSec: 0.12,
    crouchSpreadMult: 0.65,
    proneSpreadMult: 0.45,
    moveSpreadAddRad: 0.025,
    penetrationPower: 1.25,
    destructionRadius: 0.13,
    moveSpeedMult: 0.92,
    allowedOptics: ALL_RIFLE_OPTICS,
    allowedBarrels: ALL_BARRELS,
    allowedGrips: ALL_GRIPS,
    defaultAttachments: { optic: 'lpvo_1_6x', barrel: 'flash_hider', grip: 'vertical_grip' },
    modelDimensions: {
      receiverLen: 0.42,
      barrelLen: 0.36,
      bodyColor: [0.18, 0.20, 0.22],
      accentColor: [0.30, 0.35, 0.25],
    },
    audioProfile: { baseFreqHz: 132, crackGain: 1.05, tailMs: 310 },
  },
  m870_breach: {
    id: 'm870_breach',
    name: 'M870 BREACH',
    weaponClass: 'shotgun',
    caliber: '12 Gauge',
    fireMode: 'semi',
    damageNear: 38,
    damageFar: 12,
    falloffStart: 6,
    falloffEnd: 14,
    headshotMult: 1.5,
    limbMult: 0.85,
    pellets: 8,
    pelletSpreadRad: 0.052,
    rpm: 75,
    magSize: 7,
    canChamberPlusOne: false,
    reserveAmmo: 35,
    tacticalReloadTime: 1.1,
    dryReloadTime: 1.55,
    adsTime: 0.24,
    sprintOutTime: 0.22,
    fsrm: 2.10,
    verticalKickDeg: 2.4,
    horizontalDiamondDeg: 0.55,
    horizontalPatternDeg: [0.05, -0.06, 0.08, -0.05],
    recoilResetRateDegPerSec: 9.0,
    hipSpreadBaseRad: 0.045,
    hipSpreadBloomPerShotRad: 0.02,
    hipSpreadMaxRad: 0.095,
    hipSpreadDecayPerSec: 0.14,
    crouchSpreadMult: 0.85,
    proneSpreadMult: 0.78,
    moveSpreadAddRad: 0.015,
    penetrationPower: 0.85,
    destructionRadius: 0.22,
    allowedOptics: SHOTGUN_OPTICS,
    allowedBarrels: ['standard'],
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'reflex', barrel: 'standard', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.36,
      barrelLen: 0.42,
      bodyColor: [0.12, 0.13, 0.14],
      accentColor: [0.36, 0.24, 0.15],
    },
    audioProfile: { baseFreqHz: 75, crackGain: 1.2, tailMs: 390 },
  },
  sasg_auto: {
    id: 'sasg_auto',
    name: 'SASG-12K',
    weaponClass: 'shotgun',
    caliber: '12 Gauge',
    fireMode: 'semi',
    damageNear: 26,
    damageFar: 9,
    falloffStart: 5,
    falloffEnd: 12,
    headshotMult: 1.5,
    limbMult: 0.85,
    pellets: 8,
    pelletSpreadRad: 0.062,
    rpm: 260,
    magSize: 10,
    canChamberPlusOne: true,
    reserveAmmo: 50,
    tacticalReloadTime: 1.15,
    dryReloadTime: 1.45,
    adsTime: 0.26,
    sprintOutTime: 0.23,
    fsrm: 1.90,
    verticalKickDeg: 1.9,
    horizontalDiamondDeg: 0.55,
    horizontalPatternDeg: [0.08, -0.07, 0.10, -0.09],
    recoilResetRateDegPerSec: 10.0,
    hipSpreadBaseRad: 0.052,
    hipSpreadBloomPerShotRad: 0.022,
    hipSpreadMaxRad: 0.11,
    hipSpreadDecayPerSec: 0.14,
    crouchSpreadMult: 0.85,
    proneSpreadMult: 0.78,
    moveSpreadAddRad: 0.016,
    penetrationPower: 0.78,
    destructionRadius: 0.20,
    allowedOptics: SHOTGUN_OPTICS,
    allowedBarrels: ['standard', 'suppressor'],
    allowedGrips: ['none', 'vertical_grip'],
    defaultAttachments: { optic: 'red_dot', barrel: 'standard', grip: 'vertical_grip' },
    modelDimensions: {
      receiverLen: 0.40,
      barrelLen: 0.32,
      bodyColor: [0.14, 0.15, 0.16],
      accentColor: [0.26, 0.28, 0.24],
    },
    audioProfile: { baseFreqHz: 84, crackGain: 1.15, tailMs: 340 },
  },
  p226_tac: {
    id: 'p226_tac',
    name: 'P226 MK25',
    weaponClass: 'sidearm',
    caliber: '9x19mm',
    fireMode: 'semi',
    damageNear: 45,
    damageFar: 26,
    falloffStart: 12,
    falloffEnd: 22,
    headshotMult: 40,
    limbMult: 0.75,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 450,
    magSize: 15,
    canChamberPlusOne: true,
    reserveAmmo: 75,
    tacticalReloadTime: 0.73,
    dryReloadTime: 0.93,
    adsTime: 0.18,
    sprintOutTime: 0.14,
    fsrm: 1.30,
    verticalKickDeg: 0.95,
    horizontalDiamondDeg: 0.2,
    horizontalPatternDeg: [0.02, -0.02, 0.03, -0.02],
    recoilResetRateDegPerSec: 18.0,
    hipSpreadBaseRad: 0.02,
    hipSpreadBloomPerShotRad: 0.01,
    hipSpreadMaxRad: 0.08,
    hipSpreadDecayPerSec: 0.19,
    crouchSpreadMult: 0.7,
    proneSpreadMult: 0.55,
    moveSpreadAddRad: 0.015,
    penetrationPower: 0.65,
    destructionRadius: 0.07,
    allowedOptics: ['iron', 'red_dot'],
    allowedBarrels: ['standard', 'suppressor', 'muzzle_brake'],
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'iron', barrel: 'muzzle_brake', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.19,
      barrelLen: 0.08,
      bodyColor: [0.16, 0.17, 0.19],
      accentColor: [0.28, 0.30, 0.33],
    },
    audioProfile: { baseFreqHz: 235, crackGain: 0.72, tailMs: 170 },
  },
  deagle_50: {
    id: 'deagle_50',
    name: 'DEAGLE .50 AE',
    weaponClass: 'sidearm',
    caliber: '.50 Action Express',
    fireMode: 'semi',
    damageNear: 68,
    damageFar: 42,
    falloffStart: 18,
    falloffEnd: 34,
    headshotMult: 40,
    limbMult: 0.78,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 260,
    magSize: 7,
    canChamberPlusOne: true,
    reserveAmmo: 49,
    tacticalReloadTime: 0.88,
    dryReloadTime: 1.13,
    adsTime: 0.21,
    sprintOutTime: 0.16,
    fsrm: 1.65,
    verticalKickDeg: 2.25,
    horizontalDiamondDeg: 0.28,
    horizontalPatternDeg: [0.03, -0.03, 0.04, -0.03],
    recoilResetRateDegPerSec: 15.0,
    hipSpreadBaseRad: 0.025,
    hipSpreadBloomPerShotRad: 0.016,
    hipSpreadMaxRad: 0.098,
    hipSpreadDecayPerSec: 0.16,
    crouchSpreadMult: 0.7,
    proneSpreadMult: 0.55,
    moveSpreadAddRad: 0.018,
    penetrationPower: 1.45,
    destructionRadius: 0.16,
    allowedOptics: ['iron', 'red_dot', 'reflex', 'scope_1_5x'],
    allowedBarrels: ['standard', 'muzzle_brake', 'compensator', 'suppressor'],
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'iron', barrel: 'muzzle_brake', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.24,
      barrelLen: 0.12,
      bodyColor: [0.58, 0.60, 0.64],
      accentColor: [0.14, 0.15, 0.17],
    },
    audioProfile: { baseFreqHz: 98, crackGain: 1.18, tailMs: 320 },
  },
  smg11_sec: {
    id: 'smg11_sec',
    name: 'SMG-11',
    weaponClass: 'machine_pistol',
    caliber: '.380 ACP',
    fireMode: 'auto',
    damageNear: 33,
    damageFar: 18,
    falloffStart: 12,
    falloffEnd: 20,
    headshotMult: 40,
    limbMult: 0.75,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 1200,
    magSize: 16,
    canChamberPlusOne: true,
    reserveAmmo: 96,
    tacticalReloadTime: 0.83,
    dryReloadTime: 1.05,
    adsTime: 0.24,
    sprintOutTime: 0.16,
    fsrm: 2.20,
    verticalKickDeg: 0.68,
    horizontalDiamondDeg: 0.38,
    horizontalPatternDeg: [0.07, -0.08, 0.11, -0.10, 0.09, -0.07],
    recoilResetRateDegPerSec: 15.0,
    hipSpreadBaseRad: 0.025,
    hipSpreadBloomPerShotRad: 0.009,
    hipSpreadMaxRad: 0.095,
    hipSpreadDecayPerSec: 0.17,
    crouchSpreadMult: 0.7,
    proneSpreadMult: 0.55,
    moveSpreadAddRad: 0.018,
    penetrationPower: 0.65,
    destructionRadius: 0.07,
    allowedOptics: SHOTGUN_OPTICS,
    allowedBarrels: ALL_BARRELS,
    allowedGrips: ['none', 'vertical_grip'],
    defaultAttachments: { optic: 'holo', barrel: 'flash_hider', grip: 'vertical_grip' },
    modelDimensions: {
      receiverLen: 0.24,
      barrelLen: 0.10,
      bodyColor: [0.15, 0.16, 0.17],
      accentColor: [0.24, 0.24, 0.26],
    },
    audioProfile: { baseFreqHz: 260, crackGain: 0.76, tailMs: 155 },
  },
  super_shorty: {
    id: 'super_shorty',
    name: 'SUPER SHORTY',
    weaponClass: 'shotgun',
    caliber: '12 Gauge',
    fireMode: 'semi',
    damageNear: 24,
    damageFar: 8,
    falloffStart: 4,
    falloffEnd: 10,
    headshotMult: 1.5,
    limbMult: 0.85,
    pellets: 8,
    pelletSpreadRad: 0.078,
    rpm: 90,
    magSize: 3,
    canChamberPlusOne: false,
    reserveAmmo: 24,
    tacticalReloadTime: 0.9,
    dryReloadTime: 1.18,
    adsTime: 0.22,
    sprintOutTime: 0.17,
    fsrm: 2.00,
    verticalKickDeg: 2.5,
    horizontalDiamondDeg: 0.6,
    horizontalPatternDeg: [0.06, -0.06, 0.07],
    recoilResetRateDegPerSec: 9.5,
    hipSpreadBaseRad: 0.062,
    hipSpreadBloomPerShotRad: 0.025,
    hipSpreadMaxRad: 0.12,
    hipSpreadDecayPerSec: 0.15,
    crouchSpreadMult: 0.88,
    proneSpreadMult: 0.8,
    moveSpreadAddRad: 0.018,
    penetrationPower: 0.75,
    destructionRadius: 0.22,
    allowedOptics: ['iron', 'red_dot', 'reflex'],
    allowedBarrels: ['standard'],
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'iron', barrel: 'standard', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.24,
      barrelLen: 0.17,
      bodyColor: [0.15, 0.16, 0.17],
      accentColor: [0.30, 0.30, 0.32],
    },
    audioProfile: { baseFreqHz: 82, crackGain: 1.1, tailMs: 320 },
  },
  knife_karambit: {
    id: 'knife_karambit',
    name: 'KARAMBIT CARBON',
    weaponClass: 'melee',
    caliber: 'CURVED TALON',
    fireMode: 'semi',
    damageNear: 78,
    damageFar: 78,
    falloffStart: 2.5,
    falloffEnd: 2.6,
    headshotMult: 2.0,
    limbMult: 1.0,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 175,
    magSize: 0,
    canChamberPlusOne: false,
    reserveAmmo: 0,
    tacticalReloadTime: 0,
    dryReloadTime: 0,
    adsTime: 0.12,
    sprintOutTime: 0.08,
    fsrm: 1.0,
    verticalKickDeg: 0,
    horizontalDiamondDeg: 0,
    horizontalPatternDeg: [0],
    recoilResetRateDegPerSec: 20,
    hipSpreadBaseRad: 0.008,
    hipSpreadBloomPerShotRad: 0,
    hipSpreadMaxRad: 0.012,
    hipSpreadDecayPerSec: 0.2,
    crouchSpreadMult: 1.0,
    proneSpreadMult: 1.0,
    moveSpreadAddRad: 0,
    penetrationPower: 0.2,
    destructionRadius: 0.44,
    moveSpeedMult: 1.13,
    meleeRangeM: 2.6,
    meleeHeavyDamage: 155,
    meleeKind: 'karambit',
    allowedOptics: ['iron'],
    allowedBarrels: ['standard'],
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'iron', barrel: 'standard', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.18,
      barrelLen: 0.12,
      bodyColor: [0.14, 0.16, 0.20],
      accentColor: [0.68, 0.72, 0.78],
    },
    audioProfile: { baseFreqHz: 420, crackGain: 0.45, tailMs: 110 },
  },
  knife_bayonet: {
    id: 'knife_bayonet',
    name: 'M9 BAYONET',
    weaponClass: 'melee',
    caliber: 'CLIP-POINT',
    fireMode: 'semi',
    damageNear: 82,
    damageFar: 82,
    falloffStart: 2.65,
    falloffEnd: 2.7,
    headshotMult: 2.0,
    limbMult: 1.0,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 160,
    magSize: 0,
    canChamberPlusOne: false,
    reserveAmmo: 0,
    tacticalReloadTime: 0,
    dryReloadTime: 0,
    adsTime: 0.12,
    sprintOutTime: 0.08,
    fsrm: 1.0,
    verticalKickDeg: 0,
    horizontalDiamondDeg: 0,
    horizontalPatternDeg: [0],
    recoilResetRateDegPerSec: 20,
    hipSpreadBaseRad: 0.008,
    hipSpreadBloomPerShotRad: 0,
    hipSpreadMaxRad: 0.012,
    hipSpreadDecayPerSec: 0.2,
    crouchSpreadMult: 1.0,
    proneSpreadMult: 1.0,
    moveSpreadAddRad: 0,
    penetrationPower: 0.2,
    destructionRadius: 0.46,
    moveSpeedMult: 1.12,
    meleeRangeM: 2.75,
    meleeHeavyDamage: 155,
    meleeKind: 'bayonet',
    allowedOptics: ['iron'],
    allowedBarrels: ['standard'],
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'iron', barrel: 'standard', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.20,
      barrelLen: 0.16,
      bodyColor: [0.18, 0.21, 0.17],
      accentColor: [0.64, 0.68, 0.72],
    },
    audioProfile: { baseFreqHz: 390, crackGain: 0.48, tailMs: 120 },
  },
  knife_butterfly: {
    id: 'knife_butterfly',
    name: 'APEX BALISONG',
    weaponClass: 'melee',
    caliber: 'SPEAR-POINT',
    fireMode: 'semi',
    damageNear: 74,
    damageFar: 74,
    falloffStart: 2.5,
    falloffEnd: 2.6,
    headshotMult: 2.0,
    limbMult: 1.0,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 190,
    magSize: 0,
    canChamberPlusOne: false,
    reserveAmmo: 0,
    tacticalReloadTime: 0,
    dryReloadTime: 0,
    adsTime: 0.10,
    sprintOutTime: 0.07,
    fsrm: 1.0,
    verticalKickDeg: 0,
    horizontalDiamondDeg: 0,
    horizontalPatternDeg: [0],
    recoilResetRateDegPerSec: 20,
    hipSpreadBaseRad: 0.008,
    hipSpreadBloomPerShotRad: 0,
    hipSpreadMaxRad: 0.012,
    hipSpreadDecayPerSec: 0.2,
    crouchSpreadMult: 1.0,
    proneSpreadMult: 1.0,
    moveSpreadAddRad: 0,
    penetrationPower: 0.2,
    destructionRadius: 0.42,
    moveSpeedMult: 1.15,
    meleeRangeM: 2.55,
    meleeHeavyDamage: 150,
    meleeKind: 'butterfly',
    allowedOptics: ['iron'],
    allowedBarrels: ['standard'],
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'iron', barrel: 'standard', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.19,
      barrelLen: 0.15,
      bodyColor: [0.16, 0.20, 0.28],
      accentColor: [0.74, 0.78, 0.84],
    },
    audioProfile: { baseFreqHz: 480, crackGain: 0.44, tailMs: 105 },
  },
  knife_hatchet: {
    id: 'knife_hatchet',
    name: 'BREACH TOMAHAWK',
    weaponClass: 'melee',
    caliber: 'BREACH AXE',
    fireMode: 'semi',
    damageNear: 95,
    damageFar: 95,
    falloffStart: 2.85,
    falloffEnd: 2.95,
    headshotMult: 2.2,
    limbMult: 1.0,
    pellets: 1,
    pelletSpreadRad: 0,
    rpm: 130,
    magSize: 0,
    canChamberPlusOne: false,
    reserveAmmo: 0,
    tacticalReloadTime: 0,
    dryReloadTime: 0,
    adsTime: 0.15,
    sprintOutTime: 0.10,
    fsrm: 1.0,
    verticalKickDeg: 0,
    horizontalDiamondDeg: 0,
    horizontalPatternDeg: [0],
    recoilResetRateDegPerSec: 20,
    hipSpreadBaseRad: 0.008,
    hipSpreadBloomPerShotRad: 0,
    hipSpreadMaxRad: 0.012,
    hipSpreadDecayPerSec: 0.2,
    crouchSpreadMult: 1.0,
    proneSpreadMult: 1.0,
    moveSpreadAddRad: 0,
    penetrationPower: 0.35,
    destructionRadius: 0.62,
    moveSpeedMult: 1.10,
    meleeRangeM: 2.90,
    meleeHeavyDamage: 175,
    meleeKind: 'hatchet',
    allowedOptics: ['iron'],
    allowedBarrels: ['standard'],
    allowedGrips: ['none'],
    defaultAttachments: { optic: 'iron', barrel: 'standard', grip: 'none' },
    modelDimensions: {
      receiverLen: 0.26,
      barrelLen: 0.16,
      bodyColor: [0.22, 0.20, 0.18],
      accentColor: [0.58, 0.62, 0.68],
    },
    audioProfile: { baseFreqHz: 290, crackGain: 0.62, tailMs: 150 },
  },
};

export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
export const KNIFE_WEAPON_IDS: readonly WeaponId[] = WEAPON_IDS.filter(
  (id) => WEAPONS[id].weaponClass === 'melee',
);
export const SECONDARY_WEAPON_IDS: readonly WeaponId[] = [
  'p226_tac',
  'deagle_50',
  'smg11_sec',
  'super_shorty',
];
const SECONDARY_SET: ReadonlySet<WeaponId> = new Set(SECONDARY_WEAPON_IDS);
export const PRIMARY_WEAPON_IDS: readonly WeaponId[] = WEAPON_IDS.filter(
  (id) => WEAPONS[id].weaponClass !== 'melee' && !SECONDARY_SET.has(id),
);
export const FIREARM_WEAPON_IDS: readonly WeaponId[] = [
  ...PRIMARY_WEAPON_IDS,
  ...SECONDARY_WEAPON_IDS,
];

export function isMeleeWeapon(id: WeaponId): boolean {
  return WEAPONS[id]?.weaponClass === 'melee';
}

export function isSecondaryWeapon(id: WeaponId): boolean {
  return SECONDARY_SET.has(id);
}

export function computeGunsmithStats(loadout: WeaponLoadout): GunsmithStatBars {
  const w = WEAPONS[loadout.weaponId];
  const b = BARRELS[loadout.barrel] ?? BARRELS.standard;
  const g = GRIPS[loadout.grip] ?? GRIPS.none;
  const o = OPTICS[loadout.optic] ?? OPTICS.iron;
  const clamp100 = (n: number): number => Math.max(8, Math.min(100, Math.round(n)));

  if (w.weaponClass === 'melee') {
    const heavy = w.meleeHeavyDamage ?? 150;
    return {
      damage: clamp100((w.damageNear / 100) * 100), // SLASH DMG
      fireRate: clamp100((heavy / 180) * 100), // HEAVY DMG
      range: clamp100((w.rpm / 200) * 100), // SWING RATE
      accuracy: clamp100(((w.meleeRangeM ?? 2.6) / 3.2) * 100), // REACH
      recoilControl: clamp100(((w.destructionRadius ?? 0.44) / 0.65) * 100), // BREACH PWR
      mobility: clamp100(((w.moveSpeedMult ?? 1.12) - 0.85) * 320), // MOBILITY
      handling: clamp100(105 - (w.sprintOutTime ?? 0.08) * 140), // HANDLING
    };
  }

  const effectiveDmg = w.damageNear * b.damageMult * (w.pellets > 1 ? 2.4 : 1);
  const damage = clamp100((effectiveDmg / 135) * 100);
  const fireRate = clamp100((w.rpm / 1200) * 100);
  const peakMag = o.maxMagnification ?? o.magnification;
  const range = clamp100(((w.falloffEnd * (peakMag >= 4 ? 1.25 : peakMag >= 1.5 ? 1.14 : 1.0)) / 95) * 100);
  const accuracy = clamp100(
    100 - (w.hipSpreadBaseRad * 1000) + (peakMag > 1 ? 12 : o.id === 'iron' ? 0 : 6) + (b.horizontalMult < 1 ? 8 : 0),
  );
  const recoilScore =
    100 - (w.verticalKickDeg * b.verticalMult * g.verticalMult * 18) - (w.horizontalDiamondDeg * b.horizontalMult * 18);
  const recoilControl = clamp100(recoilScore);
  const baseMob =
    w.weaponClass === 'sidearm' || w.weaponClass === 'machine_pistol'
      ? 92
      : w.weaponClass === 'smg'
        ? 84
        : w.weaponClass === 'shotgun'
          ? 76
          : w.weaponClass === 'assault_rifle'
            ? 70
            : w.weaponClass === 'lmg'
              ? 48
              : 54;
  const mobility = clamp100(baseMob + (b.suppressor ? -4 : 0) + (g.id === 'angled_grip' ? 4 : 0));
  const effAds = w.adsTime * g.adsTimeMult;
  const handling = clamp100(118 - effAds * 185 - w.tacticalReloadTime * 22);

  return { damage, fireRate, range, accuracy, recoilControl, mobility, handling };
}
