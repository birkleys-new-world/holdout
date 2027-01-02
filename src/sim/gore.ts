// What the dead leave behind: the bodies and blood that other zombies can smell, and what people can do about them.
// The server decides all of it (sim.auth). Clients get the list and only draw it; the smell at a spot is worked out the same way on both.
// Nothing here draws from sim.rng: chance comes from hash(), so the same seed still builds and plays the same.
import { Vector3 } from 'three';
import { GORE, GROUPS } from './config.ts';
import { dousingAt, scentRange } from './exposure.ts';
import { consume, countOf } from './items.ts';
import { flat, onto } from './levels.ts';
import { Field } from './nav.ts';
import type { Player } from './player.ts';
import { freeze, type Corpse } from './ragdoll.ts';
import { ALL_PARTS, P } from './rig.ts';
import { clamp } from './rng.ts';
import type { Sim } from './sim.ts';
import { cellAt } from './structures.ts';
import { hash } from './tracks.ts';
import { isWater } from './water.ts';
import { damageZombie, spawnZombie, type Zombie } from './zombies.ts';

/** One dead zombie. id: the zombie's id (its ragdoll has the same one in Corpse.zid). x, z: where it lies now.
 *  blood: 0 to 1, how strongly it still smells. by: the player dragging it, or 0. burn: seconds it will still burn, 0 when not alight. */
export interface Body { id: number; x: number; z: number; blood: number; by: number; burn: number }
/** Blood soaked into the ground. It stays when a body is moved. str: 0 to 1 and over, as kills add up. */
export interface Stain { id: number; x: number; z: number; str: number }

/** Why zombies near you are on their way, as told to one player. */
export type Why = 'noise' | 'gore' | 'wound' | 'trail' | 'cry';
export const WHYS: Why[] = ['noise', 'gore', 'wound', 'trail', 'cry'];
/** Sent to one player when zombies nearby set off because of something. n: how many. (x, z): what drew them, not where they are. */
export interface DrawnEvent { t: 'drawn'; p: number; why: Why; n: number; x: number; z: number }

/** How bad it smells at a spot. str: 0 to 1, for a gauge. reach: metres it carries in still air. (x, z): the middle of it. */
export interface Reek { str: number; reach: number; x: number; z: number }

/** Bodies and stains on the wire, as flat lists of rounded numbers. b: id, x*20, z*20, blood*20, by, burn (whole seconds, rounded up). s: id, x*20, z*20, str*20.
 *  x: what is gone. A body's id; -id when its ragdoll goes too; -1e9 - id for a stain. */
export interface GoreWire { b: number[]; s: number[]; x?: number[] }

/** What a zombie's nose is up to. state: 0 nothing, 1 making for a smell, 2 nosing about there. */
interface Nose { state: number; x: number; z: number; until: number; window: number; sated: { x: number; z: number; t: number }[] }
interface Told { p: number; why: Why; x: number; z: number }

export class Gore {
  sim: Sim; bodies = new Map<number, Body>(); stains = new Map<number, Stain>();
  /** Set around a blow that kills quietly (a takedown). */
  quiet = false;
  /** How many bodies are alight. */
  burning = 0;
  /** The way there for zombies the biggest smell has no straight line to. */
  field = new Field();
  private stainId = 0; private clusters: Reek[] = []; private dirty = true; private noses = new WeakMap<Zombie, Nose>();
  private soak = new Map<number, number>(); private want: Reek | null = null; private mapped = { x: 1e9, z: 0, tick: -1e9 };
  /** Ids whose ragdolls are to go. Everyone with scenery: where each ragdoll's body was when last looked. */
  private gone = new Set<number>(); private seen = new WeakMap<Corpse, { x: number; z: number }>();
  /** What the clients were last told, by id; stain ids are kept negative here. */
  private told = new Map<number, string>();
  /** Where each hauled body last left a smear. */
  private smears = new Map<number, { x: number; z: number }>();
  /** Dev tools on a server: zombies to kill once the clients have seen them, so that they get a ragdoll. */
  private doomed: { z: Zombie; at: number; quiet: boolean }[] = [];
  /** "Why they are coming" still being counted, and what was said lately. */
  private pending = new Map<string, Told & { n: number; at: number }>(); private said: (Told & { until: number })[] = [];
  constructor(sim: Sim) { this.sim = sim; }

