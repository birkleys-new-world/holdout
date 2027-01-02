// Cars you can use: what state each one is in, fixing them up, what is in the trunk, driving, and running into things.
// A parked car is a solid thing like any other (stream.ts). While somebody is in it, or it is still rolling, it is "live": it has a
// body of its own and moves here. The driver's browser runs the same driving code ahead of the server and is corrected (net/replica.ts).
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { GROUPS, isBig } from './config.ts';
import { letGo } from './carry.ts';
import { consume, countOf, makeItem, rareFinds, rollLoot, type Item, type ItemId } from './items.ts';
import { placeOfPoi, settle } from './loot.ts';
import type { Bill } from './builds.ts';
import { flat, level } from './levels.ts';
import { gripAt } from './exposure.ts';
import type { Player, PlayerInput } from './player.ts';
import { P } from './rig.ts';
import { approach, clamp, Rng, wrap } from './rng.ts';
import type { Sim, Tag } from './sim.ts';
import { cellAt } from './structures.ts';
import { damageZombie, staggerZombie, type Zombie } from './zombies.ts';

/** Everything that decides how a car drives and what it can take. Metres, seconds, kilograms. */
export const CAR = {
  half: [0.9, 2.15] as const, mass: 1250, inertia: 2100, front: 1.35, rear: 1.35, cg: 0.5,
  /** Pull of a healthy engine, the speed where it runs out, brakes, and backing up. */
  pull: 5400, top: 20, brake: 0.95, back: 6,
  /** Steering lock at a standstill, how fast the wheel turns and comes back, and how sharply the tires bite. */
  lock: 0.6, turn: 1.9, centre: 3.2, bite: 9, grip: 1.02,
  /** Fuel: cans in a full tank, metres a can lasts, and cans a minute just running. */
  tank: 4, range: 1200, idle: 0.02,
  /** Below this the engine won't start. */
  runs: 15,
  /** People in it; damage the glass takes; most plates; share of a blow each plate stops. */
  seats: 4, plates: 4, plate: 0.14,
  /** Damage done to what it hits, by speed squared, and the share of its energy a broken thing takes. */
  ram: 1.7, spend: 0.08,
  /** Hull below which it smokes. */ smokes: 30,
  /** How far off it is heard: ticking over, and flat out. horn: likewise. */
  noise: [15, 42], horn: 75,
};
/** Seat positions in the car's own frame: + is its left side and its nose. The driver first. */
/** Shooting from a seat: aim to climb half out of your window (Player.ads), then fire.
 *  far: metres from the seat to out there. over: how far across the car you can still aim, in radians. ready: how far out before you can fire. shaky: how much the speed spoils your aim, at the wheel and beside it. */
export const LEAN = { far: 0.58, over: 0.45, ready: 0.8, shaky: [0.3, 0.2] };
/** Where they sit, or hang out of the window, seen from the car. */
export const seatOf = (p: Player): [number, number] => { const [u, v] = SEATS[p.seat] ?? SEATS[0]; return [u + Math.sign(u) * LEAN.far * p.ads, v]; };
export const SEATS: [number, number][] = [[0.38, 0.05], [-0.38, 0.05], [0.38, -0.85], [-0.38, -0.85]];
/** Wheels, in the same frame: front left, front right, rear left, rear right. */
export const WHEELS: [number, number][] = [[0.82, 1.35], [-0.82, 1.35], [0.82, -1.35], [-0.82, -1.35]];
/** How well each kind of ground (GROUND in worldgen) holds a tire, and how much it slows you, m/s². */
const HOLD = [0.62, 1, 0.74, 1, 0.8, 0.8, 1, 0.58, 0.58, 0.6, 0.45, 0.35, 0.7], DRAGS = [0.75, 0.16, 0.4, 0.16, 0.2, 0.2, 0.16, 1.2, 1, 0.8, 2.6, 3.4, 0.35];

export const FLAT = 1, GONE = 0, GOOD = 2;
export interface Car {
  id: number; x: number; z: number; yaw: number; color: number; alarm: number; hits: number;
  /** its fuel tank in sim.tanks */ tank: number;
  /** Where the world put it. World generation looks at this, never at where it has been driven. */
  hx: number; hz: number;
  /** Beyond repair: only good for its trunk and its parts. */ dead: boolean;
  engine: number; battery: boolean; /** GOOD, FLAT or GONE, in the order of WHEELS */ tires: number[];
  hull: number; glass: number; plates: number; /** part of the current can that is used up */ burnt: number; /** already stripped for scrap */ bare: boolean;
  lights: boolean; /** container id of its trunk, -1 until someone opens it */ trunk: number;
  /** Set while it is live. */ m: Motion | null;
}
export interface Motion {
  x: number; z: number; yaw: number; vx: number; vz: number; w: number; steer: number; lon: number; gas: number; brake: number; skid: number;
  px: number; pz: number; pyaw: number;
  body: RAPIER.RigidBody; col: RAPIER.Collider;
  /** Things already broken or shoved aside: collider handle to the driver's input number. */ past: Map<number, number>;
  /** Whom it has hit lately: zombie id, or minus a player's id, to the tick. */ hit: Map<number, number>;
  still: number; /** last of the driver's inputs, and whether the horn is down */ horn: boolean;
}
/** What the server sends of a moving car, in this order. */
export const MOVE = ['x', 'z', 'yaw', 'vx', 'vz', 'w', 'steer', 'lon', 'gas', 'brake', 'skid'] as const;
export type WireCar = [id: number, x: number, z: number, yaw: number, engine: number, battery: 0 | 1, tires: number, hull: number, glass: number, plates: number, left: number, burnt: number, flags: number, trunk: number];
/** Work on a car, picked in its window. n: which wheel. */
export type CarJob = 'engine' | 'battery' | 'unbattery' | 'tire' | 'untire' | 'fill' | 'siphon' | 'plate' | 'strip';
export const JOBS: Record<CarJob, { dur: number; cost?: Bill; doing: string }> = {
  engine: { dur: 4, cost: { scrap: 3 }, doing: 'Working on the engine' }, battery: { dur: 2.5, cost: { battery: 1 }, doing: 'Fitting the battery' }, unbattery: { dur: 2.5, doing: 'Taking the battery out' },
  tire: { dur: 4.5, cost: { tire: 1 }, doing: 'Changing the tire' }, untire: { dur: 4.5, doing: 'Taking the tire off' }, fill: { dur: 2.2, cost: { fuel: 1 }, doing: 'Filling the tank' }, siphon: { dur: 2.4, doing: 'Siphoning fuel' },
  plate: { dur: 4, cost: { plate: 1, scrap: 1 }, doing: 'Welding a plate on' }, strip: { dur: 5, doing: 'Stripping it for scrap' },
};
export const isJob = (j: unknown): j is CarJob => typeof j === 'string' && j in JOBS;

