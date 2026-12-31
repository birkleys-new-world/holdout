// Cars and gas pumps going up: blown by a blast nearby, or cooked by a fire. A blown car turns into a loose wreck that flies,
// flips and comes to rest, and is an obstacle again from then on. The server decides it all; clients are told what is blown
// and get the wreck like any other piece of furniture that moves.
import { dousingAt } from './exposure.ts';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { P } from './rig.ts';
import { Rng } from './rng.ts';
import { PROPS, type Prop, type Sim, type Tank } from './sim.ts';
import { cellAt, cellX, cellZ } from './structures.ts';
import { damageZombie } from './zombies.ts';

export const WRECK = {
  /** Blast damage at its side that sets one off (a frag grenade within about 3 m). */
  car: 170, pump: 125,
  /** Seconds in a fire: until it burns by itself, and until it blows. dry: a car with no fuel in it only burns out. */
  catches: 3, heat: { car: 11, pump: 7, dry: 16 }, /** black smoke this long before it goes */ warn: 4,
  /** The explosion of a car with fuel in it and of a pump, and how far each throws burning fuel. */
  boom: { car: { r: 6, dmg: 280, fuel: 2.4 }, pump: { r: 9, dmg: 380, fuel: 3.2 } },
  /** Metres a second: thrown up by its own fuel, by a grenade alone, or not at all when it just burns out. */
  up: { fuel: [6, 7.6], blast: [3.2, 4.2] } as Record<'fuel' | 'blast', [number, number]>, along: [1.2, 3.2] as [number, number],
  burn: 16, hit: { zombie: 170, player: 35, speed: 2.5 },
};
interface Due { id: number; t: number; x: number; z: number; owner: number }

export class Wrecks {
  sim: Sim; /** Cars and pumps that are no more, by tank. */ blown = new Set<number>(); /** About to go: these pour out black smoke. */ hot = new Set<number>();
  private heat = new Map<number, { t: number; owner: number }>(); private due: Due[] = []; private r = new Rng(99);
  constructor(sim: Sim) { this.sim = sim; }

