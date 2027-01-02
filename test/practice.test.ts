import { test } from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { zombiePose } from '../src/sim/zombies.ts';
import { P } from '../src/sim/rig.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { Practice, type PracticeMode, type Signal } from '../src/sim/practice.ts';
import { BOUNDS, FIRING, LANES, SHED, START, SWAY } from '../src/sim/practice-yard.ts';

await RAPIER.init();

type Inp = Partial<PlayerInput>;
function setup(mode: PracticeMode) {
  const pr = new Practice(mode), sim = pr.sim, p = sim.addPlayer(1); pr.begin(p);
  let aim = { ax: p.x, ay: 1.3, az: p.z - 8 };
  const step = (inp: Inp = {}) => {
    const i = { ...emptyInput(), ...aim, ...inp };
    sim.step(new Map([[1, i]])); pr.tick(i); sim.events.length = 0;
  };
  const run = (secs: number, inp: Inp = {}) => { for (let k = 0; k < Math.round(secs * 60); k++) step(inp); };
  const look = (x: number, z: number, y = 1.3) => { aim = { ax: x, ay: y, az: z }; };
  const go = (x: number, z: number) => { sim.teleport(p, x, z); run(0.1); };
  /** Press and let go. */
  const tap = (inp: Inp, after = 0.2) => { run(0.05, inp); run(after); };
  /** Cursor on a part of whoever stands at (x, z), as the screen does it; bare ground if nobody is there. */
  const shoot = (x: number, z: number, part: number, n: number) => {
    const on = () => { const q = sim.zombies.find(o => Math.hypot(o.x - x, o.z - z) < 2.5), at = q && zombiePose(q).p[part]; if (at) look(at.x, at.z, at.y); else look(x, z, 1.2); };
    on(); run(1.2, { ads: true }); for (let k = 0; k < n; k++) { on(); run(0.05, { ads: true, fire: true }); run(0.5, { ads: true }); }
  };
  const hold = (secs: number, inp: Inp) => { run(secs, inp); run(0.1); };
  return { pr, sim, p, step, run, look, go, tap, shoot, hold };
}
type Rig = ReturnType<typeof setup>;

const signal = (r: Rig, ...s: Signal[]) => { for (const x of s) r.pr.signal(x); r.run(0.05); };
const zombieAt = (r: Rig, x: number, z: number) => r.sim.zombies.find(q => Math.hypot(q.x - x, q.z - z) < 0.6);

