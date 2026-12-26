// Towns, rooms and furniture: streets that differ, rooms you can walk through, loot that stays rare, and furniture with weight.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { HEAVY } from '../src/sim/furniture.ts';
import { flat, levelOf } from '../src/sim/levels.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { PROPS, Sim, type PropKind } from '../src/sim/sim.ts';
import { cellAt, cellX, cellZ, idx } from '../src/sim/structures.ts';
import { spawnZombie } from '../src/sim/zombies.ts';

await RAPIER.init();

const open = (seed = 4) => {
  const sim = new Sim(seed), p = sim.addPlayer(1), run = (secs: number, i: Partial<PlayerInput> = {}, each?: () => void) => { for (let n = Math.round(secs * 60); n > 0; n--) { sim.step(new Map([[1, { ...emptyInput(), ...i }]])); each?.(); } };
  sim.dev.god = true; const quiet = () => { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); }; quiet(); return { sim, p, run, quiet };
};
/** An empty stretch of road or grass, with one piece of furniture 1.5 m north of the player. */
function yard(kind: PropKind) {
  const w = open(), { sim, p } = w; let at: { x: number; z: number } | null = null;
  find: for (let z = -200; z < 200; z += 6) for (let x = -200; x < 200; x += 6) { let ok = true; for (let v = -10; ok && v <= 10; v++) for (let u = -10; u <= 10; u++) if (sim.nav.cost.at(cellAt(x + u / 2, z + v / 2)) !== 1) { ok = false; break; } if (ok && !sim.map.trees.some(t => Math.hypot(t.x - x, t.z - z) < 7)) { at = { x, z }; break find; } }
  assert.ok(at); sim.teleport(p, at!.x, at!.z); w.quiet(); for (const q of [...sim.props]) sim.removeProp(q);
  const o = sim.spawnProp({ kind, x: p.x, y: -1, z: p.z + 1.6, q: { x: 0, y: 0, z: 0, w: 1 }, hp: -1 }); return { ...w, o };
}

test('towns differ, stay in bounds, and always have their services', () => {
  const shapes = new Set<string>();
  for (const seed of [1, 2, 4, 7, 11, 23]) {
    const sim = new Sim(seed), t = sim.map.pois.find(q => q.kind === 'town')!, b = sim.map.buildings.filter(q => Math.abs(q.x0 - t.x) < 95 && Math.abs(q.z0 - t.z) < 85), n = (k: string) => b.filter(q => q.kind === k).length;
    assert.equal(n('police'), 1, `police ${seed}`); assert.equal(n('clinic'), 1, `clinic ${seed}`); assert.equal(n('store'), 2, `stores ${seed}`); assert.equal(n('garage'), 1, `garage ${seed}`); assert.ok(n('house') >= 11, `houses ${seed}: ${n('house')}`);
    const l = sim.map.buildings; for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) assert.ok(l[i].x0 >= l[j].x1 || l[j].x0 >= l[i].x1 || l[i].z0 >= l[j].z1 || l[j].z0 >= l[i].z1, `two buildings in one place, world ${seed}`);
    shapes.add(b.map(q => `${Math.round(q.x0 - t.x)},${Math.round(q.z0 - t.z)}`).sort().join());
    // Not one straight line of house fronts: they stand back from the road by different amounts.
    assert.ok(new Set(b.map(q => Math.round((q.z0 - t.z) * 2))).size > b.length * 0.55, `too regular ${seed}`);
  }
  assert.equal(shapes.size, 6);
});

test('woods run on across the edge of a map tile', () => {
  // As many trees just inside the border as further in: there used to be a solid frame of forest round every tile.
  let rim = 0, inner = 0; for (const seed of [1, 2, 4, 7]) { const sim = new Sim(seed); for (const t of sim.map.trees) { const d = Math.max(Math.abs(t.x), Math.abs(t.z)); if (d > 236) rim++; else if (d > 190) inner++; } }
  const a = (512 ** 2 - 472 ** 2), b = (472 ** 2 - 380 ** 2), k = (rim / a) / (inner / b); assert.ok(k > 0.6 && k < 1.5, `rim is ${k.toFixed(2)} times as wooded`);
});

