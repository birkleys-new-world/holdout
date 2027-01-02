import { CarView } from './view/cars.ts';
import { MissionView } from './view/missions.ts';
import { QuestView } from './view/quests.ts';
import RAPIER from '@dimforge/rapier3d-compat';
import { Compass } from './view/compass.ts';
import { SignView } from './view/signs.ts';
import * as THREE from 'three';
import { PLAYER, TICK, weapon, type GunId, heavy } from './sim/config.ts';
import { WRECK } from './sim/wrecks.ts';
import { cellAt, cellX, cellZ } from './sim/structures.ts';
import { nearestSiren } from './sim/sirens.ts';
import { emptyInput, eyeY, gunOf, gunY, headOf, type Player, type PlayerInput } from './sim/player.ts';
import { Connection, invite, isCoop, readSeed } from './net/lobby.ts';
import { playIntro, type IntroRun } from './view/intro.ts';
import { Camp } from './view/camp.ts';
import { loadMotion } from './view/motion.ts';
import { PRESETS, SLOTS } from './sim/cosmetics.ts';
import { Locker } from './view/locker.ts';
import { MAX_PLAYERS } from './net/protocol.ts';
import { Replica } from './net/replica.ts';
import { pickZombie } from './sim/ballistics.ts';
import { clamp, wrap } from './sim/rng.ts';
import { Sim } from './sim/sim.ts';
import { beamAngle, DeadView, PlayerView } from './view/actors.ts';
import { Audio } from './view/audio.ts';
import { Fx } from './view/fx.ts';
import { GoreView } from './view/gore.ts';
import { FireView } from './view/fire.ts';
import { Weather } from './view/weather.ts';
import { WaterView } from './view/water.ts';
import { WildlifeView } from './view/wildlife.ts';
import { DogView } from './view/dog.ts';
import { feltBy } from './sim/exposure.ts';
import { TrackView } from './view/tracks.ts';
import { Hud } from './view/hud.ts';
import { Panels, placeables } from './view/panels.ts';
import { bedOf, SleepView } from './view/sleep.ts';
import { FLOOD, isPlaceable, REACH, turnsOf, whyNot } from './sim/builds.ts';
import { Wheel } from './view/wheel.ts';
import { countOf, ITEMS } from './sim/items.ts';
import { Pipeline } from './view/post.ts';
import { flashlightCookie } from './view/textures.ts';
import { WorldView } from './view/worldview.ts';
import { StoryView } from './view/story.ts';
import { partner } from './sim/carry.ts';
import { effects } from './sim/injuries.ts';
import { flat, level, OFF, onto, STOREY, TOP } from './sim/levels.ts';
import { apart, eye as viewer, look, up } from './view/storeys.ts';
import { ACTIONS, LEVELS, opt, settings, SETTINGS, TABS } from './settings.ts';
import { SettingsMenu } from './view/settingsmenu.ts';
import { POWERS, scopeAim, scopeDir, scopeTurn } from './view/scope.ts';
import { Practice, type PracticeMode } from './sim/practice.ts';
import { practiceHash, PracticeScreen } from './view/practice.ts';
import { PracticeHost } from './view/practicehost.ts';
import { AutoQuality } from './view/autoquality.ts';
import { probeGpu, shortGpu, softwareGpu, softwareNote } from './view/gpu.ts';

const $ = (id: string) => document.getElementById(id)!;
/** Set when this page is the practice yard, in the menu's frame or on its own: no connection, no camp. */
const practiceMode = practiceHash(location.hash);
const SH = 29;
/** How far out the wheel goes: further the higher you are. */
const farthest = () => 29 + Math.max(0, game?.focus.y ?? 0) * 3;

