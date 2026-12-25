# Cuts the balcony scenery (clouds, mountains, sakura tree, sakura branch) out of the 4x upscaled reference art.
# usage: python scripts/build-sakura-scenery.py <ref4x.png>
import pathlib, sys
import numpy as np
import cv2
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/textures/corridor/sakura'
rng = np.random.default_rng(5)
ref = cv2.imread(sys.argv[1])[:, :, ::-1]
OX, OY = 740, 480
win = ref[OY:2320, OX:1820].copy()          # the open window of the reference
H, W = win.shape[:2]
f = win.astype(np.float32)
R, G, B = f[..., 0], f[..., 1], f[..., 2]

def save(name, rgb, alpha=None, q=90):
    rgb = np.clip(rgb, 0, 255).astype(np.uint8)
    if alpha is not None:
        a = np.clip(alpha, 0, 255).astype(np.uint8)
        # colour under transparent pixels follows the nearest painted pixel, so edges never pick up a halo
        idx = ndimage.distance_transform_edt(a < 200, return_distances=False, return_indices=True)
        rgb = rgb[tuple(idx)]
        rgb = np.dstack([rgb, a])
        rgb = cv2.cvtColor(rgb, cv2.COLOR_RGBA2BGRA)
    else:
        rgb = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    cv2.imwrite(str(OUT / f'{name}.webp'), rgb, [cv2.IMWRITE_WEBP_QUALITY, q])
    print(name, rgb.shape)

def poly(points, shape=(H, W)):
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.array(points, np.int32)], 255)
    return m > 0

def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)

# ---- painted view without the blossoms in front of it
pinkish = ((R > B + 5) & (R > G + 9)).astype(np.uint8)
cover = cv2.dilate(pinkish, np.ones((13, 13), np.uint8)) > 0
cover &= poly([(560, 735), (1042, 735), (1042, 1300), (745, 1300), (745, 1200), (560, 1150)])
cover |= poly([(590, 740), (770, 740), (770, 915), (590, 915)])
cover |= poly([(480, 1165), (560, 1235), (520, 1310), (480, 1300)])
cover |= poly([(400, 1160), (440, 1160), (500, 1180), (560, 1230), (600, 1258), (665, 1224), (718, 1226), (746, 1275), (728, 1324), (660, 1332), (600, 1316), (520, 1300), (440, 1240)])
cover |= poly([(500, 860), (630, 960), (630, 1000), (500, 1000)])
clean = cv2.inpaint(win, cover.astype(np.uint8) * 255, 7, cv2.INPAINT_TELEA)
# behind the curtain edge: continue the hills by reflection
for y in range(1070, 1500):
    edge = int(np.interp(y, [1070, 1145, 1290, 1480, 1630], [330, 388, 508, 662, 775])) + 6
    x = np.arange(470, edge)
    if len(x): clean[y, x] = clean[y, 2 * edge - x]

def scaled(rgb, a, k, angle=0, flip=False):
    h, w = a.shape
    if flip: rgb, a = rgb[:, ::-1].copy(), a[:, ::-1].copy()
    side = int(max(np.hypot(w, h), w, h) * k) + 4 if angle else None
    nw, nh = (side, side) if angle else (max(1, int(w * k)), max(1, int(h * k)))
    M = cv2.getRotationMatrix2D((w / 2, h / 2), angle, k)
    M[0, 2] += nw / 2 - w / 2; M[1, 2] += nh / 2 - h / 2
    o = dict(flags=cv2.INTER_AREA if k < 0.7 and not angle else cv2.INTER_LINEAR)
    return cv2.warpAffine(rgb, M, (nw, nh), borderMode=cv2.BORDER_REPLICATE, **o), cv2.warpAffine(a, M, (nw, nh), **o)

