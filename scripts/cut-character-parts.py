# Cuts the green-screen character into separately moving parts (body with the sword arm, jeans, tassel) and the closed-eyes patch.
# usage: python scripts/cut-character-parts.py <figure4x.png> <head4x.png> <closed-eyes-face.png>
#   figure4x: the full art, 3280x6144; head4x: the original portrait art the face is taken from, 2864x6144
import json, pathlib, sys
import numpy as np
import cv2
from scipy import ndimage

OUT = pathlib.Path(__file__).resolve().parents[1] / 'public/textures/corridor/sakura'
SCALE = 2400 / 6144
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

def key(path):
    """Removes the green backdrop: returns colours without green edges, and coverage."""
    f = cv2.imread(path).astype(np.float32)
    H = f.shape[0]
    excess = f[..., 1] - np.maximum(f[..., 0], f[..., 2])
    alpha = np.clip(1 - (excess - 12) / 190, 0, 1)
    lab, _ = ndimage.label(alpha > .5)
    sizes = np.bincount(lab.ravel()); sizes[0] = 0
    alpha *= cv2.dilate((lab == sizes.argmax()).astype(np.uint8), np.ones((9, 9), np.uint8))
    inner = cv2.erode((alpha > .97).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    soles = np.arange(H)[:, None] > H * .965
    edge = cv2.distanceTransform((alpha > .5).astype(np.uint8), cv2.DIST_L2, 5) < 26
    inner &= ~(soles & edge & (cv2.dilate((f.max(2) < 150).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0))
    idx = ndimage.distance_transform_edt(~inner, return_distances=False, return_indices=True)
    rgb = f[tuple(idx)]
    rgb[..., 1] = np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2]))
    return f, rgb, np.clip((cv2.GaussianBlur(alpha, (0, 0), 1.6) - .55) / .4, 0, 1), cv2.distanceTransform(inner.astype(np.uint8), cv2.DIST_L2, 5)

def luma(c): return c @ np.array([.114, .587, .299], np.float32)

raw, rgb, alpha, depth = key(sys.argv[1])
H, W = alpha.shape
Y, X = np.mgrid[0:H, 0:W].astype(np.float32)

# ---- hair: the backdrop tints its outer strands, bring those back to a dark brown ----
near = np.clip(1.6 - depth / 45, 0, 1) * np.clip((np.where(X > 1700, 515, 590) - Y) / 30, 0, 1)
light = luma(rgb)
brown = np.minimum(light, 40 + (light - 40) * .38)[..., None] * np.array([.78, .95, 1.19], np.float32)
rgb = rgb * (1 - near[..., None]) + brown * near[..., None]

