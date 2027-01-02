import { Rng } from './rng.ts';
// Testing shortcuts. They run inside the simulation; in co-op the server only takes them from the host.
import { CAR, SEATS, spot } from './cars.ts';
import { isWater } from './water.ts';
import { mallOf, riverOf, tileOf } from './tiles.ts';
import { MARKS, type MarkKind } from './atlas.ts';
import { SLEEP, weapon, WEAPONS, type AttId, type GunId, type ZType } from './config.ts';
import { MELEE, magCap, fit, gunItem, isAtt, makeGun, unfit, ITEMS, makeItem, stash, type ItemId, rareFinds, rollLoot, type ContainerKind, type Item } from './items.ts';
import { settle, type Place } from './loot.ts';
import { gunOf, pickUp, type Player } from './player.ts';
import { PROPS, type PropKind, type Sim } from './sim.ts';
import { footprint, POWER, whyNot, type PlaceKind } from './builds.ts';
import { FIRE } from './fire.ts';
import { canCarry, canShare, share, hold, legsBroken, letGo } from './carry.ts';
import { unhurt, WOUNDS } from './injuries.ts';
import { storesAt } from './base.ts';
import { STORE_KINDS, type StoreKind } from './items.ts';
import { canJam, JAM } from './upkeep.ts';
import { FORCED } from './weather.ts';
import { MISSIONS, type MissionKind } from './missions.ts';
import { PLANT, type PlantName } from './plants.ts';
import { openNotes } from './story.ts';
import { WHYS } from './gore.ts';
import { damageZombie, sendZombie, spawnZombie } from './zombies.ts';
import { Vector3 } from 'three';
import { flat, level, OFF } from './levels.ts';
import { cellAt, cellX, cellZ, type Door } from './structures.ts';
import { flatKey } from './flats.ts';
import type { Building } from './worldgen.ts';
import { STRIDE } from './config.ts';

export type DevOp = 'lootbox' | 'water' | 'dog' | 'wild' | 'lineup' | 'wear' | 'place' | 'flatkey' | 'furniture' | 'boxes' | 'plants' | 'mission' | 'quest' | 'map' | 'stamina' | 'melee' | 'bench' | 'floor' | 'car' | 'boom' | 'fire' | 'molotovs' | 'ignite' | 'douse' | 'stuff' | 'wheel' | 'upmags' | 'jam' | 'dirt' | 'mags' | 'friend' | 'injure' | 'bleed' | 'meds' | 'fit' | 'dusk' | 'dawn' | 'addTime' | 'setDay' | 'night' | 'census' | 'racket' | 'roam' | 'spawn' | 'killAll' | 'item' | 'gun' | 'kit' | 'god' | 'ammo' | 'clock' | 'heal' | 'reveal' | 'tp' | 'drop' | 'speed' | 'build' | 'weight' | 'ghost' | 'calm' | 'supplies' | 'fuel' | 'page' | 'weather' | 'gore' | 'homekit' | 'basecamp' | 'hurtme' | 'tired' | 'visitors';

