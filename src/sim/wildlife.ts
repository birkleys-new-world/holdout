// Crows and deer, for atmosphere and stealth: nothing here can be hunted. Crows sit on the ground, on roofs
// and on the dead, and burst up with a racket that zombies come to; deer freeze, watch, and crash away.
// They live only near players, are placed from their own random stream (never worldgen's), and only the
// server (or a solo game) runs them; co-op clients are sent what is near them.
import { flat, level } from './levels.ts';
import { tileKey, tileOf, tileSeed } from './tiles.ts';
import { Rng } from './rng.ts';
import { wadeSpeed } from './water.ts';
import type { Sim } from './sim.ts';

export const WILD = {
  cell: 48, spawn: 80, keep: 130, // metres: one roll per cell this close to a player; animals further than keep are forgotten
  unseen: 28,                     // never appear closer than this
  birds: 0.3, roof: 0.35, deer: 0.08, tundraDeer: 0.16, maxBirds: 10, maxDeer: 4,
  alarm: 24,                      // how far a flushed flock's racket carries
  crash: 14,                      // and a deer going through the brush
  flight: 4,                      // seconds in the air
  stare: 3,                       // seconds a deer watches before it has had enough
  shot: 30,                       // a noise at least this loud is a gunshot or worse
  run: 8, walk: 0.9,
};
export type AnimalKind = 'birds' | 'deer';
/** 0 quiet (sitting or grazing), 1 gone (flying or running), 2 frozen and watching (deer). */
export type AnimalState = 0 | 1 | 2;
/** t: seconds in this state. y: the height of the roof they sit on; yaw then runs along its ridge. */
export interface Animal { id: number; kind: AnimalKind; x: number; y: number; z: number; yaw: number; state: AnimalState; t: number; n: number; wait: number }
export type WireAnimal = [id: number, kind: 0 | 1, x: number, y: number, z: number, yaw: number, state: AnimalState, t: number, n: number];

export class Wildlife {
  list: Animal[] = [];
  private sim: Sim; private rng: Rng; private next = 1;
  /** Cells that have had their roll, until everyone has gone far off. */
  private rolled = new Map<number, [number, number]>();
  /** Bodies that have had their crows. */
  private fed = new Set<number>();
  constructor(sim: Sim, seed: number) { this.sim = sim; this.rng = new Rng((seed ^ 0x517d11fe) >>> 0); }

