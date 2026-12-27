// The squad's map: markers, Xs on searched buildings, road signs and paper maps, alone and shared in co-op.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Sim } from '../src/sim/sim.ts';
import { ATLAS } from '../src/sim/atlas.ts';
import { emptyInput, type Cmd, type Player, type PlayerInput } from '../src/sim/player.ts';
import { fingerprint, packInput, PROTOCOL, unpackInput, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Rng } from '../src/sim/rng.ts';
import type { SimEvent } from '../src/sim/sim.ts';
import { Replica } from '../src/net/replica.ts';
import { Room, type Link, type Seat } from '../src/net/room.ts';

await RAPIER.init();

interface Bot { id: number; seat: Seat; rep: Replica; input: Partial<PlayerInput> | ((p: Player) => Partial<PlayerInput>); events: SimEvent[]; bytes: number; log: ToClient[]; link: Link; asleep?: boolean }
/** lag: one way, in ticks. jitter: up to this many more. */
class Net {
  room = new Room('code', 'key'); now = 0; bots: Bot[] = []; lag: number; jitter: number; rng = new Rng(9); ms = 0; worst = 0;
  private wire: { at: number; f: () => void }[] = [];
  constructor(lag = 0, jitter = 0) { this.lag = lag; this.jitter = jitter; }
  /** Delivers in order, like TCP: one late packet holds up those behind it. */
  private line() { let last = 0; return (f: () => void) => { last = Math.max(last, this.now + this.lag + this.rng.range(0, this.jitter)); this.wire.push({ at: last, f }); }; }
  join(name: string, host = false, token = name + '-token') {
    const bot = { input: {}, events: [], bytes: 0, log: [] } as unknown as Bot, up = this.line(), down = this.line();
    const send = (m: ToServer) => { const s = JSON.stringify(m); up(() => this.room.message(bot.seat, JSON.parse(s))); };
    bot.link = { close() {}, backlog: () => 0, send: d => {
      bot.bytes += d.length;
      down(() => {
        if (typeof d !== 'string') { bot.rep.receive(d); return; }
        const m: ToClient = JSON.parse(d); bot.log.push(m);
        if (m.t === 'start') { bot.rep = new Replica(m.seed, m.you, send); bot.id = m.you; send({ t: 'ready' }); } else if (m.t === 'full') bot.rep.full(m);
      });
    } };
    const seat = this.room.join(bot.link, { t: 'hello', v: PROTOCOL, code: 'code', host: host ? 'key' : undefined, token, name });
    if (seat) { bot.seat = seat; this.bots.push(bot); }
    return bot;
  }
  run(secs: number, each?: () => void) {
    for (let i = Math.round(secs * 60); i > 0; i--) {
      this.now++;
      const due = this.wire.filter(w => w.at <= this.now); this.wire = this.wire.filter(w => w.at > this.now); for (const w of due) w.f();
      const t = performance.now(); this.room.tick(); const d = performance.now() - t; this.ms += d; this.worst = Math.max(this.worst, d);
      for (const b of this.bots) if (b.rep?.live && !b.asleep) {
        const i = typeof b.input === 'function' ? b.input(b.rep.me) : b.input;
        b.rep.step({ ...emptyInput(), ax: b.rep.me.x, az: b.rep.me.z + 5, ...i }); if (typeof b.input !== 'function') b.input.cmds = undefined;
        b.events.push(...b.rep.sim.events); b.rep.sim.events.length = 0;
      }
      each?.();
    }
  }
  get sim() { return this.room.sim!; }
  real(b: Bot) { return this.sim.players.get(b.id)!; }
}
/** A started game with zombies cleared away and the clock stopped. */
function game(n: number, lag = 6, jitter = 4, seed = 4) {
  const net = new Net(lag, jitter); const bots = Array.from({ length: n }, (_, i) => net.join('P' + (i + 1), i === 0));
  net.room.message(bots[0].seat, { t: 'start', seed }); net.run(1.5);
  const { sim } = net; for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.clock = 0;
  return { net, bots, sim };
}
/** Put everyone on open ground, side by side. */
function field(net: Net, gap = 2) {
  const { sim } = net; let spot = { x: 0, z: 0 };
  search: for (let z = -220; z < 220; z += 6) for (let x = -220; x < 220; x += 6) { let ok = true; for (let a = -14; a <= 14 && ok; a++) for (let b = -14; b <= 14 && ok; b++) ok = sim.nav.isOpen(x + a, z + b); if (ok) { spot = { x, z }; break search; } }
  net.bots.forEach((b, i) => sim.teleport(net.real(b), spot.x + i * gap, spot.z)); net.run(1);
  return spot;
}
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

