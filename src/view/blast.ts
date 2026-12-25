// Explosions: a boiling fireball that burns out into black smoke, and a shockwave over the ground. Drawn only; the rules are in sim.ts.
import * as THREE from 'three';
import { flat } from '../sim/levels.ts';
import { up } from './storeys.ts';

const MOST = 420, RINGS = 6;
const rnd = (a: number, b: number) => a + (b - a) * Math.random();
interface Puff { /** height of the floor under it */ base: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; t: number; life: number; heat: number; seed: number; spin: number; /** carried off by the wind rather than slowed by the air */ drift: boolean }
/** A pressure wave running outwards. It also bends the picture (see post.ts). r: how far it gets, k: strength. */
export interface Wave { x: number; y: number; z: number; t: number; dur: number; r: number; k: number }
export const waveAt = (w: Wave) => w.r * (1 - (1 - w.t / w.dur) ** 2.2);

export class BlastView {
  waves: Wave[] = [];
  private puffs: Puff[] = []; private geo = new THREE.InstancedBufferGeometry(); private at = new Float32Array(MOST * 4); private look = new Float32Array(MOST * 4); private mat: THREE.ShaderMaterial;
  private rings: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  constructor(scene: THREE.Scene) {
    const { geo } = this, quad = new THREE.PlaneGeometry(1, 1); geo.index = quad.index; geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('iAt', new THREE.InstancedBufferAttribute(this.at, 4)); geo.setAttribute('iLook', new THREE.InstancedBufferAttribute(this.look, 4)); geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, uniforms: { uR: { value: new THREE.Vector3(1, 0, 0) }, uU: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: `attribute vec4 iAt, iLook; uniform vec3 uR, uU; varying vec2 vP; varying vec4 vK;
        void main(){ vP = position.xy * 2.; vK = iLook; float c = cos(iLook.w), s = sin(iLook.w); vec2 q = mat2(c, s, -s, c) * position.xy * iAt.w; gl_Position = projectionMatrix * viewMatrix * vec4(iAt.xyz + uR * q.x + uU * q.y, 1.); }`,
      // vK: age 0 to 1, how hot it started (below 0: only ever smoke), seed, turn
      fragmentShader: `varying vec2 vP; varying vec4 vK;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1.)), f.x), f.y); }
        void main(){
          float t = vK.x; vec2 s = vP * 1.7 + vK.z * 31.;
          float a = n(s + t * 1.2) * .55 + n(s * 2.3 - t * 1.7) * .3 + n(s * 5.1 + t) * .15, r = length(vP);
          float body = smoothstep(1., .45, r + (a - .5) * .95 + t * .12); if (body < .01) discard;
          float fade = 1. - smoothstep(.55, 1., t + (a - .5) * .35);
          float hot = vK.y < 0. ? 0. : clamp(vK.y * (1.25 - t * 3.1) + (a - .5) * 1.15 - r * .28, 0., 1.);
          vec3 fire = mix(vec3(.75, .07, .005), vec3(1.9, .55, .05), smoothstep(.12, .5, hot)); fire = mix(fire, vec3(2.5, 1.55, .55), smoothstep(.55, 1., hot));
          vec3 smoke = mix(vec3(.012, .011, .01), vec3(.07, .064, .058), a * (1. - r * .5));
          float lit = smoothstep(.02, .2, hot), al = body * fade * mix(vK.y < 0. ? .85 : .62, .95, lit);
          gl_FragColor = vec4(mix(smoke, fire, lit) * al, al); }`,
    });
    const m = new THREE.Mesh(geo, this.mat); m.frustumCulled = false; m.renderOrder = 7; scene.add(m);
    const flat = new THREE.PlaneGeometry(2, 2); flat.rotateX(-Math.PI / 2);
    for (let i = 0; i < RINGS; i++) {
      const g = new THREE.Mesh(flat, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } },
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'uniform float uK; varying vec2 vP; void main(){ float r = length(vP); float a = pow(smoothstep(.55, .97, r), 3.) * smoothstep(1., .93, r); gl_FragColor = vec4(vec3(1., .72, .42) * a * uK, 1.); }',
      }));
      g.position.y = 0.05; g.frustumCulled = false; g.scale.setScalar(0.001); g.renderOrder = 4; this.rings.push(g); scene.add(g);
    }
  }
  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, life: number, heat: number, wait = 0, drift = false) {
    if (this.puffs.length >= MOST) this.puffs.shift();
    const f = up(x, z); this.puffs.push({ x: flat(x), y: y + f, z, base: f, vx, vy, vz, size, grow, t: -wait, life, heat, seed: Math.random(), spin: rnd(-0.5, 0.5), drift });
  }
  /** A billow of black smoke from something about to go up. */
  billow(x: number, y: number, z: number, k: number) { this.puff(x, y, z, rnd(0.9, 2), rnd(1.3, 2.2) + k * 0.6, rnd(-2.2, -1), rnd(0.7, 1), rnd(1.6, 2.3) + k * 0.8, rnd(2.4, 3.6), -1, 0, true); }
  /** big: 1 for a grenade. fuel: petrol went up, so there is far more flame and smoke. */
  boom(x: number, y: number, z: number, big: number, fuel: boolean) {
    const k = big * (fuel ? 1.3 : 1);
    for (let i = 0; i < 5; i++) this.puff(x + rnd(-0.4, 0.4) * k, y + rnd(0.2, 0.8), z + rnd(-0.4, 0.4) * k, rnd(-1, 1), rnd(1, 3), rnd(-1, 1), 1.6 * k, 7 * k, rnd(0.45, 0.7), 1.25); // the white-hot heart
    for (let i = 0, n = fuel ? 22 : 13; i < n; i++) { const a = i / n * 6.283 + rnd(-0.2, 0.2), v = rnd(4, 11) * k; this.puff(x, y + rnd(0, 0.5), z, Math.cos(a) * v, rnd(0.6, 5), Math.sin(a) * v, rnd(0.8, 1.4) * k, rnd(2.2, 3.4) * k, rnd(0.9, fuel ? 2 : 1.4), rnd(0.9, 1.25)); }
    for (let i = 0, n = fuel ? 14 : 6; i < n; i++) { const w = i * 0.045; this.puff(x + rnd(-0.6, 0.6) * k, y + 0.5, z + rnd(-0.6, 0.6) * k, rnd(-0.8, 0.8), rnd(3, 6.5) * Math.sqrt(k), rnd(-0.8, 0.8), rnd(0.9, 1.6) * k, rnd(1.1, 1.8) * k, rnd(1.8, fuel ? 4.2 : 2.6), fuel ? rnd(0.8, 1.2) : 0.5, w); } // the column
    this.waves.push({ x: flat(x), y: up(x, z), z, t: 0, dur: 0.42 * Math.sqrt(k), r: 11 * k, k: Math.min(1.4, k) }); if (this.waves.length > RINGS) this.waves.shift();
  }
  update(dt: number, cam: THREE.Camera) {
    let n = 0; const e = cam.matrixWorld.elements;
    this.puffs = this.puffs.filter(p => (p.t += dt) < p.life);
    for (const p of this.puffs) {
      if (p.t < 0) continue;
      const d = p.drift ? 1 : Math.exp(-dt * 3.4); p.vx = p.vx * d + 0.25 * dt; p.vz *= d; p.vy = p.vy * Math.exp(-dt * 1.7) + 0.9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt * Math.exp(-p.t * (p.drift ? 0.7 : 1.9));
      const i = n++ * 4; this.at[i] = p.x; this.at[i + 1] = Math.max(p.base + p.size * 0.28, p.y); this.at[i + 2] = p.z; this.at[i + 3] = p.size;
      this.look[i] = p.t / p.life; this.look[i + 1] = p.heat; this.look[i + 2] = p.seed; this.look[i + 3] = p.seed * 6.283 + p.spin * p.t;
    }
    this.geo.instanceCount = n; if (n) { this.geo.attributes.iAt.needsUpdate = this.geo.attributes.iLook.needsUpdate = true; this.mat.uniforms.uR.value.set(e[0], e[1], e[2]); this.mat.uniforms.uU.value.set(e[4], e[5], e[6]); }
    for (const w of this.waves) w.t += dt; this.waves = this.waves.filter(w => w.t < w.dur);
    this.rings.forEach((g, i) => { const w = this.waves[i]; g.scale.setScalar(w ? Math.max(0.01, waveAt(w)) : 0.001); if (w) g.position.set(w.x, w.y + 0.05, w.z); g.material.uniforms.uK.value = w ? 0.17 * w.k * (1 - w.t / w.dur) ** 1.4 : 0; });
  }
}
