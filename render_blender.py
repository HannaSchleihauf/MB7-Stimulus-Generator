"""
Step 2 of the Fribble pipeline: build each object in Blender and render it.

Run headless (no Blender window):

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        -P render_blender.py -- specs/pool.json output/pool [--only S001 C001] [--workers-split 0/1]

For every object and every view, three RGBA layers are written to <out>/raw:

    <id>_<view>_base.png       the object without eyes  (= non-social image)
    <id>_<view>_eyes.png       only the two eyes in face configuration; body and
                               parts act as an invisible occluder (holdout)
    <id>_<view>_scrambled.png  the same two eye elements in a non-face placement

postprocess.py composites these, so social and non-social images are
identical outside the eyes by construction.
"""
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

# ---------------------------------------------------------------- settings --
W, H = 800, 600
BASE_YAW = 22.0                     # degrees; object turned to show a 3/4 view
VIEWS = [("a_original", 0.0), ("b_left30", -30.0), ("c_right30", 30.0)]
CAM_ELEVATION = 12.0                # degrees
FRAME_WIDTH = 6.0                   # world units visible horizontally (fixed => same scale for all objects)
BODY_SIZE = 2.0                     # largest body dimension (width or height) before area scaling
TARGET_AREA = 0.13                  # fraction of the image covered by the object (mean over views); None = no size normalisation
SAMPLES = 64
AMBIENT = 0.30                      # world light
KEY_DIR = (-0.55, -0.75, 0.75)      # direction *towards* the key light (upper-left-front)
FILL_DIR = (0.8, -0.5, 0.1)


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_lin(h):
    h = h.lstrip("#")
    return tuple(srgb_to_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


# ------------------------------------------------------------------ scene --
def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    try:
        sc.eevee.taa_render_samples = SAMPLES
    except AttributeError:
        pass
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0

    world = bpy.data.worlds.new("World")
    sc.world = world
    try:
        world.use_nodes = True
    except AttributeError:
        pass
    nt = world.node_tree
    bg = nt.nodes.get("Background") or nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.get("World Output") or nt.nodes.new("ShaderNodeOutputWorld")
    if not bg.outputs[0].links:
        nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[0].default_value = (AMBIENT, AMBIENT, AMBIENT, 1)
    bg.inputs[1].default_value = 1.0

    def sun(name, direction, energy):
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy = energy
        ld.angle = math.radians(8)
        ob = bpy.data.objects.new(name, ld)
        sc.collection.objects.link(ob)
        ob.rotation_euler = (-Vector(direction)).normalized().to_track_quat("-Z", "Y").to_euler()
        return ob

    sun("Key", KEY_DIR, 3.2)
    sun("Fill", FILL_DIR, 0.9)

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 85
    cam_d.sensor_width = 36
    cam_d.sensor_fit = "HORIZONTAL"
    cam = bpy.data.objects.new("Cam", cam_d)
    sc.collection.objects.link(cam)
    half_fov = math.atan(18 / 85)
    dist = (FRAME_WIDTH / 2) / math.tan(half_fov)
    e = math.radians(CAM_ELEVATION)
    cam.location = (0, -dist * math.cos(e), dist * math.sin(e))
    cam.rotation_euler = (-cam.location).normalized().to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    return sc


MATS = {}


def material(name, rgba, rough=0.45, spec=0.35):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except AttributeError:
        pass
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = rgba
    b.inputs["Roughness"].default_value = rough
    for key in ("Specular IOR Level", "Specular"):
        if key in b.inputs:
            b.inputs[key].default_value = spec
            break
    MATS[name] = m
    return m


# --------------------------------------------------------------- geometry --
def to_object(name, parts, mat, sharp_deg=35, parent=None):
    """parts: list of (verts, faces). Creates one mesh object."""
    verts, faces = [], []
    for v, f in parts:
        off = len(verts)
        verts.extend([tuple(p) for p in v])
        faces.extend([tuple(i + off for i in face) for face in f])
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(sharp_deg))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat)
    if parent:
        ob.parent = parent
    return ob


