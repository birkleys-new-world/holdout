// All tuning data lives here. The simulation never hard-codes balance numbers elsewhere.
export const TICK = 1 / 60;
/** Lying down: how far you go forward with it, how far ahead of you your hips then lie (metres), and how fast it goes, down and up (per second). */
export const LIE = { far: 0.55, ahead: 0.25, down: 0.85, up: 0.8 };
/** Dead zombies: the smell they leave and what can be done about them (gore.ts). */
export const GORE = {
  /** Most kept. Past it the weakest go first, and of those the oldest. Stains within `merge` metres run into one, up to `most`. */
  bodies: 60, stains: 80, merge: 1.2, most: 2,
  /** What each way of dying leaves: on the body (0..1) and on the ground. quiet: a takedown. torn: blown apart or a limb off. burnt: next to nothing. */
  quiet: { body: 0.25, stain: 0.15 }, kill: { body: 1, stain: 0.6 }, torn: { body: 1, stain: 1 }, burnt: { body: 0.03, stain: 0 },
  /** Smell: a body counts `body` times its blood, a stain its strength. Those within `cluster` metres add up, and carry base + k * sqrt(sum) metres
   *  in still dry air, never over `max`. Under `faint` there is nothing to speak of. */
  body: 1.4, cluster: 6, base: 3, k: 7, max: 45, faint: 0.1,
  /** Seconds for a full body or a 1.0 stain to lose all its smell (a lone takedown: about 90 s). wash: how many times faster again in full rain, outdoors. */
  life: 360, wash: 6,
  /** Zombies. Each `every` seconds one in reach goes to look with these odds, so they trickle in. hold: seconds it makes for the spot before thinking again;
   *  give: seconds before it gives up getting there; near: metres that count as there; linger: seconds nosing about within `nose` metres; sated: seconds that spot means nothing to it after. */
  every: 2, odds: 0.2, hold: 12, give: 60, near: 2.2, linger: 12, nose: 2, sated: 150,
  /** Dragging. rope: metres behind you. walk: share of walking pace. lose: further than this and you have let go. trail: metres between smears, and the strength of each. */
  haul: { rope: 0.7, walk: 0.6, lose: 2.5, trail: 2.5, smear: 0.12 },
  /** Burning. time: seconds to set it. secs: how long it burns. pile: one can lights every body this close, and takes the stains with it, leaving `left` of each. douse: seconds of full rain that put it out. */
  burn: { time: 2, secs: 15, pile: 1.5, left: 0.15, douse: 3 },
  /** "Why they are coming": players this near a zombie that sets off are told, after `gather` seconds of counting, and not about the same thing within `place` metres again for `again` seconds. */
  why: { near: 45, gather: 1, again: 15, place: 8 },
};
export const CELL = 0.5;        // metres per grid cell
export const GRID = 1024;       // cells per side: 512 m
export const BOUND = 248;       // players and zombies stay inside this, metres
export const HALF = GRID / 2;
/** Global cell index = (cz + SH) * STRIDE + cx + SH: room for an endless map (about 2000 km a side). */
export const STRIDE = 1 << 22, SH = 1 << 21;
export const ROW_H = 0.48;      // wall block height
export const ROWS = 5;

export type Mat = 'brick' | 'drywall' | 'wood' | 'concrete' | 'metal' | 'glass' | 'fabric' | 'siding' | 'sandbag';

/** hp: structural health of one block. pen: bullet energy needed to pass through. */
export const MATERIALS: Record<Mat, { hp: number; pen: number; density: number; hard: boolean }> = {
  brick:    { hp: 170, pen: 62,  density: 1800, hard: true },
  concrete: { hp: 280, pen: 95,  density: 2300, hard: true },
  drywall:  { hp: 48,  pen: 8,   density: 500,  hard: false },
  wood:     { hp: 70,  pen: 15,  density: 600,  hard: false },
  metal:    { hp: 300, pen: 48,  density: 2500, hard: true },
  glass:    { hp: 4,   pen: 1,   density: 1500, hard: false },
  fabric:   { hp: 60,  pen: 10,  density: 250,  hard: false },
  siding:   { hp: 85,  pen: 17,  density: 600,  hard: false },
  sandbag:  { hp: 420, pen: 120, density: 1600, hard: false },
};

export type FireMode = 'SEMI' | 'AUTO' | 'PUMP' | 'BOLT';
export type GunId = 'pistol' | 'shotgun' | 'carbine' | 'smg' | 'rifle' | 'revolver' | 'dbl' | 'ak' | 'lmg'
  | 'sawn' | 'mosin' | 'obrez' | 'svt' | 'saiga9' | 'saiga' | 'auto12' | 'aksu' | 'ak12' | 'rpk' | 'svd' | 'vss' | 'hands';
