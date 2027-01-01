// Kit from the rest of the world: hoods, fur hats, turbans, parkas, smocks, the malitsa, ghillie rags, mukluks, skis and national flags.
// gear.ts and people.ts call in here from one line each. Geometry only. Frames are gear.ts's: head skull about ±0.09 x, ±0.115 y, ±0.1 z, face down +z, wearer's left +x.
import * as THREE from 'three';
import type { Item } from '../sim/cosmetics.ts';
import { P as BONE } from '../sim/rig.ts';
import { B, shell as bodyShell, sleeve, type Build, type Detail, type Sculpt } from './body.ts';
import { backpack, helmetBand, shell as helmetShell, trim } from './armor.ts';
import { Kit } from './geo.ts';
import type { Paint, Part } from './gear.ts';

const PI = Math.PI, H = PI / 2;
const shade = (c: number, f: number) => new THREE.Color(c).multiplyScalar(f).getHex();
const paintOf = (it: Item): Paint => it.camo ? it : it.color ?? 0x555555;
/** Repeatable scatter: the same rags and fur on everybody. */
const noise = (i: number, j = 0) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
type V3 = [number, number, number];

// --- meshes -----------------------------------------------------------------------------------
/** A sheet of cloth from a grid of points, with an inside to it (darker), `n` around by `m` along. `out` says which way is outward at a point. */
function sheet(n: number, m: number, at: (u: number, v: number) => V3, mid: (p: THREE.Vector3) => THREE.Vector3, thick = 0.006) {
  const pos: number[] = [], sh: number[] = [], idx: number[] = [], w = n + 1, p = new THREE.Vector3();
  for (const inner of [0, 1]) for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) {
    p.set(...at(j / n, i / m)); if (inner) p.addScaledVector(p.clone().sub(mid(p)).normalize(), -thick); pos.push(p.x, p.y, p.z); sh.push(inner ? 0.55 : 1);
  }
  for (const inner of [0, 1]) for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
    const a = inner * w * (m + 1) + i * w + j, t = [[a, a + w, a + 1], [a + 1, a + w, a + w + 1]];
    for (const q of t) {
      const [A, Bv, C] = q.map(k => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2])), c = A.clone().add(Bv).add(C).divideScalar(3), nor = Bv.sub(A).cross(C.sub(A));
      if ((nor.dot(c.clone().sub(mid(c))) < 0) !== !!inner) idx.push(q[0], q[2], q[1]); else idx.push(...q);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('shade', new THREE.Float32BufferAttribute(sh, 1)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** Thin strips and tufts, seen from both sides: each is a triangle from a root along `dir`. */
function tufts(P: Part, list: { at: V3; dir: V3; w: number; c: number }[]) {
  const by = new Map<number, number[]>(), up = new THREE.Vector3(), a = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3();
  list.forEach((t, i) => {
    a.set(...t.at); d.set(...t.dir); up.set(noise(i, 1) - 0.5, noise(i, 2) - 0.5, noise(i, 3) - 0.5); side.crossVectors(d, up).normalize().multiplyScalar(t.w / 2);
    let out = by.get(t.c); if (!out) by.set(t.c, out = []);
    const l = a.clone().add(side), r = a.clone().sub(side), tip = a.clone().add(d); out.push(l.x, l.y, l.z, r.x, r.y, r.z, tip.x, tip.y, tip.z, r.x, r.y, r.z, l.x, l.y, l.z, tip.x, tip.y, tip.z);
  });
  for (const [c, pos] of by) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); P.raw(g, c); }
}
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0, seg = 10) => new THREE.SphereGeometry(r, seg, Math.max(5, seg - 3)).scale(sx, sy, sz).rotateX(rx).rotateZ(rz).translate(x, y, z);
const torus = (r: number, t: number, x: number, y: number, z: number, sx = 1, sz = 1, rx = 0, rz = 0, seg = 28) => new THREE.TorusGeometry(r, t, 7, seg).rotateX(H).scale(sx, 1, sz).rotateX(rx).rotateZ(rz).translate(x, y, z);
const line = (pts: V3[], r: number, n = 12) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n, r, 5);
/** A ring of fur round `pts`: a soft roll with hairs sticking out of it. */
function fur(P: Part, pts: (t: number) => V3, mid: V3, r: number, c: number, n = 130, lean: V3 = [0, 0, 0.012]) {
  const ring = new THREE.CatmullRomCurve3(Array.from({ length: 20 }, (_, i) => new THREE.Vector3(...pts(i / 20))), true), g = new THREE.TubeGeometry(ring, 40, r, 7, true), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = noise(Math.round(p.getX(i) * 900), Math.round(p.getY(i) * 900)) - 0.5; p.setXYZ(i, p.getX(i) + k * r * 0.5, p.getY(i) + k * r * 0.5, p.getZ(i) + k * r * 0.4); }
  g.computeVertexNormals(); P.raw(g, c);
  tufts(P, Array.from({ length: n * 2 }, (_, i) => {
    const q = ring.getPointAt(i / (n * 2)), out = q.clone().sub(new THREE.Vector3(...mid)).normalize(), a = noise(i, 4) * PI * 2, j = new THREE.Vector3(Math.cos(a), Math.sin(a), Math.sin(a * 1.7)).multiplyScalar(0.7), dir = out.add(j).normalize().multiplyScalar(r * (0.6 + noise(i, 5) * 0.7));
    return { at: [q.x + dir.x * 0.5, q.y + dir.y * 0.5, q.z + dir.z * 0.5] as V3, dir: [dir.x + lean[0], dir.y + lean[1], dir.z + lean[2]] as V3, w: r * 0.6, c: shade(c, [0.75, 1, 1.25][i % 3]) };
  }));
}

