// The mall: one in every world, two map tiles out from the start.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { STRIDE } from '../src/sim/config.ts';
import { flat, level, OFF } from '../src/sim/levels.ts';
import { emptyInput, type Player, type PlayerInput } from '../src/sim/player.ts';
import { PROPS, Sim } from '../src/sim/sim.ts';
import { cellAt, cellX, cellZ, idx } from '../src/sim/structures.ts';
import { mallOf, riverOf, TILE } from '../src/sim/tiles.ts';
import { spawnZombie } from '../src/sim/zombies.ts';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Replica } from '../src/net/replica.ts';
import { Room, type Link, type Seat } from '../src/net/room.ts';

await RAPIER.init();
const world = (seed: number, first: [number, number][] = []) => { const sim = new Sim(seed), m = mallOf(seed); for (const [i, j] of first) sim.addTile(i, j); sim.addTile(m.i, m.j); const b = sim.map.buildings.find(q => q.kind === 'mall')!; return { sim, m, b }; };
const open = (seed = 4) => {
  const w = world(seed), { sim } = w, p = sim.addPlayer(1), quiet = () => { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); };
  const run = (secs: number, i: Partial<PlayerInput> = {}) => { for (let n = Math.max(1, Math.round(secs * 60)); n > 0; n--) sim.step(new Map([[1, { ...emptyInput(), ...i }]])); }; sim.dev.god = true; quiet(); return { ...w, p, run, quiet };
};
const within = (b: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => flat(x) > b.x0 && flat(x) < b.x1 && z > b.z0 && z < b.z1;

test('every world has one mall, far from the start and off the river', () => {
  const at = new Set<string>(); for (let seed = 1; seed <= 400; seed++) { const m = mallOf(seed); assert.equal(Math.max(Math.abs(m.i), Math.abs(m.j)), 2); assert.ok(!riverOf(seed, m.i)); assert.ok(Math.hypot(m.x, m.z) > 700); assert.ok(Math.abs(m.x - m.i * TILE) + m.hx < 250 && Math.abs(m.z - m.j * TILE) + m.hz < 250, 'inside its tile'); at.add(m.i + ',' + m.j); }
  assert.ok(at.size > 8, `it could be anywhere: ${at.size} places`);
});

test('the mall stands clear of everything else, beside the road, whatever was built before it', () => {
  for (const seed of [1, 4, 7, 99]) {
    const { sim, b, m } = world(seed); assert.ok(b, `world ${seed}`); assert.equal(sim.map.buildings.filter(q => q.kind === 'mall').length, 1); assert.equal(sim.map.pois.filter(q => q.kind === 'mall' && q.special && !q.known).length, 1);
    for (const o of sim.map.buildings) assert.ok(o === b || o.x0 >= m.x + m.hx || m.x - m.hx >= o.x1 || o.z0 >= m.z + m.hz || m.z - m.hz >= o.z1, `on its land: a ${o.kind}, world ${seed}`);
    for (const t of [...sim.map.trees, ...sim.map.rocks]) assert.ok(t.x < b.x0 || t.x > b.x1 || t.z < b.z0 || t.z > b.z1, `a tree inside, world ${seed}`);
    for (const r of sim.map.roads) if (r.paved) for (const q of r.pts) assert.ok(q.x < b.x0 - 3 || q.x > b.x1 + 3 || q.z < b.z0 - 3 || q.z > b.z1 + 3, `a road through it, world ${seed}`);
    const cars = sim.tanks.filter(t => t.car && Math.abs(t.x - m.x) < m.hx && Math.abs(t.z - m.z) < m.hz).length; assert.ok(cars > 20, `${cars} cars parked`);
    const again = world(seed, [[m.i, m.j - 1 || 1], [m.i + 1, m.j]]); assert.deepEqual(again.b.plan!.sheets, b.plan!.sheets); assert.deepEqual([again.b.x0, again.b.z0], [b.x0, b.z0]);
  }
});

test('mall: every shop and everything to search can be reached on both floors', () => {
  for (const seed of [1, 4, 7, 99]) {
    const { sim, b } = world(seed), block = new Set(sim.st.solid);
    for (const c of sim.stream.chunks.values()) for (const o of c.props) if (PROPS[o.kind].hold) { const h = PROPS[o.kind].h, yaw = 2 * Math.atan2(o.q.y, o.q.w), s = Math.sin(yaw), k = Math.cos(yaw); for (let u = -h[0] + 0.1; u < h[0] - 0.05; u += 0.1) for (let v = -h[2] + 0.1; v < h[2] - 0.05; v += 0.1) block.add(cellAt(o.x + u * k + v * s, o.z - u * s + v * k)); }
    b.plan!.sheets.forEach((sheet, k) => {
      const wall = (c: number) => block.has(c) || (k > 0 && !sim.floors.floorAt(cellX(c), cellZ(c)) && !sim.floors.lane.has(c)) || (sim.st.cells.has(c) && !sim.st.doorAt.has(c) && sim.st.cells.get(c)!.slice(0, 2).some(Boolean)), inside = (c: number) => within(b, cellX(c), cellZ(c)) && level(cellX(c)) === k;
      const well = sheet.rooms.find(r => r.role === 'stairs')!, from = idx((well.x0 + well.x1) >> 1, (well.z0 + well.z1) >> 1) + k * OFF * 2, seen = new Set([from]), q = [from]; for (const c of q) for (const d of [1, -1, STRIDE, -STRIDE]) if (!seen.has(c + d) && inside(c + d) && !wall(c + d)) { seen.add(c + d); q.push(c + d); }
      for (const r of sheet.rooms) { let n = 0, all = 0; for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) { all++; if (seen.has(idx(x, z) + k * OFF * 2)) n++; } assert.ok(n > all * 0.3, `${r.role} on storey ${k}, world ${seed}: ${n} of ${all}`); }
      let boxes = 0, far = 0; for (const c of sim.containers) if (inside(cellAt(c.x, c.z))) { boxes++; let ok = false; for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (seen.has(cellAt(c.x + u / 2, c.z + v / 2))) ok = true; if (!ok) far++; }
      assert.ok(boxes > 120, `${boxes} on storey ${k}`); assert.ok(far <= 2, `${far} of ${boxes} out of reach on storey ${k}, world ${seed}`);
    });
    let zeds = 0, full = 0, boxes = 0; for (const c of sim.stream.chunks.values()) zeds += c.pop.filter(z => within(b, z.x, z.z)).length; for (const c of sim.containers) if (within(b, c.x, c.z)) { boxes++; if (c.items.length) full++; } assert.ok(zeds > 75, `${zeds} zombies`); assert.ok(full > 90 && full < boxes * 0.5, `${full} of ${boxes} hold something`);
  }
});

