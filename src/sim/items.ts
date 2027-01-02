// Items, carrying and loot. Everything here is plain data so it can be synced in co-op.
import { ATTACH, weapon, type AmmoId, type AttId, type BigMag, type GunId, type WeaponDef } from './config.ts';
import { Rng } from './rng.ts';

export type ItemId = AmmoId | BigMag | AttId | 'splint' | 'pills' | 'bandage' | 'medkit' | 'frag' | 'plank' | 'vest1' | 'vest2' | 'pack1' | 'pack2' | 'pack3' | 'gun'
  | 'nails' | 'scrap' | 'cloth' | 'plate' | 'benchkit' | 'sandbag' | 'wire' | 'spikes' | 'cans' | 'fuel' | 'generator' | 'flood' | 'rope' | 'knife' | 'machete' | 'bat' | 'axe' | 'bottle' | 'molotov' | 'battery' | 'tire' | 'keys' | 'flatkey' | 'surgkit' | 'antibiotics' | 'morphine'
  // things for the base: furniture that holds things (StoreKind), then the rest (builds.ts)
  | StoreKind | 'barrier' | 'hesco' | 'toolwall' | 'machines' | 'stretcher' | 'hammock' | 'bed' | 'heater' | 'lamp' | 'radioset' | 'muffler';
/** Storage you build yourself. Each is an item to carry, a thing to place and a kind of container, all by the same name. */
export const STORE_KINDS = ['closet', 'shelving', 'gunrack', 'ammochest', 'medchest'] as const;
export type StoreKind = typeof STORE_KINDS[number];
/** mag: rounds in the inserted magazine (null = none) or in the tube. */
export interface Gun {
  def: WeaponDef; mag: number | null; chamber: boolean; mode: number;
  /** What is fitted; life left in the suppressor, 100 when new; whether the magazine in it is the bigger kind. */
  att: AttId[]; can: number; big: boolean;
  /** Dirt from firing, 0 clean to 100 filthy, and what is jammed (see upkeep.ts). */
  dirt: number; jam: number;
}
export interface Item { uid: number; id: ItemId; n: number; rounds?: number; dura?: number; gun?: Gun; /** of a flat key: the door it fits, as its cell, and what the tag says */ door?: number; tag?: string }
export interface ItemDef { name: string; kg: number; stack: number; kind: 'ammo' | 'med' | 'gear' | 'tool' | 'gun' | 'mat' | 'build' | 'att'; mag?: GunId; big?: boolean }