// --- headgear ---------------------------------------------------------------------------------
interface Hood { rx: number; ry: number; rz: number; cy: number; cz: number; open: number }
const onHood = (h: Hood, v: number, t: number): V3 => [h.rx * Math.sin(t) * Math.cos(v), h.cy + h.ry * Math.sin(t) * Math.sin(v), h.cz - h.rz * Math.cos(t)];
const rim = (h: Hood) => (u: number): V3 => onHood(h, u * PI * 2, h.open);
/** The hood itself: a pouch round the head, open at the face, creased a little. */
function hood(P: Part, h: Hood, p: Paint) {
  const c = new THREE.Vector3(0, h.cy, h.cz);
  P.raw(sheet(28, 14, (u, v) => { const t = 0.002 + v * (h.open - 0.002), a = u * PI * 2, q = onHood(h, a, t), k = 1 + 0.025 * Math.sin(a * 5 + t * 4) * Math.sin(t * 3) + 0.05 * Math.max(0, Math.sin(a)) * Math.max(0, Math.cos(t)); return [q[0] * k, h.cy + (q[1] - h.cy) * k, h.cz + (q[2] - h.cz) * k]; }, () => c), p);
}
const PARKA_HOOD: Hood = { rx: 0.14, ry: 0.166, rz: 0.156, cy: 0.012, cz: -0.006, open: 2.18 }, HELM_HOOD: Hood = { rx: 0.163, ry: 0.186, rz: 0.178, cy: 0.012, cz: -0.012, open: 2.18 }, TIGHT_HOOD: Hood = { rx: 0.128, ry: 0.158, rz: 0.146, cy: 0.01, cz: -0.006, open: 2.28 };
const HOODS = new Set(['hoodfur', 'hoodhelm', 'hoodsmock', 'ghilliehood']);

/** Rags hung over a surface: `at` gives a point and the way out from it. */
function rags(P: Part, n: number, seed: number, at: (a: number, b: number) => { p: V3; out: V3 }, cols: number[], len = 0.06) {
  tufts(P, Array.from({ length: n * 2 }, (_, i) => {
    const { p, out } = at(noise(i, seed), noise(i, seed + 1)), l = len * (0.5 + noise(i, seed + 2));
    return { at: p, dir: [out[0] * l * 0.55 + (noise(i, seed + 3) - 0.5) * l * 0.5, out[1] * l * 0.4 - l * 0.75, out[2] * l * 0.55] as V3, w: 0.016 + noise(i, seed + 4) * 0.012, c: cols[i % cols.length] };
  }));
}
const ragColours = (it: Item) => [it.color ?? 0x8c8a62, shade(it.color ?? 0x8c8a62, 0.7), it.color2 ?? 0xc9c8b4, 0x6a6444, 0xa89a72];

