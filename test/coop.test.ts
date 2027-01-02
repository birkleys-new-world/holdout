// Co-op end to end without sockets: a real server room and real clients, joined by lines with delay and jitter.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput, type Player, type PlayerInput } from '../src/sim/player.ts';
import { makeGun, makeItem } from '../src/sim/items.ts';
import { CALL } from '../src/sim/rescue.ts';
import { Rng } from '../src/sim/rng.ts';
import { spawnZombie } from '../src/sim/zombies.ts';
import type { SimEvent } from '../src/sim/sim.ts';
import { flat, level } from '../src/sim/levels.ts';
import { fingerprint, PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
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

test('joining: wrong code, full game, coming back, host rights', () => {
  const net = new Net(), a = net.join('Ann', true);
  const reply = (m: any) => { let s = ''; const seat = net.room.join({ send: d => { s = String(d); }, close() {}, backlog: () => 0 }, m); return seat ? 'in' : JSON.parse(s).why as string; };
  assert.match(reply({ t: 'hello', v: PROTOCOL, code: 'nope', token: 'x'.repeat(9), name: 'Eve' }), /has ended/);
  assert.match(reply({ t: 'hello', v: 999, code: 'code', token: 'x'.repeat(9), name: 'Eve' }), /out of date/);
  assert.match(reply(undefined), /game client/);
  const b = net.join('Bo'); net.join('Cy'); net.join('Di'); assert.match(reply({ t: 'hello', v: PROTOCOL, code: 'code', token: 'another-token', name: 'Eve' }), /full/);
  assert.ok(a.seat.host && !b.seat.host);
  net.room.message(b.seat, { t: 'start', seed: 3 }); assert.equal(net.room.sim, null, 'only the host starts');
  net.room.message(a.seat, { t: 'start', seed: 3 }); net.run(0.5);
  const id = b.id; net.room.leave(b.seat, b.link); assert.ok(net.sim.players.get(id)!.away); net.bots.splice(net.bots.indexOf(b), 1);
  const again = net.join('Bo'); net.run(0.5); assert.equal(again.id, id); assert.ok(!net.sim.players.get(id)!.away);
  // A new world makes every page reload; whoever is back first must not take someone else's seat.
  const ids = new Map(net.bots.map(q => [q.seat.name, q.id])); net.room.message(a.seat, { t: 'start', seed: 4 }); const old = net.bots.splice(0); for (const q of old) net.room.leave(q.seat, q.link);
  for (const q of old.reverse()) net.join(q.seat.name); net.run(0.5); for (const q of net.bots) assert.equal(q.id, ids.get(q.seat.name));
});

test('your own movement is predicted and matches the server, even on a bad line', () => {
  const { net, bots: [a, b] } = game(2, 8, 6); field(net);
  const x0 = a.rep.me.x; a.input = { mx: 1 }; net.run(1 / 30); // before the server can have answered
  assert.ok(a.rep.me.x > x0, 'moves at once');
  let most = 0; const dirs: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0.6, -0.8]]; a.rep.corrections = 0;
  for (let i = 0; i < 8; i++) { a.input = { mx: dirs[i % 4][0], mz: dirs[i % 4][1], sprint: i % 2 === 0, ads: i % 3 === 0 }; net.run(0.6, () => { most = Math.max(most, Math.hypot(a.rep.err.x, a.rep.err.z)); }); }
  assert.equal(a.rep.corrections, 0, `no corrections in the open, largest error ${most}`);
  a.input = {}; net.run(1); assert.ok(dist(a.rep.me, net.real(a)) < 1e-6); assert.ok(dist(b.rep.sim.players.get(a.id)!, net.real(a)) < 0.02, 'the friend sees the same place');
  assert.ok(net.bots.every(x => !x.rep.mismatch));
});

