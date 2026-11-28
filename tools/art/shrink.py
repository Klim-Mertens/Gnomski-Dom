"""Пиксель-арт уменьшение листа спрайтов: box-усреднение + возврат к палитре оригинала + контур по краю."""
import sys, json
import numpy as np
from PIL import Image
from scipy import ndimage
src, dst, k = sys.argv[1], sys.argv[2], float(sys.argv[3])
M = json.load(open(src.replace('.png', '.json')))
cw, ch = M['cell']; S = np.array(Image.open(src).convert('RGBA')).astype(np.float32)
H, W = S.shape[:2]; nr, nc = H // ch, W // cw
ncw, nch = round(cw * k), round(ch * k)
# палитра оригинала (непрозрачные цвета)
op = S[..., 3] > 128
pal = np.unique(S[op][:, :3].astype(np.uint8), axis=0).astype(np.float32)
OUT = np.zeros((nr * nch, nc * ncw, 4), np.uint8)
def to_pal(rgb):
    d = ((rgb[:, None, :] - pal[None]) ** 2).sum(-1); return pal[d.argmin(1)]
outline = np.array([16, 12, 18], np.float32)
for r in range(nr):
    for c in range(nc):
        cell = S[r*ch:(r+1)*ch, c*cw:(c+1)*cw]
        a = cell[..., 3:4] / 255
        pre = np.concatenate([cell[..., :3] * a, a], -1)
        im = Image.fromarray(np.uint8(np.clip(pre * [1, 1, 1, 255], 0, 255)))
        sm = np.array(im.resize((ncw, nch), Image.BOX)).astype(np.float32)
        al = sm[..., 3] / 255; m = al > 0.45
        rgb = np.where(al[..., None] > 0, sm[..., :3] / np.maximum(al[..., None], 1e-3), 0)
        res = np.zeros((nch, ncw, 4), np.float32)
        if m.any():
            res[m, :3] = to_pal(rgb[m]); res[m, 3] = 255
            edge = m & ~ndimage.binary_erosion(m)
            res[edge, :3] = outline
        OUT[r*nch:(r+1)*nch, c*ncw:(c+1)*ncw] = res
Image.fromarray(OUT).save(dst)
M2 = dict(M, cell=[ncw, nch], feet=round(M['feet'] * k))
json.dump(M2, open(dst.replace('.png', '.json'), 'w'))
print(M2)
