# Cuts the character out of the 4x upscaled reference art: character.webp plus a closed-eyes patch for blinking.
# usage: python scripts/cut-character.py <char4x.png> <mask_isnet-anime.png>
import pathlib, sys
import numpy as np
import cv2
from scipy import ndimage

OUT = pathlib.Path(__file__).resolve().parents[1] / 'public/textures/corridor/sakura'
im = cv2.imread(sys.argv[1])
mask = cv2.imread(sys.argv[2], 0).astype(np.float32) / 255
H, W = mask.shape
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)

def region(points):
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [(np.array(points, np.float32) * 1.5).astype(np.int32)], 1)
    return m > 0

solid = mask > 0.5
lab, n = ndimage.label(solid)
solid = lab == 1 + int(np.argmax(ndimage.sum(solid, lab, range(1, n + 1))))
# wall showing through the flying ribbon and the loose loop of hair
wall = (hsv[..., 1] > 78) & (hsv[..., 2] > 84)
for area in ([(247, 806), (247, 893), (200, 926), (118, 958), (140, 905)], [(338, 52), (398, 48), (412, 72), (372, 82), (340, 86)]):
    hole = cv2.morphologyEx((region(area) & wall).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    solid &= ~(cv2.dilate(hole, np.ones((3, 3), np.uint8)) > 0)
# the thin upper ribbon strand is broken up by the wall behind it: leave it out
solid &= ~region([(250, 796), (245, 838), (150, 906), (122, 944), (98, 966), (98, 935), (140, 885)])
lab, n = ndimage.label(solid)
solid = lab == 1 + int(np.argmax(ndimage.sum(solid, lab, range(1, n + 1))))
solid[int(1564 * 1.5):] = False
# a little inside the ink line, so nothing of the old background is left on the edge
inner = cv2.erode(solid.astype(np.uint8), np.ones((5, 5), np.uint8))
alpha = cv2.GaussianBlur(inner.astype(np.float32), (0, 0), 1.1)
idx = ndimage.distance_transform_edt(~(cv2.erode(inner, np.ones((3, 3), np.uint8)) > 0), return_distances=False, return_indices=True)
rgb = im[tuple(idx)]

size = (896, 1920)
rgba = np.dstack([rgb, alpha * 255]).astype(np.uint8)
cv2.imwrite(str(OUT / 'character.webp'), cv2.resize(rgba, size, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 92])

# closed eyes
x0, y0, x1, y1 = 480, 272, 736, 400
f = im.astype(np.float32).copy()
for cx, cy, rx, ry, flip in ((560, 324, 38, 20, 1), (655, 322, 36, 20, -1)):
    skin = np.median(im[cy + 27:cy + 36, cx - 18:cx + 18].reshape(-1, 3), axis=0)
    m = np.zeros((H, W), np.float32)
    cv2.ellipse(m, (cx, cy + 1), (rx, ry), 0, 0, 360, 1, -1)
    m = cv2.GaussianBlur(m, (0, 0), 2.5)[..., None]
    f = f * (1 - m) + skin * m
    line = np.zeros((H, W), np.float32)
    pts = np.array([[cx + t * (rx - 4), cy + 8 + 7 * (1 - t * t) + flip * t * -1.5] for t in np.linspace(-1, 1, 24)], np.float32)
    for i in range(23):
        thick = 2 + int(round(4 * (1 - abs(i / 11.5 - 1) ** 2)))
        cv2.line(line, tuple(int(v) for v in pts[i]), tuple(int(v) for v in pts[i + 1]), 1, thick, cv2.LINE_AA)
    line = cv2.GaussianBlur(line, (0, 0), .8)[..., None]
    f = f * (1 - line) + np.array([22, 26, 44], np.float32) * line
cv2.imwrite(str(OUT / 'character_blink.webp'), f[y0:y1, x0:x1].astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 92])
print('blink patch uv', x0 / W, 1 - y1 / H, x1 / W, 1 - y0 / H, 'aspect', W / H, 'feet', 1 - np.max(np.nonzero(solid.any(1))) / H)
if len(sys.argv) > 3:
    bg = np.full((H, W, 3), (150, 120, 60), np.uint8)
    prev = (rgb * alpha[..., None] + bg * (1 - alpha[..., None])).astype(np.uint8)
    face = cv2.resize(np.vstack([im[200:480, 420:800], f[200:480, 420:800].astype(np.uint8)]), None, fx=2, fy=2)
    prev = cv2.resize(prev, None, fx=.6, fy=.6)
    sheet = np.zeros((max(prev.shape[0], face.shape[0]), prev.shape[1] + face.shape[1], 3), np.uint8)
    sheet[:prev.shape[0], :prev.shape[1]] = prev; sheet[:face.shape[0], prev.shape[1]:] = face
    cv2.imwrite(sys.argv[3], sheet)
