// Flow-field navigation. Each player has a field covering the area around them; one pass guides every zombie in it.
// Walls are passable at a price, so zombies weigh "walk round to the door" against "chew through this wall".
import { CELL, GRID, HALF } from './config.ts';
import { cellAt, type Structures } from './structures.ts';

const N = GRID * GRID;
export const WIN = 192; // field size in cells: 96 m
const BUCKETS = 1024;
const DIRS = [1, -1, GRID, -GRID, GRID + 1, GRID - 1, -GRID + 1, -GRID - 1];
const LD = [1, -1, WIN, -WIN, WIN + 1, WIN - 1, -WIN + 1, -WIN - 1];
export const UNREACHABLE = 1e9;

export class Field {
  dist = new Float32Array(WIN * WIN).fill(UNREACHABLE);
  ox = 0; oz = 0; valid = false;
  local(c: number) {
    const x = (c % GRID) - this.ox, z = Math.floor(c / GRID) - this.oz;
    return x < 1 || z < 1 || x >= WIN - 1 || z >= WIN - 1 ? -1 : z * WIN + x;
  }
}

export class Nav {
  st: Structures;
  cost = new Uint8Array(N).fill(1);
  version = 0;
  private lc = new Uint8Array(WIN * WIN);
  private buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
  constructor(st: Structures) { this.st = st; }

  rebuild() {
    this.cost.fill(1);
    for (let i = 0; i < GRID; i++) this.cost[i] = this.cost[N - 1 - i] = this.cost[i * GRID] = this.cost[i * GRID + GRID - 1] = 0;
    for (const c of this.st.cells.keys()) this.around(c);
    for (const c of this.st.solid) this.around(c);
    this.version++;
  }
  private around(c: number) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const n = c + dx + dz * GRID; if (n >= 0 && n < N) this.cost[n] = this.calc(n); }
  }
  touch(cells: Iterable<number>) { for (const c of cells) this.around(c); this.version++; }
  private calc(c: number): number {
    const x = c % GRID, z = Math.floor(c / GRID);
    if (x === 0 || z === 0 || x === GRID - 1 || z === GRID - 1) return 0;
    switch (this.st.obstacle(c)) {
      case 'solid': return 0;
      case 'door': { const d = this.st.doorAt.get(c)!; return 9 + 4 * d.braces + 2 * d.plates; }
      case 'vault': return 7;
      case 'boards': { const w = this.st.windowAt.get(c)!; return 7 + 4 * this.st.boardCount(w) + 2 * w.boards.filter(b => b.alive && b.metal).length; }
      case 'wall': {
        let hp = 0;
        for (const b of this.st.cells.get(c)!) if (b && b.row < 4) hp += b.hp;
        return Math.min(100, 12 + hp / 8);
      }
    }
    for (let i = 0; i < 4; i++) { const n = c + DIRS[i]; if (this.st.cells.has(n) || this.st.solid.has(n)) return 2; }
    return 1;
  }
  compute(f: Field, x: number, z: number) {
    const { dist } = f, { buckets, lc } = this;
    const cx = Math.floor(x / CELL) + HALF, cz = Math.floor(z / CELL) + HALF;
    f.ox = Math.max(0, Math.min(GRID - WIN, cx - WIN / 2)); f.oz = Math.max(0, Math.min(GRID - WIN, cz - WIN / 2));
    for (let i = 0; i < WIN; i++) {
      const s = (f.oz + i) * GRID + f.ox;
      lc.set(this.cost.subarray(s, s + WIN), i * WIN); lc[i * WIN] = lc[i * WIN + WIN - 1] = 0;
    }
    lc.fill(0, 0, WIN); lc.fill(0, WIN * (WIN - 1));
    dist.fill(UNREACHABLE);
    const start = f.local(cellAt(x, z));
    f.valid = start >= 0;
    if (start < 0) return;
    dist[start] = 0; buckets[0].push(start);
    let pending = 1;
    for (let d = 0; pending > 0; d++) {
      const b = buckets[d % BUCKETS];
      for (let i = 0; i < b.length; i++) {
        pending--;
        const c = b[i];
        if (dist[c] !== d) continue;
        for (let k = 0; k < 8; k++) {
          const n = c + LD[k], w = lc[n];
          if (!w) continue;
          if (k >= 4) { // Diagonals need both sides open, so nobody clips corners.
            const a = lc[c + (k === 4 || k === 6 ? 1 : -1)], e = lc[c + (k < 6 ? WIN : -WIN)];
            if (w > 2 || lc[c] > 2 || a > 2 || e > 2 || !a || !e) continue;
          }
          const nd = d + (k < 4 ? 5 : 7) * w;
          if (nd < dist[n]) { dist[n] = nd; buckets[nd % BUCKETS].push(n); pending++; }
        }
      }
      b.length = 0;
    }
  }
  /** Best neighbouring cell to step to, or -1 at the goal, when lost, or outside the field. */
  next(f: Field, c: number): number {
    if (c < 0 || !f.valid) return -1;
    const l = f.local(c);
    if (l < 0) return -1;
    let best = f.dist[l], bi = -1;
    for (let k = 0; k < 8; k++) {
      const n = c + DIRS[k], w = this.cost[n];
      if (!w) continue;
      if (k >= 4) {
        const a = this.cost[c + (k === 4 || k === 6 ? 1 : -1)], e = this.cost[c + (k < 6 ? GRID : -GRID)];
        if (w > 2 || a > 2 || e > 2 || !a || !e) continue;
      }
      const d = f.dist[l + LD[k]];
      if (d < best) { best = d; bi = n; }
    }
    return bi;
  }
  clearLine(ax: number, az: number, bx: number, bz: number) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.25);
    for (let i = 1; i < n; i++) {
      const c = cellAt(ax + (bx - ax) * i / n, az + (bz - az) * i / n);
      if (c < 0 || this.cost[c] > 2 || !this.cost[c]) return false;
    }
    return true;
  }
  isOpen(x: number, z: number) { const c = cellAt(x, z); return c >= 0 && this.cost[c] > 0 && this.cost[c] <= 2; }
}