test('the fire pole over a bad line: down in step with the server', () => {
  const { net, bots: [a] } = game(2, 5, 4), sim = net.room.sim!, p = sim.players.get(a.id)!, q = sim.floors.poles[0]; sim.dev.ghost = true; sim.teleport(p, q.x + 1.2, q.z); net.run(1); const me = () => a.rep.sim.players.get(a.id)!; assert.equal(level(me().x), 1);
  a.input = { ax: flat(q.x), az: q.z, use: true }; net.run(0.1); a.input = { ax: flat(q.x), az: q.z }; let jump = 0, high = me().high; net.run(1.6, () => { const h = me().high; if (h > high + 0.05 && high > 0 && level(me().x) === 0) jump++; high = h; });
  assert.equal(level(p.x), 0); assert.equal(level(me().x), 0); assert.equal(me().rope, 0); assert.equal(me().high, 0); assert.ok(jump <= 1, `jerked back up ${jump} times`); assert.ok(Math.hypot(me().x - p.x, me().z - p.z) < 0.05);
});

test('teammates move smoothly on screen', () => {
  const { net, bots: [a, b] } = game(2, 5, 5); field(net); a.input = { mx: 1 }; net.run(1);
  const seen = b.rep.sim.players.get(a.id)!; let last = seen.x, lo = 9, hi = 0;
  net.run(2, () => { const d = seen.x - last; last = seen.x; lo = Math.min(lo, d); hi = Math.max(hi, d); });
  assert.ok(lo > 0.02 && hi < 0.09, `steps between ${lo.toFixed(3)} and ${hi.toFixed(3)} m`); // 3.1 m/s is 0.052 m a tick
});

test('shots land where the shooter sees the zombie, and everyone sees it die', () => {
  const { net, bots: [a, b], sim } = game(2, 7, 2), s = field(net);
  let shots = 0;
  for (let k = 0; k < 4; k++) {
    const z = spawnZombie(sim, 'walker', s.x - 4, s.z + 9, false); z.aware = true; z.hp = z.limb.head = 20; // walks across the line of fire
    a.input = { ax: s.x, az: s.z + 9 }; net.run(0.6);
    a.input = p => { const t = a.rep.sim.zombies[0]; if (!t) return {}; const aim = { ax: t.x, ay: 1.2, az: t.z, ads: true }; const dx = Math.atan2(t.x - p.x, t.z - p.z); const on = Math.abs(p.gunYaw - dx) < 0.03 && p.ads > 0.9 && !p.last.fire && p.cool <= 0; if (on) shots++; return { ...aim, fire: on }; };
    net.run(3);
  }
  assert.equal(sim.zombies.length, 0); assert.ok(shots <= 13, `${shots} shots for 4 zombies`); // 12-13 across seeds 1-8 on the old code too
  assert.equal(sim.players.get(a.id)!.kills, 4);
  for (const c of [a, b]) { assert.equal(c.events.filter(e => e.t === 'kill').length, 4); assert.equal(c.rep.sim.zombies.length, 0); assert.ok(c.rep.sim.corpses.length >= 4, 'bodies fall on each screen'); }
  assert.equal(b.events.filter(e => e.t === 'shot').length, shots, 'the friend sees every shot'); assert.equal(a.events.filter(e => e.t === 'shot').length, shots, 'the shooter sees each once');
});

