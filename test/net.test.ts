// A friend on a slow or flaky line: kept in the game, sent less, and logged properly when they do go. No sockets are opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { makeItem } from '../src/sim/items.ts';
import { Rng } from '../src/sim/rng.ts';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Replica } from '../src/net/replica.ts';
import { Room, type Link, type Seat } from '../src/net/room.ts';
import { Pace } from '../src/net/pace.ts';
import { waitForHost } from '../src/net/back.ts';
import { Heartbeat } from '../server/links.ts';
import { serveFile } from '../server/web.ts';

await RAPIER.init();

// --- heartbeat and departures ---
class Sock extends EventEmitter {
  readyState = 1; bufferedAmount = 0; pings: string[] = []; dead = false; sent: (string | Uint8Array)[] = [];
  send(d: string | Uint8Array) { this.sent.push(d); }
  ping(d: string) { this.pings.push(d); }
  close() { this.end(1005); }
  terminate() { this.dead = true; this.end(1006); }
  end(code: number) { if (this.readyState !== 1) return; this.readyState = 3; this.emit('close', code); }
  say(m: object) { this.emit('message', Buffer.from(JSON.stringify(m)), false); }
}
const hello = (name: string, code = 'code') => ({ t: 'hello', v: PROTOCOL, code, token: name + '-token', name });
function beats() {
  let now = 1000; const log: string[] = [], room = new Room('code', 'key'), beat = new Heartbeat(() => now, s => log.push(s));
  const join = (name: string) => { const s = new Sock(); beat.connect(s, room); s.say(hello(name)); return s; };
  const pass = (secs: number, each?: () => void) => { for (let i = 0; i < secs; i++) { now += 1000; beat.tick(); each?.(); } };
  return { log, room, beat, join, pass, later: (ms: number) => { now += ms; } };
}

test('a 30 s stall is survived; real silence drops at about 45 s and says so', () => {
  const { log, room, join, pass, later } = beats(), s = join('Ann');
  pass(5); assert.equal(s.pings.length, 1, 'pinged about every 5 s'); later(120); s.emit('pong', Buffer.from(s.pings[0]));
  pass(30); assert.ok(!s.dead, 'stalled for 30 s'); s.emit('pong', Buffer.from(s.pings[0]));
  pass(30); s.say({ t: 'name', name: 'Ann' }); pass(44); assert.ok(!s.dead, 'any message counts as life');
  pass(1); assert.ok(s.dead);
  assert.match(log.at(-1)!, /^Ann left after 110 s: silent for 45 s, last round trip \d+ ms$/);
  assert.equal(log.filter(l => l.includes('left')).length, 1);
  assert.equal(room.seats.size, 0);
});

test('departures give the reason, and never an address', () => {
  const { log, join, pass, beat, room } = beats();
  const a = join('Ann'); pass(3); a.end(1001); assert.equal(log.at(-1), 'Ann left after 3 s: closed by browser (code 1001), last round trip unknown');
  const b = join('Bo'); b.emit('error', Object.assign(new Error('read ECONNRESET 203.0.113.9:5123'), { code: 'ECONNRESET' })); assert.match(log.at(-1)!, /^Bo left.*socket error \(ECONNRESET\)/);
  const c = new Sock(); beat.connect(c, room); c.say(hello('Cy', 'wrong')); assert.match(log.at(-1)!, /^Cy left: refused: This link is for a game that has ended/);
  const d = new Sock(); beat.connect(d, room); pass(10); assert.match(log.at(-1)!, /refused: no hello/); assert.equal(d.readyState, 3);
  assert.ok(!log.join().includes('203.0.113'));
});

// --- the built files ---
function ask(handler: ReturnType<typeof serveFile>, url: string, headers: Record<string, string> = {}, method = 'GET') {
  return new Promise<{ status: number; head: Record<string, any>; body?: Buffer }>(done => {
    let status = 0, head: Record<string, any> = {};
    const res = { writeHead(s: number, h: Record<string, any> = {}) { status = s; head = h; return res; }, end(body?: Buffer | string) { done({ status, head, body: body === undefined ? undefined : Buffer.from(body) }); } };
    handler({ method, url, headers } as any, res as any);
  });
}