/** One script per lesson, playing it the way a person would. */
const SCRIPTS: Record<string, (r: Rig) => void> = {
  walk: r => { for (let k = 0; k < 900; k++) { const dx = -3 - r.p.x, dz = 15 - r.p.z, l = Math.hypot(dx, dz) || 1; r.step({ mx: dx / l, mz: dz / l }); if (r.pr.view().ticked) break; } },
  sprint: r => { r.go(-12, 20); r.look(20, 20); r.run(1); r.run(3, { mx: 1, sprint: true }); },
  low: r => { r.go(-8, 20); r.run(2, { crouch: true, mx: 1 }); r.run(5, { prone: true, mx: 1 }); },
  slow: r => { r.go(-8, 20); r.run(4, { slow: true, mx: 1 }); },
  lean: r => { r.go(-8, 20); r.look(-8, 10); r.run(1); r.run(1, { lean: -1 }); r.run(1.5, { lean: 1 }); },
  vault: r => {
    r.go(-21, 7.8); r.look(-21, 0); r.run(1); r.tap({ vault: true }, 1.5); assert.equal(r.pr.view().n, 1, 'fence');
    assert.ok(r.p.z < 7, 'over the fence');
    r.go(-17.25, 0.5); r.look(-17.25, -5); r.run(1); r.tap({ vault: true }, 1.5); assert.ok(r.p.z < SHED.z1 - 0.5, 'through the window');
  },
  shoot: r => { r.go(12, FIRING); r.shoot(12, LANES[1].z, P.chest, 5); },
  head: r => { r.go(6, FIRING); for (let k = 0; k < 6 && !r.pr.view().ticked; k++) r.shoot(6, LANES[0].z, P.head, 1); },
  reload: r => { r.tap({ reload: true }, 5); },
  speed: r => { r.run(0.05, { reload: true }); r.run(0.1); r.run(0.05, { reload: true }); r.run(5); },
  checks: r => { r.tap({ check: true }, 1.5); r.tap({ mode: true }); },
  switch: r => { for (const slot of [1, 2, 0]) { r.run(0.1, { slot }); r.run(1.5); } },
  down: r => signal(r, 'low'),
  jam: r => { r.tap({ reload: true }, 4); },
  scope: r => signal(r, 'scope'),
  shove: r => { r.go(0, 4); r.look(0, 2.8); r.run(1); r.tap({ shove: true }, 1); },
  takedown: r => { r.go(0, -7); r.look(0, -8); r.run(1); r.tap({ shove: true }, 1); },
  grenade: r => { r.go(-5, -8); r.look(-5, -17, 0.3); r.run(1); r.tap({ nade: true }, 5); },
  bottle: r => { signal(r, 'throwwheel'); r.look(-12, 5, 0.3); r.run(1); r.tap({ lure: true }, 4); },
  bodies: r => {
    const body = () => [...r.sim.gore.bodies.values()].find(b => Math.hypot(b.x + 3, b.z - 10) < 3)!;
    r.go(-3, 11); r.look(-3, 10, 0.2); r.run(1); r.tap({ use: true }); assert.ok(r.p.haul, 'took hold');
    r.run(1, { mz: 1 }); assert.ok(body().z > 10.5, 'dragged along'); r.tap({ use: true }); assert.equal(r.p.haul, 0); assert.equal(r.pr.view().n, 1, 'let go');
    r.look(body().x, body().z, 0.2); r.run(0.5); r.hold(2.6, { use: true });
  },
  search: r => { r.go(-8, 13.2); r.look(-8, 12, 0.4); r.run(1); r.tap({ use: true }, 4); assert.equal(r.pr.view().n, 1, 'searched'); signal(r, 'pack'); },
  bandage: r => { r.tap({ bandage: true }, 6); },
  pills: r => { const it = r.p.inv.find(i => i.id === 'pills')!; r.run(0.05, { cmds: [{ c: 'use', uid: it.uid }] }); r.run(4); },
  wheel: r => signal(r, 'wheel'),
  repack: r => { r.run(0.05, { cmds: [{ c: 'repack' }] }); r.run(5); },
  light: r => r.tap({ light: true }),
  board: r => { r.go(SHED.x1 + 0.7, -5.25); r.look(SHED.x1, -5.25); r.run(1); r.hold(4, { use: true }); },
  craft: r => { r.go(-21.5, -6.8); r.run(0.05, { cmds: [{ c: 'craft', id: 'sandbag' }] }); r.run(0.2); },
  place: r => { r.go(-10, -2); r.look(-10, -4, 0); r.run(1); const it = r.p.inv.find(i => i.id === 'sandbag')!; r.run(0.05, { cmds: [{ c: 'place', uid: it.uid, x: -10, z: -4, turn: 0 }] }); r.run(3); },
  map: r => signal(r, 'map', 'journal'),
  zoom: r => signal(r, 'zoom'),
};

test('contract and lesson list', () => {
  const r = setup('tutorial'), v = r.pr.view();
  assert.equal(v.index, 0); assert.equal(v.total, Object.keys(SCRIPTS).length); assert.ok(v.total >= 22 && v.total <= 32);
  assert.equal(v.chapters.reduce((a, c) => a + c.count, 0), v.total);
  const ids = new Set<string>();
  for (let i = 0; i < v.total; i++) { r.pr.goto(i); const l = r.pr.view(); ids.add(l.id); assert.ok(l.title && l.text && l.of >= 1); }
  assert.deepEqual([...ids], Object.keys(SCRIPTS));
});

