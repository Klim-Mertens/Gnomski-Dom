"""Мини-«кисть» для эскизов героев: залитые формы со светом сверху-слева, фактурой материала
и бликами. Рисуем в 4x (300x400), потом pixelize2.py превращает в пиксель-арт ~98 px ростом."""
import numpy as np
from PIL import Image, ImageDraw

W, H = 300, 400
BG = (236, 236, 236)
rng = np.random.default_rng(7)
NOISE = rng.normal(0, 1, (H, W))
from scipy import ndimage
NOISE_S = ndimage.gaussian_filter(NOISE, 1.6) * 7
NOISE_L = ndimage.gaussian_filter(rng.normal(0, 1, (H, W)), 5) * 14
STREAK = ndimage.gaussian_filter(rng.normal(0, 1, (H, W)), (8, 1.2)) * 12   # вертикальные складки ткани

MAT = {  # фактура, контраст света, блеск
    'steel': dict(tex=0.25, light=0.55, spec=0.9),
    'dsteel': dict(tex=0.25, light=0.5, spec=0.6),
    'leather': dict(tex=0.6, light=0.4, spec=0.25),
    'cloth': dict(tex=0.5, light=0.38, spec=0.0, streak=1),
    'fur': dict(tex=1.6, light=0.35, spec=0.0),
    'skin': dict(tex=0.15, light=0.42, spec=0.15),
    'hair': dict(tex=0.8, light=0.45, spec=0.35, streak=1.5),
    'wood': dict(tex=0.7, light=0.4, spec=0.1, streak=1),
    'bone': dict(tex=0.4, light=0.45, spec=0.3),
    'gold': dict(tex=0.2, light=0.55, spec=0.8),
    'glow': dict(tex=0.0, light=0.0, spec=0.0, glow=1),
}


class Canvas:
    def __init__(self):
        self.rgb = np.zeros((H, W, 3), float); self.rgb[:] = BG
        self.a = np.zeros((H, W), bool)
        self.glow = np.zeros((H, W), bool)
        self.metal = np.zeros((H, W), bool)
        self.skin = np.zeros((H, W), bool)

    def _mask(self, kind, pts, width=0):
        m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
        if kind == 'poly': d.polygon(pts, fill=255)
        elif kind == 'ellipse': d.ellipse(pts, fill=255)
        elif kind == 'line': d.line(pts, fill=255, width=width, joint='curve')
        return np.asarray(m) > 127

    def fill(self, mask, color, mat='cloth', light_dir=(-0.6, -0.8), shade=1.0):
        if not mask.any(): return
        M = MAT[mat]; col = np.array(color, float)
        ys, xs = np.where(mask)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        yy, xx = np.mgrid[0:H, 0:W]
        u = (xx - x0) / max(1, x1 - x0) - 0.5; v = (yy - y0) / max(1, y1 - y0) - 0.5
        # «цилиндр»: светлее у левого-верхнего края, темнее у правого-нижнего + форма через расстояние до края
        dist = ndimage.distance_transform_edt(mask)
        rim = np.clip(dist / 6, 0, 1)
        lam = -(u * light_dir[1] * 1.3 + v * light_dir[0] * 0.8)
        k = 1 + M['light'] * shade * lam
        k = k * (0.72 + 0.28 * rim)
        tex = NOISE_S * M['tex'] + NOISE_L * M['tex'] * 0.4 + STREAK * M.get('streak', 0)
        out = col[None, None, :] * k[..., None] + tex[..., None]
        if M['spec']:
            sp = np.clip((lam - 0.25) * 3, 0, 1) * (rim > 0.3) * M['spec']
            out += sp[..., None] * 70
        self.metal = (self.metal & ~mask) | (mask if mat in ('steel', 'dsteel', 'gold') else False)
        self.skin = (self.skin & ~mask) | (mask if mat == 'skin' else False)
        if M.get('glow'):
            out = col[None, None, :] * (0.85 + 0.35 * rim[..., None])
            self.glow |= mask
        else:
            self.glow &= ~mask
        self.rgb[mask] = np.clip(out[mask], 0, 255)
        self.a |= mask

    def poly(self, pts, color, mat='cloth', **kw): self.fill(self._mask('poly', pts), color, mat, **kw)
    def ellipse(self, box, color, mat='cloth', **kw): self.fill(self._mask('ellipse', box), color, mat, **kw)
    def line(self, pts, w, color, mat='wood', **kw): self.fill(self._mask('line', pts, w), color, mat, **kw)

    def detail(self, pts, color, w=2, clip=True):
        """Тонкая деталь без света (швы, ремешки, глаза). Рисуется только поверх уже нарисованного."""
        m = self._mask('line', pts, w)
        if clip: m &= self.a
        self.rgb[m] = color
        self.metal &= ~m

    def dot(self, x, y, r, color):
        m = self._mask('ellipse', [x - r, y - r, x + r, y + r]); self.rgb[m] = color; self.a |= m

    def image(self, stretch=1.16):
        im = Image.fromarray(self.rgb.astype(np.uint8)).resize((round(W * stretch), H), Image.LANCZOS)
        return im.crop(((im.width - W) // 2, 0, (im.width - W) // 2 + W, H))

    def mask_image(self, m, stretch=1.16):
        im = Image.fromarray((m * 255).astype(np.uint8)).resize((round(W * stretch), H), Image.NEAREST)
        return im.crop(((im.width - W) // 2, 0, (im.width - W) // 2 + W, H))

    def glow_image(self, stretch=1.16):
        return self.mask_image(self.glow, stretch)

    def save_masks(self, base):
        self.glow_image().save(base + '_glow.png')
        self.mask_image(self.metal).save(base + '_metal.png')
        self.mask_image(self.skin).save(base + '_skin.png')
