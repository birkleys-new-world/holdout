// The human body, drawn as one smooth surface that bends with the skeleton (src/sim/rig.ts) instead of a box per part.
// Everything is modelled standing at rest, arms hanging, and each corner says which bones carry it. Geometry only, so tests can build it in Node.
import * as THREE from 'three';
import { JOINTS, LEG, STAND, P, Pose, setJoint, setRoot } from '../sim/rig.ts';

/** The skeleton's own parts come first (same numbers as P); hands, feet and toes hang off those, only for show. */
export const B = { ...P, handL: 11, handR: 12, footL: 13, footR: 14, toeL: 15, toeR: 16 };
export const BONES = 17;
/** What each extra bone hangs from. */
export const PARENT: Record<number, number> = { [B.handL]: P.farmL, [B.handR]: P.farmR, [B.footL]: P.shinL, [B.footR]: P.shinR, [B.toeL]: B.footL, [B.toeR]: B.footR };
/** Where every bone sits at rest. Parts are held by their middle, extras by their joint. */
export const REST: THREE.Vector3[] = (() => {
  const p = new Pose(); setRoot(p, 0, STAND, 0, 0, 0); for (const [c] of JOINTS) setJoint(p, c, 0, 0, 0, 1);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  return [...p.p.map(q => q.clone()), v(0.235, 0.953, 0), v(-0.235, 0.953, 0), v(0.095, LEG.ankle, 0), v(-0.095, LEG.ankle, 0), v(0.095, 0.028, 0.1), v(-0.095, 0.028, 0.1)];
})();
/** The joint each skeleton part turns about, at rest: where a stump closes when the part is gone. */
export const HINGE: THREE.Vector3[] = REST.map((r, i) => { const j = JOINTS.find(j => j[0] === i); return j ? r.clone().sub(new THREE.Vector3(...j[3])) : r.clone(); });

/** What a surface is made of. Players paint each one with cloth or camouflage; the dead look it up by number. */
export const Z = { top: 0, skin: 1, pants: 2, shoes: 3, hair: 4, own: 5 };
export type Zone = keyof typeof Z;
/** Extras a zombie may or may not have: bit numbers, 0 is always there. */
export const OPT = { short: 1, long: 2, fringe: 3, cap: 4, apron: 5, helm: 6, plate: 7, skirt: 8, hood: 9, jacket: 10, tie: 11 };

export interface Build { sh: number; chest: number; waist: number; hip: number; limb: number; bust: number }
export const BUILDS: Record<string, Build> = {
  average: { sh: 1, chest: 1, waist: 1, hip: 1, limb: 1, bust: 0 }, slim: { sh: 0.95, chest: 0.93, waist: 0.88, hip: 0.94, limb: 0.88, bust: 0 },
  strong: { sh: 1.05, chest: 1.13, waist: 1.02, hip: 1.03, limb: 1.2, bust: 0 }, heavy: { sh: 1.03, chest: 1.1, waist: 1.42, hip: 1.18, limb: 1.18, bust: 0 },
  female: { sh: 0.88, chest: 0.88, waist: 0.76, hip: 1.05, limb: 0.86, bust: 1 },
};

const PI = Math.PI, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), sm = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bump = (x: number, y: number, sx: number, sy: number) => Math.exp(-(x * x) / (2 * sx * sx) - (y * y) / (2 * sy * sy));
/** Smooth curve through [at, value] pairs. */
function curve(k: [number, number][]) {
  return (t: number) => {
    if (t <= k[0][0]) return k[0][1]; const n = k.length - 1; if (t >= k[n][0]) return k[n][1];
    let i = 0; while (t > k[i + 1][0]) i++;
    const [t0, a] = k[i], [t1, b] = k[i + 1], h = t1 - t0, m0 = i ? (b - k[i - 1][1]) / (t1 - k[i - 1][0]) : (b - a) / h, m1 = i + 2 <= n ? (k[i + 2][1] - a) / (k[i + 2][0] - t0) : (b - a) / h, u = (t - t0) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * b + (u3 - u2) * h * m1;
  };
}

/** One slice of a limb: its middle, half width, half depth forward and back, and who carries it (w = how much of it bone b takes). */
export interface Ring { x: number; y: number; z: number; w: number; f: number; b: number; bone: [number, number, number]; along?: number }
interface Skin { zone: Zone; color?: number; opt?: number }
type Shape = (a: number, t: number, r: Ring) => number;

/** Clothes are cut to a pattern of a stockier person: heights on the pattern, and where they come on the skeleton. Arms hang, so they have their own. */
const CUT = curve([[0, 0], [0.045, 0.03], [0.12, 0.1], [0.46, 0.49], [0.87, 0.93], [1.05, 1.085], [1.51, 1.525], [1.6, 1.61], [2, 2.01]]), ARM = curve([[0.6, 0.613], [0.94, 0.953], [1.165, 1.18], [1.45, 1.465], [1.6, 1.61]]);
const isArm = (b: number) => b >= P.uarmL && b <= P.farmR || b === B.handL || b === B.handR;
/** From the pattern to the skeleton. The head is modelled in place. */
const fit = (y: number, b: [number, number, number]) => { const f = (b: number) => b === P.head ? y : isArm(b) ? ARM(y) : CUT(y); return f(b[0]) * (1 - b[2]) + f(b[1]) * b[2]; };

