"""Cut-out skeletal rig for pixel sprites with RotSprite-style rotation (crisp, no blur).
Parts are polygons over the base sprite; holes left in parent parts are inpainted with nearest colours."""
import math, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

def scale2x(a):
    """EPX/Scale2x on an RGBA array (keeps pixel-art edges sharp when upscaling)."""
    H, W = a.shape[:2]
    p = np.pad(a, ((1, 1), (1, 1), (0, 0)), mode='edge')
    P = p[1:-1, 1:-1]; A = p[:-2, 1:-1]; B = p[1:-1, 2:]; C = p[1:-1, :-2]; D = p[2:, 1:-1]
    eq = lambda x, y: np.all(x == y, axis=-1)
    o = np.zeros((H * 2, W * 2, a.shape[2]), a.dtype)
    c1 = np.where((eq(C, A) & ~eq(C, D) & ~eq(A, B))[..., None], A, P)
    c2 = np.where((eq(A, B) & ~eq(A, C) & ~eq(B, D))[..., None], B, P)
    c3 = np.where((eq(D, C) & ~eq(D, B) & ~eq(C, A))[..., None], C, P)
    c4 = np.where((eq(B, D) & ~eq(B, A) & ~eq(D, C))[..., None], D, P)
    o[0::2, 0::2] = c1; o[0::2, 1::2] = c2; o[1::2, 0::2] = c3; o[1::2, 1::2] = c4
    return o

def rotsprite(img, angle, pivot):
    """Rotate RGBA PIL image by angle (deg, CCW) about pivot, RotSprite style: 8x scale2x, rotate nearest, sample down."""
    if abs(angle) < 0.5: return img
    a = np.asarray(img)
    for _ in range(3): a = scale2x(a)
    big = Image.fromarray(a)
    big = big.rotate(angle, resample=Image.NEAREST, center=(pivot[0] * 8 + 4, pivot[1] * 8 + 4))
    b = np.asarray(big)
    # sample block centres (mode-like) -> crisp
    small = b[4::8, 4::8]
    return Image.fromarray(small.copy())

def poly_mask(size, pts):
    m = Image.new('L', size, 0); ImageDraw.Draw(m).polygon([tuple(p) for p in pts], fill=255)
    return np.asarray(m) > 0

def inpaint(a, hole):
    """Fill hole pixels (inside the silhouette) with nearest opaque colour, slightly darkened (reads as shadow)."""
    known = (a[..., 3] > 0) & ~hole
    if not known.any(): return a
    idx = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
    out = a.copy()
    fill = a[idx[0], idx[1]]
    out[hole] = fill[hole]
    out[hole, :3] = (out[hole, :3] * 0.8).astype(np.uint8)
    return out

class Rig:
    def __init__(self, base, parts, pad=40):
        """parts: list of dict(name, poly, pivot, parent, z, inpaint_into(optional)). Coordinates in base pixels."""
        b = np.asarray(base.convert('RGBA'))
        H, W = b.shape[:2]
        self.pad = pad
        self.size = (W + 2 * pad, H + 2 * pad)
        full = np.zeros((H + 2 * pad, W + 2 * pad, 4), np.uint8); full[pad:pad + H, pad:pad + W] = b
        taken = np.zeros(full.shape[:2], bool)
        self.parts = {}
        # parts listed most-specific first claim pixels; last part 'body' takes the rest
        for p in parts:
            poly = [(x + pad, y + pad) for x, y in p['poly']] if p.get('poly') else None
            m = poly_mask(self.size, poly) if poly else np.ones(full.shape[:2], bool)
            m &= (full[..., 3] > 0) & ~taken
            taken |= m
            img = np.zeros_like(full); img[m] = full[m]
            self.parts[p['name']] = dict(p, mask=m, img=img, pivot=(p['pivot'][0] + pad, p['pivot'][1] + pad))
        # inpaint holes in parents where children were cut out
        for p in self.parts.values():
            tgt = p.get('fill_into')
            if tgt:
                T = self.parts[tgt]
                hole = p['mask'] & poly_mask(self.size, [(x + pad, y + pad) for x, y in T['fill_poly']]) if T.get('fill_poly') else p['mask']
                a = T['img'].copy(); a[hole, 3] = 255
                T['img'] = inpaint(a, hole)
                T['mask'] = T['mask'] | hole

    def pose(self, angles, offsets=None, extra=None):
        """angles: name->deg (local, relative to parent). offsets: name->(dx,dy) applied at root of that part.
        extra: list of (z, image) layers to composite. Returns RGBA frame."""
        offsets = offsets or {}
        world = {}
        def solve(n):
            if n in world: return world[n]
            p = self.parts[n]
            ang = angles.get(n, 0.0)
            off = offsets.get(n, (0, 0))
            if p.get('parent'):
                pa_ang, pa_fn = solve(p['parent'])
                total = pa_ang + ang
                fn = lambda pt, pa_fn=pa_fn, piv=p['pivot'], ang=ang, off=off: pa_fn(rot_pt(pt, piv, ang, off))
            else:
                total = ang
                fn = lambda pt, piv=p['pivot'], ang=ang, off=off: rot_pt(pt, piv, ang, off)
            world[n] = (total, fn)
            return world[n]
        layers = []
        for n, p in self.parts.items():
            total, fn = solve(n)
            # rotate part about its own pivot by its world angle, then translate pivot to its world position
            img = rotsprite(Image.fromarray(p['img']), total, p['pivot'])
            wp = fn(p['pivot'])
            dx, dy = round(wp[0] - p['pivot'][0]), round(wp[1] - p['pivot'][1])
            layers.append((p['z'], img, dx, dy))
        for z, im in (extra or []): layers.append((z, im, 0, 0))
        frame = Image.new('RGBA', self.size)
        for z, img, dx, dy in sorted(layers, key=lambda t: t[0]):
            tmp = Image.new('RGBA', self.size); tmp.paste(img, (dx, dy), img); frame.alpha_composite(tmp)
        return frame

def rot_pt(pt, piv, ang, off):
    """Rotate pt around piv by ang degrees CCW (image coords: y down), then add offset."""
    r = math.radians(-ang)
    x, y = pt[0] - piv[0], pt[1] - piv[1]
    return (piv[0] + x * math.cos(r) - y * math.sin(r) + off[0], piv[1] + x * math.sin(r) + y * math.cos(r) + off[1])

def outline(frame, col=(14, 12, 18)):
    a = np.asarray(frame).copy(); m = a[..., 3] > 0
    e = ndimage.binary_dilation(m) & ~m
    a[e, :3] = col; a[e, 3] = 255
    return Image.fromarray(a)
