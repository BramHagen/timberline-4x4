"""The original: the car from driving-car, two boxes and four plain wheels. Same shapes, at 62% of the size, on wheels that suit a forest."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

bpy.ops.wm.read_factory_settings(use_empty=True)
R, AXLE, TRACK, K = 0.42, 1.24, 2.17, 0.62

# Fine enough to dent.
done(box(-1.5 * K, 1.5 * K, R + 0.25 * K, R + 0.75 * K, -3 * K, 3 * K), "paint", 0.012, 2, grid=0.11)
done(box(-1.25 * K, 1.25 * K, R + 0.75 * K, R + 1.25 * K, -2 * K, 2 * K), "roofpaint", 0.012, 2, grid=0.11)

# It never drove at night, so lamps are the only thing it did not have.
for x in (-0.68, 0.68):
    done(box(x - 0.11, x + 0.11, R + 0.36 * K, R + 0.64 * K, 3 * K - 0.01, 3 * K + 0.012), "headlight", 0.004, 1)
    done(box(x - 0.11, x + 0.11, R + 0.40 * K, R + 0.60 * K, -3 * K - 0.012, -3 * K + 0.01), "taillight", 0.004, 1)
for z in (-AXLE, AXLE): done(cyl((-TRACK / 2, R, z), (TRACK / 2, R, z), 0.04, 12), "steel")

collect("body")
done(cyl((-0.13, 0, 0), (0.13, 0, 0), R, 48), "plastic", 0.01, 2)
collect("wheel")
finish(sys.argv[-2], "original", None if sys.argv[-1] == "none" else sys.argv[-1], (AXLE, -AXLE), TRACK, R)
