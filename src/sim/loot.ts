// Who lived or worked here decides what is left. items.ts says what a kind of container may hold; this says what the place makes of it.
// Like rareFinds, it throws its own dice, so nothing else in the world moves: rollLoot has already drawn everything it draws.
import { weapon, type GunId } from './config.ts';
import { gunItem, ITEMS, makeGun, makeItem, stash, type ContainerKind, type Gun, type Item, type ItemId } from './items.ts';
import { Rng } from './rng.ts';

/** What sort of place a container stands in. */
export type Place = 'farm' | 'rural' | 'town' | 'flat' | 'police' | 'military' | 'hospital' | 'clinic' | 'pharmacy' | 'hunting' | 'shop' | 'school' | 'fire' | 'industry' | 'wild' | 'nurseflat' | 'vaultflat' | 'holdout';

type Odds<T extends string> = [T, number][];
const FARM: Odds<GunId> = [['dbl', 32], ['mosin', 28], ['sawn', 22], ['obrez', 14], ['rifle', 4]];
const TOWN: Odds<GunId> = [['shotgun', 30], ['revolver', 18], ['rifle', 14], ['saiga9', 14], ['saiga', 10], ['sawn', 9], ['svt', 4]];
const TOWN_AMMO: Odds<ItemId> = [['pistolMag', 5], ['shells', 5], ['r308', 2], ['smgMag', 1], ['r357', 1], ['akMag', 0.7]];
const FARM_AMMO: Odds<ItemId> = [['shells', 5], ['r308', 4], ['pistolMag', 3]];

/** Every chance in one place: weights for picks, 0 to 1 for the rest. */
export const LOOT = {
  /** Which gun a gun is, here. null: nobody here had one. Tier 4 belongs to military and vaultflat alone. */
  guns: {
    farm: FARM, rural: FARM, town: TOWN, flat: TOWN, shop: TOWN, school: TOWN, fire: TOWN, industry: TOWN, hospital: TOWN, clinic: TOWN, pharmacy: TOWN, nurseflat: null,
    hunting: [['rifle', 26], ['saiga', 24], ['svt', 18], ['shotgun', 18], ['saiga9', 8], ['revolver', 6]],
    police: [['pistol', 28], ['smg', 20], ['auto12', 18], ['aksu', 18], ['ak', 16]],
    military: [['carbine', 24], ['ak12', 18], ['rpk', 13], ['ak', 14], ['aksu', 10], ['svd', 10], ['lmg', 5], ['vss', 4]],
    wild: [['dbl', 22], ['mosin', 20], ['shotgun', 20], ['rifle', 14], ['sawn', 12], ['revolver', 12]],
    holdout: [['shotgun', 16], ['pistol', 12], ['saiga', 12], ['rifle', 10], ['smg', 10], ['saiga9', 8], ['revolver', 8], ['auto12', 8], ['svt', 6], ['aksu', 6], ['ak', 4]],
    vaultflat: [['carbine', 22], ['ak', 18], ['ak12', 18], ['auto12', 10], ['aksu', 10], ['svd', 8], ['rpk', 8], ['vss', 6]],
  } as Record<Place, Odds<GunId> | null>,
  /** Ammunition people here could have had. Anything else loose is exchanged for one of these, unless a gun beside it takes it. */
  ammo: {
    farm: FARM_AMMO, rural: FARM_AMMO, wild: [['shells', 5], ['r308', 4], ['pistolMag', 3], ['r357', 1]],
    town: TOWN_AMMO, flat: TOWN_AMMO, shop: TOWN_AMMO, school: TOWN_AMMO, fire: TOWN_AMMO, industry: TOWN_AMMO, hospital: TOWN_AMMO, clinic: TOWN_AMMO, pharmacy: TOWN_AMMO, nurseflat: TOWN_AMMO,
    hunting: [['shells', 5], ['r308', 5], ['akMag', 3], ['smgMag', 1], ['r357', 1], ['pistolMag', 2]],
    police: [['pistolMag', 5], ['shells', 4], ['smgMag', 4], ['rifleMag', 2], ['akMag', 2]],
    holdout: [['pistolMag', 4], ['shells', 4], ['r308', 3], ['smgMag', 3], ['akMag', 2], ['rifleMag', 2], ['r357', 1]],
    military: [['rifleMag', 7], ['akMag', 3], ['pistolMag', 2], ['shells', 2], ['r308', 2], ['smgMag', 1], ['lmgBox', 1], ['valMag', 0.5]],
    vaultflat: [['rifleMag', 5], ['akMag', 4], ['shells', 3], ['pistolMag', 2], ['r308', 2], ['valMag', 0.5]],
  } as Record<Place, Odds<ItemId>>,
  /** Loose rounds, when one kind of ammunition is exchanged for another. */
  rounds: { shells: [3, 8], r308: [3, 8], r357: [4, 10] } as Partial<Record<ItemId, [number, number]>>,
  /** A gun where the box rolled none: what makes the army and the police worth the trip. */
  gain: { military: { gunlocker: 1, ammobox: 0.15 }, police: { gunlocker: 1, locker: 0.12 }, hunting: { gunlocker: 1 }, vaultflat: { gunlocker: 1 } } as Partial<Record<Place, Partial<Record<ContainerKind, number>>>>,
  /** Crude guns have had no care in years: at least this dirty. */
  crudeDirt: [45, 80] as [number, number],
  /** Medkits stay in these places, and in these boxes wherever they are. Anywhere else one becomes a bandage, painkillers or nothing. */
  medkit: { places: ['hospital', 'clinic', 'pharmacy', 'nurseflat', 'police', 'military', 'holdout'] as Place[], boxes: ['reliefbox', 'hatch', 'airdrop'] as ContainerKind[], bandage: 0.4, pills: 0.2 },
  /** What only doctors had, and extra medkits: chance in each medicine box of that place. */
  meds: {
    hospital: [['surgkit', 0.05], ['antibiotics', 0.14], ['morphine', 0.08], ['medkit', 0.1]],
    clinic: [['surgkit', 0.05], ['antibiotics', 0.14], ['morphine', 0.07], ['medkit', 0.1]],
    pharmacy: [['surgkit', 0.02], ['antibiotics', 0.24], ['morphine', 0.1], ['medkit', 0.08]],
    nurseflat: [['surgkit', 0.3], ['antibiotics', 0.5], ['morphine', 0.35], ['medkit', 0.35]],
  } as Partial<Record<Place, Odds<ItemId>>>,
  /** How much of that chance each kind of box gets. */
  medBox: { medcab: 1, medcart: 1, medshelf: 1, fridge: 0.35, locker: 0.25, desk: 0.25, cabinet: 0.25, nightstand: 0.25, duffel: 0.35 } as Partial<Record<ContainerKind, number>>,
  /** Things hard to get elsewhere, by the room of a shop or a big building: [chance per box, boxes, what: weight, least, most]. */
  extra: {
    diy: [0.3, ['toolshelf', 'toolbox', 'crate'], [['nails', 5, 20, 40], ['wire', 4, 1, 3], ['plate', 4, 1, 2], ['battery', 2], ['axe', 1.5], ['generator', 0.7]]],
    sports: [0.3, ['sportrack', 'clothesrack'], [['rope', 4, 1, 2], ['splint', 3, 1, 2], ['pack3', 1.5]]],
    hunting: [0.3, ['sportrack', 'display', 'clothesrack'], [['rope', 3, 1, 2], ['pack3', 3], ['machete', 2]]],
    electronics: [0.3, ['display', 'tvstand'], [['battery', 5], ['flood', 3]]],
    market: [0.14, ['cooler', 'goods', 'fridge', 'crate'], [['bandage', 4, 3, 5], ['cloth', 4, 6, 10], ['bottle', 3, 3, 4], ['fuel', 1, 1, 2]]],
    depart: [0.12, ['clothesrack', 'display', 'wardrobe'], [['cloth', 10, 6, 12], ['pack2', 3], ['pack3', 1]]],
  } as Record<string, [number, ContainerKind[], [ItemId, number, number?, number?][]]>,
};