test('static files: ETag and 304, br and gzip, HEAD, traversal, and a changed file', async t => {
  const top = mkdtempSync(join(tmpdir(), 'holdout-web-')), dist = join(top, 'dist') + '/'; t.after(() => rmSync(top, { recursive: true, force: true }));
  mkdirSync(join(dist, 'assets'), { recursive: true }); const js = 'const word = 1;\n'.repeat(4000);
  writeFileSync(join(dist, 'index.html'), '<p>hi</p>'.repeat(300)); writeFileSync(join(dist, 'assets/app.js'), js); writeFileSync(join(dist, 'clip.mp4'), Buffer.alloc(5000)); writeFileSync(join(dist, '.env'), 'x'); writeFileSync(join(top, 'secret.txt'), 'x');
  const web = serveFile(dist), br = { 'accept-encoding': 'gzip, deflate, br' };
  const settled = async (h: Record<string, string>, enc: string) => { for (let i = 0; i < 200; i++) { const r = await ask(web, '/assets/app.js', h); if (r.head['content-encoding'] === enc) return r; await new Promise(r => setTimeout(r, 10)); } assert.fail('never compressed'); };
  const first = await ask(web, '/assets/app.js', br); assert.equal(first.status, 200); assert.equal(first.body!.toString(), js, 'plain until ready');
  const b = await settled(br, 'br'); assert.equal(brotliDecompressSync(b.body!).toString(), js); assert.ok(b.body!.length < js.length / 20);
  const g = await settled({ 'accept-encoding': 'gzip, deflate' }, 'gzip'); assert.equal(gunzipSync(g.body!).toString(), js, 'plain http browsers offer gzip only');
  assert.equal((await ask(web, '/assets/app.js', { 'accept-encoding': 'br;q=0, gzip' })).head['content-encoding'], 'gzip');
  assert.equal((await ask(web, '/assets/app.js')).head['content-encoding'], undefined);
  assert.equal(b.head.vary, 'Accept-Encoding'); assert.match(b.head['cache-control'], /immutable/); assert.equal(b.head['x-content-type-options'], 'nosniff'); assert.equal(b.head['referrer-policy'], 'no-referrer'); assert.equal(b.head['content-length'], b.body!.length);

  const page = await ask(web, '/'); assert.equal(page.head['cache-control'], 'no-cache');
  const again = await ask(web, '/', { 'if-none-match': page.head.etag }); assert.equal(again.status, 304); assert.equal(again.body, undefined);
  writeFileSync(join(dist, 'index.html'), '<p>new</p>'.repeat(300)); utimesSync(join(dist, 'index.html'), new Date(), new Date(Date.now() + 5000));
  const changed = await ask(web, '/', { 'if-none-match': page.head.etag }); assert.equal(changed.status, 200); assert.match(changed.body!.toString(), /new/);

  const clip = await ask(web, '/clip.mp4', br); assert.equal(clip.head['content-encoding'], undefined); assert.equal(clip.body!.length, 5000);
  const head = await ask(web, '/assets/app.js', br, 'HEAD'); assert.equal(head.status, 200); assert.equal(head.body, undefined); assert.equal(head.head['content-length'], b.body!.length);
  for (const url of ['/%2e%2e/secret.txt', '/..%2fsecret.txt', '/.env', '/assets', '/nothing.js', '/%zz']) assert.equal((await ask(web, url)).status, 404, url);
  assert.equal((await ask(web, '/', {}, 'POST')).status, 405);
});

