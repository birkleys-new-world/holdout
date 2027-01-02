// The game simulation. No rendering, no DOM, no wall-clock: feed it one PlayerInput per player per tick.
// It plays three roles. solo: everything in one place. server: decides everything, skips the scenery (debris, ragdolls).
// client: a copy that obeys the server, predicts its own player and makes its own scenery (see net/replica.ts).
import { Atlas } from './atlas.ts';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { CYCLE, GROUPS, MATERIALS, TICK, type Mat, type ZType } from './config.ts';
import { NIGHT_INFO, SIEGE, SPECIAL, specialOf, STORM, type SpecialNight } from './nights.ts';
import { Paged, REACH, TILE, tileKey, tileOf } from './tiles.ts';
import { clamp, Rng } from './rng.ts';
import { carryFactor, FLASH, heardRadius, reach, soundAt } from './exposure.ts';
import { clockAt, extremes, forcedAir, forcedSoil, newAir, outlook, OUTLOOK, storminessOf, Weather, WEATHER, type Air, type Forced, type Soil } from './weather.ts';
import { placeKeys } from './flats.ts';
import { cellAt, Structures, type Block, type Board, type Door, type Structure, type Window } from './structures.ts';
import { Field, Nav, UNREACHABLE } from './nav.ts';
import { generate, type WorldMap } from './worldgen.ts';
import { Stream, type StoredProp } from './stream.ts';
import { PART, whereHit, wound, type Hit } from './injuries.ts';
import { CONTAINERS, gunItem, rareFinds, rollLoot, stash, VESTS, type ContainerKind, type Item } from './items.ts';
import { settle } from './loot.ts';
import { Missions, MISSION } from './missions.ts';
import { Plants } from './plants.ts';
import { Wildlife } from './wildlife.ts';
import { botInput, letGo, updateCarry } from './carry.ts';
import { createPlayer, updatePlayer, type Player, type PlayerInput } from './player.ts';
import { FRIENDLY, stepProjectiles, type Projectile, type Shot } from './ballistics.ts';
import { placeRadios, updateCall, type Call, type Radio } from './rescue.ts';
import { newStory, placeStory, type Story } from './story.ts';
import { placeSide } from './side.ts';
import { damageZombie, spawnZombie, updateZombies, type Zombie } from './zombies.ts';
import { Tracks } from './tracks.ts';
import { Builds, type Built } from './builds.ts';
import { Fire } from './fire.ts';
import { Floors } from './floors.ts';
import { EDGE, flat, levelOf, OFF } from './levels.ts';
import { cluttered, plant, updateFurniture } from './furniture.ts';
import { Wrecks } from './wrecks.ts';
import { Cars, newCar, type Car } from './cars.ts';
import { updateCorpses, type Corpse } from './ragdoll.ts';

export type PropKind = 'crate' | 'barrel' | 'table' | 'chair' | 'sofa' | 'shelf' | 'bed' | 'wreck'
  | 'dbed' | 'toilet' | 'basin' | 'bath' | 'coffee' | 'armchair' | 'plant' | 'hay'
  | 'hbed' | 'gurney' | 'wheelchair' | 'ivstand' | 'divider' | 'optable' | 'scanner' | 'counter' | 'seats' | 'labbench' | 'coldroom' | 'vent' | 'pram' | 'bike' | 'piano' | 'cot' | 'mattress'
  | 'schooldesk' | 'blackboard' | 'lockers' | 'lunchtable' | 'campcot' | 'bleacher' | 'hoop' | 'hoserack'
  | 'trolley' | 'planter' | 'mallbench' | 'kiosk' | 'mannequin' | 'arcade' | 'treadmill' | 'screen';
export const PROPS: Record<PropKind, { h: [number, number, number]; mass: number; hp: number; mat: Mat; /** how it takes being pushed, see furniture.ts; loose if left out */ hold?: 'fixed' | 'slow'; /** on wheels: how little it grips the floor */ roll?: number }> = {
  crate: { h: [0.36, 0.36, 0.36], mass: 38, hp: 90, mat: 'wood' },
  barrel: { h: [0.29, 0.44, 0.29], mass: 45, hp: 45, mat: 'metal' },
  table: { h: [0.65, 0.38, 0.4], mass: 30, hp: 80, mat: 'wood', hold: 'slow' },
  chair: { h: [0.22, 0.45, 0.22], mass: 7, hp: 30, mat: 'wood' },
  sofa: { h: [0.95, 0.38, 0.42], mass: 65, hp: 120, mat: 'fabric', hold: 'fixed' },
  shelf: { h: [0.75, 0.75, 0.2], mass: 70, hp: 130, mat: 'wood', hold: 'fixed' },
  bed: { h: [0.7, 0.3, 0.45], mass: 60, hp: 120, mat: 'fabric', hold: 'slow' },
  dbed: { h: [0.75, 0.32, 1], mass: 90, hp: 150, mat: 'fabric', hold: 'slow' },
  toilet: { h: [0.2, 0.38, 0.33], mass: 40, hp: 60, mat: 'concrete', hold: 'fixed' },
  basin: { h: [0.28, 0.42, 0.22], mass: 30, hp: 50, mat: 'concrete', hold: 'fixed' },
  bath: { h: [0.8, 0.28, 0.37], mass: 110, hp: 200, mat: 'metal', hold: 'fixed' },
  coffee: { h: [0.5, 0.2, 0.28], mass: 16, hp: 50, mat: 'wood', hold: 'slow' },
  armchair: { h: [0.42, 0.4, 0.42], mass: 32, hp: 90, mat: 'fabric', hold: 'fixed' },
  plant: { h: [0.2, 0.4, 0.2], mass: 9, hp: 20, mat: 'wood' },
  hay: { h: [0.6, 0.36, 0.4], mass: 60, hp: 110, mat: 'fabric', hold: 'fixed' },
  hbed: { h: [0.47, 0.46, 1.02], mass: 75, hp: 140, mat: 'metal', hold: 'slow' },
  gurney: { h: [0.32, 0.44, 0.95], mass: 30, hp: 90, mat: 'metal', roll: 0.06 },
  wheelchair: { h: [0.29, 0.44, 0.38], mass: 14, hp: 50, mat: 'metal', roll: 0.08 },
  ivstand: { h: [0.17, 0.82, 0.17], mass: 4, hp: 20, mat: 'metal', roll: 0.15 },
  divider: { h: [0.72, 0.8, 0.12], mass: 9, hp: 25, mat: 'fabric' },
  optable: { h: [0.36, 0.48, 0.98], mass: 180, hp: 260, mat: 'metal', hold: 'fixed' },
  scanner: { h: [0.95, 0.9, 1.35], mass: 900, hp: 500, mat: 'metal', hold: 'fixed' },
  counter: { h: [1, 0.52, 0.33], mass: 90, hp: 160, mat: 'wood', hold: 'fixed' },
  seats: { h: [0.85, 0.4, 0.3], mass: 40, hp: 90, mat: 'metal', hold: 'fixed' },
  labbench: { h: [0.9, 0.5, 0.36], mass: 95, hp: 150, mat: 'wood', hold: 'fixed' },
  schooldesk: { h: [0.32, 0.4, 0.45], mass: 13, hp: 45, mat: 'wood' },
  blackboard: { h: [1.3, 0.95, 0.12], mass: 60, hp: 110, mat: 'wood', hold: 'fixed' },
  lockers: { h: [0.75, 0.95, 0.23], mass: 110, hp: 240, mat: 'metal', hold: 'fixed' },
  lunchtable: { h: [0.95, 0.39, 0.72], mass: 60, hp: 130, mat: 'wood', hold: 'slow' },
  campcot: { h: [0.36, 0.23, 0.96], mass: 8, hp: 40, mat: 'fabric' },
  bleacher: { h: [1.45, 0.62, 0.6], mass: 160, hp: 240, mat: 'wood', hold: 'fixed' },
  hoop: { h: [0.42, 1.24, 0.5], mass: 140, hp: 220, mat: 'metal', hold: 'fixed' },
  trolley: { h: [0.27, 0.48, 0.45], mass: 18, hp: 70, mat: 'metal', roll: 0.05 }, planter: { h: [0.6, 0.36, 0.6], mass: 260, hp: 220, mat: 'concrete', hold: 'fixed' }, mallbench: { h: [0.85, 0.24, 0.27], mass: 70, hp: 140, mat: 'wood', hold: 'fixed' },
  kiosk: { h: [0.95, 0.95, 0.6], mass: 190, hp: 260, mat: 'wood', hold: 'fixed' }, mannequin: { h: [0.2, 0.86, 0.17], mass: 12, hp: 35, mat: 'wood' }, arcade: { h: [0.34, 0.88, 0.4], mass: 120, hp: 160, mat: 'wood', hold: 'fixed' }, treadmill: { h: [0.4, 0.62, 0.85], mass: 95, hp: 160, mat: 'metal', hold: 'slow' }, screen: { h: [3.4, 1.15, 0.08], mass: 120, hp: 120, mat: 'fabric', hold: 'fixed' },
  hoserack: { h: [0.7, 0.9, 0.25], mass: 90, hp: 150, mat: 'metal', hold: 'fixed' },
  pram: { h: [0.26, 0.48, 0.42], mass: 11, hp: 35, mat: 'fabric', roll: 0.08 },
  bike: { h: [0.2, 0.5, 0.82], mass: 13, hp: 60, mat: 'metal' },
  piano: { h: [0.74, 0.6, 0.31], mass: 210, hp: 220, mat: 'wood', hold: 'fixed' },
  cot: { h: [0.33, 0.45, 0.6], mass: 16, hp: 50, mat: 'wood' },
  mattress: { h: [0.45, 0.1, 0.95], mass: 12, hp: 60, mat: 'fabric' },
  vent: { h: [0.65, 0.5, 0.65], mass: 160, hp: 260, mat: 'metal', hold: 'fixed' },
  coldroom: { h: [0.9, 1, 0.5], mass: 300, hp: 400, mat: 'metal', hold: 'fixed' },
  wreck: { h: [0.88, 0.5, 2.1], mass: 1100, hp: 1, mat: 'metal' }, // a blown car, see wrecks.ts; nothing breaks it further
};
export interface Prop {
  id: number; kind: PropKind; body: RAPIER.RigidBody; col: RAPIER.Collider; hp: number; alive: boolean;
  /** Wrecks: seconds of burning left, time loose, time still, the cells it blocks once at rest, and whom it has hit this flight. */
  burn?: number; life?: number; still?: number; cells?: number[]; hits?: Set<number>; /** Furniture somebody has shoved. */ shoved?: boolean;
}
export interface Debris { id: number; body: RAPIER.RigidBody; hx: number; hy: number; hz: number; mat: Mat; seed: number }
export interface Nade { id: number; body: RAPIER.RigidBody; fuse: number; owner: number; bottle?: boolean; lit?: boolean; /** a bottle's velocity a tick ago */ v?: { x: number; y: number; z: number } }
/** Something lying on the floor. auto: seconds until it can be picked up by walking over it, -1 for never. */
export interface Ground { id: number; item: Item; x: number; z: number; yaw: number; auto: number }
/** Somewhere to siphon fuel from: a car or a pump. h: half its size. left: cans still in it. */
export interface Tank { id: number; x: number; z: number; yaw: number; h: [number, number]; car: boolean; left: number; /** which car */ ref: number }
export interface Container { id: number; kind: ContainerKind; x: number; z: number; yaw: number; items: Item[]; searched: boolean; /** broken up for materials */ gone?: boolean; /** client stand-in for a box the server made before a map tile; replaced when its details arrive */ pad?: boolean }
export interface Airdrop { x: number; z: number; y: number; t: number; yaw: number }

