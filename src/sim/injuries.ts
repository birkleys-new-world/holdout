// Injuries by body part: where a hit lands, what it does to you, and how it is treated.
import { consume, countOf, type Item, type ItemId } from './items.ts';
import type { Rng } from './rng.ts';
import type { Player } from './player.ts';

/** Fields on the player, 0 (fine) to 100. Plain numbers, so they sync and predict like health does. */
export const WOUNDS = ['wHead', 'wBody', 'wArmL', 'wArmR', 'wLegL', 'wLegR'] as const;
export type Wound = typeof WOUNDS[number];
export type Care = 'bandage' | 'splint' | 'medkit' | 'pills' | 'surgkit' | 'antibiotics' | 'morphine';
export const PART: Record<Wound, { name: string; limb: boolean; short: 'head' | 'body' | 'arm' | 'leg' }> = {
  wHead: { name: 'head', limb: false, short: 'head' }, wBody: { name: 'body', limb: false, short: 'body' },
  wArmL: { name: 'left arm', limb: true, short: 'arm' }, wArmR: { name: 'right arm', limb: true, short: 'arm' },
  wLegL: { name: 'left leg', limb: true, short: 'leg' }, wLegR: { name: 'right leg', limb: true, short: 'leg' },
};
/** hurt: from here a wound is felt. broken: from here an arm or leg needs a splint. per: wound per point of damage taken.
 *  fade: healing per second on its own (a scratch, a body wound, a blow to the head). numb: seconds a dose of painkillers lasts, and the share of the effects left.
 *  The rest are the effects at their very worst: legs slow you, arms shake your aim and slow your hands, the body costs stamina, the head blurs your sight. */
export const INJURY = {
  hurt: 25, broken: 60, per: 2, vest: 0.5, fade: { scratch: 0.35, body: 0.2, head: 1.4 }, numb: 150, dull: 0.15, noSprint: 0.6,
  leg: { speed: 0.42, both: 0.55, climb: 0.6 }, arm: { sway: 2.2, spread: 0.012, recoil: 0.45, hands: 0.4, aim: 0.4 }, body: { drain: 0.9, rest: 0.45 }, head: { sway: 0.8 },
  // A broken arm on top of that: far more kick, and shots going anywhere. Painkillers only take the edge off, the bone is still broken.
  snap: { recoil: 3, spread: 0.13, sway: 6, dull: 0.5 },
  // Hospital medicine. A surgical kit: everything a medkit does, quicker (CARE), to full, and more than once.
  surg: { uses: 3, heal: 100 },
  // Antibiotics: seconds they work, health a second, and how fast hurts that aren't broken close.
  anti: { secs: 240, rate: 0.25, fade: 0.15 },
  // Morphine: far longer than painkillers, and next to nothing is felt. Even a broken arm nearly holds still.
  morph: { secs: 480, dull: 0.03, snap: 0.2 },
};
export const CARE: Record<Care, { time: number; doing: string }> = {
  bandage: { time: 2.4, doing: 'Bandaging' }, splint: { time: 3.2, doing: 'Splinting' }, medkit: { time: 4.5, doing: 'Using medkit' }, pills: { time: 1, doing: 'Taking painkillers' },
  surgkit: { time: 3, doing: 'Using surgical kit' }, antibiotics: { time: 1, doing: 'Taking antibiotics' }, morphine: { time: 1.5, doing: 'Injecting morphine' },
};
/** Another pair of hands is quicker than doing it yourself. */
export const HELPING = 0.6;

/** What tends to get hit. */
const ODDS: Record<'bite' | 'low' | 'blast' | 'glass' | 'fire', [Wound, number][]> = {
  bite: [['wArmL', 0.24], ['wArmR', 0.2], ['wBody', 0.32], ['wHead', 0.08], ['wLegL', 0.08], ['wLegR', 0.08]],
  low: [['wLegL', 0.45], ['wLegR', 0.45], ['wBody', 0.1]],
  blast: [['wBody', 0.3], ['wHead', 0.2], ['wLegL', 0.15], ['wLegR', 0.15], ['wArmL', 0.1], ['wArmR', 0.1]],
  fire: [['wLegL', 0.25], ['wLegR', 0.25], ['wArmL', 0.15], ['wArmR', 0.15], ['wBody', 0.2]],
  glass: [['wArmL', 0.35], ['wArmR', 0.35], ['wLegL', 0.15], ['wLegR', 0.15]],
};
export type Hit = keyof typeof ODDS | Wound;
export const whereHit = (h: Hit, r: Rng): Wound => {
  const o = ODDS[h as keyof typeof ODDS]; if (!o) return h as Wound;
  let k = r.next(); return (o.find(([, c]) => (k -= c) < 0) ?? o[0])[0];
};
/** Take a wound. Returns true when it just broke an arm or a leg. breaks: whether it can (a burn can't). */
export function wound(p: Player, w: Wound, dmg: number, breaks = true): boolean {
  const was = p[w]; p[w] = Math.min(breaks ? 100 : Math.max(was, INJURY.broken - 1), was + dmg * INJURY.per * (w === 'wBody' && p.vest ? INJURY.vest : 1));
  return PART[w].limb && was < INJURY.broken && p[w] >= INJURY.broken;
}
const broken = (p: Player, w: Wound) => PART[w].limb && p[w] >= INJURY.broken;
export const worstBreak = (p: Player): Wound | null => WOUNDS.reduce<Wound | null>((b, w) => broken(p, w) && (!b || p[w] > p[b]) ? w : b, null);
/** Something a bandage can see to. */
export const lightWound = (p: Player) => WOUNDS.some(w => p[w] >= INJURY.hurt && !broken(p, w));

