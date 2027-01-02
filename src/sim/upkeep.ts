// Looking after guns and magazines: dirt, jams and clearing them, and filling magazines from half-empty ones.
import { weapon, type GunId } from './config.ts';
import { ITEMS, magCap, type Gun, type Item } from './items.ts';
import type { ReloadStep } from './player.ts';
import type { Rng } from './rng.ts';

/** What is wrong with a gun. dud: a bad round is in the chamber, and you only find out when you pull the trigger (click). stuck: an empty case is caught. double: two rounds jammed in together. */
export const JAM = { hidden: -1, none: 0, dud: 1, stuck: 2, double: 3 } as const;
/** shots: how many take a gun from clean to filthy. Guns not listed (revolver, double barrel, sawn-off) have nothing to jam.
 *  The chance is then scaled by the gun's own `fault`.
 *  chance per shot: `rare` when clean, up to `worst` when filthy, only starting to climb past `fine`. quiet: a suppressor blows more dirt back.
 *  clear, clean, round: seconds to clear a jam, clean a gun, and move one round between magazines. cloth: used up by a cleaning. */
export const UPKEEP = {
  shots: { pistol: 650, smg: 950, carbine: 800, ak: 1625, lmg: 1750, shotgun: 425, rifle: 325,
    mosin: 250, obrez: 180, svt: 260, saiga9: 700, saiga: 900, auto12: 500, aksu: 650, ak12: 1100, rpk: 1500, svd: 600, vss: 550 } as Partial<Record<GunId, number>>,
  rare: 0.0004, worst: 0.035, fine: 20, quiet: 1.5, clear: 0.75, unseat: 0.35, clean: 7, cloth: 1, round: 0.3,
};
export const canJam = (g: Gun) => !!UPKEEP.shots[g.def.id];
export const jamChance = (g: Gun) => canJam(g) ? g.def.fault * (UPKEEP.rare + UPKEEP.worst * (Math.max(0, g.dirt - UPKEEP.fine) / (100 - UPKEEP.fine)) ** 2) : 0;
/** A shot was fired: more dirt, and now and then it goes wrong. Returns what you notice at once. */
export function foul(g: Gun, quiet: boolean, r: Rng): number {
  if (!canJam(g)) return JAM.none;
  g.dirt = Math.min(100, Math.round((g.dirt + 100 / UPKEEP.shots[g.def.id]! * (quiet ? UPKEEP.quiet : 1)) * 1000) / 1000);
  const bad = r.next() < jamChance(g), k = r.next(); if (!bad || !(g.chamber || g.mag)) return JAM.none;
  g.jam = k < 0.3 ? JAM.hidden : k < 0.78 || g.def.feed !== 'mag' ? JAM.stuck : JAM.double;
  return Math.max(0, g.jam);
}
/** What it takes to clear it. A double feed means taking the magazine out first. */
export const clearSteps = (g: Gun): ReloadStep[] => g.jam === JAM.double
  ? [{ name: 'unseat', dur: g.def.t.out + UPKEEP.unseat }, { name: 'clear', dur: UPKEEP.clear + g.def.t.rack }, { name: 'reseat', dur: g.def.t.in }]
  : [{ name: 'clear', dur: UPKEEP.clear }];
/** The gun runs again. Returns true when a live round was thrown out to do it. */
export function cleared(g: Gun): boolean {
  const live = g.jam === JAM.dud || g.jam === JAM.double; g.jam = JAM.none;
  if (live) g.chamber = false; if (!g.chamber && g.mag) { g.mag--; g.chamber = true; }
  return live;
}

/** The next round to move: from the emptiest magazine into the fullest one that has room, starting with what the gun in hand takes. */
export function nextRound(inv: Item[], first?: GunId): [from: Item, to: Item] | null {
  const kinds = [...new Set(inv.flatMap(i => ITEMS[i.id].mag ?? []))].sort((a, b) => +(!!first && weapon(b).ammo === weapon(first).ammo) - +(!!first && weapon(a).ammo === weapon(first).ammo)); // guns share magazines
  for (const k of kinds) {
    const l = inv.filter(i => ITEMS[i.id].mag === k && i.rounds! > 0 && i.rounds! < magCap(i.id)).sort((a, b) => b.rounds! - a.rounds!);
    if (l.length > 1) return [l[l.length - 1], l[0]];
  }
  return null;
}
/** Move one round. An emptied magazine is thrown away, as it is when you reload. */
export function moveRound(inv: Item[], first?: GunId): boolean {
  const m = nextRound(inv, first); if (!m) return false;
  m[0].rounds!--; m[1].rounds!++; if (!m[0].rounds) inv.splice(inv.indexOf(m[0]), 1);
  return true;
}
