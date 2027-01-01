// People on the smooth body (body.ts): survivors in their kit, one skinned figure each, and the dead, drawn all at once.
import * as THREE from 'three';
import { resolveLook, type Item } from '../sim/cosmetics.ts';
import { ALL_PARTS, HELMET, JOINTS, P, PARTS, VEST, type Pose } from '../sim/rig.ts';
import { B, beard, BONES, boots, BUILDS, face, hair, hands, HATS, head, headRing, HINGE, OPT, PARENT, REST, rimOf, Sculpt, shell, sleeve, strap, torso, trousers, wrap, type Build, type Detail } from './body.ts';
import { arm, camoTexture, chest as chestKit, fighting, head as headKit, Part, pelvis as beltKit, shin as shinKit, thigh as thighKit, type Paint, type Worn } from './gear.ts';
import { bootKit } from './armor.ts';
import { Kit } from './geo.ts';
import { worldBody, worldHide } from './worldgear.ts';

const NOISE = `float ph(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
float pn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(ph(i),ph(i+vec3(1,0,0)),f.x),mix(ph(i+vec3(0,1,0)),ph(i+vec3(1,1,0)),f.x),f.y),mix(mix(ph(i+vec3(0,0,1)),ph(i+vec3(1,0,1)),f.x),mix(ph(i+vec3(0,1,1)),ph(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

// --- survivors --------------------------------------------------------------------------------
const mats = new Map<string, THREE.Material>();
/** Cloth, leather and skin: a little uneven, lighter on top, and camouflage laid on from three sides so it never stretches. */
function clothMat(camo: string) {
  let m = mats.get(camo) as THREE.MeshStandardMaterial | undefined; if (m) return m;
  m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }); const map = camo ? camoTexture(camo) : null;
  m.customProgramCacheKey = () => map ? 'person-camo' : 'person';
  m.onBeforeCompile = sh => {
    if (map) sh.uniforms.uCamo = { value: map };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest, vRestN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest, vRestN; ${map ? 'uniform sampler2D uCamo;' : ''} ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${map ? 'vec3 tw = pow(abs(normalize(vRestN)), vec3(5.)); tw /= tw.x + tw.y + tw.z; diffuseColor.rgb *= texture2D(uCamo, vRest.zy * 2.6 + .31).rgb * tw.x + texture2D(uCamo, vRest.xz * 2.6 + .17).rgb * tw.y + texture2D(uCamo, vRest.xy * 2.6 + .5).rgb * tw.z;' : ''}
        diffuseColor.rgb *= (.84 + .3 * pn(vRest * 24.)) * (.9 + .12 * vRestN.y);`);
  };
  mats.set(camo, m); return m;
}

