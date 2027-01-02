// The dead and their smell: how far it carries, who comes, fading, dragging, burning, why they come, and what a client is told.
// One server world and one client copy for the whole file: making them is slow.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { GORE, PLAYER, WEAPONS } from '../src/sim/config.ts';
import { emptyInput, findInteract, type PlayerInput } from '../src/sim/player.ts';
import { countOf, makeItem } from '../src/sim/items.ts';
import { P } from '../src/sim/rig.ts';
import { Sim, type SimEvent } from '../src/sim/sim.ts';
import { cellAt } from '../src/sim/structures.ts';
import { GROUND } from '../src/sim/worldgen.ts';
import { damageZombie, spawnZombie, type Zombie } from '../src/sim/zombies.ts';
import type { DrawnEvent } from '../src/sim/gore.ts';
import { Replica } from '../src/net/replica.ts';
import { Room, type Seat } from '../src/net/room.ts';
import { PROTOCOL, type ToClient } from '../src/net/protocol.ts';

await RAPIER.init();

const room = new Room('code', 'key'), sent: (string | Uint8Array)[] = [];
const link = { send: (d: string | Uint8Array) => { sent.push(d); }, close() {}, backlog: () => 0 };
const seat: Seat = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: 'key', token: 'gore-token', name: 'Ann' })!;
room.message(seat, { t: 'start', seed: 4 });
const sim: Sim = room.sim!, G = sim.gore;
const p = sim.addPlayer(1);
for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z);
(sim as any).dropAt = -1; Object.assign(sim.dev, { god: true, ghost: true, clock: 0 }); sim.phaseT = 1e6; sim.setWeather('clear'); sim.dev.weatherAt = -99;
const spot = (() => {
  for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z) && [GROUND.grass, GROUND.forest, GROUND.field].includes(sim.groundAt(cellAt(x, z)));
    for (let a = -20; a <= 20 && ok; a++) for (let b = -20; b <= 20 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1 && !sim.indoors(x + a, z + b);
    if (ok) return { x, z };
  }
  throw new Error('no open ground');
})();

const log: SimEvent[] = [];
const step = (inp: Partial<PlayerInput> = {}) => { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 6, ...inp }]])); log.push(...sim.events.splice(0)); };
const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) step(inp); };
const reset = (dx = 0, dz = 0) => {
  for (const z of [...sim.zombies]) sim.removeZombie(z); G.clear(); sim.noiseAt = null; sim.fire.douse(); sim.ground.length = 0;
  sim.teleport(p, spot.x + dx, spot.z + dz); p.haul = 0; p.action = null; p.inv = []; run(0.1); log.length = 0;
};
const walker = (x: number, z: number) => { const o = spawnZombie(sim, 'walker', x, z, false); o.speed = 1.2; o.wanderYaw = 99; o.wanderT = 1e6; o.groanT = 1e9; o.yaw = Math.PI; return o; };
const kill = (z: Zombie, quiet = false) => { G.quiet = quiet; damageZombie(sim, z, P.chest, 9999, new Vector3(0, 0.3, 0), 30, false); G.quiet = false; };
const dead = (x: number, z: number, quiet = false) => kill(walker(x, z), quiet);
const six = (quiet = false) => { for (let i = 0; i < 6; i++) dead(spot.x + (i % 3) * 1.5 - 1.5, spot.z + (i / 3 | 0) * 1.5, quiet); };
const reach = () => Math.max(0, ...G.smells().map(c => c.reach));
const blood = () => [...G.bodies.values()].reduce((a, b) => a + b.blood, 0);