/** Collects surface: positions, normals, colours, bones. */
export class Sculpt {
  pos: number[] = []; nor: number[] = []; col: number[] = []; bone: number[] = []; info: number[] = []; idx: number[] = [];
  private c = new THREE.Color();
  get count() { return this.pos.length / 3; }
  /** A tube through rings. Around it, angle 0 is forward and a quarter turn is the wearer's left. `shape` pushes the surface out. */
  tube(rings: Ring[], seg: number, s: Skin, o: { shape?: Shape; ends?: [boolean, boolean]; up?: [number, number, number]; exp?: number; /** width and depth the other way about */ swap?: boolean; /** darker in the valleys, by how deep they are */ deep?: number; paint?: (a: number, t: number, r: Ring) => number } = {}) {
    const start = this.count, n = rings.length, up = new THREE.Vector3(...(o.up ?? [0, 0, 1])), T = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), e = 2 / (o.exp ?? 2.25);
    const at = (i: number) => rings[clamp(i, 0, n - 1)];
    rings.forEach((r, i) => {
      const a = at(i - 1), b = at(i + 1); T.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize(); U.crossVectors(up, T).normalize(); V.crossVectors(T, U);
      if (T.y > 0 || (Math.abs(T.y) < 1e-4 && T.z > 0)) { /* rising */ } else { /* falling: the same way round */ }
      for (let j = 0; j <= seg; j++) {
        const g = j / seg * PI * 2, sn = Math.sin(g), cs = Math.cos(g), k = o.shape ? o.shape(g, i / (n - 1), r) : 0;
        const su = Math.sign(sn) * Math.pow(Math.abs(sn), e), cu = Math.sign(cs) * Math.pow(Math.abs(cs), e), u = su * ((o.swap ? r.f : r.w) + k), v = cu * ((o.swap ? r.w : cs > 0 ? r.f : r.b) + k);
        this.vert(r.x + U.x * u + V.x * v, r.y + U.y * u + V.y * v, r.z + U.z * u + V.z * v, r.bone, s, r.along ?? 0, o.paint?.(g, i / (n - 1), r), o.deep ? 1 + clamp(k * o.deep, -0.42, 0.1) : 1);
      }
    });
    const w = seg + 1; for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = start + i * w + j, b = a + 1, c = a + w, d = c + 1; this.idx.push(a, b, c, b, d, c); }
    const cap = (i: number, last: boolean) => { const r = rings[i], k = this.count; this.vert(r.x, r.y, r.z, r.bone, s, r.along ?? 0, o.paint?.(0, i / (n - 1), r)); for (let j = 0; j < seg; j++) { const a = start + i * w + j; if (last) this.idx.push(a, a + 1, k); else this.idx.push(a + 1, a, k); } };
    if (o.ends?.[0] ?? true) cap(0, false); if (o.ends?.[1] ?? true) cap(n - 1, true);
    this.smooth(start, seg, n); return this;
  }
  private vert(x: number, y: number, z: number, b: [number, number, number], s: Skin, along: number, own?: number, dark = 1) {
    this.pos.push(x, fit(y, b), z); this.nor.push(0, 0, 0); this.c.set(own ?? s.color ?? 0xffffff).multiplyScalar(dark); this.col.push(this.c.r, this.c.g, this.c.b); this.bone.push(...b); this.info.push(Z[s.zone], along, s.opt ?? 0);
  }
  /** Normals over what was just added, joined up across the seam; turned outward if the tube ran the other way. */
  private smooth(start: number, seg: number, rings: number) {
    const A = new THREE.Vector3(), Bv = new THREE.Vector3(), C = new THREE.Vector3(), p = (i: number, o: THREE.Vector3) => o.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
    let from = this.idx.length; while (from > 0 && this.idx[from - 1] >= start) from--; from -= from % 3;
    // which way is out: the signed volume says
    const mid = new THREE.Vector3(); for (let i = start; i < this.count; i++) mid.add(p(i, A)); mid.divideScalar(this.count - start);
    let vol = 0; for (let i = from; i < this.idx.length; i += 3) { p(this.idx[i], A).sub(mid); p(this.idx[i + 1], Bv).sub(mid); p(this.idx[i + 2], C).sub(mid); vol += A.dot(Bv.cross(C)); }
    if (vol < 0) for (let i = from; i < this.idx.length; i += 3) { const t = this.idx[i]; this.idx[i] = this.idx[i + 1]; this.idx[i + 1] = t; }
    for (let i = from; i < this.idx.length; i += 3) { const [a, b, c] = [this.idx[i], this.idx[i + 1], this.idx[i + 2]]; p(a, A); p(b, Bv); p(c, C); Bv.sub(A); C.sub(A); Bv.cross(C); for (const q of [a, b, c]) { this.nor[q * 3] += Bv.x; this.nor[q * 3 + 1] += Bv.y; this.nor[q * 3 + 2] += Bv.z; } }
    if (seg) for (let i = 0; i < rings; i++) { const a = (start + i * (seg + 1)) * 3, b = a + seg * 3; for (let k = 0; k < 3; k++) this.nor[a + k] = this.nor[b + k] = this.nor[a + k] + this.nor[b + k]; }
    for (let i = start; i < this.count; i++) { A.set(this.nor[i * 3], this.nor[i * 3 + 1], this.nor[i * 3 + 2]).normalize(); this.nor[i * 3] = A.x; this.nor[i * 3 + 1] = A.y; this.nor[i * 3 + 2] = A.z; }
  }
  /** A stiff piece of kit in one bone's own frame, with its own colours. */
  rigid(g: THREE.BufferGeometry, bone: number, s: Skin) {
    const start = this.count, p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, r = REST[bone];
    for (let i = 0; i < p.count; i++) { this.pos.push(p.getX(i) + r.x, p.getY(i) + r.y, p.getZ(i) + r.z); this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); if (c) this.col.push(c.getX(i), c.getY(i), c.getZ(i)); else { this.c.set(s.color ?? 0xffffff); this.col.push(this.c.r, this.c.g, this.c.b); } this.bone.push(bone, bone, 0); this.info.push(Z[s.zone], 0, s.opt ?? 0); this.idx.push(start + i); }
    return this;
  }
  /** Skeletons for three.js (`skinIndex`, `skinWeight`), plus `aBone` and `aInfo` for the crowd's own shader. */
  build() {
    const g = new THREE.BufferGeometry(), n = this.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = this.bone[i * 3]; si[i * 4 + 1] = this.bone[i * 3 + 1]; sw[i * 4] = 1 - this.bone[i * 3 + 2]; sw[i * 4 + 1] = this.bone[i * 3 + 2]; }
    const f = (a: number[], k: number) => new THREE.BufferAttribute(new Float32Array(a), k);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('color', f(this.col, 3)); g.setAttribute('aBone', f(this.bone, 3)); g.setAttribute('aInfo', f(this.info, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(this.idx); return g;
  }
}

/** Rings between keys [x, y, z, half width, half depth forward, back, bone a, bone b, share of b, along], `n` of them, smoothly. */
type Key = [x: number, y: number, z: number, w: number, f: number, b: number, a: number, c: number, s: number, along?: number];
function rings(keys: Key[], n: number, side = 1): Ring[] {
  const m = keys.length - 1, d = [0]; for (let i = 1; i <= m; i++) d.push(d[i - 1] + Math.hypot(keys[i][0] - keys[i - 1][0], keys[i][1] - keys[i - 1][1], keys[i][2] - keys[i - 1][2]) + 0.004);
  const c = [0, 1, 2, 3, 4, 5].map(j => curve(keys.map((k, i) => [d[i], k[j] as number])));
  return Array.from({ length: n }, (_, i) => {
    const t = d[m] * i / (n - 1); let k = 0; while (k < m - 1 && t > d[k + 1]) k++; const a = keys[k], b = keys[k + 1], u = clamp((t - d[k]) / (d[k + 1] - d[k]), 0, 1);
    // who carries it: blend from this key's pair to the next's, whichever two weigh most
    const w = new Map<number, number>(); for (const [q, f] of [[a, 1 - u], [b, u]] as const) { w.set(q[6], (w.get(q[6]) ?? 0) + f * (1 - q[8])); w.set(q[7], (w.get(q[7]) ?? 0) + f * q[8]); }
    const top = [...w].sort((p, q) => q[1] - p[1]).slice(0, 2), s = top.reduce((p, q) => p + q[1], 0);
    return { x: c[0](t) * side, y: c[1](t), z: c[2](t), w: Math.max(0.002, c[3](t)), f: Math.max(0.002, c[4](t)), b: Math.max(0.002, c[5](t)), bone: [top[0][0], top[1]?.[0] ?? top[0][0], (top[1]?.[1] ?? 0) / s], along: (a[9] ?? 0) + ((b[9] ?? 0) - (a[9] ?? 0)) * u };
  });
}
/** Creases in cloth: folds with soft tops and sharp valleys, slanting round the limb, strongest where `env` says. */
const fold = (x: number) => 1 - 2 * Math.pow(1 - Math.abs(Math.sin(x / 2)), 1.6);
const creases = (amp: number, k: number, seed: number, env: (r: Ring) => number): Shape => (a, _t, r) => amp * env(r) * (fold(r.y * k + Math.sin(a + seed) * 2.6 + seed) * 0.6 + fold(r.y * k * 1.7 - Math.sin(a * 2 + seed) * 1.8 + seed * 3) * 0.4 - 0.3);
const near = (y: number, at: number, r: number) => Math.exp(-((y - at) * (y - at)) / (2 * r * r));

/** How finely to model: 1 up close, about 0.6 for a crowd. */
export interface Detail { q: number }