test('every lesson can be played through in order, then you stay', () => {
  const r = setup('tutorial'), total = r.pr.view().total;
  for (let i = 0; i < total; i++) {
    const v = r.pr.view(); assert.equal(v.index, i);
    SCRIPTS[v.id](r);
    const after = r.pr.view();
    assert.ok(after.ticked || after.index > i || after.finished, `${v.id} stuck at ${after.n} of ${after.of}`);
    for (let k = 0; k < 90 && r.pr.view().ticked; k++) r.step();
  }
  const v = r.pr.view();
  assert.ok(v.finished); assert.ok(v.chapters.every(c => c.done === c.count));
  assert.ok(r.p.alive && !r.sim.over);
  r.run(2); assert.ok(r.pr.view().finished);
});

test('every lesson also works jumped to cold, twice over', () => {
  const r = setup('tutorial');
  // goto from wherever the last one left things, including straight after completing it.
  for (const id of ['board', 'search', 'vault', 'grenade', 'place', 'takedown', 'repack', 'speed', 'jam']) {
    const index = Object.keys(SCRIPTS).indexOf(id);
    for (let pass = 0; pass < 2; pass++) {
      r.pr.goto(index); r.run(0.1); assert.equal(r.pr.view().n, 0, `${id} starts fresh`);
      SCRIPTS[id](r); assert.ok(r.pr.view().ticked || r.pr.view().index > index, `${id} pass ${pass}`);
    }
  }
});

test('nothing thrown away, broken up or boarded over can stop a lesson', () => {
  const passed = (id: string) => { const v = r.pr.view(); return v.ticked || v.index > Object.keys(SCRIPTS).indexOf(id); };
  const r = setup('tutorial'), at = (id: string) => r.pr.goto(Object.keys(SCRIPTS).indexOf(id));
  at('jam'); r.run(0.05, { cmds: [{ c: 'dropGun', slot: 0 }] }); r.run(0.1);
  assert.equal(r.p.guns[0]?.def.id, 'carbine'); assert.ok(r.p.guns[0]!.jam > 0); assert.equal(r.pr.view().ticked, false);
  const boxes = () => r.sim.containers.filter(c => !c.gone).map(c => c.kind).sort();
  for (const c of [...r.sim.containers]) r.sim.removeContainer(c);
  r.run(0.1); assert.deepEqual(boxes(), ['bench', 'toolbox']);
  at('search'); SCRIPTS.search(r); assert.ok(passed('search'), 'search');
  for (const w of r.sim.st.windows) { r.sim.st.boarded(w, 2); }
  at('vault'); SCRIPTS.vault(r); assert.ok(passed('vault'), 'vault');
});

test('skip, back and goto from any state', () => {
  const r = setup('tutorial'), total = r.pr.view().total;
  r.pr.back(); assert.equal(r.pr.view().index, 0);
  r.pr.skip(); r.pr.skip(); assert.equal(r.pr.view().index, 2); r.pr.back(); assert.equal(r.pr.view().index, 1);
  r.pr.goto(999); assert.equal(r.pr.view().index, total - 1);
  r.pr.skip(); assert.ok(r.pr.view().finished); r.pr.skip(); assert.ok(r.pr.view().finished);
  r.pr.back(); assert.equal(r.pr.view().index, total - 1); assert.ok(!r.pr.view().finished);
  for (let i = 0; i < total; i++) { r.pr.goto(i); r.run(0.2); assert.equal(r.pr.view().index, i); assert.equal(r.pr.view().ticked, false, `${r.pr.view().id} finishes by itself`); }
  // Mid-reload, mid-climb.
  r.pr.goto(8); r.run(0.05, { reload: true }); r.pr.goto(0); assert.equal(r.p.reload, null);
});

test('no death, and it stays a clear day', () => {
  const r = setup('tutorial'); r.pr.goto(Object.keys(SCRIPTS).indexOf('bandage'));
  r.p.bleed = 3; r.p.hp = 1;
  for (let k = 0; k < 60 * 20; k++) r.step();
  assert.ok(r.p.alive && !r.p.down && r.p.hp >= 54);
  r.sim.explode(r.p.x, 0.5, r.p.z, 6, 900);
  r.sim.time += 600; r.run(5);
  assert.ok(r.p.alive && !r.sim.over);
  assert.equal(r.sim.phase, 'day'); assert.equal(r.sim.day, 1); assert.ok(r.sim.light > 0.99); assert.equal(r.sim.drop, null);
  assert.equal(r.sim.air(0, 0).rain, 0);
  assert.equal(r.sim.zombies.length, 4, 'only the targets');
});

