# An original model of the Apollo 11 Lunar Module "Eagle" (LM-5) as it stood on the Moon, built in Blender from code (no
# hand modelling) and saved as a .glb to GEO-VR's mesh standard (docs/MESHES.md: metres, y up, front to -z, middle at
# x = z = 0, lowest point at y = 0). Brian, 8 Dec 2026: "lets make our own model of the lunar module like we did for the
# F-104" (scripts/blender/f104.py is the pattern this follows).
# Run headless (Blender 4.2 or later, or the bpy package for Python 3.11):
#   blender -b -P scripts/blender/lm5.py -- assets/models/lm5.glb [pictures-folder]
#   python3.11 scripts/blender/lm5.py assets/models/lm5.glb [pictures-folder]      (with "pip install bpy==4.2.0")
# Size: the Apollo 11 press kit's figures (22 ft 11 in, 6.98 m, tall with the legs out; 31 ft, 9.45 m, across the
# footpads of opposite legs). The shape is drawn from the well-known layout and photographs, not from factory drawings,
# so details are close but not exact. Descent stage: an eight-sided box (long sides front, back, left, right) in gold,
# amber and black blankets, the descent engine's bell under it, four legs with primary and secondary struts, bowl
# footpads, contact probes on three legs (none on the front leg, as flown), the ladder on the front leg and the porch.
# Ascent stage: the faceted crew cabin with the two triangular windows and the square front hatch, the docking tunnel
# on top, the side propellant tank bulges, the aft equipment bay, four RCS thruster quads on short booms, the
# rendezvous radar dish, the steerable S-band dish and the VHF antennas. Finish: plain materials (colour, metal,
# roughness; no image textures) times a per-corner colour (COLOR_0) that carries the crinkle of the foil blankets.
# Foil surfaces are also pushed in and out a little so the light catches the wrinkles. No flag, no markings.
# The pictures (optional) are lit as on the Moon: one low hard Sun, a black sky, grey ground.
import bpy, bmesh, math, sys, os, zlib, json, struct
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = os.path.abspath(argv[0] if argv else 'lm5.glb'); PICS = os.path.abspath(argv[1]) if len(argv) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

def mat(name, rgb, rough=0.45, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*rgb, 1); return m
MATS = [mat('gold foil', (0.86, 0.58, 0.20), 0.22, 1.0),          # 0 GOLD: the descent stage's outer blankets (aluminised Kapton)
        mat('black blanket', (0.035, 0.035, 0.037), 0.60, 0.0),  # 1 BLACK: lower descent stage, aft bay
        mat('silver foil', (0.78, 0.79, 0.80), 0.18, 1.0),       # 2 SILVER: tank bulges, some blankets
        mat('grey panel', (0.34, 0.35, 0.36), 0.55, 0.55),       # 3 GREY: the ascent stage's anodised skin
        mat('dark panel', (0.12, 0.12, 0.13), 0.50, 0.60),       # 4 DARK: Inconel heat shields round the front
        mat('strut aluminium', (0.70, 0.71, 0.72), 0.35, 0.90),  # 5 STRUT: legs, ladder, porch, booms
        mat('window glass', (0.02, 0.025, 0.03), 0.04, 0.0),     # 6 GLASS
        mat('engine', (0.08, 0.075, 0.07), 0.55, 0.50),          # 7 ENGINE: bell and RCS nozzles
        mat('dish white', (0.86, 0.86, 0.84), 0.55, 0.0)]        # 8 WHITE: antenna dishes
GOLD, BLACK, SILVER, GREY, DARK, STRUT, GLASS, ENGINE, WHITE = range(9)
FOIL = {GOLD, BLACK, SILVER}

