// Missions: hearing of one, each kind from start to finish, failing and what it costs, and doing one together over a connection.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { Replica } from '../src/net/replica.ts';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Room, type Link, type Seat } from '../src/net/room.ts';
import { makeItem } from '../src/sim/items.ts';
import { SIDES } from '../src/sim/quests.ts';
import { KINDS, MISSION, MISSIONS, type MissionKind } from '../src/sim/missions.ts';
import { emptyInput, type Player, type PlayerInput } from '../src/sim/player.ts';
import { cellAt } from '../src/sim/structures.ts';
import { Sim } from '../src/sim/sim.ts';
import { damageZombie, spawnZombie } from '../src/sim/zombies.ts';

await RAPIER.init();
MISSION.on = true; // off in the game: the rules are kept working for whatever reuses them

function world(seed = 4, day = 5) {
  const sim = new Sim(seed), p = sim.addPlayer(1), M = sim.missions, log: any[] = []; sim.autoTiles = false; sim.day = day; sim.phaseT = 1e5; sim.dev.god = true; sim.dev.ghost = true;
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x + 5, az: p.z, ...inp }]])); log.push(...sim.events); sim.events.length = 0; } };
  const go = (x: number, z: number) => { sim.teleport(p, x, z); run(0.1); }, banners = () => log.filter(e => e.t === 'banner').map(e => e.big);
  const force = (k: MissionKind) => { assert.ok(M.force(k), k); return M.cur!; };
  return { sim, p, M, log, run, go, force, banners };
}

test('a radio tells you of one, a second go takes it, and then it is quiet for days', () => {
  const { sim, p, M, run, go, log } = world(4, 1), r = sim.radios[0]; go(r.x, r.z + 1); run(0.5); const n = sim.map.pois.map(q => q.known); for (const k of SIDES) sim.quests.side[k].heard = true; /* so a radio with no mission has only static */ const tap = () => { run(0.1, { use: true, ax: r.x, az: r.z }); run(3, { ax: r.x, az: r.z }); };
  sim.story.notes.length = sim.story.extra.length = 0; run(0.1, { ax: r.x, az: r.z }); assert.equal(p.interact?.kind, 'radio'); tap(); assert.ok(M.offer && !M.cur, 'heard'); assert.equal(MISSIONS[M.offer!.kind].from, 1, 'only easy ones on the first day'); const o = M.offer!; assert.ok(Math.hypot(o.x - r.x, o.z - r.z) > 80, 'some way off');
  assert.deepEqual(sim.map.pois.map(q => q.known), n, 'nothing on the map yet'); tap(); assert.equal(M.cur, o); assert.ok(sim.map.pois[o.poi].known); tap(); assert.equal(M.cur, o, 'listening again only repeats it');
  M.drop(); tap(); assert.ok(!M.cur && !M.offer); assert.ok(log.some(e => e.t === 'msg' && /static/.test(e.text))); sim.day += MISSION.gap; tap(); assert.ok(M.offer, 'something new'); sim.startNight(); assert.ok(!M.offer, 'gone by night');
});

test('every kind finds a sensible place in many worlds, always the same one, and world layouts stay put', () => {
  for (const seed of [1, 2, 3, 7, 11]) for (const k of KINDS) {
    const a = world(seed), m = a.force(k), b = world(seed).force(k); assert.deepEqual([m.x, m.z, m.poi, m.need], [b.x, b.z, b.poi, b.need]); const off = Math.hypot(m.x - a.sim.radios[m.r].x, m.z - a.sim.radios[m.r].z); assert.ok(off > 80 && off < 520, `${k} ${off}`);
    if (k === 'nest') assert.ok(a.sim.indoors(m.x, m.z), `nest indoors, seed ${seed}`); else assert.ok(!a.sim.indoors(m.x, m.z));
  }
});

test('the strongbox: an alarm, a crowd, work that is never lost, and a box of loot', () => {
  const { sim, p, M, run, go, force, banners } = world(), m = force('strongbox'); go(m.x + 1.2, m.z); assert.equal(p.interact?.kind, 'task'); assert.ok(!sim.nav.isOpen(m.x, m.z), 'it stands in the way');
  run(6.5, { use: true, ax: m.x, az: m.z }); assert.ok(m.t >= 5 && m.t < 8, `${m.t}`); assert.ok(m.on); const t = m.t; run(1); assert.equal(m.t, t); assert.ok(sim.stream.coming(m.x, m.z) > 4, 'they are coming');
  run(17, { use: true, ax: m.x, az: m.z }); assert.ok(!M.cur); assert.ok(banners().includes(MISSIONS.strongbox.done)); const c = sim.containers.find(c => c.kind === 'ammobox' && c.x === m.x && c.z === m.z)!; assert.ok(c.items.length >= 4); assert.ok(!sim.stream.at(m.x, m.z).solids.some(s => s.look === 'mission'), 'the shell is gone');
});