// --- input: held state plus a latch, so a tap shorter than a frame still reaches the simulation -----------
const held = new Set<string>(), tapped = new Set<string>();
const mouse = { x: innerWidth / 2, y: innerHeight / 2 - 120 };
let outfitAt = 0;
let crouch = false, prone = false, walk = false, /** looking down at the ground: the middle button switches it */ low = false, slot = -1, zoom = 22, playing = false;
const KEYS: Record<string, keyof PlayerInput> = { KeyR: 'reload', KeyT: 'check', KeyB: 'mode', KeyV: 'shove', Frag: 'nade', KeyU: 'lure', KeyF: 'light', KeyE: 'use', KeyH: 'bandage', Space: 'vault', ShiftLeft: 'sprint', Mouse0: 'fire', Mouse2: 'ads' };
/** How long G is held before it opens the wheel instead of throwing. */
const HOLD_G = 0.2; let heldG = -1;
/** Anything that takes the hands or the eyes off the game shuts the wheel without choosing. */
const canWheel = () => !!game && playing && game.p.alive && !(game.p.down > 0) && !game.panels.busy;
function letGo() { // of Q or G: use what was picked
  const g = game; if (!g) return; const kind = g.wheel.kind, id = g.wheel.close(); if (!kind || !id || !canWheel()) return;
  if (kind === 'throw') { g.hud.throws = id; return; }
  if (isPlaceable(id)) { g.setScope(false); g.panels.placing = id; return; }
  const it = g.p.inv.find(i => i.id === id); if (it) g.panels.queue.push({ c: 'use', uid: it.uid });
}
const press = (c: string) => { held.add(c); tapped.add(c); };
/** A key or mouse button went down. `c` is what it does, by the key that does it to begin with, so this never sees a changed key. */
function pressed(c: string) {
  if (!game || !c) return; const ui = game.panels;
  if (game.story.key(c)) { if (c === 'KeyJ') game.practice?.signal('journal'); return; }
  if (c === 'KeyN') { const l = placeables(game.p), i = ui.placing ? l.indexOf(ui.placing) + 1 : 0; if (!l.length) game.hud.message('Nothing to place: make something from your pack (Tab)'); ui.placing = l[i] ?? null; if (ui.placing) ui.closeAll(); return; }
  if (ui.placing) { if (c === 'KeyR') { game.turn = (game.turn + 1) % turnsOf(ui.placing); return; } if (c === 'Escape') { ui.placing = null; return; } }
  if (c === 'Escape' && game.wheel.kind) { game.wheel.cancel(); return; }
  if (c === 'Escape') { if (!ui.closeAll()) setPaused(true); return; }
  if (c === 'Tab') { ui.togglePack(game.p); if (ui.pack) game.practice?.signal('pack'); return; }
  if (c === 'KeyM') { ui.map = !ui.map; ui.pack = false; if (ui.map) game.practice?.signal('map'); return; }
  if (c === 'Backquote') { if (game.practice) game.hud.message('No dev tools in practice'); else if (game.rep && !net!.host) game.hud.message('Only the host has dev tools'); else ui.dev = !ui.dev; return; }
  if (c === 'KeyQ') { if (canWheel()) { ui.placing = null; heldG = -1; const no = game.wheel.open('items', game.p); if (no) game.hud.message(no); else game.practice?.signal('wheel'); } return; }
  if (c === 'KeyG') { if (canWheel() && !game.wheel.kind) heldG = 0; return; }
  if (c === 'KeyK') { const it = game.p.inv.find(i => i.id === 'pills'); if (it) ui.queue.push({ c: 'use', uid: it.uid }); else game.hud.message('No painkillers'); return; }
  if (c === 'KeyL') { ui.queue.push({ c: 'repack' }); return; }
  if (c === 'KeyY') { game.setScope(!game.scoped); return; }
  if (c === 'Digit4') { game.ping(); return; }
  if (c === 'KeyO') { if (ui.map) settings.set('mapsee', !opt('mapsee')); return; }
  if (c === 'Home') { if (ui.map) ui.sheet.home(); return; }
  if (ui.map && (c === 'Equal' || c === 'Minus')) { ui.sheet.zoom(c === 'Equal' ? 1 : -1); return; }
  if (c === 'Equal' || c === 'Minus') { zoomBy(c === 'Equal' ? -2 : 2); return; }
  if (c === 'Mouse1') { if (!game.scoped && game.p.alive) { low = opt('down') === 'hold' || !low; if (low) game.practice?.signal('low'); } return; }
  if (c === 'Mouse2' && opt('aim') === 'tap' && !ui.placing && held.has(c)) { held.delete(c); return; }
  press(c);
  if (c === 'KeyC') { crouch = opt('crouch') === 'hold' || !crouch; prone = false; }
  if (c === 'KeyZ') { prone = !prone; if (prone) crouch = false; }
  if (c === 'KeyX') walk = !walk;
  if (c.startsWith('Digit')) { const n = +c[5] - 1; if (n >= 0 && n < 3) slot = n; }
}
function released(c: string) {
  if (c === 'Mouse2' && opt('aim') === 'tap' && !game?.panels.placing) return; held.delete(c);
  if (c === 'KeyC' && opt('crouch') === 'hold') crouch = false;
  if (c === 'Mouse1' && opt('down') === 'hold') low = false;
  if (c === 'KeyQ' && game?.wheel.kind === 'items') letGo();
  if (c === 'KeyG') { if (game?.wheel.kind === 'throw') letGo(); else if (heldG >= 0 && game && canWheel()) { if (game.hud.throws === 'molotov') game.panels.queue.push({ c: 'molotov' }); else tapped.add(game.hud.throws === 'bottle' ? 'KeyU' : 'Frag'); } heldG = -1; }
}
/** Let go of everything: the game was paused or lost the keyboard. */
function dropKeys() { held.clear(); heldG = -1; game?.wheel.cancel(); if (opt('crouch') === 'hold') crouch = false; if (opt('down') === 'hold') low = false; }
/** Turns of the wheel, away from the ground when positive. Through the scope it changes the magnification. */
function zoomBy(n: number) {
  if (game?.scoped) { game.power = clamp(game.power - Math.sign(n), 0, POWERS.length - 1); game.setFov(); return; }
  const most = farthest(); zoom = clamp(Math.min(zoom, most) + n * 1.4 * opt('zoom') / 100, 12, most); if (playing) game?.practice?.signal('zoom');
}
const typing = (e: Event) => (e.target as HTMLElement).tagName === 'INPUT', ctrlUsed = () => ACTIONS.some(a => settings.keyOf(a.key).startsWith('Control'));
addEventListener('keydown', e => {
  if (playing && (e.key === 'Alt' || e.altKey)) e.preventDefault(); // Alt leans: keep the browser's menu bar and Alt+D (address bar) out of it
  if (!playing || !game || typing(e)) return; const c = settings.action(e.code);
  if ((!c || ACTIONS.some(a => a.key === c)) && !e.metaKey && (!e.ctrlKey || ctrlUsed())) e.preventDefault(); // nothing the game uses should also scroll, search or save the page
  if (!e.repeat) pressed(c);
});
addEventListener('keyup', e => { released(settings.action(e.code)); if (playing && e.key === 'Alt') e.preventDefault(); });
addEventListener('beforeunload', e => { if (playing && ctrlUsed()) e.preventDefault(); }); // Ctrl+W, with Ctrl as a game key: ask first
addEventListener('mousemove', e => { if (game?.wheel.kind) { game.wheel.move(e.movementX, e.movementY); return; } if (game?.scoped) { { const k = opt('scope') / 100; scopeTurn(game.look, e.movementX * k, e.movementY * k, POWERS[game.power]); }; return; } mouse.x = e.clientX; mouse.y = e.clientY; });
// Esc (or the browser) taking the mouse back drops the scope.
let locked = false; document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) locked = true; else if (locked) { locked = false; game?.setScope(false); } });
addEventListener('mousedown', e => { if (e.button === 1 && playing) e.preventDefault(); /* no autoscroll: the middle button aims down */ if (game?.wheel.kind) { if (e.button === 0) letGo(); else game.wheel.cancel(); return; } if (!playing || (e.target as HTMLElement).id !== 'view') return; if (e.button > 2) e.preventDefault(); if (game?.rep && !game.p.alive) game.rep.nextWatch(); else pressed(settings.action('Mouse' + e.button)); });
addEventListener('mouseup', e => { if (playing && e.button > 2) e.preventDefault(); /* the side buttons go back a page */ released(settings.action('Mouse' + e.button)); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { const n = Math.sign(e.deltaY); if (game?.wheel.kind) { game.wheel.scroll(n); return; } if (game?.scoped || !(e.target as HTMLElement).closest('#pack, #devpanel, #settings, #mapwrap, #pcard')) zoomBy(opt('flip') ? -n : n); }, { passive: true });
addEventListener('blur', () => {
  dropKeys();
  // In the frame, a click on the bar above is not going away: pause only when the whole tab has lost the keyboard.
  if (game?.practice && parent !== window) { setTimeout(() => { if (playing && !parent.document.hasFocus()) setPaused(true); }, 200); return; }
  if (playing && game && !game.sim.over && !game.rep) setPaused(true);
});

const canvas = $('view') as HTMLCanvasElement;
const audio = new Audio();
let game: Game | null = null, net: Connection | null = null;
// Made further down, but the settings listener can run before then.
let camp: Camp | null = null, slowGpu = false;

const A = new THREE.Color(), B = new THREE.Color(), CLOUD = new THREE.Color(0xa9bbd0), CLOUD_BG = new THREE.Color(0x66717b);
const big = (w: string) => heavy(weapon(w as GunId));

class Game {
  cars: CarView;
  practice: Practice | null;
  missions: MissionView; quests: QuestView; sim: Sim; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(36, 1, 0.5, 90); pipe: Pipeline; world: WorldView; story: StoryView; dead: DeadView; me: PlayerView; fx: Fx; gore: GoreView; fire: FireView; weather: Weather; tracks: TrackView; water: WaterView; animals: WildlifeView; dogs: DogView; hud = new Hud(); compass = new Compass(); signs: SignView; panels: Panels; wheel = new Wheel();
  sun: THREE.DirectionalLight; sky: THREE.HemisphereLight; day = 1; acc = 0; focus = new THREE.Vector3(); aim = new THREE.Vector3(0, 1.3, 5); reveal = 0; seen = new Map<number, boolean>(); ended = false; fps = 60; /** camera to what it looks at */ dist = 22; private span = SH;
  /** Gunshot punch: the camera jumps back along the shot and settles. Aiming uses the steady camera, so it never throws your aim. */
  punch = { x: 0, z: 0, jitter: 0, t: 0 }; steady = new THREE.PerspectiveCamera();
  /** How far the camera pulls back and looks ahead for a moving car. */ private pull = 0; private ahead = { x: 0, z: 0 };
  /** How much a blow to the head blurs your sight, eased. */
  private dizzy = 0;
  /** Tests and bots can replace the human here. */
  override: ((i: PlayerInput) => void) | null = null;
  /** The rifle scope (Y): where it looks, magnification step, range under the crosshair, and the drift the gun adds (sway, recoil). */
  scoped = false; look = { yaw: 0, pitch: 0 }; power = 1; range = -1; drift = { yaw: 0, pitch: 0 }; private dir = new THREE.Vector3();
  private sleeping = new SleepView(audio);
  canScope() { const p = this.p; return playing && p.alive && !(p.down > 0) && !p.sleep && !(p.tdT > 0) && !!gunOf(p).def.scope && !(p.car >= 0 && p.seat === 0) && !this.panels.busy && !this.panels.placing; }
  setScope(on: boolean) {
    if (on && !this.canScope()) { const d = gunOf(this.p).def; if (!d.scope) this.hud.message(`The ${d.name} has no scope`); return; }
    if (on === this.scoped) return;
    this.scoped = on; document.body.classList.toggle('scoped', on); if (on) this.practice?.signal('scope');
    if (on) { const p = this.p; this.look.yaw = p.gunYaw; this.look.pitch = clamp(p.gunPitch, -0.85, 0.45); this.drift.yaw = this.drift.pitch = 0; void (canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); }
    else if (document.pointerLockElement) document.exitPointerLock();
    this.setFov();
  }
  setFov() { this.cam.fov = this.scoped ? 36 / POWERS[this.power] : 36; this.cam.far = this.scoped ? 220 : 90; this.resize(); }
  /** First person down the scope. The view rides the gun's real sway and recoil, so the crosshair is where the round goes. */
  private scopeCam(dt: number, x: number, z: number) {
    const p = this.p, h = headOf(p), d = this.drift, k = 1 - Math.exp(-dt * 14), a = this.aim, md = Math.hypot(a.x - p.x, a.z - p.z);
    d.yaw += (clamp(wrap(p.gunYaw - Math.atan2(a.x - p.x, a.z - p.z)), -0.04, 0.04) - d.yaw) * k;
    d.pitch += (clamp(p.gunPitch - Math.atan2(a.y - gunY(p), md), -0.05, 0.05) - d.pitch) * k;
    const c = this.cam; c.position.set(x + h.x - p.x, h.y + viewer.base, z + h.z - p.z);
    c.lookAt(scopeDir(this.look.yaw + d.yaw, this.look.pitch + d.pitch, this.dir).add(c.position)); c.updateMatrixWorld();
    $('srange').textContent = `${this.range < 0 ? '---' : Math.round(this.range) + ' m'}  ${POWERS[this.power]}x`;
  }
  /** Set in co-op: our copy of the server's game. */
  rep: Replica | null; id: number; friends = new Map<number, PlayerView>();
  constructor(seed: number, rep: Replica | null = null, practice: Practice | null = null) {
    this.rep = rep; this.id = rep?.id ?? 1; this.practice = practice;
    const sim = this.sim = rep?.sim ?? practice?.sim ?? new Sim(seed), { scene } = this;
    if (!rep) sim.addPlayer(this.id);
    practice?.begin(this.p);
    this.pipe = new Pipeline(canvas, sim); this.cars = new CarView(scene, sim); this.missions = new MissionView(scene); this.quests = new QuestView(scene);
    scene.background = new THREE.Color(0x070a0e); scene.fog = new THREE.Fog(0x070a0e, 26, 60);
    this.sky = new THREE.HemisphereLight(0x6a86b0, 0x34342a, 1.7); scene.add(this.sky);
    const m = this.sun = new THREE.DirectionalLight(0x9db8e6, 2.1); m.castShadow = true; m.shadow.mapSize.set(2048, 2048); m.shadow.bias = -0.0006; m.shadow.normalBias = 0.03;
    const c = m.shadow.camera; c.left = c.bottom = -SH; c.right = c.top = SH; c.near = 1; c.far = 70; scene.add(m, m.target);
    this.world = new WorldView(sim, scene); this.world.builds.car = id => this.cars.where(id); this.story = new StoryView(scene, c => this.panels.queue.push(c), sim); this.dead = new DeadView(scene); const cookie = flashlightCookie(); this.me = new PlayerView(scene, cookie, rep ? this.id : 0); this.me.wear(locker.look); // this tab's own pick, not the last one saved by any tab
    if (rep) for (let i = 1; i <= MAX_PLAYERS; i++) if (i !== this.id) { const v = new PlayerView(scene, cookie, i, true); v.wear(net?.seats.find(s => s.id === i)?.look); v.group.visible = false; this.friends.set(i, v); } // all made now: adding lights later would stall
    this.fx = new Fx(scene); this.gore = new GoreView(scene, this.fx); this.tracks = new TrackView(scene); this.fire = new FireView(scene); this.fire.onAsh = () => this.world.burnGrass(); this.world.glows = this.fire.glows; this.weather = new Weather(sim, scene); this.water = new WaterView(sim, scene); this.animals = new WildlifeView(scene, audio); this.dogs = new DogView(scene);
    this.fx.onCasing = (x, z, s) => audio.casing(x, z, s);
    this.panels = new Panels(sim, () => this.ping()); this.panels.stowed = () => audio.stowed(); this.signs = new SignView(scene, sim); look(sim.floors, this.p.x, this.p.z, this.p.high, false); this.focus.set(viewer.x, viewer.base, this.p.z); this.graphics();
    this.world.update(0, 0, viewer.x, this.p.z, 0, true);
    audio.surface = (x, z) => sim.groundAt(cellAt(x, z));
    audio.occluded = (x, z) => !sim.canSee(this.eye.x, 1.5, this.eye.z, x, 1.5, z);
    audio.horn = (x, z) => nearestSiren(sim, x, z);
  }
  get p() { return this.sim.players.get(this.id)!; }
  /** Whose eyes we see through: our own, or a friend's when we are out. */
  get eye(): Player { return this.rep?.eye ?? this.p; }
  /** Point something out to the team: what is under the cursor, or a place on the open map. */
  ping() {
    const ui = this.panels, { sim } = this; if (!this.rep && !ui.map) return;
    if (ui.map) { const o = ui.sheet.over; if (o) ui.queue.push({ c: 'ping', x: o.x, z: o.z, kind: 'go' }); return; }
    const { z } = this.aim, x = sim.floors.floorAt(this.aim.x, z) ? this.aim.x : flat(this.aim.x), near = (l: { x: number; z: number }[], r: number) => l.some(o => Math.hypot(o.x - x, o.z - z) < r);
    ui.queue.push({ c: 'ping', x, z, kind: near(sim.zombies.filter(q => (this.dead.fade.get(q.id) ?? 0) > 0.4), 1.6) ? 'danger' : near(sim.ground, 0.9) || near(sim.containers, 0.9) ? 'loot' : 'go' });
  }
  /** Take up the graphics settings. */
  private lush = opt('plants');
  graphics() {
    if (this.lush !== opt('plants')) { this.lush = opt('plants'); this.world.redraw(); }
    this.pipe.quality(); const [sun, torch] = { off: [512, 512], low: [1024, 512], medium: [1536, 768], high: [2048, 1024], ultra: [4096, 2048] }[opt('shadows')]!;
    const cast = opt('shadows') !== 'off';
    for (const [l, n] of [[this.sun, sun], [this.me.light, torch]] as const) { l.castShadow = cast; if (!cast || l.shadow.mapSize.x !== n) { l.shadow.mapSize.set(n, n); l.shadow.map?.dispose(); l.shadow.map = null; } }
    this.resize();
  }
  resize() { const w = innerWidth, h = innerHeight; this.pipe.resize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.hud.resize(w, h); for (const s of [this.fx.soft, this.fx.hot]) s.mat.uniforms.uS.value = h * this.pipe.renderer.getPixelRatio() / (2 * Math.tan(this.cam.fov * Math.PI / 360)); }

  /** 1 in daylight, when you can see all round; 0 at night, when you only see what is lit. Lightning shows everything for a moment. */
  get wide() { const k = clamp((this.day - 0.12) / 0.2, 0, 1); return Math.max(k * k * (3 - 2 * k), clamp(this.weather.flash * 1.6, 0, 1)); }
  /** Everyone's flashlight that is switched on: a friend's beam shows you things too. */
  beams: PlayerView['beam'][] = [];
  /** Where the rope being placed would be tied. */
  private tie: { x: number; z: number; turn: number } | null = null;
  /** Does a floodlight show this spot? Only walls between the lamp and the spot count, not where you stand or look. */
  private inFlood(x: number, z: number, low = false) {
    const range = this.weather.blinding ? Math.min(this.weather.range, FLOOD.range * 0.8) : FLOOD.range * 0.8;
    for (const { from: f, dir, off = 0 } of this.world.builds.beams) if (dir.w > 0) {
      const dx = flat(x) - f.x, dy = 1 + up(x, z) - f.y, dz = z - f.z, l = Math.hypot(dx, dy, dz);
      if ((Math.hypot(dx, dz) < 1.2 || (l < range && (dx * dir.x + dy * dir.y + dz * dir.z) / l > Math.cos(FLOOD.angle * 0.94))) && this.sim.canSee(f.x + off, FLOOD.sight, f.z, x, FLOOD.sight, z) && this.sim.plants.veil(f.x + off, 2.4, f.z, x, low ? 0.35 : 1.55, z) < 1) return true;
    }
    return false;
  }
  /** Is any of a standing body at this spot inside a flashlight beam? */
  private inBeam(x: number, z: number) {
    for (const { from: f, dir } of this.beams) for (const y of [0.4, 1, 1.6]) {
      const dx = flat(x) - f.x, dy = y + up(x, z) - f.y, dz = z - f.z, l = Math.hypot(dx, dy, dz);
      if (l < dir.w * 0.85 && (dx * dir.x + dy * dir.y + dz * dir.z) / l > Math.cos(beamAngle(dir.w) * 0.94 + Math.min(0.3, 0.2 / l))) return true;
    }
    return false;
  }
  /** Line of sight plus field of view, or lit by a floodlight: matches the darkness drawn on screen. */
  visible = (x: number, z: number, low = false) => {
    if (viewer.cut >= 0) return true;
    const p = this.eye; if (!p.alive || this.inFlood(x, z, low)) return true;
    const h = headOf(p), d = apart(x, z, h.x, h.z);
    if (this.weather.blinding && d > this.weather.range) return false; // as the fog is drawn in post.ts
    if (d > 1.9 && this.wide < 0.5 && !this.world.lit.some(l => l.z && Math.hypot(flat(x) - l.x, z - l.y) < l.z * 0.9) && !this.inBeam(x, z)) return false;
    return this.sim.canSee(h.x, h.y, h.z, x, Math.max(h.y, 0.9), z) && (d < 1.4 || this.sim.plants.veil(h.x, h.y, h.z, x, low ? 0.35 : 1.55, z) < 1); // corn hides them as it hides you
  };

  /** A dev tool: look down on everything from high up. Each press shows one floor more, then the roofs, then it is off again. */
  above() {
    const l = [0, 1, TOP, -1], n = viewer.cut = l[(l.indexOf(viewer.cut) + 1) % l.length]; this.setScope(false); this.cam.far = n < 0 ? 90 : 420; this.cam.updateProjectionMatrix(); zoom = n < 0 ? 22 : 29;
    this.hud.message(n < 0 ? 'View from above: off' : `View from above: ${n === 0 ? 'ground floors' : n === 1 ? 'first two floors' : 'roofs'}`);
  }
  /** A dev tool: the camera down beside you, to look at people properly. Two heights, then off. */
  near = 0; closeup() { this.near = (this.near + 1) % 3; viewer.cut = -1; this.hud.message(['Close-up: off', 'Close-up: low', 'Close-up: from above'][this.near]); }
  /** Quarter turn of whatever is being placed, where it would go, and what stops it. */
  turn = 0; spot = { x: 0, z: 0, why: null as string | null };
  private place(i: PlayerInput, ray: THREE.Ray) {
    const ui = this.panels, { p } = this, kind = ui.placing; if (!kind) return;
    const it = p.inv.find(q => q.id === kind); if (!it || !p.alive || p.down > 0 || i.ads) { ui.placing = null; i.ads = i.fire = false; return; }
    const t = (level(p.x) * STOREY - ray.origin.y) / ray.direction.y; let dx = ray.origin.x + ray.direction.x * t - flat(p.x), dz = ray.origin.z + ray.direction.z * t - p.z; const l = Math.hypot(dx, dz), m = REACH - 0.1; if (l > m) { dx *= m / l; dz *= m / l; }
    this.turn %= turnsOf(kind); const tie = kind === 'rope' ? this.sim.floors.ledge(p.x, p.z, dx, dz) : null; this.tie = tie && { x: cellX(tie.c), z: cellZ(tie.c), turn: tie.turn }; this.spot = { x: p.x + dx, z: p.z + dz, why: whyNot(this.sim, p, kind, p.x + dx, p.z + dz, this.turn) };
    if (tapped.has('Mouse0') && !p.action) { if (this.spot.why) this.hud.message(this.spot.why); else (i.cmds ??= []).push({ c: 'place', uid: it.uid, x: this.spot.x, z: this.spot.z, turn: this.turn }); }
    i.fire = i.ads = i.reload = false;
  }

  /** Dev tools: moves by itself through every way of moving, a second or two each. Seconds, along, across, what else, and where to look (0 along, 1 across, -1 backwards). */
  private demoT = -1; private showing: 'move' | 'aim' = 'move'; /** Dev: a quarter of the speed, playing alone. */ slowmo = false;
  demo(what: 'move' | 'aim' = 'move') { this.demoT = this.demoT < 0 || this.showing !== what ? 0 : -1; this.showing = what; this.hud.message(this.demoT < 0 ? 'Demo off' : what === 'aim' ? 'Aim and lie down demo' : 'Movement demo'); }
  private act(i: PlayerInput) {
    if (this.demoT < 0) return; if (i.mx || i.mz || !this.p.alive) { this.demoT = -1; return; }
    const S: [number, number, number, string, number, string][] = this.showing === 'aim' ? [[1.5, 0, 0, '', 0, 'Ready'], [2, 0, 0, 'ads', 0, 'Aim'], [1, 0, 0, '', 0, 'Lower it'], [2.5, 0, 0, 'ads', 2, 'Aim and turn'], [2, 1, 0, 'ads', 0, 'Aim and walk'], [2.5, 1, 0, 'sprint', 0, 'Sprint'], [2.5, 1, 0, 'sprint', 3, 'Sprint, looking about'], [1.5, 0, 0, '', 0, 'Stop'], [2.5, 0, 0, 'prone', 0, 'Get down'], [2, 0, 0, 'prone ads', 0, 'Aim, lying down'], [3.5, 1, 0, 'prone', 0, 'Crawl'], [2.5, 0, 0, '', 0, 'Get up'], [1.2, 0, 0, 'crouch', 0, 'Crouch'], [2.5, 0, 0, 'prone', 0, 'Down from there'], [2.5, 0, 0, '', 0, 'And up']] : [[2.5, 1, 0, '', 0, 'Jog'], [2.5, 1, 0, 'sprint', 0, 'Sprint'], [1.5, 0, 0, '', 0, 'Stop dead'], [2, -1, 0, 'sprint', 0, 'Sprint back'], [2, 1, 0, 'sprint', 0, 'Turn round in a sprint'], [1.2, 0, 0, '', 0, 'Stop'], [2, 0, 1, '', 0, 'Sidestep'], [2, 0, -1, '', 0, 'And back'], [2, -1, 0, '', 1, 'Backwards'], [2.5, -1, 0, 'slow', 0, 'Careful walk'], [2.5, -1, 0, 'crouch', 0, 'Crouched'], [1.5, 0, 0, '', 2, 'Turn on the spot']];
    let t = this.demoT, k = 0; while (k < S.length && t >= S[k][0]) t -= S[k++][0]; if (k === S.length) { this.demoT = -1; this.hud.message('Demo over'); return; }
    const [, mx, mz, how, face, name] = S[k]; if (t < 0.02) this.hud.message(name); this.demoT += TICK; i.mx = mx; i.mz = mz; i.sprint = how === 'sprint'; i.slow = how === 'slow'; i.crouch = how === 'crouch'; i.prone = how.startsWith('prone'); i.ads = how.endsWith('ads');
    const a = face === 2 ? t * 3 : face === 3 ? Math.sin(t * 5) : (mx < 0) !== (face === 1) ? Math.PI : 0; i.ax = this.p.x + Math.cos(a) * 8; i.az = this.p.z + Math.sin(a) * 8; i.ay = 1.3;
  }
  readInput(): PlayerInput { const i = this.input(); this.act(i); return i; }
  private input(): PlayerInput {
    if (!playing) { const i = emptyInput(); i.crouch = crouch; i.prone = prone; i.slow = walk; i.ax = this.aim.x; i.ay = this.aim.y; i.az = this.aim.z; i.cmds = this.panels.queue.splice(0); return i; } // co-op carries on behind the menu
    const i = emptyInput(), down = (c: string) => held.has(c) || tapped.has(c);
    // Holding Alt, A and D lean instead of stepping sideways.
    const alt = held.has('AltLeft') || held.has('AltRight'), side = +down('KeyD') - +down('KeyA');
    const mx = alt ? 0 : side, mz = +down('KeyS') - +down('KeyW'), l = Math.hypot(mx, mz) || 1;
    i.mx = mx / l; i.mz = mz / l; i.crouch = crouch; i.prone = prone; i.slow = walk; i.lean = alt ? side : 0; i.slot = slot;
    for (const k in KEYS) (i as any)[KEYS[k]] = down(k);
    if (this.p.sleep && tapped.size) i.use = true; // any key gets you up
    if (this.panels.busy || this.wheel.kind) i.fire = i.ads = false;
    if (this.panels.queue.length) { i.cmds = this.panels.queue; this.panels.queue = []; }
    // Aim at whatever the cursor covers: a limb if it's on a zombie, else level with the gun.
    if (this.panels.busy) { i.ax = this.aim.x; i.ay = this.aim.y; i.az = this.aim.z; return i; }
    if (this.scoped) { // through the scope: aim where the crosshair sits, at any height
      const h = headOf(this.p), skip = new Set<number>(); for (const z of this.sim.zombies) if ((this.dead.fade.get(z.id) ?? 0) < 0.4) skip.add(z.id);
      const s = scopeAim(this.sim, new THREE.Vector3(h.x, h.y, h.z), scopeDir(this.look.yaw, this.look.pitch), skip); this.aim.copy(s.point); this.range = s.range;
      i.ads = true; i.ax = s.point.x; i.ay = s.point.y; i.az = s.point.z; return i;
    }
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(mouse.x / innerWidth * 2 - 1, 1 - mouse.y / innerHeight * 2), this.steady);
    const { origin: o, direction: d } = ray.ray, skip = new Set<number>(); for (const z of this.sim.zombies) if ((this.dead.fade.get(z.id) ?? 0) < 0.4) skip.add(z.id);
    if (!this.p.alive) low = false; this.hud.low = low;
    // Looking down, you aim at the ground under the cursor; a throw always goes there.
    this.point(o, d, skip, low || i.nade || i.lure || !!i.cmds?.some(c => c.c === 'molotov'));
    i.ax = this.aim.x; i.ay = this.aim.y; i.az = this.aim.z; this.place(i, ray.ray);
    return i;
  }

  /** Aim at what a line from the camera meets. The result is in the shooter's own coordinates: below their floor when it is down in the street. */
  private point(o: THREE.Vector3, d: THREE.Vector3, skip: Set<number>, low: boolean) {
    const { sim, p } = this, k = level(p.x), F = sim.floors, q = new THREE.Vector3(); let t = 60, rise = 0;
    const pick = (lv: number, h: number, not: Set<number>) => { const hit = pickZombie(sim, q.set(o.x + lv * OFF, o.y - lv * STOREY - h, o.z), d, t, not); if (hit) { t = hit.t; rise = h; } };
    for (let lv = 0; lv <= TOP; lv++) pick(lv, 0, skip);
    for (const z of sim.zombies) if (!skip.has(z.id) && F.h(z.x, z.z)) { const not = new Set(sim.zombies.map(a => a.id)); not.delete(z.id); pick(level(z.x), F.h(z.x, z.z), not); } // on the steps
    if (t === 60) {
      if (low) for (let lv = k; lv >= 0; lv--) { t = (lv * STOREY + 0.08 - o.y) / d.y; if (F.floorAt(o.x + d.x * t + lv * OFF, o.z + d.z * t)) break; } // the first floor there is, from yours down to the street
      else { t = (up(p.x, p.z) + gunY(p) - o.y) / d.y; rise = up(p.x, p.z) - k * STOREY; }
    } else t += 0.05;
    this.aim.copy(o).addScaledVector(d, t); this.aim.x += k * OFF; this.aim.y -= k * STOREY + rise;
  }

  /** The body someone is dragging, for how they stand. Until it is known, it trails behind them. */
  private dragging(q: Player) { return q.haul ? this.sim.gore.bodies.get(q.haul) ?? { x: q.x - Math.sin(q.yaw) * 0.7, z: q.z - Math.cos(q.yaw) * 0.7 } : null; }
  frame(dt: number, run: boolean) {
    if (this.slowmo && !net) dt *= 0.25;
    const { sim, p, rep } = this;
    if (heldG >= 0 && (heldG += dt) > HOLD_G) { heldG = -1; if (canWheel()) { this.wheel.open('throw', p, this.hud.throws); if (this.wheel.kind) this.practice?.signal('throwwheel'); } }
    if (this.wheel.kind && !canWheel()) this.wheel.cancel(); this.wheel.update(p);
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
    if (run) {
      this.acc = Math.min(this.acc + dt, TICK * 5);
      while (this.acc >= TICK) {
        this.acc -= TICK;
        const inp = this.readInput(); this.override?.(inp);
        if (rep) rep.step(inp); else sim.step(new Map([[this.id, inp]]));
        this.practice?.tick(inp);
        tapped.clear(); slot = -1; const eye = this.eye;
        for (const e of sim.events) {
          if (e.t === 'shot' && !e.quiet) (e.p === this.id ? this.me : this.friends.get(e.p))?.fire(big(e.weapon));
          if (e.t === 'shot') { const q = sim.players.get(e.p); this.fx.raised = q ? q.ads * 0.2 * (1 - q.prone) : 0; }
          if (e.t === 'shot' && e.p === this.id) {
            const k = weapon(e.weapon as GunId).shake * (e.quiet ? 0.75 : 1), q = this.punch; q.x -= e.dx * k; q.z -= e.dz * k; q.jitter += k * 0.5;
            const l = Math.hypot(q.x, q.z), m = Math.max(k, 0.16); if (l > m) { q.x *= m / l; q.z *= m / l; } q.jitter = Math.min(q.jitter, m * 0.5); // automatic fire builds up, within reason
          }
          this.world.onEvent(e); if (e.t === 'bolt') this.weather.bolt(apart(e.x, e.z, eye.x, eye.z)); if (e.t === 'blockBreak') this.pipe.wallBroke(e.b.cell); else if (e.t === 'blockFix') this.pipe.wallMended(); this.fx.onEvent(e, eye.x, eye.z); audio.onEvent(e); this.dogs.onEvent(e); this.sleeping.onEvent(e, this.id); this.hud.onEvent(e, p, this.visible); this.story.onEvent(e, this.id, s => this.hud.message(s));
          if (e.t === 'over' && !this.practice) setTimeout(() => showDeath(this), 1700);
        }
        sim.events.length = 0;
      }
    }
    const a = this.acc / TICK, eye = this.eye, own = eye === p, off = own && rep ? rep.err : { x: 0, z: 0, yaw: 0 };
    const ex = eye.px + (eye.x - eye.px) * a + off.x, x = flat(ex), z = eye.pz + (eye.z - eye.pz) * a + off.z; look(sim.floors, ex, z, eye.high, this.scoped);
    audio.px = ex; audio.pz = z; audio.engine(run ? sim.builds.list.values() : []);
    // A jump this far is a teleport: move the camera and load everything at once.
    const far = Math.hypot(x - this.focus.x, z - this.focus.z) > 25; if (far) this.focus.set(x, viewer.base, z);
    this.day += clamp(sim.light - this.day, -dt * 0.4, dt * 0.4); if (far) this.day = sim.light;
    const sky = this.weather; sky.update(run ? dt : 0, this.focus.x, this.focus.z, this.day, this.fx, far, sim.indoors(ex, z)); { const w = feltBy(sim, eye); this.hud.deaf = w.hearing; this.hud.scentX = w.scentX; this.hud.scentZ = w.scentZ; } this.hud.glare(this.day > 0.4 && sim.soil(this.focus.x, this.focus.z).depth > 0.3); audio.weather(run ? sky.rain : 0, run ? sky.wind : 0, run ? sky.gust : 0, sky.snow, sim.indoors(ex, z));
    this.hud.sky(sky, this.scoped ? this.look.yaw : Math.PI, dt);
    this.cars.update(a, run ? dt : 0, this.focus.x, this.focus.z, own && p.seat === 0 ? p.car : -1, off, this.fx);
    audio.car(run ? [...sim.garage.live].map(c => ({ x: c.x, z: c.z, v: sim.garage.speed(c), gas: Math.abs(c.m!.gas), skid: c.m!.skid, on: !!sim.garage.driver(c) && !sim.garage.fault(c), rough: ![1, 3, 6].includes(sim.groundAt(cellAt(c.x, c.z))), sick: c.engine < 35 || sim.garage.fuel(c) < 0.15, inside: eye.car === c.id })) : []);
    this.world.update(sim.time, dt, this.focus.x, this.focus.z, clamp(1 - this.day * 1.6, 0, 1), far);
    this.world.plants.update(run ? dt : 0, sim.time, { x: ex, z }, this.weather, (a, b, v) => audio.rustle(a, b, v));
    if (run) for (const f of this.world.fires) this.fx.fire(f.x, f.z, dt);
    this.me.laden = sim.missions.hauling(p); this.me.drag = this.dragging(p); this.me.victim = p.tdT > 0 ? sim.zombies.find(z => z.id === p.tdZ) ?? null : null; this.me.ride = this.cars.seat(p); this.me.bed = bedOf(sim, p); this.me.update(p, a, dt, sim.time, off, partner(sim, p));
    this.sleeping.update(sim, p, dt, playing, this.pipe.renderer.domElement);
    if (!rep) for (const id of sim.bots) if (!this.friends.has(id)) this.friends.set(id, new PlayerView(this.scene, this.me.light.map!, id, true)); // a test friend from the dev tools
    for (const [id, v] of this.friends) { const q = sim.players.get(id); v.group.visible = !!q; if (q) { v.laden = sim.missions.hauling(q); v.drag = this.dragging(q); v.victim = q.tdT > 0 ? sim.zombies.find(z => z.id === q.tdZ) ?? null : null; v.ride = this.cars.seat(q); v.bed = bedOf(sim, q); v.update(q, a, dt, sim.time, undefined, partner(sim, q)); } else v.light.intensity = 0; }
    this.missions.update(sim, sim.time, id => id === p.id ? this.me : this.friends.get(id)); this.quests.update(sim, viewer.x, p.alive ? p.z : this.eye.z);
    this.beams = [this.me, ...this.friends.values()].filter(v => v.group.visible && v.beam.dir.w > 0).map(v => v.beam);
    this.dead.update(sim, a, dt, this.visible, this.focus.x, this.focus.z);
    this.water.update(run ? dt : 0, sim.time, this.focus.x, this.focus.z); this.animals.update(sim, run ? dt : 0, sim.time, this.visible, this.focus.x, this.focus.z, this.day < 0.35);
    this.dogs.update(sim, run ? dt : 0, sim.time, this.visible, a, p.id, off);
    this.fire.update(sim, run ? dt : 0, sim.time, this.focus.x, this.focus.z, this.cam, this.fx, id => this.dead.fade.get(id) ?? 0); audio.blaze(run ? this.fire.glows : []);
    this.gore.update(sim, run ? dt : 0, this.focus.x, this.focus.z, this.day, sky.rain, eye, this.fx); audio.flies(run ? this.gore.swarms : []);
    if (run) for (const q of sim.players.values()) if (q.haul && q.alive) audio.drag(q.id, q.x, q.z, q.speed);
    if (run) this.fx.update(dt, this.cam);
    this.tracks.update(sim, dt, this.focus.x, this.focus.z);
    if (run || !sim.wrecks.hot.size) audio.fuming(this.fx.fumes([...sim.wrecks.hot].map(i => sim.tanks[i]), WRECK.warn, run ? dt : 0)); else audio.fuming([]);

    // Camera leads towards the cursor; shouldering the weapon lets you look further out.
    // In a car it looks ahead, further the faster you go, and pulls back.
    const ride = sim.cars[eye.car]?.m, wheel = !!ride && eye.seat === 0, pace = ride ? Math.hypot(ride.vx, ride.vz) : 0; this.pull += ((ride ? 3 + pace * 0.42 : 0) - this.pull) * (1 - Math.exp(-dt * 1.4)); this.ahead.x += ((ride ? ride.vx * 0.5 : 0) - this.ahead.x) * (1 - Math.exp(-dt * 2.2)); this.ahead.z += ((ride ? ride.vz * (ride.vz > 0 ? 0.62 : 0.45) : 0) - this.ahead.z) * (1 - Math.exp(-dt * 2.2));
    const lead = own && p.alive && !p.down && !p.sleep ? wheel ? p.ads * 0.3 : 0.16 + p.ads * 0.2 : 0, k = 1 - Math.exp(-dt * 7);
    const lx = clamp((onto(this.aim.x, ex) - ex) * lead, -6, 6), lz = clamp((this.aim.z - z) * lead, -5, 5);
    if (ride) { const f = 1 - Math.exp(-dt * 18); this.focus.x += (x + lx * 0.6 + this.ahead.x - this.focus.x) * f; this.focus.z += (z + lz * 0.6 + this.ahead.z - this.focus.z) * f; } else { this.focus.x += (x + lx + this.ahead.x - this.focus.x) * k; this.focus.z += (z + lz + this.ahead.z - this.focus.z) * k; } this.focus.y += (viewer.base - this.focus.y) * (1 - Math.exp(-dt * 11)); const fy = this.focus.y;
    const s = this.fx.shake ** 2 * 0.42 * opt('shake') / 100, sh = () => (Math.random() - 0.5) * 2 * s, el = [1.07, 0.22, 0.75][this.near], above = viewer.cut >= 0, dist = this.dist = this.near ? zoom * 0.24 : above ? zoom * 6 : Math.min(zoom, farthest()) + this.pull;
    this.cam.position.set(this.focus.x, fy + Math.sin(el) * dist + 0.8, this.focus.z + Math.cos(el) * dist); this.cam.rotation.set(-el + 0.02, 0, 0); this.cam.updateMatrixWorld(); this.steady.copy(this.cam);
    const q = this.punch, zs = dist / 22, kick = zs * opt('kick') / 100, sway = zs * opt('sway') / 100; q.t += dt; // same size on screen at any zoom
    const jx = (q.x + Math.sin(q.t * 97) * q.jitter) * kick, jz = (q.z + Math.cos(q.t * 83) * q.jitter) * kick, roll = Math.sin(q.t * 71) * q.jitter * 0.045 * opt('kick') / 100;
    const settle = Math.exp(-dt * 11); q.x *= settle; q.z *= settle; q.jitter *= Math.exp(-dt * 9);
    // Body sway: the camera rides a little on your weight shift, your footfalls and your lean.
    const body = own && p.alive && !p.down, lean = body ? p.lean : 0, me = this.me;
    const bx = body ? me.shiftX * 0.5 * sway - Math.cos(p.yaw) * lean * 0.45 * zs : 0, bz = body ? me.shiftZ * 0.5 * sway + Math.sin(p.yaw) * lean * 0.45 * zs : 0;
    this.cam.position.set(this.focus.x + jx + bx + sh(), fy + Math.sin(el) * dist + sh() * 0.5 + 0.8 - (body ? me.bob * 0.6 * sway : 0), this.focus.z + jz + bz + Math.cos(el) * dist + sh());
    this.cam.rotation.set(-el + 0.02, 0, sh() * 0.015 + roll + lean * 0.02); this.cam.updateMatrixWorld();
    if (this.scoped && !this.canScope()) this.setScope(false);
    if (this.scoped) this.scopeCam(dt, x, z);
    this.light(); if (this.scoped) { const f = this.scene.fog as THREE.Fog; f.near *= 3; f.far *= 2.2; } // the glass sees further than the naked eye
    this.reveal += ((eye.alive ? 0 : 1) - this.reveal) * Math.min(1, dt * 1.5);
    const gu = this.pipe.grain.uniforms; gu.uT.value = Math.random() * 10; gu.uPain.value = own ? p.pain : 0; this.dizzy += ((own && !p.down ? effects(p).head : 0) - this.dizzy) * Math.min(1, dt * 3); gu.uTime.value = (gu.uTime.value + dt) % 1000; { const w = Math.max(0, Math.sin(gu.uTime.value * 1.35)), s = w * w * (3 - 2 * w); gu.uDizzy.value = this.dizzy * (0.45 + 0.75 * s); gu.uClose.value = this.dizzy * (0.12 + 0.88 * s); } /* it comes in waves: sight blurs as the dark closes in, then clears */ gu.uLow.value = own ? clamp(1 - p.hp / 45, 0, 1) * (p.down > 0 ? 0.6 : 1) : 0;
    this.pipe.shock(this.fx.blast.waves, this.fx.glare * opt('flash') / 100, this.cam);
    this.pipe.render(this.scene, this.cam, { x: ex - Math.cos(eye.yaw) * eye.lean, z: z + Math.sin(eye.yaw) * eye.lean, eye: eyeY(eye), base: viewer.base }, this.scoped ? 1 : viewer.cut >= 0 ? 1 : this.reveal, this.day, this.wide, this.world.lit, this.beams, this.world.builds.beams, this.scoped ? 0 : this.weather.fog, this.weather.range, sim.time);
    const kind = playing && !this.panels.busy ? this.panels.placing : null; { const t = kind === 'rope' ? this.tie : null; this.world.builds.preview(p.action ? null : kind, t?.x ?? this.spot.x, t?.z ?? this.spot.z, t?.turn ?? this.turn, !this.spot.why); }
    this.hud.placing = kind ? { name: ITEMS[kind].name, why: this.spot.why, left: countOf(p.inv, kind) } : null;
    this.panels.sheet.marks = this.hud.marks; this.panels.update(p, dt); this.panels.placeLoot(p, this.cam);
    this.story.update(dt, sim.time);
    this.hud.update(sim, p, dt, this.cam, this.scoped ? { x: innerWidth / 2, y: innerHeight / 2 } : mouse, innerWidth, innerHeight, run, eye); this.compass.update(sim, own ? p : eye, dt, playing); this.signs.update(flat(eye.x), eye.z);
  }
  /** Sun by day, moon by night, sliding across the sky with the clock. */
  light() {
    const W = this.weather, k = this.day * (1 - 0.35 * W.storm), h = this.sim.hour, t = this.sim.phase === 'day' ? (h - 6) / 14 : 0.3, low = 1 - Math.min(1, Math.sin(clamp(t, 0.02, 0.98) * Math.PI) * 1.5), s = this.sun, flash = W.flash * opt('flash') / 100;
    const mix = (a: number, b: number, q: number) => A.set(a).lerp(B.set(b), q);
    s.color.copy(mix(0x9db8e6, 0xfff0d8, Math.min(1, k * 1.6)).lerp(B.set(0xff9a55), low * 0.75 * Math.min(1, k * 3))); s.intensity = (1.5 + 2 * k) * (1 - 0.35 * W.storm) * (1 - 0.45 * W.fog) + flash * (3.2 + 4.5 * k);
    this.sky.color.copy(mix(0x6a86b0, 0xb4c6d8, k)); this.sky.groundColor.copy(mix(0x34342a, 0x57523e, k)); this.sky.intensity = (1.35 + 1.05 * k) + flash * (2.6 + 3 * k); const grey = W.storm * clamp(k * 1.5, 0, 1); s.color.lerp(CLOUD, grey * 0.45); this.sky.color.lerp(CLOUD, grey * 0.35); s.intensity *= 1 + 0.3 * grey; this.sky.intensity *= 1 + 0.45 * grey; // overcast, but still easy to read
    const bg = mix(0x070a0e, 0x8d979c, k).lerp(B.set(0xa87a58), low * 0.35 * k * (1 - W.storm)).lerp(CLOUD_BG, grey * 0.6); (this.scene.background as THREE.Color).copy(bg); const f = this.scene.fog as THREE.Fog; f.color.copy(bg); const out = Math.max(0, this.dist - 29), want = SH + 4 * Math.ceil(out / 4.5); f.near = 24 + 8 * k + out; f.far = 60 + 40 * k + out * 1.6;
    if (want !== this.span) { this.span = want; const c = s.shadow.camera; c.left = c.bottom = -want; c.right = c.top = want; c.updateProjectionMatrix(); } if (this.scoped && W.fog) { f.near *= 1 - 0.8 * W.fog; f.far *= 1 - 0.75 * W.fog; }
    const dx = k > 0.02 ? (0.5 - t) * 34 : -13, dz = k > 0.02 ? 13 : -9, g = this.span * 2 / s.shadow.mapSize.x, x = Math.round(this.focus.x / g) * g, z = Math.round(this.focus.z / g) * g; // snap to texels: no shadow shimmer
    s.position.set(x + dx, 26 - Math.abs(dx) * 0.35, z - dz); s.target.position.set(x, 0, z);
  }
}

