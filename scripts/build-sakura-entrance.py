"""Textures of the sakura entrance: blossom clusters for the 3D trees and the two door leaves.
The doors are assembled from the corridor's own artwork so inside and outside match."""
import math
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / 'public'
ART, OUT = ROOT / 'textures/corridor/sakura', ROOT / 'models/sakura-gate'
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(11)


def flower(radius, tint, light):
    s = radius * 8
    im = Image.new('RGBA', (s, s), (*tint, 0))
    for k in range(5):
        petal = Image.new('L', (s, s), 0)
        d = ImageDraw.Draw(petal)
        d.ellipse([s * .36, s * .06, s * .64, s * .5], fill=255)
        d.polygon([(s * .46, s * .03), (s * .54, s * .03), (s * .5, s * .115)], fill=0)
        yy, xx = np.mgrid[0:s, 0:s] / s
        far = np.clip((.5 - yy) / .42, 0, 1)                       # 0 at the heart, 1 at the tip
        vein = .035 * np.cos((xx - .5) * 160) * far
        side = 1 - .16 * np.abs(xx - .5) / .14
        base, tip = np.array(tint) * .80 + np.array([36, 0, 14]), np.array(tint)
        rgb = (base + (tip - base) * far[..., None] ** .6) * ((side + vein)[..., None]) * light
        layer = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.asarray(petal)]).astype('uint8'), 'RGBA')
        layer = layer.rotate(72 * k + rng.uniform(-6, 6), Image.BICUBIC, center=(s / 2, s / 2))
        im.alpha_composite(layer)
    d = ImageDraw.Draw(im)
    for _ in range(9):
        a, r = rng.uniform(0, 6.28), rng.uniform(.03, .11) * s
        x, y = s / 2 + math.cos(a) * r, s / 2 + math.sin(a) * r
        d.line([s / 2, s / 2, x, y], fill=(206, 92, 122, 220), width=max(1, s // 90))
        d.ellipse([x - s * .011, y - s * .011, x + s * .011, y + s * .011], fill=(240, 196, 110, 255))
    turn = Image.new('RGBA', (s, s), (*tint, 0))
    turn.alpha_composite(im)
    turn = turn.resize((s, max(8, int(s * rng.uniform(.55, 1)))), Image.LANCZOS).rotate(rng.uniform(0, 360), Image.BICUBIC, expand=True)
    return turn.resize((max(2, turn.width // 4), max(2, turn.height // 4)), Image.LANCZOS)


def blossoms(size=512):
    sheet = Image.new('RGBA', (size * 2, size * 2), (244, 186, 204, 0))
    for cell in range(4):
        im = Image.new('RGBA', (size, size), (244, 186, 204, 0))
        d = ImageDraw.Draw(im)
        clumps = [(rng.normal(.5, .15), rng.normal(.5, .13), rng.uniform(.11, .17)) for _ in range(9)]
        for x, y, _ in clumps:                                      # twigs
            d.line([size * .5, size * .56, (x * .7 + .15) * size, (y * .7 + .15) * size], fill=(92, 58, 52, 255), width=4)
        n = 460
        for i in range(n):
            cx, cy, r = clumps[rng.integers(len(clumps))]
            x, y = rng.normal(cx, r * .62), rng.normal(cy, r * .58)
            if (x - .5) ** 2 + (y - .5) ** 2 > .2:
                continue
            depth = i / n                                           # later ones lie in front
            light = .80 + .24 * depth + .07 * (.5 - y)
            pale = rng.uniform(0, 1)
            tint = tuple(int(a + (b - a) * pale) for a, b in zip((250, 184, 205), (255, 232, 238)))
            f = flower(int(rng.uniform(15, 22)), tint, light)
            im.alpha_composite(f, (int(np.clip(x * size - f.width / 2, 0, size - f.width)), int(np.clip(y * size - f.height / 2, 0, size - f.height))))
        sheet.alpha_composite(im, ((cell % 2) * size, (cell // 2) * size))
    a = np.asarray(sheet).copy()
    solid = np.asarray(sheet.filter(ImageFilter.GaussianBlur(6)))    # colour under the clear pixels, so edges stay pink
    clear = a[..., 3] < 8
    a[clear, :3] = np.where(solid[clear, 3:] > 4, solid[clear, :3], (244, 186, 204))
    Image.fromarray(a).save(OUT / 'blossom.webp', quality=88, exact=True)


def doors():
    door = Image.open(ART / 'door_about.webp').convert('RGB')        # handle on its right edge
    panel = (68, 66, 442, 590)
    scene = Image.open(ART / 'gate_top.webp').convert('RGB').crop((34, 34, 990, 520))
    w, h = panel[2] - panel[0], panel[3] - panel[1]
    scale = h / scene.height
    scene = scene.resize((round(scene.width * scale), h), Image.LANCZOS)
    left = max(0, (scene.width - 2 * w) // 2 - 95)                  # the crane flies on one leaf, the sun rises on the other
    for side in (0, 1):
        leaf = door if side == 0 else door.transpose(Image.FLIP_LEFT_RIGHT)
        if side:                                                     # keep the wave the right way round
            box = (68, 660, 442, 926)
            leaf.paste(door.crop(box), (512 - box[2], box[1]))
        leaf = leaf.copy()
        at = panel[0] if side == 0 else 512 - panel[2]
        cut = scene.crop((left + side * w, 0, left + side * w + w, h))
        edge = np.asarray(cut, np.float32)
        yy, xx = np.mgrid[0:h, 0:w]
        near = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy))
        cut = Image.fromarray(np.clip(edge * (.72 + .28 * np.clip(near / 16, 0, 1))[..., None], 0, 255).astype('uint8'))
        leaf.paste(cut, (at, panel[1]))
        leaf.resize((768, 1536), Image.LANCZOS).save(OUT / f"door_{'right' if side else 'left'}.webp", quality=88)


def wood():
    """The corridor's beam without its outlined border, turned upright and mirrored so it tiles."""
    beam = Image.open(ART / 'beam.webp').convert('RGB').crop((24, 26, 488, 104)).rotate(90, expand=True).resize((256, 512), Image.LANCZOS)
    tile = Image.new('RGB', (512, 1024))
    for x in (0, 1):
        for y in (0, 1):
            part = beam.transpose(Image.FLIP_LEFT_RIGHT) if x else beam
            tile.paste(part.transpose(Image.FLIP_TOP_BOTTOM) if y else part, (x * 256, y * 512))
    a = np.asarray(tile, np.float32)
    a = a.mean(axis=(0, 1)) + (a - a.mean(axis=(0, 1))) * 1.25           # a little more grain, it is seen from close by
    Image.fromarray(np.clip(a, 0, 255).astype('uint8')).save(OUT / 'wood.webp', quality=86)


blossoms()
doors()
wood()
