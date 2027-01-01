// Body armour and fighting kit for people.ts: plate carriers with everything hung on them, belts, thigh rigs, helmets and night vision.
// Pieces are drawn in the frame of the bone they are strapped to (src/sim/rig.ts), like the rest of gear.ts. Geometry only.
import * as THREE from 'three';
import { camoOf } from '../sim/cosmetics.ts';
import type { Paint, Part } from './gear.ts';

const H = Math.PI / 2, DARK = 0x191a1b, STEEL = 0x2b2d2f, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const shade = (c: number, f: number) => new THREE.Color(c).multiplyScalar(f).getHex();
/** The plain webbing colour that goes with a cloth. */
export const trim = (p: Paint, f = 0.72): number => shade(typeof p === 'number' ? p : p.camo ? camoOf(p.camo)?.base ?? 0x555544 : p.color ?? 0x555544, f);

/** A stuffed or curved panel: `cut` takes the top corners off, `bend` wraps it round the body, `puff` swells the middle. Its edges are darker, as if in shadow. */
function pad(w: number, h: number, d: number, o: { cut?: number; low?: number; bend?: number; puff?: number; nx?: number; ny?: number } = {}) {
  const g = new THREE.BoxGeometry(w, h, d, o.nx ?? 6, o.ny ?? 5, 1), p = g.attributes.position, s = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const u = Math.abs(x) / (w / 2), v = y / (h / 2), front = z > 0, rim = Math.max(u, Math.abs(v));
    if (v > 0.25) x *= 1 - (o.cut ?? 0) * (v - 0.25) / 0.75; if (v < -0.4) x *= 1 - (o.low ?? 0) * (-v - 0.4) / 0.6;
    const r = Math.pow(clamp(u, 0, 1), 8) * Math.pow(Math.abs(v), 8); x *= 1 - r * 0.06; y *= 1 - r * 0.05; // soft corners
    if (front) z += (o.puff ?? 0) * (1 - Math.pow(rim, 3)) - Math.pow(rim, 10) * Math.min(0.008, d * 0.3);
    p.setXYZ(i, x, y, z - (o.bend ?? 0) * x * x); s[i] = front ? 1 - 0.28 * Math.pow(rim, 6) : 0.55;
  }
  g.computeVertexNormals(); g.setAttribute('shade', new THREE.BufferAttribute(s, 1)); return g;
}
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => { g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry); return g.translate(x, y, z); };
const tube = (pts: [number, number, number][], r: number, n = 14) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n, r, 5);

/** What is worn on the front, from bare plates to everything. */
export interface Rig { /** how thick, 0 slick .. 1 full */ heft: number; mags: number; radio?: boolean; admin?: boolean; frags?: boolean; label?: string; /** shoulder pads and a collar */ guards?: boolean }
/** A row of webbing across a panel. */
function molle(P: Part, w: number, y: number, z: number, bend: number, p: number, back = false) { const n = Math.max(3, Math.round(w / 0.038)); P.raw(at(pad(w, 0.017, 0.004, { bend, ny: 1, nx: 6 }), 0, y, z, back ? Math.PI : 0), p); for (let i = 1; i < n; i++) { const x = -w / 2 + w * i / n; P.raw(at(pad(0.004, 0.02, 0.005, { nx: 1, ny: 1 }), back ? -x : x, y, back ? z + bend * x * x : z - bend * x * x), shade(p, 0.62)); } }
/** An open-topped magazine pouch with the magazines standing in it. */
export function magPouch(P: Part, x: number, y: number, z: number, ry: number, p: Paint, w = 0.076, h = 0.13) {
  const f = (g: THREE.BufferGeometry, dx: number, dy: number, dz: number) => { g.translate(dx, dy, dz); return at(g, x, y, z, ry); };
  P.raw(f(pad(w, h, 0.034, { puff: 0.006 }), 0, 0, 0.012), p).raw(f(pad(w * 0.88, 0.012, 0.004, { nx: 2, ny: 1 }), 0, h * 0.18, 0.036), trim(p, 0.55));
  P.raw(f(new THREE.BoxGeometry(w * 0.8, 0.07, 0.022).rotateX(-0.06), 0, h / 2 + 0.018, 0.006), STEEL); for (const s of [-1, 0, 1]) P.raw(f(new THREE.BoxGeometry(0.005, 0.05, 0.004), s * w * 0.24, h / 2 + 0.022, 0.018), 0x3b3d3f);
  P.raw(f(new THREE.BoxGeometry(w * 0.86, 0.013, 0.028), 0, h / 2 + 0.054, 0.005), DARK).raw(f(pad(0.016, h * 0.9, 0.004, { nx: 1, ny: 1 }), 0, 0.01, 0.036), trim(p, 0.5));
}
/** A closed pouch with a flap. */
function pouch(P: Part, x: number, y: number, z: number, w: number, h: number, d: number, p: Paint, ry = 0) {
  const f = (g: THREE.BufferGeometry, dx: number, dy: number, dz: number) => { g.translate(dx, dy, dz); return at(g, x, y, z, ry); };
  P.raw(f(pad(w, h, d, { puff: d * 0.2 }), 0, 0, d / 2), p).raw(f(pad(w * 1.05, h * 0.36, d * 1.08, { puff: 0.003, ny: 2 }), 0, h * 0.35, d / 2 + 0.002), p).raw(f(new THREE.BoxGeometry(0.02, h * 0.3, 0.004), 0, h * 0.14, d * 1.12 + 0.004), trim(p, 0.5));
}

