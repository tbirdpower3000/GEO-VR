# An original model of the balloon-launched return glider from Brian's "space" project (Dec 2026 sketch: a gas balloon
# lifts a winged glider with sensor boxes on its wings; it lets go high up and flies the data home). Built in Blender
# from code (no hand modelling), saved as a .glb to GEO-VR's mesh standard (docs/MESHES.md: metres, y up, nose to -z,
# middle at x = z = 0, lowest point at y = 0). Brian, 14 Dec 2026: "can we reuse the simulator from geo vr".
# Run headless (Blender 4.2 or later, or the bpy package for Python):
#   blender -b -P scripts/blender/hab_glider.py -- assets/models/hab-glider.glb [pictures-folder]
#   python3 scripts/blender/hab_glider.py assets/models/hab-glider.glb [pictures-folder]      (with "pip install bpy")
# Size and layout: the design study's figures (1.2 m span foam flying wing, 0.32 m root chord, 0.16 m tip chord, 25 deg
# leading-edge sweep, wing area about 0.30 m2 plus the pod), not a built aircraft: replace them once the real kit is
# chosen. Parts: a slim centre pod with a pitot probe and a release hook on the nose, a reflexed wing with 2 deg
# dihedral and 3 deg washout, elevon lines, winglet fins, swap-in payload bays (flush hatches in each wing, the right one
# vented for the air sensors, and a belly bay under the pod for the cosmic-ray pair), an orange parachute canister on the pod, and a pusher motor
# with its two-blade prop folded back for gliding. Finish: white foam with hi-vis orange tips and boxes (easy to find
# after landing), black carbon, plain materials (colour, metal, roughness) times a per-corner colour (COLOR_0).
# No markings. Same file every run: no clock, no randomness (hash noise only).
import bpy, bmesh, math, sys, os, zlib
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = os.path.abspath(argv[0] if argv else 'hab-glider.glb'); PICS = os.path.abspath(argv[1]) if len(argv) > 1 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

def mat(name, rgb, rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*rgb, 1); return m
MATS = [mat('white foam', (0.86, 0.87, 0.86), 0.75),           # 0 FOAM
        mat('hi-vis orange', (0.95, 0.33, 0.04), 0.55),         # 1 ORANGE
        mat('carbon', (0.05, 0.05, 0.055), 0.35, 0.2),          # 2 CARBON
        mat('motor metal', (0.55, 0.56, 0.58), 0.3, 0.9),       # 3 METAL
        mat('detector black', (0.07, 0.07, 0.08), 0.6),         # 4 BLACK
        mat('clear window', (0.05, 0.07, 0.08), 0.05)]          # 5 GLASS
FOAM, ORANGE, CARBON, METAL, BLACK, GLASS = range(6)

V, F, FM, FL = [], [], [], []
def vert(x, y, z): V.append((x, y, z)); return len(V) - 1
def face(ix, m, line=False): F.append(tuple(ix)); FM.append(m); FL.append(line)
def strip(a, b, m, closed, line=False):
    n = len(a) if closed else len(a) - 1
    for k in range(n): k1 = (k + 1) % len(a); face((a[k], a[k1], b[k1], b[k]), m, line)
def fan(c, ring, m, flip=False):
    for k in range(len(ring)):
        t = (c, ring[(k + 1) % len(ring)], ring[k]); face(t[::-1] if flip else t, m)

# Blender axes: +Y nose, +Z up, +X right wing.
# ---- pod: a body of revolution along Y (profile: y, radius) --------------------------------------------------------
def rev_y(prof, m, n=20, zc=0.0, xs=0.0, mats=None):
    rings = []
    for (y, r) in prof:
        rings.append([vert(xs + r * math.cos(2 * math.pi * k / n), y, zc + r * math.sin(2 * math.pi * k / n)) for k in range(n)] if r > 1e-4 else None)
    for i in range(len(prof) - 1):
        a, b = rings[i], rings[i + 1]; mm = mats[i] if mats else m
        if a is None: fan(vert(xs, prof[i][0], zc), b, mm, flip=True)
        elif b is None: fan(vert(xs, prof[i + 1][0], zc), a, mm)
        else: strip(b, a, mm, True)
