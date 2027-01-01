import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LEVELS, Settings, SETTINGS, type Id, type Pick, type Slide } from '../src/settings.ts';
import { AutoQuality, STEPS } from '../src/view/autoquality.ts';
import { shortGpu, softwareGpu, softwareNote } from '../src/view/gpu.ts';

// --- the controller, on a clock of our own ---
function rig(level = 'high') {
  let t = 0; const a = new AutoQuality(() => t), steps: [number, string][] = [];
  const r = {
    a, steps, get level() { return level; },
    /** secs of frames at this rate. share: how much of each frame is our own code. */
    run(fps: number, secs: number, { share = 0.1, cap = 0, active = true } = {}) {
      const ms = 1000 / fps; for (const end = t + secs * 1000; t < end;) { t += ms; const to = a.frame(level, active, ms * share, cap); if (to) { level = to; steps.push([t / 1000, to]); } }
      return r;
    },
    hitch(ms: number) { t += ms; const to = a.frame(level, true, 5); assert.equal(to, null); return r; },
  };
  return r;
}

test('7 fps reaches Lowest within about ten seconds', () => {
  const r = rig().run(7, 11); assert.equal(r.level, 'lowest'); assert.ok(r.steps.at(-1)![0] <= 10, `${r.steps}`);
  assert.equal(rig('ultra').run(7, 11).level, 'lowest');
  r.run(7, 30); assert.equal(r.a.why, 'floor'); assert.equal(r.steps.length, 1);
});
test('a merely slow machine goes down one level at a time, with a pause between', () => {
  const r = rig().run(30, 60); assert.deepEqual(r.steps.map(s => s[1]), ['medium', 'low', 'lowest']);
  for (let i = 1; i < r.steps.length; i++) assert.ok(r.steps[i][0] - r.steps[i - 1][0] >= 7 - 0.1, `${r.steps}`);
});
test('60 fps never moves, nor does 40', () => { assert.equal(rig().run(60, 300).steps.length, 0); assert.equal(rig().run(40, 300).steps.length, 0); });
test('a 2 s loading spike does not move it, wherever it falls', () => {
  for (const fps of [2, 5, 12, 20]) for (let k = 0; k < 20; k++) assert.equal(rig().run(60, 4 + k * 0.05).run(fps, 2).run(60, 10).steps.length, 0, `${fps} fps at ${k}`);
  assert.equal(rig().run(60, 5).hitch(2000).run(60, 5).hitch(9000).run(60, 5).steps.length, 0);
  assert.equal(rig().run(5, 2).run(60, 20).steps.length, 0, 'slow while the world loads');
});
test('the frame rate limit is not slowness', () => {
  assert.equal(rig().run(30, 120, { cap: 30 }).steps.length, 0); assert.equal(rig().run(60, 120, { cap: 60 }).steps.length, 0);
  assert.equal(rig().run(7, 20, { cap: 30 }).level, 'lowest');
});
test('menus, intro, loading and hidden tabs do not count', () => {
  assert.equal(rig().run(5, 60, { active: false }).steps.length, 0);
  const r = rig(); for (let i = 0; i < 10; i++) r.run(7, 3).run(7, 1, { active: false }); assert.equal(r.steps.length, 0);
});
test('waiting on the graphics card looks like our own code, so it still goes down, and only then blames the processor', () => {
  const r = rig().run(7, 11, { share: 0.85 }); assert.equal(r.level, 'lowest'); assert.equal(r.a.why, ''); r.run(7, 30, { share: 0.85 }); assert.equal(r.steps.length, 1); assert.equal(r.a.why, 'cpu');
  r.run(60, 3); assert.equal(r.a.why, '');
});
test('it never goes up, and leaves a hand-made mix alone', () => {
  const r = rig().run(7, 12); const n = r.steps.length; r.run(144, 600).run(7, 20).run(144, 60); assert.equal(r.level, 'lowest'); assert.equal(r.steps.length, n);
  assert.equal(rig('custom').run(7, 30).steps.length, 0);
});

