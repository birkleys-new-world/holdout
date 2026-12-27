// The endless map: the world is made of 512 m tiles, each generated from the seed the first time a player gets near it.
// Tile (0, 0) is the original map and is built exactly as before; the others use the same generator shifted by 512 m.
import { GRID, HALF, SH, STRIDE } from './config.ts';

export const TILE = 512;
/** Players this close to a tile that doesn't exist yet cause it to be built: well before they can see into it. */
export const REACH = 300;
export const tileOf = (v: number) => Math.floor((v + TILE / 2) / TILE);
export const tileKey = (i: number, j: number) => (j + 32768) * 65536 + i + 32768;
/** The seed of tile (i, j). Tile 0 keeps the map's own seed, so every existing seed starts where it always did. */
export function tileSeed(seed: number, i: number, j: number) {
  if (!i && !j) return seed;
  let h = (seed ^ Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) || 1;
}

/** One byte per half-metre cell, stored per tile. Cells of tiles that don't exist read as `none`. */
export class Paged {
  pages = new Map<number, Uint8Array>();
  private k = NaN; private p: Uint8Array | undefined;
  none: number;
  constructor(none = 0) { this.none = none; }
  set(i: number, j: number, page: Uint8Array) { this.pages.set(tileKey(i, j), page); this.k = NaN; }
  has(i: number, j: number) { return this.pages.has(tileKey(i, j)); }
  private find(c: number): number {
    const cx = c % STRIDE - SH + HALF, cz = Math.floor(c / STRIDE) - SH + HALF, i = Math.floor(cx / GRID), j = Math.floor(cz / GRID), k = tileKey(i, j);
    if (k !== this.k) { this.k = k; this.p = this.pages.get(k); }
    return this.p ? (cz - j * GRID) * GRID + cx - i * GRID : -1;
  }
  at(c: number) { if (c < 0) return this.none; const l = this.find(c); return l < 0 ? this.none : this.p![l]; }
  put(c: number, v: number) { if (c < 0) return; const l = this.find(c); if (l >= 0) this.p![l] = v; }
  /** Copy n cells of one row, starting at signed cell (x, z), into out[o..]. */
  row(out: Uint8Array, o: number, x: number, z: number, n: number) {
    while (n > 0) {
      const i = Math.floor((x + HALF) / GRID), j = Math.floor((z + HALF) / GRID), lx = x + HALF - i * GRID, m = Math.min(n, GRID - lx), p = this.pages.get(tileKey(i, j));
      if (p) { const s = (z + HALF - j * GRID) * GRID + lx; out.set(p.subarray(s, s + m), o); } else out.fill(this.none, o, o + m);
      x += m; o += m; n -= m;
    }
  }
}

// --- regions --------------------------------------------------------------------------------------------
// The Taymyr from south to north: taiga thins into forest-tundra and then open tundra; bogs and the rocky
// Byrranga foothills sit in between. Rivers run north to the Kara Sea, so a river valley is a whole column of tiles.
export type Region = 'home' | 'taiga' | 'tundra' | 'bog' | 'river' | 'hills';
export const REGION_NAME: Record<Region, string> = {
  home: 'Тайга [Taiga]', taiga: 'Тайга [Taiga]', tundra: 'Тундра [Tundra]', bog: 'Болота [Bogs]', river: 'Речная долина [River valley]', hills: 'Предгорья Бырранга [Byrranga foothills]',
};
/** A number in [0, 1) from the seed and a few integers. */
export const hash01 = (seed: number, a: number, b: number, c: number) => tileSeed(seed ^ Math.imul(c + 11, 0x3c6ef372), a * 7 + 3, b * 13 + 5) / 4294967296;
/** The river in column i, if there is one. Never in column 0: the starting map has none. */
export function riverOf(seed: number, i: number) {
  if (i === 0 || hash01(seed, i, 0, 1) >= 0.22) return null;
  const side = hash01(seed, i, 0, 2) < 0.5 ? -1 : 1, p1 = hash01(seed, i, 0, 3) * 6.3, p2 = hash01(seed, i, 0, 4) * 6.3, p3 = hash01(seed, i, 0, 5) * 6.3;
  return { side, x: (z: number) => i * TILE + side * 150 + 18 * Math.sin(z / 83 + p1) + 8 * Math.sin(z / 31 + p2), w: (z: number) => 17 + 5 * Math.sin(z / 57 + p3) };
}
/** Where this world's one mall is: which tile, two out from the start, where the highways cross there, and on which side of them it stands. */
export function mallOf(seed: number) {
  const l: { i: number; j: number; o: number }[] = []; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (Math.max(Math.abs(i), Math.abs(j)) === 2 && !riverOf(seed, i)) l.push({ i, j, o: hash01(seed, i, j, 31) + (['taiga', 'bog'].includes(regionOf(seed, i, j)) ? 0 : 1) });
  const { i, j } = l.reduce((a, q) => q.o < a.o ? q : a), h = (n: number) => hash01(seed, i, j, n), sx = h(32) < 0.5 ? -1 : 1, sz = h(33) < 0.5 ? -1 : 1, long = h(34) < 0.5, [hx, hz] = long ? [MALL.half[0], MALL.half[1]] : [MALL.half[1], MALL.half[0]];
  const tx = i * TILE - sx * Math.round(30 + h(35) * 20), tz = j * TILE - sz * Math.round(30 + h(36) * 20), face: 'n' | 's' | 'e' | 'w' = long ? (sz > 0 ? 'n' : 's') : sx > 0 ? 'w' : 'e';
  return { i, j, tx, tz, face, x: tx + sx * (hx + 6), z: tz + sz * (hz + 6), hx, hz };
}
/** half: its land, in metres: across the front and from front to back. */
export const MALL = { half: [66, 48] as [number, number] };
export function regionOf(seed: number, i: number, j: number): Region {
  if (!i && !j) return 'home';
  if (riverOf(seed, i)) return 'river';
  const n = Math.max(-1, Math.min(1, -j / 3)), w: [Region, number][] = [['taiga', Math.max(0.2, 3 - 2.4 * n)], ['tundra', Math.max(0.1, 1.1 + 2.4 * n)], ['bog', 1.4], ['hills', 1.1]];
  let u = hash01(seed, i, j, 6) * w.reduce((s, q) => s + q[1], 0);
  for (const [k, v] of w) if ((u -= v) < 0) return k;
  return 'taiga';
}