export function torso(S: Sculpt, b: Build, D: Detail, skin: Skin, o: { swell?: number; from?: number; to?: number; opt?: number; short?: boolean } = {}) {
  const g = o.swell ?? 0, c = P.chest, p = P.pelvis, h = P.head, w = b.waist, k = b.chest, big = (w - 1) * 0.12, belly = Math.max(0, big);
  const all: Key[] = [
    [0, 0.935, 0, 0.172 * b.hip, 0.112 * b.hip + belly * 0.6, 0.112 * b.hip, p, c, 0], [0, 1.0, 0, 0.168 * b.hip, 0.11 + belly, 0.106 * b.hip, p, c, 0.12], [0, 1.08, 0, 0.158 * w, 0.106 + belly * 1.4, 0.1, p, c, 0.55], [0, 1.16, 0, 0.162 * (w * 0.6 + k * 0.4), 0.108 + belly * 1.2, 0.1, p, c, 0.92],
    [0, 1.26, 0, 0.178 * k, 0.113 * k + belly * 0.5 + b.bust * 0.03, 0.108 * k, c, c, 0], [0, 1.35, 0, 0.188 * k, 0.11 * k + b.bust * 0.022, 0.115 * k, c, c, 0], [0, 1.415, 0, 0.192 * b.sh, 0.1 * k, 0.112 * k, c, c, 0], [0, 1.458, 0, 0.184 * b.sh, 0.082, 0.1, c, c, 0], [0, 1.492, -0.004, 0.13 * b.sh, 0.066, 0.08, c, h, 0.05], [0, 1.528, -0.006, 0.073, 0.062, 0.064, c, h, 0.15],
  ];
  const keys = all.filter(q => q[1] >= (o.from ?? 0) && q[1] <= (o.to ?? 9)).map(q => { const r = [...q] as Key; r[3] += g; r[4] += g; r[5] += g; return r; });
  const crease = creases(0.008, 46, 1, r => near(r.y, 1.05, 0.08) + 0.4 * near(r.y, 1.42, 0.05));
  S.tube(rings(keys, Math.round(30 * D.q)), Math.round(26 * D.q), { ...skin, opt: o.opt ?? skin.opt }, { exp: 2.5, deep: 45, shape: (a, t, r) => crease(a, t, r) + (g ? 0 : -0.006 * near(r.y, 1.3, 0.1) * Math.exp(-Math.pow(wrapA(a - PI) / 0.18, 2)) - (b.bust ? 0.008 * near(r.y, 1.3, 0.05) * Math.exp(-Math.pow(wrapA(a) / 0.2, 2)) : 0)) });
}
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function sleeve(S: Sculpt, b: Build, D: Detail, side: 1 | -1, skin: Skin, o: { to?: number; swell?: number; opt?: number; /** baggy, 0..1 */ loose?: number } = {}) {
  const L = side > 0, c = P.chest, u = L ? P.uarmL : P.uarmR, f = L ? P.farmL : P.farmR, k = b.limb, loose = o.loose ?? 0, s = 0.235 * (0.55 + b.sh * 0.45), i = 0.12 * b.sh;
  const keys: Key[] = [
    [i, 1.442, -0.004, 0.048, 0.066, 0.07, c, u, 0, 0], [i + 0.055, 1.445, -0.002, 0.05 * k, 0.066 * k, 0.07 * k, c, u, 0.35, 0.03], [s - 0.014, 1.422, 0, 0.053 * k, 0.062 * k, 0.064 * k, c, u, 0.8, 0.1], [s - 0.003, 1.37, 0, 0.054 * k, 0.059 * k, 0.061 * k, u, u, 0, 0.18], [s, 1.3, 0, 0.052 * k, 0.057 * k, 0.057 * k, u, u, 0, 0.32],
    [0.235, 1.22, 0, 0.05 * k, 0.053 * k, 0.055 * k, u, f, 0.1, 0.45], [0.235, 1.165, 0, 0.049 * k, 0.05 * k, 0.056 * k, u, f, 0.5, 0.54], [0.235, 1.11, 0.002, 0.051 * k, 0.052 * k, 0.051 * k, u, f, 0.92, 0.63], [0.235, 1.04, 0.002, 0.045 * k, 0.046 * k, 0.045 * k, f, f, 0, 0.76], [0.235, 0.968, 0, 0.039 * k, 0.041 * k, 0.04 * k, f, f, 0, 0.9], [0.235, 0.94, 0, 0.038 * k, 0.041 * k, 0.041 * k, f, f, 0, 0.97],
  ].map(q => { const r = [...q] as Key, g = (o.swell ?? 0) + (o.loose ?? 0) * 0.011 * Math.min(1, (r[9] ?? 0) * 5) * (1 - 0.6 * near(r[9] ?? 0, 0.98, 0.06)); r[3] += g; r[4] += g; r[5] += g; return r; }).filter(q => (q[9] ?? 0) <= (o.to ?? 1)) as Key[];
  S.tube(rings(keys, Math.round((30 + loose * 26) * D.q * (o.to ? 0.7 : 1)), side), Math.round((16 + loose * 6) * D.q), { ...skin, opt: o.opt ?? skin.opt }, { ends: [false, true], deep: 45, shape: creases(0.005 + loose * 0.004, 62, side, r => 0.35 + near(r.y, 1.165, 0.06) + 0.8 * near(r.y, 0.99, 0.04)) });
  if (o.to && loose) { const e = keys[keys.length - 1], q = 0.006; S.tube(rings([[e[0], e[1] + 0.034, e[2], e[3] + q, e[4] + q, e[5] + q, f, f, 0], [e[0], e[1] + 0.02, e[2], e[3] + q * 2.2, e[4] + q * 2.2, e[5] + q * 2.2, f, f, 0], [e[0], e[1] - 0.006, e[2], e[3] + q * 2, e[4] + q * 2, e[5] + q * 2, f, f, 0], [e[0], e[1] - 0.012, e[2], e[3] - 0.004, e[4] - 0.004, e[5] - 0.004, f, f, 0]], 7, side), 16, skin, { ends: [false, false], deep: 45, shape: creases(0.003, 90, side + 1, () => 1) }); } // rolled up
}

/** Trousers, seat and legs. */
export function trousers(S: Sculpt, b: Build, D: Detail, skin: Skin, tuck = 0, /** baggy, 0..1, and bloused over the boots */ loose = 0) {
  const p = P.pelvis, h = b.hip, k = 0.45 + b.limb * 0.55, wide = (q: Key) => { const r = [...q] as Key, u = q[9] ?? 0, g = loose * (0.013 * Math.min(1, u * 6) + 0.014 * near(u, 0.9, 0.05) - 0.008 * near(u, 0.97, 0.03)); r[3] += g; r[4] += g; r[5] += g; return r; };
  S.tube(rings([[0, 1.03, 0, 0.158 * b.waist, 0.1 * Math.max(1, b.waist), 0.098, p, P.chest, 0.15], [0, 0.98, 0, 0.165 * h, 0.105 * h, 0.105 * h, p, p, 0], [0, 0.92, -0.003, 0.172 * h, 0.106 * h, 0.12 * h, p, p, 0], [0, 0.86, -0.004, 0.165 * h, 0.098, 0.115 * h, p, p, 0], [0, 0.81, 0, 0.12 * h, 0.07, 0.075, p, p, 0], [0, 0.785, 0, 0.06, 0.04, 0.045, p, p, 0]], Math.round(14 * D.q) + 2), Math.round(24 * D.q), skin, { exp: 2.4 });
  for (const side of [1, -1] as const) {
    const t = side > 0 ? P.thighL : P.thighR, s = side > 0 ? P.shinL : P.shinR;
    S.tube(rings([
      [0.082, 0.95, 0, 0.076 * k, 0.09 * h, 0.098 * h, p, t, 0.2, 0], [0.088, 0.885, 0, 0.085 * k, 0.095 * k, 0.106 * k, p, t, 0.55, 0.08], [0.092, 0.81, 0.002, 0.086 * k, 0.095 * k, 0.099 * k, p, t, 0.88, 0.18], [0.091, 0.7, 0.003, 0.078 * k, 0.088 * k, 0.085 * k, t, t, 0, 0.32], [0.09, 0.58, 0.002, 0.067 * k, 0.076 * k, 0.073 * k, t, t, 0, 0.45],
      [0.09, 0.5, 0.002, 0.061 * k, 0.07 * k, 0.067 * k, t, s, 0.15, 0.54], [0.09, 0.46, 0.002, 0.06 * k, 0.07 * k, 0.064 * k, t, s, 0.5, 0.58], [0.09, 0.415, 0, 0.058 * k, 0.065 * k, 0.066 * k, t, s, 0.88, 0.63], [0.09, 0.33, -0.004, 0.059 * k, 0.059 * k, 0.071 * k, s, s, 0, 0.73], [0.09, 0.23, -0.002, 0.055 * Math.max(1, k), 0.057 * Math.max(1, k), 0.062 * Math.max(1, k), s, s, 0, 0.84], [0.09, 0.165, 0.002, 0.058 * Math.max(1, k), 0.063 * Math.max(1, k), 0.063 * Math.max(1, k), s, s, 0, 0.92], [0.09, 0.125, 0.004, 0.06, 0.067, 0.066, s, s, 0, 0.97],
    ].filter(q => q[1] >= tuck && (!loose || tuck || q[1] > 0.14)).map(q => wide(q as Key)), Math.round((38 + loose * 26) * D.q), side), Math.round((18 + loose * 6) * D.q), skin, { ends: [false, true], deep: 42, shape: creases(0.0055 + loose * 0.004, 52, side * 2, r => 0.3 + near(r.y, 0.46, 0.07) + 1.1 * near(r.y, 0.18, 0.05) + 0.6 * near(r.y, 0.84, 0.06)) });
  }
}