/** The top half of a ball: a crown that does not come down over the eyes. */
const half = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 20, 8, 0, PI * 2, 0, PI / 2).scale(sx, sy, sz).translate(x, y, z);
/** Hats with a level crown are worn a little down and back, as on a real head. */
const SET_BACK = new Set(['alpino', 'bergcap', 'tarte', 'pakol']);
export function worldHead(P: Part, h: Item) {
  if (!SET_BACK.has(h.shape)) { hat(P, h); return; }
  const kits = () => [P.solid, ...P.camo.values()], had = new Map(kits().map(q => [q, q.parts.length])); hat(P, h);
  for (const q of kits()) for (const g of q.parts.slice(had.get(q) ?? 0)) g.translate(0, -0.08, 0).rotateX(-0.1).translate(0, 0.068, 0);
}
function hat(P: Part, h: Item) {
  const p = paintOf(h), c = typeof p === 'number' ? p : trim(p, 1), ruff = h.color2 ?? 0x8a765c;
  const disc = (r0: number, r1: number, t: number, y: number, q: Paint, sx = 1, sz = 1, rx = 0) => P.raw(new THREE.CylinderGeometry(r0, r1, t, 24).scale(sx, 1, sz).rotateX(rx).translate(0, y, -0.005), q);
  switch (h.shape) {
    case 'hoodfur': hood(P, PARKA_HOOD, p); fur(P, rim(PARKA_HOOD), [0, 0.012, 0.06], h.id === 'malhood' ? 0.02 : 0.023, ruff, 150); break;
    case 'hoodhelm': P.raw(helmetShell({ brow: 0.046, ear: 0.0, nape: -0.036, r: 0.132 }), typeof p === 'number' ? shade(c, 0.8) : trim(p, 0.74)); P.box(0.045, 0.036, 0.018, 0, 0.094, 0.135, 0x1c1d1f, -0.3); for (const s of [-1, 1]) P.raw(line([[s * 0.11, 0.005, 0.07], [s * 0.085, -0.07, 0.08], [s * 0.04, -0.113, 0.085], [0, -0.126, 0.088]], 0.0055), 0x2a2c2a); hood(P, HELM_HOOD, p); P.raw(line(Array.from({ length: 25 }, (_, i) => rim(HELM_HOOD)(i / 24)), 0.008, 48), shade(c, 0.72)); break;
    case 'hoodsmock': hood(P, TIGHT_HOOD, p); P.raw(line(Array.from({ length: 25 }, (_, i) => rim(TIGHT_HOOD)(i / 24)), 0.007, 48), shade(c, 0.75)); break;
    case 'ghilliehood': hood(P, PARKA_HOOD, p); rags(P, 260, 11, (a, b) => { const ang = a * PI * 2, t = 0.15 + b * (PARKA_HOOD.open - 0.1), q = onHood(PARKA_HOOD, ang, t), o = new THREE.Vector3(q[0], q[1] - 0.012, q[2]).normalize(); return { p: q, out: [o.x, o.y + 0.5, o.z] }; }, ragColours(h), 0.055); break;
    case 'furcap': { // a winter cap: flat-topped crown, fur turned up over the brow, long flaps down over the ears
      const pile = h.color2 ?? 0x6a5a48, fluffy = h.id === 'dogushanka';
      P.raw(half(0.107, 0, 0.066, -0.008, 1.02, 0.86, 1.14), c).raw(new THREE.CylinderGeometry(0.109, 0.11, 0.045, 22).scale(1, 1, 1.12).translate(0, 0.066, -0.008), c);
      for (const s of [-1, 1]) P.raw(sheet(6, 8, (u, v) => { const z = (u - 0.5) * 0.13 * (1 - 0.65 * v * v) - 0.012 + v * v * 0.018; return [s * (0.112 - v * v * 0.03), 0.065 - v * 0.15, z]; }, q => new THREE.Vector3(0, q.y, q.z), 0.012), fluffy ? pile : c).raw(line([[s * 0.083, -0.082, 0.0], [s * 0.05, -0.118, 0.04], [0, -0.127, 0.06]], 0.0032), 0x2a241e);
      if (fluffy) fur(P, u => [Math.sin(u * PI * 2) * 0.106, 0.078 + Math.max(0, Math.cos(u * PI * 2)) * 0.022, Math.cos(u * PI * 2) * 0.12 - 0.008], [0, 0.078, -0.008], 0.034, pile, 190, [0, 0.002, 0]);
      else { P.raw(sheet(12, 2, (u, v) => { const a = (u - 0.5) * 2.1; return [Math.sin(a) * 0.116, 0.062 + v * (0.056 - a * a * 0.018), Math.cos(a) * 0.128 - 0.006]; }, q => new THREE.Vector3(0, q.y, -0.006), 0.014), pile); P.raw(ball(0.007, 0, 0.09, 0.124), 0xc8b060); }
      break;
    }
    case 'turban': { // cloth wound round and round, never quite level
      P.raw(half(0.102, 0, 0.062, -0.008, 1, 0.92, 1.12), c);
      for (let i = 0; i < 6; i++) { const t = i % 2 ? 1 : -1; P.raw(torus(0.096 - Math.max(0, i - 3) * 0.012, 0.017, t * 0.004, 0.056 + i * 0.016, -0.006, 1.02, 1.14, t * (0.14 - i * 0.012), t * 0.1 * (i % 3)), shade(c, 1 - (i % 3) * 0.09)); }
      P.raw(line([[-0.07, 0.07, -0.08], [-0.085, -0.02, -0.11], [-0.08, -0.12, -0.115], [-0.07, -0.2, -0.125]], 0.02, 14).scale(1, 1, 0.9), shade(c, 0.9)); break;
    }
    case 'alpino': { // felt crown, brim down in front, the black feather on the left
      P.raw(new THREE.CylinderGeometry(0.076, 0.105, 0.085, 20).scale(1, 1, 1.12).translate(0, 0.108, -0.006), c).raw(ball(0.077, 0, 0.148, -0.006, 1, 0.42, 1.12, 0, 0, 16), c); disc(0.145, 0.15, 0.009, 0.072, c, 0.95, 1.18, 0.1); disc(0.108, 0.108, 0.022, 0.08, shade(c, 0.62), 1, 1.12, 0.06);
      P.raw(line([[0.1, 0.085, 0.015], [0.118, 0.16, -0.025], [0.12, 0.24, -0.085]], 0.0035, 10), 0x0a0a0c).raw(ball(0.02, 0.118, 0.195, -0.052, 0.22, 4.2, 1, -0.62), h.color2!).raw(ball(0.017, 0.106, 0.09, 0.025, 0.7, 1.2, 1), 0x2a5a32); break;
    }
    case 'bergcap': { // round crown, long peak, a flap buttoned over the top of the front
      P.raw(new THREE.CylinderGeometry(0.097, 0.104, 0.09, 20).scale(1, 1, 1.12).translate(0, 0.108, -0.006), p).raw(ball(0.097, 0, 0.152, -0.006, 1, 0.2, 1.12, 0, 0, 16), p); disc(0.108, 0.108, 0.03, 0.092, p, 1.005, 1.12);
      P.raw(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 18, 1, false, -H, PI).scale(1.15, 1, 1.15).rotateX(0.14).translate(0, 0.072, 0.1), p);
      for (const x of [-0.014, 0.014]) P.raw(ball(0.007, x, 0.094, 0.117, 1, 1, 0.6), 0xb8b8b0);
      for (let i = 0; i < 6; i++) P.raw(ball(0.006, 0.106, 0.115 + Math.sin(i) * 0.011, 0.02 + Math.cos(i) * 0.011, 0.6, 1, 1.5), h.color2!); P.raw(ball(0.005, 0.11, 0.115, 0.02), 0xd8b840); break;
    }
    case 'tarte': P.raw(ball(0.145, -0.026, 0.11, -0.008, 1.02, 0.25, 1.05, 0, -0.2, 20), c); disc(0.102, 0.102, 0.026, 0.088, shade(c, 0.6), 1, 1.12); P.raw(ball(0.016, 0.058, 0.115, 0.108, 1, 1.4, 0.4), h.color2!); break;
    case 'pakol': P.raw(new THREE.CylinderGeometry(0.108, 0.1, 0.05, 22).scale(1, 1, 1.12).translate(0, 0.118, -0.006), c).raw(ball(0.108, 0, 0.142, -0.006, 1, 0.16, 1.12, 0, 0, 16), c); for (let i = 0; i < 3; i++) P.raw(torus(0.102, 0.014, 0, 0.068 + i * 0.017, -0.006, 1, 1.13), shade(c, 1.08 - i * 0.1)); break;
    case 'foxhat': { // a high cloth crown with a point, fur all round it and over the ears
      P.raw(half(0.108, 0, 0.066, -0.008, 1, 1.24, 1.12), h.color2!).raw(new THREE.ConeGeometry(0.045, 0.07, 12).translate(0, 0.22, -0.008), h.color2!).raw(ball(0.012, 0, 0.255, -0.008), 0xb82a22);
      fur(P, u => [Math.sin(u * PI * 2) * 0.11, 0.075 + Math.max(0, Math.cos(u * PI * 2)) * 0.012, Math.cos(u * PI * 2) * 0.125 - 0.008], [0, 0.075, -0.008], 0.03, c, 150, [0, 0, 0]);
      for (const s of [-1, 1]) P.raw(sheet(6, 8, (u, v) => [s * (0.114 - v * v * 0.028), 0.06 - v * 0.14, (u - 0.5) * 0.14 * (1 - 0.7 * v * v) - 0.015 + v * v * 0.02], q => new THREE.Vector3(0, q.y, q.z), 0.012), c); P.raw(ball(0.06, 0, 0.005, -0.115, 1.4, 1.1, 0.4), c); break;
    }
    case 'spectra': P.raw(helmetShell({ brow: 0.038, ear: -0.026, nape: -0.045, r: 0.135, tall: 0.126, flare: 0.007 }), p).raw(helmetBand(), shade(c, 0.78));
      for (const s of [-1, 1]) P.raw(line([[s * 0.118, 0.0, 0.03], [s * 0.096, -0.06, 0.045], [s * 0.05, -0.112, 0.06], [0, -0.126, 0.068]], 0.005), 0x1c1d1c); break;
  }
}
/** Under a hood there is no loose hair to show and no room for ear defenders. */
export function worldHide(L: Record<string, Item>) { if (HOODS.has(L.head.shape)) { L.hair = { ...L.hair, shape: 'none' }; L.ears = { ...L.ears, shape: 'none' }; } }

