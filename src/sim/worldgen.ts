// Random world generator, set on the Taymyr Peninsula (docs/LORE.md). The same seed always builds the same map, so co-op only has to share a number.
// The map is endless: generate() builds one 512 m tile. Tile (0, 0) is the original map; tile (i, j) is the same recipe moved i, j tiles over, with its own seed.
import { BOUND, GRID, HALF, ROWS, SH, STRIDE, type Mat, type ZType } from './config.ts';
import { CONTAINERS, makeItem, rareFinds, rollLoot, type ContainerKind } from './items.ts';
import { placeOfPoi, placeOfRole, settle, type Place as Setting } from './loot.ts';
import { clamp, Rng, steadyMath as Math } from './rng.ts';
import type { PropKind, Sim } from './sim.ts';
import { PROPS } from './sim.ts';
import { cellAt, cellX, cellZ, idx, type Roof, type WallSpec } from './structures.ts';
import { Furnisher, type Role } from './rooms.ts';
import { layTown } from './towns.ts';
import { drawBig, frame, isBig, type Big, type BigKind } from './plans.ts';
import { chooseFields, inside, sow } from './fields.ts';
import type { Sown } from './plants.ts';
import { uniqueNames } from './names.ts';
import { hash01, MALL, mallOf, regionOf, riverOf, TILE, tileSeed, type Region } from './tiles.ts';

/** Ground types stored per half-metre cell. 4 to 6 are indoors. */
export const GROUND = { grass: 0, road: 1, dirt: 2, lot: 3, wood: 4, tile: 5, concrete: 6, forest: 7, field: 8, tundra: 9, bog: 10, water: 11, gravel: 12 };
export type PoiKind = 'town' | 'police' | 'clinic' | 'store' | 'military' | 'farm' | 'warehouse' | 'gas' | 'cabin' | 'camp' | 'hamlet' | 'garage'
  | BigKind | 'logging' | 'ranger' | 'weather' | 'airstrip' | 'herders' | 'compressor' | 'pier' | 'fishing' | 'mine' | 'radar' | 'gulag';
export interface Poi { id: number; kind: PoiKind; name: string; x: number; z: number; r: number; known: boolean; special: boolean }
export interface Road { pts: { x: number; z: number }[]; width: number; paved: boolean }
export interface Lamp { x: number; y: number; z: number; kind: 'street' | 'lantern' | 'fire'; yaw: number }
export interface Building { kind: BKind; x0: number; z0: number; x1: number; z1: number; /** the big ones are planned in advance, all storeys at once (plans.ts) */ plan?: Big; /** what sort of place it stands in (loot.ts) */ place?: Setting }
export interface WorldMap {
  seed: number; ground: Uint8Array; roads: Road[]; pois: Poi[]; lamps: Lamp[]; buildings: Building[];
  trees: { x: number; z: number; s: number; r: number }[]; rocks: { x: number; z: number; s: number; r: number }[];
  tents: { x: number; z: number; yaw: number; big: boolean }[]; start: { x: number; z: number };
  /** Corn, wheat, reeds and long grass (plants.ts). */ plants?: Sown;
}
export type BKind = 'house' | 'cabin' | 'store' | 'police' | 'clinic' | 'warehouse' | 'garage' | 'barn' | 'gas' | 'barracks' | BigKind;
export type Side = 'n' | 's' | 'e' | 'w';
export interface Room { x0: number; z0: number; x1: number; z1: number; role: string }
interface Line { axis: 'x' | 'z'; fixed: number; a0: number; a1: number; mat: Mat; ext: boolean }
type Cut = 'door' | 'mdoor' | 'window' | 'gap' | 'open';

/** What building() made. door: just outside the front door. */
export interface Built { rooms: Room[]; b: Building; door: { x: number; z: number } }
const STYLE: Record<Exclude<BKind, BigKind>, { w: [number, number]; d: [number, number]; ext: Mat[]; tints: number[]; inner: Mat; metal: boolean; roof: 'gable' | 'flat'; minRoom: number; floor: number; big: number }> = {
  house: { w: [20, 28], d: [16, 22], ext: ['siding', 'brick', 'siding'], tints: [0xd8d2c0, 0xaebcc0, 0xc7b48c, 0xb7c0a2, 0xc09a86], inner: 'drywall', metal: false, roof: 'gable', minRoom: 6, floor: GROUND.wood, big: 0 },
  cabin: { w: [14, 18], d: [12, 14], ext: ['wood'], tints: [0xa88a68], inner: 'wood', metal: false, roof: 'gable', minRoom: 6, floor: GROUND.wood, big: 0 },
  store: { w: [26, 32], d: [18, 22], ext: ['concrete', 'brick'], tints: [0xffffff, 0xd9cfb8], inner: 'drywall', metal: true, roof: 'flat', minRoom: 7, floor: GROUND.tile, big: 0 },
  police: { w: [32, 34], d: [22, 24], ext: ['concrete'], tints: [0xbcc6cf], inner: 'brick', metal: true, roof: 'flat', minRoom: 7, floor: GROUND.tile, big: 0 },
  clinic: { w: [30, 32], d: [20, 22], ext: ['concrete'], tints: [0xeceee8], inner: 'drywall', metal: true, roof: 'flat', minRoom: 6, floor: GROUND.tile, big: 0 },
  warehouse: { w: [38, 44], d: [24, 28], ext: ['concrete'], tints: [0xa9a79c], inner: 'drywall', metal: true, roof: 'flat', minRoom: 99, floor: GROUND.concrete, big: 6 },
  garage: { w: [20, 24], d: [16, 18], ext: ['brick', 'concrete'], tints: [0xcfc6ba], inner: 'drywall', metal: true, roof: 'flat', minRoom: 99, floor: GROUND.concrete, big: 6 },
  barn: { w: [22, 26], d: [16, 18], ext: ['wood'], tints: [0xb0583f, 0x94785a], inner: 'wood', metal: false, roof: 'gable', minRoom: 99, floor: GROUND.dirt, big: 6 },
  gas: { w: [18, 20], d: [12, 14], ext: ['concrete'], tints: [0xd8d0c0], inner: 'drywall', metal: true, roof: 'flat', minRoom: 5, floor: GROUND.tile, big: 0 },
  barracks: { w: [26, 28], d: [12, 14], ext: ['siding'], tints: [0x7c8467], inner: 'drywall', metal: true, roof: 'gable', minRoom: 99, floor: GROUND.concrete, big: 0 },
};
/** Big buildings (plans.ts). half: room to look for, in metres: across the front and from front to back. back: how far the middle of the building is behind the middle of its land. near: to a highway. odds: on tiles past the first, those with a town. */
const BIGS: Record<BigKind, { half: [number, number]; back: number; near: number; odds: number; ext: Mat; tints: number[]; roof: number; name: string }> = {
  hospital: { half: [25, 23], back: 8.5, near: 60, odds: 0.35, ext: 'concrete', tints: [0xd9ddd6, 0xcfd6d8, 0xdcd3c2], roof: 0x565a59, name: 'Городская больница [City hospital]' },
  apartments: { half: [23, 20], back: 9.5, near: 70, odds: 0.45, ext: 'concrete', tints: [0xcfc7b4, 0xbfc4bd, 0xc9bba6, 0xb9bfc6], roof: 0x55524c, name: 'Жилой дом [Apartment block]' },
  school: { half: [29, 25], back: -1, near: 80, odds: 0.35, ext: 'brick', tints: [0xd8c9b4, 0xc9a48c, 0xcfc3a8], roof: 0x5a564f, name: 'Школа [School]' },
  firestation: { half: [18, 17], back: 7, near: 45, odds: 0.5, ext: 'brick', tints: [0xd2a08c, 0xcdb39a, 0xc48f7c], roof: 0x55534e, name: 'Пожарная часть [Fire station]' },
  mall: { half: MALL.half, back: 22, near: 0, odds: 0, ext: 'concrete', tints: [0xd6cfc0, 0xcfd2d0, 0xd8c8b0], roof: 0x5d5f5e, name: 'Торговый центр [Northern Lights Mall]' }, // there is one, and mallOf says where
};
const ROOFS = { gable: [0x4a3b34, 0x3e4347, 0x5a3a30, 0x45483c], flat: [0x4d4f4e, 0x5a5751, 0x3f4448] };
const CARS = [0x7d2f2a, 0x4a5a63, 0x8a8468, 0x35523f, 0x55606e, 0x9a9a94, 0x2d2f33];
// Place names: Russian, with the English in brackets (see docs/LORE.md). Keep 16 surnames: the shuffle's length is part of the seed's layout.
const SURNAMES: [ru: string, en: string][] = [['Петров', 'Petrov'], ['Иванов', 'Ivanov'], ['Смирнов', 'Smirnov'], ['Кузнецов', 'Kuznetsov'], ['Соколов', 'Sokolov'], ['Волков', 'Volkov'], ['Морозов', 'Morozov'], ['Лебедев', 'Lebedev'],
  ['Козлов', 'Kozlov'], ['Новиков', 'Novikov'], ['Орлов', 'Orlov'], ['Зайцев', 'Zaitsev'], ['Медведев', 'Medvedev'], ['Белов', 'Belov'], ['Громов', 'Gromov'], ['Комаров', 'Komarov']];
const NAMES = SURNAMES.map((_, i) => i);
/** More families, drawn from their own random stream so they never move a building. -ов/-ев/-ин only: the place names add -а and -ка. */
const MORE_SURNAMES: [ru: string, en: string][] = [['Попов', 'Popov'], ['Васильев', 'Vasiliev'], ['Павлов', 'Pavlov'], ['Семёнов', 'Semyonov'], ['Голубев', 'Golubev'], ['Виноградов', 'Vinogradov'],
  ['Богданов', 'Bogdanov'], ['Воробьёв', 'Vorobyov'], ['Фёдоров', 'Fyodorov'], ['Михайлов', 'Mikhailov'], ['Беляев', 'Belyaev'], ['Тарасов', 'Tarasov'], ['Жуков', 'Zhukov'], ['Никитин', 'Nikitin'],
  ['Соловьёв', 'Solovyov'], ['Баранов', 'Baranov'], ['Ершов', 'Yershov'], ['Ильин', 'Ilyin'], ['Калинин', 'Kalinin'], ['Киселёв', 'Kiselyov'], ['Макаров', 'Makarov'], ['Андреев', 'Andreyev'],
  ['Ковалёв', 'Kovalyov'], ['Ефимов', 'Yefimov'], ['Титов', 'Titov'], ['Носков', 'Noskov'], ['Гусев', 'Gusev'], ['Кудрявцев', 'Kudryavtsev'], ['Борисов', 'Borisov'], ['Романов', 'Romanov'],
  ['Воронин', 'Voronin'], ['Сорокин', 'Sorokin'], ['Яковлев', 'Yakovlev'], ['Григорьев', 'Grigoriev'], ['Степанов', 'Stepanov'], ['Николаев', 'Nikolaev'], ['Захаров', 'Zakharov'], ['Зуев', 'Zuev'],
  ['Тихонов', 'Tikhonov'], ['Крылов', 'Krylov'], ['Фролов', 'Frolov'], ['Широков', 'Shirokov'], ['Дьяконов', 'Dyakonov'], ['Савельев', 'Saveliev'], ['Ширяев', 'Shiryaev'], ['Блинов', 'Blinov'],
  ['Куликов', 'Kulikov'], ['Рябов', 'Ryabov']];
