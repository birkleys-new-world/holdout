// The strip along the top of the screen: which way you are looking, and which way your markers are.
import { flat } from '../sim/levels.ts';
import type { Player } from '../sim/player.ts';
import { lost } from '../sim/rescue.ts';
import type { Sim } from '../sim/sim.ts';
import { opt } from '../settings.ts';
import { badge, type Icon } from './mapicons.ts';
import { TEAM } from './team.ts';
import { cardsNow, questMarks } from './questlog.ts';

const W = 460, H = 50, /** how much of the horizon fits on it */ SPAN = Math.PI * 1.1, NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], TAU = Math.PI * 2;
const wrap = (a: number) => a - TAU * Math.round(a / TAU);
export class Compass {
  private cv = document.getElementById('compass') as HTMLCanvasElement; private h = NaN; private on = false;
  update(sim: Sim, p: Player, dt: number, playing: boolean) {
    const show = playing && opt('compass') && p.alive && !document.body.classList.contains('scoped'); if (show !== this.on) { this.on = show; this.cv.classList.toggle('show', show); } if (!show) return;
    // Clockwise from north; eased, so that flicking the mouse about doesn't make it jump.
    const to = Math.PI - p.yaw; this.h = Number.isNaN(this.h) ? to : this.h + wrap(to - this.h) * Math.min(1, dt * 9);
    const k = Math.min(devicePixelRatio, opt('simple') ? 1 : 2) * opt('hud') / 100, w = Math.round(W * k), h = Math.round(H * k), g = this.cv.getContext('2d')!; if (this.cv.width !== w) { this.cv.width = w; this.cv.height = h; }
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    const at = (b: number) => W / 2 + wrap(b - this.h) / SPAN * W, fade = (x: number) => Math.max(0, Math.min(1, Math.min(x, W - x) / 60));
    const write = (t: string, x: number, y: number, size: number, c: string, weight = 600) => { g.font = `${weight} ${size}px Bahnschrift, "Roboto Condensed", sans-serif`; g.lineWidth = 3; g.strokeStyle = 'rgba(10,11,8,.7)'; g.strokeText(t, x, y); g.fillStyle = c; g.fillText(t, x, y); };
    for (let i = 0; i < 24; i++) { const x = at(i * TAU / 24); if (x < 0 || x > W) continue; g.globalAlpha = fade(x); if (i % 3 === 0) write(NAMES[i / 3], x, 9, i % 6 ? 11 : 15, i ? '#e6e1d1' : '#f0b35a'); else { g.fillStyle = '#e6e1d1aa'; g.fillRect(x - 0.75, 6, 1.5, 6); } }
    g.globalAlpha = 1; g.fillStyle = '#f0b35a'; g.beginPath(); g.moveTo(W / 2, 20); g.lineTo(W / 2 - 4, 16); g.lineTo(W / 2 + 4, 16); g.fill();

    const px = flat(p.x), l: { b: number; d: number; icon?: Icon; ink?: string; keep?: boolean }[] = [], add = (o: { x: number; z: number }, icon?: Icon, ink?: string, keep = false) => { const dx = flat(o.x) - px, dz = o.z - p.z, d = Math.hypot(dx, dz); if (d > 5) l.push({ b: Math.atan2(dx, -dz), d, icon, ink, keep }); };
    for (const m of sim.atlas.marks) add(m, m.kind, TEAM[m.p]?.ink, m.kind === 'home');
    if (sim.dropMark && !sim.containers.some(c => c.kind === 'airdrop' && c.searched && c.x === sim.dropMark!.x)) add(sim.dropMark, 'drop');
    if (sim.missions.cur) add(sim.missions.goal(sim.missions.cur), 'mission', undefined, true);
    for (const m of questMarks(cardsNow(sim))) add(m, m.main ? 'mainquest' : 'sidequest', undefined, m.main); // the main one waits at the end of the strip
    if (lost(sim).length && sim.radios.length) add(sim.radios.reduce((a, b) => Math.hypot(b.x - px, b.z - p.z) < Math.hypot(a.x - px, a.z - p.z) ? b : a), 'radio');
    for (const q of sim.players.values()) if (q !== p && q.alive && !q.away) add(q, undefined, TEAM[q.id]?.ink);
    // Far ones first, so the nearest lie on top. Home waits at the end of the strip when it is behind you.
    const said: number[] = []; l.sort((a, b) => a.d - b.d); const spots = l.map(o => { let x = at(o.b); const out = x < 12 || x > W - 12; if (out && !o.keep) return null; x = Math.max(12, Math.min(W - 12, x)); const tell = !said.some(s => Math.abs(s - x) < 34); if (tell) said.push(x); return { o, x, tell, a: o.keep ? 1 : fade(x) }; });
    for (const s of spots.reverse()) if (s) { g.globalAlpha = s.a; if (s.o.icon) badge(g, s.o.icon, s.x, 29, 7.5, s.o.ink); else { g.fillStyle = s.o.ink ?? '#fff'; g.strokeStyle = '#15170f'; g.lineWidth = 1.5; g.beginPath(); g.arc(s.x, 29, 5, 0, 6.29); g.fill(); g.stroke(); } if (s.tell) write(s.o.d < 1000 ? `${Math.round(s.o.d)} m` : `${(s.o.d / 1000).toFixed(1)} km`, Math.max(16, Math.min(W - 16, s.x)), 44, 11, '#e6e1d1'); }
    g.globalAlpha = 1;
  }
}
