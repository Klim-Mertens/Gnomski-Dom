"""Доводка старых «плоских» спрайтов до стиля «Ржавая сталь» (вариант B).

Что делает с каждым кадром:
  1) объём: псевдо-нормаль из формы каждой цветовой области, свет сверху-слева;
  2) материалы: сталь холоднее и с бликами, кожа/дерево теплее, красное ярче;
  3) внутренние контуры на тёмной стороне границ между частями (чтобы не было «массы»);
  4) контровой свет по верхнему-левому краю и тёмный внешний контур.

Запуск:  python3 restyle.py <вход.png> <выход.png> [cell_w cell_h]
Без cell_w/cell_h картинка обрабатывается целиком (деревья, дома, мебель).
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

OUT_LINE = np.array([14, 12, 18], float)
LIGHT = np.array([-0.6, -0.8])          # направление света (y, x): сверху-слева


def hsv(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1)
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    d = np.maximum(mx - mn, 1e-3)
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, s, mx


def restyle_cell(px, strength=1.0, outline=True):
    rgb = px[..., :3].astype(float); a = px[..., 3] > 127
    if not a.any():
        return px
    H, W = a.shape
    lum = rgb @ [0.3, 0.59, 0.11]
    # --- цветовые области (старые спрайты плоские: один цвет = одна деталь)
    key = (rgb[..., 0] // 12) * 10000 + (rgb[..., 1] // 12) * 100 + rgb[..., 2] // 12
    key[~a] = -1
    # высота: расстояние до края своей области (ограничено), сглаженное
    height = np.zeros((H, W))
    for k in np.unique(key[a]):
        m = key == k
        height += np.minimum(ndimage.distance_transform_edt(m), 3) * m
    height += np.minimum(ndimage.distance_transform_edt(a), 6) * 0.5
    height = ndimage.gaussian_filter(height, 0.8)
    gy, gx = np.gradient(height)
    nrm = np.hypot(gy, gx) + 1e-3
    lam = -(gy * LIGHT[0] + gx * LIGHT[1]) / nrm * np.minimum(nrm, 1)   # -1..1
    lam = np.clip(lam, -1, 1)
    # --- материалы
    h, s, v = hsv(rgb)
    metal = a & (s < 0.22) & (lum > 55)
    warm = a & ~metal & (h > 10) & (h < 50) & (s > 0.2)           # кожа, дерево, ткань
    red = a & ((h < 12) | (h > 340)) & (s > 0.45) & (v > 80)
    out = rgb.copy()
    k = 0.28 * strength
    out *= (1 + k * lam)[..., None]
    # сталь: холоднее, контрастнее, блики на освещённых краях
    if metal.any():
        g = out[metal].mean(-1, keepdims=True)
        out[metal] = g + (out[metal] - g) * 0.6 + np.array([-6, 0, 10])
        spec = metal & (lam > 0.35)
        out[spec] = out[spec] * 1.22 + 28
    out[warm] = out[warm] * [1.06, 1.0, 0.9]
    out[red] = np.clip(out[red] * [1.25, 0.8, 0.8], 0, 255)
    # общая насыщенность и подъём теней (вариант B — не мрачный)
    g = out.mean(-1, keepdims=True); out = g + (out - g) * 1.15
    out = out * 0.94 + 10
    # --- внутренние контуры: граница областей с заметным перепадом яркости, тёмная сторона
    line = np.zeros_like(a)
    for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        nk = np.roll(key, (-dy, -dx), (0, 1)); nl = np.roll(lum, (-dy, -dx), (0, 1))
        line |= a & (nk >= 0) & (nk != key) & (lum + 18 < nl)
    line &= ~red
    out[line] = out[line] * 0.35 + OUT_LINE * 0.65
    # --- контровой свет сверху-слева
    up = np.zeros_like(a); up[1:] = ~a[:-1]; left = np.zeros_like(a); left[:, 1:] = ~a[:, :-1]
    edge_in = a & ~ndimage.binary_erosion(a)
    rim = a & ndimage.binary_erosion(a) & (np.roll(up, 1, 0) | np.roll(left, 1, 1)) & ~line
    out[rim] = out[rim] * 1.15 + 10
    res = px.copy()
    res[..., :3] = np.clip(out, 0, 255).astype(np.uint8)
    if outline:   # тёмный внешний контур по краю силуэта (внутрь, размер не растёт)
        res[edge_in, :3] = OUT_LINE.astype(np.uint8)
    return res


def run(src, dst, cw=None, ch=None, strength=1.0):
    im = np.array(Image.open(src).convert('RGBA'))
    if cw is None:
        out = restyle_cell(im, strength)
    else:
        out = im.copy()
        for y in range(0, im.shape[0], ch):
            for x in range(0, im.shape[1], cw):
                out[y:y + ch, x:x + cw] = restyle_cell(im[y:y + ch, x:x + cw], strength)
    Image.fromarray(out).save(dst)


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) >= 4:
        run(a[0], a[1], int(a[2]), int(a[3]))
    else:
        run(a[0], a[1])
