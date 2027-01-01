// Draws looks to a PNG without a browser: a plain z-buffer over outfit()'s geometry, standing at rest. For eyeballing kit, hair and clipping.
//   node tools/kitsheet.ts out.png head|body '<json list of looks or preset ids>' [yaws, degrees, comma separated] [tile px]
// One row per look, one column per yaw: 0 is face on, 90 the wearer's left side, 180 the back. Each look is laid over DEFAULT_LOOK.
// POSE=stride|crouch|look in the environment bends the body first: a long step with the arms up, a deep crouch, the head turned and tipped.
// "pitch:20" among the yaws looks down from 20 degrees for the columns after it. Camouflage is only a rough stand-in for the real texture.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { camoOf, DEFAULT_LOOK, PRESETS } from '../src/sim/cosmetics.ts';
import { P as PART, PARTS, Pose, setJoint, setRoot, STAND } from '../src/sim/rig.ts';
import { REST } from '../src/view/body.ts';
import { Ends, outfit } from '../src/view/people.ts';
import * as THREE from 'three';

const [out, mode = 'head', list = '["vdv86"]', views = '0,45,90,180', px = '300'] = process.argv.slice(2);
if (!out) { console.error("usage: node tools/kitsheet.ts out.png head|body '[\"vdv86\",{\"hair\":\"long\"}]' [0,45,90,180] [300]"); process.exit(1); }
const looks = (JSON.parse(list) as (string | Record<string, string>)[]).map(l => {
  if (typeof l !== 'string') return { ...DEFAULT_LOOK, ...l };
  const p = PRESETS.find(p => p.id === l); if (!p) throw new Error(`no kit called ${l}`); return { ...DEFAULT_LOOK, ...p.look };
});
let pitch = 0; const cams: [number, number][] = [];
for (const v of views.split(',')) if (v.startsWith('pitch:')) pitch = +v.slice(6); else cams.push([+v * Math.PI / 180, pitch * Math.PI / 180]);
const SS = 2, T = +px, N = T * SS, W = T * cams.length, H = T * looks.length, img = new Uint8Array(W * H * 3);
const mid = mode === 'head' ? 1.64 : 0.95, span = mode === 'head' ? 0.52 : 2.15;
const hash = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const sm = (f: number) => f * f * (3 - 2 * f), mix = (a: number, b: number, t: number) => a + (b - a) * t;
function noise(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = sm(x - i), v = sm(y - j), w = sm(z - k), h = (a: number, b: number, c: number) => hash(i + a, j + b, k + c);
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v), mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
const lin = (c: number) => [16, 8, 0].map(s => Math.pow(((c >> s) & 255) / 255, 2.2));
const srgb = (v: number) => Math.round(255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2));

/** Moves a body's corners the way the bones would. */
function bend(geo: THREE.BufferGeometry, how: string) {
  const p = new Pose(), j = (b: number, x: number, y = 0, z = 0) => setJoint(p, b, x, y, z, 1), low = how === 'crouch';
  setRoot(p, 0, low ? STAND - 0.3 : STAND, 0, 0, 0, 0); const [tl, tr, kl, kr] = low ? [-1.5, -0.7, 1.7, 1.75] : how === 'stride' ? [-0.75, 0.5, 0.5, 0.75] : [0, 0, 0, 0];
  j(PART.thighL, tl); j(PART.thighR, tr); j(PART.shinL, kl); j(PART.shinR, kr); j(PART.chest, low ? 0.35 : 0.1); j(PART.head, how === 'look' ? 0.3 : -0.15, how === 'look' ? 0.75 : 0.3, 0.05);
  const up = how === 'look' ? 0 : 1; j(PART.uarmL, -0.95 * up, -0.35 * up); j(PART.uarmR, -0.6 * up, 0.3 * up); j(PART.farmL, -0.8 * up); j(PART.farmR, -1.3 * up);
  const e = new Ends().follow(p), pos = geo.attributes.position, nor = geo.attributes.normal, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const s = new THREE.Vector3(), m = new THREE.Vector3();
    for (const [b, w] of [[si.getX(i), sw.getX(i)], [si.getY(i), sw.getY(i)]]) { if (!w) continue; const q = b < PARTS ? p.q[b] : e.q[b - PARTS], at = b < PARTS ? p.p[b] : e.p[b - PARTS];
      s.addScaledVector(v.fromBufferAttribute(pos, i).sub(REST[b]).applyQuaternion(q).add(at), w); m.addScaledVector(v.fromBufferAttribute(nor, i).applyQuaternion(q), w); }
    pos.setXYZ(i, s.x, s.y, s.z); nor.setXYZ(i, m.x, m.y, m.z);
  }
}