POD = [(0.300, 0.0), (0.292, 0.012), (0.275, 0.024), (0.25, 0.034), (0.21, 0.042), (0.15, 0.046), (0.05, 0.046), (-0.06, 0.043), (-0.16, 0.036), (-0.22, 0.030), (-0.245, 0.026)]
rev_y(POD, FOAM, n=24, mats=[ORANGE, ORANGE, ORANGE, FOAM, FOAM, FOAM, FOAM, FOAM, FOAM, FOAM])
# motor (bell) and spinner behind the pod, folded prop blades along the tail
rev_y([(-0.245, 0.024), (-0.250, 0.022), (-0.275, 0.022), (-0.280, 0.012), (-0.282, 0.0)], METAL, n=20)
rev_y([(-0.282, 0.012), (-0.292, 0.011), (-0.305, 0.006), (-0.312, 0.0)], CARBON, n=16)
def blade(side):
    # a thin blade hinged at the spinner, folded forward along the pod's side (as it is when gliding)
    pts = [(-0.29, 0.010), (-0.25, 0.016), (-0.18, 0.014), (-0.13, 0.008), (-0.115, 0.0)]
    top, bot = [], []
    for (y, w) in pts:
        x = side * (0.026 + 0.004 * (y + 0.29) / 0.18)
        top.append(vert(x + side * 0.002, y, w * 0.5)); bot.append(vert(x + side * 0.002, y, -w * 0.5))
    for i in range(len(pts) - 1):
        q = (top[i], top[i + 1], bot[i + 1], bot[i]); face(q if side > 0 else q[::-1], CARBON)
        o = [vert(V[t][0] + side * 0.003, V[t][1], V[t][2]) for t in q]; face(o[::-1] if side > 0 else o, CARBON)
for s in (1, -1): blade(s)
# pitot probe and release hook on the nose
def rod(p0, p1, r, m, n=8):
    p0, p1 = Vector(p0), Vector(p1); d = (p1 - p0).normalized(); u = d.orthogonal().normalized(); v = d.cross(u)
    a = [vert(*(p0 + r * (math.cos(t) * u + math.sin(t) * v))) for t in [2 * math.pi * k / n for k in range(n)]]
    b = [vert(*(p1 + r * (math.cos(t) * u + math.sin(t) * v))) for t in [2 * math.pi * k / n for k in range(n)]]
    strip(a, b, m, True); fan(vert(*p0), a, m, flip=True); fan(vert(*p1), b, m)
rod((0, 0.29, 0.0), (0, 0.37, 0.0), 0.0025, METAL)
for k in range(8):   # a small loop (the hook's eye) on top of the nose
    t0, t1 = 2 * math.pi * k / 8, 2 * math.pi * (k + 1) / 8
    rod((0, 0.235 + 0.012 * math.cos(t0), 0.040 + 0.012 + 0.012 * math.sin(t0)), (0, 0.235 + 0.012 * math.cos(t1), 0.040 + 0.012 + 0.012 * math.sin(t1)), 0.0022, METAL, 6)
rod((0, 0.235, 0.030), (0, 0.235, 0.041), 0.004, METAL)
# parachute canister on top of the pod, with its lid
def cyl_z(x, y, z0, z1, r, m, n=18, lid=None):
    a = [vert(x + r * math.cos(2 * math.pi * k / n), y + r * math.sin(2 * math.pi * k / n), z0) for k in range(n)]
    b = [vert(x + r * math.cos(2 * math.pi * k / n), y + r * math.sin(2 * math.pi * k / n), z1) for k in range(n)]
    strip(a, b, m, True); fan(vert(x, y, z1), b, lid if lid is not None else m)
cyl_z(0, 0.02, 0.030, 0.085, 0.032, ORANGE, lid=CARBON)
# camera window on the nose's underside
cyl_z(0, 0.20, -0.047, -0.040, 0.008, GLASS)