/** Everything one look is made of: a surface for plain colours, and one for each camouflage. */
/** Armour and a pack found in the game change how you look: `gear` says what is worn, and without it (in the camp) you have everything on. */
export interface Gear { vest: string | null; pack: string | null }
function kitted(L: Record<string, Item>, gear?: Gear): Worn {
  if (!gear) return { heft: 0.85, pack: null }; const v = L.vest, pack = gear.pack ? { pack1: 0, pack2: 1, pack3: 2 }[gear.pack] ?? null : null, plates = ['carrier', 'bulky', 'slab'].includes(v.shape);
  if (gear.vest === 'vest2') { if (!plates || v.shape === 'slab') L.vest = { ...v, id: 'found', shape: 'carrier', camo: plates ? v.camo : undefined, color: plates ? v.color : 0x8a7350 }; return { heft: 1, pack }; }
  if (gear.vest === 'vest1') { L.vest = { ...v, id: 'stab', shape: 'slab', camo: undefined, color: 0x232a33 }; return { heft: 0.2, label: true, pack }; }
  if (plates) L.vest = { ...v, shape: v.shape === 'slab' ? 'slab' : 'carrier' }; return { heft: 0.12, pack };
}
export function outfit(look: unknown, gear?: Gear): { camo: string; geo: THREE.BufferGeometry }[] {
  const L = { ...resolveLook(look) }, worn = kitted(L, gear), b: Build = BUILDS[L.build?.id] ?? BUILDS.average, D: Detail = { q: 1 }, sets = new Map<string, Sculpt>(), col = (i: Item) => i.color ?? 0x555555;
  worldHide(L);
  const on = (p: Paint): [Sculpt, { zone: 'own'; color: number }] => { const camo = typeof p === 'number' ? '' : p.camo ?? '', c = camo ? 0xffffff : typeof p === 'number' ? p : p.color ?? 0x555555; let s = sets.get(camo); if (!s) sets.set(camo, s = new Sculpt()); return [s, { zone: 'own', color: c }]; };
  const dim = (c: number, f: number) => new THREE.Color(c).multiplyScalar(f).getHex();
  const top: Paint = L.top.camo ? { camo: L.top.camo } : 0x4a5140, pants: Paint = L.pants.camo ? { camo: L.pants.camo } : 0x3c3a33, skin = col(L.skin), v = L.vest, vc: Paint = v.camo ? { camo: v.camo } : col(v), hc = L.haircol?.color ?? 0x2f2016;
  { const [s, k] = on(top); torso(s, b, D, k, { from: 0.99 }); const rolled = L.gloves.shape !== 'gloves' && L.top.camo !== 'hoodie'; for (const side of [1, -1] as const) { if (rolled) { const [q, c] = on(skin); sleeve(q, b, D, side, c, { swell: -0.006 }); } sleeve(s, b, D, side, k, { loose: 1, to: rolled ? 0.77 : undefined }); } }
  { const [s, k] = on(top); s.tube([[1.488, 0.078, 0.07, 0.08], [1.515, 0.07, 0.064, 0.07], [1.54, 0.066, 0.061, 0.066], [1.545, 0.058, 0.054, 0.058]].map(([y, w, f, d]) => ({ x: 0, y, z: -0.004, w, f, b: d, bone: [P.chest, P.head, 0.12] })), 20, k, { ends: [false, false] }); } // collar
  { const [s, k] = on(pants); trousers(s, b, D, k, L.boots.shape === 'tallboots' ? 0.32 : 0, ['denim', 'track', 'jeans'].includes(L.pants.id) ? 0.35 : 1); }
  { const pad = fighting(L), [s, k] = on(pad ? typeof vc === 'number' ? dim(vc, 0.92) : vc : 0x2a2822); if (pad) shell(s, b, D, k, 0.02, 0.958, 1.018); else shell(s, b, D, k, 0.007, 0.985, 1.022); s.rigid(new Kit().box(0.045, 0.034, 0.01, 0, 0.055, 0.118 * Math.max(1, b.waist), 0x8a8a7a).build(), P.pelvis, k); }
  { const [s, k] = on(col(L.boots)); boots(s, D, k, { tall: L.boots.shape === 'tallboots', low: L.boots.id === 'sneakers', band: L.boots.color2, sole: L.boots.id === 'sneakers' ? 0xb8b4aa : 0x161412 }); if (L.boots.shape !== 'tallboots') for (const f of [B.footL, B.footR]) { const t = new Part(); bootKit(t, col(L.boots), L.boots.id === 'sneakers' ? 0xe8e4da : dim(col(L.boots), 0.45)); const [q, c] = on(0); q.rigid(t.build().solid, f, c); } }
  { const g = L.gloves.shape === 'gloves', [s, k] = on(g ? col(L.gloves) : skin); hands(s, D, k, 'grip', b, g ? dim(col(L.gloves), 0.8) : undefined); }
  worldBody(on, L, b, D);
  // the head, and what hides it
  const f = L.face.shape, hood = f === 'balaclava' || f === 'gp5' || f === 's6', hs = L.head.shape;
  { const [s, k] = on(skin); head(s, D, k, { nose: ['gp5', 's6', 'pmk', 'm17', 'm50', 's10'].includes(f) ? 0 : 1, brow: hood ? undefined : dim(hc, 0.8), slim: b.bust, ears: !hood && !((HATS[hs]?.ear ?? 0) < -0.04), stub: f === 'stubble' ? [col(L.face), 0.42] : undefined }); }
  if (hood) { const [s, k] = on(L.face.camo ? { camo: L.face.camo } : f === 's6' ? 0x1a1a1c : col(L.face)); mask(s, k.color, f !== 'balaclava'); }
  if (f === 'bandana' || f === 'skull') { const [s, k] = on(col(L.face)), bone = L.face.color2 ?? 0xffffff; wrap(s, D, k, { y0: -0.135, y1: -0.008, off: 0.007, folds: 0.0022, paint: f === 'skull' ? (a, y) => (Math.abs(a) < 0.7 && Math.abs(y + 0.062 - a * a * 0.02) < 0.016 || Math.abs(y + 0.024) < 0.007 && Math.abs(a) < 0.14 || Math.abs(a) < 0.95 && Math.abs(y + 0.1 - a * a * 0.03) < 0.007) ? bone : k.color : undefined }); }
  if (f === 'shemagh') { const [s, k] = on(col(L.face)), c2 = L.face.color2!; wrap(s, D, k, { y0: -0.175, y1: -0.02, off: 0.017, folds: 0.0055, paint: (a, y) => (Math.floor(a * 9 + 90) + Math.floor(y * 95 + 90)) % 3 === 0 ? c2 : k.color }); }
  if (f === 'paint') { const [s] = on(0); for (const [y, r, c] of [[0.05, 0.25, L.face.color2!], [0.002, -0.2, col(L.face)], [-0.035, 0.22, L.face.color2!]] as const) s.tube(Array.from({ length: 13 }, (_, i) => { const t = (i / 12 - 0.5) * 2, a = t * 1.1, e = REST[P.head]; return { x: e.x + Math.sin(a) * 0.081, y: e.y + y + t * r * 0.08, z: e.z + Math.cos(a) * 0.09, w: 0.0045, f: 0.011 * (1 - t * t * 0.7), b: 0.011 * (1 - t * t * 0.7), bone: [P.head, P.head, 0] as [number, number, number] }; }), 6, { zone: 'own', color: c }, { up: [0, 1, 0] }); }
  if (f === 'beard') { const [s] = on(0); beard(s, D, col(L.face), 0.016); }
  if (!hood && L.hair && L.hair.shape !== 'none') { const [s] = on(0); hair(s, D, { zone: 'own', color: hc }, L.hair.shape, { rim: rimOf(hs), wrap: f === 'shemagh' ? -0.02 : f === 'bandana' || f === 'skull' ? -0.008 : undefined, mask: ['pmk', 'm17', 'm50', 's10'].includes(f), cups: L.ears.shape === 'cups', back: (L.top.camo === 'hoodie' ? 0.045 : 0) + (['carrier', 'bulky', 'slab'].includes(L.vest.shape) ? 0.035 : 0) }); }
  if (L.top.camo === 'hoodie') { const [s, k] = on(top); s.tube([-1, -0.85, -0.5, 0, 0.5, 0.85, 1].map(t => ({ x: t * 0.12, y: 1.475 - t * t * 0.02, z: -0.085 + t * t * 0.05, w: Math.sqrt(1.02 - t * t) * 0.05, f: Math.sqrt(1.02 - t * t) * 0.04, b: Math.sqrt(1.02 - t * t) * 0.04, bone: [P.chest, P.head, 0.1] as [number, number, number] })), 14, k); }
  // vests that follow the body
  { const [s, k] = on(vc), [w, wk] = on(typeof vc === 'number' ? dim(vc, 0.72) : 0x2a2b24);
    const { heft } = worn, thick = 0.012 + heft * 0.014;
    if (v.shape === 'slab') { shell(s, b, D, k, 0.014 + heft * 0.01, 1.045, 1.462); for (const y of [1.14, 1.24, 1.34]) shell(w, b, D, wk, 0.0165 + heft * 0.01, y, y + 0.012); }
    if (v.shape === 'bulky') { shell(s, b, D, k, 0.02 + heft * 0.014, 1.03, 1.462); shell(s, b, D, k, 0.026 + heft * 0.012, 1.05, 1.13); for (const y of [1.065, 1.1]) shell(w, b, D, wk, 0.028 + heft * 0.012, y, y + 0.014); s.tube([[1.465, 0.112, 0.1, 0.118], [1.5, 0.108, 0.096, 0.112], [1.535, 0.1, 0.088, 0.102], [1.54, 0.088, 0.078, 0.09]].map(([y, x, z, z2]) => ({ x: 0, y, z: 0, w: x, f: z, b: z2, bone: [P.chest, P.chest, 0] as [number, number, number] })), 22, k, { ends: [false, false] }); }
    if (v.shape === 'carrier') { shell(s, b, D, k, thick, 1.075, 1.225); for (const y of [1.09, 1.13, 1.17, 1.21]) shell(w, b, D, wk, thick + 0.003, y, y + 0.013); strap(s, b, D, k, 0.098, 0.034, { off: 0.012 + heft * 0.01 }); strap(w, b, D, wk, 0.098, 0.012, { off: 0.018 + heft * 0.01 }); }
    if (worn.pack !== null || !['none', 'radio'].includes(L.pack.shape)) { const [q, c] = on(0x33342b); strap(q, b, D, c, 0.125, 0.021, { off: (v.shape === 'carrier' ? 0.026 : v.shape === 'bulky' ? 0.034 : 0.006) + heft * 0.012, low: 1.16 }); }
    if (v.shape === 'chestrig') strap(s, b, D, k, 0.1, 0.02, { x2: 0.05, low: 1.22 }); if (v.shape === 'belt') strap(s, b, D, k, 0.09, 0.014, { x2: 0.03, low: 1.03 }); if (v.shape === 'webbing') strap(s, b, D, k, 0.095, 0.021, { x2: 0.045, low: 1.03 });
    if (v.shape === 'chestrig') { shell(s, b, D, k, 0.011, 1.13, 1.265); }
    if (['belt', 'webbing'].includes(v.shape) || v.id === 'lifchik') shell(s, b, D, k, 0.014, 0.975, 1.03); }
  // stiff kit rides on the bone it is strapped to
  const kits = Array.from({ length: PARTS }, () => new Part()), fat = 0.45 + b.limb * 0.55 + 0.1; headKit(kits[P.head], L); chestKit(kits[P.chest], L, worn); beltKit(kits[P.pelvis], L); arm(kits[P.uarmL], L); thighKit(kits[P.thighL], L, true, fat); thighKit(kits[P.thighR], L, false, fat); shinKit(kits[P.shinL], L, fat); shinKit(kits[P.shinR], L, fat);
  if (fighting(L)) { const [q, c] = on(0x2a2b26); for (const y of [0.71, 0.795]) q.tube([[y - 0.013, 0], [y - 0.012, 0.006], [y + 0.012, 0.006], [y + 0.013, 0]].map(([y, o]) => ({ x: -0.091, y, z: 0.002, w: 0.086 * fat + 0.007 + o, f: 0.095 * fat + 0.007 + o, b: 0.095 * fat + 0.007 + o, bone: [P.thighR, P.thighR, 0] as [number, number, number] })), 20, c, { ends: [false, false] }); }
  const deep = 1 + (b.chest - 1) + b.bust * 0.22 + Math.max(0, b.waist - 1) * 0.35;
  kits.forEach((kit, bone) => {
    const g = kit.build(), fit = (q: THREE.BufferGeometry) => bone === P.chest ? q.scale(b.chest, 1, deep) : bone === P.pelvis ? q.scale(b.hip, 1, Math.max(b.hip, b.waist)) : bone === P.uarmL ? q.scale(b.limb, 1, 1) : q;
    if (g.solid.attributes.position.count) { const [s, k] = on(0); s.rigid(fit(g.solid), bone, k); }
    for (const c of g.camo) { const [s, k] = on({ camo: c.id }); s.rigid(fit(c.geo), bone, k); }
  });
  return [...sets].filter(([, s]) => s.count).map(([camo, s]) => ({ camo, geo: s.build() }));
}
/** A balaclava, or the hood of a gas mask (`gas`: no eye slit, and fuller over the face for the lenses): the head again, a little bigger. */
function mask(s: Sculpt, color: number, gas = false) {
  const f = face(0, gas ? 0 : 1), ys = Array.from({ length: 34 }, (_, i) => -0.125 + i / 33 * 0.245), R = REST[P.head];
  s.tube([[1.5, 0.07, 0.066, 0.075], [1.53, 0.062, 0.059, 0.076]].map(([y, w, a, b]) => ({ x: 0, y, z: 0, w, f: a, b, bone: [P.chest, P.head, 0.3] as [number, number, number] })).concat(ys.map(y => { const r = headRing(y, 0.0055); r.y += 0.005 * Math.max(0, y / 0.12); const k = Math.max(0, (-0.06 - y) / 0.065); r.w = Math.max(r.w, 0.064 * k); r.b = Math.max(r.b, 0.074 * k, y < -0.03 ? 0.081 * Math.min(1, (-0.03 - y) / 0.028) : 0); r.f = Math.max(r.f, 0.07 * k); return r; })), 40, { zone: 'own', color }, { exp: 2.12, shape: (a, t, r) => { const y = r.y - R.y, x = Math.sin(a) * r.w, front = Math.cos(a) > 0; if (y < -0.12) return 0; return f(a, t, r) + (!front ? 0 : gas ? 0.014 * Math.exp(-Math.pow(x / 0.07, 4) - Math.pow((y + 0.015) / 0.065, 4)) : -0.02 * Math.exp(-Math.pow(x / 0.056, 6) - Math.pow((y - 0.024) / 0.0155, 4))); } });
}