export const ITEMS: Record<ItemId, ItemDef> = {
  pistolMag: { name: 'Pistol magazine', kg: 0.35, stack: 1, kind: 'ammo', mag: 'pistol' },
  smgMag: { name: 'SMG magazine', kg: 0.55, stack: 1, kind: 'ammo', mag: 'smg' },
  rifleMag: { name: '5.45 magazine', kg: 0.5, stack: 1, kind: 'ammo', mag: 'carbine' },
  akMag: { name: '7.62 AK magazine', kg: 0.8, stack: 1, kind: 'ammo', mag: 'ak' },
  lmgBox: { name: 'PKM ammo box', kg: 2.8, stack: 1, kind: 'ammo', mag: 'lmg' },
  pistolMagX: { name: 'Extended pistol magazine', kg: 0.6, stack: 1, kind: 'ammo', mag: 'pistol', big: true },
  smgMagX: { name: 'SMG drum', kg: 1, stack: 1, kind: 'ammo', mag: 'smg', big: true },
  rifleMagX: { name: '5.45 drum', kg: 1.1, stack: 1, kind: 'ammo', mag: 'carbine', big: true },
  akMagX: { name: 'Extended 7.62 AK magazine', kg: 1.2, stack: 1, kind: 'ammo', mag: 'ak', big: true },
  valMag: { name: 'VSS magazine', kg: 0.55, stack: 1, kind: 'ammo', mag: 'vss' },
  r357: { name: '.357 rounds', kg: 0.02, stack: 24, kind: 'ammo' },
  suppressor: { name: 'Suppressor', kg: 0.5, stack: 1, kind: 'att' },
  reddot: { name: 'Red dot sight', kg: 0.2, stack: 1, kind: 'att' },
  foregrip: { name: 'Foregrip', kg: 0.2, stack: 1, kind: 'att' },
  gunlight: { name: 'Weapon light', kg: 0.2, stack: 1, kind: 'att' },
  shells: { name: 'Shotgun shells', kg: 0.05, stack: 25, kind: 'ammo' },
  r308: { name: '7.62x54 rounds', kg: 0.04, stack: 20, kind: 'ammo' },
  bandage: { name: 'Bandage', kg: 0.1, stack: 5, kind: 'med' },
  medkit: { name: 'Medkit', kg: 0.9, stack: 1, kind: 'med' },
  surgkit: { name: 'Surgical kit', kg: 1.2, stack: 1, kind: 'med' },
  antibiotics: { name: 'Antibiotics', kg: 0.05, stack: 4, kind: 'med' },
  morphine: { name: 'Morphine', kg: 0.05, stack: 3, kind: 'med' },
  splint: { name: 'Splint', kg: 0.4, stack: 3, kind: 'med' },
  pills: { name: 'Painkillers', kg: 0.05, stack: 4, kind: 'med' },
  frag: { name: 'Frag grenade', kg: 0.4, stack: 3, kind: 'tool' },
  plank: { name: 'Planks', kg: 0.5, stack: 10, kind: 'tool' },
  vest1: { name: 'Stab vest', kg: 3, stack: 1, kind: 'gear' },
  vest2: { name: 'Plate carrier', kg: 7, stack: 1, kind: 'gear' },
  pack1: { name: 'School backpack', kg: 0.8, stack: 1, kind: 'gear' },
  pack2: { name: 'Hiking pack', kg: 1.5, stack: 1, kind: 'gear' },
  pack3: { name: 'Military rucksack', kg: 2, stack: 1, kind: 'gear' },
  gun: { name: 'Gun', kg: 3.5, stack: 1, kind: 'gun' },
  nails: { name: 'Nails', kg: 0.01, stack: 60, kind: 'mat' },
  scrap: { name: 'Scrap metal', kg: 0.3, stack: 20, kind: 'mat' },
  cloth: { name: 'Cloth', kg: 0.1, stack: 20, kind: 'mat' },
  plate: { name: 'Metal plate', kg: 1.6, stack: 4, kind: 'tool' },
  benchkit: { name: 'Workbench', kg: 5, stack: 1, kind: 'build' },
  sandbag: { name: 'Sandbags', kg: 1.2, stack: 5, kind: 'build' },
  wire: { name: 'Barbed wire', kg: 1.2, stack: 5, kind: 'build' },
  spikes: { name: 'Spike strip', kg: 1.5, stack: 5, kind: 'build' },
  cans: { name: 'Cans on a string', kg: 0.4, stack: 5, kind: 'build' },
  fuel: { name: 'Fuel can', kg: 2, stack: 3, kind: 'mat' },
  generator: { name: 'Generator', kg: 12, stack: 1, kind: 'build' },
  flood: { name: 'Floodlight', kg: 2.5, stack: 4, kind: 'build' },
  battery: { name: 'Car battery', kg: 6, stack: 1, kind: 'mat' },
  tire: { name: 'Car tire', kg: 6, stack: 1, kind: 'mat' },
  keys: { name: "Caretaker's keys", kg: 0.2, stack: 1, kind: 'gear' },
  flatkey: { name: 'Flat key', kg: 0.05, stack: 1, kind: 'gear' },
  rope: { name: 'Rope', kg: 1, stack: 3, kind: 'build' },
  closet: { name: 'Closet', kg: 6, stack: 1, kind: 'build' }, shelving: { name: 'Shelves', kg: 4, stack: 1, kind: 'build' }, gunrack: { name: 'Gun rack', kg: 6, stack: 1, kind: 'build' },
  ammochest: { name: 'Ammo chest', kg: 5, stack: 1, kind: 'build' }, medchest: { name: 'Medical cabinet', kg: 4, stack: 1, kind: 'build' },
  barrier: { name: 'Timber barrier', kg: 4, stack: 3, kind: 'build' }, hesco: { name: 'Earth-filled wall', kg: 5, stack: 2, kind: 'build' },
  toolwall: { name: 'Tool wall', kg: 6, stack: 1, kind: 'build' }, machines: { name: 'Machine shop', kg: 12, stack: 1, kind: 'build' },
  stretcher: { name: 'Operating stretcher', kg: 7, stack: 1, kind: 'build' }, hammock: { name: 'Hammock', kg: 2, stack: 1, kind: 'build' }, bed: { name: 'Bed', kg: 8, stack: 1, kind: 'build' },
  heater: { name: 'Wood stove', kg: 7, stack: 1, kind: 'build' }, lamp: { name: 'Lamp', kg: 1.5, stack: 2, kind: 'build' }, radioset: { name: 'Radio set', kg: 6, stack: 1, kind: 'build' }, muffler: { name: 'Generator housing', kg: 6, stack: 1, kind: 'build' },
  knife: { name: 'Kitchen knife', kg: 0.3, stack: 1, kind: 'tool' },
  machete: { name: 'Machete', kg: 0.9, stack: 1, kind: 'tool' },
  bat: { name: 'Baseball bat', kg: 1, stack: 1, kind: 'tool' },
  axe: { name: 'Fire axe', kg: 1.8, stack: 1, kind: 'tool' },
  molotov: { name: 'Molotov', kg: 0.8, stack: 3, kind: 'tool' },
  bottle: { name: 'Empty bottle', kg: 0.35, stack: 4, kind: 'tool' },
};
/** Melee weapons: carried in the pack, swung with V. Any of them can take down an unaware zombie from behind; a brute needs a heavy blade.
 *  dmg: per strike. reach: metres. cost: stamina. stun: how long a strike rocks the zombie. */
