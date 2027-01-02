// The home base: storage with weight limits, its stores as one, workshop tiers, loadouts, surgery, breakage and co-op.
import test from 'node:test';
import assert from 'node:assert/strict';
import { yard } from './yard.ts';
import { holds, missing, roomIn, storesAt, tierAt, whyNotCraft } from '../src/sim/base.ts';
import { SLEEP } from '../src/sim/config.ts';
import { lieDown } from '../src/sim/sleep.ts';
import { whyNot } from '../src/sim/builds.ts';
import { countOf, makeGun, makeItem, stash, weightOf, type Item, type ItemId, type StoreKind } from '../src/sim/items.ts';
import { emptyInput, type Cmd } from '../src/sim/player.ts';
import { spawnZombie } from '../src/sim/zombies.ts';
import { Replica } from '../src/net/replica.ts';
import { Room, type Link } from '../src/net/room.ts';
import { PROTOCOL, type ToClient } from '../src/net/protocol.ts';

// One world for the lot: making one is most of the cost.
const y = yard(), { sim, p, s, run, log } = y;
const box = (kind: StoreKind | 'bench', dx: number, dz: number, items: Item[] = []) => { const c = sim.addContainer(kind, s.x + dx, s.z + dz, 0, items); c.searched = true; return c; };
/** Empty yard again, a workbench beside you and nothing on you but a big pack. */
function reset() {
  for (const c of sim.containers) if (!c.gone && (c.kind === 'bench' || c.kind === 'bag' || Math.hypot(c.x - s.x, c.z - s.z) < 20)) sim.removeContainer(c);
  for (const b of [...sim.builds.list.values()]) sim.builds.remove(b);
  for (const z of [...sim.zombies]) sim.removeZombie(z);
  sim.teleport(p, s.x, s.z); Object.assign(p, { inv: [], guns: [null, null, null], cur: 0, pack: makeItem('pack3'), vest: null, melee: null, kits: [null, null, null], kitOn: undefined, open: -1, action: null, hp: 100, bleed: 0, down: 0, wHead: 0, wBody: 0, wArmL: 0, wArmR: 0, wLegL: 0, wLegR: 0 });
  run(0.05); log.length = 0;
  return box('bench', -1.5, 0);
}
const cmd = (c: Cmd) => run(1 / 60, { cmds: [c] });
const give = (...l: [ItemId, number][]) => { for (const [id, n] of l) stash(p.inv, makeItem(id, n)); };
const said = (re: RegExp) => log.some(e => e.t === 'msg' && re.test(e.text));
/** Everything there is, by kind, on you and in every box near. */
function tally() {
  const n: Record<string, number> = {}, add = (k: string, v = 1) => { n[k] = (n[k] ?? 0) + v; }, item = (i: Item) => add(i.gun ? i.gun.def.id : i.id, i.n);
  for (const c of sim.containers) if (!c.gone && Math.hypot(c.x - s.x, c.z - s.z) < 20) c.items.forEach(item);
  p.inv.forEach(item); for (const g of p.guns) if (g) add(g.def.id); for (const i of [p.pack, p.vest, p.melee]) if (i) item(i);
  for (const g of sim.ground) item(g.item);
  return n;
}

test('a recipe is paid from the pack and then the shelves', () => {
  reset(); const shelf = box('shelving', 2, 0, [makeItem('scrap', 3), makeItem('nails', 5)]); give(['scrap', 2]);
  assert.equal(storesAt(sim, p).length, 2); assert.equal(whyNotCraft(sim, p, 'wire'), null);
  cmd({ c: 'craft', id: 'wire' }); cmd({ c: 'craft', id: 'plate' });
  assert.equal(countOf(p.inv, 'wire'), 1); assert.equal(countOf(p.inv, 'plate'), 0, 'the 2 scrap left are not enough');
  assert.equal(countOf(shelf.items, 'scrap'), 2, 'pack first, then the shelf');
});

