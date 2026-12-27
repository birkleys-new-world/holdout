// The people: every outfit, build and head of hair makes a sound body, the dead lose limbs cleanly, and every walk stays on its feet.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DEFAULT_LOOK, PRESETS, SLOTS } from '../src/sim/cosmetics.ts';
import { JOINTS, P, PARTS, Pose } from '../src/sim/rig.ts';
import { poseZombie } from '../src/sim/rig.ts';
import { BONES } from '../src/view/body.ts';
import { dead, nearest, outfit } from '../src/view/people.ts';

function sound(geo: THREE.BufferGeometry, what: string) {
  const pos = geo.attributes.position, box = new THREE.Box3();
  assert.ok(pos.count > 0, `${what}: empty`);
  for (const k in geo.attributes) { const a = geo.attributes[k].array as ArrayLike<number>; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) assert.fail(`${what}: bad ${k}`); }
  if (geo.index) { const a = geo.index.array; for (let i = 0; i < a.length; i++) if (a[i] >= pos.count) assert.fail(`${what}: bad corner`); }
  geo.computeBoundingBox(); return box.copy(geo.boundingBox!);
}

test('every item, build, hair and kit makes a sound body of a person’s size', () => {
  const check = (look: Record<string, string>, what: string) => {
    const all = new THREE.Box3(); for (const s of outfit(look)) { all.union(sound(s.geo, what)); s.geo.dispose(); }
    assert.ok(all.min.y > -0.1 && all.min.y < 0.1, `${what}: feet at ${all.min.y}`); assert.ok(all.max.y > 1.6 && all.max.y < 2.6, `${what}: top at ${all.max.y}`);
  };
  for (const s of SLOTS) for (const i of s.items) check({ ...DEFAULT_LOOK, [s.id]: i.id }, `${s.id}/${i.id}`);
  for (const p of PRESETS) check({ ...DEFAULT_LOOK, ...p.look } as Record<string, string>, p.id);
});

test('three kinds of dead, light enough for a crowd', () => {
  for (const k of [0, 1, 2]) {
    const g = dead(k); sound(g, `dead ${k}`); assert.ok(g.attributes.position.count < 16000, `${g.attributes.position.count} corners`);
    const b = g.attributes.aBone; for (let i = 0; i < b.count; i++) assert.ok(b.getX(i) < BONES && b.getY(i) < BONES);
  }
});

test('a missing part closes up on a part that is still there, at the joint between them', () => {
  const all = (1 << PARTS) - 1;
  for (let mask = 1; mask <= all; mask++) for (let p = 0; p < PARTS; p++) {
    if (mask & (1 << p)) continue; const [u, j] = nearest(p, mask);
    if (!(mask & (1 << u))) assert.fail(`part ${p} of ${mask} went to missing ${u}`);
    const joint = JOINTS.find(q => q[0] === j)!; assert.ok(joint && (joint[0] === u || joint[1] === u), `${p} of ${mask}: ${u} at ${j}`);
  }
  assert.deepEqual(nearest(P.farmL, 1 << P.uarmL), [P.uarmL, P.farmL]); // hand gone: a stump at the elbow
  assert.deepEqual(nearest(P.uarmL, 1 << P.farmL), [P.farmL, P.farmL]); // a loose forearm: nothing trails off to the body
});

test('every walk keeps its feet near the ground and its head up', () => {
  const pose = new Pose();
  for (let id = 0; id < 12; id++) for (const gait of [0, 0.5, 1, 1.9]) for (let ph = 0; ph < 6.28; ph += 0.4) for (const raise of [0, 1]) {
    poseZombie(pose, 0, 0, 0, { scale: 1, id, phase: ph, gait, raise, attack: 0, stagger: 0, crawl: false, climb: 0, mask: 2047, flinchX: 0, flinchZ: 0, twist: 0 } as Parameters<typeof poseZombie>[4]);
    const foot = (p: number) => pose.p[p].y + new THREE.Vector3(0, -0.24, 0).applyQuaternion(pose.q[p] as unknown as THREE.Quaternion).y, low = Math.min(foot(P.shinL), foot(P.shinR)), what = `walk ${id % 6}, gait ${gait}, step ${ph.toFixed(1)}`;
    assert.ok(low > -0.12 && low < 0.26, `${what}: lower foot at ${low.toFixed(2)}`); assert.ok(pose.p[P.head].y > 1.0 && pose.p[P.head].y < 1.85, `${what}: head at ${pose.p[P.head].y.toFixed(2)}`);
  }
});
