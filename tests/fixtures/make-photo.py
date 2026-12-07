# Makes the made-up photo tile the quick check uses in place of USGS imagery (run: python3 tests/fixtures/make-photo.py).
# photo-tile.jpg: 256 x 256, green and brown fields with a pale track and a dark patch; it is not a real photo.
import os, random
from PIL import Image, ImageDraw
here = os.path.dirname(os.path.abspath(__file__)); random.seed(7)
im = Image.new('RGB', (256, 256), (90, 120, 60)); d = ImageDraw.Draw(im)
for r in range(4):
    for c in range(4):
        base = random.choice([(84, 130, 62), (110, 150, 70), (140, 110, 72), (122, 96, 66), (96, 140, 80)])
        d.rectangle([c * 64 + 2, r * 64 + 2, c * 64 + 61, r * 64 + 61], fill=tuple(max(0, min(255, v + random.randint(-8, 8))) for v in base))
d.line([(0, 200), (120, 120), (256, 90)], fill=(205, 195, 170), width=5)
d.ellipse([150, 160, 220, 225], fill=(40, 70, 40))
im.save(os.path.join(here, 'photo-tile.jpg'), quality=85)
