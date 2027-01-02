// Who lived or worked here decides what is left. items.ts says what a kind of container may hold; this says what the place makes of it.
// Like rareFinds, it throws its own dice, so nothing else in the world moves.
import type { ContainerKind, Item } from './items.ts';

/** What sort of place a container stands in. */
export type Place = 'farm' | 'rural' | 'town' | 'flat' | 'police' | 'military' | 'hospital' | 'clinic' | 'pharmacy' | 'hunting' | 'shop' | 'school' | 'fire' | 'industry' | 'wild' | 'nurseflat' | 'vaultflat' | 'holdout';

/** Make a container's contents suit its place. Changes `items` and returns it. */
export function settle(_seed: number, _kind: ContainerKind, _place: Place, items: Item[]): Item[] { return items; }
