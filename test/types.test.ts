// The screamer, the crawler and the armoured zombie: what each does, and how they reach co-op clients.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { emptyInput, takedownTarget, type Cmd, type Player, type PlayerInput } from '../src/sim/player.ts';
import { ALL_PARTS, HELMET, P, VEST } from '../src/sim/rig.ts';
import { DEAD, SCREAM, type ZType } from '../src/sim/config.ts';
import { Sim, type SimEvent } from '../src/sim/sim.ts';
import { cellAt } from '../src/sim/structures.ts';
import { damageZombie, spawnZombie, staggerZombie } from '../src/sim/zombies.ts';
import { Reader, readZombie, Writer, writeZombie } from '../src/net/protocol.ts';

await RAPIER.init();

function yard(seed = 4) {
  const sim = new Sim(seed), p = sim.addPlayer(1), log: SimEvent[] = []; sim.dev.god = true;
  for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.clock = 0;
  let s = { x: 0, z: 0 };
  find: for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z); for (let a = -14; a <= 14 && ok; a++) for (let b = -14; b <= 14 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1;
    if (ok) { s = { x, z }; break find; }
  }
  sim.teleport(p, s.x, s.z);
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 5, ...inp, cmds: i ? undefined : inp.cmds }]])); log.push(...sim.events); sim.events.length = 0; } };
  const put = (t: ZType, dz: number, aware: boolean, dx = 0) => { const z = spawnZombie(sim, t, s.x + dx, s.z + dz, false); z.yaw = Math.PI; z.aware = aware; return z; };
  const cries = () => log.filter(e => e.t === 'sound' && e.id === 'scream').length;
  return { sim, p, s, run, put, log, cries };
}
const fwd = new Vector3(0, 0, 1);

