"""Kestrel: the rally buggy you win with six gold medals. A narrow tub in a roll cage, with the engine in the back."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

bpy.ops.wm.read_factory_settings(use_empty=True)
R, AF, AR, W, TRACK = 0.42, 1.42, -1.30, 0.68, 1.72
ease = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a))))


def form(x, y, z):
    """Narrow in front, so the wheels have room to turn, and round at the shoulders."""
    k = 1 - 0.30 * ease(0.45, 1.08, z) - 0.22 * ease(1.1, 2.1, z) - 0.24 * ease(0.62, 1.15, -z)
    k *= 1 - 0.10 * ((y - 0.80) / 0.35) ** 2 if y > 0.8 else 1 - 0.06 * ((0.80 - y) / 0.35) ** 2
    e = min(1, abs(x) / W)
    return x * k, y - 0.05 * e ** 2.5 * ease(0.85, 1.05, y), z - 0.12 * e ** 2 * ease(1.6, 2.05, z)


# --- tub: open sides, a high nose and a shoulder behind the seats
tub_line = [(-0.98, 0.46), (0.98, 0.46), (1.62, 0.54), (1.99, 0.65), (2.06, 0.76), (2.00, 0.87), (1.55, 1.00), (1.00, 1.09), (0.66, 1.10), (0.44, 0.92), (-0.28, 0.88), (-0.52, 1.10), (-0.98, 1.16)]
tub = side(rounded(tub_line, [.04, .1, .3, .08, .08, .1, .4, .1, .06, .2, .2, .2, .05], 5), -W, W)
cut(tub, side([(-0.90, 0.54), (0.90, 0.54), (0.90, 0.98), (0.70, 1.3), (-0.90, 1.3)], -W + 0.055, W - 0.055))
cut(tub, front(rounded([(-0.40, 0.665), (0.40, 0.665), (0.34, 0.80), (-0.34, 0.80)], 0.03), 1.90, 2.3))
g = 0.006
cut(tub, box(-1, 1, 0.99, 1.3, 1.02 - g, 1.02 + g), box(W - 0.02, 1, 0.55, 1.3, -0.52 - g, -0.52 + g), box(-1, -W + 0.02, 0.55, 1.3, -0.52 - g, -0.52 + g))
done(tub, "paint", 0.014, 3, grid=0.10, shape=form, angle=38)
done(box(-0.62, 0.62, 0.42, 0.475, -1.0, 1.0), "plastic", 0.02, 2, grid=0.2, shape=form)
both(side(rounded([(-0.95, 0.44), (0.86, 0.44), (0.80, 0.545), (-0.95, 0.545)], 0.03), W - 0.02, W + 0.022), "plastic", 0.012, 2, grid=0.12, shape=form)
# Rubber edge where you climb in
both(pipe([(W - 0.028, 1.085, 0.62), (W - 0.028, 0.93, 0.42), (W - 0.028, 0.885, -0.27), (W - 0.028, 1.09, -0.50)], 0.017, 8, 0.12), "rubber", shape=lambda x, y, z: form(x, min(y, 0.99) + (y - min(y, 0.99)) * 0.96, z))

# --- two stripes over the nose, and the number of medals it took
for s in (-1, 1): done(side(rounded([(1.05, 1.02), (1.06, 1.092), (1.55, 1.006), (1.93, 0.905), (1.90, 0.87)], [0, .02, .3, .02, 0], 5), s * 0.13 - 0.045, s * 0.13 + 0.045), "roofpaint", 0.004, 1, grid=0.09, shape=form)


def six(z, y, x, s):
    """A white disc with a 6, on the side of the car. It reads from front to back on the left side, and the other way on the right."""
    put = lambda o, m: done(o, m, 0.002, 1, shape=form)
    disc = lambda a, b, x0, x1: side(arc(z, y, a, 0, 360, 40)[:-1], *sorted((s * x0, s * x1)))
    put(disc(0.135, 0, x - 0.03, x + 0.006), "roofpaint")
    lo, hi = sorted((s * (x - 0.01), s * (x + 0.012)))
    put(side(arc(z, y - 0.032, 0.054, 0, 360, 28)[:-1] + arc(z, y - 0.032, 0.054, 0, -0.01, 1) + arc(z, y - 0.032, 0.027, 0, -359.9, 28), lo, hi), "plastic")
    # The stroke of the 6 starts on the side you read from.
    d = 1 if s > 0 else -1
    a = [(z + d * 0.054, y - 0.030), (z + d * 0.046, y + 0.030), (z + d * 0.010, y + 0.082), (z - d * 0.030, y + 0.092), (z - d * 0.030, y + 0.066), (z - d * 0.002, y + 0.058), (z + d * 0.020, y + 0.022), (z + d * 0.027, y - 0.030)]
    put(side(a, lo, hi), "plastic")


for s in (-1, 1): six(0.08, 0.70, W, s)

# --- wings over the wheels
for z, a0, a1, x0 in ((AF, 38, 158, 0.40), (AR, 22, 150, 0.40)):
    sheet = flare(z, R, 0.545, 0.572, x0, 1.0, a0, a1, 26)
    done(sheet, "paint", 0.009, 2, grid=0.12, angle=40)
    lip = flare(z, R, 0.530, 0.582, 0.985, 1.018, a0 - 2, a1 + 2, 26)
    m = mirror(lip); done(lip, "plastic", 0.008, 2); done(m, "plastic", 0.008, 2)
    other = flare(z, R, 0.545, 0.572, -1.0, -x0, a0, a1, 26)
    done(other, "paint", 0.009, 2, grid=0.12, angle=40)
    for q in (0.62, 0.90):
        t = math.radians(95)
        both(pipe([(0.36, 0.80, z - 0.10), (q, R + 0.545 * math.sin(t), z + 0.545 * math.cos(t))], 0.012, 6), "steel")
both(box(0.74, 0.99, 0.30, 0.64, AR - 0.545, AR - 0.53), "rubber", 0.004)

# --- engine and its cover
cover = side(rounded([(-0.94, 1.02), (-0.94, 1.17), (-1.35, 1.15), (-1.78, 1.02), (-1.80, 0.94)], [0, .04, .3, .06, .02], 5), -0.46, 0.46)
done(cover, "paint", 0.014, 3, grid=0.12, shape=lambda x, y, z: (x * (1 - 0.22 * ease(1.0, 1.85, -z)), y - 0.05 * (x / 0.46) ** 2, z))
for i in range(5):
    z = -1.10 - i * 0.11
    done(side([(z, 1.12 - i * 0.022), (z + 0.055, 1.12 - i * 0.022), (z + 0.03, 1.185 - i * 0.027), (z + 0.01, 1.185 - i * 0.027)], -0.27, 0.27), "plastic", 0.004)
done(box(-0.30, 0.30, 0.50, 0.94, -1.72, -0.98), "steel", 0.04, 3)
for s in (-1, 1):
    for i in range(3): done(pipe([(s * 0.28, 0.82, -1.16 - i * 0.17), (s * 0.40, 0.80, -1.20 - i * 0.17), (s * 0.40, 0.66, -1.42 - i * 0.12), (s * 0.30, 0.64, -1.80)], 0.024, 8, 0.07), "chrome")
    done(cyl((s * 0.22, 0.66, -1.76), (s * 0.22, 0.78, -2.02), 0.062, 20), "chrome", 0.010)
    done(cyl((s * 0.22, 0.776, -2.012), (s * 0.22, 0.785, -2.03), 0.046, 18), "plastic")
    # Air intakes behind the seats
    done(side(rounded([(-0.56, 0.98), (-0.50, 1.24), (-0.86, 1.28), (-1.12, 1.10), (-1.12, 1.0)], 0.04), *sorted((s * 0.42, s * 0.62))), "paint", 0.022, 3, grid=0.1, shape=lambda x, y, z: (x * (1 - 0.18 * ease(0.6, 1.12, -z)), y, z))
    done(front(rounded([(s * 0.445, 1.01), (s * 0.595, 1.01), (s * 0.595, 1.215), (s * 0.445, 1.215)], 0.03), -0.56, -0.515), "plastic", 0.006)

# --- roll cage
tube = lambda pts, r=0.027, bend=0.10, n=10: done(pipe(pts, r, n, bend), "steel")
for s in (-1, 1):
    tube([(s * 0.50, 1.02, 0.96), (s * 0.455, 1.72, 0.34), (s * 0.455, 1.79, 0.10), (s * 0.475, 1.80, -0.68), (s * 0.475, 1.12, -1.60), (s * 0.40, 0.92, -1.90)], bend=0.12)
    tube([(s * 0.60, 0.86, -0.66), (s * 0.57, 1.30, -0.69), (s * 0.475, 1.80, -0.70)])
    tube([(s * 0.525, 1.18, 0.80), (s * 0.63, 1.16, 0.40), (s * 0.63, 1.17, -0.40), (s * 0.585, 1.18, -0.68)], 0.021, 0.10)
    tube([(s * 0.63, 1.165, -0.10), (s * 0.60, 0.94, 0.46)], 0.018)
    tube([(s * 0.475, 1.42, -1.20), (s * 0.565, 1.02, -0.74)], 0.019)
for a, b in (((0.455, 1.745, 0.30), (-0.455, 1.745, 0.30)), ((0.475, 1.80, -0.69), (-0.475, 1.80, -0.69)), ((0.475, 1.12, -1.60), (-0.475, 1.12, -1.60)), ((0.40, 0.92, -1.90), (-0.40, 0.92, -1.90)), ((0.575, 1.24, -0.69), (-0.575, 1.24, -0.69))): tube([a, b], 0.023)
tube([(0.56, 1.24, -0.69), (-0.46, 1.78, -0.69)], 0.019); tube([(-0.56, 1.24, -0.69), (0.46, 1.78, -0.69)], 0.019)

# --- roof with a scoop, and a bar with lamps
roof = side(rounded([(0.27, 1.775), (0.24, 1.815), (-0.20, 1.850), (-0.74, 1.838), (-0.76, 1.81), (-0.2, 1.822), (0.2, 1.79)], [0, .02, .3, .02, 0, .2, 0], 5), -0.47, 0.47)
done(roof, "paint", 0.006, 2, grid=0.10, shape=lambda x, y, z: (x, y - 0.028 * (x / 0.47) ** 2, z))
scoop = side(rounded([(0.02, 1.835), (0.0, 1.930), (-0.20, 1.945), (-0.64, 1.850), (-0.64, 1.83)], [0, .02, .15, .05, 0], 5), -0.15, 0.15)
done(scoop, "paint", 0.018, 3, grid=0.1, shape=lambda x, y, z: (x * (1 - 0.25 * ease(0.1, 0.64, -z)), y, z))
done(front(rounded([(-0.12, 1.852), (0.12, 1.852), (0.12, 1.915), (-0.12, 1.915)], 0.015), 0.0, 0.022), "plastic", 0.003)
done(box(-0.44, 0.44, 1.845, 1.935, 0.255, 0.335), "plastic", 0.018, 3)
for i in range(6): done(cyl((-0.355 + i * 0.142, 1.89, 0.32), (-0.355 + i * 0.142, 1.89, 0.348), 0.036, 18), "headlight", 0.006)
both(box(0.36, 0.40, 1.79, 1.86, 0.26, 0.30), "steel", 0.006)

# --- windscreen, low enough to look over
zf = lambda y: 0.955 - 0.62 * (y - 1.02) / 0.70
done(quad([(-0.445, 1.10, zf(1.10)), (0.445, 1.10, zf(1.10)), (0.425, 1.70, zf(1.70)), (-0.425, 1.70, zf(1.70))], 0.006), "glass", grid=0.2)
done(pipe([(0.0, 1.085, zf(1.085) + 0.04), (0.28, 1.17, zf(1.17) + 0.022)], 0.007, 5), "plastic")

# --- nose: lamps, grille, guard and tow hooks
done(box(-0.44, 0.44, 0.65, 0.81, 1.82, 1.90), "plastic", grid=0.15, shape=form)
for i in range(3): done(box(-0.42, 0.42, 0.685 + i * 0.038, 0.700 + i * 0.038, 1.89, 1.985), "steel", 0.004, grid=0.12, shape=form)
for s in (-1, 1):
    done(cyl((s * 0.255, 0.955, 1.66), (s * 0.255, 0.935, 1.90), 0.082, 26), "plastic", 0.014)
    done(cyl((s * 0.255, 0.936, 1.885), (s * 0.255, 0.934, 1.912), 0.078, 26), "chrome", 0.006)
    done(cyl((s * 0.255, 0.935, 1.90), (s * 0.255, 0.933, 1.925), 0.066, 26, 0.058), "headlight", 0.008)
    done(box(s * 0.255 - 0.05, s * 0.255 + 0.05, 0.835, 0.858, 1.90, 1.965), "indicator", 0.006)
    tube([(s * 0.26, 0.56, 1.72), (s * 0.27, 0.58, 2.06), (s * 0.25, 0.84, 2.11), (0, 0.86, 2.12)], 0.021, 0.08)
    done(pipe([(s * 0.16, 0.57, 2.06), (s * 0.16, 0.57, 2.13), (s * 0.10, 0.57, 2.13), (s * 0.10, 0.57, 2.06)], 0.012, 8, 0.03), "indicator")
tube([(-0.27, 0.585, 2.06), (0.27, 0.585, 2.06)], 0.021)
done(side([(1.40, 0.47), (1.72, 0.50), (2.10, 0.62), (2.10, 0.645), (1.70, 0.53), (1.40, 0.50)], -0.27, 0.27), "chrome", 0.006)
done(box(-0.15, 0.15, 0.70, 0.775, 2.112, 2.12), "plate", 0.003)

# --- wishbones, springs and drive shafts
for s in (-1, 1):
    for z in (AF, AR):
        hub = (s * 0.74, R - 0.04, z); top = (s * 0.74, R + 0.17, z)
        for q in (-0.20, 0.20):
            tube([(s * 0.33, 0.50, z + q), hub], 0.020, n=8); tube([(s * 0.35, 0.72, z + q * 0.8), top], 0.015, n=8)
        done(cyl((s * 0.71, R - 0.06, z), (s * 0.71, R + 0.19, z), 0.034, 12), "steel", 0.008)
        done(cyl((s * 0.62, 0.47, z - 0.06), (s * 0.42, 0.95, z - 0.06), 0.024, 10), "chrome")
        a, b = Vector((s * 0.61, 0.50, z - 0.06)), Vector((s * 0.44, 0.90, z - 0.06)); d = (b - a).normalized(); u = d.cross(Vector((0, 0, 1))).normalized(); v = d.cross(u)
        coil = [a.lerp(b, i / 42) + (u * math.cos(i / 7 * math.tau) + v * math.sin(i / 7 * math.tau)) * 0.050 for i in range(43)]
        done(pipe([tuple(p) for p in coil], 0.0105, 5, 0.004), "indicator")
        done(cyl((s * 0.16, 0.50, z), (s * 0.74, R, z), 0.024, 10), "steel")
    done(cyl((s * 0.02, 0.52, AF), (s * 0.18, 0.52, AF), 0.10, 14), "steel", 0.02)

# --- tail
done(box(-0.42, 0.42, 0.86, 0.985, -1.945, -1.895), "plastic", 0.014, 2)
for s in (-1, 1):
    done(box(s * 0.325 - 0.07, s * 0.325 + 0.07, 0.885, 0.96, -1.962, -1.93), "taillight", 0.010, 2)
    done(box(s * 0.205 - 0.032, s * 0.205 + 0.032, 0.885, 0.96, -1.962, -1.93), "indicator", 0.008)
    tube([(s * 0.40, 0.90, -1.88), (s * 0.40, 0.56, -1.94), (s * 0.30, 0.48, -1.70)], 0.021, 0.08)
tube([(-0.40, 0.57, -1.94), (0.40, 0.57, -1.94)], 0.021)
done(box(-0.145, 0.145, 0.878, 0.967, -1.957, -1.945), "plate", 0.003)
done(pipe([(-0.45, 1.10, -1.62), (-0.47, 1.70, -1.70), (-0.47, 2.10, -1.80)], 0.0065, 6), "plastic")
done(quad([(-0.47, 2.10, -1.80), (-0.47, 1.97, -1.768), (-0.485, 2.00, -1.96), (-0.485, 2.06, -1.975)], 0.004), "indicator")

# --- mirrors
both(pipe([(0.50, 1.24, 0.75), (0.66, 1.30, 0.72)], 0.010, 8), "plastic")
both(box(0.63, 0.78, 1.25, 1.36, 0.68, 0.735), "paint", 0.022, 3)
both(quad([(0.645, 1.265, 0.676), (0.765, 1.265, 0.676), (0.765, 1.345, 0.676), (0.645, 1.345, 0.676)], 0.002), "chrome")

# --- inside
done(box(-0.56, 0.56, 0.535, 0.56, -0.88, 0.88), "interior", shape=form)
cockpit(0.58, 1.03, 0.46)
for x in (-0.29, 0.29):
    seat(x, 0.58, -0.22, "leather", 0.42)
    for q in (-0.08, 0.08): done(quad([(x + q - 0.022, 0.80, 0.0), (x + q + 0.022, 0.80, 0.0), (x + q + 0.022, 1.22, -0.36), (x + q - 0.022, 1.22, -0.36)], 0.006), "taillight")
done(cyl((0.0, 0.62, 0.18), (0.0, 0.86, 0.13), 0.013, 8), "chrome"); done(cyl((0.0, 0.85, 0.133), (0.0, 0.90, 0.122), 0.026, 12), "plastic", 0.01)
done(cyl((-0.02, 0.60, -0.60), (-0.02, 0.98, -0.62), 0.06, 16), "taillight", 0.014)

body = collect("body")
wheel(R, 0.29, 0.228, "split"); w = collect("wheel")
# The spare lies in the cage, on top of the engine.
spare = w.copy(); spare.data = w.data.copy(); sc = bpy.context.scene; sc.collection.objects.link(spare); spare.name = "spare"
spare.matrix_world = Matrix.Translation(B(0, 1.315, -1.30)) @ Matrix.Rotation(math.radians(-17), 4, "X") @ Matrix.Rotation(math.radians(-90), 4, "Y")
finish(sys.argv[-2], "kestrel", None if sys.argv[-1] == "none" else sys.argv[-1], (AF, AR), TRACK, R)