export type AmmoId = 'pistolMag' | 'smgMag' | 'rifleMag' | 'akMag' | 'lmgBox' | 'shells' | 'r308' | 'r357' | 'valMag';
export type BigMag = 'pistolMagX' | 'smgMagX' | 'rifleMagX' | 'akMagX';
/** Things that fit on a gun. Each gun lists the ones it takes in `rails`. */
export type AttId = 'suppressor' | 'reddot' | 'foregrip' | 'gunlight';
/** How good a gun is, and so where it turns up. 1 crude: farms and village houses. 2 civilian: towns and shops. 3 service: police. 4 military. */
export type Tier = 1 | 2 | 3 | 4;
export const TIERS: Record<Tier, string> = { 1: 'Crude', 2: 'Civilian', 3: 'Service', 4: 'Military' };
export interface WeaponDef {
  id: GunId;
  tier: Tier;
  /** What it is good for, in a few words, for the pack and the shooting range. */
  job: string;
  /** How readily it jams next to a sound service weapon (1). */
  fault: number;
  /** Has a scope to look through (Y). */
  scope?: boolean;
  /** Suppressed as it is built: a muffled shot and hardly any flash. */
  quiet?: boolean;
  /** Inventory item this gun feeds from. */
  ammo: AmmoId;
  /** The bigger magazine it also takes, and how much that holds. */
  bigMag?: BigMag; big?: number;
  rails: AttId[];
  /** Rounds go straight into the chambers and stay there when fired: a revolver, a break-open shotgun. */
  cyl?: boolean;
  /** Has a bipod: far steadier crouched or lying down. */
  bipod?: boolean;
  side: boolean;        // sidearm slot
  name: string;
  feed: 'mag' | 'tube';
  modes: FireMode[];
  rpm: number;
  capacity: number;
  muzzleVel: number;
  damage: number;
  pellets: number;
  pen: number;          // penetration energy
  structural: number;   // damage to blocks
  impulse: number;      // knock-back per projectile (N·s, exaggerated from real life)
  spread: number;       // radians, shouldered
  recoilPitch: number;
  recoilYaw: number;
  turnRate: number;     // rad/s: heavier guns swing slower
  weight: number;       // movement multiplier
  noise: number;        // metres
  shake: number;        // screen punch per shot, metres of camera movement
  barrel: number;       // body centre to muzzle, metres
  t: { out: number; stow: number; in: number; rack: number; shell: number; pump: number; swap: number };
}

