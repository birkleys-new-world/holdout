// What a base does for you: how good its workshop is, its stores as one, loadouts and surgery.
import { STORE } from './config.ts';
import { STORE_KINDS, weightOf, type Item, type ItemId } from './items.ts';
import type { AttId, GunId } from './config.ts';
import type { Container, Sim } from './sim.ts';
import type { Player } from './player.ts';

export const isStore = (k: string) => (STORE_KINDS as readonly string[]).includes(k);
/** A saved loadout: what you want on you. Kinds and numbers, not particular things. */
export interface Kit { name: string; guns: ({ id: GunId; att: AttId[] } | null)[]; melee?: ItemId; vest?: ItemId; pack?: ItemId; items: [ItemId, number][] }
export const KITS = 3;
/** Kilos this holds, and how many are free. */
export const holds = (c: Container) => STORE.free.includes(c.kind) ? Infinity : STORE.holds[c.kind] ?? STORE.other;
export const roomIn = (c: Container) => holds(c) - weightOf(c.items);

// Stubs: the base work fills these in. The screens and the sleep code only call them.
/** 0 no workbench in reach of here, 1 a workbench, 2 with a tool wall, 3 with a machine shop too. */
export function tierAt(_sim: Sim, _x: number, _z: number): 0 | 1 | 2 | 3 { return 0; }
/** Every store of the base you are in (bench and built storage within BASE_R of its workbench), nearest first. Empty away from a base. */
export function storesAt(_sim: Sim, _p: { x: number; z: number }): Container[] { return []; }
/** Why you can't make this here, or null. Crafting pays from your pack, then from every store of the base. */
export function whyNotCraft(_sim: Sim, _p: Player, _id: ItemId): string | null { return null; }
/** What is missing for a loadout, in words. Empty when it is all here. */
export function missing(_sim: Sim, _p: Player, _k: Kit): string[] { return []; }
/** Would surgery do them good? */
export function needsSurgery(_q: Player): boolean { return false; }
export type Stored = Item;
