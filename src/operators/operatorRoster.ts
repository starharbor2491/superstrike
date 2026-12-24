import type { WeaponId, WeaponLoadout } from '../weapons/weaponData';
import { WEAPONS } from '../weapons/weaponData';

export type TeamSide = 'attacker' | 'defender';

export type OperatorId =
  // 6 Attackers
  | 'vulcan'
  | 'hammer'
  | 'static'
  | 'flashpoint'
  | 'pulsewave'
  | 'aegis'
  // 6 Defenders
  | 'cipher'
  | 'volt'
  | 'tripwire'
  | 'argus'
  | 'wraith'
  | 'stimpack';

export type SignatureGadgetId =
  | 'thermite_cutter'
  | 'breach_launcher'
  | 'emp_grenade'
  | 'concussion_launcher'
  | 'bio_scanner'
  | 'extendable_shield'
  | 'signal_jammer'
  | 'shock_battery'
  | 'laser_mine'
  | 'micro_cam'
  | 'silent_step'
  | 'stim_pistol';

export type SecondaryGadgetId =
  | 'frag'
  | 'flashbang'
  | 'smoke'
  | 'breach_charge'
  | 'claymore'
  | 'impact'
  | 'nitro_cell'
  | 'barbed_wire'
  | 'deployable_shield';

export interface SecondaryGadgetSpec {
  id: SecondaryGadgetId;
  name: string;
  shortLabel: string;
  defaultCount: number;
  side: TeamSide;
  description: string;
}

export interface SignatureGadgetSpec {
  id: SignatureGadgetId;
  name: string;
  shortLabel: string;
  charges: number; // 0 = toggle/rechargeable
  rechargeable: boolean;
  description: string;
}

export interface OperatorSpeedProfile {
  walkSpeed: number;
  jogSpeed: number;
  sprintSpeed: number;
  crouchSpeed: number;
  proneSpeed: number;
  adsSpeed: number;
}

export interface OperatorSpec {
  id: OperatorId;
  callsign: string;
  roleTitle: string;
  team: TeamSide;
  armor: 1 | 2 | 3;
  speed: 1 | 2 | 3;
  maxHp: 100 | 110 | 125;
  accentHex: string;
  accentRgb: [number, number, number];
  badgeCode: string;
  primaryOptions: readonly WeaponId[];
  usesBallisticShieldPrimary?: boolean;
  secondaryWeapon: WeaponId;
  secondarySuppressedDefault?: boolean;
  secondaryGadgetOptions: readonly [SecondaryGadgetId, SecondaryGadgetId];
  signatureGadget: SignatureGadgetSpec;
  defaultReinforcements: number;
}

/** Exact STUDIO_BIBLE §3.1 movement speeds keyed by Speed Rating (1 / 2 / 3). */
export const SPEED_PROFILES: Record<1 | 2 | 3, OperatorSpeedProfile> = {
  1: {
    walkSpeed: 2.1,
    jogSpeed: 3.6,
    sprintSpeed: 5.0,
    crouchSpeed: 2.2,
    proneSpeed: 1.1,
    adsSpeed: 2.0,
  },
  2: {
    walkSpeed: 2.3,
    jogSpeed: 4.0,
    sprintSpeed: 5.4,
    crouchSpeed: 2.4,
    proneSpeed: 1.2,
    adsSpeed: 2.2,
  },
  3: {
    walkSpeed: 2.5,
    jogSpeed: 4.4,
    sprintSpeed: 5.8,
    crouchSpeed: 2.6,
    proneSpeed: 1.3,
    adsSpeed: 2.4,
  },
};

