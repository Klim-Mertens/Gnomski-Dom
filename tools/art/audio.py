"""Музыка и звуки игры — синтезируются с нуля (оригинальные композиции).

Инструменты: «хор» (детюн-пилы через форманты), квадратный лид, треугольник,
бас-пила, щипковая «лютня» (алгоритм Карплуса-Стронга), флейта, ударные.
Результат — mp3 в public/assets/audio/.  Запуск: python3 tools/art/audio.py
"""
import os
import subprocess
import tempfile
import wave
import numpy as np
from scipy.signal import lfilter, butter

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "public", "assets", "audio")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(42)


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12)


NOTE = {n: i for i, n in enumerate(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"])}


def n(name):
    """'D4' -> midi 62, 'Bb3' -> 58."""
    name = name.replace("Db", "C#").replace("Eb", "D#").replace("Gb", "F#").replace("Ab", "G#").replace("Bb", "A#")
    return NOTE[name[:-1]] + 12 * (int(name[-1]) + 1)


def env(length, a=0.01, d=0.1, s=0.7, r=0.1):
    t = np.arange(length) / SR
    total = length / SR
    e = np.ones(length) * s
    e[t < a] = t[t < a] / max(a, 1e-4)
    m = (t >= a) & (t < a + d)
    e[m] = 1 - (1 - s) * (t[m] - a) / max(d, 1e-4)
    rel = t > total - r
    e[rel] *= np.clip((total - t[rel]) / max(r, 1e-4), 0, 1)
    return e


def lp(x, cutoff, order=2):
    b, a = butter(order, min(cutoff / (SR / 2), 0.99))
    return lfilter(b, a, x)


def hp(x, cutoff, order=2):
    b, a = butter(order, min(cutoff / (SR / 2), 0.99), "high")
    return lfilter(b, a, x)


def bp(x, lo, hi, order=2):
    b, a = butter(order, [lo / (SR / 2), min(hi / (SR / 2), 0.99)], "band")
    return lfilter(b, a, x)


def saw(f, t):
    return 2 * ((t * f) % 1) - 1


def square(f, t, duty=0.5):
    return np.where((t * f) % 1 < duty, 1.0, -1.0)


def tri(f, t):
    return 2 * np.abs(2 * ((t * f) % 1) - 1) - 1


# ---------------- ИНСТРУМЕНТЫ ----------------
def choir(f, dur):
    L = int(dur * SR); t = np.arange(L) / SR
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.2 * t) * np.clip(t / 0.6, 0, 1)
    x = sum(saw(f * d * vib, t + rng.random()) for d in (0.995, 1.0, 1.006))
    x = bp(x, 500, 1100) * 1.2 + bp(x, 1900, 2600) * 0.5 + lp(x, 400) * 0.4   # форманты «а-о»
    return x * env(L, a=0.5, d=0.3, s=0.8, r=0.6) * 0.18


def pad(f, dur):
    L = int(dur * SR); t = np.arange(L) / SR
    x = sum(saw(f * d, t + rng.random()) for d in (0.993, 1.0, 1.007))
    return lp(x, 1400) * env(L, a=0.4, d=0.2, s=0.8, r=0.5) * 0.12


def lead(f, dur, duty=0.25):
    L = int(dur * SR); t = np.arange(L) / SR
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5.5 * t) * np.clip((t - 0.15) / 0.3, 0, 1)
    x = square(f * vib, t, duty)
    return lp(x, 3500) * env(L, a=0.01, d=0.15, s=0.6, r=0.08) * 0.11


def tri_note(f, dur):
    L = int(dur * SR); t = np.arange(L) / SR
    return tri(f, t) * env(L, a=0.005, d=dur * 0.7, s=0.2, r=0.05) * 0.22


def bass(f, dur):
    L = int(dur * SR); t = np.arange(L) / SR
    x = saw(f, t) * 0.6 + square(f / 2, t) * 0.4
    return lp(x, 700) * env(L, a=0.005, d=0.12, s=0.6, r=0.04) * 0.28


def pluck(f, dur, bright=0.5):
    """Карплус-Стронг: шум в линии задержки с затуханием = щипок струны."""
    L = int(dur * SR)
    N = max(2, int(SR / f))
    burst = np.zeros(L); burst[:N] = lp(rng.uniform(-1, 1, N), 2000 + bright * 5000)
    g = 0.996
    a = np.zeros(N + 2); a[0] = 1; a[N] = -g * 0.5; a[N + 1] = -g * 0.5
    y = lfilter([1], a, burst)
    return y * env(L, a=0.001, d=0.01, s=1, r=0.05) * 0.32


def flute(f, dur):
    L = int(dur * SR); t = np.arange(L) / SR
    vib = 1 + 0.008 * np.sin(2 * np.pi * 5 * t) * np.clip((t - 0.2) / 0.4, 0, 1)
    x = np.sin(2 * np.pi * np.cumsum(f * vib) / SR) + 0.25 * np.sin(4 * np.pi * np.cumsum(f * vib) / SR)
    x += bp(rng.normal(0, 1, L), f, f * 3) * 0.08        # дыхание
    return x * env(L, a=0.08, d=0.1, s=0.8, r=0.15) * 0.13


def kick(dur=0.35):
    L = int(dur * SR); t = np.arange(L) / SR
    f = 40 + 90 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9) * 0.55


def taiko(dur=0.9):
    L = int(dur * SR); t = np.arange(L) / SR
    f = 55 + 40 * np.exp(-t * 18)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 4.5)
    slap = lp(rng.normal(0, 1, L), 900) * np.exp(-t * 40)
    return (body * 0.6 + slap * 0.25)


def snare(dur=0.22):
    L = int(dur * SR); t = np.arange(L) / SR
    return (bp(rng.normal(0, 1, L), 1200, 7000) * np.exp(-t * 18) * 0.35 +
            np.sin(2 * np.pi * 190 * t) * np.exp(-t * 25) * 0.25)


def hat(dur=0.06, open_=False):
    L = int((0.25 if open_ else dur) * SR); t = np.arange(L) / SR
    return hp(rng.normal(0, 1, L), 7000) * np.exp(-t * (12 if open_ else 60)) * 0.12


# ---------------- СЕКВЕНСОР ----------------
class Track:
    def __init__(self, bpm, bars, beats_per_bar=4):
        self.bpm = bpm
        self.spb = 60 / bpm
        self.len = int(bars * beats_per_bar * self.spb * SR)
        self.buf = np.zeros(self.len + SR * 4)

    def add(self, beat, sig, gain=1.0, wrap=True):
        i = int(beat * self.spb * SR)
        if i >= len(self.buf):
            return
        sig = sig[:len(self.buf) - i]
        self.buf[i:i + len(sig)] += sig * gain

    def note(self, inst, beat, dur_beats, midi, gain=1.0, **kw):
        self.add(beat, inst(mtof(midi), dur_beats * self.spb, **kw), gain)

    def chord(self, inst, beat, dur_beats, midis, gain=1.0):
        for m in midis:
            self.note(inst, beat, dur_beats, m, gain)

    def render(self, verb=0.25):
        x = self.buf
        if verb:
            x = x + reverb(x) * verb
        # хвост реверба заворачиваем в начало — бесшовная петля
        tail = x[self.len:]
        loop = x[:self.len].copy()
        loop[:len(tail)] += tail[:self.len]
        return loop


def reverb(x):
    """Ревербератор Шрёдера: 4 гребенчатых + 2 всепропускающих фильтра."""
    out = np.zeros_like(x)
    for d, g in ((1557, 0.84), (1617, 0.83), (1491, 0.85), (1422, 0.86)):
        a = np.zeros(d + 1); a[0] = 1; a[d] = -g
        out += lfilter([1], a, x)
    out /= 4
    for d, g in ((225, 0.7), (556, 0.7)):
        b = np.zeros(d + 1); b[0] = -g; b[d] = 1
        a = np.zeros(d + 1); a[0] = 1; a[d] = -g
        out = lfilter(b, a, out)
    return lp(out, 5000)


def write_mp3(x, name, quality=5):
    x = x / max(1e-6, np.max(np.abs(x))) * 0.89
    pcm = (x * 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        tmp = f.name
    with wave.open(tmp, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-codec:a", "libmp3lame", "-q:a", str(quality),
                    os.path.join(OUT, name + ".mp3")], check=True)
    os.remove(tmp)


