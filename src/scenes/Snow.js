import Phaser from 'phaser';
import { txt, Dialogue } from '../systems/ui.js';
import { audio } from '../systems/audio.js';
import { save } from '../systems/save.js';
import { playLines } from '../systems/script.js';
import { HERO_IDS } from '../data/heroes.js';
import { originY, frameOf } from '../data/spriteFrames.js';
import { SNOW } from '../data/texts.js';

// Глава VI: Белое поле. Идёшь на север по снегу и читаешь его под ногами:
//  наст (серый, блестит) держит — можно идти во весь рост;
//  рыхлый снег (белый, пухлый) — только на коленях, иначе провалишься;
//  пустота под снегом (синие ямки) — только ползком.
// Буран: сверху сходят лавины — переждать можно только за камнем (в его тени, ниже по склону).
// Значит, перебежки от укрытия к укрытию, пока гудит следующая. Порывы ветра сносят вбок (пригнись),
// впереди открываются трещины (обойди или перепрыгни Пробелом). Туры с кострами — точки возврата.

const W = 480, H = 2000;
const X0 = 40, X1 = 440;                 // где можно ходить (по краям — мёртвый лес)
const CELL = 16;
const CAIRNS = [{ x: 240, y: 1915 }, { x: 190, y: 1340 }, { x: 290, y: 760 }];
const GOAL_Y = 200;                      // дошёл сюда — конец поля
const SPRING = { x: 240, y: 110 };       // родник Гнили

// Стойки: скорость, насколько герой «утонул» в снегу (доля роста), темп шагов
export const STANCES = [
  { name: 'Идти', speed: 64, sink: 0.06, step: 380, anim: 1 },
  { name: 'На коленях', speed: 34, sink: 0.36, step: 560, anim: 0.7 },
  { name: 'Ползком', speed: 19, sink: 0.6, step: 760, anim: 0.45 },
];
export const ZONES = ['наст', 'рыхлый', 'пустота'];
// Как быстро трещит наст: [стойка][зона] в долях шкалы за секунду (0 — безопасно)
const RISK = [[0, 1.6, 3.4], [0, 0, 1.8], [0, 0, 0]];
const AVA_EVERY = [[10000, 12500], [8000, 10000], [6500, 8500]];   // как часто сходят лавины
const AVA_WARN = 2300;                   // сколько гудит перед сходом
const AVA_SPEED = 300;                   // скорость снежной стены, пикс/с
const CREVASSE_EVERY = [[3600, 5000], [2400, 3400], [1700, 2600]];
const GUST_EVERY = [[6500, 8500], [5000, 7000], [3800, 5500]];
const GUST_PUSH = 95;                    // насколько сильно сносит ветер (во весь рост)
const JUMP_MS = 480;
// Доля наста / рыхлого / пустоты на каждом отрезке (дальше — опаснее)
const MIX = [[0.55, 0.33], [0.42, 0.35], [0.32, 0.36]];

export class SnowScene extends Phaser.Scene {
  constructor() { super('Snow'); }

  init(data) {
    this.saveData = data.save;
    this.heroId = this.saveData.hero;
    this.stance = 0; this.risk = 0;
    this.busy = true; this.done = false; this.lastCairn = 0;
    this.stats = { falls: 0, buried: 0, t0: 0 };
    this.trail = []; this.nextStep = 0; this.nextCrackSay = 0;
    this.ava = null; this.nextAva = 0; this.shelters = [];
    this.crevasses = []; this.nextCrevasse = 0; this.gust = null; this.nextGust = 0;
    this.jumpUntil = 0; this.nextJump = 0; this.stuckUntil = 0;
  }