# Blender's own axes: +Y is the front (the hatch side; glTF -z, north), +Z up, +X the crew's right.
# Heights in metres above the footpads' undersides. The probes hang below that and are moved to y = 0 at the end.
PAD_R, PAD_X = 0.47, 4.255           # footpad radius; footpad centre out from the middle (2 x 4.255 + 2 x 0.47 = 9.45 m)
DS_BOT, DS_MID, DS_TOP = 1.58, 2.02, 3.10   # descent stage: underside, where black turns to gold, top deck
FLAT, CUT = 2.10, 1.20               # descent stage half width across the flats; where the corner bevel starts
AS_BOT = 3.18                        # ascent stage underside
PROBE = 1.73                         # contact probe length below the footpad

V, F, FM, FG = [], [], [], []        # points, faces, each face's material, each face's "group" (for the crinkle)
def vert(p): V.append(tuple(p)); return len(V) - 1
def face(ix, m, g=0): F.append(tuple(ix)); FM.append(m); FG.append(g)

def prism(poly, z0, z1, m, g, top=True, bottom=True, mtop=None, mbot=None):
    a = [vert((x, y, z0)) for x, y in poly]; b = [vert((x, y, z1)) for x, y in poly]; n = len(poly)
    for i in range(n): j = (i + 1) % n; face([a[i], a[j], b[j], b[i]], m, g)
    if top: face(b, mtop if mtop is not None else m, g)
    if bottom: face(list(reversed(a)), mbot if mbot is not None else m, g)