export function boots(S: Sculpt, D: Detail, skin: Skin, o: { tall?: boolean; low?: boolean; sole?: number; band?: number } = {}) {
  for (const side of [1, -1] as const) {
    const s = side > 0 ? P.shinL : P.shinR, f = side > 0 ? B.footL : B.footR, t = side > 0 ? B.toeL : B.toeR, x = 0.09, top = o.tall ? 0.4 : o.low ? 0.13 : 0.27, w = o.tall ? 0.07 : 0.05, big = o.low ? 1 : 1.1;
    S.tube(rings([[x, top, -0.004, w - 0.004, w + 0.002, w + 0.004, s, f, 0], [x, top - 0.012, -0.003, w + 0.002, w + 0.009, w + 0.011, s, f, 0], [x, (top + 0.12) / 2 + 0.03, 0, w - 0.001, w + 0.006, w + 0.004, s, f, 0.1], [x, 0.125, 0, 0.045 * big, 0.058 * big, 0.053, s, f, 0.6], [x, 0.06, -0.004, 0.042 * big, 0.06, 0.056, f, f, 0]], Math.round(16 * D.q) + 2, side), Math.round(18 * D.q), skin, { deep: 45, shape: creases(o.low ? 0.003 : 0.0045, 90, side, r => near(r.y, 0.14, 0.03) + 0.4) });
    const foot: Key[] = [[x, 0.066, -0.076, 0.024, 0.03, 0.03, f, t, 0], [x, 0.066, -0.06, 0.038, 0.042, 0.036, f, t, 0], [x, 0.076, -0.01, 0.041, 0.056, 0.044, f, t, 0], [x + 0.002, 0.07, 0.05, 0.043, 0.05, 0.036, f, t, 0.05], [x + 0.005, 0.062, 0.1, 0.049, 0.037, 0.028, f, t, 0.5], [x + 0.004, 0.058, 0.15, 0.048, 0.033, 0.024, f, t, 0.95], [x, 0.055, 0.184, 0.037, 0.026, 0.02, t, t, 0], [x - 0.002, 0.052, 0.2, 0.018, 0.013, 0.012, t, t, 0]];
    S.tube(rings(foot.map(q => { const r = [...q] as Key; r[3] *= big; r[4] *= big; return r; }), Math.round(20 * D.q), side), Math.round(16 * D.q), skin, { up: [0, 1, 0], exp: 2.5, paint: o.band === undefined ? undefined : (_a, _t, r) => r.z > -0.03 && r.z < 0.055 ? o.band! : skin.color ?? 0xffffff });
    S.tube(rings(foot.map(q => { const r = [...q] as Key; r[1] = 0.03; r[3] = q[3] * big + 0.006; r[4] = 0.019; r[5] = 0.016; r[2] *= 1.03; return r; }), Math.round(14 * D.q), side), 10, { zone: skin.zone === 'own' || skin.color !== undefined ? 'own' : 'shoes', color: o.sole ?? 0x161412 }, { up: [0, 1, 0], exp: 6 });
  }
}

/** grip: closed round a handle. claw: spread and hooked. */
export function hands(S: Sculpt, D: Detail, skin: Skin, how: 'grip' | 'claw', b: Build, cuff?: number) {
  const seg = Math.max(6, Math.round(9 * D.q));
  for (const side of [1, -1] as const) {
    const h = side > 0 ? B.handL : B.handR, f = side > 0 ? P.farmL : P.farmR, x = 0.235, k = 0.55 + b.limb * 0.45, i = -1; // the palm faces inward: towards smaller x
    S.tube(rings([[x, 0.975, 0, 0.028 * k, 0.034 * k, 0.034 * k, f, h, 0], [x, 0.94, 0, 0.025 * k, 0.031 * k, 0.031 * k, f, h, 0.5], [x + 0.002, 0.905, 0.002, 0.021 * k, 0.041 * k, 0.038 * k, h, h, 0], [x + 0.004, 0.87, 0.002, 0.018 * k, 0.044 * k, 0.042 * k, h, h, 0], [x + 0.003, 0.852, 0, 0.013 * k, 0.04 * k, 0.04 * k, h, h, 0]], Math.round(9 * D.q) + 3, side), seg + 4, skin);
    if (cuff !== undefined) S.tube(rings([[x, 0.985, 0, 0.043 * k, 0.045 * k, 0.045 * k, f, f, 0], [x, 0.955, 0, 0.041 * k, 0.044 * k, 0.044 * k, f, h, 0.2], [x, 0.93, 0, 0.033 * k, 0.039 * k, 0.039 * k, f, h, 0.6]], 5, side), seg + 4, { ...skin, color: cuff });
    for (let n = 0; n < 4; n++) {
      const z = 0.032 - n * 0.0205, r = (n === 3 ? 0.0085 : 0.0102) * k, l = [0.92, 1, 0.95, 0.78][n], pts: [number, number, number][] = how === 'grip'
        ? [[0.006, 0.868, 0], [0.004, 0.838, 0], [i * 0.016, 0.818, 0], [i * 0.04, 0.824, 0], [i * 0.049, 0.846, 0]]
        : [[0.004, 0.866, 0], [0.006, 0.834, 0.2], [i * 0.006, 0.806, 0.3], [i * 0.022, 0.787, 0.35]];
      S.tube(rings(pts.map(([dx, y, sp], j) => [x + dx, 0.868 + (y - 0.868) * l, z * (1 + sp * 0.8), r * (1 - j * 0.07), r * (1 - j * 0.07), r * (1 - j * 0.07), h, h, 0] as Key), Math.max(4, Math.round(8 * D.q)), side), seg - 1, skin);
    }
    const tk: [number, number, number][] = how === 'grip' ? [[-0.006, 0.915, 0.026], [-0.022, 0.89, 0.047], [-0.04, 0.868, 0.05], [-0.053, 0.85, 0.042]] : [[-0.004, 0.915, 0.026], [-0.016, 0.888, 0.05], [-0.026, 0.862, 0.06], [-0.034, 0.842, 0.058]];
    S.tube(rings(tk.map(([dx, y, z], j) => [x + dx, y, z, 0.0135 * k * (1 - j * 0.1), 0.0135 * k * (1 - j * 0.1), 0.0135 * k * (1 - j * 0.1), h, h, 0] as Key), Math.max(4, Math.round(6 * D.q)), side), seg, skin);
  }
}

