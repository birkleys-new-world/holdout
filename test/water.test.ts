// Rivers and lakes: wading slows everyone, is loud, and puts fire out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.ts';
import { cellAt } from '../src/sim/structures.ts';
import { riverOf, tileOf, TILE } from '../src/sim/tiles.ts';
import { depthAt, isWater, speedIn, splashNoise, WADE } from '../src/sim/water.ts';
import { GROUND } from '../src/sim/worldgen.ts';
import { spawnZombie } from '../src/sim/zombies.ts';
import { yard } from './yard.ts';

test('a river is shallow at the edges, deep in the middle, and roads cross it dry', () => {
  let seed = 1, i = 0;
  find: for (; seed < 50; seed++) for (i of [1, -1, 2, -2]) if (riverOf(seed, i)) break find;
  const sim = new Sim(seed); sim.addTile(i, 0); const rv = riverOf(seed, i)!;
  let deepest = 0, edge = 1, wet = 0;
  for (let z = -200; z <= 200; z += 4) {
    const mid = rv.x(z); if (!isWater(sim, mid, z)) continue;
    wet++; deepest = Math.max(deepest, depthAt(sim, mid, z));
    for (let x = mid - rv.w(z); x < mid; x += 0.5) if (isWater(sim, x, z)) { edge = Math.min(edge, depthAt(sim, x, z)); break; }
  }
  assert.ok(wet > 50); assert.equal(deepest, 1); assert.ok(edge < WADE.prone);
  // Every road point near the river bed is on dry deck, not in the water.
  let crossing = 0;
  for (const road of sim.map.roads.filter(r => r.paved)) for (const q of road.pts) if (tileOf(q.x) === i && tileOf(q.z) === 0 && Math.abs(q.x - rv.x(q.z)) < rv.w(q.z) / 2 && Math.abs(q.z) < TILE / 2) { crossing++; assert.notEqual(sim.groundAt(cellAt(q.x, q.z)), GROUND.water); assert.equal(depthAt(sim, q.x, q.z), 0); }
  assert.ok(crossing > 0, 'the highway crosses the river');
});

test('wading slows you, stops sprinting and lying down, but never stops you', () => {
  const speed = (wet: boolean) => { const y = yard(); y.ground.wet = wet; y.run(1.2, { mz: 1, sprint: true }); return y.p.speed; };
  const dry = speed(false), wet = speed(true);
  assert.ok(wet > 0.8 && wet < dry * 0.45, `${wet} against ${dry}`); assert.ok(speedIn(1) > 0.3);
  const y = yard(); y.ground.wet = true; y.run(1, { prone: true }); assert.equal(y.p.prone, 0);
  y.ground.wet = false; y.run(1.5, { prone: true }); assert.equal(y.p.prone, 1);
  y.ground.wet = true; y.run(1.5, { prone: true }); assert.equal(y.p.prone, 0, 'you get up out of deep water');
  assert.ok(y.p.alive && y.p.hp === 100);
});

test('splashing carries further than walking, and going carefully is quiet', () => {
  const loudest = (wet: boolean, slow: boolean) => { const y = yard(); y.ground.wet = wet; y.run(3, { mz: 1, slow }); assert.ok(y.log.some(e => e.t === 'step' && !!e.wet === wet)); return Math.max(...y.heard); };
  assert.ok(loudest(true, false) > loudest(false, false)); assert.ok(loudest(true, true) < loudest(true, false) / 2);
  assert.ok(splashNoise(1, false, false, 1) < splashNoise(1, false, false), 'rain covers it');
});

test('zombies wade slowly too', () => {
  const chase = (wet: boolean) => {
    const y = yard(); y.sim.dev.god = true; y.ground.wet = wet;
    const z = spawnZombie(y.sim, 'walker', y.p.x, y.p.z + 11, true), z0 = z.z; y.run(3);
    return z0 - z.z;
  };
  const dry = chase(false), wet = chase(true);
  assert.ok(wet > 0 && wet < dry * 0.7, `${wet} against ${dry}`);
});

test('water puts out a burning player or zombie, and fire bottles do not pool on it', () => {
  const y = yard(); y.sim.dev.god = true; y.ground.wet = true;
  const z = spawnZombie(y.sim, 'walker', y.p.x + 3, y.p.z + 3, false); y.sim.fire.ignite(z); y.p.fire = 5;
  y.run(0.3); assert.equal(y.p.fire, 0); assert.equal(z.fire, 0);
  y.sim.fire.splash(y.p.x, y.p.z + 6); assert.equal(y.sim.fire.flames.size, 0);
});