def rev(prof, n, m, g, at=Vector((0, 0, 0)), axis=Matrix.Identity(3), cap0=False, cap1=False, ph0=0.0, ph1=2 * math.pi):
    """A body of revolution: prof = [(r, h)] round the local z axis, turned by axis, moved to at."""
    full = abs(ph1 - ph0 - 2 * math.pi) < 1e-9; cols = n if full else n + 1; rings = []
    for r, h in prof:
        ring = []
        for k in range(cols):
            t = ph0 + (ph1 - ph0) * k / n; ring.append(vert(at + axis @ Vector((r * math.cos(t), r * math.sin(t), h))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(n): k2 = (k + 1) % cols; face([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], m, g)
    if cap0 and full: face(list(reversed(rings[0])), m, g)
    if cap1 and full: face(rings[-1], m, g)

def frame_to(d):
    """A rotation that turns local z to the direction d."""
    d = Vector(d).normalized(); return d.to_track_quat('Z', 'Y').to_matrix()

def rod(p0, p1, r, m, g=0, n=10):
    p0, p1 = Vector(p0), Vector(p1); L = (p1 - p0).length
    rev([(r, 0), (r, L)], n, m, g, at=p0, axis=frame_to(p1 - p0), cap0=True, cap1=True)

def box(c, s, m, g=0):
    cx, cy, cz = c; sx, sy, sz = s[0] / 2, s[1] / 2, s[2] / 2
    prism([(cx - sx, cy - sy), (cx + sx, cy - sy), (cx + sx, cy + sy), (cx - sx, cy + sy)], cz - sz, cz + sz, m, g)

def dish(c, d, r, depth, m, g, n=24):
    """A shallow antenna dish at c facing direction d, with a short feed."""
    prof = [(0.0, depth), (r * 0.35, depth * 0.88), (r * 0.7, depth * 0.52), (r, 0.0), (r * 0.97, -0.02), (r * 0.68, depth * 0.5 - 0.02), (0.0, depth - 0.02)]
    rev(prof, n, m, g, at=Vector(c), axis=frame_to(d), cap0=False)
    dn = Vector(d).normalized(); rod(Vector(c) + dn * depth, Vector(c) - dn * (r * 0.55), 0.012, STRUT, g, 6)

# ---- descent stage -----------------------------------------------------------------------------------------------------
OCT = [(FLAT, CUT), (CUT, FLAT), (-CUT, FLAT), (-FLAT, CUT), (-FLAT, -CUT), (-CUT, -FLAT), (CUT, -FLAT), (FLAT, -CUT)]
prism(OCT, DS_BOT, DS_MID, BLACK, 'ds-low', top=False, mbot=BLACK)
prism(OCT, DS_MID, DS_TOP, GOLD, 'ds-up', bottom=False, mtop=SILVER)
# the four corner bays' blankets bulge a little and are a paler amber: a second, slightly proud skin on the bevels
for i in range(4):
    a, b = OCT[2 * i], OCT[2 * i + 1]; n = Vector((a[0] + b[0], a[1] + b[1], 0)).normalized() * 0.035
    q = [(a[0] + n.x, a[1] + n.y), (b[0] + n.x, b[1] + n.y)]
    p = [vert((q[0][0], q[0][1], DS_MID + 0.06)), vert((q[1][0], q[1][1], DS_MID + 0.06)), vert((q[1][0], q[1][1], DS_TOP - 0.06)), vert((q[0][0], q[0][1], DS_TOP - 0.06))]
    face(p, SILVER if i % 2 else GOLD, ('bay', i))
# a raised rim round the top deck, and the interstage fittings the ascent stage sits on
rim = [(x * 0.96, y * 0.96) for x, y in OCT]
prism(rim, DS_TOP, DS_TOP + 0.05, STRUT, 'rim', bottom=False)
for sx in (-1, 1):
    for sy in (-1, 1): box((sx * 1.0, sy * 0.95, (DS_TOP + AS_BOT) / 2), (0.14, 0.14, AS_BOT - DS_TOP), STRUT, 'fit')
# the descent engine's bell, under the stage, and its dark heat shield skirt
rev([(0.45, DS_BOT + 0.05), (0.52, DS_BOT - 0.15), (0.62, DS_BOT - 0.40), (0.72, DS_BOT - 0.62), (0.755, DS_BOT - 0.72)], 40, ENGINE, 'bell')
rev([(0.735, DS_BOT - 0.72), (0.70, DS_BOT - 0.60), (0.60, DS_BOT - 0.38), (0.50, DS_BOT - 0.14), (0.43, DS_BOT + 0.03)], 40, DARK, 'bell-in')
rev([(0.0, DS_BOT - 0.01), (0.95, DS_BOT - 0.01)], 40, BLACK, 'skirt')
# the equipment stowage (MESA) folded on the front-left bay, and the porch at the top of the front leg
box((-1.15, FLAT + 0.08, DS_MID + 0.5), (0.9, 0.14, 0.9), SILVER, 'mesa')
porch_y0, porch_y1 = FLAT + 0.02, FLAT + 0.62
prism([(-0.45, porch_y0), (0.45, porch_y0), (0.45, porch_y1), (-0.45, porch_y1)], DS_TOP - 0.05, DS_TOP - 0.01, STRUT, 'porch')
for sx in (-1, 1):
    rod((sx * 0.45, porch_y0, DS_TOP - 0.01), (sx * 0.45, porch_y1, DS_TOP - 0.01), 0.015, STRUT, 'porch')
    rod((sx * 0.45, porch_y0, DS_TOP + 0.55), (sx * 0.45, porch_y1 - 0.08, DS_TOP + 0.55), 0.015, STRUT, 'rail')
    rod((sx * 0.45, porch_y1 - 0.08, DS_TOP - 0.01), (sx * 0.45, porch_y1 - 0.08, DS_TOP + 0.55), 0.015, STRUT, 'rail')

# ---- legs: each with a primary strut to the footpad, two secondary struts, a bowl footpad, and a probe (not the front) ---
FOOT_TOP = 0.24
for k, (ux, uy) in enumerate([(0, 1), (1, 0), (0, -1), (-1, 0)]):
    u = Vector((ux, uy, 0)); t = Vector((-uy, ux, 0))
    pad = u * PAD_X
    rev([(0.0, 0.0), (0.28, 0.025), (0.42, 0.08), (PAD_R, 0.17), (PAD_R, 0.21), (PAD_R - 0.03, FOOT_TOP), (PAD_R - 0.06, 0.19), (0.0, 0.16)], 28, STRUT, ('pad', k), at=pad)
    top = u * (FLAT + 0.05) + Vector((0, 0, DS_TOP - 0.12)); foot = pad + Vector((0, 0, FOOT_TOP + 0.05))
    mid = top.lerp(foot, 0.55)
    rod(top, mid, 0.085, GOLD, ('leg', k), 14)                          # the upper strut, wrapped in foil
    rod(mid - (mid - top).normalized() * 0.15, foot, 0.055, STRUT, ('leg', k), 12)   # the shock strut's inner tube
    box(top, (0.3, 0.3, 0.22), GOLD, ('outrigger', k))
    for s in (-1, 1):                                                      # secondary struts to the stage's lower corners
        base = u * FLAT + t * (s * CUT * 0.92) + Vector((0, 0, DS_BOT + 0.05)); rod(base, mid, 0.035, STRUT, ('sec', k), 8)
    rod(u * FLAT + Vector((0, 0, DS_BOT + 0.05)), mid, 0.03, STRUT, ('down', k), 8)   # the downlock and deployment truss
    if (ux, uy) != (0, 1):                                                 # contact probes: three legs, none on the front leg
        rod(pad + u * 0.25 + Vector((0, 0, 0.02)), pad + u * 0.25 + Vector((0, 0, -PROBE)), 0.013, STRUT, ('probe', k), 6)
        rev([(0.0, -PROBE - 0.02), (0.04, -PROBE)], 8, STRUT, ('probe', k), at=pad + u * 0.25)
    else:                                                                  # the ladder up the front leg's strut
        d = (top - foot); L = d.length; dn = d.normalized()
        for s in (-1, 1):
            off = Vector((s * 0.24, 0, 0)) + u * 0.12; rod(foot + off + dn * 0.35, top + off - dn * 0.12, 0.016, STRUT, 'ladder', 6)
        nrung = 9
        for i in range(nrung):
            p = foot + u * 0.12 + dn * (0.45 + (L - 0.7) * i / (nrung - 1)); rod(p - Vector((0.24, 0, 0)), p + Vector((0.24, 0, 0)), 0.012, STRUT, 'ladder', 6)

# ---- ascent stage ------------------------------------------------------------------------------------------------------
# the cabin, as a side outline (y forward, z up) pushed across the width; its front is then narrowed into side facets
CAB = [(-0.95, AS_BOT), (1.02, AS_BOT), (1.30, AS_BOT + 0.40), (1.30, AS_BOT + 1.18), (0.98, AS_BOT + 2.00), (0.58, AS_BOT + 2.42), (-0.55, AS_BOT + 2.42), (-0.95, AS_BOT + 2.05)]
HW = 1.17
def cab_x(y, z):  # the half width at a point of the outline: the front is narrowed to a flat face with angled cheeks
    f = max(0.0, min(1.0, (y - 0.15) / 1.15)); return HW * (1 - 0.34 * f)
ring_l = [vert((-cab_x(y, z), y, z)) for y, z in CAB]; ring_r = [vert((cab_x(y, z), y, z)) for y, z in CAB]
n = len(CAB)
for i in range(n):
    j = (i + 1) % n; y0, z0 = CAB[i]; y1, z1 = CAB[j]
    m = DARK if (y0 > 0.9 and y1 > 0.9) or (i in (3, 4)) else GREY
    if i == 0: m = BLACK
    face([ring_l[i], ring_l[j], ring_r[j], ring_r[i]], m, ('cab', i))
face(list(reversed(ring_r)), GREY, 'cab-r'); face(ring_l, GREY, 'cab-l')
# the two triangular windows on the slanted face (CAB points 3 to 4), and their frames
def on_window_face(xf, t):  # a point on the face between outline points 3 and 4 (t from 0 at the bottom), xf of the half width
    y = CAB[3][0] + (CAB[4][0] - CAB[3][0]) * t; z = CAB[3][1] + (CAB[4][1] - CAB[3][1]) * t
    nrm = Vector((0, CAB[4][1] - CAB[3][1], -(CAB[4][0] - CAB[3][0]))).normalized()
    return Vector((xf * cab_x(y, z), y, z)) + nrm * 0.012
for s in (-1, 1):
    tri = [on_window_face(s * 0.08, 0.06), on_window_face(s * 0.92, 0.06), on_window_face(s * 0.10, 0.94)]
    c = (tri[0] + tri[1] + tri[2]) / 3; big = [c + (p - c) * 1.16 for p in tri]
    fr = [vert(p - Vector((0, 0.002, 0))) for p in big]; gl = [vert(p) for p in tri]
    face(gl if s > 0 else list(reversed(gl)), GLASS, ('win', s)); face(fr if s > 0 else list(reversed(fr)), STRUT, ('winframe', s))
# the square front hatch on the lower front face (CAB points 2 to 3), a little proud, with its handle
hy = CAB[2][0] + 0.02; hz0, hz1 = AS_BOT + 0.16, AS_BOT + 0.98
h = [vert((-0.41, hy, hz0)), vert((0.41, hy, hz0)), vert((0.41, hy, hz1)), vert((-0.41, hy, hz1))]; face(h, GREY, 'hatch')
rod((-0.12, hy + 0.05, hz0 + 0.30), (0.12, hy + 0.05, hz0 + 0.30), 0.012, STRUT, 'hatch', 6)
# the docking tunnel and the overhead hatch on top; the docking target's post
rev([(0.43, AS_BOT + 2.42), (0.43, AS_BOT + 2.70), (0.38, AS_BOT + 2.74)], 32, GREY, 'tunnel', cap1=True)
rod((0.62, 0.15, AS_BOT + 2.42), (0.62, 0.15, AS_BOT + 2.85), 0.02, STRUT, 'target', 6)
# the side bulges of the ascent propellant tanks (fuel on the left, oxidiser on the right), in silver foil
for s in (-1, 1):
    rev([(0.0, -0.56), (0.34, -0.50), (0.52, -0.25), (0.56, 0.0), (0.52, 0.25), (0.34, 0.50), (0.0, 0.56)], 24, SILVER, ('tank', s),
        at=Vector((s * (HW - 0.12), -0.25, AS_BOT + 0.95)), axis=frame_to((0, 1, 0)))
# the aft equipment bay: a black box behind the cabin, with two upright radiator fins
box((0, -1.55, AS_BOT + 1.25), (2.0, 1.20, 1.30), BLACK, 'aft')
for s in (-1, 1): box((s * 0.55, -2.17, AS_BOT + 1.25), (0.06, 0.08, 1.2), SILVER, 'fin')
box((0, -0.98, AS_BOT + 1.94), (1.9, 0.10, 0.08), GREY, 'aft-strut')
# four RCS thruster quads on short booms at the corners, each with four nozzles (up, down, out, fore or aft)
for sx in (-1, 1):
    for sy in (-1, 1):
        q = Vector((sx * 1.78, sy * 1.12, AS_BOT + 1.72))
        rod(Vector((sx * (HW - 0.05), sy * 0.60, AS_BOT + 1.72)), q, 0.06, STRUT, 'boom', 10)
        box(q, (0.24, 0.24, 0.30), GREY, 'quad')
        for d in [(0, 0, 1), (0, 0, -1), (sx, 0, 0), (0, sy, 0)]:
            dv = Vector(d); p0 = q + dv * 0.12
            rev([(0.03, 0.0), (0.045, 0.10), (0.075, 0.20)], 12, ENGINE, 'nozzle', at=p0, axis=frame_to(dv))
        # a plume deflector under the lower quads (the descent stage is below)
        box(q + Vector((0, 0, -0.42)), (0.30, 0.30, 0.02), SILVER, 'deflector')
# antennas: the rendezvous radar dish (front top), the steerable S-band dish (right, raised), two VHF whips (aft)
rod((0.0, 0.55, AS_BOT + 2.42), (0.0, 0.55, AS_BOT + 2.72), 0.05, GREY, 'rr', 8)
dish((0.0, 0.75, AS_BOT + 2.85), (0, 1, 0.35), 0.30, 0.10, WHITE, 'rr-dish')
rod((0.95, -0.55, AS_BOT + 2.05), (1.05, -0.55, AS_BOT + 3.05), 0.03, STRUT, 'sband', 8)
dish((1.05, -0.55, AS_BOT + 3.15), (0.4, 0.2, 1), 0.33, 0.10, WHITE, 'sband-dish')
for s in (-1, 1): rod((s * 0.85, -2.05, AS_BOT + 1.90), (s * 1.10, -2.40, 6.98 - PROBE * 0 - 0.0), 0.012, STRUT, 'vhf', 6)

# ---- make the mesh -------------------------------------------------------------------------------------------------------
me = bpy.data.meshes.new('lm'); me.from_pydata(V, [], F); me.update()
o = bpy.data.objects.new('lm', me); scn.collection.objects.link(o)
for m in MATS: me.materials.append(m)
me.polygons.foreach_set('material_index', FM)
bm = bmesh.new(); bm.from_mesh(me)
# foil faces are cut finer so the blankets can wrinkle; then every face is turned to face outward
fl = bm.faces.layers.int.get('fg') or bm.faces.layers.int.new('fg')
foil_edges = set()
for f in bm.faces:
    if f.material_index in FOIL and f.calc_area() > 0.05:
        for e in f.edges: foil_edges.add(e)
bmesh.ops.subdivide_edges(bm, edges=list(foil_edges), cuts=10, use_grid_fill=True)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
def lat(i, j, k, seed): return (zlib.crc32(b'%d,%d,%d,%d' % (i, j, k, seed)) % 1000) / 999.0
def noise(x, y, z, seed=0):
    i, j, k = math.floor(x), math.floor(y), math.floor(z); fx, fy, fz = x - i, y - j, z - k
    fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz); v = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): v += lat(i + a, j + b, k + c, seed) * (fx if a else 1 - fx) * (fy if b else 1 - fy) * (fz if c else 1 - fz)
    return v
