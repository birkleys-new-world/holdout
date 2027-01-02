// What a place does to what is found in it: which guns, whose ammunition, where the medicine is. And what the medicine does.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { weapon, WEAPONS } from '../src/sim/config.ts';
import { careFor, dulled, effects, heal, INJURY, spend, treat, unhurt } from '../src/sim/injuries.ts';
import { countOf, ITEMS, makeGun, makeItem, rareFinds, rollLoot, type ContainerKind, type Item } from '../src/sim/items.ts';
import { flat } from '../src/sim/levels.ts';
import { LOOT, placeOfPoi, placeOfRole, settle, type Place } from '../src/sim/loot.ts';
import type { Player } from '../src/sim/player.ts';
import { Rng } from '../src/sim/rng.ts';
import { Sim } from '../src/sim/sim.ts';

const PLACES = Object.keys(LOOT.guns) as Place[];
const KINDS: ContainerKind[] = ['cabinet', 'cupboard', 'dresser', 'wardrobe', 'fridge', 'medcab', 'locker', 'toolbox', 'goods', 'gunlocker', 'ammobox', 'duffel', 'crate', 'airdrop', 'trunk', 'body',
  'nightstand', 'desk', 'register', 'medcart', 'medshelf', 'reliefbox', 'hatch', 'toolshelf', 'sportrack', 'display'];
const box = (seed: number, kind: ContainerKind, place: Place, role = '') => settle(seed, kind, place, rareFinds(seed, kind, rollLoot(new Rng(seed), kind)), role);
const N = 2500;
/** A few thousand boxes of every kind for one place. */
const many = (place: Place) => Array.from({ length: N }, (_, i) => { const kind = KINDS[i % KINDS.length]; return { kind, items: box(i * 7919 + 13, kind, place) }; });
const ALL = new Map(PLACES.map(p => [p, many(p)]));
const guns = (p: Place) => ALL.get(p)!.flatMap(b => b.items.flatMap(i => i.gun ? [i.gun] : []));
const has = (p: Place, id: string) => ALL.get(p)!.filter(b => countOf(b.items, id as any)).length;

test('the same seed leaves the same things', () => {
  const key = (l: Item[]) => JSON.stringify(l.map(({ uid: _, gun, ...i }) => [i, gun && [gun.def.id, gun.mag, gun.att, gun.can, gun.dirt, gun.big]]));
  for (const place of PLACES) for (let s = 1; s < 120; s++) { const kind = KINDS[s % KINDS.length]; assert.equal(key(box(s, kind, place)), key(box(s, kind, place)), `${place} ${kind} ${s}`); }
});

test('guns are what people there would have had', () => {
  const tiers = (p: Place) => new Set(guns(p).map(g => g.def.tier)), share = (p: Place, f: (g: ReturnType<typeof guns>[number]) => boolean) => guns(p).filter(f).length / guns(p).length;
  for (const p of PLACES) if (p !== 'military' && p !== 'vaultflat') assert.ok(!tiers(p).has(4), `no army guns: ${p}`);
  for (const p of ['farm', 'rural'] as Place[]) {
    assert.ok(share(p, g => g.def.tier === 1) > 0.9, p); assert.ok(guns(p).every(g => g.def.tier === 1 || g.def.id === 'rifle'), p);
    assert.ok(guns(p).every(g => g.def.tier > 1 || g.dirt >= LOOT.crudeDirt[0]), 'crude guns come dirty');
  }
  for (const p of ['town', 'flat', 'shop'] as Place[]) assert.ok(share(p, g => g.def.tier === 2) > 0.85 && guns(p).every(g => g.def.tier === 2 || g.def.id === 'sawn'), p);
  assert.deepEqual([...tiers('hunting')], [2]);
  assert.deepEqual([...tiers('police')], [3]);
  assert.deepEqual([...tiers('military')].sort(), [3, 4]); assert.ok(share('military', g => g.def.tier === 4) > 0.6);
  for (const id of ['vss', 'lmg']) for (const other of ['carbine', 'ak12', 'rpk', 'svd']) assert.ok(share('military', g => g.def.id === id) < share('military', g => g.def.id === other), `${id} is rarer than ${other}`);
  assert.deepEqual([...tiers('wild')].sort(), [1, 2]); assert.deepEqual([...tiers('holdout')].sort(), [2, 3]); assert.deepEqual([...tiers('vaultflat')].sort(), [3, 4]);
  assert.equal(guns('nurseflat').length, 0);
});

