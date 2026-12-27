// Hands, guns and getting down: every hand is on its gun, sights come up to the eye, nothing swings through the chest at a run, and nobody jumps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { TICK, type GunId } from '../src/sim/config.ts';
import { makeGun } from '../src/sim/items.ts';
import { createPlayer, type Player } from '../src/sim/player.ts';
import { P, PARTS } from '../src/sim/rig.ts';
import { PlayerView } from '../src/view/actors.ts';
import { B } from '../src/view/body.ts';
import { HOLDS, LAID, onFore, onGrip } from '../src/view/hold.ts';
import { readMotion } from '../src/view/motion.ts';
import { LIE } from '../src/sim/config.ts';

// Cloth patterns are painted on a canvas, which there is none of here.
const blank: unknown = new Proxy(function () { /* draws nothing */ }, { get: (_, k) => k === 'data' ? new Uint8ClampedArray(4 * 1024 * 1024) : k === Symbol.toPrimitive ? () => 0 : blank, apply: () => blank, set: () => true });
(globalThis as any).document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => blank }) };
{ const b = readFileSync('public/motion.bin'); readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); }

const body = { setTranslation() { /* */ } } as any, fake = { phys: {}, world: { createRigidBody: () => body, createCollider: () => body } } as any;
function person(id: GunId) { let p: Player; try { p = createPlayer(fake, 0, 0, 0); } catch { p = createPlayer(new Proxy({}, { get: () => fake.world }) as any, 0, 0, 0); } p.guns = [makeGun(id), null, null]; p.cur = 0; p.ready = 1; return p; }
const view = () => new PlayerView(new THREE.Scene(), new THREE.Texture()) as any;
const palm = (v: any, left: boolean) => { const i = (left ? B.handL : B.handR) - PARTS; return new THREE.Vector3(left ? -0.02 : 0.02, -0.092, 0).applyQuaternion(v.fig.ends.q[i]).add(v.fig.ends.p[i]); };
function gaps(v: any, id: string, near = 0) { const at = new THREE.Vector3(), q = new THREE.Quaternion(); onFore(HOLDS[id], null, v.gunPos, v.gunQ, at, q, near); const l = at.distanceTo(palm(v, true)); onGrip(HOLDS[id], v.gunPos, v.gunQ, at, q); return [l, at.distanceTo(palm(v, false))]; }
/** Moves a player at (vx, vz) for n ticks, calling `each` after every one. */
function play(v: any, p: Player, n: number, vx: number, vz: number, each: (t: number) => void = () => { /* */ }) {
  p.vx = vx; p.vz = vz; p.speed = Math.hypot(vx, vz); for (let t = 0; t < n; t++) { p.px = p.x; p.pz = p.z; p.x += vx * TICK; p.z += vz * TICK; p.phase += p.speed * TICK * 2.5; v.update(p, 1, TICK, t * TICK); each(t); }
}
const LONG = Object.keys(HOLDS).filter(k => HOLDS[k].butt) as GunId[], ALL = Object.keys(HOLDS).filter(k => k !== 'hands') as GunId[];