/** How often the 'why' button has been pressed. */
let asked = 0;
/** Buildings the 'place' button has been to. */
const seen = new WeakSet<object>();
const isMission = (k: unknown): k is MissionKind => typeof k === 'string' && Object.hasOwn(MISSIONS, k);
const HOME = [...STORE_KINDS, 'barrier', 'hesco', 'toolwall', 'machines', 'stretcher', 'hammock', 'bed', 'heater', 'lamp', 'radioset', 'muffler'] as const;
/** A whole tier-3 base's furniture, wherever it fits in the building you are in. The generator and its housing go outside. */
function basecamp(sim: Sim, p: Player) {
  const inside = sim.indoors(p.x, p.z);
  const spot = (kind: PlaceKind, out = false, by?: { x: number; z: number }) => {
    const c = by ?? p;
    for (const seen of [true, false]) for (let r = 1; r < 10; r += 0.5) for (let a = 0; a < 6.28; a += 0.25) for (const turn of [0, 1]) {
      const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
      if ((inside && sim.indoors(x, z) === out) || (seen && !out && !sim.canSee(p.x, 1.2, p.z, x, 1.2, z)) || whyNot(sim, p, kind, x, z, turn, true)) continue;
      return { x, z, turn };
    }
    return null;
  };
  const box = (kind: 'bench' | StoreKind, at: { x: number; z: number; turn: number }) => { const f = footprint(kind === 'bench' ? 'benchkit' : kind, at.x, at.z, at.turn), c = sim.addContainer(kind, f.x, f.z, at.turn ? Math.PI / 2 : 0, []); c.searched = true; sim.emit({ t: 'container', c }); };
  let missed = 0;
  if (!storesAt(sim, p).some(c => c.kind === 'bench')) { const at = spot('benchkit'); if (!at) return sim.emit({ t: 'msg', p: p.id, text: 'No room for a workbench here' }); box('bench', at); }
  for (const k of STORE_KINDS) { const at = spot(k); if (at) box(k, at); else missed++; }
  for (const k of ['toolwall', 'machines', 'stretcher', 'bed', 'hammock', 'heater', 'radioset', 'lamp'] as const) { const at = spot(k); if (at) sim.builds.add(k, at.x, at.z, at.turn); else missed++; }
  const g = spot('generator', true);
  if (g) { const u = sim.builds.add('generator', g.x, g.z, g.turn); sim.builds.refuel(u); const m = spot('muffler', true, u); if (m && Math.hypot(m.x - u.x, m.z - u.z) < POWER.muffle[0]) sim.builds.add('muffler', m.x, m.z, m.turn); else missed++; } else missed += 2;
  sim.emit({ t: 'msg', p: p.id, text: missed ? `Base set up. No room for ${missed} things` : 'Base set up' });
}
export function devCommand(sim: Sim, p: Player, op: DevOp, a?: string | number, arg?: string | number) {
  const b = typeof arg === 'number' ? arg : undefined; // only the quest tools take a word
  const n = Number(a ?? 1);
  switch (op) {
    case 'dusk': if (sim.phase === 'night') sim.startDay(); sim.phaseT = Math.min(sim.phaseT, 3); break;
    case 'dawn': if (sim.phase === 'day') sim.startNight(); sim.startDay(); break;
    case 'addTime': sim.phaseT = Math.max(0.5, sim.phaseT - n); break;
    case 'setDay': sim.day = Math.max(1, Math.round(n)); sim.phaseT = Math.min(sim.phaseT, sim.phaseLen); break;
    case 'night': sim.startNight(); break; // over again, if it is dark already
    case 'census': { const S = sim.stream, t = S.count(p.x, p.z, 150); sim.banner(`${sim.zombies.length} awake`, `${t.still + t.walking} stored within 150 m, ${t.walking} of them walking. ${S.total()} in the world`); break; }
    case 'racket': sim.noise(p.x, p.z, 50); break;
    case 'roam': if (!sim.stream.draw(p.x, p.z, 1, 400, 12, true)) sim.emit({ t: 'msg', p: p.id, text: 'Nobody out there to send' }); break;
    case 'spawn': for (let i = 0; i < (b ?? 1); i++) { const s = sim.findSpot(p.x, p.z, 10, 20); if (s) spawnZombie(sim, a as ZType, s.x, s.z, true); } break;
    case 'killAll': for (const z of [...sim.zombies]) damageZombie(sim, z, 0, 9999, new Vector3(0, 0.3, 0), 60, false); break;
    case 'item': for (let i = 0; i < (b ?? 1); i++) { const it = makeItem(a as ItemId); if ((it.id.startsWith('pack') && !p.pack) || (it.id.startsWith('vest') && !p.vest) || (MELEE[it.id] && !p.melee)) pickUp(sim, p, it); else stash(p.inv, it); } break;
    case 'gun': {
      const g = makeGun(a as GunId), s = g.def.side ? 2 : !p.guns[0] ? 0 : !p.guns[1] ? 1 : p.cur < 2 ? p.cur : 0, old = p.guns[s];
      if (old && old.def.id !== g.def.id) sim.dropItem(gunItem(old), p.x, p.z);
      p.guns[s] = g; p.cur = s; p.reload = null; p.pump = 0;
      const am = weapon(a as GunId).ammo; for (let i = 0; i < 3; i++) stash(p.inv, makeItem(am, ITEMS[am].mag ? 1 : 12));
      break;
    }
    case 'fit': { // on the gun in hand: one attachment (again to take it off), 'mag' for the bigger magazine, 'all' or 'none'
      const g = gunOf(p), d = g.def, big = () => { if (d.bigMag) { g.mag = d.big!; g.big = true; g.chamber = true; stash(p.inv, makeItem(d.bigMag)); stash(p.inv, makeItem(d.bigMag)); } };
      const small = () => { if (g.big) { g.big = false; g.mag = Math.min(g.mag ?? 0, d.capacity); } };
      p.reload = null;
      if (a === 'none') { for (const x of [...g.att]) unfit(g, x); small(); }
      else if (a === 'all') { for (const x of d.rails) { unfit(g, x); fit(g, makeItem(x)); } big(); }
      else if (a === 'mag') { if (g.big) small(); else if (d.bigMag) big(); else sim.emit({ t: 'msg', p: p.id, text: `No bigger magazine for the ${d.name}` }); }
      else if (a === 'worn') { if (g.att.includes('suppressor')) g.can = 5; }
      else if (isAtt(String(a)) && !unfit(g, a as AttId)) { const no = fit(g, makeItem(a as AttId)); if (typeof no === 'string') sim.emit({ t: 'msg', p: p.id, text: no }); }
      break;
    }
    case 'kit':
      p.pack = makeItem('pack3'); p.vest = makeItem('vest2');
      p.guns = [makeGun('carbine'), makeGun('shotgun'), makeGun('pistol')]; p.cur = 0; p.reload = null;
      p.inv = []; for (const [id, k] of [['rifleMag', 5], ['pistolMag', 8]] as [ItemId, number][]) for (let i = 0; i < k; i++) p.inv.push(makeItem(id));
      p.inv.push(makeItem('shells', 25), makeItem('bandage', 5), makeItem('medkit'), makeItem('frag', 3), makeItem('plank', 10), makeItem('plank', 10), makeItem('bottle', 4)); p.melee = makeItem('machete');
      for (const [id, k] of [['nails', 60], ['scrap', 15], ['cloth', 12], ['fuel', 3], ['flood', 4], ['generator', 1]] as [ItemId, number][]) p.inv.push(makeItem(id, k)); break;
    case 'supplies': // everything to build a base with, wherever it fits
      for (const [id, k, n] of [['plank', 10, 4], ['nails', 60, 2], ['scrap', 15, 2], ['cloth', 12, 1], ['plate', 4, 2], ['benchkit', 1, 1], ['sandbag', 4, 2], ['wire', 4, 1], ['spikes', 4, 1], ['cans', 4, 1], ['generator', 1, 1], ['flood', 4, 1], ['fuel', 3, 1]] as [ItemId, number, number][])
        for (let i = 0; i < n; i++) p.inv.push(makeItem(id, k)); break;
    case 'speed': sim.dev.speed = Math.max(0.5, Math.min(4, n || 1)); break;
    case 'build': sim.dev.build = Math.max(1, Math.min(1000, n || 1)); break;
    case 'weight': sim.dev.weight = !sim.dev.weight; break;
    case 'stamina': sim.dev.stamina = !sim.dev.stamina; break;
    case 'ghost': sim.dev.ghost = !sim.dev.ghost; for (const z of sim.zombies) if (!z.hunter) { z.aware = false; z.sus = 0; } break;
    case 'weather': sim.setWeather(FORCED.find(k => k === a) ?? 'none'); break;
    case 'wear': { // nothing, then each size in turn
      if (a === 'gun') { const l = WEAPONS.map(w => w.id), id = l[(l.indexOf(gunOf(p).def.id) + 1) % l.length], g = makeGun(id), s = g.def.side ? 2 : 0; p.guns[s] = g; p.cur = s; p.reload = null; p.pump = 0; stash(p.inv, makeItem(g.def.ammo, ITEMS[g.def.ammo].mag ? 1 : 12)); break; }
      if (a === 'vest') { const l = [null, 'vest1', 'vest2'] as const, id = l[(l.findIndex(x => x === (p.vest?.id ?? null)) + 1) % 3]; p.vest = id && makeItem(id); }
      else if (a === 'pack') { const l = [null, 'pack1', 'pack2', 'pack3'] as const, id = l[(l.findIndex(x => x === (p.pack?.id ?? null)) + 1) % 4]; p.pack = id && makeItem(id); } break;
    }
    case 'lineup': if (a === 'walks') { for (let i = 0; i < 7; i++) spawnZombie(sim, i === 6 ? 'runner' : 'walker', p.x + (i - 3) * 1.3, p.z - 9, false); break; } // ids run on, so six walkers have the six walks
      (['walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'runner', 'screamer', 'armored', 'brute', 'crawler', 'butcher'] as ZType[]).forEach((t, i) => { const z = spawnZombie(sim, t, p.x + (i - 5.5) * 1.05, p.z - 3.2 - (i % 2) * 0.9, false); if (z) z.yaw = z.pyaw = 0; }); break;
    case 'calm': for (let i = 0; i < (b ?? 1); i++) { const s = sim.findSpot(p.x, p.z, 8, 16); if (s) spawnZombie(sim, a as ZType, s.x, s.z, false); } break;
    case 'fuel': for (const g of sim.builds.list.values()) if (g.kind === 'generator') { g.fuel = POWER.tank; sim.builds.moved.set(g.id, g); } break;
    case 'page': { const t = openNotes(sim).sort((x, y) => Math.hypot(x.x - p.x, x.z - p.z) - Math.hypot(y.x - p.x, y.z - p.z))[0]; if (t) { const s = sim.openNear(t.x, t.z); sim.teleport(p, s.x, s.z); } break; }
    case 'god': sim.dev.god = !sim.dev.god; break;
    case 'gore': gore(sim, p, String(a), b); break;
    case 'tired': p.tired = Math.max(0, Math.min(SLEEP.spent, n)); p.rested = 0; break;
    case 'visitors': if (!sim.stream.draw(p.x, p.z, 3, 200)) for (let i = 0; i < 3; i++) { const s = sim.findSpot(p.x, p.z, 22, 30); if (s) { const q = spawnZombie(sim, 'walker', s.x, s.z, false); sendZombie(q, p.x, p.z, 60); } } break;
    case 'ammo': sim.dev.ammo = !sim.dev.ammo; break;
    case 'clock': sim.dev.clock = n; break;
    case 'heal': p.down = 0; p.stumble = p.fallen = 0; p.hp = 100; p.bleed = 0; p.stamina = 100; unhurt(p); break;
    case 'injure': { const w = WOUNDS.find(x => x === a); if (w) p[w] = p[w] < 45 ? 45 : p[w] < 85 ? 85 : 0; break; } // fine, hurt, broken, fine again
    case 'friend': { // a stand-in friend, for trying things that take two: 'leg' and 'legs' need your help, 'helper' helps you, 'none' sends them away
      let q = [...sim.players.values()].find(o => sim.bots.has(o.id));
      if (a === 'none') { if (q) sim.removePlayer(q.id); break; }
      if (!sim.autoTiles) { sim.emit({ t: 'msg', p: p.id, text: 'Only when playing alone: here you have real friends' }); break; }
      if (!q) { q = sim.addPlayer([2, 3, 4, 1].find(i => !sim.players.has(i))!); sim.bots.add(q.id); q.name = 'Test friend'; }
      letGo(sim, p); letGo(sim, q); if (!q.alive || q.down || Math.hypot(q.x - p.x, q.z - p.z) > 1.6) { q.alive = true; q.down = 0; sim.teleport(q, p.x + Math.cos(p.yaw), p.z - Math.sin(p.yaw)); }
      unhurt(q); q.hp = 100; q.bleed = 0; if (a === 'leg' || a === 'legs') q.wLegL = 85; if (a === 'legs') q.wLegR = 85;
      if (a === 'crate' || a === 'lead') { // the medicine crate between the two of you: they have the other end, or lead
        const M = sim.missions; if (M.cur?.kind !== 'haul' && !M.force('haul')) break; const [by, o] = a === 'lead' ? [q, p] : [p, q];
        p.wLegL = p.wLegR = 0; M.cur!.car = -1; M.cur!.by = by.id; M.ver++; if (canShare(by, o)) share(sim, by, o);
      }
      if (a === 'helper') { if (!legsBroken(p)) p.wLegL = 85; if (canCarry(q, p)) hold(sim, q, p); }
      break;
    }
    case 'jam': case 'dirt': { // the gun in hand
      const g = gunOf(p); if (!canJam(g)) { sim.emit({ t: 'msg', p: p.id, text: `The ${g.def.name} can’t jam` }); break; }
      if (op === 'dirt') g.dirt = Math.max(0, Math.min(100, n)); else { p.reload = null; if (!g.chamber) g.chamber = true; g.jam = a === 'double' && g.def.feed === 'mag' ? JAM.double : a === 'dud' ? JAM.hidden : JAM.stuck; } break;
    }
    case 'lootbox': { // a box already searched, filled as that place would fill it: press again for another roll
      if (!sim.auth) break; const place = a as Place, [kind, role] = EXAMPLE[place], x = p.x + Math.sin(p.yaw) * 1.3, z = p.z + Math.cos(p.yaw) * 1.3;
      let items: Item[] = []; for (let i = 0; i < 20 && !items.length; i++) { const s = sim.rng.int(1e9); items = settle(s, kind, place, rareFinds(s, kind, rollLoot(new Rng(s), kind)), role); }
      const c = sim.addContainer(kind, x, z, p.yaw + Math.PI, items); c.searched = true; p.open = c.id; sim.emit({ t: 'container', c }); sim.emit({ t: 'msg', p: p.id, text: `An example from: ${place}` }); break;
    }
    case 'stuff': for (const id of Object.keys(ITEMS) as ItemId[]) if (id !== 'gun') stash(p.inv, makeItem(id, Math.min(3, ITEMS[id].stack))); break; // one of everything, for looking at the inventory
    case 'wheel': // something for every slot of the item and grenade wheels
      for (const [id, k] of [['bandage', 3], ['medkit', 1], ['splint', 2], ['pills', 2], ['frag', 3], ['molotov', 3], ['bottle', 4], ['benchkit', 1], ['sandbag', 3], ['wire', 3], ['spikes', 3], ['cans', 3], ['generator', 1], ['flood', 2], ['rope', 2]] as [ItemId, number][]) stash(p.inv, makeItem(id, k)); break;
    case 'upmags': { // for trying the reload order: upgraded magazines full, over half and nearly empty, and two full ordinary ones
      const d = gunOf(p).def; if (!d.bigMag) { sim.emit({ t: 'msg', p: p.id, text: `No bigger magazine for the ${d.name}` }); break; }
      for (const f of [1, 0.55, 0.1]) p.inv.push(makeItem(d.bigMag, 1, Math.ceil(d.big! * f))); p.inv.push(makeItem(d.ammo), makeItem(d.ammo)); break;
    }
    case 'mags': { // part-used magazines for the gun in hand (a pistol's if it takes none), and cloth for cleaning
      const am = gunOf(p).def.ammo, id = ITEMS[am]?.mag ? am : 'pistolMag', c = magCap(id); for (const f of [0.8, 0.6, 0.45, 0.3, 0.2]) p.inv.push(makeItem(id, 1, Math.ceil(c * f))); stash(p.inv, makeItem('cloth', 3)); break;
    }
    case 'fire': { // a patch where you look; 'wall': the nearest wooden wall
      let x = p.x + Math.sin(p.yaw) * 5, z = p.z + Math.cos(p.yaw) * 5;
      if (a === 'wall') { const w = sim.st.blocks.filter(q => q.alive && !q.row && (q.mat === 'wood' || q.mat === 'siding')).reduce<{ x: number; z: number; d: number } | null>((m, q) => { const d = Math.hypot(q.x - p.x, q.z - p.z); return !m || d < m.d ? { x: q.x, z: q.z, d } : m; }, null); if (!w || w.d > 60) { sim.emit({ t: 'msg', p: p.id, text: 'No wooden wall near here' }); break; } x = w.x; z = w.z; }
      sim.fire.splash(x, z, undefined, p.id); break;
    }
    case 'car': if (garage(sim, p, String(a))) break; else { // 'go' and 'pump' take you to one with fuel in it; 'blow' and 'burn' see to the nearest within 40 m
      const go = a === 'go' || a === 'pump', d = (k: { x: number; z: number }) => Math.hypot(k.x - p.x, k.z - p.z);
      const k = sim.tanks.filter(t => !sim.wrecks.blown.has(t.id) && (go ? t.left > 0 && t.car === (a === 'go') : d(t) < 40)).sort((x, y) => d(x) - d(y))[0];
      if (!k) sim.emit({ t: 'msg', p: p.id, text: go ? a === 'go' ? 'No car with fuel left' : 'No gas pump left' : 'No car or pump near here' });
      else if (go) sim.teleport(p, k.x + Math.cos(k.yaw) * 5, k.z - Math.sin(k.yaw) * 5 + (a === 'pump' ? 2 : 0)); else if (a === 'burn' || a === 'smoke') sim.wrecks.light(k, p.id, a === 'smoke'); else sim.wrecks.blow(k, p.x, p.z, p.id); break;
    }
    case 'floor': { // 'two' and 'three': to the foot of the stairs in the nearest building that tall; 'up', 'down': a storey; 'crawl', 'stairs': zombies that come for you up there
      const F = sim.floors, mid = (q: { x0: number; x1: number; z0: number; z1: number }) => Math.hypot((q.x0 + q.x1) / 2 - flat(p.x), (q.z0 + q.z1) / 2 - p.z), say = (text: string) => sim.emit({ t: 'msg', p: p.id, text });
      const at = (s: (typeof F.list)[0]['stairs'][0], a: number, k: number) => { const u = s.at + s.dir * a, v = (s.lo + s.hi) / 2; sim.teleport(p, (s.axis === 'x' ? u : v) + k * OFF, s.axis === 'x' ? v : u); };
      const own = F.whose(p.x, p.z);
      if (a === 'roof') { const b = [own, ...F.list.filter(q => q !== own).sort((x, y) => mid(x) - mid(y))].find(q => q && q.roof && !q.down && q.left[q.top] > q.full[q.top] * 0.7 && !(q === own && level(p.x) === q.top)); if (b) at(b.stairs.find(s => s.k === b.top - 1)!, 4, b.top); else say('No flat roof here'); break; }
      if (a === 'escape') { const b = F.list.filter(q => !q.down && q !== own && q.escape.length && !q.escape[0].gone).sort((x, y) => mid(x) - mid(y))[0]; if (b) at(b.escape[0], -0.6, 0); else say('No fire escape here'); break; }
      if (a === 'rope') { stash(p.inv, makeItem('rope', 2)); break; }
      if (a === 'two' || a === 'three') { const b = F.list.filter(q => !q.down && q !== own && q.floors === (a === 'two' ? 2 : 3)).sort((x, y) => mid(x) - mid(y))[0]; if (b) at(b.stairs[0], -0.6, 0); else say('No building that tall here'); break; }
      if (!own || own.down) { say('Go into a building with an upstairs first'); break; }
      const k = level(p.x);
      if (a === 'break' || a === 'block' || a === 'rebuild') { // the stairs nearest to you, fire escape included
        const all = [...own.stairs, ...own.escape].filter(s => (s.k === k || s.k === k - 1) && (a === 'rebuild' ? s.gone && !s.metal : !s.gone)), d = (s: (typeof all)[0]) => { const u = s.at + s.dir * 1.75, v = (s.lo + s.hi) / 2; return Math.hypot((s.axis === 'x' ? u : v) - flat(p.x), (s.axis === 'x' ? v : u) - p.z); }, s = all.sort((x, y) => d(x) - d(y))[0];
        if (!s) say(a === 'rebuild' ? 'No broken stairs on this floor' : 'No stairs left on this floor'); else if (a === 'break') F.hurt(s, 1e9); else if (a === 'block') for (const c of s.bars[k > s.k ? 1 : 0]) sim.st.mend(c); else if (F.mendable(s)) F.mend(s); else say('There is no floor left for them to reach'); break;
      }
      if (a === 'cave') { if (!k || !F.cave(p.x + Math.sin(p.yaw) * 2.2, p.z + Math.cos(p.yaw) * 2.2, 1.4)) say('Go upstairs first'); break; } // the floor just ahead of you
      if (a === 'loose') { // everything round a piece of floor ahead of you, so that it hangs on nothing
        if (!k) { say('Go upstairs first'); break; } const x = p.x + Math.sin(p.yaw) * 4, z = p.z + Math.cos(p.yaw) * 4, l: number[] = [];
        for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const d = Math.max(Math.abs(i), Math.abs(j)); if (d > 1 && d < 4 && F.tallAt(x + i * 0.5, z + j * 0.5) === own) l.push(F.panelAt(x + i * 0.5, z + j * 0.5)); }
        F.lose([...new Set(l)]); break;
      }
      if (a === 'wall') { // knock out four metres of the outside wall below, nearest to you
        const st = sim.st, low = st.structures[own.sids[Math.max(0, k - 1)]], x = p.x - (k ? OFF : 0), edge = low.cells.filter(c => Math.min(Math.abs(flat(cellX(c)) - own.x0), Math.abs(flat(cellX(c)) - own.x1), Math.abs(cellZ(c) - own.z0), Math.abs(cellZ(c) - own.z1)) < 0.4 && st.cells.get(c)?.some(Boolean));
        const d = (c: number, u: number, v: number) => Math.hypot(cellX(c) - u, cellZ(c) - v), m = edge.sort((q, w) => d(q, x, p.z) - d(w, x, p.z))[0]; if (m === undefined) break;
        for (const c of edge) if (d(c, cellX(m), cellZ(m)) < 2.6) for (const q of [...st.cells.get(c)!]) if (q) st.breakBlock(q, 0, 0, false); break;
      }
      if (a === 'fall') { F.collapse(sim.st.structures[own.sids[0]]); break; }
      if (a === 'up' || a === 'down') { const s = own.stairs.find(q => q.k === (a === 'up' ? k : k - 1)); if (!s) say(a === 'up' ? 'You are at the top' : 'You are on the ground floor'); else if (s.gone) say('Those stairs are broken'); else if (a === 'up') at(s, 4, k + 1); else at(s, -0.6, k - 1); break; }
      for (let i = 0, n = a === 'crawl' ? 3 : 6; i < 60 && n > 0; i++) { // out in the street, a little way off
        const r = sim.rng.range(0, 6.28), x = (own.x0 + own.x1) / 2 + Math.cos(r) * ((own.x1 - own.x0) / 2 + 4), z = (own.z0 + own.z1) / 2 + Math.sin(r) * ((own.z1 - own.z0) / 2 + 4); if (!sim.nav.isOpen(x, z) || sim.indoors(x, z)) continue;
        spawnZombie(sim, a === 'crawl' ? 'crawler' : 'walker', x, z, true); n--;
      }
      break;
    }
    case 'melee': p.melee = a === 'none' ? null : makeItem(a as ItemId); break;
    case 'bench': stash(p.inv, makeItem('benchkit')); break;
    case 'homekit': for (const id of HOME) stash(p.inv, makeItem(id)); for (const [id, k] of [['plank', 60], ['nails', 120], ['scrap', 60], ['cloth', 60], ['plate', 8], ['battery', 1], ['battery', 1], ['fuel', 3]] as const) stash(p.inv, makeItem(id, k)); break;
    case 'basecamp': basecamp(sim, p); break;
    case 'hurtme': for (const w of WOUNDS) p[w] = 85; p.hp = 30; p.bleed = 1; break;
    case 'boom': { const x = p.x + Math.sin(p.yaw) * 9, z = p.z + Math.cos(p.yaw) * 9; sim.explode(x, 0.3, z, a === 'fuel' ? 9 : 6.5, 300, p.id, a === 'fuel'); break; } // 9 m ahead
    case 'molotovs': stash(p.inv, makeItem('molotov', 3)); stash(p.inv, makeItem('molotov', 3)); break;
    case 'ignite': if (a === 'me') p.fire = FIRE.clothes; else for (const z of sim.zombies) if (Math.hypot(z.x - p.x, z.z - p.z) < 25) sim.fire.ignite(z, p.id); break;
    case 'douse': sim.fire.douse(); break;
    case 'bleed': p.bleed = p.bleed ? 0 : 1; break;
    case 'meds': for (const [id, k] of [['bandage', 5], ['splint', 3], ['pills', 4], ['medkit', 1]] as [ItemId, number][]) p.inv.push(makeItem(id, k)); break;
    case 'map': { // the squad's map: a paper map, a sign, searched buildings, markers, more land, or a blank sheet
      const A = sim.atlas, B = sim.map.buildings, off = (b: typeof B[number]) => Math.hypot((b.x0 + b.x1) / 2 - flat(p.x), (b.z0 + b.z1) / 2 - p.z);
      if (a === 'paper') { if (!A.paper(flat(p.x), p.z)) sim.emit({ t: 'msg', p: p.id, text: 'You have paper maps of everything around here' }); }
      else if (a === 'flyer') A.flyer(p);
      else if (a === 'sign') { const s = A.signs.filter(s => s.places.some(q => !A.hints.has(q) && !sim.map.pois[q].known)).sort((x, y) => Math.hypot(x.x - flat(p.x), x.z - p.z) - Math.hypot(y.x - flat(p.x), y.z - p.z))[0]; if (s) { const q = sim.openNear(s.x, s.z + 1.5); sim.teleport(p, q.x, q.z); } else sim.emit({ t: 'msg', p: p.id, text: 'You have read every sign around here' }); }
      else if (a === 'search') { const l = B.map((_, i) => i).filter(i => !A.hasX(i)).sort((x, y) => off(B[x]) - off(B[y])).slice(0, b ?? 1); for (const i of l) { for (const id of A.boxesIn(i)) { sim.containers[id].searched = true; sim.touched.add(id); } A.cross(i, true); } }
      else if (a === 'marks') { const l = Object.keys(MARKS) as MarkKind[]; l.forEach((k, i) => { const w = i / l.length * 6.28, r = 25 + i * 14; A.mark(p.id, 0, k, i % 2 ? '' : `Test ${MARKS[k].toLowerCase()}`.slice(0, 20), flat(p.x) + Math.sin(w) * r, p.z + Math.cos(w) * r); }); }
      else if (a === 'far') { if (sim.headless) { sim.emit({ t: 'msg', p: p.id, text: 'Only when playing alone' }); break; } for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const u = tileOf(flat(p.x)) + i, v = tileOf(p.z) + j; if (!sim.pages.has(u, v)) sim.addTile(u, v); } sim.revealAll(); }
      else if (a === 'blank') { sim.forgetMap(); A.forget(); sim.emit({ t: 'reveal', off: true }); }
      break;
    }
    case 'reveal': sim.revealAll(); sim.emit({ t: 'reveal' }); break;
    case 'place': { if (!sim.auth) break; if (String(a).split(':')[0] === 'mall' && sim.endless) { const m = mallOf(sim.seed); if (!sim.pages.has(m.i, m.j)) sim.addTile(m.i, m.j); } // there is only one, far off, so its land may have to be built first
      // to the front room of the next building of a kind: press again for another
      if (b === 1) { // one part of a big building, as 'kind:part': a room, a marked spot, its front or its roof. Press again for the next of the same
        const [kind, part] = String(a).split(':');
        const say = (text: string) => sim.emit({ t: 'msg', p: p.id, text }), mid = (q: Building) => Math.hypot((q.x0 + q.x1) / 2 - flat(p.x), (q.z0 + q.z1) / 2 - p.z), q = sim.map.buildings.filter(q => q.plan && q.kind === kind).sort((x, y) => mid(x) - mid(y))[0]; if (!q) { say('None of those yet: walk further out'); break; }
        if (part === 'front') { const { door } = q.plan!, x = (q.x0 + q.x1) / 2, z = (q.z0 + q.z1) / 2, l = Math.hypot(door.x - x, door.z - z); sim.teleport(p, door.x + (door.x - x) / l * 9, door.z + (door.z - z) / l * 9); break; }
        if (part === 'field') { const { door } = q.plan!, x = (q.x0 + q.x1) / 2, z = (q.z0 + q.z1) / 2, l = Math.hypot(door.x - x, door.z - z); sim.teleport(p, x - (door.x - x) / l * 17.5, z - (door.z - z) / l * 17.5); break; }
        if (part === 'roof') { const k = q.plan!.sheets.length, f = q.plan!.sheets[k - 1].floor ?? { x0: q.x0 * 2, x1: q.x1 * 2 - 1, z0: q.z0 * 2, z1: q.z1 * 2 - 1 }; sim.teleport(p, (f.x0 + f.x1 + 1) / 4 + k * OFF, (f.z0 + f.z1 + 1) / 4); break; }
        const l = q.plan!.sheets.flatMap((s, k) => [...s.rooms.filter(r => r.role === part), ...s.marks.filter(m => m.tag === part)].map(r => ({ r, k }))); if (!l.length) { say('Nothing like that in this building'); break; } const o = l.find(o => !seen.has(o.r)) ?? (l.forEach(o => seen.delete(o.r)), l[0]); seen.add(o.r); sim.teleport(p, (o.r.x0 + o.r.x1 + 1) / 4 + o.k * OFF, (o.r.z0 + o.r.z1 + 1) / 4); break;
      }
      const l = sim.map.buildings.filter(q => q.kind === a), d = (q: (typeof l)[0]) => Math.hypot((q.x0 + q.x1) / 2 - flat(p.x), (q.z0 + q.z1) / 2 - p.z); if (!l.length) { sim.emit({ t: 'msg', p: p.id, text: 'None of those yet: walk further out' }); break; }
      if (l.every(q => seen.has(q))) for (const q of l) seen.delete(q); const q = l.filter(o => !seen.has(o)).sort((x, y) => d(x) - d(y))[0]; seen.add(q); sim.teleport(p, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2); break;
    }
    case 'flatkey': { // the key to the vault or nurse's flat of the nearest block
      if (!sim.auth) break; const mid = (d: Door) => Math.hypot(flat(d.hx) - flat(p.x), d.hz - p.z), d = sim.st.doors.filter(d => d.flat?.own === a).sort((x, y) => mid(x) - mid(y))[0];
      if (!d) { sim.emit({ t: 'msg', p: p.id, text: 'No such flat yet: walk further out' }); break; }
      const it = flatKey(sim, d); stash(p.inv, it); sim.heardOfKey(it); break;
    }
    case 'furniture': { const k = a as PropKind, x = p.x + Math.sin(p.yaw) * 1.9, z = p.z + Math.cos(p.yaw) * 1.9; if (PROPS[k]) sim.spawnProp({ kind: k, x, y: -1, z, q: { x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }, hp: -1 }); break; }
    case 'boxes': { // what is in the building you stand in, and how much of it is empty
      const b = sim.map.buildings.find(q => flat(p.x) > q.x0 && flat(p.x) < q.x1 && p.z > q.z0 && p.z < q.z1), l = b ? sim.containers.filter(c => flat(c.x) > b.x0 && flat(c.x) < b.x1 && c.z > b.z0 && c.z < b.z1) : [];
      sim.emit({ t: 'msg', p: p.id, text: b ? `${l.length} things to search, ${l.filter(c => c.items.length).length} with something in them, ${l.reduce((s, c) => s + c.items.length, 0)} finds in all` : 'Go into a building first' }); break;
    }
    case 'tp': sim.teleport(p, n, b ?? 0); break;
    case 'plants': { // go to the nearest of a kind or a find in one, or do something to the nearest field
      const P = sim.plants, near = <T extends { x: number; z: number }>(l: T[]) => l.slice().sort((x, y) => Math.hypot(x.x - flat(p.x), x.z - p.z) - Math.hypot(y.x - flat(p.x), y.z - p.z)), say = (text: string) => sim.emit({ t: 'msg', p: p.id, text });
      const land = () => say('None here. Add land all round, under Map, and try again');
      if (a === 'scarecrow' || a === 'tractor' || a === 'body') { const f = near(P.finds.filter(q => q.kind === a && Math.hypot(q.x - flat(p.x), q.z - p.z) > 6))[0]; if (f) sim.teleport(p, f.x + 1.6, f.z + 1.6); else land(); break; }
      if (typeof a === 'string' && a in PLANT) { const f = near(P.fields.filter(q => q.kind === a as PlantName && Math.hypot(q.x - flat(p.x), q.z - p.z) > q.hx + 2))[0]; if (f) sim.teleport(p, f.x, f.z); else land(); break; }
      if (a === 'grow') { const c = cellAt(p.x, p.z), k = b ?? PLANT.corn; if (level(p.x)) break; for (let v = -24; v <= 24; v++) for (let u = -30; u <= 30; u++) { const q = c + u + v * STRIDE; if (!sim.indoors(cellX(q), cellZ(q)) && ![1, 3].includes(sim.groundAt(q)) && !sim.st.solid.has(q) && !sim.st.cells.has(q)) { P.put(q, k); sim.fire.burnt.delete(q); } } break; }
      const f = near(P.fields.filter(q => q.kind === 'corn' || q.kind === 'wheat'))[0]; if (!f) { land(); break; }
      if (a === 'lurk') for (let i = 0, n = 0; i < 200 && n < (b ?? 4); i++) { const x = flat(p.x) + sim.rng.range(-14, 14), z = p.z + sim.rng.range(-14, 14); if (P.standing(cellAt(x, z)) && Math.hypot(x - flat(p.x), z - p.z) > 6 && sim.nav.isOpen(x, z)) { spawnZombie(sim, n % 4 === 3 ? 'crawler' : 'walker', x, z, false); n++; } }
      if (a === 'chase') for (let i = 0; i < (b ?? 3); i++) { const s = sim.findSpot(p.x, p.z, 7, 12); if (s) spawnZombie(sim, 'walker', s.x, s.z, false).aware = true; }
      if (a === 'burn') for (let i = 3; i < 9; i++) { const c = cellAt(p.x + Math.sin(p.yaw) * i, p.z + Math.cos(p.yaw) * i); if (sim.fire.catch(c, p.id)) break; }
      if (a === 'press') P.press(p.x, p.z, 5);
      break;
    }
    case 'quest': sim.quests.dev(p, String(a ?? ''), arg === undefined ? undefined : String(arg)); break;
    case 'mission': { // take one on at once, or see to the one you have
      const M = sim.missions, say = (text: string) => sim.emit({ t: 'msg', p: p.id, text }), m = M.cur;
      if (isMission(a)) { if (!M.force(a)) say('No place for it here. Add land all round, under Map, and try again'); break; }
      if (a === 'radio') { const r = sim.radios.slice().sort((x, y) => Math.hypot(x.x - flat(p.x), x.z - p.z) - Math.hypot(y.x - flat(p.x), y.z - p.z))[0]; M.next = Math.min(M.next, sim.day); M.ver++; if (r) sim.teleport(p, r.x, r.z + 1.2); break; }
      if (!m) { say('No mission right now'); break; }
      const at = a === 'end' ? M.goal(m) : M.where(m); // 'go', 'near' and 'end' take you there, with the crate if you have it
      if (a === 'go' || a === 'near' || a === 'end') { const mine = M.hauling(p), s = a === 'near' ? sim.findSpot(at.x, at.z, 32, 40) ?? at : at; sim.teleport(p, s.x + (a === 'go' ? 1.2 : 0), s.z + (a === 'go' ? 0.8 : 0)); if (mine) { m.by = p.id; M.ver++; } }
      else if (a === 'almost') { if (m.kind === 'butcher') { const z = sim.zombies.find(z => z.type === 'butcher'); if (z) z.hp = m.hp = 60; else say('Go near it first'); } else if (m.kind === 'haul') { m.by = p.id; m.car = -1; const r = sim.radios[m.r], s = sim.findSpot(r.x, r.z, 24, 34); if (s) { sim.teleport(p, s.x, s.z); m.by = p.id; } } else { if (m.kind === 'relay') m.on = true; m.t = m.need - 2; } M.ver++; }
      else if (a === 'win') M.finish(); else if (a === 'fail') M.fail(); else if (a === 'last') { m.due = sim.day; if (sim.phase === 'night') sim.startDay(); sim.phaseT = Math.min(sim.phaseT, 6); M.ver++; } else if (a === 'none') M.drop(); break;
    }
    case 'drop': sim.drop = null; sim.callDrop(); break;
    case 'water': toWater(sim, p, String(a)); break;
    case 'dog': if (sim.auth) kennel(sim, p, String(a)); break;
    case 'wild': { // 'birds' or 'deer' ahead of you; 'goto' one that is already about
      if (a === 'goto') { const w = sim.wild.list.find(q => q.state === 0 && Math.hypot(q.x - flat(p.x), q.z - p.z) > 20); if (w) sim.teleport(p, w.x + 20, w.z); else sim.emit({ t: 'msg', p: p.id, text: 'No animals about. Spawn some' }); break; }
      const kind = a === 'deer' ? 'deer' : 'birds', far = kind === 'deer' ? 22 : 12;
      for (let k = 0, n = 0; k < 16 && n < (b ?? 1); k++) { const t = p.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35, x = flat(p.x) + Math.sin(t) * far, z = p.z + Math.cos(t) * far; if (sim.nav.isOpen(x, z) && !sim.indoors(x, z)) { sim.wild.add(kind, x, z); n++; } }
      break;
    }
  }
}