def over(canvas, ca, rgb, a, x, y, tint=None):
    """paste with alpha; canvas float rgb + float alpha 0..255"""
    x, y = int(x), int(y)
    H_, W_ = ca.shape
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + a.shape[1], W_), min(y + a.shape[0], H_)
    if x1 <= x0 or y1 <= y0: return
    s_, k = rgb[y0 - y:y1 - y, x0 - x:x1 - x].astype(np.float32), a[y0 - y:y1 - y, x0 - x:x1 - x, None] / 255.0
    if tint is not None: s_ = s_ * (1 - tint[1]) + np.array(tint[0], np.float32) * tint[1]
    canvas[y0:y1, x0:x1] = canvas[y0:y1, x0:x1] * (1 - k) + s_ * k
    ca[y0:y1, x0:x1] = np.maximum(ca[y0:y1, x0:x1], 0) * (1 - k[..., 0]) + 255 * k[..., 0]

def components(mask, least):
    lab, n = ndimage.label(mask)
    if not n: return mask
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    return np.isin(lab, [i + 1 for i, v in enumerate(sizes) if v > least])

def bleed(rgb, a):
    return rgb[tuple(ndimage.distance_transform_edt(a < 200, return_distances=False, return_indices=True))]

# ---- clouds (drift on their own layer)
x0, x1, y0, y1 = 590, 1032, 785, 1130
c = clean[y0:y1, x0:x1].astype(np.float32)
solid = components(c[..., 0] > 196, 900)
a = cv2.GaussianBlur(ndimage.binary_fill_holes(solid).astype(np.float32) * 255, (0, 0), 1.3)
a *= 1 - smooth(0.88, 1.0, np.arange(y1 - y0)[:, None] / (y1 - y0))
a[:70, :110] = 0
save('sky_clouds', np.hstack([c, c[:, ::-1]]), np.hstack([a, a[:, ::-1]]))

# ---- sakura tree crown
x0, x1, y0, y1 = 715, 1034, 1305, 1632
t = f[y0:y1, x0:x1]
r, g, b = t[..., 0], t[..., 1], t[..., 2]
body = ((r > g + 16) & (r > 150)) | ((r > 226) & (g > 200) & (b > 205)) | ((r > g + 14) & (r > b + 4) & (r < 170))
body &= poly([(319, 327), (34, 327), (10, 270), (34, 178), (86, 158), (96, 116), (150, 78), (186, 76), (212, 104), (240, 96), (268, 116), (290, 150), (308, 190), (319, 240)], body.shape)
body = ndimage.binary_fill_holes(cv2.morphologyEx(body.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)))
body = components(body, 900)
tree_a = cv2.GaussianBlur(body.astype(np.float32) * 255, (0, 0), 0.9)
tree = bleed(win[y0:y1, x0:x1], tree_a).astype(np.float32)
# lit from above, mauve shade underneath, so every crown reads as a round mass
shade = smooth(110, 327, np.arange(y1 - y0))[:, None, None] * 0.62
tree = (tree * (1 - shade) + tree * np.array([.80, .60, .72]) * shade).astype(np.uint8)

def forest(width, height, rows):
    """overlapping crowns; every crown hides the cut edge of the one before it, and the strip tiles sideways"""
    rgb, al = np.zeros((height, width, 3), np.float32), np.zeros((height, width), np.float32)
    for base, k0, k1, tint in rows:
        x, items = 0.0, []
        while x < width:
            k = rng.uniform(k0, k1)
            items.append((x, base + rng.uniform(-.05, .05) * height, k))
            x += 319 * k * rng.uniform(.36, .62)
        for shift in (-width, 0, width):
            for (x, y, k) in items:
                over(rgb, al, *scaled(tree, tree_a, k), x + shift, y, tint)
    return rgb, al

# ---- mountains, hills and the far sakura woods
x0, x1, y0, y1 = 520, 1032, 1070, 1312
m = clean[y0:y1, x0:x1].astype(np.float32)
top = np.interp(np.arange(x0, x1), [470, 555, 600, 640, 697, 735, 765, 800, 880, 960, 1040],
                [1122, 1107, 1114, 1098, 1083, 1100, 1112, 1120, 1144, 1162, 1175])
