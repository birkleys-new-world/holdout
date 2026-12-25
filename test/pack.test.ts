// The inventory page: every item has a place, a picture and a description, and the buttons on it do what they say.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { gunItem, ITEMS, makeGun, makeItem, type ItemId } from '../src/sim/items.ts';
import { emptyInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { svg } from '../src/view/icons.ts';
import { lootPage, NOTE, packInfo, packPage, sectionOf, SECTIONS } from '../src/view/pack.ts';

await RAPIER.init();
const all = Object.keys(ITEMS) as ItemId[], view = { tab: 'all' as const, make: false };
test('every item has a section, an icon and a description', () => {
  for (const id of all) { assert.ok(SECTIONS.some(s => s[0] === sectionOf(id)), id); assert.ok(NOTE[id], id); if (id !== 'gun') assert.ok(!svg(id).includes('undefined'), `${id} icon`); }
});
test('the page lists everything you carry, wear and could fit, and what a box holds', () => {
  const sim = new Sim(4), p = sim.addPlayer(1); p.inv = [...all.filter(i => i !== 'gun').map(i => makeItem(i)), gunItem(makeGun('ak'))]; p.guns = [makeGun('carbine'), null, makeGun('pistol')]; p.guns[0]!.dirt = 70;
  const html = packPage(sim, p, view); assert.equal(lootPage(sim, p), ''); for (const i of p.inv) assert.ok(html.includes(`data-uid="${i.uid}"`), i.id); assert.ok(!/undefined|NaN/.test(html));
  assert.ok(html.includes('data-act="clean" data-slot="0"')); assert.ok(!html.includes('data-act="clean" data-slot="2"'), 'already clean'); assert.ok(html.includes('No long gun'));
  const med = packPage(sim, p, { tab: 'med', make: true }); assert.ok(med.includes('data-act="craft"') && !med.includes('data-act="mine"')); const only = packPage(sim, p, { tab: 'med', make: false }); assert.ok(only.includes('data-id="medkit"') && !only.includes('data-id="plank"'));
  for (const i of p.inv) { const t = packInfo(sim, p, { act: 'mine', uid: String(i.uid), id: i.id }); assert.ok(t.includes('Drop') && !/undefined|NaN/.test(t), i.id); }
  const box = sim.containers[0]; box.items = [makeItem('axe')]; p.open = box.id; assert.ok(lootPage(sim, p).includes('data-act="take"')); assert.ok(packInfo(sim, p, { act: 'mine', uid: String(p.inv[0].uid) }).includes('Put in'));
});
test('the button on a gun fits the attachment to that gun, not the one in hand', () => {
  const sim = new Sim(4), p = sim.addPlayer(1), dot = makeItem('reddot'); sim.step(new Map([[1, emptyInput()]])); p.guns = [makeGun('carbine'), null, makeGun('pistol')]; p.cur = 0; p.inv = [dot];
  sim.step(new Map([[1, { ...emptyInput(), cmds: [{ c: 'use', uid: dot.uid, slot: 2 }] }]])); assert.deepEqual([p.guns[0]!.att, p.guns[2]!.att, p.inv.length], [[], ['reddot'], 0]);
});
