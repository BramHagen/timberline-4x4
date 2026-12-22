"""Warden: the classic boxy 4x4."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

bpy.ops.wm.read_factory_settings(use_empty=True)
R, AF, AR, WAIST, ROOF = 0.41, 1.28, -1.28, 1.2, 1.985
W = 0.84


def lean(x, y, z):
    """The cabin gets a little narrower toward the roof."""
    k = 1 - 0.075 * max(0, y - WAIST) / (ROOF - WAIST)
    return x * k, y + (0.018 * (1 - (x / 0.8) ** 2) if y > ROOF - 0.03 else 0), z


# --- lower body with wheel arches
lower = side([(-1.97, 0.60), (-1.99, 0.72), (-1.99, WAIST), (0.72, WAIST), (0.74, 1.13), (1.86, 1.085), (1.86, 0.62)], -W, W)
for z in (AF, AR):
    r = 0.525
    cut(lower, side([(z + r, 0.2), (z + r * 0.98, 0.66), (z + r * 0.62, 0.945), (z - r * 0.62, 0.945), (z - r * 0.98, 0.66), (z - r, 0.2)], -1.2, 1.2))
cut(lower, box(-W + 0.05, W - 0.05, 0.74, 1.4, -1.93, 0.62))                 # room for the interior
cut(lower, box(-0.62, 0.62, 0.7, 1.3, 0.86, 1.80))                          # engine bay
g = 0.007
for z in (0.66, -0.28):                                                     # door gaps
    cut(lower, box(W - 0.014, 1, 0.66, 1.4, z - g, z + g), box(-1, -W + 0.014, 0.66, 1.4, z - g, z + g))
cut(lower, box(W - 0.014, 1, 0.655, 0.655 + 2 * g, -0.28, 0.66), box(-1, -W + 0.014, 0.655, 0.655 + 2 * g, -0.28, 0.66))
cut(lower, box(-0.55, 0.55, 0.70, 1.4, -2.2, -1.975), box(-0.56, 0.56, 0.60, 0.62, -2.2, -1.975))
done(lower, "paint", 0.011, 2, grid=0.22)
# Bottom sill, and the crease that runs around the car
both(box(W - 0.02, W + 0.012, 0.50, 0.63, -0.72, 0.72), "plastic", 0.012)
both(box(W - 0.012, W + 0.011, WAIST - 0.055, WAIST - 0.02, -1.985, 0.70), "paint", 0.007)

# --- hood
hood = side([(0.72, 1.10), (1.875, 1.07), (1.875, 1.125), (1.80, 1.158), (0.72, 1.215)], -0.625, 0.625)
cut(hood, side([(0.7, 1.05), (1.83, 1.05), (1.83, 1.09), (0.7, 1.12)], -0.6, 0.6))
done(hood, "paint", 0.014, 3, grid=0.25)
for x in (-0.33, 0.33): done(side([(0.82, 1.19), (1.70, 1.15), (1.68, 1.176), (0.84, 1.224)], x - 0.13, x + 0.13), "paint", 0.012, 3)
done(side([(0.70, 1.195), (0.80, 1.19), (0.80, 1.235), (0.70, 1.245)], -0.6, 0.6), "plastic", 0.01)

# --- cabin
wind = 0.20
outer = [(-1.985, WAIST - 0.01), (0.70, WAIST - 0.01), (0.70 - wind, ROOF - 0.05), (0.70 - wind - 0.07, ROOF), (-1.92, ROOF), (-1.985, ROOF - 0.06)]
cab = side(outer, -W + 0.004, W - 0.004)
inner = [(-1.94, WAIST - 0.1), (0.655, WAIST - 0.1), (0.65 - wind, ROOF - 0.055), (-1.94, ROOF - 0.055)]
cut(cab, side(inner, -W + 0.05, W - 0.05))
y0, y1 = WAIST + 0.055, ROOF - 0.115
wf = [(0.56, y0), (0.56 - wind * 0.78, y1), (-0.24, y1), (-0.24, y0)]
wr = [(-0.36, y0), (-0.36, y1), (-1.04, y1), (-1.04, y0)]
wq = [(-1.16, y0), (-1.16, y1), (-1.84, y1), (-1.84, y0)]
for w in (wf, wr, wq): cut(cab, side(rounded(w, 0.05), -2, 2))
fw = [(-0.70, WAIST + 0.06), (0.70, WAIST + 0.06), (0.67, ROOF - 0.12), (-0.67, ROOF - 0.12)]
cut(cab, front(rounded(fw, 0.05), 0.35, 1.2))
rw = [(-0.42, WAIST + 0.08), (0.42, WAIST + 0.08), (0.42, ROOF - 0.15), (-0.42, ROOF - 0.15)]
cut(cab, front(rounded(rw, 0.05), -2.4, -1.8))
for x in (0.55, -0.55): cut(cab, box(x - 0.006, x + 0.006, WAIST - 0.1, ROOF - 0.08, -2.2, -1.975))
for z in (0.66, -0.30): cut(cab, box(W - 0.018, 1, WAIST - 0.1, ROOF - 0.07, z - g, z + g), box(-1, -W + 0.018, WAIST - 0.1, ROOF - 0.07, z - g, z + g))
done(cab, "paint", 0.009, 2, grid=0.24, shape=lean)
roof = side([(-1.99, ROOF - 0.03), (0.43, ROOF - 0.03), (0.40, ROOF + 0.012), (-1.95, ROOF + 0.012)], -W + 0.0, W - 0.0)
done(roof, "roofpaint", 0.014, 3, grid=0.24, shape=lean)
both(pipe([(W - 0.0, ROOF - 0.045, 0.42), (W - 0.0, ROOF - 0.045, -1.97)], 0.011, 6), "plastic", shape=lean)

# --- windows with rubber seals
for w in (wf, wr, wq): window(w, W - 0.012, lean)
zf = lambda y: 0.70 - wind * (y - WAIST) / (ROOF - 0.05 - WAIST) - 0.012
quadw = lambda s: [(-0.70 * s, WAIST + 0.06 / s, zf(WAIST + 0.06)), (0.70 * s, WAIST + 0.06 / s, zf(WAIST + 0.06)), (0.655 * s, ROOF - 0.12, zf(ROOF - 0.12)), (-0.655 * s, ROOF - 0.12, zf(ROOF - 0.12))]
done(quad(quadw(1), 0.006), "glass")
done(front(rounded(rw, 0.05), -1.978, -1.972), "glass", shape=lean)
done(quad([(-0.012, WAIST + 0.05, zf(WAIST + 0.05) + 0.012), (0.012, WAIST + 0.05, zf(WAIST + 0.05) + 0.012), (0.012, ROOF - 0.11, zf(ROOF - 0.11) + 0.012), (-0.012, ROOF - 0.11, zf(ROOF - 0.11) + 0.012)], 0.02), "paint", 0.004)
for x in (-0.42, 0.18):
    done(pipe([(x, WAIST + 0.045, zf(WAIST) + 0.045), (x + 0.36, WAIST + 0.16, zf(WAIST + 0.16) + 0.022)], 0.006, 5), "plastic")

# --- wheel arches and mud flaps
for z in (AF, AR):
    r = 0.53; o = 0.06
    prof = lambda q: [(z + q, 0.52), (z + q * 0.98, 0.665), (z + q * 0.64, 0.95 + (q - r) * 0.8), (z - q * 0.64, 0.95 + (q - r) * 0.8), (z - q * 0.98, 0.665), (z - q, 0.52)]
    both(side(rounded(prof(r + o), [0, .08, .1, .1, .08, 0]) + rounded(prof(r - 0.012), [0, .08, .1, .1, .08, 0])[::-1], W - 0.05, W + 0.075), "plastic", 0.014, 2)
    both(side(rounded(prof(r + 0.02), [0, .08, .1, .1, .08, 0]) + rounded(prof(r), [0, .08, .1, .1, .08, 0])[::-1], 0.42, W - 0.02), "plastic")
    both(box(W - 0.24, W + 0.05, 0.26, 0.60, z - r - 0.045, z - r - 0.03), "rubber", 0.004)

# --- front: grille, lamps, bumper with winch
done(box(-0.60, 0.60, 0.66, 1.06, 1.845, 1.875), "plastic", 0.012)
for i in range(7): done(box(-0.36, 0.36, 0.715 + i * 0.044, 0.735 + i * 0.044, 1.87, 1.892), "steel", 0.005)
for s in (-1, 1):
    x = s * 0.50
    done(cyl((x, 0.90, 1.86), (x, 0.90, 1.905), 0.108, 28), "chrome", 0.01)
    done(cyl((x, 0.90, 1.88), (x, 0.90, 1.925), 0.09, 28, 0.078), "headlight", 0.012)
    done(cyl((s * 0.735, 0.95, 1.86), (s * 0.735, 0.95, 1.885), 0.042, 18), "indicator", 0.008)
    done(cyl((s * 0.735, 0.83, 1.86), (s * 0.735, 0.83, 1.885), 0.042, 18), "headlight", 0.008)
bump = front(rounded([(-0.93, 0.50), (0.93, 0.50), (0.93, 0.66), (-0.93, 0.66)], 0.03), 1.90, 2.05)
cut(bump, box(-0.24, 0.24, 0.53, 0.63, 1.99, 2.2))
done(bump, "steel", 0.014, 2)
done(cyl((-0.18, 0.58, 2.0), (0.18, 0.58, 2.0), 0.042, 16), "chrome")
for s in (-1, 1):
    done(pipe([(s * 0.34, 0.66, 1.99), (s * 0.34, 0.99, 2.03), (0, 0.99, 2.04)], 0.024, 10, 0.12), "steel")
    done(pipe([(s * 0.62, 0.56, 2.05), (s * 0.62, 0.56, 2.12), (s * 0.70, 0.56, 2.12), (s * 0.70, 0.56, 2.05)], 0.014, 8, 0.03), "indicator")
    done(box(s * 0.40 - 0.05, s * 0.40 + 0.05, 0.5, 0.63, 1.8, 1.95), "steel")
    done(cyl((s * 0.2, 1.05, 2.05), (s * 0.2, 1.05, 2.10), 0.075, 22), "plastic", 0.01)
    done(cyl((s * 0.2, 1.05, 2.085), (s * 0.2, 1.05, 2.11), 0.064, 22), "headlight", 0.008)
done(box(-0.26, 0.26, 0.40, 0.505, 2.035, 2.045), "plate", 0.003)

# --- back: spare wheel, lamps, bumper
done(box(-0.93, 0.93, 0.50, 0.64, -2.09, -1.97), "steel", 0.014, 2)
for s in (-1, 1):
    for y, m in ((1.08, "taillight"), (0.97, "indicator"), (0.86, "taillight")):
        done(cyl((s * 0.72, y, -1.98), (s * 0.72, y, -2.02), 0.044, 18), m, 0.008)
    done(box(s * 0.72 - 0.06, s * 0.72 + 0.06, 0.79, 1.15, -1.998, -1.985), "plastic", 0.01)
done(box(-0.80, -0.36, 0.69, 0.80, -2.012, -1.995), "plate", 0.003)
done(box(-0.62, -0.50, 0.98, 1.02, -2.03, -1.99), "plastic", 0.008)
done(pipe([(-0.5, 0.45, -1.0), (-0.55, 0.45, -1.8), (-0.55, 0.42, -2.1)], 0.03, 10), "steel")

# --- handles, hinges, mirrors, steps
for z in (-0.16,):
    both(box(W - 0.0, W + 0.022, 1.045, 1.07, z - 0.07, z + 0.07), "plastic", 0.008)
for z in (0.62,):
    for y in (0.80, 1.08): both(box(W - 0.005, W + 0.02, y - 0.03, y + 0.03, z - 0.05, z + 0.02), "plastic", 0.008)
both(pipe([(W - 0.01, 1.22, 0.60), (W + 0.13, 1.27, 0.64), (W + 0.15, 1.36, 0.64)], 0.011, 8, 0.03), "plastic")
both(box(W + 0.07, W + 0.245, 1.30, 1.53, 0.61, 0.665), "plastic", 0.02, 3)
both(quad([(W + 0.085, 1.315, 0.607), (W + 0.23, 1.315, 0.607), (W + 0.23, 1.515, 0.607), (W + 0.085, 1.515, 0.607)], 0.002), "chrome")
both(box(W - 0.02, W + 0.14, 0.40, 0.435, -0.62, 0.62), "steel", 0.012)
for z in (-0.45, 0.45): both(box(W - 0.3, W + 0.05, 0.42, 0.46, z - 0.03, z + 0.03), "steel")

# --- snorkel on the right side
done(box(-W - 0.055, -W + 0.01, 0.98, 1.10, 0.86, 1.10), "plastic", 0.02, 3)
done(pipe([(-W - 0.03, 1.04, 0.98), (-W - 0.05, 1.10, 0.76), (-W - 0.02, 1.62, 0.63), (-W + 0.045, 2.0, 0.52)], 0.038, 12, 0.09), "plastic")
done(cyl((-W + 0.045, 1.98, 0.52), (-W + 0.045, 2.08, 0.52), 0.05, 14), "plastic", 0.012)
done(box(-W - 0.0, -W + 0.09, 2.0, 2.09, 0.52, 0.62), "plastic", 0.02, 3)

# --- roof rack with load
ry = ROOF + 0.115
for s in (-1, 1):
    done(pipe([(s * 0.70, ry, 0.30), (s * 0.70, ry, -1.86)], 0.016, 8), "steel")
    done(pipe([(s * 0.70, ry + 0.11, 0.30), (s * 0.70, ry + 0.11, -1.86)], 0.013, 8), "steel")
    for z in (0.28, -0.42, -1.12, -1.84): done(pipe([(s * 0.735, ROOF - 0.01, z), (s * 0.70, ry + 0.11, z)], 0.012, 6), "steel")
for z in (0.30, -1.86):
    for y in (ry, ry + 0.11): done(pipe([(-0.70, y, z), (0.70, y, z)], 0.014, 8), "steel")
for i in range(9): done(box(-0.69, 0.69, ry - 0.008, ry + 0.006, 0.12 - i * 0.235 - 0.03, 0.12 - i * 0.235 + 0.03), "steel")
done(box(-0.58, 0.10, ry + 0.01, ry + 0.27, -1.75, -1.12), "canvas", 0.055, 3)
for z in (-1.60, -1.28): done(box(-0.595, 0.115, ry + 0.0, ry + 0.283, z - 0.018, z + 0.018), "plastic", 0.03, 2)
for x in (0.28, 0.48):
    done(box(x - 0.075, x + 0.075, ry + 0.01, ry + 0.33, -1.72, -1.38), "steel", 0.025, 3)
done(cyl((-0.5, ry + 0.09, -0.95), (0.5, ry + 0.09, -0.95), 0.085, 18), "canvas", 0.02)
lamp = ROOF + 0.10
for x in (-0.45, -0.15, 0.15, 0.45):
    done(cyl((x, lamp + 0.06, 0.32), (x, lamp + 0.06, 0.39), 0.07, 20), "plastic", 0.01)
    done(cyl((x, lamp + 0.06, 0.38), (x, lamp + 0.06, 0.402), 0.06, 20), "headlight", 0.006)

# --- inside and below
done(box(-W + 0.06, W - 0.06, 0.72, 0.755, -1.92, 0.62), "interior")
cockpit(0.36, 1.17, W - 0.06)
for x in (-0.38, 0.38): seat(x, 0.80, -0.12)
done(box(-0.66, 0.66, 0.80, 0.95, -1.12, -0.72), "leather", 0.04, 3)
done(side([(-1.16, 0.9), (-1.04, 0.9), (-1.14, 1.42), (-1.24, 1.42)], -0.66, 0.66), "leather", 0.035, 3)
underbody(-1.9, 1.9, (AF, AR), 1.52, R)

body = collect("body")
wheel(R, 0.26, 0.215, "steel"); w = collect("wheel")
# The spare hangs on the back door.
spare = w.copy(); spare.data = w.data.copy(); sc = bpy.context.scene; sc.collection.objects.link(spare); spare.name = "spare"
spare.matrix_world = Matrix.Translation(B(0.17, 1.12, -2.13)) @ Matrix.Rotation(math.radians(-90), 4, "Z")
finish(sys.argv[-2], "warden", None if sys.argv[-1] == "none" else sys.argv[-1], (AF, AR), 1.52, R)
