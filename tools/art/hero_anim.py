"""Rigged animations for the approved hero (front 3/4 sprite, sword on shoulder).
idle 6, walk 8, attack 11, roll 7, hurt 4."""
import sys, json, math, numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, sys.argv[3])
from rig import Rig, rotsprite, outline

src, out = sys.argv[1], sys.argv[2]
import os
NOFX = os.environ.get('NOFX') == '1'
base = Image.open(src).convert('RGBA')
# strip the 1px outer outline so outlines can be redrawn after posing
a = np.asarray(base).copy(); dark = (a[..., :3].sum(-1) < 60) & (a[..., 3] > 0)
from scipy import ndimage
edge = dark & ~ndimage.binary_erosion(a[..., 3] > 0)
a[edge, 3] = 0; base = Image.fromarray(a)

SH = (22, 26)   # weapon shoulder
parts = [
  dict(name='arm', poly=[(0,19),(20,17),(26,13),(50,3),(72,-2),(74,9),(56,15),(36,22),(26,34),(12,37),(0,35)], pivot=SH, parent='torso', z=5, fill_into='torso'),
  dict(name='cape', poly=[(50,40),(76,52),(76,94),(56,94),(51,70)], pivot=(52,42), parent='torso', z=0),
  dict(name='legL', poly=[(8,63),(37,63),(37,100),(6,100)], pivot=(25,63), parent='hips', z=2),
  dict(name='legR', poly=[(37,63),(58,63),(60,100),(37,100)], pivot=(47,63), parent='hips', z=2),
  dict(name='torso', poly=None, pivot=(37,63), parent='hips', z=3, fill_poly=[(16,16),(30,12),(52,14),(55,63),(14,63)]),
  dict(name='hips', poly=[(-5,-5),(-4,-5),(-4,-4)], pivot=(37,63), parent=None, z=-1),
]
rig = Rig(base, parts, pad=44)
W, H = rig.size
TIP = (72 + 44, -1 + 44)   # sword tip in padded coords (arm part space)

def tip_world(arm_ang, torso_ang=0, off=(0, 0)):
    from rig import rot_pt
    p = rot_pt(TIP, (SH[0] + 44, SH[1] + 44), arm_ang, (0, 0))
    p = rot_pt(p, (37 + 44, 63 + 44), torso_ang, (0, 0))
    return (p[0] + off[0], p[1] + off[1])

def smear(frame, pts, col=(235, 240, 245)):
    """Crisp swing smear: filled polygon between consecutive tip positions and the shoulder, bright edge."""
    d = ImageDraw.Draw(frame)
    sh = (SH[0] + 44, SH[1] + 44)
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        inner_a = (sh[0] + (a[0] - sh[0]) * 0.84, sh[1] + (a[1] - sh[1]) * 0.84)
        inner_b = (sh[0] + (b[0] - sh[0]) * 0.84, sh[1] + (b[1] - sh[1]) * 0.84)
        d.polygon([inner_a, a, b, inner_b], fill=(215, 225, 240, 170))
    for i in range(len(pts) - 1):
        d.line([pts[i], pts[i + 1]], fill=col + (255,), width=3)
    return frame

def tint(img, rgb, amt):
    a = np.asarray(img).astype(float); m = a[..., 3] > 0
    a[m, :3] = a[m, :3] * (1 - amt) + np.array(rgb) * amt
    return Image.fromarray(a.astype(np.uint8))

def P(angles=None, offsets=None, extra=None):
    return rig.pose(angles or {}, offsets or {}, extra)

A = {}
# idle: breathing bob + cape sway
A['idle'] = []
for k in range(6):
    ph = math.sin(k / 6 * 2 * math.pi)
    A['idle'].append(P({'cape': 3 * ph, 'arm': 1.5 * ph}, {'torso': (0, round(0.6 + 0.6 * ph))}))
