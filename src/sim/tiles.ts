// The endless map: the world is made of 512 m tiles, each generated from the seed the first time a player gets near it.
// Tile (0, 0) is the original map and is built exactly as before; the others use the same generator shifted by 512 m.
import { GRID, HALF, SH, STRIDE } from './config.ts';

export const TILE = 512;
/** Players this close to a tile that doesn't exist yet cause it to be built. */
export const REACH = 180;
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