export const SECONDARY_GADGETS: Record<SecondaryGadgetId, SecondaryGadgetSpec> = {
  frag: {
    id: 'frag',
    name: 'Frag Grenade',
    shortLabel: 'FRAG',
    defaultCount: 2,
    side: 'attacker',
    description: 'Cookable 4s high-explosive fragmentation grenade with shrapnel & soft-wall blast.',
  },
  flashbang: {
    id: 'flashbang',
    name: 'Stun Flashbang',
    shortLabel: 'FLASH',
    defaultCount: 3,
    side: 'attacker',
    description: 'Blinds & deafens operators within LOS for up to 3.5s on detonation.',
  },
  smoke: {
    id: 'smoke',
    name: 'Tactical Smoke',
    shortLabel: 'SMOKE',
    defaultCount: 2,
    side: 'attacker',
    description: 'Deploys a 9s dense volumetric smoke plume to cover site executes & defuser plants.',
  },
  breach_charge: {
    id: 'breach_charge',
    name: 'Soft Breach Charge',
    shortLabel: 'BREACH',
    defaultCount: 3,
    side: 'attacker',
    description: 'Remote explosive sheet opening walkable rotation holes in soft walls, floors & hatches.',
  },
  claymore: {
    id: 'claymore',
    name: 'Directional Claymore',
    shortLabel: 'CLAYMORE',
    defaultCount: 2,
    side: 'attacker',
    description: '3-laser anti-flank directional mine dealing 120 lethal damage to roaming defenders.',
  },
  impact: {
    id: 'impact',
    name: 'Impact Grenade',
    shortLabel: 'IMPACT',
    defaultCount: 2,
    side: 'defender',
    description: 'Instant-detonation grenade for rapid site rotation holes and impact tricking.',
  },
  nitro_cell: {
    id: 'nitro_cell',
    name: 'Nitro Cell (C4)',
    shortLabel: 'C4 NITRO',
    defaultCount: 1,
    side: 'defender',
    description: 'Throwable sticky high-explosive C4 pack with remote detonation.',
  },
  barbed_wire: {
    id: 'barbed_wire',
    name: 'Razor Barbed Wire',
    shortLabel: 'WIRE',
    defaultCount: 2,
    side: 'defender',
    description: 'Slows attacker movement by 45% with loud metallic rustle; electrifiable by VOLT.',
  },
  deployable_shield: {
    id: 'deployable_shield',
    name: 'Deployable Shield',
    shortLabel: 'D-SHIELD',
    defaultCount: 1,
    side: 'defender',
    description: 'Waist-high bulletproof tactical ballistic cover with armored viewport slits.',
  },
};

