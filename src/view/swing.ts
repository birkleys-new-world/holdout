// How each melee weapon moves: a short wind-up, a fast blow, and an easy return. Only for show: the blow itself is struck in sim/player.ts.
import * as THREE from 'three';
import { clamp } from '../sim/rng.ts';

/** When (0 to 1), where the right hand is and which way the weapon points: right, up, forward. Then how far the chest turns (left is +) and bends. */
type Key = [t: number, r: number, u: number, f: number, dr: number, du: number, df: number, twist: number, bend: number];
/** grip: where along the weapon the right hand holds it. both: how far along from that the left hand goes. edge: the way the blade faces. */
export interface Swing { grip: number; both: number; edge: [number, number, number]; keys: Key[] }
/** Where the hand is from between the feet, how the weapon is turned, and how far it is out of the belt. */
export interface Strike { at: [number, number, number]; q: THREE.Quaternion; twist: number; bend: number; out: number }

export const SWINGS: Record<string, Swing> = {
  // Flat and wide, from the right shoulder round to the left.
  bat: { grip: -0.34, both: 0.13, edge: [-1, 0, 0], keys: [
    [0, 0.22, 1.05, 0.2, 0.5, 0.7, 0.4, 0, 0], [0.16, 0.34, 1.3, 0.02, 0.75, 0.45, -0.5, -0.6, 0], [0.27, 0.18, 1.18, 0.42, 0.5, 0, 0.87, 0.05, 0.12], [0.37, -0.12, 1.12, 0.42, -0.75, -0.05, 0.65, 0.6, 0.12],
    [0.52, -0.22, 1.15, 0.3, -0.98, 0.1, -0.1, 0.75, 0.05], [1, 0.2, 1.0, 0.22, 0.4, 0.6, 0.6, 0, 0]] },
  // A slash from above the right shoulder down across the body.
  machete: { grip: -0.18, both: 0, edge: [-0.7, -0.7, 0], keys: [
    [0, 0.24, 1.05, 0.2, 0.2, 0.5, 0.8, 0, 0], [0.15, 0.36, 1.66, 0.02, 0.45, 0.8, -0.35, -0.45, -0.08], [0.26, 0.14, 1.4, 0.46, 0.25, 0.25, 0.94, 0.1, 0.15], [0.35, -0.16, 1.02, 0.44, -0.6, -0.45, 0.65, 0.5, 0.25],
    [0.5, -0.2, 0.95, 0.32, -0.85, -0.45, 0.2, 0.55, 0.2], [1, 0.24, 1.0, 0.2, 0.2, 0.4, 0.85, 0, 0]] },
  // Up over the head with both hands, and straight down.
  axe: { grip: -0.3, both: -0.1, edge: [0, -1, 0.1], keys: [
    [0, 0.18, 1.0, 0.24, 0.2, 0.6, 0.75, 0, 0], [0.2, 0.12, 1.72, 0.06, 0.1, 0.65, -0.75, -0.25, -0.2], [0.31, 0.08, 1.58, 0.42, 0.05, 0.45, 0.9, 0, 0.15], [0.4, 0.04, 1.02, 0.5, 0, -0.45, 0.9, 0.1, 0.42],
    [0.56, 0.04, 0.92, 0.46, 0, -0.55, 0.84, 0.1, 0.42], [1, 0.18, 1.0, 0.24, 0.2, 0.5, 0.8, 0, 0]] },
  // Drawn back to the hip and driven straight in, twice as quick out as back.
  knife: { grip: -0.09, both: 0, edge: [0, -1, 0], keys: [
    [0, 0.24, 1.05, 0.2, 0, 0.1, 1, 0, 0], [0.14, 0.3, 1.12, -0.08, 0, 0.05, 1, -0.5, 0], [0.26, 0.04, 1.28, 0.58, -0.05, 0.02, 1, 0.45, 0.16], [0.38, 0.04, 1.28, 0.58, -0.05, 0.02, 1, 0.45, 0.16],
    [0.55, 0.22, 1.12, 0.12, 0, 0.1, 1, 0, 0.02], [1, 0.24, 1.0, 0.2, 0, 0.1, 1, 0, 0]] },
};

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), v = Array<number>(9);
/** The weapon t of the way through its blow, 0 to 1, by somebody facing yaw. */
export function strike(s: Swing, t: number, yaw: number, o: Strike) {
  let i = 1; while (i < s.keys.length - 1 && t > s.keys[i][0]) i++; const a = s.keys[i - 1], b = s.keys[i], q = clamp((t - a[0]) / (b[0] - a[0]), 0, 1), k = i === 2 || i === 3 ? q : q * q * (3 - 2 * q);
  for (let n = 1; n < 9; n++) v[n] = a[n] + (b[n] - a[n]) * k;
  const sn = Math.sin(yaw), cs = Math.cos(yaw), world = (w: THREE.Vector3, r: number, u: number, f: number) => w.set(-cs * r + sn * f, u, sn * r + cs * f);
  world(X, v[4], v[5], v[6]).normalize(); world(Z, ...s.edge); Z.addScaledVector(X, -Z.dot(X)); if (Z.lengthSq() < 0.01) Z.set(0, -1, 0).addScaledVector(X, X.y); Z.normalize(); Y.crossVectors(Z, X);
  o.q.setFromRotationMatrix(M.makeBasis(X, Y, Z)); o.at[0] = v[1]; o.at[1] = v[2]; o.at[2] = v[3]; o.twist = v[7]; o.bend = v[8]; o.out = clamp(Math.min(t / 0.1, (1 - t) / 0.2), 0, 1); return o;
}
