"""Blender: turns scanned rocks, logs and stumps into light game models with small textures.

usage: blender -b --factory-startup --python props.py -- <gltf folder> <out.glb> <name=triangles> ...
"""
import bpy, sys, os
a = sys.argv[sys.argv.index("--") + 1:]
src, out, jobs = a[0], a[1], [j.split("=") for j in a[2:]]
bpy.ops.wm.read_factory_settings(use_empty=True)
keep = []
folders = sorted(os.listdir(src), key=len, reverse=True)
for folder in dict.fromkeys(next(d for d in folders if n.startswith(d)) for n, _ in jobs):
    bpy.ops.import_scene.gltf(filepath=f"{src}/{folder}/{folder}_1k.gltf")
for m in bpy.data.materials:  # colour and normal map are enough
    for n in m.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            for s in ("Roughness", "Metallic"):
                for l in list(n.inputs[s].links): m.node_tree.links.remove(l)
        if n.type == "GROUP" and "Occlusion" in n.inputs:
            for l in list(n.inputs["Occlusion"].links): m.node_tree.links.remove(l)
for name, tris in jobs:
    o = bpy.data.objects[name]
    m = o.modifiers.new("d", "DECIMATE")
    m.ratio = min(1, int(tris) / sum(len(p.vertices) - 2 for p in o.data.polygons))
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.modifier_apply(modifier="d")
    for f in o.data.polygons: f.use_smooth = True
    o.location = (0, 0, 0)
    keep.append(o)
for o in list(bpy.data.objects):
    if o not in keep: bpy.data.objects.remove(o)
for im in bpy.data.images:
    n = 512 if ("nor" in im.name or "arm" in im.name) else 1024
    if im.size[0] > n: im.scale(n, n)
for o in keep: print("PROP", o.name, len(o.data.polygons), [round(d, 2) for d in o.dimensions], [round(c, 2) for c in o.bound_box[0]])
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_image_format="WEBP", export_image_quality=82, export_yup=True, export_apply=False, export_animations=False)
