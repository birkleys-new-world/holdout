// Every model in the game, built in code. Local origins match the simulation's colliders.
import * as THREE from 'three';
import type { AttId } from '../sim/config.ts';
import type { ContainerKind, Gun, Item, ItemId } from '../sim/items.ts';
import { Rng } from '../sim/rng.ts';
import type { PropKind } from '../sim/sim.ts';
import type { Roof } from '../sim/structures.ts';
import { Kit, mesh } from './geo.ts';

export const propGeo: Record<PropKind, () => THREE.BufferGeometry> = {
  wreck: () => { // a burnt-out car: crushed roof, sprung bonnet, bare rims, one wheel gone
    const soot = 0x191715, rust = 0x3b2216, ash = 0x2b2825, k = new Kit()
      .round(1.72, 0.44, 4.15, 0.1, 0, 0.02, 0, soot).round(1.5, 0.3, 1.9, 0.1, 0.05, 0.3, -0.3, 0x0d0c0b, 0.05, 0, 0.05).round(1.42, 0.05, 1.5, 0.02, 0.06, 0.46, -0.32, rust, 0.08, 0, 0.07)
      .box(1.3, 0.04, 1.05, -0.05, 0.42, 1.35, rust, -0.42, 0.06).box(1.2, 0.18, 0.8, 0, 0.18, 1.3, 0x0a0909).box(1.45, 0.04, 0.8, 0, 0.27, -1.6, ash, 0.1, 0, -0.04)
      .box(0.03, 0.34, 1.1, 0.9, 0.05, -0.2, rust, 0, 0.16).box(0.03, 0.3, 1, -0.87, 0.08, 0.3, ash, 0, -0.05).box(1.7, 0.1, 0.1, 0.1, -0.12, 2.12, ash, 0, 0.09);
    for (let i = 0; i < 9; i++) k.box(0.25 + (i % 3) * 0.12, 0.02, 0.3 + (i % 2) * 0.2, ((i * 37) % 13) / 13 * 1.3 - 0.65, 0.245, ((i * 53) % 17) / 17 * 3.6 - 1.8, i % 2 ? 0x4a2a18 : 0x23201d, 0, i);
    for (const [a, b] of [[-1, -1.35], [1, -1.35], [-1, 1.35]]) k.cyl(0.25, 0.25, 0.18, a * 0.8, -0.24, b, 0x24211f, 0, 0, Math.PI / 2, 14).cyl(0.12, 0.12, 0.2, a * 0.8, -0.24, b, 0x4a3022, 0, 0, Math.PI / 2, 10);
    for (const b of [-1.35, 1.35]) k.box(1.5, 0.07, 0.1, 0, -0.23, b, 0x4a3022); // underneath, for when it lands on its roof
    k.box(0.14, 0.07, 2.6, 0, -0.22, 0, 0x33251c).box(0.07, 0.07, 2.4, 0.4, -0.22, -0.7, 0x57402e).round(0.8, 0.12, 0.6, 0.04, -0.3, -0.23, -1.75, 0x2d2622).box(0.6, 0.14, 0.55, 0, -0.21, 1.5, 0x100f0e);
    return k.cyl(0.05, 0.05, 0.4, 0.75, -0.24, 1.35, 0x24211f, 0, 0, Math.PI / 2, 8).build();
  },
  crate: () => { const k = new Kit().box(0.68, 0.68, 0.68, 0, 0, 0, 0x8a6a44); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.72, 0.09, 0.09, 0, a * 0.315, b * 0.315, 0x6d5133).box(0.09, 0.72, 0.09, a * 0.315, 0, b * 0.315, 0x6d5133).box(0.09, 0.09, 0.72, a * 0.315, b * 0.315, 0, 0x6d5133); return k.box(0.07, 0.05, 0.85, 0, 0.33, 0, 0x6d5133, 0, 0.78).build(); },
  barrel: () => new Kit().cyl(0.28, 0.28, 0.86, 0, 0, 0, 0x8f2f20, 0, 0, 0, 20).cyl(0.295, 0.295, 0.04, 0, 0.15, 0, 0x6d2216, 0, 0, 0, 20).cyl(0.295, 0.295, 0.04, 0, -0.15, 0, 0x6d2216, 0, 0, 0, 20).cyl(0.29, 0.29, 0.03, 0, 0.42, 0, 0xb9a23a, 0, 0, 0, 20).cyl(0.24, 0.24, 0.035, 0, 0.425, 0, 0x7a281b, 0, 0, 0, 20).cyl(0.04, 0.04, 0.04, 0.12, 0.44, 0, 0x222222).build(),
  table: () => { const k = new Kit().box(1.3, 0.06, 0.8, 0, 0.35, 0, 0x7a5636); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.07, 0.7, 0.07, a * 0.57, -0.03, b * 0.32, 0x5c3f27); return k.build(); },
  chair: () => { const k = new Kit().box(0.42, 0.05, 0.42, 0, 0.02, 0, 0x805b3a).box(0.42, 0.4, 0.04, 0, 0.25, -0.19, 0x6e4c2f); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.045, 0.45, 0.045, a * 0.18, -0.22, b * 0.18, 0x5c3f27); return k.build(); },
  sofa: () => new Kit().round(1.9, 0.36, 0.84, 0.05, 0, -0.2, 0, 0x4f5a4c).round(1.9, 0.42, 0.22, 0.06, 0, 0.17, -0.31, 0x465044).round(0.2, 0.3, 0.84, 0.06, -0.85, 0.1, 0, 0x465044).round(0.2, 0.3, 0.84, 0.06, 0.85, 0.1, 0, 0x465044).round(0.74, 0.14, 0.58, 0.05, -0.38, 0.05, 0.1, 0x5d6a59).round(0.74, 0.14, 0.58, 0.05, 0.38, 0.05, 0.1, 0x5d6a59).build(),
  shelf: () => { const k = new Kit(); for (let i = 0; i < 4; i++) k.box(1.5, 0.035, 0.4, 0, -0.72 + i * 0.48, 0, 0x74563a); k.box(0.04, 1.5, 0.4, -0.74, 0, 0, 0x5f452d).box(0.04, 1.5, 0.4, 0.74, 0, 0, 0x5f452d); const r = new Rng(5), c = [0x96432f, 0x3f5f70, 0xa48e4c, 0x58704c, 0x8c8c84]; for (let i = 0; i < 3; i++) for (let a = -0.6; a < 0.65; a += 0.17) if (r.next() < 0.65) k.box(0.12, r.range(0.12, 0.3), 0.2, a, -0.58 + i * 0.48, r.range(-0.05, 0.05), r.pick(c)); for (let a = -0.6; a < 0.6; a += 0.24) if (r.next() < 0.6) k.box(0.18, 0.14, 0.24, a, 0.8, 0, r.pick(c)); return k.build(); },
  bed: () => new Kit().box(1.4, 0.25, 0.9, 0, -0.17, 0, 0x5a4029).round(1.34, 0.24, 0.84, 0.06, 0, 0.06, 0, 0x8f8a7c).round(0.9, 0.1, 0.87, 0.04, 0.2, 0.15, 0, 0x5b4a50).round(0.3, 0.12, 0.6, 0.05, -0.48, 0.2, 0, 0xa8a496).build(),
  dbed: () => { // head against the wall, at -z
    const k = new Kit().box(1.46, 0.2, 1.94, 0, -0.18, 0, 0x5a4029).box(1.5, 0.62, 0.06, 0, 0.01, -0.97, 0x6a4c31).round(1.42, 0.24, 1.86, 0.07, 0, 0.03, 0.03, 0xa39d8c).round(1.47, 0.1, 1.22, 0.04, 0, 0.13, 0.36, 0x46525e).round(1.47, 0.05, 0.24, 0.02, 0, 0.18, -0.2, 0x9aa0a0);
    for (const a of [-1, 1]) k.round(0.58, 0.13, 0.36, 0.06, a * 0.34, 0.2, -0.68, 0xc4bfae, 0, a * 0.06); return k.build(); },
  toilet: () => new Kit().round(0.38, 0.32, 0.16, 0.03, 0, 0.2, -0.23, 0xd2d3cd).round(0.4, 0.04, 0.18, 0.015, 0, 0.37, -0.23, 0xdcddd7).cyl(0.11, 0.09, 0.34, 0, -0.2, 0, 0xc6c7c1).cyl(0.19, 0.13, 0.16, 0, -0.02, 0.09, 0xd2d3cd).cyl(0.17, 0.17, 0.03, 0, 0.07, 0.1, 0xe0e1db).cyl(0.11, 0.11, 0.032, 0, 0.073, 0.11, 0x4a5658).cyl(0.02, 0.02, 0.02, 0.1, 0.4, -0.23, 0x9a9d9c).build(),
  basin: () => new Kit().cyl(0.07, 0.1, 0.68, 0, -0.08, -0.04, 0xc6c7c1).round(0.56, 0.16, 0.42, 0.05, 0, 0.33, 0, 0xd8d9d3).cyl(0.17, 0.14, 0.02, 0, 0.405, 0.03, 0x9fa7a8).cyl(0.015, 0.015, 0.14, 0, 0.46, -0.15, 0xb4b8b8).box(0.03, 0.02, 0.12, 0, 0.53, -0.1, 0xb4b8b8).build(),
  bath: () => { const k = new Kit().round(1.6, 0.12, 0.74, 0.05, 0, -0.22, 0, 0xc9cac4); for (const a of [-1, 1]) k.round(1.6, 0.5, 0.09, 0.03, 0, 0.02, a * 0.325, 0xd6d7d1).round(0.09, 0.5, 0.7, 0.03, a * 0.755, 0.02, 0, 0xd6d7d1);
    return k.box(1.42, 0.02, 0.56, 0, -0.12, 0, 0xaeb3ae).cyl(0.035, 0.035, 0.02, -0.5, -0.1, 0, 0x3a3d3d).cyl(0.018, 0.018, 0.16, -0.72, 0.34, 0, 0xa8acac).box(0.14, 0.025, 0.03, -0.66, 0.41, 0, 0xa8acac).build(); },
  coffee: () => { const k = new Kit().round(1, 0.05, 0.56, 0.02, 0, 0.17, 0, 0x6e4c2f).box(0.86, 0.03, 0.44, 0, -0.06, 0, 0x5c3f27); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.05, 0.36, 0.05, a * 0.44, -0.02, b * 0.22, 0x5c3f27); return k.box(0.24, 0.02, 0.17, -0.2, 0.205, 0.03, 0x8f8a72, 0, 0.3).cyl(0.04, 0.035, 0.08, 0.24, 0.235, -0.06, 0xb5b0a0).build(); },
  armchair: () => new Kit().round(0.82, 0.38, 0.8, 0.06, 0, -0.2, 0, 0x6b4a3a).round(0.8, 0.5, 0.2, 0.07, 0, 0.14, -0.3, 0x61422f).round(0.17, 0.3, 0.8, 0.06, -0.33, 0.06, 0, 0x61422f).round(0.17, 0.3, 0.8, 0.06, 0.33, 0.06, 0, 0x61422f).round(0.48, 0.12, 0.54, 0.05, 0, 0.03, 0.08, 0x7a5745).build(),
  plant: () => { const k = new Kit().cyl(0.17, 0.12, 0.28, 0, -0.26, 0, 0x8a5237).cyl(0.15, 0.15, 0.02, 0, -0.12, 0, 0x2c231b); for (let i = 0; i < 11; i++) { const a = i * 2.4, t = 0.35 + (i % 3) * 0.28; k.box(0.05, 0.42, 0.012, Math.sin(a) * 0.1 * (1 + t), 0.1, Math.cos(a) * 0.1 * (1 + t), i % 2 ? 0x55632f : 0x6d6b38, t, a); } return k.build(); },
  hay: () => { const k = new Kit().round(1.2, 0.7, 0.8, 0.05, 0, 0, 0, 0xa8904f); for (const a of [-1, 1]) k.box(0.02, 0.72, 0.82, a * 0.3, 0, 0, 0x5c4a28); const r = new Rng(3); for (let i = 0; i < 26; i++) k.box(0.2, 0.008, 0.015, r.range(-0.5, 0.5), 0.355, r.range(-0.36, 0.36), i % 2 ? 0xc0a861 : 0x8d7840, 0, r.range(0, 3)); return k.build(); },
  // Hospital. Heads and backs are at -z, fronts at +z. Origins in the middle of their colliders.
  hbed: () => { const k = new Kit().box(0.86, 0.06, 1.94, 0, -0.1, 0, 0x8b9291).round(0.82, 0.14, 1.88, 0.05, 0, 0, 0, 0x9c9e95).round(0.86, 0.06, 1.16, 0.03, 0, 0.07, 0.32, 0x7f9aa0).round(0.86, 0.04, 0.2, 0.015, 0, 0.1, -0.3, 0xaaaca4).round(0.56, 0.12, 0.34, 0.05, 0.02, 0.12, -0.7, 0xadaea6, 0, 0.05).box(0.3, 0.012, 0.26, 0.16, 0.105, 0.34, 0x5b2a22, 0, 0.7);
    k.round(0.9, 0.56, 0.05, 0.02, 0, 0.18, -0.98, 0x949892).round(0.9, 0.4, 0.05, 0.02, 0, 0.06, 0.98, 0x949892).box(0.5, 0.18, 0.01, 0, 0.1, 1.008, 0xb4b3a8); for (const a of [-1, 1]) { k.box(0.02, 0.03, 0.8, a * 0.45, 0.24, -0.35, 0x878c8b); for (const z of [-0.72, -0.35, 0.02]) k.box(0.018, 0.26, 0.018, a * 0.45, 0.12, z, 0x878c8b); for (const b of [-1, 1]) k.box(0.04, 0.3, 0.04, a * 0.38, -0.26, b * 0.84, 0x7d8483).cyl(0.06, 0.06, 0.04, a * 0.38, -0.4, b * 0.84, 0x26282a, 0, 0, Math.PI / 2, 8); } return k.build(); },
  gurney: () => { const k = new Kit().box(0.56, 0.04, 1.86, 0, 0.28, 0, 0x959c9b).round(0.54, 0.09, 1.8, 0.04, 0, 0.34, 0, 0x3f5560).round(0.4, 0.08, 0.26, 0.035, 0, 0.41, -0.72, 0xa5a7a0).box(0.55, 0.02, 0.06, 0, 0.39, -0.1, 0x2a2c2e).box(0.55, 0.02, 0.06, 0, 0.39, 0.5, 0x2a2c2e).box(0.34, 0.02, 1.2, 0, -0.18, 0, 0x7d8483);
    for (const a of [-1, 1]) { k.box(0.02, 0.02, 1.2, a * 0.3, 0.44, 0.05, 0x909494); for (const b of [-1, 1]) k.box(0.035, 0.64, 0.035, a * 0.24, -0.03, b * 0.7, 0x959c9b, b * 0.12).cyl(0.075, 0.075, 0.035, a * 0.24, -0.365, b * 0.74, 0x222426, 0, 0, Math.PI / 2, 10).box(0.018, 0.12, 0.018, a * 0.3, 0.38, b * 0.5 + 0.05, 0x909494); } return k.build(); },
  wheelchair: () => { const k = new Kit().round(0.42, 0.05, 0.42, 0.02, 0, 0.03, 0.02, 0x2f3a45).round(0.42, 0.44, 0.04, 0.018, 0, 0.24, -0.2, 0x2f3a45, -0.1).box(0.34, 0.02, 0.14, 0, -0.34, 0.33, 0x8d9391, 0.2);
    for (const a of [-1, 1]) k.ring(0.29, 0.018, a * 0.265, -0.14, -0.06, 0x1e2022, 0, Math.PI / 2).ring(0.25, 0.008, a * 0.285, -0.14, -0.06, 0x909494, 0, Math.PI / 2).box(0.012, 0.54, 0.02, a * 0.265, -0.14, -0.06, 0x9aa09e).box(0.012, 0.02, 0.54, a * 0.265, -0.14, -0.06, 0x9aa09e).cyl(0.07, 0.07, 0.03, a * 0.22, -0.36, 0.26, 0x1e2022, 0, 0, Math.PI / 2, 10).box(0.045, 0.03, 0.34, a * 0.235, 0.22, 0.02, 0x23272b).box(0.02, 0.36, 0.02, a * 0.225, -0.14, 0.26, 0x878c8b).box(0.025, 0.025, 0.12, a * 0.2, 0.43, -0.28, 0x1e2022); return k.build(); },
  ivstand: () => { const k = new Kit().cyl(0.012, 0.014, 1.56, 0, 0.02, 0, 0x909494).box(0.3, 0.016, 0.016, 0, 0.79, 0, 0x909494).round(0.11, 0.2, 0.04, 0.018, -0.12, 0.66, 0, 0xa0a8a5).round(0.1, 0.16, 0.04, 0.018, 0.12, 0.68, 0, 0xa8574c).cyl(0.004, 0.004, 0.7, -0.1, 0.22, 0.02, 0xa9aeab, 0, 0, 0.08); for (let i = 0; i < 5; i++) { const a = i * 1.2566; k.box(0.022, 0.02, 0.16, Math.sin(a) * 0.08, -0.75, Math.cos(a) * 0.08, 0x7d8483, 0, a).cyl(0.025, 0.025, 0.025, Math.sin(a) * 0.15, -0.79, Math.cos(a) * 0.15, 0x222426, 0, 0, Math.PI / 2, 6); } return k.build(); },
  divider: () => { const k = new Kit(); for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.47, t = (i % 2 ? 1 : -1) * 0.16; k.box(0.46, 1.34, 0.012, x, 0.02, 0, i % 2 ? 0x8fa79d : 0x86a096, 0, t); for (const y of [0.72, -0.67]) k.box(0.47, 0.025, 0.025, x, y, 0, 0x888c8a, 0, t); } for (const x of [-0.7, -0.235, 0.235, 0.7]) k.box(0.025, 1.56, 0.025, x, 0, x < 0 ? (x < -0.5 ? -0.04 : 0.04) : (x > 0.5 ? 0.04 : -0.04), 0x888c8a).box(0.03, 0.03, 0.24, x, -0.78, 0, 0x7d8483); return k.build(); },
  optable: () => new Kit().round(0.44, 0.1, 0.62, 0.03, 0, -0.43, 0, 0x7d8483).box(0.24, 0.62, 0.3, 0, -0.1, 0, 0x878c8b).box(0.54, 0.05, 1.86, 0, 0.24, 0, 0x8b9291).round(0.56, 0.1, 0.42, 0.035, 0, 0.31, -0.72, 0x27343a).round(0.6, 0.1, 0.86, 0.035, 0, 0.31, -0.05, 0x27343a).round(0.52, 0.1, 0.5, 0.035, 0, 0.31, 0.67, 0x27343a).box(0.44, 0.012, 0.5, 0.04, 0.366, 0, 0x4a1a15, 0, 0.3).box(0.5, 0.04, 0.09, 0.5, 0.3, -0.3, 0x27343a, 0, 0.3)
    .cyl(0.02, 0.02, 1.1, -0.42, 0.55, -0.75, 0x878c8b).box(0.5, 0.03, 0.03, -0.2, 1.08, -0.7, 0x878c8b, 0, -0.25).cyl(0.2, 0.24, 0.07, 0.05, 1.04, -0.62, 0x9ca09c, 0, 0, 0, 16).cyl(0.17, 0.17, 0.02, 0.05, 1, -0.62, 0xb9b6a5, 0, 0, 0, 16).build(),
  scanner: () => { const k = new Kit(); for (let i = 0; i < 18; i++) { const a = i * Math.PI / 9; k.round(0.36, 0.42, 0.72, 0.05, Math.sin(a) * 0.68, 0.02 + Math.cos(a) * 0.68, -0.9, i % 9 ? 0x9ea19c : 0x8fa3a8, 0, 0, -a); } return k.ring(0.47, 0.03, 0, 0.02, -0.53, 0x4c6a74).box(1.5, 0.2, 0.74, 0, -0.8, -0.9, 0x888c88).round(0.5, 0.5, 1.5, 0.06, 0, -0.62, 0.55, 0x90948e).round(0.5, 0.07, 2.3, 0.03, 0, -0.26, 0.15, 0x8f9893).round(0.44, 0.05, 2, 0.02, 0, -0.21, 0.28, 0x39454b).round(0.3, 0.08, 0.2, 0.03, 0, -0.16, -0.5, 0xa5a7a0).box(0.22, 0.16, 0.02, 0.72, 0.36, -0.52, 0x1b2528).build(); },
  counter: () => new Kit().box(1.98, 0.94, 0.06, 0, -0.05, 0.28, 0x828679).box(1.98, 0.1, 0.02, 0, 0.18, 0.315, 0x5f8088).box(2, 0.05, 0.34, 0, 0.44, 0.2, 0x6f665a).box(1.96, 0.04, 0.44, 0, 0.2, -0.1, 0x8d8676).box(0.05, 0.9, 0.56, -0.96, -0.06, 0, 0x98a093).box(0.05, 0.9, 0.56, 0.96, -0.06, 0, 0x98a093).round(0.34, 0.28, 0.24, 0.03, -0.4, 0.38, -0.1, 0x8f8c7d).box(0.28, 0.2, 0.01, -0.4, 0.39, -0.225, 0x1d2422).box(0.3, 0.012, 0.22, 0.25, 0.226, -0.14, 0xa5a295, 0, 0.2).box(0.2, 0.05, 0.16, 0.66, 0.25, -0.12, 0x2b2e30).box(0.26, 0.012, 0.19, 0.5, 0.472, 0.18, 0xa5a295, 0, -0.3).build(),
  seats: () => { const k = new Kit().box(1.6, 0.05, 0.05, 0, -0.08, -0.04, 0x4a4f50); for (const a of [-1, 1]) k.box(0.05, 0.32, 0.05, a * 0.62, -0.22, -0.04, 0x4a4f50).box(0.05, 0.03, 0.5, a * 0.62, -0.385, 0, 0x4a4f50); for (let i = -1; i <= 1; i++) k.round(0.48, 0.04, 0.42, 0.02, i * 0.54, -0.02, 0.06, i ? 0x5f7f86 : 0x587680).round(0.48, 0.4, 0.04, 0.02, i * 0.54, 0.2, -0.2, i ? 0x5f7f86 : 0x587680, -0.16); return k.build(); },
  labbench: () => { const k = new Kit().box(1.76, 0.8, 0.62, 0, -0.1, -0.02, 0x92948c).box(1.8, 0.05, 0.72, 0, 0.32, 0, 0x33393b); for (let i = 0; i < 4; i++) k.box(0.4, 0.62, 0.02, -0.66 + i * 0.44, -0.12, 0.3, 0x9fa198).box(0.12, 0.02, 0.03, -0.66 + i * 0.44, 0.12, 0.315, 0x55585a);
    k.box(0.16, 0.03, 0.22, -0.5, 0.36, 0.02, 0x23282a).box(0.05, 0.26, 0.06, -0.5, 0.48, -0.05, 0xa0a39b).cyl(0.03, 0.03, 0.2, -0.5, 0.58, 0.03, 0x23282a, 0.5).box(0.12, 0.015, 0.12, -0.5, 0.45, 0.04, 0x8d9391); for (let i = 0; i < 6; i++) k.cyl(0.012, 0.012, 0.12, 0.02 + (i % 3) * 0.045, 0.43, -0.12 + (i > 2 ? 0.05 : 0), [0x8a3a30, 0xa09050, 0x879b97][i % 3], 0, 0, 0, 6); return k.box(0.2, 0.05, 0.12, 0.065, 0.375, -0.1, 0x9a8a62).cyl(0.02, 0.07, 0.15, 0.4, 0.42, 0.05, 0x7f998c).round(0.34, 0.26, 0.3, 0.03, 0.68, 0.48, -0.1, 0x9c9f96).cyl(0.1, 0.1, 0.02, 0.68, 0.615, -0.1, 0x55606a).build(); },
  vent: () => { const k = new Kit().round(1.26, 0.72, 1.26, 0.04, 0, -0.1, 0, 0x7a807d).box(1.3, 0.06, 1.3, 0, 0.28, 0, 0x676d6a).cyl(0.48, 0.52, 0.18, 0, 0.4, 0, 0x5b615f, 0, 0, 0, 20).cyl(0.42, 0.42, 0.02, 0, 0.49, 0, 0x1e2122, 0, 0, 0, 20); for (let i = 0; i < 4; i++) k.box(0.84, 0.02, 0.025, 0, 0.505, 0, 0x7f8683, 0, i * Math.PI / 4); for (let i = 0; i < 6; i++) k.box(1.05, 0.03, 0.03, 0, -0.34 + i * 0.09, 0.635, 0x4c5250, 0.4); for (const a of [-1, 1]) k.box(0.1, 0.08, 1.3, a * 0.5, -0.46, 0, 0x4a4638); return k.build(); },
  coldroom: () => { const k = new Kit().box(1.8, 1.96, 0.96, 0, 0, -0.02, 0x9aa19e).box(1.8, 0.05, 1, 0, 0.98, 0, 0x7f8784); for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) { const ajar = i === 1 && j === 1; k.box(0.8, 0.58, 0.04, -0.44 + i * 0.88, -0.64 + j * 0.63, 0.47, ajar ? 0x23282a : 0x909491); if (!ajar) k.box(0.2, 0.03, 0.05, -0.2 + i * 0.88, -0.64 + j * 0.63, 0.51, 0x55606a).box(0.12, 0.07, 0.01, -0.64 + i * 0.88, -0.5 + j * 0.63, 0.495, 0xadaa9b); } return k.build(); },
};

