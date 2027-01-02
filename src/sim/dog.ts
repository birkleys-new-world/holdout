// A dog for the base. You find it out in the world, lead it home on a rope once, and from then on it lives
// indoors and never leaves: it tells you by ear when the dead are coming, and when they are already inside.
// The server (or a solo game) runs it; co-op clients are sent what it is doing. Numbers live in config.ts (DOG).
import { DOG } from './config.ts';
import { heardRadius, soundAt } from './exposure.ts';
import { flat, level, onto } from './levels.ts';
import { Field } from './nav.ts';
import { Rng } from './rng.ts';
import { fill, people, sideRng, spotIn } from './side.ts';
import { DOG_NAMES, DOG_NOTES } from './side-data.ts';
import { cellAt, cellX, cellZ } from './structures.ts';
import type { Player } from './player.ts';
import type { Sim } from './sim.ts';
import type { Note } from './story.ts';
import type { Building, Poi } from './worldgen.ts';
import type { Zombie } from './zombies.ts';

/** stray: waiting where you find it. lead: on the rope, on its way home. home: lives there now. dead: the body stays. */
export type DogState = 'stray' | 'lead' | 'home' | 'dead';
/** rest: lying down. idle: on its feet. walk. alert: has heard something outside. alarm: they are in the house. */
export type DogMood = 'rest' | 'idle' | 'walk' | 'alert' | 'alarm';
/** by: the player holding the rope, 0 for nobody. hush: seconds it will still keep quiet about things outside. look: picks its coat and name. */
export interface Dog { id: number; name: string; look: number; x: number; z: number; yaw: number; hp: number; state: DogState; mood: DogMood; by: number; hush: number }
/** What it sounds like. whine: a stray calling. bark: something is coming. alarm: they are inside. hush: told to be quiet. happy: settled in, or greeted. */
export type DogSound = 'whine' | 'bark' | 'alarm' | 'hush' | 'happy' | 'yelp' | 'die';

const STATES: DogState[] = ['stray', 'lead', 'home', 'dead'], MOODS: DogMood[] = ['rest', 'idle', 'walk', 'alert', 'alarm'];
export type WireDog = [id: number, name: string, look: number, x: number, z: number, yaw: number, hp: number, state: number, mood: number, by: number, hush: number];
/** What only the side that runs them needs to remember. house: where it lives. from: the house it is being moved out of. */
interface Brain {
  house: Building | null; from: Building | null; riding: boolean; wait: number; goal: { x: number; z: number } | null;
  /** 0 quiet, 1 coming, 2 inside; who it has already heard; how long since there was anything; when it last spoke, when it is next due, and how long after that. */
  threat: number; seen: Set<number>; calm: number; last: number; due: number; gap: number; yelp: number;
}
const newBrain = (): Brain => ({ house: null, from: null, riding: false, wait: 0, goal: null, threat: 0, seen: new Set(), calm: 0, last: -99, due: 0, gap: DOG.gap, yelp: -99 });

export class Dogs {
  list: Dog[] = [];
  /** The way to the dog at home through its own building, for the dead that are already in it. */
  readonly field = new Field(); private fieldAt = -99;
  private sim: Sim; private brains = new Map<number, Brain>(); private next = 1; private dice: Rng | null = null;
  /** Workbench id -> the building it stands in. */
  private benches = new Map<number, Building>();
  constructor(sim: Sim) { this.sim = sim; }
  private get rng() { return this.dice ??= new Rng((this.sim.seed ^ 0x0d06ba5e) >>> 0); } // its own dice: the game's stream is never touched
  /** The one that lives with you, if any. */
  get home(): Dog | null { return this.list.find(d => d.state === 'home') ?? null; }
  /** What the house dog is telling you, on every copy of the game. */
  get warning(): '' | 'coming' | 'inside' { const m = this.home?.mood; return m === 'alarm' ? 'inside' : m === 'alert' ? 'coming' : ''; }
  private brain(d: Dog) { let b = this.brains.get(d.id); if (!b) this.brains.set(d.id, b = newBrain()); return b; }
  private say(d: Dog, say: DogSound) { this.sim.emit({ t: 'dog', id: d.id, say, x: d.x, z: d.z }); }
  private tell(p: number, text: string) { this.sim.emit({ t: 'msg', p, text }); }

