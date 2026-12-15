# A model of Brian's microscope rig, built in Blender from code (no hand modelling), and saved as a .glb to GEO-VR's
# mesh standard (docs/MESHES.md: metres, y up, front to -z, middle at x = z = 0, lowest point at y = 0).
# Brian, 15 Dec 2026: his Raspberry Pi microscope build, a handheld "DM2" Digital Microscope with motors on its focus and
# on a Y stage ("theres only the focus and y", "use the model for refrence"). It is a reference for building it and for
# the Microscope view (docs/PI-MICROSCOPE.md), not a factory drawing:
# - The DM2 itself: the 4.3-inch screen box on its tilted wedge bracket, the short stem below it, the dark lens ring and
#   the clear lens tube. Sizes worked out from two photos (the 4.3-inch screen's own 95 x 54 mm picture area as the
#   scale), so they may be a few millimetres off until measured. No markings.
# - A suggested rig (not something Brian has said he built): a base plate; a vertical column with a lead screw turned by
#   the focus motor (a 28BYJ-48 on top), lifting a carriage whose arm clamps the DM2's stem; a Y sled on two rails under
#   the lens, moved by a lead screw from the Y motor (a 28BYJ-48 at the front), carrying a glass slide; the Raspberry Pi 4
#   and the two ULN2003 driver boards on the base. The motors, boards and Pi are drawn at their common published sizes.
# Run headless (Blender 4.2 or later, or the bpy package for Python):
#   blender -b -P scripts/blender/dm2-rig.py -- assets/models/dm2-rig.glb [pictures-folder]
#   python3 scripts/blender/dm2-rig.py assets/models/dm2-rig.glb [pictures-folder]      (with "pip install bpy")
import bpy, bmesh, math, sys, os, zlib
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = os.path.abspath(argv[0] if argv else 'dm2-rig.glb'); PICS = os.path.abspath(argv[1]) if len(argv) > 1 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
MM = 0.001

