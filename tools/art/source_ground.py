"""Земля у Истока Гнили (глава VII): грязный снег, санный след с юга, зелёные трещины от родника.
python3 tools/art/source_ground.py -> public/assets/gfx/source_ground.png (960x720)"""
import math
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H = 960, 720
SPRING = (480, 250)
rnd = random.Random(17)
np.random.seed(17)


def noise(scale, amp):
    n = Image.effect_noise((W // scale + 1, H // scale + 1), 64).resize((W, H), Image.BICUBIC)
    return (np.asarray(n).astype(float) / 255 - 0.5) * amp


# снег: голубовато-белый, с грязными проталинами
snow = np.array([188, 196, 210], float)
dirt = np.array([74, 66, 60], float)
n1, n2 = noise(48, 1.6), noise(12, 0.5)
melt = np.clip((n1 + n2) * 0.6 + 0.05, 0, 1)[..., None]
img = snow * (1 - melt * 0.45) + dirt * melt * 0.45
img += noise(3, 18)[..., None]                             # зернистость наста
# чем ближе к роднику, тем грязнее и зеленее снег
yy, xx = np.mgrid[0:H, 0:W]
d = np.hypot((xx - SPRING[0]) / 1.3, yy - SPRING[1])
rot = np.clip(1 - d / 330, 0, 1)[..., None]
img = img * (1 - rot * 0.55) + np.array([52, 70, 44]) * rot * 0.55
im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
dr = ImageDraw.Draw(im)

# санный след: две колеи с юга к лагерю, утоптанный снег между ними
for off in (-12, 12):
    pts = [(470 + off + 30 * math.sin(t / 90), t) for t in range(H, 430, -6)]
    dr.line(pts, fill=(130, 136, 150), width=5)
    dr.line(pts, fill=(104, 108, 122), width=2)
for _ in range(500):
    t = rnd.uniform(440, H); x = 470 + 30 * math.sin(t / 90) + rnd.uniform(-8, 8)
    dr.point((x, t), fill=(150, 154, 166))

# трещины Гнили: ветвятся от родника во все стороны
crack = Image.new('L', (W, H), 0)
dc = ImageDraw.Draw(crack)


def branch(x, y, ang, length, width, depth):
    for _ in range(int(length / 8)):
        ang += rnd.uniform(-0.35, 0.35)
        nx, ny = x + math.cos(ang) * 8, y + math.sin(ang) * 8 * 0.75
        dc.line([(x, y), (nx, ny)], fill=255, width=max(1, int(width)))
        x, y = nx, ny
        width *= 0.97
        if depth < 3 and rnd.random() < 0.08:
            branch(x, y, ang + rnd.choice([-0.8, 0.8]), length * 0.5, width * 0.7, depth + 1)


for k in range(14):
    a = k / 14 * 2 * math.pi + rnd.uniform(-0.2, 0.2)
    branch(SPRING[0] + math.cos(a) * 50, SPRING[1] + math.sin(a) * 34, a, rnd.uniform(120, 300), 3, 0)
glow = crack.filter(ImageFilter.GaussianBlur(4))
arr = np.asarray(im).astype(float)
c = np.asarray(crack).astype(float)[..., None] / 255
g = np.asarray(glow).astype(float)[..., None] / 255
arr = arr * (1 - g * 0.35) + np.array([60, 110, 50]) * g * 0.35
arr = arr * (1 - c * 0.8) + np.array([110, 190, 80]) * c * 0.8
im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
im.save('public/assets/gfx/source_ground.png')
print('ok')
