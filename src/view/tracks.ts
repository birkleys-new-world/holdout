// Footprints, drag marks and blood drips on screen: one instanced draw of flat decals, filled from sim.tracks around the camera.
import * as THREE from 'three';
import type { Sim } from '../sim/sim.ts';
import { flat, level } from '../sim/levels.ts';
import { BLOOD, CAP, DRAG, type Mark, type Ring } from '../sim/tracks.ts';
import { ceiling, lift, shown } from './storeys.ts';

/** Seconds between redraws, and how far round the camera marks are drawn. */
const EVERY = 0.1, RX = 40, RZ = 34;
/** The shapes, side by side on one sheet: a boot, a dragging bare foot, a drag mark, drips. */
const BOOT = 0, FOOT = 1, FURROW = 2, DRIPS = 3, SHAPES = 4, PX = 64;
/** Per shape: width, length in metres, and how solid it is when new. */
const SIZE: [number, number, number][] = [[0.28, 0.48, 0.85], [0.38, 0.68, 0.9], [0.55, 0.72, 0.62], [0.5, 0.5, 0.96]];
/** Bluish dents in the snow; theirs greyer; blood dark red. */
const DENT = new THREE.Color(0.1, 0.14, 0.24), THEIRS = new THREE.Color(0.1, 0.12, 0.17), RED = new THREE.Color(0.19, 0.003, 0.004);

/** White on black: three.js reads the shape from the green channel. Up on the sheet is the way they were heading. */
function sheet() {
  const c = document.createElement('canvas'); c.width = PX * SHAPES; c.height = PX; const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, PX);
  const blot = (i: number, x: number, y: number, rx: number, ry: number, a = 1, turn = 0) => {
    g.save(); g.translate(i * PX + x, y); g.rotate(turn); g.scale(rx, ry);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, 1); f.addColorStop(0, `rgba(255,255,255,${a})`); f.addColorStop(0.65, `rgba(255,255,255,${a * 0.9})`); f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
  };
  blot(BOOT, 32, 22, 24, 20); blot(BOOT, 31, 36, 17, 12, 0.6); blot(BOOT, 32, 50, 20, 13);
  blot(FOOT, 30, 20, 19, 15, 0.95, 0.3); blot(FOOT, 34, 36, 14, 16, 0.7); blot(FOOT, 39, 52, 9, 17, 0.55, -0.35); blot(FOOT, 22, 8, 5, 10, 0.6, 0.5); // the toe catches, the heel drags
  blot(FURROW, 22, 30, 11, 33, 0.85, 0.06); blot(FURROW, 42, 36, 10, 30, 0.7, -0.08); blot(FURROW, 32, 32, 22, 30, 0.35);
  blot(DRIPS, 29, 33, 15, 14); blot(DRIPS, 45, 18, 7, 7); blot(DRIPS, 47, 46, 5, 6); blot(DRIPS, 16, 49, 6, 5); blot(DRIPS, 36, 56, 3, 4); blot(DRIPS, 18, 17, 3, 3);
  return new THREE.CanvasTexture(c);
}

export class TrackView {
  private m: THREE.InstancedMesh; private how: THREE.InstancedBufferAttribute; private t = EVERY;
  constructor(scene: THREE.Scene) {
    const n = CAP.player + CAP.zombie + CAP.blood, geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.how = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); geo.setAttribute('aMark', this.how);
    const mat = new THREE.MeshLambertMaterial({ alphaMap: sheet(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, clippingPlanes: [ceiling] });
    mat.onBeforeCompile = sh => { // each mark picks its shape from the sheet and has its own strength
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aMark; varying float vLeft;').replace('#include <uv_vertex>', `#include <uv_vertex>\n vAlphaMapUv.x = (vAlphaMapUv.x + aMark.x) / ${SHAPES}.; vLeft = aMark.y;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLeft;').replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n diffuseColor.a *= vLeft;');
    };
    mat.customProgramCacheKey = () => 'tracks';
    this.m = new THREE.InstancedMesh(geo, mat, n); this.m.frustumCulled = false; this.m.receiveShadow = true; this.m.renderOrder = -1; // under the pools and splats
    this.m.setColorAt(0, DENT); this.m.count = 0; scene.add(this.m);
  }
  /** x, z: the camera focus, on the map as drawn. */
  update(sim: Sim, dt: number, x: number, z: number) {
    if ((this.t += dt) < EVERY) return; this.t = 0;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), at = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0); let n = 0;
    const draw = (ring: Ring) => { for (const m of ring.all()) if (Math.abs(flat(m.x) - x) < RX && Math.abs(m.z - z) < RZ) put(m); };
    const put = (m: Mark) => {
      if (!shown(m.x, m.z) || (level(m.x) && !sim.floors.floorAt(m.x, m.z))) return; // on a storey that is lifted off, or one that came down
      const shape = m.kind === BLOOD ? DRIPS : m.kind === DRAG ? FURROW : m.zombie ? FOOT : BOOT, [w, l, solid] = SIZE[shape], small = m.kind === BLOOD && m.zombie ? 0.7 : 1;
      lift(at.set(m.x, 0, m.z)); at.y += 0.012;
      this.m.setMatrixAt(n, m4.compose(at, q.setFromAxisAngle(up, m.yaw + Math.PI), s.set(w * small * (shape === FOOT ? m.side : 1), 1, l * small))); // the sheet's top is the plane's far side
      this.m.setColorAt(n, m.kind === BLOOD ? RED : m.zombie ? THEIRS : DENT);
      this.how.setXY(n, shape, solid * Math.min(1, m.str * 1.5)); n++;
    };
    draw(sim.tracks.zombie); draw(sim.tracks.player); draw(sim.tracks.blood); // blood lies on top
    this.m.count = n; this.m.instanceMatrix.needsUpdate = this.m.instanceColor!.needsUpdate = this.how.needsUpdate = true;
  }
}
