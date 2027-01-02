// Practice on screen: the lesson card, the marker to where a lesson wants you, and the range panel. It draws PracticeView and passes clicks back.
import * as THREE from 'three';
import { settings } from '../settings.ts';
import { TIERS, WEAPONS, type GunId } from '../sim/config.ts';
import { flat } from '../sim/levels.ts';
import type { Practice, PracticeMode, PracticeView, TargetKind } from '../sim/practice.ts';

/** `#practice=tutorial` or `#practice=range` in the address. Anything else after practice= is the tutorial; null for the normal game. */
export function practiceHash(hash: string): PracticeMode | null { const m = /[#&]practice=(\w*)/.exec(hash); return m ? m[1] === 'range' ? 'range' : 'tutorial' : null; }
export const accuracy = (hits: number, shots: number) => shots > 0 ? Math.min(100, Math.round(hits * 100 / shots)) : 0;
/** Where the marker goes for a point at (nx, ny) in the camera's -1..1 square: on it, or held at the edge on the line from the middle. `angle` points the way, 0 right, clockwise. */
export function edge(nx: number, ny: number, behind: boolean, w: number, h: number, pad: { top: number; bottom: number; side: number }) {
  const cx = w / 2, cy = h / 2; let dx = (behind ? -nx : nx) * cx, dy = (behind ? ny : -ny) * cy;
  if (behind && Math.hypot(dx, dy) < 1) dy = cy; // dead astern: point down
  const kx = dx ? (cx - pad.side) / Math.abs(dx) : Infinity, ky = dy ? (cy - (dy < 0 ? pad.top : pad.bottom)) / Math.abs(dy) : Infinity, k = Math.min(kx, ky), off = behind || k < 1;
  if (off && k < Infinity) { dx *= k; dy *= k; }
  return { x: Math.round(cx + dx), y: Math.round(cy + dy), off, angle: Math.round(Math.atan2(dy, dx) * 180 / Math.PI) || 0 };
}

const v = new THREE.Vector3();
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Lesson text with the player's own keys in it. */
const keyed = (s: string) => settings.words(settings.tags(s));

export class PracticeScreen {
  private card = document.createElement('div'); private mark = document.createElement('div'); private was = ''; private at = ''; private practice: Practice;
  constructor(practice: Practice, on: { switchTo(m: PracticeMode): void; leave(): void }) {
    this.practice = practice; this.card.id = 'pcard'; this.mark.id = 'pmark'; this.mark.innerHTML = '<i></i><span></span>'; document.body.append(this.card, this.mark);
    this.card.addEventListener('mousedown', e => e.preventDefault()); // never takes the keyboard, so Space can't press a button again
    this.card.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return; b.blur(); const d = b.dataset;
      if (d.gun) practice.gun(d.gun as GunId); else if (d.targets) practice.setTargets(d.targets as TargetKind); else if (d.goto) practice.goto(+d.goto);
      else if (d.do === 'skip') practice.skip(); else if (d.do === 'back') practice.back(); else if (d.do === 'reset') practice.reset();
      else if (d.do === 'range') on.switchTo('range'); else if (d.do === 'leave') on.leave();
    });
  }
  /** The keys changed: write it all again. */
  refresh() { this.was = ''; }
  /** Every frame. Touches the page only when something on it changed. */
  update(gun: GunId, cam: THREE.Camera, me: { x: number; z: number }, map: boolean) {
    const s = this.practice.view(), { goal, ...shown } = s, now = JSON.stringify(shown) + gun;
    if (now !== this.was) { this.was = now; const top = this.card.scrollTop; this.card.innerHTML = s.mode === 'range' ? this.range(s, gun) : this.lesson(s); this.card.classList.toggle('done', s.mode === 'tutorial' && s.ticked); this.card.scrollTop = top; }
    this.card.classList.toggle('aside', map); // the map takes the right of the screen
    let at = '', x = 0, y = 0, angle = 0, off = false, far = 0;
    if (goal && !map) {
      v.set(flat(goal.x), 0.6, goal.z).applyMatrix4(cam.matrixWorldInverse); const behind = v.z > 0; v.applyMatrix4(cam.projectionMatrix);
      ({ x, y, off, angle } = edge(v.x, v.y, behind, innerWidth, innerHeight, { top: 74, bottom: 180, side: 44 }));
      far = Math.round(Math.hypot(flat(goal.x) - flat(me.x), goal.z - me.z)); at = `${x},${y},${off},${angle},${far}`;
    }
    if (at === this.at) return; this.at = at; const m = this.mark; m.classList.toggle('show', !!at); if (!at) return;
    m.classList.toggle('off', off); m.style.transform = `translate(${x}px, ${y}px)`; (m.firstChild as HTMLElement).style.transform = `rotate(${off ? angle + 45 : 45}deg)`; m.lastChild!.textContent = far > 2 ? `${far} m` : '';
  }
  private lesson(s: PracticeView) {
    if (s.finished) return `<h2>That is everything. Stay as long as you like.</h2>${this.chapters(s)}<div class="pb"><button data-do="range">Shooting range</button><button data-do="leave">Leave</button></div>`;
    return `<div class="pk">Lesson ${s.index + 1} of ${s.total}</div><h2>${s.ticked ? '✓ ' : ''}${esc(s.title)}</h2><p>${keyed(s.text)}</p>${s.of > 1 ? `<div class="pn">${s.n} of ${s.of}</div>` : ''}
      <div class="pb"><button data-do="back"${s.index ? '' : ' disabled'}>Back</button><button data-do="skip">Skip</button></div>${this.chapters(s)}<div class="pk">${keyed('<kbd>Esc</kbd>')} to pause or leave</div>`;
  }
  private chapters(s: PracticeView) {
    return `<div class="pch">${s.chapters.map(c => `<button data-goto="${c.at}" class="${!s.finished && s.index >= c.at && s.index < c.at + c.count ? 'on' : c.done >= c.count ? 'all' : ''}">${esc(c.name)} <small>${c.done}/${c.count}</small></button>`).join('')}</div>`;
  }
  private range(s: PracticeView, gun: GunId) {
    const q = s.score, b = (d: string, on: boolean, text: string) => `<button ${d} class="${on ? 'on' : ''}">${text}</button>`;
    return `<h2>Shooting range</h2>${Object.entries(TIERS).map(([t, name]) => `<div class="pk">${name}</div><div class="pg">${WEAPONS.filter(w => w.tier === +t).map(w => b(`data-gun="${w.id}" title="${esc(w.job)}"`, w.id === gun, esc(w.name))).join('')}</div>`).join('')}
      <div class="pb">${b('data-targets="still"', s.targets === 'still', 'Still targets')}${b('data-targets="moving"', s.targets === 'moving', 'Moving targets')}</div>
      <dl>${[['Shots', q.shots], ['Hits', q.hits], ['Accuracy', `${accuracy(q.hits, q.shots)}%`], ['Heads', q.heads], ['Best run', q.best]].map(([k, n]) => `<dt>${k}</dt><dd>${n}</dd>`).join('')}</dl>
      <div class="pb"><button data-do="reset">Reset score</button></div><div class="pk">${keyed('<kbd>Esc</kbd>')} to pause or leave</div>`;
  }
}