function setPaused(v: boolean) {
  if (v) game?.setScope(false); playing = !v; dropKeys(); tapped.clear(); if (!v) menu.close();
  document.body.classList.toggle('playing', playing);
  $('menu').classList.toggle('show', v); if (game) game.panels.closeAll(); $('start').textContent = game && (game.practice || game.sim.tick > 5) ? 'Resume' : 'Start';
  if (game && !game.rep && !game.practice && game.sim.tick > 5) document.body.classList.add('begun'); // a run is going: no practice from its pause menu
}
function showDeath(g: Game) {
  if (g !== game || g.ended) return; g.ended = true; const secs = g.rep ? g.rep.clock * TICK : g.sim.time;
  const m = Math.floor(secs / 60), s = Math.floor(secs % 60);
  $('result').textContent = `You made it to ${g.sim.phase === 'night' ? 'night' : 'day'} ${g.sim.day}, put down ${g.sim.kills}, and lasted ${m}m ${s}s.`;
  playing = false; document.body.classList.remove('playing'); $('death').classList.add('show');
  const pick = !g.rep || net!.host; document.querySelectorAll<HTMLElement>('.pick').forEach(b => { b.style.display = pick ? '' : 'none'; }); $('waithost').textContent = pick ? '' : 'The host picks what happens next';
}
/** A reload is the cleanest way to free the GPU scene. */
function newWorld(seed: number) { history.replaceState(null, '', seed ? `#seed=${seed}` : location.pathname); location.reload(); }

