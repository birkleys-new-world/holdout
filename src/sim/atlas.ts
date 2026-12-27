// What the squad has put on its map: markers, painted Xs on searched buildings, and places they only know from road signs and
// paper maps. Shared by everyone and decided by the auth copy; clients get the whole of it whenever `ver` changes.
// How it is drawn is up to src/view/map.ts.
import { flat } from './levels.ts';
import { Rng } from './rng.ts';
import type { Sim } from './sim.ts';
import { cellAt } from './structures.ts';
import { mallOf, TILE, tileKey, tileOf, tileSeed } from './tiles.ts';
import { GROUND, type Poi } from './worldgen.ts';

export const MARKS = { home: 'Home', stash: 'Stash', bench: 'Workbench', power: 'Generator', garage: 'Garage', meet: 'Meeting point', loot: 'Loot', danger: 'Danger', pin: 'Marker' } as const;
export type MarkKind = keyof typeof MARKS;
export const isMark = (k: unknown): k is MarkKind => typeof k === 'string' && Object.hasOwn(MARKS, k);
/** p: who put it there. */
export interface Mark { id: number; kind: MarkKind; name: string; x: number; z: number; p: number }
/** A road sign, and the places it names. */
export interface Sign { id: number; x: number; z: number; places: number[] }
export interface AtlasWire { marks: Mark[]; cross: [building: number, on: 0 | 1][]; hints: number[]; maps: number[] }
export const ATLAS = { marks: 40, name: 20, /** one in this many boxes indoors has a paper map in it */ maps: 130, /** boxes on each tile with a flyer for the mall in them */ flyers: 4, /** metres a sign can be read from */ read: 4.5, signs: 7 };
export const markName = (s: unknown) => String(s ?? '').replace(/[^\p{L}\p{N} _.,!?'-]/gu, '').trim().slice(0, ATLAS.name);
const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const windOf = (dx: number, dz: number) => WINDS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
/** The part of a place's name in brackets: they are written "Склад [Depot]". */
export const english = (n: string) => /\[(.+)\]/.exec(n)?.[1] ?? n;

export class Atlas {
  marks: Mark[] = []; hints = new Set<number>(); /** tiles we have a paper map of */ maps = new Set<number>(); signs: Sign[] = [];
  /** Xs put on or taken off by hand, by building. Anything not in here goes by whether its boxes were searched. */
  private crossed = new Map<number, boolean>();
  /** Goes up with every change, so the server knows to send it. */
  ver = 0;
  /** The boxes in each building, by its number in sim.map.buildings, and the boxes with a paper map in them. */
  private inside: number[][] = []; private holding = new Set<number>(); /** boxes with a flyer in them */ private flyers = new Set<number>();
  private sim: Sim; private nextId = 1;
  constructor(sim: Sim) { this.sim = sim; }

  /** A map tile was built: note which boxes are in which building, hide paper maps and put up signs. Uses its own dice, so every copy gets the same and nothing else changes. */
  tile(t: { i: number; j: number; c: number; c1: number }, pois: Poi[]) {
    const { sim } = this, B = sim.map.buildings, from = this.inside.length; for (let k = from; k < B.length; k++) this.inside.push([]);
    for (let id = t.c; id < t.c1; id++) { const c = sim.containers[id], x = flat(c.x); for (let k = from; k < B.length; k++) { const b = B[k]; if (x > b.x0 && x < b.x1 && c.z > b.z0 && c.z < b.z1) { if (c.kind !== 'bench') this.inside[k].push(id); break; } } }
    const r = new Rng(tileSeed(sim.seed, t.i, t.j) ^ 0x51f15e), boxes = this.inside.slice(from).flat(), left = boxes.slice();
    for (let n = Math.ceil(boxes.length / ATLAS.maps); n > 0 && left.length; n--) this.holding.add(left.splice(r.int(left.length), 1)[0]);
    const f = new Rng(tileSeed(sim.seed, t.i, t.j) ^ 0x3a11f1), m = mallOf(sim.seed); if (m.i !== t.i || m.j !== t.j) for (let n = 0; n < ATLAS.flyers && left.length; n++) this.flyers.add(left.splice(f.int(left.length), 1)[0]);
    this.post(t, pois, r);
  }
  /** Signs stand beside roads, well apart, and name what is within walking distance. Not camps, and nothing worth keeping quiet about. */
  private post(t: { i: number; j: number }, pois: Poi[], r: Rng) {
    const { sim } = this, ox = t.i * TILE, oz = t.j * TILE, spots: { x: number; z: number }[] = [], put: Sign[] = [], told = pois.filter(q => !q.special && q.kind !== 'camp');
    for (const road of sim.map.roads) for (let k = 1; k < road.pts.length; k++) {
      const a = road.pts[k - 1], b = road.pts[k], l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 1) continue; const nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
      for (let d = 4; d < l; d += 9) for (const s of [-1, 1]) { const o = s * (road.width / 2 + 1.4), x = a.x + (b.x - a.x) * d / l + nx * o, z = a.z + (b.z - a.z) * d / l + nz * o; if (Math.abs(x - ox) < 240 && Math.abs(z - oz) < 240) spots.push({ x, z }); }
    }
    const bare: number[] = [GROUND.road, GROUND.dirt, GROUND.lot, GROUND.water];
    for (let tries = 0; tries < 160 && put.length < ATLAS.signs && spots.length; tries++) {
      const s = spots.splice(r.int(spots.length), 1)[0]; if (put.some(q => Math.hypot(q.x - s.x, q.z - s.z) < 110)) continue;
      let ok = true; for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) { const c = cellAt(s.x + a * 0.5, s.z + b * 0.5); ok = sim.nav.cost.at(c) === 1 && !bare.includes(sim.pages.at(c)); } if (!ok || sim.indoors(s.x, s.z)) continue;
      const far = (q: Poi) => Math.hypot(q.x - s.x, q.z - s.z), places = told.filter(q => far(q) > Math.max(40, q.r + 12) && far(q) < 320).sort((a, b) => (a.kind === 'town' ? -1 : 0) - (b.kind === 'town' ? -1 : 0) || far(a) - far(b)).slice(0, 3).map(q => q.id);
      if (places.length) { const g = { id: this.signs.length, x: s.x, z: s.z, places }; put.push(g); this.signs.push(g); }
    }
  }

  /** The auth copy only: read any sign beside this player. */
  readSigns(p: { id?: number; x: number; z: number }) {
    for (const s of this.signs) {
      if (Math.hypot(flat(p.x) - s.x, p.z - s.z) > ATLAS.read) continue; const P = this.sim.map.pois, fresh = s.places.filter(q => !P[q].known && !this.hints.has(q)); if (!fresh.length) continue;
      for (const q of fresh) this.hints.add(q); this.ver++;
      if (p.id) this.sim.emit({ t: 'msg', p: p.id, text: `Road sign: ${s.places.map(q => `${english(P[q].name)} ${Math.round(Math.hypot(P[q].x - s.x, P[q].z - s.z) / 10) * 10} m ${windOf(P[q].x - s.x, P[q].z - s.z)}`).join(', ')}` });
    }
  }
  /** The auth copy only: a box was searched. Was there a paper map in it? Of this area, or the nearest one we have none of. */
  searched(id: number) {
    if (this.flyers.delete(id)) this.flyer(this.sim.containers[id]); if (!this.holding.delete(id)) return false; const c = this.sim.containers[id]; return this.paper(flat(c.x), c.z);
  }
  /** A flyer that says where the mall is. It may be so far off that the land there is not built yet, so it goes on the map as a marker. */
  flyer(c: { x: number; z: number }) {
    const m = mallOf(this.sim.seed), P = this.sim.map.pois.find(q => q.kind === 'mall'), name = 'Northern Lights Mall'; if (P?.known || this.marks.some(q => q.name === name)) return;
    const room = this.marks.length < ATLAS.marks; if (room) this.marks.push({ id: this.nextId++, kind: 'loot', name, x: m.x, z: m.z, p: 0 }); this.ver++;
    const dx = m.x - flat(c.x), dz = m.z - c.z; for (const p of this.sim.players.values()) this.sim.emit({ t: 'msg', p: p.id, text: `Flyer: ${name}, ${Math.round(Math.hypot(dx, dz) / 50) * 50} m ${windOf(dx, dz)}.${room ? ' Marked on the map (M)' : ''}` });
  }
  paper(x: number, z: number) {
    const far = (t: { i: number; j: number }) => Math.max(Math.abs(t.i - tileOf(x)), Math.abs(t.j - tileOf(z))) * 1e4 + Math.hypot(t.i * TILE - x, t.j * TILE - z);
    const t = this.sim.tiles.filter(t => !this.maps.has(tileKey(t.i, t.j)) && far(t) < 2e4).sort((a, b) => far(a) - far(b))[0]; if (!t) return false;
    this.maps.add(tileKey(t.i, t.j)); this.ver++; for (const p of this.sim.players.values()) this.sim.emit({ t: 'msg', p: p.id, text: 'Found a paper map. New places are pencilled in on the map (M)' });
    return true;
  }
  /** Do we know of this place, though nobody has been there? */
  hinted(q: Poi) { return !q.known && (this.hints.has(q.id) || (q.kind !== 'camp' && this.maps.has(tileKey(tileOf(q.x), tileOf(q.z))))); }

  /** The building standing here, or -1. */
  buildingAt(x: number, z: number) { return this.sim.map.buildings.findIndex(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1); }
  boxesIn(b: number): readonly number[] { return this.inside[b] ?? []; }
  private emptied(b: number) { const l = this.inside[b]; return !!l?.length && l.every(id => { const c = this.sim.containers[id]; return c.searched || c.gone; }); }
  /** Does this building have an X on it? */
  hasX(b: number) { return this.crossed.get(b) ?? this.emptied(b); }
  cross(b: number, on: boolean) { if (!this.sim.map.buildings[b] || this.hasX(b) === on) return; if (this.emptied(b) === on) this.crossed.delete(b); else this.crossed.set(b, on); this.ver++; }

  /** Put up a marker, or change the one with this id. */
  mark(p: number, id: number, kind: MarkKind, name: string, x: number, z: number) {
    const old = this.marks.find(m => m.id === id); if (old) Object.assign(old, { kind, name: markName(name), x, z });
    else { if (id) return; if (this.marks.length >= ATLAS.marks) { this.sim.emit({ t: 'msg', p, text: 'The map is full of markers. Remove one first' }); return; } this.marks.push({ id: this.nextId++, kind, name: markName(name), x, z, p }); }
    this.ver++;
  }
  unmark(id: number) { const n = this.marks.length; this.marks = this.marks.filter(m => m.id !== id); if (this.marks.length !== n) this.ver++; }
  /** Dev tools: a blank map again. */
  forget() { this.marks = []; this.hints.clear(); this.maps.clear(); this.crossed.clear(); this.ver++; }

  wire(): AtlasWire { return { marks: this.marks.map(m => ({ ...m })), cross: [...this.crossed].map(([b, on]) => [b, on ? 1 : 0]), hints: [...this.hints], maps: [...this.maps] }; }
  sync(w: AtlasWire) { this.marks = w.marks; this.crossed = new Map(w.cross.map(([b, on]) => [b, !!on])); this.hints = new Set(w.hints); this.maps = new Set(w.maps); this.ver++; }
}
