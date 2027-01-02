// Bringing a lost friend back: find a radio, call for help, hold the place until the plane comes.
import { cluttered } from './furniture.ts';
import { endStory, readyEnding } from './story.ts';
import { CYCLE, type ZType } from './config.ts';
import { makeGun, makeItem } from './items.ts';
import type { Player } from './player.ts';
import type { Sim } from './sim.ts';
import { spawnZombie } from './zombies.ts';

export interface Radio { id: number; x: number; z: number; yaw: number; poi: number }
export interface Call { r: number; t: number; alone: number; spawned: number; end?: string }
export const RADIO_AT = new Set(['police', 'military', 'clinic', 'warehouse', 'hospital']);
export const CALL = { time: 60, radius: 13, giveUp: 30, fall: 7 };

/** One radio per key place, in a clear spot near the middle. Same world, same spots, in every copy of the game. */
export function placeRadios(sim: Sim) {
  for (const q of sim.map.pois) if (RADIO_AT.has(q.kind)) {
    let best: { x: number; z: number; d: number; inside: boolean } | null = null;
    for (let b = -24; b <= 24; b++) for (let a = -24; a <= 24; a++) {
      const x = Math.floor(q.x) + a * 0.5 + 0.25, z = Math.floor(q.z) + b * 0.5 + 0.25, d = a * a + b * b, inside = sim.indoors(x, z);
      if (best && ((best.inside && !inside) || (best.inside === inside && d >= best.d))) continue;
      let room = true; for (let v = -2; v <= 2 && room; v++) for (let u = -2; u <= 2 && room; u++) room = sim.nav.isOpen(x + u * 0.5, z + v * 0.5);
      if (room && !cluttered(sim, x, z, 0.55)) best = { x, z, d, inside };
    }
    if (!best) continue;
    const r: Radio = { id: sim.radios.length, x: best.x, z: best.z, yaw: 0, poi: q.id }; sim.radios.push(r);
    sim.stream.addSolid({ x: r.x, z: r.z, yaw: 0, mat: 'wood', kind: 'static', boxes: [[0.42, 0.4, 0.26, 0.4]], look: 'radio' });
  }
}
/** Players who are out of the game and waiting for a rescue. */
export const lost = (sim: Sim) => [...sim.players.values()].filter(p => !p.alive);

export function startCall(sim: Sim, r: Radio) {
  const end = lost(sim).length ? null : readyEnding(sim);
  if (sim.call || (!lost(sim).length && !end)) return;
  sim.call = { r: r.id, t: 0, alone: 0, spawned: 0, end: end?.id };
  if (end) sim.banner(end.call ?? 'They answered', `Hold the radio for ${CALL.time} seconds. They heard it out there too`);
  else sim.banner('Help is coming', `Stay near the radio for ${CALL.time} seconds. You weren’t the only ones listening`);
  sim.emit({ t: 'sound', id: 'radio', x: r.x, z: r.z }); sim.noise(r.x, r.z, 80);
}
export function updateCall(sim: Sim, dt: number) {
  const c = sim.call!, r = sim.radios[c.r], rng = sim.rng;
  const near = [...sim.players.values()].some(p => p.alive && !p.down && !p.away && Math.hypot(p.x - r.x, p.z - r.z) < CALL.radius);
  if (near) { c.t += dt; c.alone = 0; } else if ((c.alone += dt) > CALL.giveUp) { sim.call = null; sim.banner('Signal lost', 'Nobody stayed with the radio'); return; }
  if (sim.tick % 120 === 0) { sim.noise(r.x, r.z, 70); sim.emit({ t: 'sound', id: 'radio', x: r.x, z: r.z }); }
  const crew = [...sim.players.values()].filter(p => p.alive && !p.away).length, want = (9 + 3 * sim.day) * (1 + 0.4 * (crew - 1)) * Math.min(1, c.t / (CALL.time * 0.8));
  if (c.spawned < want && sim.zombies.length < 150 && sim.tick % 12 === 0) {
    const s = sim.findSpot(r.x, r.z, 28, 40), type: ZType = rng.next() < CYCLE.runners(sim.day + 1) ? 'runner' : 'walker';
    c.spawned++; if (s) spawnZombie(sim, type, s.x, s.z, true);
  }
  if (c.t < CALL.time) return;
  sim.call = null;
  if (c.end) { endStory(sim, c.end); sim.emit({ t: 'plane', x: r.x, z: r.z, yaw: rng.range(0, 6.28) }); return; }
  const back = lost(sim); back.forEach((p, i) => dropIn(sim, p, r.x + Math.sin(i * 2.1) * 3, r.z + Math.cos(i * 2.1) * 3));
  sim.emit({ t: 'plane', x: r.x, z: r.z, yaw: rng.range(0, 6.28) });
  sim.banner(`${back.map(p => p.name).join(' and ')} ${back.length > 1 ? 'are' : 'is'} back`, 'Coming down by parachute');
}
/** Back in the fight, with a pistol and not much else. */
function dropIn(sim: Sim, p: Player, x: number, z: number) {
  Object.assign(p, {
    alive: true, down: 0, helped: 0, downs: 0, hp: 80, stamina: 100, bleed: 0, pain: 0, wHead: 0, wBody: 0, wArmL: 0, wArmR: 0, wLegL: 0, wLegR: 0, numb: 0, dope: 0, mend: 0, winded: false, air: CALL.fall, crouch: 0, prone: 0, lean: 0, yawVel: 0, stumble: 0, fallen: 0,
    guns: [null, null, makeGun('pistol')], cur: 2, nextGun: -1, swap: 0, pump: 0, reload: null, light: sim.phase === 'night',
    inv: [makeItem('pistolMag'), makeItem('pistolMag'), makeItem('pistolMag'), makeItem('pistolMag'), makeItem('bandage', 2)], pack: null, vest: null,
  });
  sim.teleport(p, x, z);
}
