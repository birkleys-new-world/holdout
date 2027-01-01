// Everything in the scene that isn't a person or an effect. Static scenery is built chunk by chunk around the camera.
import * as THREE from 'three';
import { GRID, MATERIALS, type Mat } from '../sim/config.ts';
import { Rng } from '../sim/rng.ts';
import type { Container, Sim, SimEvent } from '../sim/sim.ts';
import { chunkAt, type Chunk } from '../sim/stream.ts';
import { cellAt, type Roof } from '../sim/structures.ts';
import type { Glow } from './fire.ts';
import { TILE, tileKey, tileOf } from '../sim/tiles.ts';
import { GROUND, type Lamp } from '../sim/worldgen.ts';
import { BuildView } from './builds.ts';
import { snowOnTop, SNOW_RGB, SOIL, SOIL_GLSL } from './soil.ts';
import { DENSITY, PlantView } from './plants.ts';
import { opt } from '../settings.ts';
import { flat, level, OFF, STOREY, TOP } from '../sim/levels.ts';
import type { Tall } from '../sim/floors.ts';
import { eye, floorMesh, floorTextures, lift, near, open, shown, stairMesh, flightMesh, flooring, landingMesh, scrapeMesh } from './storeys.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { boxGeo, chuteGeo, doorGeo, shutterGeo, fireGeo, itemModel, lampGeo, METAL, propGeo, pumpGeo, stumpGeo, rockGeo, roofGeo, tentGeo, treeGeo, radioGeo } from './models.ts';
import { DOOR_H, WINDOW_Y, type Door, type Window } from './structs.ts';
import { blockTexture, noiseNormal, roofTexture } from './textures.ts';

const MATS = Object.keys(MATERIALS).filter(m => m !== 'glass') as Mat[];
const REACH = { in: 42, out: 60, n: 2 }, WIDE = { in: 84, out: 100, n: 4 }; // metres from the camera focus to a chunk's edge, and how many chunks that is; the second for the view from above
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

interface RoofView { r: Roof; m: THREE.Mesh; mat: THREE.MeshStandardMaterial; k: number }
interface ChunkView { group: THREE.Group; blocks: number[]; windows: number[]; doors: number[]; roofs: RoofView[]; boxes: number[]; own: THREE.BufferGeometry[]; /** Upper storeys, one group for each building, so that they can be left out. */ upper: { b: Tall; k: number; g: THREE.Group }[]; /** floors and stairs, drawn again when some of them breaks */ plans: { b: Tall; k: number; g: THREE.Group; rev: number }[]; lamps: { l: { x: number; z: number }; m: THREE.Object3D }[]; at: (x: number, z: number) => THREE.Group; grass?: { m: THREE.InstancedMesh; cells: number[] } }

