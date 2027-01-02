// What a base does for you: how good its workshop is, its stores as one, loadouts and surgery.
import { STORE, SURGERY, weapon, type AttId, type GunId } from './config.ts';
import { CONTAINERS, consume, countOf, gunItem, itemKg, ITEMS, makeItem, stash, STORE_KINDS, weightOf, type Item, type ItemId } from './items.ts';
import { BASE_R, BUILDS, benchAt, has, RECIPES, type Built } from './builds.ts';
import { unhurt, WOUNDS } from './injuries.ts';
import { flat } from './levels.ts';
import { capacityOf, type Cmd, type Player } from './player.ts';
import type { Container, Sim } from './sim.ts';
import { OUTLOOK, outlook } from './weather.ts';

export const isStore = (k: string) => (STORE_KINDS as readonly string[]).includes(k);
/** A saved loadout: what you want on you. Kinds and numbers, not particular things. */
export interface Kit { name: string; guns: ({ id: GunId; att: AttId[] } | null)[]; melee?: ItemId; vest?: ItemId; pack?: ItemId; items: [ItemId, number][] }
export const KITS = 3;
/** Kilos this holds, and how many are free. */
export const holds = (c: Container) => STORE.free.includes(c.kind) ? Infinity : STORE.holds[c.kind] ?? STORE.other;
export const roomIn = (c: Container) => holds(c) - weightOf(c.items);
/** Put away as much of it as there is room for. False if some is left over (it.n says how much). */
export function store(c: Container, it: Item): boolean {
  const each = itemKg(it) / it.n, n = Math.min(it.n, Math.floor((roomIn(c) + 1e-6) / each));
  if (n <= 0) return false;
  if (n >= it.n) { stash(c.items, it); return true; }
  it.n -= n; stash(c.items, makeItem(it.id, n));
  return false;
}

const say = (sim: Sim, p: Player, text: string) => sim.emit({ t: 'msg', p: p.id, text });
const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(flat(a.x) - flat(b.x), a.z - b.z);
const near = (a: { x: number; z: number }, b: { x: number; z: number }, r: number) => Math.hypot(a.x - b.x, a.z - b.z) < r; // same storey
const benches = (sim: Sim, at: { x: number; z: number }) => sim.containers.filter(c => c.kind === 'bench' && !c.gone && apart(c, at) < BASE_R);

/** 0 no workbench in reach of here, 1 a workbench, 2 with a tool wall, 3 with a machine shop too. */
export function tierAt(sim: Sim, x: number, z: number): 0 | 1 | 2 | 3 {
  let best: 0 | 1 | 2 | 3 = 0;
  for (const b of benches(sim, { x, z })) {
    let wall = false, shop = false;
    for (const u of sim.builds.list.values()) if ((u.kind === 'toolwall' || u.kind === 'machines') && apart(u, b) < BASE_R) { if (u.kind === 'toolwall') wall = true; else shop = true; }
    const t = wall ? shop ? 3 : 2 : 1; if (t > best) best = t;
  }
  return best;
}
/** Every store of the base you are in (bench and built storage within BASE_R of its workbench), nearest first. Empty away from a base. */
export function storesAt(sim: Sim, p: { x: number; z: number }): Container[] {
  const b = benches(sim, p); if (!b.length) return [];
  return sim.containers.filter(c => !c.gone && (c.kind === 'bench' ? b.includes(c) : isStore(c.kind) && b.some(q => apart(c, q) < BASE_R))).sort((a, c) => apart(a, p) - apart(c, p) || a.id - c.id);
}
const touch = (sim: Sim, l: Container[]) => { for (const c of l) sim.touched.add(c.id); };

/** Why you can't make this here, or null. Crafting pays from your pack, then from every store of the base. */
export function whyNotCraft(sim: Sim, p: Player, id: ItemId): string | null {
  const r = RECIPES.find(q => q.id === id), bench = benchAt(sim, p); if (!r) return 'You can’t make that';
  if (r.quest && !sim.quests.side[r.quest].done) return 'You don’t know how to make that yet';
  if (r.bench && !bench) return 'You need a workbench for that';
  if (r.tier && tierAt(sim, p.x, p.z) < r.tier) return r.tier === 2 ? 'You need a tool wall by the bench for that' : 'You need a tool wall and a machine shop by the bench for that';
  return has(bench ? [p.inv, ...storesAt(sim, p).map(c => c.items)] : [p.inv], r.cost) ? null : 'Not enough materials';
}