# ---- the wing: reflexed sections lofted from root to tip, with dihedral and washout ------------------------------------
def airfoil(n=28, t=0.10):
    # NACA-like thickness with a small reflexed camber line (flying wing). Returns closed loop of (x along chord 0..1, z)
    pts = []
    for k in range(n + 1):
        b = math.pi * k / n; x = 0.5 * (1 - math.cos(b))
        yt = 5 * t * (0.2969 * math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4)
        yc = 0.02 * math.sin(math.pi * x) * (1 - 1.3 * x)    # camber forward, a touch of reflex at the back
        pts.append((x, yc + yt))
    for k in range(n - 1, 0, -1):
        b = math.pi * k / n; x = 0.5 * (1 - math.cos(b))
        yt = 5 * t * (0.2969 * math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4)
        yc = 0.02 * math.sin(math.pi * x) * (1 - 1.3 * x)
        pts.append((x, yc - yt))
    return pts
AF = airfoil()
SPAN2, CR, CT, SWEEP, DIH, WASH, LE0, ZW = 0.60, 0.32, 0.16, math.radians(25), math.radians(2), math.radians(-3), 0.12, 0.0
ELEVON = 0.78     # hinge line at 78% chord, from 30% to 95% of the half span
def wing_ring(side, eta):
    x = side * (0.03 + (SPAN2 - 0.03) * eta); c = CR + (CT - CR) * eta
    le = LE0 - abs(x) * math.tan(SWEEP); tw = WASH * eta; z0 = ZW + abs(x) * math.tan(DIH)
    ring = []
    for (u, w) in AF:
        yy = -u * c; zz = w * c
        yr = yy * math.cos(tw) - zz * math.sin(tw); zr = yy * math.sin(tw) + zz * math.cos(tw)   # twist about the leading edge
        ring.append(vert(x, le + yr, z0 + zr))
    return ring
ETAS = [0, 0.08, 0.30, 0.302, 0.55, 0.80, 0.948, 0.95, 1.0]
for side in (1, -1):
    rings = [wing_ring(side, e) for e in ETAS]
    for i in range(len(ETAS) - 1):
        a, b = rings[i], rings[i + 1]
        if side < 0: a, b = b, a
        n = len(AF)
        for k in range(n):
            k1 = (k + 1) % n; u = AF[k][0]; e = (ETAS[i] + ETAS[i + 1]) / 2
            line = (abs(u - ELEVON) < 0.03 and 0.30 <= e <= 0.95) or (ETAS[i] in (0.30, 0.948) and u > ELEVON)
            m = ORANGE if ETAS[i] >= 0.80 else FOAM
            face((a[k], a[k1], b[k1], b[k]), m, line)
    tip = rings[-1]; c = vert(sum(V[t][0] for t in tip) / len(tip), sum(V[t][1] for t in tip) / len(tip), sum(V[t][2] for t in tip) / len(tip))
    fan(c, tip, ORANGE, flip=side < 0)
    # winglet: a thin swept fin standing on the tip
    xt = side * SPAN2; le = LE0 - SPAN2 * math.tan(SWEEP); zt = ZW + SPAN2 * math.tan(DIH)
    outline = [(le - 0.01, 0.0), (le - 0.075, 0.105), (le - 0.125, 0.105), (le - 0.15, 0.0)]
    a = [vert(xt + side * 0.003, y, zt + z) for (y, z) in outline]; b = [vert(xt - side * 0.003, y, zt + z) for (y, z) in outline]
    face(a if side > 0 else a[::-1], CARBON); face(b[::-1] if side > 0 else b, CARBON); strip(a, b, CARBON, True)

