# Makes the start page's place pictures (assets/places/<place>.jpg): shaded relief from each place's own elevation
# tile in demo/sites, lit from the north-west and tinted by height, the same ground the view builds.
#   python3 scripts/place-pictures.py      (needs numpy and Pillow)
import json, os
import numpy as np
from PIL import Image

root = os.path.join(os.path.dirname(__file__), '..')
SIZE = 1024  # (px: sharp enough to fill a whole tile, edge to edge, on a 3x iPhone screen)
sites = json.load(open(os.path.join(root, 'demo', 'sites', 'sites.json')))
stops = [(0, (46, 74, 64)), (0.3, (112, 120, 84)), (0.55, (176, 146, 104)), (0.8, (196, 132, 92)), (1, (228, 222, 210))]

def tint(t):
    t = np.clip(t, 0, 1); out = np.zeros(t.shape + (3,))
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        m = (t >= a) & (t <= b); f = ((t - a) / (b - a))[m][:, None]
        out[m] = np.array(ca) * (1 - f) + np.array(cb) * f
    return out

os.makedirs(os.path.join(root, 'assets', 'places'), exist_ok=True)
for key, s in sites.items():
    px = np.asarray(Image.open(os.path.join(root, 'demo', 'sites', key + '.png')).convert('RGB')).astype(float)
    h = px[..., 0] * 256 + px[..., 1] + px[..., 2] / 256 - 32768  # (Terrarium heights, metres)
    # (native polish) the heights are smoothed up to the picture's size before shading, so a full-card tile on a sharp
    # screen shows soft ridges, not blocky pixels; it adds no new detail, only draws the same ground at 1024 px
    h = np.asarray(Image.fromarray(h.astype(np.float32), mode='F').resize((SIZE, SIZE), Image.BICUBIC)).astype(float)
    gy, gx = np.gradient(h, s['sizeM'] / h.shape[0])
    sun_az, sun_alt = np.radians(315), np.radians(40)
    slope = np.arctan(np.hypot(gx, gy) * 1.6); aspect = np.arctan2(-gx, gy)
    light = np.clip(np.sin(sun_alt) * np.cos(slope) + np.cos(sun_alt) * np.sin(slope) * np.cos(sun_az - aspect), 0, 1)
    img = tint((h - h.min()) / (h.max() - h.min())) * (0.35 + 0.85 * light[..., None])
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(
        os.path.join(root, 'assets', 'places', key + '.jpg'), quality=82, optimize=True, progressive=True)
    print('made assets/places/' + key + '.jpg')