export const WEAPONS: WeaponDef[] = [
  { id: 'carbine', tier: 4, job: 'All-round rifle', fault: 0.9, ammo: 'rifleMag', bigMag: 'rifleMagX', big: 60, rails: ['suppressor', 'reddot', 'foregrip', 'gunlight'], side: false, name: 'AK-74M', feed: 'mag', modes: ['SEMI', 'AUTO'], rpm: 780, capacity: 30,
    muzzleVel: 880, damage: 46, pellets: 1, pen: 55, structural: 24, impulse: 44, spread: 0.0055,
    recoilPitch: 0.011, recoilYaw: 0.013, turnRate: 10, weight: 0.94, noise: 48, shake: 0.1, barrel: 0.92,
    t: { out: 0.5, stow: 0.55, in: 0.65, rack: 0.4, shell: 0, pump: 0, swap: 0.6 } },
  { id: 'shotgun', tier: 2, job: 'Rooms and doorways', fault: 1.2, ammo: 'shells', rails: ['reddot', 'gunlight'], side: false, name: 'MP-133 Shotgun', feed: 'tube', modes: ['PUMP'], rpm: 400, capacity: 6,
    muzzleVel: 400, damage: 24, pellets: 9, pen: 17, structural: 15, impulse: 30, spread: 0.042,
    recoilPitch: 0.05, recoilYaw: 0.035, turnRate: 8.5, weight: 0.92, noise: 46, shake: 0.26, barrel: 1.0,
    t: { out: 0.3, stow: 0, in: 0, rack: 0.5, shell: 0.52, pump: 0.52, swap: 0.65 } },
  { id: 'pistol', tier: 3, job: 'Backup', fault: 1, ammo: 'pistolMag', bigMag: 'pistolMagX', big: 30, rails: ['suppressor', 'reddot', 'gunlight'], side: true, name: 'Grach Pistol', feed: 'mag', modes: ['SEMI'], rpm: 420, capacity: 15,
    muzzleVel: 380, damage: 33, pellets: 1, pen: 20, structural: 12, impulse: 32, spread: 0.011,
    recoilPitch: 0.024, recoilYaw: 0.018, turnRate: 15, weight: 1, noise: 34, shake: 0.045, barrel: 0.72,
    t: { out: 0.32, stow: 0.45, in: 0.5, rack: 0.32, shell: 0, pump: 0, swap: 0.35 } },
  { id: 'smg', tier: 3, job: 'Tight indoor spaces', fault: 1, ammo: 'smgMag', bigMag: 'smgMagX', big: 50, rails: ['suppressor', 'reddot', 'foregrip', 'gunlight'], side: false, name: 'Vityaz SMG', feed: 'mag', modes: ['AUTO', 'SEMI'], rpm: 800, capacity: 30,
    muzzleVel: 400, damage: 31, pellets: 1, pen: 20, structural: 11, impulse: 26, spread: 0.009,
    recoilPitch: 0.0065, recoilYaw: 0.009, turnRate: 12.5, weight: 0.98, noise: 34, shake: 0.05, barrel: 0.78,
    t: { out: 0.42, stow: 0.5, in: 0.58, rack: 0.4, shell: 0, pump: 0, swap: 0.5 } },
  { id: 'rifle', tier: 2, job: 'Long range', fault: 1.2, scope: true, ammo: 'r308', rails: ['suppressor'], side: false, name: 'Hunting Rifle', feed: 'tube', modes: ['BOLT'], rpm: 300, capacity: 5,
    muzzleVel: 820, damage: 150, pellets: 1, pen: 115, structural: 60, impulse: 130, spread: 0.0022,
    recoilPitch: 0.055, recoilYaw: 0.025, turnRate: 7.5, weight: 0.92, noise: 52, shake: 0.34, barrel: 1.08,
    t: { out: 0.35, stow: 0, in: 0, rack: 0.55, shell: 0.5, pump: 0.95, swap: 0.7 } },
  { id: 'revolver', tier: 2, job: 'Backup that never jams', fault: 1, ammo: 'r357', rails: ['reddot'], cyl: true, side: true, name: '.357 Revolver', feed: 'tube', modes: ['SEMI'], rpm: 170, capacity: 5,
    muzzleVel: 430, damage: 80, pellets: 1, pen: 44, structural: 26, impulse: 70, spread: 0.01,
    recoilPitch: 0.052, recoilYaw: 0.03, turnRate: 14, weight: 1, noise: 42, shake: 0.13, barrel: 0.74,
    t: { out: 0.5, stow: 0, in: 0, rack: 0.4, shell: 0.36, pump: 0, swap: 0.4 } },
  { id: 'dbl', tier: 1, job: 'Two big shots up close', fault: 1, ammo: 'shells', rails: [], cyl: true, side: false, name: 'Double Barrel', feed: 'tube', modes: ['SEMI'], rpm: 320, capacity: 1,
    muzzleVel: 400, damage: 28, pellets: 10, pen: 17, structural: 18, impulse: 34, spread: 0.058,
    recoilPitch: 0.062, recoilYaw: 0.04, turnRate: 10.5, weight: 0.97, noise: 48, shake: 0.3, barrel: 0.9,
    t: { out: 0.5, stow: 0, in: 0, rack: 0.4, shell: 0.42, pump: 0, swap: 0.55 } },
  { id: 'ak', tier: 3, job: 'Hits hard, runs dirty', fault: 0.7, ammo: 'akMag', bigMag: 'akMagX', big: 45, rails: ['suppressor', 'reddot', 'foregrip', 'gunlight'], side: false, name: 'AKM', feed: 'mag', modes: ['AUTO', 'SEMI'], rpm: 600, capacity: 30,
    muzzleVel: 715, damage: 58, pellets: 1, pen: 72, structural: 34, impulse: 58, spread: 0.0085,
    recoilPitch: 0.019, recoilYaw: 0.021, turnRate: 9, weight: 0.93, noise: 52, shake: 0.14, barrel: 0.94,
    t: { out: 0.55, stow: 0.55, in: 0.75, rack: 0.45, shell: 0, pump: 0, swap: 0.65 } },
  { id: 'lmg', tier: 4, job: 'Holding a crowd off', fault: 0.9, ammo: 'lmgBox', rails: ['reddot', 'gunlight'], bipod: true, side: false, name: 'PKM Machine Gun', feed: 'mag', modes: ['AUTO'], rpm: 760, capacity: 100,
    muzzleVel: 900, damage: 48, pellets: 1, pen: 58, structural: 26, impulse: 48, spread: 0.011,
    recoilPitch: 0.017, recoilYaw: 0.022, turnRate: 6, weight: 0.8, noise: 54, shake: 0.11, barrel: 1.08,
    t: { out: 1.1, stow: 0.9, in: 1.9, rack: 0.8, shell: 0, pump: 0, swap: 1.1 } },
  // Tier 1, crude: what was over the stove or cut down in a shed.
  { id: 'sawn', tier: 1, job: 'One doorway, then run', fault: 1, ammo: 'shells', cyl: true, rails: [], side: true, name: 'Sawn-off Shotgun', feed: 'tube', modes: ['SEMI'], rpm: 340, capacity: 1,
    muzzleVel: 360, damage: 24, pellets: 10, pen: 14, structural: 16, impulse: 38, spread: 0.11,
    recoilPitch: 0.085, recoilYaw: 0.06, turnRate: 14, weight: 1, noise: 50, shake: 0.36, barrel: 0.72,
    t: { out: 0.5, stow: 0, in: 0, rack: 0.4, shell: 0.42, pump: 0, swap: 0.38 } },
  { id: 'mosin', tier: 1, job: 'Slow shots at long range', fault: 2.2, ammo: 'r308', rails: [], side: false, name: 'Old Mosin Rifle', feed: 'tube', modes: ['BOLT'], rpm: 300, capacity: 4,
    muzzleVel: 780, damage: 125, pellets: 1, pen: 105, structural: 52, impulse: 120, spread: 0.0065,
    recoilPitch: 0.066, recoilYaw: 0.032, turnRate: 6.4, weight: 0.91, noise: 54, shake: 0.36, barrel: 1.16,
    t: { out: 0.4, stow: 0, in: 0, rack: 0.75, shell: 0.68, pump: 1.3, swap: 0.9 } },
  { id: 'obrez', tier: 1, job: 'Last resort', fault: 2.6, ammo: 'r308', rails: [], side: true, name: 'Sawn-off Mosin', feed: 'tube', modes: ['BOLT'], rpm: 300, capacity: 4,
    muzzleVel: 560, damage: 88, pellets: 1, pen: 58, structural: 36, impulse: 90, spread: 0.034,
    recoilPitch: 0.1, recoilYaw: 0.07, turnRate: 12.5, weight: 1, noise: 57, shake: 0.42, barrel: 0.74,
    t: { out: 0.4, stow: 0, in: 0, rack: 0.7, shell: 0.68, pump: 1.25, swap: 0.45 } },
  // Tier 2, civilian: bought over a counter with a licence.
  { id: 'svt', tier: 2, job: 'Quick shots at range', fault: 1.8, ammo: 'r308', rails: [], side: false, name: 'SVT-40 Rifle', feed: 'tube', modes: ['SEMI'], rpm: 240, capacity: 9,
    muzzleVel: 800, damage: 105, pellets: 1, pen: 98, structural: 46, impulse: 105, spread: 0.0055,
    recoilPitch: 0.048, recoilYaw: 0.03, turnRate: 7, weight: 0.91, noise: 54, shake: 0.28, barrel: 1.12,
    t: { out: 0.4, stow: 0, in: 0, rack: 0.6, shell: 0.5, pump: 0, swap: 0.8 } },
  { id: 'saiga9', tier: 2, job: 'Light and easy indoors', fault: 1.3, ammo: 'smgMag', bigMag: 'smgMagX', big: 50, rails: ['suppressor', 'reddot', 'gunlight'], side: false, name: 'Saiga-9 Carbine', feed: 'mag', modes: ['SEMI'], rpm: 380, capacity: 30,
    muzzleVel: 420, damage: 31, pellets: 1, pen: 21, structural: 11, impulse: 26, spread: 0.0075,
    recoilPitch: 0.008, recoilYaw: 0.009, turnRate: 11.5, weight: 0.97, noise: 36, shake: 0.05, barrel: 0.86,
    t: { out: 0.48, stow: 0.52, in: 0.66, rack: 0.45, shell: 0, pump: 0, swap: 0.55 } },
  { id: 'saiga', tier: 2, job: 'Steady single shots', fault: 1.1, ammo: 'akMag', bigMag: 'akMagX', big: 45, rails: ['reddot', 'gunlight'], side: false, name: 'Saiga Hunting Carbine', feed: 'mag', modes: ['SEMI'], rpm: 330, capacity: 30,
    muzzleVel: 700, damage: 55, pellets: 1, pen: 68, structural: 32, impulse: 56, spread: 0.007,
    recoilPitch: 0.022, recoilYaw: 0.018, turnRate: 8.6, weight: 0.93, noise: 52, shake: 0.15, barrel: 0.98,
    t: { out: 0.6, stow: 0.58, in: 0.82, rack: 0.5, shell: 0, pump: 0, swap: 0.7 } },
  // Tier 3, service: police stations.
  { id: 'auto12', tier: 3, job: 'Clearing rooms fast', fault: 1.2, ammo: 'shells', rails: ['reddot', 'gunlight'], side: false, name: 'MP-155 Shotgun', feed: 'tube', modes: ['SEMI'], rpm: 230, capacity: 7,
    muzzleVel: 400, damage: 23, pellets: 9, pen: 17, structural: 15, impulse: 29, spread: 0.038,
    recoilPitch: 0.042, recoilYaw: 0.03, turnRate: 8.2, weight: 0.91, noise: 47, shake: 0.24, barrel: 1.04,
    t: { out: 0.3, stow: 0, in: 0, rack: 0.45, shell: 0.44, pump: 0, swap: 0.65 } },
  { id: 'aksu', tier: 3, job: 'Short rifle for indoors', fault: 1.2, ammo: 'rifleMag', bigMag: 'rifleMagX', big: 60, rails: ['suppressor', 'reddot', 'gunlight'], side: false, name: 'AKS-74U', feed: 'mag', modes: ['AUTO', 'SEMI'], rpm: 690, capacity: 30,
    muzzleVel: 735, damage: 41, pellets: 1, pen: 46, structural: 21, impulse: 40, spread: 0.0115,
    recoilPitch: 0.0135, recoilYaw: 0.017, turnRate: 12, weight: 0.97, noise: 50, shake: 0.11, barrel: 0.78,
    t: { out: 0.48, stow: 0.52, in: 0.62, rack: 0.4, shell: 0, pump: 0, swap: 0.5 } },
  // Tier 4, military: bases, depots and airdrops.
  { id: 'ak12', tier: 4, job: 'The best all-round rifle', fault: 0.6, ammo: 'rifleMag', bigMag: 'rifleMagX', big: 60, rails: ['suppressor', 'reddot', 'foregrip', 'gunlight'], side: false, name: 'AK-12', feed: 'mag', modes: ['SEMI', 'AUTO'], rpm: 700, capacity: 30,
    muzzleVel: 900, damage: 48, pellets: 1, pen: 57, structural: 25, impulse: 45, spread: 0.004,
    recoilPitch: 0.0085, recoilYaw: 0.0095, turnRate: 10.8, weight: 0.95, noise: 48, shake: 0.085, barrel: 0.92,
    t: { out: 0.42, stow: 0.5, in: 0.55, rack: 0.34, shell: 0, pump: 0, swap: 0.52 } },
  { id: 'rpk', tier: 4, job: 'Long bursts on the move', fault: 0.8, ammo: 'rifleMag', bigMag: 'rifleMagX', big: 60, bipod: true, rails: ['reddot', 'gunlight'], side: false, name: 'RPK-74', feed: 'mag', modes: ['AUTO', 'SEMI'], rpm: 620, capacity: 30,
    muzzleVel: 960, damage: 49, pellets: 1, pen: 60, structural: 26, impulse: 46, spread: 0.006,
    recoilPitch: 0.0095, recoilYaw: 0.012, turnRate: 7.8, weight: 0.88, noise: 50, shake: 0.09, barrel: 1.06,
    t: { out: 0.55, stow: 0.58, in: 0.72, rack: 0.45, shell: 0, pump: 0, swap: 0.8 } },
  { id: 'svd', tier: 4, job: 'The longest shots', fault: 0.8, ammo: 'r308', scope: true, rails: ['suppressor'], side: false, name: 'SVD Dragunov', feed: 'tube', modes: ['SEMI'], rpm: 200, capacity: 9,
    muzzleVel: 830, damage: 140, pellets: 1, pen: 118, structural: 58, impulse: 125, spread: 0.0016,
    recoilPitch: 0.04, recoilYaw: 0.02, turnRate: 7.2, weight: 0.91, noise: 53, shake: 0.28, barrel: 1.14,
    t: { out: 0.38, stow: 0, in: 0, rack: 0.5, shell: 0.42, pump: 0, swap: 0.75 } },
  { id: 'vss', tier: 4, job: 'Killing quietly', fault: 0.9, ammo: 'valMag', scope: true, quiet: true, rails: ['reddot', 'gunlight'], side: false, name: 'VSS Vintorez', feed: 'mag', modes: ['SEMI', 'AUTO'], rpm: 680, capacity: 20,
    muzzleVel: 290, damage: 62, pellets: 1, pen: 60, structural: 26, impulse: 50, spread: 0.0045,
    recoilPitch: 0.012, recoilYaw: 0.012, turnRate: 10.5, weight: 0.96, noise: 13, shake: 0.08, barrel: 0.96,
    t: { out: 0.46, stow: 0.5, in: 0.62, rack: 0.4, shell: 0, pump: 0, swap: 0.55 } },
];