test('both hands are on every gun: standing, aiming, crouched, walking, looking up and down, running, lying', () => {
  for (const id of ALL) {
    const v = view(), check = (what: string, near = 0) => { const [l, r] = gaps(v, id, near); assert.ok(l < 0.015 && r < 0.015, `${id}, ${what}: left ${l.toFixed(3)}, right ${r.toFixed(3)}`); };
    const p = person(id); play(v, p, 40, 0, 0); check('standing'); p.ads = 1; play(v, p, 40, 0, 0); check('aiming');
    for (const g of [-0.35, 0.35]) { p.gunPitch = g; play(v, p, 30, 0, 0); check(`aiming, pitch ${g}`); } p.gunPitch = 0; p.crouch = 1; play(v, p, 40, 0, 0); check('crouched, aiming'); p.ads = 0; play(v, p, 40, 0, 0); check('crouched'); p.crouch = 0;
    play(v, p, 90, 0, 2.5, t => { if (t > 40) check('walking'); }); play(v, p, 90, -1.5, 0, t => { if (t > 40) check('sideways'); });
    if (HOLDS[id].butt) { p.ready = 0; play(v, p, 100, 0, 5, t => { if (t > 40) check('running'); }); p.ready = 1; }
    p.prone = 1; play(v, p, 60, 0, 0); check('lying', HOLDS[id].butt ? LAID.near : 0); p.ads = 1; play(v, p, 40, 0, 0); check('lying, aiming', HOLDS[id].butt ? LAID.near : 0);
    for (const i of [0, 1]) { const a = new THREE.Vector3(0, 1, 0).applyQuaternion(v.pose.q[i ? P.uarmR : P.uarmL]).angleTo(new THREE.Vector3(0, -1, 0).applyQuaternion(v.pose.q[i ? P.farmR : P.farmL])); assert.ok(a > 0.65 && a < 2.8, `${id}, lying: arm ${i} bent to ${a.toFixed(2)}`); }
  }
});

test('aiming brings the sights before the eye and the stock to the shoulder', () => {
  for (const id of ALL) {
    const v = view(), p = person(id); p.ads = 1; play(v, p, 60, 0, 0); const h = HOLDS[id], eye = new THREE.Vector3(h.butt ? -0.032 : -0.018, 0.022, 0.09).applyQuaternion(v.pose.q[P.head]).add(v.pose.p[P.head]), local = eye.sub(v.gunPos).applyQuaternion(v.gunQ.clone().invert());
    assert.ok(Math.hypot(local.x, local.y - h.sight) < 0.015, `${id}: eye ${local.x.toFixed(3)}, ${(local.y - h.sight).toFixed(3)} off the sights`); assert.ok(local.z < 0.1, `${id}: eye behind them`);
    if (h.butt) { const b = h.butt.clone().applyQuaternion(v.gunQ).add(v.gunPos), c = b.sub(v.pose.p[P.chest]).applyQuaternion(v.pose.q[P.chest].clone().invert()); assert.ok(c.x < 0 && c.x > -0.26 && c.y > 0.04 && c.y < 0.36, `${id}: stock at ${c.toArray().map(n => n.toFixed(2))}`); }
  }
});

test('at a run they look about towards the mouse, and the gun goes along without touching the chest', () => {
  for (const id of LONG) {
    const v = view(), p = person(id); p.ready = 0; const turn: number[] = [], look: number[] = []; let was = 0, jerk = 0;
    play(v, p, 140, 0, 5, t => { p.yaw = p.pyaw = p.gunYaw = Math.sin(t / 15) * 1.1; if (t < 50) return; const inv = v.pose.q[P.chest].clone().invert(), F = new THREE.Vector3(0, 0, 1).applyQuaternion(v.gunQ); turn.push(Math.atan2(F.x, F.z)); const H = new THREE.Vector3(0, 0, 1).applyQuaternion(v.pose.q[P.head]); look.push(Math.atan2(H.x, H.z)); if (t > 50) jerk = Math.max(jerk, Math.abs(turn.at(-1)! - was)); was = turn.at(-1)!; const [l, r] = gaps(v, id); assert.ok(l < 0.015 && r < 0.015, `${id}: hands ${l.toFixed(3)}, ${r.toFixed(3)}`);
      for (const z of [-0.2, -0.1, 0, 0.1, 0.2, 0.3]) { const c = new THREE.Vector3(0, 0, z).applyQuaternion(v.gunQ).add(v.gunPos).sub(v.pose.p[P.chest]).applyQuaternion(inv); assert.ok(c.z > 0.15 || Math.abs(c.x) > 0.24, `${id} at ${t}: ${c.toArray().map(n => n.toFixed(2))}`); } });
    const span = (a: number[]) => Math.max(...a) - Math.min(...a); assert.ok(span(look) > 1.4, `${id}: the head turns only ${span(look).toFixed(2)} of 2.2`); assert.ok(span(turn) > 0.7 && span(turn) < 1.9, `${id}: the gun turns ${span(turn).toFixed(2)}`); assert.ok(jerk < 0.12, `${id}: the gun jerks ${jerk.toFixed(3)} in a tick`);
  }
});