// --- eyewear ----------------------------------------------------------------------------------
export function worldEyes(P: Part, e: Item) {
  const c = e.color ?? 0x222222, strap = (col: number, y = 0.022) => P.raw(torus(0.097, 0.007, 0, y, -0.004, 1, 1.15), col);
  const arc = (r: number, h: number, a: number, col: number, z = 0) => P.raw(sheet(16, 2, (u, v) => { const t = (u - 0.5) * 2 * a; return [Math.sin(t) * r, 0.022 + (v - 0.5) * h * (1 - 0.35 * Math.exp(-t * t * 30) * (1 - v)), Math.cos(t) * r * 1.12 - 0.004 + z]; }, q => new THREE.Vector3(0, q.y, -0.004), 0.004), col);
  switch (e.shape) {
    case 'glacier': for (const s of [-1, 1]) P.raw(new THREE.CylinderGeometry(0.027, 0.027, 0.008, 14).rotateX(H).translate(s * 0.035, 0.022, 0.112), c).raw(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14).rotateX(H).translate(s * 0.035, 0.022, 0.113), 0x0c1012).raw(ball(0.022, s * 0.071, 0.022, 0.097, 0.35, 1.1, 1), e.color2!).raw(line([[s * 0.068, 0.03, 0.1], [s * 0.098, 0.033, 0.03], [s * 0.095, 0.015, -0.03]], 0.003), c);
      P.raw(new THREE.BoxGeometry(0.02, 0.005, 0.005).translate(0, 0.03, 0.114), c); break;
    case 'skigog': arc(0.104, 0.062, 0.92, e.color2!); arc(0.108, 0.045, 0.8, c); strap(e.color2!); break;
    case 'bonegog': arc(0.105, 0.04, 0.85, c); for (const s of [-1, 1]) P.raw(new THREE.BoxGeometry(0.046, 0.0055, 0.006).translate(s * 0.034, 0.022, 0.115), 0x14100c); strap(e.color2!); break;
  }
}

// --- the back ---------------------------------------------------------------------------------
export function worldPack(P: Part, pk: Item, off: number) {
  const p = paintOf(pk), z = (d: number) => -0.135 - off - d;
  if (pk.shape === 'snowshoes') { backpack(P, p, 1, off); for (const s of [-1, 1]) {
    const x = s * 0.085, q = z(0.235), pts: V3[] = [[0, 0.22, 0], [0.058, 0.17, 0], [0.072, 0.05, 0], [0.05, -0.09, 0], [0.008, -0.2, 0], [0, -0.27, 0], [-0.008, -0.2, 0], [-0.05, -0.09, 0], [-0.072, 0.05, 0], [-0.058, 0.17, 0], [0, 0.22, 0]];
    P.raw(line(pts.map(([a, b]) => [x + a, b, q]), 0.0085, 40), 0xa0713e); for (let i = 0; i < 6; i++) { const y = 0.16 - i * 0.055, w = [0.11, 0.136, 0.14, 0.124, 0.1, 0.062][i]; P.box(w, 0.004, 0.004, x, y, q, 0xd8cdb0); } for (const a of [-0.03, 0, 0.03]) P.box(0.003, 0.34, 0.003, x + a, 0.0, q, 0xd8cdb0); P.box(0.15, 0.018, 0.012, x, 0.06, q - 0.008, 0x2a241c); } }
  else if (pk.shape === 'skis') { backpack(P, p, 1, off); const q = z(0.235); for (const s of [-1, 1]) {
    const x = s * 0.12; P.box(0.055, 1.14, 0.013, x, 0.16, q + 0.07 + s * 0.004, 0xdfe2e0, 0, 0, s * 0.14).box(0.042, 0.11, 0.011, x - s * 0.087, 0.773, q + 0.054, 0xdfe2e0, -0.3, 0, s * 0.14).box(0.062, 0.09, 0.022, x, 0.1, q + 0.058, 0x2a2c2c, 0, 0, s * 0.14);
    P.cyl(0.006, 0.006, 1.05, s * 0.2, 0.07, q + 0.1, 0x8a8c88, 0, 0, s * 0.06, 6).cyl(0.012, 0.012, 0.09, s * 0.169, 0.58, q + 0.1, 0x1c1c1c, 0, 0, s * 0.06, 6); P.raw(torus(0.032, 0.005, s * 0.23, -0.42, q + 0.1, 1, 1, 0, 0, 14), 0x2a2c2c); }
    P.box(0.28, 0.022, 0.014, 0, 0.15, q + 0.045, 0x33342b); }
  else if (pk.shape === 'rope') { backpack(P, p, 1.2, off); const q = z(0.25); for (let i = 0; i < 5; i++) P.raw(torus(0.088 - (i % 2) * 0.008, 0.009, (i % 3 - 1) * 0.008, 0.02 + (i - 2) * 0.007, q - i * 0.004, 1, 1.25, H + (i % 2) * 0.06), i % 2 ? 0xc03a26 : 0xd9622c);
    P.box(0.03, 0.06, 0.02, 0, 0.125, q - 0.016, 0x22231d).cyl(0.012, 0.012, 0.55, 0.19, 0.0, z(0.1), 0x8a8c90, 0, 0, -0.08, 8).box(0.17, 0.022, 0.014, 0.205, 0.28, z(0.1), 0x3a3c40, 0, 0, -0.08).box(0.05, 0.035, 0.012, 0.275, 0.26, z(0.1), 0x3a3c40, 0, 0, -0.5).cyl(0.002, 0.012, 0.06, 0.168, -0.3, z(0.1), 0x3a3c40, PI, 0, -0.08, 6); }
  else if (pk.shape === 'furroll') { const q = z(0.07); P.raw(ball(0.12, 0, -0.06, q, 1.05, 1.15, 0.62, 0, 0, 14), p).raw(new THREE.CylinderGeometry(0.062, 0.062, 0.4, 14).rotateZ(H).translate(0, 0.14, q), p);
    for (const s of [-1, 1]) { P.raw(torus(0.064, 0.006, s * 0.12, 0.14, q, 1, 1, 0, H), 0x3a2a1c); P.raw(ball(0.062, s * 0.2, 0.14, q, 0.35, 1, 1), 0xc9bca0); } P.raw(line([[0.1, 0.14, q - 0.065], [0.06, -0.06, q - 0.085], [0.02, -0.2, q - 0.06]], 0.006), 0x3a2a1c);
    fur(P, u => [Math.sin(u * PI * 2) * 0.1, -0.06 + Math.cos(u * PI * 2) * 0.115, q - 0.062], [0, -0.06, q], 0.012, 0xb8a88a, 70, [0, 0, -0.008]); }
}