/** The share of a hurt still felt: all of it, less on painkillers, hardly any on morphine. */
export const dulled = (p: Player) => p.dope > 0 ? INJURY.morph.dull : p.numb > 0 ? INJURY.dull : 1;
const feel = (v: number, share: number) => v < INJURY.hurt ? 0 : (0.4 + 0.6 * (v - INJURY.hurt) / (100 - INJURY.hurt)) * share;
/** How much each kind of injury is felt right now, 0 to 1. */
export function effects(p: Player) {
  const n = dulled(p);
  return { head: feel(p.wHead, n), body: feel(p.wBody, n), arm: feel(Math.max(p.wArmL, p.wArmR), n), leg: feel(Math.max(p.wLegL, p.wLegR), n) };
}
/** 0 to 1: how badly a broken arm spoils your shooting. Both broken is worst. */
export const shaky = (p: Player) => (broken(p, 'wArmL') && broken(p, 'wArmR') ? 1 : worstArm(p) >= INJURY.broken ? 0.8 : 0) * (p.dope > 0 ? INJURY.morph.snap : p.numb > 0 ? INJURY.snap.dull : 1);
const worstArm = (p: Player) => Math.max(p.wArmL, p.wArmR);
/** Time passing: painkillers wear off, scratches close, heads clear. A bad arm or leg stays bad until someone sees to it. */
export function heal(p: Player, dt: number) {
  p.numb = Math.max(0, p.numb - dt); p.dope = Math.max(0, p.dope - dt);
  if (p.mend > 0) { // antibiotics at work
    const a = INJURY.anti, t = Math.min(dt, p.mend); p.mend -= t; p.hp = Math.min(100, p.hp + a.rate * t);
    for (const w of WOUNDS) if (p[w] > 0 && !broken(p, w)) p[w] = Math.max(0, p[w] - a.fade * t);
  }
  for (const w of WOUNDS) if (p[w] > 0) {
    const f = INJURY.fade, rate = w === 'wHead' ? f.head : p[w] < INJURY.hurt ? f.scratch : w === 'wBody' ? f.body : 0;
    p[w] = Math.max(0, p[w] - rate * dt);
  }
}
/** The best thing in a pack for what is wrong with someone, or null. */
export function careFor(inv: Item[], q: Player): Care | null {
  const has = (id: ItemId) => countOf(inv, id) > 0, band = has('bandage'), med: Care | null = has('medkit') ? 'medkit' : has('surgkit') ? 'surgkit' : null, kit = !!med, brk = worstBreak(q), light = q.bleed > 0 || q.hp <= 92 || lightWound(q);
  if (kit && (q.hp < 45 || (light && !band))) return med;
  if (q.bleed > 0 && band) return 'bandage';
  if (brk && has('splint')) return 'splint';
  if (light && band) return 'bandage';
  return brk ? med : null;
}
/** Would a friend do well to look at them? */
export const needsCare = (q: Player) => q.bleed > 0 || q.hp < 70 || !!worstBreak(q) || lightWound(q);
export function treat(q: Player, c: Care) {
  if (c === 'pills') { q.numb = Math.max(q.numb, INJURY.numb); return; }
  if (c === 'morphine') { q.numb = q.dope = INJURY.morph.secs; return; }
  if (c === 'antibiotics') { q.mend = INJURY.anti.secs; return; }
  if (c === 'splint') { const w = worstBreak(q) ?? WOUNDS.filter(x => PART[x].limb).sort((a, b) => q[b] - q[a])[0]; q[w] = 0; return; }
  const full = c === 'medkit' || c === 'surgkit';
  q.bleed = 0; q.hp = Math.min(100, q.hp + (c === 'surgkit' ? INJURY.surg.heal : c === 'medkit' ? 80 : 25));
  for (const w of WOUNDS) if (full || !broken(q, w)) q[w] = full ? 0 : Math.max(0, q[w] - INJURY.broken);
}
export const unhurt = (p: Player) => { for (const w of WOUNDS) p[w] = 0; p.numb = p.dope = p.mend = 0; };
/** Use one up. A surgical kit has several uses in it, so it stays until the last: the one already opened goes first. */
export function spend(inv: Item[], c: Care): boolean {
  if (c !== 'surgkit') return consume(inv, c);
  const it = inv.filter(i => i.id === c).sort((a, b) => usesLeft(a) - usesLeft(b))[0]; if (!it) return false;
  it.dura = usesLeft(it) - 1; if (!it.dura) inv.splice(inv.indexOf(it), 1);
  return true;
}
export const usesLeft = (i: Item) => i.dura ?? INJURY.surg.uses;
/** In words, worst first. */
export function complaint(p: Player): string {
  const w = worstBreak(p); if (w) return `Broken ${PART[w].name}`;
  const h = WOUNDS.filter(x => p[x] >= INJURY.hurt).sort((a, b) => p[b] - p[a])[0]; return h ? h === 'wHead' ? 'Concussed' : `Hurt ${PART[h].name}` : '';
}
