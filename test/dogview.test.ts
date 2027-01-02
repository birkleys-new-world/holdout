import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { Dog } from '../src/sim/dog.ts';
import type { Sim } from '../src/sim/sim.ts';
import { DOG_CALLS, warning } from '../src/view/dogcalls.ts';
import { DogView, jerk } from '../src/view/dog.ts';

test('bark and alarm cannot be mistaken for each other', () => {
  const { bark, alarm } = DOG_CALLS, rate = (c: typeof bark) => (c.at.length - 1) / (c.at[c.at.length - 1] - c.at[0]);
  assert.ok(bark.at.length >= 2 && bark.at.length <= 3);
  assert.ok(rate(alarm) > rate(bark) * 3, 'alarm is far faster');
  assert.ok(alarm.f0 > bark.f0 * 2 && alarm.f1 > bark.f0, 'and far higher');
  for (let i = 1; i < bark.at.length; i++) assert.ok(bark.at[i] - bark.at[i - 1] - bark.dur > 0.25, 'woofs stand apart');
  for (let i = 1; i < alarm.at.length; i++) assert.ok(alarm.at[i] - alarm.at[i - 1] <= alarm.dur, 'no gaps');
  assert.ok(warning('bark') && warning('alarm') && !warning('whine'));
});

test('the head jerks once for each bark', () => {
  for (const say of ['bark', 'alarm'] as const) for (const at of DOG_CALLS[say].at) assert.ok(jerk(say, at + DOG_CALLS[say].dur * 0.25) > 0.9);
  assert.equal(jerk('bark', 0.45), 0); assert.equal(jerk('bark', 99), 0);
});

const dog: Dog = { id: 1, name: 'Belka', look: 0, x: 0, z: 0, yaw: 0, hp: 70, state: 'stray', mood: 'idle', by: 0, hush: 0 };
const game = (list: Dog[]) => ({ dogs: { list }, players: new Map([[1, { x: 0, z: -1.5, px: 0, pz: -1.5, car: -1, high: 0, crouch: 0 }]]) }) as unknown as Sim;
const run = (v: DogView, sim: Sim, n = 90) => { for (let i = 0; i < n; i++) v.update(sim, 1 / 30, i / 30, () => true); };
const box = (v: DogView) => { const g = v.views.get(1)!.rig.g; g.updateMatrixWorld(true); return new THREE.Box3().setFromObject(g); };

test('stands at about 0.6 m, curls up low, lies on its side when dead, never through the floor', () => {
  const scene = new THREE.Scene(), view = new DogView(scene), d = { ...dog }, sim = game([d]);
  run(view, sim);
  const head = () => view.views.get(1)!.rig.head.getWorldPosition(new THREE.Vector3()).y, stand = box(view), up = head();
  assert.ok(stand.max.y > 0.65 && stand.max.y < 1.05, `ears at ${stand.max.y}`); assert.ok(stand.min.y > -0.08, `paws at ${stand.min.y}`);
  d.mood = 'alarm'; run(view, sim); box(view); assert.ok(head() < up - 0.15, 'head low in alarm'); assert.ok(view.views.get(1)!.rig.hackles.visible);
  d.mood = 'rest'; run(view, sim); const rest = box(view); assert.ok(rest.max.y < 0.55, `curled ${rest.max.y}`); assert.ok(rest.min.y > -0.12, `curled bottom ${rest.min.y}`);
  d.state = 'dead'; run(view, sim); const dead = box(view); assert.ok(dead.max.y < 0.55, `dead ${dead.max.y}`); assert.ok(dead.min.y > -0.12, `dead bottom ${dead.min.y}`);
});

test('co-op steps are smoothed, a rope joins it to its leader, and it is cleared away', () => {
  const scene = new THREE.Scene(), view = new DogView(scene), d: Dog = { ...dog, state: 'lead', by: 1 }, sim = game([d]);
  run(view, sim, 2); const v = view.views.get(1)!;
  assert.ok(v.rope.visible && v.rig.g.visible);
  d.z = 1; run(view, sim, 1); assert.ok(v.rig.g.position.z > 0 && v.rig.g.position.z < 1); assert.ok(v.gait > 0, 'legs go as it moves');
  d.state = 'stray'; d.by = 0; run(view, sim, 1); assert.ok(!v.rope.visible);
  view.update(sim, 1 / 30, 0, () => false); assert.ok(!v.rig.g.visible);
  sim.dogs.list.length = 0; run(view, sim, 1); assert.equal(view.views.size, 0); assert.equal(scene.children.length, 0);
});
