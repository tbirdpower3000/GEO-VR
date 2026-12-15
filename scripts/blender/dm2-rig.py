# A model of Brian's microscope rig, built in Blender from code (no hand modelling), and saved as a .glb to GEO-VR's
# mesh standard (docs/MESHES.md: metres, y up, front to -z, middle at x = z = 0, lowest point at y = 0).
# Brian, 15 Dec 2026: his Raspberry Pi microscope build, a handheld "DM2" Digital Microscope with motors on its focus and
# on a Y stage ("theres only the focus and y", "use the model for refrence"). It is a reference for building it and for
# the Microscope view (docs/PI-MICROSCOPE.md), not a factory drawing:
# - The DM2 itself: the 4.3-inch screen box on its tilted wedge bracket, the short stem below it, the dark lens ring and
#   the clear lens tube. Sizes worked out from two photos (the 4.3-inch screen's own 95 x 54 mm picture area as the
#   scale), so they may be a few millimetres off until measured. No markings.
# - The rig is Brian's own, as VR Portal shows it ("Microscope, assembled (approx.)", Brian: "use the model from the VR
#   portal"): the forked foot, two 343 mm columns, the bridge with the rail post, two supports and the forked crown on
#   top; the bought linear rail with the rail block on it, and the 209 mm arm reaching forward from the block, the DM2 in
#   the square hole at its tip. The block riding up and down the rail is the focus. Those parts are read from VR Portal's
#   own print files (models/robotic-microscope-assembled/*.stl), placed as VR Portal places them; VR Portal calls the
#   assembly approximate, so this is too. The DM2 here replaces VR Portal's box stand-in.
# Run headless (Blender 4.2 or later, or the bpy package for Python):
#   blender -b -P scripts/blender/dm2-rig.py -- assets/models/dm2-rig.glb [pictures-folder]
#   python3 scripts/blender/dm2-rig.py assets/models/dm2-rig.glb [pictures-folder]      (with "pip install bpy")
# The print files are fetched from VR Portal once, into assets/models/.vr-portal-microscope/ (not kept in git).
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
        mat('clear tube', (0.80, 0.84, 0.86), 0.05, 0.0, 0.35),       # 2 CLEAR (the lens tube)
        mat('aluminium', (0.72, 0.73, 0.75), 0.35, 0.9),              # 3 ALU (the bought rail and its block)
        mat('blue print', (0.115, 0.212, 0.366), 0.6),                # 4 BLUEP (foot, bridge, crown: as VR Portal colours them)
        mat('grey tube', (0.254, 0.287, 0.337), 0.5),                 # 5 GREY (columns, supports)
        mat('orange print', (0.539, 0.162, 0.042), 0.6)]              # 6 ORANGE (rail block and arm)
PLASTIC, SCREEN, CLEAR, ALU, BLUEP, GREY, ORANGE = range(7)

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
WD, WH = 56, 56                                              # the wedge bracket: front to back, tall
# where it sits: its stem down through the square hole at the tip of the rig's arm, the bracket resting on the arm
# (VR Portal's model: the hole's middle 211.5 mm in front of the columns, the arm's top 135 mm above the desk)
LENS_FWD, ARM_TOP = 211.5, 135.0

def dm2():
    """the DM2, its lens axis at x = y = 0, the bracket's foot at z = 0, its screen facing the back (-y), as drawn first"""
    stem_top = 0.0; stem_bot = -STEM_L; ring_bot = stem_bot - RING_L; tube_bot = ring_bot - TUBE_L
    cyl(0, 0, tube_bot * MM, TUBE_R * MM, TUBE_L * MM, CLEAR, n=32)
    cyl(0, 0, (tube_bot + 1) * MM, 6 * MM, (TUBE_L - 1) * MM, SCREEN, n=16)   # the lens, seen through the tube
    cyl(0, 0, ring_bot * MM, RING_R * MM, RING_L * MM, PLASTIC, n=32, r2=(STEM_W / 2) * MM)
    box(0, 0, (stem_bot + STEM_L / 2) * MM, STEM_W * MM, STEM_D * MM, STEM_L * MM, PLASTIC)
    wedge(0, (-WD / 2) * MM, stem_top * MM, 34 * MM, WD * MM, WH * MM, PLASTIC)
    c = Vector((0, 0, (stem_top + WH / 2) * MM))                                 # the slope's middle
    nrm = Vector((0, -math.sin(TILT), math.cos(TILT)))                          # the screen's face points up and back
    mid = c + nrm * (BOX_D / 2) * MM
    box(mid.x, mid.y, mid.z, BOX_W * MM, BOX_H * MM, BOX_D * MM, PLASTIC, rx=TILT)
    face_c = c + nrm * (BOX_D + 0.4) * MM
    up = Vector((0, math.cos(TILT), math.sin(TILT)))                            # up the screen's face
    def on_face(u, v, du, dv, m, t=0.8):
        p = face_c + up * v * MM + Vector((u * MM, 0, 0)) - nrm * (t / 2) * MM
        box(p.x, p.y, p.z, du * MM, dv * MM, t * MM, m, rx=TILT)
    on_face(0, 8, 95, 54, SCREEN)                                               # the 4.3-inch screen
    for u in (-46, -23, 0, 23): on_face(u, -33, 15, 7, PLASTIC, 1.6)           # OK, left, right, MENU
    on_face(46, -33, 9, 9, PLASTIC, 1.6)                                        # power
