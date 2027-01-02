// The flats worth a key: src/sim/plans.ts draws them, src/sim/flats.ts leaves the keys and the caretaker's list.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { STRIDE } from '../src/sim/config.ts';
import { makeItem } from '../src/sim/items.ts';
import { flat, level, OFF } from '../src/sim/levels.ts';
import { drawBig } from '../src/sim/plans.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { Rng } from '../src/sim/rng.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt, cellX, cellZ, LOCKS, opensWith, type Door } from '../src/sim/structures.ts';
import { packItem, unpackItem } from '../src/net/protocol.ts';

await RAPIER.init();
const SEEDS = [1, 4, 7];
const world = new Map(SEEDS.map(seed => [seed, new Sim(seed)]));
const block = (sim: Sim) => sim.map.buildings.find(b => b.kind === 'apartments')!;
const doorsOf = (sim: Sim) => sim.st.doors.filter(d => d.flat);
const own = (sim: Sim, k: 'vault' | 'nurse') => doorsOf(sim).find(d => d.flat!.own === k)!;
const keysFor = (sim: Sim, d: Door) => sim.containers.flatMap(c => c.items.filter(i => i.id === 'flatkey' && i.door === d.cells[0]).map(i => ({ c, i })));

test('every block has a vault flat and a nurse’s flat upstairs, each with its own lock, and some a clinic', () => {
  let clinics = 0;
  for (const [seed, sim] of world) {
    const b = block(sim), P = b.plan!.sheets, rooms = (role: string) => P.flatMap((s, k) => s.rooms.filter(r => r.role === role).map(r => ({ ...r, k })));
    assert.ok(rooms('vault').length === 1 && rooms('nursehome').length === 1, `world ${seed}`);
    for (const r of [...rooms('vault'), ...rooms('nursehome'), ...rooms('blockclinic')]) { assert.ok(r.k > 0 && r.rich, `${r.role} upstairs and untouched, world ${seed}`); if (r.role === 'blockclinic') { assert.equal(r.k, 1); clinics++; } }
    const within = (r: { x0: number; x1: number; z0: number; z1: number; k: number }) => sim.containers.filter(c => level(c.x) === r.k && flat(c.x) * 2 > r.x0 && flat(c.x) * 2 < r.x1 + 1 && c.z * 2 > r.z0 && c.z * 2 < r.z1 + 1).map(c => c.kind);
    const v = within(rooms('vault')[0]), n = within(rooms('nursehome')[0]);
    assert.ok(v.filter(k => k === 'gunlocker').length >= 2 && v.includes('ammobox'), `vault holds ${v}, world ${seed}`); assert.ok(n.includes('medcab') && n.includes('medshelf'), `nurse's room holds ${n}, world ${seed}`);
    const nr = rooms('nursehome')[0]; assert.ok([...sim.stream.chunks.values()].flatMap(c => c.props).some(o => o.kind === 'bed' && level(o.x) === nr.k && flat(o.x) * 2 > nr.x0 && flat(o.x) * 2 < nr.x1 + 1 && o.z * 2 > nr.z0 && o.z * 2 < nr.z1 + 1), `a bed, world ${seed}`);
    const vd = own(sim, 'vault'), nd = own(sim, 'nurse'); assert.ok(vd.lock === 1 && vd.mat === 'metal' && vd.maxHp === LOCKS.vault.hp, 'steel'); assert.equal(nd.lock, 1);
    const ns = doorsOf(sim).map(d => d.flat!.no); assert.equal(new Set(ns).size, ns.length, 'no two flats share a number');
    for (const d of doorsOf(sim)) assert.ok(d.flat!.plate.startsWith(`Flat ${d.flat!.no} · `));
  }
  assert.ok(clinics > 0 || Array.from({ length: 12 }, (_, i) => i).some(i => drawBig('apartments', 0, 0, 's', new Rng(i + 1)).sheets[1].rooms.some(r => r.role === 'blockclinic')));
});

test('about 18% of flats are bare', () => {
  let bare = 0, all = 0;
  for (let i = 1; i <= 400; i++) for (const s of drawBig('apartments', 0, 0, 's', new Rng(i * 2654435761 >>> 0)).sheets) for (const m of s.marks) { all++; if (m.tag === 'bare') bare++; }
  console.log(`bare flats: ${(bare / all * 100).toFixed(1)}%`); assert.ok(bare / all > 0.15 && bare / all < 0.21, `${bare / all}`);
});