export type Tag =
  | { kind: 'block'; mat: Mat; b: Block } | { kind: 'glass'; mat: Mat; w: Window } | { kind: 'board'; mat: Mat; w: Window; board: Board }
  | { kind: 'door'; mat: Mat; d: Door } | { kind: 'prop'; mat: Mat; p: Prop } | { kind: 'car'; mat: Mat; car: number } | { kind: 'static'; mat: Mat } | { kind: 'built'; mat: Mat; u: Built };

export type SimEvent =
  | { t: 'shot'; p: number; weapon: string; x: number; y: number; z: number; dx: number; dy: number; dz: number; shot: Shot; quiet?: boolean }
  | { t: 'trace'; a: Vector3; b: Vector3 }
  | { t: 'impact'; x: number; y: number; z: number; nx: number; ny: number; nz: number; mat: Mat; block: number }
  | { t: 'ricochet'; x: number; y: number; z: number }
  | { t: 'blood'; x: number; y: number; z: number; dx: number; dy: number; dz: number; amount: number }
  | { t: 'sever'; x: number; y: number; z: number; head: boolean }
  | { t: 'ragdoll'; z: number; x: number; mask: number; v: number[]; part: number; push: number[]; gib: boolean }
  | { t: 'debris'; x: number; a: [number, number, number, number, number, number, Mat, number, number, number, number] }
  | { t: 'kill'; p: number; type: ZType; x: number; z: number; head: boolean }
  | { t: 'break'; x: number; y: number; z: number; mat: Mat; size: number }
  | { t: 'glass'; x: number; y: number; z: number; axis: 'x' | 'z'; len: number; dx: number; dz: number }
  | { t: 'blockHurt'; b: Block } | { t: 'blockBreak'; b: Block; collapse: boolean; dx: number; dz: number } | { t: 'collapse'; n: number; x: number; z: number }
  | { t: 'blockFix'; c: number } | { t: 'cans'; x: number; z: number }
  | { t: 'roof'; s: Structure } | { t: 'brace'; d: Door } | { t: 'container'; c: Container }
  | { t: 'window'; w: Window } | { t: 'door'; x: number; z: number; open: boolean; /** a shutter */ roll?: boolean } | { t: 'bash'; x: number; z: number; mat: Mat }
  | { t: 'crash'; x: number; z: number; /** metres a second */ v: number }
  | { t: 'wrecked'; id: number } | { t: 'floor'; x: number; z: number }
  | { t: 'explosion'; x: number; y: number; z: number; r: number; /** petrol went up */ fuel?: boolean }
  | { t: 'sound'; id: string; x: number; z: number; p?: number }
  | { t: 'step'; x: number; z: number; loud: number; p: number; /** wading: how deep */ wet?: number }
  | { t: 'groan'; x: number; z: number; kind: ZType; mood: 'idle' | 'alert' | 'attack' }
  | { t: 'casing'; x: number; y: number; z: number; yaw: number; shell: boolean }
  | { t: 'hurt'; p: number; dmg: number; dx: number; dz: number } | { t: 'died'; p: number } | { t: 'down'; p: number } | { t: 'up'; p: number; by: number } | { t: 'over' }
  | { t: 'nade'; id: number; x: number; y: number; z: number; v: number[]; p: number; b?: number; /** a lit molotov */ f?: 1 }
  | { t: 'ping'; p: number; x: number; z: number; kind: PingKind } | { t: 'poi'; id: number } | { t: 'reveal'; /** forget it all instead */ off?: boolean }
  | { t: 'msg'; p: number; text: string }
  | { t: 'phase'; phase: 'day' | 'night'; day: number } | { t: 'banner'; big: string; small: string }
  | { t: 'story'; id: string; p: number } | { t: 'pick'; id: string; k: number; p: number } | { t: 'ending'; id: string }
  | { t: 'flush'; x: number; z: number; n: number } | { t: 'crashing'; x: number; z: number }
  | { t: 'plane'; x: number; z: number; yaw: number } | { t: 'bolt'; x: number; z: number };

export type PingKind = 'go' | 'danger' | 'loot';
/** A gunshot's own effects: every client works these out from the shot itself. */
const FROM_SHOTS = new Set(['trace', 'impact', 'ricochet', 'blood']);
export type Role = 'solo' | 'server' | 'client';

export const SEEN = 64; // map fog: 64 x 64 cells of 8 m per map tile

const MAX_DEBRIS = 260;
/** Seconds on the ground before you are lost; less each time you go down in a day. */
export const DOWN = { time: 45, less: 10, least: 15 };

export class Sim {
  world: RAPIER.World;
  kcc: RAPIER.KinematicCharacterController;
  rng: Rng;
  tick = 0; time = 0;
  st: Structures; nav: Nav; builds: Builds; fire: Fire; wrecks: Wrecks; /** what the cars are like, and driving them */ garage: Cars; /** upper storeys and stairs */ floors: Floors;
  tags = new Map<number, Tag>();
  players = new Map<number, Player>();
  zombies: Zombie[] = [];
  corpses: Corpse[] = [];
  props: Prop[] = [];
  debris: Debris[] = [];
  nades: Nade[] = [];
  ground: Ground[] = [];
  cars: Car[] = [];
  containers: Container[] = [];
  projectiles: Projectile[] = [];
  events: SimEvent[] = [];
  map: WorldMap;
  stream: Stream;
  noiseField = new Field();
  noiseAt: { x: number; z: number; t: number } | null = null;
  /** Map fog, one page per tile (made on first sight). */
  fog = new Map<number, Uint8Array>();
  fogPage(i: number, j: number) { const k = tileKey(i, j); let p = this.fog.get(k); if (!p) this.fog.set(k, p = new Uint8Array(SEEN * SEEN)); return p; }
  /** The starting tile's fog. */
  get seen() { return this.fogPage(0, 0); }
  /** Dev tools: back to knowing nothing. */
  forgetMap() { this.fog.clear(); for (const q of this.map.pois) q.known = false; }
  revealAll() { for (const t of this.tiles) this.fogPage(t.i, t.j).fill(1); for (const q of this.map.pois) q.known = true; }
  /** Map tiles in the order they were built. c..c1 are the containers each one made. Tile 0 is the starting map. */
  tiles: { i: number; j: number; c: number; c1: number }[] = [];
  /** Ground types of every tile, by cell. Land not generated yet reads as road (bare, no grass). */
  pages = new Paged(1);
  /** Build new tiles as players near them. Off on clients (the server says which) and on the co-op server (the room times it). */
  autoTiles = false;
  endless = false;

