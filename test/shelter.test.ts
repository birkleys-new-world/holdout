// What nights are about, in real generated worlds: keep quiet in a lone hut and nobody comes; make a racket in a house in town and they do.
// Nothing is placed by hand here. If these fail, the numbers in config.ts (NIGHT, DEAD) are wrong, not the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { makeGun } from '../src/sim/items.ts';
import { flat } from '../src/sim/levels.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';

await RAPIER.init();

const SEEDS = [1, 2, 3, 4, 7];
function settle(seed: number, where: 'hut' | 'town') {
  const sim = new Sim(seed), town = sim.map.pois.find(q => q.kind === 'town')!, mid = (b: { x0: number; x1: number; z0: number; z1: number }) => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 });
  const off = (b: Parameters<typeof mid>[0]) => { const m = mid(b); return Math.hypot(m.x - town.x, m.z - town.z); }, near = (b: Parameters<typeof mid>[0]) => { const m = mid(b); return Math.min(...sim.map.buildings.filter(o => o !== b).map(o => Math.hypot(mid(o).x - m.x, mid(o).z - m.z))); };
  // The hut: the cabin with the most room between it and the next building. The house: the one nearest the middle of the town.
  const b = where === 'hut' ? sim.map.buildings.filter(b => b.kind === 'cabin' && off(b) > 130).sort((a, b) => near(b) - near(a))[0] : sim.map.buildings.filter(b => b.kind === 'house').sort((a, b) => off(a) - off(b))[0];
  const m = mid(b), p = sim.addPlayer(1, m.x, m.z); { const s = sim.openNear(m.x, m.z); sim.teleport(p, s.x, s.z); } assert.ok(sim.indoors(p.x, p.z), `${where} ${seed}: inside`);
  const around = () => { let n = 0; for (const z of sim.zombies) if (Math.hypot(flat(z.x) - p.x, z.z - p.z) < 60) n++; return n + (({ still, walking }) => still + walking)(sim.stream.count(p.x, p.z, 60)); };
  return { sim, p, around, off: off(b), near: near(b) };
}
const night = (sim: Sim, inp: (t: number) => Partial<PlayerInput>, each: () => void) => { sim.phaseT = 0.01; let t = 0; do { const p = sim.players.get(1)!; sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 3, ...inp(t++) }]])); sim.events.length = 0; each(); } while (sim.phase === 'night' && !sim.over); };
const hut = new Map<number, number>();

test('quiet, dark and still in a lone hut: the first two nights pass and nobody knows you are there', () => {
  for (const seed of SEEDS) {
    const { sim, p, around, off, near } = settle(seed, 'hut'), at = around(); hut.set(seed, at); let aware = 0, most = 0, close = 1e9; const line: string[] = [];
    for (const n of [1, 2]) {
      assert.equal(sim.day, n); night(sim, () => ({ crouch: true }), () => { if (sim.tick % 30) return; aware = Math.max(aware, sim.zombies.filter(z => z.aware).length); most = Math.max(most, around()); for (const z of sim.zombies) close = Math.min(close, Math.hypot(flat(z.x) - p.x, z.z - p.z)); });
      line.push(`night ${n}: ${100 - p.hp} damage, ${aware} aware, nearest ${close.toFixed(0)} m`);
    }
    console.log(`   hut ${seed}: ${off.toFixed(0)} m from town, next building ${near.toFixed(0)} m; ${at} within 60 m at dusk, ${most} at most; ${line.join('; ')}`);
    assert.equal(p.hp, 100, `seed ${seed}`); assert.equal(aware, 0, `seed ${seed}`);
  }
});

test('firing away in a house in town: they come, the first night, and they hurt you', () => {
  for (const seed of SEEDS) {
    const { sim, p, around } = settle(seed, 'town'), at = around(); p.guns[0] = makeGun('carbine'); p.cur = 0; sim.dev.ammo = true; let aware = 0, most = 0, first = 0, t = 0;
    night(sim, k => ({ fire: k % 90 < 3, reload: k % 900 === 450 }), () => { t++; if (!first && p.hp < 100) first = t / 60; if (sim.tick % 30) return; aware = Math.max(aware, sim.zombies.filter(z => z.aware).length); most = Math.max(most, around()); });
    console.log(`   town ${seed}: ${at} within 60 m at dusk, ${most} at most, ${aware} aware at once, first hurt after ${first.toFixed(0)} s, ${p.alive ? `${(100 - p.hp).toFixed(0)} damage by dawn` : `dead after ${(t / 60).toFixed(0)} s`}`);
    assert.ok(first > 0, `seed ${seed}: reached and hurt`); assert.ok(aware > 0); assert.ok(at > 2 * hut.get(seed)!, `seed ${seed}: ${at} in town, ${hut.get(seed)} at the hut`);
  }
});

test('clearing the house first does not save you: the rest of the town hears the shots and walks in', () => {
  for (const seed of SEEDS) {
    const { sim, p } = settle(seed, 'town'), inside = (x: number, z: number) => Math.hypot(flat(x) - p.x, z - p.z) < 14;
    for (const z of [...sim.zombies]) if (inside(z.x, z.z)) sim.removeZombie(z); for (const c of sim.stream.chunks.values()) c.pop = c.pop.filter(q => !inside(q.x, q.z)); // what a careful player does by day
    p.guns[0] = makeGun('carbine'); p.cur = 0; sim.dev.ammo = true; let first = 0, t = 0; night(sim, k => ({ fire: k % 90 < 3, reload: k % 900 === 450 }), () => { t++; if (!first && p.hp < 100) first = t / 60; });
    console.log(`   town ${seed}, house cleared: first hurt after ${first.toFixed(0)} s, ${p.alive ? `${(100 - p.hp).toFixed(0)} damage by dawn` : `dead after ${(t / 60).toFixed(0)} s`}`); assert.ok(first > 0, `seed ${seed}`);
  }
});
