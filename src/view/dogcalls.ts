// What the base dog says, as numbers. The sounds (audio.ts) and the model's head (dog.ts) both read this, so what you see
// jerk is what you hear. One event is one whole bout. bark and alarm have to be told apart with your eyes shut: slow, deep
// and separate against fast, high and run together.
import type { DogSound } from '../sim/dog.ts';

/** at: when each voice starts (s). dur: how long it lasts. f0 to f1: its pitch (Hz). vol: how loud within the bout. */
export interface DogCall { at: number[]; dur: number; f0: number; f1: number; vol: number }
export const DOG_CALLS: Record<DogSound, DogCall> = {
  bark: { at: [0, 0.62, 1.26], dur: 0.25, f0: 200, f1: 125, vol: 1 },
  alarm: { at: [0, 0.14, 0.28, 0.43, 0.56, 0.71, 0.84, 0.98, 1.12], dur: 0.16, f0: 520, f1: 370, vol: 0.85 },
  whine: { at: [0, 0.6], dur: 0.5, f0: 620, f1: 900, vol: 0.5 },
  hush: { at: [0], dur: 0.22, f0: 160, f1: 110, vol: 0.45 },
  happy: { at: [0], dur: 0.18, f0: 230, f1: 160, vol: 0.4 },
  yelp: { at: [0, 0.17], dur: 0.16, f0: 1150, f1: 520, vol: 0.8 },
  die: { at: [0, 0.55, 1.2], dur: 0.6, f0: 640, f1: 300, vol: 0.45 },
};
/** The ones you must not miss: louder, carrying further, and on the alerts slider. */
export const warning = (say: DogSound) => say === 'bark' || say === 'alarm';
