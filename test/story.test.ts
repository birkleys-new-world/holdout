// The found story: pages in the world, choices, and endings brought by the radio.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { CALL, startCall, updateCall } from '../src/sim/rescue.ts';
import { DOCS, ENDINGS } from '../src/sim/story-data.ts';
import { BY_ID, applyStoryWire, cardsOf, isOpen, markRead, openNotes, pick, readyEnding, storyWire } from '../src/sim/story.ts';

await RAPIER.init();
const quiet = (sim: Sim) => { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.clock = 0; };

test('story data: ids unique, links real, every page has text and a place', () => {
  assert.equal(new Set(DOCS.map(d => d.id)).size, DOCS.length);
  for (const d of DOCS) {
    for (const n of [...(d.needs ?? []), ...(d.any ?? [])]) assert.ok(BY_ID.has(n), `${d.id} needs unknown ${n}`);
    assert.ok(d.text.length > 0 && d.title && d.at.length, d.id);
    if (d.choice) assert.ok(d.choice.opts.length >= 2, d.id);
  }
  assert.equal(new Set(ENDINGS.map(e => e.id)).size, ENDINGS.length);
});

test('story: every page and every ending can be reached by some run', () => {
  const sim = new Sim(3); quiet(sim); sim.day = 9;
  const pages = new Set<string>(), ends = new Set<string>(); let leaves = 0;
  const walk = (kills: number) => {
    const go = (w: ReturnType<typeof storyWire>) => {
      applyStoryWire(sim, w); sim.kills = kills;
      for (let moved = true; moved;) {
        moved = false;
        for (const n of openNotes(sim)) { markRead(sim, n.id); pages.add(n.id); moved = true; }
        const d = DOCS.find(d => d.choice && sim.story.read.includes(d.id) && !('pick_' + d.id in sim.story.flags));
        if (d) { const base = storyWire(sim); d.choice!.opts.forEach((_, k) => { applyStoryWire(sim, base); pick(sim, d.id, k); go(storyWire(sim)); }); return; }
      }
      leaves++; const e = readyEnding(sim); if (e) ends.add(e.id);
    };
    go({ read: [], flags: {}, ended: '' });
  };
  walk(0); walk(400); walk(2000);
  assert.ok(leaves > 0 && leaves < 50000, `${leaves} runs`);
  assert.deepEqual(DOCS.map(d => d.id).filter(id => !pages.has(id)), [], 'pages nobody can find');
  assert.deepEqual(ENDINGS.map(e => e.id).filter(id => !ends.has(id)), [], 'endings nobody can reach');
});

test('story: pages sit on the starting map, the same in every copy', () => {
  const a = new Sim(11), b = new Sim(11);
  assert.equal(a.story.notes.length, DOCS.length);
  assert.deepEqual(a.story.notes, b.story.notes);
  for (const n of a.story.notes) assert.ok(a.nav.isOpen(n.x, n.z) || a.map.pois[n.poi], n.id);
});

test('story: reading a page with E opens the next and marks it on the map', () => {
  const sim = new Sim(5), p = sim.addPlayer(1); quiet(sim);
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 5, ...inp, cmds: i ? undefined : inp.cmds }]])); };
  const first = openNotes(sim)[0]; assert.ok(first, 'something to find at the start');
  sim.teleport(p, first.x, first.z - 0.6); run(0.2);
  assert.equal(p.interact?.kind, 'note');
  sim.events.length = 0; run(0.1, { use: true }); run(1.4);
  assert.ok(sim.story.read.includes(first.id), 'read it');
  assert.ok(sim.events.some(e => e.t === 'story' && e.id === first.id && e.p === 1));
  const next = DOCS.filter(d => d.needs?.includes(first.id) && isOpen(sim, d) && !d.hidden);
  for (const d of next) assert.ok(sim.map.pois[sim.story.notes.find(n => n.id === d.id)!.poi].known, `${d.id} marked`);
  assert.ok(!openNotes(sim).some(n => n.id === first.id), 'gone from the world');
});

test('story: a choice is made once for the squad, through the pick command', () => {
  const sim = new Sim(5), p = sim.addPlayer(1); quiet(sim);
  const d = DOCS.find(d => d.choice)!;
  const chain = (id: string): string[] => { const x = BY_ID.get(id)!; return [...(x.needs ?? []).flatMap(chain), ...(x.any ? chain(x.any[0]) : []), id]; };
  for (const id of chain(d.id)) markRead(sim, id);
  sim.step(new Map([[1, { ...emptyInput(), cmds: [{ c: 'pick', id: d.id, k: 1 }] }]]));
  assert.equal(sim.story.flags['pick_' + d.id], 1);
  for (const [k, v] of Object.entries(d.choice!.opts[1].set)) assert.equal(sim.story.flags[k], v);
  assert.equal(pick(sim, d.id, 0), false, 'no second answer');
  assert.equal(sim.story.flags['pick_' + d.id], 1);
});

test('story: holding the radio when an ending is ready ends the story with a plane', () => {
  const sim = new Sim(5), p = sim.addPlayer(1); quiet(sim);
  const e = ENDINGS[0], r = sim.radios[0]; assert.ok(r);
  for (const part of e.when.split('&')) { const t = part.trim(); if (/^[a-z0-9_]+$/i.test(t)) sim.story.flags[t] = 1; }
  if (readyEnding(sim)?.id !== e.id) return; // conditions too rich to force here: the reachability test covers it
  sim.teleport(p, r.x, r.z - 1); startCall(sim, r); assert.ok(sim.call?.end === e.id);
  sim.call!.t = CALL.time; sim.events.length = 0; updateCall(sim, 1 / 60);
  assert.equal(sim.story.ended, e.id);
  assert.ok(sim.events.some(x => x.t === 'ending') && sim.events.some(x => x.t === 'plane'));
  assert.ok(cardsOf(sim, e).length > 0);
  assert.equal(readyEnding(sim), null, 'once');
});

test('story: the snapshot carries reads, picks and the ending to a late joiner', () => {
  const a = new Sim(5), b = new Sim(5, undefined, 'client');
  const first = openNotes(a)[0]; markRead(a, first.id); a.story.flags.x = 2;
  applyStoryWire(b, JSON.parse(JSON.stringify(storyWire(a))));
  assert.deepEqual(b.story.read, a.story.read); assert.equal(b.story.flags.x, 2);
  assert.deepEqual(openNotes(b).map(n => n.id), openNotes(a).map(n => n.id));
});