# ---------------- МУЗЫКА ----------------
def theme_title():
    """Главная тема: ре минор, хор и барабаны тайко — эпично и грустно."""
    tr = Track(72, 16)
    prog = [["D3", "F3", "A3", "D4"], ["Bb2", "D3", "F3", "Bb3"], ["F2", "A2", "C3", "F3"], ["C3", "E3", "G3", "C4"],
            ["D3", "F3", "A3", "D4"], ["Bb2", "D3", "F3", "Bb3"], ["G2", "Bb2", "D3", "G3"], ["A2", "C#3", "E3", "A3"]]
    for bar in range(16):
        ch = prog[bar % 8]
        tr.chord(choir, bar * 4, 4.2, [n(x) for x in ch], 1.0)
        tr.note(bass, bar * 4, 3.5, n(ch[0]) - 12, 0.6)
        tr.add(bar * 4, taiko(), 0.8)
        tr.add(bar * 4 + 2.5, taiko(), 0.45)
        tr.add(bar * 4 + 3, taiko(), 0.6)
        if bar % 4 == 3:
            for k in range(4):
                tr.add(bar * 4 + 3 + k * 0.25, taiko(0.4), 0.3 + k * 0.1)
    mel = [("D5", 2), ("F5", 1), ("E5", 1), ("D5", 2), ("A4", 2), ("Bb4", 1.5), ("C5", 0.5), ("D5", 1), ("F5", 1), ("E5", 4),
           ("D5", 2), ("F5", 1), ("G5", 1), ("A5", 3), ("G5", 1), ("F5", 1.5), ("E5", 0.5), ("D5", 1), ("C#5", 1), ("D5", 4)]
    beat = 16
    for name, d in mel:
        tr.note(lead, beat, d * 0.95, n(name), 1.0, duty=0.3)
        beat += d
    return tr.render(0.45)


