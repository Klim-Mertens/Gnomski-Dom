"""Гнилой Лось (босс главы VII): src/moose_real.png -> риг: тело, передние и задние ноги.
idle 4, walk 8, attack 8 (встаёт на дыбы и бьёт копытами / рогами), dodge 1, hurt 1, dead 1.
python3 tools/art/moose_anim.py tools/art/src/moose_real.png /tmp/moose_rows.png  ->  pack.py"""
import sys, os, json, math
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig import Rig, outline

src, out = sys.argv[1], sys.argv[2]
base = Image.open(src).convert('RGBA')
BW, BH = base.size
FEET = BH - 2
LEG = 92   # где кончается брюхо и начинаются ноги
parts = [
  dict(name='back', poly=[(0, LEG), (59, LEG), (59, BH), (0, BH)], pivot=(30, LEG), parent='body', z=2),
  dict(name='front', poly=[(60, LEG), (BW, LEG), (BW, BH), (60, BH)], pivot=(100, LEG), parent='body', z=2),
  dict(name='body', poly=None, pivot=(56, LEG - 6), parent=None, z=3, fill_poly=[(0, 0), (BW, 0), (BW, LEG + 6), (0, LEG + 6)]),
]
rig = Rig(base, parts, pad=30)
W, H = rig.size; P0 = 30
P = lambda ang=None, off=None: rig.pose(ang or {}, off or {})
A = {}
A['idle'] = [P({'body': 0.6 * math.sin(k / 4 * 2 * math.pi)}, {'body': (0, k % 2)}) for k in range(4)]
A['walk'] = []
for k in range(8):
    s = math.sin(k / 8 * 2 * math.pi)
    A['walk'].append(P({'back': 8 * s, 'front': -8 * s, 'body': 1.2 * s}, {'body': (0, round(abs(s) * 2))}))
# на дыбы (кадры 0-3, замах — кадр 3), потом обрушивается вперёд рогами (4-7)
A['attack'] = [P({'body': b_, 'front': f_, 'back': k_}, {'body': (0, dy)}) for b_, f_, k_, dy in
               [(6, -10, 4, -2), (12, -22, 8, -5), (16, -30, 10, -8), (18, -34, 12, -10),
                (-4, 10, -4, 2), (-10, 18, -6, 4), (-6, 10, -2, 2), (-2, 4, 0, 0)]]
A['dodge'] = [P({'body': -6}, {'body': (0, 2)})]
A['hurt'] = [P({'body': 5, 'front': -6}, {'body': (0, -1)})]
A['dead'] = [P({'body': -6, 'front': 20, 'back': -16}, {'body': (0, 10)})]
ORDER = ['idle', 'walk', 'attack', 'dodge', 'hurt', 'dead']
for n in ORDER: A[n] = [outline(f) for f in A[n]]
cols = max(len(v) for v in A.values())
sheet = Image.new('RGBA', (W * cols, H * len(ORDER)))
for r, n in enumerate(ORDER):
    for c, f in enumerate(A[n]): sheet.alpha_composite(f, (c * W, r * H))
sheet.save(out)
json.dump({'cell': [W, H], 'rows': {n: len(A[n]) for n in ORDER}, 'feet': FEET + P0}, open(out.replace('.png', '.json'), 'w'))
print(out, W, H, {n: len(A[n]) for n in ORDER})
