// Upper storeys: stairs, falling, shooting and seeing between floors, and how zombies get up there.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { Replica } from '../src/net/replica.ts';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Room, type Link } from '../src/net/room.ts';
import type { Stairs, Tall } from '../src/sim/floors.ts';
import { whyNot } from '../src/sim/builds.ts';
import { makeGun, makeItem } from '../src/sim/items.ts';
import { flat, level, OFF, STOREY } from '../src/sim/levels.ts';
import { emptyInput, throwNade, type Player, type PlayerInput } from '../src/sim/player.ts';
import { PROPS, Sim } from '../src/sim/sim.ts';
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
  for (const d of sim.st.doors) d.hp = 1; const f = foot(b.stairs[0]), z = spawnZombie(sim, 'walker', f.x, f.z, true)!; let up = -1;
  for (let i = 0; i < 40 && up < 0; i++) { run(0.5); if (level(z.x) === 1) up = i; } assert.ok(up >= 0, 'upstairs'); for (let i = 0; i < 90 && Math.hypot(z.x - p.x, z.z - p.z) >= 2.2; i++) run(0.5); assert.ok(z.alive && Math.hypot(z.x - p.x, z.z - p.z) < 2.2, `reached you: ${Math.hypot(z.x - p.x, z.z - p.z)}`);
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
  assert.ok(!s.ends.some(c => sim.floors.gates.has(c))); const e = foot(s); sim.teleport(p, e.x, e.z); run(3, walk(s)); assert.equal(level(p.x), 0);
});
test('every staircase can be walked up to, and nothing stands in front of it', () => {
  for (const seed of [2, 5]) { const sim = new Sim(seed); for (const b of sim.floors.list) for (const s of b.stairs) for (const a of [-0.25, -0.75]) for (const v of [s.lo + 0.25, s.hi - 0.25]) { const u = s.at + s.dir * a, c = cellAt((s.axis === 'x' ? u : v) + s.k * OFF, s.axis === 'x' ? v : u); assert.ok(['free', 'door'].includes(sim.st.obstacle(c)), `seed ${seed}: ${b.kind} ${b.x0},${b.z0} floor ${s.k}`); } }
});
test('a knife through the window breaks the glass', () => {
  const { sim, p, b, run } = at(4, 2), { w, ox, oz } = windowOf(sim, b, 1)!; sim.teleport(p, w.x - ox * 0.75, w.z - oz * 0.75); const aim = { ax: w.x + ox * 4, az: w.z + oz * 4 }; assert.ok(p.melee);
  run(0.6, { ax: w.x - ox * 6, az: w.z - oz * 6 }); run(0.05, { ax: w.x - ox * 6, az: w.z - oz * 6, shove: true }); run(1); assert.ok(w.glass, 'facing away'); run(0.6, aim); run(0.05, { ...aim, shove: true }); assert.ok(!w.glass);
});
test('grenades and fire open the floor: you see, shoot and fall through, and grenades drop down', () => {
  const { sim, p, b, run } = at(4, 2); sim.dev.god = sim.dev.ghost = true; const F = sim.floors, r = b.rooms.find(q => q.k === 1)!; assert.ok(!sim.canSee(r.x, 1.2, r.z, r.x - OFF + 0.3, 1.2, r.z));
  sim.explode(r.x, 0.2, r.z, 6.5, 300); run(2); assert.ok(!F.floorAt(r.x, r.z)); assert.ok(!b.down && b.left[1] > b.full[1] * 0.6, `${b.left[1]} of ${b.full[1]}`); assert.ok(sim.canSee(r.x, 1.2, r.z, r.x - OFF + 0.3, 1.2, r.z), 'straight down through it');
  throwNade(sim, 9999, 1, r.x, 0.8, r.z, [0, 0, 0]); run(1); assert.equal(level(sim.nades[0].body.translation().x), 0); sim.nades.length = 0;
  p.x = p.px = r.x; p.z = p.pz = r.z; sim.place(p); run(2); assert.equal(level(p.x), 0, 'you go the same way');
  const t = at(9, 2), h = t.sim.floors.list.find(q => q.kind === 'house' && !q.down)!, q = h.rooms.find(o => o.k === 1)!; t.sim.dev.god = true; t.sim.teleport(t.p, q.x, q.z); t.run(0.2); const was = h.left[1]; t.sim.teleport(t.p, h.x0 - 6, h.z0 - 6); t.sim.fire.splash(q.x, q.z, 1.6); t.run(26); assert.ok(h.left[1] < was, `burnt through: ${h.left[1]} of ${was}`);
});
test('stairs can be broken, barricaded and built again, and zombies have to deal with it', () => {
  const { sim, p, b, run, log } = at(4, 2); sim.dev.god = true; const s = b.stairs[0], F = sim.floors, f = foot(s), aim = foot(s, 6), use = { ax: aim.x, az: aim.z, use: true }; p.inv.push(makeItem('plank', 10), makeItem('plank', 10), makeItem('nails', 60));
  const back = foot(s, -1), put = () => { sim.teleport(p, back.x, back.z); p.x = p.px = back.x; p.z = p.pz = back.z; sim.place(p); };
  const up = () => { run(0.2, { ax: aim.x, az: aim.z }); run(2.5, { ...walk(s), ax: aim.x, az: aim.z }); const k = level(p.x); sim.teleport(p, f.x, f.z); run(0.2, { ax: aim.x, az: aim.z }); return k; };
  assert.equal(up(), 1); put(); run(0.3, { ax: aim.x, az: aim.z }); assert.equal(p.interact?.kind, 'stairs'); run(3, use); run(0.2); assert.ok(s.bars[0].every(c => sim.st.obstacle(c) === 'wall'), 'barricaded');
  put(); run(2, { ...walk(s), ax: aim.x, az: aim.z }); assert.equal(level(p.x), 0, 'nobody walks through it');
  run(0.1, use); run(1.8, { ax: aim.x, az: aim.z }); assert.ok(s.bars[0].every(c => sim.st.obstacle(c) === 'free'), 'and taken down again');
  // Broken with a blade, from the foot.
  p.melee = makeItem('axe'); for (let i = 0; i < 40 && !s.gone; i++) { p.stamina = 100; sim.teleport(p, f.x, f.z); run(0.75, { ax: aim.x, az: aim.z }); run(0.05, { ax: aim.x, az: aim.z, shove: true }); } assert.ok(s.gone); assert.equal(up(), 0, 'no way up');
  sim.ground.length = 0; put(); run(0.3, { ax: aim.x, az: aim.z }); assert.ok(p.interact?.kind === 'stairs' && p.interact.broken); run(4.6, use); assert.ok(!s.gone, 'rebuilt'); assert.equal(up(), 1);
  const t = foot(s, 1.7); sim.explode(t.x, 0.2, t.z, 6.5, 300); assert.ok(s.gone, 'a grenade does it at once'); assert.ok(log.length > 0);
  // A barricade at the foot holds zombies up; they get through in the end.
const h = at(9, 2), g = h.b.stairs[0], G = foot(g, -1), top = foot(g, 5); h.sim.dev.god = true; h.sim.teleport(h.p, top.x + OFF, top.z); for (const c of g.bars[0]) h.sim.st.mend(c); const zs = [0, 1, 2].map(() => spawnZombie(h.sim, 'walker', G.x, G.z, true)!);
  h.run(4); assert.ok(zs.every(z => level(z.x) === 0), 'held up'); for (let i = 0; i < 70 && !zs.some(z => level(z.x) === 1); i++) h.run(1); assert.ok(zs.some(z => level(z.x) === 1), 'but not for ever');
});
test('flat roofs: up the last stairs into the open, with a low wall round it, and floodlights reach the street', () => {
  const sim = new Sim(4), p = sim.addPlayer(1); quiet(sim); sim.dev.god = true; const b = sim.floors.list.find(q => q.roof)!; assert.ok(b); assert.equal(b.top, b.floors); const s = b.stairs.find(q => q.k === b.top - 1)!, k = b.top, e = foot(s), run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < secs * 60; i++) sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 8, ...inp }]])); };
  sim.teleport(p, e.x + (k - 1) * OFF, e.z); quiet(sim); run(3, walk(s)); assert.equal(level(p.x), k); assert.ok(!sim.indoors(p.x, p.z)); const mx = (b.x0 + b.x1) / 2 + k * OFF; sim.teleport(p, mx, b.z1 - 2); run(4, { mz: 1 }); assert.equal(level(p.x), k, 'the wall keeps you on'); assert.ok(sim.floors.ledge(p.x, p.z, 0, 1));
  assert.ok(sim.canSee(p.x, 1.6, p.z, flat(p.x), 1.2, b.z1 + 9), 'down to the street'); assert.ok(!sim.canSee(mx, 1.2, (b.z0 + b.z1) / 2, mx - OFF, 1.2, (b.z0 + b.z1) / 2), 'not through the roof');
  const g = sim.builds.add('generator', mx, b.z1 - 3, 0), l = sim.builds.add('flood', mx, b.z1 - 0.75, 0); g.fuel = 99; g.on = true; assert.ok(sim.builds.source(l)); assert.ok(sim.builds.lit(flat(mx), b.z1 + 9)); assert.ok(!sim.builds.lit(flat(mx), b.z0 - 9));
  const out = sim.floors.hang(cellAt(p.x, p.z), 2); assert.equal(out ? Math.round(out.h / STOREY) : k, k);
});
test('three-floor buildings have a fire escape: up the outside, in at the doors, and it can be blown off', () => {
  const { sim, p, b, run } = at(4, 3); sim.dev.god = true; assert.equal(b.escape.length, 2);
  for (const s of b.escape) { const f = foot(s); sim.teleport(p, f.x + s.k * OFF, f.z); if (s.k) { p.x = p.px = f.x + OFF; p.z = p.pz = f.z; sim.place(p); } run(0.2); let last = sim.floors.height(p.x, p.z); for (let i = 0; i < 260 && !(level(p.x) === s.k + 1 && !sim.floors.lane.has(cellAt(p.x, p.z))); i++) { run(1 / 60, walk(s)); const h = sim.floors.height(p.x, p.z); assert.ok(Math.abs(h - last) < 0.15, `smooth: ${last} to ${h}`); last = h; } assert.equal(level(p.x), s.k + 1); assert.equal(p.high, 0); run(1.5, { mx: walk(s).mx ? 0 : 1, mz: walk(s).mz ? 0 : 1 }); run(1.5, { mx: walk(s).mx ? 0 : -1, mz: walk(s).mz ? 0 : -1 }); assert.equal(level(p.x), s.k + 1, 'the rail holds'); }
  // Everything inside can be reached from the street by the fire escape alone.
  for (const s of b.stairs) sim.floors.hurt(s, 1e9); const e = foot(b.escape[0], 0.25), q = [cellAt(e.x, e.z)], seen = new Set(q); for (const c of q) for (const n of [c + 1, c - 1, c + STRIDE, c - STRIDE, ...sim.floors.gates.get(c) ?? []]) { if (seen.has(n) || sim.floors.whose(cellX(n), cellZ(n)) !== b || !['free', 'door'].includes(sim.st.obstacle(n)) || !sim.nav.cost.at(n)) continue; seen.add(n); q.push(n); }
  for (const k of [1, 2]) assert.ok(b.rooms.filter(r => r.k === k).some(r => [...seen].some(c => Math.hypot(cellX(c) - r.x, cellZ(c) - r.z) < 1.5)), `floor ${k}`);
  const m = foot(b.escape[0], 1.7); sim.explode(m.x, 0.2, m.z, 9, 420); assert.ok(b.escape[0].gone); run(0.2); sim.floors.collapse(sim.st.structures[b.sids[0]]); run(6); assert.ok(b.escape.every(s => s.shed), 'nothing left hanging in the air');
});
test('a rope from a window: down it without a scratch, back up, let go and you fall, and take it with you', () => {
  const { sim, p, b, run } = at(4, 2), { w, ox, oz } = windowOf(sim, b, 1)!, aim = { ax: w.x + ox * 4, az: w.z + oz * 4 }; p.inv.push(makeItem('rope')); const rope = p.inv.at(-1)!; sim.teleport(p, w.x - ox * 0.75, w.z - oz * 0.75); p.x = p.px = w.x - ox * 0.75; p.z = p.pz = w.z - oz * 0.75; sim.place(p); run(0.3, aim);
  const no = whyNot(sim, p, 'rope', p.x + ox, p.z + oz, 0); assert.equal(no, null); assert.ok(whyNot(sim, p, 'rope', p.x - ox, p.z - oz, 0)); run(0.02, { ...aim, cmds: [{ c: 'place', uid: rope.uid, x: p.x + ox, z: p.z + oz, turn: 0 }] }); run(2, aim); const u = [...sim.builds.list.values()].find(q => q.kind === 'rope')!; assert.ok(u); assert.ok(!p.inv.includes(rope));
  assert.equal(p.interact?.kind, 'rope'); run(0.1, { ...aim, use: true }); run(0.1, aim); assert.ok(p.rope < 0 && p.high > 2); run(2.5, aim); assert.equal(level(p.x), 0); assert.equal(p.rope, 0); assert.equal(p.hp, 100, 'not a scratch');
  const back = { ax: flat(w.x) - ox, az: w.z - oz }; run(0.4, back); assert.ok(p.interact?.kind === 'rope' && p.interact.up); run(0.05, { ...back, use: true }); run(3.5, back); assert.equal(level(p.x), 1); assert.equal(p.hp, 100);
  run(0.3, aim); run(0.1, { ...aim, use: true }); run(0.2, aim); run(0.05, { ...aim, vault: true }); run(1.5, aim); assert.equal(level(p.x), 0); assert.ok(p.hp < 100, 'letting go'); assert.equal(p.rope, 0);
});
test('co-op: broken and rebuilt stairs, barricades, ropes and holes are the same for everyone, and for whoever joins late', () => {
  const a = at(4, 2), room = { sim: a.sim }; a.sim.autoTiles = false; const rep = new Replica(4, 9, () => {}), F = a.sim.floors, G = rep.sim.floors, b = a.b, s = b.stairs[0], r = b.rooms.find(q => q.k === 1)!, far = G.list[b.id]; assert.ok(room);
  for (const t of a.sim.tiles.slice(1)) (rep as any).tile(t.i, t.j, t.c); for (const c of a.sim.stream.chunks.values()) c.pop = [];
  const same = (o: Replica, what: string) => { for (const q of [a.sim, o.sim]) for (const t of q.props) q.wrecks.free(t); /* furniture blocks paths only where zombies are run */ const H = o.sim.floors; assert.deepEqual([...H.fallen].sort(), [...F.fallen].sort(), what); F.list.forEach((q, i) => { assert.deepEqual(H.list[i].stairs.map(t => t.gone), q.stairs.map(t => t.gone), what); assert.deepEqual(H.list[i].escape.map(t => [t.gone, t.shed]), q.escape.map(t => [t.gone, t.shed]), what); }); for (const c of F.bars.keys()) assert.equal(o.sim.st.obstacle(c), a.sim.st.obstacle(c), what); assert.equal(H.ground.size, F.ground.size, what); assert.equal(o.sim.st.solid.size, a.sim.st.solid.size, what); assert.equal(H.gates.size, F.gates.size, what); for (const q of F.list) for (const t of [...q.stairs, ...q.escape]) for (const c of t.solid) for (const d of [0, 1, -1, STRIDE, -STRIDE]) { assert.equal(o.sim.nav.cost.at(c + d), a.sim.nav.cost.at(c + d), `${what}: paths`); assert.equal(a.sim.nav.cost.at(c + d), Math.trunc((a.sim.nav as any).calc(c + d)), `${what}: priced`); } };
  const sync = () => { for (const c of a.sim.containers) if (c.gone && !rep.sim.containers[c.id].gone) rep.sim.removeContainer(rep.sim.containers[c.id]); G.lose(F.moved.splice(0)); G.turn(F.turned.splice(0)); }; same(rep, 'to begin with'); F.hurt(s, 1e9); sync(); assert.ok(far.stairs[0].gone); same(rep, 'broken'); F.mend(s); sync(); same(rep, 'rebuilt'); F.cave(r.x, r.z, 1.2); a.run(1.5); sync(); same(rep, 'a hole'); const e = F.list.find(q => q.escape.length)!.escape[0]; F.hurt(e, 1e9); sync(); same(rep, 'a fire escape');
  const other = F.list.find(q => q !== b && !q.stairs[0].gone)!.stairs[0]; for (const c of other.bars[0]) a.sim.st.mend(c); const link: Link = { close() {}, backlog: () => 0, send() {} }, R = new Room('code', 'key'); const seat = R.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: 'key', token: 'token-token-0', name: 'P' })!; R.message(seat, { t: 'start', seed: 4 }); (R as any).sim = a.sim;
  const late = new Replica(4, 9, () => {}); late.full(JSON.parse(JSON.stringify((R as any).full()))); assert.ok(!late.mismatch); same(late, 'joining late');
});
/** Two players joined to a server over a line with some lag. */
function pair() {
  const room = new Room('code', 'key'), wire: { at: number; f: () => void }[] = []; let now = 0; const later = (f: () => void) => wire.push({ at: now + 5, f });
  const bots = [0, 1].map(i => { const o = { rep: null as Replica | null, id: 0, inp: {} as Partial<PlayerInput>, seat: null as any };
    const send = (m: ToServer) => { const s = JSON.stringify(m); later(() => room.message(o.seat, JSON.parse(s))); };
    const link: Link = { close() {}, backlog: () => 0, send: d => later(() => { if (typeof d !== 'string') { o.rep!.receive(d); return; } const m: ToClient = JSON.parse(d); if (m.t === 'start') { o.rep = new Replica(m.seed, m.you, send); o.id = m.you; send({ t: 'ready' }); } else if (m.t === 'full') o.rep!.full(m); }) };
    o.seat = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: i ? undefined : 'key', token: 'token-token-' + i, name: 'P' + i }); return o; });
  room.message(bots[0].seat, { t: 'start', seed: 4 });
  const run = (secs: number, each?: () => void) => { for (let i = Math.round(secs * 60); i > 0; i--) { now++; for (let j = 0; j < wire.length; j++) if (wire[j].at <= now) { wire.splice(j--, 1)[0].f(); } room.tick(); for (const o of bots) if (o.rep?.live) { o.rep.step({ ...emptyInput(), ax: o.rep.me.x, az: o.rep.me.z + 5, ...o.inp }); o.rep.sim.events.length = 0; } each?.(); } };
  return { room, bots, run };
}
test('co-op: a player upstairs, on the stairs and falling looks the same to a friend', () => {
  const { room, bots, run } = pair();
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
test('co-op: a rope looks the same to the one on it and to a friend, and one built barricade is there for both', () => {
  const { room, bots, run } = pair(); run(1); const sim = room.sim!; quiet(sim); sim.dev.god = true; const b = sim.floors.list.find(q => q.floors === 2)!, { w, ox, oz } = windowOf(sim, b, 1)!, me = sim.players.get(bots[0].id)!, aim = { ax: w.x + ox * 4, az: w.z + oz * 4 };
  sim.teleport(sim.players.get(bots[1].id)!, flat(w.x) + ox * 4, w.z + oz * 4); sim.teleport(me, w.x - ox * 0.75, w.z - oz * 0.75); me.x = me.px = w.x - ox * 0.75; me.z = me.pz = w.z - oz * 0.75; sim.place(me); me.inv.push(makeItem('rope')); bots[0].inp = aim; run(1);
  bots[0].inp = { ...aim, cmds: [{ c: 'place', uid: me.inv.at(-1)!.uid, x: me.x + ox, z: me.z + oz, turn: 0 }] }; run(1 / 60); bots[0].inp = aim; run(2); assert.ok(bots.every(o => [...o.rep!.sim.builds.list.values()].some(q => q.kind === 'rope')), 'both see it');
  const seen = () => bots[1].rep!.sim.players.get(bots[0].id)!; let worst = 0, mine = 0, his = 0; bots[0].inp = { ...aim, use: true }; run(0.1); bots[0].inp = aim;
  run(2.5, () => { const q = bots[0].rep!; worst = Math.max(worst, Math.hypot(q.err.x, q.err.z)); mine = Math.max(mine, q.me.high); his = Math.max(his, seen().high); }); assert.equal(level(me.x), 0); assert.equal(me.hp, 100); assert.equal(level(bots[0].rep!.me.x), 0); assert.equal(bots[0].rep!.me.rope, 0); assert.ok(mine > 2 && his > 1.5, `${mine} ${his}`); assert.ok(worst < 0.6, `${worst}`);
  const back = { ax: flat(w.x) - ox, az: w.z - oz }; bots[0].inp = back; run(0.6); bots[0].inp = { ...back, use: true }; run(0.05); bots[0].inp = back; run(3.5); assert.equal(level(me.x), 1, 'back up'); assert.equal(level(bots[0].rep!.me.x), 1); assert.equal(level(seen().x), 1);
  const s = b.stairs[0]; for (const c of s.bars[0]) sim.st.mend(c); run(0.5); for (const o of bots) assert.ok(s.bars[0].every(c => o.rep!.sim.st.obstacle(c) === 'wall')); sim.floors.hurt(s, 1e9); run(0.5); for (const o of bots) assert.ok(o.rep!.sim.floors.list[sim.floors.list.indexOf(b)].stairs[0].gone);
});
test('every flight of stairs carries you all the way up', () => {
  for (const seed of [3, 10]) { const { sim, p } = at(seed, 2); sim.dev.god = sim.dev.ghost = true; sim.autoTiles = false; // these two worlds have walls close behind the top step
    for (const b of sim.floors.list) for (const s of [...b.stairs, ...b.escape]) for (const o of [-0.18, 0.18]) {
      const f = foot(s); p.x = p.px = f.x + s.k * OFF + (s.axis === 'z' ? o : 0); p.z = p.pz = f.z + (s.axis === 'x' ? o : 0); p.vx = p.vz = 0; sim.place(p);
      for (let i = 0; i < 170 && level(p.x) === s.k; i++) sim.step(new Map([[1, { ...emptyInput(), ax: p.x + (s.axis === 'x' ? s.dir * 5 : 0), az: p.z + (s.axis === 'z' ? s.dir * 5 : 0), ...walk(s) }]]));
      assert.equal(level(p.x), s.k + 1, `seed ${seed}: ${b.kind} ${b.x0},${b.z0} from floor ${s.k}`);
    } }
});
test('furniture never closes off the way to the stairs', () => {
  for (const seed of [1, 4, 5, 8]) { const sim = new Sim(seed), F = sim.floors; // each of these had a building shut by its own furniture
    for (const b of F.list) {
      const box: { x: number; z: number; h: number }[] = []; for (const c of sim.stream.chunks.values()) for (const o of c.props) if (o.x > b.x0 && o.x < b.x1 && o.z > b.z0 && o.z < b.z1) box.push({ x: o.x, z: o.z, h: Math.max(PROPS[o.kind].h[0], PROPS[o.kind].h[2]) });
      const open = (x: number, z: number) => [-0.25, 0.25].every(i => [-0.25, 0.25].every(j => ['free', 'door'].includes(sim.st.obstacle(cellAt(x + i, z + j))))) && !box.some(o => Math.abs(o.x - x) < o.h + 0.27 && Math.abs(o.z - z) < o.h + 0.27);
      const s = b.stairs[0], f = foot(s, -0.75), q = [[Math.round(f.x * 2) / 2, Math.round(f.z * 2) / 2]], seen = new Set([q[0].join()]); let out = false;
      for (const [x, z] of q) { if (x < b.x0 - 0.6 || x > b.x1 + 0.6 || z < b.z0 - 0.6 || z > b.z1 + 0.6) { out = true; break; } for (const [i, j] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) { const k = [x + i, z + j]; if (!seen.has(k.join()) && open(k[0], k[1])) { seen.add(k.join()); q.push(k); } } }
      assert.ok(out, `seed ${seed}: ${b.kind} ${b.x0},${b.z0}`);
    } }
});
test('a piece of floor with nothing under it falls', () => {
  const { sim, p, b, run } = at(4, 2), F = sim.floors; sim.dev.god = true; for (const q of F.list) for (let k = 1; k <= q.top; k++) (F as any).adrift(q, k); assert.equal((F as any).due.size, 0, 'nothing is loose in a new building');
  const x = (b.x0 + b.x1) / 2 + OFF, z = (b.z0 + b.z1) / 2; p.x = p.px = x; p.z = p.pz = z; sim.place(p); const ring: number[] = [];
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) { const d = Math.max(Math.abs(i), Math.abs(j)); if (d > 3 && F.tallAt(x + i / 2, z + j / 2) === b) ring.push(F.panelAt(x + i / 2, z + j / 2)); }
  // Take the walls below the middle away too, so that it hangs on nothing.
  for (const c of sim.st.structures[b.sids[0]].cells) if (Math.max(Math.abs(cellX(c) + OFF - x), Math.abs(cellZ(c) - z)) < 2.6) for (const q of [...sim.st.cells.get(c) ?? []]) if (q) sim.st.breakBlock(q, 0, 0, true);
  F.lose([...new Set(ring)]); run(2); assert.ok(!F.floorAt(x, z)); assert.equal(level(p.x), 0); assert.ok(!b.down, 'the rest still stands');
});
test('a molotov thrown off a roof bursts down in the street, where you aimed', () => {
  const { sim, p, b, run, log } = at(4, 2); assert.ok(b.roof); sim.dev.god = true; const x = b.x1 - 1.1 + b.top * OFF, z = (b.z0 + b.z1) / 2;
  for (const ay of [1.3, 0.08 - b.top * STOREY]) { // aiming level, and at the ground
    p.x = p.px = x; p.z = p.pz = z; sim.place(p); p.inv = [makeItem('molotov')]; const aim = { ax: x + 8, az: z, ay }; run(1, aim); log.length = 0; run(1 / 60, { ...aim, cmds: [{ c: 'molotov' }] }); run(3, aim);
    const e = log.find(q => q.t === 'break' && q.mat === 'glass'); assert.ok(e); assert.equal(level(e.x), 0); assert.ok(Math.hypot(flat(e.x) - flat(x) - 8, e.z - z) < 1, `${flat(e.x) - flat(x)}`); assert.ok([...sim.fire.flames.keys()].some(c => level(cellX(c)) === 0));
  }
});
test('shots from an upstairs window and a roof go where the crosshair is', () => {
  const { sim, p, b, run, log } = at(4, 2), { w, ox, oz } = windowOf(sim, b, 1)!; sim.dev.god = true; const g = p.guns[p.cur]!; const from = [[w.x - ox * 0.75, w.z - oz * 0.75, 1], [b.x1 - 0.95 + b.top * OFF, (b.z0 + b.z1) / 2, b.top]];
  for (const [x, z, k] of from) for (const d of [2.5, 5]) for (const s of [0, 1.2]) {
    const dx = k === b.top ? 1 : ox, dz = k === b.top ? 0 : oz, tx = x + dx * (d + 0.75) + dz * s, tz = z + dz * (d + 0.75) + dx * s, aim = { ax: tx, az: tz, ay: 0.08 - k * STOREY, ads: true };
    p.x = p.px = x; p.z = p.pz = z; sim.place(p); g.mag = 9; g.chamber = true; run(1.5, aim); log.length = 0; run(1 / 60, { ...aim, fire: true }); run(0.3, aim);
    const e = log.find(q => q.t === 'impact' && !level(q.x) && q.y < 0.1); assert.ok(e, `${k}: reaches the street`); assert.ok(Math.hypot(e.x - flat(tx), e.z - tz) < 0.3, `${k}: ${(e.x - flat(tx)).toFixed(2)}, ${(e.z - tz).toFixed(2)}`);
  }
});
test('a workbench can stand on a roof, and defences go up round it', () => {
  const { sim, p, b, run } = at(4, 2); const x = (b.x0 + b.x1) / 2 + b.top * OFF, z = (b.z0 + b.z1) / 2; sim.teleport(p, x, z); run(0.1); p.inv = [makeItem('benchkit'), makeItem('sandbag', 4)]; let at0: number[] | null = null;
  for (const [i, j] of [[1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]]) if (!at0 && !whyNot(sim, p, 'benchkit', p.x + i, p.z + j, 0)) at0 = [i, j]; assert.ok(at0); const bags = whyNot(sim, p, 'sandbag', p.x - at0[0], p.z - at0[1], 0); assert.ok(bags && /workbench/.test(bags));
  run(1 / 60, { cmds: [{ c: 'place', uid: p.inv[0].uid, x: p.x + at0[0], z: p.z + at0[1], turn: 0 }] }); run(8); assert.ok(sim.containers.some(c => c.kind === 'bench' && !c.gone && level(c.x) === b.top)); assert.ok(!/workbench/.test(whyNot(sim, p, 'sandbag', p.x - at0[0], p.z - at0[1], 0) ?? ''));
  assert.match(whyNot(sim, p, 'benchkit', b.x0 - 3, b.z0 - 3, 0)!, /./);
});
