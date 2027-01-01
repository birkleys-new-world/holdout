// Dresses the 11-part player rig (src/sim/rig.ts) in a Look: per part, one vertex-coloured mesh plus one mesh per camouflage.
// Geometry only, so tests can build every item in Node; camo textures are made lazily in the browser.
import * as THREE from 'three';
import { camoOf, resolveLook, type Item } from '../sim/cosmetics.ts';
import { brim as hatBrim, crown, facepiece, HATS, rimOf, skull, SNUG } from './body.ts';
import { backpack, backPanel, beltKit, cargo, carrier, headset, helmetBand, helmetKit, holster, kneePad, magPouch, nightVision, shell, trim } from './armor.ts';
import { Kit } from './geo.ts';
import { worldCamo, worldEyes, worldHead, worldPack, worldPatch } from './worldgear.ts';

export type Paint = number | { camo?: string; color?: number };
export interface PartGeo { solid: THREE.BufferGeometry; camo: { id: string; geo: THREE.BufferGeometry }[] }
const PI = Math.PI, H = PI / 2;

/** Drawing on one part: each call picks the solid kit or the kit for its camo. */
export class Part {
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
  /** Everything `draw` adds, made smaller or larger about a point `y` up the middle. */
  scaled(k: number, y: number, draw: () => void) {
    const kits = () => [this.solid, ...this.camo.values()], had = new Map(kits().map(q => [q, q.parts.length])); draw();
    for (const q of kits()) for (const g of q.parts.slice(had.get(q) ?? 0)) { g.translate(0, -y, 0); g.scale(k, k, k); g.translate(0, y, 0); } return this;
  }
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

/** Helmets, and how close they sit round the skull. */
const HARD = new Set(['ssh40', 'ssh68', 'm1', 'pasgt', 'mich', 'fast', 'dome', 'mk6', 'brodie', 'altyn', 'protec']);
// --- head (part 0). Frame: skull about ±0.09 x, ±0.115 y, ±0.1 z; the face looks down +z; the wearer's left is +x.
export function head(P: Part, L: Record<string, Item>) {
  const skin = col(L.skin), h = L.head, f = L.face, e = L.eyes;
  const hooded = ['balaclava', 'gp5', 's6'].includes(f.shape);
  
  
  // face
  const fp = (c: number) => P.raw(facepiece(), c);
  const eyes = (r: number, glass = GLASS, y = 0.022, x = 0.04) => { for (const s of [-1, 1]) P.cyl(r + 0.008, r + 0.008, 0.02, s * x, y, 0.118, DARK, H).cyl(r, r, 0.022, s * x, y, 0.12, glass, H); };
  const can = (x: number, y: number, z: number, ry: number, r = 0.04, len = 0.06) => P.cyl(r, r * 1.08, len, x, y, z, 0x3c3e3a, H, ry).cyl(r * 0.7, r * 0.7, len + 0.004, x, y, z, 0x2a2c2a, H, ry);
  if (!['stubble', 'beard', 'paint', 'balaclava', 'shemagh', 'bandana', 'skull'].includes(f.shape)) switch (f.shape) {
    case 'stubble': P.round(0.176, 0.075, 0.03, 0.012, 0, -0.07, 0.088, shade(col(f), 1.4)).round(0.186, 0.05, 0.16, 0.02, 0, -0.06, 0.015, shade(col(f), 1.4)); break;
    case 'beard': P.round(0.19, 0.1, 0.13, 0.04, 0, -0.08, 0.045, col(f)).round(0.07, 0.016, 0.02, 0.006, 0, -0.038, 0.103, col(f)).box(0.04, 0.012, 0.01, 0, -0.06, 0.112, shade(skin, 0.6)); break;
    case 'paint': P.box(0.18, 0.03, 0.01, 0, 0.0, 0.101, col(f), 0, 0, 0.25).box(0.18, 0.025, 0.01, 0, -0.045, 0.1, f.color2!, 0, 0, -0.2).box(0.16, 0.02, 0.01, 0, 0.055, 0.1, f.color2!, 0, 0, 0.1); break;
    case 'balaclava': P.round(0.196, 0.24, 0.214, 0.08, 0, -0.005, 0, f).box(0.13, 0.038, 0.012, 0, 0.023, 0.107, skin).box(0.026, 0.014, 0.01, 0.038, 0.025, 0.114, 0x1a1512).box(0.026, 0.014, 0.01, -0.038, 0.025, 0.114, 0x1a1512); break;
    case 'shemagh': P.round(0.2, 0.1, 0.215, 0.04, 0, -0.07, 0.003, col(f)).round(0.25, 0.07, 0.25, 0.03, 0, -0.125, -0.01, col(f));
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) P.box(0.012, 0.012, 0.004, -0.075 + i * 0.03 + (j % 2) * 0.015, -0.1 + j * 0.028, 0.108 - j * 0.002, f.color2!); break;
    case 'bandana': P.round(0.192, 0.085, 0.212, 0.03, 0, -0.065, 0.003, col(f)).box(0.09, 0.06, 0.012, 0, -0.11, 0.1, col(f), -0.2, PI / 4, 0); break;
    case 'skull': P.round(0.192, 0.1, 0.212, 0.035, 0, -0.07, 0.003, col(f)); for (let i = 0; i < 5; i++) P.box(0.014, 0.03, 0.006, -0.04 + i * 0.02, -0.06, 0.109, f.color2!); P.box(0.03, 0.018, 0.006, 0, -0.03, 0.109, f.color2!).box(0.11, 0.01, 0.006, 0, -0.085, 0.109, f.color2!); break;
    case 'gp5': eyes(0.026, 0x9fc6d8); P.cyl(0.026, 0.03, 0.04, 0, -0.06, 0.12, 0x4a4f44, H).cyl(0.045, 0.045, 0.09, 0, -0.1, 0.16, 0x5b6450, H - 0.6); break;
    case 'pmk': fp(col(f)); eyes(0.022); can(0.095, -0.05, 0.05, 1.1); P.box(0.05, 0.04, 0.03, 0, -0.06, 0.12, DARK); break;
    case 'm17': fp(col(f)); eyes(0.028); P.round(0.05, 0.07, 0.05, 0.02, 0.07, -0.05, 0.09, DARK).round(0.05, 0.07, 0.05, 0.02, -0.07, -0.05, 0.09, DARK).box(0.04, 0.035, 0.03, 0, -0.065, 0.12, DARK); break;
    case 'm50': fp(col(f)); P.box(0.13, 0.055, 0.012, 0, 0.022, 0.118, GLASS).box(0.03, 0.03, 0.03, 0, -0.06, 0.12, DARK); can(0.095, -0.055, 0.06, 1.25, 0.035, 0.05); can(-0.095, -0.055, 0.06, -1.25, 0.035, 0.05); break;
    case 's10': fp(col(f)); eyes(0.024); can(0.09, -0.06, 0.07, 0.9); P.box(0.04, 0.04, 0.03, 0, -0.06, 0.12, DARK); break;
    case 's6': fp(col(f)); eyes(0.024, 0x6a7e88); can(0.09, -0.06, 0.07, 0.9); break;
  }
  // headgear
  const brim = (r: number, y: number, p: Paint) => P.cyl(r, r, 0.012, 0, y, 0, p, 0, 0, 0, 20);
  // soft hats follow the skull from their rim (HATS, body.ts) up; hair is pressed flat under the same line
  const rim = rimOf(h.shape)!, out = hooded ? 0.004 : 0, soft = (off: number, p: Paint, more?: (a: number, y: number) => number) => P.raw(crown(rim, (a, y) => off + out + (more?.(a, y) ?? 0)), p);
  const band = (off: number, high: number, p: Paint) => P.raw(crown(rim, () => off + out, { high }), p);
  /** Something small pinned to the front or back of a hat, `up` from the rim. */
  const pin = (a: number, up: number, off: number, w: number, hi: number, d: number, p: Paint, rx = 0) => { const at = skull(a, rim(a) + up, off + out); return P.box(w, hi, d, at[0], at[1], at[2], p, rx, a); };
  const hard = HARD.has(h.shape), hat = () => { switch (h.shape) {
    case 'ssh40': P.raw(shell({ ...HATS.ssh40, flare: 0.012 }), h); break;
    case 'ssh68': P.raw(shell({ ...HATS.ssh68, flare: 0.024, r: 0.126 }), h); break;
    case 'm1': P.dome(0.126, 1.57, 0, 0.046, -0.005, h, 1, 0.92); brim(0.15, 0.046, h); if (h.camo) for (let i = 0; i < 6; i++) P.box(0.012, 0.012, 0.012, Math.sin(i) * 0.09, 0.12 + (i % 3) * 0.012, Math.cos(i) * 0.08, 0x3a4228); break;
    case 'pasgt': P.raw(shell({ ...HATS.pasgt, r: 0.133, tall: 0.122, flare: 0.014 }), h).raw(helmetBand(), shade(trim(h), 0.8)); break;
    case 'mich': P.raw(shell({ ...HATS.mich, r: 0.132 }), h); helmetKit(P, h, false, f.shape === 'beard'); break;
    case 'fast': P.raw(shell({ ...HATS.fast, r: 0.132 }), h); helmetKit(P, h, true, f.shape === 'beard'); break;
    case 'dome': P.raw(shell({ ...HATS.dome, r: 0.13 }), h).raw(helmetBand(), shade(trim(h), 0.8)); break;
    case 'mk6': P.raw(shell({ ...HATS.mk6, r: 0.132, tall: 0.124, flare: 0.008 }), h).raw(helmetBand(), shade(trim(h), 0.8)); break;
    case 'brodie': P.dome(0.12, 1.15, 0, 0.025, 0, h, 1, 1); brim(0.17, 0.073, h); break;
    case 'altyn': P.dome(0.136, 1.95, 0, 0.022, -0.005, h, 1, 0.95).box(0.2, 0.15, 0.016, 0, -0.01, 0.142, 0x3a4436).box(0.13, 0.02, 0.02, 0, 0.02, 0.152, LENS).box(0.21, 0.02, 0.03, 0, 0.068, 0.14, shade(col(h), 0.8)); break;
    case 'protec': P.dome(0.112, 1.7, 0, 0.055, -0.004, h, 1, 0.95); for (let i = -1; i <= 1; i++) P.box(0.012, 0.004, 0.05, i * 0.035, 0.16, 0.02, 0x111111); break;
    case 'boonie': { soft(0.011, h, (_a, y) => 0.005 * Math.max(0, y - 0.07) / 0.05); band(0.0125, 0.02, shade(typeof h.color === 'number' ? h.color : 0x666655, 0.8)); for (const g of hatBrim(rim, 0.01 + out, 0.048, 0.014)) P.raw(g, h); break; }
    case 'cap': soft(0.0095, h, (a, y) => 0.009 * Math.max(0, Math.cos(a)) * Math.min(1, Math.max(0, y - 0.065) / 0.03)); pin(0, 0.002, 0.045, 0.125, 0.01, 0.08, h.camo ? h : (h.color2 ?? col(h)), 0.04); if (h.id === 'ballcap') pin(0, 0.028, 0.014, 0.048, 0.03, 0.004, shade(col(h), 0.8), -0.4); break;
    case 'pilotka': soft(0.0095, col(h)); P.round(0.07, 0.045, 0.2, 0.018, 0, 0.122 + out, -0.004, col(h)); band(0.012, 0.016, shade(col(h), 0.85)); pin(0, 0.012, 0.016, 0.018, 0.018, 0.004, h.color2!); break;
    case 'ushanka': soft(0.018, col(h), (_a, y) => 0.012 * Math.max(0, Math.min(1, (y - 0.04) / 0.04))); pin(0, 0.03, 0.035, 0.15, 0.052, 0.026, shade(col(h), 1.12), -0.15); pin(0, 0.03, 0.05, 0.022, 0.022, 0.006, h.color2!, -0.15); break;
    case 'beret': soft(0.0095, col(h), (a, y) => 0.024 * Math.max(0, Math.min(1, (y - rim(a)) / 0.03)) * Math.max(0, Math.min(1, (0.12 - y) / 0.035)) * Math.max(0, 0.45 - Math.sin(a))); band(0.012, 0.014, shade(col(h), 0.6)); pin(0.5, 0.022, 0.018, 0.022, 0.028, 0.006, h.color2!); break;
    case 'tanker': soft(0.016, col(h)); for (let i = -1; i <= 1; i++) P.round(0.032, 0.026, 0.19, 0.012, i * 0.048, 0.136 - Math.abs(i) * 0.016, -0.008, shade(col(h), 1.15)); for (const s of [-1, 1]) P.round(0.03, 0.07, 0.066, 0.014, s * 0.104, -0.002, -0.004, DARK); break;
    case 'beanie': soft(0.0095, col(h), (_a, y) => 0.01 * Math.max(0, y - 0.07) / 0.05); band(0.0135, 0.032, shade(col(h), 1.12)); break;
    case 'headwrap': soft(0.0095, col(h)); pin(Math.PI, 0.012, 0.018, 0.03, 0.028, 0.026, col(h)); pin(Math.PI - 0.15, -0.026, 0.026, 0.022, 0.075, 0.006, col(h), 0.2); break;
    default: if (HATS[h.shape] && h.shape !== 'spectra') soft(0.0075, h.camo ? h : shade(h.shape === 'foxhat' ? h.color2! : col(h), 0.85)); worldHead(P, h); // a fitted lining, so no scalp shows under the brim
  } };
  if (hard) P.scaled(SNUG, 0.035, hat); else hat();
  // eyewear
  // night vision swings up out of the way on a helmet that has the mount for it
  const mount = h.shape === 'fast' || h.shape === 'mich', nv = (...tubes: number[]) => { const put = () => nightVision(P, col(e), tubes, mount); if (mount) P.scaled(SNUG, 0.035, put); else put(); };
  switch (e.shape) {
    case 'shades': for (const s of [-1, 1]) P.box(0.05, 0.032, 0.008, s * 0.037, 0.022, 0.108, col(e)); P.box(0.13, 0.006, 0.008, 0, 0.04, 0.108, e.color2!); break;
    case 'wrap': P.box(0.15, 0.035, 0.01, 0, 0.022, 0.108, col(e)).box(0.006, 0.01, 0.1, 0.092, 0.03, 0.05, DARK).box(0.006, 0.01, 0.1, -0.092, 0.03, 0.05, DARK); break;
    case 'goggles': P.round(0.16, 0.055, 0.03, 0.012, 0, 0.022, 0.108, col(e)).box(0.13, 0.035, 0.01, 0, 0.022, 0.123, GLASS).cyl(0.1, 0.1, 0.018, 0, 0.022, -0.004, col(e), 0, 0, 0, 16); break;
    case 'roundgog': for (const s of [-1, 1]) P.cyl(0.028, 0.028, 0.03, s * 0.04, 0.022, 0.11, col(e), H).cyl(0.022, 0.022, 0.032, s * 0.04, 0.022, 0.11, 0x6a7a70, H); P.cyl(0.1, 0.1, 0.016, 0, 0.022, -0.004, col(e), 0, 0, 0, 16); break;
    case 'mono': nv(-0.036); break;
    case 'bino': nv(-0.034, 0.034); break;
    case 'quad': nv(-0.066, -0.024, 0.024, 0.066); break;
    case 'pvs7': P.round(0.11, 0.04, 0.06, 0.012, 0, 0.025, 0.13, e).cyl(0.02, 0.022, 0.05, 0, 0.022, 0.18, e, H); break;
    default: worldEyes(P, e);
  }
  if (L.ears.shape === 'cups') headset(P, col(L.ears), h.shape === 'fast' || h.shape === 'tanker' || h.shape === 'ushanka' ? 0.117 : h.shape === 'none' ? 0.1 : hard && h.shape !== 'mich' ? 0.088 : 0.109);
}