/** Can you walk (through doors, which can all be forced or pried) from here to well clear of the block? */
function wayOut(sim: Sim, x: number, z: number) {
  const b = block(sim), from = cellAt(x, z), seen = new Set([from]), q = [from];
  for (const c of q) { if (Math.hypot(cellX(c) - x, cellZ(c) - z) > 12) return true; for (const d of [1, -1, STRIDE, -STRIDE]) { const n = c + d; if (seen.has(n) || sim.st.solid.has(n) || (!sim.st.doorAt.has(n) && sim.st.cells.get(n)?.slice(0, 2).some(Boolean))) continue; seen.add(n); q.push(n); if (seen.size > 20000) return true; } }
  return b === null;
}

test('one key for each, on the same tile, outside the block, somewhere you can get to, with the block and owner on its tag', () => {
  for (const [seed, sim] of world) {
    const b = block(sim), name = sim.map.pois.find(q => q.kind === 'apartments')!.name;
    assert.equal(sim.containers.flatMap(c => c.items).filter(i => i.id === 'flatkey').length, 2, `world ${seed}`);
    for (const k of ['vault', 'nurse'] as const) {
      const d = own(sim, k), found = keysFor(sim, d); assert.equal(found.length, 1); const [{ c, i }] = found;
      assert.ok(!(c.x > b.x0 && c.x < b.x1 && c.z > b.z0 && c.z < b.z1) && !level(c.x), `outside the block, world ${seed}`);
      assert.ok(Math.abs(c.x) < 256 && Math.abs(c.z) < 256, 'same tile'); assert.ok(!['trunk', 'bag'].includes(c.kind)); assert.ok(wayOut(sim, c.x + Math.sin(c.yaw) * 0.8, c.z + Math.cos(c.yaw) * 0.8), `a way to it, world ${seed}`);
      assert.equal(i.tag, `Flat ${d.flat!.no}, ${/\[(.+)\]/.exec(name)![1]}. ${d.flat!.owner}`);
      const at = sim.map.buildings.find(h => c.x > h.x0 && c.x < h.x1 && c.z > h.z0 && c.z < h.z1); console.log(`world ${seed} ${k}: “${i.tag}” in a ${c.kind} in ${at ? `a ${at.kind}` : 'the open'}, ${Math.round(Math.hypot(c.x - (b.x0 + b.x1) / 2, c.z - (b.z0 + b.z1) / 2))} m off`);
      for (const o of doorsOf(sim)) assert.equal(opensWith([i], o), o === d ? 'own' : null);
      assert.equal(opensWith([makeItem('keys')], d), null, 'the ring does not fit');
    }
    assert.equal(opensWith([makeItem('keys')], doorsOf(sim).find(d => !d.flat!.own && d.lock === 1)!), 'ring');
    const page = sim.story.extra.map(n => sim.story.docs.get(n.id)!).find(d => d.title === 'Residents to look in on')!;
    assert.ok(page.text.includes(own(sim, 'vault').flat!.owner) && page.text.includes(own(sim, 'nurse').flat!.owner), `the caretaker's list, world ${seed}`);
  }
});

/** Worlds are slow to make here, so the tests that play share them: each takes a seed of its own. */
const open = (seed: number) => {
  const sim = world.get(seed)!, p = sim.addPlayer(1), quiet = () => { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); };
  const run = (secs: number, i: Partial<PlayerInput> = {}) => { for (let n = Math.max(1, Math.round(secs * 60)); n > 0; n--) sim.step(new Map([[1, { ...emptyInput(), ...i }]])); }; sim.dev.god = true; quiet();
  /** Stand in the corridor in front of a flat's door. */
  const go = (d: Door) => {
    const b = block(sim), k = level(d.hx), mid = { ax: (cellX(d.cells[0]) + cellX(d.cells[1])) / 2, az: (cellZ(d.cells[0]) + cellZ(d.cells[1])) / 2 }, off = (m: { x0: number; z0: number }) => Math.hypot((m.x0 + 0.5) / 2 + k * OFF - mid.ax, (m.z0 + 0.5) / 2 - mid.az);
    const m = b.plan!.sheets[k].marks.reduce((a, q) => off(q) < off(a) ? q : a);
    const x = (m.x0 + 0.5) / 2 + k * OFF, z = (m.z0 + 0.5) / 2; sim.teleport(p, x, z); quiet(); for (const o of [...sim.props]) if (Math.hypot(o.body.translation().x - x, o.body.translation().z - z) < 2) sim.removeProp(o);
    run(0.3, mid); assert.equal(p.interact?.kind === 'door' && p.interact.d, d, 'facing the right door'); return mid;
  };
  let heard = 0; const old = sim.noise.bind(sim); sim.noise = ((x: number, z: number, r: number, ...a: []) => { heard = Math.max(heard, r); return old(x, z, r, ...a); }) as typeof sim.noise;
  return { sim, p, run, quiet, go, loudest: () => { const h = heard; heard = 0; return h; } };
};

