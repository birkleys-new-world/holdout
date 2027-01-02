// The big buildings: planned storey by storey in src/sim/plans.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { STRIDE } from '../src/sim/config.ts';
import type { Stairs } from '../src/sim/floors.ts';
import { flat, level, OFF } from '../src/sim/levels.ts';
import { makeItem } from '../src/sim/items.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { BIG, type BigKind } from '../src/sim/plans.ts';
import { PROPS, Sim } from '../src/sim/sim.ts';
import { spawnZombie } from '../src/sim/zombies.ts';
import { cellAt, cellX, cellZ, idx } from '../src/sim/structures.ts';

await RAPIER.init();
const KINDS = (Object.keys(BIG) as BigKind[]).filter(k => k !== 'mall') /* test/mall.test.ts */, find = (sim: Sim, kind: BigKind) => sim.map.buildings.filter(b => b.kind === kind);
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
      const s = sim.map.start; assert.ok(s.x < h.x0 - 20 || s.x > h.x1 + 20 || s.z < h.z0 - 20 || s.z > h.z1 + 20, `start next door, world ${seed}`); looks.add(JSON.stringify(h.plan!.sheets.map(s => s.rooms.map(q => [q.role, q.x0 - h.x0 * 2, q.z0 - h.z0 * 2]))));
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
      assert.ok(sheet.deck || sheet.floor || boxes > (kind === 'hospital' ? 25 : 18), `${boxes} on storey ${k}`); assert.ok(far <= 1, `${far} of ${boxes} out of reach on storey ${k}, world ${seed}`);
    });
  }
});

test('a big building is worth the trip but no gold mine', () => { for (const kind of KINDS) {
  let finds = 0, boxes = 0, full = 0; for (let seed = 1; seed <= 6; seed++) { const sim = new Sim(seed), [b] = find(sim, kind); for (const c of sim.containers) if (flat(c.x) > b.x0 && flat(c.x) < b.x1 && c.z > b.z0 && c.z < b.z1) { boxes++; finds += c.items.length; if (c.items.length) full++; } }
  assert.ok(finds / 6 > (kind === 'school' ? 60 : kind === 'firestation' ? 45 : 80) && finds / 6 < (kind === 'apartments' ? 195 : 170) /* half as many bare flats, and three worth a key */, `${finds / 6} finds in the ${kind}`); assert.ok(full / boxes < 0.58, `${full} of ${boxes} hold something`);
} });