  day = 1; phase: 'day' | 'night' = 'day'; phaseT = CYCLE.day(1);
  toSpawn: ZType[] = []; pulse = 0; pulses = 0; spawnT = 0; waveDir = 0;
  private warned = false; private dropAt = 0; drop: Airdrop | null = null; dropMark: { x: number; z: number } | null = null;
  /** Testing switches, driven by dev.ts. */
  dev = { god: false, ammo: false, clock: 1, speed: 1, build: 1, weight: false, stamina: false, ghost: false, /** forced weather, and the weather clock when it was set */ weather: 'none' as Forced, weatherAt: 0 };
  /** What tonight is (or what this night is, once it is dark), and whether the radio has said so yet. */
  special: SpecialNight | null = null; told = false; private boltT = 0;
  kills = 0; over = false;
  /** auth: this copy decides what happens. headless: nobody is looking at it, so leave out the scenery. */
  auth: boolean; headless: boolean;
  /** Client only: re-running old input after a correction, so no sounds or shots. */
  replaying = false;
  /** Server only: the player whose own prediction already covers what is being emitted. */
  quiet = 0;
  inShots = false; shooter = 0;
  /** Client only: where the world is loaded around, and how much of the horde the server says is left. */
  view: { x: number; z: number } | null = null; left = 0;
  radios: Radio[] = []; call: Call | null = null;
  /** The found story: pages in the world, what the squad has read and chosen. */
  story: Story = newStory(); seed: number;
  /** What the radio sends you out to do. */
  missions = new Missions(this); plants = new Plants(this); wild!: Wildlife;
  /** Footprints and drips of blood, laid by each copy of the game for itself (tracks.ts). */
  tracks = new Tracks();
  /** Markers, Xs and hints on the squad's map. */
  atlas = new Atlas(this);
  /** Containers whose contents changed since the server last told its clients. */
  touched = new Set<number>();
  nextId = 1;
  private fuses: { x: number; y: number; z: number; t: number; r: number; dmg: number; owner: number; fuel: boolean }[] = [];
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  private navVer = -1;

  /** RAPIER.init() must have resolved before constructing. */
  constructor(seed = 1, build = generate, role: Role = 'solo') {
    this.auth = role !== 'client'; this.headless = role === 'server'; this.autoTiles = role === 'solo';
    this.rng = new Rng(seed); this.seed = seed; this.wild = new Wildlife(this, seed);
    this.skies = new Weather(seed); this.skyDice = new Rng((seed ^ 0x57a7e2) >>> 0); // their own dice, so the weather shifts nothing else
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = TICK;
    this.kcc = this.world.createCharacterController(0.02);
    this.kcc.setApplyImpulsesToDynamicBodies(true);
    this.kcc.setCharacterMass(85);
    this.floors = new Floors(this); this.builds = new Builds(this); this.fire = new Fire(this); this.wrecks = new Wrecks(this); this.garage = new Cars(this);
    this.st = new Structures(this);
    this.nav = new Nav(this.st);
    this.stream = new Stream(this);
    const g = this.world.createCollider(RAPIER.ColliderDesc.cuboid(300, 0.5, 300).setTranslation(0, -0.5, 0).setCollisionGroups(GROUPS.world).setFriction(0.9));
    this.tag(g, { kind: 'static', mat: 'fabric' });
    this.map = build(this, seed);
    this.pages.set(0, 0, this.map.ground); if (this.map.plants) this.plants.addTile(0, 0, this.map.plants); this.tiles.push({ i: 0, j: 0, c: 0, c1: this.containers.length }); this.endless = build === generate;
    this.nav.rebuild();
    this.stream.index();
    placeRadios(this);
    placeStory(this);
    if (this.endless) { placeSide(this, 0, 0, this.map.pois.slice(), 0, this.tiles[0].c1); this.raise(this.tiles[0], this.map.buildings.slice()); this.atlas.tile(this.tiles[0], this.map.pois.slice()); }
    this.dropAt = CYCLE.day(1) * 0.45;
  }