// --- the patch: a flag on the left arm. u runs from the hoist (to the front) to the fly, v from the top. -------------------
const FW = 0.076, FH = 0.052;
export function worldPatch(P: Part, L: Record<string, Item>) {
  const id = L.patch.id; if (L.patch.shape !== 'flagw') return false;
  const puffy = L.top.shape !== 'cloth' || L.vest.shape === 'bulky', x0 = puffy ? 0.085 : 0.069, y0 = 0.05, Z = (u: number) => FW / 2 - u * FW, Y = (v: number) => y0 + FH / 2 - v * FH;
  const rect = (u0: number, v0: number, u1: number, v1: number, c: number, l = 0) => P.box(0.005 + l * 0.0012, (v1 - v0) * FH, (u1 - u0) * FW, x0, Y((v0 + v1) / 2), Z((u0 + u1) / 2), c);
  /** A flat shape on top of the field: corners in (z, y) from its middle, anticlockwise as you look at it. */
  const poly = (u: number, v: number, pts: [number, number][], c: number, l = 2) => { const x = x0 + 0.0026 + l * 0.0007, pos: number[] = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; pos.push(x, Y(v), Z(u), x, Y(v) + a[1], Z(u) - a[0], x, Y(v) + b[1], Z(u) - b[0]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); P.raw(g, c); };
  const ring = (n: number, r: (i: number) => number, turn = H) => Array.from({ length: n }, (_, i) => { const a = turn + i / n * PI * 2; return [Math.cos(a) * r(i), Math.sin(a) * r(i)] as [number, number]; });
  const dot = (u: number, v: number, r: number, c: number, l = 2) => poly(u, v, ring(16, () => r), c, l), star = (u: number, v: number, r: number, c: number, l = 3) => poly(u, v, ring(10, i => i % 2 ? r * 0.42 : r), c, l);
  const across = (...c: number[]) => c.forEach((q, i) => rect(0, i / c.length, 1, (i + 1) / c.length, q)), down = (...c: number[]) => c.forEach((q, i) => rect(i / c.length, 0, (i + 1) / c.length, 1, q));
  const cross = (field: number, a: number, b?: number) => { rect(0, 0, 1, 1, field); rect(0.27, 0, 0.47, 1, a, 1); rect(0, 0.36, 1, 0.64, a, 1); if (b !== undefined) { rect(0.32, 0, 0.42, 1, b, 2); rect(0, 0.43, 1, 0.57, b, 3); } };
  const jack = (l: number) => { rect(0, 0, 0.5, 0.5, 0x012169, l); rect(0.2, 0, 0.3, 0.5, 0xffffff, l + 1); rect(0, 0.18, 0.5, 0.32, 0xffffff, l + 1); rect(0.22, 0, 0.28, 0.5, 0xc8102e, l + 2); rect(0, 0.215, 0.5, 0.285, 0xc8102e, l + 2); };
  switch (id) {
    case 'fi': cross(0xffffff, 0x003580); break; case 'se': cross(0x006aa7, 0xfecc00); break; case 'dk': cross(0xc8102e, 0xffffff); break; case 'no': cross(0xba0c2f, 0xffffff, 0x00205b); break;
    case 'de': across(0x141414, 0xdd0000, 0xffce00); break; case 'pl': across(0xffffff, 0xdc143c); break; case 'ua': across(0x0057b7, 0xffd700); break;
    case 'fr': down(0x0055a4, 0xffffff, 0xef4135); break; case 'it': down(0x009246, 0xffffff, 0xce2b37); break; case 'ng': down(0x008751, 0xffffff, 0x008751); break; case 'td': down(0x002664, 0xfecb00, 0xc60c30); break;
    case 'ch': rect(0, 0, 1, 1, 0xda291c); rect(0.43, 0.19, 0.57, 0.81, 0xffffff, 2); rect(0.29, 0.4, 0.71, 0.6, 0xffffff, 2); break;
    case 'kz': rect(0, 0, 1, 1, 0x00afca); star(0.52, 0.42, 0.016, 0xfec50c, 2); dot(0.52, 0.42, 0.0085, 0xfec50c, 3); rect(0.34, 0.68, 0.7, 0.76, 0xfec50c, 2); rect(0.05, 0.04, 0.11, 0.96, 0xfec50c, 1); break;
    case 'mn': down(0xc4272f, 0x015197, 0xc4272f); dot(0.165, 0.28, 0.005, 0xf9cf02); rect(0.11, 0.4, 0.22, 0.76, 0xf9cf02, 2); break;
    case 'jp': rect(0, 0, 1, 1, 0xffffff); dot(0.5, 0.5, 0.015, 0xbc002d); break;
    case 'kr': rect(0, 0, 1, 1, 0xffffff); dot(0.5, 0.5, 0.0135, 0x0047a0); poly(0.5, 0.5, Array.from({ length: 10 }, (_, i) => { const a = i / 9 * PI; return [Math.cos(a) * 0.0135, Math.sin(a) * 0.0135] as [number, number]; }), 0xcd2e3a, 3); for (const [u, v] of [[0.17, 0.2], [0.83, 0.2], [0.17, 0.8], [0.83, 0.8]]) rect(u - 0.07, v - 0.09, u + 0.07, v + 0.09, 0x141414, 1); break;
    case 'cn': rect(0, 0, 1, 1, 0xde2910); star(0.2, 0.3, 0.01, 0xffde00); for (const [u, v] of [[0.38, 0.12], [0.45, 0.24], [0.45, 0.42], [0.38, 0.54]]) star(u, v, 0.0038, 0xffde00); break;
    case 'in': across(0xff9933, 0xffffff, 0x138808); dot(0.5, 0.5, 0.0075, 0x000080); dot(0.5, 0.5, 0.0052, 0xffffff, 3); dot(0.5, 0.5, 0.0018, 0x000080, 4); break;
    case 'pk': rect(0, 0, 1, 1, 0x01411c); rect(0, 0, 0.25, 1, 0xffffff, 1); dot(0.62, 0.5, 0.0135, 0xffffff); dot(0.66, 0.44, 0.0115, 0x01411c, 3); star(0.73, 0.34, 0.0055, 0xffffff, 4); break;
    case 'il': rect(0, 0, 1, 1, 0xffffff); rect(0, 0.1, 1, 0.24, 0x0038b8, 1); rect(0, 0.76, 1, 0.9, 0x0038b8, 1); for (const t of [H, -H]) poly(0.5, 0.5, ring(3, () => 0.012, t), 0x0038b8); break;
    case 'tr': rect(0, 0, 1, 1, 0xe30a17); dot(0.38, 0.5, 0.0135, 0xffffff); dot(0.43, 0.5, 0.0108, 0xe30a17, 3); star(0.64, 0.5, 0.0068, 0xffffff); break;
    case 'za': across(0xe03c31, 0x001489); rect(0, 0.28, 1, 0.72, 0xffffff, 1); rect(0, 0.35, 1, 0.65, 0x007749, 2); poly(0.05, 0.5, [[-0.004, -0.026], [0.032, 0], [-0.004, 0.026]], 0x007749, 4); poly(0.04, 0.5, [[-0.003, -0.019], [0.022, 0], [-0.003, 0.019]], 0xffb81c, 5); poly(0.03, 0.5, [[-0.002, -0.014], [0.017, 0], [-0.002, 0.014]], 0x141414, 6); break;
    case 'ca': rect(0, 0, 1, 1, 0xffffff); rect(0, 0, 0.26, 1, 0xd80621, 1); rect(0.74, 0, 1, 1, 0xd80621, 1); poly(0.5, 0.48, ([[0, 0.02], [0.004, 0.011], [0.01, 0.013], [0.008, 0.002], [0.017, 0.006], [0.011, -0.007], [0.001, -0.006], [0.001, -0.019], [-0.001, -0.019], [-0.001, -0.006], [-0.011, -0.007], [-0.017, 0.006], [-0.008, 0.002], [-0.01, 0.013], [-0.004, 0.011]] as [number, number][]).reverse(), 0xd80621); break;
    case 'cl': across(0xffffff, 0xd52b1e); rect(0, 0, 0.34, 0.5, 0x0039a6, 1); star(0.17, 0.25, 0.0085, 0xffffff); break;
    case 'au': case 'nz': { rect(0, 0, 1, 1, 0x012169); jack(1); const au = id === 'au'; if (au) star(0.25, 0.76, 0.0085, 0xffffff); for (const [u, v] of [[0.75, 0.18], [0.64, 0.48], [0.86, 0.42], [0.75, 0.82]]) { star(u, v, 0.0062, 0xffffff); if (!au) star(u, v, 0.0042, 0xc8102e, 5); } break; }
  }
  return true;
}

