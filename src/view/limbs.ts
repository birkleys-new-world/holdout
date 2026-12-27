// Finishing touches on a pose, only for show: hands that close round what they hold, legs that reach their feet.
import * as THREE from 'three';
import { jointWorld, LEG, P, PARTS, type Pose } from '../sim/rig.ts';
import { clamp } from '../sim/rng.ts';
import { B } from './body.ts';
import type { Ends } from './people.ts';

const S = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), PL = new THREE.Vector3(), V = new THREE.Vector3(), A = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Zv = new THREE.Vector3(), M = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), down = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3(0, 1, 0);
/** A turn whose down is `along` and whose front is as near `front` as it can be. */
function facing(along: THREE.Vector3, front: THREE.Vector3, o: THREE.Quaternion) { Y.copy(along).negate().normalize(); X.crossVectors(Y, front); if (X.lengthSq() < 1e-4) X.crossVectors(Y, A.set(0.3, 0.9, 0.2)); X.normalize(); Zv.crossVectors(X, Y); return o.setFromRotationMatrix(M.makeBasis(X, Y, Zv)); }
/** Elbow or knee: from `from` towards `to`, bending the way `pole` points. Leaves the joint in E and the reached end in W. */
function bend(from: THREE.Vector3, to: THREE.Vector3, a: number, b: number, pole: THREE.Vector3) {
  D.copy(to).sub(from); const d = clamp(D.length(), 0.06, a + b - 0.002); D.normalize(); const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  PL.copy(pole).addScaledVector(D, -pole.dot(D)); if (PL.lengthSq() < 1e-6) PL.set(0, 0, 1); PL.normalize(); E.copy(from).addScaledVector(D, ca * a).addScaledVector(PL, sa * a); W.copy(from).addScaledVector(D, d);
}
/** How low an elbow goes. */
const LOW = 0.055, O = new THREE.Vector3(), N = new THREE.Vector3();
/** An elbow that would be under the ground swings out to the side until it is not. Uses and corrects what `bend` left behind. */
function offGround(from: THREE.Vector3, side: number, pose: Pose) {
  const along = V.copy(E).sub(from).dot(D), r = Math.sqrt(Math.max(1e-6, E.distanceToSquared(from) - along * along)), cy = from.y + D.y * along; O.set(side, 0, 0).applyQuaternion(pose.q[P.chest]);
  N.crossVectors(D, PL); if (N.dot(O) < 0) N.negate(); // PL is down, N is out
  const need = (LOW - cy) / r, amp = Math.hypot(PL.y, N.y), at = Math.atan2(N.y, PL.y); if (amp < 1e-6) return; let th = -1; const k = Math.acos(clamp(need / amp, -1, 1));
  for (const c of [at - k, at + k, at - k + Math.PI * 2, at + k - Math.PI * 2]) if (c >= 0 && (th < 0 || c < th)) th = c;
  if (th < 0) return; E.copy(from).addScaledVector(D, along).addScaledVector(PL, r * Math.cos(th)).addScaledVector(N, r * Math.sin(th));
}
/** Elbows swing round after the hand rather than snapping to the other side of it. */
function follow(from: THREE.Vector3, pose: Pose, ends: Ends, i: number, side: number) {
  const along = V.copy(E).sub(from).dot(D), r = Math.sqrt(Math.max(0, E.distanceToSquared(from) - along * along)), was = ends.elbow[i], c = q2.copy(pose.q[P.chest]).invert(); O.copy(E).sub(from).addScaledVector(D, -along);
  if (r < 1e-4) return; O.divideScalar(r).applyQuaternion(c); if (!ends.bent[i]) { was.copy(O); ends.bent[i] = true; return; }
  if (was.dot(O) < -0.9) was.x += side * 0.3; was.lerp(O, ends.ease).normalize(); N.copy(was).applyQuaternion(pose.q[P.chest]); N.addScaledVector(D, -N.dot(D)); if (N.lengthSq() < 0.02) return; N.normalize(); E.copy(from).addScaledVector(D, along).addScaledVector(N, r);
}
/** The same for an elbow that dips only a little, on its way round: up again by the shortest way. */
function lift(from: THREE.Vector3) {
  const along = V.copy(E).sub(from).dot(D); PL.copy(E).sub(from).addScaledVector(D, -along); const r = PL.length(), cy = from.y + D.y * along; if (r < 1e-3) return; PL.divideScalar(r); N.crossVectors(D, PL);
  const amp = Math.hypot(PL.y, N.y), at = Math.atan2(N.y, PL.y); if (amp < 1e-6) return; const k = Math.acos(clamp((LOW - cy) / r / amp, -1, 1)), a = at - k, b = at + k, th = Math.abs(a) < Math.abs(b) ? a : b;
  E.copy(from).addScaledVector(D, along).addScaledVector(PL, r * Math.cos(th)).addScaledVector(N, r * Math.sin(th));
}
/** Where an arm hangs from. Reaching far, the shoulder goes along a little way. */
function shoulder(pose: Pose, u: number, to: THREE.Vector3, o: THREE.Vector3) { jointWorld(pose, u, 1, o); D.copy(to).sub(o); const d = D.length(), k = clamp((d - 0.4) / 0.2, 0, 1) * 0.065; return o.addScaledVector(D, k / (d || 1)); }
/** Place an arm so that the hand reaches `target`, the elbow going the way of `pole`. */
export function reach(pose: Pose, up: number, fore: number, target: THREE.Vector3, pole: THREE.Vector3) {
  const to = target.clone(), po = pole.clone(), from = shoulder(pose, up, to, S).clone(); bend(from, to, 0.285, 0.3, po);
  V.copy(E).sub(from).normalize(); pose.q[up].setFromUnitVectors(down, V); pose.p[up].copy(from).addScaledVector(V, 0.14); V.copy(W).sub(E).normalize(); pose.q[fore].setFromUnitVectors(down, V); pose.p[fore].copy(E).addScaledVector(V, 0.15); reached[up === P.uarmL ? 0 : 1].copy(to); poles[up === P.uarmL ? 0 : 1].copy(po);
}
/** What each arm last reached for. */
const reached = [new THREE.Vector3(), new THREE.Vector3()], poles = [new THREE.Vector3(), new THREE.Vector3()];
/** The hand an arm already reaches with: turn it to `want` as far as a wrist goes, and draw the arm back so the palm stays put. */
export function grasp(pose: Pose, ends: Ends, left: boolean, want: THREE.Quaternion, /** 0: as the arm brings it .. 1 */ much = 1, /** how far a wrist bends */ limit = 1.25) {
  const u = left ? P.uarmL : P.uarmR, f = left ? P.farmL : P.farmR, h = (left ? B.handL : B.handR) - PARTS, s = left ? 1 : -1, hq = ends.q[h];
  const palm = reached[left ? 0 : 1].clone(), from = shoulder(pose, u, palm, S).clone(), pole = poles[left ? 0 : 1].clone();
  // the forearm rolls with the hand first; what is left is up to the wrist
  A.set(0, -1, 0).applyQuaternion(pose.q[f]); const dir = A.clone(); V.set(0, 0, 1).applyQuaternion(want); facing(dir, V, hq);
  const an = hq.angleTo(want); hq.slerp(want, an < 1e-3 ? much : Math.min(much, limit / an));
  const wrist = V.set(-0.02 * s, -0.092, 0).applyQuaternion(hq).negate().add(palm).clone(); wrist.y = Math.max(wrist.y, 0.04); bend(from, wrist, 0.285, 0.227, pole); if (E.y < LOW) offGround(from, s, pose); if (ends.ease > 0) { follow(from, pose, ends, left ? 0 : 1, s); if (E.y < LOW) lift(from); } const el = E.clone(), wr = W.clone();
  D.copy(el).sub(from).normalize(); const ud = D.clone(); pose.p[u].copy(from).addScaledVector(ud, 0.14); q1.copy(pose.q[P.chest]).invert(); pose.q[u].copy(pose.q[P.chest]).multiply(q2.setFromUnitVectors(down, ud.applyQuaternion(q1)));
  D.copy(wr).sub(el).normalize(); const fd = D.clone(); pose.p[f].copy(el).addScaledVector(fd, 0.16); V.set(0, 0, 1).applyQuaternion(hq); facing(fd, V, q1); V.set(0, 0, 1).applyQuaternion(pose.q[u]); facing(fd, V, q2); pose.q[f].copy(q2).slerp(q1, 0.55 * much);
  ends.p[h].copy(wr);
}
/** The hand closed round a bar running along `bar`, the thumb towards its far end, coming at it the way the forearm does. */
export function round(pose: Pose, left: boolean, bar: THREE.Vector3, o: THREE.Quaternion) { const f = left ? P.farmL : P.farmR; V.set(0, 1, 0).applyQuaternion(pose.q[f]); V.addScaledVector(bar, -V.dot(bar)); if (V.lengthSq() < 0.01) V.copy(up); V.normalize(); X.crossVectors(V, bar).normalize(); return o.setFromRotationMatrix(M.makeBasis(X, V, bar)); }

