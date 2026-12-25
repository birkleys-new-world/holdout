// Upper storeys. Every system in the game works on a flat 2D world, so an upstairs is simply another piece of that flat world,
// shifted a long way east: storey k of a building lies at x + k * OFF. Walls, doors, boards, fire, furniture and building all work up
// there unchanged, and floors can't touch each other by accident. This file knows how the storeys fit together: stairs, falling,
// and how a bullet or a glance passes from one to the next. Drawing puts each storey back where it belongs (view/storeys.ts).
import RAPIER from '@dimforge/rapier3d-compat';
import { CELL, GRID, GROUPS, ROWS, STRIDE, type Mat } from './config.ts';
import { CONTAINERS, rareFinds, rollLoot, type ContainerKind } from './items.ts';
import type { Corpse } from './ragdoll.ts';
import { Rng } from './rng.ts';
import { PROPS, type PropKind, type Sim } from './sim.ts';
import { CHUNK } from './stream.ts';
import { flat, level, levelOf, OFF, onto, STOREY, TOP } from './levels.ts';
import { cellAt, cellX, cellZ, idx, type Structure, type WallSpec, type Window } from './structures.ts';
import { tileOf } from './tiles.ts';
import type { Building } from './worldgen.ts';

/** Steps are STEPS cells long and two wide, along an outside wall. Near the top you pass to the storey above. */
const LC = OFF / CELL, STEPS = 7, RUN = STEPS * CELL, UP = RUN - 0.3, DOWN = RUN - 0.5;
export interface Stairs { b: Tall; /** the storey they start on */ k: number; axis: 'x' | 'z'; dir: 1 | -1; /** along the axis: where they start */ at: number; /** across it: the near and far side */ lo: number; hi: number; /** which side the open banister is on */ open: 'lo' | 'hi'; /** broken */ gone: boolean; cols: RAPIER.Collider[]; /** cells it closes off, cells whose floor holds it up, and the ends of it */ solid: number[]; rest: number[]; ends: number[] }
export interface Tall { /** squares of floor each storey still has, and had; goes up when what is drawn has to change */ left: number[]; full: number[]; rev: number; id: number; kind: Building['kind']; x0: number; z0: number; x1: number; z1: number; floors: number; stairs: Stairs[]; down: boolean; cols: RAPIER.Collider[][]; sids: number[]; rooms: { x: number; z: number; k: number }[]; /** its upstairs windows, once somebody needs them */ wins?: Window[] }
type Side = 'n' | 's' | 'e' | 'w';
interface Plan { side: Side; a0: number; dir: 1 | -1 }
interface Room { x0: number; z0: number; x1: number; z1: number }

