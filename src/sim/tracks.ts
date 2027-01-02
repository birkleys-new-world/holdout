// Footprints in the snow, drag marks and drips of blood, and the trail a zombie can follow by them.
// Every copy of the game lays its own marks from where it sees people and the dead walk, by the same rules, so none are sent
// (only the ones already there, to a late joiner). Following a trail is gameplay, decided where sim.auth. Nothing here touches sim.rng.
import { dragged } from './carry.ts';
import { ZOMBIES } from './config.ts';
import { flat, level } from './levels.ts';
import type { Player } from './player.ts';
import { ALL_PARTS } from './rig.ts';
import type { Sim } from './sim.ts';
import { cellAt } from './structures.ts';
import type { Air } from './weather.ts';
import { GROUND } from './worldgen.ts';
import type { Zombie } from './zombies.ts';

export const PRINT = 0, DRAG = 1, BLOOD = 2;
/** strength: 0 to 1, how much of it is left. side: which foot. at: when its fading was last worked out. */
export interface Mark { x: number; z: number; yaw: number; born: number; str: number; kind: number; zombie: boolean; side: number; at: number; live: boolean; cell: number }

/** Most marks kept: players' prints and drag marks, zombies', and blood. Each its own ring, so a crowd can't wipe out your trail. */
export const CAP = { player: 1500, zombie: 900, blood: 500 };
/** The most a late joiner is sent, newest first. */
export const WIRE = { player: 700, zombie: 200, blood: 400 };
/** Snow this deep takes a print; roads and lots need much more. Deeper snow, stronger print. */
export const SNOW = { min: 0.2, road: 0.6 };
/** Metres between marks. run: faster than this (m/s) takes long strides. near: zombie prints are only laid this close to a player. */
export const STRIDE = { walk: 0.75, sprint: 1.25, zombie: 0.65, drag: 0.45, run: 4, near: 28, apart: 0.14 };
/** A drip every so many seconds standing, or metres walked; more often the worse the bleeding. zombie: metres between a wounded one's, and the odds of each. */
export const DRIP = { secs: 1.8, metres: 1.3, zombie: 2, odds: 0.5 };
/** Fading, per second of strength. life: seconds a mark lasts in still dry weather. bury: in falling snow; drift: in wind above calm; wash: blood in rain; melt: prints where the snow is gone. under: how much of burial reaches blood. */
export const FADE = { life: [300, 360, 420], bury: 0.024, drift: 0.016, calm: 0.25, wash: 0.03, melt: 0.05, under: 0.3 };
/** fresh: how old a mark can be and still be followed (seconds); faint: how little can be left. pick, step: how near a zombie must be to notice a trail, and how far on it can make out the next mark. */
export const TRAIL = { fresh: [45, 55, 90], faint: 0.3, pick: [2.2, 2.6, 4], step: [3.5, 3.5, 4.5],
  /** notice: odds it picks up the stretch it crosses. lose: odds, at each new mark, of losing it. rest: seconds after losing one before it takes up another. hold: seconds it tries to reach a mark. */
  notice: 0.7, lose: [0.04, 0.03, 0.01], rest: 20, hold: 8 };