def theme_forest():
    """Лес Хмарь: ля дорийский, треугольные арпеджио, флейта и мягкий свинг."""
    tr = Track(84, 16)
    chords = [["A2", "E3", "G3", "C4", "E4"], ["D3", "F#3", "A3", "C4", "E4"]]
    for bar in range(16):
        ch = [n(x) for x in chords[(bar // 2) % 2]]
        tr.chord(pad, bar * 4, 4.1, ch[1:4], 0.7)
        tr.note(bass, bar * 4, 1.5, ch[0] - 12 + 12, 0.5)
        tr.note(bass, bar * 4 + 2.5, 1, ch[0] - 12 + 12, 0.35)
        pat = [0, 2, 3, 4, 3, 2, 1, 2]
        for k, idx in enumerate(pat):
            sw = 0.08 if k % 2 else 0   # свинг
            tr.note(tri_note, bar * 4 + k * 0.5 + sw, 0.45, ch[idx] + 12, 0.55)
        for k in range(4):
            tr.add(bar * 4 + k + 0.58, hat(), 0.5)
        if bar % 2 == 1:
            tr.add(bar * 4 + 3.5, hat(open_=True), 0.4)
    mel = [(8, "E5", 1.5), (9.5, "G5", 0.5), (10, "A5", 2), (13, "G5", 0.5), (13.5, "E5", 0.5), (14, "D5", 2),
           (24, "C5", 1), (25, "D5", 1), (26, "E5", 1.5), (27.5, "G5", 0.5), (28, "F#5", 3),
           (40, "A5", 1.5), (41.5, "G5", 0.5), (42, "E5", 2), (45, "D5", 1), (46, "E5", 2),
           (56, "G5", 1), (57, "E5", 1), (58, "D5", 1), (59, "C5", 1), (60, "A4", 3.5)]
    for b, name, d in mel:
        tr.note(flute, b, d, n(name), 1.0)
    return tr.render(0.4)


def theme_battle():
    """Бой: ми минор, 138 BPM, бас восьмыми и злой лид."""
    tr = Track(138, 16)
    roots = ["E2", "C2", "D2", "B1"]
    for bar in range(16):
        r = n(roots[(bar // 2) % 4])
        for k in range(8):
            tr.note(bass, bar * 4 + k * 0.5, 0.45, r + (12 if k in (3, 6) else 0), 0.8)
        for k in range(4):
            tr.add(bar * 4 + k, kick(), 0.9 if k % 2 == 0 else 0.5)
            if k % 2 == 1:
                tr.add(bar * 4 + k, snare(), 0.9)
            tr.add(bar * 4 + k + 0.5, hat(), 0.6)
        tr.chord(pad, bar * 4, 4, [r + 24, r + 27 if roots[(bar // 2) % 4] in ("E2", "B1") else r + 28, r + 31], 0.5)
    riff = [("E5", .5), ("G5", .5), ("B5", 1), ("A5", .5), ("G5", .5), ("F#5", 1), ("E5", .5), ("F#5", .5), ("G5", .5), ("A5", .5), ("B5", 2)]
    for start in (16, 48):
        b = start
        for _ in range(2):
            for name, d in riff:
                tr.note(lead, b, d * 0.9, n(name), 1.0, duty=0.5)
                b += d
            b = start + 8
    return tr.render(0.2)


def theme_campfire():
    """У костра: ре мажор, «лютня» и флейта — самая ламповая тема."""
    tr = Track(76, 12)
    prog = [["D3", "A3", "D4", "F#4"], ["G2", "D3", "G3", "B3"], ["B2", "F#3", "B3", "D4"], ["A2", "E3", "A3", "C#4"]]
    for bar in range(12):
        ch = [n(x) for x in prog[bar % 4]]
        order = [0, 1, 2, 3, 2, 1, 2, 3]
        for k, idx in enumerate(order):
            tr.note(pluck, bar * 4 + k * 0.5, 1.6, ch[idx], 0.8)
        tr.chord(pad, bar * 4, 4, ch[1:3], 0.35)
    mel = [(16, "F#5", 1.5), (17.5, "E5", .5), (18, "D5", 2), (20, "B4", 1), (21, "D5", 1), (22, "E5", 2),
           (24, "F#5", 1), (25, "A5", 1), (26, "G5", 1.5), (27.5, "F#5", .5), (28, "E5", 4),
           (32, "D5", 1), (33, "E5", 1), (34, "F#5", 2), (36, "E5", 1), (37, "D5", 1), (38, "C#5", 2), (40, "D5", 4)]
    for b, name, d in mel:
        tr.note(flute, b, d, n(name), 0.9)
    crackle = np.zeros(tr.len)
    for _ in range(400):
        i = rng.integers(0, tr.len - 600)
        crackle[i:i + 300] += hp(rng.normal(0, 1, 300), 2000) * np.exp(-np.arange(300) / 40) * rng.uniform(0.05, 0.25)
    tr.buf[:tr.len] += crackle
    return tr.render(0.35)


def theme_bottles():
    """Мини-игра с бутылками: оригинальный 8-бит в духе ломаного джазового бита
    (свинг шестнадцатых, минорные девятые аккорды, чиповые арпеджио, «спотыкающийся» лид).
    Мелодия и гармония — свои, ни один чужой трек не повторяется."""
    tr = Track(100, 8)
    SW = 0.29                                     # свинг: вторая шестнадцатая опаздывает
    def s16(i):                                    # i-я шестнадцатая со свингом
        return i // 2 * 0.5 + (SW if i % 2 else 0)
    # аккорды: Em9 – Cmaj7#11 – Am9 – B7(b9), по 2 такта
    chords = [[52, 55, 59, 62, 66], [48, 52, 55, 59, 66], [45, 48, 52, 55, 59], [47, 51, 54, 57, 60]]
    roots = [40, 36, 33, 35]
    for bar in range(8):
        c, r, b0 = chords[bar // 2 % 4], roots[bar // 2 % 4], bar * 4
        # бит: бочка ломаная, малый на 2 и 4 с «призраками», хэт свингом
        for k in (0, 1.75, 2.5) if bar % 2 == 0 else (0, 0.75, 2.25, 3.5):
            tr.add(b0 + k, kick(0.22), 0.6)
        for k in (1, 3):
            tr.add(b0 + k, snare(0.14), 0.45)
        for k in (1.75 + SW / 2, 3.25):
            tr.add(b0 + k, snare(0.06), 0.12)
        for i in range(16):
            tr.add(b0 + s16(i), hat(0.04), 0.5 if i % 4 == 0 else 0.28)
        tr.add(b0 + 3.5, hat(open_=True), 0.25)
        # бас: синкопы, октавы, хроматический подход к следующему корню
        nxt = roots[(bar // 2 + 1) % 4]
        line = [(0, r, 0.6), (0.75, r + 12, 0.25), (1.5, r, 0.4), (2.25, r + 7, 0.3), (3, r + 10, 0.3),
                (3.5, nxt + (1 if bar % 2 else -1), 0.3)]
        for bt, m, d in line:
            tr.note(bass, b0 + bt, d, m, 0.75)
        # арпеджио-«клавиши»: быстрые шестнадцатые по аккорду, тихо
        for i in range(16):
            tr.note(lead, b0 + s16(i), 0.18, c[(i * 3) % 5] + 12, 0.35, duty=0.5)
    # лид: короткие фразы с паузами и «спотыканием» (свои ноты)
    phrase_a = [(0, 71, .4), (.5 + SW / 2, 74, .25), (1, 76, .5), (2, 74, .25), (2.5, 79, .5), (3.5, 78, .4),
                (4.5, 76, .25), (5, 74, .25), (5.25 + SW / 2, 71, .5), (6.5, 69, .25), (7, 71, .8)]
    phrase_b = [(0, 72, .5), (0.75, 71, .25), (1, 67, .5), (2, 72, .25), (2.5, 76, .4), (3, 79, .6),
                (4, 81, .25), (4.5, 79, .25), (5, 78, .5), (6, 75, .25), (6.5, 78, .25), (7, 71, 1)]
    for start, ph in ((0, phrase_a), (8, phrase_b), (16, phrase_a), (24, phrase_b)):
        for bt, m, d in ph:
            tr.note(lead, start + bt, d, m + (2 if start == 16 and bt > 4 else 0), 0.85, duty=0.125)
    return tr.render(0.18)


def theme_boss():
    """Босс: до минор, 92 BPM. Хор, тайко, тяжёлый бас квинтами, медленная скорбная мелодия (своя)."""
    tr = Track(92, 16)
    prog = [("C2", [0, 3, 7]), ("Ab1", [0, 4, 7]), ("F1", [0, 3, 7]), ("G1", [0, 4, 7])]
    for bar in range(16):
        root, iv = prog[(bar // 2) % 4]; r = n(root)
        b0 = bar * 4
        tr.chord(choir, b0, 4, [r + 24 + i for i in iv] + [r + 36], 0.9)
        for k, (bt, v) in enumerate([(0, 1.0), (1.5, 0.6), (2, 0.85), (3, 0.5), (3.5, 0.7)]):
            tr.add(b0 + bt, taiko(), v)
        for k in range(8):
            tr.note(bass, b0 + k * 0.5, 0.45, r + 12 + (7 if k % 4 == 3 else 0), 0.9)
        if bar >= 4:
            tr.add(b0 + 1, snare(0.3), 0.6); tr.add(b0 + 3, snare(0.3), 0.7)
    mel = [(16, "G4", 2), (18, "Ab4", 1), (19, "G4", 1), (20, "Eb4", 3), (23, "D4", 1), (24, "C4", 2), (26, "D4", 1), (27, "Eb4", 1),
           (28, "F4", 3), (31, "G4", 1), (32, "Ab4", 2), (34, "Bb4", 1), (35, "C5", 1), (36, "B4", 4), (40, "C5", 2), (42, "Bb4", 1),
           (43, "Ab4", 1), (44, "G4", 3), (47, "F4", 1), (48, "Eb4", 2), (50, "D4", 1), (51, "Eb4", 1), (52, "C4", 4),
           (56, "G4", 1), (57, "Ab4", 1), (58, "B4", 2), (60, "C5", 4)]
    for b, name, d in mel:
        tr.note(lead, b, d * 0.95, n(name), 0.9, duty=0.5)
        tr.note(choir, b, d, n(name) - 12, 0.5)
    return tr.render(0.25)


# ---------------- ЗВУКИ ----------------
def sfx_swing(heavy=False):
    L = int((0.32 if heavy else 0.2) * SR); t = np.arange(L) / SR
    x = rng.normal(0, 1, L)
    sweep = np.linspace(400, 2600, L) if not heavy else np.linspace(220, 1100, L)
    y = np.zeros(L)
    for k in range(0, L, 512):    # фильтр, бегущий по частотам
        seg = x[k:k + 512]
        y[k:k + 512] = bp(seg, sweep[k] * 0.7, sweep[k] * 1.4)
    return y * np.sin(np.pi * t / t[-1]) * 0.8


def _crack(L, at, f_lo=1800, f_hi=6000, dcy=90):
    """Хруст кости: пачка коротких сухих щелчков."""
    t = np.arange(L) / SR; out = np.zeros(L)
    for k in range(6):
        st = at + k * rng.uniform(0.004, 0.011)
        m = t >= st
        out[m] += bp(rng.normal(0, 1, L), f_lo, f_hi)[m] * np.exp(-(t[m] - st) * dcy) * rng.uniform(0.4, 1)
    return out


def _wet(L, at, dur=0.18):
    """Мокрый шлепок: низкий шум с «чавкающей» модуляцией."""
    t = np.arange(L) / SR; m = (t >= at).astype(float)
    tt = np.maximum(t - at, 0)
    x = lp(rng.normal(0, 1, L), 900) * np.exp(-tt / dur * 4)
    chew = 0.6 + 0.4 * np.sin(2 * np.pi * (35 - 20 * tt) * tt)
    return x * chew * m


def sfx_chop():
    """Топор в дерево: сухой удар, низкий «тук» ствола и треск щепы."""
    L = int(0.35 * SR); t = np.arange(L) / SR
    thock = np.sin(2 * np.pi * np.cumsum(180 + 220 * np.exp(-t * 60)) / SR) * np.exp(-t * 22)
    knock = bp(rng.normal(0, 1, L), 600, 2400) * np.exp(-t * 50)
    return np.tanh((thock * 0.9 + knock * 0.7 + _crack(L, 0.01, 2500, 7000, 120) * 0.3) * 1.6) * 0.9


def sfx_timber():
    """Дерево падает: долгий скрип и треск, свист кроны, тяжёлый удар о землю."""
    L = int(2.4 * SR); t = np.arange(L) / SR
    creak = np.zeros(L)
    for k in range(5):
        st = 0.1 + k * 0.22; m = (t > st) & (t < st + 0.25)
        f = 140 + 60 * k
        creak[m] += saw(f * (1 + 0.3 * np.sin(2 * np.pi * 9 * (t[m] - st))), t[m]) * np.sin(np.pi * (t[m] - st) / 0.25)
    creak = bp(creak, 200, 1500) * 0.4
    swish = bp(rng.normal(0, 1, L), 500, 3000) * np.exp(-((t - 1.3) / 0.3) ** 2) * 0.5
    T0 = 1.6; tt = np.maximum(t - T0, 0)
    boom = np.sin(2 * np.pi * np.cumsum(35 + 70 * np.exp(-tt * 20)) / SR) * np.exp(-tt * 5) * (t > T0)
    crash = lp(rng.normal(0, 1, L), 2500) * np.exp(-tt * 9) * (t > T0) + _crack(L, T0 + 0.01, 1000, 5000, 30) * 0.8
    return np.tanh((creak + swish + boom * 1.3 + crash * 0.8) * 1.5) * 0.9


def sfx_fart():
    """Медведь сделал своё дело: низкое долгое «пр-р-р» с переливами. Игра 18+."""
    L = int(1.6 * SR); t = np.arange(L) / SR
    f = 62 + 18 * np.sin(2 * np.pi * 2.3 * t) + 10 * np.sin(2 * np.pi * 7.1 * t) - 14 * t
    flap = (np.sin(2 * np.pi * np.cumsum(f) / SR) > 0.2).astype(float)
    x = lp(flap * (0.6 + 0.4 * rng.random(L)), 900) + lp(rng.normal(0, 1, L), 300) * 0.3
    e = np.clip(t / 0.05, 0, 1) * np.clip((1.6 - t) / 0.3, 0, 1) * (0.7 + 0.3 * np.sin(2 * np.pi * 1.4 * t))
    return np.tanh(x * e * 2.0) * 0.9


def sfx_plop():
    """Шлепок кучи на обломки."""
    L = int(0.5 * SR); t = np.arange(L) / SR
    return np.tanh((np.sin(2 * np.pi * np.cumsum(90 + 200 * np.exp(-t * 25)) / SR) * np.exp(-t * 10) + _wet(L, 0.01, 0.25) * 1.2) * 1.8) * 0.9


def sfx_pickup():
    """Подобрал предмет: короткий деревянный «тук-тинь»."""
    L = int(0.25 * SR); t = np.arange(L) / SR
    return (pluck(523.25, 0.25)[:L] * 1.2 + pluck(784, 0.25)[:L] * 0.8 * (t > 0.06)) * 1.0


def sfx_trip():
    """Гриб с грибами: плывущий хор и звон, всё уезжает вниз и вверх."""
    L = int(4.0 * SR); t = np.arange(L) / SR
    out = np.zeros(L)
    for f0 in (220, 277, 330, 415):
        f = f0 * (1 + 0.08 * np.sin(2 * np.pi * 0.4 * t + f0))
        out += np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.2
    out += sum(np.sin(2 * np.pi * rng.uniform(800, 2400) * t) * np.exp(-((t - d) * 6) ** 2) * 0.15 for d in rng.uniform(0, 4, 10))
    return reverb(out * np.clip(t / 0.5, 0, 1) * np.clip((4 - t) / 1.0, 0, 1))


def sfx_sizzle():
    """Шкворчание на огне (петля)."""
    L = int(2.0 * SR); t = np.arange(L) / SR
    x = hp(rng.normal(0, 1, L), 3000) * (0.4 + 0.6 * (rng.random(L) < 0.02).astype(float).cumsum() % 2)
    x = bp(rng.normal(0, 1, L), 2500, 9000) * (0.5 + 0.5 * np.abs(np.sin(2 * np.pi * 3 * t + rng.random() * 6)))
    pops = sum(np.exp(-np.maximum(t - d, 0) * 300) * (t > d) * rng.uniform(0.3, 1) for d in rng.uniform(0, 2, 40))
    y = x * 0.5 + hp(rng.normal(0, 1, L), 1500) * pops * 0.8
    fade = int(0.2 * SR); y[:fade] = y[:fade] * np.linspace(0, 1, fade) + y[-fade:] * np.linspace(1, 0, fade)
    return y[:-fade] * 0.7


def sfx_hit_flesh():
    """Удар по телу: глухой удар в грудь + хруст + мокрый шлепок, слегка перегруженный."""
    L = int(0.42 * SR); t = np.arange(L) / SR
    thump = np.sin(2 * np.pi * np.cumsum(55 + 120 * np.exp(-t * 35)) / SR) * np.exp(-t * 11)
    punch = lp(rng.normal(0, 1, L), 2500) * np.exp(-t * 70)
    y = thump * 1.0 + punch * 0.7 + _crack(L, 0.004) * 0.45 + _wet(L, 0.012) * 0.9
    return np.tanh(y * 2.2) * 0.9


def sfx_hit_heavy():
    """Сильный удар: всё то же, но ниже, с саб-гулом и ломающимися костями."""
    L = int(0.8 * SR); t = np.arange(L) / SR
    boom = np.sin(2 * np.pi * np.cumsum(38 + 140 * np.exp(-t * 22)) / SR) * np.exp(-t * 5)
    punch = lp(rng.normal(0, 1, L), 1800) * np.exp(-t * 40)
    y = boom * 1.2 + punch * 0.9 + _crack(L, 0.006, 1200, 5000, 60) * 0.8 + _crack(L, 0.05, 1500, 5500, 80) * 0.5
    y += _wet(L, 0.02, 0.3) * 1.1
    return np.tanh(y * 2.6) * 0.95


def sfx_gore():
    """Добивание: тяжёлый мокрый разрыв, хлюп и падение тела."""
    L = int(1.0 * SR); t = np.arange(L) / SR
    rip = bp(rng.normal(0, 1, L), 300, 2500) * np.exp(-t * 9) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 60 * t)))
    y = rip * 0.6 + _wet(L, 0.0, 0.35) * 1.2 + _crack(L, 0.03, 1000, 4000, 50) * 0.6
    fall = np.sin(2 * np.pi * np.cumsum(45 + 60 * np.exp(-(t - 0.45).clip(0) * 30)) / SR) * np.exp(-(t - 0.45).clip(0) * 14) * (t > 0.45)
    y += fall * 0.9 + lp(rng.normal(0, 1, L), 500) * np.exp(-(t - 0.45).clip(0) * 18) * (t > 0.45) * 0.6
    return np.tanh(y * 2.0) * 0.9


def sfx_hit_metal():
    """Сталь по стали: тяжёлый лязг, низкий гул доспеха и короткий скрежет."""
    L = int(0.7 * SR); t = np.arange(L) / SR
    ring = sum(np.sin(2 * np.pi * f * t) * np.exp(-t * dcy) for f, dcy in ((420, 7), (860, 9), (1330, 11), (2210, 15), (3170, 20)))
    clank = bp(rng.normal(0, 1, L), 900, 6000) * np.exp(-t * 45)
    body = np.sin(2 * np.pi * np.cumsum(90 + 60 * np.exp(-t * 30)) / SR) * np.exp(-t * 14)
    scrape = bp(rng.normal(0, 1, L), 2500, 7000) * (np.sin(2 * np.pi * 70 * t) > 0) * np.exp(-((t - 0.12) / 0.07) ** 2)
    return np.tanh((ring * 0.25 + clank * 0.8 + body * 0.6 + scrape * 0.25) * 1.8) * 0.9


def sfx_step():
    L = int(0.09 * SR); t = np.arange(L) / SR
    return lp(rng.normal(0, 1, L), 900) * np.exp(-t * 50) * 0.5


def sfx_dodge():
    return sfx_swing() * 0.7


def sfx_glass():
    L = int(0.7 * SR); t = np.arange(L) / SR
    shatter = hp(rng.normal(0, 1, L), 4000) * np.exp(-t * 14)
    pings = sum(np.sin(2 * np.pi * rng.uniform(2500, 6000) * t) * np.exp(-t * rng.uniform(8, 20)) * (t > d)
                for d in rng.uniform(0, 0.15, 7))
    return shatter * 0.6 + pings * 0.12


def sfx_splash():
    """«Бульк»: пузыри + плеск — для вонючей бутылки."""
    L = int(1.4 * SR); t = np.arange(L) / SR
    x = lp(rng.normal(0, 1, L), 1200) * np.exp(-t * 4) * 0.5
    for _ in range(14):
        st = rng.uniform(0, 0.9); dur = rng.uniform(0.04, 0.09); f0 = rng.uniform(250, 600)
        m = (t > st) & (t < st + dur)
        tt = t[m] - st
        x[m] += np.sin(2 * np.pi * (f0 * tt + 2500 * tt * tt)) * np.sin(np.pi * tt / dur) * 0.6
    return x


def sfx_levelup():
    tr = Track(240, 2)
    for i, m in enumerate([72, 76, 79, 84]):
        tr.note(lead, i * 0.5, 1.2, m, 1.0, duty=0.25)
    return tr.render(0.3)[:int(1.6 * SR)]


def sfx_wolf_growl():
    L = int(0.8 * SR); t = np.arange(L) / SR
    am = 0.6 + 0.4 * np.sin(2 * np.pi * 28 * t)
    x = bp(rng.normal(0, 1, L), 90, 400) * am
    return x * env(L, a=0.08, d=0.2, s=0.8, r=0.2) * 1.2


def sfx_wolf_yelp():
    L = int(0.35 * SR); t = np.arange(L) / SR
    f = 900 + 500 * np.sin(np.pi * t / t[-1]) - t * 1200
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.3 * square(f, t)
    return bp(x, 400, 3000) * env(L, a=0.01, d=0.1, s=0.6, r=0.1) * 0.6


def sfx_groan():
    L = int(1.0 * SR); t = np.arange(L) / SR
    f = 85 + 8 * np.sin(2 * np.pi * 3 * t) - t * 15
    x = saw(1, np.cumsum(f) / SR)
    x = bp(x, 300, 800) + bp(x, 1000, 1400) * 0.5
    return x * env(L, a=0.1, d=0.3, s=0.7, r=0.3) * 0.7


def sfx_hurt():
    L = int(0.28 * SR); t = np.arange(L) / SR
    f = 220 - t * 300
    x = saw(1, np.cumsum(f) / SR)
    y = bp(x, 400, 1500) * env(L, a=0.01, d=0.1, s=0.5, r=0.08) * 0.7
    hit = sfx_hit_flesh()
    y[:len(hit)] += hit[:L] * 0.5
    return y


def sfx_death():
    L = int(2.0 * SR); t = np.arange(L) / SR
    f = 110 * np.exp(-t * 0.6)
    x = sum(saw(f * d, t) for d in (1, 1.01, 0.5))
    return lp(x, 600) * env(L, a=0.02, d=0.5, s=0.5, r=1.0) * 0.4 + taiko(2.0)[:L] * 0.6


def sfx_click():
    L = int(0.05 * SR); t = np.arange(L) / SR
    return square(1200, t, 0.5) * np.exp(-t * 80) * 0.25


def sfx_rage():
    L = int(1.0 * SR); t = np.arange(L) / SR
    x = sum(saw(f, t) for f in (55, 82.4, 110))
    return lp(x, 900) * env(L, a=0.01, d=0.3, s=0.4, r=0.5) * 0.35 + taiko(1.0) * 0.7


def sfx_fire_loop():
    L = int(4.0 * SR)
    x = lp(rng.normal(0, 1, L), 600) * 0.15
    for _ in range(90):
        i = rng.integers(0, L - 800)
        x[i:i + 500] += hp(rng.normal(0, 1, 500), 2500) * np.exp(-np.arange(500) / 50) * rng.uniform(0.1, 0.5)
    fade = np.ones(L); k = int(0.05 * SR)
    fade[:k] = np.linspace(0, 1, k); fade[-k:] = np.linspace(1, 0, k)
    return x * fade


def sfx_heal():
    tr = Track(300, 2)
    for i, m in enumerate([79, 83, 86, 91]):
        tr.note(tri_note, i * 0.5, 1.0, m, 1.0)
    return tr.render(0.5)[:int(1.2 * SR)]


def theme_city():
    """Ночной Остенград: ре минор, медленная лютня, флейта издалека, колокол."""
    tr = Track(80, 16)
    prog = [["D3", "A3", "D4", "F4"], ["A#2", "F3", "A#3", "D4"], ["C3", "G3", "C4", "E4"], ["A2", "E3", "A3", "C#4"]]
    for bar in range(16):
        ch = [n(x) for x in prog[bar % 4]]
        for k, idx in enumerate([0, 2, 1, 3, 2, 1]):
            tr.note(pluck, bar * 4 + k * (4 / 6), 1.8, ch[idx], 0.65)
        tr.chord(pad, bar * 4, 4, ch[1:3], 0.3)
        tr.note(bass, bar * 4, 3.5, ch[0] - 12, 0.5)
    mel = [(16, "A4", 2), (18, "D5", 1), (19, "E5", 1), (20, "F5", 3), (23, "E5", 1), (24, "D5", 2), (26, "C5", 2),
           (28, "A4", 4), (36, "F5", 1.5), (37.5, "G5", .5), (38, "A5", 2), (40, "G5", 1), (41, "F5", 1), (42, "E5", 2),
           (44, "C#5", 4), (48, "D5", 2), (50, "F5", 2), (52, "E5", 2), (54, "C5", 2), (56, "D5", 6)]
    for b, name, d in mel:
        tr.note(flute, b, d, n(name), 0.7)
    for b in (0, 32):   # далёкий колокол
        tr.note(lambda f, dur: tri_note(f, dur) * np.exp(-np.linspace(0, 6, int(dur * SR))), b, 6, n("D3"), 0.5)
    return tr.render(0.45)


def theme_bazaar():
    """Базар: бодрая «ярмарочная» пляска в ре дорийском, бубен и хлопки."""
    tr = Track(132, 16)
    prog = [["D3", "A3", "D4"], ["C3", "G3", "C4"], ["D3", "A3", "D4"], ["A2", "E3", "A3"]]
    for bar in range(16):
        ch = [n(x) for x in prog[bar % 4]]
        for k in range(8):
            tr.note(pluck, bar * 4 + k * 0.5, 0.6, ch[k % 3] + (12 if k % 4 == 3 else 0), 0.55)
        tr.note(bass, bar * 4, 1, ch[0] - 12, 0.6); tr.note(bass, bar * 4 + 2, 1, ch[0] - 5, 0.5)
        for k in range(4):
            tr.add(bar * 4 + k, kick(0.25), 0.5 if k % 2 == 0 else 0.0)
            tr.add(bar * 4 + k + 0.5, hat(0.05), 0.35)
            if k % 2 == 1:
                tr.add(bar * 4 + k, snare(0.18), 0.35)
    phrase = ["D5", "E5", "F5", "G5", "A5", "G5", "F5", "E5", "D5", "C5", "D5", "E5", "F5", "E5", "D5", "A4"]
    for rep in range(2):
        for k, name in enumerate(phrase):
            tr.note(lead, 16 + rep * 32 + k * 1.0, 0.9, n(name), 0.35)
            tr.note(flute, 16 + rep * 32 + k * 1.0, 0.9, n(name) + 12, 0.25)
    return tr.render(0.25)


def theme_fortress():
    """Цитадель Регента: гул, хор, редкие удары — давящая, фиолетовая."""
    tr = Track(60, 12)
    for bar in range(12):
        root = n(["C3", "C3", "C#3", "B2"][bar % 4])
        tr.note(pad, bar * 4, 4.2, root - 12, 0.5)
        tr.chord(choir, bar * 4, 4.2, [root, root + 3, root + 7], 0.35)
        tr.add(bar * 4, taiko(1.2), 0.6)
        if bar % 2:
            tr.add(bar * 4 + 2.5, taiko(0.9), 0.3)
    for b, name, d in [(8, "G4", 4), (12, "G#4", 4), (16, "G4", 2), (18, "D#4", 2), (20, "D4", 4),
                       (32, "C5", 4), (36, "B4", 4), (40, "G4", 8)]:
        tr.note(choir, b, d, n(name), 0.4)
    return tr.render(0.5)


def sfx_crowd_loop(dur=6.0):
    """Гул толпы на базаре: много «голосов» — полосовой шум с огибающими слогов."""
    t = int(dur * SR)
    out = np.zeros(t)
    for _ in range(40):
        f = rng.uniform(250, 900)
        noise = bp(rng.normal(0, 1, t), f * 0.8, f * 1.3)
        syll = (np.sin(np.linspace(0, dur * rng.uniform(3, 7) * 2 * np.pi, t) + rng.uniform(0, 6)) > 0.2).astype(float)
        syll = lp(syll, 12)
        out += noise * syll * rng.uniform(0.2, 1)
    out /= np.abs(out).max() + 1e-9
    fade = int(0.3 * SR)   # бесшовная петля
    out[:fade] = out[:fade] * np.linspace(0, 1, fade) + out[-fade:] * np.linspace(1, 0, fade)
    return out[:-fade] * 0.6


def sfx_door():
    """Тяжёлая запертая дверь: глухой удар и лязг засова."""
    thud = lp(rng.normal(0, 1, int(0.4 * SR)), 300) * np.exp(-np.linspace(0, 8, int(0.4 * SR)))
    clank = sfx_hit_metal()[: int(0.3 * SR)] * 0.5
    out = np.zeros(int(0.7 * SR)); out[:len(thud)] += thud * 2; out[int(0.15 * SR):int(0.15 * SR) + len(clank)] += clank
    return out / (np.abs(out).max() + 1e-9) * 0.9


# ---------------- ГЛАВА V–VI: ПОДВАЛ И СНЕЖНОЕ ПОЛЕ ----------------
CELLAR_BPM = 124
CELLAR_BARS = 36


def theme_cellar():
    """Шкатулка-играйка мастера: бодрый фанк ля минор, 124 BPM, ~70 c (под уборку).
    Два такта вступления (только хэт и бочка), дальше бас, клавиши, свой лид. Без петли — играет один раз."""
    tr = Track(CELLAR_BPM, CELLAR_BARS)
    prog = [("A2", [0, 3, 7, 10]), ("A2", [0, 3, 7, 10]), ("F2", [0, 4, 7, 11]), ("G2", [0, 4, 7, 10])]
    for bar in range(CELLAR_BARS):
        b0 = bar * 4
        root, iv = prog[bar % 4]; r = n(root)
        for k in range(4):
            tr.add(b0 + k, kick(0.3), 0.7)
        for k in range(8):
            tr.add(b0 + k * 0.5 + 0.0, hat(0.05), 0.45 if k % 2 else 0.25)
        if bar < 2:
            continue
        tr.add(b0 + 1, snare(0.2), 0.6); tr.add(b0 + 3, snare(0.2), 0.6)
        tr.add(b0 + 3.75, snare(0.08), 0.15)
        # бас: октавы с синкопой
        for bt, m, d in ((0, 0, .4), (.75, 12, .2), (1.5, 0, .3), (2, 7, .3), (2.5, 12, .2), (3, 10, .3), (3.5, 7, .3)):
            tr.note(bass, b0 + bt, d, r + m, 0.8)
        # клавиши: стабы на слабые доли
        for bt in (0.5, 1.5, 2.75, 3.5):
            tr.chord(lambda f, dur: lead(f, dur, 0.5), b0 + bt, 0.2, [r + 12 + i for i in iv[1:]], 0.4)
    phr_a = [(0, 76, .5), (.5, 79, .5), (1, 81, .75), (2, 79, .25), (2.5, 76, .5), (3, 74, .5), (4, 76, 1), (5.5, 72, .5),
             (6, 74, .5), (6.5, 76, .5), (7, 69, 1)]
    phr_b = [(0, 81, .5), (.5, 84, .5), (1, 83, .5), (1.5, 81, .5), (2, 79, 1), (3.5, 77, .5), (4, 76, .5), (4.5, 77, .5),
             (5, 79, 1), (6.5, 76, .5), (7, 81, 1)]
    for start in range(8, CELLAR_BARS * 4 - 8, 16):
        for off, ph in ((0, phr_a), (8, phr_b)):
            for bt, m, d in ph:
                tr.note(lead, start + off + bt, d, m, 0.7, duty=0.25)
    return tr.render(0.15)


def theme_snow():
    """Белое поле: ми минор, 64 BPM. Холодный хор, редкие «колокольчики», ветер. Пусто и страшно."""
    tr = Track(64, 16)
    prog = ["E3", "C3", "A2", "B2"]
    for bar in range(16):
        r = n(prog[(bar // 2) % 4])
        tr.chord(choir, bar * 4, 4.3, [r + 12, r + 19, r + 24], 0.45)
        tr.note(pad, bar * 4, 4.3, r, 0.35)
        for k, m in enumerate((r + 31, r + 36, r + 34)):
            if (bar + k) % 3 == 0:
                tr.note(lambda f, dur: tri_note(f, dur) * np.exp(-np.linspace(0, 5, int(dur * SR))), bar * 4 + k * 1.33, 2.5, m, 0.35)
    L = tr.len
    tr.buf[:L] += bp(rng.normal(0, 1, L), 300, 1200) * (0.5 + 0.5 * np.sin(np.linspace(0, 9 * np.pi, L))) * 0.05
    return tr.render(0.6)


def _bell(f, dur):
    """Ледяной колокольчик: чистый тон с чуть расстроенным обертоном."""
    t = np.linspace(0, dur, int(dur * SR), endpoint=False)
    return (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2.76 * t)) * np.exp(-t * 2.2) * 0.6


def theme_source():
    """Исток Гнили: ре минор, 56 BPM. Гул из-под земли, колыбельная на расстроенных колокольчиках, капли."""
    tr = Track(56, 16)
    roots = ["D3", "D3", "A#2", "A2", "D3", "D#3", "A#2", "A2"]
    for bar in range(16):
        r = n(roots[bar % 8])
        tr.note(pad, bar * 4, 4.3, r - 12, 0.55)
        tr.chord(choir, bar * 4, 4.3, [r + 12, r + 15, r + 19], 0.22)
        tr.add(bar * 4, taiko(1.4), 0.32)            # земля «дышит»: два глухих удара, как сердце
        tr.add(bar * 4 + 0.45, taiko(1.0), 0.2)
    lull = [(0, "D5", 1), (1, "F5", 1), (2, "E5", 2), (4, "D5", 1), (5, "A4", 1), (6, "A#4", 2),
            (8, "D5", 1), (9, "F5", 1), (10, "G5", 2), (12, "F5", 1), (13, "E5", 1), (14, "C#5", 2)]
    for rep, start in enumerate((8, 40)):
        for b, name, d in lull:
            tr.note(_bell, start + b, d + 1.5, n(name), 0.5)
            tr.note(_bell, start + b + 0.06, d + 1.2, n(name) + 0.35, 0.18)   # расстроенная тень — Гниль подпевает
    for b, name, d in [(28, "A4", 4), (32, "A#4", 4), (36, "A4", 3), (58, "D5", 5)]:
        tr.note(flute, b, d, n(name), 0.35)
    for _ in range(26):                              # капли
        tr.note(_bell, rng.uniform(0, 62), 0.7, n("D6") + int(rng.integers(0, 4)) * 3, rng.uniform(0.05, 0.14))
    return tr.render(0.6)


def theme_dawn():
    """Исток очищен и карточка итогов: ре мажор, 72 BPM. Тёплая лютня и флейта — та же колыбельная, но в мажоре."""
    tr = Track(72, 16)
    prog = [["D3", "A3", "D4", "F#4"], ["G2", "D3", "G3", "B3"], ["B2", "F#3", "B3", "D4"], ["A2", "E3", "A3", "C#4"]]
    for bar in range(16):
        ch = [n(x) for x in prog[bar % 4]]
        for k, idx in enumerate([0, 1, 2, 3, 2, 1, 2, 1]):
            tr.note(pluck, bar * 4 + k * 0.5, 1.6, ch[idx], 0.5)
        tr.chord(pad, bar * 4, 4.2, ch[1:], 0.25)
        tr.note(bass, bar * 4, 3.6, ch[0] - 12, 0.4)
    tune = [(0, "D5", 1), (1, "F#5", 1), (2, "E5", 2), (4, "D5", 1), (5, "A4", 1), (6, "B4", 2),
            (8, "D5", 1), (9, "F#5", 1), (10, "G5", 2), (12, "F#5", 1), (13, "E5", 1), (14, "D5", 2)]
    for start, inst, v in ((16, flute, 0.55), (40, flute, 0.6)):
        for b, name, d in tune:
            tr.note(inst, start + b, d, n(name), v)
            tr.note(_bell, start + b, d + 1, n(name) + 12, 0.12)
    return tr.render(0.5)


def _brass(f, dur):
    """Мягкая синтетическая медь: пила, фильтр которой раскрывается после атаки."""
    L = int(dur * SR); t = np.arange(L) / SR
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5 * t) * np.clip((t - 0.25) / 0.3, 0, 1)
    ph = np.cumsum(f * vib) / SR
    x = 2 * (ph % 1) - 1 + 0.6 * (2 * ((ph * 1.004) % 1) - 1)
    k = np.clip(t / 0.07, 0, 1) * np.exp(-t * 1.6)
    return (lp(x, 700) * (1 - k * 0.6) + lp(x, 2600) * k) * env(L, a=0.02, d=0.2, s=0.7, r=0.12) * 0.13


def theme_credits():
    """Титры, «Три дезертира»: 104 BPM, ре минор. Три голоса плетут непрерывные шестнадцатые: щипок (Вальдер),
    чип-волна (Ярка) и медь (Эдрик), снизу бас и ломаный бит. Мелодия, гармония и рисунок свои."""
    tr = Track(104, 40)
    # аккорды по такту: ре минор 9, си-бемоль мажор 7, соль минор 9, ля 7 с пониженной ноной и т. д.
    chords = [[50, 57, 60, 64, 65], [46, 53, 57, 60, 62], [43, 50, 53, 57, 58], [45, 52, 55, 58, 61],
              [50, 57, 60, 64, 65], [41, 48, 52, 55, 57], [46, 53, 57, 60, 62], [45, 50, 52, 55, 61]]
    # рисунок перебора: группы 3+3+4+3+3, скачок через октаву в начале каждой группы
    order = [4, 2, 3, 7, 4, 2, 6, 3, 4, 1, 8, 5, 3, 6, 4, 2]
    counter = [1, 3, 2, 4, 6, 4, 3, 5, 2, 4, 7, 4, 5, 3, 2, 3]
    accent = {0, 3, 6, 10, 13}

    def tone(c, k):
        return c[k % 5] + 12 * (k // 5)

    for bar in range(40):
        c, b0 = chords[bar % 8], bar * 4
        quiet = 24 <= bar < 28 or bar >= 38
        second = bar >= 4 and not quiet
        for i in range(16):
            at, up = b0 + i / 4, i in accent
            tr.note(pluck, at, 0.6, tone(c, order[i]) + 12, 0.95 if up else 0.55, bright=0.7 if up else 0.3)
            if second:
                j = (i + 2) % 16                                        # второй голос идёт каноном на восьмую позже
                tr.note(lead, at, 0.22, tone(c, counter[j]) + 12, 0.34 if up else 0.17, duty=0.5)
        tr.chord(pad, b0, 4.2, c[1:], 0.16 if not quiet else 0.3)
        if bar >= 8 and not quiet:
            for bt, m, d in ((0, 0, .7), (.75, 12, .2), (1.5, 0, .5), (2.5, 7, .4), (3.25, 12, .2), (3.5, 0, .4)):
                tr.note(bass, b0 + bt, d, c[0] + m - (12 if c[0] > 45 else 0), 0.4)
            for k in ((0, 1.5, 2.5) if bar % 2 == 0 else (0, 0.75, 2.5, 3.25)):
                tr.add(b0 + k, kick(0.24), 0.55)
            for k in (1, 3):
                tr.add(b0 + k, snare(0.16), 0.4)
            for i in range(16):
                if i % 4 != 0:
                    tr.add(b0 + i / 4, hat(0.03), 0.3 if i % 4 == 2 else 0.13)
        if bar % 8 == 0 and bar >= 8:
            tr.add(b0, taiko(), 0.3)
    # тема: медь, потом флейта с колоколом, в конце вместе
    tune = [(0.5, 69, .5), (1, 74, 1.5), (2.75, 72, .5), (3.25, 69, 1.5), (5.5, 65, .5), (6, 67, 1.75),
            (8.5, 70, .5), (9, 69, .75), (10, 65, .5), (10.5, 62, 1.5), (12.5, 64, .5), (13, 67, .75), (14, 73, 1.7),
            (16.5, 74, .5), (17, 77, 1.5), (18.75, 76, .5), (19.25, 72, 1.5), (21, 69, .5), (21.5, 72, 1.75),
            (24, 74, .75), (25, 70, .5), (25.5, 69, 2), (28, 67, .75), (29, 64, .5), (29.5, 61, .5), (30, 62, 1.9)]
    for start, inst, up, v in ((32, _brass, 0, 1.0), (64, flute, 12, 0.75), (112, _brass, 0, 1.0), (112, flute, 12, 0.35)):
        for bt, m, d in tune:
            tr.note(inst, start + bt, d, m + up, v)
            if inst is flute:
                tr.note(_bell, start + bt, d + 0.5, m + 12, 0.07)
    return tr.render(0.3)


def sfx_snow_step():
    """Хруст снега под ногой."""
    L = int(0.16 * SR); t = np.arange(L) / SR
    x = np.zeros(L)
    for k in range(10):
        st = rng.uniform(0, 0.08); m = t >= st
        x[m] += bp(rng.normal(0, 1, L), 1500, 6000)[m] * np.exp(-(t[m] - st) * 120) * rng.uniform(0.3, 1)
    return x * 0.5 + lp(rng.normal(0, 1, L), 500) * np.exp(-t * 30) * 0.3


def sfx_snow_crack():
    """Наст трещит: сухой треск со скрипом."""
    L = int(0.35 * SR); t = np.arange(L) / SR
    return _crack(L, 0.0, 900, 4000, 40) * 0.8 + np.sin(2 * np.pi * (300 + 200 * t) * t) * np.exp(-t * 12) * 0.08


def sfx_snow_fall():
    """Провалился: глухой «вумф» и осыпь."""
    L = int(0.9 * SR); t = np.arange(L) / SR
    whump = lp(rng.normal(0, 1, L), 220) * np.exp(-t * 7) * 1.4
    pour = bp(rng.normal(0, 1, L), 800, 3000) * np.exp(-((t - 0.25) ** 2) / 0.04) * 0.3
    return whump + pour


def sfx_wind_loop(dur=6.0):
    L = int(dur * SR); t = np.arange(L) / SR
    x = bp(rng.normal(0, 1, L), 250, 900) * (0.6 + 0.4 * np.sin(2 * np.pi * t / dur * 2))
    x += bp(rng.normal(0, 1, L), 1200, 2400) * (0.5 + 0.5 * np.sin(2 * np.pi * t / dur * 3 + 1)) * 0.3
    fade = int(0.3 * SR)
    x[:fade] = x[:fade] * np.linspace(0, 1, fade) + x[-fade:] * np.linspace(1, 0, fade)
    return x[:-fade] * 0.5


def sfx_sweep():
    """Метла: шершавый взмах."""
    L = int(0.22 * SR); t = np.arange(L) / SR
    e = np.sin(np.pi * np.clip(t / 0.2, 0, 1)) ** 2
    return bp(rng.normal(0, 1, L), 2500, 9000) * e * 0.5


def sfx_splat():
    L = int(0.4 * SR)
    return _wet(L, 0.0, 0.2) * 0.9


def sfx_barrel():
    """Бочка лопается: треск клёпок, звон обруча, хлюп."""
    L = int(1.2 * SR); t = np.arange(L) / SR
    wood = _crack(L, 0.0, 400, 2500, 25) * 1.2
    ring = np.sin(2 * np.pi * 820 * t) * np.exp(-t * 5) * 0.12 + np.sin(2 * np.pi * 1310 * t) * np.exp(-t * 7) * 0.06
    goo = _wet(L, 0.12, 0.5) * 1.1
    return wood + ring + goo


def sfx_avalanche():
    """Лавина: нарастающий низкий гул, потом обвал."""
    L = int(3.4 * SR); t = np.arange(L) / SR
    swell = np.clip(t / 2.3, 0, 1) ** 2 * np.exp(-np.maximum(t - 2.4, 0) * 2.2)
    x = lp(rng.normal(0, 1, L), 140) * swell * 2.2 + bp(rng.normal(0, 1, L), 300, 1500) * swell * 0.4
    crash = np.zeros(L); i = int(2.3 * SR)
    fall = sfx_snow_fall(); crash[i:i + len(fall)] += fall[:L - i] * 1.2
    return x + crash


def sfx_wind_gust():
    """Порыв ветра: свистящий взлёт и спад."""
    L = int(2.4 * SR); t = np.arange(L) / SR
    e = np.sin(np.pi * np.clip(t / 2.3, 0, 1)) ** 2
    return (bp(rng.normal(0, 1, L), 400, 1400) * 0.8 + bp(rng.normal(0, 1, L), 1800, 3200) * 0.35) * e


def theme_joy():
    """Площадь перед речью: парад по приказу. Соль минор, 84 BPM: строевой барабан, гул хора,
    заводная шкатулка улыбается в мажоре, а под ней минор. Каждые восемь тактов завод кончается."""
    tr = Track(84, 24)
    prog = [("G1", "G3 A#3 D4"), ("G1", "G3 A#3 D4"), ("D#2", "G3 A#3 D#4"), ("D2", "F#3 A3 D4"),
            ("C2", "G3 C4 D#4"), ("G1", "G3 A#3 D4"), ("G#1", "G#3 C4 D#4"), ("D2", "F#3 C4 D4")]
    box = [(0, "D5", .5), (.5, "G5", .5), (1, "B5", 1), (2.5, "A5", .5), (3, "G5", 1), (4, "D5", .5), (4.5, "G5", .5), (5, "A#5", 1.5),
           (8, "D#5", .5), (8.5, "G5", .5), (9, "A#5", 1), (10.5, "A5", .5), (11, "G5", .5), (12, "F#5", 1), (13, "A5", .5), (13.5, "D5", 1.5),
           (16, "C5", .5), (16.5, "D#5", .5), (17, "G5", 1), (18.5, "F5", .5), (19, "D#5", .5), (20, "D5", 1), (21, "B5", 1.5),
           (24, "C6", .5), (24.5, "G#5", .5), (25, "D#5", 1.5)]
    for bar in range(24):
        root, up = prog[bar % 8]; b0, up = bar * 4, [n(x) for x in up.split()]
        tr.chord(choir, b0, 4.2, up, 0.5 if bar >= 8 else 0.3)
        tr.note(bass, b0, 1.2, n(root) + 12, 0.5); tr.note(bass, b0 + 2, 0.8, n(root) + 12, 0.4)
        tr.add(b0, taiko(), 0.5); tr.add(b0 + 2, taiko(), 0.3)
        if bar >= 4:                                              # строевая дробь
            for bt, v in ((1, .3), (1.5, .14), (1.75, .16), (3, .3), (3.25, .12), (3.5, .16), (3.75, .22)):
                tr.add(b0 + bt, snare(0.12), v)
    for rep in range(3):
        for bt, name, d in box:
            tr.note(_bell, rep * 32 + bt, d + 0.8, n(name), 0.3)
            if rep == 2:
                tr.note(_bell, rep * 32 + bt, d + 0.4, n(name) - 13, 0.07)     # вторая шкатулка, расстроенная
        for k, m in enumerate((86, 85, 82, 78, 73)):              # завод кончается: ноты всё реже и ниже
            tr.note(_bell, rep * 32 + 28 + k * 0.45 + k * k * 0.09, 1.2, m, 0.2 - k * 0.02)
    return tr.render(0.4)


def _organ(f, dur):
    """Ярмарочный орган: трубы октавами и квинтой, частая дрожь."""
    L = int(dur * SR); t = np.arange(L) / SR
    x = sum(g * np.sin(2 * np.pi * f * h * t) for h, g in ((1, 1), (2, .6), (3, .35), (4, .3), (6, .12)))
    return np.tanh(x * 0.9) * (1 + 0.18 * np.sin(2 * np.pi * 7 * t)) * env(L, a=0.008, d=0.08, s=0.8, r=0.04) * 0.13


def _fuzz(f, dur):
    """Перегруженный бас-риф: пила с квинтой через насыщение."""
    L = int(dur * SR); t = np.arange(L) / SR
    x = np.tanh((saw(f, t) + 0.7 * saw(f * 1.498, t) + 0.5 * saw(f * 2.005, t)) * 2.2)
    return lp(x, 2200) * env(L, a=0.003, d=0.1, s=0.7, r=0.03) * 0.17


def theme_inq():
    """Бой с Инквизитором Счастья: до-диез минор гармонический, 148 BPM. Взбесившаяся ярмарка:
    перегруженный риф, ярмарочное «ум-па», орган с хохочущими хроматическими пассажами."""
    tr = Track(148, 40)
    prog = [("C#2", (0, 3, 7)), ("C#2", (0, 3, 7)), ("A1", (0, 4, 7)), ("G#1", (0, 4, 10)),
            ("C#2", (0, 3, 7)), ("F#1", (0, 3, 7)), ("D2", (0, 4, 7)), ("G#1", (0, 4, 10))]
    tune = [(0, "C#5", .5), (.5, "D#5", .5), (1, "E5", 1), (2, "C#5", .5), (2.5, "E5", .5), (3, "G#5", 1),
            (4, "A5", .5), (4.5, "G#5", .5), (5, "G5", .5), (5.5, "G#5", 1), (7, "E5", 1),
            (8, "C#5", .5), (8.5, "E5", .5), (9, "A5", 1), (10, "G#5", .5), (10.5, "F#5", .5), (11, "E5", 1), (12, "D#5", 1), (13, "C5", 1), (14, "G#4", 1.5),
            (16, "C#5", .5), (16.5, "D#5", .5), (17, "E5", 1), (18, "G#5", .5), (18.5, "C#6", 1), (20, "B5", .5), (20.5, "A5", .5), (21, "F#5", 1), (22, "A5", 1.5),
            (24, "D5", .5), (24.5, "F#5", .5), (25, "A5", 1), (26, "D6", 1), (27, "C#6", .5), (27.5, "C6", 2), (30, "G#5", 1.5)]
    for bar in range(40):
        root, iv = prog[bar % 8]; r, b0 = n(root), bar * 4
        calm = 24 <= bar < 28                                     # передышка: только шкатулка и шаги, потом удар
        if calm:
            tr.note(bass, b0, 3.8, r + 12, 0.3); tr.chord(choir, b0, 4.1, [r + 36 + i for i in iv], 0.25)
            tr.add(b0, taiko(), 0.5); tr.add(b0 + 2.5, taiko(), 0.3)
        else:
            for bt, k, d in ((0, 0, .4), (.5, 0, .2), (.75, 0, .2), (1, 12, .4), (1.5, 0, .4), (2, 0, .4), (2.5, 0, .2), (2.75, 0, .2), (3, 13 if bar % 2 else 10, .4), (3.5, 7, .4)):
                tr.note(_fuzz, b0 + bt, d, r + k + 12, 0.62)
            for k in (1, 2, 3, 4):                                # «па» на слабую долю
                tr.chord(_organ, b0 + k - 0.5, 0.2, [r + 36 + i - (12 if r + 36 + i > 72 else 0) for i in iv], 0.3)
            for k in (0, .75, 2, 2.5):
                tr.add(b0 + k, kick(0.22), 0.5)
            for k in (1, 3):
                tr.add(b0 + k, snare(0.2), 0.7)
            for i in range(8):
                tr.add(b0 + i / 2, hat(0.04, open_=i % 4 == 3), 0.4 if i % 2 else 0.25)
        if bar % 8 == 7:                                          # сбивка
            for i in range(8):
                tr.add(b0 + 2 + i / 4, snare(0.1), 0.25 + i * 0.05)
        if bar % 8 == 0 and bar:
            tr.add(b0, taiko(), 0.9)
    for start, inst, up, v in ((16, _organ, 0, 0.95), (48, _organ, 0, 0.95), (80, lead, 12, 0.6), (112, _organ, 0, 1.0), (112, lead, 12, 0.35), (128, _organ, 0, 1.0)):
        for bt, name, d in tune:
            if start + bt >= 160 or (start == 48 and bt >= 32) or (start == 80 and bt >= 16) or (start == 112 and bt >= 16):
                continue
            tr.note(inst, start + bt, d * 0.92, n(name) + up, v)
    for bt, name, d in tune[:20]:                                 # в передышке тему играет шкатулка
        tr.note(_bell, 96 + bt, d + 0.5, n(name) + 12, 0.28)
    for b0 in (12, 44, 76, 108, 156):                             # «ха-ха-ха»: орган хохочет вниз по полутонам
        for k in range(8):
            tr.note(_organ, b0 + 2 + k / 4, 0.16, 85 - k * 2 + (k % 2) * 3, 0.55)
    x = tr.render(0.16)
    return np.tanh(x / x.std() * 0.2)                             # прижать пики барабанов: громкость наравне с другими боями


def sfx_laugh():
    """Хохот Инквизитора: пять «ха» с формантой «а», каждое ниже предыдущего."""
    L = int(1.7 * SR); out = np.zeros(L)
    for k in range(6):
        f0 = 300 * 2 ** (-k * 1.6 / 12); d = int(0.17 * SR); t = np.arange(d) / SR
        src = saw(f0 * (1 - 0.25 * t / 0.17), t) * 0.8 + rng.normal(0, 1, d) * 0.5
        v = bp(src, 650, 1000) * 1.5 + bp(src, 1100, 1500) * 0.9 + bp(src, 2400, 3000) * 0.3
        i = int((0.04 + k * 0.235) * SR)
        out[i:i + d] += v * np.minimum(1, t / 0.015) * np.exp(-t * 13) * (1 - k * 0.07)
    return out


def build():
    music = {"m_title": theme_title, "m_forest": theme_forest, "m_battle": theme_battle,
             "m_campfire": theme_campfire, "m_bottles": theme_bottles,
             "m_city": theme_city, "m_boss": theme_boss, "m_bazaar": theme_bazaar, "m_fortress": theme_fortress,
             "m_cellar": theme_cellar, "m_snow": theme_snow, "m_source": theme_source, "m_dawn": theme_dawn,
             "m_joy": theme_joy, "m_inq": theme_inq, "m_credits": theme_credits}
    import sys
    only = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--only=")), None)
    if only:   # перегенерировать только указанные файлы
        for name in only:
            fn = music.get(name)
            if fn:
                write_mp3(fn(), name, quality=5)
    elif "--sfx" not in sys.argv:
        for name, fn in music.items():
            write_mp3(fn(), name, quality=5)
    sfx = {"s_swing": sfx_swing, "s_swing_heavy": lambda: sfx_swing(True), "s_hit": sfx_hit_flesh,
           "s_metal": sfx_hit_metal, "s_chop": sfx_chop, "s_timber": sfx_timber, "s_fart": sfx_fart, "s_plop": sfx_plop, "s_pickup": sfx_pickup, "s_trip": sfx_trip, "s_sizzle": sfx_sizzle, "s_hit_heavy": sfx_hit_heavy, "s_gore": sfx_gore, "s_step": sfx_step, "s_dodge": sfx_dodge, "s_glass": sfx_glass,
           "s_splash": sfx_splash, "s_levelup": sfx_levelup, "s_growl": sfx_wolf_growl, "s_yelp": sfx_wolf_yelp,
           "s_groan": sfx_groan, "s_hurt": sfx_hurt, "s_death": sfx_death, "s_click": sfx_click,
           "s_rage": sfx_rage, "s_fire": sfx_fire_loop, "s_heal": sfx_heal, "s_throw": lambda: sfx_swing() * 0.6}
    sfx.update({"s_crowd": sfx_crowd_loop, "s_door": sfx_door, "s_snow_step": sfx_snow_step, "s_snow_crack": sfx_snow_crack,
                "s_snow_fall": sfx_snow_fall, "s_wind": sfx_wind_loop, "s_sweep": sfx_sweep, "s_splat": sfx_splat, "s_barrel": sfx_barrel,
                "s_avalanche": sfx_avalanche, "s_wind_gust": sfx_wind_gust,
                "s_laugh": sfx_laugh})
    for name, fn in sfx.items():
        if only and name not in only:
            continue
        write_mp3(fn(), name, quality=4)


if __name__ == "__main__":
    build()
    print("audio ok")
