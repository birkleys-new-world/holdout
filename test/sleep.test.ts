// Sleep and tiredness, in one small brick house: door south at x 0..1, window south at x 2.5..4, a bed in the front room.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Sim } from '../src/sim/sim.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { level, OFF } from '../src/sim/levels.ts';
import { CELL, CYCLE, GRID, ROWS, SLEEP, type Mat } from '../src/sim/config.ts';
import { cellAt, type WallSpec } from '../src/sim/structures.ts';
import { sendZombie, spawnZombie } from '../src/sim/zombies.ts';
import { makeItem } from '../src/sim/items.ts';
import { lyingGap, spreadOf, swayOf, waysIn } from '../src/sim/sleep.ts';
import type { WorldMap } from '../src/sim/worldgen.ts';

await RAPIER.init();

function house(sim: Sim, seed: number): WorldMap {
  const spec: WallSpec = new Map(), ground = new Uint8Array(GRID * GRID);
  const wall = (axis: 'x' | 'z', a0: number, a1: number, f: number, mat: Mat, kind: (a: number) => '' | 'door' | 'window' = () => '') => {
    for (let a = a0; a < a1; a += 0.5) {
      const c = axis === 'x' ? cellAt(a + 0.1, f + 0.1) : cellAt(f + 0.1, a + 0.1), o = spec.get(c), k = kind(a);
      if (o) { o[axis] = true; continue; }
      spec.set(c, { mat, x: axis === 'x', z: axis === 'z', ext: mat === 'brick', rows: Array.from({ length: ROWS }, (_, y) => !k || y === 4 || (k === 'window' && y < 2)) });
    }
  };
  wall('x', -5, 5, 3.5, 'brick', a => a >= 0 && a < 1 ? 'door' : a >= 2.5 && a < 4 ? 'window' : ''); wall('x', -5, 5, -4.5, 'brick');
  wall('z', -4.5, 4, -5, 'brick'); wall('z', -4.5, 4, 4.5, 'brick');
  sim.st.build(spec);
  sim.st.addDoor([cellAt(0.1, 3.6), cellAt(0.6, 3.6)], 'x'); sim.st.addWindow([2.6, 3.1, 3.6].map(x => cellAt(x, 3.6)), 'x');
  for (let z = -4.5; z < 4; z += 0.5) for (let x = -5; x < 5; x += 0.5) ground[(Math.floor(z / CELL) + GRID / 2) * GRID + Math.floor(x / CELL) + GRID / 2] = 4;
  return { seed, ground, roads: [], pois: [], lamps: [], buildings: [], trees: [], rocks: [], tents: [], start: { x: 0, z: 1 } };
}

/** A house with a bed and somebody beside it. Inputs are per player id; anyone not given stands still. */
function home(kind: 'bed' | 'hammock' = 'bed') {
  const sim = new Sim(1, house), p = sim.addPlayer(1, -1.2, 0.5), log: any[] = [];
  (sim as any).dropAt = -1;
  const bed = sim.builds.add(kind, -2.5, 0.5, 0), door = sim.st.doors[0], win = sim.st.windows[0];
  const step = (inp: Record<number, Partial<PlayerInput>> = {}) => {
    sim.step(new Map([...sim.players.values()].map(q => [q.id, { ...emptyInput(), ax: q.x, az: q.z + 5, ...inp[q.id] }])));
    for (const e of sim.events.splice(0)) log.push(e);
  };
  const run = (secs: number, inp: Record<number, Partial<PlayerInput>> = {}, until?: () => unknown) => { for (let i = 0; i < Math.round(secs * 60); i++) { step(inp); if (until?.()) return true; } return false; };
  const secure = () => { sim.st.addBoard(win); sim.st.addBoard(win); sim.st.brace(door); };
  const openDoor = () => { door.target = door.open = 1; door.col!.setCollisionGroups(0); sim.nav.touch(door.cells); };
  const lie = (q = p, tired = 30) => { q.tired = tired; sim.teleport(q, -1.2, 0.5); q.yaw = -Math.PI / 2; return run(SLEEP.lie + 1, { [q.id]: { use: true, ax: bed.x, az: bed.z } }, () => q.sleep); };
  const night = () => { sim.phase = 'night'; sim.phaseT = CYCLE.night(sim.day); };
  const woke = () => log.find(e => e.t === 'wake');
  run(0.2);
  return { sim, p, bed, door, win, log, run, step, secure, openDoor, lie, night, woke };
}

