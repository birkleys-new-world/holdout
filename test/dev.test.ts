// The dev tools: running speed, unlimited weight, being ignored, building speed and supplies.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { capacityOf, carry, emptyInput, type Cmd, type Player, type PlayerInput } from '../src/sim/player.ts';
import type { DevOp } from '../src/sim/dev.ts';
import { countOf, makeItem } from '../src/sim/items.ts';
import { Sim } from '../src/sim/sim.ts';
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
  const sim = new Sim(seed), p = sim.addPlayer(1); quiet(sim);
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 5, ...inp, cmds: i ? undefined : inp.cmds }]])); sim.events.length = 0; } };
  const dev = (op: DevOp, a?: string | number) => run(1 / 60, { cmds: [{ c: 'dev', op, a } as Cmd] });
  return { sim, p, run, dev };
}

test('dev: running speed, unlimited weight and being ignored', () => {
  const { sim, p, run, dev } = start(); field(sim, p); sim.phaseT = 1e6; sim.dev.god = true;
  const walk = () => { const z = p.z; run(1.5, { mz: 1 }); const d = p.z - z; run(1); field(sim, p); return d; };
  const slow = walk(); dev('speed', 2); const fast = walk(); assert.ok(fast > slow * 1.7 && fast < slow * 2.4, `${slow} ${fast}`); dev('speed', 1);
  p.inv = []; p.pack = null; const cap = capacityOf(p); assert.ok(!carry(p, makeItem('generator')) || cap >= 12); p.inv = [];
  dev('weight'); run(0.1); for (let i = 0; i < 20; i++) assert.ok(carry(p, makeItem('generator'))); run(0.1); assert.equal(p.kg, 0); const laden = walk(); assert.ok(Math.abs(laden - slow) < 0.1, 'and it does not slow you down');
  dev('weight'); run(0.1); assert.ok(!carry(p, makeItem('generator'))); run(0.1); assert.ok(p.kg > 100);
  p.inv = []; dev('ghost'); const z = spawnZombie(sim, 'walker', p.x, p.z + 4, false); sim.noise(p.x, p.z, 16); run(2); assert.ok(!z.aware); dev('ghost'); sim.noise(p.x, p.z, 16); run(3); assert.ok(z.aware || z.sus > 0 || z.ht > 0);
});

test('dev: building speed and supplies', () => {
  const { sim, p, run, dev } = start(); field(sim, p); sim.phaseT = 1e6; sim.dev.god = true; p.inv = []; dev('supplies');
  for (const id of ['plank', 'plate', 'benchkit', 'sandbag', 'wire', 'spikes', 'cans', 'generator', 'flood', 'fuel'] as const) assert.ok(countOf(p.inv, id), id);
  const put = () => { sim.addContainer('bench', p.x - 8, p.z - 8, 0, []).searched = true; const it = p.inv.find(i => i.id === 'sandbag')!, n = sim.builds.list.size; run(1 / 60, { cmds: [{ c: 'place', uid: it.uid, x: p.x + 1.6, z: p.z, turn: 0 } as Cmd] }); let t = 0; while (sim.builds.list.size === n && t < 5) { run(1 / 60); t += 1 / 60; } return t; };
  const usual = put(); assert.ok(usual > 0.8 && usual < 5, `${usual}`); dev('build', 1000); sim.teleport(p, p.x, p.z + 5); assert.ok(put() < 0.1);
});
