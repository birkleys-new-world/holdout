// Turns motion recordings into what the game plays: public/motion.bin (survivors: whole stretches to search through) and
// src/sim/gaits.ts (zombies: one loop per way of walking). Only needed again to add or change movement:
//   node tools/motion.ts <folder of 100STYLE .bvh files> <folder of CMU .bvh files>
// 100STYLE by Ian Mason, CC BY 4.0 (ianxmason.github.io/100style). CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), free to use.
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Quaternion, Vector3 } from 'three';
import { LEG } from '../src/sim/rig.ts';
import { readBvh, smooth, unwrap, type Take } from './bvh.ts';

const [STYLE, CMU] = process.argv.slice(2), FPS = 30, Y = new Vector3(0, 1, 0), v = new Vector3(), Zq = (s: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), s * Math.PI / 2);
const NAMES = {
  style: { chest: 'Chest3', head: 'Head', th: 'Hip', sh: 'Knee', an: 'Ankle', toe: 'Toe', ua: 'Shoulder', fa: 'Elbow' },
  cmu: { chest: 'Spine1', head: 'Head', th: 'UpLeg', sh: 'Leg', an: 'Foot', toe: 'ToeBase', ua: 'Arm', fa: 'ForeArm' },
};
interface Clip { n: number; /** ground path and facing, our metres */ x: number[]; z: number[]; yaw: number[]; hip: Vector3[]; ankle: [Vector3[], Vector3[]]; knee: [Vector3[], Vector3[]]; on: [boolean[], boolean[]]; q: { pelvis: Quaternion[]; chest: Quaternion[]; head: Quaternion[]; limbs: Quaternion[][]; foot: [Quaternion[], Quaternion[]]; toe: [number[], number[]] } }
/** The recording on our legs' length, floor at 0. */
function clip(file: string, kind: 'style' | 'cmu', cut = 1, calm = 4, turn = 5): Clip {
  const t: Take = readBvh(file, FPS, kind === 'cmu' ? 0.056444 : 0.01, kind === 'cmu'), N = NAMES[kind], id = (s: string, n: string) => t.id[s + n];
  let F = t.frames; if (kind === 'style') F = F.slice(20, 20 + Math.floor((F.length - 40) * cut));
  const j = (['Left', 'Right'] as const).map(s => ({ th: id(s, N.th), sh: id(s, N.sh), an: id(s, N.an), toe: id(s, N.toe), ua: id(s, N.ua), fa: id(s, N.fa) }));
  const leg = F[0].p[j[0].th].distanceTo(F[0].p[j[0].sh]) + F[0].p[j[0].sh].distanceTo(F[0].p[j[0].an]), k = (LEG.thigh + LEG.shin) / leg;
  const toes = F.flatMap(f => j.map(s => f.p[s.toe].y)).sort((a, b) => a - b), floor = toes[Math.floor(toes.length * 0.05)];
  const mid = (f: Take['frames'][0]) => f.p[j[0].th].clone().add(f.p[j[1].th]).multiplyScalar(0.5), hips = F.map(mid);
  const x = smooth(smooth(hips.map(h => h.x * k), calm), calm), z = smooth(smooth(hips.map(h => h.z * k), calm), calm);
  const yaw = smooth(unwrap(F.map(f => { v.set(0, 0, 1).applyQuaternion(f.q[0]); return Math.atan2(v.x, v.z); })), turn), ground = floor * k - 0.02;
  // ankles from the hip down, so legs reach exactly as far as they did
  const put = (p: Vector3, i: number) => new Vector3(p.x * k - x[i], p.y * k - ground, p.z * k - z[i]).applyAxisAngle(Y, -yaw[i]);
  const on = j.map(s => { const raw = F.map((f, i) => { const a = F[Math.max(0, i - 1)].p[s.toe], b = F[Math.min(F.length - 1, i + 1)].p[s.toe], sp = Math.hypot(b.x - a.x, b.z - a.z) * k * FPS / 2; return f.p[s.toe].y * k - ground < (kind === 'cmu' ? 0.08 : 0.065) && sp < (kind === 'cmu' ? 1.5 : 0.75); }); return raw.map((c, i) => c ? !!(raw[i - 1] || raw[i + 1]) : !!(raw[i - 1] && raw[i + 1])); }) as [boolean[], boolean[]];
  const un = yaw.map(y => new Quaternion().setFromAxisAngle(Y, -y)), rel = (n: number, after?: Quaternion) => F.map((f, i) => { const q = un[i].clone().multiply(f.q[n]); return after ? q.multiply(after) : q; });
  return {
    n: F.length, x, z, yaw, hip: hips.map(put), ankle: j.map(s => F.map((f, i) => put(f.p[s.an], i))) as Clip['ankle'], knee: j.map(s => F.map((f, i) => put(f.p[s.sh], i))) as Clip['knee'], on,
    q: { pelvis: rel(0), chest: rel(t.id[N.chest]), head: rel(t.id[N.head]), limbs: [rel(j[0].ua, Zq(1)), rel(j[0].fa, Zq(1)), rel(j[1].ua, Zq(-1)), rel(j[1].fa, Zq(-1)), rel(j[0].th), rel(j[0].sh), rel(j[1].th), rel(j[1].sh)], foot: j.map(s => rel(s.an)) as [Quaternion[], Quaternion[]],
      toe: j.map(s => F.map(f => { const d = f.q[s.an].clone().invert().multiply(f.q[s.toe]); return 2 * Math.atan2(d.x, d.w); })) as [number[], number[]] },
  };
}

