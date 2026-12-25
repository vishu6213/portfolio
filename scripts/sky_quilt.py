"""Weaves a wide sky out of the painting's own sky pixels (image quilting)."""
import sys
import numpy as np
from PIL import Image, ImageFilter

art, matte, out, seed = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
rng = np.random.default_rng(seed)
src = np.asarray(Image.open(art).convert('RGB').resize((1672, 941)), np.float32)
mask = Image.open(matte).convert('L').resize((1672, 941)).filter(ImageFilter.MinFilter(9))
sky = np.asarray(mask) > 200
integral = np.zeros((942, 1673), np.int64)
integral[1:, 1:] = sky.cumsum(0).cumsum(1)

W, H, P, O = 2400, 941, 136, 60
S = P - O


def clean(x, y):
    n = integral[y + P, x + P] - integral[y, x + P] - integral[y + P, x] + integral[y, x]
    return n >= P * P * 0.999


def candidates(y):
    """Source corners whose whole patch is sky, from about the same height."""
    lo_limit = 0
    if y >= 500:  # below the horizon only the cloud sea will do
        y, lo_limit = 500 + (y - 500) % 90, 480
    for reach in (16, 40, 90, 160, 260):
        found = [(x, yy) for yy in range(max(lo_limit, y - reach), min(941 - P, y + reach) + 1, 6)
                 for x in range(0, 1672 - P + 1, 6) if clean(x, yy)]
        if len(found) > 30:
            return found
    return found


def seam(err):
    """Cheapest top-to-bottom cut through an overlap strip: True = take the new patch."""
    h, w = err.shape
    cost = err.copy()
    for i in range(1, h):
        prev = cost[i - 1]
        cost[i] += np.minimum(np.minimum(np.r_[1e18, prev[:-1]], prev), np.r_[prev[1:], 1e18])
    take = np.zeros((h, w), np.float32)
    j = int(cost[-1].argmin())
    for i in range(h - 1, -1, -1):
        take[i, j:] = 1
        if i:
            lo = max(0, j - 1)
            j = lo + int(cost[i - 1, lo:j + 2].argmin())
    return take


# the same sky at several sizes, so the same cloud never reads twice
def resized(k):
    return np.asarray(Image.fromarray(src.astype(np.uint8)).resize((round(1672 * k), round(941 * k)), Image.LANCZOS), np.float32)


scaled = {k: resized(k) for k in (0.75, 1.0, 1.35, 1.7)}
used = []
canvas = np.zeros((H, W, 3), np.float32)
# the sky's own colour at every height, to pull each tile's tone onto one smooth gradient
profile = np.full((941, 3), np.nan)
for r in range(941):
    if sky[r].sum() > 40:
        profile[r] = np.median(src[r][sky[r]], axis=0)