  add(kind: AnimalKind, x: number, z: number, y = 0, yaw = this.rng.range(-3.14, 3.14)) {
    const a: Animal = { id: this.next++, kind, x, y, z, yaw, state: 0, t: 0, n: kind === 'birds' ? 3 + this.rng.int(4) : 1, wait: 0 };
    this.list.push(a); return a;
  }
  private populate() {
    const { sim } = this, C = WILD.cell, at = sim.focus().map(p => ({ x: flat(p.x), z: p.z }));
    if (!at.length) return;
    const near = (x: number, z: number) => Math.min(...at.map(p => Math.hypot(p.x - x, p.z - z)));
    for (const [k, [x, z]] of this.rolled) if (near(x, z) > WILD.keep + C) this.rolled.delete(k);
    this.list = this.list.filter(a => near(a.x, a.z) < WILD.keep);
    const count = { birds: 0, deer: 0 }; for (const a of this.list) count[a.kind]++;
    // Crows find the dead first.
    for (const c of sim.containers) {
      if (c.kind !== 'body' || c.gone || this.fed.has(c.id) || count.birds >= WILD.maxBirds || level(c.x)) continue;
      const d = near(c.x, c.z); if (d > WILD.spawn || d < WILD.unseen) continue;
      this.fed.add(c.id); this.add('birds', c.x, c.z); count.birds++;
    }
    for (const p of at) {
      const R = Math.ceil(WILD.spawn / C), ci = Math.floor(p.x / C), cj = Math.floor(p.z / C);
      for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
        const x = (i + 0.5) * C, z = (j + 0.5) * C, k = tileKey(i, j);
        if (this.rolled.has(k) || Math.hypot(x - p.x, z - p.z) > WILD.spawn || !sim.pages.has(tileOf(x), tileOf(z))) continue;
        this.rolled.set(k, [x, z]);
        const r = new Rng(tileSeed((sim.seed ^ 0x2b1ad) >>> 0, i, j)), tundra = tileOf(z) < 0;
        if (r.next() < WILD.roof && count.birds < WILD.maxBirds && this.roost(r, x, z, near)) count.birds++;
        for (const kind of ['birds', 'deer'] as const) {
          if (r.next() >= (kind === 'birds' ? WILD.birds : tundra ? WILD.tundraDeer : WILD.deer)) continue;
          if (count[kind] >= (kind === 'birds' ? WILD.maxBirds : WILD.maxDeer)) continue;
          for (let n = 0; n < 6; n++) {
            const u = x + r.range(-C / 2, C / 2), v = z + r.range(-C / 2, C / 2);
            if (near(u, v) < WILD.unseen || !sim.nav.isOpen(u, v) || sim.indoors(u, v)) continue;
            this.add(kind, u, v); count[kind]++; break;
          }
        }
      }
    }
  }
  /** A flock along the ridge of a roof in this cell, if there is one. */
  private roost(r: Rng, x: number, z: number, near: (x: number, z: number) => number) {
    const h = WILD.cell / 2;
    const roofs = this.sim.st.structures.map(s => s.roof).filter(q => q && !q.slab && !q.gone && !level(q.x0) && Math.abs((q.x0 + q.x1) / 2 - x) < h && Math.abs((q.z0 + q.z1) / 2 - z) < h);
    if (!roofs.length) return false;
    const q = roofs[r.int(roofs.length)]!, u = (q.x0 + q.x1) / 2, v = (q.z0 + q.z1) / 2;
    if (near(u, v) < WILD.unseen) return false;
    const w = q.x1 - q.x0, d = q.z1 - q.z0, y = q.kind === 'flat' ? 2.74 : 2.46 + (Math.min(w, d) + 0.7) * 0.27; // as roofGeo draws it
    this.add('birds', u, v, y, w >= d ? Math.PI / 2 : 0);
    return true;
  }
  /** Crows take off, and their racket carries: zombies nearby come to see what it was. */
  flush(a: Animal, from?: { x: number; z: number }) {
    if (a.state === 1) return;
    a.state = 1; a.t = 0;
    a.yaw = from ? Math.atan2(a.x - flat(from.x), a.z - from.z) : this.rng.range(-3.14, 3.14);
    this.sim.emit({ t: 'flush', x: a.x, z: a.z, n: a.n });
    this.sim.noise(a.x, a.z, WILD.alarm);
  }
  /** A deer goes, through whatever is in the way. */
  private bolt(a: Animal, x: number, z: number) {
    if (a.state === 1) return;
    a.state = 1; a.t = 0; a.yaw = Math.atan2(a.x - flat(x), a.z - z) + this.rng.range(-0.4, 0.4);
    this.sim.emit({ t: 'crashing', x: a.x, z: a.z });
    this.sim.noise(a.x, a.z, WILD.crash);
  }
  private startle(a: Animal, from: { x: number; z: number }) { if (a.kind === 'birds') this.flush(a, from); else this.bolt(a, from.x, from.z); }
  /** Every noise passes through here (see Sim.noise): gunshots and blasts clear the area. */
  heard(x: number, z: number, radius: number) {
    if (radius < WILD.shot) return;
    for (const a of this.list) if (Math.hypot(a.x - flat(x), a.z - z) < radius * 0.7) this.startle(a, { x, z });
  }
  /** The nearest thing that bothers it: how far, in multiples of the distance at which it leaves. */
  private threat(a: Animal) {
    const { sim } = this, deer = a.kind === 'deer';
    let worst = Infinity, from: { x: number; z: number } | null = null;
    const see = (q: { x: number; z: number }, leaves: number) => { const k = Math.hypot(q.x - a.x, q.z - a.z) / leaves; if (k < worst) { worst = k; from = q; } };
    for (const p of sim.players.values()) {
      if (!p.alive || p.away || level(p.x)) continue;
      const quiet = p.prone > 0.5 ? 0.25 : p.crouch > 0.5 || (p.last.slow && p.speed > 0.1) ? 0.45 : p.speed > 3.5 ? 1.5 : 1;
      see(p, (deer ? 13 : 9) * quiet);
    }
    for (const z of sim.zombies) if (Math.abs(z.x - a.x) < 20 && Math.abs(z.z - a.z) < 20) see(z, deer ? 9 : 5);
    return { k: worst, from: from as { x: number; z: number } | null };
  }
  update(dt: number) {
    const { sim } = this;
    if (sim.endless && sim.tick % 60 === 17) this.populate();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i]; a.t += dt;
      if (a.kind === 'birds' && a.state === 1) { if (a.t > WILD.flight) this.list.splice(i, 1); continue; }
      if (a.state !== 1 && (sim.tick + a.id) % 6 === 0) {
        const { k, from } = this.threat(a), deer = a.kind === 'deer';
        if (from && (k < 1 || (a.state === 2 && a.t > WILD.stare && k < 1.6))) this.startle(a, from);
        else if (deer && from && k < 2) { if (a.state !== 2) { a.state = 2; a.t = 0; } a.yaw = Math.atan2(flat((from as { x: number }).x) - a.x, (from as { z: number }).z - a.z); }
        else if (a.state === 2) { a.state = 0; a.t = 0; }
      }
      if (a.kind === 'birds' || a.state === 2) continue;
      if (a.state === 1 && a.t > 4) { a.state = 0; a.t = 0; a.wait = 0; }
      // Grazing: a few slow steps now and then.
      if (a.state === 0 && (a.wait -= dt) <= -2) { a.wait = this.rng.range(2, 7); a.yaw += this.rng.range(-1.5, 1.5); }
      const speed = (a.state === 1 ? WILD.run : a.wait <= 0 ? WILD.walk : 0) * wadeSpeed(sim, a.x, a.z);
      if (!speed) continue;
      for (const turn of [0, 0.6, -0.6, 1.4, -1.4, 2.6]) {
        const u = a.x + Math.sin(a.yaw + turn) * speed * dt, v = a.z + Math.cos(a.yaw + turn) * speed * dt;
        if (!sim.nav.isOpen(u + Math.sin(a.yaw + turn) * 0.6, v + Math.cos(a.yaw + turn) * 0.6) || sim.indoors(u, v)) continue;
        a.x = u; a.z = v; a.yaw += turn; break;
      }
    }
  }
  wire(x: number, z: number, r: number): WireAnimal[] {
    return this.list.filter(a => Math.abs(a.x - flat(x)) < r && Math.abs(a.z - z) < r)
      .map(a => [a.id, a.kind === 'birds' ? 0 : 1, Math.round(a.x * 20) / 20, Math.round(a.y * 20) / 20, Math.round(a.z * 20) / 20, Math.round(a.yaw * 50) / 50, a.state, Math.floor(a.t), a.n]);
  }
  sync(l: WireAnimal[]) {
    this.list = l.map(([id, k, x, y, z, yaw, state, t, n]) => ({ id, kind: k ? 'deer' : 'birds', x, y, z, yaw, state, t, n, wait: 0 }));
  }
}
