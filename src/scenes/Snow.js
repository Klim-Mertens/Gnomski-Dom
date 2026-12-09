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
// Ползти везде нельзя: холод растёт, а ползком медленно. У костров на турах — тепло и точка возврата.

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
const RISK = [[0, 0.95, 2.4], [0, 0, 1.15], [0, 0, 0]];
const COLD_RATE = 1 / 28;                // полная шкала холода — за 28 секунд
// Доля наста / рыхлого / пустоты на каждом отрезке (дальше — опаснее)
const MIX = [[0.55, 0.33], [0.42, 0.35], [0.32, 0.36]];

export class SnowScene extends Phaser.Scene {
  constructor() { super('Snow'); }

  init(data) {
    this.saveData = data.save;
    this.heroId = this.saveData.hero;
    this.stance = 0; this.risk = 0; this.cold = 0;
    this.busy = true; this.done = false; this.lastCairn = 0;
    this.stats = { falls: 0, freezes: 0, t0: 0 };
    this.trail = []; this.safe = []; this.nextStep = 0; this.nextCrackSay = 0;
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
      if (e.code === 'Space' || e.code === 'Enter') { this.dialogue.next(); return; }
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
  }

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
    if (i === this.stance || this.busy || this.done) return;
    this.stance = i;
    this.stanceUntil = this.time.now + 260;   // присесть/встать — не мгновенно
    this.sfx('s_snow_step', { volume: 0.5, rate: 0.7 });
    this.drawStancePanel();
  }

  // ---------- ЦИКЛ ----------
  update(time, delta) {
    const dt = Math.min(0.05, delta / 1000), p = this.player, cam = this.cameras.main;
    this.drift.tilePositionX = cam.scrollX + time * 0.03;
    this.drift.tilePositionY = cam.scrollY * 1.1 - time * 0.01;

    let moving = false;
    const st = STANCES[this.stance];
    if (!this.busy && !this.done && !this.dialogue.active && time > (this.stanceUntil || 0)) {
      const k = this.keys;
      let vx = 0, vy = 0;
      if (k.left.isDown || k.left2.isDown) vx -= 1;
      if (k.right.isDown || k.right2.isDown) vx += 1;
      if (k.up.isDown || k.up2.isDown) vy -= 1;
      if (k.down.isDown || k.down2.isDown) vy += 1;
      if (vx || vy) {
        const l = Math.hypot(vx, vy);
        p.x = Phaser.Math.Clamp(p.x + (vx / l) * st.speed * dt, X0, X1);
        p.gy = Phaser.Math.Clamp(p.gy + (vy / l) * st.speed * dt, GOAL_Y - 20, H - 12);
        if (vx) p.setFlipX(vx < 0);
        moving = true;
      }
    }
    // анимация: идёт/стоит, в глубоком снегу — медленнее
    p.play(`${p.texture.key}_${moving ? 'walk' : 'idle'}`, true);
    p.anims.timeScale = moving ? st.anim : 1;
    if (moving) this.stepFx(time, p, st);

    if (!this.busy && !this.done) this.updateRisk(dt, time, moving);
    if (!this.fallAnim) this.placeInSnow(p, st.sink);
    this.updateMates(moving);
    this.drawCracks();
    this.updateHud();

    if (!this.busy && !this.done && p.gy < GOAL_Y) this.finish();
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
    // холод: растёт всегда, у костра — уходит
    // прошёл тур (даже мимо костра) — теперь возвращают сюда
    const passed = CAIRNS.reduce((k, c, i) => (p.gy < c.y + 10 ? i : k), 0);
    if (passed > this.lastCairn) this.lastCairn = passed;
    const nearFire = CAIRNS.findIndex((c) => Math.hypot(c.x - p.x, c.y - p.gy) < 80);
    if (nearFire >= 0) {
      this.cold = Math.max(0, this.cold - dt * 0.6);
      if (nearFire > 0 && !this.warmed?.[nearFire]) {
        (this.warmed ||= {})[nearFire] = true;
        this.sfx('s_heal', { volume: 0.5 });
        this.note(SNOW.cairn, '#ffd8a0');
      }
    } else this.cold += dt * COLD_RATE;
    if (this.cold >= 1) { this.freeze(); return; }

    // наст: трещит, если стойка тяжелее, чем держит снег
    const zone = this.zoneAt(p.x, p.gy);
    const rate = RISK[this.stance][zone];
    if (rate > 0 && moving) this.risk += rate * dt;
    else if (rate > 0) this.risk += rate * dt * 0.35;    // стоять тоже опасно, но меньше
    else this.risk = Math.max(0, this.risk - dt * 0.9);
    if (rate > 0 && time > this.nextCrackSay) {
      this.nextCrackSay = time + 900;
      this.sfx('s_snow_crack', { volume: 0.4 + this.risk * 0.5, vary: 0.3 });
      if (this.risk > 0.35) this.say(this.player, Phaser.Utils.Array.GetRandom(SNOW.crack), '#ff9a8a');
    }
    if (rate === 0 && this.risk < 0.05 && time - (this.lastSafeAt || 0) > 250) {
      this.lastSafeAt = time;
      this.safe.push({ x: p.x, y: p.gy, t: time });
      if (this.safe.length > 40) this.safe.shift();
    }
    if (this.risk >= 1) this.fall();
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
      } else s.st = this.stance;            // ещё не тронулись — делают как герой
      const st = STANCES[Math.max(s.st ?? 0, this.stance)];   // друзья пригибаются вместе с героем
      s.play(`${s.texture.key}_${moving ? 'walk' : 'idle'}`, true);
      s.anims.timeScale = moving ? st.anim : 1;
      if (!s.dragging) this.placeInSnow(s, st.sink);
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

  // Провалился: ушёл в снег с головой, друзья вытаскивают, возврат на твёрдое место
  fall() {
    const p = this.player;
    this.busy = true; this.fallAnim = true; this.risk = 0;
    this.stats.falls++;
    this.cold = Math.min(0.95, this.cold + 0.15);
    this.sfx('s_snow_fall', { volume: 0.9 });
    this.cameras.main.shake(260, 0.01);
    this.add.particles(p.x, p.gy, 'px', {
      speed: { min: 30, max: 110 }, angle: { min: 200, max: 340 }, gravityY: 220, lifespan: 700,
      scale: { start: 2, end: 0.6 }, tint: 0xf4f8ff, emitting: false,
    }).setDepth(p.gy + 2).explode(36);
    this.crackG.clear();
    this.tweens.addCounter({
      from: 0, to: 1, duration: 420, ease: 'Quad.in',
      onUpdate: (tw) => { p.sinkNow = STANCES[this.stance].sink * (p.f.feet - 22) + tw.getValue() * p.f.feet; this.placeInSnowRaw(p); },
    });
    const mate = Phaser.Utils.Array.GetRandom(this.mates);
    this.time.delayedCall(500, () => this.say(mate, Phaser.Utils.Array.GetRandom(SNOW.fall[mate.texture.key]), '#e8f0ff'));
    this.time.delayedCall(450, () => this.say(p, Phaser.Utils.Array.GetRandom(SNOW.fall[this.heroId]), '#ffd0c0', 1600, -30));
    this.time.delayedCall(1700, () => {
      // назад, на место, где было безопасно ~1,5 секунды назад
      const now = this.time.now;
      const back = [...this.safe].reverse().find((s) => now - s.t > 1500) || this.safe[0] || CAIRNS[this.lastCairn];
      this.cameras.main.flash(250, 255, 255, 255);
      p.x = back.x; p.gy = back.y;
      this.trail = []; this.mates.forEach((m, i) => { m.x = back.x + (i ? 18 : -18); m.gy = back.y + 14; });
      this.fallAnim = false; p.sinkNow = p.f.feet;
      this.busy = false;
    });
  }

  placeInSnowRaw(s) {
    const k = Math.round(Math.min(s.f.feet, s.sinkNow));
    s.y = s.gy + k;
    s.setCrop(0, 0, s.f.w, Math.max(0, s.f.feet - k));
    s.rim.setVisible(k < s.f.feet - 2).setPosition(s.x, s.gy);
  }

  // Замёрз: друзья тащат к последнему костру
  freeze() {
    this.busy = true; this.risk = 0;
    this.stats.freezes++;
    this.sfx('s_hurt', { volume: 0.6 });
    this.cameras.main.fade(900, 235, 242, 255);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      const c = CAIRNS[this.lastCairn], p = this.player;
      p.x = c.x; p.gy = c.y - 26; this.cold = 0.35; this.trail = [];
      this.mates.forEach((m, i) => { m.x = c.x + (i ? 20 : -20); m.gy = c.y + 6; });
      this.cameras.main.fadeIn(900, 235, 242, 255);
      this.note(SNOW.freeze, '#bfe0ff');
      this.busy = false;
    });
  }

  finish() {
    this.done = true;
    const first = !this.saveData.flags.snowDone;
    this.saveData.flags.snowDone = true;
    const secs = Math.round((this.time.now - this.stats.t0) / 1000);
    const xp = first ? Math.max(40, 160 - this.stats.falls * 12 - this.stats.freezes * 25) : 0;
    save(this.saveData);
    this.cameras.main.pan(SPRING.x, SPRING.y + 40, 1600, 'Sine.easeInOut');
    this.cameras.main.stopFollow();
    this.time.delayedCall(1800, () => playLines(this.dialogue, this.heroId, SNOW.end, () => {
      const t = `Белое поле пройдено за ${secs} с · провалов: ${this.stats.falls} · замерзал: ${this.stats.freezes}` + (xp ? ` · опыт +${xp}` : '');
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
    txt(this, 12, 9, 'Холод', 7, '#bfe0ff').setScrollFactor(0).setDepth(z + 1);
    this.add.rectangle(12, 22, 96, 5, 0x1a2030).setOrigin(0).setScrollFactor(0).setDepth(z + 1);
    this.coldBar = this.add.rectangle(12, 22, 0, 5, 0x9ad0ff).setOrigin(0).setScrollFactor(0).setDepth(z + 2);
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
    this.coldBar.width = 96 * Math.min(1, this.cold);
    this.coldBar.fillColor = this.cold > 0.75 ? 0xff7a8a : 0x9ad0ff;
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
