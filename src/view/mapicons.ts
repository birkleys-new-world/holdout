// Small pictures for the map and the compass, drawn in a 24 x 24 box. Holes are cut with the even-odd rule.
import type { MarkKind } from '../sim/atlas.ts';

export type Icon = MarkKind | 'drop' | 'radio' | 'car' | 'mission' | 'mainquest' | 'sidequest';
export const ICONS: Record<Icon, { d: string; ink: string }> = {
  home: { ink: '#2c5a7a', d: 'M3 11 12 3l9 8v10h-6v-6H9v6H3z' },
  stash: { ink: '#76552a', d: 'M4 5h16l1 4.5H3zM3 11h7v3h4v-3h7v9H3z' },
  bench: { ink: '#64472c', d: 'M2 6h20v4.5H2zM4 12h3v9H4zM17 12h3v9h-3zM8.5 14h7v2.5h-7z' },
  power: { ink: '#a86f14', d: 'M13.5 2 4 14h6l-1.5 8L19 9.5h-7z' },
  garage: { ink: '#46565f', d: 'M5 10l2-5h10l2 5 2 1.5V18h-2v2.5h-3V18H8v2.5H5V18H3v-6.5zM7.5 10h9l-1.3-3.2H8.8z' },
  meet: { ink: '#37693f', d: 'M5 2h2v20H5zM8 3h12l-4 4.5 4 4.5H8z' },
  loot: { ink: '#93701f', d: 'M12 2l3 6.5 7 .8-5.2 4.8L18.3 21 12 17.5 5.7 21l1.5-6.9L2 9.3l7-.8z' },
  danger: { ink: '#a3291d', d: 'M12 2 23 21H1zM10.8 9v6h2.4V9zM10.8 16.5v2.3h2.4v-2.3z' },
  pin: { ink: '#5c4270', d: 'M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z' },
  drop: { ink: '#b5501f', d: 'M2 11C2 5 6.5 2 12 2s10 3 10 9l-5-1.5-5 1.5-5-1.5zM8 16h8v6H8zM5 11.8l1-.3 4 4H8.6zM19 11.8l-1-.3-4 4h1.4z' },
  car: { ink: '#7a3b2a', d: 'M2 13l2-1.5L6.5 7h9l3.5 4.5 3 1V17h-2.2a2.6 2.6 0 0 1-5.2 0H9.4a2.6 2.6 0 0 1-5.2 0H2zM7.5 8.6 6 11.5h4.6V8.6zM12.2 8.6v2.9h4.4l-2-2.9z' },
  mission: { ink: '#8e1f16', d: 'M12 1.5 22.5 12 12 22.5 1.5 12zM10.7 6.5v7h2.6v-7zM10.7 15.2v2.5h2.6v-2.5z' },
  mainquest: { ink: '#b02a1c', d: 'M12 1a11 11 0 1 1 0 22 11 11 0 0 1 0-22zm0 3.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z' },
  sidequest: { ink: '#2f6f66', d: 'M5 2h14v20l-7-5-7 5z' },
  radio: { ink: '#3f5a48', d: 'M6 8h12v14H6zM15 1h2v7h-2zM8.5 10.5v4h7v-4zM8.5 17v2h7v-2z' },
};
const paths = new Map<Icon, Path2D>();
/** The picture on a round badge, centred. edge: the colour of its rim. */
export function badge(g: CanvasRenderingContext2D, k: Icon, x: number, y: number, r: number, edge = '#efe5c9') {
  let p = paths.get(k); if (!p) paths.set(k, p = new Path2D(ICONS[k].d));
  g.save(); g.translate(x, y); g.beginPath(); g.arc(0, 0, r, 0, 6.29); g.fillStyle = ICONS[k].ink; g.fill(); g.lineWidth = Math.max(1.4, r * 0.16); g.strokeStyle = edge; g.stroke();
  const s = r * 1.24 / 24; g.scale(s, s); g.translate(-12, k === 'danger' ? -13 : -12); g.fillStyle = '#f6efdb'; g.fill(p, 'evenodd'); g.restore();
}
export const svg = (k: Icon) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${ICONS[k].d}"/></svg>`;
