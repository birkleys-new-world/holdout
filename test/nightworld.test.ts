// The dead live in the world: how many and where, what the dark does to them, and how they get about out of sight.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { DEAD, NIGHT, ZOMBIES } from '../src/sim/config.ts';
import { makeItem } from '../src/sim/items.ts';
import { flat, level } from '../src/sim/levels.ts';
import { emptyInput, type Cmd, type PlayerInput } from '../src/sim/player.ts';
import { startCall } from '../src/sim/rescue.ts';
import { P } from '../src/sim/rig.ts';
import { Sim } from '../src/sim/sim.ts';
import { SLEEP, WAKE, type Pop } from '../src/sim/stream.ts';
import { cellAt } from '../src/sim/structures.ts';
import { damageZombie, paceOf, spawnZombie } from '../src/sim/zombies.ts';

await RAPIER.init();

const pops = (sim: Sim) => [...sim.stream.chunks.values()].flatMap(c => c.pop);
function start(seed = 4) {
  const sim = new Sim(seed), p = sim.addPlayer(1), log: any[] = []; sim.autoTiles = false; (sim as any).dropAt = -1;
  const run = (secs: number, inp: Partial<PlayerInput> = {}, each?: () => void) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 5, ...inp, cmds: i ? undefined : inp.cmds }]])); log.push(...sim.events); sim.events.length = 0; each?.(); } };
  const empty = () => { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); };
  return { sim, p, log, run, empty };
}
/** Open ground with nothing on it, this much all round. */
function field(sim: Sim, r = 14) {
  for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z); for (let a = -r; a <= r && ok; a++) for (let b = -r; b <= r && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1;
    if (ok) return { x, z };
  }
  throw new Error('no field');
}

test('the same seed puts the same dead in the same places', () => {
  const list = (s: Sim) => { s.addTile(1, 0); return pops(s).map(p => [p.x, p.z, p.type].join()).sort(); };
  assert.deepEqual(list(new Sim(7)), list(new Sim(7)));
  assert.deepEqual(list(new Sim(7)), list(new Sim(7, undefined, 'server')));
});

test('there are more of them the further out you go, and they gather where things were built', () => {
  const open = [0, 0], built = [0, 0], land = [0, 0]; let town = 0, tarea = 0, wild = 0, warea = 0;
  for (const seed of [3, 4]) {
    const sim = new Sim(seed); for (const [i, j] of [[1, 0], [0, 1], [2, 0], [2, 1]]) sim.addTile(i, j);
    const s = sim.map.start, P0 = sim.map.pois, ring = (x: number, z: number) => { const d = Math.hypot(x - s.x, z - s.z); return d < 150 ? 0 : d > 700 ? 1 : -1; }, at = (x: number, z: number) => P0.find(q => Math.hypot(q.x - x, q.z - z) < q.r + 8);
    for (const p of pops(sim)) { const x = flat(p.x), k = ring(x, p.z), q = at(x, p.z); if (k >= 0) (q ? built : open)[k]++; if (Math.hypot(x - s.x, p.z - s.z) < 400) { if (q?.kind === 'town') town++; else if (!q) wild++; } }
    for (const t of sim.tiles) for (let a = -248; a < 256; a += 16) for (let b = -248; b < 256; b += 16) { const x = t.i * 512 + a, z = t.j * 512 + b, k = ring(x, z), q = at(x, z); if (k >= 0 && !q) land[k]++; if (Math.hypot(x - s.x, z - s.z) < 400) { if (q?.kind === 'town') tarea++; else if (!q) warea++; } }
  }
  const near = open[0] / land[0], far = open[1] / land[1], t = town / tarea, w = wild / warea;
  console.log(`   open country: ${(near * 39).toFixed(1)} per hectare near the start, ${(far * 39).toFixed(1)} beyond 700 m; town ${(t * 39).toFixed(1)}, country round it ${(w * 39).toFixed(1)}; built places ${built}`);
  assert.ok(far > near * 1.8, `${near} ${far}`); assert.ok(t > w * 2.5, `${t} ${w}`);
  const D = new Sim(4).stream; const s = new Sim(4).map.start; assert.equal(D.density(s.x, s.z), DEAD.near); assert.ok(Math.abs(D.density(s.x + DEAD.mid, s.z) - 1) < 0.01); assert.ok(Math.abs(D.density(s.x + 2000, s.z) - DEAD.far) < 0.01);
});

