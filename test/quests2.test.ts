// The Butcher, the radio that tells of a quest, and the squad sharing them.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { SIDES } from '../src/sim/quests.ts';
import { QUEST } from '../src/sim/quest-data.ts';
import { recipesFor } from '../src/sim/builds.ts';
import { markRead } from '../src/sim/story.ts';
import { lost } from '../src/sim/rescue.ts';
import { spawnZombie } from '../src/sim/zombies.ts';
import { Room, type Seat } from '../src/net/room.ts';
import { Replica } from '../src/net/replica.ts';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';

import { world } from './quests-world.ts';

await RAPIER.init();

const vests = (sim: Sim) => sim.containers.filter(c => c.kind === 'duffel' && c.items.some(i => i.id === 'frag')).length;

test('the Butcher: narrowed down by his kills, keeps his wounds, goes home, and dies once', () => {
  const { sim, p, Q, run, look, card } = world(), lair = Q.sites.find(s => s.kind === 'lair')!, kills = Q.sites.filter(s => s.kind === 'kill');
  const ours = () => sim.zombies.filter(z => z.lair), clear = () => { for (const z of [...sim.zombies]) if (z.type !== 'butcher') sim.removeZombie(z); for (const c of sim.stream.chunks.values()) c.pop = []; };
  run(1); assert.equal(ours().length, 0, 'nobody there, nobody awake');
  assert.ok(Q.take('butcher', true) === false); clear(); look(kills[0]); assert.ok(Q.take('butcher', true)); const r1 = card('butcher').at!.r!; assert.ok(Math.hypot(card('butcher').at!.x - lair.x, card('butcher').at!.z - lair.z) < r1);
  look(kills[1]); const r2 = card('butcher').at!.r!; assert.ok(r2 < r1 && Math.hypot(card('butcher').at!.x - lair.x, card('butcher').at!.z - lair.z) < r2);
  look(kills[2]); assert.equal(card('butcher').at!.x, lair.x); assert.equal(card('butcher').at!.r, undefined);
  Q.side.butcher.on = false; sim.teleport(p, lair.x + 30, lair.z); clear(); run(0.5); assert.equal(ours().length, 1, 'there whether or not it was taken on');
  let z = ours()[0]; assert.ok(!z.horde); z.hp = 900; run(0.6);
  sim.teleport(p, sim.map.start.x, sim.map.start.z); run(1); assert.equal(ours().length, 0, 'streamed out'); assert.ok(![...sim.stream.chunks.values()].some(c => c.pop.some(q => q.type === 'butcher')));
  sim.teleport(p, lair.x + 30, lair.z); clear(); run(0.5); z = ours()[0]; assert.equal(z.hp, 900, 'the wounds are still there');
  // Dragged off its ground: it gives up, and walks back.
  const far = sim.openNear(lair.x + QUEST.butcher.territory + 2, lair.z); z.body.setTranslation({ x: far.x, y: 0.9, z: far.z }, true); z.x = far.x; z.z = far.z; z.aware = true;
  sim.teleport(p, far.x + 3, far.z); const d0 = Math.hypot(far.x - lair.x, far.z - lair.z); run(6); assert.ok(z.home && !z.aware, 'given up'); const d1 = Math.hypot(z.x - lair.x, z.z - lair.z); assert.ok(d1 < d0 - 3, `walking home: ${d0.toFixed(1)} to ${d1.toFixed(1)}`);
  sim.startNight(); assert.ok(!z.horde && !sim.toSpawn.includes('butcher')); sim.startDay();
  // A different Butcher is not this one.
  const other = spawnZombie(sim, 'butcher', p.x + 4, p.z, false); Q.killed(other); sim.removeZombie(other); assert.ok(!Q.side.butcher.done);
  const before = vests(sim), boxes = sim.containers.length; Q.killed(z); sim.removeZombie(z); assert.ok(Q.side.butcher.done); assert.equal(sim.containers.length, boxes + 1); assert.equal(vests(sim), before + 1);
  assert.ok(recipesFor(sim).some(r => r.id === 'vest1')); run(1); assert.equal(ours().length, 0, 'and it stays dead'); assert.ok(!Q.shown(kills[0]) && Q.shown(lair));
});