/** Plates front and back with all that hangs on them. Chest frame: 0 is the middle of the ribs, shoulders at 0.2, and the chest is 0.11 deep. */
export function carrier(P: Part, p: Paint, r: Rig) {
  const t = trim(p), d = 0.024 + r.heft * 0.026, z = 0.118 + r.heft * 0.006, b = 1.1, front = z + d;
  P.raw(at(pad(0.292, 0.33, d, { cut: 0.34, low: 0.1, bend: b, puff: 0.006, nx: 10, ny: 8 }), 0, 0.018, z + d / 2), p).raw(at(pad(0.3, 0.345, d, { cut: 0.3, low: 0.06, bend: b, puff: 0.004, nx: 10, ny: 8 }), 0, 0.022, -z - d / 2, Math.PI), p);
  for (const y of [-0.12, -0.085, -0.05, -0.015]) molle(P, 0.27, y, front + 0.004, b, t); for (const y of [-0.11, -0.07, -0.03, 0.01, 0.05]) molle(P, 0.27, y, -front - 0.004, b, t, true);
  P.raw(tube([[-0.045, 0.165, -front], [-0.03, 0.185, -front - 0.022], [0.03, 0.185, -front - 0.022], [0.045, 0.165, -front]], 0.007), trim(p, 0.55)); // the drag handle
  if (r.mags) { const w = 0.08; for (let i = 0; i < r.mags; i++) { const x = (i - (r.mags - 1) / 2) * w; magPouch(P, x, -0.092, front + 0.005 - b * x * x, x * 1.5, p); } }
  if (r.admin) { pouch(P, 0.0, 0.098, front - 0.004, 0.15, 0.085, 0.022, p); P.raw(at(pad(0.075, 0.032, 0.004, { nx: 2, ny: 1 }), 0, 0.112, front + 0.027), 0x23241f).raw(new THREE.CylinderGeometry(0.009, 0.009, 0.075, 8).translate(0.09, 0.075, front + 0.004), DARK); }
  if (r.label) P.raw(at(pad(0.2, 0.05, 0.004, { nx: 4, ny: 1, bend: b }), 0, 0.1, front + 0.006), 0xb9bcb8).raw(at(pad(0.22, 0.06, 0.004, { nx: 4, ny: 1, bend: b }), 0, 0.08, -front - 0.006, Math.PI), 0xb9bcb8);
  if (r.frags) for (const s of [0, 1]) P.raw(new THREE.SphereGeometry(0.026, 9, 7).scale(1, 1.25, 1).translate(-0.128 - s * 0.012, -0.02 - s * 0.075, front - 0.02), 0x3f4630).raw(new THREE.BoxGeometry(0.012, 0.03, 0.02).translate(-0.128 - s * 0.012, 0.018 - s * 0.075, front - 0.018), 0x8b8d84);
  if (r.radio) { // a set on the left ribs, its aerial up the shoulder and its cable to the switch on the chest
    pouch(P, 0.158, -0.045, front - 0.062, 0.06, 0.13, 0.044, p, 0.7); P.raw(at(new THREE.BoxGeometry(0.045, 0.07, 0.034), 0.17, 0.045, front - 0.038, 0.7), DARK).raw(new THREE.CylinderGeometry(0.0085, 0.0085, 0.02, 8).translate(0.182, 0.088, front - 0.05), 0x4a4c4e)
      .raw(tube([[0.17, 0.085, front - 0.045], [0.168, 0.17, front - 0.055], [0.165, 0.26, front - 0.085], [0.16, 0.33, front - 0.12]], 0.0042), DARK).raw(tube([[0.156, 0.082, front - 0.03], [0.13, 0.14, front - 0.012], [0.1, 0.1, front + 0.006], [0.088, 0.06, front + 0.01]], 0.0045), DARK)
      .raw(new THREE.CylinderGeometry(0.015, 0.015, 0.014, 10).rotateX(H).translate(0.086, 0.052, front + 0.008), 0x2c2e30).raw(tube([[0.088, 0.06, front + 0.01], [0.1, 0.15, front - 0.02], [0.09, 0.215, 0.03], [0.075, 0.235, -0.03]], 0.004), DARK);
  }
  if (r.guards) for (const s of [-1, 1]) P.raw(at(pad(0.13, 0.03, 0.17, { nx: 4, ny: 2 }), s * 0.178, 0.196, 0, 0, 0, -s * 0.42), p);
}
/** The flat bag on the back of a carrier, and the tube to drink from. */
export function backPanel(P: Part, p: Paint, heft: number) { const z = -0.15 - heft * 0.03; pouch(P, 0, 0.0, z, 0.2, 0.25, 0.05, p, Math.PI); pouch(P, 0.055, -0.03, z - 0.05, 0.08, 0.12, 0.03, p, Math.PI); P.raw(tube([[0.07, 0.12, z], [0.1, 0.215, -0.06], [0.1, 0.225, 0.04], [0.09, 0.12, 0.15], [0.092, 0.05, 0.172]], 0.0075, 20), 0x2a2b26); }

