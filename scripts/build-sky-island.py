"""Builds the sky-island entrance textures from the painted art.

python -I scripts/build-sky-island.py <art: day/night/matte/blades.png> <props: moon/medals/cat.png>

The painting is split into layers so the island can float: the island and its
loose rocks (with alpha), a wide sky woven from the painting's own sky, and
banks of cloud that drift past.
"""
import os
import subprocess
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

art, props, out = sys.argv[1], sys.argv[2], 'public/textures/sky-island/'
SIZE = W, H = 1672, 941


def load(folder, name):
    return Image.open(f'{folder}/{name}.png').convert('RGB')


def save(im, name, quality=92):
    im.save(f'{out}{name}.webp', quality=quality, method=6)


def key_magenta(im):
    r, g, b = im.split()
    screen = ImageChops.subtract(ImageChops.darker(r, b), g)          # high only on magenta
    alpha = screen.point(lambda v: max(0, min(255, (150 - v) * 3))).filter(ImageFilter.MinFilter(3))
    fringe = ImageChops.subtract(ImageChops.darker(r, b), g.point(lambda v: min(255, v + 40)))
    out_im = Image.merge('RGB', (ImageChops.subtract(r, fringe), g, ImageChops.subtract(b, fringe)))
    out_im.putalpha(alpha)
    return out_im


def key_green(im):
    a = np.asarray(im, np.float32)
    spill = a[..., 1] - np.maximum(a[..., 0], a[..., 2])
    alpha = np.clip((232 - spill) / 222, 0, 1)
    rgb = a.copy()
    rgb[..., 1] = np.minimum(a[..., 1], np.maximum(a[..., 0], a[..., 2]))
    return Image.fromarray(np.dstack((rgb, alpha * 255)).astype(np.uint8), 'RGBA')


def solid_box(im):
    return im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()


def components(solid):
    """Connected blobs of a boolean image, as lists of (y, x)."""
    seen = np.zeros_like(solid)
    for y0, x0 in zip(*np.nonzero(solid)):
        if seen[y0, x0]:
            continue
        seen[y0, x0] = True
        queue, blob = deque([(y0, x0)]), []
        while queue:
            y, x = queue.popleft()
            blob.append((y, x))
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < H and 0 <= xx < W and solid[yy, xx] and not seen[yy, xx]:
                    seen[yy, xx] = True
                    queue.append((yy, xx))
        yield blob


