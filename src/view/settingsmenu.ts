// The settings screen: tabs down the side, a search bar over everything, and keys you click to change.
// It draws whatever is in SETTINGS and ACTIONS, so new ones show up by themselves.
import { ACTIONS, IDS, keyName, score, settings, SETTINGS, TABS, unusable, type Action, type Id, type Setting, type Tab } from '../settings.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const TAB = Object.fromEntries(TABS) as Record<Tab, string>;

export class SettingsMenu {
  private tab: Tab = 'sound'; private q = ''; private waiting: string | null = null; private note = ''; private find!: HTMLInputElement;
  /** Called after a slider is let go, to play a sample of what it changed. */
  onTry: (id: Id) => void = () => {};
  private el: HTMLElement;
  constructor(el: HTMLElement) {
    this.el = el; el.innerHTML = `<div class="set-box" role="dialog" aria-label="Settings"><header><h2>Settings</h2><input id="setfind" type="search" placeholder="Search settings and keys" autocomplete="off" spellcheck="false" aria-label="Search settings and keys"><button class="second" data-do="close">Done</button></header><nav></nav><main></main></div>`;
    this.find = el.querySelector('#setfind')!; this.find.addEventListener('input', () => { this.q = this.find.value.trim(); this.note = ''; this.draw(); el.querySelector('main')!.scrollTop = 0; });
    el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (!b) return; const id = b.dataset.id as Id;
      switch (b.dataset.do) {
        case 'close': this.close(); return;
        case 'tab': this.tab = id as unknown as Tab; this.q = this.find.value = ''; this.note = ''; el.querySelector('main')!.scrollTop = 0; break;
        case 'switch': settings.set(id, !settings.get(id) as never); break;
        case 'pick': settings.set(id, b.dataset.v as never); break;
        case 'undo': settings.set(id, SETTINGS[id].def as never); break;
        case 'key': this.waiting = id; this.note = ''; break;
        case 'home': this.put(id, id); break;
        case 'reset': settings.reset(id as unknown as Tab); this.note = `${TAB[id as unknown as Tab]} put back to how it started.`; break;
        case 'full': void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); return;
      }
      this.draw();
    });
    el.addEventListener('input', e => { const s = e.target as HTMLInputElement; if (s.type !== 'range') return; settings.set(s.dataset.id as Id, +s.value as never); this.live(s); });
    el.addEventListener('change', e => { const s = e.target as HTMLInputElement; if (s.type === 'range') { this.onTry(s.dataset.id as Id); this.draw(); } });
    document.addEventListener('fullscreenchange', () => { if (this.open) this.draw(); });
    // While waiting for a key, whatever comes next is it. Caught first, so nothing else reacts to the press.
    addEventListener('keydown', e => {
      if (!this.open) return;
      if (this.waiting) { e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; if (e.code === 'Escape') { this.waiting = null; this.draw(); } else this.put(this.waiting, e.code); return; }
      if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (this.q) { this.q = this.find.value = ''; this.draw(); this.find.focus(); } else this.close(); }
      else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') { e.preventDefault(); this.find.focus(); this.find.select(); }
    }, true);
    addEventListener('mousedown', e => { if (!this.open || !this.waiting) return; e.preventDefault(); e.stopImmediatePropagation(); const a = this.waiting; this.eat = true; this.put(a, 'Mouse' + e.button); }, true);
    for (const t of ['click', 'mouseup', 'auxclick'] as const) addEventListener(t, e => { if (this.eat) { e.preventDefault(); e.stopImmediatePropagation(); if (t !== 'mouseup') this.eat = false; else setTimeout(() => { this.eat = false; }); } }, true);
  }
  private eat = false;
  get open() { return this.el.classList.contains('show'); }
  show() { this.q = this.find.value = ''; this.note = ''; this.waiting = null; this.el.classList.add('show'); this.draw(); this.find.focus(); }
  close() { this.waiting = null; this.el.classList.remove('show'); }
  private put(a: string, code: string) {
    const no = unusable(code); this.waiting = null; const me = ACTIONS.find(x => x.key === a)!;
    if (no) this.note = `${no} Pick another key.`;
    else { const other = settings.bind(a, code); this.note = other ? `${me.name} is now ${keyName(code)}. ${other.name} had it, so that moved to ${keyName(settings.keyOf(other.key))}.` : `${me.name} is now ${keyName(code)}.${/^Control/.test(code) ? ' Careful: in a browser, Ctrl+W closes the tab.' : ''}`; }
    this.draw();
  }
  private live(s: HTMLInputElement) { const v = s.parentElement!.querySelector('output'); if (v) v.textContent = `${s.value}%`; const t = SETTINGS[s.dataset.id as Id] as { min: number; max: number }; s.style.setProperty('--at', `${(+s.value - t.min) / (t.max - t.min) * 100}%`); }
  private row(id: Id) {
    const s: Setting = SETTINGS[id], v = settings.get(id); let c = '';
    if (s.kind === 'slide') c = `<input type="range" data-id="${id}" min="${s.min}" max="${s.max}" step="${s.step}" value="${v}" aria-label="${esc(s.name)}" style="--at:${((v as number) - s.min) / (s.max - s.min) * 100}%"><output>${v}%</output>`;
    else if (s.kind === 'switch') c = `<button class="tog${v ? ' on' : ''}" data-do="switch" data-id="${id}" role="switch" aria-checked="${v}" aria-label="${esc(s.name)}"><i></i></button>`;
    else c = `<span class="seg">${Object.entries(s.of).filter(([k]) => k !== 'custom' || v === 'custom').map(([k, n]) => `<button data-do="pick" data-id="${id}" data-v="${k}" class="${k === v ? 'on' : ''}" aria-pressed="${k === v}">${n}</button>`).join('')}</span>`;
    return `<div class="set-row"><span><b>${esc(s.name)}</b><small>${esc(s.note)}</small></span><span class="ctl">${c}</span><button class="undo" data-do="undo" data-id="${id}" title="Put back"${settings.changed(id) ? '' : ' hidden'} aria-label="Put ${esc(s.name)} back">↺</button></div>`;
  }
  private keyRow(a: Action) {
    const k = settings.keyOf(a.key), w = this.waiting === a.key;
    return `<div class="set-row key"><span><b>${esc(a.name)}</b></span><span class="ctl"><button class="bind${w ? ' on' : ''}" data-do="key" data-id="${a.key}" aria-label="Change the key for ${esc(a.name)}">${w ? 'Press a key' : esc(keyName(k))}</button></span><button class="undo" data-do="home" data-id="${a.key}" title="Put back"${k !== a.key ? '' : ' hidden'} aria-label="Put ${esc(a.name)} back">↺</button></div>`;
  }
  private full() { return `<div class="set-row"><span><b>Full screen</b><small>Esc leaves it.</small></span><span class="ctl"><button class="tog${document.fullscreenElement ? ' on' : ''}" data-do="full" role="switch" aria-checked="${!!document.fullscreenElement}" aria-label="Full screen"><i></i></button></span><span></span></div>`; }
  private draw() {
    const nav = this.el.querySelector('nav')!, main = this.el.querySelector('main')!, held = document.activeElement as HTMLElement | null, was = held && main.contains(held) ? [held.dataset.do ?? '', held.dataset.id ?? '', held.dataset.v ?? ''] : null;
    nav.innerHTML = TABS.map(([t, n]) => `<button data-do="tab" data-id="${t}" class="${!this.q && t === this.tab ? 'on' : ''}">${n}</button>`).join('');
    let out = `<p class="set-note" role="status">${this.waiting ? 'Press the new key or mouse button. Esc cancels.' : esc(this.note)}</p>`;
    if (this.q) {
      const hits: { n: number; g: string; h: string }[] = [];
      for (const id of IDS) { const s: Setting = SETTINGS[id], n = score(this.q, s.name, `${s.note} ${s.words ?? ''} ${TAB[s.tab]} ${s.kind === 'pick' ? Object.values(s.of).join(' ') : ''}`); if (n) hits.push({ n, g: TAB[s.tab], h: this.row(id) }); }
      const f = score(this.q, 'Full screen', 'fullscreen window borderless graphics'); if (f) hits.push({ n: f, g: TAB.graphics, h: this.full() });
      for (const a of ACTIONS) { const n = score(this.q, a.name, `${a.words ?? ''} ${a.group} keys controls binding`, keyName(settings.keyOf(a.key))); if (n) hits.push({ n: n - 0.5, g: TAB.keys, h: this.keyRow(a) }); }
      hits.sort((a, b) => b.n - a.n); const groups = new Map<string, string[]>(); for (const h of hits) { const l = groups.get(h.g); if (l) l.push(h.h); else groups.set(h.g, [h.h]); }
      out += [...groups].map(([g, l]) => `<h3>${g}</h3>${l.join('')}`).join('') || `<p class="set-none">Nothing matches "${esc(this.q)}". Try a simpler word, like "sound", "lag" or the name of a key.</p>`;
    } else {
      if (this.tab === 'keys') { let g = ''; out += '<p class="set-none">Click a key to change it. The mouse wheel zooms, and Esc always pauses.</p>'; for (const a of ACTIONS) { if (a.group !== g) out += `<h3>${g = a.group}</h3>`; out += this.keyRow(a); } }
      else { if (this.tab === 'graphics') out += this.full(); for (const id of IDS) if (SETTINGS[id].tab === this.tab) out += this.row(id); }
      out += `<button class="second set-reset" data-do="reset" data-id="${this.tab}">Reset ${TAB[this.tab].toLowerCase()}</button>`;
    }
    const top = main.scrollTop; main.innerHTML = out; main.scrollTop = top;
    if (was) [...main.querySelectorAll<HTMLElement>('[data-id]')].find(x => (x.dataset.do ?? '') === was[0] && x.dataset.id === was[1] && (x.dataset.v ?? '') === was[2])?.focus({ preventScroll: true });
  }
}