for (const kind of KINDS) test(kind === 'firestation' ? 'the tower of the fire station can be climbed from the street to the lookout' : `both stairwells of the ${kind} can be climbed, one of them to the roof`, () => {
  const top = { hospital: 3, apartments: 4, school: 2, firestation: 4, mall: 2 }[kind];
  for (const seed of [4, 6]) {
    const { sim, p, run, quiet } = open(seed), b = sim.floors.list.find(q => q.kind === kind)!; assert.equal(b.floors, top); assert.equal(b.top, top); assert.equal(b.stairs.length, kind === 'firestation' ? top : top * 2 - 1);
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
  for (const a of ['reception', 'er', 'hall', 'beds', 'icu', 'surgery', 'scan', 'lab', 'dispensary', 'morgue', 'stash', 'stairs']) { dev('place', `hospital:${a}`, 1); const c = [flat(p.x) * 2, p.z * 2]; assert.ok(b.plan!.sheets[level(p.x)].rooms.some(r => r.role === a && c[0] > r.x0 - 3 && c[0] < r.x1 + 4 && c[1] > r.z0 - 3 && c[1] < r.z1 + 4), a); }
  const at = { x: p.x, z: p.z }; dev('place', 'hospital:stairs', 1); assert.ok(Math.hypot(at.x - p.x, at.z - p.z) > 5, 'another one'); dev('place', 'hospital:roof', 1); assert.equal(level(p.x), 3); dev('place', 'hospital:front', 1); assert.equal(level(p.x), 0); assert.ok(!sim.indoors(p.x, p.z));
});

test('locked flats: keys open them quietly, boots loudly, and neither works on planks', () => {
  const { sim, p, run, quiet } = open(), [b] = find(sim, 'apartments'), marks = b.plan!.sheets.flatMap((s, k) => s.marks.map(m => ({ ...m, k })));
  const go = (m: (typeof marks)[0]) => { const x = m.x0 / 2 + 0.25 + m.k * OFF, z = m.z0 / 2 + 0.25; sim.teleport(p, x, z); quiet(); for (const o of [...sim.props]) if (Math.hypot(o.body.translation().x - x, o.body.translation().z - z) < 2) sim.removeProp(o); return sim.st.doors.filter(d => d.alive).sort((u, v) => Math.hypot(cellX(u.cells[0]) - x, cellZ(u.cells[0]) - z) - Math.hypot(cellX(v.cells[0]) - x, cellZ(v.cells[0]) - z))[0]; };
  const at = (d: { cells: number[] }) => ({ ax: (cellX(d.cells[0]) + cellX(d.cells[1])) / 2, az: (cellZ(d.cells[0]) + cellZ(d.cells[1])) / 2 }), locked = marks.filter(m => m.tag === 'locked'); let noise = 0; const old = sim.noise.bind(sim); sim.noise = ((x: number, z: number, r: number) => { noise = Math.max(noise, r); old(x, z, r); }) as typeof sim.noise;
  const d = go(locked[0]); assert.equal(d.lock, 1); run(0.2, at(d)); run(0.1, { ...at(d), use: true }); run(0.3, at(d)); assert.equal(d.target, 0, 'a tap does not open it'); assert.equal(d.lock, 1);
  noise = 0; run(6, { ...at(d), use: true }); assert.equal(d.lock, 2); assert.notEqual(d.target, 0, 'forced open'); assert.ok(noise >= 15, `heard ${noise} m away`);
  const e = go(locked[1]); assert.equal(e.lock, 1); p.inv.push(makeItem('keys')); run(0.5, at(e)); noise = 0; run(0.1, { ...at(e), use: true }); run(0.3, at(e)); assert.equal(e.lock, 2); assert.notEqual(e.target, 0, 'unlocked'); assert.ok(noise < 8, `heard ${noise} m away`);
  const n = go(marks.find(m => m.tag === 'nailed')!), had = n.braces; assert.ok(had >= 2); run(0.3, at(n)); run(0.1, { ...at(n), use: true }); run(1.2, at(n)); assert.equal(n.braces, had - 1, 'one plank off'); assert.equal(n.target, 0);
  const h = go(marks.find(m => m.tag === 'holdout')!); assert.equal(h.lock, 1); assert.equal(h.mat, 'metal');
});

test('the caretaker keeps the keys, somebody is shut in behind the planks, and the last ones to hold out boarded their windows', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const sim = new Sim(seed), [b] = find(sim, 'apartments'), P = b.plan!.sheets, inside = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => x * 2 > r.x0 && x * 2 < r.x1 + 1 && z * 2 > r.z0 && z * 2 < r.z1 + 1, care = P[0].rooms.find(r => r.role === 'caretaker')!;
    assert.equal(sim.containers.filter(c => c.items.some(i => i.id === 'keys') && inside(care, c.x, c.z)).length, 1); assert.equal(P.flatMap(s => s.marks).filter(m => m.tag === 'nailed').length, 2); assert.equal(P.flatMap(s => s.marks).filter(m => m.tag === 'holdout').length, 1);
    const dens = P.flatMap((s, k) => s.rooms.filter(r => r.pack).map(r => ({ r, k }))); assert.equal(dens.length, 2);
    for (const { r, k } of dens) { let n = 0; for (const c of sim.stream.chunks.values()) for (const z of c.pop) if (level(z.x) === k && inside(r, flat(z.x), z.z)) n++; assert.ok(n >= 3, `${n} in there`); }
    const held = P.flatMap((s, k) => s.rooms.filter(r => r.role === 'holdout').map(r => ({ r, k })))[0]; assert.ok(sim.st.windows.some(w => w.boards.length === 3 && level(w.x) === held.k)); assert.ok(sim.containers.some(c => c.kind === 'gunlocker' && level(c.x) === held.k && inside(held.r, flat(c.x), c.z)), `guns, world ${seed}`);
  }
});

test('dev buttons: every part of the apartments', () => {
  const { sim, p, run } = open(), dev = (op: string, a?: string, b?: number) => run(1 / 60, { cmds: [{ c: 'dev', op, a, b }] as never }), [b] = find(sim, 'apartments'); dev('place', 'apartments'); assert.ok(p.x > b.x0 - 1 && p.x < b.x1 + 1);
  for (const a of ['lobby', 'corridor', 'locked', 'nailed', 'holdout', 'bare', 'caretaker', 'bikes', 'stairs']) { sim.teleport(p, 0, 0); dev('place', `apartments:${a}`, 1); assert.ok(flat(p.x) > b.x0 && flat(p.x) < b.x1 && p.z > b.z0 && p.z < b.z1, a); }
  dev('place', 'apartments:roof', 1); assert.equal(level(p.x), 4); dev('item', 'keys', 1); assert.ok(p.inv.some(i => i.id === 'keys'));
});

