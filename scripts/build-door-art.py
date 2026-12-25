"""Draws the entrance door leaves: an ink sketch and a painted twin on identical geometry.

Run from the project root:  python scripts/build-door-art.py
"""
import math
import random
from PIL import Image, ImageDraw, ImageFont

W, H = 332, 848          # design units, same as the handle layers
S = 4                    # supersampling
OUT = 'public/textures/doors/'
FONT = 'public/fonts/CabinSketch-Bold.ttf'
INK = (36, 25, 18)


def P(points):
    return [(x * S, y * S) for x, y in points]


def arch(x0, x1, top, bottom, spring, hinge_left):
    """Half of a double-door arch: straight at the hinge side, rising towards the middle."""
    curve = []
    for i in range(41):
        a = i / 40 * math.pi / 2
        x = x1 - (x1 - x0) * math.cos(a)
        y = spring - (spring - top) * math.sin(a)
        curve.append((x, y))
    pts = [(x0, bottom)] + curve + [(x1, bottom)]
    return pts if hinge_left else [(W - x, y) for x, y in pts]


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


class Leaf:
    def __init__(self, side, painted):
        self.left = side == 'left'
        self.painted = painted
        self.rng = random.Random(3 if self.left else 8)
        self.im = Image.new('RGB', (W * S, H * S), (190, 130, 74) if painted else (250, 247, 238))
        self.d = ImageDraw.Draw(self.im)

    def mx(self, x):
        return x if self.left else W - x

    def c(self, paint, paper):
        return paint if self.painted else paper

    def shape(self, pts, fill, width=3.0, ink=INK):
        self.d.polygon(P(pts), fill=fill)
        self.d.line(P(pts + pts[:2]), fill=ink, width=round(width * S), joint='curve')

    def line(self, pts, width=1.6, ink=INK):
        self.d.line(P(pts), fill=ink, width=max(1, round(width * S)), joint='curve')

    def dot(self, x, y, r, fill, width=1.6):
        self.d.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S],
                       fill=fill, outline=INK, width=round(width * S))

    def bevel(self, x0, y0, x1, y1, depth=9):
        """Raised moulding: lit from the top left."""
        inner = rect(x0 + depth, y0 + depth, x1 - depth, y1 - depth)
        o = rect(x0, y0, x1, y1)
        tones = [(243, 197, 132), (226, 170, 106), (137, 84, 44), (160, 102, 55)] if self.painted else \
                [(255, 253, 246), (250, 247, 238), (214, 207, 192), (228, 222, 208)]
        for i, tone in zip((0, 3, 2, 1), (tones[0], tones[1], tones[2], tones[3])):
            j = (i + 1) % 4
            self.d.polygon(P([o[i], o[j], inner[j], inner[i]]), fill=tone)
        self.line(o + o[:1], 3.2)
        self.line(inner + inner[:1], 1.8)
        for a, b in zip(o, inner):
            self.line([a, b], 1.4)

    def shade(self):
        """Soft depth: darker towards the edges and foot of the leaf."""
        if not self.painted:
            return
        w, h = self.im.size
        ramp = Image.new('L', (W, H))
        px = ramp.load()
        for y in range(H):
            for x in range(W):
                edge = max(0.0, 1 - min(x, W - x) / 46)
                px[x, y] = int(min(1.0, edge * 0.55 + max(0, y - 500) / 1100) * 150)
        dark = Image.new('RGB', (w, h), (92, 48, 22))
        self.im.paste(dark, (0, 0), ramp.resize((w, h), Image.BILINEAR))
        self.d = ImageDraw.Draw(self.im)

    def vine(self):
        """A flowering creeper over the outer corner of the arch."""
        rng = random.Random(21)
        path = []
        for i in range(61):
            t = i / 60
            x = 17 + 9 * math.sin(t * 9) + 150 * max(0, 0.34 - t) ** 1.6 * 2.6
            y = 12 + t * 330
            path.append((self.mx(x), y))
        self.line(path, 2.6, self.c((74, 98, 48), INK))
        for i in range(2, 60, 3):
            x, y = path[i]
            a = rng.uniform(0, math.tau)
            tip = (x + 17 * math.cos(a), y + 17 * math.sin(a))
            mid = ((x + tip[0]) / 2, (y + tip[1]) / 2)
            nx, ny = -math.sin(a) * 6, math.cos(a) * 6
            self.shape([(x, y), (mid[0] + nx, mid[1] + ny), tip, (mid[0] - nx, mid[1] - ny)],
                       self.c(rng.choice([(106, 146, 70), (84, 122, 60), (132, 168, 84)]), (246, 243, 232)), 1.4)
        for i in (5, 17, 31, 47):
            x, y = path[i]
            for k in range(5):
                a = k * math.tau / 5
                self.dot(x + 6 * math.cos(a), y + 6 * math.sin(a), 5, self.c((244, 154, 172), (255, 253, 246)), 1.1)
            self.dot(x, y, 3.6, self.c((255, 214, 90), INK), 1)

    def kickplate(self):
        x0, x1 = sorted((self.mx(30), self.mx(310)))
        self.shape(rect(x0, 808, x1, 838), self.c((214, 162, 66), (255, 253, 246)), 2.4)
        self.line([(x0 + 4, 813), (x1 - 4, 813)], 1.2, self.c((255, 232, 170), INK))
        for i in range(7):
            self.dot(x0 + 16 + i * (x1 - x0 - 32) / 6, 824, 3, self.c((255, 232, 170), (228, 222, 208)), 1.1)

    def grain(self):
        ink = self.c((146, 92, 48), (176, 166, 150))
        for x in range(8, W, 13):
            y = self.rng.uniform(-40, 40)
            while y < H:
                length = self.rng.uniform(50, 170)
                wob = self.rng.uniform(0, 6)
                pts = [(x + math.sin(wob + t / 34) * 2.2, y + t) for t in range(0, int(length), 6)]
                if len(pts) > 1 and self.rng.random() < (0.8 if self.painted else 0.35):
                    self.line(pts, 1.1, ink)
                y += length + self.rng.uniform(16, 60)

    def window(self):
        outer = arch(36, 304, 34, 322, 232, self.left)
        inner = arch(50, 290, 50, 308, 236, self.left)
        self.shape(outer, self.c((214, 158, 96), (255, 253, 246)), 3.6)
        self.shape(inner, self.c((255, 196, 92), (236, 232, 220)), 2.8)

        # fan of stained glass around the middle of the two leaves
        centre = (self.mx(290), 236)
        glass = [(233, 108, 84), (255, 190, 72), (88, 164, 160), (255, 214, 116), (112, 140, 190)]
        mask = Image.new('L', self.im.size, 0)
        ImageDraw.Draw(mask).polygon(P(inner), fill=255)
        layer = self.im.copy()
        ld = ImageDraw.Draw(layer)
        sign = -1 if self.left else 1
        angles = [math.radians(a) for a in (0, 22, 45, 68, 90)]
        for i, (a, b) in enumerate(zip(angles, angles[1:])):
            wedge = [centre] + [(centre[0] + sign * 340 * math.cos(t), 236 - 340 * math.sin(t))
                                for t in (a, b)]
            if self.painted:
                base = glass[i % len(glass)]
                ld.polygon(P(wedge), fill=base)
                for radius, lift in ((190, 0.16), (130, 0.34), (96, 0.52)):
                    tone = tuple(int(v + (255 - v) * lift) for v in base)
                    band = [centre] + [(centre[0] + sign * radius * math.cos(a + (b - a) * k / 6),
                                        236 - radius * math.sin(a + (b - a) * k / 6)) for k in range(7)]
                    ld.polygon(P(band), fill=tone)
        for a in angles:
            ld.line(P([centre, (centre[0] + sign * 340 * math.cos(a), 236 - 340 * math.sin(a))]),
                    fill=INK, width=round(2.4 * S))
        for a, b in zip(angles, angles[1:]):  # a jewel in the middle of each pane
            t = (a + b) / 2
            x, y = centre[0] + sign * 160 * math.cos(t), 236 - 160 * math.sin(t)
            ld.ellipse([(x - 6) * S, (y - 6) * S, (x + 6) * S, (y + 6) * S],
                       fill=self.c((255, 247, 214), (255, 253, 246)), outline=INK, width=round(1.6 * S))
        for r in (62, 130, 190):
            ld.ellipse([(centre[0] - r) * S, (236 - r) * S, (centre[0] + r) * S, (236 + r) * S],
                       fill=self.c((255, 226, 150), (250, 247, 238)) if r == 62 else None,
                       outline=INK, width=round(2.4 * S))
        ld.line(P([(0, 236), (W, 236)]), fill=INK, width=round(3 * S))
        for k in range(3):  # glints
            x = self.mx(92 + k * 58)
            ld.line(P([(x - 12, 296), (x + 14, 258)]), fill=(255, 250, 232), width=round(2.2 * S))
        self.im.paste(layer, (0, 0), mask)
        self.d = ImageDraw.Draw(self.im)
        self.line(inner + inner[:1], 3)

    def plaque(self, cy, text, size):
        cx = self.mx(154)
        w, h = 210, 62
        x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
        box = lambda dx, dy, i: [(x0 + i + dx, y0 + 10 + dy), (x0 + 10 + dx, y0 + i + dy),
                                 (x1 - 10 + dx, y0 + i + dy), (x1 - i + dx, y0 + 10 + dy),
                                 (x1 - i + dx, y1 - 10 + dy), (x1 - 10 + dx, y1 - i + dy),
                                 (x0 + 10 + dx, y1 - i + dy), (x0 + i + dx, y1 - 10 + dy)]
        self.d.polygon(P(box(4, 6, 0)), fill=self.c((118, 74, 40), (190, 183, 168)))
        self.shape(box(0, 0, 0), self.c((233, 188, 88), (255, 253, 246)), 3)
        self.shape(box(0, 0, 7), self.c((47, 39, 66), (255, 253, 246)), 1.6)
        for sx in (x0 + 15, x1 - 15):
            self.dot(sx, cy, 3.2, self.c((255, 222, 140), (210, 203, 188)))
        while True:
            font = ImageFont.truetype(FONT, int(size * S))
            if font.getlength(text) <= (w - 48) * S:
                break
            size -= 1
        self.d.text((cx * S, cy * S), text, font=font, anchor='mm',
                    fill=self.c((255, 232, 170), INK),
                    stroke_width=round(0.5 * S), stroke_fill=self.c((255, 232, 170), INK))

    def lower_panel(self, emblem):
        x0, x1 = sorted((self.mx(36), self.mx(304)))
        self.shape(rect(x0, 528, x1, 796), self.c((181, 120, 66), (246, 242, 231)), 2)
        self.bevel(x0, 528, x1, 796, 15)
        for px_, py_ in ((x0 + 32, 560), (x1 - 32, 560), (x0 + 32, 664), (x1 - 32, 664)):
            for k in range(4):
                a = k * math.pi / 2 + math.pi / 4
                self.dot(px_ + 6 * math.cos(a), py_ + 6 * math.sin(a), 4.5, self.c((226, 170, 106), (255, 253, 246)), 1.1)
            self.dot(px_, py_, 3, self.c((255, 222, 140), INK), 1)

        cx, cy = self.mx(170), 614
        self.dot(cx, cy, 52, self.c((233, 188, 88), (255, 253, 246)), 3)
        self.dot(cx, cy, 42, self.c((58, 120, 130), (255, 253, 246)), 2)
        for i in range(16):
            a = i * math.pi / 8
            self.dot(cx + 47 * math.cos(a), cy + 47 * math.sin(a), 2, self.c((255, 232, 170), INK), 0.6)
        for side in (-1, 1):  # laurel around the medallion
            for i in range(6):
                a = math.radians(100 - side * 0) + side * math.radians(18 + i * 22)
                x, y = cx + 66 * math.cos(a), cy + 66 * math.sin(a)
                tx, ty = -math.sin(a) * side, math.cos(a) * side
                self.shape([(x - tx * 11, y - ty * 11), (x - ty * 5, y + tx * 5),
                            (x + tx * 11, y + ty * 11), (x + ty * 5, y - tx * 5)],
                           self.c((132, 168, 84), (255, 253, 246)), 1.3)
        light = self.c((255, 244, 214), INK)
        if emblem == 'code':
            self.line([(cx - 12, cy - 16), (cx - 27, cy), (cx - 12, cy + 16)], 5, light)
            self.line([(cx + 12, cy - 16), (cx + 27, cy), (cx + 12, cy + 16)], 5, light)
            self.line([(cx + 6, cy - 21), (cx - 6, cy + 21)], 5, light)
        else:  # spark
            for ox, oy, r in ((-4, 3, 27), (17, -18, 11)):
                star = []
                for i in range(8):
                    a = i * math.pi / 4 - math.pi / 2
                    k = r if i % 2 == 0 else r * 0.3
                    star.append((cx + ox + k * math.cos(a), cy + oy + k * math.sin(a)))
                self.d.polygon(P(star), fill=light)

    def hardware(self):
        # keyhole plate the separate handle layer sits on (screw centre y = 459)
        x0, x1 = sorted((self.mx(276), self.mx(312)))
        self.shape(rect(x0, 420, x1, 516), self.c((214, 162, 66), (255, 253, 246)), 2.8)
        self.shape(rect(x0 + 5, 426, x1 - 5, 510), self.c((233, 188, 88), (255, 253, 246)), 1.4)
        cx = (x0 + x1) / 2
        self.dot(cx, 492, 4.5, INK)
        self.d.polygon(P([(cx - 2.5, 492), (cx + 2.5, 492), (cx + 4, 504), (cx - 4, 504)]), fill=INK)
        for y in (70, 424, 770):  # hinges
            hx0, hx1 = sorted((self.mx(2), self.mx(15)))
            self.shape(rect(hx0, y - 26, hx1, y + 26), self.c((214, 162, 66), (232, 227, 214)), 2)

    def draw(self):
        self.grain()
        self.shade()
        self.window()
        self.plaque(372, 'ServiceNow' if self.left else 'AI Engineer', 40)
        self.lower_panel('code' if self.left else 'spark')
        self.plaque(724, 'vishvajeet' if self.left else 'Web Dev', 38)
        self.kickplate()
        self.hardware()
        self.vine()
        self.line(rect(2, 2, W - 2, H - 2) + [(2, 2)], 4)
        return self.im.resize((W * 2, H * 2), Image.LANCZOS)


for side in ('left', 'right'):
    for style in ('sketch', 'painted'):
        Leaf(side, style == 'painted').draw().save(f'{OUT}door_{side}_v2_{style}.webp', quality=92)
print('door art written')
