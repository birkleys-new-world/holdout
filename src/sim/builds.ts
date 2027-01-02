// Base building: what furniture breaks down into, what a workbench makes of it, and the defences you put up around a house.
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { CELL, GROUPS, isBig } from './config.ts';
import { consume, countOf, makeItem, stash, type StoreKind, type ContainerKind, type Item, type ItemId } from './items.ts';
import { bit, P } from './rig.ts';
import type { Container, PropKind, Sim } from './sim.ts';
import { flat, level, STOREY } from './levels.ts';
import { cellAt, cellX, cellZ } from './structures.ts';
import { damageZombie, type Zombie } from './zombies.ts';
import type { SideId } from './quests.ts';
import { blastStores, crushStores, isStore, storesAt, store, whyNotCraft } from './base.ts';
import type { Player } from './player.ts';

export type BuildKind = 'sandbag' | 'wire' | 'spikes' | 'cans' | 'generator' | 'flood' | 'rope'
  | 'barrier' | 'hesco' | 'toolwall' | 'machines' | 'stretcher' | 'hammock' | 'bed' | 'heater' | 'lamp' | 'radioset' | 'muffler';
/** benchkit and the storage furniture become containers when put down; the rest become a Built. */
export type PlaceKind = BuildKind | 'benchkit' | StoreKind;
export type Bill = Partial<Record<ItemId, number>>;
/** wear runs from 0 (sound) to 3 (nearly gone): all that co-op clients are told. turn: 0 along x, 1 along z; for a floodlight, eighths of a circle; for a rope, which way it hangs (floors.ts).
 *  on, fuel: generators only, fuel in seconds of running. */
export interface Built { id: number; kind: BuildKind; x: number; z: number; turn: number; hp: number; wear: number; alive: boolean; cells: number[]; col: RAPIER.Collider | null; rang: number; on: boolean; fuel: number }
export type WireBuilt = [id: number, kind: BuildKind, x: number, z: number, turn: number, wear: number, on?: 0 | 1, fuel?: number]; // wear -1: gone

