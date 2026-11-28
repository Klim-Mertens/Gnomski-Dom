"""Rigged animations for the Hollow: idle 6, walk 8, attack 8, hurt 4, death 6."""
import sys, json, math, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
sys.path.insert(0, sys.argv[3])
from rig import Rig, rotsprite, outline, rot_pt
base = Image.open(sys.argv[1]).convert('RGBA')
a = np.asarray(base).copy(); dark = (a[..., :3].sum(-1) < 60) & (a[..., 3] > 0)
a[dark & ~ndimage.binary_erosion(a[..., 3] > 0), 3] = 0; base = Image.fromarray(a)
PAD = 40
parts = [
  dict(name='armL', poly=[(0,17),(8,17),(9,74),(0,74)], pivot=(5,20), parent='torso', z=4),
  dict(name='armR', poly=[(27,17),(36,17),(36,74),(27,74)], pivot=(30,20), parent='torso', z=1),
  dict(name='legL', poly=[(6,67),(18,67),(18,96),(5,96)], pivot=(12,67), parent='hips', z=2),
  dict(name='legR', poly=[(18,67),(30,67),(30,96),(18,96)], pivot=(23,67), parent='hips', z=2),
  dict(name='torso', poly=None, pivot=(17,67), parent='hips', z=3),
  dict(name='hips', poly=[(-5,-5),(-4,-5),(-4,-4)], pivot=(17,67), parent=None, z=-1),
]
rig = Rig(base, parts, pad=PAD); W, H = rig.size
def P(an=None, of=None): return rig.pose(an or {}, of or {})
def tint(img, rgb, amt):
    a = np.asarray(img).astype(float); m = a[..., 3] > 0
    a[m, :3] = a[m, :3] * (1 - amt) + np.array(rgb) * amt; return Image.fromarray(a.astype(np.uint8))
A = {}
A['idle'] = [P({'torso': 2 * math.sin(k / 6 * 6.28), 'armL': 4 * math.sin(k / 6 * 6.28 + 1), 'armR': 3 * math.sin(k / 6 * 6.28 + 2)}, {'torso': (0, round(math.sin(k / 6 * 6.28)))}) for k in range(6)]
A['walk'] = []
for k in range(8):
    ph = k / 8 * 6.28; s = math.sin(ph)
    A['walk'].append(P({'legL': 14 * s, 'legR': -14 * s, 'torso': -6 + 3 * s, 'armL': -10 * s - 6, 'armR': 10 * s - 6},
                       {'legL': (0, -round(max(0, -s) * 2)), 'legR': (0, -round(max(0, s) * 2)), 'torso': (0, round(abs(math.cos(ph)) * 2))}))
# attack: rear back, both arms up, lunge and rake down (claws to the right = negative angles swing forward)
A['attack'] = []
keys = [(0, 0, 0, 0), (6, 60, 70, -1), (10, 120, 135, -2), (12, 150, 160, -2), (-14, 70, 60, 5), (-20, 35, 30, 7), (-12, 20, 18, 5), (-4, 6, 6, 2)]
for k, (tor, aL, aR, dx) in enumerate(keys):
    f = P({'torso': tor, 'armL': aL, 'armR': aR, 'legL': -8 if tor < 0 else 4, 'legR': 10 if tor < 0 else -2}, {'hips': (dx, 0)})
    if k in (4, 5):  # red claw rake: three crisp diagonal lines
        d = ImageDraw.Draw(f); x0 = PAD + 30 + dx; y0 = PAD + 30
        for j in range(3):
            d.line([(x0 + j * 4, y0 + j * 2), (x0 + 14 + j * 4, y0 + 26 + j * 2)], fill=(230, 40, 30, 255), width=2)
            d.line([(x0 + j * 4 + 1, y0 + j * 2), (x0 + 15 + j * 4, y0 + 26 + j * 2)], fill=(255, 150, 120, 255), width=1)
    A['attack'].append(f)
A['hurt'] = [tint(P({'torso': 10}, {'hips': (-2, 0)}), (255, 255, 255), 0.85), tint(P({'torso': 16, 'armL': 20, 'armR': 25}, {'hips': (-4, 0)}), (220, 40, 30), 0.35), P({'torso': 8}, {'hips': (-2, 0)}), P()]
# death: buckle, kneel, collapse into ash
A['death'] = []
for k in range(6):
    t = k / 5
    f = P({'torso': 20 * t, 'armL': 50 * t, 'armR': 40 * t, 'legL': -20 * t, 'legR': 25 * t}, {'torso': (0, round(18 * t)), 'hips': (0, round(4 * t))})
    if k >= 3:
        a = np.asarray(f).copy(); m = a[..., 3] > 0
        rng = np.random.default_rng(k); kill = m & (rng.random(m.shape) < (k - 2) * 0.28)
        a[kill, 3] = 0; a[m & ~kill, :3] = (a[m & ~kill, :3] * (1 - 0.15 * (k - 2)) + np.array([90, 88, 84]) * 0.15 * (k - 2)).astype(np.uint8)
        f = Image.fromarray(a)
        d = ImageDraw.Draw(f)
        for j in range(8 * (k - 2)):
            x = PAD + int(rng.integers(0, 36)); y = PAD + int(rng.integers(20, 90)) - (k - 3) * 6
            d.point((x, y), fill=(120, 116, 110, 255))
    A['death'].append(f)
ORDER = ['idle', 'walk', 'attack', 'hurt', 'death']
for n in ORDER: A[n] = [outline(f) if not (n == 'death' and i >= 3) else f for i, f in enumerate(A[n])]
cols = max(len(v) for v in A.values())
sheet = Image.new('RGBA', (W * cols, H * len(ORDER)))
for r, n in enumerate(ORDER):
    for c, f in enumerate(A[n]): sheet.alpha_composite(f, (c * W, r * H))
sheet.save(sys.argv[2])
json.dump({'cell': [W, H], 'rows': {n: len(A[n]) for n in ORDER}, 'feet': 94 + PAD}, open(sys.argv[2].replace('.png', '.json'), 'w'))
print(sys.argv[2], W, H)
