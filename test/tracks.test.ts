// Footprints and blood trails: the marks themselves (caps, fading, which one leads on), then one real world.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt } from '../src/sim/structures.ts';
import { BLOOD, CAP, DRAG, fresh, PRINT, Ring, STRIDE, TRAIL, Tracks, wear, WIRE, type Mark } from '../src/sim/tracks.ts';
import { GROUND } from '../src/sim/worldgen.ts';
import { spawnZombie } from '../src/sim/zombies.ts';
import { Replica } from '../src/net/replica.ts';
import { Room, type Seat } from '../src/net/room.ts';
import { PROTOCOL, type ToClient } from '../src/net/protocol.ts';

const count = (r: Ring) => [...r.all()].length;
const near = (r: Ring, x: number, z: number, d: number) => { const out: Mark[] = []; r.near(x, z, d, m => out.push(m)); return out; };

test('the rings are capped: the oldest mark makes room, and a horde never wipes out a player’s trail', () => {
  const t = new Tracks(); t.lay(PRINT, 0, 0, 0, 1, 1);
  for (let i = 0; i < CAP.zombie * 3; i++) t.lay(PRINT, i % 50, 100, 0, 2, 1, true);
  assert.equal(count(t.zombie), CAP.zombie); assert.equal(near(t.player, 0, 0, 1).length, 1);
  for (let i = 1; i <= CAP.player + 10; i++) t.lay(PRINT, i, 0, 0, 3, 1);
  assert.equal(count(t.player), CAP.player); assert.equal(near(t.player, 0, 0, 5).length, 0, 'gone from the grid too'); assert.equal(near(t.player, CAP.player + 10, 0, 0.5).length, 1);
  for (let i = 0; i < CAP.blood + 5; i++) t.lay(BLOOD, 0, 0, 0, 4, 1);
  assert.equal(count(t.blood), CAP.blood); assert.equal([...t.player.all()][0].x, 11, 'oldest first');
});

test('falling snow and wind bury prints, rain washes blood, and blood outlasts prints in snow', () => {
  const still = { rain: 0, snow: 0, wind: 0 }, snowing = { rain: 0, snow: 0.7, wind: 0.25 }, rain = { rain: 0.7, snow: 0, wind: 0.25 }, blow = { rain: 0, snow: 0, wind: 0.9 };
  const lasts = (kind: number, air: typeof still, depth = 0.7) => { let s = 1, t = 0; while (s >= TRAIL.faint) { s = wear(kind, s, 1, air, depth); t++; } return t; };
  assert.ok(lasts(PRINT, snowing) < lasts(PRINT, still) / 3); assert.ok(lasts(PRINT, blow) < lasts(PRINT, still)); assert.ok(lasts(PRINT, still) > TRAIL.fresh[PRINT]);
  assert.ok(lasts(BLOOD, snowing) > lasts(PRINT, snowing) * 2); assert.ok(lasts(BLOOD, rain, 0) < lasts(BLOOD, still, 0) / 3); assert.ok(lasts(PRINT, still, 0) < 60, 'melted away');
});

test('the trail leads to newer marks only, never to stale, buried or zombie ones', () => {
  const t = new Tracks(), a = t.lay(PRINT, 0, 0, 0, 10, 1), b = t.lay(PRINT, 1, 0, 0, 11, 1), c = t.lay(DRAG, 2.5, 0, 0, 12, 1); t.lay(PRINT, 8, 0, 0, 13, 1); t.lay(PRINT, 1, 1, 0, 20, 1, true);
  assert.equal(t.next(0, 0, 0, 14, TRAIL.pick), b, 'the newest within reach; drags are noticed like prints');
  assert.equal(t.next(1, 0, b.born, 14, TRAIL.step), c); assert.equal(t.next(2.5, 0, c.born, 14, TRAIL.step), null, 'the next is out of reach');
  assert.equal(t.next(0, 0, c.born, 14, TRAIL.step), null, 'never back to older marks');
  assert.equal(t.next(0, 0, 0, 14, TRAIL.pick, m => m === a), a, 'only what can be got at');
  assert.equal(t.next(0, 0, 0, 12 + TRAIL.fresh[PRINT] + 1, TRAIL.pick), null, 'stale'); b.str = c.str = a.str = TRAIL.faint / 2; assert.ok(!fresh(b, 14)); assert.equal(t.next(0, 0, 0, 14, TRAIL.pick), null, 'buried');
  const drop = t.lay(BLOOD, 3.8, 3, 0, 30, 1); assert.ok(TRAIL.pick[BLOOD] > TRAIL.pick[PRINT]); assert.equal(t.next(3.8, -0.5, 0, 31, TRAIL.pick), drop, 'blood is noticed from farther off');
  assert.ok(TRAIL.fresh[BLOOD] > TRAIL.fresh[PRINT] && TRAIL.lose[BLOOD] < TRAIL.lose[PRINT]);
});

