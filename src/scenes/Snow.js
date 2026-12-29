import Phaser from 'phaser';
import { txt, Dialogue } from '../systems/ui.js';
import { audio } from '../systems/audio.js';
import { save } from '../systems/save.js';
import { playLines } from '../systems/script.js';
import { HERO_IDS } from '../data/heroes.js';
import { originY, frameOf } from '../data/spriteFrames.js';
import { SNOW } from '../data/texts.js';

// Глава VI: Белое поле. Трое идут на север в связке, на одной верёвке.
//  наст (серый, блестит) — идёшь быстро; рыхлый снег (белый) — вязнешь, медленнее;
//  пустота (синие ямки) — кто туда ступит, проваливается;
//  трещины под настом не видно: поперёк поля спрятаны снежные мосты, и один из троих под ними провалится.
// Провалился — остальные успевают упереться (Пробел), а потом вытягивают: держишь равновесие (A/D),
// пока качается висящий, и тянешь (W/Пробел), только когда стрелка в зелёном. Сорвался ритм — связку тащит к яме.
// Утянуло всех — назад к последнему туру с костром.

const W = 480, H = 2000;
const X0 = 40, X1 = 440;                 // где можно ходить (по краям — мёртвый лес)
const CELL = 16;
const CAIRNS = [{ x: 240, y: 1915 }, { x: 190, y: 1340 }, { x: 290, y: 760 }];
const GOAL_Y = 200;                      // дошёл сюда — конец поля
const SPRING = { x: 240, y: 110 };       // родник Гнили

export const ZONES = ['наст', 'рыхлый', 'пустота'];
const SPEED = [62, 36, 30];              // скорость по зоне
const SINK = [0.05, 0.24, 0.32];         // насколько тонешь в снегу (доля роста)
const ROPE = 46;                         // расстояние между героями по следу
const VOID_T = 0.3;                      // столько секунд на пустоте — и провалился
const WEIGHT = { valder: 1.3, edrik: 1.0, yarka: 0.8 };   // кого тяжелее вытаскивать
const BRACE_MS = 1300;                   // сколько есть времени упереться
// Доля наста / рыхлого / пустоты на каждом отрезке (дальше — больше пустоты)
const MIX = [[0.6, 0.31], [0.5, 0.38], [0.42, 0.44]];

export class SnowScene extends Phaser.Scene {
  constructor() { super('Snow'); }

  init(data) {
    this.saveData = data.save;
    this.heroId = this.saveData.hero;
    this.busy = true; this.done = false; this.lastCairn = 0;
    this.stats = { falls: 0, wipes: 0, t0: 0 };
    this.trail = []; this.nextStep = 0;
    this.rescue = null; this.crevs = []; this.safe = [];
  }

