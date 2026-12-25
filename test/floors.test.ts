// Upper storeys: stairs, falling, shooting and seeing between floors, and how zombies get up there.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { Replica } from '../src/net/replica.ts';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Room, type Link } from '../src/net/room.ts';
import type { Stairs, Tall } from '../src/sim/floors.ts';
import { makeGun } from '../src/sim/items.ts';
import { flat, level, OFF, STOREY } from '../src/sim/levels.ts';
import { emptyInput, type Player, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt, cellX, cellZ } from '../src/sim/structures.ts';
import { damageZombie, spawnZombie } from '../src/sim/zombies.ts';
import { STRIDE } from '../src/sim/config.ts';

await RAPIER.init();

const foot = (s: Stairs, along = -0.6) => { const u = s.at + s.dir * along, v = (s.lo + s.hi) / 2; return s.axis === 'x' ? { x: u, z: v } : { x: v, z: u }; };
function quiet(sim: Sim) { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.phaseT = 1e6; sim.dev.clock = 0; (sim as any).dropAt = -1; }
function at(seed: number, floors: number) {
  const sim = new Sim(seed), p = sim.addPlayer(1), log: any[] = []; quiet(sim);
  const b = sim.floors.list.find(q => q.floors === floors)!; assert.ok(b, `a building with ${floors} floors`);
  const run = (secs: number, inp: Partial<PlayerInput> | (() => Partial<PlayerInput>) = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 8, ...(typeof inp === 'function' ? inp() : inp) }]])); log.push(...sim.events.splice(0)); } };
  const f = foot(b.stairs[0]); sim.teleport(p, f.x, f.z); for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); run(0.2);
  return { sim, p, b, run, log };
}
const walk = (s: Stairs, sg = 1): Partial<PlayerInput> => s.axis === 'x' ? { mx: s.dir * sg } : { mz: s.dir * sg };
/** An upstairs window of a building with open street below it. Out: which way is out. */
function windowOf(sim: Sim, b: Tall, k: number) {
  for (const w of sim.st.windows) {
    if (level(w.x) !== k || sim.floors.tallAt(w.x, w.z) !== b) continue; const ox = w.axis === 'z' ? Math.sign(flat(w.x) - (b.x0 + b.x1) / 2) : 0, oz = w.axis === 'x' ? Math.sign(w.z - (b.z0 + b.z1) / 2) : 0;
    let ok = sim.nav.isOpen(w.x - ox, w.z - oz); for (let d = 0.6; d <= 6 && ok; d += 0.4) ok = sim.nav.isOpen(flat(w.x) + ox * d, w.z + oz * d); if (ok) return { w, ox, oz };
  }
  return null;
}