test('the medicine: slow in your arms, quicker by car, lost if the car burns', () => {
  const { sim, p, M, run, go, force } = world(), m = force('haul'), r = sim.radios[m.r]; go(m.x + 0.9, m.z); run(1.3, { use: true, ax: m.x, az: m.z }); assert.ok(M.hauling(p)); run(0.2);
  const x = p.x, z = p.z; let far = 0; for (const [mx, mz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { sim.teleport(p, x, z); M.cur!.by = p.id; run(1.5, { mx, mz, sprint: true, ax: p.x + mx * 9, az: p.z + mz * 9 }); far = Math.max(far, Math.hypot(p.x - x, p.z - z)); } assert.ok(far > 1.9 && far < 3.1, `${far}`);
  run(0.1, { vault: true }); assert.ok(!M.hauling(p), 'put down'); assert.ok(Math.hypot(m.x - p.x, m.z - p.z) < 2.5); go(m.x + 0.9, m.z); run(1.3, { use: true, ax: m.x, az: m.z }); assert.ok(M.hauling(p));
  const c = sim.cars[0], G = sim.garage, at = sim.findSpot(m.x, m.z, 20, 30)!; G.bring(c, at.x, at.z, 0); G.mend(c, 'good'); sim.teleport(p, at.x + 1.6, at.z); m.by = p.id; run(0.1); assert.equal((p.interact as any)?.k?.act, 'load'); run(1.7, { use: true }); assert.equal(m.car, c.id); run(0.2);
  assert.equal(M.cur, m); c.battery = false; run(0.1); assert.equal(M.task(p)?.act, 'unload', 'out again when it breaks down'); G.mend(c, 'good');
  G.bring(c, r.x + 10, r.z, 0); run(0.2); assert.ok(!M.cur, 'delivered'); assert.ok(sim.drop, 'a plane comes'); run(25); const box = sim.containers.find(b => b.kind === 'airdrop')!; assert.ok(box.items.some(i => i.id === 'medkit') && box.items.some(i => i.id === 'pills'));
  const w = world(), n = w.force('haul'), k = w.sim.cars[1]; n.car = k.id; w.sim.wrecks.blow(w.sim.tanks[k.tank], k.x + 3, k.z, 1); w.run(0.2); assert.ok(!w.M.cur, 'gone with the car');
});

test('the relay: hold it, and leaving it costs you the job', () => {
  const { sim, M, run, go, force } = world(), m = force('relay'); go(m.x + 1.2, m.z); run(3, { use: true, ax: m.x, az: m.z }); assert.ok(m.on); run(MISSIONS.relay.need + 1); assert.ok(!M.cur); assert.ok(sim.drop || sim.containers.some(c => c.kind === 'airdrop')); assert.equal(sim.atlas.maps.size, 1, 'and a paper map'); assert.ok(!sim.nav.isOpen(m.x, m.z) && M.left.length === 1, 'the mast still stands there');
  const w = world(), k = w.force('relay'); k.on = true; w.go(k.x + 60, k.z); w.run(MISSION.alone + 1); assert.ok(!w.M.cur); assert.ok(!w.sim.drop);
});

test('the nest: only those near it count, the ones near by come to fill it, and an empty one is clear', () => {
  const { sim, M, run, go, force } = world(), m = force('nest'), dir = new Vector3(0, 0, 1); go(m.x, m.z); run(1); const kill = () => { for (const z of [...sim.zombies]) damageZombie(sim, z, 0, 9999, dir, 10, false); };
  const n = sim.zombies.length; assert.ok(n >= m.need, `${n} there`); const f = spawnZombie(sim, 'walker', m.x + 60, m.z, false); damageZombie(sim, f, 0, 9999, dir, 10, false); assert.equal(m.t, 0); sim.zombies.slice(0, 5).forEach(z => damageZombie(sim, z, 0, 9999, dir, 10, false)); assert.equal(m.t, 5);
  for (const z of [...sim.zombies]) sim.removeZombie(z); for (const c of sim.stream.chunks.values()) c.pop = []; for (let i = 0, k = 0; i < 400 && k < 3; i++) { const a = i * 0.7, x = m.x + Math.sin(a) * 75, z = m.z + Math.cos(a) * 75; if (sim.nav.isOpen(x, z) && !sim.indoors(x, z)) { sim.stream.addPop(x, z, 'walker'); k++; } }
  for (let i = 0; i < 150 && M.cur; i++) { run(1.6); kill(); } assert.ok(m.t > 5, 'stragglers came'); assert.ok(!M.cur, 'and then there was nobody left'); assert.ok(sim.containers.some(c => c.kind === 'duffel' && Math.hypot(c.x - m.x, c.z - m.z) < 3 && c.items.length > 4));
});

test('the siren: shut it off for a gun locker; too late costs you that and nothing else', () => {
  const { sim, M, run, go, force } = world(), m = force('siren'); if (m.wall) go(m.x + Math.sin(m.yaw), m.z + Math.cos(m.yaw)); else go(m.x + 1.2, m.z); run(9.5, { use: true, ax: m.x, az: m.z }); assert.ok(!M.cur); const c = sim.containers.find(c => c.kind === 'gunlocker' && Math.hypot(c.x - m.x, c.z - m.z) < 3.5)!; assert.ok(c.items.length > 4);
  const w = world(4, 6); w.force('siren'); w.sim.startNight(); assert.ok(w.M.cur, 'not due yet'); w.sim.startDay(); const all = w.sim.stream.total(); w.sim.startNight(); assert.ok(!w.M.cur); assert.equal(w.sim.stream.total(), all, 'nobody new'); w.run(0.1); assert.ok(w.log.some(e => e.t === 'banner' && e.small === MISSIONS.siren.lost));
});

test('the Butcher: keeps its wounds, cannot be stabbed from behind, and stays in the world if you let it live', () => {
  const { sim, p, M, run, go, force } = world(), m = force('butcher'), dir = new Vector3(0, 0, 1); go(m.x + 6, m.z); run(1); const him = () => sim.zombies.find(z => z.type === 'butcher'); assert.ok(him(), 'there he is'); damageZombie(sim, him()!, 1, 800, dir, 0, false); run(1); assert.equal(m.hp, him()!.hp);
  p.melee = makeItem('axe'); const z = him()!; go(z.x - Math.sin(z.yaw) * 1.2, z.z - Math.cos(z.yaw) * 1.2); z.aware = false; run(0.1, { ax: z.x, az: z.z }); assert.ok(!p.canTD);
  go(m.x + 200, m.z); run(1); assert.ok(!him()); go(m.x + 6, m.z); run(1.5); assert.ok(him() && him()!.hp < 1600, 'still hurt'); const at = him()!; damageZombie(sim, at, 1, 99999, dir, 0, false); assert.ok(!M.cur); assert.ok(sim.containers.some(c => c.kind === 'duffel' && Math.hypot(c.x - at.x, c.z - at.z) < 2));
  const w = world(); w.force('butcher'); w.sim.startNight(); w.sim.startDay(); w.sim.startNight(); assert.ok(!w.M.cur); const there = () => w.sim.zombies.filter(z => z.type === 'butcher').length + [...w.sim.stream.chunks.values()].flatMap(c => c.pop).filter(q => q.type === 'butcher').length; assert.equal(there(), 1); assert.ok(w.M.force('butcher')); assert.equal(there(), 1, 'the same one again'); assert.ok(w.M.next > 5);
});

test('failing never changes the night', () => {
  for (const k of KINDS) { const w = world(4, 8), m = w.force(k), n = w.sim.stream.total(); w.M.fail(); assert.ok(!w.M.cur); w.sim.startNight(); assert.equal(w.sim.stream.total(), n, k); assert.equal(w.sim.phaseT, w.sim.phaseLen); void m; }
});

test('rewards are good but not a flood', () => {
  let guns = 0, n = 0; const w = world(); for (let i = 0; i < 40; i++) for (const k of KINDS) { const m = w.force(k), l = w.M.loot(m), kg = l.length; guns += l.filter(x => x.gun).length; n++; assert.ok(kg >= 4 && kg <= 13, `${k}: ${l.map(x => x.id).join()}`); assert.ok(l.every(x => x.n > 0)); w.M.drop(); }
  console.log(`   ${(guns / n).toFixed(2)} guns a mission`); assert.ok(guns / n < 1);
});

interface Bot { id: number; seat: Seat; rep: Replica; input: Partial<PlayerInput>; link: Link; events: any[] }
function party(n: number, lag = 6, jitter = 4) {
  const room = new Room('code', 'key'), wire: { at: number; f: () => void }[] = [], bots: Bot[] = []; let now = 0, k = 1; const rnd = () => (k = Math.imul(k, 48271) % 2147483647 >>> 0) / 4294967296;
  const line = () => { let last = 0; return (f: () => void) => { last = Math.max(last, now + lag + rnd() * jitter); wire.push({ at: last, f }); }; };
  const run = (secs: number, each?: () => void) => { for (let i = Math.round(secs * 60); i > 0; i--) { now++; const due = wire.filter(w => w.at <= now); for (const w of due) wire.splice(wire.indexOf(w), 1); for (const w of due) w.f(); room.tick(); for (const b of bots) if (b.rep?.live) { b.rep.step({ ...emptyInput(), ax: b.rep.me.x, az: b.rep.me.z + 5, ...b.input }); b.input.cmds = undefined; b.events.push(...b.rep.sim.events.splice(0)); } each?.(); } };
  const join = (name: string) => { const b = { input: {}, events: [] } as unknown as Bot, up = line(), down = line(), send = (m: ToServer) => { const s = JSON.stringify(m); up(() => room.message(b.seat, JSON.parse(s))); };
    b.link = { close() {}, backlog: () => 0, send: d => down(() => { if (typeof d !== 'string') return b.rep.receive(d); const m: ToClient = JSON.parse(d); if (m.t === 'start') { b.rep = new Replica(m.seed, m.you, send); b.id = m.you; send({ t: 'ready' }); } else if (m.t === 'full') b.rep.full(m); }) };
    b.seat = room.join(b.link, { t: 'hello', v: PROTOCOL, code: 'code', host: bots.length ? undefined : 'key', token: name + '-token', name })!; bots.push(b); return b; };
  for (let i = 0; i < n; i++) join('P' + (i + 1)); room.message(bots[0].seat, { t: 'start', seed: 4 }); run(1.5); const sim = room.sim!; for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.clock = 0; sim.dev.ghost = true;
  return { room, sim, bots, run, join, real: (b: Bot) => sim.players.get(b.id)! as Player };
}

function road(sim: Sim) {
  for (let z = -200; z < 200; z += 2) for (let x = -200; x < 200; x += 2) for (const [dx, dz, yaw] of [[0, 1, 0], [1, 0, Math.PI / 2]] as const) { let ok = true; for (let d = -5; d < 58 && ok; d += 1) for (const u of [-1.5, -0.5, 0.5, 1.5]) if (!sim.nav.isOpen(x + dx * d + dz * u, z + dz * d + dx * u) || sim.groundAt(cellAt(x + dx * d, z + dz * d)) !== 1) { ok = false; break; } if (ok) return { x, z, yaw }; }
  throw new Error('no road');
}

test('two players: both know the mission, one carries the crate smoothly, the other takes over, and a late joiner sees it', () => {
  const { sim, bots, run, real, join } = party(2), [a, b] = bots, M = sim.missions; sim.dev.god = true; assert.ok(M.force('haul')); const m = M.cur!; run(0.5); for (const q of bots) assert.deepEqual({ ...q.rep.sim.missions.cur, yaw: 0 }, { ...m, yaw: 0 });
  sim.teleport(real(a), m.x + 0.9, m.z); run(1); a.input = { use: true, ax: m.x, az: m.z }; run(1.6); a.input = {}; run(0.4); assert.ok(M.hauling(real(a)) && a.rep.sim.missions.hauling(a.rep.me)); assert.equal(b.rep.sim.missions.cur!.by, a.id);
  let worst = 0; a.input = { mx: 1, sprint: true }; run(1.5, () => { worst = Math.max(worst, Math.hypot(a.rep.err.x, a.rep.err.z)); }); assert.ok(worst < 0.15, `${worst} m out`);
  const late = join('late'); run(2); assert.equal(late.rep.sim.missions.cur!.kind, 'haul'); assert.equal(late.rep.sim.missions.cur!.by, a.id);
  a.input = { vault: true }; run(0.1); a.input = {}; run(0.5); assert.equal(m.by, 0); assert.ok(!a.rep.sim.missions.hauling(a.rep.me)); sim.teleport(real(b), m.x + 0.9, m.z); run(1); b.input = { use: true, ax: m.x, az: m.z }; run(1.6); b.input = {}; run(0.4); assert.equal(m.by, b.id);
  const r = sim.radios[m.r]; sim.teleport(real(b), r.x + 4, r.z); m.by = b.id; run(1); assert.ok(!M.cur); for (const q of bots) { assert.ok(!q.rep.sim.missions.cur); assert.ok(q.events.some((e: any) => e.t === 'banner' && e.big === MISSIONS.haul.done), 'told'); }
  assert.ok(M.force('siren')); run(0.5); const s = M.cur!; assert.ok(!a.rep.sim.nav.isOpen(s.x, s.z), 'it blocks the way there too'); M.drop(); run(0.5); assert.ok(a.rep.sim.nav.isOpen(s.x, s.z));
});

test('two on the crate: much faster, smooth on both screens, and either can let go', () => {
  const { sim, bots, run, real } = party(2), [a, b] = bots, M = sim.missions; sim.dev.god = true; assert.ok(M.force('haul')); const m = M.cur!, r = road(sim), s = Math.sin(r.yaw), k = Math.cos(r.yaw), A = real(a), B = real(b), ahead = () => ({ ax: a.rep.me.x + s * 5, az: a.rep.me.z + k * 5 });
  const start = () => { sim.teleport(A, r.x, r.z); sim.teleport(B, r.x + s * 1.5, r.z + k * 1.5); m.by = A.id; M.ver++; a.input = ahead(); b.input = { ax: r.x, az: r.z }; run(1.2); };
  const walk = (secs: number, each?: () => void) => { const x = A.x, z = A.z; a.input = { mx: s, mz: k, sprint: true, ...ahead() }; run(secs, () => { Object.assign(a.input, ahead()); each?.(); }); return Math.hypot(A.x - x, A.z - z) / secs; };
  start(); const alone = walk(3); start(); assert.equal((b.rep.me.interact as any)?.k?.act, 'share'); b.input = { use: true, ax: r.x, az: r.z }; run(0.15); b.input = { ax: r.x, az: r.z }; run(0.8);
  assert.equal(B.carry, -A.id); assert.ok(M.hauling(A) && M.hauling(B) && M.helping(B) && !M.helping(A)); assert.ok(b.rep.sim.missions.helping(b.rep.me) && a.rep.sim.missions.hauling(a.rep.me)); assert.ok(!B.interact, 'hands full');
  let worst = 0, gap = 0, back = 0, px = b.rep.me.x, pz = b.rep.me.z; const both = walk(4, () => { const o = b.rep.me, q = a.rep.sim.players.get(b.id)!; worst = Math.max(worst, Math.hypot(a.rep.err.x, a.rep.err.z)); gap = Math.max(gap, Math.abs(Math.hypot(q.x - a.rep.me.x, q.z - a.rep.me.z) - 1.45)); back = Math.min(back, (o.x - px) * s + (o.z - pz) * k); px = o.x; pz = o.z; });
  console.log(`   ${alone.toFixed(2)} m/s alone, ${both.toFixed(2)} with two; leader ${worst.toFixed(3)} m out, gap off by ${gap.toFixed(2)} m, helper back ${back.toFixed(3)} m`);
  assert.ok(alone > 1.7 && both > alone * 1.3, `${alone} ${both}`); assert.ok(worst < 0.15 && gap < 0.5 && back > -0.03, `${worst} ${gap} ${back}`);
  b.input = { vault: true }; run(0.1); b.input = {}; a.input = {}; run(0.6); assert.ok(!A.carry && !B.carry && M.hauling(A), 'one lets go, the other still has it');
  start(); b.input = { use: true, ax: r.x, az: r.z }; run(0.15); b.input = {}; run(0.8); assert.ok(B.carry); B.wLegL = 85; run(0.3); assert.ok(!B.carry && M.hauling(A), 'not on a broken leg'); B.wLegL = 0;
  b.input = { ax: r.x, az: r.z }; start(); b.input = { use: true, ax: r.x, az: r.z }; run(0.15); b.input = {}; run(0.8); a.input = { vault: true }; run(0.1); a.input = {}; run(0.6); assert.ok(!m.by && !A.carry && !B.carry, 'the leader puts it down');
});
