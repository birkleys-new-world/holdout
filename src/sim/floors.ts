// Upper storeys. Every system in the game works on a flat 2D world, so an upstairs is simply another piece of that flat world,
// shifted a long way east: storey k of a building lies at x + k * OFF. Walls, doors, boards, fire, furniture and building all work up
// there unchanged, and floors can't touch each other by accident. This file knows how the storeys fit together: stairs, falling,
// and how a bullet or a glance passes from one to the next. Drawing puts each storey back where it belongs (view/storeys.ts).
import RAPIER from '@dimforge/rapier3d-compat';
import { CELL, GRID, GROUPS, ROWS, STRIDE, type Mat } from './config.ts';
import { CONTAINERS, makeItem, rareFinds, rollLoot, type ContainerKind } from './items.ts';
import { placeOfRole, settle, type Place } from './loot.ts';
import type { Corpse } from './ragdoll.ts';
import { Rng } from './rng.ts';
import { PROPS, type PropKind, type Sim } from './sim.ts';
import { CHUNK } from './stream.ts';
import { Furnisher, type Role } from './rooms.ts';
import { flat, level, levelOf, OFF, onto, STOREY, TOP } from './levels.ts';
import { cellAt, cellX, cellZ, idx, type Structure, type WallSpec, type Window } from './structures.ts';
import { tileOf } from './tiles.ts';
import { frame, isBig, type Flight, type Sheet } from './plans.ts';
import type { Building } from './worldgen.ts';

/** Steps are STEPS cells long and two wide, along an outside wall. Near the top you pass to the storey above. */
const LC = OFF / CELL, STEPS = 7, RUN = STEPS * CELL, UP = RUN - 0.45, DOWN = RUN - 0.5; // UP well short of the wall behind the top step: a body stops 0.27 m from that
/** A fire escape's second flight starts this many cells after the first. What stairs can take: timber, and iron. */
export const TIMBER = 700;
const FLIGHT = STEPS + 3, IRON = 1200, BAR_HP = 420;
export interface Stairs { b: Tall; /** the storey they start on */ k: number; axis: 'x' | 'z'; dir: 1 | -1; /** along the axis: where they start */ at: number; /** across it: the near and far side */ lo: number; hi: number; /** which side the open banister is on */ open: 'lo' | 'hi'; /** broken */ gone: boolean; cols: RAPIER.Collider[]; frame: RAPIER.Collider[]; /** cells it closes off, cells whose floor holds it up, and the ends of it */ solid: number[]; rest: number[]; ends: number[]; plan: Plan; hp: number; /** a flight of a fire escape, and the landing at its top */ metal: boolean; deck: number[]; shed: boolean; /** broken or rebuilt by somebody: for whoever joins later */ told: boolean; /** cells for a barricade, at the foot and at the top */ bars: [number[], number[]] }
export interface Tall { /** what sort of place it stands in (loot.ts) */ place?: Place; /** squares of floor each storey still has, and had; goes up when what is drawn has to change */ left: number[]; full: number[]; rev: number; id: number; kind: Building['kind']; x0: number; z0: number; x1: number; z1: number; floors: number; /** the highest storey there is: a flat roof counts as one */ top: number; roof: boolean; stairs: Stairs[]; escape: Stairs[]; down: boolean; cols: RAPIER.Collider[][]; sids: number[]; rooms: { x: number; z: number; k: number }[]; /** its upstairs windows, once somebody needs them */ wins?: Window[]; /** by storey: cells that never had a floor, beside a tower or round a pole */ bare: (Set<number> | undefined)[]; /** storeys out in the open, on the roof of what is below */ decks: Set<number> }
type Side = Flight['side'];
/** Half the width of the landing mark on a hospital's roof, in metres. */
export const HELIPAD = 5.5;
interface Plan extends Flight { /** on the outside of the wall */ out?: boolean }
interface Room { x0: number; z0: number; x1: number; z1: number }

const KINDS: Partial<Record<Building['kind'], { p: number; min: number; zeds: [number, number]; rooms: Role[] }>> = {
  house: { p: 0.6, min: 6, zeds: [0, 2], rooms: ['bedroom', 'bath', 'bedroom', 'study', 'bedroom'] }, store: { p: 0.55, min: 7, zeds: [1, 3], rooms: ['stock', 'study', 'bedroom', 'stock'] },
  police: { p: 0.9, min: 7, zeds: [2, 4], rooms: ['office', 'lockers', 'office', 'lockers'] }, clinic: { p: 0.9, min: 6, zeds: [2, 4], rooms: ['ward', 'pharmacy', 'ward', 'office', 'ward'] },
};
/** One in this many tall buildings has a third floor, and every tile with one big enough has at least one. */
const THIRD = 0.16;
/** Floors come down in squares of this many cells. weak: once the walls below have lost this much of what holds a square up, it goes. */
const PANEL = 2, WEAK = 0.45, SPAN = 6; /** Cells of loose floor that one cell of wall can carry on its own. */ const HOLDS = 24;
/** Seconds of fire, added up over its cells, before a square of floorboards burns through. */
const BURNT = 44;
/** Ground types of a flat roof and of iron grating: both outdoors. */
export const ROOFING = 12, GRATE = 3;
/** Wooden boards underfoot, except where a room is tiled; under them it can still be concrete. */
export const boarded = (b: { kind: Building['kind'] }) => b.kind === 'house' || b.kind === 'store' || b.kind === 'apartments' || b.kind === 'school' || b.kind === 'firestation' || b.kind === 'mall';
export const timber = (b: Tall) => b.kind === 'house' || b.kind === 'store';
/** Ways a rope can hang, as steps from cell to cell. */
const HANG = [1, -1, STRIDE, -STRIDE];

export class Floors {
  sim: Sim; list: Tall[] = [];
  /** What each upstairs cell is floored with. No entry: thin air. */
  ground = new Map<number, number>();
  /** Openings in a floor that things fall through. */
  hole = new Set<number>();
  /** Cells with steps in them, on the storey they leave and the one they reach. */
  lane = new Map<number, Stairs>();
  /** Which cells the stairs join, for finding a way (nav.ts). */
  gates = new Map<number, number[]>();
  /** Which tall building stands over a ground cell. */
  over = new Map<number, Tall>();
  /** The ground under a fire escape. */
  porch = new Map<number, Tall>();
  /** Where stairs can be barricaded. */
  bars = new Map<number, { s: Stairs; top: boolean }>();
  /** Stairs broken or rebuilt that the clients haven't heard about: building, which flight, broken or not. */
  turned: number[] = [];
  /** Openings with a pole through them: by cell, and one of each. */
  poleAt = new Map<number, { x: number; z: number }>(); poles: { x: number; z: number }[] = [];
  private heat = new Map<number, number>();
  /** Squares of floor that have come down, by their first cell, and those the clients haven't heard about yet. */
  fallen = new Set<number>(); moved: number[] = [];
  /** Squares about to come down, and in how many seconds. */
  private due = new Map<number, number>();
  /** Storeys whose walls lost something, as building * 4 + storey; and what held each square up when it was built. */
  private weak = new Set<number>(); private sound = new Map<number, number>(); private sids = new Map<number, Tall>();
  constructor(sim: Sim) { this.sim = sim; }

  // --- where things are ---
  tallAt(x: number, z: number) { return this.over.get(cellAt(flat(x), z)); }
  /** The tall building here, its fire escape included. */
  whose(x: number, z: number) { const c = cellAt(flat(x), z); return this.over.get(c) ?? this.porch.get(c); }
  windows(b: Tall) { return b.wins ??= this.sim.st.windows.filter(w => level(w.x) && this.tallAt(w.x, w.z) === b); }
  /** Something to stand on here? */
  floorAt(x: number, z: number) { if (!level(x)) return true; const c = cellAt(x, z); return this.ground.has(c) && !this.hole.has(c); }
  private along(s: Stairs, x: number, z: number) { return Math.max(0, Math.min(RUN, ((s.axis === 'x' ? flat(x) : z) - s.at) * s.dir)); }
  /** How far above its own storey's floor a spot on the stairs is. Below 0 at the top end, seen from upstairs. */
  h(x: number, z: number) {
    if (!this.lane.size) return 0; const s = this.lane.get(cellAt(x, z)); if (!s) return 0;
    return STOREY * this.along(s, x, z) / RUN - (level(x) > s.k ? STOREY : 0);
  }
  /** Height above the ground outside. */
  height(x: number, z: number) { return level(x) * STOREY + this.h(x, z); }
  /** Where a walker at this spot is, once the stairs have carried them up or down. */
  step(x: number, z: number) {
    if (!this.lane.size) return x; const s = this.lane.get(cellAt(x, z)); if (!s) return x;
    const a = this.along(s, x, z), k = level(x);
    return k === s.k && a > UP ? x + OFF : k > s.k && a < DOWN ? x - OFF : x;
  }
  /** Distance between two spots, whatever storeys they are on. */
  gap(ax: number, az: number, bx: number, bz: number) {
    if (level(ax) === level(bx)) return Math.hypot(ax - bx, az - bz);
    return Math.hypot(flat(ax) - flat(bx), az - bz, this.height(ax, az) - this.height(bx, bz));
  }
  /** x of something as seen from `from`, if it is within arm's reach in height (either side of the top of the stairs); otherwise far away. */
  beside(x: number, z: number, from: number, fz: number) { return level(x) === level(from) ? x : Math.abs(this.height(x, z) - this.height(from, fz)) < 1.2 ? onto(x, from) : 1e9; }

