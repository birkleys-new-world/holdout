// Wet ground and lying snow on screen: a small map of the soil around the camera, which the ground and roof shaders read.
import * as THREE from 'three';
import type { Sim } from '../sim/sim.ts';

/** Texels a side, metres each, and seconds between redraws. */
const N = 32, CELL = 5, EVERY = 0.25;
const data = new Uint8Array(N * N * 2), tex = new THREE.DataTexture(data, N, N, THREE.RGFormat, THREE.UnsignedByteType);
tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
/** Shared by every material that shows it. uSoilAt: corner x, z, width in metres, and 1 while anything is wet or white. */
export const SOIL = { uSoil: { value: tex }, uSoilAt: { value: new THREE.Vector4(0, 0, N * CELL, 0) }, /** how much wet ground darkens and shines: less by night, not at all in a lightning flash, which lights everything */ uWet: { value: 1 } };
/** red: how wet; green: how deep the snow. */
export const SOIL_GLSL = `uniform sampler2D uSoil; uniform vec4 uSoilAt; uniform float uWet;
  vec2 soilAt(vec2 w){ return texture2D(uSoil, (w - uSoilAt.xy) / uSoilAt.z).rg; }
  float sh1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(sh1(i), sh1(i+vec2(1,0)), f.x), mix(sh1(i+vec2(0,1)), sh1(i+vec2(1,1)), f.x), f.y); }
  /** How much of a spot the snow covers: it comes in patches and fills in as it deepens. */
  float snowCover(float depth, vec2 w){ float n = sn(w * .35) * .6 + sn(w * 1.9) * .4; return smoothstep(n * .55, n * .55 + .25, depth); }`;
export const SNOW_RGB = 'vec3(.36, .4, .47)';

/** Snow on whatever faces up: roofs. */
export function snowOnTop(mat: THREE.MeshStandardMaterial) {
  const before = mat.onBeforeCompile.bind(mat), key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    before(sh, r); Object.assign(sh.uniforms, SOIL);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSnow;').replace('#include <fog_vertex>', '#include <fog_vertex>\n vSnow = vec3((modelMatrix * vec4(transformed, 1.)).xz, normalize(mat3(modelMatrix) * objectNormal).y);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSnow; ${SOIL_GLSL}`).replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
      if (uSoilAt.w > 0. && abs(vSnow.z) > .3) { vec2 s = soilAt(vSnow.xy); diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .2 * s.r * uWet), ${SNOW_RGB}, snowCover(s.g, vSnow.xy) * .92); }`);
  };
  mat.customProgramCacheKey = () => 'snow' + key; return mat;
}

/** Keeps the map centred on the camera. x, z are on the map as drawn, so every storey reads the ground below it. */
export class SoilMap {
  private t = EVERY;
  update(sim: Sim, dt: number, x: number, z: number, now: boolean) {
    const at = SOIL.uSoilAt.value, x0 = (Math.round(x / CELL) - N / 2) * CELL, z0 = (Math.round(z / CELL) - N / 2) * CELL;
    if ((this.t += dt) < EVERY && !now && x0 === at.x && z0 === at.y) return;
    this.t = 0; let any = 0;
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 2) {
      const s = sim.soil(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL), wet = Math.round(s.wet * 255), deep = Math.round(s.depth * 255);
      data[k] = wet; data[k + 1] = deep; if (wet > 8 || deep > 8) any = 1;
    }
    at.set(x0, z0, N * CELL, any); tex.needsUpdate = true;
  }
}
