# Builds the Japanese anime corridor textures into public/textures/corridor/sakura/
# (murals, floor, scenery and character have their own scripts: build-sakura-murals/-floor/-scenery.py, cut-character.py)
import math, random, pathlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageEnhance

ROOT = pathlib.Path(__file__).resolve().parents[1]
CD = ROOT / 'public/textures/corridor'
OUT = CD / 'sakura'
OUT.mkdir(parents=True, exist_ok=True)
REF = Image.open(ROOT / 'corridor-concepts-7dd2/sakura.png').convert('RGB')
random.seed(7); rng = np.random.default_rng(7)
INK = (48, 24, 14)

def save(im, name, q=90):
    im.save(OUT / f'{name}.webp', 'WEBP', quality=q, method=4)

def rectify(quad, size, pad=200):
    """quad = TL,TR,BR,BL in reference pixels -> flat rectangle"""
    src = np.pad(np.asarray(REF), ((pad, pad), (pad, pad), (0, 0)), mode='reflect')
    w, h = size
    A, b = [], []
    for (x, y), (u, v) in zip([(0, 0), (w, 0), (w, h), (0, h)], quad):
        u += pad; v += pad
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); b.append(v)
    co = np.linalg.solve(np.array(A, float), np.array(b, float))
    return Image.fromarray(src).transform(size, Image.PERSPECTIVE, tuple(co), Image.BICUBIC)

