"""Эскиз 300x400 -> пиксель-арт 75x100 в стиле B (как у Вальдера): усреднение, палитра,
внутренние контуры, контровой свет и тёмный внешний контур (restyle.py)."""
import sys, os, numpy as np
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from restyle import restyle_cell
from paint import BG

def run(src, dst, k=4, colors=22, grit=0.6, glow=None):
    im = np.asarray(Image.open(src).convert('RGB')).astype(float)
    gl = np.asarray(Image.open(glow)) > 127 if glow else np.zeros(im.shape[:2], bool)
    base = glow[:-9] if glow else None
    ld = lambda suf: (np.asarray(Image.open(base + suf)) > 127) if base and os.path.exists(base + suf) else np.zeros(im.shape[:2], bool)
    mt, sk = ld('_metal.png'), ld('_skin.png')
    a = np.abs(im - np.array(BG)).max(-1) > 3
    H, W = a.shape
    h, w = H // k, W // k
    rgb = im.reshape(h, k, w, k, 3); m = a.reshape(h, k, w, k)
    cnt = m.sum((1, 3))
    col = (rgb * m[..., None]).sum((1, 3)) / np.maximum(cnt, 1)[..., None]
    alpha = cnt >= (k * k) * 0.45
    gsm = gl.reshape(h, k, w, k).mean((1, 3)) > 0.4
    msm = mt.reshape(h, k, w, k).mean((1, 3)) > 0.5
    ssm = sk.reshape(h, k, w, k).mean((1, 3)) > 0.5
    gcol = col.copy()
    # приглушить и чуть затемнить под палитру Вальдера (сталь + бурая кожа)
    g = col.mean(-1, keepdims=True)
    col = g + (col - g) * 0.82
    col = col * 0.9
    col = (col - 110) * 1.18 + 110          # контраст как у Вальдера
    # «грязь» и потёртости: лёгкий шум по яркости
    rng = np.random.default_rng(3)
    col *= (1 + rng.normal(0, 0.05 * grit, (h, w)) * ~ssm)[..., None]
    col = np.clip(col, 0, 255)
    pim = Image.fromarray(col.astype(np.uint8)).quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
    q = np.asarray(pim).astype(float)
    # тёплые цвета (кожа, кожаные ремни, рыжие волосы) чуть насыщаем, чтобы restyle не принял их за сталь
    mx, mn = q.max(-1), q.min(-1); sat = (mx - mn) / np.maximum(mx, 1)
    warm = (q[..., 0] > q[..., 2] + 8) & (sat < 0.3) & (sat > 0.08)
    gq = q.mean(-1, keepdims=True)
    q[warm] = np.clip(gq[warm] + (q[warm] - gq[warm]) * 1.8, 0, 255)
    q = q.astype(np.uint8)
    out = np.zeros((h, w, 4), np.uint8); out[..., :3] = q; out[..., 3] = alpha * 255
    out = restyle_cell(out, 1.0, metal_mask=msm)
    keep = gsm & alpha                         # светящееся (кристаллы, огонь, склянки) не гасим
    out[keep, :3] = np.clip(gcol[keep] * 1.05 + 10, 0, 255).astype(np.uint8)
    # обрезка по силуэту с полями
    ys, xs = np.where(out[..., 3] > 0)
    out = out[ys.min():ys.max() + 1, max(0, xs.min() - 1):xs.max() + 2]
    Image.fromarray(out).save(dst)

if __name__ == '__main__':
    run(sys.argv[1], sys.argv[2])
