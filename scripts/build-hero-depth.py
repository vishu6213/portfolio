# Turns the depth of the 3D garden, seen from its first view, into the small map that gives the quick view's hero its space.
# usage: python scripts/build-hero-depth.py <depth.png> <depth.json> <still.webp> <out.webp> <width>
#   depth.png: metres / 160 in 16 bits (red high, green low); depth.json: { fov, aspect, m: camera matrix }
#   out: four grey pictures below one another: nearness (root of NEAR / metres), water, what the wind moves, nearness of what lies behind
#   and for every <still>*.webp a small <still>-back.webp: the picture with everything that stands in front painted over from its surroundings
#   (not red, green and blue: a compressed picture smears colours into each other)
import glob, json, os, re, sys
import numpy as np
from PIL import Image
from scipy import ndimage

NEAR, WATER_Y = 2.0, -2.5
src, info, still, out, width = sys.argv[1:]
d = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
z = (d[..., 0] * 256 + d[..., 1]) / 65535 * 160
h, w = z.shape
info = json.load(open(info)); m = np.array(info['m']).reshape(4, 4).T
tan = np.tan(np.radians(info['fov'] / 2))
x, y = np.meshgrid((np.arange(w) + .5) / w * 2 - 1, 1 - (np.arange(h) + .5) / h * 2)
up = (m[1, 0] * x * tan * info['aspect'] + m[1, 1] * y * tan - m[1, 2]) * z + m[1, 3]

near = np.clip(NEAR / np.maximum(z, .5), 0, 1)
near[z > 135] = NEAR / 140
# petals in the air: small spots much nearer than everything around them
size = round(w / 58) | 1
calm = ndimage.grey_opening(near, size)
spots, count = ndimage.label(near - calm > .012)
for i, (rows, columns) in enumerate(ndimage.find_objects(spots), 1):
    if max(rows.stop - rows.start, columns.stop - columns.start) <= size + 2:
        around = (slice(max(rows.start - 3, 0), rows.stop + 3), slice(max(columns.start - 3, 0), columns.stop + 3))
        near[around] = np.minimum(near[around], calm[around] + .004)
near = ndimage.maximum_filter(ndimage.median_filter(near, 3), max(3, round(w / 230)))      # objects keep their edge, the background is what stretches
near = ndimage.gaussian_filter(near, w / 900)
# a tree is one soft cloud: no steps between its clumps, only at its outline
pinkish = np.asarray(Image.open(still).convert('RGB').resize((w, h), Image.LANCZOS)).astype(np.float32) / 255
crown = (np.clip((pinkish[..., 0] - pinkish[..., 1] - .04) / .1, 0, 1) * (z < 60) * (up > -.6)).astype(np.float32)
crown = ndimage.gaussian_filter(ndimage.grey_closing(crown, 9), 2)
inside = (near > np.percentile(near, 5) * 1.6).astype(np.float32)
soft = ndimage.gaussian_filter(near * inside, w / 90) / np.maximum(ndimage.gaussian_filter(inside, w / 90), 1e-4)
near = near + (soft - near) * crown * inside
water = ndimage.gaussian_filter(((abs(up - WATER_Y) < .12) & (z < 120)).astype(np.float32), 1.6)
c = np.asarray(Image.open(still).convert('RGB').resize((w, h), Image.LANCZOS)).astype(np.float32) / 255
pink = np.clip((c[..., 0] - c[..., 1] - .06) / .12, 0, 1) * np.clip((c.min(2) - .35) / .2, 0, 1) * (z < 130)
leaves = ndimage.gaussian_filter(pink * (up > -1.2), 3)
reach = round(max(w, h) / 26) | 1
back = ndimage.gaussian_filter(ndimage.minimum_filter(near, reach), reach / 5)
back = np.minimum(back, near)
root = np.sqrt(near)
stands = root - np.sqrt(back) > .03
rails = root - ndimage.grey_opening(root, reach) > .012                  # the ground also comes nearer, but slowly: only what stands on it counts
front = ndimage.binary_dilation(np.where((up < 1.2) & (z < 45), rails, stands), iterations=5)
trust = np.exp(-25 * np.maximum(np.sqrt(near) - np.sqrt(ndimage.gaussian_filter(ndimage.minimum_filter(near, reach * 3), reach / 2)), 0))     # what is far away fills the gaps, not the middle of a tree
trust = np.where(up < -.4, np.maximum(trust, .9), trust)                  # but behind a rail there is the ground beside it
for path in glob.glob(re.sub(r'\.webp$', '', still) + '*.webp'):
    name = os.path.basename(path)[:-5]
    if '-back' in name or ('-tall' in name) != ('-tall' in still): continue
    k = 760 / max(w, h); little = (round(w * k), round(h * k))
    colour = np.asarray(Image.open(path).convert('RGB').resize(little, Image.LANCZOS)).astype(np.float32)
    known = 1 - np.asarray(Image.fromarray(front.astype(np.uint8) * 255).resize(little, Image.NEAREST)).astype(np.float32) / 255
    filled = colour * known[..., None]
    done = known.copy()
    known = known * np.asarray(Image.fromarray(trust.astype(np.float32)).resize(little, Image.BILINEAR))
    for reach_ in (1.5, 3, 6, 12, 24, 48, 96, 200):                    # the surroundings flow in, the nearest first
        weight = ndimage.gaussian_filter(known, reach_)
        flow = np.stack([ndimage.gaussian_filter(colour[..., c] * known, reach_) for c in range(3)], 2) / np.maximum(weight, 1e-5)[..., None]
        take = (1 - done) * np.clip(weight / .05, 0, 1)
        filled += flow * take[..., None]; done += take
    Image.fromarray(np.clip(filled / np.maximum(done, 1e-3)[..., None], 0, 255).astype(np.uint8)).save(path[:-5] + '-back.webp', 'WEBP', quality=82, method=6)
size = (int(width), round(int(width) * h / w))
parts = [Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).resize(size, Image.LANCZOS) for a in (np.sqrt(near), water, leaves, np.sqrt(back))]   # the root keeps fine steps far away
im = Image.new('L', (size[0], size[1] * 4))
for i, part in enumerate(parts): im.paste(part, (0, size[1] * i))
im.save(out, 'WEBP', quality=88, method=6)
print(out, im.size, 'metres', np.percentile(z, [1, 10, 25, 50, 75]).round(1), 'water', water.mean().round(3))
