// The weather: rain, snow, fog and wind that drift over the map, and the wet ground and snow they leave behind.
// Everything here follows from the seed, the weather clock and the spot, so every copy of the game agrees with nothing sent.
import { CYCLE } from './config.ts';
import { flat } from './levels.ts';
import { specialOf } from './nights.ts';
import { clamp } from './rng.ts';
import { regionOf, TILE, tileKey, type Region } from './tiles.ts';

/** rain, snow, fog, wind and gust are 0 to 1; (dx, dz) is the unit vector the wind blows towards. */
export interface Air { rain: number; snow: number; fog: number; wind: number; gust: number; dx: number; dz: number }
/** How wet the ground is and how deep the snow lies, 0 to 1. */
export interface Soil { wet: number; depth: number }
export type Forced = 'none' | 'clear' | 'rain' | 'storm' | 'fog' | 'wind' | 'snow' | 'blizzard';
export const FORCED: Forced[] = ['none', 'clear', 'rain', 'storm', 'fog', 'wind', 'snow', 'blizzard'];
/** cell: metres between cached points; step: game hours between cached times; past: hours the ground remembers; bolt: how stormy it must be for lightning; ramp: game hours until the ground has caught up with forced weather. */
export const WEATHER = { cell: 32, step: 0.05, past: 48, drift: 140, bolt: 0.75, ramp: 0.25, calmUntil: 12 };

export const newAir = (): Air => ({ rain: 0, snow: 0, fog: 0, wind: 0, gust: 0, dx: 1, dz: 0 });
/** Game hours since midnight before day 1. Day d runs from (d - 1) * 24 + 6 to + 20, its night on to + 30, which is the next day's start. */
export function clockAt(day: number, night: boolean, phaseT: number) {
  const k = clamp(1 - phaseT / (night ? CYCLE.night(day) : CYCLE.day(day)), 0, 1);
  return (day - 1) * 24 + (night ? 20 + 10 * k : 6 + 14 * k);
}
/** How stormy it is, 0 to 1: rain and wind together. */
export const storminessOf = (a: Air) => clamp(a.rain * (0.25 + 0.9 * a.wind), 0, 1);

