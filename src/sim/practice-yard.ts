// The practice yard: a walled 60 x 50 m lot. Screen-up is -z. Start south-west, shed north-west, firing line south-east shooting north.
import { GRID, HALF, ROWS, type Mat } from './config.ts';
import { makeItem, type ContainerKind, type Item } from './items.ts';
import type { Sim } from './sim.ts';
import { cellAt, type Door, type Window, type WallSpec } from './structures.ts';
import { GROUND, type WorldMap } from './worldgen.ts';

export const BOUNDS = { x: 30, z: 25 };
export const START = { x: -12, z: 15 };
export const SHED = { x0: -24, z0: -10, x1: -14, z1: 0 };
export const FENCE = { x0: -26, x1: -16, z: 7 };
export const FIRING = 18;
/** The range's four lanes, 8, 15, 25 and 40 m from the firing line. A moving target slides `SWAY` to each side. */
export const LANES = [{ x: 6, z: FIRING - 8 }, { x: 12, z: FIRING - 15 }, { x: 18, z: FIRING - 25 }, { x: 24, z: FIRING - 40 }];
export const SWAY = 2;
export interface Crate { kind: ContainerKind; x: number; z: number; id: number; fill: () => Item[] }
export interface Yard { door: Door; board: Window; vault: Window; loot: Crate; bench: Crate }

const LOOT = () => [makeItem('bandage', 2), makeItem('pills', 2), makeItem('rifleMag'), makeItem('bottle', 2), makeItem('cloth', 4)];

export function buildYard(sim: Sim, seed: number, out: (y: Yard) => void): WorldMap {
  const ground = new Uint8Array(GRID * GRID);
  const paint = (x0: number, z0: number, x1: number, z1: number, t: number) => { for (let z = z0; z < z1; z += 0.5) for (let x = x0; x < x1; x += 0.5) ground[(Math.floor(z * 2) + HALF) * GRID + Math.floor(x * 2) + HALF] = t; };
  paint(-BOUNDS.x, -BOUNDS.z, BOUNDS.x, BOUNDS.z, GROUND.grass);
  paint(-15, 12, 0, 18, GROUND.dirt);
  for (const l of LANES) paint(l.x - 2.5, l.z - 1, l.x + 2.5, FIRING - 1, GROUND.dirt);
  paint(2, FIRING - 1, 28, FIRING + 2, GROUND.gravel);
  paint(SHED.x0, SHED.z0, SHED.x1, SHED.z1, GROUND.wood);

  /** A straight run of wall cells along x or z, added to a spec. rows: which of the five are filled. */
  const line = (spec: WallSpec, axis: 'x' | 'z', fixed: number, a0: number, a1: number, mat: Mat, rows: number[]) => {
    const cells: number[] = [];
    for (let a = a0; a < a1; a += 0.5) {
      const c = axis === 'x' ? cellAt(a + 0.25, fixed) : cellAt(fixed, a + 0.25), was = spec.get(c);
      spec.set(c, { mat, x: axis === 'x' || !!was?.x, z: axis === 'z' || !!was?.z, ext: true, rows: Array.from({ length: ROWS }, (_, r) => rows.includes(r)) });
      cells.push(c);
    }
    return cells;
  };
  const edge: WallSpec = new Map(), fence: WallSpec = new Map(), shed: WallSpec = new Map(), B = BOUNDS;
  for (const z of [-B.z - 0.25, B.z + 0.25]) line(edge, 'x', z, -B.x - 0.5, B.x + 0.5, 'concrete', [0, 1, 2]);
  for (const x of [-B.x - 0.25, B.x + 0.25]) line(edge, 'z', x, -B.z, B.z, 'concrete', [0, 1, 2]);
  sim.st.build(edge);
  line(fence, 'x', FENCE.z + 0.25, FENCE.x0, FENCE.x1, 'wood', [0, 1]);
  sim.st.build(fence);

  const { x0, z0, x1, z1 } = SHED, full = [0, 1, 2, 3, 4];
  line(shed, 'x', z0 + 0.25, x0, x1, 'brick', full); line(shed, 'x', z1 - 0.25, x0, x1, 'brick', full);
  line(shed, 'z', x0 + 0.25, z0, z1, 'brick', full); line(shed, 'z', x1 - 0.25, z0, z1, 'brick', full);
  const doorCells = line(shed, 'x', z1 - 0.25, -22, -20.5, 'brick', [4]), vaultCells = line(shed, 'x', z1 - 0.25, -18, -16.5, 'brick', [0, 1, 4]);
  const boardCells = line(shed, 'z', x1 - 0.25, -6, -4.5, 'brick', [0, 1, 4]);
  sim.st.build(shed, 0xc7b48c, { x0, z0, x1, z1, kind: 'gable', color: 0x7a4a3a, total: 0, gone: false });
  const door = sim.st.addDoor(doorCells, 'x'), vault = sim.st.addWindow(vaultCells, 'x'), board = sim.st.addWindow(boardCells, 'z');
  vault.glass = false;

  const crate = (kind: ContainerKind, x: number, z: number, fill: () => Item[]): Crate => ({ kind, x, z, fill, id: sim.addContainer(kind, x, z, 0, fill()).id });
  const loot = crate('toolbox', -8, 12, LOOT), bench = crate('bench', -22, -8, () => []);
  sim.containers[bench.id].searched = true;

  // The gun rack behind the firing line, and a bit of clutter.
  for (const x of [8, 11, 14]) sim.addProp('table', x, 22.5);
  sim.addProp('shelf', 17, 23.5); sim.addProp('crate', 5, 22.5); sim.addProp('crate', 20, 22.5); sim.addProp('crate', 20.8, 22.8);
  sim.addProp('crate', -27, -20); sim.addProp('hay', -2, -22); sim.addProp('hay', 1, -22);

  out({ door, board, vault, loot, bench });
  return { seed, ground, roads: [], pois: [], lamps: [], buildings: [{ kind: 'cabin', ...SHED }], trees: [], rocks: [], tents: [], start: { ...START } };
}