test('the ring does not open the vault; its own key does, quietly, and not the other door; the operator speaks up', () => {
  const { sim, p, run, go, loudest } = open(4), d = own(sim, 'vault'), n = own(sim, 'nurse'), key = keysFor(sim, d)[0].i;
  p.inv.push(makeItem('keys')); let at = go(d); assert.equal(p.interact?.kind, 'door'); run(0.1, { ...at, use: true }); run(0.3, at); assert.equal(d.lock, 1);
  sim.events.length = 0; p.inv.push(key); at = go(n); run(0.1, { ...at, use: true }); run(0.3, at); assert.equal(n.lock, 1, 'not that door');
  at = go(d); loudest(); run(0.1, { ...at, use: true }); run(0.3, at); assert.equal(d.lock, 2); assert.notEqual(d.target, 0); assert.ok(loudest() < 8, 'quiet');
  const block_ = sim.map.pois.find(q => q.kind === 'apartments')!; sim.events.length = 0; sim.heardOfKey(keysFor(sim, n)[0].i); assert.ok(block_.known, 'on the map'); assert.ok(sim.events.some(e => e.t === 'sound' && e.id === 'radio'));
});

test('forcing the vault is slow, loud all the way through, and works', () => {
  const { sim, run, go, loudest } = open(7), d = own(sim, 'vault'), at = go(d);
  loudest(); run(6, { ...at, use: true }); assert.equal(d.lock, 1, 'still holding after six seconds'); assert.ok(loudest() >= LOCKS.vault.heard, 'heard while at it');
  run(LOCKS.vault.time - 5, { ...at, use: true }); assert.equal(d.lock, 2); assert.notEqual(d.target, 0);
  assert.ok(LOCKS.vault.time >= 3 * LOCKS.metal.time && LOCKS.vault.heard >= 2 * LOCKS.metal.heard);
});

test('the tag survives the wire, and two copies of a world agree on doors and keys, however the map was explored', () => {
  const a = world.get(1)!, key = keysFor(a, own(a, 'vault'))[0].i, back = unpackItem(JSON.parse(JSON.stringify(packItem(key))));
  assert.equal(back.door, key.door); assert.equal(back.tag, key.tag);
  const what = (s: Sim) => [s.st.doors.filter(d => d.flat).map(d => [d.cells[0], d.flat, d.lock, d.mat]).sort(), s.containers.flatMap(c => c.items.filter(i => i.id === 'flatkey').map(i => [c.x, c.z, i.door, i.tag])).sort()];
  const x = new Sim(1), y = new Sim(1); assert.deepEqual(what(x), what(a));
  // a further tile with a block of its own, built in either order
  // find a tile further out with a block of its own, then reach it by another road
  const tiles: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]], built: [number, number][] = [], blocks = () => x.map.buildings.filter(b => b.kind === 'apartments').length;
  for (const t of tiles) { x.addTile(...t); built.push(t); if (blocks() > 1) break; } for (const t of [...built].reverse()) y.addTile(...t);
  assert.ok(x.map.buildings.filter(b => b.kind === 'apartments').length > 1, 'another block out there'); assert.deepEqual(what(x), what(y));
  assert.equal(what(x)[1].length, x.map.buildings.filter(b => b.kind === 'apartments').length * 2);
});

test('dev buttons: to the special flats and their keys', () => {
  const { sim, p, run } = open(1), dev = (op: string, a?: string, b?: number) => run(1 / 60, { cmds: [{ c: 'dev', op, a, b }] as never }), b = block(sim);
  for (const a of ['vaultflat', 'vault', 'nurseflat', 'nursehome']) { sim.teleport(p, 0, 0); dev('place', `apartments:${a}`, 1); assert.ok(flat(p.x) > b.x0 && flat(p.x) < b.x1 && p.z > b.z0 && p.z < b.z1, a); }
  dev('flatkey', 'vault'); dev('flatkey', 'nurse'); assert.equal(p.inv.filter(i => i.id === 'flatkey').length, 2); assert.equal(opensWith(p.inv, own(sim, 'vault')), 'own');
});