export const OPERATORS: Record<OperatorId, OperatorSpec> = {
  // ======================= 6 ATTACKERS =======================
  vulcan: {
    id: 'vulcan',
    callsign: 'VULCAN',
    roleTitle: 'Hard Breacher',
    team: 'attacker',
    armor: 2,
    speed: 2,
    maxHp: 110,
    accentHex: '#ff6b35',
    accentRgb: [0.95, 0.42, 0.21],
    badgeCode: 'VLC',
    primaryOptions: ['m4_cqb', 'm870_breach'],
    secondaryWeapon: 'p226_tac',
    secondaryGadgetOptions: ['smoke', 'flashbang'],
    defaultReinforcements: 0,
    signatureGadget: {
      id: 'thermite_cutter',
      name: 'Thermite Cutter',
      shortLabel: 'THERMITE',
      charges: 2,
      rechargeable: false,
      description: '3.2s exothermic burn cutting walkable breaches through reinforced steel walls & hatches.',
    },
  },
  hammer: {
    id: 'hammer',
    callsign: 'HAMMER',
    roleTitle: 'Soft Breacher',
    team: 'attacker',
    armor: 2,
    speed: 2,
    maxHp: 110,
    accentHex: '#f5b041',
    accentRgb: [0.92, 0.68, 0.25],
    badgeCode: 'HMR',
    primaryOptions: ['ak_tac', 'm870_breach'],
    secondaryWeapon: 'smg11_sec',
    secondaryGadgetOptions: ['frag', 'flashbang'],
    defaultReinforcements: 0,
    signatureGadget: {
      id: 'breach_launcher',
      name: 'Breach Launcher',
      shortLabel: 'LAUNCHER',
      charges: 3,
      rechargeable: false,
      description: 'Long-range explosive breaching round shattering soft walls, barricades, floors & bulletproof gadgets.',
    },
  },
  static: {
    id: 'static',
    callsign: 'STATIC',
    roleTitle: 'Anti-Gadget Specialist',
    team: 'attacker',
    armor: 2,
    speed: 2,
    maxHp: 110,
    accentHex: '#38bdf8',
    accentRgb: [0.22, 0.74, 0.96],
    badgeCode: 'STC',
    primaryOptions: ['m4_cqb', 'hk417_dmr'],
    secondaryWeapon: 'p226_tac',
    secondaryGadgetOptions: ['breach_charge', 'claymore'],
    defaultReinforcements: 0,
    signatureGadget: {
      id: 'emp_grenade',
      name: 'EMP Grenade',
      shortLabel: 'EMP',
      charges: 3,
      rechargeable: false,
      description: '5.2m spherical EMP disabling jammers, wall batteries, laser mines, cameras & room lights for 12s.',
    },
  },
  flashpoint: {
    id: 'flashpoint',
    callsign: 'FLASHPOINT',
    roleTitle: 'Entry Fragger',
    team: 'attacker',
    armor: 1,
    speed: 3,
    maxHp: 100,
    accentHex: '#fb7185',
    accentRgb: [0.96, 0.44, 0.52],
    badgeCode: 'FLP',
    primaryOptions: ['ak_tac', 'scar_h'],
    secondaryWeapon: 'p226_tac',
    secondaryGadgetOptions: ['breach_charge', 'flashbang'],
    defaultReinforcements: 0,
    signatureGadget: {
      id: 'concussion_launcher',
      name: 'Concussion Launcher',
      shortLabel: 'CONCUSS',
      charges: 3,
      rechargeable: false,
      description: 'Proximity/timed concussion rounds ringing ears, blurring vision & disrupting defender angles.',
    },
  },
  pulsewave: {
    id: 'pulsewave',
    callsign: 'PULSEWAVE',
    roleTitle: 'Intel & Tracker',
    team: 'attacker',
    armor: 2,
    speed: 2,
    maxHp: 110,
    accentHex: '#34d399',
    accentRgb: [0.20, 0.82, 0.60],
    badgeCode: 'PLS',
    primaryOptions: ['scar_h', 'hk417_dmr'],
    secondaryWeapon: 'super_shorty',
    secondaryGadgetOptions: ['smoke', 'claymore'],
    defaultReinforcements: 0,
    signatureGadget: {
      id: 'bio_scanner',
      name: 'Visor Bio-Scanner',
      shortLabel: 'SCANNER',
      charges: 0,
      rechargeable: true,
      description: '9m visor bio-scanner revealing defender heartbeats & footprints through soft walls for 3s.',
    },
  },
  aegis: {
    id: 'aegis',
    callsign: 'AEGIS',
    roleTitle: 'Ballistic Vanguard',
    team: 'attacker',
    armor: 3,
    speed: 1,
    maxHp: 125,
    accentHex: '#60a5fa',
    accentRgb: [0.38, 0.65, 0.98],
    badgeCode: 'AGS',
    primaryOptions: ['p226_tac'],
    usesBallisticShieldPrimary: true,
    secondaryWeapon: 'p226_tac',
    secondaryGadgetOptions: ['smoke', 'breach_charge'],
    defaultReinforcements: 0,
    signatureGadget: {
      id: 'extendable_shield',
      name: 'Extendable Shield + Flash',
      shortLabel: 'FLASH',
      charges: 3,
      rechargeable: false,
      description: 'Full-body extendable bulletproof shield blocking frontal small-arms + 3 frontal tactical flash bursts.',
    },
  },

  // ======================= 6 DEFENDERS =======================
  cipher: {
    id: 'cipher',
    callsign: 'CIPHER',
    roleTitle: 'Signal Denial',
    team: 'defender',
    armor: 2,
    speed: 2,
    maxHp: 110,
    accentHex: '#c084fc',
    accentRgb: [0.75, 0.52, 0.98],
    badgeCode: 'CPH',
    primaryOptions: ['mp5_k', 'm870_breach'],
    secondaryWeapon: 'smg11_sec',
    secondaryGadgetOptions: ['nitro_cell', 'barbed_wire'],
    defaultReinforcements: 2,
    signatureGadget: {
      id: 'signal_jammer',
      name: 'RF Signal Jammer',
      shortLabel: 'JAMMER',
      charges: 4,
      rechargeable: false,
      description: '2.4m RF jammer freezing drones and blocking remote breach charges, thermite cutters & bio-scanners.',
    },
  },
  volt: {
    id: 'volt',
    callsign: 'VOLT',
    roleTitle: 'Wall Electrifier',
    team: 'defender',
    armor: 1,
    speed: 3,
    maxHp: 100,
    accentHex: '#facc15',
    accentRgb: [0.98, 0.80, 0.08],
    badgeCode: 'VLT',
    primaryOptions: ['mp7_sd', 'm870_breach'],
    secondaryWeapon: 'p226_tac',
    secondaryGadgetOptions: ['nitro_cell', 'barbed_wire'],
    defaultReinforcements: 2,
    signatureGadget: {
      id: 'shock_battery',
      name: 'Shock Battery',
      shortLabel: 'BATTERY',
      charges: 4,
      rechargeable: false,
      description: 'Electrifies reinforced walls & barbed wire, destroying Thermite cutters mid-burn (Bandit Tricking).',
    },
  },
  tripwire: {
    id: 'tripwire',
    callsign: 'TRIPWIRE',
    roleTitle: 'Entry Denial',
    team: 'defender',
    armor: 2,
    speed: 2,
    maxHp: 110,
    accentHex: '#f87171',
    accentRgb: [0.96, 0.44, 0.44],
    badgeCode: 'TRP',
    primaryOptions: ['vector_45', 'sasg_auto'],
    secondaryWeapon: 'p226_tac',
    secondaryGadgetOptions: ['impact', 'nitro_cell'],
    defaultReinforcements: 2,
    signatureGadget: {
      id: 'laser_mine',
      name: 'Entry Laser Mine',
      shortLabel: 'EDD MINE',
      charges: 5,
      rechargeable: false,
      description: 'Doorframe/windowframe explosive trip-laser dealing 60 damage + audio alert when crossed.',
    },
  },
  argus: {
    id: 'argus',
    callsign: 'ARGUS',
    roleTitle: 'Intel Anchor',
    team: 'defender',
    armor: 2,
    speed: 2,
    maxHp: 110,
    accentHex: '#2dd4bf',
    accentRgb: [0.18, 0.83, 0.75],
    badgeCode: 'ARG',
    primaryOptions: ['mp5_k', 'sasg_auto'],
    secondaryWeapon: 'p226_tac',
    secondaryGadgetOptions: ['nitro_cell', 'impact'],
    defaultReinforcements: 2,
    signatureGadget: {
      id: 'micro_cam',
      name: 'Bulletproof Micro-Cam',
      shortLabel: 'MICRO-CAM',
      charges: 3,
      rechargeable: false,
      description: 'Throwable sticky 360-deg bulletproof camera providing live team intel & enemy pinging.',
    },
  },
  wraith: {
    id: 'wraith',
    callsign: 'WRAITH',
    roleTitle: 'Stealth Roamer',
    team: 'defender',
    armor: 1,
    speed: 3,
    maxHp: 100,
    accentHex: '#94a3b8',
    accentRgb: [0.58, 0.64, 0.72],
    badgeCode: 'WRT',
    primaryOptions: ['vector_45', 'sasg_auto'],
    secondaryWeapon: 'p226_tac',
    secondarySuppressedDefault: true,
    secondaryGadgetOptions: ['impact', 'deployable_shield'],
    defaultReinforcements: 2,
    signatureGadget: {
      id: 'silent_step',
      name: 'Silent Step',
      shortLabel: 'SILENT',
      charges: 0,
      rechargeable: true,
      description: '10s rechargeable stealth mode cutting footstep noise by 85% and hiding footprints from Pulsewave.',
    },
  },
  stimpack: {
    id: 'stimpack',
    callsign: 'STIMPACK',
    roleTitle: 'Anchor Medic',
    team: 'defender',
    armor: 3,
    speed: 1,
    maxHp: 125,
    accentHex: '#4ade80',
    accentRgb: [0.29, 0.87, 0.50],
    badgeCode: 'STM',
    primaryOptions: ['mp5_k', 'm870_breach'],
    secondaryWeapon: 'super_shorty',
    secondaryGadgetOptions: ['deployable_shield', 'barbed_wire'],
    defaultReinforcements: 2,
    signatureGadget: {
      id: 'stim_pistol',
      name: 'Trauma Stim Pistol',
      shortLabel: 'STIM',
      charges: 3,
      rechargeable: false,
      description: 'Heals or overheals (+40 HP up to 145 HP) self or teammates at range.',
    },
  },
};