// --- settings -----------------------------------------------------------------------------------------------
const menu = new SettingsMenu($('settings'));
/** Text on the page that names keys, as written. */
const printed = [...document.querySelectorAll<HTMLElement>('.keys, #menu p')].map(el => ({ el, html: el.innerHTML }));
function relabel() { for (const { el, html } of printed) if (html.includes('<kbd>') || /\b(Tap|hold|press|Space)\b/i.test(html)) el.innerHTML = settings.words(settings.tags(html)); game?.hud.fresh(); game?.panels.fresh(); }
const pageLook = () => { document.documentElement.style.setProperty('--hud', String(opt('hud') / 100)); $('fpsno').classList.toggle('show', opt('fps')); };
settings.onChange(id => {
  if (id === 'keys') relabel(); else if (id === 'hud' || id === 'fps') pageLook(); else if (SETTINGS[id].tab === 'sound') audio.levels(); else if (SETTINGS[id].tab === 'graphics') { game?.graphics(); camp?.quality(); if (id === 'auto' && opt('auto') && slowGpu) settings.autoSet('lowest'); }
});
relabel(); pageLook();
addEventListener('storage', e => settings.sync(e.key, e.newValue)); // changed in the practice frame, or in the menu behind it
menu.onTry = id => audio.sample(id);
$('setbtn').addEventListener('click', () => { audio.start(); menu.show(); });
// Dev tools for the settings: these only touch this computer, so they skip the simulation.
$('devpanel').addEventListener('click', e => {
  const a = (e.target as HTMLElement).closest<HTMLElement>('[data-local]')?.dataset.local, g = game; if (!a || !g) return;
  if (a === 'above') g.above(); else if (a === 'closeup') g.closeup(); else if (a === 'demo') g.demo(); else if (a === 'aimdemo') g.demo('aim'); else if (a === 'slowmo') { g.slowmo = !g.slowmo; g.hud.message(net ? 'Slow motion only works playing alone' : g.slowmo ? 'Slow motion' : 'Normal speed'); } else if (a === 'reek') { g.gore.smell = !g.gore.smell; g.hud.message(g.gore.smell ? 'Smell ring on: shows where there is a smell' : 'Smell ring off'); } else if (a === 'outfit') { const k = PRESETS[outfitAt++ % PRESETS.length]; g.me.wear({ ...locker.look, ...k.look }); g.hud.message(k.name); } else if (a === 'person') { const l: Record<string, string> = { ...locker.look }; for (const s of SLOTS) l[s.id] = s.items[Math.floor(Math.random() * s.items.length)].id; g.me.wear(l); } else if (a === 'shake') g.fx.shake = 1.3; else if (a === 'kick') { g.punch.z = 0.5; g.punch.jitter = 0.25; } else if (a === 'flash') g.fx.glare = 1;
  else if (a === 'sounds') (['guns', 'zombies', 'steps', 'world', 'alerts'] as const).forEach((k, i) => setTimeout(() => { g.hud.message(SETTINGS[k].name); audio.sample(k); }, i * 1400));
  else if (a.startsWith('plant')) settings.set('plants', a.slice(5) as 'few'); else if (a in LEVELS) settings.set('quality', a); else if (a === 'mapat' || a === 'mapsee') { if (a === 'mapat') settings.set('mapat', opt('mapat') === 'side' ? 'middle' : 'side'); else settings.set('mapsee', !opt('mapsee')); g.panels.map = true; } else if (a === 'fps') settings.set('fps', !opt('fps'));
  else if (a === 'reset') { for (const [t] of TABS) settings.reset(t); g.hud.message('Every setting and key is back to how it started'); }
});

