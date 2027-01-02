// Radio missions are switched off: a radio has nothing to offer and nothing is owed at night, but it still brings people back and ends the story.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { SIDES } from '../src/sim/quests.ts';
import { KINDS, MISSION } from '../src/sim/missions.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { startCall } from '../src/sim/rescue.ts';
import { Sim } from '../src/sim/sim.ts';
import { openNotes, readyEnding } from '../src/sim/story.ts';

await RAPIER.init();

function world() {
  const sim = new Sim(4), p = sim.addPlayer(1), log: any[] = []; sim.autoTiles = false; sim.day = 7; sim.phaseT = 1e5; sim.dev.god = true; sim.dev.ghost = true;
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x + 5, az: p.z, ...inp }]])); log.push(...sim.events); sim.events.length = 0; } };
  const r = sim.radios[0]; sim.teleport(p, r.x, r.z + 1); run(0.5);
  const tap = () => { run(0.1, { use: true, ax: r.x, az: r.z }); run(3, { ax: r.x, az: r.z }); };
  return { sim, p, r, log, run, tap };
}

test('a radio offers no mission, on any day, however often you ask', () => {
  const { sim, log, tap } = world(), M = sim.missions; assert.equal(MISSION.on, false); sim.story.notes.length = sim.story.extra.length = 0; for (const k of SIDES) sim.quests.side[k].heard = true; /* a radio tells of side quests (quests2.test.ts): heard them all, so only missions could answer */
  for (let i = 0; i < 3; i++) { tap(); assert.ok(!M.cur && !M.offer); sim.day += 2; }
  assert.ok(log.some(e => e.t === 'msg' && /static/.test(e.text)), 'it says so'); for (const k of KINDS) assert.ok(!M.force(k), k);
});

test('nothing is owed at nightfall, not even a debt left from before', () => {
  const night = (debt: 'more' | 'siege' | 'butcher' | null) => { const { sim } = world(); sim.missions.debt = debt; assert.deepEqual(sim.missions.nightfall(), { debt: null, text: '' }); sim.startNight(); return sim.toSpawn; };
  const plain = night(null); for (const d of ['more', 'siege', 'butcher'] as const) assert.deepEqual(night(d), plain, d); assert.ok(!plain.includes('butcher'));
});

test('calling for rescue still works', () => {
  const { sim, r, tap } = world(), q = sim.addPlayer(2); q.alive = false; tap(); assert.ok(sim.call, 'on the air'); assert.equal(sim.call!.r, r.id); sim.call!.t = 59.9;
  for (let i = 0; i < 30; i++) sim.step(new Map()); assert.ok(!sim.call); assert.ok(q.alive, 'back');
});

test('the story and the side stories are where they were, and the radio still ends it', () => {
  const { sim, r } = world(); assert.ok(openNotes(sim).length > 0); assert.ok(sim.story.extra.length > 0, 'side pages');
  Object.assign(sim.story.flags, { finale: 1, leave: 1 }); assert.ok(readyEnding(sim)); startCall(sim, r); assert.ok(sim.call?.end);
});