// --- survivors ----------------------------------------------------------------------------------------------------------------
/** What each frame holds, in order. Lengths in 1/10000 m, turns in 1/32000. */
const CH = 39, out: number[] = [], index: { name: string; set: string; at: number; n: number }[] = [];
const L = (m: number) => Math.round(Math.max(-3.2, Math.min(3.2, m)) * 10000), Q = (q: Quaternion) => { const s = q.w < 0 ? -32000 : 32000; return [q.x * s, q.y * s, q.z * s, q.w * s].map(Math.round); };
function keep(name: string, set: string, c: Clip) {
  index.push({ name, set, at: out.length / CH, n: c.n });
  for (let i = 0; i < c.n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(c.n - 1, i + 1), dt = (b - a) / FPS; v.set((c.x[b] - c.x[a]) / dt, 0, (c.z[b] - c.z[a]) / dt).applyAxisAngle(Y, -c.yaw[i]);
    const row = [L(v.x / 4), L(v.z / 4), L((c.yaw[b] - c.yaw[a]) / dt / 4), L(c.hip[i].x), L(c.hip[i].y), L(c.hip[i].z), ...Q(c.q.pelvis[i]), ...Q(c.q.chest[i]), ...Q(c.q.head[i])];
    for (const s of [0, 1]) row.push(L(c.ankle[s][i].x), L(c.ankle[s][i].y), L(c.ankle[s][i].z), ...Q(c.q.foot[s][i]), L(c.knee[s][i].x), L(c.knee[s][i].z));
    row.push(L(c.q.toe[0][i]), L(c.q.toe[1][i]), (c.on[0][i] ? 1 : 0) + (c.on[1][i] ? 2 : 0));
    if (row.length !== CH && i === 0) throw new Error(`row of ${row.length}`); out.push(...row);
  }
}
/** Runs were filmed across a small stage, two steps at a time: take the stride that meets its own beginning best and run on with it. */
function onward(c: Clip, times: number): Clip | null {
  const P = [c.q.chest, c.q.pelvis, ...c.q.limbs]; let best = 1e9, a = 0, n = 0;
  for (let i = 1; i < c.n - 15; i++) for (let k = 15; k <= 24 && i + k < c.n - 1; k++) { let e = 0; for (const q of P) e += q[i].angleTo(q[i + k]); for (const s of [0, 1]) e += c.ankle[s][i].distanceTo(c.ankle[s][i + k]) * 6 + c.ankle[s][i + 1].distanceTo(c.ankle[s][i + 1 + k]) * 4; if (e < best) { best = e; a = i; n = k; } }
  if (best > 3.2) return null; const m = n * times, map = Array.from({ length: m }, (_, i) => { const k = i % n, w = Math.max(0, (k / n - 0.6) / 0.4) ** 2 * Math.min(1, (a + k - n >= 0 ? 1 : 0)); return [a + k, w ? a + k - n : a + k, w] as const; });
  // before the start there may be nothing to melt into: then the difference is spread over the stride instead
  const vec = (v: Vector3[]) => map.map(([i, j, w], o) => w ? v[i].clone().lerp(v[j], w) : v[i].clone().addScaledVector(v[a].clone().sub(v[a + n]), a >= n * 0.4 ? 0 : (o % n) / n)), quat = (q: Quaternion[]) => { const d = q[a].clone().multiply(q[a + n].clone().invert()), one = new Quaternion(); return map.map(([i, j, w], o) => w ? q[i].clone().slerp(q[j], w) : a >= n * 0.4 ? q[i].clone() : one.clone().slerp(d, (o % n) / n).multiply(q[i])); };
  const x = [0], z = [0]; for (let i = 1; i < m; i++) { const f = map[i][0]; v.set(c.x[f] - c.x[f - 1], 0, c.z[f] - c.z[f - 1]).applyAxisAngle(Y, -c.yaw[f]); x.push(x[i - 1] + v.x * 0.2); z.push(z[i - 1] + v.z); }
  return { n: m, x: smooth(x, 3), z: smooth(z, 3), yaw: x.map(() => 0), hip: vec(c.hip), ankle: [vec(c.ankle[0]), vec(c.ankle[1])], knee: [vec(c.knee[0]), vec(c.knee[1])], on: c.on.map(o => map.map(([i]) => o[i])) as Clip['on'], q: { pelvis: quat(c.q.pelvis), chest: quat(c.q.chest), head: quat(c.q.head), limbs: [], foot: [quat(c.q.foot[0]), quat(c.q.foot[1])], toe: c.q.toe.map(t => map.map(([i]) => t[i])) as Clip['q']['toe'] } };
}
const M = ['FW', 'BW', 'SW', 'FR', 'BR', 'SR', 'ID', 'TR1'];
for (const m of M) keep(`Neutral_${m}`, 'up', clip(join(STYLE, `Neutral_${m}.bvh`), 'style', m === 'ID' || m === 'TR1' ? 1 : 0.6));
for (const m of M) keep(`Rushed_${m}`, 'up', clip(join(STYLE, `Rushed_${m}.bvh`), 'style'));
for (const f of readdirSync(CMU).filter(f => f.endsWith('.bvh') && !['09_10.bvh', '104_01.bvh', '139_10.bvh', '77_16.bvh'].includes(f)).sort()) { const c = clip(join(CMU, f), 'cmu'), name = f.slice(0, -4); keep(name, 'run', c); if (/^(09_0[1589]|127_0[678]|16_(35|45|46|48|55)|104_(04|37|48)|141_02|143_01|128_0[23]|02_03)$/.test(name)) { const on = onward(c, 7); if (on) keep(`${name}_on`, 'run', on); console.log(name, on ? `runs on: ${on.n / 7} frames, ${((on.z[on.n - 1]) / on.n * FPS).toFixed(2)} m/s` : 'does not meet itself'); } }
for (const m of M) keep(`Crouched_${m}`, 'low', clip(join(STYLE, `Crouched_${m}.bvh`), 'style', m === 'TR1' ? 0.8 : 0.45));
for (const m of M) keep(`LimpLeft_${m}`, 'limp', clip(join(STYLE, `LimpLeft_${m}.bvh`), 'style', m === 'TR1' ? 0.6 : 0.4));
/** Getting down on your belly: somebody getting up off it (77_16), played backwards and left for right, so that the left hand goes down and the right keeps the gun. From standing to lying, over one spot, facing +z. */
function lying() {
  const file = join(CMU, '77_16.bvh'), c = clip(file, 'cmu', 1, 4, 5), t = readBvh(file, FPS, 0.056444, true), I = t.id, from = 112, to = 33, rows: number[][] = [];
  const j = (n: string, i: number) => t.frames[i].p[I[n]], len = j('LeftUpLeg', 0).distanceTo(j('LeftLeg', 0)) + j('LeftLeg', 0).distanceTo(j('LeftFoot', 0)), k = (LEG.thigh + LEG.shin) / len;
  const a = j('Hips', to), b = j('Neck1', to), dir = Math.atan2(b.x - a.x, b.z - a.z), un = new Quaternion().setFromAxisAngle(Y, -dir), h0 = j('LeftUpLeg', from).clone().add(j('RightUpLeg', from)).multiplyScalar(0.5), low = Math.min(...t.frames.map(f => Math.min(f.p[I.LeftToeBase].y, f.p[I.RightToeBase].y)));
  console.log('lying: stands turned by', (c.yaw[from] - dir).toFixed(2));
  const at = (p: Vector3) => { const o = new Vector3((p.x - h0.x) * k, (p.y - low) * k + 0.02, (p.z - h0.z) * k).applyAxisAngle(Y, -dir); return [L(-o.x), L(o.y), L(o.z)]; }, q = (n: string, i: number) => { const o = un.clone().multiply(t.frames[i].q[I[n]]); return Q(new Quaternion(o.x, -o.y, -o.z, o.w)); };
  for (let i = from; i >= to; i--) { const row = [...at(j('LeftUpLeg', i).clone().add(j('RightUpLeg', i)).multiplyScalar(0.5)), ...q('Hips', i), ...q('Spine1', i), ...q('Head', i)]; for (const s of ['Right', 'Left']) row.push(...at(j(s + 'Foot', i)), ...q(s + 'Foot', i), ...at(j(s + 'Leg', i))); for (const s of ['Right', 'Left']) row.push(...at(j(s + 'Hand', i))); rows.push(row); }
  return { n: rows.length, w: rows[0].length, data: rows.flat() };
}
{ const head = Buffer.from(JSON.stringify({ fps: FPS, ch: CH, clips: index, lying: lying() })), pad = (4 - (head.length + 4) % 4) % 4, len = Buffer.alloc(4); len.writeUInt32LE(head.length + pad); const d = Int16Array.from(out); writeFileSync('public/motion.bin', Buffer.concat([len, head, Buffer.alloc(pad, 32), Buffer.from(d.buffer)])); console.log(`survivors: ${out.length / CH} frames, ${(d.byteLength / 1e6).toFixed(1)} MB`); }

