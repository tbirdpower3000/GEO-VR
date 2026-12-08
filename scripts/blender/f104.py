# A detailed, original model of the Lockheed F-104 Starfighter, built in Blender from code (no hand modelling), and saved
# as a .glb to GEO-VR's mesh standard (docs/MESHES.md: metres, y up, nose to -z, middle at x = z = 0, lowest point at
# y = 0). Brian, 8 Dec 2026: "Can we make a model of a F-104 starfighter in blender then import it", then: make it
# realistic, "like BF1 graphics but non stylized".
# Run headless (Blender 4.2 or later, or the bpy package for Python):
#   blender -b -P scripts/blender/f104.py -- assets/models/f104.glb [pictures-folder]
#   python3 scripts/blender/f104.py assets/models/f104.glb [pictures-folder]      (with "pip install bpy")
# Size: the Smithsonian's record of the ex-NASA F-104A (16.6 m long with the pitot probe, 6.7 m across the tip tanks,
# 4.1 m tall standing on its wheels; this model has its wheels up and gear doors closed). Shape: drawn from the well-known
# layout and proportions, not from factory drawings, so details are close but not exact: the needle nose and pitot probe,
# a smooth body that narrows toward the tail, a framed canopy and windscreen, the dorsal spine, D-shaped side intakes with
# half-cone shock bodies, short very thin trapezoid wings set 10 degrees down with leading- and trailing-edge flap lines,
# tip tanks with a small fin each, the swept fin with the all-moving T-tail, the ventral fin, air brakes on the rear body
# sides and an afterburner nozzle of overlapping petals. The surfaces are smooth-shaded (sharp only on wing and tail
# edges, lips and the nozzle). Finish: bare aluminium in the NASA style, as plain materials (colour, metal, roughness; no
# image textures) times a per-corner colour (COLOR_0) that carries the panel lines, a slight tone change from panel to
# panel, heat staining toward the tail, a darker underside, the dark anti-glare panel and the painted radome.
# No markings of any kind. Under 40,000 triangles (the limit), to stay light on a phone.
# Second pass (8 Dec 2026): reviewed against the real aircraft and refined. The intake trunks are now part of the body's
# own skin and run back past the wing as on the real one (the body is as wide as the intakes to the wing's trailing edge);
# the canopy is longer and lower with a clean sill, a pointed windscreen base and four frames; the spine is slimmer; the
# fin is moved forward with its trailing edge swept back and the tailplane overhanging it; the ventral fin is a shallow
# keel; the wing sits on the middle of the intake fairing; more panel joints, streaks and a rougher, less mirror-like metal.
# Still not exact: the tip tanks' fins (the real outboard fin is left off to hold the 6.7 m width; the two inboard ones
# are from memory), and the span is the published 6.7 m measured over the tanks, so the bare wing is a little short.
# Afterwards scripts/blender/stamp-glb.py writes the standard's asset.extras.geovr block into the file.
import bpy, bmesh, math, sys, os, zlib, bisect
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = os.path.abspath(argv[0] if argv else 'f104.glb'); PICS = os.path.abspath(argv[1]) if len(argv) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

def mat(name, rgb, rough=0.45, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*rgb, 1); return m
# the materials, in the order of the index numbers below; the per-corner colour (COLOR_0) multiplies their colour
MATS = [mat('bare aluminium', (0.78, 0.79, 0.81), 0.33, 0.95),      # 0 METAL
        mat('radome paint', (0.50, 0.50, 0.475), 0.50, 0.0),         # 1 RADOME
        mat('anti-glare paint', (0.035, 0.037, 0.04), 0.75, 0.0),   # 2 ANTIGLARE
        mat('canopy glass', (0.035, 0.05, 0.055), 0.04, 0.0),       # 3 GLASS
        mat('canopy frame', (0.45, 0.46, 0.47), 0.42, 0.80),        # 4 FRAME
        mat('dark interior', (0.05, 0.05, 0.05), 0.70, 0.30),       # 5 DARK
        mat('hot metal', (0.33, 0.31, 0.30), 0.50, 0.85)]           # 6 HOT
METAL, RADOME, ANTIGLARE, GLASS, FRAME, DARK, HOT = range(7)

# Blender's own axes here: +Y is the nose (becomes glTF -z, north), +Z up, +X the right wing. Lengths are worked out as
# stations s, metres back from the pitot probe's tip (s = 0) to the nozzle's end (s = 16.6); Y = 8.3 - s.
L = 16.6
def Y(s): return L / 2 - s

def pchip(pts):
    """A smooth curve through (x, y) points that does not overshoot (Fritsch-Carlson); flat beyond the ends."""
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; n = len(xs)
    d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]
    m = [d[0]] + [0.0 if d[i - 1] * d[i] <= 0 else 2 / (1 / d[i - 1] + 1 / d[i]) for i in range(1, n - 1)] + [d[-1]]
    def f(x):
        if x <= xs[0]: return ys[0]
        if x >= xs[-1]: return ys[-1]
        i = bisect.bisect_right(xs, x) - 1; h = xs[i + 1] - xs[i]; t = (x - xs[i]) / h
        return (2 * t**3 - 3 * t**2 + 1) * ys[i] + (t**3 - 2 * t**2 + t) * h * m[i] + (-2 * t**3 + 3 * t**2) * ys[i + 1] + (t**3 - t**2) * h * m[i + 1]
    return f
