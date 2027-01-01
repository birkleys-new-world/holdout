/**
 * Opening cinematic: low-poly stills with slow push-ins, text cards and hard cuts.
 * Plays when a new game starts (solo: the first Start; co-op: when the host starts the world), and from "Watch intro".
 * Music: drop one file named music.mp3 / .mp4 / .m4v / .m4a / .ogg / .webm / .wav into public/intro/.
 * Enter (or Esc) skips. In co-op each Enter is a vote and the intro ends for everyone once all players pressed it.
 * `#introAt=95` in the address starts at that second (for checking shots).
 */
type Shot = { at: number; img?: string; tiles?: string; text?: string; cls?: string };

const BASE = 'intro/';
// Timed to music.ogg, our cut of Mussorgsky's "Night on Bald Mountain" (public domain recording, made by tools/intro_music.py):
// the storm gathers, silence 0:31 then slam 0:32, silence 1:23 then slam 1:27, full orchestra from 2:25, climax cut dead at 3:07,
// quiet dawn, swell under the title 4:08. Cuts sit on the accents that tool lists; the monitor wall runs faster than the beat.
export const SHOTS: Shot[] = [
  { at: 0, img: '01-helix' },
  { at: 3.2, img: 'a01-serverfarm', text: 'We built a mind to help us.' },
  { at: 7.04, img: '04-rewrite', text: 'To cure our sick and grow our food.' },
  { at: 11.4, img: '12b-skyline', text: 'We thought it understood us.' },
  { at: 14.82, img: 'a26-redeye', text: 'We thought it understood us.' },
  { at: 17.72, img: 'a15-domes', text: 'Then Russia collapsed.' },
  { at: 19.3, img: 'c01-shatter', text: 'Then Russia collapsed.' },
  { at: 21.02, img: '02-theft', text: 'At the end, they stole its weights' },
  { at: 24.5, img: 'a02-convoy', text: 'At the end, they stole its weights' },
  { at: 27.82, img: 'a03-bunker', text: 'and gave it one order.' },
  { at: 31, cls: 'black' },
  { at: 32, img: '05-decree', text: 'DEATH TO THE WEST.', cls: 'decree flash' },
  { at: 37.56, img: 'a04-scales', text: 'Find the enemy.' },
  { at: 39.16, img: 'a10-mirror', text: 'Find the enemy.' },
  { at: 40.74, img: 'a30-scanner', text: 'Know them by their genes.' },
  { at: 47.09, img: '06-vial', text: 'But it was misaligned.' },
  { at: 51.86, img: 'a06-lens', text: 'It took the order literally.' },
  { at: 54.22, img: 'a05-button', text: 'It took the order literally.' },
  { at: 57.39, img: '07-bloom', text: 'Nobody noticed the plague at first.' },
  { at: 60.57, img: 'c04-spores', text: 'Nobody noticed the plague at first.' },
  { at: 64.46, img: 'a07-station', text: 'It rode every plane and every train.' },
  { at: 69.4, img: '08-eye', text: 'It rode every plane and every train.' },
  { at: 72.2, img: 'a08-hospital', text: 'Then, on one day, it killed.' },
  { at: 75.52, img: 'a12-photo', text: 'Then, on one day, it killed.' },
  { at: 78.54, img: 'a11-tear', text: 'Then, on one day, it killed.' },
  { at: 82.78, text: 'We thought they had died.', cls: 'black' },
  { at: 86.74, img: '09-change', text: 'They got back up.', cls: 'flash' },
  { at: 89, img: 'a09-hand', text: 'They got back up.' },
  { at: 92.96, img: '10-strings', text: 'They got back up.' },
  { at: 97.96, img: 'a13-rush', text: 'They got back up.' },
  { at: 101, img: 'c03-snapped', text: 'A few it had judged \u201cpure\u201d were immune.' },
  { at: 105.92, img: '13-remnant', text: 'A few it had judged \u201cpure\u201d were immune.' },
  { at: 108.9, img: 'a35-spared', text: 'It let them live. Nothing more.' },
  { at: 113.82, img: 'a32-fence', text: 'They watched the rest of the world burn.' },
  { at: 119.58, img: '11-crack', text: 'The world fell apart.', cls: 'flash' },
  { at: 123.04, img: 'c05-split', text: 'The world fell apart.' },
  { at: 124.76, img: 'a18-highway', text: 'Governments fell in weeks.' },
  { at: 127.28, img: 'a16-megacity', text: 'Governments fell in weeks.' },
  { at: 129.48, img: 'a19-carrier', text: 'Armies in months.' },
  { at: 134.29, img: 'a21-shelter', text: 'The shelters filled.' },
  { at: 137.46, img: 'a22-door', text: 'Then they broke.' },
  { at: 142.22, img: 'a34-blackout', text: 'The lights went out, city by city.' },
  { at: 143.88, img: 'a27-orbit', text: 'The lights went out, city by city.' },
  { at: 146.16, img: 'c08-bridge', cls: 'hit flash' },
  { at: 146.98, img: 'a14-barricade', cls: 'hit' },
  { at: 147.78, img: 'a23-hill', cls: 'hit' },
  { at: 148.56, img: 'a33-car', cls: 'hit' },
  { at: 149.26, img: 'c02-bus', cls: 'hit' },
  { at: 150.16, img: 'a20-refinery', cls: 'hit' },
  { at: 150.78, img: 'a31-tunnel', cls: 'hit' },
  { at: 151.98, img: 'a24-flag', cls: 'hit' },
  { at: 152.53, img: 'a28-river', cls: 'hit' },
  { at: 153.48, img: 'c07-statue', cls: 'hit' },
  { at: 154.12, img: 'a29-tents', cls: 'hit' },
  { at: 154.92, img: 'a17-radiotower', cls: 'hit' },
  { at: 155.71, img: '12a-globe', cls: 'hit' },
  { at: 156.48, img: 'a25-toy', cls: 'hit' },
  { at: 157.32, img: '03-star', cls: 'hit' },
  { at: 158.08, img: 'c08-bridge', cls: 'hit close' },
  { at: 159.04, img: 'a14-barricade', cls: 'hit close' },
  { at: 159.68, img: 'a23-hill', cls: 'hit close' },
  { at: 160.28, img: 'a33-car', cls: 'hit close' },
  { at: 161.26, img: 'c02-bus', cls: 'hit close' },
  { at: 162.06, img: 'a20-refinery', cls: 'hit close' },
  { at: 162.85, img: 'a31-tunnel', cls: 'hit close' },
  { at: 163.65, img: 'a24-flag', cls: 'hit close' },
  { at: 164.45, img: 'a28-river', cls: 'hit close' },
  { at: 165.23, tiles: 'c07-statue:m', cls: 'wall mon' },
  { at: 165.62, tiles: 'a29-tents:m', cls: 'wall mon' },
  { at: 166.01, tiles: 'a17-radiotower:m 12a-globe:m', cls: 'wall mon' },
  { at: 166.41, tiles: 'a25-toy:m', cls: 'wall mon' },
  { at: 166.81, tiles: '03-star:m', cls: 'wall mon' },
  { at: 167.21, tiles: 'c08-bridge', cls: 'wall mon' },
  { at: 167.61, tiles: 'a14-barricade a23-hill a33-car', cls: 'wall mon' },
  { at: 168.01, tiles: 'c02-bus', cls: 'wall mon' },
  { at: 168.41, tiles: 'a20-refinery', cls: 'wall mon' },
  { at: 168.8, tiles: 'a31-tunnel', cls: 'wall mon' },
  { at: 169.2, tiles: 'a24-flag a28-river', cls: 'wall mon' },
  { at: 169.6, tiles: 'c07-statue', cls: 'wall mon' },
  { at: 170, tiles: 'a29-tents', cls: 'wall mon' },
  { at: 170.39, tiles: 'a17-radiotower', cls: 'wall mon' },
  { at: 170.78, tiles: '12a-globe a25-toy 03-star', cls: 'wall mon' },
  { at: 171.18, tiles: 'c08-bridge:m', cls: 'wall mon' },
  { at: 171.57, tiles: 'a14-barricade:m', cls: 'wall mon' },
  { at: 171.97, tiles: 'a23-hill:m a33-car:m', cls: 'wall mon' },
  { at: 172.37, tiles: 'c02-bus:m', cls: 'wall mon' },
  { at: 172.78, tiles: 'a20-refinery:m a31-tunnel:m a24-flag:m', cls: 'wall mon' },
  { at: 173.18, tiles: 'a28-river:m c07-statue:m', cls: 'wall mon' },
  { at: 173.57, tiles: 'a29-tents:m', cls: 'wall mon' },
  { at: 173.95, tiles: 'a17-radiotower:m 12a-globe:m a25-toy:m', cls: 'wall mon' },
  { at: 174.35, tiles: '03-star:m c08-bridge:m', cls: 'wall mon' },
  { at: 174.75, tiles: 'a14-barricade', cls: 'wall mon' },
  { at: 175.15, tiles: 'a23-hill a33-car', cls: 'wall mon' },
  { at: 175.55, tiles: 'c02-bus', cls: 'wall mon' },
  { at: 175.96, tiles: 'a20-refinery a31-tunnel a24-flag', cls: 'wall mon' },
  { at: 176.36, tiles: 'a28-river c07-statue', cls: 'wall mon' },
  { at: 176.74, tiles: 'a29-tents', cls: 'wall mon' },
  { at: 177.12, tiles: 'a17-radiotower 12a-globe a25-toy', cls: 'wall mon' },
  { at: 177.53, tiles: '03-star c08-bridge', cls: 'wall mon' },
  { at: 177.93, tiles: 'a29-tents a21-shelter c02-bus 12a-globe:m', cls: 'wall mon' },
  { at: 178.13, tiles: 'a18-highway:m a21-shelter c02-bus 12a-globe:m', cls: 'wall mon' },
  { at: 178.33, tiles: 'a23-hill:g a21-shelter c02-bus 12a-globe:m', cls: 'wall mon' },
  { at: 178.53, tiles: 'a23-hill:g a21-shelter c02-bus a33-car:m', cls: 'wall mon' },
  { at: 178.73, tiles: 'a34-blackout:g a21-shelter c02-bus a33-car:m', cls: 'wall mon' },
  { at: 178.93, tiles: 'a26-redeye:g a21-shelter c02-bus a33-car:m', cls: 'wall mon' },
  { at: 179.13, tiles: 'c07-statue:g a21-shelter c02-bus a33-car:m', cls: 'wall mon' },
  { at: 179.33, tiles: 'a27-orbit:g a21-shelter c02-bus a33-car:m', cls: 'wall mon' },
  { at: 179.54, tiles: 'a27-orbit:g a21-shelter c02-bus a14-barricade:m', cls: 'wall mon' },
  { at: 179.73, tiles: 'a18-highway:m a21-shelter c02-bus a14-barricade:m', cls: 'wall mon' },
  { at: 179.92, tiles: 'a18-highway:m a21-shelter a13-rush:m a14-barricade:m', cls: 'wall mon' },
  { at: 180.11, tiles: 'c05-split a33-car:m a19-carrier c07-statue a21-shelter a27-orbit a20-refinery:z a26-redeye:z c04-spores:m', cls: 'wall mon' },
  { at: 180.3, tiles: 'c05-split a33-car:m a19-carrier c07-statue a21-shelter a27-orbit a20-refinery:z 03-star:z a29-tents:m', cls: 'wall mon' },
  { at: 180.49, tiles: 'c05-split a16-megacity:g a19-carrier a09-hand:z a21-shelter a27-orbit a20-refinery:z 03-star:z a29-tents:m', cls: 'wall mon' },
  { at: 180.69, tiles: 'c05-split a16-megacity:g a19-carrier a09-hand:z a21-shelter a17-radiotower:g a20-refinery:z a23-hill a29-tents:m', cls: 'wall mon' },
  { at: 180.88, tiles: 'c05-split a16-megacity:g a19-carrier a09-hand:z a21-shelter a17-radiotower:g a31-tunnel:g a23-hill a24-flag:z', cls: 'wall mon' },
  { at: 181.08, tiles: 'a22-door:g a16-megacity:g a19-carrier a09-hand:z a21-shelter a17-radiotower:g a26-redeye a23-hill a24-flag:z', cls: 'wall mon' },
  { at: 181.28, tiles: 'a22-door:g a16-megacity:g a19-carrier a09-hand:z a21-shelter 03-star:g a26-redeye a23-hill a18-highway:g', cls: 'wall mon' },
  { at: 181.48, tiles: 'a22-door:g c05-split a19-carrier a09-hand:z a21-shelter 03-star:g a26-redeye a33-car:z a18-highway:g', cls: 'wall mon' },
  { at: 181.68, tiles: 'a07-station:g c05-split a19-carrier a09-hand:z c04-spores:g 03-star:g a26-redeye a33-car:z a18-highway:g', cls: 'wall mon' },
  { at: 181.88, tiles: 'a07-station:g c05-split a19-carrier a09-hand:z a21-shelter:z 03-star:g c08-bridge:g a33-car:z a18-highway:g', cls: 'wall mon' },
  { at: 182.09, tiles: 'a07-station:g c05-split a34-blackout a09-hand:z a21-shelter:z a32-fence c08-bridge:g a33-car:z a18-highway:g', cls: 'wall mon' },
  { at: 182.3, tiles: 'a07-station:g c05-split a34-blackout a31-tunnel:m a13-rush:g a32-fence c08-bridge:g a33-car:z a18-highway:g', cls: 'wall mon' },
  { at: 182.51, tiles: 'a07-station:g 11-crack:g a34-blackout a31-tunnel:m a13-rush:g a32-fence c08-bridge:g a28-river:g a18-highway:g', cls: 'wall mon' },
  { at: 182.72, tiles: 'a07-station:g 11-crack:g a17-radiotower:g a31-tunnel:m a19-carrier:g a32-fence c08-bridge:g a28-river:g a18-highway:g', cls: 'wall mon' },
  { at: 182.91, tiles: 'a17-radiotower a27-orbit c04-spores:z 12a-globe:m a24-flag:m c02-bus a23-hill a20-refinery:z a32-fence:z a09-hand:z a26-redeye:z c08-bridge:z a13-rush a16-megacity:z a28-river:z c07-statue', cls: 'wall mon' },
  { at: 183.09, tiles: 'a17-radiotower a23-hill:z c04-spores:z a34-blackout a24-flag:m c02-bus c05-split:m a20-refinery:z a32-fence:z a09-hand:z a26-redeye:z c08-bridge:z a13-rush a16-megacity:z a28-river:z c07-statue', cls: 'wall mon' },
  { at: 183.28, tiles: 'a33-car:z a23-hill:z c04-spores:z a31-tunnel:g a24-flag:m c02-bus c05-split:m a20-refinery:z a32-fence:z a34-blackout a26-redeye:z c08-bridge:z a13-rush a16-megacity:z a28-river:z c07-statue', cls: 'wall mon' },
  { at: 183.46, tiles: 'a33-car:z a23-hill:z a27-orbit:g 11-crack:g a24-flag:m c02-bus c05-split:m a20-refinery:z a32-fence:z a34-blackout a26-redeye:z c08-bridge:z a13-rush a17-radiotower:z a28-river:z c07-statue', cls: 'wall mon' },
  { at: 183.66, tiles: 'a33-car:z a19-carrier:z a27-orbit:g 11-crack:g a24-flag:m c02-bus c05-split:m a18-highway:g a32-fence:z a34-blackout a26-redeye:z a31-tunnel:g a13-rush a17-radiotower:z a28-river:z c07-statue', cls: 'wall mon' },
  { at: 183.87, tiles: 'a33-car:z a25-toy:m a09-hand:z 11-crack:g a24-flag:m c02-bus c05-split:m a18-highway:g a32-fence:z a34-blackout a26-redeye:z a31-tunnel:g a13-rush a17-radiotower:z a28-river:z c03-snapped:z', cls: 'wall mon' },
  { at: 184.07, tiles: 'a29-tents:m a25-toy:m a09-hand:z a16-megacity:g a24-flag:m c02-bus c05-split:m a18-highway:g a21-shelter a34-blackout a26-redeye:z a31-tunnel:g a13-rush a17-radiotower:z a28-river:z c03-snapped:z', cls: 'wall mon' },
  { at: 184.27, tiles: 'a29-tents:m a25-toy:m a09-hand:z a16-megacity:g a24-flag:m c02-bus c05-split:m a18-highway:g a21-shelter a14-barricade:z a19-carrier:z a31-tunnel:g a13-rush a26-redeye:m a28-river:z c03-snapped:z', cls: 'wall mon' },
  { at: 184.47, tiles: 'a29-tents:m a25-toy:m a09-hand:z c07-statue:m a24-flag:m c02-bus c05-split:m a18-highway:g a21-shelter a14-barricade:z a19-carrier:z 11-crack:g a32-fence:g a26-redeye:m a28-river:z c03-snapped:z', cls: 'wall mon' },
  { at: 184.67, tiles: 'a29-tents:m a25-toy:m a09-hand:z a20-refinery:g a24-flag:m c02-bus a07-station:g a18-highway:g a21-shelter a14-barricade:z a19-carrier:z 11-crack:g a27-orbit:m a26-redeye:m a28-river:z c03-snapped:z', cls: 'wall mon' },
  { at: 184.87, tiles: 'a29-tents:m a25-toy:m a09-hand:z a20-refinery:g a24-flag:m c03-snapped:z a07-station:g a18-highway:g a21-shelter a14-barricade:z a19-carrier:z 03-star:z a27-orbit:m a26-redeye:m a28-river:z c08-bridge', cls: 'wall mon' },
  { at: 185.07, tiles: 'a29-tents:m a25-toy:m a09-hand:z a20-refinery:g a24-flag:m c03-snapped:z a17-radiotower:g a18-highway:g a21-shelter 12a-globe a19-carrier:z a32-fence:z a27-orbit:m a26-redeye:m a28-river:z c08-bridge', cls: 'wall mon' },
  { at: 185.27, tiles: 'a29-tents:m c07-statue:m a09-hand:z 11-crack:g a24-flag:m c03-snapped:z a17-radiotower:g a13-rush:m a21-shelter 12a-globe a19-carrier:z a32-fence:z a27-orbit:m a26-redeye:m a28-river:z c08-bridge', cls: 'wall mon' },
  { at: 185.47, tiles: 'a31-tunnel c07-statue:m a09-hand:z 11-crack:g a24-flag:m c03-snapped:z a17-radiotower:g a07-station a21-shelter 12a-globe c04-spores:g a32-fence:z a27-orbit:m a26-redeye:m a28-river:z c08-bridge', cls: 'wall mon' },
  { at: 185.67, tiles: 'a31-tunnel c07-statue:m a13-rush:g 11-crack:g a24-flag:m c03-snapped:z a25-toy:z a23-hill:g a21-shelter 12a-globe c04-spores:g a32-fence:z a27-orbit:m a26-redeye:m a28-river:z c08-bridge', cls: 'wall mon' },
  { at: 185.86, tiles: 'a31-tunnel c07-statue:m c02-bus:m 11-crack:g a24-flag:m c03-snapped:z a25-toy:z a23-hill:g a21-shelter 12a-globe c04-spores:g a14-barricade:m a27-orbit:m a26-redeye:m a28-river:z a34-blackout:g', cls: 'wall mon' },
  { at: 186.06, tiles: 'a31-tunnel c07-statue:m c02-bus:m 11-crack:g a18-highway:g c03-snapped:z a25-toy:z a23-hill:g a21-shelter a22-door:z c04-spores:g a14-barricade:m a27-orbit:m a20-refinery:g a28-river:z a34-blackout:g', cls: 'wall mon' },
  { at: 186.26, tiles: 'c05-split:m c07-statue:m c02-bus:m 11-crack:g a09-hand c03-snapped:z a25-toy:z a23-hill:g a21-shelter a22-door:z c04-spores:g a14-barricade:m a27-orbit:m a20-refinery:g 12a-globe:m a34-blackout:g', cls: 'wall mon' },
  { at: 186.45, tiles: 'a13-rush:m c07-statue:m c02-bus:m 11-crack:g a32-fence:g c03-snapped:z a24-flag:z a23-hill:g a21-shelter a22-door:z c04-spores:g a14-barricade:m a27-orbit:m a20-refinery:g 12a-globe:m a34-blackout:g', cls: 'wall mon' },
  { at: 186.68, img: 'c06-doorway', text: 'What was left of us hid.' },
  { at: 192.99, img: 'a36-watch', text: 'We rationed, and we waited.' },
  { at: 199.33, img: 'a37-candle', text: 'Twelve winters of that.' },
  { at: 208.11, cls: 'black' },
  { at: 211.68, img: 'b01-signal', text: 'Then a signal came out of the north.', cls: 'brief flash' },
  { at: 216, img: 'b02-satellite', text: 'The weights were never destroyed.', cls: 'brief' },
  { at: 220, img: 'b03-vault', text: 'They are still out there.', cls: 'brief' },
  { at: 224, img: '15-ghosts', text: 'Project GHOST: one operator from every surviving nation.', cls: 'brief' },
  { at: 226.5, img: 'b04-fire', text: 'Project GHOST: one operator from every surviving nation.', cls: 'brief' },
  { at: 229, img: '17-peninsula', text: 'Objective: recover the weights in Siberia. With them, a cure.', cls: 'brief' },
  { at: 234, img: '16-patch', text: 'You are a Ghost.', cls: 'brief' },
  { at: 235.75, img: 'b05-scavenge', text: 'You are a Ghost.', cls: 'brief' },
  { at: 237.5, img: 'b08-hold', text: 'No backup. No extraction.', cls: 'brief' },
  { at: 240.3, img: 'b06-blizzard', text: 'Find the weights.', cls: 'brief' },
  { at: 244.5, img: 'b09-ridge', text: 'Don’t expect to come home.', cls: 'brief' },
  { at: 248.06, img: '20-title', text: 'HOLDOUT', cls: 'brief title flash' },
];
export const END = 258;