# ---------------------------------------------------------------- film grade
def grade(im, gamma, tint, saturation, lift):
    """Darker, quieter colour, while lamps, windows and glass keep glowing."""
    x = np.asarray(im, np.float32) / 255
    lum = (x @ np.array([0.3, 0.59, 0.11], np.float32))[..., None]
    green = np.clip((x[..., 1] - np.maximum(x[..., 0] * 0.9, x[..., 2])) * 5, 0, 1)[..., None]
    y = lum + (x - lum) * saturation * (1 - 0.28 * green)
    y = np.clip(y, 0, 1) ** gamma * np.array(tint, np.float32)
    y += np.array(lift, np.float32) * (1 - lum)
    warm = np.clip((x[..., 0] - x[..., 2] - 0.18) * 3, 0, 1) * np.clip((lum[..., 0] - 0.55) * 4, 0, 1)
    y = y * (1 - warm[..., None]) + x * warm[..., None]
    bloom = Image.fromarray((x * warm[..., None] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(16))
    y = 1 - (1 - y) * (1 - np.asarray(bloom, np.float32) / 255 * 0.55)
    return Image.fromarray((y.clip(0, 1) * 255).astype(np.uint8))


GRADES = {
    'day': dict(gamma=1.5, tint=(0.86, 0.7, 0.84), saturation=0.86, lift=(0.035, 0.02, 0.085)),     # late dusk
    'night': dict(gamma=1.2, tint=(0.84, 0.9, 1.0), saturation=0.8, lift=(0.004, 0.008, 0.03)),
}
graded = {}
for name, settings in GRADES.items():
    graded[name] = grade(load(art, name).resize(SIZE, Image.LANCZOS), **settings)
    graded[name].save(f'{art}/graded-{name}.png')

# ---------------------------------------------------------------- island and rocks
matte = load(art, 'matte').convert('L').resize(SIZE, Image.LANCZOS)          # white = sky
solid = ImageChops.invert(matte).point(lambda v: 255 if v > 128 else 0)
solid = solid.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
alpha = np.asarray(solid, np.float32) / 255

rocks = []
for blob in components(alpha > 0.4):
    ys, xs = np.array(blob).T
    if 150 < len(blob) < 9000 and ys.min() > 780:
        rocks.append((xs.min() - 3, ys.min() - 3, xs.max() + 4, ys.max() + 4))
rocks.sort()
print('rocks', [tuple(int(v) for v in r) for r in rocks])

# the chains fade into the sky above, the path melts into cloud below
ramp = np.ones(H)
ramp[:34] = np.linspace(0, 1, 34)
ramp[856:] = np.linspace(1, 0, H - 856) ** 0.8
island_alpha = alpha * ramp[:, None]
for x0, y0, x1, y1 in rocks:
    island_alpha[y0:y1, x0:x1] = 0

for name in ('day', 'night'):
    painting = graded[name]
    island = painting.copy()
    island.putalpha(Image.fromarray((island_alpha * 255).astype(np.uint8)))
    save(island, f'island-{name}', 93)
    rgba = painting.copy()
    rgba.putalpha(Image.fromarray((alpha * 255).astype(np.uint8)))
    for i, box in enumerate(rocks):
        save(rgba.crop(tuple(int(v) for v in box)), f'rock{i}-{name}')

# ---------------------------------------------------------------- sky and cloud banks
for name, seed in (('day', 4), ('night', 9)):
    path = f'{art}/sky-{name}.png'
    if not os.path.exists(path):
        subprocess.run([sys.executable, '-I', os.path.join(os.path.dirname(__file__), 'sky_quilt.py'),
                        f'{art}/graded-{name}.png', f'{art}/matte.png', path, str(seed)], check=True)
    sky = Image.open(path).convert('RGB')
    # even out tone differences between the woven tiles: broad colour follows the height only
    woven = np.asarray(sky, np.float32)
    patches = np.asarray(sky.filter(ImageFilter.GaussianBlur(34)), np.float32)
    across = np.asarray(sky.resize((8, sky.height), Image.BOX).filter(ImageFilter.GaussianBlur(3))
                        .resize(sky.size, Image.BICUBIC), np.float32)
    sky = Image.fromarray((woven + (across - patches) * 0.6).clip(0, 255).astype(np.uint8))
    if name == 'night':
        # the milky way is one long stroke, so it is laid back over the woven tiles
        k = 0.86
        piece = graded[name].crop((960, 0, 1672, 380))
        open_sky = ImageChops.multiply(matte.crop((960, 0, 1672, 380)).filter(ImageFilter.MinFilter(9)), Image.new('L', piece.size, 255))
        yy, xx = np.mgrid[0:380, 0:712]
        # an oval along the band
        u = (xx - 390) * 0.83 - (yy - 130) * 0.55
        v = (xx - 390) * 0.55 + (yy - 130) * 0.83
        oval = np.clip(1.5 - np.hypot(u / 330, v / 130) * 1.5, 0, 1) * np.clip((380 - yy) / 90, 0, 1)
        soft = np.asarray(open_sky.filter(ImageFilter.GaussianBlur(6)), np.float32) / 255 * oval
        size = (round(712 * k), round(380 * k))
        sky.paste(piece.resize(size, Image.LANCZOS), (round((960 - 836) * k + 1200), 8),
                  Image.fromarray((soft * 255).astype(np.uint8)).resize(size, Image.LANCZOS))
    save(sky, f'sky-{name}', 90)

    # a bank of cumulus: painted cloud texture inside a billowing outline, lit along the top
    bw, bh = 1200, 340
    rng = np.random.default_rng(12)
    shape = Image.new('L', (bw, bh), 0)
    pen = ImageDraw.Draw(shape)
    for x in range(60, bw - 40, 34):
        swell = np.sin(np.pi * x / bw)
        r = int((28 + rng.random() * 62) * (0.45 + swell))
        cy = int(bh * 0.74 - swell * 90 + rng.random() * 36)
        pen.ellipse((x - r, cy - r, x + r, cy + r), fill=255)
    pen.rectangle((90, int(bh * 0.66), bw - 90, bh), fill=255)
    hard = np.asarray(shape.filter(ImageFilter.GaussianBlur(2.5)), np.float32) / 255
    body = sky.crop((200, 590, 200 + bw // 2, 590 + bh // 2)).resize((bw, bh), Image.BICUBIC)
    body = np.asarray(body.filter(ImageFilter.GaussianBlur(2)), np.float32)
    whole = np.asarray(sky.crop((0, 600, sky.width, 900)), np.float32).reshape(-1, 3)
    light, shade = np.percentile(whole, 93, axis=0), np.percentile(whole, 22, axis=0)
    below = np.asarray(shape.transform((bw, bh), Image.AFFINE, (1, 0, 0, 0, 1, -30)).filter(ImageFilter.GaussianBlur(14)), np.float32) / 255
    rim = np.clip(hard - below, 0, 1)[..., None]                     # only the upper edge of each puff
    depth = np.clip((np.arange(bh) / bh - 0.45) * 1.7, 0, 1)[:, None, None]
    colour = body * (1 - depth * 0.7) + shade * depth * 0.7
    colour = colour * (1 - rim * 0.85) + light * rim * 0.85
    ends = np.clip(np.minimum(np.arange(bw), bw - 1 - np.arange(bw)) / 200, 0, 1)
    bottom = np.clip((1 - np.arange(bh) / bh) / 0.34, 0, 1)
    fade = hard * ends[None, :] * bottom[:, None]
    save(Image.fromarray(np.dstack((colour, fade * 255)).clip(0, 255).astype(np.uint8), 'RGBA'), f'bank-{name}', 90)

# ---------------------------------------------------------------- props
medals = key_green(load(props, 'medals'))
half = medals.width // 2
for i, name in enumerate(('medal-moon', 'medal-sun')):
    part = medals.crop((i * half, 0, (i + 1) * half, medals.height))
    save(part.crop(solid_box(part)).resize((384, 384), Image.LANCZOS), name)

# the moon is painted on black: brightness becomes alpha, colour is un-mixed from the black
moon = np.asarray(load(props, 'moon'), np.float32)
glow = np.clip(moon.max(axis=2) * 1.9, 0, 255)
colour = np.clip(moon * 255 / np.maximum(glow, 1)[..., None], 0, 255)
yy, xx = np.mgrid[:moon.shape[0], :moon.shape[1]]
lit = np.nonzero(moon.max(axis=2) > 110)
cx, cy = (lit[1].min() + lit[1].max()) / 2, (lit[0].min() + lit[0].max()) / 2
radius = (lit[1].max() - lit[1].min()) / 2
disc = np.clip(radius - np.hypot(xx - cx, yy - cy), 0, 1)
colour = colour * (1 - disc[..., None]) + moon * disc[..., None]
glow = glow * (1 - disc) + 255 * disc
span = radius * 1.26
moon_im = Image.fromarray(np.dstack((colour, glow)).astype(np.uint8), 'RGBA')
save(moon_im.crop((round(cx - span), round(cy - span), round(cx + span), round(cy + span))).resize((512, 512), Image.LANCZOS), 'moon')

blades = key_magenta(load(art, 'blades'))
x0, y0, x1, y1 = solid_box(blades)
mx, my, h = (x0 + x1) / 2, (y0 + y1) / 2, max(x1 - x0, y1 - y0) / 2 + 4
blades = blades.crop((round(mx - h), round(my - h), round(mx + h), round(my + h))).resize((640, 640), Image.LANCZOS)
dim = grade(blades.convert('RGB'), 1.3, (0.8, 0.74, 0.86), 0.7, (0.02, 0.015, 0.05))
dim.putalpha(blades.getchannel('A'))
save(dim, 'blades', 90)

# the cat as a shadow spirit: her painted fur outline, warm from the lamp on one side, moonlit on the other
cat = key_green(load(props, 'cat'))
cell = cat.crop((0, 0, cat.width // 3, cat.height))
cell = cell.crop((421 - 345, 701 - 700, 421 + 345, 701 + 4)).resize((552, 563), Image.LANCZOS)
rgba = np.asarray(cell, np.float32)
a = rgba[..., 3] / 255
fur = rgba[..., :3] @ np.array([0.3, 0.59, 0.11], np.float32) / 255


def rim(dx, dy):
    moved = np.roll(np.roll(a, dy, 0), dx, 1)
    edge = np.clip(a - moved, 0, 1)
    return np.asarray(Image.fromarray((edge * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.2)), np.float32)[..., None] / 255


body = np.array([7, 9, 22], np.float32) + (np.clip(fur - 0.45, 0, 1) ** 1.4)[..., None] * np.array([46, 54, 96], np.float32)
body += rim(9, 3) * np.array([255, 158, 70], np.float32) * 1.1 + rim(-9, 4) * np.array([96, 150, 255], np.float32) * 1.0
save(Image.fromarray(np.dstack((body.clip(0, 255), a * 255)).astype(np.uint8), 'RGBA'), 'cat-shadow')
