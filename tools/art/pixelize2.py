"""Readable pixelization: local contrast boost, lifted values, k-means with luminance ramps,
internal dark outlines along strong edges, rim highlight on top-left edges, cleanup."""
import sys, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

def kmeans(X, k, it=25, seed=1):
    rng = np.random.default_rng(seed)
    C = X[rng.choice(len(X), k, replace=False)]
    for _ in range(it):
        L = ((X[:, None] - C[None])**2).sum(-1).argmin(1)
        for c in range(k):
            if (L == c).any(): C[c] = X[L == c].mean(0)
    return C, L

def run(src, dst, H, k=10, tol=14, edge_q=0.80):
    im = np.asarray(Image.open(src).convert('RGB')).astype(float)
    bg = np.median(np.concatenate([im[0], im[-1], im[:, 0], im[:, -1]]), axis=0)
    mask = np.abs(im - bg).max(-1) > tol
    mask = ndimage.binary_fill_holes(ndimage.binary_opening(mask))
    lab, n = ndimage.label(mask); sz = ndimage.sum(mask, lab, range(1, n + 1))
    mask = np.isin(lab, 1 + np.where(sz > 30)[0])
    ys, xs = np.where(mask); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    im, mask = im[y0:y1, x0:x1], mask[y0:y1, x0:x1]
    # 1) value lift + local contrast (subtract blurred luminance)
    lum = im.mean(-1)
    blur = ndimage.gaussian_filter(lum, 6)
    detail = lum - blur
    lum2 = np.clip(40 + lum * 0.95 + detail * 1.4, 0, 255)
    im = im * (lum2 / np.maximum(lum, 1))[..., None]
    g = im.mean(-1, keepdims=True); im = np.clip(g + (im - g) * 1.6, 0, 255)
    # 2) edges at source res
    e = np.hypot(ndimage.sobel(lum, 0), ndimage.sobel(lum, 1))
    W = max(1, round((x1 - x0) * H / (y1 - y0)))
    small = np.asarray(Image.fromarray(im.astype(np.uint8)).resize((W, H), Image.LANCZOS)).astype(float)
    a = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).resize((W, H), Image.BOX)) > 110
    es = np.asarray(Image.fromarray((e / e.max() * 255).astype(np.uint8)).resize((W, H), Image.BOX)).astype(float)
    ls = np.asarray(Image.fromarray(lum.astype(np.uint8)).resize((W, H), Image.BOX)).astype(float)
    # 3) quantize
    C, L = kmeans(small[a], k)
    out = np.zeros_like(small); out[a] = C[L]
    labm = np.full((H, W), -1); labm[a] = L
    for _ in range(2):  # remove lone pixels
        for j in range(1, H - 1):
            for i in range(1, W - 1):
                if labm[j, i] < 0: continue
                nb = labm[j-1:j+2, i-1:i+2].ravel(); nb = nb[nb >= 0]
                if (nb == labm[j, i]).sum() <= 1:
                    v, c = np.unique(nb[nb != labm[j, i]], return_counts=True)
                    if len(v): labm[j, i] = v[c.argmax()]
    out[a] = C[labm[a]]
    # keep red accents (eyes, blood): saturated red pixels survive quantization
    r, g2, b = small[..., 0], small[..., 1], small[..., 2]
    red = a & (r > g2 * 1.5) & (r > b * 1.3) & (r > 70)
    out[red] = np.clip(np.stack([r[red] * 1.4 + 30, g2[red] * 0.5, b[red] * 0.5], -1), 0, 255)
    # 4) internal outlines: strong edge pixels on the DARK side of the edge
    thr = np.quantile(es[a], edge_q)
    dark_side = ls <= ndimage.uniform_filter(ls, 3)
    line = a & (es > thr) & dark_side & ~red
    outline = np.array([18, 14, 22], float)
    out[line] = out[line] * 0.25 + outline * 0.75
    # 5) rim light: opaque pixels whose up or left neighbour is transparent get brightened
    up = np.zeros_like(a); up[1:] = ~a[:-1]; left = np.zeros_like(a); left[:, 1:] = ~a[:, :-1]
    rim = a & (up | left) & ~line & ~red
    out[rim] = np.clip(out[rim] * 1.2 + 12, 0, 255)
    # 6) outer outline
    rgba = np.zeros((H + 2, W + 2, 4), np.uint8)
    fa = np.zeros((H + 2, W + 2), bool); fa[1:-1, 1:-1] = a
    full = np.zeros((H + 2, W + 2, 3)); full[1:-1, 1:-1] = out
    edge = ndimage.binary_dilation(fa) & ~fa
    rgba[fa, :3] = full[fa]; rgba[fa, 3] = 255
    rgba[edge, :3] = (14, 12, 18); rgba[edge, 3] = 255
    Image.fromarray(rgba).save(dst); print(dst, W + 2, H + 2)

if __name__ == '__main__':
    run(sys.argv[1], sys.argv[2], int(sys.argv[3]), k=int(sys.argv[4]), edge_q=float(sys.argv[5]))
