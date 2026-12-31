// Rivers and lakes: wading. Nothing here draws from a random stream, so layouts stay as they were.
// Depth comes from how far the nearest bank is: the edges are ankle deep, the middle is waist-high wading.
// Every bit of water stays crossable; nobody swims or drowns. Bridges and roads are not water cells.
import { level } from './levels.ts';
import { cellAt } from './structures.ts';
import { GROUND } from './worldgen.ts';
import type { Sim } from './sim.ts';

export const WADE = {
  deepAt: 3.5,          // metres from the bank where it is as deep as it gets
  edge: 0.1, mid: 0.5,  // speed lost: depth * edge + depth^2 * mid (0.4 of dry speed at the deepest)
  rain: 0.4,            // share of a splash that the hardest rain covers
  sprint: 0.5,          // no sprinting at this depth or deeper
  prone: 0.25,          // no lying down at this depth or deeper
};
const RINGS = [0.5, 1, 1.5, 2, 2.75, 3.5];
const DIRS = Array.from({ length: 8 }, (_, i) => [Math.sin(i * Math.PI / 4), Math.cos(i * Math.PI / 4)]);

export const isWater = (sim: Sim, x: number, z: number) => !level(x) && sim.groundAt(cellAt(x, z)) === GROUND.water;
/** 0 on dry land, up to 1 in the middle of a river. */
export function depthAt(sim: Sim, x: number, z: number) {
  if (!isWater(sim, x, z)) return 0;
  for (const r of RINGS) for (const [a, b] of DIRS) if (!isWater(sim, x + a * r, z + b * r)) return r / WADE.deepAt;
  return 1;
}
export const speedIn = (depth: number) => 1 - depth * WADE.edge - depth * depth * WADE.mid;
export const wadeSpeed = (sim: Sim, x: number, z: number) => speedIn(depthAt(sim, x, z));
/** How far a footfall in water carries: going carefully is far quieter than splashing through. */
export function splashNoise(depth: number, sprinting: boolean, careful: boolean, rain = 0) {
  return (sprinting ? 14 : careful ? 1.5 + depth * 1.5 : 7 + depth * 4) * (1 - rain * WADE.rain);
}
