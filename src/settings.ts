// Every setting and every key, and what they are set to. To add a setting, add a line to SETTINGS and read it with opt();
// to add a key, add a line to ACTIONS. The menu, the search and saving all work from these two lists.

export type Tab = 'sound' | 'graphics' | 'camera' | 'play' | 'keys';
export const TABS: [Tab, string][] = [['sound', 'Sound'], ['graphics', 'Graphics'], ['camera', 'Camera'], ['play', 'Gameplay'], ['keys', 'Keys']];

interface Base { tab: Tab; name: string; note: string; /** other words people might search for */ words?: string }
export interface Slide extends Base { kind: 'slide'; def: number; min: number; max: number; step: number }
export interface Switch extends Base { kind: 'switch'; def: boolean }
export interface Pick extends Base { kind: 'pick'; def: string; of: Record<string, string> }
export type Setting = Slide | Switch | Pick;
const slide = (tab: Tab, name: string, note: string, words = '', def = 100, min = 0, max = 100, step = 5): Slide => ({ kind: 'slide', tab, name, note, words, def, min, max, step });
const on = (tab: Tab, name: string, note: string, words = '', def = true): Switch => ({ kind: 'switch', tab, name, note, words, def });
const pick = <K extends string>(tab: Tab, name: string, note: string, words: string, def: NoInfer<K>, of: Record<K, string>): Pick => ({ kind: 'pick', tab, name, note, words, def, of });