// --- which card ---
test('software drawing is recognised from real renderer names', () => {
  for (const s of [
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'Google SwiftShader',
    'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'llvmpipe (LLVM 15.0.7, 256 bits)',
    'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11-WARP)',
  ]) assert.ok(softwareGpu(s), s);
  for (const s of [
    'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D9Ex vs_3_0 ps_3_0, igdumd64.dll)',
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', 'Mesa Intel(R) UHD Graphics (CML GT2)', '',
  ]) assert.ok(!softwareGpu(s), s);
  assert.equal(shortGpu('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'Intel(R) UHD Graphics 620, D3D11');
  assert.equal(shortGpu('ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)'), 'Apple M1, Metal');
  assert.equal(shortGpu('llvmpipe (LLVM 15.0.7, 256 bits)'), 'llvmpipe (LLVM 15.0.7, 256 bits)');
  assert.ok(softwareGpu(shortGpu('ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)')));
});
test('the advice fits where the game is running', () => {
  assert.match(softwareNote('Mozilla/5.0 Chrome/140 Edg/140'), /graphics acceleration/); assert.match(softwareNote('Mozilla/5.0 HoldoutDesktop/1.0 Electron'), /driver/);
  assert.doesNotMatch(softwareNote('HoldoutDesktop/1.0'), /Chrome/);
});

// --- settings ---
const store = (saved?: string) => { const m = new Map<string, string>(saved ? [['holdout.settings', saved]] : []); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
test('old saves load, mean the same, and a hand-picked picture is left alone', () => {
  const low = new Settings(store('{"set":{"quality":"low","sharp":65,"shadows":"low","plants":"few","smooth":false,"glow":false},"keys":{}}'));
  assert.equal(low.get('quality'), 'low'); for (const [k, v] of Object.entries(LEVELS.low)) assert.equal(low.get(k as Id), v, k); assert.equal(low.get('auto'), false);
  const custom = new Settings(store('{"set":{"quality":"custom","sharp":50}}')); assert.equal(custom.get('sharp'), 50); assert.equal(custom.get('auto'), false);
  assert.equal(new Settings(store('{"set":{"grain":0}}')).get('auto'), false);
  const other = new Settings(store('{"set":{"volume":40,"fps":true,"cap":"f30","bright":120},"keys":{}}')); assert.equal(other.get('auto'), true); assert.equal(other.get('quality'), 'high'); assert.equal(other.get('volume'), 40);
  assert.equal(new Settings(store()).get('auto'), true);
});
test('automatic quality is remembered and stays on; a choice by hand turns it off', () => {
  const at = store(), s = new Settings(at), heard: string[] = []; s.onChange(id => heard.push(id)); s.autoSet('lowest');
  for (const [k, v] of Object.entries(LEVELS.lowest)) assert.equal(s.get(k as Id), v, k); assert.equal(s.get('quality'), 'lowest'); assert.equal(s.get('auto'), true); assert.ok(heard.includes('shadows') && heard.includes('quality'));
  const b = new Settings(at); assert.equal(b.get('quality'), 'lowest'); assert.equal(b.get('auto'), true);
  b.set('fps', true); b.set('bright', 120); b.set('cap', 'f60'); assert.equal(b.get('auto'), true);
  b.set('quality', 'lowest'); assert.equal(b.get('auto'), false, 'even picking the level it is on');
  b.autoSet('low'); assert.equal(b.get('quality'), 'lowest'); assert.equal(new Settings(at).get('auto'), false);
  b.set('auto', true); assert.equal(b.get('quality'), 'high'); assert.equal(b.get('auto'), true);
  b.set('sharp', 55); assert.equal(b.get('auto'), false); assert.equal(b.get('quality'), 'custom');
  b.reset('graphics'); assert.equal(b.get('auto'), true); assert.equal(b.get('quality'), 'high');
});

test('level tables', () => {
  assert.deepEqual(Object.keys(LEVELS).sort(), [...STEPS].sort());
  for (const [name, l] of Object.entries(LEVELS)) { assert.deepEqual(Object.keys(l).sort(), Object.keys(LEVELS.high).sort(), name); const s = new Settings(); s.set('quality', name); assert.equal(s.get('quality'), name); }
  assert.deepEqual(LEVELS.high, { sharp: 100, shadows: 'high', plants: 'all', smooth: true, glow: true, simple: false });
  assert.deepEqual(LEVELS.lowest, { sharp: 40, shadows: 'off', plants: 'few', smooth: false, glow: false, simple: true });
  assert.ok((SETTINGS.sharp as Slide).min <= 40); assert.ok('off' in (SETTINGS.shadows as Pick).of); for (const q of STEPS) assert.ok(q in (SETTINGS.quality as Pick).of);
});

// --- the shader variants, from their source ---
const post = readFileSync(new URL('../src/view/post.ts', import.meta.url), 'utf8');
const template = (has: string) => {
  const t = post.split('fragmentShader: `').slice(1).map(s => s.slice(0, s.indexOf('}`,') + 1)).find(s => s.includes(has)); assert.ok(t, has); return t; // the sight shader has a template inside it
};
/** What the compiler keeps: just enough of the preprocessor for #ifdef, #ifndef, #else, #endif. */
function keep(src: string, defs: string[]) {
  const on: boolean[] = [], out: string[] = [];
  for (const line of src.split('\n')) {
    const m = /^\s*#(ifdef|ifndef|else|endif)\b\s*(\w*)/.exec(line);
    if (!m) { if (on.every(Boolean)) out.push(line); } else if (m[1] === 'else') on.push(!on.pop()); else if (m[1] === 'endif') on.pop(); else on.push(defs.includes(m[2]) === (m[1] === 'ifdef'));
  }
  assert.equal(on.length, 0, 'unbalanced'); return out.join('\n');
}
const count = (s: string, what: string) => s.split(what).length - 1;
test('the sight shader: fewer taps and no noise on simple, the same rules in every variant', () => {
  const src = template('tMask'), full = keep(src, []), low = keep(src, ['SIMPLE', 'NOSHADOW']);
  assert.equal(count(full, 'm(q') - count(full, 'float m(q'), 9); assert.equal(count(low, 'm(q'), 1); assert.match(low, /float v = m\(q\);/);
  assert.equal(count(full, 'texture2D(t, q'), 5); assert.equal(count(low, 'texture2D(t, q'), 1);
  assert.match(full, /n2\(w\.xz/); assert.doesNotMatch(low, /n2\(|h2\(/);
  assert.doesNotMatch(full, /hidden = min\(/); assert.match(low, /hidden = min\(/); assert.match(keep(src, ['SIMPLE']), /^(?![\s\S]*hidden = min\()/);
  // what decides seen or hidden is there, word for word, in both
  const rules = full.split('\n').filter(l => /^\s*(float cone|float beam|if \(uHide|cone = max|for \(int i = 0; i < [48]|float seen|v = max|float R =|vec3 col = mix|float thick|col = mix\(col, air)|if \(uFlood/.test(l));
  assert.ok(rules.length >= 14, `${rules.length}`); for (const l of rules) assert.ok(low.includes(l), l);
  for (const s of [full, low]) assert.match(s, /if \(uFlood\[\$\{i\}\]\.w > \.5\) v = max\(v, lamp\(tLamp\$\{i\}/);
});
test('the last shader keeps pain, dizziness and shockwaves on simple; only grain goes and the blur has fewer taps', () => {
  const src = template('uPain'), full = keep(src, []), low = keep(src, ['SIMPLE']);
  assert.match(full, /#define TAPS 18/); assert.match(low, /#define TAPS 6/); assert.match(full, /h\(vUv \* 900\.\)/); assert.doesNotMatch(low, /h\(vUv \* 900\.\)/);
  for (const u of ['uWave[i]', 'uDizzy > .01', 'uClose > .01', 'uLow * .65', 'uPain * .7', 'uGlare', 'r * .75']) { assert.ok(full.includes(u), u); assert.ok(low.includes(u), u); }
});
