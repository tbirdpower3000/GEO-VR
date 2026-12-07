# Makes the two made-up files the quick check uses in place of Macrostrat (run: python3 tests/fixtures/make-geology.py).
# geology-tile.png: 256 x 256, a few coloured translucent areas and a dark line, like a geology map tile.
# macrostrat-unit.json: a MADE-UP answer in the shape the code expects; it is not real Macrostrat data.
import json, os
from PIL import Image, ImageDraw
here = os.path.dirname(os.path.abspath(__file__))
im = Image.new('RGBA', (256, 256), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
d.polygon([(0, 0), (150, 0), (110, 120), (0, 160)], fill=(230, 120, 60, 200))
d.polygon([(150, 0), (256, 0), (256, 110), (110, 120)], fill=(90, 160, 220, 200))
d.polygon([(0, 160), (110, 120), (256, 110), (256, 256), (0, 256)], fill=(150, 200, 90, 200))
d.polygon([(60, 190), (160, 170), (200, 230), (90, 245)], fill=(190, 90, 170, 200))
d.line([(0, 160), (110, 120), (256, 110)], fill=(30, 30, 40, 255), width=3)
im.save(os.path.join(here, 'geology-tile.png'))
json.dump({'_note': 'MADE UP for the quick check; not real Macrostrat data',
  'success': {'data': [{'name': 'Test volcanic unit', 'b_int_name': 'Miocene', 't_int_name': 'Pliocene', 'b_age': 20, 't_age': 3, 'lith': 'Major:{andesite},Minor:{basalt}'}]}},
  open(os.path.join(here, 'macrostrat-unit.json'), 'w'), indent=1)