/** Containers stand on the floor; front faces +z. */
export const boxGeo: Record<ContainerKind, () => THREE.BufferGeometry> = {
  cabinet: () => { const k = new Kit().box(1, 0.8, 0.46, 0, 0.42, 0, 0x7c5a3a).box(1.04, 0.05, 0.5, 0, 0.83, 0, 0x8f6b47); for (const a of [-1, 1]) k.box(0.45, 0.62, 0.02, a * 0.24, 0.42, 0.235, 0x8a6542).box(0.02, 0.12, 0.03, a * 0.05, 0.45, 0.25, 0xc2ab6a); return k.build(); },
  cupboard: () => { const k = new Kit().box(1.2, 0.85, 0.52, 0, 0.43, 0, 0xb8b7a6).box(1.22, 0.05, 0.56, 0, 0.88, 0, 0x5a5d5c); for (const a of [-1, 0, 1]) k.box(0.36, 0.66, 0.02, a * 0.39, 0.42, 0.265, 0xc9c8b8).box(0.1, 0.02, 0.03, a * 0.39, 0.68, 0.28, 0x55585a); return k.box(0.4, 0.03, 0.34, 0.2, 0.9, 0, 0x8f9596).cyl(0.02, 0.02, 0.18, 0.2, 0.98, -0.18, 0xa7adae).build(); },
  dresser: () => { const k = new Kit().box(1, 0.88, 0.46, 0, 0.45, 0, 0x6c4a31).box(1.05, 0.04, 0.5, 0, 0.9, 0, 0x80593b); for (let i = 0; i < 3; i++) k.box(0.92, 0.24, 0.02, 0, 0.2 + i * 0.27, 0.235, 0x7a5438).box(0.14, 0.025, 0.03, -0.22, 0.2 + i * 0.27, 0.25, 0xb79b55).box(0.14, 0.025, 0.03, 0.22, 0.2 + i * 0.27, 0.25, 0xb79b55); return k.box(0.2, 0.02, 0.28, -0.28, 0.93, 0, 0x8c8f88).cyl(0.05, 0.06, 0.16, 0.3, 1, 0, 0x4f6b70).build(); },
  wardrobe: () => new Kit().box(1, 1.82, 0.54, 0, 0.92, 0, 0x5f4330).box(1.06, 0.05, 0.6, 0, 1.84, 0, 0x7a583d).box(0.46, 1.6, 0.02, -0.24, 0.92, 0.275, 0x6f5039).box(0.46, 1.6, 0.02, 0.24, 0.92, 0.275, 0x6f5039).box(0.02, 0.2, 0.03, -0.04, 0.95, 0.29, 0xc2ab6a).box(0.02, 0.2, 0.03, 0.04, 0.95, 0.29, 0xc2ab6a).build(),
  fridge: () => new Kit().round(0.7, 1.68, 0.6, 0.03, 0, 0.85, 0, 0xb4b9b4).box(0.64, 0.02, 0.02, 0, 1.15, 0.305, 0x4a4d4b).box(0.03, 0.4, 0.04, 0.27, 0.87, 0.32, 0x5b5f5d).build(),
  medcab: () => new Kit().box(0.78, 1.5, 0.38, 0, 0.75, 0, 0xc9cfca).box(0.7, 0.6, 0.02, 0, 1.08, 0.195, 0xdfe5e0).box(0.26, 0.08, 0.03, 0, 1.1, 0.205, 0xb02a22).box(0.08, 0.26, 0.03, 0, 1.1, 0.206, 0xb02a22).box(0.3, 0.09, 0.02, 0, 1.51, 0, 0xb02a22).box(0.09, 0.02, 0.3, 0, 1.512, 0, 0xb02a22).box(0.7, 0.6, 0.02, 0, 0.4, 0.195, 0xbcc4bf).build(),
  locker: () => { const k = new Kit().box(0.58, 1.88, 0.5, 0, 0.95, 0, 0x51636b).box(0.5, 1.78, 0.02, 0, 0.95, 0.255, 0x5f747d).box(0.04, 0.16, 0.04, 0.18, 0.95, 0.275, 0x23292c); for (let i = 0; i < 4; i++) k.box(0.3, 0.02, 0.03, 0, 1.5 + i * 0.06, 0.265, 0x2c363b); return k.build(); },
  toolbox: () => { const k = new Kit().box(0.94, 0.78, 0.5, 0, 0.42, 0, 0xa02f22).box(0.97, 0.05, 0.53, 0, 0.83, 0, 0x2a2c2d); for (let i = 0; i < 4; i++) k.box(0.88, 0.02, 0.02, 0, 0.18 + i * 0.17, 0.26, 0x2a2c2d).box(0.5, 0.025, 0.04, 0, 0.25 + i * 0.17, 0.26, 0xb9bcbc); return k.box(0.3, 0.05, 0.06, -0.2, 0.88, 0.05, 0x8d9294, 0, 0.5).box(0.05, 0.04, 0.25, 0.2, 0.88, 0, 0xc2963c, 0, 0.3).build(); },
  goods: () => { const k = new Kit().box(1.5, 0.1, 0.44, 0, 0.05, 0, 0x8a8d88).box(1.5, 1.4, 0.04, 0, 0.72, 0, 0x9a9d97), r = new Rng(9), c = [0xa8402e, 0x3f6a86, 0xc2a13e, 0x55803f, 0xcfcabb, 0x7c4a7a]; for (let i = 0; i < 3; i++) { k.box(1.5, 0.03, 0.44, 0, 0.44 + i * 0.44, 0, 0x8a8d88); for (const s of [-1, 1]) for (let a = -0.65; a < 0.7; a += 0.16) if (r.next() < 0.62) k.box(0.12, r.range(0.12, 0.28), 0.13, a, 0.22 + i * 0.44, s * 0.12, r.pick(c)); } for (let a = -0.6; a < 0.65; a += 0.2) if (r.next() < 0.75) k.box(0.15, 0.12, 0.3, a, 1.4, 0, r.pick(c)); return k.build(); },
  gunlocker: () => new Kit().box(1, 1.88, 0.54, 0, 0.95, 0, 0x2f3a33).box(0.46, 1.74, 0.03, -0.24, 0.95, 0.28, 0x3b4a41).box(0.46, 1.74, 0.03, 0.24, 0.95, 0.28, 0x3b4a41).cyl(0.07, 0.07, 0.05, 0.06, 1, 0.31, 0xb8bcb8, Math.PI / 2).box(0.8, 0.02, 0.1, 0, 1.895, 0, 0xc9a43a).box(0.8, 0.02, 0.1, 0, 1.895, 0.2, 0x161816).build(),
  ammobox: () => new Kit().box(0.84, 0.5, 0.56, 0, 0.25, 0, 0x4b5a37).box(0.88, 0.09, 0.6, 0, 0.53, 0, 0x5a6b42).box(0.12, 0.12, 0.62, -0.28, 0.46, 0, 0x2a2f22).box(0.12, 0.12, 0.62, 0.28, 0.46, 0, 0x2a2f22).box(0.34, 0.005, 0.2, 0, 0.578, 0, 0xc9c19a).build(),
  duffel: () => new Kit().round(0.76, 0.3, 0.38, 0.13, 0, 0.16, 0, 0x3f4a56).box(0.7, 0.015, 0.03, 0, 0.312, 0, 0x1c2024).box(0.05, 0.02, 0.4, -0.18, 0.31, 0, 0x22272c).box(0.05, 0.02, 0.4, 0.18, 0.31, 0, 0x22272c).build(),
  crate: () => { const k = new Kit().box(0.86, 0.74, 0.72, 0, 0.38, 0, 0x98764c); for (const a of [-1, 1]) { k.box(0.9, 0.1, 0.03, 0, 0.4 + a * 0.3, 0.365, 0x7a5c39).box(0.9, 0.1, 0.03, 0, 0.4 + a * 0.3, -0.365, 0x7a5c39).box(0.1, 0.03, 0.76, a * 0.36, 0.765, 0, 0x7a5c39); } return k.box(0.5, 0.01, 0.22, 0, 0.757, 0, 0x2d2418).build(); },
  airdrop: () => new Kit().box(1.8, 0.1, 1.2, 0, 0.05, 0, 0x5c4a32).box(1.7, 0.95, 1.1, 0, 0.58, 0, 0x4f5d3e).box(1.74, 0.05, 1.14, 0, 1.08, 0, 0x66764f).box(0.1, 1.1, 1.22, -0.5, 0.57, 0, 0xd8702a).box(0.1, 1.1, 1.22, 0.5, 0.57, 0, 0xd8702a).box(0.7, 0.01, 0.16, 0, 1.11, 0, 0xe8e3d0).build(),
  body: () => new Kit().round(0.44, 0.24, 0.62, 0.09, 0, 0.14, -0.18, 0x54604a).round(0.2, 0.2, 0.24, 0.08, 0.02, 0.13, -0.66, 0xa08a74).round(0.22, 0.12, 0.2, 0.05, 0.02, 0.17, -0.71, 0x3a2c20).round(0.17, 0.17, 0.78, 0.07, 0.12, 0.1, 0.46, 0x3c4048, 0, 0.12).round(0.17, 0.17, 0.76, 0.07, -0.13, 0.1, 0.44, 0x3c4048, 0, -0.2)
    .round(0.13, 0.13, 0.56, 0.05, 0.33, 0.08, -0.3, 0x54604a, 0, 0.5).round(0.13, 0.13, 0.52, 0.05, -0.32, 0.08, -0.52, 0x54604a, 0, -2.6).box(0.14, 0.1, 0.24, 0.17, 0.08, 0.9, 0x2a2622).box(0.14, 0.1, 0.24, -0.21, 0.08, 0.88, 0x2a2622).round(0.34, 0.16, 0.36, 0.06, 0.02, 0.27, -0.16, 0x6d6242).cyl(0.42, 0.5, 0.008, -0.05, 0.008, -0.2, 0x3a1712, 0, 0, 0, 12).build(),
  nightstand: () => new Kit().box(0.44, 0.5, 0.38, 0, 0.27, 0, 0x6c4a31).box(0.47, 0.03, 0.41, 0, 0.535, 0, 0x80593b).box(0.38, 0.19, 0.02, 0, 0.4, 0.195, 0x7a5438).box(0.38, 0.19, 0.02, 0, 0.18, 0.195, 0x7a5438).cyl(0.015, 0.015, 0.03, 0, 0.4, 0.215, 0xb79b55, Math.PI / 2).cyl(0.015, 0.015, 0.03, 0, 0.18, 0.215, 0xb79b55, Math.PI / 2).cyl(0.05, 0.06, 0.03, -0.08, 0.565, -0.05, 0x4c4a44).cyl(0.012, 0.012, 0.16, -0.08, 0.65, -0.05, 0x4c4a44).cyl(0.06, 0.1, 0.13, -0.08, 0.77, -0.05, 0xb5a98a).build(),
  desk: () => new Kit().box(1.3, 0.04, 0.66, 0, 0.74, 0, 0x8a6542).box(0.36, 0.7, 0.58, -0.45, 0.37, 0, 0x6c4a31).box(0.04, 0.72, 0.6, 0.62, 0.36, 0, 0x6c4a31).box(0.9, 0.4, 0.03, 0.15, 0.5, -0.28, 0x5f412b).box(0.32, 0.18, 0.02, -0.45, 0.58, 0.295, 0x7a5438).box(0.32, 0.18, 0.02, -0.45, 0.37, 0.295, 0x7a5438).box(0.12, 0.02, 0.03, -0.45, 0.58, 0.31, 0xb79b55).box(0.12, 0.02, 0.03, -0.45, 0.37, 0.31, 0xb79b55)
    .round(0.36, 0.3, 0.3, 0.03, 0.2, 0.93, -0.14, 0xa9a591).box(0.29, 0.22, 0.01, 0.2, 0.94, 0.012, 0x1d2422).box(0.4, 0.025, 0.14, 0.18, 0.775, 0.13, 0x8f8b7a).box(0.2, 0.015, 0.28, -0.35, 0.768, 0.05, 0xc9c4b2, 0, 0.15).build(),
  bookcase: () => { const k = new Kit().box(0.9, 1.78, 0.03, 0, 0.9, -0.15, 0x54392a).box(0.04, 1.8, 0.33, -0.43, 0.9, 0, 0x6a4a33).box(0.04, 1.8, 0.33, 0.43, 0.9, 0, 0x6a4a33), r = new Rng(12), c = [0x7a2f28, 0x2f4a5f, 0x8a7440, 0x3f5a3a, 0x9a958a, 0x51344f, 0x2c2c30]; for (let i = 0; i < 5; i++) { k.box(0.86, 0.03, 0.32, 0, 0.06 + i * 0.43, 0, 0x6a4a33); if (i < 4) for (let x = -0.39; x < 0.36;) { const w = r.range(0.03, 0.07); if (r.next() < 0.86) k.box(w * 0.92, r.range(0.2, 0.33), 0.2, x + w / 2, 0.075 + i * 0.43 + 0.14, 0, r.pick(c), 0, 0, r.next() < 0.1 ? 0.18 : 0); x += w; } } return k.build(); },
  tvstand: () => new Kit().box(1.2, 0.42, 0.42, 0, 0.23, 0, 0x54392a).box(1.23, 0.03, 0.44, 0, 0.455, 0, 0x6a4a33).box(0.54, 0.3, 0.02, -0.3, 0.23, 0.215, 0x62442f).box(0.54, 0.3, 0.02, 0.3, 0.23, 0.215, 0x62442f).round(0.72, 0.52, 0.36, 0.05, 0, 0.74, -0.01, 0x26272a).round(0.56, 0.4, 0.03, 0.02, -0.04, 0.75, 0.175, 0x10171a).cyl(0.02, 0.02, 0.02, 0.3, 0.86, 0.18, 0x8d8f90, Math.PI / 2).cyl(0.02, 0.02, 0.02, 0.3, 0.79, 0.18, 0x8d8f90, Math.PI / 2).cyl(0.004, 0.004, 0.42, 0.12, 1.16, -0.06, 0x9fa2a3, 0, 0, -0.5).cyl(0.004, 0.004, 0.42, -0.08, 1.16, -0.06, 0x9fa2a3, 0, 0, 0.5).build(),
  filing: () => { const k = new Kit().box(0.45, 1.26, 0.54, 0, 0.64, 0, 0x6d7468); for (let i = 0; i < 4; i++) k.box(0.4, 0.27, 0.02, 0, 0.18 + i * 0.305, 0.275, 0x7c8477).box(0.13, 0.025, 0.03, 0, 0.22 + i * 0.305, 0.295, 0x2c302a).box(0.1, 0.05, 0.005, 0, 0.27 + i * 0.305, 0.287, 0xcfcab4); return k.box(0.26, 0.05, 0.32, 0.03, 1.3, 0, 0xb5ac8d, 0, 0.2).build(); },
  stove: () => { const k = new Kit().round(0.58, 0.84, 0.56, 0.02, 0, 0.43, 0, 0xc6c7bf).box(0.6, 0.03, 0.57, 0, 0.865, 0, 0x2a2b2b).box(0.44, 0.36, 0.02, 0, 0.36, 0.285, 0x202425).box(0.42, 0.025, 0.04, 0, 0.6, 0.305, 0x9a9d9c).box(0.58, 0.16, 0.03, 0, 0.95, -0.27, 0xb6b7af); for (const a of [-1, 1]) for (const b of [-1, 1]) k.ring(0.085, 0.012, a * 0.14, 0.885, b * 0.13, 0x101010, Math.PI / 2); for (let i = 0; i < 4; i++) k.cyl(0.022, 0.022, 0.03, -0.2 + i * 0.13, 0.72, 0.29, 0x3a3c3c, Math.PI / 2); return k.build(); },
  sink: () => new Kit().box(0.9, 0.85, 0.52, 0, 0.43, 0, 0xb8b7a6).box(0.92, 0.04, 0.56, 0, 0.87, 0, 0x8e9292).box(0.42, 0.66, 0.02, -0.22, 0.42, 0.265, 0xc9c8b8).box(0.42, 0.66, 0.02, 0.22, 0.42, 0.265, 0xc9c8b8).box(0.4, 0.01, 0.34, -0.1, 0.893, 0.02, 0x4c5252).box(0.36, 0.012, 0.3, -0.1, 0.895, 0.02, 0x6b7272).cyl(0.014, 0.014, 0.2, -0.1, 0.99, -0.2, 0xc0c4c4).box(0.025, 0.02, 0.18, -0.1, 1.09, -0.12, 0xc0c4c4).box(0.24, 0.05, 0.3, 0.3, 0.91, 0, 0x9da2a1).build(),
  washer: () => new Kit().round(0.59, 0.84, 0.56, 0.02, 0, 0.43, 0, 0xc4c7c4).box(0.55, 0.1, 0.02, 0, 0.76, 0.285, 0xaeb3b1).cyl(0.19, 0.19, 0.03, 0, 0.4, 0.29, 0x8c9190, Math.PI / 2, 0, 0, 18).cyl(0.14, 0.14, 0.035, 0, 0.4, 0.292, 0x1f2a2e, Math.PI / 2, 0, 0, 18).cyl(0.03, 0.03, 0.03, 0.18, 0.76, 0.3, 0x4a4d4d, Math.PI / 2).build(),
  bin: () => new Kit().cyl(0.17, 0.14, 0.54, 0, 0.27, 0, 0x565c5a).cyl(0.18, 0.18, 0.03, 0, 0.55, 0, 0x6a706e).cyl(0.15, 0.15, 0.02, 0, 0.555, 0, 0x1c1e1d).round(0.16, 0.08, 0.14, 0.03, 0.03, 0.57, 0.02, 0x8f8a78, 0, 0.5).box(0.1, 0.01, 0.14, -0.05, 0.575, -0.03, 0xb0a98f, 0.3, 0.9).build(),
  register: () => new Kit().box(1.5, 0.92, 0.56, 0, 0.47, 0, 0x7d6a50).box(1.54, 0.05, 0.62, 0, 0.95, 0, 0x54483a).box(1.4, 0.7, 0.02, 0, 0.45, 0.285, 0x8f7a5c).round(0.38, 0.12, 0.36, 0.02, -0.35, 1.03, -0.02, 0x2e3133).box(0.32, 0.14, 0.12, -0.35, 1.14, -0.1, 0x3b3f41, -0.4).box(0.24, 0.05, 0.01, -0.35, 1.17, -0.03, 0x7fa08a, -0.4).box(0.5, 0.01, 0.4, 0.3, 0.98, 0, 0x1f2122).cyl(0.05, 0.05, 0.14, 0.65, 1.04, -0.1, 0xb04a32).build(),
  cooler: () => { const k = new Kit().round(0.76, 1.88, 0.6, 0.02, 0, 0.95, -0.01, 0x2f4d63).box(0.66, 1.36, 0.02, 0, 0.98, 0.3, 0x18262c).box(0.7, 0.2, 0.02, 0, 1.76, 0.3, 0xc9cfce).box(0.03, 0.4, 0.04, 0.3, 1, 0.32, 0xaeb3b1), r = new Rng(21), c = [0xa8402e, 0x3f6a86, 0xc2a13e, 0x55803f, 0xb8b4a6]; for (let i = 0; i < 4; i++) { k.box(0.62, 0.015, 0.02, 0, 0.42 + i * 0.32, 0.312, 0x8d9294); for (let j = 0; j < 6; j++) if (r.next() < 0.45) k.cyl(0.032, 0.032, 0.17, -0.25 + j * 0.1, 0.515 + i * 0.32, 0.31, r.pick(c)); } return k.build(); },
  vending: () => new Kit().round(0.9, 1.84, 0.7, 0.03, 0, 0.93, 0, 0x8f2f27).box(0.56, 1.1, 0.02, -0.12, 1.16, 0.355, 0x1b2528).box(0.5, 0.03, 0.022, -0.12, 0.9, 0.357, 0x8d9294).box(0.5, 0.03, 0.022, -0.12, 1.2, 0.357, 0x8d9294).box(0.5, 0.03, 0.022, -0.12, 1.5, 0.357, 0x8d9294).box(0.18, 0.5, 0.02, 0.3, 1.2, 0.356, 0x2b2d2e).box(0.1, 0.06, 0.022, 0.3, 1.34, 0.36, 0x8fae98).box(0.6, 0.2, 0.02, -0.1, 0.36, 0.356, 0x141617).box(0.7, 0.14, 0.02, 0, 1.76, 0.356, 0xd8d3bf).build(),
  mailbox: () => new Kit().box(0.07, 0.9, 0.07, 0, 0.45, 0, 0x5c4a33).round(0.22, 0.2, 0.4, 0.06, 0, 1, 0, 0x54636b).box(0.18, 0.16, 0.01, 0, 1, 0.202, 0x6b7b84).box(0.015, 0.12, 0.05, 0.12, 1.08, -0.05, 0xa8402e).build(),
  medcart: () => { const k = new Kit().round(0.58, 0.62, 0.4, 0.02, 0, 0.5, 0, 0x7f8e90).box(0.62, 0.03, 0.45, 0, 0.83, 0, 0xa0a4a0).box(0.62, 0.05, 0.015, 0, 0.86, -0.22, 0xa0a4a0).box(0.03, 0.04, 0.4, 0.33, 0.78, 0, 0x8d9391); for (let i = 0; i < 4; i++) k.box(0.52, 0.12, 0.02, 0, 0.28 + i * 0.15, 0.205, i === 3 ? 0xa8433a : 0x949e9d).box(0.18, 0.018, 0.02, 0, 0.31 + i * 0.15, 0.22, 0x5b6465); for (const a of [-1, 1]) for (const b of [-1, 1]) k.cyl(0.045, 0.045, 0.03, a * 0.25, 0.05, b * 0.16, 0x222426, 0, 0, Math.PI / 2, 8).box(0.03, 0.14, 0.03, a * 0.25, 0.14, b * 0.16, 0x7d8483);
    return k.round(0.16, 0.05, 0.1, 0.015, -0.16, 0.87, 0.04, 0xadaea6, 0, 0.3).cyl(0.025, 0.025, 0.1, 0.1, 0.895, -0.08, 0x7a4a2a).cyl(0.025, 0.025, 0.08, 0.17, 0.885, -0.05, 0x949f99).box(0.14, 0.02, 0.1, 0.12, 0.855, 0.1, 0x8d9391).build(); },
  medshelf: () => { const k = new Kit().box(1.2, 1.7, 0.03, 0, 0.86, -0.18, 0x888e8c), r = new Rng(17), c = [0xacada6, 0xa8433a, 0x5f8794, 0xa59c7b, 0x7fa08c, 0xb07a4a]; for (const a of [-1, 1]) k.box(0.03, 1.72, 0.38, a * 0.59, 0.86, 0, 0x8f9996); for (let i = 0; i < 5; i++) { k.box(1.18, 0.025, 0.37, 0, 0.06 + i * 0.41, 0, 0x7e8684); if (i < 4) for (let x = -0.5; x < 0.55; x += 0.1) if (r.next() < 0.62) { if (r.next() < 0.5) k.cyl(0.03, 0.03, 0.1, x, 0.13 + i * 0.41, 0.06, r.pick(c), 0, 0, 0, 7); else k.box(0.085, r.range(0.07, 0.17), 0.16, x, 0.14 + i * 0.41, 0, r.pick(c)); } } return k.box(0.2, 0.06, 0.02, 0, 1.72, 0.17, 0xa8433a).box(0.06, 0.2, 0.02, 0, 1.72, 0.17, 0xa8433a).build(); },
  bag: () => boxGeo.duffel(), trunk: () => boxGeo.duffel(), // a car's trunk is part of the car (cars.ts)
  bench: () => {
    const k = new Kit().box(1.44, 0.07, 0.68, 0, 0.86, 0, 0x9a774c).box(1.3, 0.04, 0.56, 0, 0.26, 0, 0x7a5c39).box(1.3, 0.1, 0.03, 0, 0.77, 0.29, 0x6a4f33).box(1.3, 0.1, 0.03, 0, 0.77, -0.29, 0x6a4f33);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.08, 0.84, 0.08, a * 0.62, 0.42, b * 0.27, 0x6a4f33);
    k.box(0.16, 0.14, 0.2, -0.56, 0.96, 0.2, 0x3f5a6b).box(0.05, 0.1, 0.24, -0.46, 0.97, 0.2, 0x2f4450).cyl(0.01, 0.01, 0.26, -0.56, 0.95, 0.34, 0xb9bcb8, 0, 0, Math.PI / 2); // vise
    k.box(0.3, 0.025, 0.03, 0.12, 0.91, 0.1, 0x8a6542, 0, 0.5).box(0.05, 0.05, 0.13, 0.24, 0.92, 0.035, 0x55595c, 0, 0.5); // hammer
    k.box(0.44, 0.01, 0.11, 0.3, 0.9, -0.17, 0xaeb2ae, 0, -0.2).box(0.12, 0.05, 0.1, 0.55, 0.92, -0.13, 0xa02f22, 0, -0.2); // saw
    return k.round(0.24, 0.12, 0.17, 0.03, -0.12, 0.95, -0.18, 0xb58a3c).box(0.44, 0.24, 0.36, 0.3, 0.4, 0, 0x4b5a37).box(0.3, 0.16, 0.3, -0.3, 0.36, 0, 0x98764c).build();
  },
};
/** Field radio on a folding table. */
export const radioGeo = () => { const k = new Kit().box(0.84, 0.04, 0.5, 0, 0.74, 0, 0x59603f); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.04, 0.72, 0.04, a * 0.36, 0.36, b * 0.2, 0x3b3f36);
  return k.round(0.5, 0.26, 0.28, 0.03, -0.1, 0.9, 0, 0x3a4434).box(0.2, 0.12, 0.02, -0.2, 0.92, 0.145, 0x11150f).cyl(0.03, 0.03, 0.03, 0, 0.95, 0.15, 0xb9b59c, Math.PI / 2).cyl(0.03, 0.03, 0.03, 0.08, 0.95, 0.15, 0xb9b59c, Math.PI / 2).cyl(0.006, 0.012, 1.5, -0.3, 1.75, -0.08, 0xb8bcb8).round(0.07, 0.05, 0.2, 0.02, 0.28, 0.79, 0.05, 0x1b1e1c).build(); };