test('tiredness grows by hours of the game clock, and costs nothing until you have been up a long while', () => {
  const { sim, p, run } = home(); sim.phaseT = 1e6;
  const was = p.tired; run(3); assert.ok(Math.abs(p.tired - was - 3 * 14 / CYCLE.day(1)) < 0.01, `${p.tired}`);
  sim.dev.clock = 50; const a = p.tired; run(3); sim.dev.clock = 1; assert.ok(Math.abs(p.tired - a - 150 * 14 / CYCLE.day(1)) < 0.1, `a fast clock tires you as fast: ${p.tired}`);
  // Walking speed, sway and spread: the same at SLEEP.fresh as new, worse spent.
  const walk = (tired: number) => { p.tired = tired; sim.teleport(p, -8, 10); p.vx = p.vz = 0; run(1.5, { 1: { mz: 1 } }); return { v: p.speed, spread: p.spread }; };
  const fine = walk(0), edge = walk(SLEEP.fresh - 0.1), done = walk(SLEEP.spent);
  assert.ok(Math.abs(fine.v - edge.v) < 0.05 && Math.abs(fine.spread - edge.spread) < 1e-4, JSON.stringify({ fine, edge, done }));
  assert.ok(Math.abs(done.v / fine.v - (1 - SLEEP.slow)) < 0.02, `${done.v} of ${fine.v}`); assert.ok(done.spread > fine.spread * 1.2, `${done.spread} to ${fine.spread}`);
  p.tired = SLEEP.fresh; assert.equal(swayOf(p), 1); assert.equal(spreadOf(p), 1);
  p.tired = SLEEP.spent; assert.equal(swayOf(p), 1 + SLEEP.sway);
  // Rested: a steadier aim, which you can see in where the gun points.
  const sway = (rested: number) => { p.tired = 0; p.rested = rested; sim.teleport(p, -8, 10); run(2); p.n = 0; const l: number[] = []; for (let i = 0; i < 240; i++) { run(1 / 60); l.push(p.gunYaw - p.yaw); } const mean = l.reduce((a, b) => a + b) / l.length; return Math.sqrt(l.reduce((a, b) => a + (b - mean) ** 2, 0) / l.length); }; // the same four seconds of breathing, either way
  const plain = sway(0), steady = sway(5);
  assert.ok(Math.abs(steady / plain - (1 - SLEEP.steady)) < 0.05, `${steady} of ${plain}`);
});

test('alone and shut in: hold E, the night goes at full speed, and you wake rested after first light', () => {
  const { sim, p, bed, log, run, lie, night, secure, woke } = home(); secure(); night();
  assert.ok(lie()); assert.equal(p.sleep, bed.id); assert.ok(log.some(e => e.t === 'asleep'));
  run(0.1); assert.equal(sim.rate, SLEEP.all); assert.ok(Math.hypot(p.x - bed.x, p.z - bed.z) < 0.01);
  const t = sim.phaseT; run(1); assert.ok(Math.abs(t - sim.phaseT - SLEEP.all) < 0.2, 'ten seconds of night a second');
  assert.ok(run(30, {}, woke), 'woke by morning'); assert.equal(woke().why, 'rested'); assert.equal(sim.phase, 'day');
  assert.equal(p.tired, 0); assert.ok(p.rested > SLEEP.rested * 0.8, `${p.rested}`); assert.equal(p.sleep, 0);
  assert.ok(sim.nav.isOpen(p.x, p.z), 'stood beside the bed'); assert.equal(sim.zombies.length, 0, 'none live near, so none came'); assert.equal(p.hp, 100);
  run(0.1); assert.equal(sim.rate, 1);
});