/** A big bang: buckshot or a full-power round. A larger flash and a harder kick. */
export const heavy = (d: WeaponDef) => d.pellets > 1 || d.damage >= 80;

/** What each attachment does. Suppressor: noise is the share of the sound that is left when new, worn when nearly burned out;
 *  shots: how many it lasts on each gun; long: metres added to the barrel. Red dot, foregrip and weapon light: multipliers. */
export const ATTACH = {
  suppressor: { noise: 0.28, worn: 0.5, recoil: 0.88, turn: 0.93, long: 0.16, shots: { pistol: 255, smg: 330, carbine: 225, ak: 180, rifle: 60, saiga9: 330, aksu: 170, ak12: 240, svd: 70 } as Partial<Record<GunId, number>> },
  reddot: { spread: 0.65, aim: 1.4, turn: 0.5 }, // spread and turn: only while aiming; aim: how fast it comes up
  foregrip: { recoil: 0.66, sway: 0.75 },
  gunlight: { range: 46, angle: 0.62, seen: 21 }, // seen: metres from which zombies spot it (17 for the plain torch)
  bigMag: { turn: 0.92 },
};

/** Nothing in hand. Trigger shoves instead. */
export const HANDS: WeaponDef = { id: 'hands', tier: 1, job: '', fault: 1, ammo: 'pistolMag', rails: [], side: true, name: 'Empty hands', feed: 'mag', modes: ['SEMI'], rpm: 60, capacity: 0,
  muzzleVel: 0, damage: 0, pellets: 0, pen: 0, structural: 0, impulse: 0, spread: 0, recoilPitch: 0, recoilYaw: 0, turnRate: 16, weight: 1, noise: 0, shake: 0, barrel: 0.45,
  t: { out: 0, stow: 0, in: 0, rack: 0, shell: 0, pump: 0, swap: 0.3 } };