test('every room can be walked into and every thing to search can be reached, on every floor', () => {
  for (const seed of [2, 4]) {
    const sim = new Sim(seed), block = new Set<number>(), solid = (x: number, z: number, h: number[], yaw: number) => { const s = Math.sin(yaw), c = Math.cos(yaw); for (let u = -h[0] + 0.05; u < h[0]; u += 0.1) for (let v = -h[2] + 0.05; v < h[2]; v += 0.1) block.add(cellAt(x + u * c + v * s, z - u * s + v * c)); };
    for (const c of sim.stream.chunks.values()) for (const o of c.props) if (PROPS[o.kind].hold) solid(o.x, o.z, PROPS[o.kind].h.map(q => q - 0.06), 2 * Math.atan2(o.q.y, o.q.w));
    for (const c of sim.st.solid) block.add(c); let far = 0, all = 0;
    for (const b of sim.map.buildings) {
      const X0 = Math.round(b.x0 * 2), X1 = Math.round(b.x1 * 2), Z0 = Math.round(b.z0 * 2), Z1 = Math.round(b.z1 * 2), wall = (c: number) => block.has(c) || (sim.st.cells.has(c) && !sim.st.doorAt.has(c) && sim.st.cells.get(c)!.slice(0, 2).some(Boolean));
      const door = sim.st.doors.find(d => d.cells.every(c => cellX(c) > b.x0 && cellX(c) < b.x0 + 0.5 || cellX(c) < b.x1 && cellX(c) > b.x1 - 0.5 || cellZ(c) > b.z0 && cellZ(c) < b.z0 + 0.5 || cellZ(c) < b.z1 && cellZ(c) > b.z1 - 0.5) && d.cells.every(c => cellX(c) > b.x0 && cellX(c) < b.x1 && cellZ(c) > b.z0 && cellZ(c) < b.z1)); if (!door) continue;
      const seen = new Set<number>(door.cells), q = [...door.cells]; for (const c of q) for (const d of [1, -1, idx(0, 1) - idx(0, 0), idx(0, 0) - idx(0, 1)]) { const n = c + d, x = Math.floor(cellX(n) * 2), z = Math.floor(cellZ(n) * 2); if (seen.has(n) || x < X0 || x >= X1 || z < Z0 || z >= Z1 || wall(n)) continue; seen.add(n); q.push(n); }
      for (const c of sim.containers) if (!levelOf(cellAt(c.x, c.z)) && c.x > b.x0 && c.x < b.x1 && c.z > b.z0 && c.z < b.z1) { all++; let ok = false; for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (seen.has(cellAt(c.x + u / 2, c.z + v / 2))) ok = true; if (!ok) far++; }
    }
    assert.ok(all > 300, `${all}`); assert.ok(far <= all * 0.01, `${far} of ${all} out of reach in world ${seed}`);
  }
});

test('more to search, but not more to find', () => {
  let n = 0, boxes = 0, finds = 0; for (const seed of [1, 2, 3, 4]) { const sim = new Sim(seed); for (const b of sim.map.buildings.filter(q => q.kind === 'house')) { n++; for (const c of sim.containers) if (c.x > b.x0 && c.x < b.x1 && c.z > b.z0 && c.z < b.z1) { boxes++; finds += c.items.length; } } }
  assert.ok(boxes / n > 9.5, `${boxes / n} things to search in a house`); assert.ok(finds / n > 6.5 && finds / n < 10.5, `${finds / n} finds in a house`); // before: 7 and 8
});