def smooth(a, b, x): t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
def smax(a, b, k=0.035): return 0.5 * (a + b + math.sqrt((a - b) ** 2 + k * k))   # a soft maximum: a small fillet where two shapes meet

# ---- the body's shape -------------------------------------------------------------------------------------------------
RT, OG = 1.30, 4.60                 # radome tip, end of the ogive nose
def ogive(s):                       # tangent ogive, base radius 0.63 m, slightly blunted at the tip
    Lg, R = OG - RT, 0.63; rho = (R * R + Lg * Lg) / (2 * R); x = min(max(s - RT, 0), Lg)
    r = math.sqrt(max(rho * rho - (Lg - x) ** 2, 0)) + R - rho; return math.sqrt(r * r + 0.028 ** 2)
A_AFT = pchip([(OG, 0.63), (5.5, 0.665), (6.5, 0.695), (7.5, 0.725), (9.0, 0.74), (11.0, 0.73), (12.5, 0.69), (14.0, 0.635), (15.3, 0.575), (15.95, 0.545)])
def A(s): return ogive(s) if s < OG else A_AFT(s)                                       # half width
ZC = pchip([(RT, -0.20), (2.5, -0.15), (4.0, -0.07), (5.5, -0.012), (6.6, 0.0), (16.6, 0.0)])  # the section's middle, nose drooped
KT = pchip([(RT, 1.0), (5.0, 1.0), (7.0, 1.02), (16, 1.02)]); KB = pchip([(RT, 1.0), (5.0, 1.04), (8.0, 1.06), (13.0, 1.05), (16, 1.0)])
PX = pchip([(RT, 2.0), (6.0, 2.0), (8.5, 2.25), (12.5, 2.15), (16, 2.0)])              # superellipse power (2 = round)
CH = pchip([(4.15, -0.06), (4.25, 0.0), (4.55, 0.16), (4.85, 0.31), (5.15, 0.40), (5.60, 0.43), (6.30, 0.425), (6.90, 0.36), (7.40, 0.24), (7.90, 0.11), (8.40, -0.06)])
CW = pchip([(4.15, 0.06), (4.31, 0.22), (4.57, 0.40), (5.00, 0.43), (6.40, 0.42), (6.95, 0.37), (7.60, 0.27), (8.40, 0.16)])
SH = pchip([(7.6, -0.04), (8.3, 0.10), (9.0, 0.11), (10.5, 0.10), (11.6, 0.09), (12.4, 0.03), (13.0, -0.06)])
SW = pchip([(7.6, 0.16), (9.0, 0.15), (12.0, 0.13), (13.0, 0.11)])
# the intake fairings: a D on each side of the body (half width DL beyond the body's side, half height HL, middle at ZI),
# from the engine face back past the wing, fading into the round rear body
ZI = 0.05; PD = 2.5
DL = pchip([(7.5, 0.305), (8.5, 0.30), (10.0, 0.27), (11.3, 0.19), (12.3, 0.09), (13.2, 0.0)])
HL = pchip([(7.5, 0.40), (9.0, 0.39), (10.5, 0.36), (12.0, 0.30), (13.2, 0.22)])

def r_super(c, s_, a, b, p):        # distance to a superellipse (centred on the ray's start) along the direction (c, s_)
    return 1.0 / ((abs(c) / a) ** p + (abs(s_) / b) ** p) ** (1.0 / p)
def r_offset(c, s_, zc, w, h, p):   # distance along (c, s_) from (0, 0) to a superellipse centred at (0, zc) that holds (0, 0)
    lo, hi = 0.0, 3.0
    for _ in range(26):
        t = (lo + hi) / 2
        if (abs(t * c) / w) ** p + (abs(t * s_ - zc) / h) ** p < 1: lo = t
        else: hi = t
    return lo
def r_lobe(c, s_, xi, d, h, zl):   # distance along (c, s_) to the D-shaped fairing (flat side at x = xi, middle at height zl)
    lo, hi = 0.0, 3.0
    for _ in range(26):
        t = (lo + hi) / 2; x = abs(t * c); z = abs(t * s_ - zl)
        if z < h and (x <= xi or ((x - xi) / d) ** PD + (z / h) ** PD < 1): lo = t
        else: hi = t
    return lo
def section(s, th):
    """Distance from the section's middle at angle th (0 = right side, 90 deg = up)."""
    c, sn = math.cos(th), math.sin(th); a = A(s); bt, bb = a * KT(s), a * KB(s)
    r = r_super(c, sn, a, bt if sn > 0 else bb, PX(s))
    if 7.6 < s < 13.0 and sn > 0:
        h = SH(s) + 0.6 * bt; r = smax(r, r_offset(c, sn, bt + SH(s) - h, SW(s), h, 2.2))
    if 4.15 < s < 8.40 and sn > 0:
        h = CH(s) + 0.75 * bt; r = smax(r, r_offset(c, sn, bt + CH(s) - h, CW(s), h, 2.3), 0.03)
    if 7.5 < s < 13.2 and abs(sn) < 0.8:
        d = DL(s) * smooth(7.5, 7.9, s)
        if d > 0.005: r = smax(r, r_lobe(c, sn, half_width_at(s, ZI) - 0.012, d, HL(s), ZI - ZC(s)), 0.05)
    return r
