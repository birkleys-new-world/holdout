// The horns on siren buildings. Where they hang is decided in src/sim/sirens.ts.
import * as THREE from 'three';
import { intact, sirens, type Siren } from '../sim/sirens.ts';
import type { Sim } from '../sim/sim.ts';
import { STOREY } from '../sim/levels.ts';
import { mesh, vmat } from './geo.ts';
import { hornGeo } from './models.ts';
import { eye, near } from './storeys.ts';

export class SirenView {
  private horns = new Map<Siren, THREE.Mesh>(); private geo?: THREE.BufferGeometry; private mat = vmat({ roughness: 0.55, metalness: 0.5 }); private scene: THREE.Scene;
  constructor(scene: THREE.Scene) { this.scene = scene; }
  update(sim: Sim) {
    for (const s of sirens(sim)) {
      let m = this.horns.get(s); const close = Math.hypot(s.x - eye.x, s.z - eye.z) < 70;
      if (!m) { if (!close) continue; m = mesh(this.geo ??= hornGeo(), this.mat); m.position.set(s.x, s.y, s.z); m.rotation.y = s.yaw; this.horns.set(s, m); this.scene.add(m); }
      // It goes with the storey under it: lifted off along with the roof, gone if the wall is.
      m.visible = close && intact(sim, s) && !(near(s.b) && eye.level < Math.round(s.y / STOREY));
    }
  }
}
