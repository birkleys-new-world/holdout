// Where plants grow: fields beside farms and villages, reeds along water, long grass in the meadows. Called at the end of map generation.
// It has its own random numbers, so nothing else on the map moves when something here changes.
import { GRID, HALF } from './config.ts';
import { cellHash, PLANT, type Field, type Find, type PlantName, type Sown } from './plants.ts';
import { Rng, steadyMath as Math } from './rng.ts';
import { TILE } from './tiles.ts';

/** Sizes are half widths in metres. */
export const FIELDS = {
  corn: { hx: [17, 25], hz: [13, 19] }, wheat: { hx: [21, 32], hz: [15, 23] },
  farm: ['corn', 'wheat'] as PlantName[], third: 0.55, village: ['wheat'] as PlantName[],
  room: 0.72,     // least share of a field that must be on open ground
  meadows: 80,    // patches of long grass tried on each map tile
};
type Box = { x: number; z: number; hx: number; hz: number };
const EDGE = 250;

/** Choose the spots. `open` says whether a spot is free ground; `taken` lists places to keep out of. */
export function chooseFields(seed: number, OX: number, OZ: number, homes: (Box & { farm: boolean })[], taken: Box[], open: (x: number, z: number) => boolean): Field[] {
  const r = new Rng(seed ^ 0x1c0f1e1d), out: Field[] = [];
  const free = (b: Box, l: Box[], gap: number) => !l.some(q => Math.abs(q.x - b.x) < q.hx + b.hx + gap && Math.abs(q.z - b.z) < q.hz + b.hz + gap);
  for (const h of homes) for (const kind of h.farm ? [...FIELDS.farm, ...(r.next() < FIELDS.third ? [r.next() < 0.5 ? 'corn' : 'wheat'] as PlantName[] : [])] : FIELDS.village) {
    let best: Field | null = null, bs = FIELDS.room; const S = FIELDS[kind as 'corn' | 'wheat'];
    for (let t = 0; t < 36; t++) {
      const k = t < 24 ? 1 : 0.7, hx = r.range(S.hx[0], S.hx[1]) * k, hz = r.range(S.hz[0], S.hz[1]) * k, side = r.int(4), gap = r.range(2, 7);
      const x = h.x + (side < 2 ? (side ? 1 : -1) * (h.hx + hx + gap) : r.range(-h.hx, h.hx)), z = h.z + (side < 2 ? r.range(-h.hz, h.hz) : (side - 2 ? 1 : -1) * (h.hz + hz + gap)), f: Field = { kind, x, z, hx, hz };
      if (Math.abs(x - OX) + hx > EDGE || Math.abs(z - OZ) + hz > EDGE || !free(f, taken, 1) || !free(f, out, 3)) continue;
      let n = 0, ok = 0; for (let a = -hx + 1; a < hx; a += 3) for (let b = -hz + 1; b < hz; b += 3) { n++; if (open(x + a, z + b)) ok++; }
      const s = ok / n + (hx * hz) / 9000; if (s > bs) { bs = s; best = f; }
    }
    if (best) out.push(best);
  }
  return out;
}
/** How far inside a field a spot is, in metres, along a slightly wandering edge. */
export const inside = (f: Field, x: number, z: number) => Math.min(f.hx - Math.abs(x - f.x), f.hz - Math.abs(z - f.z)) - 0.5 - 0.5 * Math.sin(x * 0.43 + f.z) - 0.4 * Math.sin(z * 0.51 + f.x);

