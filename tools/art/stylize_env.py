"""Стиль B для окружения: проходит по готовым картинкам локаций и доводит их.

  * предметы (деревья, дома, факелы…): тёмный контур по силуэту, внутренние линии
    на сильных перепадах, контровой свет сверху-слева, цветокоррекция;
  * земля и задники катсцен: только цветокоррекция (светлее тени, сочнее цвет).

Скрипт НЕ идемпотентен: перед ним всегда перегенерировать исходники
(python3 forest.py; city.py; fortress.py; cutscene.py; cutscene2.py) — так делает build_env.sh.
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage
from common import OUT

LINE = np.array([14, 12, 18], float)

# (lift — подъём теней, sat — насыщенность, warm — тёплый сдвиг светов, contrast)
GRADE = {
    'forest': dict(lift=10, sat=1.18, warm=8, contrast=1.10),
    'city': dict(lift=14, sat=1.12, warm=10, contrast=1.08),
    'fortress': dict(lift=18, sat=1.05, warm=12, contrast=1.06),
    'cs': dict(lift=8, sat=1.12, warm=6, contrast=1.08),
}

PROPS = {
    'forest': ['tree0', 'tree1', 'tree2', 'tree3', 'tree4', 'bush0', 'bush1', 'bush2', 'fern0', 'fern1', 'rock0', 'rock1'],
    'city': ['castle', 'house0', 'house1', 'house2', 'house3', 'house4', 'house5', 'stall0', 'stall1', 'stall2',
             'lamp', 'well', 'barrel', 'crate'],
    'fortress': ['iso_hi0', 'iso_hi1', 'iso_win0', 'iso_win_r0', 'iso_door0', 'iso_lo0', 'iso_lo1', 'iso_tower0',
                 'torch', 'brazier', 'rubble0', 'rubble1'],
}
GROUNDS = {'forest': ['forest_ground'], 'city': ['city_ground'], 'fortress': ['fortress_floor']}
CS = ['cs_sky', 'cs_mtn_far', 'cs_mtn_near', 'cs_pines_far', 'cs_tower', 'cs_pines_near',
      'cs2_sky', 'cs2_castle', 'cs2_roofs_far', 'cs2_roofs_near', 'cs2_street',
      'cs3_sky', 'cs3_cliffs', 'cs3_fortress']


def grade(rgb, lift, sat, warm, contrast):
    lum = rgb @ [0.3, 0.59, 0.11]
    g = lum[..., None]
    rgb = g + (rgb - g) * sat                                   # насыщенность
    rgb = (rgb - 128) * contrast + 128                          # контраст
    rgb = rgb + lift * (1 - lum / 255)[..., None]               # тени светлее (вариант B — не мрачный)
    t = np.clip((lum - 110) / 145, 0, 1)[..., None]             # тёплые света
    rgb = rgb + t * np.array([warm, warm * 0.45, -warm * 0.4])
    return np.clip(rgb, 0, 255)


def prop(im, gp):
    rgb = im[..., :3].astype(float); a = im[..., 3] > 127
    rgb = grade(rgb, **gp)
    lum = rgb @ [0.3, 0.59, 0.11]
    if a.sum() > 20:
        e = np.hypot(ndimage.sobel(lum, 0), ndimage.sobel(lum, 1)) * a
        inner = a & ndimage.binary_erosion(a)
        thr = np.quantile(e[inner], 0.92) if inner.any() else 1e9
        dark_side = lum <= ndimage.uniform_filter(lum, 3)
        line = inner & (e > thr) & dark_side
        rgb[line] = rgb[line] * 0.45 + LINE * 0.55
        up = np.zeros_like(a); up[1:] = ~a[:-1]; left = np.zeros_like(a); left[:, 1:] = ~a[:, :-1]
        rim = inner & (np.roll(up, 1, 0) | np.roll(left, 1, 1))
        rgb[rim] = np.clip(rgb[rim] * 1.12 + 10, 0, 255)
        edge = a & ~ndimage.binary_erosion(a)
        rgb[edge] = rgb[edge] * 0.25 + LINE * 0.75
    out = im.copy(); out[..., :3] = rgb.astype(np.uint8)
    return out


def flat(im, gp):
    out = im.copy()
    out[..., :3] = grade(im[..., :3].astype(float), **gp).astype(np.uint8)
    return out


def apply(name, fn, gp):
    p = os.path.join(OUT, name + '.png')
    im = np.array(Image.open(p).convert('RGBA'))
    Image.fromarray(fn(im, gp)).save(p, optimize=True)


if __name__ == '__main__':
    for loc, names in PROPS.items():
        for n in names:
            apply(n, prop, GRADE[loc])
    for loc, names in GROUNDS.items():
        for n in names:
            apply(n, flat, GRADE[loc])
    for n in CS:
        apply(n, flat, GRADE['cs'])
    print('env ok')
