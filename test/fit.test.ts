// Kit fit: rays at the head from outside, seeing what the player would. Nothing may poke out of what covers it,
// and there is no strip of bare skin between a hat and the hair below it.
// Skin and hair are told from gear by dressing the same look twice, in other skin and hair colours: what changes colour is them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LOOK, SLOTS, type Item } from '../src/sim/cosmetics.ts';
import { P } from '../src/sim/rig.ts';
import { REST } from '../src/view/body.ts';
import { outfit } from '../src/view/people.ts';

type V = [number, number, number];
interface Tri { a: V; e1: V; e2: V; flesh: boolean }
const HEAD = REST[P.head].y;
const items = (slot: string) => SLOTS.find(s => s.id === slot)!.items;
/** One item of every shape: items of a shape differ only in colour. */
const shapes = (slot: string) => [...new Map(items(slot).map(i => [i.shape, i] as [string, Item])).values()].filter(i => i.shape !== 'none');
const other = (slot: string) => { const l = items(slot); return [l[0].id, l.find(i => i.color !== l[0].color)!.id]; };
const SKIN = other('skin'), HAIRCOL = other('haircol');

/** The triangles round the head, in its own frame. `skinOnly`: hair keeps its colour, so only skin counts as flesh. */
function head(look: Record<string, string>, skinOnly = false): Tri[] {
  const [one, two] = [0, 1].map(i => outfit({ ...DEFAULT_LOOK, vest: 'none', pack: 'none', eyes: 'none', ears: 'none', face: 'none', ...look, skin: SKIN[i], haircol: HAIRCOL[skinOnly ? 0 : i] }));
  assert.equal(one.length, two.length);
  const out: Tri[] = [];
  one.forEach(({ geo }, k) => {
    const p = geo.attributes.position, c = geo.attributes.color, d = two[k].geo.attributes.color, ix = geo.index!;
    assert.equal(p.count, two[k].geo.attributes.position.count);
    for (let i = 0; i < ix.count; i += 3) {
      const n = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
      if (n.every(j => p.getY(j) < HEAD - 0.2)) continue;
      const [a, b, e] = n.map(j => [p.getX(j), p.getY(j) - HEAD, p.getZ(j)] as V);
      const flesh = n.every(j => Math.abs(c.getX(j) - d.getX(j)) + Math.abs(c.getY(j) - d.getY(j)) + Math.abs(c.getZ(j) - d.getZ(j)) > 0.004);
      out.push({ a, e1: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2: [e[0] - a[0], e[1] - a[1], e[2] - a[2]], flesh });
    }
  });
  for (const s of [...one, ...two]) s.geo.dispose();
  return out;
}
/** Is the first thing a ray meets (front faces only, as in the game) skin or hair? */
function flesh(tris: Tri[], [ox, oy, oz]: V, [dx, dy, dz]: V) {
  let near = 9, hit = false;
  for (const { a, e1, e2, flesh } of tris) {
    const px = dy * e2[2] - dz * e2[1], py = dz * e2[0] - dx * e2[2], pz = dx * e2[1] - dy * e2[0], det = e1[0] * px + e1[1] * py + e1[2] * pz;
    if (det < 1e-12) continue;
    const tx = ox - a[0], ty = oy - a[1], tz = oz - a[2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue;
    const qx = ty * e1[2] - tz * e1[1], qy = tz * e1[0] - tx * e1[2], qz = tx * e1[1] - ty * e1[0], v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
    const t = (e2[0] * qx + e2[1] * qy + e2[2] * qz) / det; if (t > 0 && t < near) { near = t; hit = flesh; }
  }
  return hit;
}
/** Level ray at height y towards the middle of the head, from angle `a` (0 is the face). */
const level = (t: Tri[], a: number, y: number) => flesh(t, [Math.sin(a) * 0.5, y, Math.cos(a) * 0.5], [-Math.sin(a), 0, -Math.cos(a)]);
/** From above, tipped: 0 straight down. */
const above = (t: Tri[], a: number, tip: number, x = 0, z = 0) => { const d: V = [Math.sin(a) * Math.sin(tip), Math.cos(tip), Math.cos(a) * Math.sin(tip)]; return flesh(t, [x + d[0] * 0.5, 0.05 + d[1] * 0.5, z + d[2] * 0.5], [-d[0], -d[1], -d[2]]); };
const range = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1) + 0.0013); // (a hair off, so no ray runs exactly down a seam)

