"""Seamless pictures for the About room: waves.webp (slopes of a wind sea, foam) and rock.webp (cracked stone: height, slopes).
   python scripts/bake-sky-surfaces.py <output folder>"""
import sys
import numpy as np
from PIL import Image
out = sys.argv[1]; N = 512
rng = np.random.default_rng(4)
f = np.fft.fftfreq(N) * N
kx, ky = np.meshgrid(f, f); k = np.hypot(kx, ky); k[0, 0] = 1
def field(power): 
    z = np.fft.fft2(rng.normal(size=(N, N))) * power; z[0, 0] = 0
    return z
def unit(a, clip=3.0):
    a = (a - a.mean()) / a.std(); return np.clip(a / clip, -1, 1) * 0.5 + 0.5
# a sea driven by wind from one side: long crests, sharpened
along = np.abs((kx * 0.86 + ky * 0.5) / k)
z = field(np.exp(-(5.0 / k) ** 2) * k ** -2.15 * (0.25 + along ** 2) * np.exp(-(k / 170) ** 2))
h = np.fft.ifft2(z).real; h /= h.std()
yy, xx = np.meshgrid(np.arange(N), np.arange(N), indexing='ij')
dx = np.fft.ifft2(-1j * kx / k * np.fft.fft2(h)).real; dy = np.fft.ifft2(-1j * ky / k * np.fft.fft2(h)).real
def at(a, y, x):
    y0 = np.floor(y).astype(int); x0 = np.floor(x).astype(int); fy = y - y0; fx = x - x0
    g = lambda j, i: a[j % N, i % N]
    return (g(y0, x0) * (1 - fx) + g(y0, x0 + 1) * fx) * (1 - fy) + (g(y0 + 1, x0) * (1 - fx) + g(y0 + 1, x0 + 1) * fx) * fy
h = at(h, yy + dy * 3.0, xx + dx * 3.0)             # crests narrow, troughs wide
sx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)); sy = (np.roll(h, -1, 0) - np.roll(h, 1, 0))
s = max(sx.std(), sy.std()) * 3.2
# foam: a torn net that gathers on the crests
pts = rng.random((420, 2)) * N
d1 = np.full((N, N), 1e9); d2 = d1.copy()
wx = xx + 9 * np.fft.ifft2(field(np.exp(-(k / 14) ** 2) / k)).real / 0.05 * 0.01; wy = yy
for p in pts:
    ex = np.abs(wx - p[0]); ex = np.minimum(ex, N - ex); ey = np.abs(wy - p[1]); ey = np.minimum(ey, N - ey)
    d = np.hypot(ex, ey); m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); d1 = np.where(m, d, d1)
net = np.clip(1 - (d2 - d1) / 5.0, 0, 1)
fbm = unit(np.fft.ifft2(field(k ** -1.3)).real, 2.4)
foam = np.clip(net * 0.55 + fbm * 0.55 + (h > 0) * 0 + unit(h) * 0.25 - 0.15, 0, 1)
Image.fromarray((np.dstack([np.clip(sx / s, -1, 1) * .5 + .5, np.clip(sy / s, -1, 1) * .5 + .5, foam]) * 255).astype(np.uint8)).save(f'{out}/waves.webp', quality=90, method=6)
# stone: broken faces, cracks between them, fine grain
def ridge(p, a): return 1 - np.abs(unit(np.fft.ifft2(field(np.exp(-(p / k) ** 4) * k ** a)).real, 2.6) * 2 - 1)
r = ridge(3, -2.0) * 0.45 + ridge(9, -1.9) * 0.30 + ridge(26, -1.8) * 0.17 + unit(np.fft.ifft2(field(k ** -0.9)).real) * 0.12
r = unit(r, 2.6)
gx = (np.roll(r, -1, 1) - np.roll(r, 1, 1)); gy = (np.roll(r, -1, 0) - np.roll(r, 1, 0)); s = gx.std() * 3
Image.fromarray((np.dstack([r, np.clip(gx / s, -1, 1) * .5 + .5, np.clip(gy / s, -1, 1) * .5 + .5]) * 255).astype(np.uint8)).save(f'{out}/rock.webp', quality=88, method=6)
