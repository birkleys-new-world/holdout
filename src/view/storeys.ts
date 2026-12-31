// Upper storeys on screen. The simulation keeps storey k of a building k * OFF metres east (sim/floors.ts); everything that draws
// goes through here to put it back over the ground floor, and to leave out the storeys above whoever we are looking at.
import * as THREE from 'three';
import { boarded, HELIPAD, ROOFING, type Floors, type Stairs, type Tall } from '../sim/floors.ts';
import { flat, level, levelOf, OFF, STOREY } from '../sim/levels.ts';
import { STRIDE } from '../sim/config.ts';
import { cellAt, cellX, cellZ } from '../sim/structures.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { groundArray } from './textures.ts';
import { snowOnTop } from './soil.ts';

/** Whose eyes we look through: where they are, on which storey, and how high their floor is. inside: looking down a scope, so nothing is lifted off. */
export const eye = { floors: null as Floors | null, x: 0, z: 0, level: 0, base: 0, own: null as Tall | null, inside: false, /** on the stairs: how far the storey above has faded in, 0 to 1 */ rise: 0, /** the view from above, a dev tool: the highest storey shown in every building, or -1 when it is off */ cut: -1 };
/** How close you come before the storeys above you, and roofs, lift off: a couple of feet. */
export const LIFT = 1;
/** Height of the floor here above the street, stairs included. */
export const up = (x: number, z: number) => eye.floors ? eye.floors.height(x, z) : level(x) * STOREY;
/** Move a spot from where the game keeps it to where it is drawn. solid: its y already includes the steps it lies on. */
export function lift(v: THREE.Vector3, solid = false) { v.y += solid ? level(v.x) * STOREY : up(v.x, v.z); v.x = flat(v.x); return v; }
/** Metres apart on the map, whatever the storeys. */
export const apart = (ax: number, az: number, bx: number, bz: number) => Math.hypot(flat(ax) - flat(bx), az - bz);
interface Rect { x0: number; z0: number; x1: number; z1: number }
export const near = (b: Rect) => eye.cut >= 0 || !eye.inside && (Math.hypot(Math.max(0, b.x0 - eye.x, eye.x - b.x1), Math.max(0, b.z0 - eye.z, eye.z - b.z1)) < LIFT || covers(b));
/** Does it stand between you and the camera, which looks from the south at a slope of 1.8? */
function covers(b: Rect) {
  const gap = b.z0 - eye.z; if (gap < 0 || gap > 6 || eye.x < b.x0 - 0.4 || eye.x > b.x1 + 0.4) return false; const t = eye.floors?.tallAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  return eye.base + 0.7 + gap * 1.8 < (t && !t.down ? t.floors : 1) * STOREY + (t?.roof ? 0.5 : 1);
}
/** Is storey k of this building on screen? Next to it or in it, only up to the storey you are on. */
export const open = (b: Tall, k: number) => k <= eye.level || !near(b) || (eye.rise > 0 && b === eye.own && k === eye.level + 1);
/** Is a thing lying here on screen? */
export function shown(x: number, z: number) { const k = level(x); if (k <= eye.level) return true; const b = eye.floors?.whose(x, z); return !b || open(b, k); }
/** Hides marks on the floors above you. */
export const ceiling = new THREE.Plane(new THREE.Vector3(0, -1, 0), 99);
/** Call once a frame. x, z as the game has them; fall: how far above the floor they still are. */
export function look(floors: Floors, x: number, z: number, fall: number, inside: boolean) {
  eye.floors = floors; eye.x = flat(x); eye.z = z; eye.level = level(x); eye.base = up(x, z) + fall; eye.own = floors.whose(x, z) ?? null; eye.inside = inside;
  const s = floors.lane.get(cellAt(x, z)), a = s && s.k === eye.level && !inside ? floors.h(x, z) / STOREY : 0, k = Math.max(0, Math.min(1, (a - 0.08) / 0.76)); eye.rise = k * k * (3 - 2 * k);
  if (eye.cut >= 0) { eye.level = eye.cut; eye.rise = 0; }
  ceiling.constant = eye.cut >= 0 ? eye.cut * STOREY + 2.5 : inside ? 99 : (eye.level + (eye.rise > 0 ? 1 : 0)) * STOREY + 2.5;
  const b = eye.own; veil.x = b && eye.rise > 0 ? (eye.level + 1) * STOREY - 0.19 : 1e6; veil.y = eye.rise; veil.z = Math.random(); if (b) { const m = b.escape.length ? 1.9 : 0.3; veilBox.x = b.x0 - m; veilBox.y = b.z0 - m; veilBox.z = b.x1 + m; veilBox.w = b.z1 + m; } veilMe.x = eye.x; veilMe.y = z;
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
  m.customProgramCacheKey = () => 'floor' + type; if (type === ROOFING) snowOnTop(m); mats.set(type, m); return m;
}
/** What a storey is floored with. */
export const flooring = (b: Tall, k: number) => (b.roof && k === b.top) || b.decks.has(k) ? ROOFING : boarded(b) ? 4 : 5;
let pad: THREE.MeshStandardMaterial | undefined;
/** The landing mark on a hospital's roof, square by square, so that it goes wherever the roof does. */
function helipad(F: Floors, b: Tall, k: number) {
  if (!pad) {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!; g.strokeStyle = g.fillStyle = 'rgba(176,170,146,.8)'; g.lineWidth = 20; g.beginPath(); g.arc(256, 256, 236, 0, 7); g.stroke(); g.fillStyle = 'rgba(150,52,42,.8)'; g.fillRect(150, 130, 52, 252); g.fillRect(310, 130, 52, 252); g.fillRect(150, 230, 212, 52);
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900; i++) { const f = (n: number) => { const v = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); }; g.globalAlpha = 0.25 + f(3) * 0.5; g.fillRect(f(1) * 512, f(2) * 512, 2 + f(4) * 16, 2 + f(5) * 5); } // worn by the weather
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; pad = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  }
  const X = Math.round(b.x0 + b.x1) / 2, Z = Math.round(b.z0 + b.z1) / 2, pos: number[] = [], uv: number[] = [], nor: number[] = [], n = HELIPAD * 2;
  for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
    const x = X + i / 2, z = Z + j / 2; if (!F.floorAt(x + 0.25 + k * OFF, z + 0.25)) continue;
    for (const [u, v] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { pos.push(x + u / 2 + k * OFF, 0.012, z + v / 2); uv.push((i + u + n) / (2 * n), 1 - (j + v + n) / (2 * n)); nor.push(0, 1, 0); }
  }
  const g = new THREE.BufferGeometry(); for (const [name, a, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]] as [string, number[], number][]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, size)); const m = new THREE.Mesh(g, pad); m.receiveShadow = true; return m;
}
/** Panes of dirty glass in a mall's roof, over the openings in the floor below: flush with it, so that you can walk on them. */
function skylights(F: Floors, b: Tall, k: number, g: THREE.Group) {
  const kit = new Kit(), out = b.bare[k - 1]; let n = 0; for (const c of out ?? []) { const x = flat(cellX(c)), z = cellZ(c), i = Math.floor(x), j = Math.floor(z); if (x - i > 0.5 || z - j > 0.5 || !F.floorAt(x + k * OFF, z)) continue; kit.box(1, 0.02, 1, x + 0.5, 0.004, z + 0.5, 0x8b908c).box(0.9, 0.02, 0.9, x + 0.5, 0.009, z + 0.5, [0x2b3f45, 0x30464b, 0x263a40, 0x3a4d4c][((i * 7 + j * 13) % 4 + 4) % 4]); n++; }
  if (n) { const m = mesh(kit.build(), iron, false); m.position.x = k * OFF; g.add(m); }
}
/** What is left of the floor of storey k, in the game's coordinates, splintered where it broke. */
export function floorMesh(F: Floors, b: Tall, k: number, type: number) {
  const g = new THREE.Group();
  for (const { x0, z0, x1, z1 } of F.strips(b, k)) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.2, z1 - z0), [edge, edge, floorMat(type), edge, edge, edge]); m.castShadow = m.receiveShadow = true; m.position.set((x0 + x1) / 2 + k * OFF, -0.1, (z0 + z1) / 2); g.add(m);
  }
  if (type !== 5) for (const { x0, z0, x1, z1 } of F.strips(b, k, 5)) { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), floorMat(5)); m.receiveShadow = true; m.position.set((x0 + x1) / 2 + k * OFF, 0.006, (z0 + z1) / 2); g.add(m); } // tiled rooms
  if (b.left[k] < b.full[k]) {
    const kit = new Kit(); let n = 0;
    for (const p of F.fallen) if (levelOf(p) === k && F.tallAt(cellX(p), cellZ(p)) === b) for (const c of [p, p + 1, p + STRIDE, p + STRIDE + 1]) for (const [d, x, z] of [[1, 1, 0], [-1, -1, 0], [STRIDE, 0, 1], [-STRIDE, 0, -1]]) {
      if (!F.floorAt(cellX(c + d), cellZ(c + d)) || F.floorAt(cellX(c), cellZ(c))) continue;
      for (let i = 0; i < 5; i++) { const f = (a: number) => { const v = Math.sin((c % 9973) * 12.9898 + (d % 97) * 3.1 + i * 78.233 + a) * 43758.5453; return v - Math.floor(v); }, h = f(0), wide = 0.05 + f(7) * 0.1; if (f(3) < 0.25) continue; const l = 0.03 + h * h * 0.42, o = i * 0.1 - 0.2 + f(5) * 0.05, u = 0.25 - l / 2 + 0.02; kit.box(x ? l : wide, 0.05, x ? wide : l, flat(cellX(c)) + x * u + (x ? 0 : o), -0.045 - (i % 2) * 0.07, cellZ(c) + z * u + (x ? o : 0), i % 2 ? DARK : WOOD); n++; }
    }
    if (n) { const m = mesh(kit.build(), plain); m.position.x = k * OFF; g.add(m); }
  }
  if (b.kind === 'hospital' && k === b.top) g.add(helipad(F, b, k)); if (b.kind === 'mall' && k === b.top) skylights(F, b, k, g);
  for (const s of b.stairs) if (s.k === k - 1 && !s.gone) g.add(rails(s, k)); return g;
}
/** Is there still floor under the steps, a metres along? */
function stood(s: Stairs, F: Floors, a: number) { const u = s.at + s.dir * a, v = (s.lo + s.hi) / 2; return [-0.25, 0.25].every(o => F.floorAt((s.axis === 'x' ? u : v + o) + s.k * OFF, s.axis === 'x' ? v + o : u)); }
/** The mark stairs leave in the floor: a dark, sunken patch with a splintered rim, the line of each step still in it. */
function scar(k: Kit, s: Stairs, F: Floors, len: number, deep: number, rim: number) {
  const w = s.hi - s.lo, f = (i: number, n: number) => { const v = Math.sin(i * 12.9898 + n * 78.233 + s.at * 3.7 + s.lo) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0, n = Math.round(len * 2); i < n; i++) {
    const z = i * 0.5 + 0.25; if (!stood(s, F, z)) continue;
    k.box(w + 0.02, 0.01, 0.5, 0, 0.007, z, deep).box(w - 0.16, 0.006, 0.05, 0, 0.014, z - 0.12, rim).box(w * (0.5 + f(i, 1) * 0.35), 0.006, 0.03, (f(i, 2) - 0.5) * 0.3, 0.014, z + 0.13, 0x3a2f24);
    for (const x of [-1, 1]) k.box(0.06, 0.035, 0.44 + f(i, 3 + x) * 0.1, x * w / 2, 0.018, z, rim, 0, (f(i, 6 + x) - 0.5) * 0.12).box(0.03, 0.03, 0.1 + f(i, 9 + x) * 0.16, x * (w / 2 - 0.1 - f(i, 12 + x) * 0.2), 0.03, z, WOOD, 0, f(i, 15 + x) * 3);
  }
  if (stood(s, F, 0.25)) k.box(w, 0.035, 0.05, 0, 0.018, 0, rim); if (stood(s, F, len - 0.25)) k.box(w, 0.035, 0.05, 0, 0.018, len, rim);
}
/** Where a fire escape came down: scraped ground, and the bolts that held it. */
export function scrapeMesh(s: Stairs, F: Floors) {
  const k = new Kit(), w = s.hi - s.lo; scar(k, s, F, RUN, 0x1c1b1a, 0x5b5853); for (const z of [0.15, RUN - 0.2]) for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) k.box(0.16, 0.02, 0.16, x, 0.035, z, IRON).box(0.04, 0.22, 0.12, x, 0.13, z, RUST, 0.35);
  const m = mesh(k.build(), iron); place(m, s, s.k); return m;
}
/** Steps with a banister, on the storey they start from. */
export function stairMesh(s: Stairs, F: Floors) {
  const k = new Kit(), w = s.hi - s.lo, t = RUN / RISERS, r = STOREY / RISERS, out = s.open === 'hi' ? w / 2 - 0.04 : -w / 2 + 0.04, q = (s.axis === 'x' ? -1 : 1) * out * s.dir;
  if (s.gone) { // a hollow in the floor where they stood, the bottom step and the stubs of the stringers
    scar(k, s, F, RUN, 0x15110d, 0x6d5a45); if (!stood(s, F, 0)) { const m = mesh(k.build(), plain); place(m, s, s.k); return m; }
    k.box(w - 0.04, r - 0.03, t, 0, r / 2, t / 2, DARK).box(w * 0.7, 0.045, t, -0.1, r, t / 2, WOOD, 0, 0.12).box(0.07, 0.16, 0.9, q * 0.9, 0.34, 0.5, DARK, -0.6).box(0.07, 0.16, 0.5, -q * 0.9, 0.2, 0.4, DARK, -0.45);
    const m = mesh(k.build(), plain); place(m, s, s.k); return m;
  }
  if (s.plan.free) { const m = mesh(escalator(w).build(), iron); place(m, s, s.k); return m; }
  for (let i = 0; i < RISERS; i++) { const y = r * (i + 1); k.box(w - 0.04, y - 0.03, t, 0, (y - 0.03) / 2, t * (i + 0.5), DARK).box(w, 0.045, t + 0.03, 0, y - 0.022, t * (i + 0.5) - 0.015, i % 2 ? WOOD : 0x82623f); if (i % 2 === 0) k.box(0.035, 0.85, 0.035, q, y + 0.42, t * (i + 0.5), RAIL); }
  const len = Math.hypot(RUN, STOREY); k.box(0.07, 0.06, len, q, STOREY / 2 + 0.95, RUN / 2, RAIL, -Math.atan2(STOREY, RUN));
  const m = mesh(k.build(), plain); place(m, s, s.k); return m;
}
/** An escalator that stopped long ago: grooved steel steps between two solid sides, with a rubber handrail along each. */
function escalator(w: number) {
  const k = new Kit(), n = 11, t = RUN / n, r = STOREY / n, len = Math.hypot(RUN, STOREY), a = -Math.atan2(STOREY, RUN); k.box(w, 0.3, len, 0, STOREY / 2 - 0.26, RUN / 2, 0x4d5558, a);
  for (let i = 0; i < n; i++) { const y = r * (i + 1); k.box(w - 0.1, r, t, 0, y - r / 2, t * (i + 0.5), 0x2f3436).box(w - 0.12, 0.012, t - 0.02, 0, y, t * (i + 0.5), 0x596063).box(w - 0.12, 0.014, 0.03, 0, y + 0.002, t * i + 0.03, 0xb09a4e); for (let q = -3; q <= 3; q++) k.box(0.02, 0.008, t - 0.06, q * 0.11, y + 0.009, t * (i + 0.5) + 0.01, 0x767e81); }
  for (const q of [-w / 2 + 0.03, w / 2 - 0.03]) { k.box(0.06, 0.72, len, q, STOREY / 2 + 0.36, RUN / 2, 0x7f8a8c, a).box(0.09, 0.06, len + 0.06, q, STOREY / 2 + 0.78, RUN / 2, 0x1c1e1f, a).round(0.09, 0.8, 0.34, 0.04, q, 0.42, -0.1, 0x6a7476).box(0.095, 0.06, 0.34, q, 0.83, -0.1, 0x1c1e1f); }
  return k.box(w - 0.1, 0.02, 0.4, 0, 0.012, -0.22, 0x767e81);
}
const IRON = 0x3d4245, RUST = 0x5a4236, iron = vmat({ roughness: 0.6, metalness: 0.45 });
/** One flight of a fire escape: open iron treads between two stringers, with a rail on the outside. */
export function flightMesh(s: Stairs) {
  const k = new Kit(), w = s.hi - s.lo, n = 12, t = RUN / n, r = STOREY / n, out = s.open === 'hi' ? w / 2 - 0.03 : -w / 2 + 0.03, q = (s.axis === 'x' ? -1 : 1) * out * s.dir, len = Math.hypot(RUN, STOREY), a = -Math.atan2(STOREY, RUN);
  for (let i = 0; i < n; i++) { const y = r * (i + 1); for (const o of [-0.09, 0, 0.09]) k.box(w - 0.08, 0.025, 0.055, 0, y - 0.02, t * (i + 0.5) + o, i % 5 === 3 ? RUST : IRON); if (i % 3 === 0) k.box(0.03, 0.95, 0.03, q, y + 0.45, t * (i + 0.5), IRON); }
  for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) k.box(0.04, 0.16, len, x, STOREY / 2 + 0.02, RUN / 2, IRON, a); k.box(0.04, 0.04, len, q, STOREY / 2 + 1, RUN / 2, IRON, a).box(0.025, 0.025, len, q, STOREY / 2 + 0.6, RUN / 2, IRON, a);
  const m = mesh(k.build(), iron); place(m, s, s.k); return m;
}
/** Its landing: a grating on brackets, drawn along with the flight that leads up to it. */
export function landingMesh(s: Stairs) {
  const k = new Kit(), w = s.hi - s.lo, n = s.deck.length / 4, z0 = RUN, z1 = RUN + n, out = s.open === 'hi' ? w / 2 - 0.03 : -w / 2 + 0.03, q = (s.axis === 'x' ? -1 : 1) * out * s.dir;
  for (let x = -w / 2 + 0.04; x < w / 2; x += 0.092) k.box(0.03, 0.04, n, x, -0.03, (z0 + z1) / 2, x > 0.2 && x < 0.3 ? RUST : IRON); for (let z = z0 + 0.03; z < z1 + 0.01; z += 0.23) k.box(w, 0.03, 0.03, 0, -0.045, z, IRON);
  for (const y of [0.5, 0.98]) { k.box(0.04, 0.04, n, q, y, (z0 + z1) / 2, IRON); if (s.k) k.box(w, 0.04, 0.04, 0, y, z1 - 0.02, IRON); } for (let z = z0 + 0.02; z <= z1; z += (n - 0.04) / 3) k.box(0.035, 1, 0.035, q, 0.48, z, IRON);
  for (const z of [z0 + 0.1, z1 - 0.1]) k.box(0.05, 0.05, w * 1.35, 0, -0.45, z, IRON, 0, Math.PI / 2, 0).box(w, 0.06, 0.05, 0, -0.09, z, IRON);
  const m = mesh(k.build(), iron); place(m, s, s.k); m.position.y = STOREY; return m;
}
/** The banister round the opening upstairs. */
function rails(s: Stairs, lv: number) {
  if (s.plan.free) { const k = new Kit(), w = s.hi - s.lo; for (const q of [-w / 2, w / 2]) { k.box(0.05, 0.8, RUN, q, 0.42, RUN / 2, 0x7f8a8c).box(0.09, 0.06, RUN + 0.1, q, 0.86, RUN / 2, 0x1c1e1f); } k.box(w, 0.8, 0.05, 0, 0.42, -0.04, 0x7f8a8c).box(w, 0.06, 0.09, 0, 0.86, -0.04, 0x1c1e1f); const m = mesh(k.build(), iron); place(m, s, lv); return m; }
  const k = new Kit(), w = s.hi - s.lo, out = s.open === 'hi' ? w / 2 : -w / 2, q = (s.axis === 'x' ? -1 : 1) * out * s.dir;
  k.box(0.07, 0.06, RUN, q, 0.95, RUN / 2, RAIL).box(w, 0.06, 0.07, 0, 0.95, -0.04, RAIL); for (let i = 0; i <= 12; i++) k.box(0.035, 0.95, 0.035, q, 0.47, RUN * i / 12, RAIL); for (let i = 0; i <= 3; i++) k.box(0.035, 0.95, 0.035, w * (i / 3 - 0.5), 0.47, -0.04, RAIL);
  const m = mesh(k.build(), plain); place(m, s, lv); return m;
}
/** The models climb towards +z from the first step. */
function place(m: THREE.Mesh, s: Stairs, lv: number) { const v = (s.lo + s.hi) / 2; m.position.set((s.axis === 'x' ? s.at : v) + lv * OFF, 0, s.axis === 'x' ? v : s.at); m.rotation.y = s.axis === 'x' ? s.dir * Math.PI / 2 : s.dir > 0 ? 0 : Math.PI; }