/** 0 to 1 from two numbers: chance without any dice. */
export function hash(a: number, b: number) {
  let h = Math.imul(a ^ 0x2c1b3c6d, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** What is left of a mark after dt more seconds under this sky. depth: the snow lying there. */
export function wear(kind: number, str: number, dt: number, air: Pick<Air, 'rain' | 'snow' | 'wind'>, depth: number) {
  const bury = FADE.bury * air.snow + FADE.drift * Math.max(0, air.wind - FADE.calm);
  const lost = kind === BLOOD ? bury * FADE.under + FADE.wash * air.rain : bury * (kind === DRAG ? 0.7 : 1) + (depth < SNOW.min / 2 ? FADE.melt : 0);
  return Math.max(0, str - dt * (1 / FADE.life[kind] + lost));
}
/** Fresh enough, and enough of it left, to be followed. */
export const fresh = (m: Mark, now: number) => m.live && now - m.born <= TRAIL.fresh[m.kind] && m.str >= TRAIL.faint;

const BIN = 4, binOf = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;
/** A ring of marks with a grid over it: the oldest makes room for the newest, and finding those nearby costs the same however many there are. */
export class Ring {
  slots: (Mark | undefined)[] = []; head = 0; cap: number; private bins = new Map<number, Mark[]>(); private turn = 0;
  constructor(cap: number) { this.cap = cap; }
  add(m: Mark) {
    const old = this.slots[this.head]; if (old) this.drop(old);
    m.live = true; m.cell = binOf(Math.floor(m.x / BIN), Math.floor(m.z / BIN));
    const b = this.bins.get(m.cell); if (b) b.push(m); else this.bins.set(m.cell, [m]);
    this.slots[this.head] = m; this.head = (this.head + 1) % this.cap; return m;
  }
  drop(m: Mark) {
    if (!m.live) return; m.live = false; const b = this.bins.get(m.cell)!; b.splice(b.indexOf(m), 1); if (!b.length) this.bins.delete(m.cell);
  }
  clear() { this.slots.length = 0; this.head = this.turn = 0; this.bins.clear(); }
  /** Every mark still there, oldest first. */
  *all() { for (let i = 0; i < this.slots.length; i++) { const m = this.slots[(this.head + i) % this.slots.length]; if (m?.live) yield m; } }
  near(x: number, z: number, r: number, each: (m: Mark, d: number) => void) {
    for (let i = Math.floor((x - r) / BIN); i <= Math.floor((x + r) / BIN); i++) for (let j = Math.floor((z - r) / BIN); j <= Math.floor((z + r) / BIN); j++) {
      const b = this.bins.get(binOf(i, j)); if (b) for (const m of b) { const d = Math.hypot(m.x - x, m.z - z); if (d <= r) each(m, d); }
    }
  }
  /** The next few in turn, so that fading costs the same however many marks there are. */
  some(n: number, each: (m: Mark) => void) { const l = this.slots.length; for (let k = Math.min(n, l); k > 0; k--) { const m = this.slots[this.turn = (this.turn + 1) % l]; if (m?.live) each(m); } }
}

/** Where someone was last tick, how far since their last mark, which foot is next, and how near the next drip is. */
interface Gait { x: number; z: number; went: number; drip: number; side: number; n: number }

export class Tracks {
  player = new Ring(CAP.player); zombie = new Ring(CAP.zombie); blood = new Ring(CAP.blood);
  private gaits = new WeakMap<object, Gait>();

  lay(kind: number, x: number, z: number, yaw: number, now: number, str: number, zombie = false, side = 1) {
    return (kind === BLOOD ? this.blood : zombie ? this.zombie : this.player).add({ x, z, yaw, born: now, str, kind, zombie, side, at: now, live: true, cell: 0 });
  }
  /** The newest fresh mark a player left within reach of (x, z) and newer than `after`: how a trail leads on. reach: metres for prints, drag marks and blood. ok: can it be got at. */
  next(x: number, z: number, after: number, now: number, reach: number[], ok?: (m: Mark) => boolean) {
    let best: Mark | null = null;
    const look = (m: Mark, d: number) => { if (!m.zombie && d <= reach[m.kind] && m.born > after && (!best || m.born > best.born) && fresh(m, now) && (!ok || ok(m))) best = m; };
    this.player.near(x, z, Math.max(reach[PRINT], reach[DRAG]), look); this.blood.near(x, z, reach[BLOOD], look);
    return best as Mark | null;
  }

  private gait(o: object, x: number, z: number) { let g = this.gaits.get(o); if (!g) this.gaits.set(o, g = { x, z, went: 0, drip: 1, side: 1, n: 0 }); return g; }
  /** How far they moved since last tick: nothing across a teleport or a change of storey. */
  private moved(g: Gait, x: number, z: number) { const d = Math.hypot(x - g.x, z - g.z), yaw = Math.atan2(x - g.x, z - g.z); g.x = x; g.z = z; return d > 1.5 ? { d: 0, yaw } : { d, yaw }; }

  update(sim: Sim, dt: number) {
    const now = sim.time;
    for (const p of sim.players.values()) this.walker(sim, p, dt);
    for (const z of sim.zombies) this.shambler(sim, z);
    for (const ring of [this.player, this.zombie, this.blood]) ring.some(24, m => {
      const x = flat(m.x), air = sim.air(x, m.z), depth = m.kind === BLOOD ? 0 : sim.soil(x, m.z).depth;
      m.str = wear(m.kind, m.str, now - m.at, air, depth); m.at = now; if (!m.str) ring.drop(m);
    });
  }
  /** How deep the snow is where a print would go: 0 where none would show. */
  private snowAt(sim: Sim, x: number, z: number) {
    if (level(x) || sim.indoors(x, z)) return 0;
    const g = sim.groundAt(cellAt(x, z)); if (g === GROUND.water) return 0;
    const depth = sim.soil(x, z).depth; return depth >= (g === GROUND.road || g === GROUND.lot ? SNOW.road : SNOW.min) ? depth : 0;
  }
  private print(sim: Sim, g: Gait, kind: number, x: number, z: number, yaw: number, zombie: boolean) {
    const depth = this.snowAt(sim, x, z); g.side = -g.side; if (!depth) return;
    const off = kind === DRAG ? 0 : STRIDE.apart * g.side;
    this.lay(kind, x + Math.cos(yaw) * off, z - Math.sin(yaw) * off, yaw, sim.time, Math.min(1, 0.45 + 0.6 * depth), zombie, g.side);
  }
  private splash(sim: Sim, g: Gait, x: number, z: number, yaw: number, zombie: boolean) {
    const n = ++g.n, a = hash(n, Math.round(x * 8)) - 0.5, b = hash(n + 7, Math.round(z * 8)) - 0.5;
    if (sim.groundAt(cellAt(x, z)) !== GROUND.water) this.lay(BLOOD, x + a * 0.35, z + b * 0.35, yaw + a * 6, sim.time, 1, zombie);
  }
  private walker(sim: Sim, p: Player, dt: number) {
    const g = this.gait(p, p.x, p.z), { d, yaw } = this.moved(g, p.x, p.z);
    if (!p.alive || p.car >= 0 || p.climb || p.high > 0 || p.air > 0) { g.went = 0; return; }
    const low = p.down > 0 || p.prone > 0.5 || dragged(p);
    g.went += d; if (g.went >= (low ? STRIDE.drag : d > STRIDE.run * dt ? STRIDE.sprint : STRIDE.walk)) { g.went = 0; this.print(sim, g, low ? DRAG : PRINT, p.x, p.z, yaw, false); }
    const bad = p.bleed > 0 ? p.bleed : p.down > 0 ? 1 : 0;
    if (!bad) { g.drip = 1; return; } // bandaged: the next wound drips at once
    g.drip += (dt / DRIP.secs + d / DRIP.metres) * (0.7 + 0.3 * bad);
    if (g.drip >= 1) { g.drip %= 1; this.splash(sim, g, p.x, p.z, yaw, false); }
  }
  private shambler(sim: Sim, z: Zombie) {
    const g = this.gait(z, z.x, z.z), { d, yaw } = this.moved(g, z.x, z.z);
    if (!d || z.climb || z.high > 0) return;
    g.went += d; g.drip += d / DRIP.zombie;
    const step = g.went >= (z.crawl ? STRIDE.drag : STRIDE.zombie), drip = g.drip >= 1;
    if (!step && !drip) return;
    if (step) g.went = 0; if (drip) g.drip %= 1;
    let near = false; for (const p of sim.players.values()) if (p.alive && Math.abs(flat(p.x) - flat(z.x)) < STRIDE.near && Math.abs(p.z - z.z) < STRIDE.near) { near = true; break; }
    if (!near) return;
    if (step) this.print(sim, g, z.crawl ? DRAG : PRINT, z.x, z.z, yaw, true);
    if (drip && ((z.mask & ALL_PARTS) !== ALL_PARTS || z.hp < ZOMBIES[z.type].hp * 0.5) && hash(z.id, g.n++) < DRIP.odds && this.snowAt(sim, z.x, z.z)) this.splash(sim, g, z.x, z.z, yaw, true);
  }

  /** The newest marks, for someone who joins late: x, z (16ths of a metre), heading (32nds of a radian), age (tenths of a second), strength (hundredths), what. */
  pack(now: number) {
    const out: number[] = [];
    for (const [ring, most] of [[this.player, WIRE.player], [this.zombie, WIRE.zombie], [this.blood, WIRE.blood]] as const) {
      for (const m of [...ring.all()].slice(-most)) out.push(Math.round(m.x * 16), Math.round(m.z * 16), Math.round(m.yaw * 32), Math.round((now - m.born) * 10), Math.round(m.str * 100), m.kind + (m.zombie ? 4 : 0) + (m.side > 0 ? 8 : 0));
    }
    return out;
  }
  unpack(a: number[], now: number) {
    this.player.clear(); this.zombie.clear(); this.blood.clear();
    for (let i = 0; i + 5 < a.length; i += 6) this.lay(a[i + 5] & 3, a[i] / 16, a[i + 1] / 16, a[i + 2] / 32, now - a[i + 3] / 10, a[i + 4] / 100, !!(a[i + 5] & 4), a[i + 5] & 8 ? 1 : -1).at = now;
  }
}

/** An idle zombie with nothing better to do takes up a fresh trail it comes across, and goes from mark to mark towards the newer ones,
 *  at the pace it goes to look at a noise. Anything it sees, hears or smells wins. arrived: it has reached the mark it was making for.
 *  True when it has a mark to walk to. */
export function followTrail(sim: Sim, z: Zombie, arrived = false): boolean {
  if (!sim.auth) return false;
  // Whatever else caught its attention has already pointed it somewhere: leave that be.
  if (z.aware || z.hunter || z.sees || z.alert > 0 || z.hunt > 0 || z.sus > 0.45 || z.type === 'crawler') { z.trail = 0; return false; }
  const now = sim.time, after = z.trail;
  if (after && !arrived) { if (z.ht > 0) return true; z.trail = 0; z.trailRest = now + TRAIL.rest; return false; } // couldn't get there
  if (!after && (now < z.trailRest || z.ht > 0)) return false;
  const m = sim.tracks.next(z.x, z.z, after, now, after ? TRAIL.step : TRAIL.pick, q => level(q.x) === level(z.x) && sim.nav.clearLine(z.x, z.z, q.x, q.z));
  if (!after && (!m || hash(z.id, Math.floor(m.born / 8)) >= TRAIL.notice)) return false;
  if (!m || (after && hash(z.id, Math.round(m.born * 60)) < TRAIL.lose[m.kind])) { z.trail = z.ht = 0; z.trailRest = now + TRAIL.rest; return false; } // lost it
  if (!after) sim.gore.drew(z, 'trail', m.x, m.z);
  z.trail = m.born; z.hx = m.x; z.hz = m.z; z.ht = TRAIL.hold;
  return true;
}
