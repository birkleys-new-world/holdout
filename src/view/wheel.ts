// The item wheel (hold Q) and the throwables wheel (hold G): pick with the mouse or the scroll wheel, let go to choose.
import type { ItemId } from '../sim/items.ts';
import { countOf, ITEMS } from '../sim/items.ts';
import { isPlaceable } from '../sim/builds.ts';
import { CARE } from '../sim/injuries.ts';
import type { Player } from '../sim/player.ts';
import { iconOf } from './icons.ts';
import { NOTE } from './pack.ts';
import { placeables } from './panels.ts';

export type WheelKind = 'items' | 'throw';
/** Everything you can throw. A new kind of grenade only needs adding here. */
export const THROWS: ItemId[] = ['frag', 'molotov', 'bottle'];
const R = 190, IN = 78, DEAD = 34; // outer and inner radius; how far the mouse moves before it picks
export class Wheel {
  kind: WheelKind | null = null; at = -1; slots: ItemId[] = []; private x = 0; private y = 0; private html = '';
  private el = document.getElementById('wheel')!;
  /** Opens it. Returns why not when there is nothing to show. `on` is picked to start with. */
  open(kind: WheelKind, p: Player, on: ItemId | null = null): string | null {
    this.slots = kind === 'throw' ? THROWS : [...(Object.keys(CARE) as ItemId[]).filter(i => countOf(p.inv, i)), ...placeables(p)];
    if (!this.slots.length) return 'Nothing to use: no medicine or defences in your pack';
    this.kind = kind; this.x = this.y = 0; this.at = on ? this.slots.indexOf(on) : -1; return null;
  }
  move(dx: number, dy: number) {
    this.x += dx; this.y += dy; const l = Math.hypot(this.x, this.y); if (l > 110) { this.x *= 110 / l; this.y *= 110 / l; }
    if (l < DEAD) return; const n = this.slots.length; this.at = Math.round((Math.atan2(this.x, -this.y) / (Math.PI * 2) + 1) * n) % n;
  }
  scroll(d: number) { const n = this.slots.length; this.at = this.at < 0 ? d > 0 ? 0 : n - 1 : (this.at + d + n) % n; this.x = this.y = 0; }
  cancel() { this.kind = null; }
  /** Let go: what was picked, if anything. */
  close(): ItemId | null { const s = this.kind ? this.slots[this.at] ?? null : null; this.kind = null; return s; }

  update(p: Player) {
    this.el.classList.toggle('show', !!this.kind); if (!this.kind) return;
    const n = this.slots.length, step = Math.PI * 2 / n, pt = (r: number, a: number) => `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`;
    const parts = this.slots.map((id, i) => {
      const a = i * step, gap = 0.018, b = a - step / 2 + gap, c = a + step / 2 - gap, big = +(step - gap * 2 > Math.PI), k = countOf(p.inv, id), m = (R + IN) / 2, x = Math.sin(a) * m, y = -Math.cos(a) * m;
      return `<g class="${i === this.at ? 'on' : ''}${k ? '' : ' none'}${id in CARE ? ' med' : ''}"><path d="M${pt(R, b)}A${R} ${R} 0 ${big} 1 ${pt(R, c)}L${pt(IN, c)}A${IN} ${IN} 0 ${big} 0 ${pt(IN, b)}Z"/><svg x="${x - 17}" y="${y - 24}" width="34" height="34" viewBox="0 0 20 20">${iconOf(id)}</svg><text x="${x}" y="${y + 28}">${k}</text></g>`;
    }).join('');
    const id = this.slots[this.at] as ItemId | undefined, html = `<svg viewBox="-200 -200 400 400"><circle r="${IN - 4}"/>${parts}</svg><div>${id ? `<b>${ITEMS[id].name}</b><span>${countOf(p.inv, id) ? isPlaceable(id) ? 'Let go, then click to place it' : NOTE[id].replace(/ Throw with.*/, '') : 'You have none'}</span>` : `<span>${this.kind === 'throw' ? 'Pick what G throws' : 'Pick an item'}</span>`}</div>`;
    if (html !== this.html) this.el.innerHTML = this.html = html;
  }
}
