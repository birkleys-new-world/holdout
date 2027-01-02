// How guns are held: which part of each one the hands close on, where the stock goes, and how high the sights are.
// The gun follows the body (the stock in the shoulder, the sights before the eye, or slung across the chest at a run) and the hands follow the gun.
import * as THREE from 'three';
import { jointWorld, P, type Pose } from '../sim/rig.ts';
import { clamp } from '../sim/rng.ts';

export interface Hold { /** what the firing hand closes round, and how far it leans forward */ hand: THREE.Vector3; rake: number; /** the other palm */ fore: THREE.Vector3; /** the end of the stock, or null for a handgun */ butt: THREE.Vector3 | null; /** how high the line of sight is */ sight: number; /** a handgun-style gun whose other hand goes under the barrel */ under?: boolean }
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** In each gun's own frame (models.ts): the barrel points along +z. */
export const HOLDS: Record<string, Hold> = {
  carbine: { hand: V(0, -0.055, -0.045), rake: 0.3, fore: V(0.006, -0.014, 0.2), butt: V(0, -0.035, -0.305), sight: 0.088 },
  shotgun: { hand: V(0, -0.034, -0.085), rake: 0.78, fore: V(0.006, -0.03, 0.245), butt: V(0, -0.05, -0.29), sight: 0.062 },
  rifle: { hand: V(0, -0.037, -0.085), rake: 0.78, fore: V(0.006, -0.034, 0.185), butt: V(0, -0.05, -0.32), sight: 0.095 },
  dbl: { hand: V(0, -0.034, -0.085), rake: 0.78, fore: V(0.006, -0.018, 0.18), butt: V(0, -0.055, -0.305), sight: 0.056 },
  smg: { hand: V(0, -0.055, -0.045), rake: 0.3, fore: V(0.006, -0.014, 0.185), butt: V(0, -0.012, -0.275), sight: 0.084 },
  ak: { hand: V(0, -0.055, -0.045), rake: 0.3, fore: V(0.006, -0.014, 0.2), butt: V(0, -0.035, -0.305), sight: 0.088 },
  lmg: { hand: V(0, -0.066, -0.064), rake: 0.3, fore: V(0.006, -0.025, 0.2), butt: V(0, -0.02, -0.325), sight: 0.11 },
  pistol: { hand: V(0, -0.045, -0.014), rake: 0.2, fore: V(0.022, -0.058, 0.012), butt: null, sight: 0.056 },
  revolver: { hand: V(0, -0.045, -0.02), rake: 0.32, fore: V(0.022, -0.058, 0.008), butt: null, sight: 0.058 },
  sawn: { hand: V(0, -0.048, -0.058), rake: 0.5, fore: V(0.006, -0.012, 0.11), butt: null, sight: 0.05, under: true },
  obrez: { hand: V(0, -0.05, -0.065), rake: 0.55, fore: V(0.006, -0.028, 0.1), butt: null, sight: 0.062, under: true },
  mosin: { hand: V(0, -0.037, -0.09), rake: 0.78, fore: V(0.006, -0.032, 0.21), butt: V(0, -0.055, -0.33), sight: 0.07 },
  svt: { hand: V(0, -0.037, -0.09), rake: 0.78, fore: V(0.006, -0.032, 0.2), butt: V(0, -0.055, -0.33), sight: 0.078 },
  saiga9: { hand: V(0, -0.055, -0.045), rake: 0.3, fore: V(0.006, -0.014, 0.2), butt: V(0, -0.035, -0.305), sight: 0.088 },
  saiga: { hand: V(0, -0.038, -0.085), rake: 0.7, fore: V(0.006, -0.014, 0.21), butt: V(0, -0.045, -0.312), sight: 0.088 },
  auto12: { hand: V(0, -0.034, -0.085), rake: 0.78, fore: V(0.006, -0.032, 0.245), butt: V(0, -0.055, -0.3), sight: 0.064 },
  aksu: { hand: V(0, -0.055, -0.045), rake: 0.3, fore: V(0.006, -0.014, 0.17), butt: V(0, -0.012, -0.275), sight: 0.084 },
  ak12: { hand: V(0, -0.055, -0.045), rake: 0.3, fore: V(0.006, -0.018, 0.23), butt: V(0, -0.025, -0.305), sight: 0.096 },
  rpk: { hand: V(0, -0.055, -0.045), rake: 0.3, fore: V(0.006, -0.014, 0.23), butt: V(0, -0.056, -0.32), sight: 0.088 },
  svd: { hand: V(0, -0.052, -0.05), rake: 0.35, fore: V(0.006, -0.016, 0.212), butt: V(0, -0.04, -0.33), sight: 0.115 },
  vss: { hand: V(0, -0.052, -0.05), rake: 0.35, fore: V(0.006, -0.018, 0.2), butt: V(0, -0.038, -0.29), sight: 0.115 },
  hands: { hand: V(-0.08, 0, 0), rake: 0.3, fore: V(0.12, 0.02, 0.04), butt: null, sight: 0 },
};
/** How a hand sits on a gun: the thumb up and the fingers forward; and palm up under the fore-end. */
export const GRIP = new THREE.Quaternion(), UNDER = new THREE.Quaternion();
const m = new THREE.Matrix4(), basis = (y: THREE.Vector3, z: THREE.Vector3, o: THREE.Quaternion) => o.setFromRotationMatrix(m.makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
basis(V(0, 0, -1), V(0, 1, 0), GRIP); basis(V(0.86, -0.5, 0).normalize(), V(0, 0, 1), UNDER);
const AX = V(1, 0, 0), q = new THREE.Quaternion(), v = new THREE.Vector3(), w = new THREE.Vector3(), eu = new THREE.Euler();
/** From the palm to the middle of what the closed fingers go round, in the hand's own frame. */
const CURL = V(0.004, -0.024, 0);
/** The firing hand: its turn into `o`, where its palm goes into `at`. */
export function onGrip(h: Hold, pos: THREE.Vector3, rot: THREE.Quaternion, at: THREE.Vector3, o: THREE.Quaternion) { o.copy(rot).multiply(q.setFromAxisAngle(AX, h.rake)).multiply(GRIP); at.copy(h.hand).applyQuaternion(rot).add(pos).sub(v.copy(CURL).applyQuaternion(o)); }
/** The gun, when it is the hand that says where: the other way round. */
export function fromHand(h: Hold, palm: THREE.Vector3, rot: THREE.Quaternion, pos: THREE.Vector3) { q.setFromAxisAngle(AX, h.rake); const o = rot.clone().multiply(q).multiply(GRIP); return pos.copy(palm).add(v.copy(CURL).applyQuaternion(o)).sub(w.copy(h.hand).applyQuaternion(rot)); }
/** The other hand, where it rests: under the fore-end, round an upright foregrip, or over the first hand. */
export function onFore(h: Hold, foregrip: THREE.Vector3 | null, pos: THREE.Vector3, rot: THREE.Quaternion, at: THREE.Vector3, o: THREE.Quaternion, /** held this much nearer: lying on your elbows */ near = 0) {
  if (foregrip) { o.copy(rot).multiply(q.setFromAxisAngle(AX, 0.12)).multiply(GRIP); at.copy(foregrip).add(v.set(0, -0.05, 0)).applyQuaternion(rot).add(pos).sub(v.set(-CURL.x, CURL.y, 0).applyQuaternion(o)); return; }
  o.copy(rot).multiply(h.butt || h.under ? UNDER : q.setFromAxisAngle(AX, h.rake).multiply(GRIP)); at.copy(h.fore); if (h.butt) at.z -= near; at.applyQuaternion(rot).add(pos);
}
/** How the chest stands to the gun: a long one needs the left shoulder forward, a pistol both level. */
export const blade = (h: Hold) => h.butt ? -0.56 : -0.08;

/** Bring the head to the sights. Leaves the right eye in `eye`. */
export function sightHead(pose: Pose, h: Hold, a: number, yaw: number, pitch: number, eye: THREE.Vector3) {
  const long = h.butt ? 1 : 0; q.setFromEuler(eu.set(pitch + 0.05 + long * 0.1, yaw - long * 0.05, long * 0.24 + 0.03, 'YXZ'));
  const neck = v.set(0, -0.135, -0.012).applyQuaternion(pose.q[P.head]).add(pose.p[P.head]).clone(); pose.q[P.head].slerp(q, a);
  const c = Math.cos(yaw), s = Math.sin(yaw), out = long * a; neck.x += (-c * 0.028 + s * 0.035) * out; neck.z += (s * 0.028 + c * 0.035) * out; neck.y -= 0.012 * out;
  pose.p[P.head].copy(neck).add(v.set(0, 0.135, 0.012).applyQuaternion(pose.q[P.head])); return eye.set(long ? -0.032 : -0.018, 0.022, 0.09).applyQuaternion(pose.q[P.head]).add(pose.p[P.head]);
}
const F = new THREE.Vector3(), U = new THREE.Vector3(), SR = new THREE.Vector3(), PK = new THREE.Vector3(), RD = new THREE.Vector3();
/** Lying behind a long gun. ahead: how far before the shoulder the stock ends; near: how much nearer the front hand holds it. */ export const LAID = { ahead: 0.06, near: 0.11 };
/** Where the gun is, up and pointing along `rot`. a: 0 held ready .. 1 looking down the sights. flat: lying down. thick: armour under the stock. */
export function shouldered(pose: Pose, h: Hold, rot: THREE.Quaternion, yaw: number, eye: THREE.Vector3, a: number, flat: number, thick: number, o: THREE.Vector3) {
  const s = Math.sin(yaw), c = Math.cos(yaw); F.set(0, 0, 1).applyQuaternion(rot); U.set(0, 1, 0).applyQuaternion(rot); jointWorld(pose, P.uarmR, 1, SR);
  if (h.butt) {
    const ahead = (0.14 + thick) * (1 - flat) + LAID.ahead * flat, in_ = 0.085; PK.set(SR.x + c * in_ + s * ahead, SR.y - 0.015 + flat * 0.02, SR.z - s * in_ + c * ahead);
    w.copy(h.butt).applyQuaternion(rot); RD.copy(PK).sub(w); RD.y -= 0.085 * (1 - flat) - 0.02 * flat;
    v.copy(eye).addScaledVector(U, -h.sight); const t = w.add(v).sub(PK).dot(F); v.addScaledVector(F, -t); // slide it along the line of sight until the stock meets the shoulder
  } else {
    pose.p[P.chest].y; RD.set(0, 0.13, 0).applyQuaternion(pose.q[P.chest]).add(pose.p[P.chest]); RD.x += s * 0.4 - c * 0.03; RD.z += c * 0.4 + s * 0.03; RD.y += -0.07 * (1 - flat) + 0.03 * flat;
    v.copy(eye).addScaledVector(U, -h.sight).addScaledVector(F, h.under ? 0.3 - 0.06 * flat : 0.4);
  }
  return o.lerpVectors(RD, v, a);
}
/** How a runner's arm goes, from hanging back to all the way forward, in the chest's own frame, as measured in the recordings: the upper arm mostly works behind the body, the elbow opens on the way back and closes on the way up, and the hand comes in towards the middle. */
const PUMP = { upper: [-0.88, 0.24], out: [0.1, 0.2], elbow: [1.25, 1.95], inward: [-0.08, 0.42] };
const SH = new THREE.Vector3(), UD = new THREE.Vector3(), FD = new THREE.Vector3(), mix = (a: number[], k: number) => a[0] + (a[1] - a[0]) * k;
/** One arm at a run. s: -1 back .. 1 forward; e: the same for the forearm, a moment behind. palm and pole: for reach(). Gives back how far below level the forearm points. */
function pump(pose: Pose, side: number, s: number, e: number, thick: number, palm: THREE.Vector3, pole: THREE.Vector3) {
  const k = (s + 1) / 2, l = clamp((e + 1) / 2, 0, 1), C = pose.q[P.chest], a = mix(PUMP.upper, k), o = mix(PUMP.out, k), f = a + mix(PUMP.elbow, l), i = mix(PUMP.inward, l); jointWorld(pose, side > 0 ? P.uarmL : P.uarmR, 1, SH);
  UD.set(side * Math.sin(o), -Math.cos(a) * Math.cos(o), Math.sin(a) * Math.cos(o)); FD.set(-side * Math.sin(i), -Math.cos(f) * Math.cos(i), Math.sin(f) * Math.cos(i));
  pole.copy(UD).applyQuaternion(C); palm.copy(UD).multiplyScalar(0.285).addScaledVector(FD, 0.315); palm.z += thick * k; palm.applyQuaternion(C).add(SH); return Math.PI / 2 - f;
}
/** Where the arms go at a run when a gun does not need both. */
export interface Swing { free: THREE.Vector3; freePole: THREE.Vector3; gunPole: THREE.Vector3 }
/** At a run, or with something else to do: a long gun lies across the chest, muzzle down to the left; a handgun goes with the arm. s: which way the arms are swinging, -1 .. 1 (the right one forward); e: the same, a moment behind. look: how far past the chest they look, to the left. */
export function carried(pose: Pose, h: Hold, s: number, e: number, thick: number, look: number, pos: THREE.Vector3, rot: THREE.Quaternion, arms: Swing) {
  const C = pose.q[P.chest], c = pose.p[P.chest]; pump(pose, 1, -s, -e, thick, arms.free, arms.freePole);
  if (h.butt) { rot.copy(C).multiply(q.setFromEuler(eu.set(0.42 + s * s * 0.05, 1.02 + s * 0.08 + look * 0.24, 0.1 + s * 0.07, 'YXZ'))); pos.set(-0.105 + s * 0.02 + look * 0.035, -0.035 + 0.016 * s * s, 0.262 + thick + s * 0.015).applyQuaternion(C).add(c); return; }
  const down = pump(pose, -1, s * 0.88, e * 0.88, thick, RD, arms.gunPole); // the wrist keeps the muzzle low
  rot.copy(C).multiply(q.setFromEuler(eu.set(0.45 + down * 0.6, 0.2 + look * 0.2, 0, 'YXZ'))); fromHand(h, RD, rot, pos);
}
/** Down on the ground with a hand on it: palm flat, fingers forward and a little out. */
export function planted(left: boolean, yaw: number, o: THREE.Quaternion) { const a = yaw + (left ? 0.35 : -0.35), y = v.set(-Math.sin(a), 0.12, -Math.cos(a)).normalize(), x = w.set(0, left ? 1 : -1, 0).addScaledVector(y, left ? -y.y : y.y).normalize(); return o.setFromRotationMatrix(m.makeBasis(x, y, new THREE.Vector3().crossVectors(x, y))); }
export const ease = (k: number) => { const t = clamp(k, 0, 1); return t * t * (3 - 2 * t); };