test('mall: escalators and stairwells can all be climbed, one of them to the roof', () => {
  for (const seed of [4, 7]) {
    const { sim, p, run, quiet } = open(seed), b = sim.floors.list.find(q => q.kind === 'mall')!; assert.equal(b.top, 2); assert.equal(b.stairs.length, 7); assert.equal(b.stairs.filter(s => s.plan.free).length, 4);
    for (const s of b.stairs) {
      const v = (s.lo + s.hi) / 2, a = s.at - s.dir * 0.6; sim.teleport(p, (s.axis === 'x' ? a : v) + s.k * OFF, s.axis === 'x' ? v : a); quiet(); let up = false; const m = { mx: s.axis === 'x' ? s.dir : 0, mz: s.axis === 'z' ? s.dir : 0 };
      for (const sign of [1, -1]) { if (up) break; for (let i = 0; i < 300 && !up; i++) { run(1 / 60, { mx: m.mx * sign, mz: m.mz * sign }); up = level(p.x) === s.k + 1; } } assert.ok(up, `${s.plan.free ? 'escalator' : 'stairs'} from storey ${s.k}, world ${seed}`);
    }
  }
});

test('mall: the opening upstairs has a rail, and past it you and the dead fall into the hall', () => {
  const { sim, b, p, run, quiet } = open(), T = sim.floors.list.find(q => q.kind === 'mall')!; const [v] = b.plan!.sheets[1].voids!, x = (v.x0 + v.x1 + 1) / 4, z = (v.z0 + v.z1 + 1) / 4; assert.ok(!sim.floors.floorAt(x + OFF, z)); const before = T.left.slice();
  const wide = v.x1 - v.x0 < v.z1 - v.z0, side = wide ? { x: v.x0 / 2 - 1.4, z } : { x, z: v.z0 / 2 - 1.4 }; sim.teleport(p, side.x + OFF, side.z); quiet(); for (const q of [...sim.props]) sim.removeProp(q); run(1.5, wide ? { mx: 1 } : { mz: 1 }); run(0.1, wide ? { mx: -1 } : { mz: -1 }); assert.equal(level(p.x), 1, 'the rail holds you');
  const dead = spawnZombie(sim, 'walker', x + OFF, z, false); run(1.5); assert.equal(level(dead.x), 0, 'the dead fall'); sim.dev.god = false; p.hp = 100; p.x = x + OFF; p.z = z; p.body.setTranslation({ x: p.x, y: 0.9, z }, true); quiet(); run(1.5); assert.equal(level(p.x), 0); assert.ok(p.hp <= 100 && p.alive); assert.deepEqual(T.left, before, 'the floor stays up');
});

