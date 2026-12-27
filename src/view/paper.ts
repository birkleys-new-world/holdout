// The painted sheet under the map: one 512 m tile of land at a time, in watercolour, and the paper it is on.
import { GRID } from '../sim/config.ts';
import { TILE, tileKey } from '../sim/tiles.ts';
import type { Sim } from '../sim/sim.ts';
import type { BKind } from '../sim/worldgen.ts';

export const PAPER = '#cfc09a', INK = '#33291c';
/** Ground types in the order of GROUND. Floors indoors are under the building drawn on top. */
const WASH = [[176, 172, 122], [118, 101, 78], [158, 130, 88], [160, 146, 118], [150, 130, 100], [150, 130, 100], [150, 130, 100], [128, 140, 92], [186, 160, 94], [186, 175, 134], [136, 148, 116], [112, 144, 152], [164, 154, 132]];
/** Which of them are open country. */
const SOFT = [1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 1];
export const BUILDING: Record<BKind, { name: string; fill: string }> = {
  house: { name: 'House', fill: '#a98a66' }, cabin: { name: 'Cabin', fill: '#94704a' }, store: { name: 'Store', fill: '#c2943f' }, police: { name: 'Police', fill: '#5c7d99' }, clinic: { name: 'Clinic', fill: '#b9604f' },
  warehouse: { name: 'Warehouse', fill: '#8f8a7c' }, garage: { name: 'Garage', fill: '#7e8787' }, barn: { name: 'Barn', fill: '#a0573d' }, gas: { name: 'Gas station', fill: '#c07a3a' }, barracks: { name: 'Barracks', fill: '#76804f' }, hospital: { name: 'Hospital', fill: '#a8493c' }, apartments: { name: 'Apartments', fill: '#8f7f9b' }, school: { name: 'School', fill: '#b98a3e' }, firestation: { name: 'Fire station', fill: '#b5472f' }, mall: { name: 'Mall', fill: '#3f8a8c' },
};
const canvas = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
/** Smooth noise. It repeats every `m + 1` squares of its grid (a power of two, 64 at most), so a wash runs on from one tile into the next. */
const clouds = (() => {
  const N = 64, a = Array.from({ length: N * N }, (_, i) => { let h = Math.imul(i ^ 0x2f6e2b1, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; });
  return (u: number, v: number, m = 63) => { const i = Math.floor(u), j = Math.floor(v); let f = u - i, h = v - j; f *= f * (3 - 2 * f); h *= h * (3 - 2 * h); const q = (p: number, r: number) => a[((r & m) << 6) + (p & m)]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - h) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * h; };
})();

/** Tile (ti, tj) at two pixels a metre, then at one, then at half. Big ones are dropped when there are too many. */
export class Land {
  private tiles = new Map<number, HTMLCanvasElement[]>(); private sim: Sim;
  constructor(sim: Sim) { this.sim = sim; }
  /** The picture to use at this many pixels a metre, or null when it still has to be painted. */
  get(ti: number, tj: number, scale: number) {
    const k = tileKey(ti, tj), t = this.tiles.get(k); if (!t) return null; const want = scale > 1.3 ? 0 : scale > 0.65 ? 1 : 2; if (!want && !t[0]) return null;
    if (!want) { this.tiles.delete(k); this.tiles.set(k, t); } return t[want]; // most recently used last
  }
  paint(ti: number, tj: number) {
    const c = canvas(GRID), g = c.getContext('2d')!, im = g.createImageData(GRID, GRID), G = this.sim.pages.pages.get(tileKey(ti, tj))!, d = im.data;
    // Woods and fields are laid in squares, with a bare strip where tiles meet. Looking a little to one side, by a wandering amount, gives them a painter's edge and hides the strip.
    const K = new Uint8Array(GRID * GRID), stay = (v: number) => Math.max(6, Math.min(GRID - 7, v | 0));
    for (let z = 0, i = 0; z < GRID; z++) for (let x = 0; x < GRID; x++, i++) { let v = G[i]; if (SOFT[v]) { const q = G[stay(z + 11 * clouds(x / 8, z / 8 + 31) - 5) * GRID + stay(x + 11 * clouds(x / 8 + 17, z / 8) - 5)]; if (SOFT[q]) v = q; } K[i] = v; }
    for (let z = 0, i = 0; z < GRID; z++) for (let x = 0; x < GRID; x++, i++) {
      const v = K[i], q = WASH[v] ?? WASH[0], edge = SOFT[v] && ((x < GRID - 1 && K[i + 1] !== v) || (z < GRID - 1 && K[i + GRID] !== v)) ? 0.88 : 1; // pigment gathers at the edge of a wash
      const n = (0.86 + 0.13 * clouds(x / 64, z / 64, 15) + 0.09 * clouds(x / 16, z / 16) + 0.05 * clouds(x / 4, z / 4, 31)) * edge; d[i * 4] = q[0] * n; d[i * 4 + 1] = q[1] * n; d[i * 4 + 2] = q[2] * n; d[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0); g.setTransform(2, 0, 0, 2, GRID / 2 - ti * TILE * 2, GRID / 2 - tj * TILE * 2);
    // Roads again in one smooth stroke, over their stepped edges.
    g.lineCap = g.lineJoin = 'round'; for (const paved of [false, true]) for (const r of this.sim.map.roads) { if (r.paved !== paved || !r.pts.some(p => Math.abs(p.x - ti * TILE) < 300 && Math.abs(p.z - tj * TILE) < 300)) continue; g.strokeStyle = paved ? 'rgb(116,100,78)' : 'rgb(158,131,90)'; g.lineWidth = r.width + 0.9; g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)); g.stroke(); }
    const near = (o: { x: number; z: number }) => Math.abs(o.x - ti * TILE) < 262 && Math.abs(o.z - tj * TILE) < 262;
    for (const t of this.sim.map.trees) if (near(t)) { g.fillStyle = 'rgba(62,76,42,.42)'; g.beginPath(); g.arc(t.x + 0.4, t.z + 0.4, 1.7 * t.s, 0, 6.29); g.fill(); g.fillStyle = 'rgba(108,126,74,.6)'; g.beginPath(); g.arc(t.x - 0.2, t.z - 0.2, 1.2 * t.s, 0, 6.29); g.fill(); }
    g.fillStyle = 'rgba(96,88,74,.6)'; for (const t of this.sim.map.rocks) if (near(t)) { g.beginPath(); g.arc(t.x, t.z, 0.9 * t.s, 0, 6.29); g.fill(); }
    const all = [c]; for (const n of [512, 256]) { const m = canvas(n), h = m.getContext('2d')!; h.imageSmoothingQuality = 'high'; h.drawImage(all[all.length - 1], 0, 0, n, n); all.push(m); }
    this.tiles.set(tileKey(ti, tj), all);
    const big = [...this.tiles.values()].filter(t => t[0]); for (const t of big.slice(0, Math.max(0, big.length - 24))) delete t[0];
  }
}

