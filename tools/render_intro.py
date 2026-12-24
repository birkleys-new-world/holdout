"""Render the opening cinematic to a standalone MP4 (for sharing/reviewing outside the game).

Reads the SHOTS table and END from src/view/intro.ts, so the video always matches the in-game cut.
Usage (from the repo root): python3 tools/render_intro.py [out.mp4]
Needs ffmpeg and Pillow. Music: the first public/intro/music.* file found.
"""
import glob, os, re, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else "docs/intro/intro-preview.mp4"
W, H, FPS = 1280, 720, 24
src = open("src/view/intro.ts").read()
END = float(re.search(r"export const END = ([\d.]+);", src).group(1))
shots = []
for l in re.search(r"export const SHOTS: Shot\[\] = \[(.*?)\];", src, re.S).group(1).splitlines():
    m = re.search(r"at: ([\d.]+)", l)
    if not m:
        continue
    g = lambda k: (re.search(k + r": '((?:[^'\\]|\\.)*)'", l) or [None, None])[1]
    t = g("text")
    tiles = g("tiles")
    shots.append(dict(at=float(m[1]), img=g("img"), text=t.encode().decode("unicode_escape") if t else None, cls=g("cls") or "", tiles=tiles))

CAP, MONO = "public/intro/fonts/Oswald.ttf", "public/intro/fonts/ShareTechMono.ttf"
def cap(size, weight):
    f = ImageFont.truetype(CAP, size)
    try: f.set_variation_by_axes([weight])
    except Exception: pass
    return f

def wrap(d, txt, f, maxw):
    out, cur = [], ""
    for w in txt.split():
        n = (cur + " " + w).strip()
        if d.textlength(n, font=f) > maxw and cur: out.append(cur); cur = w
        else: cur = n
    return out + [cur]

def spaced(d, xy, txt, f, fill, track):
    x, y = xy
    for ch in txt:
        d.text((x, y), ch, font=f, fill=fill); x += d.textlength(ch, font=f) + track

def width(d, txt, f, track): return sum(d.textlength(c, font=f) for c in txt) + track * max(0, len(txt) - 1)

def caption(path, s):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 64], fill=(0, 0, 0, 255)); d.rectangle([0, H - 64, W, H], fill=(0, 0, 0, 255))
    t, c = s["text"], s["cls"]
    if t:
        if "title" in c:
            f = cap(150, 700); tr = 40; w = width(d, t, f, tr)
            spaced(d, ((W - w) / 2 + 3, 238), t, f, (0, 0, 0, 160), tr); spaced(d, ((W - w) / 2, 232), t, f, (255, 255, 255, 255), tr)
        elif "decree" in c:
            f = cap(88, 700); tr = 6; w = width(d, t, f, tr)
            d.rectangle([0, 298, W, 422], fill=(196, 35, 27, 225)); spaced(d, ((W - w) / 2, 304), t, f, (255, 255, 255, 255), tr)
        else:
            brief = "brief" in c
            f = ImageFont.truetype(MONO, 31) if brief else cap(32, 500); tr = 0 if brief else 4
            lines = wrap(d, ("> " + t) if brief else t.upper(), f, 1000); y = 596 - len(lines) * 44
            for ln in lines:
                x = (W - width(d, ln, f, tr)) / 2
                for dx, dy in ((2, 2), (-2, 2), (2, -2), (-2, -2), (0, 3)): spaced(d, (x + dx, y + dy), ln, f, (0, 0, 0, 220), tr)
                spaced(d, (x, y), ln, f, (207, 238, 255, 255) if brief else (243, 234, 214, 255), tr); y += 44
    im.save(path)

