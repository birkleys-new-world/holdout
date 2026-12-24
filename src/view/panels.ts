// Full-screen and side panels: pack and containers, the map, and the dev tools. They only read state and send commands.
import { GRID, WEAPONS, type AttId } from '../sim/config.ts';
import { benchAt, isPlaceable, RECIPES, type PlaceKind } from '../sim/builds.ts';
import { CONTAINERS, countOf, ITEMS, itemKg, itemName, magCap, VESTS, weightOf, type Item, type ItemId } from '../sim/items.ts';
import { capacityOf, type Cmd, type Player } from '../sim/player.ts';
import { SEEN, type Sim } from '../sim/sim.ts';
import { TILE, tileKey, tileOf } from '../sim/tiles.ts';
import { lost } from '../sim/rescue.ts';
import { TEAM } from './team.ts';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** Small silhouettes, 20 x 20. */
import { nextRound } from '../sim/upkeep.ts';
const ICON: Record<string, string> = {
  mag: 'M6 2h8l-1 16H7z', shells: 'M3 6h4v11H3zM8 6h4v11H8zM13 6h4v11h-4zM3 3h4v2H3zM8 3h4v2H8zM13 3h4v2h-4z', bandage: 'M3 8a4 4 0 0 1 8-2h6v8h-6a4 4 0 0 1-8-2zm3 2a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0', medkit: 'M3 5h14v11H3zM9 7v2H7v3h2v2h2v-2h2V9h-2V7z',
  frag: 'M6 8a4.5 5 0 1 0 8 0V6h-2V3H8v3H6z', plank: 'M1 5h18v4H1zM1 11h18v4H1z', vest: 'M5 2l2 3h6l2-3 2 5v11H3V7z', pack: 'M7 3h6v2h2v13H5V5h2zM7 10v4h6v-4z', long: 'M1 8h13l1-1h4v2h-4v1h-3l-1 2H9l-1 3H6l1-4-5 2H1z', pistol: 'M2 5h16v4H9l-1 7H4l1-7H2z',
  nails: 'M3 2h4v2H6v12l-1 2-1-2V4H3zM8 2h4v2h-1v12l-1 2-1-2V4H8zM13 2h4v2h-1v12l-1 2-1-2V4h-1z', scrap: 'M2 6l7-4 3 5 6-1-2 10-7 2-2-5-4 1z', cloth: 'M3 4h11l3 3v9H6l-3-3zM6 7v6h8V7z', plate: 'M2 4h16v12H2zM4 6v2h2V6zM14 6v2h2V6zM4 12v2h2v-2zM14 12v2h2v-2z', benchkit: 'M1 5h18v3h-2v9h-2v-5H5v5H3V8H1z', sandbag: 'M2 11h7v5H2zM10 11h8v5h-8zM5 5h9v5H5z',
  knife: 'M2 17l3-5 9-9 3-1-1 4-8 8-2 3zM2 18h3v1H2z', machete: 'M2 18l2-5L14 2l4 1-1 4L7 16l-3 3z', bat: 'M2 17l9-11 4-4 3 3-4 4L4 19z', axe: 'M4 19l8-13 2 1L6 20zM9 2l5-1 5 5-2 4-3-3-4-1z', bottle: 'M8 1h4v5l2 3v10H6V9l2-3z',
  splint: 'M4 1h4v18H4zM12 1h4v18h-4zM8 5h4v3H8zM8 12h4v3H8z', pills: 'M5 1h10v4H5zM6 6h8v13H6zM8 10v5h4v-5z',
  suppressor: 'M1 7h13v6H1zM15 8h4v4h-4z', reddot: 'M3 14h14v3H3zM4 3h12v10H4zM6 5v6h8V5zM9 7h2v2H9z', foregrip: 'M3 3h14v4H3zM7 8h6l-1 10H8z', gunlight: 'M1 7h9v6H1zM11 5h4v10h-4zM16 4l3-1v3l-3 1zM16 9h3v2h-3zM16 13l3 1v3l-3-1z',
  wire: 'M10 2a8 8 0 1 0 .1 0zM10 5a5 5 0 1 1-.1 0zM9 0h2v4H9zM9 16h2v4H9zM0 9h4v2H0zM16 9h4v2h-4z', spikes: 'M1 14h18v3H1zM2 13l2-9 2 9zM8 13l2-9 2 9zM14 13l2-9 2 9z', cans: 'M0 3h20v1H0zM2 6h5v9H2zM8 8h5v9H8zM14 6h5v9h-5z',
  fuel: 'M4 5h9l3 3v10H4zM6 2h5v2H6zM7 8l6 7h-2L5 8z', generator: 'M1 3h18v2H1zM2 6h16v4H2zM3 11h7v5H3zM11 11h6v5h-6zM1 17h18v2H1z', flood: 'M2 2h7v6H2zM11 2h7v6h-7zM9 9h2v5l5 5h-3l-3-3-3 3H4l5-5z',
};
const icon = (i: Item) => `<svg viewBox="0 0 20 20"><path fill-rule="evenodd" d="${ICON[i.gun ? (i.gun.def.side ? 'pistol' : 'long') : ITEMS[i.id].mag ? 'mag' : i.id === 'r308' || i.id === 'r357' ? 'shells' : i.id.startsWith('vest') ? 'vest' : i.id.startsWith('pack') ? 'pack' : i.id]}"/></svg>`;
const ORDER: ItemId[] = ['gun', 'suppressor', 'reddot', 'foregrip', 'gunlight', 'rifleMagX', 'rifleMag', 'akMagX', 'akMag', 'lmgBox', 'smgMagX', 'smgMag', 'pistolMagX', 'pistolMag', 'shells', 'r308', 'r357', 'medkit', 'bandage', 'splint', 'pills', 'frag', 'plank', 'vest2', 'vest1', 'pack3', 'pack2', 'pack1', 'benchkit', 'plate', 'sandbag', 'wire', 'spikes', 'cans', 'generator', 'flood', 'fuel', 'nails', 'scrap', 'cloth'];

