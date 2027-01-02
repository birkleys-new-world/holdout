// Drawing fire: flames, smoke, embers, the ground it blackens, and the light it throws. The rules are in sim/fire.ts.
import * as THREE from 'three';
import { flat } from '../sim/levels.ts';
import { apart, ceiling, lift, shown, up } from './storeys.ts';
import { BURN, grown } from '../sim/fire.ts';
import type { Sim } from '../sim/sim.ts';
import { cellX, cellZ } from '../sim/structures.ts';
import type { Fx } from './fx.ts';
import { splatTexture } from './textures.ts';
import { opt } from '../settings.ts';

const MOST = 700, ASH = 2200, SEEN = 36, REACH = 5; // flames and burnt patches drawn at once; metres from the camera; metres one glow gathers flames from
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const rnd = (a: number, b: number) => a + (b - a) * Math.random();
/** Width, height and brightness of a flame on each kind of fuel. */
const LOOK: Record<number, [number, number, number]> = { [BURN.pool]: [1.35, 1.25, 1], [BURN.grass]: [1.2, 0.85, 0.85], [BURN.floor]: [1.2, 1, 0.9], [BURN.wood]: [1.35, 1.7, 1] };

/** A place that glows. k: 0 to 1, how brightly. The same few are moved about, so the number of lights never changes. */
export interface Glow { x: number; z: number; k: number }