export const BASE_R = 18;  // defences go up within this many metres of a workbench
export const REACH = 3.2;
export const MAX_BUILDS = 400;
/** One can runs a generator for `can` seconds; its tank holds `tank`. `noise`: how far off it is heard, outdoors and in. */
export const POWER = { can: 80, tank: 240, cable: 14, lamps: 4, apart: 30, noise: [42, 26], /** a generator housing this close makes it this much quieter */ muffle: [2.5, 0.35] };
/** A floodlight's cone: half-angle in radians, reach, height of the lamp, and how far it is tipped down. */
export const FLOOD = { angle: 0.7, range: 27, y: 2.02, tip: 0.3, sight: 1.2 };
/** How many ways round a thing can be put down. */
/** A lamp up on a roof points further down, at the ground some way out. */
export const tipOf = (storey: number) => storey ? Math.atan((FLOOD.y + storey * STOREY) / 12) : FLOOD.tip;
export const turnsOf = (k: PlaceKind) => k === 'flood' ? 8 : k === 'rope' ? 1 : 2;
export const yawOf = (k: PlaceKind, turn: number) => k === 'flood' ? turn * Math.PI / 4 : k === 'rope' ? [Math.PI / 2, -Math.PI / 2, 0, Math.PI][turn] : turn ? Math.PI / 2 : 0;
/** Half the height of things that stand in the way. */
const SOLID: Partial<Record<PlaceKind, number>> = { sandbag: 0.48, generator: 0.36, barrier: 0.55, hesco: 0.65, toolwall: 0.9, machines: 0.5, stretcher: 0.4, bed: 0.25, heater: 0.45, radioset: 0.45, muffler: 0.4 };
/** w, d: size in grid cells. time: seconds to put up. fix: what a repair costs. slow: walking speed while in it. */
export const BUILDS: Record<PlaceKind, { w: number; d: number; hp: number; time: number; fix: ItemId; slow: number }> = {
  benchkit: { w: 3, d: 2, hp: 1, time: 1.5, fix: 'plank', slow: 1 },
  sandbag: { w: 3, d: 1, hp: 1400, time: 1.4, fix: 'cloth', slow: 1 },
  wire: { w: 4, d: 2, hp: 260, time: 1.2, fix: 'scrap', slow: 0.32 },
  spikes: { w: 4, d: 1, hp: 640, time: 1, fix: 'plank', slow: 0.6 },
  cans: { w: 5, d: 1, hp: 60, time: 0.8, fix: 'scrap', slow: 1 },
  generator: { w: 2, d: 1, hp: 800, time: 1.8, fix: 'scrap', slow: 1 },
  flood: { w: 1, d: 1, hp: 240, time: 1.2, fix: 'scrap', slow: 1 },
  rope: { w: 1, d: 1, hp: 60, time: 1.4, fix: 'cloth', slow: 1 },
  barrier: { w: 4, d: 1, hp: 2000, time: 1.8, fix: 'plank', slow: 1 }, hesco: { w: 3, d: 2, hp: 5200, time: 2.4, fix: 'scrap', slow: 1 },
  toolwall: { w: 3, d: 1, hp: 300, time: 2, fix: 'plank', slow: 1 }, machines: { w: 3, d: 2, hp: 700, time: 3, fix: 'scrap', slow: 1 },
  stretcher: { w: 2, d: 4, hp: 260, time: 2, fix: 'scrap', slow: 1 }, hammock: { w: 2, d: 4, hp: 90, time: 1.6, fix: 'cloth', slow: 0.7 }, bed: { w: 2, d: 4, hp: 260, time: 2.2, fix: 'plank', slow: 1 },
  heater: { w: 1, d: 1, hp: 400, time: 1.6, fix: 'scrap', slow: 1 }, lamp: { w: 1, d: 1, hp: 40, time: 0.8, fix: 'scrap', slow: 1 }, radioset: { w: 2, d: 1, hp: 120, time: 1.6, fix: 'scrap', slow: 1 }, muffler: { w: 3, d: 1, hp: 500, time: 1.6, fix: 'scrap', slow: 1 },
  closet: { w: 2, d: 1, hp: 320, time: 1.8, fix: 'plank', slow: 1 }, shelving: { w: 3, d: 1, hp: 220, time: 1.6, fix: 'plank', slow: 1 }, gunrack: { w: 3, d: 1, hp: 360, time: 1.8, fix: 'scrap', slow: 1 }, ammochest: { w: 2, d: 1, hp: 420, time: 1.4, fix: 'scrap', slow: 1 }, medchest: { w: 2, d: 1, hp: 240, time: 1.4, fix: 'scrap', slow: 1 },
};
export const isPlaceable = (id: ItemId): id is PlaceKind => id in BUILDS;

