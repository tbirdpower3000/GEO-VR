# Makes GEO-VR's Earth globe pack (assets/earth/) from the Planetary Modeling Atlas's earth.json
# (github.com/tbirdpower3000/planetary-atlas-v15mk2). Run it again whenever that file changes:
#   python3 scripts/earth-pack.py ../planetary-atlas-v15mk2/earth.json
# It needs Pillow and numpy. What it writes:
#   colour.jpg, clouds.jpg, night.jpg  the atlas's photo layers, 2048 by 1024 (equirectangular, west edge at 180 W)
#   relief.jpg, gravity.jpg, geoid.jpg the atlas's three grids drawn as pictures, with hill shading on the relief
#   grids.bin                          the same three grids as numbers (16-bit, 720 by 361, rows from 90 N, columns
#                                      from 180 W, every half degree), so the globe can say the value under the ring
#   earth.json                         the layers, the named places (rounded to 0.01 degree: about 1 km), the sources
# The colours keep to GEO-VR's own rule: no yellow (CORRECTIONS.md, C1).
import base64, io, json, os, sys
import numpy as np
from PIL import Image

src = sys.argv[1] if len(sys.argv) > 1 else '../planetary-atlas-v15mk2/earth.json'
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'earth')
os.makedirs(out, exist_ok=True)
d = json.load(open(src, encoding='utf-8'))
W, H = 2048, 1024


def save(img, name, q=82):
    img.convert('RGB').save(os.path.join(out, name), 'JPEG', quality=q, optimize=True, progressive=True)


# the photo layers, made 2048 across
pics = {i['id']: i for i in d['images']}
for key, name in (('vis', 'colour.jpg'), ('visc', 'clouds.jpg'), ('night', 'night.jpg')):
    raw = base64.b64decode(pics[key]['src'].split(',', 1)[1])
    im = Image.open(io.BytesIO(raw)).convert('RGB').resize((W, H), Image.LANCZOS)
    if key == 'night':  # the lights are faint in the atlas's picture: lifted so they read through the lenses
        im = Image.fromarray(np.clip(255 * (np.asarray(im) / 255.0) ** 0.6, 0, 255).astype(np.uint8))
    save(im, name)

grids = {g['id']: g for g in d['grids']}


def grid(g):  # the atlas's grids start at 0 degrees longitude; turned here to start at 180 W, as the pictures do
    a = np.frombuffer(base64.b64decode(g['b64']), dtype='<i2').reshape(g['rows'], g['cols']).astype(np.float32)
    return np.roll(a, (g['cols'] - 1) // 2 if g['cols'] % 2 else g['cols'] // 2, axis=1) * (g.get('scale') or 1)


def ramp(stops, t):
    t = np.clip(t, 0, 1)
    xs = [s[0] for s in stops]
    return np.stack([np.interp(t, xs, [s[c + 1] for s in stops]) for c in range(3)], -1)


def big(a):  # a grid (rows from 90 N down, columns from 180 W) stretched to the pictures' size
    im = Image.fromarray(a.astype(np.float32), mode='F').resize((W, H), Image.BILINEAR)
    return np.asarray(im)


SEA = [(0, 12, 26, 74), (0.5, 32, 82, 156), (0.85, 82, 150, 206), (1, 150, 200, 230)]
LAND = [(0, 62, 128, 82), (0.12, 108, 150, 96), (0.3, 150, 140, 112), (0.55, 160, 112, 72), (0.8, 132, 108, 98), (1, 246, 246, 248)]
DIV = [(0, 25, 45, 120), (0.2, 50, 105, 190), (0.4, 160, 195, 230), (0.5, 240, 236, 228), (0.6, 232, 184, 150), (0.8, 201, 110, 66), (1, 120, 32, 25)]

topo = grid(grids['topo'])
tb = big(topo)
rgb = np.where((tb < 0)[..., None], ramp(SEA, (tb + 8000) / 8000), ramp(LAND, tb / 6000))
# hill shading from the north-west, gentle, on land and sea floor alike
gy, gx = np.gradient(tb)
lat = np.linspace(90, -90, H)[:, None]
gx = gx / np.maximum(0.05, np.cos(np.radians(lat)))
k = 1 / 600.0
nx, ny, nz = -gx * k, gy * k, np.ones_like(tb)
n = np.sqrt(nx * nx + ny * ny + nz * nz)
L = np.array([-0.5, 0.5, 0.7]); L = L / np.linalg.norm(L)
shade = (nx * L[0] + ny * L[1] + nz * L[2]) / n
rgb = rgb * (0.55 + 0.55 * np.clip(shade, 0, 1))[..., None]
save(Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)), 'relief.jpg')

