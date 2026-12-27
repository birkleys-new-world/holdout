// The locker beside your survivor in the camp: faction kits, every slot, the loadout stub, and READY UP for co-op.
import { PERSON, PRESETS, PRIMARY, sanitizeLook, SLOTS, TAGS, type Look, type Tag } from '../sim/cosmetics.ts';

const KEY = 'holdout.look';
export function savedLook(): Look { try { return sanitizeLook(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return sanitizeLook(null); } }
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const TAG_NAME: Record<Tag, string> = { USSR: 'Soviet', RU: 'Russia', US: 'USA', UK: 'Britain', CIV: 'Scavenged' };

export interface SquadSeat { id: number; name: string; rdy: boolean; here: boolean }
export class Locker {
  look = savedLook(); private tab: 'look' | 'loadout' = 'look'; private filter: Tag | 'ALL' = 'ALL'; private el: HTMLElement; private me = { rdy: false };
  private onLook: (l: Look) => void; private onReady: (on: boolean) => void;
  constructor(el: HTMLElement, onLook: (l: Look) => void, onReady: (on: boolean) => void) {
    this.el = el; this.onLook = onLook; this.onReady = onReady;
    el.innerHTML = `<div class="lk-tabs"><button data-tab="look">Look</button><button data-tab="loadout">Loadout</button></div><div class="lk-body"></div>
      <div class="lk-squad coop-only"><div class="lk-status"></div><ul></ul><button class="lk-ready">Ready up</button></div>`;
    el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      if (b.dataset.tab) { this.tab = b.dataset.tab as 'look'; this.render(); }
      else if (b.dataset.filter) { this.filter = b.dataset.filter as Tag; this.render(); }
      else if (b.dataset.step) this.step(b.dataset.slot!, +b.dataset.step);
      else if (b.dataset.random !== undefined) this.random();
      else if (b.classList.contains('lk-ready')) this.onReady(!this.me.rdy);
    });
    el.addEventListener('change', e => {
      const s = e.target as HTMLSelectElement;
      if (s.dataset.preset !== undefined) { const p = PRESETS.find(p => p.id === s.value); if (p) this.set({ ...this.look, ...p.look } as Look); s.value = ''; }
      else if (s.dataset.slot) this.set({ ...this.look, [s.dataset.slot]: s.value });
      s.blur();
    });
    this.render();
  }
  private set(l: Look) { this.look = sanitizeLook(l); try { localStorage.setItem(KEY, JSON.stringify(this.look)); } catch { /* private window */ } this.onLook(this.look); this.render(); }
  private items(slot: string) { const all = slot === 'primary' ? PRIMARY.map(p => ({ ...p, tag: 'CIV' as Tag, era: '' })) : SLOTS.find(s => s.id === slot)!.items; return this.filter === 'ALL' || slot === 'primary' || PERSON.includes(slot) ? all : all.filter(i => i.tag === this.filter || i.id === 'none'); }
  private step(slot: string, d: number) { const list = this.items(slot); if (!list.length) return; const i = list.findIndex(x => x.id === this.look[slot]); this.set({ ...this.look, [slot]: list[((i < 0 ? 0 : i + d) + list.length) % list.length].id }); }
  private random() {
    const l: Look = { ...this.look };
    for (const s of SLOTS) { if (PERSON.includes(s.id)) continue; const list = this.items(s.id).filter(i => i.id !== 'none' || Math.random() < 0.35); if (list.length) l[s.id] = list[Math.floor(Math.random() * list.length)].id; }
    if (Math.random() < 0.6) l.pants = l.top in Object.fromEntries(SLOTS.find(s => s.id === 'pants')!.items.map(i => [i.id, 1])) ? l.top : l.pants; // a matched uniform more often than not
    this.set(l);
  }
  private row(slot: string, label: string) {
    const list = this.items(slot), cur = this.look[slot], all = slot === 'primary' ? PRIMARY.map(p => ({ ...p, tag: 'CIV' as Tag, era: '' })) : SLOTS.find(s => s.id === slot)!.items, it = all.find(i => i.id === cur)!;
    const groups = slot === 'primary' || PERSON.includes(slot) ? [['', list]] as const : TAGS.map(t => [TAG_NAME[t], list.filter(i => i.tag === t)] as const).filter(g => g[1].length);
    const opts = groups.map(([name, items]) => { const o = items.map(i => `<option value="${i.id}"${i.id === cur ? ' selected' : ''}>${esc(i.name)}</option>`).join(''); return name ? `<optgroup label="${name}">${o}</optgroup>` : o; }).join('');
    const extra = list.some(i => i.id === cur) ? '' : `<option value="${cur}" selected>${esc(it.name)}</option>`;
    return `<div class="lk-row"><span class="lk-label">${label}</span><button class="lk-step" data-slot="${slot}" data-step="-1" aria-label="Previous">‹</button><select data-slot="${slot}">${extra}${opts}</select><button class="lk-step" data-slot="${slot}" data-step="1" aria-label="Next">›</button>${it.era ? `<small><b class="t-${it.tag}">${TAG_NAME[it.tag]}</b> ${esc(it.era)}</small>` : ''}</div>`;
  }
  render() {
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-tab]')) b.classList.toggle('on', b.dataset.tab === this.tab);
    const body = this.el.querySelector('.lk-body')!;
    if (this.tab === 'look') {
      const kits = TAGS.map(t => `<optgroup label="${TAG_NAME[t]}">${PRESETS.filter(p => p.tag === t).map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</optgroup>`).join('');
      body.innerHTML = `<div class="lk-row lk-kits"><span class="lk-label">Kit</span><select data-preset><option value="">Wear a full kit…</option>${kits}</select><button data-random class="lk-step" title="Random gear" aria-label="Random gear">⚄</button></div>
        <div class="lk-filter">${(['ALL', ...TAGS] as const).map(t => `<button data-filter="${t}" class="${this.filter === t ? 'on' : ''}">${t === 'ALL' ? 'All' : TAG_NAME[t]}</button>`).join('')}</div>`
        + SLOTS.map(s => this.row(s.id, s.name)).join('');
    } else {
      body.innerHTML = this.row('primary', 'Primary') + ['Sidearm', 'Throwable'].map(n => `<div class="lk-row lk-locked"><span class="lk-label">${n}</span><span>Coming soon</span></div>`).join('')
        + '<p class="lk-note">Your survivor holds this gun at camp. Starting the run with your picks is coming in a later update; for now everyone still starts with what the world gives them.</p>';
    }
  }
  /** Lobby state from the server. go: ticks until the game starts, 0 if not counting down. */
  squad(seats: SquadSeat[], you: number, go: number, playing: boolean) {
    const me = seats.find(s => s.id === you); this.me.rdy = !!me?.rdy;
    const here = seats.filter(s => s.here), ready = here.filter(s => s.rdy).length;
    const st = this.el.querySelector('.lk-status')!, btn = this.el.querySelector<HTMLButtonElement>('.lk-ready')!;
    st.textContent = playing ? 'Game in progress' : go > 0 ? `Deploying in ${Math.ceil(go / 60)}` : `${ready} of ${here.length} ready`;
    this.el.querySelector('.lk-squad ul')!.innerHTML = here.map(s => `<li class="${s.rdy ? 'rdy' : ''}">${s.rdy ? '✓' : '·'} ${esc(s.name)}${s.id === you ? ' <small>you</small>' : ''}</li>`).join('');
    btn.textContent = this.me.rdy ? 'Cancel ready' : 'Ready up'; btn.classList.toggle('on', this.me.rdy); btn.disabled = playing;
  }
}
