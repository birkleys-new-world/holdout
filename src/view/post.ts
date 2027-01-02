// Render pipeline: scene -> line-of-sight darkness -> bloom -> tone mapping -> grain.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { opt } from '../settings.ts';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PLAYER, ROW_H, STRIDE } from '../sim/config.ts';
import type { Sim } from '../sim/sim.ts';
import { FLOOD } from '../sim/builds.ts';
import { BEAM } from './actors.ts';
import { waveAt, type Wave } from './blast.ts';
import { ATTACH } from '../sim/config.ts';
import { FOG } from '../sim/weather.ts';
import { flat } from '../sim/levels.ts';
import { cellAt, cellX, cellZ, type Door } from '../sim/structures.ts';

const EXT = 30; // half-width of the visibility map, metres
const MAXSEG = 9000;
const CLEAR = new THREE.Color(), P3 = new THREE.Vector3(), Q3 = new THREE.Vector3();

/** Draws what cannot be seen from one spot (the player's eyes, or a floodlight) by extruding every wall's centre line away from them on the GPU. */
class SightMask {
  rt: THREE.WebGLRenderTarget;
  private static target = (px: number) => new THREE.WebGLRenderTarget(px, px, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  scene = new THREE.Scene();
  cam = new THREE.Camera();
  mat: THREE.ShaderMaterial;
  rows: THREE.BufferAttribute; pos: THREE.BufferAttribute; geo = new THREE.BufferGeometry();
  private byCell = new Map<number, number[]>(); private n = 0; private at = { x: 1e9, z: 1e9 }; private doors: { d: Door; i: number }[] = [];
  sim: Sim;
  /** The walls in the picture have changed since it was last drawn; and where it was drawn from. */ dirty = true; private was = { x: NaN, z: NaN, row: 0 };
  size(px: number) { if (this.rt.width !== px) { this.rt.setSize(px, px); this.dirty = true; } }
  constructor(sim: Sim, px = 1024) {
    this.sim = sim; this.rt = SightMask.target(px);
    const ext = new Float32Array(MAXSEG * 4), index = new Uint32Array(MAXSEG * 6), geo = this.geo;
    for (let s = 0; s < MAXSEG; s++) { const i = s * 4; ext.set([0, 0, 1, 1], i); index.set([i, i + 1, i + 2, i + 1, i + 3, i + 2], s * 6); }
    this.pos = new THREE.BufferAttribute(new Float32Array(MAXSEG * 12), 3); this.rows = new THREE.BufferAttribute(new Float32Array(MAXSEG * 4), 1);
    geo.setAttribute('position', this.pos); geo.setAttribute('aExt', new THREE.BufferAttribute(ext, 1)); geo.setAttribute('aRows', this.rows);
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, depthTest: false, depthWrite: false,
      uniforms: { uP: { value: new THREE.Vector2() }, uRow: { value: 8 } },
      vertexShader: `attribute float aExt, aRows; uniform vec2 uP; uniform float uRow;
        void main(){ vec2 p = position.xz - uP; if (aExt > .5) p += normalize(p) * 90.;
          gl_Position = vec4(p / ${EXT.toFixed(1)}, 0., 1.); if (mod(floor(aRows / uRow), 2.) < .5) gl_Position = vec4(0.,0.,2.,1.); }`,
      fragmentShader: 'void main(){ gl_FragColor = vec4(0.,0.,0.,1.); }',
    });
    const m = new THREE.Mesh(this.geo, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  bits(cell: number) { let r = 0; this.sim.st.cells.get(cell)!.forEach((b, i) => { if (b) r |= 1 << i; }); return r; }
  private seg(ax: number, az: number, bx: number, bz: number, r: number) {
    if (this.n >= MAXSEG) return -1;
    const i = this.n++ * 4; for (let k = 0; k < 4; k++) { this.pos.setXYZ(i + k, k % 2 ? bx : ax, 0, k % 2 ? bz : az); this.rows.setX(i + k, r); }
    return i;
  }
  /** Collect the walls around the player. Redone every few metres. */
  private gather(x: number, z: number) {
    const st = this.sim.st, c = cellAt(x, z), R = (EXT + 7) * 2; this.at = { x, z }; this.dirty = true; this.n = 0; this.byCell.clear(); this.doors = [];
    const cx = c % STRIDE, cz = Math.floor(c / STRIDE);
    for (let b = cz - R; b <= cz + R; b++) for (let a = cx - R; a <= cx + R; a++) {
      const cell = b * STRIDE + a, col = st.cells.get(cell), bl = col?.find(Boolean); if (!bl) continue;
      const r = this.bits(cell), u = cellX(cell), v = cellZ(cell), list: number[] = [];
      if (bl.axis !== 'z') list.push(this.seg(u - 0.26, v, u + 0.26, v, r));
      if (bl.axis !== 'x') list.push(this.seg(u, v - 0.26, u, v + 0.26, r));
      this.byCell.set(cell, list);
    }
    for (const b of this.sim.builds.list.values()) if (b.kind === 'sandbag') this.seg(b.x - (b.turn ? 0 : 0.75), b.z - (b.turn ? 0.75 : 0), b.x + (b.turn ? 0 : 0.75), b.z + (b.turn ? 0.75 : 0), 3);
    for (const d of st.doors) if (d.alive && Math.abs(d.hx - x) < EXT + 7 && Math.abs(d.hz - z) < EXT + 7) { const i = this.seg(0, 0, 0, 0, 0); if (i >= 0) this.doors.push({ d, i }); }
    this.geo.setDrawRange(0, this.n * 6);
  }
  private bags = 0;
  /** Raise when a wall is mended, to have the walls collected afresh. */
  fixes = 0;
  touch(cell: number) { const l = this.byCell.get(cell); if (!l) return; const r = this.bits(cell); this.dirty = true; for (const i of l) if (i >= 0) for (let k = 0; k < 4; k++) this.rows.setX(i + k, r); }
  render(r: THREE.WebGLRenderer, x: number, z: number, eye: number) {
    let bags = this.fixes; for (const b of this.sim.builds.list.values()) if (b.kind === 'sandbag') bags += b.id * 7 + 1; if (bags !== this.bags) { this.bags = bags; this.at.x = 1e9; }
    if (Math.abs(x - this.at.x) > 5 || Math.abs(z - this.at.z) > 5) this.gather(x, z);
    for (const { d, i } of this.doors) {
      const yaw = this.sim.st.doorYaw(d), l = d.cells.length * 0.5, ex = d.hx + Math.cos(yaw) * l, ez = d.hz - Math.sin(yaw) * l;
      const full = d.alive && !(d.roll && d.open > 0.5) ? 15 : 0, P = this.pos;
      if (P.getX(i) === Math.fround(d.hx) && P.getZ(i) === Math.fround(d.hz) && P.getX(i + 1) === Math.fround(ex) && P.getZ(i + 1) === Math.fround(ez) && this.rows.getX(i) === full) continue;
      this.dirty = true; for (let k = 0; k < 4; k++) { P.setXYZ(i + k, k % 2 ? ex : d.hx, 0, k % 2 ? ez : d.hz); this.rows.setX(i + k, full); }
    }
    // The same walls from the same spot and height give the same picture: keep it.
    const row = 2 ** Math.floor(eye / ROW_H); if (!this.dirty && x === this.was.x && z === this.was.z && row === this.was.row) return;
    this.was.x = x; this.was.z = z; this.was.row = row;
    if (this.dirty && this.n) for (const [a, k] of [[this.pos, 12], [this.rows, 4]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * k); a.needsUpdate = true; }
    this.dirty = false;
    this.mat.uniforms.uP.value.set(x, z);
    this.mat.uniforms.uRow.value = row;
    const old = r.getClearColor(CLEAR), oa = r.getClearAlpha();
    r.setRenderTarget(this.rt); r.setClearColor(0xffffff, 1); r.clear(); r.render(this.scene, this.cam);
    r.setRenderTarget(null); r.setClearColor(old, oa);
  }
}

const quad = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

export class Pipeline {
  renderer: THREE.WebGLRenderer;
  target: THREE.WebGLRenderTarget;
  composer: EffectComposer;
  sight: ShaderPass; grain: ShaderPass; bloom: UnrealBloomPass; mask: SightMask;
  /** What each floodlight can reach. Lamps stand still, so these are redrawn in turn, one a frame. */
  private lampMasks: SightMask[]; private lampAt: THREE.Vector3[]; private turn = 0; private simple = false;
  constructor(canvas: HTMLCanvasElement, sim: Sim) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.localClippingEnabled = true; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.25;
    r.info.autoReset = false; // counted over the whole frame, every pass
    this.mask = new SightMask(sim); this.lampMasks = [0, 1, 2, 3].map(() => new SightMask(sim, 512)); this.lampAt = this.lampMasks.map(() => new THREE.Vector3(1e9, 0, 0));
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
    this.sight = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, tScene: { value: null }, tDepth: { value: null }, tMask: { value: null }, uInv: { value: new THREE.Matrix4() },
        uP: { value: new THREE.Vector2() }, uBase: { value: 0 }, uFrom: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, uBeam: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uSpot: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, uFlood: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, ...Object.fromEntries(this.lampMasks.map((m, i) => [`tLamp${i}`, { value: m.rt.texture }])), uPx: { value: new THREE.Vector2() }, uFog: { value: 0 }, uHide: { value: 0 }, uNear: { value: FOG.near }, uFar: { value: FOG.far }, uTime: { value: 0 }, uReveal: { value: 0 }, uDay: { value: 1 }, uWide: { value: 1 }, uLit: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
      },
      vertexShader: quad,
      fragmentShader: `
        uniform sampler2D tScene, tDepth, tMask, tLamp0, tLamp1, tLamp2, tLamp3; uniform mat4 uInv; uniform vec2 uP, uPx; uniform vec3 uFrom[4]; uniform vec4 uBeam[4]; uniform vec3 uSpot[4]; uniform vec4 uFlood[4]; uniform float uBase, uReveal, uDay, uWide, uFog, uHide, uNear, uFar, uTime; uniform vec3 uLit[8]; varying vec2 vUv;
        float m(vec2 p){ return texture2D(tMask, clamp(p, .0, 1.)).r; }
        // How well a floodlight shows this spot: inside its cone, and no wall between the lamp and here.
        float lamp(sampler2D t, vec3 from, vec4 dir, vec3 w){
          vec3 b = w - from; float l = length(b);
          float k = max(1. - smoothstep(.8, 1.6, length(b.xz)), smoothstep(${Math.cos(FLOOD.angle).toFixed(4)}, ${Math.cos(FLOOD.angle * 0.84).toFixed(4)}, dot(b / l, dir.xyz)) * (1. - smoothstep(${(FLOOD.range * 0.65).toFixed(1)}, ${(FLOOD.range * 0.95).toFixed(1)}, l)));
          vec2 q = clamp(b.xz / ${(EXT * 2).toFixed(1)} + .5, 0., 1.);
        #ifdef SIMPLE
          return k * texture2D(t, q).r;
        #else
          vec2 s = vec2(.0035, 0.);
          return k * (texture2D(t, q).r * 2. + texture2D(t, q + s.xy).r + texture2D(t, q - s.xy).r + texture2D(t, q + s.yx).r + texture2D(t, q - s.yx).r) / 6.;
        #endif
        }
        #ifndef SIMPLE
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1.)), f.x), f.y); }
        #endif
        void main(){
          vec3 c = texture2D(tScene, vUv).rgb;
          float d = texture2D(tDepth, vUv).r;
          vec4 w = uInv * vec4(vec3(vUv, d) * 2. - 1., 1.); w /= w.w;
          vec2 rel = w.xz - uP; float dist = length(rel);
          vec2 q = rel / ${(EXT * 2).toFixed(1)} + .5;
        #ifdef SIMPLE
          float v = m(q); // the middle tap alone: the full blur counts it too, so nothing shows here that it hides outright
        #else
          float s = (.05 + dist * .006) / ${(EXT * 2).toFixed(1)};
          float v = (m(q) * 2. + m(q+vec2(s,0.)) + m(q-vec2(s,0.)) + m(q+vec2(0.,s)) + m(q-vec2(0.,s)) + m(q+vec2(s,s)*.7) + m(q-vec2(s,s)*.7) + m(q+vec2(s,-s)*.7) + m(q-vec2(s,-s)*.7)) / 10.;
        #endif
          // At night you see what the flashlights reach, and just enough around your feet to know where you are.
          float cone = .75 * (1. - smoothstep(.9, 2.1, dist));
          for (int i = 0; i < 4; i++) if (uBeam[i].w > .5) { vec3 b = w.xyz - uFrom[i]; float l = length(b);
            float R = uBeam[i].w; vec2 e = R > 40. ? vec2(${Math.cos(ATTACH.gunlight.angle).toFixed(4)}, ${Math.cos(ATTACH.gunlight.angle * 0.84).toFixed(4)}) : vec2(${Math.cos(BEAM.angle).toFixed(4)}, ${Math.cos(BEAM.angle * 0.84).toFixed(4)});
            cone = max(cone, smoothstep(e.x, e.y, dot(b / l, uBeam[i].xyz)) * (1. - smoothstep(R * .7, R * .95, l))); }
          float beam = cone; if (uHide > 0.) cone *= 1. - uHide * smoothstep(uNear, uFar, dist);
          cone = max(cone, uWide); // daylight and lamplight: only walls limit what you see
          for (int i = 0; i < 8; i++) if (uLit[i].z > 0.) cone = max(cone, 1. - smoothstep(uLit[i].z * .7, uLit[i].z, distance(w.xz, uLit[i].xy)));
          if (uHide > 0.) cone *= 1. - uHide * smoothstep(uNear, uFar * 1.3, dist); // fog hides even what is lit
          float seen = v * beam; v = max(v * cone, uReveal);
          // Floodlights show what they light wherever you are looking, even through your own walls.
          ${[0, 1, 2, 3].map(i => `if (uFlood[${i}].w > .5) v = max(v, lamp(tLamp${i}, uSpot[${i}], uFlood[${i}], w.xyz) * (1. - uHide * smoothstep(uNear, uFar * 1.3, distance(w.xyz, uSpot[${i}]))));`).join('\n          ')}
          v = max(v, smoothstep(2.42, 2.62, w.y - uBase) * .8); // rooftops and branches are scenery, not secrets
          float g = dot(c, vec3(.3, .55, .15));
          vec3 hidden = mix(vec3(g), c, .25 + .3 * uDay) * mix(vec3(.19, .23, .31), vec3(.62, .64, .68), uDay);
        #ifdef NOSHADOW
          // Without shadows lamps shine through walls, so at night the unseen is held dark.
          hidden = min(hidden, mix(vec3(.007, .0085, .011), vec3(8.), smoothstep(.1, .6, uDay)));
        #endif
          hidden = mix(hidden, c * .75, smoothstep(.3, .7, c.r - c.g * .35 - c.b * 1.6)); // a fire glows wherever you look
          vec3 col = mix(hidden, c * 1.3, v);
          if (uFog > .001) { // drifting banks that thicken with distance and glow where a beam runs through them
        #ifdef SIMPLE
            float n = .65; // no drifting banks: a little thicker than their average
        #else
            float n = n2(w.xz * .16 + uTime * vec2(.11, .05)) * .6 + n2(w.xz * .43 - uTime * vec2(.07, .13)) * .4;
        #endif
            float thick = uFog * (.12 + .78 * smoothstep(1.5, uFar * 1.15, dist)) * (.55 + .6 * n);
            vec3 air = mix(vec3(.026, .032, .04), vec3(.42, .45, .47), uDay) * (.7 + .6 * n) + vec3(.13, .122, .1) * seen * seen * exp(-dist * .13) * (.35 + 1.1 * n) * (1. - uDay);
            col = mix(col, air, clamp(thick, 0., .94));
          }
          gl_FragColor = vec4(col, 1.);
        }`,
    });
    this.composer.addPass(this.sight);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.55, 1.1);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grain = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uPain: { value: 0 }, uLow: { value: 0 }, uDizzy: { value: 0 }, uClose: { value: 0 }, uTime: { value: 0 }, uGlare: { value: 0 }, uGrain: { value: 1 }, uAsp: { value: 1.8 }, uWave: { value: Array.from({ length: 3 }, () => new THREE.Vector4()) } },
      vertexShader: quad,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uT, uPain, uLow, uDizzy, uClose, uTime, uGlare, uGrain, uAsp; uniform vec4 uWave[3]; varying vec2 vUv;
        #ifdef SIMPLE
        #define TAPS 6
        #else
        #define TAPS 18
        #endif
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uT) * 43758.5453); }
        void main(){ vec2 e = vUv - .5; float r = dot(e, e);
          vec2 uv = vUv;
          for (int i = 0; i < 3; i++) if (uWave[i].w > .001) { // a shockwave bends what you see through it
            vec2 b = (vUv - uWave[i].xy) * vec2(uAsp, 1.12); float l = length(b), k = (l - uWave[i].z) / .045;
            uv -= b / max(l, .001) * vec2(1. / uAsp, 1.) * exp(-k * k) * uWave[i].w;
          }
          vec3 c = texture2D(tDiffuse, uv).rgb;
          if (uDizzy > .01) { // out of focus and seeing double, worst at the edges, in slow waves
            vec2 o = vec2(cos(uTime * .9), sin(uTime * .7) * .6) * uDizzy * (.006 + r * .02); float w = uDizzy * (.0045 + r * .02);
            c *= .6; float n = .6;
            for (int i = 0; i < TAPS; i++) { // a soft disc, taken half from each of the two images
              float k = float(i), a = k * 2.39996, q = sqrt((k + .5) / float(TAPS)); vec2 s = vec2(cos(a), sin(a) * 1.7) * q * w + (mod(k, 2.) < .5 ? o : -o);
              c += texture2D(tDiffuse, uv + s).rgb; n += 1.;
            }
            c /= n;
          }
          if (uClose > .01) c *= mix(1., 1. - smoothstep(mix(.62, .1, uClose), mix(.95, .46, uClose), length(e * vec2(1.05, 1.25))), min(1., uClose * 1.6) * .97); // the dark closing in
          float g = dot(c, vec3(.33)); c = mix(c, vec3(g), uLow * .65);
          c += vec3(.2, .14, .08) * uGlare * (1. - r);
          c *= 1. - r * .75;
        #ifndef SIMPLE
          c += (h(vUv * 900.) - .5) * .028 * uGrain;
        #endif
          c = mix(c, vec3(.34, .02, .01), clamp((uPain * .7 + uLow * .3) * smoothstep(.1, .5, r), 0., .6));
          gl_FragColor = vec4(c, 1.); }`,
    });
    this.composer.addPass(this.grain);
    canvas.addEventListener('webglcontextrestored', () => { for (const m of [this.mask, ...this.lampMasks]) m.dirty = true; });
  }
  /** A wall block broke, or one was mended. */
  wallBroke(cell: number) { this.mask.touch(cell); for (const m of this.lampMasks) m.touch(cell); }
  wallMended() { this.mask.fixes++; for (const m of this.lampMasks) m.fixes++; }
  /** Shockwaves on the ground, newest last, and how dazzled you are. */
  shock(waves: Wave[], glare: number, cam: THREE.PerspectiveCamera) {
    const u = this.grain.uniforms, p = P3, q = Q3; u.uGlare.value = glare; u.uAsp.value = cam.aspect;
    for (let i = 0; i < 3; i++) {
      const w = waves[waves.length - 1 - i], o = u.uWave.value[i] as THREE.Vector4; if (!w) { o.w = 0; continue; }
      p.set(w.x, w.y + 0.5, w.z).project(cam); q.set(w.x + waveAt(w), w.y + 0.5, w.z).project(cam); o.set(p.x / 2 + 0.5, p.y / 2 + 0.5, Math.abs(q.x - p.x) / 2 * cam.aspect, p.z < 1 ? 0.034 * w.k * (1 - w.t / w.dur) : 0);
    }
  }
  /** Take up the graphics settings. Call resize after. */
  quality() {
    const n = opt('smooth') ? 4 : 0; if (this.target.samples !== n) { this.target.samples = n; this.target.dispose(); }
    this.bloom.enabled = opt('glow'); this.renderer.toneMappingExposure = 1.25 * opt('bright') / 100; this.grain.uniforms.uGrain.value = opt('grain') / 100;
    this.simple = opt('simple'); this.mask.size(this.simple ? 512 : 1024); for (const m of this.lampMasks) m.size(this.simple ? 256 : 512);
    const defines: Record<string, string> = { ...(this.simple ? { SIMPLE: '' } : {}), ...(opt('shadows') === 'off' ? { NOSHADOW: '' } : {}) };
    for (const m of [this.sight.material, this.grain.material]) if (Object.keys(m.defines ?? {}).join() !== Object.keys(defines).join()) { m.defines = { ...defines }; m.needsUpdate = true; }
  }
  resize(w: number, h: number) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, opt('simple') ? 1 : 1.5) * opt('sharp') / 100);
    this.renderer.setSize(w, h, false);
    const pr = this.renderer.getPixelRatio();
    this.target.setSize(w * pr, h * pr); this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
  }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, p: { x: number; z: number; eye: number; base: number }, reveal: number, day: number, wide: number, lit: THREE.Vector3[], beams: { from: THREE.Vector3; dir: THREE.Vector4 }[], floods: { from: THREE.Vector3; dir: THREE.Vector4; off?: number }[], fog = 0, /** metres the fog lets you see */ far = FOG.far, time = 0) {
    const r = this.renderer;
    r.info.reset(); this.mask.render(r, p.x, p.z, p.eye);
    // One lamp a frame at most; on simple effects each comes round half as often.
    this.turn = (this.turn + 1) % (this.simple ? 8 : 4);
    floods.forEach((f, i) => { if (f.dir.w > 0 && (i === this.turn || (this.simple ? this.lampAt[i].distanceToSquared(f.from) > 0.01 : !this.lampAt[i].equals(f.from)))) { this.lampAt[i].copy(f.from); this.lampMasks[i].render(r, f.from.x + (f.off ?? 0), f.from.z, FLOOD.sight); } });
    r.setRenderTarget(this.target); r.clear(); r.render(scene, cam); r.setRenderTarget(null);
    const u = this.sight.uniforms;
    u.tScene.value = this.target.texture; u.tDepth.value = this.target.depthTexture; u.tMask.value = this.mask.rt.texture;
    u.uInv.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse);
    u.uP.value.set(flat(p.x), p.z); u.uBase.value = p.base; for (let i = 0; i < 4; i++) { const b = beams[i]; if (b) { u.uFrom.value[i].copy(b.from); u.uBeam.value[i].copy(b.dir); } else u.uBeam.value[i].w = 0; u.uSpot.value[i].copy(floods[i].from); u.uFlood.value[i].copy(floods[i].dir); } u.uReveal.value = reveal; u.uDay.value = day; u.uWide.value = wide; u.uFog.value = fog; const h = Math.min(1, fog * 4); u.uHide.value = h * h * (3 - 2 * h); u.uFar.value = far; u.uNear.value = far * FOG.near / FOG.far; u.uTime.value = time; u.uLit.value = lit;
    this.composer.render();
  }
}