  add(x: number, z: number, name = this.rng.pick(DOG_NAMES), look = this.rng.int(DOG.looks)) {
    const d: Dog = { id: this.next++, name, look, x, z, yaw: this.rng.range(-3.14, 3.14), hp: DOG.hp, state: 'stray', mood: 'idle', by: 0, hush: 0 };
    this.list.push(d); return d;
  }
  remove(d: Dog) { this.list.splice(this.list.indexOf(d), 1); this.brains.delete(d.id); }

  // --- buildings ---
  /** Anywhere within the walls, doorway and broken wall included. Upstairs counts. */
  inside(b: Building, x: number, z: number) { const u = flat(x), m = 0.2; return u > b.x0 + m && u < b.x1 - m && z > b.z0 + m && z < b.z1 - m && (level(x) > 0 || this.sim.indoors(x, z)); }
  /** Somewhere the house dog may stand: ground floor, clear of the outside walls and with floor all round, so no doorway or hole leads it out. */
  den(b: Building, x: number, z: number) {
    const { sim } = this, m = 0.5;
    return !level(x) && x > b.x0 + m && x < b.x1 - m && z > b.z0 + m && z < b.z1 - m && sim.nav.isOpen(x, z) && sim.indoors(x, z) && sim.indoors(x - m, z) && sim.indoors(x + m, z) && sim.indoors(x, z - m) && sim.indoors(x, z + m);
  }
  /** The building at a spot: the map's own record of it, or failing that the floor that joins up with the spot. */
  buildingAt(x: number, z: number): Building | null {
    const { sim } = this, u = flat(x); if (!sim.indoors(x, z)) return null;
    const known = sim.map.buildings.find(q => u > q.x0 && u < q.x1 && z > q.z0 && z < q.z1); if (known) return known;
    const b: Building = { kind: 'cabin', x0: u, z0: z, x1: u, z1: z }, seen = new Set<number>(), todo = [[u, z]];
    for (const [a, c] of todo) for (const [da, dc] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
      const v = a! + da!, w = c! + dc!, k = cellAt(v, w); if (seen.has(k) || Math.abs(v - u) > 12 || Math.abs(w - z) > 12 || !sim.indoors(v, w)) continue;
      seen.add(k); todo.push([v, w]); b.x0 = Math.min(b.x0, v - 0.25); b.x1 = Math.max(b.x1, v + 0.25); b.z0 = Math.min(b.z0, w - 0.25); b.z1 = Math.max(b.z1, w + 0.25);
    }
    return b;
  }
  /** Every building with a workbench somebody put there. The ones the map furnishes (workshops, fire stations) are nobody's base. */
  private bases() {
    const out: Building[] = [];
    for (const c of this.sim.containers) {
      if (c.kind !== 'bench' || c.gone || this.sim.worldBox(c.id)) continue;
      let b = this.benches.get(c.id); if (!b) { const q = this.buildingAt(c.x, c.z); if (!q) continue; this.benches.set(c.id, b = q); }
      out.push(b);
    }
    return out;
  }

  // --- the rope ---
  /** Why it can't be taken, or null if it can. */
  whyNot(d: Dog): string | null {
    const other = this.list.find(o => o !== d && (o.state === 'home' || o.state === 'lead'));
    if (other) return `${other.name} is still yours. One dog at a time`;
    const house = this.brain(d).house;
    if (d.state === 'home' && !this.bases().some(b => b !== house)) return `To move ${d.name}, put a workbench in another building first`;
    return null;
  }
  take(p: Player, d: Dog) {
    if (d.state !== 'stray' && d.state !== 'home') return;
    const no = this.whyNot(d); if (no) { this.tell(p.id, no); return; }
    const b = this.brain(d); if (d.state === 'home') { b.from = b.house; b.house = null; }
    d.state = 'lead'; d.by = p.id; d.hush = 0; d.mood = 'idle'; b.goal = null; b.threat = 0; b.seen.clear(); b.riding = false;
    this.say(d, 'happy');
    this.tell(p.id, this.bases().length ? `${d.name} is on the rope` : `${d.name} is on the rope. Put a workbench in a house to give a dog a home`);
  }
  /** Off the rope: it waits where it is. In the house it was being moved out of, it is simply home again. */
  release(d: Dog) {
    const b = this.brain(d);
    if (b.riding) this.alight(d, b);
    d.by = 0; d.mood = 'idle';
    if (b.from && this.den(b.from, d.x, d.z)) this.settle(d, b.from); else d.state = 'stray';
  }
  /** Out of the car: beside whoever held the rope, who has just been set down somewhere there is room. */
  private alight(d: Dog, b: Brain) {
    const p = this.sim.players.get(d.by), s = p && p.car < 0 ? p : this.sim.openNear(d.x, d.z);
    d.x = flat(s.x); d.z = s.z; b.riding = false;
  }
  hush(d: Dog) { if (d.state !== 'home') return; d.hush = DOG.hushFor; this.say(d, 'hush'); }
  private settle(d: Dog, house: Building) {
    const b = this.brain(d); b.house = house; b.from = null; b.goal = null; b.wait = 3; b.threat = 0; b.seen.clear(); b.calm = 0; b.gap = DOG.gap;
    d.state = 'home'; d.by = 0; d.mood = 'idle'; d.hush = 0; this.say(d, 'happy');
    for (const p of this.sim.players.keys()) this.tell(p, `${d.name} has settled in`);
  }
  hurt(d: Dog, dmg: number) {
    if (!this.sim.auth || d.state === 'dead') return;
    d.hp = Math.max(0, d.hp - dmg);
    if (d.hp > 0) { const b = this.brain(d); if (this.sim.time - b.yelp > 0.6) { b.yelp = this.sim.time; this.say(d, 'yelp'); } return; }
    d.state = 'dead'; d.by = 0; d.mood = 'rest'; d.hush = 0; this.brains.delete(d.id); this.say(d, 'die');
    for (const p of this.sim.players.keys()) this.tell(p, `${d.name} is dead`);
  }