for key, name in (('fa', 'gravity.jpg'), ('geo', 'geoid.jpg')):
    g = grids[key]
    a = big(grid(g))
    m = max(abs(g['min']), abs(g['max']))
    save(Image.fromarray(np.clip(ramp(DIV, a / (2 * m) + 0.5), 0, 255).astype(np.uint8)), name)

# the numbers, 720 by 361 each (every other point of the 1440 by 721 grids), whole metres or tenths
R, C = 361, 720
parts, meta = [], []
for key, unit, scale in (('topo', 'm', 1), ('fa', 'mGal', 0.1), ('geo', 'm', 0.1)):
    a = grid(grids[key])
    if a.shape != (R, C):
        a = a[::2, ::2]
    q = np.round(a / scale).astype('<i2')
    meta.append({'id': key, 'unit': unit, 'scale': scale, 'offset': sum(p.nbytes for p in parts)})
    parts.append(q)
open(os.path.join(out, 'grids.bin'), 'wb').write(b''.join(p.tobytes() for p in parts))

r2 = lambda v: round(float(v), 2)
places = [[s['name'], r2(s['lat']), r2(s['lon']), s['cat'], s.get('note', '')] for s in d['sites']]
craters = [[c[0], r2(c[1]), r2(((c[2] + 180) % 360) - 180), 'crater', c[4]] for c in d['points'][0]['items']]
names = {p[0] for p in places}
places += [c for c in craters if c[0] not in names]
places += [[f[0], r2(f[1]), r2(f[2]), 'feature', ''] for f in d['features']]
pack = {
    'id': 'earth', 'name': 'Earth', 'radiusKm': d['radiusKm'],
    'from': 'Planetary Modeling Atlas (github.com/tbirdpower3000/planetary-atlas-v15mk2), earth.json',
    'layers': [
        {'id': 'colour', 'label': 'Colour', 'pic': 'colour.jpg', 'note': pics['vis']['note']},
        {'id': 'clouds', 'label': 'Clouds', 'pic': 'clouds.jpg', 'note': pics['visc']['note']},
        {'id': 'night', 'label': 'Night lights', 'pic': 'night.jpg', 'note': pics['night']['note']},
        {'id': 'relief', 'label': 'Relief', 'pic': 'relief.jpg', 'grid': 'topo', 'note': grids['topo']['note']},
        {'id': 'gravity', 'label': 'Gravity', 'pic': 'gravity.jpg', 'grid': 'fa', 'note': grids['fa']['note']},
        {'id': 'geoid', 'label': 'Geoid', 'pic': 'geoid.jpg', 'grid': 'geo', 'note': grids['geo']['note']},
    ],
    'grids': {'file': 'grids.bin', 'rows': R, 'cols': C, 'list': meta},
    'kinds': {'port': 'Launch site', 'ret': 'Landing zone', 'impact': 'Impact crater', 'crater': 'Impact crater', 'feature': 'Feature'},
    'places': places,
    'sources': d['sources'],
}
json.dump(pack, open(os.path.join(out, 'earth.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for f in sorted(os.listdir(out)):
    print(f, os.path.getsize(os.path.join(out, f)))