test('world changes reach everyone, and someone who joins late gets them all', () => {
  const { net, bots: [a, b], sim } = game(2), p = net.real(a);
  const door = sim.st.doors.reduce((m, d) => Math.hypot(d.hx - p.x, d.hz - p.z) < Math.hypot(m.hx - p.x, m.hz - p.z) ? d : m), win = sim.st.windows.reduce((m, d) => dist(d, p) < dist(m, p) ? d : m);
  assert.ok(sim.st.unlock(sim.st.doors.find(d => d.lock === 1 && !d.braces)!)); sim.st.toggleDoor(door, p.x, p.z); const rolls = sim.st.doors.filter(d => d.roll); assert.ok(rolls.some(d => d.target) && rolls.some(d => !d.target)); for (const d of rolls) sim.st.toggleDoor(d, d.hx, d.hz); sim.st.addBoard(win); sim.st.addBoard(win); sim.st.damageBoard(win, win.boards[0], 500, 0, 0); sim.explode(door.hx + 3, 0.5, door.hz, 7, 400); net.run(2);
  const broken = () => sim.st.blocks.filter(q => !q.alive).length; assert.ok(broken() > 5);
  sim.dropItem(makeItem('medkit'), p.x, p.z);
  const box = sim.containers.reduce((m, c) => dist(c, p) < dist(m, p) ? c : m); box.items = [makeItem('frag', 2)]; box.searched = true; sim.touched.add(box.id); net.run(1);
  const c = net.join('Late'); net.run(1.5);
  for (const q of [a, b, c]) {
    const s = q.rep.sim; assert.equal(s.st.blocks.filter(k => !k.alive).length, broken()); for (const k of s.st.blocks) assert.equal(k.alive, sim.st.blocks[k.id].alive);
    for (const d of sim.st.doors) { assert.equal(s.st.doors[d.id].alive, d.alive); assert.equal(s.st.doors[d.id].lock, d.lock); assert.equal(s.st.doors[d.id].braces, d.braces); assert.equal(s.st.doors[d.id].target, d.target); }
    assert.equal(s.st.boardCount(s.st.windows[win.id]), sim.st.boardCount(win)); assert.equal(s.st.windows[win.id].glass, win.glass); assert.deepEqual(s.st.windows[win.id].boards.map(k => k.alive && k.wear), win.boards.map(k => k.alive && k.wear));
    assert.deepEqual(s.containers[box.id].items.map(i => [i.uid, i.id, i.n]), box.items.map(i => [i.uid, i.id, i.n])); assert.deepEqual(s.ground.map(g => g.id), sim.ground.map(g => g.id));
    assert.ok(!q.rep.mismatch); for (const [i, v] of sim.st.structures.entries()) assert.equal(!!s.st.structures[i].roof?.gone, !!v.roof?.gone);
  }
  assert.ok(dist(net.real(c), net.real(a)) < 6, 'arrives beside a friend');
});

test('looting over the network: search, take, use, drop; and nothing is duplicated when two grab at once', () => {
  const { net, bots: [a, b], sim } = game(2); const s = field(net, 1);
  const box = sim.addContainer('bag', s.x + 0.5, s.z + 0.7, 0, [makeItem('medkit')]); net.run(0.5);
  a.input = b.input = { use: true }; net.run(1.2); a.input = {}; b.input = {}; net.run(0.5);
  assert.equal(a.rep.me.open, box.id); assert.equal(b.rep.me.open, box.id); const uid = a.rep.sim.containers[box.id].items[0].uid;
  a.input = { cmds: [{ c: 'take', uid }] }; b.input = { cmds: [{ c: 'take', uid }] }; net.run(1);
  const has = [a, b].map(q => q.rep.me.inv.filter(i => i.id === 'medkit').length); assert.equal(has[0] + has[1], 1); assert.equal(a.rep.sim.containers[box.id].items.length, 0);
  assert.deepEqual([a, b].map(q => net.real(q).inv.filter(i => i.id === 'medkit').length), has);
  b.input = { cmds: [{ c: 'dev', op: 'god' }] }; net.run(0.5); assert.ok(!sim.dev.god, 'dev tools are for the host'); a.input = { cmds: [{ c: 'dev', op: 'god' }] }; net.run(0.5); assert.ok(sim.dev.god && b.rep.sim.dev.god);
});

test('predicted shooting and reloading keeps ammo in step with the server', () => {
  const { net, bots: [a] } = game(2, 9, 5); field(net);
  let f = 0; a.input = () => ({ fire: f++ % 14 < 3 }); net.run(5); a.input = { reload: true }; net.run(0.2); a.input = {}; net.run(2.5);
  const m = a.rep.me, r = net.real(a); assert.deepEqual(m.inv.map(i => [i.id, i.rounds, i.n]), r.inv.map(i => [i.id, i.rounds, i.n])); assert.equal(m.guns[2]!.mag, r.guns[2]!.mag); assert.equal(m.guns[2]!.chamber, r.guns[2]!.chamber);
  assert.ok(r.inv.filter(i => i.id === 'pistolMag').length <= 8);
});

