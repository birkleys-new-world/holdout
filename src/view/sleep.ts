// What sleeping looks and sounds like from here: the dark screen with the clock going, the blur of being woken, and where a sleeper lies.
import { yawOf } from '../sim/builds.ts';
import { SLEEP } from '../sim/config.ts';
import type { Player } from '../sim/player.ts';
import type { Sim, SimEvent } from '../sim/sim.ts';
import { settings } from '../settings.ts';
import type { Audio } from './audio.ts';

/** Where somebody asleep is drawn: the middle of their bed, which way it points (feet towards +yaw) and how high they lie. */
export interface Bed { x: number; z: number; yaw: number; h: number; slung: boolean }
export function bedOf(sim: Sim, q: Player): Bed | null {
  const b = q.sleep > 0 && q.alive ? sim.builds.list.get(q.sleep) : undefined; if (!b) return null;
  const slung = b.kind === 'hammock'; return { x: b.x, z: b.z, yaw: yawOf(b.kind, b.turn), h: slung ? 0.56 : 0.46, slung };
}
/** "Ann is asleep", "Ann and Ben are asleep". Empty when nobody else is. */
export function sleepers(sim: Sim, p: Player) {
  const l = [...sim.players.values()].filter(q => q !== p && q.alive && q.sleep > 0).map(q => q.name); if (!l.length) return '';
  return `${l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]} ${l.length > 1 ? 'are' : 'is'} asleep`;
}
export const faster = (sim: Sim) => sim.rate > 1.05 ? `Time runs ${Math.round(sim.rate * 10) / 10}× faster` : '';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export class SleepView {
  /** Seconds of blurred sight left. */ private blur = 0; private html = ''; private px = 0; private working = false;
  private audio: Audio;
  constructor(audio: Audio) { this.audio = audio; }
  /** The sleep events, for our own player. */
  onEvent(e: SimEvent, id: number) {
    const s = e as unknown as { t: string; p?: number; why?: string }; if (s.p !== id) return;
    if (s.t === 'asleep') { this.blur = 0; this.audio.lieDown(); }
    else if (s.t === 'wake') { const startled = s.why === 'noise' || s.why === 'hurt'; this.blur = s.why === 'rested' ? 0 : startled ? SLEEP.groggy : SLEEP.up; this.audio.wake(startled); }
  }
  /** Every frame. view: the canvas the world is drawn on. */
  update(sim: Sim, p: Player, dt: number, playing: boolean, view: HTMLElement) {
    const down = p.alive && p.sleep > 0, on = down && playing, el = document.getElementById('sleep')!;
    this.audio.dozing = down;
    el.classList.toggle('show', on); document.body.classList.toggle('dozing', on);
    if (on) {
      const h = Math.floor(sim.hour), m = Math.floor(sim.hour % 1 * 6) * 10, who = sleepers(sim, p), fast = faster(sim);
      const html = `<b>${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}</b><span>${sim.phase === 'night' ? 'Night' : 'Day'} ${sim.day}</span>${who || fast ? `<small>${[esc(who), fast].filter(Boolean).join(' · ')}</small>` : ''}<em>Any key to get up</em>`;
      if (html !== this.html) el.innerHTML = settings.tags(this.html = html);
    }
    // A clouded head: sight swims for a few seconds after being woken. Only touch the style when it changes, and clear it after.
    this.blur = Math.max(0, this.blur - dt);
    const px = down || !p.alive ? 0 : Math.round(Math.min(1, Math.max(this.blur, p.groggy) / SLEEP.groggy) * 10) / 2;
    if (px !== this.px) view.style.filter = (this.px = px) ? `blur(${px}px)` : '';
    const work = /surg|operat/.test(p.action?.kind ?? ''); if (work && !this.working) this.audio.surgery(); this.working = work;
  }
}