test('two of you: one asleep hurries the night a little, both hurry it a lot; one bed holds one', () => {
  const { sim, p, bed, log, run, lie, night, secure, woke } = home(); secure(); night();
  const q = sim.addPlayer(2, 1, -2); assert.ok(lie()); run(0.1);
  assert.equal(sim.rate, Math.max(1, SLEEP.some / 2));
  assert.ok(!lie(q), 'taken'); assert.ok(log.some(e => e.t === 'msg' && e.p === 2 && /asleep in it/.test(e.text)));
  run(2, { 2: { use: false } }); run(0.1, { 2: { use: true, ax: bed.x, az: bed.z } }); run(1.5, { 2: {} }); assert.ok(bed.alive, 'nor can it be packed up from under them');
  const other = sim.builds.add('hammock', 2, -2, 0); sim.teleport(q, 1, -2); q.tired = 30; q.yaw = Math.PI / 2; run(0.1);
  assert.ok(run(SLEEP.lie + 1, { 2: { use: true, ax: other.x, az: other.z } }, () => q.sleep), 'the hammock');
  run(0.1); assert.equal(sim.rate, SLEEP.all);
  sim.removePlayer(2); run(0.1); assert.equal(sim.rate, SLEEP.all); assert.ok(!woke());
  p.away = true; run(0.1); assert.deepEqual([p.sleep, p.tired, sim.rate], [0, 0, 1], 'dropped line: comes back fresh');
});

test('waking: a key, noise near enough for how tired you are, danger slows the clock, the bed going from under you', () => {
  const { sim, p, bed, run, lie, night, secure, woke, log } = home(); secure(); night();
  const again = (tired = 30) => { log.length = 0; p.groggy = 0; assert.ok(lie(p, tired)); run(0.2); };
  again(); const x = p.x; run(0.1, { 1: { mx: 1 } }); assert.equal(woke().why, 'self'); assert.equal(p.sleep, 0); assert.notEqual(p.x, x);
  run(SLEEP.up * 0.8, { 1: { mx: 1 } }); assert.equal(p.speed, 0, 'still getting up'); run(0.6, { 1: { mx: 1 } }); assert.ok(p.speed > 0.3); assert.ok(p.groggy > 0, 'and groggy');
  // A client only follows: its own keys do not get it up.
  again(); sim.auth = false; run(0.2, { 1: { mz: 1 } }); assert.equal(p.sleep, bed.id); sim.auth = true; p.last = emptyInput();
  const glass = (d: number) => { sim.emit({ t: 'glass', x: bed.x + d, y: 1, z: bed.z, axis: 'x', len: 1, dx: 0, dz: 0 }); const out = !p.sleep; run(1 / 60); return out; };
  assert.ok(!glass(30), 'too far'); assert.ok(glass(15)); assert.equal(woke().why, 'noise');
  again(SLEEP.spent); assert.ok(!glass(15), 'spent, you sleep through it'); assert.ok(glass(8));
  again(); sim.noise(bed.x + 3, bed.z, 42); assert.equal(p.sleep, bed.id, 'a humming generator wakes nobody');
  const z = spawnZombie(sim, 'walker', -2, 15, false); sendZombie(z, -2, 6, 30); run(0.1); assert.equal(sim.rate, 1, 'one hunting a sound nearby'); assert.equal(p.sleep, bed.id);
  sim.removeZombie(z); run(0.1); assert.equal(sim.rate, SLEEP.all);
  sim.builds.remove(bed); run(0.1); assert.equal(p.sleep, 0); assert.equal(sim.rate, 1);
});

