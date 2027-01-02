// What the weather does to people, zombies, cars and fires: the formulas alone, then a few checks in one real world.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import * as E from '../src/sim/exposure.ts';
import { FOG, STORM } from '../src/sim/weather.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt } from '../src/sim/structures.ts';
import { spawnZombie } from '../src/sim/zombies.ts';
import { GROUND } from '../src/sim/worldgen.ts';

const near = (a: number, b: number, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
const ramp = Array.from({ length: 21 }, (_, i) => i / 20);
/** f never rises (dir -1) or never falls (dir 1) as its input goes from 0 to 1. */
const steady = (f: (v: number) => number, dir: 1 | -1) => ramp.slice(1).forEach((v, i) => assert.ok((f(v) - f(ramp[i])) * dir >= -1e-12, `not monotonic at ${v}`));
const G = GROUND.grass;

test('clear, calm, dry weather changes nothing at all', () => {
  for (const g of Object.values(GROUND)) for (const along of [-1, 0, 1]) {
    // A light breeze and a trace of damp are still "clear".
    for (const v of [0, 0.04]) {
      assert.equal(E.walkFactor(v, v, g, 0.1, along), 1); assert.equal(E.toilFactor(v, v, g, 0.1, along), 1); assert.equal(E.stopFactor(v, g), 1);
      assert.equal(E.shambleFactor(v, v, g), 1); assert.equal(E.hushFactor(v, g), 1); assert.equal(E.gripFactor(v, v, v, g), 1);
      assert.equal(E.sightFactor(v, v, v), 1); assert.equal(E.background(v, v, 0.1), 0); assert.equal(E.dousing(v, v), 0);
      assert.equal(E.carryFactor(0.1, along), 1); assert.equal(E.scentFactor(v, 0.1, 0, along), 1);
    }
  }
  for (const r of [0.6, 6, 16, 60]) assert.equal(E.heardRadius(r, 0), r);
  assert.equal(E.sightRange(3, 1, true, false), 3);
});

test('on foot: mud, snow and wind slow you, by ground, within limits', () => {
  near(E.walkFactor(1, 0, G, 0, 0), 0.9); near(E.walkFactor(0, 1, G, 0, 0), 0.8); near(E.walkFactor(0, 0, G, 1, -1), 0.9); near(E.walkFactor(0, 0, G, 1, 1), 1.04);
  for (const g of [GROUND.road, GROUND.lot]) { assert.ok(E.walkFactor(1, 0, g, 0, 0) > 0.97); assert.ok(E.walkFactor(0, 1, g, 0, 0) > 0.9); }
  for (const g of [GROUND.wood, GROUND.tile, GROUND.concrete]) assert.equal(E.walkFactor(1, 1, g, 0, 0), 1);
  steady(v => E.walkFactor(v, 0, G, 0, 0), -1); steady(v => E.walkFactor(0, v, G, 0, 0), -1); steady(v => E.walkFactor(0, 0, G, v, -1), -1); steady(v => E.walkFactor(0, 0, G, v, 1), 1);
  assert.equal(E.walkFactor(1, 1, G, 1, -1), Math.max(E.MOVE.least, 0.7 * 0.9)); assert.ok(E.walkFactor(1, 1, G, 1, -1) >= 0.63);
  assert.ok(E.toilFactor(0, 1, G, 0, 0) > 1.2 && E.toilFactor(1, 0, G, 0, 0) > 1.1 && E.toilFactor(0, 0, G, 1, -1) > 1.1); assert.equal(E.toilFactor(0, 0, G, 1, 1), 1);
  assert.ok(E.stopFactor(1, GROUND.road) < 1); assert.equal(E.stopFactor(1, GROUND.wood), 1);
  assert.ok(E.shambleFactor(1, 0, G) > E.walkFactor(1, 0, G, 0, 0), 'mud bothers them less'); near(E.shambleFactor(0, 1, G), 0.8);
  assert.ok(E.hushFactor(1, G) < 0.7); steady(v => E.hushFactor(v, G), -1);
});

test('cars lose grip on wet and snow, and a storm grips as it always has', () => {
  near(E.gripFactor(1, 1, 0, GROUND.road), 0.72); near(E.gripFactor(1, 0, 0, G), 0.72);
  steady(v => E.gripFactor(0, v, 0, G), -1); steady(v => E.gripFactor(0, 0, v, G), -1); assert.ok(E.gripFactor(1, 1, 1, G) >= E.GRIP.least);
});

test('sight: the thickest fog and the hardest rain are what they were, and nobody goes blind', () => {
  near(E.sightFactor(1, 0, 0), FOG.zombie); near(E.sightFactor(0, 1, 0), STORM.zombie); assert.ok(E.sightFactor(0, 0, 1) < 0.7);
  for (const i of [0, 1, 2]) steady(v => E.sightFactor(i === 0 ? v : 0, i === 1 ? v : 0, i === 2 ? v : 0), -1);
  const worst = E.sightFactor(1, 1, 1);
  near(E.sightRange(11, worst, false, false), 5); near(E.sightRange(11 * 0.6, worst, false, true), 4); near(E.sightRange(11 * 0.45, worst, true, false), 2.5);
  assert.equal(E.sightRange(2, worst, false, false), 2, 'the floor never raises a range');
});

test('hearing: a storm swallows footsteps, takes about half a middling sound, and barely touches a gunshot', () => {
  const storm = E.background(1, 0, 1);
  assert.equal(storm, 1); assert.ok(E.heardRadius(6, storm) <= 0); near(E.heardRadius(E.HEAR.medium, storm) / E.HEAR.medium, STORM.noise); assert.ok(E.heardRadius(48, storm) > 40);
  for (const r of [1, 6, 16, 48]) { steady(v => E.heardRadius(r, v), -1); assert.ok(E.heardRadius(r + 1, 0.5) > E.heardRadius(r, 0.5), 'louder is never heard less far'); }
  assert.ok(E.background(0, 0, 1) > 0 && E.background(0, 0, 1) < storm);
  assert.ok(E.carryFactor(1, 1) > 1 && E.carryFactor(1, -1) < 1); steady(v => E.carryFactor(v, 1), 1); steady(v => E.carryFactor(v, -1), -1);
});

test('scent stretches downwind, breaks up in gusts and washes out in rain', () => {
  const down = E.scentFactor(0, 1, 0, 1), up = E.scentFactor(0, 1, 0, -1);
  assert.ok(down > 2 && up < 0.5); steady(v => E.scentFactor(0, v, 0, 1), 1); steady(v => E.scentFactor(0, v, 0, -1), -1);
  steady(v => E.scentFactor(0, 1, v, 1), -1); steady(v => E.scentFactor(v, 1, 0, 1), -1); assert.ok(E.scentFactor(1, 0, 0, 0) < 0.4);
  assert.ok(E.scentFactor(0, 0.9, 0.8, 1) > E.scentFactor(0, 0.9, 0.8, -1));
});

test('rain and snow put out fires', () => {
  assert.equal(E.dousing(1, 0), 1); assert.ok(E.dousing(0, 1) > 0.4); steady(v => E.dousing(v, 0), 1); steady(v => E.dousing(0, v), 1);
});

// --- one real world, shared: making one is slow ------------------------------------------------------------
await RAPIER.init();
const sim = new Sim(4), p = sim.addPlayer(1);
for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); (sim as any).dropAt = -1; sim.dev.god = true; sim.phaseT = 1e6;
const spot = (() => {
  for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z) && [GROUND.grass, GROUND.forest, GROUND.field].includes(sim.groundAt(cellAt(x, z)));
    for (let a = -20; a <= 20 && ok; a++) for (let b = -20; b <= 20 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1 && !sim.indoors(x + a, z + b);
    if (ok) return { x, z };
  }
  throw new Error('no open ground');
})();
const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 5, ...inp }]])); sim.events.length = 0; } };
/** Weather already fully arrived, ground and all. */
const sky = (k: 'clear' | 'snow' | 'wind' | 'storm' | 'fog') => { sim.setWeather(k); sim.dev.weatherAt = -99; };
const home = () => { sim.teleport(p, spot.x, spot.z); run(0.2); };
const zombie = (x: number, z: number, yaw: number) => { for (const o of [...sim.zombies]) sim.removeZombie(o); const o = spawnZombie(sim, 'walker', x, z, false); o.yaw = o.wanderYaw = yaw; o.speed = 0; return o; };
const noticed = (o: { ht: number; alert: number; aware: boolean }) => o.ht > 0 || o.alert > 0 || o.aware;