def lathe(profile, segs, rot=0.0):
    """Revolve [(r, z), ...] around the z axis."""
    verts, rings = [], []
    for r, z in profile:
        if r < 1e-6:
            rings.append([len(verts)])
            verts.append((0, 0, z))
        else:
            ring = []
            for i in range(segs):
                a = 2 * math.pi * i / segs + rot
                ring.append(len(verts))
                verts.append((r * math.cos(a), r * math.sin(a), z))
            rings.append(ring)
    faces = []
    for r0, r1 in zip(rings, rings[1:]):
        if len(r0) == 1 and len(r1) == 1:
            continue
        if len(r0) == 1:
            faces += [(r0[0], r1[i], r1[(i + 1) % segs]) for i in range(segs)]
        elif len(r1) == 1:
            faces += [(r0[i], r0[(i + 1) % segs], r1[0]) for i in range(segs)]
        else:
            faces += [(r0[i], r0[(i + 1) % segs], r1[(i + 1) % segs], r1[i]) for i in range(segs)]
    if len(rings[0]) > 1:
        faces.append(tuple(reversed(rings[0])))
    if len(rings[-1]) > 1:
        faces.append(tuple(rings[-1]))
    return verts, faces


def prism(outline, depth):
    """Extrude an outline [(x, z), ...] in the front plane along y."""
    n = len(outline)
    verts = [(x, -depth / 2, z) for x, z in outline] + [(x, depth / 2, z) for x, z in outline]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return verts, faces


