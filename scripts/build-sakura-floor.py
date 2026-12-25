# Plain floor boards running along the corridor (sunlight is added live by the floor shader).
import pathlib
import numpy as np
from PIL import Image
OUT = pathlib.Path(__file__).resolve().parents[1] / 'public/textures/corridor/sakura'
rng = np.random.default_rng(11)
W, H, N = 1024, 2048, 14
def noise(h, w, H_, W_, mode=Image.BICUBIC):
    n = rng.random((h, w)); n[-1] = n[0]
    return np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((W_, H_), mode), float) / 255 - .5
im = np.zeros((H, W, 3))
edges = np.linspace(0, W, N + 1).astype(int)
for a, b in zip(edges[:-1], edges[1:]):
    w = b - a
    base = np.array([186, 126, 88.]) * rng.uniform(.9, 1.07)
    grain = noise(10, w // 2, H, w) * .20 + noise(26, w, H, w) * .11
    ink = noise(8, w // 3, H, w)
    board = base * (1 + grain[..., None])
    board = np.where((np.abs(ink) < .012)[..., None], board * .72, board)
    y = int(rng.uniform(0, H))
    tone = 1 + .09 * np.where(np.arange(H) < y, 1, -1)
    board *= tone[:, None, None]
    for yy in (y, 0):
        board[max(0, yy - 2):yy + 2] *= .42
        board[yy + 2:yy + 5] *= 1.15
    board[:, :2] *= .40; board[:, 2:4] *= 1.14; board[:, -2:] *= .50
    im[:, a:b] = board
Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(OUT / 'floor.webp', quality=88)
