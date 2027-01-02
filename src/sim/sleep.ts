// Sleep and tiredness: how tired you are, what it does to you, lying down, what wakes you, and how time passes meanwhile.
import { SLEEP } from './config.ts';
import type { Sim } from './sim.ts';
import type { Player } from './player.ts';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 0 fine to 1 at the end of your strength. p.tired is hours awake. */
export const weary = (p: Player) => clamp((p.tired - SLEEP.fresh) / (SLEEP.spent - SLEEP.fresh), 0, 1);
export const asleep = (p: Player) => p.sleep > 0;
// Stubs: the sleep work fills these in.
/** The ways in to the room or building a bed stands in that nothing holds shut, in words ("an open window"), for the hint at the bed. Empty: as safe as it gets. */
export function waysIn(_sim: Sim, _x: number, _z: number): string[] { return []; }
