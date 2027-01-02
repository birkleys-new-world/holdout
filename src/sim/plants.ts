// Plants you can hide in: corn, wheat, reeds and long grass. One byte per half-metre cell says what grows there and what state it is in.
// Where they grow is decided in fields.ts. Flowers, ferns and the like are only for looks, and live in view/plants.ts.
import { flat, level, levelOf, STOREY } from './levels.ts';
import type { Player } from './player.ts';
import type { Sim } from './sim.ts';
import { STRIDE } from './config.ts';
import { cellAt, cellX, cellZ } from './structures.ts';
import { Paged } from './tiles.ts';

export const PLANT = { none: 0, corn: 1, wheat: 2, reeds: 3, grass: 4 } as const;
export type PlantName = Exclude<keyof typeof PLANT, 'none'>;
/** What has become of it. A cell is its plant plus eight times this. */
export const STATE = { up: 0, flat: 1, cut: 2, burnt: 3 } as const;
export const kindOf = (b: number) => b & 7, stateOf = (b: number) => b >> 3;

/** height in metres; thick: how much of your sight one metre of it takes (1 is all of it); secs and chance: how long it burns and how easily it catches, standing. */
export const PLANTS: Record<number, { name: string; height: number; thick: number; secs: number; chance: number }> = {
  [PLANT.corn]: { name: 'Corn', height: 2.3, thick: 0.34, secs: 5, chance: 0.9 },
  [PLANT.wheat]: { name: 'Wheat', height: 1.05, thick: 0.55, secs: 3.5, chance: 1 },
  [PLANT.reeds]: { name: 'Reeds', height: 1.3, thick: 0.6, secs: 5, chance: 0.12 }, // wet feet
  [PLANT.grass]: { name: 'Long grass', height: 0.6, thick: 0.8, secs: 4, chance: 0.55 },
};
export const HIDE = {
  tall: 2.4,                        // nothing grows higher than this
  aim: 0.8,                         // eyes look for the middle of you, this share of the way up to your own
  lose: 1.2,                        // seconds out of sight among plants before a zombie that was after you loses you
  hunt: 3, search: 12, around: 5,   // how many spots it then looks at, for how long (s), and how far from where it last saw you
  loud: 1.25, brush: 0.3,           // walking through plants: footsteps carry this much further, plus this
  creep: 0.45, zombie: 0.12, chase: 0.5, big: 0.9, // share of cells flattened by someone creeping, a zombie, one that is after you, a brute
};
/** The same number every time for a cell, so trails look ragged but the same for everyone. */
export const cellHash = (c: number, k = 0) => { let h = Math.imul(c ^ (c >>> 11) ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** A field or patch, or something to be found in one. */
export interface Field { kind: PlantName; x: number; z: number; hx: number; hz: number }
export interface Find { kind: 'scarecrow' | 'tractor' | 'body'; x: number; z: number }
export interface Sown { cells: Uint8Array; fields: Field[]; finds: Find[] }

export class Plants {
  sim: Sim; pages = new Paged(0); fields: Field[] = []; finds: Find[] = [];
  /** Every change since the world was made, in order, as cell, value, cell, value... The picture and the server each read on from where they were. */
  log: number[] = [];
  private changed = new Map<number, number>(); private under = new Map<number, number>();
  constructor(sim: Sim) { this.sim = sim; }
  addTile(i: number, j: number, s: Sown) { this.pages.set(i, j, s.cells); this.fields.push(...s.fields); this.finds.push(...s.finds); }

  /** The byte for a cell. Nothing grows upstairs. */
  at(c: number) { return c < 0 || levelOf(c) ? 0 : this.pages.at(c); }
  /** What stands in a cell, or 0: flattened, cut and burnt plants hide nothing. */
  standing(c: number) { const b = this.at(c); return b < 8 ? b : 0; }
  put(c: number, b: number) { if (this.at(c) === b) return; this.pages.put(c, b); this.changed.set(c, b); this.log.push(c, b); }
  private turn(c: number, state: number) { const b = this.at(c); if (b && stateOf(b) < state) { this.put(c, kindOf(b) + 8 * state); return true; } return false; }
  flatten(c: number) { return this.turn(c, STATE.flat); }
  burn(c: number) { return this.turn(c, STATE.burnt); }

  /** How much of the view from a to b plants take away: 1 or more is all of it. Heights are above the floor each end stands on. */
  veil(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    if (!this.pages.pages.size) return 0;
    const x = flat(ax), y = ay + level(ax) * STOREY, dx = flat(bx) - x, dy = by + level(bx) * STOREY - y, dz = bz - az, d = Math.hypot(dx, dz), n = Math.ceil(d * 2), step = d / n; let sum = 0;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, h = y + dy * t; if (h > HIDE.tall) continue;
      const k = this.standing(cellAt(x + dx * t, az + dz * t)); if (k && h < PLANTS[k].height && (sum += PLANTS[k].thick * step) >= 1) return sum;
    }
    return sum;
  }
  /** Are you hidden from someone standing `d` metres away on every side but at most one? */
  hidden(p: Player, eye: number, d = 9) {
    if (p.car >= 0 || level(p.x) || !this.standing(cellAt(p.x, p.z)) && !this.near(p.x, p.z)) return false; let open = 0;
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; if (this.veil(p.x + Math.sin(a) * d, 1.55, p.z + Math.cos(a) * d, p.x, eye * HIDE.aim, p.z) < 1 && ++open > 1) return false; }
    return true;
  }
  /** Is anything standing within a step of here? */
  near(x: number, z: number) { const c = cellAt(x, z); return [1, -1, STRIDE, -STRIDE].some(o => this.standing(c + o)); }
  /** How far a footstep carries here. */
  step(x: number, z: number, loud: number) { return this.standing(cellAt(x, z)) || this.near(x, z) ? loud * HIDE.loud + HIDE.brush : loud; }

  /** Swing a blade through what stands in front. Returns how many cells came down. */
  cut(x: number, z: number, yaw: number, reach: number) {
    let n = 0; const c0 = cellAt(x, z); if (levelOf(c0)) return 0;
    for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) {
      const c = c0 + a + b * STRIDE, dx = cellX(c) - x, dz = cellZ(c) - z, d = Math.hypot(dx, dz);
      if (d > reach + 0.25 || (d > 0.45 && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d < 0.55)) continue;
      if (this.turn(c, STATE.cut)) n++;
    }
    return n;
  }
  /** Lay everything flat around a spot. */
  press(x: number, z: number, r: number) { x = flat(x); const n = Math.ceil(r * 2), c0 = cellAt(x, z); for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const c = c0 + a + b * STRIDE; if (Math.hypot(cellX(c) - x, cellZ(c) - z) < r - cellHash(c) * 0.4) this.flatten(c); } }

  /** Feet and wheels leave trails. */
  update() {
    const { sim } = this; if (!sim.auth) return;
    for (const p of sim.players.values()) {
      if (!p.alive || p.air > 0 || p.away || p.car >= 0) continue;
      const c = cellAt(p.x, p.z); if (this.under.get(p.id) === c) continue; this.under.set(p.id, c);
      if (!this.standing(c)) continue;
      const low = p.crouch > 0.5 || p.prone > 0.5; if (!low || cellHash(c) < HIDE.creep) this.flatten(c);
      if (!low) for (const o of [1, -1, STRIDE, -STRIDE]) if (cellHash(c + o, 1) < 0.2) this.flatten(c + o);
    }
    for (const z of sim.zombies) if ((sim.tick + z.id) % 8 === 0 && z.vel > 0.1 && z.high < 0.5) {
      const c = cellAt(z.x, z.z); if (this.standing(c) && cellHash(c, 2) < (z.type === 'brute' || z.type === 'butcher' ? HIDE.big : z.aware ? HIDE.chase : HIDE.zombie)) this.flatten(c);
    }
    if (sim.tick % 3 === 0) for (const c of sim.garage.live) {
      const m = c.m; if (!m || Math.hypot(m.vx, m.vz) < 0.6) continue;
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw); for (let v = -2.1; v <= 2.1; v += 0.45) for (let u = -0.9; u <= 0.9; u += 0.45) this.flatten(cellAt(c.x + u * k + v * s, c.z - u * s + v * k));
    }
  }
  /** What there is to burn in a cell: null for bare stubble, undefined where nothing was planted. */
  fuel(c: number) {
    const b = this.at(c); if (!b) return undefined; const s = stateOf(b), k = PLANTS[kindOf(b)]; if (s >= STATE.cut) return null;
    return { secs: s ? k.secs * 0.7 : k.secs, chance: s ? k.chance * 0.6 : k.chance };
  }

  // --- co-op: the server sends every change, and all of them to someone who has just joined ---
  all() { const l: number[] = []; for (const [c, b] of this.changed) l.push(c, b); return l; }
  sync(l: number[]) { for (let i = 0; i < l.length; i += 2) this.put(l[i], l[i + 1]); }
}
