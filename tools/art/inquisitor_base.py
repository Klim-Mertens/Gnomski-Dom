"""Инквизитор Счастья: облик на основе картинки Эдрика (src/edrik_real.png).
Белая ряса с золотом, фарфоровая маска с улыбкой до ушей, золотой нимб-солнце. Дальше — тот же риг:
python3 inquisitor_base.py && python3 edrik_anim.py src/inquisitor_real.png /tmp/inq.png && python3 shrink.py /tmp/inq.png /tmp/inq_s.png 1 && python3 pack.py /tmp/inq_s.png ../../public/assets/gfx/inquisitor.png '{...}'"""
import os, math, numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
im = np.asarray(Image.open(os.path.join(HERE, 'src/edrik_real.png')).convert('RGBA')).astype(float)
H, W = im.shape[:2]
r, g, b, al = [im[..., i] for i in range(4)]
lum = (r * 0.5 + g * 0.35 + b * 0.15) / 255
yy, xx = np.mgrid[0:H, 0:W]
flame = (yy < 24) & (xx < 17) & (al > 0)
red = (al > 0) & (r > g * 2.3) & (r > 24) & ~flame          # ткань
out = im.copy()
k = np.clip(lum / 0.30, 0, 1)[..., None] ** 0.75
ramp = np.array([[38, 34, 52], [104, 98, 124], [186, 180, 188], [240, 234, 220], [255, 252, 240]], float)
t = k[..., 0] * (len(ramp) - 1); i0 = np.clip(t.astype(int), 0, len(ramp) - 2); f = (t - i0)[..., None]
out[..., :3] = np.where(red[..., None], ramp[i0] * (1 - f) + ramp[i0 + 1] * f, out[..., :3])
# кожа, пояс, посох -> золото
gold = (al > 0) & ~red & ~flame & (lum > 0.16)
out[..., :3] = np.where(gold[..., None], np.array([255, 196, 84]) * np.clip(lum * 1.9 + 0.15, 0, 1)[..., None], out[..., :3])
CX, CY = 32, 20     # центр лица
def px(x, y, c):
    if 0 <= x < W and 0 <= y < H: out[y, x] = [*c, 255]
# нимб: диск и лучи позади головы
for y in range(H):
    for x in range(W):
        d = math.hypot(x - CX, y - (CY - 1)); a = math.atan2(y - CY + 1, x - CX)
        ray = 13.5 + 6.5 * max(0, 1 - abs(((a + math.pi) / (2 * math.pi) * 14) % 1 - 0.5) * 3.2)   # острые лучи
        if out[y, x, 3] == 0 and y < CY + 8:
            if 11.5 <= d <= 13.5: px(x, y, (255, 214, 110))
            elif 13.5 < d <= ray: px(x, y, (214, 150, 50))
# маска
for y in range(CY - 6, CY + 8):
    for x in range(CX - 5, CX + 6):
        e = ((x - CX) / 5.3) ** 2 + ((y - CY - 0.5) / 7) ** 2
        if e <= 1: px(x, y, (250, 244, 232) if e < 0.7 else (206, 196, 196))
for x, y in [(-3, -1), (-2, -2), (-1, -1), (1, -1), (2, -2), (3, -1)]: px(CX + x, CY + y, (24, 16, 28))     # глаза-дуги: щурятся
for x, y in [(-4, 2), (-3, 3), (-2, 4), (-1, 4), (0, 4), (1, 4), (2, 4), (3, 3), (4, 2)]: px(CX + x, CY + y, (190, 24, 40))   # улыбка
for x in (-2, -1, 0, 1, 2): px(CX + x, CY + 3, (90, 12, 24))
for x, y in [(-3, 1), (3, 1)]: px(CX + x, CY + y, (236, 130, 130))   # румянец
px(CX + 2, CY, (24, 16, 28)); px(CX + 2, CY + 1, (24, 16, 28))        # слеза чёрной краской
Image.fromarray(np.uint8(np.clip(out, 0, 255))).save(os.path.join(HERE, 'src/inquisitor_real.png'))