// --- putting things away ---
/** Which stores suit a thing, best first. Anything will do after those. */
function suits(it: Item): string[] {
  const k = ITEMS[it.id].kind;
  if (it.gun) return ['gunrack'];
  if (k === 'ammo' || it.id === 'molotov' || it.id === 'frag') return ['ammochest'];
  if (k === 'med') return ['medchest'];
  if (k === 'mat' || it.id === 'plank' || it.id === 'plate' || it.id === 'bottle') return ['shelving', 'bench'];
  return ['closet'];
}
function putAway(stores: Container[], it: Item): boolean {
  const want = suits(it), rank = (c: Container) => { const i = want.indexOf(c.kind); return i < 0 ? want.length : i; };
  for (const c of [...stores].sort((a, b) => rank(a) - rank(b))) if (store(c, it)) return true;
  return false;
}
/** Everything loose that isn't on the loadout you last saved or wore goes away, each to the store that suits it. */
function stashAll(sim: Sim, p: Player) {
  const stores = storesAt(sim, p); if (!stores.some(c => near(c, p, 2.6))) return say(sim, p, 'Stand at a store or the workbench');
  const keep = new Map<ItemId, number>(p.kits[p.kitOn ?? -1]?.items);
  let moved = 0, stuck = 0;
  for (const it of [...p.inv].sort((a, b) => (b.rounds ?? 0) - (a.rounds ?? 0))) { // fullest first, so those are the ones kept
    const k = it.id === 'keys' || it.id === 'flatkey' ? it.n : it.gun ? 0 : Math.min(it.n, keep.get(it.id) ?? 0);
    if (k) keep.set(it.id, keep.get(it.id)! - k);
    if (k >= it.n) continue;
    const part = k ? makeItem(it.id, it.n - k) : it, n = part.n; if (k) it.n = k;
    const all = putAway(stores, part), left = all ? 0 : part.n;
    if (left < n) moved++;
    if (left) stuck++;
    if (k) it.n += left; else if (all) p.inv.splice(p.inv.indexOf(it), 1);
  }
  touch(sim, stores);
  say(sim, p, stuck ? 'The stores are full: you still have some of it' : moved ? 'Put away what you don’t need' : 'Nothing to put away');
}