// --- what follows the body: coats, mitts and fur boots ----------------------------------------
type On = (p: Paint) => [Sculpt, { zone: 'own'; color: number }];
type Bones = [number, number, number];
interface Coat { off: number; swell: number; hem: number; flare: number; band?: number; zip?: boolean; collar?: boolean }
const COATS: Record<string, Coat> = {
  parka: { off: 0.014, swell: 0.016, hem: 0.7, flare: 0.012, zip: true, collar: true }, downsuit: { off: 0.022, swell: 0.022, hem: 0.74, flare: 0.006, zip: true, collar: true },
  smock: { off: 0.012, swell: 0.014, hem: 0.72, flare: 0.022, collar: true }, malitsa: { off: 0.022, swell: 0.022, hem: 0.52, flare: 0.04, band: 0xd8cdb4 }, furparka: { off: 0.022, swell: 0.02, hem: 0.66, flare: 0.028, band: 0xd8cdb4 },
  nbc: { off: 0.01, swell: 0.01, hem: 0.82, flare: 0.004 },
};
/** The skirt of a coat: a panel round each thigh, carried by the hips at the top and by the leg at the hem, overlapping in the middle. */
function skirt(s: Sculpt, k: { zone: 'own'; color: number }, b: Build, D: Detail, o: Coat, band?: { height: number; paint?: (a: number) => number }) {
  const top = 1.04, n = band ? 5 : Math.round(13 * D.q), w = Math.max(b.hip, b.waist * 0.96), from = band ? 1 - band.height / (top - o.hem) : 0;
  for (const side of [1, -1]) {
    const thigh = side > 0 ? BONE.thighL : BONE.thighR;
    s.tube(Array.from({ length: n }, (_, i) => { const t = from + (1 - from) * i / (n - 1), y = top - (top - o.hem) * t, g = o.off + o.flare * t * t + (band ? 0.004 : 0); return { x: side * (0.056 + 0.022 * t) * w, y, z: 0, w: (0.106 + g) * w, f: 0.108 * w + g, b: 0.126 * w + g, bone: [BONE.pelvis, thigh, Math.min(0.9, Math.max(0, (0.98 - y) * 4))] as Bones }; }), Math.round(26 * D.q), k, { exp: 2.5, ends: [false, false], paint: band?.paint ? a => band.paint!(a) : undefined, shape: a => 0.004 * Math.sin(a * 7 + side) });
  }
}
const front = (b: Build, off: number) => 0.113 * b.chest + b.bust * 0.022 + Math.max(0, b.waist - 1) * 0.1 + off;