test('a screamer that sees you stops and calls the others, who come faster', () => {
  const { sim, run, put, cries } = yard(), a = put('screamer', 13, true), o = put('walker', 13, false, 10); o.yaw = Math.PI / 2; o.wanderYaw = 99; o.wanderT = 99;
  run(0.6); assert.equal(cries(), 0, 'it draws breath first'); assert.ok(!o.aware); run(1); assert.equal(cries(), 1); assert.ok(o.aware && o.rage > 0);
  run(6); assert.equal(cries(), 1, 'not again so soon'); const d = Math.hypot(a.x - sim.players.get(1)!.x, a.z - sim.players.get(1)!.z); assert.ok(d > SCREAM.stand - 1.5, `keeps its distance: ${d}`);
  run(SCREAM.every); assert.ok(cries() >= 2);
});
test('killing or shoving a screamer while it draws breath stops the scream; a hit delays it', () => {
  const go = (f: (g: ReturnType<typeof yard>, z: ReturnType<ReturnType<typeof yard>['put']>) => void) => { const g = yard(), z = g.put('screamer', 13, true); g.run(0.7); assert.ok(z.attackT > 0); f(g, z); g.run(0.6); return g.cries(); };
  assert.equal(go(() => {}), 1); assert.equal(go(({ sim }, z) => damageZombie(sim, z, P.head, 40, fwd, 1, false)), 0); assert.equal(go((_, z) => staggerZombie(z, 1, 0, 0)), 0);
  assert.equal(go(({ sim }, z) => { damageZombie(sim, z, P.uarmL, 0, fwd, 0, false); damageZombie(sim, z, P.chest, 33, fwd, 1, false); damageZombie(sim, z, P.uarmL, 33, fwd, 1, false); }), 0);
});
test('a crawler lies still and silent until it notices you, then comes in low and quick', () => {
  const { p, run, put, log } = yard(), z = put('crawler', 9, false); z.yaw = 0; const x = z.x, zz = z.z; run(4);
  assert.ok(Math.hypot(z.x - x, z.z - zz) < 0.15, 'still'); assert.equal(log.filter(e => e.t === 'groan').length, 0);
  z.aware = true; run(3); assert.ok(z.crawl && z.mask === ALL_PARTS, 'legs and all'); assert.ok(Math.hypot(z.x - p.x, z.z - p.z) < 5.5); run(3); assert.ok(log.some(e => e.t === 'sound' && e.id === 'hit'), 'it bites');
});
test('crawlers slip under barbed wire that slows a walker', () => {
  const time = (t: ZType) => { const { sim, s, run, put } = yard(); for (let i = -2; i <= 2; i++) sim.builds.add('wire', s.x + i * 1.5, s.z + 5, 0); const hp = [...sim.builds.list.values()].reduce((a, b) => a + b.hp, 0), z = put(t, 8, true); z.speed = 1.5; let n = 0; while (z.z > s.z + 3 && n < 20) { run(0.1); n += 0.1; } return { n, worn: hp - [...sim.builds.list.values()].reduce((a, b) => a + b.hp, 0) }; };
  const a = time('crawler'), b = time('walker'); assert.ok(a.n < b.n * 0.8, `${a.n} ${b.n}`); assert.equal(a.worn, 0); assert.ok(b.worn > 0);
});
test('riot gear stops pistol rounds, breaks in the end, and leaves arms and legs bare', () => {
  const { sim, put, log } = yard(); let z = put('armored', 8, true); assert.equal(z.mask, ALL_PARTS | HELMET | VEST);
  let n = 0; while (z.alive && n < 20) { damageZombie(sim, z, P.head, 33, fwd, 1, false); n++; if (n === 3) assert.ok(z.mask & HELMET); if (n === 4) assert.ok(!(z.mask & HELMET), 'knocked off'); }
  assert.ok(n >= 5 && n <= 6, `${n} pistol rounds to the head`); assert.ok(sim.events.concat(log).some(e => e.t === 'break'));
  z = put('armored', 8, true); damageZombie(sim, z, P.head, 150, fwd, 1, false); assert.ok(!z.alive, 'the hunting rifle goes straight through');
  z = put('armored', 8, true); for (let i = 0; i < 2; i++) damageZombie(sim, z, P.thighL, 46, fwd, 1, false); assert.ok(z.alive && z.crawl, 'legs are the weak spot');
  z = put('armored', 8, true); const hp = z.hp; damageZombie(sim, z, P.chest, 46, fwd, 1, false); assert.ok(hp - z.hp < 8); damageZombie(sim, z, P.chest, 9999, fwd, 1, false); assert.ok(!z.alive);
});
test('only a heavy blade takes an armoured one from behind', () => {
  const { sim, p, put } = yard(), z = put('armored', 1.1, false); z.yaw = 0; p.yaw = 0;
  assert.equal(takedownTarget(sim, p, { reach: 1.4, brute: false }), null); assert.equal(takedownTarget(sim, p, { reach: 1.4, brute: true }), z); z.mask &= ~HELMET; assert.equal(takedownTarget(sim, p, { reach: 1.4, brute: false }), z);
});
test('newcomers get nastier day by day, and are never more than the land holds', () => {
  const mix = (d: number) => { const sim = new Sim(4); sim.addPlayer(1); sim.autoTiles = false; for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.day = d - 1; sim.startDay(); return [...sim.stream.chunks.values()].flatMap(c => c.pop.map(p => p.type)); };
  for (const d of [2, 3, 8]) { const l = mix(d), n = (t: ZType) => l.filter(x => x === t).length; assert.ok(l.length > 5 && l.length <= DEAD.arrive(d), `day ${d}: ${l.length}`); if (d < 3) assert.equal(n('brute') + n('screamer') + n('armored'), 0); }
  const late = mix(8); assert.ok(late.some(t => t !== 'walker'));
  const { sim } = yard(), before = new Sim(4).stream.total(); sim.day = 1; for (let i = 0; i < 40; i++) sim.startDay(); assert.ok(sim.stream.total() < before / DEAD.fill(1) * 1.1, `${sim.stream.total()} after 40 days, ${before} at first`);
});
test('dev tools can call up every kind, attacking or unaware', () => {
  const { sim, run } = yard();
  for (const op of ['spawn', 'calm'] as const) for (const t of ['walker', 'runner', 'brute', 'screamer', 'crawler', 'armored']) { const had = new Set(sim.zombies); run(1 / 60, { cmds: [{ c: 'dev', op, a: t, b: 1 } as Cmd] }); const got = sim.zombies.filter(z => !had.has(z)); assert.equal(got.length, 1, `${op} ${t}`); assert.equal(got[0].type, t); assert.equal(got[0].hunter, op === 'spawn'); }
});
test('kind, crawl and riot gear survive the trip to a client', () => {
  const { put } = yard();
  for (const t of ['walker', 'runner', 'brute', 'screamer', 'crawler', 'armored'] as ZType[]) { const z = put(t, 8, true); if (t === 'armored') z.mask &= ~HELMET; const w = new Writer(); writeZombie(w, z, 200); const s = readZombie(new Reader(w.done() as any)); assert.equal(s.type, t); assert.equal(s.crawl, t === 'crawler'); assert.equal(s.mask, z.mask); assert.ok(!s.climbing); }
});
