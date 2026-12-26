// Zombies, corpses and the player. Zombies and corpses share one instanced skeleton renderer.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LEAN, SEATS } from '../sim/cars.ts';
import { ATTACH, PLAYER, TICK, ZOMBIES, type ZType } from '../sim/config.ts';
import { legsBroken } from '../sim/carry.ts';
import { INJURY } from '../sim/injuries.ts';
import { hasAtt } from '../sim/items.ts';
import { clamp, Rng, wrap } from '../sim/rng.ts';
import { ALL_PARTS, HELMET, jointWorld, P, PARTS, VEST, Pose, setJoint, setRoot } from '../sim/rig.ts';
import { TEAM } from './team.ts';
import { gunOf, gunY, type Player } from '../sim/player.ts';
import type { Sim } from '../sim/sim.ts';
import { flat as ground, level, STOREY } from '../sim/levels.ts';
import { shown, up as floorY } from './storeys.ts';
import { poseAt } from '../sim/zombies.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { strike, SWINGS, type Strike } from './swing.ts';
import { dress as dressGun, gunModels, meleeGeo, type GunModel, chuteGeo } from './models.ts';
import { dress } from './gear.ts';

const CLOTH = 0, SKIN = 1, DARK = 2;
type Box = [w: number, h: number, d: number, x: number, y: number, z: number, zone: number, r?: number];
function body(boxes: Box[]) {
  return mergeGeometries(boxes.map(([w, h, d, x, y, z, zone, r]) => {
    const g = new RoundedBoxGeometry(w, h, d, 2, r ?? Math.min(w, h, d) * 0.32); g.translate(x, y, z);
    g.setAttribute('aZone', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(zone), 1));
    return g;
  }))!;
}
const GEO = {
  head: body([[0.185, 0.235, 0.205, 0, 0.005, 0, SKIN, 0.075], [0.13, 0.08, 0.1, 0, -0.085, 0.06, SKIN], [0.195, 0.11, 0.2, 0, 0.085, -0.02, DARK, 0.05], [0.04, 0.05, 0.04, 0, 0, 0.11, SKIN], [0.12, 0.03, 0.02, 0, 0.03, 0.1, DARK, 0.008]]),
  chest: body([[0.4, 0.3, 0.23, 0, 0.07, 0, CLOTH, 0.09], [0.33, 0.28, 0.2, 0, -0.1, 0, CLOTH, 0.07], [0.11, 0.09, 0.11, 0, 0.22, 0.01, SKIN]]),
  pelvis: body([[0.33, 0.22, 0.21, 0, 0, 0, DARK, 0.07]]),
  uarm: body([[0.125, 0.3, 0.13, 0, 0, 0, CLOTH, 0.05]]),
  farm: body([[0.1, 0.17, 0.1, 0, 0.075, 0, CLOTH, 0.04], [0.08, 0.15, 0.08, 0, -0.04, 0, SKIN], [0.065, 0.12, 0.09, 0, -0.13, 0.01, SKIN, 0.025]]),
  thigh: body([[0.165, 0.42, 0.175, 0, 0, 0, DARK, 0.065]]),
  shin: body([[0.125, 0.4, 0.135, 0, 0.02, 0, DARK, 0.05], [0.11, 0.09, 0.26, 0, -0.18, 0.05, DARK, 0.04]]),
  // Riot gear: helmet with a visor over the face, and a plate vest over the chest.
  helm: body([[0.27, 0.2, 0.3, 0, 0.085, -0.015, CLOTH, 0.095], [0.25, 0.16, 0.14, 0, -0.03, -0.09, CLOTH, 0.05], [0.215, 0.15, 0.03, 0, -0.005, 0.135, SKIN, 0.013], [0.235, 0.03, 0.05, 0, 0.075, 0.13, DARK, 0.012]]),
  plate: body([[0.43, 0.4, 0.29, 0, -0.01, 0, CLOTH, 0.07], [0.3, 0.26, 0.04, 0, 0.03, 0.15, DARK, 0.015], [0.24, 0.07, 0.02, 0, 0.1, 0.175, SKIN, 0.008], [0.34, 0.09, 0.06, 0, -0.14, 0.15, DARK, 0.02], [0.26, 0.09, 0.02, 0, 0.06, -0.15, SKIN, 0.008], [0.16, 0.07, 0.17, 0.23, 0.17, 0, DARK, 0.03], [0.16, 0.07, 0.17, -0.23, 0.17, 0, DARK, 0.03]]),
  apron: body([[0.36, 0.5, 0.05, 0, -0.16, 0.13, CLOTH, 0.02], [0.4, 0.36, 0.04, 0, -0.5, 0.15, CLOTH, 0.02], [0.05, 0.3, 0.27, 0.12, 0.13, 0, DARK, 0.015], [0.05, 0.3, 0.27, -0.12, 0.13, 0, DARK, 0.015], [0.42, 0.06, 0.27, 0, -0.18, 0, DARK, 0.02], [0.05, 0.24, 0.02, 0.15, -0.3, 0.17, SKIN, 0.008], [0.04, 0.2, 0.02, 0.07, -0.29, 0.17, SKIN, 0.008]]), // the Butcher's
};
const APRON = { cloth: new THREE.Color(0x5b1512), skin: new THREE.Color(0x9a9d9c), pants: new THREE.Color(0x1a1210) };
const WORN: [number, number, keyof typeof GEO][] = [[HELMET, P.head, 'helm'], [VEST, P.chest, 'plate']];
const GEAR = { cloth: new THREE.Color(0x232a33), skin: new THREE.Color(0x9aa0a2), pants: new THREE.Color(0x0d0f12) };
const WIDE: Record<ZType, number> = { walker: 1, runner: 0.92, brute: 1.28, screamer: 0.8, crawler: 0.9, armored: 1.1, butcher: 1.32 };
const SLOT: [keyof typeof GEO][] = [['head'], ['chest'], ['pelvis'], ['uarm'], ['farm'], ['uarm'], ['farm'], ['thigh'], ['shin'], ['thigh'], ['shin']];
const CAP = 330;
const m4 = new THREE.Matrix4(), s3 = new THREE.Vector3(), c1 = new THREE.Color();