const FAMILY = [...SURNAMES, ...MORE_SURNAMES];
const TOWNS = ['Чернореченск [Black River]', 'Холодный Ключ [Cold Spring]', 'Красноборск [Red Pines]', 'Северск [North Town]', 'Каменка [Stony Creek]', 'Тихий Яр [Quiet Ravine]', 'Новая Заря [New Dawn]', 'Ледянск [Ice Town]'];
const CAMPS = ['Лагерь выживших [Survivor camp]', 'Охотничий стан [Hunters\' camp]', 'Брошенный лагерь [Abandoned camp]'];
/** Store, garage, gas, farm, depot, cabin, village: named after a family, the Russian way. */
const PLACE = {
  store: (s: number) => `Магазин ${FAMILY[s][0]}а [${FAMILY[s][1]}'s store]`, garage: (s: number) => `Гараж ${FAMILY[s][0]}а [${FAMILY[s][1]}'s garage]`,
  gas: (s: number) => `Заправка ${FAMILY[s][0]}а [${FAMILY[s][1]}'s gas]`, farm: (s: number) => `Хутор ${FAMILY[s][0]}а [${FAMILY[s][1]} farm]`,
  warehouse: (s: number) => `Склад ${FAMILY[s][0]}а [${FAMILY[s][1]} depot]`, cabin: (s: number) => `Изба ${FAMILY[s][0]}а [${FAMILY[s][1]}'s cabin]`,
  hamlet: (s: number) => `${FAMILY[s][0]}ка [${FAMILY[s][1]}ka village]`,
};

type Want = [kind: PoiKind, n: number, hx: number, hz: number, o?: { min?: number; near?: number; water?: number }];
/** What each region looks like and what people built there. woods: more or fewer trees; tree: tree size; rock: share of rocks. */
const REGIONS: Record<Exclude<Region, 'home'>, { woods: number; tree: [number, number]; rock: number; dense: number; town: boolean; places: Want[] }> = {
  taiga: { dense: 1, woods: 0.13, tree: [0.85, 1.45], rock: 0.05, town: true, places: [['military', 1, 27, 23, { min: 130 }], ['gas', 1, 14, 11, { near: 34 }], ['hamlet', 1, 30, 22, { near: 45 }], ['logging', 2, 26, 20, { near: 80 }],
    ['ranger', 1, 13, 11], ['farm', 1, 24, 21], ['warehouse', 1, 17, 15, { near: 70 }], ['cabin', 6, 9, 8], ['camp', 6, 7, 7]] },
  tundra: { dense: 0.22, woods: -0.42, tree: [0.4, 0.72], rock: 0.18, town: false, places: [['weather', 1, 17, 15], ['airstrip', 1, 24, 84, { min: 60 }], ['herders', 2, 13, 13], ['warehouse', 1, 17, 15, { near: 60 }],
    ['gas', 1, 14, 11, { near: 30, min: 40 }], ['cabin', 4, 9, 8], ['camp', 4, 7, 7]] },
  bog: { dense: 0.7, woods: -0.1, tree: [0.5, 0.95], rock: 0.03, town: true, places: [['compressor', 1, 23, 19, { near: 90 }], ['ranger', 1, 13, 11], ['hamlet', 1, 30, 22, { near: 45 }], ['farm', 1, 24, 21],
    ['cabin', 5, 9, 8], ['camp', 5, 7, 7]] },
  river: { dense: 1, woods: 0.02, tree: [0.7, 1.3], rock: 0.04, town: true, places: [['pier', 1, 14, 12, { water: 14 }], ['fishing', 2, 12, 10, { water: 12 }], ['hamlet', 1, 30, 22, { near: 45 }], ['farm', 2, 24, 21],
    ['gas', 1, 14, 11, { near: 34 }], ['warehouse', 1, 17, 15, { near: 70 }], ['cabin', 4, 9, 8], ['camp', 5, 7, 7]] },
  hills: { dense: 0.5, woods: -0.24, tree: [0.6, 1.1], rock: 0.4, town: false, places: [['mine', 1, 29, 25, { min: 60 }], ['radar', 1, 19, 19, { min: 90 }], ['gulag', 1, 27, 23, { min: 70 }], ['military', 1, 27, 23, { min: 120 }],
    ['cabin', 3, 9, 8], ['camp', 4, 7, 7]] },
};

/** The land round the starting town. */
const HOME_LAND: { woods: number; tree: [number, number]; rock: number; dense: number } = { woods: 0, tree: [0.8, 1.35], rock: 0.06, dense: 1 };

