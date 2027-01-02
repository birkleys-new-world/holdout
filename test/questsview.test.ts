// The screen half of the quests: the journal, the box top left, the marks and the tips, on hand-made cards.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Card } from '../src/sim/quests.ts';
import { hudQuests, questMarks, questsHtml, siteTip } from '../src/view/questlog.ts';
import { SITE_MODELS } from '../src/view/quests.ts';
import { ICONS } from '../src/view/mapicons.ts';

const card = (id: string, kind: Card['kind'], more: Partial<Card> = {}): Card => ({ id, kind, name: id, goal: 'Do it.', now: `Go on with ${id}.`, steps: [], reward: '', warn: '', on: false, done: false, at: null, ...more });
const main = card('weights', 'main', { name: 'The Weights', on: true, steps: [{ text: 'Found out', done: true }, { text: 'Find the trail', done: false }], at: { x: 100, z: 0, name: 'Station' } });
const doc = card('scientist', 'side', { name: 'The Doctor’s Notes', reward: 'Medkit recipe' });
const butcher = card('butcher', 'side', { name: 'The Butcher', on: true, warn: 'Very strong', at: { x: 0, z: 500, name: 'The woods', r: 100 } });
const ghost = card('ghost', 'side', { name: 'Silent Team', on: true, at: { x: 0, z: 40, name: 'Camp' } });
const mast = card('mast', 'side', { name: 'Dead Mast', on: true, at: { x: 0, z: 900, name: 'Mast' } });
const clean = (h: string) => assert.ok(!/undefined|NaN|\[object/.test(h), h);

test('the journal puts the main quest first and labels main and side', () => {
  const h = questsHtml([doc, butcher, main]); clean(h);
  assert.ok(h.indexOf('Main quest') < h.indexOf('The Butcher') && h.indexOf('The Weights') < h.indexOf('Side quests'));
  assert.ok(h.includes('class="q main"') && h.includes('class="q side"') && h.includes('>Side quest<') && h.includes('Side quest · taken on'));
  assert.ok(h.includes('no deadline and cost nothing') && h.includes('Warning: Very strong') && h.includes('Reward: Medkit recipe') && h.includes('inside the ring on your map'));
  assert.ok(h.includes('✓ Found out') && !h.includes('Find the trail'), 'only what is done is ticked off: the step in hand is the Now line');
});
test('each side quest has the button that fits it, and nothing else has one', () => {
  const h = questsHtml([main, doc, butcher, card('s', 'story', { on: true }), card('ghost', 'side', { done: true, name: 'Silent Team' })]);
  assert.ok(h.includes('data-q="scientist" data-on="1">Take it on')); assert.ok(h.includes('data-q="butcher" data-on="0">Set it aside'));
  assert.equal(h.match(/<button/g)!.length, 2); assert.ok(h.includes('Side stories'));
  assert.ok(h.includes('<details class="fin"><summary>Finished (1)') && h.indexOf('Silent Team') > h.indexOf('Side stories'), 'finished last, folded');
  assert.ok(questsHtml([card('g', 'side', { done: true })], true).includes('<details class="fin" open>'));
});
test('text is escaped everywhere', () => {
  const bad = '<b>"&', c = card('x', 'side', { name: bad, goal: bad, now: bad, reward: bad, warn: bad, on: true, steps: [{ text: bad, done: true }], at: { x: 1, z: 1, name: bad } });
  for (const h of [questsHtml([c]), questsHtml([{ ...c, done: true }]), hudQuests([c], { x: 0, z: 0 })]) { assert.ok(!h.includes('<b>"'), h); assert.ok(h.includes('&lt;b&gt;&quot;&amp;'), h); }
});
test('with none heard of, the journal says how to hear of one', () => {
  const h = questsHtml([main]); clean(h); assert.ok(h.includes('haven’t heard of any') && h.includes('radio') && h.includes('find lying around') && !h.includes('<button'));
  clean(questsHtml([]));
});
test('the box shows the main quest and the two nearest taken side quests', () => {
  const h = hudQuests([main, doc, mast, butcher, ghost], { x: 0, z: 0 }); clean(h);
  assert.ok(h.indexOf('The Weights') < h.indexOf('Silent Team') && h.indexOf('Silent Team') < h.indexOf('The Butcher'));
  assert.ok(!h.includes('Dead Mast') && !h.includes('Doctor'), 'only two, only taken');
  assert.ok(h.includes('Main quest · 100 m') && h.includes('Side quest · 40 m') && h.includes('Side quest · 400 m'));
  assert.ok(hudQuests([butcher], { x: 0, z: 450 }).includes('· close'));
  assert.equal(hudQuests([], { x: 0, z: 0 }), ''); assert.equal(hudQuests([{ ...main, done: true }], { x: 0, z: 0 }), '');
});
test('only quests in hand with a known place get a mark', () => {
  const m = questMarks([main, doc, butcher, card('o', 'side', { on: true }), { ...ghost, done: true }]);
  assert.deepEqual(m.map(q => [q.name, q.main, q.r]), [['The Weights', true, undefined], ['The Butcher', false, 100]]);
  for (const k of ['mainquest', 'sidequest'] as const) assert.ok(ICONS[k].d && ICONS[k].ink);
});
test('tips say what the mast needs, and every site has a small model on the ground', () => {
  assert.match(siteTip('mast', false, 0, 0), /battery and 4 scrap/); assert.match(siteTip('mast', false, 1, 1), /need 3 more scrap/); assert.match(siteTip('mast', false, 1, 4), /Hold/);
  for (const [k, make] of Object.entries(SITE_MODELS)) {
    const g = make(); g.computeBoundingBox(); const tris = g.attributes.position.count / 3;
    assert.ok(tris > 0 && tris < 6000, `${k}: ${tris} triangles`); assert.ok(g.boundingBox!.min.y > -0.3 && g.boundingBox!.max.y < 10, k);
  }
});
