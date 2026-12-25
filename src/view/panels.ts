// Full-screen and side panels: pack and containers, the map, and the dev tools. They only read state and send commands.
import { flat } from '../sim/levels.ts';
import { up } from './storeys.ts';
import type { Camera } from 'three';
import { GRID, WEAPONS, type AttId } from '../sim/config.ts';
import { benchAt, isPlaceable, type PlaceKind } from '../sim/builds.ts';
import { countOf, ITEMS, type ItemId } from '../sim/items.ts';
import type { Cmd, Player } from '../sim/player.ts';
import { SEEN, type Sim } from '../sim/sim.ts';
import { TILE, tileKey, tileOf } from '../sim/tiles.ts';
import { lost } from '../sim/rescue.ts';
import { lootPage, packInfo, packPage, type Over, type PackView } from './pack.ts';
import { TEAM } from './team.ts';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** Things you can put up, in the order N goes through them. */
export const placeables = (p: Player) => (['benchkit', 'sandbag', 'wire', 'spikes', 'cans', 'generator', 'flood'] as PlaceKind[]).filter(k => countOf(p.inv, k));

export class Panels {
  /** What the player is about to put up. */
  placing: PlaceKind | null = null;
  queue: Cmd[] = []; pack = false; map = false; dev = false; /** Where the mouse is on the open map, for pings. */ over: { x: number; z: number } | null = null; marks: { p: number; x: number; z: number; kind: string; t: number }[] = []; marker: { x: number; z: number } | null = null;
  private cache = ''; private base: HTMLCanvasElement | null = null; private baseAt = NaN; private fog = document.createElement('canvas'); private sim: Sim; private shown = false; private mapT = 0;
  constructor(sim: Sim) {
    this.sim = sim; this.fog.width = this.fog.height = SEEN;
    const pack = $('pack');
    pack.addEventListener('pointerover', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); this.hover = b ? { ...b.dataset } : null; });
    pack.addEventListener('pointerleave', () => { this.hover = null; });
    pack.addEventListener('pointerdown', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (!b) return;
      e.preventDefault(); const uid = Number(b.dataset.uid), slot = Number(b.dataset.slot), a = b.dataset.act!, right = e.button === 2;
      if (a === 'tab') { this.view.tab = b.dataset.id as PackView['tab']; this.view.make = false; } else if (a === 'make') this.view.make = !this.view.make;
      else if (a === 'fit') this.queue.push({ c: 'use', uid, slot });
      else if (a === 'clean') this.queue.push({ c: 'clean', slot }); else if (a === 'repack') this.queue.push({ c: 'repack' });
      else if (a === 'craft') this.queue.push({ c: 'craft', id: b.dataset.id as ItemId });
      else if (a === 'mine' && !right && !this.open && isPlaceable(b.dataset.id as ItemId)) { this.placing = b.dataset.id as PlaceKind; this.closeAll(); }
      else if (a === 'take') this.queue.push({ c: 'take', uid }); else if (a === 'all') this.queue.push({ c: 'takeAll' });
      else if (a === 'mine') this.queue.push(right ? { c: 'drop', uid } : { c: this.open && !e.shiftKey ? 'put' : 'use', uid });
      else if (a === 'part') this.queue.push({ c: 'strip', slot, a: b.dataset.id as AttId });
      else if (a === 'gun') this.queue.push({ c: right ? 'dropGun' : 'stowGun', slot }); else if (a === 'vest' || a === 'pack' || a === 'melee') this.queue.push({ c: 'takeOff', what: a });
    });
    $('devpanel').addEventListener('pointerdown', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-op]'); if (!b) return;
      e.preventDefault(); const v = b.dataset.a; this.queue.push({ c: 'dev', op: b.dataset.op as any, a: v === undefined ? undefined : isNaN(+v) ? v : +v, b: b.dataset.b ? +b.dataset.b : undefined });
    });
    ($('tp') as HTMLSelectElement).addEventListener('change', e => { const s = e.target as HTMLSelectElement, p = sim.map.pois[+s.value]; if (p) this.queue.push({ c: 'dev', op: 'tp', a: p.x, b: p.z }); s.value = ''; s.blur(); });
    $('mapcv').addEventListener('pointerdown', e => {
      if (e.button === 1) return; // the middle button pings
      const r = (e.target as HTMLElement).getBoundingClientRect(), x = ((e.clientX - r.left) / r.width - 0.5) * 512, z = ((e.clientY - r.top) / r.height - 0.5) * 512;
      if (e.shiftKey && this.dev) { this.queue.push({ c: 'dev', op: 'tp', a: x, b: z }); return; }
      this.marker = e.button === 2 || (this.marker && Math.hypot(this.marker.x - x, this.marker.z - z) < 9) ? null : { x, z };
    });
    $('mapcv').addEventListener('pointermove', e => { const r = (e.target as HTMLElement).getBoundingClientRect(); this.over = { x: ((e.clientX - r.left) / r.width - 0.5) * 512, z: ((e.clientY - r.top) / r.height - 0.5) * 512 }; });
    $('devguns').innerHTML = WEAPONS.map(w => `<button data-op="gun" data-a="${w.id}">${w.name}</button>`).join('');
    $('devitems').innerHTML = (Object.keys(ITEMS) as ItemId[]).filter(i => i !== 'gun').map(i => `<button data-op="item" data-a="${i}" data-b="${ITEMS[i].stack > 1 ? 5 : 1}">${ITEMS[i].name}${ITEMS[i].stack > 1 ? ' ×5' : ''}</button>`).join('');
    $('tp').innerHTML = '<option value="">Teleport to…</option>' + sim.map.pois.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    $('seedno').textContent = String(sim.map.seed);
  }
  private open = false; private view: PackView = { tab: 'all', make: false }; private at = ''; private info = ''; private hover: Over | null = null; private loot = '';
  /** True while the mouse belongs to a panel instead of the gun. */
  get busy() { return this.shown || this.map; }
  closeAll() { const any = this.shown || this.map || this.dev; if (this.shown) this.queue.push({ c: 'close' }); this.pack = this.map = this.dev = false; return any; }
  togglePack(p: Player) { if (p.open >= 0) { this.queue.push({ c: 'close' }); this.pack = false; } else this.pack = !this.pack; this.map = false; }

  update(p: Player, dt: number) {
    const { sim } = this;
    this.open = p.open >= 0; this.shown = (this.pack || this.open) && p.alive; if (this.open) this.map = false;
    $('pack').classList.toggle('show', this.shown); $('mapwrap').classList.toggle('show', this.map); $('devpanel').classList.toggle('show', this.dev); document.body.classList.toggle('mouse', this.busy || this.dev);
    document.body.classList.toggle('packed', this.shown); if (!this.shown) { this.at = ''; this.hover = null; }
    if (this.shown) {
      // At a workbench you come to build; its store is in the window beside it.
      const box = this.open ? sim.containers[p.open] : null, key = `${p.open}`; if (key !== this.at) { this.at = key; this.view.make = box ? box.kind === 'bench' : !!benchAt(sim, p); }
      // Rewriting a list would lose how far down it was scrolled.
      const put = (id: string, html: string) => { const l = $(id).querySelectorAll('.scroll'), top = [...l].map(x => x.scrollTop); $(id).innerHTML = html; $(id).querySelectorAll('.scroll').forEach((x, i) => { x.scrollTop = top[i] ?? 0; }); };
      const html = packPage(sim, p, this.view), loot = lootPage(sim, p);
      if (html !== this.cache) put('packmain', this.cache = html); if (loot !== this.loot) put('loot', this.loot = loot); $('loot').classList.toggle('show', !!loot);
      const info = packInfo(sim, p, this.hover); if (info !== this.info) $('packinfo').innerHTML = this.info = info;
    }
    if (this.dev) { $('god').classList.toggle('on', sim.dev.god); $('inf').classList.toggle('on', sim.dev.ammo); document.querySelectorAll<HTMLElement>('[data-op=clock]').forEach(b => b.classList.toggle('on', +b.dataset.a! === sim.dev.clock)); $('weight').classList.toggle('on', sim.dev.weight); $('ghost').classList.toggle('on', sim.dev.ghost); for (const k of ['speed', 'build'] as const) document.querySelectorAll<HTMLElement>(`[data-op=${k}]`).forEach(b => b.classList.toggle('on', +b.dataset.a! === sim.dev[k])); document.querySelectorAll<HTMLElement>('[data-op=special]').forEach(b => b.classList.toggle('on', b.dataset.a === (sim.special ?? 'none') && (sim.told || !!sim.special))); $('devday').textContent = String(sim.day); $('dminus').dataset.a = String(sim.day - 1); $('dplus').dataset.a = String(sim.day + 1); }
    if (this.map && (this.mapT -= dt) <= 0) { this.mapT = 0.1; this.drawMap(p); }
  }

  /** Keep the loot window beside the box being searched: on the side away from you when there is room, and clear of the inventory. */
  placeLoot(p: Player, cam: Camera) {
    const c = this.shown && this.open ? this.sim.containers[p.open] : null; if (!c) return;
    const el = $('loot'), at = (x: number, z: number) => { const v = cam.position.clone().set(flat(x), 0.7 + up(x, z), z).project(cam); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; };
    const m = at(c.x, c.z), gap = Math.abs(at(c.x + 0.6, c.z).x - m.x) + 14, w = el.offsetWidth, h = el.offsetHeight, inv = $('packmain').getBoundingClientRect();
    let right = m.x >= at(p.x, p.z).x - 4; if (right && m.x + gap + w > innerWidth - 8) right = false; if (!right && m.x - gap - w < 8) right = true;
    const x = right ? m.x + gap : m.x - gap - w; let y = m.y - h / 2; if (x + w > inv.left - 6) y = Math.min(y, inv.top - h - 6); y = Math.max(8, Math.min(y, innerHeight - h - 8));
    el.classList.toggle('flip', !right); el.style.left = `${Math.round(x)}px`; el.style.top = `${Math.round(y)}px`; el.style.setProperty('--tip', `${Math.round(Math.max(10, Math.min(h - 22, m.y - y - 6)))}px`);
  }
  /** The map of one tile: the one you are standing in. */
  private paintBase(ti: number, tj: number) {
    const c = document.createElement('canvas'); c.width = c.height = GRID; const g = c.getContext('2d')!, im = g.createImageData(GRID, GRID), G = this.sim.pages.pages.get(tileKey(ti, tj))!;
    const C = [[86, 92, 66], [176, 168, 146], [132, 114, 84], [138, 136, 126], 0, 0, 0, [58, 68, 46], [120, 104, 66], [104, 102, 74], [58, 70, 52], [52, 74, 92], [140, 136, 124]] as (number[] | 0)[];
    for (let i = 0; i < G.length; i++) { const q = C[G[i]] || [60, 56, 48], n = (((i * 2654435761) >>> 16) & 7) - 3; im.data[i * 4] = q[0] + n; im.data[i * 4 + 1] = q[1] + n; im.data[i * 4 + 2] = q[2] + n; im.data[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0); g.setTransform(2, 0, 0, 2, GRID / 2 - ti * TILE * 2, GRID / 2 - tj * TILE * 2);
    g.fillStyle = 'rgba(36,44,28,.5)'; for (const t of this.sim.map.trees) { g.beginPath(); g.arc(t.x, t.z, 1.5 * t.s, 0, 6.29); g.fill(); }
    for (const b of this.sim.map.buildings) { g.fillStyle = { police: '#39536b', clinic: '#9c4238', store: '#8a6a34', barracks: '#4d5434' }[b.kind as string] ?? '#40392f'; g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0); g.strokeStyle = 'rgba(20,18,14,.8)'; g.lineWidth = 0.5; g.strokeRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0); }
    return c;
  }
  private drawMap(p: Player) {
    const cv = $('mapcv') as HTMLCanvasElement, S = Math.round(cv.clientWidth * Math.min(devicePixelRatio, 2)), g = cv.getContext('2d')!, { sim } = this;
    if (cv.width !== S) cv.width = cv.height = S;
    const ti = tileOf(flat(p.x)), tj = tileOf(p.z); if (!sim.pages.has(ti, tj)) return;
    if (this.baseAt !== tileKey(ti, tj) || !this.base) { this.base = this.paintBase(ti, tj); this.baseAt = tileKey(ti, tj); }
    const f = this.fog.getContext('2d')!, im = f.createImageData(SEEN, SEEN); const fog = sim.fog.get(tileKey(ti, tj)); for (let i = 0; i < SEEN * SEEN; i++) im.data[i * 4 + 3] = fog?.[i] ? 255 : 0; f.putImageData(im, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, S, S); g.imageSmoothingEnabled = true; g.filter = `blur(${S / 160}px)`; g.drawImage(this.fog, 0, 0, S, S); g.filter = 'none';
    g.globalCompositeOperation = 'source-in'; g.drawImage(this.base, 0, 0, S, S); g.globalCompositeOperation = 'source-over';
    const k = S / 512, X = (v: number) => (flat(v) + 256) * k;
    g.setTransform(1, 0, 0, 1, -ti * TILE * k, -tj * TILE * k); // X() maps tile 0; shift the canvas to the tile shown
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const label = (t: string, x: number, z: number, size: number, col: string) => { g.font = `600 ${size * S / 800}px Bahnschrift, "Roboto Condensed", sans-serif`; g.lineWidth = 4 * S / 800; g.strokeStyle = 'rgba(16,17,13,.85)'; g.strokeText(t, X(x), X(z)); g.fillStyle = col; g.fillText(t, X(x), X(z)); };
    for (const q of sim.map.pois) {
      if (q.known) label(q.name, q.x, q.z - (q.kind === 'town' ? 62 : q.r * 0.55 + 5), q.kind === 'town' ? 24 : 14, q.special ? '#f0b35a' : '#e6e1d1');
      else if (q.special) label('?', q.x, q.z, 22, '#8f8c7c');
    }
    const arrow = (c: string) => { const u = S / 800; g.fillStyle = c; g.strokeStyle = '#15170f'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(0, -11 * u); g.lineTo(7 * u, 8 * u); g.lineTo(0, 4 * u); g.lineTo(-7 * u, 8 * u); g.closePath(); g.fill(); g.stroke(); };
    const ring = (x: number, z: number, r: number, c: string) => { g.strokeStyle = c; g.lineWidth = 2.4 * S / 800; g.beginPath(); g.arc(X(x), X(z), r * S / 800, 0, 6.29); g.stroke(); };
    if (sim.dropMark) { ring(sim.dropMark.x, sim.dropMark.z, 9, '#ff7a4a'); label('Supply drop', sim.dropMark.x, sim.dropMark.z + 14, 14, '#ff9a70'); }
    if (this.marker) { ring(this.marker.x, this.marker.z, 6, '#f0b35a'); ring(this.marker.x, this.marker.z, 1.5, '#f0b35a'); }
    const out = lost(sim).length > 0;
    for (const r of sim.radios) if (out || sim.map.pois[r.poi].known) { ring(r.x, r.z, 5, out ? '#fff' : '#9fb3a0'); label(out ? 'Radio: call for help' : 'Radio', r.x, r.z + 9, out ? 14 : 11, out ? '#fff' : '#b9c8b6'); }
    for (const m of this.marks) { ring(m.x, m.z, 5 + 5 * (m.t % 1), TEAM[m.p]?.ink ?? '#fff'); ring(m.x, m.z, 2, TEAM[m.p]?.ink ?? '#fff'); }
    const u = S / 800; for (const q of sim.players.values()) { if (q === p || !q.alive) continue; const c = TEAM[q.id]?.ink ?? '#fff'; g.save(); g.translate(X(q.x), X(q.z)); g.rotate(Math.PI - q.yaw); arrow(c); g.restore(); label(q.name + (q.down > 0 ? ' (down)' : ''), q.x, q.z - 9, 13, c); }
    if (!p.alive) return;
    g.save(); g.translate(X(p.x), X(p.z)); g.rotate(Math.PI - p.yaw); arrow('#fff6dc'); g.restore();
  }
}
