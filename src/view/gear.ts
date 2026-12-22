// Dresses the 11-part player rig (src/sim/rig.ts) in a Look: per part, one vertex-coloured mesh plus one mesh per camouflage.
// Geometry only, so tests can build every item in Node; camo textures are made lazily in the browser.
import * as THREE from 'three';
import { camoOf, resolveLook, type Item } from '../sim/cosmetics.ts';
import { Kit } from './geo.ts';

type Paint = number | { camo?: string; color?: number };
export interface PartGeo { solid: THREE.BufferGeometry; camo: { id: string; geo: THREE.BufferGeometry }[] }
const PI = Math.PI, H = PI / 2;

/** Drawing on one part: each call picks the solid kit or the kit for its camo. */
class Part {
  solid = new Kit(); camo = new Map<string, Kit>();
  private pick(p: Paint): [Kit, number] {
    if (typeof p === 'number') return [this.solid, p];
    if (p.camo && camoOf(p.camo)) { let k = this.camo.get(p.camo); if (!k) this.camo.set(p.camo, k = new Kit()); return [k, 0xffffff]; }
    return [this.solid, p.color ?? 0x555555];
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, p: Paint, rx = 0, ry = 0, rz = 0) { const [k, c] = this.pick(p); k.box(w, h, d, x, y, z, c, rx, ry, rz); return this; }
  round(w: number, h: number, d: number, r: number, x: number, y: number, z: number, p: Paint, rx = 0, ry = 0, rz = 0) { const [k, c] = this.pick(p); k.round(w, h, d, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001), x, y, z, c, rx, ry, rz); return this; }
  cyl(r0: number, r1: number, h: number, x: number, y: number, z: number, p: Paint, rx = 0, ry = 0, rz = 0, seg = 12) { const [k, c] = this.pick(p); k.cyl(r0, r1, h, x, y, z, c, rx, ry, rz, seg); return this; }
  /** A cap of a sphere from the top down to `theta`, scaled into an ellipsoid. */
  dome(r: number, theta: number, x: number, y: number, z: number, p: Paint, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
    const [k, c] = this.pick(p), g = new THREE.SphereGeometry(r, 16, 8, 0, PI * 2, 0, theta).toNonIndexed();
    g.scale(sx, sy, sz); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z);
    const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); k.parts.push(g); return this;
  }
  raw(g: THREE.BufferGeometry, p: Paint) { const [k, c] = this.pick(p); k.parts.push(...colourise(g, c)); return this; }
  build(): PartGeo {
    const solid = this.solid.parts.length ? this.solid.build() : new THREE.BufferGeometry();
    if (!this.solid.parts.length) solid.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    return { solid, camo: [...this.camo].map(([id, k]) => ({ id, geo: camoUV(k.build()) })) };
  }
}
/** World-scale box-projected UVs, so the pattern is the same size on a sleeve and on a back. */
function camoUV(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2), s = 2.6;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u * s + 0.31; uv[i * 2 + 1] = v * s + 0.17;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}

const DARK = 0x1b1c1e, GLASS = 0x2a3c44, LENS = 0x0e1214, WEB = 0x3a3a2c;
const shade = (c: number, f: number) => new THREE.Color(c).multiplyScalar(f).getHex();
const col = (it: Item) => it.color ?? 0x555555;

