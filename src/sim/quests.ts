// Quests: one main quest (find the stolen AI's weights) and side quests you take on when you feel ready.
// Nothing here has a deadline, and ignoring or setting aside a quest never costs anything.
// The main quest is read off the found story (story.ts). Side quests are shared by the squad and decided by the auth copy;
// clients get the whole state whenever `ver` changes. Places come from their own random stream, so no seed's layout moves.
// Texts, numbers and rewards are in quest-data.ts.
import type { Sim } from './sim.ts';

export type SideId = 'scientist' | 'butcher' | 'ghost' | 'mast';
export const SIDES: SideId[] = ['scientist', 'butcher', 'ghost', 'mast'];
/** Things a quest puts in the world, for the screen to draw and E to work on. Pages are ordinary story pages, not sites.
 *  kill: what is left of something the Butcher caught. prints: its huge tracks, leading along yaw. lair: where it sleeps.
 *  camp: the silent team's camp. mast: the broken radio mast's control box. */
export type SiteKind = 'kill' | 'prints' | 'lair' | 'camp' | 'mast';
export interface Site { id: number; q: SideId; kind: SiteKind; x: number; z: number; yaw: number; poi: number }

/** heard: it is in the log. on: the squad has taken it on, so it is on the map and the screen. step: how far along. */
export interface SideState { heard: boolean; on: boolean; step: number; done: boolean }
export interface QuestWire { side: Record<SideId, SideState>; /** sites already looked at or worked on */ seen: number[]; /** the Butcher's health and last known whereabouts */ hp: number; at: [number, number] | null }

/** One entry of the quest log, ready to show. kind 'story': one of the side stories told in notes, listed from its first page on. */
export interface Card {
  id: string; kind: 'main' | 'side' | 'story'; name: string;
  /** the whole quest in one plain sentence */ goal: string;
  /** what to do now */ now: string;
  /** what has been done and what is next, in order */ steps: { text: string; done: boolean }[];
  /** what it is good for; empty for the main quest and the stories */ reward: string;
  /** a fair warning for a hard one, or empty */ warn: string;
  on: boolean; done: boolean;
  /** where to go now, if the squad knows. r: only somewhere within this many metres */ at: { x: number; z: number; name: string; r?: number } | null;
}

export class Quests {
  sites: Site[] = []; side = Object.fromEntries(SIDES.map(k => [k, { heard: false, on: false, step: 0, done: false }])) as Record<SideId, SideState>; seen: number[] = [];
  /** Goes up with every change, so the server knows to send it. */
  ver = 0;
  protected sim: Sim;
  constructor(sim: Sim) { this.sim = sim; }
  /** The quest log: main first, then side quests heard of, then side stories. Cheap enough to call a few times a second, not every frame. */
  cards(): Card[] { return []; }
  /** Is this site there to be seen (a repaired mast stays, prints can go)? */
  shown(_s: Site): boolean { return true; }
  /** Has it been looked at, or repaired? */
  used(s: Site): boolean { return this.seen.includes(s.id); }
}