/** The box that shows each kind of place best, and the room it stands in. */
const EXAMPLE: Record<Place, [ContainerKind, string?]> = {
  farm: ['wardrobe'], rural: ['wardrobe'], town: ['wardrobe'], flat: ['wardrobe'], police: ['gunlocker'], military: ['gunlocker'], hospital: ['medcab'], clinic: ['medcab'], pharmacy: ['medshelf'],
  hunting: ['gunlocker'], shop: ['toolshelf', 'diy'], school: ['locker'], fire: ['hatch'], industry: ['toolbox'], wild: ['duffel'], nurseflat: ['medcab'], vaultflat: ['gunlocker'], holdout: ['gunlocker'],
};

/** The dog buttons: 'stray' ahead of you, 'home' one in this building, 'near' or 'inside' to set it off, 'kill', 'goto'. */
function kennel(sim: Sim, p: Player, a: string) {
  const K = sim.dogs, say = (text: string) => sim.emit({ t: 'msg', p: p.id, text }), mine = K.list.find(d => d.state === 'home' || d.state === 'lead');
  const house = (d: { x: number; z: number }) => K.buildingAt(d.x, d.z);
  if (a === 'stray') { const s = sim.openNear(flat(p.x) + Math.sin(p.yaw) * 3, p.z + Math.cos(p.yaw) * 3); K.add(s.x, s.z); return; }
  if (a === 'goto') { const d = K.list.filter(d => d.state === 'stray').sort((x, y) => Math.hypot(x.x - flat(p.x), x.z - p.z) - Math.hypot(y.x - flat(p.x), y.z - p.z))[0]; if (d) sim.teleport(p, d.x + 2, d.z); else say('No stray about'); return; }
  if (a === 'kill') { const d = mine ?? K.list.find(d => d.state !== 'dead'); if (d) K.hurt(d, 1e4); return; }
  if (a === 'home') {
    const b = !level(p.x) && house(p); if (!b) { say('Stand inside a building, on the ground floor'); return; }
    const spots: { x: number; z: number }[] = []; for (let x = b.x0 + 0.75; x < b.x1; x += 0.5) for (let z = b.z0 + 0.75; z < b.z1; z += 0.5) if (K.den(b, x, z)) spots.push({ x, z });
    const off = (q: { x: number; z: number }) => Math.hypot(q.x - p.x, q.z - p.z); spots.sort((x, y) => off(x) - off(y));
    if (!spots.length) { say('No room for a dog in here'); return; }
    if (!sim.containers.some(c => c.kind === 'bench' && !c.gone && !sim.worldBox(c.id) && c.x > b.x0 && c.x < b.x1 && c.z > b.z0 && c.z < b.z1)) { const q = spots[spots.length - 1], c = sim.addContainer('bench', q.x, q.z, 0, []); c.searched = true; sim.emit({ t: 'container', c }); }
    if (mine) K.remove(mine);
    const q = spots.find(q => off(q) > 0.8) ?? spots[0], d = K.add(q.x, q.z); K.take(p, d); return; // on the rope and indoors: it settles on the next tick
  }
  const d = K.home, b = d && house(d); if (!d || !b) { say('No dog at home: use "home" first'); return; }
  if (a === 'near') for (let i = 0, n = 3; i < 60 && n > 0; i++) { const t = i * 2.4, r = Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2 + 5 + i % 5, x = (b.x0 + b.x1) / 2 + Math.sin(t) * r, z = (b.z0 + b.z1) / 2 + Math.cos(t) * r; if (!sim.nav.isOpen(x, z) || sim.indoors(x, z)) continue; spawnZombie(sim, 'walker', x, z, true); n--; }
  if (a === 'inside') { let best: { x: number; z: number } | null = null, far = 0; for (let x = b.x0 + 0.75; x < b.x1; x += 0.5) for (let z = b.z0 + 0.75; z < b.z1; z += 0.5) { const g = Math.hypot(x - d.x, z - d.z); if (g > far && K.den(b, x, z) && Math.hypot(x - p.x, z - p.z) > 1) { far = g; best = { x, z }; } } if (best) spawnZombie(sim, 'walker', best.x, best.z, false); }
}

