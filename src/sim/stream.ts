// World streaming. The whole map exists as data; physics bodies and zombies only exist in chunks near a player.
// The dead out of sight are data too (Chunk.pop): they hear, set out for places and walk there, and become real where they have got to.
import RAPIER from '@dimforge/rapier3d-compat';
import { CYCLE, DEAD, GROUPS, type Mat, type ZType } from './config.ts';
import type { Sim, PropKind, Prop, Tag } from './sim.ts';
import { cellAt, type Block, type Door, type Window } from './structures.ts';
import { paceOf, sendZombie, spawnZombie } from './zombies.ts';
import { flat, level, OFF, TOP } from './levels.ts';
import { Rng, steadyMath as Math } from './rng.ts';
import { hash01, TILE, tileKey, tileOf } from './tiles.ts';
import { reach, soundAt } from './exposure.ts';
import type { Building, Poi, PoiKind } from './worldgen.ts';

export const CHUNK = 32;
const CK = 1 << 15, CW = 1 << 16;    // chunk keys: (cz + CK) * CW + cx + CK
const ON = 44, GONE = 60;              // metres from a player to the chunk's edge
export const WAKE = 46, SLEEP = 72;    // zombies appear and are stored away at these distances
const HOLD = 43;                       // a stored one comes no closer than this: by now its chunk is loaded and it wakes
/** Places with a roof or two and nobody much about. */
const LONE = new Set<PoiKind>(['cabin', 'camp', 'ranger', 'herders', 'fishing', 'pier', 'weather']);

export interface Solid {
  x: number; z: number; yaw: number; mat: Mat; kind: 'static' | 'car' | 'container'; ref?: number; round?: boolean; look?: string;
  boxes: [hx: number, hy: number, hz: number, y: number, oz?: number][]; cols?: RAPIER.Collider[]; cells?: number[];
}
export interface StoredProp { kind: PropKind; x: number; y: number; z: number; q: { x: number; y: number; z: number; w: number }; hp: number }
/** Where a stored one is walking to, and for how many more seconds. out: seconds until it is out of the building it is in. side, veer: which way round things it goes, and how far off its line it is. */
export interface Walk { x: number; z: number; t: number; out?: number; side: number; veer: number }
export interface Pop { x: number; z: number; type: ZType; hp?: number; walk?: Walk }
export interface Chunk { i: number; x: number; z: number; active: boolean; blocks: Block[]; windows: Window[]; doors: Door[]; solids: Solid[]; props: StoredProp[]; pop: Pop[] }

export const chunkAt = (x: number, z: number) => (Math.floor(z / CHUNK) + CK) * CW + Math.floor(x / CHUNK) + CK;

export class Stream {
  sim: Sim;
  private ready = false;
  /** Made on first use, so the map can grow without end. */
  chunks = new Map<number, Chunk>();
  /** While a map tile is generated: solid cells collect here, and nav prices the tile once at the end. */
  log: number[] | null = null;
  private live = new Set<Chunk>();
  /** While land is generated: the dead it puts down, for thin(). */
  born: Pop[] | null = [];
  /** How many each map tile holds when the world has filled up. */
  private full = new Map<number, number>();
  /** Chunks with somebody walking in them. */
  private busy = new Set<Chunk>();
  /** Loud noises since the last pass over the stored dead. */
  private heard: { x: number; z: number; r: number }[] = [];
  constructor(sim: Sim) { this.sim = sim; }
  get(i: number) {
    let c = this.chunks.get(i);
    if (!c) this.chunks.set(i, c = { i, x: (i % CW - CK + 0.5) * CHUNK, z: (Math.floor(i / CW) - CK + 0.5) * CHUNK, active: false, blocks: [], windows: [], doors: [], solids: [], props: [], pop: [] });
    return c;
  }
  at(x: number, z: number) { return this.get(chunkAt(x, z)); }