def half_width_at(s, z):            # the plain body's half width at height z (for the intakes)
    a = A(s); zz = z - ZC(s); b = a * (KT(s) if zz > 0 else KB(s)); p = PX(s)
    return a * max(0.0, 1 - abs(zz / b) ** p) ** (1 / p)

# ---- one mesh for everything: points, faces, and for each face its material, panel and whether it is a panel line ----
V, F, FM, FP, FL = [], [], [], [], []
def vert(x, y, z): V.append((x, y, z)); return len(V) - 1
def face(ix, m, panel=0, line=False): F.append(tuple(ix)); FM.append(m); FP.append(panel); FL.append(line)
def strip(a, b, m, closed, panel=0, line=False, flip=False):
    n = len(a) if closed else len(a) - 1
    for k in range(n):
        k1 = (k + 1) % len(a); q = (a[k], a[k1], b[k1], b[k]); face(q[::-1] if flip else q, m, panel, line)
def fan(c, ring, m, closed=True, flip=False, panel=0):
    n = len(ring) if closed else len(ring) - 1
    for k in range(n):
        t = (c, ring[(k + 1) % len(ring)], ring[k]); face(t[::-1] if flip else t, m, panel)

# ---- fuselage: one smooth loft whose rings and columns are placed so that panel lines fall on narrow face strips ------
W = 0.016                                       # panel line width (m)
CIRC = [3.30, 4.45, 5.9, 8.0, 9.6, 10.4, 11.2, 12.1, 13.0, 13.8, 14.6, 15.5]   # joints all the way round
LONG = [(25, 6.9, 15.5), (-35, 3.3, 15.5), (68, 8.0, 13.0), (-65, 11.2, 15.5)]        # lines along the body (angle, from, to), mirrored
RECTS = [('nose gear door', 4.75, 6.15, -102, -78), ('main gear doors', 8.70, 10.60, -88, -48), ('air brake', 11.75, 12.80, -24, 14),
         ('hatch', 7.15, 7.75, 30, 48), ('aft hatch', 13.20, 13.80, 38, 56), ('gun bay', 6.5, 7.6, -40, -12),
         ('avionics bay', 2.55, 3.10, -10, 40), ('fuel panel', 9.75, 10.95, 40, 62), ('engine door', 13.15, 14.45, -70, -30)]
FRAMES = [(4.57, 4.63), (5.12, 5.18), (6.38, 6.44), (6.89, 6.95)]   # windscreen base, windscreen arch, canopy rear bow, end of the rear glass
GLASS_S = (4.57, 6.95); POSTS = (78, 102); AG = (3.40, 4.57, 58, 122)
SILL = (54, 126); RAIL = 4          # the canopy's sill on each side (degrees round the section) and the rail's width
def warp(s, c):                     # rings bow forward over the top ahead of the windscreen, so its base is pointed, not square
    if abs(c - 90) >= 36 or not (3.45 < s < 5.12): return 0.0
    w = smooth(3.45, 4.57, s) if s <= 4.57 else 1 - smooth(4.57, 5.12, s)
    return -0.34 * w * (1 - ((c - 90) / 36) ** 2)
def mirror_t(t): return ((180 - t + 180) % 360) - 180
rects = []
for (nm, s0, s1, t0, t1) in RECTS:
    rects.append((nm + ' R', s0, s1, t0, t1))
    if not (t0 <= -90 <= t1): rects.append((nm + ' L', s0, s1, mirror_t(t1), mirror_t(t0)))
def ang_in(t, a, b): return (t - a) % 360 <= (b - a) % 360
sline, tline = {}, {}
for v in CIRC: sline.setdefault(v, []).append(None)
for (t, s0, s1) in LONG:
    for tt in {t, mirror_t(t)}: tline.setdefault(tt, []).append((s0, s1))
for (nm, s0, s1, t0, t1) in rects:
    for v in (s0, s1): sline.setdefault(v, []).append((t0, t1))
    for v in (t0, t1): tline.setdefault(v, []).append((s0, s1))
for v in POSTS: tline.setdefault(v, [])

# rings (stations)
base = [RT + (OG - 0.05 - RT) * (k / 19) ** 1.5 for k in range(20)] + [4.55 + 0.118 * k for k in range(26)] + [7.6 + (15.95 - 7.6) * k / 24 for k in range(25)] + [AG[0]]
bands = [(v - W / 2, v + W / 2, ('s', v)) for v in sline] + [(a, b, ('frame',)) for a, b in FRAMES]
rings = [(s, None) for s in base if all(abs(s - a) > 0.035 and abs(s - b) > 0.035 for a, b, _ in bands) and not any(a <= s <= b for a, b, _ in bands)]
for a, b, tag in bands: rings += [(a, tag), (b, None)]
rings.sort(key=lambda r: r[0])
# columns (angles round the section, in degrees): closer together on top, where the canopy and spine are
cols = []
for k in range(64):
    ph = -math.pi + 2 * math.pi * k / 64; th = ph - 0.45 * math.sin(ph - math.pi / 2); cols.append(math.degrees(math.atan2(math.sin(th), math.cos(th))))