/** To the nearest river: its shallows, the deep middle, or the bank. */
function toWater(sim: Sim, p: Player, where: string) {
  const here = tileOf(flat(p.x)), j = tileOf(p.z);
  for (let d = 0; d < 40 && sim.endless; d++) for (const i of [here + d, here - d]) {
    const rv = riverOf(sim.seed, i); if (!rv) continue;
    if (!sim.pages.has(i, j)) { if (sim.headless) continue; sim.addTile(i, j); }
    for (let k = 0; k < 40; k++) { // skip past bridges
      const z = p.z + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 6, mid = rv.x(z); if (tileOf(z) !== j || !isWater(sim, mid, z)) continue;
      sim.teleport(p, where === 'deep' ? mid : mid - rv.w(z) / 2 + (where === 'bank' ? -4 : 1.5), z); return;
    }
  }
  sim.emit({ t: 'msg', p: p.id, text: 'No river found near here' });
}

/** The dead and their smell (gore.ts). */
function gore(sim: Sim, p: Player, a: string, b?: number) {
  const G = sim.gore, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  const lay = (ahead: number, side: number, quiet = false) => { const q = sim.openNear(p.x + s * ahead + c * side, p.z + c * ahead - s * side); G.corpse(q.x, q.z, quiet); };
  const nearest = () => G.near(p.x, p.z, 30);
  switch (a) {
    case 'kill': case 'quiet': for (let i = 0, n = Math.min(30, b ?? 1); i < n; i++) lay(3 + (i / 3 | 0) * 1.1, (i % 3 - 1) * 1.1, a === 'quiet'); break;
    case 'pile': for (let i = 0; i < 6; i++) lay(3 + (i % 2) * 0.5, (i % 3 - 1) * 0.4); break;
    case 'haul': { G.release(p); const q = nearest(); if (!q) break; q.x = p.x; q.z = p.z; G.grab(p, q); break; } // straight to your feet
    case 'burn': { const q = nearest(); if (q) G.light(q); break; }
    case 'wash': G.wash(); break;
    case 'clear': G.clear(); break;
    case 'age': G.age(Math.max(0, b ?? 60), false); break;
    case 'sniff': for (let i = 0, n = Math.min(30, b ?? 6); i < n; i++) { const q = sim.findSpot(p.x, p.z, 18, 28); if (q) spawnZombie(sim, 'walker', q.x, q.z, false); } break;
    case 'why': G.tell(p.id, WHYS[asked++ % WHYS.length], p.x + s * 12, p.z + c * 12, true); break;
  }
}

