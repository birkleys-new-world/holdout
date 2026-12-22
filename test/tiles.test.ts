// The endless map: tiles beyond the starting one, built from the seed as players walk.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellX, cellZ } from '../src/sim/structures.ts';
import { tileOf } from '../src/sim/tiles.ts';

await RAPIER.init();

const inTile = (i: number, j: number) => (o: { x: number; z: number }) => tileOf(o.x) === i && tileOf(o.z) === j;
const FAMILY_KINDS = ['store', 'garage', 'gas', 'farm', 'warehouse', 'cabin', 'hamlet'];
const surname = (n: string) => /\[(\p{L}+?)(?:'s | farm\]| depot\]|ka village\])/u.exec(n)?.[1];
/** Positions of everything generated on the starting map, as numbers that don't depend on how cells are numbered. */
function layout(s: Sim) {
  let h = 2166136261; const add = (v: number) => { h = Math.imul(h ^ (Math.round(v * 8) | 0), 16777619); };
  for (const b of s.st.blocks) if (inTile(0, 0)(b)) { add(cellX(b.cell)); add(cellZ(b.cell)); add(b.row); }
  for (const c of s.containers.filter(inTile(0, 0))) { add(c.x); add(c.z); add(c.items.length); }
  for (const t of s.map.trees.filter(inTile(0, 0))) { add(t.x); add(t.z); }
  add(s.map.start.x); add(s.map.start.z);
  return h >>> 0;
}

test('endless map: the starting map is exactly what it was, and has no family name twice', () => {
  // Values from main before the endless map (8918f1e, computed with that code): if these move, every existing seed's start area moved.
  // Anything that changes how many random numbers worldgen draws (loot tables included) moves them; re-pin only on purpose.
  const want: Record<number, number> = { 1: 2097849030, 7: 3262837144, 1234: 3799867897 };
  for (const seed of [1, 7, 1234]) {
    const s = new Sim(seed);
    assert.equal(layout(s), want[seed], `seed ${seed} start area moved`);
    const fam = s.map.pois.filter(p => FAMILY_KINDS.includes(p.kind)).map(p => surname(p.name));
    assert.ok(fam.length >= 17 && fam.every(Boolean)); assert.equal(new Set(fam).size, fam.length, `seed ${seed}: ${fam}`);
  }
});

test('endless map: new tiles come from the seed, whatever order they are built in', () => {
  const a = new Sim(7), b = new Sim(7), n0 = a.containers.length, t0 = layout(a);
  a.addTile(1, 0); a.addTile(0, -1); b.addTile(0, -1); b.addTile(1, 0);
  assert.equal(layout(a), t0, 'building tiles leaves the start alone');
  assert.deepEqual(a.tiles.map(t => [t.i, t.j]), [[0, 0], [1, 0], [0, -1]]); assert.equal(a.tiles[1].c, n0);
  for (const [i, j] of [[1, 0], [0, -1]]) {
    const key = (s: Sim) => [s.containers.filter(inTile(i, j)).map(c => `${c.kind}${c.x},${c.z}:${c.items.map(k => k.id)}`).sort(), s.map.trees.filter(inTile(i, j)).map(t => `${t.x},${t.z}`).sort(), s.st.blocks.filter(inTile(i, j)).length];
    assert.deepEqual(key(a), key(b));
    const pois = a.map.pois.filter(inTile(i, j)), fam = pois.filter(p => FAMILY_KINDS.includes(p.kind)).map(p => surname(p.name));
    assert.ok(pois.some(p => p.kind === 'town') && pois.some(p => p.kind === 'military'), `tile ${i},${j} has a town and a base`);
    assert.equal(new Set(fam).size, fam.length, `tile ${i},${j}: ${fam}`);
    assert.ok(a.containers.filter(inTile(i, j)).length > 150 && a.map.trees.filter(inTile(i, j)).length > 500);
    assert.ok(a.map.pois.every((p, k) => p.id === k));
  }
  // A third sim building them in the same order matches the first one exactly, ids and all.
  const c = new Sim(7); c.addTile(1, 0); c.addTile(0, -1);
  assert.deepEqual(c.containers.map(k => [k.id, k.kind, k.x, k.z]), a.containers.map(k => [k.id, k.kind, k.x, k.z]));
});

test('endless map: walking towards the old edge builds the next tile, and you can walk on into it', () => {
  const s = new Sim(3), p = s.addPlayer(1), q = s.openNear(236, s.map.start.z);
  s.teleport(p, q.x, q.z);
  const run = (n: number) => { for (let i = 0; i < n; i++) s.step(new Map([[1, emptyInput()]])); };
  run(31); assert.ok(s.pages.has(1, 0), 'tile east was built');
  const far = s.openNear(330, q.z); assert.ok(far.x > 300 && s.nav.isOpen(far.x, far.z));
  s.teleport(p, far.x, far.z); run(60);
  assert.ok(p.x > 300 && p.alive, `stands at ${p.x}`); assert.ok(s.stream.at(p.x, p.z).active, 'physics loaded out there');
  assert.ok(p.body.translation().y > 0.3, 'standing on ground');
});
