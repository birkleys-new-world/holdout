// The silent takedown, seen: how long it holds both of you, and how the one taken moves. Bullets and the body it leaves
// use the same pose. The rules (who, noise, credit) are in player.ts and zombies.ts; the attacker's half is view/takedown.ts.
import { Pose, setJoint, setRoot, P, PARTS } from './rig.ts';
import { clamp } from './rng.ts';

/** Which weapon is doing it, as a number for the wire. The last two are the heavy ones, brought down from above. */
export const TD_KINDS = ['knife', 'machete', 'bat', 'axe'];
export const isClub = (k: number) => k >= 2;
/** Seconds from the grab until it is on the ground and dead. The attacker is held in place just as long. */
export const tdSecs = (k: number) => isClub(k) ? 1.2 : 1.1;
/** How far through (0..1) the blade goes in, or the blow lands. */
export const TD_STRIKE = 0.3;
/** Where the attacker ends up, metres from the middle of the zombie. */
export const tdGap = (brute: boolean) => brute ? 0.68 : 0.56;
/** One on the ground is taken from beside its neck: how far forward of its middle that is, and how far out to the side. */
export const TD_NECK = 0.42, TD_BESIDE = 0.5;

export const smooth = (a: number, b: number, k: number) => { const t = clamp((k - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** hips: height, forward of its feet; pitch of the hips (negative leans back, onto whoever is behind). Then joints: chest, head, upper arm, forearm, thigh, shin, and how far the arms stand out. */
type Key = number[];
const JOLT: Key = [0.93, -0.04, -0.12, -0.16, -0.38, -0.55, -1.5, -0.08, 0.16, 0.22];
const STIFF: Key = [0.97, -0.05, -0.15, -0.2, -0.42, 0.2, -0.12, -0.04, 0.05, 0.34];
const HIT: Key = [0.86, -0.04, -0.02, 0.22, 0.6, 0.12, -0.3, -0.35, 0.6, 0.2];
const SAG: Key = [0.55, 0.08, -0.4, 0.02, 0.15, -0.1, -0.35, -1.0, 1.75, 0.22];
/* on its seat with the knees up, so the feet stay above the floor on the way back */
const SIT: Key = [0.34, 0.24, -1.05, -0.02, 0.04, 0.05, -0.25, -0.9, 1.15, 0.24];
const LIE: Key = [0.14, 0.36, -1.52, -0.04, -0.06, 0.12, -0.15, -0.05, 0.1, 0.24];
const T = new Pose(), K = Array<number>(10);
const mix = (a: Key, b: Key, t: number) => { for (let i = 0; i < 10; i++) K[i] = a[i] + (b[i] - a[i]) * t; return K; };

/** Lay the takedown, k of the way through, over the pose it was in. flat: a crawler, already on the ground. */
export function poseTaken(pose: Pose, x: number, z: number, yaw: number, s: number, k: number, club: boolean, flat: boolean) {
  const a = club ? HIT : JOLT, b = club ? HIT : STIFF;
  if (flat) { // the head is pulled up, or struck, and everything goes slack
    const up = smooth(0.08, 0.22, k) * (1 - smooth(TD_STRIKE, 0.55, k)) * (club ? 0.3 : 1), slack = smooth(TD_STRIKE, 0.75, k);
    setRoot(T, x, (0.15 - 0.02 * slack) * s, z, yaw, 1.5);
    setJoint(T, P.chest, -0.22 - up * 0.25 + slack * 0.18, 0, 0, s); setJoint(T, P.head, -0.95 - up * 0.3 + slack * 1.05, slack * 0.5, 0, s);
    for (const [u, f, t, sh, side] of [[P.uarmL, P.farmL, P.thighL, P.shinL, 1], [P.uarmR, P.farmR, P.thighR, P.shinR, -1]]) {
      setJoint(T, u, -2.5 + slack * 0.3, 0, side * (0.3 + slack * 0.25), s); setJoint(T, f, -0.5 + slack * 0.3, 0, 0, s);
      setJoint(T, t, 0.03, 0, side * 0.14, s); setJoint(T, sh, 0.08, 0, 0, s);
    }
  } else {
    const v = k < 0.34 ? a : k < 0.52 ? mix(a, b, smooth(0.34, 0.42, k)) : k < 0.72 ? mix(b, SAG, smooth(0.52, 0.72, k)) : k < 0.84 ? mix(SAG, SIT, smooth(0.72, 0.84, k)) : mix(SIT, LIE, smooth(0.84, 0.97, k));
    const [y, fwd, pitch, chest, head, uarm, farm, thigh, shin, out] = v;
    setRoot(T, x + Math.sin(yaw) * fwd * s, y * s, z + Math.cos(yaw) * fwd * s, yaw, pitch);
    setJoint(T, P.chest, chest, 0, 0, s); setJoint(T, P.head, head, 0, 0, s);
    for (const [u, f, t, sh, side] of [[P.uarmL, P.farmL, P.thighL, P.shinL, 1], [P.uarmR, P.farmR, P.thighR, P.shinR, -1]]) {
      setJoint(T, u, uarm, 0, side * out, s); setJoint(T, f, farm, 0, 0, s);
      setJoint(T, t, thigh * (side > 0 ? 1 : 0.8), 0, side * 0.07, s); setJoint(T, sh, shin, 0, 0, s);
    }
  }
  const w = smooth(0, 0.18, k);
  for (let i = 0; i < PARTS; i++) { pose.p[i].lerp(T.p[i], w); pose.q[i].slerp(T.q[i], w); }
  return pose;
}