const say = (sim: Sim, p: Player, ...cmds: Cmd[]) => sim.step(new Map([[p.id, { ...emptyInput(), cmds }]]));
/** Search a box the way a player does. */
const search = (sim: Sim, id: number) => { sim.containers[id].searched = true; sim.touched.add(id); sim.atlas.searched(id); };
const middle = (sim: Sim, b: number) => { const q = sim.map.buildings[b]; return { x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2 }; };

test('an X comes by itself once every box in a building was searched, and can be taken off and put back', () => {
  const sim = new Sim(4), p = sim.addPlayer(1), A = sim.atlas, b = sim.map.buildings.findIndex((_, i) => A.boxesIn(i).length > 3), l = A.boxesIn(b), m = middle(sim, b);
  assert.equal(A.buildingAt(m.x, m.z), b); assert.ok(!A.hasX(b));
  l.slice(1).forEach(i => search(sim, i)); assert.ok(!A.hasX(b), 'one box is still shut'); search(sim, l[0]); assert.ok(A.hasX(b));
  say(sim, p, { c: 'cross', b, on: false }); assert.ok(!A.hasX(b)); say(sim, p, { c: 'cross', b, on: true }); assert.ok(A.hasX(b)); assert.equal(A.wire().cross.length, 0, 'back to going by its boxes');
  const o = b + 1; say(sim, p, { c: 'cross', b: o, on: true }); assert.ok(A.hasX(o), 'painted by hand'); say(sim, p, { c: 'cross', b: 99999, on: true }); assert.equal(A.wire().cross.length, 1);
  assert.ok(sim.map.buildings.every((_, i) => A.boxesIn(i).length), 'every building has something to search');
});

test('markers can be put up, changed and taken down, up to a limit', () => {
  const sim = new Sim(4), p = sim.addPlayer(1), A = sim.atlas;
  say(sim, p, { c: 'mark', id: 0, kind: 'home', name: '  <b>Base</b> with a very long name ', x: 10, z: 20 }); assert.equal(A.marks.length, 1); const m = A.marks[0]; assert.ok(m.name.length <= ATLAS.name && !/[<>]/.test(m.name));
  say(sim, p, { c: 'mark', id: m.id, kind: 'stash', name: 'Склад', x: 11, z: 20 }); assert.deepEqual(A.marks.map(q => [q.id, q.kind, q.name, q.x]), [[m.id, 'stash', 'Склад', 11]]);
  say(sim, p, { c: 'unmark', id: m.id }, { c: 'mark', id: m.id, kind: 'home', name: '', x: 0, z: 0 }); assert.equal(A.marks.length, 0, 'changing one that is gone does nothing');
  for (let i = 0; i < ATLAS.marks + 5; i++) say(sim, p, { c: 'mark', id: 0, kind: 'pin', name: '', x: i, z: 0 }); assert.equal(A.marks.length, ATLAS.marks); assert.equal(new Set(A.marks.map(q => q.id)).size, ATLAS.marks);
});

