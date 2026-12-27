// Base building: salvage, the workbench, placing defences, and what they do to zombies.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput, type Player, type PlayerInput } from '../src/sim/player.ts';
import { BUILDS, whyNot } from '../src/sim/builds.ts';
import { countOf, makeItem, type ItemId } from '../src/sim/items.ts';
import { Sim } from '../src/sim/sim.ts';
import { BRACE_HP, cellAt, PLATE_ADD, PLATE_HP } from '../src/sim/structures.ts';
import { spawnZombie } from '../src/sim/zombies.ts';
import { Replica } from '../src/net/replica.ts';
import { Room, type Link } from '../src/net/room.ts';
import { PROTOCOL, type ToClient } from '../src/net/protocol.ts';

await RAPIER.init();

/** A real house in a real world, emptied of zombies, with the clock stopped. */
function home(seed = 4) {
  const sim = new Sim(seed), p = sim.addPlayer(1); quiet(sim);
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 5, ...inp, cmds: i ? undefined : inp.cmds }]])); };
  p.inv = []; p.pack = makeItem('pack3'); p.vest = null;
  return { sim, p, run };
}
function quiet(sim: Sim) { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.clock = 0; }
const give = (p: Player, l: [ItemId, number][]) => { for (const [id, n] of l) p.inv.push(makeItem(id, n)); };
/** First place near the player where this may go. */
function spot(sim: Sim, p: Player, kind: keyof typeof BUILDS) {
  for (let r = 1; r < 3; r += 0.25) for (let a = 0; a < 6.28; a += 0.3) for (const turn of [0, 1]) { const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (!whyNot(sim, p, kind, x, z, turn)) return { x, z, turn }; }
  return null;
}
const bench = (sim: Sim, x: number, z: number) => { const c = sim.addContainer('bench', x, z, 0, []); c.searched = true; return c; };
/** Open ground with room all round, and a bench close enough to build there. */
function yard(sim: Sim, p: Player) {
  for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z); for (let a = -9; a <= 9 && ok; a++) for (let b = -9; b <= 9 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1;
    if (ok) { sim.teleport(p, x, z); bench(sim, x - 7, z - 7); return { x, z }; }
  }
  throw new Error('no open ground');
}

test('furniture and empty containers break up into materials', () => {
  const { sim, p, run } = home(), s = yard(sim, p); const o = sim.addProp('table', s.x, s.z + 1.1); run(0.2);
  assert.equal(p.interact?.kind, 'prop'); run(0.1, { use: true }); run(0.4); assert.ok(o.alive, 'a tap does nothing'); run(2.2, { use: true }); run(0.1);
  assert.ok(!o.alive); assert.equal(countOf(p.inv, 'plank'), 3); assert.equal(countOf(p.inv, 'nails'), 4);
  const c = sim.addContainer('fridge', s.x + 0.6, s.z + 1, 0, [makeItem('bandage')]); c.searched = true; run(0.2);
  run(2.6, { use: true }); assert.ok(!c.gone, 'not while there is something in it'); run(0.1); if (p.open >= 0) run(0.1, { cmds: [{ c: 'close' }] });
  c.items = []; run(0.1); run(2.6, { use: true }); assert.ok(c.gone); assert.equal(countOf(p.inv, 'scrap'), 4); assert.ok(sim.nav.isOpen(c.x, c.z), 'the floor is clear again');
});

test('a workbench goes indoors, makes things from pack and bench alike, and allows defences around it', () => {
  const { sim, p, run } = home(); give(p, [['plank', 4], ['nails', 8]]);
  run(1 / 60, { cmds: [{ c: 'craft', id: 'plate' }] }); assert.equal(countOf(p.inv, 'plate'), 0, 'needs a bench');
  run(1 / 60, { cmds: [{ c: 'craft', id: 'benchkit' }] }); assert.equal(countOf(p.inv, 'benchkit'), 1); assert.equal(countOf(p.inv, 'nails'), 0);
  assert.equal(whyNot(sim, p, 'sandbag', p.x + 1, p.z, 0), 'Too far from a workbench');
  const s = spot(sim, p, 'benchkit'); assert.ok(s, 'room for a bench where you start'); run(2, { cmds: [{ c: 'place', uid: p.inv.find(i => i.id === 'benchkit')!.uid, ...s! }] });
  const b = sim.containers.find(c => c.kind === 'bench')!; assert.ok(b && sim.indoors(b.x, b.z)); assert.equal(countOf(p.inv, 'benchkit'), 0);
  if (Math.hypot(b.x - p.x, b.z - p.z) > 2.4) sim.teleport(p, b.x, b.z);
  give(p, [['scrap', 1]]); b.items.push(makeItem('scrap', 5), makeItem('nails', 4)); run(1 / 60, { cmds: [{ c: 'craft', id: 'plate' }] }); run(1 / 60, { cmds: [{ c: 'craft', id: 'plate' }] });
  assert.equal(countOf(p.inv, 'plate'), 2); assert.equal(countOf(b.items, 'scrap') + countOf(p.inv, 'scrap'), 0); run(1 / 60, { cmds: [{ c: 'craft', id: 'plate' }] }); assert.equal(countOf(p.inv, 'plate'), 2, 'out of materials');
});

