// Testing shortcuts. They run inside the simulation; in co-op the server only takes them from the host.
import { weapon, type GunId, type ZType } from './config.ts';
import { gunItem, makeGun, makeItem, stash, type ItemId } from './items.ts';
import { pickUp, type Player } from './player.ts';
import type { Sim } from './sim.ts';
import { damageZombie, spawnZombie } from './zombies.ts';
import { Vector3 } from 'three';

export type DevOp = 'dusk' | 'dawn' | 'addTime' | 'setDay' | 'horde' | 'spawn' | 'killAll' | 'item' | 'gun' | 'kit' | 'god' | 'ammo' | 'clock' | 'heal' | 'reveal' | 'tp' | 'drop';

export function devCommand(sim: Sim, p: Player, op: DevOp, a?: string | number, b?: number) {
  const n = Number(a ?? 1);
  switch (op) {
    case 'dusk': if (sim.phase === 'night') sim.startDay(); sim.phaseT = Math.min(sim.phaseT, 3); break;
    case 'dawn': if (sim.phase === 'day') sim.startNight(); for (const z of [...sim.zombies]) if (z.horde) sim.removeZombie(z); sim.startDay(); break;
    case 'addTime': sim.phaseT = Math.max(0.5, sim.phaseT - n); break;
    case 'setDay': sim.day = Math.max(1, Math.round(n)); sim.phaseT = Math.min(sim.phaseT, sim.phaseLen); break;
    case 'horde': for (const z of [...sim.zombies]) if (z.horde) sim.removeZombie(z); sim.startNight(); break;
    case 'spawn': for (let i = 0; i < (b ?? 1); i++) { const s = sim.findSpot(p.x, p.z, 10, 20); if (s) spawnZombie(sim, a as ZType, s.x, s.z, true); } break;
    case 'killAll': for (const z of [...sim.zombies]) damageZombie(sim, z, 0, 9999, new Vector3(0, 0.3, 0), 60, false); sim.toSpawn = []; break;
    case 'item': for (let i = 0; i < (b ?? 1); i++) { const it = makeItem(a as ItemId); if ((it.id.startsWith('pack') && !p.pack) || (it.id.startsWith('vest') && !p.vest)) pickUp(sim, p, it); else stash(p.inv, it); } break;
    case 'gun': {
      const g = makeGun(a as GunId), s = g.def.side ? 2 : !p.guns[0] ? 0 : !p.guns[1] ? 1 : p.cur < 2 ? p.cur : 0, old = p.guns[s];
      if (old && old.def.id !== g.def.id) sim.dropItem(gunItem(old), p.x, p.z);
      p.guns[s] = g; p.cur = s; p.reload = null; p.pump = 0;
      const am = weapon(a as GunId).ammo; for (let i = 0; i < 3; i++) stash(p.inv, makeItem(am, am === 'shells' || am === 'r308' ? 8 : 1));
      break;
    }
    case 'kit':
      p.pack = makeItem('pack3'); p.vest = makeItem('vest2');
      p.guns = [makeGun('carbine'), makeGun('shotgun'), makeGun('pistol')]; p.cur = 0; p.reload = null;
      p.inv = []; for (const [id, k] of [['rifleMag', 5], ['pistolMag', 8]] as [ItemId, number][]) for (let i = 0; i < k; i++) p.inv.push(makeItem(id));
      p.inv.push(makeItem('shells', 25), makeItem('bandage', 5), makeItem('medkit'), makeItem('frag', 3), makeItem('plank', 10), makeItem('plank', 10));
      for (const [id, k] of [['nails', 60], ['scrap', 15], ['cloth', 12], ['fuel', 3], ['flood', 4], ['generator', 1]] as [ItemId, number][]) p.inv.push(makeItem(id, k)); break;
    case 'god': sim.dev.god = !sim.dev.god; break;
    case 'ammo': sim.dev.ammo = !sim.dev.ammo; break;
    case 'clock': sim.dev.clock = n; break;
    case 'heal': p.down = 0; p.stumble = p.fallen = 0; p.hp = 100; p.bleed = 0; p.stamina = 100; break;
    case 'reveal': sim.seen.fill(1); for (const q of sim.map.pois) q.known = true; sim.emit({ t: 'reveal' }); break;
    case 'tp': sim.teleport(p, n, b ?? 0); break;
    case 'drop': sim.drop = null; sim.callDrop(); break;
  }
}