test('road signs and paper maps tell of places nobody has been to', () => {
  const sim = new Sim(4), p = sim.addPlayer(1), A = sim.atlas, P = sim.map.pois; assert.ok(A.signs.length >= 3);
  for (const s of A.signs) { assert.ok(!sim.indoors(s.x, s.z) && s.places.length > 0 && s.places.every(i => !P[i].special)); }
  const s = A.signs.find(s => s.places.some(i => !P[i].known))!, at = sim.openNear(s.x, s.z + 1.5); assert.ok(!s.places.some(i => A.hinted(P[i]))); sim.teleport(p, at.x, at.z);
  for (const i of s.places) assert.ok(P[i].known || A.hinted(P[i])); assert.ok(sim.events.some(e => e.t === 'msg' && e.text.startsWith('Road sign'))); const v = A.ver; sim.explore(p); assert.equal(A.ver, v, 'read once');
  const n = P.filter(q => A.hinted(q)).length; assert.ok(A.paper(0, 0)); assert.ok(P.filter(q => A.hinted(q)).length > n + 5); assert.ok(!A.paper(0, 0), 'none left to find of land we know of');
  assert.ok(P.every(q => q.kind !== 'camp' || !A.hinted(q)), 'camps are on no map'); const far = P.find(q => A.hinted(q))!; far.known = true; assert.ok(!A.hinted(far));
});

test('paper maps lie in a few boxes, the same ones on every computer', () => {
  const find = (role: 'solo' | 'server') => { const sim = new Sim(7, undefined, role); return sim.containers.map(c => c.id).filter(id => { const had = sim.atlas.maps.size; sim.atlas.maps.clear(); const got = sim.atlas.searched(id); if (!got && had) sim.atlas.maps.add(0); return got; }); };
  const a = find('solo'); assert.deepEqual(a, find('server')); assert.ok(a.length >= 2 && a.length < 12, `${a.length} maps`);
});

test('bad map commands from a client are dropped', () => {
  const ok = (c: unknown) => unpackInput(packInput({ ...emptyInput(), cmds: [c as Cmd] }, 1, 0), false)?.cmds?.length === 1;
  assert.ok(ok({ c: 'mark', id: 0, kind: 'home', name: 'x', x: 1, z: 2 })); assert.ok(ok({ c: 'cross', b: 3, on: true })); assert.ok(ok({ c: 'unmark', id: 3 }));
  for (const c of [{ c: 'mark', id: 0, kind: 'toString', name: 'x', x: 1, z: 2 }, { c: 'mark', id: 0, kind: 'home', name: 5, x: 1, z: 2 }, { c: 'mark', id: 0, kind: 'home', name: 'x'.repeat(99), x: 1, z: 2 }, { c: 'mark', id: 0, kind: 'home', name: 'x', x: 1e9, z: 2 }, { c: 'mark', id: 0, kind: 'home', name: 'x', x: null, z: 2 }, { c: 'cross', b: '3', on: true }, { c: 'cross', b: 3, on: 1 }, { c: 'unmark' }]) assert.ok(!ok(c), JSON.stringify(c));
});

test('friends share markers, Xs and hints, late joiners too', () => {
  const { net } = game(2), [a, b] = net.bots, A = net.sim.atlas, l = A.boxesIn(0);
  a.input = { cmds: [{ c: 'mark', id: 0, kind: 'home', name: 'Base', x: 5, z: 6 }, { c: 'cross', b: 2, on: true }] }; for (const i of l) search(net.sim, i); A.paper(0, 0); net.run(1);
  const same = (s: Sim) => { assert.deepEqual(s.atlas.wire(), A.wire()); assert.ok(s.atlas.hasX(0) && s.atlas.hasX(2)); assert.ok(s.atlas.marks.some(m => m.name === 'Base')); assert.ok(s.map.pois.some(q => s.atlas.hinted(q))); }; same(a.rep.sim); same(b.rep.sim);
  b.input = { cmds: [{ c: 'cross', b: 0, on: false }] }; net.run(1); assert.ok(!a.rep.sim.atlas.hasX(0) && !A.hasX(0)); b.input = { cmds: [{ c: 'cross', b: 0, on: true }] }; net.run(1);
  const c = net.join('P3'); net.run(2); same(c.rep.sim); assert.equal(fingerprint(c.rep.sim), fingerprint(net.sim)); assert.deepEqual(c.rep.sim.atlas.signs, A.signs);
});
