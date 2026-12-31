// Drawing plants: corn, wheat, reeds and long grass that sway and part for whoever is in them, and the flowers, ferns and weeds that are only for looks.
// What grows where, and whether it still stands, is decided in sim/plants.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { flat, level } from '../sim/levels.ts';
import { cellHash, kindOf, PLANT, stateOf } from '../sim/plants.ts';
import { Rng } from '../sim/rng.ts';
import type { Sim } from '../sim/sim.ts';
import type { Chunk } from '../sim/stream.ts';
import { cellAt, cellX, cellZ } from '../sim/structures.ts';
import { GROUND } from '../sim/worldgen.ts';

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const BLACK = new THREE.Color(0.06, 0.05, 0.045);
const PUSHES = 14, HEAR = 26; // bodies that can part the plants at once; metres from which rustling is worth making
/** How many of the plants that are only for looks. Those you can hide in are always all there. */
export const DENSITY: Record<string, number> = { few: 0.25, some: 0.6, all: 1 };

type V = [number, number, number];
/** Thin leaves and stalks as plain triangles, coloured from foot to tip. */
class Blades {
  private pos: number[] = []; private c: number[] = []; private n: number[] = []; private a = new THREE.Color(); private b = new THREE.Color();
  private tri(p: V[], c: THREE.Color[]) { for (let i = 0; i < 3; i++) { this.pos.push(...p[i]); this.c.push(c[i].r, c[i].g, c[i].b); this.n.push(p[i][0] * 0.6, 1, p[i][2] * 0.6); } }
  /** A leaf from `from` in direction `yaw`, reaching `out` sideways and `up`, bent over by `sag` at the tip. */
  leaf(from: V, yaw: number, out: number, up: number, sag: number, w: number, foot: number, tip: number) {
    const s = Math.sin(yaw), k = Math.cos(yaw), wx = k * w / 2, wz = -s * w / 2, A = this.a.set(foot).clone(), B = this.b.set(tip).clone(), M = A.clone().lerp(B, 0.5);
    const mid: V = [from[0] + s * out * 0.5, from[1] + up, from[2] + k * out * 0.5], end: V = [from[0] + s * out, from[1] + up - sag, from[2] + k * out], l = (p: V, d: number): V => [p[0] + wx * d, p[1], p[2] + wz * d];
    this.tri([l(from, -0.5), l(from, 0.5), l(mid, 1)], [A, A, M]); this.tri([l(from, -0.5), l(mid, 1), l(mid, -1)], [A, M, M]); this.tri([l(mid, -1), l(mid, 1), end], [M, M, B]); return this;
  }
  spike(from: V, to: V, w: number, foot: number, tip: number, yaw = 0) { const x = Math.cos(yaw) * w / 2, z = Math.sin(yaw) * w / 2, A = this.a.set(foot).clone(), B = this.b.set(tip).clone(); this.tri([[from[0] - x, from[1], from[2] - z], [from[0] + x, from[1], from[2] + z], to], [A, A, B]); return this; }
  /** A flat round thing seen from above: a flower's face or a mushroom's cap. */
  disc(at: V, r: number, n: number, mid: number, edge: number, dip = 0, gap = 0) {
    const A = this.a.set(mid).clone(), B = this.b.set(edge).clone();
    for (let i = 0; i < n; i++) { const u = i / n * 6.283, v = (i + 1 - gap) / n * 6.283; this.tri([at, [at[0] + Math.sin(u) * r, at[1] - dip, at[2] + Math.cos(u) * r], [at[0] + Math.sin(v) * r, at[1] - dip, at[2] + Math.cos(v) * r]], [A, B, B]); } return this;
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); return g; }
}
/** Shapes. Those for hiding are about as tall as sim/plants.ts says. */
const SHAPES: Record<string, () => THREE.BufferGeometry> = {
  corn: () => { const b = new Blades(); for (const y of [0, 1.57]) b.spike([0, 0, 0], [0.02, 2.05, 0], 0.07, 0x55602c, 0x8b8c48, y); for (let i = 0; i < 9; i++) b.leaf([0, 0.3 + i * 0.19, 0], i * 2.4, 0.52 - i * 0.018, 0.24, 0.2 + (i % 3) * 0.06, 0.1, 0x3f5324, i % 4 ? 0x6f7d3a : 0xa08e52); for (let i = 0; i < 4; i++) b.spike([0, 1.95, 0], [Math.sin(i * 1.7) * 0.13, 2.32, Math.cos(i * 1.7) * 0.13], 0.035, 0xa89450, 0xd9c27a, i); b.spike([0.05, 1, 0.03], [0.13, 1.36, 0.07], 0.09, 0x93a04c, 0xe0c763); return b.build(); },
  wheat: () => { const b = new Blades(), r = new Rng(4); for (let i = 0; i < 9; i++) b.leaf([Math.sin(i * 2.4) * 0.2, 0, Math.cos(i * 2.4) * 0.2], i * 1.9, 0.16, 0.5 + (i % 3) * 0.09, 0.02, 0.1, 0x57482a, 0x93783c); for (let i = 0; i < 13; i++) { const a = i * 2.4, d = 0.05 + (i % 6) * 0.045, x = Math.sin(a) * d, z = Math.cos(a) * d, l = r.range(0.02, 0.1), h = r.range(0.82, 0.98); b.spike([x, 0, z], [x * 1.2 + Math.sin(a) * l, h, z * 1.2 + Math.cos(a) * l], 0.026, 0x7a6530, 0xb3903f, a); b.leaf([x * 1.2 + Math.sin(a) * l, h - 0.1, z * 1.2 + Math.cos(a) * l], a, 0.06, 0.13, -0.05, 0.05, 0xa67c34, 0xcfa857); } return b.build(); },
  reeds: () => { const b = new Blades(), r = new Rng(8); for (let i = 0; i < 9; i++) { const a = i * 2.4, d = 0.04 + (i % 4) * 0.06; b.leaf([Math.sin(a) * d, 0, Math.cos(a) * d], a + r.range(-0.6, 0.6), r.range(0.1, 0.34), r.range(0.85, 1.2), r.range(-0.12, 0.2), 0.045, 0x43532a, 0x828c50); } for (let i = 0; i < 2; i++) { const x = 0.12 - i * 0.2, z = i * 0.14 - 0.05; b.spike([x, 0, z], [x, 1.38, z], 0.03, 0x66743c, 0x8a8a50); b.leaf([x, 1.05, z], i, 0.004, 0.13, -0.13, 0.07, 0x5a3a22, 0x6b4628); } return b.build(); },
  grass: () => { const b = new Blades(), r = new Rng(6); for (let i = 0; i < 12; i++) { const a = i * 2.4, d = (i % 6) * 0.05; b.leaf([Math.sin(a) * d, 0, Math.cos(a) * d], a + r.range(-0.7, 0.7), r.range(0.1, 0.32), r.range(0.34, 0.56), r.range(-0.08, 0.14), 0.034, 0x3e4d24, 0x84894a); } return b.build(); },
  poppy: () => new Blades().spike([0, 0, 0], [0, 0.34, 0], 0.02, 0x4d5c2c, 0x5f7038).disc([0, 0.33, 0], 0.075, 5, 0x2a1a18, 0xd8d8d8, -0.03, 0.12).build(),
  daisy: () => new Blades().spike([0, 0, 0], [0, 0.26, 0], 0.016, 0x4d5c2c, 0x5f7038).disc([0, 0.26, 0], 0.06, 7, 0xb9b6aa, 0xb9b6aa, 0, 0.3).disc([0, 0.268, 0], 0.024, 5, 0xe0a52c, 0xe0a52c).build(),
  sunflower: () => { const b = new Blades(); for (const y of [0, 1.57]) b.spike([0, 0, 0], [0, 1.75, 0], 0.07, 0x4d5f2a, 0x71803c, y); for (let i = 0; i < 6; i++) b.leaf([0, 0.35 + i * 0.2, 0], i * 2.4, 0.34, 0.1, 0.14, 0.2, 0x47602a, 0x728a3f); return b.disc([0, 1.72, 0.1], 0.24, 11, 0xe8a81e, 0xf4c02c, 0.05, 0.25).disc([0, 1.75, 0.1], 0.11, 8, 0x3a2716, 0x5a3c1e).build(); },
  fern: () => { const b = new Blades(); for (let i = 0; i < 14; i++) b.leaf([0, 0.03, 0], i * 0.47 + (i % 3) * 0.13, 0.34 + (i % 4) * 0.06, 0.24 - (i % 3) * 0.06, 0.15, 0.075, 0x26351a, 0x4d5f2c); return b.build(); },
  mushroom: () => { const b = new Blades(); for (const [x, z, s] of [[0, 0, 1], [0.13, 0.06, 0.7], [-0.07, 0.13, 0.55]]) b.spike([x, 0.12 * s, z], [x, 0, z], 0.05 * s, 0xe0d8c4, 0xcfc6b0).disc([x, 0.14 * s, z], 0.085 * s, 7, 0xffffff, 0xd8cbb4, 0.045 * s); return b.build(); },
  weed: () => { const b = new Blades(); for (let i = 0; i < 7; i++) b.leaf([Math.sin(i) * 0.05, 0, Math.cos(i) * 0.05], i * 2.4, 0.13, 0.13 + (i % 3) * 0.05, 0.05, 0.04, 0x4c5a2b, 0x8d9650); return b.build(); },
  log: () => { const p: THREE.BufferGeometry[] = []; const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, rx: number, rz: number, c: number) => { const g = new THREE.CylinderGeometry(r0, r1, h, 8).toNonIndexed(); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); const k = col.set(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); p.push(g); }; cyl(0.13, 0.17, 2.6, 0, 0.09, 0, Math.PI / 2, 0, 0x5b4a35); cyl(0.03, 0.05, 0.6, 0.2, 0.2, 0.5, 0.4, -1, 0x55452f); cyl(0.11, 0.11, 0.02, 0, 0.09, -1.31, Math.PI / 2, 0, 0xa08a62); return mergeGeometries(p)!; },
};
const NAME: Record<number, string> = { [PLANT.corn]: 'corn', [PLANT.wheat]: 'wheat', [PLANT.reeds]: 'reeds', [PLANT.grass]: 'grass' };

