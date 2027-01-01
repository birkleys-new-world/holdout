// The camp lobby: a burning barrel at dusk in a ruined town, your survivor at low ready in the foreground, the squad around the fire.
import * as THREE from 'three';
import { DEFAULT_LOOK, sanitizeLook, type Look } from '../sim/cosmetics.ts';
import { jointWorld, P, Pose, setJoint, setRoot, STAND } from '../sim/rig.ts';
import { Rng } from '../sim/rng.ts';
import { HOLDS, onFore, onGrip } from './hold.ts';
import { Figure } from './people.ts';
import { grasp, reach, stand } from './limbs.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { carGeo } from './cars.ts';
import { opt } from '../settings.ts';
import { boxGeo, gunModels, propGeo, radioGeo, rockGeo, tentGeo, treeGeo, type GunModel } from './models.ts';

const V = new THREE.Vector3();
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const QL = new THREE.Quaternion(), QR = new THREE.Quaternion();
/** One posed figure wearing a look. */
export class Soldier {
  group = new THREE.Group(); pose = new Pose(); guns: Record<string, GunModel>; gun = 'carbine'; phase: number;
  fig = new Figure(); private rh = new THREE.Vector3(); private lh = new THREE.Vector3();
  constructor(mat: THREE.Material, gunMat: THREE.Material, phase = 0) {
    this.phase = phase;
    this.group.add(this.fig.group); this.guns = gunModels(gunMat); for (const a of [this.guns.carbine.att.reddot, this.guns.carbine.att.gunlight]) a!.visible = true;
    for (const k in this.guns) { this.guns[k].root.visible = false; this.group.add(this.guns[k].root); }
  }
  wear(look: Look) {
    this.fig.wear(look);
    this.gun = this.guns[look.primary] && HOLDS[look.primary] ? look.primary : 'carbine';
    for (const k in this.guns) this.guns[k].root.visible = k === this.gun;
  }
  /** Idle at low ready: breathing, a slow weight shift, the odd glance around. */
  update(t: number) {
    const p = this.pose, b = Math.sin(t * 1.6 + this.phase), sway = Math.sin(t * 0.37 + this.phase * 2), look = Math.sin(t * 0.23 + this.phase) * 0.35 + Math.sin(t * 0.71) * 0.06;
    setRoot(p, sway * 0.015, STAND - 0.015 + b * 0.003, 0, 0, 0, sway * 0.02);
    setJoint(p, P.thighL, -0.05, 0, 0.09 - sway * 0.02, 1); setJoint(p, P.shinL, 0.1, 0, -0.07 + sway * 0.02, 1);
    setJoint(p, P.thighR, 0.03, 0, -0.08 - sway * 0.02, 1); setJoint(p, P.shinR, 0.06, 0, 0.06 + sway * 0.02, 1);
    setJoint(p, P.chest, 0.06 + b * 0.012, 0.18, -sway * 0.02, 1);
    setJoint(p, P.head, -0.04 + b * 0.008, look - 0.12, 0.02, 1);
    const r = this.guns[this.gun].root;
    r.position.set(-0.02 + sway * 0.006, 1.12 + b * 0.006, 0.24);
    r.rotation.set(0.55 + b * 0.01, 0.75, 0.35, 'YXZ');
    r.updateMatrix();
    onGrip(HOLDS[this.gun], r.position, r.quaternion, this.rh, QR); onFore(HOLDS[this.gun], null, r.position, r.quaternion, this.lh, QL);
    setJoint(p, P.uarmR, 0, 0, 0, 1); setJoint(p, P.farmR, 0, 0, 0, 1); setJoint(p, P.uarmL, 0, 0, 0, 1); setJoint(p, P.farmL, 0, 0, 0, 1);
    reach(p, P.uarmR, P.farmR, this.rh, V.set(-1, -0.3, -0.6).normalize().clone());
    reach(p, P.uarmL, P.farmL, this.lh, V.set(0.8, -1, -0.1).normalize().clone());
    const e = this.fig.ends.follow(p); grasp(p, e, false, QR); grasp(p, e, true, QL);
    stand(p, e, true, 0.125, 0.05, 0.3); stand(p, e, false, -0.12, -0.05, -0.35); this.fig.set(p);
  }
}

