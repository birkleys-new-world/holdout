// Furniture people build for their base, out of what they found: timber, sheet steel, canvas. Feet on the floor at y = 0, front towards +z,
// width along x. Sizes keep to the cells in BUILDS and the half extents in CONTAINERS.
import type * as THREE from 'three';
import { Rng } from '../sim/rng.ts';
import { Kit } from './geo.ts';

const WOOD = 0x8a6a44, DARK = 0x5f452d, PALE = 0x9a774c, STEEL = 0x70767a, BLACK = 0x222528, OLIVE = 0x4b5a37, CANVAS = 0x8f8a6c, RUST = 0x86604a, WHITE = 0xc9cfca;
const H = Math.PI / 2;

/** What holds things (containers). */
export const storeGeo = {
  closet: () => { // rough planks and Z-braced doors, one left ajar on the coats
    const k = new Kit().box(0.94, 1.86, 0.04, 0, 0.93, -0.21, DARK).box(0.04, 1.86, 0.46, -0.45, 0.93, 0, WOOD).box(0.04, 1.86, 0.46, 0.45, 0.93, 0, WOOD).box(0.96, 0.05, 0.48, 0, 1.875, 0, PALE).box(0.94, 0.08, 0.46, 0, 0.04, 0, DARK);
    for (let i = 0; i < 3; i++) k.box(0.134, 1.74, 0.03, -0.36 + i * 0.145, 0.95, 0.22, i % 2 ? 0x8f6f48 : WOOD);
    for (const y of [0.3, 1.6]) k.box(0.42, 0.08, 0.02, -0.215, y, 0.24, DARK); k.box(0.07, 1.36, 0.018, -0.215, 0.95, 0.239, DARK, 0, 0, 0.29).box(0.03, 0.14, 0.03, -0.05, 1, 0.255, BLACK);
    k.box(0.4, 0.015, 0.02, 0.22, 1.62, 0, STEEL); // rail and what hangs on it
    for (const [x, c, h] of [[0.08, 0x4f5a4c, 0.82], [0.2, 0x6b4a3a, 0.94], [0.33, 0x46525e, 0.74]]) k.round(0.09, h, 0.32, 0.035, x, 1.56 - h / 2, -0.01, c);
    k.box(0.36, 0.1, 0.3, 0.22, 0.14, 0, 0x8a8f7c);
    // the other door, swung out a little from its hinge
    const a = 1.05, cx = 0.44 - Math.cos(a) * 0.215, cz = 0.235 + Math.sin(a) * 0.215;
    k.box(0.43, 1.74, 0.03, cx, 0.95, cz, WOOD, 0, a); for (const y of [0.3, 1.6]) k.box(0.4, 0.08, 0.02, cx + 0.011, y, cz + 0.019, DARK, 0, a);
    return k.build();
  },
  shelving: () => { // open timber racking, well stacked
    const k = new Kit(), r = new Rng(31);
    for (const x of [-0.69, 0.69]) for (const z of [-0.19, 0.19]) k.box(0.06, 1.7, 0.06, x, 0.85, z, DARK);
    for (const y of [0.12, 0.62, 1.12, 1.62]) k.box(1.44, 0.035, 0.44, 0, y, 0, PALE);
    k.box(0.03, 1.72, 0.02, 0, 0.86, -0.21, DARK, 0, 0, 0.7);
    for (let i = 0; i < 5; i++) k.box(0.62, 0.035, 0.11, -0.35 + r.range(-0.03, 0.03), 0.16 + i * 0.037, -0.1 + (i % 2) * 0.13, i % 2 ? WOOD : 0x9a7a52); // planks
    for (let i = 0; i < 3; i++) k.round(0.17, 0.2, 0.24, 0.03, 0.14 + i * 0.21, 0.24, 0, [0x55606a, RUST, OLIVE][i]);
    for (let i = 0; i < 4; i++) k.round(0.22, 0.07, 0.3, 0.03, -0.5, 0.675 + i * 0.07, 0, [CANVAS, 0x9c6b5a, 0x8a8f7c, 0x6a5c4c][i], 0, r.range(-0.1, 0.1)); // folded cloth
    for (let i = 0; i < 6; i++) k.cyl(0.055, 0.055, 0.15, -0.2 + i * 0.13, 0.715, r.range(-0.08, 0.1), [0xb9bcb8, 0xa8402e, 0x55803f][i % 3]);
    k.box(0.34, 0.2, 0.3, -0.42, 1.24, 0, 0xa8874f).box(0.35, 0.04, 0.31, -0.42, 1.3, 0, 0x8a6c3a).box(0.3, 0.16, 0.28, 0.02, 1.22, 0, OLIVE).cyl(0.11, 0.11, 0.24, 0.44, 1.26, 0, 0xa3341f);
    for (let i = 0; i < 4; i++) k.box(0.26, 0.012, 0.16, 0.4 + r.range(-0.08, 0.08), 0.665 + i * 0.016, 0.02, i % 2 ? RUST : STEEL, 0, r.range(-0.5, 0.5));
    return k.round(0.5, 0.16, 0.3, 0.07, 0.25, 1.72, 0, 0x3f4a56).build();
  },
  gunrack: () => { // a back board, a slotted foot and a top rail, long guns stood in it
    const k = new Kit().box(1.44, 1.5, 0.04, 0, 0.77, -0.18, WOOD).box(1.44, 0.16, 0.36, 0, 0.08, 0, DARK).box(1.44, 0.07, 0.17, 0, 1.08, -0.1, DARK).box(1.44, 0.05, 0.08, 0, 1.55, -0.16, PALE);
    for (const x of [-0.7, 0.7]) k.box(0.04, 1.56, 0.38, x, 0.78, -0.01, DARK);
    for (let i = 0; i < 4; i++) { // carbine, shotgun, hunting rifle, AK
      const x = -0.47 + i * 0.31, wood = i === 1 || i === 2 ? 0x6e4527 : i === 3 ? 0x8a4f26 : 0x26292b, long = i === 2 ? 0.12 : i === 1 ? 0.05 : 0;
      k.box(0.09, 0.34, 0.07, x, 0.33, 0.05, wood, -0.06).box(0.07, 0.3, 0.075, x, 0.63, 0.025, 0x2b2e31, -0.06).box(0.06, 0.28, 0.06, x, 0.9, 0.005, wood, -0.06).cyl(0.017, 0.017, 0.4 + long, x, 1.22 + long / 2, -0.018, 0x17191b, -0.06, 0, 0, 8).box(0.012, 0.06, 0.02, x, 1.4 + long, -0.015, 0x17191b);
      if (i === 0 || i === 3) k.box(0.05, 0.2, 0.09, x, 0.62, 0.095, i ? 0x8a4f26 : 0x1d1f21, i ? -0.4 : -0.15); // magazine
      if (i === 2) k.cyl(0.025, 0.025, 0.24, x, 0.7, 0.09, 0x111314, -0.06, 0, 0, 10);
      if (i === 1) k.box(0.07, 0.17, 0.07, x, 0.93, 0.02, 0x4a2f1c, -0.06);
      for (const s of [-1, 1]) k.box(0.035, 0.08, 0.12, x + s * 0.075, 1.08, -0.02, DARK);
    }
    return k.build();
  },
  ammochest: () => { // a squat green steel chest, strapped and stencilled
    const k = new Kit().box(0.9, 0.44, 0.44, 0, 0.25, 0, OLIVE).box(0.92, 0.1, 0.46, 0, 0.52, 0, 0x57683f).box(0.86, 0.03, 0.42, 0, 0.015, 0, BLACK).box(0.92, 0.012, 0.465, 0, 0.472, 0, 0x22271a);
    for (const x of [-0.3, 0.3]) k.box(0.07, 0.56, 0.47, x, 0.29, 0, 0x333b27).box(0.06, 0.11, 0.02, x * 0.55, 0.45, 0.238, STEEL);
    k.box(0.22, 0.012, 0.025, 0, 0.3, 0.228, 0xc9c19a).box(0.22, 0.012, 0.025, 0, 0.25, 0.228, 0xc9c19a).box(0.3, 0.008, 0.08, 0, 0.574, 0, 0xc9a43a);
    for (const x of [-0.455, 0.455]) k.box(0.02, 0.04, 0.2, x, 0.38, 0, BLACK).box(0.015, 0.09, 0.03, x, 0.35, 0.09, BLACK).box(0.015, 0.09, 0.03, x, 0.35, -0.09, BLACK);
    return k.build();
  },
  medchest: () => { // white steel on legs, glass doors and a red cross
    const k = new Kit().box(0.88, 0.5, 0.38, 0, 0.43, 0, WHITE).box(0.88, 0.04, 0.38, 0, 1.46, 0, WHITE).box(0.86, 0.78, 0.03, 0, 1.06, -0.17, 0xaeb6b2);
    for (const x of [-0.42, 0.42]) { k.box(0.04, 0.78, 0.38, x, 1.06, 0, WHITE); for (const z of [-0.15, 0.15]) k.box(0.04, 0.18, 0.04, x, 0.09, z, STEEL); }
    for (const y of [0.95, 1.22]) k.box(0.82, 0.015, 0.32, 0, y, 0, 0x9fb4b4);
    const r = new Rng(12); for (let y = 0; y < 3; y++) for (let i = 0; i < 6; i++) { const h = r.range(0.09, 0.17); k.cyl(0.035, 0.035, h, -0.33 + i * 0.132, [0.68, 0.96, 1.23][y] + h / 2, r.range(-0.08, 0.04), [0xd98a2b, 0x8a5237, 0xe2ddcc, 0x3f6a86, 0xe2ddcc][r.int(5)], 0, 0, 0, 8); }
    for (const x of [-0.405, 0, 0.405]) k.box(0.035, 0.78, 0.025, x, 1.06, 0.18, WHITE); k.box(0.84, 0.03, 0.025, 0, 0.69, 0.18, WHITE).box(0.015, 0.1, 0.03, -0.05, 1.05, 0.2, STEEL).box(0.015, 0.1, 0.03, 0.05, 1.05, 0.2, STEEL);
    return k.box(0.24, 0.07, 0.012, 0, 0.44, 0.196, 0xb02a22).box(0.07, 0.24, 0.012, 0, 0.44, 0.197, 0xb02a22).box(0.3, 0.012, 0.09, 0, 1.486, 0, 0xb02a22).box(0.09, 0.012, 0.3, 0, 1.487, 0, 0xb02a22).build();
  },
};

