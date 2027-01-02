// The quests: where they are laid, the main one, and each simple side quest from start to finish.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Sim } from '../src/sim/sim.ts';
import { PAGES, QUEST } from '../src/sim/quest-data.ts';
import { craft, recipesFor } from '../src/sim/builds.ts';
import { countOf, makeItem, stash } from '../src/sim/items.ts';
import { docOf, isOpen, markRead } from '../src/sim/story.ts';
import { buildYard } from '../src/sim/practice-yard.ts';

import { world } from './quests-world.ts';

await RAPIER.init();

const places = (sim: Sim) => [sim.quests.sites, sim.story.extra.filter(n => n.id.startsWith('q'))];

test('laid the same on host and client, on open ground, the lair far out, for several seeds', () => {
  for (const seed of [1, 2, 7, 11]) {
    const a = new Sim(seed), b = new Sim(seed, undefined, 'client');
    assert.deepEqual(places(a), places(b), `seed ${seed}`);
    const S = a.quests.sites, lair = S.find(s => s.kind === 'lair')!, off = Math.hypot(lair.x - a.map.start.x, lair.z - a.map.start.z);
    assert.ok(off > 140, `lair ${off.toFixed(0)} m from the start, seed ${seed}`);
    assert.equal(S.filter(s => s.kind === 'kill').length, 3); for (const k of ['camp', 'mast'] as const) assert.equal(S.filter(s => s.kind === k).length, 1);
    assert.equal(a.story.extra.filter(n => n.id.startsWith('q')).length, 5);
    for (const s of S) { assert.equal(S[s.id], s); assert.ok(!a.indoors(s.x, s.z), `${s.kind} outdoors`); const round = [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].filter(([u, v]) => a.nav.isOpen(s.x + u, s.z + v)).length; assert.ok(round >= (s.kind === 'mast' ? 4 : 3), `${s.kind} open, seed ${seed}`); }
    for (const n of a.story.extra.filter(n => n.id.startsWith('q'))) { assert.ok(a.nav.isOpen(n.x, n.z), `${n.id} open, seed ${seed}`); assert.ok(!docOf(a, n.id)!.text.includes('{')); }
    for (const k of S.filter(s => s.kind === 'kill')) { const d = Math.hypot(k.x - lair.x, k.z - lair.z); assert.ok(d > QUEST.butcher.territory && d < 140, `kill ${d.toFixed(0)} m from the lair, seed ${seed}`); }
  }
});

test('the practice yard has no quests and does not mind', () => {
  const sim = new Sim(1, (s, seed) => buildYard(s, seed, () => {})); sim.addPlayer(1); for (let i = 0; i < 30; i++) sim.step(new Map());
  assert.deepEqual(sim.quests.sites, []); assert.deepEqual(sim.quests.cards(), []); for (const r of sim.radios) assert.ok(!sim.quests.onAir(r));
});

test('the main quest is first, always on, and moves as pages are read', () => {
  const { sim, card, Q } = world(), main = () => Q.cards()[0];
  assert.equal(main().id, 'main'); assert.ok(main().on && !main().done); assert.equal(main().steps.length, 1); assert.ok(main().at);
  for (const id of ['lastduty', 'hollis1', 'lev1', 'log9', 'lev3', 'drive']) { const n = main().steps.length; markRead(sim, id); assert.equal(main().steps.length, n + 1, id); assert.ok(main().steps.slice(0, -1).every(s => s.done)); }
  sim.story.flags.weights = 1; markRead(sim, 'mast'); assert.match(card('main').now, /radio/); assert.ok(card('main').at);
  sim.story.ended = 'x'; assert.ok(card('main').done);
});

test('side stories are listed from their first page', () => {
  const { sim, Q } = world(), first = sim.story.extra.find(n => /^sq.*_0$/.test(n.id))!; assert.ok(!Q.cards().some(c => c.kind === 'story'));
  markRead(sim, first.id); const c = Q.cards().find(c => c.kind === 'story')!; assert.ok(c.on && !c.done && c.at); assert.equal(c.reward, 'Something hidden at the end');
});

test('the doctor’s notes, start to finish, and the recipes they teach; setting aside costs nothing', () => {
  const { sim, p, Q, run, read, card, banners } = world();
  p.inv = []; stash(p.inv, makeItem('cloth', 10)); stash(p.inv, makeItem('bottle', 4)); const locked = () => craft(sim, p, 'medkit', () => true);
  assert.equal(locked(), 'You don’t know how to make that yet'); assert.ok(!recipesFor(sim).some(r => r.id === 'medkit' || r.id === 'pills'));
  assert.ok(!Q.take('scientist', true), 'not one you haven’t heard of');
  read('qsci0'); assert.ok(Q.side.scientist.heard && !Q.side.scientist.on); assert.equal(card('scientist').at, null, 'nothing on the map until taken on');
  assert.ok(Q.take('scientist', true)); const at = card('scientist').at!; assert.ok(at); assert.ok(Q.take('scientist', false));
  const before = JSON.stringify([p.hp, p.inv]); const night = sim.missions.nightfall(); assert.deepEqual([night, Q.side.scientist.step, JSON.stringify([p.hp, p.inv])], [{ debt: null, text: '' }, 1, before]);
  read('qsci1'); read('qsci2'); run(0.1); assert.ok(Q.side.scientist.done && !Q.side.scientist.on); assert.ok(card('scientist').done); assert.ok(banners().includes('You have her recipes'));
  assert.equal(recipesFor(sim).filter(r => r.quest === 'scientist').length, 2); assert.notEqual(locked(), 'You don’t know how to make that yet');
});

test('silent team: the camp, two pages, their box and the suppressor', () => {
  const { sim, Q, look, read, card } = world(), camp = Q.sites.find(s => s.kind === 'camp')!;
  assert.ok(!isOpen(sim, PAGES.ghost[1])); look(camp); assert.ok(Q.side.ghost.heard); assert.equal(card('ghost').steps[0].done, true);
  read('qgst0'); const boxes = sim.containers.length; read('qgst1'); assert.ok(Q.side.ghost.done); assert.equal(sim.containers.length, boxes + 1);
  assert.ok(sim.containers[boxes].items.some(i => i.id === 'suppressor')); assert.ok(recipesFor(sim).some(r => r.id === 'suppressor'));
});

test('the mast needs the parts and a held E, then shows every place', () => {
  const { sim, p, Q, run, beside, log } = world(), mast = Q.sites.find(s => s.kind === 'mast')!, tap = { use: true, ax: mast.x, az: mast.z };
  beside(mast); p.inv = []; run(0.05, tap); run(0.2); assert.ok(!p.action); assert.ok(log.some(e => e.t === 'msg' && /battery/.test(e.text)));
  stash(p.inv, makeItem('battery', 1)); stash(p.inv, makeItem('scrap', 6));
  run(2, tap); assert.equal(p.action?.kind, 'site'); run(0.3); assert.ok(!p.action, 'let go'); assert.equal(countOf(p.inv, 'scrap'), 6);
  run(QUEST.work + 0.3, tap); assert.ok(Q.side.mast.done); assert.equal(countOf(p.inv, 'scrap'), 2); assert.equal(countOf(p.inv, 'battery'), 0);
  assert.ok(Q.shown(mast) && !Q.usable(mast)); assert.ok(sim.map.pois.every(q => q.known));
});