test('in a real world: you walk slower in snow, on screen and in the HUD numbers', () => {
  const walk = () => { home(); const { x, z } = p; run(1.5, { mz: 1 }); return Math.hypot(p.x - x, p.z - z); };
  sky('clear'); const dry = walk(); assert.deepEqual({ ...E.feltBy(sim, p) }, { move: 1, sight: 1, hearing: 1, scentX: 0, scentZ: 0 });
  sky('snow'); const deep = walk(); assert.ok(deep < dry * 0.92 && deep > dry * 0.65, `${deep} against ${dry}`);
  const f = E.feltBy(sim, p); assert.ok(f.move < 0.92 && f.sight < 1 && f.hearing < 1);
  assert.ok(E.mireAt(sim, spot.x, spot.z) < 0.9);
});

test('in a real world: the wind takes the smell of blood one way and not the other', () => {
  const smelled = (dir: 1 | -1) => {
    sky('wind'); home(); p.bleed = 1; const a = sim.air(p.x, p.z), dx = a.dx * dir, dz = a.dz * dir;
    const o = zombie(p.x + dx * 6.5, p.z + dz * 6.5, Math.atan2(dx, dz)); // its back to you
    run(0.4); p.bleed = 0; return noticed(o);
  };
  assert.ok(smelled(1), 'downwind'); assert.ok(!smelled(-1), 'upwind');
});