// --- where that is -------------------------------------------------------------------------------------------
/** Rooms that say more than their building does. The flat rooms of a nurse and of someone who hoarded guns, and the block's own clinic, are named in rooms.ts. */
const ROOMS: Record<string, Place> = { chemist: 'pharmacy', hunting: 'hunting', security: 'police', armory: 'police', nurse: 'clinic', blockclinic: 'clinic', nursehome: 'nurseflat', vault: 'vaultflat', holdout: 'holdout', shelter: 'holdout', stash: 'holdout' };
/** Houses and barracks aren't here: they are whatever the place they stand in is. */
const BUILDINGS: Record<string, Place> = { hospital: 'hospital', clinic: 'clinic', police: 'police', apartments: 'flat', school: 'school', firestation: 'fire', mall: 'shop', store: 'shop', gas: 'shop', warehouse: 'industry', garage: 'industry', barn: 'farm', cabin: 'wild' };
export const placeOfRole = (role: string, building: string, around: Place = 'town'): Place => ROOMS[role] ?? BUILDINGS[building] ?? around;
/** Every kind of place on the map. Houses and barracks in it take this. */
const POIS: Record<string, Place> = { ...BUILDINGS, town: 'town', farm: 'farm', hamlet: 'rural', weather: 'rural', military: 'military', radar: 'military',
  logging: 'industry', airstrip: 'industry', compressor: 'industry', pier: 'industry', mine: 'industry', cabin: 'wild', camp: 'wild', ranger: 'wild', fishing: 'wild', herders: 'wild', gulag: 'wild' };
export const placeOfPoi = (kind: string): Place => POIS[kind] ?? 'town';

