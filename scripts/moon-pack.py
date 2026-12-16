# Makes GEO-VR's Moon globe pack (assets/moon/) from the Planetary Modeling Atlas's moon.json
# (github.com/tbirdpower3000/planetary-atlas-v15mk2). It follows scripts/earth-pack.py. Run it again whenever that file changes:
#   python3 scripts/moon-pack.py ../planetary-atlas-v15mk2/moon.json
# It needs Pillow and numpy. What it writes:
#   colour.jpg   the atlas's Moon photo (LRO Wide Angle Camera colour), 2048 by 1024 (equirectangular, west edge at 180 W)
#   relief.jpg   the atlas's height grid drawn as a picture, with hill shading
#   grids.bin    the same heights as numbers (16-bit little-endian, 720 by 361, rows from 90 N, columns from 180 W, every
#                half degree, whole metres), so the globe can say the height under the ring
#   moon.json    the layers, the radius (1737.151 km), the named sites (rounded to 0.01 degree: about 300 m on the
#                Moon), the sources
#   SOURCES.md   each source with its licence and how exact it is
# The colours keep to GEO-VR's own rule: no yellow (CORRECTIONS.md, C1). The relief is grey with a faint cool tint.
# Only the Moon is in here: no place on Earth.
import base64, io, json, os, sys
import numpy as np
from PIL import Image

src = sys.argv[1] if len(sys.argv) > 1 else '../planetary-atlas-v15mk2/moon.json'
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'moon')
os.makedirs(out, exist_ok=True)
d = json.load(open(src, encoding='utf-8'))
W, H = 2048, 1024


def save(img, name, q=82):
    img.convert('RGB').save(os.path.join(out, name), 'JPEG', quality=q, optimize=True, progressive=True)


# the photo, made 2048 across (the atlas's picture already starts at 180 W)
pics = {i['id']: i for i in d['images']}
raw = base64.b64decode(pics['wac']['src'].split(',', 1)[1])
save(Image.open(io.BytesIO(raw)).convert('RGB').resize((W, H), Image.LANCZOS), 'colour.jpg')

grids = {g['id']: g for g in d['grids']}


def grid(g):  # the atlas's grids start at 0 degrees longitude; turned here to start at 180 W, as the pictures do
    a = np.frombuffer(base64.b64decode(g['b64']), dtype='<i2').reshape(g['rows'], g['cols']).astype(np.float32)
    return np.roll(a, (g['cols'] - 1) // 2 if g['cols'] % 2 else g['cols'] // 2, axis=1) * (g.get('scale') or 1)


def ramp(stops, t):
    t = np.clip(t, 0, 1)
    xs = [s[0] for s in stops]
    return np.stack([np.interp(t, xs, [s[c + 1] for s in stops]) for c in range(3)], -1)


def big(a):  # a grid (rows from 90 N down, columns from 180 W) stretched to the picture's size
    return np.asarray(Image.fromarray(a.astype(np.float32), mode='F').resize((W, H), Image.BILINEAR))


# low ground dark, high ground light: greys with a faint blue-grey in the lows (no yellow)
MOON = [(0, 52, 60, 78), (0.3, 104, 108, 118), (0.6, 160, 160, 164), (1, 236, 236, 238)]
topo = grid(grids['topo'])
tb = big(topo)
rgb = ramp(MOON, (tb + 8000) / 18000)
# hill shading from the north-west, a little stronger than the Earth's because the Moon has no sea or colour to help
gy, gx = np.gradient(tb)
lat = np.linspace(90, -90, H)[:, None]
gx = gx / np.maximum(0.05, np.cos(np.radians(lat)))
k = 1 / 400.0
nx, ny, nz = -gx * k, gy * k, np.ones_like(tb)
n = np.sqrt(nx * nx + ny * ny + nz * nz)
L = np.array([-0.5, 0.5, 0.7]); L = L / np.linalg.norm(L)
shade = (nx * L[0] + ny * L[1] + nz * L[2]) / n
rgb = rgb * (0.5 + 0.6 * np.clip(shade, 0, 1))[..., None]
save(Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)), 'relief.jpg')