// --- the line ---
interface Bot { id: number; seat: Seat; rep: Replica; link: Link; input: Partial<PlayerInput>; asleep?: boolean; /** bytes a tick the line down carries */ rate: number; /** how old each snapshot was on arrival, in ticks */ ages: number[] }
/** Like coop.test.ts, plus a line down that only carries so much: what does not fit waits behind, in order. The socket itself never looks full. */
class Net {
  room = new Room('code', 'key'); now = 0; bots: Bot[] = []; lag: number; jitter = 0; private rng = new Rng(9); private due: { at: number; f: () => void }[] = []; private pipes: (() => void)[] = [];
  constructor(lag: number) { this.lag = lag; }
  /** One direction of one connection: in order, like TCP, so one late packet holds up those behind it. */
  private line() { let last = 0; return (f: () => void) => { last = Math.max(last, this.now + this.lag + this.rng.range(0, this.jitter)); this.due.push({ at: last, f }); }; }
  /** acks false: the server never hears what arrived, which is how it behaved before. */
  join(name: string, acks = true) {
    const up = this.line(), down = this.line(), bot = { input: {}, rate: Infinity, ages: [] as number[] } as unknown as Bot, queue: { left: number; f: () => void }[] = [];
    this.pipes.push(() => { let room = bot.rate; while (queue.length && room > 0) { const m = queue[0], n = Math.min(room, m.left); m.left -= n; room -= n; if (m.left > 0) break; queue.shift(); down(m.f); } });
    const send = (m: ToServer) => { if (!acks && m.t === 'ack') return; const s = JSON.stringify(!acks && m.t === 'in' ? { ...m, k: undefined } : m); up(() => this.room.message(bot.seat, JSON.parse(s))); };
    bot.link = { close() {}, backlog: () => 0, send: d => { queue.push({ left: d.length, f: () => {
      if (typeof d !== 'string') { bot.ages.push(this.room.sim!.tick - new DataView(d.buffer, d.byteOffset).getUint32(1)); bot.rep.receive(d); return; }
      const m: ToClient = JSON.parse(d);
      if (m.t === 'start') { bot.rep = new Replica(m.seed, m.you, send); bot.id = m.you; send({ t: 'ready' }); } else if (m.t === 'full') bot.rep.full(m);
    } }); } };
    bot.seat = this.room.join(bot.link, { t: 'hello', v: PROTOCOL, code: 'code', host: this.bots.length ? undefined : 'key', token: name + '-token', name, acks: acks ? 1 : undefined })!; this.bots.push(bot);
    return bot;
  }
  run(secs: number, each?: () => void) {
    for (let i = Math.round(secs * 60); i > 0; i--) {
      this.now++; for (const p of this.pipes) p();
      const ready = this.due.filter(w => w.at <= this.now); this.due = this.due.filter(w => w.at > this.now); for (const w of ready) w.f();
      this.room.tick();
      for (const b of this.bots) if (b.rep?.live && !b.asleep) { b.rep.step({ ...emptyInput(), ax: b.rep.me.x, az: b.rep.me.z + 5, ...b.input }); b.rep.sim.events.length = 0; }
      each?.();
    }
  }
  get sim() { return this.room.sim!; }
}
/** A started game on open ground, with no zombies and the clock stopped. */
function game(lag: number, acks = true) {
  const net = new Net(lag), a = net.join('Ann'), b = net.join('Bo', acks);
  net.room.message(a.seat, { t: 'start', seed: 4 }); net.run(2);
  const { sim } = net; for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.clock = 0;
  let spot = { x: 0, z: 0 };
  search: for (let z = -220; z < 220; z += 6) for (let x = -220; x < 220; x += 6) { let ok = true; for (let i = -14; i <= 14 && ok; i++) for (let j = -14; j <= 14 && ok; j++) ok = sim.nav.isOpen(x + i, z + j); if (ok) { spot = { x, z }; break search; } }
  net.bots.forEach((q, i) => sim.teleport(sim.players.get(q.id)!, spot.x + i * 2, spot.z)); net.run(3);
  return { net, a, b, sim, spot };
}
const most = (a: number[]) => Math.max(...a);

/** 20 s on a line that carries half of what 20 snapshots a second need, with things happening, then a good line again. */
function slow(acks: boolean, t: { diagnostic(s: string): void }) {
  const { net, a, b, sim, spot } = game(4, acks); a.asleep = true;
  let bytes = 0, n = 0; const send = b.link.send; b.link.send = d => { if (typeof d !== 'string') { bytes += d.length; n++; } send(d); }; net.run(3);
  b.rate = Math.round(bytes / n / 6); b.ages.length = 0; // a snapshot every 3 ticks needs bytes / n / 3 a tick
  const drop = (id: number) => sim.ground.push({ id, item: makeItem('bandage', 1), x: spot.x + id % 7, z: spot.z + 2, yaw: 0, auto: -1 });
  for (let i = 0; i < 10; i++) { drop(9000 + i); net.run(1); }
  sim.ground = sim.ground.filter(g => g.id !== 9003); net.run(10);
  const worst = most(b.ages), late = most(b.ages.slice(-40)), mid = [...b.ages].sort((x, y) => x - y)[b.ages.length >> 1], gap = b.seat.pace.gap;
  t.diagnostic(`${acks ? 'new' : 'old'}: line ${b.rate} B/tick, snapshot ${Math.round(bytes / n)} B; worst delay ${(worst / 60).toFixed(2)} s, median ${(mid / 60).toFixed(2)} s, at the end ${(late / 60).toFixed(2)} s, ${b.ages.length} arrived in 20 s, every ${gap}`);
  b.rate = Infinity; net.run(12);
  const got = b.rep.sim.ground.map(g => g.id).filter(id => id >= 9000).sort();
  assert.deepEqual(got, [0, 1, 2, 4, 5, 6, 7, 8, 9].map(i => 9000 + i), 'every change arrives, in order');
  assert.ok(most(b.ages.slice(-40)) <= 6, 'caught up'); assert.equal(b.seat.pace.gap, 1, 'back to 20 a second');
  return { worst, late, mid };
}

