"""Builds the night-lake artwork of the Gallery room from an upscaled crop of the wisteria-moon concept.

usage: python scripts/build-gallery-night.py <folder with lake4.png>
(4x upscale of anime-corridors-7dd2/wisteria-moon.png, crop 230,240-452,540)
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

SRC = sys.argv[1]
OUT = 'public/textures/gallery/night'
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)
lake = np.asarray(Image.open(f'{SRC}/lake4.png').convert('RGB')).astype(np.float32)


def save(name, rgb, alpha=None, quality=88):
    arr = np.clip(rgb, 0, 255).astype(np.uint8)
    if alpha is not None:
        arr = np.dstack([arr, np.clip(alpha * 255, 0, 255).astype(np.uint8)])
    Image.fromarray(arr).save(f'{OUT}/{name}.webp', quality=quality, method=6)
    print(name, arr.shape, os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB')


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bleed(rgb, alpha, floor=0.6):
    """Colour of the nearest solid pixel under soft edges, so no sky-coloured fringe is left."""
    idx = nd.distance_transform_edt(alpha < floor, return_distances=False, return_indices=True)
    return rgb[idx[0], idx[1]]


# ---------------------------------------------------------------- far shore: 128 degrees, 24 px per degree
W, H, TOP = 3072, 480, 406  # bottom row = waterline (886 in the painting)
xs, ys = np.arange(W), np.arange(H)[:, None]
SX0, SX1 = 298, 868
AT = 1536 + 348 - (707 - SX0)  # the pagoda stands 14.5 degrees to the right, between two scrolls
RIDGE = [(298, 623), (350, 609), (378, 595), (398, 594), (430, 585), (460, 574), (500, 557), (530, 542), (555, 534),
         (580, 522), (600, 516), (620, 507), (645, 497), (662, 489), (672, 488), (690, 497), (715, 508), (742, 517),
         (800, 535), (840, 549), (868, 538)]
MX = 1210  # mirrored copy of the cherry shore, x = MX - (src - 298)


def noise(scale, amp, seed):
    r = np.random.default_rng(seed)
    pts = r.uniform(-1, 1, int(W / scale) + 4)
    return np.interp(xs / scale, np.arange(len(pts)), pts) * amp


main = [(0, 90), (150, 60), (330, 125), (470, 170), (640, 120)]
main += [(MX - (x - 298), y - TOP) for x, y in reversed(RIDGE) if x <= 600]
main += [(1310, 196), (1400, 186)]
main += [(AT + x - SX0, y - TOP) for x, y in RIDGE]
main += [(2170, 95), (2300, 60), (2480, 130), (2660, 78), (2860, 126), (3071, 80)]
main_y = np.interp(xs, *zip(*main)) + noise(26, 3, 1) + noise(9, 1.2, 2)
far_y = 128 + noise(260, 40, 3) + noise(70, 16, 4) + noise(16, 3, 5)
near_y = 250 + noise(210, 34, 6) + noise(52, 11, 7) + noise(14, 2.5, 8)
wood_y = 322 + noise(120, 22, 9) + 9 * np.abs(np.sin(xs * 0.071 + noise(60, 2, 10))) * -1 + noise(11, 5, 11)


def paint(ridge, top, bottom, depth, streaks=0.0, seed=0):
    t = np.clip((ys - ridge) / depth, 0, 1)[..., None]
    col = np.array(top, np.float32) * (1 - t) + np.array(bottom, np.float32) * t
    if streaks:
        layer = Image.new('L', (W, H), 0)
        d = ImageDraw.Draw(layer)
        r = np.random.default_rng(seed)
        for _ in range(90):
            x = r.uniform(0, W)
            y = ridge[int(x)] + r.uniform(4, 50)
            length, side = r.uniform(30, 110), r.choice([-1, 1])
            pts = [(x + side * length * k, y + length * 0.62 * k ** 1.25) for k in np.linspace(0, 1, 9)]
            d.line(pts, fill=int(r.uniform(60, 190)), width=2)
        col += np.asarray(layer.filter(ImageFilter.GaussianBlur(1.1)), np.float32)[..., None] / 255 * streaks
    edge = np.exp(-np.clip(ys - ridge, 0, None) / 2.2)[..., None]
    return col + edge * 16, np.clip(ys - ridge + 0.5, 0, 1)


rgb = np.zeros((H, W, 3), np.float32)
alpha = np.zeros((H, W), np.float32)
for ridge, top, bottom, depth, streaks in [
    (far_y, (92, 104, 214), (140, 132, 236), 130, 0),
    (main_y, (32, 78, 154), (74, 122, 204), 210, 34),
    (near_y, (24, 62, 124), (54, 104, 184), 130, 26),
    (wood_y, (24, 46, 90), (17, 32, 68), 120, 0),
]:
    col, a = paint(ridge, top, bottom, depth, streaks, int(depth))
    rgb = rgb * (1 - a[..., None]) + col * a[..., None]
    alpha = np.maximum(alpha, a)
# mist above the water
mist = np.exp(-((ys - 438) / 26.0) ** 2)[..., None] * 0.28
rgb = rgb * (1 - mist) + np.array([70, 92, 168], np.float32) * mist
shore_y = 462 + noise(90, 6, 12) + noise(12, 2, 13)
col, a = paint(shore_y, (24, 40, 80), (14, 24, 54), 26)
rgb = rgb * (1 - a[..., None]) + col * a[..., None]

# blossoming trees cut from the painting
crop = lake[745:884, 325:612]
pink = smooth(8, 52, crop[..., 0] - crop[..., 1]) * smooth(95, 150, crop[..., 2]) * smooth(80, 125, crop[..., 0])
warm = crop[..., 0] - crop[..., 2]
pink *= 1 - smooth(0, 26, warm)
lab, n = nd.label(pink > 0.35)
size = nd.sum(np.ones_like(lab), lab, range(1, n + 1))
pink *= np.isin(lab, np.flatnonzero(size > 260) + 1)
pink = nd.gaussian_filter(pink, 0.7)
tree = bleed(crop, pink)


def soft_sides(a, w=34):
    fx = np.minimum(np.arange(a.shape[1]), np.arange(a.shape[1])[::-1]) + nd.gaussian_filter(rng.uniform(-60, 60, a.shape), 5)
    return a * smooth(0, w, fx) * smooth(0, 6, np.arange(a.shape[0]))[:, None]


stamps = [(tree[:, :150], soft_sides(pink[:, :150])), (tree[:, 118:], soft_sides(pink[:, 118:]))]


def stamp(k, x, base, scale, flip, shade):
    t, a = stamps[k]
    if flip:
        t, a = t[:, ::-1], a[:, ::-1]
    size = (int(t.shape[1] * scale), int(t.shape[0] * scale))
    t = np.asarray(Image.fromarray(t.astype(np.uint8)).resize(size, Image.LANCZOS), np.float32)
    a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize(size, Image.LANCZOS), np.float32) / 255
    t = t * shade + np.array([40, 62, 140]) * (1 - shade)
    y0 = base - size[1]
    x0 = max(0, x)
    x1 = min(W, x + size[0])
    if x1 <= x0:
        return
    part = a[:, x0 - x:x1 - x, None]
    rgb[y0:base, x0:x1] = rgb[y0:base, x0:x1] * (1 - part) + t[:, x0 - x:x1 - x] * part


for x in range(-60, W, 74):
    stamp(rng.integers(2), x + int(rng.integers(-24, 24)), 452 + int(rng.integers(-6, 6)), rng.uniform(0.45, 0.7), rng.random() < .5, 0.62)
for x in range(-40, W, 210):
    stamp(rng.integers(2), x + int(rng.integers(-60, 60)), 477 + int(rng.integers(-4, 3)), rng.uniform(0.75, 1.05), rng.random() < .5, 0.92)

# lamps along the shore
lamps = np.zeros((H, W), np.float32)
for _ in range(120):
    lamps[int(rng.uniform(424, 466)), int(rng.uniform(0, W))] = rng.uniform(0.5, 1)
glow = nd.gaussian_filter(lamps, 1.5) * 13 + nd.gaussian_filter(lamps, 7) * 90
rgb += np.clip(glow, 0, 1.2)[..., None] * np.array([235, 150, 62], np.float32)

# the painted shore itself, feathered into the generated one
strip = lake[TOP:TOP + H, SX0:SX1]
sw = SX1 - SX0
sx = np.arange(sw)
wis_clear = smooth(0, 60, sx)
right = 1 - smooth(sw - 70, sw - 4, sx)
mask = (wis_clear * right)[None, :] * np.clip(ys - main_y[AT:AT + sw] - 0.5, 0, 1)
rgb[:, AT:AT + sw] = rgb[:, AT:AT + sw] * (1 - mask[..., None]) + strip * mask[..., None]
part = lake[TOP:TOP + H, SX0:592][:, ::-1]
pw = part.shape[1]
px = np.arange(pw)
at = MX - pw + 1
mask = (smooth(0, 60, px) * (1 - smooth(pw - 60, pw, px)))[None, :] * np.clip(ys - main_y[at:at + pw] - 0.5, 0, 1)
rgb[:, at:at + pw] = rgb[:, at:at + pw] * (1 - mask[..., None]) + part * mask[..., None]
save('shore', bleed(rgb, alpha, 0.9), alpha, 90)

# ---------------------------------------------------------------- moon
cx, cy, r, big = 642, 207, 133, 384
moon = Image.fromarray(lake.astype(np.uint8)).crop((cx - r - 2, cy - r - 2, cx + r + 2, cy + r + 2)).resize((big, big), Image.LANCZOS)
yy, xx = np.mgrid[0:big, 0:big]
d = np.hypot(xx - big / 2 + .5, yy - big / 2 + .5)
edge = (big / 2) * r / (r + 2)
a = np.clip(edge - 2 - d, 0, 1.5) / 1.5
moon = np.asarray(moon, np.float32)
save('moon', bleed(moon, (d < edge - 6).astype(np.float32)), a)

# ---------------------------------------------------------------- clouds: one strip that repeats sideways
cw, ch = 2048, 384
acc = np.zeros((ch, cw, 3), np.float32)
acc_a = np.zeros((ch, cw), np.float32)
pieces = [(438, 402, 748, 486), (728, 340, 868, 424), (412, 303, 556, 362), (336, 466, 516, 508)]


def cloud(k, x, y, scale, flip, strength=1.0):
    x0, y0, x1, y1 = pieces[k]
    c = lake[y0:y1, x0:x1]
    a = smooth(140, 218, c[..., 0])
    h, w = a.shape
    fx = np.minimum(np.arange(w), np.arange(w)[::-1])
    fy = np.minimum(np.arange(h), np.arange(h)[::-1])[:, None]
    a = a * smooth(0, 40 if k == 1 else 16, fx) * smooth(0, 14, fy)
    c = bleed(c, a, 0.4)
    if flip:
        c, a = c[:, ::-1], a[:, ::-1]
    size = (int(w * scale), int(h * scale * 0.95))
    c = np.asarray(Image.fromarray(c.astype(np.uint8)).resize(size, Image.BICUBIC), np.float32)
    a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize(size, Image.BICUBIC), np.float32) / 255 * strength
    cols = (np.arange(size[0]) + x) % cw
    rows = np.arange(size[1]) + y
    keep = rows < ch
    ix = np.ix_(rows[keep], cols)
    a, c = a[keep], c[keep]
    na = a + acc_a[ix] * (1 - a)
    acc[ix] = (c * a[..., None] + acc[ix] * (acc_a[ix] * (1 - a))[..., None]) / np.maximum(na, 1e-4)[..., None]
    acc_a[ix] = na


for args in [(0, 60, 210, 1.7, False), (1, 640, 60, 1.9, False), (0, 900, 250, 1.4, True), (2, 480, 20, 1.5, False, .8),
             (3, 700, 290, 1.7, False, .9), (0, 1330, 110, 1.9, False), (1, 1200, 20, 1.3, True, .8), (3, 1500, 300, 1.8, True, .9),
             (2, 1840, 60, 1.6, True, .9), (0, 1720, 230, 1.3, True)]:
    cloud(*args)
save('clouds', bleed(acc, acc_a, 0.3), acc_a)

# ---------------------------------------------------------------- wisteria: 4 hanging clusters side by side
CW, CH, SS = 192, 640, 2


def lerp(a, b, t):
    return tuple(int(p + (q - p) * t) for p, q in zip(a, b))


def petal(size, tone):
    """One drooping petal, stalk at the top centre; tone 0 = deep violet, 1 = lit by the moon."""
    n = max(12, int(size))
    v, u = np.mgrid[0:n, 0:n] / (n - 1)
    u = u * 2 - 1
    half = 0.86 * np.sin(np.pi * np.clip(v, 0, 1) ** 1.35) ** 0.62 * (0.35 + 0.65 * v ** 0.6)
    inside = half - np.abs(u)
    a = np.clip(inside * n / 3, 0, 1)
    dark, mid, lit = [np.array(c, np.float32) for c in [(112, 44, 214), (206, 130, 250), (255, 226, 255)]]
    light = np.clip(tone * 0.75 + 0.5 * v - 0.28 - 0.25 * u, 0, 1)[..., None]
    col = np.where(light < 0.5, dark + (mid - dark) * light * 2, mid + (lit - mid) * (light * 2 - 1))
    col = col * (1 - 0.35 * np.exp(-(u * 7) ** 2)[..., None] * (1 - v[..., None])) # crease
    rim = np.clip(1 - inside * n / 7, 0, 1)[..., None]
    col = col + (np.array([124, 40, 222]) - col) * rim * 0.75
    return Image.fromarray(np.dstack([np.clip(col, 0, 255), a * 255]).astype(np.uint8), 'RGBA')


def cluster(seed, width, length):
    r = np.random.default_rng(seed)
    w, h = CW * SS, CH * SS
    img = Image.new('RGBA', (w, h), (120, 50, 220, 0))
    bend = lambda t: w / 2 + np.sin(t * 3.1 + seed) * 9 * SS * t
    d = ImageDraw.Draw(img)
    pts = [(bend(t), t * length * h) for t in np.linspace(0, 0.97, 40)]
    d.line(pts, fill=(84, 38, 132, 255), width=3 * SS)
    items = []
    count = int(150 * length)
    for i in range(count):
        t = (i + r.uniform(0, 1)) / count
        taper = np.sin(np.pi * min(1, (t * 0.86 + 0.16)) ** 0.8) ** 0.75
        layer = i % 3
        side = 1 if (i // 3 + layer) % 2 else -1
        spread = width * taper * [r.uniform(0.2, 0.85), r.uniform(0.6, 1.12), r.uniform(-0.25, 0.6)][layer]
        items.append((layer, t, side * spread, taper))
    for layer in (0, 1, 2):
        for _, t, off, taper in sorted([k for k in items if k[0] == layer], key=lambda k: -k[1]):
            size = (17 + 37 * taper) * SS * r.uniform(0.85, 1.12) * (0.88 if layer == 0 else 1)
            tone = [0.12, 0.62, 0.86][layer] + r.uniform(-0.16, 0.16)
            p = petal(size, tone)
            if r.random() < .5:
                p = p.transpose(Image.FLIP_LEFT_RIGHT)
            angle = np.clip(off / width, -1, 1) * 62 + r.uniform(-12, 12)
            canvas = Image.new('RGBA', (p.width * 2, p.height * 2), (160, 80, 235, 0))
            canvas.paste(p, (p.width // 2, p.height))
            canvas = canvas.rotate(angle, Image.BICUBIC)
            x = bend(t) + off * SS * 0.42 - canvas.width / 2
            y = t * length * h * 0.93 - canvas.height / 2 + 4 * SS
            img.alpha_composite(canvas, (int(np.clip(x, 0, w - canvas.width)), int(np.clip(y, 0, h - canvas.height))))
    return img.resize((CW, CH), Image.LANCZOS)


atlas = np.concatenate([np.asarray(cluster(*c), np.float32) for c in [(1, 74, 1.0), (2, 62, 0.86), (3, 80, 0.94), (5, 54, 0.72)]], 1)
save('wisteria', bleed(atlas[..., :3], atlas[..., 3] / 255, 0.6), atlas[..., 3] / 255)

# ---------------------------------------------------------------- the owner's project pictures
for src, name in [('neurobase', 'neurobase'), ('rag', 'rag'), ('task-manager', 'task-manager')]:
    img = Image.open(f'public/images/{src}.png').convert('RGB').resize((768, 768), Image.LANCZOS)
    img.save(f'{OUT}/project_{name}.webp', quality=86, method=6)
