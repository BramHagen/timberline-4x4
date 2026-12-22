"""Small modelling kit on top of Blender.

All sizes are in metres and in game directions: x = left, y = up, z = forward, with the ground at y = 0.
"""
import bpy, bmesh, math
from mathutils import Vector, Matrix

MATS = {
    # name: (colour, roughness, metallic), only used for the preview renders and to split the model
    "paint": ((0.09, 0.13, 0.06), 0.3, 0.0), "roofpaint": ((0.75, 0.73, 0.66), 0.35, 0.0), "plastic": ((0.022, 0.023, 0.024), 0.62, 0.0),
    "rubber": ((0.014, 0.014, 0.015), 0.88, 0.0), "steel": ((0.05, 0.052, 0.055), 0.42, 0.7), "chrome": ((0.62, 0.63, 0.65), 0.16, 1.0),
    "rim": ((0.55, 0.55, 0.53), 0.38, 0.6), "glass": ((0.02, 0.03, 0.03), 0.04, 0.0), "headlight": ((0.9, 0.9, 0.88), 0.08, 0.2),
    "taillight": ((0.32, 0.008, 0.006), 0.15, 0.0), "indicator": ((0.8, 0.26, 0.02), 0.2, 0.0), "interior": ((0.045, 0.042, 0.038), 0.85, 0.0),
    "leather": ((0.13, 0.085, 0.055), 0.65, 0.0), "canvas": ((0.16, 0.14, 0.09), 0.95, 0.0), "plate": ((0.85, 0.66, 0.08), 0.5, 0.0), "wood": ((0.2, 0.13, 0.07), 0.8, 0.0),
}
B = lambda x, y, z: Vector((x, -z, y))
parts = []


def material(name):
    m = bpy.data.materials.get(name)
    if m: return m
    c, r, k = MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*c, 1); p.inputs["Roughness"].default_value = r; p.inputs["Metallic"].default_value = k
    if name in ("paint", "roofpaint"): p.inputs["Coat Weight"].default_value = 1
    if name == "glass": p.inputs["Alpha"].default_value = 0.45
    if name == "headlight": p.inputs["Emission Color"].default_value = (1, 0.95, 0.85, 1); p.inputs["Emission Strength"].default_value = 0.6
    return m


def obj(bm, name="part"):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


def prism(points, to3, lo, hi):
    """Extrudes a flat outline. `to3(u, v, w)` turns outline + depth into game coordinates."""
    bm = bmesh.new()
    a = [bm.verts.new(B(*to3(u, v, lo))) for u, v in points]
    b = [bm.verts.new(B(*to3(u, v, hi))) for u, v in points]
    bm.faces.new(a); bm.faces.new(b)
    n = len(points)
    for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    return obj(bm)


side = lambda pts, x0, x1: prism(pts, lambda u, v, w: (w, v, u), x0, x1)      # outline in (z, y)
front = lambda pts, z0, z1: prism(pts, lambda u, v, w: (u, v, w), z0, z1)     # outline in (x, y)
top = lambda pts, y0, y1: prism(pts, lambda u, v, w: (u, w, v), y0, y1)       # outline in (x, z)


def box(x0, x1, y0, y1, z0, z1): return side([(z0, y0), (z1, y0), (z1, y1), (z0, y1)], x0, x1)


def arc(cx, cy, r, a0, a1, n):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def rounded(pts, r, n=4):
    """Rounds the corners of an outline. `r` is one radius or one per corner."""
    out = []; m = len(pts); rs = r if isinstance(r, (list, tuple)) else [r] * m
    for i in range(m):
        p, a, b = Vector(pts[i]), Vector(pts[i - 1]), Vector(pts[(i + 1) % m])
        if rs[i] <= 0: out.append(tuple(p)); continue
        u, v = (a - p), (b - p); d = min(rs[i], u.length * 0.48, v.length * 0.48)
        s, e = p + u.normalized() * d, p + v.normalized() * d
        for k in range(n + 1):
            t = k / n; out.append(tuple(s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t))
    return out