test('the smell carries farther the more lies there, less for a quiet kill, and never past the cap', () => {
  reset(0, -12);
  assert.equal(reach(), 0); assert.equal(G.reek(spot.x, spot.z), null);
  dead(spot.x, spot.z, true); const quiet = reach(); assert.ok(quiet > 7 && quiet < 9, `a takedown: ${quiet}`);
  G.clear(); dead(spot.x, spot.z); const shot = reach(); assert.ok(shot > 12 && shot < 14, `a shot one: ${shot}`);
  assert.equal(G.bodies.size, 1); assert.equal(G.stains.size, 1); assert.ok(G.near(spot.x + 1, spot.z, 2)); assert.equal(G.near(spot.x + 4, spot.z, 2), null);
  const here = G.reek(spot.x + 2, spot.z)!; assert.ok(here.str > 0 && here.str <= 1 && here.reach === shot && Math.abs(here.x - spot.x) < 0.5);
  assert.equal(G.reek(spot.x + 60, spot.z), null);
  G.clear(); six(); const many = reach(); assert.ok(many > 24 && many < 31, `six shot: ${many}`);
  for (let i = 0; i < 70; i++) G.addBody(1e6 + i, spot.x, spot.z, 1);
  assert.equal(G.bodies.size, GORE.bodies); assert.equal(reach(), GORE.max);
  for (let i = 0; i < 100; i++) G.addStain(spot.x + i * 2, spot.z, 0.5);
  assert.equal(G.stains.size, GORE.stains);
});

test('it fades to nothing by itself: a takedown in a minute and a half, a fight in a few minutes; none of it draws from the world’s dice', () => {
  reset(0, -12);
  dead(spot.x, spot.z, true); G.age(60, false); assert.ok(reach() > 0); G.age(35, false); assert.equal(reach(), 0, 'gone');
  assert.equal(G.bodies.size, 1, 'the body stays, to be dragged or burnt');
  G.clear(); six(); const dice = JSON.stringify(sim.rng);
  G.age(240, false); assert.ok(reach() > 13, `still dangerous after four minutes: ${reach()}`);
  G.age(130, false); assert.equal(reach(), 0); assert.equal(G.stains.size, 0);
  G.addBody(7, spot.x, spot.z, 1); G.addStain(spot.x, spot.z, 1); G.reek(spot.x, spot.z); G.light(G.bodies.get(7)!); for (let i = 0; i < 90; i++) G.update(1 / 60);
  assert.equal(JSON.stringify(sim.rng), dice); sim.events.length = 0;
});

test('rain washes it away out of doors, not indoors, and puts out burning bodies', () => {
  reset(0, -12);
  const inside = (() => { for (let r = 2; r < 250; r += 1) for (let a = 0; a < 6.28; a += 1 / r) { const x = spot.x + Math.cos(a) * r, z = spot.z + Math.sin(a) * r; if (sim.indoors(x, z)) return { x, z }; } throw new Error('no roof'); })();
  sim.setWeather('rain'); sim.dev.weatherAt = -99;
  G.addBody(1, spot.x, spot.z, 1); G.addBody(2, inside.x, inside.z, 1); G.addStain(spot.x + 8, spot.z, 1); G.addStain(inside.x, inside.z, 1);
  G.age(60);
  const [out, roof] = [...G.bodies.values()]; assert.ok(Math.abs(roof.blood - (1 - 60 / GORE.life)) < 0.01, `indoors ${roof.blood}`);
  assert.ok(1 - out.blood > 3 * (1 - roof.blood), `outdoors ${out.blood}`);
  G.light(out); run(GORE.burn.secs + 1); assert.ok(G.bodies.has(1) && G.bodies.get(1)!.burn === 0, 'rained out');
  sim.setWeather('clear'); sim.dev.weatherAt = -99;
  sim.fire.splash(spot.x, spot.z, 1); run(0.1); assert.ok(G.bodies.get(1)!.burn > 0, 'a bottle of fire sets it alight'); assert.equal(G.bodies.get(2)!.burn, 0);
  assert.ok(sim.fire.lit(spot.x, spot.z));
});