test('better things need a better workshop', () => {
  reset(); give(['plank', 4], ['nails', 12]);
  assert.equal(tierAt(sim, p.x, p.z), 1); assert.match(whyNotCraft(sim, p, 'barrier')!, /tool wall/);
  cmd({ c: 'craft', id: 'barrier' }); assert.equal(countOf(p.inv, 'barrier'), 0); assert.equal(countOf(p.inv, 'plank'), 4);
  sim.builds.add('toolwall', s.x - 4, s.z, 0); assert.equal(tierAt(sim, p.x, p.z), 2); assert.match(whyNotCraft(sim, p, 'hesco')!, /machine shop/);
  cmd({ c: 'craft', id: 'barrier' }); assert.equal(countOf(p.inv, 'barrier'), 1);
  sim.builds.add('machines', s.x - 4, s.z + 2, 0); assert.equal(tierAt(sim, p.x, p.z), 3); give(['scrap', 6], ['cloth', 4]);
  assert.equal(whyNotCraft(sim, p, 'hesco'), null);
});

test('a full store takes no more, and nothing is lost', () => {
  const bench = reset(), chest = box('medchest', 1.5, 0);
  assert.equal(holds(chest), 30); chest.items.push(makeItem('tire'), makeItem('tire'), makeItem('tire'), makeItem('tire'), makeItem('pack1'), makeItem('vest1'), makeItem('pack1'));
  const free = roomIn(chest); assert.ok(free > 0 && free < 1.5, String(free)); give(['scrap', 10], ['generator', 1]); p.guns[0] = makeGun('carbine'); const before = tally();
  p.open = chest.id; const uid = (id: ItemId) => p.inv.find(i => i.id === id)!.uid;
  cmd({ c: 'put', uid: uid('generator') }); assert.equal(countOf(p.inv, 'generator'), 1); assert.ok(said(/full/));
  cmd({ c: 'stowGun', slot: 0 }); assert.ok(p.guns[0], 'still in hand');
  cmd({ c: 'put', uid: uid('scrap') }); assert.ok(countOf(chest.items, 'scrap') > 0 && countOf(p.inv, 'scrap') > 0, 'what fits goes in'); assert.ok(roomIn(chest) >= -1e-6);
  assert.deepEqual(tally(), before);
  p.open = -1; bench.items.push(makeItem('generator'), makeItem('generator'), makeItem('generator')); log.length = 0; const full = tally();
  cmd({ c: 'stashAll' }); assert.ok(roomIn(bench) >= -1e-6 || countOf(p.inv, 'generator')); assert.equal(countOf(p.inv, 'generator'), 1); assert.ok(said(/full/)); assert.deepEqual(tally(), full);
});

test('stash all sorts loose things into the store that suits each, and leaves the loadout', () => {
  reset(); const rack = box('gunrack', 1.5, 0), ammo = box('ammochest', 2.5, 0), med = box('medchest', 3.5, 0), shelf = box('shelving', 4.5, 0), closet = box('closet', 5.5, 0);
  give(['bandage', 2]); cmd({ c: 'kit', op: 'save', n: 0 });
  give(['bandage', 3], ['rifleMag', 1], ['scrap', 4], ['battery', 1], ['cans', 1]); stash(p.inv, { ...makeItem('gun'), gun: makeGun('revolver') }); const before = tally();
  cmd({ c: 'stashAll' });
  assert.equal(countOf(p.inv, 'bandage'), 2); assert.equal(p.inv.length, 1);
  assert.equal(countOf(med.items, 'bandage'), 3); assert.equal(countOf(ammo.items, 'rifleMag'), 1); assert.equal(countOf(shelf.items, 'scrap'), 4); assert.equal(countOf(closet.items, 'cans'), 1); assert.equal(rack.items[0]?.gun?.def.id, 'revolver');
  assert.deepEqual(tally(), before);
});