export const ATTACKER_IDS: readonly OperatorId[] = [
  'vulcan',
  'hammer',
  'static',
  'flashpoint',
  'pulsewave',
  'aegis',
];

export const DEFENDER_IDS: readonly OperatorId[] = [
  'cipher',
  'volt',
  'tripwire',
  'argus',
  'wraith',
  'stimpack',
];

export const ALL_OPERATOR_IDS: readonly OperatorId[] = [...ATTACKER_IDS, ...DEFENDER_IDS];

export interface OperatorSelectionState {
  operatorId: OperatorId;
  primaryLoadout: WeaponLoadout;
  secondaryLoadout: WeaponLoadout;
  knifeLoadout: WeaponLoadout;
  activeSlot: 'primary' | 'secondary' | 'melee';
  secondaryGadget: SecondaryGadgetId;
}

export function createDefaultOperatorSelection(operatorId: OperatorId): OperatorSelectionState {
  const op = OPERATORS[operatorId];
  const primaryId = op.primaryOptions[0];
  const primarySpec = WEAPONS[primaryId];
  const secSpec = WEAPONS[op.secondaryWeapon];
  const knifeSpec = WEAPONS.knife_karambit;
  return {
    operatorId,
    primaryLoadout: {
      weaponId: primaryId,
      ...primarySpec.defaultAttachments,
    },
    secondaryLoadout: {
      weaponId: op.secondaryWeapon,
      optic: secSpec.defaultAttachments.optic,
      barrel: op.secondarySuppressedDefault ? 'suppressor' : secSpec.defaultAttachments.barrel,
      grip: secSpec.defaultAttachments.grip,
    },
    knifeLoadout: {
      weaponId: 'knife_karambit',
      ...knifeSpec.defaultAttachments,
    },
    activeSlot: 'primary',
    secondaryGadget: op.secondaryGadgetOptions[0],
  };
}
