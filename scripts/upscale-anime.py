# 4x anime upscale of an image (Real-ESRGAN anime 6B network). usage: upscale-anime.py weights in.png out.png
import sys
import numpy as np, torch
from torch import nn
import torch.nn.functional as F
from PIL import Image

class RDB(nn.Module):
    def __init__(s, f=64, g=32):
        super().__init__()
        for i in range(5): setattr(s, f'conv{i+1}', nn.Conv2d(f + i * g, g if i < 4 else f, 3, 1, 1))
    def forward(s, x):
        xs = [x]
        for i in range(4): xs.append(F.leaky_relu(getattr(s, f'conv{i+1}')(torch.cat(xs, 1)), .2))
        return s.conv5(torch.cat(xs, 1)) * .2 + x
class RRDB(nn.Module):
    def __init__(s):
        super().__init__(); s.rdb1, s.rdb2, s.rdb3 = RDB(), RDB(), RDB()
    def forward(s, x): return s.rdb3(s.rdb2(s.rdb1(x))) * .2 + x
class Net(nn.Module):
    def __init__(s, n=6, f=64):
        super().__init__()
        c = lambda i, o: nn.Conv2d(i, o, 3, 1, 1)
        s.conv_first = c(3, f); s.body = nn.Sequential(*[RRDB() for _ in range(n)]); s.conv_body = c(f, f)
        s.conv_up1, s.conv_up2, s.conv_hr, s.conv_last = c(f, f), c(f, f), c(f, f), c(f, 3)
    def forward(s, x):
        a = s.conv_first(x); a = a + s.conv_body(s.body(a)); l = lambda t: F.leaky_relu(t, .2)
        a = l(s.conv_up1(F.interpolate(a, scale_factor=2))); a = l(s.conv_up2(F.interpolate(a, scale_factor=2)))
        return s.conv_last(l(s.conv_hr(a)))

weights, src, dst = sys.argv[1:4]
torch.set_num_threads(4)
net = Net(); net.load_state_dict(torch.load(weights, map_location='cpu', weights_only=True)['params_ema']); net.eval()
im = np.asarray(Image.open(src).convert('RGB'), np.float32) / 255
H, W, _ = im.shape; T, P = 192, 12
out = np.zeros((H * 4, W * 4, 3), np.uint8)
with torch.inference_mode():
    for y in range(0, H, T):
        for x in range(0, W, T):
            y0, x0, y1, x1 = max(0, y - P), max(0, x - P), min(H, y + T + P), min(W, x + T + P)
            t = torch.from_numpy(im[y0:y1, x0:x1]).permute(2, 0, 1)[None]
            r = (net(t)[0].clamp(0, 1).permute(1, 2, 0).numpy() * 255).round().astype(np.uint8)
            h, w = min(T, H - y) * 4, min(T, W - x) * 4
            oy, ox = (y - y0) * 4, (x - x0) * 4
            out[y * 4:y * 4 + h, x * 4:x * 4 + w] = r[oy:oy + h, ox:ox + w]
        print(y, flush=True)
Image.fromarray(out).save(dst)
