// Side stories and side lore: seeded per tile, the same on every copy, every chain completable, caches that appear.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Sim } from '../src/sim/sim.ts';
import { applyStoryWire, docOf, isOpen, markRead, openNotes, pick, storyWire, type Doc } from '../src/sim/story.ts';
import { LORE, QUESTS } from '../src/sim/side-data.ts';
import { renderLore, renderQuest, sideRng } from '../src/sim/side.ts';
import type { Poi } from '../src/sim/worldgen.ts';

await RAPIER.init();
const quiet = (sim: Sim) => { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.clock = 0; };
const docsOf = (sim: Sim) => [...sim.story.docs.values()];
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const quests = (sim: Sim) => { const m = new Map<string, Doc[]>(); for (const d of docsOf(sim)) if (d.side!.q !== 'lore' && !d.side!.q.startsWith('quest-') /* the side quests' pages have their own test */) m.set(d.side!.q, [...(m.get(d.side!.q) ?? []), d]); return m; };

test('side data: every template renders with no slot left, at a sane length', () => {
  const kinds = ['town', 'farm', 'cabin', 'clinic', 'military', 'herders'] as const;
  const pois: Poi[] = kinds.map((kind, id) => ({ id, kind, name: `Place ${id} [${kind}]`, x: 0, z: 0, r: 16, known: false, special: false }));
  assert.ok(QUESTS.length >= 12 && QUESTS.length <= 16, `${QUESTS.length} quest templates`);
  assert.ok(LORE.length >= 30 && LORE.length <= 40, `${LORE.length} lore templates`);
  assert.equal(new Set(QUESTS.map(q => q.key)).size, QUESTS.length); assert.equal(new Set(LORE.map(l => l.key)).size, LORE.length);
  for (let s = 0; s < 25; s++) {
    QUESTS.forEach((t, i) => {
      assert.ok(t.steps.length >= 2 && t.steps.length <= 4, t.key);
      const r = sideRng(s, 0, 0, i), at = t.steps.map((_, k) => pois[(k + s) % pois.length]);
      const { docs, label } = renderQuest(t, r, at, s % 2 ? 'Town [T]' : '', 'sq0_0_' + i);
      for (const d of docs) {
        const all = [d.title, d.by, d.date ?? '', d.text, d.side!.title, label, ...(d.choice ? [d.choice.q, ...d.choice.opts.flatMap(o => [o.label, o.text])] : [])].join('\n');
        assert.ok(!all.includes('{') && !all.includes('}'), `${t.key}: ${all.match(/\{\w*\}?/)?.[0]}`);
        assert.ok(words(d.text) >= 25 && words(d.text) <= 170, `${t.key} ${d.id}: ${words(d.text)} words`);
      }
    });
    LORE.forEach((t, i) => {
      const d = renderLore(t, sideRng(s, 1, 0, i), pois[s % pois.length], '', 'sl0_0_' + i), all = [d.title, d.by, d.date ?? '', d.text].join('\n');
      assert.ok(!all.includes('{') && !all.includes('}'), `${t.key}: ${all.match(/\{\w*\}?/)?.[0]}`);
      assert.ok(words(d.text) >= 25 && words(d.text) <= 170, `${t.key}: ${words(d.text)} words`);
    });
  }
});

test('side: each tile gets 2-3 stories and 3-6 scraps, the same in every copy, without moving the main story', () => {
  const a = new Sim(7), b = new Sim(7, undefined, 'client');
  for (const s of [a, b]) { s.addTile(1, 0); s.addTile(0, -1); }
  assert.deepEqual(a.story.extra, b.story.extra);
  assert.deepEqual(docsOf(a), docsOf(b));
  for (const [ti, tj] of [[0, 0], [1, 0], [0, -1]]) {
    const pre = `${ti}_${tj}_`, q = new Set(docsOf(a).filter(d => d.id.startsWith('sq' + pre)).map(d => d.side!.q)), l = docsOf(a).filter(d => d.id.startsWith('sl' + pre));
    assert.ok(q.size >= 2 && q.size <= 3, `tile ${pre}: ${q.size} stories`);
    assert.ok(l.length >= 3 && l.length <= 6, `tile ${pre}: ${l.length} scraps`);
  }
  // Every side page sits on its own tile's ground, away from the main story's pages.
  for (const n of a.story.extra) {
    assert.ok(a.nav.isOpen(n.x, n.z) || a.map.pois[n.poi], n.id);
    for (const m of a.story.notes) assert.ok(Math.hypot(m.x - n.x, m.z - n.z) > 1, `${n.id} on top of ${m.id}`);
  }
  // Another seed, another set of people.
  const c = new Sim(8);
  assert.notDeepEqual(docsOf(c).map(d => d.text), docsOf(a).filter(d => d.id.startsWith('sq0_0') || d.id.startsWith('sl0_0')).map(d => d.text));
});

