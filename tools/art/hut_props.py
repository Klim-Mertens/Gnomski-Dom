"""Хижина из брёвен (hut), площадка под неё (hut_site) и обломки (hut_ruin).

Рисуется попиксельно с затенением и шумом, в духе остальных пропсов леса.
Запуск: python3 tools/art/hut_props.py  -> public/assets/gfx/hut*.png
"""
import math
import random
from PIL import Image

OUT = 'public/assets/gfx/'
OUTLINE = (24, 16, 12, 255)


def put(im, x, y, c):
    if 0 <= x < im.width and 0 <= y < im.height:
        im.putpixel((x, y), c)


def shade(c, k):
    return tuple(max(0, min(255, int(v * k))) for v in c[:3]) + (255,)


def jitter(c, rnd, a=10):
    d = rnd.randint(-a, a)
    return tuple(max(0, min(255, v + d)) for v in c[:3]) + (255,)


def outline(im):
    """Тёмный контур по внешнему краю непрозрачных пикселей."""
    src = im.copy()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            if src.getpixel((x, y))[3]:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and src.getpixel((nx, ny))[3] > 200:
                    im.putpixel((x, y), OUTLINE)
                    break


LOG = (122, 84, 52)
LOG_END = (176, 138, 92)


def log_row(im, x0, x1, y, r, rnd, burnt=1.0):
    """Горизонтальное бревно высотой 2r+1: светлый верх, тёмный низ, трещинки коры."""
    for x in range(x0, x1 + 1):
        for dy in range(-r, r + 1):
            k = 1.18 - 0.5 * (dy + r) / (2 * r)          # объём
            c = jitter(shade(LOG, k * burnt), rnd, 7)
            if rnd.random() < 0.06:
                c = shade(c, 0.7)                        # сучки/трещины
            put(im, x, y + dy, c)
        if rnd.random() < 0.12:                          # длинная трещина коры
            put(im, x, y + rnd.randint(-r + 1, r - 1), shade(LOG, 0.55))
    put_line_dark = shade(LOG, 0.45)
    for x in range(x0, x1 + 1):
        put(im, x, y + r, put_line_dark)                 # щель между брёвнами


def log_end(im, cx, cy, r, rnd):
    """Торец бревна с годичными кольцами."""
    for y in range(-r, r + 1):
        for x in range(-r, r + 1):
            d = math.hypot(x, y)
            if d <= r + 0.3:
                if d > r - 0.8:
                    c = shade(LOG, 0.65)                 # кора по краю
                elif d < 0.8:
                    c = shade(LOG_END, 0.7)              # сердцевина
                elif x + y < 0:
                    c = shade(LOG_END, 1.08)             # блик сверху-слева
                else:
                    c = shade(LOG_END, 0.9)
                put(im, cx + x, cy + y, jitter(c, rnd, 5))