const BOX = new RAPIER.Cuboid(0.86, 0.4, 2.1), Y = 0.64;
const turned = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
/** A place in the car's frame, in the world. */
export const spot = (c: { x: number; z: number; yaw: number }, u: number, v: number) => { const s = Math.sin(c.yaw), k = Math.cos(c.yaw); return { x: c.x + u * k + v * s, z: c.z - u * s + v * k }; };
const local = (c: { x: number; z: number; yaw: number }, x: number, z: number) => { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = x - c.x, dz = z - c.z; return [dx * k - dz * s, dx * s + dz * k]; };
const slow = 0.05;

/** What a car that has stood outside since it all began is like. Its own dice, from where it stands. */
export function newCar(id: number, tank: number, x: number, z: number, yaw: number, color: number, alarm: boolean): Car {
  const r = new Rng((Math.imul(Math.round(x * 8), 83492791) ^ Math.imul(Math.round(z * 8), 25165843)) >>> 0), k = (r.next(), r.next()), fine = k < 0.01, dead = k > 0.44;
  const tire = () => { const t = r.next(); return fine ? GOOD : dead ? t < 0.4 ? GOOD : t < 0.75 ? FLAT : GONE : t < 0.66 ? GOOD : t < 0.9 ? FLAT : GONE; };
  const c: Car = {
    id, tank, x, z, yaw, color, alarm: alarm ? 0 : -1, hits: 0, hx: x, hz: z, dead, engine: fine ? 80 + r.int(21) : dead ? 0 : r.int(55), battery: r.next() < (fine ? 1 : dead ? 0.3 : 0.4), tires: [tire(), tire(), tire(), tire()],
    hull: fine ? 85 + r.int(16) : 45 + r.int(46), glass: r.next() < (fine ? 1 : 0.7) ? 100 : 0, plates: 0, burnt: 0, bare: false, lights: false, trunk: -1, m: null,
  };
  if (!fine && !dead && c.engine >= CAR.runs && c.battery) { if (r.next() < 0.5) c.battery = false; else c.engine = r.int(CAR.runs); } // there is always something wrong with it
  return c;
}

export class Cars {
  sim: Sim; /** Cars that are being driven or are still rolling. */ live = new Set<Car>();
  /** To tell the co-op players about, and every car that is no longer as the world made it. */ moved = new Set<number>(); known = new Set<number>();
  private r = new Rng(4242);
  constructor(sim: Sim) { this.sim = sim; }
  private mark(c: Car) { this.moved.add(c.id); this.known.add(c.id); }

  tank(c: Car) { return this.sim.tanks[c.tank]; }
  gone(c: Car) { return this.sim.wrecks.blown.has(c.tank); }
  /** Cans in it. */
  fuel(c: Car) { return Math.max(0, this.tank(c).left - c.burnt); }
  /** Why it won't go, or null when it will. */
  fault(c: Car): string | null {
    if (this.gone(c)) return 'Burned out'; if (c.dead) return 'This one will never run again';
    if (c.engine < CAR.runs) return 'The engine is dead'; if (!c.battery) return 'It has no battery'; if (this.fuel(c) <= 0) return 'The tank is empty';
    if (c.tires.filter(t => t === GONE).length > 1) return 'It needs more wheels'; return null;
  }
  riders(c: Car) { return [...this.sim.players.values()].filter(p => p.car === c.id); }
  driver(c: Car) { for (const p of this.sim.players.values()) if (p.car === c.id && p.seat === 0) return p; return null; }
  /** Metres from a point to its side. */
  side(c: Car, x: number, z: number) { const [u, v] = local(c, x, z); return Math.hypot(Math.max(0, Math.abs(u) - CAR.half[0]), Math.max(0, Math.abs(v) - CAR.half[1])); }
  speed(c: Car) { return c.m ? Math.hypot(c.m.vx, c.m.vz) : 0; }