test('running with a pistol, elbows stay down however far they look round', () => {
  for (const id of ['pistol', 'revolver'] as GunId[]) { const v = view(), p = person(id); p.ready = 0; play(v, p, 140, 0, 5, t => { p.yaw = p.pyaw = p.gunYaw = Math.sin(t / 15) * 1.1; if (t < 50) return;
    for (const u of [P.uarmL, P.uarmR]) { const d = new THREE.Vector3(0, -1, 0).applyQuaternion(v.pose.q[u]).applyQuaternion(v.pose.q[P.chest].clone().invert()); assert.ok(d.y < -0.15 && Math.abs(d.x) < 0.75, `${id} at ${t}, arm ${u}: ${d.toArray().map(n => n.toFixed(2))}`); } }); }
});

test('running with a pistol the arms swing wide and never freeze or scrunch up', () => {
  const v = view(), p = person('pistol'); p.ready = 0; const at: number[][] = [[], []]; let tight = 9, still = 0, most = 0; const was = [0, 0];
  play(v, p, 200, 0, 5, t => { if (t < 60) return; const inv = v.pose.q[P.chest].clone().invert(); let moved = 0;
    for (const i of [0, 1]) { const u = new THREE.Vector3(0, 1, 0).applyQuaternion(v.pose.q[i ? P.uarmR : P.uarmL]), f = new THREE.Vector3(0, -1, 0).applyQuaternion(v.pose.q[i ? P.farmR : P.farmL]); tight = Math.min(tight, u.angleTo(f)); const z = palm(v, !i).sub(v.pose.p[P.chest]).applyQuaternion(inv).z; at[i].push(z); moved = Math.max(moved, Math.abs(z - was[i])); was[i] = z; }
    still = moved < 0.002 ? still + 1 : 0; most = Math.max(most, still); });
  for (const i of [0, 1]) assert.ok(Math.max(...at[i]) - Math.min(...at[i]) > 0.35, `arm ${i} swings only ${(Math.max(...at[i]) - Math.min(...at[i])).toFixed(2)} m`);
  assert.ok(tight > 1.05, `elbow shut to ${tight.toFixed(2)}`); assert.ok(most < 5, `both hands hang still for ${most} ticks`);
});

