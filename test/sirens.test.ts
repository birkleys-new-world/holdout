// Air raid sirens: hung on real buildings, the mission's control box against a wall, and a dusk warning that always carries.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { MISSION, MISSIONS } from '../src/sim/missions.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { carries, intact, nearestSiren, SIREN_KINDS, sirens } from '../src/sim/sirens.ts';

await RAPIER.init();
MISSION.on = true; // off in the game (missions.ts)

const sim = new Sim(4), p = sim.addPlayer(1), M = sim.missions, log: any[] = []; sim.autoTiles = false; sim.day = 5; sim.phaseT = 1e5; sim.dev.god = true; sim.dev.ghost = true;
const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x + 5, az: p.z, ...inp }]])); log.push(...sim.events); sim.events.length = 0; } };
const spots = (s: Sim) => sirens(s).map(q => [q.b.kind, q.x, q.y, q.z, q.yaw, q.cell]);

test('horns hang on civic buildings, the same in every copy, and finding them rolls none of the world’s dice', () => {
  const dice = sim.rng.s, list = sirens(sim); assert.ok(list.length, 'some'); assert.equal(sim.rng.s, dice);
  for (const s of list) { assert.ok(SIREN_KINDS.includes(s.b.kind)); assert.ok(s.y >= 2.6 && intact(sim, s), `${s.b.kind} ${s.y}`); }
  assert.deepEqual(spots(new Sim(4, undefined, 'client')), spots(sim), 'a client hangs them in the same places');
  const n = list.length, had = sim.map.buildings.length; sim.addTile(1, 0); assert.ok(sim.map.buildings.length > had); assert.ok(sirens(sim).length >= n, 'new tiles bring theirs'); assert.equal(sirens(sim).length, sim.map.buildings.filter(b => SIREN_KINDS.includes(b.kind)).length);
});

test('the dusk siren comes from the nearest one still standing, and never drops out', () => {
  const s = sirens(sim)[0]; assert.equal(nearestSiren(sim, s.x, s.z), s);
  const wall = sim.st.plan.get(s.cell)!; for (const b of wall) b.alive = false; assert.ok(!intact(sim, s)); assert.notEqual(nearestSiren(sim, s.x, s.z), s); for (const b of wall) b.alive = true;
  let last = Infinity; for (const d of [0, 50, 200, 450, 700]) { const v = carries(d).vol; assert.ok(v <= last && v >= 0.24, `${d}: ${v}`); last = v; }
  assert.ok(carries(200).vol > 0.35, 'clear across town'); for (const d of [701, 5000, null]) assert.ok(carries(d).distant && carries(d).vol > 0.2);
});

test('the mission: a box against a siren building, clear of doors and windows, worked from outside', () => {
  assert.ok(M.force('siren')); const m = M.cur!; assert.ok(m.wall, 'on a building');
  const out = { x: Math.sin(m.yaw), z: Math.cos(m.yaw) }, at = (d: number) => ({ x: m.x + out.x * d, z: m.z + out.z * d });
  assert.ok(sim.indoors(at(-0.9).x, at(-0.9).z), 'a building behind it'); assert.ok(!sim.indoors(at(0.7).x, at(0.7).z), 'open air in front');
  for (const d of [...sim.st.doors.map(d => ({ x: d.hx, z: d.hz })), ...sim.st.windows]) assert.ok(Math.hypot(d.x - m.x, d.z - m.z) > 0.9, 'blocks nothing');
  assert.ok(!sim.nav.isOpen(m.x, m.z), 'it stands in the way');
  const r = sim.radios[m.r], off = Math.hypot(m.x - r.x, m.z - r.z); assert.ok(off >= MISSIONS.siren.far[0] && off <= MISSIONS.siren.far[1], `${off}`);
  sim.teleport(p, at(-1).x, at(-1).z); run(0.1); assert.notEqual(p.interact?.kind, 'task', 'not through the wall');
  const f = at(1); sim.teleport(p, f.x, f.z); run(0.1); assert.equal(p.interact?.kind, 'task'); run(9.5, { use: true, ax: m.x, az: m.z }); assert.ok(!M.cur, 'shut off');
  const c = sim.containers.find(c => c.kind === 'gunlocker' && Math.hypot(c.x - m.x, c.z - m.z) < 3.5)!; assert.ok(c.items.length >= 4); assert.ok(!sim.indoors(c.x, c.z));
  assert.ok(M.left.some(h => h.kind === 'siren' && h.wall), 'the box stays');
  const wire = JSON.parse(JSON.stringify(M.wire())); M.sync(wire); assert.ok(M.left.some(h => h.wall));
});

test('with no building in range it is the pole in the open, as before', () => {
  M.drop(); const walls = sirens(sim).map(s => sim.st.plan.get(s.cell)!).flat(); for (const b of walls) b.alive = false;
  assert.ok(M.force('siren')); assert.ok(!M.cur!.wall); assert.ok(!sim.indoors(M.cur!.x, M.cur!.z)); for (const b of walls) b.alive = true; M.drop();
});
