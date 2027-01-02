// The flats worth a key (plans.ts draws them): where each key is left, what its tag says, and the caretaker's list of who lived there.
// Everything here comes from the seed and the block's position, on dice of its own, so every copy of a world gets the same.
import { CONTAINERS, makeItem, type ContainerKind, type Item } from './items.ts';
import { level, flat } from './levels.ts';
import { Rng, steadyMath as Math } from './rng.ts';
import type { Sim } from './sim.ts';
import type { Door } from './structures.ts';
import { tileOf } from './tiles.ts';
import type { Building } from './worldgen.ts';

/** Places a key might believably have been left. */
const HIDES = new Set<ContainerKind>(['nightstand', 'desk', 'locker', 'duffel', 'dresser', 'cabinet', 'filing', 'body']);
/** Whose key ends up where, best first; after these, any house, then anywhere on the tile. */
const HAUNTS = { vault: ['police', 'barracks'], nurse: ['clinic', 'hospital'] };

const blockOf = (sim: Sim, x: number, z: number) => sim.map.pois.filter(q => q.kind === 'apartments' && tileOf(q.x) === tileOf(x) && tileOf(q.z) === tileOf(z))[0];
const inside = (b: Building, x: number, z: number, m = 0) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m;

/** The key to a flat with a lock of its own. Its tag names the flat, the block and whose it was. */
export function flatKey(sim: Sim, d: Door): Item {
  const block = blockOf(sim, flat(d.hx), d.hz)?.name ?? 'Apartment block', it = makeItem('flatkey');
  it.door = d.cells[0]; it.tag = `Flat ${d.flat!.no}, ${/\[(.+)\]/.exec(block)?.[1] ?? block}. ${d.flat!.owner}`;
  return it;
}

/** Somewhere to stand in front of it. */
const reachable = (sim: Sim, c: { kind: ContainerKind; x: number; z: number; yaw: number }) => { const o = CONTAINERS[c.kind].h[2] + 0.45; return sim.nav.isOpen(c.x + Math.sin(c.yaw) * o, c.z + Math.cos(c.yaw) * o); };

/** Once a tile is all built, upstairs too: leave each key somewhere on the same tile, away from its block, and the list in the caretaker's room.
 *  first: the tile's first container. Nothing fills or empties these after this. */
export function placeKeys(sim: Sim, first: number, buildings: Building[]) {
  for (const b of buildings) {
    if (b.kind !== 'apartments') continue;
    const r = new Rng((sim.seed ^ Math.imul(Math.round(b.x0 * 2) + 31, 73856093) ^ Math.imul(Math.round(b.z0 * 2) - 17, 83492791)) >>> 0 || 1);
    const doors = sim.st.doors.filter(d => d.flat && inside(b, flat(d.hx), d.hz)).sort((x, y) => x.flat!.no - y.flat!.no), own = doors.filter(d => d.flat!.own);
    const all = sim.containers.slice(first).filter(c => !c.gone && !level(c.x) && HIDES.has(c.kind) && !inside(b, c.x, c.z, 4) && reachable(sim, c)), used = new Set<number>();
    /** What there is to hide it in, building by building, so a hospital's hundred lockers don't drown out the clinic. */
    const where = (kinds: string[]) => buildings.filter(h => kinds.includes(h.kind)).map(h => all.filter(c => !used.has(c.id) && inside(h, c.x, c.z))).filter(l => l.length);
    for (const d of own) {
      const l = [where(HAUNTS[d.flat!.own!]), where(['house']), [all.filter(c => !used.has(c.id))]].find(l => l[0]?.length); if (!l) continue;
      const c = r.pick(r.pick(l)); used.add(c.id); c.items.push(flatKey(sim, d));
    }
    list(sim, r, b, doors);
  }
}

/** The caretaker wrote down who was worth knowing. A page in his room, like any other found page. */
function list(sim: Sim, r: Rng, b: Building, doors: Door[]) {
  const care = b.plan!.sheets[0].rooms.find(q => q.role === 'caretaker'), q = blockOf(sim, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); if (!care || !q) return;
  let spot = { x: (care.x0 + care.x1 + 1) / 4, z: (care.z0 + care.z1 + 1) / 4 };
  for (let t = 0; t < 40; t++) { const x = (care.x0 + 1) / 2 + r.next() * (care.x1 - care.x0 - 1) / 2, z = (care.z0 + 1) / 2 + r.next() * (care.z1 - care.z0 - 1) / 2; if (sim.nav.isOpen(x, z)) { spot = { x, z }; break; } }
  const lines = doors.flatMap(d => { const f = d.flat!; return f.own === 'vault' ? [`${f.no}: ${f.owner}. Keeps guns at home, and more than he should. Changed the lock, would not give me a spare. Try where he served.`]
    : f.own === 'nurse' ? [`${f.no}: ${f.owner}. Has medicine in the bedroom. Her own lock. Leaves a key at work.`.replace('Her own lock. Leaves', f.owner.startsWith('Dr.') ? 'Own lock. Leaves' : 'Her own lock. Leaves')]
    : f.owner === 'Medpunkt' ? [`${f.no}: the medpunkt. Open to anybody.`] : []; });
  const id = `sl${tileOf(q.x)}_${tileOf(q.z)}_90`;
  sim.story.docs.set(id, { id, act: 0, form: 'note', title: 'Residents to look in on', by: 'The caretaker', at: ['apartments'], hidden: true, side: { q: 'lore', title: 'Scraps' }, text: ['If it comes to it, these are the doors worth knocking on.', ...lines, 'The rest opens with my ring.'].join('\n\n') });
  sim.story.extra.push({ id, x: spot.x, z: spot.z, poi: q.id });
}
