import Phaser from 'phaser';
import { txt } from '../systems/ui.js';
import { WORLD } from '../gfx/palette.js';
import { audio } from '../systems/audio.js';
import { loadTrack, saveTrack, clearTrack, pickAudioFile, decodeInto } from '../systems/customMusic.js';
import { originY } from '../data/spriteFrames.js';
import { HAND, GRAVITY, WIND_ACC, MAX_SPEED, treeGeom, squirrelAt, step as flyStep, isHit, simulate } from '../systems/bottlePhysics.js';

// Мини-игра: 10 бутылок в сосну. Точность (прицел) + реакция (сила броска).
// Шестая бутылка ВСЕГДА трескается в руке и обливает героя вонючей жижей.
const TOTAL = 10;
const STINKY_BOTTLE = 6;
const MAX_PULL = 90;              // насколько тянуть мышь для максимальной силы

const TARGETS = [
  { name: 'ствол', type: 'trunk' },
  { name: 'дупло', type: 'hollow' },
  { name: 'белка!', type: 'squirrel' },
];

export class BottlesScene extends Phaser.Scene {
  constructor() { super('Bottles'); }

  init(data) { this.heroId = data.hero; }

  create() {
    const W = this.scale.width, H = this.scale.height;
    this.n = 0; this.hits = 0;

    this.sfx = (k, o) => audio(this.game).sfx(k, o);
    audio(this.game).music('m_bottles', this, 800);
    this.useCustomMusic();
    // L — своя музыка для бутылок (файл с компьютера игрока), Delete — вернуть встроенную
    // окно выбора файла браузер открывает только прямо в обработчике нажатия, поэтому слушаем окно напрямую
    const onKey = async (e) => {
      if (e.code === 'KeyL') {
        const f = await pickAudioFile();
        if (!f) return;
        await saveTrack('m_bottles', f);
        this.useCustomMusic(true);
      } else if (e.code === 'Delete') {
        await clearTrack('m_bottles');
        audio(this.game).currentKey = null;
        audio(this.game).music('m_bottles', this, 600);
        this.flashNote('Встроенная мелодия');
      }
    };
    window.addEventListener('keydown', onKey);
    this.events.once('shutdown', () => window.removeEventListener('keydown', onKey));

    // Фон: туманное зелёное небо, три слоя леса (дальние — светлее и в тумане), земля
    const sky = this.add.graphics();
    const skyCols = [0x1c3a30, 0x24473a, 0x2e5644, 0x3a654e, 0x4a7458, 0x5a8262];
    skyCols.forEach((c, i) => sky.fillStyle(c).fillRect(0, i * 36, W, 37));
    const layer = (n, y, scale, tint, alpha) => {
      for (let i = 0; i < n; i++) {
        this.add.image(i * (W / (n - 1)) + Phaser.Math.Between(-10, 10), y + Phaser.Math.Between(-6, 6), `tree${Phaser.Math.Between(0, 4)}`)
          .setOrigin(0.5, 1).setScale(scale * Phaser.Math.FloatBetween(0.85, 1.15)).setTint(tint).setAlpha(alpha).setFlipX(Math.random() < 0.5);
      }
    };
    layer(16, 190, 0.9, 0x6a9a7a, 0.55);
    this.add.tileSprite(0, 0, W, H, 'fog0').setOrigin(0).setTint(0xd8f0d8).setAlpha(0.8);
    layer(11, 202, 1.3, 0x3a6048, 0.9);
    this.add.tileSprite(0, 0, W, H, 'fog1').setOrigin(0).setTint(0xc8e8d0).setAlpha(0.6);
    // земля: кусок лесной подстилки
    this.add.tileSprite(0, 200, W, 70, 'forest_ground').setOrigin(0).setTilePosition(300, 120);
    this.add.rectangle(0, 200, W, 3, 0x0e1a12, 0.6).setOrigin(0);
    for (let i = 0; i < 18; i++) this.add.image(Phaser.Math.Between(0, W), Phaser.Math.Between(214, 266), `fern${i % 2}`).setOrigin(0.5, 1);
    // лучи
    [120, 260, 420].forEach((x, i) => {
      const r = this.add.image(x, 210, 'ray').setOrigin(0.5, 1).setBlendMode('ADD').setTint(0xe8ffc8).setAlpha(0.35);
      this.tweens.add({ targets: r, alpha: 0.15, duration: 3000 + i * 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    });

    // Мишень: старая сосна с дуплом и веткой
    this.treeX = 340;
    const G = this.geom = treeGeom(this.treeX);
    this.simulate = simulate;   // для автотестов
    const tg = this.add.graphics();
    tg.fillStyle(0x2a1c14).fillRect(this.treeX - 11, 30, 22, 178);
    for (let y = 30; y < 208; y += 3) {           // кора: полосы и трещины
      tg.fillStyle(0x3e2a1c).fillRect(this.treeX - 11, y, 7, 2);
      tg.fillStyle(0x1a100a).fillRect(this.treeX + 3 + ((y * 7) % 5), y, 1, 2);
    }
    tg.fillStyle(0x4e3624).fillRect(this.treeX - 11, 30, 2, 178);
    tg.fillStyle(0x2a1c14).fillTriangle(this.treeX - 11, 208, this.treeX - 22, 210, this.treeX - 11, 190);
    tg.fillStyle(0x2a1c14).fillTriangle(this.treeX + 11, 208, this.treeX + 20, 210, this.treeX + 11, 192);
    // дупло: ровно та зона, что засчитывается (по высоте ±r)
    tg.fillStyle(0x1a100a).fillEllipse(G.hollow.x, G.hollow.y, 18, G.hollow.r * 2 + 2);
    tg.fillStyle(0x050302).fillEllipse(G.hollow.x, G.hollow.y + 1, 13, G.hollow.r * 2 - 3);
    // ветка для белки — слева, со стороны героя (раньше белка сидела за стволом и попасть было нельзя)
    tg.fillStyle(0x2a1c14).fillRect(G.branch.x0, G.branch.y0, G.branch.x1 - G.branch.x0, G.branch.y1 - G.branch.y0);
    tg.fillStyle(0x3e2a1c).fillRect(G.branch.x0, G.branch.y0, G.branch.x1 - G.branch.x0, 2);
    tg.fillStyle(0x2a1c14).fillTriangle(G.branch.x1, G.branch.y0 - 2, G.branch.x1, G.branch.y1 + 4, G.branch.x1 - 10, G.branch.y0);
    // крона из лиственных «клубков», не закрывает ветку и дупло
    [[-4, 6, 2.6], [-22, 18, 2.0], [16, 16, 2.1], [0, 26, 2.2], [-30, 32, 1.5], [26, 32, 1.4]].forEach(([dx, y, sc]) =>
      this.add.image(this.treeX + dx, y, `bush${Math.abs(dx) % 3}`).setScale(sc).setTint(0x9ac0a0));
    this.squirrel = this.add.container(0, 0).setVisible(false).setDepth(5);
    this.squirrel.add([
      this.add.ellipse(-6, -3, 7, 11, 0xc06a3a),            // хвост
      this.add.ellipse(0, 1, 10, 8, 0xa0502a),              // тело
      this.add.ellipse(4, -4, 6, 6, 0xa0502a),              // голова
      this.add.rectangle(5, -5, 1, 1, 0x0a0604),            // глаз
      this.add.rectangle(3, -8, 2, 2, 0xa0502a),            // ухо
    ]);
    this.impact = this.add.graphics().setDepth(41);       // где разбилась последняя бутылка

    // Герой и отшельник на пне (ржёт над тобой)
    this.hero = this.add.sprite(70, 238, this.heroId, 0).setOrigin(0.5, originY(this.heroId)).play(`${this.heroId}_idle`);
    this.add.ellipse(440, 236, 30, 8, 0x3a2818);
    this.hermitSpr = this.add.sprite(440, 236, 'hermit', 0).setOrigin(0.5, 0.97).setFlipX(true).play('hermit_idle');
    const lamp = this.add.image(425, 174, 'glow').setTint(0xffc070).setScale(1.5).setAlpha(0.6).setBlendMode('ADD');
    this.tweens.add({ targets: lamp, alpha: 0.8, duration: 900, yoyo: true, repeat: -1 });

    // Интерфейс
    this.counter = txt(this, 8, 6, '', 10, '#e8dccc', { bold: true });
    this.targetLabel = txt(this, W / 2, 8, '', 10, '#e0b040', { origin: [0.5, 0], bold: true });
    this.windLabel = txt(this, W - 8, 6, '', 9, '#6ff0e0', { origin: [1, 0] });
    this.hint = txt(this, W / 2, H - 12, '', 8, '#a898a8', { origin: 0.5 });
    this.big = txt(this, W / 2, 108, '', 16, '#f0f4ff', { origin: 0.5, bold: true, strokeThickness: 3 }).setDepth(50);
    this.sub = txt(this, W / 2, 124, '', 9, '#e8dccc', { origin: [0.5, 0], align: 'center', wrap: 380 }).setDepth(50);
    this.step = txt(this, W / 2, 24, '', 9, '#f0f4ff', { origin: [0.5, 0], bold: true, strokeThickness: 2 }).setDepth(50);
    this.mark = this.add.graphics().setDepth(39);     // подсветка цели
    this.cross = this.add.graphics().setDepth(40);
    this.powerG = this.add.graphics().setDepth(40);
    this.green = this.add.rectangle(0, 0, W, H, 0x6a9a20, 0).setOrigin(0).setDepth(45);

    this.glass = this.add.particles(0, 0, 'px', {
      speed: { min: 40, max: 140 }, gravityY: 300, lifespan: 700, scale: { start: 1.2, end: 0.4 },
      tint: [0xb8e0c0, 0x4a8a3a, 0xffffff], emitting: false,
    }).setDepth(30);
    this.splash = this.add.particles(0, 0, 'px', {
      speed: { min: 60, max: 180 }, angle: { min: 180, max: 360 }, gravityY: 320, lifespan: 1100,
      scale: { start: 2, end: 0.8 }, tint: WORLD.stink, emitting: false,
    }).setDepth(30);
    this.stinkCloud = this.add.particles(70, 190, 'px', {
      x: { min: -14, max: 14 }, speedY: { min: -20, max: -8 }, lifespan: 1500, scale: { start: 1.5, end: 3 },
      alpha: { start: 0.6, end: 0 }, tint: WORLD.stink, frequency: 60, emitting: false,
    }).setDepth(31);

    this.kbAngle = 0.75;
    this.keys = this.input.keyboard.addKeys({ up: 'UP', down: 'DOWN', w: 'W', s: 'S' });
    this.input.keyboard.on('keydown-SPACE', (e) => { if (!e.repeat) this.spaceDown(); });
    this.input.keyboard.on('keyup-SPACE', () => this.spaceUp());
    this.input.on('pointerdown', (p) => this.pointerDown(p));
    this.input.on('pointermove', (p) => this.pointerMove(p));
    this.input.on('pointerup', () => this.pointerUp());
    this.showRules();
  }

  async useCustomMusic(fresh = false) {
    const blob = await loadTrack('m_bottles');
    if (!blob) return;
    const key = 'custom_m_bottles';
    const play = () => { if (this.scene.isActive()) { audio(this.game).currentKey = null; audio(this.game).music(key, this, 600); } };
    if (!fresh && this.game.cache.audio.exists(key)) return play();
    decodeInto(this.game, key, blob, (ok) => { if (ok) { play(); this.flashNote('Играет твоя музыка'); } else this.flashNote('Не получилось прочитать файл'); });
  }

  flashNote(t) {
    const n = txt(this, this.scale.width / 2, this.scale.height - 24, t, 8, '#6ff0e0', { origin: 0.5, strokeThickness: 2 }).setDepth(70);
    this.tweens.add({ targets: n, alpha: 0, delay: 2200, duration: 600, onComplete: () => n.destroy() });
  }

  // Правила перед первой бутылкой: что, куда и как кидать
  showRules() {
    const W = this.scale.width;
    this.state = 'rules';
    const o = [];
    o.push(this.add.rectangle(W / 2, 132, 390, 186, 0x07040c, 0.9).setStrokeStyle(1, 0xe0b040).setDepth(60));
    o.push(txt(this, W / 2, 52, 'БУТЫЛКИ В СОСНУ', 12, '#e0b040', { origin: 0.5, bold: true }).setDepth(61));
    o.push(txt(this, W / 2, 68, 'Отшельник выставил 10 пустых бутылок. Кидай их в сосну справа.\nЦель броска подсвечена золотым кругом: ствол, дупло или белка на ветке.',
      8, '#e8dccc', { origin: [0.5, 0], align: 'center', wrap: 370 }).setDepth(61));
    o.push(txt(this, W / 2 - 176, 104, 'МЫШЬЮ — КАК РОГАТКА', 9, '#6ff0e0', { bold: true }).setDepth(61));
    o.push(txt(this, W / 2 - 176, 116, 'Зажми левую кнопку и тяни мышь назад, влево-вниз: дальше — сильнее.\nПунктир показывает начало полёта. Отпустил — бросок.', 8, '#c8bcd0', { wrap: 352 }).setDepth(61));
    o.push(txt(this, W / 2 - 176, 150, 'КЛАВИАТУРОЙ', 9, '#6ff0e0', { bold: true }).setDepth(61));
    o.push(txt(this, W / 2 - 176, 162, 'W/S или ↑/↓ — угол. Держи Пробел — копится сила, отпусти — бросок.\nБутылку сносит ветер (вверху справа). Попала в цель — засчитано.', 8, '#c8bcd0', { wrap: 352 }).setDepth(61));
    o.push(txt(this, W / 2, 196, 'L — своя музыка (mp3 с компьютера, только у тебя) · Delete — встроенная', 7, '#8a7e98', { origin: 0.5 }).setDepth(61));
    o.push(txt(this, W / 2, 214, 'Клик или Пробел — начать', 9, '#ffe08a', { origin: 0.5, bold: true }).setDepth(61));
    this.rules = o;
  }

  nextBottle() {
    this.n++;
    if (this.n > TOTAL) return this.finish();
    this.big.setText(''); this.sub.setText('');
    this.target = TARGETS[(this.n - 1) % TARGETS.length];
    this.wind = Phaser.Math.FloatBetween(-1, 1);
    this.counter.setText(`Бутылка ${this.n}/${TOTAL} · попаданий ${this.hits}`);
    this.targetLabel.setText(`Цель: ${this.target.name}`);
    this.windLabel.setText(`ветер ${this.wind < 0 ? '←' : '→'} ${Math.round(Math.abs(this.wind) * 10)}`);
    const sq = this.target.type === 'squirrel';
    this.squirrel.setVisible(sq); this.impact.clear();

    // Бутылка в руке
    this.inHand?.destroy();
    this.inHand = this.add.image(HAND.x, HAND.y, 'bottle').setScale(1.4).setDepth(20);

    if (this.n === STINKY_BOTTLE) return this.stinkyBottle();
    this.state = 'aim';
    this.drag = null; this.kbPower = 0; this.kbCharging = false;
    this.step.setText('Тяни мышь назад и отпусти — или держи и отпусти Пробел');
    this.hint.setText('');
  }

  // Шестая бутылка: сюрприз
  stinkyBottle() {
    this.state = 'cutscene';
    this.hint.setText(''); this.step.setText('');
    this.tweens.add({ targets: this.inHand, angle: { from: -8, to: 8 }, duration: 70, yoyo: true, repeat: 8 });
    this.time.delayedCall(900, () => {
      this.sub.setText('*хрусь*');
      this.sfx('s_glass', { volume: 0.4, rate: 1.6 });
    });
    this.time.delayedCall(1400, () => {
      this.inHand.destroy();
      this.splash.explode(70, 88, 196);
      this.glass.explode(16, 88, 200);
      this.sfx('s_glass'); this.sfx('s_splash');
      this.time.delayedCall(500, () => this.sfx('s_hurt', { rate: 0.9 }));
      this.hero.play(`${this.heroId}_hurt`);
      this.time.delayedCall(2500, () => this.hero.play(`${this.heroId}_idle`));
      this.hero.setTint(0x9ad050);
      this.stinkCloud.emitting = true;
      this.cameras.main.shake(400, 0.012);
      this.tweens.add({ targets: this.green, fillAlpha: 0.45, duration: 150, yoyo: true, hold: 500 });
      this.big.setColor('#8ad040').setText('ФУУУУУУ, БЛЯ!');
      this.sub.setText('Шестая бутылка треснула прямо в руке и окатила тебя чем-то тёплым, зелёным и едким.\nОтшельник ржёт так, что падает с пня.');
      this.tweens.add({ targets: this.hero, x: { from: 66, to: 74 }, duration: 50, yoyo: true, repeat: 12 });
    });
    // Надпись висит, пока игрок сам не нажмёт пробел (или клик)
    this.time.delayedCall(2600, () => {
      this.state = 'stinkwait';
      this.hint.setText('Пробел — дальше');
    });
  }

  // ---------- УПРАВЛЕНИЕ ----------
  pointerDown(p) {
    if (this.state === 'rules') return this.closeRules();
    if (this.state === 'stinkwait') return this.afterStink();
    if (this.state !== 'aim') return;
    this.drag = { x: p.x, y: p.y, cx: p.x, cy: p.y };
  }

  pointerMove(p) { if (this.drag) { this.drag.cx = p.x; this.drag.cy = p.y; } }

  pointerUp() {
    if (this.state !== 'aim' || !this.drag) return;
    const v = this.dragVelocity();
    this.drag = null;
    if (!v) return;
    this.throwBottle(v.vx, v.vy);
  }

  spaceDown() {
    if (this.state === 'rules') return this.closeRules();
    if (this.state === 'stinkwait') return this.afterStink();
    if (this.state === 'aim' && !this.kbCharging) { this.kbCharging = true; this.kbPower = 0; }
  }

  spaceUp() {
    if (this.state !== 'aim' || !this.kbCharging) return;
    this.kbCharging = false;
    const sp = 120 + this.kbPower * (MAX_SPEED - 120);
    this.throwBottle(Math.cos(this.kbAngle) * sp, -Math.sin(this.kbAngle) * sp);
  }

  closeRules() {
    this.rules.forEach((x) => x.destroy());
    this.sfx('s_click');
    this.nextBottle();
  }

  afterStink() {
    this.sfx('s_click');
    this.big.setColor('#f0f4ff');
    this.nextBottle();
  }

  // Рогатка: тянешь назад — бросок вперёд. Скорость растёт с длиной «натяжки».
  dragVelocity() {
    const d = this.drag;
    const dx = d.x - d.cx, dy = d.y - d.cy;
    const len = Math.hypot(dx, dy);
    if (len < 6) return null;
    const k = Math.min(len, MAX_PULL) / MAX_PULL;
    const sp = 90 + k * (MAX_SPEED - 90);
    return { vx: (dx / len) * sp, vy: (dy / len) * sp, k };
  }

  targetPoint(time) {
    const G = this.geom, t = this.target.type;
    if (t === 'trunk') return { x: this.treeX, y: 160, r: 12 };
    if (t === 'hollow') return { x: G.hollow.x, y: G.hollow.y, r: G.hollow.r };
    const sq = squirrelAt(G, time);
    if (!this.sqFalling) this.squirrel.setPosition(sq.x, sq.y).setAngle(0);
    return sq;
  }

  update(time, delta) {
    const dt = delta / 1000;
    this.cross.clear(); this.powerG.clear(); this.mark.clear();
    if (this.target) this.tp = this.targetPoint(time);
    if (this.tp && (this.state === 'aim' || this.state === 'flying')) {
      // золотой круг вокруг цели и стрелка над ней
      const pulse = 1 + Math.sin(time / 160) * 0.15;
      this.mark.lineStyle(2, 0xe0b040, 0.9).strokeCircle(this.tp.x, this.tp.y, (this.tp.r + 3) * pulse);
      const ay = this.tp.y - this.tp.r - 14 + Math.sin(time / 200) * 2;
      this.mark.fillStyle(0xe0b040, 1).fillTriangle(this.tp.x - 5, ay - 6, this.tp.x + 5, ay - 6, this.tp.x, ay);
    }
    if (this.state === 'aim') {
      // клавиатура: угол и накопление силы
      const k = this.keys;
      if (k.up.isDown || k.w.isDown) this.kbAngle = Math.min(1.35, this.kbAngle + 1.2 * dt);
      if (k.down.isDown || k.s.isDown) this.kbAngle = Math.max(0.1, this.kbAngle - 1.2 * dt);
      if (this.kbCharging) this.kbPower = Math.min(1, this.kbPower + dt / 1.1);
      let v = null, k01 = 0;
      if (this.drag) { v = this.dragVelocity(); k01 = v?.k || 0; }
      else {
        const sp = 120 + this.kbPower * (MAX_SPEED - 120);
        v = { vx: Math.cos(this.kbAngle) * sp, vy: -Math.sin(this.kbAngle) * sp };
        k01 = this.kbPower;
      }
      if (v) this.drawPreview(v, this.drag ? 0.42 : 0.3);
      // резинка рогатки и шкала силы у героя
      if (this.drag) this.cross.lineStyle(1, 0xc8bcd0, 0.7).lineBetween(this.drag.x, this.drag.y, this.drag.cx, this.drag.cy);
      const x = HAND.x - 30, y = HAND.y - 70, h = 50;
      this.powerG.fillStyle(0x07040c).fillRect(x - 2, y - 2, 8, h + 4);
      this.powerG.fillStyle(0x2a1a44).fillRect(x, y, 4, h);
      this.powerG.fillStyle(k01 > 0.85 ? 0xff6030 : 0xe0b040).fillRect(x, y + h * (1 - k01), 4, h * k01);
    }
    if (this.state === 'flying') this.stepBottle(dt, time);
  }

  // Пунктир начала траектории (дальше — угадывай сам)
  drawPreview(v, secs) {
    let x = HAND.x, y = HAND.y, vx = v.vx, vy = v.vy;
    const st = 1 / 60;
    for (let i = 0; i * st < secs; i++) {
      vx += this.wind * WIND_ACC * st; vy += GRAVITY * st;
      x += vx * st; y += vy * st;
      if (i % 3 === 0) { const a = 1 - 0.6 * (i * st) / secs; this.cross.fillStyle(0x0e0c12, a).fillRect(Math.round(x) - 1, Math.round(y) - 1, 4, 4); this.cross.fillStyle(0xffe08a, a).fillRect(Math.round(x), Math.round(y), 2, 2); }
    }
  }

  throwBottle(vx, vy) {
    this.state = 'flying';
    this.hint.setText(''); this.step.setText('');
    this.fly = { b: this.inHand, vx, vy, crossY: null };
    this.inHand = null;
    this.hero.play({ key: `${this.heroId}_attack`, frameRate: 16 });
    this.hero.once('animationcomplete', () => this.hero.play(`${this.heroId}_idle`));
    this.sfx('s_throw');
  }

  // Полёт с настоящей физикой (src/systems/bottlePhysics.js): гравитация + ветер,
  // шаг дробится, чтобы бутылка не проскакивала дупло и белку на медленном кадре
  stepBottle(dt, time) {
    const f = this.fly, b = f.b;
    const st = { x: b.x, y: b.y, vx: f.vx, vy: f.vy };
    const px = st.x;
    const sq = this.target.type === 'squirrel' ? squirrelAt(this.geom, time) : null;
    const zone = flyStep(st, Math.min(dt, 0.1), this.wind, this.geom, sq);
    b.setPosition(st.x, st.y); f.vx = st.vx; f.vy = st.vy;
    b.angle += 14 * (dt * 60);
    if (f.crossY === null && px < this.geom.trunk.x0 && st.x >= this.geom.trunk.x0) f.crossY = st.y;
    if (zone) this.resolve(b, zone);
  }

  resolve(b, zone) {
    this.state = 'result';
    const x = b.x, y = b.y, t = this.target.type;
    b.destroy();
    // крестик там, где бутылка разбилась — видно, куда попал
    this.impact.clear().lineStyle(2, 0xffe08a, 1).lineBetween(x - 4, y - 4, x + 4, y + 4).lineBetween(x - 4, y + 4, x + 4, y - 4);
    const where = { trunk: 'в ствол', hollow: 'в дупло', squirrel: 'в белку', branch: 'в ветку', crown: 'в крону' }[zone];
    if (isHit(t, zone)) {
      this.hits++;
      this.glass.explode(22, x, y);
      this.sfx('s_glass');
      this.cameras.main.shake(100, 0.004);
      this.big.setText(t === 'squirrel' ? 'БЕЛКА В АУТЕ!' : t === 'hollow' ? 'ПРЯМО В ДУПЛО!' : 'ПОПАЛ!');
      this.sub.setText(zone === 'hollow' && t === 'trunk' ? 'Ещё и в дупло. Засчитано.' : '');
      if (t === 'squirrel') {
        this.sqFalling = true;
        this.tweens.add({ targets: this.squirrel, y: '+=150', angle: 360, duration: 700, ease: 'Quad.in',
          onComplete: () => { this.squirrel.setVisible(false).setAngle(0); this.sqFalling = false; } });
      }
    } else {
      if (zone === 'ground') { this.glass.explode(8, x, this.geom.groundY); this.sfx('s_glass', { volume: 0.4 }); }
      else if (where) { this.glass.explode(12, x, y); this.sfx('s_glass', { volume: 0.6 }); }
      this.big.setText(where ? `Дзынь — ${where}` : 'Мимо');
      // подсказка: выше или ниже цели прошла бутылка (по высоте у ствола или в точке удара)
      const ty = this.tp.y, cy = where ? y : this.fly.crossY;
      const dir = cy === null ? 'Не долетела — тяни сильнее.'
        : cy < ty - 4 ? 'Выше цели — тяни слабее или бросай положе.'
        : cy > ty + 4 ? 'Ниже цели — тяни сильнее или бросай круче.' : 'Почти! Совсем чуть-чуть.';
      this.sub.setText(`Цель — ${this.target.name}. ${dir}`);
    }
    this.counter.setText(`Бутылка ${this.n}/${TOTAL} · попаданий ${this.hits}`);
    this.time.delayedCall(isHit(t, zone) ? 1500 : 2600, () => this.nextBottle());
  }

  finish() {
    this.state = 'done';
    this.targetLabel.setText('');
    this.big.setText(`Итог: ${this.hits} из ${TOTAL}`);
    this.sub.setText('Пробел — вернуться в лес');
    this.input.keyboard.once('keydown-SPACE', () => {
      this.scene.stop();
      this.scene.resume('Forest', { from: 'bottles', hits: this.hits });
    });
  }
}