test('the wall holds you in', () => {
  const r = setup('range');
  r.run(16, { mx: -1, sprint: true }); r.run(14, { mz: 1, sprint: true });
  assert.ok(Math.abs(r.p.x) < BOUNDS.x && Math.abs(r.p.z) < BOUNDS.z);
  assert.ok(Math.abs(START.x) < BOUNDS.x);
});

test('targets stay put, leave you alone and get up again', () => {
  const r = setup('range');
  r.go(6, LANES[0].z + 1); // right in its face
  r.run(20);
  assert.equal(r.sim.zombies.length, 4); assert.equal(r.p.hp, 100);
  for (const l of LANES) { const z = zombieAt(r, l.x, l.z)!; assert.ok(z && !z.aware && z.x === l.x && z.z === l.z && z.yaw === 0); assert.equal(z.px, z.x); }
  r.go(6, FIRING);
  for (let k = 0; k < 10 && r.pr.view().score.downs === 0; k++) r.shoot(6, LANES[0].z, P.head, 1);
  assert.equal(r.pr.view().score.downs, 1); assert.equal(zombieAt(r, 6, LANES[0].z), undefined);
  r.run(2); assert.ok(zombieAt(r, 6, LANES[0].z), 'back up');
  r.run(8); assert.equal(r.sim.corpses.length, 0, 'body cleared');
});

test('moving targets stay on their lanes at a walking pace', () => {
  const r = setup('range'); r.pr.setTargets('moving'); assert.equal(r.pr.view().targets, 'moving');
  const lo = LANES.map(() => 99), hi = LANES.map(() => -99);
  for (let k = 0; k < 60 * 15; k++) {
    r.step();
    for (const z of r.sim.zombies) {
      const i = LANES.findIndex(l => Math.abs(l.z - z.z) < 0.01); assert.ok(i >= 0, 'on its lane');
      assert.ok(Math.abs(z.x - LANES[i].x) <= SWAY + 0.01);
      if (k > 1) assert.ok(Math.abs(z.x - z.px) < 0.05, 'no jumps');
      lo[i] = Math.min(lo[i], z.x); hi[i] = Math.max(hi[i], z.x);
    }
  }
  LANES.forEach((l, i) => assert.ok(hi[i] - lo[i] > SWAY * 1.8, `lane ${i} slid`));
  r.pr.setTargets('still'); r.run(0.1); assert.ok(zombieAt(r, 6, LANES[0].z));
});

test('range score: shots, hits, heads, streak, shotgun, reset', () => {
  const r = setup('range'); r.go(12, FIRING);
  assert.deepEqual(r.p.guns.map(g => g?.def.id), ['carbine', undefined, 'pistol']);
  r.shoot(12, LANES[1].z, P.chest, 3);
  let s = r.pr.view().score; assert.equal(s.shots, 3); assert.equal(s.hits, 3); assert.equal(s.best, 3); assert.equal(s.heads, 0);
  r.shoot(-20, -20, P.chest, 2); r.run(1); s = r.pr.view().score; assert.equal(s.shots, 5); assert.equal(s.hits, 3); assert.equal(s.best, 3);
  r.pr.reset(); assert.equal(r.pr.view().score.shots, 0);
  r.pr.gun('shotgun'); r.go(6, FIRING); r.shoot(6, LANES[0].z, P.chest, 1);
  s = r.pr.view().score; assert.equal(s.shots, 1); assert.equal(s.hits, 1);
  r.pr.reset(); r.pr.gun('carbine'); r.run(3); r.shoot(6, LANES[0].z, P.head, 1); assert.equal(r.pr.view().score.heads, 1);
  r.pr.reset(); r.pr.gun('rifle'); r.go(24, FIRING); r.shoot(24, LANES[3].z, P.chest, 4);
  assert.ok(r.pr.view().score.hits >= 1, 'the far one is reachable with the rifle');
  for (const id of ['pistol', 'smg', 'revolver', 'dbl', 'ak', 'lmg'] as const) { r.pr.gun(id); assert.equal(r.p.guns[r.p.cur]!.def.id, id); }
});
