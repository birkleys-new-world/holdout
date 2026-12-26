// The big buildings: planned storey by storey in src/sim/plans.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { STRIDE } from '../src/sim/config.ts';
import type { Stairs } from '../src/sim/floors.ts';
import { flat, level, OFF } from '../src/sim/levels.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { BIG, type BigKind } from '../src/sim/plans.ts';
import { PROPS, Sim } from '../src/sim/sim.ts';
import { cellAt, cellX, cellZ, idx } from '../src/sim/structures.ts';

await RAPIER.init();
const KINDS = Object.keys(BIG) as BigKind[], find = (sim: Sim, kind: BigKind) => sim.map.buildings.filter(b => b.kind === kind);
const open = (seed = 4) => {
  const sim = new Sim(seed), p = sim.addPlayer(1), quiet = () => { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); };
  const run = (secs: number, i: Partial<PlayerInput> = {}) => { for (let n = Math.max(1, Math.round(secs * 60)); n > 0; n--) sim.step(new Map([[1, { ...emptyInput(), ...i }]])); }; sim.dev.god = true; quiet(); return { sim, p, run, quiet };
};

test('every starting map has one of each big building, clear of everything else', () => {
  for (const kind of KINDS) {
    const looks = new Set<string>(); for (let seed = 1; seed <= 12; seed++) {
      const sim = new Sim(seed), l = find(sim, kind); assert.equal(l.length, 1, `${kind} in world ${seed}`); const [h] = l; assert.ok(Math.max(-h.x0, h.x1, -h.z0, h.z1) < 254, 'inside its tile'); assert.ok(sim.map.pois.some(p => p.kind === kind));
      for (const b of sim.map.buildings) assert.ok(b === h || b.x0 >= h.x1 || h.x0 >= b.x1 || b.z0 >= h.z1 || h.z0 >= b.z1, `on top of a ${b.kind}, world ${seed}`);
      for (const t of [...sim.map.trees, ...sim.map.rocks]) assert.ok(t.x < h.x0 || t.x > h.x1 || t.z < h.z0 || t.z > h.z1, `a tree or rock inside, world ${seed}`);
      const s = sim.map.start; assert.ok(s.x < h.x0 - 20 || s.x > h.x1 + 20 || s.z < h.z0 - 20 || s.z > h.z1 + 20, `start next door, world ${seed}`); looks.add(JSON.stringify(h.plan!.sheets[0].rooms.map(q => [q.role, q.x0 - h.x0 * 2, q.z0 - h.z0 * 2])));
    }
    assert.equal(looks.size, 12, 'no two alike');
  }
});

test('big buildings: every room and everything to search can be reached on every storey', () => {
  for (const kind of KINDS) for (const seed of [1, 4, 6, 8]) {
    const sim = new Sim(seed), [b] = find(sim, kind), block = new Set(sim.st.solid);
    for (const c of sim.stream.chunks.values()) for (const o of c.props) if (PROPS[o.kind].hold) { const h = PROPS[o.kind].h, yaw = 2 * Math.atan2(o.q.y, o.q.w), s = Math.sin(yaw), k = Math.cos(yaw); for (let u = -h[0] + 0.1; u < h[0] - 0.05; u += 0.1) for (let v = -h[2] + 0.1; v < h[2] - 0.05; v += 0.1) block.add(cellAt(o.x + u * k + v * s, o.z - u * s + v * k)); }
    b.plan!.sheets.forEach((sheet, k) => {
      const wall = (c: number) => block.has(c) || (sim.st.cells.has(c) && !sim.st.doorAt.has(c) && sim.st.cells.get(c)!.slice(0, 2).some(Boolean)), inside = (c: number) => flat(cellX(c)) > b.x0 && flat(cellX(c)) < b.x1 && cellZ(c) > b.z0 && cellZ(c) < b.z1 && level(cellX(c)) === k;
      const well = sheet.rooms.find(r => r.role === 'stairs')!, from = idx((well.x0 + well.x1) >> 1, (well.z0 + well.z1) >> 1) + k * OFF * 2, seen = new Set([from]), q = [from]; for (const c of q) for (const d of [1, -1, STRIDE, -STRIDE]) if (!seen.has(c + d) && inside(c + d) && !wall(c + d)) { seen.add(c + d); q.push(c + d); }
      for (const r of sheet.rooms) { let n = 0, all = 0; for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) { all++; if (seen.has(idx(x, z) + k * OFF * 2)) n++; } assert.ok(n > all * 0.3, `${r.role} on storey ${k}, world ${seed}: ${n} of ${all}`); }
      let boxes = 0, far = 0; for (const c of sim.containers) if (inside(cellAt(c.x, c.z))) { boxes++; let ok = false; for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (seen.has(cellAt(c.x + u / 2, c.z + v / 2))) ok = true; if (!ok) far++; }
      assert.ok(boxes > 25, `${boxes} on storey ${k}`); assert.ok(far <= 1, `${far} of ${boxes} out of reach on storey ${k}, world ${seed}`);
    });
  }
});

