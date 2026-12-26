// Which storey a spot belongs to. See floors.ts for the idea: storey k of a building is kept k * OFF metres east of where it really stands.
import { CELL, STRIDE } from './config.ts';

/** How far east each storey is kept, and how high one really is. OFF is a whole number of map tiles. */
export const OFF = 8192, STOREY = 2.6, TOP = 4; // four floors at most, and a roof to stand on
/** Nobody walks this far from the start: beyond it the next storey's land begins. */
export const EDGE = 3900;
export const level = (x: number) => { const k = Math.round(x / OFF); return k > 0 ? Math.min(k, TOP) : 0; };
/** The same place on the ground. */
export const flat = (x: number) => x - level(x) * OFF;
/** x brought to the storey that `like` is on. */
export const onto = (x: number, like: number) => x + (level(like) - level(x)) * OFF;
export const levelOf = (c: number) => { const k = Math.round((c % STRIDE - STRIDE / 2) / (OFF / CELL)); return k > 0 ? Math.min(k, TOP) : 0; };