/** Where the bones that only the eye sees are: hands, feet and toes. */
export class Ends {
  p = Array.from({ length: BONES - PARTS }, () => new THREE.Vector3()); q = Array.from({ length: BONES - PARTS }, () => new THREE.Quaternion());
  /** Which way each elbow points, in the chest's own frame, and how much of a change goes through at once (0: all of it). */
  elbow = [new THREE.Vector3(), new THREE.Vector3()]; bent = [false, false]; ease = 0;
  /** Straight on from whatever they hang off. */
  follow(pose: Pose, s = 1) { for (let b = PARTS; b < BONES; b++) this.hang(pose, b, s); return this; }
  /** Put one back on the end of its limb; its own turn is kept if `keep`. */
  hang(pose: Pose, b: number, s = 1, keep = false) { const u = PARENT[b], i = b - PARTS, q = u < PARTS ? pose.q[u] : this.q[u - PARTS], p = u < PARTS ? pose.p[u] : this.p[u - PARTS]; if (!keep) this.q[i].copy(q); this.p[i].copy(REST[b]).sub(REST[u]).multiplyScalar(s).applyQuaternion(q).add(p); }
}

export class Figure {
  group = new THREE.Group(); private bones: THREE.Bone[] = []; private skel: THREE.Skeleton; private skins: THREE.SkinnedMesh[] = []; ends = new Ends();
  constructor() {
    for (let i = 0; i < BONES; i++) { const b = new THREE.Bone(); b.position.copy(REST[i]); this.bones.push(b); this.group.add(b); }
    this.skel = new THREE.Skeleton(this.bones, REST.map(r => new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z)));
  }
  wear(look: unknown, gear?: Gear) {
    for (const m of this.skins) { m.geometry.dispose(); this.group.remove(m); } this.skins = [];
    for (const { camo, geo } of outfit(look, gear)) { const m = new THREE.SkinnedMesh(geo, clothMat(camo)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.bind(this.skel, new THREE.Matrix4()); this.skins.push(m); this.group.add(m); }
  }
  set(pose: Pose) {
    for (let i = 0; i < BONES; i++) { const b = this.bones[i], e = i - PARTS; b.position.copy(e < 0 ? pose.p[i] : this.ends.p[e]); b.quaternion.copy(e < 0 ? pose.q[i] : this.ends.q[e]); }
  }
}

