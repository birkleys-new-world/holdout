// Full-screen and side panels: pack and containers, the map, and the dev tools. They only read state and send commands.
import { flat } from '../sim/levels.ts';
import { up } from './storeys.ts';
import type { Camera } from 'three';
import { type AttId } from '../sim/config.ts';
import { benchAt, BUILDS, isPlaceable, type PlaceKind } from '../sim/builds.ts';
import { countOf, ITEMS, type ItemId } from '../sim/items.ts';
import type { Cmd, Player } from '../sim/player.ts';
import type { Sim } from '../sim/sim.ts';
import type { CarJob } from '../sim/cars.ts';
import { lootPage, packInfo, packPage, type Over, type PackView } from './pack.ts';
import { DevPanel } from './devpanel.ts';
import { MapView } from './map.ts';
import { settings } from '../settings.ts';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** Things you can put up, in the order N goes through them. */
export const placeables = (p: Player) => (Object.keys(BUILDS) as PlaceKind[]).filter(k => countOf(p.inv, k));

export class Panels {
  /** What the player is about to put up. */
  placing: PlaceKind | null = null;
  queue: Cmd[] = []; pack = false; map = false; dev = false; sheet: MapView;
  private cache = ''; private sim: Sim; private shown = false;
  /** ping: point out what the mouse is on. */
  constructor(sim: Sim, ping: () => void) {
    this.sim = sim;
    const pack = $('pack');
    pack.addEventListener('pointerover', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); this.hover = b ? { ...b.dataset } : null; });
    pack.addEventListener('pointerleave', () => { this.hover = null; });
    pack.addEventListener('pointerdown', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (!b) return;
      e.preventDefault(); const uid = Number(b.dataset.uid), slot = Number(b.dataset.slot), a = b.dataset.act!, right = e.button === 2;
      if (a === 'tab') { this.view.tab = b.dataset.id as PackView['tab']; this.view.make = false; } else if (a === 'make') this.view.make = !this.view.make;
      else if (a === 'group') this.view.group = b.dataset.id as PackView['group'];
      else if (a === 'stash') { this.queue.push({ c: 'stashAll' }); this.stowed(); }
      else if (a === 'kit') { const op = b.dataset.op as 'save' | 'wear' | 'clear'; this.queue.push({ c: 'kit', op, n: slot }); if (op === 'wear') this.stowed(); }
      else if (a === 'fit') this.queue.push({ c: 'use', uid, slot });
      else if (a === 'clean') this.queue.push({ c: 'clean', slot }); else if (a === 'repack') this.queue.push({ c: 'repack' });
      else if (a === 'car') this.queue.push({ c: 'car', job: b.dataset.job as CarJob, n: Number(b.dataset.n) });
      else if (a === 'craft') this.queue.push({ c: 'craft', id: b.dataset.id as ItemId });
      else if (a === 'mine' && !right && !this.open && isPlaceable(b.dataset.id as ItemId)) { this.placing = b.dataset.id as PlaceKind; this.closeAll(); }
      else if (a === 'take') this.queue.push({ c: 'take', uid }); else if (a === 'all') this.queue.push({ c: 'takeAll' });
      else if (a === 'mine') this.queue.push(right ? { c: 'drop', uid } : { c: this.open && !e.shiftKey ? 'put' : 'use', uid });
      else if (a === 'part') this.queue.push({ c: 'strip', slot, a: b.dataset.id as AttId });
      else if (a === 'gun') this.queue.push({ c: right ? 'dropGun' : 'stowGun', slot }); else if (a === 'vest' || a === 'pack' || a === 'melee') this.queue.push({ c: 'takeOff', what: a });
    });
    this.sheet = new MapView(sim, c => this.queue.push(c), ping);
    this.tools = new DevPanel(sim, c => this.queue.push(c));
  }
  private open = false; private view: PackView = { tab: 'all', make: false }; private at = ''; private info = ''; private hover: Over | null = null; private loot = '';
  /** Called when things are put away from the screen, for the sound of it. */
  stowed: () => void = () => {};
  /** Keys changed: write the pages again. */
  fresh() { this.cache = this.info = ''; this.tools.draw(); }
  private tools: DevPanel;
  /** True while the mouse belongs to a panel instead of the gun. */
  get busy() { return this.shown || this.map; }
  closeAll() { if (this.map && this.sheet.close()) return true; const any = this.shown || this.map || this.dev; if (this.shown) this.queue.push({ c: 'close' }); this.pack = this.map = this.dev = false; return any; }
  togglePack(p: Player) { if (p.open >= 0) { this.queue.push({ c: 'close' }); this.pack = false; } else this.pack = !this.pack; this.map = false; }

  update(p: Player, dt: number) {
    const { sim } = this;
    this.open = p.open >= 0; this.shown = (this.pack || this.open) && p.alive; if (this.open) this.map = false; this.sheet.dev = this.dev;
    $('pack').classList.toggle('show', this.shown); $('mapwrap').classList.toggle('show', this.map); $('devpanel').classList.toggle('show', this.dev); document.body.classList.toggle('mouse', this.busy || this.dev);
    document.body.classList.toggle('packed', this.shown); if (!this.shown) { this.at = ''; this.hover = null; }
    if (this.shown) {
      // At a workbench you come to build; its store is in the window beside it.
      const box = this.open ? sim.containers[p.open] : null, key = `${p.open}`; if (key !== this.at) { this.at = key; this.view.make = box ? box.kind === 'bench' : !!benchAt(sim, p); }
      // Rewriting a list would lose how far down it was scrolled.
      const put = (id: string, html: string) => { const l = $(id).querySelectorAll('.scroll'), top = [...l].map(x => x.scrollTop); $(id).innerHTML = settings.tags(html); $(id).querySelectorAll('.scroll').forEach((x, i) => { x.scrollTop = top[i] ?? 0; }); };
      const html = packPage(sim, p, this.view), loot = lootPage(sim, p);
      if (html !== this.cache) put('packmain', this.cache = html); if (loot !== this.loot) put('loot', this.loot = loot); $('loot').classList.toggle('show', !!loot); $('loot').classList.toggle('wide', loot.includes('class="two'));
      const bar = $('loot').querySelector<HTMLElement>('.cb u'); if (bar) bar.style.width = p.action?.kind === 'car' ? `${Math.min(100, p.action.t / p.action.dur * 100)}%` : '0';
      const info = packInfo(sim, p, this.hover); if (info !== this.info) $('packinfo').innerHTML = settings.tags(this.info = info);
    }
    if (this.dev) this.tools.update();
    this.sheet.update(p, this.map, dt);
  }

  /** Keep the loot window beside the box being searched: on the side away from you when there is room, and clear of the inventory. */
  placeLoot(p: Player, cam: Camera) {
    const box = this.shown && this.open ? this.sim.containers[p.open] : null, c = box && (this.sim.garage.carOf(box.id) ?? box); if (!c) return;
    const el = $('loot'), at = (x: number, z: number) => { const v = cam.position.clone().set(flat(x), 0.7 + up(x, z), z).project(cam); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; };
    const m = at(c.x, c.z), gap = Math.abs(at(c.x + 0.6, c.z).x - m.x) + 14, w = el.offsetWidth, h = el.offsetHeight, inv = $('packmain').getBoundingClientRect();
    let right = m.x >= at(p.x, p.z).x - 4; if (right && m.x + gap + w > innerWidth - 8) right = false; if (!right && m.x - gap - w < 8) right = true;
    const x = right ? m.x + gap : m.x - gap - w; let y = m.y - h / 2; if (x + w > inv.left - 6) y = Math.min(y, inv.top - h - 6); y = Math.max(8, Math.min(y, innerHeight - h - 8));
    el.classList.toggle('flip', !right); el.style.left = `${Math.round(x)}px`; el.style.top = `${Math.round(y)}px`; el.style.setProperty('--tip', `${Math.round(Math.max(10, Math.min(h - 22, m.y - y - 6)))}px`);
  }
}