// --- what it does to a box -----------------------------------------------------------------------------------
const pick = <T extends string>(r: Rng, l: Odds<T>): T => { let k = r.next() * l.reduce((s, x) => s + x[1], 0); return (l.find(x => (k -= x[1]) <= 0) ?? l[0])[0]; };
function ammo(r: Rng, id: ItemId): Item {
  const mag = ITEMS[id].mag; if (mag) return makeItem(id, 1, r.next() < 0.55 ? undefined : 4 + r.int(weapon(mag).capacity - 3));
  const [lo, hi] = LOOT.rounds[id]!; return makeItem(id, lo + r.int(hi - lo + 1));
}
/** A gun out of the same hiding place: as dirty, and with whatever of its fittings goes on this one. */
function other(r: Rng, id: GunId, was?: Gun): Gun {
  const g = makeGun(id); g.mag = 1 + r.int(g.def.capacity); g.dirt = was?.dirt ?? 10 + r.int(56);
  for (const a of was?.att ?? []) if (g.def.rails.includes(a)) { g.att.push(a); if (a === 'suppressor') g.can = was!.can; }
  return g;
}
function crude(r: Rng, g: Gun) { const [lo, hi] = LOOT.crudeDirt; if (g.def.tier === 1) g.dirt = Math.max(g.dirt, lo + r.int(hi - lo + 1)); }
/** Oiled, fitted out and fed: what was behind the best door in the block. */
function excellent(items: Item[]) {
  const g = items.find(i => i.gun)?.gun; if (!g) return;
  for (const a of g.def.rails) if (!g.att.includes(a)) g.att.push(a);
  if (g.att.includes('suppressor')) g.can = 100;
  g.big = !!g.def.big; g.mag = g.big ? g.def.big! : g.def.capacity; g.chamber = true; g.dirt = 0;
  const id = g.def.bigMag ?? g.def.ammo;
  if (ITEMS[id].mag) for (let i = 0; i < 3; i++) stash(items, makeItem(id)); else stash(items, makeItem(id, ITEMS[id].stack));
}

/** Make a container's contents suit its place. Changes `items` and returns it. role: the room, for what only some shops sell. */
export function settle(seed: number, kind: ContainerKind, place: Place, items: Item[], role = ''): Item[] {
  if (kind === 'bag' || kind === 'bench') return items; // what people put there themselves
  const r = new Rng(seed ^ 0x7e1d0b53), guns = LOOT.guns[place], drop = (it: Item) => { const i = items.indexOf(it); if (i >= 0) items.splice(i, 1); };
  for (const it of [...items]) if (it.gun) {
    const was = it.gun, mate = items.find(q => q.id === was.def.ammo);
    if (!guns) { drop(it); if (mate) drop(mate); continue; }
    const id = pick(r, guns);
    if (id !== was.def.id) {
      it.gun = other(r, id, was); const am = it.gun.def.ammo;
      if (am !== was.def.ammo) { if (mate) drop(mate); stash(items, ammo(r, am)); if (kind === 'airdrop') stash(items, ammo(r, am)); }
    }
    crude(r, it.gun);
  }
  const more = LOOT.gain[place]?.[kind];
  if (guns && more && !items.some(i => i.gun) && r.next() < more) { const g = other(r, pick(r, guns)); crude(r, g); items.push(gunItem(g)); stash(items, ammo(r, g.def.ammo)); }
  if (place === 'vaultflat' && kind === 'gunlocker') excellent(items);
  const fits = LOOT.ammo[place];
  for (const it of [...items]) if (ITEMS[it.id].kind === 'ammo') {
    const m = ITEMS[it.id].mag, base: ItemId = m ? weapon(m).ammo : it.id;
    if (!fits.some(x => x[0] === base) && !items.some(q => q.gun?.def.ammo === base)) { drop(it); stash(items, ammo(r, pick(r, fits))); }
  }
  const kits = LOOT.medkit;
  if (!kits.places.includes(place) && !kits.boxes.includes(kind)) for (const it of [...items]) if (it.id === 'medkit') {
    drop(it); const k = r.next(); if (k < kits.bandage) stash(items, makeItem('bandage', 1 + r.int(2))); else if (k < kits.bandage + kits.pills) stash(items, makeItem('pills'));
  }
  const meds = LOOT.meds[place], share = LOOT.medBox[kind];
  if (meds && share) {
    let got = false; for (const [id, p] of meds) if (r.next() < p * share) { stash(items, makeItem(id)); got = true; }
    if (!got && place === 'nurseflat' && share === 1) stash(items, makeItem(pick(r, meds))); // her own cabinet is never bare
  }
  const x = LOOT.extra[role];
  if (x && x[1].includes(kind) && r.next() < x[0]) {
    let k = r.next() * x[2].reduce((s, q) => s + q[1], 0); const [id, , lo = 1, hi = 1] = x[2].find(q => (k -= q[1]) <= 0) ?? x[2][0];
    stash(items, makeItem(id, lo + r.int(hi - lo + 1)));
  }
  return items;
}
