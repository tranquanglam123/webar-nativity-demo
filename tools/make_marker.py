"""Generate the image-tracking marker (a printable 'Follow the Star' poster).

Image trackers need lots of high-contrast, non-repeating corners, so the art is
a dense night sky with flared stars, jagged hills and a framed border.
Seeded, so the output is reproducible.

usage: python tools/make_marker.py assets/marker-star.png
"""
import math
import random
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1000, 1000
rng = random.Random(1225)


def font(size, bold=True):
    for name in (["georgiab.ttf", "timesbd.ttf"] if bold else ["georgia.ttf", "times.ttf"]):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


img = Image.new("RGB", (W, H))
px = img.load()
# vertical night gradient
for y in range(H):
    t = y / H
    r, g, b = int(8 + 20 * t), int(14 + 30 * t), int(48 + 50 * t)
    for x in range(W):
        px[x, y] = (r, g, b)

d = ImageDraw.Draw(img)

# star field: varied sizes, some with cross flares. Tested in tools/test_fakecam.mjs:
# this version detects at a 7 degree tilt; a nebula-noise sky and a bolder,
# sparser star field both did worse, so keep it unless you re-test.
for _ in range(900):
    x, y = rng.randrange(40, W - 40), rng.randrange(40, int(H * 0.72))
    s = rng.choice([1, 1, 1, 2, 2, 3])
    c = rng.choice([(255, 255, 255), (255, 240, 200), (200, 220, 255)])
    d.ellipse([x - s, y - s, x + s, y + s], fill=c)
    if s >= 2 and rng.random() < 0.35:
        L = s * rng.randint(3, 6)
        d.line([x - L, y, x + L, y], fill=c, width=1)
        d.line([x, y - L, x, y + L], fill=c, width=1)

# the big star, upper right, eight points with a soft glow
cx, cy, R = 690, 250, 95
glow = Image.new("RGB", (W, H), (0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse([cx - 160, cy - 160, cx + 160, cy + 160], fill=(120, 95, 30))
glow = glow.filter(ImageFilter.GaussianBlur(60))
img = Image.blend(img, Image.composite(glow, img, glow.convert("L")), 0.9)
d = ImageDraw.Draw(img)
pts = []
for i in range(16):
    a = -math.pi / 2 + i * math.pi / 8
    r = R if i % 4 == 0 else (R * 0.55 if i % 2 == 0 else R * 0.22)
    pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
d.polygon(pts, fill=(255, 226, 140), outline=(255, 255, 255))
d.line([cx, cy + R, cx - 40, cy + 360], fill=(255, 226, 140), width=3)  # beam down to the stable

# jagged hills (two layers)
def hills(base, amp, color, seed):
    r2 = random.Random(seed)
    poly, x = [(0, H)], 0
    while x <= W:
        poly.append((x, base - r2.randint(0, amp)))
        x += r2.randint(18, 45)
    poly += [(W, H)]
    d.polygon(poly, fill=color)

hills(700, 90, (34, 30, 58), 7)
hills(760, 60, (20, 18, 36), 11)

# stable silhouette with lit doorway, under the beam
sx, sy = 560, 690
d.polygon([(sx, sy), (sx + 90, sy - 70), (sx + 180, sy)], fill=(14, 10, 22))
d.rectangle([sx + 15, sy, sx + 165, sy + 90], fill=(14, 10, 22))
d.rectangle([sx + 70, sy + 30, sx + 110, sy + 90], fill=(255, 196, 90))
# palm trees
for tx, ty in [(150, 720), (300, 740), (860, 735)]:
    d.line([tx, ty, tx + 6, ty - 110], fill=(14, 10, 22), width=7)
    top = (tx + 6, ty - 110)
    for k in range(-3, 4):
        if k == 0:
            continue
        mid = (top[0] + 28 * k / abs(k) * (0.6 + 0.2 * abs(k)), top[1] - 22 + 7 * abs(k))
        tip = (top[0] + 22 * k, top[1] + 8 + 9 * abs(k))
        d.line([top, mid, tip], fill=(14, 10, 22), width=6, joint="curve")

# title block
d.rectangle([0, 820, W, H], fill=(16, 12, 30))
title = "FOLLOW THE STAR"
f = font(78)
tw = d.textlength(title, font=f)
d.text(((W - tw) / 2, 838), title, font=f, fill=(255, 226, 140))
sub = "Scan to see the Star of Bethlehem appear"
f2 = font(30, bold=False)
d.text(((W - d.textlength(sub, font=f2)) / 2, 935), sub, font=f2, fill=(230, 230, 245))

# gold frame with a non-periodic notch pattern (helps orientation)
d.rectangle([10, 10, W - 11, H - 11], outline=(212, 175, 80), width=8)
d.rectangle([26, 26, W - 27, H - 27], outline=(212, 175, 80), width=2)
for i, x in enumerate(range(60, W - 60, 37)):
    h = 6 + (i * 7) % 11
    d.rectangle([x, 18 - h // 2, x + 6, 18 + h // 2], fill=(212, 175, 80))

img.save(sys.argv[1] if len(sys.argv) > 1 else "marker-star.png")
print("ok")