test('friendly fire hurts a little', () => {
  const { net, bots: [a, b] } = game(2); field(net, 0); const pa = net.real(a), pb = net.real(b); net.sim.teleport(pb, pa.x, pa.z + 6); net.run(0.5);
  pa.guns[2] = makeGun('pistol'); a.input = p => ({ ax: pb.x, ay: 1.2, az: pb.z, ads: true, fire: p.ads > 0.95 && !p.last.fire && p.cool < 0 }); net.run(0.8); a.input = {}; net.run(0.5);
  assert.ok(pb.hp < 92 && b.events.every(e => e.t !== 'hurt' || e.dmg < 11), `friend at ${pb.hp}`); assert.ok(Math.abs(b.rep.me.hp - pb.hp) < 2 && pb.alive && !pb.down); assert.ok(b.events.some(e => e.t === 'hurt'));
});

test('injuries reach everyone, limping is predicted, and a friend can treat you over the network', () => {
  const { net, bots: [a, b] } = game(2, 8, 6); field(net, 1.2); const pa = net.real(a), pb = net.real(b); pb.wLegL = 80; pa.inv.push(makeItem('splint')); net.run(0.6);
  assert.equal(b.rep.me.wLegL, 80); assert.equal(a.rep.sim.players.get(b.id)!.wLegL, 80); b.rep.corrections = 0; b.input = { mx: 1, sprint: true }; net.run(0.8); b.input = { mx: -1, sprint: true }; net.run(0.8); b.input = {}; net.run(0.6); assert.equal(b.rep.corrections, 0);
  net.sim.teleport(pb, pa.x, pa.z + 1.2); net.run(0.5); a.input = { use: true, ax: pb.x, az: pb.z }; net.run(0.8); assert.equal(a.rep.me.action?.kind, 'treat'); net.run(2); a.input = {}; net.run(0.4);
  assert.equal(pb.wLegL, 0); assert.equal(b.rep.me.wLegL, 0); assert.ok(!a.rep.me.inv.some(i => i.id === 'splint'));
});

