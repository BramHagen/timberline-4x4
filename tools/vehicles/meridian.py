"""Meridian: the modern SUV."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

bpy.ops.wm.read_factory_settings(use_empty=True)
R, AF, AR, W, TRACK = 0.40, 1.44, -1.44, 0.945, 1.66
ease = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a))))


def form(x, y, z):
    """Rounds the whole car: narrower nose and tail, full shoulders, cabin leaning in."""
    k = 1 - 0.15 * ease(1.45, 2.45, z) ** 1.5 - 0.10 * ease(1.55, 2.45, -z) ** 1.5
    k *= 1 - 0.035 * ((y - 0.85) / 0.45) ** 2 if y < 1.1 else 1 - 0.0108
    if y > 1.1: k *= 1 - 0.20 * ((y - 1.1) / 0.7) ** 1.25
    # The nose and tail curve backward toward the sides.
    e = min(1, abs(x) / W)
    z = z - 0.16 * e ** 2.6 * ease(1.7, 2.35, z) + 0.12 * e ** 2.6 * ease(1.7, 2.35, -z)
    if y > 1.72: y -= 0.035 * e ** 2
    return x * k, y, z


low = [(-2.16, 0.46), (-2.30, 0.62), (-2.345, 0.90), (-2.30, 1.10), (-2.2, 1.14), (-1.0, 1.125), (0.2, 1.10), (0.96, 1.09), (1.30, 1.085), (1.75, 1.05), (2.08, 0.985), (2.26, 0.89), (2.345, 0.76), (2.35, 0.58), (2.20, 0.42), (1.9, 0.40), (-1.9, 0.40)]
lower = side(rounded(low, 0.10, 4), -W, W)
for z in (AF, AR): cut(lower, side(arc(z, R + 0.02, 0.475, 0, 360, 40)[:-1], -1.3, 1.3))
cut(lower, box(-W + 0.07, W - 0.07, 0.66, 1.4, -2.14, 0.92), box(-0.7, 0.7, 0.62, 0.86, 1.2, 2.0))
g = 0.006
# Doors, bonnet and tailgate
for z in (0.90, -0.34, -1.28):
    y = 0.60 if z > -1 else 0.90
    cut(lower, box(W - 0.02, 1.2, y, 1.3, z - g, z + g), box(-1.2, -W + 0.02, y, 1.3, z - g, z + g))
cut(lower, box(W - 0.02, 1.2, 0.60, 0.60 + 2 * g, -0.96, 0.90), box(-1.2, -W + 0.02, 0.60, 0.60 + 2 * g, -0.96, 0.90))
for s in (-1, 1): cut(lower, top([(s * 0.76, 0.98), (s * 0.77, 0.98), (s * 0.72, 2.2), (s * 0.71, 2.2)], 1.03 - 0.12, 1.3))
cut(lower, front([(-0.80, 0.955), (0.80, 0.955), (0.80, 0.965), (-0.80, 0.965)], 2.0, 2.6))
cut(lower, box(-0.78, 0.78, 0.66, 0.672, -2.6, -2.27))
# Openings in the nose
cut(lower, front(rounded([(-0.62, 0.50), (0.62, 0.50), (0.68, 0.70), (0.60, 0.86), (-0.60, 0.86), (-0.68, 0.70)], 0.05), 2.20, 2.6))
done(lower, "paint", 0.012, 3, grid=0.10, shape=form, angle=38)

# --- black lower cladding
clad = side(rounded([(-2.18, 0.42), (-2.33, 0.55), (-2.30, 0.62), (2.30, 0.62), (2.38, 0.52), (2.24, 0.38)], 0.03), -W - 0.012, W + 0.012)
for z in (AF, AR): cut(clad, side(arc(z, R + 0.02, 0.478, 0, 360, 40)[:-1], -1.3, 1.3))
cut(clad, front([(-0.60, 0.3), (0.60, 0.3), (0.60, 0.7), (-0.60, 0.7)], 2.18, 2.6), box(-0.8, 0.8, 0.44, 0.8, -2.2, 2.2))
done(clad, "plastic", 0.012, 2, grid=0.14, shape=form)
for z in (AF, AR): both(flare(z, R + 0.02, 0.462, 0.535, W - 0.10, W + 0.026, -14, 194, 30), "plastic", 0.010, 2, shape=form)
for z in (AF, AR): both(flare(z, R + 0.02, 0.476, 0.492, 0.45, W - 0.03, -10, 190, 24), "plastic", shape=form)
both(side(rounded([(-0.90, 0.74), (0.84, 0.70), (0.84, 0.755), (-0.90, 0.80)], 0.02), W - 0.02, W + 0.010), "plastic", 0.008, 2, grid=0.2, shape=form)

# --- cabin
top_line = [(1.02, 1.07), (0.26, 1.66), (0.02, 1.745), (-0.5, 1.79), (-1.2, 1.785), (-1.8, 1.74), (-2.10, 1.68), (-2.27, 1.36), (-2.29, 1.07)]
cab = side(rounded(top_line, [0, .12, .2, .3, .3, .2, .07, .1, 0], 4), -W + 0.004, W - 0.004)
cut(cab, side(rounded([(0.92, 1.0), (0.20, 1.62), (0.0, 1.69), (-0.5, 1.735), (-1.2, 1.73), (-1.8, 1.685), (-2.03, 1.63), (-2.2, 1.34), (-2.22, 1.0)], 0.05), -W + 0.055, W - 0.055))
w1 = [(0.70, 1.155), (0.20, 1.565), (-0.02, 1.635), (-0.40, 1.665), (-0.40, 1.155)]
w2 = [(-0.47, 1.155), (-0.47, 1.668), (-1.24, 1.655), (-1.24, 1.155)]
w3 = [(-1.31, 1.155), (-1.31, 1.652), (-1.72, 1.615), (-1.97, 1.36), (-1.93, 1.19)]
for w in (w1, w2, w3): cut(cab, side(rounded(w, 0.04), -2, 2))
cut(cab, front(rounded([(-0.78, 1.10), (0.78, 1.10), (0.76, 1.625), (-0.76, 1.625)], 0.06), 0.16, 1.5))
cut(cab, front(rounded([(-0.74, 1.20), (0.74, 1.20), (0.76, 1.60), (-0.76, 1.60)], 0.07), -2.6, -2.0))
done(cab, "paint", 0.010, 3, grid=0.10, shape=form, angle=38)
# Dark roof that seems to float
skin = side(rounded([(0.235, 1.688), (0.02, 1.750), (-0.5, 1.795), (-1.2, 1.790), (-1.8, 1.745), (-2.12, 1.69), (-2.30, 1.655), (-2.30, 1.675), (-2.1, 1.725), (-1.8, 1.775), (-1.2, 1.815), (-0.5, 1.82), (0.02, 1.772), (0.24, 1.702)], 0.02), -W + 0.03, W - 0.03)
done(skin, "plastic", 0.008, 2, grid=0.14, shape=form)
both(pipe([(W - 0.13, 1.76, -0.10), (W - 0.13, 1.85, -0.28), (W - 0.13, 1.85, -1.72), (W - 0.13, 1.76, -1.92)], 0.017, 10, 0.1), "chrome", shape=form)
for w in (w1, w2, w3): window(w, W - 0.012, form, 0.04, 0.014)
zf = lambda y: 1.02 - 0.76 * (y - 1.07) / 0.59 - 0.02
rows = [1.085, 1.27, 1.45, 1.64]
pane = bmesh.new(); grid_v = []
for y in rows: grid_v.append([pane.verts.new(B(x, y, zf(y) + 0.05 * (1 - (x / 0.8) ** 2))) for x in [i / 8 * 1.6 - 0.8 for i in range(9)]])
for a, b in zip(grid_v, grid_v[1:]):
    for i in range(8): pane.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
o = obj(pane); apply(o, "SOLIDIFY", thickness=0.006); done(o, "glass", shape=form)
done(quad([(-0.75, 1.19, -2.262), (0.75, 1.19, -2.262), (0.77, 1.61, -2.125), (-0.77, 1.61, -2.125)], 0.006), "glass", shape=form)
done(side([(-2.10, 1.685), (-2.36, 1.655), (-2.37, 1.675), (-2.10, 1.735)], -0.78, 0.78), "plastic", 0.008, shape=form)
for x in (-0.55, 0.10): done(pipe([(x, 1.075, zf(1.06) + 0.07), (x + 0.52, 1.13, zf(1.13) + 0.055)], 0.007, 5), "plastic", shape=form)

# --- nose: grille, slim lamps, skid plate
done(front(rounded([(-0.60, 0.51), (0.60, 0.51), (0.66, 0.70), (0.58, 0.85), (-0.58, 0.85), (-0.66, 0.70)], 0.05), 2.17, 2.215), "plastic", 0.006, shape=form)
for i in range(6): done(box(-0.60 + 0.05 * abs(i - 2.5) * 0.4, 0.60 - 0.05 * abs(i - 2.5) * 0.4, 0.545 + i * 0.053, 0.565 + i * 0.053, 2.21, 2.30), "steel", 0.006, grid=0.2, shape=form)
done(box(-0.20, 0.20, 0.625, 0.735, 2.325, 2.337), "plate", 0.003, shape=form)
for s in (-1, 1):
    x = lambda v: s * v
    done(front([(x(0.60), 0.80), (x(0.93), 0.83), (x(0.93), 0.915), (x(0.62), 0.885)], 2.12, 2.325), "plastic", 0.012, 2, grid=0.08, shape=form)
    done(front([(x(0.62), 0.855), (x(0.92), 0.885), (x(0.92), 0.905), (x(0.625), 0.876)], 2.2, 2.335), "headlight", 0.004, 1, grid=0.08, shape=form)
    for q in (0.68, 0.755, 0.83): done(box(x(q) - 0.026, x(q) + 0.026, 0.815 + (q - 0.6) * 0.1, 0.852 + (q - 0.6) * 0.1, 2.2, 2.332), "headlight", 0.006, 2, shape=form)
    done(front(rounded([(x(0.72), 0.50), (x(0.90), 0.52), (x(0.90), 0.60), (x(0.73), 0.60)], 0.015), 2.2, 2.395), "plastic", 0.01, shape=form)
    done(cyl((x(0.80), 0.553, 2.25), (x(0.80), 0.553, 2.405), 0.034, 18), "headlight", 0.006, shape=form)
done(side([(2.22, 0.36), (2.40, 0.47), (2.40, 0.50), (2.20, 0.41)], -0.52, 0.52), "chrome", 0.010, grid=0.2, shape=form)
done(front([(-0.62, 0.96), (0.62, 0.96), (0.60, 0.985), (-0.60, 0.985)], 2.1, 2.2), "plastic", 0.004, shape=form)

# --- tail: light bar, plate, skid plate
done(box(-0.86, 0.86, 0.985, 1.045, -2.365, -2.28), "taillight", 0.012, 2, grid=0.1, shape=form)
for s in (-1, 1):
    done(front([(s * 0.70, 0.89), (s * 0.90, 0.87), (s * 0.92, 1.07), (s * 0.72, 1.05)], -2.362, -2.2), "taillight", 0.014, 2, grid=0.08, shape=form)
    done(box(s * 0.80 - 0.07, s * 0.80 + 0.07, 0.915, 0.94, -2.372, -2.3), "indicator", 0.006, shape=form)
    done(box(s * 0.62 - 0.07, s * 0.62 + 0.07, 0.44, 0.49, -2.36, -2.2), "chrome", 0.016, 3, shape=form)
done(box(-0.26, 0.26, 0.745, 0.855, -2.372, -2.33), "plate", 0.004, shape=form)
done(box(-0.34, 0.34, 0.86, 0.885, -2.385, -2.33), "plastic", 0.008, shape=form)
done(side([(-2.24, 0.38), (-2.40, 0.50), (-2.38, 0.53), (-2.22, 0.43)], -0.46, 0.46), "chrome", 0.010, grid=0.2, shape=form)

# --- mirrors, handles
both(box(W - 0.09, W + 0.07, 1.13, 1.16, 0.60, 0.68), "plastic", 0.012, shape=lambda x, y, z: (x - 0.02, y, z))
m = side(rounded([(0.56, 1.13), (0.76, 1.15), (0.72, 1.27), (0.57, 1.28)], 0.03), W + 0.02, W + 0.215)
both(m, "paint", 0.025, 4)
both(quad([(W + 0.04, 1.15, 0.556), (W + 0.195, 1.15, 0.556), (W + 0.195, 1.265, 0.566), (W + 0.04, 1.265, 0.566)], 0.002), "chrome")
for z in (-0.20, -1.14): both(box(W - 0.02, W + 0.018, 0.965, 0.99, z - 0.10, z + 0.10), "paint", 0.010, 2, shape=form)

# --- inside and below
done(box(-W + 0.10, W - 0.10, 0.62, 0.66, -2.1, 0.9), "interior", shape=form)
cockpit(0.62, 1.05, 0.74)
for x in (-0.40, 0.40): seat(x, 0.70, 0.12, "interior", 0.5); seat(x, 0.72, -0.85, "interior", 0.5)
underbody(-1.95, 1.95, (AF, AR), TRACK, R, 0.36)

collect("body")
wheel(R, 0.28, 0.248, "split"); collect("wheel")
finish(sys.argv[-2], "meridian", None if sys.argv[-1] == "none" else sys.argv[-1], (AF, AR), TRACK, R)