// A dozen idle walkers stand about the same spot in three rings; six more are cleared away there, and we count who comes to look.
const ring = (fn: () => void) => {
  reset(0, 36); const idle: Zombie[] = [], came = new Set<Zombie>();
  for (const [r, turn] of [[11, 0], [19, 0.5], [31, 1]]) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + turn; const q = sim.openNear(spot.x + Math.sin(a) * r, spot.z + Math.cos(a) * r); idle.push(walker(q.x, q.z)); }
  fn();
  for (let t = 0; t < 50 * 60; t++) { step(); if (t % 30 === 0) for (const o of idle) if (Math.hypot(o.x - spot.x, o.z - spot.z) < 6) came.add(o); }
  return came.size;
};
const clearing = (quiet: boolean, loud: boolean) => () => {
  const noise = WEAPONS.find(w => w.id === 'pistol')!.noise;
  for (let i = 0; i < 6; i++) { dead(spot.x + (i % 3) * 1.5 - 1.5, spot.z + (i / 3 | 0) * 1.5, quiet); if (loud) sim.noise(spot.x, spot.z, noise); run(0.5); }
};

test('clearing with a gun draws clearly more than quiet takedowns, and shot bodies alone draw more than quiet ones', () => {
  const gun = ring(clearing(false, true)), shot = ring(clearing(false, false)), quiet = ring(clearing(true, false));
  console.log(`came: gun ${gun}, shot bodies without the noise ${shot}, takedowns ${quiet} of 12`);
  assert.ok(gun >= quiet + 4, `gun ${gun}, quiet ${quiet}`); assert.ok(shot >= quiet + 2, `shot ${shot}, quiet ${quiet}`); assert.ok(gun >= shot);
});

test('one that has come noses about, then has had enough and does not go back', () => {
  reset(0, 36); six(); const o = walker(spot.x + 10, spot.z);
  let there = 0; for (let t = 0; t < 40 * 60 && !there; t++) { step(); if (Math.hypot(o.x - spot.x, o.z - spot.z) < 3) there = t; }
  assert.ok(there, 'it came'); assert.ok(G.going(o));
  run(GORE.linger + 4); assert.ok(!G.going(o), 'done with it');
  for (let t = 0; t < 20; t++) { run(1); assert.ok(!G.going(o), 'not again'); }
  assert.ok(reach() > 10, 'though it still smells');
});

test('why they are coming: told once for the bunch, to the players near them only', () => {
  reset(0, 30); const far = sim.addPlayer(2, spot.x, spot.z + 30); sim.teleport(far, spot.x + 150, spot.z); run(0.1); log.length = 0;
  const drawn = () => log.filter(e => e.t === 'drawn') as DrawnEvent[];
  for (let i = 0; i < 3; i++) walker(spot.x + i * 2, spot.z);
  sim.noise(spot.x + 8, spot.z, 20); run(1.5);
  assert.deepEqual(drawn().map(e => [e.p, e.why, e.n, e.x]), [[1, 'noise', 3, spot.x + 8]]);
  sim.noise(spot.x + 8, spot.z, 20); run(1.5); assert.equal(drawn().length, 1, 'not said twice');
  for (const z of [...sim.zombies]) sim.removeZombie(z); sim.noiseAt = null; log.length = 0;
  for (let i = 0; i < 3; i++) walker(spot.x + 10 + i, spot.z + i);
  G.addBody(9, spot.x, spot.z, 1); G.addStain(spot.x, spot.z, 1); run(16);
  const why = drawn(); assert.ok(why.length >= 1 && why.every(e => e.p === 1 && e.why === 'gore'), JSON.stringify(why)); assert.ok(why.length <= 2);
  // The room passes it to its player, however far off the thing is, and to nobody else.
  const out = (id: number) => ({ id, out: {} as { ev?: unknown[] }, watch: 0 });
  const a = out(1), b = out(2); (room as any).event({ t: 'drawn', p: 1, why: 'gore', n: 1, x: spot.x + 500, z: spot.z }, [a, b]);
  assert.equal(a.out.ev?.length, 1); assert.equal(b.out.ev, undefined);
  sim.removePlayer(2);
});