// --- head (part 0). Frame: skull about ±0.09 x, ±0.115 y, ±0.1 z; the face looks down +z; the wearer's left is +x.
function head(P: Part, L: Record<string, Item>) {
  const skin = col(L.skin), h = L.head, f = L.face, e = L.eyes;
  const hooded = ['balaclava', 'gp5', 's6'].includes(f.shape);
  P.round(0.18, 0.23, 0.2, 0.07, 0, 0, 0, skin).box(0.03, 0.045, 0.03, 0, -0.005, 0.1, shade(skin, 0.92)).box(0.02, 0.05, 0.035, 0.092, 0, 0, skin).box(0.02, 0.05, 0.035, -0.092, 0, 0, skin);
  P.box(0.026, 0.014, 0.01, 0.038, 0.025, 0.1, 0x1a1512).box(0.026, 0.014, 0.01, -0.038, 0.025, 0.1, 0x1a1512).box(0.05, 0.008, 0.01, 0, -0.055, 0.099, shade(skin, 0.7));
  if (!hooded) P.round(0.188, 0.07, 0.205, 0.03, 0, 0.088, -0.006, 0x2a1d14).box(0.188, 0.06, 0.03, 0, 0.06, -0.09, 0x2a1d14);
  // face
  const fp = (c: number) => P.round(0.17, 0.16, 0.07, 0.03, 0, -0.012, 0.08, c);
  const eyes = (r: number, glass = GLASS, y = 0.022, x = 0.04) => { for (const s of [-1, 1]) P.cyl(r + 0.008, r + 0.008, 0.02, s * x, y, 0.118, DARK, H).cyl(r, r, 0.022, s * x, y, 0.12, glass, H); };
  const can = (x: number, y: number, z: number, ry: number, r = 0.04, len = 0.06) => P.cyl(r, r * 1.08, len, x, y, z, 0x3c3e3a, H, ry).cyl(r * 0.7, r * 0.7, len + 0.004, x, y, z, 0x2a2c2a, H, ry);
  switch (f.shape) {
    case 'stubble': P.round(0.176, 0.075, 0.03, 0.012, 0, -0.07, 0.088, shade(col(f), 1.4)).round(0.186, 0.05, 0.16, 0.02, 0, -0.06, 0.015, shade(col(f), 1.4)); break;
    case 'beard': P.round(0.19, 0.1, 0.13, 0.04, 0, -0.08, 0.045, col(f)).round(0.07, 0.016, 0.02, 0.006, 0, -0.038, 0.103, col(f)).box(0.04, 0.012, 0.01, 0, -0.06, 0.112, shade(skin, 0.6)); break;
    case 'paint': P.box(0.18, 0.03, 0.01, 0, 0.0, 0.101, col(f), 0, 0, 0.25).box(0.18, 0.025, 0.01, 0, -0.045, 0.1, f.color2!, 0, 0, -0.2).box(0.16, 0.02, 0.01, 0, 0.055, 0.1, f.color2!, 0, 0, 0.1); break;
    case 'balaclava': P.round(0.196, 0.24, 0.214, 0.08, 0, -0.005, 0, f).box(0.13, 0.038, 0.012, 0, 0.023, 0.107, skin).box(0.026, 0.014, 0.01, 0.038, 0.025, 0.114, 0x1a1512).box(0.026, 0.014, 0.01, -0.038, 0.025, 0.114, 0x1a1512); break;
    case 'shemagh': P.round(0.2, 0.1, 0.215, 0.04, 0, -0.07, 0.003, col(f)).round(0.25, 0.07, 0.25, 0.03, 0, -0.125, -0.01, col(f));
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) P.box(0.012, 0.012, 0.004, -0.075 + i * 0.03 + (j % 2) * 0.015, -0.1 + j * 0.028, 0.108 - j * 0.002, f.color2!); break;
    case 'bandana': P.round(0.192, 0.085, 0.212, 0.03, 0, -0.065, 0.003, col(f)).box(0.09, 0.06, 0.012, 0, -0.11, 0.1, col(f), -0.2, PI / 4, 0); break;
    case 'skull': P.round(0.192, 0.1, 0.212, 0.035, 0, -0.07, 0.003, col(f)); for (let i = 0; i < 5; i++) P.box(0.014, 0.03, 0.006, -0.04 + i * 0.02, -0.06, 0.109, f.color2!); P.box(0.03, 0.018, 0.006, 0, -0.03, 0.109, f.color2!).box(0.11, 0.01, 0.006, 0, -0.085, 0.109, f.color2!); break;
    case 'gp5': P.round(0.2, 0.25, 0.218, 0.08, 0, 0, 0, col(f)); eyes(0.026, 0x9fc6d8); P.cyl(0.026, 0.03, 0.04, 0, -0.06, 0.12, 0x4a4f44, H).cyl(0.045, 0.045, 0.09, 0, -0.1, 0.16, 0x5b6450, H - 0.6); break;
    case 'pmk': fp(col(f)); eyes(0.022); can(0.095, -0.05, 0.05, 1.1); P.box(0.05, 0.04, 0.03, 0, -0.06, 0.12, DARK); break;
    case 'm17': fp(col(f)); eyes(0.028); P.round(0.05, 0.07, 0.05, 0.02, 0.07, -0.05, 0.09, DARK).round(0.05, 0.07, 0.05, 0.02, -0.07, -0.05, 0.09, DARK).box(0.04, 0.035, 0.03, 0, -0.065, 0.12, DARK); break;
    case 'm50': fp(col(f)); P.box(0.13, 0.055, 0.012, 0, 0.022, 0.118, GLASS).box(0.03, 0.03, 0.03, 0, -0.06, 0.12, DARK); can(0.095, -0.055, 0.06, 1.25, 0.035, 0.05); can(-0.095, -0.055, 0.06, -1.25, 0.035, 0.05); break;
    case 's10': fp(col(f)); eyes(0.024); can(0.09, -0.06, 0.07, 0.9); P.box(0.04, 0.04, 0.03, 0, -0.06, 0.12, DARK); break;
    case 's6': P.round(0.196, 0.24, 0.214, 0.08, 0, -0.005, 0, 0x1a1a1c); fp(col(f)); eyes(0.024, 0x6a7e88); can(0.09, -0.06, 0.07, 0.9); break;
  }
  // headgear
  const brim = (r: number, y: number, p: Paint) => P.cyl(r, r, 0.012, 0, y, 0, p, 0, 0, 0, 20);
  const shroud = () => P.box(0.05, 0.035, 0.022, 0, 0.09, 0.122, DARK).box(0.03, 0.02, 0.02, 0, 0.075, 0.138, DARK);
  switch (h.shape) {
    case 'ssh40': P.dome(0.13, 1.78, 0, 0.03, -0.005, h, 1, 0.92); break;
    case 'ssh68': P.dome(0.13, 1.6, 0, 0.032, -0.005, h, 1, 0.92).cyl(0.128, 0.142, 0.028, 0, 0.026, -0.005, h, 0, 0, 0, 20); break;
    case 'm1': P.dome(0.128, 1.57, 0, 0.03, -0.005, h, 1, 0.95); brim(0.15, 0.028, h); if (h.camo) for (let i = 0; i < 6; i++) P.box(0.012, 0.012, 0.012, Math.sin(i) * 0.09, 0.12 + (i % 3) * 0.012, Math.cos(i) * 0.08, 0x3a4228); break;
    case 'pasgt': P.dome(0.135, 1.62, 0, 0.03, -0.008, h, 1, 0.95); { const g = new THREE.CylinderGeometry(0.135, 0.142, 0.075, 14, 1, true, PI * 0.55, PI * 0.9); g.translate(0, -0.008, -0.008); P.raw(g, h); } P.box(0.16, 0.014, 0.03, 0, 0.03, 0.125, h, -0.3); break;
    case 'mich': P.dome(0.128, 1.5, 0, 0.035, -0.005, h, 1, 0.95); shroud(); break;
    case 'fast': P.dome(0.127, 1.36, 0, 0.04, -0.006, h, 1, 0.95); for (const s of [-1, 1]) P.box(0.012, 0.022, 0.12, s * 0.118, 0.035, 0, DARK, 0, 0, -s * 0.25); P.box(0.07, 0.05, 0.004, 0, 0.155, 0.02, shade(col(h), 0.85), -0.25).round(0.07, 0.05, 0.03, 0.01, 0, 0.07, -0.13, DARK); shroud(); break;
    case 'dome': P.dome(0.132, 1.6, 0, 0.03, -0.005, h, 1, 0.94); break;
    case 'mk6': P.dome(0.132, 1.62, 0, 0.03, -0.006, h, 1, 0.9).box(0.15, 0.012, 0.025, 0, 0.035, 0.122, h, -0.25); break;
    case 'brodie': P.dome(0.12, 1.15, 0, 0.04, 0, h, 1, 1); brim(0.175, 0.088, h); break;
    case 'altyn': P.dome(0.136, 1.95, 0, 0.022, -0.005, h, 1, 0.95).box(0.2, 0.15, 0.016, 0, -0.01, 0.142, 0x3a4436).box(0.13, 0.02, 0.02, 0, 0.02, 0.152, LENS).box(0.21, 0.02, 0.03, 0, 0.068, 0.14, shade(col(h), 0.8)); break;
    case 'protec': P.dome(0.125, 1.42, 0, 0.042, -0.005, h, 1, 0.95); for (let i = -1; i <= 1; i++) P.box(0.012, 0.004, 0.05, i * 0.035, 0.165, 0.02, 0x111111); break;
    case 'boonie': P.cyl(0.1, 0.108, 0.085, 0, 0.11, -0.004, h, 0, 0, 0, 16).cyl(0.11, 0.11, 0.02, 0, 0.08, -0.004, shade(typeof h.color === 'number' ? h.color : 0x666655, 0.8), 0, 0, 0, 16); brim(0.17, 0.068, h); break;
    case 'cap': P.cyl(0.1, 0.104, 0.075, 0, 0.11, -0.006, h, 0, 0, 0, 16).box(0.15, 0.012, 0.085, 0, 0.078, 0.125, h.camo ? h : (h.color2 ?? col(h)), -0.12); if (h.id === 'ballcap') P.box(0.05, 0.035, 0.004, 0, 0.12, 0.1, shade(col(h), 0.8), -0.3); break;
    case 'pilotka': P.box(0.08, 0.05, 0.215, 0, 0.13, 0, col(h)).box(0.09, 0.02, 0.22, 0, 0.11, 0, shade(col(h), 0.85)).box(0.02, 0.02, 0.004, 0, 0.125, 0.11, h.color2!); break;
    case 'ushanka': P.round(0.24, 0.13, 0.25, 0.055, 0, 0.1, -0.005, col(h)).round(0.05, 0.13, 0.13, 0.02, 0.112, -0.005, -0.005, col(h)).round(0.05, 0.13, 0.13, 0.02, -0.112, -0.005, -0.005, col(h)).round(0.22, 0.07, 0.05, 0.02, 0, 0.14, 0.11, shade(col(h), 1.1), 0.2).box(0.024, 0.024, 0.006, 0, 0.14, 0.138, h.color2!); break;
    case 'beret': P.dome(0.12, PI, -0.02, 0.112, 0, h, 1.05, 0.32, 1, 0, -0.22).cyl(0.1, 0.1, 0.022, 0, 0.088, -0.004, shade(col(h), 0.7), 0, 0, 0, 16).box(0.026, 0.03, 0.008, 0.04, 0.1, 0.1, h.color2!); break;
    case 'tanker': P.round(0.215, 0.2, 0.235, 0.08, 0, 0.04, -0.004, col(h)); for (let i = -1; i <= 1; i++) P.round(0.04, 0.03, 0.22, 0.012, i * 0.06, 0.14, -0.004, shade(col(h), 1.15)); P.round(0.04, 0.07, 0.07, 0.015, 0.11, 0, 0, DARK).round(0.04, 0.07, 0.07, 0.015, -0.11, 0, 0, DARK); break;
    case 'beanie': P.dome(0.104, 1.7, 0, 0.04, -0.006, col(h), 1, 1.12).cyl(0.104, 0.104, 0.04, 0, 0.04, -0.006, shade(col(h), 1.12), 0, 0, 0, 16); break;
    case 'headwrap': P.cyl(0.098, 0.098, 0.045, 0, 0.065, -0.006, col(h), 0, 0, 0, 16).box(0.03, 0.03, 0.03, 0, 0.065, -0.11, col(h)).box(0.02, 0.08, 0.006, 0.012, 0.02, -0.12, col(h), 0.2, 0, 0.1); break;
  }
  // eyewear
  const tube = (x: number, y: number, ry = 0) => P.cyl(0.017, 0.017, 0.07, x, y, 0.15, e, H, ry).cyl(0.012, 0.012, 0.072, x, y, 0.15, 0x0b1a10, H, ry);
  const nvgMount = () => P.box(0.025, 0.05, 0.02, 0, 0.065, 0.13, DARK);
  switch (e.shape) {
    case 'shades': for (const s of [-1, 1]) P.box(0.05, 0.032, 0.008, s * 0.037, 0.022, 0.108, col(e)); P.box(0.13, 0.006, 0.008, 0, 0.04, 0.108, e.color2!); break;
    case 'wrap': P.box(0.15, 0.035, 0.01, 0, 0.022, 0.108, col(e)).box(0.006, 0.01, 0.1, 0.092, 0.03, 0.05, DARK).box(0.006, 0.01, 0.1, -0.092, 0.03, 0.05, DARK); break;
    case 'goggles': P.round(0.16, 0.055, 0.03, 0.012, 0, 0.022, 0.108, col(e)).box(0.13, 0.035, 0.01, 0, 0.022, 0.123, GLASS).cyl(0.1, 0.1, 0.018, 0, 0.022, -0.004, col(e), 0, 0, 0, 16); break;
    case 'roundgog': for (const s of [-1, 1]) P.cyl(0.028, 0.028, 0.03, s * 0.04, 0.022, 0.11, col(e), H).cyl(0.022, 0.022, 0.032, s * 0.04, 0.022, 0.11, 0x6a7a70, H); P.cyl(0.1, 0.1, 0.016, 0, 0.022, -0.004, col(e), 0, 0, 0, 16); break;
    case 'mono': nvgMount(); tube(-0.038, 0.022); break;
    case 'bino': nvgMount(); P.box(0.09, 0.025, 0.03, 0, 0.045, 0.14, e); tube(0.038, 0.022); tube(-0.038, 0.022); break;
    case 'quad': nvgMount(); P.box(0.13, 0.03, 0.035, 0, 0.045, 0.14, e); tube(0.022, 0.022); tube(-0.022, 0.022); tube(0.062, 0.025, 0.35); tube(-0.062, 0.025, -0.35); break;
    case 'pvs7': nvgMount(); P.round(0.11, 0.04, 0.06, 0.012, 0, 0.025, 0.13, e).cyl(0.02, 0.022, 0.05, 0, 0.022, 0.18, e, H); break;
  }
  if (L.ears.shape === 'cups') { const c = col(L.ears); P.round(0.045, 0.085, 0.08, 0.02, 0.105, 0, 0, c).round(0.045, 0.085, 0.08, 0.02, -0.105, 0, 0, c).box(0.008, 0.008, 0.09, 0.1, -0.05, 0.06, DARK, 0.3, -0.3).box(0.016, 0.012, 0.016, 0.06, -0.072, 0.1, DARK); }
}

