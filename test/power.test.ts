// Power and light: fuel, the generator, floodlights, and what they do to zombies.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput, type Player, type PlayerInput } from '../src/sim/player.ts';
import { BUILDS, POWER, whyNot, type Built } from '../src/sim/builds.ts';
import { countOf, makeItem } from '../src/sim/items.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt } from '../src/sim/structures.ts';
import { spawnZombie } from '../src/sim/zombies.ts';
import { Replica } from '../src/net/replica.ts';
import { Room, type Link } from '../src/net/room.ts';
import { PROTOCOL, type ToClient } from '../src/net/protocol.ts';

await RAPIER.init();

function quiet(sim: Sim) { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.clock = 0; }
function open(sim: Sim, p: Player) {
  for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z); for (let a = -11; a <= 11 && ok; a++) for (let b = -11; b <= 11 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1;
    if (ok) { sim.teleport(p, x, z); sim.addContainer('bench', x - 8, z - 8, 0, []).searched = true; return { x, z }; }
  }
  throw new Error('no open ground');
}
function yard(seed = 4) {
  const sim = new Sim(seed), p = sim.addPlayer(1); quiet(sim); p.inv = []; p.pack = makeItem('pack3'); p.vest = null; const s = open(sim, p), said: string[] = [];
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 5, ...inp, cmds: i ? undefined : inp.cmds }]])); for (const e of sim.events) if (e.t === 'msg') said.push(e.text); sim.events.length = 0; } };
  return { sim, p, run, s, said };
}
const fuelled = (sim: Sim, x: number, z: number, secs: number) => { const g = sim.builds.add('generator', x, z, 0); g.fuel = secs; sim.builds.switch(g, true); return g; };

test('fuel comes out of cars and pumps, until they are dry', () => {
  const { sim, p, run } = yard(), cans = sim.tanks.reduce((n, t) => n + t.left, 0); console.log(`   ${sim.cars.length} cars and ${sim.tanks.length - sim.cars.length} pumps hold ${cans} cans`); assert.ok(cans > 12);
  // A pump: hold E.
  const t = sim.tanks.find(k => !k.car && k.left && [0, 1, 2, 3].some(q => { const x = k.x + Math.sin(q * 1.571) * 1.1, z = k.z + Math.cos(q * 1.571) * 1.1; if (!sim.nav.isOpen(x, z)) return false; sim.teleport(p, x, z); quiet(sim); run(0.2, { ax: k.x, az: k.z }); return p.interact?.kind === 'tank'; }))!; assert.ok(t); t.left = 1;
  const face = { ax: t.x, az: t.z }; run(1, { ...face, use: true }); run(0.2, face); assert.equal(t.left, 1, 'letting go stops it'); run(3, { ...face, use: true }); assert.equal(t.left, 0); assert.equal(countOf(p.inv, 'fuel'), 1); run(0.2, face); run(3, { ...face, use: true }); assert.equal(countOf(p.inv, 'fuel'), 1, 'dry');
  // A car: in its window.
  const c = sim.cars.find(q => sim.garage.fuel(q) === 1 && sim.garage.fault(q) && [1.5, -1.5].some(s => { const x = q.x + Math.cos(q.yaw) * s, z = q.z - Math.sin(q.yaw) * s; if (!sim.nav.isOpen(x, z)) return false; sim.teleport(p, x, z); quiet(sim); run(0.2, { ax: q.x, az: q.z }); return p.interact?.kind === 'car' && p.interact.c === q; }))!; assert.ok(c);
  const at = { ax: c.x, az: c.z }; run(1.8, { ...at, use: true }); run(0.2, at); assert.ok(p.open >= 0); for (let i = 0; i < 2; i++) { run(0.1, { ...at, cmds: [{ c: 'car', job: 'siphon', n: 0 }] }); run(3, at); } assert.equal(sim.garage.fuel(c), 0); assert.equal(countOf(p.inv, 'fuel'), 2, 'one can, then dry');
});