/** Padded belt kit. Pelvis frame: the belt sits at 0.03; hips are 0.17 wide and 0.11 deep. */
export function beltKit(P: Part, p: Paint, full: boolean) {
  for (const [x, ry] of [[0.085, 0.45], [0.125, 0.75]] as const) { P.raw(at(pad(0.034, 0.085, 0.026, { puff: 0.004, nx: 2 }), x + 0.012, 0.0, 0.148 - x * 0.32, ry), p).raw(at(new THREE.BoxGeometry(0.024, 0.05, 0.016), x + 0.012, 0.05, 0.148 - x * 0.32, ry), STEEL); }
  if (!full) return;
  pouch(P, -0.09, -0.005, 0.112, 0.075, 0.09, 0.04, p, -0.5); pouch(P, 0, 0.012, -0.128, 0.15, 0.085, 0.052, p, Math.PI); P.raw(at(pad(0.045, 0.045, 0.004, { nx: 1, ny: 1 }), 0, 0.022, -0.196), 0x7e2a24).raw(at(pad(0.014, 0.034, 0.005, { nx: 1, ny: 1 }), 0, 0.022, -0.199), 0xd8d4c8).raw(at(pad(0.034, 0.014, 0.005, { nx: 1, ny: 1 }), 0, 0.022, -0.199), 0xd8d4c8);
  P.raw(at(pad(0.13, 0.15, 0.05, { puff: 0.016, low: 0.2 }), 0.17, -0.06, -0.085, 2.3), p); // the bag for empty magazines
  P.raw(tube([[-0.13, 0.03, -0.12], [-0.15, -0.02, -0.14], [-0.12, -0.04, -0.15], [-0.1, 0.0, -0.14]], 0.004), trim(p, 0.6));
}
/** On the right thigh: straps, a plate and a holstered pistol. Thigh frame: its middle, hanging; the leg is about 0.08 round. */
export function holster(P: Part, p: Paint, w: number) {
  const x = -0.09 * w; P.raw(at(pad(0.12, 0.17, 0.014, { bend: 1.8 }), x - 0.006, 0.06, 0, -H), p).raw(at(pad(0.05, 0.16, 0.036, { puff: 0.005, low: 0.25, nx: 3 }), x - 0.024, 0.055, 0.0, -H), DARK).raw(new THREE.BoxGeometry(0.03, 0.05, 0.05).translate(x - 0.026, 0.15, 0), 0x222426)
    .raw(new THREE.BoxGeometry(0.027, 0.085, 0.036).rotateX(-0.42).translate(x - 0.026, 0.155, -0.045), 0x101112).raw(new THREE.BoxGeometry(0.045, 0.1, 0.014).translate(x + 0.004, 0.2, 0.0), trim(p, 0.6));
}
/** A bellows pocket on the outside of a trouser leg. */
export function cargo(P: Part, p: Paint, s: number, w: number) { const x = s * 0.084 * w; P.raw(at(pad(0.13, 0.15, 0.018, { bend: 1.6, puff: 0.007 }), x, -0.03, 0, s * H), p).raw(at(pad(0.138, 0.045, 0.024, { bend: 1.6, ny: 2, puff: 0.003 }), x, 0.05, 0, s * H), p); }
/** Hard caps on the knees. Shin frame: the knee is 0.245 up. */
export function kneePad(P: Part, c: number, w: number) { P.raw(at(pad(0.13, 0.17, 0.02, { bend: 5, puff: 0.01, cut: 0.25, low: 0.3 }), 0, 0.235, 0.075 * w), shade(c, 0.85)).raw(at(pad(0.09, 0.09, 0.014, { bend: 5, puff: 0.012, cut: 0.3, low: 0.35 }), 0, 0.24, 0.094 * w), DARK); }

