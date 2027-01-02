// What a quest puts in the world: the Butcher's leftovers, tracks and lair, the silent team's camp and the broken mast.
// The rules are in src/sim/quests.ts. Models are built the first time one is near, and shared after that.
import * as THREE from 'three';
import type { Sim } from '../sim/sim.ts';
import type { Site, SiteKind } from '../sim/quests.ts';
import { flat } from '../sim/levels.ts';
import { Rng } from '../sim/rng.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { up } from './storeys.ts';

const BLOOD = 0x4a0d0a, HIDE = 0x6e5238, BONE = 0xc4baa0, WOOD = 0x5a4430, STEEL = 0x767c78, DARK = 0x22262a, OLIVE = 0x4c5438, RUST = 0x6b4a34, EARTH = 0x2a221a;
/** A flat patch lying on the ground. */
const patch = (k: Kit, r: number, x: number, z: number, color: number, y = 0.012) => k.cyl(r, r, 0.01, x, y, z, color, 0, 0, 0, 9);
const bone = (k: Kit, r: Rng, x: number, z: number, y = 0.05) => k.cyl(0.022, 0.028, r.range(0.25, 0.5), x, y, z, BONE, Math.PI / 2, r.range(0, 6.283), 0, 5);

export const SITE_MODELS: Record<SiteKind, () => THREE.BufferGeometry> = {
  // A deer pulled apart in a wide red patch, and a smashed crate beside it.
  kill: () => {
    const k = new Kit(), r = new Rng(91);
    patch(k, 0.95, 0.1, 0, BLOOD); for (let i = 0; i < 14; i++) patch(k, r.range(0.07, 0.26), r.range(-1.9, 1.9), r.range(-1.6, 1.6), BLOOD, 0.014 + i * 0.0004);
    k.round(0.95, 0.34, 0.5, 0.15, -0.15, 0.2, 0, HIDE, 0, 0.35).round(0.4, 0.22, 0.3, 0.09, 0.6, 0.13, -0.35, HIDE, 0, 0.9).round(0.36, 0.17, 0.2, 0.07, 0.95, 0.1, -0.6, HIDE, 0, -0.4).round(0.5, 0.2, 0.34, 0.1, -0.15, 0.36, 0.03, BLOOD, 0, 0.35);
    for (const [x, z, a] of [[-0.6, 0.42, 0.5], [-0.35, 0.5, -0.2], [0.25, 0.45, 0.9], [-1.2, -0.7, 2]]) k.cyl(0.035, 0.05, 0.62, x, 0.07, z, HIDE, Math.PI / 2, a, 0, 5);
    for (let i = 0; i < 4; i++) k.cyl(0.018, 0.022, 0.34, -0.38 + i * 0.16, 0.4, 0.08, BONE, 0.7, 0.35, 0, 5); // ribs
    for (const s of [-1, 1]) k.cyl(0.012, 0.022, 0.4, 1.15, 0.06, -0.6 + s * 0.14, BONE, Math.PI / 2, s * 0.7, 0, 5); // antlers
    for (let i = 0; i < 7; i++) k.box(r.range(0.3, 0.7), 0.04, 0.09, r.range(0.9, 1.9), 0.03 + i * 0.008, r.range(0.4, 1.3), WOOD, 0, r.range(0, 3.14));
    return k.build();
  },
  // Bare feet twice the length of a man's, going along +z.
  prints: () => {
    const k = new Kit();
    for (let i = 0; i < 8; i++) {
      const s = i % 2 ? 1 : -1, x = s * 0.34, z = (i - 3.5) * 1.35;
      patch(k, 0.15, x, z - 0.2, EARTH); k.box(0.24, 0.01, 0.34, x + s * 0.02, 0.012, z, EARTH); patch(k, 0.2, x + s * 0.03, z + 0.17, EARTH, 0.014);
      for (let t = 0; t < 4; t++) patch(k, 0.07 - t * 0.008, x + s * (-0.14 + t * 0.12), z + 0.45 - t * 0.04, EARTH);
    }
    return k.build();
  },
  // A ring of dragged-in things round a bed of rags, and bones everywhere.
  lair: () => {
    const k = new Kit(), r = new Rng(53);
    patch(k, 2.3, 0, 0, EARTH, 0.008); patch(k, 0.6, 0.8, 0.5, BLOOD, 0.016);
    for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283 + r.range(-0.15, 0.15); if (i === 2) continue; k.cyl(0.16, 0.2, r.range(1.1, 1.9), Math.sin(a) * 2.35, 0.2 + (i % 3) * 0.1, Math.cos(a) * 2.35, WOOD, Math.PI / 2, a + Math.PI / 2 + r.range(-0.4, 0.4), 0, 6); }
    k.round(0.12, 1.05, 0.85, 0.05, -2, 0.42, 0.6, RUST, 0, 0.3, 0.9).cyl(0.34, 0.34, 0.95, 1.7, 0.34, -1.5, OLIVE, 0, 0.6, Math.PI / 2, 8); // a car door and a barrel
    for (let i = 0; i < 12; i++) k.round(r.range(0.5, 0.9), 0.14, r.range(0.35, 0.7), 0.06, r.range(-0.9, 0.6), 0.08 + r.range(0, 0.12), r.range(-1, 0.4), i % 3 ? 0x4d463c : 0x5a2f28, 0, r.range(0, 3.14));
    for (let i = 0; i < 26; i++) { const a = r.range(0, 6.283), d = r.range(0.4, 2); bone(k, r, Math.sin(a) * d, Math.cos(a) * d); }
    for (const [x, z] of [[1.1, 0.9], [-0.3, 1.4], [1.5, 0.1]]) k.round(0.25, 0.2, 0.28, 0.1, x, 0.1, z, BONE); // skulls
    return k.build();
  },
  // A tent down on itself, two packs, and a fire long out.
  camp: () => {
    const k = new Kit(), r = new Rng(12);
    k.box(1.25, 0.06, 2.1, -1.65, 0.28, -0.2, OLIVE, 0, 0.25, 0.4).box(1.1, 0.06, 2.1, -0.65, 0.14, -0.45, 0x3d442c, 0, 0.25, -0.14).box(0.7, 0.05, 0.9, -1.1, 0.07, 0.9, OLIVE, 0, -0.35)
      .cyl(0.02, 0.02, 1.7, -1.3, 0.3, 0.2, STEEL, Math.PI / 2, 1.1, 0, 5);
    for (const [x, z, a, c] of [[0.5, -1.2, 0.5, 0x4a4a32], [1.55, -0.45, -0.8, 0x5a4a34]]) k.round(0.46, 0.34, 0.62, 0.12, x, 0.18, z, c, 0, a).round(0.34, 0.16, 0.2, 0.06, x, 0.4, z, DARK, 0, a);
    patch(k, 0.5, 0.75, 0.8, 0x1a1816, 0.014); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; k.round(0.2, 0.15, 0.18, 0.06, 0.75 + Math.sin(a) * 0.55, 0.07, 0.8 + Math.cos(a) * 0.55, 0x6f716c, 0, a); }
    for (let i = 0; i < 4; i++) k.cyl(0.035, 0.045, 0.6, 0.75, 0.05 + i * 0.015, 0.8, 0x14110e, Math.PI / 2, i * 0.8 + r.range(-0.2, 0.2), 0, 5);
    for (let i = 0; i < 5; i++) k.cyl(0.05, 0.05, 0.11, r.range(0, 1.8), 0.05, r.range(1.5, 2.1), STEEL, Math.PI / 2, r.range(0, 6.283), 0, 6); // tins
    return k.build();
  },
  // The control box stands at the front, where E works; the mast is behind it with its top snapped over.
  mast: () => {
    const k = new Kit(), Z = -1.4, H = 7.5, wide = (y: number) => 0.75 - y / H * 0.5;
    k.box(0.7, 0.9, 0.4, 0, 0.7, 0, OLIVE).box(0.74, 0.05, 0.44, 0, 1.17, 0, DARK).box(0.52, 0.6, 0.02, 0, 0.7, 0.21, 0x3a4130).box(0.08, 0.25, 0.08, -0.26, 0.12, 0, DARK).box(0.08, 0.25, 0.08, 0.26, 0.12, 0, DARK).box(0.06, 0.06, 1.1, 0.2, 0.05, -0.7, DARK);
    const lean = Math.atan(0.5 / H);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(0.035, 0.05, H, sx * (wide(0) + wide(H)) / 2, H / 2, Z + sz * (wide(0) + wide(H)) / 2, STEEL, -sz * lean, 0, sx * lean, 5);
    for (let i = 0; i < 6; i++) {
      const y = 0.4 + i * 1.3, w = wide(y), n = wide(y + 1.3), d = Math.hypot(w + n, 1.3), a = Math.atan2(w + n, 1.3);
      for (const s of [-1, 1]) { k.box(w * 2, 0.04, 0.04, 0, y, Z + s * w, RUST).box(0.04, 0.04, w * 2, s * w, y, Z, RUST); if (i < 5) { k.box(0.025, d, 0.025, 0, y + 0.65, Z + s * (w + n) / 2, STEEL, 0, 0, s * a).box(0.025, d, 0.025, s * (w + n) / 2, y + 0.65, Z, STEEL, s * a); } }
    }
    for (const x of [-0.22, 0.22]) k.cyl(0.03, 0.035, 2.6, 1.15 + x, H - 0.45, Z, RUST, 0, 0, -1.95, 5); // the snapped top, hanging
    for (let i = 0; i < 4; i++) k.box(0.04, 0.04, 0.44, 0.35 + i * 0.52, H - 0.02 - i * 0.2, Z, STEEL);
    k.cyl(0.34, 0.08, 0.16, 2.3, H - 0.95, Z, 0xaaa99c, 0.6, 0, 0.9, 8); // its dish
    for (const a of [0.8, 3.9, 5.5]) k.cyl(0.008, 0.008, 5.6, Math.sin(a) * 1.5, 2.45, Z + Math.cos(a) * 1.5, DARK, -Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55, 4);
    return k.build();
  },
};
const NEAR = 80, FAR = 100, BULB = new THREE.SphereGeometry(0.08, 8, 6);