// --- the dead ---------------------------------------------------------------------------------
export interface Rags { top: THREE.Color; pants: THREE.Color; skin: THREE.Color; hair: THREE.Color; blood: number; sleeve: number; leg: number; opts: number; seed: number; body: number; /** the shirt: 0 plain, 1 checked, 2 striped, 3 a print on the chest, 4 a T-shirt over long sleeves */ print: number }
const KINDS: Build[] = [BUILDS.average, BUILDS.female, BUILDS.heavy], CAP = 330;
const o = (...k: (keyof typeof OPT)[]) => k.reduce((m, i) => m | (1 << OPT[i]), 0);
/** The dead in every kind of clothing at once: which of it shows is chosen for each one in the shader. */
export function dead(kind: number) {
  const b = KINDS[kind], D: Detail = { q: 0.6 }, S = new Sculpt(), own = (color: number, opt: number) => ({ zone: 'own' as const, color, opt });
  torso(S, b, D, { zone: 'top' }, { from: 0.93 }); for (const s of [1, -1] as const) sleeve(S, b, D, s, { zone: 'top' }, { loose: 0.35 }); trousers(S, b, D, { zone: 'pants' }, 0, 0.3); boots(S, D, { zone: 'shoes' }, { low: true }); hands(S, D, { zone: 'skin' }, 'claw', b); head(S, D, { zone: 'skin' }, { gaunt: 1, eye: 0xc9c4b0, slim: b.bust });
  hair(S, D, { zone: 'hair', opt: OPT.short }, 'messy'); hair(S, D, { zone: 'hair', opt: OPT.long }, 'long'); hair(S, D, { zone: 'hair', opt: OPT.fringe }, 'fringe');
  const kit = (k: Kit, bone: number, opt: number) => S.rigid(k.build(), bone, own(0xffffff, opt));
  const dome = new THREE.SphereGeometry(0.1, 14, 6, 0, Math.PI * 2, 0, 1.5).toNonIndexed(); dome.scale(1, 0.9, 1.12); dome.translate(0, 0.05, -0.004); S.rigid(dome, P.head, { zone: 'hair', opt: OPT.cap }); S.rigid(new THREE.BoxGeometry(0.13, 0.01, 0.09).toNonIndexed().rotateX(0.15).translate(0, 0.055, 0.135), P.head, { zone: 'hair', opt: OPT.cap });
  { const g = shell(S, b, D, own(0x5b1512, 0), 0.012, 0.9, 1.33, { opt: OPT.apron }).front(1.2); // the Butcher's
    S.tube([[0.93, 0.19, 0.15], [0.8, 0.2, 0.165], [0.66, 0.2, 0.175], [0.55, 0.19, 0.18]].map(([y, w, z], i) => ({ x: 0, y, z: 0, w, f: z, b: -z + 0.02, bone: [P.pelvis, i > 1 ? P.thighL : P.pelvis, i > 1 ? 0.2 : 0] as [number, number, number] })), 16, own(0x5b1512, OPT.apron), { ends: [false, false] });
    strap(S, b, D, own(0x1a1210, OPT.apron), 0.085, 0.018, { low: 1.3, off: 0.008 }); kit(new Kit().box(0.03, 0.2, 0.012, 0.12, -0.3, g + 0.045, 0x9a9d9c).box(0.024, 0.16, 0.012, 0.06, -0.29, g + 0.045, 0x9a9d9c), P.chest, OPT.apron); }
  kit(new Kit().round(0.262, 0.19, 0.285, 0.09, 0, 0.08, -0.012, 0x232a33).round(0.246, 0.15, 0.13, 0.05, 0, -0.03, -0.085, 0x232a33).round(0.21, 0.145, 0.026, 0.012, 0, -0.005, 0.132, 0x39454b).box(0.235, 0.03, 0.05, 0, 0.072, 0.128, 0x0d0f12), P.head, OPT.helm);
  { const g = shell(S, b, D, own(0x232a33, 0), 0.03, 1.02, 1.46, { opt: OPT.plate }); kit(new Kit().round(0.3, 0.26, 0.035, 0.014, 0, 0.03, g.front(1.3) + 0.012, 0x0d0f12).box(0.24, 0.06, 0.012, 0, 0.1, g.front(1.35) + 0.034, 0x9aa0a2).box(0.34, 0.08, 0.05, 0, -0.13, g.front(1.15) + 0.012, 0x0d0f12).box(0.26, 0.08, 0.012, 0, 0.06, -g.back(1.33) - 0.004, 0x9aa0a2), P.chest, OPT.plate);
    for (const s of [1, -1]) S.rigid(new Kit().round(0.15, 0.07, 0.17, 0.03, s * 0.012, 0.13, 0, 0x0d0f12, 0, 0, -s * 0.3).build(), s > 0 ? P.uarmL : P.uarmR, own(0, OPT.plate)); }
  S.tube([[1.02, 0.166 * b.waist, 0.112, 0.112, 0], [0.93, 0.186 * b.hip, 0.128, 0.135, 0.05], [0.8, 0.2 * b.hip, 0.142, 0.148, 0.25], [0.66, 0.205 * b.hip, 0.15, 0.155, 0.45], [0.54, 0.212 * b.hip, 0.158, 0.16, 0.5]].map(([y, w, f, d]) => ({ x: 0, y, z: 0, w, f, b: d, bone: [P.pelvis, P.pelvis, 0] as [number, number, number], along: 0 })), 20, { zone: 'pants', opt: OPT.skirt }, { ends: [false, false], shape: (a, t) => 0.012 * t * Math.sin(a * 8) });
  S.tube([-1, -0.85, -0.5, 0, 0.5, 0.85, 1].map(t => ({ x: t * 0.125, y: 1.475 - t * t * 0.02, z: -0.09 + t * t * 0.06, w: Math.sqrt(1.02 - t * t) * 0.055, f: Math.sqrt(1.02 - t * t) * 0.045, b: Math.sqrt(1.02 - t * t) * 0.045, bone: [P.chest, P.head, 0.1] as [number, number, number] })), 10, { zone: 'top', opt: OPT.hood });
  // an open jacket: a shell with a gap down the front, and thicker sleeves
  { const W = [[0.9, 0.2 * b.hip, 0.125, 0.135], [1.0, 0.188 * b.hip, 0.122, 0.125], [1.12, 0.178 * b.waist, 0.12, 0.116], [1.26, 0.192 * b.chest, 0.13, 0.122], [1.38, 0.198 * b.chest, 0.126, 0.13], [1.46, 0.172 * b.sh, 0.098, 0.115], [1.5, 0.12 * b.sh, 0.08, 0.09]];
    S.tube(W.map(([y, w, f, d]) => ({ x: 0, y, z: 0, w, f: f * Math.max(1, b.waist), b: d, bone: [P.pelvis, P.chest, Math.max(0, Math.min(1, (y - 0.98) * 6))] as [number, number, number] })), 24, { zone: 'hair', opt: OPT.jacket }, { ends: [false, false], exp: 2.6, shape: (a) => { const w = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); return w < 0.3 ? -0.04 : w < 0.5 ? 0.008 : 0; } });
    for (const s of [1, -1] as const) sleeve(S, b, D, s, { zone: 'hair', opt: OPT.jacket }, { swell: 0.008, to: 0.9 }); }
  S.tube([[1.5, 0.016, 0.075], [1.47, 0.013, 0.094], [1.4, 0.019, 0.112], [1.28, 0.026, 0.122 + b.bust * 0.03], [1.14, 0.03, 0.12], [1.09, 0.004, 0.118]].map(([y, w, z]) => ({ x: 0, y, z: z * (b.waist > 1 ? 1.12 : 1), w, f: 0.006, b: 0.006, bone: [P.chest, P.chest, 0] as [number, number, number] })), 6, own(0x5a1f1c, OPT.tie));
  return S.build();
}

