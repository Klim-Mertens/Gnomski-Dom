"""Скелетная анимация нового Эдрика (src/edrik_real.png: сгенерированная картинка -> designs/px_src.py).
Как у Вальдера и Ярки: части вырезаются из картинки и поворачиваются RotSprite.
idle 6, walk 8, attack 9 (каст на 5-м кадре), roll 7, hurt 4, dead 3."""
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
FEET = 99
parts = [
  dict(name='staff', poly=[(0, -2), (17, -2), (17, 26), (20, 36), (14, 44), (6, 44), (5, 26), (0, 22)], pivot=(18, 34), parent='torso', z=5, fill_into='torso'),
  dict(name='hand', poly=[(44, 33), (64, 33), (64, 50), (44, 48)], pivot=(42, 40), parent='torso', z=4, fill_into='torso'),
  dict(name='hemL', poly=[(0, 74), (32, 74), (32, 101), (0, 101)], pivot=(24, 66), parent='hips', z=2),
  dict(name='hemR', poly=[(32, 74), (64, 74), (64, 101), (32, 101)], pivot=(38, 66), parent='hips', z=2),
  dict(name='torso', poly=None, pivot=(31, 70), parent='hips', z=3, fill_poly=[(18, 10), (46, 10), (50, 74), (14, 74)]),
  dict(name='hips', poly=[(-5, -5), (-4, -5), (-4, -4)], pivot=(31, 70), parent=None, z=-1),
]
rig = Rig(base, parts, pad=44)
W, H = rig.size
P0 = 44
P = lambda ang=None, off=None: rig.pose(ang or {}, off or {})

def tint(img, rgb, amt):
    q = np.asarray(img).astype(float); m = q[..., 3] > 0
    q[m, :3] = q[m, :3] * (1 - amt) + np.array(rgb) * amt
    return Image.fromarray(q.astype(np.uint8))

def glow(img, cx, cy, r, amt):
    """Отсвет огня вокруг точки (рука/навершие посоха) — подкрашивает уже нарисованные пиксели."""
    q = np.asarray(img).astype(float); yy, xx = np.mgrid[0:q.shape[0], 0:q.shape[1]]
    k = np.clip(1 - np.hypot(xx - cx, yy - cy) / r, 0, 1) * amt * (q[..., 3] > 0)
    q[..., :3] = q[..., :3] * (1 - k[..., None]) + np.array([255, 190, 90]) * k[..., None]
    return Image.fromarray(q.astype(np.uint8))

A = {}
A['idle'] = []
for k in range(6):
    ph = math.sin(k / 6 * 2 * math.pi)
    f = P({'staff': 1.5 * ph, 'hand': 2 * ph, 'hemL': 0.8 * ph, 'hemR': -0.8 * ph}, {'torso': (0, round(0.6 + 0.6 * ph))})
    A['idle'].append(glow(f, P0 + 8, P0 + 12, 9, 0.25 + 0.15 * (k % 2)))
A['walk'] = []
for k in range(8):
    ph = k / 8 * 2 * math.pi; s = math.sin(ph)
    f = P({'hemL': 7 * s, 'hemR': -7 * s, 'staff': -3 * s, 'hand': 4 * s},
          {'hemL': (round(s), -round(max(0, -s) * 2)), 'hemR': (round(-s), -round(max(0, s) * 2)),
           'torso': (round(s * 0.6), round(2 * abs(math.cos(ph))))})
    A['walk'].append(glow(f, P0 + 8, P0 + 12, 9, 0.25))
# каст: посох вскидывается, рука уходит назад (замах), затем выброс вперёд с огнём, отдача
#        staff, hand ang, hand dx, torso ang, torso dx, glow at hand
keys = [(-4, -6, -2, 1, 0, 0.0), (-10, -12, -4, 2, -1, 0.2), (-16, -16, -5, 3, -1, 0.4), (-18, -14, -4, 3, -1, 0.6),
        (-8, 6, 4, -3, 1, 1.0), (-6, 8, 5, -3, 2, 0.8), (-4, 4, 3, -2, 1, 0.5), (-2, 0, 1, -1, 0, 0.25), (0, 0, 0, 0, 0, 0.0)]
A['attack'] = []
for st, ha, hdx, ta, tdx, g in keys:
    f = P({'staff': st, 'hand': ha, 'torso': ta}, {'hand': (hdx, 0), 'torso': (tdx, 0)})
    f = glow(f, P0 + 8, P0 + 12, 10, 0.3 + 0.4 * g)
    if g: f = glow(f, P0 + 58 + hdx + tdx, P0 + 40, 8 + 6 * g, 0.8 * g)
    A['attack'].append(f)
A['roll'] = []
whole = P(); cx, cy = 31 + P0, 62 + P0
for k, ang in enumerate([0, -60, -130, -200, -270, -330, 0]):
    r = rotsprite(whole, ang, (cx, cy)) if ang else whole
    bb = r.getbbox(); fr = Image.new('RGBA', (W, H))
    dx = (31 + P0) - (bb[0] + bb[2]) // 2 if ang else 0; dy = (FEET + P0) - bb[3] + 1 if ang else 0
    fr.paste(r, (dx, dy), r); A['roll'].append(fr)
A['hurt'] = [tint(P({'torso': 8}, {'torso': (-2, 0)}), (255, 255, 255), 0.85),
             tint(P({'torso': 14, 'staff': 10, 'hand': 12}, {'torso': (-4, 1)}), (220, 40, 30), 0.35),
             P({'torso': 8, 'staff': 5}, {'torso': (-2, 0)}), P({'torso': 2}, {})]
whole0 = P(); A['dead'] = []
for k, ang in enumerate([-25, -60, -90]):
    r = rotsprite(whole0, ang, (31 + P0, 62 + P0))
    bb = r.getbbox(); fr = Image.new('RGBA', (W, H))
    fr.paste(r, (W // 2 - (bb[0] + bb[2]) // 2, (FEET + P0) - bb[3] + 1), r); A['dead'].append(fr)
ORDER = ['idle', 'walk', 'attack', 'roll', 'hurt', 'dead']
for n in ORDER: A[n] = [outline(f) for f in A[n]]
cols = max(len(v) for v in A.values())
sheet = Image.new('RGBA', (W * cols, H * len(ORDER)))
for r, n in enumerate(ORDER):
    for c, f in enumerate(A[n]): sheet.alpha_composite(f, (c * W, r * H))
sheet.save(out)
json.dump({'cell': [W, H], 'rows': {n: len(A[n]) for n in ORDER}, 'feet': FEET + P0}, open(out.replace('.png', '.json'), 'w'))
print(out, W, H, {n: len(A[n]) for n in ORDER})
