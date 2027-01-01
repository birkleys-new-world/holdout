#!/usr/bin/env python3
"""Cuts the intro music (public/intro/music.ogg) from a public domain recording, and lists its accents for timing shots.

  python3 tools/intro_music.py <night_on_bald_mountain.ogg> [out.ogg]

Source: Mussorgsky, Night on Bald Mountain, Skidmore College Orchestra via Musopen, marked public domain:
https://commons.wikimedia.org/wiki/File:Modest_Mussorgsky_-_night_on_bald_mountain.ogg
Needs ffmpeg."""
import array, math, subprocess, sys

END = 258.0
# (starts in the intro, starts in the recording, length, fade in, fade out, gain dB)
PARTS = [
    (0.0, 0.9, 31.0, 0.3, 0.4, 2),          # the storm gathers, then silence
    (32.0, 176.07, 50.78, 0.01, 1.2, 1),    # slam: the decree, and the plague spreading
    (86.74, 334.66, 71.64, 0.01, 0.6, 0),   # they got back up, and the world falls apart
    (157.9, 469.25, 28.78, 0.6, 0.06, 1),   # the climax, cut off dead
    (186.68, 498.1, 22.0, 0.4, 1.5, 8),     # dawn: hiding, waiting
    (208.1, 606.1, 49.9, 1.2, 3.0, 6),      # the signal and the Ghosts
]

def build(src, out):
    f = []
    for i, (at, frm, n, fi, fo, db) in enumerate(PARTS):
        f.append(f"[0:a]atrim={frm}:{frm + n},asetpts=PTS-STARTPTS,afade=t=in:d={fi},afade=t=out:st={n - fo}:d={fo},volume={db}dB,adelay={round(at * 1000)}:all=1[p{i}]")
    f.append("".join(f"[p{i}]" for i in range(len(PARTS))) + f"amix=inputs={len(PARTS)}:normalize=0:duration=longest,alimiter=limit=0.89:level=0,apad,atrim=0:{END}[o]")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-filter_complex", ";".join(f), "-map", "[o]", "-map_metadata", "-1",
                    "-metadata", "title=Night on Bald Mountain (Holdout intro edit)", "-metadata", "artist=Mussorgsky, Skidmore College Orchestra via Musopen",
                    "-metadata", "copyright=Public domain", "-c:a", "libvorbis", "-q:a", "3", "-ar", "48000", out], check=True)

def levels(path, step=0.02):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], check=True, capture_output=True).stdout
    a = array.array("h"); a.frombytes(raw); h = int(8000 * step)
    return [20 * math.log10(math.sqrt(sum(x * x for x in a[i:i + h]) / h) / 32768 + 1e-5) for i in range(0, len(a) - h, h)]

def accents(path, rise=4.0, gap=0.3, step=0.02):
    """Seconds where the music jumps up, strongest first within each gap."""
    e = levels(path, step); k = int(0.16 / step); on = []
    for i in range(k, len(e) - 3):
        up = sum(e[i:i + 3]) / 3 - sum(e[i - k:i]) / k
        if up >= rise and e[i + 1] > -45: on.append((up, i * step))
    pick = []
    for o in sorted(on, reverse=True):
        if all(abs(o[1] - p[1]) >= gap for p in pick): pick.append(o)
    return sorted((round(t, 2), round(u, 1)) for u, t in pick)

if __name__ == "__main__":
    out = sys.argv[2] if len(sys.argv) > 2 else "public/intro/music.ogg"
    build(sys.argv[1], out)
    for t, u in accents(out): print(f"{t:7.2f}  +{u}")