const VERT = `attribute vec3 aBone, aInfo; attribute vec4 iTop, iPants, iSkin, iTag; attribute vec3 iHair; uniform highp sampler2D uBones;
mat4 boneOf(float b){ int x = int(b + .5) * 3; vec4 r0 = texelFetch(uBones, ivec2(x, gl_InstanceID), 0), r1 = texelFetch(uBones, ivec2(x + 1, gl_InstanceID), 0), r2 = texelFetch(uBones, ivec2(x + 2, gl_InstanceID), 0); return transpose(mat4(r0, r1, r2, vec4(0,0,0,1))); }
mat4 zm; bool zshow(){ int k = int(aInfo.z + .5); return k == 0 || ((int(iTag.x + .5) >> k) & 1) == 1; }`;
const POS = `#include <begin_vertex>\nzm = boneOf(aBone.x) * (1. - aBone.z) + boneOf(aBone.y) * aBone.z; transformed = zshow() ? (zm * vec4(position, 1.)).xyz : vec3(0., -60., 0.);`;
const v = new THREE.Vector3(), q = new THREE.Quaternion(), qf = new THREE.Quaternion(), m = new THREE.Matrix4(), X = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
const links: number[][] = Array.from({ length: PARTS }, () => []), parentOf: number[] = Array(PARTS).fill(-1); for (const [c, p] of JOINTS) { parentOf[c] = p; links[c].push(p); links[p].push(c); }
const found = new Map<number, [number, number]>();
/** For a part that is not there: the closest part that is, and the joint where they came apart (named by its lower part). */
export function nearest(part: number, mask: number): [number, number] {
  const key = (mask & ALL_PARTS) * PARTS + part; let r = found.get(key); if (r) return r;
  const seen = new Set([part]), line = [part]; r = [P.pelvis, P.pelvis];
  search: for (let i = 0; i < line.length; i++) for (const n of links[line[i]]) { if (seen.has(n)) continue; if (mask & (1 << n)) { r = [n, parentOf[n] === line[i] ? n : line[i]]; break search; } seen.add(n); line.push(n); }
  found.set(key, r); return r;
}