/** One leg, from the hip down to an ankle that is somewhere already. foot: how the sole is turned; toe: how far the toes bend up from it; knee: which way it bends. */
export function leg(pose: Pose, ends: Ends, left: boolean, ankle: THREE.Vector3, foot: THREE.Quaternion, toe: number, knee: THREE.Vector3) {
  const t = left ? P.thighL : P.thighR, s = left ? P.shinL : P.shinR, f = (left ? B.footL : B.footR) - PARTS, n = (left ? B.toeL : B.toeR) - PARTS;
  jointWorld(pose, t, 1, S); const from = S.clone(); bend(from, ankle, LEG.thigh, LEG.shin, knee); const kn = E.clone(), an = W.clone(), fw = Zv.set(0, 0, 1).applyQuaternion(foot).clone();
  const set = (part: number, a: THREE.Vector3, b: THREE.Vector3, mid: number, front: THREE.Vector3) => { V.copy(b).sub(a).normalize(); const d = V.clone(); pose.p[part].copy(a).addScaledVector(d, mid); facing(d, front, pose.q[part]); };
  set(t, from, kn, 0.22, knee); set(s, kn, an, 0.245, V.copy(knee).lerp(fw, 0.4).clone()); ends.p[f].copy(an); ends.q[f].copy(foot); ends.q[n].copy(foot).multiply(q2.setFromAxisAngle(A.set(1, 0, 0), clamp(toe, -0.9, 0.3))); ends.hang(pose, n + PARTS, 1, true);
}
const F = new THREE.Quaternion(), AN = new THREE.Vector3();
/** One leg standing flat on (x, z), for somebody who is not going anywhere. */
export function stand(pose: Pose, ends: Ends, left: boolean, x: number, z: number, yaw: number) { leg(pose, ends, left, AN.set(x, LEG.ankle, z), F.setFromAxisAngle(up, yaw), 0, A.set(Math.sin(yaw), 0.1, Math.cos(yaw)).clone()); }
/** Point the toes away, by `a` radians: lying down, or hanging. */
export function pointed(pose: Pose, ends: Ends, a: number) { for (const [f, t] of [[B.footL, B.toeL], [B.footR, B.toeR]] as const) { ends.q[f - PARTS].multiply(q1.setFromAxisAngle(A.set(1, 0, 0), a)); ends.hang(pose, t); } }
