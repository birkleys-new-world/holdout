// The inventory page: every item has a place, a picture and a description, and the buttons on it do what they say.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { gunItem, ITEMS, makeGun, makeItem, type ItemId } from '../src/sim/items.ts';
import { emptyInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { svg } from '../src/view/icons.ts';
import { lootPage, NOTE, packInfo, packPage, sectionOf, SECTIONS } from '../src/view/pack.ts';
import { yard } from './yard.ts';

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
test('the build menu is grouped and says what is locked; a gun rack shows the loadouts', () => {
  const { sim, p } = yard(); p.inv = [];
  const menu = packPage(sim, p, { tab: 'all', make: true }); assert.ok(menu.includes('data-act="group" data-id="storage"') && menu.includes('No workbench') && menu.includes('Needs a workbench') && menu.includes('data-act="craft" data-id="bandage"'));
  const one = packPage(sim, p, { tab: 'all', make: true, group: 'comfort' }); assert.ok(one.includes('data-id="hammock"') && !one.includes('data-id="sandbag"'));
  const rack = sim.addContainer('gunrack', p.x + 1, p.z, 0, [makeItem('axe')]); rack.searched = true; p.open = rack.id;
  p.kits = [{ name: 'Night <out>', guns: [{ id: 'carbine', att: ['reddot'] }, null, null], items: [['rifleMag', 3]] }, null, null];
  const html = lootPage(sim, p); assert.ok(html.includes('class="two racks"') && html.includes('data-op="wear" data-slot="0"') && html.includes('data-op="save" data-slot="2"') && html.includes('Night &lt;out>') && html.includes('3× ') && html.includes('/ 70 kg')); assert.ok(!/undefined|NaN/.test(html + menu));
  assert.ok(packInfo(sim, p, { act: 'kit', op: 'wear', slot: '0' }).includes('Wear')); assert.ok(packInfo(sim, p, { act: 'locked', id: 'bed' }).includes('Needs a workbench'));
});
test('the button on a gun fits the attachment to that gun, not the one in hand', () => {
  const sim = new Sim(4), p = sim.addPlayer(1), dot = makeItem('reddot'); sim.step(new Map([[1, emptyInput()]])); p.guns = [makeGun('carbine'), null, makeGun('pistol')]; p.cur = 0; p.inv = [dot];
  sim.step(new Map([[1, { ...emptyInput(), cmds: [{ c: 'use', uid: dot.uid, slot: 2 }] }]])); assert.deepEqual([p.guns[0]!.att, p.guns[2]!.att, p.inv.length], [[], ['reddot'], 0]);
});