// --- the head, in its own frame like the old one: the crown is at +0.12, the chin at -0.12, the face looks down +z.
const HW = curve([[-0.125, 0.018], [-0.115, 0.036], [-0.1, 0.05], [-0.075, 0.065], [-0.04, 0.076], [0, 0.082], [0.04, 0.086], [0.07, 0.081], [0.095, 0.064], [0.112, 0.04], [0.12, 0.003]]);
const HF = curve([[-0.125, 0.05], [-0.115, 0.074], [-0.1, 0.086], [-0.075, 0.087], [-0.04, 0.089], [0, 0.09], [0.04, 0.095], [0.07, 0.087], [0.095, 0.066], [0.112, 0.04], [0.12, 0.003]]);
const HB = curve([[-0.125, 0.0], [-0.115, 0.012], [-0.1, 0.03], [-0.075, 0.055], [-0.04, 0.08], [0, 0.095], [0.04, 0.1], [0.07, 0.092], [0.095, 0.07], [0.112, 0.042], [0.12, 0.003]]);
const HY = [-0.125, -0.12, -0.112, -0.104, -0.096, -0.088, -0.08, -0.074, -0.068, -0.062, -0.056, -0.05, -0.044, -0.037, -0.03, -0.024, -0.018, -0.01, -0.002, 0.006, 0.014, 0.022, 0.03, 0.038, 0.046, 0.055, 0.065, 0.075, 0.085, 0.095, 0.104, 0.111, 0.117, 0.12];
export const headRing = (y: number, d = 0): Ring => { const r = REST[P.head]; return { x: r.x, y: r.y + y, z: r.z, w: Math.max(0.002, HW(y) + d), f: Math.max(0.002, HF(y) + d), b: Math.max(0.002, HB(y) + d), bone: [P.head, P.head, 0] }; };
/** Brows, sockets, nose, cheekbones, lips, jaw. `gaunt` sinks the cheeks and eyes for the dead. */
export const face = (gaunt: number, nose = 1): Shape => (a, _t, r) => {
  const cs = Math.cos(a); if (cs < 0.1) return 0; const y = r.y - REST[P.head].y, x = Math.sin(a) * HW(y), ax = Math.abs(x);
  return nose * (bump(x, y + 0.02, 0.0085, 0.011) * 0.021 + bump(x, y - 0.004, 0.0075, 0.02) * 0.012)
    + bump(ax - 0.013, y + 0.026, 0.005, 0.006) * 0.005 - bump(ax - 0.032, y - 0.02, 0.013, 0.0105) * (0.011 + gaunt * 0.007) + bump(ax - 0.028, y - 0.042, 0.022, 0.007) * 0.0045
    + bump(ax - 0.05, y + 0.012, 0.012, 0.012) * (0.004 + gaunt * 0.004) - bump(ax - 0.05, y + 0.05, 0.014, 0.018) * (0.002 + gaunt * 0.012)
    + bump(x, y + 0.052, 0.017, 0.005) * 0.005 + bump(x, y + 0.066, 0.015, 0.005) * 0.005 - bump(x, y + 0.0588, 0.021, 0.0025) * (0.004 + gaunt * 0.006) + bump(x, y + 0.102, 0.015, 0.012) * 0.006;
};
export function head(S: Sculpt, D: Detail, skin: Skin, o: { gaunt?: number; /** stubble, this dark and this strong */ stub?: [number, number]; ears?: boolean; /** 0 under a gas mask */ nose?: number; brow?: number; lips?: number; eye?: number; iris?: number; slim?: number } = {}) {
  const ys = D.q > 0.8 ? HY : HY.filter((_, i) => i % 2 === 0 || i === HY.length - 1), g = o.gaunt ?? 0, base = skin.color ?? 0xffffff, c = new THREE.Color(), c2 = new THREE.Color(), R = REST[P.head];
  const shape = face(g, o.nose ?? 1);
  S.tube(ys.map(y => { const r = headRing(y); if (o.slim) { const k = 1 - o.slim * sm(-y, 0, 0.1) * 0.12; r.w *= k; } return r; }), Math.round(40 * D.q), skin, { shape, exp: 2.12, paint: (a, _t, r) => {
    const y = r.y - R.y, x = Math.sin(a) * HW(y), f = Math.cos(a) > 0 ? 1 : 0, ax = Math.abs(x); c.set(base);
    const lip = f * Math.max(bump(x, y + 0.053, 0.015, 0.004), bump(x, y + 0.0655, 0.013, 0.004)), dark = f * Math.max(bump(x, y + 0.0588, 0.019, 0.0024) * 0.75, bump(ax - 0.032, y - 0.02, 0.014, 0.011) * (0.28 + g * 0.45));
    c.lerp(c2.set(o.lips ?? 0x8a4a3e), lip * (g ? 0.25 : 0.4)).multiplyScalar(1 - dark); if (o.stub) { const w = Math.abs(wrapA(a)), line = w < 0.9 ? -0.034 : -0.034 + (w - 0.9) * 0.07; c.lerp(c2.set(o.stub[0]), (1 - sm(y, line - 0.012, line + 0.012)) * (1 - sm(w, 1.4, 1.75)) * (1 - lip) * o.stub[1]); } if (g) { const e = f * bump(ax - 0.032, y - 0.017, 0.021, 0.018); c.r *= 1 - e * 0.35; c.g *= 1 - e * 0.55; c.b *= 1 - e * 0.45; c.multiplyScalar(1 - 0.35 * f * bump(ax - 0.052, y + 0.045, 0.014, 0.02)); } c.r *= 1 + 0.05 * f * bump(ax - 0.045, y + 0.02, 0.016, 0.016); return c.getHex();
  } });
  for (const s of [1, -1] as const) {
    // eyes: a ball with the iris painted on, and a brow over it
    const ey = 0.0195, ez = 0.0738 - g * 0.004; for (const [dy, dz, k] of [[0.0052, -0.0004, 0.93], [-0.0062, -0.0014, 0.97]]) S.tube([-1, -0.8, -0.4, 0, 0.4, 0.8, 1].map(t => { const w = Math.sqrt(1.001 - t * t); return { x: R.x + s * 0.032 + t * 0.0152, y: R.y + ey + dy, z: R.z + ez + dz, w: w * 0.0088, f: w * 0.0126, b: w * 0.0126, bone: [P.head, P.head, 0] as [number, number, number] }; }), 10, { ...skin, color: c.set(base).multiplyScalar(k * 0.9).getHex() }, { exp: 2 });
    S.tube([-1, -0.8, -0.45, 0, 0.45, 0.8, 1].map(t => ({ x: R.x + s * 0.032, y: R.y + ey, z: R.z + ez + t * 0.0125, w: Math.sqrt(1.001 - t * t) * 0.0125, f: Math.sqrt(1.001 - t * t) * 0.0125, b: Math.sqrt(1.001 - t * t) * 0.0125, bone: [P.head, P.head, 0] })), 10, { zone: 'own', opt: skin.opt }, { up: [0, 1, 0], exp: 2, paint: (_a, t) => t > 0.95 ? (g ? 0x5c5f58 : 0x0a0808) : t > 0.8 ? (g ? 0x8f938a : o.iris ?? 0x4a3524) : o.eye ?? 0xbdb4a8 });
    if (o.brow !== undefined) S.tube([0, 0.25, 0.5, 0.75, 1].map(t => ({ x: R.x + s * (0.014 + t * 0.037), y: R.y + 0.041 + Math.sin(t * 2.4) * 0.005 - t * 0.003, z: R.z + 0.0965 - t * t * 0.021, w: 0.0036, f: 0.005 * (1.1 - t * 0.7), b: 0.005 * (1.1 - t * 0.7), bone: [P.head, P.head, 0] })), 6, { zone: 'own', color: o.brow, opt: skin.opt });
    if (o.ears !== false) S.tube([[-0.026, 0.4], [-0.018, 0.8], [0, 1], [0.014, 1.15], [0.026, 0.9], [0.032, 0.4]].map(([y, w]) => ({ x: R.x + s * (0.084 + y * 0.12), y: R.y + y, z: R.z - 0.006 - y * 0.15, w: 0.007, f: 0.014 * w, b: 0.017 * w, bone: [P.head, P.head, 0] })), 8, skin);
  }
  S.tube(rings([[0, 1.5, -0.006, 0.062, 0.058, 0.06, P.chest, P.head, 0.1], [0, 1.535, 0, 0.054, 0.05, 0.056, P.chest, P.head, 0.4], [0, 1.575, 0.004, 0.051, 0.048, 0.06, P.chest, P.head, 0.8], [0, 1.605, 0.008, 0.052, 0.046, 0.068, P.head, P.head, 0]], Math.round(8 * D.q) + 1), Math.round(18 * D.q), skin);
}

