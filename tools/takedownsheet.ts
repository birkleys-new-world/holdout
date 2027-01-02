// Draws a silent takedown to a PNG without a browser: attacker (blue) and zombie (green) as the rig's boxes, with the real
// weapon, at several moments. One row per weapon or case, one column per moment.
//   node tools/takedownsheet.ts out.png [yaw degrees, 90 is side on] [pitch degrees] [tile px]
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import * as THREE from 'three';
import { HALF_EXT, P, PARTS, Pose, poseZombie, setJoint, setRoot, STAND } from '../src/sim/rig.ts';
import { isClub, poseTaken, TD_BESIDE, TD_KINDS, TD_NECK, tdGap } from '../src/sim/takedown.ts';
import { meleeGeo } from '../src/view/models.ts';
import { takeArms, takenBody } from '../src/view/takedown.ts';

const [out, yaw = '90', pitch = '8', px = '230'] = process.argv.slice(2);
if (!out) { console.error('usage: node tools/takedownsheet.ts out.png [90] [8] [230]'); process.exit(1); }
const MOMENTS = [0.08, 0.2, 0.32, 0.46, 0.62, 0.8, 1];
/** weapon, zombie's size, crawling, attacker crouched */
const ROWS: [string, number, boolean, number][] = [['knife', 1, false, 0], ['knife', 1, false, 1], ['machete', 1, false, 0], ['axe', 1, false, 0], ['bat', 1, false, 0], ['machete', 1.25, false, 0], ['knife', 1, true, 0]];
const T = +px, W = T * MOMENTS.length, H = T * ROWS.length, img = new Uint8Array(W * H * 3).fill(60), deep = new Float32Array(W * H).fill(-1e9), k = T / 2.3;
const cam = new THREE.Matrix4().makeRotationX(+pitch * Math.PI / 180).multiply(new THREE.Matrix4().makeRotationY(+yaw * Math.PI / 180)), sun = new THREE.Vector3(0.3, 0.8, 0.55).normalize();
function draw(geo: THREE.BufferGeometry, m: THREE.Matrix4, col: number, row: number, rgb: number[] | null) {
  const g = geo.index ? geo.toNonIndexed() : geo, at = g.attributes.position, C = g.attributes.color, v = [0, 1, 2].map(() => new THREE.Vector3()), n = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < at.count; i += 3) {
    v.forEach((q, j) => q.fromBufferAttribute(at, i + j).applyMatrix4(m)); n.subVectors(v[1], v[0]).cross(e.subVectors(v[2], v[0])).normalize();
    const light = 0.5 + 0.55 * Math.max(0, n.dot(sun)); v.forEach(q => { q.y -= 0.9; q.z += 0.1; q.applyMatrix4(cam); q.x = T / 2 + q.x * k; q.y = T / 2 - q.y * k; });
    const [a, b, c] = v, area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); if (!area) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))); y < Math.min(T, Math.max(a.y, b.y, c.y)); y++) for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))); x < Math.min(T, Math.max(a.x, b.x, c.x)); x++) {
      const w0 = ((b.x - x) * (c.y - y) - (b.y - y) * (c.x - x)) / area, w1 = ((c.x - x) * (a.y - y) - (c.y - y) * (a.x - x)) / area, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = a.z * w0 + b.z * w1 + c.z * w2, p = (row * T + y) * W + col * T + x; if (z <= deep[p]) continue; deep[p] = z;
      for (let j = 0; j < 3; j++) img[p * 3 + j] = Math.min(255, (rgb ? rgb[j] : 255 * Math.pow(C.getComponent(i, j), 1 / 2.2)) * light);
    }
  }
}
const ONE = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), box = new THREE.BoxGeometry(1, 1, 1);
function body(pose: Pose, s: number, rgb: number[], col: number, row: number) {
  for (let i = 0; i < PARTS; i++) {
    const h = HALF_EXT[i]; draw(box, M.compose(pose.p[i], pose.q[i], new THREE.Vector3(h[0] * 2 * s, h[1] * 2 * s, h[2] * 2 * s)), col, row, i === P.head ? rgb.map(c => c * 1.25) : i === P.uarmL || i === P.farmL ? rgb.map(c => c * 0.75) : rgb);
  }
  const nose = new THREE.Vector3(0, -0.01, 0.12 * s).applyQuaternion(pose.q[P.head]).add(pose.p[P.head]); draw(box, M.compose(nose, pose.q[P.head], new THREE.Vector3(0.05, 0.05, 0.05)), col, row, [250, 220, 120]);
  for (const f of [P.farmL, P.farmR]) { const hand = new THREE.Vector3(0, -0.17 * s, 0).applyQuaternion(pose.q[f]).add(pose.p[f]); draw(box, M.compose(hand, pose.q[f], new THREE.Vector3(0.09, 0.09, 0.09)), col, row, [235, 190, 160]); }
}
ROWS.forEach(([weapon, scale, flat, cr], row) => MOMENTS.forEach((t, col) => {
  const kind = TD_KINDS.indexOf(weapon), z = new Pose(), a = new Pose(), w = new THREE.Mesh(meleeGeo(weapon));
  poseZombie(z, 0, 0, 0, { id: 3, scale, phase: 0.4, gait: 0, raise: 0, attack: 0, flinchX: 0, flinchZ: 0, twist: 0, stagger: 0, crawl: flat, climb: 0, mask: 2047 });
  poseTaken(z, 0, 0, 0, scale, t, isClub(kind), flat);
  const td = takenBody(t, flat, kind, cr), drop = td.drop + cr * 0.36, bent = td.bend + cr * 0.4, ax = flat ? -TD_BESIDE : 0, az = flat ? TD_NECK : -tdGap(scale > 1), face = flat ? Math.PI / 2 : 0;
  setRoot(a, ax, STAND - drop, az, face, 0.06); setJoint(a, P.chest, bent, 0, 0, 1); setJoint(a, P.head, -bent * 0.4, 0, 0, 1);
  const knee = Math.acos(Math.max(0.2, 1 - drop * 1.15));
  for (const [th, sh, side, step] of [[P.thighL, P.shinL, 1, -0.2], [P.thighR, P.shinR, -1, 0.15]]) { setJoint(a, th, -knee + step, 0, side * 0.08, 1); setJoint(a, sh, knee * 1.9 - step * 0.5, 0, 0, 1); }
  takeArms(a, z, t, kind, face, w);
  body(z, scale, [90, 150, 80], col, row); body(a, 1, [70, 100, 190], col, row);
  w.updateMatrixWorld(); draw(w.geometry, M.compose(w.position, w.quaternion, ONE), col, row, null);
}));
const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) Buffer.from(img.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
for (let r = 1; r < H / T; r++) for (let x = 0; x < W * 3; x++) raw[r * T * (W * 3 + 1) + 1 + x] = 130;
const chunk = (t: string, b: Buffer) => { const h = Buffer.alloc(8), c = Buffer.alloc(4); h.writeUInt32BE(b.length); h.write(t, 4); c.writeUInt32BE(crc32(Buffer.concat([h.subarray(4), b]))); return Buffer.concat([h, b, c]); };
const head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`${out}: ${ROWS.length} cases x ${MOMENTS.length} moments`);