export interface Mate { id: number; name: string; look: unknown; rdy: boolean }
export class Camp {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
  me: Soldier; mates = new Map<number, { s: Soldier; tag: HTMLDivElement; key: string }>();
  private mat = vmat({ roughness: 0.85 }); private gunMat = vmat({ roughness: 0.45, metalness: 0.4 });
  private fire: THREE.PointLight; private cast: (THREE.DirectionalLight | THREE.SpotLight)[] = []; private held = 0; private gone = false; private flames: THREE.Mesh[] = []; private embers: THREE.Points; private emberV: Float32Array;
  /** 0: head to toe, 1: the face. The mouse wheel sets where it is going. */ near = 0; private close = 0;
  private yaw = -0.3; private spin = 0; private t = 0; private tags: HTMLElement; private firePos = new THREE.Vector3(-0.35, 0, -4.2);
  constructor(canvas: HTMLCanvasElement, tags: HTMLElement, dragArea: HTMLElement) {
    this.tags = tags;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: opt('smooth'), powerPreference: 'high-performance' }); // smooth edges: as set when the page loaded
    r.info.autoReset = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15; r.outputColorSpace = THREE.SRGBColorSpace;
    this.build();
    this.me = new Soldier(this.mat, this.gunMat); this.me.group.position.set(0, 0, 0); this.scene.add(this.me.group);
    this.fire = new THREE.PointLight(0xff8a3a, 22, 0, 1.6); this.fire.position.copy(this.firePos).setY(1.3); this.fire.castShadow = true; this.fire.shadow.mapSize.set(512, 512); this.fire.shadow.bias = -0.002; this.scene.add(this.fire);
    const n = 60, pos = new Float32Array(n * 3); this.emberV = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos.set([this.firePos.x, 1 + Math.random() * 3, this.firePos.z], i * 3); this.emberV[i] = 0.4 + Math.random() * 0.8; }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffa040, size: 0.04, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })); this.scene.add(this.embers);
    // drag empty space to turn your survivor around
    let drag: number | null = null;
    dragArea.addEventListener('pointerdown', e => { if (e.target === dragArea && document.body.classList.contains('lobby')) { drag = e.clientX; this.spin = 0; } });
    addEventListener('pointermove', e => { if (drag === null) return; const d = (e.clientX - drag) * 0.01; drag = e.clientX; this.yaw += d; this.spin = d; });
    addEventListener('pointerup', () => { drag = null; });
    dragArea.addEventListener('wheel', e => { if (e.target === dragArea && document.body.classList.contains('lobby')) this.near = clamp(this.near - e.deltaY * 0.0012, 0, 1); }, { passive: true });
    this.wear(DEFAULT_LOOK); this.quality();
  }
  /** Follow the graphics settings. High is the camp as it has always looked. */
  quality() {
    if (this.gone) return; const s = opt('shadows');
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, opt('simple') ? 1 : 1.5) * Math.min(100, opt('sharp')) / 100);
    for (const l of [...this.cast, this.fire]) {
      const sh = l.shadow as THREE.LightShadow, n = l === this.fire || s === 'low' ? 512 : 1024; l.castShadow = s !== 'off' && (l !== this.fire || s !== 'low'); // the fire's shadows are drawn six ways
      if (!l.castShadow || sh.mapSize.x !== n) { sh.mapSize.set(n, n); sh.map?.dispose(); sh.map = null; }
    }
    this.embers.visible = !opt('simple');
  }
  /** The match has begun and the camp is never drawn again: give its graphics memory back. */
  dispose() { if (this.gone) return; this.gone = true; const r = this.renderer; r.dispose(); r.forceContextLoss(); r.domElement.width = r.domElement.height = 1; }
  wear(look: unknown) { this.me.wear(sanitizeLook(look)); }
  /** Everyone else in the lobby, around the fire. */
  squad(list: Mate[], you: number) {
    const others = list.filter(m => m.id !== you).slice(0, 7), seen = new Set<number>();
    others.forEach((m, i) => {
      let v = this.mates.get(m.id);
      if (!v) { const s = new Soldier(this.mat, this.gunMat, m.id * 1.7), tag = document.createElement('div'); this.scene.add(s.group); this.tags.append(tag); v = { s, tag, key: '' }; this.mates.set(m.id, v); }
      const key = JSON.stringify(m.look); if (key !== v.key) { v.key = key; v.s.wear(sanitizeLook(m.look)); }
      const a = [-1.1, 1.1, -2.0, 2.0, -0.4, 0.4, -2.7][i], R = 1.2; // around the back of the fire, open towards the camera
      v.s.group.position.set(this.firePos.x + Math.sin(a) * R, 0, this.firePos.z - Math.cos(a) * R * 0.9);
      v.s.group.rotation.y = Math.atan2(this.firePos.x - v.s.group.position.x, this.firePos.z - v.s.group.position.z) * 0.5 + 0.35;
      v.tag.textContent = m.name; v.tag.className = m.rdy ? 'rdy' : ''; seen.add(m.id);
    });
    for (const [id, v] of this.mates) if (!seen.has(id)) { this.scene.remove(v.s.group); v.tag.remove(); this.mates.delete(id); }
  }
  frame(dt: number) {
    if (this.gone) return;
    if (opt('simple')) { if ((this.held += dt) < 1 / 31) return; dt = this.held; this.held = 0; } // 30 a second is plenty for a camp fire
    const c = this.renderer.domElement, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.floor(w * this.renderer.getPixelRatio()) || c.height !== Math.floor(h * this.renderer.getPixelRatio())) { this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
    this.t += dt; const t = this.t;
    this.yaw += this.spin; this.spin *= Math.pow(0.02, dt);
    this.me.group.rotation.y = this.yaw; this.me.update(t);
    for (const v of this.mates.values()) v.s.update(t);
    // narrow screens: survivor in the middle, pulled back so the bottom sheet does not cover him
    // wide screens: the survivor stands in the gap between the menu (left) and the locker (right)
    const narrow = w < h * 1.1, tx = narrow ? 0 : -0.5 * Math.min(1.2, w / h / 1.6);
    this.cam.position.set(tx - 0.7 + Math.sin(t * 0.11) * 0.08, narrow ? 1.7 : 1.3, narrow ? 6.2 : 5.0);
    this.close += (this.near - this.close) * Math.min(1, dt * 7); const n = this.close, side = narrow ? 0 : -0.5 * (1 - n * 0.72) * Math.min(1.2, w / h / 1.6);
    this.cam.position.lerp(V.set(side - 0.1, 1.66, 1.75), n); this.cam.lookAt(tx + (side - tx) * n, (narrow ? 0.6 : 0.95) + n * ((narrow ? 1.5 : 1.6) - (narrow ? 0.6 : 0.95)), -0.4 * (1 - n));
    const fl = 0.75 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.1 + Math.random() * 0.06;
    this.fire.intensity = 22 * fl;
    this.flames.forEach((f, i) => { const s = 0.75 + Math.sin(t * (9 + i * 2.3) + i) * 0.25 + Math.random() * 0.1; f.scale.set(1, s, 1); f.rotation.y = t * (1 + i * 0.4); });
    const p = this.embers.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + this.emberV[i] * dt;
      if (y > 4.5) { y = 1; p.setX(i, this.firePos.x + (Math.random() - 0.5) * 0.3); p.setZ(i, this.firePos.z + (Math.random() - 0.5) * 0.3); }
      p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t * 2 + i) * 0.004);
    }
    p.needsUpdate = true;
    this.renderer.info.reset(); this.renderer.render(this.scene, this.cam);
    for (const v of this.mates.values()) {
      V.set(0, 2.05, 0).applyMatrix4(v.s.group.matrixWorld).project(this.cam);
      v.tag.style.transform = `translate(${(V.x * 0.5 + 0.5) * w}px, ${(-V.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
    }
  }

  private build() {
    const sc = this.scene, add = (g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, s = 1, m: THREE.Material = this.mat, rx = 0, rz = 0) => { const o = mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.setScalar(s); sc.add(o); return o; };
    // sky: dusk gradient with a low sun behind the ruins
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256; const g = cv.getContext('2d')!, gr = g.createLinearGradient(0, 0, 0, 256);
    for (const [s, c] of [[0, '#120e1c'], [0.35, '#2a1c2e'], [0.6, '#5a2c2e'], [0.78, '#a2502c'], [0.86, '#c8743a'], [1, '#3a2a22']] as [number, string][]) gr.addColorStop(s, c);
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256); const sky = new THREE.CanvasTexture(cv); sky.colorSpace = THREE.SRGBColorSpace; sc.background = sky;
    sc.fog = new THREE.Fog(0x3a2428, 9, 34);
    sc.add(new THREE.HemisphereLight(0x8a7aa0, 0x2a2018, 0.9));
    const sun = new THREE.DirectionalLight(0xff9a5a, 1.6); sun.position.set(5, 3.2, -9); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); this.cast.push(sun); Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); sc.add(sun);
    const key = new THREE.SpotLight(0xffe2c4, 30, 14, 0.5, 0.6, 1.4); key.position.set(2.2, 3.2, 3.6); key.target.position.set(0, 1.1, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); this.cast.push(key); sc.add(key, key.target);
    const rim = new THREE.DirectionalLight(0x8a9cff, 0.9); rim.position.set(-4, 2.5, -3); sc.add(rim);
    // ground: churned mud with tyre ruts
    const gg = new THREE.PlaneGeometry(90, 90, 90, 90).toNonIndexed(); gg.rotateX(-Math.PI / 2);
    const gp = gg.attributes.position, gc = new Float32Array(gp.count * 3), rr = new Rng(3), base = new THREE.Color(0x3d3228), tint = new THREE.Color();
    for (let i = 0; i < gp.count; i += 3) { const k = rr.range(0.75, 1.15); tint.copy(base).multiplyScalar(k); if (rr.next() < 0.15) tint.lerp(new THREE.Color(0x3c4026), 0.5); for (let j = 0; j < 3; j++) gc.set([tint.r, tint.g, tint.b], (i + j) * 3); }
    for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), z = gp.getZ(i); gp.setY(i, Math.sin(x * 1.7) * Math.cos(z * 1.3) * 0.03 + (Math.hypot(x, z) > 8 ? Math.sin(x * 0.4 + z * 0.3) * 0.25 : 0)); }
    gg.setAttribute('color', new THREE.BufferAttribute(gc, 3)); gg.computeVertexNormals(); const ground = mesh(gg, vmat({ roughness: 1 })); ground.castShadow = false; sc.add(ground);
    // the burn barrel
    const f = this.firePos; add(propGeo.barrel(), f.x, 0.43, f.z, 0, 1.05, vmat({ roughness: 0.9, color: 0x8a6a5a }));
    const flameMat = (c: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < 4; i++) { const fl = new THREE.Mesh(new THREE.ConeGeometry(0.2 - i * 0.04, 0.5 - i * 0.06, 7).translate(0, 0.25 - i * 0.03, 0), flameMat([0xd2401a, 0xff7a22, 0xffb040, 0xffe08a][i])); fl.position.set(f.x + Math.sin(i * 2) * 0.06, 0.9, f.z + Math.cos(i * 2) * 0.06); sc.add(fl); this.flames.push(fl); }
    // camp: tent, sandbags, crates, a radio table
    add(tentGeo(true), 3.4, 0, -6.2, -0.5); add(tentGeo(false), -4.6, 0, -4.2, 0.9);
    const bag = new Kit(); for (let row = 0; row < 3; row++) for (let i = 0; i < 9 - row; i++) { const a = -0.15 + (i + row * 0.5) * 0.17; bag.round(0.52, 0.17, 0.3, 0.07, Math.sin(a) * 3, 0.09 + row * 0.16, -Math.cos(a) * 3, row % 2 ? 0x8a7552 : 0x7d6a4a, 0, -a); }
    add(bag.build(), 2.6, 0, 1.2, 0.2);
    add(boxGeo.ammobox(), 1.05, 0, -0.55, 0.4); add(boxGeo.ammobox(), 1.15, 0.58, -0.5, 0.1); add(propGeo.crate(), -2.6, 0.34, -1.4, 0.3); add(boxGeo.crate(), 1.9, 0, -1.6, -0.3); add(radioGeo(), 2.7, 0, -2.8, -0.9);
    add(boxGeo.duffel(), 2.2, 0, -4.6, 1.2);
    // wreck, wire, rocks, dead trees
    const wreck = add(carGeo(0x4a3328), -6.5, 0.0, -9, 0.6, 1, vmat({ roughness: 0.95, color: 0x8a7a70 }), 0, 0.06); wreck.position.y = -0.08;
    for (let i = 0; i < 9; i++) { const x = -12 + i * 3; add(new Kit().cyl(0.04, 0.05, 1.2, 0, 0.6, 0, 0x2a2420).build(), x, 0, -12 + Math.sin(i) * 0.4); add(new Kit().cyl(0.008, 0.008, 3, 0, 0, 0, 0x55504a, 0, 0, Math.PI / 2).cyl(0.008, 0.008, 3, 0, 0.35, 0, 0x55504a, 0, 0, Math.PI / 2).build(), x + 1.5, 0.6, -12 + Math.sin(i + 0.5) * 0.4); }
    const rk = new Rng(11); for (let i = 0; i < 7; i++) add(rockGeo(), rk.range(-9, 9), 0, rk.range(-14, -3), rk.range(0, 6), rk.range(0.2, 0.6));
    for (const [x, z] of [[-8, -7], [6.5, -10], [9, -5], [-3, -15]]) add(treeGeo(new Rng(x * 7 + z)), x, 0, z, x);
    // ruined town: broken concrete blocks with empty windows
    const rn = new Rng(21);
    for (let i = 0; i < 9; i++) {
      const w = rn.range(4, 8), h = rn.range(3.5, 9), x = -18 + i * 4.6 + rn.range(-1, 1), z = -19 - rn.range(0, 6), k = new Kit(), c = rn.pick([0x4a4644, 0x524c48, 0x3e3c3c]);
      const cols = 5; for (let j = 0; j < cols; j++) { const ch = h - (rn.next() < 0.6 ? rn.range(0, 2.2) : 0); k.box(w / cols + 0.01, ch, 3, -w / 2 + (j + 0.5) * w / cols, ch / 2, 0, c); } // a broken roofline
      for (let fy = 1.2; fy < h - 1; fy += 2.2) for (let fx = -w / 2 + 0.9; fx < w / 2 - 0.5; fx += 1.4) if (rn.next() < 0.85) k.box(0.7, 1, 0.1, fx, fy, 1.52, rn.next() < 0.06 ? 0x9a5a2a : 0x0c0b0d);
      add(k.build(), x, 0, z, rn.range(-0.2, 0.2));
    }
  }
}