  // --- teeth ---
  /** The dog this zombie would rather have than anyone it can see (`seen` metres off). Nothing here draws on the game's dice. */
  preyOf(z: Zombie, seen: number) {
    let best: { dog: Dog; dist: number; straight: boolean } | null = null;
    if (!this.sim.auth) return best;
    for (const d of this.list) {
      if (d.state !== 'home' && d.state !== 'lead') continue;
      const b = this.brain(d); if (b.riding) continue;
      const dist: number = this.sim.floors.gap(z.x, z.z, d.x, d.z); if (dist >= (best ? best.dist : seen)) continue;
      const straight: boolean = !level(z.x) && dist < 14 && this.sim.nav.clearLine(z.x, z.z, d.x, d.z);
      // At home only what is in the house with it gets at it; walls keep the rest out. On the rope, whatever is close with nothing in between.
      if (d.state === 'home' ? !b.house || !this.inside(b.house, z.x, z.z) || !(straight || this.sim.nav.next(this.field, cellAt(z.x, z.z)) >= 0) : !(straight && dist < DOG.lunge)) continue;
      best = { dog: d, dist, straight };
    }
    return best;
  }

  // --- every tick, on the side that runs them ---
  update(dt: number) {
    for (const d of this.list) {
      if (d.state === 'dead') continue;
      if (d.state === 'stray') this.stray(d, dt); else if (d.state === 'lead') this.led(d, dt); else this.housed(d, dt);
    }
  }
  private stray(d: Dog, dt: number) {
    const b = this.brain(d); d.mood = 'idle';
    if ((b.wait -= dt) > 0) return;
    b.wait = this.rng.range(DOG.whine[0]!, DOG.whine[1]!);
    if ([...this.sim.players.values()].some(p => p.alive && this.sim.floors.gap(p.x, p.z, d.x, d.z) < DOG.callsTo)) this.say(d, 'whine');
  }
  private led(d: Dog, dt: number) {
    const { sim } = this, b = this.brain(d), p = sim.players.get(d.by);
    if (!p || !p.alive || p.down > 0 || p.away) { this.release(d); return; }
    if (p.car >= 0) { // it jumps in after you if it was at your side
      if (!b.riding && sim.floors.gap(p.x, p.z, d.x, d.z) > DOG.car) { this.release(d); return; }
      b.riding = true; d.x = flat(p.x); d.z = p.z; d.mood = 'rest'; return;
    }
    if (b.riding) this.alight(d, b);
    const gap = sim.floors.gap(p.x, p.z, d.x, d.z);
    if (gap > DOG.rope) { this.tell(p.id, `The rope slipped: ${d.name} is waiting where you left it`); this.release(d); return; }
    d.mood = 'idle';
    if (gap > DOG.heel) {
      let to: { x: number; z: number } | null = null;
      if (sim.nav.clearLine(d.x, d.z, p.x, p.z)) to = p;
      else { // round by the doors: its leader's own way-finding map. Never up the stairs, never through a shut door
        const n = sim.nav.next(p.field, cellAt(d.x, d.z));
        if (n >= 0 && !level(cellX(n)) && sim.nav.isOpen(cellX(n), cellZ(n))) to = { x: cellX(n), z: cellZ(n) };
      }
      if (to) this.move(d, to.x, to.z, Math.min(DOG.speed, Math.max(DOG.trot, gap * 1.5)) * dt);
    }
    if (b.from && !this.inside(b.from, d.x, d.z)) b.from = null; // out of the old house: coming back in would settle it there again
    const house = this.bases().find(q => (!b.from || q.x0 !== b.from.x0 || q.z0 !== b.from.z0) && this.den(q, d.x, d.z));
    if (house) this.settle(d, house);
  }
  /** A step towards a spot; if something is in the way it tries to edge round it. ok: a further rule about where it may be. */
  private move(d: Dog, x: number, z: number, step: number, ok?: (x: number, z: number) => boolean) {
    const yaw = Math.atan2(x - d.x, z - d.z), far = Math.min(step, Math.hypot(x - d.x, z - d.z));
    for (const turn of [0, 0.6, -0.6, 1.3, -1.3]) {
      const u = d.x + Math.sin(yaw + turn) * far, v = d.z + Math.cos(yaw + turn) * far;
      if (!this.sim.nav.isOpen(u, v) || (ok && !ok(u, v))) continue;
      d.x = u; d.z = v; d.yaw = yaw + turn; d.mood = 'walk'; return true;
    }
    return false;
  }
  private housed(d: Dog, dt: number) {
    const { sim } = this, b = this.brain(d), house = b.house!;
    d.hush = Math.max(0, d.hush - dt);
    if ((sim.tick + d.id) % 15 === 0) this.listen(d, b, house);
    if (b.threat) { // it stands its ground and makes a noise about it
      d.mood = b.threat === 2 ? 'alarm' : 'alert'; b.goal = null; b.wait = 4;
      if (b.threat === 2 && (sim.time - this.fieldAt > 1 || !this.field.valid)) { this.fieldAt = sim.time; sim.nav.compute(this.field, d.x, d.z); }
      if (sim.time >= b.due && sim.time - b.last >= DOG.breath && (b.threat === 2 || d.hush <= 0)) {
        const alarm = b.threat === 2;
        b.last = sim.time; b.due = sim.time + (alarm ? DOG.alarmGap : b.gap); if (!alarm) b.gap = Math.min(DOG.mostGap, b.gap * DOG.grow);
        this.say(d, alarm ? 'alarm' : 'bark'); sim.noise(d.x, d.z, alarm ? DOG.alarmNoise : DOG.barkNoise);
      }
      return;
    }
    d.hp = Math.min(DOG.hp, d.hp + DOG.heal * dt);
    if (b.goal) {
      const g = b.goal;
      if (Math.hypot(g.x - d.x, g.z - d.z) < 0.2 || !this.move(d, g.x, g.z, DOG.stroll * dt, (u, v) => this.den(house, u, v))) { b.goal = null; b.wait = this.rng.range(2, 4); d.mood = 'idle'; }
      return;
    }
    if (d.mood !== 'rest') d.mood = 'idle';
    if ((b.wait -= dt) > 0) return;
    if (d.mood === 'idle' && this.rng.next() < 0.6) { d.mood = 'rest'; b.wait = this.rng.range(8, 25); return; }
    d.mood = 'idle'; b.wait = 2;
    for (let i = 0; i < 12 && !b.goal; i++) { // a few steps to somewhere it can walk straight to without leaving the floor
      const a = this.rng.range(0, 6.283), r = this.rng.range(1, 4), u = d.x + Math.sin(a) * r, v = d.z + Math.cos(a) * r;
      let ok = true; for (let k = 1; k <= 16 && ok; k++) ok = this.den(house, d.x + (u - d.x) * k / 16, d.z + (v - d.z) * k / 16);
      if (ok) b.goal = { x: u, z: v };
    }
  }
  /** What can it hear? Anything in the house; anything out there that is coming, or simply close. */
  private listen(d: Dog, b: Brain, house: Building) {
    const { sim } = this, far = Math.max(DOG.near, heardRadius(DOG.far, soundAt(sim, d.x, d.z).bg)); // weather shortens it, never below the near ring
    const inside: Zombie[] = [], out: Zombie[] = [];
    for (const z of sim.zombies) {
      if (!z.alive) continue;
      if (this.inside(house, z.x, z.z)) { inside.push(z); continue; }
      const gap = sim.floors.gap(z.x, z.z, d.x, d.z);
      if (gap < DOG.near || (gap < far && (z.aware || z.hunter || z.alert > 0))) out.push(z);
    }
    const now = inside.length ? 2 : out.length ? 1 : 0;
    if (!now) { // a moment's quiet is not the end of it
      if (b.threat === 2) b.threat = 1;
      if ((b.calm += 0.25) >= DOG.calm && b.threat) { b.threat = 0; b.seen.clear(); b.gap = DOG.gap; }
      return;
    }
    b.calm = 0;
    let fresh = false; for (const z of inside.length ? inside : out) if (!b.seen.has(z.id)) { b.seen.add(z.id); fresh = true; }
    if (now > b.threat) { b.due = sim.time; b.gap = DOG.gap; }
    else if (fresh && sim.time - b.last >= DOG.fresh) b.due = sim.time;
    b.threat = now;
    const z = (inside[0] ?? out[0])!; d.yaw = Math.atan2(onto(z.x, d.x) - d.x, z.z - d.z);
  }