def mat(name, rgb, rough=0.45, metal=0.0, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        try: m.surface_render_method = 'BLENDED'
        except Exception: pass
    m.diffuse_color = (*rgb, alpha); return m
MATS = [mat('black plastic', (0.012, 0.012, 0.013), 0.72),            # 0 PLASTIC (the DM2's body)
        mat('screen glass', (0.01, 0.012, 0.015), 0.06),              # 1 SCREEN
        mat('clear tube', (0.80, 0.84, 0.86), 0.05, 0.0, 0.35),       # 2 CLEAR (the lens tube, and the slide)
        mat('aluminium', (0.72, 0.73, 0.75), 0.35, 0.9),              # 3 ALU (column, rails, base edge)
        mat('base board', (0.20, 0.21, 0.22), 0.7),                   # 4 BASE
        mat('steel', (0.55, 0.56, 0.58), 0.3, 1.0),                   # 5 STEEL (lead screws)
        mat('motor', (0.62, 0.63, 0.65), 0.4, 0.8),                   # 6 MOTOR (28BYJ-48 cans)
        mat('blue plastic', (0.10, 0.22, 0.55), 0.5),                 # 7 BLUE (motor caps)
        mat('circuit board', (0.05, 0.30, 0.12), 0.5),                # 8 PCB
        mat('printed part', (0.75, 0.42, 0.20), 0.6),                 # 9 PRINT (carriage, sled, clamp: sandstone, as GEO-VR's colour)
        mat('white plastic', (0.85, 0.85, 0.84), 0.5)]                # 10 WHITE (button labels, connectors)
PLASTIC, SCREEN, CLEAR, ALU, BASE, STEEL, MOTOR, BLUE, PCB, PRINT, WHITE = range(11)

V, F, FM, FC = [], [], [], []
def h01(*k): return (zlib.crc32(repr(k).encode()) % 10007) / 10006.0
def add(verts, faces, m, tone=1.0):
    o = len(V); V.extend(verts)
    for f in faces: F.append(tuple(i + o for i in f)); FM.append(m); FC.append(tone)
def box(cx, cy, cz, sx, sy, sz, m, rx=0.0, tone=1.0):
    """a box, middle (cx, cy, cz), sizes in metres (x across, y front-back (+y = front), z up), tipped rx about x"""
    R = Matrix.Rotation(rx, 3, 'X')
    vs = [Vector((cx, cy, cz)) + R @ Vector(((i - 0.5) * sx, (j - 0.5) * sy, (k - 0.5) * sz)) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    add(vs, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, tone)
def cyl(cx, cy, cz, r, h, m, axis='z', n=24, r2=None, tone=1.0):
    """a cylinder (or a cone with r2), from (cx, cy, cz) along +axis for h"""
    r2 = r if r2 is None else r2; vs = []
    for e, rr in ((0, r), (h, r2)):
        for i in range(n):
            a = 2 * math.pi * i / n; u, v = rr * math.cos(a), rr * math.sin(a)
            vs.append(Vector((cx, cy, cz)) + (Vector((u, v, e)) if axis == 'z' else Vector((e, u, v)) if axis == 'x' else Vector((u, e, v))))
    fs = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    fs.append(tuple(range(n - 1, -1, -1))); fs.append(tuple(range(n, 2 * n)))
    if axis == 'y': fs = [tuple(reversed(f)) for f in fs]
    add(vs, fs, m, tone)
def wedge(cx, cy, cz, sx, depth, height, m):
    """the DM2's bracket: a right-angle wedge, its square corner at the front; the slope faces up and back (-y)"""
    pts = [(0, 0), (depth, 0), (depth, height)]
    vs = [Vector((cx + (i - 0.5) * sx, cy + p[0], cz + p[1])) for i in (0, 1) for p in pts]
    add(vs, [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], m)

# ---------- the DM2 (sizes in mm, from the photos) ----------
BOX_W, BOX_H, BOX_D, TILT = 120, 89, 17, math.radians(45)   # the screen box: across, up its face, thick; leaning back 45 degrees
STEM_W, STEM_D, STEM_L = 26, 24, 58                          # the stem (handle) below the bracket
RING_R, RING_L, TUBE_R, TUBE_L = 15, 12, 13.5, 30            # the dark lens ring, then the clear tube
LENS_X, LENS_Y = 0.0, 0.0                                    # the lens axis, in the middle of the base
SLIDE_TOP = 34                                               # the top of the glass slide, mm above the base's top
GAP = 4                                                      # from the tube's end to the slide (the focus moves this)
BASE_T = 12
tube_bot = BASE_T + SLIDE_TOP + GAP
ring_bot = tube_bot + TUBE_L; stem_bot = ring_bot + RING_L; stem_top = stem_bot + STEM_L
cyl(LENS_X * MM, LENS_Y * MM, tube_bot * MM, TUBE_R * MM, TUBE_L * MM, CLEAR, n=32)
cyl(LENS_X * MM, LENS_Y * MM, (tube_bot + 1) * MM, 6 * MM, (TUBE_L - 1) * MM, SCREEN, n=16)   # the lens, seen through the tube
cyl(LENS_X * MM, LENS_Y * MM, ring_bot * MM, RING_R * MM, RING_L * MM, PLASTIC, n=32, r2=(STEM_W / 2) * MM)
box(LENS_X * MM, LENS_Y * MM, (stem_bot + STEM_L / 2) * MM, STEM_W * MM, STEM_D * MM, STEM_L * MM, PLASTIC)
# the bracket: a wedge on the stem, its back face upright; the screen box lies on its slope, facing up and back
WD, WH = 56, 56
wedge(LENS_X * MM, (LENS_Y - WD / 2) * MM, stem_top * MM, 34 * MM, WD * MM, WH * MM, PLASTIC)
# the box: its back on the slope, the screen facing the person standing behind the rig (at -y), tipped 45 degrees
c = Vector((0, (LENS_Y - WD / 2 + WD / 2) * MM, (stem_top + WH / 2) * MM))   # the slope's middle
nrm = Vector((0, -math.sin(TILT), math.cos(TILT)))                              # the screen's face points up and back
mid = c + nrm * (BOX_D / 2) * MM
box(mid.x, mid.y, mid.z, BOX_W * MM, BOX_H * MM, BOX_D * MM, PLASTIC, rx=TILT)
face_c = c + nrm * (BOX_D + 0.4) * MM
up = Vector((0, math.cos(TILT), math.sin(TILT)))                                # up the screen's face
def on_face(u, v, du, dv, m, t=0.8):
    p = face_c + up * v * MM + Vector((u * MM, 0, 0)) - nrm * (t / 2) * MM
    box(p.x, p.y, p.z, du * MM, dv * MM, t * MM, m, rx=TILT)
on_face(0, 8, 95, 54, SCREEN)                                                   # the 4.3-inch screen
for i, u in enumerate((-46, -23, 0, 23)): on_face(u, -33, 15, 7, PLASTIC, 1.6)  # OK, left, right, MENU
on_face(46, -33, 9, 9, PLASTIC, 1.6)                                            # power

# ---------- the rig (a suggestion) ----------
BW, BD = 230, 170
box(0, -10 * MM, BASE_T / 2 * MM, BW * MM, BD * MM, BASE_T * MM, BASE, tone=1.0)
# the focus column at the front (+y), with its lead screw, carriage and arm to the stem
COL_Y = 62; COL_H = 230
box(0, COL_Y * MM, (BASE_T + COL_H / 2) * MM, 20 * MM, 20 * MM, COL_H * MM, ALU)
cyl(-20 * MM, COL_Y * MM, (BASE_T + 4) * MM, 4 * MM, (COL_H - 4) * MM, STEEL, n=12)            # the 8 mm lead screw
car_z = stem_bot + 20
box(-8 * MM, (COL_Y - 2) * MM, car_z * MM, 50 * MM, 30 * MM, 40 * MM, PRINT)                   # the carriage
box(0, ((COL_Y - 15 + STEM_D / 2 + 3) / 2) * MM, car_z * MM, 18 * MM, (COL_Y - 15 - STEM_D / 2 - 3) * MM, 14 * MM, PRINT)   # the arm
box(0, 0, car_z * MM, (STEM_W + 10) * MM, (STEM_D + 8) * MM, 22 * MM, PRINT)                   # the clamp round the stem
# the focus motor on top of the column (28BYJ-48: a 28 mm can, 19 mm deep, ears 42 mm apart), shaft down to the screw
mz = BASE_T + COL_H
box(-12 * MM, COL_Y * MM, (mz + 1.5) * MM, 50 * MM, 30 * MM, 3 * MM, PRINT)                    # its plate
cyl(-20 * MM, COL_Y * MM, (mz + 3) * MM, 14 * MM, 19 * MM, MOTOR, n=28)
box(-20 * MM, (COL_Y + 15) * MM, (mz + 12) * MM, 17 * MM, 6 * MM, 15 * MM, BLUE)              # its wire cap
for s in (-1, 1): cyl((-20 + s * 17.5) * MM, COL_Y * MM, (mz + 21) * MM, 3.5 * MM, 1 * MM, MOTOR, n=12)
# the Y stage: two rails along y under the lens, a sled with a slide, a lead screw from the Y motor at the back (-y)
RAIL_Z = BASE_T + 14
for s in (-1, 1):
    cyl(s * 30 * MM, -80 * MM, RAIL_Z * MM, 3 * MM, 130 * MM, STEEL, axis='y', n=12)
    for yy in (-82, 48): box(s * 30 * MM, (yy + 1) * MM, (BASE_T + 9) * MM, 12 * MM, 8 * MM, 18 * MM, PRINT)   # rail ends
cyl(0, -86 * MM, RAIL_Z * MM, 4 * MM, 130 * MM, STEEL, axis='y', n=12)                          # the Y lead screw
box(0, 0, (RAIL_Z + 4) * MM, 84 * MM, 60 * MM, 8 * MM, PRINT)                                   # the sled
box(0, 0, (BASE_T + SLIDE_TOP - 0.5) * MM, 75 * MM, 25 * MM, 1 * MM, CLEAR)                     # a glass slide (75 x 25 mm)
box(0, 0, (BASE_T + SLIDE_TOP - 1.6) * MM, 80 * MM, 40 * MM, 1.2 * MM, PRINT, tone=0.85)        # the slide's tray
cyl(0, -112 * MM, RAIL_Z * MM, 14 * MM, 19 * MM, MOTOR, axis='y', n=28)                         # the Y motor, shaft forward
box(0, -100 * MM, (RAIL_Z) * MM, 50 * MM, 4 * MM, 34 * MM, PRINT)                               # its mount
box(0, -118 * MM, (RAIL_Z + 14) * MM, 17 * MM, 12 * MM, 6 * MM, BLUE)
# the Raspberry Pi 4 (85 x 56 mm) and two ULN2003 boards (35 x 32 mm) on the base, to the right
box(78 * MM, -40 * MM, (BASE_T + 1.5) * MM, 56 * MM, 85 * MM, 1.6 * MM, PCB)
box(78 * MM, -70 * MM, (BASE_T + 9) * MM, 16 * MM, 21 * MM, 13 * MM, ALU)                      # its USB and network ports end
box(78 * MM, -33 * MM, (BASE_T + 4) * MM, 15 * MM, 15 * MM, 2.5 * MM, ALU, tone=0.6)           # its chip
for k, yy in enumerate((30, 66)):
    box(-82 * MM, yy * MM - 50 * MM, (BASE_T + 1.5) * MM, 35 * MM, 32 * MM, 1.6 * MM, PCB, tone=0.9)
    box(-82 * MM, yy * MM - 50 * MM, (BASE_T + 4) * MM, 10 * MM, 20 * MM, 4 * MM, SCREEN)      # its chip
    box(-82 * MM, (yy - 64) * MM, (BASE_T + 5) * MM, 12 * MM, 5 * MM, 6 * MM, WHITE)           # its motor socket

# ---------- one mesh, colours, the standard's frame ----------
me = bpy.data.meshes.new('dm2-rig'); me.from_pydata([tuple(v) for v in V], [], F); me.update()
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); me.update()
for m in MATS: me.materials.append(m)
for p, m in zip(me.polygons, FM): p.material_index = m
ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
for p, t in zip(me.polygons, FC):
    for li in p.loop_indices:
        g = t * (0.96 + 0.04 * h01(p.index)); ca.data[li].color = (g, g, g, 1)
rig = bpy.data.objects.new('DM2 microscope rig', me); scn.collection.objects.link(rig)
for p in me.polygons: p.use_smooth = False
vs = [v.co for v in me.vertices]; lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
mid = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)); me.transform(Matrix.Translation(-mid)); me.update()
size = hi - lo; tris = sum(len(p.vertices) - 2 for p in me.polygons)
print('DM2 rig size (m): across %.3f, front-back %.3f, tall %.3f; triangles %d' % (size.x, size.y, size.z, tris))

