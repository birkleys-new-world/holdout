// Flow-field navigation. Each player has a field covering the area around them; one pass guides every zombie in it.
// Walls are passable at a price, so zombies weigh "walk round to the door" against "chew through this wall".
// Costs are stored per map tile; land that hasn't been generated yet costs 0 (blocked).
import { CELL, GRID, HALF, SH, STRIDE } from './config.ts';
import { flat, levelOf, OFF, TOP } from './levels.ts';
import { cellAt, type Structures } from './structures.ts';
import { Paged } from './tiles.ts';

export const WIN = 192; // field size in cells: 96 m
const BUCKETS = 1024, AREA = WIN * WIN, SHIFT = OFF / CELL; // upper storeys follow the ground in the field, one area each
const DIRS = [1, -1, STRIDE, -STRIDE, STRIDE + 1, STRIDE - 1, -STRIDE + 1, -STRIDE - 1];
const LD = [1, -1, WIN, -WIN, WIN + 1, WIN - 1, -WIN + 1, -WIN - 1];
export const UNREACHABLE = 1e9;

export class Field {
  dist = new Float32Array(AREA * (TOP + 1)).fill(UNREACHABLE);
  ox = 0; oz = 0; valid = false;
  local(c: number) {
    const k = levelOf(c), x = (c % STRIDE) - SH - this.ox - k * SHIFT, z = Math.floor(c / STRIDE) - SH - this.oz;
    return x < 1 || z < 1 || x >= WIN - 1 || z >= WIN - 1 ? -1 : k * AREA + z * WIN + x;
  }
}

export class Nav {
  st: Structures;
  cost = new Paged(0);
  version = 0;
  private lc = new Uint8Array(AREA * (TOP + 1)); private gate = new Uint8Array(AREA * (TOP + 1));
  private buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
  constructor(st: Structures) { this.st = st; }

  rebuild() { this.addTile(0, 0, [...this.st.cells.keys(), ...this.st.solid]); }
  /** Price a freshly generated tile: fresh = the cells its walls and solids fill. Walls of neighbours that touch its edge count too.
   *  Only looks at what is new, so the cost stays the same however much map exists. */
  addTile(i: number, j: number, fresh: Iterable<number>) {
    this.cost.set(i, j, new Uint8Array(GRID * GRID).fill(1));
    // Each cell once, and each of its 3x3 neighbourhood once: walls list a cell per row and solids overlap.
    const todo = new Set<number>(); for (const c of new Set(fresh)) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) todo.add(c + dx + dz * STRIDE);
    for (const n of todo) this.cost.put(n, this.calc(n));
    const x0 = i * GRID - HALF - 1, z0 = j * GRID - HALF - 1, x1 = x0 + GRID + 1, z1 = z0 + GRID + 1;
    const edge = (x: number, z: number) => { const c = (z + SH) * STRIDE + x + SH; if (this.st.cells.has(c) || this.st.solid.has(c)) this.around(c); };
    for (let a = x0; a <= x1; a++) { edge(a, z0); edge(a, z1); }
    for (let b = z0 + 1; b < z1; b++) { edge(x0, b); edge(x1, b); }
    this.version++;
  }
  private around(c: number) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const n = c + dx + dz * STRIDE; this.cost.put(n, this.calc(n)); }
  }
  touch(cells: Iterable<number>) { for (const c of cells) this.around(c); this.version++; }
  /** Work out the cost of these cells afresh. */
  price(cells: Iterable<number>) { for (const c of cells) this.cost.put(c, this.calc(c)); this.version++; }
  private calc(c: number): number {
    if (levelOf(c)) { const f = this.st.sim.floors; if (!f.ground.has(c)) return 0; } // thin air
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
    for (let i = 0; i < 4; i++) { const n = c + DIRS[i], w = this.st.cells.get(n); if ((w && !(this.st.sim.floors.bars.has(n) && !w.some(Boolean))) || this.st.solid.has(n)) return 2; } // a barricade nobody has built is nothing
    return 1;
  }
  compute(f: Field, x: number, z: number) { // the goal may be on any storey
    const { dist } = f, { buckets, lc } = this;
    const { floors } = this.st.sim; f.ox = Math.floor(flat(x) / CELL) - WIN / 2; f.oz = Math.floor(z / CELL) - WIN / 2;
    // Upper storeys join in only where a tall building is near enough to matter.
    const doors: number[] = [], pairs = new Map<number, number[]>(); let top = 0;
    for (const b of floors.list) if (!b.down && b.x1 * 2 > f.ox && b.x0 * 2 < f.ox + WIN && b.z1 * 2 > f.oz && b.z0 * 2 < f.oz + WIN) top = Math.max(top, b.top);
    for (let k = 0; k <= top; k++) {
      const o = k * AREA; for (let i = 0; i < WIN; i++) { this.cost.row(lc, o + i * WIN, f.ox + k * SHIFT, f.oz + i, WIN); lc[o + i * WIN] = lc[o + i * WIN + WIN - 1] = 0; }
      lc.fill(0, o, o + WIN); lc.fill(0, o + WIN * (WIN - 1), o + AREA);
    }
    if (top) for (const [c, to] of floors.gates) { const l = f.local(c); if (l < 0) continue; const t = to.map(n => f.local(n)).filter(n => n >= 0); if (t.length) { this.gate[l] = 1; doors.push(l); pairs.set(l, t); } }
    dist.fill(UNREACHABLE); lc.fill(0, (top + 1) * AREA);
    const start = f.local(cellAt(x, z));
    f.valid = start >= 0;
    if (start < 0) { for (const l of doors) this.gate[l] = 0; return; }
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
        if (this.gate[c]) for (const n of pairs.get(c)!) { const nd = d + 5 * lc[n]; if (lc[n] && nd < dist[n]) { dist[n] = nd; buckets[nd % BUCKETS].push(n); pending++; } }
      }
      b.length = 0;
    }
    for (const l of doors) this.gate[l] = 0;
  }
  /** Best neighbouring cell to step to, or -1 at the goal, when lost, or outside the field. */
  next(f: Field, c: number): number {
    if (c < 0 || !f.valid) return -1;
    const l = f.local(c);
    if (l < 0) return -1;
    let best = f.dist[l], bi = -1;
    for (let k = 0; k < 8; k++) {
      const n = c + DIRS[k], w = this.cost.at(n);
      if (!w) continue;
      if (k >= 4) {
        const a = this.cost.at(c + (k === 4 || k === 6 ? 1 : -1)), e = this.cost.at(c + (k < 6 ? STRIDE : -STRIDE));
        if (w > 2 || a > 2 || e > 2 || !a || !e) continue;
      }
      const d = f.dist[l + LD[k]];
      if (d < best) { best = d; bi = n; }
    }
    const g = this.st.sim.floors.gates.get(c); if (g) for (const n of g) { const m = f.local(n); if (m >= 0 && this.cost.at(n) && f.dist[m] < best) { best = f.dist[m]; bi = n; } } // the top of the stairs
    return bi;
  }
  clearLine(ax: number, az: number, bx: number, bz: number) {
    if (Math.abs(ax - bx) > OFF / 2) return false;
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.25);
    for (let i = 1; i < n; i++) {
      const c = cellAt(ax + (bx - ax) * i / n, az + (bz - az) * i / n), w = this.cost.at(c);
      if (c < 0 || w > 2 || !w) return false;
    }
    return true;
  }
  isOpen(x: number, z: number) { const c = cellAt(x, z), w = this.cost.at(c); return c >= 0 && w > 0 && w <= 2; }
}