// --- loadouts ---
type Slot = 'melee' | 'vest' | 'pack';
/** Something you could wear: yours (from null) or in a store. used: how many of it are wanted. */
interface Have { it: Item; from: Container | null; slot?: Slot | number; used: number }
const mine = (p: Player): Have[] => {
  const l: Have[] = [];
  p.guns.forEach((g, i) => { if (g) l.push({ it: gunItem(g), from: null, slot: i, used: 0 }); });
  for (const slot of ['pack', 'vest', 'melee'] as const) if (p[slot]) l.push({ it: p[slot]!, from: null, slot, used: 0 });
  for (const it of p.inv) l.push({ it, from: null, used: 0 });
  return l;
};
/** Choose the best of what is here for a loadout: fullest magazines, cleanest guns, the right attachments. Changes nothing. */
function choose(p: Player, stores: Container[], k: Kit) {
  const have = [...mine(p), ...stores.flatMap(c => c.items.map((it): Have => ({ it, from: c, used: 0 })))], short: string[] = [];
  const best = (ok: (h: Have) => boolean, score: (h: Have) => number[]): Have | undefined => {
    const l = have.filter(h => !h.used && ok(h)).map(h => ({ h, s: [...score(h), h.from ? 0 : 1] })); // all else equal, your own
    return l.sort((a, b) => { for (let i = 0; i < a.s.length; i++) if (a.s[i] !== b.s[i]) return b.s[i] - a.s[i]; return 0; })[0]?.h;
  };
  const guns: (Have | undefined)[] = [0, 1, 2].map(i => {
    const w = k.guns[i]; if (!w) return undefined;
    const h = best(q => q.it.gun?.def.id === w.id, q => { const g = q.it.gun!; return [w.att.filter(a => g.att.includes(a)).length, -g.att.filter(a => !w.att.includes(a)).length, g.jam ? 0 : 1, -g.dirt, g.mag ?? -1]; });
    if (!h) short.push(weapon(w.id).name);
    else { h.used = 1; for (const a of w.att) if (!h.it.gun!.att.includes(a)) short.push(`${ITEMS[a].name} on the ${h.it.gun!.def.name}`); }
    return h;
  });
  const worn = (slot: Slot) => {
    const id = k[slot]; if (!id) return undefined;
    const h = best(q => q.it.id === id, q => [q.it.dura ?? 0]);
    if (h) h.used = 1; else short.push(ITEMS[id].name);
    return h;
  };
  const pack = worn('pack'), vest = worn('vest'), melee = worn('melee'), items: Have[] = [];
  for (const [id, n] of k.items) {
    let left = n;
    while (left > 0) { const h = best(q => q.it.id === id, q => [q.it.rounds ?? 0]); if (!h) break; h.used = Math.min(left, h.it.n); left -= h.used; items.push(h); }
    if (left > 0) short.push(left > 1 ? `${left} × ${ITEMS[id].name}` : ITEMS[id].name);
  }
  // What can't be had: keep what you have in its place.
  k.guns.forEach((w, i) => { const h = w && !guns[i] && have.find(q => !q.used && q.slot === i); if (h) { h.used = 1; guns[i] = h; } });
  const keep = (slot: Slot, h: Have | undefined) => { const q = k[slot] && !h ? have.find(o => !o.used && o.slot === slot) : undefined; if (q) q.used = 1; return q ?? h; };
  return { have, guns, pack: keep('pack', pack), vest: keep('vest', vest), melee: keep('melee', melee), items, short };
}
/** What is missing for a loadout, in words. Empty when it is all here. */
export function missing(sim: Sim, p: Player, k: Kit): string[] { return choose(p, storesAt(sim, p), k).short; }
/** Put away what isn't in it and take what is. Nothing is made or lost: what can't go back stays on you. */
function wear(sim: Sim, p: Player, k: Kit) {
  const stores = storesAt(sim, p), c = choose(p, stores, k), cramped = new Set<string>();
  const takeOut = (h: Have) => { if (h.from) h.from.items.splice(h.from.items.indexOf(h.it), 1); };
  p.inv = []; p.guns = [null, null, null]; p.pack = p.vest = p.melee = null;
  c.guns.forEach((h, i) => { if (h) { takeOut(h); p.guns[i] = h.it.gun!; } });
  for (const slot of ['pack', 'vest', 'melee'] as const) { const h = c[slot]; if (h) { takeOut(h); p[slot] = h.it; } }
  const rest: Have[] = c.have.filter(h => !h.from && !h.used);
  for (const h of c.items) {
    const each = itemKg(h.it) / h.it.n, n = Math.max(0, Math.min(h.used, Math.floor((capacityOf(p) - weightOf(p.inv) + 1e-6) / each)));
    if (n < h.used) cramped.add(ITEMS[h.it.id].name);
    if (n === h.it.n) { takeOut(h); stash(p.inv, h.it); continue; }
    if (n) { h.it.n -= n; stash(p.inv, makeItem(h.it.id, n)); }
    if (!h.from) rest.push(h); // what stays in a store is left where it is
  }
  for (const h of rest) {
    if (putAway(stores, h.it)) continue;
    const s = h.slot;
    if (typeof s === 'number' && !p.guns[s]) p.guns[s] = h.it.gun!; else if (typeof s === 'string' && !p[s]) p[s] = h.it; else p.inv.push(h.it);
  }
  if (!p.guns[p.cur]) p.cur = Math.max(0, p.guns.findIndex(g => g));
  p.reload = null; p.pump = 0; touch(sim, stores);
  const notes = [c.short.length ? `Missing: ${c.short.join(', ')}` : '', cramped.size ? `No room for: ${[...cramped].join(', ')}` : ''].filter(Boolean);
  say(sim, p, notes.length ? `${k.name}. ${notes.join('. ')}` : `${k.name} on`);
  sim.emit({ t: 'sound', id: 'swap', x: p.x, z: p.z, p: p.id });
}
const kitOf = (p: Player, name: string): Kit => {
  const n = new Map<ItemId, number>();
  for (const it of p.inv) if (!it.gun && it.id !== 'keys' && it.id !== 'flatkey') n.set(it.id, (n.get(it.id) ?? 0) + it.n);
  return { name, guns: p.guns.map(g => g && { id: g.def.id as GunId, att: [...g.att] }), melee: p.melee?.id, vest: p.vest?.id, pack: p.pack?.id, items: [...n] };
};
/** The loadout and stash-all commands. Server only. */
export function baseCmd(sim: Sim, p: Player, c: Extract<Cmd, { c: 'kit' | 'stashAll' }>) {
  if (p.action || p.climb) return;
  if (c.c === 'stashAll') return stashAll(sim, p);
  if (!sim.containers.some(q => q.kind === 'gunrack' && !q.gone && near(q, p, 2.6))) return say(sim, p, 'Loadouts are kept at a gun rack');
  const old = p.kits[c.n], set = (k: Kit | null) => { p.kits = p.kits.map((q, i) => i === c.n ? k : q); };
  if (c.op === 'clear') { set(null); if (p.kitOn === c.n) p.kitOn = undefined; return; }
  if (c.op === 'save') { const k = kitOf(p, c.name?.trim() || old?.name || `Loadout ${c.n + 1}`); set(k); p.kitOn = c.n; return say(sim, p, `${k.name} saved`); }
  if (!old) return say(sim, p, 'Nothing saved there');
  p.kitOn = c.n; wear(sim, p, old);
}