test('a hospital is worth the trip but no gold mine', () => {
  let finds = 0, boxes = 0, full = 0; for (let seed = 1; seed <= 6; seed++) { const sim = new Sim(seed), [b] = find(sim, 'hospital'); for (const c of sim.containers) if (flat(c.x) > b.x0 && flat(c.x) < b.x1 && c.z > b.z0 && c.z < b.z1) { boxes++; finds += c.items.length; if (c.items.length) full++; } }
  assert.ok(finds / 6 > 80 && finds / 6 < 170, `${finds / 6} finds`); assert.ok(full / boxes < 0.58, `${full} of ${boxes} hold something`);
});

test('both stairwells of the hospital can be climbed, one of them to the roof', () => {
  for (const seed of [4, 6]) {
    const { sim, p, run, quiet } = open(seed), b = sim.floors.list.find(q => q.kind === 'hospital')!; assert.equal(b.floors, 3); assert.equal(b.top, 3); assert.deepEqual(b.stairs.map(s => s.k).sort(), [0, 0, 1, 1, 2]);
    const walk = (s: Stairs) => ({ mx: s.axis === 'x' ? -s.dir : 0, mz: s.axis === 'z' ? s.dir : 0 });
    for (const s of b.stairs) {
      const v = (s.lo + s.hi) / 2, a = s.at - s.dir * 0.6; sim.teleport(p, (s.axis === 'x' ? a : v) + s.k * OFF, s.axis === 'x' ? v : a); quiet(); let up = false; const m = walk(s);
      for (const sign of [1, -1]) { if (up) break; for (let i = 0; i < 300 && !up; i++) { run(1 / 60, { mx: m.mx * sign, mz: m.mz * sign }); up = level(p.x) === s.k + 1; } } assert.ok(up, `stairs from storey ${s.k}, world ${seed}`);
    }
  }
});

test('blowing holes in the hospital does not hold the game up', () => {
  const { sim, p, run, quiet } = open(), [b] = find(sim, 'hospital'), x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; sim.teleport(p, x + OFF, z); quiet(); run(4); /* the next tile is laid out in this time */ let worst = 0;
  for (let i = 0; i < 6; i++) { sim.explode(x - 12 + i * 5 + (i % 2) * OFF, 0.4, z + (i % 3) * 5 - 5, 6.5, 300); for (let k = 0; k < 90; k++) { const t = performance.now(); run(1 / 60); worst = Math.max(worst, performance.now() - t); } }
  assert.ok(sim.floors.list.find(q => q.kind === 'hospital')!.left.some((l, k) => l < sim.floors.list.find(q => q.kind === 'hospital')!.full[k]), 'floors broke'); assert.ok(worst < 120, `one tick took ${worst.toFixed(0)} ms`); console.log(`worst tick ${worst.toFixed(1)} ms`);
});

test('stretchers and wheelchairs roll, hospital beds hardly move', () => {
  const push = (kind: 'gurney' | 'wheelchair' | 'hbed' | 'counter') => { const { sim, p, run, quiet } = open(), [b] = find(sim, 'hospital'), { door } = b.plan!, dx = Math.sign(door.x - (b.x0 + b.x1) / 2), dz = Math.sign(door.z - (b.z0 + b.z1) / 2), l = Math.hypot(dx * (b.x1 - b.x0), dz * (b.z1 - b.z0)); assert.ok(l); for (const q of [...sim.props]) sim.removeProp(q);
    sim.teleport(p, b.x0 - 0.5 + (b.x1 - b.x0) / 2, door.z > b.z0 + 5 ? door.z + 6 : door.z - 6); quiet(); for (const q of [...sim.props]) sim.removeProp(q); const o = sim.spawnProp({ kind, x: p.x, y: -1, z: p.z + 1.7, q: { x: 0, y: 0, z: 0, w: 1 }, hp: -1 }), z0 = o.body.translation().z; run(2.5, { mz: 1, yaw: 0 }); return Math.abs(o.body.translation().z - z0); };
  const g = push('gurney'), h = push('hbed'), c = push('counter'); assert.ok(g > 1, `stretcher ${g}`); assert.ok(h < 0.8, `bed ${h}`); assert.ok(c < 0.02, `counter ${c}`);
});

test('dev buttons: to the hospital, each part of it, the front and the roof', () => {
  const { sim, p, run } = open(), dev = (op: string, a?: string, b?: number) => run(1 / 60, { cmds: [{ c: 'dev', op, a, b }] as never }), [b] = find(sim, 'hospital');
  dev('place', 'hospital'); assert.ok(p.x > b.x0 - 1 && p.x < b.x1 + 1 && p.z > b.z0 - 1 && p.z < b.z1 + 1);
  for (const a of ['reception', 'er', 'hall', 'beds', 'icu', 'surgery', 'scan', 'lab', 'dispensary', 'morgue', 'stash', 'stairs']) { dev('place', a, 1); const c = [flat(p.x) * 2, p.z * 2]; assert.ok(b.plan!.sheets[level(p.x)].rooms.some(r => r.role === a && c[0] > r.x0 - 3 && c[0] < r.x1 + 4 && c[1] > r.z0 - 3 && c[1] < r.z1 + 4), a); }
  const at = { x: p.x, z: p.z }; dev('place', 'stairs', 1); assert.ok(Math.hypot(at.x - p.x, at.z - p.z) > 5, 'another one'); dev('place', 'roof', 1); assert.equal(level(p.x), 3); dev('place', 'front', 1); assert.equal(level(p.x), 0); assert.ok(!sim.indoors(p.x, p.z));
});