DT = math.degrees(W / 0.72)
ins = [(v - DT / 2, ('t', v)) for v in tline] + [(v + DT / 2, None) for v in tline] + [(v, None) for v in (SILL[0], SILL[0] + RAIL, SILL[1] - RAIL, SILL[1])]
cols = [(c, None) for c in cols if all(abs(((c - v + 180) % 360) - 180) > 1.3 for v, _ in ins)] + ins
cols = sorted(((((c + 180) % 360) - 180), tag) for c, tag in cols)
NC = len(cols)

grid = []
for (s, _) in rings:
    row = []
    for (c, _) in cols:
        sv = s + warp(s, c); th = math.radians(c); r = section(sv, th)
        row.append(vert(r * math.cos(th), Y(sv), ZC(sv) + r * math.sin(th)))
    grid.append(row)
CIRC_SORTED = sorted(CIRC); LONG_ANG = sorted({t for t, _, _ in LONG} | {mirror_t(t) for t, _, _ in LONG})
for i in range(len(rings) - 1):
    s0, s1 = rings[i][0], rings[i + 1][0]; sc = (s0 + s1) / 2; rtag = rings[i][1]
    for j in range(NC):
        j1 = (j + 1) % NC; c0, c1 = cols[j][0], cols[j1][0] + (360 if j1 == 0 else 0); tc = ((((c0 + c1) / 2) + 180) % 360) - 180; ctag = cols[j][1]
        q = (grid[i][j], grid[i][j1], grid[i + 1][j1], grid[i + 1][j])
        if GLASS_S[0] <= sc <= GLASS_S[1] and SILL[0] < tc < SILL[1]:
            frame = (rtag == ('frame',)) or tc < SILL[0] + RAIL or tc > SILL[1] - RAIL or (ctag and ctag[1] in POSTS and sc < 5.12)
            face(q, FRAME if frame else GLASS, 'canopy'); continue
        if sc < CIRC_SORTED[0] - W / 2: face(q, RADOME, 'radome'); continue
        if AG[0] < sc < AG[1] and SILL[0] + RAIL < tc < SILL[1] - RAIL: face(q, ANTIGLARE, 'anti-glare'); continue
        line = False
        if rtag and rtag[0] == 's': line = any(rg is None or ang_in(tc, rg[0], rg[1]) for rg in sline[rtag[1]])
        if ctag and ctag[0] == 't': line = line or any(a <= sc <= b for a, b in tline[ctag[1]])
        panel = None
        for (nm, a, b, t0, t1) in rects:
            if a <= sc <= b and ang_in(tc, t0, t1): panel = nm
        if panel is None: panel = ('fus', bisect.bisect(CIRC_SORTED, sc), bisect.bisect(LONG_ANG, tc))
        face(q, METAL, panel, line)
# nose tip cap and the rear lip turning in toward the nozzle
fan(vert(0, Y(RT - 0.012), ZC(RT)), grid[0], RADOME, flip=True, panel='radome')
sE = rings[-1][0]; lip = [vert(V[v][0] * 0.935, Y(sE + 0.035), V[v][2] * 0.935) for v in grid[-1]]
strip(grid[-1], lip, METAL, True, 'lip')

# ---- bodies of revolution: pitot, tip tanks, the fin-top fairing, the nozzle liner --------------------------------------
def rev(cx, cz, prof, n, m, panel, lines=(), ph0=0.0, ph1=2 * math.pi, flip=False, xs=lambda s: 0.0):
    """prof: (s, r) from front to back; r = 0 at an end closes it to a point. lines: stations of panel-line strips."""
    closed = abs(ph1 - ph0 - 2 * math.pi) < 1e-6; cnt = n if closed else n + 1
    pts = sorted(set([p[0] for p in prof] + [x for l in lines for x in (l - W / 2, l + W / 2)]))
    rf = pchip(prof); rows = []
    for s in pts:
        r = rf(s) if s not in [p[0] for p in prof] else dict(prof)[s]
        if r <= 1e-6: rows.append(vert(cx + xs(s), Y(s), cz)); continue
        rows.append([vert(cx + xs(s) + r * math.cos(ph0 + (ph1 - ph0) * k / n), Y(s), cz + r * math.sin(ph0 + (ph1 - ph0) * k / n)) for k in range(cnt)])
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]; line = any(abs(pts[i] - (l - W / 2)) < 1e-6 for l in lines)
        if isinstance(a, int): fan(a, b, m, closed, flip=not flip, panel=panel)
        elif isinstance(b, int): fan(b, a, m, closed, flip=flip, panel=panel)
        else: strip(a, b, m, closed, panel, line, flip)
    return rows
