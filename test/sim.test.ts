// Headless checks of the simulation: run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { CYCLE, GRID, ROWS, STRIDE, type Mat } from '../src/sim/config.ts';
import { capacityOf, emptyInput, headOf, type Cmd, type PlayerInput } from '../src/sim/player.ts';
import { countOf, makeGun, makeItem, weightOf } from '../src/sim/items.ts';
import { Sim } from '../src/sim/sim.ts';
import { wrap as wrapAngle } from '../src/sim/rng.ts';
import { BOARD_HP, BRACE_HP, cellAt, type WallSpec } from '../src/sim/structures.ts';
import { damageZombie, spawnZombie, zombiePose } from '../src/sim/zombies.ts';
import { P } from '../src/sim/rig.ts';
import { spawnRagdoll } from '../src/sim/ragdoll.ts';
import type { WorldMap } from '../src/sim/worldgen.ts';
import { fingerprint, ME_NUM, MATE_NUM, Reader, readZombie, Writer, writeZombie } from '../src/net/protocol.ts';

await RAPIER.init();

/** A 10 x 8 m brick house at the origin: door south at x 0..1, window south at x 2.5..4, drywall across z = -1, fence at z = 9. */
function arena(sim: Sim, seed: number): WorldMap {
  const spec: WallSpec = new Map(), ground = new Uint8Array(GRID * GRID);
  const wall = (axis: 'x' | 'z', a0: number, a1: number, f: number, mat: Mat, kind: (a: number) => 'door' | 'window' | '' = () => '') => {
    for (let a = a0; a < a1; a += 0.5) {
      const c = axis === 'x' ? cellAt(a + 0.1, f + 0.1) : cellAt(f + 0.1, a + 0.1), o = spec.get(c), k = kind(a);
      if (o) { o[axis] = true; continue; }
      spec.set(c, { mat, x: axis === 'x', z: axis === 'z', ext: mat === 'brick', rows: Array.from({ length: ROWS }, (_, y) => !k || y === 4 || (k === 'window' && y < 2)) });
    }
  };
  wall('x', -5, 5, 3.5, 'brick', a => a >= 0 && a < 1 ? 'door' : a >= 2.5 && a < 4 ? 'window' : ''); wall('x', -5, 5, -4.5, 'brick');
  wall('z', -4.5, 4, -5, 'brick'); wall('z', -4.5, 4, 4.5, 'brick'); wall('x', -4.5, 4.5, -1, 'drywall', a => a >= 3 && a < 4 ? 'door' : '');
  sim.st.build(spec);
  sim.st.addDoor([cellAt(0.1, 3.6), cellAt(0.6, 3.6)], 'x'); sim.st.addWindow([2.6, 3.1, 3.6].map(x => cellAt(x, 3.6)), 'x');
  const fence: WallSpec = new Map(); for (let x = -3; x < 8; x += 0.5) fence.set(cellAt(x + 0.1, 9.1), { mat: 'wood', x: true, z: false, rows: [true, true, false, false, false] });
  sim.st.build(fence);
  for (let z = -4.5; z < 4; z += 0.5) for (let x = -5; x < 5; x += 0.5) ground[cellAt(x + 0.1, z + 0.1)] = 4;
  sim.addContainer('cabinet', -3, 2.9, Math.PI, [makeItem('pack1'), makeItem('rifleMag'), makeItem('plank', 10), makeItem('plank', 10), makeItem('plank', 10), makeItem('plank', 10)]);
  return { seed, ground, roads: [], pois: [], lamps: [], buildings: [], trees: [], rocks: [], tents: [], start: { x: 0, z: 1 } };
}
function driver(sim: Sim, x?: number, z?: number) {
  const p = sim.addPlayer(1, x, z);
  const run = (secs: number, inp: Partial<PlayerInput> = {}, each?: () => void) => {
    for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ...inp, cmds: i ? undefined : inp.cmds }]])); each?.(); }
  };
  const cmd = (...cmds: Cmd[]) => run(1 / 60, { cmds });
  return { sim, p, run, cmd };
}
function setup(x = -1.5, z = 1) {
  const d = driver(new Sim(1, arena), x, z);
  d.sim.phaseT = 1e6; (d.sim as any).dropAt = -1; // no clock
  d.p.guns = [makeGun('carbine'), makeGun('shotgun'), makeGun('pistol')]; d.p.cur = 0;
  d.p.pack = makeItem('pack3'); d.p.inv = [makeItem('rifleMag'), makeItem('rifleMag'), makeItem('shells', 18), makeItem('plank', 10), makeItem('frag', 3), makeItem('bandage', 2)];
  return d;
}
const open = { x: -1.5, z: 24 };
const south = (x: number) => ({ ax: x, ay: 1.3, az: 12 });

test('player walks, and is stopped by walls', () => {
  const { p, run } = setup();
  run(0.5, { mx: 1 }); assert.ok(p.x > -0.6, `moved to ${p.x}`);
  run(5, { mx: 1 }); assert.ok(p.x < 4.5 && p.x > 2, `stopped inside: ${p.x}`);
});