test('in a real world: a storm swallows a footstep and carries a gunshot', () => {
  const hears = (k: 'clear' | 'storm', d: number, loud: number) => { sky(k); home(); const o = zombie(p.x, p.z + d, 0); sim.noise(p.x, p.z, loud); return noticed(o); };
  assert.ok(hears('clear', 3, 6)); assert.ok(!hears('storm', 3, 6)); assert.ok(hears('storm', 30, 48));
});

test('in a real world: fog hides you from the dead, even with your flashlight on', () => {
  const seen = (k: 'clear' | 'fog') => {
    sky(k); sim.startNight(); home(); p.light = true; const o = zombie(p.x, p.z + 12, Math.PI); let m = 0;
    for (let i = 0; i < 20; i++) { run(0.1); m = Math.max(m, o.aware ? 1 : o.sus); } sim.startDay(); sim.phaseT = 1e6; return m;
  };
  const clear = seen('clear'), fog = seen('fog'); assert.ok(clear > 0, 'seen at 12 m on a clear night'); assert.ok(fog < clear / 2, `${fog} in fog against ${clear}`);
});

test('in a real world: lightning shows you up for a moment', () => {
  const seen = (bolt: boolean) => {
    sky('clear'); sim.startNight(); home(); run(1.2); p.light = false; /* any earlier bolt has faded */
    const o = zombie(p.x, p.z + 18, Math.PI); if (bolt) (sim as any).bolt(p.x + 60, p.z); run(0.5);
    const m = o.aware ? 1 : o.sus; sim.startDay(); sim.phaseT = 1e6; return m;
  };
  assert.equal(seen(false), 0); assert.ok(seen(true) > 0); run(1); assert.ok(!sim.flash);
});