interface Look { cloth: THREE.Color; pants: THREE.Color; skin: THREE.Color; blood: number; apron?: boolean }
const looks = new Map<number, Look>();
function lookOf(seed: number, type: string): Look {
  let l = looks.get(seed);
  if (!l) {
    const r = new Rng(seed + 1), skin = new THREE.Color().setHSL(r.range(0.1, 0.2), r.range(0.08, 0.2), r.range(0.07, 0.13));
    const cloth = new THREE.Color(type === 'brute' ? r.pick([0x3b3f33, 0x4d3a2c]) : type === 'runner' ? r.pick([0x6f2f2a, 0x74622e, 0x7a4426]) : type === 'screamer' ? r.pick([0xa8a294, 0x9a9c98]) : type === 'crawler' ? r.pick([0x2c2e24, 0x33302a]) : type === 'armored' ? 0x1f262e : r.pick([0x4a5560, 0x5d5446, 0x3f4f3c, 0x6a5f58, 0x40465a, 0x707060, 0x5a3f3f, 0x7a7468]));
    const pants = new THREE.Color(r.pick([0x2b303a, 0x39322a, 0x2d3329, 0x44403a, 0x232326]));
    if (type === 'screamer') { skin.setHSL(0.12, 0.1, 0.4); pants.set(0x8d877a); } else if (type === 'armored') pants.set(0x171b21); else if (type === 'crawler') { skin.multiplyScalar(0.7); pants.set(0x26251f); }
    l = { cloth, skin, pants, blood: type === 'armored' ? r.range(0.08, 0.25) : r.range(0.15, 0.62) };
    if (type === 'butcher') { l.apron = true; l.cloth.set(0x8a8478); l.pants.set(0x17181b); l.skin.setHSL(0.06, 0.14, 0.3); l.blood = 0.34; }
    looks.set(seed, l);
  }
  return l;
}

