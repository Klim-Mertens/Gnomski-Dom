"""Медведь (сцена с хижиной): src/bear_real.png -> риг: тело, передние и задние лапы.
idle 4, walk 8, attack 6 (присел над кучей), dodge 1, hurt 1, dead 1."""
import sys, os, json, math, numpy as np
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig import Rig, outline

src, out = sys.argv[1], sys.argv[2]
base = Image.open(src).convert('RGBA')
a = np.asarray(base).copy(); dark = (a[..., :3].sum(-1) < 60) & (a[..., 3] > 0)
edge = dark & ~ndimage.binary_erosion(a[..., 3] > 0)
a[edge, 3] = 0; base = Image.fromarray(a)
FEET = 65
parts = [
  dict(name='back', poly=[(0, 44), (46, 44), (46, 67), (0, 67)], pivot=(26, 44), parent='body', z=2),
  dict(name='front', poly=[(52, 44), (106, 44), (106, 67), (52, 67)], pivot=(70, 44), parent='body', z=2),
  dict(name='body', poly=None, pivot=(52, 40), parent=None, z=3, fill_poly=[(0, 0), (106, 0), (106, 50), (0, 50)]),
]
rig = Rig(base, parts, pad=24)
W, H = rig.size; P0 = 24
P = lambda ang=None, off=None: rig.pose(ang or {}, off or {})
A = {}
A['idle'] = [P({}, {'body': (0, k % 2)}) for k in range(4)]
A['walk'] = []
for k in range(8):
    s = math.sin(k / 8 * 2 * math.pi)
    A['walk'].append(P({'back': 12 * s, 'front': -12 * s, 'body': 1.5 * s}, {'body': (0, round(abs(s) * 1.5))}))
# присел: зад опускается, задние лапы подгибаются, потом встаёт
A['attack'] = [P({'body': a_, 'back': b_}, {'body': (0, dy), 'back': (0, -dy)}) for a_, b_, dy in
               [(-3, 10, 2), (-6, 22, 4), (-8, 30, 6), (-8, 30, 6), (-6, 22, 4), (-2, 8, 1)]]
A['dodge'] = [A['idle'][0]]; A['hurt'] = [A['idle'][0]]; A['dead'] = [A['idle'][0]]
ORDER = ['idle', 'walk', 'attack', 'dodge', 'hurt', 'dead']
for n in ORDER: A[n] = [outline(f) for f in A[n]]
cols = max(len(v) for v in A.values())
sheet = Image.new('RGBA', (W * cols, H * len(ORDER)))
for r, n in enumerate(ORDER):
    for c, f in enumerate(A[n]): sheet.alpha_composite(f, (c * W, r * H))
sheet.save(out)
json.dump({'cell': [W, H], 'rows': {n: len(A[n]) for n in ORDER}, 'feet': FEET + P0}, open(out.replace('.png', '.json'), 'w'))
print(out, W, H, {n: len(A[n]) for n in ORDER})
