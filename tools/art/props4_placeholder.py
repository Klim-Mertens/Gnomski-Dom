"""Временные заглушки предметов главы IV (пока нет сгенерированной графики). Потом заменяются на props4.py."""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
OUT = '../../public/assets/gfx/'
OL = (14, 12, 18, 255)

def finish(im):
    a = np.asarray(im).copy(); m = a[..., 3] > 0
    e = ndimage.binary_dilation(m) & ~m; a[e] = OL
    return Image.fromarray(a)

def canvas(w, h): im = Image.new('RGBA', (w, h)); return im, ImageDraw.Draw(im)

def save(name, im): finish(im).save(OUT + name + '.png')

im, d = canvas(16, 10); [d.line([(1, 7 - k), (14, 3 + k)], fill=c, width=1) for k, c in enumerate([(120, 84, 48, 255), (140, 100, 60, 255), (100, 70, 40, 255)])]; save('mat_stick', im)
im, d = canvas(20, 10); d.rectangle([2, 2, 17, 7], fill=(110, 78, 46, 255)); d.line([(2, 3), (17, 3)], fill=(140, 104, 64, 255)); d.ellipse([15, 2, 19, 7], fill=(170, 140, 96, 255)); d.point((17, 4), fill=(120, 90, 60, 255)); d.line([(4, 7), (10, 7)], fill=(70, 100, 50, 255)); save('mat_log', im)
im, d = canvas(12, 9); d.ellipse([1, 1, 10, 8], fill=(120, 120, 124, 255)); d.ellipse([3, 2, 7, 5], fill=(150, 150, 156, 255)); save('mat_stone', im)
im, d = canvas(14, 11); d.pieslice([1, 1, 12, 16], 180, 360, fill=(120, 80, 50, 255)); d.line([(2, 8), (11, 8)], fill=(90, 60, 40, 255)); d.point([(5, 4), (8, 3)], fill=(170, 120, 70, 255)); save('mat_iron', im)
im, d = canvas(9, 12); d.ellipse([1, 1, 7, 10], fill=(110, 72, 40, 255)); [d.line([(2, y), (6, y)], fill=(80, 50, 28, 255)) for y in (3, 5, 7, 9)]; save('mat_cone', im)
im, d = canvas(12, 12); d.rectangle([5, 6, 7, 11], fill=(220, 210, 190, 255)); d.pieslice([1, 1, 11, 11], 180, 360, fill=(150, 90, 50, 255)); d.point([(4, 3), (7, 4)], fill=(200, 160, 120, 255)); save('mat_shroom', im)
im, d = canvas(20, 12); d.ellipse([1, 3, 18, 11], fill=(90, 64, 40, 255)); d.ellipse([3, 2, 16, 8], fill=(170, 136, 90, 255)); d.ellipse([6, 3, 13, 7], outline=(130, 100, 64, 255)); save('stump', im)
im, d = canvas(30, 22); d.ellipse([2, 8, 27, 21], fill=(88, 56, 26, 255)); d.ellipse([6, 4, 23, 15], fill=(104, 68, 32, 255)); d.ellipse([10, 1, 19, 9], fill=(120, 80, 38, 255)); d.point([(9, 10), (15, 6), (20, 13)], fill=(150, 104, 54, 255)); save('pile', im)
im, d = canvas(16, 18); d.rectangle([6, 9, 9, 17], fill=(240, 230, 190, 255)); d.pieslice([1, 1, 15, 17], 180, 360, fill=(240, 210, 110, 255)); d.point([(5, 4), (9, 3), (11, 6)], fill=(255, 250, 200, 255)); save('truffle', im)
im, d = canvas(36, 16); d.line([(0, 8), (35, 8)], fill=(110, 80, 50, 255), width=1); [d.ellipse([x, 3, x + 9, 13], fill=(150, 96, 56, 255)) for x in (8, 19)]; save('food_shroom', im)
im, d = canvas(36, 16); d.line([(0, 8), (35, 8)], fill=(110, 80, 50, 255)); d.ellipse([10, 2, 28, 14], fill=(200, 120, 90, 255)); d.rectangle([5, 7, 11, 9], fill=(230, 220, 200, 255)); save('food_hare', im)
im, d = canvas(36, 16); d.line([(0, 8), (35, 8)], fill=(110, 80, 50, 255)); d.rounded_rectangle([9, 2, 27, 14], 5, fill=(220, 180, 120, 255)); [d.line([(x, 4), (x + 2, 12)], fill=(190, 150, 96, 255)) for x in (13, 18, 23)]; save('food_bread', im)
# поляна, хижина, обломки — крупно
im, d = canvas(90, 40)
for x, y in ((10, 30), (80, 30), (20, 12), (70, 12)): d.rectangle([x, y - 10, x + 2, y], fill=(110, 80, 50, 255))
d.ellipse([30, 20, 60, 36], fill=(80, 70, 50, 120)); save('hut_site', im)
im, d = canvas(96, 80)
d.polygon([(10, 76), (86, 72), (84, 34), (12, 38)], fill=(110, 78, 46, 255))
for y in range(40, 76, 6): d.line([(12, y), (84, y - 3)], fill=(84, 58, 34, 255))
d.polygon([(4, 42), (50, 6), (92, 36)], fill=(70, 96, 50, 255)); d.polygon([(20, 34), (50, 12), (78, 32)], fill=(86, 112, 60, 255))
d.ellipse([40, 22, 50, 30], fill=(40, 30, 24, 255)); d.rectangle([40, 52, 54, 74], fill=(40, 28, 20, 255))
d.pieslice([60, 0, 74, 14], 180, 360, fill=(130, 90, 60, 255)); save('hut', im)
im, d = canvas(100, 44)
for k in range(14):
    x = 6 + k * 6; d.line([(x, 40 - (k % 3) * 4), (x + 14, 22 + (k % 4) * 4)], fill=(100 + k * 3, 72, 44, 255), width=2)
d.polygon([(10, 40), (40, 18), (70, 30), (92, 40)], outline=(70, 96, 50, 255)); d.ellipse([60, 26, 72, 36], fill=(130, 90, 60, 255)); save('hut_ruin', im)
print('ok')
