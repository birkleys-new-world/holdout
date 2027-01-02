// The map (M): one endless sheet. Drag it, zoom towards the pointer, click for markers and Xs. What can be on it is the list
// LAYERS: a new kind of thing (cars, missions) is one more entry there, and gets its switch, its list and its edge arrows for free.
import { flat } from '../sim/levels.ts';
import { english, isMark, MARKS, type Mark, type MarkKind } from '../sim/atlas.ts';
import type { Cmd, Player } from '../sim/player.ts';
import { SEEN, type Sim } from '../sim/sim.ts';
import { TILE, tileKey, tileOf } from '../sim/tiles.ts';
import { lost } from '../sim/rescue.ts';
import { MISSION, MISSIONS } from '../sim/missions.ts';
import type { Poi } from '../sim/worldgen.ts';
import { settings, opt } from '../settings.ts';
import { TEAM } from './team.ts';
import { badge, ICONS, svg, type Icon } from './mapicons.ts';
import { cardsNow, questMarks } from './questlog.ts';
import { BUILDING, crosses, INK, Land, PAPER, wear } from './paper.ts';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const FONT = 'Bahnschrift, "Roboto Condensed", sans-serif';
/** Pixels a metre: as far out and as close in as it goes. */
const GLOW = 'rgba(222,208,172,.8)', FAR = 0.3, NEAR = 9, START = 1.5;

/** One thing on the map. */
export interface Thing { x: number; z: number; name: string; icon?: Icon; /** a player, drawn as an arrow */ who?: Player; /** somewhere within this many metres */ ring?: number; mark?: Mark; ink?: string }
interface Layer {
  id: string; name: string; /** point to them from the edge of the map */ edge?: boolean; /** when there are none */ none: string;
  all(sim: Sim, me: Player): Thing[]; /** just a number, no list */ count?: (m: MapView) => number;
}
const RANK: Partial<Record<Poi['kind'], number>> = { town: 0, hamlet: 2 };
const rank = (q: Poi) => RANK[q.kind] ?? (q.special ? 1 : q.kind === 'camp' ? 4 : 3);
export const nameOf = (m: Mark) => m.name || MARKS[m.kind];
const LAYERS: Layer[] = [
  { id: 'people', name: 'You and friends', edge: true, none: '', all: (s, me) => [...s.players.values()].filter(q => q.alive).sort((a, b) => (a === me ? -1 : b === me ? 1 : a.id - b.id)).map(q => ({ x: flat(q.x), z: q.z, name: q === me ? 'You' : q.name + (q.down > 0 ? ' (down)' : ''), who: q, ink: q === me ? '#fff6dc' : TEAM[q.id]?.ink ?? '#fff' })) },
  { id: 'marks', name: 'Markers', edge: true, none: 'Click the map to add one', all: s => s.atlas.marks.map(m => ({ x: m.x, z: m.z, name: nameOf(m), icon: m.kind, mark: m })) },
  { id: 'drops', name: 'Supply drops', edge: true, none: 'None right now', all: s => s.dropMark && !s.containers.some(c => c.kind === 'airdrop' && c.searched && c.x === s.dropMark!.x) ? [{ x: flat(s.dropMark.x), z: s.dropMark.z, name: 'Supply drop', icon: 'drop' }] : [] },
  ...!MISSION.on ? [] : [{ id: 'mission', name: 'Mission', edge: true, none: 'Listen to a radio to hear of one', all: s => { const m = s.missions.cur; if (!m) return []; const g = s.missions.goal(m), w = s.missions.where(m), l: Thing[] = [{ x: flat(g.x), z: g.z, name: g.name, icon: 'mission', ring: m.kind === 'butcher' ? 45 : m.kind === 'nest' ? 16 : undefined }]; if (g.name !== MISSIONS[m.kind].map && m.car >= 0) l.push({ x: flat(w.x), z: w.z, name: MISSIONS[m.kind].map, icon: 'mission' }); return l; } } satisfies Layer],
  { id: 'mainq', name: 'Main quest', edge: true, none: 'Nowhere marked yet', all: s => questMarks(cardsNow(s)).filter(m => m.main).map(m => ({ x: m.x, z: m.z, name: m.name, icon: 'mainquest' as const, ring: m.r })) },
  { id: 'sideq', name: 'Side quests', edge: true, none: 'Take one on in your journal', all: s => questMarks(cardsNow(s)).filter(m => !m.main).map(m => ({ x: m.x, z: m.z, name: m.name, icon: 'sidequest' as const, ring: m.r })) },
  { id: 'radios', name: 'Radios', none: 'None found yet', all: s => { const out = lost(s).length > 0; const m = s.missions.cur, end = m && s.missions.goal(m); // the mission's own mark goes over the radio it ends at
    return s.radios.filter(r => !(end && Math.hypot(flat(end.x) - r.x, end.z - r.z) < 1)).filter(r => out || s.map.pois[r.poi]?.known).map(r => ({ x: r.x, z: r.z, name: out ? 'Call for help' : 'Radio', icon: 'radio' as const })); } },
  { id: 'cars', name: 'Cars', none: 'Open up or drive one to add it', all: (s, me) => [...s.garage.known].map(i => s.cars[i]).filter(c => c && c.id !== me.car && !c.dead && !s.garage.gone(c)).map(c => { const why = s.garage.fault(c), left = s.garage.fuel(c); return { x: c.m?.x ?? c.x, z: c.m?.z ?? c.z, name: why ? `Car: ${why[0].toLowerCase()}${why.slice(1)}` : `Car (${left.toFixed(1)} cans of fuel)`, icon: 'car' as const }; }) },
  { id: 'xs', name: 'Searched buildings', none: '', all: () => [], count: m => m.xs.length },
  { id: 'places', name: 'Places', none: 'None found yet', all: s => s.map.pois.filter(q => q.known).sort((a, b) => rank(a) - rank(b)).map(q => ({ x: q.x, z: q.z, name: english(q.name) })) },
  { id: 'hints', name: 'Heard about', none: 'Read road signs and find paper maps', all: s => s.map.pois.filter(q => s.atlas.hinted(q)).sort((a, b) => rank(a) - rank(b)).map(q => ({ x: q.x, z: q.z, name: english(q.name) })) },
];