def tube(points, radii, sides=12, caps=True):
    """Tube along a polyline with parallel-transport frames."""
    pts = [Vector(p) for p in points]
    if not isinstance(radii, (list, tuple)):
        radii = [radii] * len(pts)
    tangents = []
    for i in range(len(pts)):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
        tangents.append((b - a).normalized())
    ref = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.9 else Vector((1, 0, 0))
    u = tangents[0].cross(ref).normalized()
    verts, faces = [], []
    for i, (p, t) in enumerate(zip(pts, tangents)):
        if i:
            u = (u - t * u.dot(t)).normalized()
        v = t.cross(u)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(p + radii[i] * (math.cos(a) * u + math.sin(a) * v))
    for i in range(len(pts) - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    if caps:
        for i, flip in ((0, True), (len(pts) - 1, False)):
            if radii[i] > 1e-5:
                ring = list(range(i * sides, (i + 1) * sides))
                faces.append(tuple(reversed(ring)) if flip else tuple(ring))
    return verts, faces


def ellipsoid(center, radii, segs=20, rings=12):
    prof = [(math.sin(math.pi * j / rings), -math.cos(math.pi * j / rings)) for j in range(rings + 1)]
    prof[0] = (0, -1)
    prof[-1] = (0, 1)
    v, f = lathe(prof, segs)
    c = Vector(center)
    return [Vector((x * radii[0], y * radii[1], z * radii[2])) + c for x, y, z in v], f


def icosphere(subdiv=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    v = [tuple(x.co) for x in bm.verts]
    f = [tuple(x.index for x in face.verts) for face in bm.faces]
    bm.free()
    return v, f


def arc_points(length, bend, n=12):
    """Points from origin up +z, curving in the x direction (bend in -1..1)."""
    if abs(bend) < 1e-3:
        return [(0, 0, length * t / (n - 1)) for t in range(n)]
    ang = bend * math.pi / 2          # total turning angle
    R = length / abs(ang)
    s = 1 if bend > 0 else -1
    pts = []
    for i in range(n):
        th = abs(ang) * i / (n - 1)
        pts.append((s * R * (1 - math.cos(th)), 0, R * math.sin(th)))
    return pts


# ------------------------------------------------------------------ bodies --
def body_geometry(shape):
    """Return (parts, sharp_angle, bevel). Sizes are normalised afterwards."""
    if shape == "box":
        return [prism([(-0.8, -1), (0.8, -1), (0.8, 1), (-0.8, 1)], 1.2)], 35, 0.06
    if shape == "pentaprism":
        return [prism([(-0.8, -1), (0.8, -1), (0.8, 0.35), (0, 1), (-0.8, 0.35)], 1.1)], 35, 0.05
    if shape == "wedge":
        return [prism([(-1, -0.8), (1, -0.8), (0.15, 1)], 1.2)], 35, 0.05
    if shape == "hexprism":
        return [lathe([(0, -1), (0.75, -1), (0.75, 1), (0, 1)], 6, rot=math.pi / 2)], 35, 0.04
    if shape == "pyramid":
        return [lathe([(0, -0.9), (1.05, -0.9), (0, 1.1)], 4, rot=math.pi / 4)], 35, 0.03
    if shape == "icosphere":
        return [icosphere(1)], 5, 0.0
    if shape == "egg":
        prof = [(0, -1)] + [(0.72 * math.sin(math.pi * j / 16) * (1 - 0.18 * math.cos(math.pi * j / 16)),
                             -math.cos(math.pi * j / 16)) for j in range(1, 16)] + [(0, 1)]
        return [lathe(prof, 32)], 60, 0.0
    if shape == "cylinder":
        return [lathe([(0, -1), (0.75, -1), (0.75, 1), (0, 1)], 32)], 35, 0.05
    if shape == "cone_trunc":
        return [lathe([(0, -1), (0.95, -1), (0.45, 1), (0, 1)], 24)], 35, 0.05
    if shape == "pear":
        prof = [(0, -1), (0.55, -0.98), (0.82, -0.75), (0.85, -0.4), (0.7, -0.05),
                (0.48, 0.3), (0.40, 0.6), (0.35, 0.85), (0.22, 1.0), (0, 1.02)]
        return [lathe(prof, 32)], 60, 0.0
    if shape == "dome":
        prof = [(0, -0.6), (1.0, -0.6), (1.0, -0.35)] + \
               [(math.cos(a), -0.35 + 1.35 * math.sin(a)) for a in [math.pi / 2 * j / 10 for j in range(1, 10)]] + [(0, 1.0)]
        return [lathe(prof, 32)], 50, 0.0
    if shape == "torus":
        R, r, v, f = 0.8, 0.42, [], []
        nu, nv = 32, 16
        for i in range(nu):
            a = 2 * math.pi * i / nu
            for j in range(nv):
                b = 2 * math.pi * j / nv
                v.append(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * 1.25 * math.sin(b)))
        for i in range(nu):
            for j in range(nv):
                a, b = i * nv + j, i * nv + (j + 1) % nv
                c, d = ((i + 1) % nu) * nv + (j + 1) % nv, ((i + 1) % nu) * nv + j
                f.append((a, d, c, b))
        return [(v, f)], 60, 0.0
    if shape == "bean":
        R, rad = 1.0, 0.42
        cen = [(R * math.cos(a), 0, R * math.sin(a) * 0.9) for a in
               [math.radians(200 + 140 * t / 15) for t in range(16)]]
        # rounded ends: extend centre line and shrink radius
        c0, c1 = Vector(cen[0]), Vector(cen[1])
        e0, e1 = Vector(cen[-1]), Vector(cen[-2])
        d0, d1 = (c0 - c1).normalized(), (e0 - e1).normalized()
        start = [c0 + d0 * rad * math.sin(a) for a in (math.pi / 2, math.pi / 3, math.pi / 6)]
        end = [e0 + d1 * rad * math.sin(a) for a in (math.pi / 6, math.pi / 3, math.pi / 2)]
        rs = [rad * math.cos(a) for a in (math.pi / 2 * 0.98, math.pi / 3, math.pi / 6)]
        pts = start + cen + end
        radii = rs + [rad] * len(cen) + rs[::-1]
        v, f = tube(pts, radii, sides=20)
        v = [Vector((x, y, -z)) for x, y, z in v]   # arch upwards
        return [(v, f)], 60, 0.0
    raise ValueError(shape)


# ------------------------------------------------------------------- parts --
def part_geometry(p):
    """Part in local coordinates: attached at origin, growing along +z,
    curving in the local x direction."""
    L = 1.0 * p["length"]
    r = p["thickness"]
    bend = p["bend"]
    t = p["type"]
    g = []
    if t == "horn":
        pts = arc_points(L * 1.1, bend * 0.8, 14)
        g.append(tube(pts, [2.0 * r * (1 - 0.92 * i / 13) for i in range(14)], 14))
    elif t == "peg":
        g.append(tube([(0, 0, -0.1), (0, 0, 0.6 * L)], 1.1 * r, 14))
        g.append(tube([(0, 0, 0.55 * L), (0, 0, 0.9 * L)], 2.0 * r, 14))
    elif t == "knob":
        g.append(tube([(0, 0, -0.1), (0, 0, 0.55 * L)], r, 12))
        g.append(ellipsoid((0, 0, 0.55 * L + 2.2 * r), (2.6 * r, 2.6 * r, 2.6 * r)))
    elif t == "fork":
        g.append(tube([(0, 0, -0.1), (0, 0, 0.45 * L)], r, 10))
        for s in (-1, 1):
            g.append(tube([(0, 0, 0.42 * L), (s * 0.18 * L, 0, 0.7 * L), (s * 0.24 * L, 0, L)], 0.85 * r, 10))
    elif t == "loop":
        g.append(tube([(0, 0, -0.1), (0, 0, 0.3 * L)], r, 10))
        R = 0.3 * L
        g.append(tube([(R * math.sin(a), 0, 0.3 * L + R - R * math.cos(a))
                       for a in [2 * math.pi * i / 24 for i in range(25)]], 0.85 * r, 10, caps=False))
    elif t == "spiral":
        R, turns, n = 0.17 * L, 2.0, 40
        g.append(tube([(R * math.cos(2 * math.pi * turns * i / n) - R, R * math.sin(2 * math.pi * turns * i / n),
                        L * i / n) for i in range(n + 1)], 0.8 * r, 10))
    elif t == "zigzag":
        s = 1 if bend > 0 else -1
        g.append(tube([(0, 0, -0.1), (0, 0, 0.3 * L), (s * 0.25 * L, 0, 0.3 * L), (s * 0.25 * L, 0, 0.65 * L),
                       (0, 0, 0.65 * L), (0, 0, L)], 1.1 * r, 4))
    elif t == "hook":
        s = 1 if bend > 0 else -1
        R = 0.22 * L
        pts = [(0, 0, -0.1), (0, 0, 0.6 * L)] + [(s * (R - R * math.cos(a)), 0, 0.6 * L + R * math.sin(a))
                                                 for a in [math.pi * 1.2 * i / 14 for i in range(1, 15)]]
        g.append(tube(pts, r, 12))
    elif t == "spike":
        g.append(lathe([(0, -0.1), (2.8 * r, -0.1), (2.8 * r, 0.0), (0, 0.9 * L)], 16))
    elif t == "fin":
        th = 0.6 * r
        out = [(-0.3 * L, -0.05), (0.3 * L, -0.05), (0.08 * L + bend * 0.15 * L, 0.95 * L)]
        v, f = prism(out, th)
        g.append((v, f))
    elif t == "paddle":
        g.append(tube([(0, 0, -0.1), (0, 0, 0.4 * L)], r, 10))
        g.append(prism([(-0.22 * L, 0.38 * L), (0.22 * L, 0.38 * L), (0.22 * L, L), (-0.22 * L, L)], 0.9 * r))
    elif t == "cluster":
        g.append(tube([(0, 0, -0.1), (0, 0, 0.45 * L)], r, 10))
        rr = 1.9 * r
        for k in range(6):
            a = 2 * math.pi * k / 6
            g.append(ellipsoid((1.6 * rr * math.cos(a) * 0.8, 1.6 * rr * math.sin(a) * 0.8,
                                0.45 * L + rr + 0.6 * rr * (k % 2)), (rr, rr, rr), 14, 8))
        g.append(ellipsoid((0, 0, 0.45 * L + 2.3 * rr), (rr, rr, rr), 14, 8))
    elif t == "disc":
        g.append(tube([(0, 0, -0.1), (0, 0, 0.55 * L)], r, 10))
        g.append(ellipsoid((0, 0, 0.6 * L), (0.32 * L, 0.32 * L, 0.09 * L), 28, 10))
    else:
        raise ValueError(t)
    return g


def oriented(geom, origin, direction, twist_deg):
    """Map local (+z = direction, +x = in-image-plane bend axis) to world."""
    z = Vector(direction).normalized()
    x = z.cross(Vector((0, 1, 0)))
    if x.length < 1e-4:
        x = Vector((1, 0, 0))
    x.normalize()
    x = (Matrix.Rotation(math.radians(twist_deg), 3, z) @ x).normalized()
    y = z.cross(x)
    M = Matrix((x, y, z)).transposed()
    o = Vector(origin)
    return [([o + M @ Vector(p) for p in v], f) for v, f in geom]


# ----------------------------------------------------------------- build --
def ray(sc, origin, direction):
    dg = bpy.context.evaluated_depsgraph_get()
    hit, loc, nrm, _, ob, _ = sc.ray_cast(dg, Vector(origin), Vector(direction).normalized())
    return (loc, nrm, ob.name) if hit else (None, None, None)


def place_on_body(sc, d):
    """Cast a ray from outside the body towards it along -d; fall back to
    slightly offset targets (e.g. the torus hole)."""
    d = Vector(d).normalized()
    for off in [(0, 0, 0), (0.25, 0, 0), (-0.25, 0, 0), (0, 0, 0.3), (0, 0, -0.3), (0.5, 0, 0), (-0.5, 0, 0)]:
        loc, nrm, _ = ray(sc, Vector(off) + d * 20, -d)
        if loc is not None:
            return loc, nrm
    raise RuntimeError("no attachment surface for direction %s" % (tuple(d),))


def front_point(sc, fx, fz, bmin, bmax):
    """Visible point on the body's front surface at fraction fx of width
    (from the centre) and fz of height. Searches outwards if that spot is
    empty, faces away, or is hidden behind a part."""
    cx = (bmin.x + bmax.x) / 2
    x = cx + fx * (bmax.x - bmin.x)
    z = bmin.z + fz * (bmax.z - bmin.z)
    grid = [(i * 0.04, j * 0.04) for i in range(-10, 11) for j in range(-10, 11)]
    grid.sort(key=lambda g: (g[0] ** 2 + g[1] ** 2, -g[1]))
    for dx, dz in grid:
        loc, nrm, name = ray(sc, (x + dx * (bmax.x - bmin.x), -20, z + dz * (bmax.z - bmin.z)), (0, 1, 0))
        if loc is not None and name == "body" and nrm.y < -0.35:
            return loc, nrm
    return None, None


def add_eye(name, loc, nrm, radius, parent):
    d = (nrm.normalized() * 0.6 + Vector((0, -1, 0)) * 0.4).normalized()
    white = oriented([ellipsoid((0, 0, 0), (radius, radius * 1.15, radius * 0.55), 24, 14)], loc, d, 0)
    pupil = oriented([ellipsoid((0, 0, radius * 0.42), (radius * 0.48, radius * 0.55, radius * 0.25), 20, 12)], loc, d, 0)
    w = to_object(name + "_white", white, material("eye_white", (0.80, 0.80, 0.80, 1), 0.35, 0.4), 80, parent)
    p = to_object(name + "_pupil", pupil, material("eye_pupil", (0.01, 0.01, 0.012, 1), 0.3, 0.5), 80, parent)
    return [w, p]


def silhouette_area(sc, root):
    """Mean fraction of the image covered by the object over all views
    (quick low-resolution render; eyes are not built yet)."""
    r = sc.render
    keep = (r.resolution_x, r.resolution_y, r.filepath)
    try:
        samples = sc.eevee.taa_render_samples
        sc.eevee.taa_render_samples = 1
    except AttributeError:
        samples = None
    r.resolution_x, r.resolution_y = W // 4, H // 4
    tmp = Path(bpy.app.tempdir or "/tmp") / "fribble_area.png"
    areas = []
    for _, off in VIEWS:
        root.rotation_euler = (0, 0, math.radians(BASE_YAW + off))
        r.filepath = str(tmp)
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(str(tmp), check_existing=False)
        px = img.pixels[:]
        areas.append(sum(1 for a in px[3::4] if a > 0.5) / (len(px) // 4))
        bpy.data.images.remove(img)
    r.resolution_x, r.resolution_y, r.filepath = keep
    if samples is not None:
        sc.eevee.taa_render_samples = samples
    root.rotation_euler = (0, 0, 0)
    return sum(areas) / len(areas)


def bounds(objs):
    allv = []
    for ob in objs:
        allv += [ob.matrix_world @ v.co for v in ob.data.vertices]
    mn = Vector([min(v[i] for v in allv) for i in range(3)])
    mx = Vector([max(v[i] for v in allv) for i in range(3)])
    return mn, mx


def build(sc, obj, palette, target_area):
    for ob in list(bpy.data.objects):
        if ob.type in ("MESH", "EMPTY"):
            bpy.data.objects.remove(ob, do_unlink=True)
    root = bpy.data.objects.new("root", None)
    sc.collection.objects.link(root)

    # 1. body, normalised: largest of width/height = BODY_SIZE, then aspect + depth jitter
    b = obj["body"]
    geom, sharp, bevel = body_geometry(b["shape"])
    body = to_object("body", geom, material("c_" + b["color"], hex_to_lin(palette[b["color"]])), sharp)
    mn, mx = bounds([body])
    s = BODY_SIZE / max(mx.x - mn.x, mx.z - mn.z)
    body.data.transform(Matrix.Diagonal((s * b["sx"], s * b["depth"], s * b["sz"], 1)) @ Matrix.Translation(-(mn + mx) / 2))
    if bevel:
        mod = body.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
    bpy.context.view_layer.update()

    # 2. parts: all attachment points are found on the bare body first
    anchors = []
    for p in obj["parts"]:
        d = Vector(SLOTS[p["slot"]]).normalized()
        anchors.append((d,) + place_on_body(sc, d))
    parts = []
    for i, (p, (d, loc, nrm)) in enumerate(zip(obj["parts"], anchors)):
        direction = (d * 0.65 + nrm * 0.35).normalized()
        g = oriented(part_geometry(p), loc - direction * 0.06, direction, p["twist"])
        parts.append(to_object("part%d" % i, g, material("c_" + p["color"], hex_to_lin(palette[p["color"]])), 40, root))
    body.parent = root
    solid = [body] + parts

    # 3. centre the whole object on the turntable axis, then scale it to the
    #    target silhouette area (same apparent size for every object)
    bpy.context.view_layer.update()
    mn, mx = bounds(solid)
    for ob in solid:
        ob.data.transform(Matrix.Translation(-(mn + mx) / 2))
    scale = 1.0
    if target_area:
        bpy.context.view_layer.update()
        scale = math.sqrt(target_area / silhouette_area(sc, root))
        for ob in solid:
            ob.data.transform(Matrix.Scale(scale, 4))
        if bevel:
            body.modifiers["bevel"].width = bevel * scale
    bpy.context.view_layer.update()

    # 4. eyes: fixed size in world units (identical for all objects)
    mn, mx = bounds([body])
    e = obj["eyes"]
    w = mx.x - mn.x
    face = [front_point(sc, sx * e["spacing"] / w, e["height_frac"], mn, mx) for sx in (-1, 1)]
    if all(p[0] is not None for p in face) and abs(face[0][0].z - face[1][0].z) > 0.02:
        fz = (min(face[0][0].z, face[1][0].z) - mn.z) / (mx.z - mn.z)
        face = [front_point(sc, sx * e["spacing"] / w, fz, mn, mx) for sx in (-1, 1)]
    scr = [front_point(sc, fx * 0.9, fz, mn, mx) for fx, fz in obj["scrambled_eyes"]]
    eyes_face, eyes_scr = [], []
    for k, (loc, nrm) in enumerate(face):
        if loc is None:
            raise RuntimeError("eye %d has no visible front surface" % k)
        eyes_face += add_eye("eyeF%d" % k, loc, nrm, e["radius"], root)
    for k, (loc, nrm) in enumerate(scr):
        if loc is None:
            raise RuntimeError("scrambled eye %d has no visible front surface" % k)
        eyes_scr += add_eye("eyeS%d" % k, loc, nrm, e["radius"], root)
    for ob in eyes_face + eyes_scr:
        ob.visible_shadow = False          # eyes never change body pixels
    return root, solid, eyes_face, eyes_scr, scale


def render_layers(sc, obj, root, solid, eyes_face, eyes_scr, raw):
    for vname, off in VIEWS:
        root.rotation_euler = (0, 0, math.radians(BASE_YAW + off))
        bpy.context.view_layer.update()
        stem = "%s_%s" % (obj["id"], vname)
        layers = [("base", False, []), ("eyes", True, eyes_face), ("scrambled", True, eyes_scr)]
        for lname, holdout, visible_eyes in layers:
            for ob in solid:
                ob.is_holdout = holdout
            for ob in eyes_face + eyes_scr:
                ob.hide_render = ob not in visible_eyes
            sc.render.filepath = str(raw / ("%s_%s.png" % (stem, lname)))
            bpy.ops.render.render(write_still=True)


SLOTS = {}


def main():
    global SLOTS
    argv = sys.argv[sys.argv.index("--") + 1:]
    spec = json.loads(Path(argv[0]).read_text())
    out = Path(argv[1])
    only = None
    split = None
    if "--only" in argv:
        i = argv.index("--only")
        only = [a for a in argv[i + 1:] if not a.startswith("--")]
    if "--split" in argv:
        k, n = argv[argv.index("--split") + 1].split("/")
        split = (int(k), int(n))
    SLOTS = spec["slots"]
    raw = out / "raw"
    raw.mkdir(parents=True, exist_ok=True)
    sc = setup_scene()
    objs = [o for o in spec["objects"] if only is None or o["id"] in only]
    if split:
        objs = objs[split[0]::split[1]]
    for n, obj in enumerate(objs):
        if all((raw / ("%s_%s_scrambled.png" % (obj["id"], v))).exists() for v, _ in VIEWS) and "--force" not in argv:
            continue
        try:
            root, solid, ef, es, scale = build(sc, obj, spec["palette"], TARGET_AREA)
            with open(out / "render_log.tsv", "a") as fh:
                fh.write("%s\tsize_scale=%.4f\n" % (obj["id"], scale))
            render_layers(sc, obj, root, solid, ef, es, raw)
            print("RENDERED %s (%d/%d)" % (obj["id"], n + 1, len(objs)), flush=True)
        except Exception as exc:          # log and continue with the next object
            print("FAILED %s: %s" % (obj["id"], exc), flush=True)
            with open(out / "failed.txt", "a") as fh:
                fh.write("%s\t%s\n" % (obj["id"], exc))


main()