test('the army and the police are worth the trip, and the gun vault never disappoints', () => {
  for (let s = 0; s < 1000; s++) {
    for (const p of ['military', 'police', 'hunting', 'vaultflat'] as Place[]) assert.ok(box(s, 'gunlocker', p).some(i => i.gun), `${p} locker ${s}`);
    const v = box(s, 'gunlocker', 'vaultflat'), g = v.find(i => i.gun)!.gun!, am = g.def.bigMag ?? g.def.ammo;
    assert.ok(g.def.tier >= 3 && g.dirt === 0 && g.mag === (g.def.big ?? g.def.capacity)); assert.deepEqual([...g.att].sort(), [...g.def.rails].sort());
    assert.ok(v.filter(i => i.id === am).reduce((n, i) => n + (ITEMS[am].mag ? 1 : i.n), 0) >= 3, `ammunition for the ${g.def.name}`);
  }
});

test('ammunition suits the place, and towns are not starved of it', () => {
  for (const p of PLACES) for (const b of ALL.get(p)!) for (const i of b.items) if (ITEMS[i.id].kind === 'ammo') {
    const m = ITEMS[i.id].mag, base = m ? weapon(m).ammo : i.id;
    assert.ok(LOOT.ammo[p].some(x => x[0] === base) || b.items.some(q => q.gun?.def.ammo === base), `${i.id} in ${p} ${b.kind}`);
  }
  for (const p of ['town', 'flat'] as Place[]) for (const id of ['pistolMag', 'shells']) assert.ok(has(p, id) > N * 0.03, `${id} in ${p}: ${has(p, id)}`);
  for (const id of WEAPONS.map(w => w.ammo)) assert.ok(PLACES.some(p => has(p, id)), `${id} is somewhere`);
});

test('medicine is a hospital thing, and ordinary homes have bandages and pills at most', () => {
  const doctors: Place[] = ['hospital', 'clinic', 'pharmacy', 'nurseflat'], kits: Place[] = [...doctors, 'police', 'military', 'holdout'];
  for (const p of PLACES) {
    for (const id of ['surgkit', 'antibiotics', 'morphine']) assert.equal(has(p, id) > 0, doctors.includes(p), `${id} in ${p}`);
    for (const b of ALL.get(p)!) if (countOf(b.items, 'medkit')) assert.ok(kits.includes(p) || ['reliefbox', 'hatch', 'airdrop'].includes(b.kind), `medkit in ${p} ${b.kind}`);
  }
  for (const p of kits) assert.ok(has(p, 'medkit') > 0, p);
  assert.ok(has('flat', 'bandage') > N * 0.1 && has('flat', 'pills') > 0);
  for (let s = 0; s < 500; s++) assert.ok(box(s, 'medcab', 'nurseflat').some(i => ['surgkit', 'antibiotics', 'morphine', 'medkit'].includes(i.id)));
});

test('shops and big buildings have their own things', () => {
  const found = (role: string, kind: ContainerKind, id: string) => { let n = 0; for (let s = 0; s < 1500; s++) n += +!!countOf(box(s, kind, 'shop', role), id as any); return n; };
  for (const [role, kind, id] of [['diy', 'crate', 'generator'], ['sports', 'sportrack', 'pack3'], ['electronics', 'tvstand', 'flood'], ['market', 'goods', 'bandage'], ['depart', 'display', 'pack3'], ['hunting', 'display', 'pack3']] as const)
    assert.ok(found(role, kind, id) > found('', kind, id), `${role}: ${id}`);
});

test('rooms and places on the map say what sort they are', () => {
  for (const [role, building, want] of [['dispensary', 'hospital', 'hospital'], ['surgery', 'hospital', 'hospital'], ['chemist', 'mall', 'pharmacy'], ['hunting', 'mall', 'hunting'], ['security', 'mall', 'police'], ['nurse', 'school', 'clinic'],
    ['nursehome', 'apartments', 'nurseflat'], ['vault', 'apartments', 'vaultflat'], ['blockclinic', 'apartments', 'clinic'], ['kitchen', 'apartments', 'flat'], ['pharmacy', 'clinic', 'clinic'], ['market', 'mall', 'shop']] as const) assert.equal(placeOfRole(role, building), want, role);
  assert.equal(placeOfRole('bedroom', 'house', placeOfPoi('farm')), 'farm'); assert.equal(placeOfRole('barracks', 'barracks', placeOfPoi('gulag')), 'wild'); assert.equal(placeOfRole('barracks', 'barracks', placeOfPoi('radar')), 'military');
});