test('walking is responsive; a sprint takes a moment to build and to stop', () => {
  const { p, run } = setup(-1.5, 24), sp = () => Math.hypot(p.vx, p.vz), east = { ax: 40, ay: 1.3, az: 24 };
  p.pack = null; p.inv = []; run(0.5, east);
  run(0.2, { ...east, mx: 1 }); assert.ok(sp() > 2.2, `a fifth of a second in: ${sp()}`);
  run(1, { ...east, mx: 1 }); assert.ok(sp() > 2.6, `walking: ${sp()}`);
  run(0.08, east); assert.ok(sp() > 0.8, `still carried along: ${sp()}`); run(0.15, east); assert.ok(sp() < 0.05, 'stopped quickly');
  let t = 0; run(3, { ...east, mx: 1, sprint: true }, () => { if (!t && sp() > 4.4) t = p.n; }); const fast = p.n;
  assert.ok(t && (t - fast + 180) / 60 > 0.25 && (t - fast + 180) / 60 < 0.7, `full sprint after ${(t - fast + 180) / 60} s`);
  run(0.15, east); assert.ok(sp() > 2, `a sprint takes a moment to stop: ${sp()}`); run(0.3, east); assert.ok(sp() < 0.05);
});

test('gear weight slows you and tires you', () => {
  const go = (heavy: boolean) => {
    const { p, run } = setup(-1.5, 24); if (!heavy) { p.pack = null; p.inv = []; p.guns = [null, null, makeGun('pistol')]; p.cur = 2; } else p.inv.push(...Array.from({ length: 4 }, () => makeItem('plank', 10)), makeItem('vest2'));
    const x = p.x; run(4, { ax: 40, ay: 1.3, az: 24, mx: 1, sprint: true }); return { d: p.x - x, st: p.stamina, kg: p.kg };
  };
  const light = go(false), heavy = go(true);
  assert.ok(heavy.kg > 30 && light.kg < 3, `${light.kg} and ${heavy.kg} kg`); assert.ok(heavy.d < light.d * 0.93, `${heavy.d} vs ${light.d} m`); assert.ok(heavy.st < light.st - 10, 'heavier is more tiring');
});

test('turning has inertia, and the gun trails a fast turn', () => {
  const { p, run } = setup(-1.5, 24); run(1, { ax: -1.5, ay: 1.3, az: 40 });
  let lag = 0; run(0.06, { ax: -1.5, ay: 1.3, az: 0 }, () => { lag = Math.max(lag, Math.abs(wrapAngle(p.gunYaw - p.yaw))); });
  assert.ok(Math.abs(p.yaw) < 0.3, `barely started turning: ${p.yaw}`); assert.ok(Math.abs(p.yawVel) > 2, 'but picking up speed');
  run(0.2, { ax: -1.5, ay: 1.3, az: 0 }, () => { lag = Math.max(lag, Math.abs(wrapAngle(p.gunYaw - p.yaw))); }); assert.ok(lag > 0.05, `gun lag ${lag}`);
  run(1.5, { ax: -1.5, ay: 1.3, az: 0 }); assert.ok(Math.abs(wrapAngle(p.yaw - Math.PI)) < 0.05, 'comes round in the end');
});

test('leaning shows your head past a corner, and never goes through a wall', () => {
  const { sim, p, run } = setup(-4.6, 4.4), see = () => { const h = headOf(p); return sim.canSee(h.x, h.y, h.z, -7, 1.5, 0); }, north = { ax: -4.6, ay: 1.3, az: -20 };
  run(1, north); assert.equal(see(), false, 'the corner hides it');
  run(0.6, { ...north, lean: -1 }); assert.ok(p.lean < -0.35, `leaning ${p.lean}`); assert.equal(see(), true, 'leaning out shows it');
  run(0.6, north); assert.ok(Math.abs(p.lean) < 0.02, 'back');
  const west = { ax: -30, ay: 1.3, az: 4.4 }; run(1.5, west); run(0.8, { ...west, lean: 1 }); // right is now the wall
  assert.ok(p.lean > 0.05 && p.lean < 0.26, `stops at the wall: ${p.lean}`);
});

test('prone: slow, hard to spot, and slow to get up from', () => {
  const { sim, p, run } = setup(2, 8.4), at = { ax: 2, ay: 0.5, az: 20 }; p.pack = null; p.inv = [];
  const seen = () => { const h = headOf(p); return sim.canSee(2, 1.55, 14, h.x, h.y, h.z); };
  run(0.5, at); assert.equal(seen(), true);
  run(1.2, { ...at, prone: true }); assert.ok(p.prone > 0.97); assert.equal(seen(), false, 'the fence hides you');
  const x = p.x; run(2, { ...at, prone: true, mx: 1, sprint: true }); assert.ok(p.x - x < 1.5 && p.x - x > 0.6, `crawled ${p.x - x} m`);
  run(0.4, at); assert.ok(p.ready < 0.85, 'still getting up: cannot shoot yet'); run(1.2, at); assert.ok(p.prone < 0.02 && p.ready > 0.85);
});

test('holding still steadies your aim', () => {
  const { p, run } = setup(-1.5, 24), aim = { ax: -1.5, ay: 1.3, az: 40, ads: true };
  run(1, { ...aim, mx: 1 }); const moving = p.spread; run(3, aim); assert.ok(p.steady > 0.9 && p.spread < moving * 0.7, `${moving} then ${p.spread}`);
});

