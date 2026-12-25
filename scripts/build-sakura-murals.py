# Flattens the painted right-hand walls of the upscaled concept art into tiling mural panels.
# usage: python scripts/build-sakura-murals.py <folder with ref4x.png, summer-sea_r4x.png, maple-dragon_r4x.png>
import pathlib, sys
import numpy as np
import cv2

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/textures/corridor/sakura'
SRC = pathlib.Path(sys.argv[1])
W, H = 1792, 1024
QUAD = np.float32([(1209, 320), (1794, -55), (1794, 845), (1209, 598)])

def flatten(name, offset):
    im = cv2.imread(str(SRC / name))
    pad = 400
    im = cv2.copyMakeBorder(im, pad, pad, pad, pad, cv2.BORDER_REFLECT)
    quad = (QUAD - np.float32([offset, 0])) * 4 + pad
    M = cv2.getPerspectiveTransform(quad.astype(np.float32), np.float32([(0, 0), (W, 0), (W, H), (0, H)]))
    return cv2.warpPerspective(im, M, (W, H), flags=cv2.INTER_AREA)

wood = cv2.imread(str(OUT / 'beam.webp'))
def post(im, x, w):
    """a wooden post on the panel joint; it hides where one painting ends and the next begins"""
    strip = cv2.resize(cv2.rotate(wood, cv2.ROTATE_90_CLOCKWISE), (w, H)).astype(np.float32)
    round_ = np.clip(1.28 - np.abs(np.linspace(-1, 1, w) + .25) * .62, .45, 1.3)[None, :, None]
    strip *= round_
    strip[:, :3] = strip[:, -3:] = (14, 24, 48)
    for i in range(w):
        im[:, (x + i) % W] = np.clip(strip[:, i], 0, 255)
    for i in range(16):                      # soft contact shadow on the painting
        k = 1 - .45 * (1 - i / 16)
        for xx in ((x + w + i) % W, (x - 1 - i) % W):
            im[:, xx] = (im[:, xx] * k).astype(np.uint8)

def finish(im, name, wainscot=None):
    # clean stretch of the slatted wainscot over the loose petals painted in front of it
    top = 838
    if wainscot is not None: im[top:] = wainscot[top:]
    im[top:, 1340:1792] = im[top:, 560:1012]
    cut = 1340
    for i in range(24):
        k = i / 24
        im[top:, cut + i] = (im[top:, cut + i] * k + im[top:, cut - 24 + i] * (1 - k)).astype(np.uint8)
    post(im, W - 26, 52)
    cv2.imwrite(str(OUT / f'{name}.webp'), im, [cv2.IMWRITE_WEBP_QUALITY, 88])
    return im

wave = flatten('ref4x.png', 0)
hsv = cv2.cvtColor(wave, cv2.COLOR_BGR2HSV)
b, g, r = [wave[..., i].astype(int) for i in range(3)]
petal = ((r > 225) & (r - g > 28) & (b > g - 4) & (g > 120)).astype(np.uint8)
petal[:470] = 0; petal[838:] = 0
petal = cv2.dilate(petal, np.ones((15, 15), np.uint8))
wave = cv2.inpaint(wave, petal * 255, 5, cv2.INPAINT_TELEA)
whale = flatten('summer-sea_r4x.png', 1150)
dragon = flatten('maple-dragon_r4x.png', 1150)
sheets = [finish(wave, 'mural'), finish(whale, 'mural_whale', wave), finish(dragon, 'mural_dragon', wave)]
cv2.imwrite(str(OUT / 'doorwall.webp'), cv2.resize(wave[:, 30:1314], (1024, 1024), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 88])
cv2.imwrite(str(SRC / 'murals.png'), cv2.resize(np.vstack(sheets), (W // 2 * 1, H * 3 // 2)))