good = ~np.isnan(profile[:, 0])
profile = np.stack([np.interp(np.arange(941), np.flatnonzero(good), profile[good, c]) for c in range(3)], 1)
smooth = np.exp(-0.5 * (np.arange(-60, 61) / 22.0) ** 2)
smooth /= smooth.sum()
profile = np.stack([np.convolve(np.pad(profile[:, c], 60, 'edge'), smooth, 'valid') for c in range(3)], 1)
rows = list(range(0, H - P, S)) + [H - P]
cols = list(range(0, W - P, S)) + [W - P]
filled = np.zeros((H, W), bool)
for y in rows:
    pool = candidates(y)
    for x in cols:
        have = filled[y:y + P, x:x + P]
        old = canvas[y:y + P, x:x + P]
        scored = []
        for _ in range(420):
            sx, sy = pool[int(rng.integers(len(pool)))]
            k = (0.75, 1.0, 1.35, 1.7)[int(rng.integers(4))]
            flip = rng.random() < 0.3
            # crop around the same centre in the resized sky (stays inside clean sky when k >= 1)
            size = round(P / k)
            if not clean(min(max(0, sx + (P - size) // 2), 1672 - P), min(max(0, sy + (P - size) // 2), 941 - P)):
                continue
            cx, cy = (sx + P / 2) * k, (sy + P / 2) * k
            big = scaled[k]
            x0 = int(min(max(0, cx - P / 2), big.shape[1] - P))
            y0 = int(min(max(0, cy - P / 2), big.shape[0] - P))
            if k < 1 and not clean(min(max(0, round(x0 / k)), 1672 - P), min(max(0, round(y0 / k)), 941 - P)):
                continue
            if k < 1 and not clean(min(max(0, round((x0 + P) / k) - P), 1672 - P), min(max(0, round((y0 + P) / k) - P), 941 - P)):
                continue
            patch = big[y0:y0 + P, x0:x0 + P]
            patch = patch[:, ::-1] if flip else patch
            diff = ((patch - old) ** 2).sum(2)
            score = diff[have].mean() if have.any() else 0.0
            repeat = sum(1 for ux, uy, px, py in used if abs(ux - sx) < 70 and abs(uy - sy) < 70 and abs(px - x) < 700 and abs(py - y) < 300)
            scored.append((score + 0.02 * (sy - y) ** 2 + 260 * repeat + rng.random() * 120, sx, sy, patch))
        scored.sort(key=lambda s: s[0])
        _, sx, sy, patch = scored[int(rng.integers(0, min(4, len(scored))))]
        used.append((sx, sy, x, y))
        shift = profile[y:y + P] - patch.mean(axis=1)
        shift = np.stack([np.convolve(np.pad(shift[:, c], 60, 'edge'), smooth, 'valid') for c in range(3)], 1)
        patch = np.clip(patch + shift[:, None, :] * 0.85, 0, 255)
        take = np.ones((P, P), np.float32)
        diff = ((patch - old) ** 2).sum(2)
        if x and have[:, :O].any():
            take[:, :O] *= seam(diff[:, :O].copy())
        if y and have[:O, P // 2].any():
            take[:O, :] *= seam(diff[:O, :].T.copy()).T
        take = np.asarray(Image.fromarray((take * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(10)), np.float32) / 255
        # always ease in from the edges that overlap, so no tile ends in a straight line
        ramp = np.clip(np.arange(P) / 34.0, 0, 1)
        if x:
            take *= ramp[None, :]
        if y:
            take *= ramp[:, None]
        take = np.where(have, take, 1)[..., None]
        canvas[y:y + P, x:x + P] = old * (1 - take) + patch * take
        filled[y:y + P, x:x + P] = True

Image.fromarray(canvas.clip(0, 255).astype(np.uint8)).save(out)

# The cloud sea again, as scattered banks: small far away, big up close
BW, BH = 170, 84


def box_clean(x, y):
    return integral[y + BH, x + BW] - integral[y, x + BW] - integral[y + BH, x] + integral[y, x] >= BW * BH * 0.998


banks = [(x, y) for y in range(486, 941 - BH, 5) for x in range(0, 1672 - BW, 7) if box_clean(x, y)]
yy, xx = np.mgrid[-1:1:complex(0, BH), -1:1:complex(0, BW)]
sheet = canvas.copy()
y = 548.0
while y < H + 60:
    depth = (y - 540) / (H - 540)
    k = 0.8 + 2.3 * max(0, depth) ** 1.3
    w, h = int(BW * k), int(BH * k)
    x = -rng.integers(0, w)
    while x < W:
        sx, sy = banks[int(rng.integers(len(banks)))]
        cell = Image.fromarray(src[sy:sy + BH, sx:sx + BW].astype(np.uint8)).resize((w, h), Image.BICUBIC)
        cell = np.asarray(cell, np.float32)
        # alpha follows the painted lit tops, so the outline stays cloud shaped
        lum = src[sy:sy + BH, sx:sx + BW] @ np.array([0.5, 0.4, 0.1], np.float32)
        top = np.clip((lum - np.percentile(lum, 35)) / 40, 0, 1)
        wobble = np.asarray(Image.fromarray((rng.random((5, 9)) * 255).astype(np.uint8)).resize((BW, BH), Image.BICUBIC), np.float32) / 255
        oval = np.clip((1.05 - np.sqrt(xx ** 2 + yy ** 2) - (wobble - 0.5) * 0.7) * 2.4, 0, 1)
        lower = np.clip((yy + 0.2) * 2, 0, 1)
        alpha = oval * np.maximum(top, lower)
        alpha = np.asarray(Image.fromarray((alpha * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
                           .filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255
        if rng.random() < 0.5:
            cell, alpha = cell[:, ::-1], alpha[:, ::-1]
        row = int(y - h / 2 + rng.integers(-10, 11))
        x0, x1, y0, y1 = max(0, x), min(W, x + w), max(0, row), min(H, row + h)
        if x1 > x0 and y1 > y0:
            a = alpha[y0 - row:y1 - row, x0 - x:x1 - x][..., None]
            part = cell[y0 - row:y1 - row, x0 - x:x1 - x]
            part = part + (profile[min(940, max(0, int(y)))] - part.mean((0, 1))) * 0.6
            sheet[y0:y1, x0:x1] = sheet[y0:y1, x0:x1] * (1 - a) + np.clip(part, 0, 255) * a
        x += int(w * (0.42 + rng.random() * 0.3))
    y += max(13, h * 0.2)

fade = np.clip((np.arange(H) - 530) / 40, 0, 1)[:, None, None]
Image.fromarray((canvas * (1 - fade) + sheet * fade).clip(0, 255).astype(np.uint8)).save(out)
