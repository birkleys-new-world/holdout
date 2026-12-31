// What a mission puts in the world: the strongbox, the medicine crate, the relay, the siren and the nest. The rules are in src/sim/missions.ts.
import * as THREE from 'three';
import type { Husk, MissionKind } from '../sim/missions.ts';
import type { Sim } from '../sim/sim.ts';
import { flat } from '../sim/levels.ts';
import { Rng } from '../sim/rng.ts';
import type { PlayerView } from './actors.ts';
import { SirenView } from './sirens.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { up } from './storeys.ts';

const STEEL = 0x59605c, DARK = 0x22262a, OLIVE = 0x4c5438, RUST = 0x6b4a34;
/** The crate, resting on y = 0. Also drawn in someone's arms. */
function crateGeo() {
  const k = new Kit().round(0.78, 0.46, 0.54, 0.03, 0, 0.25, 0, 0xb9b6a6).box(0.8, 0.05, 0.56, 0, 0.47, 0, 0x8f8d80).box(0.8, 0.05, 0.56, 0, 0.04, 0, 0x8f8d80);
  for (const z of [-0.275, 0.275]) k.box(0.24, 0.075, 0.012, 0, 0.27, z, 0xa8281d).box(0.075, 0.24, 0.012, 0, 0.27, z, 0xa8281d); k.box(0.3, 0.012, 0.095, 0, 0.5, 0, 0xa8281d).box(0.095, 0.012, 0.3, 0, 0.5, 0, 0xa8281d);
  for (const x of [-0.4, 0.4]) k.box(0.03, 0.035, 0.2, x * 1.03, 0.33, 0, DARK); return k.build();
}
/** A siren's control box against a wall, facing +z, with its cable running up the brickwork. */
function boxGeo() {
  const k = new Kit().box(0.62, 1, 0.36, 0, 1.05, 0, RUST).box(0.66, 0.05, 0.4, 0, 1.57, 0, DARK).box(0.5, 0.72, 0.02, 0, 1.05, 0.185, 0x7c5a40).box(0.05, 0.22, 0.05, 0.17, 1.05, 0.21, DARK).box(0.24, 0.15, 0.01, -0.08, 1.3, 0.197, 0xc9b23a);
  for (const x of [-0.24, 0.24]) k.box(0.07, 0.56, 0.07, x, 0.28, 0, DARK); return k.box(0.66, 0.05, 0.4, 0, 0.03, 0, 0x7a7a72).box(0.06, 0.9, 0.05, -0.2, 2.02, -0.16, DARK).build();
}
const MODELS: Partial<Record<MissionKind | 'sirenbox', () => THREE.BufferGeometry>> = {
  sirenbox: boxGeo,
  haul: crateGeo,
  strongbox: () => { const k = new Kit().round(1.2, 0.74, 0.76, 0.04, 0, 0.4, 0, OLIVE).box(1.24, 0.06, 0.8, 0, 0.62, 0, 0x3a4130).box(1.24, 0.07, 0.8, 0, 0.05, 0, 0x3a4130); for (const x of [-0.42, 0.42]) k.box(0.09, 0.8, 0.82, x, 0.41, 0, DARK).box(0.12, 0.13, 0.05, x, 0.6, 0.41, STEEL); return k.box(0.24, 0.2, 0.06, 0, 0.5, 0.4, DARK).box(0.17, 0.05, 0.02, 0, 0.54, 0.435, 0x7f8c80).box(0.62, 0.02, 0.12, 0, 0.78, 0.1, 0xc9b23a).cyl(0.05, 0.06, 0.06, 0.45, 0.8, -0.24, DARK).build(); },
  relay: () => {
    const k = new Kit().box(0.86, 1.25, 0.72, 0, 0.66, 0, STEEL).box(0.9, 0.06, 0.76, 0, 1.3, 0, DARK).box(0.7, 0.42, 0.02, 0, 0.98, 0.365, DARK).box(0.36, 0.2, 0.03, -0.12, 1.02, 0.37, 0x35524a);
    for (let i = 0; i < 4; i++) k.cyl(0.025, 0.025, 0.04, 0.16 + (i % 2) * 0.09, 0.95 + (i >> 1) * 0.1, 0.38, 0xb9b096, Math.PI / 2); for (let i = 0; i < 5; i++) k.box(0.6, 0.025, 0.02, 0, 0.3 + i * 0.07, 0.365, DARK);
    k.cyl(0.05, 0.07, 3.6, 0, 3.05, -0.2, 0x7d827e); for (const a of [0, 2.1, 4.2]) k.cyl(0.008, 0.008, 3.1, Math.sin(a) * 0.62, 2.5, -0.2 + Math.cos(a) * 0.62, 0x2a2a2a, Math.cos(a) * -0.42, 0, Math.sin(a) * 0.42);
    for (let i = 0; i < 4; i++) k.box(1.1 - i * 0.2, 0.03, 0.03, 0, 3.3 + i * 0.38, -0.2, 0x9a9f9a); return k.cyl(0.46, 0.12, 0.2, 0, 2.6, 0.02, 0xaaa99c, Math.PI / 2 - 0.35).cyl(0.012, 0.012, 0.4, 0, 2.68, 0.24, DARK, Math.PI / 2 - 0.35).build();
  },
  siren: () => {
    const k = new Kit().cyl(0.11, 0.15, 5, 0, 2.5, 0, 0x6c706c).box(0.62, 1, 0.36, 0, 1.05, 0.2, RUST).box(0.66, 0.05, 0.4, 0, 1.57, 0.2, DARK).box(0.5, 0.72, 0.02, 0, 1.05, 0.385, 0x7c5a40).box(0.05, 0.22, 0.05, 0.17, 1.05, 0.41, DARK).box(0.24, 0.15, 0.01, -0.08, 1.3, 0.397, 0xc9b23a).box(0.8, 0.12, 0.8, 0, 0.06, 0, 0x7a7a72);
    k.cyl(0.24, 0.24, 0.5, 0, 5.1, 0, DARK); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; k.cyl(0.24, 0.09, 0.44, Math.sin(a) * 0.42, 5.1, Math.cos(a) * 0.42, 0x8a3d2c, Math.PI / 2, a); } return k.cyl(0.06, 0.56, 0.2, 0, 5.46, 0, 0x55595a).build();
  },
  nest: () => { // bones, rags and what they dragged in
    const k = new Kit(), r = new Rng(77); for (let i = 0; i < 46; i++) { const a = r.range(0, 6.283), d = Math.sqrt(r.next()) * 1.5, h = Math.max(0.03, (1.5 - d) * 0.22 * r.range(0.6, 1.1)); k.round(r.range(0.25, 0.62), r.range(0.08, 0.2), r.range(0.14, 0.34), 0.04, Math.sin(a) * d, h, Math.cos(a) * d, r.pick([0x3b2320, 0x2c2a26, 0x4a3a30, 0x30343a, 0x46211c]), r.range(-0.3, 0.3), r.range(0, 6.28), r.range(-0.3, 0.3)); }
    for (let i = 0; i < 34; i++) { const a = r.range(0, 6.283), d = Math.sqrt(r.next()) * 1.9, h = 0.05 + Math.max(0, 1.5 - d) * 0.24; k.cyl(0.016, 0.02, r.range(0.2, 0.42), Math.sin(a) * d, h, Math.cos(a) * d, 0xb8ad92, Math.PI / 2 + r.range(-0.3, 0.3), r.range(0, 6.28), 0, 6); if (i % 5 === 0) k.round(0.16, 0.17, 0.2, 0.06, Math.sin(a + 1) * d * 0.7, h + 0.1, Math.cos(a + 1) * d * 0.7, 0xc4b99d, 0, r.range(0, 6)); } return k.build();
  },
};
/** Where its little lamp sits, and how big it is. */
const LAMP: Partial<Record<MissionKind | 'sirenbox', [number, number, number, number]>> = { sirenbox: [0, 1.66, 0, 0.07], strongbox: [0.45, 0.86, -0.24, 0.05], relay: [0.3, 1.39, 0.1, 0.06], siren: [0, 1.66, 0.2, 0.07] };

