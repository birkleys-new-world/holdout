// Special nights: when they come, the radio warning, what each one changes, and the dev switches.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { capacityOf, carry, emptyInput, type Cmd, type Player, type PlayerInput } from '../src/sim/player.ts';
import type { DevOp } from '../src/sim/dev.ts';
import { countOf, makeItem } from '../src/sim/items.ts';
import { CYCLE } from '../src/sim/config.ts';
import { SIEGE, SPECIAL, SPECIALS, specialOf } from '../src/sim/nights.ts';
import { Sim, type SimEvent } from '../src/sim/sim.ts';
import { cellAt } from '../src/sim/structures.ts';
import { spawnZombie } from '../src/sim/zombies.ts';

await RAPIER.init();

function quiet(sim: Sim) { for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); (sim as any).dropAt = -1; }
function field(sim: Sim, p: Player) {
  for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z); for (let a = -14; a <= 14 && ok; a++) for (let b = -14; b <= 14 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1;
    if (ok) { sim.teleport(p, x, z); return { x, z }; }
  }
  throw new Error('no open ground');
}
function start(seed = 4) {
  const sim = new Sim(seed), p = sim.addPlayer(1), log: SimEvent[] = []; quiet(sim);
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 5, ...inp, cmds: i ? undefined : inp.cmds }]])); log.push(...sim.events); sim.events.length = 0; } };
  const dev = (op: DevOp, a?: string | number) => run(1 / 60, { cmds: [{ c: 'dev', op, a } as Cmd] });
  const banners = () => log.flatMap(e => e.t === 'banner' ? [e.big] : []);
  return { sim, p, run, dev, log, banners };
}

test('special nights follow the seed: none early, every other night after, all four in each round', () => {
  for (let seed = 1; seed < 200; seed++) {
    const l = Array.from({ length: 30 }, (_, i) => specialOf(seed, i + 1));
    assert.deepEqual(l, Array.from({ length: 30 }, (_, i) => specialOf(seed, i + 1)));
    l.forEach((k, i) => { const d = i + 1 - SPECIAL.first; assert.equal(!!k, d >= 0 && d % SPECIAL.every === 0, `night ${i + 1}`); });
    const only = l.filter(Boolean); assert.notEqual(only[0], 'siege', 'the siege never comes first');
    for (let i = 0; i + 4 <= only.length; i += 4) assert.equal(new Set(only.slice(i, i + 4)).size, 4);
    only.forEach((k, i) => assert.ok(!i || k !== only[i - 1], 'never the same twice running'));
  }
  assert.ok(new Set(Array.from({ length: 40 }, (_, i) => specialOf(i, 3))).size === 3);
});

test('the radio warns of a special night well before dark, once, and dawn clears it', () => {
  const { sim, run, dev, banners } = start(); sim.dev.god = true; dev('setDay', SPECIAL.first); const k = sim.special!; assert.ok(SPECIALS.includes(k));
  sim.phaseT = sim.phaseLen * SPECIAL.warn + 0.5; run(0.2); assert.ok(!sim.told); run(1); assert.ok(sim.told);
  assert.equal(banners().filter(b => b.startsWith('Radio:')).length, 1); assert.ok(sim.phaseT > 60, 'there is time to prepare');
  assert.equal(sim.force(k), 0, 'nothing to see yet'); run(1); assert.equal(banners().filter(b => b.startsWith('Radio:')).length, 1);
  sim.phaseT = 0.01; run(0.1); assert.equal(sim.phase, 'night'); assert.equal(sim.force(k), 1); assert.ok(banners().some(b => b.startsWith(`Night ${SPECIAL.first}: `)));
  sim.phaseT = 0.01; run(0.1); assert.equal(sim.phase, 'day'); for (const s of SPECIALS) assert.equal(sim.force(s), 0);
});

test('fog blinds the dead as well, and rain drowns out noise', () => {
  const sees = (k: 'fog' | null) => { const { sim, p, run } = start(); const s = field(sim, p); sim.dev.god = true; sim.special = k; sim.startNight(); sim.toSpawn = []; p.light = true; const z = spawnZombie(sim, 'walker', s.x, s.z + 12, false); z.yaw = Math.PI; z.wanderYaw = Math.PI; z.speed = 0; let m = 0; for (let i = 0; i < 20; i++) { run(0.1); m = Math.max(m, z.aware ? 1 : z.sus); } return m; };
  assert.ok(sees(null) > 0, 'seen at 12 m on a clear night'); assert.equal(sees('fog'), 0);
  const hears = (k: 'storm' | null) => { const { sim, p } = start(), s = field(sim, p); sim.special = k; sim.startNight(); sim.toSpawn = []; const z = spawnZombie(sim, 'walker', s.x, s.z + 12, false); sim.noise(p.x, p.z, 16); return z.ht > 0 || z.aware || z.alert > 0; };
  assert.ok(hears(null)); assert.ok(!hears('storm'));
});

