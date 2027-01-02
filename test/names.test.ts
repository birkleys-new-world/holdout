// Every place in a world has its own name, however far you travel and in whatever order.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { FAR_TOWNS, tileNumber, uniqueNames } from '../src/sim/names.ts';
import { Sim } from '../src/sim/sim.ts';
import { tileOf } from '../src/sim/tiles.ts';

await RAPIER.init();

const english = (n: string) => /\[(.+)\]/.exec(n)![1];
const distinct = (names: string[], what: string) => {
  for (const list of [names, names.map(english)]) assert.deepEqual(list.filter((n, k) => list.indexOf(n) !== k), [], what);
};
const RING: [number, number][] = [];
for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) RING.push([i, j]);

test('names: every tile has its own number', () => {
  const all: number[] = [];
  for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) all.push(tileNumber(i, j));
  assert.deepEqual(all.sort((a, b) => a - b), all.map((_, k) => k));
});

test('names: generated worlds repeat no town or place name, and exploration order changes none', () => {
  let towns = 0;
  for (const seed of [1, 2, 7, 42, 1234, 99999]) {
    const s = new Sim(seed);
    for (const [i, j] of RING) s.addTile(i, j);
    distinct(s.map.pois.map(p => p.name), `seed ${seed}`);
    towns += s.map.pois.filter(p => p.kind === 'town').length;
    if (seed !== 7) continue;
    const other = new Sim(seed);
    for (const [i, j] of [...RING].reverse()) other.addTile(i, j);
    const byTile = (sim: Sim) => [[0, 0], ...RING].map(([i, j]) => sim.map.pois.filter(p => tileOf(p.x) === i && tileOf(p.z) === j).map(p => p.name));
    assert.deepEqual(byTile(other), byTile(s));
  }
  assert.ok(towns > 20, `towns seen: ${towns}`);
});

test('names: far travel never runs out of town names', () => {
  distinct([...FAR_TOWNS], 'the pool itself');
  // Naming alone, without building the land: a town and the usual repeats on every tile for 12 tiles each way, across many seeds.
  for (let seed = 1; seed <= 100; seed++) {
    const names: string[] = [];
    for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) {
      const pois = ['town', 'camp', 'camp', 'police'].map(kind => ({ kind, name: kind === 'town' ? 'Северск [North Town]' : `Место [${kind}]` }));
      uniqueNames(seed, i, j, pois);
      names.push(...pois.map(p => p.name));
    }
    distinct(names, `seed ${seed}`);
  }
});