/** How the build menu is sorted. */
export type BuildGroup = 'supplies' | 'workshop' | 'defence' | 'storage' | 'medical' | 'power' | 'comfort';
export const GROUPS_OF: [BuildGroup, string][] = [['supplies', 'Supplies'], ['workshop', 'Workshop'], ['defence', 'Defences'], ['storage', 'Storage'], ['medical', 'Medical'], ['power', 'Power'], ['comfort', 'Rest and comfort']];
/** tier: how good the workshop must be (base.ts tierAt): 1 a workbench, 2 with a tool wall, 3 with a machine shop as well. */
export interface Recipe { id: ItemId; n: number; cost: Bill; bench: boolean; note: string; group: BuildGroup; tier?: 2 | 3; /** known only once this side quest is done */ quest?: SideId }
export const RECIPES: Recipe[] = [
  { id: 'benchkit', n: 1, cost: { plank: 4, nails: 8 }, bench: false, group: 'workshop', note: 'Put it in a house to make that your base' },
  { id: 'bandage', n: 1, cost: { cloth: 2 }, bench: false, group: 'medical', note: 'Stops bleeding' },
  { id: 'splint', n: 1, cost: { plank: 1, cloth: 2 }, bench: false, group: 'medical', note: 'Fixes a broken arm or leg' },
  { id: 'molotov', n: 2, cost: { bottle: 2, cloth: 1, fuel: 1 }, bench: false, group: 'supplies', note: 'Sets the ground and anything wooden alight' },
  { id: 'rope', n: 1, cost: { cloth: 4 }, bench: false, group: 'supplies', note: 'Tie it at an upstairs window or ledge and climb down' },
  { id: 'plate', n: 1, cost: { scrap: 3, nails: 2 }, bench: true, group: 'supplies', note: 'Bolts over planks, far stronger' },
  { id: 'sandbag', n: 1, cost: { cloth: 3 }, bench: true, group: 'defence', note: 'Cover to shoot over' },
  { id: 'wire', n: 1, cost: { scrap: 3 }, bench: true, group: 'defence', note: 'Slows them to a crawl' },
  { id: 'spikes', n: 1, cost: { plank: 2, nails: 10 }, bench: true, group: 'defence', note: 'Tears up legs, wears out' },
  { id: 'cans', n: 1, cost: { scrap: 1, cloth: 1 }, bench: true, group: 'defence', note: 'Rattles when they cross it' },
  { id: 'generator', n: 1, cost: { scrap: 12, nails: 10 }, bench: true, group: 'power', note: 'Runs 4 floodlights. Loud, needs fuel' },
  { id: 'flood', n: 1, cost: { scrap: 4, nails: 2 }, bench: true, group: 'power', note: 'Lights up the ground, needs power' },
  { id: 'toolwall', n: 1, cost: { plank: 4, scrap: 4, nails: 12 }, bench: true, group: 'workshop', note: 'Near the bench it makes this a workshop: better things to build' },
  { id: 'machines', n: 1, cost: { scrap: 14, plate: 2, battery: 1 }, bench: true, group: 'workshop', tier: 2, note: 'With a tool wall: the best there is to build' },
  { id: 'barrier', n: 1, cost: { plank: 4, nails: 12 }, bench: true, group: 'defence', tier: 2, note: 'Longer and tougher than sandbags' },
  { id: 'hesco', n: 1, cost: { scrap: 6, cloth: 4 }, bench: true, group: 'defence', tier: 3, note: 'Takes a brute a long while' },
  { id: 'shelving', n: 1, cost: { plank: 3, scrap: 1, nails: 6 }, bench: true, group: 'storage', note: 'Room for materials' },
  { id: 'closet', n: 1, cost: { plank: 6, nails: 10 }, bench: true, group: 'storage', note: 'Holds a lot of anything' },
  { id: 'gunrack', n: 1, cost: { plank: 4, scrap: 3, nails: 8 }, bench: true, group: 'storage', tier: 2, note: 'Keeps guns, and the loadouts you save' },
  { id: 'ammochest', n: 1, cost: { plank: 2, scrap: 4 }, bench: true, group: 'storage', tier: 2, note: 'Ammo and things to throw' },
  { id: 'medchest', n: 1, cost: { scrap: 4, cloth: 2 }, bench: true, group: 'medical', note: 'Keeps medicine where the stretcher can use it' },
  { id: 'stretcher', n: 1, cost: { scrap: 5, cloth: 4 }, bench: true, group: 'medical', tier: 2, note: 'Surgery: sets every injury right' },
  { id: 'muffler', n: 1, cost: { scrap: 6, cloth: 2 }, bench: true, group: 'power', tier: 3, note: 'Beside a generator: far quieter' },
  { id: 'lamp', n: 1, cost: { scrap: 3 }, bench: true, group: 'power', tier: 2, note: 'Light indoors, needs power' },
  { id: 'hammock', n: 1, cost: { cloth: 6, plank: 1 }, bench: true, group: 'comfort', note: 'Somewhere to sleep' },
  { id: 'bed', n: 1, cost: { plank: 5, cloth: 6, nails: 10 }, bench: true, group: 'comfort', tier: 2, note: 'Better sleep than a hammock' },
  { id: 'heater', n: 1, cost: { scrap: 5, nails: 4 }, bench: true, group: 'comfort', tier: 2, note: 'Warm and dry: you sleep better' },
  { id: 'radioset', n: 1, cost: { scrap: 6, battery: 1 }, bench: true, group: 'comfort', tier: 3, note: 'Hear the forecast at home' },
  // Learned from side quests.
  { id: 'medkit', group: 'medical', n: 1, cost: { cloth: 4, bottle: 2 }, bench: true, note: 'Dresses the worst wounds', quest: 'scientist' },
  { id: 'pills', group: 'medical', n: 1, cost: { bottle: 2, cloth: 1 }, bench: true, note: 'Takes the pain away for a while', quest: 'scientist' },
  { id: 'suppressor', group: 'supplies', n: 1, cost: { scrap: 8, cloth: 2 }, bench: true, note: 'Fits a gun, keeps it quiet', quest: 'ghost' },
  { id: 'vest1', group: 'supplies', n: 1, cost: { scrap: 10, cloth: 6 }, bench: true, note: 'Takes some of the hurt', quest: 'butcher' },
];
/** The ones the squad knows how to make. */
export const recipesFor = (sim: Sim) => RECIPES.filter(r => !r.quest || sim.quests.side[r.quest].done);
export const WALL_COST: Bill = { plank: 2, nails: 4 };
/** Barricading a staircase, and building a broken one again. */
export const BAR_COST: Bill = { plank: 4, nails: 8 }, STAIR_COST: Bill = { plank: 6, nails: 12 };
export const FROM_PROPS: Record<PropKind, Bill> = {
  crate: { plank: 3, nails: 4 }, table: { plank: 3, nails: 4 }, chair: { plank: 1, nails: 2 }, shelf: { plank: 3, nails: 4 },
  sofa: { cloth: 3, plank: 1, nails: 2 }, bed: { cloth: 3, scrap: 1, plank: 1 }, barrel: { scrap: 3 }, wreck: { scrap: 6 },
  dbed: { cloth: 4, scrap: 1, plank: 2 }, toilet: { scrap: 1 }, basin: { scrap: 1 }, bath: { scrap: 3 }, coffee: { plank: 2, nails: 2 }, armchair: { cloth: 2, plank: 1, nails: 2 }, plant: { plank: 1 }, hay: { cloth: 1 },
  hbed: { scrap: 3, cloth: 2 }, gurney: { scrap: 2, cloth: 1 }, wheelchair: { scrap: 2, cloth: 1 }, ivstand: { scrap: 1 }, divider: { cloth: 2, scrap: 1 }, optable: { scrap: 4 }, scanner: { scrap: 8 }, counter: { plank: 4, nails: 4 }, seats: { scrap: 2 }, labbench: { plank: 3, scrap: 1 }, coldroom: { scrap: 6 }, vent: { scrap: 5 }, pram: { scrap: 1, cloth: 1 }, bike: { scrap: 2 }, piano: { plank: 5, nails: 6 }, cot: { plank: 2, cloth: 1 }, mattress: { cloth: 3 },
  schooldesk: { plank: 1, scrap: 1 }, blackboard: { plank: 3, nails: 2 }, lockers: { scrap: 4 }, lunchtable: { plank: 4, nails: 4 }, campcot: { cloth: 2, scrap: 1 }, bleacher: { plank: 6, nails: 8 }, hoop: { scrap: 4 }, hoserack: { cloth: 4, scrap: 2 }, trolley: { scrap: 2 }, planter: { scrap: 1 }, mallbench: { plank: 3, nails: 2 }, kiosk: { plank: 4, nails: 4, scrap: 1 }, mannequin: { cloth: 1 }, arcade: { plank: 2, scrap: 3 }, treadmill: { scrap: 4 }, screen: { cloth: 6, plank: 2 },
};
const FROM_BOXES: Partial<Record<ContainerKind, Bill>> = {
  closet: { plank: 5, nails: 6 }, shelving: { plank: 2, scrap: 1, nails: 3 }, gunrack: { plank: 3, scrap: 2, nails: 4 }, ammochest: { plank: 1, scrap: 3 }, medchest: { scrap: 3, cloth: 1 },
  cabinet: { plank: 3, nails: 5 }, cupboard: { plank: 3, nails: 5 }, dresser: { plank: 3, nails: 5 }, wardrobe: { plank: 5, nails: 6 }, crate: { plank: 3, nails: 4 },
  fridge: { scrap: 4 }, medcab: { scrap: 2 }, locker: { scrap: 3 }, toolbox: { scrap: 3, nails: 6 }, goods: { scrap: 3 }, gunlocker: { scrap: 5 }, ammobox: { scrap: 2 },
  duffel: { cloth: 2 }, airdrop: { scrap: 5, cloth: 3 }, bench: { plank: 4, nails: 4 },
  nightstand: { plank: 2, nails: 2 }, desk: { plank: 3, nails: 4 }, bookcase: { plank: 4, nails: 4 }, tvstand: { plank: 2, scrap: 1 }, filing: { scrap: 3 }, stove: { scrap: 4 }, sink: { scrap: 2, plank: 1 }, washer: { scrap: 4 },
  bin: { scrap: 1 }, register: { plank: 2, scrap: 1 }, cooler: { scrap: 4 }, vending: { scrap: 5 }, mailbox: { scrap: 1 }, medcart: { scrap: 2 }, postboxes: { scrap: 3 }, backpack: { cloth: 1 }, reliefbox: { plank: 2, nails: 3 }, gearrack: { plank: 2, cloth: 2 }, clothesrack: { cloth: 3, scrap: 1 }, display: { scrap: 1, plank: 1 }, toolshelf: { plank: 3, nails: 2 }, sportrack: { plank: 3, nails: 2 }, medshelf: { scrap: 3 },
};
/** What an emptied container can be broken down into, if anything. */
export const strippable = (c: Container): Bill | undefined => c.searched && !c.gone && !c.items.length ? FROM_BOXES[c.kind] : undefined;
export const billItems = (b: Bill): Item[] => (Object.keys(b) as ItemId[]).map(id => makeItem(id, b[id]));