# walk: 8 frames
A['walk'] = []
for k in range(8):
    ph = k / 8 * 2 * math.pi
    s = math.sin(ph)
    liftL = max(0, -math.sin(ph)) * 3; liftR = max(0, math.sin(ph)) * 3
    A['walk'].append(P({'legL': 16 * s, 'legR': -16 * s, 'cape': 5 * math.sin(ph + 1), 'arm': -4 * s},
                       {'legL': (0, -round(liftL)), 'legR': (0, -round(liftR)),
                        'torso': (round(s), round(2 * abs(math.cos(ph))))}))
# attack v2: anticipation with crouch -> fast swing with crescent smear -> impact sparks -> follow-through -> recover
from rig import rot_pt as _rp
def tipw(arm, torso, tdx, tdy, hdx):
    sh = (SH[0] + 44, SH[1] + 44); piv = (37 + 44, 63 + 44)
    p = _rp(TIP, sh, arm, (0, 0)); p = _rp(p, piv, torso, (tdx, tdy))
    return (p[0] + hdx, p[1])
def crescent_smear(img, arm0, arm1, pose, frac=(0.0, 1.0), strong=True):
    torso, tdx, tdy, hdx = pose
    sh = (SH[0] + 44, SH[1] + 44); piv = (37 + 44, 63 + 44)
    shw = _rp(sh, piv, torso, (tdx, tdy)); shw = (shw[0] + hdx, shw[1])
    n = 16; outer = []; inner = []; core = []
    for i in range(n + 1):
        u = frac[0] + (frac[1] - frac[0]) * i / n
        a = arm0 + (arm1 - arm0) * u
        tp = tipw(a, torso, tdx, tdy, hdx)
        vx, vy = tp[0] - shw[0], tp[1] - shw[1]
        w = math.sin(math.pi * (i / n)) ** 0.7
        k_in = 1 - 0.22 * w; k_core = 1 - 0.09 * w
        outer.append((shw[0] + vx * 1.04, shw[1] + vy * 1.04))
        inner.append((shw[0] + vx * k_in, shw[1] + vy * k_in))
        core.append((shw[0] + vx * k_core, shw[1] + vy * k_core))
    d = ImageDraw.Draw(img)
    d.polygon(outer + inner[::-1], fill=(120, 150, 190, 200 if strong else 120))
    d.polygon(outer + core[::-1], fill=(235, 242, 250, 255 if strong else 150))
    return img
def sparks(img, x, y):
    d = ImageDraw.Draw(img); x, y = int(x), int(y)
    for dx, dy, c in [(0,0,(255,255,255)),(1,0,(255,255,255)),(-1,0,(255,255,255)),(0,1,(255,255,255)),(0,-1,(255,255,255)),
                      (2,0,(255,230,140)),(-2,0,(255,230,140)),(0,2,(255,230,140)),(0,-2,(255,230,140)),
                      (3,-3,(255,200,90)),(-3,3,(255,200,90)),(3,3,(255,200,90)),(-3,-3,(255,200,90)),
                      (5,-1,(255,170,60)),(-5,1,(255,170,60)),(1,5,(255,170,60)),(-1,-5,(255,170,60)),(6,-5,(255,140,40)),(-6,-4,(255,140,40))]:
        d.point((x + round(dx * 1.6), y + round(dy * 1.6)), fill=c + (255,)); d.point((x + dx, y + dy), fill=c + (255,))
    return img
A['attack'] = []
#        arm  torso tdx tdy hdx legL legR cape
keys = [(0,    0,   0,  0,  0,   0,   0,   0),
        (16,   6,  -1,  1,  0,  -4,   4,  -4),
        (32,  10,  -2,  2, -1,  -7,   7,  -8),
        (38,  12,  -2,  3, -1,  -8,   8, -10),
        (0,   -4,   2,  0,  3,  10,  -6,   6),
        (-60, -10,  4,  1,  7,  16, -10,  12),
        (-70, -13,  5,  2,  7,  16, -10,  14),
        (-74, -11,  4,  2,  7,  14,  -9,  12),
        (-50,  -7,  3,  1,  5,   9,  -5,   7),
        (-25,  -4,  1,  1,  3,   4,  -2,   3),
        (-8,   -1,  0,  0,  1,   1,   0,   1)]