export interface Grown { list: { kind: number; m: THREE.InstancedMesh; cells: Map<number, number> }[]; looks: THREE.InstancedMesh[] }
interface Spot { x: number; z: number; r: number; s: number; h?: number; c?: number }
type Mover = { x: number; z: number; walk: number; seen: number };

export class PlantView {
  private sim: Sim; private read = 0; private geos = new Map<string, THREE.BufferGeometry>(); private views = new Map<number, Grown>(); private movers = new Map<string, Mover>();
  /** Chunks where something grows that was not there when they were drawn (dev tools). */
  stale = new Set<number>();
  private char = 0; private time = { value: 0 }; private wind = { value: 1 }; private lean = { value: new THREE.Vector2() }; private push = { value: Array.from({ length: PUSHES }, () => new THREE.Vector4()) }; private me = { value: new THREE.Vector4(0, 0, 0, 0) };
  readonly mat: THREE.MeshStandardMaterial;
  /** How hard it blows and which way, for whatever else sways: the grass tufts. */
  get sway() { return { uTime: this.time, uWind: this.wind, uLean: this.lean }; }
  constructor(sim: Sim) {
    this.sim = sim; const mat = this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.sway, { uPush: this.push, uMe: this.me });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        uniform float uTime, uWind; uniform vec2 uLean; uniform vec4 uPush[${PUSHES}]; uniform vec4 uMe;`).replace('#include <project_vertex>', `
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.);
        vec2 foot = instanceMatrix[3].xz; float tall = mvPosition.y, bend = tall * tall / (tall + .7);
        // Wind runs over a field in waves, with a small flutter on top.
        float gust = sin(foot.x * .22 + foot.y * .13 - uTime * 1.1) + .5 * sin(foot.x * .09 - foot.y * .31 + uTime * .7);
        vec2 off = vec2(.055 * gust + .02 * sin(uTime * 3.1 + foot.x * 2.3 + foot.y), .03 * gust + .018 * sin(uTime * 2.7 + foot.y * 2.9)) * uWind + uLean * (1. + .3 * gust);
        for (int i = 0; i < ${PUSHES}; i++) { // whoever pushes through bends the stalks away and shakes them
          vec2 d = foot - uPush[i].xy; float r = uPush[i].w, l = length(d); if (l > r || r <= 0.) continue;
          float k = 1. - l / r; k *= k; off += (d / (l + .12)) * k * .5 + vec2(sin(uTime * 17. + foot.y * 5.), cos(uTime * 15. + foot.x * 5.)) * k * uPush[i].z;
        }
        mvPosition.xz += off * bend; mvPosition.y -= dot(off, off) * bend * .4;
        float open = uMe.w * (1. - smoothstep(uMe.z * .55, uMe.z, length(foot - uMe.xy))); mvPosition.y *= 1. - .8 * open; // so you can see yourself in the corn
        mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
    };
  }
  private geo(k: string) { let g = this.geos.get(k); if (!g) { g = SHAPES[k](); this.geos.set(k, g); } return g; }
  private many(name: string, l: Spot[], group: THREE.Group, shadow = false) {
    if (!l.length) return null; const im = new THREE.InstancedMesh(this.geo(name), this.mat, l.length); im.receiveShadow = true; im.castShadow = shadow;
    l.forEach((t, i) => { im.setMatrixAt(i, m4.compose(p3.set(t.x, 0, t.z), q.setFromAxisAngle(UP, t.r), s3.set(t.s, t.s * (t.h ?? 1), t.s))); im.setColorAt(i, col.set(t.c ?? 0xffffff)); });
    im.frustumCulled = true; im.computeBoundingSphere(); im.boundingSphere!.radius += 1.5; group.add(im); return im;
  }

  build(c: Chunk, group: THREE.Group, density: number): Grown {
    const { plants } = this.sim, v: Grown = { list: [], looks: [] }, cells: number[][] = [[], [], [], [], []];
    for (let z = c.z - 15.75; z < c.z + 16; z += 0.5) for (let x = c.x - 15.75; x < c.x + 16; x += 0.5) { const k = cellAt(x, z), b = plants.at(k); if (b) cells[kindOf(b)].push(k); }
    cells.forEach((l, kind) => {
      if (!l.length) return; const m = new THREE.InstancedMesh(this.geo(NAME[kind]), this.mat, l.length), at = new Map<number, number>(); m.receiveShadow = true; m.castShadow = kind === PLANT.corn;
      l.forEach((k, i) => { at.set(k, i); this.pose(m, i, k, plants.at(k)); }); m.computeBoundingSphere(); m.boundingSphere!.radius += 1.5; group.add(m); v.list.push({ kind, m, cells: at });
    });
    if (density > 0) this.looks(c, group, density, v);
    this.views.set(c.i, v); return v;
  }
  drop(i: number) { this.views.delete(i); }
  /** Where one plant stands and what it looks like now. Every number comes from its cell, so it never jumps about. */
  private pose(m: THREE.InstancedMesh, i: number, c: number, b: number, char = 0) {
    const kind = kindOf(b), st = stateOf(b), h = (k: number) => cellHash(c, k), corn = kind === PLANT.corn; let x = cellX(c) + (h(20) - 0.5) * 0.34, z = cellZ(c) + (h(21) - 0.5) * 0.34;
    if (corn) z = Math.floor(cellZ(c)) + 0.5 + (cellZ(c) - Math.floor(cellZ(c)) > 0.5 ? h(21) - 0.35 : h(21) - 0.65) * 0.3; // rows a metre apart
    const s = 0.88 + h(22) * 0.26; q.setFromAxisAngle(UP, h(23) * 6.28);
    if (st === 1) { const a = h(24) * 6.28; q2.setFromAxisAngle(AX.set(Math.sin(a), 0, Math.cos(a)), 1.32 + h(25) * 0.18); q.premultiply(q2); m4.compose(p3.set(x, 0.05 + h(26) * 0.06, z), q, s3.setScalar(s * 0.9)); }
    else if (st === 0) m4.compose(p3.set(x, 0, z), q, s3.set(s * (corn ? 1 : 1.15), s * (1 - char * 0.65), s * (corn ? 1 : 1.15)));
    else m4.compose(p3.set(x, 0, z), q, s3.set(st === 2 ? 0.7 : 0.5, corn ? 0.1 : 0.16, st === 2 ? 0.7 : 0.5));
    m.setMatrixAt(i, m4);
    const patchy = 0.5 + 0.5 * Math.sin(x * 0.19 + Math.sin(z * 0.13) * 2), l = 0.82 + h(27) * 0.26 + patchy * 0.1;
    if (st === 3) col.setRGB(0.07, 0.06, 0.055); else col.setRGB(l * (st ? 1.02 : 1) * (kind === PLANT.grass ? 0.86 + patchy * 0.3 : 1), l, l * 0.94);
    if (char) col.lerp(BLACK, 0.4 + char * 0.55);
    m.setColorAt(i, col);
  }

  /** Flowers in drifts, ferns and mushrooms under trees, weeds where nobody walks any more. */
  private looks(c: Chunk, group: THREE.Group, density: number, v: Grown) {
    const r = new Rng(c.i * 31 + 5), { sim } = this, G = (x: number, z: number) => sim.groundAt(cellAt(x, z)), bare = (x: number, z: number) => { const k = cellAt(x, z); return !sim.plants.at(k) && !sim.st.solid.has(k) && !sim.st.cells.has(k); };
    const here = (): [number, number] => [c.x + r.range(-16, 16), c.z + r.range(-16, 16)], n = (k: number) => Math.round(k * density), sets: Record<string, Spot[]> = {}, add = (k: string, x: number, z: number, s: number, tint?: number, h?: number) => (sets[k] ??= []).push({ x, z, s, r: r.range(0, 6.28), c: tint, h });
    const COLOURS = [0xc43a26, 0xd8b13a, 0x5a72b8, 0xb06a9c];
    for (let i = 0; i < n(8); i++) {
      const [x, z] = here(), g = G(x, z); if (g !== GROUND.grass) continue; const white = r.next() < 0.4, tint = r.pick(COLOURS), many = 7 + r.int(20), wide = r.range(0.8, 3);
      for (let k = 0; k < many; k++) { const a = r.range(0, 6.28), d = wide * Math.sqrt(r.next()), u = x + Math.sin(a) * d, w = z + Math.cos(a) * d; if (G(u, w) === GROUND.grass && bare(u, w)) add(white ? 'daisy' : 'poppy', u, w, r.range(1.1, 1.8), white ? undefined : tint); }
    }
    // A few poppies and cornflowers along the edges of fields.
    for (let i = 0; i < n(90); i++) { const [x, z] = here(); if (G(x, z) === GROUND.field && bare(x, z)) add('poppy', x, z, r.range(1.1, 1.7), r.next() < 0.6 ? COLOURS[0] : COLOURS[2]); }
    for (let i = 0; i < n(70); i++) {
      const [x, z] = here(), g = G(x, z); if (!bare(x, z)) continue;
      if (g === GROUND.forest) { const k = r.next(); if (k < 0.62) add('fern', x, z, r.range(0.7, 1.35), 0xe8f0d8); else if (k < 0.7) add('mushroom', x, z, r.range(0.8, 1.4), r.pick([0xa8452c, 0xb98a54, 0xd9c7a0])); else if (k < 0.725) add('log', x, z, r.range(0.7, 1.15)); }
      else if (g === GROUND.road || g === GROUND.lot) { if (r.next() < 0.45) for (let k = 0; k < 3; k++) add('weed', x + r.range(-0.15, 0.15) + k * 0.2, z + r.range(-0.1, 0.1) + k * 0.16, r.range(0.5, 1)); }
    }
    // Weeds against the walls of empty houses, and sunflowers beside some of them.
    for (const b of sim.map.buildings) {
      if (b.x1 < c.x - 18 || b.x0 > c.x + 18 || b.z1 < c.z - 18 || b.z0 > c.z + 18) continue; const put = (k: string, x: number, z: number, s: number) => { if (Math.abs(x - c.x) <= 16 && Math.abs(z - c.z) <= 16 && G(x, z) === GROUND.grass && bare(x, z)) add(k, x, z, s); };
      const q = new Rng(Math.round(b.x0 * 7 + b.z0 * 131) >>> 0), around = (d: number) => { const s = q.int(4), u = q.range(b.x0, b.x1), w = q.range(b.z0, b.z1); return s === 0 ? [u, b.z0 - d] : s === 1 ? [u, b.z1 + d] : s === 2 ? [b.x0 - d, w] : [b.x1 + d, w]; };
      for (let i = 0; i < n(46); i++) { const [x, z] = around(q.range(0.25, 0.9)); put('weed', x, z, q.range(0.9, 2.1)); }
      if (b.kind === 'house' && q.next() < 0.35) { const s = q.next() < 0.5 ? b.x0 - 0.8 : b.x1 + 0.8, from = q.range(b.z0, b.z1 - 3); for (let i = 0; i < 6; i++) put('sunflower', s + q.range(-0.2, 0.2), from + i * 0.55, q.range(0.8, 1.1)); }
    }
    for (const k in sets) { const m = this.many(k, sets[k], group, k === 'sunflower' || k === 'log'); if (m) v.looks.push(m); }
  }

  /** eye: whoever the camera follows. rustle: make the sound of something moving here, this fast (m/s). */
  update(dt: number, time: number, eye: { x: number; z: number }, air: { wind: number; gust: number; dx: number; dz: number }, rustle: (x: number, z: number, speed: number) => void) {
    const { sim } = this, { plants } = sim; this.time.value = time % 3600; const blow = 0.09 * air.wind * air.wind + 0.05 * air.gust; this.wind.value = 0.6 + 2 * air.wind + 0.4 * air.gust; this.lean.value.set(air.dx * blow, air.dz * blow);
    const log = plants.log, dirty = new Set<THREE.InstancedMesh>();
    for (; this.read < log.length; this.read += 2) {
      const c = log[this.read], b = log[this.read + 1], v = this.views.get(sim.stream.at(cellX(c), cellZ(c)).i), k = v?.list.find(l => l.kind === kindOf(b)), i = k?.cells.get(c);
      if (k && i !== undefined) { this.pose(k.m, i, c, b); dirty.add(k.m); } else if (v) this.stale.add(sim.stream.at(cellX(c), cellZ(c)).i);
    }
    // Stalks char and shrink while they burn.
    if ((this.char += dt) > 0.4 && sim.fire.flames.size) {
      this.char = 0; for (const f of sim.fire.flames.values()) { const b = plants.standing(f.c); if (!b || f.age < 0.8) continue; const k = this.views.get(sim.stream.at(f.x, f.z).i)?.list.find(l => l.kind === b), i = k?.cells.get(f.c); if (k && i !== undefined) { this.pose(k.m, i, f.c, b, Math.min(1, (f.age - 0.8) / 3)); dirty.add(k.m); } }
    }
    for (const m of dirty) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    // Whoever is among the plants, seen or not, moves them.
    const near: { x: number; z: number; d: number; v: number; big: number }[] = [], ex = flat(eye.x), up = level(eye.x) > 0;
    const body = (id: string, x: number, z: number, big: number) => {
      if (level(x)) return; const d = Math.hypot(x - ex, z - eye.z); if (d > 40) { this.movers.delete(id); return; }
      let m = this.movers.get(id); if (!m) this.movers.set(id, m = { x, z, walk: 0, seen: 0 }); const go = Math.hypot(x - m.x, z - m.z); m.x = x; m.z = z; m.seen = time; if (go > 3) return;
      const b = cellAt(x, z), inside = !!plants.standing(b) || plants.near(x, z); if (!inside) return;
      const v = dt > 0 ? go / dt : 0; near.push({ x, z, d, v, big }); m.walk += go; if (m.walk > 0.75) { m.walk = 0; if (d < HEAR) rustle(x, z, v * big); }
    };
    for (const p of sim.players.values()) if (p.alive && p.car < 0 && p.air <= 0) body('p' + p.id, p.x, p.z, p.prone > 0.5 ? 0.7 : 1);
    for (const z of sim.zombies) if (Math.abs(z.z - eye.z) < 40) body('z' + z.id, z.x, z.z, z.scale > 1.2 ? 1.5 : z.type === 'crawler' ? 0.7 : 1);
    for (const c of sim.garage.live) if (c.m) body('c' + c.id, c.x, c.z, 2.6);
    if (this.movers.size > 200) for (const [k, m] of this.movers) if (time - m.seen > 5) this.movers.delete(k);
    near.sort((a, b) => a.d - b.d);
    this.push.value.forEach((u, i) => { const n = near[i]; if (n) u.set(n.x, n.z, Math.min(0.16, n.v * 0.055), 0.95 * n.big); else u.set(0, 0, 0, 0); });
    const mine = !up && (plants.standing(cellAt(eye.x, eye.z)) || plants.near(eye.x, eye.z)) ? 1 : 0, w = this.me.value; w.w += (mine - w.w) * Math.min(1, dt * 7); w.x = ex; w.y = eye.z + 0.45; w.z = 1.5;
  }
}