export function worldBody(on: On, L: Record<string, Item>, b: Build, D: Detail) {
  const top = L.top, coat = COATS[top.shape], cloth: Paint = top.camo ? { camo: top.camo } : 0x4a5140, edge = top.color2;
  const kit = (q: Paint, bone: number, draw: (k: Kit, c: number) => void) => { const [s, k] = on(q), t = new Kit(); draw(t, k.color); s.rigid(t.build(), bone, k); };
  if (coat) {
    const [s, k] = on(cloth), dark = trim(cloth, 0.62), hemmed = coat.band ?? edge;
    const body = bodyShell(s, b, D, k, coat.off, 0.965, 1.468);
    for (const side of [1, -1] as const) sleeve(s, b, { q: D.q * 0.75 }, side, k, { loose: 0.35, swell: coat.swell });
    // the hem, and on reindeer clothes the bands of pale and dark skin sewn round it
    skirt(s, k, b, D, coat);
    if (hemmed !== undefined) {
      const [q, c] = on(hemmed), fancy = coat.band !== undefined;
      skirt(q, c, b, D, coat, { height: fancy ? 0.085 : 0.035, paint: fancy ? a => Math.floor(a * 7 + 50) % 2 ? c.color : 0x3a2a1e : undefined });
    }
    if (coat.collar) s.tube([[1.47, 0.105, 0.095], [1.53, 0.083, 0.078], [1.568, 0.08, 0.08], [1.57, 0.068, 0.068]].map(([y, w, f]) => ({ x: 0, y, z: -0.006, w, f, b: f, bone: [BONE.chest, BONE.head, 0.15] as Bones })), 20, k, { ends: [false, false] });
    if (coat.zip) { const z = front(b, coat.off); kit(dark, BONE.chest, (t, c) => { t.box(0.014, 0.38, 0.006, 0, -0.02, z + 0.004, c); for (const x of [-0.085, 0.085]) t.box(0.082, 0.014, 0.012, x, 0.055, z + 0.004, c).box(0.076, 0.068, 0.006, x, 0.015, z - 0.002, shade(c, 1.35)); }); }
    if (top.shape === 'downsuit') { const [q, c] = on(dark); for (const y of [1.07, 1.15, 1.23, 1.31, 1.39]) q.tube([y, y + 0.006].map(h => ({ x: 0, y: h, z: 0, w: body.side(h) + 0.0015, f: body.front(h) + 0.0015, b: body.back(h) + 0.0015, bone: [BONE.pelvis, BONE.chest, Math.min(1, Math.max(0.1, 0.12 + (h - 1) * 6))] as Bones })), Math.round(28 * D.q), c, { exp: 2.9, ends: [false, false] }); }
    if (top.shape === 'smock') kit(0x8a8e8c, BONE.chest, (t, c) => { for (const x of [-0.022, 0.022]) t.box(0.006, 0.12, 0.006, x, 0.08, front(b, coat.off) + 0.004, c, 0, 0, x * 2); });
    if (coat.band !== undefined) { // a belt hung with brass, over the top of it all
      const [q, c] = on(0x3a2a1c); bodyShell(q, b, D, c, coat.off + 0.008, 0.985, 1.03);
      kit(0xb8943c, BONE.pelvis, (t, col) => { for (let i = -2; i <= 2; i++) t.box(0.022, 0.026, 0.01, i * 0.055, 0.04, front(b, coat.off + 0.008) - Math.abs(i) * 0.008, col); t.box(0.018, 0.16, 0.03, 0.2 * b.hip, -0.06, 0.04, 0x2a1e16); });
    }
  }
  if (top.shape === 'poncho') {
    const [s, k] = on(cloth);
    s.tube([[1.56, 0.075, 0.075, 0.08], [1.52, 0.13, 0.11, 0.125], [1.47, 0.25, 0.135, 0.165], [1.38, 0.3, 0.155, 0.2], [1.22, 0.33, 0.18, 0.22], [1.06, 0.33, 0.2, 0.235], [0.94, 0.31, 0.21, 0.24], [0.86, 0.28, 0.21, 0.235]].map(([y, w, f, d]) => ({ x: 0, y, z: 0, w: w * b.sh, f, b: d, bone: [BONE.pelvis, BONE.chest, Math.min(1, Math.max(0, (y - 0.98) * 5))] as Bones })), Math.round(44 * D.q), k, { exp: 2.5, ends: [false, false], shape: (a, t) => t * (0.028 * Math.sin(a * 9) + 0.012 * Math.sin(a * 17 + 2)), paint: (_a, t) => t > 0.93 ? 0x8a8a8a : 0xffffff });
    const [q, c] = on(trim(cloth, 0.7)); q.tube([[1.555, 0.09, 0.09], [1.5, 0.15, 0.125], [1.465, 0.19, 0.135]].map(([y, w, f]) => ({ x: 0, y, z: -0.01, w, f, b: f, bone: [BONE.chest, BONE.chest, 0] as Bones })), 22, c, { ends: [false, false] });
    for (const [dir, depth] of [[1, 0.2], [-1, 0.228]]) s.tube([[0.9, 0.25, 0], [0.8, 0.17, 0.004], [0.72, 0.08, 0.008], [0.67, 0.012, 0.01]].map(([y, w, o]) => ({ x: 0, y, z: dir * (depth + o), w, f: 0.012, b: 0.012, bone: [BONE.pelvis, BONE.pelvis, 0] as Bones })), 12, k, { ends: [false, false] }); // the corners hang down front and back
  }
  if (top.shape === 'ghillie') {
    const cols = ragColours(top), hang = (bone: number, n: number, seed: number, cx: number, y0: number, y1: number, rx: number, rz: number, from = 0, span = PI * 2) => {
      const part = { raw: (g: THREE.BufferGeometry, p: Paint) => { const [s, k] = on(p), t = g.index ? g.toNonIndexed() : g; s.rigid(t, bone, k); return part; } } as unknown as Part;
      rags(part, n, seed, (u, v) => { const a = from + u * span; return { p: [cx + Math.sin(a) * rx, y0 + v * (y1 - y0), Math.cos(a) * rz], out: [Math.sin(a), 0.25, Math.cos(a)] }; }, cols, 0.085);
    };
    // in each bone's own frame
    hang(BONE.chest, 300, 21, 0, -0.16, 0.21, 0.2 * b.chest, 0.135 * b.chest); hang(BONE.chest, 70, 31, 0, 0.18, 0.23, 0.16, 0.11);
    hang(BONE.uarmL, 60, 41, 0, -0.12, 0.13, 0.066, 0.068, 0, PI); hang(BONE.uarmR, 60, 51, 0, -0.12, 0.13, 0.066, 0.068, PI, PI); hang(BONE.farmL, 40, 61, 0, -0.08, 0.1, 0.055, 0.056); hang(BONE.farmR, 40, 71, 0, -0.08, 0.1, 0.055, 0.056);
    hang(BONE.thighL, 70, 81, 0, -0.16, 0.16, 0.095, 0.115); hang(BONE.thighR, 70, 91, 0, -0.16, 0.16, 0.095, 0.115);
  }
  // the neck of the hood lying on the shoulders
  const h = L.head, hooded = HOODS.has(h.shape);
  if (hooded || top.camo === 'rangerred') {
    const [s, k] = on(hooded ? paintOf(h) : cloth);
    if (hooded) s.tube([[1.565, 0.085, 0.07, 0.115], [1.52, 0.11, 0.09, 0.13], [1.485, 0.165, 0.112, 0.145], [1.455, 0.2, 0.118, 0.148]].map(([y, w, f, d], i) => ({ x: 0, y, z: -0.008, w: w * b.sh, f: f + (coat?.off ?? 0) * 0.6, b: d + (coat?.off ?? 0) * 0.6, bone: [BONE.chest, BONE.head, i ? 0.05 : 0.5] as Bones })), Math.round(26 * D.q), k, { ends: [false, false] });
    else s.tube([-1, -0.85, -0.5, 0, 0.5, 0.85, 1].map(t => ({ x: t * 0.12, y: 1.475 - t * t * 0.02, z: -0.085 + t * t * 0.05, w: Math.sqrt(1.02 - t * t) * 0.05, f: Math.sqrt(1.02 - t * t) * 0.04, b: Math.sqrt(1.02 - t * t) * 0.04, bone: [BONE.chest, BONE.head, 0.1] as Bones })), 14, k);
  }
  const g = L.gloves;
  if (g.id.startsWith('mitt') || g.id === 'wool') {
    const [s, k] = on(g.color ?? 0x555555);
    for (const side of [1, -1]) {
      const f = side > 0 ? BONE.farmL : BONE.farmR, hand = side > 0 ? B.handL : B.handR, x = side * 0.235, big = g.id === 'wool' ? 0.86 : 1;
      s.tube([[1.03, 0.047, 0.05, 0], [0.96, 0.042, 0.046, 0.3], [0.94, 0.038, 0.048, 0.8], [0.9, 0.04, 0.062, 1], [0.86, 0.038, 0.06, 1], [0.828, 0.032, 0.048, 1], [0.815, 0.014, 0.022, 1]].map(([y, w, d, share]) => ({ x: x - side * (y < 0.86 ? (0.86 - y) * 0.5 : 0), y, z: 0.003, w: w * big, f: d * big, b: d * big, bone: [f, hand, share] as Bones })), Math.round(16 * D.q), k, { exp: 2.6 });
      s.tube([[0.92, 0.02, 0.028], [0.885, 0.023, 0.06], [0.855, 0.014, 0.07]].map(([y, w, z]) => ({ x: x - side * 0.025, y, z, w: w * big, f: w * big, b: w * big, bone: [hand, hand, 0] as Bones })), 10, k);
      if (g.id === 'mittfur') { const [q, c] = on(0xc9bca0); q.tube([[1.045, 0.05], [1.03, 0.058], [1.005, 0.056], [0.995, 0.046]].map(([y, w]) => ({ x, y, z: 0, w, f: w * 1.05, b: w * 1.05, bone: [f, f, 0] as Bones })), Math.round(16 * D.q), c, { ends: [false, false], shape: a => 0.005 * Math.sin(a * 11) }); }
    }
  }
  const bt = L.boots;
  if (['pimy', 'kamik', 'mukluk', 'valenki'].includes(bt.id)) {
    const main = bt.color ?? 0x555555, trimCol = bt.color2 ?? shade(main, 0.75), [s, k] = on(main);
    for (const side of [1, -1]) {
      const shin = side > 0 ? BONE.shinL : BONE.shinR, foot = side > 0 ? B.footL : B.footR, toe = side > 0 ? B.toeL : B.toeR, x = side * 0.09;
      const fancy = (_a: number, _t: number, r: { y: number }) => bt.id === 'pimy' ? (r.y > 0.385 && r.y < 0.41 || r.y > 0.33 && r.y < 0.355 ? trimCol : r.y > 0.355 && r.y <= 0.385 ? 0x8a2a24 : main) : bt.id === 'mukluk' ? (r.y > 0.15 && r.y < 0.33 && Math.floor(r.y * 48) % 2 === 0 ? trimCol : main) : bt.id === 'kamik' ? (r.y > 0.375 ? trimCol : main) : main;
      s.tube(Array.from({ length: 18 }, (_, i) => { const y = 0.43 - i / 17 * 0.33, w = 0.07 + (y > 0.3 ? 0.006 : 0) - (y < 0.16 ? 0.006 : 0); return { x, y, z: -0.002, w, f: w + 0.006, b: w + 0.008, bone: [shin, foot, y < 0.16 ? 0.5 : 0] as Bones }; }), Math.round(20 * D.q), k, { ends: [false, false], paint: fancy });
      s.tube([[-0.082, 0.07, 0.035, 0.04], [-0.06, 0.07, 0.056, 0.055], [0, 0.076, 0.058, 0.07], [0.06, 0.068, 0.06, 0.06], [0.12, 0.06, 0.065, 0.048], [0.17, 0.056, 0.06, 0.04], [0.208, 0.052, 0.03, 0.022]].map(([z, y, w, f]) => ({ x: x + side * 0.003, y, z, w, f, b: Math.min(f, y - 0.008), bone: [z > 0.17 ? toe : foot, toe, z > 0.09 && z <= 0.17 ? 0.5 : 0] as Bones })), Math.round(18 * D.q), k, { up: [0, 1, 0], exp: 2.5 });
      if (bt.id === 'pimy' || bt.id === 'mukluk') { const [q, c] = on(bt.id === 'pimy' ? 0xc9bca0 : 0xb8a88a); q.tube([[0.445, 0.07], [0.432, 0.089], [0.405, 0.088], [0.392, 0.072]].map(([y, w]) => ({ x, y, z: 0, w, f: w + 0.006, b: w + 0.006, bone: [shin, shin, 0] as Bones })), Math.round(22 * D.q), c, { ends: [false, false], shape: a => 0.006 * Math.sin(a * 13) }); }
    }
  }
}

