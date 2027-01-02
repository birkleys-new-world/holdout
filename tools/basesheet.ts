// Draws the base furniture to a PNG without a browser (as kitsheet.ts does for kit): a plain z-buffer over the code-built geometry.
//   node tools/basesheet.ts out.png [ids, comma separated] [tile px]
// One tile per thing, seen from the front, a little to one side and above, on a 0.5 m grid.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import type * as THREE from 'three';
import { furnishGeo, lampBulbGeo, stoveGlowGeo, storeGeo } from '../src/view/basegeo.ts';
import { Kit } from '../src/view/geo.ts';

const all: Record<string, () => THREE.BufferGeometry> = { ...storeGeo, ...furnishGeo };
const [out, ids, px = '340'] = process.argv.slice(2);
if (!out) { console.error('usage: node tools/basesheet.ts out.png [closet,bed] [tile px]'); process.exit(1); }
const list = ids ? ids.split(',') : Object.keys(all), SS = 2, T = +px, N = T * SS, cols = Math.min(4, list.length), W = T * cols, H = T * Math.ceil(list.length / cols), img = new Uint8Array(W * H * 3);
const yaw = 0.55, tilt = 0.5, span = 2.5, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(tilt), sp = Math.sin(tilt), k = N / span;
const turn = (x: number, y: number, q: number): [number, number, number] => { const a = x * cy - q * sy, b = x * sy + q * cy; return [a, y * cp - b * sp, y * sp + b * cp]; };
const srgb = (v: number) => Math.round(255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2));
const floor = () => { const f = new Kit(); for (let i = -2; i <= 2; i++) f.box(0.008, 0.002, 2, i * 0.5, -0.004, 0, 0x777777).box(2, 0.002, 0.008, 0, -0.004, i * 0.5, 0x777777); return f.build(); };
list.forEach((id, n) => {
  const make = all[id]; if (!make) throw new Error(`nothing called ${id}`);
  const z = new Float32Array(N * N).fill(-1e9), rgb = new Float32Array(N * N * 3).fill(0.09);
  const sets = [{ geo: floor(), glow: 0 }, { geo: make(), glow: 0 }, ...(id === 'heater' ? [{ geo: stoveGlowGeo(), glow: 1 }] : id === 'lamp' ? [{ geo: lampBulbGeo(), glow: 2 }] : [])];
  for (const { geo, glow } of sets) {
    const P = geo.attributes.position, M = geo.attributes.normal, C = geo.attributes.color;
    for (let i = 0; i < P.count; i += 3) {
      const [A, B, D] = [0, 1, 2].map(j => { const a = i + j, p = turn(P.getX(a), P.getY(a) - 0.8, P.getZ(a)), m = turn(M.getX(a), M.getY(a), M.getZ(a)); return { a, x: N / 2 + p[0] * k, y: N / 2 - p[1] * k, z: p[2], m }; });
      const area = (B.x - A.x) * (D.y - A.y) - (B.y - A.y) * (D.x - A.x); if (area >= 0) continue;
      const x0 = Math.max(0, Math.floor(Math.min(A.x, B.x, D.x))), x1 = Math.min(N - 1, Math.ceil(Math.max(A.x, B.x, D.x))), y0 = Math.max(0, Math.floor(Math.min(A.y, B.y, D.y))), y1 = Math.min(N - 1, Math.ceil(Math.max(A.y, B.y, D.y)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const w0 = ((B.x - x) * (D.y - y) - (B.y - y) * (D.x - x)) / area, w1 = ((D.x - x) * (A.y - y) - (D.y - y) * (A.x - x)) / area, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const d = A.z * w0 + B.z * w1 + D.z * w2, at = y * N + x; if (d <= z[at]) continue; z[at] = d;
        const m = [0, 1, 2].map(j => A.m[j] * w0 + B.m[j] * w1 + D.m[j] * w2), l = Math.hypot(m[0], m[1], m[2]) || 1;
        const light = 0.4 + 0.15 * m[1] / l + 1.1 * Math.max(0, (m[0] * -0.45 + m[1] * 0.6 + m[2] * 0.66) / l) + 0.25 * Math.max(0, (m[0] * 0.8 + m[2] * 0.3) / l);
        [C.getX(A.a), C.getY(A.a), C.getZ(A.a)].forEach((v, j) => { rgb[at * 3 + j] = glow ? v * [2, glow === 1 ? 0.7 : 1.7, glow === 1 ? 0.2 : 1.1][j] : v * light * 1.25; });
      }
    }
    geo.dispose();
  }
  const row = n / cols | 0, col = n % cols;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) for (let j = 0; j < 3; j++) { let s = 0; for (let a = 0; a < SS; a++) for (let b = 0; b < SS; b++) s += rgb[((y * SS + a) * N + x * SS + b) * 3 + j]; img[((row * T + y) * W + col * T + x) * 3 + j] = srgb(s / (SS * SS)); }
});
const chunk = (t: string, d: Buffer) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b) >>> 0); return Buffer.concat([l, b, c]); };
const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8);
const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) raw.set(img.subarray(y * W * 3, (y + 1) * W * 3), y * (W * 3 + 1) + 1);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`${out}: ${list.join(', ')}`);