test('getting down and up again: hand, knee, chest, with no jumps and nothing under the ground', () => {
  for (const id of ['carbine', 'pistol'] as GunId[]) for (const cr of [0, 1]) {
    const v = view(), p = person(id); p.crouch = cr; play(v, p, 60, 0, 0); const last = v.pose.p.map((q: THREE.Vector3) => q.clone()), firsts: Record<string, number> = {}; let step = 0, where = '', face = 1; const rise: number[] = [];
    const each = () => { v.pose.p.forEach((q: THREE.Vector3, i: number) => { const d = q.distanceTo(last[i]); if (d > step) { step = d; where = `part ${i}, ${p.prone.toFixed(2)} down, entry ${cr}`; } assert.ok(q.y > 0.02, `part ${i} at ${q.y.toFixed(3)}, ${p.prone.toFixed(2)} down`); last[i].copy(q); }); };
    for (let t = 0; p.prone < 1; t++) { p.prone = Math.min(1, p.prone + TICK * LIE.down); play(v, p, 1, 0, LIE.far * LIE.down, each); if (palm(v, true).y < 0.12) firsts.hand ??= p.prone; if (Math.min(v.pose.p[P.shinL].y, v.pose.p[P.shinR].y) < 0.17) firsts.knee ??= p.prone; if (v.pose.p[P.chest].y < 0.4) firsts.chest ??= p.prone; }
    assert.ok(firsts.hand < firsts.chest && firsts.knee < firsts.chest, JSON.stringify(firsts)); play(v, p, 60, 0, 0, each); play(v, p, 120, 0, 0.55, each); assert.ok(v.pose.p[P.chest].y < 0.45);
    for (; p.prone > 0;) { p.prone = Math.max(0, p.prone - TICK * LIE.up); play(v, p, 1, 0, -LIE.far * LIE.up, each); rise.push(v.pose.p[P.chest].y); if (p.prone > 0.05 && p.prone < 0.95) face = Math.min(face, new THREE.Vector3(0, 0, 1).applyQuaternion(v.pose.q[P.head]).y); if (cr) p.crouch = Math.min(1, p.crouch + TICK * 5); }
    for (let i = 0; i + 20 < rise.length; i++) if (rise[i] > 0.35 && rise[i + 20] < (cr ? 0.75 : 1.15)) assert.ok(rise[i + 20] - rise[i] > 0.02, `${id}: stops halfway up, at ${rise[i].toFixed(2)} (${i} of ${rise.length})`);
    assert.ok(face > -0.6, `${id}: looks ${face.toFixed(2)} at the ground`); play(v, p, 60, 0, 0, each); assert.ok(step < 0.15, `${id}: a part jumped ${step.toFixed(3)} m in one tick: ${where}`);
  }
});

test('pushing off the ground, elbows bend the way elbows do: behind the hand, never over the shoulder, never shut', () => {
  for (const id of ['carbine', 'pistol'] as GunId[]) for (const cr of [0, 1]) {
    const v = view(), p = person(id); p.crouch = cr; play(v, p, 60, 0, 0); let front = 0, high = 0, tight = 9; const say = ['', '', ''];
    const each = () => { for (const i of [0, 1]) {
      const u = i ? P.uarmR : P.uarmL, f = i ? P.farmR : P.farmL, top = new THREE.Vector3(0, 0.14, 0).applyQuaternion(v.pose.q[u]).add(v.pose.p[u]), elbow = new THREE.Vector3(0, -0.145, 0).applyQuaternion(v.pose.q[u]).add(v.pose.p[u]), hand = palm(v, !i), on = v.down.palm[i], where = `${id} ${cr} arm ${i}, ${p.prone.toFixed(2)} down`;
      if (on > 0.95 && v.lay < 0.7) { const d = elbow.z - Math.max(top.z, hand.z); if (d > front) { front = d; say[0] = where; } }
      if (p.prone > 0.3 && p.prone < 1) { const d = elbow.y - top.y; if (d > high) { high = d; say[1] = where; } }
      const a = new THREE.Vector3(0, 1, 0).applyQuaternion(v.pose.q[u]).angleTo(new THREE.Vector3(0, -1, 0).applyQuaternion(v.pose.q[f])); if (p.prone > 0 && p.prone < 1 && a < tight) { tight = a; say[2] = where; }
    } };
    for (; p.prone < 1;) { p.prone = Math.min(1, p.prone + TICK * LIE.down); play(v, p, 1, 0, LIE.far * LIE.down, each); } play(v, p, 60, 0, 0, each);
    for (; p.prone > 0;) { p.prone = Math.max(0, p.prone - TICK * LIE.up); play(v, p, 1, 0, -LIE.far * LIE.up, each); }
assert.ok(front < 0.05, `elbow ${front.toFixed(2)} m in front of hand and shoulder: ${say[0]}`); assert.ok(high < 0.16, `elbow ${high.toFixed(2)} m over the shoulder: ${say[1]}`); assert.ok(tight > 0.6, `elbow shut to ${tight.toFixed(2)}: ${say[2]}`);
  }
});