test('the school gym: nailed shut from the hallway, packed, guarded by a brute, and worth it', () => {
  for (const seed of [1, 4, 7]) {
    const sim = new Sim(seed), [b] = find(sim, 'school'), s = b.plan!.sheets[0], gym = s.rooms.find(q => q.role === 'shelter')!, within = (o: { x: number; z: number }, m = 0) => o.x * 2 > gym.x0 - m && o.x * 2 < gym.x1 + 1 + m && o.z * 2 > gym.z0 - m && o.z * 2 < gym.z1 + 1 + m;
    const pop = [...sim.stream.chunks.values()].flatMap(c => c.pop).filter(z => within(z)); assert.ok(pop.length >= 12, `${pop.length} in the gym, world ${seed}`); assert.equal(pop.filter(z => z.type === 'brute').length, 1);
    const doors = sim.st.doors.filter(d => within({ x: d.hx, z: d.hz }, 4)); assert.equal(doors.filter(d => d.braces).length, 2, 'nailed'); assert.equal(doors.filter(d => d.lock === 1).length, 1, 'locked'); assert.ok(doors.some(d => !d.braces && !d.lock), 'a way in through the changing room');
    const boxes = sim.containers.filter(c => within(c)); assert.ok(boxes.some(c => c.kind === 'gunlocker') && boxes.filter(c => c.kind === 'reliefbox').length >= 3, 'supplies'); const cots = [...sim.stream.chunks.values()].flatMap(c => c.props).filter(o => o.kind === 'campcot' && within(o)); assert.ok(cots.length >= 14, `${cots.length} camp beds`);
  }
});

test('dev buttons: every part of the school', () => {
  const { sim, p, run } = open(), dev = (op: string, a?: string, b?: number) => run(1 / 60, { cmds: [{ c: 'dev', op, a, b }] as never }), [b] = find(sim, 'school'); dev('place', 'school'); assert.ok(p.x > b.x0 - 1 && p.x < b.x1 + 1);
  for (const a of ['schoollobby', 'schoolhall', 'classroom', 'science', 'lunchroom', 'bigkitchen', 'nurse', 'principal', 'library', 'assembly', 'gym', 'shelter', 'stairs']) { sim.teleport(p, 0, 0); dev('place', `school:${a}`, 1); assert.ok(flat(p.x) > b.x0 && flat(p.x) < b.x1 && p.z > b.z0 && p.z < b.z1, a); }
  dev('place', 'school:roof', 1); assert.equal(level(p.x), 2); dev('place', 'school:field', 1); assert.equal(level(p.x), 0); assert.ok(!sim.indoors(p.x, p.z)); assert.ok(Math.hypot(p.x - b.plan!.door.x, p.z - b.plan!.door.z) > 20, 'behind the building');
});

test('shutters: loud, stop you when down, let you through when up, take planks, and never close on anybody', () => {
  const { sim, p, run, quiet } = open(), [b] = find(sim, 'firestation'), rolls = sim.st.doors.filter(d => d.roll && d.hx > b.x0 - 1 && d.hx < b.x1 + 1 && d.hz > b.z0 - 1 && d.hz < b.z1 + 1); assert.equal(rolls.length, 3); assert.ok(rolls.some(d => d.target) && rolls.some(d => !d.target));
  const mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2;
  for (const d of rolls) {
    const e = d.cells[d.cells.length - 1], x = (cellX(d.cells[0]) + cellX(e)) / 2, z = (cellZ(d.cells[0]) + cellZ(e)) / 2, ax = d.axis === 'x', o = ax ? Math.sign(z - mz) : Math.sign(x - mx), out = (m: number) => ax ? { x, z: z + o * m } : { x: x + o * m, z };
    const cross = () => { const s = out(1.4); sim.teleport(p, s.x, s.z); quiet(); run(1.6, ax ? { mz: -o } : { mx: -o }); return Math.sign(ax ? p.z - z : p.x - x) !== o; };
    const s = out(0.8); if (d.target) sim.st.toggleDoor(d, s.x, s.z); sim.teleport(p, s.x, s.z); run(1.5); assert.equal(d.open, 0); assert.ok(!cross(), 'shut'); assert.ok(sim.nav.cost.at(d.cells[3]) > 5);
    sim.st.brace(d); sim.st.toggleDoor(d, s.x, s.z); assert.equal(d.target, 0, 'nailed'); sim.st.unbrace(d); const heard: number[] = [], noise = sim.noise; sim.noise = (x, z, r, ...a) => { heard.push(r); return noise.call(sim, x, z, r, ...a); }; sim.st.toggleDoor(d, s.x, s.z); sim.noise = noise; assert.ok(heard.some(r => r > 12), 'loud'); run(1.5); assert.equal(d.open, 1); assert.ok(cross(), 'up'); assert.equal(sim.nav.cost.at(d.cells[3]) > 5, false);
    sim.teleport(p, x, z); run(0.1); sim.st.toggleDoor(d, x, z); assert.equal(d.target, 1, 'somebody is under it');
  }
});