// --- zombies ------------------------------------------------------------------------------------------------------------------
/** Each loop: STEPS moments, each the hips' offset and the turn of all 11 parts; and the ground it covers (0 standing). */
const STEPS = 24, loops: { name: string; stride: number; time: number; data: number[] }[] = [];
const parts = (c: Clip) => [c.q.head, c.q.chest, c.q.pelvis, ...c.q.limbs];
function loop(name: string, c: Clip, still = false, fast = 0) {
  const P = parts(c), sp = c.x.map((_, i) => { const a = Math.max(0, i - 5), b = Math.min(c.n - 1, i + 5); return Math.hypot(c.x[b] - c.x[a], c.z[b] - c.z[a]) / (b - a) * FPS; }), sorted = [...sp].sort((a, b) => a - b), want = fast ? sorted[Math.floor(c.n * fast)] : sorted[Math.floor(c.n * 0.6)];
  const brisk = name.startsWith('sprint'), starts = still || brisk ? Array.from({ length: Math.floor(c.n / (still ? 3 : 1)) }, (_, i) => i * (still ? 3 : 1)) : c.on[0].flatMap((o, i) => o && !c.on[0][i - 1] && i > 2 && i < c.n - 2 ? [i] : []);
  let best = 1e9, pick: [number, number] = [0, 0];
  for (const a of starts) for (const b of still ? [75, 90, 105, 120].map(d => a + d) : starts.filter(b => b > a + (brisk ? 14 : fast ? 10 : 18) && b < a + (brisk ? 26 : 75))) {
    if (b >= c.n - 3) continue; const dir = (i: number, j: number) => Math.atan2(c.x[j] - c.x[i], c.z[j] - c.z[i]), h = (a + b) >> 1; let e = 0;
    for (const q of P) e += q[a].angleTo(q[b]) + 0.5 * q[a + 2].angleTo(q[b + 2]);
    if (still) { for (let i = a; i < b; i += 5) e += sp[i] * 6; e += Math.abs(c.yaw[b] - c.yaw[a]) * 6; }
    else { const bend = dir(a, h) - dir(h, b); e += Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend))) * 6 + Math.abs(Math.hypot(c.x[b] - c.x[a], c.z[b] - c.z[a]) / (b - a) * FPS - want) * 5 + Math.abs(c.yaw[b] - c.yaw[a]) * 2; const swings = starts.filter(s => s > a && s < b).length; if (swings && !brisk) e += swings * 3; }
    if (e < best) { best = e; pick = [a, b]; }
  }
  const [a, b] = pick, n = b - a, dir = still ? c.yaw[a] : Math.atan2(c.x[b] - c.x[a], c.z[b] - c.z[a]), stride = still ? 0 : Math.hypot(c.x[b] - c.x[a], c.z[b] - c.z[a]), data: number[] = [], q = new Quaternion(), q2 = new Quaternion(), tw = new Quaternion();
  for (let s = 0; s < STEPS; s++) {
    // the last third melts into what came before the start, so the end meets the beginning
    const u = s / STEPS, f = a + u * n, w = Math.max(0, (u - 0.67) / 0.33) ** 2, at = (g: number, fn: (i: number, k: number) => void) => { const i = Math.max(0, Math.min(c.n - 2, Math.floor(g))); fn(i, Math.min(1, Math.max(0, g - i))); };
    const hip = (g: number, base: number, o: Vector3) => at(g, (i, k) => { const wx = (i: number) => { v.copy(c.hip[i]).applyAxisAngle(Y, c.yaw[i]); return [v.x + c.x[i], v.y, v.z + c.z[i]]; }, A = wx(i), B = wx(i + 1), t = (g - base) / n; o.set(A[0] + (B[0] - A[0]) * k - c.x[a] - (c.x[b] - c.x[a]) * t, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k - c.z[a] - (c.z[b] - c.z[a]) * t).applyAxisAngle(Y, -dir); });
    const h = new Vector3(), h2 = new Vector3(); hip(f, a, h); hip(Math.max(0, f - n), a, h2); h.lerp(h2, w); data.push(L(h.x), L(h.y), L(h.z));
    for (const p of P) { const get = (g: number, o: Quaternion) => at(g, (i, k) => { o.copy(p[i]).slerp(p[i + 1], k); tw.setFromAxisAngle(Y, c.yaw[i] + (c.yaw[i + 1] - c.yaw[i]) * k - dir); o.premultiply(tw); }); get(f, q); get(Math.max(0, f - n), q2); q.slerp(q2, w); data.push(...Q(q)); }
  }
  { // every loop starts with the left foot furthest forward, so that one can melt into another
    const W = 3 + 44, ahead = (s: number) => { let z = 0; for (const [p, l] of [[7, LEG.thigh], [8, LEG.shin]]) { const o = s * W + 3 + p * 4; v.set(0, -l, 0).applyQuaternion(q.set(data[o] / 32000, data[o + 1] / 32000, data[o + 2] / 32000, data[o + 3] / 32000)); z += v.z; } return z; };
    let top = 0; for (let s = 1; s < STEPS && !still; s++) if (ahead(s) > ahead(top)) top = s; data.push(...data.splice(0, top * W)); }
  loops.push({ name, stride, time: n / FPS, data }); console.log(name.padEnd(16), `${(n / FPS).toFixed(2)}s`, `stride ${stride.toFixed(2)}`, `speed ${(stride / n * FPS).toFixed(2)}`, `fit ${best.toFixed(1)}`);
}
for (const s of ['Zombie', 'DragLeftLeg', 'DragRightLeg', 'Drunk', 'BentForward', 'Heavyset', 'Stiff']) { loop(`${s}_walk`, clip(join(STYLE, `${s}_FW.bvh`), 'style')); loop(`${s}_run`, clip(join(STYLE, `${s}_FR.bvh`), 'style'), false, 0.8); loop(`${s}_idle`, clip(join(STYLE, `${s}_ID.bvh`), 'style'), true); }
for (const f of ['127_08', '09_01', '16_46']) loop(`sprint_${f}`, clip(join(CMU, `${f}.bvh`), 'cmu'), false, 0.6);
const all = Int16Array.from(loops.flatMap(l => l.data));
writeFileSync('src/sim/gaits.ts', `// Made by tools/motion.ts from real motion recordings: don't edit by hand.\n// 100STYLE by Ian Mason, CC BY 4.0; and the CMU Graphics Lab Motion Capture Database.\nexport const STEPS = ${STEPS};\n/** [name, metres one loop covers, seconds it took] */\nexport const LOOPS: [string, number, number][] = ${JSON.stringify(loops.map(l => [l.name, +l.stride.toFixed(3), +l.time.toFixed(2)]))};\nexport const DATA = '${Buffer.from(all.buffer).toString('base64')}';\n`);
console.log(`zombies: ${loops.length} loops, ${(all.byteLength / 1024).toFixed(0)} kB`);