def crinkle(p): return 0.55 * noise(p.x * 7, p.y * 7, p.z * 7, 1) + 0.30 * noise(p.x * 17, p.y * 17, p.z * 17, 2) + 0.15 * noise(p.x * 41, p.y * 41, p.z * 41, 3)
# wrinkle the foil: push each foil point a little along its normal (only points used by foil faces alone)
bm.verts.ensure_lookup_table()
for v in bm.verts:
    fs = v.link_faces
    if fs and all(f.material_index in FOIL for f in fs): v.co += v.normal * 0.04 * (crinkle(v.co) - 0.5)
bm.to_mesh(me); bm.free()
for p in me.polygons: p.use_smooth = True
me.set_sharp_from_angle(angle=math.radians(35))

# ---- the finish: a colour for each face corner (COLOR_0) ------------------------------------------------------------------
cols = []
for p in me.polygons:
    m = p.material_index
    for li in p.loop_indices:
        x, y, z = me.vertices[me.loops[li].vertex_index].co
        if m in FOIL:
            c = crinkle(Vector((x, y, z))); t = 0.45 + 0.95 * c
            if m == GOLD: col = [t * (1.0 + 0.06 * (noise(x * 3, y * 3, z * 3, 9) - 0.5)), t, t * (0.92 + 0.12 * noise(x * 2, y * 2, z * 2, 8))]
            else: col = [t, t, t]
        elif m in (GREY, DARK): t = 0.88 + 0.16 * noise(x * 2.5, y * 2.5, z * 2.5, 4); col = [t, t, t]
        elif m == STRUT: t = 0.9 + 0.1 * noise(x * 4, y * 4, z * 4, 5); col = [t, t, t]
        else: col = [1, 1, 1]
        cols += [min(1, max(0, col[0])), min(1, max(0, col[1])), min(1, max(0, col[2])), 1.0]
ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', cols)
me.color_attributes.active_color = ca; me.color_attributes.render_color_index = 0