test('sandbags: placed by hand, walk round or climb over, cover when crouched, taken down again', () => {
  const { sim, p, run } = home(), s = yard(sim, p); give(p, [['sandbag', 2]]); const uid = p.inv[0].uid;
  run(1.7, { cmds: [{ c: 'place', uid, x: s.x, z: s.z + 1.5, turn: 0 }] }); assert.equal(sim.builds.list.size, 1); assert.equal(countOf(p.inv, 'sandbag'), 1);
  assert.equal(whyNot(sim, p, 'wire', s.x, s.z + 1.5, 0), 'Something is already built there'); const b = [...sim.builds.list.values()][0];
  run(1.5, { mz: 1 }); assert.ok(p.z < b.z - 0.2, 'solid'); assert.ok(!sim.canSee(p.x, 0.85, p.z, b.x, 0.8, b.z + 3), 'hidden when crouched'); assert.ok(sim.canSee(p.x, 1.6, p.z, b.x, 1.5, b.z + 3));
  run(0.1, { mz: 1, vault: true }); run(0.9); assert.ok(p.z > b.z + 0.2, 'vaulted'); run(0.4, { az: p.z - 5 });
  assert.equal(p.interact?.kind, 'built'); run(0.1, { use: true, az: p.z - 5 }); run(1.1, { az: p.z - 5 }); assert.equal(sim.builds.list.size, 0); assert.equal(countOf(p.inv, 'sandbag'), 2);
});

test('wire slows them, spikes tear up legs and wear out, cans rattle once', () => {
  const cross = (kind?: 'wire' | 'spikes' | 'cans') => {
    const { sim, p, run } = home(), s = yard(sim, p); if (kind) sim.builds.add(kind, s.x, s.z + 4, 0); sim.dev.god = true;
    const z = spawnZombie(sim, 'walker', s.x, s.z + 7, true); z.speed = 1.3; let t = 0, rang = 0, hp = z.hp;
    while (z.z > s.z + 2 && z.alive && t < 25) { run(1 / 60); t += 1 / 60; rang += sim.events.filter(e => e.t === 'cans').length; sim.events.length = 0; }
    return { t, rang, hurt: hp - z.hp, build: [...sim.builds.list.values()][0] };
  };
  const plain = cross(), wire = cross('wire'), spikes = cross('spikes'), cans = cross('cans'); console.log('   seconds to cross:', plain.t.toFixed(1), 'wire', wire.t.toFixed(1), 'spikes', spikes.t.toFixed(1));
  assert.ok(wire.t > plain.t + 1.2); assert.ok(wire.build.hp < BUILDS.wire.hp); assert.ok(spikes.hurt > 10 && spikes.build.hp < BUILDS.spikes.hp); assert.equal(cans.rang, 1); assert.equal(plain.hurt, 0);
});

test('plates bolt onto planks, take far more, and come off with them', () => {
  const { sim, p, run } = home(), w = sim.st.windows.reduce((m, q) => Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(m.x - p.x, m.z - p.z) ? q : m), d = sim.st.doors.find(q => q.alive && !q.target)!;
  for (let i = 0; i < 2; i++) sim.st.addBoard(w); assert.ok(sim.st.plateBoard(w) && sim.st.plateBoard(w) && !sim.st.plateBoard(w));
  sim.st.damageBoard(w, w.boards[1], PLATE_HP - 10, 0, 1); assert.ok(w.boards[1].alive); assert.equal(w.boards[1].wear, 3); assert.equal(sim.st.pryBoard(w), 2); assert.equal(sim.st.pryBoard(w), 2); assert.equal(sim.st.pryBoard(w), 0);
  const hp = d.maxHp; sim.st.brace(d); sim.st.brace(d); assert.ok(sim.st.plateDoor(d)); assert.equal(d.maxHp, hp + 2 * BRACE_HP + PLATE_ADD);
  sim.st.damageDoor(d, BRACE_HP + PLATE_ADD - 20, 0, 1); assert.equal(d.braces, 2); sim.st.damageDoor(d, 40, 0, 1); assert.equal(d.braces, 1); assert.equal(d.plates, 0); assert.equal(sim.st.unbrace(d), 1); assert.equal(d.maxHp, hp);
  run(0.1);
});