test('a loadout is saved and put back on: nothing made or lost, and what is missing is named', () => {
  reset(); const rack = box('gunrack', 1.5, 0); box('ammochest', 2.5, 0); box('closet', 3.5, 0);
  p.guns[0] = makeGun('shotgun'); p.melee = makeItem('axe'); p.vest = makeItem('vest2'); give(['shells', 20], ['bandage', 2]);
  cmd({ c: 'kit', op: 'save', n: 1, name: 'Close work' }); assert.equal(p.kits[1]!.name, 'Close work');
  // Swap to a rifle, with the shotgun and its shells back on the rack.
  rack.items.push({ ...makeItem('gun'), gun: p.guns[0]! }, ...p.inv, p.melee!, p.vest!); p.guns[0] = makeGun('carbine'); p.inv = []; p.melee = p.vest = null; give(['rifleMag', 1], ['rifleMag', 1]);
  const before = tally(); log.length = 0; cmd({ c: 'kit', op: 'wear', n: 1 });
  assert.equal(p.guns[0]!.def.id, 'shotgun'); assert.equal(countOf(p.inv, 'shells'), 20); assert.equal(countOf(p.inv, 'rifleMag'), 0); assert.equal(p.vest!.id, 'vest2'); assert.equal(p.melee!.id, 'axe');
  assert.deepEqual(tally(), before); assert.ok(said(/Close work on/));
  // Some of it gone: told so, and the rest still goes on.
  p.guns[0] = null; p.inv = []; for (const c of sim.containers) c.items = c.items.filter(i => i.gun?.def.id !== 'shotgun' && i.id !== 'shells'); stash(rack.items, makeItem('shells', 5));
  assert.deepEqual(missing(sim, p, p.kits[1]!), ['MP-133 Shotgun', '15 × Shotgun shells', '2 × Bandage'].filter(Boolean) as string[]);
  // A pack too small for it all: the rest stays in the stores.
  reset(); const r2 = box('gunrack', 1.5, 0); box('closet', 2.5, 0); give(['scrap', 20], ['generator', 1], ['plank', 10]); cmd({ c: 'kit', op: 'save', n: 0 });
  r2.items.push(...p.inv); p.inv = []; p.pack = null; p.kits = [{ ...p.kits[0]!, pack: undefined }, null, null]; const was = tally(); log.length = 0;
  cmd({ c: 'kit', op: 'wear', n: 0 }); assert.ok(weightOf(p.inv) <= 8 + 1e-6, String(weightOf(p.inv))); assert.ok(said(/No room for/)); assert.deepEqual(tally(), was);
});

test('the stretcher sets every injury right, and a friend does it quicker', () => {
  reset(); const chest = box('medchest', 2, 0, [makeItem('bandage', 1), makeItem('cloth', 2)]), u = sim.builds.add('stretcher', s.x, s.z + 1.5, 0);
  const timed = (q = p) => { let t = 0; for (; t < 15 && (q.wLegL || q.bleed); t += 0.1) run(0.1, { use: true }); run(0.05); return t; };
  const hurt = (q: typeof p) => Object.assign(q, { hp: 30, bleed: 1, wHead: 85, wLegL: 85, wArmR: 45 });
  hurt(p); run(0.05); assert.equal(p.interact?.kind, 'built'); const alone = timed();
  assert.deepEqual([p.wHead, p.wLegL, p.wArmR, p.bleed, p.hp], [0, 0, 0, 0, 100]); assert.ok(p.numb > 0); assert.equal(countOf(chest.items, 'bandage'), 0); assert.ok(u.alive);
  const q = sim.addPlayer(2); sim.teleport(q, s.x + 0.8, s.z + 1.5); hurt(q); q.down = 30; const helped = timed(q);
  assert.deepEqual([q.wHead, q.wLegL, q.bleed, q.down], [0, 0, 0, 0]); assert.equal(countOf(chest.items, 'cloth'), 0, 'cloth when the bandages are gone');
  assert.ok(helped < alone * 0.75, `${helped} against ${alone}`); sim.players.delete(2); sim.untag(q.col);
});