  create() {
    this.sfx = (k, o) => audio(this.game).sfx(k, o);
    audio(this.game).music('m_snow', this, 2500);
    this.wind = this.sound.add('s_wind', { loop: true, volume: 0.35 });
    this.wind.play();
    this.events.once('shutdown', () => this.wind?.stop());

    this.buildField();
    this.buildActors();
    this.buildHud();
    this.dialogue = new Dialogue(this);

    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = this.input.keyboard.addKeys({ up: K.W, down: K.S, left: K.A, right: K.D, up2: K.UP, down2: K.DOWN, left2: K.LEFT, right2: K.RIGHT });
    this.input.keyboard.on('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Enter') { if (this.dialogue.active) this.dialogue.next(); else if (e.code === 'Space') this.jump(); return; }
      const map = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 };
      if (e.code in map) this.setStance(map[e.code]);
      if (e.code === 'KeyQ') this.setStance(this.stance - 1);
      if (e.code === 'KeyE') this.setStance(this.stance + 1);
    });
    this.input.on('wheel', (_p, _o, _dx, dy) => this.setStance(this.stance + Math.sign(dy)));

    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.cameras.main.fadeIn(1200, 255, 255, 255);
    window.snowScene = this;   // для автотестов

    const again = this.saveData.flags.snowDone;
    this.time.delayedCall(900, () => playLines(this.dialogue, this.heroId, again ? SNOW.again : SNOW.intro, () => {
      this.showRulesNote();
      this.busy = false;
      this.stats.t0 = this.time.now;
      this.nextAva = this.time.now + 6000;             // первая лавина — когда дочитаешь правила
      this.nextCrevasse = this.time.now + 5000;
      this.nextGust = this.time.now + 9000;
    }));
  }

  // ---------- ПОЛЕ ----------
  // Шум: гладкие «пятна» снега. 0 — наст, середина — рыхлый, 1 — пустота.
  buildNoise() {
    const rnd = new Phaser.Math.RandomDataGenerator(['white-field']);
    const lattice = (step) => {
      const cols = Math.ceil(W / step) + 2, rows = Math.ceil(H / step) + 2;
      const v = Array.from({ length: rows }, () => Array.from({ length: cols }, () => rnd.frac()));
      return (x, y) => {
        const gx = x / step, gy = y / step, ix = Math.floor(gx), iy = Math.floor(gy);
        const fx = gx - ix, fy = gy - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
        const a = v[iy][ix], b = v[iy][ix + 1], c = v[iy + 1][ix], d = v[iy + 1][ix + 1];
        return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
      };
    };
    const big = lattice(110), mid = lattice(52), small = lattice(26);
    this.gw = Math.ceil(W / CELL) + 1; this.gh = Math.ceil(H / CELL) + 1;
    this.grid = new Float32Array(this.gw * this.gh);
    for (let j = 0; j < this.gh; j++) {
      for (let i = 0; i < this.gw; i++) {
        const x = i * CELL, y = j * CELL;
        let v = big(x, y) * 0.55 + mid(x, y) * 0.3 + small(x, y) * 0.15;
        // у туров и у цели — всегда наст: там можно отдышаться
        for (const c of CAIRNS) { const d = Math.hypot(x - c.x, y - c.y); if (d < 70) v *= Math.min(1, Math.max(0, (d - 40) / 30)) ** 2; }
        if (y < GOAL_Y + 30) v *= Math.max(0, (y - GOAL_Y) / 30);
        this.grid[j * this.gw + i] = v;
      }
    }
    // Пороги по отрезкам — по квантилям шума, чтобы доли зон были ровно такими, как задумано
    const bounds = [H, CAIRNS[1].y, CAIRNS[2].y, GOAL_Y];
    this.segTh = MIX.map(([firm, loose], k) => {
      const vals = [];
      for (let j = 0; j < this.gh; j++) {
        const y = j * CELL;
        if (y > bounds[k] || y < bounds[k + 1]) continue;
        for (let i = 0; i < this.gw; i++) { const x = i * CELL; if (x >= X0 && x <= X1) vals.push(this.grid[j * this.gw + i]); }
      }
      vals.sort((a, b) => a - b);
      const q = (f) => vals[Math.min(vals.length - 1, Math.floor(vals.length * f))];
      return { y: (bounds[k] + bounds[k + 1]) / 2, t1: q(firm), t2: q(firm + loose) };
    });
  }

  noiseAt(x, y) {
    const gx = Phaser.Math.Clamp(x / CELL, 0, this.gw - 1.001), gy = Phaser.Math.Clamp(y / CELL, 0, this.gh - 1.001);
    const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, g = this.grid, w = this.gw;
    const a = g[j * w + i], b = g[j * w + i + 1], c = g[(j + 1) * w + i], d = g[(j + 1) * w + i + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  // Пороги плавно меняются от отрезка к отрезку — без резких швов
  thAt(y) {
    const s = this.segTh;
    if (y >= s[0].y) return s[0];
    for (let k = 0; k < s.length - 1; k++) {
      if (y <= s[k].y && y >= s[k + 1].y) {
        const f = (s[k].y - y) / (s[k].y - s[k + 1].y);
        return { t1: s[k].t1 + (s[k + 1].t1 - s[k].t1) * f, t2: s[k].t2 + (s[k + 1].t2 - s[k].t2) * f };
      }
    }
    return s[s.length - 1];
  }

  zoneAt(x, y) {
    const v = this.noiseAt(x, y), t = this.thAt(y);
    return v < t.t1 ? 0 : v < t.t2 ? 1 : 2;
  }

  buildField() {
    this.buildNoise();
    // Земля рисуется попиксельно: цвет зависит от зоны, на границах — кромка наста и тени ямок
    const tex = this.textures.createCanvas('snow_ground', W, H);
    const ctx = tex.getContext();
    const img = ctx.createImageData(W, H), px = img.data;
    const hash = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
    for (let y = 0; y < H; y++) {
      const t = this.thAt(y);
      for (let x = 0; x < W; x++) {
        const v = this.noiseAt(x, y), h = hash(x, y), o = (y * W + x) * 4;
        let r, g, b;
        if (v < t.t1) {                     // наст: серый, гладкий, блестит косыми бликами
          const k = (h - 0.5) * 10, gloss = Math.max(0, Math.sin((x - y * 0.7) * 0.045 + hash(Math.floor((x - y * 0.7) / 70), 3) * 6)) ** 24 * 18;
          r = 160 + k + gloss; g = 174 + k + gloss; b = 194 + k + gloss * 0.8;
          if (h > 0.988) { r = g = b = 255; }
          if (t.t1 - v < 0.014) { r -= 40; g -= 36; b -= 28; }      // кромка наста
        } else {                            // рыхлый: почти белый, мягкие бугры
          const bump = Math.sin(x * 0.21 + Math.sin(y * 0.13) * 2) * Math.sin(y * 0.19) * 5 + (h - 0.5) * 4;
          r = 240 + bump; g = 243 + bump; b = 250 + bump * 0.5;
          if (v >= t.t2) {                  // пустота: белый снег в синих ямках, к середине ямок больше и они крупнее
            const k = Math.min(1, (v - t.t2) / Math.max(0.05, 1 - t.t2) * 3);
            const cs = 9, cx = Math.floor(x / cs), cy = Math.floor(y / cs);
            const hx = hash(cx, cy * 1.7), hy = hash(cx * 2.3, cy);
            const dx = x - (cx + 0.2 + hx * 0.6) * cs, dy = y - (cy + 0.2 + hy * 0.6) * cs;
            const rad = 1.6 + k * 2.6;
            const d = Math.hypot(dx, dy * 1.3);
            if (d < rad) {
              const sh = 1 - d / rad, top = dy < 0 ? 1.25 : 0.8;    // верхний край ямки в тени
              r -= (60 + 40 * k) * sh * top; g -= (44 + 30 * k) * sh * top; b -= (16 + 10 * k) * sh * top;
            }
            r -= 14 * k; g -= 9 * k; b -= 2 * k;                  // общий голубоватый оттенок
            if (v - t.t2 < 0.012) { r -= 30; g -= 20; b -= 6; }   // тень по краю
          }
        }
        if (x < X0 || x > X1) { r *= 0.9; g *= 0.92; b *= 0.96; }   // край поля — сугробы у леса
        px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    tex.refresh();
    this.add.image(0, 0, 'snow_ground').setOrigin(0).setDepth(-10);
    this.prints = this.add.renderTexture(0, 0, W, H).setOrigin(0).setDepth(-9);   // следы

    // Мёртвый лес по краям: деревья в инее
    const rnd = new Phaser.Math.RandomDataGenerator(['frost']);
    for (let y = 30; y < H + 40; y += 34) {
      [rnd.between(0, 30), rnd.between(W - 30, W)].forEach((x) => {
        const key = `tree${rnd.between(0, 4)}`, ty = y + rnd.between(-10, 10), fl = rnd.frac() < 0.5;
        this.add.image(x, ty, key).setOrigin(0.5, 0.98).setDepth(ty).setTint(0x8a96a8).setFlipX(fl);
        // иней: та же крона, залитая белым, полупрозрачно поверх
        this.add.image(x, ty, key).setOrigin(0.5, 0.98).setDepth(ty + 0.1).setTintFill(0xeef4ff).setAlpha(0.55).setFlipX(fl);
      });
    }
    for (let i = 0; i < 40; i++) {           // камни из-под снега — только на насте
      const x = rnd.between(X0, X1), y = rnd.between(GOAL_Y, H - 20);
      if (this.zoneAt(x, y) === 0) this.add.image(x, y, `rock${rnd.between(0, 1)}`).setOrigin(0.5, 0.9).setTint(0xb8c4d4).setDepth(y);
    }

    // Туры с костерками — тепло и точка возврата
    CAIRNS.forEach((c) => {
      [[-10, 0], [8, 2], [-2, -8], [0, -16]].forEach(([dx, dy], i) => this.add.image(c.x + dx - 16, c.y + dy, `rock${i % 2}`)
        .setOrigin(0.5, 0.9).setTint(0xa8b2c0).setDepth(c.y + dy));
      this.add.image(c.x + 10, c.y, 'campfire').setScale(1.3).setDepth(c.y - 1);
      const g = this.add.image(c.x + 10, c.y - 4, 'glow').setScale(2.6).setTint(0xff8a2a).setAlpha(0.32).setBlendMode('ADD').setDepth(c.y + 1);
      this.tweens.add({ targets: g, scale: 2.9, alpha: 0.42, duration: 260, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.add.particles(c.x + 10, c.y - 4, 'px', {
        x: { min: -4, max: 4 }, speedY: { min: -40, max: -18 }, lifespan: { min: 300, max: 700 },
        scale: { start: 1.6, end: 0.2 }, tint: [0xffd070, 0xff8a2a, 0xd83a1a], blendMode: 'ADD', frequency: 30,
      }).setDepth(c.y);
    });

    // Конец поля: санный след, бочки и зелёный родник Гнили
    const g = this.add.graphics().setDepth(-8);
    g.fillStyle(0x8a98ac, 0.55).fillRect(0, 150, W, 3).fillRect(0, 168, W, 3);
    for (let x = 6; x < W; x += 22) g.fillStyle(0x9aa8bc, 0.5).fillRect(x, 157, 10, 6);
    g.fillStyle(0x0a2a14, 0.9).fillEllipse(SPRING.x, SPRING.y, 70, 26);
    g.fillStyle(0x3aa040, 0.9).fillEllipse(SPRING.x, SPRING.y - 2, 54, 18);
    g.fillStyle(0x9aff6a, 0.8).fillEllipse(SPRING.x - 6, SPRING.y - 4, 18, 6);
    this.add.image(SPRING.x, SPRING.y, 'glow').setScale(3.4).setTint(0x6aff4a).setAlpha(0.45).setBlendMode('ADD').setDepth(5);
    this.add.particles(SPRING.x, SPRING.y, 'px', {
      x: { min: -24, max: 24 }, speedY: { min: -26, max: -8 }, lifespan: 1600, scale: { start: 1.6, end: 0.4 },
      alpha: { start: 0.9, end: 0 }, tint: [0x9aff6a, 0x3aa040], blendMode: 'ADD', frequency: 60,
    }).setDepth(6);
    [[170, 130], [192, 126], [300, 132], [318, 140]].forEach(([x, y]) => this.add.image(x, y, 'barrel').setOrigin(0.5, 0.9).setDepth(y));

    // Позёмка и снег в воздухе
    this.drift = this.add.tileSprite(0, 0, this.scale.width, this.scale.height, 'fog1').setOrigin(0).setScrollFactor(0)
      .setDepth(6500).setTint(0xffffff).setAlpha(0.28);
    this.add.particles(0, 0, 'px', {
      x: { min: -20, max: this.scale.width + 60 }, y: -6, lifespan: 7000, speedY: { min: 16, max: 34 }, speedX: { min: -26, max: -6 },
      scale: { min: 0.6, max: 1.4 }, alpha: { min: 0.5, max: 0.95 }, tint: 0xf4f8ff, frequency: 35,
    }).setScrollFactor(0).setDepth(6600);
    this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0xdce8ff, 0.08).setOrigin(0).setScrollFactor(0).setDepth(6400);

    // Мелкие текстуры: кромка снега у тела, следы
    if (!this.textures.exists('snow_rim')) {
      const r = this.add.graphics();
      r.fillStyle(0x9aaac4, 0.55).fillEllipse(20, 7, 40, 10);
      r.fillStyle(0xf4f7fc, 1).fillEllipse(20, 5, 36, 8);
      r.fillStyle(0xffffff, 1).fillEllipse(17, 4, 20, 4);
      r.generateTexture('snow_rim', 40, 12); r.destroy();
      const p = this.add.graphics();
      p.fillStyle(0x7e90ac, 0.35).fillEllipse(4, 3, 7, 5);
      p.generateTexture('snow_print', 8, 6); p.destroy();
      const f = this.add.graphics();
      f.fillStyle(0x7e90ac, 0.22).fillEllipse(9, 4, 18, 8);
      f.generateTexture('snow_furrow', 18, 8); f.destroy();
    }
  }

  // ---------- ГЕРОИ ----------
  makeHero(key, x, y) {
    const s = this.add.sprite(x, y, key, 0).setOrigin(0.5, originY(key));
    s.play(`${key}_idle`);
    s.f = frameOf(key);
    s.gy = y;                               // «земля» под ногами (настоящая позиция)
    s.sinkNow = 0;
    s.rim = this.add.image(x, y, 'snow_rim').setOrigin(0.5, 0.6);
    return s;
  }

  buildActors() {
    const c = CAIRNS[0];
    this.player = this.makeHero(this.heroId, c.x, c.y - 30);
    this.mates = HERO_IDS.filter((id) => id !== this.heroId).map((id, i) => {
      const s = this.makeHero(id, c.x - 20 + i * 40, c.y);
      s.lag = 40 + 30 * i;                 // идут гуськом по следу героя, чуть в стороне
      s.side = i ? 24 : -24;
      return s;
    });
    this.crackG = this.add.graphics();
    this.avaG = this.add.graphics().setDepth(6300);
    this.avaFx = this.add.particles(0, 0, 'px', {
      x: { min: 0, max: W }, y: { min: -4, max: 6 }, speedY: { min: 60, max: 180 }, speedX: { min: -30, max: 30 }, lifespan: 500,
      scale: { start: 2.6, end: 0.8 }, tint: [0xffffff, 0xdde8f8], frequency: 12, quantity: 4, emitting: false,
    }).setDepth(6301);
    this.buildShelters();
  }

  // Камни-укрытия вдоль пути: тень под камнем (ниже по склону) — там лавина не достанет
  buildShelters() {
    const rnd = new Phaser.Math.RandomDataGenerator(['shelter']);
    for (let y = H - 150; y > GOAL_Y + 60; y -= rnd.between(120, 160)) {
      const n = rnd.between(2, 3);
      for (let i = 0; i < n; i++) {
        const x = Phaser.Math.Clamp(X0 + 30 + ((i + rnd.frac() * 0.8) / n) * (X1 - X0 - 60), X0 + 30, X1 - 30);
        const yy = y + rnd.between(-30, 30);
        if (CAIRNS.some((c) => Math.hypot(c.x - x, c.y - yy) < 70)) continue;
        const w = rnd.between(30, 42);
        // тень-укрытие на снегу
        const shade = this.add.ellipse(x, yy + 18, w + 6, 30, 0x6a80a8, 0.28).setDepth(-8);
        // сам камень: два-три валуна, тонированные инеем
        [[-w / 4, 2, 1.5], [w / 5, 0, 1.7], [0, -6, 1.3]].forEach(([dx, dy, sc], k) => this.add.image(x + dx, yy + dy, `rock${(k + i) % 2}`)
          .setOrigin(0.5, 0.9).setScale(sc).setTint(0x9aa6b8).setDepth(yy + dy));
        // иней поверх камней — чтобы не зеленели мхом посреди снега
        [[-w / 4, 2, 1.5], [w / 5, 0, 1.7], [0, -6, 1.3]].forEach(([dx, dy, sc], k) => this.add.image(x + dx, yy + dy, `rock${(k + i) % 2}`)
          .setOrigin(0.5, 0.9).setScale(sc).setTintFill(0xe8eef8).setAlpha(0.45).setDepth(yy + dy + 0.1));
        this.shelters.push({ x, y: yy, w, shade });
      }
    }
  }

  inShelter(x, y) { return this.shelters.some((s) => Math.abs(x - s.x) < s.w / 2 + 4 && y - s.y > 2 && y - s.y < 36); }

  // Поставить спрайт «в снег»: сдвинуть вниз и срезать то, что под снегом
  placeInSnow(s, sinkFrac, fall = 0) {
    const body = s.f.feet - 22;            // рост персонажа в кадре
    const target = Math.min(s.f.feet, body * sinkFrac + fall);
    s.sinkNow += (target - s.sinkNow) * 0.25;
    const k = Math.round(s.sinkNow);
    s.y = s.gy + k;
    s.setCrop(0, 0, s.f.w, Math.max(0, s.f.feet - k));
    s.setDepth(s.gy);
    s.rim.setPosition(s.x, s.gy).setDepth(s.gy + 0.5).setScale(sinkFrac > 0.5 ? 1.25 : 1, 1).setVisible(k < s.f.feet - 2);
  }

  setStance(i) {
    i = Phaser.Math.Clamp(i, 0, 2);
    if (i === this.stance || this.busy || this.done || this.jumping()) return;
    this.stance = i;
    this.stanceUntil = this.time.now + 180;   // присесть/встать — не мгновенно
    this.sfx('s_snow_step', { volume: 0.5, rate: 0.7 });
    this.drawStancePanel();
  }

  jumping() { return this.time.now < this.jumpUntil; }
  stuck() { return this.time.now < this.stuckUntil; }

  // Прыжок через трещину: только во весь рост и только с твёрдого
  jump() {
    if (this.busy || this.done || this.stance !== 0 || this.jumping() || this.stuck() || this.time.now < this.nextJump) return;
    this.jumpUntil = this.time.now + JUMP_MS;
    this.nextJump = this.time.now + JUMP_MS + 350;
    this.sfx('s_dodge', { volume: 0.5 });
  }

  // ---------- ЦИКЛ ----------
  update(time, delta) {
    const dt = Math.min(0.05, delta / 1000), p = this.player, cam = this.cameras.main;
    const gustNow = this.gust && time > this.gust.at && time < this.gust.until;
    this.drift.tilePositionX = cam.scrollX + time * 0.03 - (gustNow ? this.gust.dir * time * 0.35 : 0);
    this.drift.tilePositionY = cam.scrollY * 1.1 - time * 0.01;
    this.drift.setAlpha(gustNow ? 0.55 : 0.28);

    let moving = false;
    const st = STANCES[this.stance];
    const free = !this.busy && !this.done && !this.dialogue.active;
    if (free && !this.stuck() && time > (this.stanceUntil || 0)) {
      const k = this.keys;
      let vx = 0, vy = 0;
      if (k.left.isDown || k.left2.isDown) vx -= 1;
      if (k.right.isDown || k.right2.isDown) vx += 1;
      if (k.up.isDown || k.up2.isDown) vy -= 1;
      if (k.down.isDown || k.down2.isDown) vy += 1;
      if (vx || vy) {
        const l = Math.hypot(vx, vy), sp = st.speed * (this.jumping() ? 1.35 : 1);
        p.x += (vx / l) * sp * dt;
        p.gy += (vy / l) * sp * dt;
        if (vx) p.setFlipX(vx < 0);
        moving = true;
      }
    }
    // порыв ветра сносит вбок: во весь рост — сильно, на коленях — слабее, ползком — почти нет
    if (free && gustNow && !this.stuck()) p.x += this.gust.dir * GUST_PUSH * [1, 0.45, 0.12][this.stance] * dt;
    p.x = Phaser.Math.Clamp(p.x, X0, X1);
    p.gy = Phaser.Math.Clamp(p.gy, GOAL_Y - 20, H - 12);

    p.play(`${p.texture.key}_${moving ? 'walk' : 'idle'}`, true);
    p.anims.timeScale = moving ? st.anim * (this.jumping() ? 1.6 : 1) : 1;
    if (moving && !this.jumping()) this.stepFx(time, p, st);

    if (free) {
      this.updateRisk(dt, time, moving);
      this.updateAvalanche(time);
      this.updateCrevasses(time);
      this.updateGust(time);
    }
    if (!this.fallAnim) {
      this.placeInSnow(p, st.sink);
      if (this.jumping()) {                 // в прыжке — над снегом
        const k = 1 - (this.jumpUntil - time) / JUMP_MS;
        p.y = p.gy - Math.sin(Math.PI * k) * 18;
        p.setCrop(0, 0, p.f.w, p.f.feet); p.rim.setVisible(false);
      }
    }
    this.updateMates(moving);
    this.drawCracks();
    this.drawAvalanche(time);
    this.updateHud();

    if (free && p.gy < GOAL_Y) this.finish();
  }

  stepFx(time, p, st) {
    if (time < this.nextStep) return;
    this.nextStep = time + st.step;
    this.sfx('s_snow_step', { volume: [0.45, 0.32, 0.22][this.stance], vary: 0.3 });
    const key = this.stance === 2 ? 'snow_furrow' : 'snow_print';
    this.prints.draw(key, p.x - 4 + (this.stance ? 0 : (this.trail.length % 2 ? 4 : -4)), p.gy - 2);
  }

  updateRisk(dt, time, moving) {
    const p = this.player;
    // след для спутников
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.gy) > 2) {
      this.trail.push({ x: p.x, y: p.gy, s: this.stance });
      if (this.trail.length > 400) this.trail.shift();
    }
    // тур с костром: точка возврата и короткая передышка — обвал замирает
    const ci = CAIRNS.findIndex((c, i) => i > this.lastCairn && p.gy < c.y + 10);
    if (ci > 0) {
      this.lastCairn = ci;
      this.sfx('s_heal', { volume: 0.5 });
      this.note(SNOW.cairn, '#ffd8a0');
    }
    if (this.jumping() || this.stuck()) return;

    // наст: трещит, если стойка тяжелее, чем держит снег
    const zone = this.zoneAt(p.x, p.gy);
    const rate = RISK[this.stance][zone];
    if (rate > 0) this.risk += rate * dt * (moving ? 1 : 0.5);
    else this.risk = Math.max(0, this.risk - dt * 1.4);
    if (rate > 0 && time > this.nextCrackSay) {
      this.nextCrackSay = time + 700;
      this.sfx('s_snow_crack', { volume: 0.4 + this.risk * 0.5, vary: 0.3 });
      if (this.risk > 0.3) this.say(this.player, Phaser.Utils.Array.GetRandom(SNOW.crack), '#ff9a8a');
    }
    if (this.risk >= 1) this.fall();
  }

  // ---------- ЛАВИНЫ ----------
  // Сначала гул и тень сверху, потом снежная стена проходит по всему экрану сверху вниз.
  updateAvalanche(time) {
    const p = this.player, cam = this.cameras.main;
    if (!this.ava && time > this.nextAva && p.gy - GOAL_Y > 120) {
      this.ava = { warnUntil: time + AVA_WARN, y: null, hit: false };
      this.note('ЛАВИНА! Прячься за камень!', '#ff9a8a', 1800);
      this.sfx('s_avalanche', { volume: 0.9 });
      cam.shake(AVA_WARN, 0.003);
    }
    // пока гудит и идёт лавина — тени-укрытия подсвечены
    const pulse = this.ava ? 0.35 + 0.25 * Math.sin(time * 0.012) : 0.28;
    this.shelters.forEach((h) => h.shade.setFillStyle(this.ava ? 0x9ad0ff : 0x6a80a8, pulse));
    if (!this.ava) return;
    const a = this.ava;
    if (time < a.warnUntil) return;
    if (a.y === null) { a.y = cam.scrollY - 30; this.avaFx.emitting = true; cam.shake(900, 0.008); }
    a.y += AVA_SPEED * this.game.loop.delta / 1000;
    this.avaFx.setPosition(0, a.y);
    // стена прошла по герою: укрылся — цел, нет — сбило и засыпало
    if (!a.hit && a.y > p.gy - 40) {
      a.hit = true;
      if (this.inShelter(p.x, p.gy)) { this.say(p, 'Пронесло...', '#bfe0ff', 1400); }
      else this.buried();
    }
    if (a.y > cam.scrollY + this.scale.height + 60) {
      this.ava = null; this.avaFx.emitting = false; this.avaG.clear();
      const seg = p.gy > CAIRNS[1].y ? 0 : p.gy > CAIRNS[2].y ? 1 : 2;
      this.nextAva = time + Phaser.Math.Between(...AVA_EVERY[seg]);
    }
  }

  drawAvalanche(time) {
    const g = this.avaG, cam = this.cameras.main, a = this.ava;
    g.clear();
    if (!a) return;
    if (a.y === null) {                     // предупреждение: сверху темнеет и пульсирует
      const k = 1 - (a.warnUntil - time) / AVA_WARN;
      g.fillStyle(0xffffff, 0.12 + 0.18 * k * (0.6 + 0.4 * Math.sin(time * 0.02)));
      g.fillRect(0, cam.scrollY, W, 40 + 30 * k);
      return;
    }
    g.fillStyle(0xf4f8ff, 0.92);
    g.beginPath(); g.moveTo(0, cam.scrollY - 40);
    g.lineTo(W, cam.scrollY - 40);
    for (let x = W; x >= 0; x -= 10) g.lineTo(x, a.y + Math.sin(x * 0.09 + time * 0.02) * 8 + Math.sin(x * 0.31) * 5);
    g.closePath(); g.fillPath();
    g.fillStyle(0xc8d6ec, 0.7);
    for (let x = 0; x < W; x += 10) g.fillRect(x, a.y - 14 + Math.sin(x * 0.09 + time * 0.02) * 8, 10, 6);
  }

  // Сбило лавиной: отбросило вниз по склону и засыпало по уши
  buried() {
    const p = this.player;
    this.stats.buried++;
    this.risk = 0;
    this.stuckUntil = this.time.now + 1700;
    this.fallAnim = true;
    this.sfx('s_snow_fall', { volume: 1 });
    this.cameras.main.flash(300, 255, 255, 255);
    const to = Math.min(H - 12, p.gy + 70);
    this.tweens.addCounter({ from: 0, to: 1, duration: 450, ease: 'Quad.out', onUpdate: (tw) => {
      p.gy = Phaser.Math.Linear(p.gy, to, tw.getValue() * 0.3);
      p.sinkNow = tw.getValue() * p.f.feet * 0.85; this.placeInSnowRaw(p);
    } });
    const mate = Phaser.Utils.Array.GetRandom(this.mates);
    this.time.delayedCall(600, () => this.say(mate, Phaser.Utils.Array.GetRandom(SNOW.buried), '#e8f0ff'));
    this.time.delayedCall(1600, () => { this.fallAnim = false; this.trail = []; });
    this.mates.forEach((m, i) => { m.gy = Math.min(H - 12, m.gy + 50); });
  }

  // ---------- ТРЕЩИНЫ ----------
  // Впереди открываются трещины: сначала тонкая линия, через секунду — чёрная щель. Обойди или перепрыгни (Пробел).
  updateCrevasses(time) {
    const p = this.player;
    if (time > this.nextCrevasse && p.gy - GOAL_Y > 200) {
      const seg = p.gy > CAIRNS[1].y ? 0 : p.gy > CAIRNS[2].y ? 1 : 2;
      this.nextCrevasse = time + Phaser.Math.Between(...CREVASSE_EVERY[seg]);
      const y = p.gy - Phaser.Math.Between(70, 150);
      // чаще — поперёк пути героя, иногда — в стороне
      const x = Phaser.Math.Clamp(p.x + Phaser.Math.Between(-90, 90), X0 + 24, X1 - 24);
      const w = Phaser.Math.Between(40, 70);
      const k = { x, y, w, h: 12, born: time, open: time + 1000, close: time + 9000, g: this.add.graphics().setDepth(y - 2), seed: Math.random() * 10 };
      this.crevasses.push(k);
      this.sfx('s_snow_crack', { volume: 0.5, rate: 0.8 });
    }
    this.crevasses = this.crevasses.filter((k) => {
      if (time > k.close || k.y > p.gy + 200) { k.g.destroy(); return false; }
      const g = k.g.clear();
      if (time < k.open) {                  // трещит: линия ширится
        const f = (time - k.born) / (k.open - k.born);
        g.lineStyle(1 + f * 2, 0x3a4a68, 0.5 + f * 0.5);
        g.beginPath(); g.moveTo(k.x - k.w / 2 * f, k.y);
        for (let i = -4; i <= 4; i++) g.lineTo(k.x + (k.w / 2) * f * (i / 4), k.y + Math.sin(i * 1.7 + k.seed) * 3);
        g.strokePath();
      } else {
        const life = Math.min(1, (time - k.open) / 250);
        g.fillStyle(0x7088a8, 1).fillEllipse(k.x, k.y + 1, k.w + 6, k.h * life + 6);
        g.fillStyle(0x0a1020, 1).fillEllipse(k.x, k.y + 2, k.w, k.h * life);
        // попал в щель (не в прыжке)
        if (!this.jumping() && !this.stuck() && ((p.x - k.x) / (k.w / 2)) ** 2 + ((p.gy - k.y) / (k.h / 2 + 2)) ** 2 < 1) this.fallIn(k);
      }
      return true;
    });
  }

  fallIn(k) {
    const p = this.player;
    this.stats.falls++;
    this.stuckUntil = this.time.now + 1300;
    this.risk = 0;
    this.sfx('s_snow_fall', { volume: 0.9 });
    this.cameras.main.shake(220, 0.01);
    const mate = Phaser.Utils.Array.GetRandom(this.mates);
    this.say(mate, Phaser.Utils.Array.GetRandom(SNOW.fall[mate.texture.key]), '#e8f0ff');
    this.fallAnim = true;
    this.tweens.addCounter({ from: 0, to: 1, duration: 300, ease: 'Quad.in', onUpdate: (tw) => { p.sinkNow = tw.getValue() * p.f.feet * 0.8; this.placeInSnowRaw(p); } });
    // друзья выдёргивают на ближний (южный) край
    this.time.delayedCall(1200, () => { p.gy = k.y + k.h / 2 + 6; p.sinkNow = p.f.feet * 0.6; this.fallAnim = false; });
  }

  // ---------- ВЕТЕР ----------
  updateGust(time) {
    if (!this.gust && time > this.nextGust) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      this.gust = { dir, at: time + 1100, until: time + 1100 + 1700 };
      this.note(dir > 0 ? 'Порыв ветра  → → →  пригнись!' : 'пригнись!  ← ← ←  Порыв ветра', '#ffffff', 1300);
      this.sfx('s_wind_gust', { volume: 0.9 });
    }
    if (this.gust && time > this.gust.until) {
      this.gust = null;
      const seg = this.player.gy > CAIRNS[1].y ? 0 : this.player.gy > CAIRNS[2].y ? 1 : 2;
      this.nextGust = time + Phaser.Math.Between(...GUST_EVERY[seg]);
    }
    this.wind.setVolume(this.gust && time > this.gust.at ? 0.8 : 0.35);
  }

  updateMates(heroMoving) {
    // каждый спутник идёт по следу героя, отставая на s.lag пикселей пути
    this.mates.forEach((s) => {
      let want = null, dist = 0;
      for (let i = this.trail.length - 1; i > 0; i--) {
        dist += Math.hypot(this.trail[i].x - this.trail[i - 1].x, this.trail[i].y - this.trail[i - 1].y);
        if (dist >= s.lag) { want = this.trail[i - 1]; break; }
      }
      let moving = false;
      if (want) {
        const wx = Phaser.Math.Clamp(want.x + s.side, X0, X1);
        const d = Math.hypot(wx - s.x, want.y - s.gy);
        if (d > 1.5) {
          const sp = Math.min(d, STANCES[want.s].speed * 1.3 / 60 + d * 0.08);
          s.x += ((wx - s.x) / d) * sp; s.gy += ((want.y - s.gy) / d) * sp;
          if (Math.abs(wx - s.x) > 1) s.setFlipX(wx < s.x);
          moving = heroMoving || d > 6;
        }
        s.st = want.s;
      } else s.st = this.stance;
      const st = STANCES[Math.max(s.st ?? 0, this.stance)];   // друзья пригибаются вместе с героем
      s.play(`${s.texture.key}_${moving ? 'walk' : 'idle'}`, true);
      s.anims.timeScale = moving ? st.anim : 1;
      this.placeInSnow(s, st.sink);
    });
  }

  drawCracks() {
    const g = this.crackG, p = this.player;
    g.clear();
    if (this.risk < 0.05 || this.fallAnim) return;
    g.setDepth(p.gy - 1);
    g.lineStyle(1, 0x5a6a88, Math.min(1, this.risk * 1.2));
    const n = 4 + Math.floor(this.risk * 6), len = 8 + this.risk * 30;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4, mid = len * 0.5;
      const bend = Math.sin(i * 7.3) * 0.5;
      g.beginPath();
      g.moveTo(p.x, p.gy);
      g.lineTo(p.x + Math.cos(a + bend) * mid, p.gy + Math.sin(a + bend) * mid * 0.5);
      g.lineTo(p.x + Math.cos(a) * len, p.gy + Math.sin(a) * len * 0.5);
      g.strokePath();
    }
  }

  // Провалился в рыхлый снег: по шею, друзья вытаскивают — а обвал всё ближе
  fall() {
    const p = this.player;
    this.risk = 0;
    this.stats.falls++;
    this.stuckUntil = this.time.now + 1400;
    this.fallAnim = true;
    this.sfx('s_snow_fall', { volume: 0.9 });
    this.cameras.main.shake(260, 0.01);
    this.add.particles(p.x, p.gy, 'px', {
      speed: { min: 30, max: 110 }, angle: { min: 200, max: 340 }, gravityY: 220, lifespan: 700,
      scale: { start: 2, end: 0.6 }, tint: 0xf4f8ff, emitting: false,
    }).setDepth(p.gy + 2).explode(36);
    this.crackG.clear();
    this.tweens.addCounter({
      from: 0, to: 1, duration: 350, ease: 'Quad.in',
      onUpdate: (tw) => { p.sinkNow = (0.4 + tw.getValue() * 0.5) * p.f.feet; this.placeInSnowRaw(p); },
    });
    const mate = Phaser.Utils.Array.GetRandom(this.mates);
    this.time.delayedCall(400, () => this.say(mate, Phaser.Utils.Array.GetRandom(SNOW.fall[mate.texture.key]), '#e8f0ff'));
    this.time.delayedCall(350, () => this.say(p, Phaser.Utils.Array.GetRandom(SNOW.fall[this.heroId]), '#ffd0c0', 1400, -30));
    // вытащили — и сразу в безопасную стойку для этого снега
    this.time.delayedCall(1300, () => {
      this.fallAnim = false;
      const z = this.zoneAt(p.x, p.gy);
      this.stance = Math.max(this.stance, z); this.drawStancePanel();
    });
  }

  placeInSnowRaw(s) {
    const k = Math.round(Math.min(s.f.feet, s.sinkNow));
    s.y = s.gy + k;
    s.setCrop(0, 0, s.f.w, Math.max(0, s.f.feet - k));
    s.rim.setVisible(k < s.f.feet - 2).setPosition(s.x, s.gy);
  }

  finish() {
    this.done = true;
    this.ava = null; this.avaG.clear(); this.avaFx.emitting = false;
    const first = !this.saveData.flags.snowDone;
    this.saveData.flags.snowDone = true;
    const secs = Math.round((this.time.now - this.stats.t0) / 1000);
    const xp = first ? Math.max(40, 160 - this.stats.falls * 8 - this.stats.buried * 15) : 0;
    save(this.saveData);
    this.panel.forEach((o) => o.setVisible(false));
    this.cameras.main.pan(SPRING.x, SPRING.y + 40, 1600, 'Sine.easeInOut');
    this.cameras.main.stopFollow();
    this.time.delayedCall(1800, () => playLines(this.dialogue, this.heroId, SNOW.end, () => {
      const t = `Белое поле пройдено за ${secs} с · провалов: ${this.stats.falls} · засыпало лавиной: ${this.stats.buried}` + (xp ? ` · опыт +${xp}` : '');
      this.note(t, '#e8f0ff', 4000);
      this.time.delayedCall(3500, () => {
        this.cameras.main.fadeOut(1200, 0, 0, 0);
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Forest', { save: this.saveData, entry: 'snow', xp }));
      });
    }));
  }

  // ---------- ИНТЕРФЕЙС ----------
  buildHud() {
    const sw = this.scale.width;
    const z = 8000;
    this.add.rectangle(8, 8, 104, 22, 0x07040c, 0.6).setOrigin(0).setScrollFactor(0).setDepth(z);
    txt(this, 12, 9, 'Лавина', 7, '#bfe0ff').setScrollFactor(0).setDepth(z + 1);
    this.add.rectangle(12, 22, 96, 5, 0x1a2030).setOrigin(0).setScrollFactor(0).setDepth(z + 1);
    this.dangerBar = this.add.rectangle(12, 22, 0, 5, 0x9ad0ff).setOrigin(0).setScrollFactor(0).setDepth(z + 2);
    this.progress = txt(this, sw - 10, 10, '', 7, '#e8f0ff', { origin: [1, 0] }).setScrollFactor(0).setDepth(z + 1);
    this.riskBar = this.add.rectangle(0, 0, 0, 3, 0xff6a5a).setOrigin(0, 0.5).setDepth(z);
    this.riskBack = this.add.rectangle(0, 0, 30, 3, 0x1a2030, 0.7).setOrigin(0, 0.5).setDepth(z - 1);
    this.panel = [];
    this.drawStancePanel();
  }

  drawStancePanel() {
    this.panel.forEach((o) => o.destroy());
    const sw = this.scale.width, z = 8000;
    this.panel = STANCES.map((s, i) => {
      const x = sw / 2 + (i - 1) * 74, on = i === this.stance;
      const r = this.add.rectangle(x, 16, 70, 16, on ? 0x2a4060 : 0x07040c, on ? 0.9 : 0.6)
        .setStrokeStyle(1, on ? 0x9ad0ff : 0x3a4458).setScrollFactor(0).setDepth(z);
      const t = txt(this, x, 16, `${i + 1} — ${s.name}`, 7, on ? '#ffffff' : '#8a96aa', { origin: 0.5 }).setScrollFactor(0).setDepth(z + 1);
      return [r, t];
    }).flat();
  }

  updateHud() {
    // шкала заполняется к следующей лавине
    const now = this.time.now, a = this.ava;
    const danger = a ? 1 : Phaser.Math.Clamp(1 - (this.nextAva - now) / 9000, 0, 1);
    this.dangerBar.width = 96 * danger;
    this.dangerBar.fillColor = danger > 0.7 ? 0xff5a5a : danger > 0.45 ? 0xffb050 : 0x9ad0ff;
    const total = H - 40 - GOAL_Y, done = Phaser.Math.Clamp((H - 40 - this.player.gy) / total, 0, 1);
    this.progress.setText(`Белое поле: ${Math.round(done * 100)}%`);
    const p = this.player, show = this.risk > 0.02 && !this.fallAnim;
    this.riskBack.setVisible(show).setPosition(p.x - 15, p.gy - (p.f.feet - 22) * (1 - STANCES[this.stance].sink) - 10);
    this.riskBar.setVisible(show).setPosition(p.x - 15, this.riskBack.y);
    this.riskBar.width = 30 * Math.min(1, this.risk);
  }

  showRulesNote() { this.note(SNOW.rules, '#e8f0ff', 7000); }

  note(t, color, ms = 3200) {
    this.noteText?.destroy();
    const n = this.noteText = txt(this, this.scale.width / 2, 46, t, 7, color, { origin: 0.5, align: 'center', wrap: 420, strokeThickness: 3 })
      .setScrollFactor(0).setDepth(8100);
    this.tweens.add({ targets: n, alpha: 0, delay: ms, duration: 600, onComplete: () => n.destroy() });
  }

  say(s, str, color, ms = 1800, dy) {
    const y = (s.gy ?? s.y) - (dy ? -dy : (s.f.feet - 22) * (1 - STANCES[this.stance].sink) + 18);
    const t = txt(this, s.x, y, str, 7, color, { origin: 0.5, strokeThickness: 3 }).setDepth(7000);
    this.tweens.add({ targets: t, y: y - 10, alpha: 0, delay: ms * 0.7, duration: ms * 0.3, onComplete: () => t.destroy() });
  }
}