test('mall: shops can be shut from inside, and a flyer says where it is', () => {
  const { sim, b, m, p, run, quiet } = open(), rolls = sim.st.doors.filter(d => d.roll && within(b, d.hx, d.hz)); assert.ok(rolls.length >= 14, `${rolls.length} shutters`); assert.ok(rolls.some(d => d.target) && rolls.some(d => !d.target && !d.boards)); 
  const d = rolls.find(q => q.target)!, e = d.cells[d.cells.length - 1], x = (cellX(d.cells[0]) + cellX(e)) / 2, z = (cellZ(d.cells[0]) + cellZ(e)) / 2, ax = d.axis === 'x'; sim.teleport(p, x + (ax ? 0 : 1.5), z + (ax ? 1.5 : 0)); quiet(); for (const q of [...sim.props]) sim.removeProp(q); sim.st.toggleDoor(d, p.x, p.z); run(1.5); assert.equal(d.open, 0); assert.ok(sim.nav.cost.at(d.cells[2]) > 5);
  const s = new Sim(4), q = s.addPlayer(1), M = () => s.atlas.marks.filter(o => o.name === 'Northern Lights Mall'); let n = 0; for (const c of s.containers) { s.atlas.searched(c.id); n++; if (M().length) break; } assert.ok(n < s.containers.length, 'some box had one'); assert.equal(M().length, 1); assert.ok(Math.hypot(M()[0].x - m.x, M()[0].z - m.z) < 1); s.atlas.flyer(q); assert.equal(M().length, 1, 'only one mark'); assert.ok(s.events.some(o => o.t === 'msg' && /Mall, [\d]+ m/.test(o.text)));
});

test('dev buttons: every part of the mall, from anywhere', () => {
  const sim = new Sim(4), p = sim.addPlayer(1), dev = (a: string, b?: number) => sim.step(new Map([[1, { ...emptyInput(), cmds: [{ c: 'dev', op: 'place', a, b }] as never }]])); sim.dev.god = sim.dev.ghost = true; dev('mall:mallhall', 1); const b = sim.map.buildings.find(q => q.kind === 'mall')!; assert.ok(b && within(b, p.x, p.z));
  for (const [a, k] of [['mallentry', 0], ['escalator', 0], ['railing', 1], ['foodcourt', 1], ['market', 0], ['diy', 0], ['depart', 1], ['hunting', 1], ['nailed', 1], ['heldshop', 1], ['cinema', 1], ['security', 0], ['loading', 0], ['stairs', 0], ['roof', 2]] as [string, number][]) { sim.teleport(p, 0, 0); dev(`mall:${a}`, 1); assert.ok(within(b, p.x, p.z), a); assert.equal(level(p.x), k, a); }
  for (const a of ['clothes', 'electronics', 'chemist']) { sim.teleport(p, 0, 0); dev(`mall:${a}`, 1); assert.ok(within(b, p.x, p.z), a); }
});

