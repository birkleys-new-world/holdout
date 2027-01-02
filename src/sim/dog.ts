// A dog for the base. You find it out in the world, lead it home on a rope once, and from then on it lives
// indoors and never leaves: it tells you by ear when the dead are coming, and when they are already inside.
// The server (or a solo game) runs it; co-op clients are sent what it is doing. Numbers live in config.ts (DOG).
import type { Sim } from './sim.ts';

/** stray: waiting where you find it. lead: on the rope, on its way home. home: lives there now. dead: the body stays. */
export type DogState = 'stray' | 'lead' | 'home' | 'dead';
/** rest: lying down. idle: on its feet. walk. alert: has heard something outside. alarm: they are in the house. */
export type DogMood = 'rest' | 'idle' | 'walk' | 'alert' | 'alarm';
/** by: the player holding the rope, 0 for nobody. hush: seconds it will still keep quiet about things outside. look: picks its coat and name. */
export interface Dog { id: number; name: string; look: number; x: number; z: number; yaw: number; hp: number; state: DogState; mood: DogMood; by: number; hush: number }
/** What it sounds like. whine: a stray calling. bark: something is coming. alarm: they are inside. hush: told to be quiet. happy: settled in, or greeted. */
export type DogSound = 'whine' | 'bark' | 'alarm' | 'hush' | 'happy' | 'yelp' | 'die';

export class Dogs {
  list: Dog[] = [];
  private sim: Sim;
  constructor(sim: Sim) { this.sim = sim; }
  /** The one that lives with you, if any. */
  get home(): Dog | null { return this.list.find(d => d.state === 'home') ?? null; }
}
