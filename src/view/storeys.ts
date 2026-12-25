// Upper storeys on screen. The simulation keeps storey k of a building k * OFF metres east (sim/floors.ts); everything that draws
// goes through here to put it back over the ground floor, and to leave out the storeys above whoever we are looking at.
import * as THREE from 'three';
import type { Floors, Stairs, Tall } from '../sim/floors.ts';
import { flat, level, levelOf, OFF, STOREY } from '../sim/levels.ts';
import { STRIDE } from '../sim/config.ts';
import { cellAt, cellX, cellZ } from '../sim/structures.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { groundArray } from './textures.ts';

/** Whose eyes we look through: where they are, on which storey, and how high their floor is. inside: looking down a scope, so nothing is lifted off. */
export const eye = { floors: null as Floors | null, x: 0, z: 0, level: 0, base: 0, own: null as Tall | null, inside: false, /** on the stairs: how far the storey above has faded in, 0 to 1 */ rise: 0 };
/** How close you come before the storeys above you, and roofs, lift off. */
export const LIFT = 5.5;
/** Height of the floor here above the street, stairs included. */
export const up = (x: number, z: number) => eye.floors ? eye.floors.height(x, z) : level(x) * STOREY;
/** Move a spot from where the game keeps it to where it is drawn. solid: its y already includes the steps it lies on. */
export function lift(v: THREE.Vector3, solid = false) { v.y += solid ? level(v.x) * STOREY : up(v.x, v.z); v.x = flat(v.x); return v; }
/** Metres apart on the map, whatever the storeys. */
export const apart = (ax: number, az: number, bx: number, bz: number) => Math.hypot(flat(ax) - flat(bx), az - bz);
export const near = (b: { x0: number; z0: number; x1: number; z1: number }) => !eye.inside && Math.hypot(Math.max(0, b.x0 - eye.x, eye.x - b.x1), Math.max(0, b.z0 - eye.z, eye.z - b.z1)) < LIFT;
/** Is storey k of this building on screen? Next to it or in it, only up to the storey you are on. */
export const open = (b: Tall, k: number) => k <= eye.level || !near(b) || (eye.rise > 0 && b === eye.own && k === eye.level + 1);
/** Is a thing lying here on screen? */
export function shown(x: number, z: number) { const k = level(x); if (k <= eye.level) return true; const b = eye.floors?.tallAt(x, z); return !b || open(b, k); }
/** Hides marks on the floors above you. */
export const ceiling = new THREE.Plane(new THREE.Vector3(0, -1, 0), 99);
/** Call once a frame. x, z as the game has them; fall: how far above the floor they still are. */
export function look(floors: Floors, x: number, z: number, fall: number, inside: boolean) {
  eye.floors = floors; eye.x = flat(x); eye.z = z; eye.level = level(x); eye.base = up(x, z) + fall; eye.own = floors.tallAt(x, z) ?? null; eye.inside = inside;
  const s = floors.lane.get(cellAt(x, z)), a = s && s.k === eye.level && !inside ? floors.h(x, z) / STOREY : 0, k = Math.max(0, Math.min(1, (a - 0.08) / 0.76)); eye.rise = k * k * (3 - 2 * k);
  ceiling.constant = inside ? 99 : (level(x) + (eye.rise > 0 ? 1 : 0)) * STOREY + 2.5;
  const b = eye.own; veil.x = b && eye.rise > 0 ? (eye.level + 1) * STOREY - 0.19 : 1e6; veil.y = eye.rise; veil.z = Math.random(); if (b) { veilBox.x = b.x0 - 0.3; veilBox.y = b.z0 - 0.3; veilBox.z = b.x1 + 0.3; veilBox.w = b.z1 + 0.3; } veilMe.x = eye.x; veilMe.y = z;
}
// The storey above fades in as you climb. Every lit material leaves out a share of its pixels there, a different share each frame, and so do the shadows.
const veil = { x: 1e6, y: 1, z: 0 }, veilBox = { x: 0, y: 0, z: 0, w: 0 }, veilMe = { x: 0, y: 0 };
const VEIL = 'uniform vec3 uVeil; uniform vec4 uVeilBox; uniform vec2 uVeilMe; bool veiled(vec3 w, float j) { if (w.y < uVeil.x || w.x < uVeilBox.x || w.z < uVeilBox.y || w.x > uVeilBox.z || w.z > uVeilBox.w || distance(w.xz, uVeilMe) < .75) return false; return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + j) >= uVeil.y; }\n';
for (const id of ['physical', 'depth'] as const) {
  const l = THREE.ShaderLib[id] as { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }, clip = '#include <clipping_planes_fragment>'; if (l.uniforms.uVeil) continue;
  Object.assign(l.uniforms, { uVeil: { value: veil }, uVeilBox: { value: veilBox }, uVeilMe: { value: veilMe } });
  if (id === 'depth') { // seen from the light: a spot in its view back to the world
    l.vertexShader = l.vertexShader.replace('void main() {', 'varying vec3 vVeil;\nvoid main() {').replace('#include <clipping_planes_vertex>', '#include <clipping_planes_vertex>\n vVeil = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);');
    l.fragmentShader = l.fragmentShader.replace('void main() {', VEIL + 'varying vec3 vVeil;\nvoid main() {').replace(clip, clip + '\n if (veiled(vVeil, 0.)) discard;');
  } else l.fragmentShader = l.fragmentShader.replace('void main() {', VEIL + 'void main() {').replace(clip, clip + '\n if (uVeil.y < 1. && veiled(cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition, uVeil.z)) discard;');
}

