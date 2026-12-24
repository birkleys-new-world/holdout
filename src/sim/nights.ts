// Special nights: which night gets one, what the radio says, and the numbers behind each.
import { Rng } from './rng.ts';

export type SpecialNight = 'fog' | 'storm' | 'blackout' | 'siege';
export const SPECIALS: SpecialNight[] = ['fog', 'storm', 'blackout', 'siege'];

/** The first special night, how often one comes after that, and how much of the day is left when the radio warns you. */
export const SPECIAL = { first: 3, every: 2, warn: 0.6 };
/** Lights fade out between near and far metres; eyes do between near and far * 1.3. zombie: how far they still see. */
export const FOG = { near: 7, far: 14, zombie: 0.55 };
/** noise: how far sounds still carry through the rain. bolt: seconds between lightning strikes. */
export const STORM = { noise: 0.55, zombie: 0.8, bolt: [9, 20] as [number, number] };
/** Fewer of the ordinary dead, and brutes to break your walls. */
export const SIEGE = { horde: 0.7, brutes: (n: number) => Math.min(8, 1 + Math.floor(n / 2)) };

export const NIGHT_INFO: Record<SpecialNight, { name: string; radio: string; start: string }> = {
  fog: { name: 'Thick fog', radio: 'You won’t see them coming. String up cans and stay close to your walls', start: 'You can’t see far, and neither can they' },
  storm: { name: 'Storm', radio: 'Rain will drown out the noise, theirs and yours. Watch for them when the lightning strikes', start: 'Sounds don’t carry in this rain. Watch by the lightning' },
  blackout: { name: 'Blackout', radio: 'The grid goes down after dark. Fuel a generator, and guard every side', start: 'Every lamp in town is out. They come from all sides' },
  siege: { name: 'Brute siege', radio: 'Big ones are heading your way. Plate your walls and save your heavy ammo', start: 'Brutes are coming to break your walls down' },
};

/** One shuffled round of all four. The siege never opens the first round, and no night repeats across rounds. */
function round(seed: number, k: number): SpecialNight[] {
  const r = new Rng((seed ^ Math.imul(k + 1, 0x6d2b79f5)) >>> 0), l = SPECIALS.slice();
  for (let i = l.length - 1; i > 0; i--) { const j = r.int(i + 1); [l[i], l[j]] = [l[j], l[i]]; }
  if (l[0] === (k ? round(seed, k - 1)[3] : 'siege')) [l[0], l[1]] = [l[1], l[0]];
  return l;
}
/** What kind of night follows this day, the same for everyone with this seed. */
export function specialOf(seed: number, day: number): SpecialNight | null {
  const k = (day - SPECIAL.first) / SPECIAL.every;
  return k >= 0 && Number.isInteger(k) ? round(seed, Math.floor(k / 4))[k % 4] : null;
}