test('helping a friend walk over a bad line: starts at once, stays side by side for both, and outlasts silence', () => {
  const { net, bots: [a, b] } = game(2, 9, 14); field(net, 1.2); const pa = net.real(a), pb = net.real(b); pb.wLegL = 85; net.run(0.8);
  const mate = () => a.rep.sim.players.get(b.id)!, shown = () => b.rep.me.z + b.rep.err.z;
  a.input = { use: true, ax: pb.x, az: pb.z }; net.run(0.05); assert.equal(a.rep.me.carry, b.id, 'at once'); net.run(0.8); a.input = { mz: 1 }; net.run(1.2);
  assert.equal(pa.carry, b.id); assert.equal(b.rep.me.carry, -a.id); assert.equal(b.rep.sim.players.get(a.id)!.carry, b.id);
  let gap = 0, theirs = 0, back = 0, last = shown(); const z0 = pb.z;
  net.run(4, () => { gap = Math.max(gap, dist(mate(), a.rep.me)); theirs = Math.max(theirs, dist(b.rep.me, b.rep.sim.players.get(a.id)!)); const z = shown(); back = Math.max(back, last - z); last = z; });
  assert.ok(pb.z - z0 > 9, `${pb.z - z0}`); assert.ok(gap < 0.8, `helper sees ${gap}`); assert.ok(theirs < 1, `hurt one sees ${theirs}`); assert.ok(back < 0.005, `slid back ${back}`);
  b.asleep = true; net.run(3); assert.equal(pa.carry, b.id); assert.ok(dist(pa, pb) < 0.8, 'follows without a word from their browser'); b.asleep = false; net.run(1.5); assert.ok(dist(b.rep.me, pb) < 1.8); /* shown a moment late while still walking: 1.48-1.69 over jitter seeds 1-5 and 9, before and after snapshot pacing */
  a.input = { mz: 1, vault: true }; net.run(0.1); a.input = {}; assert.equal(a.rep.me.carry, 0); net.run(1.5); assert.ok(!pa.carry && !pb.carry && !b.rep.me.carry); assert.ok(dist(mate(), pb) < 0.1 && dist(b.rep.me, pb) < 0.05);
  // The hurt one can start it too.
  b.input = { use: true, ax: pa.x, az: pa.z }; net.run(0.1); b.input = {}; net.run(1); assert.equal(pa.carry, b.id); assert.equal(pb.carry, -a.id);
});
test('jams, clearing them and repacking stay in step over the network', () => {
  const { net, bots: [a, b] } = game(2, 8, 8); field(net, 4); const pa = net.real(a); pa.guns = [makeGun('smg'), null, null]; pa.cur = 0; pa.guns[0]!.dirt = 100; pa.inv = [makeItem('smgMag', 1, 9), makeItem('smgMag', 1, 8)]; net.run(0.6); let n = 0;
  while (!pa.guns[0]!.jam && n++ < 60) { pa.guns[0]!.mag = 30; a.input = { fire: true }; net.run(0.3); } a.input = {}; net.run(0.6);
  const mine = () => a.rep.me.guns[0]!; assert.ok(pa.guns[0]!.jam); assert.equal(mine().jam, pa.guns[0]!.jam); assert.equal(mine().dirt, 100); if (mine().jam < 0) { a.input = { fire: true }; net.run(0.1); a.input = {}; net.run(0.5); }
  a.input = { reload: true }; net.run(0.1); a.input = {}; net.run(3); assert.equal(pa.guns[0]!.jam, 0); assert.equal(mine().jam, 0); assert.equal(mine().mag, pa.guns[0]!.mag);
  a.input = { cmds: [{ c: 'repack' }] }; net.run(4); assert.deepEqual(pa.inv.map(i => i.rounds), [17]); assert.deepEqual(a.rep.me.inv.map(i => i.rounds), [17]); assert.equal(a.rep.me.action, null);
  const back = a.rep.corrections; assert.ok(back < 5, `${back}`); void b;
});
test('down, crawl, revive; then lost, radio rescue and back by parachute', () => {
  const { net, bots: [a, b, c], sim } = game(3); field(net, 1.2); const pa = net.real(a), pb = net.real(b);
  sim.hurtPlayer(pb, 500, 0, 0, 0); net.run(0.5); assert.ok(pb.alive && pb.down > 40 && b.rep.me.down > 40); assert.ok(a.rep.sim.players.get(b.id)!.down > 0);
  const x = pb.x; b.input = { mz: 1, fire: true }; net.run(1); assert.ok(b.rep.me.x === x && !b.events.some(e => e.t === 'shot' && e.p === b.id), 'no shooting from the floor'); b.input = {};
  a.input = { use: true, ax: pb.x, az: pb.z }; net.run(4.8); a.input = {}; net.run(0.3); assert.ok(!pb.down && pb.hp === 35, `back up at ${pb.hp}`);
  // Nobody comes this time.
  pb.inv.push(makeItem('medkit')); sim.hurtPlayer(pb, 500, 0, 0, 0); pb.down = 0.2; net.run(1); assert.ok(!pb.alive && !sim.over);
  const bag = sim.containers.at(-1)!; assert.equal(bag.kind, 'bag'); assert.ok(bag.items.some(i => i.id === 'medkit') && bag.items.some(i => i.gun)); assert.equal(c.rep.sim.containers.length, sim.containers.length);
  assert.ok(b.rep.eye !== b.rep.me, 'watches a friend');
  const r = sim.radios[0]; assert.ok(r, 'the world has a radio'); sim.teleport(pa, r.x + 0.9, r.z); sim.teleport(net.real(c), r.x - 1, r.z); sim.dev.god = true; net.run(1);
  // The map builds outwards as players get near its edge, and each new tile brings its own dead: build what is wanted now, then empty the world.
  while (sim.grow()) { /* */ } net.run(1); for (const ch of sim.stream.chunks.values()) ch.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z);
  let living = 0; for (let i = 0; i < 60 && living < 12; i++) { const u = r.x + Math.sin(i * 0.7) * 56, v = r.z + Math.cos(i * 0.7) * 56; if (sim.nav.isOpen(u, v) && !sim.indoors(u, v)) { sim.stream.addPop(u, v, 'walker'); living++; } } assert.ok(living > 5); // who lives round here: game() emptied the world
  a.input = { use: true, ax: r.x, az: r.z }; net.run(0.2); a.input = { ax: r.x, az: r.z }; net.run(3); assert.ok(sim.call, 'calling'); assert.ok(a.rep.sim.call);
  net.run(CALL.time * 0.5); assert.ok(sim.zombies.length > 2, 'the noise draws them'); assert.equal(sim.stream.total(), living, 'and only them'); net.run(CALL.time * 0.5 + 1);
  assert.ok(pb.alive && pb.air > 0); assert.ok(b.rep.me.alive); net.run(CALL.fall + 1); assert.equal(pb.air, 0); assert.ok(dist(pb, r) < 8 && pb.guns[2]);
  const x2 = b.rep.me.x; b.input = { mx: pb.x > r.x ? 1 : -1 }; net.run(0.5); assert.notEqual(b.rep.me.x, x2);
});