export const PLAYER = {
  radius: 0.27, hp: 100, stamina: 100,
  walk: 3.1, sprint: 5.1, ads: 1.75, crouch: 1.45, slow: 1.3, prone: 0.6,
  // Momentum, m/s². Walking is quick to start and stop; a sprint takes a moment to build, and a planted step or two to stop or turn back from.
  accel: 14, decel: 18, sprintAccel: 5.5, sprintDecel: 12,
  lean: 0.42, leanCrouch: 0.34, // how far the head moves out to the side
  eye: 1.6, eyeCrouch: 0.85, eyeProne: 0.4, gunY: 1.38, gunYCrouch: 0.88, gunYProne: 0.3,
};

export type ZType = 'walker' | 'runner' | 'brute' | 'screamer' | 'crawler' | 'armored' | 'butcher';
/** The ones that break walls, shrug off shoves and can't climb through windows. */
export const isBig = (t: ZType) => t === 'brute' || t === 'butcher';
export const ZOMBIES: Record<ZType, {
  hp: number; head: number; limb: number; speed: [number, number]; scale: number;
  dmg: number; reach: number; structure: number; mass: number; attack: number;
}> = {
  walker: { hp: 125, head: 30, limb: 50,  speed: [0.95, 1.7], scale: 1,    dmg: 11, reach: 1.0,  structure: 13, mass: 75,  attack: 1.0 },
  runner: { hp: 85,  head: 28, limb: 38,  speed: [3.6, 4.4],  scale: 0.96, dmg: 8,  reach: 1.0,  structure: 8,  mass: 62,  attack: 0.7 },
  brute:  { hp: 900, head: 170, limb: 340, speed: [1.25, 1.5], scale: 1.32, dmg: 32, reach: 1.35, structure: 75, mass: 230, attack: 1.35 },
  screamer: { hp: 75, head: 25, limb: 34, speed: [1.5, 1.9],  scale: 1.04, dmg: 5,  reach: 1.0,  structure: 5,  mass: 58,  attack: 2.0 },
  crawler:  { hp: 80, head: 28, limb: 40, speed: [2.3, 2.8],  scale: 0.95, dmg: 10, reach: 1.05, structure: 9,  mass: 60,  attack: 0.8 },
  armored:  { hp: 170, head: 30, limb: 60, speed: [0.95, 1.3], scale: 1.05, dmg: 14, reach: 1.0, structure: 18, mass: 110, attack: 1.05 },
  butcher:  { hp: 2300, head: 420, limb: 800, speed: [2.2, 2.3], scale: 1.42, dmg: 42, reach: 1.5, structure: 110, mass: 290, attack: 1.25 }, // only one, and only for its mission (missions.ts)
};