export const MELEE: Partial<Record<ItemId, { dmg: number; reach: number; cost: number; stun: number; brute: boolean }>> = {
  knife: { dmg: 34, reach: 1.5, cost: 8, stun: 0.35, brute: false },
  bat: { dmg: 30, reach: 1.85, cost: 13, stun: 1.0, brute: false },
  machete: { dmg: 55, reach: 1.75, cost: 11, stun: 0.5, brute: true },
  axe: { dmg: 80, reach: 1.85, cost: 17, stun: 0.7, brute: true },
};
export const PACKS: Partial<Record<ItemId, number>> = { pack1: 15, pack2: 22, pack3: 32 };
export const POCKETS = 8; // kg with no backpack
export const VESTS: Partial<Record<ItemId, { block: number; dura: number }>> = { vest1: { block: 0.3, dura: 120 }, vest2: { block: 0.5, dura: 260 } };

export const makeGun = (id: GunId, loaded = true): Gun => {
  const d = weapon(id);
  return { def: d, mag: loaded ? d.capacity : d.feed === 'mag' ? null : 0, chamber: loaded, mode: 0, att: [], can: 0, big: false, dirt: 0, jam: 0 };
};
export const isAtt = (id: string): id is AttId => id === 'suppressor' || id === 'reddot' || id === 'foregrip' || id === 'gunlight';
export const hasAtt = (g: Gun, a: AttId) => g.att.includes(a);
/** Rounds a magazine item holds when full, or the magazine or tube in a gun. */
export const magCap = (id: ItemId) => { const m = ITEMS[id].mag; return m ? ITEMS[id].big ? weapon(m).big! : weapon(m).capacity : 0; };
export const gunCap = (g: Gun) => g.big ? g.def.big! : g.def.capacity;
/** Does this item load that gun? */
export const feeds = (d: WeaponDef, id: ItemId) => id === d.ammo || id === d.bigMag;
/** The magazine a reload goes for: upgraded ones first unless they are under half full, then whichever holds the most. most: only the count matters (holding R). */
export function nextMag(inv: Item[], d: WeaponDef, most = false): Item | undefined {
  const up = (i: Item) => +(!most && i.id === d.bigMag && i.rounds! >= d.big! / 2);
  return inv.filter(i => feeds(d, i.id)).sort((a, b) => up(b) - up(a) || b.rounds! - a.rounds!)[0];
}
/** Put an attachment on. Returns the item that comes off (an older suppressor), null if nothing does, or a reason it won't go on. */
export function fit(g: Gun, it: Item): Item | null | string {
  const a = it.id as AttId; if (!g.def.rails.includes(a)) return `${ITEMS[a].name} doesn’t fit the ${g.def.name}`;
  if (hasAtt(g, a) && (a !== 'suppressor' || it.dura! <= g.can)) return `The ${g.def.name} already has one`;
  const off = hasAtt(g, a) ? unfit(g, a) : null;
  g.att.push(a); if (a === 'suppressor') g.can = it.dura!;
  return off;
}
export function unfit(g: Gun, a: AttId): Item | null {
  if (!hasAtt(g, a)) return null;
  const it = makeItem(a); if (a === 'suppressor') { it.dura = g.can; g.can = 0; }
  g.att = g.att.filter(x => x !== a); return it;
}
/** How a gun handles with what is on it. */
export function handling(g: Gun) {
  const S = ATTACH.suppressor, can = hasAtt(g, 'suppressor'), dot = hasAtt(g, 'reddot'), grip = hasAtt(g, 'foregrip');
  return {
    noise: can ? S.worn + (S.noise - S.worn) * Math.min(1, g.can / 50) : 1, long: can ? S.long : 0,
    recoil: (can ? S.recoil : 1) * (grip ? ATTACH.foregrip.recoil : 1), sway: grip ? ATTACH.foregrip.sway : 1,
    turn: (can ? S.turn : 1) * (g.big ? ATTACH.bigMag.turn : 1), aimTurn: dot ? ATTACH.reddot.turn : 1, aim: dot ? ATTACH.reddot.aim : 1, spread: dot ? ATTACH.reddot.spread : 1,
  };
}
let uid = 1;
/** Clients number the items they predict far away from the server's. */
export const uidsFrom = (n: number) => { uid = n; };
export function makeItem(id: ItemId, n = 1, rounds?: number): Item {
  const it: Item = { uid: uid++, id, n }, mag = ITEMS[id].mag;
  if (mag) it.rounds = rounds ?? magCap(id); if (id === 'suppressor') it.dura = 100;
  if (VESTS[id]) it.dura = VESTS[id]!.dura;
  return it;
}
export const gunItem = (gun: Gun): Item => ({ uid: uid++, id: 'gun', n: 1, gun });
export const itemName = (i: Item) => i.gun ? i.gun.def.name : ITEMS[i.id].name;
/** Each gun on its own, without what is fitted. */
export const GUN_KG: Record<string, number> = { pistol: 1, revolver: 1.2, smg: 2.8, carbine: 3.4, shotgun: 3.6, dbl: 3, rifle: 4.2, ak: 3.8, lmg: 7.8, sawn: 2.2, mosin: 4, obrez: 2.3, svt: 3.9, saiga9: 3, saiga: 3.6, auto12: 3.5, aksu: 2.7, ak12: 3.5, rpk: 5.1, svd: 4.4, vss: 2.9 };
export const itemKg = (i: Item) => ITEMS[i.id].kg * i.n + (i.gun?.def.id === 'lmg' ? GUN_KG.lmg - ITEMS.gun.kg : 0);
export const weightOf = (inv: Item[]) => inv.reduce((s, i) => s + itemKg(i), 0);
export const countOf = (inv: Item[], id: ItemId) => inv.reduce((s, i) => s + (i.id === id ? i.n : 0), 0);