export class MapView {
  /** Where the pointer is on the land, for pings. */
  over: { x: number; z: number } | null = null; marks: { p: number; x: number; z: number; kind: string; t: number }[] = []; dev = false; /** buildings with an X */ xs: number[] = [];
  private x = 0; private z = 0; private s = START; private want = START; private vx = 0; private vz = 0; private goal: { x: number; z: number } | null = null; /** keep the middle on you until you drag */ private follow = true;
  /** Zooming keeps this spot on the land under this spot on the screen. */
  private pin: { sx: number; sy: number; x: number; z: number } | null = null;
  private W = 1; private H = 1; private k = 1;
  private drag: { id: number; x: number; y: number; far: number; t: number } | null = null;
  private pop: { x: number; z: number; id: number; b: number } | null = null; private edges: { x: number; y: number; to: Thing }[] = [];
  private sim: Sim; private send: (c: Cmd) => void; private ping: () => void; private land: Land; private sheet = document.createElement('canvas'); private paper: CanvasPattern | null = null; private X = crosses();
  private fog = document.createElement('canvas'); private fogAt = { i: 0, j: 0, w: 0, h: 0, t: -1 }; private slow = 0; private list = ''; private things = new Map<string, Thing[]>(); private roads: { x: number; z: number; pts: { x: number; z: number }[]; w: number; tile: number }[] = [];
  /** Is the list open: remembered for each position, shut beside you where room is short. */
  private listed: Record<string, boolean> = { side: false, middle: true };
  private off = new Set<string>(); private shut = new Set(['places', 'hints']); private open = false; private me: Player | null = null;