rev(0, ZC(RT), [(0.0, 0.0), (0.015, 0.007), (0.06, 0.011), (0.40, 0.013), (0.42, 0.019), (0.95, 0.022), (1.10, 0.028), (RT + 0.02, 0.034)], 12, METAL, 'pitot')
# wing: chord plane at the body side 0.20 m under the middle line, 10 degrees down to the tips
WR, WT = 0.95, 3.11                 # body side, tip (the tank's middle line)
DH = math.tan(math.radians(10)); ZW = lambda x: -0.10 - (x - WR) * DH
LE = lambda x: 8.00 + (x - WR) * math.tan(math.radians(26.5)); TE = lambda x: 11.25 - (x - WR) * (11.25 - 10.62) / (WT - WR)
TZ = ZW(WT)
TANK = [(7.70, 0.0), (7.74, 0.03), (7.95, 0.10), (8.35, 0.18), (8.85, 0.225), (9.35, 0.24), (10.70, 0.24), (11.25, 0.208), (11.70, 0.13), (11.97, 0.045), (12.02, 0.0)]
for sg in (1, -1):
    rev(sg * WT, TZ, TANK, 28, METAL, ('tank', sg), lines=(8.90, 10.80))
rev(0, 2.70, [(13.30, 0.0), (13.36, 0.022), (13.75, 0.07), (14.25, 0.095), (15.20, 0.095), (15.70, 0.065), (15.90, 0.025), (15.94, 0.0)], 16, METAL, 'fin top fairing')
# nozzle: the liner and the engine's tail cone deep inside, sooty
rev(0, 0, [(15.30, 0.40), (15.60, 0.43), (16.45, 0.445)], 32, DARK, 'liner', flip=True)
rev(0, 0, [(15.30, 0.0), (15.30001, 0.40)], 32, DARK, 'liner')
rev(0, 0, [(15.05, 0.0), (15.30, 0.17), (15.55, 0.0)], 16, DARK, 'tail cone')
rev(0, 0, [(15.45, 0.395), (15.47, 0.41), (15.49, 0.395)], 32, DARK, 'flame holder')

# ---- the afterburner petals: 18 overlapping curved leaves, alternately in and out ----------------------------------
NP = 18
for k in range(NP):
    ph = 2 * math.pi * k / NP + math.pi / NP; half = math.pi / NP * 1.08; dr = 0.007 if k % 2 else 0.0
    out, inn = [], []
    for i, s in enumerate((15.90, 16.12, 16.36, 16.6)):
        ro, ri, rowo, rowi = 0.515 - 0.062 * (s - 15.90) / 0.70 + dr, None, [], []
        ri = ro - 0.012
        for j in range(5):
            u = -1 + 2 * j / 4; a = ph + half * u; ss = s - (0.035 * abs(u) if i == 3 else 0)
            rowo.append(vert(ro * math.cos(a), Y(ss), ro * math.sin(a))); rowi.append(vert(ri * math.cos(a), Y(ss), ri * math.sin(a)))
        out.append(rowo); inn.append(rowi)
    for i in range(3):
        strip(out[i], out[i + 1], HOT, False, ('petal', k)); strip(inn[i], inn[i + 1], HOT, False, ('petal', k), flip=True)
        for j in (0, 4):
            q = (out[i][j], out[i + 1][j], inn[i + 1][j], inn[i][j]); face(q if j == 0 else q[::-1], HOT, ('petal', k))
    strip(out[3], inn[3], HOT, False, ('petal', k))

# ---- thin lifting surfaces (wings, tail, fins) from sections --------------------------------------------------------
def surface(secs, us, m, info, cap0=False, cap1=True):
    """secs: (v, LE point, chord vector, thickness direction, t/c) from root to tip; us: chord stations 0..1.
    info(k, i) -> (panel, line) for the face between chord stations k, k+1 and sections i, i+1."""
    rows = []
    for (v, le, cv, td, tc) in secs:
        le, cv, td = Vector(le), Vector(cv), Vector(td); ch = cv.length
        def pt(u, sgn): return le + cv * u + td * (sgn * tc * ch * 2 * u * (1 - u) * (1 - 0.25 * u * u))
        top = [pt(u, 1) for u in reversed(us)]; bot = [pt(u, -1) for u in us[1:-1]]
        rows.append([vert(*p) for p in top + bot])
    nu = len(us); idx = list(range(nu - 1, -1, -1)) + list(range(1, nu - 1))   # chord station of each loop point
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        for p in range(len(a)):
            p1 = (p + 1) % len(a); k = min(idx[p], idx[p1]); panel, line = info(k, i)
            face((a[p], a[p1], b[p1], b[p]), m, panel, line)
    if cap1: face(rows[-1][::-1], m, info(0, len(rows) - 2)[0])
    if cap0: face(rows[0], m, info(0, 0)[0])
    return rows
def pair_index(vals, pairs):
    return {k for k in range(len(vals) - 1) if (vals[k], vals[k + 1]) in pairs}

