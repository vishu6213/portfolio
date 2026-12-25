"""Textures of the gallery veranda, from CC0 / public domain photographs:
sky and mountains: Poly Haven "kiara_1_dawn"; wood and linen: Poly Haven; moon: NASA LRO colour map.
usage: python build-gallery-evening.py <folder with the downloaded sources> [folder with the website screenshots]"""
import sys
import numpy as np
from pathlib import Path
from PIL import Image

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / 'public/textures/gallery/evening'
OUT.mkdir(parents=True, exist_ok=True)
load = lambda name: Image.open(SRC / name).convert('RGB')


def sky():
    """180 degrees around the afterglow, from just under the horizon to 62 degrees up."""
    im = load('kiara.jpg')
    w, h = im.size
    wide = np.asarray(im)
    left = int(w * .625) - w // 4
    rows = slice(int(h * (90 - 62) / 180), int(h * (90 + 1.0) / 180))
    cut = np.take(wide, np.arange(left, left + w // 2) % w, axis=1)[rows]
    # half an hour later: darker and deeper, the glow only left near the ridge
    c = (cut / 255.0).astype(np.float32) ** 2.2
    up = np.linspace(62, -1, len(c), dtype=np.float32)[:, None, None]
    grey = c.mean(axis=2, keepdims=True)
    c = np.clip(grey + (c - grey) * 1.45, 0, None)
    high = np.clip((up - 4) / 44, 0, 1) ** .7
    c = c * ((1 - high) * np.array([.60, .36, .40]) + high * np.array([.085, .095, .27]))
    c = np.clip(c, 0, 1) ** 1.12
    c += (np.random.default_rng(1).random(c.shape[:2] + (1,)) - .5) * .0015     # no banding
    Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255).astype('uint8')).save(OUT / 'sky.webp', quality=88, method=6)


def moon(size=512):
    face = np.asarray(load('moon.tif')).astype(np.float32) / 255
    h, w, _ = face.shape
    y, x = np.mgrid[1:-1:size * 1j, -1:1:size * 1j] * 1.02
    r2 = x * x + y * y
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    lon, lat = np.arctan2(x, z), np.arcsin(np.clip(y, -1, 1))
    c = face[np.clip(((.5 - lat / np.pi) * h).astype(int), 0, h - 1), ((lon / (2 * np.pi) + .5) * w).astype(int) % w]
    c = np.clip((c - .12) * 1.75, 0, 1) ** .9 * (0.72 + .28 * z[..., None])
    a = np.clip((1 - np.sqrt(r2)) * size / 2.6, 0, 1)
    Image.fromarray((np.dstack([c, a]) * 255).astype('uint8'), 'RGBA').save(OUT / 'moon.webp', quality=90)


def wood(name, size, turn):
    """name.webp: colour. name_relief.webp: normal x, normal y, roughness."""
    pick = lambda m: load(f'{name}_{m}.jpg').resize((size, size), Image.LANCZOS)
    colour, normal, rough = pick('diff'), np.asarray(pick('nor_gl')), np.asarray(pick('rough'))[..., 0]
    relief = np.dstack([normal[..., 0], normal[..., 1], rough])
    if turn:                                                        # boards run away from the visitor
        colour = colour.rotate(90)
        relief = np.rot90(relief).copy()
        relief[..., 0], relief[..., 1] = 255 - np.rot90(normal[..., 1]), np.rot90(normal[..., 0])
    colour.save(OUT / f'{name}.webp', quality=84)
    Image.fromarray(relief).save(OUT / f'{name}_relief.webp', quality=88)


def waves(size=512):
    """Tiling slopes of wind waves: random waves, strongest along the wind, summed in frequency space."""
    rng = np.random.default_rng(4)
    fy, fx = np.meshgrid(np.fft.fftfreq(size) * size, np.fft.fftfreq(size) * size, indexing='ij')
    k = np.hypot(fx, fy); k[0, 0] = 1
    towards = (fx * .35 + fy * .94) / k
    amp = np.where((k > 2.5) & (k < 120), np.exp(-(4 / k) ** 2) * k ** -1.75, 0) * (.22 + towards ** 2)
    spec = np.fft.fft2(rng.standard_normal((size, size))) * amp
    slope = [np.real(np.fft.ifft2(spec * 1j * f)) for f in (fx, fy)]
    s = max(np.std(slope[0]), np.std(slope[1])) * 3.6
    img = np.dstack([np.clip(v / s * .5 + .5, 0, 1) for v in slope] + [np.full((size, size), .5)])
    Image.fromarray((img * 255).astype('uint8')).save(OUT / 'waves.webp', quality=92)


def linen(size=512):
    n = np.asarray(load('linen_nor.jpg').resize((size, size), Image.LANCZOS))
    Image.fromarray(n).save(OUT / 'linen.webp', quality=86)


for job in (sky, moon, waves, linen):
    job()
wood('deck', 1024, True)
wood('beam', 512, False)


def projects(folder):
    """Real screenshots of the live sites; `rag` is a designed preview, that project has no public link yet."""
    for name, front, detail in (('neurobase', 'neuro1', 'neuro2'), ('rag', 'rag1', 'rag2'), ('task-manager', 'task1', 'task2')):
        for source, suffix in ((front, ''), (detail, '_detail')):
            if source is None:
                continue
            im = Image.open(folder / f'{source}.png').convert('RGB')
            im.crop((0, 0, im.width - (24 if suffix and name != 'rag' else 0), im.height)).resize((1280, 800), Image.LANCZOS).save(OUT / f'project_{name}{suffix}.webp', quality=88)


if len(sys.argv) > 2:
    projects(Path(sys.argv[2]))
