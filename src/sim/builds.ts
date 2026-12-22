// Base building: what furniture breaks down into, what a workbench makes of it, and the defences you put up around a house.
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { CELL, GROUPS } from './config.ts';
import { consume, countOf, makeItem, stash, type ContainerKind, type Item, type ItemId } from './items.ts';
import { bit, P } from './rig.ts';
import type { Container, PropKind, Sim } from './sim.ts';
import { cellAt } from './structures.ts';
import { damageZombie, type Zombie } from './zombies.ts';

export type BuildKind = 'sandbag' | 'wire' | 'spikes' | 'cans';
export type PlaceKind = BuildKind | 'benchkit';
export type Bill = Partial<Record<ItemId, number>>;
/** wear runs from 0 (sound) to 3 (nearly gone): all that co-op clients are told. turn: 0 along x, 1 along z. */
export interface Built { id: number; kind: BuildKind; x: number; z: number; turn: number; hp: number; wear: number; alive: boolean; cells: number[]; col: RAPIER.Collider | null; rang: number }
export type WireBuilt = [id: number, kind: BuildKind, x: number, z: number, turn: number, wear: number]; // wear -1: gone

export const BASE_R = 18;  // defences go up within this many metres of a workbench
export const REACH = 3.2;
export const MAX_BUILDS = 150;
/** w, d: size in grid cells. time: seconds to put up. fix: what a repair costs. slow: walking speed while in it. */
export const BUILDS: Record<PlaceKind, { w: number; d: number; hp: number; time: number; fix: ItemId; slow: number }> = {
  benchkit: { w: 3, d: 2, hp: 1, time: 1.5, fix: 'plank', slow: 1 },
  sandbag: { w: 3, d: 1, hp: 1400, time: 1.4, fix: 'cloth', slow: 1 },
  wire: { w: 4, d: 2, hp: 260, time: 1.2, fix: 'scrap', slow: 0.32 },
  spikes: { w: 4, d: 1, hp: 640, time: 1, fix: 'plank', slow: 0.6 },
  cans: { w: 5, d: 1, hp: 60, time: 0.8, fix: 'scrap', slow: 1 },
};
export const isPlaceable = (id: ItemId): id is PlaceKind => id in BUILDS;

