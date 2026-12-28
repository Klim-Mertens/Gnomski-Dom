import Phaser from 'phaser';
import { txt } from '../systems/ui.js';
import { audio } from '../systems/audio.js';
import { HEROES, HERO_IDS } from '../data/heroes.js';
import { ENDING } from '../data/texts.js';
import { ENDING_JOY } from '../data/joyTexts.js';
import { buildLandscape } from './Intro.js';

const plural = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many);

// Карточка итогов после Истока (part пустой) и в самом конце, после эпилога (part: 'joy'): время, смерти, убийства, любимый герой и звание за прохождение
export class EndingScene extends Phaser.Scene {
  constructor() { super('Ending'); }

  init(data) { this.save = data.save; this.done = false; this.joy = data.part === 'joy'; }

  create() {
    const W = this.scale.width, H = this.scale.height, { stats: s, flags: f, level } = this.save;
    const T = this.joy ? { ...ENDING, ...ENDING_JOY } : ENDING;
    if (!this.joy || !audio(this.game).currentKey?.endsWith('m_credits')) audio(this.game).music('m_dawn', this, 1500);   // музыка титров доигрывает на карточке
    this.land = buildLandscape(this, 0, this.joy ? 'city' : 'snow');
    this.panT = 0;
    this.add.rectangle(0, 0, W, H, 0x0a0710, 0.62).setOrigin(0);
    this.cameras.main.fadeIn(1500);
    txt(this, W / 2, 24, T.title, 16, '#e0b040', { origin: 0.5, pixel: true, strokeThickness: 4 });
    txt(this, W / 2, 44, T.sub, 9, '#c8b8a8', { origin: 0.5 });

    const min = Math.floor(s.time / 60000), sec = Math.floor(s.time / 1000) % 60;
    const fav = [...HERO_IDS].sort((a, b) => s[b] - s[a])[0];
    const rows = [
      ['Время в пути', `${min} ${plural(min, 'минута', 'минуты', 'минут')} ${sec} с`],
      ['Уровень отряда', `${level}`],
      ['Убито', `${s.kills}`, s.kills > 60 ? ENDING.killsMany : ENDING.killsFew],
      ['Смертей', `${s.deaths}`, s.deaths === 0 ? ENDING.deaths0 : s.deaths < 6 ? ENDING.deathsFew : ENDING.deathsMany],
      ['Любимый герой', HEROES[fav].name, ENDING.fav[fav]],
      ['Мужик с базара', f.crazyDone ? 'получил пизды' : 'так и ждёт', f.crazyDone ? ENDING.crazyYes : ENDING.crazyNo],
      ['Старый Лесоруб', f.evLumber ? 'дерево упало' : 'всё ещё рубит'],
    ];
    rows.forEach(([a, b, c], i) => {
      const y = 66 + i * 19;
      const line = [txt(this, 62, y, a, 9, '#a89cb0'), txt(this, 178, y, b, 9, '#f0e6d6', { bold: true })];
      if (c) line.push(txt(this, 290, y, c, 8, '#8ad0a0'));
      line.forEach((t) => t.setAlpha(0));
      this.tweens.add({ targets: line, alpha: 1, duration: 500, delay: 900 + i * 450, onStart: () => audio(this.game).sfx('s_click', { volume: 0.6 }) });
    });

    const rank = ENDING.ranks.find((r) => s.deaths <= r.max).name;
    const t = txt(this, W / 2, 214, `Звание: ${rank}`, 12, '#ffe08a', { origin: 0.5, bold: true, strokeThickness: 3 }).setAlpha(0).setScale(1.6);
    this.tweens.add({ targets: t, alpha: 1, scale: 1, duration: 450, ease: 'Back.out', delay: 4400, onStart: () => audio(this.game).sfx('s_levelup') });
    const hint = txt(this, W / 2, 246, T.hint, 8, '#c8b8a8', { origin: 0.5 }).setAlpha(0);
    this.tweens.add({ targets: hint, alpha: 1, duration: 600, delay: 5200 });

    const go = () => this.finish();
    this.time.delayedCall(2500, () => {
      ['SPACE', 'ENTER', 'E'].forEach((k) => this.input.keyboard.on(`keydown-${k}`, go));
      this.input.on('pointerdown', go);
    });
  }

  update(_t, dt) { this.panT = Math.min(160, this.panT + dt * 0.004); this.land.pan(this.panT); }

  finish() {
    if (this.done) return;
    this.done = true;
    this.cameras.main.fadeOut(1000, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => (this.joy ? this.scene.start('City', { save: this.save, entry: 'joy' }) : this.scene.start('Forest', { save: this.save, entry: 'snow' })));
  }
}
