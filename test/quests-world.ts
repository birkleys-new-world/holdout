// A quiet world with one player, and the steps the quest tests share.
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { type Site } from '../src/sim/quests.ts';
import { QUEST } from '../src/sim/quest-data.ts';
import { docOf, isOpen } from '../src/sim/story.ts';

await RAPIER.init();

export function world(seed = 4) {
  const sim = new Sim(seed), p = sim.addPlayer(1), log: any[] = []; sim.autoTiles = false; sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.god = true; sim.dev.ghost = true;
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x + 5, az: p.z, ...inp }]])); log.push(...sim.events); sim.events.length = 0; } };
  const beside = (s: { x: number; z: number }) => { sim.teleport(p, s.x + 0.9, s.z); run(0.2); };
  const look = (s: Site) => { beside(s); assert.equal((p.interact as any)?.s?.id, s.id, `E on the ${s.kind}`); run(0.05, { use: true, ax: s.x, az: s.z }); run(QUEST.look + 0.2, { ax: s.x, az: s.z }); };
  const read = (id: string) => { const n = sim.story.extra.find(n => n.id === id)!; assert.ok(isOpen(sim, docOf(sim, id)!), `${id} is there to read`); sim.teleport(p, n.x, n.z); run(0.2); assert.equal((p.interact as any)?.n?.id, id); run(0.05, { use: true, ax: n.x, az: n.z }); run(1.4, { ax: n.x, az: n.z }); assert.ok(sim.story.read.includes(id), `${id} read`); };
  const card = (id: string) => sim.quests.cards().find(c => c.id === id)!, banners = () => log.filter(e => e.t === 'banner').map(e => e.big);
  return { sim, p, Q: sim.quests, log, run, beside, look, read, card, banners };
}