  // --- lines from one storey to another ---
  /** Where a line leaves its storey within max: how far, and what to add to x and y there. dx is NaN where a floor or ceiling stops it. */
  hop(p: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, max: number): { t: number; dx: number; dy: number } | null {
    if (!this.list.length) return null;
    const k = level(p.x); let t = Infinity, dx = 0, dy = 0;
    if (k && d.y < 0 && p.y >= 0) { t = p.y / -d.y; dx = -OFF; dy = STOREY; } else if (d.y > 0 && k < TOP && p.y <= STOREY) { t = (STOREY - p.y) / d.y; dx = OFF; dy = -STOREY; }
    if (t < max && this.shut2(p.x + d.x * t, p.z + d.z * t, d.y < 0 ? k : k + 1)) dx = NaN;
    const g = this.gate(p.x, p.z, d.x, d.z, Math.min(max, t)); if (g) return g;
    return t < max ? { t: t + 1e-4, dx, dy } : null;
  }
  /** Is there a floor (or a roof) in the way of going between storey u and the one below it? */
  private shut2(x: number, z: number, u: number) {
    const b = this.tallAt(x, z); if (!b) return this.sim.indoors(flat(x), z);
    return u <= b.top ? this.ground.has(cellAt(flat(x) + u * OFF, z)) : u === b.top + 1 && !b.roof;
  }
  /** Where a line passes the top of a staircase: from there on it is on the other storey. */
  private gate(x: number, z: number, dx: number, dz: number, max: number) {
    const b = this.whose(x, z); if (!b || b.down) return null; const k = level(x);
    for (const s of this.over.has(cellAt(flat(x), z)) ? b.stairs : b.escape) {
      if (s.gone || k !== s.k && k !== s.k + 1) continue;
      const up = k === s.k, u = s.axis === 'x' ? flat(x) : z, v = s.axis === 'x' ? z : flat(x), du = (s.axis === 'x' ? dx : dz) * s.dir, dv = s.axis === 'x' ? dz : dx;
      if (up ? du <= 1e-6 : du >= -1e-6) continue;
      const t = ((up ? UP : DOWN) - (u - s.at) * s.dir) / du, w = v + dv * t;
      if (t >= 0 && t < max && w > s.lo && w < s.hi) return { t: t + 1e-4, dx: up ? OFF : -OFF, dy: 0 };
    }
    return null;
  }
  /** Can these two spots, on different storeys, see each other? Out of a window and through the air, or straight up the stairs. */
  sees(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const j = level(bx), i = level(ax), b = this.tallAt(ax, az);
    if (b && b === this.tallAt(bx, bz)) {
      const dx = flat(bx) - flat(ax), dz = bz - az, l = Math.hypot(dx, dz), g = l < 0.05 || Math.abs(i - j) > 1 ? null : this.gate(ax, az, dx / l, dz / l, l);
      if (g && level(ax + g.dx) === j) {
        const y = (d: number) => ay + (by - ay) * d / l, mx = ax + dx / l * g.t, mz = az + dz / l * g.t;
        if (this.clear(ax, ay, az, mx, y(g.t), mz) && this.clear(mx + g.dx, y(g.t), mz, bx, by, bz)) return true;
      }
      if (!b.bare.length && !b.left.some((n, k) => n < b.full[k])) return false; // only through a hole in the floor
    }
    const o = this.out(ax, ay, az, flat(bx) - flat(ax), bz - az), q = this.out(bx, by, bz, flat(ax) - flat(bx), az - bz); if (o) { ax = o.x; az = o.z; } if (q) { bx = q.x; bz = q.z; }
    const dx = flat(bx) - flat(ax), dy = by + j * STOREY - ay - i * STOREY, dz = bz - az, l = Math.hypot(dx, dy, dz), d = { x: dx / l, y: dy / l, z: dz / l }, p = { x: ax, y: ay, z: az };
    let left = l;
    for (let n = 0; n < 5; n++) {
      const h = this.hop(p, d, left), t = h ? h.t : left; if (h && h.dx !== h.dx) return false;
      if (!this.clear(p.x, p.y, p.z, p.x + d.x * t, p.y + d.y * t, p.z + d.z * t)) return false;
      if (!h) return level(p.x) === j;
      p.x += d.x * t + h.dx; p.y += d.y * t + h.dy; p.z += d.z * t; left -= t;
    }
    return false;
  }
  /** Standing at an upstairs window and looking down out of it, your eyes and your gun are out over the sill: the spot just outside. Otherwise null. */
  out(x: number, y: number, z: number, dx: number, dz: number) {
    if (!level(x) || y < 1.1) return null; const l = Math.hypot(dx, dz); if (l < 1e-6) return null; const { st } = this.sim;
    for (let t = 0.1; t < 1.05; t += 0.1) {
      const c = cellAt(x + dx / l * t, z + dz / l * t), w = st.windowAt.get(c), o = st.obstacle(c);
      if (o === 'free') { if (this.ground.has(c)) continue; if (t > 0.65) return null; return { x: x + dx / l * (t + 0.05), z: z + dz / l * (t + 0.05), w: undefined }; } // over the edge of a floor
      if (o !== 'vault') return null;
      for (let u = t + 0.1; u < t + 0.9; u += 0.05) { const a = x + dx / l * u, b = z + dz / l * u; if (!this.ground.has(cellAt(a, b))) return { x: a + dx / l * 0.05, z: b + dz / l * 0.05, w }; } return null;
    }
    return null;
  }
  private clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz); return l < 0.06 || !this.sim.castRay(ax, ay, az, dx / l, dy / l, dz / l, l - 0.05, GROUPS.qSight);
  }

  // --- falling ---
  /** Part of a wall broke: see what it was holding up. */
  strain(s: Structure) { const b = this.sids.get(s.id); if (b) { const j = b.sids.indexOf(s.id); if (j < b.top) this.weak.add(b.id * 4 + j); } }
  /** How well each square of storey k is held up by the walls below it. fresh: as it was built. */
  private held(b: Tall, k: number, fresh: boolean) {
    const { st } = this.sim, near = new Map<number, [number, number, number][]>(), out = new Map<number, number>(), box = (x: number, z: number) => Math.floor(x / SPAN) * 65536 + Math.floor(z / SPAN); // posts, in squares as wide as they reach
    for (const c of st.structures[b.sids[k - 1]].cells) { let n = 0; for (const q of st.plan.get(c) ?? []) if (fresh || q.alive) n++; if (!n) continue; const x = flat(cellX(c)), z = cellZ(c), l = near.get(box(x, z)); if (l) l.push([x, z, n]); else near.set(box(x, z), [[x, z, n]]); }
    for (const p of this.panels(b, k)) {
      const x = flat(cellX(p)) + 0.25, z = cellZ(p) + 0.25; let h = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const [u, v, n] of near.get(box(x + i * SPAN, z + j * SPAN)) ?? []) { const d = (u - x) ** 2 + (v - z) ** 2; if (d < SPAN * SPAN) h += n / (0.6 + d); } out.set(p, h);
    }
    return out;
  }
  private inspect() {
    for (const w of this.weak) {
      const b = this.list[w >> 2], k = (w & 3) + 1; let first = true; if (!b.left[k]) continue;
      const one = this.panels(b, k).next().value; if (one === undefined) continue;
      if (!this.sound.has(one)) for (const [p, h] of this.held(b, k, true)) this.sound.set(p, h);
      for (const [p, h] of this.held(b, k, false)) if (!this.fallen.has(p) && !this.due.has(p) && h < this.sound.get(p)! * WEAK) { this.due.set(p, this.sim.rng.range(0.5, 1.1)); if (first) this.groan(p); first = false; }
    }
    for (const w of this.weak) this.adrift(this.list[w >> 2], (w & 3) + 1);
    this.weak.clear();
  }
  /** Bits of a floor that are cut off from every wall under them come down too: nothing hangs in the air. */
  private adrift(b: Tall, k: number) {
    if (!b.left[k]) return; const { st } = this.sim, seen = new Set<number>();
    for (const c0 of this.cells(b, k)) {
      if (seen.has(c0) || !this.stands(c0)) continue; const bit = [c0]; seen.add(c0); let posts = 0;
      for (const c of bit) { const l = st.cells.get(c - LC); if (l && (l[ROWS - 1] || l[ROWS - 2])) posts++; for (const s of [1, -1, STRIDE, -STRIDE]) { const n = c + s; if (!seen.has(n) && this.stands(n) && this.tallAt(cellX(n), cellZ(n)) === b) { seen.add(n); bit.push(n); } } }
      if (posts * HOLDS >= bit.length) continue; const a = st.lastBreak, x = a ? flat(a.x) : flat(cellX(c0)), z = a ? a.z : cellZ(c0), dist = (p: number) => Math.hypot(flat(cellX(p)) - x, cellZ(p) - z), least = Math.min(...bit.map(dist)); // spreading from where it was cut off
      for (const p of new Set(bit.map(c => this.panel(b, k, cellX(c), cellZ(c))))) if (!this.fallen.has(p) && !this.due.has(p)) this.due.set(p, 0.2 + Math.max(0, dist(p) - least) * 0.09 + this.sim.rng.range(0, 0.2));
    }
  }
  private stands(c: number) { return this.ground.has(c) && !this.hole.has(c); }
  /** Timber giving way: a moment's warning. */
  private groan(p: number) { this.sim.emit({ t: 'sound', id: 'creak', x: cellX(p), z: cellZ(p) }); this.sim.noise(cellX(p), cellZ(p), 14); }
  /** Bring down the floor within r of a spot upstairs. */
  cave(x: number, z: number, r: number, wait = 0.3) {
    const b = this.tallAt(x, z), k = level(x); if (!b || !k) return 0; let n = 0;
    for (const p of this.panels(b, k)) { const d = Math.hypot(cellX(p) + 0.25 - x, cellZ(p) + 0.25 - z); if (d < r && !this.fallen.has(p)) { this.due.set(p, Math.min(this.due.get(p) ?? 99, wait + d * 0.12 + this.sim.rng.range(0, 0.12))); n++; } }
    if (n) this.groan(cellAt(x, z)); return n;
  }
  /** An explosion opens the floor under it and the one overhead, and breaks stairs. */
  blast(x: number, y: number, z: number, r: number, dmg: number) {
    if (!this.sim.auth || !this.list.length) return; const k = level(x), b = this.tallAt(x, z), u = flat(x);
    if (b) { const f = timber(b) ? 1 : 0.75; if (k && y < 1.4) this.cave(x, z, r * 0.25 * f, 0.05); if (k < b.top) this.cave(x + OFF, z, r * (y > 1 ? 0.25 : 0.16) * f, 0.1); }
    for (const q of this.list) if (q.x0 - 4 < u && q.x1 + 4 > u && q.z0 - 4 < z && q.z1 + 4 > z) for (const s of [...q.stairs, ...q.escape]) if (k === s.k || k === s.k + 1) {
      const a = s.axis === 'x' ? u : z, v = s.axis === 'x' ? z : u, d = Math.hypot(Math.max(0, -(a - s.at) * s.dir, (a - s.at) * s.dir - RUN), Math.max(0, s.lo - v, v - s.hi)); if (d < r * 0.35) this.hurt(s, dmg * 5 * (1 - d / (r * 0.35)));
    }
  }
  /** Fire in a cell for a while: boards burn through under it, more slowly over it, and so do wooden stairs. */
  char(c: number, secs: number) {
    const x = cellX(c), z = cellZ(c), b = this.tallAt(x, z); if (!b || !timber(b) || b.down) return; const k = levelOf(c), s = this.lane.get(c); if (s && !s.metal) this.hurt(s, secs * 4);
    for (const [j, w] of [[k, 1], [k + 1, 0.5]]) {
      if (j < 1 || j > b.top - (b.roof ? 1 : 0)) continue; const p = this.panel(b, j, x, z); if (this.fallen.has(p) || this.due.has(p)) continue;
      const h = (this.heat.get(p) ?? 0) + secs * w; this.heat.set(p, h); if (h > BURNT) { this.due.set(p, this.sim.rng.range(0.4, 1.4)); this.groan(p); }
    }
  }
  /** Damage to a staircase. */
  hurt(s: Stairs, dmg: number) { if (s.gone || !this.sim.auth) return; const full = s.metal ? IRON : TIMBER, was = s.hp; s.hp -= dmg; if (s.hp <= 0) this.snap(s); else if (s.hp < full / 2 && was >= full / 2) this.groan(s.rest[0]); }
  /** Can these stairs be put back? Only while there is floor at the top for them to reach. */
  mendable(s: Stairs) { return s.gone && !s.metal && !s.b.down && [1, 2].every(d => this.ground.has(this.cell(s.b, s.plan, s.k + 1, STEPS, d))) && (!s.k || this.ground.has(this.cell(s.b, s.plan, s.k, -1, 1))); }
  /** Somebody in the space the steps would take. */
  crowded(s: Stairs) { const at = new Set<number>(s.solid); for (let i = 0; i <= STEPS; i++) for (const d of [1, 2]) at.add(this.cell(s.b, s.plan, s.k, i, d)); return [...this.sim.players.values(), ...this.sim.zombies].some(q => q.alive && at.has(cellAt(q.x, q.z))); }
  mend(s: Stairs) { if (!s.gone) return; this.fit(s); s.b.rev++; this.sim.nav.touch(s.solid); this.sim.nav.price([...s.rest, ...this.steps(s)]); this.tell(s); }
  private tell(s: Stairs) { s.told = true; if (this.sim.auth) this.turned.push(...this.wire(s)); }
  private wire(s: Stairs) { return [s.b.id, s.metal ? 10 + s.b.escape.indexOf(s) : s.b.stairs.indexOf(s), s.gone ? 1 : 0]; }
  /** Every staircase somebody broke or rebuilt, for a client that joins late; and what a client does with such a list. */
  allTurned() { return this.list.flatMap(b => [...b.stairs, ...b.escape].filter(s => s.told).flatMap(s => this.wire(s))); }
  turn(l: number[], old = false) { for (let i = 0; i < l.length; i += 3) { const b = this.list[l[i]], s = l[i + 1] >= 10 ? b?.escape[l[i + 1] - 10] : b?.stairs[l[i + 1]]; if (!s) continue; if (l[i + 2] && !s.gone) this.snap(s, old); else if (!l[i + 2] && s.gone) this.mend(s); } }

  // --- ropes ---
  /** Where a rope tied here and hung this way comes down: the cell in the air, the cell at the foot, and how far down that is. */
  hang(c: number, turn: number) {
    const d = HANG[turn], { st } = this.sim; if (!this.ground.has(c)) return null;
    for (let i = 1; i < 4; i++) {
      const n = c + d * i; if (this.ground.has(n)) { if (st.obstacle(n) !== 'vault') return null; continue; }
      let q = n, h = 0; while (levelOf(q) > 0 && !this.ground.has(q)) { q -= LC; h += STOREY; } const w = this.sim.nav.cost.at(q); return h && w > 0 && w <= 2 && !this.lane.has(q) ? { foot: q, h } : null;
    }
    return null;
  }
  /** The ledge or window in front of somebody looking this way, if there is one: where to tie a rope, and which way it hangs. */
  ledge(x: number, z: number, dx: number, dz: number) {
    if (!level(x)) return null; const turn = Math.abs(dx) > Math.abs(dz) ? dx > 0 ? 0 : 1 : dz > 0 ? 2 : 3; let c = cellAt(x, z);
    for (let i = 0; i < 3; i++) { if (this.lane.has(c) || this.sim.st.obstacle(c) !== 'free') return null; const h = this.hang(c, turn); if (h) return { c, turn, ...h }; c += HANG[turn]; }
    return null;
  }

  /** Bring things down when their time is up. Servers only: clients are told which squares went. */
  private crumble(dt: number) {
    if (this.weak.size && this.sim.tick % 6 === 0) this.inspect(); if (!this.due.size) return;
    const now: number[] = []; for (const [p, t] of this.due) if (t <= dt) { this.due.delete(p); now.push(p); } else this.due.set(p, t - dt);
    if (now.length) this.lose(now);
  }
  /** These squares of floor are gone, with whatever stood on them. */
  lose(list: number[], old = false) {
    const { sim } = this, { st } = sim, price: number[] = [], hit = new Map<Tall, Set<number>>(), here = new Set<number>(), lost: number[] = [];
    for (const p of list) {
      const b = this.tallAt(cellX(p), cellZ(p)), k = levelOf(p); if (!b || this.fallen.has(p)) continue;
      this.fallen.add(p); lost.push(p); if (sim.auth) this.moved.push(p); b.left[k]--; let l = hit.get(b); if (!l) hit.set(b, l = new Set()); l.add(k);
      for (const c of this.square(b, p)) { this.ground.delete(c); here.add(c); price.push(c); }
      const x = cellX(p) + 0.25, z = cellZ(p) + 0.25; if (sim.headless || old) continue; sim.emit({ t: 'floor', x, z });
      for (const o of [-0.25, 0.25]) sim.spawnDebris(x + o, -0.12, z, 0.2, 0.04, 0.45, 'wood', sim.rng.range(-0.4, 0.4), sim.rng.range(-1, 0), sim.rng.range(-0.4, 0.4), sim.rng.range(-0.3, 0.3));
    }
    if (!lost.length) return;
    for (const [b, ks] of hit) {
      b.rev++; for (const k of ks) this.slab(b, k); b.down = !b.left.some((n, k) => k > 0 && n > 0);
      for (const s of b.stairs) if (!s.gone && (s.rest.some(c => !this.ground.has(c) && level(cellX(c)) > 0) || b.left[s.k + 1] < b.full[s.k + 1] * 0.7)) this.snap(s, old);
      b.escape.forEach((s, i) => { if (!s.shed && (b.left[s.k + 1] < b.full[s.k + 1] * 0.5 || b.escape[i - 1]?.shed)) this.shed(s, old); });
    }
    sim.nav.price(price);
    const on = (x: number, z: number) => level(x) > 0 && here.has(cellAt(x, z));
    for (const q of [...sim.props.map(p => p.body), ...sim.debris.map(d => d.body)]) { const t = q.translation(); if (on(t.x, t.z)) q.wakeUp(); }
    for (const c of sim.corpses) if (!c.bodies && on(c.pose.p[1].x, c.pose.p[1].z)) this.drop(c);
    if (!sim.auth) return; for (const [b, ks] of hit) for (const k of ks) this.weak.add(b.id * 4 + k - 1);
    for (const c of here) { for (const q of [...st.cells.get(c) ?? []]) if (q) st.breakBlock(q, 0, 0, true); const d = st.doorAt.get(c); if (d?.alive) st.damageDoor(d, 1e9, 0, 0); }
    for (const c of sim.containers) if (!c.gone && on(c.x, c.z)) { for (const i of c.items) sim.dropItem(i, c.x, c.z); sim.removeContainer(c); }
    for (const g of [...sim.ground]) if (on(g.x, g.z)) { sim.ground.splice(sim.ground.indexOf(g), 1); sim.dropItem(g.item, g.x, g.z); }
    for (const u of [...sim.builds.list.values()]) if (on(u.x, u.z)) sim.builds.damage(u, 1e9, 0, 0);
    for (const c of here) { const f = sim.fire.flames.get(c); if (f && sim.rng.next() < 0.4) sim.fire.catch(c - LC, f.owner); } // burning boards land somewhere
    sim.fire.gone(here);
    // Whoever is underneath gets it on the head.
    const under = (x: number, z: number) => here.has(cellAt(x + OFF, z));
    for (const z of [...sim.zombies]) if (under(z.x, z.z)) { z.hp = Math.max(1, z.hp - 30); z.stagger = 1.4; }
    for (const q of sim.players.values()) if (q.alive && under(q.x, q.z)) sim.hurtPlayer(q, 9, 0, 0, 0, 'blast');
    if (sim.rng.next() < 0.2 + lost.length * 0.1) { const x = cellX(lost[0]), z = cellZ(lost[0]); sim.emit({ t: 'break', x, y: 0, z, mat: 'wood', size: 1.6 }); sim.noise(x, z, 22); }
  }
  /** A body that had come to rest: lay it on the storey below, as it was. */
  private drop(c: Corpse) { let n = 0; do n++; while (level(c.pose.p[1].x) - n > 0 && !this.floorAt(c.pose.p[1].x - n * OFF, c.pose.p[1].z)); for (const q of c.pose.p) q.x -= n * OFF; }
  /** A staircase breaks: nobody gets up or down that way, and whoever is on it falls. */
  private snap(s: Stairs, old = false) {
    const { sim } = this, price: number[] = [...s.solid]; s.gone = true; s.b.rev++; this.tell(s);
    for (const l of s.bars) for (const c of l) if (sim.auth) for (const q of [...sim.st.cells.get(c) ?? []]) if (q) sim.st.breakBlock(q, 0, 0, true);
    for (const p of sim.players.values()) if (this.lane.get(cellAt(p.x, p.z)) === s && level(p.x) === s.k && p.high <= 0) { p.high = this.h(p.x, p.z); p.highV = 0; }
    for (const z of sim.zombies) if (sim.auth && this.lane.get(cellAt(z.x, z.z)) === s && level(z.x) === s.k) { z.high = this.h(z.x, z.z); z.fall = 0.01; }
    for (const [c, q] of this.lane) if (q === s) { this.lane.delete(c); price.push(c); if (this.hole.delete(c) || levelOf(c) > s.k || s.metal) this.ground.delete(c); }
    for (const c of s.ends) this.gates.delete(c); for (const c of s.solid) sim.st.solid.delete(c); for (const c of s.cols) sim.untag(c); s.cols = [];
    sim.nav.touch(s.solid); sim.nav.price(price); for (const p of sim.props) p.body.wakeUp(); for (const d of sim.debris) d.body.wakeUp();
    const at = (a: number) => { const u = s.at + s.dir * a, v = (s.lo + s.hi) / 2; return s.axis === 'x' ? [u + s.k * OFF, v] : [v + s.k * OFF, u]; }, [mx, mz] = at(RUN / 2);
    if (sim.auth) { sim.emit({ t: 'break', x: mx, y: 1.2, z: mz, mat: s.metal || s.plan.free ? 'metal' : 'wood', size: 2.4 }); sim.noise(mx, mz, 22); }
    if (!sim.headless && !old) for (let i = 1; i < 11; i++) { const [x, z] = at(RUN * i / 12), w = s.axis === 'x' ? [0.13, 0.48] : [0.48, 0.13]; sim.spawnDebris(x, Math.max(0.15, STOREY * i / 12), z, w[0], 0.03, w[1], s.metal || s.plan.free ? 'metal' : 'wood', sim.rng.range(-0.7, 0.7), 0, sim.rng.range(-0.7, 0.7)); }
  }

  /** A fire escape's landing has nothing left to hang on. */
  private shed(s: Stairs, old = false) {
    const { sim } = this, on = new Set(s.deck); if (!s.gone) this.snap(s, old); s.shed = true; s.b.rev++;
    for (const c of s.deck) this.ground.delete(c); for (const c of s.frame) sim.untag(c); s.frame = []; sim.nav.price(s.deck); if (!sim.auth) return;
    for (const g of [...sim.ground]) if (on.has(cellAt(g.x, g.z))) { sim.ground.splice(sim.ground.indexOf(g), 1); sim.dropItem(g.item, g.x, g.z); }
    const [c] = s.deck; sim.emit({ t: 'break', x: cellX(c), y: 0, z: cellZ(c), mat: 'metal', size: 2 }); sim.noise(cellX(c), cellZ(c), 24);
  }

  /** Loose things that have left an upstairs floor carry on falling on the storey below. A thrown grenade can also fly up into one. */
  update(dt: number) {
    const { sim } = this; if (!this.list.length) return; if (sim.auth) this.crumble(dt);
    const fall = (b: RAPIER.RigidBody) => {
      const t = b.translation(); if (t.x < OFF / 2 || t.y > -0.02 || this.floorAt(t.x, t.z)) return false;
      b.setTranslation({ x: t.x - OFF, y: t.y + STOREY, z: t.z }, true); return true;
    };
    for (const p of sim.props) if (!p.body.isSleeping()) fall(p.body);
    for (const d of sim.debris) if (!d.body.isSleeping()) fall(d.body);
    for (const n of sim.nades) if (!fall(n.body)) {
      const t = n.body.translation(); if (t.y > STOREY + 0.2 && level(t.x) < TOP && !sim.indoors(t.x, t.z)) n.body.setTranslation({ x: t.x + OFF, y: t.y - STOREY, z: t.z }, true);
    }
    for (const c of sim.corpses) if (c.bodies) {
      const m = c.bodies.find(Boolean); if (!m) continue; const t = m.translation(); if (t.x < OFF / 2 || t.y > -0.12 || this.floorAt(t.x, t.z)) continue;
      for (const b of c.bodies) if (b) { const q = b.translation(); b.setTranslation({ x: q.x - OFF, y: q.y + STOREY, z: q.z }, true); }
    }
  }
  /** Too little is left of a storey's walls: all of the floor above comes down, spreading from where it gave way. */
  collapse(s: Structure) {
    const b = this.sids.get(s.id), { sim } = this; if (!b || !sim.auth) return; const from = b.sids.indexOf(s.id); if (from >= b.top || !b.left[from + 1]) return;
    const a = sim.st.lastBreak, x = a ? flat(a.x) : b.x0, z = a ? a.z : b.z0; let n = 0;
    for (const p of this.panels(b, from + 1)) if (!this.fallen.has(p)) { this.due.set(p, Math.min(this.due.get(p) ?? 99, 0.25 + Math.hypot(flat(cellX(p)) - x, cellZ(p) - z) * 0.09 + sim.rng.range(0, 0.2))); n++; }
    if (n) { this.groan(cellAt(x, z)); sim.emit({ t: 'collapse', n: 80, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }); sim.noise((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 45); }
  }
  /** The square of floor a spot belongs to. */
  private panel(b: Tall, k: number, x: number, z: number) { const X0 = Math.round(b.x0 * 2), Z0 = Math.round(b.z0 * 2), on = (v: number, o: number) => o + Math.floor((Math.floor(v * 2) - o) / PANEL) * PANEL; return idx(on(flat(x), X0) + k * LC, on(z, Z0)); }
  /** The same for a spot in a tall building. */
  panelAt(x: number, z: number) { return this.panel(this.tallAt(x, z)!, level(x), x, z); }
  private *panels(b: Tall, k: number) { for (let z = Math.round(b.z0 * 2); z < Math.round(b.z1 * 2); z += PANEL) for (let x = Math.round(b.x0 * 2); x < Math.round(b.x1 * 2); x += PANEL) { const p = idx(x + k * LC, z); if (!b.bare[k] || !this.square(b, p).next().done) yield p; } }
  private *square(b: Tall, p: number) { for (let j = 0; j < PANEL; j++) for (let i = 0; i < PANEL; i++) { const c = p + i + j * STRIDE; if (flat(cellX(c)) < b.x1 && cellZ(c) < b.z1 && !b.bare[levelOf(p)]?.has(c)) yield c; } }
  private *cells(b: Tall, k: number) { for (let z = Math.round(b.z0 * 2); z < Math.round(b.z1 * 2); z++) for (let x = Math.round(b.x0 * 2); x < Math.round(b.x1 * 2); x++) { const c = idx(x + k * LC, z); if (!b.bare[k]?.has(c)) yield c; } }
  /** How many storeys of floor and roof are over the ground here: where the rain stops. */
  tall(x: number, z: number) { const b = this.tallAt(x, z); if (!b) return 1; if (!b.decks.size) return b.floors; let k = b.top; while (k > 1 && !this.ground.has(cellAt(flat(x) + k * OFF, z))) k--; return k; }

  // --- building them ---
  /** Give some of these buildings an upstairs. Runs after everything else on the tile is in place and rolls its own dice, so it moves nothing. */
  raise(all: Building[], seed: number) {
    const { sim } = this, st = sim.st, from = { b: st.blocks.length, w: st.windows.length, d: st.doors.length }, picked: { b: Building; r: Rng; n: number }[] = [];
    for (const b of all) {
      if (b.plan) continue; const k = KINDS[b.kind]; if (!k) continue;
      const r = new Rng((seed ^ Math.imul(Math.round(b.x0 * 2) + 77, 73856093) ^ Math.imul(Math.round(b.z0 * 2) - 31, 83492791)) >>> 0 || 1);
      if (r.next() < k.p) picked.push({ b, r, n: r.next() < THIRD ? 3 : 2 });
    }
    const big = (b: Building) => (b.x1 - b.x0) * (b.z1 - b.z0);
    if (picked.length && !picked.some(q => q.n > 2)) picked.reduce((a, q) => big(q.b) > big(a.b) ? q : a).n = 3;
    for (const q of picked) this.build(q.b, q.r, q.n);
    for (const b of all) if (b.plan) this.build(b, new Rng((seed ^ Math.imul(Math.round(b.x0 * 2) + 5, 73856093) ^ Math.imul(Math.round(b.z0 * 2) + 9, 83492791)) >>> 0 || 1), b.plan.sheets.length);
    sim.stream.index(from, { x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 });
  }
  private build(q: Building, r: Rng, floors: number) {
    const { sim } = this, { st } = sim, low = st.structures.find(s => s.roof && !s.roof.slab && s.roof.x0 === q.x0 && s.roof.z0 === q.z0); if (!low) return;
    const b: Tall = { id: this.list.length, place: q.place, kind: q.kind, x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z1, floors, top: 0, roof: false, stairs: [], escape: [], down: false, left: [0], full: [0], rev: 0, cols: [[]], sids: [low.id], rooms: [], bare: [], decks: new Set() };
    const P = q.plan?.sheets, first = P ? P[0].up[0] : this.site(b, 0, r, new Set()); if (!first) return; // no room for stairs: it stays as it is
    for (const c of this.cells(b, 0)) this.over.set(c, b);
    if (!P) this.clearWay(b, first); this.list.push(b); this.sids.set(low.id, b); for (const p of P?.[0].up ?? [first]) this.lay(b, p, 0);
    P?.forEach((s, k) => { if (s.deck) b.decks.add(k); if (!s.floor && !s.poles && !s.voids) return; const f = s.floor, out = new Set<number>(); for (const c of this.cells(b, k)) { const x = c % STRIDE - STRIDE / 2 - k * LC, z = Math.floor(c / STRIDE) - STRIDE / 2, on = (p: { x0: number; z0: number; x1: number; z1: number }) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1; if ((f && !on(f)) || s.poles?.some(on) || s.voids?.some(on)) out.add(c); } b.bare[k] = out; if (f && k === floors - 1) b.bare[k + 1] = new Set([...out].map(c => c + LC));
      for (const p of s.poles ?? []) { const m = { x: (p.x0 + p.x1 + 1) / 4 + k * OFF, z: (p.z0 + p.z1 + 1) / 4 }; this.poles.push(m); for (let z = p.z0; z <= p.z1; z++) for (let x = p.x0; x <= p.x1; x++) this.poleAt.set(idx(x, z) + k * LC, m); } });
    let below = first; const flatTop = low.roof!.kind === 'flat', esc = floors > 2 && !P ? this.outside(b, r, first) : [];
    /** Inside the doors onto the fire escape: kept clear on every storey. */
    const clear = (k: number) => esc.flatMap(p => [1, 2, 3].flatMap(d => [STEPS, STEPS + 1].map(i => this.cell(b, { ...p, out: false }, k, i, d))));
    if (P) for (let k = 1; k < floors; k++) { this.planned(b, k, r, P[k], q.plan!.taken); for (const p of P[k].up) this.lay(b, p, k); below = P[k].up[0] ?? below; b.roof = k === floors - 1 && P[k].up.length > 0; }
    else for (let k = 1; k < floors; k++) {
      const last = k === floors - 1, more = !last || flatTop ? this.site(b, k, r, new Set([...this.taken(b, below, k, true), ...clear(k)])) : null; if (!last && !more) b.floors = floors = k + 1; b.roof = last && !!more;
      this.storey(b, k, r, below, more, esc[k - 1] ?? null); if (more) { this.lay(b, more, k); below = more; }
    }
    b.top = b.floors - 1 + (b.roof ? 1 : 0); if (b.roof) this.crown(b, r, below, P?.[floors - 1].floor);
    esc.slice(0, b.floors - 1).forEach((p, k) => this.lay(b, p, k));
    const up = b.floors - 1, old = low.roof!, top = st.structures[b.sids[up]];
    if (b.roof) top.roof = { ...old, x0: old.x0 + up * OFF, x1: old.x1 + up * OFF, total: top.ring, gone: false, slab: true }; // you stand on it
    else top.roof = { ...old, x0: old.x0 + up * OFF, x1: old.x1 + up * OFF, total: top.ring, gone: false }; // the roof goes on the top storey
    for (let k = 0; k < up; k++) { const s = st.structures[b.sids[k]]; s.roof ??= { ...old, x0: old.x0 + k * OFF, x1: old.x1 + k * OFF, total: s.ring, gone: false }; s.roof.slab = true; }
    const out = b.escape.flatMap(s => [...s.solid, ...s.deck, ...s.rest, ...this.steps(s)]); sim.nav.price(this.cells(b, 0)); sim.nav.touch(out.filter(c => !levelOf(c))); // what stands beside a fire escape is cramped too
    for (let k = 1; k <= b.top; k++) { const e = b.escape.length ? 2 : 0, i = tileOf(b.x0 - e + k * OFF), i1 = tileOf(b.x1 + e + k * OFF), j = tileOf(b.z0 - e), j1 = tileOf(b.z1 + e); for (let u = i; u <= i1; u++) for (let v = j; v <= j1; v++) if (!sim.nav.cost.has(u, v)) sim.nav.cost.set(u, v, new Uint8Array(GRID * GRID)); sim.nav.price([...this.cells(b, k), ...out.filter(c => levelOf(c) === k)]); }
  }
  /** A cell of a staircase plan: i along it from the first step, d inwards from the wall (outwards for a fire escape). */
  private cell(b: Tall, p: Plan, k: number, i: number, d: number) {
    if (p.out) d = -d;
    const w = p.at ?? (p.side === 'n' ? Math.round(b.z0 * 2) : p.side === 's' ? Math.round(b.z1 * 2) - 1 : p.side === 'w' ? Math.round(b.x0 * 2) : Math.round(b.x1 * 2) - 1), a = p.a0 + p.dir * i;
    const [x, z] = p.side === 'n' ? [a, w + d] : p.side === 's' ? [a, w - d] : p.side === 'w' ? [w + d, a] : [w - d, a]; return idx(x + k * LC, z);
  }
  /** The cells of its steps, on both storeys. */
  private steps(s: Stairs) { const l: number[] = []; for (let i = 0; i < STEPS; i++) for (const d of [1, 2]) l.push(this.cell(s.b, s.plan, s.k, i, d), this.cell(s.b, s.plan, s.k + 1, i, d)); return l; }
  /** Somewhere along the outside for a fire escape: two flights one after the other, with a door onto each landing. */
  private outside(b: Tall, r: Rng, first: Plan): Plan[] {
    const { sim } = this, { st } = sim, X0 = Math.round(b.x0 * 2), Z0 = Math.round(b.z0 * 2), X1 = Math.round(b.x1 * 2) - 1, Z1 = Math.round(b.z1 * 2) - 1, inner = this.taken(b, first, 0, true), all: Plan[] = [], end = FLIGHT + STEPS + 1;
    for (const c of this.taken(b, first, 0, false)) inner.add(c);
    for (const side of ['n', 's', 'e', 'w'] as Side[]) { const x = side === 'n' || side === 's', lo = x ? X0 : Z0, hi = x ? X1 : Z1; for (let a = lo; a <= hi; a++) for (const dir of [1, -1] as const) if (a + dir * end >= lo + 1 && a + dir * end <= hi - 1) all.push({ side, a0: a, dir, out: true }); }
    r.shuffle(all); const things = [...sim.map.trees, ...sim.map.rocks].filter(t => t.x > b.x0 - 4 && t.x < b.x1 + 4 && t.z > b.z0 - 4 && t.z < b.z1 + 4), ti = tileOf(b.x0), tj = tileOf(b.z0);
    find: for (const p of all) {
      const q = { ...p, a0: p.a0 + p.dir * FLIGHT };
      for (const f of [p, q]) for (const i of [STEPS, STEPS + 1]) for (const d of [1, 2, 3]) if (inner.has(this.cell(b, { ...f, out: false }, 0, i, d))) continue find;
      for (let i = -2; i <= end + 1; i++) for (let d = 0; d <= 3; d++) {
        const c = this.cell(b, p, 0, i, d), x = cellX(c), z = cellZ(c); if (!d) { if (i > -2 && i <= STEPS + 1 && st.doorAt.has(c)) continue find; continue; }
        if (st.obstacle(c) !== 'free' || st.cells.has(c) || sim.indoors(x, z) || this.over.has(c) || this.porch.has(c) || tileOf(x) !== ti || tileOf(z) !== tj || things.some(t => Math.hypot(t.x - x, t.z - z) < 0.9)) continue find;
      }
      for (let i = 0; i <= end; i += 3) { const c = this.cell(b, p, 0, i, 2), x = cellX(c), z = cellZ(c); if (sim.stream.at(x, z).props.some(o => Math.hypot(o.x - x, o.z - z) < 1.6)) continue find; }
      return [p, q];
    }
    return [];
  }
  /** What is in a box up here. */
  private find(c: ContainerKind, x: number, z: number, r: Rng, place: Place, role = '') {
    const s = (this.sim.seed ^ Math.imul(Math.round(x * 8), 73856093) ^ Math.imul(Math.round(z * 8), 19349663)) >>> 0;
    return settle(s, c, place, rareFinds(s, c, rollLoot(r, c)), role);
  }
  /** A flat roof to stand on: a low parapet, and now and then somebody's lookout. */
  private crown(b: Tall, r: Rng, below: Plan, on?: Room) {
    const { sim } = this, { st } = sim, k = b.top, sh = k * LC, X0 = (on?.x0 ?? Math.round(b.x0 * 2)) + sh, Z0 = on?.z0 ?? Math.round(b.z0 * 2), X1 = (on?.x1 ?? Math.round(b.x1 * 2) - 1) + sh, Z1 = on?.z1 ?? Math.round(b.z1 * 2) - 1, low = st.structures[b.sids[0]], mat: Mat = st.plan.get(idx(Math.round(b.x0 * 2), Math.round(b.z0 * 2)))![0].mat, spec: WallSpec = new Map();
    const add = (c: number, x: boolean) => { const o = spec.get(c); if (o) { o.x = o.z = true; return; } spec.set(c, { mat, x, z: !x, ext: true, rows: Array.from({ length: ROWS }, (_, y) => y === 0) }); };
    for (let x = X0; x <= X1; x++) { add(idx(x, Z0), true); add(idx(x, Z1), true); } for (let z = Z0; z <= Z1; z++) { add(idx(X0, z), false); add(idx(X1, z), false); }
    const s = st.build(spec, low.tint); b.sids[k] = s.id; this.sids.set(s.id, b); for (const c of this.cells(b, k)) this.ground.set(c, ROOFING); b.full[k] = b.left[k] = [...this.panels(b, k)].length; this.slab(b, k);
    if (on) return this.perch(b, r, below, on); const stay = this.taken(b, below, k, true), used: { x: number; z: number }[] = [];
    const pad = b.kind === 'hospital', mx = (b.x0 + b.x1) / 2 + k * OFF, mz = (b.z0 + b.z1) / 2; if (pad) used.push({ x: mx, z: mz }); // nothing on the helipad
    const spot = () => { for (let t = 0; t < 30; t++) { const x = r.range(b.x0 + 1.4, b.x1 - 1.4) + k * OFF, z = r.range(b.z0 + 1.4, b.z1 - 1.4); let ok = !used.some((q, i) => Math.hypot(q.x - x, q.z - z) < (pad && !i ? HELIPAD + 1 : 2.2)); for (let j = -3; ok && j <= 3; j++) for (let i = -3; i <= 3; i++) if (stay.has(cellAt(x + i / 2, z + j / 2))) ok = false; if (ok) { const p = { x, z }; used.push(p); return p; } } return null; };
    if (isBig(b.kind)) for (let i = b.kind === 'mall' ? 26 : 5 + r.int(4); i > 0; i--) { const p = spot(); if (p) sim.stream.addProp('vent', p.x, p.z, r.int(4) * Math.PI / 2); }
    if (pad) { // the ones who were carried up here to be flown out
      const e = r.sign(); for (let i = 0; i < 4; i++) sim.stream.addProp(i < 3 ? 'gurney' : 'wheelchair', mx + e * (HELIPAD + 0.8), mz - 2.6 + i * 1.6, Math.PI / 2 + r.range(-0.25, 0.25)); const x = mx - e * (HELIPAD + 0.7); used.push({ x: mx + e * (HELIPAD + 0.8), z: mz });
      for (const [c, z] of [['medcart', mz - 1], ['duffel', mz + 0.8]] as [ContainerKind, number][]) sim.addContainer(c, x, z, r.range(0, 6), this.find(c, x, z, r, 'hospital')); for (let i = 2 + r.int(3); i > 0; i--) sim.stream.addPop(mx + r.range(-3, 3), mz + r.range(-3, 3), r.next() < 0.3 ? 'crawler' : 'walker');
    }
    for (let i = 1 + r.int(3); i > 0; i--) { const p = spot(); if (p) sim.stream.addProp('crate', p.x, p.z, r.range(0, 1.5)); }
    if (r.next() < 0.4) for (const c of ['ammobox', 'duffel'] as ContainerKind[]) { const p = spot(); if (p) sim.addContainer(c, p.x, p.z, r.range(0, 6), this.find(c, p.x, p.z, r, placeOfRole('', b.kind, b.place))).items.push(...c === 'duffel' ? [makeItem('rope')] : []); }
  }
  /** The top of a tower: whoever kept watch here left their things. */
  private perch(b: Tall, r: Rng, below: Plan, on: Room) {
    const { sim } = this, k = b.top, used = new Set([...this.taken(b, below, k, true), ...this.shut(b, below, k, true)]); for (let i = 0; i < STEPS; i++) for (const d of [1, 2]) used.add(this.cell(b, below, k, i, d));
    const spot = (m: number) => { for (let t = 0; t < 60; t++) { const x = r.range(on.x0 / 2 + 0.6 + m, on.x1 / 2 - 0.1 - m) + k * OFF, z = r.range(on.z0 / 2 + 0.6 + m, on.z1 / 2 - 0.1 - m), l: number[] = []; for (let u = -m; u <= m + 0.01; u += m) for (let v = -m; v <= m + 0.01; v += m) l.push(cellAt(x + u, z + v)); if (l.some(c => used.has(c))) continue; for (const c of l) used.add(c); return { x, z }; } return null; };
    const p = spot(0.45); if (p) { const c: ContainerKind = r.next() < 0.5 ? 'ammobox' : 'duffel'; sim.addContainer(c, p.x, p.z, r.range(0, 6), this.find(c, p.x, p.z, r, placeOfRole('', b.kind, b.place))); } const q = spot(0.35); if (q) sim.stream.addProp('chair', q.x, q.z, r.range(0, 6)); const o = spot(0.4); if (o) sim.stream.addProp('crate', o.x, o.z, r.range(0, 1.5));
  }
  /** Every cell a staircase needs. up: as it lies on the storey it reaches. */
  private taken(b: Tall, p: Plan, k: number, up: boolean) { const s = new Set<number>(); for (let i = up ? -1 : -3; i <= STEPS + (up ? 3 : 1); i++) for (let d = 1; d <= 3; d++) s.add(this.cell(b, p, k, i, d)); return s; }
  /** Somewhere along an outside wall with room for stairs, that cuts nothing off. */
  private site(b: Tall, k: number, r: Rng, avoid: Set<number>): Plan | null {
    const { sim } = this, { st } = sim, X0 = Math.round(b.x0 * 2), Z0 = Math.round(b.z0 * 2), X1 = Math.round(b.x1 * 2) - 1, Z1 = Math.round(b.z1 * 2) - 1, plans: Plan[] = [];
    for (const side of ['n', 's', 'e', 'w'] as Side[]) { const lo = side === 'n' || side === 's' ? X0 + 1 : Z0 + 1, hi = side === 'n' || side === 's' ? X1 - 1 : Z1 - 1; for (let a = lo; a <= hi; a++) for (const dir of [1, -1] as const) if (a - dir * 2 >= lo && a - dir * 2 <= hi && a + dir * (STEPS + 1) >= lo && a + dir * (STEPS + 1) <= hi) plans.push({ side, a0: a, dir }); }
    r.shuffle(plans);
    const props = k ? [] : this.stored(b);
    const lying = (p: Plan) => { const c = this.cell(b, p, 0, -2, 1), e = this.cell(b, p, 0, STEPS - 1, 3), x0 = Math.min(cellX(c), cellX(e)) - 0.25, x1 = Math.max(cellX(c), cellX(e)) + 0.25, z0 = Math.min(cellZ(c), cellZ(e)) - 0.25, z1 = Math.max(cellZ(c), cellZ(e)) + 0.25; return props.filter(q => q.x > x0 - q.h && q.x < x1 + q.h && q.z > z0 - q.h && q.z < z1 + q.h); };
    const least = props.length ? new Map(plans.map(p => [p, lying(p).length])) : null; // where the least furniture has to go
    for (const pass of [0, 1]) for (const p of pass && least ? plans.slice().sort((x, y) => least.get(x)! - least.get(y)!) : plans) {
      let ok = true;
      for (let i = -2; ok && i <= STEPS; i++) for (let d = 1; ok && d <= 3; d++) {
        const c = this.cell(b, p, k, i, d); if (avoid.has(c)) { ok = false; break; } if (k || i === STEPS) continue; // a metre clear in front of the first step, the whole width
        if (st.cells.has(c) || st.solid.has(c) || st.doorAt.has(c)) ok = false;
      }
      if (ok) for (let i = -2; ok && i <= STEPS; i++) { const c = this.cell(b, p, k, i, 0); if (st.doorAt.has(c) || (!pass && st.windowAt.has(c))) ok = false; }
      if (!ok) continue; if (k) return p;
      const lie = lying(p);
      if (!pass && lie.length) continue;
      const start = this.cell(b, p, 0, -1, 1), was = this.reach(b, start), shut = this.shut(b, p, 0); let n = 0; for (const c of shut) if (was.has(c)) n++;
      const add = shut.filter(c => !st.solid.has(c)); for (const c of add) st.solid.add(c); const left = this.reach(b, start).size; for (const c of add) st.solid.delete(c);
      if (left < was.size - n - 2 || !this.wayIn(b, p)) continue;
      for (const q of lie) q.take(); return p;
    }
    return null;
  }
  /** Is there a way in from the street to the first step, a metre wide all along? */
  private wayIn(b: Tall, p: Plan) {
    const { st } = this.sim, bar = new Set(this.shut(b, p, 0)); for (let i = 0; i < STEPS; i++) for (const d of [1, 2]) bar.add(this.cell(b, p, 0, i, d));
    const free = (c: number) => { const o = st.obstacle(c); return (o === 'free' || o === 'door') && !bar.has(c); }, wide = (c: number) => free(c) && free(c + 1) && free(c + STRIDE) && free(c + STRIDE + 1);
    const a = Math.min(...[-1, -2].flatMap(i => [this.cell(b, p, 0, i, 1), this.cell(b, p, 0, i, 2)])); if (!wide(a)) return false; const seen = new Set([a]);
    for (const c of seen) { const x = cellX(c), z = cellZ(c); if (x < b.x0 - 0.5 || x > b.x1 || z < b.z0 - 0.5 || z > b.z1) return true; for (const s of [1, -1, STRIDE, -STRIDE]) if (!seen.has(c + s) && wide(c + s)) seen.add(c + s); }
    return false;
  }
  /** Take out whatever furniture stands on the way from the street to the first step: as little as possible. */
  private clearWay(b: Tall, p: Plan) {
    const { st } = this.sim, bar = new Set(this.shut(b, p, 0)), props = this.stored(b); for (let i = 0; i < STEPS; i++) for (const d of [1, 2]) bar.add(this.cell(b, p, 0, i, d));
    const four = (c: number) => [c, c + 1, c + STRIDE, c + STRIDE + 1], wide = (c: number) => four(c).every(q => { const o = st.obstacle(q); return (o === 'free' || o === 'door') && !bar.has(q); });
    const on = (c: number) => props.filter(q => Math.abs(cellX(c) + 0.25 - q.x) < 0.5 + q.h / 0.8 && Math.abs(cellZ(c) + 0.25 - q.z) < 0.5 + q.h / 0.8);
    const a = Math.min(...[-1, -2].flatMap(i => [this.cell(b, p, 0, i, 1), this.cell(b, p, 0, i, 2)])), from = new Map<number, number>([[a, a]]), done = new Set<number>(); let edge = [a];
    while (edge.length) { // everywhere you can get to past n things, then n + 1
      const next: number[] = [];
      for (const c of edge) {
        if (done.has(c)) continue; done.add(c); const x = cellX(c), z = cellZ(c);
        if (x < b.x0 - 0.5 || x > b.x1 || z < b.z0 - 0.5 || z > b.z1) { const out = new Set<(typeof props)[0]>(); for (let q = c; ; q = from.get(q)!) { for (const o of on(q)) out.add(o); if (from.get(q) === q) break; } for (const o of out) o.take(); return; }
        for (const s of [1, -1, STRIDE, -STRIDE]) { const n = c + s; if (done.has(n) || !wide(n)) continue; const free = !on(n).length; if (!from.has(n) || free) from.set(n, c); (free ? edge : next).push(n); }
      }
      edge = next;
    }
  }
  /** Furniture waiting in this building's rooms. */
  private stored(b: Tall) {
    const out: { x: number; z: number; h: number; take: () => void }[] = [];
    for (let z = Math.floor(b.z0 / CHUNK); z <= Math.floor(b.z1 / CHUNK); z++) for (let x = Math.floor(b.x0 / CHUNK); x <= Math.floor(b.x1 / CHUNK); x++) {
      const c = this.sim.stream.at((x + 0.5) * CHUNK, (z + 0.5) * CHUNK);
      for (const p of c.props) if (p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1) out.push({ x: p.x, z: p.z, h: Math.max(PROPS[p.kind].h[0], PROPS[p.kind].h[2]) * 0.8, take: () => { c.props = c.props.filter(q => q !== p); } });
    }
    return out;
  }
  /** Cells next to the steps that nobody can cross. */
  private shut(b: Tall, p: Plan, k: number, up = false) {
    const l: number[] = []; for (let i = 0; i < STEPS; i++) { l.push(this.cell(b, p, k, i, 3)); if (p.free) l.push(this.cell(b, p, k, i, 0)); if (up && i < STEPS - 1) l.push(this.cell(b, p, k, i, 1), this.cell(b, p, k, i, 2)); }
    if (!up) l.push(this.cell(b, p, k, STEPS, 1), this.cell(b, p, k, STEPS, 2)); return l;
  }
  /** Everywhere indoors you can walk to from a cell. */
  private reach(b: Tall, from: number) {
    const { st } = this.sim, x0 = b.x0 + level(cellX(from)) * OFF, x1 = b.x1 + level(cellX(from)) * OFF, seen = new Set([from]), q = [from];
    for (const c of q) for (const s of [1, -1, STRIDE, -STRIDE]) { const n = c + s, x = cellX(n), z = cellZ(n); if (seen.has(n) || x < x0 || x > x1 || z < b.z0 || z > b.z1) continue; const o = st.obstacle(n); if (o !== 'free' && o !== 'door') continue; seen.add(n); q.push(n); }
    return seen;
  }
  /** Put the stairs in, joining storey k to the one above. */
  private lay(b: Tall, p: Plan, k: number) {
    const { sim } = this, { st } = sim, ax = p.side === 'n' || p.side === 's' ? 'x' : 'z', c1 = this.cell(b, p, 0, 0, 1), c2 = this.cell(b, p, 0, 0, 2), v = ax === 'x' ? cellZ : cellX, u = (ax === 'x' ? cellX : cellZ)(c1);
    const s: Stairs = { b, k, axis: ax, dir: p.dir, at: u - p.dir * CELL / 2, lo: Math.min(v(c1), v(c2)) - CELL / 2, hi: Math.max(v(c1), v(c2)) + CELL / 2, open: v(c2) > v(c1) ? 'hi' : 'lo', gone: false, cols: [], frame: [], solid: [], rest: [], ends: [], plan: p, hp: 0, metal: !!p.out, deck: [], shed: false, told: false, bars: [[], []] }; (p.out ? b.escape : b.stairs).push(s);
    // A barricade is a bit of wall that nobody has built yet.
    s.bars = [[1, 2].map(d => this.cell(b, p, k, -1, d)), [1, 2].map(d => this.cell(b, p, k + 1, STEPS, d))];
    s.bars.forEach((l, top) => {
      st.build(new Map(l.map(c => [c, { mat: 'wood' as Mat, x: ax === 'z', z: ax === 'x', rows: Array.from({ length: ROWS }, (_, y) => y < 3) }])), 0xc2a071);
      for (const c of l) { this.bars.set(c, { s, top: !!top }); for (const q of st.plan.get(c)!) { q.hp = q.maxHp = BAR_HP; q.alive = false; st.cells.get(c)![q.row] = null; } }
    });
    if (p.out) {
      const wide = k ? 2 : 3; for (let i = 0; i < STEPS + wide; i++) for (const d of [1, 2, 3]) this.porch.set(this.cell(b, p, 0, i, d), b);
      for (let i = STEPS; i < STEPS + wide; i++) for (const d of [1, 2]) { const c = this.cell(b, p, k + 1, i, d); s.deck.push(c); this.ground.set(c, GRATE); }
    }
    this.fit(s);
  }
  /** Put the steps themselves in: new, or rebuilt. */
  private fit(s: Stairs) {
    const { sim } = this, { st } = sim, { b, k, plan: p, axis: ax } = s, deck = s.frame.length ? 0 : s.deck.length / 2; s.gone = false; s.hp = s.metal || p.free ? IRON : TIMBER; s.solid = []; s.rest = []; s.ends = [];
    const floor = s.metal ? GRATE : b.roof && k + 1 === b.top ? ROOFING : timber(b) ? 4 : 5; for (const c of this.steps(s)) if (levelOf(c) > (s.metal ? 0 : k)) this.ground.set(c, floor);
    for (let i = 0; i <= STEPS; i++) for (const d of [1, 2]) { if (i === STEPS) s.rest.push(this.cell(b, p, k + 1, i, d)); if (k) s.rest.push(this.cell(b, p, k, Math.min(i, STEPS - 1), d)); }
    for (let i = 0; i < STEPS; i++) for (const d of [1, 2]) { this.lane.set(this.cell(b, p, k, i, d), s); const c = this.cell(b, p, k + 1, i, d); this.lane.set(c, s); this.hole.add(c); }
    for (const c of [...this.shut(b, p, k), ...this.shut(b, p, k + 1, true)]) { st.solid.add(c); s.solid.push(c); }
    const join = (a: number, c: number) => { for (const [m, n] of [[a, c], [c, a]]) { s.ends.push(m); const l = this.gates.get(m); if (l) l.push(n); else this.gates.set(m, [n]); } };
    for (const d of [1, 2]) { join(this.cell(b, p, k, STEPS - 1, d), this.cell(b, p, k + 1, STEPS, d)); join(this.cell(b, p, k, STEPS - 2, d), this.cell(b, p, k + 1, STEPS - 1, d)); }
    // Banisters on both storeys, a wall behind the top step, and a ramp only loose things feel.
    const mid = s.at + s.dir * RUN / 2, side = s.open === 'hi' ? s.hi : s.lo, w = (s.lo + s.hi) / 2;
    const put = (a: number, c: number, y: number, ha: number, hc: number, hy: number, lv: number, g = GROUPS.world, to = s.cols) => {
      const d = RAPIER.ColliderDesc.cuboid(ax === 'x' ? ha : hc, hy, ax === 'x' ? hc : ha).setTranslation((ax === 'x' ? a : c) + lv * OFF, y, ax === 'x' ? c : a).setCollisionGroups(g).setFriction(0.5), col = sim.world.createCollider(d); sim.tag(col, { kind: 'static', mat: s.metal || s.plan.free ? 'metal' : 'wood' }); to.push(col);
    };
    if (deck) { // the landing, with a rail round it
      const n = deck * CELL, m = s.at + s.dir * (RUN + n / 2); put(m, w, -0.05, n / 2, 0.5, 0.05, k + 1, GROUPS.world, s.frame); put(m, side, 0.48, n / 2, 0.04, 0.48, k + 1, GROUPS.world, s.frame); if (k) put(s.at + s.dir * (RUN + n), w, 0.48, 0.04, 0.5, 0.48, k + 1, GROUPS.world, s.frame);
    }
    if (p.free) for (const lv of [k, k + 1]) put(mid, s.open === 'hi' ? s.lo : s.hi, 0.48, RUN / 2, 0.04, 0.48, lv); // nothing beside it to lean on
    put(mid, side, 0.48, RUN / 2, 0.04, 0.48, k); put(s.at + s.dir * (RUN + 0.05), w, 1.2, 0.05, 0.54, 1.2, k, GROUPS.wall);
    put(mid, side, 0.48, RUN / 2, 0.04, 0.48, k + 1); put(s.at - s.dir * 0.04, w, 0.48, 0.04, 0.54, 0.48, k + 1);
    const tilt = Math.atan2(STOREY, RUN), len = Math.hypot(STOREY, RUN), sg = ax === 'x' ? s.dir : -s.dir, ry = Math.sin(sg * tilt / 2), rc = Math.cos(tilt / 2), nx = -Math.sin(tilt) * 0.1, ny = -Math.cos(tilt) * 0.1;
    const a = mid - s.dir * nx, d = RAPIER.ColliderDesc.cuboid(ax === 'x' ? len / 2 : 0.5, 0.1, ax === 'x' ? 0.5 : len / 2).setTranslation((ax === 'x' ? a : w) + k * OFF, STOREY / 2 + ny, ax === 'x' ? w : a).setRotation(ax === 'x' ? { x: 0, y: 0, z: ry, w: rc } : { x: ry, y: 0, z: 0, w: rc }).setCollisionGroups(GROUPS.ramp).setFriction(0.9);
    const ramp = sim.world.createCollider(d); sim.tag(ramp, { kind: 'static', mat: 'wood' }); s.cols.push(ramp);
  }
  /** Storey k of a big building, from its plan. */
  private planned(b: Tall, k: number, r: Rng, sheet: Sheet, taken: number) {
    let rich = false, role = '', place: Place = 'town';
    const { sim } = this, { st } = sim, s = frame(sheet, k * LC), w = st.build(s.spec, st.structures[b.sids[0]].tint); b.sids[k] = w.id; this.sids.set(w.id, b);
    for (const q of s.wins) st.boarded(st.addWindow(q.cells, q.axis), q.nails); for (const q of s.doors) st.addDoor(q.cells, q.axis, q.mat, q.lock, q.nails, q.roll, q.up, q.flat); for (const c of this.cells(b, k)) this.ground.set(c, sheet.deck ? ROOFING : boarded(b) ? 4 : 5); b.full[k] = b.left[k] = [...this.panels(b, k)].length; this.slab(b, k);
    const F = new Furnisher({ r, tile: q => { for (let z = q.z0; z <= q.z1; z++) for (let x = q.x0; x <= q.x1; x++) if (this.ground.has(idx(x, z))) this.ground.set(idx(x, z), 5); }, keep: s.keep, ways: s.ways, prop: (c, x, z, yaw) => sim.stream.addProp(c, x, z, yaw), box: (c, x, z, yaw) => { const o = sim.addContainer(c, x, z, yaw, this.find(c, x, z, r, place, role)); if (c === 'bench') o.searched = true; if (taken && r.next() < taken && !rich && place !== 'vaultflat' && place !== 'nurseflat') o.items.length = 0; } });
    for (const p of sheet.hold ?? []) for (let z = p.z0; z <= p.z1; z++) for (let x = p.x0; x <= p.x1; x++) F.used.add(idx(x, z) + k * LC);
    for (const p of sheet.poles ?? []) for (let z = p.z0 - 2; z <= p.z1 + 2; z++) for (let x = p.x0 - 2; x <= p.x1 + 2; x++) { s.keep.add(idx(x, z) + k * LC); if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) F.used.add(idx(x, z) + k * LC); }
    for (const q of s.rooms) { const x = (q.x0 + q.x1 + 1) / 4, z = (q.z0 + q.z1 + 1) / 4; b.rooms.push({ x, z, k }); rich = !!q.rich; role = q.role; place = placeOfRole(role, b.kind, b.place); F.furnish(q.role, q); if (r.next() < 0.14 && q.role !== 'rooftop') sim.map.lamps.push({ x, y: 1.9, z, kind: 'lantern', yaw: 0 }); }
    for (const q of s.rooms) for (let i = q.pack ?? 0, t = 0; i > 0 && t < 60; t++) { const c = idx(q.x0 + r.int(q.x1 - q.x0 + 1), q.z0 + r.int(q.z1 - q.z0 + 1)); if (F.used.has(c)) continue; sim.stream.addPop(cellX(c), cellZ(c), r.next() < 0.15 ? 'runner' : 'walker'); i--; }
    const open = s.rooms.filter(q => q.role !== 'stairs'); for (let i = sheet.zeds[0] + r.int(sheet.zeds[1] - sheet.zeds[0] + 1), t = 0; i > 0 && t < 200; t++) {
      const q = r.pick(open), c = idx(q.x0 + r.int(q.x1 - q.x0 + 1), q.z0 + r.int(q.z1 - q.z0 + 1)), n = r.next(); if (F.used.has(c) || st.cells.has(c)) continue; sim.stream.addPop(cellX(c), cellZ(c), n < 0.08 ? 'runner' : n < 0.11 ? 'armored' : n < 0.3 ? 'crawler' : 'walker'); i--;
    }
  }
  /** Walls, rooms, furniture and floor of storey k. */
  private storey(b: Tall, k: number, r: Rng, below: Plan, above: Plan | null, exit: Plan | null = null) {
    const { sim } = this, { st } = sim, K = KINDS[b.kind]!, sh = k * LC, X0 = Math.round(b.x0 * 2) + sh, Z0 = Math.round(b.z0 * 2), X1 = Math.round(b.x1 * 2) - 1 + sh, Z1 = Math.round(b.z1 * 2) - 1;
    const low = st.structures[b.sids[0]], ext: Mat = st.plan.get(idx(X0 - sh, Z0))![0].mat, inner: Mat = b.kind === 'police' ? 'brick' : 'drywall', floor = b.kind === 'house' || b.kind === 'store' ? 4 : 5, metal = b.kind !== 'house';
    const shut = new Set([...this.shut(b, below, k, true), ...(above ? this.shut(b, above, k) : [])]), stay = this.taken(b, below, k, true); if (above) for (const c of this.taken(b, above, k, false)) stay.add(c);
    const start = this.cell(b, below, k, STEPS, 1);
    // The door onto the fire escape, and the space inside it.
    const way = (d: number) => exit ? [STEPS, STEPS + 1].map(i => this.cell(b, exit.out ? { ...exit, out: false } : exit, k, i, d)).sort((p, q) => p - q) : [], leave = way(0); for (const d of [1, 2, 3]) for (const c of way(d)) stay.add(c);
    interface Wall { axis: 'x' | 'z'; at: number; a0: number; a1: number; cut: number[] }
    let walls: Wall[] = [], rooms: Room[] = []; const hall = r.next() < 0.18, least = K.min - 1; // some floors are one big room
    // The way from the stairs to every door and the next stairs has to be a metre wide, whatever stands in the rooms.
    const top4 = (p: Plan, i: number) => Math.min(...[i, i + 1].flatMap(q => [this.cell(b, p, k, q, 1), this.cell(b, p, k, q, 2)]));
    const W = X1 - X0 + 1, H = Z1 - Z0 + 1, c0 = idx(X0, Z0), spot = (c: number) => { const z = Math.floor((c - c0) / STRIDE); return z * W + c - c0 - z * STRIDE; }, seen4 = new Uint8Array(W * H), queue = new Int32Array(W * H), bar = new Uint8Array(W * H);
    /** What is in the way for good, before any furniture. */
    const fence = (wall: Set<number>) => { bar.fill(0); for (let x = 0; x < W; x++) bar[x] = bar[(H - 1) * W + x] = 1; for (let z = 0; z < H; z++) bar[z * W] = bar[z * W + W - 1] = 1; for (const c of wall) bar[spot(c)] = 1; for (const c of shut) bar[spot(c)] = 1; };
    const roomy = () => {
      const wide = (n: number) => !bar[n] && !bar[n + 1] && !bar[n + W] && !bar[n + W + 1], a = spot(top4(below, STEPS)); if (!wide(a)) return false;
      seen4.fill(0); seen4[a] = 1; queue[0] = a; let n = 1; for (let i = 0; i < n; i++) for (const d of [1, -1, W, -W]) { const m = queue[i] + d; if (!seen4[m] && wide(m)) { seen4[m] = 1; queue[n++] = m; } }
      return walls.every(w => { const s = w.axis === 'x' ? W : 1, m = spot(w.cut[0]); return seen4[m] && seen4[m - s]; }) && (!above || !!seen4[spot(top4(above, -2))]) && (!exit || !!seen4[spot(Math.min(...way(1), ...way(2)))]);
    };
    for (let t = 0; t < 12; t++) { // draw rooms until every one can be reached
      walls = []; rooms = []; const cuts = new Set<number>();
      const split = (q: Room, n: number) => {
        const w = q.x1 - q.x0 + 1, d = q.z1 - q.z0 + 1, m = least;
        for (let i = 0; i < 16 && t < 11 && !hall; i++) {
          const x = w >= m * 2 + 1 && (d < m * 2 + 1 || w > d || (w === d && r.next() < 0.5)); if (!x && d < m * 2 + 1) break; if (n > 1 && w * d < 150 && r.next() < 0.3) break;
          const lo = x ? q.x0 : q.z0, hi = x ? q.x1 : q.z1, p = lo + m + r.int(hi - lo - 2 * m + 1), a0 = x ? q.z0 : q.x0, a1 = x ? q.z1 : q.x1, c = (a: number) => x ? idx(p, a) : idx(a, p), s = x ? 1 : STRIDE;
          let bad = cuts.has(c(a0 - 1)) || cuts.has(c(a1 + 1)); for (let a = a0; a <= a1; a++) if (stay.has(c(a))) bad = true; if (bad) continue;
          const at = a0 + 1 + r.int(a1 - a0 - 3), cut = [c(at), c(at + 1)]; if (cut.some(v => shut.has(v + s) || shut.has(v - s) || shut.has(v + 2 * s) || shut.has(v - 2 * s))) continue;
          for (const v of cut) for (let j = -2; j <= 2; j++) cuts.add(v + s * j);
          walls.push({ axis: x ? 'z' : 'x', at: p, a0, a1, cut }); split(x ? { ...q, x1: p - 1 } : { ...q, z1: p - 1 }, n + 1); split(x ? { ...q, x0: p + 1 } : { ...q, z0: p + 1 }, n + 1); return;
        }
        rooms.push(q);
      };
      split({ x0: X0 + 1, z0: Z0 + 1, x1: X1 - 1, z1: Z1 - 1 }, 0);
      const wall = new Set<number>(); let open = 0; for (const w of walls) for (let a = w.a0; a <= w.a1; a++) { const c = w.axis === 'z' ? idx(w.at, a) : idx(a, w.at); if (!w.cut.includes(c)) wall.add(c); }
      const seen = new Set([start]), q = [start]; for (const c of q) for (const s of [1, -1, STRIDE, -STRIDE]) { const n = c + s, x = n % STRIDE - STRIDE / 2, z = Math.floor(n / STRIDE) - STRIDE / 2; if (seen.has(n) || x <= X0 || x >= X1 || z <= Z0 || z >= Z1 || wall.has(n) || shut.has(n)) continue; seen.add(n); q.push(n); }
      for (let z = Z0 + 1; z < Z1; z++) for (let x = X0 + 1; x < X1; x++) { const c = idx(x, z); if (!wall.has(c) && !shut.has(c)) open++; }
      fence(wall); if (seen.size >= open - 1 && roomy()) break;
    }
    // Windows on every side, clear of inner walls and of the stairs.
    const wins: { cells: number[]; axis: 'x' | 'z' }[] = [], keep = new Set([...stay, ...shut]);
    for (const [axis, at, lo, hi, inn] of [['x', Z0, X0, X1, STRIDE], ['x', Z1, X0, X1, -STRIDE], ['z', X0, Z0, Z1, 1], ['z', X1, Z0, Z1, -1]] as ['x' | 'z', number, number, number, number][]) {
      const c = (a: number) => axis === 'x' ? idx(a, at) : idx(at, a), joints = [lo, ...walls.filter(w => w.axis !== axis && (Math.abs(w.a0 - at) === 1 || Math.abs(w.a1 - at) === 1)).map(w => w.at).sort((a, q) => a - q), hi];
      for (let i = 1; i < joints.length; i++) {
        const a = joints[i - 1] + 1, len = joints[i] - a, n = len >= 11 ? 2 : len >= 5 ? 1 : 0;
        for (let j = 0; j < n; j++) { const o = Math.round(a + len * (j + 0.5) / n - 1.5), cells = [c(o), c(o + 1), c(o + 2)]; if (cells.some(v => shut.has(v + inn) || shut.has(v + 2 * inn) || leave.some(e => v === e || v - 1 === e || v + 1 === e || v - STRIDE === e || v + STRIDE === e))) continue; wins.push({ cells, axis }); for (const v of cells) keep.add(v + inn); }
      }
    }
    const spec: WallSpec = new Map(), glass = new Set(wins.flatMap(w => w.cells)), gaps = new Set([...walls.flatMap(w => w.cut), ...leave]);
    const add = (axis: 'x' | 'z', at: number, a0: number, a1: number, mat: Mat, out: boolean) => { for (let a = a0; a <= a1; a++) { const c = axis === 'x' ? idx(a, at) : idx(at, a), old = spec.get(c); if (old) { old[axis] = true; continue; } spec.set(c, { mat, x: axis === 'x', z: axis === 'z', ext: out, rows: Array.from({ length: ROWS }, (_, y) => y === 4 || (gaps.has(c) ? false : glass.has(c) ? y < 2 : true)) }); } };
    add('x', Z0, X0, X1, ext, true); add('x', Z1, X0, X1, ext, true); add('z', X0, Z0, Z1, ext, true); add('z', X1, Z0, Z1, ext, true); for (const w of walls) add(w.axis, w.at, w.a0, w.a1, inner, false);
    const s = st.build(spec, low.tint), ways = new Set([start]); b.sids[k] = s.id; this.sids.set(s.id, b);
    for (const w of wins) st.addWindow(w.cells, w.axis); if (exit) st.addDoor(leave, exit.side === 'n' || exit.side === 's' ? 'x' : 'z', 'metal');
    for (const w of walls) { st.addDoor(w.cut, w.axis, metal && r.next() < 0.4 ? 'metal' : 'wood'); const n = w.axis === 'x' ? STRIDE : 1; for (const c of w.cut) { ways.add(c + n); ways.add(c - n); for (let j = -2; j <= 2; j++) keep.add(c + n * j); } }
    for (const c of this.cells(b, k)) this.ground.set(c, floor);
    b.full[k] = b.left[k] = [...this.panels(b, k)].length; this.slab(b, k);

    // --- what is in the rooms
    const size = (q: Room) => (q.x1 - q.x0 + 1) * (q.z1 - q.z0 + 1), top = k === 2; rooms.sort((p, q) => size(q) - size(p));
    let role = '', place: Place = 'town';
    const F = new Furnisher({
      r, keep, ways, prop: (c, x, z, yaw) => sim.stream.addProp(c, x, z, yaw), tile: q => { for (let z = q.z0; z <= q.z1; z++) for (let x = q.x0; x <= q.x1; x++) this.ground.set(idx(x, z), 5); },
      box: (c, x, z, yaw) => { sim.addContainer(c, x, z, yaw, this.find(c, x, z, r, place, role)); },
      ok: cells => { const add = cells.filter(c => !bar[spot(c)]); for (const c of add) bar[spot(c)] = 1; if (roomy()) return true; for (const c of add) bar[spot(c)] = 0; return false; },
    }), used = F.used; for (const c of shut) used.add(c);
    const what = rooms.map((_, i): Role => top && i === 0 ? 'stash' : K.rooms[i % K.rooms.length]);
    if (b.kind === 'house' && rooms.length > 2) { const l = rooms.length - 1; for (let i = 0; i < l; i++) if (what[i] === 'bath') what[i] = 'bedroom'; what[l] = 'bath'; } // the smallest room
    rooms.forEach((q, i) => {
      const x = (q.x0 + q.x1 + 1) / 4, z = (q.z0 + q.z1 + 1) / 4; b.rooms.push({ x, z, k });
      if (i === 0 && r.next() < 0.45 && !keep.has(cellAt(x, z))) sim.map.lamps.push({ x, y: 1.9, z, kind: 'lantern', yaw: 0 });
      role = what[i]; place = placeOfRole(role, b.kind, b.place); F.furnish(what[i], q);
    });
    for (let i = K.zeds[0] + r.int(K.zeds[1] - K.zeds[0] + 1); i > 0; i--) {
      const q = r.pick(rooms), x = (q.x0 + q.x1 + 1) / 4 + r.range(-0.8, 0.8), z = (q.z0 + q.z1 + 1) / 4 + r.range(-0.8, 0.8), c = cellAt(x, z), n = r.next(); if (used.has(c) || shut.has(c) || st.cells.has(c)) continue;
      sim.stream.addPop(x, z, n < 0.08 ? 'runner' : n < (b.kind === 'police' ? 0.3 : 0.1) ? 'armored' : n < 0.36 ? 'crawler' : 'walker');
    }
  }
  /** What is left of a floor, as boxes: the stairs' opening and the holes left out. type: only where it is floored with this. Metres on the ground. */
  strips(b: Tall, k: number, type?: number) {
    const X0 = Math.round(b.x0 * 2), X1 = Math.round(b.x1 * 2), Z1 = Math.round(b.z1 * 2), out: { x0: number; z0: number; x1: number; z1: number }[] = []; let open: typeof out = [];
    for (let z = Math.round(b.z0 * 2); z < Z1; z++) {
      const row: typeof out = []; let a = -1e9;
      for (let x = X0; x <= X1; x++) { const c = idx(x + k * LC, z), on = x < X1 && this.ground.has(c) && !this.hole.has(c) && (type === undefined || this.ground.get(c) === type); if (on && a < -1e8) a = x; else if (!on && a > -1e8) { row.push({ x0: a / 2, x1: x / 2, z0: z / 2, z1: z / 2 + 0.5 }); a = -1e9; } }
      open = row.map(r => { const o = open.find(q => q.x0 === r.x0 && q.x1 === r.x1); if (o) { o.z1 = r.z1; return o; } out.push(r); return r; });
    }
    return out;
  }
  private slab(b: Tall, k: number) {
    const { sim } = this; for (const c of b.cols[k] ?? []) sim.untag(c); b.cols[k] = [];
    for (const { x0, z0, x1, z1 } of this.strips(b, k)) { const c = sim.world.createCollider(RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, 0.1, (z1 - z0) / 2).setTranslation((x0 + x1) / 2 + k * OFF, -0.1, (z0 + z1) / 2).setCollisionGroups(GROUPS.world).setFriction(0.9)); sim.tag(c, { kind: 'static', mat: 'wood' }); b.cols[k].push(c); }
  }
}
