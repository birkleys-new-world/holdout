// Reads a .bvh motion recording: every joint's place and turn in the world, metres, facing +z, for each frame kept.
import { readFileSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';

/** q: each joint's turn away from standing in a T with arms out, in world axes, whatever way the recording's own skeleton was built. */
export interface Take { id: Record<string, number>; frames: { p: Vector3[]; q: Quaternion[] }[]; fps: number }
const AXIS = { X: new Vector3(1, 0, 0), Y: new Vector3(0, 1, 0), Z: new Vector3(0, 0, 1) };
/** unit: metres per unit of the file. posed: its first frame is the T, and is not part of the motion. */
export function readBvh(path: string, fps: number, unit: number, posed: boolean): Take {
  const text = readFileSync(path, 'latin1'), at = text.indexOf('MOTION'), names: string[] = [], par: number[] = [], off: Vector3[] = [], chan: string[][] = [], stack: number[] = [];
  let cur = -1, next = -1, end = false;
  for (const line of text.slice(0, at).split('\n')) {
    const w = line.trim().split(/\s+/);
    if (w[0] === 'ROOT' || w[0] === 'JOINT') { names.push(w[1]); par.push(cur); off.push(new Vector3()); chan.push([]); next = names.length - 1; }
    else if (w[0] === 'End') end = true;
    else if (w[0] === '{') { stack.push(end ? -2 : cur); if (!end) cur = next; }
    else if (w[0] === '}') { const s = stack.pop()!; if (s === -2) end = false; else cur = s; }
    else if (w[0] === 'OFFSET' && !end) off[cur].set(+w[1], +w[2], +w[3]).multiplyScalar(unit);
    else if (w[0] === 'CHANNELS') chan[cur] = w.slice(2);
  }
  const rows = text.slice(at).split('\n').filter(r => r.trim()), dt = +rows[2].split(':')[1], step = Math.max(1, Math.round(1 / dt / fps)), l = new Quaternion(), R = Math.PI / 180;
  const read = (row: string) => {
    const n = row.trim().split(/\s+/).map(Number), p: Vector3[] = [], q: Quaternion[] = []; let c = 0;
    names.forEach((_, j) => {
      const t = off[j].clone(), turn = new Quaternion();
      for (const ch of chan[j]) { const v = n[c++]; if (ch.endsWith('position')) t[ch[0].toLowerCase() as 'x'] = v * unit; else turn.multiply(l.setFromAxisAngle(AXIS[ch[0] as 'X'], v * R)); }
      if (par[j] < 0) { p.push(t); q.push(turn); } else { q.push(q[par[j]].clone().multiply(turn)); p.push(t.applyQuaternion(q[par[j]]).add(p[par[j]])); }
    });
    return { p, q };
  };
  const rest = posed ? read(rows[3]).q.map(q => q.invert()) : null, frames: Take['frames'] = [];
  for (let r = posed ? 4 : 3; r < rows.length; r += step) { const f = read(rows[r]); if (rest) f.q.forEach((q, i) => q.multiply(rest[i])); frames.push(f); }
  return { id: Object.fromEntries(names.map((n, i) => [n, i])), frames, fps: 1 / dt / step };
}
/** A running average over 2w+1 frames. */
export const smooth = (a: number[], w: number) => a.map((_, i) => { let s = 0, n = 0; for (let k = -w; k <= w; k++) { const j = Math.min(a.length - 1, Math.max(0, i + k)); s += a[j]; n++; } return s / n; });
export const unwrap = (a: number[]) => { for (let i = 1; i < a.length; i++) { while (a[i] - a[i - 1] > Math.PI) a[i] -= 2 * Math.PI; while (a[i] - a[i - 1] < -Math.PI) a[i] += 2 * Math.PI; } return a; };