/** Merge into existing stacks, then start new ones. Ignores weight. */
export function stash(inv: Item[], it: Item) {
  const max = ITEMS[it.id].stack;
  if (max > 1) for (const o of inv) if (o.id === it.id && o.n < max) {
    const k = Math.min(max - o.n, it.n); o.n += k; it.n -= k;
    if (!it.n) return;
  }
  while (it.n > max) { inv.push(makeItem(it.id, max)); it.n -= max; }
  inv.push(it);
}
export function consume(inv: Item[], id: ItemId, n = 1): boolean {
  if (countOf(inv, id) < n) return false;
  for (let i = inv.length - 1; i >= 0 && n > 0; i--) if (inv[i].id === id) {
    const k = Math.min(n, inv[i].n); inv[i].n -= k; n -= k;
    if (!inv[i].n) inv.splice(i, 1);
  }
  return true;
}

// --- loot ---
export type ContainerKind = StoreKind | 'cabinet' | 'cupboard' | 'dresser' | 'wardrobe' | 'fridge' | 'medcab' | 'locker' | 'toolbox' | 'goods' | 'gunlocker' | 'ammobox' | 'duffel' | 'crate' | 'airdrop' | 'bag' | 'bench' | 'trunk' | 'body'
  | 'nightstand' | 'desk' | 'bookcase' | 'tvstand' | 'filing' | 'stove' | 'sink' | 'washer' | 'bin' | 'register' | 'cooler' | 'vending' | 'mailbox' | 'medcart' | 'medshelf' | 'postboxes' | 'backpack' | 'reliefbox' | 'gearrack' | 'hatch' | 'clothesrack' | 'display' | 'toolshelf' | 'sportrack';