# one object, stood with its lowest point (the probe tips) at 0 and its middle at x = y = 0
lm = o; lm.name = 'LM-5 Eagle'
vs = [v.co for v in lm.data.vertices]; lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
mid = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)); lm.data.transform(Matrix.Translation(-mid)); lm.data.update()
size = hi - lo
pads = PROBE + 0.02 + 0.0   # how far the footpads' undersides sit above the probe tips
tris = sum(len(p.vertices) - 2 for p in lm.data.polygons)
print('LM size (m): across %.2f, deep %.2f, tall %.2f (%.2f above the footpads); faces %d, triangles %d' % (size.x, size.y, size.z, size.z - pads, len(lm.data.polygons), tris))

def stamp(path, size):
    # the mesh standard's block (src/mesh-std.js), written into the file's JSON part (rule C8). No place, no time of day.
    b = open(path, 'rb').read(); jl = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
    j['asset']['extras'] = {'geovr': {'standard': 'geo-vr-mesh', 'v': 1, 'kind': 'model', 'what': 'a model made by hand or from code (Blender), at true size',
        'units': 'm', 'up': '+y', 'north': '-z', 'east': '+x', 'origin': 'middle of the model at x = z = 0, its lowest point (the contact probe tips) at y = 0', 'made': '2026-12-08',
        'name': 'Apollo 11 Lunar Module "Eagle" (LM-5), as landed: legs out, probes on three legs; original model, no markings', 'spec': 'lm5.json',
        'size': [round(size.x, 2), round(size.y, 2), round(size.z, 2)], 'footpadsAbove': round(pads, 2),
        'source': {'id': 'aircraft', 'from': 'GEO-VR, scripts/blender/lm5.py: outline after the Apollo 11 press kit figures (6.98 m tall, 9.45 m across the footpads) and photographs',
                   'accuracy': 'Overall size within about 2 percent of the published figures; parts follow the known layout and photographs, not factory drawings'},
        'place': 'not in this file'}}
    t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * ((4 - len(t) % 4) % 4)
    out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(t) + len(rest)) + struct.pack('<I', len(t)) + b'JSON' + t + rest
    open(path, 'wb').write(out)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=False, export_yup=True, export_apply=True, export_texcoords=False,
                          export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=True)