/** The scream: how close it wants you, how far it carries, how near the others must be to go into a frenzy, for how long and how fast, and seconds between screams. */
export const SCREAM = { sight: 20, stand: 9, carry: 45, frenzy: 22, time: 8, speed: 1.35, every: 15 };
/** Riot gear on the armoured ones. thru: how much of a hit gets past it; heavy: the same for hits of 100 or more (the hunting rifle); blast: for explosions. */
export const ARMOR = { helmet: 100, vest: 260, thru: 0.12, heavy: 0.6, blast: 0.5 };

/** The base dog (dog.ts). Metres and seconds. */
export const DOG = {
  hp: 70, heal: 0.2,        // walkers hit for about a dozen; it mends slowly while the house is quiet
  looks: 6,                 // coats the screen can draw
  chance: 1 / 3, away: 110, // strays: one later tile in three, and on the first tile this far from the start
  whine: [9, 17], callsTo: 40, // a stray calls this often when someone is this close
  heel: 1.4, trot: 2, speed: 5.6, rope: 14, car: 6, // following on the rope; further than `rope` and it slips
  stroll: 0.8,              // its pace about the house
  near: 16, far: 34,        // anything within `near` is barked at; things that are coming, within `far` (weather shortens it)
  gap: 4, grow: 1.8, mostGap: 24, fresh: 5, calm: 6, breath: 0.8, // bouts: first gap, how it stretches, its longest; a newcomer can bring the next one forward; quiet this long and it forgets
  alarmGap: 1.6,            // inside the house it does not let up
  barkNoise: 22, alarmNoise: 30, // it can be heard, by them too
  hushFor: 60,
  lunge: 8,                 // how close one has to be to go for a dog on the rope
};