export class FireView {
  glows: Glow[] = [0, 1, 2].map(() => ({ x: 0, z: 0, k: 0 }));
  /** Cells that burnt out since the last look, for the grass. */
  onAsh?: () => void;
  private mesh: THREE.Mesh; private geo = new THREE.InstancedBufferGeometry(); private at = new Float32Array(MOST * 4); private size = new Float32Array(MOST * 3); private mat: THREE.ShaderMaterial;
  private ash: THREE.InstancedMesh; private drawn = 0; private list: { x: number; y: number; z: number; w: number; h: number; k: number; s: number }[] = [];
  /** Where each wreck was a frame ago, to see which are flying. */
  private was = new Map<number, THREE.Vector3>();
  /** How high flames in this spot sit: on top of a car or wreck rather than inside it. */
  private tops: { x: number; z: number; s: number; c: number; h: number }[] = [];
  private top(x: number, z: number) { for (const t of this.tops) { const dx = x - t.x, dz = z - t.z, u = dx * t.c - dz * t.s, v = dx * t.s + dz * t.c; if (Math.abs(u) < 1 && Math.abs(v) < 2.2) return v > -1.3 && v < 0.8 ? t.h : t.h * 0.66; } return 0.03; }
  constructor(scene: THREE.Scene) {
    const { geo } = this;
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('iAt', new THREE.InstancedBufferAttribute(this.at, 4)); geo.setAttribute('iSize', new THREE.InstancedBufferAttribute(this.size, 3)); geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uR: { value: new THREE.Vector3(1, 0, 0) }, uU: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: `attribute vec4 iAt; attribute vec3 iSize; uniform vec3 uR, uU; varying vec2 vP; varying vec2 vK;
        void main(){ vP = vec2(position.x + .5, position.y); vK = vec2(iAt.w, iSize.z); gl_Position = projectionMatrix * viewMatrix * vec4(iAt.xyz + uR * position.x * iSize.x + uU * position.y * iSize.y, 1.); }`,
      fragmentShader: `uniform float uT; varying vec2 vP; varying vec2 vK;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1.)), f.x), f.y); }
        void main(){
          float t = uT * (1.5 + .5 * fract(vK.x * 7.)), s = vK.x * 37.; vec2 p = vP;
          float a = n(vec2(p.x * 3. + s, p.y * 2.4 - t * 1.7)) * .65 + n(vec2(p.x * 7. - s, p.y * 5. - t * 3.1)) * .35;
          float x = (p.x - .5) * 2. + (a - .5) * (.3 + p.y * 1.5);
          float w = .12 + .78 * (1. - p.y) * smoothstep(-.12, .22, p.y);
          float m = smoothstep(w, w * .25, abs(x)) * smoothstep(1., .25, p.y + (a - .5) * .9) * smoothstep(0., .3, p.y + (a - .5) * .25);
          if (m < .01) discard;
          float hot = m * (1. - p.y * .75);
          vec3 c = mix(vec3(.62, .05, .004), vec3(1.15, .3, .02), smoothstep(.1, .55, hot)); c = mix(c, vec3(1.45, .72, .12), smoothstep(.55, .98, hot));
          gl_FragColor = vec4(c * m, m * .8) * vK.y; }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
    const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);
    this.ash = new THREE.InstancedMesh(flat, new THREE.MeshStandardMaterial({ color: 0x080706, alphaMap: splatTexture('scorch'), transparent: true, opacity: 0.62, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), ASH);
    this.ash.frustumCulled = false; this.ash.receiveShadow = true; this.ash.count = 0; scene.add(this.ash);
  }
  /** seen: how clearly a zombie shows, so its flames don't give away what you can't see. */
  update(sim: Sim, dt: number, time: number, fx: number, fz: number, cam: THREE.Camera, parts: Fx, seen: (id: number) => number) {
    const { list, glows } = this, F = sim.fire; list.length = 0;
    if (this.drawn < F.ash.length) {
      for (this.drawn = Math.max(this.drawn, F.ash.length - ASH); this.drawn < F.ash.length; this.drawn++) { const c = F.ash[this.drawn]; this.ash.setMatrixAt(this.drawn % ASH, m4.compose(lift(p3.set(cellX(c) + Math.sin(c * 1.7) * 0.2, 0.0065, cellZ(c) + Math.cos(c * 2.3) * 0.2)), q.setFromAxisAngle(UP, c % 6.28), s3.setScalar(1.7 + Math.sin(c * 3.1) * 0.4))); }
      this.ash.count = Math.min(ASH, this.drawn); this.ash.instanceMatrix.needsUpdate = true; this.onAsh?.();
    }
    const add = (x: number, y: number, z: number, w: number, h: number, k: number, s: number) => { if (list.length < MOST && shown(x, z)) list.push({ x: flat(x), y: y + up(x, z), z, w, h, k, s }); };
    const sum = glows.map(() => ({ x: 0, z: 0, n: 0 })); let smoky = 0;
    /** Give a flame's light to the glow it belongs to, or to one that is free. */
    const shine = (x: number, z: number, n: number) => {
      let b = -1, bd = REACH; glows.forEach((g, i) => { if (g.k < 0.01 && !sum[i].n) return; const d = Math.hypot(g.x - x, g.z - z); if (d < bd) { bd = d; b = i; } });
      if (b < 0) { b = glows.findIndex((g, i) => g.k < 0.01 && !sum[i].n); if (b < 0) return; glows[b].x = x; glows[b].z = z; }
      const o = sum[b]; o.x += x * n; o.z += z * n; o.n += n;
    };
    this.tops.length = 0;
    for (const p of sim.props) if (p.kind === 'wreck') {
      const t = p.body.translation(), q = p.body.rotation(), l = this.was.get(p.id), yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)); if (!l) { this.was.set(p.id, new THREE.Vector3(t.x, t.y, t.z)); continue; }
      const d = Math.hypot(t.x - l.x, t.y - l.y, t.z - l.z); l.set(t.x, t.y, t.z); this.tops.push({ x: t.x, z: t.z, s: Math.sin(yaw), c: Math.cos(yaw), h: t.y + 0.25 });
      if (dt > 0 && d / dt > 1.2 && Math.abs(flat(t.x) - fx) < SEEN && Math.abs(t.z - fz) < SEEN) { // in the air: it trails fire and smoke
        for (let i = 0; i < 5; i++) add(t.x + Math.sin(yaw) * (i - 2) * 0.7, t.y + 0.1, t.z + Math.cos(yaw) * (i - 2) * 0.7 + 0.2, 1.2, 1.4, 1, (i * 0.23 + p.id * 0.1) % 1); shine(t.x, t.z, 14);
        if (Math.random() < dt * 40) parts.soft.add(t.x + rnd(-0.6, 0.6), t.y, t.z + rnd(-0.6, 0.6), rnd(-0.3, 0.3), rnd(0.2, 0.8), rnd(-0.3, 0.3), rnd(0.5, 0.9), rnd(1.2, 2.4), 0x161412, 0.3, -0.02, 0.8, 0.6);
      }
    }
    for (const id of this.was.keys()) if (!sim.props.some(p => p.id === id)) this.was.delete(id);
    if (F.flames.size) for (const c of sim.tanks) if (Math.abs(flat(c.x) - fx) < SEEN && Math.abs(c.z - fz) < SEEN && c.car && !sim.wrecks.blown.has(c.id)) this.tops.push({ x: c.x, z: c.z, s: Math.sin(c.yaw), c: Math.cos(c.yaw), h: 1.3 });
    for (const f of F.flames.values()) {
      if (Math.abs(flat(f.x) - fx) > SEEN || Math.abs(f.z - fz) > SEEN) continue;
      const [w, h, k] = LOOK[f.kind], g = grown(f), s = (f.c * 0.6180339) % 1, u = f.x + (s - 0.5) * 0.24, v = f.z + ((s * 7) % 1 - 0.5) * 0.24 + (f.kind === BURN.wood ? 0.2 : 0), /* on the side of the wall we can see */ tall = h * (0.65 + 0.8 * ((s * 13) % 1)) * g;
      add(u, this.top(f.x, f.z), v, w * (0.7 + 0.3 * g) * (0.8 + 0.5 * ((s * 5) % 1)), tall, k * g, s); if (f.kind === BURN.wood) { smoky++; if (g > 0.95) add(u, 1, v, w * 0.9, tall * 0.9, k, (s * 3) % 1); }
      shine(f.x, f.z, f.kind === BURN.wood ? 1.6 : 1);
    }
    const body = (x: number, z: number, id: number, tall: number, k: number) => { for (let i = 0; i < 3; i++) add(x + Math.sin(id + i * 2.1) * 0.14, 0.1 + i * 0.36 * tall, z + 0.24 + Math.cos(id + i * 2.1) * 0.08, 0.7, 0.95, k, (id * 0.37 + i * 0.31) % 1); shine(x, z, 5 * k); };
    for (const z of sim.zombies) if (z.fire > 0) { const k = seen(z.id); if (k > 0.05) body(z.x, z.z, z.id, z.crawl ? 0.2 : z.scale, k); }
    for (const p of sim.players.values()) if (p.fire > 0 && p.alive && !p.away) body(p.x, p.z, p.id, p.prone > 0.5 || p.down > 0 ? 0.15 : 1, Math.min(1, 0.35 + p.fire * 0.4));
    // Bodies set alight: low flames along them and thick dark smoke. Their light comes out of the same few glows.
    let lit = 0;
    for (const b of sim.gore.bodies.values()) {
      if (!(b.burn > 0) || lit >= 12 || Math.abs(flat(b.x) - fx) > SEEN || Math.abs(b.z - fz) > SEEN || !shown(b.x, b.z)) continue;
      lit++; const k = Math.min(1, 0.25 + b.burn / 4);
      for (let i = 0; i < 4; i++) add(b.x + Math.sin(b.id + i * 1.9) * 0.42, 0.04, b.z + Math.cos(b.id * 1.3 + i * 2.6) * 0.3, 0.8, 0.7 + 0.25 * (i % 3), k, (b.id * 0.37 + i * 0.27) % 1);
      shine(b.x, b.z, 7 * k);
      if (Math.random() < dt * (opt('quality') === 'lowest' ? 2.5 : 7)) parts.soft.add(b.x + rnd(-0.35, 0.35), 0.35, b.z + rnd(-0.25, 0.25), rnd(-0.05, 0.3), rnd(0.6, 1.2), rnd(-0.15, 0.1), rnd(0.3, 0.55), rnd(2, 3.4), 0x100e0d, 0.34 * k, -0.02, 0.5, 0.6);
    }
    for (const n of sim.nades) if (n.lit) { const t = n.body.translation(); add(t.x, t.y, t.z, 0.35, 0.5, 1, 0.4); }

    glows.forEach((g, i) => {
      const o = sum[i], e = 1 - Math.exp(-dt * 4); if (o.n) { g.x += (o.x / o.n - g.x) * e; g.z += (o.z / o.n - g.z) * e; }
      g.k += (Math.min(1, o.n / 28) ** 0.6 * +(o.n > 0) - g.k) * (1 - Math.exp(-dt * (o.n ? 5 : 3))); if (!o.n && g.k < 0.01) g.k = 0;
    });
    list.sort((a, b) => a.z - b.z); // the camera looks down from the south
    list.forEach((f, i) => { const a = i * 4, b = i * 3; this.at[a] = f.x; this.at[a + 1] = f.y; this.at[a + 2] = f.z; this.at[a + 3] = f.s; this.size[b] = f.w; this.size[b + 1] = f.h; this.size[b + 2] = f.k; });
    this.geo.instanceCount = list.length; this.mesh.visible = list.length > 0; if (!list.length) return;
    this.geo.attributes.iAt.needsUpdate = this.geo.attributes.iSize.needsUpdate = true;
    const u = this.mat.uniforms, e = cam.matrixWorld.elements; u.uT.value = time % 1000; u.uR.value.set(e[0], e[1], e[2]); u.uU.value.set(e[4], e[5] + 0.7, e[6]).normalize();
    // Smoke and sparks: a budget for the whole blaze, however big.
    const pick = () => list[(Math.random() * list.length) | 0];
    for (let n = dt * Math.min(34, 3 + smoky * 0.35 + list.length * 0.08); n > 0; n--) if (Math.random() < n) { const f = pick(); parts.soft.add(f.x + rnd(-0.2, 0.2), f.y + f.h * 0.8, f.z + rnd(-0.2, 0.2), rnd(0.1, 0.5), rnd(0.9, 1.7), rnd(-0.25, 0.1), rnd(0.3, 0.55), rnd(1.6, 3.2), Math.random() < 0.6 ? 0x161412 : 0x2b2825, 0.2, -0.02, 0.5, 0.65); }
    for (let n = dt * Math.min(40, 2 + list.length * 0.3); n > 0; n--) if (Math.random() < n) { const f = pick(); parts.hot.add(f.x + rnd(-0.25, 0.25), f.y + rnd(0.1, f.h), f.z, rnd(-0.5, 0.7), rnd(1.2, 3), rnd(-0.5, 0.4), rnd(0.025, 0.05), rnd(0.5, 1.4), 0xff9a38, 1, -0.05, 0.8, 0, 3.5); }
  }
}