def cyl(p0, p1, r, seg=16, r2=None):
    a, b = B(*p0), B(*p1); d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
    bm.transform(Matrix.Translation((a + b) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4())
    return obj(bm)


def pipe(points, r, seg=8, bend=0.06):
    """Bent tube through the points."""
    pts = [B(*p) for p in points]; path = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, p, b = pts[i - 1], pts[i], pts[i + 1]
        d = min(bend, (a - p).length * 0.45, (b - p).length * 0.45)
        s, e = p + (a - p).normalized() * d, p + (b - p).normalized() * d
        for k in range(4):
            t = k / 3; path.append(s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t)
    path.append(pts[-1])
    path = [p for i, p in enumerate(path) if i == 0 or (p - path[i - 1]).length > 1e-4]
    bm = bmesh.new(); rings = []; u = None
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        # Carry the same side direction along the tube, so it never twists.
        if u is None: u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0)))
        u = (u - d * u.dot(d)).normalized(); v = d.cross(u)
        rings.append([bm.verts.new(p + (u * math.cos(k / seg * math.tau) + v * math.sin(k / seg * math.tau)) * r) for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return obj(bm)


def lathe(profile, center, axis_x=1, seg=48):
    """Spins an outline of (x, radius) around the wheel axle."""
    bm = bmesh.new(); rings = []
    for x, r in profile:
        rings.append([bm.verts.new(B(center[0] + x * axis_x, center[1] + r * math.sin(k / seg * math.tau), center[2] + r * math.cos(k / seg * math.tau))) for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return obj(bm)


def quad(p, thick):
    """A flat pane through four corners."""
    v = [Vector(q) for q in p]; n = (v[1] - v[0]).cross(v[3] - v[0]).normalized() * thick / 2
    bm = bmesh.new()
    a = [bm.verts.new(B(*(q + n))) for q in v]; b = [bm.verts.new(B(*(q - n))) for q in v]
    bm.faces.new(a); bm.faces.new(b)
    for i in range(4): bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
    return obj(bm)


def apply(o, kind, **kw):
    m = o.modifiers.new("m", kind)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier="m")


def cut(o, *cutters):
    for c in cutters:
        apply(o, "BOOLEAN", operation="DIFFERENCE", object=c, solver="EXACT"); bpy.data.objects.remove(c)
    return o


def join_shapes(o, *others):
    for c in others:
        apply(o, "BOOLEAN", operation="UNION", object=c, solver="EXACT"); bpy.data.objects.remove(c)
    return o


def mirror(o):
    """Copy on the other side of the car."""
    c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c)
    bm = bmesh.new(); bm.from_mesh(c.data)
    for v in bm.verts: v.co.x = -v.co.x
    bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(c.data); bm.free()
    return c


def done(o, mat, bevel=0.0, seg=2, angle=32, grid=0.0, shape=None):
    """Bevels, optionally adds a grid of points, bends the shape and stores the part."""
    if bevel > 0:
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1), verts=bm.verts, edges=bm.edges)
        bm.to_mesh(o.data); bm.free()
        apply(o, "BEVEL", width=bevel, segments=seg, limit_method="ANGLE", angle_limit=math.radians(28), harden_normals=False, use_clamp_overlap=True, miter_outer="MITER_ARC")
    bm = bmesh.new(); bm.from_mesh(o.data)
    if grid > 0:
        for axis in range(3):
            lo = min(v.co[axis] for v in bm.verts); hi = max(v.co[axis] for v in bm.verts)
            n = int((hi - lo) / grid)
            for i in range(1, n + 1):
                co = Vector((0, 0, 0)); no = Vector((0, 0, 0)); co[axis] = lo + (hi - lo) * i / (n + 1); no[axis] = 1
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, dist=1e-4)
    if shape:
        for v in bm.verts:
            x, y, z = shape(v.co.x, v.co.z, -v.co.y); v.co = B(x, y, z)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    for f in bm.faces: f.smooth = True
    bm.to_mesh(o.data); bm.free()
    o.data.set_sharp_from_angle(angle=math.radians(angle))
    apply(o, "WEIGHTED_NORMAL", keep_sharp=True, weight=80)
    o.data.materials.clear(); o.data.materials.append(material(mat))
    parts.append(o)
    return o