  // --- what is lying about ---
  /** A zombie has died: a body, and blood where it fell. torn: blown apart or lost a limb. */
  killed(z: Zombie, torn: boolean) {
    const { sim } = this; if (!sim.auth) return;
    const kind = z.fire > 0 ? GORE.burnt : this.quiet ? GORE.quiet : torn || (z.mask & ALL_PARTS) !== ALL_PARTS ? GORE.torn : GORE.kill;
    const wet = isWater(sim, z.x, z.z); // water takes it at once
    this.addBody(z.id, z.x, z.z, wet ? 0 : kind.body);
    if (!wet) this.addStain(z.x, z.z, kind.stain);
  }
  addBody(id: number, x: number, z: number, blood: number) {
    const b: Body = { id, x, z, blood, by: 0, burn: 0 }; this.bodies.set(id, b); this.dirty = true;
    while (this.bodies.size > GORE.bodies) {
      let weak: Body | null = null; for (const o of this.bodies.values()) if (o !== b && !o.by && !o.burn && (!weak || o.blood < weak.blood)) weak = o;
      if (!weak) break; this.bodies.delete(weak.id);
    }
    return b;
  }
  addStain(x: number, z: number, str: number) {
    if (str <= 0) return;
    this.dirty = true;
    for (const s of this.stains.values()) if (this.sim.floors.gap(s.x, s.z, x, z) < GORE.merge) {
      const k = str / (s.str + str); s.x += (onto(x, s.x) - s.x) * k; s.z += (z - s.z) * k; s.str = Math.min(GORE.most, s.str + str); return;
    }
    const id = ++this.stainId; this.stains.set(id, { id, x, z, str: Math.min(GORE.most, str) });
    while (this.stains.size > GORE.stains) {
      let weak: Stain | null = null; for (const o of this.stains.values()) if (o.id !== id && (!weak || o.str < weak.str)) weak = o;
      this.stains.delete(weak!.id);
    }
  }
  /** A body is gone from the world, ragdoll and all. */
  private remove(b: Body) {
    this.release(this.sim.players.get(b.by)); this.bodies.delete(b.id); this.soak.delete(b.id); this.gone.add(b.id); this.dirty = true;
  }
  /** Take a body away without touching its ragdoll: the practice yard clears its own. */
  forget(id: number) { if (this.bodies.delete(id)) this.dirty = true; }
  /** Nothing left lying. */
  clear() { for (const b of [...this.bodies.values()]) this.remove(b); this.stains.clear(); this.doomed.length = 0; this.burning = 0; this.dirty = true; this.noses = new WeakMap(); this.pending.clear(); this.said.length = 0; this.want = null; }
  /** As if rain had washed all of it away. */
  wash() { for (const b of this.bodies.values()) b.blood = 0; this.stains.clear(); this.dirty = true; }

  // --- the smell ---
  /** Bodies and blood near each other, added up: where each lot is and how far it carries in still air. */
  smells(): Reek[] {
    if (!this.dirty) return this.clusters;
    this.dirty = false;
    const all: { x: number; z: number; w: number }[] = [];
    for (const b of this.bodies.values()) if (b.blood > 0) all.push({ x: b.x, z: b.z, w: b.blood * GORE.body });
    for (const s of this.stains.values()) all.push({ x: s.x, z: s.z, w: s.str });
    all.sort((a, b) => b.w - a.w);
    const lots: { x: number; z: number; w: number; x0: number; z0: number }[] = [];
    for (const a of all) {
      const c = lots.find(l => this.sim.floors.gap(a.x, a.z, l.x0, l.z0) < GORE.cluster);
      if (!c) { lots.push({ ...a, x0: a.x, z0: a.z }); continue; }
      const k = a.w / (c.w + a.w); c.x += (onto(a.x, c.x) - c.x) * k; c.z += (a.z - c.z) * k; c.w += a.w;
    }
    return this.clusters = lots.filter(l => l.w >= GORE.faint).map(l => { const reach = Math.min(GORE.max, GORE.base + GORE.k * Math.sqrt(l.w)); return { str: reach / GORE.max, reach, x: l.x, z: l.z }; });
  }
  /** The strongest smell that gets to a spot: which, how strong there, and how far off. */
  private sniff(x: number, z: number, skip?: (c: Reek) => boolean) {
    let best: Reek | null = null, most = 0, d = 0;
    for (const c of this.smells()) {
      const far = this.sim.floors.gap(c.x, c.z, x, z); if (far > c.reach * 2.5 || skip?.(c)) continue; // no wind carries it further
      const r = scentRange(this.sim, c.reach, c.x, c.z, x, z), k = c.str * (1 - 0.5 * far / r);
      if (far < r && k > most) { best = c; most = k; d = far; }
    }
    return best && { c: best as Reek, k: most, d };
  }
  /** The smell hanging over a spot, for the HUD and the dev tools: null when there is none to speak of. Works on clients too. */
  reek(x: number, z: number): Reek | null { const s = this.sniff(x, z); return s && { str: clamp(s.k, 0, 1), reach: s.c.reach, x: s.c.x, z: s.c.z }; }
  /** The body within reach of someone on foot, if any. */
  near(x: number, z: number, r: number): Body | null {
    let best: Body | null = null, bd = r;
    for (const b of this.bodies.values()) { const d = this.sim.floors.gap(b.x, b.z, x, z); if (d < bd) { bd = d; best = b; } }
    return best;
  }
  /** Is a burning body lighting this spot up? */
  lit(x: number, z: number, r: number) {
    if (this.burning) for (const b of this.bodies.values()) if (b.burn && Math.hypot(b.x - x, b.z - z) < r) return true;
    return false;
  }