/** Somebody outside who has heard something by the bed. What happens first: noise that wakes you, or teeth? */
function visit(set: (h: ReturnType<typeof home>) => void, kind: 'bed' | 'hammock' = 'bed', type: 'walker' | 'brute' = 'walker') {
  const h = home(kind); h.night(); set(h); assert.ok(h.lie()); h.log.length = 0;
  const z = spawnZombie(h.sim, type, 0.5, 9, false); sendZombie(z, h.bed.x, h.bed.z, 90);
  assert.ok(h.run(60, {}, () => h.log.some(e => e.t === (h.door.target ? 'hurt' : 'wake'))), `${type} reaches the sleeper's ${kind}`);
  const first = h.log.find(e => e.t === 'wake'); return { ...h, why: first.why as string, z };
}

test('an open door: no warning, they are on you, on a bed or in a hammock', () => {
  for (const kind of ['bed', 'hammock'] as const) {
    const v = visit(h => { h.openDoor(); h.sim.st.addBoard(h.win); }, kind);
    assert.equal(v.why, 'hurt', kind); assert.ok(v.p.hp < 100); if (kind === 'bed') assert.equal(v.bed.wear, 0, 'they did not stop to break the bed');
  }
});

test('a braced, boarded room: the beating on the way in wakes you long before any bite', () => {
  const v = visit(h => h.secure()); assert.equal(v.why, 'noise'); assert.equal(v.p.hp, 100); assert.ok(!v.log.some(e => e.t === 'hurt')); assert.ok(v.door.alive, 'with the door still holding');
});

test('they reach a sleeper from either side and either end of the bed', () => {
  const { sim, p, bed, run, lie, secure, night, log } = home(); secure(); night();
  for (const [dx, dz] of [[1.6, 0], [-1.6, 0], [0, 2.2], [0, -2.2]]) {
    for (const o of [...sim.zombies]) sim.removeZombie(o);
    run(6); p.hp = 100; p.bleed = 0; p.groggy = 0; log.length = 0; assert.ok(lie());
    const z = spawnZombie(sim, 'walker', bed.x + dx, bed.z + dz, false); z.yaw = Math.atan2(-dx, -dz); sendZombie(z, bed.x, bed.z, 30);
    assert.ok(run(15, {}, () => log.some(e => e.t === 'hurt')), `from ${dx}, ${dz}: ${z.x.toFixed(2)}, ${z.z.toFixed(2)}, ${lyingGap(sim, p, z.x, z.z).toFixed(2)} m off`);
    assert.equal(p.sleep, 0);
  }
});

test('the dead who live nearby find an open house over the hours; where none live, nobody comes', () => {
  const { sim, p, run, lie, night, openDoor, woke, log } = home(); openDoor(); night();
  for (const x of [-3, 0, 3]) sim.stream.addPop(x, 52, 'walker');
  assert.ok(lie()); assert.ok(run(90, {}, woke), 'somebody came'); assert.equal(woke().why, 'hurt'); assert.ok(log.some(e => e.t === 'hurt')); assert.ok(p.hp < 100);
  const b = home(); b.openDoor(); b.night(); assert.ok(b.lie()); b.run(40, {}, b.woke); assert.equal(b.woke().why, 'rested'); assert.equal(b.sim.zombies.length, 0);
});

test('ways in: what is said at the bed before you lie down', () => {
  const { sim, bed, door, win, openDoor } = home(), ways = () => waysIn(sim, bed.x, bed.z).sort();
  assert.deepEqual(ways(), ['a door that isn’t braced', 'a window with no boards on it']);
  sim.st.breakGlass(win); openDoor(); assert.deepEqual(ways(), ['an open door', 'an open window']);
  door.target = door.open = 0; sim.st.addBoard(win); sim.st.brace(door); assert.deepEqual(ways(), []);
  for (const b of [...sim.st.cells.get(cellAt(-4.9, 0.1))!]) if (b) sim.st.damageBlock(b, 1e6, -1, 0);
  assert.deepEqual(ways(), ['a hole in the wall']);
  assert.deepEqual(waysIn(sim, 0, 20), ['open sky']);
});