// Rapier collision groups: membership in the high 16 bits, filter in the low 16.
export const G = { WORLD: 1, PLAYER: 2, ZOMBIE: 4, PROP: 8, DEBRIS: 16, RAGDOLL: 32, NADE: 64, OPAQUE: 128, /** the slope under a staircase: people walk it flat (floors.ts), loose things roll down it */ RAMP: 256 };
export const groups = (member: number, filter: number) => ((member << 16) | filter) >>> 0;
export const GROUPS = {
  world: groups(G.WORLD, 0xffff),
  wall: groups(G.WORLD | G.OPAQUE, 0xffff),
  doorOpen: groups(G.WORLD | G.OPAQUE, 0xffff & ~(G.PLAYER | G.ZOMBIE)),
  player: groups(G.PLAYER, G.WORLD | G.ZOMBIE | G.PROP),
  zombie: groups(G.ZOMBIE, G.WORLD | G.PLAYER | G.ZOMBIE | G.PROP),
  prop: groups(G.PROP, 0xffff),

  ramp: groups(G.RAMP, G.PROP | G.DEBRIS | G.RAGDOLL | G.NADE),
  debris: groups(G.DEBRIS, G.WORLD | G.DEBRIS | G.PROP | G.RAMP),
  ragdoll: groups(G.RAGDOLL, G.WORLD | G.PROP | G.RAMP),
  nade: groups(G.NADE, G.WORLD | G.PROP | G.ZOMBIE | G.RAMP),
  qBullet: groups(0xffff, G.WORLD | G.PROP),
  qSight: groups(0xffff, G.OPAQUE),
  qMove: groups(G.PLAYER, G.WORLD | G.ZOMBIE | G.PROP),
};

export const weapon = (id: GunId) => WEAPONS.find(w => w.id === id)!;

