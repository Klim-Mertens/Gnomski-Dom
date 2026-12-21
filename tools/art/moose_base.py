"""Гнилой Лось (босс главы VII) из сгенерированного медведя: tools/art/src/bear_gen.png -> src/moose_gen.png.

Тело медведя перекрашивается в гнилую серо-зелёную шерсть, ноги вытягиваются (у лося длинные ноги),
морда удлиняется, на голове вырастают лопатообразные рога с грибами, на боку — дыра с рёбрами,
глаза светятся зелёным, с брюха капает Гниль. Дальше как всегда: px_src.py -> moose_anim.py -> pack.py.
"""
import math
import random
import sys
import numpy as np
from PIL import Image, ImageDraw

src = sys.argv[1] if len(sys.argv) > 1 else 'tools/art/src/bear_gen.png'
dst = sys.argv[2] if len(sys.argv) > 2 else 'tools/art/src/moose_gen.png'
rnd = random.Random(5)
S = 2   # рисуем вдвое крупнее, потом px_src всё равно уменьшает

bear = Image.open(src).convert('RGBA')
bear = bear.resize((bear.width * S, bear.height * S), Image.LANCZOS)
B = np.asarray(bear).astype(float)

# --- 1. ноги длиннее: всё ниже брюха растягиваем по вертикали ---
BELLY = 100 * S
LEG_K = 1.75
top, legs = B[:BELLY], B[BELLY:]
legs = np.asarray(Image.fromarray(legs.astype(np.uint8)).resize((legs.shape[1], int(legs.shape[0] * LEG_K)), Image.LANCZOS)).astype(float)
body = np.concatenate([top, legs], 0)

# --- 2. морда длиннее: правую часть головы (от глаза) растягиваем вправо ---
SNOUT, SK = 152 * S, 1.9
head = body[:, SNOUT:]
head = np.asarray(Image.fromarray(head.astype(np.uint8)).resize((int(head.shape[1] * SK), head.shape[0]), Image.LANCZOS)).astype(float)
EYE = (SNOUT + int(16 * S * SK), 64 * S)
EAR = (SNOUT + int(9 * S * SK), 46 * S)
body = np.concatenate([body[:, :SNOUT], head], 1)

# холст с запасом сверху под рога
PAD_T, PAD_R = 90 * S, 60
H0, W0 = body.shape[:2]
canvas = np.zeros((H0 + PAD_T, W0 + PAD_R, 4))
canvas[PAD_T:, :W0] = body
a = canvas[..., 3] / 255
rgb = canvas[..., :3]