/** h: half extents. time: seconds to search. */
export const CONTAINERS: Record<ContainerKind, { name: string; h: [number, number, number]; time: number }> = {
  cabinet: { name: 'Cabinet', h: [0.5, 0.42, 0.24], time: 0.9 }, cupboard: { name: 'Kitchen unit', h: [0.6, 0.45, 0.27], time: 0.9 },
  dresser: { name: 'Dresser', h: [0.5, 0.45, 0.24], time: 0.9 }, wardrobe: { name: 'Wardrobe', h: [0.5, 0.92, 0.28], time: 1.1 },
  fridge: { name: 'Fridge', h: [0.36, 0.85, 0.3], time: 0.8 }, medcab: { name: 'Medicine cabinet', h: [0.4, 0.75, 0.2], time: 0.9 },
  locker: { name: 'Locker', h: [0.3, 0.95, 0.26], time: 1 }, toolbox: { name: 'Tool chest', h: [0.48, 0.42, 0.26], time: 1 },
  goods: { name: 'Store shelf', h: [0.75, 0.72, 0.22], time: 0.9 }, gunlocker: { name: 'Gun locker', h: [0.5, 0.95, 0.28], time: 1.8 },
  ammobox: { name: 'Ammo crate', h: [0.42, 0.3, 0.28], time: 1.3 }, duffel: { name: 'Duffel bag', h: [0.38, 0.17, 0.2], time: 0.9 },
  crate: { name: 'Crate', h: [0.45, 0.4, 0.38], time: 1.2 }, airdrop: { name: 'Airdrop', h: [0.9, 0.6, 0.6], time: 2.2 }, bag: { name: 'Dropped gear', h: [0.38, 0.17, 0.2], time: 0.5 },
  trunk: { name: 'Trunk', h: [0.6, 0.3, 0.4], time: 0.9 }, body: { name: 'Body', h: [0.24, 0.13, 0.8], time: 1.1 },
  bench: { name: 'Workbench', h: [0.72, 0.45, 0.34], time: 0.5 },
  closet: { name: 'Closet', h: [0.48, 0.95, 0.24], time: 0.4 }, shelving: { name: 'Shelves', h: [0.72, 0.85, 0.22], time: 0.4 }, gunrack: { name: 'Gun rack', h: [0.72, 0.8, 0.2], time: 0.4 },
  ammochest: { name: 'Ammo chest', h: [0.46, 0.3, 0.23], time: 0.4 }, medchest: { name: 'Medical cabinet', h: [0.45, 0.75, 0.2], time: 0.4 },
  nightstand: { name: 'Nightstand', h: [0.23, 0.28, 0.2], time: 0.5 }, desk: { name: 'Desk', h: [0.65, 0.38, 0.33], time: 0.9 }, bookcase: { name: 'Bookcase', h: [0.45, 0.9, 0.17], time: 1 },
  tvstand: { name: 'TV stand', h: [0.6, 0.26, 0.21], time: 0.7 }, filing: { name: 'Filing cabinet', h: [0.23, 0.64, 0.28], time: 1 }, stove: { name: 'Stove', h: [0.3, 0.44, 0.29], time: 0.7 },
  sink: { name: 'Kitchen sink', h: [0.45, 0.44, 0.28], time: 0.7 }, washer: { name: 'Washing machine', h: [0.3, 0.43, 0.29], time: 0.7 }, bin: { name: 'Trash can', h: [0.18, 0.3, 0.18], time: 0.7 },
  register: { name: 'Checkout counter', h: [0.75, 0.48, 0.3], time: 0.9 }, cooler: { name: 'Drinks cooler', h: [0.38, 0.95, 0.32], time: 0.8 }, vending: { name: 'Vending machine', h: [0.45, 0.93, 0.36], time: 1.6 },
  mailbox: { name: 'Mailbox', h: [0.14, 0.55, 0.2], time: 0.5 },
  clothesrack: { name: 'Clothes rack', h: [0.6, 0.72, 0.27], time: 0.8 }, display: { name: 'Glass counter', h: [0.6, 0.48, 0.3], time: 0.9 }, toolshelf: { name: 'Tool shelf', h: [0.75, 0.88, 0.22], time: 1 }, sportrack: { name: 'Sports shelf', h: [0.6, 0.85, 0.22], time: 0.9 },
  gearrack: { name: 'Turnout gear', h: [0.45, 0.95, 0.24], time: 1 }, hatch: { name: 'Fire truck hatch', h: [0.52, 0.7, 0.07], time: 1.2 },
  backpack: { name: 'School bag', h: [0.17, 0.2, 0.13], time: 0.6 }, reliefbox: { name: 'Relief crate', h: [0.45, 0.34, 0.3], time: 1.2 },
  postboxes: { name: 'Mailboxes', h: [0.7, 0.8, 0.14], time: 0.9 },
  medcart: { name: 'Medical cart', h: [0.32, 0.48, 0.23], time: 0.8 }, medshelf: { name: 'Medicine shelf', h: [0.6, 0.85, 0.2], time: 1.1 },
};
type Roll = [what: ItemId | `gun:${GunId}`, weight: number, min?: number, max?: number];
const HOME: Roll[] = [['bandage', 10, 1, 2], ['pistolMag', 9], ['shells', 6, 2, 6], ['plank', 9, 3, 6], ['r308', 3, 2, 5], ['pack1', 4], ['smgMag', 1], ['nails', 4, 6, 14], ['cloth', 5, 1, 3], ['scrap', 2, 1, 2], ['bottle', 6, 1, 2], ['knife', 2]];
const TABLES: Record<Exclude<ContainerKind, 'airdrop' | 'bag' | 'bench' | StoreKind>, { empty: number; rolls: [number, number]; t: Roll[] }> = {
  cabinet: { empty: 0.3, rolls: [1, 2], t: HOME },
  cupboard: { empty: 0.35, rolls: [1, 2], t: [['bandage', 8, 1, 2], ['plank', 10, 3, 6], ['pistolMag', 5], ['shells', 4, 2, 5], ['scrap', 4, 1, 3], ['nails', 3, 5, 10]] },
  dresser: { empty: 0.3, rolls: [1, 2], t: [...HOME, ['gun:pistol', 1.5], ['vest1', 1]] },
  wardrobe: { empty: 0.25, rolls: [1, 2], t: [['pack1', 8], ['pack2', 3], ['bandage', 6], ['shells', 7, 4, 8], ['gun:shotgun', 5], ['gun:rifle', 3], ['r308', 5, 4, 8], ['vest1', 2], ['pistolMag', 6]] },
  fridge: { empty: 0.65, rolls: [1, 1], t: [['bandage', 5], ['medkit', 1]] },
  medcab: { empty: 0.08, rolls: [1, 3], t: [['bandage', 12, 1, 3], ['medkit', 5]] },
  locker: { empty: 0.2, rolls: [1, 2], t: [['pistolMag', 10, 1, 2], ['smgMag', 5], ['vest1', 4], ['bandage', 6, 1, 2], ['shells', 6, 3, 8], ['pack2', 2], ['gun:smg', 1.5], ['bat', 3], ['machete', 1]] },
  toolbox: { empty: 0.1, rolls: [1, 3], t: [['plank', 18, 5, 10], ['nails', 14, 12, 30], ['scrap', 9, 2, 5], ['bandage', 3], ['shells', 4, 2, 6], ['r308', 3, 2, 6], ['frag', 1], ['machete', 2], ['axe', 1.5], ['bat', 1.5], ['fuel', 4]] },
  goods: { empty: 0.35, rolls: [1, 2], t: [['bandage', 9, 1, 2], ['plank', 10, 4, 8], ['shells', 4, 3, 6], ['pistolMag', 5], ['pack1', 3], ['pack2', 1], ['nails', 6, 12, 30], ['cloth', 5, 2, 4], ['scrap', 4, 2, 4]] },
  gunlocker: { empty: 0, rolls: [3, 4], t: [['gun:shotgun', 5], ['gun:smg', 6], ['gun:carbine', 3], ['smgMag', 8, 1, 2], ['rifleMag', 6, 1, 2], ['shells', 7, 6, 12], ['pistolMag', 5, 1, 2], ['vest1', 4], ['vest2', 1.5]] },
  ammobox: { empty: 0, rolls: [2, 4], t: [['rifleMag', 10, 1, 2], ['smgMag', 7, 1, 2], ['frag', 5, 1, 2], ['r308', 4, 5, 10], ['shells', 5, 5, 12], ['medkit', 2], ['vest2', 1.2], ['pack3', 1], ['gun:carbine', 1.6]] },
  trunk: { empty: 0.35, rolls: [1, 2], t: [['fuel', 5], ['tire', 5], ['scrap', 6, 2, 4], ['cloth', 5, 1, 3], ['bandage', 5], ['bottle', 5, 1, 2], ['plank', 5, 2, 5], ['nails', 4, 8, 16], ['pistolMag', 4], ['shells', 3, 3, 8], ['pack1', 3], ['rope', 2], ['bat', 2], ['axe', 0.7], ['medkit', 0.8], ['gun:shotgun', 0.7], ['gun:rifle', 0.4]] },
  body: { empty: 0, rolls: [2, 3], t: [['bandage', 8, 1, 2], ['pistolMag', 8, 1, 2], ['knife', 4], ['pack2', 4], ['gun:pistol', 3], ['gun:shotgun', 2], ['gun:rifle', 2], ['shells', 7, 4, 9], ['r308', 5, 3, 8], ['cloth', 4, 1, 3], ['bottle', 4], ['machete', 2.5], ['medkit', 2]] },
  duffel: { empty: 0.05, rolls: [1, 3], t: [...HOME, ['medkit', 2], ['frag', 1.5], ['gun:rifle', 2], ['pack2', 2], ['smgMag', 3]] },
  // Everyday things: mostly empty, so that more to search does not mean more to find.
  nightstand: { empty: 0.72, rolls: [1, 1], t: [['bandage', 6], ['pistolMag', 4], ['knife', 1], ['cloth', 3], ['gun:pistol', 0.6], ['bottle', 2]] },
  desk: { empty: 0.62, rolls: [1, 1], t: [['pistolMag', 5], ['nails', 4, 4, 10], ['scrap', 4, 1, 2], ['bandage', 4], ['knife', 1.5], ['r357', 1, 3, 6]] },
  bookcase: { empty: 0.78, rolls: [1, 1], t: [['shells', 3, 2, 4], ['bandage', 3], ['bottle', 4], ['r308', 1.5, 2, 4], ['pack1', 1]] },
  tvstand: { empty: 0.72, rolls: [1, 1], t: [['scrap', 6, 1, 3], ['cloth', 3], ['bottle', 3], ['pistolMag', 2]] },
  filing: { empty: 0.7, rolls: [1, 1], t: [['pistolMag', 4], ['nails', 4, 4, 8], ['bandage', 3], ['bottle', 3]] },
  stove: { empty: 0.75, rolls: [1, 1], t: [['scrap', 8, 1, 3], ['cloth', 3], ['bottle', 2]] },
  sink: { empty: 0.6, rolls: [1, 1], t: [['cloth', 6, 1, 2], ['bottle', 6, 1, 2], ['bandage', 3], ['nails', 2, 4, 10]] },
  washer: { empty: 0.5, rolls: [1, 1], t: [['cloth', 12, 1, 3], ['pack1', 0.8]] },
  bin: { empty: 0.55, rolls: [1, 1], t: [['bottle', 9, 1, 2], ['scrap', 5, 1, 2], ['cloth', 4]] },
  register: { empty: 0.45, rolls: [1, 1], t: [['pistolMag', 4], ['shells', 4, 2, 6], ['bandage', 5], ['bat', 2.5], ['gun:pistol', 0.8], ['gun:shotgun', 0.5]] },
  cooler: { empty: 0.7, rolls: [1, 1], t: [['bottle', 10, 1, 3], ['bandage', 1]] },
  vending: { empty: 0.45, rolls: [1, 1], t: [['bottle', 8, 1, 3], ['scrap', 5, 2, 4], ['bandage', 2]] },
  clothesrack: { empty: 0.68, rolls: [1, 1], t: [['cloth', 12, 1, 3], ['pack1', 3], ['pack2', 0.7], ['vest1', 0.5]] },
  display: { empty: 0.66, rolls: [1, 1], t: [['scrap', 7, 1, 3], ['knife', 3], ['battery', 2], ['cloth', 2], ['pistolMag', 2], ['pills', 2]] },
  toolshelf: { empty: 0.45, rolls: [1, 2], t: [['nails', 10, 10, 24], ['plank', 9, 3, 7], ['scrap', 9, 2, 4], ['axe', 1.6], ['rope', 2], ['fuel', 2], ['wire', 1.2], ['battery', 1], ['machete', 1]] },
  sportrack: { empty: 0.5, rolls: [1, 1], t: [['bat', 6], ['rope', 4], ['pack1', 3], ['pack2', 1.5], ['splint', 3], ['bandage', 4, 1, 2], ['knife', 2], ['shells', 2, 3, 6]] },
  gearrack: { empty: 0.35, rolls: [1, 2], t: [['axe', 5], ['cloth', 6, 1, 3], ['vest1', 3], ['bandage', 5, 1, 2], ['battery', 1.5], ['pack1', 2], ['rope', 3], ['splint', 2]] },
  hatch: { empty: 0, rolls: [1, 2], t: [['axe', 5], ['fuel', 6], ['rope', 5], ['medkit', 3], ['splint', 4], ['bandage', 5, 2, 3], ['scrap', 6, 3, 6], ['battery', 3], ['tire', 2], ['benchkit', 1]] },
  backpack: { empty: 0.62, rolls: [1, 1], t: [['cloth', 5, 1, 2], ['bottle', 6], ['bandage', 4], ['pills', 2], ['knife', 0.8], ['pack1', 0.5]] },
  reliefbox: { empty: 0.3, rolls: [1, 2], t: [['bandage', 9, 1, 3], ['cloth', 6, 2, 4], ['pills', 5, 1, 2], ['splint', 4], ['medkit', 1.5], ['battery', 0.7], ['bottle', 3, 1, 2]] },
  postboxes: { empty: 0.6, rolls: [1, 1], t: [['pills', 4], ['battery', 0.4], ['cloth', 3], ['nails', 3, 4, 10], ['bandage', 3]] },
  medcart: { empty: 0.6, rolls: [1, 1], t: [['bandage', 12, 1, 2], ['splint', 4], ['pills', 4], ['cloth', 5, 1, 2], ['bottle', 3], ['medkit', 0.6]] },
  medshelf: { empty: 0.5, rolls: [1, 2], t: [['bandage', 10, 1, 2], ['pills', 6, 1, 2], ['splint', 4], ['bottle', 5, 1, 2], ['cloth', 4, 1, 2], ['medkit', 1.5]] },
  mailbox: { empty: 0.75, rolls: [1, 1], t: [['bandage', 3], ['nails', 3, 4, 10], ['pistolMag', 2], ['shells', 2, 2, 4]] },
  crate: { empty: 0.1, rolls: [1, 3], t: [['plank', 16, 6, 10], ['nails', 7, 10, 24], ['scrap', 6, 2, 5], ['shells', 5, 4, 10], ['bandage', 5, 1, 2], ['r308', 3, 3, 8], ['frag', 1.5], ['rifleMag', 1.5], ['bottle', 5, 1, 3], ['fuel', 2.5]] },
};
function roll(r: Rng, t: Roll[]): Item[] {
  let k = r.next() * t.reduce((s, x) => s + x[1], 0);
  const [what, , min = 1, max = 1] = t.find(x => (k -= x[1]) <= 0) ?? t[0];
  const n = min + r.int(max - min + 1);
  if (what.startsWith('gun:')) { // a gun comes with something to feed it
    const g = makeGun(what.slice(4) as GunId), am = g.def.ammo;
    g.mag = r.int(g.def.capacity) + 1;
    return [gunItem(g), ITEMS[am].mag ? makeItem(am) : makeItem(am, 5 + r.int(5))];
  }
  const id = what as ItemId, mag = ITEMS[id].mag;
  if (mag) return Array.from({ length: n }, () => makeItem(id, 1, r.next() < 0.55 ? undefined : 4 + r.int(weapon(mag).capacity - 3)));
  return [makeItem(id, n)];
}
export function rollLoot(r: Rng, kind: ContainerKind): Item[] {
  const out: Item[] = [], add = (l: Item[]) => l.forEach(i => stash(out, i));
  if (kind === 'airdrop') {
    add([gunItem(makeGun(r.pick<GunId>(['carbine', 'carbine', 'smg', 'rifle']))), makeItem('rifleMag'), makeItem('rifleMag'), makeItem('smgMag'),
      makeItem('r308', 10), makeItem('medkit'), makeItem('frag', 3), makeItem('bandage', 3), makeItem('plank', 8), makeItem(r.next() < 0.5 ? 'vest2' : 'pack3')]);
    return out;
  }
  if (kind === 'bag' || kind === 'bench') return out;
  const t = TABLES[kind as keyof typeof TABLES]; if (!t) return out; // storage people build starts empty
  if (r.next() < t.empty) return out;
  for (let i = t.rolls[0] + r.int(t.rolls[1] - t.rolls[0] + 1); i > 0; i--) add(roll(r, t.t));
  return out;
}

