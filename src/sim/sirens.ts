// Air raid sirens on real buildings. Everything here is read off the buildings that already stand: no dice of the world's are rolled, so no
// seed's layout moves, every copy of the game agrees on where the horns are, and new map tiles bring their own.
import { CELL } from './config.ts';
import { cluttered } from './furniture.ts';
import { flat, OFF, STOREY, TOP } from './levels.ts';
import type { Sim } from './sim.ts';
import { cellAt, cellX, cellZ, idx } from './structures.ts';
import type { Building } from './worldgen.ts';

/** The kinds that carry a siren, best first. */
export const SIREN_KINDS: Building['kind'][] = ['firestation', 'police', 'school', 'hospital', 'clinic'];
/** A horn on the roof edge. y: the top of the wall it is bolted to. yaw: facing out from the building. cell: that wall, on the top storey. */
export interface Siren { b: Building; rank: number; x: number; y: number; z: number; yaw: number; cell: number }
type Spot = { x: number; z: number; yaw: number };
/** Upper storeys are kept this many cells east (levels.ts). */
const LC = OFF / CELL;
/** The four outside walls, the ones facing the camera first: which way is out, in cells, and the model's turn. */
const SIDES = [{ dx: 0, dz: 1, yaw: 0, cost: 0 }, { dx: 1, dz: 0, yaw: Math.PI / 2, cost: 2 }, { dx: -1, dz: 0, yaw: -Math.PI / 2, cost: 2 }, { dx: 0, dz: -1, yaw: Math.PI, cost: 4 }];
/** Every cell of one outside wall, corners left out. from: cells from the middle. */
function wall(b: Building, s: typeof SIDES[number]) {
  const X0 = Math.round(b.x0 * 2), Z0 = Math.round(b.z0 * 2), X1 = Math.round(b.x1 * 2) - 1, Z1 = Math.round(b.z1 * 2) - 1, out: { x: number; z: number; from: number }[] = [];
  if (s.dz) for (let x = X0 + 1; x < X1; x++) out.push({ x, z: s.dz > 0 ? Z1 : Z0, from: Math.abs(x - (X0 + X1) / 2) }); else for (let z = Z0 + 1; z < Z1; z++) out.push({ x: s.dx > 0 ? X1 : X0, z, from: Math.abs(z - (Z0 + Z1) / 2) });
  return out;
}
/** Where the horn goes: the highest wall there is (a fire station's tower), on the side you can see, near the middle of it. */
function horn(sim: Sim, b: Building, rank: number): Siren | null {
  let best: Siren | null = null, score = -Infinity;
  for (const s of SIDES) for (const q of wall(b, s)) {
    let n = 0; while (n <= TOP && sim.st.plan.get(idx(q.x + n * LC, q.z))?.some(k => k.row >= 2)) n++; if (!n) continue;
    const v = n * 1000 - s.cost * 100 - q.from, cell = idx(q.x + (n - 1) * LC, q.z); if (v > score) { score = v; best = { b, rank, x: cellX(idx(q.x, q.z)), y: n * STOREY, z: cellZ(idx(q.x, q.z)), yaw: s.yaw, cell }; }
  }
  return best;
}
const found = new WeakMap<Sim, { seen: number; list: Siren[] }>();
/** Every siren on the map so far. */
export function sirens(sim: Sim): readonly Siren[] {
  let c = found.get(sim); if (!c) found.set(sim, c = { seen: 0, list: [] });
  const B = sim.map.buildings; for (; c.seen < B.length; c.seen++) { const rank = SIREN_KINDS.indexOf(B[c.seen].kind), s = rank < 0 ? null : horn(sim, B[c.seen], rank); if (s) c.list.push(s); }
  return c.list;
}
/** Is the wall it hangs on still there? */
export const intact = (sim: Sim, s: Siren) => !!sim.st.plan.get(s.cell)?.some(k => k.alive && k.row >= 2);
/** The closest one still up. */
export function nearestSiren(sim: Sim, x: number, z: number) {
  let best: Siren | null = null, bd = Infinity; for (const s of sirens(sim)) { const d = Math.hypot(s.x - flat(x), s.z - z); if (d < bd && intact(sim, s)) { bd = d; best = s; } }
  return best;
}
/** A place for its control box: flat against the outside of the building, clear of doors and windows, with room in front and a way to it on
 *  foot. As near under the horn as there is. */
export function mount(sim: Sim, s: Siren): Spot | null {
  const { st } = sim, list: (Spot & { cx: number; cz: number; dx: number; dz: number; v: number })[] = [];
  for (const d of SIDES) for (const q of wall(s.b, d)) { const x = cellX(idx(q.x, q.z)) + d.dx * 0.36, z = cellZ(idx(q.x, q.z)) + d.dz * 0.36; list.push({ x, z, yaw: d.yaw, cx: q.x, cz: q.z, dx: d.dx, dz: d.dz, v: Math.hypot(x - s.x, z - s.z) + d.cost }); }
  for (const q of list.sort((a, b) => a.v - b.v)) {
    let ok = true;
    for (let a = -2; ok && a <= 2; a++) { const u = q.cx + Math.abs(q.dz) * a, w = q.cz + Math.abs(q.dx) * a, c = idx(u, w); ok = !st.doorAt.has(c) && !st.windowAt.has(c) && !!st.plan.get(c)?.some(k => k.alive);
      for (let out = 1; ok && out <= 3 && Math.abs(a) < 2; out++) { const o = idx(u + q.dx * out, w + q.dz * out); ok = st.obstacle(o) === 'free' && !st.cells.has(o) && !st.doorAt.has(o) && !sim.floors.porch.has(o) && !sim.indoors(cellX(o), cellZ(o)); } }
    if (!ok) continue; const x = q.x + q.dx * 0.7, z = q.z + q.dz * 0.7; // where you stand to work it
    if (!sim.nav.isOpen(x, z) || cluttered(sim, x, z, 0.5) || sim.containers.some(c => !c.gone && Math.hypot(c.x - x, c.z - z) < 1.3) || sim.cars.some(c => Math.hypot(c.x - x, c.z - z) < 3.5) || !wayOut(sim, s.b, x, z)) continue;
    return { x: q.x, z: q.z, yaw: q.yaw };
  }
  return null;
}
/** Can you walk from here to well clear of the building, opening doors if need be? Not so in a walled-in corner. */
function wayOut(sim: Sim, b: Building, x: number, z: number) {
  const start = cellAt(x, z), seen = new Set([start]), q = [start], step = cellAt(x, z + 0.5) - start;
  for (const c of q) {
    const u = cellX(c), w = cellZ(c); if (u < b.x0 - 8 || u > b.x1 + 8 || w < b.z0 - 8 || w > b.z1 + 8) return true;
    if (q.length > 6000) break;
    for (const n of [c + 1, c - 1, c + step, c - step]) { if (seen.has(n)) continue; seen.add(n); const cost = sim.nav.cost.at(n); if (cost > 0 && (cost <= 2 || sim.st.obstacle(n) === 'door')) q.push(n); }
  }
  return false;
}
/** How loud and how dull the dusk siren is, d metres off; null: there is none anywhere. It never drops out, it is the warning. */
export const carries = (d: number | null) => d === null || d > 700 ? { vol: 0.22, cut: 900, distant: true } : { vol: 0.24 + 0.36 / (1 + (d / 220) ** 1.6), cut: 900 + 5100 / (1 + d / 120), distant: false };