stamp(OUT, size)
print('saved', OUT)

if PICS:
    # pictures to show it (not part of the file): one low hard Sun, a black sky, grey ground, four views, Cycles
    os.makedirs(PICS, exist_ok=True)
    for m in MATS:   # the corner colour multiplies the material colour, as the app's reader does
        nt = m.node_tree; b = nt.nodes['Principled BSDF']; at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'Col'
        mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = b.inputs['Base Color'].default_value[:3]
        nt.links.new(at.outputs['Color'], mul.inputs[0]); nt.links.new(mul.outputs['Vector'], b.inputs['Base Color'])
    ground = bpy.data.objects.new('ground', bpy.data.meshes.new('ground')); scn.collection.objects.link(ground)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=80); bm.to_mesh(ground.data); bm.free()
    ground.location.z = pads - 0.05; ground.data.materials.append(mat('regolith', (0.30, 0.29, 0.28), 0.95))   # the pads sit a little in the dust
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 6.0; sun.data.angle = math.radians(0.53)
    sun.rotation_euler = (math.radians(68), 0, math.radians(-115)); scn.collection.objects.link(sun)
    w = bpy.data.worlds.new('space'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.008, 0.008, 0.010, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0; scn.world = w
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 48; scn.cycles.device = 'CPU'; scn.render.resolution_x, scn.render.resolution_y = 1280, 720
    try: scn.cycles.use_denoising = True
    except Exception: pass
    scn.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in scn.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam; cam.data.lens = 40
    def shot(name, at, look=(0, 0, 4.2)):
        cam.location = at; d = Vector(look) - Vector(at); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(PICS, name); bpy.ops.render.render(write_still=True); print('picture', scn.render.filepath)
    shot('lm5-front-quarter.png', (9.5, 13.5, 5.0))
    shot('lm5-front.png', (0.3, 17, 4.2))
    shot('lm5-side.png', (17, 0.3, 4.6))
    shot('lm5-rear-quarter.png', (-11, -12.5, 7.0))