export const has = (lists: Item[][], b: Bill) => (Object.keys(b) as ItemId[]).every(id => lists.reduce((s, l) => s + countOf(l, id), 0) >= b[id]!);
/** Take the materials from the first list, then the next. All or nothing. */
export function pay(lists: Item[][], b: Bill) {
  if (!has(lists, b)) return false;
  for (const id of Object.keys(b) as ItemId[]) { let n = b[id]!; for (const l of lists) { const k = Math.min(n, countOf(l, id)); if (k) consume(l, id, k); n -= k; } }
  return true;
}
const nearBench = (sim: Sim, x: number, z: number, r: number, any = false) => { /* any: whatever storey it is on */ let best: Container | null = null, bd = r; for (const c of sim.containers) if (c.kind === 'bench' && !c.gone) { const d = Math.hypot(any ? flat(c.x) - flat(x) : c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } } return best; };
/** The workbench you are standing at. */
export const benchAt = (sim: Sim, p: { x: number; z: number }) => nearBench(sim, p.x, p.z, 2.6);
export function craft(sim: Sim, p: Player, id: ItemId, keep: (it: Item) => boolean): string | null {
  const no = whyNotCraft(sim, p, id); if (no) return no;
  const r = RECIPES.find(q => q.id === id)!, stores = benchAt(sim, p) ? storesAt(sim, p) : [];
  pay([p.inv, ...stores.map(c => c.items)], r.cost);
  const it = makeItem(id, r.n); if (!keep(it) && !stores.some(c => store(c, it))) sim.dropItem(it, p.x, p.z); // too heavy: into a store, else the floor
  for (const c of stores) sim.touched.add(c.id);
  return null;
}