  constructor(sim: Sim, send: (c: Cmd) => void, ping: () => void) {
    this.sim = sim; this.send = send; this.ping = ping; this.land = new Land(sim);
    try { const o = JSON.parse(localStorage.getItem('holdout.map') ?? '{}'); this.off = new Set(o.off ?? []); this.shut = new Set(o.shut ?? this.shut); Object.assign(this.listed, o.listed); } catch { /* nothing saved */ }
    // A new game makes a new map on the same page: one set of handlers, always for the newest.
    const cv = $('mapcv') as HTMLCanvasElement, on = (el: HTMLElement, l: Record<string, (e: any) => void>) => { for (const k in l) (el as any)['on' + k] = l[k]; };
    on(cv, {
      pointerdown: (e: PointerEvent) => {
        const at = this.at(e); this.over = at; if (settings.action('Mouse' + e.button) === 'Digit4') { this.ping(); return; }
        if (e.button === 2) { this.wipe(at, e); return; } if (e.button) return;
        if (e.shiftKey && this.dev) { this.send({ c: 'dev', op: 'tp', a: at.x, b: at.z }); return; }
        cv.setPointerCapture?.(e.pointerId); this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, t: performance.now() }; this.vx = this.vz = 0; this.goal = null;
      },
      pointermove: (e: PointerEvent) => {
        this.over = this.at(e); const d = this.drag; if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.far += Math.hypot(dx, dy); d.x = e.clientX; d.y = e.clientY; if (d.far < 5) return;
        const now = performance.now(), dt = Math.max(0.004, (now - d.t) / 1000); d.t = now; this.close(); this.follow = false; this.pin = null; this.x -= dx / this.s; this.z -= dy / this.s; this.vx += (-dx / this.s / dt - this.vx) * 0.4; this.vz += (-dy / this.s / dt - this.vz) * 0.4; cv.classList.add('grab');
      },
      pointerup: (e: PointerEvent) => { const d = this.drag; this.drag = null; cv.classList.remove('grab'); if (!d) return; if (performance.now() - d.t > 90) this.vx = this.vz = 0; if (d.far < 5) this.click(e); },
      pointercancel: () => { this.drag = null; cv.classList.remove('grab'); },
      pointerleave: () => { this.over = null; },
      wheel: (e: WheelEvent) => { e.preventDefault(); const r = cv.getBoundingClientRect(); this.zoom(-Math.sign(e.deltaY) * (opt('flip') ? -1 : 1), e.clientX - r.left, e.clientY - r.top); },
    });
    on($('mapside'), { click: (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (!b) return; const id = b.dataset.id!;
      if (b.dataset.do === 'layer') { if (id === 'xs') settings.set('xs', !opt('xs')); else { if (!this.off.delete(id)) this.off.add(id); this.save(); } } else if (b.dataset.do === 'fold') { if (!this.shut.delete(id)) this.shut.add(id); this.save(); }
      else if (b.dataset.do === 'go') { const t = this.things.get(id)?.[+b.dataset.n!]; if (t) this.jump(t); }
      this.slow = 0;
    } });
    on($('mapbar'), { click: (e: MouseEvent) => { const a = (e.target as HTMLElement).closest<HTMLElement>('[data-do]')?.dataset.do; if (a === 'me') this.home(); else if (a === 'see') settings.set('mapsee', !opt('mapsee')); else if (a === 'place') { this.close(); settings.set('mapat', opt('mapat') === 'side' ? 'middle' : 'side'); } else if (a === 'list') { this.listed[opt('mapat')] = !this.listed[opt('mapat')]; this.save(); } else if (a) this.zoom(a === 'in' ? 2 : -2); } });
    on($('mappop'), {
      click: (e: MouseEvent) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'), p = this.pop; if (!b || !p) return; const a = b.dataset.do;
        if (a === 'kind' && isMark(b.dataset.id)) this.put(b.dataset.id); else if (a === 'gone') this.send({ c: 'unmark', id: p.id }); else if (a === 'cross') this.send({ c: 'cross', b: p.b, on: !this.sim.atlas.hasX(p.b) });
        this.close(); this.slow = 0.1;
      },
      keydown: (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Enter') { this.put(this.sim.atlas.marks.find(m => m.id === this.pop?.id)?.kind ?? 'pin'); this.close(); this.slow = 0.1; } else if (e.key === 'Escape') this.close(); },
    });
  }
  private save() { try { localStorage.setItem('holdout.map', JSON.stringify({ off: [...this.off], shut: [...this.shut], listed: this.listed })); } catch { /* private window */ } }
  private shows(id: string) { return id === 'xs' ? opt('xs') : !this.off.has(id); }
  private at(e: { clientX: number; clientY: number }) { const r = $('mapcv').getBoundingClientRect(); return { x: this.x + (e.clientX - r.left - this.W / 2) / this.s, z: this.z + (e.clientY - r.top - this.H / 2) / this.s }; }

  // --- getting about ---
  /** Steps of the wheel, towards you when positive. Around this spot of the canvas, or its middle. */
  zoom(n: number, sx = this.W / 2, sy = this.H / 2) {
    this.want = Math.max(FAR, Math.min(NEAR, this.want * Math.pow(1.22, n * opt('zoom') / 100))); this.vx = this.vz = 0; this.close();
    if (this.follow || this.goal) { this.pin = null; return; } this.pin = { sx, sy, x: this.x + (sx - this.W / 2) / this.s, z: this.z + (sy - this.H / 2) / this.s };
  }
  home() { this.follow = true; this.goal = null; this.pin = null; this.vx = this.vz = 0; this.close(); if (this.want < 0.9) this.want = START; }
  private jump(t: { x: number; z: number; who?: Player }) { this.close(); if (t.who === this.me && t.who) { this.home(); return; } this.follow = false; this.pin = null; this.vx = this.vz = 0; this.goal = { x: t.x, z: t.z }; if (this.want < 1.2) this.want = START; }
  private glide(dt: number) {
    const e = Math.min(1, dt * 11), me = this.me!, eye = this.follow ? { x: flat(me.x), z: me.z } : this.goal; this.s *= Math.pow(this.want / this.s, e); if (Math.abs(this.want / this.s - 1) < 1e-3) this.s = this.want;
    if (this.pin) { this.x = this.pin.x - (this.pin.sx - this.W / 2) / this.s; this.z = this.pin.z - (this.pin.sy - this.H / 2) / this.s; if (this.s === this.want) this.pin = null; }
    else if (eye) { const f = Math.min(1, dt * 8); this.x += (eye.x - this.x) * f; this.z += (eye.z - this.z) * f; if (!this.follow && Math.hypot(eye.x - this.x, eye.z - this.z) * this.s < 0.5) this.goal = null; }
    else if (!this.drag) { this.x += this.vx * dt; this.z += this.vz * dt; const f = Math.exp(-dt * 5); this.vx *= f; this.vz *= f; }
    // Never lose the land altogether.
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const t of this.sim.tiles) { x0 = Math.min(x0, t.i); x1 = Math.max(x1, t.i); z0 = Math.min(z0, t.j); z1 = Math.max(z1, t.j); }
    this.x = Math.max((x0 - 0.7) * TILE, Math.min((x1 + 0.7) * TILE, this.x)); this.z = Math.max((z0 - 0.7) * TILE, Math.min((z1 + 0.7) * TILE, this.z));
  }

  // --- clicks ---
  private hit(at: { x: number; z: number }) { let best: Mark | null = null, d = 15 / this.s; if (this.shows('marks')) for (const m of this.sim.atlas.marks) { const q = Math.hypot(m.x - at.x, m.z - at.z); if (q < d) { d = q; best = m; } } return best; }
  private seen(x: number, z: number) { const a = Math.floor(x / 8) + SEEN / 2, b = Math.floor(z / 8) + SEEN / 2, i = Math.floor(a / SEEN), j = Math.floor(b / SEEN); return !!this.sim.fog.get(tileKey(i, j))?.[(b - j * SEEN) * SEEN + a - i * SEEN]; }
  private knows(b: { x0: number; x1: number; z0: number; z1: number }) { return this.seen((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) || this.seen(b.x0, b.z0) || this.seen(b.x1, b.z1) || this.seen(b.x0, b.z1) || this.seen(b.x1, b.z0); }
  private house(at: { x: number; z: number }) { const b = this.sim.atlas.buildingAt(at.x, at.z); return b >= 0 && this.knows(this.sim.map.buildings[b]) ? b : -1; }
  private wipe(at: { x: number; z: number }, _e: PointerEvent) {
    this.close(); const m = this.hit(at); this.slow = 0.1; if (m) { this.send({ c: 'unmark', id: m.id }); return; }
    const b = this.house(at); if (b >= 0 && opt('xs') && this.sim.atlas.hasX(b)) this.send({ c: 'cross', b, on: false });
  }
  private click(e: PointerEvent) {
    const r = $('mapcv').getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, far = this.edges.find(q => Math.hypot(q.x - sx, q.y - sy) < 18); if (far) { this.jump(far.to); return; }
    if (this.pop) { this.close(); return; } const at = this.at(e), m = this.hit(at), b = m ? -1 : this.house(at), A = this.sim.atlas, el = $('mappop'); this.pop = { x: m?.x ?? at.x, z: m?.z ?? at.z, id: m?.id ?? 0, b };
    const kind = b >= 0 ? BUILDING[this.sim.map.buildings[b].kind].name : '', l = b >= 0 ? A.boxesIn(b) : [], done = l.filter(i => this.sim.containers[i].searched || this.sim.containers[i].gone).length;
    el.innerHTML = `${b >= 0 ? `<div class="here"><b>${kind}</b><span>${done ? `${done} of ${l.length} searched` : 'Not searched'}</span><button data-do="cross">${A.hasX(b) ? 'Remove the X' : 'Paint an X'}</button></div>` : ''}<label>${m ? 'Marker' : 'New marker'}<input id="mapname" maxlength="20" autocomplete="off" spellcheck="false" placeholder="${m ? MARKS[m.kind] : 'Name (optional)'}" value="${esc(m?.name ?? '')}"></label>
      <div class="kinds">${(Object.keys(MARKS) as MarkKind[]).map(k => `<button data-do="kind" data-id="${k}" class="${m?.kind === k ? 'on' : ''}"><i style="background:${ICONS[k].ink}">${svg(k)}</i>${MARKS[k]}</button>`).join('')}</div>${m ? '<button class="gone" data-do="gone">Remove marker</button>' : ''}`;
    el.classList.add('show'); this.slow = 0; if (m) (el.querySelector('input') as HTMLInputElement).focus();
  }
  private put(kind: MarkKind) { const p = this.pop; if (p) this.send({ c: 'mark', id: p.id, kind, name: ($('mapname') as HTMLInputElement).value, x: p.x, z: p.z }); }
  /** Shut the little window. False when there was none. */
  close() { if (!this.pop) return false; this.pop = null; const el = $('mappop'); (el.querySelector('input') as HTMLInputElement | null)?.blur(); el.classList.remove('show'); return true; }

  // --- drawing ---
  update(me: Player, open: boolean, dt: number) {
    if (!open) { if (this.open) { this.close(); this.drag = null; this.over = null; } this.open = false; return; }
    this.frame(); this.me = me; if (!this.open) { this.open = true; this.home(); this.x = flat(me.x); this.z = me.z; this.s = this.want * 0.8; this.slow = 0; this.fogAt.t = -1; }
    const cv = $('mapcv') as HTMLCanvasElement; this.W = cv.clientWidth; this.H = cv.clientHeight; this.k = Math.min(devicePixelRatio, 2); const w = Math.round(this.W * this.k), h = Math.round(this.H * this.k); if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = this.sheet.width = w; cv.height = this.sheet.height = h; }
    this.glide(dt); if ((this.slow -= dt) <= 0) { this.slow = 0.25; this.gather(); } this.draw(cv.getContext('2d')!, w, h, dt);
    if (this.pop) { const el = $('mappop'), x = (this.pop.x - this.x) * this.s + this.W / 2, y = (this.pop.z - this.z) * this.s + this.H / 2, pw = el.offsetWidth, ph = el.offsetHeight, l = x + 18 + pw < this.W ? x + 18 : x - 18 - pw; el.style.left = `${Math.round(Math.max(8, Math.min(this.W - pw - 8, l)))}px`; el.style.top = `${Math.round(Math.max(8, Math.min(this.H - ph - 8, y - 40)))}px`; }
  }
  /** Where it sits and how it looks, from the settings and its buttons. */
  private frame() {
    const at = opt('mapat'), see = opt('mapsee'), list = this.listed[at], now = `${at} ${see} ${list}`; if (now === this.framed) return; this.framed = now;
    const c = $('mapwrap').classList; c.toggle('middle', at === 'middle'); c.toggle('see', see); c.toggle('listed', list); $('mapsee').classList.toggle('on', see); $('maplist').classList.toggle('on', list); $('mapplace').textContent = at === 'side' ? 'Middle' : 'Side';
  }
  private framed = '';
  /** What doesn't need doing every frame: the lists, the Xs and the roads of our paper maps. */
  private gather() {
    const { sim } = this, me = this.me!, A = sim.atlas; for (const l of LAYERS) this.things.set(l.id, l.all(sim, me));
    this.xs = sim.map.buildings.map((_, i) => i).filter(i => A.hasX(i));
    for (let i = this.roads.length; i < sim.map.roads.length; i++) { const r = sim.map.roads[i], m = r.pts[r.pts.length >> 1]; this.roads.push({ x: m.x, z: m.z, pts: r.pts, w: r.paved ? 2.2 : 1.3, tile: tileKey(tileOf(m.x), tileOf(m.z)) }); }
    const html = LAYERS.map(l => {
      const t = this.things.get(l.id)!, n = l.count ? l.count(this) : t.length, on = this.shows(l.id), shut = this.shut.has(l.id), list = !l.count;
      const rows = !list || shut ? '' : t.length ? t.map((q, k) => `<button data-do="go" data-id="${l.id}" data-n="${k}">${q.icon ? `<i style="background:${ICONS[q.icon].ink}">${svg(q.icon)}</i>` : q.ink ? `<i class="dot" style="background:${q.ink}"></i>` : ''}<span>${esc(q.name)}</span>${q.who === me ? '' : `<em>${Math.round(Math.hypot(q.x - flat(me.x), q.z - me.z))} m</em>`}</button>`).join('') : l.none ? `<p>${l.none}</p>` : '';
      return `<section class="${on ? '' : 'hid'}"><header>${list ? `<button class="fold" data-do="fold" data-id="${l.id}" aria-expanded="${!shut}"><svg viewBox="0 0 10 10" class="${shut ? '' : 'dn'}"><path d="M3 1l5 4-5 4z"/></svg>${l.name}<em>${n}</em></button>` : `<span class="fold">${l.name}<em>${n}</em></span>`}<button class="see" role="switch" aria-checked="${on}" data-do="layer" data-id="${l.id}" title="${on ? 'Hide' : 'Show'} on the map"><i></i></button></header>${rows}</section>`;
    }).join('');
    if (html !== this.list) { const el = $('mapside'), top = el.scrollTop; el.innerHTML = this.list = html; el.scrollTop = top; }
  }
  /** One pixel for each 8 m, for the land in view and a bit around it. Edges fade over a couple of pixels. */
  private haze(x0: number, z0: number, x1: number, z1: number) {
    const f = this.fogAt, i0 = Math.floor(x0 / 8) - 3, j0 = Math.floor(z0 / 8) - 3, i1 = Math.ceil(x1 / 8) + 3, j1 = Math.ceil(z1 / 8) + 3, now = performance.now();
    if (f.t < 0 || now - f.t > 400 || i0 < f.i || j0 < f.j || i1 > f.i + f.w || j1 > f.j + f.h) {
      const m = 24; f.i = i0 - m; f.j = j0 - m; f.w = i1 - i0 + m * 2; f.h = j1 - j0 + m * 2; f.t = now; const { w, h } = f, raw = new Uint8Array(w * h);
      const H = SEEN / 2; for (let tj = Math.floor((f.j + H) / SEEN); tj * SEEN - H < f.j + h; tj++) for (let ti = Math.floor((f.i + H) / SEEN); ti * SEEN - H < f.i + w; ti++) {
        const p = this.sim.fog.get(tileKey(ti, tj)); if (!p) continue; for (let b = 0; b < SEEN; b++) { const y = tj * SEEN - H + b - f.j; if (y < 0 || y >= h) continue; for (let a = 0; a < SEEN; a++) { const x = ti * SEEN - H + a - f.i; if (p[b * SEEN + a] && x >= 0 && x < w) raw[y * w + x] = 1; } }
      }
      if (this.fog.width !== w || this.fog.height !== h) { this.fog.width = w; this.fog.height = h; } const g = this.fog.getContext('2d')!, im = g.createImageData(w, h);
      // Blurred twice each way, then steepened: a soft, rounded edge however the 8 m squares lie.
      let a = new Float32Array(raw), c = new Float32Array(w * h); for (const n of [1, w, 1, w]) { for (let i = 2 * n; i < a.length - 2 * n; i++) c[i] = a[i] * 0.4 + (a[i - n] + a[i + n]) * 0.24 + (a[i - 2 * n] + a[i + 2 * n]) * 0.06; [a, c] = [c, a]; }
      for (let i = 0; i < a.length; i++) if (a[i] > 0.12) { const n = Math.min(1, (a[i] - 0.12) / 0.5); im.data[i * 4 + 3] = 255 * n * n * (3 - 2 * n); }
      g.putImageData(im, 0, 0);
    }
  }
  private draw(g: CanvasRenderingContext2D, w: number, h: number, dt: number) {
    const { sim, k } = this, s = this.s, me = this.me!, W = this.W, H = this.H, x0 = this.x - W / 2 / s, z0 = this.z - H / 2 / s, x1 = x0 + W / s, z1 = z0 + H / s, X = (x: number) => (x - x0) * s, Y = (z: number) => (z - z0) * s, inside = (x: number, z: number, m = 0) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;
    // The land, cut out by what has been explored.
    const b = this.sheet.getContext('2d')!; b.setTransform(1, 0, 0, 1, 0, 0); b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, w, h); b.imageSmoothingEnabled = true; let todo: [number, number] | null = null, td = 1e9;
    for (let tj = tileOf(z0); tj <= tileOf(z1); tj++) for (let ti = tileOf(x0); ti <= tileOf(x1); ti++) {
      if (!sim.pages.has(ti, tj) || !sim.fog.has(tileKey(ti, tj))) continue; const im = this.land.get(ti, tj, s * k); if (!im) { const d = Math.hypot(ti * TILE - this.x, tj * TILE - this.z); if (d < td) { td = d; todo = [ti, tj]; } }
      const pic = im ?? this.land.get(ti, tj, 0.7); if (!pic) continue; const a = Math.round(X((ti - 0.5) * TILE) * k), c = Math.round(Y((tj - 0.5) * TILE) * k); b.drawImage(pic, a, c, Math.round(X((ti + 0.5) * TILE) * k) - a, Math.round(Y((tj + 0.5) * TILE) * k) - c);
    }
    if (todo) this.land.paint(...todo); // at most one a frame
    this.haze(x0, z0, x1, z1); const f = this.fogAt; b.globalCompositeOperation = 'destination-in'; b.imageSmoothingQuality = 'high'; b.drawImage(this.fog, X(f.i * 8) * k, Y(f.j * 8) * k, f.w * 8 * s * k, f.h * 8 * s * k);

    const see = opt('mapsee'); g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; if (see) g.clearRect(0, 0, W, H); g.fillStyle = PAPER; g.fillRect(0, 0, W, H); g.lineJoin = 'round'; g.lineCap = 'round'; g.textBaseline = 'middle'; g.textAlign = 'center';
    // Roads off a paper map, in pencil, under what we have seen for ourselves.
    const worn = () => {
      this.paper ??= g.createPattern(wear(), 'repeat'); if (!this.paper) return; this.paper.setTransform(new DOMMatrix([1, 0, 0, 1, -((this.x * s) % 512), -((this.z * s) % 512)])); g.globalCompositeOperation = 'multiply'; g.fillStyle = this.paper; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
    }, pencil = (g: CanvasRenderingContext2D) => { if (sim.atlas.maps.size && this.shows('hints')) { g.strokeStyle = 'rgba(70,58,42,.5)'; g.setLineDash([7, 5]); for (const r of this.roads) { if (!sim.atlas.maps.has(r.tile) || !inside(r.x, r.z, 420)) continue; g.lineWidth = r.w; g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(X(p.x), Y(p.z)) : g.moveTo(X(p.x), Y(p.z))); if (see) { g.strokeStyle = GLOW; g.lineWidth += 2.6; g.stroke(); g.strokeStyle = 'rgba(58,46,30,.9)'; g.lineWidth -= 2.6; } g.stroke(); } g.setLineDash([]); } };
    if (!see) pencil(g); g.drawImage(this.sheet, 0, 0, W, H);
    if (see) {
      // Only the paper and the land fade. Roads go back on top, solid: ours where we have been, pencilled ones where we have not.
      worn(); g.globalCompositeOperation = 'destination-in'; g.fillStyle = `rgba(0,0,0,${1 - opt('mapfade') / 100})`; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
      const over = (cut: 'destination-in' | 'destination-out', lines: () => void) => { b.setTransform(k, 0, 0, k, 0, 0); b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, W, H); b.lineJoin = b.lineCap = 'round'; lines(); b.globalCompositeOperation = cut; b.drawImage(this.fog, X(f.i * 8), Y(f.j * 8), f.w * 8 * s, f.h * 8 * s); g.drawImage(this.sheet, 0, 0, W, H); };
      over('destination-out', () => pencil(b)); over('destination-in', () => { for (const paved of [false, true]) for (const r of sim.map.roads) { const m = r.pts[r.pts.length >> 1]; if (r.paved !== paved || !inside(m.x, m.z, 420)) continue; b.strokeStyle = paved ? 'rgb(92,78,58)' : 'rgb(140,112,72)'; b.lineWidth = Math.max(1, r.width * s); b.beginPath(); r.pts.forEach((p, i) => i ? b.lineTo(X(p.x), Y(p.z)) : b.moveTo(X(p.x), Y(p.z))); b.stroke(); } });
    }
    // Buildings.
    const B = sim.map.buildings, line = Math.max(0.6, Math.min(1.8, s * 0.55)); g.strokeStyle = 'rgba(44,34,22,.85)'; g.lineWidth = line;
    const near: number[] = []; for (let i = 0; i < B.length; i++) { const q = B[i]; if (inside((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, 30) && this.knows(q)) near.push(i); }
    for (const i of near) { const q = B[i], a = X(q.x0), c = Y(q.z0), qw = (q.x1 - q.x0) * s, qh = (q.z1 - q.z0) * s; g.fillStyle = 'rgba(40,30,18,.22)'; g.fillRect(a + line * 1.4, c + line * 1.4, qw, qh); g.fillStyle = BUILDING[q.kind].fill; g.fillRect(a, c, qw, qh); g.strokeRect(a, c, qw, qh); }
    // The paper's wear goes over everything painted on it, and moves with it.
    if (!see) worn();
    // Xs keep to their building, and to a sensible size.
    if (opt('xs') && s > 0.42) { g.globalAlpha = Math.min(1, (s - 0.42) / 0.3) * 0.94; const on = new Set(this.xs); for (const i of near) if (on.has(i)) { const q = B[i], r = Math.max(9, Math.min(54, Math.min(q.x1 - q.x0, q.z1 - q.z0) * s * 0.86)); g.drawImage(this.X[i % this.X.length], X((q.x0 + q.x1) / 2) - r / 2, Y((q.z0 + q.z1) / 2) - r / 2, r, r); } g.globalAlpha = 1; }

    // Names: the important ones first, and none on top of another.
    const taken: [number, number, number, number][] = [], free = (x: number, y: number, a: number, c: number) => { if (taken.some(t => Math.abs(t[0] - x) < t[2] + a && Math.abs(t[1] - y) < t[3] + c)) return false; taken.push([x, y, a, c]); return true; };
    const write = (t: string, x: number, y: number, size: number, ink = INK, force = false, style = '600') => { g.font = `${style} ${size}px ${FONT}`; if (!free(x, y, g.measureText(t).width / 2 + 3, size * 0.56) && !force) return false; g.lineWidth = size * 0.26; g.strokeStyle = 'rgba(222,208,172,.86)'; g.strokeText(t, x, y); g.fillStyle = ink; g.fillText(t, x, y); return true; };
    const things = LAYERS.filter(l => this.shows(l.id)).flatMap(l => l.id === 'places' || l.id === 'hints' ? [] : this.things.get(l.id)!.map(t => ({ t, edge: !!l.edge })));
    for (const { t } of things) { const x = t.who ? flat(t.who.x) : t.x, z = t.who ? t.who.z : t.z; taken.push([X(x), Y(z), 12, 12]); }
    const names = (P: Poi[], pencil: boolean) => {
      for (const q of P.sort((a, c) => rank(a) - rank(c))) {
        const r = rank(q); if (!inside(q.x, q.z, 80) || s < [0, 0.55, 0.55, 1, 1.3][r]) continue;
        const size = Math.round([20, 15, 15, 13, 12.5][r] * (s < 0.6 ? 0.85 : s > 3 ? 1.12 : 1)), y = Y(q.z - (r ? q.r * 0.55 + 4 : 62)), en = english(q.name), ru = q.name.split(' [')[0];
        if (write(en, X(q.x), y, size, pencil ? 'rgba(84,72,54,.85)' : q.special ? '#7a2f16' : INK, !r && !pencil, pencil ? 'italic 400' : '600') && ru !== en && !pencil && (r === 0 || s > 4.5)) write(ru, X(q.x), y - size * 0.95, Math.round(size * 0.62), 'rgba(70,58,42,.9)', false, '400');
      }
    };
    if (this.shows('places')) names(sim.map.pois.filter(q => q.known), false); if (this.shows('hints')) names(sim.map.pois.filter(q => sim.atlas.hinted(q)), true);
    if (s > 2.4) for (const i of near) { const q = B[i]; if (s < 4 && q.kind === 'house') continue; const n = BUILDING[q.kind].name; g.font = `600 12px ${FONT}`; if (g.measureText(n).width < (q.x1 - q.x0) * s - 4) write(n, X((q.x0 + q.x1) / 2), Y((q.z0 + q.z1) / 2) + (opt('xs') && this.xs.includes(i) ? Math.min(34, (q.z1 - q.z0) * s * 0.36) : 0), 12); }

    // Everything else, with arrows at the edge for what is out of sight.
    const arrow = (x: number, y: number, a: number, c: string, r = 11) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.strokeStyle = '#1d170e'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.68, r * 0.75); g.lineTo(0, r * 0.38); g.lineTo(-r * 0.68, r * 0.75); g.closePath(); g.stroke(); g.fill(); g.restore(); };
    this.edges = []; const M = 26, top = 74; // clear of the buttons
    for (const { t, edge } of things) {
      const px = X(t.who ? flat(t.who.x) : t.x), py = Y(t.who ? t.who.z : t.z);
      if (px < -8 || py < -8 || px > W + 8 || py > H + 8) {
        if (!edge) continue; const a = Math.atan2(py - H / 2, px - W / 2), q = Math.min((W / 2 - M) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - (py < H / 2 ? top : M)) / Math.abs(Math.sin(a) || 1e-6)), ex = W / 2 + Math.cos(a) * q, ey = H / 2 + Math.sin(a) * q;
        g.save(); g.translate(ex + Math.cos(a) * 17, ey + Math.sin(a) * 17); g.rotate(a); g.fillStyle = INK; g.beginPath(); g.moveTo(6, 0); g.lineTo(-3, 6); g.lineTo(-3, -6); g.fill(); g.restore();
        if (t.icon) badge(g, t.icon, ex, ey, 11); else { g.fillStyle = t.ink ?? INK; g.strokeStyle = '#1d170e'; g.lineWidth = 2; g.beginPath(); g.arc(ex, ey, 7, 0, 6.29); g.fill(); g.stroke(); }
        this.edges.push({ x: ex, y: ey, to: t }); continue;
      }
      if (t.who) continue; if (t.ring) { const side = t.icon === 'sidequest'; g.strokeStyle = side ? 'rgba(47,111,102,.9)' : 'rgba(142,31,22,.85)'; g.fillStyle = side ? 'rgba(47,111,102,.14)' : 'rgba(142,31,22,.13)'; g.lineWidth = 2; g.setLineDash([7, 5]); g.beginPath(); g.arc(px, py, t.ring * s, 0, 6.29); g.fill(); g.stroke(); g.setLineDash([]); }
      const r = s < 0.8 ? 9 : 12; badge(g, t.icon!, px, py, r, t.mark ? TEAM[t.mark.p]?.ink : undefined); if (t.mark?.id === this.pop?.id && this.pop?.id) { g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(px, py, r + 5, 0, 6.29); g.stroke(); }
      if ((s > 0.55 && (t.icon !== 'radio' || s > 1.2)) || t.icon === 'drop' || t.icon === 'mission' || t.icon === 'mainquest' || t.icon === 'sidequest' || t.name === 'Call for help') write(t.name, px, py + r + 9, 13, INK, true);
    }
    for (const m of this.marks) { const px = X(flat(m.x)), py = Y(m.z), c = m.kind === 'danger' ? '#b3281b' : TEAM[m.p]?.ink ?? '#fff', q = m.t % 1.2 / 1.2; for (const [ink, lw] of [['#1d170e', 5], [c, 2.5]] as const) { g.strokeStyle = ink; g.lineWidth = lw; g.beginPath(); g.arc(px, py, 6 + (1 - q) * 15, 0, 6.29); g.stroke(); } g.fillStyle = c; g.beginPath(); g.arc(px, py, 4, 0, 6.29); g.fill(); }
    if (this.shows('people')) for (const t of [...this.things.get('people')!].reverse()) { const q = t.who!, px = X(flat(q.x)), py = Y(q.z); arrow(px, py, Math.PI - q.yaw, t.ink!, q === me ? 13 : 11); if (q !== me) write(t.name, px, py - 20, 13, INK, true); }
    if (this.pop && !this.pop.id) { const px = X(this.pop.x), py = Y(this.pop.z); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(px - 7, py); g.lineTo(px + 7, py); g.moveTo(px, py - 7); g.lineTo(px, py + 7); g.stroke(); }

    // Scale and north, bottom left.
    const step = [10, 20, 50, 100, 200, 500, 1000].find(n => n * s > 70) ?? 1000, L = step * s, bx = 24, by = H - 26; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(bx, by - 5); g.lineTo(bx, by); g.lineTo(bx + L, by); g.lineTo(bx + L, by - 5); if (see) { g.strokeStyle = GLOW; g.lineWidth = 5; g.stroke(); g.strokeStyle = INK; g.lineWidth = 2; } g.stroke(); write(`${step} m`, bx + L / 2, by - 11, 13, INK, true);
    g.fillStyle = INK; g.beginPath(); g.moveTo(bx + 8, by - 62); g.lineTo(bx + 15, by - 40); g.lineTo(bx + 8, by - 45); g.lineTo(bx + 1, by - 40); g.closePath(); if (see) { g.strokeStyle = GLOW; g.lineWidth = 4; g.stroke(); } g.fill(); write('N', bx + 8, by - 71, 14, INK, true); void dt;
  }
}