const smooth = (v: number) => { const k = clamp(v, 0, 1); return k * k * (3 - 2 * k); };
function lattice(s: number, x: number, y: number, z: number) {
  let h = (s ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x2c1b3c6d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth noise in 0 to 1 over two dimensions of space and one of time. */
function noise(seed: number, salt: number, x: number, z: number, t: number) {
  const s = (seed ^ Math.imul(salt, 0x6c8e9cf5)) >>> 0, i = Math.floor(x), j = Math.floor(z), k = Math.floor(t), u = smooth(x - i), v = smooth(z - j), w = smooth(t - k);
  const plane = (m: number) => { const a = lattice(s, i, j, m), b = lattice(s, i + 1, j, m), c = lattice(s, i, j + 1, m), d = lattice(s, i + 1, j + 1, m); return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v; };
  const lo = plane(k); return lo + (plane(k + 1) - lo) * w;
}

// cold: how readily it snows. rain: more precipitation. wind: the usual wind. fog: more fog.
const LAND: Record<Region, { cold: number; rain: number; wind: number; fog: number }> = {
  home: { cold: 0.22, rain: 0.025, wind: 0.2, fog: 0 }, taiga: { cold: 0.26, rain: 0.03, wind: 0.18, fog: 0 },
  bog: { cold: 0.3, rain: -0.005, wind: 0.2, fog: 0.14 }, river: { cold: 0.33, rain: -0.005, wind: 0.26, fog: 0.13 },
  hills: { cold: 0.6, rain: 0.015, wind: 0.4, fog: -0.02 }, tundra: { cold: 0.7, rain: 0.01, wind: 0.48, fog: 0 },
};
let landSeed = NaN; const lands = new Map<number, typeof LAND.home>();
function landOf(seed: number, i: number, j: number) {
  if (seed !== landSeed) { lands.clear(); landSeed = seed; }
  const k = tileKey(i, j); let l = lands.get(k); if (!l) lands.set(k, l = LAND[regionOf(seed, i, j)]); return l;
}

/** The natural weather at a spot on the ground, into out. Returns how cold it is there, 0 to 1. */
function sample(seed: number, clock: number, x: number, z: number, out: Air) {
  // The land, blended between tile centres.
  const i = Math.floor(x / TILE), j = Math.floor(z / TILE), u = x / TILE - i, v = z / TILE - j;
  const a = landOf(seed, i, j), b = landOf(seed, i + 1, j), c = landOf(seed, i, j + 1), d = landOf(seed, i + 1, j + 1);
  const mix = (k: 'cold' | 'rain' | 'wind' | 'fog') => (a[k] + (b[k] - a[k]) * u) * (1 - v) + (c[k] + (d[k] - c[k]) * u) * v;
  // Fronts ride the prevailing wind, changing slowly as they go.
  const to = lattice(seed, 71, 0, 0) * Math.PI * 2, X = x - Math.cos(to) * WEATHER.drift * clock, Z = z - Math.sin(to) * WEATHER.drift * clock;
  const front = 0.7 * noise(seed, 1, X / 700, Z / 700, clock / 8) + 0.3 * noise(seed, 2, X / 260, Z / 260, clock / 3);
  const wet = smooth((front - 0.56 + mix('rain')) / 0.17);
  const cold = clamp(mix('cold') - 0.1 * Math.cos((clock - 15) * Math.PI / 12) + 0.24 * (noise(seed, 3, 0.5, 0.5, clock / 30) - 0.5), 0, 1), frozen = smooth((cold - 0.42) / 0.16);
  let wind = clamp(mix('wind') + 0.9 * (noise(seed, 4, X / 500, Z / 500, clock / 4) - 0.5) + 0.45 * wet, 0, 1);
  let gust = wind * clamp(0.2 + 1.2 * smooth((noise(seed, 5, x / 120, z / 120, clock / 0.15) - 0.45) / 0.35), 0, 1);
  const dawn = Math.max(0, Math.cos((clock - 6) * Math.PI / 12));
  let fog = smooth((noise(seed, 6, (x + X) / 800, (z + Z) / 800, clock / 4) + 0.12 * dawn * dawn * dawn * dawn + mix('fog') - 0.7) / 0.18) * (1 - 0.7 * wind);
  let fall = wet;
  // New players start gently: the first morning at home is clear and still.
  const calm = (1 - smooth((Math.max(Math.abs(x), Math.abs(z)) - TILE / 2) / 220)) * (1 - smooth((clock - WEATHER.calmUntil) / 3));
  if (calm > 0) { fall *= 1 - calm; fog *= 1 - calm; gust *= 1 - calm; wind += (0.08 - wind) * calm; }
  const dir = to + 1.8 * (noise(seed, 7, x / 900, z / 900, clock / 9) - 0.5);
  out.rain = fall * (1 - frozen); out.snow = fall * frozen; out.fog = fog; out.wind = wind; out.gust = gust; out.dx = Math.cos(dir); out.dz = Math.sin(dir);
  return cold;
}
/** The exact natural weather at a spot and time: no special night, no dev override. Upstairs spots read as the ground below. */
export function airAt(seed: number, clock: number, x: number, z: number, out = newAir()) { sample(seed, clock, flat(x), z, out); return out; }

/** Raise the air to a special night's storm and fog, each 0 to 1 of the way in. */
export function extremes(a: Air, storm: number, fog: number) {
  if (storm > 0) { a.rain = Math.max(a.rain, storm); a.wind = Math.max(a.wind, storm); a.gust = Math.max(a.gust, 0.6 * storm); a.snow = Math.min(a.snow, 1 - storm); }
  if (fog > 0) a.fog = Math.max(a.fog, fog);
  return a;
}
// What the dev tools force: rain, snow, fog, wind, gust, and the ground it leaves (wet, depth).
const FORCE: Record<Exclude<Forced, 'none'>, number[]> = {
  clear: [0, 0, 0, 0.1, 0, 0, 0], rain: [0.7, 0, 0, 0.35, 0.2, 0.9, 0], storm: [1, 0, 0, 0.85, 0.6, 1, 0], fog: [0, 0, 0.85, 0.05, 0, 0.3, 0],
  wind: [0, 0, 0, 0.9, 0.8, 0, 0], snow: [0, 0.7, 0, 0.25, 0.1, 0.2, 0.7], blizzard: [0, 1, 0.5, 1, 0.8, 0.2, 1],
};
/** Overwrite the air with forced weather. The wind keeps its direction. */
export function forcedAir(mode: Forced, a: Air) { if (mode !== 'none') [a.rain, a.snow, a.fog, a.wind, a.gust] = FORCE[mode]; return a; }
/** Move the ground towards what forced weather leaves, k 0 to 1 of the way. */
export function forcedSoil(mode: Forced, s: Soil, k: number) { if (mode !== 'none') { const f = FORCE[mode]; s.wet += (f[5] - s.wet) * k; s.depth += (f[6] - s.depth) * k; } return s; }

/** How hard the special nights of the schedule were raining at this time: the ground remembers those too. */
function stormAt(seed: number, clock: number) {
  const day = Math.floor((clock - 6) / 24) + 1, h = clock - (day - 1) * 24, k = clamp(Math.min(h - 19, (30 - h) * 2), 0, 1);
  return k > 0 && specialOf(seed, day) === 'storm' ? k : 0;
}

/** Weather for one world, cached on a grid of points and interpolated: cheap enough to ask hundreds of times a tick.
 *  The cache never changes an answer, it only saves working it out again. */
export class Weather {
  seed: number;
  // One map per time step, keyed by grid point with small whole numbers, which look up much faster.
  private nodes = new Map<number, Map<number, Float64Array>>(); private ground = new Map<number, Map<number, Float64Array>>(); private tmp = newAir(); private size = 0;
  constructor(seed: number) { this.seed = seed; }
  private slice(m: Map<number, Map<number, Float64Array>>, t: number) { let l = m.get(t); if (!l) m.set(t, l = new Map()); return l; }
  /** rain, snow, fog, wind, gust, dx, dz, cold at grid point (i, j) and time step t. */
  private node(i: number, j: number, t: number) {
    const k = (j + 2048) * 4096 + i + 2048; let n = this.nodes.get(t)?.get(k);
    if (!n) {
      if (this.size++ > 60000) { this.nodes.clear(); this.size = 0; }
      const a = this.tmp, cold = sample(this.seed, t * WEATHER.step, i * WEATHER.cell, j * WEATHER.cell, a);
      this.slice(this.nodes, t).set(k, n = Float64Array.of(a.rain, a.snow, a.fog, a.wind, a.gust, a.dx, a.dz, cold));
    }
    return n;
  }
  /** The natural air at a spot, into out. */
  air(clock: number, x: number, z: number, out = newAir()) {
    const u = flat(x) / WEATHER.cell, v = z / WEATHER.cell, w = clock / WEATHER.step, i = Math.floor(u), j = Math.floor(v), t = Math.floor(w);
    let rain = 0, snow = 0, fog = 0, wind = 0, gust = 0, dx = 0, dz = 0; const early = this.slice(this.nodes, t), late = this.slice(this.nodes, t + 1);
    for (let c = 0; c < 8; c++) {
      const a = c & 1, b = c >> 1 & 1, d = c >> 2, q = (a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j) * (d ? w - t : 1 - w + t), n = (d ? late : early).get((j + b + 2048) * 4096 + i + a + 2048) ?? this.node(i + a, j + b, t + d);
      rain += n[0] * q; snow += n[1] * q; fog += n[2] * q; wind += n[3] * q; gust += n[4] * q; dx += n[5] * q; dz += n[6] * q;
    }
    out.rain = rain; out.snow = snow; out.fog = fog; out.wind = wind; out.gust = gust; out.dx = dx; out.dz = dz;
    const l = Math.sqrt(out.dx * out.dx + out.dz * out.dz); if (l > 1e-6) { out.dx /= l; out.dz /= l; } else { out.dx = 1; out.dz = 0; }
    return out;
  }
  /** wet and depth at grid point (i, j) after living through the hours up to h. */
  private lived(i: number, j: number, h: number) {
    const k = (j + 2048) * 4096 + i + 2048; let g = this.ground.get(h)?.get(k);
    if (!g) {
      if (this.ground.size > 40) this.ground.clear();
      let wet = 0, depth = 0; const per = Math.round(1 / WEATHER.step);
      for (let t = h - WEATHER.past + 1; t <= h; t++) {
        const n = this.node(i, j, t * per), storm = stormAt(this.seed, t), rain = Math.max(n[0], storm), snow = Math.min(n[1], 1 - storm), wind = Math.max(n[3], storm);
        const sun = Math.max(0, Math.cos((t - 13) * Math.PI / 12)), melt = Math.min(depth, 0.3 * rain + 0.3 * Math.max(0, 0.45 - n[7]) + 0.004);
        depth = clamp((depth - melt) * 0.97 + 0.2 * snow, 0, 1);
        wet = clamp(wet * (1 - 0.1 - 0.2 * wind - 0.12 * sun) + 0.7 * rain + 1.2 * melt, 0, 1);
      }
      this.slice(this.ground, h).set(k, g = Float64Array.of(wet, depth));
    }
    return g;
  }
  /** The natural ground at a spot, into out. It runs up to an hour behind the sky, so nothing gets wet before it rains. */
  soil(clock: number, x: number, z: number, out: Soil = { wet: 0, depth: 0 }) {
    const u = flat(x) / WEATHER.cell, v = z / WEATHER.cell, i = Math.floor(u), j = Math.floor(v), t = Math.floor(clock) - 1;
    let wet = 0, depth = 0; const early = this.slice(this.ground, t), late = this.slice(this.ground, t + 1);
    for (let c = 0; c < 8; c++) {
      const a = c & 1, b = c >> 1 & 1, d = c >> 2, q = (a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j) * (d ? clock - t - 1 : 2 - clock + t), g = (d ? late : early).get((j + b + 2048) * 4096 + i + a + 2048) ?? this.lived(i + a, j + b, t + d);
      wet += g[0] * q; depth += g[1] * q;
    }
    out.wet = wet; out.depth = depth;
    return out;
  }
}

// --- the radio's weather forecast -------------------------------------------------------------------------
export type Outlook = 'blizzard' | 'storm' | 'snow' | 'rain' | 'fog' | 'wind';
export const OUTLOOK: Record<Outlook, { name: string; radio: string }> = {
  blizzard: { name: 'blizzard on the way', radio: 'You will lose sight of the road. Get close to shelter' },
  storm: { name: 'storm on the way', radio: 'Heavy rain and hard wind in a few hours. Watch for lightning' },
  snow: { name: 'snow on the way', radio: 'It will start to lie within hours. Plan your trips' },
  rain: { name: 'rain on the way', radio: 'A wet few hours ahead. The ground will turn soft' },
  fog: { name: 'fog coming in', radio: 'It will be hard to see for a while. Stay together' },
  wind: { name: 'strong wind coming', radio: 'It will blow hard in a few hours' },
};
const NOTABLE: Record<Outlook, (a: Air) => boolean> = {
  blizzard: a => a.snow > 0.5 && a.wind > 0.6, storm: a => storminessOf(a) > 0.55, snow: a => a.snow > 0.4,
  rain: a => a.rain > 0.6, fog: a => a.fog > 0.55, wind: a => a.wind > 0.8,
};
/** The worst weather that will reach a spot in the next few hours and is not there yet. */
export function outlook(seed: number, clock: number, x: number, z: number): Outlook | null {
  const now = airAt(seed, clock, x, z), then = [1, 2, 3, 4].map(h => airAt(seed, clock + h, x, z));
  return (Object.keys(NOTABLE) as Outlook[]).find(k => !NOTABLE[k](now) && then.some(NOTABLE[k])) ?? null;
}