test('holes in walls can be mended', () => {
  const { sim, p, run } = home(), q = sim.st.blocks.find(b => b.row === 0 && b.alive && !sim.st.windowAt.has(b.cell) && !sim.st.doorAt.has(b.cell) && sim.st.plan.get(b.cell)!.length === 5 && b.axis === 'x' && sim.nav.isOpen(b.x, b.z + 1) && sim.nav.isOpen(b.x, b.z + 1.5) && !sim.st.doors.some(d => Math.hypot(d.hx - b.x, d.hz - b.z) < 3.5) && !sim.st.windows.some(w => Math.hypot(w.x - b.x, w.z - b.z) < 3) && !sim.containers.some(c => Math.hypot(c.x - b.x, c.z - b.z) < 3))!;
  assert.ok(q); sim.teleport(p, q.x, q.z + 1); quiet(sim); for (const o of [...sim.props]) sim.removeProp(o); const face = { ax: q.x, az: q.z - 4 };
  for (const b of sim.st.plan.get(q.cell)!) sim.st.breakBlock(b, 0, 1, false); run(0.5, face); assert.ok(sim.st.holed(q.cell)); assert.equal(p.interact?.kind, 'wall');
  run(1, { ...face, use: true }); assert.ok(!q.alive, 'needs materials'); run(0.1, face); give(p, [['plank', 8], ['nails', 20]]); const cell = (p.interact as any).cell;
  run(2.2, { ...face, use: true }); assert.ok(!sim.st.holed(cell)); assert.equal(countOf(p.inv, 'plank'), 6); assert.equal(sim.st.obstacle(cell), 'wall'); for (const b of sim.st.plan.get(cell)!) assert.ok(b.alive && b.col);
});

test('co-op: bases reach everyone, and those who join late', () => {
  const room = new Room('code', 'key'), reps: Replica[] = [], seats: any[] = [];
  const join = (name: string, host: boolean) => {
    const i = reps.length; reps.push(null as any); const send = (m: any) => room.message(seats[i], JSON.parse(JSON.stringify(m)));
    const link: Link = { close() {}, backlog: () => 0, send: d => { if (typeof d !== 'string') { reps[i]?.receive(d); return; } const m: ToClient = JSON.parse(d); if (m.t === 'start') { reps[i] = new Replica(m.seed, m.you, send); queueMicrotask(() => {}); later.push(() => send({ t: 'ready' })); } else if (m.t === 'full') reps[i].full(m); } };
    seats[i] = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: host ? 'key' : undefined, token: name + '-token', name });
  };
  const later: (() => void)[] = [], run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < secs * 60; i++) { for (const f of later.splice(0)) f(); room.tick(); reps.forEach((r, k) => { if (r?.live) { r.step({ ...emptyInput(), ax: r.me.x, az: r.me.z + 5, ...(k ? {} : inp), cmds: k || i ? undefined : inp.cmds }); r.sim.events.length = 0; } }); } };
  join('Ann', true); join('Bob', false); room.message(seats[0], { t: 'start', seed: 4 }); run(1); const sim = room.sim!; quiet(sim);
  const p = sim.players.get(1)!, s = yard(sim, p); sim.teleport(sim.players.get(2)!, s.x - 3, s.z); give(p, [['wire', 1], ['sandbag', 2]]); run(1);
  for (const id of ['wire', 'sandbag'] as const) { const uid = reps[0].me.inv.find(i => i.id === id)!.uid; run(2, { cmds: [{ c: 'place', uid, x: s.x, z: s.z + (id === 'wire' ? 2.5 : 1.5), turn: 0 }] }); }
  assert.equal(sim.builds.list.size, 2); const bag = [...sim.builds.list.values()].find(b => b.kind === 'sandbag')!; sim.builds.damage(bag, BUILDS.sandbag.hp * 0.6);
  const cans = sim.builds.add('cans', s.x + 3, s.z, 0), box = sim.addContainer('crate', s.x + 2, s.z - 2, 0, []); box.searched = true; run(0.3); sim.builds.remove(cans); sim.removeContainer(box);
  const w = sim.st.windows[0]; sim.st.addBoard(w); sim.st.plateBoard(w); const wall = sim.st.blocks.filter(b => b.row === 0 && !sim.st.windowAt.has(b.cell))[5]; sim.st.breakBlock(wall, 0, 0, false); run(1); assert.ok(reps.every(r => !r.sim.st.blocks[wall.id].alive)); sim.st.mend(wall.cell); run(1);
  join('Late', false); run(1.5); assert.equal(reps.length, 3);
  for (const r of reps) {
    assert.deepEqual([...r.sim.builds.list.values()].map(r.sim.builds.wire).sort((a, b) => a[0] - b[0]), [...sim.builds.list.values()].map(sim.builds.wire)); assert.ok(r.sim.st.blocks[wall.id].alive); assert.ok(r.sim.st.windows[0].boards[0].metal);
    assert.ok(r.sim.containers[box.id].gone); assert.equal(r.sim.st.obstacle(bag.cells[0]), 'vault'); assert.equal(r.sim.containers.filter(c => c.kind === 'bench').length, sim.containers.filter(c => c.kind === 'bench').length);
  }
  assert.deepEqual(reps[0].me.inv.map(i => [i.id, i.n]), p.inv.map(i => [i.id, i.n])); const z0 = p.z; run(1.5, { mz: 1 }); assert.ok(p.z > z0 + 0.3 && p.z < bag.z); assert.ok(Math.abs(reps[0].me.z - p.z) < 0.05, 'prediction agrees at the sandbags');
});
