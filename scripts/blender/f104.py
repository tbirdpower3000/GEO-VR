# A simple, original low-poly model of an F-104 Starfighter-like jet, built in Blender from code (no hand modelling), and
# saved as a .glb to GEO-VR's mesh standard (docs/MESHES.md: metres, y up, nose to -z, middle at x = z = 0, lowest point
# at y = 0). Brian, 8 Dec 2026: "Can we make a model of a F-104 starfighter in blender then import it".
# Run headless (Blender 4.2 or later, or the bpy package for Python):
#   blender -b -P scripts/blender/f104.py -- assets/models/f104.glb [pictures-folder]
#   python3 scripts/blender/f104.py assets/models/f104.glb [pictures-folder]      (with "pip install bpy")
# The shape follows the published outline only: the overall size from the Smithsonian's record of the ex-NASA F-104A
# (16.6 m long, 6.7 m across the tip tanks, 4.1 m tall standing on its wheels; this model has its wheels up), and the
# well-known layout (needle nose, short thin wings drooping 10 degrees, tip tanks, a T-tail, half-cone intakes). No
# markings, insignia or maker's names. Every part is a few dozen flat faces, so the phone draws it for almost nothing.
# Afterwards scripts/blender/stamp-glb.py writes the standard's asset.extras.geovr block into the file.
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = os.path.abspath(argv[0] if argv else 'f104.glb'); PICS = os.path.abspath(argv[1]) if len(argv) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

def mat(name, rgb, rough=0.45, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*rgb, 1); return m
SILVER = mat('bare metal', (0.62, 0.64, 0.67), 0.35, 0.6)
GREY = mat('panel grey', (0.42, 0.44, 0.47), 0.5, 0.4)
NOSE = mat('nose', (0.80, 0.80, 0.78), 0.5)
GLASS = mat('canopy glass', (0.05, 0.08, 0.11), 0.1)
DARK = mat('exhaust', (0.09, 0.085, 0.08), 0.7)

def obj(name, bm, m):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); scn.collection.objects.link(o)
    me.materials.append(m); return o

# Blender's own axes here: +Y is the nose (becomes glTF -z, north), +Z up, +X the right wing.
AX = 1.25  # height of the body's middle line over the lowest point (fixed at the end anyway)
N = 12     # sides round the body

def loft(name, rings, m, cap_front=True, cap_back=True, zs=None):
    """rings: (y, rx, rz, dz) ellipses along y, from the nose back."""
    bm = bmesh.new(); loops = []
    for (y, rx, rz, dz) in rings:
        loops.append([bm.verts.new((rx * math.cos(2 * math.pi * k / N), y, AX + dz + rz * math.sin(2 * math.pi * k / N))) for k in range(N)])
    for a, b in zip(loops, loops[1:]):
        for k in range(N): bm.faces.new((a[k], a[(k + 1) % N], b[(k + 1) % N], b[k]))
    if cap_front: bm.faces.new(list(reversed(loops[0])))
    if cap_back: bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(name, bm, m)

# body: needle nose to the jet pipe (y from +8.3 to -8.3: 16.6 m with the pitot probe)
body = [(7.55, 0.04, 0.04, 0.05), (6.6, 0.30, 0.30, 0.02), (5.4, 0.55, 0.56, 0.0), (4.2, 0.70, 0.74, 0.02), (2.8, 0.80, 0.84, 0.04),
        (1.0, 0.86, 0.88, 0.04), (-2.0, 0.88, 0.88, 0.04), (-4.6, 0.84, 0.84, 0.04), (-6.8, 0.74, 0.74, 0.06), (-7.85, 0.66, 0.66, 0.08)]