n0 = len(V); dm2()
# turned to face the front (+y), where the person at the rig stands, and set in the arm's hole
for k in range(n0, len(V)): v = V[k]; V[k] = Vector((-v.x, -v.y + LENS_FWD * MM, v.z + ARM_TOP * MM))

# ---------- the rig: Brian's own printed parts, from VR Portal's "Microscope, assembled (approx.)" ----------
# The print files (.stl, in mm) are read from VR Portal's models/robotic-microscope-assembled/ (fetched once into a
# folder beside this script's output if they are not there). Their frame: x across, y front to back (front -y), z up.
VRP = 'https://raw.githubusercontent.com/tbirdpower3000/VR-Portal/main/models/robotic-microscope-assembled/'
RIG = [('base', BLUEP), ('column-left', GREY), ('column-right', GREY), ('bridge', BLUEP), ('support-left', GREY),
       ('support-right', GREY), ('crown', BLUEP), ('carriage', ORANGE), ('arm', ORANGE)]
def stl(name, m):
    import struct, urllib.request
    d = os.path.join(os.path.dirname(OUT), '.vr-portal-microscope'); os.makedirs(d, exist_ok=True); f = os.path.join(d, name + '.stl')
    if not os.path.exists(f): urllib.request.urlretrieve(VRP + name + '.stl', f)
    b = open(f, 'rb').read(); n = struct.unpack_from('<I', b, 80)[0]
    if 84 + n * 50 != len(b): raise SystemExit(name + '.stl is not a binary STL')
    vs, fs, seen = [], [], {}   # an STL repeats each corner for every triangle on it: each corner is kept once
    for t in range(n):
        q = struct.unpack_from('<9f', b, 84 + t * 50 + 12); f = []
        for k in range(3):
            key = (round(q[3 * k], 3), round(q[3 * k + 1], 3), round(q[3 * k + 2], 3))
            if key not in seen: seen[key] = len(vs); vs.append(Vector((key[0] * MM, -key[1] * MM, key[2] * MM)))
            f.append(seen[key])
        if len(set(f)) == 3: fs.append(tuple(f))
    add(vs, fs, m)
for name, m in RIG: stl(name, m)
# the bought linear rail and its sliding block: stand-in boxes, as VR Portal draws them
box(0, 11.5 * MM, 211.5 * MM, 12 * MM, 8 * MM, 343 * MM, ALU)
box(0, 19.5 * MM, 112.5 * MM, 27 * MM, 12 * MM, 40 * MM, ALU, tone=0.8)

# ---------- one mesh, colours, the standard's frame ----------
me = bpy.data.meshes.new('dm2-rig'); me.from_pydata([tuple(v) for v in V], [], F); me.update()
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); me.update()
for m in MATS: me.materials.append(m)
for p, m in zip(me.polygons, FM): p.material_index = m
ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
for p, t in zip(me.polygons, FC):
    for li in p.loop_indices:
        ca.data[li].color = (t, t, t, 1)
rig = bpy.data.objects.new('DM2 microscope rig', me); scn.collection.objects.link(rig)
me.set_sharp_from_angle(angle=math.radians(35))   # round parts shade smooth and share their corners: a smaller file
vs = [v.co for v in me.vertices]; lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
mid = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)); me.transform(Matrix.Translation(-mid)); me.update()
size = hi - lo; tris = sum(len(p.vertices) - 2 for p in me.polygons)
print('DM2 rig size (m): across %.3f, front-back %.3f, tall %.3f; triangles %d' % (size.x, size.y, size.z, tris))

def stamp(path, size):
    import json, struct
    b = open(path, 'rb').read(); jl = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
    j['asset']['extras'] = {'geovr': {'standard': 'geo-vr-mesh', 'v': 1, 'kind': 'model', 'what': 'a model made by hand or from code (Blender), at true size',
        'units': 'm', 'up': '+y', 'north': '-z', 'east': '+x', 'origin': 'middle of the model at x = z = 0, its lowest point at y = 0', 'made': '2026-12-15',
        'name': 'DM2 digital microscope on Brian\'s printed microscope stand (two columns, rail block and arm; from VR Portal); no markings',
        'size': [round(size.x, 3), round(size.y, 3), round(size.z, 3)],
        'source': {'id': 'microscope-model', 'from': 'GEO-VR, scripts/blender/dm2-rig.py: the DM2 from two photos (its 4.3-inch screen as the scale); the stand from VR Portal\'s print files and placing (models/robotic-microscope-assembled)',
                   'accuracy': 'The DM2 within about 5 mm until measured; the printed parts as their print files; how they sit together is approximate, as in VR Portal'},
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
    def shot(name, at, look=(0, 0, 0.22)):
        cam.location = at; d = Vector(look) - Vector(at); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(PICS, name); bpy.ops.render.render(write_still=True); print('picture', scn.render.filepath)
    shot('dm2-rig-front-quarter.png', (0.75, 0.85, 0.55))
    shot('dm2-rig-side.png', (1.3, 0.0, 0.3))
    shot('dm2-rig-front.png', (0.05, 1.3, 0.45))
    shot('dm2-rig-rear-quarter.png', (-0.8, -0.8, 0.6))
    shot('dm2-rig-dm2-close.png', (0.25, 0.42, 0.26), (0, 0.09, 0.13))