/** What is strapped on over the clothes. heft: how much armour is really there, 0 a bare carrier .. 1 thick plates. */
export interface Worn { heft: number; label?: boolean; pack: number | null }
// --- chest: rig and pack. Front +z; shoulders at y 0.2; half-depth 0.11.
export function chest(P: Part, L: Record<string, Item>, w: Worn) {
  const v = L.vest, pk = L.pack, vc: Paint = v.camo ? v : col(v), full = w.heft > 0.5;
  const pouches = (n: number, y: number, z: number, wide: number, h: number, p: Paint) => { const pw = wide / n; for (let i = 0; i < n; i++) { const x = -wide / 2 + pw * (i + 0.5); magPouch(P, x, y, z - 1.1 * x * x, x * 1.5, p, pw - 0.008, h); } };
  switch (v.shape) {
    case 'chestrig': pouches(v.id === 'lifchik' ? 4 : 3, -0.06, 0.128, 0.3, 0.12, vc); break;
    case 'slab': if (w.label) carrier(P, vc, { heft: 0.1, mags: 0, label: 'police' }); else carrier(P, vc, { heft: w.heft * 0.8, mags: 3 }); break;
    case 'bulky': carrier(P, vc, { heft: 0.3 + w.heft * 0.7, mags: 3, radio: true, admin: true, frags: full, guards: true }); if (full && w.pack === null && pk.shape === 'none') backPanel(P, vc, 1); break;
    case 'carrier': carrier(P, vc, { heft: w.heft, mags: 3, radio: true, admin: full, frags: full, guards: w.heft > 0.9 }); if (full && w.pack === null && pk.shape === 'none') backPanel(P, vc, w.heft); break;
    case 'webbing': if (v.id === 'smersh') pouches(2, -0.12, 0.118, 0.2, 0.13, vc); break;
    case 'bandolier': for (const z of [0.115, -0.115]) P.box(0.07, 0.56, 0.015, 0, 0.0, z, vc, 0, 0, 0.72); for (let i = 0; i < 9; i++) { const t = -0.22 + i * 0.055; P.cyl(0.011, 0.011, 0.045, t * 0.66, t * 0.75, 0.126, v.color2!, 0, 0, 0.72); } break;
  }
  const pc: Paint = pk.camo ? pk : col(pk), off = ['carrier', 'bulky', 'slab'].includes(v.shape) ? 0.02 + w.heft * 0.035 : 0;
  if (w.pack !== null) { backpack(P, pk.shape === 'none' || pk.shape === 'radio' ? [0x8a3038, 0x3a5f6e, 0x565c3e][w.pack] : pc, w.pack, off); return; }
  switch (pk.shape) {
    case 'pack': backpack(P, pc, 0.4, off); break;
    case 'ruck': backpack(P, pc, 1.5, off); break;
    case 'bergen': backpack(P, pc, 2, off); break;
    case 'sack': P.round(0.27, 0.3, 0.17, 0.08, 0, -0.04, -0.2 - off, pc).cyl(0.03, 0.06, 0.06, 0, 0.13, -0.2 - off, pc).box(0.02, 0.3, 0.012, 0.1, 0.04, -0.12 - off, WEB); break;
    case 'radio': P.box(0.25, 0.3, 0.12, 0, 0.0, -0.18 - off, pc).box(0.25, 0.02, 0.122, 0, 0.12, -0.18 - off, DARK); for (let i = 0; i < 3; i++) P.cyl(0.015, 0.015, 0.03, -0.07 + i * 0.05, 0.165, -0.2 - off, DARK); P.cyl(0.004, 0.007, 0.95, 0.09, 0.62, -0.2 - off, 0x1a1a1a, -0.12); break;
    case 'hydra': P.round(0.22, 0.3, 0.06, 0.02, 0, 0.02, -0.14 - off, pc).cyl(0.008, 0.008, 0.3, 0.08, 0.1, 0.02, DARK, 0.4); break;
    default: worldPack(P, pk, off);
  }
}
/** Wearing armour, they carry the rest of a fighting kit too: padded belt, thigh rig, knee pads. */
export const fighting = (L: Record<string, Item>) => ['carrier', 'bulky'].includes(L.vest.shape);
// --- pelvis: belt kit.
export function pelvis(P: Part, L: Record<string, Item>) {
  const v = L.vest, vc: Paint = v.camo ? v : col(v);
  if (fighting(L)) beltKit(P, vc, true); else if (v.shape === 'slab' || v.shape === 'chestrig' && v.id !== 'lifchik') beltKit(P, vc, false);
  if (['belt', 'webbing'].includes(v.shape) || v.id === 'lifchik') {
    for (const x of [-0.1, 0.1]) P.round(0.08, 0.1, 0.05, 0.012, x, 0.03, 0.13, vc);
    P.cyl(0.05, 0.05, 0.12, -0.17, 0.02, -0.06, shade(col(v), 0.9)).round(0.08, 0.09, 0.06, 0.015, 0.16, 0.03, -0.08, vc);
  }
}
// --- legs: pockets, the thigh rig, knee pads.
const CIVVY = ['denim', 'track', 'jeans'];
export function thigh(P: Part, L: Record<string, Item>, left: boolean, w: number) { const p: Paint = { camo: L.pants.camo }; if (CIVVY.includes(L.pants.id)) return; if (left || !fighting(L)) cargo(P, p, left ? 1 : -1, w); else holster(P, L.vest.camo ? L.vest : col(L.vest), w); }
export function shin(P: Part, L: Record<string, Item>, w: number) { if (fighting(L) && !CIVVY.includes(L.pants.id)) kneePad(P, trim(L.vest.camo ? L.vest : col(L.vest), 1), w); }
// --- upper arm: the patch.
export function arm(P: Part, L: Record<string, Item>) {
  const pt = L.patch; if (pt.shape === 'none') return;
  if (worldPatch(P, L)) return;
  const x = 0.068, y = 0.05, a = col(pt), b = pt.color2!;
  if (pt.shape === 'flag3') P.box(0.006, 0.018, 0.075, x, y + 0.018, 0, a).box(0.006, 0.018, 0.075, x, y, 0, b).box(0.006, 0.018, 0.075, x, y - 0.018, 0, 0xd52b1e);
  else if (pt.shape === 'flagus') { for (let i = 0; i < 5; i++) P.box(0.006, 0.0105, 0.075, x, y + 0.021 - i * 0.0105, 0, i % 2 ? (a === 0xb22234 ? 0xffffff : 0x7a7a66) : a); P.box(0.007, 0.025, 0.032, x, y + 0.012, 0.021, b); }
  else if (pt.shape === 'flaguk') P.box(0.006, 0.05, 0.075, x, y, 0, a).box(0.007, 0.05, 0.016, x, y, 0, 0xffffff).box(0.007, 0.014, 0.075, x, y, 0, 0xffffff).box(0.008, 0.05, 0.008, x, y, 0, b).box(0.008, 0.007, 0.075, x, y, 0, b);
  else P.box(0.006, 0.05, 0.07, x, y, 0, a).box(0.007, 0.02, 0.02, x, y + 0.008, 0.016, b);
}

function colourise(g: THREE.BufferGeometry, c: number) {
  if (g.index) g = g.toNonIndexed();
  const cc = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3), s = g.attributes.shade; // `shade`: darker corners
  for (let i = 0; i < n; i++) { const k = s ? s.getX(i) : 1; a.set([cc.r * k, cc.g * k, cc.b * k], i * 3); }
  g.deleteAttribute('shade'); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return [g];
}

// --- browser side: camo textures and putting it on meshes.
const texCache = new Map<string, THREE.Texture>();
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
export function camoTexture(id: string) {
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
    else if (c.style === 'splinter' || c.style === 'fleck') worldCamo(g, c.style, k, rnd, S);
  });
  // a little grime so nothing looks fresh off the shelf
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.08})`; g.fillRect(rnd() * S, rnd() * S, 2, 2); }
  t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(id, t); return t;
}