loft('body', body[1:], SILVER, cap_front=True, cap_back=False)
loft('radome', body[:2], NOSE, cap_front=False, cap_back=False)
loft('pitot', [(8.3, 0.012, 0.012, 0.05), (7.5, 0.03, 0.03, 0.05)], GREY)
loft('jet pipe', [(-7.85, 0.66, 0.66, 0.08), (-8.3, 0.60, 0.60, 0.08), (-8.2, 0.45, 0.45, 0.08)], DARK, cap_front=False, cap_back=True)
# canopy, and the spine behind it
loft('canopy', [(5.0, 0.05, 0.05, 0.62), (4.4, 0.34, 0.30, 0.66), (3.4, 0.40, 0.38, 0.72), (2.5, 0.38, 0.34, 0.72), (2.2, 0.30, 0.25, 0.72)], GLASS)
loft('spine', [(2.3, 0.30, 0.26, 0.70), (0.0, 0.26, 0.24, 0.80), (-3.6, 0.18, 0.18, 0.80), (-4.4, 0.05, 0.05, 0.80)], SILVER)
# the two half-cone intakes on the body's sides, with their shock cones
for s in (1, -1):
    o = loft('intake', [(2.2, 0.30, 0.36, 0.0), (1.4, 0.38, 0.44, 0.0), (-1.0, 0.36, 0.42, 0.0), (-2.4, 0.10, 0.20, 0.0)], GREY, cap_front=False)
    o.location = (s * 0.80, 0, 0.0)
    c = loft('shock cone', [(2.6, 0.02, 0.02, 0.0), (2.0, 0.18, 0.18, 0.0)], DARK, cap_front=False); c.location = (s * 0.80, 0, 0.0)