const KINDS: Partial<Record<Building['kind'], { p: number; min: number; zeds: [number, number]; rooms: ContainerRoom[] }>> = {
  house: { p: 0.6, min: 6, zeds: [0, 2], rooms: ['bedroom', 'bath', 'bedroom', 'study', 'bedroom'] }, store: { p: 0.55, min: 7, zeds: [1, 3], rooms: ['stock', 'study', 'bedroom', 'stock'] },
  police: { p: 0.9, min: 7, zeds: [2, 4], rooms: ['office', 'lockers', 'office', 'lockers'] }, clinic: { p: 0.9, min: 6, zeds: [2, 4], rooms: ['ward', 'pharmacy', 'ward', 'office', 'ward'] },
};
type ContainerRoom = 'bedroom' | 'bath' | 'study' | 'stock' | 'office' | 'lockers' | 'ward' | 'pharmacy' | 'stash';
/** One in this many tall buildings has a third floor, and every tile with one big enough has at least one. */
const THIRD = 0.16;
/** Floors come down in squares of this many cells. weak: once the walls below have lost this much of what holds a square up, it goes. */
const PANEL = 2, WEAK = 0.45, SPAN = 6;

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
  /** Squares of floor that have come down, by their first cell, and those the clients haven't heard about yet. */
  fallen = new Set<number>(); moved: number[] = [];
  /** Squares about to come down, and in how many seconds. */
  private due = new Map<number, number>();
  /** Storeys whose walls lost something, as building * 4 + storey; and what held each square up when it was built. */
  private weak = new Set<number>(); private sound = new Map<number, number>(); private sids = new Map<number, Tall>();
  constructor(sim: Sim) { this.sim = sim; }

  // --- where things are ---
  tallAt(x: number, z: number) { return this.over.get(cellAt(flat(x), z)); }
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
    if (t < max && this.sim.indoors(flat(p.x + d.x * t), p.z + d.z * t)) dx = NaN;
    const g = this.gate(p.x, p.z, d.x, d.z, Math.min(max, t)); if (g) return g;
    return t < max ? { t: t + 1e-4, dx, dy } : null;
  }
  /** Where a line passes the top of a staircase: from there on it is on the other storey. */
  private gate(x: number, z: number, dx: number, dz: number, max: number) {
    const b = this.tallAt(x, z); if (!b || b.down) return null; const k = level(x);
    for (const s of b.stairs) {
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
      if (Math.abs(i - j) > 1) return false;
      const dx = flat(bx) - flat(ax), dz = bz - az, l = Math.hypot(dx, dz); if (l < 0.05) return false;
      const g = this.gate(ax, az, dx / l, dz / l, l); if (!g || level(ax + g.dx) !== j) return false;
      const y = (d: number) => ay + (by - ay) * d / l, mx = ax + dx / l * g.t, mz = az + dz / l * g.t;
      return this.clear(ax, ay, az, mx, y(g.t), mz) && this.clear(mx + g.dx, y(g.t), mz, bx, by, bz);
    }
    const o = this.out(ax, ay, az, flat(bx) - flat(ax), bz - az), q = this.out(bx, by, bz, flat(ax) - flat(bx), az - bz); if (o) { ax = o.x; az = o.z; } if (q) { bx = q.x; bz = q.z; }
    const dx = flat(bx) - flat(ax), dy = by + j * STOREY - ay - i * STOREY, dz = bz - az, l = Math.hypot(dx, dy, dz), d = { x: dx / l, y: dy / l, z: dz / l }, p = { x: ax, y: ay, z: az };
    let left = l;
    for (let n = 0; n < 5; n++) {
      const h = this.hop(p, d, left), t = h ? h.t : left;
      if (!this.clear(p.x, p.y, p.z, p.x + d.x * t, p.y + d.y * t, p.z + d.z * t)) return false;
      if (!h) return level(p.x) === j; if (h.dx !== h.dx) return false;
      p.x += d.x * t + h.dx; p.y += d.y * t + h.dy; p.z += d.z * t; left -= t;
    }
    return false;
  }
  /** Standing at an upstairs window and looking down out of it, your eyes and your gun are out over the sill: the spot just outside. Otherwise null. */
  out(x: number, y: number, z: number, dx: number, dz: number) {
    if (!level(x) || y < 1.1) return null; const l = Math.hypot(dx, dz); if (l < 1e-6) return null; const { st } = this.sim;
    for (let t = 0.1; t < 1.05; t += 0.1) {
      const c = cellAt(x + dx / l * t, z + dz / l * t), w = st.windowAt.get(c); if (!w) { if (st.cells.has(c)) return null; continue; }
      if (st.obstacle(c) !== 'vault') return null;
      for (let u = t + 0.1; u < t + 0.9; u += 0.05) { const a = x + dx / l * u, b = z + dz / l * u; if (!this.ground.has(cellAt(a, b))) return { x: a + dx / l * 0.05, z: b + dz / l * 0.05, w }; } return null;
    }
    return null;
  }
  /** Right up against a window, a hole or an edge, facing it? Only then do you look down. */
  brink(x: number, z: number, dx: number, dz: number) {
    if (!level(x)) return false; const l = Math.hypot(dx, dz) || 1, { st } = this.sim;
    for (let t = 0.1; t < 0.51; t += 0.05) { const c = cellAt(x + dx / l * t, z + dz / l * t); if (!this.ground.has(c)) return true; if (st.windowAt.has(c)) return st.obstacle(c) === 'vault'; if (st.cells.has(c)) return false; }
    return false;
  }
  private clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz); return l < 0.06 || !this.sim.castRay(ax, ay, az, dx / l, dy / l, dz / l, l - 0.05, GROUPS.qSight);
  }

  // --- falling ---
  /** Part of a wall broke: see what it was holding up. */
  strain(s: Structure) { const b = this.sids.get(s.id); if (b) { const j = b.sids.indexOf(s.id); if (j < b.floors - 1) this.weak.add(b.id * 4 + j); } }
  /** How well each square of storey k is held up by the walls below it. fresh: as it was built. */
  private held(b: Tall, k: number, fresh: boolean) {
    const { st } = this.sim, posts: [number, number, number][] = [], out = new Map<number, number>();
    for (const c of st.structures[b.sids[k - 1]].cells) { let n = 0; for (const q of st.plan.get(c) ?? []) if (fresh || q.alive) n++; if (n) posts.push([flat(cellX(c)), cellZ(c), n]); }
    for (const p of this.panels(b, k)) {
      const x = flat(cellX(p)) + 0.25, z = cellZ(p) + 0.25; let h = 0; for (const [u, v, n] of posts) { const d = (u - x) ** 2 + (v - z) ** 2; if (d < SPAN * SPAN) h += n / (0.6 + d); } out.set(p, h);
    }
    return out;
  }
  private inspect() {
    for (const w of this.weak) {
      const b = this.list[w >> 2], k = (w & 3) + 1; let first = true; if (!b.left[k]) continue;
      if (!this.sound.has(this.panel(b, k, b.x0, b.z0))) for (const [p, h] of this.held(b, k, true)) this.sound.set(p, h);
      for (const [p, h] of this.held(b, k, false)) if (!this.fallen.has(p) && !this.due.has(p) && h < this.sound.get(p)! * WEAK) { this.due.set(p, this.sim.rng.range(0.5, 1.1)); if (first) this.groan(p); first = false; }
    }
    this.weak.clear();
  }
  /** Timber giving way: a moment's warning. */
  private groan(p: number) { this.sim.emit({ t: 'sound', id: 'creak', x: cellX(p), z: cellZ(p) }); this.sim.noise(cellX(p), cellZ(p), 14); }
  /** Bring down the floor within r of a spot upstairs. */
  cave(x: number, z: number, r: number, wait = 0.3) {
    const b = this.tallAt(x, z), k = level(x); if (!b || !k) return 0; let n = 0;
    for (const p of this.panels(b, k)) { const d = Math.hypot(cellX(p) + 0.25 - x, cellZ(p) + 0.25 - z); if (d < r && !this.fallen.has(p)) { this.due.set(p, Math.min(this.due.get(p) ?? 99, wait + d * 0.12 + this.sim.rng.range(0, 0.12))); n++; } }
    if (n) this.groan(cellAt(x, z)); return n;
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
    }
    sim.nav.price(price);
    const on = (x: number, z: number) => level(x) > 0 && here.has(cellAt(x, z));
    for (const q of [...sim.props.map(p => p.body), ...sim.debris.map(d => d.body)]) { const t = q.translation(); if (on(t.x, t.z)) q.wakeUp(); }
    for (const c of sim.corpses) if (!c.bodies && on(c.pose.p[1].x, c.pose.p[1].z)) this.drop(c);
    if (!sim.auth) return;
    for (const c of here) { for (const q of [...st.cells.get(c) ?? []]) if (q) st.breakBlock(q, 0, 0, true); const d = st.doorAt.get(c); if (d?.alive) st.damageDoor(d, 1e9, 0, 0); }
    for (const c of sim.containers) if (!c.gone && on(c.x, c.z)) { for (const i of c.items) sim.dropItem(i, c.x, c.z); sim.removeContainer(c); }
    for (const g of [...sim.ground]) if (on(g.x, g.z)) { sim.ground.splice(sim.ground.indexOf(g), 1); sim.dropItem(g.item, g.x, g.z); }
    for (const u of [...sim.builds.list.values()]) if (on(u.x, u.z)) sim.builds.damage(u, 1e9, 0, 0);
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
    const { sim } = this, price: number[] = [...s.solid]; s.gone = true; s.b.rev++;
    for (const p of sim.players.values()) if (this.lane.get(cellAt(p.x, p.z)) === s && level(p.x) === s.k && p.high <= 0) { p.high = this.h(p.x, p.z); p.highV = 0; }
    for (const z of sim.zombies) if (sim.auth && this.lane.get(cellAt(z.x, z.z)) === s && level(z.x) === s.k) { z.high = this.h(z.x, z.z); z.fall = 0.01; }
    for (const [c, q] of this.lane) if (q === s) { this.lane.delete(c); price.push(c); if (this.hole.delete(c) || levelOf(c) > s.k) this.ground.delete(c); }
    for (const c of s.ends) this.gates.delete(c); for (const c of s.solid) sim.st.solid.delete(c); for (const c of s.cols) sim.untag(c); s.cols = [];
    sim.nav.price(price); for (const p of sim.props) p.body.wakeUp(); for (const d of sim.debris) d.body.wakeUp();
    const at = (a: number) => { const u = s.at + s.dir * a, v = (s.lo + s.hi) / 2; return s.axis === 'x' ? [u + s.k * OFF, v] : [v + s.k * OFF, u]; }, [mx, mz] = at(RUN / 2);
    if (sim.auth) { sim.emit({ t: 'break', x: mx, y: 1.2, z: mz, mat: 'wood', size: 2.4 }); sim.noise(mx, mz, 22); }
    if (!sim.headless && !old) for (let i = 1; i < 11; i++) { const [x, z] = at(RUN * i / 12), w = s.axis === 'x' ? [0.13, 0.48] : [0.48, 0.13]; sim.spawnDebris(x, Math.max(0.15, STOREY * i / 12), z, w[0], 0.03, w[1], 'wood', sim.rng.range(-0.7, 0.7), 0, sim.rng.range(-0.7, 0.7)); }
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
    const b = this.sids.get(s.id), { sim } = this; if (!b || !sim.auth) return; const from = b.sids.indexOf(s.id); if (from >= b.floors - 1 || !b.left[from + 1]) return;
    const a = sim.st.lastBreak, x = a ? flat(a.x) : b.x0, z = a ? a.z : b.z0; let n = 0;
    for (const p of this.panels(b, from + 1)) if (!this.fallen.has(p)) { this.due.set(p, Math.min(this.due.get(p) ?? 99, 0.25 + Math.hypot(flat(cellX(p)) - x, cellZ(p) - z) * 0.09 + sim.rng.range(0, 0.2))); n++; }
    if (n) { this.groan(cellAt(x, z)); sim.emit({ t: 'collapse', n: 80, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }); sim.noise((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 45); }
  }
  /** The square of floor a spot belongs to. */
  private panel(b: Tall, k: number, x: number, z: number) { const X0 = Math.round(b.x0 * 2), Z0 = Math.round(b.z0 * 2), on = (v: number, o: number) => o + Math.floor((Math.floor(v * 2) - o) / PANEL) * PANEL; return idx(on(flat(x), X0) + k * LC, on(z, Z0)); }
  private *panels(b: Tall, k: number) { for (let z = Math.round(b.z0 * 2); z < Math.round(b.z1 * 2); z += PANEL) for (let x = Math.round(b.x0 * 2); x < Math.round(b.x1 * 2); x += PANEL) yield idx(x + k * LC, z); }
  private *square(b: Tall, p: number) { for (let j = 0; j < PANEL; j++) for (let i = 0; i < PANEL; i++) { const c = p + i + j * STRIDE; if (flat(cellX(c)) < b.x1 && cellZ(c) < b.z1) yield c; } }
  private *cells(b: Tall, k: number) { for (let z = Math.round(b.z0 * 2); z < Math.round(b.z1 * 2); z++) for (let x = Math.round(b.x0 * 2); x < Math.round(b.x1 * 2); x++) yield idx(x + k * LC, z); }

  // --- building them ---
  /** Give some of these buildings an upstairs. Runs after everything else on the tile is in place and rolls its own dice, so it moves nothing. */
  raise(all: Building[], seed: number) {
    const { sim } = this, st = sim.st, from = { b: st.blocks.length, w: st.windows.length, d: st.doors.length }, picked: { b: Building; r: Rng; n: number }[] = [];
    for (const b of all) {
      const k = KINDS[b.kind]; if (!k) continue;
      const r = new Rng((seed ^ Math.imul(Math.round(b.x0 * 2) + 77, 73856093) ^ Math.imul(Math.round(b.z0 * 2) - 31, 83492791)) >>> 0 || 1);
      if (r.next() < k.p) picked.push({ b, r, n: r.next() < THIRD ? 3 : 2 });
    }
    const big = (b: Building) => (b.x1 - b.x0) * (b.z1 - b.z0);
    if (picked.length && !picked.some(q => q.n > 2)) picked.reduce((a, q) => big(q.b) > big(a.b) ? q : a).n = 3;
    for (const q of picked) this.build(q.b, q.r, q.n);
    sim.stream.index(from, { x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 });
  }
  private build(q: Building, r: Rng, floors: number) {
    const { sim } = this, { st } = sim, low = st.structures.find(s => s.roof && !s.roof.slab && s.roof.x0 === q.x0 && s.roof.z0 === q.z0); if (!low) return;
    const b: Tall = { id: this.list.length, kind: q.kind, x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z1, floors, stairs: [], down: false, left: [0], full: [0], rev: 0, cols: [[]], sids: [low.id], rooms: [] };
    const first = this.site(b, 0, r, new Set()); if (!first) return; // no room for stairs: it stays as it is
    for (const c of this.cells(b, 0)) this.over.set(c, b);
    this.list.push(b); this.sids.set(low.id, b); this.lay(b, first, 0);
    let below = first;
    for (let k = 1; k < floors; k++) {
      const more = k < floors - 1 ? this.site(b, k, r, this.taken(b, below, k, true)) : null; if (k < floors - 1 && !more) b.floors = floors = k + 1;
      this.storey(b, k, r, below, more); if (more) { this.lay(b, more, k); below = more; }
    }
    const up = b.floors - 1, old = low.roof!, top = st.structures[b.sids[up]];
    top.roof = { ...old, x0: old.x0 + up * OFF, x1: old.x1 + up * OFF, total: top.ring, gone: false }; // the roof goes on the top storey
    for (let k = 0; k < up; k++) { const s = st.structures[b.sids[k]]; s.roof ??= { ...old, x0: old.x0 + k * OFF, x1: old.x1 + k * OFF, total: s.ring, gone: false }; s.roof.slab = true; }
    sim.nav.price([...this.cells(b, 0)]);
    for (let k = 1; k < b.floors; k++) { const i = tileOf(b.x0 + k * OFF), i1 = tileOf(b.x1 + k * OFF), j = tileOf(b.z0), j1 = tileOf(b.z1); for (let u = i; u <= i1; u++) for (let v = j; v <= j1; v++) if (!sim.nav.cost.has(u, v)) sim.nav.cost.set(u, v, new Uint8Array(GRID * GRID)); sim.nav.price([...this.cells(b, k)]); }
  }
  /** A cell of a staircase plan: i along it from the first step, d inwards from the wall. */
  private cell(b: Tall, p: Plan, k: number, i: number, d: number) {
    const X0 = Math.round(b.x0 * 2), Z0 = Math.round(b.z0 * 2), X1 = Math.round(b.x1 * 2) - 1, Z1 = Math.round(b.z1 * 2) - 1, a = p.a0 + p.dir * i;
    const [x, z] = p.side === 'n' ? [a, Z0 + d] : p.side === 's' ? [a, Z1 - d] : p.side === 'w' ? [X0 + d, a] : [X1 - d, a]; return idx(x + k * LC, z);
  }
  /** Every cell a staircase needs. up: as it lies on the storey it reaches. */
  private taken(b: Tall, p: Plan, k: number, up: boolean) { const s = new Set<number>(); for (let i = up ? -1 : -3; i <= STEPS + (up ? 3 : 1); i++) for (let d = 1; d <= 3; d++) s.add(this.cell(b, p, k, i, d)); return s; }
  /** Somewhere along an outside wall with room for stairs, that cuts nothing off. */
  private site(b: Tall, k: number, r: Rng, avoid: Set<number>): Plan | null {
    const { sim } = this, { st } = sim, X0 = Math.round(b.x0 * 2), Z0 = Math.round(b.z0 * 2), X1 = Math.round(b.x1 * 2) - 1, Z1 = Math.round(b.z1 * 2) - 1, plans: Plan[] = [];
    for (const side of ['n', 's', 'e', 'w'] as Side[]) { const lo = side === 'n' || side === 's' ? X0 + 1 : Z0 + 1, hi = side === 'n' || side === 's' ? X1 - 1 : Z1 - 1; for (let a = lo; a <= hi; a++) for (const dir of [1, -1] as const) if (a - dir * 2 >= lo && a - dir * 2 <= hi && a + dir * (STEPS + 1) >= lo && a + dir * (STEPS + 1) <= hi) plans.push({ side, a0: a, dir }); }
    r.shuffle(plans);
    const props = k ? [] : this.stored(b);
    for (const pass of [0, 1]) for (const p of plans) {
      let ok = true;
      for (let i = -2; ok && i <= STEPS; i++) for (let d = 1; ok && d <= 3; d++) {
        const c = this.cell(b, p, k, i, d); if (avoid.has(c)) { ok = false; break; } if (k || i === STEPS) continue; // a metre clear in front of the first step, the whole width
        if (st.cells.has(c) || st.solid.has(c) || st.doorAt.has(c)) ok = false;
      }
      if (ok) for (let i = -2; ok && i <= STEPS; i++) { const c = this.cell(b, p, k, i, 0); if (st.doorAt.has(c) || (!pass && st.windowAt.has(c))) ok = false; }
      if (!ok) continue; if (k) return p;
      const lie = props.filter(q => { for (let i = -2; i < STEPS; i++) for (let d = 1; d <= 3; d++) { const c = this.cell(b, p, 0, i, d); if (Math.abs(cellX(c) - q.x) < 0.25 + q.h && Math.abs(cellZ(c) - q.z) < 0.25 + q.h) return true; } return false; });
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
    const l: number[] = []; for (let i = 0; i < STEPS; i++) { l.push(this.cell(b, p, k, i, 3)); if (up && i < STEPS - 1) l.push(this.cell(b, p, k, i, 1), this.cell(b, p, k, i, 2)); }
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
    const s: Stairs = { b, k, axis: ax, dir: p.dir, at: u - p.dir * CELL / 2, lo: Math.min(v(c1), v(c2)) - CELL / 2, hi: Math.max(v(c1), v(c2)) + CELL / 2, open: v(c2) > v(c1) ? 'hi' : 'lo', gone: false, cols: [], solid: [], rest: [], ends: [] }; b.stairs.push(s);
    for (let i = 0; i <= STEPS; i++) for (const d of [1, 2]) { if (i === STEPS) s.rest.push(this.cell(b, p, k + 1, i, d)); if (k) s.rest.push(this.cell(b, p, k, Math.min(i, STEPS - 1), d)); }
    for (let i = 0; i < STEPS; i++) for (const d of [1, 2]) { this.lane.set(this.cell(b, p, k, i, d), s); const c = this.cell(b, p, k + 1, i, d); this.lane.set(c, s); this.hole.add(c); }
    for (const c of [...this.shut(b, p, k), ...this.shut(b, p, k + 1, true)]) { st.solid.add(c); s.solid.push(c); }
    const join = (a: number, c: number) => { for (const [m, n] of [[a, c], [c, a]]) { s.ends.push(m); const l = this.gates.get(m); if (l) l.push(n); else this.gates.set(m, [n]); } };
    for (const d of [1, 2]) { join(this.cell(b, p, k, STEPS - 1, d), this.cell(b, p, k + 1, STEPS, d)); join(this.cell(b, p, k, STEPS - 2, d), this.cell(b, p, k + 1, STEPS - 1, d)); }
    // Banisters on both storeys, a wall behind the top step, and a ramp only loose things feel.
    const mid = s.at + s.dir * RUN / 2, side = s.open === 'hi' ? s.hi : s.lo, w = (s.lo + s.hi) / 2;
    const put = (a: number, c: number, y: number, ha: number, hc: number, hy: number, lv: number, g = GROUPS.world) => {
      const d = RAPIER.ColliderDesc.cuboid(ax === 'x' ? ha : hc, hy, ax === 'x' ? hc : ha).setTranslation((ax === 'x' ? a : c) + lv * OFF, y, ax === 'x' ? c : a).setCollisionGroups(g).setFriction(0.5), col = sim.world.createCollider(d); sim.tag(col, { kind: 'static', mat: 'wood' }); s.cols.push(col);
    };
    put(mid, side, 0.48, RUN / 2, 0.04, 0.48, k); put(s.at + s.dir * (RUN + 0.05), w, 1.2, 0.05, 0.54, 1.2, k, GROUPS.wall);
    put(mid, side, 0.48, RUN / 2, 0.04, 0.48, k + 1); put(s.at - s.dir * 0.04, w, 0.48, 0.04, 0.54, 0.48, k + 1);
    const tilt = Math.atan2(STOREY, RUN), len = Math.hypot(STOREY, RUN), sg = ax === 'x' ? s.dir : -s.dir, ry = Math.sin(sg * tilt / 2), rc = Math.cos(tilt / 2), nx = -Math.sin(tilt) * 0.1, ny = -Math.cos(tilt) * 0.1;
    const a = mid - s.dir * nx, d = RAPIER.ColliderDesc.cuboid(ax === 'x' ? len / 2 : 0.5, 0.1, ax === 'x' ? 0.5 : len / 2).setTranslation((ax === 'x' ? a : w) + k * OFF, STOREY / 2 + ny, ax === 'x' ? w : a).setRotation(ax === 'x' ? { x: 0, y: 0, z: ry, w: rc } : { x: ry, y: 0, z: 0, w: rc }).setCollisionGroups(GROUPS.ramp).setFriction(0.9);
    const ramp = sim.world.createCollider(d); sim.tag(ramp, { kind: 'static', mat: 'wood' }); s.cols.push(ramp);
  }
  /** Walls, rooms, furniture and floor of storey k. */
  private storey(b: Tall, k: number, r: Rng, below: Plan, above: Plan | null) {
    const { sim } = this, { st } = sim, K = KINDS[b.kind]!, sh = k * LC, X0 = Math.round(b.x0 * 2) + sh, Z0 = Math.round(b.z0 * 2), X1 = Math.round(b.x1 * 2) - 1 + sh, Z1 = Math.round(b.z1 * 2) - 1;
    const low = st.structures[b.sids[0]], ext: Mat = st.plan.get(idx(X0 - sh, Z0))![0].mat, inner: Mat = b.kind === 'police' ? 'brick' : 'drywall', floor = b.kind === 'house' || b.kind === 'store' ? 4 : 5, metal = b.kind !== 'house';
    const shut = new Set([...this.shut(b, below, k, true), ...(above ? this.shut(b, above, k) : [])]), stay = this.taken(b, below, k, true); if (above) for (const c of this.taken(b, above, k, false)) stay.add(c);
    const start = this.cell(b, below, k, STEPS, 1);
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
      return walls.every(w => { const s = w.axis === 'x' ? W : 1, m = spot(w.cut[0]); return seen4[m] && seen4[m - s]; }) && (!above || !!seen4[spot(top4(above, -2))]);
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
        for (let j = 0; j < n; j++) { const o = Math.round(a + len * (j + 0.5) / n - 1.5), cells = [c(o), c(o + 1), c(o + 2)]; if (cells.some(v => shut.has(v + inn) || shut.has(v + 2 * inn))) continue; wins.push({ cells, axis }); for (const v of cells) keep.add(v + inn); }
      }
    }
    const spec: WallSpec = new Map(), glass = new Set(wins.flatMap(w => w.cells)), gaps = new Set(walls.flatMap(w => w.cut));
    const add = (axis: 'x' | 'z', at: number, a0: number, a1: number, mat: Mat, out: boolean) => { for (let a = a0; a <= a1; a++) { const c = axis === 'x' ? idx(a, at) : idx(at, a), old = spec.get(c); if (old) { old[axis] = true; continue; } spec.set(c, { mat, x: axis === 'x', z: axis === 'z', ext: out, rows: Array.from({ length: ROWS }, (_, y) => y === 4 || (gaps.has(c) ? false : glass.has(c) ? y < 2 : true)) }); } };
    add('x', Z0, X0, X1, ext, true); add('x', Z1, X0, X1, ext, true); add('z', X0, Z0, Z1, ext, true); add('z', X1, Z0, Z1, ext, true); for (const w of walls) add(w.axis, w.at, w.a0, w.a1, inner, false);
    const s = st.build(spec, low.tint); b.sids[k] = s.id; this.sids.set(s.id, b);
    for (const w of wins) st.addWindow(w.cells, w.axis);
    for (const w of walls) { st.addDoor(w.cut, w.axis, metal && r.next() < 0.4 ? 'metal' : 'wood'); const n = w.axis === 'x' ? STRIDE : 1; for (const c of w.cut) for (let j = -2; j <= 2; j++) keep.add(c + n * j); }
    for (const c of this.cells(b, k)) this.ground.set(c, floor);
    b.full[k] = b.left[k] = [...this.panels(b, k)].length; this.slab(b, k);

    // --- what is in the rooms
    const size = (q: Room) => (q.x1 - q.x0 + 1) * (q.z1 - q.z0 + 1), used = new Set<number>(), top = k === TOP; rooms.sort((p, q) => size(q) - size(p));
    const wallSpot = (q: Room, hw: number, hd: number) => {
      for (let t = 0; t < 30; t++) {
        const s = r.pick(['n', 's', 'e', 'w'] as Side[]), x = s === 'n' || s === 's', lo = (x ? q.x0 : q.z0) / 2, hi = (x ? q.x1 : q.z1) / 2 + 0.5; if (hi - lo < hw * 2 + 0.1) continue;
        const a = r.range(lo + hw, hi - hw), depth = Math.max(1, Math.ceil(hd * 4 - 0.6) / 2), cells: number[] = [];
        for (let u = Math.floor((a - hw + 0.08) * 2); u <= Math.floor((a + hw - 0.08) * 2); u++) for (let v = 0; v < depth; v++) cells.push(s === 'n' ? idx(u, q.z0 + v) : s === 's' ? idx(u, q.z1 - v) : s === 'w' ? idx(q.x0 + v, u) : idx(q.x1 - v, u));
        const o = hd + 0.03, at = s === 'n' ? { x: a, z: q.z0 / 2 + o, yaw: 0 } : s === 's' ? { x: a, z: q.z1 / 2 + 0.5 - o, yaw: Math.PI } : s === 'w' ? { x: q.x0 / 2 + o, z: a, yaw: Math.PI / 2 } : { x: q.x1 / 2 + 0.5 - o, z: a, yaw: -Math.PI / 2 };
        for (let u = -hd + 0.1; u <= hd; u += 0.2) for (let v = -hw + 0.1; v <= hw; v += 0.2) { const c = x ? cellAt(at.x + v, at.z + u) : cellAt(at.x + u, at.z + v); if (!cells.includes(c)) cells.push(c); } // every cell it touches
        if (cells.some(c => used.has(c) || keep.has(c))) continue; const fill = cells.filter(c => !bar[spot(c)]); for (const c of fill) bar[spot(c)] = 1; if (!roomy()) { for (const c of fill) bar[spot(c)] = 0; continue; } cells.forEach(c => used.add(c));
        return at;
      }
      return null;
    };
    const C = (q: Room, ...ks: ContainerKind[]) => { for (const c of ks) { const h = CONTAINERS[c].h, p = wallSpot(q, h[0], h[2]); if (p) sim.addContainer(c, p.x, p.z, p.yaw, rareFinds((sim.seed ^ Math.imul(Math.round(p.x * 8), 73856093) ^ Math.imul(Math.round(p.z * 8), 19349663)) >>> 0, c, rollLoot(r, c))); } };
    const F = (q: Room, ...ks: PropKind[]) => { for (const c of ks) { const h = PROPS[c].h, p = wallSpot(q, h[0], h[2] + 0.04); if (p) sim.stream.addProp(c, p.x, p.z, p.yaw); } };
    rooms.forEach((q, i) => {
      const x = (q.x0 + q.x1 + 1) / 4, z = (q.z0 + q.z1 + 1) / 4; b.rooms.push({ x, z, k });
      if (i === 0 && r.next() < 0.45 && !keep.has(cellAt(x, z))) sim.map.lamps.push({ x, y: 1.9, z, kind: 'lantern', yaw: 0 });
      const what: ContainerRoom = top && i === 0 ? 'stash' : K.rooms[i % K.rooms.length];
      switch (what) {
        case 'stash': C(q, 'gunlocker', 'ammobox', b.kind === 'clinic' ? 'medcab' : 'gunlocker', 'medcab', 'duffel'); F(q, 'bed'); break; // somebody held out up here
        case 'bedroom': F(q, 'bed'); C(q, 'dresser'); if (r.next() < 0.6) C(q, 'wardrobe'); break;
        case 'bath': C(q, 'medcab'); F(q, 'shelf'); break;
        case 'study': C(q, 'cabinet'); F(q, 'sofa', 'shelf'); if (r.next() < 0.3) C(q, 'toolbox'); break;
        case 'stock': C(q, 'crate', 'toolbox'); if (r.next() < 0.5) C(q, 'goods'); F(q, 'shelf', 'crate', 'crate'); break;
        case 'office': C(q, 'cabinet', 'locker'); F(q, 'shelf', 'sofa'); break;
        case 'lockers': C(q, 'locker', 'locker', b.kind === 'police' && top ? 'gunlocker' : 'locker'); break;
        case 'ward': F(q, 'bed', 'bed'); C(q, 'medcab'); break;
        case 'pharmacy': C(q, 'medcab', 'medcab', 'goods'); break;
      }
    });
    for (let i = K.zeds[0] + r.int(K.zeds[1] - K.zeds[0] + 1); i > 0; i--) {
      const q = r.pick(rooms), x = (q.x0 + q.x1 + 1) / 4 + r.range(-0.8, 0.8), z = (q.z0 + q.z1 + 1) / 4 + r.range(-0.8, 0.8), c = cellAt(x, z), n = r.next(); if (used.has(c) || shut.has(c) || st.cells.has(c)) continue;
      sim.stream.addPop(x, z, n < 0.08 ? 'runner' : n < (b.kind === 'police' ? 0.3 : 0.1) ? 'armored' : n < 0.36 ? 'crawler' : 'walker');
    }
  }
  /** What is left of a floor, as boxes: the stairs' opening and the holes left out. Metres on the ground. */
  strips(b: Tall, k: number) {
    const X0 = Math.round(b.x0 * 2), X1 = Math.round(b.x1 * 2), Z1 = Math.round(b.z1 * 2), out: { x0: number; z0: number; x1: number; z1: number }[] = []; let open: typeof out = [];
    for (let z = Math.round(b.z0 * 2); z < Z1; z++) {
      const row: typeof out = []; let a = -1e9;
      for (let x = X0; x <= X1; x++) { const c = idx(x + k * LC, z), on = x < X1 && this.ground.has(c) && !this.hole.has(c); if (on && a < -1e8) a = x; else if (!on && a > -1e8) { row.push({ x0: a / 2, x1: x / 2, z0: z / 2, z1: z / 2 + 0.5 }); a = -1e9; } }
      open = row.map(r => { const o = open.find(q => q.x0 === r.x0 && q.x1 === r.x1); if (o) { o.z1 = r.z1; return o; } out.push(r); return r; });
    }
    return out;
  }
  private slab(b: Tall, k: number) {
    const { sim } = this; for (const c of b.cols[k] ?? []) sim.untag(c); b.cols[k] = [];
    for (const { x0, z0, x1, z1 } of this.strips(b, k)) { const c = sim.world.createCollider(RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, 0.1, (z1 - z0) / 2).setTranslation((x0 + x1) / 2 + k * OFF, -0.1, (z0 + z1) / 2).setCollisionGroups(GROUPS.world).setFriction(0.9)); sim.tag(c, { kind: 'static', mat: 'wood' }); b.cols[k].push(c); }
  }
}