/** The vehicle buttons. False for one it doesn't know. */
function garage(sim: Sim, p: Player, a: string) {
  const G = sim.garage, say = (text: string) => sim.emit({ t: 'msg', p: p.id, text }), at = { x: p.x + Math.sin(p.yaw) * 6, z: p.z + Math.cos(p.yaw) * 6 };
  if (a === 'good' || a === 'broken' || a === 'dead') { // one from somewhere far off, so that the street here stays as it is
    if (level(p.x)) { say('Go down to the street first'); return true; } const c = sim.cars.filter(q => !q.m && !G.gone(q) && !G.known.has(q.id)).sort((x, y) => Math.hypot(y.x - p.x, y.z - p.z) - Math.hypot(x.x - p.x, x.z - p.z))[0]; if (!c) { say('No cars left'); return true; }
    let best = { x: at.x, z: at.z, yaw: 0 }, most = -1; for (let i = 0; i < 48; i++) { // the clearest place close by
      const t = i / 16 * 6.283, d = 3.2 + (i >> 4) * 2, x = flat(p.x) + Math.sin(t) * d, z = p.z + Math.cos(t) * d; if (!sim.indoors(x, z)) for (const yaw of [0, Math.PI / 2]) { let n = 0; for (let u = -1; u <= 1; u += 0.5) for (let v = -2.5; v <= 7; v += 0.5) if (sim.nav.isOpen(x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw))) n += v < 2.6 ? 4 : 1; if (n > most) { most = n; best = { x, z, yaw }; } }
    }
    if (most < 220 || sim.indoors(best.x, best.z)) { say('No room for a car here. Go out to the street'); return true; } G.bring(c, best.x, best.z, best.yaw); G.mend(c, a); return true;
  }
  if (a === 'parts') { for (const [id, n] of [['battery', 1], ['tire', 1], ['tire', 1], ['fuel', 2], ['scrap', 12], ['plate', 4]] as const) stash(p.inv, makeItem(id, n)); return true; }
  if (a === 'flank') { const c = sim.cars[p.car], m = c?.m ?? c, yaw = m?.yaw ?? p.yaw, s = c ? Math.sign(SEATS[p.seat][0]) : 1; for (let i = 0; i < 6; i++) { const q = spot({ x: p.x, z: p.z, yaw }, s * (9 + i % 2 * 2), (i - 2.5) * 2); spawnZombie(sim, 'walker', q.x, q.z, false); } return true; }
  if (a === 'crowd') { const m = sim.cars[p.car]?.m, yaw = m?.yaw ?? p.yaw; for (let i = 0; i < 15; i++) spawnZombie(sim, 'walker', p.x + Math.sin(yaw) * (22 + i * 1.6) + Math.cos(yaw) * (i % 4 - 1.5), p.z + Math.cos(yaw) * (22 + i * 1.6) - Math.sin(yaw) * (i % 4 - 1.5), false); return true; }
  if (!['in', 'fix', 'pop', 'fill', 'empty', 'glass', 'hurt', 'plates', 'friend'].includes(a)) return false;
  const c = sim.cars[p.car] ?? G.near(p.x, p.z, 40, q => a !== 'in' || !q.dead); if (!c) { say('No car near here'); return true; } const tank = G.tank(c);
  switch (a) {
    case 'in': { if (p.car >= 0) break; if (G.fault(c)) G.mend(c, 'good'); sim.teleport(p, c.x, c.z); const no = G.enter(p, c); if (no) say(no); break; }
    case 'fix': G.mend(c, 'good'); break;
    case 'pop': { const i = c.tires.findIndex(t => t === 2); if (i >= 0) G.pop(c, i); else say('No good tires left'); break; }
    case 'fill': tank.left = CAR.tank; c.burnt = 0; sim.tapped.add(tank.id); break;
    case 'empty': tank.left = 0; c.burnt = 0; sim.tapped.add(tank.id); break;
    case 'glass': c.glass = 0; sim.emit({ t: 'glass', x: c.x, y: 1.1, z: c.z, axis: 'x', len: 1.4, dx: 0, dz: 0 }); break;
    case 'hurt': G.hurt(c, 25, true); break;
    case 'plates': c.plates = CAR.plates; break;
    case 'friend': { const l = [...sim.players.values()].filter(o => o !== p && o.alive && !o.down), q = l.find(o => o.car < 0) ?? l[0]; if (!q) say('Add a test friend first, under Injuries and friends'); else if (q.car >= 0) G.leave(q); else if (!c.m) say('Get in first'); else { const no = G.enter(q, c); if (no) say(no); } }
  }
  G.changed(c); return true;
}
