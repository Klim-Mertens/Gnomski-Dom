"""Рыцарь-Пустой (босс главы IV): src/hknight_real.png -> риг из двух частей (рука с мечом и тело).
idle 6, walk 8, attack 10 (удар сверху на 6-м кадре), dodge 1, hurt 3, dead 6 (рассыпается гнилью)."""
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
FEET = 128
SH = (24, 36)  # плечо руки с мечом
# рука с мечом: плечо-кисть + клинок по диагонали до кончика (≈ 88,126)
blade = [(2, 34), (30, 30), (34, 58), (95, 118), (92, 131), (78, 131), (24, 76), (2, 70)]
parts = [
  dict(name='sword', poly=blade, pivot=SH, parent='body', z=5, fill_into='body'),
  dict(name='body', poly=None, pivot=(45, 100), parent=None, z=3, fill_poly=[(0, 0), (95, 0), (95, 131), (0, 131)]),
]
rig = Rig(base, parts, pad=64)
W, H = rig.size; P0 = 64
P = lambda ang=None, off=None: rig.pose(ang or {}, off or {})

def tint(img, rgb, amt):
    q = np.asarray(img).astype(float); m = q[..., 3] > 0
    q[m, :3] = q[m, :3] * (1 - amt) + np.array(rgb) * amt
    return Image.fromarray(q.astype(np.uint8))

def eyes(img, k):
    """Бирюзовый огонёк в забрале."""
    q = np.asarray(img).copy(); yy, xx = np.mgrid[0:q.shape[0], 0:q.shape[1]]
    m = (np.hypot(xx - (P0 + 50), yy - (P0 + 16)) < 2.2) & (q[..., 3] > 0)
    q[m, :3] = (np.array([110, 240, 220]) * k + q[m, :3] * (1 - k)).astype(np.uint8)
    return Image.fromarray(q)

A = {}
A['idle'] = [eyes(P({'sword': 1.5 * math.sin(k / 6 * 2 * math.pi)}, {'body': (0, round(0.7 + 0.7 * math.sin(k / 6 * 2 * math.pi)))}), 0.6 + 0.3 * (k % 2)) for k in range(6)]
A['walk'] = []
for k in range(8):
    ph = k / 8 * 2 * math.pi; s = math.sin(ph)
    A['walk'].append(eyes(P({'body': 2 * s, 'sword': -4 * s}, {'body': (0, round(2.5 * abs(math.cos(ph))))}), 0.7))
# замах вверх и удар вниз: sword angle, body angle, body dx
keys = [(10, 0, 0), (35, 2, -1), (70, 4, -2), (100, 5, -3), (112, 5, -3), (40, -4, 2), (-12, -8, 4), (-18, -8, 4), (-10, -5, 2), (0, -2, 1)]
A['attack'] = [eyes(P({'sword': s, 'body': b}, {'body': (dx, 0)}), 1.0 if i in (4, 5) else 0.7) for i, (s, b, dx) in enumerate(keys)]
A['dodge'] = [A['idle'][0]]
A['hurt'] = [tint(P({'body': 5}, {'body': (-2, 0)}), (255, 255, 255), 0.85), tint(P({'body': 8, 'sword': 6}, {'body': (-3, 1)}), (200, 40, 30), 0.3), P({'body': 3})]
A['dead'] = []
whole = P()
for k in range(6):
    f = rotsprite(whole, [-4, -10, -18, -25, -28, -28][k], (P0 + 45, P0 + FEET))
    q = np.asarray(outline(tint(f, (90, 100, 95), 0.15 * k))).copy()
    # рассыпается: снизу вверх выбиваем случайные пиксели
    rng = np.random.default_rng(k); kill = ndimage.zoom(rng.random((q.shape[0] // 3 + 1, q.shape[1] // 3 + 1)), 3, order=0)[:q.shape[0], :q.shape[1]] < (0.0 if k < 2 else (k - 1) * 0.2)
    q[kill, 3] = 0
    A['dead'].append(Image.fromarray(q))
ORDER = ['idle', 'walk', 'attack', 'dodge', 'hurt', 'dead']
for n in ORDER:
    if n != 'dead': A[n] = [outline(f) for f in A[n]]
cols = max(len(v) for v in A.values())
sheet = Image.new('RGBA', (W * cols, H * len(ORDER)))
for r, n in enumerate(ORDER):
    for c, f in enumerate(A[n]): sheet.alpha_composite(f, (c * W, r * H))
sheet.save(out)
json.dump({'cell': [W, H], 'rows': {n: len(A[n]) for n in ORDER}, 'feet': FEET + P0}, open(out.replace('.png', '.json'), 'w'))
print(out, W, H, {n: len(A[n]) for n in ORDER})
