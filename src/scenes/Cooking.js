import Phaser from 'phaser';
import { txt } from '../systems/ui.js';
import { audio } from '../systems/audio.js';

// Мини-игра «Ужин на костре»: три блюда на палке над огнём.
// Держи Пробел — опускаешь в пламя (жарится быстро, легко сжечь), отпустил — поднимаешь.
// E — снять. Идеально — когда шкала готовности в зелёной зоне.
const FOODS = [
  { key: 'food_shroom', name: 'Грибы на палке', speed: 1.0, lines: { raw: 'Сырые. Хрустят, как совесть Регента.', ok: 'Нормально. Грибы как грибы.', good: 'Золотистые, пахнут лесом. Идеально.', burnt: 'Угольки с грибным привкусом.' } },
  { key: 'food_hare', name: 'Что-то, похожее на зайца', speed: 0.75, lines: { raw: 'Внутри ещё прыгает.', ok: 'Жуётся. Долго, но жуётся.', good: 'Сочное мясо. Ярка чуть не заплакала.', burnt: 'Заяц стал чёрным, как душа Аурелия.' } },
  { key: 'food_bread', name: 'Хлеб с базара', speed: 1.4, lines: { raw: 'Тёплый, но сырой. Как обещания.', ok: 'Подсушил. Сойдёт.', good: 'Хрустящая корка. Почти как дома.', burnt: 'Сухарь. Можно точить меч.' } },
];
const ZONE = [60, 85];

export class CookingScene extends Phaser.Scene {
  constructor() { super('Cooking'); }

  init(data) { this.heroId = data.hero; }

  create() {
    const W = this.scale.width, H = this.scale.height;
    this.sfx = (k, o) => audio(this.game).sfx(k, o);
    audio(this.game).music('m_campfire', this, 800);
    this.idx = 0; this.score = 0; this.results = [];

    // ночь, тёмный лес вокруг
    const sky = this.add.graphics();
    [0x080a12, 0x0c1018, 0x10161c, 0x141c20, 0x182226].forEach((c, i) => sky.fillStyle(c).fillRect(0, i * 54, W, 55));
    for (let i = 0; i < 9; i++) {
      this.add.image(i * 60 + Phaser.Math.Between(-10, 10), 200 + Phaser.Math.Between(-8, 8), `tree${Phaser.Math.Between(0, 4)}`)
        .setOrigin(0.5, 1).setScale(Phaser.Math.FloatBetween(0.9, 1.2)).setTint(0x1a2420).setFlipX(Math.random() < 0.5);
    }
    this.add.rectangle(0, 200, W, H - 200, 0x14100c).setOrigin(0);

    // костёр: угли, пламя частицами, тёплый свет
    const fx = W / 2, fy = 222;
    this.add.image(fx, fy + 4, 'campfire').setScale(5).setDepth(2);
    this.glow = this.add.image(fx, fy - 20, 'glow').setTint(0xff8a2a).setScale(5).setAlpha(0.45).setBlendMode('ADD').setDepth(1);
    this.tweens.add({ targets: this.glow, alpha: 0.6, scale: 5.4, duration: 220, yoyo: true, repeat: -1 });
    this.flame = this.add.particles(fx, fy - 6, 'px', {
      x: { min: -26, max: 26 }, speedY: { min: -110, max: -50 }, speedX: { min: -10, max: 10 }, lifespan: { min: 300, max: 800 },
      scale: { start: 4, end: 0.4 }, tint: [0xffd070, 0xff8a2a, 0xd84020], blendMode: 'ADD', frequency: 12,
    }).setDepth(3);
    this.smoke = this.add.particles(fx, fy - 60, 'px', {
      x: { min: -20, max: 20 }, speedY: { min: -40, max: -20 }, lifespan: 1800, scale: { start: 2, end: 6 },
      alpha: { start: 0.25, end: 0 }, tint: 0x302830, frequency: 120,
    }).setDepth(4);

    // палка с едой: держат две рогатины
    this.add.rectangle(fx - 90, fy - 30, 4, 70, 0x4a3420).setDepth(5);
    this.add.rectangle(fx + 90, fy - 30, 4, 70, 0x4a3420).setDepth(5);
    this.stickY = 120;
    this.stick = this.add.rectangle(fx, this.stickY, 220, 4, 0x6a4a28).setDepth(6);
    this.food = this.add.image(fx, this.stickY, FOODS[0].key).setScale(2).setDepth(7);
    this.sizzle = this.sound.add('s_sizzle', { loop: true, volume: 0 }); this.sizzle.play();

    // шкала готовности справа
    const gx = W - 40, gy0 = 60, gh = 150;
    this.add.rectangle(gx, gy0 + gh / 2, 14, gh + 4, 0x0c0810).setStrokeStyle(1, 0x5a4a68);
    this.add.rectangle(gx, gy0 + gh - (ZONE[1] / 110) * gh, 10, ((ZONE[1] - ZONE[0]) / 110) * gh, 0x408040, 0.8).setOrigin(0.5, 0);
    this.gauge = this.add.rectangle(gx, gy0 + gh, 10, 0, 0xffb050).setOrigin(0.5, 1);
    this.gaugeH = gh;
    txt(this, gx, gy0 - 10, 'готовность', 7, '#c8bcd0', { origin: 0.5 });

    this.title = txt(this, W / 2, 20, '', 11, '#ffe08a', { origin: 0.5, pixel: true, strokeThickness: 3 });
    this.note = txt(this, W / 2, 40, '', 9, '#e8dccc', { origin: 0.5, strokeThickness: 3 });
    txt(this, W / 2, H - 12, 'Держи Пробел — в огонь · отпусти — поднять · E — снять с огня', 8, '#8a7e98', { origin: 0.5 });

    this.keys = this.input.keyboard.addKeys({ space: 'SPACE', e: 'E' });
    this.input.keyboard.on('keydown-E', () => this.takeOff());
    this.nextFood();
  }