  // --- parked and live ---
  wake(c: Car) {
    if (c.m) return c.m; const { sim } = this;
    sim.stream.take(c.x, c.z, s => s.kind === 'car' && s.ref === c.id);
    const body = sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(c.x, 0, c.z).setRotation(turned(c.yaw)));
    const col = sim.world.createCollider(RAPIER.ColliderDesc.cuboid(CAR.half[0], 0.6, CAR.half[1]).setTranslation(0, 0.78, 0).setCollisionGroups(GROUPS.world), body);
    sim.tag(col, { kind: 'car', mat: 'metal', car: c.id });
    c.m = { x: c.x, z: c.z, yaw: c.yaw, vx: 0, vz: 0, w: 0, steer: 0, lon: 0, gas: 0, brake: 0, skid: 0, px: c.x, pz: c.z, pyaw: c.yaw, body, col, past: new Map(), hit: new Map(), still: 0, horn: false };
    this.live.add(c); this.mark(c); return c.m;
  }
  park(c: Car) {
    const m = c.m; if (!m) return; const { sim } = this; sim.untag(m.col); sim.world.removeRigidBody(m.body); c.m = null; this.live.delete(c); c.lights = c.lights && !!c.battery;
    this.put(c, m.x, m.z, m.yaw); if (!this.gone(c)) this.solid(c); this.mark(c);
  }
  solid(c: Car) { this.sim.stream.addSolid({ x: c.x, z: c.z, yaw: c.yaw, mat: 'metal', kind: 'car', ref: c.id, boxes: [[0.9, 0.36, 2.15, 0.6], [0.78, 0.26, 1.05, 1.2, -0.25]] }); }
  /** Its fuel tank and its trunk go where it goes. */
  private put(c: Car, x: number, z: number, yaw: number) {
    c.x = x; c.z = z; c.yaw = yaw; const k = this.tank(c); k.x = x; k.z = z; k.yaw = yaw;
    const t = this.sim.containers[c.trunk]; if (t) { const q = spot(c, 0, -1.7); t.x = q.x; t.z = q.z; t.yaw = yaw; }
  }

  // --- the trunk ---
  trunk(c: Car) {
    const { sim } = this; if (c.trunk >= 0) return sim.containers[c.trunk]; if (!sim.auth) return null;
    const q = spot(c, 0, -1.7), seed = (Math.imul(Math.round(c.hx * 8), 49979687) ^ Math.imul(Math.round(c.hz * 8), 67867967) ^ sim.seed) >>> 0;
    const at = sim.map.pois.filter(o => Math.hypot(o.x - c.hx, o.z - c.hz) < o.r).sort((a, b) => a.r - b.r)[0]; // whose car it was
    const b = sim.addContainer('trunk', q.x, q.z, c.yaw, settle(seed, 'trunk', placeOfPoi(at?.kind ?? 'town'), rareFinds(seed, 'trunk', rollLoot(new Rng(seed), 'trunk')))); c.trunk = b.id; this.mark(c); sim.emit({ t: 'container', c: b }); return b;
  }
  carOf(box: number) { return this.sim.cars.find(c => c.trunk === box && box >= 0); }
  /** It went up: whoever is in it is thrown out, and most of what was in the trunk is ash. */
  blown(c: Car) {
    const { sim } = this; for (const p of this.riders(c)) this.leave(p, true); if (c.m) { const m = c.m; sim.untag(m.col); sim.world.removeRigidBody(m.body); c.m = null; this.live.delete(c); }
    c.lights = false; this.mark(c); if (!sim.auth) return; const b = this.trunk(c)!, all = b.items; b.items = [];
    for (const i of all) { let n = 0; for (let k = 0; k < i.n; k++) if (this.r.next() < 0.25) n++; if (!n) continue; i.n = n; const a = this.r.range(0, 6.283); sim.dropItem(i, c.x + Math.sin(a) * 2.6, c.z + Math.cos(a) * 2.6); }
    sim.removeContainer(b);
  }

  // --- working on it ---
  /** Why a job can't be done now, or null. */
  no(p: Player, c: Car, job: CarJob, n = 0): string | null {
    if (this.gone(c)) return 'There is nothing left of it'; if (this.speed(c) > 0.5) return 'It is moving'; const cost = JOBS[job].cost;
    switch (job) {
      case 'engine': if (c.dead) return 'Beyond repair'; if (c.engine >= 100) return 'The engine is in good shape'; break;
      case 'battery': if (c.battery) return 'It has a battery'; break;
      case 'unbattery': if (!c.battery) return 'No battery in it'; break;
      case 'tire': if (c.tires[n] === GOOD) return 'That tire is fine'; break;
      case 'untire': if (c.tires[n] !== GOOD) return 'No good tire there'; break;
      case 'fill': if (this.fuel(c) > CAR.tank - 1 + 0.05) return 'The tank is full'; break;
      case 'siphon': if (this.fuel(c) < 0.95) return this.fuel(c) > 0 ? 'Not enough in there to fill a can' : 'The tank is empty'; break;
      case 'plate': if (c.plates >= CAR.plates) return 'No room for more plates'; break;
      case 'strip': if (!c.dead) return 'It can still be fixed'; if (c.bare) return 'Nothing useful left on it'; break;
    }
    if (cost) for (const k of Object.keys(cost) as ItemId[]) if (countOf(p.inv, k) < cost[k]!) return 'Missing parts'; return null;
  }
  /** The work is finished. give: put something in their pack. */
  done(p: Player, c: Car, job: CarJob, n: number, give: (l: Item[]) => void) {
    if (this.no(p, c, job, n)) return; const { sim } = this, k = this.tank(c), cost = JOBS[job].cost; if (cost) for (const i of Object.keys(cost) as ItemId[]) consume(p.inv, i, cost[i]);
    switch (job) {
      case 'engine': c.engine = Math.min(100, c.engine + 25); c.hull = Math.min(100, c.hull + 10); break;
      case 'battery': c.battery = true; break;
      case 'unbattery': c.battery = false; c.alarm = -1; c.lights = false; give([makeItem('battery')]); break;
      case 'tire': c.tires[n] = GOOD; break;
      case 'untire': c.tires[n] = GONE; give([makeItem('tire')]); break;
      case 'fill': k.left++; sim.tapped.add(k.id); break;
      case 'siphon': k.left--; sim.tapped.add(k.id); give([makeItem('fuel')]); break;
      case 'plate': c.plates++; c.hull = Math.min(100, c.hull + 15); break;
      case 'strip': c.bare = true; give([makeItem('scrap', 6), makeItem('cloth', 2)]); break;
    }
    sim.emit({ t: 'sound', id: job === 'fill' || job === 'siphon' ? 'pour' : 'hammer', x: p.x, z: p.z }); sim.noise(p.x, p.z, 10); this.mark(c);
  }

  // --- getting in and out ---
  enter(p: Player, c: Car): string | null {
    const no = this.riders(c).length ? null : this.fault(c); if (no) return no; const taken = new Set(this.riders(c).map(q => q.seat)); let s = 0; while (taken.has(s)) s++;
    if (s >= CAR.seats) return 'No room'; if (this.speed(c) > 3) return 'It is going too fast'; if (s === 0 && this.fault(c)) return this.fault(c);
    letGo(this.sim, p); if (c.alarm > 0) c.alarm = -1; this.wake(c); p.car = c.id; p.seat = s; p.ads = 0; p.reload = null; p.action = null; p.open = -1; p.climb = null; p.fallen = p.stumble = p.grabbed = 0; p.useT = -1; this.seat(p);
    if (!s) this.sim.emit({ t: 'sound', id: 'ignition', x: c.x, z: c.z }); this.sim.emit({ t: 'sound', id: 'cardoor', x: c.x, z: c.z }); return null;
  }
  /** Out of it. thrown: not by choice. */
  leave(p: Player, thrown = false) {
    const c = this.sim.cars[p.car]; p.car = -1; p.useT = -1; p.col.setEnabled(true); if (!c) return; const { sim } = this, v = this.speed(c), out = Math.sign(SEATS[p.seat][0]), m = c.m ?? c; p.seat = 0;
    const free = (x: number, z: number) => sim.nav.isOpen(x, z) && !sim.zombies.some(q => Math.hypot(q.x - x, q.z - z) < 0.5) && ![...sim.players.values()].some(q => q !== p && q.car < 0 && q.alive && Math.hypot(q.x - x, q.z - z) < 0.5) && sim.canSee(m.x, 1.3, m.z, x, 1.3, z);
    let to: { x: number; z: number } | null = null; for (const [u, w] of [[out, 0], [out, -1], [-out, 0], [-out, -1], [out, 1.4], [-out, 1.4], [0, -2.8], [0, 2.8]]) { const q = spot(m, u * 1.4, w); if (free(q.x, q.z)) { to = q; break; } }
    to ??= sim.openNear(m.x + 2.6 * Math.cos(m.yaw), m.z - 2.6 * Math.sin(m.yaw)); p.x = p.px = to.x; p.z = p.pz = to.z; p.vx = p.vz = p.speed = 0; p.body.setTranslation({ x: p.x, y: 0.9, z: p.z }, true);
    if (sim.auth) { sim.emit({ t: 'sound', id: 'cardoor', x: p.x, z: p.z }); if (v > 4) { p.fallen = 1.3; p.vx = (c.m?.vx ?? 0) * 0.4; p.vz = (c.m?.vz ?? 0) * 0.4; if (!thrown && p.alive) sim.hurtPlayer(p, (v - 3) * 3.2, 0.1, 0, 0, 'low'); } }
  }
  /** Put somebody where their seat is. */
  seat(p: Player) {
    const c = this.sim.cars[p.car]; if (!c) return; const m = c.m ?? c, [u, v] = seatOf(p), q = spot(m, u, v); p.x = q.x; p.z = q.z; if (p.col.isEnabled()) p.col.setEnabled(false); p.body.setNextKinematicTranslation({ x: p.x, y: 0.9, z: p.z });
    if (p.seat === 0 && !p.ads) { p.yaw = p.gunYaw = p.aimYaw = m.yaw; p.yawVel = 0; }
  }

  // --- driving ---
  /** One tick for the driver: their input, or nobody at the wheel. n: number of the input, so a replay meets the same things. */
  drive(c: Car, p: Player | null, inp: PlayerInput | null, dt: number) {
    const m = c.m; if (!m) return; const { sim } = this, n = p?.n ?? sim.tick, on = !!p && !this.fault(c), god = sim.dev.speed;
    m.px = m.x; m.pz = m.z; m.pyaw = m.yaw; const s = Math.sin(m.yaw), k = Math.cos(m.yaw), u = m.vx * s + m.vz * k;
    const fwd = inp ? -Math.sign(Math.abs(inp.mz) > 0.1 ? inp.mz : 0) : 0, side = inp ? -Math.sign(Math.abs(inp.mx) > 0.1 ? inp.mx : 0) : 0, hand = !!inp?.vault;
    // Pedals: S brakes first and backs up once stopped, W the other way about.
    let gas = 0, brake = 0; if (fwd > 0) { if (u < -0.8) brake = 1; else gas = on ? 1 : 0; } else if (fwd < 0) { if (u > 0.8) brake = 1; else gas = on ? -1 : 0; } if (!inp) brake = 0.25; // nobody in it
    m.gas = approach(m.gas, gas, dt * (gas ? 3.2 : 6)); m.brake = approach(m.brake, brake, dt * 7);
    // The wheel: full lock only when slow. Let go of it in a slide and it swings into the slide by itself.
    const v = Math.abs(u), most = Math.min(CAR.lock, Math.atan(2.7 * 8.6 / (v * v + 1)) + 0.07), slide = v > 4 ? clamp(Math.atan2(m.vx * k - m.vz * s, v), -0.5, 0.5) * 0.55 : 0, good = (i: number) => c.tires[i] === GOOD ? 1 : c.tires[i] === FLAT ? 0.5 : 0.2, pull = (good(1) + good(3) - good(0) - good(2)) * 0.05 * Math.min(1, v / 6), /* a flat drags its side back */ want = clamp(side * most + slide + pull, -CAR.lock, CAR.lock);
    m.steer = approach(m.steer, want, dt * (Math.abs(want) < Math.abs(m.steer) ? CAR.centre : CAR.turn));
    for (let i = 0; i < 2; i++) { this.roll(c, m, hand, dt / 2, god); this.touch(c, m, n, p); }
    m.body.setNextKinematicTranslation({ x: m.x, y: 0, z: m.z }); m.body.setNextKinematicRotation(turned(m.yaw));
    if (sim.auth) { if (p && !on && m.gas) m.gas = 0; if (on) this.burn(c, Math.hypot(m.vx, m.vz) * dt, dt); }
  }
  /** The tires, the engine and the ground, for a moment. */
  private roll(c: Car, m: Motion, hand: boolean, h: number, boost: number) {
    const { sim } = this, s = Math.sin(m.yaw), k = Math.cos(m.yaw), g = sim.groundAt(cellAt(m.x, m.z)), mu = CAR.grip * (HOLD[g] ?? 0.7) * gripAt(sim, m.x, m.z), M = CAR.mass + c.plates * 45, W = M * 9.81, L = CAR.front + CAR.rear;
    const u = m.vx * s + m.vz * k, v = m.vx * k - m.vz * s, T = c.tires.map(t => t === GOOD ? 1 : t === FLAT ? 0.5 : 0.3), gf = (T[0] + T[1]) / 2, gr = (T[2] + T[3]) / 2, bad = 4 - (T[0] + T[1] + T[2] + T[3]);
    const shift = clamp(M * m.lon * CAR.cg / L, -W * 0.25, W * 0.25), Nf = W * CAR.rear / L - shift, Nr = W * CAR.front / L + shift, sgn = Math.abs(u) < 0.02 ? 0 : Math.sign(u);
    // Along: the engine drives the front wheels; a tired one has less to give.
    const health = c.engine >= 100 ? 1 : 0.5 + 0.5 * c.engine / 100, top = CAR.top * (0.7 + 0.3 * health) * (1 - 0.09 * bad) * boost;
    let push = m.gas > 0 ? CAR.pull * boost * health * m.gas * Math.max(0, 1 - (Math.max(0, u) / top) ** 2.4) : m.gas < 0 ? CAR.pull * 0.7 * m.gas * Math.max(0, 1 - (Math.max(0, -u) / CAR.back) ** 2) : 0;
    push = clamp(push, -mu * gf * Nf * 0.95, mu * gf * Nf * 0.95);
    const stop = (x: number) => -sgn * Math.min(x, Math.abs(u) * M / h * 0.45); // never past a standstill
    const bf = stop(m.brake * CAR.brake * mu * gf * Nf), br = stop(m.brake * CAR.brake * 0.75 * mu * gr * Nr + (hand ? 0.55 * mu * Nr : 0)), roll = stop(M * ((DRAGS[g] ?? 0.4) + 0.55 * bad + (m.gas ? 0 : 0.6)) + 1.1 * u * u);
    // Across: each axle resists sliding sideways, up to what is left of its grip.
    const across = (vl: number, ul: number, N: number, hold: number, used: number) => { const lim = Math.sqrt(Math.max(0.04, 1 - (used / (hold * N + 1)) ** 2)) * hold * N, slip = Math.atan2(vl, Math.abs(ul) + 0.3); return -clamp(lim * Math.sin(1.45 * Math.atan(CAR.bite * slip)), -Math.abs(vl) * M / h * 0.24, Math.abs(vl) * M / h * 0.24); };
    const sd = Math.sin(m.steer), cd = Math.cos(m.steer), vf = v + CAR.front * m.w, vr = v - CAR.rear * m.w;
    const Ff = across(vf * cd - u * sd, u * cd + vf * sd, Nf, mu * gf, push + bf), Fr = across(vr, u, Nr, mu * gr * (hand ? 0.42 : 1), br);
    const Fu = (push + bf) * cd - Ff * sd + br + roll, Fv = Ff * cd + (push + bf) * sd + Fr;
    m.lon = Fu / M; m.vx += (Fu * s + Fv * k) / M * h; m.vz += (Fu * k - Fv * s) / M * h; m.w += (CAR.front * (Ff * cd + (push + bf) * sd) - CAR.rear * Fr) / CAR.inertia * h; m.w *= 1 - 0.35 * h;
    if (!m.gas && Math.hypot(m.vx, m.vz) < slow * 2 && Math.abs(m.w) < slow) { m.vx = m.vz = m.w = 0; }
    m.skid = approach(m.skid, clamp((Math.max(Math.abs(vr), Math.abs(vf * cd - u * sd)) - 1.6) / 3, 0, 1) || (Math.abs(u) > 2 && (hand || m.brake > 0.9) ? 0.7 : 0), h * 9);
    m.x += m.vx * h; m.z += m.vz * h; m.yaw = wrap(m.yaw + m.w * h);
  }
  /** How much a thing can take before it gives way: Infinity stops a car dead. soft: how much easier than a wall. */
  private tough(t: Tag): [hp: number, soft: number] {
    switch (t.kind) {
      case 'block': return [t.b.hp, 1]; case 'glass': return [2, 1]; case 'board': return [t.board.hp, 3]; case 'door': return [t.d.hp, 3.2]; case 'built': return [t.u.hp, t.u.kind === 'sandbag' ? 1.4 : 4];
      case 'prop': return t.p.kind === 'wreck' ? [Infinity, 1] : [1, 3]; default: return [Infinity, 1];
    }
  }
  /** Run into whatever is in the way: through it if it is weak enough, else bounce off. */
  private touch(c: Car, m: Motion, n: number, p: Player | null) {
    const { sim } = this, found: RAPIER.Collider[] = [], rot = turned(m.yaw), at = { x: m.x, y: Y, z: m.z };
    sim.world.intersectionsWithShape(at, rot, BOX, k => { found.push(k); return true; }, undefined, GROUPS.qBullet, m.col, m.body);
    for (const k of found) {
      const tag = sim.tags.get(k.handle); if (!tag) continue; const was = m.past.get(k.handle); if (was !== undefined && n > was && n < was + 45) continue;
      const q = k.contactShape(BOX, { x: m.x, y: Y, z: m.z }, turned(m.yaw), 0); if (!q || q.distance >= 0) continue;
      let nx = q.normal1.x, nz = q.normal1.z; const l = Math.hypot(nx, nz); if (l < 0.5) continue; nx /= l; nz /= l;
      const rx = clamp(q.point1.x - m.x, -2.4, 2.4), rz = clamp(q.point1.z - m.z, -2.4, 2.4), hit = -((m.vx + m.w * rz) * nx + (m.vz - m.w * rx) * nz), [hp, soft] = this.tough(tag), force = CAR.ram * soft * Math.max(0, hit) ** 2;
      if (hit > 1.5 && force >= hp) { // through it
        m.past.set(k.handle, n); if (m.past.size > 60) for (const [h, t] of m.past) if (n > t + 60) m.past.delete(h);
        const mass = tag.kind === 'prop' ? tag.p.col.mass() : 0, keep = Math.sqrt(Math.max(0.1, 1 - CAR.spend * hp / force)) * CAR.mass / (CAR.mass + mass), dv = hit * (1 - keep); m.vx += nx * dv; m.vz += nz * dv; m.w *= 0.97;
        if (sim.auth) this.out(() => { sim.shooter = p?.id ?? 0; this.smash(tag, force, -nx, -nz, hit); if (tag.kind === 'block' || tag.kind === 'door' || tag.kind === 'built') this.crash(c, hit * 0.55, q.point1.x, q.point1.z); sim.shooter = 0; });
        continue;
      }
      m.x -= nx * q.distance; m.z -= nz * q.distance; if (hit <= 0) continue;
      const arm = rz * nx - rx * nz, j = 1.12 * hit / (1 / CAR.mass + arm * arm / CAR.inertia), tx = -nz, tz = nx, vt = (m.vx + m.w * rz) * tx + (m.vz - m.w * rx) * tz, ta = rz * tx - rx * tz, jt = clamp(-vt / (1 / CAR.mass + ta * ta / CAR.inertia), -0.3 * j, 0.3 * j);
      m.vx += (nx * j + tx * jt) / CAR.mass; m.vz += (nz * j + tz * jt) / CAR.mass; m.w += (arm * j + ta * jt) / CAR.inertia;
      if (sim.auth && hit > 2) this.out(() => { sim.shooter = p?.id ?? 0; this.crash(c, hit, q.point1.x, q.point1.z); if (tag.kind === 'car') { sim.hitCar(tag.car); const o = sim.cars[tag.car]; if (o && hit > 4) this.hurt(o, hit * hit * 0.3); } else if (hit > 3 && hp < Infinity) this.smash(tag, force, -nx, -nz, hit); sim.shooter = 0; });
    }
  }
  /** Something the server decided while running a driver's input: tell the driver as well. */
  private out(f: () => void) { const { sim } = this, q = sim.quiet; sim.quiet = 0; f(); sim.quiet = q; }
  private smash(t: Tag, dmg: number, dx: number, dz: number, v: number) {
    const { st, builds } = this.sim;
    switch (t.kind) {
      case 'block': st.damageBlock(t.b, dmg, dx * v * 0.4, dz * v * 0.4); break; case 'glass': st.breakGlass(t.w, dx, dz); break; case 'board': st.damageBoard(t.w, t.board, dmg, dx, dz); break; case 'door': st.damageDoor(t.d, dmg, dx, dz); break;
      case 'built': builds.damage(t.u, dmg, dx, dz); break;
      case 'prop': if (t.p.alive) { const i = Math.min(12, v) * t.p.col.mass(); t.p.body.applyImpulse({ x: dx * i, y: i * 0.25, z: dz * i }, true); if (v > 4) this.sim.damageProp(t.p, v * 9, dx, dz); } break;
    }
  }
  /** A knock at this speed, there: noise, damage to the car, and to whoever sits in it. */
  private crash(c: Car, v: number, x: number, z: number) {
    const { sim } = this; if (v < 2 || !this.lately(c, v)) return; sim.emit({ t: 'crash', x, z, v }); sim.noise(x, z, 14 + v * 3.5);
    const d = Math.max(0, v - 3.2) ** 2 * 0.34, [u, w] = local(c.m ?? c, x, z); if (d > 0) this.hurt(c, d, w > 1);
    if (v > 6.5) for (let i = 0; i < 4; i++) if (c.tires[i] === GOOD && Math.hypot(WHEELS[i][0] - u, WHEELS[i][1] - w) < 1 && this.r.next() < (v - 6) * 0.045) this.pop(c, i);
    if (v > 7.5) { if (c.glass > 0 && this.r.next() < (v - 7) * 0.12) { c.glass = 0; sim.emit({ t: 'glass', x, y: 1.1, z, axis: 'x', len: 1.4, dx: 0, dz: 0 }); } for (const p of this.riders(c)) sim.hurtPlayer(p, (v - 7) * 3.4, 0.05, 0, 0, 'wBody'); }
  }
  /** One crash is many bricks: only the hardest knock of the last moment counts. */
  private lately(c: Car, v: number) { const l = this.last.get(c.id), t = this.sim.tick; if (l && t - l.t < 15 && v < l.v * 1.4) return false; this.last.set(c.id, { t, v }); return true; }
  private last = new Map<number, { t: number; v: number }>();
  /** Wear and tear. front: the engine takes some of it. */
  hurt(c: Car, dmg: number, front = false, owner = 0) {
    if (this.gone(c) || !this.sim.auth || dmg <= 0) return; dmg *= 1 - CAR.plate * c.plates; const was = c.hull; c.hull = Math.max(0, c.hull - dmg); if (front) c.engine = Math.max(0, c.engine - dmg * 0.45); this.mark(c);
    if (was > 0 && c.hull <= 0) { c.engine = 0; for (const p of this.riders(c)) this.sim.emit({ t: 'msg', p: p.id, text: 'It’s on fire. Get out!' }); this.sim.wrecks.light(this.tank(c), owner, true); }
  }
  pop(c: Car, i: number) { if (c.tires[i] !== GOOD) return; c.tires[i] = FLAT; this.mark(c); const q = spot(c.m ?? c, ...WHEELS[i]); this.sim.emit({ t: 'sound', id: 'pop', x: q.x, z: q.z }); for (const p of this.riders(c)) this.sim.emit({ t: 'msg', p: p.id, text: 'Flat tire' }); }
  /** A bullet hit it there. */
  shot(c: Car, x: number, y: number, z: number, dmg: number) {
    const [u, v] = local(c.m ?? c, x, z); if (this.gone(c)) return;
    if (y < 0.7) for (let i = 0; i < 4; i++) if (Math.abs(u - WHEELS[i][0]) < 0.3 && Math.abs(v - WHEELS[i][1]) < 0.36) { this.pop(c, i); return; }
    if (y > 0.95 && Math.abs(v + 0.25) < 1.2 && c.glass > 0) { c.glass = Math.max(0, c.glass - dmg); this.mark(c); }
    this.hurt(c, dmg * 0.09, v > 1);
  }
  private burn(c: Car, dist: number, dt: number) {
    const k = this.tank(c), was = Math.ceil(this.fuel(c) * 20); c.burnt += dist / CAR.range + CAR.idle / 60 * dt; if (c.burnt >= 1) { c.burnt -= 1; k.left = Math.max(0, k.left - 1); this.sim.tapped.add(k.id); }
    if (k.left <= 0) c.burnt = 0; if (Math.ceil(this.fuel(c) * 20) !== was) this.mark(c);
    if (!k.left) for (const p of this.riders(c)) this.sim.emit({ t: 'msg', p: p.id, text: 'Out of fuel' });
  }

  // --- riding ---
  /** A tick in a seat. act: the ordinary player code, for whoever has their hands free. */
  ride(p: Player, inp: PlayerInput, dt: number, act: (i: PlayerInput) => void) {
    const { sim } = this, c = sim.cars[p.car], L = p.last, hit = (k: 'use' | 'light') => inp[k] && !L[k]; if (!c) { p.car = -1; return; }
    const wheel = p.seat === 0, g = p.guns[p.cur], ads = inp.ads && (!wheel || !!g?.def.side); if (wheel) this.drive(c, p, p.ads > 0.05 ? { ...inp, mx: 0 } : inp, dt); // at the wheel you lean out with a pistol only, and cannot steer meanwhile
    const i: PlayerInput = { ...inp, ads, mx: 0, mz: 0, sprint: false, crouch: true, prone: false, slow: false, vault: false, use: false, lean: 0, light: wheel ? L.light : inp.light };
    if (wheel) Object.assign(i, { shove: L.shove, nade: L.nade, lure: L.lure, cmds: undefined });
    // Out of your own window: ahead, behind and your side, but not across the car.
    const m = c.m ?? c, side = Math.sign(seatOf(p)[0]), across = (yaw: number, by: number) => { const a = wrap(yaw - m.yaw) * side; return a < -by && a > by - Math.PI ? a : 0; }, aim = (yaw: number, d: number) => { i.ax = p.x + Math.sin(yaw) * d; i.az = p.z + Math.cos(yaw) * d; };
    const over = across(Math.atan2(inp.ax - p.x, inp.az - p.z), LEAN.over), armed = !!g, no = wheel && g && !g.def.side ? `Only a pistol or a sawn-off works from the driver's seat${p.guns[2] ? ': press 3' : ''}` : !ads ? 'Aim to lean out of the window, then shoot' : over || across(p.gunYaw, LEAN.over + 0.12) ? 'The car is in the way' : '';
    if (wheel && !ads) aim(m.yaw, 8); else if (ads && over) aim(m.yaw + (over > -Math.PI / 2 ? -LEAN.over : LEAN.over - Math.PI) * side, Math.hypot(inp.ax - p.x, inp.az - p.z));
    if (armed ? no || p.ads < LEAN.ready : wheel) i.fire = false; if (armed && no && (inp.fire && !L.fire || inp.ads && !L.ads && !ads) && sim.auth) this.out(() => sim.emit({ t: 'msg', p: p.id, text: no }));
    this.seat(p); p.vx = p.vz = 0; act(i); if (!p.alive || p.car < 0) return;
    this.seat(p); p.speed = this.speed(c) * LEAN.shaky[wheel ? 0 : 1]; p.last = { ...inp, fire: no ? inp.fire : i.fire }; p.useT = 0; p.high = 0; // a click while still climbing out counts once you are there
    if (!sim.auth) return;
    this.out(() => { if (wheel && hit('light') && c.battery) { c.lights = !c.lights; this.mark(c); sim.emit({ t: 'sound', id: 'click', x: p.x, z: p.z }); } if (c.m && wheel) { if (inp.shove && !c.m.horn) sim.emit({ t: 'sound', id: 'horn', x: c.x, z: c.z }); c.m.horn = inp.shove; } if (hit('use')) this.leave(p); });
  }
  /** After everyone has moved: cars nobody drives roll on, the living and the dead get run over, and a stopped, empty car is parked. */
  update(dt: number) {
    const { sim } = this; if (!sim.auth) return;
    for (const p of sim.players.values()) if (p.car >= 0 && (p.down > 0 || !p.alive)) this.leave(p);
    for (const c of [...this.live]) {
      const m = c.m!, at = this.driver(c); if (!at) this.drive(c, null, null, dt); else if (at.away) m.gas = 0; this.put(c, m.x, m.z, m.yaw); const v = Math.hypot(m.vx, m.vz);
      this.strike(c, m, v, at); this.wheels(c, m, v);
      if (at && !this.fault(c) && (sim.tick + c.id) % 20 === 0) sim.noise(m.x, m.z, CAR.noise[0] + (CAR.noise[1] - CAR.noise[0]) * Math.min(1, v / 18 + Math.abs(m.gas) * 0.25)); if (m.horn && sim.tick % 20 === 0) sim.noise(m.x, m.z, CAR.horn);
      m.still = v < slow * 2 && !this.riders(c).length ? m.still + dt : 0; if (m.still > 0.4) this.park(c);
    }
    for (const c of this.live) for (const p of this.riders(c)) this.seat(p);
  }
  /** Spikes under the wheels, wire round them. */
  private wheels(c: Car, m: Motion, v: number) {
    if (v < 1) return; const { sim } = this; for (let i = 0; i < 4; i++) { const q = spot(m, ...WHEELS[i]), b = sim.builds.at.get(cellAt(q.x, q.z)); if (!b || (b.kind !== 'spikes' && b.kind !== 'wire' && b.kind !== 'cans')) continue; if (b.kind === 'spikes') this.pop(c, i); else if (b.kind === 'wire') { m.vx *= 0.985; m.vz *= 0.985; if (this.r.next() < 0.02) this.pop(c, i); } sim.builds.damage(b, 26); }
  }
  private strike(c: Car, m: Motion, v: number, by: Player | null) {
    const { sim } = this; if (v < 0.4) return; const dir = new Vector3();
    const near = (x: number, z: number, r: number) => { const [a, b] = local(m, x, z); return Math.abs(a) < CAR.half[0] + r && Math.abs(b) < CAR.half[1] + r ? [a, b] : null; };
    for (const z of [...sim.zombies]) {
      if (level(z.x) || z.high > 1.2 || Math.abs(z.x - m.x) > 3.2 || Math.abs(z.z - m.z) > 3.2) continue; const q = near(z.x, z.z, 0.42); if (!q) continue;
      const p = spot({ x: 0, z: 0, yaw: m.yaw }, q[0], q[1]), sx = m.vx + m.w * p.z, sz = m.vz - m.w * p.x, l = Math.hypot(p.x, p.z) + 0.01, s = Math.hypot(sx, sz), into = (sx * p.x + sz * p.z) / l; if (into < 0.6) continue;
      const kg = isBig(z.type) ? 230 : 75, last = m.hit.get(z.id) ?? -999; if (s < 2.6) { const k = 1 - kg / CAR.mass * dt60 * 6; m.vx *= k; m.vz *= k; continue; } // too slow to do more than shove it
      if (sim.tick - last < 24) continue; m.hit.set(z.id, sim.tick); if (m.hit.size > 80) for (const [i, t] of m.hit) if (sim.tick - t > 60) m.hit.delete(i);
      const f = CAR.mass / (CAR.mass + kg * 1.6); m.vx *= f; m.vz *= f; m.w += (q[0] > 0 ? 1 : -1) * -0.04 * s * kg / 75 * 0.3; dir.set(sx / s, 0.35, sz / s); sim.shooter = by?.id ?? 0;
      sim.emit({ t: 'sound', id: 'thump', x: z.x, z: z.z }); this.hurt(c, s * s * kg / 75 * 0.011, q[1] > 1.2, by?.id);
      const dmg = s * s * 1.55 * (z.crawl ? 1.5 : 1); damageZombie(sim, z, z.crawl ? P.chest : P.pelvis, dmg, dir, 45 * s, false); if (z.alive) { staggerZombie(z, isBig(z.type) ? 0.5 : 1.6, dir.x * s * kg * 0.9, dir.z * s * kg * 0.9); if (z.alive && s > 6) { damageZombie(sim, z, this.r.next() < 0.5 ? P.shinL : P.shinR, dmg, dir, 45 * s, false); } } sim.shooter = 0;
    }
    if (v > 2.5) for (const o of sim.players.values()) if (o.car < 0 && o.alive && !level(o.x) && o.high < 1.2) { const q = near(o.x, o.z, 0.35); if (!q || sim.tick - (m.hit.get(-o.id) ?? -999) < 40) continue; m.hit.set(-o.id, sim.tick); o.fallen = Math.max(o.fallen, 1.2); sim.hurtPlayer(o, (v - 2) * 2.6, 0.1, m.vx / v, m.vz / v, 'low'); }
  }
  /** Is this zombie at a car with this person in it? Metres between them as it sees it. */
  reach(p: Player, x: number, z: number) { const c = this.sim.cars[p.car]; return c ? this.side(c.m ? { ...c, x: c.m.x, z: c.m.z, yaw: c.m.yaw } : c, x, z) + 0.12 : 1e9; }
  /** A blow at somebody inside: the glass first, then they can get at you. Plates over the doors keep some of it out. */
  claw(p: Player, z: Zombie, dmg: number) {
    const { sim } = this, c = sim.cars[p.car]; if (!c) return; sim.emit({ t: 'bash', x: z.x, z: z.z, mat: 'metal' }); this.hurt(c, dmg * 0.16 * (isBig(z.type) ? 2.2 : 1));
    const out = p.ads > 0.5 && Math.hypot(z.x - p.x, z.z - p.z) < 1.5; // hanging out of the window, neither glass nor plates are in the way
    if (!out && c.glass > 0) { c.glass = Math.max(0, c.glass - dmg * 0.5 * (1 - CAR.plate * c.plates)); this.mark(c); if (c.glass <= 0) sim.emit({ t: 'glass', x: p.x, y: 1.1, z: p.z, axis: 'x', len: 1.4, dx: 0, dz: 0 }); return; }
    if (out || this.r.next() > c.plates * 0.17) sim.hurtPlayer(p, dmg * 0.5, 0.12, 0, 0, 'bite');
  }

  // --- co-op ---
  wire = (id: number): WireCar => { const c = this.sim.cars[id], m = c.m ?? c; return [id, m.x, m.z, m.yaw, Math.round(c.engine), c.battery ? 1 : 0, c.tires.reduce((s, t, i) => s | t << (i * 2), 0), Math.round(c.hull), Math.round(c.glass), c.plates, this.tank(c).left, Math.round(c.burnt * 100) / 100, (c.dead ? 1 : 0) | (c.bare ? 2 : 0) | (c.lights ? 4 : 0) | (c.m ? 8 : 0), c.trunk]; };
  /** The server's word on a car. */
  sync(w: WireCar) {
    const c = this.sim.cars[w[0]]; if (!c) return; const [, x, z, yaw, engine, battery, tires, hull, glass, plates, left, burnt, f, trunk] = w, live = !!(f & 8);
    Object.assign(c, { engine, battery: !!battery, tires: [0, 1, 2, 3].map(i => tires >> (i * 2) & 3), hull, glass, plates, burnt, dead: !!(f & 1), bare: !!(f & 2), lights: !!(f & 4), trunk }); this.tank(c).left = left; this.known.add(c.id);
    if (this.gone(c)) return; if (live && !c.m) { if (Math.hypot(x - c.x, z - c.z) > 0.05) { this.sim.stream.take(c.x, c.z, s => s.kind === 'car' && s.ref === c.id); this.put(c, x, z, yaw); } this.wake(c); }
    else if (!live) { if (c.m) { Object.assign(c.m, { x, z, yaw }); this.park(c); } else if (Math.hypot(x - c.x, z - c.z) > 0.01 || Math.abs(wrap(yaw - c.yaw)) > 0.01) { this.sim.stream.take(c.x, c.z, s => s.kind === 'car' && s.ref === c.id); this.put(c, x, z, yaw); this.solid(c); } else this.put(c, x, z, yaw); }
  }
  /** Browser: show a car where it was at the moment on screen. */
  show(c: Car, v: number[]) { const m = c.m; if (!m) return; m.px = m.x; m.pz = m.z; m.pyaw = m.yaw; MOVE.forEach((k, i) => { m[k] = v[i]; }); if (Math.hypot(m.x - m.px, m.z - m.pz) > 3) { m.px = m.x; m.pz = m.z; m.pyaw = m.yaw; } this.place(c); }
  place(c: Car) { const m = c.m!; m.body.setNextKinematicTranslation({ x: m.x, y: 0, z: m.z }); m.body.setNextKinematicRotation(turned(m.yaw)); this.put(c, m.x, m.z, m.yaw); }

  // --- dev tools ---
  /** The nearest one within reach that has not blown up. */
  near(x: number, z: number, far = 12, ok: (c: Car) => boolean = () => true) { let best: Car | null = null, bd = far; for (const c of this.sim.cars) { if (this.gone(c) || !ok(c)) continue; const d = Math.hypot(c.x - flat(x), c.z - z); if (d < bd) { bd = d; best = c; } } return best; }
  /** Make a car what you want it to be. */
  mend(c: Car, how: 'good' | 'broken' | 'dead') {
    const k = this.tank(c); c.dead = how === 'dead'; c.bare = false; c.engine = how === 'good' ? 100 : how === 'broken' ? 10 : 0; c.battery = how === 'good'; c.tires = how === 'good' ? [2, 2, 2, 2] : [2, 1, 2, 0]; c.hull = how === 'good' ? 100 : 55; c.glass = how === 'dead' ? 0 : 100; c.plates = 0; c.burnt = 0; k.left = how === 'good' ? CAR.tank : 0; this.sim.tapped.add(k.id); this.mark(c);
  }
  /** Put an existing car somewhere else. */
  bring(c: Car, x: number, z: number, yaw: number) { if (c.m) return; this.sim.stream.take(c.x, c.z, s => s.kind === 'car' && s.ref === c.id); this.put(c, x, z, yaw); this.solid(c); this.mark(c); }
  changed(c: Car) { this.mark(c); }
}
const dt60 = 1 / 60;