test('tactical reload keeps the partial magazine; chamber adds one', () => {
  const { p, run } = setup(), g = p.guns[0]!;
  for (let i = 0; i < 5; i++) { run(0.1, { fire: true }); run(0.1); }
  assert.equal(g.mag, 25);
  run(0.1, { reload: true }); run(2.5);
  assert.equal(g.mag, 30); assert.equal(g.chamber, true);
  assert.deepEqual(p.inv.filter(i => i.id === 'rifleMag').map(i => i.rounds).sort(), [25, 30]);
});

test('speed reload drops the magazine on the floor, and it can be recovered', () => {
  const { sim, p, run } = setup();
  run(0.1, { fire: true }); run(0.2);
  run(0.05, { reload: true }); run(0.05); run(0.05, { reload: true }); run(1.2);
  assert.equal(p.guns[0]!.mag, 30); assert.equal(countOf(p.inv, 'rifleMag'), 1);
  assert.equal(sim.ground[0].item.rounds, 29);
  run(1.5); run(0.4, { mz: 1 });
  assert.equal(countOf(p.inv, 'rifleMag'), 2); assert.equal(sim.ground.length, 0);
});

test('shotgun loads shell by shell from the pack and can be interrupted to fire', () => {
  const { p, run } = setup(), g = p.guns[1]!;
  run(0.1, { slot: 1 }); run(0.8);
  for (let i = 0; i < 4; i++) { run(0.1, { fire: true }); run(0.7); }
  assert.equal(g.mag, 2);
  run(0.1, { reload: true }); run(1.0);
  assert.ok(g.mag! >= 3 && g.mag! < 6); assert.equal(countOf(p.inv, 'shells'), 18 - (g.mag! - 2));
  const before = g.mag!;
  run(0.1, { fire: true }); run(0.6);
  assert.equal(p.reload, null); assert.equal(g.mag, before - 1);
});

test('bolt rifle must be worked between shots', () => {
  const { p, run } = setup(); p.guns[0] = makeGun('rifle');
  run(0.3); run(0.05, { fire: true }); run(0.1); run(0.05, { fire: true });
  assert.equal(p.guns[0].chamber, false); run(1); assert.equal(p.guns[0].chamber, true); assert.equal(p.guns[0].mag, 4);
});

test('head shots kill, leg shots make crawlers', () => {
  const { sim, p, run } = setup(open.x, open.z);
  const aimAt = (part: number) => {
    const z = spawnZombie(sim, 'walker', open.x + 6, open.z, false); z.yaw = -Math.PI / 2; z.stagger = 99;
    for (let i = 0; i < 400 && z.alive && !z.crawl; i++) { const t = zombiePose(z).p[part]; run(1 / 60, { ax: t.x, ay: t.y, az: t.z, ads: true, fire: i > 60 && i % 40 === 0 }); }
    return z;
  };
  const a = aimAt(P.head);
  assert.equal(a.alive, false); assert.equal(a.mask & 1, 0, 'head gone'); assert.ok(p.guns[0]!.mag! >= 27);
  const b = aimAt(P.shinL); assert.ok(b.crawl && b.alive);
});

test('a zombie pressed against you can still be shot', () => {
  const { sim, p, run } = setup(open.x, open.z), z = spawnZombie(sim, 'walker', open.x + 0.55, open.z, false), a = { ax: open.x + 3, ay: 1.3, az: open.z };
  z.stagger = 99; z.yaw = -Math.PI / 2;
  run(0.4, a); run(0.1, { ...a, fire: true });
  assert.equal(p.guns[0]!.mag, 29); assert.ok(z.hp < 125, `hp ${z.hp}`);
});

test('tap opens a door, hold nails it shut, tap again pries the planks off', () => {
  const { sim, p, run } = setup(0.5, 2.4), d = sim.st.doors[0], s = south(0.5);
  run(0.5, s); assert.equal(p.interact?.kind, 'door');
  run(0.1, { ...s, use: true }); run(0.6, s); assert.ok(Math.abs(d.open) > 1.5, 'open');
  run(0.1, { ...s, use: true }); run(0.6, s); assert.equal(d.open, 0);
  run(2.6, { ...s, use: true }); run(0.1, s);
  assert.equal(d.braces, 2); assert.equal(countOf(p.inv, 'plank'), 8); assert.equal(d.hp, 190 + 2 * BRACE_HP);
  run(0.1, { ...s, use: true }); run(1, s); assert.equal(d.braces, 1); assert.equal(countOf(p.inv, 'plank'), 9);
  sim.st.damageDoor(d, BRACE_HP + 40, 0, 1); assert.equal(d.braces, 0); assert.ok(d.alive);
});

test('windows can be boarded with planks from the pack', () => {
  const { sim, p, run } = setup(3.25, 2.4), s = south(3.25);
  run(0.5, s); assert.equal(p.interact?.kind, 'board');
  run(4.6, { ...s, use: true });
  assert.equal(sim.st.boardCount(sim.st.windows[0]), 4); assert.equal(countOf(p.inv, 'plank'), 6);
});

test('damaged planks show it, and can be hammered back without spending any', () => {
  const { sim, p, run } = setup(3.25, 2.4), s = south(3.25), w = sim.st.windows[0], d = sim.st.doors[0];
  p.inv = []; sim.st.addBoard(w); sim.st.damageBoard(w, w.boards[0], BOARD_HP * 0.8, 0, 1); assert.equal(w.boards[0].wear, 3);
  run(0.3, s); run(4.5, { ...s, use: true }); assert.equal(w.boards[0].wear, 0); assert.ok(w.boards[0].hp > BOARD_HP * 0.8 && w.boards[0].hp <= BOARD_HP);
  sim.st.brace(d); sim.st.damageDoor(d, BRACE_HP * 0.9, 0, 1); assert.equal(d.wear, 3); assert.equal(d.braces, 1);
  while (sim.st.repairDoor(d)); assert.equal(d.wear, 0); assert.ok(d.hp <= d.maxHp);
});

