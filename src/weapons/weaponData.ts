export type WeaponClass =
  | 'assault_rifle'
  | 'smg'
  | 'dmr'
  | 'shotgun'
  | 'sidearm'
  | 'machine_pistol';

export type FireMode = 'auto' | 'semi';

export type OpticId = 'iron' | 'red_dot' | 'reflex' | 'holo' | 'scope_1_5x' | 'acog_2_5x';
export type BarrelId = 'standard' | 'suppressor' | 'flash_hider' | 'compensator' | 'muzzle_brake';
export type GripId = 'none' | 'vertical_grip' | 'angled_grip';

export interface OpticSpec {
  id: OpticId;
  name: string;
  magnification: number;
  reticleColor: string;
  reticleStyle: 'iron' | 'dot' | 'triangle' | 'holo_ring' | 'cross_1_5' | 'acog_chevron';
  housingHeight: number;
  housingWidth: number;
  eyeReliefOffsetZ: number;
  adsYOffset: number;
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
}

export type WeaponId =
  | 'm4_cqb'
  | 'ak_tac'
  | 'scar_h'
  | 'mp7_sd'
  | 'vector_45'
  | 'mp5_k'
  | 'hk417_dmr'
  | 'm870_breach'
  | 'sasg_auto'
  | 'p226_tac'
  | 'smg11_sec'
  | 'super_shorty';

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
  allowedOptics: readonly OpticId[];
  allowedBarrels: readonly BarrelId[];
  allowedGrips: readonly GripId[];
  defaultAttachments: {
    optic: OpticId;
    barrel: BarrelId;
    grip: GripId;
  };
  /** Visual proportions for procedural fallback / socket alignment before M3 GLB swap. */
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
    reticleColor: '#78f59b',
    reticleStyle: 'iron',
    housingHeight: 0.024,
    housingWidth: 0.022,
    eyeReliefOffsetZ: 0.0,
    adsYOffset: 0.044,
  },
  red_dot: {
    id: 'red_dot',
    name: 'Red Dot 1x',
    magnification: 1.05,
    reticleColor: '#ff3b3b',
    reticleStyle: 'dot',
    housingHeight: 0.028,
    housingWidth: 0.028,
    eyeReliefOffsetZ: 0.012,
    adsYOffset: 0.060,
  },
  reflex: {
    id: 'reflex',
    name: 'Reflex 1x',
    magnification: 1.05,
    reticleColor: '#3ef58c',
    reticleStyle: 'triangle',
    housingHeight: 0.028,
    housingWidth: 0.032,
    eyeReliefOffsetZ: 0.010,
    adsYOffset: 0.059,
  },
  holo: {
    id: 'holo',
    name: 'Holographic 1x',
    magnification: 1.08,
    reticleColor: '#ff4646',
    reticleStyle: 'holo_ring',
    housingHeight: 0.032,
    housingWidth: 0.034,
    eyeReliefOffsetZ: 0.012,
    adsYOffset: 0.062,
  },
  scope_1_5x: {
    id: 'scope_1_5x',
    name: 'Tactical 1.5x',
    magnification: 1.5,
    reticleColor: '#56e8ff',
    reticleStyle: 'cross_1_5',
    housingHeight: 0.038,
    housingWidth: 0.038,
    eyeReliefOffsetZ: 0.036,
    adsYOffset: 0.068,
  },
  acog_2_5x: {
    id: 'acog_2_5x',
    name: 'ACOG 2.5x',
    magnification: 2.5,
    reticleColor: '#ff5238',
    reticleStyle: 'acog_chevron',
    housingHeight: 0.038,
    housingWidth: 0.038,
    eyeReliefOffsetZ: 0.060,
    adsYOffset: 0.072,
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

const ALL_RIFLE_OPTICS: readonly OpticId[] = [
  'iron',
  'red_dot',
  'reflex',
  'holo',
  'scope_1_5x',
  'acog_2_5x',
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
    tacticalReloadTime: 2.1,
    dryReloadTime: 2.65,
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
    tacticalReloadTime: 2.25,
    dryReloadTime: 2.85,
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
    tacticalReloadTime: 2.3,
    dryReloadTime: 2.9,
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
    tacticalReloadTime: 1.85,
    dryReloadTime: 2.35,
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
    tacticalReloadTime: 1.8,
    dryReloadTime: 2.3,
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
    allowedGrips: ALL_GRIPS,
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
    tacticalReloadTime: 2.0,
    dryReloadTime: 2.55,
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
    tacticalReloadTime: 2.35,
    dryReloadTime: 2.95,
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
    allowedOptics: ALL_RIFLE_OPTICS,
    allowedBarrels: ['standard', 'suppressor', 'muzzle_brake'],
    allowedGrips: ALL_GRIPS,
    defaultAttachments: { optic: 'acog_2_5x', barrel: 'muzzle_brake', grip: 'vertical_grip' },
    modelDimensions: {
      receiverLen: 0.44,
      barrelLen: 0.42,
      bodyColor: [0.16, 0.17, 0.17],
      accentColor: [0.28, 0.31, 0.27],
    },
    audioProfile: { baseFreqHz: 92, crackGain: 1.12, tailMs: 360 },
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
    tacticalReloadTime: 2.2,
    dryReloadTime: 3.1,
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
    destructionRadius: 0.48,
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
    tacticalReloadTime: 2.3,
    dryReloadTime: 2.9,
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
    destructionRadius: 0.38,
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
    tacticalReloadTime: 1.45,
    dryReloadTime: 1.85,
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
    tacticalReloadTime: 1.65,
    dryReloadTime: 2.1,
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
    tacticalReloadTime: 1.8,
    dryReloadTime: 2.35,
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
    destructionRadius: 0.44,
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
};

export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