  /** Generate map tile (i, j) from the seed and fold it into the world. Same order on every machine = same ids. */
  addTile(i: number, j: number) {
    const st = this.st, from = { b: st.blocks.length, w: st.windows.length, d: st.doors.length }, t = { i, j, c: this.containers.length, c1: 0 };
    this.stream.log = [];
    const m = generate(this, this.map.seed, i, j), W = this.map, fresh = this.stream.log; this.stream.log = null;
    t.c1 = this.containers.length;
    // Ground under the tile. One huge box instead breaks contacts far from its centre (float precision); tile 0 keeps its 300 m one.
    this.tag(this.world.createCollider(RAPIER.ColliderDesc.cuboid(TILE / 2 + 0.5, 0.5, TILE / 2 + 0.5).setTranslation(i * TILE, -0.5, j * TILE).setCollisionGroups(GROUPS.world).setFriction(0.9)), { kind: 'static', mat: 'fabric' });
    this.pages.set(i, j, m.ground); if (m.plants) this.plants.addTile(i, j, m.plants);
    const tilePois = m.pois.slice();
    for (const p of m.pois) { p.id = W.pois.length; W.pois.push(p); }
    for (const k of ['roads', 'lamps', 'buildings', 'trees', 'rocks', 'tents'] as const) for (const o of m[k]) (W[k] as unknown[]).push(o);
    for (let k = from.b; k < st.blocks.length; k++) fresh.push(st.blocks[k].cell);
    for (let k = from.d; k < st.doors.length; k++) fresh.push(...st.doors[k].cells);
    for (let k = from.w; k < st.windows.length; k++) fresh.push(...st.windows[k].cells);
    this.nav.addTile(i, j, fresh);
    this.stream.index(from, { x0: i * TILE - TILE / 2, z0: j * TILE - TILE / 2, x1: i * TILE + TILE / 2, z1: j * TILE + TILE / 2 });
    for (let id = t.c; id < t.c1; id++) this.touched.delete(id);
    this.tiles.push(t);
    placeSide(this, i, j, tilePois, t.c, t.c1);
    this.raise(t, m.buildings); this.atlas.tile(t, tilePois);
    return t;
  }
  /** Upstairs last, so that nothing on the ground depends on it. */
  private raise(t: { c: number; c1: number }, l: WorldMap['buildings']) { this.floors.raise(l, this.seed); placeKeys(this, t.c, l); t.c1 = this.containers.length; for (let id = t.c; id < t.c1; id++) this.touched.delete(id); }
  /** The nearest missing tile within reach of a player, if any. */
  wantTile(): [number, number] | null {
    let best: [number, number] | null = null, bd = REACH;
    for (const p of this.focus()) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const x = flat(p.x), i = tileOf(x) + a, j = tileOf(p.z) + b; if (this.pages.has(i, j) || Math.abs(i * TILE) > EDGE) continue;
      const d = Math.max(Math.abs(x - i * TILE), Math.abs(p.z - j * TILE)) - TILE / 2;
      if (d < bd) { bd = d; best = [i, j]; }
    }
    return best;
  }
  /** Build at most one tile that players are walking towards. */
  grow() { if (!this.endless) return null; const t = this.wantTile(); return t ? this.addTile(t[0], t[1]) : null; }
  /** A container placed by map generation (as opposed to dropped, built or air-dropped in play). */
  worldBox(id: number) { return this.tiles.some(t => id >= t.c && id < t.c1); }
  groundAt(c: number) { return levelOf(c) ? this.floors.ground.get(c) ?? 1 : this.pages.at(c); }
  emit(e: SimEvent) {
    if (this.replaying) return;
    if (this.headless) {
      if (this.inShots && FROM_SHOTS.has(e.t)) return;
      if (this.quiet) (e as any).own = this.quiet;
    }
    this.events.push(e);
  }
  tag(c: RAPIER.Collider, t: Tag) { this.tags.set(c.handle, t); }
  untag(c: RAPIER.Collider) { this.tags.delete(c.handle); this.world.removeCollider(c, true); }

  addPlayer(id: number, x?: number, z?: number) {
    const mate = [...this.players.values()].find(p => p.alive && !p.away && !p.down), by = mate ?? this.map.start, r = mate ? 1.3 : 0; // beside a friend, each on their own side
    const s = x !== undefined && z !== undefined ? { x, z } : this.openNear(by.x + Math.sin(id * 1.7) * r, by.z + Math.cos(id * 1.7) * r);
    const p = createPlayer(this, id, s.x, s.z);
    this.players.set(id, p); this.settle(p);
    return p;
  }
  /** Stand-in friends made with the dev tools, by id. They have no player behind them. */
  bots = new Set<number>();
  removePlayer(id: number) { const p = this.players.get(id); if (!p) return; if (p.car >= 0) this.garage.leave(p); letGo(this, p); this.world.removeRigidBody(p.body); this.players.delete(id); this.bots.delete(id); }
  /** Move a body at once instead of waiting for the next physics step, to run several inputs in one tick. */
  place(p: Player) { p.body.setTranslation({ x: p.x, y: 0.9, z: p.z }, false); this.world.propagateModifiedBodyPositionsToColliders(); }
  /** Points the world is kept loaded around. */
  focus(): { x: number; z: number }[] {
    if (this.view) return [this.view];
    const up = [...this.players.values()].filter(p => p.alive && !p.away);
    return up.length ? up : [...this.players.values()];
  }
  /** Load the surroundings at once, after a spawn or a teleport. */
  private settle(p: Player) { this.stream.update(true); this.world.step(); this.nav.compute(p.field, p.x, p.z); this.explore(p); }
  teleport(p: Player, x: number, z: number) {
    if (p.car >= 0) this.garage.leave(p);
    const s = this.openNear(x, z);
    p.x = p.px = s.x; p.z = p.pz = s.z; p.vx = p.vz = 0; p.climb = null; p.action = null; p.open = -1; p.high = p.highV = p.rope = 0;
    p.body.setTranslation({ x: s.x, y: 0.9, z: s.z }, true);
    this.settle(p);
  }
  /** Somewhere to stand, there or as near as can be. */
  openNear(x: number, z: number) {
    if ([[0.3, 0.3], [0.3, -0.3], [-0.3, 0.3], [-0.3, -0.3]].every(([a, b]) => this.nav.isOpen(x + a, z + b)) && !cluttered(this, x, z)) return { x, z }; // beside a wall will do
    for (let r = 0; r < 12; r += 0.5) for (let a = 0; a < 6.28; a += r ? 0.5 / r : 7) {
      const u = x + Math.cos(a) * r, v = z + Math.sin(a) * r, c = cellAt(u, v);
      if (c >= 0 && this.nav.cost.at(c) === 1 && !cluttered(this, u, v)) return { x: u, z: v };
    }
    return { x, z };
  }
  nearestPlayer(x: number, z: number) {
    let best: Player | null = null, bd = 1e9;
    for (const p of this.players.values()) if (p.alive) { const d = this.floors.gap(p.x, p.z, x, z); if (d < bd) { bd = d; best = p; } }
    return { p: best as Player | null, d: bd };
  }
  /** Who a zombie goes for: the nearest, but it prefers people who are still standing. */
  prey(x: number, z: number) {
    let best: Player | null = null, bs = 1e9, d = 1e9; if (this.dev.ghost) return { p: best as Player | null, d };
    for (const p of this.players.values()) if (p.alive && !p.away && p.air <= 0) { const l = p.car >= 0 ? this.garage.reach(p, x, z) : this.floors.gap(p.x, p.z, x, z), s = p.down ? l * 2.5 + 5 : l; if (s < bs) { bs = s; d = l; best = p; } }
    return { p: best as Player | null, d };
  }
  indoors(x: number, z: number) { const g = this.groundAt(cellAt(x, z)); return g >= 4 && g <= 6; }
  /** Open ground in a ring around a point, reachable on foot, outdoors. */
  findSpot(cx: number, cz: number, min: number, max: number, dir?: number, f?: Field) {
    cx = flat(cx);
    for (let i = 0; i < 40; i++) {
      const a = dir === undefined ? this.rng.range(0, 6.283) : dir + this.rng.range(-0.35, 0.35) * (1 + i * 0.12), R = this.rng.range(min, max);
      const x = cx + Math.sin(a) * R, z = cz + Math.cos(a) * R;
      if (!this.nav.isOpen(x, z) || this.indoors(x, z) || this.nearestPlayer(x, z).d < min * 0.9) continue;
      if (f) { const l = f.local(cellAt(x, z)); if (l >= 0 && f.dist[l] >= UNREACHABLE) continue; }
      return { x, z };
    }
    return null;
  }
  removeZombie(z: Zombie) { this.world.removeRigidBody(z.body); this.zombies.splice(this.zombies.indexOf(z), 1); z.alive = false; }

  // --- queries ---
  castRay(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, groups: number, ignore?: RAPIER.Collider) {
    const r = this.ray;
    r.origin.x = ox; r.origin.y = oy; r.origin.z = oz; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz;
    return this.world.castRayAndGetNormal(r, max, false, undefined, groups, ignore);
  }
  canSee(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz);
    if (d < 0.3) return true;
    if (d > OFF / 2) return this.floors.sees(ax, ay, az, bx, by, bz);
    const r = this.ray;
    r.origin.x = ax; r.origin.y = ay; r.origin.z = az; r.dir.x = dx / d; r.dir.y = dy / d; r.dir.z = dz / d;
    return this.world.castRay(r, d - 0.05, true, undefined, GROUPS.qSight) === null;
  }

  // --- world interactions ---
  noise(x: number, z: number, radius: number) {
    if (!this.auth) return;
    const air = soundAt(this, x, z); radius = heardRadius(radius, air.bg); // rain and wind drown the quiet sounds
    if (radius <= 0) return;
    this.wild.heard(x, z, radius);
    const most = radius * carryFactor(air.wind, 1); let heard = false;
    for (const zb of this.zombies) {
      const gap = this.floors.gap(zb.x, zb.z, x, z); if (gap >= most || gap >= reach(air, radius, flat(zb.x) - flat(x), zb.z - z)) continue; // farther downwind than up
      heard = true;
      if (!zb.aware) { zb.alert = Math.max(zb.alert, 12); zb.hx = x; zb.hz = z; zb.ht = 10; } // it goes to look
    }
    if (heard && (!this.noiseAt || radius > 6)) this.noiseAt = { x, z, t: 12 };
  }

  spawnProp(s: StoredProp) {
    const d = PROPS[s.kind];
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(s.x, s.y < 0 ? d.h[1] + 0.005 : s.y, s.z)
      .setRotation(s.q).setLinearDamping(0.6).setAngularDamping(0.8).setSleeping(true));
    const desc = s.kind === 'barrel' ? RAPIER.ColliderDesc.cylinder(d.h[1], d.h[0]) : RAPIER.ColliderDesc.cuboid(...d.h);
    const col = this.world.createCollider(desc.setMass(d.mass).setFriction(d.roll ?? 0.8).setCollisionGroups(GROUPS.prop), body); if (d.roll) col.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    const p: Prop = { id: this.nextId++, kind: s.kind, body, col, hp: s.hp < 0 ? d.hp : s.hp, alive: true };
    if (s.kind === 'wreck') { col.setRestitution(0.28); body.enableCcd(true); body.setLinearDamping(0.05); body.setAngularDamping(0.25); }
    plant(p); this.tag(col, { kind: 'prop', mat: d.mat, p });
    this.props.push(p);
    return p;
  }
  addProp(kind: PropKind, x: number, z: number, yaw = 0) { return this.spawnProp({ kind, x, y: -1, z, q: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, hp: -1 }); }
  removeProp(p: Prop) { this.wrecks.free(p); p.alive = false; this.untag(p.col); this.world.removeRigidBody(p.body); this.props.splice(this.props.indexOf(p), 1); }

  tanks: Tank[] = []; /** Tanks somebody has taken fuel from. */ tapped = new Set<number>();
  addTank(x: number, z: number, yaw: number, h: [number, number], car: boolean, left: number, ref = -1) { this.tanks.push({ id: this.tanks.length, x, z, yaw, h, car, left, ref }); }
  addCar(x: number, z: number, yaw: number, color: number, alarm: boolean) {
    const id = this.cars.length;
    this.cars.push(newCar(id, this.tanks.length, x, z, yaw, color, alarm));
    const h = Math.imul(Math.round(x * 8), 73856093) ^ Math.imul(Math.round(z * 8), 19349663); this.addTank(x, z, yaw, [0.9, 2.15], true, [0, 1, 1, 2][(h >>> 9) & 3], id); // its own dice, so it changes nothing else about the world
    this.garage.solid(this.cars[id]);
  }
  /** at: put it in that slot (a client filling in a stand-in), instead of at the end. */
  addContainer(kind: ContainerKind, x: number, z: number, yaw: number, items: Item[], at = this.containers.length) {
    const h = CONTAINERS[kind].h, c: Container = { id: Math.min(at, this.containers.length), kind, x, z, yaw, items, searched: false };
    this.containers[c.id] = c; this.touched.add(c.id);
    if (kind !== 'bag' && kind !== 'trunk') this.stream.addSolid({ x, z, yaw, mat: ['fridge', 'locker', 'toolbox', 'gunlocker', 'airdrop', 'stove', 'sink', 'washer', 'filing', 'bin', 'register', 'cooler', 'vending', 'mailbox'].includes(kind) ? 'metal' : kind === 'duffel' || kind === 'body' ? 'fabric' : 'wood', kind: 'container', ref: c.id, boxes: [[h[0], h[1], h[2], h[1]]] });
    return c;
  }
  /** Break an empty container up: it is gone for good. */
  removeContainer(c: Container) {
    if (c.gone) return;
    c.gone = c.searched = true; c.items = []; this.touched.add(c.id); if (c.kind !== 'bag' && c.kind !== 'trunk') this.stream.removeBox(c.x, c.z, c.id);
    for (const p of this.players.values()) if (p.open === c.id) p.open = -1;
  }
  dropItem(item: Item, x: number, z: number, auto = -1) {
    if (!this.auth) return; while (!this.floors.floorAt(x, z)) x -= OFF; // over an edge
    this.ground.push({ id: this.nextId++, item, x: x + this.rng.range(-0.25, 0.25), z: z + this.rng.range(-0.25, 0.25), yaw: this.rng.range(0, 6.28), auto });
    if (this.ground.length > 250) this.ground.shift();
  }

  damageProp(p: Prop, dmg: number, dx: number, dz: number) {
    if (!p.alive || p.kind === 'wreck') return;
    p.hp -= dmg;
    if (p.hp > 0) return;
    const t = { ...p.body.translation() }, d = PROPS[p.kind];
    this.removeProp(p);
    if (p.kind === 'barrel') this.fuses.push({ x: t.x, y: 0.6, z: t.z, t: 0.06 + this.rng.next() * 0.12, r: 6, dmg: 260, owner: this.shooter, fuel: true });
    const r = this.rng;
    for (let i = 0; i < 7; i++) this.spawnDebris(t.x + r.range(-1, 1) * d.h[0] * 0.6, t.y + r.range(-0.5, 0.6) * d.h[1], t.z + r.range(-1, 1) * d.h[2] * 0.6,
      d.h[0] * r.range(0.2, 0.55), 0.03, r.range(0.05, 0.12), d.mat, dx * 2 + r.range(-1.5, 1.5), r.range(0.5, 2.5), dz * 2 + r.range(-1.5, 1.5), r.range(0, 3));
    this.emit({ t: 'break', x: t.x, y: t.y, z: t.z, mat: d.mat, size: 1 });
    this.noise(t.x, t.z, 12);
  }
  spawnDebris(x: number, y: number, z: number, hx: number, hy: number, hz: number, mat: Mat, vx: number, vy: number, vz: number, yaw = 0) {
    if (this.headless) { this.emit({ t: 'debris', x, a: [x, y, z, hx, hy, hz, mat, vx, vy, vz, yaw] }); return; }
    if (this.view && Math.hypot(flat(this.view.x) - flat(x), this.view.z - z) > 45) return;
    const r = this.rng, spin = { x: r.range(-5, 5), y: r.range(-5, 5), z: r.range(-5, 5) }, turn = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    // At the limit the oldest piece becomes the new one: taking a body out makes the physics engine go through every wall on the map.
    const old = this.debris.length >= MAX_DEBRIS ? this.debris.shift()!.body : null;
    if (old) { this.world.removeCollider(old.collider(0), false); old.setTranslation({ x, y, z }, true); old.setRotation(turn, true); old.setLinvel({ x: vx, y: vy, z: vz }, true); old.setAngvel(spin, true); }
    const body = old ?? this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(vx, vy, vz)
      .setRotation(turn).setAngvel(spin).setAngularDamping(0.6).setLinearDamping(0.1));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx * 0.95, hy * 0.95, hz * 0.95).setDensity(MATERIALS[mat].density)
      .setFriction(0.8).setRestitution(0.1).setCollisionGroups(GROUPS.debris), body);
    this.debris.push({ id: this.nextId++, body, hx, hy, hz, mat, seed: r.next() });
  }

  hitCar(id: number) {
    const c = this.cars[id];
    c.hits++;
    if (c.alarm === 0) { c.alarm = 14; for (const p of this.players.keys()) this.emit({ t: 'msg', p, text: 'Car alarm. Everything nearby heard that' }); }
  }

  /** Throw loose scenery about. */
  blast(x: number, y: number, z: number, r: number) {
    for (const d of this.debris) this.push(d.body, 9, x, y, z, r);
    for (const c of this.corpses) if (c.bodies) for (const b of c.bodies) if (b) this.push(b, 10, x, y, z, r);
  }
  private push(b: RAPIER.RigidBody, k: number, x: number, y: number, z: number, r: number) {
    const t = b.translation(), dx = t.x - x, dy = t.y - y + 0.6, dz = t.z - z, d = Math.hypot(dx, dy, dz) + 0.05;
    if (d > r * 1.2) return;
    const f = k * b.mass() * (1 - d / (r * 1.2));
    b.applyImpulse({ x: dx / d * f, y: dy / d * f + f * 0.25, z: dz / d * f }, true);
  }
  explode(x: number, y: number, z: number, r: number, dmg: number, owner = 0, fuel = false) {
    this.shooter = owner;
    this.emit({ t: 'explosion', x, y, z, r, fuel: fuel || undefined });
    this.noise(x, z, 60); if (y < 2 && !levelOf(cellAt(x, z))) this.plants.press(x, z, r * 0.6);
    for (const b of this.st.blocksNear(x, z, r * 0.6 + 0.5)) {
      if (!b.alive) continue;
      const dx = b.x - x, dy = b.y - y, dz = b.z - z, d = Math.hypot(dx, dy, dz);
      if (d < r * 0.6) this.st.damageBlock(b, dmg * 1.5 * (1 - d / (r * 0.6)) ** 1.1, dx / (d + 0.1) * 2, dz / (d + 0.1) * 2);
    }
    for (const w of this.st.windows) {
      const d = Math.hypot(w.x - x, w.z - z);
      if (d < r * 1.8) { this.st.breakGlass(w); for (const b of w.boards) this.st.damageBoard(w, b, dmg * Math.max(0, 1 - d / r), 0, 0); }
    }
    for (const d of this.st.doors) {
      const k = Math.hypot(d.hx - x, d.hz - z);
      if (k < r * 0.8) this.st.damageDoor(d, dmg * 1.6 * (1 - k / (r * 0.8)), (d.hx - x) / (k + 0.1), (d.hz - z) / (k + 0.1));
    }
    this.blast(x, y, z, r); this.builds.blast(x, z, r, dmg); this.floors.blast(x, y, z, r, dmg);
    for (const p of [...this.props]) {
      if (!p.alive) continue;
      if (p.kind === 'wreck') { const t = p.body.translation(); this.wrecks.kick(p, x, z, dmg / 300 * (1 - Math.max(0, Math.hypot(t.x - x, t.z - z) - 1) / r)); continue; }
      this.push(p.body, 10, x, y, z, r);
      const t = p.body.translation(), d = Math.hypot(t.x - x, t.z - z);
      if (d < r) this.damageProp(p, dmg * (1 - d / r), (t.x - x) / (d + 0.1), (t.z - z) / (d + 0.1));
    }
    const dir = new Vector3();
    for (const zb of [...this.zombies]) {
      const d = Math.hypot(zb.x - x, zb.z - z);
      if (d > r) continue;
      const cover = this.canSee(x, y + 0.3, z, zb.x, 1.2, zb.z) ? 1 : 0.35;
      const f = (1 - d / r) * cover;
      dir.set((zb.x - x) / (d + 0.1), 0.5, (zb.z - z) / (d + 0.1));
      const parts = [1, 7, 9, 3, 5, 8, 10, 0];
      const n = f > 0.45 ? 4 : f > 0.2 ? 2 : 1;
      for (let i = 0; i < n && zb.alive; i++) damageZombie(this, zb, this.rng.pick(parts), dmg * f * 1.2, dir, 620 * f, true);
    }
    for (const p of this.players.values()) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < r && p.alive) {
        const cover = this.canSee(x, y + 0.3, z, p.x, p.prone > 0.5 ? 0.3 : p.crouch > 0.5 ? 0.8 : 1.3, p.z) ? 1 : 0.2;
        this.hurtPlayer(p, 130 * (1 - d / r) ** 1.4 * cover * (owner && owner !== p.id ? FRIENDLY : 1), 0.5, (p.x - x) / (d + 0.1), (p.z - z) / (d + 0.1), 'blast');
      }
    }
    this.st.updateSupport(); this.shooter = 0;
    this.wrecks.blast(x, y, z, r, dmg, owner);
  }

  /** Rolls where hits land, apart from everything else. */
  private dice = new Rng(1);
  hurtPlayer(p: Player, dmg: number, bleed: number, dx: number, dz: number, where: Hit = 'bite') {
    if (!this.auth || !p.alive || p.away || p.air > 0 || dmg < 0.5 || this.dev.god) return;
    if (p.down) { // hits on the ground cost time, not health
      p.down -= dmg * 0.3; this.emit({ t: 'hurt', p: p.id, dmg, dx, dz }); this.emit({ t: 'blood', x: p.x, y: 0.3, z: p.z, dx, dy: 0, dz, amount: 0.6 });
      if (p.down <= 0) this.killPlayer(p);
      return;
    }
    if (p.vest && where !== 'fire') {
      const v = VESTS[p.vest.id]!;
      p.vest.dura! -= dmg; dmg *= 1 - v.block; bleed *= 0.5;
      if (p.vest.dura! <= 0) { p.vest = null; this.emit({ t: 'msg', p: p.id, text: 'Your armour is ruined' }); }
    }
    p.hp -= dmg; p.pain = Math.min(1, p.pain + dmg / 30);
    const w = whereHit(where, this.dice);
    if (wound(p, w, where === 'blast' ? dmg * 0.6 : dmg, where !== 'fire') && p.hp > 0) this.emit({ t: 'msg', p: p.id, text: `Your ${PART[w].name} is broken: it needs a splint` });
    if (where === 'blast') wound(p, whereHit(where, this.dice), dmg * 0.6);
    p.vx += dx * 1.6; p.vz += dz * 1.6;
    if (this.rng.next() < bleed) p.bleed = Math.min(3, p.bleed + 1);
    this.emit({ t: 'hurt', p: p.id, dmg, dx, dz });
    if (where !== 'fire') this.emit({ t: 'blood', x: p.x, y: 1.2, z: p.z, dx, dy: 0, dz, amount: 0.6 });
    if (p.hp <= 0) this.dropPlayer(p);
  }
  /** Out of health. With a friend still on their feet you go down and can be helped up; otherwise that was it. */
  dropPlayer(p: Player) {
    if (!this.auth) { p.hp = 0.01; return; }
    const ps = [...this.players.values()];
    if (!ps.some(q => q !== p && q.alive && !q.down && !this.bots.has(q.id))) { for (const q of ps) if (q.alive) this.killPlayer(q); return; }
    if (p.car >= 0) this.garage.leave(p, true); p.hp = 0; p.bleed = 0; p.down = Math.max(DOWN.least, DOWN.time - DOWN.less * p.downs++); p.helped = 0;
    p.open = -1; p.reload = null; p.action = null; p.climb = null;
    this.emit({ t: 'down', p: p.id });
  }
  killPlayer(p: Player) {
    if (p.car >= 0) this.garage.leave(p, true); p.hp = 0; p.alive = false; p.down = 0; p.open = -1; p.action = null; p.reload = null; p.climb = null;
    this.emit({ t: 'died', p: p.id });
    if (![...this.players.values()].some(q => q.alive)) { this.over = true; this.emit({ t: 'over' }); return; }
    // The gear stays where they fell.
    const items: Item[] = [];
    for (const g of p.guns) if (g) items.push(gunItem(g));
    for (const i of [p.pack, p.vest, p.melee, ...p.inv]) if (i) stash(items, i);
    p.guns = [null, null, null]; p.pack = p.vest = p.melee = null; p.inv = [];
    if (items.length) { const c = this.addContainer('bag', p.x, p.z, p.yaw, items); c.searched = true; this.emit({ t: 'container', c }); }
    this.banner(`${p.name} is gone`, 'Call for help on a radio to bring them back');
  }

  // --- weather ---
  private skies: Weather; private skyDice: Rng; private skyBolt = 5; private told_ = { day: 0, n: 0, at: -99, next: 0 };
  private airOut = newAir(); private gale = newAir(); private soilOut: Soil = { wet: 0, depth: 0 };
  get weatherClock() { return clockAt(this.day, this.phase === 'night', this.phaseT); }
  /** Set the weather for everyone, or 'none' to let it be. */
  setWeather(k: Forced) { this.dev.weather = k; this.dev.weatherAt = this.weatherClock; }
  private airInto(x: number, z: number, out: Air) {
    this.skies.air(this.weatherClock, x, z, out);
    return this.dev.weather !== 'none' ? forcedAir(this.dev.weather, out) : extremes(out, this.force('storm'), this.force('fog'));
  }
  /** The weather outdoors at a spot (check indoors yourself). The object is reused: the next call overwrites it. */
  air(x: number, z: number): Air { return this.airInto(x, z, this.airOut); }
  /** Wet ground and lying snow outdoors at a spot. The object is reused: the next call overwrites it. */
  soil(x: number, z: number): Soil {
    const t = this.weatherClock, s = this.skies.soil(t, x, z, this.soilOut), k = this.dev.weather;
    if (k === 'none') { s.wet = Math.max(s.wet, 0.7 * this.force('storm')); return s; } // a storm night the schedule did not plan
    const since = t - this.dev.weatherAt; return forcedSoil(k, s, this.dev.clock && since >= 0 ? Math.min(1, since / WEATHER.ramp) : 1);
  }
  /** How stormy it is at a spot, 0 to 1. Leaves air()'s object alone. */
  storminess(x: number, z: number) { return storminessOf(this.airInto(x, z, this.gale)); }
  /** Lightning in ordinary storms. Storm nights have their own, and fog has none. */
  private thunder(dt: number) {
    if ((this.skyBolt -= dt) > 0) return;
    this.skyBolt = 2;
    const ps = [...this.players.values()].filter(p => p.alive && !p.away); if (!ps.length || this.force('storm') && this.phase === 'night' || this.force('fog')) return;
    const p = this.skyDice.pick(ps), s = this.storminess(p.x, p.z); if (s < WEATHER.bolt) return;
    const a = this.skyDice.range(0, 6.283), d = this.skyDice.range(30, 120); this.skyBolt = this.skyDice.range(...STORM.bolt) * (1 + 2 * (1 - s));
    this.bolt(flat(p.x) + Math.sin(a) * d, p.z + Math.cos(a) * d);
  }
  private flashAt = -99;
  private bolt(x: number, z: number) { this.flashAt = this.time; this.emit({ t: 'bolt', x, z }); }
  /** Lightning is lighting everything up. Server only: a client is told of bolts and never asks. */
  get flash() { return this.time - this.flashAt < FLASH.secs; }
  /** By day, the radio says when notable weather is a few hours off: twice a day at most. */
  private weatherReport() {
    const t = this.weatherClock, f = this.told_, h = t - (this.day - 1) * 24;
    if (f.day !== this.day) { f.day = this.day; f.n = 0; f.at = -99; f.next = 0; }
    if (t < f.next || h < 7 || this.phaseT < CYCLE.warn + 10 || f.n >= 2 || t - f.at < 5 || this.dev.weather !== 'none') return;
    f.next = t + 0.5;
    // Stay clear of tonight's own warning, and leave the weather of a fog or storm night to it.
    const k = this.special; if (k && (h > 10.5 && h < 13 || this.told && (k === 'fog' || k === 'storm'))) return;
    const c = this.centre(), o = c && outlook(this.seed, t, c.x, c.z); if (!o) return;
    f.n++; f.at = t; this.banner(`Forecast: ${OUTLOOK[o].name}`, OUTLOOK[o].radio); this.emit({ t: 'sound', id: 'radio', x: 0, z: 0, p: 0 });
  }

  // --- day, night and the horde ---
  get phaseLen() { return this.phase === 'day' ? CYCLE.day(this.day) : CYCLE.night(this.day); }
  /** Hour of the day, 0 to 24. */
  get hour() { const k = clamp(1 - this.phaseT / this.phaseLen, 0, 1); return this.phase === 'day' ? 6 + 14 * k : (20 + 10 * k) % 24; }
  /** Daylight, 0 to 1. */
  get light() {
    if (this.phase === 'night') return this.toSpawn.length ? 0 : 0.35 * clamp(1 - this.phaseT / 14, 0, 1);
    return Math.min(clamp(0.35 + (this.phaseLen - this.phaseT) / 15, 0, 1), clamp(this.phaseT / CYCLE.warn, 0, 1));
  }
  /** How strongly a special night is felt, 0 to 1. Weather rolls in at dusk and clears before dawn; the power fails at dark. */
  force(k: SpecialNight) {
    if (this.special !== k) return 0;
    if (this.phase === 'night') return clamp(this.phaseT / 7, 0, 1);
    return this.told && k !== 'blackout' ? clamp(1 - this.phaseT / CYCLE.warn, 0, 1) : 0;
  }
  /** Choose what tonight will be, and tell everyone over the radio. */
  forecast(k: SpecialNight | null) {
    this.special = k; this.told = true;
    if (k) { this.banner(`Radio: ${NIGHT_INFO[k].name.toLowerCase()} tonight`, NIGHT_INFO[k].radio); this.emit({ t: 'sound', id: 'radio', x: 0, z: 0, p: 0 }); }
  }
  private centre() {
    let x = 0, z = 0, n = 0;
    for (const p of this.players.values()) if (p.alive) { x += flat(p.x); z += p.z; n++; }
    return n ? { x: x / n, z: z / n } : null;
  }
  banner(big: string, small: string) { this.emit({ t: 'banner', big, small }); }

  startNight() {
    const n = this.day, r = this.rng, owed = this.missions.nightfall(); if (owed.debt === 'siege') this.special = 'siege';
    this.phase = 'night'; this.phaseT = CYCLE.night(n);
    const kind = this.special, siege = kind === 'siege'; this.told = true; this.boltT = 5;
    const count = Math.round(CYCLE.horde(n) * (siege ? SIEGE.horde : 1) * (owed.debt === 'more' ? MISSION.more : 1) * (1 + 0.6 * (Math.max(1, [...this.players.values()].filter(p => p.alive && !p.away).length) - 1))), run = CYCLE.runners(n);
    this.toSpawn = Array.from({ length: count }, (): ZType => { const k = r.next(); return k < run ? 'runner' : k < run + CYCLE.crawlers(n) ? 'crawler' : 'walker'; });
    for (let i = 0; i < CYCLE.brutes(n); i++) this.toSpawn.splice(r.int(this.toSpawn.length * 0.7), 0, 'brute');
    if (siege) for (let i = 0, b = SIEGE.brutes(n); i < b; i++) this.toSpawn.splice(Math.round((i + 0.5) / b * this.toSpawn.length), 0, 'brute'); // some in every wave, the first included
    // Screamers and armoured ones take the place of ordinary walkers, spread over the waves.
    for (const [k, c] of [['screamer', CYCLE.screamers(n)], ['armored', CYCLE.armored(n)]] as [ZType, number][]) for (let i = 0; i < c; i++) {
      const l = this.toSpawn, j = Math.floor((i + (k === 'armored' ? 0.3 : 0.6)) / c * l.length); for (let q = 0; q < l.length; q++) if (l[(j + q) % l.length] === 'walker') { l[(j + q) % l.length] = k; break; }
    }
    if (owed.debt === 'butcher') this.toSpawn.splice(Math.floor(this.toSpawn.length * 0.75), 0, 'butcher'); // early on, while you are still fresh
    this.pulses = 3 + Math.floor(n / 2); this.pulse = 0; this.spawnT = 0;
    this.waveDir = r.range(0, 6.283);
    for (const p of this.players.values()) p.light = true;
    this.emit({ t: 'phase', phase: 'night', day: n });
    if (kind) { this.banner(`Night ${n}: ${NIGHT_INFO[kind].name.toLowerCase()}`, owed.text || NIGHT_INFO[kind].start); if (kind === 'blackout' || siege) this.emit({ t: 'sound', id: kind, x: 0, z: 0, p: 0 }); }
    else this.banner(`Night ${n}`, owed.text || `${count} of them have your scent. Hold your walls`);
  }
  startDay() {
    const r = this.rng;
    this.day++; this.phase = 'day'; this.phaseT = CYCLE.day(this.day); this.warned = false; this.toSpawn = [];
    this.special = specialOf(this.seed, this.day); this.told = false;
    for (const z of this.zombies) z.horde = false; // survivors of the night become wanderers
    this.dropAt = this.phaseT * r.range(0.55, 0.8);
    // The dead drift back in, a little nastier every day. Loot does not.
    for (let i = 0; i < 30 + this.day * 8; i++) {
      const x = r.range(-240, 240), z = r.range(-240, 240);
      if (!this.nav.isOpen(x, z) || this.nearestPlayer(x, z).d < 80) continue;
      if (r.next() < CYCLE.runners(this.day)) { this.stream.addPop(x, z, 'runner'); continue; }
      const k = r.next(), n = this.day, a = 0.01 * n, b = a + Math.min(0.14, 0.03 * n), c = b + (n < 3 ? 0 : 0.03), e = c + (n < 4 ? 0 : Math.min(0.08, 0.01 * n));
      this.stream.addPop(x, z, k < a ? 'brute' : k < b ? 'crawler' : k < c ? 'screamer' : k < e ? 'armored' : 'walker');
    }
    for (const p of this.players.values()) { p.light = false; p.downs = 0; }
    this.emit({ t: 'phase', phase: 'day', day: this.day });
    this.banner(`Day ${this.day}`, 'Fix what they broke and restock before dark');
  }
  /** A horde zombie that fell too far behind rejoins the queue. */
  recycle(type: ZType) { if (this.phase === 'night') this.toSpawn.push(type); }
  aliveHorde() { if (!this.auth) return this.left; let n = this.toSpawn.length; for (const z of this.zombies) if (z.horde) n++; return n; }

  private director(dt: number) {
    if (this.over) return;
    if (this.auth) this.thunder(dt);
    if (this.phase === 'day') {
      if (this.auth) this.weatherReport();
      const was = this.phaseT, dim = CYCLE.warn * 0.4; this.phaseT -= dt * this.dev.clock;
      if (was > dim && this.phaseT <= dim) for (const p of this.players.values()) p.light = true; // before it gets too dark to see without
      if (!this.told && this.special && this.phaseT < this.phaseLen * SPECIAL.warn) this.forecast(this.special);
      if (this.phaseT < this.dropAt) { this.dropAt = -1; this.callDrop(); }
      if (!this.warned && this.phaseT < CYCLE.warn) { this.warned = true; this.banner('Dusk', 'Get inside and board up. They come after dark'); this.emit({ t: 'sound', id: 'dusk', x: 0, z: 0, p: 0 }); }
      if (this.phaseT <= 0) this.startNight();
      return;
    }
    const len = this.phaseLen, gap = len * 0.72 / this.pulses, elapsed = len - this.phaseT;
    if (this.pulse < this.pulses && elapsed >= this.pulse * gap + 4) {
      this.pulse++;
      if (this.pulse > 1) { this.waveDir += this.rng.sign() * this.rng.range(0.5, 2.2); this.emit({ t: 'sound', id: 'howl', x: 0, z: 0, p: 0 }); }
    }
    this.spawnT -= dt;
    if (this.special === 'storm' && this.phaseT > 8 && (this.boltT -= dt) <= 0) {
      const c = this.centre(), a = this.rng.range(0, 6.283), d = this.rng.range(30, 120); this.boltT = this.rng.range(...STORM.bolt);
      if (c) this.bolt(c.x + Math.sin(a) * d, c.z + Math.cos(a) * d);
    }
    const ps = [...this.players.values()].filter(p => p.alive);
    const hold = this.pulse >= this.pulses ? 0 : Math.round(CYCLE.horde(this.day) * (this.special === 'siege' ? SIEGE.horde : 1) * (1 - this.pulse / this.pulses)); // kept back for later pulses
    if (ps.length && this.toSpawn.length > hold && this.spawnT <= 0 && this.zombies.length < 150) {
      this.spawnT = Math.max(0.1, 0.4 - this.day * 0.025);
      const p = this.rng.pick(ps), s = this.findSpot(p.x, p.z, 30, 42, this.special !== 'blackout' && this.rng.next() < 0.75 ? this.waveDir : undefined, p.field);
      if (s) spawnZombie(this, this.toSpawn.pop()!, s.x, s.z, true);
    }
    // Once the last one drops, the rest of the night passes quickly.
    const clear = this.pulse >= this.pulses && !this.aliveHorde();
    if (clear && this.phaseT > 8) this.phaseT = Math.max(8, this.phaseT - dt * 14);
    this.phaseT -= dt * this.dev.clock;
    if (this.phaseT <= 0) this.startDay();
  }

  callDrop() {
    const c = this.centre(); if (!c || this.drop) return;
    let s: { x: number; z: number } | null = null;
    for (let i = 0; i < 60 && !s; i++) {
      const q = this.findSpot(c.x, c.z, 55, 130);
      if (q && Math.abs(q.x) < 225 && Math.abs(q.z) < 225 && [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => this.nav.isOpen(q.x + a, q.z + b))) s = q;
    }
    if (!s) return;
    this.drop = { ...s, y: 70, t: 0, yaw: this.rng.range(0, 6.28) };
    this.dropMark = s;
    this.emit({ t: 'plane', x: s.x, z: s.z, yaw: this.drop.yaw });
    this.banner('Supply drop', 'Marked on your map. They heard it come down too');
  }
  /** What a mission's plane carries, instead of the usual. */
  private gift: Item[] | null = null;
  /** A plane with something for you, to land close by. False when there is one in the air already: then it lies on the ground here. */
  sendDrop(x: number, z: number, items: Item[]) {
    let s: { x: number; z: number } | null = null;
    for (let i = 0; i < 60 && !s; i++) { const q = this.findSpot(x, z, 5 + i * 0.1, 14 + i * 0.4); if (q && [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].every(([a, b]) => this.nav.isOpen(q.x + a, q.z + b))) s = q; }
    if (this.drop || !s) { const o = this.openNear(x + 1.5, z + 1.5), c = this.addContainer('duffel', o.x, o.z, 0, items); this.emit({ t: 'container', c }); return false; }
    this.gift = items; this.drop = { ...s, y: 70, t: 0, yaw: this.rng.range(0, 6.28) }; this.dropMark = s; this.emit({ t: 'plane', x: s.x, z: s.z, yaw: this.drop.yaw }); return true;
  }
  /** Lower the crate. Returns true on landing. */
  sinkDrop(dt: number) { const d = this.drop!; d.t += dt; if (d.t > 4) d.y -= dt * 4.2; return d.y <= 0; }
  private updateDrop(dt: number) {
    const d = this.drop!;
    if (!this.sinkDrop(dt)) return;
    this.drop = null; const { gift } = this; this.gift = null;
    const s = (this.seed ^ Math.imul(Math.round(d.x * 8), 73856093) ^ Math.imul(this.day + 1, 19349663)) >>> 0;
    const c = this.addContainer('airdrop', d.x, d.z, d.yaw, gift ?? settle(s, 'airdrop', 'military', rareFinds(s, 'airdrop', rollLoot(this.rng, 'airdrop'))));
    this.emit({ t: 'container', c });
    this.emit({ t: 'sound', id: 'thud', x: d.x, z: d.z });
    this.noise(d.x, d.z, gift ? 25 : 60); if (gift) return;
    for (let i = 0; i < 5 + this.day * 2; i++) this.stream.addPop(d.x + this.rng.range(-16, 16), d.z + this.rng.range(-16, 16), this.rng.next() < CYCLE.runners(this.day + 1) ? 'runner' : 'walker');
  }

  /** The operator, with something they know. */
  radio(title: string, text: string) { this.banner(`Radio: ${title}`, text); this.emit({ t: 'sound', id: 'radio', x: 0, z: 0, p: 0 }); }
  /** Flat keys already talked about, by door. */
  private keysHeard = new Set<number>();
  /** The first time somebody gets a flat key: the operator reads the tag back, and the block goes on the map. */
  heardOfKey(it: Item) {
    if (!this.auth || it.door === undefined || this.keysHeard.has(it.door)) return; this.keysHeard.add(it.door);
    const d = this.st.doorAt.get(it.door), q = d && this.map.pois.filter(q => q.kind === 'apartments').sort((a, b) => Math.hypot(a.x - flat(d.hx), a.z - d.hz) - Math.hypot(b.x - flat(d.hx), b.z - d.hz))[0];
    if (q && !q.known) { q.known = true; this.emit({ t: 'poi', id: q.id }); }
    this.radio('a key with a tag', `${it.tag}. I know that block. If the door is still locked, nobody has had what is behind it`);
  }
  /** Uncover the map around a player and note new places. */
  explore(p: { id?: number; x: number; z: number }) {
    if (this.auth) this.atlas.readSigns(p);
    const R = this.light > 0.4 ? 4 : 3, px = flat(p.x), cx = Math.floor(px / 8) + SEEN / 2, cz = Math.floor(p.z / 8) + SEEN / 2;
    for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) if (x * x + z * z <= R * R + 1) {
      const a = cx + x, b = cz + z, i = Math.floor(a / SEEN), j = Math.floor(b / SEEN);
      this.fogPage(i, j)[(b - j * SEEN) * SEEN + a - i * SEEN] = 1;
    }
    for (const q of this.map.pois) if (!q.known && Math.hypot(q.x - px, q.z - p.z) < q.r + 7) if (this.auth) { q.known = true; this.emit({ t: 'poi', id: q.id }); if (q.kind === 'apartments') this.radio(q.name, 'People in that block held on to things: rifles in one flat, medicine in another. Those doors have locks of their own'); else this.banner(q.name, q.special ? 'Worth searching' : 'Found'); }
  }

  /** A bottle breaks on the first thing it hits: anything that changes its flight at once. */
  smashed(n: Nade) { const l = n.body.linvel(), v = n.v, hit = !!v && Math.hypot(l.x - v.x, l.y - v.y + 9.81 * TICK, l.z - v.z) > 1.2; n.v = { x: l.x, y: l.y, z: l.z }; return hit; }

  /** A list of inputs for one player runs them all in this tick, for catching up after a network hiccup. */
  step(inputs: Map<number, PlayerInput | PlayerInput[]>) {
    const dt = TICK;
    this.tick++; this.time += dt;
    if (this.autoTiles && this.tick % 30 === 0) this.grow();
    for (const p of this.players.values()) {
      const i = inputs.get(p.id) ?? (this.bots.has(p.id) ? botInput(inputs, p) : undefined);
      if (Array.isArray(i)) i.forEach((one, k) => { if (k) this.place(p); updatePlayer(this, p, one, dt); }); else updatePlayer(this, p, i, dt);
    }
    updateCarry(this, dt); this.garage.update(dt);
    stepProjectiles(this, dt);
    this.st.update(dt); this.builds.update(dt);

    this.stream.update();
    const stale = this.navVer !== this.nav.version;
    let k = 0;
    for (const p of this.players.values()) if (p.alive && ((this.tick + k++ * 4) % 15 === 0 || (stale && this.tick % 5 === 0))) this.nav.compute(p.field, p.x, p.z);
    if (this.tick % 5 === 0) this.navVer = this.nav.version;
    if (this.tick % 30 === 3) for (const p of this.players.values()) if (p.alive) this.explore(p);
    if (this.noiseAt) {
      if (this.tick % 30 === 7) this.nav.compute(this.noiseField, this.noiseAt.x, this.noiseAt.z);
      this.noiseAt.t -= dt; if (this.noiseAt.t <= 0) this.noiseAt = null;
    }
    this.wrecks.update(dt); updateFurniture(this, dt); this.fire.update(dt); this.plants.update(); updateZombies(this, dt); if (this.auth) this.wild.update(dt); this.tracks.update(this, dt);

    for (let i = this.nades.length - 1; i >= 0; i--) {
      const n = this.nades[i];
      n.fuse -= dt; if (n.bottle && this.smashed(n)) n.fuse = 0;
      if (n.fuse <= 0) {
        const t = { ...n.body.translation() };
        this.world.removeRigidBody(n.body); this.nades.splice(i, 1);
        if (n.bottle) { while (!this.floors.floorAt(t.x, t.z)) t.x -= OFF;/* off an outside wall upstairs: it falls to whatever is below */ this.emit({ t: 'break', x: t.x, y: 0.2, z: t.z, mat: 'glass', size: 0.4 }); this.noise(t.x, t.z, 18); if (n.lit) this.fire.splash(t.x, t.z, undefined, n.owner); continue; }
        this.explode(t.x, Math.max(0.25, t.y), t.z, 6.5, 300, n.owner);
      }
    }
    for (let i = this.fuses.length - 1; i >= 0; i--) {
      const f = this.fuses[i];
      if ((f.t -= dt) <= 0) { this.fuses.splice(i, 1); this.explode(f.x, f.y, f.z, f.r, f.dmg, f.owner, f.fuel); if (f.fuel) this.fire.splash(f.x, f.z, 2, f.owner); }
    }
    for (const c of this.cars) if (c.alarm > 0) {
      c.alarm -= dt;
      if (c.alarm <= 0) c.alarm = -1;
      else if (this.tick % 30 === 0) { this.noise(c.x, c.z, 50); this.emit({ t: 'sound', id: 'alarm', x: c.x, z: c.z }); }
    }
    for (const g of this.ground) if (g.auto > 0) g.auto = Math.max(0, g.auto - dt);
    if (this.drop) this.updateDrop(dt);
    if (this.call) updateCall(this, dt); this.missions.update(dt);
    this.director(dt);
    this.world.step();
    this.floors.update(dt); updateCorpses(this);
  }
}