export class Crowd {
  private kinds: { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; tex: THREE.DataTexture; data: Float32Array; at: Record<string, THREE.InstancedBufferAttribute>; n: number }[]; private ends = new Ends();
  constructor(scene: THREE.Scene) {
    this.kinds = KINDS.map((_, k) => {
      const src = dead(k), geo = new THREE.InstancedBufferGeometry(); geo.index = src.index; for (const a of ['position', 'normal', 'color', 'aBone', 'aInfo']) geo.setAttribute(a, src.attributes[a]); geo.instanceCount = 0;
      const at: Record<string, THREE.InstancedBufferAttribute> = {}; for (const [n, s] of [['iTop', 4], ['iPants', 4], ['iSkin', 4], ['iTag', 4], ['iHair', 3]] as const) { at[n] = new THREE.InstancedBufferAttribute(new Float32Array(CAP * s), s); at[n].setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, at[n]); }
      const data = new Float32Array(BONES * 3 * 4 * CAP), tex = new THREE.DataTexture(data, BONES * 3, CAP, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
      const patch = (mat: THREE.Material, key: string, f?: (sh: THREE.WebGLProgramParametersWithUniforms) => void) => { mat.customProgramCacheKey = () => key; mat.onBeforeCompile = sh => { sh.uniforms.uBones = { value: tex }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <begin_vertex>', POS); f?.(sh); }; return mat; };
      const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84 }), 'dead', sh => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest, vRestN, vZ; varying vec4 vTag, vSkin; varying vec2 vMisc; varying float vGore; vec3 coat(float s) { return s < .2 ? vec3(.028,.042,.075) : s < .4 ? vec3(.075,.03,.022) : s < .6 ? vec3(.03,.045,.026) : s < .8 ? vec3(.045,.04,.034) : vec3(.11,.085,.055); } // jackets and caps')
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal; { mat4 nm = boneOf(aBone.x) * (1. - aBone.z) + boneOf(aBone.y) * aBone.z; objectNormal = mat3(nm) * normal; vGore = dot(objectNormal, objectNormal) < .3 ? 1. : 0.; if (vGore > .5) objectNormal = vec3(0., 1., 0.); }')
          .replace('#include <color_vertex>', '#include <color_vertex>\n vZ = aInfo; vRest = position; vRestN = normal; vTag = iTag; vSkin = iSkin; vMisc = vec2(iTop.w, iPants.w); vColor.rgb *= aInfo.x < .5 ? iTop.rgb : aInfo.x < 1.5 ? iSkin.rgb : aInfo.x < 2.5 ? iPants.rgb : aInfo.x < 3.5 ? mix(vec3(.02), vec3(.09,.06,.04), iTag.y) : aInfo.x < 4.5 ? (aInfo.z > 3.5 ? coat(iTag.y) : iHair) : vec3(1.);');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest, vRestN, vZ; varying vec4 vTag, vSkin; varying vec2 vMisc; varying float vGore; float vWet; ${NOISE}`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            if (vMisc.y < .99 && ph(vec3(floor(gl_FragCoord.xy), 1.)) > vMisc.y) discard;
            vec3 L = vRest + vTag.y * 17.; float n = pn(L * 13.) * .65 + pn(L * 37.) * .35, big = pn(L * 6.), z = vZ.x;
            // sleeves and trousers end where this one's do, in rags; and there are holes
            float edge = z < .5 ? vTag.z : vTag.w, torn = (n - .5) * .1 + (pn(vec3(L.x * 60., L.y * 9., L.z * 60.)) - .5) * .09; bool cloth = z < .5 || (z > 1.5 && z < 2.5);
            float hole = pn(L * vec3(7., 15., 7.) + 5.) + (pn(L * 60.) - .5) * .22 + (pn(vec3(L.x * 9., L.y * 130., L.z * 9.)) - .5) * .1, cut = vZ.y - edge - torn, bare = cloth ? max(step(0., cut), smoothstep(.87, .88, hole)) : 0.; if (z > .5 && z < 1.5) bare = 1.;
            // skin with no blood left in it: grey and mottled, purple where it settled, veins showing, and sores
            float vein = 1. - smoothstep(.0, .05, abs(pn(L * 15. + 3.) - .5)), pale = dot(vSkin.rgb, vec3(.33));
            vec3 skin = vSkin.rgb * (.66 + .4 * n); skin = mix(skin, pale * vec3(.62, .5, .6), smoothstep(.5, .8, big) * .6); skin = mix(skin, pale * vec3(.42, .46, .55), vein * smoothstep(.45, .7, pn(L * 5. + 11.)) * .55);
            skin = mix(skin, skin * vec3(.5, .36, .38), smoothstep(.93, .82, vRest.y) * step(.19, abs(vRest.x)) * .75); // dark hands
            float sore = pn(L * 11. + 9.), wet = 0.; skin = mix(skin, skin * vec3(.75, .4, .38), smoothstep(.66, .74, sore)); skin = mix(skin, vec3(.13, .014, .01), smoothstep(.76, .79, sore)); wet = smoothstep(.76, .79, sore) * bare;
            if (cloth) {
              if (z < .5) { float w = vSkin.w; vec3 q = vRest;
                if (w > .5 && w < 1.5) { vec2 g = step(.5, fract(vec2(q.x + q.z * .7, q.y) * 11.)); diffuseColor.rgb *= .45 + .4 * g.x + .4 * g.y; }
                else if (w > 1.5 && w < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .4, .36), step(.62, fract(q.y * 15.)));
                else if (w > 2.5 && w < 3.5 && q.z > 0.) { vec2 c = (q.xy - vec2(0., 1.29)) * vec2(1., 1.25); float d = length(c); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .47, .4), step(d, .07) * step(.045, d) + step(d, .03)); }
                else if (w > 3.5 && vZ.y > .42 + .01 * n) diffuseColor.rgb = vec3(.36, .35, .33); }
              float worn = pn(L * 24.); diffuseColor.rgb *= .8 + .35 * worn; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .058, .038), clamp(smoothstep(.55, .05, vRest.y) * (.35 + .6 * n) + smoothstep(.55, .8, big) * .4, 0., .85));
              diffuseColor.rgb *= 1. - .5 * max(smoothstep(.8, .87, hole), smoothstep(-.05, 0., cut)); // frayed and dark round every tear
              diffuseColor.rgb = mix(diffuseColor.rgb, skin * .85, bare); }
            else if (bare > .5) diffuseColor.rgb = skin * mix(vec3(1.), vColor.rgb / max(vSkin.rgb, vec3(.001)), .9); else if (z < 4.5) diffuseColor.rgb *= .75 + .5 * n;
            // blood: dried brown at the edges, darkest where it soaked in. Most of it down the front, round the mouth and on the hands
            float bf = n * .7 + big * .34 + .15 * smoothstep(.95, 1.4, vRest.y) * smoothstep(-.1, .1, vRest.z), bt = 1.06 - vMisc.x * .56, bl = smoothstep(bt, bt + .1, bf); if (vRest.y < .97 && z < 1.5 && abs(vRest.x) > .19) bl = max(bl, smoothstep(.45, .65, n + vMisc.x * .5 - .2));
            vec3 mo = (vRest - vec3(0., 1.585, .1)) * vec3(1., .62, 1.); float md = length(mo) + (n - .5) * .06; float mr = .022 + .07 * vMisc.x * vMisc.x; bl = max(bl, smoothstep(mr + .016, mr - .012, md) * step(.2, vMisc.x)); if (vRest.z > .04 && abs(vRest.x) < .05 && vRest.y < 1.58 && vRest.y > 1.2) bl = max(bl, step(.2, vMisc.x) * smoothstep(.52, .6, pn(vec3(vRest.x * 70., vRest.y * 7., vTag.y * 9.)) - (1.58 - vRest.y) * .5)); // and it ran
            bl = max(bl, vGore); wet = max(wet, smoothstep(.55, 1., bl) * .8); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.12, .03, .018), vec3(.075, .006, .005), bl) * (.6 + .8 * n), bl * .92);
            diffuseColor.rgb *= .88 + .14 * vRestN.y; vWet = wet;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .32, vWet);');
      });
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.customDepthMaterial = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'dead-depth'); mesh.customDistanceMaterial = patch(new THREE.MeshDistanceMaterial(), 'dead-distance');
      scene.add(mesh); return { mesh, geo, tex, data, at, n: 0 };
    });
  }
  begin() { for (const k of this.kinds) k.n = 0; }
  /** dx, dy: from where it is worked out to where it is drawn. limp: a corpse, whose feet hang as they fall. */
  put(pose: Pose, mask: number, scale: number, wide: number, r: Rags, fade: number, blood: number, dx: number, dy: number, limp: boolean) {
    const K = this.kinds[r.body], n = K.n; if (n >= CAP) return; K.n++;
    const E = this.ends.follow(pose, scale);
    // feet stay near flat while the leg swings over them; hands droop at the wrist
    for (const [f, t, sh] of [[B.footL, B.toeL, P.shinL], [B.footR, B.toeR, P.shinR]] as const) {
      if (limp) E.q[f - PARTS].multiply(q.setFromAxisAngle(X.set(1, 0, 0), 0.7)); else { v.set(0, -1, 0).applyQuaternion(pose.q[sh]); const low = Math.max(0, -v.y); v.set(0, 0, 1).applyQuaternion(pose.q[P.pelvis]); qf.setFromAxisAngle(up, Math.atan2(v.x, v.z)); E.q[f - PARTS].slerp(qf, low * 0.75); }
      E.hang(pose, t, scale);
    }
    for (const h of [B.handL, B.handR]) { E.q[h - PARTS].multiply(q.setFromAxisAngle(X.set(1, 0, 0), limp ? 0.25 : 0.45)); }
    let at = n * BONES * 12;
    for (let b = 0; b < BONES; b++, at += 12) {
      let part = b; while (part >= PARTS) part = PARENT[part];
      if (!(mask & (1 << part))) { // shot off, or left behind by a piece that was: it closes up on the joint nearest to what is still there
        const [u, j] = nearest(part, mask); v.copy(HINGE[j]).sub(REST[u]).multiplyScalar(scale).applyQuaternion(pose.q[u]).add(pose.p[u]); K.data.set([0, 0, 0, v.x + dx, 0, 0, 0, v.y + dy, 0, 0, 0, v.z], at); continue; }
      const e = b - PARTS, p = e < 0 ? pose.p[b] : E.p[e], w = scale * wide; m.compose(p, e < 0 ? pose.q[b] : E.q[e], X.set(w, scale, w)); const a = m.elements, c = REST[b];
      for (let i = 0; i < 3; i++) { K.data[at + i * 4] = a[i]; K.data[at + i * 4 + 1] = a[4 + i]; K.data[at + i * 4 + 2] = a[8 + i]; K.data[at + i * 4 + 3] = a[12 + i] - a[i] * c.x - a[4 + i] * c.y - a[8 + i] * c.z + (i === 0 ? dx : i === 1 ? dy : 0); }
    }
    let opts = r.opts; if (mask > ALL_PARTS) { if (mask & HELMET) opts = (opts | o('helm')) & ~o('short', 'long', 'fringe', 'cap'); if (mask & VEST) opts = (opts | o('plate')) & ~o('jacket', 'hood', 'tie'); }
    K.at.iTop.setXYZW(n, r.top.r, r.top.g, r.top.b, Math.min(1, r.blood + blood)); K.at.iPants.setXYZW(n, r.pants.r, r.pants.g, r.pants.b, fade); K.at.iSkin.setXYZW(n, r.skin.r, r.skin.g, r.skin.b, r.print); K.at.iTag.setXYZW(n, opts, r.seed, r.sleeve, r.leg); K.at.iHair.setXYZ(n, r.hair.r, r.hair.g, r.hair.b);
  }
  end() { for (const K of this.kinds) { K.geo.instanceCount = K.n; K.mesh.visible = K.n > 0; if (!K.n) continue; K.tex.needsUpdate = true; for (const a in K.at) K.at[a].needsUpdate = true; } }
  hide() { for (const K of this.kinds) K.mesh.visible = false; }
}
export const opts = o;