/** Laces, tongue and a toe cap. Foot frame: the ankle, toes 0.2 ahead and the ground 0.1 down. */
export function bootKit(P: Part, c: number, laces: number) {
  for (let i = 0; i < 6; i++) { const t = i / 5; P.raw(new THREE.BoxGeometry(0.05 - t * 0.006, 0.0075, 0.007).rotateX(0.95 - t * 0.55).translate(0, 0.045 - t * 0.055, 0.056 + t * 0.045 - (i === 0 ? 0.002 : 0)), laces); }
  P.raw(at(pad(0.085, 0.045, 0.012, { puff: 0.004, bend: 3 }), 0, -0.028, -0.066, Math.PI), shade(c, 0.8)); // heel counter
}

export interface Hat { /** how low it comes: brow, over the ears, nape */ brow: number; ear: number; nape: number; r?: number; tall?: number; long?: number; /** a rolled or flared edge */ flare?: number }
/** A helmet shell. Head frame: the skull's middle; the crown is 0.12 up and the eyes at 0.022. */
export function shell(o: Hat) {
  const n = 32, m = 12, r = o.r ?? 0.128, tall = o.tall ?? 0.118, long = o.long ?? 1.12, y0 = 0.05, pos: number[] = [], idx: number[] = [], sh: number[] = [];
  const edge = (a: number) => { const c = Math.cos(a), k = (c + 1) / 2, side = Math.pow(Math.abs(Math.sin(a)), 1.6); return (o.nape + (o.brow - o.nape) * k * k * (3 - 2 * k)) * (1 - side) + o.ear * side; };
  for (let i = 0; i <= m + 2; i++) for (let j = 0; j <= n; j++) {
    const a = j / n * Math.PI * 2, e = edge(a), t = Math.min(1, i / m), y = y0 + tall - (y0 + tall - e) * (1 - Math.cos(t * H)) , up = clamp((y - y0) / tall, 0, 1), round = Math.sqrt(Math.max(0, 1 - Math.pow(up, 2.35))), inner = i > m ? (i === m + 1 ? 0.965 : 0.84) : 1, out = r * round * inner + (o.flare ?? 0) * Math.pow(t, 9) * (i <= m ? 1 : 0.6) + (y < y0 ? (y0 - y) * 0.06 : 0);
    pos.push(Math.sin(a) * out, y - (i === m + 1 ? 0.004 : 0) + (i === m + 2 ? 0.01 : 0), Math.cos(a) * out * long - 0.008); sh.push(i > m ? 0.4 : 1);
  }
  const w = n + 1; for (let i = 0; i < m + 2; i++) for (let j = 0; j < n; j++) { const a = i * w + j; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('shade', new THREE.Float32BufferAttribute(sh, 1)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** The band round an older one, for leaves and cigarettes. */
export function helmetBand() { const g = new THREE.CylinderGeometry(0.1285, 0.1305, 0.02, 28, 1, true); g.scale(1.02, 1, 1.14); return g.translate(0, 0.058, -0.008); }
/** Everything screwed and stuck to a modern helmet: rails, mount, patches, a light and the battery box at the back. */
export function helmetKit(P: Part, p: Paint, high: boolean, bearded = false) {
  const t = trim(p, 0.8), rail = high ? 0.052 : 0.036, chin = bearded ? -0.163 : -0.144;
  for (const s of [-1, 1]) { P.raw(at(pad(0.13, 0.024, 0.014, { nx: 4, ny: 1 }), s * 0.127, rail, -0.012, s * H), DARK).raw(new THREE.BoxGeometry(0.012, 0.012, 0.05).translate(s * 0.133, rail + 0.004, 0.03), 0x2e3032).raw(at(pad(0.075, 0.05, 0.004, { nx: 3, ny: 2 }), s * 0.104, 0.118, -0.02, s * H, -0.75), t);
    P.raw(tube([[s * 0.118, rail - 0.01, 0.035], [s * 0.097, -0.045, 0.045], [s * 0.055, chin + 0.018, 0.062], [0, chin, 0.068]], 0.0052), DARK).raw(tube([[s * 0.118, rail - 0.01, -0.05], [s * 0.102, -0.04, -0.01], [s * 0.075, -0.09, 0.04]], 0.005), DARK); }
  P.raw(new THREE.BoxGeometry(0.02, 0.02, 0.055).rotateY(0.1).translate(0.142, rail + 0.018, 0.05), DARK).raw(new THREE.BoxGeometry(0.05, 0.045, 0.016).rotateX(-0.28).translate(0, 0.088, 0.134), DARK).raw(at(pad(0.085, 0.055, 0.004, { nx: 3, ny: 2 }), 0, 0.162, -0.005, 0, -H), t);
  P.raw(at(pad(0.09, 0.062, 0.034, { puff: 0.006 }), 0, 0.06, -0.158, Math.PI), trim(p, 0.66)).raw(new THREE.BoxGeometry(0.026, 0.016, 0.03).translate(0.0, 0.158, -0.07), 0x33362f); // batteries, and a strobe on top
}
/** Goggle tubes on their arm: down over the eyes, or swung up out of the way. */
export function nightVision(P: Part, c: number, tubes: number[], up: boolean) {
  const put = (g: THREE.BufferGeometry) => { if (up) { g.translate(0, -0.075, -0.13); g.rotateX(-1.15); g.translate(0, 0.118, 0.094); } return g; };
  P.raw(put(new THREE.BoxGeometry(0.022, 0.05, 0.022).translate(0, 0.068, 0.143)), DARK).raw(put(new THREE.BoxGeometry(Math.max(0.05, tubes.length * 0.034), 0.02, 0.03).translate(0, 0.045, 0.15)), c);
  for (const x of tubes) { const ry = Math.abs(x) > 0.05 ? x * 6 : 0, y = 0.02; P.raw(put(new THREE.CylinderGeometry(0.0175, 0.019, 0.07, 12).rotateX(H).rotateY(ry).translate(x, y, 0.158)), c).raw(put(new THREE.CylinderGeometry(0.0205, 0.0205, 0.018, 12).rotateX(H).rotateY(ry).translate(x + Math.sin(ry) * 0.034, y, 0.158 + Math.cos(ry) * 0.034)), DARK).raw(put(new THREE.CylinderGeometry(0.0145, 0.0145, 0.02, 12).rotateX(H).rotateY(ry).translate(x + Math.sin(ry) * 0.035, y, 0.159 + Math.cos(ry) * 0.035)), 0x16382c); }
}
/** Ear defenders on a helmet's rails, with a boom microphone. */
export function headset(P: Part, c: number, out: number) { for (const s of [-1, 1]) P.raw(at(pad(0.066, 0.086, 0.036, { puff: 0.008, cut: 0.2, low: 0.2 }), s * (out + 0.004), -0.004, 0.002, s * H), c).raw(at(pad(0.07, 0.09, 0.018, { cut: 0.2, low: 0.2 }), s * (out - 0.018), -0.004, 0.002, s * H), DARK).raw(tube([[s * out, 0.03, 0], [s * (out + 0.012), 0.055, -0.004], [s * (out + 0.008), 0.07, -0.004]], 0.004), DARK); P.raw(tube([[out, -0.03, 0.02], [out - 0.012, -0.066, 0.07], [0.055, -0.068, 0.112], [0.028, -0.062, 0.12]], 0.0034), DARK).raw(new THREE.BoxGeometry(0.018, 0.012, 0.012).translate(0.026, -0.062, 0.12), DARK); }

/** Backpacks. Chest frame, straps apart; big is 0 for a school bag, 1 for a hiker's, 2 for a full rucksack. */
export function backpack(P: Part, p: Paint, big: number, off: number) {
  const w = 0.27 + big * 0.04, h = 0.36 + big * 0.06, d = 0.13 + big * 0.045, y = 0.0 + big * 0.02, z = -0.135 - off; const t = trim(p, 0.62);
  P.raw(at(pad(w, h, d, { cut: 0.12, low: 0.05, puff: 0.028, nx: 8, ny: 8 }), 0, y, z - d / 2, Math.PI), p); pouch(P, 0, y - h * 0.17, z - d - 0.008, w * 0.72, h * 0.42, 0.045 + big * 0.012, p, Math.PI);
  for (const s of [-1, 1]) { P.raw(at(pad(0.02, h * 0.9, 0.005, { nx: 1, ny: 4 }), s * w * 0.27, y + 0.02, z - d - 0.028, Math.PI), t).raw(new THREE.BoxGeometry(0.03, 0.02, 0.012).translate(s * w * 0.27, y + h * 0.16, z - d - 0.034), DARK); if (big) pouch(P, s * (w / 2 + 0.002), y - h * 0.18, z - d * 0.5, d * 0.72, h * 0.42, 0.036, p, s * H); }
  if (big) { P.raw(at(pad(w * 1.02, 0.075, d * 1.12, { puff: 0.006 }), 0, y + h / 2 + 0.018, z - d / 2, Math.PI), p); const r = 0.05 + big * 0.01; P.raw(new THREE.CylinderGeometry(r, r, w * 1.12, 14).rotateZ(H).translate(0, big > 1 ? y - h / 2 - r * 0.8 : y + h / 2 + 0.1, z - d * 0.5), big > 1 ? 0x4a4a38 : 0x7a6440); for (const s of [-1, 1]) P.raw(new THREE.CylinderGeometry(r + 0.003, r + 0.003, 0.018, 14).rotateZ(H).translate(s * w * 0.3, big > 1 ? y - h / 2 - r * 0.8 : y + h / 2 + 0.1, z - d * 0.5), DARK); }
  else P.raw(tube([[-0.03, y + h / 2, z - 0.02], [-0.02, y + h / 2 + 0.03, z - 0.03], [0.02, y + h / 2 + 0.03, z - 0.03], [0.03, y + h / 2, z - 0.02]], 0.006), t);
}