let introDone = false, coopIntro: IntroRun | null = null;
$('start').addEventListener('click', () => {
  audio.start();
  // A new solo game opens with the intro (Enter skips); Resume does not.
  if (!net && !introDone && game && game.sim.tick <= 5) { introDone = true; $('menu').classList.remove('show'); void playIntro().done.then(() => setPaused(false)); return; }
  setPaused(false);
});
$('retry').addEventListener('click', () => net ? net.begin('') : newWorld(0));
$('again').addEventListener('click', () => net ? net.begin(String(game!.sim.map.seed)) : newWorld(game!.sim.map.seed));
$('regen').addEventListener('click', () => newWorld(readSeed(($('seed') as HTMLInputElement).value)));
$('seed').addEventListener('keydown', e => { if (e.key === 'Enter') $('regen').click(); });
addEventListener('resize', () => game?.resize());

await RAPIER.init();
// Which card is drawing. Without one, say so in the menu and start at the lowest quality.
const gpu = probeGpu(); slowGpu = gpu === null || softwareGpu(gpu);
if (slowGpu && !practiceMode && !sessionStorage.getItem('holdout.gpunote')) {
  const note = $('gpunote'); note.hidden = false; note.querySelector('span')!.textContent = softwareNote(navigator.userAgent);
  note.querySelector('button')!.addEventListener('click', () => { note.hidden = true; sessionStorage.setItem('holdout.gpunote', '1'); });
}
// A different card since last time (a driver fixed, acceleration turned on): what was chosen automatically no longer holds.
try { const was = localStorage.getItem('holdout.gpu'); if (gpu) { localStorage.setItem('holdout.gpu', gpu); if (was && was !== gpu) settings.autoSet('high'); } } catch { /* private window */ }
if (slowGpu) settings.autoSet('lowest');
// The camp lobby: your survivor and squad behind the menu, the locker on the right. Practice has no camp (one WebGL context less).
camp = practiceMode ? null : new Camp($('lobbycv') as HTMLCanvasElement, $('camptags'), $('menu'));
const locker = new Locker($('locker'), look => { camp?.wear(look); game?.me.wear(look); net?.send({ t: 'look', look }); }, on => net?.ready(on));
camp?.wear(locker.look);
// Practice opened over the menu. This page keeps the lobby; it goes quiet and draws nothing until the frame is gone.
const practiceHost = new PracticeHost(isCoop, { ready: on => net?.ready(on), opened: () => { dropKeys(); void audio.ctx?.suspend(); }, closed: () => { void audio.ctx?.resume(); } });
const openPractice = (m: PracticeMode) => { if (!document.body.matches('.ingame, .begun')) practiceHost.open(m); };
$('tutbtn').addEventListener('click', () => openPractice('tutorial'));
$('rangebtn').addEventListener('click', () => openPractice('range'));
let pov: PracticeScreen | null = null;
const hello = (g: Game) => { $('world').textContent = String(g.sim.map.seed); $('start').removeAttribute('disabled'); $('start').textContent = 'Start'; };
if (practiceMode) {
  const practice = new Practice(practiceMode), framed = parent !== window;
  game = new Game(practice.sim.map.seed, null, practice); hello(game); document.body.classList.add('practice'); introDone = true;
  const switchTo = (to: PracticeMode) => { playing = false; history.replaceState(null, '', `#practice=${to}`); location.reload(); };
  const leave = () => { playing = false; if (framed) parent.postMessage({ holdout: 'practice', t: 'leave' }, location.origin); else location.href = location.pathname; };
  pov = new PracticeScreen(practice, { switchTo, leave });
  settings.onChange(id => { if (id === 'keys') pov!.refresh(); });
  const other: PracticeMode = practiceMode === 'range' ? 'tutorial' : 'range';
  $('pswitch').textContent = other === 'range' ? 'Shooting range' : 'Tutorial'; $('pswitch').addEventListener('click', () => switchTo(other)); $('pleave').addEventListener('click', leave);
  addEventListener('pointerdown', () => audio.start()); addEventListener('keydown', () => audio.start());
  setPaused(false); window.focus();
} else if (isCoop) {
  let rep: Replica | null = null;
  net = new Connection({
    start(seed, id, fresh) {
      practiceHost.close(); document.body.classList.add('begun'); // before the world is built, so the yard's GPU memory is free
      menu.close();
      rep = new Replica(seed, id, net!.send);
      if (!fresh) { net!.send({ t: 'ready' }); return; } // joining a running game: straight in
      // The host just started the world: everyone watches the intro, and the world waits until we are ready.
      coopIntro = playIntro({ onEnter: () => net!.send({ t: 'skip' }) });
      void coopIntro.done.then(() => { coopIntro = null; net!.send({ t: 'ready' }); });
    },
    skip(n, of, go) { coopIntro?.votes(n, of); if (go) coopIntro?.skip(); },
    full(f) {
      rep!.full(f); const g = game = new Game(rep!.sim.map.seed, rep); hello(g); document.body.classList.add('ingame');
      if (rep!.mismatch) g.hud.banner('World mismatch', 'Your browser built a different map. Try Chrome or Edge');
      setPaused(false); if (rep!.sim.over) showDeath(g);
    },
    snapshot(b) { rep?.receive(b); },
    seats(s, go, live) { camp?.squad(s, net!.you); locker.squad(s, net!.you, go, live); practiceHost.squad(s, net!.you, go, live); if (game) for (const x of s) game.friends.get(x.id)?.wear(x.look); },
    lost(text) { practiceHost.close(); if (game) game.hud.banner(text, ''); },
  });
  const wake = () => { if (!practiceHost.isOpen) audio.start(); }; addEventListener('pointerdown', wake); addEventListener('keydown', wake); // browsers want a click before any sound
} else {
  // #seed= plays that world once (Play again, New world); a plain reload after that is a new random world.
  const asked = Number(/seed=(\d+)/.exec(location.hash)?.[1]); if (asked) history.replaceState(null, '', location.pathname);
  game = new Game(asked || 1 + Math.floor(Math.random() * 1e6)); hello(game);
  setPaused(true);
}
$('introbtn').addEventListener('click', () => { void playIntro(); });
void loadMotion('motion.bin', practiceMode ? 'force-cache' : 'default'); // practice takes the copy the menu already fetched: it is big, and comes over the host's own line
(window as any).holdout = { camp, get game() { return game; }, get net() { return net; }, play: () => setPaused(false), mouse, held, settings, audio };

