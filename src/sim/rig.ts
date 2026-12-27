// One skeleton shared by animation, bullet hit-testing and ragdolls, so what you see is what you hit.
import { Euler, Quaternion, Vector3 } from 'three';
import { hips, sampleWalk, turns } from './walks.ts';

export const P = { head: 0, chest: 1, pelvis: 2, uarmL: 3, farmL: 4, uarmR: 5, farmR: 6, thighL: 7, shinL: 8, thighR: 9, shinR: 10 };
export const PARTS = 11;
export const ALL_PARTS = (1 << PARTS) - 1;
/** Worn gear rides in the same mask as the body parts, above them: gone from the mask means shot off. */
export const HELMET = 1 << 11, VEST = 1 << 12;
export const bit = (...p: number[]) => p.reduce((m, i) => m | (1 << i), 0);

export const HALF_EXT: [number, number, number][] = [
  [0.09, 0.13, 0.11], [0.19, 0.225, 0.12], [0.165, 0.12, 0.115],
  [0.055, 0.15, 0.06], [0.045, 0.17, 0.05], [0.055, 0.15, 0.06], [0.045, 0.17, 0.05],
  [0.08, 0.225, 0.085], [0.06, 0.245, 0.07], [0.08, 0.225, 0.085], [0.06, 0.245, 0.07],
];
/** Standing straight: how high the middle of the pelvis is, and the hip joints. Legs are a little over half of a person. */
export const STAND = 1, HIP = 0.93;
/** Lengths: hip to knee, knee to ankle, and how high the ankle is off the ground. */
export const LEG = { thigh: 0.44, shin: 0.39, ankle: 0.1 };
/** [child, parent, joint position in the parent's frame, child centre relative to the joint] */
export const JOINTS: [number, number, [number, number, number], [number, number, number]][] = [
  [P.chest, P.pelvis, [0, 0.085, 0], [0, 0.22, 0]],
  [P.head, P.chest, [0, 0.22, 0], [0, 0.135, 0.012]],
  [P.uarmL, P.chest, [0.235, 0.16, 0], [0, -0.14, 0]],
  [P.farmL, P.uarmL, [0, -0.145, 0], [0, -0.16, 0]],
  [P.uarmR, P.chest, [-0.235, 0.16, 0], [0, -0.14, 0]],
  [P.farmR, P.uarmR, [0, -0.145, 0], [0, -0.16, 0]],
  [P.thighL, P.pelvis, [0.095, -0.07, 0], [0, -0.22, 0]],
  [P.shinL, P.thighL, [0, -0.22, 0], [0, -0.245, 0]],
  [P.thighR, P.pelvis, [-0.095, -0.07, 0], [0, -0.22, 0]],
  [P.shinR, P.thighR, [0, -0.22, 0], [0, -0.245, 0]],
];
const JOINT_OF: (typeof JOINTS[number] | undefined)[] = [];
for (const j of JOINTS) JOINT_OF[j[0]] = j;

export class Pose {
  p: Vector3[] = Array.from({ length: PARTS }, () => new Vector3());
  q: Quaternion[] = Array.from({ length: PARTS }, () => new Quaternion());
  copy(o: Pose) { for (let i = 0; i < PARTS; i++) { this.p[i].copy(o.p[i]); this.q[i].copy(o.q[i]); } return this; }
}

const e = new Euler(), q = new Quaternion(), v = new Vector3(), UP = new Vector3(0, 1, 0), [A, B, C, D, F, H, Y] = Array.from({ length: 7 }, () => new Quaternion());

export function setRoot(pose: Pose, x: number, y: number, z: number, yaw: number, pitch: number, roll = 0) {
  pose.p[P.pelvis].set(x, y, z);
  pose.q[P.pelvis].setFromEuler(e.set(pitch, yaw, roll, 'YXZ'));
}
/** Rotate a part about its joint. Positive rx swings a hanging limb backwards and leans a torso forwards. */
export function setJoint(pose: Pose, part: number, rx: number, ry: number, rz: number, s: number) {
  const [, parent, off, c] = JOINT_OF[part]!;
  const pq = pose.q[parent];
  pose.q[part].copy(pq).multiply(q.setFromEuler(e.set(rx, ry, rz, 'YXZ')));
  pose.p[part].set(off[0] * s, off[1] * s, off[2] * s).applyQuaternion(pq).add(pose.p[parent])
    .add(v.set(c[0] * s, c[1] * s, c[2] * s).applyQuaternion(pose.q[part]));
}
/** The same, for a part whose turn in the world is already known. */
export function setTurn(pose: Pose, part: number, turn: Quaternion, s: number) {
  const [, parent, off, c] = JOINT_OF[part]!; pose.q[part].copy(turn);
  pose.p[part].set(off[0] * s, off[1] * s, off[2] * s).applyQuaternion(pose.q[parent]).add(pose.p[parent]).add(v.set(c[0] * s, c[1] * s, c[2] * s).applyQuaternion(turn));
}
export function jointWorld(pose: Pose, part: number, s: number, out: Vector3) {
  const [, parent, off] = JOINT_OF[part]!;
  return out.set(off[0] * s, off[1] * s, off[2] * s).applyQuaternion(pose.q[parent]).add(pose.p[parent]);
}