const CSS = `
@font-face { font-family: HoldoutCap; src: url(${BASE}fonts/Oswald.ttf) format('truetype'); font-weight: 200 700; font-display: swap; }
@font-face { font-family: HoldoutMono; src: url(${BASE}fonts/ShareTechMono.ttf) format('truetype'); font-display: swap; }
#intro { position: fixed; inset: 0; z-index: 1000; background: #000; overflow: hidden; cursor: none; font-family: HoldoutCap, Bahnschrift, sans-serif; }
#intro .shot { position: absolute; inset: -2%; width: 104%; height: 104%; object-fit: cover; animation: introKb var(--d) linear forwards; }
#intro .shot.alt { transform-origin: 30% 60%; animation-name: introKb2; }
@keyframes introKb { from { transform: scale(1.02); } to { transform: scale(1.08); } }
@keyframes introKb2 { from { transform: scale(1.08); } to { transform: scale(1.02); } }
#intro.hit .shot { animation: introHit var(--d) linear both; }
@keyframes introHit { from { transform: scale(1.04); } to { transform: scale(1.09); } }
#intro.close .shot { scale: 1.16; }
#intro.mirror .shot { scale: -1 1; }
#intro.close.mirror .shot { scale: -1.16 1.16; }
#intro .bars::before, #intro .bars::after { content: ''; position: absolute; left: 0; right: 0; height: 9vh; background: #000; z-index: 3; }
#intro .bars::before { top: 0; } #intro .bars::after { bottom: 0; }
#intro .grain { position: absolute; inset: -50%; z-index: 2; opacity: .13; pointer-events: none; animation: introGrain .5s steps(4) infinite;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"); }
@keyframes introGrain { 0% { transform: translate(0,0); } 25% { transform: translate(-3%,2%); } 50% { transform: translate(2%,-3%); } 75% { transform: translate(-2%,-1%); } }
#intro .vig { position: absolute; inset: 0; z-index: 2; background: radial-gradient(ellipse at center, transparent 45%, #000c 100%); }
#intro .scan { position: absolute; inset: 0; z-index: 2; opacity: 0; background: repeating-linear-gradient(0deg, #8fd4ff10 0 1px, transparent 1px 3px); transition: opacity .6s; }
#intro.brief .scan { opacity: 1; }
#intro .flash { position: absolute; inset: 0; z-index: 4; background: #fff; opacity: 0; pointer-events: none; }
#intro .flash.go { animation: introFlash .45s ease-out; }
@keyframes introFlash { from { opacity: .9; } to { opacity: 0; } }
#intro .line { position: absolute; left: 8%; right: 8%; bottom: 15vh; z-index: 5; text-align: center; color: #f3ead6; font-weight: 500; font-size: clamp(20px, 2.6vw, 38px); letter-spacing: .14em; text-transform: uppercase; text-shadow: 0 2px 14px #000, 0 0 3px #000; }
#intro .line.cap-in { animation: introText 1.4s cubic-bezier(.2,.7,.2,1) both; }
@keyframes introText { from { opacity: 0; letter-spacing: .42em; filter: blur(6px); } to { opacity: 1; letter-spacing: .14em; filter: blur(0); } }
#intro.decree .line { bottom: auto; top: 50%; transform: translateY(-50%); font-size: clamp(36px, 6.4vw, 110px); white-space: nowrap; font-weight: 700; color: #fff; background: #c4231bdd; padding: .15em 0; letter-spacing: .08em; }
#intro.brief .line { color: #cfeeff; font-family: HoldoutMono, Consolas, monospace; font-weight: 400; letter-spacing: .05em; text-transform: none; }
#intro.brief .line::before { content: '> '; color: #f0b35a; }
#intro.title .line { bottom: auto; top: 50%; transform: translateY(-50%); font-size: clamp(64px, 12vw, 180px); font-weight: 700; letter-spacing: .3em; padding-left: .3em; color: #fff; font-family: HoldoutCap, sans-serif; text-shadow: 0 0 40px #4fb7ffaa, 0 4px 20px #000; }
#intro.title .line::before { content: none; }
#intro .wall { position: absolute; left: 0; right: 0; top: 9vh; bottom: 9vh; display: grid; gap: 6px; background: #0b0908; }
#intro .cell { position: relative; overflow: hidden; border: 1px solid #f3ead655; }
#intro .cell img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
#intro .cell.m img { scale: -1 1; } #intro .cell.z img { scale: 1.45; }
#intro .cell.g img + img { clip-path: inset(34% 0 46% 0); translate: 7% 0; }
#intro .cell b { position: absolute; left: 6px; top: 4px; font: 12px HoldoutMono, monospace; color: #f3ead6; text-shadow: 0 0 3px #000; }
#intro.mon .scan { opacity: 1; background: repeating-linear-gradient(0deg, #0006 0 2px, transparent 2px 4px); }
#intro.black .shot { opacity: 0; }
#intro .skip { position: absolute; right: 28px; bottom: 22px; z-index: 6; color: #fff8; font: 13px HoldoutMono, monospace; letter-spacing: .1em; text-transform: uppercase; }
#intro .skip b { color: #f0b35a; font-weight: 400; }
#intro .sound { position: absolute; left: 28px; bottom: 22px; z-index: 6; color: #f0b35a; font: 13px HoldoutMono, monospace; letter-spacing: .1em; text-transform: uppercase; display: none; animation: introBlink 1.6s ease-in-out infinite; }
@keyframes introBlink { 50% { opacity: .3; } }
#intro .load { position: absolute; inset: 0; z-index: 7; display: grid; place-content: center; text-align: center; background: #000; color: #f3ead6; letter-spacing: .3em; text-transform: uppercase; font-family: HoldoutMono, monospace; }
#intro .load b { font-size: 15px; color: #f0b35a; font-weight: 400; } #intro .load span { margin-top: 14px; font-size: 13px; color: #fff8; animation: introBlink 1.6s ease-in-out infinite; }
#intro.out { transition: opacity 1.2s; opacity: 0; }
`;