export const METAL = new Set<string>(['barrel', 'fridge', 'locker', 'toolbox', 'gunlocker', 'medcab', 'bath', 'washer', 'filing', 'cooler', 'vending', 'mailbox']);

export function treeGeo(r: Rng) { // bare trees: they keep the top-down view clear
  const k = new Kit(), col = new THREE.Color(0x3a3128);
  k.cyl(0.09, 0.2, 3.4, 0, 1.7, 0, 0x3d342a, 0, 0, 0, 7);
  const branch = (x: number, y: number, z: number, yaw: number, tilt: number, len: number, rad: number, d: number) => {
    const dx = Math.sin(yaw) * Math.sin(tilt), dy = Math.cos(tilt), dz = Math.cos(yaw) * Math.sin(tilt);
    const g = new THREE.CylinderGeometry(rad * 0.5, rad, len, 4, 1, true).toNonIndexed(); g.translate(0, len / 2, 0); g.rotateX(tilt); g.rotateY(yaw); g.translate(x, y, z);
    const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); k.parts.push(g);
    if (d > 0) for (let i = 0; i < 3; i++) { const t = r.range(0.45, 0.95); branch(x + dx * len * t, y + dy * len * t, z + dz * len * t, yaw + r.range(-1.1, 1.1), tilt + r.range(-0.45, 0.45), len * 0.6, rad * 0.5, d - 1); }
  };
  for (let i = 0; i < 6; i++) branch(0, 1.9 + i * 0.25, 0, i * 2.4, r.range(0.7, 1.15), r.range(1.1, 1.7), 0.05, d2(i));
  return k.build();
}
const d2 = (i: number) => i % 2 ? 1 : 2;
export function rockGeo() {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, r = new Rng(4), n = p.count, seen = new Map<string, number>();
  for (let i = 0; i < n; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join(), s = seen.get(k) ?? r.range(0.78, 1.15); seen.set(k, s); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.75, p.getZ(i) * s); }
  g.computeVertexNormals(); return g;
}
export function tentGeo(big: boolean) {
  if (big) { const k = new Kit().box(4, 1.5, 5.6, 0, 0.75, 0, 0x4d5638); for (const s of [-1, 1]) k.box(2.35, 0.06, 5.9, s * 1.05, 1.92, 0, 0x5a6442, 0, 0, -s * 0.46); return k.box(0.1, 0.1, 5.9, 0, 2.42, 0, 0x3d4530).box(1.2, 1.3, 0.04, 0, 0.65, 2.82, 0x2b3021).build(); }
  const k = new Kit(); for (const s of [-1, 1]) k.box(1.5, 0.04, 2.5, s * 0.5, 0.58, 0, s > 0 ? 0xa8622c : 0x9a5827, 0, 0, -s * 0.86);
  return k.box(0.05, 0.05, 2.6, 0, 1.15, 0, 0x2a2420).box(1.5, 0.02, 2.2, 0, 0.02, 0, 0x3a3f34).build();
}
export const fireGeo = () => { const k = new Kit(); for (let i = 0; i < 9; i++) { const a = i * 0.698; k.round(0.2, 0.16, 0.16, 0.05, Math.cos(a) * 0.5, 0.07, Math.sin(a) * 0.5, 0x5b5a56, 0, a); } return k.cyl(0.05, 0.06, 0.8, 0, 0.12, 0, 0x2a1d14, Math.PI / 2 - 0.15, 0.4).cyl(0.05, 0.06, 0.8, 0, 0.14, 0, 0x22170f, Math.PI / 2 - 0.1, 2).build(); };
export const pumpGeo = () => new Kit().box(0.6, 1.5, 0.45, 0, 0.75, 0, 0xb5b0a2).box(0.62, 0.3, 0.47, 0, 1.45, 0, 0x9a2b20).box(0.4, 0.25, 0.02, 0, 1.1, 0.235, 0x171b1c).box(0.1, 0.3, 0.12, 0.34, 0.95, 0, 0x22262a).box(1.1, 0.12, 1.6, 0, 0.06, 0, 0x77776f).build();
export const stumpGeo = () => new Kit().box(1.1, 0.12, 1.6, 0, 0.06, 0, 0x2b2926).box(0.6, 0.3, 0.45, 0, 0.24, 0, 0x1c1917, 0, 0, 0.06).box(0.05, 0.5, 0.4, -0.27, 0.42, 0, 0x3b2216, 0, 0.1, 0.35).box(0.5, 0.35, 0.03, 0.08, 0.4, -0.22, 0x25211e, -0.4).cyl(0.04, 0.04, 0.3, 0.05, 0.5, 0.05, 0x5a5550, 0.2).box(0.62, 0.28, 0.45, 0.75, 0.2, 0.6, 0x3d1a13, 0.3, 0.8, 0.2).build();
export const lampGeo = (y: number) => new Kit().cyl(0.06, 0.09, y, 0, y / 2, 0, 0x2b2f31, 0, 0, 0, 8).box(0.08, 0.08, 1.5, 0, y, 0.7, 0x2b2f31).box(0.24, 0.08, 0.5, 0, y - 0.02, 1.5, 0x33383a).build();