/** One of them as it stands there. */
class Thing {
  group = new THREE.Group(); private glow = new THREE.MeshStandardMaterial({ color: 0x220a08, emissive: 0xff2a12, emissiveIntensity: 0 });
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, kind: MissionKind | 'sirenbox') { this.group.add(mesh(geo, mat)); const l = LAMP[kind]; if (l) { const b = new THREE.Mesh(BULB, this.glow); b.position.set(l[0], l[1], l[2]); b.scale.setScalar(l[3]); this.group.add(b); } }
  light(on: number, green = false) { this.glow.emissive.setHex(green ? 0x35ff5a : 0xff2a12); this.glow.emissiveIntensity = on * 5; }
  free() { this.glow.dispose(); this.group.removeFromParent(); }
}
const BULB = new THREE.SphereGeometry(1, 10, 8);

export class MissionView {
  private things = new Map<number, Thing>(); private geos = new Map<MissionKind | 'sirenbox', THREE.BufferGeometry>(); private horns: SirenView; private mat = vmat({ roughness: 0.7, metalness: 0.1 }); private scene: THREE.Scene;
  constructor(scene: THREE.Scene) { this.scene = scene; this.horns = new SirenView(scene); }
  /** view: how a player is drawn, for the crate in their arms. */
  update(sim: Sim, time: number, view: (id: number) => PlayerView | undefined) {
    this.horns.update(sim);
    const { cur: m, left } = sim.missions, all: Husk[] = m ? [...left, m] : left;
    for (const [id, t] of this.things) if (!all.some(h => h.id === id)) { t.free(); this.things.delete(id); }
    for (const h of all) {
      const key = h.wall ? 'sirenbox' : h.kind, make = MODELS[key]; if (!make) continue; let t = this.things.get(h.id);
      if (!t) { let g = this.geos.get(key); if (!g) this.geos.set(key, g = make()); this.things.set(h.id, t = new Thing(g, this.mat, key)); this.scene.add(t.group); }
      const by = h === m && m.by ? view(m.by) : undefined; t.group.visible = !(h === m && m.car >= 0);
      if (by) { t.group.position.copy(by.load); t.group.rotation.y = by.loadYaw; } else { t.group.position.set(flat(h.x), up(h.x, h.z), h.z); t.group.rotation.y = h.yaw; }
      if (h !== m) { t.light(0); continue; } // dark now
      if (m.kind === 'relay') t.light(m.on ? 1 : +(time % 2 < 0.2), m.on && !m.alone); else t.light(m.kind === 'strongbox' && !m.on ? +(time % 1.6 < 0.12) : +(time % 0.6 < 0.3));
    }
  }
}
