import { txt } from './ui.js';
import { save } from './save.js';

// Обучение по ходу игры: подсказка появляется, когда она нужна, и пропадает, когда игрок это сделал.
// Каждая показывается один раз за прохождение (флаг flag в сохранении).
const near = (s, r) => s.enemies.getChildren().some((e) => e.active && Math.hypot(e.x - s.player.x, e.y - s.player.y) < r);

const STEPS = [
  { flag: 'tutMove', text: 'WASD — идти  ·  Shift — бежать', early: true,
    when: () => true, done: (s, m) => Math.hypot(s.player.x - m.x, s.player.y - m.y) > 90 },
  { flag: 'tutGuard', text: 'Враг покраснел — сейчас ударит!  Пробел — перекат  ·  Ctrl / ПКМ / F — щит', early: true,
    when: (s) => s.enemies.getChildren().some((e) => e.state === 'windup' && Math.hypot(e.x - s.player.x, e.y - s.player.y) < 120),
    done: (s) => s.dodging || s.blocking },
  { flag: 'tutHit', text: 'ЛКМ или J — удар  ·  держи и отпусти — сильный удар', early: true,
    when: (s) => near(s, 200), done: (s, m) => s.swings - m.swings >= 3 },
  { flag: 'tutHero', text: '1  2  3 — сменить героя: меч, магия или лук', early: true,
    when: (s) => s.saveData.flags.tutHit && !near(s, 260), done: (s, m) => s.heroId !== m.hero },
  { flag: 'tutMap', text: 'Tab — карта и план', early: true,
    when: (s) => s.saveData.flags.tutHero && !near(s, 260), done: (s) => s.mapOpened },
  { flag: 'tutRage', text: 'Ярость накопилась! R — выпустить', when: (s) => s.st.rage >= 100 && near(s, 260), done: (s) => s.st.raging > 0 },
];
const SHOW_MS = 14000;   // не послушался — не надоедаем

export class Tutor {
  constructor(scene) {
    this.s = scene; this.cur = null; this.left = 0;
    const W = scene.scale.width;
    this.t = txt(scene, W / 2, 0, '', 9, '#fff0c8', { origin: 0.5, strokeThickness: 2, bold: true }).setScrollFactor(0).setDepth(9702).setVisible(false);
    this.bg = scene.add.rectangle(W / 2, 0, 10, 18, 0x0a0710, 0.88).setStrokeStyle(1, 0xc8a060).setScrollFactor(0).setDepth(9701).setVisible(false);
  }

  update(delta) {
    const s = this.s, f = s.saveData.flags;
    const quiet = s.dialogue.active || s.busy || s.cinematic || s.levelUpOpen;
    if (this.cur && !quiet) {
      this.shown += delta;
      const c = this.cur;
      if ((c.done(s, this.mark) && this.shown > 900) || this.shown > SHOW_MS) { f[c.flag] = true; save(s.saveData); this.cur = null; this.pause = 700; }
    } else if (!this.cur && !quiet && (this.pause = (this.pause || 0) - delta) <= 0) {
      const c = STEPS.find((k) => !f[k.flag] && !(k.early && f.bottlesDone) && k.when(s));
      if (c) {
        this.cur = c; this.shown = 0;
        this.mark = { x: s.player.x, y: s.player.y, hero: s.heroId, swings: s.swings };
        this.t.setText(c.text); this.bg.setSize(this.t.width + 20, 20); this.bg.setOrigin(0.5);
      }
    }
    const on = !!this.cur && !quiet, y = s.scale.height - (s.bossBar ? 56 : 32);
    this.t.setVisible(on).setY(y); this.bg.setVisible(on).setY(y);
  }
}
