"""После px_src.py: возвращает Лосю светящуюся Гниль (глаз, шрамы, грибы), которую съела палитра.
python3 tools/art/moose_glow.py src/moose_gen.png src/moose_real.png"""
import sys
import numpy as np
from PIL import Image

gen = np.asarray(Image.open(sys.argv[1]).convert('RGBA')).astype(float)
real = Image.open(sys.argv[2]).convert('RGBA')
R = np.asarray(real).copy()
al = gen[..., 3] > 0
ys, xs = np.where(al)
y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
r, g, b = gen[..., 0], gen[..., 1], gen[..., 2]
glow = (al & (g > r + 45) & (g > 150)).astype(float)[y0:y1, x0:x1]
h, w = R.shape[0] - 2, R.shape[1] - 2           # px_src добавляет рамку 1 px под контур
m = np.asarray(Image.fromarray((glow * 255).astype(np.uint8)).resize((w, h), Image.BOX)).astype(float) / 255
mask = np.zeros(R.shape[:2]); mask[1:-1, 1:-1] = m
on = (mask > 0.18) & (R[..., 3] > 0)
R[on, :3] = np.where((mask[on] > 0.45)[:, None], [180, 255, 140], [110, 200, 86])
Image.fromarray(R).save(sys.argv[2])
print('glow px:', int(on.sum()))