test('switching to another window for a while and coming back', () => {
  const { net, bots: [a, b], sim } = game(2), s = field(net); sim.dev.god = true;
  b.asleep = true; a.input = { mz: 1 }; const wall = sim.st.blocks.find(q => q.alive)!;
  for (let i = 0; i < 10; i++) { const z = spawnZombie(sim, 'walker', s.x + 5, s.z + 4, false); net.run(1); assert.ok(z); }
  sim.st.breakBlock(wall, 1, 0); net.run(2); a.input = {}; b.asleep = false; b.events.length = 0; net.run(2);
  assert.ok(!b.rep.sim.st.blocks[wall.id].alive); assert.equal(b.rep.sim.zombies.length, a.rep.sim.zombies.length); assert.ok(dist(b.rep.sim.players.get(a.id)!, net.real(a)) < 0.05);
  for (const z of [...sim.zombies]) sim.removeZombie(z); net.run(0.5); // they crowd round and block the way
  const x = b.rep.me.x; b.input = { mx: 1 }; net.run(0.5); assert.ok(Math.abs(b.rep.me.x - x) > 0.3, 'moves again'); b.input = {}; net.run(1); assert.ok(dist(b.rep.me, net.real(b)) < 1e-6);
});

test('the run ends when the last one standing falls', () => {
  const { net, bots: [a, b], sim } = game(2); field(net);
  sim.hurtPlayer(net.real(a), 500, 0, 0, 0); assert.ok(!sim.over); sim.hurtPlayer(net.real(b), 500, 0, 0, 0); assert.ok(sim.over && !net.real(a).alive); net.run(1);
  assert.ok(a.rep.sim.over && b.events.some(e => e.t === 'over'));
  net.room.message(a.seat, { t: 'start', seed: 5 }); net.run(1.5); assert.ok(a.rep.sim.map.seed === 5 && b.rep.me.alive);
});

test('four players in a crowd at night: server time and bandwidth', () => {
  const { net, bots, sim } = game(4, 5, 5); field(net, 1.5); sim.dev.god = true; sim.day = 6; sim.startNight(); sim.phaseT = 200; sim.dev.clock = 1; const at = net.real(bots[0]); for (let i = 0; i < 90; i++) { const s = sim.findSpot(at.x, at.z, 26, 42); if (s) spawnZombie(sim, i % 5 ? 'walker' : 'runner', s.x, s.z, true); }
  bots.forEach((b, i) => { const p = net.real(b); p.guns[0] = makeGun('carbine'); p.cur = 0; let f = i * 20; sim.dev.ammo = true; b.input = p => { const z = b.rep.sim.zombies[i]; return { ax: z?.x ?? p.x, az: z?.z ?? p.z + 5, fire: f++ % 40 < 12, reload: f % 300 === 0, mx: Math.sin(f / 50) }; }; });
  net.run(20); net.ms = net.worst = 0; for (const b of bots) b.bytes = 0; const t = performance.now(); net.run(10); const all = performance.now() - t;
  const kb = bots.map(b => b.bytes / 10240), n = sim.zombies.length;
  console.log(`   ${n} zombies near 4 players: server ${(net.ms / 600).toFixed(2)} ms a tick (worst ${net.worst.toFixed(1)}), client ${((all - net.ms) / 2400).toFixed(2)} ms, ${Math.max(...kb).toFixed(0)} kB/s to each`);
  assert.ok(net.ms / 600 < 10); assert.ok(Math.max(...kb) < 150);
  for (const b of bots) assert.ok(Math.abs(b.rep.sim.zombies.length - n) < 12, `${b.rep.sim.zombies.length} of ${n}`);
});