  /** Metres from a point to its side. */
  side(k: Tank, x: number, z: number) {
    const s = Math.sin(k.yaw), c = Math.cos(k.yaw), dx = x - k.x, dz = z - k.z;
    return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - k.h[0]), Math.max(0, Math.abs(dx * s + dz * c) - k.h[1]));
  }
  /** An explosion went off here. */
  blast(x: number, y: number, z: number, r: number, dmg: number, owner: number) {
    for (const k of this.sim.tanks) {
      if (this.blown.has(k.id) || Math.abs(k.x - x) > r + 2.5 || Math.abs(k.z - z) > r + 2.5) continue;
      if (dmg * (1 - this.side(k, x, z) / r) < (k.car ? WRECK.car : WRECK.pump) || !this.sim.canSee(x, y + 0.4, z, k.x, 1, k.z)) continue;
      if (!this.due.some(d => d.id === k.id)) this.due.push({ id: k.id, t: this.r.range(0.06, 0.4), x, z, owner });
    }
  }
  /** Up it goes. x, z: where whatever did it was. */
  blow(k: Tank, x: number, z: number, owner = 0, thrown = true) {
    if (!this.sim.auth || this.blown.has(k.id)) return;
    const { sim, r } = this, fuel = k.left > 0, b = k.car ? WRECK.boom.car : WRECK.boom.pump; this.remove(k.id);
    if (fuel) { sim.explode(k.x, 0.6, k.z, b.r, b.dmg, owner, true); sim.fire.splash(k.x, k.z, b.fuel, owner); }
    else if (thrown) { sim.emit({ t: 'break', x: k.x, y: 0.7, z: k.z, mat: 'metal', size: 1.6 }); sim.noise(k.x, k.z, 25); }
    if (fuel || thrown) for (let i = 0; i < 9; i++) sim.spawnDebris(k.x + r.range(-0.7, 0.7), r.range(0.6, 1.4), k.z + r.range(-0.7, 0.7), r.range(0.08, 0.3), 0.02, r.range(0.06, 0.25), 'metal', r.range(-5, 5), r.range(3, fuel ? 9 : 5), r.range(-5, 5), r.range(0, 3));
    if (!k.car) return;
    const st = { kind: 'wreck' as const, x: k.x, y: 0.58, z: k.z, q: { x: 0, y: Math.sin(k.yaw / 2), z: 0, w: Math.cos(k.yaw / 2) }, hp: -1 }, chunk = sim.stream.at(k.x, k.z);
    if (!chunk.active) { st.y = 0.5; chunk.props.push(st); return; } // nobody near enough to see it fly
    const p = sim.spawnProp(st); p.burn = fuel ? WRECK.burn : thrown ? 0 : WRECK.burn / 2; p.life = p.still = 0;
    if (!fuel && !thrown) return;
    let dx = k.x - x, dz = k.z - z; const l = Math.hypot(dx, dz); if (l < 0.3) { const a = r.range(0, 6.283); dx = Math.sin(a); dz = Math.cos(a); } else { dx /= l; dz /= l; }
    this.toss(p, dx * r.range(...WRECK.along), r.range(...WRECK.up[fuel ? 'fuel' : 'blast']), dz * r.range(...WRECK.along), fuel ? 1 : 0.5);
  }
  /** Throw a wreck: mostly rolling over its side, now and then nose over tail. */
  private toss(p: Prop, vx: number, vy: number, vz: number, k: number) {
    const { r } = this, q = p.body.rotation(), s = 2 * (q.x * q.z + q.w * q.y), c = 1 - 2 * (q.x * q.x + q.y * q.y), over = r.sign() * r.range(2.4, 4.6) * k, tail = r.range(-1.3, 1.3) * k;
    p.body.setLinvel({ x: vx, y: vy, z: vz }, true); p.body.setAngvel({ x: s * over + c * tail, y: r.range(-1, 1) * k, z: c * over - s * tail }, true);
    p.life = p.still = 0; p.hits = new Set();
  }
  /** Hit by another blast: loose again. k: 0 to 1, how hard. */
  kick(p: Prop, x: number, z: number, k: number) {
    if (k <= 0.15) return; this.free(p); const t = p.body.translation(), l = Math.hypot(t.x - x, t.z - z) + 0.1, v = 3.2 * k;
    p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); this.toss(p, (t.x - x) / l * v, 5 * k, (t.z - z) / l * v, k * 0.8);
  }
  /** Take the car or pump out of the world. Runs on clients too. */
  remove(id: number) {
    const { sim } = this, k = sim.tanks[id]; if (!k || this.blown.has(id)) return;
    this.blown.add(id); this.heat.delete(id); this.hot.delete(id); k.left = 0;
    if (k.car) { const c = sim.cars[k.ref]; c.alarm = -1; sim.garage.blown(c); sim.stream.take(k.x, k.z, s => s.kind === 'car' && s.ref === k.ref); }
    else if (sim.stream.take(k.x, k.z, s => s.look === 'pump' && Math.hypot(s.x - k.x, s.z - k.z) < 0.1)) sim.stream.addSolid({ x: k.x, z: k.z, yaw: k.yaw, mat: 'metal', kind: 'static', boxes: [[0.3, 0.2, 0.5, 0.2]], look: 'stump' });
    sim.emit({ t: 'wrecked', id });
  }

  /** Once a second while something burns: cars and pumps in it get hotter, catch fire themselves, and go up. */
  warm(s: number) {
    const { sim } = this, F = sim.fire; if (!F.flames.size && !this.heat.size) return;
    for (const k of sim.tanks) {
      if (this.blown.has(k.id)) continue; let f = null;
      for (const o of F.flames.values()) if (Math.abs(o.x - k.x) < 3.2 && Math.abs(o.z - k.z) < 3.2 && this.side(k, o.x, o.z) < 0.6) { f = o; break; }
      const h = this.heat.get(k.id), done = k.car && !sim.cars[k.ref].hull; /* its engine is on fire */ if (!f && !done) { if (h && (h.t -= s * 0.5) <= 0) this.heat.delete(k.id); this.hot.delete(k.id); continue; }
      const n = h ?? { t: 0, owner: f?.owner ?? 0 }, end = !k.left ? WRECK.heat.dry : k.car ? WRECK.heat.car : WRECK.heat.pump; if (!h) this.heat.set(k.id, n);
      n.t += s; if (f?.owner) n.owner = f.owner;
      if (n.t >= WRECK.catches && (sim.indoors(k.x, k.z) || dousingAt(sim, k.x, k.z) <= 0.3)) for (let i = 0; i < 3; i++) this.alight(k.x, k.z, k.yaw, k.h[0] - 0.3, k.h[1] - 0.3, n.owner);
      if (k.left && n.t >= end - WRECK.warn && !this.hot.has(k.id)) { this.hot.add(k.id); sim.emit({ t: 'sound', id: 'strain', x: k.x, z: k.z }); }
      if (n.t >= end) this.due.push({ id: k.id, t: this.r.range(0, 0.8), x: k.x, z: k.z, owner: n.owner });
    }
  }
  /** One flame somewhere on a thing this size. */
  private alight(x: number, z: number, yaw: number, hx: number, hz: number, owner: number) {
    const u = this.r.range(-hx, hx), v = this.r.range(-hz, hz), s = Math.sin(yaw), c = Math.cos(yaw);
    this.sim.fire.kindle(cellAt(x + u * c + v * s, z - u * s + v * c), this.r.range(3, 5), owner);
  }
  /** Set the nearest one alight, as if a fire had been at it for a while. */
  light(k: Tank, owner = 0, late = false) { this.heat.set(k.id, { t: late ? (k.car ? WRECK.heat.car : WRECK.heat.pump) - WRECK.warn : WRECK.catches, owner }); for (let i = 0; i < 8; i++) this.alight(k.x, k.z, k.yaw, k.h[0] - 0.3, k.h[1] - 0.3, owner); }
  cool() { this.heat.clear(); this.hot.clear(); for (const p of this.sim.props) p.burn = 0; }

  update(dt: number) {
    const { sim } = this; if (!sim.auth) return;
    for (let i = this.due.length - 1; i >= 0; i--) { const d = this.due[i]; if ((d.t -= dt) > 0) continue; this.due.splice(i, 1); const k = sim.tanks[d.id]; this.blow(k, d.x, d.z, d.owner, k.left > 0 || Math.hypot(d.x - k.x, d.z - k.z) > 0.01); }
    for (const p of sim.props) {
      if (p.kind !== 'wreck') continue;
      const t = p.body.translation(), q = p.body.rotation(), yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
      if (p.burn) { p.burn = Math.max(0, p.burn - dt * (sim.indoors(t.x, t.z) ? 1 : 1 + 3 * dousingAt(sim, t.x, t.z))); if ((sim.tick + p.id) % 30 === 0 && t.y < 1.1) for (let i = 0; i < 2; i++) this.alight(t.x, t.z, yaw, 0.6, 1.7, 0); }
      if (p.cells) continue; // at rest
      const v = p.body.linvel(), w = p.body.angvel(), speed = Math.hypot(v.x, v.y, v.z); p.life = (p.life ?? 0) + dt;
      p.still = speed < 0.15 && Math.hypot(w.x, w.y, w.z) < 0.15 ? (p.still ?? 0) + dt : 0;
      if (speed > WRECK.hit.speed) this.strike(p, t, yaw, v, speed);
      if (p.still > 0.3 || p.life > 9) this.rest(p);
    }
  }
  /** Whoever a flying wreck runs into, once each. */
  private strike(p: Prop, t: { x: number; y: number; z: number }, yaw: number, v: { x: number; y: number; z: number }, speed: number) {
    if (t.y > 2.3) return; const { sim } = this, s = Math.sin(yaw), c = Math.cos(yaw), hits = p.hits ??= new Set();
    const under = (o: { x: number; z: number }) => { const dx = o.x - t.x, dz = o.z - t.z; return Math.abs(dx * c - dz * s) < 1.15 && Math.abs(dx * s + dz * c) < 2.35; };
    for (const z of [...sim.zombies]) if (!hits.has(z.id) && under(z)) { hits.add(z.id); damageZombie(sim, z, P.chest, WRECK.hit.zombie, new Vector3(v.x / speed, 0.4, v.z / speed), 300, true); }
    for (const o of sim.players.values()) if (!hits.has(-o.id) && under(o)) { hits.add(-o.id); sim.hurtPlayer(o, WRECK.hit.player, 0.3, v.x / speed, v.z / speed, 'blast'); }
  }
  /** Come to rest: fixed to the spot, and in the way of whoever walks here. */
  private rest(p: Prop) {
    const { sim } = this, t = p.body.translation(), h = PROPS.wreck.h, a = new Vector3(), q = p.body.rotation(), cells = new Set<number>();
    for (let u = -1; u <= 1; u += 0.25) for (let v = -1; v <= 1; v += 0.125) for (const w of [-1, 1]) { a.set(u * h[0], w * h[1], v * h[2]).applyQuaternion(q as never); cells.add(cellAt(t.x + a.x, t.z + a.z)); }
    for (const o of sim.players.values()) if (o.alive && [...cells].some(c => Math.hypot(cellX(c) - o.x, cellZ(c) - o.z) < 0.45)) return; // not on top of somebody
    p.body.setBodyType(RAPIER.RigidBodyType.Fixed, false); p.cells = [...cells].filter(c => !sim.st.solid.has(c)); for (const c of p.cells) sim.st.solid.add(c); sim.nav.touch(p.cells);
  }
  /** Moved or taken away: the ground is clear again. */
  free(p: Prop) { if (!p.cells) return; for (const c of p.cells) this.sim.st.solid.delete(c); this.sim.nav.touch(p.cells); p.cells = undefined; }
}