looks.forEach((look, row) => {
  const sets = outfit(look); if (process.env.POSE) for (const s of sets) bend(s.geo, process.env.POSE);
  cams.forEach(([yaw, tilt], colm) => {
    const z = new Float32Array(N * N).fill(-1e9), rgb = new Float32Array(N * N * 3).fill(0.09), cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(tilt), sp = Math.sin(tilt), k = N / span;
    for (const { camo, geo } of sets) {
      const P = geo.attributes.position, M = geo.attributes.normal, C = geo.attributes.color, ix = geo.index, n = ix ? ix.count : P.count, c = camoOf(camo), base = c && lin(c.base), spots = c?.spots.map(lin) ?? [];
      const turn = (x: number, y: number, q: number): [number, number, number] => { const a = x * cy - q * sy, b = x * sy + q * cy; return [a, y * cp - b * sp, y * sp + b * cp]; };
      for (let i = 0; i < n; i += 3) {
        const v = [0, 1, 2].map(j => { const a = ix ? ix.getX(i + j) : i + j, p = turn(P.getX(a), P.getY(a) - mid, P.getZ(a)), m = turn(M.getX(a), M.getY(a), M.getZ(a)); return { a, x: N / 2 + p[0] * k, y: N / 2 - p[1] * k, z: p[2], m }; });
        const [A, B, D] = v, area = (B.x - A.x) * (D.y - A.y) - (B.y - A.y) * (D.x - A.x); if (area >= 0) continue; // the back of a triangle, as in the game
        const x0 = Math.max(0, Math.floor(Math.min(A.x, B.x, D.x))), x1 = Math.min(N - 1, Math.ceil(Math.max(A.x, B.x, D.x))), y0 = Math.max(0, Math.floor(Math.min(A.y, B.y, D.y))), y1 = Math.min(N - 1, Math.ceil(Math.max(A.y, B.y, D.y)));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const w0 = ((B.x - x) * (D.y - y) - (B.y - y) * (D.x - x)) / area, w1 = ((D.x - x) * (A.y - y) - (D.y - y) * (A.x - x)) / area, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const d = A.z * w0 + B.z * w1 + D.z * w2, at = y * N + x; if (d <= z[at]) continue; z[at] = d;
          const f = (g: (i: number) => number) => g(A.a) * w0 + g(B.a) * w1 + g(D.a) * w2, m = [0, 1, 2].map(j => A.m[j] * w0 + B.m[j] * w1 + D.m[j] * w2), l = Math.hypot(m[0], m[1], m[2]) || 1;
          const light = 0.32 + 0.14 * m[1] / l + 1.05 * Math.max(0, (m[0] * -0.45 + m[1] * 0.55 + m[2] * 0.7) / l) + 0.25 * Math.max(0, (m[0] * 0.8 + m[2] * 0.3) / l);
          let col = [C.getX.bind(C), C.getY.bind(C), C.getZ.bind(C)].map(f);
          if (base) { const q = [P.getX.bind(P), P.getY.bind(P), P.getZ.bind(P)].map(f); let t = base; spots.forEach((s, j) => { if (noise(q[0] * 17 + j * 9, q[1] * 17, q[2] * 17 + j * 5) > 0.6) t = s; }); col = col.map((v, j) => v * t[j]); }
          for (let j = 0; j < 3; j++) rgb[at * 3 + j] = col[j] * light;
        }
      }
    }
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) for (let j = 0; j < 3; j++) { let s = 0; for (let a = 0; a < SS; a++) for (let b = 0; b < SS; b++) s += rgb[((y * SS + a) * N + x * SS + b) * 3 + j]; img[((row * T + y) * W + colm * T + x) * 3 + j] = srgb(s / (SS * SS)); }
  });
  for (const s of sets) s.geo.dispose();
});
const chunk = (t: string, d: Buffer) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b) >>> 0); return Buffer.concat([l, b, c]); };
const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8);
const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) raw.set(img.subarray(y * W * 3, (y + 1) * W * 3), y * (W * 3 + 1) + 1);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`${out}: ${looks.length} looks x ${cams.length} views`);