export function doorGeo(len: number, metal: boolean, h: number) {
  const k = new Kit().box(len - 0.03, h - 0.03, 0.06, len / 2, 0, 0, metal ? 0x59656b : 0x6b4a30);
  if (metal) k.box(len - 0.2, 0.2, 0.08, len / 2, -0.75, 0, 0x7b858a); else for (const y of [-0.45, 0.42]) k.box(len - 0.3, 0.6, 0.075, len / 2, y, 0, 0x7d5839);
  return k.cyl(0.03, 0.03, 0.16, len - 0.1, 0, 0, 0xb79b55, Math.PI / 2).build();
}

/** Roof with world-scaled UVs. Origin at world zero. */
export function roofGeo(r: Roof) {
  const pos: number[] = [], uv: number[] = [], quad = (a: number[], b: number[], c: number[], d: number[], u: number, v: number) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(0, 0, u, 0, u, v, 0, 0, u, v, 0, v); };
  const o = r.kind === 'gable' ? 0.35 : 0.12, x0 = r.x0 - o, x1 = r.x1 + o, z0 = r.z0 - o, z1 = r.z1 + o, y = 2.46, w = x1 - x0, d = z1 - z0;
  if (r.kind === 'flat') {
    const t = y + 0.28; quad([x0, t, z1], [x1, t, z1], [x1, t, z0], [x0, t, z0], w, d);
    quad([x0, y, z1], [x1, y, z1], [x1, t, z1], [x0, t, z1], w, 0.3); quad([x1, y, z0], [x0, y, z0], [x0, t, z0], [x1, t, z0], w, 0.3); quad([x1, y, z1], [x1, y, z0], [x1, t, z0], [x1, t, z1], d, 0.3); quad([x0, y, z0], [x0, y, z1], [x0, t, z1], [x0, t, z0], d, 0.3);
  } else if (w >= d) {
    const t = y + d * 0.27, m = (z0 + z1) / 2, s = Math.hypot(d / 2, t - y);
    quad([x0, y, z1], [x1, y, z1], [x1, t, m], [x0, t, m], w, s); quad([x1, y, z0], [x0, y, z0], [x0, t, m], [x1, t, m], w, s);
    pos.push(x1, y, z1, x1, y, z0, x1, t, m, x0, y, z0, x0, y, z1, x0, t, m); uv.push(0, 0, d, 0, d / 2, 1.5, 0, 0, d, 0, d / 2, 1.5);
  } else {
    const t = y + w * 0.27, m = (x0 + x1) / 2, s = Math.hypot(w / 2, t - y);
    quad([x1, y, z1], [x1, y, z0], [m, t, z0], [m, t, z1], d, s); quad([x0, y, z0], [x0, y, z1], [m, t, z1], [m, t, z0], d, s);
    pos.push(x0, y, z1, x1, y, z1, m, t, z1, x1, y, z0, x0, y, z0, m, t, z0); uv.push(0, 0, w, 0, w / 2, 1.5, 0, 0, w, 0, w / 2, 1.5);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return g;
}