export class QuestView {
  private things = new Map<number, THREE.Group>(); private geos = new Map<SiteKind, THREE.BufferGeometry>(); private mat = vmat({ roughness: 0.85, metalness: 0.08 }); private scene: THREE.Scene;
  private off = new THREE.MeshStandardMaterial({ color: 0x220a08 }); private lit = new THREE.MeshStandardMaterial({ color: 0x0a2210, emissive: 0x35ff5a, emissiveIntensity: 5 });
  constructor(scene: THREE.Scene) { this.scene = scene; }
  /** x, z: where the screen is looking from, as flat ground. */
  update(sim: Sim, x: number, z: number) {
    const q = sim.quests;
    for (const [id, g] of this.things) if (!q.sites.some(s => s.id === id)) { g.removeFromParent(); this.things.delete(id); }
    for (const s of q.sites) {
      const d = Math.hypot(flat(s.x) - flat(x), s.z - z); let g = this.things.get(s.id);
      if (d > FAR || !q.shown(s)) { if (g) g.visible = false; continue; }
      if (!g) { if (d > NEAR) continue; g = this.make(s); }
      g.visible = true; g.position.set(flat(s.x), up(s.x, s.z), s.z); g.rotation.y = s.yaw;
      if (s.kind === 'mast') (g.children[1] as THREE.Mesh).material = q.used(s) ? this.lit : this.off;
    }
  }
  private make(s: Site) {
    let geo = this.geos.get(s.kind); if (!geo) this.geos.set(s.kind, geo = SITE_MODELS[s.kind]());
    const g = new THREE.Group(); g.add(mesh(geo, this.mat, s.kind !== 'prints'));
    if (s.kind === 'mast') { const b = new THREE.Mesh(BULB, this.off); b.position.set(0, 1.26, 0); g.add(b); }
    this.things.set(s.id, g); this.scene.add(g); return g;
  }
}