def stamp(path, size):
    import json, struct
    b = open(path, 'rb').read(); jl = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
    j['asset']['extras'] = {'geovr': {'standard': 'geo-vr-mesh', 'v': 1, 'kind': 'model', 'what': 'a model made by hand or from code (Blender), at true size',
        'units': 'm', 'up': '+y', 'north': '-z', 'east': '+x', 'origin': 'middle of the model at x = z = 0, its lowest point at y = 0', 'made': '2026-12-15',
        'name': 'DM2 digital microscope on a suggested focus-and-Y rig (Raspberry Pi 4, two 28BYJ-48 motors); no markings',
        'size': [round(size.x, 3), round(size.y, 3), round(size.z, 3)],
        'source': {'id': 'microscope-model', 'from': 'GEO-VR, scripts/blender/dm2-rig.py: the DM2 from two photos (its 4.3-inch screen as the scale); motors, boards and Pi at their published sizes; the rig is a suggestion',
                   'accuracy': 'The DM2 within about 5 mm until measured; the motors, driver boards and Pi within about 1 mm; the rig parts are a suggested design, not a measured build'},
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
    floor = bpy.data.objects.new('desk', bpy.data.meshes.new('desk')); scn.collection.objects.link(floor)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=2); bm.to_mesh(floor.data); bm.free()
    floor.data.materials.append(mat('desk', (0.42, 0.33, 0.24), 0.55))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.0; sun.data.angle = math.radians(8)
    sun.rotation_euler = (math.radians(40), math.radians(10), math.radians(30)); scn.collection.objects.link(sun)
    w = bpy.data.worlds.new('room'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.57, 0.6, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6; scn.world = w
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 48; scn.cycles.device = 'CPU'; scn.render.resolution_x, scn.render.resolution_y = 1280, 720
    try: scn.cycles.use_denoising = True
    except Exception: pass
    try: scn.view_settings.view_transform = 'AgX'
    except Exception: pass
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam; cam.data.lens = 50
    def shot(name, at, look=(0, 0, 0.12)):
        cam.location = at; d = Vector(look) - Vector(at); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(PICS, name); bpy.ops.render.render(write_still=True); print('picture', scn.render.filepath)
    shot('dm2-rig-front-quarter.png', (0.42, 0.48, 0.36))
    shot('dm2-rig-side.png', (0.75, 0.0, 0.15))
    shot('dm2-rig-back.png', (0.05, -0.75, 0.35))
    shot('dm2-rig-rear-quarter.png', (-0.45, -0.45, 0.38))