  create() {
    this.sfx = (k, o) => audio(this.game).sfx(k, o);
    audio(this.game).music('m_snow', this, 2500);
    this.wind = this.sound.add('s_wind', { loop: true, volume: 0.3 * audio(this.game).vol.sfx });
    this.wind.play();
    const windVol = () => this.wind.setVolume(0.3 * audio(this.game).vol.sfx);
    this.events.on('resume', windVol);
    this.events.once('shutdown', () => this.events.off('resume', windVol));
    this.events.once('shutdown', () => this.wind?.stop());

    this.buildField();
    this.buildCrevasses();
    this.buildActors();
    this.buildHud();
    this.dialogue = new Dialogue(this);

    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = this.input.keyboard.addKeys({ up: K.W, down: K.S, left: K.A, right: K.D, up2: K.UP, down2: K.DOWN, left2: K.LEFT, right2: K.RIGHT });
    this.input.keyboard.on('keydown', (e) => {
      if (e.repeat) return;
      if (this.dialogue.active) { if (e.code === 'Space' || e.code === 'Enter') { if (!e.repeat) this.dialogue.next(); } else if (e.code === 'KeyL') this.dialogue.skip(); return; }
      const r = this.rescue;
      if (!r) return;
      if (r.phase === 'brace' && (e.code === 'Space' || e.code === 'KeyS' || e.code === 'ArrowDown')) this.brace();
      else if (r.phase === 'pull' && (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp')) this.pull();
    });

    this.cameras.main.setBounds(0, 0, W, H);
    this.camTarget = this.add.zone(this.player.x, this.player.gy, 1, 1);
    this.cameras.main.startFollow(this.camTarget, true, 0.1, 0.1);
    this.cameras.main.fadeIn(1200, 255, 255, 255);
    window.snowScene = this;   // для автотестов

    const again = this.saveData.flags.snowDone;
    this.time.delayedCall(900, () => playLines(this.dialogue, this.heroId, again ? SNOW.again : SNOW.intro, () => {
      this.note(SNOW.rules, '#e8f0ff', 7000);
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
    if (this.textures.exists('snow_ground')) this.textures.remove('snow_ground');   // повторный заход на поле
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

  // Снежные мосты поперёк поля: снаружи не видно, ломаются под одним из троих
  buildCrevasses() {
    const rnd = new Phaser.Math.RandomDataGenerator(['crevasse']);
    let who = rnd.between(0, 2);
    for (let y = H - 230; y > GOAL_Y + 120; y -= rnd.between(170, 230)) {
      if (CAIRNS.some((c) => Math.abs(c.y - y) < 70)) continue;
      this.crevs.push({ y, breakAt: who, open: false, warned: false });
      who = (who + rnd.between(1, 2)) % 3;   // проваливаются по очереди, но не по порядку
    }
    this.crevG = this.add.graphics().setDepth(-7);
  }

  // ---------- ГЕРОИ ----------
  makeHero(key, x, y) {
    const s = this.add.sprite(x, y, key, 0).setOrigin(0.5, originY(key));
    s.play(`${key}_idle`);
    s.f = frameOf(key);
    s.key = key;
    s.gy = y;                               // «земля» под ногами (настоящая позиция)
    s.sinkNow = 0; s.voidT = 0;
    s.rim = this.add.image(x, y, 'snow_rim').setOrigin(0.5, 0.6);
    return s;
  }

  buildActors() {
    const c = CAIRNS[0];
    this.player = this.makeHero(this.heroId, c.x, c.y - 30);
    this.team = [this.player, ...HERO_IDS.filter((id) => id !== this.heroId).map((id) => this.makeHero(id, c.x, c.y))];
    this.mates = this.team.slice(1);
    this.ropeG = this.add.graphics();
    this.placeTeamAt(c.x, c.y - 30);
  }

  // Поставить связку цепочкой вниз от точки (x, y) и проложить след, по которому пойдут остальные
  placeTeamAt(x, y) {
    this.trail = [];
    for (let k = 3 * ROPE; k >= 0; k -= 2) this.trail.push({ x, y: y + k });
    this.team.forEach((s, i) => {
      s.x = x; s.gy = y + i * ROPE; s.voidT = 0; s.sinkNow = 0;
      s.setAngle(0).setFlipX(false).setVisible(true);
    });
  }

  // Точка на следе в dist пикселях позади ведущего
  trailAt(dist) {
    const t = this.trail;
    let left = dist;
    for (let i = t.length - 1; i > 0; i--) {
      const d = Math.hypot(t[i].x - t[i - 1].x, t[i].y - t[i - 1].y);
      if (d >= left) { const k = left / d; return { x: t[i].x + (t[i - 1].x - t[i].x) * k, y: t[i].y + (t[i - 1].y - t[i].y) * k }; }
      left -= d;
    }
    return t[0];
  }

  // Поставить спрайт «в снег»: сдвинуть вниз и срезать то, что под снегом
  placeInSnow(s, sinkFrac) {
    const body = s.f.feet - 22;            // рост персонажа в кадре
    const target = Math.min(s.f.feet, body * sinkFrac);
    s.sinkNow += (target - s.sinkNow) * 0.25;
    this.placeInSnowRaw(s);
  }

  placeInSnowRaw(s) {
    const k = Math.round(Math.min(s.f.feet, s.sinkNow));
    s.y = s.gy + k;
    s.setCrop(0, 0, s.f.w, Math.max(0, s.f.feet - k));
    s.setDepth(s.gy);
    s.rim.setPosition(s.x, s.gy).setDepth(s.gy + 0.5).setVisible(k < s.f.feet - 2);
  }

  zoneOf(s) {
    if (this.safe.some((c) => Math.hypot(c.x - s.x, c.y - s.gy) < c.r)) return 0;   // утоптано, пока вытаскивали
    return this.zoneAt(s.x, s.gy);
  }

  waistY(s) { return s.gy - (s.f.feet - 22) * 0.45 + s.sinkNow * 0.5; }

  // ---------- ЦИКЛ ----------
  update(time, delta) {
    const dt = Math.min(0.05, delta / 1000), p = this.player, cam = this.cameras.main;
    this.drift.tilePositionX = cam.scrollX + time * 0.03;
    this.drift.tilePositionY = cam.scrollY * 1.1 - time * 0.01;

    let moving = false;
    const free = !this.busy && !this.done && !this.dialogue.active && !this.rescue;
    if (free) {
      const k = this.keys;
      let vx = 0, vy = 0;
      if (k.left.isDown || k.left2.isDown) vx -= 1;
      if (k.right.isDown || k.right2.isDown) vx += 1;
      if (k.up.isDown || k.up2.isDown) vy -= 1;
      if (k.down.isDown || k.down2.isDown) vy += 1;
      if (vy > 0) vy = 0.35;                 // назад по верёвке — только шажок: сзади идут свои
      if (vx || vy) {
        const l = Math.hypot(vx, vy), sp = SPEED[this.zoneOf(p)];
        p.x = Phaser.Math.Clamp(p.x + (vx / l) * sp * dt, X0, X1);
        p.gy = Phaser.Math.Clamp(p.gy + (vy / l) * sp * dt, GOAL_Y - 20, H - 12);
        if (vx) p.setFlipX(vx < 0);
        moving = true;
      }
      // след: остальные идут ровно по нему, через ROPE пикселей
      const last = this.trail[this.trail.length - 1];
      if (Math.hypot(last.x - p.x, last.y - p.gy) > 2) {
        this.trail.push({ x: p.x, y: p.gy });
        if (this.trail.length > 600) this.trail.shift();
      }
      this.mates.forEach((s, i) => {
        const at = this.trailAt(ROPE * (i + 1));
        if (Math.abs(at.x - s.x) > 0.3) s.setFlipX(at.x < s.x);
        s.x = at.x; s.gy = at.y;
      });
      if (moving) this.stepFx(time);
      this.checkCairns();
      this.checkFalls(dt, moving);
    }
    if (this.rescue) this.updateRescue(time, dt);

    this.team.forEach((s) => {
      if (this.rescue && this.rescue.faller === s) return;
      const zone = Math.min(this.zoneOf(s), 2);
      s.play(`${s.key}_${moving ? 'walk' : 'idle'}`, true);
      s.anims.timeScale = moving ? (zone ? 0.65 : 1) : 1;
      if (!this.wiping) this.placeInSnow(s, SINK[zone] + (this.rescue?.braced ? 0.08 : 0));
    });
    this.drawRope();
    this.drawCrevasses(time);
    // камера — на середину связки; когда кто-то висит — на яму, чтобы её не закрывала панель
    const r = this.rescue;
    if (r && r.phase !== 'done') this.camTarget.setPosition(r.hole.x, r.hole.y + 30);
    else {
      const c = this.team.reduce((a, s) => ({ x: a.x + s.x / 3, y: a.y + s.gy / 3 }), { x: 0, y: 0 });
      this.camTarget.setPosition(c.x, c.y - 30);
    }
    this.updateHud();

    if (free && p.gy < GOAL_Y) this.finish();
  }

  stepFx(time) {
    if (time < this.nextStep) return;
    const p = this.player, zone = this.zoneOf(p);
    this.nextStep = time + (zone ? 520 : 380);
    this.sfx('s_snow_step', { volume: zone ? 0.32 : 0.45, vary: 0.3 });
    this.team.forEach((s, i) => this.prints.draw(zone ? 'snow_furrow' : 'snow_print', s.x - 4 + (i % 2 ? 3 : -3), s.gy - 2));
  }

  checkCairns() {
    const p = this.player;
    const ci = CAIRNS.findIndex((c, i) => i > this.lastCairn && p.gy < c.y + 10);
    if (ci > 0) {
      this.lastCairn = ci;
      this.sfx('s_heal', { volume: 0.5 });
      this.note(SNOW.cairn, '#ffd8a0');
    }
  }

  // Кто провалится: в синюю ямку — сам виноват; под мостом — кому выпало
  checkFalls(dt, moving) {
    for (const c of this.crevs) {
      if (c.open) continue;
      // ведущий подошёл — наст гудит, видна тонкая трещина
      if (!c.warned && this.player.gy < c.y + 50) {
        c.warned = true;
        this.sfx('s_snow_crack', { volume: 0.35, rate: 0.7 });
        this.say(this.mates[0], Phaser.Utils.Array.GetRandom(SNOW.creak), '#e8f0ff');
      }
      const s = this.team[c.breakAt];
      if (s.gy < c.y) { c.open = true; return this.fall(s, s.x, c.y, c); }
    }
    for (const s of this.team) {
      if (this.zoneOf(s) === 2) {
        s.voidT += dt * (moving ? 1 : 0.6);
        if (s.voidT > 0.05 && Math.random() < dt * 6) this.sfx('s_snow_crack', { volume: 0.4, vary: 0.3 });
        if (s.voidT >= VOID_T) return this.fall(s, s.x, s.gy, null);
      } else s.voidT = Math.max(0, s.voidT - dt);
    }
  }

  // ---------- ПРОВАЛ И СПАСЕНИЕ ----------
  fall(s, x, y, crev) {
    this.stats.falls++;
    const firstFall = this.stats.falls === 1;
    this.team.forEach((m) => { m.voidT = 0; m.play(`${m.key}_idle`, true); });
    this.rescue = {
      faller: s, crev, hole: { x, y }, phase: 'brace', until: this.time.now + BRACE_MS * (firstFall ? 1.6 : 1),
      braced: false, m: 0, v: 0, prog: 0, drag: 0, w: WEIGHT[s.key] || 1,
      seg: this.lastCairn, nextKick: 0, phase0: Math.random() * 6,
      base: this.team.map((m) => ({ x: m.x, y: m.gy })),
    };
    s.x = x; s.gy = y;
    this.sfx('s_snow_fall', { volume: 0.9 });
    this.cameras.main.shake(260, 0.01);
    this.add.particles(x, y, 'px', {
      speed: { min: 30, max: 110 }, angle: { min: 200, max: 340 }, gravityY: 220, lifespan: 700,
      scale: { start: 2, end: 0.6 }, tint: 0xf4f8ff, emitting: false,
    }).setDepth(y + 2).explode(36);
    this.tweens.addCounter({ from: 0, to: 1, duration: 320, ease: 'Quad.in', onUpdate: (tw) => { s.sinkNow = (0.3 + tw.getValue() * 0.62) * s.f.feet; this.placeInSnowRaw(s); } });
    this.holeG?.destroy();
    this.holeG = this.add.graphics().setDepth(y - 1);
    this.holeG.fillStyle(0x6a7a98).fillEllipse(x, y, 40, 14).fillStyle(0x1a2232).fillEllipse(x, y + 1, 32, 10);
    this.say(s, Phaser.Utils.Array.GetRandom(SNOW.fall[s.key]), '#ffd0c0', 1500, -26);
    if (s.key === 'valder') this.time.delayedCall(500, () => this.say(this.team.find((m) => m !== s), Phaser.Utils.Array.GetRandom(SNOW.heavy), '#e8f0ff'));
    this.showRescue(true);
  }

  brace() {
    const r = this.rescue;
    r.braced = true; r.phase = 'pull';
    this.sfx('s_snow_step', { volume: 0.7, rate: 0.6 });
    this.sfx('s_metal', { volume: 0.25, rate: 0.7 });
    this.say(this.team.find((t) => t !== r.faller), Phaser.Utils.Array.GetRandom(SNOW.braced), '#bfffd0');
  }

  // Тянуть: только когда связка стоит ровно — иначе сползаем
  pull() {
    const r = this.rescue;
    if (this.time.now < (r.nextPull || 0)) return;
    r.nextPull = this.time.now + 140;
    if (Math.abs(r.m) < this.zoneW()) {
      r.prog = Math.min(1, r.prog + 0.1 / r.w);
      r.v += (Math.random() < 0.5 ? -1 : 1) * Phaser.Math.FloatBetween(0.25, 0.55) * r.w;   // рывок раскачивает висящего
      this.sfx('s_snow_step', { volume: 0.55, rate: 0.8, vary: 0.2 });
      // остальные откидываются назад, от ямы
      this.team.forEach((t) => { if (t !== r.faller) t.setAngle(t.x < r.hole.x ? -10 : 10); });
      this.time.delayedCall(120, () => this.team.forEach((t) => { if (t !== r.faller) t.setAngle(0); }));
    } else {
      r.drag = Math.min(100, r.drag + 9);
      this.sfx('s_snow_crack', { volume: 0.5, vary: 0.3 });
      if (this.time.now > (r.nextSlipSay || 0)) {
        r.nextSlipSay = this.time.now + 1400;
        this.say(this.team.find((t) => t !== r.faller), Phaser.Utils.Array.GetRandom(SNOW.slip), '#ff9a8a');
      }
    }
  }

  // Ширина «зелёной» зоны: тяжёлого и дальше по полю держать труднее
  zoneW() { const r = this.rescue; return (0.34 - r.seg * 0.03) / Math.sqrt(r.w); }

  updateRescue(time, dt) {
    const r = this.rescue, s = r.faller;
    if (r.phase === 'brace') {
      if (time > r.until) {
        // не успел упереться — сразу протащило к яме
        r.phase = 'pull'; r.drag = 38;
        this.cameras.main.shake(300, 0.012);
        this.sfx('s_snow_fall', { volume: 0.5, rate: 1.4 });
        this.say(this.team.find((t) => t !== s), Phaser.Utils.Array.GetRandom(SNOW.late), '#ff9a8a');
      }
    } else if (r.phase === 'pull') {
      // висящий качается, ты держишь равновесие
      const k = this.keys, w = r.w, d = 1 + r.seg * 0.25;
      if (time > r.nextKick) { r.nextKick = time + Phaser.Math.Between(500, 1100); r.v += Phaser.Math.FloatBetween(-1, 1) * 0.9 * w * d; }
      r.v += Math.sin(time / 600 + r.phase0) * 0.6 * w * d * dt;
      if (k.left.isDown || k.left2.isDown) r.v -= 3.4 * dt;
      if (k.right.isDown || k.right2.isDown) r.v += 3.4 * dt;
      r.v *= 1 - 1.5 * dt;
      r.m += r.v * dt;
      if (Math.abs(r.m) > 1) { r.m = Math.sign(r.m); r.v *= -0.3; }
      const out = Math.abs(r.m) - this.zoneW();
      if (out > 0) r.drag = Math.min(100, r.drag + (16 + out * 40) * dt);
      else r.drag = Math.max(0, r.drag - 7 * dt);
      // остальных тянет к яме — насколько велик «срыв»
      this.team.forEach((t, i) => {
        if (t === s) return;
        const b = r.base[i], f = (r.drag / 100) * 0.55;
        t.x = b.x + (r.hole.x - b.x) * f; t.gy = b.y + (r.hole.y - b.y) * f;
      });
      // висящий поднимается по мере того, как тянут
      s.sinkNow = s.f.feet * (0.92 - r.prog * 0.55);
      s.x = r.hole.x + r.m * 6;
      this.placeInSnowRaw(s);
      s.setDepth(r.hole.y + 0.6);
      if (r.prog >= 1) this.rescued();
      else if (r.drag >= 100) this.wipe();
    }
  }

  rescued() {
    const r = this.rescue, s = r.faller;
    r.phase = 'done';
    this.showRescue(false);
    this.safe.push({ x: r.hole.x, y: r.hole.y, r: 22 });
    this.sfx('s_heal', { volume: 0.4 });
    this.say(s, Phaser.Utils.Array.GetRandom(SNOW.out), '#bfffd0', 1600, -30);
    this.tweens.addCounter({ from: s.sinkNow, to: 0, duration: 400, onUpdate: (tw) => { s.sinkNow = tw.getValue(); this.placeInSnowRaw(s); } });
    this.time.delayedCall(450, () => {
      // все снова на следу: ведущий там, где стоял; кто провалился — на ногах у ямы
      const p = this.player;
      if (s === p) { p.x = r.hole.x; p.gy = r.hole.y - 6; this.trail.push({ x: p.x, y: p.gy }); }
      else { p.x = r.base[0].x; p.gy = r.base[0].y; }
      this.team.forEach((t) => t.setAngle(0));
      this.rescue = null;
      this.holeG?.destroy(); this.holeG = null;
      // след провала остаётся: утоптанная яма
      this.add.graphics().setDepth(-8).fillStyle(0x8a9ab4, 0.6).fillEllipse(r.hole.x, r.hole.y, 36, 12)
        .fillStyle(0x4a5a78, 0.7).fillEllipse(r.hole.x, r.hole.y + 1, 22, 7);
    });
  }

  // Утянуло всех: назад к последнему костру
  wipe() {
    const r = this.rescue;
    r.phase = 'wipe';
    this.wiping = true;
    this.stats.wipes++;
    this.showRescue(false);
    this.sfx('s_snow_fall', { volume: 1 });
    this.sfx('s_hurt', { volume: 0.5 });
    this.cameras.main.shake(500, 0.02);
    this.team.forEach((t) => {
      if (t === r.faller) return;
      this.tweens.add({ targets: t, x: r.hole.x, gy: r.hole.y, duration: 450, ease: 'Quad.in', onUpdate: () => this.placeInSnowRaw(t) });
      this.tweens.addCounter({ from: t.sinkNow, to: t.f.feet, delay: 300, duration: 400, onUpdate: (tw) => { t.sinkNow = tw.getValue(); this.placeInSnowRaw(t); } });
    });
    this.time.delayedCall(1100, () => {
      this.cameras.main.fadeOut(600, 255, 255, 255);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        if (r.crev) { r.crev.open = false; r.crev.warned = false; }   // мост снова «целый» — попробуют ещё раз
        this.holeG?.destroy(); this.holeG = null;
        const c = CAIRNS[this.lastCairn];
        this.placeTeamAt(c.x, c.y - 30);
        this.team.forEach((t) => this.placeInSnowRaw(t));
        this.rescue = null; this.wiping = false;
        this.cameras.main.fadeIn(800, 255, 255, 255);
        this.note(SNOW.wipe, '#ffd0c0', 3500);
      });
    });
  }

  // ---------- РИСОВАНИЕ ----------
  // Верёвка: провисает между героями, натягивается, когда кто-то висит
  drawRope() {
    const g = this.ropeG, r = this.rescue;
    g.clear().setDepth(Math.max(...this.team.map((t) => t.gy)) + 1);
    if (this.done) return;
    const pts = this.team.map((t) => (r && r.faller === t && r.phase !== 'done' ? { x: r.hole.x + r.m * 6, y: r.hole.y - 2, hole: true } : { x: t.x, y: this.waistY(t) }));
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const taut = a.hole || b.hole;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const sag = taut ? 0 : Math.max(2, ROPE * 1.15 - len) * 0.6 + 3;
      const mx = (a.x + b.x) / 2 + (taut ? 0 : 6), my = (a.y + b.y) / 2 + sag;
      const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(a.x, a.y), new Phaser.Math.Vector2(mx, my), new Phaser.Math.Vector2(b.x, b.y));
      const line = curve.getPoints(12);
      g.lineStyle(3, 0x2a1a0a, 0.8).strokePoints(line);
      g.lineStyle(1.5, taut ? 0xd8a860 : 0xa07a44, 1).strokePoints(line);
    }
  }

  drawCrevasses(time) {
    const g = this.crevG, p = this.player;
    g.clear();
    this.crevs.forEach((c) => {
      const d = c.y - p.gy;
      if (Math.abs(d) > 300) return;
      if (c.open) {                         // проломленный мост: тёмная трещина поперёк
        g.lineStyle(2, 0x3a4a68, 0.7);
      } else {
        // спрятанная трещина: чем ближе ведущий, тем виднее тонкая линия на насте
        if (d < -60 || d > 140) return;
        g.lineStyle(1, 0x4a5a78, Phaser.Math.Clamp(1 - Math.abs(d) / 130, 0, 1) * (0.25 + 0.1 * Math.sin(time / 200)));
      }
      g.beginPath(); g.moveTo(X0, c.y);
      for (let x = X0; x <= X1; x += 10) g.lineTo(x, c.y + Math.sin(x * 0.29 + c.y) * 3);
      g.strokePath();
    });
  }

  finish() {
    this.done = true;
    const first = !this.saveData.flags.snowDone;
    // родник сразу за полем: дальше — глава VII, без возвращения в лес
    Object.assign(this.saveData.flags, { snowDone: true, ch7Seen: true });
    this.saveData.loc = 'source';
    const secs = Math.round((this.time.now - this.stats.t0) / 1000);
    const xp = first ? Math.max(40, 170 - this.stats.falls * 5 - this.stats.wipes * 20) : 0;
    save(this.saveData);
    this.cameras.main.stopFollow();
    this.cameras.main.pan(SPRING.x, SPRING.y + 40, 1600, 'Sine.easeInOut');
    this.time.delayedCall(1800, () => playLines(this.dialogue, this.heroId, SNOW.end, () => {
      const t = `Белое поле пройдено за ${secs} с · провалов: ${this.stats.falls} · утянуло всех: ${this.stats.wipes}` + (xp ? ` · опыт +${xp}` : '');
      this.note(t, '#e8f0ff', 4000);
      this.time.delayedCall(3500, () => {
        this.cameras.main.fadeOut(1200, 0, 0, 0);
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Chapter', { chapter: 'source', next: 'Source', save: this.saveData, entry: 'snow', xp }));
      });
    }));
  }

  // ---------- ИНТЕРФЕЙС ----------
  buildHud() {
    const sw = this.scale.width, sh = this.scale.height, z = 8000;
    this.progress = txt(this, sw - 10, 10, '', 7, '#e8f0ff', { origin: [1, 0], strokeThickness: 3 }).setScrollFactor(0).setDepth(z + 1);
    this.fallsT = txt(this, 10, 10, '', 7, '#e8f0ff', { strokeThickness: 3 }).setScrollFactor(0).setDepth(z + 1);
    // панель спасения
    const cx = sw / 2, y0 = sh - 78;
    this.rp = {
      bg: this.add.rectangle(cx, y0 + 26, 280, 72, 0x07040c, 0.82).setStrokeStyle(1, 0x9ad0ff),
      title: txt(this, cx, y0 - 2, '', 9, '#ffffff', { origin: 0.5, bold: true, strokeThickness: 3 }),
      help: txt(this, cx, y0 + 12, '', 7, '#c8d8f0', { origin: 0.5 }),
      bar: this.add.rectangle(cx, y0 + 28, 220, 10, 0x2a3448),
      zone: this.add.rectangle(cx, y0 + 28, 40, 10, 0x3aa060),
      mark: this.add.rectangle(cx, y0 + 28, 3, 16, 0xffe08a),
      progBack: this.add.rectangle(cx - 130, y0 + 44, 200, 4, 0x1a2030).setOrigin(0, 0.5),
      progBar: this.add.rectangle(cx - 130, y0 + 44, 0, 4, 0x6ae08a).setOrigin(0, 0.5),
      dragBack: this.add.rectangle(cx - 130, y0 + 53, 200, 4, 0x1a2030).setOrigin(0, 0.5),
      dragBar: this.add.rectangle(cx - 130, y0 + 53, 0, 4, 0xff5a4a).setOrigin(0, 0.5),
      progL: txt(this, cx + 76, y0 + 44, 'вытащили', 6, '#8ad0a0', { origin: [0, 0.5] }),
      dragL: txt(this, cx + 76, y0 + 53, 'тащит в яму', 6, '#ff9a8a', { origin: [0, 0.5] }),
    };
    Object.values(this.rp).forEach((o) => o.setScrollFactor(0).setDepth(z + 2).setVisible(false));
  }

  showRescue(on) { Object.values(this.rp).forEach((o) => o.setVisible(on)); }

  updateHud() {
    const total = H - 40 - GOAL_Y, done = Phaser.Math.Clamp((H - 40 - this.player.gy) / total, 0, 1);
    this.progress.setText(this.done ? '' : `Белое поле: ${Math.round(done * 100)}%`);
    this.fallsT.setText(this.done ? '' : `Провалов: ${this.stats.falls}${this.stats.wipes ? ` · утянуло всех: ${this.stats.wipes}` : ''}`);
    const r = this.rescue, rp = this.rp;
    if (!r || r.phase === 'done' || r.phase === 'wipe') return;
    const name = { valder: 'ВАЛЬДЕР', yarka: 'ЯРКА', edrik: 'ЭДРИК' }[r.faller.key];
    if (r.phase === 'brace') {
      const left = Math.max(0, r.until - this.time.now);
      rp.title.setText(`${name} ${r.faller.key === 'yarka' ? 'ПРОВАЛИЛАСЬ' : 'ПРОВАЛИЛСЯ'}!`).setColor('#ff8a7a');
      rp.help.setText('ПРОБЕЛ — упереться, быстро!');
      rp.zone.setVisible(false); rp.mark.setVisible(false);
      rp.bar.fillColor = 0xc04a3a;
      rp.bar.width = 220 * Math.min(1, left / BRACE_MS);
    } else {
      rp.title.setText(`Вытаскиваем: ${name}`).setColor('#ffffff');
      rp.help.setText('A / D — держи равновесие · W или Пробел — тяни, когда стрелка в зелёном');
      rp.bar.width = 220; rp.bar.fillColor = 0x2a3448;
      const zw = this.zoneW(), inZ = Math.abs(r.m) < zw;
      rp.zone.setVisible(true).width = 220 * zw;
      rp.zone.x = this.scale.width / 2 - 110 * zw;
      rp.zone.setOrigin(0, 0.5);
      rp.zone.fillColor = inZ ? 0x3aa060 : 0x2a6040;
      rp.mark.setVisible(true).x = this.scale.width / 2 + r.m * 110;
      rp.mark.fillColor = inZ ? 0xffe08a : 0xff5a4a;
    }
    rp.progBar.width = 200 * r.prog;
    rp.dragBar.width = 200 * (r.drag / 100);
  }

  note(t, color, ms = 3200) {
    this.noteText?.destroy();
    const n = this.noteText = txt(this, this.scale.width / 2, 40, t, 7, color, { origin: 0.5, align: 'center', wrap: 420, strokeThickness: 3 })
      .setScrollFactor(0).setDepth(8100);
    this.tweens.add({ targets: n, alpha: 0, delay: ms, duration: 600, onComplete: () => n.destroy() });
  }

  say(s, str, color, ms = 1800, dy) {
    if (!s) return;
    const y = s.gy - (dy ? -dy : (s.f.feet - 22) * 0.8 + 18);
    const t = txt(this, s.x, y, str, 7, color, { origin: 0.5, strokeThickness: 3 }).setDepth(7000);
    this.tweens.add({ targets: t, y: y - 10, alpha: 0, delay: ms * 0.7, duration: ms * 0.3, onComplete: () => t.destroy() });
  }
}
