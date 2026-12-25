import Phaser from 'phaser';
import { txt } from '../systems/ui.js';
import { audio } from '../systems/audio.js';
import { save } from '../systems/save.js';

const FIELDS = ['Forest', 'City', 'Fortress', 'Source', 'Joy', 'JoyHouse'];
const GAMES = ['Bottles', 'Snow', 'Cellar', 'Cooking'];
const CONTROLS = [
  ['WASD', 'ходить, Shift — бег'], ['Пробел', 'перекат, дальше в диалоге'], ['ЛКМ / J', 'удар, держать — сильный'],
  ['Ctrl / ПКМ / F', 'щит'], ['1 2 3', 'сменить героя'], ['X / колесо', 'сменить оружие'], ['R', 'ярость, когда шкала полна'],
  ['E', 'действие'], ['Tab / Q', 'карта и план'], ['M', 'звук вкл / выкл'],
];

// Меню паузы (Esc / P): громкость, управление, выход в главное меню
export class PauseScene extends Phaser.Scene {
  constructor() { super('Pause'); }

  create({ paused }) {
    this.paused = paused;
    const W = this.scale.width, H = this.scale.height, a = audio(this.game);
    // звуки-петли (костёр, толпа, ветер) замолкают, музыка играет — чтобы было слышно, что настраиваешь
    this.loops = this.sound.getAllPlaying().filter((s) => s.loop && s.key.startsWith('s_'));
    this.loops.forEach((s) => s.pause());

    this.add.rectangle(0, 0, W, H, 0x07040c, 0.86).setOrigin(0).setInteractive();
    txt(this, W / 2, 28, 'ПАУЗА', 16, '#d8283a', { origin: 0.5, pixel: true, strokeThickness: 4 });

    const vol = (kind, name) => ({
      label: () => `${name}  ${'■'.repeat(Math.round(a.vol[kind] * 10))}${'·'.repeat(10 - Math.round(a.vol[kind] * 10))}  ${Math.round(a.vol[kind] * 100)}%`,
      side: (d) => { a.setVolume(kind, a.vol[kind] + d * 0.1); if (kind === 'sfx') a.sfx('s_hit'); },
    });
    this.rows = [
      { label: () => 'Продолжить', go: () => this.close() },
      vol('music', 'Музыка'), vol('sfx', 'Звуки   '),
      { label: () => `Звук: ${a.muted ? 'выключен' : 'включён'}`, go: () => a.toggleMute() },
      { label: () => `Полный экран: ${this.scale.isFullscreen ? 'да' : 'нет'}`, go: () => this.scale.toggleFullscreen() },
      { label: () => (this.sure ? 'Точно выйти? Enter — да' : 'Выйти в главное меню'), go: () => { if (this.sure) this.quit(); else this.sure = true; } },
    ];
    this.sel = 0; this.sure = false;
    this.rows.forEach((r, i) => {
      r.t = txt(this, 36, 66 + i * 24, '', 10, '#c8bcd0').setInteractive({ useHandCursor: true });
      r.t.on('pointerover', () => this.pick(i));
      r.t.on('pointerdown', (p) => {
        this.pick(i);
        if (r.side) r.side(p.x > r.t.x + r.t.width / 2 ? 1 : -1); else r.go();
        this.refresh();
      });
    });

    txt(this, 268, 62, 'Управление', 9, '#e0c890', { bold: true });
    CONTROLS.forEach(([key, what], i) => {
      txt(this, 268, 80 + i * 14, key, 8, '#6ff0e0');
      txt(this, 344, 80 + i * 14, what, 8, '#c8b8a8');
    });
    this.foot = txt(this, W / 2, H - 14, '', 8, '#8a7e98', { origin: 0.5 });

    const k = this.input.keyboard, on = (keys, fn) => keys.forEach((n) => k.on(`keydown-${n}`, fn));
    const n = this.rows.length;
    on(['UP', 'W'], () => this.pick((this.sel + n - 1) % n));
    on(['DOWN', 'S'], () => this.pick((this.sel + 1) % n));
    on(['LEFT', 'A'], () => { this.rows[this.sel].side?.(-1); this.refresh(); });
    on(['RIGHT', 'D'], () => { this.rows[this.sel].side?.(1); this.refresh(); });
    on(['ENTER', 'SPACE', 'E'], (e) => { if (!e.repeat) { this.rows[this.sel].go?.(); this.refresh(); } });
    on(['M'], () => { a.toggleMute(); this.refresh(); });
    this.scale.on('enterfullscreen', this.refresh, this);
    this.scale.on('leavefullscreen', this.refresh, this);
    this.events.once('shutdown', () => { this.scale.off('enterfullscreen', this.refresh, this); this.scale.off('leavefullscreen', this.refresh, this); });
    this.refresh();
  }

  pick(i) {
    if (i === this.sel) return;
    this.sel = i; this.sure = false;
    audio(this.game).sfx('s_click');
    this.refresh();
  }

  refresh() {
    this.rows.forEach((r, i) => r.t.setText((i === this.sel ? '▶ ' : '   ') + r.label()).setColor(i === this.sel ? '#ffffff' : '#c8bcd0'));
    const inGame = this.paused.some((k) => GAMES.includes(k));
    this.foot.setText(this.sel === this.rows.length - 1 && inGame ? 'Мини-игру придётся начать заново, остальное сохранится'
      : 'Esc — продолжить · ↑ ↓ выбрать · ← → громкость');
  }

  close() {
    this.loops.forEach((s) => { if (s.manager && s.isPaused) s.resume(); });
    this.paused.forEach((k) => {
      this.scene.resume(k);
      this.scene.get(k).input.keyboard?.resetKeys();   // клавишу могли отпустить, пока игра стояла
    });
    this.scene.stop();
  }

  quit() {
    const field = this.paused.map((k) => this.scene.get(k)).find((s) => FIELDS.includes(s.scene.key));
    if (field) save(field.saveData);
    this.paused.forEach((k) => this.scene.stop(k));
    // сцены, которые ждали под мини-игрой
    [...FIELDS, 'Hud'].forEach((k) => { if (this.scene.isSleeping(k) || this.scene.isPaused(k)) this.scene.stop(k); });
    this.scene.start('Title');
  }
}

// Открыть паузу, если сейчас идёт игра. Возвращает, открылась ли.
export function openPause(game) {
  if (!game.registry.get('booted') || ['Pause', 'Map', 'Dev'].some((k) => game.scene.isActive(k))) return false;
  const paused = game.scene.getScenes(true).map((s) => s.scene.key);
  if (!paused.some((k) => FIELDS.includes(k) || GAMES.includes(k))) return false;
  paused.forEach((k) => game.scene.pause(k));
  game.scene.run('Pause', { paused });
  game.scene.bringToTop('Pause');
  return true;
}