US = [0, 0.006, 0.02, 0.045, 0.085, 0.145, 0.155, 0.22, 0.30, 0.39, 0.48, 0.57, 0.645, 0.695, 0.705, 0.78, 0.86, 0.93, 1.0]
ULINES = pair_index(US, {(0.145, 0.155), (0.695, 0.705)})
for sg in (1, -1):
    XS = [0.55, WR, 1.15, 1.45, 1.72, 1.99, 2.01, 2.30, 2.58, 2.85, WT]; VL = pair_index(XS, {(1.99, 2.01)})
    secs = []
    for x in XS:
        le = (sg * x, Y(LE(x)), ZW(x)); ch = TE(x) - LE(x)
        secs.append((x, le, (0, -ch, 0), (sg * DH / math.hypot(1, DH), 0, 1 / math.hypot(1, DH)), 0.034))
    def winfo(k, i, sg=sg, VL=VL):
        zone = 0 if k < 6 else (1 if k < 13 else 2); out = 0 if XS[i] < 2.0 else 1
        return ('wing', sg, zone, out if zone else 0), (k in ULINES and i > 0) or (i in VL and zone == 2)
    surface(secs, US, METAL, winfo)
    # tank fins: two small ones on the tank's tail, on its inboard side, 45 degrees up and down (from memory, not confirmed;
    # the real tank's outboard, level fin is left off because it would take the width past the published 6.7 m)
    for ud in (1, -1):
        d = Vector((-sg * math.cos(math.radians(45)), 0, ud * math.sin(math.radians(45)))); td = (-d.z, 0, d.x)
        r0 = Vector((sg * WT, 0, TZ)) + d * 0.13; r1 = r0 + d * 0.27; FU = [0, 0.02, 0.08, 0.2, 0.4, 0.6, 0.8, 1.0]
        fsecs = [(0, (r0.x, Y(11.10), r0.z), (0, -0.62, 0), td, 0.05), (1, (r1.x, Y(11.42), r1.z), (0, -0.32, 0), td, 0.05)]
        surface(fsecs, FU, METAL, lambda k, i, sg=sg, ud=ud: (('tank fin', sg, ud), False))

# fin: root inside the body, leading edge swept 43 degrees, trailing edge swept back, the rudder on its lower part
FZ0, FZ1 = 0.50, 2.70; FLE0, FLE1 = 11.80, 11.80 + (FZ1 - FZ0) * math.tan(math.radians(43)); FTE0, FTE1 = 15.20, 15.50
FU = [0, 0.006, 0.02, 0.05, 0.10, 0.18, 0.28, 0.40, 0.52, 0.64, 0.735, 0.745, 0.83, 0.92, 1.0]; RL = pair_index(FU, {(0.735, 0.745)})
FZS = [FZ0, 0.9, 1.3, 1.65, 1.99, 2.01, 2.35, FZ1]; RZ = pair_index(FZS, {(1.99, 2.01)})
fsecs = []
for z in FZS:
    t = (z - FZ0) / (FZ1 - FZ0); le = FLE0 + (FLE1 - FLE0) * t; te = FTE0 + (FTE1 - FTE0) * t
    fsecs.append((z, (0, Y(le), z), (0, -(te - le), 0), (1, 0, 0), 0.045))
surface(fsecs, FU, METAL, lambda k, i: (('fin', k >= 11 and FZS[i] < 2.0), (k in RL and FZS[i] < 2.0) or (i in RZ and k >= 11)), cap1=False)
# the all-moving tailplane on top (one piece through the fairing), its trailing edge behind the fin's
SX = [-1.815, -1.6, -1.2, -0.8, -0.4, 0.0, 0.4, 0.8, 1.2, 1.6, 1.815]; SU = [0, 0.006, 0.02, 0.05, 0.10, 0.2, 0.32, 0.45, 0.58, 0.72, 0.86, 1.0]
ssecs = []
for x in SX:
    t = abs(x) / 1.815; le = 13.70 + (14.85 - 13.70) * t; te = 15.70 + (15.50 - 15.70) * t
    ssecs.append((x, (x, Y(le), 2.70 - 0.02 * t), (0, -(te - le), 0), (0, 0, 1), 0.035))
surface(ssecs, SU, METAL, lambda k, i: (('stabilator', SX[i] < 0), False), cap0=True)
# ventral fin: a long shallow keel under the tail
VZ = [-0.45, -0.66, -0.86, -1.00]; vsecs = []
for z in VZ:
    t = (z + 0.45) / (-1.00 + 0.45); le = 12.50 + 1.10 * t; te = 14.75 - 0.10 * t
    vsecs.append((z, (0, Y(le), z), (0, -(te - le), 0), (1, 0, 0), 0.04))
surface(vsecs, [0, 0.01, 0.04, 0.1, 0.25, 0.45, 0.65, 0.85, 1.0], METAL, lambda k, i: ('ventral fin', False))

# ---- the side intakes: a D-shaped lip and trunk, open in front, with a half-cone shock body ------------------------------
NPH = 22
def dring(s, d, h, sg):
    xi = half_width_at(s, ZI) - 0.012; out = []
    for k in range(NPH + 1):
        ph = -math.pi / 2 + math.pi * k / NPH; c, sn = math.cos(ph), math.sin(ph)
        ce = abs(c) ** (2 / PD); se = math.copysign(abs(sn) ** (2 / PD), sn)
        out.append(vert(sg * (xi + d * ce), Y(s), ZI + h * se))
    return out
DUCT = [(7.50, 0.24, 0.335, 'in'), (7.10, 0.255, 0.35, 'in'), (6.80, 0.265, 0.36, 'in'), (6.745, 0.28, 0.375, 'lip'),
        (6.80, 0.295, 0.39, 'out'), (7.10, 0.308, 0.402, 'out'), (7.50, 0.313, 0.408, 'out'),
        (7.90, DL(7.9) + 0.008, HL(7.9) + 0.008, 'out'), (8.08, DL(8.08) - 0.02, HL(8.08) - 0.02, 'out')]   # the trunk's end sinks into the body's own fairing