/** ti, tj: which tile. Everything is placed in world metres; `ground` holds just this tile. */
export function generate(sim: Sim, seed: number, ti = 0, tj = 0): WorldMap {
  const home0 = !ti && !tj, OX = ti * TILE, OZ = tj * TILE, rs = tileSeed(seed, ti, tj);
  let r = new Rng(rs ^ 0x5bd1e995); // lent out to the big buildings, which must not move anything else
  const ground = new Uint8Array(GRID * GRID);
  const W: WorldMap = { seed, ground, roads: [], pois: [], lamps: [], buildings: [], trees: [], rocks: [], tents: [], start: { x: OX, z: OZ } };
  const names = r.shuffle([...NAMES]); // this shuffle's length is part of every seed's layout: keep it
  // Family names past the first 16 come from a separate stream, so adding names never moves anything. New tiles draw from all of them.
  const more = new Rng(rs ^ 0x2545f491).shuffle(FAMILY.map((_, i) => i).slice(home0 ? NAMES.length : 0));
  if (!home0) names.length = 0;
  const name = () => names.pop() ?? (r.pick(NAMES), more.pop() ?? r.pick(NAMES));
  // The starting tile draws exactly what it always did; everything region-specific below is for the other tiles.
  const region = regionOf(seed, ti, tj), RG = region === 'home' ? null : REGIONS[region], rv = region === 'river' ? riverOf(seed, ti) : null;
  const rects: { x: number; z: number; hx: number; hz: number }[] = [];
  const houses: { x: number; z: number; room: Room; b: Building; stand: { x: number; z: number } }[] = [];

  // --- helpers -------------------------------------------------------------------------------------------
  const at = (x: number, z: number) => { const c = Math.floor((x - OX) * 2) + HALF, d = Math.floor((z - OZ) * 2) + HALF; return c < 0 || d < 0 || c >= GRID || d >= GRID ? -1 : d * GRID + c; };
  const g = (x: number, z: number) => { const c = at(x, z); return c < 0 ? 0 : ground[c]; };
  const fill = (x0: number, z0: number, x1: number, z1: number, t: number, over = true) => {
    for (let z = z0; z < z1; z += 0.5) for (let x = x0; x < x1; x += 0.5) { const c = at(x + 0.01, z + 0.01); if (c >= 0 && (over || ground[c] === 0)) ground[c] = t; }
  };
  const disc = (x: number, z: number, rad: number, t: number, over: boolean) => {
    for (let dz = -rad; dz <= rad; dz += 0.5) for (let dx = -rad; dx <= rad; dx += 0.5) if (dx * dx + dz * dz <= rad * rad) { const c = at(x + dx, z + dz); if (c >= 0 && (over || ground[c] === 0)) ground[c] = t; }
  };
  const road = (pts: Road['pts'], width: number, paved: boolean) => {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.8);
      for (let k = 0; k <= n; k++) disc(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n, width / 2, paved ? GROUND.road : GROUND.dirt, paved);
    }
    W.roads.push({ pts, width, paved });
  };
  const hits = (x: number, z: number, hx: number, hz: number) => rects.some(q => Math.abs(q.x - x) < q.hx + hx && Math.abs(q.z - z) < q.hz + hz);
  const onRoad = (x: number, z: number, hx: number, hz: number) => {
    for (let a = -hx; a <= hx; a += 1.5) for (let b = -hz; b <= hz; b += 1.5) if (g(x + a, z + b) === GROUND.road) return true;
    return false;
  };
  const claim = (x: number, z: number, hx: number, hz: number) => rects.push({ x, z, hx, hz });
  let grown = false; // buildings and places are done, and nature has begun
  const wet = (x: number, z: number, hx: number, hz: number) => { for (let a = -hx; a <= hx; a += 2) for (let b = -hz; b <= hz; b += 2) if (g(x + a, z + b) === GROUND.water) return true; return false; };
  /** Something solid with its own model (see worldview). */
  const thing = (look: string, x: number, z: number, yaw: number, boxes: number[][], mat: Mat = 'metal') => sim.stream.addSolid({ x, z, yaw, mat, kind: 'static', boxes: boxes as any, look });
  const rock = (x: number, z: number, s: number) => { const turn = r.range(0, 6); if (grown && inField(x, z)) return; W.rocks.push({ x, z, s, r: turn }); sim.stream.addSolid({ x, z, yaw: 0, mat: 'concrete', kind: 'static', boxes: [[s * 0.75, s * 0.7, s * 0.75, s * 0.5]] }); };
  const pop = (x: number, z: number, n: number, spread: number, opt: { runner?: number; brute?: number; armored?: number; crawler?: number } = {}) => {
    for (let i = 0; i < n; i++) {
      const k = r.next(), b = opt.brute ?? 0, q = b + (opt.runner ?? 0.06), a = q + (opt.armored ?? 0), type: ZType = k < b ? 'brute' : k < q ? 'runner' : k < a ? 'armored' : k < a + (opt.crawler ?? 0) ? 'crawler' : 'walker';
      sim.stream.addPop(x + r.range(-spread, spread), z + r.range(-spread, spread), type);
    }
  };
  const poi = (kind: PoiKind, label: string, x: number, z: number, rad: number, special = false) => { const p: Poi = { id: W.pois.length, kind, name: label, x, z, r: rad, known: false, special }; W.pois.push(p); return p; };
  let place: Setting = 'town', role = ''; // where we are building now, and in which room: what is found in it depends on both
  const box = (kind: ContainerKind, x: number, z: number, yaw: number) => { const s = (sim.seed ^ Math.imul(Math.round(x * 8), 73856093) ^ Math.imul(Math.round(z * 8), 19349663)) >>> 0; return sim.addContainer(kind, x, z, yaw, settle(s, kind, place, rareFinds(s, kind, rollLoot(r, kind)), role)); };
  const prop = (kind: PropKind, x: number, z: number, yaw: number) => sim.stream.addProp(kind, x, z, yaw);
  const car = (x: number, z: number, yaw: number, color = r.pick(CARS), gap = 4.8) => {
    if (hits(x, z, 1.6, 1.6) || sim.cars.some(c => Math.hypot(c.hx - x, c.hz - z) < gap)) return;
    sim.addCar(x, z, yaw, color, r.next() < 0.45);
  };
  const tent = (x: number, z: number, yaw: number, big = false) => {
    W.tents.push({ x, z, yaw, big });
    sim.stream.addSolid({ x, z, yaw, mat: 'fabric', kind: 'static', boxes: [big ? [2, 1, 2.8, 1] : [1, 0.6, 1.25, 0.6]] });
  };

  // --- buildings -------------------------------------------------------------------------------------------
  /** x, z: centre in metres. */
  function building(kind: BKind, x: number, z: number, face: Side, size?: [number, number]): Built {
    const st = STYLE[kind as Exclude<BKind, BigKind>], turn = (face === 'e' || face === 'w') && kind !== 'warehouse';
    let w = st.w[0] + r.int(st.w[1] - st.w[0] + 1), d = st.d[0] + r.int(st.d[1] - st.d[0] + 1);
    if (turn) [w, d] = [d, w]; if (size) [w, d] = size;
    const X0 = Math.round(x * 2 - w / 2), Z0 = Math.round(z * 2 - d / 2), X1 = X0 + w, Z1 = Z0 + d;
    const ext = r.pick(st.ext), tint = ext === 'brick' && kind === 'house' ? 0xffffff : r.pick(st.tints);
    const lines: Line[] = [
      { axis: 'x', fixed: Z0, a0: X0, a1: X1, mat: ext, ext: true }, { axis: 'x', fixed: Z1, a0: X0, a1: X1, mat: ext, ext: true },
      { axis: 'z', fixed: X0, a0: Z0, a1: Z1, mat: ext, ext: true }, { axis: 'z', fixed: X1, a0: Z0, a1: Z1, mat: ext, ext: true }];
    const cuts = new Map<number, Cut>(), wins: { cells: number[]; axis: 'x' | 'z' }[] = [], doors: { cells: number[]; axis: 'x' | 'z'; mat: Mat }[] = [];
    const keep = new Set<number>(), ways = new Set<number>(), rooms: Room[] = [];
    const cut = (axis: 'x' | 'z', fixed: number, a: number, n: number, k: Cut) => {
      const cells = Array.from({ length: n }, (_, i) => axis === 'x' ? idx(a + i, fixed) : idx(fixed, a + i));
      for (const c of cells) {
        cuts.set(c, k);
        const s = axis === 'x' ? STRIDE : 1, reach = k === 'window' ? 1 : 2; // keep doorways and windows clear of furniture
        for (let q = 1; q <= reach; q++) { keep.add(c + s * q); keep.add(c - s * q); } if (k !== 'window') { ways.add(c + s); ways.add(c - s); }
      }
      if (k === 'window') wins.push({ cells, axis }); else if (k === 'door' || k === 'mdoor') doors.push({ cells, axis, mat: k === 'mdoor' ? 'metal' : 'wood' });
    };
    // Split the interior into rooms; every dividing wall gets a way through, so every room is reachable.
    const split = (a: Room) => {
      const rw = a.x1 - a.x0 + 1, rd = a.z1 - a.z0 + 1, m = st.minRoom;
      const canX = rw >= m * 2 + 1, canZ = rd >= m * 2 + 1;
      if ((!canX && !canZ) || (rw * rd < 190 && r.next() < 0.35)) { rooms.push(a); return; }
      const ax = canX && (!canZ || rw > rd || (rw === rd && r.next() < 0.5));
      for (let t = 0; t < 12; t++) {
        const lo = ax ? a.x0 : a.z0, hi = ax ? a.x1 : a.z1, p = lo + m + r.int(hi - lo - 2 * m + 1);
        const e0 = ax ? idx(p, a.z0 - 1) : idx(a.x0 - 1, p), e1 = ax ? idx(p, a.z1 + 1) : idx(a.x1 + 1, p);
        if (cuts.has(e0) || cuts.has(e1)) continue;
        const b0 = ax ? a.z0 : a.x0, b1 = ax ? a.z1 : a.x1, gap = r.next() < 0.3, n = gap ? 3 : 2;
        lines.push({ axis: ax ? 'z' : 'x', fixed: p, a0: b0, a1: b1, mat: st.inner, ext: false });
        cut(ax ? 'z' : 'x', p, b0 + 1 + r.int(b1 - b0 - n - 1), n, gap ? 'gap' : 'door');
        split(ax ? { ...a, x1: p - 1 } : { ...a, z1: p - 1 }); split(ax ? { ...a, x0: p + 1 } : { ...a, z0: p + 1 });
        return;
      }
      rooms.push(a);
    };
    split({ x0: X0 + 1, z0: Z0 + 1, x1: X1 - 1, z1: Z1 - 1, role: '' });

    // Outside doors and windows, placed between the points where inner walls meet the shell.
    const sides: Record<Side, { axis: 'x' | 'z'; fixed: number; lo: number; hi: number }> = {
      n: { axis: 'x', fixed: Z0, lo: X0, hi: X1 }, s: { axis: 'x', fixed: Z1, lo: X0, hi: X1 }, w: { axis: 'z', fixed: X0, lo: Z0, hi: Z1 }, e: { axis: 'z', fixed: X1, lo: Z0, hi: Z1 } };
    const opp: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };
    let front = 0, frontSide = sides[face];
    for (const s of ['n', 's', 'e', 'w'] as Side[]) {
      const q = sides[s], out = s === 'n' || s === 'w' ? q.fixed + 1 : q.fixed - 1;
      const joints = lines.filter(l => !l.ext && l.axis !== q.axis && (l.a0 === out || l.a1 === out)).map(l => l.fixed).sort((a, b) => a - b);
      let segs: [number, number][] = []; let p = q.lo;
      for (const j of [...joints, q.hi]) { segs.push([p + 1, j - 1]); p = j; }
      const addDoor = (k: Cut, n: number) => {
        const i = segs.reduce((m, v, k2) => v[1] - v[0] > segs[m][1] - segs[m][0] ? k2 : m, 0), [a, b] = segs[i];
        const slack = b - a - n - 1; if (slack < 0) return -1;
        const o = a + 1 + Math.floor(slack * (k === 'open' ? 0.5 : r.range(0.2, 0.8)));
        cut(q.axis, q.fixed, o, n, k); segs.splice(i, 1, [a, o - 2], [o + n + 1, b]); return o;
      };
      const dk: Cut = st.metal ? 'mdoor' : 'door';
      if (s === face) { if (st.big) addDoor('open', st.big); front = addDoor(dk, 2); if (front < 0) front = Math.floor((q.lo + q.hi) / 2); }
      if (s === opp[face]) addDoor(dk, 2);
      segs = segs.filter(v => v[1] - v[0] >= 4);
      for (const [a, b] of segs) {
        if (kind === 'barn' || kind === 'warehouse' ? r.next() < 0.6 : kind === 'police' && r.next() < 0.5) continue;
        const len = b - a + 1, n = s === face && (kind === 'store' || kind === 'gas') && len >= 7 ? 5 : 3, cnt = len >= 2 * n + 5 ? 2 : 1;
        for (let i = 0; i < cnt; i++) cut(q.axis, q.fixed, Math.round(a + len * (i + 0.5) / cnt - n / 2), n, 'window');
      }
    }
    const spec: WallSpec = new Map();
    for (const l of lines) for (let a = l.a0; a <= l.a1; a++) {
      const cell = l.axis === 'x' ? idx(a, l.fixed) : idx(l.fixed, a), old = spec.get(cell);
      if (old) { old[l.axis] = true; continue; }
      const k = cuts.get(cell);
      if (k === 'open') continue;
      spec.set(cell, { mat: l.mat, x: l.axis === 'x', z: l.axis === 'z', ext: l.ext, rows: Array.from({ length: ROWS }, (_, y) => !k || y === 4 || (k === 'window' && y < 2)) });
    }
    const roof: Roof = { x0: X0 / 2, z0: Z0 / 2, x1: X1 / 2 + 0.5, z1: Z1 / 2 + 0.5, kind: st.roof, color: r.pick(ROOFS[st.roof]), total: 0, gone: false };
    sim.st.build(spec, tint, roof);
    for (const v of wins) sim.st.addWindow(v.cells, v.axis);
    for (const v of doors) sim.st.addDoor(v.cells, v.axis, v.mat);
    if (kind !== 'barn') fill(X0 / 2, Z0 / 2, X1 / 2 + 0.5, Z1 / 2 + 0.5, st.floor); else fill(X0 / 2, Z0 / 2, X1 / 2 + 0.5, Z1 / 2 + 0.5, GROUND.dirt);
    const b: Building = { kind, x0: roof.x0, z0: roof.z0, x1: roof.x1, z1: roof.z1, place };
    W.buildings.push(b);
    claim((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2 + 1, (b.z1 - b.z0) / 2 + 1);

    // --- rooms and furniture
    const area = (q: Room) => (q.x1 - q.x0 + 1) * (q.z1 - q.z0 + 1);
    const fx = frontSide.axis === 'x' ? front : frontSide.fixed, fz = frontSide.axis === 'x' ? frontSide.fixed : front;
    rooms.sort((a, c) => area(c) - area(a));
    const main = rooms.findIndex(q => fx >= q.x0 - 1 && fx <= q.x1 + 1 && fz >= q.z0 - 1 && fz <= q.z1 + 1);
    if (main > 0) rooms.unshift(...rooms.splice(main, 1));
    const roles: Partial<Record<BKind, string[]>> = {
      house: ['living', 'kitchen', 'bedroom', 'bath', 'bedroom', 'storage', 'bedroom'], cabin: ['cabin', 'bedroom', 'storage'], store: ['shop', 'stock', 'stock', 'office'],
      police: ['office', 'armory', 'lockers', 'cells', 'office', 'lockers'], clinic: ['waiting', 'ward', 'pharmacy', 'ward', 'ward', 'pharmacy'], warehouse: ['warehouse'], garage: ['garage'], barn: ['barn'], gas: ['shop', 'stock'], barracks: ['barracks'] };
    rooms.forEach((q, i) => { const l = roles[kind]!; q.role = l[i] ?? l[l.length - 1]; });

    if (kind === 'house' && rooms.length > 2) { const l = rooms[rooms.length - 1], o = rooms.find(q => q.role === 'bath'); if (o) o.role = l.role === 'bath' ? 'bath' : l.role; l.role = 'bath'; } // the smallest room
    const F = new Furnisher({ r, keep, ways, box, prop, tile: q => fill(q.x0 / 2, q.z0 / 2, q.x1 / 2 + 0.5, q.z1 / 2 + 0.5, GROUND.tile) });
    const maybe = (p: number) => r.next() < p;
    const around = place;
    for (const q of rooms) {
      const mx = (q.x0 + q.x1 + 1) / 4, mz = (q.z0 + q.z1 + 1) / 4;
      place = placeOfRole(q.role, kind, around); role = q.role; F.furnish(q.role as Role, q); place = around; role = '';
      if (area(q) > 60 && maybe(q === rooms[0] ? 0.45 : 0.12)) W.lamps.push({ x: mx, y: 1.9, z: mz, kind: 'lantern', yaw: 0 });
    }
    const n: Partial<Record<BKind, [number, number]>> = { house: [0, 3], cabin: [0, 2], store: [3, 6], police: [8, 11], clinic: [7, 10], warehouse: [5, 9], garage: [2, 4], barn: [1, 4], gas: [2, 4], barracks: [4, 6] };
    for (let i = n[kind]![0] + r.int(n[kind]![1] - n[kind]![0] + 1); i > 0; i--) { let u = 0, v = 0; for (let t = 0; t < 12; t++) { const q = r.pick(rooms), c = idx(q.x0 + r.int(q.x1 - q.x0 + 1), q.z0 + r.int(q.z1 - q.z0 + 1)); if (F.used.has(c)) continue; u = cellX(c); v = cellZ(c); break; } if (u || v) pop(u + 0.25, v + 0.25, 1, 0, { runner: kind === 'police' || kind === 'barracks' ? 0.2 : 0.08, armored: kind === 'police' || kind === 'barracks' ? 0.18 : 0 }); }
    if (kind === 'house' || kind === 'cabin') { // stand: a metre and a half of bare floor, as near the middle as there is
      const mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2; let stand = { x: mx, z: mz }, best = Infinity;
      for (const q of rooms) for (let z = q.z0 + 1; z < q.z1; z++) for (let x = q.x0 + 1; x < q.x1; x++) { let bare = true; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (F.used.has(idx(x + u, z + v))) bare = false; const at = { x: x / 2 + 0.25, z: z / 2 + 0.25 }, d = Math.hypot(at.x - mx, at.z - mz); if (bare && d < best) { best = d; stand = at; } }
      houses.push({ x: mx, z: mz, room: rooms[0], b, stand });
    }
    const side = frontSide.axis === 'x' ? { x: front / 2 + 0.5, z: face === 'n' ? b.z0 : b.z1 } : { x: face === 'w' ? b.x0 : b.x1, z: front / 2 + 0.5 };
    return { rooms, b, door: side };
  }
  /** The ground floor of a big building. floors.ts puts the rest on top. */
  function big(kind: BigKind, x: number, z: number, face: Side): Built {
    const B = BIGS[kind], plan = drawBig(kind, x, z, face, r), s = frame(plan.sheets[0], 0), roof: Roof = { x0: plan.x0 / 2, z0: plan.z0 / 2, x1: plan.x1 / 2 + 0.5, z1: plan.z1 / 2 + 0.5, kind: 'flat', color: B.roof, total: 0, gone: false };
    sim.st.build(s.spec, r.pick(B.tints), roof); for (const w of s.wins) sim.st.boarded(sim.st.addWindow(w.cells, w.axis), w.nails); for (const d of s.doors) sim.st.addDoor(d.cells, d.axis, d.mat, d.lock, d.nails, d.roll, d.up, d.flat); fill(roof.x0, roof.z0, roof.x1, roof.z1, kind === 'hospital' ? GROUND.tile : kind === 'firestation' ? GROUND.concrete : GROUND.wood);
    const b: Building = { kind, x0: roof.x0, z0: roof.z0, x1: roof.x1, z1: roof.z1, plan }; W.buildings.push(b); claim((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2 + 1, (b.z1 - b.z0) / 2 + 1);
    let rich = false; const F = new Furnisher({ r, tile: q => fill(q.x0 / 2, q.z0 / 2, q.x1 / 2 + 0.5, q.z1 / 2 + 0.5, GROUND.tile), keep: s.keep, ways: s.ways, prop, box: (c, x, z, yaw) => { const o = box(c, x, z, yaw); if (c === 'bench') o.searched = true; if (plan.taken && r.next() < plan.taken && !rich && place !== 'vaultflat' && place !== 'nurseflat') o.items.length = 0; } });
    for (const p of plan.sheets[0].hold ?? []) for (let v = p.z0; v <= p.z1; v++) for (let u = p.x0; u <= p.x1; u++) F.used.add(idx(u, v));
    for (const m of plan.sheets[0].marks) if (m.tag === 'fountain' || m.tag === 'tree') { const h = m.tag === 'tree' ? 1.35 : 1.9; thing(m.tag === 'tree' ? 'malltree' : 'fountain', (m.x0 + m.x1 + 1) / 4, (m.z0 + m.z1 + 1) / 4, 0, [[h, 0.28, h, 0.28]], 'concrete'); }
    for (const m of plan.sheets[0].marks) if (m.tag === 'truck' || m.tag === 'pole') { // stood here before anything else
      const x = (m.x0 + m.x1 + 1) / 4, z = (m.z0 + m.z1 + 1) / 4, yaw = face === 's' ? 0 : face === 'n' ? Math.PI : face === 'e' ? Math.PI / 2 : -Math.PI / 2; for (let v = m.z0 - 2; v <= m.z1 + 2; v++) for (let u = m.x0 - 2; u <= m.x1 + 2; u++) { s.keep.add(idx(u, v)); if (u >= m.x0 && u <= m.x1 && v >= m.z0 && v <= m.z1) F.used.add(idx(u, v)); }
      place = 'fire'; if (m.tag === 'pole') thing('pole', x, z, 0, [[0.05, 1.3, 0.05, 1.3]]); else {
        thing('firetruck', x, z, yaw, [[1.18, 1.25, 3.7, 1.25]]); let n = 0; for (const e of [1, -1]) for (const o of [-2.6, -0.9]) { const c = box('hatch', x + Math.cos(yaw) * e * 1.27 + Math.sin(yaw) * o, z - Math.sin(yaw) * e * 1.27 + Math.cos(yaw) * o, yaw + e * Math.PI / 2); if (!n++) c.items.push(makeItem('flood')); else if (n === 3 && r.next() < 0.5) c.items.push(makeItem('generator')); }
      }
    }
    for (const q of s.rooms) { rich = !!q.rich; role = q.role; place = placeOfRole(role, kind); F.furnish(q.role, q); if (r.next() < 0.14) W.lamps.push({ x: (q.x0 + q.x1 + 1) / 4, y: 1.9, z: (q.z0 + q.z1 + 1) / 4, kind: 'lantern', yaw: 0 }); }
    place = placeOfRole('', kind); role = '';
    const care = s.rooms.find(q => q.role === 'caretaker'); if (care) { const l = sim.containers.filter(c => c.x * 2 > care.x0 && c.x * 2 < care.x1 + 1 && c.z * 2 > care.z0 && c.z * 2 < care.z1 + 1); (l.find(c => c.kind === 'desk') ?? l[0])?.items.push(makeItem('keys')); } // for every locked flat
    for (const q of s.rooms) for (let i = q.pack ?? 0, t = 0; i > 0 && t < 90; t++) { const c = idx(q.x0 + r.int(q.x1 - q.x0 + 1), q.z0 + r.int(q.z1 - q.z0 + 1)); if (F.used.has(c)) continue; if (i === q.pack) sim.stream.addPop(cellX(c), cellZ(c), 'brute'); else pop(cellX(c), cellZ(c), 1, 0, { runner: 0.12, armored: 0.05, crawler: 0.2 }); i--; }
    const [lo, hi] = plan.sheets[0].zeds, open = s.rooms.filter(q => q.role !== 'stairs'); for (let i = lo + r.int(hi - lo + 1), t = 0; i > 0 && t < 200; t++) { const q = r.pick(open), c = idx(q.x0 + r.int(q.x1 - q.x0 + 1), q.z0 + r.int(q.z1 - q.z0 + 1)); if (F.used.has(c)) continue; pop(cellX(c), cellZ(c), 1, 0, { runner: 0.08, armored: 0.03, crawler: 0.16 }); i--; }
    return { rooms: s.rooms, b, door: plan.door };
  }
  /** A worn path from a front door, so many metres in a direction. */
  const path = (h: Built, dx: number, dz: number, l: number) => { const { x, z } = h.door; fill(Math.min(x, x + dx * l) - 0.5, Math.min(z, z + dz * l) - 0.5, Math.max(x, x + dx * l) + 0.5, Math.max(z, z + dz * l) + 0.5, GROUND.dirt, false); };
  /** Waist-high run along one axis, metres. Gaps are [from, to]. */
  function fence(axis: 'x' | 'z', a0: number, a1: number, fixed: number, mat: Mat, gaps: [number, number][] = [], tint = 0xffffff) {
    const spec: WallSpec = new Map(), f = Math.round(fixed * 2);
    for (let a = Math.round(a0 * 2); a <= Math.round(a1 * 2); a++) {
      if (gaps.some(q => a / 2 >= q[0] && a / 2 <= q[1])) continue;
      const cell = axis === 'x' ? idx(a, f) : idx(f, a), t = ground[(Math.floor(cell / STRIDE) - SH - OZ * 2 + HALF) * GRID + cell % STRIDE - SH - OX * 2 + HALF];
      if (t === GROUND.road || t === GROUND.dirt || (t >= 4 && t <= 6)) continue;
      spec.set(cell, { mat, x: axis === 'x', z: axis === 'z', rows: [true, true, false, false, false] });
    }
    if (spec.size) sim.st.build(spec, tint);
  }
  const yard = (x: number, z: number, hx: number, hz: number, mat: Mat = 'wood', open: Side = 's') => {
    const gp = (c: number): [number, number][] => [[c - 1.8, c + 1.8]];
    fence('x', x - hx, x + hx, z - hz, mat, gp(x + (open === 'n' ? 0 : r.range(-hx / 2, hx / 2)))); fence('x', x - hx, x + hx, z + hz, mat, gp(x + (open === 's' ? 0 : r.range(-hx / 2, hx / 2))));
    fence('z', z - hz + 0.5, z + hz - 0.5, x - hx, mat, gp(z + (open === 'w' ? 0 : r.range(-hz / 2, hz / 2)))); fence('z', z - hz + 0.5, z + hz - 0.5, x + hx, mat, gp(z + (open === 'e' ? 0 : r.range(-hz / 2, hz / 2))));
  };

  // --- layout ----------------------------------------------------------------------------------------------
  let tx = OX + Math.round(r.range(-70, 70)), tz = OZ + Math.round(r.range(-70, 70));
  if (rv) tx = OX - rv.side * Math.round(25 + Math.abs(tx - OX) * 0.4); // the town keeps to its own bank
  const mall = home0 ? null : mallOf(seed), malled = !!mall && mall.i === ti && mall.j === tj; if (malled) { tx = mall!.tx; tz = mall!.tz; } // in place of a town
  if (rv) { // a braided river with gravel bars, and an oxbow lake or two
    for (let z = OZ - 256; z < OZ + 256; z += 0.5) {
      const c = rv.x(z), w = rv.w(z), bank = 3 + 3 * Math.sin(z / 23) ** 2;
      fill(c - w / 2 - bank, z, c + w / 2 + bank, z + 0.5, GROUND.gravel); fill(c - w / 2, z, c + w / 2, z + 0.5, GROUND.water);
    }
    for (let i = 0, n = 1 + r.int(2); i < n; i++) { const z = OZ + r.range(-200, 200), x = rv.x(z) + r.sign() * r.range(32, 50), a = r.range(7, 12); for (let k = -3; k <= 3; k++) disc(x + k * a * 0.5, z + Math.sin(k) * 4, a * (1 - Math.abs(k) / 5), GROUND.water, true); }
  }
  // Highways cross each tile edge at a point both tiles agree on, so roads run on from tile to tile.
  const map0 = (sim as any).map as WorldMap | undefined;
  const cross = (vert: boolean, e: number, k: number) => { // vert: the edge between tiles e-1 and e along x, in row k
    if (k === 0 && (e === 0 || e === 1) && map0) { const p = map0.roads[vert ? 0 : 1].pts, q = e === 0 ? p[0] : p[p.length - 1]; return vert ? q.z : q.x; }
    return k * TILE + (hash01(seed, e, k, vert ? 21 : 22) - 0.5) * 280;
  };
  const link = (a: number, b: number, c: number, along: number, s: number, flat: number) => {
    const pts: Road['pts'] = [], p1 = r.range(0, 6), p2 = r.range(0, 6), A = r.range(18, 34), O = s ? OZ : OX, ua = along - O;
    const sm = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
    for (let u = -256; u <= 256; u += 8) {
      const t = u + O, base = u < ua ? a + (c - a) * sm((u + 256) / (ua - flat + 256)) : c + (b - c) * sm((u - ua - flat) / (256 - ua - flat));
      const d = clamp((Math.abs(t - along) - flat) / 90, 0, 1), env = Math.sin(Math.PI * (u + 256) / 512), o = base + d * d * (3 - 2 * d) * env * 0.5 * (A * Math.sin(t / 62 + p1) + 12 * Math.sin(t / 27 + p2));
      pts.push(s ? { x: o, z: t } : { x: t, z: o });
    }
    return pts;
  };
  const wander = (c: number, along: number, s: number, flat: number) => {
    const pts: Road['pts'] = [], p1 = r.range(0, 6), p2 = r.range(0, 6), A = r.range(18, 34);
    for (let u = -256; u <= 256; u += 6) { const t = u + (s ? OZ : OX), d = clamp((Math.abs(t - along) - flat) / 90, 0, 1), o = d * d * (3 - 2 * d) * (A * Math.sin(t / 62 + p1) + 12 * Math.sin(t / 27 + p2)); pts.push(s ? { x: c + o, z: t } : { x: t, z: c + o }); }
    return pts;
  };
  const hwX = home0 ? wander(tz, tx, 0, 78) : link(cross(true, ti, tj), cross(true, ti + 1, tj), tz, tx, 0, malled ? 160 : 78);
  const hwZ = home0 ? wander(tx, tz, 1, 70) : link(cross(false, tj, ti), cross(false, tj + 1, ti), tx, tz, 1, malled ? 160 : 70);
  road(hwX, 8, true); road(hwZ, 8, true);
  const highway = [...hwX, ...hwZ];
  const town = !malled && (!RG || RG.town);

  if (town) poi('town', r.pick(TOWNS), tx, tz, 80);
  if (town) layTown({
    r, tx, tz, road, lamps: W.lamps, car: (x, z, yaw, gap) => car(x, z, yaw, undefined, gap), building, fence, box, prop, hits, onRoad, claim,
    size: k => { const st = STYLE[k as Exclude<BKind, BigKind>]; return [st.w[0] + r.int(st.w[1] - st.w[0] + 1), st.d[0] + r.int(st.d[1] - st.d[0] + 1)]; },
    fill, plaza: (x, z, rad) => disc(x, z, rad, GROUND.road, true), free: (x, z) => g(x, z) === GROUND.grass,
    crowd: (x, z, n, spread, opt) => pop(x, z, n, spread, opt),
    mark: (k, x, z) => poi(k as PoiKind, k === 'police' ? 'Отдел полиции [Police station]' : k === 'clinic' ? 'Поликлиника [Clinic]' : k === 'store' ? PLACE.store(name()) : PLACE.garage(name()), x, z, 16, k !== 'garage'),
  });

  // --- places outside town ---
  type Place = { kind: PoiKind; hx: number; hz: number; x: number; z: number };
  const places: Place[] = [];
  const seek = (kind: PoiKind, hx: number, hz: number, o: { min?: number; near?: number; water?: number } = {}) => {
    for (let t = 0; t < 500; t++) {
      // New tiles keep their places within ~170 m of the middle, so there is always somewhere to run to; the wild is between tiles.
      const B = RG ? Math.min(BOUND, 170 + t / 5) : BOUND;
      const x = OX + r.range(-B + hx + 12, B - hx - 12), z = OZ + r.range(-B + hz + 12, B - hz - 12), d = Math.max(Math.abs(x - tx), Math.abs(z - tz));
      if (d < (RG ? Math.min(o.min ?? 70, 70) : o.min ?? 92) + Math.max(hx, hz) * 0.6 || hits(x, z, hx + 5, hz + 5) || onRoad(x, z, hx + 1, hz + 1) || wet(x, z, hx + 3, hz + 3)) continue;
      if (o.water && rv) { const gap = Math.abs(x - rv.x(z)) - rv.w(z) / 2 - hx; if (gap < 4 || gap > o.water) continue; }
      if (o.near) { const rd = Math.min(...highway.map(p => Math.hypot(p.x - x, p.z - z))); if (rd > o.near) continue; }
      claim(x, z, hx + 2, hz + 2); const p = { kind, hx, hz, x, z }; places.push(p); return p;
    }
    return null;
  };
  if (malled) claim(mall!.x, mall!.z, mall!.hx + 4, mall!.hz + 4);
  if (!RG) {
    seek('military', 27, 23, { min: 150 }) ?? seek('military', 27, 23, { min: 110 });
    for (let i = 0; i < 2; i++) seek('gas', 14, 11, { near: 34 });
    seek('hamlet', 30, 22, { near: 45 });
    for (let i = 0; i < 4; i++) seek('farm', 24, 21);
    for (let i = 0; i < 2; i++) seek('warehouse', 17, 15, { near: 70 });
    for (let i = 0; i < 7; i++) seek('cabin', 9, 8);
    for (let i = 0; i < 8; i++) seek('camp', 7, 7);
  } else for (const [k, n, hx, hz, o] of RG.places) for (let i = 0; i < n; i++) if (k !== 'military' || r.next() < 0.6) seek(k, hx, hz, o);
  // The big buildings look for room once everything else has some, with dice of their own.
  const big1: { kind: BigKind; hx: number; hz: number; x: number; z: number; face: Side; r: Rng }[] = [];
  if (malled) big1.push({ kind: 'mall', hx: mall!.hx, hz: mall!.hz, x: mall!.x, z: mall!.z, face: mall!.face, r: new Rng(tileSeed(rs, 7, 977)) });
  if (town) for (const kind of Object.keys(BIGS) as BigKind[]) {
    if (kind === 'mall') continue;
    const B = BIGS[kind], was = r, own = new Rng(tileSeed(rs, 7, kind.length * 31 + kind.charCodeAt(0))); r = own; if (home0 || r.next() < B.odds) for (const near of [B.near, 130, undefined]) {
      const face = r.pick(['n', 's', 'e', 'w'] as Side[]), side = face === 'e' || face === 'w', [a, b] = B.half, p = seek(kind, side ? b : a, side ? a : b, { near }); if (!p) continue; places.pop(); big1.push({ ...p, kind, face, r: own }); break;
    }
    r = was;
  }
  // Dirt tracks link each place to the nearest highway. Painted first, so floors and lots go on top.
  for (const p of places) {
    if (p.kind === 'camp' && r.next() < 0.6) continue;
    const t = highway.reduce((a, b) => Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b), n = 10, w = r.range(-9, 9), L = Math.hypot(t.x - p.x, t.z - p.z) || 1;
    road(Array.from({ length: n + 1 }, (_, i) => { const k = i / n, o = Math.sin(k * Math.PI) * w; return { x: p.x + (t.x - p.x) * k - (t.z - p.z) / L * o, z: p.z + (t.z - p.z) * k + (t.x - p.x) / L * o }; }), 3, false);
  }
  rects.length = 0; // buildings claim their own footprints from here on
  for (const b of W.buildings) claim((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2 + 1, (b.z1 - b.z0) / 2 + 1);
  for (const p of places) {
    const { x, z } = p; place = placeOfPoi(p.kind);
    switch (p.kind) {
      case 'military': {
        poi('military', 'Воинская часть [Army base]', x, z, 32, true);
        fill(x - 25, z - 21, x + 25, z + 21, GROUND.dirt, false); yard(x, z, 25, 21, 'sandbag', r.pick(['n', 's', 'e', 'w'] as Side[]));
        building('barracks', x - 14, z - 14, 's'); building('barracks', x + 4, z - 14, 's');
        tent(x - 16, z + 8, 0, true); tent(x - 9, z + 8, 0, true); tent(x + 18, z - 10, 0, true);
        box('gunlocker', x - 12.5, z + 4.2, 0); box('gunlocker', x - 5, z + 7, Math.PI / 2); for (let i = 0; i < 5; i++) box('ammobox', x + 1 + (i % 3) * 1.7, z + 2 + Math.floor(i / 3) * 1.6, r.range(-0.2, 0.2));
        for (let i = 0; i < 4; i++) prop('barrel', x + 12 + r.range(-2, 2), z + 12 + r.range(-2, 2), 0); for (let i = 0; i < 6; i++) prop('crate', x + 8 + r.range(-3, 3), z + 5 + r.range(-2, 3), r.range(0, 1));
        sim.addCar(x + 17, z + 4, 0.2, 0x4d5439, false); sim.addCar(x + 3, z + 15, 1.5, 0x4d5439, false);
        for (const [a, b] of [[-20, -3], [20, 12], [0, -6]]) W.lamps.push({ x: x + a, y: 6, z: z + b, kind: 'street', yaw: 0 });
        pop(x, z, 26, 19, { runner: 0.2, brute: 0.1, armored: 0.12 }); break;
      }
      case 'gas': {
        poi('gas', PLACE.gas(name()), x, z, 18); fill(x - 13, z - 10, x + 13, z + 10, GROUND.lot);
        building('gas', x, z - 5, 's');
        for (const a of [-3, 3]) { sim.stream.addSolid({ x: x + a, z: z + 5, yaw: 0, mat: 'metal', kind: 'static', boxes: [[0.3, 0.8, 0.5, 0.8]], look: 'pump' }); sim.addTank(x + a, z + 5, 0, [0.3, 0.5], false, 4); }
        car(x + 6.5, z + 5, 0.1); if (r.next() < 0.6) car(x - 8, z + 3, 0.7); prop('barrel', x + 10, z - 6, 0); prop('barrel', x + 10.7, z - 5.4, 0);
        W.lamps.push({ x: x - 8, y: 6, z: z + 6, kind: 'street', yaw: 0 }); pop(x, z, 4, 11); break;
      }
      case 'hamlet': {
        poi('hamlet', PLACE.hamlet(name()), x, z, 32);
        // Houses either side of a lane that wanders, at whatever distance somebody once felt like.
        const lane = r.range(-3, 3), bend = r.range(-1, 1); road([-28, -14, 0, 14, 28].map(u => ({ x: x + u, z: z + lane * Math.sin(u / 16 + bend) })), 3.5, false);
        for (let t = 0, n = 0, want = 4 + r.int(3); t < 60 && n < want; t++) {
          const k = r.next() < 0.3 ? 'cabin' as const : 'house' as const, st = STYLE[k], w = st.w[0] + r.int(st.w[1] - st.w[0] + 1), d = st.d[0] + r.int(st.d[1] - st.d[0] + 1), sd = r.sign(), a = x + r.range(-24, 24), b = z + sd * (4.5 + d / 4 + r.range(0.5, 5.5));
          if (hits(a, b, w / 4 + 1, d / 4 + 1) || Math.abs(b - z) + d / 4 > 22) continue; const h = building(k, a, b, sd > 0 ? 'n' : 's', [w, d]); n++; path(h, 0, -sd, 7);
          if (r.next() < 0.4) box('mailbox', h.door.x + 1.4, z + sd * 3.4, sd > 0 ? Math.PI : 0); if (r.next() < 0.4 && !hits(a, b + sd * (d / 4 + 4), 4, 2.2)) fill(a - 4, b + sd * (d / 4 + 4) - 2, a + 4, b + sd * (d / 4 + 4) + 2, GROUND.field, false);
        }
        car(x + 4, z, 1.5); car(x - 14, z + 1, 1.7); pop(x, z, 8, 22); W.lamps.push({ x, y: 6, z: z - 3, kind: 'street', yaw: 0 }); break;
      }
      case 'farm': {
        poi('farm', PLACE.farm(name()), x, z, 26); const m = r.sign(), v = r.sign(), j = () => r.range(-1.2, 1.2), f: Side = v > 0 ? 's' : 'n'; // four ways round
        fill(Math.min(x + m * 2, x + m * 22), v > 0 ? z + 1 : z - 19, Math.max(x + m * 2, x + m * 22), v > 0 ? z + 19 : z - 1, GROUND.field, false);
        const h = building('house', x - m * 12 + j(), z - v * 9 + j(), f), n = building('barn', x + m * 11 + j(), z - v * 10 + j(), r.next() < 0.5 ? f : m > 0 ? 'w' : 'e'); yard(x, z, 23.5, 20, 'wood', f); path(h, 0, v, 6); void n;
        car(x - m * 2, z - v * 4, r.range(0, 1)); prop('barrel', x + m * 2.6, z - v * 15, 0); for (let i = 0; i < 3; i++) prop('crate', x + m * 3 + i * 0.9, z - v * 2 + r.range(-1, 1), r.range(0, 1));
        for (let i = 0, a = x - m * r.range(8, 16), b = z + v * r.range(8, 14); i < 4; i++) prop('hay', a + (i % 2) * 1.3, b + (i >> 1) * 0.95, r.range(-0.12, 0.12)); if (r.next() < 0.5) box('mailbox', x + 2.6, z + v * 21, v > 0 ? 0 : Math.PI);
        pop(x, z, 5, 18); break;
      }
      case 'warehouse': {
        poi('warehouse', PLACE.warehouse(name()), x, z, 20); fill(x - 15, z - 13, x + 15, z + 13, GROUND.lot); building('warehouse', x, z - 3, 's');
        car(x + 9, z + 9, 1.4, 0x9a9a94); for (let i = 0; i < 4; i++) prop('crate', x - 9 + r.range(-2, 2), z + 9 + r.range(-1.5, 1.5), r.range(0, 1)); pop(x, z, 4, 14); break;
      }
      case 'cabin': poi('cabin', PLACE.cabin(name()), x, z, 13); building('cabin', x, z, r.pick(['n', 's', 'e', 'w'] as Side[])); prop('crate', x + r.sign() * 6, z + r.sign() * 5, 0.3); pop(x, z, 1, 8); break;
      case 'logging': {
        poi('logging', 'Лесопункт [Logging camp]', x, z, 28); fill(x - 24, z - 18, x + 24, z + 18, GROUND.dirt, false);
        building('barracks', x - 10, z - 10, 's'); building('garage', x + 13, z - 9, 's');
        for (let i = 0; i < 4; i++) thing('logs', x - 15 + i * 7, z + 10 + r.range(-1, 1), r.range(-0.08, 0.08), [[3, 0.75, 1.3, 0.75]], 'wood');
        sim.addCar(x + 3, z + 2, 1.57 + r.range(-0.2, 0.2), 0x3b4a3a, false); if (r.next() < 0.6) sim.addCar(x - 18, z + 2, 0.2, 0x5a4b32, false);
        box('toolbox', x + 2, z - 4, 0); box('duffel', x - 3, z - 3, 1); for (let i = 0; i < 4; i++) prop('barrel', x + 20 + r.range(-1.5, 1.5), z + 6 + r.range(-2, 2), 0);
        for (let i = 0; i < 14; i++) rock(x + r.range(-40, 40), z + r.range(22, 40) * r.sign(), r.range(0.25, 0.4)); // stumps of the last cut
        W.lamps.push({ x: x - 2, y: 6, z: z + 4, kind: 'street', yaw: 0 }); pop(x, z, 7, 18); break;
      }
      case 'ranger': {
        poi('ranger', 'Кордон лесника [Forest ranger post]', x, z, 15); building('cabin', x - 2, z - 2, 's'); yard(x, z, 12.5, 10.5, 'wood', 's');
        thing('logs', x + 8, z + 6, 0, [[3, 0.75, 1.3, 0.75]], 'wood'); box('gunlocker', x + 6, z - 7, 0); prop('crate', x - 9, z + 7, 0.4); pop(x, z, 2, 9); break;
      }
      case 'weather': {
        poi('weather', 'Полярная метеостанция [Polar weather station]', x, z, 20, true); fill(x - 15, z - 13, x + 15, z + 13, GROUND.gravel, false);
        building('house', x - 4, z - 4, 's'); yard(x, z, 16, 14, 'wood', 's');
        thing('mast', x + 10, z - 8, 0, [[0.15, 6, 0.15, 6]]); thing('mast', x + 11, z + 7, 0, [[0.15, 6, 0.15, 6]]); thing('screen', x + 4, z + 8, 0, [[0.4, 0.75, 0.4, 0.75]], 'wood');
        for (let i = 0; i < 6; i++) prop('barrel', x - 12 + (i % 3) * 0.8, z + 8 + Math.floor(i / 3) * 0.8, 0); box('locker', x + 6, z + 2, 0); box('toolbox', x + 8, z + 2, 0);
        W.lamps.push({ x: x + 2, y: 6, z: z + 3, kind: 'street', yaw: 0 }); pop(x, z, 3, 12); break;
      }
      case 'airstrip': {
        poi('airstrip', 'Заброшенный аэродром [Abandoned airstrip]', x, z, 44, true); fill(x - 16, z - 82, x - 2, z + 82, GROUND.gravel); fill(x - 2, z - 34, x + 24, z - 6, GROUND.gravel);
        building('warehouse', x + 12, z - 20, 'w'); thing('mast', x - 20, z + 60, 0, [[0.15, 6, 0.15, 6]]);
        for (let i = 0; i < 10; i++) prop('barrel', x + 2 + (i % 5) * 0.8, z - 2 + Math.floor(i / 5) * 0.8, 0);
        sim.addCar(x + 6, z + 6, 0.1, 0x7a6a3a, false); box('locker', x + 4, z + 10, 0); box('crate', x + 5.5, z + 10, 0.2); box('toolbox', x + 2, z + 12, 1);
        for (const k of [-75, -40, 0, 40, 75]) W.lamps.push({ x: x - 17, y: 1, z: z + k, kind: 'lantern', yaw: 0 });
        pop(x, z, 8, 40); break;
      }
      case 'herders': {
        poi('herders', 'Стойбище оленеводов [Reindeer herders\' camp]', x, z, 16); disc(x, z, 9, GROUND.dirt, false);
        for (let i = 0; i < 3; i++) { const a = i * 2.1 + r.range(-0.3, 0.3); thing('chum', x + Math.sin(a) * 6, z + Math.cos(a) * 6, r.range(0, 6), [[1.6, 1.8, 1.6, 1.8]], 'fabric'); }
        thing('sled', x + 2, z - 9, r.range(0, 3), [[0.5, 0.3, 1.3, 0.3]], 'wood'); thing('sled', x - 4, z - 9.5, r.range(0, 3), [[0.5, 0.3, 1.3, 0.3]], 'wood');
        fence('x', x - 12, x + 12, z + 12, 'wood', [[x - 2, x + 2]]); box('duffel', x + 1.5, z + 1.5, r.range(0, 3)); box('crate', x - 1.8, z + 1.2, 0.3);
        W.lamps.push({ x, y: 0.35, z, kind: 'fire', yaw: 0 }); pop(x, z, 3, 10); break;
      }
      case 'compressor': {
        poi('compressor', 'Компрессорная станция [Gas compressor station]', x, z, 26, true); fill(x - 21, z - 17, x + 21, z + 17, GROUND.lot, false);
        building('warehouse', x - 4, z - 6, 's'); building('garage', x + 14, z + 7, 'w'); yard(x, z, 22, 18, 'metal', 's');
        // The pipeline runs on supports, high enough to walk under, out of the station and on until something is in the way.
        const dir = x > tx ? 1 : -1; for (let k = x + dir * 28; Math.abs(k - OX) < 250; k += dir * 12) { if (hits(k, z + 14, 6, 1)) break; thing('pipe', k, z + 14, Math.PI / 2, [[0.18, 1.2, 0.18, 1.2, -5.8], [0.18, 1.2, 0.18, 1.2, 5.8]]); }
        for (let i = 0; i < 4; i++) prop('barrel', x + 16 + (i % 2) * 0.8, z - 12 + Math.floor(i / 2) * 0.8, 0); box('locker', x - 14, z + 8, 0); box('toolbox', x - 12, z + 8, 0);
        W.lamps.push({ x: x - 18, y: 6, z: z + 12, kind: 'street', yaw: 0 }, { x: x + 4, y: 6, z: z + 12, kind: 'street', yaw: 0 }); pop(x, z, 6, 18); break;
      }
      case 'pier': {
        const d = Math.sign(rv!.x(z) - x), edge = rv!.x(z) - d * rv!.w(z) / 2;
        poi('pier', 'Речной причал [River pier]', x, z, 20, true); fill(Math.min(x - d * 12, edge + d * 7), z - 8, Math.max(x - d * 12, edge + d * 7), z + 8, GROUND.concrete);
        building('warehouse', x - d * 6, z, d > 0 ? 'e' : 'w'); thing('boat', edge + d * 9, z + 12, 0, [[1.1, 0.5, 3.6, 0.5]], 'metal');
        for (let i = 0; i < 5; i++) prop('crate', edge + d * 3 + r.range(-1, 1), z - 5 + i * 1.6, r.range(0, 1)); for (let i = 0; i < 3; i++) prop('barrel', edge + d * 5, z + 4 + i * 0.8, 0);
        box('crate', edge, z - 6, 0); box('toolbox', edge, z + 6, 0); W.lamps.push({ x: edge + d * 2, y: 6, z, kind: 'street', yaw: 0 }); pop(x, z, 5, 14); break;
      }
      case 'fishing': {
        const d = Math.sign(rv!.x(z) - x), edge = rv!.x(z) - d * rv!.w(z) / 2;
        poi('fishing', 'Рыболовецкий стан [Fishing camp]', x, z, 13); building('cabin', x - d * 3, z - 2, 's');
        thing('rack', x + d * 6, z + 4, Math.PI / 2, [[0.1, 1, 1.6, 1]], 'wood'); thing('boat', edge - d * 2.5, z + 3, 0.15, [[1.1, 0.5, 3.6, 0.5]], 'metal');
        tent(x + d * 3, z + 7, r.range(-0.3, 0.3)); box('duffel', x + d * 4, z - 6, 1); W.lamps.push({ x: x + d * 7, y: 0.35, z: z - 3, kind: 'fire', yaw: 0 }); pop(x, z, 2, 9); break;
      }
      case 'mine': {
        poi('mine', 'Рудник [Mine]', x, z, 32, true); fill(x - 28, z - 24, x + 28, z + 24, GROUND.gravel, false);
        building('warehouse', x - 8, z - 11, 's'); building('barracks', x + 14, z + 13, 'n'); building('garage', x + 16, z - 12, 's');
        for (let i = 0; i < 16; i++) { const a = r.range(0, 6.3), k = r.range(0, 7); rock(x - 18 + Math.sin(a) * k, z + 13 + Math.cos(a) * k, r.range(1.1, 2.2)); } // spoil heap
        sim.addCar(x + 2, z + 6, 0.3, 0x6b5a2e, false); sim.addCar(x + 6, z + 2, 1.9, 0x3d4447, false);
        box('locker', x + 4, z - 4, 0); box('locker', x + 5.2, z - 4, 0); box('toolbox', x + 7, z - 4, 0); if (r.next() < 0.5) box('ammobox', x + 2, z - 4, 0);
        for (const [a, b] of [[-20, 0], [6, -2], [20, 2]]) W.lamps.push({ x: x + a, y: 6, z: z + b, kind: 'street', yaw: 0 }); pop(x, z, 12, 22, { brute: 0.08 }); break;
      }
      case 'radar': {
        poi('radar', 'РЛС ПВО [Air defence radar]', x, z, 24, true); fill(x - 18, z - 18, x + 18, z + 18, GROUND.dirt, false); yard(x, z, 18, 18, 'sandbag', r.pick(['n', 's', 'e', 'w'] as Side[]));
        building('barracks', x - 6, z + 9, 'n'); thing('radar', x + 7, z - 7, r.range(0, 6), [[1.2, 3, 1.2, 3]]); tent(x - 10, z - 8, 0, true);
        sim.addCar(x + 10, z + 8, 1.5, 0x4d5439, false); box('gunlocker', x - 2, z - 2, 0); box('ammobox', x, z - 2, 0); box('ammobox', x + 1.6, z - 2, 0.2); box('locker', x - 4, z - 2, 0);
        W.lamps.push({ x: x + 2, y: 6, z: z + 2, kind: 'street', yaw: 0 }); pop(x, z, 14, 15, { runner: 0.2, brute: 0.08 }); break;
      }
      case 'gulag': {
        poi('gulag', 'Развалины лагеря ГУЛАГа [Gulag camp ruins]', x, z, 30, true); yard(x, z, 26, 22, 'wood', 's');
        building('barracks', x + 10, z - 11, 's');
        for (const [a, b] of [[-12, -10], [-12, 8], [10, 8]]) { // what is left of the other huts: knee-high walls with holes in them
          const gaps: [number, number][] = [[r.range(-6, 6), 0]]; gaps[0][1] = gaps[0][0] + r.range(2, 5);
          fence('x', x + a - 7, x + a + 7, z + b - 3.5, 'brick', gaps.map(([p, q]) => [x + a + p, x + a + q])); fence('x', x + a - 7, x + a + 7, z + b + 3.5, 'brick', [[x + a + r.range(-6, 3), x + a + r.range(3, 7)]]);
          fence('z', z + b - 3, z + b + 3, x + a - 7, 'brick'); if (r.next() < 0.5) fence('z', z + b - 3, z + b + 3, x + a + 7, 'brick');
        }
        thing('tower', x - 25, z - 21, 0.78, [[0.9, 3, 0.9, 3]], 'wood'); thing('tower', x + 25, z + 21, 0.78, [[0.9, 3, 0.9, 3]], 'wood');
        box('crate', x - 12, z - 10, 0.4); box('locker', x + 4, z - 8, 0); pop(x, z, 8, 20); break;
      }
      case 'camp': {
        poi('camp', r.pick(CAMPS), x, z, 11);
        disc(x, z, 4.5, GROUND.dirt, false); tent(x - 3.2, z - 1.5, r.range(-0.3, 0.3)); if (r.next() < 0.7) tent(x + 3, z - 2, r.range(-0.4, 0.4));
        box('duffel', x - 1.4, z + 1.6, r.range(0, 3)); if (r.next() < 0.65) box(r.pick(['crate', 'duffel', 'toolbox'] as ContainerKind[]), x + 1.8, z + 1.9, r.range(-0.5, 0.5));
        prop('crate', x + 0.4, z + 2.4, 0.5); W.lamps.push({ x, y: 0.35, z, kind: 'fire', yaw: 0 }); pop(x, z, 2 + r.int(3), 8); break;
      }
    }
  }
  const lawns: { x0: number; z0: number; x1: number; z1: number }[] = []; // mown once: no trees
  for (const p of big1) { // a paved drive up to the front, the car park, and what was going on there at the end
    const { x, z, face } = p, was = r, B = BIGS[p.kind]; r = p.r; place = placeOfPoi(p.kind); const f = face === 's' ? [0, 1] : face === 'n' ? [0, -1] : face === 'e' ? [1, 0] : [-1, 0], at = (u: number, v: number) => ({ x: x + f[1] * u + f[0] * v, z: z - f[0] * u + f[1] * v }), yaw = Math.atan2(f[0], f[1]); // u: along the front, v: out from it
    const lot = (u0: number, v0: number, u1: number, v1: number, t: number, over = true) => { const a = at(u0, v0), b = at(u1, v1); fill(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z), t, over); }, [HU, HV] = B.half, top = at(0, HV - 1), t = highway.reduce((a, b) => Math.hypot(a.x - top.x, a.z - top.z) < Math.hypot(b.x - top.x, b.z - top.z) ? a : b), L = Math.hypot(t.x - top.x, t.z - top.z), n = Math.ceil(L / 1.5);
    for (let i = 0; i <= n; i++) disc(top.x + (t.x - top.x) * i / Math.max(1, n), top.z + (t.z - top.z) * i / Math.max(1, n), 3, GROUND.lot, false); W.roads.push({ pts: [top, { x: t.x, z: t.z }], width: 6, paved: false });
    const c = at(0, -B.back), h = big(p.kind, c.x, c.z, face), wall = Math.abs((h.b.plan!.door.x - x) * f[0] + (h.b.plan!.door.z - z) * f[1]); lot(-HU + 0.5, p.kind === 'school' ? wall - 21 : -HV + 0.5, HU - 0.5, wall, GROUND.dirt, false); if (p.kind !== 'apartments') lot(-HU + 1, wall, HU - 1, HV - 1, GROUND.lot); else { lot(-HU + 1, wall, HU - 1, wall + 7, GROUND.lot); lot(-3, wall, 3, HV - 1, GROUND.lot); }
    poi(p.kind, B.name, c.x, c.z, p.kind === 'mall' ? 46 : 34, true); for (const u of p.kind === 'mall' ? [-52, -26, 0, 26, 52] : p.kind === 'hospital' ? [-16, 0, 16] : [-15, 15]) { const l = at(u, HV - 1.5); W.lamps.push({ x: l.x, y: 6, z: l.z, kind: 'street', yaw: yaw + Math.PI }); }
    if (p.kind === 'hospital') {
      // Which end the ambulances use depends on which way round the plan came out: beside the pair of doors furthest from the middle.
      const er = h.b.plan!.sheets[0].cuts.filter(q => q.kind === 'mdoor').map(q => { const m = q.axis === 'x' ? { x: q.a / 2 + 0.5, z: q.at / 2 } : { x: q.at / 2, z: q.a / 2 + 0.5 }; return { u: (m.x - x) * f[1] - (m.z - z) * f[0], v: (m.x - x) * f[0] + (m.z - z) * f[1] }; }).filter(q => Math.abs(q.v - wall) < 1).reduce((a, q) => Math.abs(q.u) > Math.abs(a.u) ? q : a), e = Math.sign(er.u);
      for (const [u, v, t] of [[er.u + e * 0.2, wall + 5.2, 0.06], [er.u - e * 4.2, wall + 6.4, -0.5]]) { const a = at(u, v); thing('ambulance', a.x, a.z, yaw + t + (t < 0 ? Math.PI : 0), [[1.02, 1.15, 2.6, 1.15]]); } { const a = at(er.u - e * 1.8, wall + 3); prop('gurney', a.x, a.z, r.range(0, 3)); const b = at(er.u - e * 6.6, wall + 2.6); box('medcart', b.x, b.z, yaw); }
      for (const [k, u] of [[0, -e * 8], [1, -e * 14]]) { const a = at(u, wall + 9.5); if (k === 0 || r.next() < 0.6) tent(a.x, a.z, yaw + Math.PI / 2, true); } // where they sorted the sick once the wards were full
      for (let i = -7; i <= 7; i++) if (Math.abs(i) > 1 && r.next() < 0.5) { const a = at(i * 2.95, HV - 4); car(a.x, a.z, yaw + r.range(-0.1, 0.1) + (r.next() < 0.5 ? Math.PI : 0), undefined, 2.7); } // the drive comes in between them
      for (let i = 0; i < 3; i++) { const a = at(r.range(-HU + 4, HU - 4), wall + r.range(2, 4)); if (r.next() < 0.7) prop(r.pick(['gurney', 'wheelchair', 'crate'] as PropKind[]), a.x, a.z, r.range(0, 3)); } const m = at(0, HV - 8); pop(m.x, m.z, 8, 13, { crawler: 0.15 });
    } else if (p.kind === 'school') { // the bus never left. Behind the building, the sports field
      const e = r.sign(), put = (look: string, u: number, v: number, t: number, boxes: number[][], mat: Mat = 'metal') => { const a = at(u, v); thing(look, a.x, a.z, yaw + t, boxes, mat); }, rail = (u0: number, v0: number, u1: number, v1: number, gap?: number) => { const a = at(u0, v0), b = at(u1, v1), x = Math.abs(a.x - b.x) > Math.abs(a.z - b.z), o = gap === undefined ? null : at(gap, v0), c = o && (x ? o.x : o.z); fence(x ? 'x' : 'z', Math.min(x ? a.x : a.z, x ? b.x : b.z), Math.max(x ? a.x : a.z, x ? b.x : b.z), x ? a.z : a.x, 'concrete', c === null ? [] : [[c - 3.4, c + 3.4]], 0xb9c4b4); };
      put('bus', e * 13, wall + 5, Math.PI / 2 + 0.07, [[1.22, 1.4, 4.1, 1.4]]); put('flagpole', -e * 6, wall + 4, 0, [[0.1, 3, 0.1, 3]]); for (const u of [e * 6, -e * 9.5, -e * 14]) put('parkbench', u, wall + 1, 0, [[0.9, 0.42, 0.28, 0.42]], 'wood');
      for (let i = 2; i <= 8; i++) if (r.next() < 0.35) { const a = at(-e * i * 2.95, HV - 4.5); car(a.x, a.z, yaw + r.range(-0.08, 0.08) + (r.next() < 0.5 ? Math.PI : 0), undefined, 2.7); } for (let i = 0; i < 3; i++) { const a = at(e * r.range(5, 20), wall + r.range(7.5, 10)); box('backpack', a.x, a.z, r.range(0, 6)); }
      const f0 = -HV + 1.5, f1 = wall - 22, q0 = at(-HU + 1, f0), q1 = at(HU - 1, f1), c = (f0 + f1) / 2; lawns.push({ x0: Math.min(q0.x, q1.x), z0: Math.min(q0.z, q1.z), x1: Math.max(q0.x, q1.x), z1: Math.max(q0.z, q1.z) }); for (let u = -22; u <= 22; u += 0.5) for (const v of [f0 + 1, f1 - 1]) { const a = at(u, v); disc(a.x, a.z, 1, GROUND.dirt, true); } for (let v = f0 + 1; v <= f1 - 1; v += 0.5) for (const u of [-23, 23]) { const a = at(u, v); disc(a.x, a.z, 1, GROUND.dirt, true); } // the running track
      for (const s of [-1, 1]) put('goal', s * 19.5, c, -s * Math.PI / 2, [[1.8, 0.95, 0.4, 0.95]]); { const m = at(0, c); pop(m.x, m.z, 5, 6, { crawler: 0.2 }); const y = at(0, HV - 7); pop(y.x, y.z, 6, 10, { crawler: 0.15 }); }
      rail(-HU + 0.5, HV - 0.5, HU - 0.5, HV - 0.5, 0); rail(-HU + 0.5, -HV + 0.5, HU - 0.5, -HV + 0.5, e * 12); for (const s of [-1, 1]) rail(s * (HU - 0.5), -HV + 1, s * (HU - 0.5), HV - 1);
    } else if (p.kind === 'mall') { // rows and rows of parking, most of it as people left it
      const put = (look: string, u: number, v: number, t: number, boxes: number[][], mat: Mat = 'metal') => { const a = at(u, v); thing(look, a.x, a.z, yaw + t, boxes, mat); };
      for (const [i, v] of [14, 19.4, 32, 37.4].entries()) for (let n = -5; n <= 5; n++) { if (!n && i % 2 === 0) continue; put('parking', n * 11.2, wall + v, 0, []); for (let q = -2; q < 2; q++) if (r.next() < (i < 2 ? 0.34 : 0.2)) { const a = at(n * 11.2 + (q + 0.5) * 2.8, wall + v); car(a.x, a.z, yaw + r.range(-0.06, 0.06) + (r.next() < 0.5 ? Math.PI : 0), undefined, 2.6); } }
      for (const u of [-52, -26, 26, 52]) { const l = at(u, wall + 16.7); W.lamps.push({ x: l.x, y: 6, z: l.z, kind: 'street', yaw }); } for (const u of [-39, 39]) put('trolleybay', u, wall + 16.7, 0, [[1.3, 0.55, 0.05, 0.55, -0.9], [1.3, 0.55, 0.05, 0.55, 0.9]]);
      for (let i = 0; i < 16; i++) { const a = at(r.range(-HU + 6, HU - 6), wall + r.range(2, 42)); if (!sim.st.solid.has(cellAt(a.x, a.z))) prop('trolley', a.x, a.z, r.range(0, 6)); } const e = r.sign();
      put('mallsign', e * 9, HV - 3, 0, [[1.5, 3, 0.25, 3]]); put('bus', -e * 20, wall + 5.5, Math.PI / 2 + 0.05, [[1.22, 1.4, 4.1, 1.4]]); for (const u of [-16, -9, 9, 16]) put('parkbench', u, wall + 1, 0, [[0.9, 0.42, 0.28, 0.42]], 'wood'); for (const s of [-1, 1]) for (const v of [-34, -30]) put('dumpster', s * (HU - 3), v, Math.PI / 2, [[0.95, 0.65, 0.6, 0.65]]);
      for (const s of [-1, 1]) lot(s * 60, -HV + 1, s * (HU - 1), wall, GROUND.lot); for (const u of [-42, -14, 14, 42]) { const m = at(u, wall + 20); pop(m.x, m.z, 9, 15, { crawler: 0.15, runner: 0.05 }); }
    } else if (p.kind === 'firestation') { // the apron, kept clear for the engines
      const e = r.sign(), put = (look: string, u: number, v: number, t: number, boxes: number[][], mat: Mat = 'metal') => { const a = at(u, v); thing(look, a.x, a.z, yaw + t, boxes, mat); };
      put('flagpole', e * 16, wall + 3, 0, [[0.1, 3, 0.1, 3]]); put('hydrant', -e * 16.5, HV - 2, 0, [[0.16, 0.4, 0.16, 0.4]]); put('parkbench', e * 13, wall + 1, 0, [[0.9, 0.42, 0.28, 0.42]], 'wood'); put('dumpster', -e * 16, wall + 2, Math.PI / 2, [[0.95, 0.65, 0.6, 0.65]]);
      for (const u of [-14.5, 14.5]) if (r.next() < 0.6) { const a = at(u, HV - 5); car(a.x, a.z, yaw + r.range(-0.1, 0.1), undefined, 2.7); } const b = at(e * r.range(3, 9), wall + 6); prop('gurney', b.x, b.z, r.range(0, 3)); const m = at(0, HV - 6); pop(m.x, m.z, 5, 9, { crawler: 0.15 });
    } else if (p.kind === 'apartments') { // cars under the windows, a playground on one side of the drive, and washing lines and benches on the other
      const e = r.sign(), put = (look: string, u: number, v: number, t: number, boxes: number[][], mat: Mat = 'metal') => { const a = at(e * u, v); thing(look, a.x, a.z, yaw + t, boxes, mat); }, y0 = wall + 8, yard = HV - 1.5 - y0; // no trees grow on sand or trodden earth
      lot(e * 3, wall + 7, e * 20.5, HV - 0.5, GROUND.gravel); lot(-e * 3, wall + 7, -e * 21.5, HV - 0.5, GROUND.dirt);
      for (let i = -7; i <= 7; i++) if (Math.abs(i) > 1 && r.next() < 0.45) { const a = at(i * 2.9, wall + 4.2); car(a.x, a.z, yaw + r.range(-0.08, 0.08) + (r.next() < 0.5 ? Math.PI : 0), undefined, 2.7); }
      put('swings', 7, y0 + yard * 0.6, 0.1, [[1.7, 1.1, 0.35, 1.1]]); put('slide', 13, y0 + yard * 0.45, Math.PI / 2 + 0.2, [[0.4, 0.9, 1.6, 0.9]]); put('sandbox', 18, y0 + yard * 0.6, 0, [[1.2, 0.16, 1.2, 0.16]], 'wood');
      put('washline', -8, y0 + yard * 0.35, 0, [[0.1, 1, 0.1, 1]]); put('washline', -8, y0 + yard * 0.8, 0, [[0.1, 1, 0.1, 1]]); put('dumpster', -19.5, wall + 9, Math.PI / 2, [[0.95, 0.65, 0.6, 0.65]]); put('dumpster', -19.5, wall + 11.4, Math.PI / 2 + 0.15, [[0.95, 0.65, 0.6, 0.65]]);
      for (const [u, v] of [[4.6, y0 + 1], [15.5, y0 + yard - 0.4], [-4.6, y0 + 1], [-14, y0 + yard * 0.5]]) put('parkbench', u, v, v > y0 + yard - 1 ? Math.PI : 0, [[0.9, 0.42, 0.28, 0.42]], 'wood'); { const a = at(e * 9.5, y0 + 1); prop('pram', a.x, a.z, r.range(0, 6)); const b = at(-e * 17, wall + 1); prop('bike', b.x, b.z, yaw + Math.PI / 2); const q = at(-e * 17.6, wall + 9.5); box('bin', q.x, q.z, 0); }
      const m = at(0, y0); pop(m.x, m.z, 5, 12, { crawler: 0.15 });
    }
    r = was;
  }
  for (const p of highway) if (r.next() < 0.1 && Math.max(Math.abs(p.x - tx), Math.abs(p.z - tz)) > 82 && Math.abs(p.x - OX) < 240 && Math.abs(p.z - OZ) < 240) car(p.x + r.range(-2, 2), p.z + r.range(-2, 2), r.range(0, 3));

  // Fields are chosen first, so that no tree grows in one. What grows in them comes last, at the end of nature.
  const fields = chooseFields(rs, OX, OZ, places.filter(p => p.kind === 'farm' || p.kind === 'hamlet').map(p => ({ ...p, farm: p.kind === 'farm' })), [...places, ...big1, ...rects, ...(town ? [{ x: tx, z: tz, hx: 76, hz: 68 }] : [])], (x, z) => g(x, z) === GROUND.grass);
  const inField = (x: number, z: number) => fields.some(f => inside(f, x, z) > -1);

  // --- nature ----------------------------------------------------------------------------------------------
  // Noise and regions are worked out for the whole world at once, not tile by tile, so a wood or a bog runs on across the edge of a map tile.
  grown = true; const at0 = (i: number, j: number) => { let h = (seed ^ Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vn = (x: number, z: number) => { const a = Math.floor(x), b = Math.floor(z), u = x - a, v = z - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (at0(a, b) * (1 - s) + at0(a + 1, b) * s) * (1 - t) + (at0(a, b + 1) * (1 - s) + at0(a + 1, b + 1) * s) * t; };
  const lands = new Map<string, Region>(), land = (i: number, j: number) => { const k = i + ',' + j; let l = lands.get(k); if (!l) lands.set(k, l = regionOf(seed, i, j)); return l; }, wild = (l: Region) => l === 'home' ? HOME_LAND : REGIONS[l];
  /** Where a spot counts as being: the borders between regions wander. */
  const drift = (x: number, z: number) => [x + (vn(x / 95 + 300, z / 95) - 0.5) * 140 + (vn(x / 21, z / 21 + 300) - 0.5) * 26, z + (vn(x / 95, z / 95 + 700) - 0.5) * 140 + (vn(x / 21 + 700, z / 21) - 0.5) * 26];
  // Worked out once for every 2 m of the tile, because it is asked for twice.
  const N = TILE / 2, treed = new Float32Array(N * N), lies: Region[] = [], nth = (x: number, z: number) => Math.min(N - 1, Math.max(0, Math.floor((z - OZ + 256) / 2))) * N + Math.min(N - 1, Math.max(0, Math.floor((x - OX + 256) / 2)));
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
    const x = OX - 256 + u * 2, z = OZ - 256 + v * 2, [a, b] = drift(x, z), i = Math.floor(a / TILE + 0.5), j = Math.floor(b / TILE + 0.5), p = a - i * TILE, q = b - j * TILE, f = (m: number, n: number) => wild(land(m, n)).woods;
    // How wooded this region is, fading into the next one's near the border.
    const s = clamp(0.5 - (TILE / 2 - Math.abs(p)) / 110, 0, 0.5), t = clamp(0.5 - (TILE / 2 - Math.abs(q)) / 110, 0, 0.5), m = i + (p < 0 ? -1 : 1), n = j + (q < 0 ? -1 : 1), near = s ? f(i, j) * (1 - s) + f(m, j) * s : f(i, j), base = t ? near * (1 - t) + (s ? f(i, n) * (1 - s) + f(m, n) * s : f(i, n)) * t : near;
    let w = base + vn(a / 46 + 9, b / 46 + 4) * 0.55 + vn(a / 110 + 50, b / 110) * 0.2 + vn(x / 13, z / 13) * 0.28; if (town) w -= clamp((112 - Math.hypot(x - tx, z - tz) + (w - base) * 24) / 30, 0, 0.6);
    treed[v * N + u] = w; lies.push(land(i, j));
  }
  const woods = (x: number, z: number) => treed[nth(x, z)], regionAt = (x: number, z: number) => lies[nth(x, z)];
  const clear = (x: number, z: number, m: number) => { for (let a = -m; a <= m; a += 0.75) for (let b = -m; b <= m; b += 0.75) { const t = g(x + a, z + b); if (t !== 0 && t !== GROUND.forest) return false; } return !hits(x, z, m, m); };
  for (let z = OZ - 256; z < OZ + 256; z += 2) for (let x = OX - 256; x < OX + 256; x += 2) if (woods(x, z) > 0.53 && !lawns.some(q => x + 2 > q.x0 && x < q.x1 && z + 2 > q.z0 && z < q.z1)) fill(x, z, x + 2, z + 2, GROUND.forest, false);
  for (let z = OZ - 256; z < OZ + 256; z += 3.6) for (let x = OX - 256; x < OX + 256; x += 3.6) {
    const px = x + r.range(0, 3.2), pz = z + r.range(0, 3.2); const rim = 256 - Math.max(Math.abs(px - OX), Math.abs(pz - OZ)); if (rim < 1) continue; /* nothing may reach over the edge: the next tile may not be there yet */ const w = woods(px, pz), L = wild(regionAt(px, pz));
    if (r.next() > (w > 0.55 ? 0.5 : w > 0.45 ? 0.1 : 0.016) * L.dense) continue;
    if (!clear(px, pz, 1.5) || W.tents.some(t => Math.hypot(t.x - px, t.z - pz) < 3.4) || sim.cars.some(c => Math.hypot(c.hx - px, c.hz - pz) < 3)) continue;
    if (r.next() < L.rock) { if (rim > 3) rock(px, pz, L.rock > 0.3 ? r.range(0.6, 1.9) : r.range(0.4, 1.05)); }
    else { const s = r.range(L.tree[0], L.tree[1]), turn = r.range(0, 6.28); if (inField(px, pz) || lawns.some(q => px > q.x0 && px < q.x1 && pz > q.z0 && pz < q.z1)) continue; W.trees.push({ x: px, z: pz, s, r: turn }); sim.stream.addSolid({ x: px, z: pz, yaw: 0, mat: 'wood', kind: 'static', boxes: [[0.2, 2, 0.2, 2]], round: true }); }
  }
  { // open ground takes on the region's look: moss and lichen tundra, bog, scree
    const n2 = (x: number, z: number) => vn(x / 21 + 40, z / 21 + 17) * 0.65 + vn(x / 7 + 3, z / 7 + 8) * 0.35;
    for (let z = OZ - 256; z < OZ + 256; z += 1) for (let x = OX - 256; x < OX + 256; x += 1) {
      const c = at(x + 0.01, z + 0.01); if (c < 0 || ground[c] !== GROUND.grass) continue;
      const region = regionAt(x, z); if (region === 'home') continue; const v = n2(x, z), t = region === 'tundra' ? (v > 0.72 ? GROUND.bog : v < 0.25 ? GROUND.gravel : GROUND.tundra)
        : region === 'bog' ? (v > 0.5 ? GROUND.bog : v > 0.36 ? GROUND.tundra : -1)
        : region === 'hills' ? (v > 0.55 ? GROUND.gravel : v > 0.3 ? GROUND.tundra : -1)
        : region === 'taiga' ? (v > 0.8 ? GROUND.bog : -1) : (v > 0.78 ? GROUND.bog : -1);
      if (t >= 0) fill(x, z, x + 1, z + 1, t);
    }
    if (region === 'hills') for (let i = 0; i < 26; i++) { // outcrops
      const x = OX + r.range(-230, 230), z = OZ + r.range(-230, 230); if (hits(x, z, 8, 8) || onRoad(x, z, 8, 8)) continue;
      for (let k = 0; k < 6; k++) { const a = x + r.range(-6, 6), b = z + r.range(-6, 6); if (!hits(a, b, 2, 2) && !onRoad(a, b, 2, 2)) rock(a, b, r.range(1.2, 2.6)); }
    }
  }
  for (let i = 0; i < 95; i++) { const x = OX + r.range(-235, 235), z = OZ + r.range(-235, 235); pop(x, z, r.next() < 0.2 ? 3 : 1, 3, { crawler: 0.12 }); }

  W.plants = sow(rs, OX, OZ, fields, {
    ground, grass: GROUND.grass, forest: GROUND.forest, bog: GROUND.bog, gravel: GROUND.gravel, tundra: GROUND.tundra, water: GROUND.water, field: GROUND.field,
    solid: (x, z) => sim.st.solid.has(cellAt(x, z)) || sim.st.cells.has(cellAt(x, z)),
    thing: (look, x, z, yaw) => look === 'tractor' ? thing(look, x, z, yaw, [[0.85, 0.8, 1.5, 0.8]]) : thing(look, x, z, yaw, [[0.14, 0.9, 0.14, 0.9]], 'wood'),
    body: (x, z, yaw, q) => { const s = (rs ^ Math.imul(Math.round(x * 8), 73856093)) >>> 0; sim.addContainer('body', x, z, yaw, settle(s, 'body', 'wild', rareFinds(s, 'body', rollLoot(q, 'body')))); },
    pop: (x, z, crawler) => sim.stream.addPop(x, z, crawler ? 'crawler' : 'walker'),
  });

  uniqueNames(seed, ti, tj, W.pois); // here W.pois holds this tile alone

  // --- start: a quiet house or cabin away from the worst of it (tile 0 only) ---
  if (!home0) return W;
  const mil = W.pois.find(p => p.kind === 'military'), sick = W.pois.filter(p => isBig(p.kind)), far = (h: { x: number; z: number }) => Math.hypot(h.x - tx, h.z - tz);
  const ok = houses.filter(h => far(h) > 100 && (!mil || Math.hypot(h.x - mil.x, h.z - mil.z) > 90) && sick.every(q => Math.hypot(h.x - q.x, h.z - q.z) > (q.kind === 'hospital' ? 70 : 60))).sort((a, b) => far(a) - far(b));
  const home = ok[r.int(Math.min(4, ok.length))] ?? houses[0];
  W.start = { ...home.stand };
  sim.stream.clearPop(home.x, home.z, 38);
  const near = sim.containers.filter(c => Math.abs(c.x - home.x) < 9 && Math.abs(c.z - home.z) < 7).sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z));
  if (near[0]) near[0].items = [makeItem('pack1'), makeItem('plank', 10), makeItem('bandage', 2)];
  if (near[1]) near[1].items = [makeItem('pistolMag'), makeItem('pistolMag'), makeItem('plank', 10)];
  const here = W.pois.find(p => Math.hypot(p.x - home.x, p.z - home.z) < p.r + 10); if (here) here.known = true;
  return W;
}