export const SETTINGS = {
  volume: slide('sound', 'Main volume', 'Everything at once.', 'loud quiet audio master mute'),
  guns: slide('sound', 'Guns and explosions', 'Shots, blasts, reloading and casings.', 'volume loud weapon shooting gunshot'),
  zombies: slide('sound', 'Zombies', 'Groans, screams and hits.', 'volume loud growl dead'),
  steps: slide('sound', 'Footsteps', 'Yours, your friends\' and theirs.', 'volume loud walking feet'),
  world: slide('sound', 'World', 'Wind, rain, fire, generators, doors and breaking things.', 'volume loud ambient weather thunder building'),
  alerts: slide('sound', 'Alerts', 'The night siren, pings and rescue calls.', 'volume loud siren dusk warning radio'),
  hush: on('sound', 'Mute in the background', 'Silent while you are in another window or tab.', 'focus alt tab', false),

  quality: pick('graphics', 'Quality', 'Sets everything below in one go.', 'preset performance lag fps slow', 'high', { lowest: 'Lowest', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', custom: 'Custom' }),
  auto: on('graphics', 'Automatic quality', 'Lowers the quality by itself if the game runs slowly. Changing anything here by hand turns it off.', 'performance lag fps adjust detect'),
  sharp: slide('graphics', 'Resolution', 'Lower runs faster and looks softer. The biggest help if the game lags.', 'performance lag fps scale pixels sharpness render', 100, 35, 130),
  shadows: pick('graphics', 'Shadows', 'How crisp shadows are.', 'performance lag fps', 'high', { off: 'None', low: 'Soft', medium: 'Medium', high: 'Crisp', ultra: 'Finest' }),
  plants: pick('graphics', 'Grass and flowers', 'How many plants that are only for looks. Anything you can hide in is always there.', 'performance lag fps foliage density weeds fields', 'all', { few: 'Few', some: 'Some', all: 'All' }),
  smooth: on('graphics', 'Smooth edges', 'Takes the jagged steps off edges.', 'antialiasing aa msaa performance lag fps jaggies'),
  glow: on('graphics', 'Glow', 'Light spills around fires, lamps and muzzle flashes.', 'bloom performance lag fps'),
  simple: on('graphics', 'Simple effects', 'Harder shadow edges in the dark, still fog, no grain and less rain. For slow computers.', 'performance lag fps weak', false),
  bright: slide('graphics', 'Brightness', 'Turn it up if nights are too dark on your screen.', 'gamma exposure dark night light', 100, 60, 160),
  grain: slide('graphics', 'Film grain', 'The faint speckle over the picture.', 'noise static'),
  cap: pick('graphics', 'Frame rate limit', 'Keeps a computer cooler and quieter.', 'fps performance heat battery max', 'off', { off: 'None', f144: '144', f120: '120', f60: '60', f30: '30' }),
  fps: on('graphics', 'Show frame rate', 'A small counter in the top right corner.', 'fps counter performance', false),

  shake: slide('camera', 'Screen shake', 'From explosions, crashes and hits.', 'motion sickness wobble', 100, 0, 150),
  kick: slide('camera', 'Gun kick', 'How far the camera jumps when you shoot. Your aim is the same either way.', 'recoil shake motion sickness', 100, 0, 150),
  sway: slide('camera', 'Walking sway', 'The camera riding on your steps.', 'bob motion sickness'),
  flash: slide('camera', 'Bright flashes', 'Explosion glare and lightning.', 'epilepsy photosensitive strobe'),
  zoom: slide('camera', 'Zoom speed', 'How far each turn of the mouse wheel goes.', 'scroll wheel sensitivity', 100, 25, 300),
  flip: on('camera', 'Reverse zoom', 'Swaps which way the wheel zooms.', 'invert scroll wheel', false),
  scope: slide('camera', 'Scope speed', 'Mouse speed while looking through the rifle scope.', 'mouse sensitivity sniper aim', 100, 25, 300),

  crouch: pick('play', 'Crouch', 'Press once to switch, or only while held.', 'toggle hold', 'tap', { tap: 'Press', hold: 'Hold' }),
  aim: pick('play', 'Shoulder weapon', 'Press once to switch, or only while held.', 'toggle hold ads aiming', 'hold', { tap: 'Press', hold: 'Hold' }),
  down: pick('play', 'Aim down', 'Press once to switch, or only while held.', 'toggle hold look ground', 'tap', { tap: 'Press', hold: 'Hold' }),
  compass: on('play', 'Compass', 'The strip along the top that points to your markers.', 'markers direction north heading hud'),
  why: on('play', 'Why they come', 'A short line and a marker when noise, blood or a cry draws zombies your way.', 'hint noise smell scent blood gore trail wound stealth hud'),
  questhud: on('play', 'Quests on screen', 'The main quest and your side quests, top left. The journal always has them.', 'quest objective log job hud'),
  mapat: pick('play', 'Map position', 'Beside you, so you can see what is coming, or bigger and in the middle.', 'layout size side centre center screen', 'side', { side: 'Beside you', middle: 'Middle' }),
  mapsee: on('play', 'See-through map', 'Fades the paper so the game shows behind it. Names, icons, roads and Xs stay solid.', 'transparent opacity clear', false),
  mapfade: slide('play', 'How see-through', 'For the see-through map. Higher shows more of the game.', 'transparent opacity map fade', 50, 10, 90),
  xs: on('play', 'Xs on the map', 'The painted X on buildings you have searched. Right click one on the map to remove just that one.', 'searched buildings cross marker looted'),
  hud: slide('play', 'Size of on-screen info', 'Health, ammo, prompts and messages.', 'hud ui text scale bigger interface', 100, 80, 130),
} satisfies Record<string, Setting>;
export type Id = keyof typeof SETTINGS;
export type Vals = { -readonly [K in Id]: (typeof SETTINGS)[K] extends { kind: 'slide' } ? number : (typeof SETTINGS)[K] extends { kind: 'switch' } ? boolean : string };
export const IDS = Object.keys(SETTINGS) as Id[];

/** What each quality level sets. High is how the game has always looked. */
export const LEVELS: Record<string, Partial<Vals>> = {
  lowest: { sharp: 40, shadows: 'off', plants: 'few', smooth: false, glow: false, simple: true },
  low: { sharp: 65, shadows: 'low', plants: 'few', smooth: false, glow: false, simple: false },
  medium: { sharp: 85, shadows: 'medium', plants: 'some', smooth: true, glow: true, simple: false },
  high: { sharp: 100, shadows: 'high', plants: 'all', smooth: true, glow: true, simple: false },
  ultra: { sharp: 130, shadows: 'ultra', plants: 'all', smooth: true, glow: true, simple: false },
};
/** Changing one of these by hand turns automatic quality off. */
const BY_HAND = ['quality', 'sharp', 'shadows', 'plants', 'smooth', 'glow', 'simple', 'grain'] as const;

/** Everything a key can do. `key` is both the key it starts on and the name the rest of the code knows it by, so game code never sees a changed key. */
export interface Action { key: string; group: string; name: string; words?: string }
const group = (g: string, l: [string, string, string?][]): Action[] => l.map(([key, name, words]) => ({ key, group: g, name, words }));
export const ACTIONS: Action[] = [
  ...group('Moving', [['KeyW', 'Move up', 'forward walk'], ['KeyA', 'Move left', 'walk'], ['KeyS', 'Move down', 'back walk'], ['KeyD', 'Move right', 'walk'], ['ShiftLeft', 'Sprint', 'run'], ['KeyC', 'Crouch', 'duck sneak'], ['KeyZ', 'Go prone', 'lie down crawl'], ['KeyX', 'Slow walk', 'quiet sneak'], ['AltLeft', 'Lean (with left or right)', 'peek'], ['Space', 'Vault, or let go', 'jump climb fence window rope drag body']]),
  ...group('Fighting', [['Mouse0', 'Fire', 'shoot attack'], ['Mouse2', 'Shoulder weapon', 'aim ads'], ['Mouse1', 'Aim down at the ground', 'look'], ['KeyR', 'Reload, clear a jam, or turn what you place', 'magazine rotate'], ['KeyT', 'Check magazine', 'ammo'], ['KeyB', 'Fire mode', 'auto semi burst'], ['KeyV', 'Shove or strike', 'melee takedown knife'], ['KeyY', 'Rifle scope', 'sniper'], ['KeyG', 'Throw (hold to choose)', 'grenade molotov'], ['KeyU', 'Throw a bottle', 'lure distract'], ['Digit1', 'First gun', 'weapon'], ['Digit2', 'Second gun', 'weapon'], ['Digit3', 'Third gun', 'weapon pistol']]),
  ...group('Hands and healing', [['KeyE', 'Use, search, open or repair', 'interact loot door drag burn body'], ['KeyF', 'Flashlight', 'torch light'], ['KeyQ', 'Item wheel (hold)', 'medicine defences'], ['KeyH', 'Bandage', 'heal bleed'], ['KeyK', 'Take painkillers', 'pills heal'], ['KeyL', 'Repack magazines', 'ammo'], ['KeyN', 'Place something', 'build defences']]),
  ...group('Screens', [['Tab', 'Backpack and building', 'inventory craft'], ['KeyM', 'Map'], ['Home', 'Map: back to yourself', 'center centre jump'], ['KeyO', 'Map: see-through on or off', 'transparent opacity'], ['KeyJ', 'Journal', 'notes story'], ['Digit4', 'Ping for your team', 'mark'], ['Equal', 'Zoom in', 'camera wheel'], ['Minus', 'Zoom out', 'camera wheel'], ['Backquote', 'Dev tools', 'cheats']]),
];
const HOME = new Map(ACTIONS.map(a => [a.key, a]));
/** Second keys that work as long as nothing else has been put on them. */
const ALSO: Record<string, string> = { AltRight: 'AltLeft', KeyI: 'Tab', F1: 'Backquote', KeyP: 'Escape' };

const NAMES: Record<string, string> = { Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', AltLeft: 'Alt', AltRight: 'Right Alt', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', IntlBackslash: '\\', CapsLock: 'Caps Lock', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', PageUp: 'Page Up', PageDown: 'Page Down' };
/** What is printed on a key. */
export const keyName = (code: string) => NAMES[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad(.+)/, 'Num $1');
/** Why a key can't be used, if it can't. */
export const unusable = (code: string) => !code ? 'The game can\'t read that key.' : code === 'Escape' ? 'Esc always pauses.' : /^(F5|F11|F12|Meta.*|ContextMenu|PrintScreen)$/.test(code) ? `${keyName(code)} belongs to the browser or Windows.` : '';

const KEY = 'holdout.settings';
const fits = (s: Setting, v: unknown) => s.kind === 'slide' ? typeof v === 'number' && Number.isFinite(v) : s.kind === 'switch' ? typeof v === 'boolean' : typeof v === 'string' && Object.hasOwn(s.of, v);

export class Settings {
  private vals = {} as Vals; private keys = new Map<string, string>(); private back = new Map<string, string>(); private on: ((id: Id | 'keys') => void)[] = [];
  /** `store` is where it is kept: the browser's storage in the game, nothing in tests. */
  private store: Store | null;
  constructor(store: Store | null = null) { this.store = store; let d: unknown = null; try { d = JSON.parse(store?.getItem(KEY) ?? 'null'); } catch { /* unreadable: start afresh */ } this.load(d); }
  /** Take in saved settings, dropping anything that no longer makes sense. */
  load(d: any) {
    for (const id of IDS) { const s: Setting = SETTINGS[id], v = d?.set?.[id]; (this.vals as any)[id] = fits(s, v) ? s.kind === 'slide' ? Math.max(s.min, Math.min(s.max, v)) : v : s.def; }
    this.keys = new Map(ACTIONS.map(a => [a.key, a.key])); const used = new Set<string>(), saved = d?.keys && typeof d.keys === 'object' ? d.keys : {};
    const want = new Map(ACTIONS.map(a => [a.key, typeof saved[a.key] === 'string' && !unusable(saved[a.key]) ? saved[a.key] as string : a.key]));
    for (const k of want.values()) used.add(k);
    if (used.size === want.size) this.keys = want; // two actions on one key: a broken save, so keep the usual keys
    // Saves from before automatic quality: whoever had chosen their own graphics keeps them.
    if (d && d.v !== 2 && BY_HAND.some(id => d.set?.[id] !== undefined)) this.vals.auto = false;
    this.turn();
  }
  private turn() { this.back = new Map([...this.keys].map(([a, k]) => [k, a])); }
  private save() {
    const set: Record<string, unknown> = {}, keys: Record<string, string> = {}; for (const id of IDS) if (this.vals[id] !== SETTINGS[id].def) set[id] = this.vals[id]; for (const [a, k] of this.keys) if (a !== k) keys[a] = k;
    try { this.store?.setItem(KEY, JSON.stringify({ v: 2, set, keys })); } catch { /* private window */ }
  }
  /** Another page of ours saved (the practice frame): take it in and tell the listeners, without saving it back. */
  sync(key: string | null, json: string | null) {
    if (key !== KEY) return; let d: unknown; try { d = JSON.parse(json ?? 'null'); } catch { return; }
    const was = IDS.map(id => this.vals[id]), keys = [...this.keys].join(); this.load(d);
    const changed: (Id | 'keys')[] = IDS.filter((id, i) => this.vals[id] !== was[i]); if ([...this.keys].join() !== keys) changed.push('keys');
    for (const id of changed) for (const f of this.on) f(id);
  }
  onChange(f: (id: Id | 'keys') => void) { this.on.push(f); }
  private tell(id: Id | 'keys') { this.save(); for (const f of this.on) f(id); }
  get<K extends Id>(id: K): Vals[K] { return this.vals[id]; }
  set<K extends Id>(id: K, v: Vals[K]) {
    const s: Setting = SETTINGS[id]; if (!fits(s, v)) return; if (s.kind === 'slide') v = Math.max(s.min, Math.min(s.max, v as number)) as Vals[K];
    if ((BY_HAND as readonly Id[]).includes(id) && this.vals.auto) { this.vals.auto = false; this.tell('auto'); } // even picking what is already picked
    if (this.vals[id] === v) return; this.vals[id] = v;
    if (id === 'quality') this.apply(v as string);
    if (id === 'auto' && v) this.autoSet('high'); // switched back on: start from High again
    if (id !== 'quality' && id in LEVELS.high) { const q = Object.keys(LEVELS).find(l => Object.entries(LEVELS[l]).every(([k, w]) => (this.vals as any)[k] === w)) ?? 'custom'; if (q !== this.vals.quality) { this.vals.quality = q; this.tell('quality'); } }
    this.tell(id);
  }
  private apply(level: string) { for (const [k, q] of Object.entries(LEVELS[level] ?? {})) if ((this.vals as any)[k] !== q) { (this.vals as any)[k] = q; this.tell(k as Id); } }
  /** The game's own choice of quality: only while automatic is on, and it leaves it on. */
  autoSet(level: string) { if (!this.vals.auto || !LEVELS[level]) return; const was = this.vals.quality; this.vals.quality = level; this.apply(level); if (was !== level) this.tell('quality'); }
  /** Has this been moved from where it started? */
  changed(id: Id) { return this.vals[id] !== SETTINGS[id].def; }
  /** The key an action is on now. */
  keyOf(a: string) { return this.keys.get(a) ?? a; }
  /** Put an action on a key. If another action had it, the two trade places, so nothing is left without a key. Gives back that other action. */
  bind(a: string, code: string): Action | null {
    if (!this.keys.has(a) || unusable(code)) return null; const was = this.keys.get(a)!, other = this.back.get(code); if (other === a) return null;
    this.keys.set(a, code); if (other) this.keys.set(other, was); this.turn(); this.tell('keys'); return other ? HOME.get(other)! : null;
  }
  /** The name the game knows a pressed key by: the action on it, or '' for a key whose usual action has moved away. */
  action(code: string) { const a = this.back.get(code); if (a) return a; if (ALSO[code]) return ALSO[code]; return HOME.has(code) ? '' : code; }
  reset(tab: Tab) { if (tab === 'keys') { this.keys = new Map(ACTIONS.map(a => [a.key, a.key])); this.turn(); this.tell('keys'); } for (const id of IDS) if (SETTINGS[id].tab === tab) this.set(id, SETTINGS[id].def as never); if (tab === 'graphics') this.set('auto', true); }
  /** Swap key names in on-screen text for the ones in use: <kbd>R</kbd> anywhere. */
  tags(html: string) { return html.replace(/<kbd>([^<]+)<\/kbd>/g, (m, n) => { const a = BYNAME.get(n); return a ? `<kbd>${esc(keyName(this.keyOf(a)))}</kbd>` : m; }); }
  /** The same for plain sentences: "press R", "hold E", "(Tab)", "Space to let go". */
  words(s: string) {
    const to = (n: string) => { const a = BYNAME.get(n); return a ? keyName(this.keyOf(a)) : n; };
    return s.replace(/\b(press|hold|tap) ([A-Z]|Space|Tab)\b/gi, (m, v, n) => BYNAME.has(n) ? `${v} ${to(n)}` : m).replace(/\(([A-Z]|Tab)\)/g, (_, n) => `(${to(n)})`).replace(/\b(Space|J) to (?=let|read)/g, (_, n) => `${to(n)} to `);
  }
}
type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const BYNAME = new Map(ACTIONS.map(a => [keyName(a.key), a.key]));

// --- search -------------------------------------------------------------------------------------------------
/** One letter wrong, missing, extra or swapped still counts, in words long enough to be sure. */
function near(a: string, b: string) {
  if (a.length < 4) return false; b = b.slice(0, a.length + 1); // b may only be partly typed
  for (const t of [b, b.slice(0, a.length), b.slice(0, a.length - 1)]) {
    if (Math.abs(a.length - t.length) > 1) continue; let i = 0; while (i < a.length && a[i] === t[i]) i++;
    if (a.slice(i + 1) === t.slice(i + 1) || a.slice(i + 1) === t.slice(i) || a.slice(i) === t.slice(i + 1) || (a[i] === t[i + 1] && a[i + 1] === t[i] && a.slice(i + 2) === t.slice(i + 2))) return true;
  }
  return false;
}
/** How well something fits what was typed: 0 is not at all. Every word typed has to be found somewhere. */
export function score(q: string, name: string, more: string, key = '') {
  const split = (s: string) => s.toLowerCase().split(/[^a-z0-9'`\-=[\];,./\\]+/).filter(Boolean), typed = split(q); if (!typed.length) return 0; const N = split(name), M = split(more); let sum = 0;
  if (key && q.trim().toLowerCase() === key.toLowerCase()) return 100;
  for (const t of typed) { const s = N.some(w => w === t) ? 10 : N.some(w => w.startsWith(t)) ? 8 : M.some(w => w.startsWith(t)) ? 4 : t.length > 2 && N.some(w => w.includes(t)) ? 3 : N.some(w => near(t, w)) ? 2 : M.some(w => near(t, w)) ? 1 : 0; if (!s) return 0; sum += s; }
  return sum / typed.length;
}

export const settings = new Settings(typeof localStorage === 'undefined' ? null : safe());
function safe(): Store | null { try { return localStorage; } catch { return null; } }
export const opt = <K extends Id>(id: K) => settings.get(id);
