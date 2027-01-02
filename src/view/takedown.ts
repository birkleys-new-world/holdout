// The attacker's half of a silent takedown (the zombie's is sim/takedown.ts). Blades: the free hand clamps over the mouth and
// the blade goes in (the machete draws across). Bat and axe: both hands bring it down on the head, then the free hand takes the
// collar. Either way the body is eased to the ground. Only for show.
import * as THREE from 'three';
import { jointWorld, P, type Pose } from '../sim/rig.ts';
import { isClub, smooth, TD_STRIKE } from '../sim/takedown.ts';
import { reach } from './limbs.ts';
import { SWINGS } from './swing.ts';
import { TD_KINDS } from '../sim/takedown.ts';

/** How far the chest bends over and the hips drop to follow it down. cr: how crouched they were already. */
export function takenBody(k: number, flat: boolean, kind: number, cr: number) {
  const down = flat ? smooth(0, 0.18, k) : smooth(0.5, 0.9, k), rise = 1 - smooth(0.93, 1, k) * 0.5;
  const blow = smooth(TD_STRIKE - 0.08, TD_STRIKE, k) * (1 - smooth(0.45, 0.6, k)) * (isClub(kind) ? 0.35 : 0.1); // into the blow
  return { bend: (down * (flat ? 0.9 : 0.5) + blow) * rise - (flat ? 0 : cr * 0.15), drop: down * (flat ? 0.56 : 0.3) * (1 - cr * 0.55) * rise };
}

const H = new THREE.Vector3(), N = new THREE.Vector3(), R = new THREE.Vector3(), L = new THREE.Vector3(), V = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), F = new THREE.Vector3(), M = new THREE.Matrix4(), POLE = new THREE.Vector3();
const between = (to: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, t: number) => to.copy(a).lerp(b, t);

/** Both arms and the weapon, after the rest of the attacker is posed. victim: the zombie's pose right now. */
export function takeArms(pose: Pose, victim: Pose, k: number, kind: number, yaw: number, weapon: THREE.Object3D) {
  const s = Math.sin(yaw), c = Math.cos(yaw), swing = SWINGS[TD_KINDS[kind] ?? 'knife'];
  /** a point r to the attacker's right, u up and f forward of the zombie's head */
  const at = (to: THREE.Vector3, r: number, u: number, f: number) => to.copy(H).add(V.set(-c * r + s * f, u, s * r + c * f));
  H.copy(victim.p[P.head]); N.set(0, 0, 1).applyQuaternion(victim.q[P.head]); // which way its face looks
  const dir = (r: number, u: number, f: number) => X.set(-c * r + s * f, u, s * r + c * f).normalize();
  let edge: [number, number, number] = [0, -1, 0];
  if (isClub(kind)) { // up behind the head with both hands, and down onto the crown
    const lift = smooth(0.04, 0.2, k), fall = smooth(0.21, TD_STRIKE, k), off = smooth(0.4, 0.52, k);
    between(R, at(L, 0.16, -0.3, -0.35), at(F, 0.08, 0.38, -0.36), lift).lerp(at(F, 0.04, 0.16, -0.56), fall).lerp(at(F, 0.3, -0.35, -0.22), off);
    dir(0.15, 0.6, 0.4).lerp(V.set(-s * 0.7, 0.75, -c * 0.7), lift).lerp(V.set(s, -0.42, c), fall).lerp(V.set(s * 0.3, -1, c * 0.3), off).normalize();
    at(L, -0.02, -0.28, -0.14); // the collar, once the blow is in
    edge = [0, -1, 0.2];
  } else { // drawn back by the hip, driven in under the skull; the machete goes on across
    const ready = smooth(0.02, 0.18, k), in_ = smooth(0.22, TD_STRIKE, k), out = smooth(0.52, 0.66, k), cut = kind === 1 ? smooth(TD_STRIKE, 0.46, k) : 0;
    between(R, at(L, 0.22, -0.4, -0.25), at(F, 0.3, -0.05, -0.34), ready);
    if (kind === 1) { // the blade is laid across the throat from the right, and pulled hard
      R.lerp(at(F, 0.24, -0.1, 0.1), in_).lerp(at(F, 0.3, -0.17, -0.18), cut);
      dir(-1, 0.05, 0.25).lerp(V.set(-s * 0.2 + c, -0.2, -c * 0.2 - s), cut).normalize(); edge = [-0.2, 0, -1];
    } else {
      R.lerp(at(F, 0.16, -0.08, -0.08), in_).lerp(at(F, 0.24, -0.15, -0.28), out);
      dir(-0.75, 0.15, 0.6);
    }
    R.lerp(at(F, 0.26, -0.3, -0.3), out);
    at(L, -0.03, -0.035, 0.02).addScaledVector(N, 0.12); // over its mouth
  }
  const rest = jointWorld(pose, P.uarmL, 1, F); L.lerp(V.copy(rest).add(Y.set(c * 0.08 + s * 0.15, -0.45, -s * 0.08 + c * 0.15)), 1 - (isClub(kind) ? smooth(0.36, 0.5, k) : smooth(0, 0.16, k)));
  jointWorld(pose, P.uarmR, 1, F); const far = R.distanceTo(F); if (far > 0.57) R.sub(F).multiplyScalar(0.57 / far).add(F);
  reach(pose, P.uarmR, P.farmR, R, POLE.set(-c * 0.9 - s * 0.3, -0.35, s * 0.9 - c * 0.3));
  // the weapon: along X, its edge towards `edge`
  Z.set(-c * edge[0] + s * edge[2], edge[1], s * edge[0] + c * edge[2]); Z.addScaledVector(X, -Z.dot(X)); if (Z.lengthSq() < 0.01) Z.set(0, 1, 0).addScaledVector(X, -X.y); Z.normalize(); Y.crossVectors(Z, X);
  weapon.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z)); weapon.position.copy(R).addScaledVector(X, -swing.grip);
  if (isClub(kind) && k < 0.4) L.copy(R).addScaledVector(X, swing.both || 0.16); // two hands on the haft
  reach(pose, P.uarmL, P.farmL, L, POLE.set(c * 0.9 - s * 0.2, -0.5, -s * 0.9 - c * 0.2));
}