test('endless map: the server builds new tiles in step with every client, and a late joiner gets them in order', () => {
  const { net, bots: [a, b], sim } = game(2), p = net.real(a);
  const early = sim.addContainer('bag', p.x + 1, p.z, 0, [makeItem('bandage')]); early.searched = true; // made in play just before a tile
  const q = sim.openNear(236, p.z); sim.teleport(p, q.x, q.z);
  net.run(4);
  assert.ok(sim.tiles.length >= 2 && sim.pages.has(1, 0), `tiles ${sim.tiles.length}`);
  const later = sim.addContainer('bag', p.x, p.z, 0, [makeItem('frag')]); later.searched = true; net.run(1);
  const far = sim.openNear(330, p.z); sim.teleport(p, far.x, far.z); net.run(1); const lit = [...sim.fog.get(32768 * 65536 + 32769)!].reduce((n, v) => n + v, 0); assert.ok(lit > 20, `fog lifted on tile 1,0: ${lit}`);
  const c = net.join('Late'); net.run(2);
  for (const k of [a, b, c]) {
    const s = k.rep.sim;
    assert.deepEqual(s.tiles.map(t => [t.i, t.j, t.c, t.c1]), sim.tiles.map(t => [t.i, t.j, t.c, t.c1]));
    assert.equal(fingerprint(s), fingerprint(sim)); assert.ok(!k.rep.mismatch);
    const mm = (v: number) => Math.round(v * 1000); // positions are sent rounded
    assert.deepEqual(s.containers.map(o => [o.id, o.kind, mm(o.x), mm(o.z), !!o.pad]), sim.containers.map(o => [o.id, o.kind, mm(o.x), mm(o.z), false]));
    const mine = s.fog.get(32768 * 65536 + 32769), theirs = sim.fog.get(32768 * 65536 + 32769)!; assert.ok(mine && theirs.every((v, n) => !v || mine[n]), 'fog on the new tile reached this client');
    assert.deepEqual(s.containers[early.id].items.map(i => i.id), ['bandage']); assert.equal(s.st.blocks.length, sim.st.blocks.length); assert.equal(s.map.pois.length, sim.map.pois.length);
  }
});

test('everyone has the same night and storm, hears the thunder, and dev speed does not upset prediction', () => {
  const { net, bots: [a, b], sim } = game(2); field(net); sim.dev.god = true;
  a.input = { cmds: [{ c: 'dev', op: 'weather', a: 'storm' }] }; net.run(1 / 60); a.input = { cmds: [{ c: 'dev', op: 'speed', a: 2 }] }; net.run(1 / 60); a.input = {}; net.run(1);
  const c = net.join('Cy'); net.run(1.5); // joins late
  for (const q of [a, b, c]) { assert.equal(q.rep.sim.dev.weather, 'storm'); assert.equal(q.rep.sim.dev.speed, 2); }
  const p = net.real(b), z = p.z; b.input = { mz: 1 }; net.run(1.5); b.input = {}; net.run(1.5); assert.ok(p.z - z > 6); assert.ok(Math.hypot(b.rep.me.x - p.x, b.rep.me.z - p.z) < 0.1);
  sim.dev.clock = 1; sim.startNight(); net.run(25); assert.ok(b.events.some(e => e.t === 'bolt')); assert.equal(b.rep.sim.phase, 'night'); assert.equal(sim.nightPower, 1); assert.equal(b.rep.sim.nightPower, 1); assert.ok(!net.real(c).light, 'no torch switched on for you');
});