test('towns have buildings with two and three floors, the same ones for the same seed, and every room up there can be reached', () => {
  for (const seed of [1, 4, 77]) {
    const s = new Sim(seed), t = new Sim(seed), F = s.floors; assert.ok(F.list.length >= 6, `${F.list.length}`); assert.ok(F.list.some(b => b.floors === 3)); assert.ok(F.list.some(b => b.floors === 2));
    assert.deepEqual(F.list.map(b => [b.x0, b.z0, b.floors, b.stairs.length]), t.floors.list.map(b => [b.x0, b.z0, b.floors, b.stairs.length]));
    for (const b of F.list) {
      const f = foot(b.stairs[0]), q = [cellAt(f.x, f.z)], seen = new Set(q);
      for (const c of q) for (const n of [c + 1, c - 1, c + STRIDE, c - STRIDE, ...F.gates.get(c) ?? []]) { if (seen.has(n) || F.tallAt(cellX(n), cellZ(n)) !== b || !['free', 'door'].includes(s.st.obstacle(n)) || !s.nav.cost.at(n)) continue; seen.add(n); q.push(n); }
      for (const r of b.rooms) { let ok = false; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (seen.has(cellAt(r.x + i / 2, r.z + j / 2))) ok = true; assert.ok(ok, `seed ${seed}: room ${r.x.toFixed(1)},${r.z.toFixed(1)}`); }
    }
  }
});
test('you walk up the stairs and down again', () => {
  const { sim, p, b, run } = at(4, 3); sim.dev.god = true;
  for (let k = 0; k < 2; k++) {
    const s = b.stairs[k], f = foot(s); sim.teleport(p, f.x + k * OFF, f.z); run(0.2); let top = 0, last = sim.floors.height(p.x, p.z);
    for (let i = 0; i < 240 && !(level(p.x) === k + 1 && !sim.floors.lane.has(cellAt(p.x, p.z))); i++) { run(1 / 60, walk(s)); const h = sim.floors.height(p.x, p.z); assert.ok(Math.abs(h - last) < 0.15, `a smooth climb: ${last} to ${h}`); last = h; top = Math.max(top, h); }
    assert.equal(level(p.x), k + 1); assert.ok(Math.abs(top - (k + 1) * STOREY) < 0.05); assert.equal(p.high, 0); assert.equal(p.hp, 100);
  }
  const s = b.stairs[1], e = foot(s, 4); sim.teleport(p, e.x + 2 * OFF, e.z); run(3, walk(s, -1)); assert.equal(level(p.x), 1, 'and back down');
});
test('jumping out of a window hurts, and more from the third floor', () => {
  const hurt: number[] = [];
  for (const k of [1, 2]) {
    let done = false;
    for (const seed of [4, 1, 7]) {
      const { sim, p, b, run, log } = at(seed, k + 1), v = windowOf(sim, b, k); if (!v) continue; const { w, ox, oz } = v;
      sim.teleport(p, w.x - ox * 0.8, w.z - oz * 0.8); run(0.4, { ax: w.x + ox * 4, az: w.z + oz * 4 }); run(0.1, { ax: w.x + ox * 4, az: w.z + oz * 4, mx: ox, mz: oz, vault: true });
      let high = 0; for (let i = 0; i < 180; i++) { run(1 / 60, { ax: w.x + ox * 4, az: w.z + oz * 4 }); high = Math.max(high, p.high); }
      assert.equal(level(p.x), 0, 'in the street'); assert.ok(Math.abs(high - k * STOREY) < 0.1, `${high}`); assert.equal(p.high, 0); assert.ok(p.alive && !p.down); assert.ok(!sim.indoors(p.x, p.z)); assert.ok(p.wLegL > 0); assert.ok(log.some(e => e.t === 'sound' && e.id === 'thud'));
      hurt.push(100 - p.hp); done = true; break;
    }
    assert.ok(done, `a window on floor ${k + 1}`);
  }
  assert.ok(hurt[0] > 5 && hurt[0] < 25, `${hurt}`); assert.ok(hurt[1] > 30 && hurt[1] < 70, `${hurt}`);
});
test('from an upstairs window you see and hit what is in the street, and floors stop bullets', () => {
  const { sim, p, b, run } = at(4, 2), v = windowOf(sim, b, 1)!, { w, ox, oz } = v; sim.dev.god = sim.dev.ghost = true;
  sim.teleport(p, w.x - ox * 0.75, w.z - oz * 0.75); p.guns = [makeGun('carbine'), null, null] as any; p.cur = 0; run(0.3); assert.ok(w.glass);
  const z = spawnZombie(sim, 'walker', flat(w.x) + ox * 5.5, w.z + oz * 5.5, false)!; run(0.1);
  assert.ok(sim.canSee(p.x, 1.6, p.z, z.x, 1.2, z.z), 'seen'); assert.ok(!sim.canSee(p.x, 1.6, p.z, flat(p.x), 1.2, p.z), 'not through the floor');
  const hp = z.hp; for (let i = 0; i < 6 && z.alive && z.hp === hp; i++) { run(0.6, () => ({ ax: z.x + OFF, ay: 1.2 - STOREY, az: z.z, ads: true })); run(0.05, () => ({ ax: z.x + OFF, ay: 1.2 - STOREY, az: z.z, ads: true, fire: true })); } assert.ok(z.hp < hp || !z.alive, 'hit'); assert.ok(!w.glass, 'the shot broke the pane');
  // Pressed for room: a target almost under the window is over the sill too, from well inside the room it is not.
  const low = spawnZombie(sim, 'walker', flat(w.x) + ox * 2.6, w.z + oz * 2.6, false)!; low.body.setBodyType(RAPIER.RigidBodyType.Fixed, true); assert.ok(sim.canSee(p.x, 1.6, p.z, low.x, 1, low.z), 'leaning out'); assert.ok(!sim.canSee(w.x - ox * 2.4, 1.6, w.z - oz * 2.4, low.x, 1, low.z), 'not from further in');
  const was = low.hp; for (let i = 0; i < 8 && low.alive && low.hp === was; i++) { run(0.6, () => ({ ax: low.x + OFF, ay: 1.1 - STOREY, az: low.z, ads: true })); run(0.05, () => ({ ax: low.x + OFF, ay: 1.1 - STOREY, az: low.z, ads: true, fire: true })); } assert.ok(low.hp < was || !low.alive, 'hit below the window');
  const under = spawnZombie(sim, 'walker', flat(p.x), p.z, false)!; assert.equal(sim.floors.hop({ x: p.x, y: 1.3, z: p.z }, new Vector3(0, -1, 0), 5)!.dx, NaN); assert.equal(under.hp > 0, true);
});
test('zombies come up the stairs to you', () => {
  const { sim, p, b, run } = at(4, 2); sim.dev.god = true; const r = b.rooms.find(q => q.k === 1)!; sim.teleport(p, r.x, r.z); run(0.2);
  const f = foot(b.stairs[0]), z = spawnZombie(sim, 'walker', f.x, f.z, true)!; let up = -1;
  for (let i = 0; i < 40 && up < 0; i++) { run(0.5); if (level(z.x) === 1) up = i; } assert.ok(up >= 0, 'upstairs'); run(12); assert.ok(z.alive && Math.hypot(z.x - p.x, z.z - p.z) < 2.2, `reached you: ${Math.hypot(z.x - p.x, z.z - p.z)}`);
});
test('crawlers climb the outside wall, break the boards and get in; boards hold them off for a while', () => {
  for (const boarded of [false, true]) {
    const { sim, p, b, run } = at(4, 2), { w, ox, oz } = windowOf(sim, b, 1)!; sim.dev.god = true; const spot = sim.openNear(w.x - ox * 2, w.z - oz * 2); sim.teleport(p, spot.x, spot.z);
    if (boarded) for (const o of sim.st.windows) if (level(o.x) === 1 && sim.floors.tallAt(o.x, o.z) === b) while (o.boards.filter(q => q.alive).length < 3) sim.st.addBoard(o); if (boarded) for (const q of w.boards) q.hp = 40; // almost through
    run(0.2); const z = spawnZombie(sim, 'crawler', flat(w.x) + ox * 3, w.z + oz * 3, true)!; let high = 0, wall = false, inside = -1, broke = false; const n = () => w.boards.filter(q => q.alive).length, n0 = n();
    for (let i = 0; i < 60 * 60 && inside < 0 && z.alive; i++) { run(1 / 60); wall ||= !!z.climb?.wall; high = Math.max(high, z.high); if (sim.floors.floorAt(z.x, z.z) && level(z.x) === 1) inside = i / 60; if (n() < n0) broke = true; }
    assert.ok(wall, 'on the wall'); assert.ok(high > 2, `${high}`); assert.ok(inside >= 0, `gets in ${boarded}`); if (boarded) assert.ok(inside > 8, `held for ${inside} s`);
  }
});
test('knock out the ground floor and the upstairs comes down with everyone on it', () => {
  const { sim, p, b, run, log } = at(4, 2), r = b.rooms.find(q => q.k === 1)!; sim.dev.god = false; sim.teleport(p, r.x, r.z); run(0.2); assert.equal(level(p.x), 1); const boxes = sim.containers.filter(c => !c.gone && level(c.x) === 1 && sim.floors.tallAt(c.x, c.z) === b).length; assert.ok(boxes > 0);
  for (const c of [...sim.st.structures[b.sids[0]].cells]) for (const q of [...sim.st.cells.get(c) ?? []]) if (q && !b.down) sim.st.breakBlock(q, 0, 0, false);
  assert.ok(!b.down && level(p.x) === 1, 'not all at once'); run(0.7); assert.ok(b.left[1] < b.full[1] && b.left[1] > 0, `spreading: ${b.left[1]} of ${b.full[1]}`); run(3); assert.ok(b.down, `${b.left[1]} left`); assert.ok(b.stairs[0].gone, 'and the stairs'); assert.equal(level(p.x), 0, 'you fall with it'); assert.ok(p.hp < 100); assert.ok(log.some(e => e.t === 'collapse')); assert.equal(sim.containers.filter(c => !c.gone && level(c.x) === 1 && sim.floors.tallAt(c.x, c.z) === b).length, 0);
  assert.ok(!sim.st.blocks.some(q => q.alive && q.sid === b.sids[1]), 'no walls left hanging');
});
test('blow out part of a wall and only the floor over it comes down; what stood there falls', () => {
  const { sim, p, b, run } = at(4, 2); sim.dev.god = true; const s = b.stairs[0], low = sim.st.structures[b.sids[0]];
  // The stretch of outside wall furthest from the stairs.
  const f = foot(s, 1.7), far = low.cells.filter(c => sim.st.plan.get(c)!.some(q => q.row === 0) && [b.x0, b.x1].some(x => Math.abs(cellX(c) - x) < 0.4) || [b.z0, b.z1].some(z => Math.abs(cellZ(c) - z) < 0.4)).sort((m, n) => Math.hypot(cellX(n) - f.x, cellZ(n) - f.z) - Math.hypot(cellX(m) - f.x, cellZ(m) - f.z))[0], x = cellX(far), z = cellZ(far);
  const mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2, l = Math.hypot(mx - x, mz - z), u = x + (mx - x) / l * 1.1 + OFF, v = z + (mz - z) / l * 1.1; assert.ok(sim.floors.floorAt(u, v)); const zed = spawnZombie(sim, 'walker', u, v, false)!, hp = zed.hp;
  const wall = (r: number) => { for (const c of [...low.cells]) if (Math.hypot(cellX(c) - x, cellZ(c) - z) < r) for (const q of [...sim.st.cells.get(c) ?? []]) if (q) sim.st.breakBlock(q, 0, 0, false); };
  wall(0.6); run(2); assert.equal(b.left[1], b.full[1], 'a small hole in the wall is not enough'); zed.x = zed.px = u; zed.z = zed.pz = v; zed.body.setTranslation({ x: u, y: 0.9, z: v }, true);
  wall(3.4); let high = 0; for (let i = 0; i < 200; i++) { run(1 / 60); high = Math.max(high, zed.high); } const lost = b.full[1] - b.left[1]; assert.ok(lost > 2 && lost < b.full[1] * 0.6, `${lost} of ${b.full[1]}`); assert.ok(!b.down);
  assert.ok(level(zed.x) === 0 && high > 2 && zed.hp < hp && zed.high === 0, `the zombie fell: ${level(zed.x)} ${high} ${zed.hp}`); for (const q of sim.st.blocks) if (q.alive && q.sid === b.sids[1]) assert.ok(sim.floors.ground.has(q.cell), 'no wall left without a floor');
});
test('stairs that lose the floor at the top break: whoever is on them falls and nobody gets up that way', () => {
  const { sim, p, b, run } = at(4, 2); sim.dev.god = true; const s = b.stairs[0], f = foot(s, 2.6), top = foot(s, 3.8); sim.teleport(p, f.x, f.z); p.x = p.px = f.x; p.z = p.pz = f.z; sim.place(p); run(0.1); assert.ok(sim.floors.h(p.x, p.z) > 1);
  assert.ok(sim.floors.cave(top.x + OFF, top.z, 1.2) > 0); let high = 0; for (let i = 0; i < 150; i++) { run(1 / 60); high = Math.max(high, p.high); } assert.ok(s.gone); assert.ok(high > 1, `${high}`); assert.equal(p.high, 0); assert.equal(level(p.x), 0);
  assert.equal(sim.floors.gates.size && [...sim.floors.gates.keys()].filter(c => sim.floors.tallAt(cellX(c), cellZ(c)) === b).length, 0); const e = foot(s); sim.teleport(p, e.x, e.z); run(3, walk(s)); assert.equal(level(p.x), 0);
});
test('every staircase can be walked up to, and nothing stands in front of it', () => {
  for (const seed of [2, 5]) { const sim = new Sim(seed); for (const b of sim.floors.list) for (const s of b.stairs) for (const a of [-0.25, -0.75]) for (const v of [s.lo + 0.25, s.hi - 0.25]) { const u = s.at + s.dir * a, c = cellAt((s.axis === 'x' ? u : v) + s.k * OFF, s.axis === 'x' ? v : u); assert.ok(['free', 'door'].includes(sim.st.obstacle(c)), `seed ${seed}: ${b.kind} ${b.x0},${b.z0} floor ${s.k}`); } }
});
test('a knife through the window breaks the glass', () => {
  const { sim, p, b, run } = at(4, 2), { w, ox, oz } = windowOf(sim, b, 1)!; sim.teleport(p, w.x - ox * 0.75, w.z - oz * 0.75); const aim = { ax: w.x + ox * 4, az: w.z + oz * 4 }; assert.ok(p.melee);
  run(0.6, { ax: w.x - ox * 6, az: w.z - oz * 6 }); run(0.05, { ax: w.x - ox * 6, az: w.z - oz * 6, shove: true }); run(1); assert.ok(w.glass, 'facing away'); run(0.6, aim); run(0.05, { ...aim, shove: true }); assert.ok(!w.glass);
  for (const [d, down] of [[0.7, true], [1.1, false], [2, false]] as const) assert.equal(sim.floors.brink(w.x - ox * d, w.z - oz * d, ox, oz), down, `looking down from ${d} m`); assert.ok(!sim.floors.brink(w.x - ox * 0.7, w.z - oz * 0.7, -ox, -oz));
});
test('co-op: a player upstairs, on the stairs and falling looks the same to a friend', () => {
  const room = new Room('code', 'key'), wire: { at: number; f: () => void }[] = []; let now = 0; const later = (f: () => void) => wire.push({ at: now + 5, f });
  const bots = [0, 1].map(i => { const o = { rep: null as Replica | null, id: 0, inp: {} as Partial<PlayerInput>, seat: null as any };
    const send = (m: ToServer) => { const s = JSON.stringify(m); later(() => room.message(o.seat, JSON.parse(s))); };
    const link: Link = { close() {}, backlog: () => 0, send: d => later(() => { if (typeof d !== 'string') { o.rep!.receive(d); return; } const m: ToClient = JSON.parse(d); if (m.t === 'start') { o.rep = new Replica(m.seed, m.you, send); o.id = m.you; send({ t: 'ready' }); } else if (m.t === 'full') o.rep!.full(m); }) };
    o.seat = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: i ? undefined : 'key', token: 'token-token-' + i, name: 'P' + i }); return o; });
  room.message(bots[0].seat, { t: 'start', seed: 4 });
  const run = (secs: number, each?: () => void) => { for (let i = Math.round(secs * 60); i > 0; i--) { now++; for (let j = 0; j < wire.length; j++) if (wire[j].at <= now) { wire.splice(j--, 1)[0].f(); } room.tick(); for (const o of bots) if (o.rep?.live) { o.rep.step({ ...emptyInput(), ax: o.rep.me.x, az: o.rep.me.z + 5, ...o.inp }); o.rep.sim.events.length = 0; } each?.(); } };
  run(1); const sim = room.sim!; quiet(sim); sim.dev.god = true; const b = sim.floors.list.find(q => q.floors === 2)!, s = b.stairs[0], f = foot(s), real = (i: number): Player => sim.players.get(bots[i].id)!;
  sim.teleport(real(0), f.x, f.z); sim.teleport(real(1), f.x, f.z); run(1); let worst = 0, wild = 0; const seen = () => bots[1].rep!.sim.players.get(bots[0].id)!; bots[0].inp = walk(s);
  run(2.5, () => { const me = bots[0].rep!.me; worst = Math.max(worst, Math.hypot(bots[0].rep!.err.x, bots[0].rep!.err.z)); const q = seen(); wild = Math.max(wild, sim.floors.gap(q.x, q.z, real(0).x, real(0).z)); assert.ok(Math.abs(me.px - me.x) < 1, 'no jump on screen'); });
  assert.equal(level(real(0).x), 1); assert.equal(level(bots[0].rep!.me.x), 1); assert.equal(level(seen().x), 1); assert.ok(worst < 0.5, `${worst}`); assert.ok(wild < 2.5, `${wild}`);
  bots[0].inp = {}; const v = windowOf(sim, b, 1)!; sim.teleport(real(0), v.w.x - v.ox * 0.8, v.w.z - v.oz * 0.8); run(1); const aim = { ax: v.w.x + v.ox * 4, az: v.w.z + v.oz * 4 }; bots[0].inp = aim; run(0.5); bots[0].inp = { ...aim, vault: true, mx: v.ox, mz: v.oz }; run(0.1); bots[0].inp = aim;
  let a = 0, c = 0; run(3, () => { a = Math.max(a, bots[0].rep!.me.high); c = Math.max(c, seen().high); }); assert.equal(level(real(0).x), 0); assert.equal(level(bots[0].rep!.me.x), 0); assert.ok(a > 2 && c > 1.5, `${a} ${c}`); assert.equal(seen().high, 0);
  // A zombie upstairs and a collapse reach the friend too.
  const r = b.rooms.find(q => q.k === 1)!, z = spawnZombie(sim, 'walker', r.x, r.z, false)!; sim.dev.ghost = true; run(1); const zs = bots[1].rep!.sim.zombies.find(q => q.id === z.id)!; assert.ok(zs, 'sent'); assert.ok(Math.hypot(zs.x - z.x, zs.z - z.z) < 0.6); damageZombie(sim, z, 0, 9999, new Vector3(0, 0, 1), 10, false);
  for (const q of [...sim.st.structures[b.sids[0]].cells]) for (const k of [...sim.st.cells.get(q) ?? []]) if (k && !b.down) sim.st.breakBlock(k, 0, 0, false); run(4); assert.ok(b.down); const far = bots[1].rep!.sim.floors.list[b.id]; assert.ok(far.down && far.stairs[0].gone, 'down for them as well'); const late = new Replica(4, 9, () => {}); late.full(JSON.parse(JSON.stringify((room as any).full()))); assert.ok(late.sim.floors.list[b.id].down && late.sim.floors.list[b.id].stairs[0].gone, 'and for somebody who joins later');
});
