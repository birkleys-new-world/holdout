// Practice: a small safe yard, played alone, for the optional tutorial and the shooting range. No DOM and no network here.
// The screen side is view/practice.ts; it only uses what is exported from this file.
import type { GunId } from './config.ts';
import type { Player, PlayerInput } from './player.ts';
import { Sim } from './sim.ts';

export type PracticeMode = 'tutorial' | 'range';
/** Things only the screen knows about: the page reports them so a lesson can finish. */
export type Signal = 'pack' | 'map' | 'journal' | 'zoom' | 'wheel' | 'throwwheel' | 'scope' | 'low';
export type TargetKind = 'still' | 'moving';
export interface PracticeView {
  mode: PracticeMode;
  /** The lesson on show. text may hold <kbd>R</kbd> tags with the ORIGINAL key names; the page runs it through settings.tags() and settings.words(). */
  id: string; title: string; text: string;
  /** How far into this lesson: n of `of`. of is 1 for do-it-once lessons. */
  n: number; of: number;
  /** Lesson number (from 0) and how many there are. */
  index: number; total: number;
  /** Just finished this lesson: shown ticked for a moment before the next one comes up. */
  ticked: boolean;
  /** Every lesson is behind you. Nothing ends: you can stay and play about. */
  finished: boolean;
  chapters: { name: string; /** index of its first lesson */ at: number; count: number; done: number }[];
  /** Where the lesson wants you to go, if anywhere. */
  goal: { x: number; z: number } | null;
  /** The range's score since the last reset. best: longest run of hits without a miss. */
  score: { shots: number; hits: number; heads: number; downs: number; best: number };
  targets: TargetKind;
}

export class Practice {
  mode: PracticeMode; sim: Sim;
  constructor(mode: PracticeMode) { this.mode = mode; this.sim = new Sim(1); }
  /** Once, after sim.addPlayer: where they stand and what they carry. */
  begin(_p: Player) { /* stub */ }
  /** Every tick, straight after sim.step and before sim.events is emptied. */
  tick(_input: PlayerInput) { /* stub */ }
  signal(_s: Signal) { /* stub */ }
  /** Tutorial: leave this lesson, go back one, or jump to any. */
  skip() { /* stub */ }
  back() { /* stub */ }
  goto(_index: number) { /* stub */ }
  /** Range: take a gun from the rack with plenty of ammunition, pick how targets behave, start the score again. */
  gun(_id: GunId) { /* stub */ }
  setTargets(_k: TargetKind) { /* stub */ }
  reset() { /* stub */ }
  view(): PracticeView {
    return { mode: this.mode, id: 'stub', title: 'Practice', text: 'Press <kbd>R</kbd>', n: 0, of: 1, index: 0, total: 1, ticked: false, finished: false, chapters: [], goal: null, score: { shots: 0, hits: 0, heads: 0, downs: 0, best: 0 }, targets: 'still' };
  }
}