/** What full dark does to the dead, blended in by Sim.nightPower: every number is a multiplier, except memory. */
export const NIGHT = {
  ease: 12, fade: 14,  // seconds they take to get there after nightfall, and to lose it again before dawn
  speed: { walker: 2.5, runner: 1, brute: 2.4, screamer: 1.9, crawler: 1.3, armored: 2.8, butcher: 1.5 } as Record<ZType, number>, // while after someone or something
  dmg: 1.6, structure: 1.7, taken: 0.6, hear: 1.35, sight: 1.15,
  memory: [9, 30] as [number, number], // seconds without a sight of you before they give up, by day and in the dark
};
/** How many dead there are and where, and how they get about when nobody is near. */
export const DEAD = {
  /** How crowded it is against what the map generator puts down: `near` within from metres of the start, 1 at mid, `far` from out on. */
  near: 0.45, from: 70, mid: 250, far: 1.8, out: 1000,
  /** And by kind of place: open country, lone huts and camps, everywhere else that is built. */
  wild: 0.55, lone: 0.12, built: 1,
  /** Share of them that is there on day n: the world fills up over the first week. */
  fill: (n: number) => Math.min(1, 0.5 + 0.08 * (n - 1)),
  /** Newcomers each morning: at most this many, this far from every player and base, and only where there is room under `fill`. */
  arrive: (n: number) => Math.min(60, 16 + 4 * n), away: 130,
  /** How far off the idle ones still answer a radio, an alarm or a falling crate, in metres. */
  call: 180,
  /** Walking while out of sight: share of their own pace. wait: seconds to find the way out of a building. */
  pace: 0.55, wait: 5,
};

/** The day/night cycle, in seconds. Days shrink, nights grow, the dead get nastier. n is the day number, from 1. */
export const CYCLE = {
  day: (n: number) => n === 1 ? 330 : Math.max(150, 310 - 20 * (n - 1)),
  night: (n: number) => Math.min(240, 110 + 12 * (n - 1)),
  // Shares of the newcomers; the rest are walkers.
  runners: (n: number) => n < 2 ? 0 : Math.min(0.35, 0.05 + 0.035 * n),
  crawlers: (n: number) => n < 2 ? 0 : Math.min(0.14, 0.02 * n),
  brutes: (n: number) => n < 3 ? 0 : Math.min(0.06, 0.01 * n),
  screamers: (n: number) => n < 3 ? 0 : 0.03,
  armored: (n: number) => n < 4 ? 0 : Math.min(0.08, 0.01 * n),
  warn: 45,        // dusk warning
};

/** What storage holds, in kilos. Furniture you find is small; what you build is not. Anything not listed holds `other`. */
export const STORE = {
  holds: { closet: 90, shelving: 60, gunrack: 70, ammochest: 60, medchest: 30, bench: 40, trunk: 60 } as Record<string, number>, other: 20,
  free: ['bag', 'airdrop', 'body'], // never full
  crush: 60, reach: 1.3, // damage a second from a brute that close to built storage, and how close that is
};
/** The operating stretcher. need: what it takes from the medical cabinet, the other stores or a pack. time: seconds alone; a friend doing it is quicker (share). */
export const SURGERY = { time: 9, helped: 0.55, hp: 100, numb: 60 };
/** Sleep and tiredness. Everything is in hours of the game's clock unless it says seconds. */
export const SLEEP = {
  /** Awake this long before you feel it, and this long until it is at its worst. */
  fresh: 18, spent: 40,
  /** At its worst: share of speed lost, and how much more the aim sways and spreads. */
  slow: 0.16, sway: 0.9, spread: 0.35,
  /** Well rested: hours it lasts after a full sleep in a good bed, and the steadier aim. */
  rested: 12, steady: 0.25,
  /** Hours of sleep that take you from spent to fresh, in a hammock with nothing around it = 1. */
  need: 8, quality: { hammock: 0.85, bed: 1.1 }, comfort: { heater: 0.12, lamp: 0.05, radioset: 0.05 },
  /** How much faster time goes: everyone asleep, and when only some are (times the share asleep). */
  all: 10, some: 3,
  /** Seconds to lie down, to get up, and with a clouded head after being woken. */
  lie: 2, up: 0.9, groggy: 4,
  /** Metres a sleeper hears an ordinary racket (breaking wood), fresh and spent. A shot carries three times as far. */
  ear: 20, earSpent: 10,
  /** A dead one this near that is after something puts the clock back to real time. Further off, one on its way somewhere keeps up with the clock, to at most `hurry` times its pace. */
  danger: 20, hurry: 4,
  /** Share of a game hour: how many of the dead near a dark, quiet, shut house find it; what gives you away multiplies that. from: how far off they are drawn from. */
  visit: { hourly: 0.15, from: 60, open: 3, noise: 2, light: 1.5, blood: 1.5 },
  /** On the bed: half the length of a lying body, and how high the head is. cosy: how near a stove or lamp must be. search: cells looked through for ways in. */
  body: 0.7, head: 0.75, cosy: 5, search: 4000,
};
