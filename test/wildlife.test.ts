// Crows and deer: atmosphere and stealth only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Replica } from '../src/net/replica.ts';
import { Room, type Link } from '../src/net/room.ts';
import { emptyInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { WILD } from '../src/sim/wildlife.ts';
import { yard } from './yard.ts';

/** A yard with no animals but the ones a test puts there. */
function quiet() {
  const y = yard(), W = y.sim.wild; (W as any).populate = () => {}; W.list = [];
  return { ...y, W };
}

test('crows burst up when you come close, and the racket carries; creeping gets you closer', () => {
  const y = quiet(); y.run(0.5, { crouch: true }); const a = y.W.add('birds', y.p.x, y.p.z + 6);
  y.run(0.3, { crouch: true }); assert.equal(a.state, 0, 'crouched, they let you');
  y.run(0.3); assert.equal(a.state, 1); assert.ok(y.log.some(e => e.t === 'flush')); assert.ok(y.heard.includes(WILD.alarm));
  y.run(WILD.flight + 0.5); assert.ok(!y.W.list.includes(a), 'gone');
});

test('a deer freezes and watches, then crashes away', () => {
  const y = quiet(), a = y.W.add('deer', y.p.x, y.p.z + 20);
  y.run(0.5); assert.equal(a.state, 2);
  const d0 = Math.hypot(a.x - y.p.x, a.z - y.p.z); y.run(WILD.stare + 1);
  assert.equal(a.state, 1); assert.ok(y.log.some(e => e.t === 'crashing')); assert.ok(Math.hypot(a.x - y.p.x, a.z - y.p.z) > d0 + 4);
});

test('a gunshot clears the area, a footstep does not', () => {
  const y = quiet(), a = y.W.add('birds', y.p.x + 30, y.p.z);
  y.sim.noise(y.p.x, y.p.z, 6); assert.equal(a.state, 0);
  y.sim.noise(y.p.x, y.p.z, 60); assert.equal(a.state, 1);
});

test('animals come only near players, from their own random stream', () => {
  const a = new Sim(7), b = new Sim(7); a.addPlayer(1); b.addPlayer(1);
  (b.wild as any).populate = () => {};
  for (let i = 0; i < 130; i++) for (const s of [a, b]) s.step(new Map([[1, emptyInput()]]));
  assert.ok(a.wild.list.length > 0); assert.equal(b.wild.list.length, 0);
  assert.equal(a.rng.next(), b.rng.next(), 'the game’s own stream is untouched');
  const p = a.players.get(1)!;
  for (const q of a.wild.list) assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < WILD.keep);
});

test('co-op: the server runs the animals and the client is sent the near ones', () => {
  const room = new Room('code', 'key'); let rep: Replica | undefined; let seat: any;
  const link: Link = { close() {}, backlog: () => 0, send: d => { if (typeof d !== 'string') { rep?.receive(d); return; } const m: ToClient = JSON.parse(d); if (m.t === 'start') rep = new Replica(m.seed, m.you, x => room.message(seat, JSON.parse(JSON.stringify(x)) as ToServer)); else if (m.t === 'full') rep!.full(m); } };
  seat = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: 'key', token: 'token-number-0', name: 'P0' });
  room.start(4); room.message(seat, { t: 'ready' }); const sim = room.sim!; sim.dev.god = sim.dev.ghost = true;
  (sim.wild as any).populate = () => {}; sim.wild.list = [];
  const go = (n: number) => { for (let i = 0; i < n; i++) { if (rep?.live) { rep.step(emptyInput()); rep.sim.events.length = 0; } room.tick(); } };
  go(30); const p = sim.players.get(1)!;
  const near = sim.wild.add('deer', p.x + 30, p.z); sim.wild.add('birds', p.x + 500, p.z); go(30);
  assert.deepEqual(rep!.sim.wild.list.map(a => [a.id, a.kind]), [[near.id, 'deer']]);
  sim.wild.list = []; go(30); assert.equal(rep!.sim.wild.list.length, 0);
});