for k, (arm, tor, tdx, tdy, hdx, lL, lR, cp) in enumerate(keys):
    f = P({'arm': arm, 'torso': tor, 'cape': cp, 'legL': lL, 'legR': lR}, {'torso': (tdx, tdy), 'hips': (hdx, 0)})
    layer = Image.new('RGBA', f.size)
    if k == 4: crescent_smear(layer, keys[3][0], arm, (tor, tdx, tdy, hdx), (0.35, 1.0))
    if k == 5: crescent_smear(layer, keys[3][0] - 10, arm, (tor, tdx, tdy, hdx))
    if k == 6: crescent_smear(layer, keys[5][0] + 40, arm, (tor, tdx, tdy, hdx), (0.0, 1.0), strong=False)
    if k in (4, 5, 6) and not NOFX:
        under = Image.new('RGBA', f.size); under.alpha_composite(layer); under.alpha_composite(f); f = under
    if k == 5 and not NOFX:
        tx, ty = tipw(arm, tor, tdx, tdy, hdx); sparks(f, tx, ty)
    A['attack'].append(f)
# roll: crouch, 360 tumble with RotSprite, land
A['roll'] = []
whole = P()
cx, cy = 37 + 44, 63 + 44 - 10
for k, (ang, dx, sq) in enumerate([(0, 0, 0.9), (-60, 8, 0.8), (-130, 18, 0.75), (-200, 28, 0.75), (-270, 38, 0.8), (-330, 46, 0.9), (0, 50, 1.0)]):
    r = rotsprite(whole, ang, (cx, cy))
    if sq != 1.0:
        hh = int(H * sq); r2 = r.resize((W, hh), Image.NEAREST); r = Image.new('RGBA', (W, H)); r.alpha_composite(r2, (0, H - hh - 44 + int(44 * sq)))
    if NOFX: dx = 25  # in game the roll moves the body itself: keep the tumble in place
    fr = Image.new('RGBA', (W, H)); fr.paste(r, (dx - 25, 0), r)
    # dust puffs at feet
    if 1 <= k <= 5:
        d = ImageDraw.Draw(fr); fy = 98 + 44
        for j in range(3):
            x = dx - 25 + 30 + j * 7 - k * 2
            d.rectangle([x, fy - 2 - j % 2, x + 2, fy], fill=(150, 130, 105, 200))
    A['roll'].append(fr)
# hurt: white flash, recoil lean, red tint, recover
A['hurt'] = [tint(P({'torso': 8}, {'torso': (-2, 0)}), (255, 255, 255), 0.85),
             tint(P({'torso': 14, 'arm': 10, 'cape': -6}, {'torso': (-4, 1)}), (220, 40, 30), 0.35),
             P({'torso': 8, 'arm': 5}, {'torso': (-2, 0)}),
             P({'torso': 2}, {})]
whole0 = P()
A['dead'] = []
for k, ang in enumerate([-20, -55, -90]):
    r = rotsprite(whole0, ang, (37 + 44, 98 + 44))
    fr = Image.new('RGBA', (W, H)); fr.paste(r, (0, [2, 6, 10][k]), r)
    A['dead'].append(fr)
ORDER = ['idle', 'walk', 'attack', 'roll', 'hurt', 'dead']
for n in ORDER: A[n] = [outline(f) for f in A[n]]
cols = max(len(v) for v in A.values())
sheet = Image.new('RGBA', (W * cols, H * len(ORDER)))
for r, n in enumerate(ORDER):
    for c, f in enumerate(A[n]): sheet.alpha_composite(f, (c * W, r * H))
sheet.save(out)
json.dump({'cell': [W, H], 'rows': {n: len(A[n]) for n in ORDER}, 'feet': 98 + 44}, open(out.replace('.png', '.json'), 'w'))
print(out, W, H, {n: len(A[n]) for n in ORDER})