test('a line too slow for 20 snapshots a second: the old way falls seconds behind, now the delay stays small', t => {
  const old = slow(false, t), now = slow(true, t);
  assert.ok(old.late > 300, `old delay ${old.late} ticks`);
  assert.ok(now.worst < 120 && now.mid < 60, `new delay: worst ${now.worst}, median ${now.mid} ticks`);
});

test('a steady 300 ms round trip is not throttled, with the tab in front or hidden', t => {
  const { net, a, b } = game(9); a.asleep = true;
  b.ages.length = 0; net.run(20); assert.equal(b.ages.length, 400); assert.equal(b.seat.pace.gap, 1);
  b.asleep = true; b.ages.length = 0; net.run(20); assert.equal(b.ages.length, 400, 'a hidden tab still says what it got'); assert.equal(b.seat.pace.gap, 1);
  b.asleep = false; net.jitter = 12; net.run(3); b.ages.length = 0; net.run(20); t.diagnostic(`after the line turns jittery by 200 ms: ${b.ages.length} of 400`); assert.ok(b.ages.length > 300, `jitter is not a queue: ${b.ages.length} of 400`);
});

test('a client that never acknowledges gets every snapshot, and made-up acks are ignored', () => {
  const room = new Room('code', 'key'), got: number[] = []; let choked = false;
  const link: Link = { send: d => { if (typeof d !== 'string') got.push(d.length); }, close() {}, backlog: () => choked ? 1e6 : 0 };
  const seat = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: 'key', token: 'stub-token', name: 'Stub' })!;
  room.message(seat, { t: 'start', seed: 4 }); room.message(seat, { t: 'ready' }); const run = (n: number) => { for (let i = 0; i < n; i++) room.tick(); };
  run(600); assert.equal(got.length, 200);
  for (const k of [NaN, Infinity, -1, 1e12, '5', room.sim!.tick + 1]) room.message(seat, { t: 'ack', k: k as number });
  assert.ok(!seat.pace.on); run(60); assert.equal(got.length, 220);
  choked = true; run(60); assert.equal(got.length, 220, 'the backlog check stays'); choked = false;
  room.message(seat, { t: 'ack', k: room.sim!.tick }); assert.ok(seat.pace.on);
  got.length = 0; run(600); assert.ok(got.length >= 10 && got.length <= 25, `then silent: ${got.length} sent, one a second to hear from them again`);
});

test('pacing ignores one late packet', () => {
  const p = new Pace(); p.reset(true);
  for (let tick = 3; tick < 600; tick += 3) { p.sent(tick, 500); p.ack(tick, tick + (tick === 300 ? 60 : 12)); assert.equal(p.gap, 1); }
});

test('snapshots further apart still play back smoothly', () => {
  const { net, a, b } = game(5);
  b.seat.pace.allow = now => now % 12 === 0;
  for (let i = 0; i < 5; i++) { a.input = { mx: i % 2 ? -1 : 1 }; net.run(3); } // long enough for the screen to settle on what it keeps in hand
  a.input = { mx: 1 }; net.run(1);
  const seen = b.rep.sim.players.get(a.id)!; let last = seen.x, lo = 9, hi = 0;
  net.run(2, () => { const d = seen.x - last; last = seen.x; lo = Math.min(lo, d); hi = Math.max(hi, d); });
  assert.ok(lo > 0.02 && hi < 0.09, `steps between ${lo.toFixed(3)} and ${hi.toFixed(3)} m`); // 3.1 m/s is 0.052 m a tick
});

test('after a drop the page reloads only once the host answers', async () => {
  const waits: number[] = [], tries: RequestInit[] = []; let n = 0;
  await waitForHost('http://x/', (async (_: unknown, o: RequestInit) => { tries.push(o); if (++n < 3) throw new Error('down'); return { ok: n > 5 }; }) as any, async ms => { waits.push(ms); });
  assert.equal(n, 6); assert.equal(waits[0], 1500); assert.equal(most(waits), 5000); assert.ok(tries.every(o => o.cache === 'no-store' && o.signal));
});