let last = performance.now(), due = 0, drawn = 0, fpsT = 0, work = 0;
const auto = new AutoQuality(() => performance.now()), card = gpu ? shortGpu(gpu) : 'no WebGL';
function loop(now: number) {
  requestAnimationFrame(loop);
  const cap = +opt('cap').slice(1) || 0; if (cap) { if (now < due - 1) return; due = Math.max(due + 1000 / cap, now); }
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const t0 = performance.now(), on = draw(dt), js = performance.now() - t0; work += js;
  // Only frames of real play count: not the menu, the intro, an open pack or map, or a hidden tab.
  const g = game, counts = on === 'game' && playing && !document.hidden && !coopIntro && !menu.open && !!g && !g.sim.over && !g.panels.busy;
  const to = auto.frame(opt('quality'), counts && opt('auto'), js, cap);
  if (to) { settings.autoSet(to); g!.hud.message(`Running slowly: picture quality lowered to ${(SETTINGS.quality.of as Record<string, string>)[to]}`); }
  drawn++; if (now - fpsT >= 500) { if (opt('fps')) readout(drawn * 1000 / (now - fpsT), work / drawn, on); fpsT = now; drawn = 0; work = 0; }
}
/** Enough on screen that a photo of it says why the game is slow. */
function readout(fps: number, js: number, on: 'lobby' | 'game' | null) {
  const r = on === 'lobby' ? camp?.renderer : game?.pipe.renderer, i = r?.info.render, q = (SETTINGS.quality.of as Record<string, string>)[opt('quality')];
  $('fpsno').textContent = [
    `${Math.round(fps)} fps${game?.rep?.ping ? `, ${Math.round(game.rep.ping)} ms` : ''}`,
    i ? `code ${js.toFixed(1)} ms a frame · ${i.calls} draws · ${Math.round(i.triangles / 1000)}k triangles` : '',
    r ? `${r.domElement.width}x${r.domElement.height} · ${q}${opt('auto') ? ' (auto)' : ''}` : '',
    `${card}${slowGpu ? ' · SOFTWARE' : ''}`,
    auto.why ? `Already at the lowest quality${auto.why === 'cpu' && !slowGpu ? ': the processor is the limit' : ''}` : '',
  ].filter(Boolean).join('\n');
}
function draw(dt: number): 'lobby' | 'game' | null {
  // Before the run starts the menu sits over the camp instead of the world.
  const begun = document.body.classList.contains('ingame') || !!(game && !game.rep && game.sim.tick > 5);
  const lobby = !practiceMode && !begun && $('menu').classList.contains('show');
  document.body.classList.toggle('lobby', lobby);
  if (begun) camp?.dispose();
  if (lobby) { if (practiceHost.isOpen) return null; camp?.frame(dt); return 'lobby'; }
  const g = game; if (!g || (g.rep && !g.rep.live)) return null;
  // After death the world keeps moving behind the results.
  g.frame(dt, playing || g.sim.over || !!g.rep);
  pov?.update(gunOf(g.p).def.id, g.cam, g.p, g.panels.map);
  return 'game';
}
requestAnimationFrame(loop);
addEventListener('hashchange', () => { if (!practiceMode) sessionStorage.removeItem('holdout.in'); location.reload(); }); // a seed typed into the address bar; the practice frame shares the menu's session, so it leaves the seat alone
