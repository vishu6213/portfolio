"""Bakes the mountains of the About room: rain-carved relief, colours, normals, shade and streams.
   python scripts/bake-sky-mountains.py <output folder>      (needs numpy, scipy, numba, Pillow)
   route_x and the carved valley must match routeX/HEIGHTS in src/components/canvas/rooms/About/sky/flight.js"""
import json, sys
import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, zoom

out = sys.argv[1]
W, D = 300.0, 150.0            # across, along
S0 = 172.0                     # where on the route it starts
WATER = -46.0
NX, NS = 1024, 512
rng = np.random.default_rng(12)

def ss(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
def bump(s, a, b, c, d): return ss(s, a, b) * (1 - ss(s, c, d))
LOOP = 600.0
def route_x(s): return np.sin(s * 2 * np.pi / LOOP * 2 + 0.4) * 3.4 + bump(s, 186, 206, 270, 292) * np.sin((s - 186) * 2 * np.pi / 64) * 9

def noise(shape, cells, seed):
    r = np.random.default_rng(seed)
    g = r.random((cells[0] + 4, cells[1] + 4)) * 2 - 1
    y = np.linspace(1, cells[0] + 1, shape[0]); x = np.linspace(1, cells[1] + 1, shape[1])
    return map_coordinates(g, np.meshgrid(y, x, indexing='ij'), order=3)
def ridged(shape, base, octaves, seed, sharp=1.0):
    total = np.zeros(shape); amp = 1.0; weight = 1.0; norm = 0
    for o in range(octaves):
        n = 1 - np.abs(noise(shape, (base * 2 ** o, base * 2 ** (o + 1)), seed + o)) ** sharp * 1.25
        n = np.clip(n, 0, 1) ** 2 * weight
        total += n * amp; norm += amp
        weight = np.clip(n * 1.8, 0, 1); amp *= 0.48
    return total / norm

s = np.linspace(S0, S0 + D, NS)[:, None]
x = np.linspace(-W / 2, W / 2, NX)[None, :]
warp = noise((NS, NX), (6, 12), 90) * 7
off = np.abs(x - route_x(s) + warp * ss(np.abs(x - route_x(s)), 8, 40))
ends = bump(s, 176, 204, 288, 319) * (1 - ss(np.abs(x), 88, 146))
wall = ss(off, 7.5, 46) ** 0.92
near = np.exp(-((off - 34) / 26) ** 2)
peaks = np.minimum(ridged((NS, NX), 6, 7, 5) * 66 + ridged((NS, NX), 13, 5, 40) * 20, 200)
h = WATER - 9 + ends * wall * (24 + peaks * (0.72 + 0.42 * near)) + ends * ss(off, 5, 13) * 6

@njit(cache=False)
def erode(h, n, seed):
    np.random.seed(seed)
    H, W = h.shape
    for _ in range(n):
        x = np.random.random() * (W - 3) + 1; y = np.random.random() * (H - 3) + 1
        dx = dy = 0.0; v = 1.0; w = 1.0; sed = 0.0
        for _ in range(70):
            i = int(x); j = int(y); fx = x - i; fy = y - j
            a = h[j, i]; b = h[j, i+1]; c = h[j+1, i]; d = h[j+1, i+1]
            gx = (b - a) * (1 - fy) + (d - c) * fy; gy = (c - a) * (1 - fx) + (d - b) * fx
            z = a*(1-fx)*(1-fy) + b*fx*(1-fy) + c*(1-fx)*fy + d*fx*fy
            dx = dx * 0.08 - gx * 0.92; dy = dy * 0.08 - gy * 0.92
            l = (dx*dx + dy*dy) ** 0.5
            if l < 1e-6: break
            dx /= l; dy /= l
            nx = x + dx; ny = y + dy
            if nx < 1 or ny < 1 or nx >= W - 2 or ny >= H - 2: break
            i2 = int(nx); j2 = int(ny); f2 = nx - i2; g2 = ny - j2
            z2 = h[j2, i2]*(1-f2)*(1-g2) + h[j2, i2+1]*f2*(1-g2) + h[j2+1, i2]*(1-f2)*g2 + h[j2+1, i2+1]*f2*g2
            dz = z2 - z
            cap = max(-dz, 0.01) * v * w * 4.0
            if sed > cap or dz > 0:
                q = min(dz, sed) if dz > 0 else (sed - cap) * 0.3
                sed -= q
                h[j, i] += q*(1-fx)*(1-fy); h[j, i+1] += q*fx*(1-fy); h[j+1, i] += q*(1-fx)*fy; h[j+1, i+1] += q*fx*fy
            else:
                q = min((cap - sed) * 0.3, -dz)
                for jj in range(-1, 3):
                    for ii in range(-1, 3):
                        r = ((ii - fx) ** 2 + (jj - fy) ** 2) ** 0.5
                        k = max(0.0, 1.9 - r) / 11.0
                        h[min(max(j+jj, 0), H-1), min(max(i+ii, 0), W-1)] -= q * k
                sed += q
            v = min((v * v + max(-dz, 0) * 2.2) ** 0.5, 3.5); w *= 0.985
            x = nx; y = ny
    return h
h = erode(h.astype(np.float64), 420000, 3)
# broken strata: hard layers stand out as ledges on steep ground
def slope_of(h, step):
    gy, gx = np.gradient(h, step)
    return gx, gy
gx, gy = slope_of(h, W / NX)
steep = ss(np.hypot(gx, gy), 0.9, 2.2)
tilt = h + x * 0.10 + noise((NS, NX), (12, 24), 7) * 1.6
h += steep * (np.abs((tilt * 0.36) % 1 - 0.5) - 0.25) * 1.5
# always leave the air around the route free
free = (-35 * ss(s, 184, 232) * (1 - ss(s, 250, 292)) - 6.5)
d0 = np.abs(x - route_x(s))
h = np.minimum(h, free + np.maximum(0, d0 - 6.0) * 2.4)
sides = np.minimum(np.minimum(ss(np.linspace(0, 1, NS), 0, .06), 1 - ss(np.linspace(0, 1, NS), .94, 1))[:, None], np.minimum(ss(np.linspace(0, 1, NX), 0, .04), 1 - ss(np.linspace(0, 1, NX), .96, 1))[None, :])
h = (WATER - 9) + (h - WATER + 9) * sides

# the mesh: columns crowd around the route
MX, MS = 260, 200
u = np.linspace(-1, 1, MX)
def across(u): return np.sign(u) * (np.abs(u) * 0.34 + np.abs(u) ** 2.4 * 0.66)
ms = np.linspace(S0, S0 + D, MS)
mx = np.clip(route_x(ms)[:, None] * (1 - np.abs(u)[None, :] ** 2) + across(u)[None, :] * W / 2, -W / 2, W / 2)
soft = gaussian_filter(h, 0.6)
# as smooth as its triangles are wide: no needles
away = ss(np.abs(np.linspace(-W / 2, W / 2, NX))[None, :], 14, 70)
soft = soft * (1 - away) + gaussian_filter(h, 2.6) * away
soft = np.where(soft > 8, 8 + 34 * (1 - np.exp(-(soft - 8) / 34)), soft)
mh = map_coordinates(soft, [np.repeat(((ms - S0) / D * (NS - 1))[:, None], MX, 1), (mx / W + 0.5) * (NX - 1)], order=1)
np.round((mh + 60) / 120 * 65535).clip(0, 65535).astype('<u2').tofile(f'{out}/mountains.bin')

# fine picture data at twice the size
F = 2
H = zoom(soft, F, order=3); HS, HX = H.shape
step = W / HX
X = np.linspace(-W / 2, W / 2, HX)[None, :]; S = np.linspace(S0, S0 + D, HS)[:, None]
crag = ridged((HS, HX), 48, 4, 70) - 0.4
gx, gy = slope_of(H, step); st = np.hypot(gx, gy)
H2 = H + crag * (0.25 + 1.0 * ss(st, 0.7, 1.8))
gx, gy = slope_of(H2, step)
n = np.dstack([-gx, np.ones_like(gx), gy]); n /= np.linalg.norm(n, axis=2, keepdims=True)     # world: x, up, z = -s
ao = np.ones_like(H)
for r in (3, 9, 27): ao *= 1 - np.clip((gaussian_filter(H2, r) - H2) / (r * step) * 0.55, 0, 0.42)
sun = np.array([-0.74, 0.50, -0.10]); sun /= np.linalg.norm(sun)
shade = np.ones_like(H); base = H2
yy, xx = np.meshgrid(np.arange(HS, dtype=np.float32), np.arange(HX, dtype=np.float32), indexing='ij')
t = 0.6
while t < 90:
    above = map_coordinates(base, [yy - sun[2] * t / step, xx + sun[0] * t / step], order=1, mode='nearest')
    shade = np.minimum(shade, np.clip(0.5 + (H2 + sun[1] * t - above) / (0.035 * t + 0.25), 0, 1)); t *= 1.16
shade = gaussian_filter(shade, 0.7)

big = noise((HS, HX), (10, 20), 200); mid = noise((HS, HX), (60, 120), 201); fine = noise((HS, HX), (256, 512), 202)
st2 = np.hypot(gx, gy)
layers = np.sin((H + X * 0.10 + mid * 0.8) * 2.4) * 0.5 + np.sin((H + mid) * 6.1) * 0.25
rock = np.array([138, 130, 130]) * 1.0 + layers[..., None] * np.array([17, 14, 11]) + mid[..., None] * 13 + fine[..., None] * 13 + big[..., None] * np.array([10, 4, -5])
grass = np.array([112, 150, 66]) + big[..., None] * np.array([22, 14, 4]) + fine[..., None] * 11
wood = np.array([52, 92, 54]) + mid[..., None] * 9 + fine[..., None] * 13
snow = np.array([240, 246, 255]) + fine[..., None] * 5
green = ss(1.45 - st2 + mid * 0.25, 0, 0.5) * (1 - ss(H + big * 6, -14, -2))
forest = green * ss(big + mid * 0.7 + fine * 0.3, -0.35, 0.15)
white = ss(1.55 - st2 + mid * 0.3 + (H + 4) * 0.03, 0.0, 0.35) * ss(H + mid * 4 + big * 5, -9, -1)
col = rock
for mask, paint in ((green, grass), (forest, wood), (white, snow)): col = col * (1 - mask[..., None]) + paint * mask[..., None]
wet = 1 - ss(H, WATER + 0.3, WATER + 1.6)
col = col * (1 - 0.45 * wet[..., None])
rgba = np.dstack([col * (0.42 + 0.58 * ao[..., None]), np.clip((H - WATER) / 12 + 0.5, 0, 1) * 255]).clip(0, 255).astype(np.uint8)
Image.fromarray(rgba).save(f'{out}/mountains.webp', quality=84, method=6, exact=True, alpha_quality=80)
Image.fromarray((np.dstack([n[..., 0] * 0.5 + 0.5, n[..., 2] * 0.5 + 0.5, shade]) * 255).clip(0, 255).astype(np.uint8)).save(f'{out}/mountains_relief.webp', quality=82, method=6)

# streams: down the steepest way, from high ground near the route
ground = gaussian_filter(h, 1.2); gy, gx = np.gradient(ground)
streams = []
for tries in range(6000):
    a = rng.uniform(200, 292); side = rng.choice([-1, 1]); b = float(route_x(np.array(a))) + side * rng.uniform(17, 34)
    px, py = (b / W + 0.5) * (NX - 1), (a - S0) / D * (NS - 1)
    top = ground[int(py), int(px)]
    if not -26 < top < -4: continue
    line = []
    for _ in range(260):
        z = ground[int(py), int(px)]
        line.append([round((px / (NX - 1) - 0.5) * W, 2), round(z, 2), round(S0 + py / (NS - 1) * D, 2)])
        if z < WATER - 0.4: break
        vx, vy = gx[int(py), int(px)], gy[int(py), int(px)]; l = np.hypot(vx, vy)
        if l < 0.03: break
        px -= vx / l; py -= vy / l
        if not (2 < px < NX - 3 and 2 < py < NS - 3): break
    if line[-1][1] > WATER + 0.6 or len(line) < 20: continue
    drop = (line[0][1] - line[-1][1]) / (len(line) * W / NX)
    if any(abs(l2['at'] - a) < 11 and l2['side'] == side for l2 in streams): continue
    if drop > 1.05: streams.append({'at': a, 'side': int(side), 'line': line[::4] + [line[-1]], 'drop': drop})
    if len(streams) >= 7: break
# trees stand on gentle green ground close enough to be seen
trees = []
gyy, gxx = np.gradient(soft, W / NX); sl = np.hypot(gxx, gyy)
while len(trees) < 3 * 6500:
    a = rng.uniform(178, 316); b = float(route_x(np.array(a))) + rng.choice([-1, 1]) * (7 + abs(rng.normal(0, 24)))
    j, i = int((a - S0) / D * (NS - 1)), int((b / W + 0.5) * (NX - 1))
    if not (0 <= i < NX): continue
    z = soft[j, i]
    if not (WATER + 0.7 < z < -7 + rng.normal(0, 3)) or sl[j, i] > 1.5 or big[j * 2, i * 2] + rng.normal(0, .4) < -0.35: continue
    trees += [b, z, a]
np.round((np.array(trees) + 400) * 60).astype('<u2').tofile(f'{out}/mountain_trees.bin')
json.dump([st['line'] for st in streams], open(f'{out}/mountain_streams.json', 'w'), separators=(',', ':'))
print('peak', h.max(), 'streams', len(streams), [round(q['drop'], 2) for q in streams])

view = (np.array(rgba[..., :3]) * (0.35 + 0.8 * (shade * np.clip(n @ sun, 0, 1))[..., None])).clip(0, 255).astype(np.uint8)
view[H < WATER] = [40, 90, 130]
Image.fromarray(view).save(f'{out}/_preview.png')