test('the fire pole: walk into the hole or press E and you are down in the garage, unhurt; the dead just fall', () => {
  for (const how of ['walk', 'press'] as const) {
    const { sim, p, run, quiet } = open(), [b] = find(sim, 'firestation'), q = sim.floors.poles.find(o => flat(o.x) > b.x0 && flat(o.x) < b.x1 && o.z > b.z0 && o.z < b.z1)!; assert.ok(q && level(q.x) === 1); sim.dev.god = false; assert.ok(!sim.floors.floorAt(q.x, q.z)); assert.ok(sim.floors.floorAt(q.x + 1, q.z));
    if (how === 'walk') { sim.teleport(p, q.x + 2.4, q.z); quiet(); const z = spawnZombie(sim, 'walker', q.x, q.z, false); run(1.2); assert.equal(level(z.x), 0, 'the dead fall'); }
    sim.teleport(p, q.x + 1.2, q.z); quiet(); p.hp = 100; run(0.2, { ax: q.x, az: q.z }); assert.equal(level(p.x), 1); if (how === 'press') { run(1 / 60, { use: true, ax: q.x, az: q.z }); run(1 / 60, { ax: q.x, az: q.z }); } else run(0.5, { mx: 1, ax: q.x, az: q.z }), level(p.x) && run(0.8, { mx: -1, ax: q.x, az: q.z });
    run(1.5, { ax: q.x, az: q.z }); assert.equal(level(p.x), 0, how); assert.equal(p.high, 0); assert.equal(p.rope, 0); assert.equal(p.hp, 100); assert.ok(sim.indoors(p.x, p.z)); assert.ok(Math.hypot(p.x - flat(q.x), p.z - q.z) < 1); const x = p.x; run(1, { mx: 1 }); assert.ok(Math.abs(p.x - x) > 0.4, 'and walks away');
  }
});

test('the fire station tower: only the tower has a floor up there, and the roof is out in the open', () => {
  const { sim, p, run, quiet } = open(), [b] = find(sim, 'firestation'), T = sim.floors.list.find(q => q.kind === 'firestation')!, f = b.plan!.sheets[3].floor!, x = (f.x0 + f.x1 + 1) / 4, z = (f.z0 + f.z1 + 1) / 4, far = { x: b.x0 + b.x1 - x, z: b.z0 + b.z1 - z };
  assert.ok(!sim.floors.floorAt(far.x + 3 * OFF, far.z) && !sim.floors.floorAt(far.x + 4 * OFF, far.z) && sim.floors.floorAt(far.x + 2 * OFF, far.z)); assert.ok(!sim.indoors(far.x + 2 * OFF, far.z)); assert.ok(sim.floors.tall(x, z) === 4 && sim.floors.tall(far.x, far.z) === 2);
  sim.teleport(p, x + 4 * OFF, z); quiet(); run(0.5); assert.equal(level(p.x), 4); const before = T.left.slice(); run(3); assert.deepEqual(T.left, before, 'nothing comes down by itself');
  const hatch = sim.containers.filter(c => c.kind === 'hatch' && flat(c.x) > b.x0 && flat(c.x) < b.x1 && c.z > b.z0 && c.z < b.z1); assert.equal(hatch.length, 4); assert.ok(hatch.some(c => c.items.some(i => i.id === 'flood')), 'floodlight'); assert.ok(sim.containers.some(c => c.kind === 'bench' && flat(c.x) > b.x0 && flat(c.x) < b.x1), 'a workbench'); assert.ok(sim.containers.filter(c => c.kind === 'bench').every(c => sim.tiles.some(t => c.id >= t.c && c.id < t.c1)), 'which nobody takes for a base');
});

test('dev buttons: every part of the fire station', () => {
  const { sim, p, run } = open(), dev = (op: string, a?: string, b?: number) => run(1 / 60, { cmds: [{ c: 'dev', op, a, b }] as never }), [b] = find(sim, 'firestation'); dev('place', 'firestation'); assert.ok(p.x > b.x0 - 1 && p.x < b.x1 + 1);
  for (const [a, k] of [['garage', 0], ['hatch', 0], ['gear', 0], ['mechanics', 0], ['dispatch', 0], ['bunks', 1], ['lounge', 1], ['polehole', 1], ['rooftop', 2], ['stairs', 0], ['roof', 4]] as [string, number][]) { sim.teleport(p, 0, 0); dev('place', `firestation:${a}`, 1); assert.ok(flat(p.x) > b.x0 && flat(p.x) < b.x1 && p.z > b.z0 && p.z < b.z1, a); assert.equal(level(p.x), k, a); }
});