/** Guns. Hands and reload animation anchor to the points given here. */
export interface GunModel { root: THREE.Group; mag?: THREE.Mesh; pump?: THREE.Mesh; /** what can be fitted, hidden until it is */ att: Partial<Record<AttId, THREE.Mesh>>; grip: THREE.Vector3; magAt: THREE.Vector3; rack: THREE.Vector3; hold: number; len: number }
const BLK = 0x1d1f21, GRY = 0x34383a, WD = 0x5b3d26;
const ATT: Record<AttId, () => Kit> = {
  suppressor: () => new Kit().cyl(0.023, 0.023, 0.2, 0, 0, 0.07, 0x141516, Math.PI / 2, 0, 0, 14).cyl(0.0245, 0.0245, 0.02, 0, 0, -0.02, 0x2c2f31, Math.PI / 2, 0, 0, 14).cyl(0.0245, 0.0245, 0.012, 0, 0, 0.155, 0x2c2f31, Math.PI / 2, 0, 0, 14),
  reddot: () => new Kit().box(0.036, 0.014, 0.07, 0, 0.007, 0, 0x17191a).box(0.006, 0.04, 0.045, 0.019, 0.032, 0, 0x17191a).box(0.006, 0.04, 0.045, -0.019, 0.032, 0, 0x17191a).box(0.044, 0.006, 0.045, 0, 0.054, 0, 0x17191a).box(0.03, 0.034, 0.004, 0, 0.032, 0.014, 0x8a2418),
  foregrip: () => new Kit().box(0.03, 0.095, 0.036, 0, -0.05, 0, 0x202325, 0.12).box(0.034, 0.012, 0.06, 0, 0, 0, 0x2c2f31),
  gunlight: () => new Kit().cyl(0.015, 0.013, 0.08, 0, 0, 0, 0x26292b, Math.PI / 2, 0, 0, 10).cyl(0.02, 0.016, 0.03, 0, 0, 0.05, 0x1a1c1d, Math.PI / 2, 0, 0, 10).cyl(0.016, 0.016, 0.004, 0, 0, 0.066, 0xe8e6d2, Math.PI / 2, 0, 0, 10),
};
/** Where each attachment sits on each gun. */
const RAIL: Record<string, Partial<Record<AttId, [x: number, y: number, z: number]>>> = {
  carbine: { suppressor: [0, 0.03, 0.62], reddot: [0, 0.058, 0.07], foregrip: [0, -0.01, 0.35], gunlight: [0.042, 0.03, 0.36] },
  shotgun: { reddot: [0, 0.05, 0.06], gunlight: [0.034, 0.012, 0.52] },
  pistol: { suppressor: [0, 0.03, 0.18], reddot: [0, 0.048, 0.03], gunlight: [0, -0.012, 0.12] },
  smg: { suppressor: [0, 0.035, 0.43], reddot: [0, 0.06, 0.07], foregrip: [0, -0.03, 0.27], gunlight: [0.042, 0.01, 0.27] },
  rifle: { suppressor: [0, 0.035, 0.77] },
  revolver: { reddot: [0, 0.056, 0.06] },
  ak: { suppressor: [0, 0.035, 0.63], reddot: [0, 0.062, 0.05], foregrip: [0, -0.015, 0.36], gunlight: [0.042, 0.02, 0.36] },
  lmg: { reddot: [0, 0.082, 0.05], gunlight: [0.045, 0.02, 0.42] },
};
/** Show what is on a gun. */
export function dress(gm: GunModel, g: Gun) {
  for (const a in gm.att) gm.att[a as AttId]!.visible = g.att.includes(a as AttId);
  gm.mag?.scale.set(g.big ? 1.25 : 1, g.big ? 1.45 : 1, g.big ? 1.15 : 1);
}
export function gunModels(mat: THREE.Material): Record<string, GunModel> {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const mk = (body: Kit, o: Omit<GunModel, 'root' | 'mag' | 'pump' | 'att'>, mag?: Kit, pump?: Kit): GunModel => {
    const root = new THREE.Group(); root.add(mesh(body.build(), mat));
    const r: GunModel = { root, att: {}, ...o };
    if (mag) { r.mag = mesh(mag.build(), mat); root.add(r.mag); }
    if (pump) { r.pump = mesh(pump.build(), mat); root.add(r.pump); }
    return r;
  };
  const all: Record<string, GunModel> = {
    carbine: mk(new Kit().box(0.045, 0.075, 0.24, 0, 0.02, 0.06, BLK).box(0.05, 0.06, 0.24, 0, 0.025, 0.3, GRY).cyl(0.011, 0.011, 0.2, 0, 0.03, 0.5, BLK, Math.PI / 2).cyl(0.016, 0.016, 0.05, 0, 0.03, 0.59, BLK, Math.PI / 2).box(0.035, 0.1, 0.045, 0, -0.055, -0.02, BLK, 0.3).box(0.035, 0.05, 0.14, 0, 0.015, -0.13, BLK).box(0.04, 0.11, 0.08, 0, -0.005, -0.21, GRY).box(0.02, 0.02, 0.03, 0, 0.068, -0.03, BLK).box(0.012, 0.045, 0.014, 0, 0.065, 0.42, BLK),
      { grip: V(0, -0.015, 0.3), magAt: V(0, -0.09, 0.1), rack: V(0.03, 0.05, -0.05), hold: 0.31, len: 0.6 }, new Kit().box(0.026, 0.16, 0.06, 0, -0.08, 0.105, GRY, 0.18)),
    shotgun: mk(new Kit().box(0.045, 0.07, 0.22, 0, 0.015, 0.04, BLK).cyl(0.015, 0.015, 0.52, 0, 0.035, 0.4, BLK, Math.PI / 2).cyl(0.014, 0.014, 0.42, 0, 0, 0.35, GRY, Math.PI / 2).box(0.04, 0.06, 0.2, 0, -0.03, -0.13, WD, -0.22).box(0.042, 0.1, 0.1, 0, -0.06, -0.24, WD),
      { grip: V(0, -0.01, 0.34), magAt: V(0, -0.05, 0.08), rack: V(0, -0.01, 0.26), hold: 0.33, len: 0.67 }, undefined, new Kit().box(0.05, 0.05, 0.17, 0, -0.002, 0.34, WD)),
    pistol: mk(new Kit().box(0.032, 0.035, 0.2, 0, 0.03, 0.07, BLK).box(0.028, 0.02, 0.16, 0, 0.005, 0.06, GRY).box(0.03, 0.11, 0.045, 0, -0.045, -0.01, BLK, 0.2),
      { grip: V(0.02, -0.05, 0.01), magAt: V(0, -0.12, -0.01), rack: V(0, 0.05, 0.02), hold: 0.5, len: 0.2 }, new Kit().box(0.02, 0.1, 0.03, 0, -0.055, -0.012, GRY, 0.2)),
    smg: mk(new Kit().box(0.045, 0.08, 0.26, 0, 0.02, 0.06, BLK).round(0.055, 0.065, 0.16, 0.02, 0, 0.005, 0.25, BLK).cyl(0.012, 0.012, 0.12, 0, 0.035, 0.36, GRY, Math.PI / 2).box(0.035, 0.1, 0.045, 0, -0.06, -0.03, BLK, 0.3).box(0.015, 0.015, 0.2, 0.02, 0.02, -0.16, GRY).box(0.015, 0.015, 0.2, -0.02, 0.02, -0.16, GRY).box(0.04, 0.1, 0.03, 0, 0, -0.26, BLK).box(0.02, 0.03, 0.02, 0, 0.075, 0.3, BLK),
      { grip: V(0, -0.02, 0.25), magAt: V(0, -0.1, 0.12), rack: V(0.03, 0.05, 0.2), hold: 0.34, len: 0.42 }, new Kit().box(0.024, 0.17, 0.045, 0, -0.09, 0.13, GRY, 0.28)),
    rifle: mk(new Kit().box(0.045, 0.05, 0.34, 0, -0.005, 0.12, WD).box(0.04, 0.06, 0.16, 0, -0.03, -0.12, WD, -0.22).box(0.042, 0.11, 0.14, 0, -0.06, -0.25, WD).cyl(0.014, 0.011, 0.62, 0, 0.035, 0.45, BLK, Math.PI / 2).box(0.035, 0.035, 0.2, 0, 0.03, 0.04, BLK).cyl(0.022, 0.022, 0.24, 0, 0.095, 0.06, BLK, Math.PI / 2).cyl(0.03, 0.022, 0.06, 0, 0.095, 0.2, BLK, Math.PI / 2).box(0.015, 0.04, 0.015, 0, 0.07, 0.0, BLK).box(0.015, 0.04, 0.015, 0, 0.07, 0.12, BLK),
      { grip: V(0, -0.02, 0.28), magAt: V(0, 0.05, 0.06), rack: V(-0.05, 0.03, 0.02), hold: 0.33, len: 0.76 }, undefined, new Kit().cyl(0.008, 0.008, 0.07, -0.045, 0.03, -0.03, 0xa4a8aa, 0, 0, Math.PI / 2).cyl(0.014, 0.014, 0.02, -0.08, 0.02, -0.03, 0xa4a8aa, 0, 0, Math.PI / 2)),
    revolver: mk(new Kit().box(0.026, 0.05, 0.09, 0, 0.018, 0.045, 0x4a4e52).cyl(0.026, 0.026, 0.055, 0, 0.018, 0.055, 0x5c6165, Math.PI / 2, 0, 0, 8).cyl(0.011, 0.011, 0.15, 0, 0.034, 0.16, 0x4a4e52, Math.PI / 2).box(0.014, 0.014, 0.14, 0, 0.016, 0.155, 0x3c4043).box(0.008, 0.014, 0.012, 0, 0.052, 0.225, BLK).box(0.03, 0.105, 0.042, 0, -0.045, -0.018, WD, 0.32).box(0.01, 0.025, 0.014, 0, 0.052, -0.01, 0x3c4043, -0.5),
      { grip: V(0.02, -0.05, 0.01), magAt: V(0.03, 0.01, 0.05), rack: V(0, 0.05, 0), hold: 0.5, len: 0.24 }),
    dbl: mk(new Kit().box(0.055, 0.06, 0.14, 0, 0.012, 0.02, 0x6a6e70).cyl(0.014, 0.014, 0.44, 0.015, 0.03, 0.31, BLK, Math.PI / 2).cyl(0.014, 0.014, 0.44, -0.015, 0.03, 0.31, BLK, Math.PI / 2).box(0.006, 0.006, 0.44, 0, 0.046, 0.31, GRY).box(0.05, 0.034, 0.2, 0, 0.002, 0.2, WD).box(0.036, 0.055, 0.2, 0, -0.03, -0.13, WD, -0.24).box(0.04, 0.105, 0.11, 0, -0.065, -0.25, WD),
      { grip: V(0, -0.01, 0.2), magAt: V(0, 0.03, 0.08), rack: V(0, 0.03, 0.04), hold: 0.33, len: 0.54 }),
    ak: mk(new Kit().box(0.042, 0.075, 0.27, 0, 0.018, 0.04, GRY).box(0.036, 0.02, 0.22, 0, 0.056, 0.03, BLK).box(0.044, 0.045, 0.18, 0, 0.012, 0.27, WD).cyl(0.012, 0.012, 0.12, 0, 0.05, 0.28, WD, Math.PI / 2).cyl(0.011, 0.011, 0.26, 0, 0.03, 0.48, BLK, Math.PI / 2).box(0.012, 0.05, 0.014, 0, 0.06, 0.56, BLK).cyl(0.015, 0.013, 0.04, 0, 0.03, 0.62, BLK, Math.PI / 2).box(0.034, 0.1, 0.042, 0, -0.055, -0.04, WD, 0.3).box(0.036, 0.06, 0.2, 0, -0.02, -0.18, WD, -0.12).box(0.038, 0.1, 0.05, 0, -0.04, -0.28, WD),
      { grip: V(0, -0.015, 0.28), magAt: V(0, -0.1, 0.13), rack: V(0.03, 0.05, 0.02), hold: 0.31, len: 0.64 }, new Kit().box(0.026, 0.09, 0.062, 0, -0.045, 0.115, 0x3b3028, 0.12).box(0.026, 0.1, 0.06, 0, -0.125, 0.145, 0x3b3028, -0.32)),
    lmg: mk(new Kit().box(0.06, 0.095, 0.34, 0, 0.02, 0.05, BLK).box(0.05, 0.02, 0.2, 0, 0.075, 0.04, GRY).box(0.055, 0.055, 0.2, 0, 0.005, 0.32, 0x3f4532).cyl(0.014, 0.014, 0.34, 0, 0.035, 0.56, BLK, Math.PI / 2).cyl(0.019, 0.019, 0.05, 0, 0.035, 0.74, BLK, Math.PI / 2).box(0.012, 0.045, 0.014, 0, 0.07, 0.62, BLK).cyl(0.007, 0.007, 0.24, 0.02, -0.01, 0.52, GRY, Math.PI / 2, 0.06).cyl(0.007, 0.007, 0.24, -0.02, -0.01, 0.52, GRY, Math.PI / 2, -0.06).box(0.036, 0.1, 0.045, 0, -0.065, -0.06, BLK, 0.3).box(0.045, 0.07, 0.2, 0, 0, -0.2, 0x3f4532).box(0.05, 0.13, 0.05, 0, -0.02, -0.3, BLK).box(0.016, 0.014, 0.12, 0, 0.108, 0.17, BLK).box(0.014, 0.05, 0.014, 0, 0.082, 0.22, BLK),
      { grip: V(0, -0.025, 0.3), magAt: V(0, -0.1, 0.08), rack: V(0.04, 0.03, 0.06), hold: 0.31, len: 0.77 }, new Kit().box(0.1, 0.12, 0.13, 0.015, -0.09, 0.09, 0x4b5237).box(0.07, 0.02, 0.05, 0.02, -0.02, 0.09, 0xc39a45)),
    hands: mk(new Kit().box(0.001, 0.001, 0.001, 0, 0, 0, BLK), { grip: V(0.18, -0.02, 0.02), magAt: V(0, 0, 0), rack: V(0, 0, 0), hold: 0.4, len: 0.1 }),
  };
  for (const id in RAIL) for (const a in RAIL[id]) { const m = mesh(ATT[a as AttId]().build(), mat); m.position.set(...RAIL[id][a as AttId]!); m.visible = false; all[id].att[a as AttId] = m; all[id].root.add(m); }
  return all;
}