test('storage goes down like any build, and a brute or a blast spills what it held', () => {
  reset(); give(['closet', 1]); const spot = { x: s.x + 1.6, z: s.z + 0.5, turn: 0 };
  assert.equal(whyNot(sim, p, 'closet', spot.x, spot.z, 0), null);
  run(2.1, { cmds: [{ c: 'place', uid: p.inv[0].uid, ...spot }] }); const c = sim.containers.find(k => k.kind === 'closet' && !k.gone)!; assert.ok(c.searched && !sim.nav.isOpen(c.x, c.z));
  c.items.push(makeItem('scrap', 7)); const z = spawnZombie(sim, 'brute', c.x + 0.9, c.z, true); sim.dev.god = true;
  for (let i = 0; i < 20 && !c.gone; i++) { z.aware = true; sim.builds.update(0); sim.tick = Math.ceil((sim.tick + 1) / 30) * 30; sim.builds.update(0); }
  assert.ok(c.gone, 'smashed'); let bag = sim.containers.find(k => k.kind === 'bag' && !k.gone)!; assert.equal(countOf(bag.items, 'scrap'), 7); assert.ok(sim.nav.isOpen(c.x, c.z));
  sim.removeZombie(z); sim.removeContainer(bag); const d = box('ammochest', 5, 5, [makeItem('shells', 9)]);
  sim.explode(d.x + 0.5, 0.3, d.z, 6.5, 900); sim.dev.god = false;
  assert.ok(d.gone); bag = sim.containers.find(k => k.kind === 'bag' && !k.gone)!; assert.equal(countOf(bag.items, 'shells'), 9);
});

test('lamp, generator housing, radio set and the dev buttons', () => {
  reset(); const g = sim.builds.add('generator', s.x + 5, s.z, 0), l = sim.builds.add('lamp', s.x + 7, s.z + 3, 0), r = sim.builds.add('radioset', s.x, s.z + 1.2, 0);
  assert.ok(!sim.builds.lampOn(l)); sim.builds.refuel(g); sim.builds.switch(g, true); assert.ok(sim.builds.lampOn(l));
  const loud = () => { y.heard.length = 0; sim.noiseAt = null; sim.tick = Math.ceil(sim.tick / 60) * 60 + 60 - g.id % 60; sim.builds.update(0); return y.heard[0]; };
  const was = loud(); sim.builds.add('muffler', s.x + 5, s.z + 1, 0); assert.ok(Math.abs(loud() - was * 0.35) < 1e-6);
  sim.rate = 10; const fuel = g.fuel; sim.builds.update(1); assert.ok(Math.abs(fuel - g.fuel - 10) < 1e-6); sim.rate = 1; sim.builds.switch(g, false);
  run(0.05); assert.equal(p.interact?.kind, 'built'); log.length = 0; run(0.1, { use: true }); run(0.1);
  assert.ok(log.some(e => e.t === 'banner' && /^Forecast/.test(e.big))); assert.ok(r.alive);
  sim.builds.remove(r);
  cmd({ c: 'dev', op: 'hurtme' }); assert.ok(p.bleed && p.wLegR > 0 && p.hp < 50);
  cmd({ c: 'dev', op: 'homekit' }); for (const id of ['closet', 'medchest', 'hesco', 'muffler', 'radioset', 'bed'] as const) assert.ok(countOf(p.inv, id), id);
  cmd({ c: 'dev', op: 'basecamp' }); assert.equal(tierAt(sim, p.x, p.z), 3); assert.equal(storesAt(sim, p).length, 6);
  for (const k of ['stretcher', 'bed', 'hammock', 'heater', 'lamp', 'radioset', 'muffler', 'generator']) assert.ok([...sim.builds.list.values()].some(b => b.kind === k), k);
});