const patient = () => { const p = { hp: 40, bleed: 2, numb: 0, dope: 0, mend: 0 } as Player; for (const w of ['wHead', 'wBody', 'wArmL', 'wArmR', 'wLegL', 'wLegR'] as const) p[w] = 0; return p; };

test('a surgical kit does a medkit’s work three times over', () => {
  const p = patient(), inv = [makeItem('surgkit')]; p.wLegL = p.wArmR = 90;
  assert.equal(careFor(inv, p), 'surgkit'); assert.equal(careFor([...inv, makeItem('medkit')], p), 'medkit', 'the cheaper one first');
  treat(p, 'surgkit'); assert.deepEqual([p.hp, p.bleed, p.wLegL, p.wArmR], [100, 0, 0, 0]);
  for (let i = 0; i < INJURY.surg.uses; i++) assert.ok(spend(inv, 'surgkit'));
  assert.equal(inv.length, 0); assert.ok(!spend(inv, 'surgkit'));
});

test('antibiotics heal slowly, then stop', () => {
  const p = patient(); p.bleed = 0; p.wBody = 50; p.wLegL = 90; treat(p, 'antibiotics');
  assert.equal(p.hp, 40, 'nothing at once'); heal(p, 60); assert.equal(p.hp, 40 + 60 * INJURY.anti.rate); assert.ok(p.wBody < 50 - 60 * INJURY.anti.fade + 1e-9); assert.equal(p.wLegL, 90, 'no bone is set');
  for (let i = 0; i < 600; i++) heal(p, 1);
  assert.equal(p.mend, 0); assert.ok(Math.abs(p.hp - (40 + INJURY.anti.secs * INJURY.anti.rate)) < 1e-6);
});

test('morphine is stronger and longer than painkillers, and pills don’t cut it short', () => {
  const a = patient(), b = patient(); a.wLegL = b.wLegL = 90; treat(a, 'pills'); treat(b, 'morphine');
  assert.ok(effects(b).leg < effects(a).leg / 3); assert.equal(dulled(b), INJURY.morph.dull); assert.ok(b.numb > a.numb * 2);
  treat(b, 'pills'); assert.equal(b.numb, INJURY.morph.secs);
  heal(b, INJURY.morph.secs + 1); assert.equal(dulled(b), 1); unhurt(b); assert.deepEqual([b.numb, b.dope, b.mend], [0, 0, 0]);
});

await RAPIER.init();

test('a built world: no army guns in homes, no medkits in them, and the new medicine only where doctors were', () => {
  const s = new Sim(7), W = s.map, inside = (c: { x: number; z: number }) => W.buildings.find(b => flat(c.x) > b.x0 && flat(c.x) < b.x1 && c.z > b.z0 && c.z < b.z1), wards = W.pois.filter(p => p.kind === 'hospital');
  let homes = 0, army = 0, medicine = 0;
  for (const c of s.containers) {
    const b = inside(c);
    if (b && (b.kind === 'house' || b.kind === 'barn') && ['farm', 'rural', 'town'].includes(b.place!)) {
      homes++; assert.ok(!countOf(c.items, 'medkit'), `medkit in a ${b.place} ${b.kind}`); assert.ok(c.items.every(i => !i.gun || i.gun.def.tier < 4));
      if (b.place !== 'town') assert.ok(c.items.every(i => !i.gun || i.gun.def.tier === 1 || i.gun.def.id === 'rifle'));
    }
    if (b?.kind === 'barracks' && b.place === 'military') army += c.items.filter(i => i.gun?.def.tier === 4).length;
    army += c.kind === 'gunlocker' && !b ? c.items.filter(i => i.gun?.def.tier === 4).length : 0;
    for (const i of c.items) if (i.id === 'surgkit' || i.id === 'antibiotics' || i.id === 'morphine') { medicine++; assert.ok(b ? ['hospital', 'clinic', 'mall', 'school', 'apartments'].includes(b.kind) : wards.some(p => Math.hypot(flat(c.x) - p.x, c.z - p.z) < 60), `${i.id} in ${b?.kind}`); }
  }
  assert.ok(homes > 100, `${homes}`); assert.ok(army > 0, 'army guns at the base'); assert.ok(medicine >= 10, `${medicine}`);
});