export class HordeView {
  meshes = new Map<string, THREE.InstancedMesh>(); skin = new Map<string, THREE.InstancedBufferAttribute>(); pants = new Map<string, THREE.InstancedBufferAttribute>(); misc = new Map<string, THREE.InstancedBufferAttribute>();
  pose = new Pose(); fade = new Map<number, number>();
  constructor(scene: THREE.Scene) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.82 });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aZone; attribute vec3 iSkin, iPants; attribute vec2 iMisc; varying vec2 vMisc; varying vec3 vLoc;')
        .replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = aZone < .5 ? vColor.rgb : aZone < 1.5 ? iSkin : iPants; vMisc = iMisc; vLoc = position + vec3(iMisc.x * 17.);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vMisc; varying vec3 vLoc;
          float hs(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
          float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vMisc.y < .99 && hs(vec3(floor(gl_FragCoord.xy), 1.)) > vMisc.y) discard;
          float n = vn(vLoc * 13.) * .65 + vn(vLoc * 37.) * .35; float bl = smoothstep(1. - vMisc.x * .75, 1.08 - vMisc.x * .7, n + .18);
          diffuseColor.rgb *= .72 + .5 * vn(vLoc * 26.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.06,.006,.004), bl * .9);`);
    };
    for (const k of Object.keys(GEO) as (keyof typeof GEO)[]) {
      const pair = k === 'uarm' || k === 'farm' || k === 'thigh' || k === 'shin' ? 2 : 1, n = CAP * pair, g = GEO[k].clone();
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), b = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), c = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
      g.setAttribute('iSkin', a); g.setAttribute('iPants', b); g.setAttribute('iMisc', c);
      const m = new THREE.InstancedMesh(g, mat, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.setColorAt(0, c1);
      this.meshes.set(k, m); this.skin.set(k, a); this.pants.set(k, b); this.misc.set(k, c); scene.add(m);
    }
  }
  private put(pose: Pose, mask: number, scale: number, look: Look, fade: number, wide: number, extraBlood = 0, solid = false) {
    const hip = pose.p[P.pelvis], ox = ground(hip.x) - hip.x, oy = solid ? level(hip.x) * STOREY : floorY(hip.x, hip.z), at = (m: THREE.Matrix4) => { m.elements[12] += ox; m.elements[13] += oy; return m; };
    for (let i = 0; i < PARTS; i++) {
      if (!(mask & (1 << i))) continue;
      const k = SLOT[i][0], m = this.meshes.get(k)!, n = m.count;
      if (n >= m.instanceMatrix.count) continue;
      m.count = n + 1;
      m.setMatrixAt(n, at(m4.compose(pose.p[i], pose.q[i], s3.set(scale * wide, scale, scale * wide))));
      m.setColorAt(n, look.cloth);
      this.skin.get(k)!.setXYZ(n, look.skin.r, look.skin.g, look.skin.b); this.pants.get(k)!.setXYZ(n, look.pants.r, look.pants.g, look.pants.b);
      this.misc.get(k)!.setXY(n, Math.min(1, look.blood + extraBlood), fade);
    }
    if (look.apron && mask & (1 << P.chest)) {
      const m = this.meshes.get('apron')!, n = m.count, w = scale * wide; if (n < m.instanceMatrix.count) { m.count = n + 1; m.setMatrixAt(n, at(m4.compose(pose.p[P.chest], pose.q[P.chest], s3.set(w, scale, w)))); m.setColorAt(n, APRON.cloth); this.skin.get('apron')!.setXYZ(n, APRON.skin.r, APRON.skin.g, APRON.skin.b); this.pants.get('apron')!.setXYZ(n, APRON.pants.r, APRON.pants.g, APRON.pants.b); this.misc.get('apron')!.setXY(n, 0.5, fade); }
    }
    if (mask > ALL_PARTS) for (const [b, i, k] of WORN) if (mask & b && mask & (1 << i)) {
      const m = this.meshes.get(k)!, n = m.count; if (n >= m.instanceMatrix.count) continue; m.count = n + 1;
      m.setMatrixAt(n, at(m4.compose(pose.p[i], pose.q[i], s3.set(scale * wide, scale, scale * wide)))); m.setColorAt(n, GEAR.cloth);
      this.skin.get(k)!.setXYZ(n, GEAR.skin.r, GEAR.skin.g, GEAR.skin.b); this.pants.get(k)!.setXYZ(n, GEAR.pants.r, GEAR.pants.g, GEAR.pants.b); this.misc.get(k)!.setXY(n, look.blood * 0.5, fade);
    }
  }
  /** visible(x, z) decides whether the local player can see a spot right now. */
  update(sim: Sim, alpha: number, dt: number, visible: (x: number, z: number, low?: boolean) => boolean, fx: number, fz: number) {
    for (const m of this.meshes.values()) m.count = 0;
    const ids = new Set<number>();
    for (const z of sim.zombies) {
      ids.add(z.id);
      if (Math.abs(ground(z.x) - fx) > 34 || Math.abs(z.z - fz) > 34) { this.fade.set(z.id, 0); continue; }
      const x = z.px + (z.x - z.px) * alpha, zz = z.pz + (z.z - z.pz) * alpha, yaw = z.pyaw + wrap(z.yaw - z.pyaw) * alpha;
      let f = this.fade.get(z.id) ?? 0;
      f = clamp(f + (visible(x, zz, z.crawl) ? dt * 9 : -dt * 4), 0, 1); this.fade.set(z.id, f);
      if (f <= 0.02) continue;
      this.put(poseAt(z, this.pose, x, zz, yaw), z.mask, z.scale, lookOf(z.look, z.type), f, WIDE[z.type], 1 - z.hp / ZOMBIES[z.type].hp > 0.3 ? 0.15 : 0);
    }
    for (const id of this.fade.keys()) if (!ids.has(id)) this.fade.delete(id);
    for (const c of sim.corpses) if (Math.abs(ground(c.pose.p[1].x) - fx) < 34 && Math.abs(c.pose.p[1].z - fz) < 34 && shown(c.pose.p[1].x, c.pose.p[1].z)) this.put(c.pose, c.mask, c.scale, lookOf(c.look, c.type), 1, WIDE[c.type], 0.12, true);
    for (const [k, m] of this.meshes) { m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = this.skin.get(k)!.needsUpdate = this.pants.get(k)!.needsUpdate = this.misc.get(k)!.needsUpdate = true; }
  }
}

// --- player -----------------------------------------------------------------------------------
const BLK = 0x1d1f21, TAN = 0x6d6048;

const down = new THREE.Vector3(0, -1, 0), S = new THREE.Vector3(), E = new THREE.Vector3(), D = new THREE.Vector3(), PL = new THREE.Vector3(), V = new THREE.Vector3(), T = new THREE.Vector3(), HL = new THREE.Vector3(), eu = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0), K = new THREE.Vector3(), A2 = new THREE.Vector3(), qy = new THREE.Quaternion(), qi = new THREE.Quaternion(), q2 = new THREE.Quaternion();
/** Two-bone IK for a leg: the ankle goes to `target`, the knee bends forward over the foot, and the foot points along `yaw`. */
function legIK(pose: Pose, up: number, lo: number, target: THREE.Vector3, yaw: number) {
  const a = 0.41, b = 0.42;
  jointWorld(pose, up, 1, S);
  D.copy(target).sub(S);
  const d = clamp(D.length(), 0.1, a + b - 0.003); D.normalize();
  const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  PL.set(Math.sin(yaw), 0.15, Math.cos(yaw)).addScaledVector(D, -PL.dot(D)).normalize();
  K.copy(S).addScaledVector(D, ca * a).addScaledVector(PL, sa * a);
  A2.copy(S).addScaledVector(D, d);
  qy.setFromAxisAngle(UP, yaw); qi.copy(qy).invert();
  V.copy(K).sub(S).normalize(); pose.p[up].copy(S).addScaledVector(V, 0.205); pose.q[up].copy(qy).multiply(q2.setFromUnitVectors(down, V.applyQuaternion(qi)));
  V.copy(A2).sub(K).normalize(); pose.p[lo].copy(K).addScaledVector(V, 0.21); pose.q[lo].copy(qy).multiply(q2.setFromUnitVectors(down, V.applyQuaternion(qi)));
}
/** A foot: where it is planted, and while it swings, where it came from and how far along it is (t < 0: planted). */
interface Foot { x: number; z: number; yaw: number; ax: number; az: number; ayaw: number; t: number; dur: number; lift: number }
const newFoot = (): Foot => ({ x: 0, z: 0, yaw: 0, ax: 0, az: 0, ayaw: 0, t: -1, dur: 0.3, lift: 0 });

/** Two-bone IK: place an arm so the hand reaches `target`. */
function reach(pose: Pose, up: number, fore: number, target: THREE.Vector3, pole: THREE.Vector3) {
  const a = 0.285, b = 0.3;
  jointWorld(pose, up, 1, S);
  D.copy(target).sub(S);
  const d = clamp(D.length(), 0.08, a + b - 0.004); D.normalize();
  const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  PL.copy(pole).addScaledVector(D, -pole.dot(D)).normalize();
  E.copy(S).addScaledVector(D, ca * a).addScaledVector(PL, sa * a);
  V.copy(E).sub(S).normalize(); pose.q[up].setFromUnitVectors(down, V); pose.p[up].copy(S).addScaledVector(V, 0.14);
  V.copy(S).addScaledVector(D, d).sub(E).normalize(); pose.q[fore].setFromUnitVectors(down, V); pose.p[fore].copy(E).addScaledVector(V, 0.15);
}

/** The flashlight: half-angle in radians, and reach in metres. */
export const BEAM = { angle: 0.5, range: 34 };
/** Half angle of a beam from its reach: a weapon light is both longer and wider. */
export const beamAngle = (range: number) => range > 40 ? ATTACH.gunlight.angle : BEAM.angle;
export class PlayerView {
  worn: Record<string, THREE.Mesh> = {};
  pose = new Pose(); parts: THREE.Mesh[] = []; group = new THREE.Group(); guns: Record<string, GunModel>;
  /** Where the flashlight shines, for working out what you can see at night. `w` is 1 when it is on. */
  beam = { from: new THREE.Vector3(), dir: new THREE.Vector4() };
  gunPos = new THREE.Vector3(); muzzle = new THREE.Vector3(); gunQ = new THREE.Quaternion(); light: THREE.SpotLight; flash: THREE.Mesh; flashT = 0; deadT = 0;
  private chute: THREE.Group; private arms: Record<string, THREE.Mesh> = {}; private hit: Strike = { at: [0, 0, 0], q: new THREE.Quaternion(), twist: 0, bend: 0, out: 0 };
  private feet = [newFoot(), newFoot()]; private lastFoot = 1; private planted = false; private dip = 0; /** How bad each leg is: the body sinks onto a sore one. */ private limp = [0, 0]; /** Weight on a bad leg right now, + the right one: the body lurches over it. */ private lurch = 0; /** 0..1: sat on the ground, being dragged. */ private sit = 0;
  /** How far the walk has dropped the hips, and the sideways weight shift: the camera rides on these. */
  bob = 0; shiftX = 0; shiftZ = 0;
  /** id: whose colours to wear. friend: their flashlight casts no shadows, which are expensive. */
  constructor(scene: THREE.Scene, cookie: THREE.Texture, id = 0, friend = false) {
    const mat = vmat({ roughness: 0.8 }), sh = id ? TEAM[id].shirt : 0x4a5140, pn = 0x3c3a33, sk = 0xb98d6c, gl = 0x26282a;
    const g: Kit[] = [
      new Kit().round(0.18, 0.23, 0.2, 0.07, 0, 0, 0, sk).round(0.235, 0.17, 0.26, 0.08, 0, 0.07, -0.005, 0x3f4636).box(0.2, 0.03, 0.05, 0, 0.03, 0.125, 0x1a1c1d).box(0.04, 0.05, 0.05, 0, 0.12, 0.125, BLK).round(0.05, 0.09, 0.1, 0.02, 0.11, -0.01, 0, gl).round(0.05, 0.09, 0.1, 0.02, -0.11, -0.01, 0, gl),
      new Kit().round(0.39, 0.3, 0.22, 0.08, 0, 0.07, 0, sh).round(0.32, 0.26, 0.2, 0.07, 0, -0.1, 0, sh).box(0.03, 0.3, 0.02, 0, 0.02, 0.11, 0x2b2f24),
      new Kit().round(0.33, 0.2, 0.21, 0.06, 0, 0, 0, pn).box(0.36, 0.06, 0.24, 0, 0.07, 0, 0x2a2822).box(0.07, 0.14, 0.1, -0.19, -0.02, 0, 0x2a2822),
      new Kit().round(0.12, 0.3, 0.13, 0.05, 0, 0, 0, sh), new Kit().round(0.1, 0.22, 0.1, 0.04, 0, 0.05, 0, sh).round(0.075, 0.13, 0.085, 0.025, 0, -0.11, 0, gl),
      new Kit().round(0.12, 0.3, 0.13, 0.05, 0, 0, 0, sh), new Kit().round(0.1, 0.22, 0.1, 0.04, 0, 0.05, 0, sh).round(0.075, 0.13, 0.085, 0.025, 0, -0.11, 0, gl),
      new Kit().round(0.165, 0.42, 0.175, 0.06, 0, 0, 0, pn).box(0.05, 0.15, 0.12, 0.09, 0.02, 0, 0x48443a), new Kit().round(0.125, 0.4, 0.135, 0.05, 0, 0.02, 0, pn).round(0.12, 0.12, 0.27, 0.04, 0, -0.17, 0.05, 0x2b2520).round(0.12, 0.12, 0.06, 0.02, 0, 0.17, 0.06, 0x2a2822),
      new Kit().round(0.165, 0.42, 0.175, 0.06, 0, 0, 0, pn), new Kit().round(0.125, 0.4, 0.135, 0.05, 0, 0.02, 0, pn).round(0.12, 0.12, 0.27, 0.04, 0, -0.17, 0.05, 0x2b2520).round(0.12, 0.12, 0.06, 0.02, 0, 0.17, 0.06, 0x2a2822),
    ];
    for (const k of g) { const m = mesh(k.build(), mat); this.parts.push(m); this.group.add(m); }
    const worn: Record<string, Kit> = {
      vest1: new Kit().round(0.34, 0.38, 0.27, 0.06, 0, -0.02, 0, 0x2b3138).box(0.2, 0.05, 0.02, 0, 0.08, 0.14, 0x8e9499),
      vest2: new Kit().round(0.36, 0.4, 0.3, 0.06, 0, -0.02, 0, TAN).box(0.08, 0.13, 0.05, -0.1, -0.1, 0.16, 0x57503c).box(0.08, 0.13, 0.05, 0, -0.1, 0.16, 0x57503c).box(0.08, 0.13, 0.05, 0.1, -0.1, 0.16, 0x57503c),
      pack1: new Kit().round(0.28, 0.34, 0.15, 0.05, 0, 0.03, -0.19, 0x8a3038).round(0.2, 0.14, 0.06, 0.02, 0, -0.04, -0.28, 0x6f252c),
      pack2: new Kit().round(0.31, 0.44, 0.2, 0.06, 0, 0.05, -0.21, 0x3a5f6e).round(0.22, 0.18, 0.08, 0.03, 0, -0.04, -0.33, 0x2c4a56).cyl(0.05, 0.05, 0.32, 0, 0.29, -0.2, 0xa8793c, 0, 0, Math.PI / 2),
      pack3: new Kit().round(0.38, 0.48, 0.24, 0.06, 0, 0.04, -0.23, 0x565c3e).round(0.13, 0.22, 0.09, 0.03, -0.11, -0.04, -0.37, 0x464b32).round(0.13, 0.22, 0.09, 0.03, 0.11, -0.04, -0.37, 0x464b32).cyl(0.06, 0.06, 0.4, 0, 0.31, -0.2, 0x454a33, 0, 0, Math.PI / 2),
    };
    for (const k in worn) { const m = mesh(worn[k].build(), mat); this.worn[k] = m; this.group.add(m); }
    this.guns = gunModels(vmat({ roughness: 0.45, metalness: 0.4 }));
    for (const k in this.guns) this.group.add(this.guns[k].root);
    for (const k in SWINGS) { const m = this.arms[k] = mesh(meleeGeo(k), mat); m.visible = false; this.group.add(m); }
    const l = this.light = new THREE.SpotLight(0xfff0d4, 250, BEAM.range, BEAM.angle, 0.55, 1.25); l.map = cookie; l.castShadow = !friend; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = 0.15; l.shadow.bias = -0.0012; l.shadow.normalBias = 0.02;
    this.chute = new THREE.Group(); const c = mesh(chuteGeo(), vmat({ roughness: 0.95, side: THREE.DoubleSide })); c.scale.setScalar(0.8); c.position.y = 2; this.chute.add(c); this.chute.visible = false; this.group.add(this.chute);
    scene.add(this.group, l, l.target);
    const fl = new Kit(); for (let i = 0; i < 5; i++) { const a = i * 1.257; fl.cyl(0, 0.05, 0.34, Math.sin(a) * 0.09, Math.cos(a) * 0.09, 0.1, 0xffffff, Math.PI / 2 - Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0, 5); } fl.cyl(0, 0.07, 0.6, 0, 0, 0.28, 0xffffff, Math.PI / 2, 0, 0, 6);
    this.flash = new THREE.Mesh(fl.build(), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.5, 2.2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); this.flash.visible = false; scene.add(this.flash);
  }
  private lookKey = '';
  /** Put on a camp-lobby look (src/sim/cosmetics.ts). */
  wear(look: unknown) { const k = JSON.stringify(look ?? null); if (k === this.lookKey) return; this.lookKey = k; dress(this.parts, look); }
  fire(big: boolean) { this.flashT = 0.045; this.flash.scale.setScalar(big ? 1.5 : 1); this.flash.rotation.z = Math.random() * 6; }

  /** off: a correction from the server that is still being smoothed away. */
  /** Carrying the medicine crate, and where that is drawn. */ laden = false; load = new THREE.Vector3(); loadYaw = 0;
  /** Set while they sit in a car: where the seat is drawn, which one, and how the car stands. */ out = 0; ride: { x: number; z: number; yaw: number; steer: number; seat: number } | null = null;
  update(p: Player, alpha: number, dt: number, time: number, off = { x: 0, z: 0, yaw: 0 }, mate: Player | null = null) {
    const car = p.alive ? this.ride : null, wheel = car?.seat === 0, o = this.out = car ? this.out + (p.ads - this.out) * Math.min(1, dt * 16) : 0, half = car ? Math.sign(SEATS[car.seat][0]) * LEAN.far * 0.8 * o : 0, gx = car ? car.x + Math.cos(car.yaw) * half : p.px + (p.x - p.px) * alpha + off.x, x0 = ground(gx), z0 = car ? car.z - Math.sin(car.yaw) * half : p.pz + (p.z - p.pz) * alpha + off.z, yaw = wheel ? car!.yaw + wrap(p.yaw - car!.yaw) * o : p.pyaw + wrap(p.yaw - p.pyaw) * alpha + off.yaw, flat = !p.alive || p.down > 0, idle = flat || p.air > 0;
    const rise = floorY(gx, z0) + p.high; this.group.position.y = p.air * 1.5 + rise; this.chute.visible = p.air > 0; this.chute.position.set(x0, 0, z0); this.chute.rotation.set(Math.sin(time * 1.1) * 0.08, yaw, Math.cos(time * 1.4) * 0.08);
    const { pose } = this, sn = Math.sin(p.phase), cs = Math.cos(p.phase), g = clamp(p.speed / 3, 0, 1.5), cr = p.crouch, run = 1 - p.ready, pr = flat ? 0 : p.prone;
    const up = p.climb ? Math.sin(Math.min(1, p.climb.t / p.climb.dur) * Math.PI) : 0;
    // The legs follow the direction of travel, the torso follows the gun.
    const mv = Math.hypot(p.vx, p.vz) > 0.3 ? wrap(Math.atan2(p.vx, p.vz) - yaw) : 0, back = Math.abs(mv) > 1.9, hipYaw = back ? wrap(mv + Math.PI) * 0.6 : mv * 0.55;
    if (flat) this.deadT = Math.min(1, this.deadT + dt * 2.2); else this.deadT = Math.max(0, this.deadT - dt * 2.5);
    const dd = this.deadT * this.deadT;
    const legYaw = car ? car.yaw + wrap(yaw - car.yaw) * 0.65 * o : p.carry < 0 && this.sit > 0.05 && mate ? Math.atan2(x0 - mate.x, z0 - mate.z) : yaw + hipYaw * (1 - cr * 0.5) * (1 - pr);
    // On your feet, each foot stays planted until its turn to step; the hips ride on whatever the legs can reach.
    const towed = !!mate && p.carry < 0 && legsBroken(p) > 1, tows = !!mate && p.carry > 0 && legsBroken(mate) > 1; // on the ground behind someone, or pulling someone
    const mx = mate ? ground(mate.px + (mate.x - mate.px) * alpha) : 0, mz = mate ? mate.pz + (mate.z - mate.pz) * alpha : 0;
    this.sit += ((towed && !flat ? 1 : 0) - this.sit) * Math.min(1, dt * 7); if (car) this.sit = 1; const sit = this.sit;
    const upright = !flat && p.air <= 0 && !p.climb && !p.rope && pr < 0.02 && sit < 0.05, base = Math.min(0.92, 0.95 - cr * 0.34 - (tows ? 0.2 : 0));
    let x = x0, z = z0, hipY: number;
    if (upright) {
      this.stepFeet(x0, z0, legYaw, p.vx, p.vz, cr, dt);
      const rx = -Math.cos(legYaw), rz = Math.sin(legYaw);
      let lim = base, sx = 0, sz = 0;
      this.feet.forEach((f, i) => {
        const hx = x0 + rx * (i ? 0.09 : -0.09), hz = z0 + rz * (i ? 0.09 : -0.09), h = Math.hypot(f.x - hx, f.z - hz);
        lim = Math.min(lim, Math.sqrt(Math.max(0, 0.82 * 0.82 - h * h)) + 0.02 + f.lift + 0.08);
        if (f.t < 0 && this.feet[1 - i].t >= 0) { sx = (f.x - x0) * 0.25; sz = (f.z - z0) * 0.25; } // weight over the planted foot
      });
      this.shiftX += (sx - this.shiftX) * Math.min(1, dt * 10); this.shiftZ += (sz - this.shiftZ) * Math.min(1, dt * 10);
      const sore = p.numb > 0 ? INJURY.dull : 1; this.limp[0] = p.wLegL >= INJURY.hurt ? p.wLegL / 100 * sore : 0; this.limp[1] = p.wLegR >= INJURY.hurt ? p.wLegR / 100 * sore : 0;
      if (p.carry < 0) { this.limp[0] *= 0.45; this.limp[1] *= 0.45; } // someone takes the weight
      const on = (this.feet[0].t >= 0 ? this.limp[1] : 0) - (this.feet[1].t >= 0 ? this.limp[0] : 0); this.lurch += (on - this.lurch) * Math.min(1, dt * 11);
      this.dip *= Math.exp(-dt * 9); x += rx * this.lurch * 0.12; z += rz * this.lurch * 0.12;
      hipY = Math.max(lim, base - 0.065) - this.dip - Math.abs(this.lurch) * 0.15; this.bob = base - hipY; // past that dip the foot just rolls off the toe
      x += this.shiftX; z += this.shiftZ;
    } else {
      this.planted = false; this.bob = this.shiftX = this.shiftZ = this.lurch = 0;
      hipY = (0.95 - cr * 0.34 - Math.abs(sn) * 0.03 * g + up * 0.8) * (1 - dd) + 0.14 * dd;
      hipY += (0.17 - hipY) * pr; hipY += ((car ? 0.74 + o * 0.2 : 0.19) - hipY) * sit;
    }
    // Leaning tips the upper body so the head moves out by p.lean; a stumble pitches it forward.
    const leanA = Math.asin(clamp(p.lean / 0.62, -0.9, 0.9)) * (1 - pr), st = clamp(p.stumble / 0.35, 0, 1), fall = p.fallen > 0 ? 1 : 0;
    const lame = this.lurch, sore2 = upright ? Math.max(this.limp[0], this.limp[1]) : 0, hang = mate && !this.laden && !towed && !tows ? Math.sign((mx - x0) * Math.cos(yaw) - (mz - z0) * Math.sin(yaw)) * (p.carry < 0 ? -0.16 : 0.07) : 0; // the hurt one leans in on the other, who leans out against it
    setRoot(pose, x, hipY, z, legYaw, ((0.05 + run * 0.15 + up * 0.5 + dd * 1.5) * (1 - pr) + pr * 1.45 + st * 0.25 + sore2 * 0.08 + Math.abs(lame) * 0.1) * (1 - sit) - (car ? 0.12 : 0.6) * sit, Math.sin(time * 9) * 0.08 * st + fall * pr * 0.35 + lame * 0.16 + hang * 0.5);
    const swing = p.melee && SWINGS[p.melee.id] && p.shoveT > 0 && !idle && !p.climb ? SWINGS[p.melee.id] : null, hit = this.hit; if (swing) strike(swing, 1 - Math.max(0, p.shoveT - TICK * alpha) / 0.65, yaw, hit); else hit.out = hit.twist = hit.bend = 0;
    this.stoop += ((p.gunPitch < -0.25 && !run ? clamp(-p.gunPitch - 0.25, 0, 0.9) * 0.45 : 0) * (1 - pr) * (idle ? 0 : 1) - this.stoop) * Math.min(1, dt * 10); // bending to look down
    setJoint(pose, P.chest, this.stoop + hit.bend + (0.1 + cr * 0.35 + run * 0.16 + p.ads * 0.05) * (1 - pr) - pr * 0.28 + st * 0.4 + Math.abs(lame) * 0.1 + (tows ? 0.3 : 0), (hit.twist + (-hipYaw * (1 - cr * 0.5) + 0.22 * (1 - run) * (1 - dd)) * (1 - pr)) * (1 - sit) + clamp(wrap(yaw - legYaw), -1.1, 1.1) * sit, leanA + lame * 0.34 + hang, 1);
    setJoint(pose, P.head, this.stoop * 0.3 + (-0.1 - cr * 0.3 - run * 0.1) * (1 - pr) - pr * 0.85, -0.2 * (1 - run) * (1 - pr) - hit.twist * 0.8, p.ads * -0.12 - leanA * 0.5 - lame * 0.18, 1);
    if (upright) {
      for (let i = 0; i < 2; i++) { const f = this.feet[i]; legIK(pose, i ? P.thighR : P.thighL, i ? P.shinR : P.shinL, T.set(f.x, 0.02 + f.lift, f.z), f.yaw); }
    } else if (sit > 0.05 && !flat) { // sat up, legs trailing out in front along the ground
      const w = Math.sin(time * 5) * 0.03 * g; setJoint(pose, P.thighL, -(car ? 1.4 - o * 1.2 : 0.95) + w, 0, 0.12 * (1 - o), 1); setJoint(pose, P.shinL, car ? 0.75 + o * 0.5 : 0.12, 0, 0, 1); setJoint(pose, P.thighR, -(car ? 1.42 - o * 1.2 : 1.05) - w, 0, -0.16 * (1 - o), 1); setJoint(pose, P.shinR, car ? 0.7 + o * 0.5 : 0.28, 0, 0, 1);
    } else if (p.rope && !flat) { // knees up, feet on the rope, one after the other
      setJoint(pose, P.thighL, -1.15 + sn * 0.35, 0, 0.18, 1); setJoint(pose, P.shinL, 1.5 - sn * 0.35, 0, 0, 1); setJoint(pose, P.thighR, -1.15 - sn * 0.35, 0, -0.18, 1); setJoint(pose, P.shinR, 1.5 + sn * 0.35, 0, 0, 1);
    } else if (pr > 0.02 && !p.climb && p.air <= 0) { // getting down, lying flat, crawling
      const kick = g * pr;
      setJoint(pose, P.thighL, -1.25 * (1 - pr) + 0.04 - sn * 0.12 * kick, 0, 0.1 * pr, 1); setJoint(pose, P.shinL, 1.6 * (1 - pr) + 0.15 + Math.max(0, -cs) * 0.6 * kick, 0, 0, 1);
      setJoint(pose, P.thighR, -0.9 * (1 - pr) + 0.04 + sn * 0.12 * kick, 0, -0.1 * pr, 1); setJoint(pose, P.shinR, 1.3 * (1 - pr) + 0.15 + Math.max(0, cs) * 0.6 * kick, 0, 0, 1);
    } else {
      const amp = 0.5 * g + run * 0.2;
      setJoint(pose, P.thighL, -sn * amp - cr * 1.15 - up * 1.3, 0, 0.05, 1); setJoint(pose, P.shinL, 0.08 + Math.max(0, -cs) * 0.8 * g + cr * 1.5 + up * 1.4, 0, 0, 1);
      setJoint(pose, P.thighR, sn * amp - cr * 0.35 - up * 0.5, 0, -0.05, 1); setJoint(pose, P.shinR, 0.08 + Math.max(0, cs) * 0.8 * g + cr * 1.25 + up * 1.2, 0, 0, 1);
    }

    // Gun placement
    const gun = gunOf(p), gm = this.guns[gun.def.id]; dressGun(gm, gun);
    for (const k in this.guns) this.guns[k].root.visible = k === gun.def.id && !(p.alive && idle) && !(wheel && o < 0.35) && !this.laden;
    const gy = gunY(p), sw = p.swap > 0 ? Math.sin(Math.min(1, p.swap / gun.def.t.swap) * Math.PI) : 0;
    const rl = p.reload ? 1 : 0; this.tilt += (rl - this.tilt) * Math.min(1, dt * 9);
    const busy = p.action ? 1 : 0; this.low += (Math.max(busy, run) - this.low) * Math.min(1, dt * 9);
    const push = p.shoveT > 0.3 && !swing ? Math.sin((0.65 - p.shoveT) / 0.35 * Math.PI) : 0, chk = p.checkT > 0 ? 1 : 0;
    const gyaw = yaw + wrap(p.gunYaw - p.yaw) * (1 - this.low) + this.low * 0.75 + push * 1.1 + hit.out * 0.9;
    const pitch = -p.gunPitch * (1 - this.low) + this.low * 0.65 - p.blocked * 1.1 - this.tilt * 0.22 + sw * 1.1 + hit.out * 0.75;
    this.gunQ.setFromEuler(eu.set(pitch, gyaw, -this.tilt * 0.4 - chk * 0.7, 'YXZ'));
    const hold = gm.hold - p.kick * (0.035 + gun.def.shake * 0.28) - this.tilt * 0.06 - this.low * 0.06 + push * 0.22 - p.blocked * 0.1 - hit.out * 0.1, side = -0.1 + this.low * 0.06 - p.lean;
    const sY = Math.sin(yaw), cY = Math.cos(yaw);
    this.gunPos.set(x + sY * hold + cY * side, gy + o * 0.25 + p.ads * 0.04 - this.low * 0.16 - hit.out * 0.2 - sw * 0.2 + up * 0.7 + Math.sin(time * 1.8) * 0.004, z + cY * hold - sY * side);
    gm.root.position.copy(this.gunPos); gm.root.quaternion.copy(this.gunQ);
    const local = (v: THREE.Vector3) => T.copy(v).applyQuaternion(this.gunQ).add(this.gunPos);
    this.muzzle.set(0, 0.03, gm.len + (hasAtt(gun, 'suppressor') ? ATTACH.suppressor.long : 0)).applyQuaternion(this.gunQ).add(this.gunPos);

    // Hands. The left hand acts out the current reload step.
    { const sx = x - x0, sz = z - z0; this.gunPos.x += sx; this.gunPos.z += sz; gm.root.position.copy(this.gunPos); this.muzzle.x += sx; this.muzzle.z += sz; } // the gun goes with the hips' weight shift
    const pouch = V.set(x + sY * 0.14 + cY * 0.18, hipY + 0.16, z + cY * 0.14 - sY * 0.18).clone();
    const grip = local(gm.grip).clone(), magW = local(gm.magAt).clone(), rackW = local(gm.rack).clone();
    let magVis = gun.def.feed === 'mag' && gun.mag !== null; HL.copy(grip);
    let magOff = 0, pumpOff = 0;
    if (p.pump > 0) { const k = clamp(1 - p.pump / gun.def.t.pump, 0, 1); pumpOff = k < 0.25 ? 0 : -Math.sin((k - 0.25) / 0.75 * Math.PI) * 0.11; if (gun.def.id === 'rifle') HL.copy(rackW); HL.add(V.set(0, 0, pumpOff).applyQuaternion(this.gunQ)); }
    const ease = (k: number) => k * k * (3 - 2 * k);
    if (p.reload) {
      const now = p.reload.steps[p.reload.i], st = { dur: now.dur, name: ({ unseat: 'out', clear: 'rack', reseat: 'in', most: 'in' } as Record<string, string>)[now.name] ?? now.name }, k = clamp(p.reload.t / st.dur, 0, 1);
      if (st.name === 'out' || st.name === 'drop') { HL.copy(grip).lerp(magW, ease(Math.min(1, k * 1.8))); magOff = ease(clamp(k * 2 - 1, 0, 1)) * (st.name === 'drop' ? 0.5 : 0.14); HL.y -= st.name === 'out' ? magOff : 0; }
      else if (st.name === 'stow') { HL.copy(magW).lerp(pouch, ease(k)); magVis = false; }
      else if (st.name === 'in') { if (k < 0.3) HL.copy(pouch); else HL.copy(pouch).lerp(magW, ease((k - 0.3) / 0.7)); magVis = k > 0.82; }
      else if (st.name === 'rack') { HL.copy(rackW).add(V.set(0, 0, -Math.sin(k * Math.PI) * 0.1).applyQuaternion(this.gunQ)); if (gm.pump) pumpOff = -Math.sin(k * Math.PI) * 0.11; }
      else if (st.name === 'shell') { const u = k < 0.4 ? 1 - ease(k / 0.4) : ease((k - 0.4) / 0.6); HL.copy(pouch).lerp(magW, u); }
      else HL.copy(grip).lerp(magW, ease(k));
    }
    if (p.throwT > 0.2) HL.set(x + sY * 0.5 + cY * 0.25, gy + 0.35 - (0.7 - p.throwT), z + cY * 0.5 - sY * 0.25);
    if (p.action) { const b = Math.sin(time * 11) * 0.06; HL.set(x + sY * 0.42 + cY * (0.1 + b), gy - 0.1 + b, z + cY * 0.42 - sY * (0.1 + b)); }
    if (gm.mag) { gm.mag.visible = magVis; gm.mag.position.y = -magOff; }
    if (gm.pump) gm.pump.position.z = pumpOff;
    if (!idle) {
      reach(pose, P.uarmR, P.farmR, local(V.set(0, -0.06, -0.01)), PL.set(-cY * 0.8 - sY * 0.2, -0.75, sY * 0.8 - cY * 0.2).clone());
      reach(pose, P.uarmL, P.farmL, HL.clone(), PL.set(cY * 0.6, -0.9, -sY * 0.6).clone());
      if (mate && !towed && !this.laden) { // an arm over their shoulders, round their waist, or a fist in their collar; the other hand keeps the gun
        const dx = mx - x, dz = mz - z, d = Math.hypot(dx, dz) || 1, left = dx * cY - dz * sY > 0, my = p.carry < 0 ? 1.36 - mate.crouch * 0.4 : tows ? 0.62 : 1.02 - mate.crouch * 0.35, past = p.carry < 0 ? 0.06 : tows ? -0.3 : 0.02;
        T.set(mx + dx / d * past, my, mz + dz / d * past); if (!tows) { T.x -= sY * 0.1; T.z -= cY * 0.1; } const at = T.clone(), k = left ? 1 : -1;
        if (!left) reach(pose, P.uarmL, P.farmL, grip.copy(gm.root.position).add(V.set(0, -0.06, 0)), PL.set(cY * 0.6, -0.9, -sY * 0.6).clone());
        reach(pose, left ? P.uarmL : P.uarmR, left ? P.farmL : P.farmR, at, PL.set(cY * 0.7 * k, tows ? -0.3 : 0.2, -sY * 0.7 * k).clone());
      }
      if (this.laden) { // both arms round the crate
        const h = hipY + 0.02 + Math.sin(p.phase * 2) * 0.012, f = 0.58;
        if (mate) { // one at each end, whichever way they look: facing away, the hands are behind
          const dx = mx - x, dz = mz - z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, e = Math.max(0.2, d / 2 - 0.4), k = ux * sY + uz * cY < 0 ? -1 : 1;
          this.load.set(x + dx / 2, h - 0.1 + this.group.position.y, z + dz / 2); this.loadYaw = Math.atan2(ux, uz) + Math.PI / 2;
          for (const s of [1, -1]) { T.set(x + ux * e + uz * 0.2 * s * k, h + 0.2, z + uz * e - ux * 0.2 * s * k); const at = T.clone(); reach(pose, s > 0 ? P.uarmL : P.uarmR, s > 0 ? P.farmL : P.farmR, at, PL.set(cY * 0.8 * s, -0.5, -sY * 0.8 * s).clone()); }
        } else { this.load.set(x + sY * f, h - 0.1 + this.group.position.y, z + cY * f); this.loadYaw = yaw;
        for (const s of [1, -1]) { T.set(x + cY * 0.4 * s + sY * (f - 0.04), h + 0.2, z - sY * 0.4 * s + cY * (f - 0.04)); const at = T.clone(); reach(pose, s > 0 ? P.uarmL : P.uarmR, s > 0 ? P.farmL : P.farmR, at, PL.set(cY * 0.8 * s, -0.5, -sY * 0.8 * s).clone()); } }
      }
      if (wheel && o < 0.35) for (const s of [1, -1]) { // hands on the steering wheel, turning with it
        const t = car!.steer * 2.2, u = Math.cos(t) * 0.16 * s, h = 0.95 + Math.sin(t) * 0.14 * s, f = 0.43 + (h - 0.95) * 0.5; T.set(x0 + cY * u + sY * f, h, z0 - sY * u + cY * f); const at = T.clone(); reach(pose, s > 0 ? P.uarmL : P.uarmR, s > 0 ? P.farmL : P.farmR, at, PL.set(cY * 0.7 * s, -0.8, -sY * 0.7 * s).clone());
      }
      for (const k in this.arms) this.arms[k].visible = !!swing && k === p.melee!.id;
      if (swing) { // the weapon in the right hand, as far out as the arm goes; the big ones take both
        const m = this.arms[p.melee!.id], y = gy - PLAYER.gunY + hit.at[1]; T.set(x - cY * hit.at[0] + sY * hit.at[2], y, z + sY * hit.at[0] + cY * hit.at[2]);
        jointWorld(pose, P.uarmR, 1, V); const l = T.distanceTo(V); if (l > 0.56) T.sub(V).multiplyScalar(0.56 / l).add(V);
        const at = T.clone(); reach(pose, P.uarmR, P.farmR, at, PL.set(-cY * 0.9, -0.5, sY * 0.9).clone()); m.quaternion.copy(hit.q); m.position.copy(at).sub(V.set(swing.grip, 0, 0).applyQuaternion(hit.q));
        if (swing.both) reach(pose, P.uarmL, P.farmL, at.add(V.set(swing.both, 0, 0).applyQuaternion(hit.q)), PL.set(cY * 0.7, -0.7, -sY * 0.7).clone());
      }
    } else if (p.down > 0) { // dragging forward, one arm then the other
      setJoint(pose, P.uarmL, -2.5 + sn * 0.45, 0, 0.35, 1); setJoint(pose, P.farmL, -0.5 - sn * 0.35, 0, 0, 1); setJoint(pose, P.uarmR, -2.5 - sn * 0.45, 0, -0.35, 1); setJoint(pose, P.farmR, -0.5 + sn * 0.35, 0, 0, 1);
    } else if (p.air > 0) { setJoint(pose, P.uarmL, -2.9, 0, 0.35, 1); setJoint(pose, P.farmL, -0.2, 0, 0, 1); setJoint(pose, P.uarmR, -2.9, 0, -0.35, 1); setJoint(pose, P.farmR, -0.2, 0, 0, 1);
    } else { setJoint(pose, P.uarmL, -2.2, 0, 0.5, 1); setJoint(pose, P.farmL, -0.4, 0, 0, 1); setJoint(pose, P.uarmR, -0.4, 0, -0.5, 1); setJoint(pose, P.farmR, -0.3, 0, 0, 1); gm.root.position.y = 0.05 + gm.root.position.y * (1 - dd); }
    for (const k in this.worn) { const m = this.worn[k]; m.visible = p.pack?.id === k || p.vest?.id === k; m.position.copy(pose.p[P.chest]); m.quaternion.copy(pose.q[P.chest]); }
    for (let i = 0; i < PARTS; i++) { this.parts[i].position.copy(pose.p[i]); this.parts[i].quaternion.copy(pose.q[i]); }

    this.light.intensity = !idle && !p.away && p.light && !wheel ? (hasAtt(gun, 'gunlight') ? 430 : 250) : 0; // never toggle visibility: that recompiles every shader mid-fight
    const shine = hasAtt(gun, 'gunlight') ? ATTACH.gunlight.range : BEAM.range; this.light.distance = shine; this.light.angle = beamAngle(shine);
    this.muzzle.y += rise; this.light.position.copy(this.muzzle); this.light.position.y += 0.02;
    V.set(0, -0.13, 1).applyQuaternion(this.gunQ); this.light.target.position.copy(this.muzzle).addScaledVector(V, 10);
    V.normalize(); this.beam.from.copy(this.light.position); this.beam.dir.set(V.x, V.y, V.z, this.light.intensity > 0 ? shine : 0);
    this.flashT -= dt; this.flash.visible = this.flashT > 0;
    if (this.flash.visible) { this.flash.position.copy(this.muzzle); this.flash.quaternion.copy(this.gunQ); }
  }
  private tilt = 0; private low = 0; private stoop = 0;

  /** Plant and swing the feet. Moving, they take turns, each landing half a step ahead of the hips; standing, they shuffle back under you. */
  private stepFeet(x: number, z: number, yaw: number, vx: number, vz: number, cr: number, dt: number) {
    const rx = -Math.cos(yaw), rz = Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw), sp = Math.hypot(vx, vz);
    // Where each foot rests: under its hip; crouched, one forward and one back, kneeling.
    const hx = (i: number) => x + rx * (i ? 0.11 : -0.11) + fx * cr * (i ? -0.24 : 0.12), hz = (i: number) => z + rz * (i ? 0.11 : -0.11) + fz * cr * (i ? -0.24 : 0.12);
    const stride = clamp(0.3 + 0.17 * sp, 0.3, 1.2), dur = sp > 0.25 ? clamp(stride / sp, 0.2, 0.55) : 0.26, sore = this.limp;
    // A limp: the bad foot drags round slowly and turned out, and the good one is snatched forward to get the weight off it.
    const lead = (i: number) => sp > 0.25 ? dur * 0.5 * (1 - 0.7 * sore[1 - i]) : 0;
    if (!this.planted || Math.hypot(this.feet[0].x - x, this.feet[0].z - z) > 2.5) {
      this.feet.forEach((f, i) => { f.x = hx(i); f.z = hz(i); f.yaw = yaw; f.t = -1; f.lift = 0; }); this.planted = true;
    }
    let swinging = false;
    this.feet.forEach((f, i) => {
      if (f.t < 0) return;
      f.t += dt / f.dur;
      const k = Math.min(1, f.t), e = k * k * (3 - 2 * k), tx = hx(i) + vx * lead(i), tz = hz(i) + vz * lead(i), out = yaw + (i ? -0.45 : 0.45) * sore[i];
      f.x = f.ax + (tx - f.ax) * e; f.z = f.az + (tz - f.az) * e; f.yaw = f.ayaw + wrap(out - f.ayaw) * e;
      f.lift = Math.sin(k * Math.PI) * (0.05 + 0.035 * Math.min(sp, 5)) * (1 - 0.8 * sore[i]);
      if (f.t >= 1) { f.t = -1; f.lift = 0; this.dip += 0.004 + sp * 0.006 + this.limp[i] * 0.03; } else swinging = true;
    });
    if (swinging) return;
    let next = -1;
    if (sp > 0.25) next = 1 - this.lastFoot;
    else { let worst = 0.13; this.feet.forEach((f, i) => { const e = Math.hypot(f.x - hx(i), f.z - hz(i)) + Math.abs(wrap(f.yaw - yaw - (i ? -0.45 : 0.45) * sore[i])) * 0.25; if (e > worst) { worst = e; next = i; } }); }
    if (next < 0) return;
    const f = this.feet[next]; f.t = 0; f.dur = dur * (1 - 0.45 * sore[1 - next]) * (1 + 0.4 * sore[next]); f.ax = f.x; f.az = f.z; f.ayaw = f.yaw; this.lastFoot = next;
  }
}