# --- 3. перекраска: гнилая шерсть, светлые шрамы -> светящаяся Гниль ---
L = rgb.mean(-1) / 255
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
scar = (r > 150) & (r - b > 30) & (L > 0.55)           # светлые розоватые шрамы медведя
noise = np.asarray(Image.effect_noise((canvas.shape[1] // 6, canvas.shape[0] // 6), 60).resize((canvas.shape[1], canvas.shape[0]), Image.BICUBIC)).astype(float) / 255
dark, mid, light = np.array([30, 32, 28]), np.array([86, 88, 70]), np.array([150, 146, 116])
t = np.clip((L - 0.08) / 0.55, 0, 1)[..., None]
fur = np.where(t < 0.5, dark + (mid - dark) * (t / 0.5), mid + (light - mid) * ((t - 0.5) / 0.5))
moss = (noise > 0.62)[..., None]
fur = np.where(moss, fur * 0.7 + np.array([60, 96, 44]) * 0.3, fur)
fur = np.where(scar[..., None], np.array([120, 210, 96]) * (0.6 + 0.5 * L[..., None]), fur)
rgb = np.clip(fur, 0, 255)

img = Image.fromarray(np.concatenate([rgb, a[..., None] * 255], -1).astype(np.uint8), 'RGBA')
d = ImageDraw.Draw(img)
oy = PAD_T

# --- 4. рваная рана в боку, сквозь неё видны рёбра ---
cx, cy = 104 * S, oy + 64 * S
wound = [(cx + math.cos(t_) * (17 + rnd.uniform(-3, 3)) * S, cy + math.sin(t_) * (9 + rnd.uniform(-2, 2)) * S) for t_ in np.linspace(0, 2 * math.pi, 18, endpoint=False)]
d.polygon(wound, fill=(34, 14, 18, 255))
inner = [((x - cx) * 0.75 + cx, (y - cy) * 0.7 + cy) for x, y in wound]
d.polygon(inner, fill=(78, 26, 30, 255))
for k in range(4):
    x = cx - 11 * S + k * 7 * S
    d.arc([x - 3 * S, cy - 9 * S, x + 3 * S, cy + 9 * S], 280, 80, fill=(188, 176, 148, 255), width=S + 1)
for _ in range(5):                                        # Гниль тонкими струйками стекает с брюха
    x = rnd.randint(60, 150) * S
    y = oy + rnd.randint(93, 97) * S
    ln = rnd.randint(4, 10) * S
    d.line([x, y, x, y + ln], fill=(110, 190, 80, 200), width=S)
    d.line([x, y, x, y + ln // 2], fill=(140, 230, 100, 230), width=S + 1)

# --- 5. глаз светится ---
ex, ey = EYE[0], oy + EYE[1]
d.ellipse([ex - 3 * S, ey - 2 * S, ex + 3 * S, ey + 2 * S], fill=(170, 255, 130, 255))
d.ellipse([ex - S, ey - S, ex + S, ey + S], fill=(255, 255, 230, 255))

# бородка-«колокольчик» под челюстью, как у настоящего лося
bx_ = SNOUT + int(26 * S * SK)
d.polygon([(bx_ - 5 * S, oy + 86 * S), (bx_ + 5 * S, oy + 86 * S), (bx_ + 3 * S, oy + 104 * S), (bx_, oy + 108 * S), (bx_ - 2 * S, oy + 103 * S)], fill=(48, 50, 40, 255))

# --- 6. рога: короткий ствол, широкая «ладонь» с отростками по краю ---
BONE = (206, 194, 160, 255)
Q = 4   # рисуем рога в 4 раза крупнее и уменьшаем — края гладкие


def antler(base, size, flip, shade):
    W_, H_ = int(90 * size * Q), int(70 * size * Q)
    lay = Image.new('RGBA', (W_, H_))
    dd = ImageDraw.Draw(lay)
    u = size * Q
    sx = -1 if flip else 1
    ox, oyy = W_ // 2, H_ - 4 * u                           # точка крепления к черепу — низ слоя
    P = lambda x, y: (ox + sx * x * u, oyy - y * u)
    # ствол
    dd.polygon([P(-4, 0), P(4, 0), P(14, 14), P(6, 18)], fill=BONE)
    # ладонь: внешний край — дуга с отростками, внутренний — вогнутый
    outer = []
    for i in range(15):
        t_ = i / 14
        ang = math.radians(170 - 150 * t_)
        rr = 32 + (6 if i % 2 else 0)
        outer.append(P(10 + math.cos(ang) * rr, 26 + math.sin(ang) * rr * 0.9))
    innerc = [P(10 + math.cos(math.radians(a_)) * 9, 24 + math.sin(math.radians(a_)) * 5) for a_ in range(20, 171, 15)]
    dd.polygon([P(6, 16)] + outer + innerc + [P(14, 14)], fill=BONE)
    arr = np.asarray(lay).astype(float)
    al = arr[..., 3] > 0
    # объём: сверху светлее, к черепу темнее, шум кости
    yy = np.linspace(1.1, 0.7, H_)[:, None]
    nz = np.asarray(Image.effect_noise((W_ // (2 * Q) + 1, H_ // (2 * Q) + 1), 40).resize((W_, H_), Image.NEAREST)).astype(float) / 255
    k = (yy * (0.85 + 0.3 * nz) * shade)[..., None]
    arr[..., :3] = np.clip(arr[..., :3] * k, 0, 255)
    lay = Image.fromarray(arr.astype(np.uint8)).resize((W_ // Q, H_ // Q), Image.LANCZOS)
    dl = ImageDraw.Draw(lay)
    # мох и светящиеся грибочки на рогах
    for _ in range(int(10 * size)):
        x, y = rnd.uniform(0.25, 0.75) * lay.width, rnd.uniform(0.25, 0.7) * lay.height
        if lay.getpixel((int(x), int(y)))[3] > 200:
            dl.ellipse([x - 2, y - 1, x + 2, y + 1], fill=(66, 98, 48, 255))
    for _ in range(int(4 * size)):
        x, y = rnd.uniform(0.3, 0.7) * lay.width, rnd.uniform(0.3, 0.6) * lay.height
        if lay.getpixel((int(x), int(y)))[3] > 200:
            dl.ellipse([x - 3, y - 2, x + 3, y], fill=(150, 240, 110, 255))
            dl.line([x, y, x, y + 3], fill=(196, 214, 170, 255), width=2)
    img.alpha_composite(lay, (int(base[0] - lay.width / 2), int(base[1] - lay.height + 4 * size)))


ax, ay = EAR[0], oy + EAR[1]
antler((ax - 10 * S, ay + 4 * S), 1.9, True, 0.6)          # дальний рог — назад и темнее
antler((ax + 2 * S, ay + 2 * S), 2.2, False, 1.0)

img.save(dst)
print(dst, img.size)