def wall(path, tiles):
    items = tiles.split(); n = len(items); cols = n if n < 4 else int(n ** 0.5 + 0.999); rows = -(-n // cols)
    im = Image.new("RGB", (W, H), (11, 9, 8)); top, gap = 64, 6
    cw, ch = (W - gap * (cols - 1)) / cols, (H - 2 * top - gap * (rows - 1)) / rows
    f = ImageFont.truetype(MONO, 14)
    for k, item in enumerate(items):
        name, _, flag = item.partition(":"); w, h = round(cw), round(ch)
        src = Image.open(f"public/intro/shots/{name}.webp").convert("RGB")
        if flag == "m": src = src.transpose(Image.FLIP_LEFT_RIGHT)
        z = 1.45 if flag == "z" else 1.0; sc = max(w / src.width, h / src.height) * z
        big = src.resize((round(src.width * sc), round(src.height * sc)))
        x, y = (big.width - w) // 2, (big.height - h) // 2; cell = big.crop((x, y, x + w, y + h))
        if flag == "g":
            band = (0, int(h * .34), w, int(h * .54)); cell.paste(cell.crop(band), (int(w * .07), band[1]))
        d = ImageDraw.Draw(cell); d.rectangle([0, 0, w - 1, h - 1], outline=(96, 92, 84))
        d.text((7, 5), f"CAM {k + 1:02d}", font=f, fill=(243, 234, 214), stroke_width=1, stroke_fill=(0, 0, 0))
        im.paste(cell, (round((cw + gap) * (k % cols)), top + round((ch + gap) * (k // cols))))
    d = ImageDraw.Draw(im, "RGBA")
    for y in range(top, H - top, 4): d.rectangle([0, y, W, y + 1], fill=(0, 0, 0, 90))
    im.save(path)

tmp = tempfile.mkdtemp(prefix="intro-render-", dir=os.environ.get("TMPDIR"))
parts = []
for i, s in enumerate(shots):
    nxt = shots[i + 1]["at"] if i + 1 < len(shots) else END; n = round(nxt * FPS) - round(s["at"] * FPS); D = n / FPS  # whole frames from the start, so rounding never drifts off the music
    cp = f"{tmp}/cap{i:03d}.png"; caption(cp, s); out = f"{tmp}/seg{i:03d}.mp4"
    if s["tiles"]:
        wp = f"{tmp}/wall{i:03d}.png"; wall(wp, s["tiles"])
        inp = ["-loop", "1", "-framerate", str(FPS), "-t", str(D), "-i", wp]; fc = "[0][1]overlay[v0]"
    elif s["img"] and "black" not in s["cls"]:
        z = f"1.02+0.06*on/{n}" if i % 2 == 0 else f"1.08-0.06*on/{n}"
        if "hit" in s["cls"]: z = f"{1.21 if 'close' in s['cls'] else 1.04}+0.05*on/{n}"  # climax: hard cut, short push in
        inp = ["-loop", "1", "-framerate", str(FPS), "-t", str(D), "-i", f"public/intro/shots/{s['img']}.webp"]
        fc = f"[0]{'hflip,' if 'mirror' in s['cls'] else ''}scale=1920:1280,crop=1920:1080,zoompan=z='{z}':d=1:x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':s={W}x{H}:fps={FPS}[b];[b][1]overlay[v0]"
    else:
        inp = ["-f", "lavfi", "-t", str(D), "-i", f"color=black:s={W}x{H}:r={FPS}"]; fc = "[0][1]overlay[v0]"
    fc += ";[v0]fade=t=in:st=0:d=0.45:color=white[v]" if "flash" in s["cls"] else ";[v0]null[v]"
    subprocess.run(["ffmpeg", "-v", "error", "-y", *inp, "-loop", "1", "-framerate", str(FPS), "-t", str(D), "-i", cp, "-filter_complex", fc,
                    "-map", "[v]", "-frames:v", str(n), "-c:v", "libx264", "-preset", "veryfast", "-crf", "27", "-pix_fmt", "yuv420p", out], check=True)
    parts.append(f"file '{out}'")
open(f"{tmp}/list.txt", "w").write("\n".join(parts))
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", f"{tmp}/list.txt", "-c", "copy", f"{tmp}/video.mp4"], check=True)
music = sorted(glob.glob("public/intro/music.*"))
mux = ["-i", music[0], "-map", "0:v", "-map", "1:a", "-af", f"afade=t=out:st={END - 3}:d=3", "-c:a", "aac", "-b:a", "160k"] if music else ["-map", "0:v"]
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{tmp}/video.mp4", *mux, "-c:v", "copy", "-t", str(END), "-movflags", "+faststart", OUT], check=True)
print(f"{OUT}: {len(shots)} shots, {END:.0f}s, music={music[0] if music else 'none'}")
