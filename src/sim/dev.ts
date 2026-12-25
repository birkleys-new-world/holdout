// Testing shortcuts. They run inside the simulation; in co-op the server only takes them from the host.
import { tileOf } from './tiles.ts';
import { MARKS, type MarkKind } from './atlas.ts';
import { weapon, type AttId, type GunId, type ZType } from './config.ts';
import { MELEE, magCap, fit, gunItem, isAtt, makeGun, unfit, ITEMS, makeItem, stash, type ItemId } from './items.ts';
import { gunOf, pickUp, type Player } from './player.ts';
import type { Sim } from './sim.ts';
import { POWER } from './builds.ts';
import { FIRE } from './fire.ts';
import { canCarry, hold, legsBroken, letGo } from './carry.ts';
import { unhurt, WOUNDS } from './injuries.ts';
import { canJam, JAM } from './upkeep.ts';
import { SPECIALS, specialOf } from './nights.ts';
import { openNotes } from './story.ts';
import { damageZombie, spawnZombie } from './zombies.ts';
import { Vector3 } from 'three';
import { flat, level, OFF } from './levels.ts';
import { cellX, cellZ } from './structures.ts';

export type DevOp = 'map' | 'stamina' | 'melee' | 'bench' | 'floor' | 'car' | 'boom' | 'fire' | 'molotovs' | 'ignite' | 'douse' | 'stuff' | 'wheel' | 'upmags' | 'jam' | 'dirt' | 'mags' | 'friend' | 'injure' | 'bleed' | 'meds' | 'fit' | 'dusk' | 'dawn' | 'addTime' | 'setDay' | 'horde' | 'spawn' | 'killAll' | 'item' | 'gun' | 'kit' | 'god' | 'ammo' | 'clock' | 'heal' | 'reveal' | 'tp' | 'drop' | 'speed' | 'build' | 'weight' | 'ghost' | 'special' | 'calm' | 'supplies' | 'fuel' | 'page';