test('a boarded house holds off a steady trickle far longer than an open one', () => {
  const night = (boards: number) => {
    const { sim, p, run } = driver(new Sim(1, arena), -3, 1); p.inv = [];
    for (let i = 0; i < boards; i++) { sim.st.addBoard(sim.st.windows[0]); sim.st.brace(sim.st.doors[0]); }
    sim.phaseT = 0.01; let t = 0; while (p.alive && p.hp > 0 && !(p.down > 0) && t < 120 && (t < 2 || sim.phase === 'night')) { if (t % 10 === 5 && t < 90) { const s = sim.findSpot(p.x, p.z, 24, 32); if (s) spawnZombie(sim, 'walker', s.x, s.z, true); } run(1); t++; } // one after another, all knowing you are in there
    return { t, boards: sim.st.boardCount(sim.st.windows[0]), braces: sim.st.doors[0].braces, hp: p.hp };
  };
  const shut = night(4), open = night(0); console.log('   boarded', shut, 'open', open);
  assert.ok(shut.t > open.t * 2 && shut.t > 60, `boarded ${shut.t} s, open ${open.t} s`);
});

test('searching, taking, wearing and the weight limit', () => {
  const { sim, p, run, cmd } = setup(-3, 2); p.pack = null; p.inv = []; const s = south(-3);
  run(0.5, s); assert.equal(p.interact?.kind, 'loot');
  run(0.1, { ...s, use: true }); run(1.2, s); assert.equal(p.open, 0);
  cmd({ c: 'takeAll' });
  assert.equal(p.pack!.id, 'pack1'); assert.ok(weightOf(p.inv) <= capacityOf(p)); assert.ok(countOf(p.inv, 'plank') < 40 && countOf(p.inv, 'plank') >= 28);
  assert.equal(countOf(p.inv, 'plank') + countOf(sim.containers[0].items, 'plank'), 40, 'nothing lost');
  cmd({ c: 'put', uid: p.inv[0].uid }); cmd({ c: 'stowGun', slot: 0 });
  assert.ok(sim.containers[0].items.some(i => i.gun?.def.id === 'carbine')); assert.equal(p.guns[0], null);
  run(0.3, s); cmd({ c: 'take', uid: sim.containers[0].items.find(i => i.gun)!.uid }); assert.equal(p.guns[0]!.def.id, 'carbine');
  run(1, { ...s, mz: -1 }); assert.equal(p.open, -1, 'closes when you leave');
});

test('armour soaks damage until it breaks', () => {
  const { sim, p } = setup(); p.vest = makeItem('vest2');
  sim.hurtPlayer(p, 20, 0, 0, 0); assert.equal(p.hp, 90);
  p.vest.dura = 1; sim.hurtPlayer(p, 20, 0, 0, 0); assert.equal(p.vest, null);
});

test('players vault fences and windows', () => {
  const f = setup(2, 8.4), look = { ax: 2, ay: 1.3, az: 14 };
  f.run(0.6, look); f.run(0.1, { ...look, mz: 1 }); f.run(0.1, { ...look, mz: 1, vault: true }); f.run(0.8, look);
  assert.ok(f.p.z > 9.5, `over the fence: ${f.p.z}`);
  const w = setup(3.25, 2.7), l2 = south(3.25);
  w.run(0.4, l2); w.run(0.1, { ...l2, vault: true }); w.run(0.9, l2);
  assert.ok(w.p.z > 4, `out of the window: ${w.p.z}`); assert.equal(w.sim.st.windows[0].glass, false);
});

test('crouching behind a fence hides you, standing does not', () => {
  const { sim } = setup();
  assert.equal(sim.canSee(2, 1.55, 14, 2, 0.85, 8.6), false); assert.equal(sim.canSee(2, 1.55, 14, 2, 1.6, 8.6), true);
});

test('grenades land near the cursor and breach walls', () => {
  const { sim, p, run } = setup(-2, 8.2), aim = { ax: -2, ay: 1, az: 3.9 }; run(0.5, aim);
  const n = () => sim.st.blocks.filter(b => b.alive && b.mat === 'brick').length, before = n();
  run(0.1, { ...aim, nade: true }); run(3.3, aim);
  assert.ok(before - n() > 5, `broke ${before - n()}`); assert.equal(countOf(p.inv, 'frag'), 2);
});

test('rifle rounds go through drywall but not brick', () => {
  const { sim } = setup();
  const fire = (x: number, z: number, dz: number) => {
    sim.projectiles.push({ pos: new Vector3(x, 1.2, z), vel: new Vector3(0, 0, dz * 880), damage: 46, pen: 55, structural: 24, impulse: 1, life: 1, owner: 1, bounces: 0 });
    sim.events.length = 0; sim.step(new Map()); return sim.events.filter(e => e.t === 'impact').map(e => (e as any).mat);
  };
  assert.deepEqual(fire(-2.2, 1, -1), ['drywall', 'brick']); assert.deepEqual(fire(-2.2, 2, 1), ['brick']);
});

