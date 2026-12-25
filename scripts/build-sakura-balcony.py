# Art for the open balcony side of the corridor (sky, mountains, sakura, railing, curtain, crane)
import math, random, pathlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from rembg import remove, new_session

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/textures/corridor/sakura'
random.seed(11); rng = np.random.default_rng(11)
INK = (58, 28, 16)
save = lambda im, n, q=90: im.save(OUT / f'{n}.webp', 'WEBP', quality=q, method=4)

def noise(w, h, cw, ch):
    a = (rng.random((h // ch + 2, w // cw + 2)) * 255).astype(np.uint8)
    return np.asarray(Image.fromarray(a).resize((w, h), Image.BICUBIC), float) / 255 - .5

def grad(w, h, stops):
    ys = np.linspace(0, 1, h)
    cols = np.stack([np.interp(ys, [s[0] for s in stops], [s[1][c] for s in stops]) for c in range(3)], 1)
    return Image.fromarray(np.repeat(cols[:, None, :], w, 1).astype(np.uint8))

def blossom(d, x, y, r, col):
    rot = random.random() * 6.28
    for k in range(5):
        t = rot + k * 1.2566
        cx, cy = x + math.cos(t) * r * .6, y + math.sin(t) * r * .6
        d.ellipse([cx - r * .55, cy - r * .55, cx + r * .55, cy + r * .55], fill=col)
    d.ellipse([x - r * .22, y - r * .22, x + r * .22, y + r * .22], fill=(206, 66, 108, 255))

PINK = [(236, 130, 165, 255), (246, 160, 188, 255), (252, 188, 208, 255), (255, 214, 226, 255)]

def cluster(d, x, y, rx, ry, n, r):
    """anime foliage: darker underside, light top"""
    pts = sorted(((random.gauss(x, rx), random.gauss(y, ry)) for _ in range(n)), key=lambda p: -p[1])
    for px, py in pts:
        k = max(0, min(3, int(2 - (py - y) / max(ry, 1) * 1.1 + random.uniform(-.6, .9))))
        blossom(d, px, py, r * random.uniform(.7, 1.3), PINK[k])

# ---------- far view: sky, big clouds, blue mountains, green hills, sakura forest ----------
W, H = 4096, 2048
v = grad(W, H, [(0, (74, 158, 232)), (.2, (132, 196, 244)), (.37, (232, 240, 244)), (1, (232, 240, 244))])

def clouds(base, cx, cy, s):
    """soft cumulus: lavender-blue belly, white crown, feathered edges"""
    mask = Image.new('L', (W, H), 0); d = ImageDraw.Draw(mask)
    for _ in range(90):
        x = cx + random.gauss(0, s * 1.0); spread = max(0, 1 - abs(x - cx) / (s * 2.6))
        y = cy - random.uniform(0, s * 1.05) * spread
        r = random.uniform(s * .12, s * .34) * (.55 + spread * .6)
        d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    d.rectangle([0, cy + s * .2, W, H], fill=0)
    mask = mask.filter(ImageFilter.GaussianBlur(6))
    body = grad(W, H, [(0, (255, 255, 255)), (max(0, (cy - s * .55) / H), (255, 253, 250)), (min(1, (cy + s * .25) / H), (176, 201, 238)), (1, (176, 201, 238))])
    body = np.asarray(body, float) + noise(W, H, 40, 26)[..., None] * 22
    base.paste(Image.fromarray(np.clip(body, 0, 255).astype(np.uint8)), (0, 0), mask)

for cx, cy, s in [(500, 580, 250), (1750, 660, 200), (2900, 560, 300), (3750, 660, 180), (1150, 330, 100), (2350, 260, 80)]:
    clouds(v, cx, cy, s)

def ridge(base_y, amp, freq, col, col2, seed, tex=18):
    r = random.Random(seed)
    xs = np.arange(0, W + 8, 8)
    y = np.full(xs.shape, base_y, float)
    for k, a in [(1, 1), (2.3, .5), (5.1, .22), (11, .09)]:
        ph = r.random() * 6.28
        y -= amp * a * np.abs(np.sin(xs / W * math.pi * freq * k + ph))
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).polygon([(0, H)] + [(float(x), float(yy)) for x, yy in zip(xs, y)] + [(W, H)], fill=255)
    fill = grad(W, H, [(0, col), (max(0, (base_y - amp) / H), col), (min(1, (base_y + 260) / H), col2), (1, col2)])
    f = np.asarray(fill, float) + noise(W, H, 46, 22)[..., None] * tex + noise(W, H, 12, 9)[..., None] * tex * .6
    v.paste(Image.fromarray(np.clip(f, 0, 255).astype(np.uint8)), (0, 0), mask)
    ImageDraw.Draw(v).line([(float(x), float(yy)) for x, yy in zip(xs, y)], fill=tuple(int(c * .82) for c in col), width=3)

ridge(860, 270, 3.1, (112, 152, 204), (206, 224, 240), 2, 10)
ridge(960, 210, 4.3, (78, 128, 172), (184, 208, 220), 5, 16)
ridge(1090, 190, 3.6, (72, 130, 112), (150, 188, 168), 9, 28)
ridge(1270, 150, 5.2, (62, 112, 72), (104, 148, 90), 4, 40)
d = ImageDraw.Draw(v, 'RGBA')
def canopy(y0, y1, n, size, greens):
    for i in range(n):
        x, y = random.uniform(0, W), random.uniform(y0, y1)
        r = size * random.uniform(.6, 1.5)
        g = random.choice(greens)
        for k, sh in [(0, .72), (1, 1.0), (2, 1.2)]:
            rr = r * (1 - k * .24)
            d.ellipse([x - rr, y - rr - k * r * .22, x + rr, y + rr * .8 - k * r * .22], fill=tuple(min(255, int(c * sh)) for c in g) + (255,))
canopy(1180, 1480, 900, 22, [(66, 118, 70), (84, 134, 66), (52, 100, 74)])
for _ in range(34):
    cluster(d, random.uniform(0, W), random.uniform(1250, 1560), 46, 26, 70, 11)
canopy(1420, 2060, 1100, 40, [(58, 106, 60), (80, 130, 62), (46, 90, 66)])
for _ in range(26):
    cluster(d, random.uniform(0, W), random.uniform(1500, 2040), 90, 50, 190, 16)

# ---------- near sakura branches just beyond the veranda ----------
BW, BH = 2960, 2080
br = Image.new('RGBA', (BW, BH), (0, 0, 0, 0)); d = ImageDraw.Draw(br)
def limb(x, y, ang, length, width, depth=0):
    px, py = x, y
    for i in range(7):
        ang += random.uniform(-.26, .26)
        nx, ny = px + math.cos(ang) * length / 7, py + math.sin(ang) * length / 7
        w = max(3, int(width * (1 - i / 9)))
        for off in (-BW, 0, BW):
            d.line([px + off, py, nx + off, ny], fill=(78, 40, 30, 255), width=w)
            d.line([px + off, py - w * .22, nx + off, ny - w * .22], fill=(138, 82, 58, 255), width=max(1, w // 4))
        if depth < 2 and i in (1, 3, 5):
            limb(nx, ny, ang + random.choice([-.9, .9]), length * .48, width * .5, depth + 1)
        if i > 1 or depth:
            st = random.getstate()
            for off in (-BW, 0, BW):
                random.setstate(st)
                cluster(d, nx + off, ny, 46, 34, 20, 17)
        px, py = nx, ny
limb(-80, 60, .3, 1500, 46)
limb(1500, -60, .75, 1100, 36)
limb(2500, -40, 2.4, 900, 30)
limb(300, BH + 40, -1.25, 620, 44)
limb(1900, BH + 40, -1.75, 520, 38)

# ---------- wooden frame of one balcony bay (transparent where it is open) ----------
def wood(w, h, base, horizontal=True):
    W_, H_ = (w, h) if horizontal else (h, w)
    n = noise(W_, H_, 90, 2) * .34 + noise(W_, H_, 14, 1) * .14
    im = Image.fromarray(np.clip(np.array(base, float) * (1 + n[..., None]), 0, 255).astype(np.uint8))
    return im if horizontal else im.transpose(Image.ROTATE_90)

def beam(im, box, horizontal, base=(120, 66, 34)):
    x0, y0, x1, y1 = [int(a) for a in box]
    im.paste(wood(x1 - x0, y1 - y0, base, horizontal).convert('RGBA'), (x0, y0))
    d = ImageDraw.Draw(im)
    d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=INK + (255,), width=3)
    if horizontal: d.line([x0 + 3, y0 + 5, x1 - 4, y0 + 5], fill=(238, 168, 108, 255), width=3)
    else: d.line([x0 + 5, y0 + 3, x0 + 5, y1 - 4], fill=(238, 168, 108, 255), width=3)

def lattice(im, box, cols, rows):
    x0, y0, x1, y1 = [int(a) for a in box]
    paper = np.clip(np.array([255, 240, 214], float) + noise(x1 - x0, y1 - y0, 3, 3)[..., None] * 14, 0, 255)
    paper = paper * (1.02 - .07 * np.linspace(0, 1, y1 - y0))[:, None, None]
    im.paste(Image.fromarray(np.clip(paper, 0, 255).astype(np.uint8)).convert('RGBA'), (x0, y0))
    for i in range(1, cols):
        x = x0 + (x1 - x0) * i / cols; beam(im, (x - 5, y0, x + 5, y1), False, (150, 86, 46))
    for j in range(1, rows):
        y = y0 + (y1 - y0) * j / rows; beam(im, (x0, y - 5, x1, y + 5), True, (150, 86, 46))

S = 1024
bay = Image.new('RGBA', (S, S), (0, 0, 0, 0))
lattice(bay, (0, 24, S, 150), 16, 2)                 # ranma above the opening
beam(bay, (0, 0, S, 30), True, (96, 50, 26))
beam(bay, (0, 146, S, 192), True, (106, 58, 30))
lattice(bay, (48, 192, 236, 920), 3, 8)              # sliding screen, pushed aside
beam(bay, (48, 920, 236, 990), True, (128, 72, 38))
beam(bay, (236, 192, 256, 990), False, (110, 60, 32))
beam(bay, (0, 0, 48, S), False, (96, 50, 26))
beam(bay, (0, 986, S, S), True, (96, 50, 26))
save(bay, 'bay', 94)

rail = Image.new('RGBA', (384, 272), (0, 0, 0, 0))
beam(rail, (0, 0, 384, 44), True, (148, 84, 44))
beam(rail, (0, 92, 384, 116), True, (130, 72, 38))
beam(rail, (0, 226, 384, 256), True, (116, 64, 34))
for x in (20, 212): beam(rail, (x, 40, x + 34, 272), False, (124, 68, 36))
for x in (116, 308): beam(rail, (x, 112, x + 18, 232), False, (138, 78, 40))
save(rail, 'rail', 94)

# ---------- sheer curtain with faint sakura embroidery ----------
cw, ch = 256, 640
xx = np.linspace(0, 1, cw)[None, :]; yy = np.linspace(0, 1, ch)[:, None]
fold = np.sin(xx * 26 + yy * 2) * .5 + np.sin(xx * 61 - yy) * .2
rgb = np.clip(np.array([255, 243, 236]) + (fold * 12)[..., None] + np.zeros((ch, 1, 1)), 0, 255)
alpha = np.clip((.62 + fold * .14 + .22 * yy ** 6) * 255 + np.zeros((ch, cw)), 0, 255)
cu = Image.fromarray(np.dstack([rgb, alpha]).astype(np.uint8))
lay = Image.new('RGBA', (cw, ch), (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
for _ in range(26):
    blossom(d, random.uniform(10, cw - 10), random.triangular(200, ch - 12, ch - 40), random.uniform(5, 10), (250, 176, 196, 150))
for x in (3, cw - 4): d.line([x, 0, x, ch], fill=(232, 196, 172, 220), width=5)
d.line([0, ch - 18, cw, ch - 18], fill=(232, 196, 172, 200), width=4)

# ---------- a flying crane lifted from the reference mural ----------
ref = Image.open(ROOT / 'corridor-concepts-7dd2/sakura.png').convert('RGB')
crane = ref.crop((1362, 200, 1492, 322)).resize((520, 488), Image.LANCZOS)
cut = remove(crane, session=new_session('u2net'))
save(cut.crop(cut.getbbox()), 'crane', 94)

# soft slanted sunlight, and a light petal-strewn honey floor sheen
a = np.zeros((256, 256, 4), np.uint8); a[..., :3] = (255, 214, 150)
x = np.linspace(0, 1, 256)[None, :]; y = np.linspace(0, 1, 256)[:, None]
streak = .75 + .25 * np.sin(x * 23) * np.sin(x * 9 + 1)
a[..., 3] = np.clip(np.sin(x * math.pi) ** .8 * np.sin(y * math.pi) ** .7 * streak * 150, 0, 255)
save(Image.fromarray(a), 'shaft')
print('ok')