export const RECIPES: { id: ItemId; n: number; cost: Bill; bench: boolean; note: string }[] = [
  { id: 'benchkit', n: 1, cost: { plank: 4, nails: 8 }, bench: false, note: 'Put it in a house to make that your base' },
  { id: 'bandage', n: 1, cost: { cloth: 2 }, bench: false, note: 'Stops bleeding' },
  { id: 'plate', n: 1, cost: { scrap: 3, nails: 2 }, bench: true, note: 'Bolts over planks, far stronger' },
  { id: 'sandbag', n: 1, cost: { cloth: 3 }, bench: true, note: 'Cover to shoot over' },
  { id: 'wire', n: 1, cost: { scrap: 3 }, bench: true, note: 'Slows them to a crawl' },
  { id: 'spikes', n: 1, cost: { plank: 2, nails: 10 }, bench: true, note: 'Tears up legs, wears out' },
  { id: 'cans', n: 1, cost: { scrap: 1, cloth: 1 }, bench: true, note: 'Rattles when they cross it' },
];
export const WALL_COST: Bill = { plank: 2, nails: 4 };
export const FROM_PROPS: Record<PropKind, Bill> = {
  crate: { plank: 3, nails: 4 }, table: { plank: 3, nails: 4 }, chair: { plank: 1, nails: 2 }, shelf: { plank: 3, nails: 4 },
  sofa: { cloth: 3, plank: 1, nails: 2 }, bed: { cloth: 3, scrap: 1, plank: 1 }, barrel: { scrap: 3 },
};
const FROM_BOXES: Partial<Record<ContainerKind, Bill>> = {
  cabinet: { plank: 3, nails: 5 }, cupboard: { plank: 3, nails: 5 }, dresser: { plank: 3, nails: 5 }, wardrobe: { plank: 5, nails: 6 }, crate: { plank: 3, nails: 4 },
  fridge: { scrap: 4 }, medcab: { scrap: 2 }, locker: { scrap: 3 }, toolbox: { scrap: 3, nails: 6 }, goods: { scrap: 3 }, gunlocker: { scrap: 5 }, ammobox: { scrap: 2 },
  duffel: { cloth: 2 }, airdrop: { scrap: 5, cloth: 3 }, bench: { plank: 4, nails: 4 },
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
const nearBench = (sim: Sim, x: number, z: number, r: number) => { let best: Container | null = null, bd = r; for (const c of sim.containers) if (c.kind === 'bench' && !c.gone) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } } return best; };
/** The workbench you are standing at. */
export const benchAt = (sim: Sim, p: { x: number; z: number }) => nearBench(sim, p.x, p.z, 2.6);
export function craft(sim: Sim, p: { x: number; z: number; inv: Item[] }, id: ItemId, keep: (it: Item) => boolean): string | null {
  const r = RECIPES.find(q => q.id === id), bench = benchAt(sim, p); if (!r) return 'You can’t make that';
  if (r.bench && !bench) return 'You need a workbench for that';
  if (!pay(bench ? [p.inv, bench.items] : [p.inv], r.cost)) return 'Not enough materials';
  const it = makeItem(id, r.n); if (!keep(it)) { if (bench) stash(bench.items, it); else sim.dropItem(it, p.x, p.z); }
  if (bench) sim.touched.add(bench.id);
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
export function whyNot(sim: Sim, p: { x: number; z: number }, kind: PlaceKind, x: number, z: number, turn: number): string | null {
  const f = footprint(kind, x, z, turn), solid = kind === 'sandbag' || kind === 'benchkit';
  const gap = (q: { x: number; z: number }) => Math.hypot(Math.max(0, Math.abs(q.x - f.x) - f.hx), Math.max(0, Math.abs(q.z - f.z) - f.hz));
  if (gap(p) > REACH) return 'Too far away';
  if (kind !== 'benchkit' && !nearBench(sim, f.x, f.z, BASE_R)) return 'Too far from a workbench';
  for (const c of f.cells) {
    if (sim.builds.at.has(c)) return 'Something is already built there';
    if (c < 0 || sim.st.doorAt.has(c) || sim.st.windowAt.has(c) || sim.st.obstacle(c) !== 'free' || !sim.nav.cost.at(c)) return 'Something is in the way';
  }
  if (kind === 'benchkit') {
    if (![-1, 1].every(a => [-1, 1].every(b => sim.indoors(f.x + a * (f.hx - 0.1), f.z + b * (f.hz - 0.1))))) return 'A workbench goes inside a building';
    for (const d of sim.st.doors) if (d.alive && Math.abs(d.hx - f.x) < 4 && Math.abs(d.hz - f.z) < 4) { const k = d.cells.length * CELL / 2; if (gap({ x: d.hx + (d.axis === 'x' ? k : 0), z: d.hz + (d.axis === 'z' ? k : 0) }) < 0.8) return 'Keep the doorway clear'; }
  }
  if (!sim.canSee(p.x, 1.2, p.z, f.x, 1.2, f.z)) return 'You can’t reach through that';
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
    const f = footprint(kind, x, z, turn), b: Built = { id, kind, x: f.x, z: f.z, turn, hp: BUILDS[kind].hp, wear: 0, alive: true, cells: f.cells, col: null, rang: -99 };
    this.list.set(id, b); for (const c of b.cells) this.at.set(c, b); this.moved.set(id, b);
    if (kind === 'sandbag') {
      b.col = this.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(f.hx - 0.02, 0.48, f.hz - 0.05).setTranslation(f.x, 0.48, f.z).setCollisionGroups(GROUPS.wall));
      this.sim.tag(b.col, { kind: 'built', mat: 'sandbag', u: b }); this.sim.nav.touch(b.cells);
    }
    return b;
  }
  remove(b: Built) {
    if (!b.alive) return;
    b.alive = false; this.list.delete(b.id); this.moved.set(b.id, b);
    for (const c of b.cells) if (this.at.get(c) === b) this.at.delete(c);
    if (b.col) { this.sim.untag(b.col); b.col = null; this.sim.nav.touch(b.cells); }
  }
  /** The low wall in this cell, if any. */
  bag(c: number) { const b = this.at.get(c); return b?.kind === 'sandbag' ? b : null; }
  damage(b: Built, dmg: number, dx = 0, dz = 0) {
    if (!b.alive || !this.sim.auth) return;
    b.hp -= dmg;
    if (b.hp > 0) { const w = wearOf(b.hp / BUILDS[b.kind].hp); if (w !== b.wear) { b.wear = w; this.moved.set(b.id, b); } return; }
    this.remove(b); const mat = b.kind === 'sandbag' ? 'sandbag' : b.kind === 'spikes' ? 'wood' : 'metal', r = this.sim.rng;
    for (let i = 0; i < 5; i++) { const o = (i - 2) * 0.32; this.sim.spawnDebris(b.x + (b.turn ? 0 : o), 0.25, b.z + (b.turn ? o : 0), 0.16, 0.05, 0.1, mat, dx * 2 + r.range(-1, 1), 1, dz * 2 + r.range(-1, 1), r.range(0, 3)); }
    this.sim.emit({ t: 'break', x: b.x, y: 0.4, z: b.z, mat, size: 0.8 });
  }
  repair(b: Built) { b.hp = BUILDS[b.kind].hp; b.wear = 0; this.moved.set(b.id, b); }
  blast(x: number, z: number, r: number, dmg: number) { for (const b of [...this.list.values()]) { const d = Math.hypot(b.x - x, b.z - z); if (d < r) this.damage(b, dmg * (1 - d / r), (b.x - x) / (d + 0.1), (b.z - z) / (d + 0.1)); } }
  /** How much the ground here slows you. */
  slow(x: number, z: number) { const b = this.at.get(cellAt(x, z)); return b ? BUILDS[b.kind].slow : 1; }
  /** A zombie is standing in something. */
  tread(z: Zombie, dt: number) {
    const b = this.at.get(cellAt(z.x, z.z)), { sim } = this; if (!b) return;
    if (b.kind === 'wire') this.damage(b, dt * (z.type === 'brute' ? 30 : 6));
    else if (b.kind === 'cans') { if (sim.time - b.rang > 5) { b.rang = sim.time; sim.emit({ t: 'cans', x: b.x, z: b.z }); } }
    else if (b.kind === 'spikes' && (sim.tick + z.id) % 24 === 0) {
      const legs = [P.shinL, P.shinR].filter(q => z.mask & bit(q));
      damageZombie(sim, z, legs.length ? legs[sim.rng.int(legs.length)] : P.chest, 26, up, 0, false); this.damage(b, 32);
    }
  }
  wire = (b: Built): WireBuilt => [b.id, b.kind, b.x, b.z, b.turn, b.alive ? b.wear : -1];
  /** What the server says, applied to a client's copy. */
  sync([id, kind, x, z, turn, wear]: WireBuilt) { let b = this.list.get(id); if (wear < 0) { if (b) this.remove(b); return; } b ??= this.add(kind, x, z, turn, id); b.wear = wear; }
}