test('blocks without support collapse, the rest stands', () => {
  const { sim, run } = setup(), wall = sim.st.blocks.filter(b => b.mat === 'brick' && b.axis === 'x' && b.z > 3 && b.x < 0);
  for (const b of wall.filter(b => b.row < 2)) sim.st.breakBlock(b, 0, 1, false);
  run(0.1); assert.ok(wall.some(b => b.row === 3 && !b.alive)); assert.ok(sim.st.blocks.some(b => b.mat === 'brick' && b.row === 4 && b.alive));
});

test('ragdolls fall and settle on the floor without exploding', () => {
  const { sim, run } = setup(), z = spawnZombie(sim, 'walker', open.x, open.z, false);
  const c = spawnRagdoll(sim, zombiePose(z), z.mask, z.scale, 'walker', 1, new Vector3(1, 0, 0), P.chest, new Vector3(120, 0, 0));
  run(3);
  const ys = c.pose.p.map(p => p.y), far = Math.max(...c.pose.p.map(p => Math.hypot(p.x - c.pose.p[2].x, p.z - c.pose.p[2].z)));
  assert.ok(Math.max(...ys) < 0.75 && Math.min(...ys) > -0.05); assert.ok(far < 1.2, `spread ${far}`);
});

// --- the open world ---
test('when many die at once, every body still falls', () => {
  const s = new Sim(4); s.dev.god = true; const p = s.addPlayer(1); for (let i = 0; i < 36; i++) spawnZombie(s, 'walker', p.x + 8 + i % 6, p.z + 8 + Math.floor(i / 6), false);
  const run = (n: number) => { for (let i = 0; i < n; i++) s.step(new Map([[1, emptyInput()]])); };
  run(10); for (const z of [...s.zombies]) damageZombie(s, z, 0, 9999, new Vector3(1, 0.2, 0), 60, false); run(240);
  for (const c of s.corpses) if (!c.gib) assert.ok(Math.max(...c.pose.p.filter((_, i) => c.mask & (1 << i)).map(q => q.y)) < 0.9, 'lying down');
});

test('every browser builds the same world, however it sorts', () => {
  const plain = fingerprint(new Sim(77)), sort = Array.prototype.sort;
  // Firefox and Chrome sort differently. Any sort rule that is not consistent shows up as a different world here.
  Array.prototype.sort = function <T>(this: T[], f: (a: T, b: T) => number) {
    let a = [...this]; for (let w = 1; w < a.length; w *= 2) { const o: T[] = []; for (let i = 0; i < a.length; i += 2 * w) { let l = i, r = i + w; const le = Math.min(i + w, a.length), re = Math.min(i + 2 * w, a.length); while (l < le && r < re) o.push(f(a[r], a[l]) < 0 ? a[r++] : a[l++]); while (l < le) o.push(a[l++]); while (r < re) o.push(a[r++]); } a = o; }
    for (let i = 0; i < a.length; i++) this[i] = a[i]; return this;
  } as typeof sort;
  try { assert.equal(fingerprint(new Sim(77)), plain); } finally { Array.prototype.sort = sort; }
});

test('worlds: same seed same map, every container reachable, indoor start, key places exist', () => {
  const a = new Sim(7), b = new Sim(7);
  assert.equal(a.st.blocks.length, b.st.blocks.length); assert.deepEqual(a.map.trees, b.map.trees); assert.deepEqual(a.containers.map(c => [c.kind, c.x, c.items.length]), b.containers.map(c => [c.kind, c.x, c.items.length]));
  for (let seed = 1; seed <= 12; seed++) {
    const s = new Sim(seed), c = s.nav.cost, st = s.openNear(s.map.start.x, s.map.start.z), q = [cellAt(st.x, st.z)], seen = new Set([q[0]]);
    while (q.length) { const k = q.pop()!; for (const n of [k + 1, k - 1, k + STRIDE, k - STRIDE, ...s.floors.gates.get(k) ?? []]) { if (seen.has(n) || !c.at(n) || ['wall', 'solid', 'vault'].includes(s.st.obstacle(n))) continue; seen.add(n); q.push(n); } }
    const lost = s.containers.filter(b => { for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) if (Math.hypot(x, z) <= 3.2 && seen.has(cellAt(b.x + x / 2, b.z + z / 2))) return false; return true; });
    assert.equal(lost.length, 0, `seed ${seed}: ${lost.length} unreachable`); assert.ok(s.indoors(st.x, st.z));
    for (const k of ['town', 'police', 'clinic', 'military', 'farm', 'camp', 'cabin', 'gas']) assert.ok(s.map.pois.some(p => p.kind === k), `seed ${seed} has no ${k}`);
  }
});

test('physics only exists near the player; damage and props survive leaving and returning', () => {
  const { sim, p, run } = driver(new Sim(3)); sim.dev.god = true;
  const total = sim.st.blocks.length, live = () => sim.st.blocks.filter(b => b.col).length;
  assert.ok(live() > 50 && live() < total * 0.5, `${live()} of ${total}`);
  const near = sim.st.blocks.find(b => b.col && b.row === 4)!; sim.st.breakBlock(near, 0, 0, false);
  const { x, z } = p, props = sim.props.length;
  sim.teleport(p, -x, -z); run(0.5); assert.ok(!near.col);
  sim.teleport(p, x, z); run(0.1); assert.equal(near.alive, false); assert.ok(sim.props.length >= props - 2 && sim.props.length > 0);
});