test('side: ids are unique across tiles and every note has its page', () => {
  const sim = new Sim(3); sim.addTile(-1, 0); sim.addTile(1, 1);
  const ids = docsOf(sim).map(d => d.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(sim.story.extra.length, ids.length);
  for (const n of sim.story.extra) assert.ok(sim.story.docs.has(n.id), n.id);
  for (const id of ids) assert.ok(id.length < 40, id);
});

test('side: every chain can be walked in order and its cache appears once, on the auth copy only', () => {
  for (const seed of [2, 9]) {
    const sim = new Sim(seed); quiet(sim); sim.addTile(1, 0); sim.addTile(-1, -1);
    const cl = new Sim(seed, undefined, 'client'); cl.addTile(1, 0); cl.addTile(-1, -1);
    for (const [q, steps] of quests(sim)) {
      steps.sort((x, y) => x.id.localeCompare(y.id, 'en', { numeric: true }));
      assert.ok(steps.length >= 2, q);
      for (const [k, d] of steps.entries()) {
        assert.ok(isOpen(sim, d), `${d.id} open in turn`);
        if (k + 1 < steps.length) assert.ok(!isOpen(sim, steps[k + 1]), `${steps[k + 1].id} waits`);
        const boxes = sim.containers.length; sim.events.length = 0;
        markRead(sim, d.id); markRead(cl, d.id);
        if (k + 1 < steps.length) {
          const nx = sim.story.extra.find(n => n.id === steps[k + 1].id)!;
          assert.ok(sim.map.pois[nx.poi].known, `${steps[k + 1].id} marked`);
          continue;
        }
        const w = d.reward!; assert.ok(w && w.items.length, `${q} has a cache`);
        assert.equal(sim.containers.length, boxes + 1, `${q} cache made`);
        const c = sim.containers[boxes]; assert.equal(c.kind, w.kind); assert.ok(c.items.length >= 1);
        assert.ok(Math.hypot(c.x - sim.story.extra.find(n => n.id === d.id)!.x, c.z - sim.story.extra.find(n => n.id === d.id)!.z) < 6, 'next to the last page');
        assert.ok(sim.events.some(e => e.t === 'container' && e.c === c));
        if (d.choice) { assert.ok(pick(sim, d.id, 0)); assert.ok(!pick(sim, d.id, 1)); }
        // Read again (a replayed event or snapshot): no second cache.
        applyStoryWire(sim, storyWire(sim)); markRead(sim, d.id); assert.equal(sim.containers.length, boxes + 1);
      }
    }
    assert.equal(cl.story.paid.length, 0, 'clients never make caches');
  }
});

test('side: reads replicate through the snapshot and through events, even before a client builds the tile', () => {
  const a = new Sim(5), b = new Sim(5, undefined, 'client'), c = new Sim(5, undefined, 'client');
  a.addTile(0, 1); b.addTile(0, 1);
  const lore = docsOf(a).find(d => d.id.startsWith('sl0_1_'))!, q = [...quests(a).values()].find(l => l[0].id.startsWith('sq0_1_'))!;
  markRead(a, lore.id); markRead(a, q[0].id);
  applyStoryWire(b, JSON.parse(JSON.stringify(storyWire(a))));
  assert.deepEqual(b.story.read, a.story.read);
  assert.deepEqual(openNotes(b).map(n => n.id), openNotes(a).map(n => n.id));
  assert.ok(isOpen(b, docOf(b, q[1].id)!), 'next step open on the client');
  // c hasn't built tile (0, 1) yet: the read is kept and the page stays read once the tile arrives.
  markRead(c, q[0].id); c.addTile(0, 1);
  assert.ok(c.story.read.includes(q[0].id) && isOpen(c, docOf(c, q[1].id)!));
  applyStoryWire(c, JSON.parse(JSON.stringify(storyWire(a)))); assert.deepEqual(c.story.read, a.story.read);
});