/** Models for the things map regions add (worldgen thing()). Plain shapes in the colours of the real kit. */
const LOOKS: Record<string, () => THREE.BufferGeometry> = {
  logs: () => { const k = new Kit(); for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) k.cyl(0.24, 0.26, 6, (i - (3 - row) / 2) * 0.5, 0.25 + row * 0.44, 0, [0x7a5a3a, 0x6b4e33, 0x856446][(i + row) % 3], 0, 0, Math.PI / 2, 9); return k.build(); },
  mast: () => new Kit().cyl(0.05, 0.08, 12, 0, 6, 0, 0x9a9c98).box(0.9, 0.04, 0.04, 0, 11.2, 0, 0x9a9c98).cyl(0.12, 0.12, 0.2, 0.45, 11.35, 0, 0xd8d8d0).cyl(0.12, 0.12, 0.2, -0.45, 11.35, 0, 0xd8d8d0).build(),
  screen: () => new Kit().box(0.7, 0.6, 0.6, 0, 1.3, 0, 0xe8e6dc).box(0.05, 1, 0.05, 0.3, 0.5, 0.25, 0xd0cec4).box(0.05, 1, 0.05, -0.3, 0.5, 0.25, 0xd0cec4).box(0.05, 1, 0.05, 0.3, 0.5, -0.25, 0xd0cec4).box(0.05, 1, 0.05, -0.3, 0.5, -0.25, 0xd0cec4).build(),
  chum: () => new Kit().cyl(0.05, 2, 3.6, 0, 1.8, 0, 0x6e5f4c, 0, 0, 0, 14).cyl(0.02, 0.35, 0.9, 0, 3.9, 0, 0x8a7a5e, 0, 0, 0, 8).build(),
  scarecrow: () => new Kit().box(0.07, 1.9, 0.07, 0, 0.95, 0, 0x6b5238).box(1.5, 0.06, 0.06, 0, 1.42, 0, 0x6b5238).box(0.46, 0.62, 0.24, 0, 1.2, 0, 0x4a5560).box(0.44, 0.17, 0.17, 0.44, 1.42, 0, 0x4a5560).box(0.44, 0.17, 0.17, -0.44, 1.42, 0, 0x4a5560).box(0.36, 0.3, 0.2, 0, 0.78, 0, 0x4d4434)
    .round(0.27, 0.3, 0.27, 0.1, 0, 1.68, 0, 0xb59a68).cyl(0.31, 0.33, 0.03, 0, 1.79, 0, 0x6e5a34).cyl(0.13, 0.17, 0.17, 0, 1.88, 0, 0x7a6439).box(0.16, 0.05, 0.12, 0.72, 1.42, 0, 0xc2a765).box(0.16, 0.05, 0.12, -0.72, 1.42, 0, 0xc2a765).box(0.24, 0.05, 0.2, 0, 0.62, 0, 0xc2a765).build(),
  tractor: () => { const k = new Kit().box(0.62, 0.55, 1.5, 0, 0.95, 0.75, 0x8f3a24).box(0.66, 0.06, 1.52, 0, 1.25, 0.75, 0xa0452b).box(0.5, 0.42, 0.04, 0, 0.92, 1.52, 0x2b2c2a).box(1.1, 0.5, 1, 0, 0.85, -0.55, 0x7d3220).box(1.16, 0.06, 1.2, 0, 2.05, -0.5, 0x8f3a24).cyl(0.045, 0.045, 0.7, 0.2, 1.6, 0.95, 0x3a3835).box(0.44, 0.08, 0.4, 0, 1.2, -0.65, 0x2c2a27).box(0.44, 0.4, 0.07, 0, 1.4, -0.86, 0x2c2a27);
    for (const a of [-1, 1]) { for (const b of [0, -1]) k.box(0.05, 0.95, 0.05, a * 0.52, 1.57, b, 0x6b2b1b); k.cyl(0.68, 0.68, 0.32, a * 0.78, 0.66, -0.6, 0x23221f, 0, 0, Math.PI / 2, 16).cyl(0.34, 0.34, 0.34, a * 0.78, 0.66, -0.6, 0xb09540, 0, 0, Math.PI / 2, 12).cyl(0.36, 0.36, 0.2, a * 0.5, 0.36, 1.15, 0x23221f, 0, 0, Math.PI / 2, 14).cyl(0.17, 0.17, 0.22, a * 0.5, 0.36, 1.15, 0xb09540, 0, 0, Math.PI / 2, 10); } return k.build(); },
  firetruck: () => { // cab at +z, the ladder on its back
    const k = new Kit(), R = 0x9c2f24, W = 0xc4bfae, D = 0x23282a, C = 0x9aa09e; k.box(2.1, 0.24, 7.1, 0, 0.58, 0, 0x2b2e30).round(2.3, 1.55, 2.1, 0.14, 0, 1.45, 2.6, R).round(2.3, 1.45, 4.9, 0.08, 0, 1.4, -1.15, R).box(2.34, 0.14, 7.2, 0, 1.0, 0.02, W).box(2.06, 0.62, 0.05, 0, 1.75, 3.64, 0x1a2529).box(1.5, 0.34, 0.05, 0, 1.12, 3.66, D).box(2.3, 0.26, 0.24, 0, 0.62, 3.72, 0xb7bab4).box(2.3, 0.2, 0.2, 0, 0.6, -3.62, 0xb7bab4).box(1.5, 0.1, 0.34, 0, 2.27, 2.9, 0x33383a);
    for (const a of [-1, 1]) { k.cyl(0.13, 0.13, 0.05, a * 0.9, 1.1, 3.67, 0xd2cdb5, Math.PI / 2).cyl(0.13, 0.13, 0.16, a * 0.55, 2.38, 2.9, 0x3b5f8c).box(0.03, 0.55, 0.75, a * 1.16, 1.75, 3.0, 0x1a2529).box(0.03, 0.55, 0.7, a * 1.16, 1.75, 2.1, 0x1a2529).box(0.02, 1.35, 0.03, a * 1.165, 1.4, 2.54, 0x6f2018).box(0.05, 0.05, 0.2, a * 1.17, 1.3, 2.75, C).box(0.04, 0.34, 0.18, a * 1.34, 1.8, 3.55, D); for (const z of [2.55, -1.75]) k.cyl(0.5, 0.5, 0.32, a * 0.98, 0.5, z, 0x1f2020, 0, 0, Math.PI / 2, 16).cyl(0.24, 0.24, 0.33, a * 1.0, 0.5, z, C, 0, 0, Math.PI / 2, 10); k.box(0.07, 0.09, 5.6, a * 0.38, 2.32, -0.7, C).box(0.06, 0.07, 5.0, a * 0.3, 2.44, -0.9, 0xb0b5b2).box(0.05, 0.34, 4.8, a * 1.1, 2.2, -1.2, R); }
    for (let z = -3.3; z < 2; z += 0.36) k.cyl(0.02, 0.02, 0.74, 0, 2.33, z, C, 0, 0, Math.PI / 2, 6); k.cyl(0.32, 0.32, 0.5, 0.75, 2.3, -2.9, 0x8a3a2e, 0, 0, Math.PI / 2, 14); for (let i = 0; i < 6; i++) k.box(0.34, 0.09, 0.02, -0.85 + i * 0.34, 0.86, -3.62, i % 2 ? W : R);
    return k.box(1.9, 0.95, 0.03, 0, 1.55, -3.61, 0x8d938f).cyl(0.08, 0.08, 0.14, -0.4, 1.1, -3.66, 0xb0893f, Math.PI / 2).cyl(0.08, 0.08, 0.14, 0.4, 1.1, -3.66, 0xb0893f, Math.PI / 2).build(); },
  pole: () => new Kit().cyl(0.045, 0.045, 4.75, 0, 2.375, 0, 0xb0893f, 0, 0, 0, 12).cyl(0.42, 0.46, 0.07, 0, 0.035, 0, 0x2b2e30, 0, 0, 0, 16).cyl(0.09, 0.09, 0.05, 0, 0.09, 0, 0x8a6a30).build(),
  parking: () => { const k = new Kit().box(11.2, 0.008, 0.09, 0, 0.01, -2.55, 0x9a978a); for (let i = -2; i <= 2; i++) k.box(0.1, 0.008, 5, i * 2.8, 0.01, 0, 0xa5a294); return k.build(); },
  trolleybay: () => { const k = new Kit(); for (const a of [-1, 1]) { k.cyl(0.03, 0.03, 2.6, 0, 1, a * 0.9, 0x9aa09e, 0, 0, Math.PI / 2, 8).cyl(0.03, 0.03, 2.6, 0, 0.5, a * 0.9, 0x9aa09e, 0, 0, Math.PI / 2, 8); for (const b of [-1.28, 0, 1.28]) k.cyl(0.03, 0.03, 1, b, 0.5, a * 0.9, 0x9aa09e, 0, 0, 0, 8); } return k.box(0.5, 0.4, 0.03, -1.28, 1.5, -0.9, 0x3f6a86, 0, Math.PI / 2).cyl(0.025, 0.025, 1.6, -1.28, 0.8, -0.9, 0x9aa09e).build(); },
  mallsign: () => { const k = new Kit(); for (const a of [-1, 1]) k.box(0.28, 6.4, 0.28, a * 1.3, 3.2, 0, 0x5d656a); k.box(3.4, 1.5, 0.4, 0, 5.4, 0, 0x2f5560).box(3.5, 0.12, 0.46, 0, 6.2, 0, 0xc4bba4).box(3.5, 0.12, 0.46, 0, 4.6, 0, 0xc4bba4); for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) k.box(0.16, 0.5 + (i % 3) * 0.22, 0.03, -0.9 + i * 0.32, 5.35, s * 0.215, [0x8fbf9f, 0x7fb0b0, 0xa8c890][i % 3], 0, 0, 0.12); k.box(0.7, 0.12, 0.03, 0.95, 5.6, s * 0.215, 0xd8d3bf).box(0.7, 0.08, 0.03, 0.95, 5.3, s * 0.215, 0xd8d3bf); for (let i = 0; i < 3; i++) k.box(2.3, 0.42, 0.16, 0, 3.9 - i * 0.55, 0, [0x8a3a30, 0xb09a4e, 0x3f5a6a][i]).box(1.4, 0.12, 0.02, -0.2, 3.9 - i * 0.55, s * 0.09, 0xc9c0a8); } return k.build(); },
  fountain: () => { const k = new Kit().cyl(1.85, 1.95, 0.5, 0, 0.25, 0, 0x8f8c80, 0, 0, 0, 28).cyl(1.6, 1.6, 0.03, 0, 0.5, 0, 0x2c3a35, 0, 0, 0, 28).cyl(0.22, 0.34, 0.9, 0, 0.7, 0, 0x9c998c).cyl(0.75, 0.3, 0.16, 0, 1.18, 0, 0x9c998c, 0, 0, 0, 20).cyl(0.66, 0.66, 0.02, 0, 1.265, 0, 0x3a463c, 0, 0, 0, 20).cyl(0.08, 0.13, 0.4, 0, 1.45, 0, 0x9c998c), r = new Rng(47); k.ring(1.75, 0.07, 0, 0.52, 0, 0xa5a294, Math.PI / 2); for (let i = 0; i < 16; i++) { const a = r.range(0, 6.28), d = r.range(0.45, 1.5); k.box(r.range(0.05, 0.16), 0.01, r.range(0.05, 0.14), Math.sin(a) * d, 0.522, Math.cos(a) * d, r.pick([0xb09a55, 0x6b5a34, 0xc4c0b0]), 0, a); } return k.build(); },
  malltree: () => { const k = new Kit().cyl(1.35, 1.35, 0.5, 0, 0.25, 0, 0x8f8c80, 0, 0, 0, 20).cyl(1.2, 1.2, 0.03, 0, 0.5, 0, 0x33291e, 0, 0, 0, 20).cyl(0.07, 0.12, 2.6, 0, 1.75, 0, 0x5a4632, 0.04, 0, 0.05), r = new Rng(53); for (let i = 0; i < 9; i++) { const a = i * 0.7, l = r.range(0.5, 1.1); k.box(0.035, l, 0.035, Math.sin(a) * l * 0.4, 2.5 + (i % 4) * 0.2, Math.cos(a) * l * 0.4, 0x5a4632, 0.9, a); } for (let i = 0; i < 46; i++) { const a = r.range(0, 6.28), d = r.range(0.2, 1.05); k.box(0.16, 0.012, 0.09, Math.sin(a) * d, r.range(2.3, 3.4), Math.cos(a) * d, r.pick([0x7d6f42, 0x8a6a35, 0x5f6a38]), r.range(-1, 1), a, r.range(-1, 1)); } for (let i = 0; i < 18; i++) { const a = r.range(0, 6.28), d = r.range(0.2, 1.7); k.box(0.12, 0.008, 0.08, Math.sin(a) * d, d < 1.2 ? 0.525 : 0.012, Math.cos(a) * d, r.pick([0x7d6f42, 0x8a6a35]), 0, a); } return k.build(); },
  hydrant: () => new Kit().cyl(0.15, 0.17, 0.08, 0, 0.04, 0, 0x7a2a20).cyl(0.11, 0.12, 0.55, 0, 0.34, 0, 0xa0372a).cyl(0.03, 0.13, 0.14, 0, 0.68, 0, 0xa0372a).cyl(0.055, 0.055, 0.36, 0, 0.45, 0, 0xc4bfae, 0, 0, Math.PI / 2).cyl(0.07, 0.07, 0.14, 0, 0.42, 0.14, 0xc4bfae, Math.PI / 2).build(),
  bus: () => { // a short old one: white over orange, front at +z, its door open on the right
    const k = new Kit().round(2.36, 1.1, 8, 0.16, 0, 1.1, 0, 0xb8742e).round(2.3, 1.1, 7.9, 0.2, 0, 2.05, 0, 0xc4bfae).box(2.4, 0.07, 7.9, 0, 1.55, 0, 0xc4bfae).box(2.2, 0.2, 7.8, 0, 0.5, 0, 0x33383a).box(2, 0.8, 0.04, 0, 2.05, 3.96, 0x1c282d).box(1.9, 0.6, 0.04, 0, 2.1, -3.96, 0x1c282d).box(1.2, 0.2, 0.05, 0, 2.52, 3.92, 0x2b2320).box(2.3, 0.2, 0.12, 0, 0.62, 4.02, 0x55585a).box(2.3, 0.2, 0.12, 0, 0.62, -4.02, 0x55585a).box(1.1, 0.4, 0.04, 0, 1.05, 4.01, 0x2b2e30);
    for (const a of [-1, 1]) { for (let i = 0; i < 6; i++) if (a < 0 || i < 5) k.box(0.03, 0.7, 0.94, a * 1.155, 2.05, -3.1 + i * 1.12, i === 2 ? 0x0e1214 : 0x1c282d); k.cyl(0.15, 0.15, 0.04, a * 0.85, 1.05, 4.02, 0xcfcab2, Math.PI / 2).box(0.03, 0.26, 0.16, a * 1.36, 2.2, 3.9, 0x23282a); for (const z of [-2.3, 2.3]) k.cyl(0.47, 0.47, 0.3, a * 1.02, 0.47, z, 0x1f2020, 0, 0, Math.PI / 2, 16).cyl(0.22, 0.22, 0.31, a * 1.03, 0.47, z, 0x9a9d98, 0, 0, Math.PI / 2, 10); }
    return k.box(0.03, 1.9, 0.8, 1.17, 1.4, 3.1, 0x14191b).box(0.03, 1.8, 0.4, 1.38, 1.4, 3.52, 0xb8742e, 0, -1.2).box(0.8, 0.05, 1.2, 0, 2.64, 1.5, 0xaaa594).box(0.8, 0.05, 1.2, 0, 2.64, -1.8, 0xaaa594).box(1.3, 0.02, 0.5, 0.1, 2.61, 0, 0x8a4d2a, 0, 0.3).build(); },
  goal: () => { const k = new Kit().cyl(0.05, 0.05, 3.6, 0, 1.9, 0.3, 0xc4c0b0, 0, 0, Math.PI / 2, 8); for (const a of [-1, 1]) k.cyl(0.05, 0.05, 1.9, a * 1.78, 0.95, 0.3, 0xc4c0b0).box(0.04, 0.04, 1, a * 1.78, 0.03, -0.15, 0x9aa09e).box(0.04, 2.1, 0.04, a * 1.78, 0.97, -0.17, 0x9aa09e, 0.46); for (let i = -7; i <= 7; i++) if (i % 5) k.box(0.01, 2.08, 0.01, i * 0.25, 0.97, -0.17, 0x9b9a8c, 0.46); for (let i = 1; i < 7; i++) k.box(3.5, 0.01, 0.01, 0, i * 0.28, -0.62 + i * 0.14, 0x9b9a8c); return k.build(); },
  flagpole: () => new Kit().cyl(0.3, 0.36, 0.3, 0, 0.15, 0, 0x8b8d86).cyl(0.035, 0.05, 6.4, 0, 3.4, 0, 0xb4baba).cyl(0.07, 0.07, 0.1, 0, 6.65, 0, 0xb09a55).box(0.02, 0.62, 0.95, 0, 5.9, 0.48, 0x8a3a30, 0.25).box(0.02, 0.5, 0.3, 0.02, 5.6, 0.98, 0x7a332a, 0.6).build(),
  swings: () => { const k = new Kit().box(3.4, 0.08, 0.08, 0, 2.2, 0, 0x8a5a3a); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.08, 2.3, 0.08, a * 1.62, 1.1, b * 0.42, b > 0 ? 0x4f7186 : 0x8a5a3a, b * -0.36); for (const [x, t] of [[-0.75, 0.12], [0.75, -0.2]]) { for (const a of [-1, 1]) k.box(0.015, 1.65, 0.015, x + a * 0.22, 1.38, Math.sin(t) * 0.8, 0x55585a, -t); k.box(0.5, 0.04, 0.2, x, 0.56, Math.sin(t) * 1.62, 0x7a5a38, -t); } return k.build(); },
  slide: () => { const k = new Kit().box(0.56, 0.04, 2.3, 0, 0.92, 0.45, 0x9aa09e, 0.62).box(0.7, 0.05, 0.6, 0, 1.6, -0.85, 0x7a5a38); for (const a of [-1, 1]) { k.box(0.04, 0.16, 2.3, a * 0.29, 0.99, 0.45, 0x8f3f32, 0.62).box(0.06, 2.3, 0.06, a * 0.32, 1.15, -1.12, 0x4f7186).box(0.06, 1.6, 0.06, a * 0.32, 0.8, -0.58, 0x4f7186).box(0.04, 0.04, 0.56, a * 0.32, 2.2, -0.86, 0x4f7186); } for (let i = 0; i < 5; i++) k.box(0.6, 0.04, 0.05, 0, 0.3 + i * 0.3, -1.14, 0x4f7186); return k.build(); },
  sandbox: () => { const k = new Kit().box(2.2, 0.16, 2.2, 0, 0.08, 0, 0xa28f66); for (const a of [-1, 1]) k.box(2.4, 0.3, 0.14, 0, 0.15, a * 1.13, 0x8f3f32).box(0.14, 0.3, 2.4, a * 1.13, 0.15, 0, 0x4f7186).box(0.4, 0.04, 0.4, a * 0.98, 0.31, a * 0.98, 0x7a5a38); return k.cyl(0.06, 0.16, 0.12, 0.3, 0.2, -0.2, 0xb29d72).cyl(0.07, 0.055, 0.13, -0.4, 0.22, 0.3, 0xa8433a).box(0.05, 0.02, 0.2, 0.05, 0.18, 0.4, 0x4f7186, 0, 0.7).build(); },
  parkbench: () => { const k = new Kit(); for (let i = 0; i < 3; i++) k.box(1.8, 0.04, 0.12, 0, 0.44, -0.12 + i * 0.15, 0x7a5a38); for (let i = 0; i < 2; i++) k.box(1.8, 0.12, 0.035, 0, 0.62 + i * 0.17, -0.24 - i * 0.03, 0x86653f, -0.18); for (const a of [-1, 1]) k.box(0.08, 0.44, 0.44, a * 0.7, 0.22, 0.02, 0x8b8d86).box(0.05, 0.5, 0.05, a * 0.7, 0.62, -0.27, 0x55585a, -0.18); return k.build(); },
  washline: () => { const k = new Kit(); for (const a of [-1, 1]) k.box(0.08, 2, 0.08, a * 2.4, 1, 0, 0x6f7674).box(0.06, 0.06, 0.9, a * 2.4, 1.98, 0, 0x6f7674); for (const z of [-0.38, 0.38]) k.box(4.8, 0.012, 0.012, 0, 1.96, z, 0xb8b4a4); k.box(1.2, 0.9, 0.02, -1.1, 1.5, -0.38, 0x9fa39a, 0.06).box(0.5, 0.6, 0.02, 0.5, 1.65, -0.38, 0x7a4038, -0.08).box(0.2, 0.5, 0.02, 1.3, 1.7, -0.38, 0x4b5a6c).box(0.9, 1.1, 0.02, 0.8, 1.4, 0.38, 0x8f8871, 0.05).box(0.45, 0.55, 0.02, -0.7, 1.68, 0.38, 0x5b6b52, -0.05); return k.build(); },
  dumpster: () => { const k = new Kit().box(1.8, 0.95, 1.1, 0, 0.6, 0, 0x4a5c48).box(1.9, 0.07, 1.2, 0, 1.08, 0, 0x3d4d3c).box(0.9, 0.04, 1.16, -0.46, 1.14, 0, 0x55694f).box(0.9, 0.04, 1.16, 0.5, 1.4, -0.42, 0x55694f, -0.95).box(0.82, 0.1, 0.9, 0.46, 1.06, 0, 0x2b2a26).round(0.4, 0.3, 0.36, 0.1, 0.3, 1.16, 0.1, 0x25282a).round(0.34, 0.26, 0.3, 0.09, 0.62, 1.14, -0.14, 0x3a3f36); for (const a of [-1, 1]) for (const b of [-1, 1]) k.cyl(0.09, 0.09, 0.07, a * 0.75, 0.09, b * 0.42, 0x222426, 0, 0, Math.PI / 2, 8); for (let i = -2; i <= 2; i++) k.box(0.05, 0.8, 0.03, i * 0.38, 0.6, 0.565, 0x3d4d3c); return k.round(0.42, 0.34, 0.4, 0.1, 1.25, 0.17, 0.2, 0x25282a).build(); },
  ambulance: () => { // a boxy grey van with a red stripe, back doors open; the front is at +z
    const k = new Kit().round(1.96, 1.5, 3.5, 0.1, 0, 1.32, -0.75, 0xc6c7bc).round(1.9, 1.02, 1.5, 0.12, 0, 1.02, 1.75, 0xc6c7bc).round(1.72, 0.62, 0.7, 0.1, 0, 1.68, 1.15, 0xbdbeb3).box(1.6, 0.56, 0.05, 0, 1.68, 1.53, 0x1c282d, -0.35).box(1.98, 0.2, 5, 0, 1.08, 0.05, 0x9c332a).box(1.92, 0.16, 5.1, 0, 0.52, 0, 0x3a3d3c).box(1.7, 1.24, 0.05, 0, 1.32, -2.49, 0x171b1c);
    for (const a of [-1, 1]) { k.round(0.05, 1.36, 0.9, 0.02, a * 1.32, 1.32, -2.72, 0xbdbeb3, 0, a * -0.95).box(0.02, 0.62, 0.2, a * 0.985, 1.62, -0.7, 0x9c332a).box(0.02, 0.2, 0.62, a * 0.986, 1.62, -0.7, 0x9c332a).box(0.04, 0.42, 0.6, a * 0.86, 1.68, 1.12, 0x1c282d).cyl(0.13, 0.13, 0.04, a * 0.7, 0.86, 2.5, 0xd9d5bd, Math.PI / 2); for (const z of [-1.5, 1.6]) k.cyl(0.38, 0.38, 0.26, a * 0.84, 0.38, z, 0x1f2020, 0, 0, Math.PI / 2, 16).cyl(0.18, 0.18, 0.27, a * 0.845, 0.38, z, 0x9a9d98, 0, 0, Math.PI / 2, 10); }
    return k.box(1.2, 0.05, 0.16, 0, 2.14, 0.7, 0x2b2e30).round(0.3, 0.16, 0.2, 0.05, -0.4, 2.2, 0.7, 0x3a6a8c).round(0.3, 0.16, 0.2, 0.05, 0.4, 2.2, 0.7, 0x3a6a8c).box(0.24, 0.02, 1, 0, 2.08, -1.1, 0x9c332a).box(1, 0.02, 0.24, 0, 2.08, -1.1, 0x9c332a).box(1.5, 0.3, 0.05, 0, 0.92, 2.5, 0x2b2e30).build(); },
  sled: () => new Kit().box(0.06, 0.08, 2.6, 0.4, 0.06, 0, 0x6b5238).box(0.06, 0.08, 2.6, -0.4, 0.06, 0, 0x6b5238).box(0.9, 0.05, 2, 0, 0.45, 0, 0x8a6d48).box(0.05, 0.4, 0.05, 0.4, 0.25, 0.8, 0x6b5238).box(0.05, 0.4, 0.05, -0.4, 0.25, -0.8, 0x6b5238).build(),
  pipe: () => new Kit().cyl(0.36, 0.36, 12, 0, 2.4, 0, 0x8f9089, Math.PI / 2, 0, 0, 14).box(0.12, 2.1, 0.12, 0, 1.05, -5.8, 0x5d5f5a).box(0.12, 2.1, 0.12, 0, 1.05, 5.8, 0x5d5f5a).box(0.9, 0.12, 0.3, 0, 2.05, -5.8, 0x5d5f5a).box(0.9, 0.12, 0.3, 0, 2.05, 5.8, 0x5d5f5a).build(),
  boat: () => new Kit().box(1.9, 0.7, 6.4, 0, 0.35, 0, 0x4a5a5e).box(1.6, 0.1, 5.8, 0, 0.72, 0, 0x2f3a3c).box(1.3, 1, 1.6, 0, 1.2, -1.2, 0xc9c5b8).build(),
  rack: () => new Kit().box(0.08, 1.9, 0.08, 0, 0.95, -1.5, 0x6b5238).box(0.08, 1.9, 0.08, 0, 0.95, 1.5, 0x6b5238).box(0.06, 0.06, 3.2, 0, 1.8, 0, 0x6b5238).box(0.02, 0.5, 2.8, 0, 1.5, 0, 0x8a8a78).build(),
  radar: () => new Kit().box(1.6, 1.8, 1.6, 0, 0.9, 0, 0x4d5439).cyl(0.15, 0.15, 3, 0, 3.3, 0, 0x5b5e55).box(5, 1.6, 0.12, 0, 5.2, 0, 0xa3a69c, -0.35).build(),
  tower: () => { const k = new Kit(); for (const [a, b] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) k.box(0.14, 6, 0.14, a, 3, b, 0x5e4a36); return k.box(2.4, 0.12, 2.4, 0, 5.4, 0, 0x6b5238).box(2.4, 1, 0.06, 0, 5.95, 1.2, 0x6b5238).box(2.4, 1, 0.06, 0, 5.95, -1.2, 0x6b5238).box(2.8, 0.1, 2.8, 0, 7.4, 0, 0x4a3b30).build(); },
};

