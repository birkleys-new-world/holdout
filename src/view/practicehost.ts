// Practice beside the menu: this same page in a frame under a slim bar, so the lobby stays connected. Dropping the frame frees everything it held.
import type { PracticeMode } from '../sim/practice.ts';
import type { SquadSeat } from './locker.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
type Hooks = { ready(on: boolean): void; opened(): void; closed(): void };

export class PracticeHost {
  private el: HTMLElement | null = null; private frame: HTMLIFrameElement | null = null; private seats: SquadSeat[] = []; private you = 0; private go = 0; private playing = false;
  private on: Hooks; private coop: boolean;
  constructor(coop: boolean, on: Hooks) {
    this.coop = coop; this.on = on;
    addEventListener('message', e => { if (this.frame && e.origin === location.origin && e.source === this.frame.contentWindow && e.data?.holdout === 'practice' && e.data.t === 'leave') this.close(); });
    addEventListener('focus', () => this.focus()); // back from another window: keys belong to the game
  }
  get isOpen() { return !!this.el; }
  private focus() { this.frame?.focus(); this.frame?.contentWindow?.focus(); }
  open(mode: PracticeMode) {
    if (this.el) return;
    const el = this.el = document.createElement('div'); el.id = 'phost';
    el.innerHTML = `<div class="pbar"><button class="second" data-back>${this.coop ? 'Back to camp' : 'Back to menu'}</button><span class="who"></span><span class="count"></span><button class="second ready" hidden>Ready</button></div>`;
    const f = this.frame = document.createElement('iframe'); f.title = 'Practice'; f.allow = 'fullscreen; autoplay'; f.src = `${location.pathname}#practice=${mode}`;
    f.addEventListener('load', () => this.focus());
    const bar = el.firstElementChild as HTMLElement;
    bar.addEventListener('mousedown', e => e.preventDefault()); // a click on the bar leaves the keyboard in the game
    bar.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return; b.blur();
      if (b.dataset.back !== undefined) { this.close(); return; }
      this.on.ready(!this.seats.find(s => s.id === this.you)?.rdy); this.focus(); // the server's answer redraws this and the locker alike
    });
    el.append(f); document.body.append(el); this.draw(); (document.activeElement as HTMLElement | null)?.blur(); this.on.opened(); this.focus();
  }
  close() {
    if (!this.el) return;
    this.el.remove(); this.el = this.frame = null; window.focus(); this.on.closed();
  }
  /** Lobby state from the server, kept even while closed. go: ticks until the game starts, 0 if not counting down. */
  squad(seats: SquadSeat[], you: number, go: number, playing: boolean) { this.seats = seats; this.you = you; this.go = go; this.playing = playing; this.draw(); }
  private draw() {
    const el = this.el; if (!el || !this.seats.length) return;
    const me = this.seats.find(s => s.id === this.you), btn = el.querySelector<HTMLButtonElement>('.ready')!;
    el.querySelector('.who')!.innerHTML = this.seats.filter(s => s.here).map(s => `<span class="${s.rdy ? 'rdy' : ''}">${s.rdy ? '✓' : '·'} ${esc(s.name)}${s.id === this.you ? ' <small>you</small>' : ''}</span>`).join('');
    el.querySelector('.count')!.textContent = this.playing ? 'Game in progress' : this.go > 0 ? `Starting in ${Math.ceil(this.go / 60)}` : '';
    btn.hidden = false; btn.disabled = this.playing; btn.textContent = me?.rdy ? 'Not ready' : 'Ready'; btn.classList.toggle('on', !!me?.rdy);
  }
}