test('a night lasts its full length whatever you kill, and dawn brings a harder cycle', () => {
  const { sim, p, run, cmd } = driver(new Sim(5)); sim.dev.god = true;
  assert.ok(CYCLE.day(5) < CYCLE.day(2) && CYCLE.night(5) > CYCLE.night(1) && CYCLE.runners(5) > CYCLE.runners(2));
  cmd({ c: 'dev', op: 'dusk' }); run(3.2); assert.equal(sim.phase, 'night'); assert.ok(!p.light, 'nobody switches your torch on');
  cmd({ c: 'dev', op: 'killAll' }); const t = sim.phaseT; run(20); assert.ok(Math.abs(t - sim.phaseT - 20) < 0.1, 'no early end'); assert.equal(sim.light, 0);
  sim.phaseT = 7; assert.ok(sim.light > 0.1, 'it gets light'); run(7.1); assert.equal(sim.phase, 'day'); assert.equal(sim.day, 2);
});

test('hunters reach and kill an idle player', () => {
  const { sim, p, run } = driver(new Sim(2)); sim.startNight(); for (let i = 0; i < 8; i++) { const s = sim.findSpot(p.x, p.z, 20, 35); if (s) spawnZombie(sim, 'walker', s.x, s.z, true); }
  let t = 0; while (p.alive && t < 200) { sim.phaseT = 60; run(1); t++; }
  assert.ok(!p.alive, `hp ${p.hp}`); console.log(`   idle player died after ${t}s`);
});

test('zombies stay around after the last player dies', () => {
  const sim = new Sim(4), p = sim.addPlayer(1);
  sim.step(new Map()); for (let i = 0; i < 6; i++) spawnZombie(sim, 'walker', p.x + 4 + i, p.z, false);
  sim.hurtPlayer(p, 999, 0, 0, 0); assert.equal(p.alive, false);
  for (let i = 0; i < 90; i++) sim.step(new Map());
  assert.ok(sim.zombies.length >= 5);
});

test('supply drops land with loot', () => {
  const { sim, run, cmd } = driver(new Sim(4)), n = sim.containers.length; sim.autoTiles = false; // counts containers: keep the map from growing sim.dev.god = true;
  cmd({ c: 'dev', op: 'drop' }); assert.ok(sim.drop); run(22);
  assert.equal(sim.containers.length, n + 1); assert.ok(sim.containers[n].items.some(i => i.gun));
});

test('dev tools hand out gear and move you around', () => {
  const { sim, p, cmd } = driver(new Sim(4));
  cmd({ c: 'dev', op: 'kit' }, { c: 'dev', op: 'gun', a: 'rifle' }, { c: 'dev', op: 'item', a: 'medkit', b: 3 }); assert.equal(countOf(p.inv, 'medkit'), 4); assert.equal(p.guns[0]!.def.id, 'rifle');
  const t = sim.map.pois[0]; cmd({ c: 'dev', op: 'tp', a: t.x, b: t.z }); assert.ok(Math.hypot(p.x - t.x, p.z - t.z) < 14);
});

test('tick time in town with a big crowd and explosions', () => {
  const { sim, p, run } = driver(new Sim(6)), t = sim.map.pois[0]; sim.teleport(p, t.x, t.z); sim.dev.god = true; sim.phaseT = 1e6;
  for (let i = 0; i < 140; i++) { const s = sim.findSpot(p.x, p.z, 12, 35); if (s) spawnZombie(sim, 'walker', s.x, s.z, true); }
  let worst = 0, k = 0; const t0 = performance.now(); let last = t0;
  run(20, {}, () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (++k % 240 === 0 && sim.zombies[0]) sim.explode(sim.zombies[0].x, 0.3, sim.zombies[0].z, 6, 260); });
  const avg = (performance.now() - t0) / 1200;
  console.log(`   avg tick ${avg.toFixed(2)} ms, worst ${worst.toFixed(1)} ms, ${sim.zombies.length} alive, ${sim.corpses.length} corpses`);
  assert.ok(avg < 8);
});

test('bullets rock a walker back but never stop it', () => {
  const { sim, p, run } = setup(open.x, open.z), z = spawnZombie(sim, 'walker', open.x + 9, open.z, true); z.hp = 1e4; z.yaw = -Math.PI / 2; p.hp = 1e4;
  run(1, { ax: z.x, ay: 1.2, az: z.z, ads: true });
  const x0 = z.x; let peak = 0, back = 0, hits = 0, hp = z.hp;
  for (let i = 0; i < 150; i++) {
    const before = z.x; run(1 / 60, { ax: z.x, ay: 1.2, az: z.z, ads: true, fire: i % 25 === 0 });
    if (z.hp < hp) { hits++; hp = z.hp; } peak = Math.max(peak, z.flinchAmt); back = Math.max(back, z.x - before); assert.ok(z.stagger <= 0);
  }
  assert.ok(hits >= 3, `hits ${hits}`); assert.ok(peak > 0.4, `flinch ${peak}`); assert.ok(x0 - z.x > 1.2, `walked ${x0 - z.x} m under fire`);
});