test('lightning strikes through a storm and at no other time', () => {
  const bolts = (k: 'storm' | 'fog') => { const { sim, p, run, log } = start(); field(sim, p); sim.dev.god = true; sim.special = k; sim.startNight(); sim.toSpawn = Array(200).fill('walker'); (sim as any).spawnT = 1e9; run(45); return log.filter(e => e.t === 'bolt').length; };
  const n = bolts('storm'); assert.ok(n >= 2 && n <= 6, `${n}`); assert.equal(bolts('fog'), 0);
});

test('a siege swaps part of the horde for brutes, and they still arrive in the first wave', () => {
  const night = (k: 'siege' | null) => { const { sim, p } = start(); field(sim, p); sim.day = 5; sim.special = k; sim.startNight(); return sim; };
  const count = (s: Sim, t: string) => s.toSpawn.filter(z => z === t).length, a = night(null), b = night('siege');
  assert.equal(count(b, 'brute') - count(a, 'brute'), SIEGE.brutes(5)); assert.ok(b.toSpawn.length < a.toSpawn.length);
  assert.equal(b.toSpawn.length - count(b, 'brute'), Math.round(CYCLE.horde(5) * SIEGE.horde));
  const { sim, p, run } = start(); field(sim, p); sim.dev.god = true; sim.day = 5; sim.special = 'siege'; sim.startNight(); run(12); assert.ok(sim.zombies.filter(z => z.horde).length >= 4, 'the first wave is not empty');
  assert.ok(sim.zombies.some(z => z.type === 'brute'), 'and has a brute in it');
});

test('dev: running speed, unlimited weight and being ignored', () => {
  const { sim, p, run, dev } = start(); field(sim, p); sim.phaseT = 1e6; sim.dev.god = true;
  const walk = () => { const z = p.z; run(1.5, { mz: 1 }); const d = p.z - z; run(1); field(sim, p); return d; };
  const slow = walk(); dev('speed', 2); const fast = walk(); assert.ok(fast > slow * 1.7 && fast < slow * 2.4, `${slow} ${fast}`); dev('speed', 1);
  p.inv = []; p.pack = null; const cap = capacityOf(p); assert.ok(!carry(p, makeItem('generator')) || cap >= 12); p.inv = [];
  dev('weight'); run(0.1); for (let i = 0; i < 20; i++) assert.ok(carry(p, makeItem('generator'))); run(0.1); assert.equal(p.kg, 0); const laden = walk(); assert.ok(Math.abs(laden - slow) < 0.1, 'and it does not slow you down');
  dev('weight'); run(0.1); assert.ok(!carry(p, makeItem('generator'))); run(0.1); assert.ok(p.kg > 100);
  p.inv = []; dev('ghost'); const z = spawnZombie(sim, 'walker', p.x, p.z + 4, false); sim.noise(p.x, p.z, 16); run(2); assert.ok(!z.aware); dev('ghost'); sim.noise(p.x, p.z, 16); run(3); assert.ok(z.aware || z.sus > 0 || z.ht > 0);
});

test('dev: building speed, supplies, and choosing the night', () => {
  const { sim, p, run, dev } = start(); field(sim, p); sim.phaseT = 1e6; sim.dev.god = true; p.inv = []; dev('supplies');
  for (const id of ['plank', 'plate', 'benchkit', 'sandbag', 'wire', 'spikes', 'cans', 'generator', 'flood', 'fuel'] as const) assert.ok(countOf(p.inv, id), id);
  const put = () => { sim.addContainer('bench', p.x - 8, p.z - 8, 0, []).searched = true; const it = p.inv.find(i => i.id === 'sandbag')!, n = sim.builds.list.size; run(1 / 60, { cmds: [{ c: 'place', uid: it.uid, x: p.x + 1.6, z: p.z, turn: 0 } as Cmd] }); let t = 0; while (sim.builds.list.size === n && t < 5) { run(1 / 60); t += 1 / 60; } return t; };
  const usual = put(); assert.ok(usual > 0.8 && usual < 5, `${usual}`); dev('build', 1000); sim.teleport(p, p.x, p.z + 5); assert.ok(put() < 0.1);
  dev('special', 'fog'); assert.equal(sim.special, 'fog'); assert.ok(sim.told); dev('dusk'); run(3.2); assert.equal(sim.phase, 'night'); assert.equal(sim.force('fog'), 1);
  dev('special', 'siege'); assert.equal(sim.special, 'siege'); assert.ok(sim.toSpawn.includes('brute')); dev('special', 'none'); assert.equal(sim.special, null); assert.equal(sim.phase, 'night');
});
