// How survivors move: recordings of real people, searched several times a second for the moment that best fits what the body is doing
// and where it is about to go (motion matching). Starts, stops, turns on the heel and changes of pace all come out of that.
// Feet that are down stay where they are: the recording says when they lift, and strides stretch to the speed the game asks for.
import { Euler, Quaternion, Vector3 } from 'three';
import { LEG } from '../sim/rig.ts';
import { readLying } from './prone.ts';
import { clamp, wrap } from '../sim/rng.ts';

const UP = new Vector3(0, 1, 0), v = new Vector3(), w = new Vector3(), u = new Vector3(), q = new Quaternion(), eu = new Euler();
/** From the ankle to the ball of the foot, which is what grips the ground. */
const BALL = new Vector3(0, 0.028 - LEG.ankle, 0.1), REACH = (LEG.thigh + LEG.shin) * 0.995;

/** A body at one moment, in its own space: facing +z over its own spot on the ground. */
class Shape {
  hip = new Vector3(); pelvis = new Quaternion(); chest = new Quaternion(); head = new Quaternion();
  ankle = [new Vector3(), new Vector3()]; foot = [new Quaternion(), new Quaternion()]; knee = [new Vector3(), new Vector3()]; toe = [0, 0]; on = [true, true];
  /** How the ground goes by, and how fast it turns. */ vx = 0; vz = 0; turn = 0;
}
const DIMS = 19, WEIGHT = [1, 0.6, 1, 1, 0.6, 1, /* feet moving */ 0.7, 0.7, 0.7, 0.7, /* body */ 1.4, 1.4, /* where to, 0.2 and 0.4 s on */ 1, 1, 1.5, 1.5, /* which way round */ 1, 1.4, /* and how tall */ 1.7];
/** Frames to choose from, with what a search compares worked out beforehand. */
class Set {
  feat: Float32Array; n: number; private raw: Int16Array; private ch: number; /** left for right */ private flip: boolean[];
  constructor(raw: Int16Array, ch: number, fps: number, clips: { at: number; n: number }[], flip: boolean[]) {
    this.raw = raw; this.ch = ch; this.flip = flip; const rows: number[] = [];
    clips.forEach((c, ci) => {
      const X = [0], Z = [0], Y = [0], sh: Shape[] = [];
      for (let i = 0; i < c.n; i++) { const o = new Shape(); this.read(c.at + i, flip[ci], o); sh.push(o); const y = Y[i] + o.turn / fps, sn = Math.sin(Y[i]), cs = Math.cos(Y[i]); X.push(X[i] + (o.vx * cs + o.vz * sn) / fps); Z.push(Z[i] + (o.vz * cs - o.vx * sn) / fps); Y.push(y); }
      const first = this.map.length;
      for (let i = 0; i < c.n; i++) {
        this.map.push(c.at + i); this.from.push(ci); this.end.push(first + c.n); const a = sh[i], b = sh[Math.min(c.n - 1, i + 1)], p = sh[Math.max(0, i - 1)], dt = (Math.min(c.n - 1, i + 1) - Math.max(0, i - 1)) / fps;
        for (const f of [0, 1]) rows.push(a.ankle[f].x, a.ankle[f].y, a.ankle[f].z); for (const f of [0, 1]) rows.push((b.ankle[f].x - p.ankle[f].x) / dt, (b.ankle[f].z - p.ankle[f].z) / dt);
        rows.push(a.vx, a.vz); const far: number[] = []; for (const k of [6, 12]) { const j = Math.min(c.n, i + k), dx = X[j] - X[i], dz = Z[j] - Z[i], sn = Math.sin(Y[i]), cs = Math.cos(Y[i]); rows.push(dx * cs - dz * sn, dz * cs + dx * sn); far.push(Y[j] - Y[i]); } rows.push(...far, a.hip.y);
      }
    });
    this.feat = Float32Array.from(rows); this.n = this.map.length;
    for (let d = 0; d < DIMS; d++) { let m = 0, t = 0; for (let i = 0; i < this.n; i++) m += this.feat[i * DIMS + d]; m /= this.n; if (d === DIMS - 1) this.tall = m; for (let i = 0; i < this.n; i++) t += (this.feat[i * DIMS + d] - m) ** 2; this.scale[d] = WEIGHT[d] / Math.max(0.02, Math.sqrt(t / this.n)); for (let i = 0; i < this.n; i++) this.feat[i * DIMS + d] *= this.scale[d]; }
  }
  scale = new Float32Array(DIMS); /** how high the hips usually are */ tall = 0; from: number[] = []; end: number[] = []; private map: number[] = [];
  cost(i: number, want: Float32Array, best = 1e9) { let c = 0; for (let d = DIMS - 1, o = i * DIMS; d >= 0; d--) { const e = this.feat[o + d] - want[d]; c += e * e; if (c > best) return c; } return c; }
  /** The closest moment. The last few of a clip have nothing left to play. */
  find(want: Float32Array): [number, number] { let best = 1e9, at = 0; for (let i = 0; i < this.n; i++) { if (this.end[i] - i < 8) continue; const c = this.cost(i, want, best); if (c < best) { best = c; at = i; } } return [at, best]; }
  private read(i: number, flip: boolean, o: Shape) {
    const r = this.raw, L = 1e-4, Q = 1 / 32000; let c = i * this.ch; const m = flip ? -1 : 1, vec = (t: Vector3) => { t.set(r[c] * L * m, r[c + 1] * L, r[c + 2] * L); c += 3; }, turn = (t: Quaternion) => { t.set(r[c] * Q, r[c + 1] * Q * m, r[c + 2] * Q * m, r[c + 3] * Q); c += 4; };
    o.vx = r[c++] * L * 4 * m; o.vz = r[c++] * L * 4; o.turn = r[c++] * L * 4 * m; vec(o.hip); turn(o.pelvis); turn(o.chest); turn(o.head);
    for (const s of flip ? [1, 0] : [0, 1]) { vec(o.ankle[s]); turn(o.foot[s]); o.knee[s].set(r[c] * L * m, 0, r[c + 1] * L); c += 2; }
    const a = r[c] * L, b = r[c + 1] * L, on = r[c + 2]; o.toe[0] = flip ? b : a; o.toe[1] = flip ? a : b; o.on[0] = !!(on & (flip ? 2 : 1)); o.on[1] = !!(on & (flip ? 1 : 2));
  }
  private a = new Shape(); private b = new Shape();
  /** The body at frame f, which may lie between two. */
  at(f: number, o: Shape) {
    const i = Math.floor(f), j = Math.min(i + 1, this.end[i] - 1), k = f - i, { a, b } = this; this.read(this.map[i], this.flip[this.from[i]], a); this.read(this.map[j], this.flip[this.from[j]], b); const mix = (x: number, y: number) => x + (y - x) * k;
    o.vx = mix(a.vx, b.vx); o.vz = mix(a.vz, b.vz); o.turn = mix(a.turn, b.turn); o.hip.lerpVectors(a.hip, b.hip, k); o.pelvis.slerpQuaternions(a.pelvis, b.pelvis, k); o.chest.slerpQuaternions(a.chest, b.chest, k); o.head.slerpQuaternions(a.head, b.head, k);
    for (const s of [0, 1]) { o.ankle[s].lerpVectors(a.ankle[s], b.ankle[s], k); o.foot[s].slerpQuaternions(a.foot[s], b.foot[s], k); o.knee[s].lerpVectors(a.knee[s], b.knee[s], k); o.toe[s] = mix(a.toe[s], b.toe[s]); o.on[s] = a.on[s]; }
  }
}
export type Gait = 'up' | 'low' | 'limpL' | 'limpR';
let sets: Record<Gait, Set> | null = null;
export const motionReady = () => !!sets;
/** Take in the recordings, as tools/motion.ts wrote them. */
export function readMotion(buf: ArrayBuffer) {
  const len = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as { fps: number; ch: number; clips: { name: string; set: string; at: number; n: number }[]; lying: Parameters<typeof readLying>[0] }, raw = new Int16Array(buf, 4 + len);
  const pick = (names: string[], also: string[] = []) => { const a = head.clips.filter(c => names.includes(c.set)), b = head.clips.filter(c => also.includes(c.set)); return new Set(raw, head.ch, head.fps, [...a, ...b], [...a.map(() => false), ...b.map(() => true)]); };
  readLying(head.lying); sets = { up: pick(['up', 'run'], ['run']), low: pick(['low']), limpL: pick(['limp']), limpR: pick([], ['limp']) };
}
export async function loadMotion(url: string, cache: RequestCache = 'default') { try { const r = await fetch(url, { cache }); if (r.ok) readMotion(await r.arrayBuffer()); } catch { /* the simple walk does until next time */ } }

