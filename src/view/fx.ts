// Particles, tracers, decals, casings and shake. Purely cosmetic: driven by simulation events.
import { heavy, weapon, type GunId } from '../sim/config.ts';
import * as THREE from 'three';
import type { SimEvent } from '../sim/sim.ts';
import { BlastView } from './blast.ts';
import { flat } from '../sim/levels.ts';
import { flat as ground, level, OFF, STOREY } from '../sim/levels.ts';
import { apart, ceiling, eye, lift, shown, up } from './storeys.ts';
const floorAt = (x: number, z: number) => !eye.floors || eye.floors.floorAt(x, z);
import { splatTexture } from './textures.ts';

const rnd = (a: number, b: number) => a + (b - a) * Math.random();
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color(), n3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

class Particles {
  n: number; head = 0; pos: Float32Array; vel: Float32Array; data: Float32Array; col: Float32Array; life: Float32Array; max: Float32Array; base: Float32Array; phys: Float32Array; geo = new THREE.BufferGeometry(); mat: THREE.ShaderMaterial;
  constructor(scene: THREE.Scene, n: number, additive: boolean) {
    this.n = n;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.data = new Float32Array(n * 2); this.col = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1); this.base = new Float32Array(n); this.phys = new Float32Array(n * 4);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('aData', new THREE.BufferAttribute(this.data, 2)); this.geo.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uS: { value: 800 } },
      vertexShader: 'attribute vec2 aData; attribute vec3 aCol; uniform float uS; varying vec3 vC; varying float vA; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); vC=aCol; vA=aData.y; gl_PointSize = min(aData.x * uS / -m.z, 400.); gl_Position = aData.y <= 0. ? vec4(0.,0.,2.,1.) : projectionMatrix * m; }',
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = ${additive ? 'pow(max(0., 1. - r), 1.6)' : 'smoothstep(1., .25, r)'} * vA; if (a < .004) discard; gl_FragColor = vec4(vC, a); }`,
    });
    const p = new THREE.Points(this.geo, this.mat); p.frustumCulled = false; p.renderOrder = additive ? 6 : 5; scene.add(p);
  }
  /** grow: size change per second. drag: velocity damping. g: gravity multiplier. */
  /** Anything still in the air, so that an empty set is not sent to the card every frame. */ private live = false;
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, c: THREE.Color | number, alpha = 1, g = 1, drag = 1, grow = 0, boost = 1) {
    this.live = true; const i = this.head; this.head = (i + 1) % this.n; const f = up(x, z); this.base[i] = f;
    this.pos.set([flat(x), y + f, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.data.set([size, alpha], i * 2);
    col.set(c as any).multiplyScalar(boost); this.col.set([col.r, col.g, col.b], i * 3);
    this.life[i] = this.max[i] = life; this.phys.set([g, drag, grow, alpha], i * 4);
  }
  update(dt: number) {
    if (!this.live) return; let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue; any = true;
      this.life[i] -= dt;
      const a = i * 3, b = i * 4, d = Math.exp(-this.phys[b + 1] * dt);
      this.vel[a] *= d; this.vel[a + 1] = this.vel[a + 1] * d - 9.81 * this.phys[b] * dt; this.vel[a + 2] *= d;
      this.pos[a] += this.vel[a] * dt; this.pos[a + 1] += this.vel[a + 1] * dt; this.pos[a + 2] += this.vel[a + 2] * dt;
      if (this.pos[a + 1] < this.base[i] + 0.02) { this.pos[a + 1] = this.base[i] + 0.02; this.vel[a] *= 0.4; this.vel[a + 2] *= 0.4; this.vel[a + 1] *= -0.25; }
      this.data[i * 2] += this.phys[b + 2] * dt; this.data[i * 2 + 1] = this.life[i] <= 0 ? 0 : this.phys[b + 3] * Math.min(1, this.life[i] / this.max[i] * 1.6);
    }
    for (const k of ['position', 'aData', 'aCol']) this.geo.attributes[k].needsUpdate = true;
    this.live = any;
  }
}

/** Ring buffer of instanced decals. */
class Decals {
  m: THREE.InstancedMesh; head = 0; n: number;
  constructor(scene: THREE.Scene, n: number, geo: THREE.BufferGeometry, mat: THREE.Material) { this.n = n; mat.clippingPlanes = [ceiling]; this.m = new THREE.InstancedMesh(geo, mat, n); this.m.frustumCulled = false; this.m.receiveShadow = true; this.m.setColorAt(0, col.set(1, 1, 1)); this.m.count = 0; scene.add(this.m); }
  add(mat: THREE.Matrix4, c?: THREE.Color) { const i = this.head; this.head = (i + 1) % this.n; this.m.count = Math.max(this.m.count, i + 1); this.m.setMatrixAt(i, mat); this.m.setColorAt(i, c ?? col.set(1, 1, 1)); this.m.instanceMatrix.needsUpdate = this.m.instanceColor!.needsUpdate = true; return i; }
  /** Wipe the marks off a square of floor that isn't there any more. */
  wipe(x: number, z: number, y: number, r: number) { const a = this.m.instanceMatrix.array; for (let i = 0; i < this.m.count; i++) if (Math.abs(a[i * 16 + 12] - x) < r && Math.abs(a[i * 16 + 14] - z) < r && Math.abs(a[i * 16 + 13] - y) < 0.1) this.hide(i); }
  hide(i: number) { this.m.setMatrixAt(i, m4.makeScale(0, 0, 0)); this.m.instanceMatrix.needsUpdate = true; }
}
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; wx: number; wy: number; on: boolean; s: number; seen: number; vis: boolean }
class Bits { // casings and glass: tiny bouncing solids
  m: THREE.InstancedMesh; a: Bit[] = []; head = 0; n: number; bounce?: (b: Bit) => void;
  constructor(scene: THREE.Scene, n: number, g: THREE.BufferGeometry, mat: THREE.Material) { this.n = n; this.m = new THREE.InstancedMesh(g, mat, n); this.m.frustumCulled = false; this.m.count = 0; this.m.castShadow = false; scene.add(this.m); }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, s = 1) { const i = this.head; this.head = (i + 1) % this.n; this.a[i] = { x, y, z, vx, vy, vz, rx: rnd(0, 6), ry: rnd(0, 6), wx: rnd(-25, 25), wy: rnd(-25, 25), on: true, s, seen: 0, vis: true }; this.m.count = Math.max(this.m.count, i + 1); }
  update(dt: number) {
    const e = new THREE.Euler(); let any = false;
    this.a.forEach((b, i) => {
      if (!b.on) { // at rest: out of sight with its floor, and gone from under it if that came down
        if (level(b.x) && !floorAt(b.x, b.z)) { b.on = true; b.vy = 0; } else { const v = !level(b.x) || shown(b.x, b.z); if (v === b.vis) return; b.vis = v; any = true; this.m.setMatrixAt(i, v ? m4.compose(lift(p3.set(b.x, b.y, b.z)), q.setFromEuler(e.set(b.rx, b.ry, 0)), s3.setScalar(b.s)) : m4.makeScale(0, 0, 0)); return; }
      }
      any = true; b.vis = true;
      b.vy -= 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += b.wx * dt; b.ry += b.wy * dt;
      if (b.y < 0.012 && level(b.x) && !floorAt(b.x, b.z)) { b.x -= OFF; b.y += STOREY; } // over the edge, or out of the window
      if (b.y < 0.012) { b.y = 0.012; if (b.seen++ === 0) this.bounce?.(b); if (Math.abs(b.vy) < 0.6) { b.on = false; b.rx = Math.PI / 2; } b.vy *= -0.38; b.vx *= 0.55; b.vz *= 0.55; b.wx *= 0.5; b.wy *= 0.5; }
      this.m.setMatrixAt(i, m4.compose(lift(p3.set(b.x, b.y, b.z)), q.setFromEuler(e.set(b.rx, b.ry, 0)), s3.setScalar(b.s)));
    });
    if (any) this.m.instanceMatrix.needsUpdate = true;
  }
}

const DUST: Record<string, number> = { brick: 0x4a322a, drywall: 0x68655a, wood: 0x3d3022, concrete: 0x4c4c49, metal: 0x2a2a2a, fabric: 0x3a3a34, glass: 0x50585a, siding: 0x5c5a52, sandbag: 0x5a4d36 };

export class Fx {
  soft: Particles; hot: Particles; blood: Decals[]; pools: Decals; scorch: Decals; holes: Decals; casings: Bits; shells: Bits; shards: Bits;
  holeBlock: number[] = []; growing: { i: number; t: number; x: number; z: number; r: number; s: number }[] = [];
  /** How much higher than the shot itself its gun is drawn: up at the eye. */ raised = 0;
  tracers: THREE.InstancedMesh; tr: { a: THREE.Vector3; b: THREE.Vector3; t: number }[] = [];
  lights: { l: THREE.PointLight; t: number; d: number; p: number }[] = []; shake = 0; lastMuzzle = new THREE.Vector3(0, -9, 0); smokes: { x: number; z: number; t: number; red?: boolean }[] = [];
  blast: BlastView; /** How dazzled you are, 0 to 1. */ glare = 0;
  /** Burning scraps that trail fire and smoke. */
  chunks: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }[] = [];
  private fuming = new Map<number, number>();
  onCasing?: (x: number, z: number, shell: boolean) => void;
  constructor(scene: THREE.Scene) {
    this.soft = new Particles(scene, 3400, false); this.hot = new Particles(scene, 1500, true); this.blast = new BlastView(scene);
    const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);
    const dm = (map: THREE.Texture, color: number, rough: number, off: number, opacity = 0.95) => new THREE.MeshStandardMaterial({ color, alphaMap: map, transparent: true, opacity, depthWrite: false, roughness: rough, polygonOffset: true, polygonOffsetFactor: -off, polygonOffsetUnits: -off });
    this.scorch = new Decals(scene, 40, flat, dm(splatTexture('scorch'), 0x060504, 1, 1, 0.85));
    const wet = (map: THREE.Texture, color: number, off: number) => new THREE.MeshLambertMaterial({ color, alphaMap: map, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -off, polygonOffsetUnits: -off }); // no highlights: low sun turned blood white
    this.pools = new Decals(scene, 150, flat, wet(splatTexture('pool'), 0x3c0605, 2));
    this.blood = [0, 1, 2].map(i => new Decals(scene, 260, flat, wet(splatTexture('splat'), 0x480806, 3 + i)));
    this.holes = new Decals(scene, 350, new THREE.CircleGeometry(0.028, 7), new THREE.MeshStandardMaterial({ color: 0x0a0908, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const brass = new THREE.MeshStandardMaterial({ color: 0xc39a45, metalness: 0.85, roughness: 0.3, emissive: 0x2b1d06 }), red = new THREE.MeshStandardMaterial({ color: 0x9a231c, roughness: 0.6, emissive: 0x080101 });
    this.casings = new Bits(scene, 260, new THREE.CylinderGeometry(0.011, 0.011, 0.05, 6), brass); this.shells = new Bits(scene, 80, new THREE.CylinderGeometry(0.016, 0.016, 0.075, 7), red);
    this.shards = new Bits(scene, 420, new THREE.TetrahedronGeometry(0.035), new THREE.MeshStandardMaterial({ color: 0xbfdde0, roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.7 }));
    this.casings.bounce = b => this.onCasing?.(b.x, b.z, false); this.shells.bounce = b => this.onCasing?.(b.x, b.z, true);
    this.tracers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.02, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.1, 0.9), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }), 90); this.tracers.frustumCulled = false; this.tracers.count = 0; scene.add(this.tracers);
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffffff, 0, 20, 1.7); scene.add(l); this.lights.push({ l, t: 0, d: 1, p: 0 }); }
  }
  private flash(slot: number, x: number, y: number, z: number, color: number, power: number, dur: number) { const f = this.lights[slot]; f.l.position.set(x, y, z); lift(f.l.position); f.l.color.set(color); f.t = dur; f.d = dur; f.p = power; }
  private splat(x: number, z: number, size: number) {
    const d = this.blood[(Math.random() * 3) | 0];
    d.add(m4.compose(lift(p3.set(x, 0.008, z)), q.setFromAxisAngle(UP, rnd(0, 6.28)), s3.set(size * rnd(0.8, 1.2), 1, size * rnd(0.8, 1.2))), col.setScalar(rnd(0.6, 1.15)));
  }
  addShake(v: number, x: number, z: number, px: number, pz: number, most = 1) { this.shake = Math.min(Math.max(most, this.shake), this.shake + v / (1 + apart(x, z, px, pz) * 0.18)); }

  onEvent(e: SimEvent, px: number, pz: number) {
    const { soft, hot } = this;
    switch (e.t) {
      case 'shot': {
        const y = e.y + this.raised;
        this.lastMuzzle.set(e.x, y, e.z);
        const d = weapon(e.weapon as GunId), big = heavy(d);
        if (e.quiet) { if (d.quiet) this.flash(0, e.x + e.dx * 0.2, y + 0.2, e.z + e.dz * 0.2, 0xffb45e, 8, 0.04); for (let i = 0; i < 3; i++) { const v = rnd(0.4, 1.6); soft.add(e.x, y, e.z, e.dx * v, rnd(0.1, 0.4), e.dz * v, 0.07, rnd(0.4, 0.9), 0x55524c, 0.12, -0.03, 2.4, 0.4); } break; } // a fitted suppressor: no flash to give you away
        this.flash(0, e.x + e.dx * 0.3, y + 0.25, e.z + e.dz * 0.3, 0xffb45e, big ? 90 : d.side ? 38 : 60, 0.06);
        for (let i = 0; i < (big ? 9 : 4); i++) { const v = rnd(0.6, 3.2); soft.add(e.x, y, e.z, e.dx * v + rnd(-0.3, 0.3), rnd(0.1, 0.5), e.dz * v + rnd(-0.3, 0.3), 0.12, rnd(0.5, 1.3), 0x55524c, 0.16, -0.03, 2.4, 0.45); }
        for (let i = 0; i < (big ? 10 : 4); i++) { const v = rnd(5, 15); hot.add(e.x, y, e.z, e.dx * v + rnd(-2, 2), rnd(-0.6, 1.8), e.dz * v + rnd(-2, 2), 0.035, rnd(0.05, 0.16), 0xffb050, 1, 0.4, 2, 0, 4); }
        break;
      }
      case 'trace': if (e.a.distanceToSquared(this.lastMuzzle) < 1.3) e.a.copy(this.lastMuzzle); if (this.tr.length < 90) this.tr.push({ a: lift(e.a.clone()), b: lift(e.b.clone()), t: 0.05 }); break;
      case 'impact': {
        const c = DUST[e.mat];
        for (let i = 0; i < 6; i++) soft.add(e.x, e.y, e.z, e.nx * rnd(0.4, 2.2) + rnd(-0.6, 0.6), e.ny * 1.5 + rnd(0, 1), e.nz * rnd(0.4, 2.2) + rnd(-0.6, 0.6), rnd(0.07, 0.14), rnd(0.4, 1), c, 0.4, 0.05, 2.6, 0.4);
        for (let i = 0; i < 4; i++) soft.add(e.x, e.y, e.z, e.nx * rnd(1, 4) + rnd(-1.4, 1.4), rnd(0, 2.6), e.nz * rnd(1, 4) + rnd(-1.4, 1.4), rnd(0.02, 0.045), rnd(0.4, 0.8), c, 1, 1, 0.4);
        if (e.mat === 'metal' || e.mat === 'concrete' || e.mat === 'brick') for (let i = 0; i < (e.mat === 'metal' ? 9 : 3); i++) hot.add(e.x, e.y, e.z, e.nx * rnd(1, 6) + rnd(-2.5, 2.5), rnd(0, 3), e.nz * rnd(1, 6) + rnd(-2.5, 2.5), 0.035, rnd(0.1, 0.35), 0xffc070, 1, 1, 0.8, 0, 4);
        if (e.block >= 0) { q.setFromUnitVectors(Z, n3.set(e.nx, e.ny, e.nz)); const i = this.holes.add(m4.compose(lift(p3.set(e.x + e.nx * 0.004, e.y, e.z + e.nz * 0.004)), q, s3.setScalar(rnd(0.8, 1.5)))); this.holeBlock[i] = e.block; }
        break;
      }
      case 'blockBreak': {
        this.holeBlock.forEach((b, i) => { if (b === e.b.id) { this.holes.hide(i); this.holeBlock[i] = -1; } });
        const c = DUST[e.b.mat], n = e.collapse ? 4 : 9;
        for (let i = 0; i < n; i++) soft.add(e.b.x + rnd(-0.25, 0.25), e.b.y + rnd(-0.2, 0.2), e.b.z + rnd(-0.25, 0.25), rnd(-0.9, 0.9), rnd(0, 0.8), rnd(-0.9, 0.9), rnd(0.2, 0.4), rnd(0.8, 2.2), c, 0.3, -0.01, 1.8, 0.5);
        break;
      }
      case 'container': if (e.c.kind === 'airdrop') this.smokes.push({ x: e.c.x, z: e.c.z, t: 90, red: true }); break;
      case 'floor': {
        for (const d of [...this.blood, this.pools, this.scorch]) d.wipe(ground(e.x), e.z, level(e.x) * STOREY, 0.6);
        for (let i = 0; i < 5; i++) soft.add(e.x + rnd(-0.5, 0.5), 0.05, e.z + rnd(-0.5, 0.5), rnd(-0.9, 0.9), rnd(0, 0.7), rnd(-0.9, 0.9), rnd(0.25, 0.5), rnd(0.9, 2.2), DUST.wood, 0.32, -0.01, 1.8, 0.6);
        this.addShake(0.12, e.x, e.z, px, pz); break;
      }
      case 'crash': {
        const k = Math.min(1, e.v / 14); this.addShake(0.15 + 0.9 * k, e.x, e.z, px, pz);
        for (let i = 0; i < 6 + 22 * k; i++) hot.add(e.x, rnd(0.3, 0.8), e.z, rnd(-5, 5) * (0.4 + k), rnd(0.5, 4), rnd(-5, 5) * (0.4 + k), rnd(0.02, 0.045), rnd(0.2, 0.6), 0xffb060, 1, 1, 0.8, 0, 4);
        for (let i = 0; i < 4 + 12 * k; i++) soft.add(e.x + rnd(-0.5, 0.5), rnd(0.2, 0.8), e.z + rnd(-0.5, 0.5), rnd(-1.6, 1.6), rnd(0.1, 1.2), rnd(-1.6, 1.6), rnd(0.2, 0.4), rnd(0.6, 1.6), 0x6a655c, 0.3, -0.01, 1.8, 0.7); break;
      }
      case 'collapse': this.addShake(Math.min(0.6, e.n * 0.03), e.x, e.z, px, pz); break;
      case 'break': for (let i = 0; i < 14 * e.size; i++) soft.add(e.x + rnd(-0.4, 0.4), e.y + rnd(-0.3, 0.3), e.z + rnd(-0.4, 0.4), rnd(-1.6, 1.6), rnd(0, 1.8), rnd(-1.6, 1.6), rnd(0.06, 0.25), rnd(0.5, 1.4), DUST[e.mat], 0.4, 0.15, 2, 0.4); break;
      case 'bash': for (let i = 0; i < 6; i++) soft.add(e.x + rnd(-0.25, 0.25), rnd(0.8, 1.6), e.z + rnd(-0.25, 0.25), rnd(-1, 1), rnd(0, 1), rnd(-1, 1), rnd(0.05, 0.14), rnd(0.4, 0.9), DUST[e.mat], 0.45, 0.3, 2, 0.3); break;
      case 'glass': for (let i = 0; i < 44; i++) { const o = rnd(-0.5, 0.5) * e.len, ax = e.axis === 'x'; this.shards.add(e.x + (ax ? o : 0), e.y + rnd(-0.45, 0.45), e.z + (ax ? 0 : o), e.dx * rnd(0.5, 4) + rnd(-0.8, 0.8), rnd(-0.5, 1.6), e.dz * rnd(0.5, 4) + rnd(-0.8, 0.8), rnd(0.5, 1.9)); } break;
      case 'blood': {
        const a = e.amount;
        for (let i = 0; i < 9 * a; i++) soft.add(e.x, e.y, e.z, e.dx * rnd(0.5, 5) + rnd(-1, 1), rnd(-0.4, 2), e.dz * rnd(0.5, 5) + rnd(-1, 1), rnd(0.025, 0.07), rnd(0.35, 0.8), 0x3d0504, 1, 1, 0.5);
        for (let i = 0; i < 4 * a; i++) soft.add(e.x, e.y, e.z, e.dx * rnd(0.2, 1.6), rnd(0, 0.5), e.dz * rnd(0.2, 1.6), 0.16, rnd(0.25, 0.5), 0x360504, 0.3, 0.05, 2.5, 0.8);
        const d = rnd(0.2, 1.5) * a; this.splat(e.x + e.dx * d + rnd(-0.2, 0.2), e.z + e.dz * d + rnd(-0.2, 0.2), rnd(0.35, 0.95) * Math.max(0.5, a));
        break;
      }
      case 'sever': for (let i = 0; i < (e.head ? 34 : 16); i++) soft.add(e.x, e.y, e.z, rnd(-2.4, 2.4), rnd(0.5, 3.6), rnd(-2.4, 2.4), rnd(0.03, 0.1), rnd(0.5, 1.1), 0x420605, 1, 1, 0.4); this.splat(e.x, e.z, e.head ? 1.7 : 1.2); break;
      case 'kill': { const i = this.pools.add(m4.makeScale(0, 0, 0), col.setScalar(rnd(0.75, 1.1))); this.growing = this.growing.filter(g => g.i !== i); this.growing.push({ i, t: 0, x: e.x + rnd(-0.3, 0.3), z: e.z + rnd(-0.3, 0.3), r: rnd(0, 6.28), s: e.type === 'brute' ? 2.6 : rnd(1.1, 1.8) }); break; }
      case 'casing': { const s = Math.sin(e.yaw), c = Math.cos(e.yaw), v = rnd(1.6, 2.6); (e.shell ? this.shells : this.casings).add(e.x, e.y, e.z, -c * v + s * rnd(-0.5, 0.3), rnd(1.4, 2.4), s * v + c * rnd(-0.5, 0.3), 1.15); break; }
      case 'explosion': {
        const big = e.r / 6.5, fuel = !!e.fuel, k = big * (fuel ? 1.3 : 1), far = apart(e.x, e.z, px, pz);
        this.flash(1, e.x, 1.8, e.z, 0xffb060, 520 * k, 0.26); this.flash(2, e.x, 2.4, e.z, 0xff7020, 170 * k, fuel ? 1.7 : 0.9); // the flash, then the glow of the fireball
        this.addShake(2.2 * k, e.x, e.z, px, pz, 1.3); this.glare = Math.max(this.glare, Math.min(1, k) * Math.max(0, 1 - far / 26)); this.blast.boom(e.x, e.y, e.z, big, fuel);
        this.scorch.add(m4.compose(lift(p3.set(e.x, 0.006, e.z)), q.setFromAxisAngle(UP, rnd(0, 6)), s3.setScalar(rnd(6, 7.5) * k)));
        for (let i = 0; i < 80 * Math.min(1.5, k); i++) { const a = rnd(0, 6.28), v = rnd(7, 26); hot.add(e.x, e.y + 0.2, e.z, Math.cos(a) * v, rnd(1, 14), Math.sin(a) * v, rnd(0.04, 0.09), rnd(0.35, 1.3), 0xffa040, 1, 1, 0.9, 0, 5); }
        for (let i = 0; i < 56; i++) { const a = i / 56 * 6.28 + rnd(-0.06, 0.06), v = rnd(13, 19) * Math.sqrt(k); soft.add(e.x + Math.cos(a), 0.15, e.z + Math.sin(a), Math.cos(a) * v, rnd(0.1, 0.9), Math.sin(a) * v, rnd(0.5, 0.9), rnd(0.9, 1.9), i % 2 ? 0x4a443b : 0x353029, 0.3, -0.01, 2.7, 1.1); } // dust driven out along the ground
        for (let i = 0; i < 26; i++) { const a = rnd(0, 6.28), v = rnd(2, 8); soft.add(e.x, 0.2, e.z, Math.cos(a) * v, rnd(4, 11), Math.sin(a) * v, rnd(0.05, 0.13), rnd(0.8, 1.6), 0x16130f, 1, 1, 0.3); } // clods of earth
        for (let i = 0, n = fuel ? 11 : 6; i < n; i++) { const a = rnd(0, 6.28), v = rnd(3, 9) * Math.sqrt(k); this.chunks.push({ x: e.x, y: e.y + 0.5, z: e.z, vx: Math.cos(a) * v, vy: rnd(5, 11), vz: Math.sin(a) * v, t: rnd(1.1, 2.4) }); }
        this.smokes.push({ x: e.x, z: e.z, t: fuel ? 12 : 7 }); break;
      }
    }
  }
  /** Campfire flames. */
  fire(x: number, z: number, dt: number) {
    if (Math.random() < dt * 26) this.hot.add(x + rnd(-0.16, 0.16), 0.12, z + rnd(-0.16, 0.16), rnd(-0.1, 0.1), rnd(0.6, 1.3), rnd(-0.1, 0.1), rnd(0.2, 0.4), rnd(0.35, 0.7), Math.random() < 0.5 ? 0xff7a20 : 0xffa640, 0.4, -0.05, 0.6, -0.3, 1);
    if (Math.random() < dt * 3) this.soft.add(x, 0.8, z, rnd(0, 0.25), rnd(0.6, 1), rnd(-0.1, 0.1), 0.25, rnd(1.5, 2.8), 0x2a2826, 0.12, -0.02, 0.5, 0.5);
  }
  /** A car or pump about to blow: thick black smoke, faster and with spitting flame towards the end. Returns how far along each is, 0 to 1. */
  fumes(list: Iterable<{ id: number; x: number; z: number; yaw: number; car: boolean }>, secs: number, dt: number) {
    const now = new Set<number>(), out: { x: number; z: number; k: number }[] = [], { hot } = this;
    for (const c of list) {
      const t = (this.fuming.get(c.id) ?? 0) + dt, k = Math.min(1, t / secs), s = Math.sin(c.yaw), n = Math.cos(c.yaw), y = c.car ? 1 : 1.5; this.fuming.set(c.id, t); now.add(c.id); out.push({ x: c.x, z: c.z, k });
      const spot = () => { const v = c.car ? (Math.random() < 0.65 ? 1.45 : -0.3) + rnd(-0.35, 0.35) : rnd(-0.15, 0.15), u = rnd(-0.5, 0.5) * (c.car ? 1 : 0.4); return [c.x + u * n + v * s, c.z - u * s + v * n]; };
      for (let q = dt * (17 + 16 * k); q > 0; q--) if (Math.random() < q) { const [x, z] = spot(); this.blast.billow(x, y, z, k); }
      for (let q = dt * (4 + 60 * k * k); q > 0; q--) if (Math.random() < q) { const [x, z] = spot(); hot.add(x, y, z, rnd(-1.6, 1.6), rnd(1.5, 4.5), rnd(-1.6, 1.6), rnd(0.03, 0.06), rnd(0.3, 0.8), 0xffa040, 1, 0.8, 0.8, 0, 4); }
      if (Math.random() < dt * 7 * k) { const [x, z] = spot(); for (let i = 0; i < 7; i++) hot.add(x, y + i * 0.12, z, rnd(-0.4, 0.4), rnd(2, 4.5), rnd(-0.4, 0.4), rnd(0.35, 0.6), rnd(0.12, 0.3), 0xff7a20, 0.6, -0.1, 2, 0.5, 1.2); } // a jet of flame
    }
    for (const id of this.fuming.keys()) if (!now.has(id)) this.fuming.delete(id);
    return out;
  }
  update(dt: number, cam: THREE.Camera) {
    this.blast.update(dt, cam); this.glare *= Math.exp(-dt * 9); if (this.glare < 0.004) this.glare = 0;
    for (const c of this.chunks) {
      c.t -= dt; c.vy -= 9.81 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; if (c.y < 0.08 && level(c.x) && !floorAt(c.x, c.z)) { c.x -= OFF; c.y += STOREY; } if (c.y < 0.08) { c.y = 0.08; c.vy *= -0.35; c.vx *= 0.5; c.vz *= 0.5; }
      if (Math.random() < dt * 55) this.hot.add(c.x, c.y, c.z, rnd(-0.3, 0.3), rnd(0.2, 0.8), rnd(-0.3, 0.3), rnd(0.2, 0.36), rnd(0.15, 0.35), 0xff8428, 0.8, -0.05, 1, -0.3, 1.6);
      if (Math.random() < dt * 34) this.soft.add(c.x, c.y, c.z, rnd(-0.15, 0.25), rnd(0.2, 0.6), rnd(-0.15, 0.15), rnd(0.16, 0.3), rnd(0.8, 1.7), 0x141210, 0.4, -0.02, 0.8, 0.4);
    }
    this.chunks = this.chunks.filter(c => c.t > 0);
    for (const s of this.smokes) { s.t -= dt; if (Math.random() < dt * 9) this.soft.add(s.x + rnd(-0.5, 0.5), 0.2, s.z + rnd(-0.5, 0.5), rnd(-0.1, 0.3), rnd(0.4, 0.9), rnd(-0.2, 0.2), 0.3, rnd(1.4, 2.6), s.red ? 0x8a2018 : 0x1d1b19, (s.red ? 0.4 : 0.2) * Math.min(1, s.t / 4), -0.02, 0.6, 0.5); }
    this.smokes = this.smokes.filter(s => s.t > 0);
    this.soft.update(dt); this.hot.update(dt); this.casings.update(dt); this.shells.update(dt); this.shards.update(dt);
    for (const g of this.growing) { g.t += dt; const k = g.s * (1 - Math.exp(-g.t * 0.7)); this.pools.m.setMatrixAt(g.i, m4.compose(lift(p3.set(g.x, 0.007, g.z)), q.setFromAxisAngle(UP, g.r), s3.set(k, 1, k))); }
    if (this.growing.length) this.pools.m.instanceMatrix.needsUpdate = true;
    this.growing = this.growing.filter(g => g.t < 5);
    this.tr.forEach((t, i) => { t.t -= dt; const l = t.a.distanceTo(t.b); n3.copy(t.b).sub(t.a).normalize(); const w = Math.max(0, t.t / 0.05); this.tracers.setMatrixAt(i, m4.compose(p3.copy(t.a).add(t.b).multiplyScalar(0.5), q.setFromUnitVectors(Z, n3), s3.set(w, w, l))); });
    this.tracers.count = this.tr.length; this.tracers.instanceMatrix.needsUpdate = true; this.tr = this.tr.filter(t => t.t > 0);
    for (const f of this.lights) { f.t = Math.max(0, f.t - dt); f.l.intensity = f.p * (f.t / f.d) ** 1.5; }
    this.shake = Math.max(0, this.shake - dt * 1.9);
  }
}