export interface ZombiePoseInput {
  id: number; scale: number; phase: number; gait: number; raise: number; attack: number;
  /** Recoil from a bullet, in body space: push towards +z (front) and +x, and a twist about the spine. */
  flinchZ: number; flinchX: number; twist: number;
  stagger: number; crawl: boolean; climb: number; mask: number;
  /** Seconds, for the ones standing still to sway by. Only for show: bullets are tested without it, and it moves nothing far. */ time?: number;
  /** On all fours by nature, legs and all. */ low?: boolean; /** Attacks are a scream: head back, arms out. */ scream?: boolean;
}
/** attack: 0..1 swing progress. climb: 0..1 vault progress. */
export function poseZombie(pose: Pose, x: number, z: number, yaw: number, a: ZombiePoseInput) {
  const s = a.scale, sn = Math.sin(a.phase);
  const k = ((a.id * 7919) % 100) / 100 - 0.5; // per-zombie asymmetry
  const swing = a.attack > 0 ? Math.sin(Math.min(1, a.attack * 1.6) * Math.PI) : 0;
  if (a.low) {
    // Flat to the ground when still, up on hands and feet when it comes for you.
    const u = a.raise, at = (flat: number, high: number) => flat + (high - flat) * u;
    setRoot(pose, x, at(0.15, 0.4) * s, z, yaw + sn * 0.08, at(1.5, 1.33), sn * 0.08);
    setJoint(pose, P.chest, at(-0.08, -0.25) - swing * 0.35, sn * 0.12, -sn * 0.1, s);
    setJoint(pose, P.head, at(-0.75, -0.95), k * 0.6, k * 0.3, s);
    // Hands planted under the shoulders, knees drawn up beside the body like a spider's.
    setJoint(pose, P.uarmL, at(-2.5, -0.6) + sn * 0.5 - swing * 1.4, 0, at(0.45, 0.5), s);
    setJoint(pose, P.farmL, at(-0.5, -0.75) + swing * 0.4, 0, 0, s);
    setJoint(pose, P.uarmR, at(-2.3, -0.6) - sn * 0.5 - swing * 1.4, 0, at(-0.45, -0.5), s);
    setJoint(pose, P.farmR, at(-0.7, -0.75) + swing * 0.4, 0, 0, s);
    setJoint(pose, P.thighL, at(0.02, -2.35) - sn * 0.4 * u, 0, at(0.3, 0.6), s);
    setJoint(pose, P.shinL, at(0.05, 1.75) + sn * 0.25 * u, 0, 0, s);
    setJoint(pose, P.thighR, at(0.02, -2.35) + sn * 0.4 * u, 0, at(-0.2, -0.6), s);
    setJoint(pose, P.shinR, at(0.05, 1.75) - sn * 0.25 * u, 0, 0, s);
    return;
  }
  if (a.crawl) {
    setRoot(pose, x, 0.15 * s, z, yaw, 1.48, sn * 0.12);
    setJoint(pose, P.chest, -0.22 - swing * 0.3, 0, -sn * 0.15, s);
    setJoint(pose, P.head, -0.95, k * 0.5, 0, s);
    setJoint(pose, P.uarmL, -2.5 + sn * 0.45, 0, 0.3, s);
    setJoint(pose, P.farmL, -0.5 - sn * 0.4, 0, 0, s);
    setJoint(pose, P.uarmR, -2.5 - sn * 0.45 - swing * 0.4, 0, -0.3, s);
    setJoint(pose, P.farmR, -0.5 + sn * 0.4, 0, 0, s);
    setJoint(pose, P.thighL, 0.05 + sn * 0.1, 0, 0.12, s);
    setJoint(pose, P.shinL, 0.2, 0, 0, s);
    setJoint(pose, P.thighR, 0.05 - sn * 0.1, 0, -0.12, s);
    setJoint(pose, P.shinR, 0.2, 0, 0, s);
    return;
  }
  // The recorded walk, turned the way it faces; everything that happens to it is laid on top.
  sampleWalk(a.id, s, a.phase, a.gait, a.time ?? 0); const up = Math.sin(a.climb * Math.PI), r = a.raise, facing = Y.setFromAxisAngle(UP, yaw), part = (i: number, o: Quaternion) => o.set(turns[i * 4], turns[i * 4 + 1], turns[i * 4 + 2], turns[i * 4 + 3]);
  const jolt = A.setFromEuler(e.set(k * 0.08 + swing * 0.45 - a.stagger * 0.75 + a.flinchZ * 0.7 + up * 0.5, a.twist * 0.75, k * 0.1 - a.flinchX * 0.5, 'YXZ')); // chest and all that hangs from it
  C.copy(facing).multiply(H.setFromEuler(e.set(a.flinchZ * 0.14 + up * 0.6, 0, -a.flinchX * 0.12, 'YXZ'))).multiply(part(P.pelvis, H)); pose.q[P.pelvis].copy(C);
  v.set(hips[0], hips[1] + up * 0.85, hips[2]).multiplyScalar(s).applyQuaternion(facing); pose.p[P.pelvis].set(0, (STAND - HIP) * s, 0).applyQuaternion(C).add(v); pose.p[P.pelvis].x += x; pose.p[P.pelvis].z += z;
  const upper = C.copy(facing).multiply(jolt); setTurn(pose, P.chest, B.copy(upper).multiply(part(P.chest, H)), s);
  // the head lolls, but turns to you once it is close
  part(P.head, H); H.slerp(q.setFromEuler(e.set(0.05, k * 0.5, k * 0.5, 'YXZ')), 0.25 + r * 0.45); setTurn(pose, P.head, B.copy(facing).multiply(q.setFromEuler(e.set(-a.stagger * 0.3 + swing * 0.15 + a.flinchZ * 0.25, a.twist * 0.4, a.flinchX * 0.35 - a.flinchX * 0.5, 'YXZ'))).multiply(H), s);
  // Arms come up to grab: how far, and how evenly, is its own affair.
  const grab = Math.min(1, r + swing * 0.6), wild = Math.sin(a.phase + a.id) * 0.12, flail = a.stagger * 0.6 - Math.abs(a.flinchZ) * 0.35;
  for (const [up1, fo, side, odd] of [[P.uarmL, P.farmL, 1, k], [P.uarmR, P.farmR, -1, -k]] as const) {
    const lift = -1.25 - swing * 0.75 + odd * 0.7 + wild * side, want = q.setFromEuler(e.set(lift + flail, -side * 0.12, side * (0.06 + a.stagger * 0.5), 'YXZ')); B.copy(pose.q[P.chest]).multiply(want); D.copy(B).multiply(q.setFromEuler(e.set(-0.45 - Math.max(0, odd) * 0.6 + swing * 0.2, 0, 0)));
    H.copy(upper).multiply(part(up1, F)); if (a.stagger) H.multiply(q.setFromEuler(e.set(flail, 0, side * a.stagger * 0.5, 'YXZ'))); setTurn(pose, up1, H.slerp(B, grab), s); H.copy(upper).multiply(part(fo, F)); setTurn(pose, fo, H.slerp(D, grab), s);
  }
  if (a.scream && a.attack > 0) {
    // It rears back drawing breath, then throws itself into it.
    const t = a.attack, b = t < 0.5 ? t * 2 : 1 - (t - 0.5) * 0.7, shake = t > 0.5 ? Math.sin(t * 160) * 0.05 : 0;
    setJoint(pose, P.chest, (t < 0.5 ? -0.55 * b : 0.35 * b) + shake, 0, k * 0.2, s);
    setJoint(pose, P.head, t < 0.5 ? -0.5 * b : -0.75 * b, shake * 2, shake, s);
    setJoint(pose, P.uarmL, 0.55 * b, 0, 0.85 * b, s); setJoint(pose, P.farmL, -0.9 * b, 0, 0, s);
    setJoint(pose, P.uarmR, 0.55 * b, 0, -0.85 * b, s); setJoint(pose, P.farmR, -0.9 * b, 0, 0, s);
  }
  for (const [th, sh, lift, tuck] of [[P.thighL, P.shinL, -1.4, 1.5], [P.thighR, P.shinR, -0.6, 1.2]] as const) { // legs, drawn up when it climbs
    H.copy(facing).multiply(part(th, F)); if (up) H.slerp(B.copy(pose.q[P.pelvis]).multiply(q.setFromEuler(e.set(lift * up, 0, 0))), up); setTurn(pose, th, H, s);
    H.copy(facing).multiply(part(sh, F)); if (up) H.slerp(B.copy(pose.q[th]).multiply(q.setFromEuler(e.set(tuck * up, 0, 0))), up); setTurn(pose, sh, H, s);
  }
}