/** Line a thing up with the grid. */
export function footprint(kind: PlaceKind, x: number, z: number, turn: number) {
  const b = BUILDS[kind], w = turn ? b.d : b.w, d = turn ? b.w : b.d, snap = (v: number, n: number) => n % 2 ? (Math.floor(v / CELL) + 0.5) * CELL : Math.round(v / CELL) * CELL;
  const cx = snap(x, w), cz = snap(z, d), cells: number[] = [];
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) cells.push(cellAt(cx + (i - (w - 1) / 2) * CELL, cz + (j - (d - 1) / 2) * CELL));
  return { x: cx, z: cz, cells, hx: w * CELL / 2, hz: d * CELL / 2 };
}
/** Why this can't go here, or null if it can. The screen and the server both ask. */
export function whyNot(sim: Sim, p: { x: number; z: number }, kind: PlaceKind, x: number, z: number, turn: number, /** the dev buttons put things down from across the house */ far = false): string | null {
  if (kind === 'rope') {
    const l = sim.floors.ledge(p.x, p.z, x - p.x, z - p.z); if (!l) return level(p.x) ? 'Stand at a window or an edge with clear ground below' : 'Ropes go upstairs, at a window or a ledge';
    if (sim.builds.at.has(l.c)) return 'Something is already built there'; return null;
  }
  const f = footprint(kind, x, z, turn), box = kind === 'benchkit' || isStore(kind), solid = !!SOLID[kind] || box;
  const gap = (q: { x: number; z: number }) => Math.hypot(Math.max(0, Math.abs(q.x - f.x) - f.hx), Math.max(0, Math.abs(q.z - f.z) - f.hz));
  if (!far && gap(p) > REACH) return 'Too far away';
  if (kind !== 'benchkit' && !nearBench(sim, f.x, f.z, BASE_R, true)) return 'Too far from a workbench';
  for (const c of f.cells) {
    if (sim.builds.at.has(c)) return 'Something is already built there';
    if (c < 0 || sim.st.doorAt.has(c) || sim.st.windowAt.has(c) || sim.st.obstacle(c) !== 'free' || !sim.nav.cost.at(c)) return 'Something is in the way';
  }
  if (kind === 'benchkit') {
    if (![-1, 1].every(a => [-1, 1].every(b => { const u = f.x + a * (f.hx - 0.1), v = f.z + b * (f.hz - 0.1); return sim.indoors(u, v) || (level(u) > 0 && !!sim.floors.tallAt(u, v) && sim.floors.floorAt(u, v)); }))) return 'A workbench goes inside a building or on its roof';
  }
  if (box || far) for (const d of sim.st.doors) if (d.alive && Math.abs(d.hx - f.x) < 4 && Math.abs(d.hz - f.z) < 4) { const k = d.cells.length * CELL / 2; if (gap({ x: d.hx + (d.axis === 'x' ? k : 0), z: d.hz + (d.axis === 'z' ? k : 0) }) < 0.8) return 'Keep the doorway clear'; }
  if (kind === 'flood' && sim.indoors(f.x, f.z)) return 'Floodlights go outside';
  if (kind === 'generator') for (const b of sim.builds.list.values()) if (b.kind === 'generator' && Math.hypot(flat(b.x) - flat(f.x), b.z - f.z) < POWER.apart) return 'There is already a generator here';
  if (!far && !sim.canSee(p.x, 1.2, p.z, f.x, 1.2, f.z)) return 'You can’t reach through that';
  if (solid) {
    for (const q of sim.players.values()) if (q.alive && gap(q) < 0.28) return q === p ? 'Too close: aim a little further away' : 'Someone is standing there';
    for (const q of sim.zombies) if (gap(q) < 0.25) return 'Someone is standing there';
    for (const o of sim.props) { const t = o.body.translation(); if (Math.abs(t.x - f.x) < 2 && Math.abs(t.z - f.z) < 2 && gap(t) < 0.25) return 'Furniture is in the way'; }
  }
  if (kind !== 'benchkit' && sim.builds.list.size >= MAX_BUILDS) return 'Your base has all the defences it can take';
  return null;
}

