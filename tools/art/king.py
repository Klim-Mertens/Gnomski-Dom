"""Аурелий — король, который забыл, что он король: перекраска спрайта Маришки (тёмно-синяя мантия, седина, золотой обруч).
python3 king.py  → public/assets/gfx/aurelius.png. Корона — отдельная картинка (см. src/gfx/sprites.js)."""
import os
import numpy as np
from PIL import Image

GFX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/assets/gfx')
SWAP = {
    (86, 28, 50): (38, 40, 84), (116, 40, 68): (62, 64, 122), (58, 18, 34): (24, 24, 56), (32, 10, 20): (14, 14, 34),   # мантия
    (126, 126, 122): (196, 194, 190), (166, 166, 160): (232, 230, 224), (90, 90, 88): (140, 138, 140),                    # седина
}
a = np.array(Image.open(os.path.join(GFX, 'marishka.png')).convert('RGBA'))
out = a.copy()
for old, new in SWAP.items():
    out[(a[..., :3] == old).all(-1) & (a[..., 3] > 0), :3] = new
Image.fromarray(out).save(os.path.join(GFX, 'aurelius.png'))
