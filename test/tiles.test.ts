// The endless map: tiles beyond the starting one, built from the seed as players walk.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt, cellX, cellZ } from '../src/sim/structures.ts';
import { tileOf } from '../src/sim/tiles.ts';

await RAPIER.init();

const inTile = (i: number, j: number) => (o: { x: number; z: number }) => tileOf(o.x) === i && tileOf(o.z) === j;
const FAMILY_KINDS = ['store', 'garage', 'gas', 'farm', 'warehouse', 'cabin', 'hamlet'];
const surname = (n: string) => /\[(\p{L}+?)(?:'s | farm\b| depot\b|ka village\b)/u.exec(n)?.[1];
/** Positions of everything generated on the starting map, as numbers that don't depend on how cells are numbered. */
function layout(s: Sim) { // barricades at stairs are only planned, so they are left out
  let h = 2166136261; const add = (v: number) => { h = Math.imul(h ^ (Math.round(v * 8) | 0), 16777619); };
  for (const b of s.st.blocks) if (inTile(0, 0)(b) && !s.floors.bars.has(b.cell)) { add(cellX(b.cell)); add(cellZ(b.cell)); add(b.row); }
  for (const c of s.containers.filter(inTile(0, 0))) { add(c.x); add(c.z); add(c.items.length); }
  for (const t of s.map.trees.filter(inTile(0, 0))) { add(t.x); add(t.z); }
  add(s.map.start.x); add(s.map.start.z);
  return h >>> 0;
}

test('endless map: the starting map is exactly what it was, and has no family name twice', () => {
  // Pinned when fuel cans joined the loot tables; without them these were the values from before the endless map (8918f1e). Re-pinned when rareFinds added items to containers: with it switched off the older values still held, so nothing moved. If these move, every existing seed's start area moved.
  // Re-pinned when fields came: no trees grow in them and a body lies in some. With no fields (FIELDS.room = 99) the older values still hold: 4231215379, 1219474728, 2637665054.
  // Anything that changes how many random numbers worldgen draws (loot tables included) moves them; re-pin only on purpose. Last on purpose: towns with their own streets, new rooms and woods that cross tile edges. Then the hospital: with it switched off (no BIGS) the older values still hold: 3211695040, 3970432162, 1228996080. Then the apartments: with only the hospital in BIGS they are still 2910019159, 3253835551, 3802439673. Then the school: without it 2865124632, 1724274871, 3385475017. Then the fire station: without it 3908855692, 418404352, 3454024083.
  // Re-pinned when loot came to depend on the place (loot.ts): only item counts moved. With add(c.items.length) left out, 8463e34 and this give the same 3119737582, 2827799748, 3551084996, with the same number of containers.
  // And when half as many flats were bare, and flat keys were hidden about the map: what moved is in the apartment block's own ground floor. Outside it every container of 2d80b4a stands where it did but one (seed 7), and the trees but one.
  const want: Record<number, number> = { 1: 3491134500, 7: 3818774817, 1234: 860337278 };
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
    assert.ok(pois.length >= 12, `tile ${i},${j} has places: ${pois.length}`);
    assert.equal(new Set(fam).size, fam.length, `tile ${i},${j}: ${fam}`);
    assert.ok(a.containers.filter(inTile(i, j)).length > 40, `boxes ${a.containers.filter(inTile(i, j)).length}`);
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

test('endless map: regions look and feel different, keep their places, and highways meet at every tile edge', async () => {
  const { regionOf, riverOf, TILE } = await import('../src/sim/tiles.ts');
  const { GROUND } = await import('../src/sim/worldgen.ts');
  const s = new Sim(7), seen = new Map<string, [number, number]>();
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if ((i || j) && !seen.has(regionOf(7, i, j))) seen.set(regionOf(7, i, j), [i, j]);
  for (let j = -3; j <= 3 && seen.size < 5; j++) for (let i = -6; i <= 6; i++) if (!seen.has(regionOf(7, i, j))) seen.set(regionOf(7, i, j), [i, j]);
  assert.deepEqual([...seen.keys()].sort(), ['bog', 'hills', 'river', 'taiga', 'tundra']);
  const must: Record<string, string[]> = { taiga: ['town', 'logging'], tundra: ['weather', 'herders'], bog: ['town', 'compressor'], river: ['town', 'pier', 'fishing'], hills: ['mine', 'radar', 'gulag'] };
  for (const [reg, [i, j]] of seen) {
    s.addTile(i, j);
    const kinds = new Set(s.map.pois.filter(inTile(i, j)).map(p => p.kind)), page = s.pages.pages.get((j + 32768) * 65536 + i + 32768)!;
    for (const k of must[reg]) assert.ok(kinds.has(k as any), `${reg} at ${i},${j} has a ${k}: ${[...kinds]}`);
    const share = (t: number) => page.reduce((n, v) => n + (v === t ? 1 : 0), 0) / page.length;
    if (reg === 'tundra') assert.ok(share(GROUND.tundra) > 0.3 && s.map.trees.filter(inTile(i, j)).length < 400, 'open tundra');
    if (reg === 'bog') assert.ok(share(GROUND.bog) > 0.15);
    if (reg === 'hills') assert.ok(share(GROUND.gravel) > 0.1 && s.map.rocks.filter(inTile(i, j)).length > 150);
    if (reg === 'river') { assert.ok(riverOf(7, i) && share(GROUND.water) > 0.02); assert.ok(s.map.pois.filter(inTile(i, j)).every(p => !s.nav.isOpen(p.x, p.z) || s.groundAt(cellAt(p.x, p.z)) !== GROUND.water)); }
  }
  // Every highway end on an edge shared by two built tiles meets the other tile's highway.
  const built = new Set(s.tiles.map(t => `${t.i},${t.j}`)), ends = s.map.roads.filter(r => r.paved && r.width === 8).flatMap(r => [r.pts[0], r.pts[r.pts.length - 1]]);
  let checked = 0;
  for (const e of ends) {
    const ex = ((e.x + TILE / 2) % TILE + TILE) % TILE, ez = ((e.z + TILE / 2) % TILE + TILE) % TILE, i = Math.floor((e.x + TILE / 2) / TILE), j = Math.floor((e.z + TILE / 2) / TILE);
    const other = ex < 3 ? `${i - 1},${j}` : ex > TILE - 3 ? `${i + 1},${j}` : ez < 3 ? `${i},${j - 1}` : ez > TILE - 3 ? `${i},${j + 1}` : null;
    if (!other || !built.has(other) || !built.has(`${i},${j}`)) continue;
    checked++; assert.ok(ends.some(f => f !== e && Math.hypot(f.x - e.x, f.z - e.z) < 4), `road end at ${e.x.toFixed(0)},${e.z.toFixed(0)} meets the next tile`);
  }
  assert.ok(checked >= 2, `checked ${checked}`);
});

test('endless map: pricing only what a new tile adds gives the same nav costs as pricing everything; fog follows you onto new tiles', async () => {
  const { Nav } = await import('../src/sim/nav.ts'); const { tileKey } = await import('../src/sim/tiles.ts');
  const s = new Sim(5); for (const [i, j] of [[1, 0], [1, 1], [0, 1], [-1, 0]]) s.addTile(i, j);
  const full = new Nav(s.st), all = [...s.st.cells.keys(), ...s.st.solid];
  for (const t of s.tiles) full.addTile(t.i, t.j, []); for (const t of s.tiles) full.addTile(t.i, t.j, all);
  for (const t of s.tiles) assert.ok(Buffer.from(s.nav.cost.pages.get(tileKey(t.i, t.j))!).equals(Buffer.from(full.cost.pages.get(tileKey(t.i, t.j))!)), `tile ${t.i},${t.j}`);
  const p = s.addPlayer(1), q = s.openNear(512, 470); s.teleport(p, q.x, q.z); s.explore(p);
  const page = s.fog.get(tileKey(1, 1))!; assert.ok(page.reduce((n, v) => n + v, 0) > 20, 'fog lifts on tile 1,1');
  assert.ok(!s.fog.get(tileKey(0, 1))?.some(Boolean), 'and nowhere else');
});