test('co-op: a client sees the storage put down, what is in it, loadouts and the new builds', () => {
  const room = new Room('code', 'key'), seats: any[] = [], later: (() => void)[] = [], keys = { use: false }; let rep: Replica | undefined;
  const join = (name: string, host: boolean) => {
    const send = (m: any) => room.message(seats[+!host], JSON.parse(JSON.stringify(m)));
    const link: Link = { close() {}, backlog: () => 0, send: d => { if (host) return; if (typeof d !== 'string') { rep?.receive(d); return; } const m: ToClient = JSON.parse(d); if (m.t === 'start') { rep = new Replica(m.seed, m.you, send); later.push(() => send({ t: 'ready' })); } else if (m.t === 'full') rep!.full(m); } };
    seats[+!host] = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: host ? 'key' : undefined, token: name + '-token', name });
    if (host) later.push(() => room.message(seats[0], { t: 'ready' }));
  };
  const step = (secs: number) => { for (let i = 0; i < secs * 60; i++) { for (const f of later.splice(0)) f(); room.tick(); if (rep?.live) rep.step({ ...emptyInput(), ...keys, ax: rep.me.x, az: rep.me.z + 5 }); } };
  join('Ann', true); join('Bob', false); room.message(seats[0], { t: 'start', seed: 4 }); step(1);
  const host = room.sim!; for (const c of host.stream.chunks.values()) c.pop = []; for (const z of [...host.zombies]) host.removeZombie(z); host.phaseT = 1e6;
  const q = host.players.get(seats[1].id)!, c = host.addContainer('closet', q.x + 1.5, q.z, 0, [makeItem('scrap', 4)]); c.searched = true;
  const b = host.builds.add('stretcher', q.x - 2, q.z, 1); q.kits = [{ name: 'Mine', guns: [null, null, null], items: [['bandage', 2]] }, null, null]; step(0.5);
  const there = rep!.sim.containers[c.id]; assert.equal(there?.kind, 'closet'); assert.equal(countOf(there.items, 'scrap'), 4);
  assert.equal(rep!.sim.builds.list.get(b.id)?.kind, 'stretcher'); assert.equal(rep!.me.kits[0]?.name, 'Mine');
  c.items.push(makeItem('cloth', 3)); host.touched.add(c.id); step(0.3); assert.equal(countOf(there.items, 'cloth'), 3);
  host.removeContainer(c); step(0.3); assert.ok(there.gone);
  // Asleep: the client lies still, sees the clock run faster, and its own key press gets it up again.
  const bed = host.builds.add('bed', q.x + 2, q.z, 0); step(0.3); q.tired = 30; lieDown(host, q, bed); step(0.6);
  assert.equal(q.sleep, bed.id); assert.equal(rep!.me.sleep, bed.id); assert.ok(rep!.me.tired > 20); assert.ok(Math.abs(rep!.me.x - bed.x) < 0.1);
  assert.equal(rep!.sim.rate, SLEEP.some / 2); // one of two
  keys.use = true; step(0.4); keys.use = false; step(1.5);
  assert.equal(q.sleep, 0); assert.equal(rep!.me.sleep, 0); assert.equal(rep!.sim.rate, 1); assert.ok(Math.hypot(rep!.me.x - q.x, rep!.me.z - q.z) < 0.2);
});

test('a bed beside a cupboard can still be slept in, and a shelf you put down holds things', () => {
  reset(); box('closet', 1.2, 1.2, [makeItem('scrap', 1)]); const u = sim.builds.add('bed', s.x, s.z + 1.4, 0);
  run(0.1, { ax: u.x, az: u.z }); assert.equal(p.interact?.kind === 'built' && p.interact.u.id, u.id);
  sim.builds.remove(u); give(['shelving', 1]);
  run(2, { cmds: [{ c: 'place', uid: p.inv.find(i => i.id === 'shelving')!.uid, x: s.x, z: s.z + 1.5, turn: 0 }] });
  const c = sim.containers.find(k => k.kind === 'shelving' && !k.gone)!; assert.ok(c, 'a container, not a block'); assert.equal(sim.builds.list.size, 0); assert.ok(roomIn(c) > 50);
});
