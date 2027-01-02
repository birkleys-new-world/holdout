// World streaming. The whole map exists as data; physics bodies and zombies only exist in chunks near a player.
import RAPIER from '@dimforge/rapier3d-compat';
import { GROUPS, type Mat, type ZType } from './config.ts';
import type { Sim, PropKind, Prop, Tag } from './sim.ts';
import { cellAt, type Block, type Door, type Window } from './structures.ts';
import { spawnZombie } from './zombies.ts';
import { flat, level, OFF, TOP } from './levels.ts';
import { steadyMath as Math } from './rng.ts';

export const CHUNK = 32;
const CK = 1 << 15, CW = 1 << 16;    // chunk keys: (cz + CK) * CW + cx + CK
const ON = 44, GONE = 60;              // metres from a player to the chunk's edge
const WAKE = 46, SLEEP = 72;           // zombies appear and are stored away at these distances

export interface Solid {
  x: number; z: number; yaw: number; mat: Mat; kind: 'static' | 'car' | 'container'; ref?: number; round?: boolean; look?: string;
  boxes: [hx: number, hy: number, hz: number, y: number, oz?: number][]; cols?: RAPIER.Collider[]; cells?: number[];
}
export interface StoredProp { kind: PropKind; x: number; y: number; z: number; q: { x: number; y: number; z: number; w: number }; hp: number }
export interface Pop { x: number; z: number; type: ZType; hp?: number }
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
  constructor(sim: Sim) { this.sim = sim; }
  get(i: number) {
    let c = this.chunks.get(i);
    if (!c) this.chunks.set(i, c = { i, x: (i % CW - CK + 0.5) * CHUNK, z: (Math.floor(i / CW) - CK + 0.5) * CHUNK, active: false, blocks: [], windows: [], doors: [], solids: [], props: [], pop: [] });
    return c;
  }
  at(x: number, z: number) { return this.get(chunkAt(x, z)); }

  addPop(x: number, z: number, type: ZType) { this.at(x, z).pop.push({ x, z, type }); }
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
    if (this.sim.auth && (all || this.sim.tick % 20 === 0)) this.zombies(all);
  }
  /** Distance to the closest player. When all are dead the world around them keeps going. */
  private near(x: number, z: number) { let b = 1e9; for (const p of this.sim.focus()) b = Math.min(b, Math.hypot(flat(p.x) - flat(x), p.z - z)); return b; }
  private zombies(all: boolean) {
    const { sim } = this;
    for (let i = sim.zombies.length - 1; i >= 0; i--) {
      const z = sim.zombies[i];
      if (this.near(z.x, z.z) < SLEEP || z.climb) continue;
      if (z.lair) sim.quests.stored(z); else if (z.horde) { sim.recycle(z.type); } else if (!z.crawl) this.at(z.x, z.z).pop.push({ x: z.x, z: z.z, type: z.type, hp: z.hp });
      sim.removeZombie(z);
    }
    for (const c of [...this.live].sort((a, b) => a.i - b.i)) {
      if (!c.pop.length) continue;
      c.pop = c.pop.filter(p => {
        const d = this.near(p.x, p.z);
        if (d > WAKE || (!all && d < 12 && !level(p.x)) || sim.zombies.length > 150) return true;
        const z = spawnZombie(sim, p.type, p.x, p.z, false); if (p.hp) z.hp = p.hp;
        return false;
      });
    }
  }
}
