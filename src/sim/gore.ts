// What the dead leave behind: the bodies and blood that other zombies can smell, and what people can do about them.
// The server decides all of it (sim.auth). Clients get the list and only draw it; the smell at a spot is worked out the same way on both.
import type { Sim } from './sim.ts';

/** One dead zombie. id: the zombie's id (its ragdoll has the same one in Corpse.zid). x, z: where it lies now.
 *  blood: 0 to 1, how strongly it still smells. by: the player dragging it, or 0. burn: seconds it will still burn, 0 when not alight. */
export interface Body { id: number; x: number; z: number; blood: number; by: number; burn: number }
/** Blood soaked into the ground. It stays when a body is moved. str: 0 to 1 and over, as kills add up. */
export interface Stain { id: number; x: number; z: number; str: number }

/** Why zombies near you are on their way, as told to one player. */
export type Why = 'noise' | 'gore' | 'wound' | 'trail' | 'cry';
/** Sent to one player when zombies nearby set off because of something. n: how many. (x, z): what drew them, not where they are. */
export interface DrawnEvent { t: 'drawn'; p: number; why: Why; n: number; x: number; z: number }

/** How bad it smells at a spot. str: 0 to 1, for a gauge. reach: metres it carries in still air. (x, z): the middle of it. */
export interface Reek { str: number; reach: number; x: number; z: number }

export class Gore {
  sim: Sim; bodies = new Map<number, Body>(); stains = new Map<number, Stain>();
  constructor(sim: Sim) { this.sim = sim; }
  /** The smell hanging over a spot, for the HUD and the dev tools: null when there is none to speak of. Works on clients too. */
  reek(_x: number, _z: number): Reek | null { return null; }
  /** The body within reach of someone on foot, if any. */
  near(_x: number, _z: number, _r: number): Body | null { return null; }
}