const wearOf = (k: number) => k > 0.75 ? 0 : k > 0.5 ? 1 : k > 0.25 ? 2 : 3, up = new Vector3(0, 0.2, 0);
export class Builds {
  sim: Sim; list = new Map<number, Built>(); at = new Map<number, Built>();
  /** Changed since the server last told its clients. */
  moved = new Map<number, Built>();
  private next = 1;
  constructor(sim: Sim) { this.sim = sim; }

  add(kind: BuildKind, x: number, z: number, turn: number, id = this.next++): Built {
    const f = footprint(kind, x, z, turn), b: Built = { id, kind, x: f.x, z: f.z, turn, hp: BUILDS[kind].hp, wear: 0, alive: true, cells: f.cells, col: null, rang: -99, on: false, fuel: 0 }, tall = SOLID[kind];
    this.list.set(id, b); for (const c of b.cells) this.at.set(c, b); this.moved.set(id, b); this.wired = null;
    if (tall) {
      b.col = this.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(f.hx - 0.02, tall, f.hz - 0.05).setTranslation(f.x, tall, f.z).setCollisionGroups(GROUPS.wall));
      this.sim.tag(b.col, { kind: 'built', mat: kind === 'sandbag' ? 'sandbag' : 'metal', u: b }); this.sim.nav.touch(b.cells);
    }
    return b;
  }
  remove(b: Built) {
    if (!b.alive) return;
    b.alive = b.on = false; this.list.delete(b.id); this.moved.set(b.id, b); this.wired = null;
    for (const c of b.cells) if (this.at.get(c) === b) this.at.delete(c);
    if (b.col) { this.sim.untag(b.col); b.col = null; this.sim.nav.touch(b.cells); }
  }
  /** The low, solid thing in this cell, if any. */
  bag(c: number) { const b = this.at.get(c); return b && SOLID[b.kind] ? b : null; }
  damage(b: Built, dmg: number, dx = 0, dz = 0) {
    if (!b.alive || !this.sim.auth) return;
    b.hp -= dmg;
    if (b.hp > 0) { const w = wearOf(b.hp / BUILDS[b.kind].hp); if (w !== b.wear) { b.wear = w; this.moved.set(b.id, b); } return; }
    this.remove(b); const mat = b.kind === 'sandbag' ? 'sandbag' : b.kind === 'spikes' ? 'wood' : b.kind === 'rope' ? 'fabric' : 'metal', r = this.sim.rng;
    for (let i = 0; i < 5; i++) { const o = (i - 2) * 0.32; this.sim.spawnDebris(b.x + (b.turn ? 0 : o), 0.25, b.z + (b.turn ? o : 0), 0.16, 0.05, 0.1, mat, dx * 2 + r.range(-1, 1), 1, dz * 2 + r.range(-1, 1), r.range(0, 3)); }
    this.sim.emit({ t: 'break', x: b.x, y: 0.4, z: b.z, mat, size: 0.8 });
    if (b.kind === 'generator' && b.fuel > 0) this.sim.fire.splash(b.x, b.z, 1.4, this.sim.shooter);
  }
  // --- power ---
  private wired: { g: Built; l: Built }[] | null = null; private gens: Built[] = [];
  /** Which generator feeds which floodlight: the nearest few within reach of the cable. */
  get cables() {
    if (this.wired) return this.wired;
    const all = [...this.list.values()].sort((a, b) => a.id - b.id), used = new Set<Built>(); this.wired = []; this.gens = all.filter(g => g.kind === 'generator');
    for (const g of this.gens) {
      const near = all.filter(l => l.kind === 'flood' && !used.has(l)).map(l => ({ l, d: Math.hypot(flat(l.x) - flat(g.x), l.z - g.z, (level(l.x) - level(g.x)) * STOREY) })).filter(q => q.d < POWER.cable).sort((a, b) => a.d - b.d || a.l.id - b.l.id);
      for (const { l } of near.slice(0, POWER.lamps)) { used.add(l); this.wired.push({ g, l }); }
    }
    return this.wired;
  }
  /** The generator feeding this floodlight. */
  source(l: Built) { return this.cables.find(c => c.l === l)?.g ?? null; }
  switch(g: Built, on: boolean) {
    if (!g.alive || g.on === on || (on && g.fuel <= 0)) return;
    g.on = on; this.moved.set(g.id, g); this.sim.emit({ t: 'sound', id: on ? 'genstart' : 'genstop', x: g.x, z: g.z });
  }
  refuel(g: Built) { g.fuel = Math.min(POWER.tank, g.fuel + POWER.can); this.moved.set(g.id, g); }
  /** Burn fuel and make a racket. */
  update(dt: number) {
    const { sim } = this;
    for (const g of this.list.values()) if (g.on) {
      const was = Math.ceil(g.fuel / 10); g.fuel = Math.max(0, g.fuel - dt * sim.rate); if (Math.ceil(g.fuel / 10) !== was) this.moved.set(g.id, g);
      if (g.fuel <= 0) { this.switch(g, false); for (const p of sim.players.values()) if (Math.hypot(p.x - g.x, p.z - g.z) < 40) sim.emit({ t: 'msg', p: p.id, text: 'The generator has run dry' }); continue; }
      // Steady, so it never drowns out a gunshot somewhere else.
      const n = sim.noiseAt; if ((sim.tick + g.id) % 60 === 0 && (!n || Math.hypot(n.x - g.x, n.z - g.z) < 3)) sim.noise(g.x, g.z, POWER.noise[+sim.indoors(g.x, g.z)] * (this.muffled(g) ? POWER.muffle[1] : 1));
    }
    if (sim.auth && sim.tick % 30 === 0) crushStores(sim, 0.5);
  }
  /** Is there a generator housing beside it? */
  muffled(g: Built) { for (const b of this.list.values()) if (b.kind === 'muffler' && Math.hypot(b.x - g.x, b.z - g.z) < POWER.muffle[0]) return true; return false; }
  /** A lamp burns while a running generator is within a cable's length. */
  lampOn(l: Built) { for (const g of this.list.values()) if (g.on && g.kind === 'generator' && Math.hypot(flat(l.x) - flat(g.x), l.z - g.z, (level(l.x) - level(g.x)) * STOREY) < POWER.cable) return true; return false; }
  /** Is this spot in the beam of a floodlight that is on? */
  lit(x: number, z: number) {
    for (const { g, l } of this.cables) if (g.on) { const up = level(l.x) - level(x); if (up < 0) continue; const dx = flat(x) - flat(l.x), dz = z - l.z, d = Math.hypot(dx, dz), a = yawOf('flood', l.turn); if (d < 1 || (d < FLOOD.range * 0.7 && (dx * Math.sin(a) + dz * Math.cos(a)) / d > Math.cos(FLOOD.angle * 0.9))) { if (!up || this.sim.canSee(l.x, FLOOD.sight, l.z, x, FLOOD.sight, z)) return true; } }
    return false;
  }
  /** A running generator or a burning floodlight close enough to draw a zombie that has nobody to chase. */
  lure(x: number, z: number): Built | null {
    let best: Built | null = null, bd = 8;
    const look = (b: Built, r: number) => { const d = Math.hypot(b.x - x, b.z - z); if (d < Math.min(r, bd)) { bd = d; best = b; } };
    const { cables } = this; for (const b of this.gens) if (b.on) look(b, 8);
    for (const { g, l } of cables) if (g.on) look(l, 3);
    return best;
  }
  /** Where this rope comes down, and how far that is. Null when it is no use any more. */
  drop(b: Built) { const h = this.sim.floors.hang(cellAt(b.x, b.z), b.turn); return h && { x: cellX(h.foot), z: cellZ(h.foot), h: h.h }; }
  repair(b: Built) { b.hp = BUILDS[b.kind].hp; b.wear = 0; this.moved.set(b.id, b); }
  blast(x: number, z: number, r: number, dmg: number) { blastStores(this.sim, x, z, r, dmg); for (const b of [...this.list.values()]) { const d = Math.hypot(b.x - x, b.z - z); if (d < r) this.damage(b, dmg * (1 - d / r), (b.x - x) / (d + 0.1), (b.z - z) / (d + 0.1)); } }
  /** How much the ground here slows you. */
  slow(x: number, z: number) { const b = this.at.get(cellAt(x, z)); return b ? BUILDS[b.kind].slow : 1; }
  /** A zombie is standing in something. */
  tread(z: Zombie, dt: number) {
    const b = this.at.get(cellAt(z.x, z.z)), { sim } = this; if (!b) return;
    if (b.kind === 'wire' && z.type === 'crawler') return; // under it
    if (b.kind === 'wire') this.damage(b, dt * (isBig(z.type) ? 30 : 6));
    else if (b.kind === 'cans') { if (sim.time - b.rang > 5) { b.rang = sim.time; sim.emit({ t: 'cans', x: b.x, z: b.z }); } }
    else if (b.kind === 'spikes' && (sim.tick + z.id) % 24 === 0) {
      const legs = [P.shinL, P.shinR].filter(q => z.mask & bit(q));
      damageZombie(sim, z, legs.length ? legs[sim.rng.int(legs.length)] : P.chest, 26, up, 0, false); this.damage(b, 32);
    }
  }
  wire = (b: Built): WireBuilt => { const w: WireBuilt = [b.id, b.kind, b.x, b.z, b.turn, b.alive ? b.wear : -1]; if (b.kind === 'generator') w.push(b.on ? 1 : 0, Math.ceil(b.fuel / 10) * 10); return w; };
  /** What the server says, applied to a client's copy. */
  sync([id, kind, x, z, turn, wear, on, fuel]: WireBuilt) { let b = this.list.get(id); if (wear < 0) { if (b) this.remove(b); return; } b ??= this.add(kind, x, z, turn, id); b.wear = wear; b.on = !!on; b.fuel = fuel ?? 0; }
}