  // --- zombies ---
  /** Is this one on its way to a smell, or nosing about it? */
  going(z: Zombie) { return !!this.noses.get(z)?.state; }
  /** The way to the smell it is after, for when it can't walk straight there. */
  fieldFor(z: Zombie) {
    const n = this.noses.get(z); if (n?.state !== 1) return null;
    return this.field.valid && this.sim.floors.gap(n.x, n.z, this.mapped.x, this.mapped.z) < GORE.cluster ? this.field : null;
  }
  /** On each zombie's perception tick: an idle one with nothing better to do goes to what it smells, noses about, and has then had enough of it for a while. */
  seek(z: Zombie) {
    const { sim } = this; if (!sim.auth) return;
    let n = this.noses.get(z);
    // Anything it sees, hears, smells on the living or is following wins.
    if (z.aware || z.hunter || z.sees || z.alert > 0 || z.hunt > 0 || z.sus > 0.45 || z.trail || z.type === 'crawler' || z.type === 'butcher') { if (n) n.state = 0; return; }
    const now = sim.time;
    if (!n?.state) {
      if (z.ht > 0 || !this.smells().length) return;
      const window = Math.floor(now / GORE.every);
      if (n?.window === window) return;
      if (!n) this.noses.set(z, n = { state: 0, x: 0, z: 0, until: 0, window, sated: [] }); else n.window = window;
      if (hash(z.id, window) >= GORE.odds) return;
      const nose = n, s = this.sniff(z.x, z.z, c => nose.sated.some(q => q.t > now && sim.floors.gap(q.x, q.z, c.x, c.z) < GORE.cluster + 2));
      if (!s || s.d < GORE.near) return;
      n.state = 1; n.until = now + GORE.give; this.head(z, n, s.c); this.drew(z, 'gore', s.c.x, s.c.z);
      return;
    }
    // The smell may have moved, if someone is dragging it.
    let c: Reek | null = null, cd = GORE.cluster + 2;
    for (const o of this.smells()) { const d = sim.floors.gap(o.x, o.z, n.x, n.z); if (d < cd) { cd = d; c = o; } }
    const nose = n, done = () => { nose.sated.push({ x: nose.x, z: nose.z, t: now + GORE.sated }); if (nose.sated.length > 4) nose.sated.shift(); nose.state = 0; z.ht = 0; z.wanderT = 0; };
    if (n.state === 1) {
      if (!c) { n.state = 0; z.ht = 0; return; }
      this.head(z, n, c);
      if (sim.floors.gap(z.x, z.z, c.x, c.z) < GORE.near) { n.state = 2; n.until = now + GORE.linger; z.ht = 0; }
      else if (now > n.until) done();
    } else if (now > n.until) done();
    else if (z.ht <= 0) { // now here, now there
      const k = Math.floor(now / 2), u = onto(n.x, z.x) + (hash(z.id, k) - 0.5) * 2 * GORE.nose, v = n.z + (hash(z.id + 1, k) - 0.5) * 2 * GORE.nose;
      if (hash(z.id + 2, k) < 0.4 && sim.nav.clearLine(z.x, z.z, u, v)) { z.hx = u; z.hz = v; z.ht = 3; }
    }
  }
  private head(z: Zombie, n: Nose, c: Reek) {
    n.x = c.x; n.z = c.z; z.hx = c.x; z.hz = c.z; z.ht = GORE.hold;
    if ((!this.want || c.reach > this.want.reach) && !this.sim.nav.clearLine(z.x, z.z, c.x, c.z)) this.want = c;
  }