/** The lowest line a hat covers, by height in the head frame: over the brow, at the sides, at the nape. `hard` ones are drawn SNUG, shrunk about y 0.035. */
export interface HatRim { brow: number; ear: number; nape: number; hard?: boolean }
export const SNUG = 0.915;
export const HATS: Record<string, HatRim> = {
  ssh40: { brow: 0.035, ear: -0.012, nape: -0.02, hard: true }, ssh68: { brow: 0.03, ear: 0, nape: -0.012, hard: true }, pasgt: { brow: 0.032, ear: -0.028, nape: -0.05, hard: true }, mich: { brow: 0.042, ear: 0.006, nape: -0.04, hard: true }, fast: { brow: 0.044, ear: 0.046, nape: -0.036, hard: true }, dome: { brow: 0.036, ear: -0.018, nape: -0.036, hard: true }, mk6: { brow: 0.036, ear: 0, nape: -0.035, hard: true },
  m1: { brow: 0.046, ear: 0.046, nape: 0.046, hard: true }, brodie: { brow: 0.074, ear: 0.074, nape: 0.074, hard: true }, altyn: { brow: 0.03, ear: -0.028, nape: -0.028, hard: true }, protec: { brow: 0.042, ear: 0.042, nape: 0.042, hard: true },
  cap: { brow: 0.062, ear: 0.042, nape: 0.012 }, boonie: { brow: 0.062, ear: 0.044, nape: 0.016 }, beanie: { brow: 0.057, ear: 0.035, nape: -0.012 }, headwrap: { brow: 0.062, ear: 0.042, nape: 0 }, pilotka: { brow: 0.07, ear: 0.064, nape: 0.05 }, beret: { brow: 0.064, ear: 0.048, nape: 0.022 }, ushanka: { brow: 0.056, ear: -0.058, nape: -0.046 }, tanker: { brow: 0.056, ear: -0.064, nape: -0.05 },
  // worldgear.ts
  spectra: { brow: 0.038, ear: -0.026, nape: -0.045 }, furcap: { brow: 0.056, ear: -0.058, nape: -0.046 }, foxhat: { brow: 0.06, ear: -0.058, nape: -0.046 }, turban: { brow: 0.056, ear: 0.036, nape: 0.004 }, alpino: { brow: 0.064, ear: 0.052, nape: 0.036 }, bergcap: { brow: 0.064, ear: 0.054, nape: 0.04 }, tarte: { brow: 0.066, ear: 0.054, nape: 0.04 }, pakol: { brow: 0.06, ear: 0.044, nape: 0.028 },
};
/** A hat nobody has measured yet. */
const ANY_HAT: HatRim = { brow: 0.055, ear: 0.02, nape: -0.025 };
/** Height of the rim at an angle round the head (0 the face), as it is worn. */
export function rimOf(shape: string): ((a: number) => number) | undefined {
  if (shape === 'none') return; const o = HATS[shape] ?? ANY_HAT;
  return a => { const k = (Math.cos(a) + 1) / 2, w = Math.abs(wrapA(a)), side = o.ear < -0.04 ? sm(w, 1.05, 1.4) * (1 - sm(w, 2.0, 2.5)) : Math.pow(Math.abs(Math.sin(a)), 1.6), y = (o.nape + (o.brow - o.nape) * k * k * (3 - 2 * k)) * (1 - side) + o.ear * side; return o.hard ? 0.035 + (y - 0.035) * SNUG : y; };
}
/** A point `off` out from the skull (the same section as head()), in the head's own frame. */
export function skull(a: number, y: number, off: number): [number, number, number] {
  const s = Math.sin(a), c = Math.cos(a), e = 2 / 2.12, h = clamp(y, -0.125, 0.12);
  return [Math.sign(s) * Math.pow(Math.abs(s), e) * Math.max(0, HW(h) + off), y, Math.sign(c) * Math.pow(Math.abs(c), e) * Math.max(0, (c > 0 ? HF(h) : HB(h)) + off)];
}
/** A surface from rows of `n + 1` points going round (angle rising), lower rows first, so that it faces out. */
function sheet(rows: [number, number, number][][]) {
  const n = rows[0].length, idx: number[] = [], g = new THREE.BufferGeometry();
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = g.attributes.normal; for (let i = 0; i < rows.length; i++) { const a = i * n, b = a + n - 1, v = new THREE.Vector3().fromBufferAttribute(m, a).add(new THREE.Vector3().fromBufferAttribute(m, b)).normalize(); m.setXYZ(a, v.x, v.y, v.z); m.setXYZ(b, v.x, v.y, v.z); } // one smooth seam
  return g;
}
const round = (n: number, f: (a: number) => [number, number, number]) => Array.from({ length: n + 1 }, (_, j) => f(j / n * PI * 2 - PI));
/** A soft hat: the skull again, `off` further out, from its rim up to the crown (or only `high` up from the rim, for a band). */
export function crown(rim: (a: number) => number, off: (a: number, y: number) => number, o: { high?: number } = {}) {
  const n = 32, m = 11, lift = (a: number, y: number): [number, number, number] => { const d = off(a, y), p = skull(a, y, d); p[1] += d * sm(y, 0.05, 0.12); return p; };
  const rows = [round(n, a => skull(a, rim(a) + 0.002, 0.001))]; // the edge, turned in
  for (let i = 0; i <= m; i++) rows.push(round(n, a => { const r = rim(a); return lift(a, r + (o.high ?? 0.12 - r) * Math.sin(i / m * PI / 2)); }));
  if (o.high === undefined) rows.push(round(n, () => [0, 0.12 + off(0, 0.12), 0]));
  else rows.push(round(n, a => skull(a, rim(a) + o.high!, 0.002)));
  return sheet(rows);
}
/** The brim of a bush hat: out from the rim and a little down, with an underside. */
export function brim(rim: (a: number) => number, off: number, out: number, drop: number) {
  const n = 32, at = (d: number, dy: number) => round(n, a => { const p = skull(a, rim(a), off + d); p[1] += dy; return p; });
  const top = [at(out, -drop), at(out * 0.5, -drop * 0.35), at(0, 0.008)], under = [at(0, 0.002), at(out * 0.5, -drop * 0.35 - 0.006), at(out, -drop)];
  return [sheet(top), sheet(under)];
}
/** The face of a gas mask: over nose, mouth and chin, sealed round the edge. */
export function facepiece() {
  const rows: [number, number, number][][] = [], n = 20, m = 16;
  const row = (y: number, f: (a: number, k: number) => [number, number, number]) => Array.from({ length: n + 1 }, (_, j) => { const a = (j / n * 2 - 1) * 1.3; return f(a, 1 - Math.pow(Math.abs(a) / 1.3, 4)); });
  rows.push(row(-0.135, a => { const p = skull(a, -0.125, -0.012); p[1] = -0.135; return p; })); // under the chin
  for (let i = 0; i <= m; i++) { const y = -0.133 + i / m * 0.201; rows.push(row(y, (a, k) => skull(a, y, 0.005 + 0.015 * k * (i === m || i === 0 ? 0.6 : 1)))); }
  rows.push(row(0.07, a => skull(a, 0.07, 0.001)));
  return sheet(rows);
}

