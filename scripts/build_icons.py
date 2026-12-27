"""Draw the app icons: a mountain inside the two ring routes."""
import sys
from PIL import Image, ImageDraw

OUT = sys.argv[1]


def icon(size, scale=1.0):
    n = 1024
    im = Image.new("RGB", (n, n), "#0b2a45")
    d = ImageDraw.Draw(im)
    s = lambda v: n / 2 + (v - 512) * scale
    box = lambda m: [s(m), s(m), s(1024 - m), s(1024 - m)]
    d.arc(box(110), 200, 20, fill="#ff7a00", width=int(72 * scale))
    d.arc(box(110), 20, 200, fill="#00b04f", width=int(72 * scale))
    for pts, c in (([(916, 400), (780, 372), (930, 250)], "#ff7a00"), ([(108, 624), (244, 652), (94, 774)], "#00b04f")):
        d.polygon([(s(x), s(y)) for x, y in pts], fill=c)
    d.polygon([(s(x), s(y)) for x, y in [(250, 690), (450, 330), (545, 480), (620, 390), (790, 690)]], fill="#ffffff")
    d.polygon([(s(x), s(y)) for x, y in [(450, 330), (545, 480), (505, 520), (455, 470), (400, 520), (362, 488)]], fill="#8cc0e6")
    return im.resize((size, size), Image.LANCZOS)


icon(180).save(f"{OUT}/icon-180.png")
icon(192).save(f"{OUT}/icon-192.png")
icon(512).save(f"{OUT}/icon-512.png")
icon(512, 0.76).save(f"{OUT}/icon-maskable.png")
