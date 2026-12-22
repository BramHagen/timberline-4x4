"""Blender: stores the visible half of an HDR sky as a JPEG.

Colours are squeezed with x / (x + 1) and gamma, so the game can restore bright light around the sun.
usage: blender -b --factory-startup --python sky.py -- <sky.hdr> <out.jpg>
"""
import bpy, sys, numpy as np
src, out = sys.argv[-2:]
im = bpy.data.images.load(src); im.colorspace_settings.name = "Non-Color"
w, h = im.size
a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
a = a.reshape(h, w, 4)[..., :3]
a = a[int(h * (84 / 180)) :]          # from 6 degrees below the horizon up to straight above
a = np.minimum(a, 60)
c = (a / (a + 1)) ** (1 / 2.2)
o = bpy.data.images.new("o", w, a.shape[0]); o.colorspace_settings.name = "Non-Color"
o.pixels.foreach_set(np.dstack([c, np.ones(a.shape[:2], np.float32)]).astype(np.float32).ravel())
o.filepath_raw = out; o.file_format = "JPEG"; bpy.context.scene.render.image_settings.quality = 82
o.save(quality=82)
print("SKY", out, a.shape)