/** Open at the front, so the forehead shows from there. */
const HOODS = new Set(['hoodfur', 'hoodhelm', 'hoodsmock', 'ghilliehood']);

test('no hair or scalp comes through the crown of any hat', () => {
  const bad: string[] = [];
  for (const hat of shapes('head')) for (const hair of items('hair')) {
    const t = head({ head: hat.id, hair: hair.id }); let n = 0;
    for (const a of range(0.01, 2 * Math.PI + 0.01, 25)) { for (const tip of [0.05, 0.25, 0.45, 0.65]) if (above(t, a, tip)) n++; if (hat.shape !== 'brodie' && !(HOODS.has(hat.shape) && Math.cos(a) > 0.8) && level(t, a, 0.095)) n++; }
    if (hat.shape !== 'brodie') for (const a of range(1.9, 2 * Math.PI - 1.9, 17)) for (const y of range(0.064, 0.085, 5)) if (level(t, a, y)) n++; // nor high up the back of it
    if (n) bad.push(`${hat.shape}+${hair.id}: ${n}`);
  }
  assert.deepEqual(bad, []);
});

test('under a hat the hair runs on down: no bare strip at the nape or behind the temples', () => {
  const bad: string[] = [];
  for (const hat of shapes('head')) for (const hair of items('hair')) {
    if (hair.shape === 'none') continue;
    const t = head({ head: hat.id, hair: hair.id }, true); let n = 0;
    for (const y of range(-0.025, 0.08, 22)) for (const a of [2.35, 2.7, Math.PI, -2.7, -2.35]) if (level(t, a, y)) n++;
    if (n) bad.push(`${hat.shape}+${hair.id}: ${n}`);
  }
  assert.deepEqual(bad, []);
});
test('hooded masks leave no skin or hair showing: chin, scalp, nape', () => {
  const bad: string[] = [];
  for (const mask of shapes('face').filter(i => ['balaclava', 'gp5', 's6'].includes(i.shape))) {
    const t = head({ face: mask.id, hair: 'curly' }); let n = 0;
    for (const a of range(-Math.PI, Math.PI, 41)) for (const y of range(-0.12, 0.11, 30)) { if (mask.shape === 'balaclava' && Math.abs(a) < 1.1 && y > 0.002 && y < 0.05) continue; if (level(t, a, y)) n++; }
    for (const a of range(0.01, 2 * Math.PI + 0.01, 25)) for (const tip of [0.05, 0.25, 0.45, 0.65]) if (above(t, a, tip)) n++;
    if (n) bad.push(`${mask.shape}: ${n}`);
  }
  assert.deepEqual(bad, []);
});

test('a gas mask covers the nose, mouth and chin', () => {
  const bad: string[] = [];
  for (const mask of shapes('face').filter(i => ['pmk', 'm17', 'm50', 's10'].includes(i.shape))) {
    const t = head({ face: mask.id, hair: 'short' }); let n = 0;
    for (const a of range(-0.75, 0.75, 21)) for (const y of range(-0.12, 0.05, 28)) if (level(t, a, y)) n++;
    // and from below the chin, as when the head is thrown back
    for (const x of range(-0.02, 0.02, 5)) if (flesh(t, [x, -0.108 - 0.3, 0.07 + 0.3], [0, Math.SQRT1_2, -Math.SQRT1_2])) n++;
    if (n) bad.push(`${mask.shape}: ${n}`);
  }
  assert.deepEqual(bad, []);
});
