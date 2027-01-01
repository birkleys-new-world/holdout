// What the weather looks like from the camera: rain, snow, lightning and lamps going out. Fog is drawn in post.ts, the ground in soil.ts.
import * as THREE from 'three';
import type { Sim } from '../sim/sim.ts';
import { opt } from '../settings.ts';
import { STOREY } from '../sim/levels.ts';
import { FOG } from '../sim/nights.ts';
import type { Fx } from './fx.ts';
import { SOIL, SoilMap } from './soil.ts';

const N = 1300, FLAKES = 1800, W = 46, D = 38, TOP = 11, ROOF = 2.8, FALL = 24, SNOWFALL = 1.5;
/** Metres you see in the faintest fog; in the thickest it is FOG.far. */
const HAZE = 40;
const wrap = (v: number, o: number, s: number) => o + ((v - o) % s + s) % s;
const toward = (v: number, t: number, step: number) => v + Math.max(-step, Math.min(step, t - v));
const WHITE = new THREE.Color(0.86, 0.89, 0.95);
/** How many drops and flakes, by the graphics quality. */
const share = () => opt('simple') ? 0.25 : opt('quality') === 'low' ? 0.5 : opt('quality') === 'medium' ? 0.75 : 1;

export class Weather {
  /** 0 to 1: how much of each is on screen. They follow the weather at the camera smoothly. storm: how overcast it is. */
  fog = 0; storm = 0; rain = 0; snow = 0; wind = 0; gust = 0; out = 0; /** Brightness of the lightning right now. */ flash = 0;
  /** Which way the wind blows, a unit vector on the map. */
  dx = 1; dz = 0;
  private boltT = 9; private far = 1; private fresh = true; private time = 0; private soil = new SoilMap();
  private lines: THREE.LineSegments; private at = new Float32Array(N * 3); private pos = new Float32Array(N * 6); private mat: THREE.LineBasicMaterial; private sim: Sim;
  private flakes: THREE.Points; private fat = new Float32Array(FLAKES * 3); private fpos = new Float32Array(FLAKES * 3); private seen = new Float32Array(FLAKES); private fmat: THREE.ShaderMaterial;
  constructor(sim: Sim, scene: THREE.Scene) {
    this.sim = sim; for (let i = 0; i < N; i++) this.at.set([Math.random() * W, Math.random() * TOP, Math.random() * D], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.LineBasicMaterial({ color: 0x9fb4c8, transparent: true, opacity: 0, depthWrite: false });
    this.lines = new THREE.LineSegments(g, this.mat); this.lines.frustumCulled = false; this.lines.renderOrder = 7; this.lines.visible = false; scene.add(this.lines);
    const size = new Float32Array(FLAKES); for (let i = 0; i < FLAKES; i++) { this.fat.set([Math.random() * W, Math.random() * TOP, Math.random() * D], i * 3); size[i] = 0.08 + Math.random() * Math.random() * 0.14; }
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.BufferAttribute(this.fpos, 3)); f.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); f.setAttribute('aSeen', new THREE.BufferAttribute(this.seen, 1));
    this.fmat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uS: { value: 800 }, uA: { value: 0 }, uC: { value: new THREE.Color() } },
      vertexShader: 'attribute float aSize, aSeen; uniform float uS; varying float vA; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); vA = aSeen; gl_PointSize = max(1.5, min(aSize * uS / -m.z, 40.)); gl_Position = aSeen <= 0. ? vec4(0., 0., 2., 1.) : projectionMatrix * m; }',
      fragmentShader: 'uniform float uA; uniform vec3 uC; varying float vA; void main(){ float a = smoothstep(1., .2, length(gl_PointCoord - .5) * 2.) * uA * vA; if (a < .01) discard; gl_FragColor = vec4(uC, a); }',
    });
    this.flakes = new THREE.Points(f, this.fmat); this.flakes.frustumCulled = false; this.flakes.renderOrder = 7; this.flakes.visible = false; scene.add(this.flakes);
  }
  /** Lamps on the grid: 1 lit, 0 dead. They stutter on the way. */
  get power() { return this.out <= 0 ? 1 : this.out >= 1 ? 0 : (1 - this.out) * (Math.random() < 0.35 ? 0.15 : 1); }
  /** Metres the fog lets you see. */
  get range() { return HAZE + (FOG.far - HAZE) * this.fog; }
  /** Thick enough that what lies beyond range is not drawn. */
  get blinding() { return this.fog > 0.2; }
  bolt(d: number) { this.boltT = 0; this.far = Math.max(0.45, 1 - d / 220); }
  /** x, z: the camera focus. day: how light it is, 0 to 1. jump: the camera teleported, so take the new weather at once. */
  update(dt: number, x: number, z: number, day: number, fx: Fx, jump: boolean, inside: boolean) {
    const { sim } = this, now = jump || this.fresh, step = now ? 9 : dt * 0.35, air = sim.air(x, z), storm = sim.force('storm'); this.fresh = false; this.time += dt;
    this.rain = toward(this.rain, air.rain, step); this.snow = toward(this.snow, air.snow, step);
    this.fog = toward(this.fog, air.fog * (1 - storm), step); // a storm night stays clear, so that its lightning shows everything
    this.wind = toward(this.wind, air.wind, step); this.gust = toward(this.gust, air.gust, now ? 9 : dt * 0.8);
    const k = now ? 1 : Math.min(1, dt * 0.6), ax = this.dx + (air.dx - this.dx) * k, az = this.dz + (air.dz - this.dz) * k, l = Math.hypot(ax, az);
    if (l > 1e-3) { this.dx = ax / l; this.dz = az / l; } else { this.dx = air.dx; this.dz = air.dz; }
    this.storm = Math.min(1, Math.max(this.rain * (0.55 + 0.55 * this.wind), this.snow * (0.45 + 0.3 * this.wind)));
    this.out = now ? sim.force('blackout') : toward(this.out, sim.force('blackout'), dt * 0.6);
    this.soil.update(sim, dt, x, z, now);
    // One strike: a flicker, then a longer glow that dies away.
    const t = this.boltT += dt; this.flash = this.far * (t < 0.07 ? 0.8 : t < 0.15 ? 0.3 : t < 0.9 ? (1 - (t - 0.15) / 0.75) ** 1.5 : 0);
    SOIL.uWet.value = (0.25 + 0.75 * day) * Math.max(0, 1 - this.flash * 1.25);
    this.lines.visible = this.rain > 0.02; if (this.lines.visible) this.pour(dt, x, z, fx, inside);
    this.flakes.visible = this.snow > 0.02; if (this.flakes.visible) this.drift(dt, x, z, day, fx.soft.mat.uniforms.uS.value, inside);
  }
  /** How high the rain and snow stop here: the ground, or the roof. */
  private roof(x: number, z: number) { return this.sim.indoors(x, z) ? ROOF + (this.sim.floors.tall(x, z) - 1) * STOREY : 0; }
  private pour(dt: number, x: number, z: number, fx: Fx, inside: boolean) {
    this.mat.opacity = Math.min(1, this.rain * 1.6) * 0.34 + this.flash * 0.3;
    const { at, pos, sim } = this, x0 = x - W / 2, z0 = z - D / 2 - 2, n = Math.round(N * this.rain * share()), blow = 1 + 9 * this.wind * (0.8 + 0.4 * this.gust), vx = this.dx * blow, vz = this.dz * blow, lx = vx / FALL * 0.55, lz = vz / FALL * 0.55;
    for (let i = 0; i < n; i++) {
      const a = i * 3, b = i * 6; let y = at[a + 1] - FALL * dt;
      const px = wrap(at[a] + vx * dt, x0, W), pz = wrap(at[a + 2] + vz * dt, z0, D), floor = this.roof(px, pz);
      if (y < floor) {
        if (!floor && i % 5 === 0) fx.soft.add(px, 0.04, pz, 0, 0.5, 0, 0.05, 0.16, 0x8fa0ae, 0.3 * this.rain, 0.4, 0, 0.5);
        y = TOP - Math.random() * 3; at[a] = x0 + Math.random() * W; at[a + 2] = z0 + Math.random() * D;
      } else { at[a] = px; at[a + 2] = pz; }
      at[a + 1] = y;
      // From inside you look down through the cut-away roof: leave out rain that would cross the room.
      const len = y > floor + 0.6 && !(inside && (floor || sim.indoors(at[a], at[a + 2] - y * 0.55))) ? 1 : 0;
      pos[b] = at[a]; pos[b + 1] = y; pos[b + 2] = at[a + 2]; pos[b + 3] = at[a] - lx * len; pos[b + 4] = y + 0.55 * len; pos[b + 5] = at[a + 2] - lz * len;
    }
    const g = this.lines.geometry; g.setDrawRange(0, n * 2); g.attributes.position.needsUpdate = true;
  }
  private drift(dt: number, x: number, z: number, day: number, scale: number, inside: boolean) {
    const u = this.fmat.uniforms; u.uS.value = scale; u.uA.value = Math.min(1, 0.35 + this.snow) * 0.85; (u.uC.value as THREE.Color).setRGB(0.3, 0.34, 0.42).lerp(WHITE, Math.max(day, this.flash));
    const { fat: at, fpos: pos, seen, sim } = this, x0 = x - W / 2, z0 = z - D / 2 - 2, n = Math.round(FLAKES * this.snow * share()), blow = 0.4 + 8 * this.wind * this.wind * (0.8 + 0.4 * this.gust), vx = this.dx * blow, vz = this.dz * blow, t = this.time, fall = SNOWFALL * (1 + this.wind);
    for (let i = 0; i < n; i++) {
      const a = i * 3; let y = at[a + 1] - fall * (0.7 + (i % 7) * 0.09) * dt;
      const px = wrap(at[a] + (vx + Math.sin(t * 1.7 + i) * 0.45) * dt, x0, W), pz = wrap(at[a + 2] + (vz + Math.cos(t * 1.3 + i * 2.3) * 0.45) * dt, z0, D), floor = this.roof(px, pz);
      if (y < floor) { y = TOP - Math.random() * 3; at[a] = x0 + Math.random() * W; at[a + 2] = z0 + Math.random() * D; } else { at[a] = px; at[a + 2] = pz; }
      at[a + 1] = y; pos[a] = at[a]; pos[a + 1] = y; pos[a + 2] = at[a + 2];
      seen[i] = y > floor + 0.05 && !(inside && (floor || sim.indoors(at[a], at[a + 2] - y * 0.55))) ? Math.min(1, (TOP - y) * 0.6) : 0;
    }
    const g = this.flakes.geometry; g.setDrawRange(0, n); g.attributes.position.needsUpdate = g.attributes.aSeen.needsUpdate = true;
  }
}