// --- chest (part 1): torso, rig and pack. Front +z; shoulders at y 0.22; half-depth 0.11.
function chest(P: Part, L: Record<string, Item>) {
  const top = { camo: L.top.camo }, v = L.vest, pk = L.pack, vc: Paint = v.camo ? v : col(v);
  P.round(0.39, 0.3, 0.22, 0.08, 0, 0.07, 0, top).round(0.32, 0.26, 0.2, 0.07, 0, -0.1, 0, top).round(0.12, 0.06, 0.13, 0.02, 0, 0.215, 0.01, top);
  if (L.top.camo === 'hoodie') P.round(0.22, 0.12, 0.08, 0.03, 0, 0.2, -0.1, top);
  const pouches = (n: number, y: number, z: number, w: number, h: number, p: Paint) => { const pw = w / n; for (let i = 0; i < n; i++) P.round(pw - 0.012, h, 0.05, 0.012, -w / 2 + pw * (i + 0.5), y, z, p).box(pw - 0.016, 0.02, 0.054, -w / 2 + pw * (i + 0.5), y + h / 2 - 0.012, z, typeof p === 'number' ? shade(p, 0.8) : p); };
  const straps = (p: Paint, w = 0.04) => { for (const s of [-1, 1]) P.box(w, 0.012, 0.26, s * 0.1, 0.225, 0, p).box(w, 0.3, 0.012, s * 0.1, 0.08, 0.112, p).box(w, 0.3, 0.012, s * 0.1, 0.08, -0.112, p); };
  switch (v.shape) {
    case 'chestrig': straps(vc); P.round(0.33, 0.15, 0.05, 0.015, 0, -0.07, 0.125, vc); pouches(v.id === 'lifchik' ? 4 : 3, -0.06, 0.15, 0.31, 0.12, vc); P.box(0.36, 0.03, 0.22, 0, -0.14, 0, WEB); break;
    case 'belt': straps(vc, 0.03); break;
    case 'slab': P.round(0.42, 0.38, 0.27, 0.05, 0, 0.0, 0, vc).box(0.43, 0.01, 0.275, 0, 0.06, 0, DARK).box(0.43, 0.01, 0.275, 0, -0.06, 0, DARK).round(0.24, 0.05, 0.24, 0.02, 0, 0.2, 0, vc); break;
    case 'bulky': P.round(0.44, 0.4, 0.29, 0.06, 0, 0.0, 0, vc).round(0.3, 0.07, 0.27, 0.025, 0, 0.21, -0.005, vc); pouches(3, -0.07, 0.16, 0.3, 0.11, vc); for (const s of [-1, 1]) P.round(0.11, 0.05, 0.16, 0.02, s * 0.2, 0.2, 0, vc, 0, 0, s * 0.35); break;
    case 'carrier': P.round(0.3, 0.3, 0.05, 0.015, 0, 0.02, 0.128, vc).round(0.3, 0.3, 0.05, 0.015, 0, 0.02, -0.128, vc).round(0.41, 0.11, 0.28, 0.03, 0, -0.08, 0, vc); straps(vc, 0.06); pouches(3, -0.04, 0.165, 0.27, 0.12, vc); P.round(0.16, 0.08, 0.04, 0.01, 0, 0.1, 0.16, vc); break;
    case 'webbing': for (const s of [-1, 1]) P.box(0.04, 0.012, 0.26, s * 0.09, 0.225, 0, vc).box(0.04, 0.42, 0.012, s * 0.09, 0.02, 0.112, vc).box(0.04, 0.3, 0.012, s * 0.05, 0.06, -0.112, vc, 0, 0, s * 0.35);
      if (v.id === 'smersh') pouches(2, -0.12, 0.13, 0.22, 0.13, vc); break;
    case 'bandolier': for (const z of [0.115, -0.115]) P.box(0.07, 0.56, 0.015, 0, 0.0, z, vc, 0, 0, 0.72); for (let i = 0; i < 9; i++) { const t = -0.22 + i * 0.055; P.cyl(0.011, 0.011, 0.045, t * 0.66, t * 0.75, 0.126, v.color2!, 0, 0, 0.72); } break;
  }
  const pc: Paint = pk.camo ? pk : col(pk);
  switch (pk.shape) {
    case 'pack': P.round(0.28, 0.32, 0.14, 0.04, 0, 0.03, -0.19, pc).round(0.22, 0.12, 0.05, 0.02, 0, -0.02, -0.27, pc); break;
    case 'ruck': P.round(0.34, 0.46, 0.2, 0.05, 0, 0.06, -0.22, pc).round(0.3, 0.1, 0.18, 0.03, 0, 0.3, -0.2, pc).round(0.2, 0.16, 0.06, 0.02, 0, -0.02, -0.33, pc); P.cyl(0.05, 0.05, 0.36, 0, -0.2, -0.2, 0x3a3e30, 0, 0, H); break;
    case 'bergen': P.round(0.34, 0.5, 0.2, 0.05, 0, 0.08, -0.22, pc).round(0.3, 0.1, 0.18, 0.03, 0, 0.34, -0.2, pc); for (const s of [-1, 1]) P.round(0.09, 0.26, 0.14, 0.03, s * 0.21, 0.02, -0.22, pc); break;
    case 'sack': P.round(0.27, 0.3, 0.17, 0.08, 0, -0.04, -0.2, pc).cyl(0.03, 0.06, 0.06, 0, 0.13, -0.2, pc).box(0.02, 0.3, 0.012, 0.1, 0.04, -0.12, WEB); break;
    case 'radio': P.box(0.25, 0.3, 0.12, 0, 0.0, -0.18, pc).box(0.25, 0.02, 0.122, 0, 0.12, -0.18, DARK); for (let i = 0; i < 3; i++) P.cyl(0.015, 0.015, 0.03, -0.07 + i * 0.05, 0.165, -0.2, DARK); P.cyl(0.004, 0.007, 0.95, 0.09, 0.62, -0.2, 0x1a1a1a, -0.12); break;
    case 'hydra': P.round(0.22, 0.3, 0.06, 0.02, 0, 0.02, -0.14, pc).cyl(0.008, 0.008, 0.3, 0.08, 0.1, 0.02, DARK, 0.4); break;
  }
}
// --- pelvis (part 2): trousers, belt and belt kit.
function pelvis(P: Part, L: Record<string, Item>) {
  const pants = { camo: L.pants.camo }, v = L.vest, vc: Paint = v.camo ? v : col(v);
  P.round(0.33, 0.2, 0.21, 0.06, 0, 0, 0, pants).box(0.345, 0.045, 0.225, 0, 0.075, 0, 0x2a2822).box(0.04, 0.035, 0.01, 0, 0.075, 0.115, 0x8a8a7a);
  if (['belt', 'webbing'].includes(v.shape) || v.id === 'lifchik') {
    P.box(0.36, 0.05, 0.24, 0, 0.07, 0, vc);
    for (const x of [-0.1, 0.1]) P.round(0.08, 0.1, 0.05, 0.012, x, 0.03, 0.13, vc);
    P.cyl(0.05, 0.05, 0.12, -0.17, 0.02, -0.06, shade(col(v), 0.9)).round(0.08, 0.09, 0.06, 0.015, 0.16, 0.03, -0.08, vc);
  }
}
function arm(P: Part, L: Record<string, Item>, upper: boolean, left: boolean) {
  const top = { camo: L.top.camo };
  if (upper) {
    P.round(0.12, 0.3, 0.13, 0.05, 0, 0, 0, top);
    const pt = L.patch; if (left && pt.shape !== 'none') {
      const x = 0.062, y = 0.07, a = col(pt), b = pt.color2!;
      if (pt.shape === 'flag3') P.box(0.006, 0.018, 0.075, x, y + 0.018, 0, a).box(0.006, 0.018, 0.075, x, y, 0, b).box(0.006, 0.018, 0.075, x, y - 0.018, 0, 0xd52b1e);
      else if (pt.shape === 'flagus') { for (let i = 0; i < 5; i++) P.box(0.006, 0.0105, 0.075, x, y + 0.021 - i * 0.0105, 0, i % 2 ? (a === 0xb22234 ? 0xffffff : 0x7a7a66) : a); P.box(0.007, 0.025, 0.032, x, y + 0.012, 0.021, b); }
      else if (pt.shape === 'flaguk') P.box(0.006, 0.05, 0.075, x, y, 0, a).box(0.007, 0.05, 0.016, x, y, 0, 0xffffff).box(0.007, 0.014, 0.075, x, y, 0, 0xffffff).box(0.008, 0.05, 0.008, x, y, 0, b).box(0.008, 0.007, 0.075, x, y, 0, b);
      else P.box(0.006, 0.05, 0.07, x, y, 0, a).box(0.007, 0.02, 0.02, x, y + 0.008, 0.016, b);
    }
  } else {
    P.round(0.1, 0.22, 0.1, 0.04, 0, 0.05, 0, top);
    const g = L.gloves.shape === 'gloves' ? col(L.gloves) : col(L.skin);
    P.round(0.075, 0.13, 0.085, 0.025, 0, -0.11, 0, g);
  }
}
function leg(P: Part, L: Record<string, Item>, upper: boolean) {
  const pants = { camo: L.pants.camo }, b = L.boots;
  if (upper) { P.round(0.165, 0.42, 0.175, 0.06, 0, 0, 0, pants).round(0.07, 0.11, 0.05, 0.015, 0, 0.0, 0.0, pants, 0, H); return; }
  P.round(0.125, 0.4, 0.135, 0.05, 0, 0.02, 0, pants);
  if (b.shape === 'tallboots') P.round(0.14, 0.24, 0.15, 0.04, 0, -0.1, 0.005, col(b));
  else P.round(0.135, 0.1, 0.145, 0.03, 0, -0.15, 0.005, col(b));
  P.round(0.12, 0.12, 0.27, 0.04, 0, -0.17, 0.05, col(b)).box(0.124, 0.025, 0.275, 0, -0.218, 0.05, 0x161412);
  if (b.color2) P.box(0.126, 0.03, 0.12, 0, -0.16, 0.02, b.color2);
}