const RISERS = 13, RUN = 3.5, WOOD = 0x7b5c3c, DARK = 0x4a3827, RAIL = 0x5b432c;
let tex: THREE.DataArrayTexture | undefined; const mats = new Map<number, THREE.MeshStandardMaterial>(); const plain = vmat({ roughness: 0.85 }); const edge = new THREE.MeshStandardMaterial({ color: 0x6c5b48, roughness: 0.95 });
/** Shared with the ground outside, so it is only painted once. */
export const floorTextures = () => tex ??= groundArray();
function floorMat(type: number) {
  let m = mats.get(type); if (m) return m; m = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTex = { value: floorTextures() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = (modelMatrix * vec4(position, 1.)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform mediump sampler2DArray uTex;').replace('#include <map_fragment>', `diffuseColor.rgb *= texture(uTex, vec3(vW / 4., ${type}.)).rgb;`);
  };
  m.customProgramCacheKey = () => 'floor' + type; mats.set(type, m); return m;
}
/** What is left of the floor of storey k, in the game's coordinates, splintered where it broke. */
export function floorMesh(F: Floors, b: Tall, k: number, type: number) {
  const g = new THREE.Group(), s = b.stairs.find(q => q.k === k - 1);
  for (const { x0, z0, x1, z1 } of F.strips(b, k)) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.2, z1 - z0), [edge, edge, floorMat(type), edge, edge, edge]); m.castShadow = m.receiveShadow = true; m.position.set((x0 + x1) / 2 + k * OFF, -0.1, (z0 + z1) / 2); g.add(m);
  }
  if (b.left[k] < b.full[k]) {
    const kit = new Kit(); let n = 0;
    for (const p of F.fallen) if (levelOf(p) === k && F.tallAt(cellX(p), cellZ(p)) === b) for (const c of [p, p + 1, p + STRIDE, p + STRIDE + 1]) for (const [d, x, z] of [[1, 1, 0], [-1, -1, 0], [STRIDE, 0, 1], [-STRIDE, 0, -1]]) {
      if (!F.floorAt(cellX(c + d), cellZ(c + d)) || F.floorAt(cellX(c), cellZ(c))) continue;
      for (let i = 0; i < 5; i++) { const f = (a: number) => { const v = Math.sin((c % 9973) * 12.9898 + (d % 97) * 3.1 + i * 78.233 + a) * 43758.5453; return v - Math.floor(v); }, h = f(0), wide = 0.05 + f(7) * 0.1; if (f(3) < 0.25) continue; const l = 0.03 + h * h * 0.42, o = i * 0.1 - 0.2 + f(5) * 0.05, u = 0.25 - l / 2 + 0.02; kit.box(x ? l : wide, 0.05, x ? wide : l, flat(cellX(c)) + x * u + (x ? 0 : o), -0.045 - (i % 2) * 0.07, cellZ(c) + z * u + (x ? o : 0), i % 2 ? DARK : WOOD); n++; }
    }
    if (n) { const m = mesh(kit.build(), plain); m.position.x = k * OFF; g.add(m); }
  }
  if (s && !s.gone) g.add(rails(s, k)); return g;
}
/** Steps with a banister, on the storey they start from. */
export function stairMesh(s: Stairs) {
  const k = new Kit(), w = s.hi - s.lo, t = RUN / RISERS, r = STOREY / RISERS, out = s.open === 'hi' ? w / 2 - 0.04 : -w / 2 + 0.04, q = (s.axis === 'x' ? -1 : 1) * out * s.dir;
  if (s.gone) { // the bottom step and a snapped stringer are all that is left
    k.box(w - 0.04, r - 0.03, t, 0, r / 2, t / 2, DARK).box(w * 0.7, 0.045, t, -0.1, r, t / 2, WOOD, 0, 0.12).box(0.07, 0.16, 0.9, q * 0.9, 0.34, 0.5, DARK, -0.6).box(0.07, 0.16, 0.5, -q * 0.9, 0.2, 0.4, DARK, -0.45);
    const m = mesh(k.build(), plain); place(m, s, s.k); return m;
  }
  for (let i = 0; i < RISERS; i++) { const y = r * (i + 1); k.box(w - 0.04, y - 0.03, t, 0, (y - 0.03) / 2, t * (i + 0.5), DARK).box(w, 0.045, t + 0.03, 0, y - 0.022, t * (i + 0.5) - 0.015, i % 2 ? WOOD : 0x82623f); if (i % 2 === 0) k.box(0.035, 0.85, 0.035, q, y + 0.42, t * (i + 0.5), RAIL); }
  const len = Math.hypot(RUN, STOREY); k.box(0.07, 0.06, len, q, STOREY / 2 + 0.95, RUN / 2, RAIL, -Math.atan2(STOREY, RUN));
  const m = mesh(k.build(), plain); place(m, s, s.k); return m;
}
/** The banister round the opening upstairs. */
function rails(s: Stairs, lv: number) {
  const k = new Kit(), w = s.hi - s.lo, out = s.open === 'hi' ? w / 2 : -w / 2, q = (s.axis === 'x' ? -1 : 1) * out * s.dir;
  k.box(0.07, 0.06, RUN, q, 0.95, RUN / 2, RAIL).box(w, 0.06, 0.07, 0, 0.95, -0.04, RAIL); for (let i = 0; i <= 12; i++) k.box(0.035, 0.95, 0.035, q, 0.47, RUN * i / 12, RAIL); for (let i = 0; i <= 3; i++) k.box(0.035, 0.95, 0.035, w * (i / 3 - 0.5), 0.47, -0.04, RAIL);
  const m = mesh(k.build(), plain); place(m, s, lv); return m;
}
/** The models climb towards +z from the first step. */
function place(m: THREE.Mesh, s: Stairs, lv: number) { const v = (s.lo + s.hi) / 2; m.position.set((s.axis === 'x' ? s.at : v) + lv * OFF, 0, s.axis === 'x' ? v : s.at); m.rotation.y = s.axis === 'x' ? s.dir * Math.PI / 2 : s.dir > 0 ? 0 : Math.PI; }