test('downed, killed or bleeding gets you out of bed, and a worn bed is mended only while you are not tired', () => {
  const { sim, p, bed, run, lie, night, secure, woke, log } = home(); secure(); night();
  assert.ok(lie()); p.bleed = 1; run(0.1); assert.equal(woke().why, 'hurt'); p.bleed = 0;
  const q = sim.addPlayer(2, 1, -2); log.length = 0; p.groggy = 0; assert.ok(lie()); sim.hurtPlayer(p, 500, 0, 0, 1); assert.equal(p.sleep, 0); assert.ok(p.down > 0);
  sim.removePlayer(q.id); p.down = 0; p.hp = 100; p.bleed = 0; p.pain = 0; p.groggy = 0; p.wHead = p.wBody = p.wArmL = p.wArmR = p.wLegL = p.wLegR = 0;
  p.inv = [makeItem('plank', 3)]; sim.builds.damage(bed, 150); assert.ok(bed.wear);
  p.tired = 0; sim.teleport(p, -1.2, 0.5); p.yaw = -Math.PI / 2; run(0.3); run(2.5, { 1: { use: true, ax: bed.x, az: bed.z } }); assert.equal(bed.wear, 0); assert.equal(p.sleep, 0);
  run(0.3); sim.builds.damage(bed, 150); assert.ok(lie(), 'tired, you just get in'); assert.ok(bed.wear);
});

test('dev: tired sets the hours, visitors sends some of the dead', () => {
  const { sim, p, step } = home(); sim.phaseT = 1e6;
  step({ 1: { cmds: [{ c: 'dev', op: 'tired', a: 30 }] } }); assert.ok(Math.abs(p.tired - 30) < 0.01);
  step({ 1: { cmds: [{ c: 'dev', op: 'visitors' }] } }); assert.ok(sim.zombies.length > 0); assert.ok(sim.zombies.some(z => z.ht > 0));
});

test('a bed upstairs: sleep in it, and get up on the same floor', () => {
  const sim = new Sim(4), p = sim.addPlayer(1); (sim as any).dropAt = -1;
  const quiet = () => { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); };
  const b = sim.floors.list.find(q => q.floors > 1)!, s = b.stairs[0], at = s.at + s.dir * 4, mid = (s.lo + s.hi) / 2, up = s.axis === 'x' ? { x: at + OFF, z: mid } : { x: mid + OFF, z: at };
  sim.teleport(p, up.x, up.z); quiet(); const bed = sim.builds.add('bed', p.x, p.z, 0); sim.phase = 'night'; sim.phaseT = CYCLE.night(1); p.tired = 30; p.yaw = 0; p.inv = []; /* with planks, the stairhead offers to be barricaded first */
  const run = (inp: Partial<PlayerInput>) => sim.step(new Map([[1, { ...emptyInput(), ax: bed.x, az: bed.z, ...inp }]]));
  for (let i = 0; i < 200 && !p.sleep; i++) run({ use: true });
  assert.equal(p.sleep, bed.id, JSON.stringify({ i: p.interact?.kind, a: p.action?.kind, msg: sim.events.filter((e: any) => e.t === 'msg'), phaseT: sim.phaseT, t: p.tired, lv: [level(p.x), level(bed.x)] })); assert.equal(level(p.x), level(bed.x)); assert.ok(level(p.x) > 0);
  assert.doesNotThrow(() => waysIn(sim, bed.x, bed.z));
  run({}); run({ mz: 1 }); assert.equal(p.sleep, 0); assert.equal(level(p.x), level(bed.x)); assert.ok(Math.hypot(p.x - bed.x, p.z - bed.z) < 2.5);
});