test('the dead come last: tap to drag one slowly, the smell goes with it, and E or Space lets go', () => {
  reset(0, -1); dead(spot.x, spot.z);
  const body = [...G.bodies.values()][0]; run(0.2);
  assert.equal(findInteract(sim, p)?.kind, 'body');
  sim.ground.push({ id: 99999, item: makeItem('bandage'), x: spot.x + 0.4, z: spot.z - 0.3, yaw: 0, auto: -1 }); assert.equal(findInteract(sim, p)?.kind, 'item', 'anything else wins'); sim.ground.length = 0;
  run(0.05, { use: true }); run(0.1); assert.equal(p.haul, body.id); assert.equal(body.by, p.id);
  const z0 = p.z, mag = p.guns[2]!.mag; run(4, { mz: 1, sprint: true, fire: true });
  const went = p.z - z0; assert.ok(went > 2 && went < PLAYER.walk * GORE.haul.walk * 4 + 0.2, `went ${went}`); assert.equal(p.guns[2]!.mag, mag, 'no firing');
  assert.ok(Math.abs(Math.hypot(body.x - p.x, body.z - p.z) - GORE.haul.rope) < 0.05, 'on a short rope');
  run(8, { mz: 1 }); assert.ok(body.z - spot.z > 12);
  const c = G.smells(); assert.ok(c[0].z - spot.z > 8, 'the most of it went along'); assert.ok(c.some(o => Math.abs(o.z - spot.z) < 3), 'the blood stayed'); assert.ok(G.stains.size >= 3, 'and a smear or two on the way');
  run(0.05, { use: true }); run(0.2); assert.equal(p.haul, 0); assert.equal(body.by, 0); run(0.5); assert.equal(p.haul, 0, 'not straight back up');
  const lay = { x: body.x, z: body.z }; run(1, { mz: 1 }); assert.deepEqual({ x: body.x, z: body.z }, lay);
  assert.ok(G.grab(p, body) === true); p.body.setTranslation({ x: p.x, y: 0.9, z: p.z }, true); run(0.05, { vault: true }); assert.equal(p.haul, 0, 'Space');
  assert.ok(G.grab(p, body)); sim.teleport(p, p.x + 10, p.z); run(0.1); assert.equal(p.haul, 0, 'too far');
});

test('one can burns a whole pile, and takes most of the blood with it', () => {
  reset(0, -1.2); for (let i = 0; i < 6; i++) dead(spot.x + (i % 3) * 0.4 - 0.4, spot.z + (i / 3 | 0) * 0.4);
  run(0.2); run(2.6, { use: true }); assert.equal([...G.bodies.values()].filter(b => b.burn).length, 0, 'nothing to light it with');
  run(0.2); p.inv = [makeItem('fuel', 2)]; run(GORE.burn.time + 0.6, { use: true });
  assert.equal([...G.bodies.values()].filter(b => b.burn > 10).length, 6); assert.equal(countOf(p.inv, 'fuel'), 1, 'one can');
  assert.equal(findInteract(sim, p)?.kind ?? null, null, 'no dragging a burning one'); assert.ok(sim.fire.lit(spot.x, spot.z));
  const str = () => [...G.stains.values()].reduce((a, s) => a + s.str, 0), before = str();
  run(GORE.burn.secs); assert.equal(G.bodies.size, 0); assert.ok(str() < before * 0.25); assert.equal(sim.fire.flames.size, 0, 'the ground did not catch');
});