  // --- co-op ---
  /** The led and the housed one always, the rest only near (x, z). */
  wire(x: number, z: number, r: number): WireDog[] {
    return this.list.filter(d => d.state === 'home' || d.state === 'lead' || (Math.abs(d.x - flat(x)) < r && Math.abs(d.z - z) < r))
      .map(d => [d.id, d.name, d.look, Math.round(d.x * 20) / 20, Math.round(d.z * 20) / 20, Math.round(d.yaw * 50) / 50, Math.ceil(d.hp), STATES.indexOf(d.state), MOODS.indexOf(d.mood), d.by, Math.ceil(d.hush)]);
  }
  sync(l: WireDog[]) { this.list = l.map(([id, name, look, x, z, yaw, hp, s, m, by, hush]) => ({ id, name, look, x, z, yaw, hp, state: STATES[s]!, mood: MOODS[m]!, by, hush })); }
}

/** A tile's stray and the note its last owner left. Its own dice, after the side stories, on every copy: only the
 *  side that runs the game gets the dog itself, the others are sent it. */
export function placeDog(sim: Sim, ti: number, tj: number, pois: Poi[], c0: number, c1: number) {
  const r = sideRng(sim.seed, ti, tj, 300), first = !ti && !tj;
  if (!first && (r.next() >= DOG.chance || !pois.length)) return;
  const start = sim.map.start, ok = (x: number, z: number) => (!first || Math.hypot(x - start.x, z - start.z) > DOG.away) && !sim.indoors(x, z) && [[0.4, 0.4], [0.4, -0.4], [-0.4, 0.4], [-0.4, -0.4]].every(([a, b]) => sim.nav.isOpen(x + a!, z + b!));
  let at: { x: number; z: number; poi: Poi | null } | null = null;
  for (const q of r.shuffle(pois.slice())) {
    for (let k = 0; k < 30 && !at; k++) { const a = r.range(0, 6.283), rr = r.range(2, Math.max(3, Math.min(16, q.r))), x = q.x + Math.sin(a) * rr, z = q.z + Math.cos(a) * rr; if (ok(x, z)) at = { x, z, poi: q }; }
    if (at) break;
  }
  for (let k = 0; k < 400 && !at && first; k++) { const a = r.range(0, 6.283), rr = r.range(DOG.away + 5, 220), x = start.x + Math.sin(a) * rr, z = start.z + Math.cos(a) * rr; if (ok(x, z)) at = { x, z, poi: null }; }
  if (!at) return;
  const { x, z } = at, off = (q: Poi) => Math.hypot(q.x - x, q.z - z), poi = at.poi ?? sim.map.pois.reduce((m, q) => off(q) < off(m) ? q : m);
  const name = r.pick(DOG_NAMES), look = r.int(DOG.looks), t = r.pick(DOG_NOTES), ctx = people(r, r.next() < 0.5 ? 'm' : 'f'); ctx.dog = name; ctx.here = poi.name;
  const s = sim.story, taken = [...s.notes, ...s.extra].filter(n => Math.abs(n.x - x) < 20 && Math.abs(n.z - z) < 20);
  const id = `sd${ti}_${tj}`, spot = spotIn(sim, r, { x, z, r: 7 }, taken, sim.containers.slice(c0, c1), 1.2, 7), n: Note = { id, x: spot.x, z: spot.z, poi: poi.id };
  s.extra.push(n); s.docs.set(id, { id, act: 0, form: t.form, at: [poi.kind], title: fill(t.title, ctx), by: fill(t.by, ctx), text: fill(t.text, ctx), hidden: true, side: { q: 'lore', title: 'Scraps' } });
  if (sim.auth) sim.dogs.add(x, z, name, look);
}
