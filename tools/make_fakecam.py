"""Build a fake-camera frame: the poster hung slightly skewed on a textured wall.
usage: python tools/make_fakecam.py assets/marker-star.png out.png
"""
import random
import sys

from PIL import Image, ImageFilter

marker = Image.open(sys.argv[1]).convert("RGB")
W, H = 1280, 720
rng = random.Random(3)

wall = Image.new("RGB", (W, H), (150, 140, 128))
px = wall.load()
for y in range(H):
    for x in range(W):
        n = rng.randint(-12, 12)
        px[x, y] = (150 + n, 140 + n, 128 + n)
wall = wall.filter(ImageFilter.GaussianBlur(1.2))

SZ = int(sys.argv[3]) if len(sys.argv) > 3 else 470
ANG = float(sys.argv[4]) if len(sys.argv) > 4 else 7
m = marker.resize((SZ, round(SZ * marker.height / marker.width)))
m = m.rotate(ANG, expand=True, fillcolor=(0, 0, 0))
mask = Image.new("L", (SZ, round(SZ * marker.height / marker.width)), 255).rotate(ANG, expand=True)
wall.paste(m, (W // 2 - m.width // 2 + 60, H // 2 - m.height // 2), mask)
wall = wall.filter(ImageFilter.GaussianBlur(0.6))  # a little camera softness
wall.save(sys.argv[2])
print("ok")
