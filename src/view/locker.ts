// The locker beside your survivor in the camp: faction kits, every slot, saved fits, the loadout stub, and READY UP for co-op.
import { PRESETS, sanitizeLook, SLOTS, TAG_NAME, TAGS, type Look } from '../sim/cosmetics.ts';
import { choices, defaultName, dice, FitStore, fromCode, groups, hiddenNote, MAX_NAME, regionOrder, step, toCode, wornFit, type Fit, type First, type Result } from './fits.ts';

const KEY = 'holdout.look';
export function savedLook(): Look { try { return sanitizeLook(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return sanitizeLook(null); } }
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface SquadSeat { id: number; name: string; rdy: boolean; here: boolean }
// Reading window.localStorage can itself throw, so it is only touched inside the store's own try blocks.
const storage = { getItem: (k: string) => localStorage.getItem(k), setItem: (k: string, v: string) => localStorage.setItem(k, v) };
/** What the one text box is for: naming a new fit, renaming, pasting a code in, or showing a code to copy by hand. */
type Box = { kind: 'save' | 'rename' | 'paste' | 'code'; id: string; text: string };
const FOCUS = ['data-slot', 'data-step', 'data-preset', 'data-first', 'data-random', 'data-fit', 'data-id'];
export class Locker {
  look = savedLook(); private tab: 'look' | 'loadout' = 'look'; private first: First = ''; private el: HTMLElement; private me = { rdy: false };
  private fits = new FitStore(storage); private box: Box | null = null; private menu = ''; private note = ''; private undo: { fit: Fit; index: number } | null = null;
  private onLook: (l: Look) => void; private onReady: (on: boolean) => void;
  constructor(el: HTMLElement, onLook: (l: Look) => void, onReady: (on: boolean) => void) {
    this.el = el; this.onLook = onLook; this.onReady = onReady;
    el.innerHTML = `<div class="lk-tabs"><button data-tab="look">Look</button><button data-tab="loadout">Loadout</button></div><div class="lk-body"></div>
      <div class="lk-squad coop-only"><div class="lk-status"></div><ul></ul><button class="lk-ready">Ready up</button></div>`;
    el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      if (b.dataset.tab) { this.tab = b.dataset.tab as 'look'; this.render(); }
      else if (b.dataset.fit) this.fitAction(b.dataset.fit, b.dataset.id ?? '');
      else if (b.dataset.step) this.set({ ...this.look, [b.dataset.slot!]: step(b.dataset.slot!, this.look[b.dataset.slot!], +b.dataset.step, this.first) });
      else if (b.dataset.random !== undefined) this.set(dice(this.look, this.first));
      else if (b.classList.contains('lk-ready')) this.onReady(!this.me.rdy);
    });
    el.addEventListener('change', e => {
      const s = e.target as HTMLSelectElement;
      if (s.dataset.first !== undefined) { this.first = s.value as First; this.render(); }
      else if (s.dataset.preset !== undefined) { const p = PRESETS.find(p => p.id === s.value); if (p) this.set({ ...this.look, ...p.look } as Look); }
      else if (s.dataset.slot) this.set({ ...this.look, [s.dataset.slot]: s.value });
    });
    el.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (this.box && t.dataset.box !== undefined) this.box.text = t.value; });
    // Typing a name must stay in the box: the game listens for keys on the whole window.
    el.addEventListener('keydown', e => {
      if ((e.target as HTMLElement).tagName !== 'INPUT') return; e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); this.fitAction('ok', ''); } else if (e.key === 'Escape') { e.preventDefault(); this.fitAction('cancel', ''); }
    });
    this.render();
  }
  private set(l: Look) { this.look = sanitizeLook(l); try { localStorage.setItem(KEY, JSON.stringify(this.look)); } catch { /* private window */ } this.onLook(this.look); this.render(); }
  /** Say how a change to the fits went. */
  private told(r: Result, done: string, canUndo = false) { this.note = r.ok ? done : r.why; this.undo = r.ok && canUndo ? { fit: r.fit, index: r.index } : null; return r.ok; }
  private openBox(kind: Box['kind'], id: string, text: string) {
    this.box = { kind, id, text }; this.render();
    const i = this.el.querySelector<HTMLInputElement>('[data-box]'); i?.focus(); i?.select();
  }
  private fitAction(action: string, id: string) {
    const fit = this.fits.list().find(f => f.id === id), box = this.box;
    if (action !== 'undo') { this.note = ''; this.undo = null; }
    if (action === 'new') { this.menu = ''; this.openBox('save', '', defaultName(this.look, this.fits.list())); return; }
    if (action === 'paste') { this.menu = ''; this.openBox('paste', '', ''); return; }
    if (action === 'menu') { this.menu = this.menu === id ? '' : id; this.box = null; }
    else if (action === 'cancel') this.box = null;
    else if (action === 'ok') {
      if (box?.kind === 'save') { const r = this.fits.save(box.text, this.look); if (this.told(r, 'Saved') && r.ok) { this.fits.worn = r.fit.id; this.box = null; } }
      else if (box?.kind === 'rename') { if (this.told(this.fits.rename(box.id, box.text), 'Renamed')) this.box = null; }
      else if (box?.kind === 'paste') { const got = fromCode(box.text); if (!got) this.note = 'That is not a fit code'; else if (this.told(this.fits.save(got.name, got.look), 'Added. Click it to wear it')) this.box = null; }
    } else if (action === 'undo') { if (this.undo) this.told(this.fits.restore(this.undo.fit, this.undo.index), 'Put back'); }
    else if (!fit) this.note = 'That fit was deleted in another tab';
    else if (action === 'wear') { this.fits.worn = id; this.box = null; this.menu = ''; this.set(fit.look); return; }
    else if (action === 'overwrite') { if (this.told(this.fits.overwrite(id, this.look), `${fit.name} now has this look`, true)) { this.fits.worn = id; this.menu = ''; } }
    else if (action === 'rename') { this.openBox('rename', id, fit.name); return; }
    else if (action === 'delete') { if (this.told(this.fits.remove(id), `Deleted ${fit.name}`, true)) this.menu = ''; }
    else if (action === 'copy') {
      const code = toCode(fit), byHand = () => this.openBox('code', id, code), clip = globalThis.navigator?.clipboard; // none on plain http from another machine
      if (!clip) { byHand(); return; }
      void clip.writeText(code).then(() => { this.note = 'Code copied'; this.render(); }, byHand);
    }
    this.render();
  }
  private fitsHtml() {
    const fits = this.fits.list(), worn = wornFit(fits, this.look, this.fits.worn), box = this.box;
    const act = (a: string, label: string, id = '') => `<button data-fit="${a}"${id ? ` data-id="${id}"` : ''}>${label}</button>`;
    let form = '';
    if (box) {
      const naming = box.kind === 'save' || box.kind === 'rename';
      const extra = box.kind === 'paste' ? ' placeholder="Paste a fit code"' : box.kind === 'code' ? ' readonly' : '';
      const buttons = box.kind === 'code' ? act('cancel', 'Done') : act('ok', box.kind === 'paste' ? 'Add' : 'Save') + act('cancel', 'Cancel');
      form = `<div class="lk-fit-form"><input data-box maxlength="${naming ? MAX_NAME : 4000}" value="${esc(box.text)}" aria-label="${naming ? 'Fit name' : 'Fit code'}" autocomplete="off" spellcheck="false"${extra}>${buttons}</div>`;
    }
    const rows = fits.map(f => {
      const on = worn?.id === f.id, open = this.menu === f.id;
      const wear = `<button class="lk-fit-wear${on ? ' worn' : ''}" data-fit="wear" data-id="${f.id}"${on ? ' aria-current="true"' : ''}><span>${esc(f.name)}</span>${on ? `<small>${worn!.changed ? 'changed' : 'wearing'}</small>` : ''}</button>`;
      const more = `<button class="lk-fit-more" data-fit="menu" data-id="${f.id}" aria-expanded="${open}" aria-label="Options for ${esc(f.name)}">⋯</button>`;
      return `<li>${wear}${more}${open ? `<div class="lk-fit-menu">${act('overwrite', 'Overwrite', f.id)}${act('rename', 'Rename', f.id)}${act('copy', 'Copy code', f.id)}${act('delete', 'Delete', f.id)}</div>` : ''}</li>`;
    }).join('');
    return `<section class="lk-fits" aria-label="Saved fits"><div class="lk-fit-head"><span>Saved fits</span>${act('new', 'Save this look')}${act('paste', 'Paste code')}</div>${form}${rows ? `<ul>${rows}</ul>` : ''}<div class="lk-fit-note" role="status">${this.note ? `<span>${esc(this.note)}</span>` : ''}${this.undo ? act('undo', 'Undo') : ''}</div></section>`;
  }
  private row(slot: string, label: string) {
    const cur = this.look[slot], it = choices(slot).find(i => i.id === cur)!, hidden = slot === 'primary' ? '' : hiddenNote(this.look, slot);
    const opts = groups(slot, this.first).map(g => { const o = g.items.map(i => `<option value="${i.id}"${i.id === cur ? ' selected' : ''}>${esc(i.name)}</option>`).join(''); return g.name ? `<optgroup label="${g.name}">${o}</optgroup>` : o; }).join('');
    const arrow = (d: number) => `<button class="lk-step" data-slot="${slot}" data-step="${d}" aria-label="${d < 0 ? 'Previous' : 'Next'} ${label.toLowerCase()}">${d < 0 ? '‹' : '›'}</button>`;
    return `<div class="lk-row"><span class="lk-label">${label}</span>${arrow(-1)}<select data-slot="${slot}" aria-label="${label}">${opts}</select>${arrow(1)}${it.era ? `<small><b class="t-${it.tag}">${TAG_NAME[it.tag]}</b> ${esc(it.era)}</small>` : ''}${hidden ? `<small class="lk-hidden">${esc(hidden)}</small>` : ''}</div>`;
  }
  /** Rebuilds the body. Lobby updates never come through here, so they leave an open dropdown alone. */
  render() {
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-tab]')) b.classList.toggle('on', b.dataset.tab === this.tab);
    const body = this.el.querySelector<HTMLElement>('.lk-body')!;
    // The controls are rebuilt, so put focus and both scroll positions back where the player left them.
    const at = globalThis.document?.activeElement, had = at && this.el.contains(at) ? FOCUS.flatMap(a => at.hasAttribute(a) ? [`[${a}="${at.getAttribute(a)}"]`] : []).join('') : '';
    const top = body.scrollTop, listTop = body.querySelector?.('.lk-fits ul')?.scrollTop ?? 0;
    if (this.tab === 'look') {
      const kits = regionOrder(this.first).map(t => { const of = PRESETS.filter(p => p.tag === t); return of.length ? `<optgroup label="${TAG_NAME[t]}">${of.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</optgroup>` : ''; }).join('');
      body.innerHTML = this.fitsHtml() + `<div class="lk-row lk-kits"><span class="lk-label">Kit</span><select data-preset aria-label="Full kit"><option value="">Wear a full kit…</option>${kits}</select><button data-random class="lk-step" title="Random gear" aria-label="Random gear">⚄</button></div>
        <div class="lk-row lk-first"><span class="lk-label">Show first</span><select data-first aria-label="Region to show first"><option value="">No preference</option>${TAGS.map(t => `<option value="${t}"${this.first === t ? ' selected' : ''}>${TAG_NAME[t]}</option>`).join('')}</select><small>Listed at the top, and the dice picks from it. Nothing is hidden.</small></div>`
        + SLOTS.map(s => this.row(s.id, s.name)).join('');
    } else {
      body.innerHTML = this.row('primary', 'Primary') + ['Sidearm', 'Throwable'].map(n => `<div class="lk-row lk-locked"><span class="lk-label">${n}</span><span>Coming soon</span></div>`).join('')
        + '<p class="lk-note">Your survivor holds this gun at camp. Starting the run with your picks is coming in a later update; for now everyone still starts with what the world gives them.</p>';
    }
    body.scrollTop = top; const list = body.querySelector?.('.lk-fits ul'); if (list) list.scrollTop = listTop;
    if (had) this.el.querySelector<HTMLElement>(had)?.focus({ preventScroll: true });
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