const ro = new Vector3(), rd = new Vector3(), iq = new Quaternion();
/** Ray vs. every body part (oriented boxes). Returns distance or -1; the part index goes in hitPart. */
export let hitPart = -1;
export function rayPose(pose: Pose, scale: number, mask: number, o: Vector3, d: Vector3, max: number): number {
  let best = max; hitPart = -1;
  for (let i = 0; i < PARTS; i++) {
    if (!(mask & (1 << i))) continue;
    iq.copy(pose.q[i]).conjugate();
    ro.copy(o).sub(pose.p[i]).applyQuaternion(iq);
    rd.copy(d).applyQuaternion(iq);
    const h = HALF_EXT[i];
    let t0 = 0, t1 = best;
    const test = (p0: number, dd: number, hh: number) => {
      hh = hh * scale + 0.015;
      if (Math.abs(dd) < 1e-7) { if (Math.abs(p0) > hh) t1 = -1; return; }
      let a = (-hh - p0) / dd, b = (hh - p0) / dd;
      if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
    };
    test(ro.x, rd.x, h[0]); test(ro.y, rd.y, h[1]); test(ro.z, rd.z, h[2]);
    if (t0 <= t1 && t0 < best) { best = t0; hitPart = i; }
  }
  return hitPart >= 0 ? best : -1;
}