for sg in (1, -1):
    rows = [dring(s, d, h, sg) for (s, d, h, _) in DUCT]
    for i in range(len(rows) - 1):
        kind = DUCT[i][3]; m = METAL; pnl = ('intake', sg, 'duct' if kind == 'in' else 'trunk')
        strip(rows[i], rows[i + 1], m, False, pnl, flip=sg < 0)
    face(rows[0] if sg > 0 else rows[0][::-1], DARK, 'engine face')
    # half-cone: its flat side on the body, its tip 0.47 m ahead of the lip
    rev(0, ZI, [(6.28, 0.0), (6.32, 0.018), (6.50, 0.07), (6.745, 0.15), (6.95, 0.195), (7.25, 0.215), (7.50, 0.22)], 12, METAL, ('cone', sg),
        ph0=-math.pi / 2 if sg > 0 else math.pi / 2, ph1=math.pi / 2 if sg > 0 else 3 * math.pi / 2, xs=lambda s, sg=sg: sg * (half_width_at(s, ZI) - 0.012), flip=sg < 0)

# ---- make the mesh --------------------------------------------------------------------------------------------------
me = bpy.data.meshes.new('body'); me.from_pydata(V, [], F); me.update()
o = bpy.data.objects.new('body', me); scn.collection.objects.link(o)
for m in MATS: me.materials.append(m)
me.polygons.foreach_set('material_index', FM)
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
for p in me.polygons: p.use_smooth = True
me.set_sharp_from_angle(angle=math.radians(38))

# ---- the finish, as a colour for each face corner (COLOR_0): panels, lines, heat, grime -----------------------------------
def h01(*k): return (zlib.crc32(repr(k).encode()) % 10007) / 10006.0
def lat(i, j, k, seed): return (zlib.crc32(b'%d,%d,%d,%d' % (i, j, k, seed)) % 1000) / 999.0
def noise(x, y, z, seed=0):
    i, j, k = math.floor(x), math.floor(y), math.floor(z); fx, fy, fz = x - i, y - j, z - k
    fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz); v = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): v += lat(i + a, j + b, k + c, seed) * (fx if a else 1 - fx) * (fy if b else 1 - fy) * (fz if c else 1 - fz)
    return v
STAIN_BRONZE, STAIN_BLUE = (0.55, 0.43, 0.31), (0.36, 0.38, 0.48)
cols_out = []
for p in me.polygons:
    m = FM[p.index]; panel = FP[p.index]; line = FL[p.index]; n = p.normal
    hp = h01(panel); tone = 0.80 + 0.20 * hp; warm = 0.012 * (h01(panel, 'w') - 0.5)
    for li in p.loop_indices:
        x, y, z = me.vertices[me.loops[li].vertex_index].co; s = L / 2 - y
        if m == GLASS: c = [1, 1, 1]
        elif m in (DARK,): c = [0.8 + 0.2 * noise(x * 3, y * 3, z * 3, 5)] * 3
        elif m == ANTIGLARE: c = [0.9 + 0.12 * noise(x * 4, y * 4, z * 4, 6)] * 3
        elif m == RADOME: c = [0.97 + 0.04 * noise(x * 2, y * 2, z * 2, 7)] * 3
        else:
            t = tone * (1 + 0.05 * (noise(x * 1.6, y * 1.6, z * 1.6, 1) - 0.5)) * (1 - 0.07 * noise(x * 7, y * 0.6, z * 7, 2) ** 2); c = [t * (1 + warm), t, t * (1 - warm)]   # blotches, and streaks along the airflow
            if m == HOT: c = [v * (0.85 + 0.3 * hp) for v in c]
            if line: c = [v * 0.50 for v in c]
            if isinstance(panel, tuple) and panel[0] == 'intake' and panel[2] == 'duct':     # deeper in the duct, darker
                c = [v * (1 - 0.85 * smooth(6.8, 7.4, s)) for v in c]
            f = (0.35 * smooth(12.0, 13.0, s) + 0.65 * smooth(13.0, 15.95, s)) if m == METAL else (0.8 if m == HOT else 0)
            if f > 0:
                b = noise(x * 2.2, y * 2.2, z * 2.2, 3); st = [STAIN_BRONZE[q] * (1 - b) + STAIN_BLUE[q] * b for q in range(3)]
                c = [c[q] * (1 - f + f * st[q]) for q in range(3)]
            soot = smooth(15.3, 15.98, s) * (0.45 if m == METAL else 0.2); c = [v * (1 - soot) for v in c]
            if n.z < 0: g = 0.10 * (-n.z) * (0.5 + 0.5 * smooth(8, 15, s)); c = [v * (1 - g) for v in c]
        cols_out += [min(1, max(0, c[0])), min(1, max(0, c[1])), min(1, max(0, c[2])), 1.0]
ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', cols_out)
me.color_attributes.active_color = ca; me.color_attributes.render_color_index = 0