def wood(w, h, base=(112, 62, 34), horizontal=True, contrast=1.0):
    """anime painted wood: soft streaks + a few ink grain lines"""
    W, H = (w, h) if horizontal else (h, w)
    n = rng.random((H // 2 + 1, max(2, W // 90)))
    streak = np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), float) / 255 - .5
    fine = rng.random((H, max(2, W // 14)))
    fine = np.asarray(Image.fromarray((fine * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR), float) / 255 - .5
    v = 1 + (streak * .34 + fine * .16) * contrast
    im = Image.fromarray(np.clip(np.array(base, float)[None, None, :] * v[..., None], 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im, 'RGBA')
    for _ in range(int(W * H / 5200)):
        x, y = random.uniform(-60, W), random.uniform(0, H)
        L = random.uniform(30, 190)
        pts = [(x + L * t / 8, y + math.sin(t * .7 + x) * 1.3) for t in range(9)]
        d.line(pts, fill=(52, 24, 12, random.randint(50, 120)), width=1)
    return im if horizontal else im.transpose(Image.ROTATE_90)

def beam(im, box, horizontal, base=(122, 68, 36)):
    x0, y0, x1, y1 = [int(v) for v in box]
    if x1 <= x0 or y1 <= y0: return
    im.paste(wood(x1 - x0, y1 - y0, base, horizontal), (x0, y0))
    d = ImageDraw.Draw(im, 'RGBA')
    d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=INK + (230,), width=2)
    if horizontal: d.line([x0 + 2, y0 + 3, x1 - 3, y0 + 3], fill=(255, 196, 130, 120), width=2)
    else: d.line([x0 + 3, y0 + 2, x0 + 3, y1 - 3], fill=(255, 196, 130, 120), width=2)

def paper(w, h, base=(250, 236, 212)):
    n = rng.random((h // 3 + 1, w // 3 + 1))
    n = np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), float) / 255 - .5
    return Image.fromarray(np.clip(np.array(base, float)[None, None, :] + n[..., None] * 16, 0, 255).astype(np.uint8))

def blossom(d, x, y, r, a=255):
    rot = random.uniform(0, 6.28)
    col = random.choice([(246, 160, 182), (250, 186, 202), (238, 132, 164), (253, 208, 219)])
    for k in range(5):
        t = rot + k * 2 * math.pi / 5
        cx, cy = x + math.cos(t) * r * .62, y + math.sin(t) * r * .62
        d.ellipse([cx - r * .55, cy - r * .55, cx + r * .55, cy + r * .55], fill=col + (a,), outline=(196, 80, 118, min(a, 150)))
    d.ellipse([x - r * .25, y - r * .25, x + r * .25, y + r * .25], fill=(214, 72, 112, a))

def branch(im, x, y, ang, length, width, depth=0):
    d = ImageDraw.Draw(im, 'RGBA')
    px, py = x, y
    for i in range(6):
        ang += random.uniform(-.28, .28)
        nx, ny = px + math.cos(ang) * length / 6, py + math.sin(ang) * length / 6
        d.line([px, py, nx, ny], fill=(74, 38, 28, 255), width=max(2, int(width * (1 - i / 9))))
        if depth < 2 and i in (2, 4):
            branch(im, nx, ny, ang + random.choice([-.8, .8]), length * .55, width * .55, depth + 1)
            d = ImageDraw.Draw(im, 'RGBA')
        for _ in range(3 if depth else 1):
            blossom(d, nx + random.uniform(-22, 22), ny + random.uniform(-22, 22), random.uniform(7, 14))
        px, py = nx, ny

# ---------- 1. painted mural wall (right side), straight from the reference ----------
mural = rectify([(1209, 320), (1794, -55), (1794, 845), (1209, 598)], (1792, 1024))
mural = ImageEnhance.Color(mural.filter(ImageFilter.UnsharpMask(2.2, 90, 2))).enhance(1.06)
beam(mural, (0, 0, 1792, 62), True, (104, 56, 30))

# ---------- 2. shoji wall with an open window (left side) ----------
def shoji_panel(im, box, cols, rows, shadow=True):
    x0, y0, x1, y1 = box
    p = paper(x1 - x0, y1 - y0, (255, 238, 208))
    g = np.asarray(p, float)
    yy = np.linspace(0, 1, y1 - y0)[:, None, None]
    g = g * (1.03 - .09 * yy) + (1 - yy) * np.array([0, 4, 10])
    p = Image.fromarray(np.clip(g, 0, 255).astype(np.uint8))
    if shadow:  # soft sakura shadow behind the paper
        sh = Image.new('L', p.size, 0); sd = ImageDraw.Draw(sh)
        for _ in range(3):
            bx, by = random.uniform(0, p.width), random.uniform(p.height * .1, p.height * .8)
            for _ in range(46):
                cx, cy, r = bx + random.gauss(0, 45), by + random.gauss(0, 55), random.uniform(5, 13)
                sd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=70)
            sd.line([bx - 110, by + 60, bx, by, bx + 90, by - 70], fill=80, width=9)
        p = Image.composite(Image.new('RGB', p.size, (206, 150, 122)), p, sh.filter(ImageFilter.GaussianBlur(4)))
    im.paste(p, (x0, y0))
    for i in range(1, cols):
        x = x0 + (x1 - x0) * i / cols
        beam(im, (x - 4, y0, x + 4, y1), False, (148, 84, 44))
    for j in range(1, rows):
        y = y0 + (y1 - y0) * j / rows
        beam(im, (x0, y - 4, x1, y + 4), True, (148, 84, 44))
    ImageDraw.Draw(im).rectangle([x0, y0, x1, y1], outline=INK, width=2)

S = 1024
sh = wood(S, S, (110, 62, 34))
# transom row
for a, b_ in [(26, 250), (280, 744), (774, 998)]:
    shoji_panel(sh, (a, 40, b_, 190), 4 if b_ - a < 300 else 8, 2, shadow=False)
beam(sh, (0, 190, S, 236), True, (100, 54, 28))
for a, b_ in [(26, 250), (774, 998)]:
    shoji_panel(sh, (a, 250, b_, 900), 3, 7)
    shoji_panel(sh, (a, 918, b_, 978), 3, 1, shadow=False)
    beam(sh, (a, 918, b_, 978), True, (126, 72, 38))
# window view, painted from the reference's open window
view = REF.crop((318, 222, 446, 490)).resize((464, 972), Image.LANCZOS)
view = ImageEnhance.Color(view.filter(ImageFilter.UnsharpMask(2.5, 80, 2))).enhance(1.08)
WX0, WY0, WX1, WY1 = 280, 250, 744, 978
win = view.crop((0, 40, 464, 40 + WY1 - WY0))
wd = ImageDraw.Draw(win, 'RGBA')
for _ in range(330):  # sakura tree tops below the sky
    cx, cy = random.gauss(120, 110), random.gauss(560, 45)
    blossom(wd, cx, cy, random.uniform(7, 13))
for _ in range(240):
    cx, cy = random.gauss(390, 70), random.gauss(590, 40)
    blossom(wd, cx, cy, random.uniform(7, 12))
branch(win, -10, 70, .25, 330, 15)
sh.paste(win, (WX0, WY0))
d = ImageDraw.Draw(sh)
d.rectangle([WX0, WY0, WX1, WY1], outline=INK, width=4)
# veranda railing inside the window
for y, t in [(808, 20), (868, 12), (952, 26)]:
    beam(sh, (WX0, y, WX1, y + t), True, (150, 86, 46))
for x in range(WX0 + 24, WX1 - 10, 74):
    beam(sh, (x, 798, x + 15, 978), False, (132, 74, 40))
for x in [0, 250, 744, 998]:
    beam(sh, (x, 0, x + 28, S), False, (96, 50, 26))
beam(sh, (0, 0, S, 40), True, (92, 48, 26))
beam(sh, (0, 978, S, S), True, (96, 50, 26))

wall = wood(S, S, (110, 62, 34))
for i in range(4):
    a = 26 + i * 248
    shoji_panel(wall, (a, 40, a + 224, 190), 4, 2, shadow=False)
    shoji_panel(wall, (a, 250, a + 224, 900), 3, 7)
    beam(wall, (a, 918, a + 224, 978), True, (126, 72, 38))
beam(wall, (0, 190, S, 236), True, (100, 54, 28))
beam(wall, (0, 0, S, 40), True, (92, 48, 26))
beam(wall, (0, 978, S, S), True, (96, 50, 26))
for x in [0, 248, 496, 744, 996]:
    beam(wall, (x, 0, x + 28, S), False, (96, 50, 26))
save(wall, 'doorwall_left')

# ---------- 3. sunlit plank floor with window-lattice light ----------
FW, FH = 1024, 2048
fl = Image.new('RGB', (FW, FH))
x = 0
widths = [78, 70, 82, 74, 68, 80, 72, 76, 66, 84, 70, 78, 74, 80, 72, 76]
for wdt in widths:
    if x >= FW: break
    wdt = min(wdt, FW - x)
    tone = random.uniform(.9, 1.1)
    plank = wood(FH, wdt, tuple(int(c * tone) for c in (166, 100, 58)), True, .9).transpose(Image.ROTATE_90)
    fl.paste(plank, (x, 0))
    dd = ImageDraw.Draw(fl, 'RGBA')
    dd.line([x, 0, x, FH], fill=INK + (210,), width=3)
    dd.line([x + 3, 0, x + 3, FH], fill=(255, 200, 140, 80), width=1)
    off = random.randint(0, 700)
    for y in range(off, FH, 760):
        dd.line([x, y, x + wdt, y], fill=INK + (190,), width=2)
    x += wdt
light = Image.new('L', (FW, FH), 0)
ld = ImageDraw.Draw(light)
for y0 in range(-512, FH + 512, 512):          # slanted shoji window light coming from the left
    for r in range(3):
        for c in range(6):
            ax = 30 + c * 112
            ay = y0 + r * 118 + c * 34
            ld.polygon([(ax, ay), (ax + 92, ay + 28), (ax + 92, ay + 124), (ax, ay + 96)], fill=int(235 - c * 30))
light = np.asarray(light.filter(ImageFilter.GaussianBlur(5)), float)[..., None] / 255
f = np.asarray(fl, float)
lit = np.clip(f * np.array([1.42, 1.36, 1.14]) + np.array([46, 30, 8]), 0, 255)

# ---------- 4. ceiling boards, dark beam wood ----------
ce = wood(1024, 1024, (150, 90, 50))
cd = ImageDraw.Draw(ce, 'RGBA')
for y in range(0, 1025, 128):
    cd.line([0, y, 1024, y], fill=INK + (220,), width=4)
    cd.line([0, y + 5, 1024, y + 5], fill=(255, 190, 122, 90), width=2)
for i, y in enumerate(range(0, 1024, 128)):
    for x in range((i % 2) * 260 + 110, 1024, 520):
        cd.line([x, y, x, y + 128], fill=INK + (180,), width=3)
save(ce, 'ceiling')
bm = wood(512, 128, (92, 48, 26)); bd = ImageDraw.Draw(bm)
bd.rectangle([0, 0, 511, 127], outline=INK, width=4)
bd.line([4, 9, 508, 9], fill=(190, 118, 68), width=4)
save(bm, 'beam')

def gold_plate(size):
    w, h = size
    g = Image.new('RGBA', size, (0, 0, 0, 0)); gd = ImageDraw.Draw(g)
    for i in range(h):
        t = i / h
        gd.line([0, i, w, i], fill=(int(246 - 70 * t), int(200 - 76 * t), int(92 - 50 * t), 255))
    gd.rectangle([0, 0, w - 1, h - 1], outline=(92, 56, 14, 255), width=max(2, w // 40))
    gd.ellipse([w * .36, h * .2, w * .64, h * .8], outline=(120, 76, 20, 255), width=max(2, w // 50))
    for cx in (w * .14, w * .86):
        gd.ellipse([cx - h * .1, h * .4, cx + h * .1, h * .6], fill=(255, 232, 160, 255), outline=(92, 56, 14, 255))
    return g
save(gold_plate((256, 128)), 'gold')

# ---------- 5. washi door-wall + slatted dado ----------
def dado(im, y0, y1):
    W = im.width
    im.paste(wood(W, y1 - y0, (84, 44, 24)), (0, y0))
    for x in range(8, W, 26):
        beam(im, (x, y0 + 16, x + 13, y1 - 16), False, (168, 100, 54))
    beam(im, (0, y0, W, y0 + 22), True, (150, 86, 46))
    beam(im, (0, y1 - 22, W, y1), True, (116, 64, 34))

def washi_wall(w, h):
    im = paper(w, h, (246, 226, 196))
    layer = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    branch(layer, -20, int(h * .2), .12, w * .34, 14)
    branch(layer, w + 20, int(h * .14), math.pi - .1, w * .3, 13)
    im.paste(layer, (0, 0), layer)
    # soft misty mountains + wave line, like the mural
    d = ImageDraw.Draw(im, 'RGBA')
    for base, col, amp in [(.66, (112, 146, 154, 120), .12), (.72, (80, 122, 116, 160), .08)]:
        pts = [(0, h)]
        for i in range(0, 33):
            pts.append((w * i / 32, h * (base - amp * abs(math.sin(i * .41 + base * 20)) + .01 * math.sin(i * 1.7))))
        pts.append((w, h)); d.polygon(pts, fill=col)
    for row, y in enumerate([.72, .755, .79]):
        for i in range(-1, 12):
            cx = w * (i + (row % 2) * .5) / 10; cy = h * y; r = w * .065
            for k, col in enumerate([(44, 82, 132), (232, 236, 236), (62, 106, 156)]):
                rr = r * (1 - k * .24)
                d.pieslice([cx - rr, cy - rr, cx + rr, cy + rr], 180, 360, fill=col + (255,))
    dado(im, int(h * .79), h)
    beam(im, (0, 0, w, int(h * .06)), True, (104, 56, 30))
    for x in (0, w - 34):
        beam(im, (x, 0, x + 34, h), False, (110, 60, 32))
    return im

bb = wood(1582, 94, (96, 52, 28)); bd = ImageDraw.Draw(bb)
bd.rectangle([0, 0, 1581, 93], outline=INK, width=5)
bd.line([6, 14, 1576, 14], fill=(214, 140, 80), width=6)
bd.line([6, 66, 1576, 66], fill=INK, width=3)
save(bb, 'baseboard')

# ---------- 6. lantern cut from the reference ----------
box = (782, 0, 1012, 212)
lan = REF.crop(box).resize((920, 848), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2, 70, 2)).convert('RGBA')
m = Image.new('L', lan.size, 0); md = ImageDraw.Draw(m)
P = lambda x, y: ((x - box[0]) * 4, (y - box[1]) * 4)
md.polygon([P(*q) for q in [(862, 27), (932, 27), (958, 42), (983, 64), (1002, 88), (1002, 114), (989, 142), (964, 165), (932, 177), (862, 177), (828, 165), (803, 143), (791, 114), (791, 88), (810, 65), (836, 42)]], fill=255)
md.polygon([P(866, 9), P(928, 9), P(930, 28), P(864, 28)], fill=255)
md.polygon([P(889, 0), P(905, 0), P(905, 8), P(889, 8)], fill=255)
md.polygon([P(860, 172), P(934, 172), P(930, 200), P(866, 200)], fill=255)
md.polygon([P(890, 200), P(903, 200), P(903, 210), P(890, 210)], fill=255)
lan.putalpha(m.filter(ImageFilter.GaussianBlur(1.5)))
save(lan.resize((460, 424), Image.LANCZOS), 'lantern')

def radial(size, col, power=2.0):
    yy, xx = np.mgrid[0:size, 0:size]
    r = np.clip(1 - np.hypot(xx - size / 2, yy - size / 2) / (size / 2), 0, 1) ** power
    a = np.zeros((size, size, 4), np.uint8); a[..., :3] = col; a[..., 3] = (r * 255).astype(np.uint8)
    return Image.fromarray(a)
save(radial(256, (255, 188, 104)), 'glow')

# petal + gauze curtain + paper plane
pt = Image.new('RGBA', (256, 256), (0, 0, 0, 0)); pd = ImageDraw.Draw(pt)
outline = [(128, 236), (62, 176), (40, 106), (62, 46), (104, 24), (128, 58), (152, 24), (194, 46), (216, 106), (194, 176)]
pd.polygon(outline, fill=(250, 180, 200, 255))
pd.polygon([(128, 232), (92, 168), (100, 110), (128, 90), (156, 110), (164, 168)], fill=(255, 208, 220, 255))
pd.line(outline + [outline[0]], fill=(214, 100, 138, 255), width=6)
pd.line([128, 228, 128, 100], fill=(226, 120, 154, 190), width=5)
save(pt.resize((128, 128), Image.LANCZOS), 'petal')
# ---------- 7. room doors: lacquered wood with washi panel, original artwork printed on it ----------
DOORS = CD / 'doors'
def door_base(W=512, H=1024):
    im = wood(W, H, (132, 72, 38), False)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W - 1, H - 1], outline=INK, width=6)
    return im

def washi_panel(im, box):
    x0, y0, x1, y1 = box
    beam(im, (x0 - 16, y0 - 16, x1 + 16, y0), True, (96, 50, 26))
    beam(im, (x0 - 16, y1, x1 + 16, y1 + 16), True, (96, 50, 26))
    beam(im, (x0 - 16, y0, x0, y1), False, (96, 50, 26))
    beam(im, (x1, y0, x1 + 16, y1), False, (96, 50, 26))
    im.paste(paper(x1 - x0, y1 - y0), (x0, y0))
    ImageDraw.Draw(im).rectangle([x0, y0, x1, y1], outline=INK, width=3)

def stamp(im, src, crop, box):
    """print artwork from the original door onto the washi (multiply keeps the paper showing)"""
    art = src.crop(crop)
    x0, y0, x1, y1 = box
    k = min((x1 - x0) / art.width, (y1 - y0) / art.height)
    art = art.resize((max(1, int(art.width * k)), max(1, int(art.height * k))), Image.LANCZOS)
    px, py = x0 + (x1 - x0 - art.width) // 2, y0 + (y1 - y0 - art.height) // 2
    region = im.crop((px, py, px + art.width, py + art.height))
    im.paste(ImageChops.multiply(region, art), (px, py))

def lock_plate(im, cx, cy):
    g = gold_plate((200, 72)).rotate(90, expand=True).resize((46, 118), Image.LANCZOS)
    im.paste(g, (cx - 23, cy - 59), g)
    d = ImageDraw.Draw(im)
    d.ellipse([cx - 7, cy + 18, cx + 7, cy + 32], fill=INK); d.polygon([(cx - 4, cy + 28), (cx + 4, cy + 28), (cx + 7, cy + 46), (cx - 7, cy + 46)], fill=INK)

def corners(im, box, s=54):
    x0, y0, x1, y1 = box
    d = ImageDraw.Draw(im)
    for cx, cy, sx, sy in [(x0, y0, 1, 1), (x1, y0, -1, 1), (x0, y1, 1, -1), (x1, y1, -1, -1)]:
        d.polygon([(cx, cy), (cx + sx * s, cy), (cx + sx * s, cy + sy * 16), (cx + sx * 16, cy + sy * 16), (cx + sx * 16, cy + sy * s), (cx, cy + sy * s)], fill=(228, 176, 70), outline=(92, 56, 14))

def original(name):
    im = Image.open(DOORS / f'{name}.webp').convert('RGBA')
    bg = Image.new('RGB', im.size, (255, 255, 255)); bg.paste(im, (0, 0), im)
    return bg.resize((512, 1024), Image.LANCZOS)

def glow_version(im):
    a = np.asarray(im, float)
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    r = np.clip(1 - np.hypot((xx - a.shape[1] / 2) / a.shape[1], (yy - a.shape[0] * .34) / a.shape[0]) * 1.5, 0, 1)[..., None]
    a = a * (1.06 + .22 * r) + r * np.array([46, 26, 4])
    return ImageEnhance.Color(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))).enhance(1.14)

def room_door(name, art, stamps):
    im = door_base()
    washi_panel(im, (68, 66, 444, 590))
    washi_panel(im, (68, 660, 444, 956))
    src = original(art)
    for crop, box in stamps:
        stamp(im, src, crop, box)
    if len(stamps) < 3:   # lower panel: painted wave
        wave = mural.crop((1180, 470, 1700, 880)).resize((376, 296), Image.LANCZOS)
        if not any(b[1] >= 660 for _, b in stamps):
            im.paste(wave, (68, 660))
    corners(im, (10, 10, 502, 1014))
    lock_plate(im, 476, 540)
    save(im, f'door_{name}'); save(glow_version(im), f'door_{name}_glow')

room_door('gallery', 'drzwiprojekty', [((38, 96, 486, 578), (78, 76, 434, 580)), ((76, 598, 466, 880), (80, 668, 432, 948))])
room_door('studio', 'drzwisocial', [((100, 68, 315, 248), (110, 80, 402, 290)), ((192, 335, 405, 530), (130, 300, 382, 580)), ((125, 690, 375, 845), (90, 690, 422, 930))])
room_door('about', 'drzwiabout', [((136, 176, 392, 368), (96, 160, 416, 500))])
room_door('contact', 'drzwikontakt', [((132, 258, 418, 452), (84, 170, 428, 470))])

# door frame (transparent centre), back and handles
fr = Image.new('RGBA', (512, 1024), (0, 0, 0, 0))
for box, hz in [((0, 0, 44, 1024), False), ((468, 0, 512, 1024), False), ((0, 0, 512, 40), True)]:
    tmp = Image.new('RGB', (512, 1024)); beam(tmp, box, hz, (88, 44, 24))
    fr.paste(tmp.crop(box), box[:2])
for x, y in [(2, 2), (380, 2)]:
    g = gold_plate((128, 36)); fr.paste(g, (x, y), g)
for x in (6, 476):
    g = gold_plate((84, 30)).rotate(90, expand=True); fr.paste(g, (x, 900), g)
save(fr, 'door_frame')
bk = door_base(); washi_panel(bk, (68, 66, 444, 590)); washi_panel(bk, (68, 660, 444, 956)); save(bk.convert('RGBA'), 'door_back')
save(door_base(256, 1024), 'door_edge')

def gilded(path, boost=1.0):
    im = Image.open(path).convert('RGBA')
    a = np.asarray(im, float)
    lum = a[..., :3].mean(axis=2, keepdims=True) / 255
    col = np.array([96, 58, 14]) * (1 - lum) + np.array([255, 214, 112]) * lum
    out = np.dstack([np.clip(col * boost, 0, 255), a[..., 3]]).astype(np.uint8)
    return Image.fromarray(out)
save(gilded(DOORS / 'klamkadodrzwi.webp'), 'handle', 95)
save(gilded(DOORS / 'klamkadodrzwi.webp', 1.18), 'handle_glow', 95)
save(gilded(DOORS / 'handle_left_sketch.webp'), 'gate_handle_left', 95)
save(gilded(DOORS / 'handle_right_sketch.webp'), 'gate_handle_right', 95)

# ---------- 8. end gate: two leaves, gold-rimmed, blue infinity ----------
def infinity(cx, cy, a, b):
    pts = []
    for i in range(401):
        t = i / 400 * 2 * math.pi
        k = 1 + math.sin(t) ** 2
        pts.append((cx + a * math.cos(t) / k, cy + b * math.sin(t) * math.cos(t) / k))
    return pts
pair = Image.new('RGB', (1024, 1024))
for side in (0, 1):
    leaf = door_base()
    washi_panel(leaf, (64, 66, 448, 590)); washi_panel(leaf, (64, 660, 448, 956))
    wave = washi_wall(768, 768).crop((60, 300, 460, 615)).resize((384, 296), Image.LANCZOS)
    leaf.paste(wave, (64, 660))
    pair.paste(leaf, (side * 512, 0))
gd = ImageDraw.Draw(pair)
gd.ellipse([512 - 250, 328 - 250, 512 + 250, 328 + 250], outline=(226, 170, 60), width=10)
curve = infinity(512, 328, 440, 420)
for width, col in [(66, (26, 44, 92)), (52, (58, 110, 190)), (24, (110, 168, 232)), (6, (214, 236, 255))]:
    gd.line(curve, fill=col, width=width, joint='curve')
for side, lx in [(0, 476), (1, 548)]:
    corners(pair, (side * 512 + 10, 10, side * 512 + 502, 1014))
    lock_plate(pair, lx, 640)
save(pair.crop((0, 0, 512, 1024)).convert('RGBA'), 'gate_left', 94)
save(pair.crop((512, 0, 1024, 1024)).convert('RGBA'), 'gate_right', 94)
gf = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
for box, hz in [((0, 0, 24, 512), False), ((488, 0, 512, 512), False), ((0, 0, 512, 22), True)]:
    tmp = Image.new('RGB', (512, 512)); beam(tmp, box, hz, (88, 44, 24))
    gf.paste(tmp.crop(box), box[:2])
for x in (196,):
    g = gold_plate((120, 22)); gf.paste(g, (x, 0), g)
save(gf, 'gate_frame')
print(sorted(p.name for p in OUT.iterdir()))

# panel above the end gate
top = paper(1024, 600)
top.paste(mural.crop((150, 66, 1002, 566)).resize((1024, 600), Image.LANCZOS), (0, 0))
beam(top, (0, 0, 1024, 30), True, (104, 56, 30)); beam(top, (0, 540, 1024, 600), True, (104, 56, 30))
for x in (0, 994): beam(top, (x, 0, x + 30, 600), False, (104, 56, 30))
save(top, 'gate_top')

def handed(name):
    """right-hand version of a door whose pictures must not be mirrored"""
    im = Image.open(OUT / f'{name}.webp').convert('RGBA'); out = im.transpose(Image.FLIP_LEFT_RIGHT)
    for box in ((68, 66, 444, 590), (68, 660, 444, 956)): out.paste(im.crop(box), box[:2])
    save(out, name, 94)
handed('door_studio'); handed('door_studio_glow')