test('sofas and tubs never slide, beds and tables creep, chairs move freely', () => {
  const push = (k: PropKind) => { const { o, run, sim, p } = yard(k), a = { ...o.body.translation() }, z = p.z; run(4, { mz: 1, yaw: 0 } as Partial<PlayerInput>); const b = o.body.translation(); assert.ok(sim.props.includes(o)); return { moved: Math.hypot(b.x - a.x, b.z - a.z), walked: Math.abs(p.z - z) }; };
  for (const k of ['sofa', 'bath', 'shelf', 'toilet', 'hay'] as const) assert.ok(push(k).moved < 0.02, k);
  for (const k of ['bed', 'dbed', 'table'] as const) { const m = push(k).moved; assert.ok(m > 0.04 && m < HEAVY.speed * 4 + 0.05, `${k} moved ${m}`); }
  const c = push('chair'); assert.ok(c.walked > 2, `walked ${c.walked}`);
});

test('the dead walk round furniture, which is out of the way again once broken or shoved', () => {
  const { sim, o, run, p } = yard('sofa'), c = cellAt(p.x, p.z + 1.6); run(1); assert.ok(sim.st.solid.has(c)); assert.equal(sim.nav.cost.at(c), 0);
  const z = spawnZombie(sim, 'walker', p.x, p.z + 5, true); sim.dev.ghost = false; let near = 9; run(9, {}, () => { near = Math.min(near, Math.hypot(z.x - p.x, z.z - p.z)); }); assert.ok(near < 1.3, `came within ${near}`); assert.ok(sim.props.includes(o), 'without clawing the sofa apart');
  sim.removeZombie(z); sim.damageProp(o, 999, 0, 1); run(0.1); assert.ok(!sim.st.solid.has(c)); assert.notEqual(sim.nav.cost.at(c), 0);
  const b = yard('table'); b.run(1); const t = cellAt(b.p.x, b.p.z + 1.6); assert.ok(b.sim.st.solid.has(t)); b.run(3, { mz: 1 }); b.run(1.5, { mz: -1 }); assert.ok(b.o.shoved); assert.ok(!b.sim.st.solid.has(t));
});

test('you start on bare floor, and every dev button for buildings does something', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) { const { sim, p } = open(seed); assert.ok(!sim.st.solid.has(cellAt(p.x, p.z)) && sim.indoors(p.x, p.z), `start ${seed}`); for (const o of sim.props) { const t = o.body.translation(); assert.ok(Math.hypot(t.x - p.x, t.z - p.z) > 0.3, `inside a ${o.kind}, world ${seed}`); } }
  const { sim, p, run } = open(), dev = (op: string, a?: string) => run(1 / 60, { cmds: [{ c: 'dev', op, a }] as never });
  for (const k of ['house', 'cabin', 'store', 'police', 'clinic', 'warehouse', 'garage', 'barn', 'gas']) { dev('place', k); const at = { x: p.x, z: p.z }; assert.ok(sim.map.buildings.some(b => b.kind === k && flat(p.x) > b.x0 - 1 && flat(p.x) < b.x1 + 1 && p.z > b.z0 - 1 && p.z < b.z1 + 1), k); if (sim.map.buildings.filter(b => b.kind === k).length > 1) { dev('place', k); assert.ok(Math.hypot(p.x - at.x, p.z - at.z) > 5, `another ${k}`); } }
  const n = sim.props.length; dev('furniture', 'chair'); assert.equal(sim.props.length, n + 1); dev('boxes');
});

test('E means what the cursor is on, however full the room', () => {
  const { sim, p, run, quiet } = open(); let n = 0;
  for (const b of sim.map.buildings.filter(q => q.kind === 'house').slice(0, 6)) { sim.teleport(p, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); quiet(); for (const c of sim.containers.filter(q => !q.gone && Math.hypot(q.x - p.x, q.z - p.z) < 1.5)) { run(0.3, { ax: c.x, az: c.z }); const i = p.interact; if (Math.hypot(c.x - p.x, c.z - p.z) > 1.6) continue; assert.ok(i?.kind === 'loot', i?.kind); assert.ok(Math.hypot(i.c.x - c.x, i.c.z - c.z) < 0.56); n++; } }
  assert.ok(n >= 3, `${n} tried`);
});