# the numbers, 720 by 361 (every other point of the 1440 by 721 grid), whole metres
R, C = 361, 720
a = topo
if a.shape != (R, C):
    a = a[::2, ::2]
q = np.round(a).astype('<i2')
open(os.path.join(out, 'grids.bin'), 'wb').write(q.tobytes())
meta = [{'id': 'topo', 'unit': 'm', 'scale': 1, 'offset': 0}]

r2 = lambda v: round(float(v), 2)
places = [[s['name'], r2(s['lat']), r2(((s['lon'] + 180) % 360) - 180), s['cat'], s.get('note', '')] for s in d['sites']]
places += [[f[0], r2(f[1]), r2(((f[2] + 180) % 360) - 180), 'feature', ''] for f in d['features']]
pack = {
    'id': 'moon', 'name': 'Moon', 'radiusKm': d['radiusKm'],
    'from': 'Planetary Modeling Atlas (github.com/tbirdpower3000/planetary-atlas-v15mk2), moon.json',
    'layers': [
        {'id': 'colour', 'label': 'Colour', 'pic': 'colour.jpg', 'note': pics['wac']['note']},
        {'id': 'relief', 'label': 'Relief', 'pic': 'relief.jpg', 'grid': 'topo', 'note': grids['topo']['note']},
    ],
    'grids': {'file': 'grids.bin', 'rows': R, 'cols': C, 'list': meta},
    'kinds': {'crew': 'Crewed landing', 'robot': 'Robotic landing', 'crash': 'Crash or impactor', 'plan': 'Planned', 'feature': 'Feature'},
    'places': places,
    'sources': d['sources'],
}
json.dump(pack, open(os.path.join(out, 'moon.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

open(os.path.join(out, 'SOURCES.md'), 'w', encoding='utf-8').write('''# Where the Moon globe's data comes from

None of this data was made for GEO-VR. It is the Planetary Modeling Atlas's Moon pack
(github.com/tbirdpower3000/planetary-atlas-v15mk2, `moon.json`), redrawn for the globe by `scripts/moon-pack.py`:
the photo made 2048 by 1024, the height grid drawn as a picture and kept as numbers every half degree, and the named
sites rounded to 0.01 degree (about 300 m on the Moon). The atlas credits these sources; this is their published
work, reformatted.

- Wieczorek (2015), LOLA shape MoonTopo2600p (heights above a 1737.151 km sphere), gridded by Fatiando a Terra: https://github.com/fatiando-data/moon-topography-10arcmin
  Licence: CC BY 4.0 as published by Fatiando a Terra (the LOLA data itself is NASA, public domain). Accuracy: kept
  every half degree (about 15 km on the Moon), so a crater or a mountain reads as a broad bump; heights to within
  tens of metres in the full model, worse where the laser tracks are far apart.
- LRO Wide Angle Camera colour mosaic, NASA SVS CGI Moon Kit: https://svs.gsfc.nasa.gov/4720
  Licence: NASA, public domain (credit NASA/GSFC/Arizona State University). Accuracy: drawn 2048 pixels round the Moon,
  one pixel about 5 km; the colour is enhanced to show iron-rich maria and bright highlands, not the true colour.
- Landing and crash sites: List of artificial objects on the Moon (Wikipedia, CC BY-SA 4.0): https://en.wikipedia.org/wiki/List_of_artificial_objects_on_the_Moon
  Accuracy: spots rounded to 0.01 degree; the notes are short summaries, not checked against each agency. Robotic
  landers and crashes are all kept.
- The atlas's named features (the big basins and seas): the atlas's own list, public records.

The atlas also lists Goossens et al. (2020) GRAIL gravity, Lognonne et al. (2003) moonquakes and Tai Udovicic et al.
(2023) polar craters. GEO-VR's Moon pack does not use them yet.

The colours of the relief picture are GEO-VR's own (grey, no yellow, CORRECTIONS.md C1).
''')
for f in sorted(os.listdir(out)):
    print(f, os.path.getsize(os.path.join(out, f)))