/** Fibres, blotches and wear, multiplied over the whole map. Repeats every 512 pixels. */
export function wear() {
  const N = 512, c = canvas(N), g = c.getContext('2d')!, im = g.createImageData(N, N); let s = 7; const r = () => (s = Math.imul(s, 1664525) + 1013904223 | 0, (s >>> 8) / 16777216);
  for (let i = 0; i < N * N; i++) { const x = i % N, z = i / N | 0, v = 226 + 17 * clouds(x / 128, z / 128, 3) + 8 * clouds(x / 32, z / 32, 15) + 3 * clouds(x / 4, z / 4, 63) + (r() - 0.5) * 8; im.data[i * 4] = v; im.data[i * 4 + 1] = v - 1.5; im.data[i * 4 + 2] = v - 5; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); g.lineWidth = 0.7;
  for (let i = 0; i < 90; i++) { const x = r() * N, y = r() * N, a = r() * 6.3, l = 5 + r() * 16; g.strokeStyle = r() < 0.5 ? 'rgba(90,70,40,.10)' : 'rgba(255,255,255,.16)'; for (const [u, v] of [[0, 0], [N, 0], [0, N], [N, N]]) { g.beginPath(); g.moveTo(x - u, y - v); g.quadraticCurveTo(x - u + Math.cos(a) * l * 0.5 + 3, y - v + Math.sin(a) * l * 0.5, x - u + Math.cos(a) * l, y - v + Math.sin(a) * l); g.stroke(); } }
  return c;
}

/** Hand-painted Xs: a few of them, so no two neighbours look stamped. Each stroke is a bundle of bristles that runs dry towards the end. */
export function crosses(n = 5) {
  return Array.from({ length: n }, (_, k) => {
    const N = 128, c = canvas(N), g = c.getContext('2d')!; let s = 91 + k * 977; const r = () => (s = Math.imul(s, 1664525) + 1013904223 | 0, (s >>> 8) / 16777216); g.lineCap = 'round';
    for (const d of [1, -1]) {
      const j = () => (r() - 0.5) * 16, x0 = N / 2 - d * 46 + j(), y0 = 18 + j() * 0.6, x1 = N / 2 + d * 46 + j(), y1 = N - 18 + j() * 0.6, mx = N / 2 + j() * 0.6, my = N / 2 + j() * 0.6, l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l, ny = (x1 - x0) / l;
      for (let b = 0; b < 26; b++) {
        const o = (b / 25 - 0.5) * 19, dry = 0.72 + r() * 0.3, wide = 1.5 + r() * 1.6, u = r() * 0.05; g.strokeStyle = `rgba(${150 + r() * 26 | 0},${22 + r() * 14 | 0},${16 + r() * 10 | 0},${0.72 + r() * 0.28})`; g.lineWidth = wide;
        g.beginPath(); for (let t = u; t <= Math.min(1, dry); t += 0.05) { const a = (1 - t) * (1 - t), e = 2 * t * (1 - t), f = t * t, w = o * (0.75 + 0.35 * Math.sin(t * 3.1)), x = a * x0 + e * mx + f * x1 + nx * w, y = a * y0 + e * my + f * y1 + ny * w; if (t === u) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke();
      }
    }
    return c;
  });
}