export interface Soil {
  ground: Uint8Array; /** ground kinds plants take to */ grass: number; forest: number; bog: number; gravel: number; tundra: number; water: number; field: number;
  solid(x: number, z: number): boolean; thing(look: Find['kind'], x: number, z: number, yaw: number): void; body(x: number, z: number, yaw: number, r: Rng): void; pop(x: number, z: number, crawler: boolean): void;
}
export function sow(seed: number, OX: number, OZ: number, fields: Field[], s: Soil): Sown {
  const r = new Rng(seed ^ 0x3a7e57), cells = new Uint8Array(GRID * GRID), { ground } = s, finds: Find[] = [], all: Field[] = [...fields];
  const at = (x: number, z: number) => { const a = Math.floor((x - OX) * 2) + HALF, b = Math.floor((z - OZ) * 2) + HALF; return a < 0 || b < 0 || a >= GRID || b >= GRID ? -1 : b * GRID + a; };
  const soft = new Set([s.grass, s.forest, s.bog, s.gravel, s.tundra, s.field]);
  const clear = (x: number, z: number, rad: number) => { for (let b = -rad; b <= rad; b += 0.5) for (let a = -rad; a <= rad; a += 0.5) if (a * a + b * b <= rad * rad) { const c = at(x + a, z + b); if (c >= 0) cells[c] = 0; } };
  const flat = (x: number, z: number, rad: number) => { for (let b = -rad; b <= rad; b += 0.5) for (let a = -rad; a <= rad; a += 0.5) if (a * a + b * b <= rad * rad) { const c = at(x + a, z + b); if (c >= 0 && cells[c] && cells[c] < 8) cells[c] += 8; } };
  for (const f of fields) {
    const k = PLANT[f.kind];
    for (let z = f.z - f.hz; z < f.z + f.hz; z += 0.5) for (let x = f.x - f.hx; x < f.x + f.hx; x += 0.5) {
      const c = at(x, z), d = inside(f, x, z); if (c < 0 || d < 0 || !soft.has(ground[c])) continue;
      ground[c] = s.field; if (d > 0.7 && !s.solid(x, z) && cellHash(c, 9) > 0.015) cells[c] = k; // bare earth round the edge, and a plant missing here and there
    }
    // Things out in the middle of it. A spot has to be planted all round.
    const spot = (deep: number) => { for (let t = 0; t < 30; t++) { const x = f.x + r.range(-f.hx, f.hx), z = f.z + r.range(-f.hz, f.hz); if (inside(f, x, z) > deep && [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => cells[at(x + a, z + b)] === k)) return { x, z }; } return null; };
    const put = (kind: Find['kind'], deep: number) => { const p = spot(deep); if (p) finds.push({ kind, ...p }); return p; };
    const corn = f.kind === 'corn', yaw = r.range(0, 6.28), lone = finds.length;
    if (r.next() < (corn ? 0.75 : 0.6)) { const p = put('scarecrow', 4); if (p) { clear(p.x, p.z, 0.7); s.thing('scarecrow', p.x, p.z, yaw); } }
    if (r.next() < 0.3) { const p = put('tractor', 7); if (p) { // it ploughed in from the edge and stopped
      for (let d = 0; d < 60; d += 0.6) { const x = p.x - Math.sin(yaw) * d + Math.sin(d * 0.12) * 1.5, z = p.z - Math.cos(yaw) * d; if (inside(f, x, z) < -1) break; flat(x, z, 1.1); }
      clear(p.x, p.z, 2); s.thing('tractor', p.x, p.z, yaw); if (r.next() < 0.7) { const a = yaw + 1.7; finds.push({ kind: 'body', x: p.x + Math.sin(a) * 2.3, z: p.z + Math.cos(a) * 2.3 }); clear(p.x + Math.sin(a) * 2.3, p.z + Math.cos(a) * 2.3, 1); s.body(p.x + Math.sin(a) * 2.3, p.z + Math.cos(a) * 2.3, r.range(0, 6), r); }
    } }
    if (corn && r.next() < 0.65 && !finds.slice(lone).some(q => q.kind === 'body')) { const p = put('body', 6); if (p) { flat(p.x, p.z, 1.6); clear(p.x, p.z, 0.8); s.body(p.x, p.z, r.range(0, 6), r); } }
    for (let i = corn ? 2 + r.int(4) : 1 + r.int(2); i > 0; i--) { const p = spot(2); if (p) s.pop(p.x, p.z, !corn || r.next() < 0.3); }
  }
  /** A ragged patch on ground of the given kinds. */
  const patch = (x: number, z: number, rad: number, k: number, on: Set<number>) => {
    for (let b = -rad; b <= rad; b += 0.5) for (let a = -rad; a <= rad; a += 0.5) {
      const an = Math.atan2(a, b), edge = rad * (0.78 + 0.14 * Math.sin(an * 3 + x) + 0.08 * Math.sin(an * 7 + z)); if (a * a + b * b > edge * edge) continue;
      const c = at(x + a, z + b); if (c >= 0 && !cells[c] && on.has(ground[c]) && !s.solid(x + a, z + b) && cellHash(c, 8) > 0.08) cells[c] = k;
    }
  };
  // Reeds: in clumps wherever water meets land, and standing in the wet parts of bogs.
  const shore = new Set([s.grass, s.forest, s.bog, s.gravel, s.tundra]); let last = -99;
  for (let b = 2; b < GRID - 2; b += 2) for (let a = 2; a < GRID - 2; a++) {
    const c = b * GRID + a; if (ground[c] !== s.water || (ground[c + 1] === s.water && ground[c - 1] === s.water && ground[c + GRID] === s.water && ground[c - GRID] === s.water)) continue;
    const x = (a - HALF) / 2 + OX, z = (b - HALF) / 2 + OZ, n = Math.sin(z * 0.11 + x * 0.05) + Math.sin(z * 0.047 + 2 + x * 0.09) * 0.8 + Math.sin(z * 0.6) * 0.3; if (n < 0.1) continue;
    patch(x, z, 1.4 + Math.min(1.6, n) * 1.5, PLANT.reeds, shore); if (Math.abs(z - last) > 14) { last = z; all.push({ kind: 'reeds', x, z, hx: 2, hz: 2 }); }
  }
  const bog = new Set([s.bog]), meadow = new Set([s.grass]), half = TILE / 2 - 8;
  for (let i = 0; i < 40; i++) { const x = OX + r.range(-half, half), z = OZ + r.range(-half, half), q = r.range(1.5, 4); if (ground[at(x, z)] === s.bog) { patch(x, z, q, PLANT.reeds, bog); all.push({ kind: 'reeds', x, z, hx: q, hz: q }); } }
  for (let i = 0; i < FIELDS.meadows; i++) {
    const x = OX + r.range(-half, half), z = OZ + r.range(-half, half), q = r.range(2.5, 7), more = r.next() < 0.5, dx = r.range(-6, 6), dz = r.range(-6, 6); if (ground[at(x, z)] !== s.grass) continue;
    patch(x, z, q, PLANT.grass, meadow); if (more) patch(x + dx, z + dz, q * 0.7, PLANT.grass, meadow); all.push({ kind: 'grass', x, z, hx: q, hz: q });
  }
  return { cells, fields: all, finds };
}