// --- surgery ---
/** Would surgery do them good? */
export function needsSurgery(q: Player): boolean { return q.alive && (q.down > 0 || q.bleed > 0 || q.hp <= 92 || WOUNDS.some(w => q[w] > 0)); }
/** Who E at this stretcher would operate on: a friend beside it before yourself. */
export function patientAt(sim: Sim, p: Player, u: Built): Player | null {
  const by = [...sim.players.values()].filter(q => q !== p && !q.away && !q.air && q.car < 0 && needsSurgery(q) && near(q, u, 1.7) && near(q, p, 2.1)).sort((a, b) => +(b.down > 0) - +(a.down > 0) || a.id - b.id);
  return by[0] ?? (needsSurgery(p) ? p : null);
}
/** Where the dressings come from: the medical cabinet first, then the other stores, then your pack. */
function dressings(sim: Sim, p: Player, u: Built) {
  const stores = storesAt(sim, u).sort((a, b) => +(b.kind === 'medchest') - +(a.kind === 'medchest')), lists = [...stores.map(c => c.items), p.inv];
  return { stores, lists, cost: has(lists, { bandage: 1 }) ? { bandage: 1 } : has(lists, { cloth: 2 }) ? { cloth: 2 } : null };
}
export const canDress = (sim: Sim, p: Player, u: Built) => !!dressings(sim, p, u).cost;
export function operate(sim: Sim, p: Player, q: Player, u: Built) {
  const { stores, lists, cost } = dressings(sim, p, u); if (!u.alive || !needsSurgery(q) || !cost) return;
  for (const [id, n] of Object.entries(cost) as [ItemId, number][]) { let left = n; for (const l of lists) { const k = Math.min(left, countOf(l, id)); if (k) consume(l, id, k); left -= k; } }
  touch(sim, stores); unhurt(q); q.bleed = 0; q.hp = SURGERY.hp; q.numb = Math.max(q.numb, SURGERY.numb);
  if (q.down > 0) { q.down = q.helped = 0; sim.emit({ t: 'up', p: q.id, by: p.id }); }
  say(sim, q, q === p ? 'Stitched and set. Good as new' : `${p.name} put you right`);
}

// --- the radio set ---
/** Tomorrow's weather, off the set at home. Later calls can hang off the same button. */
export function useRadioSet(sim: Sim, u: Built) {
  sim.emit({ t: 'sound', id: 'radio', x: u.x, z: u.z, p: 0 });
  for (let h = 0; h < 24; h += 4) { // outlook looks four hours on
    const k = outlook(sim.seed, sim.weatherClock + h, flat(u.x), u.z); if (k) return sim.banner(`Forecast: ${OUTLOOK[k].name}`, h ? 'Later on, within the day' : OUTLOOK[k].radio);
  }
  sim.banner('Forecast: nothing much', 'The next day looks quiet');
}

// --- storage under attack ---
/** Built storage takes damage; broken, it spills what it held. */
export function damageStore(sim: Sim, c: Container, dmg: number) {
  if (c.gone || !isStore(c.kind) || !sim.auth || dmg <= 0) return;
  c.hp = (c.hp ?? BUILDS[c.kind as keyof typeof BUILDS].hp) - dmg;
  if (c.hp > 0) return;
  const items = c.items; sim.removeContainer(c);
  if (items.length) { const bag = sim.addContainer('bag', c.x, c.z, c.yaw, items); bag.searched = true; sim.emit({ t: 'container', c: bag }); }
  sim.emit({ t: 'break', x: c.x, y: 0.5, z: c.z, mat: 'wood', size: 0.9 });
  for (const p of sim.players.values()) if (apart(p, c) < 40) say(sim, p, `The ${CONTAINERS[c.kind].name.toLowerCase()} has been smashed`);
}
export function blastStores(sim: Sim, x: number, z: number, r: number, dmg: number) {
  for (const c of [...sim.containers]) if (!c.gone && isStore(c.kind)) { const d = Math.hypot(c.x - x, c.z - z); if (d < r) damageStore(sim, c, dmg * (1 - d / r)); }
}
/** Brutes and butchers that are up to something next to a store break it. */
export function crushStores(sim: Sim, dt: number) {
  for (const z of sim.zombies) if ((z.type === 'brute' || z.type === 'butcher') && z.alive && (z.aware || z.ht > 0)) for (const c of sim.containers) if (!c.gone && isStore(c.kind) && near(c, z, STORE.reach)) damageStore(sim, c, STORE.crush * dt);
}
export type Stored = Item;