  nextFood() {
    const f = FOODS[this.idx];
    this.cur = { ...f, done: 0, heat: 0 };
    this.food.setTexture(f.key).clearTint().setAlpha(1).setY(this.stickY);
    this.title.setText(`${this.idx + 1}/3 · ${f.name}`);
    this.note.setText('');
    this.locked = false;
  }

  update(_t, delta) {
    if (!this.cur || this.locked) return;
    const dt = delta / 1000, c = this.cur;
    const down = this.keys.space.isDown;
    // палка плавно опускается/поднимается, жар зависит от высоты над огнём
    const target = down ? 196 : 120;
    this.stickY = Phaser.Math.Linear(this.stickY, target, Math.min(1, dt * 4));
    c.heat = Phaser.Math.Clamp((this.stickY - 120) / 76, 0, 1);
    c.done += (2 + c.heat * c.heat * 38) * c.speed * dt;
    this.stick.y = this.stickY; this.food.y = this.stickY - 2;
    this.food.angle = Math.sin(this.time.now / 300) * 4;
    this.sizzle.setVolume((0.15 + c.heat * 0.6) * audio(this.game).vol.sfx);
    // цвет: сырой — бледный, готовый — свой, перегоревший — чёрный
    const d = c.done;
    const col = d < ZONE[0] ? { r: 255, g: 230 + 25 * d / ZONE[0], b: 220 + 35 * d / ZONE[0] }
      : d < 100 ? { r: 255, g: 255 - (d - ZONE[0]) * 1.2, b: 255 - (d - ZONE[0]) * 2.4 }
        : { r: Math.max(40, 207 - (d - 100) * 5), g: Math.max(30, 207 - (d - 100) * 6), b: Math.max(24, 159 - (d - 100) * 5) };
    this.food.setTint(Phaser.Display.Color.GetColor(col.r, col.g, col.b));
    this.gauge.setSize(10, Math.min(1, d / 110) * this.gaugeH);
    this.gauge.fillColor = d < ZONE[0] ? 0xffb050 : d <= ZONE[1] ? 0x60d060 : 0xd04030;
    if (d > 100 && !c.smoked) { c.smoked = true; this.note.setText('Дым! Горит!'); this.smoke.frequency = 30; }
    if (d > 130) this.takeOff();
  }

  takeOff() {
    if (this.locked || !this.cur) return;
    this.locked = true;
    const c = this.cur, d = c.done;
    const res = d < 45 ? 'raw' : d < ZONE[0] || (d > ZONE[1] && d <= 100) ? 'ok' : d <= ZONE[1] ? 'good' : 'burnt';
    const pts = { raw: 0, ok: 1, good: 2, burnt: 0 }[res];
    this.score += pts; this.results.push(res);
    this.smoke.frequency = 120;
    this.sizzle.setVolume(0);
    this.sfx(pts === 2 ? 's_levelup' : 's_click', { volume: 0.6 });
    this.note.setText(c.lines[res]);
    this.tweens.add({ targets: this.food, y: this.food.y - 20, alpha: 0, duration: 800, delay: 1400 });
    this.time.delayedCall(2600, () => {
      this.idx++;
      if (this.idx < FOODS.length) this.nextFood();
      else this.finish();
    });
  }

  finish() {
    this.sizzle.stop();
    this.title.setText(`Ужин готов: ${this.score} из 6`);
    this.note.setText(this.score >= 5 ? 'Лучший ужин за годы.' : this.score >= 3 ? 'Съедобно. Бывало хуже.' : 'Ну... хотя бы горячее.');
    this.time.delayedCall(2600, () => {
      this.scene.stop();
      this.scene.resume('Forest', { from: 'cooking', score: this.score });
    });
  }
}
