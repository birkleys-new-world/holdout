// All textures are painted at start-up, so the project ships without binary assets.
import * as THREE from 'three';
import { Rng } from '../sim/rng.ts';

const rng = new Rng(77);
const R = (a: number, b: number) => rng.range(a, b);

function canvas(w: number, h = w) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}
function tex(c: HTMLCanvasElement, repeat = false, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, size: number, dark: number, light: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rng.next() < 0.5 ? `rgba(0,0,0,${R(0, dark)})` : `rgba(255,255,255,${R(0, light)})`;
    const s = R(size * 0.4, size);
    g.fillRect(R(0, w), R(0, h), s, s);
  }
}

export function blockTexture(mat: string): THREE.Texture {
  const { c, g } = canvas(128);
  if (mat === 'brick') {
    g.fillStyle = '#6d655c'; g.fillRect(0, 0, 128, 128);
    for (let r = 0; r < 6; r++) for (let i = -1; i < 3; i++) {
      const l = R(0.75, 1.1);
      g.fillStyle = `rgb(${Math.round(142 * l)},${Math.round(76 * l)},${Math.round(60 * l)})`;
      g.fillRect(i * 64 + (r % 2) * 32 + 2, r * 21.33 + 2, 60, 18);
    }
    speckle(g, 128, 128, 700, 3, 0.2, 0.08);
  } else if (mat === 'wood') {
    for (let i = 0; i < 4; i++) {
      const l = R(0.8, 1.1);
      g.fillStyle = `rgb(${Math.round(128 * l)},${Math.round(98 * l)},${Math.round(68 * l)})`; g.fillRect(0, i * 32, 128, 32);
      for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(30,18,8,${R(0.05, 0.25)})`; g.fillRect(0, i * 32 + R(0, 31), 128, R(0.5, 1.6)); }
      g.fillStyle = 'rgba(15,9,4,.75)'; g.fillRect(0, i * 32, 128, 2);
    }
  } else if (mat === 'siding') {
    for (let i = 0; i < 4; i++) {
      const l = R(0.94, 1.02), y = i * 32;
      g.fillStyle = `rgb(${196 * l | 0},${194 * l | 0},${186 * l | 0})`; g.fillRect(0, y, 128, 32);
      g.fillStyle = 'rgba(0,0,0,.38)'; g.fillRect(0, y + 28, 128, 4); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, y, 128, 2);
    }
    speckle(g, 128, 128, 500, 3, 0.14, 0.06);
  } else if (mat === 'sandbag') {
    g.fillStyle = '#4a4332'; g.fillRect(0, 0, 128, 128);
    for (let r = 0; r < 3; r++) for (let i = -1; i < 3; i++) { const l = R(0.85, 1.1); g.fillStyle = `rgb(${138 * l | 0},${122 * l | 0},${88 * l | 0})`; g.beginPath(); g.roundRect(i * 64 + (r % 2) * 32 + 2, r * 42.7 + 2, 60, 38, 15); g.fill(); }
    speckle(g, 128, 128, 900, 2.5, 0.2, 0.1);
  } else if (mat === 'concrete') {
    g.fillStyle = '#8b8d88'; g.fillRect(0, 0, 128, 128); speckle(g, 128, 128, 1800, 4, 0.14, 0.1);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, 128, 2); g.fillRect(0, 0, 2, 128);
  } else if (mat === 'drywall') {
    g.fillStyle = '#b9b39c'; g.fillRect(0, 0, 128, 128); speckle(g, 128, 128, 500, 5, 0.06, 0.06);
  } else {
    g.fillStyle = '#8a8f94'; g.fillRect(0, 0, 128, 128); speckle(g, 128, 128, 500, 3, 0.2, 0.1);
  }
  return tex(c, true);
}

/** One tiling 512 px layer per ground type, in the order of GROUND in worldgen.ts. */
export function groundArray(): THREE.DataArrayTexture {
  const S = 512, kinds = ['grass', 'road', 'dirt', 'lot', 'wood', 'tile', 'concrete', 'forest', 'field', 'tundra', 'bog', 'water', 'gravel'], data = new Uint8Array(S * S * 4 * kinds.length);
  kinds.forEach((kind, layer) => {
    const { c, g } = canvas(S);
    const wrap = (x: number, y: number, r: number, f: (x: number, y: number) => void) => { for (const a of [-S, 0, S]) for (const b of [-S, 0, S]) if (x + a > -r && x + a < S + r && y + b > -r && y + b < S + r) f(x + a, y + b); };
    const blobs = (n: number, r0: number, r1: number, cols: string[], a0: number, a1: number) => { for (let i = 0; i < n; i++) { const r = R(r0, r1), col = rng.pick(cols), al = R(a0, a1); wrap(R(0, S), R(0, S), r, (x, y) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${col},${al})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }); } };
    const base = (col: string) => { g.fillStyle = col; g.fillRect(0, 0, S, S); };
    const flecks = (n: number, dark: string, light: string, w: number, h: number) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rng.next() < 0.5 ? dark : light},${R(0.06, 0.4)})`; g.fillRect(R(0, S), R(0, S), R(1, w), R(1, h)); } };
    const grime = () => blobs(9, 40, 130, ['18,14,10'], 0.06, 0.24);
    switch (kind) {
      case 'grass': base('#3b422b'); blobs(50, 20, 110, ['58,66,40', '44,48,30', '70,70,44', '34,40,24'], 0.1, 0.35); flecks(9000, '20,24,12', '122,128,80', 2.5, 7); break;
      case 'forest': base('#33301f'); blobs(60, 15, 90, ['58,46,28', '34,34,20', '70,54,30', '40,44,26'], 0.12, 0.4); for (let i = 0; i < 2600; i++) { g.save(); g.translate(R(0, S), R(0, S)); g.rotate(R(0, 6.3)); g.fillStyle = `rgba(${rng.pick(['116,76,38', '92,62,34', '132,98,48', '60,44,26'])},${R(0.3, 0.8)})`; g.fillRect(0, 0, R(3, 7), R(2, 4)); g.restore(); } flecks(3000, '14,12,8', '110,100,66', 2, 3); break;
      case 'tundra': base('#4a4a32'); blobs(70, 10, 70, ['92,86,58', '62,58,38', '110,58,40', '150,150,120', '40,46,28'], 0.12, 0.38); flecks(9000, '28,26,16', '186,184,150', 3, 3); break; // moss, lichen, dwarf birch going red
      case 'bog': base('#2f3524'); blobs(40, 20, 100, ['24,30,26', '70,74,40', '48,58,30', '30,36,40'], 0.15, 0.5); blobs(14, 6, 22, ['26,34,38'], 0.4, 0.7); flecks(6000, '16,20,12', '120,124,70', 2, 5); break;
      case 'water': base('#25343b'); blobs(30, 30, 140, ['32,48,56', '20,30,34', '44,60,66'], 0.15, 0.4); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(150,170,175,${R(0.03, 0.12)})`; g.fillRect(R(0, S), R(0, S), R(8, 40), 1); } break;
      case 'gravel': base('#6a675e'); blobs(30, 10, 60, ['90,86,78', '70,66,58', '110,104,94'], 0.1, 0.35); for (let i = 0; i < 16000; i++) { const l = R(60, 170) | 0; g.fillStyle = `rgba(${l},${l - 4},${l - 10},${R(0.3, 0.8)})`; g.beginPath(); g.arc(R(0, S), R(0, S), R(0.8, 2.6), 0, 6.3); g.fill(); } break;
      case 'dirt': base('#5b4c38'); blobs(50, 15, 90, ['88,74,54', '66,54,38', '98,84,62', '52,42,30'], 0.1, 0.4); flecks(5000, '24,18,12', '150,130,100', 3, 3); break;
      case 'field': base('#4f4029'); for (let y = 0; y < S; y += S / 7) { g.fillStyle = 'rgba(28,20,12,.5)'; g.fillRect(0, y, S, S / 18); g.fillStyle = 'rgba(128,102,64,.28)'; g.fillRect(0, y + S / 14, S, S / 22); } blobs(30, 15, 70, ['96,80,50', '52,42,28'], 0.1, 0.3); flecks(5000, '24,18,12', '170,146,92', 5, 2); break;
      case 'road': case 'lot': base(kind === 'road' ? '#3d3f41' : '#4b4d4d'); flecks(11000, '15,15,16', '150,150,145', 3, 3); g.strokeStyle = 'rgba(12,12,13,.6)'; for (let i = 0; i < 4; i++) { let x = R(0, S), y = R(0, S); g.lineWidth = R(1, 2.4); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += R(-36, 36); y += R(-36, 36); g.lineTo(x, y); } g.stroke(); } blobs(7, 25, 80, ['20,20,22', '88,88,84'], 0.1, 0.25); break;
      case 'wood': { const pw = S / 24; for (let r = 0; r < 24; r++) { let x = 0, end = 0; while (x < S) { end = Math.min(S, x + R(130, 300)); if (S - end < 60) end = S; const l = R(0.74, 1.1); g.fillStyle = `rgb(${112 * l | 0},${78 * l | 0},${50 * l | 0})`; g.fillRect(x, r * pw, end - x, pw); for (let k = 0; k < 4; k++) { g.fillStyle = `rgba(35,20,9,${R(0.06, 0.25)})`; g.fillRect(x, r * pw + R(1, pw), end - x, 1); } g.fillStyle = 'rgba(20,11,5,.6)'; g.fillRect(x, r * pw, 1.6, pw); x = end; } g.fillStyle = 'rgba(16,9,4,.6)'; g.fillRect(0, r * pw, S, 1.5); } grime(); break; }
      case 'tile': { const t = S / 10; for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) { const l = ((a + b) % 2 ? 0.66 : 1) * R(0.9, 1.04); g.fillStyle = '#4b4a44'; g.fillRect(a * t, b * t, t, t); g.fillStyle = `rgb(${150 * l | 0},${148 * l | 0},${136 * l | 0})`; g.fillRect(a * t, b * t, t - 1.5, t - 1.5); } grime(); break; }
      default: base('#6b6b66'); flecks(6000, '20,20,20', '200,200,190', 4, 4); g.fillStyle = 'rgba(20,20,20,.4)'; g.fillRect(0, 0, S, 2); g.fillRect(0, 0, 2, S); grime();
    }
    data.set(g.getImageData(0, 0, S, S).data, S * S * 4 * layer);
  });
  const t = new THREE.DataArrayTexture(data, S, S, kinds.length);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Roofing, 4 m across: tinted by the material colour. */
export function roofTexture(kind: 'gable' | 'flat'): THREE.Texture {
  const { c, g } = canvas(512);
  if (kind === 'gable') {
    for (let r = 0; r < 16; r++) for (let i = -1; i < 12; i++) { const l = R(0.7, 1.05) * 235 | 0, x = i * 46.5 + (r % 2) * 23; g.fillStyle = `rgb(${l},${l},${l})`; g.fillRect(x, r * 32, 45, 32); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x, r * 32 + 28, 45, 4); g.fillRect(x + 45, r * 32, 1.5, 32); }
    speckle(g, 512, 512, 5000, 3, 0.16, 0.1);
  } else { g.fillStyle = '#cfcfcc'; g.fillRect(0, 0, 512, 512); speckle(g, 512, 512, 16000, 4, 0.2, 0.16); g.fillStyle = 'rgba(0,0,0,.3)'; for (let i = 0; i < 2; i++) g.fillRect(0, i * 256, 512, 5); }
  const t = tex(c, true); t.repeat.set(0.25, 0.25); return t;
}

export function noiseNormal(size = 256): THREE.Texture {
  const { c, g } = canvas(size);
  const h = new Float32Array(size * size);
  for (let o = 0; o < 4; o++) {
    const n = 16 << o, v = Array.from({ length: n * n }, () => rng.next()), a = 1 / (o + 1);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x / size * n, fy = y / size * n, x0 = fx | 0, y0 = fy | 0, u = fx - x0, w = fy - y0;
      const s = (i: number, j: number) => v[((y0 + j) % n) * n + (x0 + i) % n];
      h[y * size + x] += a * ((s(0, 0) * (1 - u) + s(1, 0) * u) * (1 - w) + (s(0, 1) * (1 - u) + s(1, 1) * u) * w);
    }
  }
  const im = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, dx = h[y * size + (x + 1) % size] - h[i], dy = h[((y + 1) % size) * size + x] - h[i];
    im.data[i * 4] = 128 - dx * 420; im.data[i * 4 + 1] = 128 + dy * 420; im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return tex(c, true, false);
}

export function splatTexture(kind: 'splat' | 'pool' | 'scorch'): THREE.Texture {
  const { c, g } = canvas(256);
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); // alphaMap reads the green channel
  g.translate(128, 128);
  if (kind === 'scorch') {
    for (let i = 0; i < 90; i++) {
      const a = R(0, 6.28), d = R(0, 60), r = R(15, 60), gr = g.createRadialGradient(Math.cos(a) * d, Math.sin(a) * d, 0, Math.cos(a) * d, Math.sin(a) * d, r);
      gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(-128, -128, 256, 256);
    }
  } else {
    g.fillStyle = '#fff';
    const blob = (x: number, y: number, r: number) => {
      g.beginPath();
      for (let i = 0; i <= 18; i++) { const a = i / 18 * 6.283, q = r * (1 + 0.16 * Math.sin(a * 3 + x) + 0.1 * Math.sin(a * 5 + y)); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
      g.fill();
    };
    if (kind === 'pool') { blob(0, 0, 74); for (let i = 0; i < 9; i++) { const a = R(0, 6.28); blob(Math.cos(a) * R(45, 70), Math.sin(a) * R(45, 70), R(15, 38)); } }
    else {
      blob(0, 0, R(22, 32));
      for (let i = 0; i < 46; i++) { const a = R(0, 6.28), d = R(22, 112); blob(Math.cos(a) * d, Math.sin(a) * d, R(1.5, 11) * (1.15 - d / 130)); }
      for (let i = 0; i < 9; i++) { const a = R(0, 6.28); g.lineWidth = R(2, 6); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * R(40, 90), Math.sin(a) * R(40, 90)); g.stroke(); }
    }
  }
  return tex(c, false, false);
}

export function flashlightCookie(): THREE.Texture {
  const { c, g } = canvas(256);
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 126);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.28, '#e9e6dc'); gr.addColorStop(0.36, '#98958c'); gr.addColorStop(0.8, '#4d4b47'); gr.addColorStop(1, '#000');
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return tex(c);
}
