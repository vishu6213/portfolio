"""Shadow map of sakura branches in front of a window: red = near branch (crisper), green = far ones (soft)."""
import math, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
W, H, S = 1024, 512, 3

def flower(d, x, y, r, rnd):
    a0, squash = rnd.random() * 6.28, rnd.uniform(0.45, 1.0)
    tilt = rnd.random() * 3.14
    ct, st = math.cos(tilt), math.sin(tilt)
    pts = []
    for i in range(60):                                  # five notched petals, seen at an angle
        a = i / 60 * 6.283
        k = abs(math.cos(a * 2.5))
        rr = r * (0.34 + 0.66 * k ** 0.55 - 0.16 * max(0, k - 0.93) / 0.07)
        px, py = rr * math.cos(a + a0), rr * math.sin(a + a0) * squash
        pts.append((x + px * ct - py * st, y + px * st + py * ct))
    d.polygon(pts, fill=rnd.randint(135, 200))

def leaf(d, x, y, r, a, rnd):
    w = r * rnd.uniform(0.22, 0.36); c, s = math.cos(a), math.sin(a)
    pts = [(t, w * math.sin(math.pi * t ** 0.8)) for t in np.linspace(0, 1, 12)]
    pts = [(t * r, p) for t, p in pts] + [(t * r, -p) for t, p in reversed(pts)]
    d.polygon([(x + u * c - v * s, y + u * s + v * c) for u, v in pts], fill=rnd.randint(150, 215))

def grow(d, x, y, a, length, width, depth, rnd, size):
    steps = max(5, int(length / (16 * S)))
    for i in range(steps):
        a += rnd.gauss(0, 0.075) + 0.012 * math.cos(a)     # a little weight pulls it down
        nx, ny = x + math.cos(a) * length / steps, y + math.sin(a) * length / steps
        w = width * (1 - 0.65 * i / steps)
        d.line((x, y, nx, ny), fill=235, width=max(1, int(w)))
        x, y = nx, ny
        if depth and i > 1 and rnd.random() < 0.20:
            grow(d, x, y, a + rnd.choice((-1, 1)) * rnd.uniform(0.4, 0.95), length * rnd.uniform(0.32, 0.55), w * 0.6, depth - 1, rnd, size)
        if depth <= 1 and rnd.random() < 0.42:
            b = a + rnd.choice((-1, 1)) * rnd.uniform(0.6, 1.5); o = size * rnd.uniform(0.6, 1.7)
            fx, fy = x + math.cos(b) * o, y + math.sin(b) * o
            d.line((x, y, fx, fy), fill=190, width=2)
            if rnd.random() < 0.68: flower(d, fx, fy, size * rnd.uniform(0.7, 1.1), rnd)
            else: leaf(d, fx, fy, size * rnd.uniform(1.5, 2.3), b, rnd)
    if depth == 0: flower(d, x, y, size * 0.8, rnd)

def layer(branches, blur):
    im = Image.new('L', (W * S, H * S)); d = ImageDraw.Draw(im)
    for seed, x, y, a, length, width, size in branches:
        grow(d, x * S, y * S, a, length * S, width * S, 2, random.Random(seed), size * S)
    return np.asarray(im.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(blur))).astype(np.float32)

near = layer([(3, 1050, 20, 3.0, 520, 8, 15), (43, 1040, 160, 2.86, 300, 6, 14)], 1.5)
far = layer([(1, 1040, 26, 3.0, 400, 7, 16), (41, 1040, 190, 2.9, 220, 5, 15)], 3.4)[:, ::-1]
img = np.dstack([near, far, np.zeros_like(near)])
Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(sys.argv[1], quality=88, subsampling=0)