test('mall together: one player is sent there, and everybody has the same building', () => {
  const room = new Room('code', 'key'), wire: { at: number; f: () => void }[] = [], bots: { seat: Seat; rep: Replica; input: Partial<PlayerInput> }[] = []; let now = 0;
  const run = (secs: number) => { for (let i = Math.round(secs * 60); i > 0; i--) { now++; const due = wire.filter(w => w.at <= now); for (const w of due) wire.splice(wire.indexOf(w), 1); for (const w of due) w.f(); room.tick(); for (const b of bots) if (b.rep?.live) { b.rep.step({ ...emptyInput(), ax: b.rep.me.x, az: b.rep.me.z + 5, ...b.input }); b.input.cmds = undefined; b.rep.sim.events.length = 0; } } };
  const join = (name: string) => { const b = { input: {} } as (typeof bots)[0], send = (m: ToServer) => { const s = JSON.stringify(m); wire.push({ at: now + 6, f: () => room.message(b.seat, JSON.parse(s)) }); };
    const link = { close() {}, backlog: () => 0, send: (d: unknown) => wire.push({ at: now + 6, f: () => { if (typeof d !== 'string') return b.rep.receive(d as Uint8Array); const m: ToClient = JSON.parse(d); if (m.t === 'start') { b.rep = new Replica(m.seed, m.you, send); send({ t: 'ready' }); } else if (m.t === 'full') b.rep.full(m); } }) } as unknown as Link;
    b.seat = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: bots.length ? undefined : 'key', token: name + '-token', name })!; bots.push(b); return b; };
  const a = join('Ann'), o = join('Bob'); room.message(a.seat, { t: 'start', seed: 4 }); run(1.5); const sim = room.sim!; sim.dev.god = sim.dev.ghost = true; sim.dev.clock = 0;
  a.input = { cmds: [{ c: 'dev', op: 'place', a: 'mall:railing', b: 1 }] as never }; run(3); const late = join('Cyd'); run(2); const me = sim.players.get(a.seat.id) as Player, B = sim.map.buildings.find(q => q.kind === 'mall')!; assert.ok(within(B, me.x, me.z) && level(me.x) === 1);
  for (const q of [a, o, late]) { const s = q.rep.sim, c = s.map.buildings.find(k => k.kind === 'mall')!; assert.ok(c, 'has a mall'); assert.deepEqual(c.plan!.sheets, B.plan!.sheets); assert.equal(s.containers.length, sim.containers.length); assert.equal(s.st.blocks.length, sim.st.blocks.length); assert.ok(!q.rep.mismatch); }
  assert.ok(Math.hypot(a.rep.me.x - me.x, a.rep.me.z - me.z) < 0.5, 'and she stands in it');
});

test('a crowded mall does not hold the game up', () => {
  const { sim, b, p, run } = open(), l: number[] = []; sim.teleport(p, (b.x0 + b.x1) / 2 + OFF, (b.z0 + b.z1) / 2); for (let i = 0; i < 110; i++) { const s = sim.findSpot(p.x, p.z, 6, 30); if (s) spawnZombie(sim, 'walker', s.x, s.z, false).aware = true; } run(1);
  for (let i = 0; i < 400; i++) { const t = performance.now(); run(1 / 60); l.push(performance.now() - t); } l.sort((x, y) => x - y); console.log(`mall: ${sim.zombies.length} zombies, median tick ${l[200].toFixed(2)} ms, 99% under ${l[396].toFixed(1)} ms`); assert.ok(l[200] < 12, `${l[200]}`);
});