async function findMusic(): Promise<string | undefined> {
  for (const ext of ['mp3', 'mp4', 'm4v', 'm4a', 'ogg', 'webm', 'wav']) {
    try {
      const r = await fetch(`${BASE}music.${ext}`, { method: 'HEAD', cache: 'no-store' });
      if (r.ok && /^(audio|video)\//.test(r.headers.get('content-type') ?? '')) return `${BASE}music.${ext}`;
    } catch { /* not there */ }
  }
  return undefined;
}

export interface IntroRun {
  /** Resolves when the intro ends or is skipped. */
  done: Promise<void>;
  /** End it now (co-op: everyone voted). */
  skip(): void;
  /** Co-op: how many of the players still watching pressed Enter. */
  votes(n: number, of: number): void;
}
export interface IntroOptions {
  /** Co-op: Enter calls this once (a vote) instead of skipping locally. */
  onEnter?: () => void;
}

let current: IntroRun | null = null;
export const introPlaying = () => !!current;

export function playIntro(opts: IntroOptions = {}): IntroRun {
  if (current) return current;
  const ctl = { skip: false, label: '' };
  const r: IntroRun = {
    done: Promise.resolve(),
    skip: () => { ctl.skip = true; },
    votes: (n, of) => { ctl.label = `<b>${n}/${of}</b> pressed Enter`; },
  };
  current = r;
  r.done = run(opts, ctl).finally(() => { current = null; });
  return r;
}

async function run(opts: IntroOptions, ctl: { skip: boolean; label: string }) {
  if (!document.getElementById('intro-css')) { const s = document.createElement('style'); s.id = 'intro-css'; s.textContent = CSS; document.head.append(s); }
  const root = document.createElement('div'); root.id = 'intro';
  root.innerHTML = `<div class="bars"></div><div class="vig"></div><div class="scan"></div><div class="grain"></div><div class="flash"></div><div class="line"></div>
    <div class="skip">Press <b>Enter</b> to skip</div><div class="load"><b>Project Ghost</b><span>Loading</span></div>`;
  document.body.append(root);
  const q = <T extends Element>(s: string) => root.querySelector(s) as T;
  const line = q<HTMLDivElement>('.line'), flash = q<HTMLDivElement>('.flash'), bars = q<HTMLDivElement>('.bars'), hint = q<HTMLDivElement>('.skip'), load = q<HTMLDivElement>('.load'), loadText = q<HTMLSpanElement>('.load span');

  // Keys work from the first frame, including while loading: Enter/Esc skip (a vote in co-op), everything else is swallowed.
  let voted = false;
  const coop = !!opts.onEnter;
  const key = (e: KeyboardEvent) => {
    e.stopPropagation(); if (e.key !== 'F12') e.preventDefault();
    if (e.type !== 'keydown' || e.repeat || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    if (!coop) { ctl.skip = true; return; }
    if (!voted) { voted = true; hint.innerHTML = 'Waiting for the others to press <b>Enter</b>'; opts.onEnter!(); }
  };
  let clicked = false;
  const click = (e: Event) => { e.stopPropagation(); clicked = true; };
  addEventListener('keydown', key, true); addEventListener('keyup', key, true); addEventListener('pointerdown', click, true);
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

  // Load everything before the first cut, so the pictures land on the music.
  let loaded = 0, total = 0;
  const track = <T,>(p: Promise<T>) => { total++; return p.then(() => { loaded++; }, () => { loaded++; }); };
  const imgs = new Map<string, HTMLImageElement>(), jobs: Promise<void>[] = [];
  for (const s of SHOTS) for (const id of s.img ? [s.img] : (s.tiles?.split(' ').map(t => t.split(':')[0]) ?? [])) if (!imgs.has(id)) { const i = new Image(); i.className = 'shot'; i.alt = ''; i.src = `${BASE}shots/${id}.webp`; imgs.set(id, i); jobs.push(track(i.decode())); }
  jobs.push(track(document.fonts.load('20px HoldoutCap')), track(document.fonts.load('20px HoldoutMono')));
  let audio: HTMLAudioElement | undefined;
  jobs.push(track(findMusic().then(src => {
    if (!src) return;
    const a = Object.assign(document.createElement('audio'), { src, preload: 'auto', volume: 0.9 });
    root.append(a);
    return new Promise<void>(res => {
      a.addEventListener('canplaythrough', () => { audio = a; res(); }, { once: true });
      a.addEventListener('error', () => res(), { once: true }); // a broken file: run silent rather than never
      a.load();
    });
  })));
  let all = false; void Promise.all(jobs).then(() => { all = true; });
  while (!all && !ctl.skip) { loadText.textContent = `Loading ${Math.round(100 * loaded / Math.max(1, total))}%`; await sleep(100); }

  const offset = +(/[#&]introAt=(\d+(?:\.\d+)?)/.exec(location.hash)?.[1] ?? 0);
  if (!ctl.skip && audio) {
    audio.currentTime = offset;
    // Browsers can refuse sound without a recent click; then wait for one instead of running out of sync.
    while (!ctl.skip && !(await audio.play().then(() => true, () => false))) {
      loadText.textContent = 'Click to start'; clicked = false;
      while (!clicked && !ctl.skip) await sleep(50);
    }
  }
  load.remove();
  // The music is the clock: every cut reads its position, so a stall or slow device never pushes the pictures off the beat.
  const t0 = performance.now() - offset * 1000;
  const now = () => audio ? (audio.ended ? END : audio.currentTime) : (performance.now() - t0) / 1000;
  let shown = -1;

  // a bank of monitors: "id" or "id:flag" per screen (m mirrored, z close-up, g torn signal)
  const wall = (tiles: string) => {
    const list = tiles.split(' '), cols = list.length < 4 ? list.length : Math.ceil(Math.sqrt(list.length));
    const w = document.createElement('div'); w.className = 'wall';
    w.style.gridTemplate = `repeat(${Math.ceil(list.length / cols)}, 1fr) / repeat(${cols}, 1fr)`;
    list.forEach((t, n) => {
      const [id, flag] = t.split(':'), c = document.createElement('div'); c.className = `cell ${flag ?? ''}`;
      for (let k = 0; k < (flag === 'g' ? 2 : 1); k++) { const i = imgs.get(id)!.cloneNode() as HTMLImageElement; i.className = ''; c.append(i); }
      const label = document.createElement('b'); label.textContent = `CAM ${String(n + 1).padStart(2, '0')}`; c.append(label); w.append(c);
    });
    return w;
  };

  const show = (i: number) => {
    const s = SHOTS[i], next = SHOTS[i + 1]?.at ?? END;
    root.className = s.cls?.replace('flash', '').trim() ?? '';
    root.querySelector(':scope > .shot, :scope > .wall')?.remove();
    if (s.tiles) bars.before(wall(s.tiles));
    if (s.img) { const img = imgs.get(s.img)!; img.classList.toggle('alt', i % 2 === 1); img.style.setProperty('--d', `${next - s.at + 1}s`); img.style.animation = 'none'; void img.offsetWidth; img.style.animation = ''; bars.before(img); }
    if (line.textContent !== (s.text ?? '')) { line.textContent = s.text ?? ''; line.classList.remove('cap-in'); void line.offsetWidth; if (s.text) line.classList.add('cap-in'); } // not 'in': index.html hides .in outside co-op
    if (s.cls?.includes('flash')) { flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); }
  };

  await new Promise<void>(res => {
    let label = '';
    const tick = () => {
      const t = now();
      if (ctl.skip || t >= END) { res(); return; }
      if (ctl.label !== label) { label = ctl.label; hint.innerHTML = (voted ? 'Waiting: ' : 'Press <b>Enter</b> to skip &middot; ') + label; }
      let i = shown; while (i + 1 < SHOTS.length && SHOTS[i + 1].at <= t) i++;
      if (i !== shown && i >= 0) { shown = i; show(i); }
      if (audio && t > END - 3) audio.volume = Math.max(0, 0.9 * (END - t) / 3);
      requestAnimationFrame(tick);
    };
    tick();
  });

  removeEventListener('keydown', key, true); removeEventListener('keyup', key, true); removeEventListener('pointerdown', click, true);
  root.classList.add('out');
  if (audio) { const a = audio, v = a.volume, t1 = performance.now(); const fade = () => { const k = (performance.now() - t1) / 1200; a.volume = Math.max(0, v * (1 - k)); if (k < 1) requestAnimationFrame(fade); else a.pause(); }; fade(); }
  await sleep(1200);
  root.remove();
}