# ---- payload bays (the squares in the sketch) ------------------------------------------------------------
def box(cx, cy, z0, sx, sy, sz, m, top=None):
    p = [vert(cx + dx * sx / 2, cy + dy * sy / 2, z0 + dz * sz) for dz in (0, 1) for dy in (-1, 1) for dx in (-1, 1)]
    t = top if top is not None else m
    face((p[0], p[2], p[3], p[1]), m); face((p[4], p[5], p[7], p[6]), t)
    face((p[0], p[1], p[5], p[4]), m); face((p[2], p[6], p[7], p[3]), m); face((p[0], p[4], p[6], p[2]), m); face((p[1], p[3], p[7], p[5]), m)
# The payload bays (src/hab/bays.js): two flush hatches in the wings and a belly fairing under the pod, all on the
# balance line (0.158 m behind the root's leading edge, a 7-11% static margin; it was 0.174 m until a vortex-lattice
# check on 16 Dec 2026 put the neutral point near 0.175 m with the pod counted), so a swap leaves the trim alone.
YCG = LE0 - 0.158
def upper(x, y):  # the wing's upper surface height at span station x, plan position y (washout ignored: under 1 mm here)
    c = CR + (CT - CR) * (abs(x) - 0.03) / (SPAN2 - 0.03); u = (LE0 - abs(x) * math.tan(SWEEP) - y) / c
    top = [p for p in AF[:len(AF) // 2 + 1]]; w = min(top, key=lambda p: abs(p[0] - u))[1]
    return ZW + abs(x) * math.tan(DIH) + w * c
for (x, kind) in ((-0.24, 'geiger'), (0.24, 'air')):
    z = upper(x, YCG) + 0.0002
    box(x, YCG, z, 0.130, 0.060, 0.0015, ORANGE)                       # the hatch lid, 1.5 mm proud of the foam
    for (dx, dy) in ((-1, -1), (1, -1), (-1, 1), (1, 1)): rod((x + dx * 0.058, YCG + dy * 0.024, z + 0.0012), (x + dx * 0.058, YCG + dy * 0.024, z + 0.0022), 0.003, METAL, 8)
    if kind == 'air':    # shaded vent louvres for the air sensors
        for k in range(4): box(x - 0.03 + 0.02 * k, YCG, z + 0.0015, 0.012, 0.040, 0.002, BLACK)
# belly fairing: the centre bay (the cosmic-ray pair), its lid hi-vis orange
BLIS = [(YCG + 0.075, 0.0), (YCG + 0.07, 0.018), (YCG + 0.055, 0.034), (YCG + 0.03, 0.040), (YCG - 0.03, 0.040), (YCG - 0.06, 0.032), (YCG - 0.08, 0.016), (YCG - 0.088, 0.0)]
rev_y(BLIS, FOAM, n=20, zc=-0.036, mats=[FOAM, FOAM, ORANGE, ORANGE, ORANGE, FOAM, FOAM])

# ---- make the mesh --------------------------------------------------------------------------------------------------
me = bpy.data.meshes.new('glider'); me.from_pydata(V, [], F); me.update()
o = bpy.data.objects.new('glider', me); scn.collection.objects.link(o)
for m in MATS: me.materials.append(m)
me.polygons.foreach_set('material_index', FM)
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
for p in me.polygons: p.use_smooth = True
me.set_sharp_from_angle(angle=math.radians(36))

def lat(i, j, k, seed): return (zlib.crc32(b'%d,%d,%d,%d' % (i, j, k, seed)) % 1000) / 999.0
def noise(x, y, z, seed=0):
    i, j, k = math.floor(x), math.floor(y), math.floor(z); fx, fy, fz = x - i, y - j, z - k
    fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz); v = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): v += lat(i + a, j + b, k + c, seed) * (fx if a else 1 - fx) * (fy if b else 1 - fy) * (fz if c else 1 - fz)
    return v
FLAGS = list(FL)
cols = []
for p in me.polygons:
    m = p.material_index; line = FLAGS[p.index] if p.index < len(FLAGS) else False
    for li in p.loop_indices:
        x, y, z = me.vertices[me.loops[li].vertex_index].co
        t = 0.92 + 0.08 * noise(x * 30, y * 30, z * 30, 1)            # foam's soft blotches
        if m == FOAM and p.normal.z < 0: t *= 0.93                     # underside a touch grubbier
        if line: t *= 0.45
        if m in (GLASS, METAL): t = 1.0
        cols += [t, t, t, 1.0]
ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', cols)
me.color_attributes.active_color = ca; me.color_attributes.render_color_index = 0