def roof(im, cx, top, bot, half_bot, rnd, moss=0.25, holes=None):
    """Скат из коры и лапника: полосы досок, мох, тень под свесом."""
    BARK = (78, 62, 48)
    MOSS = (74, 98, 52)
    for y in range(top, bot + 1):
        t = (y - top) / max(1, bot - top)
        half = int(2 + t * half_bot)
        for x in range(cx - half, cx + half + 1):
            if holes and holes(x, y):
                continue
            plank = ((x - cx) // 5) % 2
            k = 1.1 - 0.35 * t + (0.06 if plank else -0.04)
            if x > cx:
                k *= 0.82                                # правый скат в тени
            c = jitter(shade(BARK, k), rnd, 8)
            if (y - top) % 6 == 5:
                c = shade(c, 0.7)                        # нахлёст рядов
            if rnd.random() < moss * (1 - t * 0.5):
                c = jitter(shade(MOSS, k), rnd, 10)
            put(im, x, y, c)
    for x in range(cx - half_bot - 2, cx + half_bot + 3):   # толстая кромка свеса
        put(im, x, bot + 1, shade(BARK, 0.55))


def stones(im, pts, rnd):
    for (x, y, r) in pts:
        for dy in range(-r, r + 1):
            for dx in range(-r - 1, r + 2):
                if (dx / (r + 1.2)) ** 2 + (dy / (r + 0.2)) ** 2 <= 1:
                    k = 1.15 - 0.4 * (dy + r) / (2 * r + 1)
                    put(im, x + dx, y + dy, jitter(shade((120, 118, 112), k), rnd, 8))


def hut():
    rnd = random.Random(7)
    W, H = 104, 92
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    cx = W // 2
    wall_top, wall_bot = 44, 84
    x0, x1 = 14, W - 15
    # стены: брёвна снизу вверх
    y = wall_bot - 3
    while y > wall_top:
        log_row(im, x0, x1, y, 3, rnd)
        y -= 7
    # фронтон (треугольник из брёвен под крышей)
    for gy in range(24, wall_top + 2):
        half = int((gy - 22) * 1.15)
        for gx in range(cx - half, cx + half + 1):
            put(im, gx, gy, jitter(shade(LOG, 0.8 - 0.1 * ((gy // 7) % 2)), rnd, 6))
    # торцы брёвен на углах
    y = wall_bot - 3
    while y > wall_top:
        log_end(im, x0 - 1, y, 3, rnd)
        log_end(im, x1 + 1, y, 3, rnd)
        y -= 7
    # дверь из досок + косяк
    dx0, dx1, dy0 = cx - 9, cx + 7, 58
    for yy in range(dy0, wall_bot + 1):
        for xx in range(dx0, dx1 + 1):
            board = (xx - dx0) // 4
            c = jitter(shade((92, 64, 40), 0.85 + 0.08 * (board % 2)), rnd, 6)
            if (xx - dx0) % 4 == 0:
                c = shade(c, 0.6)
            put(im, xx, yy, c)
    for yy in range(dy0 - 1, wall_bot + 1):
        put(im, dx0 - 1, yy, shade(LOG, 0.5)); put(im, dx1 + 1, yy, shade(LOG, 0.5))
    for xx in range(dx0 - 1, dx1 + 2):
        put(im, xx, dy0 - 1, shade(LOG, 0.5))
    for yy in (dy0 + 5, wall_bot - 5):                   # поперечины
        for xx in range(dx0, dx1 + 1):
            put(im, xx, yy, shade((92, 64, 40), 0.65))
    put(im, dx1 - 3, 72, (200, 180, 120, 255))           # ручка
    # окошко с тёплым светом и ставней
    wx, wy = 22, 56
    for yy in range(wy, wy + 9):
        for xx in range(wx, wx + 11):
            edge = yy in (wy, wy + 8) or xx in (wx, wx + 10)
            if edge:
                put(im, xx, yy, shade(LOG, 0.5))
            else:
                g = 1 - abs(xx - wx - 5) / 8
                put(im, xx, yy, (int(230 * g + 120 * (1 - g)), int(170 * g + 80 * (1 - g)), 60, 255))
    for yy in range(wy + 1, wy + 8):
        put(im, wx + 5, yy, shade(LOG, 0.45))
    for yy in range(wy, wy + 9):                         # приоткрытая ставня
        for xx in range(wx + 11, wx + 15):
            put(im, xx, yy, jitter(shade((92, 64, 40), 0.75), rnd, 5))
    # крыша
    roof(im, cx, 8, 46, 50, rnd)
    # конёк: бревно поперёк
    for xx in range(cx - 4, cx + 5):
        for yy in range(6, 10):
            put(im, xx, yy, jitter(shade(LOG, 1.1 - 0.12 * (yy - 6)), rnd, 5))
    # труба из камней с дымоходом
    for yy in range(2, 26):
        for xx in range(68, 76):
            if yy < 2 + 0:
                continue
            c = jitter(shade((112, 106, 100), 1.0 - 0.02 * yy - (0.15 if (xx + yy // 3) % 4 == 0 else 0)), rnd, 8)
            if yy % 4 == 0:
                c = shade(c, 0.7)
            put(im, xx, yy, c)
    # камни у подножия и поленница
    stones(im, [(10, 86, 2), (18, 88, 2), (90, 87, 2), (96, 85, 1), (30, 88, 1)], rnd)
    for i, (lx, ly) in enumerate([(78, 84), (84, 84), (81, 79)]):
        log_end(im, lx, ly, 2, rnd)
    outline(im)
    # тень под домом (полупрозрачная, без контура)
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for yy in range(84, 91):
        for xx in range(6, W - 6):
            if ((xx - cx) / (W / 2 - 6)) ** 2 + ((yy - 87) / 4) ** 2 <= 1:
                sh.putpixel((xx, yy), (10, 8, 6, 90))
    sh.alpha_composite(im)
    sh.save(OUT + 'hut.png')


def site():
    """Расчищенная площадка: колышки, верёвка, первые венцы, сложенные брёвна."""
    rnd = random.Random(3)
    W, H = 96, 44
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for yy in range(8, 42):                              # утоптанная земля
        for xx in range(4, W - 4):
            if ((xx - W / 2) / 44) ** 2 + ((yy - 26) / 15) ** 2 <= 1:
                im.putpixel((xx, yy), jitter((88, 70, 48), rnd, 10)[:3] + (200,))
    for (px, py) in [(12, 18), (W - 13, 18), (12, 38), (W - 13, 38)]:
        for yy in range(py - 8, py + 1):
            put(im, px, yy, (150, 112, 70, 255)); put(im, px + 1, yy, (110, 80, 50, 255))
    for xx in range(13, W - 13):                         # натянутая бечёвка
        put(im, xx, 12, (200, 190, 160, 255))
    log_row(im, 16, W - 17, 36, 2, rnd)                  # первый венец
    log_end(im, 15, 36, 2, rnd); log_end(im, W - 16, 36, 2, rnd)
    for i in range(3):                                   # штабель брёвен
        log_row(im, 30 + i * 3, 64 - i * 3, 26 - i * 5, 2, rnd)
        log_end(im, 29 + i * 3, 26 - i * 5, 2, rnd)
    stones(im, [(76, 30, 2), (82, 28, 2), (79, 25, 1)], rnd)
    outline(im)
    im.save(OUT + 'hut_site.png')


def ruin():
    """Хижина после дерева: торчащие обломки стен, сломанная крыша, брёвна вразброс."""
    rnd = random.Random(11)
    W, H = 108, 56
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    log_row(im, 12, 50, 46, 3, rnd, 0.85)                # уцелевшие нижние венцы
    log_row(im, 64, 96, 46, 3, rnd, 0.85)
    log_row(im, 12, 32, 39, 3, rnd, 0.8)
    log_row(im, 80, 96, 39, 3, rnd, 0.8)
    log_end(im, 11, 46, 3, rnd); log_end(im, 11, 39, 3, rnd); log_end(im, 97, 46, 3, rnd); log_end(im, 97, 39, 3, rnd)
    # сложившийся скат крыши, наискось
    for yy in range(18, 38):
        t = (yy - 18) / 20
        for xx in range(int(26 + t * 4), int(78 - t * 10)):
            if rnd.random() < 0.08:
                continue                                 # дыры
            k = 1.0 - 0.3 * t
            c = jitter(shade((78, 62, 48), k), rnd, 9)
            if (yy - 18) % 5 == 4:
                c = shade(c, 0.7)
            if rnd.random() < 0.2:
                c = jitter(shade((74, 98, 52), k), rnd, 10)
            put(im, xx + (yy - 18) // 2, yy, c)
    # разбросанные брёвна под углом
    for (ax, ay, bx, by) in [(8, 30, 30, 20), (74, 18, 100, 30), (40, 50, 70, 40)]:
        n = max(abs(bx - ax), abs(by - ay))
        for i in range(n + 1):
            x = ax + (bx - ax) * i // n; y = ay + (by - ay) * i // n
            for d in range(-2, 3):
                put(im, x, y + d, jitter(shade(LOG, 1.1 - 0.12 * (d + 2)), rnd, 6))
        log_end(im, bx, by, 2, rnd)
    stones(im, [(56, 30, 2), (60, 33, 2), (64, 29, 1), (52, 34, 1)], rnd)   # рассыпанная труба
    # торчащие щепки
    for (sx, sy, l) in [(34, 36, 7), (48, 38, 5), (84, 34, 6)]:
        for i in range(l):
            put(im, sx + i // 3, sy - i, (190, 150, 100, 255))
    outline(im)
    im.save(OUT + 'hut_ruin.png')


if __name__ == '__main__':
    hut(); site(); ruin()
