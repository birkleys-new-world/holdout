// Which recording each gun plays, and how fast. Apart from audio.ts so tests can read it without the bundler.
/** The guns without recordings of their own borrow the nearest one, pitched to size. */
export const SHOTS: Record<string, [sample: string, rate: number]> = {
  ak: ['carbine', 0.86], lmg: ['carbine', 0.94], dbl: ['shotgun', 0.9], revolver: ['pistol', 0.74], sawn: ['shotgun', 0.8], mosin: ['rifle', 0.9], obrez: ['rifle', 0.78], svt: ['rifle', 1.1],
  saiga9: ['smg', 0.88], saiga: ['carbine', 0.8], auto12: ['shotgun', 1.08], aksu: ['carbine', 1.14], ak12: ['carbine', 1.03], rpk: ['carbine', 0.97], svd: ['rifle', 0.96], vss: ['smg', 0.8],
};
