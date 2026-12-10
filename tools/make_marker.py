"""Generate the image-tracking marker: a stained-glass 'Follow the Star' poster.

Why stained glass: MindAR matches corner-like features. Every junction of the
lead lines between random glass cells is a unique corner, and the cells give
strong light/dark contrast. Earlier versions (a dark night sky full of identical
star dots, then a nebula sky) tracked only with Chrome's software renderer and
never on a GPU or a phone. Re-test with tools/test_fakecam.mjs (GPU mode)
after any change.

Seeded, so the output is reproducible.
usage: python tools/make_marker.py assets/marker-star.png
"""
import colorsys
import math
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1000, 1000
rng = random.Random(1225)
nrng = np.random.default_rng(1225)

STAR = (690, 250)  # app.js PAINTED_STAR = (0.19, 0.25) in marker units
HORIZON = 690


def font(size, bold=True):
    for name in (["georgiab.ttf", "timesbd.ttf"] if bold else ["georgia.ttf", "times.ttf"]):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


# ---- stained-glass cells (Voronoi on a half-res grid, then upscaled) ----
seeds = np.column_stack([nrng.uniform(0, W, 420), nrng.uniform(0, H, 420)]).astype(np.float32)
hw, hh = W // 2, H // 2
gy, gx = np.mgrid[0:hh, 0:hw].astype(np.float32) * 2
pts = np.column_stack([gx.ravel(), gy.ravel()])
labels = np.empty(len(pts), np.int32)
for i in range(0, len(pts), 25000):
    chunk = pts[i:i + 25000]
    d2 = ((chunk[:, None, :] - seeds[None, :, :]) ** 2).sum(-1)
    labels[i:i + 25000] = d2.argmin(1)
labels = labels.reshape(hh, hw)


def cell_color(sx, sy):
    dist_star = math.hypot(sx - STAR[0], sy - STAR[1])
    if dist_star < 200:  # golden halo around the star
        h, s, v = rng.uniform(0.09, 0.14), rng.uniform(0.55, 0.9), rng.uniform(0.75, 1.0)
    elif sy < HORIZON:  # sky: blues and violets, wide range of brightness
        h, s, v = rng.uniform(0.55, 0.78), rng.uniform(0.45, 0.9), rng.uniform(0.3, 0.95)
    else:  # ground: earthy reds, ambers, greens
        h = rng.choice([rng.uniform(0.0, 0.08), rng.uniform(0.25, 0.38)])
        s, v = rng.uniform(0.5, 0.85), rng.uniform(0.35, 0.8)
    r, g, b = colorsys.hsv_to_rgb(h, s, v)
    return (int(r * 255), int(g * 255), int(b * 255))


palette = np.array([cell_color(*seeds[i]) for i in range(len(seeds))], np.uint8)
glass = Image.fromarray(palette[labels]).resize((W, H), Image.NEAREST)

# subtle mottling inside each pane, like real glass
mott = Image.fromarray((nrng.random((125, 125)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)
glass = Image.blend(glass, Image.merge("RGB", (mott, mott, mott)), 0.12)

# lead lines: wherever the cell label changes
lab = np.asarray(Image.fromarray(labels.astype(np.int32)).resize((W, H), Image.NEAREST))
edge = np.zeros((H, W), bool)
edge[:, 1:] |= lab[:, 1:] != lab[:, :-1]
edge[1:, :] |= lab[1:, :] != lab[:-1, :]
lead = Image.fromarray((edge * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
img = Image.composite(Image.new("RGB", (W, H), (22, 18, 26)), glass, lead)
d = ImageDraw.Draw(img)

# ---- the star, eight points, with a dark outline so it reads against the glass ----
cx, cy, R = STAR[0], STAR[1], 95
star = []
for i in range(16):
    a = -math.pi / 2 + i * math.pi / 8
    r = R if i % 4 == 0 else (R * 0.55 if i % 2 == 0 else R * 0.22)
    star.append((cx + r * math.cos(a), cy + r * math.sin(a)))
d.polygon(star, fill=(255, 236, 170))
d.line(star + [star[0]], fill=(22, 18, 26), width=6, joint="curve")
d.line([cx, cy + R, cx - 40, cy + 360], fill=(255, 236, 170), width=7)  # beam to the stable

# ---- stable silhouette with a lit doorway, under the beam ----
sx, sy = 560, 690
d.polygon([(sx, sy), (sx + 90, sy - 70), (sx + 180, sy)], fill=(22, 18, 26))
d.rectangle([sx + 15, sy, sx + 165, sy + 90], fill=(22, 18, 26))
d.rectangle([sx + 70, sy + 30, sx + 110, sy + 90], fill=(255, 196, 90))
# three palm trees
for tx, ty in [(150, 720), (300, 740), (860, 735)]:
    d.line([tx, ty, tx + 6, ty - 110], fill=(22, 18, 26), width=9)
    top = (tx + 6, ty - 110)
    for k in range(-3, 4):
        if k == 0:
            continue
        mid = (top[0] + 28 * k / abs(k) * (0.6 + 0.2 * abs(k)), top[1] - 22 + 7 * abs(k))
        tip = (top[0] + 22 * k, top[1] + 8 + 9 * abs(k))
        d.line([top, mid, tip], fill=(22, 18, 26), width=8, joint="curve")

# ---- title block ----
d.rectangle([0, 820, W, H], fill=(22, 18, 26))
title = "FOLLOW THE STAR"
f = font(78)
d.text(((W - d.textlength(title, font=f)) / 2, 838), title, font=f, fill=(255, 226, 140))
sub = "Scan to see the Star of Bethlehem appear"
f2 = font(30, bold=False)
d.text(((W - d.textlength(sub, font=f2)) / 2, 935), sub, font=f2, fill=(235, 232, 245))

# ---- frame ----
d.rectangle([4, 4, W - 5, H - 5], outline=(212, 175, 80), width=10)

img.save(sys.argv[1] if len(sys.argv) > 1 else "marker-star.png")
print("ok")