test('dev tools: shot and quiet bodies (thrown down a moment later on a server), age, wash, clear, sniff and why', () => {
  reset(); const cmd = (a: string, b?: number) => { run(1 / 60, { cmds: [{ c: 'dev', op: 'gore', a, b }] }); };
  cmd('kill', 3); assert.equal(G.bodies.size, 0); run(0.6); assert.equal(G.bodies.size, 3); assert.ok(blood() > 2.9);
  cmd('clear'); assert.equal(G.bodies.size + G.stains.size, 0);
  cmd('quiet', 2); run(0.6); assert.ok(G.bodies.size === 2 && blood() < 0.6);
  cmd('pile'); run(0.6); assert.equal(G.bodies.size, 8); cmd('haul'); assert.ok(p.haul); cmd('burn'); assert.ok([...G.bodies.values()].some(b => b.burn));
  cmd('age', 100); cmd('wash'); assert.equal(blood(), 0); assert.equal(G.stains.size, 0);
  cmd('sniff', 4); assert.equal(sim.zombies.length, 4);
  log.length = 0; for (let i = 0; i < 5; i++) cmd('why'); run(0.1); assert.deepEqual(new Set((log.filter(e => e.t === 'drawn') as DrawnEvent[]).map(e => e.why)), new Set(['noise', 'gore', 'wound', 'trail', 'cry']));
});

test('co-op: a late joiner gets them all, changes follow, the client drags one itself and loses the ragdoll when it burns', () => {
  reset(0, -1); dead(spot.x + 12, spot.z); run(0.1);
  sent.length = 0;
  const rep = new Replica(4, 1, m => room.message(seat, m));
  room.message(seat, { t: 'ready' });
  const pump = () => { for (const d of sent.splice(0)) if (typeof d !== 'string') rep.receive(d); else { const m = JSON.parse(d) as ToClient; if (m.t === 'full') rep.full(m); } };
  const both = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < secs * 60; i++) { rep.step({ ...emptyInput(), ax: rep.me.x, az: rep.me.z + 6, ...inp }); room.tick(); pump(); } };
  pump();
  const R = rep.sim.gore, ids = (g: typeof G) => [...g.bodies.keys()].sort();
  assert.deepEqual(ids(R), ids(G)); assert.equal(R.stains.size, G.stains.size); assert.ok(R.reek(spot.x + 12, spot.z), 'the client can smell it too');
  const victim = walker(spot.x, spot.z); victim.speed = 0; both(0.5); assert.ok(rep.sim.zombies.some(z => z.id === victim.id));
  kill(victim); both(1);
  assert.ok(R.bodies.has(victim.id)); const corpse = rep.sim.corpses.find(c => c.zid === victim.id)!; assert.ok(corpse, 'the ragdoll knows whose it is');
  both(0.05, { use: true }); both(0.6); assert.equal(p.haul, victim.id); assert.equal(rep.me.haul, victim.id);
  const z0 = rep.me.z, hip = corpse.pose.p[P.pelvis].z; both(3, { mz: 1 });
  const body = R.bodies.get(victim.id)!, real = G.bodies.get(victim.id)!;
  assert.ok(body.z - spot.z > 3, 'it came along'); assert.ok(Math.hypot(body.x - real.x, body.z - real.z) < 0.8, 'close to where the server has it'); assert.ok(rep.me.z - z0 < PLAYER.walk * GORE.haul.walk * 3 + 0.2, 'slowed in prediction too');
  assert.ok(corpse.pose.p[P.pelvis].z - hip > 2.5, 'and the ragdoll with it');
  both(0.05, { use: true }); both(1); assert.equal(rep.me.haul, 0); const now = R.bodies.get(victim.id)!; assert.equal(now.by, 0); assert.ok(Math.hypot(now.x - real.x, now.z - real.z) < 0.1);
  G.light(real); both(1); assert.ok(R.bodies.get(victim.id)!.burn > 0); both(GORE.burn.secs);
  assert.ok(!R.bodies.has(victim.id)); assert.ok(!rep.sim.corpses.some(c => c.zid === victim.id));
  G.clear(); both(0.2); assert.equal(R.bodies.size + R.stains.size, 0);
});