# ---- the original face, so the likeness stays exactly the same ----
portrait = cv2.imread(sys.argv[2])
q = .5
small = lambda im: cv2.GaussianBlur(cv2.cvtColor(cv2.resize(im, None, fx=q, fy=q, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY), (0, 0), 1.5)
start = np.float32([[1.03, 0, (1395 - 1533 * 1.03) * q], [0, 1.03, -8 * q]])
use = np.zeros((600, portrait.shape[1] // 2), np.uint8); cv2.ellipse(use, (int(1388 * q), int(645 * q)), (int(190 * q), int(215 * q)), 0, 0, 360, 255, -1)
fit, warp = cv2.findTransformECC(small(raw.astype(np.uint8))[:550], small(portrait)[:600], start, cv2.MOTION_AFFINE, (3, 400, 1e-7), use, 5)
warp[:, 2] /= q
print('face fit', round(fit, 4), warp.round(3).tolist())
def place(im, m): return cv2.warpAffine(im, m, (W, H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP).astype(np.float32)
face = place(portrait, warp)
oval = np.clip((1 - np.sqrt(((X - 1525) / 185) ** 2 + ((Y - 672) / 185) ** 2)) / .16, 0, 1)
oval = oval * oval * (3 - 2 * oval)
low = lambda im: cv2.GaussianBlur(im[300:1100, 1100:1950], (0, 0), 38)
tint = np.zeros_like(rgb); tint[300:1100, 1100:1950] = low(rgb) - low(face)
face += tint * .8
rgb = rgb * (1 - oval[..., None]) + face * oval[..., None]

# the jaw line ends in a red blot at the outline: paint it over with the skin around it
jy, jx = slice(750, 840), slice(1290, 1370)
patch = np.clip(rgb[jy, jx], 0, 255).astype(np.uint8)
blot = cv2.dilate(((rgb[jy, jx, 2] - rgb[jy, jx, 1] > 85) & (X[jy, jx] < 1348) & (Y[jy, jx] > 768)).astype(np.uint8), np.ones((9, 9), np.uint8))
rgb[jy, jx] = np.where(blot[..., None] > 0, cv2.inpaint(patch, blot, 5, cv2.INPAINT_TELEA), rgb[jy, jx])

# ---- white cotton: take the pink out ----
light = luma(rgb)
sat = (rgb.max(2) - rgb.min(2)) / (rgb.max(2) + 1)
white = cv2.GaussianBlur((smooth(105, 150, light) * (1 - smooth(.16, .27, sat)) * (Y > 900)).astype(np.float32), (0, 0), 2)
clean = light[..., None] * np.array([1.0, 1.005, 1.012], np.float32) * 1.03
rgb = rgb * (1 - .72 * white[..., None]) + clean * .72 * white[..., None]

# ---- where the jeans start: along the shirt hem, belt opening, thumb and pocket ----
hem = np.array([(921, 3050), (966, 2903), (982, 2844), (1006, 2866), (1050, 2903), (1100, 2926), (1150, 2939), (1200, 2962), (1275, 3000), (1359, 3029),
                (1369, 3006), (1400, 2875), (1450, 2703), (1477, 2626), (1634, 2625), (1700, 2692), (1752, 2747), (1800, 2723), (1862, 2687), (1900, 2656),
                (1931, 2628), (1959, 2602), (1994, 2607), (2025, 2624), (1975, 2650), (1937, 2687), (1887, 2737), (1844, 2812), (1853, 2830), (1875, 2836),
                (1903, 2828), (1944, 2787), (1984, 2757), (2000, 2775), (2050, 2816), (2100, 2859), (2148, 2895), (2164, 2881), (3100, 2881)], np.float32)
outer = [(W, H), (150, H), (150, 5330), (400, 5290), (470, 5245), (505, 5150), (530, 4900), (560, 4700), (630, 4350), (690, 4000), (740, 3850), (800, 3350), (890, 3060)]
def fill(points):
    m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.array(points, np.int32)], 1); return m
below = fill(hem.tolist() + outer) > 0
band = np.zeros((H, W), np.uint8)
cv2.polylines(band, [hem[3:-2].astype(np.int32)], False, 1, 26)
dark = luma(cv2.GaussianBlur(rgb, (0, 0), 1.5)) < 118
legs = cv2.medianBlur(np.where(band > 0, dark, below).astype(np.uint8), 9)
lab, _ = ndimage.label(legs); sizes = np.bincount(lab.ravel()); sizes[0] = 0
legs = lab == sizes.argmax()

# jeans: only a hint of the golden light along the outline
light = luma(rgb)
tone = np.where(light > 70, 70 + (light - 70) * .5, light)[..., None] * np.array([.88, .97, 1.12], np.float32)
sat = (rgb.max(2) - rgb.min(2)) / (rgb.max(2) + 1)
jeans = cv2.GaussianBlur((legs & (((Y < 5500) & (Y > 2990)) | dark)).astype(np.float32), (0, 0), 3)
k = (np.clip(np.maximum(sat * 1.6 - .35, 1.15 - depth / 40), 0, .8) * jeans)[..., None]
rgb = rgb * (1 - k) + tone * k

soft = cv2.GaussianBlur(legs.astype(np.float32), (0, 0), 1.2)
body_a = alpha * (1 - soft)
# the jeans go on underneath the shirt, so the moving hem never opens a gap
covered = cv2.erode((body_a > .99).astype(np.uint8), np.ones((25, 25), np.uint8)) > 0
up = fill((hem - (0, 170)).tolist() + [(W, H), (960, H), (960, 2900)]) > 0
core = cv2.erode((legs & (alpha > .99)).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
denim = np.median(rgb[2980:3200, 1500:1950][core[2980:3200, 1500:1950]], axis=0) * .8
under = (up & covered) | ((cv2.dilate(legs.astype(np.uint8), np.ones((31, 31), np.uint8)) > 0) & (body_a > .5) & (Y < 3100))
leg_rgb = np.where((under | (cv2.dilate(band, np.ones((9, 9), np.uint8)) > 0))[..., None] & ~core[..., None], denim.astype(np.float32), rgb)
leg_a = np.maximum(alpha * soft, cv2.GaussianBlur(under.astype(np.float32), (0, 0), 1.2) * alpha)

# the tassel hangs free beside the scabbard
tassel = cv2.GaussianBlur((fill([(462, 3560), (640, 3480), (700, 4060), (470, 4060)]) > 0).astype(np.float32), (0, 0), 1)
tassel_a = body_a * tassel
body_a = body_a * (1 - tassel)

info = {}
def save(name, color, a):
    ys, xs = np.nonzero(a > .02)
    x0, x1, y0, y1 = max(xs.min() - 24, 0), min(xs.max() + 24, W), max(ys.min() - 24, 0), min(ys.max() + 24, H)
    size = (round((x1 - x0) * SCALE), round((y1 - y0) * SCALE))
    s = lambda v: cv2.resize(v[y0:y1, x0:x1], size, interpolation=cv2.INTER_AREA)
    rgba = np.dstack([np.clip(s(color), 0, 255), s(a) * 255]).round().astype(np.uint8)
    cv2.imwrite(str(OUT / f'{name}.webp'), rgba, [cv2.IMWRITE_WEBP_QUALITY, 94])
    info[name] = [round(float(v), 5) for v in (x0 / W, 1 - y1 / H, x1 / W, 1 - y0 / H)]
save('hero_body', rgb, body_a); save('hero_jeans', leg_rgb, leg_a); save('hero_tassel', rgb, tassel_a)

# ---- closed eyes: the close-up is lined up with the portrait, and the portrait with the figure ----
fx, fy, fs, x0, y0, x1, y1 = 968, 80, 880, 1160, 488, 1592, 632
scale = 512 / fs
big = cv2.imread(sys.argv[3])
gray = lambda a: cv2.cvtColor(cv2.resize(a, (512, 512), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
ex0, ey0, ex1, ey1 = [int(v * scale) for v in (x0 - fx, y0 - fy, x1 - fx, y1 - fy)]
use = np.zeros((512, 512), np.uint8); use[ey0 - 60:ey1 + 110, ex0 - 50:ex1 + 50] = 255; use[ey0:ey1, ex0:ex1] = 0
score, near_warp = cv2.findTransformECC(gray(portrait[fy:fy + fs, fx:fx + fs]), gray(big), np.eye(2, 3, dtype=np.float32), cv2.MOTION_AFFINE, (3, 300, 1e-6), use, 5)
to3 = lambda m: np.vstack([m, [0, 0, 1]])
full = np.diag([big.shape[1] / 512, big.shape[0] / 512, 1]) @ to3(near_warp) @ np.diag([scale, scale, 1]) @ np.array([[1, 0, -fx], [0, 1, -fy], [0, 0, 1.]]) @ to3(warp)
back = np.linalg.inv(to3(warp))
(bx, by, _), (cx, cy, _) = [np.round(back @ (px, py, 1)).astype(int) for px, py in ((x0 + 14, y0 + 6), (x1 - 14, y1 + 4))]
a = place(big, full[:2].astype(np.float32))[by:cy, bx:cx]
b = rgb[by:cy, bx:cx]
h, w = a.shape[:2]
rim = np.ones((h, w), bool); rim[h // 6:-h // 6, w // 12:-w // 12] = False
a = a + np.median((b - a)[rim], axis=0)
fade = np.clip(np.minimum((np.minimum(np.arange(h), np.arange(h)[::-1]) / (h * .16))[:, None], (np.minimum(np.arange(w), np.arange(w)[::-1]) / (w * .08))[None]), 0, 1)[..., None]
fade = fade * fade * (3 - 2 * fade)
cv2.imwrite(str(OUT / 'hero_blink.webp'), np.clip(b * (1 - fade) + a * fade, 0, 255).round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 95])
info['blink'] = [round(float(v), 5) for v in (bx / W, 1 - cy / H, cx / W, 1 - by / H)]
print('eyes fit', round(score, 4)); print(json.dumps(info))