rows_ = np.arange(y0, y1)[:, None]
a = np.broadcast_to(smooth(-1.5, 2.0, rows_ - top[None, :]) * 255, m.shape[:2]).copy()
white = (m[..., 0] > 205) & (rows_ - top[None, :] < 16)
m[white] = (178, 212, 246)
one, oa = np.hstack([m, m[:, ::-1]]), np.hstack([a, a[:, ::-1]])
hills, ha = np.zeros((512, 2048, 3), np.float32), np.zeros((512, 2048), np.float32)
hills[:242], ha[:242] = np.hstack([one, one]), np.hstack([oa, oa])
hills[242:], ha[242:] = (196, 152, 182), 255
wr, wa = forest(2048, 512, [(192, .28, .42, ((196, 206, 226), .34)), (262, .42, .58, ((214, 196, 214), .16)), (340, .55, .75, ((255, 226, 226), .06))])
hills = hills * (1 - wa[..., None] / 255) + wr * wa[..., None] / 255
save('sky_hills', hills, np.maximum(ha, wa))

# ---- near sakura crowns just below the balcony
wr, wa = forest(2048, 512, [(40, .8, 1.1, ((255, 205, 214), .10)), (190, 1.0, 1.3, None)])
wa[430:] = 255
save('sky_trees', wr, wa)

# ---- the branch, flattened onto the wall plane
frame = poly([(50, 64), (1034, 592), (1034, 760), (780, 930), (430, 1100), (345, 1085), (196, 750), (116, 480)])
sky = (B > R + 24) & (B > G + 6)
cloud = (np.arange(H)[:, None] > 800) & (R > 175) & (R < G + 10) & (B > R - 4)
paint = frame & ~sky & ~cloud
paint = ndimage.binary_fill_holes(cv2.morphologyEx(paint.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)))
paint &= ~components(sky & frame, 130)
paint = components(paint, 2600)
branch_a = cv2.GaussianBlur(paint.astype(np.float32) * 255, (0, 0), 0.9)
branch = bleed(win, branch_a)
S = 1400
M = cv2.getPerspectiveTransform(np.float32([[30, 52], [1034, 590], [1034, 2040], [30, 2460]]), np.float32([[0, 0], [S, 0], [S, S], [0, S]]))
PAD, HB = 170, 760
M = np.array([[1, 0, PAD], [0, 1, PAD], [0, 0, 1]], float) @ M
size = (S + PAD * 2, HB + PAD)
flat = cv2.warpPerspective(branch, M, size, flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
fa = cv2.warpPerspective(branch_a, M, size, flags=cv2.INTER_LINEAR).astype(np.float32)
# blossoms grown over the straight cuts left by the window frame and the curtain
stamps = []
for bx in [(632, 482, 764, 622), (612, 752, 764, 908)]:
    sa = branch_a[bx[1]:bx[3], bx[0]:bx[2]].copy()
    yy, xx = np.mgrid[-1:1:sa.shape[0] * 1j, -1:1:sa.shape[1] * 1j]
    stamps.append((branch[bx[1]:bx[3], bx[0]:bx[2]], sa * (xx ** 2 + yy ** 2 < 1.0)))
edge = [(x, PAD + rng.uniform(-34, 22)) for x in np.linspace(PAD, PAD + 1060, 46)]
cut = cv2.perspectiveTransform(np.float32([[[50, 64], [116, 480], [196, 750], [300, 990]]]), M)[0]
for q in np.linspace(0, 1, 40):
    i = q * (len(cut) - 1); j = min(int(i), len(cut) - 2)
    p = cut[j] * (1 - (i - j)) + cut[j + 1] * (i - j)
    edge.append((p[0] + rng.uniform(-46, 14), p[1] + rng.uniform(-16, 16)))
for y in np.nonzero(fa[:, PAD + S - 14] > 120)[0][::16]:
    edge.append((PAD + S + rng.uniform(-22, 14), y + rng.uniform(-10, 10)))
rng.shuffle(edge)
for (x, y) in edge:
    rgb, al = stamps[rng.integers(len(stamps))]
    rgb, al = scaled(rgb, al, rng.uniform(.55, 1.0), rng.uniform(-180, 180) or 1, rng.random() < .5)
    over(flat, fa, rgb, al, x - al.shape[1] / 2, y - al.shape[0] / 2)
save('branch', flat, fa, 92)