test('a generator is filled, started, lights its lamps, runs dry, and packs away', () => {
  const { sim, p, run, s, said } = yard(); p.inv.push(makeItem('generator'), makeItem('fuel', 2), makeItem('flood', 1));
  run(2.2, { cmds: [{ c: 'place', uid: p.inv[0].uid, x: s.x, z: s.z + 1.2, turn: 0 }] }); const g = [...sim.builds.list.values()][0]; assert.equal(g?.kind, 'generator');
  assert.equal(whyNot(sim, p, 'generator', s.x + 2, s.z, 0), 'There is already a generator here');
  run(1.6, { cmds: [{ c: 'place', uid: p.inv.find(i => i.id === 'flood')!.uid, x: s.x + 2, z: s.z + 1, turn: 11 }] }); const l = [...sim.builds.list.values()][1]; assert.equal(l?.kind, 'flood'); assert.equal(l.turn, 3, 'eight ways round'); assert.equal(sim.builds.source(l), g);
  run(0.1, { use: true }); run(1.6); assert.ok(!g.on); assert.ok(said.some(t => t.includes('empty')), said.join());
  run(2.2, { use: true }); assert.equal(g.fuel, POWER.can); run(0.2); run(0.1, { use: true }); run(1.6); assert.ok(g.on, 'started');
  const sx = Math.sin(3 * Math.PI / 4), cz = Math.cos(3 * Math.PI / 4); assert.ok(sim.builds.lit(l.x + sx * 8, l.z + cz * 8)); assert.ok(!sim.builds.lit(l.x - sx * 8, l.z - cz * 8), 'only in front');
  g.fuel = 1; run(1.2); assert.ok(!g.on && g.fuel === 0); assert.ok(said.includes('The generator has run dry')); assert.ok(!sim.builds.lit(l.x + sx * 8, l.z + cz * 8));
  sim.builds.refuel(g); sim.builds.refuel(g); p.inv = p.inv.filter(i => i.id !== 'fuel'); run(0.2); run(2.2, { use: true }); assert.equal(sim.builds.list.size, 1); assert.equal(countOf(p.inv, 'generator'), 1); assert.equal(countOf(p.inv, 'fuel'), 2, 'unused fuel comes back');
});

test('a generator feeds four lamps, the nearest within reach', () => {
  const { sim, s } = yard(), g = fuelled(sim, s.x, s.z, 100), far = sim.builds.add('flood', s.x + POWER.cable + 1, s.z, 0), l = [6, 2, 5, 3, 4].map(d => sim.builds.add('flood', s.x + d, s.z + 1, 0));
  assert.equal(sim.builds.source(far), null); assert.equal(sim.builds.source(l[0]), null, 'a fifth gets nothing'); assert.ok(l.slice(1).every(b => sim.builds.source(b) === g));
  sim.builds.remove(l[1]); assert.equal(sim.builds.source(l[0]), g, 'until one goes'); sim.builds.remove(g); assert.equal(sim.builds.cables.length, 0);
});

test('a running generator draws wanderers and gets smashed; a silent one is left alone; light shows you up', () => {
  const night = (on: boolean) => {
    const { sim, p, run, s } = yard(), g = fuelled(sim, s.x, s.z, 200); if (!on) sim.builds.switch(g, false); sim.teleport(p, s.x + 45, s.z); sim.dev.god = true;
    const z = spawnZombie(sim, 'walker', s.x - 9, s.z + 3, false); z.yaw = 0; run(40); return { gone: BUILDS.generator.hp - g.hp, d: Math.hypot(z.x - g.x, z.z - g.z) };
  };
  const loud = night(true), still = night(false); assert.ok(loud.gone > 50, `damage ${loud.gone}, ${loud.d.toFixed(1)} m away`); assert.equal(still.gone, 0);
  const spotted = (lit: boolean) => { const { sim, p, run, s } = yard(); sim.phase = 'night'; sim.toSpawn = []; sim.phaseT = 1e6; sim.toSpawn = ['walker']; (sim as any).spawnT = 1e9; if (lit) { fuelled(sim, s.x - 4, s.z - 3, 200); sim.builds.add('flood', s.x, s.z - 3, 0); } const z = spawnZombie(sim, 'walker', s.x + 1, s.z + 14.5, false); z.yaw = Math.PI; z.speed = 0; p.light = false; run(8); return z.aware; }; // it takes them a moment to make you out
  assert.ok(spotted(true)); assert.ok(!spotted(false));
});

