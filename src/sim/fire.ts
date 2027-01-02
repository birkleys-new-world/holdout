// Fire: what burns, how it spreads from cell to cell, what it does to walls and bodies, and how it goes out.
// The server decides all of it. Co-op clients are told which cells burn, and only draw them.
import { dousingAt } from './exposure.ts';
import { STRIDE, type Mat } from './config.ts';
import { clamp, Rng } from './rng.ts';
import type { Prop, Sim } from './sim.ts';
import { BOARD_HP, cellAt, cellX, cellZ, type Door, type Window } from './structures.ts';
import { GROUND } from './worldgen.ts';
import { burnZombie, type Zombie } from './zombies.ts';
import { isWater } from './water.ts';

/** Seconds a cell of each kind burns, and how readily it catches from the cell beside it (per try, five tries a second over four sides). */
export const FIRE = {
  most: 240,                       // cells alight at once; nothing new catches beyond that
  pool: [8, 12] as [number, number], splash: 1.7, // burning fuel, and how far a molotov throws it
  grass: { secs: 5, chance: 0.7 }, creep: 8,      // creep: how many cells dry grass carries a fire before it dies out
  fields: 420,                     // the same, when it is a field burning
  field: 3, // how many times faster a field burns than a meadow
  floor: { secs: 14, chance: 0.12 }, wood: { secs: 22, chance: 0.22 }, siding: { secs: 30, chance: 0.1 }, furniture: { secs: 14, chance: 0.35 },
  // Damage a second. Doors and planks take about this many seconds to burn through, however many are nailed up.
  wall: 4, planks: 24, door: 20, metal: 60,
  /** People: damage a second, how long clothes stay alight, and how much faster lying down puts them out. */
  player: 9, clothes: 3.5, roll: 5,
  /** Zombies: damage a second, seconds alight, how often one sets its spot or a neighbour alight (per half second). */
  zombie: 20, body: 6.6 /* enough to finish a walker */, drop: 0.2, touch: 0.25,
  rain: 6, damp: 10,               // how much faster rain puts out open fires; seconds a beaten-out spot won't catch again
  beat: 1.25, seen: 6,             // metres one swing reaches; metres around a fire where zombies see you as if lit
  noise: 22,                       // a big fire draws the ones who have nobody to chase
};
export const BURN = { out: 0, pool: 1, grass: 2, floor: 3, wood: 4 } as const;
export type BurnKind = 1 | 2 | 3 | 4;
export interface Flame { c: number; x: number; z: number; kind: BurnKind; secs: number; age: number; left: number; owner: number; hits: number }

const SIDES = [1, -1, STRIDE, -STRIDE], WOODEN = new Set<Mat>(['wood', 'siding']);
const HALF_STEP = 30, STEP = 12; // ticks

export class Fire {
  sim: Sim; flames = new Map<number, Flame>();
  /** Ground that has burnt and won't again, and the same in order, for drawing. */
  burnt = new Set<number>(); ash: number[] = [];
  /** Changed since the server last told its clients: the kind now burning there, 0 burnt out, -1 put out. */
  moved = new Map<number, number>();
  private wet = new Map<number, number>(); private r = new Rng(77); private n = 0; private things = new Map<number, Prop>();
  constructor(sim: Sim) { this.sim = sim; }

