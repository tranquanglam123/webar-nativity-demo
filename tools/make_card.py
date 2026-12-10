"""Printable / on-screen test card: QR code to open the experience + the poster to point at.
usage: python tools/make_card.py <url> assets/marker-star.png media/test-card.png
"""
import sys

import qrcode
from PIL import Image, ImageDraw, ImageFont

url, marker_path, out = sys.argv[1:4]


def font(size, bold=False):
    for n in (["georgiab.ttf"] if bold else ["georgia.ttf"]):
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            pass
    return ImageFont.load_default()


W, H = 1600, 900
card = Image.new("RGB", (W, H), (250, 247, 240))
d = ImageDraw.Draw(card)

qr = qrcode.QRCode(border=2, box_size=12, error_correction=qrcode.constants.ERROR_CORRECT_M)
qr.add_data(url)
qr.make(fit=True)
q = qr.make_image(fill_color="black", back_color="white").convert("RGB").resize((460, 460), Image.NEAREST)
card.paste(q, (90, 200))

m = Image.open(marker_path).convert("RGB").resize((700, 700))
card.paste(m, (W - 700 - 90, 100))

d.text((90, 90), "1. Scan with your phone camera", font=font(40, True), fill=(30, 25, 50))
d.text((90, 690), "2. Tap start, then point the phone", font=font(34), fill=(30, 25, 50))
d.text((90, 735), "    at the poster on the right", font=font(34), fill=(30, 25, 50))
d.text((90, 820), url, font=font(22), fill=(110, 100, 130))
card.save(out)
print("ok")