test('packing for a late joiner keeps the newest, their ages and what they were', () => {
  const t = new Tracks(); t.lay(PRINT, -12.5, 7.25, 1, 5, 0.8, false, -1); t.lay(DRAG, 8195, 3, -2, 6, 0.5, true); for (let i = 0; i < CAP.blood; i++) t.lay(BLOOD, i, 0, 0, 100 + i, 1);
  const wire = t.pack(700), u = new Tracks(); u.unpack(wire, 50);
  assert.equal(count(u.blood), WIRE.blood); assert.equal([...u.blood.all()][0].x, CAP.blood - WIRE.blood);
  const p = [...u.player.all()][0], z = [...u.zombie.all()][0];
  assert.deepEqual([p.x, p.z, p.yaw, p.str, p.kind, p.side, p.zombie], [-12.5, 7.25, 1, 0.8, PRINT, -1, false]); assert.ok(Math.abs(50 - p.born - 695) < 0.2);
  assert.deepEqual([z.x, z.kind, z.zombie], [8195, DRAG, true]); assert.ok(JSON.stringify(wire).length < 30000);
});

// --- one real world, shared: making one is slow ------------------------------------------------------------
await RAPIER.init();
const room = new Room('code', 'key'), sent: (string | Uint8Array)[] = [];
let seat: Seat;
const link = { send: (d: string | Uint8Array) => { sent.push(d); }, close() {}, backlog: () => 0 };
seat = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: 'key', token: 'tracks-token', name: 'Ann' })!;
room.message(seat, { t: 'start', seed: 4 });
const sim = room.sim!;
const p = sim.addPlayer(1);
for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); (sim as any).dropAt = -1; sim.dev.god = true; sim.dev.clock = 0; sim.phaseT = 1e6;
const spot = (() => {
  for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z) && [GROUND.grass, GROUND.forest, GROUND.field].includes(sim.groundAt(cellAt(x, z)));
    for (let a = -20; a <= 20 && ok; a++) for (let b = -20; b <= 20 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1 && !sim.indoors(x + a, z + b);
    if (ok) return { x, z };
  }
  throw new Error('no open ground');
})();
const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x + 5, az: p.z, ...inp }]])); sim.events.length = 0; } };
const sky = (k: 'clear' | 'snow') => { sim.setWeather(k); sim.dev.weatherAt = -99; };
const wipe = () => sim.tracks.unpack([], 0);
const all = () => [...sim.tracks.player.all()];

test('walking in snow leaves prints, left and right; clear dry ground takes none; a bandage stops the drips', () => {
  sky('clear'); sim.teleport(p, spot.x, spot.z); run(2, { mx: 1 }); assert.equal(all().length, 0);
  sky('snow'); wipe(); sim.teleport(p, spot.x, spot.z); run(3, { mx: 1 });
  const marks = all(), went = p.x - spot.x; assert.ok(marks.length >= Math.floor(went / STRIDE.walk) - 2 && marks.length <= went / STRIDE.walk + 1, `${marks.length} prints over ${went} m`);
  for (let i = 1; i < marks.length; i++) { assert.equal(marks[i].side, -marks[i - 1].side); assert.ok(Math.abs(marks[i].x - marks[i - 1].x - STRIDE.walk) < 0.15); }
  assert.equal(count(sim.tracks.blood), 0);
  p.bleed = 1; run(3, { mx: 1 }); const n = count(sim.tracks.blood); assert.ok(n >= 3, `${n} drips`);
  p.bleed = 0; run(2, { mx: 1 }); assert.equal(count(sim.tracks.blood), n);
});

test('an unaware zombie follows a fresh trail it stumbles on, and ignores an old one', () => {
  sky('snow'); sim.teleport(p, spot.x - 15, spot.z - 15); run(0.1);
  const try_ = (age: number) => {
    let best = 0;
    // A few zombies: each notices, or loses, a trail by its own luck.
    for (let k = 0; k < 4; k++) {
      wipe(); for (const o of [...sim.zombies]) sim.removeZombie(o); p.x = p.px = spot.x - 15; p.z = spot.z - 15; p.body.setTranslation({ x: p.x, y: 0.9, z: p.z }, true);
      for (let i = 0; i <= 20; i++) sim.tracks.lay(PRINT, spot.x + i * 0.75, spot.z + 1, Math.PI / 2, sim.time - age - (20 - i) * 0.3, 1);
      const o = spawnZombie(sim, 'walker', spot.x, spot.z, false); o.speed = 1.2; o.wanderYaw = 99; o.wanderT = 1e6; o.yaw = Math.PI; // standing with its back to the player
      run(9); assert.ok(!o.aware); best = Math.max(best, o.x - spot.x);
    }
    return best;
  };
  assert.ok(try_(0) > 4, 'walked along it');
  assert.ok(Math.abs(try_(TRAIL.fresh[PRINT] + 5)) < 0.5, 'too old to mean anything');
});

test('marks survive the wire: a late joiner is sent the ones already there', () => {
  wipe(); sim.tracks.lay(PRINT, spot.x, spot.z, 1, sim.time - 3, 0.9); sim.tracks.lay(BLOOD, spot.x + 1, spot.z, 0, sim.time - 8, 1);
  sent.length = 0; room.message(seat, { t: 'ready' });
  const full = sent.map(d => typeof d === 'string' ? JSON.parse(d) as ToClient : null).find(m => m?.t === 'full') as Extract<ToClient, { t: 'full' }>;
  assert.ok(full, 'got the world');
  const rep = new Replica(4, 1, () => {}); rep.full(full);
  const got = [...rep.sim.tracks.player.all()], blood = [...rep.sim.tracks.blood.all()];
  assert.equal(got.length, 1); assert.equal(blood.length, 1);
  assert.ok(Math.abs(got[0].x - spot.x) < 0.1 && Math.abs(rep.sim.time - got[0].born - 3) < 0.2 && Math.abs(rep.sim.time - blood[0].born - 8) < 0.2);
});