/** The rest (builds.ts). */
export const furnishGeo = {
  barrier: () => { // sleepers spiked to posts, braced from behind
    const k = new Kit(), r = new Rng(19);
    for (const x of [-0.9, -0.3, 0.3, 0.9]) k.box(0.13, 1.14, 0.13, x, 0.57, -0.02, DARK, 0, r.range(-0.1, 0.1)).box(0.08, 0.08, 0.62, x, 0.34, -0.06, 0x6a4f33, -0.72);
    for (let i = 0; i < 5; i++) { const y = 0.14 + i * 0.205; k.box(1.98, 0.18, 0.09, r.range(-0.01, 0.01), y, 0.1, [WOOD, 0x7d5f3e, PALE, 0x80613f][r.int(4)], 0, 0, r.range(-0.012, 0.012)); for (const x of [-0.9, -0.3, 0.3, 0.9]) k.box(0.025, 0.025, 0.02, x, y, 0.15, 0x33363a); }
    return k.box(0.5, 0.17, 0.02, -0.45, 0.76, 0.155, RUST, 0, 0, 0.08).build();
  },
  hesco: () => { // wire baskets lined with cloth and shovelled full
    const k = new Kit(), r = new Rng(23);
    for (let i = 0; i < 3; i++) {
      const x = -0.5 + i * 0.5; k.round(0.47, 1.18, 0.95, 0.05, x, 0.6, 0, i % 2 ? 0x958a70 : 0x8b8168).box(0.42, 0.05, 0.9, x, 1.18, 0, 0x5a4630);
      for (let j = 0; j < 9; j++) k.round(r.range(0.1, 0.2), r.range(0.07, 0.12), r.range(0.1, 0.22), 0.035, x + r.range(-0.13, 0.13), 1.21, r.range(-0.32, 0.32), [0x5a4630, 0x6b563a, 0x4a3a28][r.int(3)], r.range(-0.2, 0.2), r.range(0, 3));
    }
    const wire = 0x565c5e;
    for (const z of [-0.49, 0.49]) { for (let i = 0; i <= 9; i++) k.box(i % 3 ? 0.012 : 0.03, 1.28, 0.012, -0.74 + i * (1.48 / 9), 0.64, z, wire); for (let j = 0; j < 5; j++) k.box(1.5, 0.014, 0.014, 0, 0.06 + j * 0.3, z, wire); }
    for (const x of [-0.745, 0.745]) { for (let i = 1; i < 4; i++) k.box(0.012, 1.28, 0.012, x, 0.64, -0.49 + i * 0.245, wire); for (let j = 0; j < 5; j++) k.box(0.014, 0.014, 0.98, x, 0.06 + j * 0.3, 0, wire); }
    return k.build();
  },
  toolwall: () => { // a board on two posts with the tools hung where you can see what is missing
    const k = new Kit().box(1.42, 1.02, 0.04, 0, 1.25, -0.14, 0xa98c60);
    for (const x of [-0.71, 0.71]) k.box(0.07, 1.8, 0.07, x, 0.9, -0.16, DARK).box(0.08, 0.06, 0.46, x, 0.03, 0, DARK);
    k.box(1.44, 0.06, 0.07, 0, 1.79, -0.14, DARK).box(1.4, 0.04, 0.3, 0, 0.66, -0.02, PALE).box(1.4, 0.04, 0.3, 0, 0.18, -0.02, DARK);
    const z = -0.1;
    k.box(0.035, 0.34, 0.03, -0.56, 1.42, z, 0x7a5a2c).box(0.15, 0.06, 0.05, -0.56, 1.6, z, BLACK); // hammer
    k.box(0.42, 0.13, 0.012, -0.24, 1.55, z, 0xb4b8b8, 0, 0, -0.06).box(0.1, 0.17, 0.035, -0.47, 1.56, z + 0.01, 0x8a4f26); // saw
    for (let i = 0; i < 4; i++) { const x = 0.08 + i * 0.075, h = 0.2 + i * 0.045; k.box(0.025, h, 0.015, x, 1.6 - h / 2, z, STEEL).ring(0.026, 0.011, x, 1.61, z, STEEL); } // spanners
    k.ring(0.13, 0.02, 0.52, 1.47, z, 0xc07a2a).ring(0.1, 0.018, 0.52, 1.47, z + 0.02, 0xc07a2a); // coiled lead
    for (const s of [-1, 1]) k.box(0.022, 0.24, 0.02, -0.5 + s * 0.03, 0.96, z, 0xa33a2a, 0, 0, s * 0.18).box(0.02, 0.09, 0.02, -0.5 - s * 0.012, 1.13, z, STEEL, 0, 0, -s * 0.18); // pliers
    k.box(0.2, 0.09, 0.08, -0.16, 1.08, z + 0.02, 0x2f5f9a).box(0.06, 0.15, 0.06, -0.19, 0.97, z + 0.02, BLACK).cyl(0.012, 0.012, 0.1, -0.01, 1.08, z + 0.02, STEEL, 0, 0, H, 6); // hand drill
    k.box(0.03, 0.44, 0.02, 0.18, 1.02, z, STEEL).box(0.08, 0.14, 0.03, 0.18, 0.8, z, 0x5c4a28); // chisel bar
    k.ring(0.1, 0.012, 0.47, 1.02, z, BLACK).box(0.015, 0.2, 0.012, 0.47, 1.02, z, BLACK, 0, 0, 0.5); // wire wheel
    for (let i = 0; i < 5; i++) k.cyl(0.045, 0.045, 0.11, -0.5 + i * 0.12, 0.735, 0, i % 2 ? 0x9fb4b4 : 0xa8874f, 0, 0, 0, 8);
    return k.box(0.3, 0.14, 0.2, 0.4, 0.75, 0, 0xa02f22).box(0.42, 0.2, 0.24, -0.35, 0.3, 0, OLIVE).box(0.36, 0.16, 0.22, 0.28, 0.28, 0, 0x55606a).build();
  },
  machines: () => { // a lathe on a heavy bench, and a pillar drill beside it
    const k = new Kit();
    for (const x of [-0.72, 0.2]) for (const z of [-0.08, 0.38]) k.box(0.07, 0.72, 0.07, x, 0.36, z, BLACK);
    k.box(1.02, 0.07, 0.6, -0.26, 0.75, 0.15, WOOD).box(0.96, 0.04, 0.5, -0.26, 0.22, 0.15, DARK).box(0.3, 0.18, 0.28, -0.4, 0.33, 0.15, 0xa02f22);
    // lathe: bed, headstock with its chuck, carriage, tailstock
    for (const z of [0.1, 0.24]) k.box(0.9, 0.04, 0.045, -0.27, 0.86, z, 0x9aa09e);
    k.box(0.94, 0.05, 0.22, -0.27, 0.81, 0.17, 0x3f5a4a).round(0.22, 0.24, 0.26, 0.04, -0.62, 1, 0.17, 0x4d6e5a).cyl(0.085, 0.085, 0.07, -0.47, 1.01, 0.17, 0xb4b8b8, 0, 0, H).cyl(0.022, 0.022, 0.36, -0.27, 1.01, 0.17, 0x8d9194, 0, 0, H, 8);
    k.box(0.13, 0.08, 0.26, -0.22, 0.91, 0.19, 0x3f5a4a).box(0.06, 0.08, 0.06, -0.22, 0.98, 0.25, STEEL).ring(0.05, 0.01, -0.22, 0.86, 0.43, BLACK).round(0.12, 0.17, 0.14, 0.03, 0.08, 0.96, 0.17, 0x4d6e5a).cyl(0.014, 0.014, 0.08, -0.02, 1.01, 0.17, 0xb4b8b8, 0, 0, H, 8).ring(0.06, 0.012, 0.17, 0.96, 0.17, BLACK, 0, H);
    // pillar drill
    k.box(0.4, 0.07, 0.46, 0.51, 0.035, -0.16, BLACK).cyl(0.04, 0.04, 1.5, 0.51, 0.8, -0.3, 0x9aa09e).box(0.32, 0.035, 0.3, 0.51, 0.86, -0.13, STEEL).round(0.2, 0.22, 0.44, 0.05, 0.51, 1.45, -0.18, 0x4d6e5a);
    k.cyl(0.09, 0.09, 0.2, 0.51, 1.5, -0.42, 0x33363a, 0, 0, 0, 12).cyl(0.032, 0.032, 0.12, 0.51, 1.28, -0.02, 0xb4b8b8).cyl(0.008, 0.008, 0.14, 0.51, 1.16, -0.02, 0x8d9194, 0, 0, 0, 6).cyl(0.035, 0.035, 0.05, 0.63, 1.42, -0.08, BLACK, 0, 0, H);
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; k.cyl(0.01, 0.01, 0.2, 0.66, 1.42 + Math.cos(a) * 0.09, -0.08 + Math.sin(a) * 0.09, STEEL, a, 0, 0, 6); }
    for (let i = 0; i < 6; i++) k.box(0.12, 0.012, 0.02, -0.55 + i * 0.09, 0.795, 0.4, i % 2 ? STEEL : RUST, 0, i * 0.7);
    return k.build();
  },
  stretcher: () => { // a wheeled stretcher with straps, a lamp on an arm and a tray of instruments
    const k = new Kit().box(0.64, 0.05, 1.82, -0.1, 0.62, 0, 0x8b9291).round(0.6, 0.1, 1.76, 0.04, -0.1, 0.68, 0, 0x3f5560).round(0.44, 0.08, 0.3, 0.035, -0.1, 0.75, -0.68, 0xb4b3a8);
    for (const x of [-0.41, 0.21]) { k.box(0.025, 0.025, 1.6, x, 0.76, 0.03, STEEL); for (const z of [-0.75, 0.78]) k.box(0.025, 0.14, 0.025, x, 0.69, z, STEEL).box(0.04, 0.58, 0.04, x, 0.33, z * 0.98, STEEL).cyl(0.075, 0.075, 0.045, x, 0.075, z, BLACK, 0, 0, H); }
    for (const z of [-0.75, 0.75]) k.box(0.62, 0.03, 0.03, -0.1, 0.25, z, STEEL);
    k.box(0.58, 0.03, 1.46, -0.1, 0.25, 0, 0x6d7375).box(0.3, 0.12, 0.4, -0.16, 0.33, 0.2, 0xb02a22);
    for (const z of [-0.28, 0.2, 0.64]) { k.box(0.64, 0.02, 0.075, -0.1, 0.738, z, 0x2a2c2e).box(0.09, 0.025, 0.06, 0.06, 0.742, z, 0xb4b8b8); for (const x of [-0.41, 0.21]) k.box(0.014, 0.13, 0.075, x, 0.68, z, 0x2a2c2e); }
    // the lamp: up a pole at the head, out over the chest
    k.cyl(0.018, 0.022, 1.5, -0.44, 0.75, -0.88, STEEL).box(0.03, 0.03, 0.56, -0.38, 1.52, -0.67, STEEL, 0, 0.26).cyl(0.07, 0.15, 0.1, -0.29, 1.5, -0.4, 0x9ca09c, 0.25, 0, 0, 16).cyl(0.12, 0.12, 0.02, -0.29, 1.445, -0.412, 0xf2eed8, 0.25, 0, 0, 16);
    k.cyl(0.015, 0.015, 0.8, 0.38, 0.4, 0.22, STEEL).box(0.24, 0.018, 0.4, 0.37, 0.81, 0.22, 0xb4b8b8).box(0.2, 0.03, 0.2, 0.38, 0.03, 0.22, BLACK);
    for (let i = 0; i < 5; i++) k.box(0.018, 0.012, 0.15 - (i % 2) * 0.04, 0.29 + i * 0.04, 0.826, 0.18, i % 2 ? 0xdfe5e0 : 0x55585a);
    return k.cyl(0.035, 0.035, 0.08, 0.31, 0.86, 0.36, 0xe2ddcc).cyl(0.025, 0.025, 0.11, 0.42, 0.875, 0.37, 0x8a5237).build();
  },
  hammock: () => { // canvas slung between two posts, footed so that it stands anywhere
    const k = new Kit(), sag = (z: number) => 0.52 + 0.36 * (z / 0.74) ** 2;
    for (const z of [-0.94, 0.94]) k.box(0.09, 1.26, 0.09, 0, 0.63, z, DARK).box(0.8, 0.07, 0.1, 0, 0.035, z, DARK).box(0.06, 0.4, 0.06, -0.18, 0.17, z, WOOD, 0, 0, -0.75).box(0.06, 0.4, 0.06, 0.18, 0.17, z, WOOD, 0, 0, 0.75);
    k.box(0.08, 0.07, 1.86, 0, 0.1, 0, WOOD);
    for (let i = 0; i < 12; i++) {
      const a = -0.74 + i * (1.48 / 12), b = a + 1.48 / 12, y0 = sag(a), y1 = sag(b), len = Math.hypot(b - a, y1 - y0) + 0.01, rx = -Math.atan2(y1 - y0, b - a), w = 0.72 - Math.abs((a + b) / 2) * 0.22;
      k.box(w, 0.022, len, 0, (y0 + y1) / 2, (a + b) / 2, i % 2 ? 0x767c55 : CANVAS, rx); for (const s of [-1, 1]) k.box(0.035, 0.05, len, s * w / 2, (y0 + y1) / 2 + 0.012, (a + b) / 2, 0x55593c, rx);
    }
    for (const s of [-1, 1]) for (const x of [-0.26, 0, 0.26]) { const dx = -x, dz = 0.2, dy = 0.32, len = Math.hypot(dx, dy, dz); k.box(0.012, 0.012, len, x / 2, (sag(0.74) + 1.2) / 2, s * 0.84, 0xcfc8b0, -Math.atan2(dy, Math.hypot(dx, dz)) * s, Math.atan2(dx * s, dz)); }
    return k.round(0.42, 0.09, 0.26, 0.04, 0, sag(0.52) + 0.05, -0.52, 0xb4b3a8, 0.4).round(0.5, 0.05, 0.34, 0.02, 0, sag(0.4) + 0.05, 0.4, 0x6a5c4c, -0.36).build();
  },
  bed: () => { // head at -z: mattress, blanket turned down, pillow
    const k = new Kit().box(0.94, 0.14, 1.9, 0, 0.21, 0, DARK).round(0.88, 0.2, 1.84, 0.07, 0, 0.35, 0, 0xa39d8c);
    for (const x of [-0.45, 0.45]) k.box(0.09, 0.9, 0.09, x, 0.45, -0.94, WOOD).box(0.09, 0.56, 0.09, x, 0.28, 0.94, WOOD);
    for (const y of [0.56, 0.74]) k.box(0.84, 0.13, 0.04, 0, y, -0.95, PALE); k.box(0.84, 0.13, 0.04, 0, 0.42, 0.95, PALE);
    k.round(0.94, 0.09, 1.2, 0.04, 0, 0.44, 0.3, 0x5a6470).round(0.945, 0.05, 0.22, 0.02, 0, 0.485, -0.27, 0x9aa0a0).box(0.946, 0.008, 0.09, 0, 0.488, 0.52, 0x8a3a30);
    return k.round(0.6, 0.13, 0.36, 0.06, 0, 0.5, -0.68, 0xcac5b4, 0, 0.04).build();
  },
  heater: () => { // a drum stove with its door and flue
    const k = new Kit().cyl(0.19, 0.19, 0.46, 0, 0.4, 0, 0x2b2a29, 0, 0, 0, 16).cyl(0.205, 0.205, 0.04, 0, 0.64, 0, 0x45413d, 0, 0, 0, 16).cyl(0.205, 0.205, 0.04, 0, 0.18, 0, 0x45413d, 0, 0, 0, 16).cyl(0.197, 0.197, 0.02, 0, 0.52, 0, RUST, 0, 0, 0, 16);
    for (const x of [-0.13, 0.13]) for (const z of [-0.13, 0.13]) k.box(0.04, 0.17, 0.04, x, 0.085, z, BLACK);
    k.box(0.23, 0.2, 0.04, 0, 0.36, 0.18, 0x45413d).box(0.03, 0.06, 0.035, 0.1, 0.37, 0.215, STEEL).box(0.24, 0.025, 0.09, 0, 0.225, 0.2, 0x45413d);
    k.cyl(0.065, 0.065, 1.2, 0, 1.26, -0.08, 0x4a4643).cyl(0.075, 0.075, 0.04, 0, 1.2, -0.08, RUST).cyl(0.075, 0.075, 0.04, 0, 1.84, -0.08, BLACK).cyl(0.08, 0.075, 0.1, 0.1, 0.71, 0.05, 0x8d9194);
    return k.build();
  },
  lamp: () => { // a standard lamp, wired for the generator
    return new Kit().cyl(0.14, 0.17, 0.05, 0, 0.025, 0, BLACK, 0, 0, 0, 16).cyl(0.018, 0.018, 1.42, 0, 0.75, 0, STEEL).cyl(0.07, 0.19, 0.18, 0, 1.55, 0, 0x5f7f74, 0, 0, 0, 16).cyl(0.04, 0.04, 0.07, 0, 1.44, 0, BLACK).box(0.012, 0.012, 0.22, 0.03, 0.012, -0.2, BLACK, 0, -0.2).build();
  },
  radioset: () => { // an old army set on a small table: dials, a grille, handset and whip aerial
    const k = new Kit().box(0.96, 0.05, 0.48, 0, 0.6, 0, WOOD);
    for (const x of [-0.43, 0.43]) for (const z of [-0.19, 0.19]) k.box(0.05, 0.58, 0.05, x, 0.29, z, DARK);
    k.box(0.86, 0.03, 0.36, 0, 0.16, 0, DARK).box(0.24, 0.14, 0.22, -0.22, 0.25, 0, BLACK);
    k.round(0.56, 0.34, 0.28, 0.025, -0.14, 0.8, -0.06, OLIVE).box(0.52, 0.3, 0.015, -0.14, 0.8, 0.085, 0x3a452b).box(0.18, 0.09, 0.012, -0.27, 0.875, 0.095, 0xd8cfa8).box(0.008, 0.07, 0.006, -0.25, 0.87, 0.103, 0xa33a2a, 0, 0, -0.5);
    for (let i = 0; i < 6; i++) k.box(0.17, 0.012, 0.012, 0.01, 0.72 + i * 0.033, 0.095, BLACK);
    for (const [x, y, r] of [[-0.34, 0.74, 0.038], [-0.23, 0.74, 0.038], [-0.07, 0.915, 0.026], [0.02, 0.915, 0.026], [0.09, 0.915, 0.026]]) k.cyl(r, r, 0.035, x, y, 0.108, BLACK, H).box(0.008, r, 0.006, x, y + r / 2, 0.128, WHITE);
    for (const x of [-0.39, 0.11]) k.box(0.02, 0.36, 0.03, x, 0.8, 0.095, BLACK);
    k.cyl(0.006, 0.012, 0.66, 0.1, 1.28, -0.14, BLACK, 0, 0, -0.06, 6).cyl(0.025, 0.025, 0.04, 0.08, 0.98, -0.14, STEEL);
    k.box(0.07, 0.05, 0.22, 0.3, 0.655, 0.05, BLACK, 0, 0.4).round(0.08, 0.05, 0.07, 0.02, 0.255, 0.68, -0.03, BLACK).round(0.08, 0.05, 0.07, 0.02, 0.345, 0.68, 0.14, BLACK);
    for (let i = 0; i < 5; i++) k.ring(0.028, 0.006, 0.19 - i * 0.012, 0.635, 0.1 + i * 0.02, BLACK, H);
    return k.box(0.14, 0.006, 0.18, 0.36, 0.63, -0.12, 0xc4bda6, 0, -0.3).build();
  },
  muffler: () => { // a baffle box of sheet and ply, lined with blankets, with a stack for the fumes
    const k = new Kit().box(1.42, 0.66, 0.44, 0, 0.37, 0, 0x7a6a4e).box(1.48, 0.05, 0.5, 0, 0.74, 0, STEEL);
    for (let i = 0; i < 15; i++) k.box(0.035, 0.035, 0.5, -0.7 + i * 0.1, 0.775, 0, 0x8a9092);
    for (const x of [-0.72, 0, 0.72]) for (const z of [-0.23, 0.23]) k.box(0.06, 0.74, 0.05, x, 0.37, z, DARK);
    for (let i = 0; i < 6; i++) k.box(0.56, 0.035, 0.05, -0.36, 0.2 + i * 0.08, 0.235, BLACK, 0.5);
    k.round(0.6, 0.54, 0.04, 0.018, 0.36, 0.4, 0.235, 0x6a5c4c).box(0.6, 0.015, 0.012, 0.36, 0.4, 0.26, CANVAS).box(0.015, 0.54, 0.012, 0.2, 0.4, 0.26, CANVAS).box(0.015, 0.54, 0.012, 0.52, 0.4, 0.26, CANVAS);
    return k.cyl(0.055, 0.055, 0.36, 0.52, 0.94, -0.08, 0x4a4643).cyl(0.085, 0.085, 0.07, 0.52, 1.14, -0.08, RUST).box(0.28, 0.14, 0.012, -0.4, 0.62, 0.236, 0xc9a43a).build();
  },
};

/** The bits that light up: the fire behind the stove door, and the lamp's bulb. */
export const stoveGlowGeo = (): THREE.BufferGeometry => { const k = new Kit().box(0.15, 0.1, 0.008, 0, 0.36, 0.203, 0xffffff); for (const x of [-0.04, 0, 0.04]) k.box(0.012, 0.11, 0.006, x, 0.36, 0.209, 0x1a0d06); return k.build(); };
export const lampBulbGeo = (): THREE.BufferGeometry => new Kit().cyl(0.14, 0.14, 0.03, 0, 1.455, 0, 0xffffff, 0, 0, 0, 16).round(0.08, 0.1, 0.08, 0.038, 0, 1.43, 0, 0xffffff).build();