  /** What there is to burn in a cell, from walls down to the ground. */
  private fuel(c: number): { kind: BurnKind; secs: number; chance: number; /** a crop: fire runs through all of it, however far */ crop?: boolean } | null {
    const { st, builds } = this.sim, u = builds.at.get(c);
    if (builds.bag(c)) return null;
    if (u?.kind === 'spikes') return { kind: BURN.wood, ...FIRE.wood };
    const w = st.windowAt.get(c), col = st.cells.get(c), wall = col?.[0] ?? col?.[1]; // not the bit over a doorway
    if (w?.boards.some(b => b.alive && !b.metal)) return { kind: BURN.wood, ...FIRE.wood };
    if (wall) return WOODEN.has(wall.mat) ? { kind: BURN.wood, ...(wall.mat === 'wood' ? FIRE.wood : FIRE.siding) } : null;
    const d = st.doorAt.get(c);
    if (d?.alive) { if (burns(d)) return { kind: BURN.wood, ...FIRE.wood }; if (d.target === 0) return null; }
    const p = this.things.get(c); if (p) return ['toilet', 'basin', 'bath'].includes(p.kind) ? null : { kind: BURN.wood, ...FIRE.furniture };
    if (st.solid.has(c)) return null;
    if (this.burnt.has(c)) return null;
    const v = this.sim.plants.fuel(c); if (v) return { kind: BURN.grass, ...v, crop: true }; if (v === null) return null; // stubble makes a firebreak
    const g = this.sim.groundAt(c);
    if (g === GROUND.wood) return { kind: BURN.floor, ...FIRE.floor };
    return dry(g, c) ? { kind: BURN.grass, ...FIRE.grass } : null;
  }
  private light(c: number, kind: BurnKind, secs: number, owner: number, left: number) {
    this.flames.set(c, { c, x: cellX(c), z: cellZ(c), kind, secs, age: 0, left, owner, hits: 0 }); this.moved.set(c, kind);
  }
  /** Set light to whatever is in a cell. False if nothing there burns. */
  catch(c: number, owner = 0, left = FIRE.creep) {
    if (this.flames.has(c) || this.flames.size >= FIRE.fields || (this.wet.get(c) ?? 0) > this.sim.time) return false;
    const f = this.fuel(c); if (!f || (!f.crop && this.flames.size >= FIRE.most) || (f.kind === BURN.grass && !f.crop && left <= 0)) return false;
    this.light(c, f.kind, f.secs * this.r.range(0.8, 1.25), owner, f.crop ? FIRE.creep : left); return true;
  }
  /** Keep a car or a wreck burning: a flame on it for a while, unless someone just beat it out. */
  kindle(c: number, secs: number, owner = 0) { if (!this.flames.has(c) && this.flames.size < FIRE.most * 1.25 && (this.wet.get(c) ?? 0) <= this.sim.time) this.light(c, BURN.pool, secs, owner, FIRE.creep); }
  /** Burning fuel over the ground: it burns on anything, and stops at walls. */
  splash(x: number, z: number, r: number = FIRE.splash, owner = 0) {
    if (!this.sim.auth) return;
    const { sim } = this, n = Math.ceil(r * 2), c0 = cellAt(x, z); this.look();
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) {
      const c = c0 + a + b * STRIDE, u = cellX(c), v = cellZ(c), d = Math.hypot(u - x, v - z);
      if (d > r || (d > r * 0.7 && this.r.next() < 0.35)) continue;
      const open = sim.st.obstacle(c) === 'free';
      if (open && sim.groundAt(c) === GROUND.water) continue;
      if (open ? !sim.canSee(x, 0.5, z, u, 0.5, v) : !this.fuel(c)) continue;
      if (!open) this.catch(c, owner); else if (this.flames.size < FIRE.most * 1.25) this.light(c, BURN.pool, this.r.range(...FIRE.pool), owner, FIRE.creep);
    }
    sim.emit({ t: 'sound', id: 'ignite', x, z }); sim.noise(x, z, 20);
  }
  private out(f: Flame, wet: boolean) {
    this.flames.delete(f.c); this.moved.set(f.c, wet ? -1 : 0);
    if (wet) this.wet.set(f.c, this.sim.time + FIRE.damp); else this.char(f.c);
  }
  private char(c: number) { if (this.burnt.has(c)) return; this.burnt.add(c); this.ash.push(c); if (this.sim.auth) this.sim.plants.burn(c); }
  /** Beat at the flames around a spot. Grass and floorboards go out at once, fuel and timber take a few swings. Returns how many went out. */
  beat(x: number, z: number) {
    let n = 0;
    for (const f of this.flames.values()) if (Math.hypot(f.x - x, f.z - z) < FIRE.beat && ++f.hits >= (f.kind === BURN.grass || f.kind === BURN.floor ? 1 : 3)) { this.out(f, true); n++; }
    return n;
  }
  /** Everything out, and nobody alight. */
  douse() { this.sim.wrecks.cool(); for (const f of [...this.flames.values()]) this.out(f, true); for (const z of this.sim.zombies) z.fire = 0; for (const p of this.sim.players.values()) p.fire = 0; }
  /** These cells are not there any more. */
  gone(cells: Set<number>) { for (const c of cells) { const f = this.flames.get(c); if (f) this.out(f, true); } }
  nearest(x: number, z: number, r: number) {
    let best: Flame | null = null, bd = r;
    for (const f of this.flames.values()) { const dx = f.x - x, dz = f.z - z; if (dx > bd || dx < -bd || dz > bd || dz < -bd) continue; const d = Math.hypot(dx, dz); if (d < bd) { bd = d; best = f; } }
    return best;
  }
  lit(x: number, z: number) { return this.flames.size > 0 && !!this.nearest(x, z, FIRE.seen) || this.sim.gore.lit(x, z, FIRE.seen); }

  /** Which cells furniture stands in. */
  private look() {
    this.things.clear();
    for (const p of this.sim.props) {
      if (p.kind === 'wreck') continue;
      const t = p.body.translation(), q = p.body.rotation(), a = 2 * Math.atan2(q.y, q.w), s = Math.sin(a), c = Math.cos(a), [hx, hz] = SIZE[p.kind];
      for (const [u, v] of [[0, 0], [hx, 0], [-hx, 0], [0, hz], [0, -hz]]) this.things.set(cellAt(t.x + u * c + v * s, t.z - u * s + v * c), p);
    }
  }
  /** Rain reaches this spot: outdoors, or where the roof has come down. */
  private rained(f: { x: number; z: number }, holes: { x0: number; z0: number; x1: number; z1: number }[]) {
    return !this.sim.indoors(f.x, f.z) || holes.some(r => f.x > r.x0 && f.x < r.x1 && f.z > r.z0 && f.z < r.z1);
  }

  update(dt: number) {
    const { sim } = this;
    if (!sim.auth) { for (const f of this.flames.values()) f.age += dt; return; }
    if (!sim.headless) this.moved.clear(); // nobody to tell
    this.bodies(dt); if (sim.tick % 60 === 0) this.sim.wrecks.warm(1);
    if (!this.flames.size) { if (this.wet.size && sim.tick % 600 === 0) for (const [c, t] of this.wet) if (t < sim.time) this.wet.delete(c); return; }
    if (sim.tick % STEP) return;
    const s = STEP * dt; let holes: { x0: number; z0: number; x1: number; z1: number }[] | null = null; // gaps in roofs, only looked for when it rains
    this.look(); const eat = ++this.n % 10 === 0;
    for (const f of [...this.flames.values()]) {
      let wet = dousingAt(sim, f.x, f.z); if (wet && !this.rained(f, holes ??= sim.st.structures.flatMap(o => o.roof?.gone ? [o.roof] : []))) wet = 0;
      const rain = wet > 0.3; f.age += s; f.secs -= s * (1 + (FIRE.rain - 1) * wet);
      if (f.secs <= 0) { // timber goes on until there is nothing left of it, unless it is raining
        if (!rain && f.kind === BURN.wood && this.fuel(f.c)?.kind === BURN.wood) f.secs = 2; else { this.out(f, rain && f.kind === BURN.wood); continue; }
      }
      if (f.age < 0.5) continue;
      const dryly = !rain && !!sim.plants.at(f.c); // standing crops go up fast, and sparks jump a gap now and then
      for (let i = dryly ? FIRE.field : 1; i > 0; i--) {
        const o = SIDES[this.r.int(4)], c = f.c + (dryly && this.r.next() < 0.12 ? o * 2 : o); if (this.flames.has(c)) continue;
        const k = this.fuel(c); if (k && this.r.next() < k.chance * (1 - 0.85 * wet)) this.catch(c, f.owner, k.kind === BURN.grass && f.kind === BURN.grass ? f.left - 1 : FIRE.creep);
      }
    }
    if (eat) this.eat(s * 10);
    if (this.flames.size >= 12 && sim.tick % 120 === 0) { // steady, so it never drowns out a gunshot somewhere else
      const f = this.flames.values().next().value!, n = sim.noiseAt; if (!n || Math.hypot(n.x - f.x, n.z - f.z) < 8) sim.noise(f.x, f.z, FIRE.noise);
    }
  }
  /** Every two seconds: what the flames do to the things they stand on. Each thing is hit once, however many cells of it burn. */
  private eat(s: number) {
    const { sim } = this, st = sim.st, props = new Map<Prop, Flame>(), doors = new Set<Door>(), wins = new Set<Window>(), gens = new Map<number, Flame>();
    for (const f of this.flames.values()) {
      const col = st.cells.get(f.c); if (col) for (const b of [...col]) if (b && WOODEN.has(b.mat)) st.damageBlock(b, FIRE.wall * s);
      const w = st.windowAt.get(f.c), d = st.doorAt.get(f.c), p = this.things.get(f.c), u = sim.builds.at.get(f.c);
      if (w) wins.add(w); if (d && burns(d)) doors.add(d); if (p) props.set(p, f); if (u?.kind === 'spikes') gens.set(u.id, f);
      sim.floors.char(f.c, s);
      for (const o of SIDES) { const g = sim.builds.at.get(f.c + o); if (g?.kind === 'generator') gens.set(g.id, f); }
    }
    for (const w of wins) { if (w.glass) st.breakGlass(w); for (const b of [...w.boards]) if (b.alive && !b.metal) st.damageBoard(w, b, BOARD_HP / FIRE.planks * s, 0, 0); }
    for (const d of doors) st.damageDoor(d, d.maxHp / FIRE.door * s, 0, 0);
    for (const [id, f] of gens) { const g = sim.builds.list.get(id); sim.shooter = f.owner; if (g) sim.builds.damage(g, FIRE.metal * s); }
    for (const [p, f] of props) { if (!p.alive) continue; sim.shooter = f.owner; sim.damageProp(p, p.kind === 'barrel' ? 15 * s : 9 * s, 0, 0); }
    sim.shooter = 0;
  }
  /** People and zombies in the flames, or carrying them. */
  private bodies(dt: number) {
    const { sim } = this, pulse = sim.tick % HALF_STEP === 0;
    const wet = (o: { x: number; z: number }) => sim.indoors(o.x, o.z) ? 0 : dousingAt(sim, o.x, o.z);
    for (const p of sim.players.values()) {
      if (!p.alive || p.air > 0 || p.away || p.car >= 0 || isWater(sim, p.x, p.z)) { p.fire = 0; continue; }
      const f = this.flames.size ? this.flames.get(cellAt(p.x, p.z)) : undefined;
      if (f) { if (p.fire <= 0) sim.emit({ t: 'msg', p: p.id, text: 'You’re on fire! Get out of it and lie down (Z) to put it out' }); p.fire = Math.min(FIRE.clothes, Math.max(0.6, p.fire) + dt * 4); }
      else if (p.fire > 0) p.fire = Math.max(0, p.fire - dt * (p.prone > 0.6 ? FIRE.roll : 1) * (1 + wet(p)));
      if (p.fire > 0 && pulse) sim.hurtPlayer(p, FIRE.player / 2, 0, 0, 0, 'fire');
    }
    for (const z of [...sim.zombies]) {
      if (!z.alive) continue;
      const f = this.flames.size ? this.flames.get(cellAt(z.x, z.z)) : undefined;
      if (isWater(sim, z.x, z.z)) { z.fire = 0; continue; }
      if (f) { z.fire = FIRE.body; z.lit = f.owner; } else if (z.fire > 0) z.fire = Math.max(0, z.fire - dt * (1 + (FIRE.rain - 1) * wet(z))); else continue;
      if (z.fire > 0 && (sim.tick + z.id) % HALF_STEP === 0) this.burning(z);
    }
  }
  private burning(z: Zombie) {
    const { sim } = this, c = cellAt(z.x, z.z);
    if (this.r.next() < FIRE.drop) { this.look(); this.catch(c, z.lit); }
    for (const o of sim.zombies) if (o !== z && o.fire <= 0 && Math.hypot(o.x - z.x, o.z - z.z) < 0.8 && this.r.next() < FIRE.touch) this.ignite(o, z.lit);
    sim.shooter = z.lit; burnZombie(sim, z, FIRE.zombie / 2); sim.shooter = 0;
    if (!z.alive && !this.flames.has(c) && this.flames.size < FIRE.most) this.light(c, BURN.pool, 4, z.lit, 4); // the body smoulders
  }
  ignite(z: Zombie, owner = 0) { z.fire = FIRE.body; z.lit = owner; }

  // --- what the server says, applied to a client's copy ---
  /** Changes as cell, kind, cell, kind... */
  wire() { const l: number[] = []; for (const [c, k] of this.moved) l.push(c, k); this.moved.clear(); return l; }
  all() { const l: number[] = []; for (const f of this.flames.values()) l.push(f.c, f.kind); return l; }
  sync(l: number[]) {
    for (let i = 0; i < l.length; i += 2) { const c = l[i], k = l[i + 1]; if (k > 0) this.light(c, k as BurnKind, 1e9, 0, 0); else { this.flames.delete(c); if (!k) this.char(c); } }
    this.moved.clear();
  }
  scorch(l: number[]) { for (const c of l) this.char(c); }
}