bpy.context.view_layer.objects.active = o; o.select_set(True); o.name = 'HAB glider'
vs = [v.co for v in o.data.vertices]; lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
mid = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)); o.data.transform(Matrix.Translation(-mid)); o.data.update()
size = hi - lo; tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
print('HAB glider size (m): across %.3f, long %.3f, tall %.3f; faces %d, triangles %d' % (size.x, size.y, size.z, len(o.data.polygons), tris))

def stamp(path, size):
    import json, struct
    b = open(path, 'rb').read(); jl = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
    j['asset']['extras'] = {'geovr': {'standard': 'geo-vr-mesh', 'v': 1, 'kind': 'model', 'what': 'a model made by hand or from code (Blender), at true size',
        'units': 'm', 'up': '+y', 'north': '-z', 'east': '+x', 'origin': 'middle of the model at x = z = 0, its lowest point at y = 0', 'made': '2026-12-14',
        'name': 'Balloon-launched return glider (design study; prop folded; no markings)', 'spec': 'hab-glider.json',
        'size': [round(size.x, 3), round(size.y, 3), round(size.z, 3)],
        'source': {'id': 'aircraft', 'from': 'GEO-VR, scripts/blender/hab_glider.py: the design study figures for a 1.2 m foam flying wing (space project, balloon-glider)',
                   'accuracy': 'Matches the design figures within 2 percent; it is a design, not a built aircraft, so a real kit will differ'},
        'place': 'not in this file (kept on the phone only)'}}
    t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * ((4 - len(t) % 4) % 4)
    open(path, 'wb').write(b'glTF' + struct.pack('<II', 2, 12 + 8 + len(t) + len(rest)) + struct.pack('<I', len(t)) + b'JSON' + t + rest)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=False, export_yup=True, export_apply=True, export_texcoords=False,
                          export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=True)
stamp(OUT, size); print('saved', OUT)

if PICS:
    os.makedirs(PICS, exist_ok=True)
    for m in MATS:
        nt = m.node_tree; b = nt.nodes['Principled BSDF']; at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'Col'
        mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = b.inputs['Base Color'].default_value[:3]
        nt.links.new(at.outputs['Color'], mul.inputs[0]); nt.links.new(mul.outputs['Vector'], b.inputs['Base Color'])
    floor = bpy.data.objects.new('floor', bpy.data.meshes.new('floor')); scn.collection.objects.link(floor)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=8); bm.to_mesh(floor.data); bm.free()
    floor.data.materials.append(mat('floor', (0.18, 0.2, 0.16), 0.6))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5; sun.data.angle = math.radians(2)
    sun.rotation_euler = (math.radians(40), math.radians(10), math.radians(30)); scn.collection.objects.link(sun)
    w = bpy.data.worlds.new('sky'); w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.45, 0.6, 0.85, 1); bg.inputs['Strength'].default_value = 0.7; scn.world = w
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 48; scn.cycles.device = 'CPU'; scn.render.resolution_x, scn.render.resolution_y = 1280, 720
    try: scn.cycles.use_denoising = True
    except Exception: pass
    scn.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in scn.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam; cam.data.lens = 50
    def shot(name, at, look=(0, 0, 0.05)):
        cam.location = at; d = Vector(look) - Vector(at); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(PICS, name); bpy.ops.render.render(write_still=True); print('picture', scn.render.filepath)
    shot("hab-glider-front-quarter.png", (1.45, 1.65, 0.95))
    shot('hab-glider-front.png', (0.0, 2.0, 0.25))
    shot('hab-glider-side.png', (2.1, 0.0, 0.25))
    shot("hab-glider-rear-quarter.png", (-1.3, -1.6, 0.95))