/** One foot as it stands in the world. */
interface Sole { /** ball of the foot */ p: Vector3; yaw: number; down: boolean; /** what is left of the jump from where it was to where the recording has it */ off: Vector3; offV: Vector3; /** where the recording has it, last time */ at: Vector3; offYaw: number; /** a step of its own, 0..1, to get back under the body */ step: number; ax: number; az: number; ayaw: number;
  /** for drawing: ankle, turn and toes */ ankle: Vector3; q: Quaternion; toe: number; knee: Vector3 }
const sole = (): Sole => ({ p: new Vector3(), yaw: 0, down: false, off: new Vector3(), offV: new Vector3(), at: new Vector3(), offYaw: 0, step: -1, ax: 0, az: 0, ayaw: 0, ankle: new Vector3(), q: new Quaternion(), toe: 0, knee: new Vector3() });
const yawOf = (o: Quaternion) => { v.set(0, 0, 1).applyQuaternion(o); return Math.atan2(v.x, v.z); };

export interface Want { x: number; z: number; vx: number; vz: number; /** where the gun points */ yaw: number; gait: Gait; /** crouched, 0..1 */ low: number; /** running flat out, gun down, 0..1 */ run: number }
export class Mover {
  /** Which way the hips' path faces. */ yaw = 0; /** World: the middle between the hip joints. */ hip = new Vector3(); pelvis = new Quaternion(); /** In the body's own space: pitch, turn and lean of chest and head. */ chest = new Euler(); head = new Euler(); feet = [sole(), sole()];
  /** Tipping into a start and back from a stop: ahead, and to the left. */ tip = { x: 0, z: 0 };
  /** How far the right foot is ahead of the left, for swinging what is carried. */ swing = 0;
  private live = false; private set: Set | null = null; private gait: Gait = 'up'; private f = 0; private wait = 0; private body = new Shape(); private next = new Shape(); private left = 1; private jump = new Shape(); private pv = [0, 0]; private acc = [0, 0]; private asked = [0, 0]; private backing = false; private turning = false; private aim = 0; private bend = 0; private stretch = 1; private q = new Float32Array(DIMS); private spin = 0; private sag = 0; private was = new Vector3();
  /** What was found and how well it fits, for looking into. */ info = { at: 0, cost: 0, clip: 0 };
  stop() { this.live = false; }
  update(o: Want, dt: number) {
    const S = sets![o.gait], sp = Math.hypot(o.vx, o.vz); let fresh = false; if (Math.hypot(o.x - this.was.x, o.z - this.was.z) > 1.5) this.live = false; this.was.set(o.x, 0, o.z); // put down somewhere else: start afresh
    if (!this.live) { this.live = true; this.yaw = this.aim = o.yaw; this.pv = [o.vx, o.vz]; this.acc = [0, 0]; this.spin = 0; this.left = 0; this.wait = 0; this.set = null; fresh = true; for (const s of [0, 1]) this.body.ankle[s].set(s ? -0.1 : 0.1, 0.12, 0); this.vel.fill(0); for (const f of this.feet) { f.down = false; f.off.set(0, 0, 0); f.offV.set(0, 0, 0); f.offYaw = 0; f.step = -1; } }
    if (dt > 0) for (const i of [0, 1]) { const now = i ? o.vz : o.vx; this.acc[i] += (clamp((now - this.pv[i]) / dt, -30, 30) - this.acc[i]) * Math.min(1, dt * 25); this.pv[i] = now; }
    // Hips turn towards the way you go as far as is comfortable: past that, you walk backwards or sideways.
    if (sp > 0.35) {
      const go = wrap(Math.atan2(o.vx, o.vz) - o.yaw), a = Math.abs(go); this.backing = a > (this.backing ? 1.75 : 2.15) && o.run < 0.5; const lean = this.backing ? wrap(go + Math.PI) : go;
      this.aim = o.yaw + clamp(lean * (0.72 + 0.28 * o.run), -1.15 - o.run, 1.15 + o.run); this.turning = true;
    } else { const d = Math.abs(wrap(o.yaw - this.aim)); if (d > 0.75) this.turning = true; if (this.turning) { this.aim = o.yaw; if (Math.abs(wrap(this.yaw - o.yaw)) < 0.08) this.turning = false; } }
    { const stiff = sp > 0.35 ? 13 : 9, d = wrap(this.aim - this.yaw), k = Math.exp(-stiff * dt), x = -d, n = (this.spin + stiff * x) * dt; this.spin = (this.spin - stiff * n) * k; this.yaw = wrap(this.aim + (x + n) * k); }
    const cs = Math.cos(this.yaw), sn = Math.sin(this.yaw), lx = o.vx * cs - o.vz * sn, lz = o.vz * cs + o.vx * sn, ax = this.acc[0] * cs - this.acc[1] * sn, az = this.acc[1] * cs + this.acc[0] * sn;
    { const k = Math.min(1, dt * 9); this.tip.z += (clamp(az * 0.021, -0.2, 0.3) - this.tip.z) * k; this.tip.x += (clamp(ax * 0.017, -0.18, 0.18) - this.tip.x) * k; }
    // Look for something better, a few times a second and whenever what is asked changes sharply.
    this.wait -= dt; const swerve = Math.hypot(o.vx - this.asked[0], o.vz - this.asked[1]) > 1.1;
    if (!this.set || this.gait !== o.gait || this.wait <= 0 || swerve || this.set.end[Math.floor(this.f)] - this.f < 2.5) {
      const w0 = this.q, b = this.body, ahead = (t: number) => t - 0.06, d = wrap(this.aim - this.yaw); let i = 0;
      // Nobody was recorded running crabwise: fast and askew, look for straight ahead (or back) and let the legs be turned the rest of the way.
      const askew = wrap(Math.atan2(lx, lz) - (this.backing ? Math.PI : 0)), tw = sp > 0.3 ? -askew * clamp((sp - 1.1) / 1.2, 0, 1) : 0, ct = Math.cos(tw), st = Math.sin(tw), qx = lx * ct + lz * st, qz = lz * ct - lx * st, bx = ax * ct + az * st, bz = az * ct - ax * st;
      const mx = qx + bx * 0.12, mz = qz + bz * 0.12, cap = Math.min(1, 6.2 / Math.max(0.1, Math.hypot(mx, mz)));
      for (const s of [0, 1]) { w0[i++] = b.ankle[s].x; w0[i++] = b.ankle[s].y; w0[i++] = b.ankle[s].z; } for (const s of [0, 1]) { w0[i++] = this.vel[s * 2]; w0[i++] = this.vel[s * 2 + 1]; }
      w0[i++] = qx; w0[i++] = qz; for (const t of [0.2, 0.4]) { w0[i++] = qx * 0.06 + mx * cap * ahead(t); w0[i++] = qz * 0.06 + mz * cap * ahead(t); } w0[i++] = d * 0.75; w0[i++] = d * 0.95; w0[i++] = o.gait === 'up' ? sp > 0.4 ? 0.9 - sp * 0.008 : 0.94 : S.tall;
      for (let k = 0; k < DIMS; k++) w0[k] *= S.scale[k];
      const same = this.set === S, [at, cost] = S.find(w0), now = same && S.end[Math.floor(this.f)] - this.f > 3 ? S.cost(Math.floor(this.f), w0) : 1e9;
      if (cost < now * 0.8 - 0.2 && !(same && at >= this.f - 3 && at < this.f + 6)) { S.at(at, this.next); if (!fresh) this.melt(this.next); this.f = at; this.set = S; this.info.at = at; this.info.clip = S.from[at]; } else if (!this.set || !same) { this.set = S; this.f = at; }
      this.info.cost = Math.min(cost, now); this.gait = o.gait; this.wait = 0.1; this.asked = [o.vx, o.vz];
    }
    // Play on, a little faster or slower, and stretch the stride for the rest.
    const D = this.set!, b = this.next; D.at(Math.min(this.f, D.end[Math.floor(this.f)] - 1), b); const cv = Math.hypot(b.vx, b.vz), ratio = sp > 0.3 && cv > 0.25 ? sp / cv : 1, rate = clamp(Math.sqrt(ratio), 0.8, 1.3), k = Math.min(1, dt * 12);
    this.stretch += (clamp(ratio / rate, 0.45, 1.75) - this.stretch) * k; this.bend += (clamp(sp > 0.3 && cv > 0.25 ? wrap(Math.atan2(lx, lz) - Math.atan2(b.vx, b.vz)) : 0, -1, 1) - this.bend) * k;
    this.f = Math.min(this.f + dt * 30 * rate, D.end[Math.floor(this.f)] - 1);
    this.left = Math.max(0, this.left - dt / 0.26); this.pose(b);
    const { body } = this;
    // The body, in the world.
    this.hip.set(body.hip.x, 0, body.hip.z).applyAxisAngle(UP, this.yaw); this.hip.x += o.x; this.hip.z += o.z; const drop = o.low * 0.27; const tall = o.gait === 'low' ? body.hip.y : body.hip.y - Math.min(0, body.hip.y - 0.85) * 0.6; let y = tall - drop - 0.012;
    q.setFromAxisAngle(UP, this.yaw); this.pelvis.copy(q).multiply(body.pelvis); this.chest.setFromQuaternion(body.chest, 'YXZ'); this.head.setFromQuaternion(body.head, 'YXZ');
    // Feet: down means it stays put, whatever the body does over it.
    const ux = sp > 0.3 ? lx / sp : 0, uz = sp > 0.3 ? lz / sp : 1, still = sp < 0.3, cb = Math.cos(this.bend), sb = Math.sin(this.bend);
    this.feet.forEach((f, s) => {
      const a = body.ankle[s], side = s ? -0.1 : 0.1; let dx = a.x - body.hip.x, dz = a.z - body.hip.z; { const tx = dx * cb + dz * sb; dz = dz * cb - dx * sb; dx = tx; } const along = (dx - side) * ux + dz * uz; dx += ux * along * (this.stretch - 1); dz += uz * along * (this.stretch - 1);
      dx += body.hip.x + o.low * side * 0.5; dz += body.hip.z + (still ? o.low * (s ? -0.14 : 0.1) : 0); w.set(dx, a.y, dz).applyAxisAngle(UP, this.yaw); q.setFromAxisAngle(UP, this.yaw).multiply(body.foot[s]); const face = yawOf(q), ball = v.copy(BALL).applyQuaternion(q).add(w); ball.x += o.x; ball.z += o.z; ball.y = Math.max(0.026, ball.y);
      const tx = ball.x, ty = ball.y, tz = ball.z, fade = Math.exp(-dt * 16), go = dt > 0 ? 1 / dt : 0;
      const lift = () => { f.down = false; f.off.set(f.p.x - tx, f.p.y - ty, f.p.z - tz); f.offYaw = wrap(f.yaw - face); f.offV.set(clamp((f.at.x - tx) * go, -9, 9), 0, clamp((f.at.z - tz) * go, -9, 9)); }; // it leaves the ground from standstill
      { const n = u.copy(f.offV).addScaledVector(f.off, 16).multiplyScalar(dt); f.offV.addScaledVector(n, -16).multiplyScalar(fade); f.off.add(n).multiplyScalar(fade); f.offYaw *= fade; } const on = body.on[s];
      if (f.step >= 0) { // stepping back under the body
        f.step = Math.min(1, f.step + dt / 0.3); const e = f.step * f.step * (3 - 2 * f.step); f.p.set(f.ax + (tx - f.ax) * e, 0.026 + Math.sin(f.step * Math.PI) * 0.06, f.az + (tz - f.az) * e); f.yaw = f.ayaw + wrap(face - f.ayaw) * e; if (f.step >= 1 || !still && !on) { f.step = -1; f.down = f.step < 0 && on; if (!f.down) lift(); }
      } else {
        if (f.down && !on && !still) lift();
        if (f.down) {
          const gap = Math.hypot(f.p.x - tx, f.p.z - tz), skew = Math.abs(wrap(f.yaw - face)); f.p.y += (Math.max(0.026, Math.min(ty, 0.04)) - f.p.y) * Math.min(1, dt * 20);
          if (still ? (gap > 0.13 || skew > 0.5) && this.feet[1 - s].step < 0 : gap > 0.32 + sp * 0.03 || skew > 0.9) { if (still) { f.step = 0; f.ax = f.p.x; f.az = f.p.z; f.ayaw = f.yaw; f.down = false; } else lift(); }
        }
        if (!f.down && f.step < 0) { f.p.set(tx + f.off.x, Math.max(0.026, ty + f.off.y), tz + f.off.z); f.yaw = wrap(face + f.offYaw); if (on && f.p.y < 0.075 && Math.hypot(f.off.x, f.off.z) < 0.22 || still && f.off.lengthSq() < 4e-4) f.down = true; }
      }
      f.at.set(tx, ty, tz); f.q.setFromAxisAngle(UP, wrap(f.yaw - face)).multiply(q); if (f.step >= 0 || still && f.down) { eu.setFromQuaternion(f.q, 'YXZ'); eu.x *= 0.25; eu.z *= 0.25; f.q.setFromEuler(eu); } f.ankle.copy(BALL).negate().applyQuaternion(f.q).add(f.p); f.toe = body.toe[s];
      const kx = body.knee[s].x - (body.hip.x + a.x) / 2, kz = body.knee[s].z - (body.hip.z + a.z) / 2; f.knee.set(kx - side * 0.5, 0, kz + 0.12).applyAxisAngle(UP, this.yaw + this.bend * 0.5).normalize();
    });
    // The hips come down until both legs reach; if that is not enough the heel comes up instead.
    const free = y; for (const pass of [0, 1]) { if (pass) { this.sag = fresh ? free - y : this.sag + (free - y - this.sag) * Math.min(1, dt * 22); y = free - this.sag; } this.feet.forEach((f, s) => {
      const j = v.set(s ? -0.095 : 0.095, -0.02, 0).applyQuaternion(this.pelvis), hx = this.hip.x + j.x, hz = this.hip.z + j.z, dy = j.y + 0.02, h = Math.hypot(f.ankle.x - hx, f.ankle.z - hz), top = f.ankle.y + Math.sqrt(Math.max(0, REACH * REACH - h * h)) - dy, least = tall - drop - 0.07;
      if (!pass) y = Math.min(y, Math.max(top, least)); else if (y > top) { for (let i = 0; i < 6; i++) { f.q.multiply(q.setFromAxisAngle(w.set(1, 0, 0), 0.13)); f.ankle.copy(BALL).negate().applyQuaternion(f.q).add(f.p); f.toe -= 0.13; const g = Math.hypot(f.ankle.x - hx, f.ankle.z - hz); if (f.ankle.y + Math.sqrt(Math.max(0, REACH * REACH - g * g)) - dy >= y) break; } }
    }); }
    this.hip.y = y; { const a = this.feet[0].ankle, c = this.feet[1].ankle; this.swing = (c.x - a.x) * sn + (c.z - a.z) * cs; }
  }
  private vel = [0, 0, 0, 0];
  /** Keep the difference between how the body stands and how it is about to, and let it fade. */
  private melt(n: Shape) {
    const b = this.body, j = this.jump; this.left = 1; j.hip.copy(b.hip).sub(n.hip); for (const k of ['pelvis', 'chest', 'head'] as const) j[k].copy(b[k]).multiply(q.copy(n[k]).invert());
    for (const s of [0, 1]) { j.ankle[s].copy(b.ankle[s]).sub(n.ankle[s]); j.foot[s].copy(b.foot[s]).multiply(q.copy(n.foot[s]).invert()); j.knee[s].copy(b.knee[s]).sub(n.knee[s]); j.toe[s] = b.toe[s] - n.toe[s]; }
  }
  private pose(n: Shape) {
    const b = this.body, j = this.jump, k = this.left * this.left * (3 - 2 * this.left), one = q.identity().clone(), mix = (o: Quaternion, a: Quaternion, d: Quaternion) => { o.copy(one).slerp(d, k).multiply(a); }; b.hip.copy(n.hip).addScaledVector(j.hip, k); mix(b.pelvis, n.pelvis, j.pelvis); mix(b.chest, n.chest, j.chest); mix(b.head, n.head, j.head);
    for (const s of [0, 1]) { b.ankle[s].copy(n.ankle[s]).addScaledVector(j.ankle[s], k); mix(b.foot[s], n.foot[s], j.foot[s]); b.knee[s].copy(n.knee[s]).addScaledVector(j.knee[s], k); b.toe[s] = n.toe[s] + j.toe[s] * k; b.on[s] = n.on[s]; }
    { const D = this.set!, i = Math.floor(this.f), o = i * DIMS; for (let d = 0; d < 4; d++) this.vel[d] = D.feat[o + 6 + d] / D.scale[6 + d]; } b.vx = n.vx; b.vz = n.vz;
  }
}