# one object, smooth-shaded with sharp edges kept, stood on y = 0 with its middle at x = z = 0
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active = bpy.data.objects['body']; bpy.ops.object.join()
plane = bpy.context.view_layer.objects.active; plane.name = 'F-104'
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
vs = [v.co for v in plane.data.vertices]; lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
mid = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)); plane.data.transform(Matrix.Translation(-mid)); plane.data.update()
size = hi - lo
tris = sum(len(p.vertices) - 2 for p in plane.data.polygons)
print('rings %d, columns %d' % (len(rings), NC))
print('F-104 size (m): across %.2f, long %.2f, tall %.2f; faces %d, triangles %d' % (size.x, size.y, size.z, len(plane.data.polygons), tris))

def stamp(path, size):
    # the mesh standard's block (src/mesh-std.js stdHeader), written into the file's JSON part: what it is, its frame,
    # where its shape came from and how close it is (rule C8). No place, no time of day: the same script makes the same file.
    import json, struct
    b = open(path, 'rb').read(); jl = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
    j['asset']['extras'] = {'geovr': {'standard': 'geo-vr-mesh', 'v': 1, 'kind': 'model', 'what': 'a model made by hand or from code (Blender), at true size',
        'units': 'm', 'up': '+y', 'north': '-z', 'east': '+x', 'origin': 'middle of the model at x = z = 0, its lowest point at y = 0', 'made': '2026-12-08',
        'name': 'F-104 Starfighter (detailed original model, natural metal; wheels up; no markings)', 'spec': 'f104.json',
        'size': [round(size.x, 2), round(size.y, 2), round(size.z, 2)],
        'source': {'id': 'aircraft', 'from': 'GEO-VR, scripts/blender/f104.py: outline after the published size and layout (Smithsonian NASM record of the ex-NASA F-104A)',
                   'accuracy': 'Overall size within about 2 percent of the published figures; the shape follows the known layout and proportions, not factory drawings'},
        'place': 'not in this file (kept on the phone only)'}}
    t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * ((4 - len(t) % 4) % 4)
    out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(t) + len(rest)) + struct.pack('<I', len(t)) + b'JSON' + t + rest
    open(path, 'wb').write(out)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=False, export_yup=True, export_apply=True, export_texcoords=False,
                          export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=True)
stamp(OUT, size)
print('saved', OUT)

if PICS:
    # pictures to show it (not part of the file): a sun, a sky with a horizon, a slightly glossy floor, four views, Cycles
    os.makedirs(PICS, exist_ok=True)
    for m in MATS:   # in the pictures, the corner colour multiplies the material colour, as the app's reader does
        nt = m.node_tree; b = nt.nodes['Principled BSDF']; at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'Col'
        mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = b.inputs['Base Color'].default_value[:3]
        nt.links.new(at.outputs['Color'], mul.inputs[0]); nt.links.new(mul.outputs['Vector'], b.inputs['Base Color'])
    floor = bpy.data.objects.new('floor', bpy.data.meshes.new('floor')); scn.collection.objects.link(floor)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60); bm.to_mesh(floor.data); bm.free()
    floor.location.z = -1.2; floor.data.materials.append(mat('floor', (0.16, 0.16, 0.155), 0.3))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.2; sun.data.angle = math.radians(1.5)
    sun.rotation_euler = (math.radians(42), math.radians(12), math.radians(35)); scn.collection.objects.link(sun)
    w = bpy.data.worlds.new('sky'); w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); ramp = nt.nodes.new('ShaderNodeValToRGB')
    half = nt.nodes.new('ShaderNodeMath'); half.operation = 'MULTIPLY_ADD'; half.inputs[1].default_value = 0.5; half.inputs[2].default_value = 0.5
    nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], half.inputs[0]); nt.links.new(half.outputs[0], ramp.inputs['Fac'])
    cr = ramp.color_ramp; cr.elements[0].position = 0.40; cr.elements[0].color = (0.10, 0.095, 0.085, 1); cr.elements[1].position = 1.0; cr.elements[1].color = (0.20, 0.36, 0.70, 1)
    e = cr.elements.new(0.5); e.color = (0.80, 0.84, 0.88, 1); e = cr.elements.new(0.62); e.color = (0.50, 0.63, 0.82, 1)
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.8; scn.world = w
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 64; scn.cycles.device = 'CPU'; scn.render.resolution_x, scn.render.resolution_y = 1280, 720
    try: scn.cycles.use_denoising = True
    except Exception: pass
    scn.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in scn.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam; cam.data.lens = 50
    def shot(name, at, look=(0, 0, 1.2)):
        cam.location = at; d = Vector(look) - Vector(at); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(PICS, name); bpy.ops.render.render(write_still=True); print('picture', scn.render.filepath)
    shot('f104-front-quarter.png', (13, 15, 5.5))
    shot('f104-side.png', (26, 0.5, 1.8))
    shot('f104-top.png', (0.01, 0, 34), (0, 0, 0))
    shot('f104-rear-quarter.png', (-10, -17, 6))
    shot('f104-nose.png', (5.5, 9.5, 2.6), (0, 3.2, 1.0))
    shot('f104-low-rear.png', (-5.5, -15, 0.4), (0, -3, 1.2))
    shot('f104-front.png', (0.01, 24, 1.6), (0, 0, 1.0))
