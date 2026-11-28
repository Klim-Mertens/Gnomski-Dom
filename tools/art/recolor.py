"""Recolor a pixelized sprite into style variants by material masks + luminance ramps."""
import sys, colorsys, numpy as np
from PIL import Image

def hexs(s): return np.array([[int(h[i:i+2], 16) for i in (0, 2, 4)] for h in s.split()], float)

# ramps dark -> light
RAMPS = {
 'toon': {
   'metal': hexs('1a2238 2c3d66 4a6aa0 7fa6d6 d8ecff'),
   'cloth': hexs('4a0c18 9a1a28 e03a3a ff8060'),
   'rag': hexs('1e2a30 3a5058 668088 a0bcc0 e0f0e8'),
   'red':   hexs('7a0010 e01020 ff5040 ffd060'),
   'warm':  hexs('3a2010 7a4a20 c08040 f0c070'),
   'n': 5, 'outline': (20, 16, 40)},
 'real': {
   'metal': hexs('121418 1e2228 2c323a 3c444e 505a64 66717c 808a94 9ea8b0 c2c8cc e6eaec'),
   'cloth': hexs('1e1410 2e1e16 42291c 573622 6e4630 8a5a3e'),
   'red':   hexs('3a0808 6a1010 9a1a14 c8301e e86040'),
   'warm':  hexs('2a1c12 44301e 604428 7e5c38 a07a50'),
   'rag': hexs('16161a 24242a 34343a 46454a 5a5856 706c66 8a857c a8a296'),
   'n': 10, 'outline': (16, 14, 14)},
 'mine': {
   'metal': hexs('1c1830 2e2a4a 4a4668 6e6c88 9c98a8 d0c8b8 fff0c8'),
   'cloth': hexs('1e1040 3a2070 6038a8 9060e0 c8a0ff'),
   'rag': hexs('1a1c24 2e3440 4c5a5c 76887a a8b890 e0e8c0'),
   'red':   hexs('6a0a10 c01818 ff4020 ffc040'),
   'warm':  hexs('2a1a14 5a3a20 9a6a30 e0b050 fff0a0'),
   'n': 7, 'outline': (18, 12, 28)},
}

def recolor(src, dst, style, hero=True):
    im = np.asarray(Image.open(src).convert('RGBA')).astype(float)
    rgb, a = im[..., :3], im[..., 3] > 0
    R = RAMPS[style]
    hsv = np.array([colorsys.rgb_to_hsv(*(p / 255)) for p in rgb.reshape(-1, 3)]).reshape(rgb.shape)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    outline = a & (v < 0.10)
    red = a & ~outline & ((h < 0.05) | (h > 0.95)) & (s > 0.45)
    purple = a & ~outline & (h > 0.68) & (h < 0.92) & (s > 0.18)
    metal = a & ~outline & ~red & ~purple
    out = rgb.copy()
    # normalize luminance within each material to use full ramp
    def apply(mask, ramp, gamma=1.0, lift=0.0):
        if not mask.any(): return
        lv = v[mask]
        lo, hi = np.quantile(lv, 0.03), np.quantile(lv, 0.97)
        t = np.clip((lv - lo) / max(hi - lo, 1e-3), 0, 1) ** gamma
        t = np.clip(t + lift, 0, 1)
        idx = np.minimum((t * len(ramp)).astype(int), len(ramp) - 1)
        out[mask] = ramp[idx]
    if hero:
        apply(metal, R['metal'], 0.8, 0.08)
        apply(purple, R['cloth'], 0.9, 0.05)
    else:  # hollow: rags warm/ash, bones lighter
        apply(metal, R['rag'], 0.8, 0.05)
        apply(purple, R['rag'], 0.9)
    apply(red, R['red'], 0.8)
    out[outline] = R['outline']
    res = np.dstack([out, im[..., 3]]).astype(np.uint8)
    Image.fromarray(res).save(dst)

if __name__ == '__main__':
    recolor(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] == 'hero')