/** Half the width and depth of furniture, a little inside its edge. */
const SIZE: Record<Prop['kind'], [number, number]> = { crate: [0.25, 0.25], barrel: [0.2, 0.2], table: [0.5, 0.3], chair: [0.1, 0.1], sofa: [0.75, 0.3], shelf: [0.6, 0.1], bed: [0.55, 0.3], wreck: [0, 0], dbed: [0.6, 0.8], toilet: [0.1, 0.1], basin: [0.1, 0.1], bath: [0.5, 0.2], coffee: [0.35, 0.1], armchair: [0.25, 0.25], plant: [0.1, 0.1], hay: [0.45, 0.25], hbed: [0.35, 0.85], gurney: [0.2, 0.8], wheelchair: [0.15, 0.2], ivstand: [0, 0], divider: [0.6, 0.05], optable: [0.2, 0.8], scanner: [0, 0], counter: [0.85, 0.2], seats: [0.7, 0.15], labbench: [0.75, 0.2], coldroom: [0, 0], vent: [0, 0], pram: [0.15, 0.25], bike: [0, 0.6], piano: [0.65, 0.2], cot: [0.2, 0.45], mattress: [0.35, 0.8], schooldesk: [0.15, 0.3], blackboard: [1.1, 0.02], lockers: [0, 0], lunchtable: [0.8, 0.5], campcot: [0.25, 0.8], bleacher: [1.3, 0.45], hoop: [0, 0], hoserack: [0.4, 0.15], trolley: [0, 0], planter: [0.3, 0.3], mallbench: [0.6, 0.2], kiosk: [0.7, 0.4], mannequin: [0.12, 0.1], arcade: [0.25, 0.3], treadmill: [0, 0], screen: [2.8, 0.05] };
/** A wooden door burns unless every plank on it carries a plate. */
const burns = (d: Door) => d.alive && d.mat !== 'metal' && !(d.braces > 0 && d.plates >= d.braces);
/** Dry growth, in patches: fields and tundra always, grass and forest floor here and there. */
export function dry(g: number, c: number) {
  if (g === GROUND.field || g === GROUND.tundra) return true;
  if (g !== GROUND.grass && g !== GROUND.forest) return false;
  const x = cellX(c), z = cellZ(c); return Math.sin(x * 0.31) + Math.sin(z * 0.27 + x * 0.13) + 0.5 * Math.sin(x * 1.1 - z * 0.9) > -0.9;
}
/** 0 to 1: how much of a fire's full height it has reached. */
export const grown = (f: Flame) => clamp(0.35 + f.age * 0.6, 0, 1);
