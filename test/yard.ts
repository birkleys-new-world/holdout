// Shared by the water and wildlife tests: open paved ground with nobody about, where the ground can be swapped for water.
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt, cellX, cellZ } from '../src/sim/structures.ts';
import { GROUND } from '../src/sim/worldgen.ts';

await RAPIER.init();

export function yard() {
  const sim = new Sim(4), p = sim.addPlayer(1), log: any[] = [], heard: number[] = []; sim.phaseT = 1e6; let s = { x: 0, z: 0 };
  find: for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z); for (let a = -12; a <= 12 && ok; a++) for (let b = -12; b <= 12 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1 && !sim.plants.at(cellAt(x + a, z + b));
    if (ok) { s = { x, z }; break find; }
  }
  sim.teleport(p, s.x, s.z); for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z);
  const real = sim.groundAt.bind(sim), ground = { wet: false };
  sim.groundAt = c => Math.abs(cellX(c) - s.x) < 40 && Math.abs(cellZ(c) - s.z) < 40 ? ground.wet ? GROUND.water : GROUND.road : real(c);
  const noise = sim.noise.bind(sim); sim.noise = (x, z, r) => { heard.push(r); noise(x, z, r); };
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 8, ...inp }]])); log.push(...sim.events.splice(0)); } };
  run(0.3); heard.length = 0; log.length = 0;
  return { sim, p, s, run, log, heard, ground };
}