  // --- why they are coming ---
  /** An unaware zombie has set off for something: tell the players near it, once for the whole bunch. */
  drew(z: Zombie, why: Why, x: number, z_: number) {
    const { sim } = this; if (!sim.auth || z.hunter) return;
    for (const p of sim.players.values()) if (p.alive && !p.away && sim.floors.gap(p.x, p.z, z.x, z.z) < GORE.why.near) this.tell(p.id, why, x, z_);
  }
  /** Count one more for a player. now: say it this tick, cooling off or not (dev tools). */
  tell(p: number, why: Why, x: number, z: number, now = false) {
    const t = this.sim.time, key = `${p} ${why}`, g = this.pending.get(key);
    if (g) { g.n++; return; }
    if (!now && this.said.some(o => o.until > t && o.p === p && o.why === why && this.sim.floors.gap(o.x, o.z, x, z) < GORE.why.place)) return;
    this.pending.set(key, { p, why, n: 1, x, z, at: now ? t : t + GORE.why.gather });
  }

  // --- what people do about it ---
  /** Take hold of a body. */
  grab(p: Player, b: Body) {
    if (p.haul || p.carry || p.down || p.car >= 0 || p.climb || p.high > 0 || p.prone > 0.5 || b.by || b.burn || this.bodies.get(b.id) !== b) return false;
    p.haul = b.id; b.by = p.id; p.reload = null; this.smears.set(b.id, { x: b.x, z: b.z }); return true;
  }
  /** Let go of whatever they drag. */
  release(p: Player | undefined) {
    if (!p?.haul) return;
    const b = this.bodies.get(p.haul); if (b?.by === p.id) { b.by = 0; this.dirty = true; } this.smears.delete(p.haul); p.haul = 0;
  }
  /** Bring a hauled body along behind: on a short rope, and only where its puller has a clear line to it, so never inside a wall. Clients run this too. */
  private follow(b: Body, p: Player) {
    const x = onto(b.x, p.x), dx = x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz), rope = GORE.haul.rope; // up or down the stairs with them
    if (x === b.x && d <= rope) return;
    const at = Math.min(d, rope) / (d || 1);
    for (const k of [1, 0.66, 0.33, 0]) {
      const u = p.x + dx * at * k, v = p.z + dz * at * k, l = Math.hypot(u - p.x, v - p.z);
      if (l > 0.05 && this.sim.castRay(p.x, 0.6, p.z, (u - p.x) / l, 0, (v - p.z) / l, l + 0.15, GROUPS.qBullet)) continue;
      b.x = u; b.z = v; break;
    }
  }
  /** Set light to a body and the pile around it. */
  light(b: Body) {
    let lit = false;
    for (const o of [b, ...this.bodies.values()]) {
      if (o.burn || this.sim.floors.gap(o.x, o.z, b.x, b.z) > GORE.burn.pile) continue;
      this.release(this.sim.players.get(o.by)); o.burn = GORE.burn.secs; this.burning++; lit = true;
    }
    if (lit) this.sim.emit({ t: 'sound', id: 'ignite', x: b.x, z: b.z });
  }
  /** Can they set light to anything? */
  canTorch(p: Player) { return countOf(p.inv, 'fuel') > 0 || countOf(p.inv, 'molotov') > 0; }
  /** The end of the burn action: a can or a bottle on the pile. */
  torch(p: Player, id: number) {
    const b = this.bodies.get(id); if (!b || b.burn || this.sim.floors.gap(p.x, p.z, b.x, b.z) > 2.2) return;
    if (consume(p.inv, 'fuel') || consume(p.inv, 'molotov')) this.light(b);
  }
  /** Dev tools and the tutorial: a dead walker there. On a server it stands a moment first, so the clients have it to throw down. Returns its id. */
  corpse(x: number, z: number, quiet = false) {
    const zb = spawnZombie(this.sim, 'walker', x, z, false); zb.stagger = 2; zb.groanT = 1e9;
    if (this.sim.headless) this.doomed.push({ z: zb, at: this.sim.time + 0.5, quiet }); else this.slay(zb, quiet);
    return zb.id;
  }
  private slay(z: Zombie, quiet: boolean) { if (!z.alive) return; this.quiet = quiet; damageZombie(this.sim, z, P.chest, 9999, new Vector3(0, 0.3, 0), 30, false); this.quiet = false; }
  /** Everything ages by this many seconds: the smell wears off, and rain washes it out of doors. */
  age(secs: number, rain = true) {
    const { sim } = this;
    const wear = (o: { x: number; z: number }) => {
      if (isWater(sim, o.x, o.z)) return 1e9;
      const wet = rain && !sim.indoors(o.x, o.z) ? sim.air(flat(o.x), o.z).rain : 0;
      return secs / GORE.life * (1 + GORE.wash * wet);
    };
    for (const b of this.bodies.values()) if (b.blood > 0) { b.blood = Math.max(0, b.blood - wear(b)); this.dirty = true; }
    for (const s of this.stains.values()) { s.str -= wear(s) * Math.max(1, s.str); this.dirty = true; if (s.str <= 0.01) this.stains.delete(s.id); }
  }

  // --- once a tick ---
  update(dt: number) {
    const { sim } = this;
    // Hauled bodies follow whoever has them, here as on the server.
    for (const b of this.bodies.values()) {
      if (!b.by) continue;
      const p = sim.players.get(b.by); if (p?.haul === b.id && (!sim.auth || sim.floors.gap(p.x, p.z, b.x, b.z) <= GORE.haul.lose)) this.follow(b, p);
      if (sim.tick % 30 === 0) this.dirty = true; // the smell goes with it
    }
    if (sim.auth) this.rule(dt);
    if (!sim.headless) this.scenery();
  }
  private rule(dt: number) {
    const { sim } = this;
    for (let i = this.doomed.length - 1; i >= 0; i--) { const d = this.doomed[i]; if (sim.time >= d.at) { this.doomed.splice(i, 1); this.slay(d.z, d.quiet); } }
    for (const p of sim.players.values()) {
      if (!p.haul) continue;
      const b = this.bodies.get(p.haul);
      if (!b || b.by !== p.id || b.burn || !p.alive || p.away || p.down > 0 || p.air > 0 || p.car >= 0 || p.rope || p.high > 0 || p.climb || p.carry || sim.floors.gap(p.x, p.z, b.x, b.z) > GORE.haul.lose) { this.release(p); continue; }
      const last = this.smears.get(b.id) ?? b; // it leaves a smear now and then
      if (b.blood > 0.1 && sim.floors.gap(last.x, last.z, b.x, b.z) > GORE.haul.trail) { this.smears.set(b.id, { x: b.x, z: b.z }); if (!isWater(sim, b.x, b.z)) this.addStain(b.x, b.z, GORE.haul.smear); }
    }
    this.burning = 0;
    for (const b of [...this.bodies.values()]) {
      if (!b.burn && sim.fire.flames.size && sim.fire.flames.has(cellAt(b.x, b.z))) this.light(b); // a molotov, or a fire that got there
      if (!b.burn) continue;
      b.burn = Math.max(0, b.burn - dt);
      const wet = sim.indoors(b.x, b.z) ? 0 : dousingAt(sim, b.x, b.z);
      if (wet > 0.3) { const s = (this.soak.get(b.id) ?? 0) + wet * dt; this.soak.set(b.id, s); if (s > GORE.burn.douse) { b.burn = 0; this.soak.delete(b.id); continue; } }
      if (b.burn) { this.burning++; continue; }
      for (const s of this.stains.values()) if (sim.floors.gap(s.x, s.z, b.x, b.z) < GORE.burn.pile) s.str *= GORE.burn.left;
      this.remove(b);
    }
    if (sim.tick % 30 === 11) this.age(0.5);
    const w = this.want;
    if (w && sim.tick - this.mapped.tick >= 60) {
      if (!this.field.valid || sim.floors.gap(w.x, w.z, this.mapped.x, this.mapped.z) > 2 || sim.tick - this.mapped.tick > 300) { sim.nav.compute(this.field, w.x, w.z); this.mapped = { x: w.x, z: w.z, tick: sim.tick }; }
      this.want = null;
    }
    for (const [key, g] of this.pending) if (sim.time >= g.at) {
      this.pending.delete(key); this.said.push({ p: g.p, why: g.why, x: g.x, z: g.z, until: sim.time + GORE.why.again });
      sim.emit({ t: 'drawn', p: g.p, why: g.why, n: g.n, x: g.x, z: g.z });
    }
    while (this.said.length && this.said[0].until <= sim.time) this.said.shift();
  }
  /** Ragdolls go where their bodies are dragged, and go with them when they burn. */
  private scenery() {
    const { sim } = this;
    for (let i = sim.corpses.length - 1; i >= 0; i--) {
      const c = sim.corpses[i]; if (!c.zid) continue;
      if (this.gone.has(c.zid)) { if (c.bodies) freeze(sim, c); sim.corpses.splice(i, 1); continue; }
      const b = this.bodies.get(c.zid); if (!b) continue;
      const was = this.seen.get(c);
      if (!was) { this.seen.set(c, { x: b.x, z: b.z }); continue; }
      const dx = b.x - was.x, dz = b.z - was.z; if (Math.abs(dx) + Math.abs(dz) < 0.01) continue;
      if (c.bodies) freeze(sim, c);
      const dy = sim.floors.h(b.x, b.z) - sim.floors.h(was.x, was.z);
      for (const p of c.pose.p) { p.x += dx; p.y += dy; p.z += dz; }
      was.x = b.x; was.z = b.z;
    }
  }

  // --- over the wire ---
  private packB = (b: Body) => [b.id, Math.round(b.x * 20), Math.round(b.z * 20), Math.round(b.blood * 20), b.by, Math.ceil(b.burn)];
  private packS = (s: Stain) => [s.id, Math.round(s.x * 20), Math.round(s.z * 20), Math.round(s.str * 20)];
  /** Everything, for someone joining late. */
  all(): GoreWire { return { b: [...this.bodies.values()].flatMap(this.packB), s: [...this.stains.values()].flatMap(this.packS) }; }
  /** What changed since the last call, or null. A hauled body is only sent when it changes hands and once a second: the clients move it themselves. */
  wire(): GoreWire | null {
    const o: Required<GoreWire> = { b: [], s: [], x: [] }, second = this.sim.tick % 60 < 3, here = new Set<number>();
    for (const b of this.bodies.values()) {
      const a = this.packB(b), key = b.by ? `held ${a[3]} ${b.by}` : a.join(' ');
      here.add(b.id); if (this.told.get(b.id) === key && !(b.by && second)) continue;
      this.told.set(b.id, key); o.b.push(...a);
    }
    for (const s of this.stains.values()) { const a = this.packS(s), key = a.join(' '); here.add(-s.id); if (this.told.get(-s.id) !== key) { this.told.set(-s.id, key); o.s.push(...a); } }
    for (const id of this.told.keys()) if (!here.has(id)) { this.told.delete(id); o.x.push(id < 0 ? id - 1e9 : this.gone.has(id) ? -id : id); } // stains below -1e9
    this.gone.clear();
    return o.b.length || o.s.length || o.x.length ? o : null;
  }
  /** A client takes the server's word. */
  sync(o: GoreWire) {
    for (let i = 0; i + 5 < o.b.length; i += 6) {
      const [id, x, z, blood, by, burn] = o.b.slice(i, i + 6);
      this.bodies.set(id, { id, x: x / 20, z: z / 20, blood: blood / 20, by, burn });
    }
    for (let i = 0; i + 3 < o.s.length; i += 4) this.stains.set(o.s[i], { id: o.s[i], x: o.s[i + 1] / 20, z: o.s[i + 2] / 20, str: o.s[i + 3] / 20 });
    for (const id of o.x ?? []) if (id < -5e8) this.stains.delete(-id - 1e9); else { this.bodies.delete(Math.abs(id)); if (id < 0) this.gone.add(-id); }
    this.burning = 0; for (const b of this.bodies.values()) if (b.burn) this.burning++;
    this.dirty = true;
  }
}