def both(o, *a, **k):
    m = mirror(o); done(o, *a, **k); done(m, *a, **k)


def collect(name, center=(0, 0, 0)):
    """Joins everything made so far into one object with its origin at `center`."""
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; parts.clear()
    o.name = o.data.name = name
    c = B(*center); o.data.transform(Matrix.Translation(-c)); o.location = c
    return o


def wheel(r, w, rim, style, hub=0.05):
    """Off-road tyre with separate tread blocks, and a rim. Outside faces +x."""
    h = w / 2; rr = rim
    tyre = [(-h * 0.72, rr), (-h * 0.96, rr + (r - rr) * 0.22), (-h * 1.02, rr + (r - rr) * 0.55), (-h * 0.95, r - 0.045), (-h * 0.82, r - 0.02), (0, r - 0.014),
            (h * 0.82, r - 0.02), (h * 0.95, r - 0.045), (h * 1.02, rr + (r - rr) * 0.55), (h * 0.96, rr + (r - rr) * 0.22), (h * 0.72, rr)]
    done(lathe(tyre, (0, 0, 0), seg=56), "rubber", angle=50)
    n = 26; bm = bmesh.new()
    def block(x0, x1, a0, a1, r0, r1, skew=0.0):
        vs = []
        for rad in (r0, r1):
            for x, a in ((x0, a0), (x1, a0 + skew), (x1, a1 + skew), (x0, a1)):
                t = 0.06 * (a1 - a0) * (1 if a == a0 or a == a0 + skew else -1) * (rad == r1)
                vs.append(bm.verts.new(B(x, rad * math.sin(a + t), rad * math.cos(a + t))))
        for f in ((0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): bm.faces.new([vs[i] for i in f])
    s = math.tau / n
    for i in range(n):
        a = i * s
        for d in (-1, 1):
            o = a + (0.5 * s if d > 0 else 0)
            block(d * h * 0.50, d * h * 1.0, o, o + s * 0.56, r - 0.045, r, 0.10 * s)
            block(d * h * 0.06, d * h * 0.44, o + s * 0.2, o + s * 0.76, r - 0.03, r + 0.002, 0.25 * s)
            block(d * h * 0.97, d * h * 1.045, o + s * 0.05, o + s * 0.42, r - 0.10, r - 0.03)
    done(obj(bm), "rubber", angle=20)
    done(lathe([(-h * 0.70, rr + 0.004), (-h * 0.72, rr - 0.02), (-h * 0.3, rr - 0.035), (h * 0.35, rr - 0.035), (h * 0.60, rr - 0.018), (h * 0.76, rr - 0.012), (h * 0.80, rr + 0.012), (h * 0.70, rr + 0.012)], (0, 0, 0), seg=40), "rim", angle=40)
    face = h * 0.42
    if style == "steel":
        disc = lathe([(face * 0.55, rr - 0.03), (face * 1.0, rr * 0.80), (face * 1.05, rr * 0.62), (face * 0.62, rr * 0.42), (face * 0.7, 0.0)], (0, 0, 0), seg=40)
        apply(disc, "SOLIDIFY", thickness=0.012)
        for i in range(8):
            a = i / 8 * math.tau; q = rr * 0.72
            cut(disc, cyl((-0.1, q * math.sin(a), q * math.cos(a)), (0.3, q * math.sin(a), q * math.cos(a)), rr * 0.105, 12))
        done(disc, "rim", angle=35)
    else:
        k = 6 if style == "six" else 5
        for i in range(k):
            for off in ((-0.13, 0.13) if style == "split" else (0,)):
                a = i / k * math.tau + off; c, sn = math.cos(a), math.sin(a)
                wd = 0.032 if style == "split" else 0.062
                pr = [(0.05, wd * 1.25), (rr * 0.5, wd * 0.85), (rr - 0.02, wd * 1.1)]
                pts = [(q, t) for q, t in pr] + [(q, -t) for q, t in reversed(pr)]
                sp = prism(pts, lambda u, v, w_: (w_, u * sn + v * c, u * c - v * sn), face * 0.45, face * 1.02)
                done(sp, "rim", 0.008, 2)
        done(lathe([(face * 0.3, rr - 0.03), (face * 0.3, 0.0)], (0, 0, 0), seg=32), "steel")
    done(cyl((face * 0.5, 0, 0), (face * 1.25, 0, 0), hub + 0.02, 20), "steel", 0.006)
    done(cyl((face * 1.2, 0, 0), (face * 1.7, 0, 0), hub * 0.72, 16), "chrome" if style != "steel" else "plastic", 0.006)
    for i in range(5):
        a = i / 5 * math.tau + 0.3; q = hub + 0.045
        done(cyl((face * 0.7, q * math.sin(a), q * math.cos(a)), (face * 1.22, q * math.sin(a), q * math.cos(a)), 0.011, 6), "chrome")


def window(outline, x, shape, r=0.05, seal=0.012):
    """Side window with a rubber seal, on both sides of the car."""
    cz = sum(p[0] for p in outline) / len(outline); cy = sum(p[1] for p in outline) / len(outline)
    grow = lambda d: [(z + math.copysign(d, z - cz), y + math.copysign(d, y - cy)) for z, y in outline]
    both(side(rounded(outline, r), x - 0.006, x), "glass", shape=shape)
    s = side(rounded(grow(seal), r + 0.005), x - 0.008, x + 0.013)
    cut(s, side(rounded(grow(-seal * 1.8), r), x - 0.1, x + 0.1))
    both(s, "rubber", 0.004, 1, shape=shape)


def flare(z, y, r0, r1, x0, x1, a0=0, a1=180, n=18):
    """Strip that follows the wheel arch."""
    return side(arc(z, y, r1, a0, a1, n) + arc(z, y, r0, a1, a0, n), x0, x1)


def seat(x, y, z, mat="leather", w=0.46):
    done(box(x - w / 2, x + w / 2, y, y + 0.16, z - 0.22, z + 0.26), mat, 0.04, 3)
    done(side(rounded([(z - 0.2, y + 0.1), (z - 0.06, y + 0.1), (z - 0.2, y + 0.68), (z - 0.32, y + 0.68)], 0.04), x - w / 2, x + w / 2), mat, 0.035, 3)
    done(side([(z - 0.33, y + 0.72), (z - 0.23, y + 0.72), (z - 0.25, y + 0.9), (z - 0.34, y + 0.9)], x - 0.13, x + 0.13), mat, 0.03, 3)


def cockpit(z, y, w):
    """Dashboard, steering wheel and front seats."""
    done(side(rounded([(z - 0.02, y - 0.45), (z + 0.2, y - 0.45), (z + 0.24, y + 0.02), (z + 0.02, y + 0.05), (z - 0.08, y - 0.08)], 0.03), -w, w), "interior", 0.02)
    c = (0.38, y + 0.03, z - 0.2)
    ring = bmesh.new(); n, m = 28, 6; vs = []
    for i in range(n):
        a = i / n * math.tau
        for j in range(m):
            b = j / m * math.tau; q = 0.185 + 0.016 * math.cos(b)
            u, v, d = q * math.cos(a), q * math.sin(a), 0.016 * math.sin(b)
            vs.append(ring.verts.new(B(c[0] + u, c[1] + v * 0.9 + d * 0.4, c[2] + v * 0.42 - d)))
    for i in range(n):
        for j in range(m): ring.faces.new((vs[i * m + j], vs[((i + 1) % n) * m + j], vs[((i + 1) % n) * m + (j + 1) % m], vs[i * m + (j + 1) % m]))
    done(obj(ring), "plastic", angle=60)
    done(cyl(c, (0.38, y - 0.12, z + 0.06), 0.03, 10), "plastic")
    done(box(c[0] - 0.17, c[0] + 0.17, c[1] - 0.02, c[1] + 0.02, c[2] - 0.012, c[2] + 0.012), "plastic", 0.006)


def underbody(z0, z1, axles, track, r, y=0.42):
    for s in (-1, 1): done(box(s * 0.42 - 0.05, s * 0.42 + 0.05, y, y + 0.13, z0, z1), "steel", 0.01)
    for z in axles:
        done(cyl((-track / 2 + 0.05, r, z), (track / 2 - 0.05, r, z), 0.045, 10), "steel")
        done(cyl((-0.13, r, z - 0.0), (0.13, r, z), 0.13, 14, 0.11), "steel", 0.02)
        for s in (-1, 1):
            done(cyl((s * 0.52, r + 0.02, z - 0.06), (s * 0.55, r + 0.5, z - 0.1), 0.028, 8), "plastic")
            done(cyl((s * 0.52, r + 0.06, z + 0.06), (s * 0.52, r + 0.42, z + 0.06), 0.06, 10), "steel")
    done(cyl((0.1, y + 0.02, axles[0] - 0.1), (0.1, y + 0.02, axles[1] + 0.1), 0.035, 8), "steel")
    done(box(-0.3, 0.3, y + 0.02, y + 0.3, axles[0] - 0.75, axles[0] - 0.05), "steel", 0.03)
    done(box(-0.62, 0.62, y + 0.12, y + 0.18, z0 + 0.1, z1 - 0.1), "plastic")


def finish(path, name, preview=None, axles=(1.3, -1.3), track=1.5, r=0.4):
    """Bakes the shading between parts into the points of the mesh, and exports."""
    sc = bpy.context.scene
    objs = [o for o in sc.collection.objects if o.type == "MESH"]
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"
    sc.world = sc.world or bpy.data.worlds.new("w"); sc.world.light_settings.distance = 0.55
    for o in objs: print("MESH", o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), [round(d, 2) for d in o.dimensions])
    if preview != "only":
        for o in objs:
            layer = o.data.color_attributes.new("shade", "FLOAT_COLOR", "POINT"); o.data.color_attributes.active_color = layer
            # Baking refuses to run without texture coordinates, even though these are never used.
            if not o.data.uv_layers: o.data.uv_layers.new()
            # The other parts must not shade this one.
            for q in objs: q.hide_render = q is not o
            sc.cycles.samples = 96
            bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
        for q in objs: q.hide_render = False
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs: o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_animations=False,
                                  export_materials="EXPORT", export_image_format="NONE", export_texcoords=False, export_vertex_color="ACTIVE")
    if preview:
        w = bpy.data.objects["wheel"]
        for z in axles:
            for s in (-1, 1):
                c = w.copy(); sc.collection.objects.link(c); c.location = B(s * track / 2, r, z); c.rotation_euler = (0, 0, 0 if s > 0 else math.pi)
        w.hide_render = True
        render(preview if preview != "only" else path)


def render(prefix):
    """Quick studio pictures, to judge the model."""
    import os
    sc = bpy.context.scene
    w = sc.world; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.56, 0.62, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.75
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 3.4; sun.data.angle = 0.03; sun.rotation_euler = (0.75, 0.25, 0.7); sc.collection.objects.link(sun)
    floor = box(-30, 30, -0.02, 0, -30, 30); m = bpy.data.materials.new("floor"); m.use_nodes = True; m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.2, 0.18, 0.15, 1); floor.data.materials.append(m)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 60
    sc.render.resolution_x, sc.render.resolution_y = 1000, 620; sc.cycles.samples = 20; sc.cycles.use_denoising = True; sc.view_settings.view_transform = "AgX"; sc.render.image_settings.file_format = "JPEG"
    for tag, p in (("a", (5.6, 2.0, 6.6)), ("b", (-4.6, 2.3, -7.0))):
        cam.location = B(*p); cam.rotation_euler = (B(0, 0.95, 0) - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = f"{prefix}-{tag}.jpg"; bpy.ops.render.render(write_still=True)