test('the dark makes them faster, harder hitting and harder to kill, and eases in and out', () => {
  const { sim, p, empty } = start(), s = field(sim); empty(); assert.equal(sim.nightPower, 0); sim.startNight(); assert.equal(sim.nightPower, 0);
  sim.phaseT = sim.phaseLen - NIGHT.ease / 2; assert.ok(Math.abs(sim.nightPower - 0.5) < 0.01); sim.phaseT = 60; assert.equal(sim.nightPower, 1); sim.phaseT = NIGHT.fade / 2; assert.ok(Math.abs(sim.nightPower - 0.5) < 0.01); void p;
  const go = (night: boolean) => {
    const g = start(); g.sim.teleport(g.p, s.x, s.z); g.empty(); g.sim.dev.clock = 0; if (night) { g.sim.startNight(); g.sim.phaseT = 60; } else g.sim.phaseT = 200;
    const z = spawnZombie(g.sim, 'walker', s.x, s.z + 12, true); z.yaw = Math.PI; z.speed = 1.3; g.run(1); const z0 = z.z; g.run(2); const speed = (z0 - z.z) / 2, hp = z.hp; damageZombie(g.sim, z, P.chest, 30, new Vector3(0, 0, 1), 0, false); const taken = hp - z.hp;
    g.sim.removeZombie(z); let hit = 0, n = 0; const real = g.sim.hurtPlayer.bind(g.sim); g.sim.hurtPlayer = (q: any, d: number, ...rest: any[]) => { hit += d; n++; (real as any)(q, 0, ...rest); };
    const b = spawnZombie(g.sim, 'walker', s.x, s.z + 1, true); b.yaw = Math.PI; g.run(25); return { speed, taken, hit: hit / n };
  };
  const d = go(false), n = go(true); console.log(`   a walker by day: ${d.speed.toFixed(2)} m/s, hits for ${d.hit.toFixed(1)}, takes ${d.taken}; by night ${n.speed.toFixed(2)}, ${n.hit.toFixed(1)}, ${n.taken}`);
  assert.ok(n.speed > d.speed * 2 && n.speed < 5, `${d.speed} ${n.speed}`); assert.ok(Math.abs(n.hit / d.hit - NIGHT.dmg) < 0.35); assert.ok(Math.abs(n.taken - 30 * NIGHT.taken) < 0.01 && d.taken === 30);
});

test('nightfall leaves a wounded one exactly as wounded, and they remember you for longer', () => {
  const lose = (night: boolean) => { const g = start(), s = field(g.sim); g.sim.teleport(g.p, s.x, s.z); g.empty(); g.sim.dev.clock = 0; g.sim.dev.god = true; if (night) { g.sim.startNight(); g.sim.phaseT = 60; } const z = spawnZombie(g.sim, 'walker', s.x, s.z + 8, false); z.aware = true; z.hp = 50; g.run(0.3); g.sim.dev.ghost = true; let t = 0; while (z.aware && t < 60) { g.run(0.5); t += 0.5; } assert.equal(z.hp, 50); return t; };
  const d = lose(false), n = lose(true); assert.ok(d > 7 && d < 12, `${d}`); assert.ok(n > 25 && n < 36, `${n}`);
});

test('stored dead walk to a call at a walking pace, round what is in the way, and wake where they have got to', () => {
  for (const call of ['draw', 'noise'] as const) {
    const { sim, p, run, empty } = start(), s = field(sim, 10); sim.teleport(p, s.x, s.z); empty(); sim.dev.god = true; sim.dev.clock = 0;
    const far = call === 'draw' ? 110 : 52, put: Pop[] = []; for (let i = 0; i < 40 && put.length < 6; i++) { const a = i * 0.9, x = s.x + Math.sin(a) * far, z = s.z + Math.cos(a) * far; if (sim.nav.isOpen(x, z) && !sim.indoors(x, z) && Math.max(Math.abs(x), Math.abs(z)) < 250) { sim.stream.addPop(x, z, 'walker'); put.push(sim.stream.at(x, z).pop.at(-1)!); } }
    assert.ok(put.length >= 3); const n = put.length;
    if (call === 'draw') assert.equal(sim.stream.draw(s.x, s.z, 99, DEAD.call), n); else { for (let i = 0; i < 30; i++) sim.noise(s.x, s.z, 60); run(1.1); assert.equal(sim.stream.count(s.x, s.z, 60).walking + sim.zombies.length, n, 'heard'); }
    let last = put.map(q => ({ x: q.x, z: q.z })), fast = 0, closest = 1e9; const top = paceOf(sim, 'walker');
    run(far / top * 3 + 30, {}, () => {
      if (sim.tick % 60 === 0) { put.forEach((q, i) => { fast = Math.max(fast, Math.hypot(q.x - last[i].x, q.z - last[i].z)); }); last = put.map(q => ({ x: q.x, z: q.z })); }
      for (const z of sim.zombies) closest = Math.min(closest, Math.hypot(z.x - p.x, z.z - p.z));
    });
    assert.equal(sim.stream.total(), n); assert.ok(fast > 0.3 && fast <= top, `${fast} m in a second, ${top}`);
    const here = sim.zombies.filter(z => Math.hypot(z.x - p.x, z.z - p.z) < 25).length; console.log(`   ${call}: ${here} of ${n} are there, one came within ${closest.toFixed(1)} m`); assert.ok(here >= n / 2); assert.ok(closest < 6);
  }
});

