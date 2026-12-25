// Road signs: a blue board with the names of places nearby and an arrow for each. Made when you first come near.
import * as THREE from 'three';
import { english, type Sign } from '../sim/atlas.ts';
import type { Sim } from '../sim/sim.ts';
import { mesh } from './geo.ts';

const NEAR = 70, W = 1.9;
export class SignView {
  private made = new Map<number, THREE.Group>(); private sim: Sim; private scene: THREE.Scene;
  private wood = new THREE.MeshStandardMaterial({ color: 0x6d675c, roughness: 0.85 }); private post = new THREE.BoxGeometry(0.09, 1.25, 0.09);
  constructor(scene: THREE.Scene, sim: Sim) { this.scene = scene; this.sim = sim; }
  update(x: number, z: number) {
    for (const s of this.sim.atlas.signs) { const near = Math.abs(s.x - x) < NEAR && Math.abs(s.z - z) < NEAR, m = this.made.get(s.id); if (m) m.visible = near; else if (near) this.make(s); }
  }
  private make(s: Sign) {
    const n = s.places.length, h = 0.12 + n * 0.3, c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / W); const g = c.getContext('2d')!, P = this.sim.map.pois, line = c.height / n;
    g.fillStyle = '#2d5373'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#d9dccf'; g.lineWidth = 7; g.strokeRect(9, 9, c.width - 18, c.height - 18); g.textBaseline = 'middle'; g.fillStyle = '#e8e8dc';
    s.places.forEach((id, i) => {
      const q = P[id], y = line * (i + 0.5), a = Math.atan2(q.z - s.z, q.x - s.x); let size = 52; const t = english(q.name); do g.font = `600 ${size}px Bahnschrift, "Roboto Condensed", sans-serif`; while (g.measureText(t).width > 385 && --size > 24);
      g.fillText(t, 92, y + 2); g.save(); g.translate(52, y); g.rotate(a); g.beginPath(); g.moveTo(24, 0); g.lineTo(2, -17); g.lineTo(2, -6); g.lineTo(-22, -6); g.lineTo(-22, 6); g.lineTo(2, 6); g.lineTo(2, 17); g.fill(); g.restore();
    });
    const r = (k: number) => { const v = Math.sin(s.id * 91.7 + k * 37.3) * 43758.5; return v - Math.floor(v); }; for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(92,62,38,${0.15 + r(i) * 0.3})`; g.beginPath(); g.ellipse(r(i + 20) * 512, r(i + 40) * c.height, 3 + r(i + 60) * 14, 2 + r(i + 80) * 7, r(i) * 3, 0, 6.29); g.fill(); } // rust
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const o = new THREE.Group(), board = mesh(new THREE.BoxGeometry(W, h, 0.05), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 })); board.position.set(0, 1.25, 0.06); board.rotation.x = -0.62; // leaning back, to be read from above
    for (const d of [-1, 1]) { const q = mesh(this.post, this.wood); q.position.set(d * W * 0.36, 0.62, 0); o.add(q); }
    o.add(board); o.position.set(s.x, 0, s.z); o.rotation.y = (r(3) - 0.5) * 0.12; this.scene.add(o); this.made.set(s.id, o);
  }
}