test('runners only run at night', () => {
  const speed = (night: boolean) => {
    const { sim, run } = setup(open.x, open.z); if (night) sim.phase = 'night';
    const z = spawnZombie(sim, 'runner', open.x + 12, open.z, true); run(1.2); return z.vel;
  };
  assert.ok(speed(false) < 1.8, 'walks by day'); assert.ok(speed(true) > 2.8, 'runs by night');
});

test('rifle scope: aiming along the scope line lands a head shot from range', async () => {
  const { scopeAim, scopeDir } = await import('../src/view/scope.ts');
  const { sim, p, run } = setup(open.x, open.z); p.guns[0] = makeGun('rifle'); p.cur = 0;
  const z = spawnZombie(sim, 'walker', open.x + 18, open.z + 6, false); z.stagger = 99;
  for (let i = 0; i < 240 && z.alive; i++) {
    const h = headOf(p), t = zombiePose(z).p[P.head], o = new Vector3(h.x, h.y, h.z), dx = t.x - o.x, dy = t.y - o.y, dz = t.z - o.z;
    const s = scopeAim(sim, o, scopeDir(Math.atan2(dx, dz), Math.atan2(dy, Math.hypot(dx, dz))));
    if (i === 0) { assert.ok(s.zombie, 'crosshair is on the zombie'); assert.ok(Math.abs(s.range - Math.hypot(dx, dy, dz)) < 0.6, `range ${s.range}`); }
    run(1 / 60, { ax: s.point.x, ay: s.point.y, az: s.point.z, ads: true, fire: i === 150 });
  }
  assert.equal(z.alive, false); assert.equal(z.mask & 1, 0, 'head gone');
});