/** What lies on top of the hair and presses it flat. */
export interface Cover { /** a hat's rim */ rim?: (a: number) => number; /** the top of a scarf or gaiter */ wrap?: number; /** a gas mask over the face */ mask?: boolean; /** ear cups */ cups?: boolean; /** what hangs down has to clear this much more behind */ back?: number }

/** Hair as a shell over the skull. `line`: where it starts, by angle from the front; `thick`: how far it stands off. Under a hat it lies flat and swells out again below the rim. */
export function hair(S: Sculpt, D: Detail, skin: Skin, how: string, cover: Cover = {}) {
  const R = REST[P.head], hy = (a: number) => { const w = Math.abs(wrapA(a)); return w < 0.6 ? 0.07 - w * 0.008 : w < 0.95 ? 0.065 - (w - 0.6) * 0.1 : w < 1.4 ? 0.03 - (w - 0.95) * 0.12 : -0.024 - Math.min(1, w - 1.4) * 0.045; };
  const T: Record<string, number> = { buzz: 0.004, short: 0.013, messy: 0.02, long: 0.018, tail: 0.011, bun: 0.011, curly: 0.03, mohawk: 0.003, fringe: 0.012, side: 0.015 }, th = T[how]; if (th === undefined) return;
  const { rim } = cover, top = 0.12;
  /** The most the hair may stand off at this place. */
  const room = (a: number, y: number) => {
    const w = Math.abs(wrapA(a)); let k = 0.001 + Math.max(0, Math.hypot((w - 1.66) / 0.27, (y - 0.004) / 0.042) - 1) * 0.035; // round the ear, not through it
    if (rim) k = Math.min(k, 0.003 + Math.max(0, rim(a) - 0.01 - y) * 0.9);
    if (cover.wrap !== undefined) k = Math.min(k, 0.002 + Math.max(0, y - cover.wrap - 0.006) * 0.9);
    if (cover.mask) k = Math.min(k, 0.002 + Math.max(0, w - 1.35) * 0.06 + Math.max(0, y - 0.072) * 0.9);
    if (cover.cups) k = Math.min(k, 0.004 + Math.max(0, Math.abs(w - 1.65) - 0.4) * 0.05 + Math.max(0, Math.abs(y) - 0.048) * 0.8);
    return k;
  };
  const ys = HY.filter(y => y > -0.085);
  const shape: Shape = (a, _t, r) => {
    const y = r.y - R.y, w = Math.abs(wrapA(a)), line = hy(a), on = sm(y, line - 0.009, line + 0.003); let k = th * (0.22 + 0.78 * sm(y, line, line + 0.05)) * (0.55 + 0.55 * sm(y, 0.01, 0.1));
    if (how === 'messy') k += 0.008 * Math.sin(a * 7 + y * 60) + 0.005 * Math.sin(a * 13 - y * 90); if (how === 'curly') k += 0.006 * Math.sin(a * 11 + Math.sin(y * 110) * 2) * Math.cos(y * 95);
    if (how === 'mohawk') k = 0.003 + 0.038 * Math.exp(-Math.pow(Math.sin(a) * HW(y) / 0.013, 2)) * sm(y, 0.0, 0.08); if (how === 'fringe') k *= 1 - sm(y, 0.045, 0.062); if (how === 'side') k += 0.009 * Math.max(0, Math.sin(a)) * sm(y, 0.03, 0.1) - 0.004 * Math.max(0, -Math.sin(a));
    if (how !== 'buzz' && how !== 'mohawk') k += 0.0016 * Math.sin(a * 21 + Math.sin(y * 45) * 1.5); if (how === 'short') k += 0.005 * (1 - sm(w, 0.5, 1.1)) * sm(y, 0.06, 0.09);
    return on * (Math.max(0, Math.min(k, room(a, y))) + 0.0125) - 0.011;
  };
  const lift = (y: number) => rim ? 0 : th * 0.85 * sm(y, 0.05, top);
  const paint = (a: number, _t: number, r: Ring) => new THREE.Color(skin.color ?? 0xffffff).multiplyScalar(0.8 + 0.24 * Math.sin(a * 23 + r.y * 40) * Math.sin(a * 9)).getHex();
  S.tube(ys.map(y => { const r = headRing(y); r.y += lift(y); return r; }), Math.round(44 * D.q), skin, { shape: (a, t, r) => r.w < 0.004 ? 0 : shape(a, t, { ...r, y: r.y - lift(r.y - R.y - (rim ? 0 : th * 0.85 * sm(r.y - R.y, 0.05, top + th * 0.85))) }), exp: 2.12, paint });
  const nape = rim?.(PI);
  if (how === 'long') { // a curtain round the sides and back of the head, its front edge tucked into the neck, falling to the shoulders
    const back = cover.back ?? 0, keys = [[0.07, 0.079, 0.089, 0, 0], [0.03, 0.094, 0.108, -0.006, 0], [-0.02, 0.095, 0.108, -0.008, 0], [-0.07, 0.09, 0.08, -0.028, 0.05], [-0.12, 0.088, 0.062, -0.052, 0.3], [-0.17, 0.082, 0.05, -0.078 - back, 0.65], [-0.215, 0.066, 0.034, -0.092 - back, 0.85], [-0.245, 0.034, 0.014, -0.096 - back, 1]];
    const at = curve(keys.map(k => [-k[0], k[1]])), deep = curve(keys.map(k => [-k[0], k[2]])), mid = curve(keys.map(k => [-k[0], k[3]])), hold = curve(keys.map(k => [-k[0], k[4]])), n = Math.round(18 * D.q);
    const from = Math.min(0.07, (nape ?? 1) - 0.004); // under a hat it starts below the rim: above, the shell has it
    S.tube(Array.from({ length: n }, (_, i) => { const y = from - (from + 0.245) * i / (n - 1); return { x: 0, y: R.y + y, z: mid(-y), w: at(-y), f: Math.max(0.004, 0.012 - y * 0.05), b: deep(-y), bone: [P.head, P.chest, clamp(hold(-y), 0, 1)] as [number, number, number] }; }), Math.round(28 * D.q), skin, { exp: 2.2, paint, shape: (a, _t, r) => {
      const y = r.y - R.y, w = Math.abs(wrapA(a)); if (r.w < 0.01) return 0;
      // pressed in wherever something lies over it, never inside the skull where it shows
      const s2 = Math.sin(a) ** 2, h = Math.min(y, 0.07), most = room(a, y) + 0.002, off = s2 * (r.w - HW(h)) + (1 - s2) * (r.b - (r.z - R.z) - HB(h)), over = Math.max(sm(y, -0.075, -0.025) * Math.max(0, off - most), (rim ? 1 - sm(from - y, 0, 0.045) : 0) * Math.max(0, off - 0.002)), front = 1 - sm(w, 1.2, 1.95); // its top edge starts inside the hair above it
      return 0.004 * Math.sin(a * 11 + y * 40) * sm(-y, 0.03, 0.12) - over - front * r.w * 0.45;
    } });
  }
  if (how === 'tail') { // tied where the hat lets it out
    const y = Math.min(0.06, (nape ?? 1) - 0.018), z = -(HB(Math.max(y, -0.07)) + 0.002), d = R.y + y;
    S.tube(rings([[0, d + 0.004, z + 0.008, 0.014, 0.012, 0.012, P.head, P.head, 0], [0, d - 0.004, z - 0.024, 0.021, 0.018, 0.018, P.head, P.head, 0], [0, d - 0.055, z - 0.046, 0.027, 0.02, 0.02, P.head, P.head, 0], [0, d - 0.125, z - 0.044, 0.022, 0.016, 0.016, P.head, P.chest, 0.3], [0, d - 0.18, z - 0.036, 0.006, 0.006, 0.006, P.head, P.chest, 0.5]], 12), 10, skin, { paint });
  }
  if (how === 'bun' && (nape === undefined || nape > -0.005)) { // under a hat that comes low there is no room for one
    const y = Math.min(0.075, (nape ?? 1) - 0.032), z = -(HB(y) + 0.002);
    S.tube([-1, -0.8, -0.4, 0, 0.4, 0.8, 1].map(t => ({ x: 0, y: R.y + y + t * (rim ? 0.027 : 0.034), z: R.z + z, w: Math.sqrt(1.01 - t * t) * 0.036, f: Math.sqrt(1.01 - t * t) * 0.03, b: Math.sqrt(1.01 - t * t) * 0.032, bone: [P.head, P.head, 0] })), 12, skin, { paint });
  }
}
/** A beard hugging the jaw. */
export function beard(S: Sculpt, D: Detail, color: number, thick: number, opt?: number) {
  const R = REST[P.head], f = face(0), ys = HY.filter(y => y <= 0.022), c = new THREE.Color();
  S.tube([{ ...headRing(-0.125), y: R.y - 0.125 - thick * 0.6, w: 0.012, f: 0.058, b: -0.03 }, ...ys.map(y => headRing(y))], Math.round(40 * D.q), { zone: 'own', color, opt }, { exp: 2.12, ends: [true, false], paint: a => c.set(color).multiplyScalar(0.85 + 0.2 * Math.sin(a * 31)).getHex(), shape: (a, t, r) => {
    const y = r.y - R.y, w = Math.abs(wrapA(a)), x = Math.abs(Math.sin(a) * HW(y)), line = w < 0.9 ? -0.036 : -0.036 + (w - 0.9) * 0.09, mouth = Math.cos(a) > 0 ? bump(x, y + 0.0588, 0.02, 0.0065) : 0, on = (1 - sm(y, line - 0.004, line + 0.008)) * (1 - sm(w, 1.62, 1.8)) * (1 - mouth);
    return f(a, t, r) + on * (thick * (0.35 + 0.95 * sm(-y, 0.045, 0.11)) * (1 - 0.7 * sm(w, 0.7, 1.4)) + 0.009) - 0.0075;
  } });
}
/** A scarf or mask over nose and mouth, round to the back of the neck, in folds. */
export function wrap(S: Sculpt, D: Detail, skin: Skin, o: { y0: number; y1: number; off: number; folds: number; paint?: (a: number, y: number) => number }) {
  const R = REST[P.head], f = face(0, 1), n = 26, over = (a: number, y: number) => { const x = Math.sin(a) * HW(y); return Math.cos(a) < 0.1 ? 0 : bump(x, y + 0.022, 0.022, 0.018) * 0.004 + bump(x, y + 0.06, 0.03, 0.016) * 0.005 + bump(x, y + 0.1, 0.03, 0.02) * 0.006; }; // cloth stands off the nose, lips and chin
  S.tube(Array.from({ length: n }, (_, i) => { const y = o.y0 + (o.y1 - o.y0) * i / (n - 1), r = headRing(Math.max(y, -0.1)), k = sm(-y, 0.05, 0.13); r.y = R.y + y; r.w = Math.max(r.w, 0.07 * k); r.b = Math.max(r.b, 0.078 * k); r.f = Math.max(r.f * (1 - k * 0.1), 0.075 * k); r.bone = [P.head, P.chest, 0.5 * sm(-y, 0.09, 0.16)]; return r; }), Math.round(40 * D.q), skin, { exp: 2.12, ends: [false, false], paint: o.paint ? (a, _t, r) => o.paint!(wrapA(a), r.y - R.y) : undefined, shape: (a, t, r) => { const y = r.y - R.y, e = Math.min(1, Math.min(t, 1 - t) * 9 + 0.1); return (y > -0.115 ? Math.max(0, f(a, t, r)) + over(a, y) : 0) + e * (o.off + o.folds * Math.sin(y * 150 + Math.sin(a * 1.5) * 3 + a)) - (1 - e) * 0.002; } });
}
/** A strap up the front, over the shoulder and down the back, `x` out from the middle. */
export function strap(S: Sculpt, b: Build, D: Detail, skin: Skin, x: number, w: number, o: { x2?: number; low?: number; off?: number } = {}) {
  const k = b.chest, bu = b.bust * 0.024, e = o.off ?? 0.006, lo = o.low ?? 1.26, xb = o.x2 ?? x;
  for (const s of [1, -1] as const) S.tube(rings([[x, lo, 0.113 * k + bu + e, w, 0.005, 0.005, P.chest, P.chest, 0], [x, 1.35, 0.109 * k + bu + e, w, 0.005, 0.005, P.chest, P.chest, 0], [x, 1.42, 0.094 * k + e, w, 0.005, 0.005, P.chest, P.chest, 0], [x, 1.47, 0.066 + e, w, 0.005, 0.005, P.chest, P.chest, 0], [x, 1.5 + e, 0.02, w, 0.005, 0.005, P.chest, P.chest, 0], [x, 1.5 + e, -0.025, w, 0.005, 0.005, P.chest, P.chest, 0], [x * 0.7 + xb * 0.3, 1.47 + e, -0.075, w, 0.005, 0.005, P.chest, P.chest, 0], [x * 0.4 + xb * 0.6, 1.41, -0.108 * k - e, w, 0.005, 0.005, P.chest, P.chest, 0], [xb, lo, -0.11 * k - e, w, 0.005, 0.005, P.chest, P.chest, 0]], Math.round(20 * D.q), s), 8, skin, { up: [1, 0, 0], exp: 5, swap: true });
}
/** A shell that wraps the body, for vests and rigs: the torso's own shape, `off` further out, between two heights. */
export function shell(S: Sculpt, b: Build, D: Detail, skin: Skin, off: number, y0: number, y1: number, o: { opt?: number; front?: number } = {}) {
  const k = b.chest, w = b.waist, belly = Math.max(0, (w - 1) * 0.12), W = curve([[0.95, 0.17 * b.hip], [1.08, 0.158 * w], [1.16, 0.163 * (w * 0.6 + k * 0.4)], [1.26, 0.178 * k], [1.35, 0.188 * k], [1.42, 0.17 * b.sh], [1.47, 0.14 * b.sh]]), F = curve([[0.95, 0.112 + belly], [1.08, 0.108 + belly * 1.4], [1.26, 0.114 * k + belly * 0.5 + b.bust * 0.03], [1.35, 0.112 * k + b.bust * 0.022], [1.42, 0.102 * k], [1.47, 0.085]]), Bk = curve([[0.95, 0.108 * b.hip], [1.08, 0.1], [1.26, 0.108 * k], [1.35, 0.115 * k], [1.42, 0.113 * k], [1.47, 0.103]]);
  const n = Math.round(12 * D.q) + 3, bone = (y: number): [number, number, number] => [P.pelvis, P.chest, clamp(0.12 + (y - 1) * 6, 0.1, 1)], at = (y: number, d: number): Ring => ({ x: 0, y, z: 0, w: W(y) + d, f: F(y) + d + (o.front ?? 0), b: Bk(y) + d, bone: bone(y) }), rs: Ring[] = [at(y0, -0.004)];
  for (let i = 0; i < n; i++) { const t = i / (n - 1); rs.push(at(y0 + (y1 - y0) * t, off * (i === 0 || i === n - 1 ? 0.75 : 1))); } rs.push(at(y1, -0.01));
  S.tube(rs, Math.round(28 * D.q), { ...skin, opt: o.opt ?? skin.opt }, { exp: 2.9 }); return { front: (y: number) => F(y) + off + (o.front ?? 0), back: (y: number) => Bk(y) + off, side: (y: number) => W(y) + off };
}
