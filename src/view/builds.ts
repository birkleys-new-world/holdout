// Draws the defences players put up, and the ghost of the one being placed.
import * as THREE from 'three';
import { flat } from '../sim/levels.ts';
import { apart, lift, shown, up } from './storeys.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cellAt } from '../sim/structures.ts';
import { level } from '../sim/levels.ts';
import { spot } from '../sim/cars.ts';
import { FLOOD, footprint, tipOf, yawOf, type Built, type PlaceKind } from '../sim/builds.ts';
import { Rng } from '../sim/rng.ts';
import type { Sim } from '../sim/sim.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { boxGeo, generatorGeo } from './models.ts';
import { furnishGeo, lampBulbGeo, stoveGlowGeo, storeGeo } from './basegeo.ts';

/** Lit by a running generator? (builds.ts) */
export const lampOn = (sim: Sim, b: Built) => (sim.builds as Sim['builds'] & { lampOn?(b: Built): boolean }).lampOn?.(b) ?? false;
/** A lamp's light: how high it hangs, how far it reaches and how wide. It borrows one of the floodlights' lights. */
const LAMP = { y: 1.42, range: 7, angle: 1.35 };
const GEO: Record<PlaceKind, () => THREE.BufferGeometry> = {
  ...furnishGeo, ...storeGeo,
  benchkit: () => boxGeo.bench(),
  sandbag: () => {
    const k = new Kit(), r = new Rng(5), C = [0x8f8059, 0x9c8c63, 0x857650, 0xa0916a];
    for (let y = 0; y < 5; y++) for (let i = 0; i < (y % 2 ? 4 : 3); i++) { const w = y % 2 && (i === 0 || i === 3) ? 0.25 : 0.5, x = y % 2 ? [-0.625, -0.25, 0.25, 0.625][i] : -0.5 + i * 0.5; k.round(w - 0.01, 0.21, 0.4, 0.085, x, 0.1 + y * 0.188, r.range(-0.02, 0.02), C[r.int(4)], 0, r.range(-0.06, 0.06), r.range(-0.03, 0.03)); }
    return k.build();
  },
  wire: () => {
    const k = new Kit(), r = new Rng(8);
    for (const x of [-0.95, 0, 0.95]) for (const z of [-0.3, 0.3]) k.cyl(0.025, 0.025, 0.75, x, 0.36, z, 0x5d4a35, r.range(-0.1, 0.1), 0, r.range(-0.1, 0.1), 6);
    for (const z of [-0.26, 0.26]) for (let i = 0; i < 11; i++) k.ring(0.3, 0.011, -0.95 + i * 0.19, 0.33, z, i % 3 ? 0x9a9c98 : 0x86604a, r.range(-0.2, 0.2), Math.PI / 2 + r.range(-0.55, 0.55));
    for (let i = 0; i < 46; i++) k.box(0.05, 0.008, 0.008, r.range(-0.95, 0.95), r.range(0.08, 0.62), r.range(-0.5, 0.5), 0xb4b6b2, r.range(0, 3), r.range(0, 3), r.range(0, 3));
    return k.build();
  },
  spikes: () => {
    const k = new Kit(), r = new Rng(3); for (const z of [-0.14, 0.14]) k.box(1.96, 0.05, 0.13, 0, 0.03, z, 0x7d5f3e); for (const x of [-0.8, 0, 0.8]) k.box(0.1, 0.04, 0.44, x, 0.06, 0, 0x6a4f33);
    for (let i = 0; i < 32; i++) k.cyl(0.001, 0.013, 0.2, -0.93 + (i % 16) * 0.124, 0.14, i < 16 ? -0.14 : 0.14, 0xb9bcb8, r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3), 5); return k.build();
  },
  cans: () => {
    const k = new Kit(); for (const x of [-1.2, 1.2]) k.cyl(0.02, 0.025, 0.5, x, 0.25, 0, 0x6a4f33, 0, 0, 0, 6); k.box(2.4, 0.01, 0.01, 0, 0.42, 0, 0xcfc8b0);
    for (let i = 0; i < 7; i++) { const x = -0.96 + i * 0.32; k.cyl(0.045, 0.045, 0.12, x, 0.31, 0, [0xb9bcb8, 0xa8402e, 0xb9bcb8, 0x55803f][i % 4], 0.12, 0, (i % 3 - 1) * 0.2, 9); k.box(0.005, 0.06, 0.005, x, 0.39, 0, 0xcfc8b0); } return k.build();
  },
  generator: generatorGeo,
  rope: () => { const k = new Kit(); for (let i = 0; i < 5; i++) k.ring(0.17 - i * 0.012, 0.022, 0, 0.03 + i * 0.035, 0, i % 2 ? 0xb59a68 : 0xa58b5c, Math.PI / 2); return k.box(0.05, 0.05, 0.55, 0, 0.08, 0.38, 0xb59a68).build(); },
  flood: () => { // a twin work light on a tripod, shining towards +z
    const k = new Kit(); for (let i = 0; i < 3; i++) { const a = i * 2.094 + Math.PI; k.cyl(0.016, 0.016, 0.98, Math.sin(a) * 0.19, 0.45, Math.cos(a) * 0.19, 0x33363a, -0.41 * Math.cos(a), 0, 0.41 * Math.sin(a), 6); }
    k.cyl(0.02, 0.02, 1.15, 0, 1.4, 0, 0x4a4e52, 0, 0, 0, 6).box(0.72, 0.04, 0.04, 0, 1.95, 0, 0x33363a);
    for (const x of [-0.2, 0.2]) k.box(0.32, 0.24, 0.1, x, FLOOD.y, 0.05, 0xc99a24, FLOOD.tip).box(0.36, 0.02, 0.16, x, FLOOD.y + 0.13, 0.05, 0x2b2d2f, FLOOD.tip);
    return k.build();
  },
};
const lampGlass = () => { const k = new Kit(); for (const x of [-0.2, 0.2]) k.box(0.27, 0.19, 0.012, x, FLOOD.y - 0.016, 0.106, 0xffffff, FLOOD.tip); return k.build(); };
/** Where a floodlight shines, in the same form as a flashlight's beam. */
export interface Beam { from: THREE.Vector3; dir: THREE.Vector4; /** what to add to x for where the game keeps it */ off?: number }
/** A rope tied on inside, over the sill or the edge and down. It hangs towards +z. */
function hanging(sim: Sim, b: Built) {
  const d = sim.builds.drop(b), h = d?.h ?? 1, out = d ? Math.hypot(d.x - flat(b.x), d.z - b.z) : 1, n = cellAt(b.x + Math.sin(yawOf('rope', b.turn)) * 0.5, b.z + Math.cos(yawOf('rope', b.turn)) * 0.5), sill = sim.st.windowAt.has(n) ? 1.0 : sim.st.cells.get(n)?.[0] ? 0.52 : 0.04, p: THREE.Vector3[] = [];
  p.push(new THREE.Vector3(0.12, 0.03, -0.1), new THREE.Vector3(-0.1, 0.04, 0.02), new THREE.Vector3(0, sill * 0.6 + 0.03, 0.2), new THREE.Vector3(0, sill + 0.03, 0.42), new THREE.Vector3(0, sill + 0.02, 0.62), new THREE.Vector3(0, sill - 0.3, Math.max(0.72, out - 0.12)));
  for (let y = 0.4; y < h - 0.2; y += 0.6) p.push(new THREE.Vector3(Math.sin(y * 2.1) * 0.02, sill * 0 - y, out - 0.1)); p.push(new THREE.Vector3(0.05, -h + 0.05, out - 0.05), new THREE.Vector3(0.3, -h + 0.03, out + 0.12));
  const g: THREE.BufferGeometry[] = [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 26 + Math.round(h * 8), 0.034, 6)];
  for (let y = 0.5; y < h - 0.2; y += 0.55) { const k = new THREE.SphereGeometry(0.062, 7, 5); k.translate(Math.sin(y * 2.1) * 0.02, -y, out - 0.1); g.push(k); } return mergeGeometries(g)!; // knots to hold on to
}
const POOL = 4;
export class BuildView {
  private scene: THREE.Scene; private geos = new Map<PlaceKind, THREE.BufferGeometry>(); private at = new Map<number, THREE.Mesh>();
  private mats = [0xffffff, 0xd0c8bc, 0xa2978a, 0x74695e].map(color => vmat({ roughness: 0.85, color }));
  private ok = new THREE.MeshBasicMaterial({ color: 0x8fd06a, transparent: true, opacity: 0.45, depthWrite: false }); private bad = new THREE.MeshBasicMaterial({ color: 0xd4513d, transparent: true, opacity: 0.45, depthWrite: false });
  private ghost: THREE.Mesh | null = null; private kind: PlaceKind | null = null;
  /** A fixed number of real lights, handed to the nearest lamps: adding lights would recompile every shader. */
  private lights: THREE.SpotLight[] = []; private glass: THREE.BufferGeometry | null = null; private cold = new THREE.MeshBasicMaterial({ color: 0x3a3d3e }); private hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.3, 3.5) });
  private bulb: THREE.BufferGeometry | null = null; private stove: THREE.BufferGeometry | null = null; private warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.1, 1.3) }); private ember = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.9, 0.25) });
  private cords: THREE.Mesh | null = null; private cordKey = ''; private wedge: THREE.Mesh;
  private hemp = new THREE.MeshStandardMaterial({ color: 0xb59a68, roughness: 0.95 });
  /** Where a car is drawn at the moment. */ car: ((id: number) => { x: number; z: number; yaw: number } | null) | null = null;
  beams: Beam[] = Array.from({ length: POOL }, () => ({ from: new THREE.Vector3(), dir: new THREE.Vector4() }));
  constructor(scene: THREE.Scene) {
    this.scene = scene;
    for (let i = 0; i < POOL; i++) { const l = new THREE.SpotLight(0xe6efff, 0, FLOOD.range, FLOOD.angle, 0.5, 1.15); this.lights.push(l); scene.add(l, l.target); }
    const g = new THREE.CircleGeometry(FLOOD.range * 0.45, 24, Math.PI / 2 - FLOOD.angle * 0.9, FLOOD.angle * 1.8); g.rotateX(Math.PI / 2); // opens towards +z
    this.wedge = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xf2e9c0, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide })); this.wedge.position.y = 0.05;
  }
  private geo(k: PlaceKind) { let g = this.geos.get(k); if (!g) this.geos.set(k, g = GEO[k]()); return g; }
  /** fx, fz: what the camera looks at. dark: 0 by day to 1 at night. */
  private power(sim: Sim, time: number, fx: number, fz: number, dark: number) {
    const cables = sim.builds.cables.filter(c => c.l.kind === 'flood'), on = cables.filter(c => c.g.on).map(c => ({ ...c, d: apart(c.l.x, c.l.z, fx, fz) })).filter(c => c.d < 46).sort((a, b) => a.d - b.d);
    const lit = new Set(on.map(c => c.l.id)); for (const [id, m] of this.at) if (m.children[0] && sim.builds.list.get(id)?.kind === 'flood') (m.children[0] as THREE.Mesh).material = lit.has(id) ? this.hot : this.cold;
    const lamps: { u: Built; d: number }[] = [];
    for (const b of sim.builds.list.values()) if (b.kind === 'lamp') { const lit = lampOn(sim, b), bulb = this.at.get(b.id)?.children[0] as THREE.Mesh | undefined; if (bulb) bulb.material = lit ? this.warm : this.cold; const d = apart(b.x, b.z, fx, fz); if (lit && d < 30) lamps.push({ u: b, d }); }
    // Headlights share the lamps: the nearest win.
    const cars = sim.cars.filter(c => c.lights && c.battery && !sim.garage.gone(c)).map(c => ({ c, d: Math.hypot(c.x - fx, c.z - fz) - 12 })).filter(o => o.d < 46), all = [...on.map(l => ({ l, d: l.d })), ...cars, ...lamps].sort((a, b) => a.d - b.d);
    this.lights.forEach((s, i) => {
      const it = all[i], b = this.beams[i], lamp = !!it && 'u' in it; s.angle = lamp ? LAMP.angle : FLOOD.angle; s.distance = lamp ? LAMP.range : FLOOD.range; // uniforms only: nothing recompiles
      if (it && 'u' in it) { // straight down from under the shade
        s.position.set(it.u.x, LAMP.y, it.u.z); lift(s.position); s.target.position.set(s.position.x, s.position.y - 1, s.position.z + 0.01); s.intensity = 5 + 14 * dark; s.color.set(0xffd9a0); b.dir.w = 0; return;
      }
      if (it && 'c' in it) {
        const o = this.car?.(it.c.id) ?? it.c, q = spot(o, 0, 2.5); b.from.set(q.x, 0.75, q.z); b.off = 0; b.dir.set(Math.sin(o.yaw), -0.06, Math.cos(o.yaw), 1);
        s.position.copy(b.from); s.target.position.set(q.x + b.dir.x * 5, 0.45, q.z + b.dir.z * 5); s.intensity = 40 + 480 * dark; s.color.set(0xfff0d2); return;
      }
      s.color.set(0xe6efff); const c = it && 'l' in it ? it.l : null; if (!c) { s.intensity = 0; b.dir.w = 0; return; }
      const a = yawOf('flood', c.l.turn), tip = tipOf(level(c.l.x)), h = Math.cos(tip); b.from.set(c.l.x + Math.sin(a) * 0.15, FLOOD.y, c.l.z + Math.cos(a) * 0.15); b.off = c.l.x - flat(c.l.x); lift(b.from); b.dir.set(Math.sin(a) * h, -Math.sin(tip), Math.cos(a) * h, 1);
      const low = c.g.fuel <= 20 ? 0.7 + 0.3 * Math.sign(Math.sin(time * 13) + Math.sin(time * 7.3) + 0.6) : 1; // running on fumes
      s.position.copy(b.from); s.target.position.set(b.from.x + b.dir.x * 5, b.from.y + b.dir.y * 5, b.from.z + b.dir.z * 5); s.intensity = (35 + 190 * dark) * low;
    });
    const key = cables.map(c => `${c.g.id}-${c.l.id}`).join(); if (key === this.cordKey) return; this.cordKey = key;
    if (this.cords) { this.scene.remove(this.cords); this.cords.geometry.dispose(); this.cords = null; } if (!cables.length) return;
    const geos = cables.map(({ g, l }) => { // cables lie loosely on the ground
      const gx = flat(g.x), dx = flat(l.x) - gx, dz = l.z - g.z, w = Math.sin(l.id * 2.4) * 0.12, y0 = up(g.x, g.z), y1 = up(l.x, l.z); const at = (k: number, o: number) => new THREE.Vector3(gx + dx * k - dz * o * w, y0 + (y1 - y0) * k + 0.03, g.z + dz * k + dx * o * w);
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0, 0), at(0.25, 1), at(0.55, -0.7), at(0.8, 0.5), at(1, 0)]), 26, 0.017, 5);
    });
    this.cords = mesh(mergeGeometries(geos)!, this.cordMat, false); this.scene.add(this.cords);
  }
  private cordMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.6 });
  update(sim: Sim, time: number, fx: number, fz: number, dark: number) {
    for (const [id, b] of sim.builds.list) { let m = this.at.get(id); if (!m) { m = b.kind === 'rope' ? mesh(hanging(sim, b), this.hemp) : mesh(this.geo(b.kind), this.mats[0]); m.position.set(b.x, 0, b.z); lift(m.position); if (b.kind === 'flood') m.add(new THREE.Mesh(this.glass ??= lampGlass(), this.cold)); else if (b.kind === 'lamp') m.add(new THREE.Mesh(this.bulb ??= lampBulbGeo(), this.cold)); else if (b.kind === 'heater') m.add(new THREE.Mesh(this.stove ??= stoveGlowGeo(), this.ember)); this.at.set(id, m); this.scene.add(m); } if (b.kind === 'rope') { m.rotation.y = yawOf('rope', b.turn); continue; } m.visible = shown(b.x, b.z); this.wear(m, b); }
    for (const [id, m] of this.at) if (!sim.builds.list.has(id)) { this.scene.remove(m); if (m.material === this.hemp) m.geometry.dispose(); this.at.delete(id); }
    for (const b of sim.builds.list.values()) if (b.kind === 'generator') { const m = this.at.get(b.id)!; m.position.y = up(b.x, b.z) + (b.on ? Math.abs(Math.sin(time * 47)) * 0.008 : 0); }
    this.ember.color.setRGB(2.6, 0.9, 0.25).multiplyScalar(0.8 + 0.12 * Math.sin(time * 9) + 0.08 * Math.sin(time * 23)); // the stove draws
    this.power(sim, time, fx, fz, dark);
  }
  private wear(m: THREE.Mesh, b: Built) { m.material = this.mats[b.wear]; m.scale.y = 1 - b.wear * (b.kind === 'sandbag' || b.kind === 'wire' || b.kind === 'spikes' || b.kind === 'cans' ? 0.13 : 0.03); m.rotation.y = yawOf(b.kind, b.turn) + b.wear * 0.02; }
  /** Show where the thing would go; null hides it. */
  preview(kind: PlaceKind | null, x = 0, z = 0, turn = 0, ok = true) {
    if (kind !== this.kind) { if (this.ghost) this.scene.remove(this.ghost); this.ghost = null; this.kind = kind; if (kind) { this.ghost = new THREE.Mesh(this.geo(kind), this.ok); if (kind === 'flood') this.ghost.add(this.wedge); this.scene.add(this.ghost); } }
    if (!this.ghost || !kind) return;
    const f = footprint(kind, x, z, turn); lift(this.ghost.position.set(f.x, 0.02, f.z)); this.ghost.rotation.y = yawOf(kind, turn); this.ghost.material = ok ? this.ok : this.bad;
  }
}