// --- stealth ---
/** An unaware walker standing still in the open, facing +z (away from a player to its south). */
function idle(sim: Sim, x: number, z: number, yaw = 0) {
  sim.phaseT = sim.phaseLen - 20; // broad daylight (setup stops the clock at a dark hour)
  const zb = spawnZombie(sim, 'walker', x, z, false); zb.yaw = yaw; zb.wanderT = 1e9; zb.wanderYaw = 99; zb.groanT = 1e9; return zb;
}
test('sneaking up behind an unaware zombie goes unnoticed, walking up does not', () => {
  for (const sneak of [true, false]) {
    const { sim, p, run } = setup(open.x, open.z); p.inv = [];
    const z = idle(sim, open.x, open.z + 7);
    run(5, { ax: z.x, ay: 1.2, az: z.z, mz: 1, crouch: sneak, slow: sneak }, () => { if (Math.hypot(p.x - z.x, p.z - z.z) < 1.4) p.vx = p.vz = 0; });
    if (sneak) assert.equal(z.aware, false, `heard a sneak at ${Math.hypot(p.x - z.x, p.z - z.z).toFixed(1)} m`);
    else assert.equal(z.aware || z.ht > 0, true, 'footsteps turn its head');
  }
});
test('standing in front of a zombie gets you spotted in a moment, and its cry brings the others', () => {
  const { sim, p, run } = setup(open.x, open.z); p.inv = [];
  const z = idle(sim, open.x, open.z + 7, Math.PI), near = idle(sim, open.x + 4, open.z + 9), far = idle(sim, open.x - 11, open.z + 7);
  run(0.1, { ax: z.x, ay: 1.2, az: z.z }); assert.equal(z.aware, false, 'not instantly');
  run(2.5, { ax: z.x, ay: 1.2, az: z.z });
  assert.equal(z.aware, true); assert.equal(near.aware, true, 'a close one joins in'); assert.ok(far.aware || far.ht > 0, 'a far one comes to look');
  assert.equal(p.detect, 1);
});
test('crouched and still at range, a zombie looking your way is slow to make you out', () => {
  const { sim, p, run } = setup(open.x, open.z); p.inv = [];
  const z = idle(sim, open.x, open.z + 9, Math.PI);
  run(1.5, { ax: z.x, ay: 1.2, az: z.z, crouch: true }); assert.equal(z.aware, false); assert.ok(z.sus > 0, 'but it is getting suspicious');
});
test('a thrown bottle breaks and pulls zombies to it without them knowing where you are', () => {
  const { sim, p, run } = setup(open.x, open.z); p.inv = [makeItem('bottle', 2)];
  const z = idle(sim, open.x + 14, open.z + 20), spot = { x: open.x + 14, z: open.z + 12 };
  run(0.6, { ax: spot.x, ay: 0, az: spot.z, crouch: true });
  run(0.05, { ax: spot.x, ay: 0, az: spot.z, crouch: true, lure: true }); assert.equal(countOf(p.inv, 'bottle'), 1);
  const d0 = Math.hypot(z.x - spot.x, z.z - spot.z); run(9, { ax: spot.x, ay: 0, az: spot.z, crouch: true });
  assert.ok(Math.hypot(z.hx - spot.x, z.hz - spot.z) < 3, `heard it at ${z.hx.toFixed(1)},${z.hz.toFixed(1)}`);
  assert.ok(Math.hypot(z.x - spot.x, z.z - spot.z) < d0 - 3, 'walked over to look'); assert.equal(z.aware, false);
});
test('zombies smell blood', () => {
  for (const bleed of [0, 2]) {
    const { sim, p, run } = setup(open.x, open.z); p.inv = []; p.bleed = bleed; p.hp = 1e4;
    const z = idle(sim, open.x, open.z + 6); // facing away
    run(1, { ax: open.x, ay: 1.2, az: open.z - 5, crouch: true });
    assert.equal(z.ht > 0, bleed > 0, `bleed ${bleed}`);
  }
});
test('a knife takedown from behind kills an unaware zombie silently; bare hands only shove', () => {
  for (const knife of [true, false]) {
    const { sim, p, run } = setup(open.x, open.z); p.inv = []; p.melee = knife ? makeItem('knife') : null; p.guns = [null, null, null];
    const z = idle(sim, open.x, open.z + 1.3), other = idle(sim, open.x + 6, open.z + 4);
    run(0.5, { ax: z.x, ay: 1.2, az: z.z, crouch: true }); assert.equal(p.canTD, knife ? 1 : 0);
    run(0.05, { ax: z.x, ay: 1.2, az: z.z, crouch: true, shove: true }); run(1.6, { ax: z.x, ay: 1.2, az: z.z, crouch: true });
    assert.equal(z.alive, !knife); assert.equal(other.aware, false); assert.equal(other.alert, 0, 'nobody heard it');
    if (knife) assert.equal(p.kills, 1);
  }
});
/** Knife drawn, crouched 1.3 m behind a zombie that has not noticed, V just pressed. */
function grabbing(weapon: 'knife' | 'axe' = 'knife') {
  const d = setup(open.x, open.z); d.p.inv = []; d.p.melee = makeItem(weapon); d.p.guns = [null, null, null];
  const z = idle(d.sim, open.x, open.z + 1.3), keys = { ax: z.x, ay: 1.2, az: open.z + 1.3, crouch: true };
  d.run(0.5, keys); d.run(0.05, { ...keys, shove: true });
  return { ...d, z, keys };
}
test('a takedown holds both of you, silently, and the zombie dies once it is on the ground', () => {
  const { sim, p, run, z, keys } = grabbing();
  assert.ok(z.alive && z.held > 0 && p.tdZ === z.id && p.tdT > 0.9);
  const at = { x: z.x, z: z.z }, hp = p.hp, stood = zombiePose(z).p[P.head].y; let heard = 0;
  const noise = sim.noise.bind(sim); sim.noise = (...a: Parameters<Sim['noise']>) => { heard++; noise(...a); };
  run(0.8, { ...keys, mz: -1, fire: true, shove: true, nade: true }); // nothing you press moves you or does anything
  assert.ok(z.alive && Math.hypot(z.x - at.x, z.z - at.z) < 0.01 && z.attackT === 0 && !z.aware);
  assert.ok(p.hp === hp && p.z > open.z + 0.4 && p.z < z.z - 0.4, `stepped in behind: ${p.z - z.z}`);
  assert.ok(zombiePose(z).p[P.head].y < stood - 0.3, 'being lowered');
  run(0.4, keys); assert.ok(!z.alive && p.tdT === 0 && p.tdZ === 0); assert.equal(p.kills, 1);
  assert.ok(zombiePose(z).p[P.head].y < 0.45, 'lying when it goes limp'); assert.equal(heard, 0);
});
test('a takedown goes over the wire: the zombie’s progress and weapon, and who has hold of it', () => {
  for (const weapon of ['knife', 'axe'] as const) {
    const { sim, p, run, z, keys } = grabbing(weapon); run(0.4, keys);
    const w = new Writer(); writeZombie(w, z, z.hp); const s = readZombie(new Reader(w.done()));
    assert.ok(Math.abs(s.held - z.held) < 0.02 && s.attackT === 0 && (s.heldK >= 2) === (weapon === 'axe'), `${weapon} ${s.held} ${z.held}`);
    for (const list of [ME_NUM, MATE_NUM] as readonly (readonly string[])[]) for (const k of ['tdT', 'tdZ', 'tdK']) assert.ok(list.includes(k), k);
    assert.equal(p.tdZ, z.id); assert.equal(sim.kills, 0);
  }
});
test('a takedown cut short still kills: the attacker goes down or leaves, or something else hits the body', () => {
  for (const how of ['down', 'gone', 'shot']) {
    const { sim, p, run, z, keys } = grabbing(); assert.ok(z.alive && z.held);
    if (how === 'down') { p.down = 20; run(0.05, keys); }
    else if (how === 'gone') { sim.removePlayer(p.id); sim.step(new Map()); }
    else damageZombie(sim, z, P.chest, 5, new Vector3(0, 0, 1), 10, false);
    assert.ok(!z.alive, how); assert.equal(sim.kills, 1); if (how !== 'gone') assert.equal(p.tdT, 0);
  }
});
test('a machete strike on a zombie that sees you hurts it but is no takedown', () => {
  const { sim, p, run } = setup(open.x, open.z); p.melee = makeItem('machete'); p.guns = [null, null, null];
  const z = idle(sim, open.x, open.z + 1.4, Math.PI); z.aware = true; const hp = z.hp; z.hp = 1e3;
  run(0.2, { ax: z.x, ay: 1.2, az: z.z }); assert.equal(p.canTD, 0);
  run(0.05, { ax: z.x, ay: 1.2, az: z.z, shove: true }); run(0.2, { ax: z.x, ay: 1.2, az: z.z });
  assert.ok(z.alive && z.hp < 1e3 && z.hp > 1e3 - hp, `hp ${z.hp}`);
});