export class WorldView {
  sim: Sim; scene: THREE.Scene;
  private views = new Map<number, ChunkView>();
  private blockRef = new Map<number, { m: THREE.InstancedMesh; i: number; c: THREE.Color }>();
  private windows = new Map<number, THREE.Group>(); private doors = new Map<number, THREE.Group>(); private boxes = new Map<number, THREE.Mesh>();
  private debris = new Map<Mat, THREE.InstancedMesh>(); private props = new Map<number, THREE.Mesh>(); private items = new Map<number, THREE.Object3D>(); private geos = new Map<string, THREE.BufferGeometry>();
  private nades: THREE.InstancedMesh; private alarm: THREE.PointLight;
  private mats = new Map<Mat, THREE.MeshStandardMaterial>(); private unit = new THREE.BoxGeometry(1, 1, 1);
  private plain = vmat({ roughness: 0.7 }); private metal = vmat({ roughness: 0.42, metalness: 0.35 }); private dim = vmat({ roughness: 0.9, color: 0x77746e }); private cloth = vmat({ roughness: 0.95, side: THREE.DoubleSide });
  /** Planks darken and hang loose as they take a beating. */
  private worn = [0xffffff, 0xc4b8a8, 0x8f7f70, 0x5e4a3e].map(color => vmat({ roughness: 0.8, color }));
  private glass = new THREE.MeshStandardMaterial({ color: 0x9fc0c4, transparent: true, opacity: 0.28, roughness: 0.08, metalness: 0.4, depthWrite: false });
  private roofTex = { gable: roofTexture('gable'), flat: roofTexture('flat') };
  private grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }); private grassGeo: THREE.BufferGeometry; private rockMat = new THREE.MeshStandardMaterial({ color: 0x83847d, roughness: 0.95, flatShading: true });
  private dial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.5, 0.6) });
  private bulb = new THREE.MeshBasicMaterial({ color: 0x000000 }); private ember = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.1, 0.2) });
  private spots: THREE.SpotLight[] = []; private points: THREE.PointLight[] = []; private chute: THREE.Group; private extra: Container[] = [];
  /** Campfires close enough to burn, for the particle system. */
  fires: Lamp[] = [];
  /** Where things are on fire. */
  glows: Glow[] = [];
  /** Town lamps: 1 lit, 0 dead in a blackout. Fires and your own floodlights don't care. */
  power = 1;
  /** Pools of lamplight after dark (x, z, radius). You can see into these without facing them. */
  lit: THREE.Vector3[] = Array.from({ length: 8 }, () => new THREE.Vector3());

  builds: BuildView; plants: PlantView;
  constructor(sim: Sim, scene: THREE.Scene) {
    this.sim = sim; this.scene = scene; this.builds = new BuildView(scene); this.plants = new PlantView(sim);
    this.tiles();
    const outer = this.outer = mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: 0x14170f, roughness: 1 }), false); outer.rotation.x = -Math.PI / 2; outer.position.y = -0.04; this.scene.add(outer);
    for (const mat of MATS) {
      const m = new THREE.MeshStandardMaterial({ map: blockTexture(mat), roughness: mat === 'metal' ? 0.45 : 0.88, metalness: mat === 'metal' ? 0.5 : 0 });
      this.mats.set(mat, m);
      const dm = new THREE.InstancedMesh(this.unit, mat === 'metal' ? new THREE.MeshStandardMaterial({ map: m.map, roughness: 0.85, metalness: 0.2 }) : m, 270); dm.castShadow = dm.receiveShadow = true; dm.frustumCulled = false; dm.count = 0;
      dm.setColorAt(0, col.set(1, 1, 1)); this.debris.set(mat, dm); scene.add(dm);
    }
    this.alarm = new THREE.PointLight(0xff7a18, 0, 12, 1.6); scene.add(this.alarm);
    this.nades = new THREE.InstancedMesh(new Kit().cyl(0.05, 0.045, 0.1, 0, 0, 0, 0x3a4a2c).cyl(0.02, 0.02, 0.05, 0, 0.07, 0, 0x8d8d80).build(), this.metal, 12);
    this.nades.castShadow = true; this.nades.frustumCulled = false; this.nades.count = 0; scene.add(this.nades);
    this.grassGeo = tuft();
    this.grassMat.onBeforeCompile = sh => { // lit from above on both sides; swaying with the wind, and frosted where snow lies
      Object.assign(sh.uniforms, this.plants.sway, SOIL);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime, uWind; uniform vec2 uLean; varying vec3 vFrost; ${SOIL_GLSL}`).replace('#include <project_vertex>', `
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.);
        vec2 foot = instanceMatrix[3].xz; float wave = sin(foot.x * .22 + foot.y * .13 - uTime * 1.1) + .5 * sin(uTime * 3.1 + foot.x * 2.3 + foot.y);
        mvPosition.xz += (vec2(.03, .018) * wave * uWind + uLean * (1. + .3 * wave)) * min(mvPosition.y, 1.2);
        vFrost = vec3(foot, uSoilAt.w > 0. ? soilAt(foot).g : 0.);
        mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vFrost; ${SOIL_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>\n if (vFrost.z > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_RGB}, snowCover(vFrost.z, vFrost.xy) * .7);`).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
    };
    // A fixed pool of lamps: changing the number of lights would recompile every shader.
    for (let i = 0; i < 4; i++) { const s = new THREE.SpotLight(0xffc98a, 0, 17, 0.95, 0.75, 1.7); this.spots.push(s); scene.add(s, s.target); }
    for (let i = 0; i < 4; i++) { const p = new THREE.PointLight(0xffa14a, 0, 11, 1.7); this.points.push(p); scene.add(p); }
    this.chute = new THREE.Group(); const c = mesh(chuteGeo(), this.cloth); c.position.y = 2.2; this.chute.add(mesh(this.geo('box:airdrop', boxGeo.airdrop), this.plain), c);
    for (const [a, b] of [[-0.8, -0.5], [0.8, -0.5], [-0.8, 0.5], [0.8, 0.5]]) { const l = mesh(new Kit().cyl(0.01, 0.01, 2.6, 0, 0, 0, 0xc9c4b0, b * 0.5, 0, -a * 0.35).build(), this.plain, false); l.position.set(a * 1.4, 2.3, b * 1.6); this.chute.add(l); }
    this.chute.visible = false; scene.add(this.chute);
  }
  private geo(key: string, make: () => THREE.BufferGeometry) { let g = this.geos.get(key); if (!g) { g = make(); this.geos.set(key, g); } return g; }

  /** Bare earth under tiles that aren't built yet. It follows the camera: one plane big enough for the whole map is so large that rounding on the GPU lets it flash through the real ground. */
  private outer: THREE.Mesh;
  /** Ground and road paint for map tiles the sim has built since last time. */
  private shown = 0;
  private tiles() { const l = this.sim.tiles; while (this.shown < l.length) { const t = l[this.shown++]; this.ground(t.i, t.j); this.markings(t.i, t.j); } }
  private gtex?: [THREE.DataArrayTexture, THREE.Texture];
  /** One plane per tile, textured in the shader from that tile's map of ground types. */
  private ground(i: number, j: number) {
    const types = new THREE.DataTexture(this.sim.pages.pages.get(tileKey(i, j))!, GRID, GRID, THREE.RedFormat, THREE.UnsignedByteType); types.magFilter = types.minFilter = THREE.NearestFilter; types.unpackAlignment = 1; types.needsUpdate = true;
    if (!this.gtex) { const n = noiseNormal(); n.repeat.set(320, 320); this.gtex = [floorTextures(), n]; }
    const [arr, nrm] = this.gtex, at = new THREE.Vector2(i * TILE, j * TILE);
    const mat = new THREE.MeshStandardMaterial({ normalMap: nrm, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.9 });
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTypes = { value: types }; sh.uniforms.uTex = { value: arr }; sh.uniforms.uO = { value: at }; Object.assign(sh.uniforms, SOIL);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = (modelMatrix * vec4(position, 1.)).xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        float wetW = 0., damp = 0., white = 0.;
        ${SOIL_GLSL}
        varying vec2 vW; uniform vec2 uO; uniform sampler2D uTypes; uniform mediump sampler2DArray uTex;
        float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }
        float ty(vec2 c){ return floor(texture2D(uTypes, (c + .5) / ${GRID}.).r * 255. + .5); }
        vec3 lay(float t, vec2 p){ return texture(uTex, vec3(p / (t > 3.5 && t < 6.5 ? 4. : 7.), t)).rgb; }`)
      .replace('#include <map_fragment>', `
        vec2 cell = (vW - uO) * 2. + ${GRID / 2}.;
        float here = ty(floor(cell)); bool inside = here > 3.5 && here < 6.5; wetW = here > 10.5 && here < 11.5 ? 1. : 0.;
        vec3 gcol;
        if (inside) gcol = lay(here, vW);
        else { // Blend the four nearest cells, pushed about by noise, so natural ground has ragged soft edges.
          vec2 c = cell - .5 + (vec2(gn(vW * 1.7), gn(vW * 1.7 + 31.)) - .5) * 1.7, b = floor(c), f = fract(c); vec4 w = vec4((1.-f.x)*(1.-f.y), f.x*(1.-f.y), (1.-f.x)*f.y, f.x*f.y);
          vec4 t = vec4(ty(b), ty(b + vec2(1,0)), ty(b + vec2(0,1)), ty(b + vec2(1,1)));
          gcol = vec3(0.); float s = 0.;
          for (int i = 0; i < 4; i++) { if (t[i] > 3.5 && t[i] < 6.5) continue; float k = w[i] * w[i]; gcol += lay(t[i], vW) * k; s += k; }
          gcol = s > 0. ? gcol / s : lay(0., vW);
          gcol *= .72 + .36 * gn(vW * .11) + .22 * gn(vW * .5);
        }
        diffuseColor.rgb *= gcol;
        if (uSoilAt.w > 0. && !inside && wetW < .5) { // rain darkens the ground and snow covers it, roads more thinly
          vec2 s = soilAt(vW); bool road = here == ${GROUND.road}. || here == ${GROUND.lot}.;
          damp = smoothstep(.1, .85, s.r + (sn(vW * .23) - .5) * .35) * uWet;
          white = snowCover(s.g * (road ? .65 : 1.), vW) * (road ? .7 : .93);
          diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .3 * damp), ${SNOW_RGB} * (.88 + .24 * sn(vW * .8)), white);
          damp *= 1. - white;
        }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(mix(roughnessFactor, .55, damp), .2, wetW);').replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, totalDiffuse + min(totalSpecular * .2, vec3(.17, .2, .21)), wetW);\n outgoingLight = min(outgoingLight, totalDiffuse + mix(totalSpecular, vec3(.12, .14, .16), step(.01, damp)));\n#include <opaque_fragment>'); // sun on water glints, but never blinds
    };
    const g = mesh(new THREE.PlaneGeometry(TILE, TILE), mat, false); g.rotation.x = -Math.PI / 2; g.position.set(at.x, 0, at.y); this.scene.add(g);
  }
  private markings(i: number, j: number) {
    const list: [number, number, number][] = [], roads = this.sim.map.roads.filter(r => r.paved && tileOf(r.pts[0].x) === i && tileOf(r.pts[0].z) === j);
    for (const r of roads) {
      let left = 1;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z);
        for (; left < L; left += 3.4) {
          const x = a.x + (b.x - a.x) * left / L, z = a.z + (b.z - a.z) * left / L;
          if (roads.some(o => o !== r && o.pts.some((p, k) => k && segDist(x, z, o.pts[k - 1], p) < 5.5))) continue;
          list.push([x, z, yaw]);
        }
        left -= L;
      }
    }
    const g = new THREE.PlaneGeometry(0.13, 1.7); g.rotateX(-Math.PI / 2);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x8f7a3c, roughness: 0.9, transparent: true, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), Math.max(1, list.length));
    list.forEach(([x, z, y], i) => m.setMatrixAt(i, m4.compose(p3.set(x, 0.005, z), q.setFromAxisAngle(UP, y), s3.set(1, 1, 1)))); m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m);
  }

  private build(c: Chunk) {
    const { sim } = this, old = Math.abs(c.x) < 256 && Math.abs(c.z) < 256 ? (Math.floor(c.z / 32) + 8) * 16 + Math.floor(c.x / 32) + 8 : c.i; // the starting map's chunks keep their old numbers, so their grass doesn't move
    const r = new Rng(old * 7919 + 13), group = new THREE.Group();
    const lv = level(c.x), upper: ChunkView['upper'] = []; group.position.set(-OFF * lv, STOREY * lv, 0);
    const at = (x: number, z: number) => {
      const t = lv ? sim.floors.tallAt(x, z) : undefined; if (!t) return group;
      let u = upper.find(q => q.b === t); if (!u) { u = { b: t, k: lv, g: new THREE.Group() }; u.g.visible = open(t, lv); upper.push(u); group.add(u.g); } return u.g;
    };
    const v: ChunkView = { group, blocks: [], windows: [], doors: [], roofs: [], boxes: [], own: [], upper, plans: [], lamps: [], at };
    const by = new Map<string, typeof c.blocks>();
    for (const b of c.blocks) if (b.alive) { const key = lv ? `${b.mat}:${sim.floors.tallAt(b.x, b.z)?.id}` : b.mat, l = by.get(key); if (l) l.push(b); else by.set(key, [b]); }
    for (const list of by.values()) {
      const mat = list[0].mat;
      const im = new THREE.InstancedMesh(this.unit, this.mats.get(mat)!, list.length); im.castShadow = im.receiveShadow = true;
      list.forEach((b, i) => {
        const c2 = new THREE.Color(mat === 'drywall' ? 0xffffff : sim.st.structures[b.sid].tint).multiplyScalar(r.range(0.88, 1.06));
        im.setMatrixAt(i, m4.compose(p3.set(b.x, b.y, b.z), q.identity(), s3.set(b.hx * 2, b.hy * 2, b.hz * 2)));
        im.setColorAt(i, b.hp < b.maxHp ? col.copy(c2).multiplyScalar(0.45 + 0.55 * b.hp / b.maxHp) : c2);
        this.blockRef.set(b.id, { m: im, i, c: c2 }); v.blocks.push(b.id);
      });
      at(list[0].x, list[0].z).add(im);
    }
    for (const b of sim.floors.list) if (lv <= b.top && !(b.down && lv) && chunkAt((b.x0 + b.x1) / 2 + lv * OFF, (b.z0 + b.z1) / 2) === c.i) {
      const g = new THREE.Group(); at((b.x0 + b.x1) / 2 + lv * OFF, (b.z0 + b.z1) / 2).add(g); const o = { b, k: lv, g, rev: -1 }; v.plans.push(o); this.plan(o);
    }
    for (const w of c.windows) { const g = new THREE.Group(); this.windows.set(w.id, g); v.windows.push(w.id); at(w.x, w.z).add(g); this.buildWindow(w); }
    for (const d of c.doors) { const g = new THREE.Group(); this.doors.set(d.id, g); v.doors.push(d.id); at(d.hx, d.hz).add(g); this.buildDoor(d); }
    for (const s of sim.st.structures) if (s.roof && !s.roof.slab && chunkAt((s.roof.x0 + s.roof.x1) / 2, (s.roof.z0 + s.roof.z1) / 2) === c.i) {
      const mat = new THREE.MeshStandardMaterial({ map: this.roofTex[s.roof.kind], color: s.roof.color, roughness: 0.95, side: THREE.DoubleSide, transparent: true }), g = roofGeo(s.roof), m = mesh(g, snowOnTop(mat));
      v.own.push(g); v.roofs.push({ r: s.roof, m, mat, k: s.roof.gone ? 0 : 1 }); group.add(m);
    }
    for (const s of c.solids) {
      if (s.kind === 'container') { this.addBox(sim.containers[s.ref!], at(s.x, s.z)); v.boxes.push(s.ref!); }
      else if (s.look === 'radio') { const m = mesh(this.geo('radio', radioGeo), this.plain); m.position.set(s.x, 0, s.z); const b = new THREE.Mesh(this.geo('led', () => { const g = new THREE.BoxGeometry(0.18, 0.1, 0.01); g.translate(-0.2, 0.92, 0.158); return g; }), this.dial); m.add(b); group.add(m); }
      else if (s.look && LOOKS[s.look]) { const m = mesh(this.geo('look:' + s.look, LOOKS[s.look]), this.plain); m.position.set(s.x, 0, s.z); m.rotation.y = s.yaw; group.add(m); }
      else if (s.look === 'pump') { const m = mesh(this.geo('pump', pumpGeo), this.metal); m.position.set(s.x, 0, s.z); group.add(m); m.name = 'pump'; }
      else if (s.look === 'stump') this.stump(s.x, s.z, group);
    }
    for (const b of sim.containers) if (b.kind === 'bag' && !b.gone && chunkAt(b.x, b.z) === c.i) { this.addBox(b, at(b.x, b.z)); v.boxes.push(b.id); }
    const inst = (g: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; z: number; s: number; r: number }[], y = 0) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(g, mat, list.length); im.castShadow = im.receiveShadow = true;
      list.forEach((t, i) => im.setMatrixAt(i, m4.compose(p3.set(t.x, y, t.z), q.setFromAxisAngle(UP, t.r), s3.setScalar(t.s)))); group.add(im);
    };
    const mine = <T extends { x: number; z: number }>(l: T[]) => l.filter(t => chunkAt(t.x, t.z) === c.i), trees = mine(sim.map.trees);
    for (let k = 0; k < 3; k++) inst(this.geo('tree' + k, () => treeGeo(new Rng(31 + k))), this.plain, trees.filter((_, i) => i % 3 === k));
    inst(this.geo('rock', rockGeo), this.rockMat, mine(sim.map.rocks), 0.15);
    for (const t of mine(sim.map.tents)) { const m = mesh(this.geo('tent' + t.big, () => tentGeo(t.big)), this.cloth); m.position.set(t.x, 0, t.z); m.rotation.y = t.yaw; group.add(m); }
    for (const l of mine(sim.map.lamps)) {
      const m = mesh(l.kind === 'street' ? this.geo('lamp', () => lampGeo(6)) : l.kind === 'fire' ? this.geo('fire', fireGeo) : this.geo('lantern', () => new Kit().cyl(0.07, 0.08, 0.04, 0, 0.1, 0, 0x2c3033).cyl(0.07, 0.07, 0.03, 0, -0.1, 0, 0x2c3033).cyl(0.004, 0.004, 0.5, 0, 0.36, 0, 0x2c3033).build()), this.metal);
      m.position.set(l.x, l.kind === 'lantern' ? l.y : 0, l.z); m.rotation.y = l.yaw; at(l.x, l.z).add(m); if (lv) v.lamps.push({ l, m });
      const b = new THREE.Mesh(l.kind === 'street' ? this.geo('bulb', () => { const g = new THREE.BoxGeometry(0.2, 0.03, 0.42); g.translate(0, 5.93, 1.5); return g; }) : l.kind === 'fire' ? this.geo('embers', () => { const g = new THREE.CylinderGeometry(0.25, 0.3, 0.06, 9); g.translate(0, 0.05, 0); return g; }) : this.geo('flame', () => new THREE.CylinderGeometry(0.05, 0.05, 0.15, 9)), l.kind === 'fire' ? this.ember : this.bulb); m.add(b);
    }
    if (!lv) { v.grass = this.grass(c, r, group); this.plants.build(c, group, DENSITY[opt('plants')] ?? 1); } if (sim.fire.burnt.size) this.singe(v);
    this.scene.add(group); this.views.set(c.i, v);
  }
  /** Draw a building's floor and stairs on one storey as they are now. */
  private plan(o: ChunkView['plans'][0]) {
    const { b, k, g } = o; o.rev = b.rev; g.traverse(m => { if (m instanceof THREE.Mesh) m.geometry.dispose(); }); g.clear();
    if (k) g.add(floorMesh(this.sim.floors, b, k, flooring(b, k))); for (const s of b.stairs) if (s.k === k && (!k || !b.down)) g.add(stairMesh(s, this.sim.floors));
    for (const e of b.escape) { if (e.k === k && !e.gone) g.add(flightMesh(e)); else if (e.k === k && !k) g.add(scrapeMesh(e, this.sim.floors)); if (e.k === k && !e.shed) g.add(landingMesh(e)); }
  }
  private drop(i: number, v: ChunkView) {
    this.scene.remove(v.group); this.views.delete(i); this.plants.drop(i);
    for (const b of v.blocks) this.blockRef.delete(b); for (const w of v.windows) this.windows.delete(w); for (const d of v.doors) this.doors.delete(d); for (const b of v.boxes) this.boxes.delete(b);
    for (const r of v.roofs) r.mat.dispose(); for (const g of v.own) g.dispose(); for (const o of v.plans) o.g.traverse(m => { if (m instanceof THREE.Mesh) m.geometry.dispose(); });
    v.group.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
  }
  private addBox(c: Container, g: THREE.Object3D) {
    const m = mesh(this.geo('box:' + c.kind, boxGeo[c.kind]), this.plain); m.position.set(c.x, 0, c.z); m.rotation.y = c.yaw; this.boxes.set(c.id, m); g.add(m);
  }
  /** Draw everything afresh, after a change in the settings. */
  redraw() { for (const [i, v] of [...this.views]) { this.drop(i, v); this.build(this.sim.stream.get(i)); } }
  /** Take away the grass where the ground has burnt. */
  burnGrass() { for (const v of this.views.values()) this.singe(v); }
  private singe(v: ChunkView) {
    const { grass: g } = v, { burnt } = this.sim.fire; if (!g) return; let any = false;
    g.cells.forEach((c, i) => { if (c >= 0 && burnt.has(c)) { g.m.setMatrixAt(i, ZERO); g.cells[i] = -1; any = true; } });
    if (any) g.m.instanceMatrix.needsUpdate = true;
  }
  private grass(c: Chunk, r: Rng, group: THREE.Group) {
    const list: [number, number, number, number, number, number, number][] = [];
    const type = (x: number, z: number) => this.sim.groundAt(cellAt(x, z));
    const some = Math.round(620 * (0.4 + 0.6 * (DENSITY[opt('plants')] ?? 1))), planted = (x: number, z: number) => this.sim.plants.at(cellAt(x, z)) > 0;
    for (let i = 0; i < some; i++) {
      const x = c.x + r.range(-16, 16), z = c.z + r.range(-16, 16), t = type(x, z);
      if (t !== GROUND.grass && t !== GROUND.forest && t !== GROUND.tundra && t !== GROUND.bog) continue;
      if (planted(x, z)) continue;
      if (Math.sin(x * 0.7) + Math.cos(z * 0.9 + x * 0.3) + r.range(-1, 1) < (t === GROUND.forest ? 0.5 : -0.1)) continue;
      list.push([x, z, r.range(0.6, 1.8), 1, r.range(0.14, 0.23), r.range(0.28, 0.45), r.range(0.07, 0.15)]);
    }
    for (let z = Math.ceil((c.z - 16) / 0.95) * 0.95; z < c.z + 16; z += 0.95) for (let x = c.x - 16; x < c.x + 16; x += 0.55) if (type(x, z) === GROUND.field && r.next() < 0.75 && !planted(x, z)) list.push([x + r.range(-0.12, 0.12), z + r.range(-0.08, 0.08), r.range(3, 5.2), 0.8, r.range(0.09, 0.13), r.range(0.35, 0.5), r.range(0.13, 0.22)]);
    if (!list.length) return;
    const im = new THREE.InstancedMesh(this.grassGeo, this.grassMat, list.length); im.receiveShadow = true;
    list.forEach(([x, z, h, w, hu, sa, li], i) => { im.setMatrixAt(i, m4.compose(p3.set(x, 0, z), q.setFromAxisAngle(UP, r.range(0, 6)), s3.set(w, h, w))); im.setColorAt(i, col.setHSL(hu, sa, li)); });
    group.add(im); return { m: im, cells: list.map(([x, z]) => cellAt(x, z)) };
  }
  private buildWindow(w: Window) {
    const g = this.windows.get(w.id); if (!g) return;
    g.clear(); g.position.set(w.x, 0, w.z); g.rotation.y = w.axis === 'x' ? 0 : Math.PI / 2;
    if (w.glass) {
      const m = new THREE.Mesh(this.geo('pane' + w.len, () => new THREE.BoxGeometry(w.len, 0.96, 0.02)), this.glass); m.position.y = WINDOW_Y; g.add(m);
      const f = mesh(this.geo('frame' + w.len, () => { const k = new Kit(); for (let i = 0; i <= w.len; i += 0.5) k.box(0.04, 0.96, 0.06, i - w.len / 2, 0, 0, 0xb0aa98); return k.box(w.len, 0.04, 0.08, 0, 0.46, 0, 0xb0aa98).box(w.len, 0.05, 0.3, 0, -0.47, 0, 0xb0aa98).build(); }), this.plain); f.position.y = WINDOW_Y; g.add(f);
    }
    w.boards.forEach((b, i) => {
      if (!b.alive) return;
      const m = mesh(b.metal ? this.plated(w.len + 0.35) : this.plank(w.len + 0.35, i), b.metal ? this.wornMetal[b.wear] : this.worn[b.wear]); m.position.set(0, b.y, i % 2 ? 0.05 : -0.05); m.rotation.z = b.tilt + b.wear * (i % 2 ? 0.035 : -0.035); m.scale.y = 1 - b.wear * 0.12; g.add(m);
    });
  }
  private wornMetal = [0xffffff, 0xc2bcb4, 0x958c84, 0x6b5f56].map(color => vmat({ roughness: 0.5, metalness: 0.35, color }));
  /** A plank with a steel plate bolted over it. */
  private plated(len: number) { return this.geo('plated' + len, () => { const k = new Kit().box(len, 0.18, 0.05, 0, 0, 0, 0x6a4f33).box(len - 0.1, 0.215, 0.075, 0, 0, 0, 0x6f797e); for (let x = -len / 2 + 0.14; x < len / 2 - 0.05; x += (len - 0.28) / 4) for (const y of [-0.07, 0.07]) k.cyl(0.014, 0.014, 0.09, x, y, 0, 0x33383a, Math.PI / 2, 0, 0, 6); return k.build(); }); }
  private plank(len: number, i: number) { return this.geo(`plank${len}:${i % 4}`, () => new Kit().box(len, 0.18, 0.05, 0, 0, 0, [0x8f6f48, 0x7c5d3a, 0x9a7a52, 0x856743][i % 4]).cyl(0.012, 0.012, 0.07, len / 2 - 0.15, 0.03, 0, 0x333333, Math.PI / 2).cyl(0.012, 0.012, 0.07, -len / 2 + 0.15, -0.03, 0, 0x333333, Math.PI / 2).build()); }
  private buildDoor(d: Door) {
    const g = this.doors.get(d.id); if (!g) return;
    g.clear(); if (!d.alive) return;
    const l = d.cells.length * 0.5, metal = d.mat === 'metal';
    g.add(d.roll ? mesh(this.geo('shutter' + l, () => shutterGeo(l, DOOR_H)), this.plain) : mesh(this.geo(`door${l}${metal}`, () => doorGeo(l, metal, DOOR_H)), metal ? this.metal : this.plain));
    for (let i = 0; i < d.braces; i++) { const k = i === d.braces - 1 ? d.wear : 0, steel = i >= d.braces - d.plates, m = mesh(steel ? this.plated(l + 0.45) : this.plank(l + 0.45, i), (steel ? this.wornMetal : this.worn)[k]); m.scale.y = 1 - k * 0.12; m.position.set(l / 2, -0.62 + i * 0.42, i % 2 ? 0.06 : -0.06); m.rotation.z = (i % 2 ? 0.12 : -0.09) * (1 + k * 0.5); g.add(m); }
  }

  private stump(x: number, z: number, group: THREE.Group) { const m = mesh(this.geo('stump', stumpGeo), this.plain); m.position.set(x, 0, z); m.rotation.y = 0.1; group.add(m); }
  /** A pump blew up: take its model away. Cars are drawn in cars.ts, and their wrecks with the furniture. */
  private wrecked(id: number) {
    const k = this.sim.tanks[id], g = k && !k.car && this.views.get(chunkAt(k.x, k.z))?.group; if (!g) return;
    const m = g.children.find(o => o.name === 'pump' && Math.hypot(o.position.x - k.x, o.position.z - k.z) < 0.1);
    if (m) g.remove(m); this.stump(k.x, k.z, g);
  }
  onEvent(e: SimEvent) {
    switch (e.t) {
      case 'wrecked': this.wrecked(e.id); break;
      case 'blockBreak': { const r = this.blockRef.get(e.b.id); if (r) { r.m.setMatrixAt(r.i, ZERO); r.m.instanceMatrix.needsUpdate = true; } break; }
      case 'blockHurt': { const r = this.blockRef.get(e.b.id); if (r) { r.m.setColorAt(r.i, col.copy(r.c).multiplyScalar(0.45 + 0.55 * e.b.hp / e.b.maxHp)); r.m.instanceColor!.needsUpdate = true; } break; }
      case 'blockFix': { const b = this.sim.st.plan.get(e.c)?.[0]; if (b) { const c = this.sim.stream.at(b.x, b.z), v = this.views.get(c.i); if (v) { this.drop(c.i, v); this.build(c); } } break; } // a mended wall may have blocks the picture never had
      case 'window': this.buildWindow(e.w); break;
      case 'brace': this.buildDoor(e.d); break;
      case 'container': if (e.c.kind !== 'trunk') this.extra.push(e.c); break;
    }
  }

  /** fx, fz: the camera focus. dark: 0 by day, 1 at night. */
  update(time: number, dt: number, fx: number, fz: number, dark: number, all = false) {
    const { sim } = this;
    // Chunks: build the nearest missing one, drop those left behind.
    const { in: IN, out: OUT, n: N } = eye.cut < 0 ? REACH : WIDE; let best = IN, next: Chunk | null = null;
    const edge = (c: Chunk) => Math.hypot(Math.max(0, Math.abs(flat(c.x) - fx) - 16), Math.max(0, Math.abs(c.z - fz) - 16));
    this.outer.position.x = fx; this.outer.position.z = fz;
    this.tiles();
    for (let k = 0; k <= TOP; k++) for (let b = -N; b <= N; b++) for (let a = -N; a <= N; a++) {
      const i = chunkAt(fx + a * 32 + k * OFF, fz + b * 32), c = k ? sim.stream.chunks.get(i) : sim.stream.get(i); if (!c || this.views.has(c.i)) continue;
      const d = edge(c); if (all && d < IN) this.build(c); else if (d < best) { best = d; next = c; }
    }
    for (const i of this.plants.stale) { const v = this.views.get(i); if (v) { this.drop(i, v); this.build(sim.stream.get(i)); } } this.plants.stale.clear();
    if (next && !all) this.build(next);
    for (const [i, v] of this.views) if (edge(sim.stream.get(i)) > OUT) this.drop(i, v);
    this.builds.update(sim, time, fx, fz, dark);
    this.extra = this.extra.filter(c => { if (c.gone) return false; const v = this.views.get(chunkAt(c.x, c.z)); if (!v || this.boxes.has(c.id)) return !this.boxes.has(c.id) && !!v; this.addBox(c, v.at(c.x, c.z)); v.boxes.push(c.id); return false; });

    for (const v of this.views.values()) {
      for (const u of v.upper) u.g.visible = !u.b.down && open(u.b, u.k);
      for (const o of v.plans) if (o.rev !== o.b.rev) this.plan(o);
      for (const o of v.lamps) o.m.visible = sim.floors.floorAt(o.l.x, o.l.z);
    }
    for (const v of this.views.values()) for (const r of v.roofs) { // Roofs lift away as you get close, except from upstairs: from there you look down on your neighbours'.
      const o = { x0: flat(r.r.x0), x1: flat(r.r.x1), z0: r.r.z0, z1: r.r.z1 }, mine = !!eye.own && Math.abs(eye.own.x0 - o.x0) < 1 && Math.abs(eye.own.z0 - o.z0) < 1, want = r.r.gone || (eye.cut < 0 ? near(o) && (!eye.level || mine) : eye.cut < TOP) ? 0 : 1;
      if (r.k === want && r.m.visible === want > 0) continue;
      r.k = all ? want : want > r.k ? Math.min(1, r.k + dt * 3) : Math.max(0, r.k - dt * 4);
      r.m.visible = r.k > 0.01; r.mat.opacity = r.k; r.m.castShadow = r.k > 0.5;
    }
    for (const [i, g] of this.doors) { const d = sim.st.doors[i]; if (!d.alive) { if (g.children.length) g.clear(); continue; } const up = d.roll ? 1 - 0.9 * d.open : 1; g.scale.y = up; g.position.set(d.hx, DOOR_H * (1 - up / 2), d.hz); g.rotation.y = sim.st.doorYaw(d); }
    for (const [i, m] of this.boxes) { const c = sim.containers[i]; if (c.gone) { m.removeFromParent(); this.boxes.delete(i); continue; } m.material = c.searched && !c.items.length && c.kind !== 'bench' ? this.dim : METAL.has(c.kind) ? this.metal : this.plain; }

    const seen = new Set<number>();
    for (const p of sim.props) {
      seen.add(p.id);
      let m = this.props.get(p.id);
      if (!m) { m = mesh(this.geo('prop:' + p.kind, propGeo[p.kind]), METAL.has(p.kind) ? this.metal : this.plain); this.props.set(p.id, m); this.scene.add(m); m.userData.fresh = true; }
      if (m.userData.fresh || !p.body.isSleeping()) { const t = p.body.translation(), r = p.body.rotation(); lift(m.position.set(t.x, t.y, t.z), true); m.quaternion.set(r.x, r.y, r.z, r.w); m.userData.fresh = false; m.userData.x = t.x; }
      m.visible = shown(m.userData.x, m.position.z);
    }
    for (const [id, m] of this.props) if (!seen.has(id)) { this.scene.remove(m); this.props.delete(id); }
    seen.clear();
    for (const g of sim.ground) {
      seen.add(g.id); const had = this.items.get(g.id); if (had) { had.visible = shown(g.x, g.z); continue; }
      const m = itemModel(g.item, this.plain); lift(m.position.set(g.x, 0.005, g.z)); m.rotation.y = g.yaw; this.items.set(g.id, m); this.scene.add(m);
    }
    for (const [id, m] of this.items) if (!seen.has(id)) { this.scene.remove(m); this.items.delete(id); }

    for (const m of this.debris.values()) m.count = 0;
    for (const d of sim.debris) {
      const im = this.debris.get(d.mat) ?? this.debris.get('wood')!, t = d.body.translation(), r = d.body.rotation(); if (!shown(t.x, t.z)) continue; const i = im.count++;
      im.setMatrixAt(i, m4.compose(lift(p3.set(t.x, t.y, t.z), true), q.set(r.x, r.y, r.z, r.w), s3.set(d.hx * 2, d.hy * 2, d.hz * 2)));
      im.setColorAt(i, col.setScalar(d.mat === 'metal' ? 0.16 + d.seed * 0.22 : 0.7 + d.seed * 0.35));
    }
    for (const m of this.debris.values()) if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
    this.nades.count = sim.nades.length;
    sim.nades.forEach((n, i) => { const t = n.body.translation(), r = n.body.rotation(); this.nades.setMatrixAt(i, m4.compose(lift(p3.set(t.x, t.y, t.z), true), q.set(r.x, r.y, r.z, r.w), s3.setScalar(1.25))); });
    this.nades.instanceMatrix.needsUpdate = true;

    const drop = sim.drop; this.chute.visible = !!drop && drop.y < 26;
    if (drop) { this.chute.position.set(drop.x + Math.sin(time * 1.3) * 0.4 * Math.min(1, drop.y / 5), drop.y, drop.z); this.chute.rotation.set(Math.sin(time * 1.1) * 0.06, drop.yaw, Math.cos(time * 1.4) * 0.06); }

    // Car alarm: only one can light up at a time.
    const car = sim.cars.find(c => c.alarm > 0), on = !!car && Math.sin(time * 12.5) > 0;
    this.alarm.intensity = on ? 60 : 0; if (car) this.alarm.position.set(car.x, 1.6, car.z);

    this.lamps(time, fx, fz, dark);
  }
  private lamps(time: number, fx: number, fz: number, dark: number) {
    const near: { l: Lamp; d: number }[] = [];
    for (const l of this.sim.map.lamps) { const d = Math.hypot(flat(l.x) - fx, l.z - fz); if (d < 34 && (l.kind !== 'lantern' || ((level(l.x) === eye.level || (eye.rise > 0 && level(l.x) === eye.level + 1 && this.sim.floors.tallAt(l.x, l.z) === eye.own)) && this.sim.floors.floorAt(l.x, l.z)))) near.push({ l, d }); }
    near.sort((a, b) => a.d - b.d);
    const st = near.filter(a => a.l.kind === 'street'), pt = near.filter(a => a.l.kind !== 'street');
    const on = this.power, glow = dark * on; this.bulb.color.setRGB(0.1 + 2.6 * glow, 0.09 + 1.8 * glow, 0.07 + 0.9 * glow);
    const soft = (d: number) => Math.min(1, (34 - d) / 8);
    this.spots.forEach((s, i) => { const a = st[i]; s.intensity = a ? 190 * dark * on * soft(a.d) : 0; if (a) { const sx = Math.sin(a.l.yaw), cz = Math.cos(a.l.yaw); s.position.set(a.l.x + sx * 1.5, a.l.y, a.l.z + cz * 1.5); s.target.position.set(a.l.x + sx * 2, 0, a.l.z + cz * 2); } });
    this.points.forEach((p, i) => { const a = pt[i]; const f = 0.82 + 0.12 * Math.sin(time * 11 + i * 3) + 0.08 * Math.sin(time * 23.7 + i); p.intensity = a ? (a.l.kind === 'fire' ? 36 * f * (0.35 + 0.65 * dark) : 24 * on * (0.1 + 0.9 * dark) * (level(a.l.x) > eye.level ? eye.rise : 1)) * soft(a.d) : 0; if (a) { lift(p.position.set(a.l.x, a.l.y + (a.l.kind === 'fire' ? 0.5 : 0.35), a.l.z)); p.color.set(a.l.kind === 'fire' ? 0xff8a3a : 0xffb86a); } });
    // Things on fire take over lights from the far end, so the nearest lanterns keep theirs.
    const lit = (i: number) => { const g = this.glows[this.points.length - 1 - i]; return g && g.k > 0.01 ? g : null; };
    this.points.forEach((p, i) => { const g = lit(i); if (g) { p.intensity = (12 + 78 * g.k) * Math.min(1, g.k * 6) * (0.25 + 0.75 * dark) * (0.86 + 0.09 * Math.sin(time * 12.3 + i * 2) + 0.07 * Math.sin(time * 27.1 + i)); lift(p.position.set(g.x, 1.5, g.z)); p.color.set(0xff7a2c); } });
    this.lit.forEach((v, i) => {
      const g = i >= 4 ? lit(i - 4) : null; if (g) { v.set(flat(g.x), g.z, dark > 0.25 && (level(g.x) === eye.level || !level(g.x)) ? 3.5 + 6 * g.k : 0); return; }
      const a = (i < 4 ? st : pt)[i % 4], bright = dark * (a ? soft(a.d) * (a.l.kind === 'fire' ? 1 : on) : 0) > 0.25;
      if (!a || !bright) v.set(0, 0, 0); else if (i < 4) v.set(a.l.x + Math.sin(a.l.yaw) * 2, a.l.z + Math.cos(a.l.yaw) * 2, 8); else v.set(flat(a.l.x), a.l.z, 6.5);
    });
    this.fires = pt.filter(a => a.l.kind === 'fire').map(a => a.l);
  }
}

function segDist(x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}
function tuft() {
  const g = new THREE.BufferGeometry(), pos: number[] = [], c: number[] = [];
  for (let i = 0; i < 6; i++) { const a = i * 1.05, w = 0.025, h = 0.16 + (i % 3) * 0.07, lx = Math.cos(a) * 0.11, lz = Math.sin(a) * 0.11; pos.push(lx * 0.3 - w, 0, lz * 0.3, lx * 0.3 + w, 0, lz * 0.3, lx, h, lz); c.push(0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 1, 1, 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  return g;
}
