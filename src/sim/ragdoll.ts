import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { GROUPS, type ZType } from './config.ts';
import { HALF_EXT, JOINTS, P, PARTS, Pose } from './rig.ts';
import type { Sim } from './sim.ts';

export interface Corpse {
  id: number; type: ZType; scale: number; mask: number; pose: Pose; born: number; look: number; gib: boolean;
  /** The dead zombie this is (Body.id in gore.ts), 0 for a severed limb. */
  zid: number;
  bodies: (RAPIER.RigidBody | null)[] | null;
}
const MAX_LIVE = 22, MAX_CORPSES = 150;

export function spawnRagdoll(sim: Sim, pose: Pose, mask: number, scale: number, type: ZType, look: number,
  vel: Vector3, hit: number, impulse: Vector3, gib = false, zid = 0) {
  const bodies: (RAPIER.RigidBody | null)[] = [];
  const r = sim.rng, up = sim.floors.h(pose.p[P.pelvis].x, pose.p[P.pelvis].z); // on the stairs: the body lies on the steps
  for (let i = 0; i < PARTS; i++) {
    if (!(mask & (1 << i))) { bodies.push(null); continue; }
    const p = pose.p[i], q = pose.q[i], h = HALF_EXT[i];
    const b = sim.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, Math.max(p.y, 0.08) + up, p.z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinvel(vel.x, vel.y, vel.z)
      .setAngvel({ x: r.range(-1, 1), y: r.range(-1, 1), z: r.range(-1, 1) })
      .setLinearDamping(0.15).setAngularDamping(2.2).setCcdEnabled(i < 3));
    const rad = 0.02 * scale;
    sim.world.createCollider(RAPIER.ColliderDesc.roundCuboid(h[0] * scale - rad, h[1] * scale * 0.92 - rad, h[2] * scale - rad, rad)
      .setDensity(950).setFriction(0.85).setRestitution(0.02).setCollisionGroups(GROUPS.ragdoll), b);
    bodies.push(b);
  }
  for (const [c, parent, off, ctr] of JOINTS) {
    const a = bodies[parent], b = bodies[c];
    if (!a || !b) continue;
    const a1 = { x: off[0] * scale, y: off[1] * scale, z: off[2] * scale }, a2 = { x: -ctr[0] * scale, y: -ctr[1] * scale, z: -ctr[2] * scale };
    const hinge = c === P.farmL || c === P.farmR || c === P.shinL || c === P.shinR || c === P.chest;
    const j = sim.world.createImpulseJoint(hinge ? RAPIER.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 }) : RAPIER.JointData.spherical(a1, a2), a, b, true);
    if (hinge) {
      const knee = c === P.shinL || c === P.shinR;
      (j as RAPIER.RevoluteImpulseJoint).setLimits(c === P.chest ? -0.6 : knee ? 0 : -2.3, c === P.chest ? 1.2 : knee ? 2.3 : 0.05);
    }
    j.setContactsEnabled(false);
  }
  const target = bodies[hit] ?? bodies[P.chest] ?? bodies.find(Boolean);
  target?.applyImpulse({ x: impulse.x, y: impulse.y, z: impulse.z }, true);
  const c: Corpse = { id: sim.nextId++, type, scale, mask, pose: new Pose().copy(pose), born: sim.time, look, gib, zid, bodies };
  sim.corpses.push(c);
  return c;
}

export function freeze(sim: Sim, c: Corpse) {
  for (const b of c.bodies!) if (b) sim.world.removeRigidBody(b);
  c.bodies = null;
}

export function updateCorpses(sim: Sim) {
  let live = 0;
  for (let i = sim.corpses.length - 1; i >= 0; i--) {
    const c = sim.corpses[i];
    if (!c.bodies) continue;
    live++;
    let moving = false;
    for (let k = 0; k < PARTS; k++) {
      const b = c.bodies[k];
      if (!b) continue;
      const t = b.translation(), r = b.rotation();
      c.pose.p[k].set(t.x, t.y, t.z); c.pose.q[k].set(r.x, r.y, r.z, r.w);
      if (!b.isSleeping()) { const v = b.linvel(); if (v.x * v.x + v.y * v.y + v.z * v.z > 0.01) moving = true; }
    }
    const age = sim.time - c.born;
    // Settled bodies stop simulating and stay as scenery. Over the limit the oldest stop early, but not before they have hit the floor.
    if ((age > 2.5 && !moving) || age > 9 || (live > MAX_LIVE && age > 1.8) || live > MAX_LIVE * 3) freeze(sim, c);
  }
  while (sim.corpses.length > MAX_CORPSES) { const c = sim.corpses.shift()!; if (c.bodies) freeze(sim, c); }
}