// --- camouflage the rest of gear.ts has no brush for ------------------------------------------
/** splinter: hard-edged shards. fleck: small round spots in drifts. Called once per spot colour, the colour already set. */
export function worldCamo(g: CanvasRenderingContext2D, style: 'splinter' | 'fleck', k: number, rnd: () => number, S: number) {
  const wrap = (f: (dx: number, dy: number) => void) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) f(dx, dy); };
  if (style === 'splinter') for (let i = 0; i < 16 - k * 3; i++) {
    const x = rnd() * S, y = rnd() * S, n = 3 + Math.floor(rnd() * 3), pts = Array.from({ length: n }, (_, j) => { const a = (j + rnd() * 0.6) / n * PI * 2, r = 7 + rnd() * 18; return [Math.cos(a) * r, Math.sin(a) * r * 0.6]; });
    wrap((dx, dy) => { g.beginPath(); for (const [px, py] of pts) g.lineTo(x + dx + px, y + dy + py); g.fill(); });
  } else for (let i = 0; i < 26 - k * 3; i++) {
    const x = rnd() * S, y = rnd() * S, dots = Array.from({ length: 9 }, () => [(rnd() - 0.5) * 18, (rnd() - 0.5) * 12, 1.2 + rnd() * 2.4]);
    wrap((dx, dy) => { for (const [px, py, r] of dots) { g.beginPath(); g.arc(x + dx + px, y + dy + py, r, 0, PI * 2); g.fill(); } });
  }
}