function detail(i: Item) {
  if (i.id === 'suppressor') return `${Math.ceil(i.dura!)}%`;
  if (i.gun) return i.gun.mag === null ? 'no magazine' : `${i.gun.mag + +i.gun.chamber} loaded${i.gun.dirt >= 50 ? ', dirty' : ''}`;
  const m = ITEMS[i.id].mag; if (m) return `${i.rounds}/${magCap(i.id)}`;
  if (VESTS[i.id]) return `${Math.round(i.dura! / VESTS[i.id]!.dura * 100)}%`;
  return i.n > 1 ? `×${i.n}` : '';
}
const row = (i: Item, act: string) => {
  const m = ITEMS[i.id].mag, f = m ? i.rounds! / magCap(i.id) : -1;
  return `<button class="it" data-act="${act}" data-uid="${i.uid}" data-id="${i.id}">${icon(i)}<span>${esc(itemName(i))}${i.gun?.att.length ? ` +${i.gun.att.length}` : ''}</span><em>${detail(i)}</em><small>${itemKg(i).toFixed(1)}</small>${f >= 0 ? `<i style="width:${f * 100}%"></i>` : ''}</button>`;
};
const sorted = (l: Item[]) => [...l].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id) || (b.rounds ?? 0) - (a.rounds ?? 0) || a.uid - b.uid);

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
    pack.addEventListener('pointerdown', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (!b) return;
      e.preventDefault(); const uid = Number(b.dataset.uid), slot = Number(b.dataset.slot), a = b.dataset.act!, right = e.button === 2;
      if (a === 'clean') this.queue.push({ c: 'clean', slot }); else if (a === 'repack') this.queue.push({ c: 'repack' });
      else if (a === 'craft') this.queue.push({ c: 'craft', id: b.dataset.id as ItemId });
      else if (a === 'mine' && !right && !(this.open && !e.shiftKey) && isPlaceable(b.dataset.id as ItemId)) { this.placing = b.dataset.id as PlaceKind; this.closeAll(); }
      else if (a === 'take') this.queue.push({ c: 'take', uid }); else if (a === 'all') this.queue.push({ c: 'takeAll' });
      else if (a === 'mine') this.queue.push(right ? { c: 'drop', uid } : { c: this.open && !e.shiftKey ? 'put' : 'use', uid });
      else if (a === 'part') this.queue.push({ c: 'strip', slot, a: b.dataset.id as AttId });
      else if (a === 'gun') this.queue.push({ c: right ? 'dropGun' : 'stowGun', slot }); else if (a === 'vest' || a === 'pack') this.queue.push({ c: 'takeOff', what: a });
    });
    $('devpanel').addEventListener('pointerdown', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-op]'); if (!b) return;
      e.preventDefault(); const v = b.dataset.a; this.queue.push({ c: 'dev', op: b.dataset.op as any, a: v === undefined ? undefined : isNaN(+v) ? v : +v, b: b.dataset.b ? +b.dataset.b : undefined });
    });
    ($('tp') as HTMLSelectElement).addEventListener('change', e => { const s = e.target as HTMLSelectElement, p = sim.map.pois[+s.value]; if (p) this.queue.push({ c: 'dev', op: 'tp', a: p.x, b: p.z }); s.value = ''; s.blur(); });
    $('mapcv').addEventListener('pointerdown', e => {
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
  private open = false;
  /** True while the mouse belongs to a panel instead of the gun. */
  get busy() { return this.shown || this.map; }
  closeAll() { const any = this.shown || this.map || this.dev; if (this.shown) this.queue.push({ c: 'close' }); this.pack = this.map = this.dev = false; return any; }
  togglePack(p: Player) { if (p.open >= 0) { this.queue.push({ c: 'close' }); this.pack = false; } else this.pack = !this.pack; this.map = false; }

  update(p: Player, dt: number) {
    const { sim } = this;
    this.open = p.open >= 0; this.shown = (this.pack || this.open) && p.alive; if (this.open) this.map = false;
    $('pack').classList.toggle('show', this.shown); $('mapwrap').classList.toggle('show', this.map); $('devpanel').classList.toggle('show', this.dev); document.body.classList.toggle('mouse', this.busy || this.dev);
    if (this.shown) {
      const b = this.open ? sim.containers[p.open] : null, kg = weightOf(p.inv), cap = capacityOf(p), worn = (k: 'vest' | 'pack', none: string) => { const i = p[k]; return i ? `<button class="it" data-act="${k}" data-uid="${i.uid}">${icon(i)}<span>${itemName(i)}</span><em>${k === 'vest' ? detail(i) : p.mule ? 'No limit' : `${cap} kg`}</em></button>` : `<div class="it none"><span>${none}</span></div>`; };
      const html = (b ? `<section><h2>${CONTAINERS[b.kind].name}</h2><div class="list">${b.items.length ? sorted(b.items).map(i => row(i, 'take')).join('') : '<p>Empty</p>'}</div>${b.items.length ? '<button class="all" data-act="all">Take everything</button>' : ''}</section>` : '')
        + `<section><h2>Carried</h2><div class="slots">${p.guns.map((g, s) => g ? `<button class="it${s === p.cur ? ' on' : ''}" data-act="gun" data-slot="${s}">${icon({ uid: 0, id: 'gun', n: 1, gun: g })}<span>${g.def.name}</span><em>${s + 1}</em></button>${g.att.length || g.dirt >= 1 ? `<div class="fits">${g.dirt >= 1 ? `<button data-act="clean" data-slot="${s}" title="Uses 1 cloth"${g.dirt >= 50 ? ' style="color:var(--red)"' : ''}>Clean (${Math.round(g.dirt)}% dirty)</button>` : ''}${g.att.map(a => `<button data-act="part" data-slot="${s}" data-id="${a}" title="Click to take off">${ITEMS[a].name}${a === 'suppressor' ? ` ${Math.ceil(g.can)}%` : ''}</button>`).join('')}</div>` : ''}` : `<div class="it none"><span>${s === 2 ? 'No sidearm' : 'No long gun'}</span><em>${s + 1}</em></div>`).join('')}${worn('vest', 'No armour')}${worn('pack', 'No backpack')}</div>
        <div class="kg"><b>${kg.toFixed(1)}</b>${p.mule ? '' : ` / ${cap}`} kg<i><u style="width:${Math.min(100, kg / cap * 100)}%"></u></i></div><div class="list">${p.inv.length ? sorted(p.inv).map(i => row(i, 'mine')).join('') : '<p>Nothing in your pack</p>'}</div>${nextRound(p.inv) ? '<button class="all" data-act="repack">Repack half-empty magazines (L)</button>' : ''}
        <p class="hint">${b ? 'Click to put in, Shift-click to use' : 'Click to use, equip or place'}. Right-click to drop.${p.guns.some(g => g?.att.length) ? ' Click a part on a gun to take it off.' : ''}</p></section>` + this.recipes(p);
      if (html !== this.cache) { this.cache = html; const l = $('pack').querySelectorAll('.list'), top = [...l].map(x => x.scrollTop); $('pack').innerHTML = html; $('pack').querySelectorAll('.list').forEach((x, i) => { x.scrollTop = top[i] ?? 0; }); }
    }
    if (this.dev) { $('god').classList.toggle('on', sim.dev.god); $('inf').classList.toggle('on', sim.dev.ammo); document.querySelectorAll<HTMLElement>('[data-op=clock]').forEach(b => b.classList.toggle('on', +b.dataset.a! === sim.dev.clock)); $('weight').classList.toggle('on', sim.dev.weight); $('ghost').classList.toggle('on', sim.dev.ghost); for (const k of ['speed', 'build'] as const) document.querySelectorAll<HTMLElement>(`[data-op=${k}]`).forEach(b => b.classList.toggle('on', +b.dataset.a! === sim.dev[k])); document.querySelectorAll<HTMLElement>('[data-op=special]').forEach(b => b.classList.toggle('on', b.dataset.a === (sim.special ?? 'none') && (sim.told || !!sim.special))); $('devday').textContent = String(sim.day); $('dminus').dataset.a = String(sim.day - 1); $('dplus').dataset.a = String(sim.day + 1); }
    if (this.map && (this.mapT -= dt) <= 0) { this.mapT = 0.1; this.drawMap(p); }
  }

  private recipes(p: Player) {
    const bench = benchAt(this.sim, p), have = (id: ItemId) => countOf(p.inv, id) + (bench ? countOf(bench.items, id) : 0);
    const one = (r: typeof RECIPES[number]) => {
      const cost = (Object.entries(r.cost) as [ItemId, number][]).map(([id, n]) => `<u class="${have(id) < n ? 'no' : ''}">${n} ${id === 'plank' ? (n > 1 ? 'planks' : 'plank') : ITEMS[id].name.toLowerCase().replace(' metal', '')}</u>`).join(', ');
      return `<button class="it make" data-act="craft" data-id="${r.id}">${icon({ uid: 0, id: r.id, n: 1 })}<span>${ITEMS[r.id].name}<small>${r.note}</small></span><em>${cost}</em></button>`;
    };
    const far = RECIPES.filter(r => r.bench), any = RECIPES.filter(r => !r.bench);
    return `<section class="build"><h2>Build</h2><div class="list">${(bench ? [...far, ...any] : any).map(one).join('')}</div><p class="hint">${bench ? 'Uses what you carry and what is stored in the bench' : 'Stand at a workbench to make plates, traps, sandbags, a generator and lights'}. Hold E on furniture to break it up for materials.</p></section>`;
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
    const ti = tileOf(p.x), tj = tileOf(p.z); if (!sim.pages.has(ti, tj)) return;
    if (this.baseAt !== tileKey(ti, tj) || !this.base) { this.base = this.paintBase(ti, tj); this.baseAt = tileKey(ti, tj); }
    const f = this.fog.getContext('2d')!, im = f.createImageData(SEEN, SEEN); const fog = sim.fog.get(tileKey(ti, tj)); for (let i = 0; i < SEEN * SEEN; i++) im.data[i * 4 + 3] = fog?.[i] ? 255 : 0; f.putImageData(im, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, S, S); g.imageSmoothingEnabled = true; g.filter = `blur(${S / 160}px)`; g.drawImage(this.fog, 0, 0, S, S); g.filter = 'none';
    g.globalCompositeOperation = 'source-in'; g.drawImage(this.base, 0, 0, S, S); g.globalCompositeOperation = 'source-over';
    const k = S / 512, X = (v: number) => (v + 256) * k;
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