  addPop(x: number, z: number, type: ZType, hp?: number) { const p: Pop = { x, z, type }; if (hp) p.hp = hp; this.at(x, z).pop.push(p); this.born?.push(p); }
  clearPop(x: number, z: number, r: number) { for (const c of this.chunks.values()) c.pop = c.pop.filter(p => Math.hypot(p.x - x, p.z - z) > r); }
  addProp(kind: PropKind, x: number, z: number, yaw: number) { this.at(x, z).props.push({ kind, x, y: -1, z, q: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, hp: -1 }); }
  addSolid(s: Solid) {
    const c = this.at(s.x, s.z), sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), cells: number[] = [];
    c.solids.push(s); s.cells = cells;
    for (const [hx, , hz, , oz = 0] of s.boxes) {
      const st = this.sim.st.solid, k = cellAt(s.x, s.z); if (hx < 0.3) { if (k >= 0) { st.add(k); cells.push(k); } continue; }
      for (let u = -hz + 0.1; u <= hz - 0.05; u += 0.25) for (let v = -hx + 0.1; v <= hx - 0.05; v += 0.25) { const q = cellAt(s.x + sn * (u + oz) + cs * v, s.z + cs * (u + oz) - sn * v); if (q >= 0) { st.add(q); cells.push(q); } }
    }
    if (this.log) this.log.push(...cells); else if (this.ready) this.sim.nav.touch(cells);
    if (c.active) this.solidOn(s);
  }
  /** A container was broken up: free the ground it stood on, except what a neighbour also covers. */
  removeBox(x: number, z: number, ref: number) { this.take(x, z, s => s.kind === 'container' && s.ref === ref); }
  /** Take one solid thing out of the world. */
  take(x: number, z: number, which: (s: Solid) => boolean) {
    const c = this.at(x, z), i = c.solids.findIndex(which); if (i < 0) return false;
    const [s] = c.solids.splice(i, 1), st = this.sim.st.solid; if (s.cols) for (const k of s.cols) this.sim.untag(k);
    for (const k of s.cells!) st.delete(k);
    for (const o of this.chunks.values()) if (Math.abs(o.x - x) < CHUNK * 1.5 && Math.abs(o.z - z) < CHUNK * 1.5) for (const q of o.solids) if (Math.hypot(q.x - x, q.z - z) < 8) for (const k of q.cells!) st.add(k);
    this.sim.nav.touch(s.cells!); return true;
  }
  /** Sort finished structures into chunks and drop zombies that landed inside walls. */
  index(from = { b: 0, w: 0, d: 0 }, area?: { x0: number; z0: number; x1: number; z1: number }) {
    this.ready = true; const st = this.sim.st;
    for (let i = from.b; i < st.blocks.length; i++) { const b = st.blocks[i]; this.at(b.x, b.z).blocks.push(b); }
    for (let i = from.w; i < st.windows.length; i++) { const w = st.windows[i]; this.at(w.x, w.z).windows.push(w); }
    for (let i = from.d; i < st.doors.length; i++) { const d = st.doors[i]; this.at(d.hx, d.hz).doors.push(d); }
    for (const c of this.chunks.values()) if (!area || (c.x > area.x0 && c.x < area.x1 && c.z > area.z0 && c.z < area.z1)) c.pop = c.pop.filter(p => this.sim.nav.isOpen(p.x, p.z));
  }
  private solidOn(s: Solid) {
    if (s.cols) return;
    const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), rot = { x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) };
    const tag: Tag = s.kind === 'car' ? { kind: 'car', mat: s.mat, car: s.ref! } : { kind: 'static', mat: s.mat };
    s.cols = s.boxes.map(([hx, hy, hz, y, oz = 0]) => {
      const d = s.round ? RAPIER.ColliderDesc.cylinder(hy, hx) : RAPIER.ColliderDesc.cuboid(hx, hy, hz);
      const c = this.sim.world.createCollider(d.setTranslation(s.x + sn * oz, y, s.z + cs * oz).setRotation(rot).setCollisionGroups(GROUPS.world));
      this.sim.tag(c, tag);
      return c;
    });
  }
  private set(c: Chunk, on: boolean) {
    const { sim } = this;
    c.active = on; if (on) this.live.add(c); else this.live.delete(c);
    for (const b of c.blocks) sim.st.setBlockActive(b, on);
    for (const w of c.windows) sim.st.setWindowActive(w, on);
    for (const d of c.doors) sim.st.setDoorActive(d, on);
    for (const s of c.solids) { if (on) this.solidOn(s); else if (s.cols) { for (const k of s.cols) sim.untag(k); s.cols = undefined; } }
    if (!sim.auth) return; // props and zombies come from the server
    if (on) { for (const p of c.props) sim.spawnProp(p); c.props = []; }
    else for (const p of [...sim.props]) { const t = p.body.translation(); if (chunkAt(t.x, t.z) === c.i) this.storeProp(p, c); }
  }
  private storeProp(p: Prop, c: Chunk) {
    const t = p.body.translation(), r = p.body.rotation();
    c.props.push({ kind: p.kind, x: t.x, y: t.y, z: t.z, q: { x: r.x, y: r.y, z: r.z, w: r.w }, hp: p.hp });
    this.sim.removeProp(p);
  }
  private edge(c: Chunk) {
    let best = 1e9; const x = flat(c.x);
    for (const p of this.sim.focus()) best = Math.min(best, Math.hypot(Math.max(0, Math.abs(flat(p.x) - x) - CHUNK / 2), Math.max(0, Math.abs(p.z - c.z) - CHUNK / 2)));
    return best;
  }
  /** all: load everything in range now (start, teleport). Otherwise at most one chunk per tick, to avoid hitches. */
  update(all = false) {
    let next: Chunk | null = null, nd = ON;
    const near = new Map<number, Chunk>();
    for (const c of this.live) near.set(c.i, c);
    for (const p of this.sim.focus()) for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const x = flat(p.x) + a * CHUNK, z = p.z + b * CHUNK, k = chunkAt(x, z); if (!near.has(k)) near.set(k, this.get(k)); for (let n = 1; n <= TOP; n++) { const c = this.chunks.get(chunkAt(x + n * OFF, z)); if (c) near.set(c.i, c); } }
    for (const c of [...near.values()].sort((a, b) => a.i - b.i)) { // key order, as the old fixed array had
      const d = this.edge(c);
      if (c.active) { if (d > GONE) { this.set(c, false); if (!all) return; } }
      else if (d < ON) { if (all) this.set(c, true); else if (d < nd) { nd = d; next = c; } }
    }
    if (next) this.set(next, true);
    if (this.sim.auth && this.sim.tick % 60 === 30) this.roam();
    if (this.sim.auth && (all || this.sim.tick % 20 === 0)) this.zombies(all);
  }
  /** Distance to the closest player. When all are dead the world around them keeps going. */
  private near(x: number, z: number) { let b = 1e9; for (const p of this.sim.focus()) b = Math.min(b, Math.hypot(flat(p.x) - flat(x), p.z - z)); return b; }
  private zombies(all: boolean) {
    const { sim } = this;
    for (let i = sim.zombies.length - 1; i >= 0; i--) {
      const z = sim.zombies[i];
      if (this.near(z.x, z.z) < SLEEP || z.climb) continue;
      if (z.lair) sim.quests.stored(z); // the Butcher keeps its own place and wounds
      else if (!z.crawl || z.type === 'crawler') { // one that lost its legs doesn't last
        const p: Pop = { x: z.x, z: z.z, type: z.type, hp: z.hp }, c = this.at(z.x, z.z); c.pop.push(p);
        if (z.aware) this.send(p, c, z.sx, z.sz); else if (z.ht > 0) this.send(p, c, z.hx, z.hz); // on to where it last saw or heard you
      }
      sim.removeZombie(z);
    }
    for (const c of [...this.live].sort((a, b) => a.i - b.i)) {
      if (!c.pop.length) continue;
      c.pop = c.pop.filter(p => {
        const d = this.near(p.x, p.z);
        if (d > WAKE || (!all && d < 12 && !level(p.x)) || sim.zombies.length > 150) return true;
        const z = spawnZombie(sim, p.type, p.x, p.z, false); if (p.hp) z.hp = p.hp;
        if (p.walk) { z.yaw = z.pyaw = Math.atan2(p.walk.x - p.x, p.walk.z - p.z); sendZombie(z, p.walk.x, p.walk.z, Math.max(p.walk.t, 20 + Math.hypot(p.walk.x - p.x, p.walk.z - p.z) / (paceOf(sim, p.type) * 0.4))); }
        return false;
      });
    }
  }

  // --- how many, and where ---
  /** How crowded it is this far from where the world starts (DEAD in config.ts). */
  density(x: number, z: number) {
    const s = this.sim.map.start, d = Math.hypot(flat(x) - s.x, z - s.z), D = DEAD;
    return d < D.mid ? D.near + (1 - D.near) * Math.max(0, (d - D.from) / (D.mid - D.from)) : 1 + (D.far - 1) * Math.min(1, (d - D.mid) / (D.out - D.mid));
  }
  /** Fresh land: take away or add to what the generator put down. By its own dice, so the land itself stays as it was. */
  thin(i: number, j: number, pois: Poi[], buildings: Building[]) {
    const { sim } = this, born = this.born ?? [], gone = new Set<Pop>(), more: Pop[] = [], chunks = new Set<Chunk>(), big = buildings.filter(b => b.plan), now = DEAD.fill(sim.day); let full = 0; this.born = null;
    for (const p of born) {
      const c = this.at(p.x, p.z); if (!c.pop.includes(p)) continue; chunks.add(c);
      const x = flat(p.x), a = Math.round(x * 8), b = Math.round(p.z * 8), roll = (k: number) => hash01(sim.seed, a, b, 60 + k + level(p.x) * 10), D = this.density(x, p.z);
      // The big buildings were full from the first day.
      const packed = big.some(q => x > q.x0 && x < q.x1 && p.z > q.z0 && p.z < q.z1), at = pois.find(q => Math.hypot(q.x - x, q.z - p.z) < q.r + 8);
      const share = packed ? Math.max(1, D) : D * (!at ? DEAD.wild : LONE.has(at.kind) ? DEAD.lone : DEAD.built), u = roll(0);
      if (u < share) full++; if (u >= share * (packed ? 1 : now)) gone.add(p);
      if (p.type === 'brute' || roll(1) >= share - 1) continue;
      const y = p.x + (roll(2) - 0.5) * 5, w = p.z + (roll(3) - 0.5) * 5; full++;
      if (sim.nav.isOpen(y, w) && sim.indoors(y, w) === sim.indoors(p.x, p.z) && (packed || roll(4) < now)) more.push({ x: y, z: w, type: p.type === 'armored' ? 'armored' : 'walker' });
    }
    if (gone.size) for (const c of chunks) c.pop = c.pop.filter(p => !gone.has(p));
    for (const p of more) this.at(p.x, p.z).pop.push(p);
    this.full.set(tileKey(i, j), full);
  }
  /** Morning: a few more of them have drifted in, never anywhere near a player or a base, and no more than the land holds. */
  arrive() {
    const { sim } = this, n = sim.day, r = new Rng((sim.seed ^ Math.imul(n, 0x6d2b79f5)) >>> 0), ps = sim.focus(), have = new Map<number, number>(); if (!this.full.size) return;
    const add = (x: number, z: number) => { const k = tileKey(tileOf(flat(x)), tileOf(z)); have.set(k, (have.get(k) ?? 0) + 1); };
    for (const c of this.chunks.values()) for (const p of c.pop) add(p.x, p.z); for (const z of sim.zombies) add(z.x, z.z);
    const base = [...sim.builds.list.values(), ...sim.containers.filter(c => c.kind === 'bench' && !c.gone && !sim.worldBox(c.id))], rooms: { i: number; j: number; n: number }[] = [];
    for (const t of sim.tiles) { const k = tileKey(t.i, t.j), room = Math.round((this.full.get(k) ?? 0) * DEAD.fill(n)) - (have.get(k) ?? 0); if (room > 0 && ps.some(p => Math.max(Math.abs(flat(p.x) - t.i * TILE), Math.abs(p.z - t.j * TILE)) < TILE * 1.5)) rooms.push({ i: t.i, j: t.j, n: room }); }
    const clear = (x: number, z: number) => this.near(x, z) > DEAD.away && !base.some(b => Math.hypot(flat(b.x) - x, b.z - z) < DEAD.away);
    for (let k = DEAD.arrive(n), tries = 0; k > 0 && rooms.length && tries < 1500; tries++) {
      const t = r.pick(rooms), pois = sim.map.pois.filter(q => tileOf(q.x) === t.i && tileOf(q.z) === t.j && !LONE.has(q.kind)), q = pois.length && r.next() < 0.7 ? r.pick(pois) : null;
      const x = q ? q.x + r.range(-1, 1) * (q.r + 8) : (t.i + r.range(-0.48, 0.48)) * TILE, z = q ? q.z + r.range(-1, 1) * (q.r + 8) : (t.j + r.range(-0.48, 0.48)) * TILE;
      if (r.next() * DEAD.far > this.density(x, z) || !sim.nav.isOpen(x, z) || sim.indoors(x, z) || !clear(x, z)) continue;
      this.addPop(x, z, this.kind(r, n)); k--; if (!--t.n) rooms.splice(rooms.indexOf(t), 1);
    }
  }
  private kind(r: Rng, n: number): ZType {
    let u = r.next(); for (const [t, k] of [['runner', CYCLE.runners(n)], ['brute', CYCLE.brutes(n)], ['crawler', CYCLE.crawlers(n)], ['screamer', CYCLE.screamers(n)], ['armored', CYCLE.armored(n)]] as [ZType, number][]) if ((u -= k) < 0) return t;
    return 'walker';
  }

  // --- getting about ---
  /** Every stored one within r, upstairs too, nearest chunk or not. */
  private *within(x: number, z: number, r: number): Generator<[Pop, Chunk, number]> {
    x = flat(x); const n = Math.ceil(r / CHUNK);
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) for (let k = 0; k <= TOP; k++) {
      const c = this.chunks.get(chunkAt(x + a * CHUNK + k * OFF, z + b * CHUNK)); if (!c) continue;
      for (const p of c.pop) { const d = Math.hypot(flat(p.x) - x, p.z - z); if (d <= r) yield [p, c, d]; }
    }
  }
  /** Set a stored one walking. */
  private send(p: Pop, c: Chunk, x: number, z: number) {
    x = flat(x); const d = Math.hypot(x - flat(p.x), z - p.z);
    p.walk = { x, z, t: 40 + 2 * d / (paceOf(this.sim, p.type) * DEAD.pace), out: p.walk?.out, side: p.walk?.side ?? (hash01(this.sim.seed, Math.round(p.x * 8), Math.round(p.z * 8), 70) < 0.5 ? -1 : 1), veer: p.walk && Math.hypot(p.walk.x - x, p.walk.z - z) < 15 ? p.walk.veer : 0 };
    this.busy.add(c);
  }
  /** Something loud. The stored ones are all far off, so only a real noise gets to them; they hear it at the next pass. */
  hear(x: number, z: number, r: number) {
    if (r * 1.25 < HOLD) return; x = flat(x);
    const o = this.heard.find(q => Math.hypot(q.x - x, q.z - z) < 12); if (o) { o.r = Math.max(o.r, r); o.x = x; o.z = z; } else if (this.heard.length < 12) this.heard.push({ x, z, r });
  }
  /** Call the nearest `want` idle dead within r, awake or not, to a spot. Those closer than `min` are there already. Returns how many set out, which may be none. */
  draw(x: number, z: number, want: number, r: number, min = 12, stored = false) {
    if (!(want > 0)) return 0; const { sim } = this, l: { d: number; go: () => void }[] = [];
    if (!stored) for (const o of sim.zombies) { const d = Math.hypot(flat(o.x) - flat(x), o.z - z); if (d > min && d <= r && !o.aware && o.ht <= 0 && o.type !== 'butcher') l.push({ d, go: () => sendZombie(o, x, z, 15 + d / (paceOf(sim, o.type) * 0.4)) }); }
    for (const [p, c, d] of this.within(x, z, r)) if (d > min && !p.walk && p.type !== 'butcher') l.push({ d, go: () => this.send(p, c, x, z) });
    l.sort((a, b) => a.d - b.d); const n = Math.min(want, l.length); for (let i = 0; i < n; i++) l[i].go(); return n;
  }
  /** Stored ones standing within r. */
  waiting(x: number, z: number, r: number) { for (const [p] of this.within(x, z, r)) if (!p.walk) return true; return false; }
  /** How many are on their way to this spot. */
  coming(x: number, z: number) {
    const to = (u: number, v: number) => Math.hypot(flat(u) - flat(x), v - z) < 12; let n = 0;
    for (const o of this.sim.zombies) if (o.trek && o.ht > 0 && to(o.hx, o.hz)) n++;
    for (const c of this.busy) for (const p of c.pop) if (p.walk && to(p.walk.x, p.walk.z)) n++; return n;
  }
  count(x: number, z: number, r: number) { let still = 0, walking = 0; for (const [p] of this.within(x, z, r)) if (p.walk) walking++; else still++; return { still, walking }; }
  /** All of them, awake and stored. */
  total() { let n = this.sim.zombies.length; for (const c of this.chunks.values()) n += c.pop.length; return n; }

  /** Once a second: what was heard, then everyone who is going somewhere. */
  private roam() {
    const { sim } = this;
    for (const q of this.heard) { const air = soundAt(sim, q.x, q.z); for (const [p, c, d] of this.within(q.x, q.z, q.r * 1.25)) if (d < reach(air, q.r, flat(p.x) - q.x, p.z - q.z)) this.send(p, c, q.x, q.z); }
    this.heard.length = 0;
    const l: [Pop, Chunk][] = []; for (const c of this.busy) { const n = l.length; for (const p of c.pop) if (p.walk) l.push([p, c]); if (l.length === n) this.busy.delete(c); }
    for (const [p, c] of l) {
      for (let k = Math.round(this.sim.rate); k > 0 && p.walk; k--) this.step(p, c); // hours pass for them too while people sleep
      const to = this.at(p.x, p.z); if (to === c) continue;
      c.pop.splice(c.pop.indexOf(p), 1); to.pop.push(p); if (p.walk) this.busy.add(to);
    }
  }
  private step(p: Pop, c: Chunk) {
    const { sim } = this, w = p.walk!, d = this.near(p.x, p.z), stop = () => { p.walk = undefined; };
    if (d < HOLD || (d <= WAKE && c.active)) return; // about to be real
    if ((w.t -= 1) <= 0) return stop();
    if (level(p.x) || sim.indoors(p.x, p.z)) { // it has to find the way out first
      w.out = (w.out ?? DEAD.wait * (1 + level(p.x))) - 1; if (w.out > 0) return;
      const s = this.outside(flat(p.x), p.z); if (s) { p.x = s.x; p.z = s.z; w.out = undefined; } else w.out = DEAD.wait; return;
    }
    const dx = w.x - p.x, dz = w.z - p.z, l = Math.hypot(dx, dz); if (l < 4) return stop();
    const far = Math.min(l, paceOf(sim, p.type) * DEAD.pace), yaw = Math.atan2(dx, dz);
    for (let side = 0; side < 2; side++) {
      for (let o = Math.max(0, w.veer - 1); o < 3.1; o += 0.5) { // along whatever is in the way, until the line is free again
        const x = p.x + Math.sin(yaw + o * w.side) * far, z = p.z + Math.cos(yaw + o * w.side) * far;
        if (!sim.nav.isOpen(x, z) || sim.indoors(x, z) || !sim.nav.clearLine(p.x, p.z, x, z)) continue;
        p.x = x; p.z = z; w.veer = o; return;
      }
      w.side = -w.side; w.veer = 0;
    }
  }
  /** The nearest open ground outside, out of everyone's sight. */
  private outside(x: number, z: number) {
    for (let r = 1; r < 45; r++) for (let a = 0, n = Math.ceil(r * 4); a < n; a++) { const u = x + Math.sin(a / n * 6.283) * r, v = z + Math.cos(a / n * 6.283) * r; if (this.sim.nav.isOpen(u, v) && !this.sim.indoors(u, v) && this.near(u, v) > WAKE) return { x: u, z: v }; }
    return null;
  }
}
