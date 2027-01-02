// The quest log as text: what the journal, the box top left, the map and the compass show, worked out from the cards (sim/quests.ts).
// Nothing here touches the page, so a plain test can run it.
import { flat } from '../sim/levels.ts';
import type { Card, Quests, SideId, SiteKind } from '../sim/quests.ts';
import type { Radio } from '../sim/rescue.ts';
import type { Sim } from '../sim/sim.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

const held = new WeakMap<Sim, { t: number; ver: number; cards: Card[] }>();
/** The cards, worked out at most a few times a second however many parts of the screen ask. A change of ver shows at once. */
export function cardsNow(sim: Sim, now = performance.now()): Card[] {
  const h = held.get(sim), ver = sim.quests.ver; if (h && h.ver === ver && now - h.t < 250) return h.cards;
  const cards = sim.quests.cards(); held.set(sim, { t: now, ver, cards }); return cards;
}
/** Does this radio have a quest to tell of? The rules half adds onAir; the cast goes once the two halves are together. */
export const questOnAir = (sim: Sim, r: Radio) => !!(sim.quests as Quests & { onAir?(r: Radio): boolean }).onAir?.(r);

// ---- the journal
const steps = (c: Card) => c.steps.length ? `<ul>${c.steps.map(s => `<li class="${s.done ? 'was' : 'is'}">${s.done ? '✓' : '→'} ${esc(s.text)}</li>`).join('')}</ul>` : '';
function block(c: Card, tag: string) {
  const btn = c.kind === 'side' ? `<button class="take" data-q="${esc(c.id)}" data-on="${c.on ? 0 : 1}">${c.on ? 'Set it aside' : 'Take it on'}</button>` : '';
  return `<div class="q ${c.kind}"><div class="tag">${tag}</div><div class="nm">${esc(c.name)}</div><div class="goal">${esc(c.goal)}</div>` +
    (c.done ? '<div class="now">Done</div>' : `<div class="now"><em>Now</em> ${esc(c.now)}</div>${c.at ? `<div class="where">Where: ${c.at.r ? 'somewhere around ' : ''}${esc(c.at.name)}</div>` : ''}`) +
    steps(c) + (c.reward ? `<div class="pay">Reward: ${esc(c.reward)}</div>` : '') + (c.warn && !c.done ? `<div class="warn">Warning: ${esc(c.warn)}</div>` : '') + btn + '</div>';
}
/** The top of the journal: the main quest, side quests, side stories, then what is finished, folded away unless `open`. */
export function questsHtml(cards: Card[], open = false) {
  const main = cards.filter(c => c.kind === 'main'), side = cards.filter(c => c.kind === 'side' && !c.done), story = cards.filter(c => c.kind === 'story' && !c.done), done = cards.filter(c => c.kind !== 'main' && c.done);
  let h = main.map(c => block(c, c.done ? 'Main quest · done' : 'Main quest')).join('');
  h += '<h3>Side quests</h3>';
  h += side.length ? '<div class="aside">Side quests have no deadline and cost nothing to leave.</div>' + [...side].sort((a, b) => +b.on - +a.on).map(c => block(c, c.on ? 'Side quest · taken on' : 'Side quest')).join('')
    : `<div class="aside">${done.some(c => c.kind === 'side') ? 'None waiting. There may be more to hear of.' : 'You haven’t heard of any yet.'} Listen to a radio when all is quiet, or look into things you find lying around.</div>`;
  if (story.length) h += '<h3>Side stories</h3>' + story.map(c => block(c, 'Side story')).join('');
  if (done.length) h += `<details class="fin"${open ? ' open' : ''}><summary>Finished (${done.length})</summary>${done.map(c => `<div class="old">${c.kind === 'story' ? 'Side story' : 'Side quest'}: ${esc(c.name)}</div>`).join('')}</details>`;
  return h;
}

// ---- the box top left
type At = { x: number; z: number };
const far = (a: At, from: At) => Math.hypot(flat(a.x) - flat(from.x), a.z - from.z);
/** Rounded, so the number doesn't tick with every step. */
const metres = (d: number) => d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${d >= 100 ? Math.round(d / 10) * 10 : Math.round(d / 5) * 5} m`;
/** The main quest and what to do now, then up to two taken side quests, nearest first. */
export function hudQuests(cards: Card[], from: At) {
  const d = (c: Card) => c.at ? far(c.at, from) : Infinity;
  const main = cards.find(c => c.kind === 'main' && !c.done), side = cards.filter(c => c.kind === 'side' && c.on && !c.done).sort((a, b) => d(a) === d(b) ? 0 : d(a) - d(b)).slice(0, 2);
  // Inside the ring there is nothing to measure to: the place is somewhere around here.
  const where = (c: Card) => !c.at ? '' : c.at.r ? d(c) > c.at.r ? ` · ${metres(d(c) - c.at.r)}` : ' · close' : d(c) > 8 ? ` · ${metres(d(c))}` : '';
  const line = (c: Card, tag: string) => `<div class="q ${c.kind}"><em>${tag}${where(c)}</em><b>${esc(c.name)}</b><span>${esc(c.now)}</span></div>`;
  return (main ? line(main, 'Main quest') : '') + side.map(c => line(c, 'Side quest')).join('');
}

// ---- map and compass
export interface QuestMark { x: number; z: number; name: string; main: boolean; r?: number }
/** Where the quests in hand point. Side stories go with the side quests. */
export const questMarks = (cards: Card[]): QuestMark[] => cards.filter(c => c.on && !c.done && c.at).map(c => ({ x: flat(c.at!.x), z: c.at!.z, name: c.name, main: c.kind === 'main', r: c.at!.r }));

// ---- E at the things quests put in the world
/** p: how many of the parts the mast needs are in the pack. The rules own the real amounts and say if it is too few. */
export function siteTip(kind: SiteKind, used: boolean, battery: number, scrap: number) {
  if (kind === 'kill') return used ? 'You’ve seen what is left here' : 'Look at what is left';
  if (kind === 'prints') return used ? 'You’ve followed these tracks' : 'Look at the tracks';
  if (kind === 'lair') return 'Look over the lair';
  if (kind === 'camp') return used ? 'Look over the camp again' : 'Search the camp';
  if (used) return 'The mast is working';
  const need = [battery ? '' : 'a car battery', scrap ? '' : 'scrap'].filter(Boolean);
  return need.length ? `Broken mast: you need ${need.join(' and ')} in your pack` : 'Hold to fit the battery and scrap (makes noise)';
}
export const SITE_DOING: Record<SiteKind, string> = { kill: 'Looking at what is left', prints: 'Reading the tracks', lair: 'Looking over the lair', camp: 'Searching the camp', mast: 'Fitting the parts' };

// ---- dev tools
export const SIDE_NAMES: Record<SideId, string> = { scientist: 'Doctor’s Notes', butcher: 'Butcher', ghost: 'Silent Team', mast: 'Dead Mast' };
