"""Textures for the moon-gate entrance.

    python -I scripts/build-moon-gate.py <painting.png> <painting-4x.png> <depth.npy>

painting     1774 x 887, the coordinate system of everything here
painting-4x  the same picture through an upscaler (Real-ESRGAN x4plus)
depth.npy    0 far .. 1 near, any size (Depth Anything V2)

Writes art.webp (loose petals painted out, they fall for real in the scene),
mask.png (R falling water, G cloud, B blossom), depth.png, bloom.webp (light
that spills from bright things) and door-left/right.webp: the painted open
leaves turned flat, so they can hang closed and swing.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

OUT = Path(__file__).resolve().parent.parent / 'public' / 'textures' / 'moon-gate'
W, H = 1774, 887
MOON = (1184, 227, 217)

WATER = [
    [(206, 418), (230, 418), (228, 525), (208, 525)],                                        # far left isle
    [(470, 462), (482, 478), (445, 505), (432, 560), (432, 800), (356, 800), (358, 520), (420, 498)],
    [(1308, 450), (1352, 448), (1384, 484), (1430, 494), (1446, 560), (1446, 742), (1374, 742), (1366, 500)],
    [(1256, 550), (1322, 552), (1366, 572), (1372, 782), (1270, 782), (1256, 600)],
    [(1493, 545), (1505, 545), (1505, 636), (1493, 636)],
    [(1544, 398), (1564, 398), (1562, 470), (1546, 470)],
    [(1582, 382), (1614, 382), (1612, 484), (1584, 484)],
]
CLOUD = [
    [(0, 530), (90, 500), (180, 545), (290, 500), (350, 640), (356, 800), (600, 790), (560, 887), (330, 887), (330, 700), (0, 650)],
    [(1450, 520), (1620, 470), (1774, 430), (1774, 887), (1560, 887), (1420, 800), (1440, 600)],
    [(1180, 800), (1450, 760), (1560, 830), (1500, 887), (1300, 830)],
]
# boxes holding blossom; only the pink inside them (and its twigs) sways
BLOSSOM = [(0, 0, 790, 215), (0, 180, 440, 390), (0, 610, 340, 887), (268, 250, 680, 440), (1095, 292, 1322, 442)]
# petals frozen in mid-air: centre and half size
LOOSE = [(342, 512, 24, 19), (205, 639, 16, 14), (257, 647, 8, 9), (343, 741, 19, 19), (417, 213, 14, 8),
         (1287, 700, 16, 13), (1729, 598, 14, 14), (1603, 617, 10, 9), (1624, 121, 9, 9), (1663, 101, 10, 7), (1725, 693, 18, 14)]

# How the painter's camera saw the doors; recovered from the painted leaves' corners.
LEAF = dict(hinge=147.0, width=147.0, top=262.0, bottom=520.0, cx=888.0, eye=481.0, dist=456.0, angle=np.radians(70.4))


def polygons(shapes, blur):
    mask = Image.new('L', (W, H), 0)
    draw = ImageDraw.Draw(mask)
    for shape in shapes:
        draw.polygon(shape, fill=255)
    return np.asarray(mask.filter(ImageFilter.GaussianBlur(blur)), np.float32) / 255


def ramp(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def paint_out(art, scale):
    """Clone nearby background over each loose petal, matched in tone at its rim."""
    for cx, cy, rx, ry in LOOSE:
        cx, cy, rx, ry = (int(v * scale) for v in (cx, cy, rx, ry))
        pad = int(10 * scale)
        x0, x1, y0, y1 = max(0, cx - rx - pad), min(art.shape[1], cx + rx + pad), cy - ry - pad, cy + ry + pad
        patch = art[y0:y1, x0:x1]
        yy, xx = np.mgrid[y0:y1, x0:x1]
        d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
        hole, rim = d < 1.0, (d >= 1.0) & (d < 1.45)
        best = None
        for dx, dy in [(0, -1), (0, 1), (-1, 0), (1, 0), (-1, -1), (1, 1), (1, -1), (-1, 1)]:
            sx, sy = int(dx * (2 * rx + pad)), int(dy * (2 * ry + pad))
            if y0 + sy < 0 or y1 + sy > art.shape[0] or x0 + sx < 0 or x1 + sx > art.shape[1]:
                continue
            donor = art[y0 + sy:y1 + sy, x0 + sx:x1 + sx]
            shift = patch[rim].mean(0) - donor[rim].mean(0)
            cost = np.abs(patch[rim] - donor[rim] - shift).mean() + np.abs(shift).mean() * 0.5
            if best is None or cost < best[0]:
                best = (cost, donor + shift)
        a = ramp(1.4 - d, 0, 0.35)[..., None]
        art[y0:y1, x0:x1] = patch * (1 - a) + best[1] * a
        del hole


def flat_leaf(big, side):
    """Undo the perspective of one open leaf. Hinge edge is u=0; output is 4 px per painting px."""
    k, L = big.shape[1] / W, LEAF
    u, v = np.meshgrid((np.arange(int(L['width'] * 4)) + 0.5) / 4, L['top'] + (np.arange(int((L['bottom'] - L['top']) * 4)) + 0.5) / 4)
    s = L['dist'] / (L['dist'] + u * np.sin(L['angle']))
    x = L['cx'] + side * (L['hinge'] - u * np.cos(L['angle'])) * s
    y = L['eye'] + (v - L['eye']) * s
    out = np.stack([ndi.map_coordinates(big[..., c], [y * k, x * k], order=1, mode='nearest') for c in range(3)], -1)
    return out


def closed_leaf(flat):
    """Refit a flattened leaf as a closed door: the painter's leaf is foreshortened more
    than its hinges allow, so its half medallion comes out wide. Rails and planks stretch
    to the full width; the medallion goes back in round, its flat side on the seam."""
    h, w = flat.shape[:2]
    k = w / 540                                     # measured on a 540 x 948 view of the leaf
    px = lambda v: int(round(v * k))
    resize = lambda a, size: np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize(size, Image.LANCZOS), np.float32)
    # the open door is lit from the right; take that light back out
    light = np.interp(np.arange(w) / k, [0, 90, 300, 405, 425, 540], [1, 1, 0.86, 0.72, 0.6, 0.4])[None, :, None]
    lit = flat * light

    out = lit.copy()
    x0, x1, seam = px(84), px(400), px(526)
    planks = lit.copy()
    clean = lit[px(128):px(222), x0:x1]             # bare planks above the medallion
    top, bottom = px(222), px(640)
    tile = np.concatenate([clean[::-1], clean], 0)
    fill = np.concatenate([tile] * 4, 0)[:bottom - top]
    fade = np.clip(np.minimum(np.arange(bottom - top), np.arange(bottom - top)[::-1]) / px(24), 0, 1)[:, None, None]
    planks[top:bottom, x0:x1] = planks[top:bottom, x0:x1] * (1 - fade) + fill * fade
    out[:, x0:seam] = resize(planks[:, x0:x1], (seam - x0, h))

    # medallion: 255 wide half, 377 tall -> round
    mx0, mx1, my0, my1 = px(150), px(404), px(233), px(614)
    r = (my1 - my0) // 2
    disc = resize(lit[my0:my1, mx0:mx1], (r, my1 - my0))
    yy, xx = np.mgrid[0:my1 - my0, 0:r]
    a = ramp(r - np.hypot(xx - r, yy - (my1 - my0) / 2), 0, 3)[..., None]
    sy, sx = np.mgrid[-px(16):my1 - my0 + px(16), -px(16):r]
    shade = ramp(r + px(16) - np.hypot(sx - r, sy - (my1 - my0) / 2), 0, px(16))[..., None]
    out[my0 - px(16):my1 + px(16), seam - r - px(16):seam] *= 1 - 0.5 * shade
    out[my0:my1, seam - r:seam] = out[my0:my1, seam - r:seam] * (1 - a) + disc * 1.12 * a

    # brass strip where the leaves meet
    out[:, seam:] = resize(lit[:, px(404):px(421)], (w - seam, h)) * 0.85
    return out


def save(array, name, **kw):
    Image.fromarray(np.clip(array + 0.5, 0, 255).astype(np.uint8)).save(OUT / name, **kw)


def main(source, upscaled, depth_file):
    OUT.mkdir(parents=True, exist_ok=True)
    ref = np.asarray(Image.open(source).convert('RGB').resize((W, H), Image.LANCZOS), np.float32).copy()
    lum = ref @ np.array([0.299, 0.587, 0.114], np.float32)

    # the upscaled picture, with a little of the original's own texture kept
    size = (W * 2, H * 2)
    big4 = Image.open(upscaled).convert('RGB')
    soft = Image.fromarray(ref.astype(np.uint8)).resize(size, Image.LANCZOS)
    art = np.asarray(Image.blend(big4.resize(size, Image.LANCZOS), soft, 0.22), np.float32).copy()
    paint_out(art, 2)
    save(art, 'art.webp', quality=88, method=6)

    for side, name in ((-1, 'door-left.webp'), (1, 'door-right.webp')):
        leaf = closed_leaf(flat_leaf(np.asarray(big4, np.float32), side))
        save(leaf if side < 0 else leaf[:, ::-1], name, quality=90, method=6)

    clean = np.asarray(Image.fromarray(art.astype(np.uint8)).resize((W, H), Image.BOX), np.float32)
    r, g, b = clean[..., 0], clean[..., 1], clean[..., 2]           # from here on without the loose petals

    near = np.load(depth_file).astype(np.float32)
    near = np.asarray(Image.fromarray(near).resize((W, H), Image.BILINEAR))
    for cx, cy, rx, ry in LOOSE:
        box = np.s_[max(0, cy - ry - 14):cy + ry + 14, max(0, cx - rx - 14):cx + rx + 14]
        near = near.copy()
        near[box] = np.minimum(near[box], np.percentile(near[box], 20))
    # loose petals have no place in the depth map; edges are widened so outlines travel with their object
    near = ndi.gaussian_filter(ndi.maximum_filter(near, 5), 0.8)
    yy, xx = np.mgrid[0:H, 0:W]
    # the blurred branch in the lower left corner is the closest thing there is, whatever the model says
    twig = ((r - g > 40) & (r > 90) & (xx < 345) & (yy > 608)).astype(np.float32)
    near = np.maximum(near, 0.72 * np.clip(ndi.gaussian_filter(ndi.maximum_filter(twig, 13), 5) * 1.3, 0, 1))
    near = np.where(np.hypot(xx - MOON[0], yy - MOON[1]) < MOON[2] + 6, np.where(near < 0.075, 0, near), near)
    Image.fromarray((np.sqrt(np.clip(near, 0, 1)) * 255).astype(np.uint8)).resize((W * 3 // 4, H * 3 // 4), Image.BILINEAR).save(OUT / 'depth.png', optimize=True)

    lum2 = clean @ np.array([0.299, 0.587, 0.114], np.float32)
    water = polygons(WATER, 3) * ramp(lum, 55, 120)
    far = ramp(0.05 - near, 0, 0.03) * ramp(np.hypot(xx - MOON[0], yy - MOON[1]), MOON[2] + 6, MOON[2] + 40)
    cloud = np.maximum(polygons(CLOUD, 14) * ramp(lum2, 40, 90), far * ramp(ndi.gaussian_filter(lum2, 7), 48, 80))
    cloud = ndi.gaussian_filter(cloud, 4) * (1 - ndi.gaussian_filter(polygons(WATER, 2), 4))
    pink = ((r > 120) & (r - g > 45) & (b - g > 5)).astype(np.uint8) * 255
    spread = Image.fromarray(pink).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(5))
    boxes = polygons([[(x0, y0), (x1, y0), (x1, y1), (x0, y1)] for x0, y0, x1, y1 in BLOSSOM], 6)
    sway = np.asarray(spread, np.float32) / 255 * boxes
    save(np.stack([water, cloud, sway], -1) * 255, 'mask.png', optimize=True)

    # spill of light, without the doorway's own (that one depends on the doors)
    glow = clean * ramp(lum2, 120, 215)[..., None]
    glow[230:, 725:1050] *= 0.0
    glow[480:, 725:1050] = 0
    small = np.asarray(Image.fromarray(glow.astype(np.uint8)).resize((444, 222), Image.BOX), np.float32)
    bloom = sum(w * np.stack([ndi.gaussian_filter(small[..., c], s) for c in range(3)], -1) for w, s in ((0.8, 2.5), (0.9, 7), (1.0, 18)))
    save(bloom, 'bloom.webp', quality=92)
    print('wrote', OUT)


if __name__ == '__main__':
    main(*sys.argv[1:4])
