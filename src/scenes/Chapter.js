import Phaser from 'phaser';
import { txt } from '../systems/ui.js';
import { audio } from '../systems/audio.js';
import { CHAPTERS } from '../data/texts.js';
import { buildLandscape } from './Intro.js';

// Катсцена между главами: пейзаж с параллаксом, название главы и пара строк истории.
const MUSIC = { city: 'm_city', fortress: 'm_fortress', hut: 'm_forest', cellar: 'm_city', snow: 'm_snow', source: 'm_source', joy: 'm_joy', epilogue: 'm_dawn' };
const LAND = { hut: 'snow', cellar: 'city', snow: 'snow', source: 'snow', joy: 'city', epilogue: 'city' };

export class ChapterScene extends Phaser.Scene {
  constructor() { super('Chapter'); }

  init(data) { this.data_ = data; this.done = false; }

  create() {
    const { chapter } = this.data_;
    const W = this.scale.width, H = this.scale.height;
    const ch = CHAPTERS[chapter];
    audio(this.game).music(MUSIC[chapter], this, 2000);
    this.land = buildLandscape(this, 0, LAND[chapter] || chapter);
    this.panT = 0;
    this.cameras.main.fadeIn(1800);

    this.add.rectangle(0, 0, W, 26, 0x000000).setOrigin(0).setDepth(10);
    this.add.rectangle(0, H - 40, W, 40, 0x000000).setOrigin(0).setDepth(10);
    const title = txt(this, W / 2, 56, ch.title, 14, '#e8dccc', { origin: 0.5, pixel: true, strokeThickness: 4 }).setDepth(11).setAlpha(0);
    this.tweens.add({ targets: title, alpha: 1, duration: 1500, delay: 600 });
    this.tweens.add({ targets: title, alpha: 0, duration: 1200, delay: 7000 });
    this.caption = txt(this, W / 2, H - 20, '', 10, '#e8dccc', { origin: 0.5, align: 'center', wrap: 440 }).setDepth(11);
    txt(this, W - 8, 13, 'Пробел — пропустить', 8, '#8a7e98', { origin: [1, 0.5] }).setDepth(11);

    let i = 0;
    const next = () => {
      if (i >= ch.lines.length) return this.finish();
      this.caption.setAlpha(0).setText(ch.lines[i++]);
      this.tweens.add({ targets: this.caption, alpha: 1, duration: 900 });
      // каждая строка висит дольше (≈6 с + по длине), чтобы спокойно дочитать
      const hold = Math.max(6000, 3000 + ch.lines[i - 1].length * 55);
      this.tweens.add({ targets: this.caption, alpha: 0, duration: 700, delay: hold });
      this.time.delayedCall(hold + 900, next);
    };
    this.time.delayedCall(2200, next);
    this.input.keyboard.on('keydown-SPACE', () => this.finish());
    this.input.keyboard.on('keydown-ENTER', () => this.finish());
    this.input.keyboard.on('keydown-L', () => this.finish());
  }

  update(_t, dt) {
    this.panT = Math.min(160, this.panT + dt * 0.008);
    this.land.pan(this.panT);
  }

  finish() {
    if (this.done) return;
    this.done = true;
    const { next, chapter, ...rest } = this.data_;
    this.cameras.main.fadeOut(1200, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(next, rest));
  }
}