/** The rarer finds: other guns in place of the common ones, things fitted to them, and loose attachments and magazines.
 *  Uses its own dice, so the rest of the world stays the same for a given seed. */
const OTHER: Partial<Record<GunId, [GunId, number][]>> = { pistol: [['revolver', 0.4]], shotgun: [['dbl', 0.45]], carbine: [['lmg', 0.12], ['ak', 0.42]], smg: [['ak', 0.18]] };
const LOOSE: Partial<Record<ContainerKind, [chance: number, t: Roll[]]>> = {
  gunlocker: [0.65, [['suppressor', 4], ['reddot', 5], ['foregrip', 5], ['gunlight', 5], ['pistolMagX', 3], ['smgMagX', 3], ['rifleMagX', 2], ['akMag', 4, 1, 2], ['akMagX', 2], ['r357', 4, 6, 14]]],
  ammobox: [0.55, [['suppressor', 3], ['reddot', 4], ['foregrip', 4], ['gunlight', 3], ['rifleMagX', 3], ['smgMagX', 2], ['akMag', 6, 1, 2], ['akMagX', 2], ['lmgBox', 3]]],
  locker: [0.2, [['gunlight', 5], ['reddot', 3], ['pistolMagX', 4], ['r357', 5, 6, 12], ['suppressor', 1]]],
  medcab: [0.6, [['pills', 6, 1, 2], ['splint', 4]]], cupboard: [0.08, [['pills', 1]]], goods: [0.12, [['pills', 3], ['splint', 1]]],
  duffel: [0.25, [['pills', 4], ['splint', 3], ['r357', 6, 4, 10], ['akMag', 5], ['gunlight', 3], ['foregrip', 2], ['reddot', 2], ['suppressor', 1.5]]],
  dresser: [0.14, [['pills', 5], ['r357', 8, 4, 10], ['pistolMagX', 1]]], wardrobe: [0.12, [['r357', 5, 6, 12], ['reddot', 1], ['gunlight', 2]]],
  toolbox: [0.08, [['gunlight', 3], ['foregrip', 1]]], crate: [0.05, [['akMag', 3], ['gunlight', 1]]],
  airdrop: [1, [['suppressor', 5], ['splint', 3, 2, 3],  ['reddot', 3], ['foregrip', 3], ['rifleMagX', 3], ['lmgBox', 3, 1, 2]]],
};
export function rareFinds(seed: number, kind: ContainerKind, items: Item[]) {
  const r = new Rng(seed), wear = new Rng(seed ^ 0x5ca1ab1e);
  for (const it of [...items]) if (it.gun) {
    let k = r.next(); const to = OTHER[it.gun.def.id]?.find(([, c]) => (k -= c) < 0)?.[0], was = it.gun.def.ammo;
    if (to) { // swap the ammunition that came with it too
      it.gun = makeGun(to); const am = it.gun.def.ammo, i = items.findIndex(q => q.id === was);
      if (am !== was) { if (i >= 0) items.splice(i, 1); stash(items, ITEMS[am].mag ? makeItem(am) : makeItem(am, 8 + r.int(8))); }
      it.gun.mag = r.int(it.gun.def.capacity) + 1;
    }
    for (const a of it.gun.def.rails) if (r.next() < (a === 'suppressor' ? 0.05 : 0.14)) { it.gun.att.push(a); if (a === 'suppressor') it.gun.can = 40 + r.int(61); }
    if (kind !== 'airdrop') it.gun.dirt = 10 + wear.int(56); // nobody has looked after it
  }
  const l = LOOSE[kind]; if (l && r.next() < l[0]) for (const it of roll(r, l[1])) { if (it.id === 'suppressor') it.dura = 50 + r.int(51); stash(items, it); }
  return items;
}
