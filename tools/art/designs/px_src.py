"""Готовая сгенерированная картинка -> спрайт ~98 px ростом, бережно (без перекраски):
вырезание фона, усреднение, палитра 24 цвета, чистка одиночных пикселей, внешний тёмный контур."""
import sys, numpy as np
from PIL import Image
from scipy import ndimage

def run(src, dst, H=98, colors=24, tol=18):
    im = np.asarray(Image.open(src).convert('RGB')).astype(float)
    bg = np.median(np.concatenate([im[0], im[-1], im[:, 0], im[:, -1]]), axis=0)
    mask = np.abs(im - bg).max(-1) > tol
    mask = ndimage.binary_fill_holes(ndimage.binary_opening(mask))
    lab, n = ndimage.label(mask); sz = ndimage.sum(mask, lab, range(1, n + 1))
    mask = np.isin(lab, 1 + np.where(sz > 20)[0])
    ys, xs = np.where(mask); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    im, mask = im[y0:y1, x0:x1], mask[y0:y1, x0:x1]
    W = max(1, round((x1 - x0) * H / (y1 - y0)))
    pre = np.concatenate([im * mask[..., None], mask[..., None] * 255.0], -1).astype(np.uint8)
    sm = np.asarray(Image.fromarray(pre, 'RGBA').resize((W, H), Image.BOX)).astype(float)
    a = sm[..., 3] > 120
    rgb = sm[..., :3] / np.maximum(sm[..., 3:4] / 255, 1e-3)
    # чуть контраста, без перенасыщения
    g = rgb.mean(-1, keepdims=True); rgb = np.clip(g + (rgb - g) * 1.08, 0, 255)
    rgb = np.clip((rgb - 120) * 1.08 + 122, 0, 255)
    q = np.asarray(Image.fromarray(rgb.astype(np.uint8)).quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB'))
    out = np.zeros((H + 2, W + 2, 4), np.uint8)
    fa = np.zeros((H + 2, W + 2), bool); fa[1:-1, 1:-1] = a
    out[1:-1, 1:-1, :3] = q; out[fa, 3] = 255
    edge = ndimage.binary_dilation(fa) & ~fa
    out[edge, :3] = (14, 12, 18); out[edge, 3] = 255
    # контур внутрь по силуэту, как у Вальдера
    inner = fa & ~ndimage.binary_erosion(fa)
    out[inner, :3] = (out[inner, :3] * 0.45 + np.array([14, 12, 18]) * 0.55).astype(np.uint8)
    Image.fromarray(out).save(dst)

if __name__ == '__main__':
    run(sys.argv[1], sys.argv[2])