const magGeo = (w: number, l: number) => () => new Kit().box(w, 0.04, l, 0, 0.02, 0, 0x3a3d40).box(w * 0.7, 0.03, 0.03, 0, 0.03, l / 2, 0xc39a45).build();
const ITEM: Record<Exclude<ItemId, 'gun'>, () => THREE.BufferGeometry> = {
  battery: () => new Kit().box(0.3, 0.2, 0.19, 0, 0.1, 0, 0x1d2023).box(0.31, 0.03, 0.2, 0, 0.2, 0, 0x2f5f9a).cyl(0.018, 0.018, 0.04, 0.1, 0.23, 0.05, 0xa33a2a).cyl(0.018, 0.018, 0.04, -0.1, 0.23, 0.05, 0x9a9d9c).box(0.2, 0.012, 0.03, 0, 0.225, -0.05, 0x111111).build(),
  tire: () => new Kit().cyl(0.33, 0.33, 0.22, 0, 0.11, 0, 0x121213, 0, 0, 0, 20).cyl(0.19, 0.19, 0.235, 0, 0.11, 0, 0x74787a, 0, 0, 0, 12).cyl(0.06, 0.06, 0.25, 0, 0.11, 0, 0x2a2c2d).build(),
  pistolMag: magGeo(0.05, 0.14), smgMag: magGeo(0.05, 0.24), rifleMag: magGeo(0.08, 0.22), akMag: magGeo(0.08, 0.25), pistolMagX: magGeo(0.05, 0.24), akMagX: magGeo(0.09, 0.34),
  smgMagX: () => new Kit().cyl(0.09, 0.09, 0.05, 0, 0.03, 0, 0x3a3d40, 0, 0, 0, 16).box(0.05, 0.04, 0.1, 0, 0.03, 0.1, 0x2c2f31).build(), rifleMagX: () => new Kit().cyl(0.11, 0.11, 0.07, 0, 0.04, 0, 0x2f3234, 0, 0, 0, 16).box(0.07, 0.05, 0.12, 0, 0.04, 0.13, 0x3a3d40).build(),
  lmgBox: () => new Kit().box(0.24, 0.16, 0.13, 0, 0.08, 0, 0x4b5237).box(0.12, 0.02, 0.04, 0, 0.165, 0, 0xc39a45).build(), r357: () => new Kit().box(0.13, 0.08, 0.09, 0, 0.04, 0, 0x7a5a2c).box(0.135, 0.025, 0.095, 0, 0.045, 0, 0xc9c1a2).build(),
  suppressor: () => new Kit().cyl(0.024, 0.024, 0.22, 0, 0.025, 0, 0x141516, Math.PI / 2, 0, 0, 14).cyl(0.026, 0.026, 0.02, 0, 0.026, 0.1, 0x53585b, Math.PI / 2, 0, 0, 14).build(), reddot: () => ATT.reddot().build(),
  foregrip: () => new Kit().box(0.03, 0.036, 0.11, 0, 0.018, 0, 0x202325).box(0.034, 0.06, 0.014, 0, 0.03, -0.05, 0x3a3d40).build(), gunlight: () => new Kit().cyl(0.018, 0.016, 0.1, 0, 0.02, 0, 0x26292b, Math.PI / 2, 0, 0, 10).cyl(0.022, 0.018, 0.03, 0, 0.022, 0.055, 0x1a1c1d, Math.PI / 2, 0, 0, 10).cyl(0.018, 0.018, 0.004, 0, 0.022, 0.071, 0xe8e6d2, Math.PI / 2, 0, 0, 10).build(),
  shells: () => new Kit().box(0.18, 0.1, 0.13, 0, 0.05, 0, 0x9a2b20).box(0.185, 0.03, 0.135, 0, 0.05, 0, 0xd8cfa8).build(), r308: () => new Kit().box(0.18, 0.09, 0.12, 0, 0.045, 0, 0x35523f).box(0.185, 0.03, 0.125, 0, 0.05, 0, 0xc39a45).build(),
  bandage: () => new Kit().cyl(0.06, 0.06, 0.1, 0, 0.06, 0, 0xe2ddcc, Math.PI / 2, 0.4).box(0.16, 0.01, 0.09, 0.06, 0.006, 0, 0xd2ccb8).build(), medkit: () => new Kit().round(0.34, 0.14, 0.26, 0.03, 0, 0.07, 0, 0xb02a22).box(0.18, 0.01, 0.05, 0, 0.142, 0, 0xeeeeea).box(0.05, 0.01, 0.18, 0, 0.142, 0, 0xeeeeea).build(),
  splint: () => new Kit().box(0.32, 0.02, 0.05, 0, 0.012, 0.03, 0x9a7a52).box(0.32, 0.02, 0.05, 0, 0.012, -0.04, 0x8f6f48).box(0.05, 0.035, 0.15, -0.09, 0.018, 0, 0xd2ccb8).box(0.05, 0.035, 0.15, 0.09, 0.018, 0, 0xd2ccb8).build(),
  pills: () => new Kit().cyl(0.035, 0.035, 0.09, 0, 0.045, 0, 0xd98a2b, 0, 0, 0, 12).cyl(0.037, 0.037, 0.025, 0, 0.1, 0, 0xeeeeea, 0, 0, 0, 12).build(),
  frag: () => new Kit().round(0.1, 0.12, 0.1, 0.04, 0, 0.06, 0, 0x3a4a2c).cyl(0.02, 0.02, 0.05, 0, 0.14, 0, 0x8d8d80).build(), plank: () => new Kit().box(1, 0.04, 0.14, 0, 0.02, 0, 0x8f6f48).box(1, 0.04, 0.14, 0.04, 0.06, 0.05, 0x9a7a52, 0, 0.12).build(),
  vest1: () => new Kit().round(0.44, 0.1, 0.5, 0.04, 0, 0.05, 0, 0x2b3138).box(0.3, 0.02, 0.1, 0, 0.1, 0.08, 0x8e9499).build(), vest2: () => new Kit().round(0.46, 0.13, 0.52, 0.04, 0, 0.065, 0, 0x6d6048).box(0.1, 0.05, 0.14, -0.13, 0.14, -0.1, 0x57503c).box(0.1, 0.05, 0.14, 0, 0.14, -0.1, 0x57503c).box(0.1, 0.05, 0.14, 0.13, 0.14, -0.1, 0x57503c).build(),
  pack1: () => new Kit().round(0.34, 0.18, 0.42, 0.07, 0, 0.09, 0, 0x8a3038).round(0.24, 0.08, 0.2, 0.03, 0, 0.18, 0.08, 0x6f252c).build(), pack2: () => new Kit().round(0.38, 0.22, 0.52, 0.08, 0, 0.11, 0, 0x3a5f6e).round(0.28, 0.1, 0.24, 0.04, 0, 0.22, 0.1, 0x2c4a56).build(), pack3: () => new Kit().round(0.46, 0.26, 0.6, 0.07, 0, 0.13, 0, 0x565c3e).round(0.14, 0.12, 0.2, 0.03, -0.14, 0.26, 0.1, 0x464b32).round(0.14, 0.12, 0.2, 0.03, 0.14, 0.26, 0.1, 0x464b32).build(),
  nails: () => { const k = new Kit().box(0.16, 0.08, 0.11, 0, 0.04, 0, 0xa8874f); for (let i = 0; i < 7; i++) k.cyl(0.004, 0.004, 0.09, -0.06 + i * 0.02, 0.09, (i % 3 - 1) * 0.03, 0xb9bcb8, 1.3, i, 0, 5); return k.build(); },
  scrap: () => new Kit().box(0.26, 0.012, 0.18, 0, 0.02, 0, 0x7d8285, 0.05, 0.3, 0.06).box(0.2, 0.012, 0.12, 0.04, 0.045, 0.03, 0x86604a, -0.08, 1.2, 0.1).cyl(0.022, 0.022, 0.26, -0.03, 0.06, -0.03, 0x93989a, Math.PI / 2, 0.8).build(),
  cloth: () => new Kit().round(0.22, 0.06, 0.16, 0.025, 0, 0.03, 0, 0x8a8f7c).round(0.19, 0.05, 0.14, 0.02, 0.01, 0.08, 0, 0x9c6b5a, 0, 0.1).build(),
  plate: () => { const k = new Kit().box(0.44, 0.02, 0.24, 0, 0.012, 0, 0x7b858a); for (const a of [-1, 1]) for (const b of [-1, 1]) k.cyl(0.014, 0.014, 0.012, a * 0.18, 0.026, b * 0.08, 0x3b4042); return k.build(); },
  benchkit: () => new Kit().box(0.6, 0.04, 0.3, 0, 0.03, 0, 0x9a774c).box(0.56, 0.04, 0.08, 0, 0.07, 0.07, 0x7a5c39).box(0.56, 0.04, 0.08, 0, 0.07, -0.07, 0x7a5c39).box(0.12, 0.08, 0.1, 0.1, 0.13, 0, 0x3f5a6b).build(),
  sandbag: () => new Kit().round(0.34, 0.05, 0.22, 0.02, 0, 0.03, 0, 0x8f8059).round(0.32, 0.05, 0.2, 0.02, 0.01, 0.08, 0, 0x9c8c63, 0, 0.1).build(),
  wire: () => { const k = new Kit(); for (let i = 0; i < 4; i++) k.ring(0.14, 0.008, 0, 0.02 + i * 0.022, 0, i % 2 ? 0x9a9c98 : 0x86604a, Math.PI / 2 + (i - 1.5) * 0.05); return k.build(); },
  spikes: () => { const k = new Kit().box(0.5, 0.04, 0.12, 0, 0.02, 0, 0x7d5f3e); for (let i = 0; i < 9; i++) k.cyl(0.001, 0.008, 0.1, -0.22 + i * 0.055, 0.09, (i % 2 - 0.5) * 0.06, 0xb9bcb8, 0, 0, 0, 5); return k.build(); },
  knife: () => new Kit().box(0.2, 0.008, 0.035, 0.06, 0.01, 0, 0xc9cdd0).box(0.1, 0.022, 0.028, -0.09, 0.012, 0, 0x26211d).build(),
  machete: () => new Kit().box(0.42, 0.008, 0.06, 0.1, 0.01, 0, 0x8d9194).box(0.13, 0.024, 0.032, -0.18, 0.013, 0, 0x2f2a25).build(),
  bat: () => new Kit().cyl(0.036, 0.018, 0.8, 0, 0.036, 0, 0xb08a5a, 0, 0, Math.PI / 2).build(),
  axe: () => new Kit().cyl(0.018, 0.018, 0.85, 0, 0.02, 0, 0x9a2a24, 0, 0, Math.PI / 2).box(0.06, 0.03, 0.22, 0.38, 0.02, 0.05, 0x8d9194).build(),
  molotov: () => new Kit().cyl(0.045, 0.045, 0.2, 0, 0.1, 0, 0x6b4a1e).cyl(0.014, 0.018, 0.09, 0, 0.24, 0, 0x4a5a2a).box(0.035, 0.09, 0.02, 0.01, 0.31, 0, 0xd8cfb8, 0.3).build(),
  bottle: () => new Kit().cyl(0.035, 0.035, 0.2, 0, 0.035, 0, 0x3d6b3a, 0, 0, Math.PI / 2).cyl(0.012, 0.014, 0.08, 0.13, 0.035, 0, 0x3d6b3a, 0, 0, Math.PI / 2).build(),
  cans: () => { const k = new Kit(); for (let i = 0; i < 3; i++) k.cyl(0.04, 0.04, 0.1, -0.1 + i * 0.1, 0.04, (i % 2) * 0.05, [0xb9bcb8, 0xa8402e, 0x55803f][i], Math.PI / 2, i * 0.6); return k.build(); },
  fuel: () => new Kit().round(0.24, 0.3, 0.13, 0.03, 0, 0.15, 0, 0xa3341f).box(0.14, 0.025, 0.03, -0.02, 0.335, 0, 0x7d2617).box(0.025, 0.04, 0.03, -0.08, 0.31, 0, 0x7d2617).box(0.025, 0.04, 0.03, 0.04, 0.31, 0, 0x7d2617).cyl(0.022, 0.022, 0.06, 0.09, 0.32, 0, 0x2a2a28, 0, 0, -0.5, 8).build(),
  generator: () => generatorGeo().scale(0.6, 0.6, 0.6),
  rope: () => { const k = new Kit(); for (let i = 0; i < 4; i++) k.ring(0.13 - i * 0.012, 0.02, 0, 0.025 + i * 0.032, 0, i % 2 ? 0xb59a68 : 0xa58b5c, Math.PI / 2); return k.build(); },
  flood: () => new Kit().round(0.3, 0.09, 0.2, 0.02, 0, 0.05, 0, 0xc99a24).box(0.24, 0.012, 0.14, 0, 0.1, 0, 0xcfd4d6).cyl(0.014, 0.014, 0.5, 0, 0.02, 0.16, 0x33363a, 0, 0, Math.PI / 2, 6).build(),
};
/** A portable generator: tube frame, engine, tank on top. */
export function generatorGeo() {
  const k = new Kit(), F = 0x2b2d2f;
  for (const z of [-0.21, 0.21]) { for (const x of [-0.42, 0.42]) k.cyl(0.018, 0.018, 0.62, x, 0.33, z, F, 0, 0, 0, 6); for (const y of [0.05, 0.63]) k.cyl(0.018, 0.018, 0.86, 0, y, z, F, 0, 0, Math.PI / 2, 6); }
  for (const x of [-0.42, 0.42]) for (const y of [0.05, 0.63]) k.cyl(0.018, 0.018, 0.42, x, y, 0, F, Math.PI / 2, 0, 0, 6);
  k.round(0.34, 0.3, 0.32, 0.04, -0.17, 0.24, 0, 0x4a4e50); for (let i = 0; i < 5; i++) k.box(0.3, 0.012, 0.35, -0.17, 0.14 + i * 0.05, 0, 0x34383a);
  k.cyl(0.14, 0.14, 0.3, 0.19, 0.24, 0, 0x5c6164, 0, 0, Math.PI / 2, 14).round(0.62, 0.16, 0.36, 0.05, 0, 0.53, 0, 0xb8341f).cyl(0.045, 0.045, 0.03, 0.12, 0.62, 0, 0x1d1e1f, 0, 0, 0, 10);
  k.box(0.2, 0.16, 0.02, 0.2, 0.36, 0.2, 0x202326).box(0.05, 0.05, 0.02, 0.15, 0.37, 0.212, 0xd0c9b0).box(0.05, 0.05, 0.02, 0.25, 0.37, 0.212, 0xd0c9b0).cyl(0.035, 0.035, 0.2, -0.33, 0.34, -0.19, 0x77706a, Math.PI / 2, 0, 0, 8);
  return k.build();
}
/** The melee weapons as they are held: blade along +x, edge towards +z. */
export const meleeGeo = (id: string) => ITEM[id as Exclude<ItemId, 'gun'>]();
const itemCache = new Map<string, THREE.BufferGeometry>();
/** A model for something lying on the floor. */
export function itemModel(it: Item, mat: THREE.Material): THREE.Object3D {
  if (it.gun) { const gm = gunModels(mat)[it.gun.def.id], g = gm.root; dress(gm, it.gun); const o = new THREE.Group(); g.rotation.z = Math.PI / 2; g.position.y = 0.05; g.scale.setScalar(1.25); o.add(g); return o; }
  let g = itemCache.get(it.id); if (!g) { g = ITEM[it.id as Exclude<ItemId, 'gun'>](); itemCache.set(it.id, g); }
  const m = mesh(g, mat); m.scale.setScalar(it.id === 'plank' ? 1 : 1.3); return m;
}
export const chuteGeo = () => { const g = new THREE.SphereGeometry(2.6, 14, 6, 0, Math.PI * 2, 0, 1.1).toNonIndexed(), n = g.attributes.position.count, c = new Float32Array(n * 3), a = new THREE.Color(0xd8702a), b = new THREE.Color(0xd8d2c0); for (let i = 0; i < n; i++) { const t = i - i % 3, seg = Math.floor((Math.atan2(g.attributes.position.getZ(t) + 0.01, g.attributes.position.getX(t)) + 3.15) / 0.449) % 2, q = seg ? a : b; c.set([q.r, q.g, q.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
