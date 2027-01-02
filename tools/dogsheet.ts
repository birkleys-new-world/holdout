// Draws the base dog to a PNG without a browser: every pose in a row, one row per coat. For eyeballing the model.
//   node tools/dogsheet.ts out.png [yaw degrees] [pitch degrees, 90 is straight down] [tile px]
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import * as THREE from 'three';
import type { Dog, DogMood, DogState } from '../src/sim/dog.ts';
import type { Sim } from '../src/sim/sim.ts';
import { COATS, DogView } from '../src/view/dog.ts';

const [out, yaw = '55', pitch = '30', px = '240'] = process.argv.slice(2);
if (!out) { console.error('usage: node tools/dogsheet.ts out.png [55] [30] [240]'); process.exit(1); }
const SHOTS: [DogState, DogMood][] = [['home', 'rest'], ['home', 'idle'], ['home', 'walk'], ['home', 'alert'], ['home', 'alarm'], ['dead', 'rest']];
const T = +px, W = T * SHOTS.length, H = T * COATS.length, img = new Uint8Array(W * H * 3).fill(70), deep = new Float32Array(W * H).fill(-1e9), k = T / 1.35;
const turn = new THREE.Matrix4().makeRotationX(+pitch * Math.PI / 180).multiply(new THREE.Matrix4().makeRotationY(+yaw * Math.PI / 180)), sun = new THREE.Vector3(0.4, 0.8, 0.45).normalize();
COATS.forEach((_, row) => SHOTS.forEach(([state, mood], col) => {
  const scene = new THREE.Scene(), view = new DogView(scene), d: Dog = { id: 1, name: 'Belka', look: row, x: 0, z: 0, yaw: 0, hp: 70, state, mood, by: 0, hush: 0 }, sim = { dogs: { list: [d] }, players: new Map() } as unknown as Sim;
  for (let i = 0; i < 40; i++) { if (mood === 'walk') d.z += 0.02; view.update(sim, 1 / 60, i / 60, () => true); }
  const rig = view.views.get(1)!.rig.g; rig.position.set(0, 0, 0); scene.updateMatrixWorld(true);
  rig.traverseVisible(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g.attributes.position, C = g.attributes.color, v = [0, 1, 2].map(() => new THREE.Vector3()), n = new THREE.Vector3(), e = new THREE.Vector3();
    for (let i = 0; i < P.count; i += 3) {
      v.forEach((q, j) => q.fromBufferAttribute(P, i + j).applyMatrix4(o.matrixWorld)); n.subVectors(v[1]!, v[0]!).cross(e.subVectors(v[2]!, v[0]!)).normalize();
      const light = 0.45 + 0.6 * Math.max(0, n.dot(sun)); v.forEach(q => { q.y -= 0.32; q.applyMatrix4(turn); q.x = T / 2 + q.x * k; q.y = T / 2 - q.y * k; });
      const [a, b, c] = v as [THREE.Vector3, THREE.Vector3, THREE.Vector3], area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); if (area >= 0) continue; // the back of a triangle
      for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))); y < Math.min(T, Math.max(a.y, b.y, c.y)); y++) for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))); x < Math.min(T, Math.max(a.x, b.x, c.x)); x++) {
        const w0 = ((b.x - x) * (c.y - y) - (b.y - y) * (c.x - x)) / area, w1 = ((c.x - x) * (a.y - y) - (c.y - y) * (a.x - x)) / area, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = a.z * w0 + b.z * w1 + c.z * w2, at = (row * T + y) * W + col * T + x; if (z <= deep[at]!) continue; deep[at] = z;
        for (let j = 0; j < 3; j++) img[at * 3 + j] = Math.min(255, 255 * Math.pow(C.getComponent(i, j) * light, 1 / 2.2));
      }
    }
  });
}));
const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) Buffer.from(img.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
const chunk = (t: string, b: Buffer) => { const h = Buffer.alloc(8), c = Buffer.alloc(4); h.writeUInt32BE(b.length); h.write(t, 4); c.writeUInt32BE(crc32(Buffer.concat([h.subarray(4), b]))); return Buffer.concat([h, b, c]); };
const head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