export function devCommand(sim: Sim, p: Player, op: DevOp, a?: string | number, b?: number) {
  const n = Number(a ?? 1);
  switch (op) {
    case 'dusk': if (sim.phase === 'night') sim.startDay(); sim.phaseT = Math.min(sim.phaseT, 3); break;
    case 'dawn': if (sim.phase === 'day') sim.startNight(); for (const z of [...sim.zombies]) if (z.horde) sim.removeZombie(z); sim.startDay(); break;
    case 'addTime': sim.phaseT = Math.max(0.5, sim.phaseT - n); break;
    case 'setDay': sim.day = Math.max(1, Math.round(n)); sim.phaseT = Math.min(sim.phaseT, sim.phaseLen); if (sim.phase === 'day') { sim.special = specialOf(sim.seed, sim.day); sim.told = false; } break;
    case 'horde': for (const z of [...sim.zombies]) if (z.horde) sim.removeZombie(z); sim.startNight(); break;
    case 'spawn': for (let i = 0; i < (b ?? 1); i++) { const s = sim.findSpot(p.x, p.z, 10, 20); if (s) spawnZombie(sim, a as ZType, s.x, s.z, true); } break;
    case 'killAll': for (const z of [...sim.zombies]) damageZombie(sim, z, 0, 9999, new Vector3(0, 0.3, 0), 60, false); sim.toSpawn = []; break;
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
    case 'ghost': sim.dev.ghost = !sim.dev.ghost; for (const z of sim.zombies) if (!z.horde) { z.aware = false; z.sus = 0; } break;
    case 'special': { // pick tonight's special night; after dark it starts the night over as that
      const k = SPECIALS.find(s => s === a) ?? null;
      if (sim.phase === 'night') { sim.special = k; devCommand(sim, p, 'horde'); } else sim.forecast(k); break;
    }
    case 'calm': for (let i = 0; i < (b ?? 1); i++) { const s = sim.findSpot(p.x, p.z, 8, 16); if (s) spawnZombie(sim, a as ZType, s.x, s.z, false); } break;
    case 'fuel': for (const g of sim.builds.list.values()) if (g.kind === 'generator') { g.fuel = POWER.tank; sim.builds.moved.set(g.id, g); } break;
    case 'page': { const t = openNotes(sim).sort((x, y) => Math.hypot(x.x - p.x, x.z - p.z) - Math.hypot(y.x - p.x, y.z - p.z))[0]; if (t) { const s = sim.openNear(t.x, t.z); sim.teleport(p, s.x, s.z); } break; }
    case 'god': sim.dev.god = !sim.dev.god; break;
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
      if (a === 'helper') { if (!legsBroken(p)) p.wLegL = 85; if (canCarry(q, p)) hold(sim, q, p); }
      break;
    }
    case 'jam': case 'dirt': { // the gun in hand
      const g = gunOf(p); if (!canJam(g)) { sim.emit({ t: 'msg', p: p.id, text: `The ${g.def.name} can’t jam` }); break; }
      if (op === 'dirt') g.dirt = Math.max(0, Math.min(100, n)); else { p.reload = null; if (!g.chamber) g.chamber = true; g.jam = a === 'double' && g.def.feed === 'mag' ? JAM.double : a === 'dud' ? JAM.hidden : JAM.stuck; } break;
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
    case 'car': { // 'go' and 'pump' take you to one with fuel in it; 'blow' and 'burn' see to the nearest within 40 m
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
    case 'boom': { const x = p.x + Math.sin(p.yaw) * 9, z = p.z + Math.cos(p.yaw) * 9; sim.explode(x, 0.3, z, a === 'fuel' ? 9 : 6.5, 300, p.id, a === 'fuel'); break; } // 9 m ahead
    case 'molotovs': stash(p.inv, makeItem('molotov', 3)); stash(p.inv, makeItem('molotov', 3)); break;
    case 'ignite': if (a === 'me') p.fire = FIRE.clothes; else for (const z of sim.zombies) if (Math.hypot(z.x - p.x, z.z - p.z) < 25) sim.fire.ignite(z, p.id); break;
    case 'douse': sim.fire.douse(); break;
    case 'bleed': p.bleed = p.bleed ? 0 : 1; break;
    case 'meds': for (const [id, k] of [['bandage', 5], ['splint', 3], ['pills', 4], ['medkit', 1]] as [ItemId, number][]) p.inv.push(makeItem(id, k)); break;
    case 'map': { // the squad's map: a paper map, a sign, searched buildings, markers, more land, or a blank sheet
      const A = sim.atlas, B = sim.map.buildings, off = (b: typeof B[number]) => Math.hypot((b.x0 + b.x1) / 2 - flat(p.x), (b.z0 + b.z1) / 2 - p.z);
      if (a === 'paper') { if (!A.paper(flat(p.x), p.z)) sim.emit({ t: 'msg', p: p.id, text: 'You have paper maps of everything around here' }); }
      else if (a === 'sign') { const s = A.signs.filter(s => s.places.some(q => !A.hints.has(q) && !sim.map.pois[q].known)).sort((x, y) => Math.hypot(x.x - flat(p.x), x.z - p.z) - Math.hypot(y.x - flat(p.x), y.z - p.z))[0]; if (s) { const q = sim.openNear(s.x, s.z + 1.5); sim.teleport(p, q.x, q.z); } else sim.emit({ t: 'msg', p: p.id, text: 'You have read every sign around here' }); }
      else if (a === 'search') { const l = B.map((_, i) => i).filter(i => !A.hasX(i)).sort((x, y) => off(B[x]) - off(B[y])).slice(0, b ?? 1); for (const i of l) { for (const id of A.boxesIn(i)) { sim.containers[id].searched = true; sim.touched.add(id); } A.cross(i, true); } }
      else if (a === 'marks') { const l = Object.keys(MARKS) as MarkKind[]; l.forEach((k, i) => { const w = i / l.length * 6.28, r = 25 + i * 14; A.mark(p.id, 0, k, i % 2 ? '' : `Test ${MARKS[k].toLowerCase()}`.slice(0, 20), flat(p.x) + Math.sin(w) * r, p.z + Math.cos(w) * r); }); }
      else if (a === 'far') { if (sim.headless) { sim.emit({ t: 'msg', p: p.id, text: 'Only when playing alone' }); break; } for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const u = tileOf(flat(p.x)) + i, v = tileOf(p.z) + j; if (!sim.pages.has(u, v)) sim.addTile(u, v); } sim.revealAll(); }
      else if (a === 'blank') { sim.forgetMap(); A.forget(); sim.emit({ t: 'reveal', off: true }); }
      break;
    }
    case 'reveal': sim.revealAll(); sim.emit({ t: 'reveal' }); break;
    case 'tp': sim.teleport(p, n, b ?? 0); break;
    case 'drop': sim.drop = null; sim.callDrop(); break;
  }
}
