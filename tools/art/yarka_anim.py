"""Скелетная анимация новой Ярки (src/yarka_real.png: сгенерированная картинка -> designs/px_src.py).
Как у Вальдера: части вырезаются из картинки и поворачиваются RotSprite.
idle 6, walk 8, attack 9 (выстрел на 5-м кадре), roll 7, hurt 4, dead 3."""
import sys, os, json, math, numpy as np
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig import Rig, rotsprite, outline

src, out = sys.argv[1], sys.argv[2]
base = Image.open(src).convert('RGBA')
a = np.asarray(base).copy(); dark = (a[..., :3].sum(-1) < 60) & (a[..., 3] > 0)
edge = dark & ~ndimage.binary_erosion(a[..., 3] > 0)
a[edge, 3] = 0; base = Image.fromarray(a)

SH = (33, 26)      # плечо руки с луком
DRAW = (11, 28)    # плечо руки, что тянет тетиву
parts = [
  dict(name='bow', poly=[(31, 19), (44, -2), (63, -2), (63, 42), (54, 66), (35, 66), (39, 40), (31, 34)], pivot=SH, parent='torso', z=5, fill_into='torso'),
  dict(name='drawarm', poly=[(1, 23), (31, 23), (31, 35), (1, 36)], pivot=DRAW, parent='torso', z=4, fill_into='torso'),
  dict(name='legL', poly=[(0, 57), (26, 57), (26, 101), (0, 101)], pivot=(16, 58), parent='hips', z=2),
  dict(name='legR', poly=[(26, 57), (52, 57), (52, 101), (26, 101)], pivot=(34, 58), parent='hips', z=2),
  dict(name='torso', poly=None, pivot=(25, 57), parent='hips', z=3, fill_poly=[(6, 14), (36, 14), (38, 57), (8, 57)]),
  dict(name='hips', poly=[(-5, -5), (-4, -5), (-4, -4)], pivot=(25, 57), parent=None, z=-1),
]
rig = Rig(base, parts, pad=44)
W, H = rig.size
P0 = 44
# лук без стрелы (после выстрела): стираем наконечник и древко правее тетивы
bow = rig.parts['bow']; bow_full = bow['img'].copy(); bow_empty = bow_full.copy()
yy, xx = np.mgrid[0:H, 0:W]
arrow = (xx >= P0 + 47) & (yy >= P0 + 32) & (yy <= P0 + 38)
bow_empty[arrow & ~((xx >= P0 + 47) & (xx <= P0 + 52))] = 0

def P(angles=None, offsets=None, empty=False):
    bow['img'] = bow_empty if empty else bow_full
    return rig.pose(angles or {}, offsets or {})

def tint(img, rgb, amt):
    q = np.asarray(img).astype(float); m = q[..., 3] > 0
    q[m, :3] = q[m, :3] * (1 - amt) + np.array(rgb) * amt
    return Image.fromarray(q.astype(np.uint8))

A = {}
A['idle'] = []
for k in range(6):
    ph = math.sin(k / 6 * 2 * math.pi)
    A['idle'].append(P({'bow': 1.5 * ph, 'drawarm': -1 * ph}, {'torso': (0, round(0.6 + 0.6 * ph))}))
A['walk'] = []
for k in range(8):
    ph = k / 8 * 2 * math.pi; s = math.sin(ph)
    lL = max(0, -s) * 3; lR = max(0, s) * 3
    A['walk'].append(P({'legL': 14 * s, 'legR': -14 * s, 'bow': -3 * s, 'drawarm': 3 * s},
                       {'legL': (0, -round(lL)), 'legR': (0, -round(lR)), 'torso': (round(s * 0.6), round(2 * abs(math.cos(ph))))}))
# выстрел: рука с тетивой подаётся вперёд (наложить), тянет назад, задержка, отпускает — рука отлетает, лук дёргается
#            drawarm dx, bow ang, torso ang, torso dx, empty
keys = [(7, 4, 0, 0, False), (5, 2, 1, 0, False), (3, 0, 2, -1, False), (0, -1, 3, -1, False), (-1, -1, 3, -1, False),
        (-5, 7, -2, 1, True), (-4, 4, -1, 1, True), (2, 2, 0, 0, True), (5, 1, 0, 0, False)]
A['attack'] = [P({'bow': b, 'torso': t, 'drawarm': -2 if dx < 0 else 0}, {'drawarm': (dx, 0), 'torso': (tdx, 0)}, empty=e)
               for dx, b, t, tdx, e in keys]
A['roll'] = []
whole = P(); cx, cy = 25 + P0, 60 + P0
for k, ang in enumerate([0, -60, -130, -200, -270, -330, 0]):
    r = rotsprite(whole, ang, (cx, cy)) if ang else whole
    bb = r.getbbox(); fr = Image.new('RGBA', (W, H))
    dx = (25 + P0) - (bb[0] + bb[2]) // 2 if ang else 0; dy = (99 + P0) - bb[3] + 1 if ang else 0
    fr.paste(r, (dx, dy), r); A['roll'].append(fr)
A['hurt'] = [tint(P({'torso': 8}, {'torso': (-2, 0)}), (255, 255, 255), 0.85),
             tint(P({'torso': 14, 'bow': 10, 'drawarm': 8}, {'torso': (-4, 1)}), (220, 40, 30), 0.35),
             P({'torso': 8, 'bow': 5}, {'torso': (-2, 0)}), P({'torso': 2}, {})]
whole0 = P(); A['dead'] = []
for k, ang in enumerate([-25, -60, -90]):
    r = rotsprite(whole0, ang, (25 + P0, 60 + P0))
    bb = r.getbbox(); fr = Image.new('RGBA', (W, H))
    dx = W // 2 - (bb[0] + bb[2]) // 2; dy = (99 + P0) - bb[3] + 1
    fr.paste(r, (dx, dy), r); A['dead'].append(fr)
ORDER = ['idle', 'walk', 'attack', 'roll', 'hurt', 'dead']
for n in ORDER: A[n] = [outline(f) for f in A[n]]
cols = max(len(v) for v in A.values())
sheet = Image.new('RGBA', (W * cols, H * len(ORDER)))
for r, n in enumerate(ORDER):
    for c, f in enumerate(A[n]): sheet.alpha_composite(f, (c * W, r * H))
sheet.save(out)
json.dump({'cell': [W, H], 'rows': {n: len(A[n]) for n in ORDER}, 'feet': 99 + P0}, open(out.replace('.png', '.json'), 'w'))
print(out, W, H, {n: len(A[n]) for n in ORDER})