test('a radio tells of one a day, and rescue comes first', () => {
  const { sim, Q, p, run, log } = world(), r = sim.radios[0], tap = () => { run(0.1, { use: true, ax: r.x, az: r.z }); run(3, { ax: r.x, az: r.z }); };
  const heard = () => SIDES.filter(k => Q.side[k].heard).length;
  sim.story.notes.length = sim.story.extra.length = 0; for (const [u, v] of [[0, 0.8], [0.8, 0], [-0.8, 0], [0, -0.8]]) { sim.teleport(p, r.x + u, r.z + v); run(0.3); if (p.interact?.kind === 'radio') break; } assert.equal(p.interact?.kind, 'radio'); assert.ok(Q.onAir(r));
  tap(); assert.equal(heard(), 1); assert.ok(SIDES.every(k => !Q.side[k].on)); assert.ok(!Q.onAir(r)); tap(); assert.equal(heard(), 1); assert.ok(log.some(e => e.t === 'msg' && /static/.test(e.text)));
  sim.day++; const q = sim.addPlayer(2); q.alive = false; assert.equal(lost(sim).length, 1); assert.ok(!Q.onAir(r)); tap(); assert.ok(sim.call, 'rescue has the radio'); assert.equal(heard(), 1);
});

interface Bot { id: number; seat: Seat; rep: Replica; input: Partial<PlayerInput>; link: any }
function party(n: number, lag = 6, jitter = 4) {
  const room = new Room('code', 'key'), wire: { at: number; f: () => void }[] = [], bots: Bot[] = []; let now = 0, k = 1; const rnd = () => (k = Math.imul(k, 48271) % 2147483647 >>> 0) / 4294967296;
  const line = () => { let last = 0; return (f: () => void) => { last = Math.max(last, now + lag + rnd() * jitter); wire.push({ at: last, f }); }; };
  const run = (secs: number) => { for (let i = Math.round(secs * 60); i > 0; i--) { now++; const due = wire.filter(w => w.at <= now); for (const w of due) wire.splice(wire.indexOf(w), 1); for (const w of due) w.f(); room.tick(); for (const b of bots) if (b.rep?.live) b.rep.step({ ...emptyInput(), ax: b.rep.me.x + 5, az: b.rep.me.z, ...b.input }); } };
  const join = (name: string) => { const b = { input: {} } as Bot, up = line(), down = line(), send = (m: ToServer) => { const s = JSON.stringify(m); up(() => room.message(b.seat, JSON.parse(s))); };
    b.link = { close() {}, backlog: () => 0, send: d => down(() => { if (typeof d !== 'string') return b.rep.receive(d); const m: ToClient = JSON.parse(d); if (m.t === 'start') { b.rep = new Replica(m.seed, m.you, send); b.id = m.you; send({ t: 'ready' }); } else if (m.t === 'full') b.rep.full(m); }) };
    b.seat = room.join(b.link, { t: 'hello', v: PROTOCOL, code: 'code', host: bots.length ? undefined : 'key', token: name + '-token', name })!; bots.push(b); return b; };
  for (let i = 0; i < n; i++) join('P' + (i + 1)); room.message(bots[0].seat, { t: 'start', seed: 4 }); run(1.5); const sim = room.sim!; sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.god = true; for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z);
  return { room, sim, bots, run, join };
}

test('two players: a client takes one on, both see it, junk is refused, a late joiner gets it all', () => {
  const { sim, bots, run, join } = party(2), [a, b] = bots, Q = sim.quests;
  Q.dev(sim.players.get(a.id)!, 'hear'); run(0.5); for (const x of bots) assert.ok(x.rep.sim.quests.side.butcher.heard);
  const cmd = (id: any, on: any) => { b.input = { cmds: [{ c: 'quest', id, on }] }; run(1 / 60); b.input = {}; };
  cmd('nonsense', true); cmd('mast', 'yes'); run(0.5); assert.ok(SIDES.every(k => !Q.side[k].on));
  cmd('butcher', true); run(0.8); assert.ok(Q.side.butcher.on); for (const x of bots) assert.ok(x.rep.sim.quests.side.butcher.on);
  markRead(sim, 'qsci0'); markRead(sim, 'qsci1'); Q.dev(sim.players.get(a.id)!, 'mast', 'win'); run(0.8);
  const late = join('late'); run(2);
  for (const x of [a, late]) { const q = x.rep.sim.quests; assert.deepEqual(q.side, Q.side); assert.deepEqual(q.sites, Q.sites); assert.ok(x.rep.sim.story.read.includes('qsci1')); assert.equal(q.cards().find(c => c.id === 'scientist')!.steps.length, 3); }
});
