// Getting down on your belly, crawling, and getting up again. Down and up are a recording of somebody doing it (tools/motion.ts):
// one hand down, a knee, the other hand, then the chest. Lying and crawling are worked out here, elbows and knees in turn.
import { Quaternion, Vector3 } from 'three';
import { LIE } from '../sim/config.ts';
import { HIP, STAND } from '../sim/rig.ts';
import { clamp } from '../sim/rng.ts';

const sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), q = new Quaternion();
const turn = (o: Quaternion, x: number, y: number, z: number) => o.setFromAxisAngle(X, x).multiply(q.setFromAxisAngle(Y, y)).multiply(q.setFromAxisAngle(Z, z));

/** A body in its own space, facing +z. hip: midway between the hip joints. hand: the wrists. */
export class Down {
  hip = new Vector3(); pelvis = new Quaternion(); chest = new Quaternion(); head = new Quaternion();
  ankle = [new Vector3(), new Vector3()]; foot = [new Quaternion(), new Quaternion()]; knee = [new Vector3(), new Vector3()]; hand = [new Vector3(), new Vector3()];
  /** How far each hand is on the ground rather than on the gun: left, right. */ palm = [0, 0];
}
let rec: { n: number; w: number; data: number[] } | null = null, x0 = 0, x1 = 0;
/** The first frames are only a shuffle of the feet. */ const SKIP = 9;
export const lyingReady = () => !!rec;
export function readLying(r: NonNullable<typeof rec>) {
  rec = r; x0 = r.data[SKIP * r.w] / 1e4; x1 = r.data[(r.n - 1) * r.w] / 1e4; pace = [0]; const a = new Down(), b = new Down(); // how much the body changes from frame to frame
  for (let i = SKIP; i < r.n - 1; i++) { frame(i, a); frame(i + 1, b); let d = a.hip.distanceTo(b.hip) * 2.5 + (a.chest.angleTo(b.chest) + a.pelvis.angleTo(b.pelvis)) * 0.35 + 0.004 + (i > SKIP + (r.n - SKIP) * 0.75 ? HANDS : 0); for (const s of [0, 1]) d += a.ankle[s].distanceTo(b.ankle[s]) * 0.4 + a.hand[s].distanceTo(b.hand[s]) * 0.25; pace.push(pace[i - SKIP] + d); }
  const all = pace.at(-1)!; pace = pace.map(d => d / all); squat = CROUCHED * (pace.length - 1); { const i = Math.floor(squat); squat = pace[i] + (pace[i + 1] - pace[i]) * (squat - i); }
}
let pace: number[] = [0, 1], squat = 0;
/** Extra time at the end, for the hand to come off the ground and back to the gun. */ const HANDS = 0.06;
/** How far into the recording somebody crouching already is. */ const CROUCHED = 0.1;
/** From how far down they are (0..1, and how crouched to begin with) to how far into the recording that is. It moves on at an even pace: the person in it squatted a while, which nobody does under fire. */
export function along(down: number, crouched: number) {
  const base = squat * crouched, u = base + (1 - base) * clamp(down, 0, 1); let i = 0; while (i < pace.length - 2 && pace[i + 1] < u) i++; return clamp((i + (u - pace[i]) / (pace[i + 1] - pace[i])) / (pace.length - 1), 0, 1);
}
function frame(i: number, o: Down) {
  const d = rec!.data; let c = i * rec!.w; const z = d[SKIP * rec!.w + 2] / 1e4, u = clamp((i - SKIP) / (rec!.n - 1 - SKIP), 0, 1), x = x0 + (x1 - x0) * u;
  const vec = (v: Vector3) => { v.set(d[c] / 1e4 - x, d[c + 1] / 1e4, d[c + 2] / 1e4 - z); c += 3; }, qu = (t: Quaternion) => { t.set(d[c] / 32000, d[c + 1] / 32000, d[c + 2] / 32000, d[c + 3] / 32000); c += 4; };
  vec(o.hip); { const l = 0.72 - clamp((i - 11) / 31, 0, 1) * 0.31, d = l - o.hip.y; if (i > 6 && i < 46) o.hip.y += (d + Math.sqrt(d * d + 0.0016)) / 2 - 0.004; } // straight from one knee to standing: they sat back on their heels in between
  qu(o.pelvis); qu(o.chest); qu(o.head); for (const s of [0, 1]) { vec(o.ankle[s]); qu(o.foot[s]); vec(o.knee[s]); } for (const s of [0, 1]) vec(o.hand[s]);
}
/** Flat on the ground behind the gun. m: how much they are crawling, 0..1; ph: how far through a pull, one side then the other. */
function lie(o: Down, ph: number, m: number, breath: number) {
  const s = Math.sin(ph), c = Math.cos(ph), z = LIE.ahead;
  o.hip.set(-s * 0.025 * m, 0.15 + Math.abs(s) * 0.02 * m, z + Math.cos(ph * 2) * 0.02 * m);
  turn(o.pelvis, 1.5, s * 0.2 * m, -s * 0.12 * m); turn(o.chest, 1.16 - breath, -s * 0.16 * m, s * 0.1 * m); turn(o.head, 0.02, 0, 0); o.head.premultiply(q.setFromAxisAngle(Y, s * 0.06 * m));
  for (const i of [0, 1]) { // one knee drawn up to the side and pushing, then the other
    const k = i ? -1 : 1, draw = m * sm(i ? -s : s, -0.35, 0.95);
    o.ankle[i].set(k * (0.2 + draw * 0.17), 0.07 + draw * 0.015, z - 0.8 + draw * 0.4); o.knee[i].set(k * (0.17 + draw * 0.4), 0.07, z - 0.4 + draw * 0.24);
    turn(o.foot[i], 2.45, 0, 0); o.foot[i].premultiply(q.setFromAxisAngle(Y, -k * (0.45 + draw * 0.5)));
    const r = i ? s : -s, lift = m * Math.max(0, i ? c : -c); o.hand[i].set(k * 0.21, (i ? 0.09 : 0.045) + lift * 0.05, z + 0.62 + r * 0.17);
  }
}
const A = new Down(), B = new Down(), AHEAD = new Quaternion();
/** How far below level they look on the way down and up. */ const LOOK = 0.22;
const mix = (o: Down, a: Down, b: Down, k: number) => { o.hip.lerpVectors(a.hip, b.hip, k); for (const n of ['pelvis', 'chest', 'head'] as const) o[n].slerpQuaternions(a[n], b[n], k); for (const s of [0, 1]) { o.ankle[s].lerpVectors(a.ankle[s], b.ankle[s], k); o.foot[s].slerpQuaternions(a.foot[s], b.foot[s], k); o.knee[s].lerpVectors(a.knee[s], b.knee[s], k); o.hand[s].lerpVectors(a.hand[s], b.hand[s], k); } };
/** u: 0 standing .. 1 lying down. gone: how much of it the player themself has moved ahead for already. */
export function down(o: Down, u: number, gone: number, ph: number, m: number, breath: number) {
  if (u < 1) { const f = SKIP + u * (rec!.n - 1 - SKIP), i = Math.min(rec!.n - 2, Math.floor(f)); frame(i, A); frame(i + 1, B); mix(o, A, B, f - i); const z = -gone * LIE.far; for (const v of [o.hip, ...o.ankle, ...o.knee, ...o.hand]) v.z += z; }
  if (u < 1) { // knees under them rather than spread wide, and eyes on what is ahead rather than on the ground
    for (const s of [0, 1]) { const k = o.knee[s], dx = k.x - o.hip.x; k.x += (clamp(dx, -0.2, 0.2) - dx) * sm(k.y, 0.1, 0.28); }
    turn(AHEAD, LOOK, 0, 0); o.head.slerp(AHEAD, 0.85 * sm(u, 0, 0.12));
  }
  o.palm[0] = sm(u, 0.01, 0.25) * (1 - sm(u, 0.84, 1)); o.palm[1] = sm(u, 0.22, 0.4);
  const k = sm(u, 0.72, 1); if (k > 0) { lie(B, ph, m, breath); if (k < 1) { A.hip.copy(o.hip); A.pelvis.copy(o.pelvis); A.chest.copy(o.chest); A.head.copy(o.head); for (const s of [0, 1]) { A.ankle[s].copy(o.ankle[s]); A.foot[s].copy(o.foot[s]); A.knee[s].copy(o.knee[s]); A.hand[s].copy(o.hand[s]); } mix(o, A, B, k); } else mix(o, B, B, 0); }
  if (u >= 1) { o.palm[0] = m; o.palm[1] = m; }
  o.hip.y = Math.max(0.14, o.hip.y); for (const h of o.hand) h.y = Math.max(0.05, h.y);
}
/** From the hip joints to the middle of the pelvis. */
export const HIPS = STAND - HIP;