function colourise(g: THREE.BufferGeometry, c: number) {
  if (g.index) g = g.toNonIndexed();
  const cc = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return [g];
}

/** Geometry for all 11 parts, in the rig's part order (head, chest, pelvis, upper/fore arm L, R, thigh/shin L, R). */
export function dressParts(look: unknown): PartGeo[] {
  const L = resolveLook(look), parts = Array.from({ length: 11 }, () => new Part());
  head(parts[0], L); chest(parts[1], L); pelvis(parts[2], L);
  arm(parts[3], L, true, true); arm(parts[4], L, false, true); arm(parts[5], L, true, false); arm(parts[6], L, false, false);
  leg(parts[7], L, true); leg(parts[8], L, false); leg(parts[9], L, true); leg(parts[10], L, false);
  return parts.map(p => p.build());
}

// --- browser side: camo textures and putting it on meshes.
const texCache = new Map<string, THREE.Texture>(), matCache = new Map<string, THREE.Material>();
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
function camoTexture(id: string) {
  let t = texCache.get(id); if (t) return t;
  const c = camoOf(id)!, S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d')!; let seed = [...id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  g.fillStyle = hex(c.base); g.fillRect(0, 0, S, S);
  const wrap = (f: (dx: number, dy: number) => void) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) f(dx, dy); };
  c.spots.forEach((sp, k) => {
    g.fillStyle = hex(sp);
    if (c.style === 'blot' || c.style === 'brush') for (let i = 0; i < 16 - k * 2; i++) {
      const x = rnd() * S, y = rnd() * S, r = (c.style === 'brush' ? 5 : 8) + rnd() * 10, sx = c.style === 'brush' ? 2.2 : 1 + rnd(), rot = rnd() * PI;
      wrap((dx, dy) => { g.beginPath(); for (let a = 0; a < 7; a++) { const ang = (a / 7) * PI * 2, rr = r * (0.6 + rnd() * 0.6); const px = Math.cos(ang) * rr * sx, py = Math.sin(ang) * rr; g.lineTo(x + dx + px * Math.cos(rot) - py * Math.sin(rot), y + dy + px * Math.sin(rot) + py * Math.cos(rot)); } g.fill(); });
    } else if (c.style === 'digital') for (let i = 0; i < 40 - k * 6; i++) { const x = Math.floor(rnd() * 32) * 4, y = Math.floor(rnd() * 32) * 4; for (let j = 0; j < 5; j++) { const px = (x + Math.floor(rnd() * 4 - 1.5) * 4 + S) % S, py = (y + Math.floor(rnd() * 4 - 1.5) * 4 + S) % S; g.fillRect(px, py, 4, 4); } }
    else if (c.style === 'stripe' || c.style === 'tiger') for (let i = 0; i < 14 - k * 3; i++) { const x = rnd() * S, y = rnd() * S, w = 14 + rnd() * 24, h = c.style === 'tiger' ? 3 + rnd() * 3 : 4 + rnd() * 6; wrap((dx, dy) => { g.beginPath(); g.ellipse(x + dx, y + dy, w / 2, h / 2, (rnd() - 0.5) * 0.3, 0, PI * 2); g.fill(); }); }
    else if (c.style === 'chip' || c.style === 'leaf') for (let i = 0; i < (c.style === 'chip' ? 30 : 60); i++) { const x = rnd() * S, y = rnd() * S, r = c.style === 'chip' ? 2 + rnd() * 4 : 1.5 + rnd() * 3; wrap((dx, dy) => { g.beginPath(); g.ellipse(x + dx, y + dy, r, r * (0.5 + rnd() * 0.5), rnd() * PI, 0, PI * 2); g.fill(); }); }
    else if (c.style === 'telnyashka') for (let y = 0; y < S; y += 16) g.fillRect(0, y, S, 8);
    else if (c.style === 'check') { g.globalAlpha = 0.55; for (let y = 0; y < S; y += 32) g.fillRect(0, y, S, 12); for (let x = 0; x < S; x += 32) g.fillRect(x, 0, 12, S); g.globalAlpha = 1; }
  });
  // a little grime so nothing looks fresh off the shelf
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.08})`; g.fillRect(rnd() * S, rnd() * S, 2, 2); }
  t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(id, t); return t;
}
export function camoMaterial(id: string) {
  let m = matCache.get(id); if (!m) matCache.set(id, m = new THREE.MeshStandardMaterial({ map: camoTexture(id), vertexColors: true, roughness: 0.92 }));
  return m;
}
/** Swap the given part meshes (rig order) into this look. Their own material is kept for the solid parts. */
export function dress(parts: THREE.Mesh[], look: unknown) {
  const geos = dressParts(look);
  parts.forEach((m, i) => {
    m.geometry.dispose(); m.geometry = geos[i].solid;
    for (const c of [...m.children]) if (c.userData.camo) { (c as THREE.Mesh).geometry.dispose(); m.remove(c); }
    for (const { id, geo } of geos[i].camo) { const c = new THREE.Mesh(geo, camoMaterial(id)); c.userData.camo = true; c.castShadow = m.castShadow; c.receiveShadow = true; m.add(c); }
  });
}