test('nobody is where no one was: a night, a radio call and a crate only move the dead about', () => {
  const { sim, p, run } = start(5), r = sim.radios[0]; sim.dev.god = true; sim.teleport(p, r.x + 1, r.z + 1); run(0.5);
  const all = sim.stream.total(); let seen = new Set(sim.zombies.map(z => z.id)), fresh = 0, nearest = 1e9; let was: Pop[] = [];
  const check = () => {
    for (const z of sim.zombies) if (!seen.has(z.id)) { // px is where it stood when it woke
      seen.add(z.id); fresh++; const d = Math.hypot(flat(z.px) - flat(p.x), z.pz - p.z); nearest = Math.min(nearest, d);
      assert.ok(was.some(q => Math.abs(q.x - z.px) < 0.3 && Math.abs(q.z - z.pz) < 0.3), 'there was one there'); assert.ok(d > WAKE - 3, `woke ${d.toFixed(1)} m away`); assert.ok(level(z.px) || sim.nav.isOpen(z.px, z.pz), 'not in a wall');
    }
    if (sim.tick % 20 === 19) { was = []; for (const c of sim.stream.chunks.values()) if (Math.abs(flat(c.x) - p.x) < 110 && Math.abs(c.z - p.z) < 110) for (const q of c.pop) was.push({ ...q }); }
  };
  sim.startNight(); run(20, {}, check); assert.equal(sim.stream.total(), all);
  const mate = sim.addPlayer(2, p.x, p.z); sim.killPlayer(mate); startCall(sim, r); assert.ok(sim.call); run(61, {}, check); assert.ok(!sim.call && mate.alive, 'rescued'); assert.equal(sim.stream.total(), all, 'a call makes nobody new');
  sim.callDrop(); run(25, {}, check); assert.ok(!sim.drop); assert.equal(sim.stream.total(), all, 'nor does a crate'); while (sim.phase === 'night') run(1, {}, check);
  console.log(`   ${fresh} woke, the nearest ${nearest.toFixed(1)} m away; ${sim.zombies.length} awake at the end, ${all} in all`); assert.ok(fresh > 3); assert.ok(SLEEP > WAKE);
});

test('an empty place sends nobody, and the Butcher is not for calling', () => {
  const { sim, p, empty } = start(); empty(); sim.stream.addPop(p.x + 90, p.z, 'butcher'); assert.equal(sim.stream.draw(p.x, p.z, 20, DEAD.call), 0); assert.ok(ZOMBIES.butcher.hp > 0);
});

test('mornings bring a few more, far from players and bases', () => {
  const { sim, p, empty } = start(); empty(); const b = sim.openNear(-p.x, -p.z); sim.builds.add('generator', b.x, b.z, 0); sim.startNight(); sim.startDay(); const l = pops(sim); assert.ok(l.length > 5 && l.length <= DEAD.arrive(2), `${l.length}`);
  for (const q of l) { assert.ok(Math.hypot(q.x - p.x, q.z - p.z) > 120 && Math.hypot(q.x - b.x, q.z - b.z) > 120); assert.ok(sim.nav.isOpen(q.x, q.z)); }
});

test('the torch stays as you left it, with one word about it at dusk; the dev tools count, call and make a racket', () => {
  const { sim, p, run, log, empty } = start(); sim.dev.god = true; const dev = (op: string) => { log.length = 0; run(1 / 60, { cmds: [{ c: 'dev', op } as Cmd] }); };
  sim.phaseT = 46; run(48); assert.equal(sim.phase, 'night'); assert.ok(!p.light); assert.equal(log.filter(e => e.t === 'msg' && /flashlight/i.test(e.text)).length, 1);
  const t = sim.phaseT; run(5); dev('night'); assert.ok(sim.phase === 'night' && sim.phaseT > t); assert.equal(sim.day, 1); dev('census'); assert.ok(log.some(e => e.t === 'banner' && /awake/.test(e.big)));
  sim.setWeather('clear'); empty(); const at = sim.findSpot(p.x, p.z, 47, 49)!; /* in earshot of a shot in calm air */ sim.stream.addPop(at.x, at.z, 'walker'); dev('racket'); run(1.1); assert.equal(sim.stream.count(p.x, p.z, 150).walking + sim.zombies.length, 1);
  empty(); sim.stream.addPop(at.x, at.z, 'walker'); dev('roam'); assert.equal(sim.stream.count(p.x, p.z, 150).walking + sim.zombies.filter(z => z.ht > 0).length, 1); void makeItem;
});