test('co-op: power reaches everyone, and those who join late', () => {
  const room = new Room('code', 'key'), reps: Replica[] = [], seats: any[] = [], later: (() => void)[] = [];
  const join = (name: string, host: boolean) => {
    const i = reps.length; reps.push(null as any); const send = (m: any) => room.message(seats[i], JSON.parse(JSON.stringify(m)));
    const link: Link = { close() {}, backlog: () => 0, send: d => { if (typeof d !== 'string') { reps[i]?.receive(d); return; } const m: ToClient = JSON.parse(d); if (m.t === 'start') { reps[i] = new Replica(m.seed, m.you, send); later.push(() => send({ t: 'ready' })); } else if (m.t === 'full') reps[i].full(m); } };
    seats[i] = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: host ? 'key' : undefined, token: name + '-token', name });
  };
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < secs * 60; i++) { for (const f of later.splice(0)) f(); room.tick(); reps.forEach((r, k) => { if (r?.live) { r.step({ ...emptyInput(), ax: r.me.x, az: r.me.z + 5, ...(k ? {} : inp) }); r.sim.events.length = 0; } }); } };
  join('Ann', true); join('Bob', false); room.message(seats[0], { t: 'start', seed: 4 }); run(1); const sim = room.sim!; quiet(sim); const p = sim.players.get(1)!, s = open(sim, p); sim.teleport(sim.players.get(2)!, s.x - 3, s.z);
  p.inv = [makeItem('fuel', 2)]; const g = sim.builds.add('generator', s.x, s.z + 1.2, 0), l = sim.builds.add('flood', s.x + 3, s.z, 5); run(0.6);
  run(1.9, { use: true }); run(0.3); run(0.1, { use: true }); run(2); assert.ok(g.on && g.fuel > 60); assert.equal(countOf(reps[0].me.inv, 'fuel'), 1);
  const t = sim.tanks.find(k => k.left)!; t.left--; sim.tapped.add(t.id); run(12); join('Late', false); run(1.5);
  const same = (b: Built, sm: Sim) => { const o = sm.builds.list.get(b.id)!; assert.ok(o.on === b.on && Math.abs(o.fuel - b.fuel) <= 10.1 && o.turn === b.turn, `${o.on} ${o.fuel} vs ${b.fuel}`); };
  for (const r of reps) { same(g, r.sim); same(l, r.sim); assert.equal(r.sim.builds.source(r.sim.builds.list.get(l.id)!)?.id, g.id); assert.equal(r.sim.tanks[t.id].left, t.left); }
  run(0.1, { use: true }); run(0.5); assert.ok(!g.on); assert.ok(reps.every(r => !r.sim.builds.list.get(g.id)!.on));
});

test('new map tiles have fuel too, in the same order for everyone', () => {
  const a = new Sim(4, undefined, 'server'), b = new Sim(4, undefined, 'client'), n = a.tanks.length;
  for (const s of [a, b]) s.addTile(1, 0);
  const list = (s: Sim) => s.tanks.map(k => [k.id, k.x, k.z, k.left]);
  assert.ok(a.tanks.length > n); assert.ok(a.tanks.slice(n).some(k => k.left > 0 && k.x > 256)); assert.deepEqual(list(a), list(b));
});
