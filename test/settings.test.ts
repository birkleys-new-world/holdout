import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTIONS, IDS, keyName, LEVELS, score, Settings, SETTINGS, type Setting } from '../src/settings.ts';

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
/** What the search finds, best first. */
const find = (q: string, s = new Settings()) => [...IDS.map(id => { const d: Setting = SETTINGS[id]; return { n: d.name, v: score(q, d.name, `${d.note} ${d.words ?? ''}`) }; }), ...ACTIONS.map(a => ({ n: a.name, v: score(q, a.name, a.words ?? '', keyName(s.keyOf(a.key))) }))].filter(x => x.v).sort((a, b) => b.v - a.v).map(x => x.n);

test('settings are remembered, kept in range, and survive a broken save', () => {
  const at = store(), s = new Settings(at); s.set('volume', 40); s.set('zoom', 9999); s.set('crouch', 'nonsense'); s.bind('KeyR', 'KeyO');
  const b = new Settings(at); assert.equal(b.get('volume'), 40); assert.equal(b.get('zoom'), 300); assert.equal(b.get('crouch'), 'tap'); assert.equal(b.keyOf('KeyR'), 'KeyO');
  at.setItem('holdout.settings', '{"set":{"volume":"loud","shake":-5,"gone":1},"keys":{"KeyR":"KeyE","KeyF":"Escape","KeyG":7}}');
  const c = new Settings(at); assert.equal(c.get('volume'), 100); assert.equal(c.get('shake'), 0); for (const a of ACTIONS) assert.equal(c.keyOf(a.key), a.key);
  at.setItem('holdout.settings', '{{{'); assert.equal(new Settings(at).get('volume'), 100);
});

test('changed keys: they trade places, and the old key stops working', () => {
  const s = new Settings(); assert.equal(s.action('KeyR'), 'KeyR'); assert.equal(s.action('KeyI'), 'Tab'); assert.equal(s.action('Digit9'), 'Digit9');
  assert.equal(s.bind('KeyR', 'KeyP'), null); assert.equal(s.action('KeyP'), 'KeyR'); assert.equal(s.action('KeyR'), '');
  assert.equal(s.bind('KeyE', 'KeyF')?.name, 'Flashlight'); assert.equal(s.action('KeyF'), 'KeyE'); assert.equal(s.action('KeyE'), 'KeyF');
  s.bind('Mouse0', 'KeyI'); assert.equal(s.action('KeyI'), 'Mouse0', 'a spare second key gives way'); s.bind('KeyG', 'Mouse4'); assert.equal(s.action('Mouse4'), 'KeyG');
  for (const k of ['Escape', 'F5', 'MetaLeft', '']) { s.bind('KeyT', k); assert.equal(s.keyOf('KeyT'), 'KeyT'); }
  assert.equal(new Set(ACTIONS.map(a => s.keyOf(a.key))).size, ACTIONS.length); s.reset('keys'); for (const a of ACTIONS) assert.equal(s.action(a.key), a.key);
});

test('text on screen names the keys in use', () => {
  const s = new Settings(); s.bind('KeyR', 'KeyP'); s.bind('Space', 'Mouse4'); s.bind('KeyE', 'KeyF');
  assert.equal(s.tags('<kbd>R</kbd>Turn <kbd>Click</kbd>Take <kbd>LMB</kbd>'), '<kbd>P</kbd>Turn <kbd>Click</kbd>Take <kbd>LMB</kbd>');
  assert.equal(s.words('Jammed: press R to clear it'), 'Jammed: press P to clear it'); assert.equal(s.words('hold E to fill it'), 'hold F to fill it');
  assert.equal(s.words('Dragging R: Space to let go'), 'Dragging R: Mouse 5 to let go'); assert.equal(s.words('Make something from your pack (Tab)'), 'Make something from your pack (Tab)');
});

test('quality sets the rest, and shows Custom once you change one', () => {
  const s = new Settings(), heard: string[] = []; s.onChange(id => heard.push(id)); s.set('quality', 'low');
  for (const [k, v] of Object.entries(LEVELS.low)) assert.equal(s.get(k as 'sharp'), v); assert.ok(heard.includes('shadows'));
  assert.equal(s.get('quality'), 'low'); s.set('glow', true); assert.equal(s.get('quality'), 'custom'); s.set('glow', false); assert.equal(s.get('quality'), 'low'); s.reset('graphics'); assert.equal(s.get('quality'), 'high'); assert.ok(!IDS.some(i => s.changed(i)));
});

test('search finds settings by name, meaning, key and small typos', () => {
  assert.equal(find('volume')[0], 'Main volume'); assert.equal(find('zoom speed')[0], 'Zoom speed'); assert.equal(find('shake')[0], 'Screen shake');
  for (const [q, want] of [['lag', 'Quality'], ['bloom', 'Glow'], ['inventory', 'Backpack and building'], ['siren', 'Alerts'], ['recoil', 'Gun kick'], ['voluem', 'Main volume'], ['shaddows', 'Shadows'], ['flashlght', 'Flashlight'], ['cro', 'Crouch']]) assert.ok(find(q).includes(want), `${q} finds ${want}: ${find(q)}`);
  assert.equal(find('tab')[0], 'Backpack and building'); assert.deepEqual(find('xyzzy'), []); assert.deepEqual(find('  '), []); assert.ok(find('volume').length < 9, 'not everything');
});
