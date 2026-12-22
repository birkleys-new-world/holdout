// Draws the defences players put up, and the ghost of the one being placed.
import * as THREE from 'three';
import { footprint, type Built, type PlaceKind } from '../sim/builds.ts';
import { Rng } from '../sim/rng.ts';
import type { Sim } from '../sim/sim.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { boxGeo } from './models.ts';

const GEO: Record<PlaceKind, () => THREE.BufferGeometry> = {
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
};
export class BuildView {
  private scene: THREE.Scene; private geos = new Map<PlaceKind, THREE.BufferGeometry>(); private at = new Map<number, THREE.Mesh>();
  private mats = [0xffffff, 0xd0c8bc, 0xa2978a, 0x74695e].map(color => vmat({ roughness: 0.85, color }));
  private ok = new THREE.MeshBasicMaterial({ color: 0x8fd06a, transparent: true, opacity: 0.45, depthWrite: false }); private bad = new THREE.MeshBasicMaterial({ color: 0xd4513d, transparent: true, opacity: 0.45, depthWrite: false });
  private ghost: THREE.Mesh | null = null; private kind: PlaceKind | null = null;
  constructor(scene: THREE.Scene) { this.scene = scene; }
  private geo(k: PlaceKind) { let g = this.geos.get(k); if (!g) this.geos.set(k, g = GEO[k]()); return g; }
  update(sim: Sim) {
    for (const [id, b] of sim.builds.list) { let m = this.at.get(id); if (!m) { m = mesh(this.geo(b.kind), this.mats[0]); m.position.set(b.x, 0, b.z); this.at.set(id, m); this.scene.add(m); } this.wear(m, b); }
    for (const [id, m] of this.at) if (!sim.builds.list.has(id)) { this.scene.remove(m); this.at.delete(id); }
  }
  private wear(m: THREE.Mesh, b: Built) { m.material = this.mats[b.wear]; m.scale.y = 1 - b.wear * 0.13; m.rotation.y = (b.turn ? Math.PI / 2 : 0) + b.wear * 0.02; }
  /** Show where the thing would go; null hides it. */
  preview(kind: PlaceKind | null, x = 0, z = 0, turn = 0, ok = true) {
    if (kind !== this.kind) { if (this.ghost) this.scene.remove(this.ghost); this.ghost = null; this.kind = kind; if (kind) { this.ghost = new THREE.Mesh(this.geo(kind), this.ok); this.scene.add(this.ghost); } }
    if (!this.ghost || !kind) return;
    const f = footprint(kind, x, z, turn); this.ghost.position.set(f.x, 0.02, f.z); this.ghost.rotation.y = turn ? Math.PI / 2 : 0; this.ghost.material = ok ? this.ok : this.bad;
  }
}