def slab(name, pts, t_root, t_tip, m):
    """A thin wing-like slab: pts = root LE, root TE, tip TE, tip LE (x, y, z); thickness eased root to tip."""
    bm = bmesh.new(); top, bot = [], []
    for i, p in enumerate(pts):
        t = t_root if i < 2 else t_tip; v = Vector(p)
        top.append(bm.verts.new(v + Vector((0, 0, t / 2)))); bot.append(bm.verts.new(v - Vector((0, 0, t / 2))))
    bm.faces.new(top); bm.faces.new(list(reversed(bot)))
    for k in range(4): bm.faces.new((bot[k], bot[(k + 1) % 4], top[(k + 1) % 4], top[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(name, bm, m)
def fin(name, pts, t, m):
    """A vertical slab: pts (x, y, z) root LE, root TE, top TE, top LE; thickness across x."""
    bm = bmesh.new(); a, b = [], []
    for p in pts: v = Vector(p); a.append(bm.verts.new(v + Vector((t / 2, 0, 0)))); b.append(bm.verts.new(v - Vector((t / 2, 0, 0))))
    bm.faces.new(a); bm.faces.new(list(reversed(b)))
    for k in range(4): bm.faces.new((b[k], b[(k + 1) % 4], a[(k + 1) % 4], a[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(name, bm, m)

# wings: short, very thin, leading edge swept about 27 degrees, trailing edge swept slightly forward, drooping 10 degrees
WZ = AX - 0.15; DROOP = math.tan(10 * math.pi / 180)
for s in (1, -1):
    r, tip = 0.75, 2.75
    slab('wing', [(s * r, -0.5, WZ), (s * r, -3.5, WZ), (s * tip, -3.5 + (tip - r) * 0.18, WZ - (tip - r) * DROOP), (s * tip, -0.5 - (tip - r) * 0.5, WZ - (tip - r) * DROOP)], 0.12, 0.05, SILVER)
    tz = WZ - (tip - r) * DROOP
    t = loft('tip tank', [(0.5, 0.02, 0.02, 0), (-0.3, 0.22, 0.22, 0), (-1.2, 0.30, 0.30, 0), (-2.8, 0.30, 0.30, 0), (-3.6, 0.16, 0.16, 0), (-3.9, 0.02, 0.02, 0)], SILVER)
    t.location = (s * (tip + 0.30), 0, tz - AX)
    # a small fin on each tank's tail
    fin('tank fin', [(s * (tip + 0.30), -3.1, tz), (s * (tip + 0.30), -3.8, tz), (s * (tip + 0.30), -3.85, tz + 0.35), (s * (tip + 0.30), -3.55, tz + 0.35)], 0.03, GREY)
# tail fin, swept, with the all-moving tailplane on top (a T-tail)
FZ0, FZ1 = AX + 0.75, AX + 0.75 + 2.0
fin('tail fin', [(0, -4.3, FZ0), (0, -7.7, FZ0), (0, -7.95, FZ1), (0, -6.35, FZ1)], 0.12, SILVER)
slab('tailplane', [(0, -6.0, FZ1 + 0.04), (0, -7.95, FZ1 + 0.04), (1.75, -7.75, FZ1 - 0.1), (1.75, -7.0, FZ1 - 0.1)], 0.10, 0.04, SILVER)
slab('tailplane', [(0, -6.0, FZ1 + 0.04), (0, -7.95, FZ1 + 0.04), (-1.75, -7.75, FZ1 - 0.1), (-1.75, -7.0, FZ1 - 0.1)], 0.10, 0.04, SILVER)
# the ventral fin under the tail
fin('ventral fin', [(0, -5.0, AX - 0.80), (0, -6.9, AX - 0.78), (0, -6.8, AX - 1.20), (0, -6.0, AX - 1.20)], 0.07, GREY)

# one object, flat-shaded faces (the low-poly look), stood on y = 0 with its middle at x = z = 0
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active = bpy.data.objects['body']; bpy.ops.object.join()
plane = bpy.context.view_layer.objects.active; plane.name = 'F-104 (simple)'
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for p in plane.data.polygons: p.use_smooth = False
vs = [v.co for v in plane.data.vertices]; lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
mid = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)); plane.data.transform(Matrix.Translation(-mid)); plane.data.update()
size = hi - lo
print('F-104 size (m): across %.2f, long %.2f, tall %.2f; faces %d' % (size.x, size.y, size.z, len(plane.data.polygons)))

def stamp(path, size):
    # the mesh standard's block (src/mesh-std.js stdHeader), written into the file's JSON part: what it is, its frame,
    # where its shape came from and how close it is (rule C8). No place, no time of day: the same script makes the same file.
    import json, struct
    b = open(path, 'rb').read(); jl = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
    j['asset']['extras'] = {'geovr': {'standard': 'geo-vr-mesh', 'v': 1, 'kind': 'model', 'what': 'a model made by hand or from code (Blender), at true size',
        'units': 'm', 'up': '+y', 'north': '-z', 'east': '+x', 'origin': 'middle of the model at x = z = 0, its lowest point at y = 0', 'made': '2026-12-08',
        'name': 'F-104 Starfighter (simple, original low-poly model; wheels up; no markings)', 'spec': 'f104.json',
        'size': [round(size.x, 2), round(size.y, 2), round(size.z, 2)],
        'source': {'id': 'aircraft', 'from': 'GEO-VR, scripts/blender/f104.py: outline after the published size and layout (Smithsonian NASM record of the ex-NASA F-104A)',
                   'accuracy': 'Overall size within about 2 percent of the published figures; the shape is simplified (a few hundred flat faces)'},
        'place': 'not in this file (kept on the phone only)'}}
    t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * ((4 - len(t) % 4) % 4)
    out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(t) + len(rest)) + struct.pack('<I', len(t)) + b'JSON' + t + rest
    open(path, 'wb').write(out)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=False, export_yup=True, export_apply=True, export_texcoords=False,
                          export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False)
stamp(OUT, size)
print('saved', OUT)

if PICS:
    # pictures to show it (not part of the file): a sun, a grey floor, three views, Cycles on the processor
    os.makedirs(PICS, exist_ok=True)
    floor = bpy.data.objects.new('floor', bpy.data.meshes.new('floor')); scn.collection.objects.link(floor)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60); bm.to_mesh(floor.data); bm.free()
    floor.location.z = -1.2; floor.data.materials.append(mat('floor', (0.55, 0.50, 0.44), 0.9))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 2.6; sun.rotation_euler = (math.radians(40), math.radians(15), math.radians(30)); scn.collection.objects.link(sun)
    w = bpy.data.worlds.new('sky'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.68, 0.85, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6; scn.world = w
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 48; scn.cycles.device = 'CPU'; scn.render.resolution_x, scn.render.resolution_y = 1280, 720
    scn.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam; cam.data.lens = 50
    def shot(name, at, look=(0, 0, 1.2)):
        cam.location = at; d = Vector(look) - Vector(at); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(PICS, name); bpy.ops.render.render(write_still=True); print('picture', scn.render.filepath)
    shot('f104-front-quarter.png', (13, 15, 5.5))
    shot('f104-side.png', (26, 0.5, 1.8))
    shot('f104-top.png', (0.01, 0, 34), (0, 0, 0))
    shot('f104-rear-quarter.png', (-10, -17, 6))
