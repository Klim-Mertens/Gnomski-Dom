import Phaser from 'phaser';
import { HEROES, HERO_IDS } from '../data/heroes.js';
import { txt } from '../systems/ui.js';
import { load, defaultSave, save, wipe } from '../systems/save.js';
import { buildLandscape } from './Intro.js';
import { audio } from '../systems/audio.js';
import { playTheme } from '../systems/customMusic.js';
import { originY } from '../data/spriteFrames.js';
import { toggleDev } from './Dev.js';

// Экран предупреждения 18+ и выбора героя
export class TitleScene extends Phaser.Scene {
  constructor() { super('Title'); }

  create() {
    this.starting = false; this.sureNew = false; this.lastSel = undefined;
    const W = this.scale.width, H = this.scale.height;
    playTheme(this);
    this.land = buildLandscape(this);
    this.land.pan(160);
    this.add.rectangle(0, 0, W, H, 0x07040c, 0.45).setOrigin(0);   // затемнение под меню
    this.cameras.main.fadeIn(800);

    txt(this, W / 2, 22, 'ПОПАДАНЦЫ', 22, '#d8283a', { origin: 0.5, pixel: true, strokeThickness: 4 });
    txt(this, W / 2, 42, 'только для взрослых (18+): мат, кровь и медведи', 8, '#b0a4b8', { origin: 0.5 });

    this.saveData = load();
    this.sel = this.saveData ? HERO_IDS.indexOf(this.saveData.hero) : 0;
    this.cards = HERO_IDS.map((id, i) => {
      const x = W / 2 + (i - 1) * 140, y = 128;
      const frame = this.add.rectangle(x, y + 5, 128, 158, 0x0d0814, 0.82).setStrokeStyle(1, 0x3a3054);
      const spr = this.add.sprite(x, y + 4, id).setOrigin(0.5, originY(id)).play(`${id}_idle`);
      const h = HEROES[id];
      txt(this, x, y + 15, h.name, 11, '#e8dccc', { origin: 0.5, bold: true });
      txt(this, x, y + 28, h.title, 8, '#6ff0e0', { origin: 0.5 });
      txt(this, x, y + 37, h.desc, 8, '#b8acb8', { origin: [0.5, 0], align: 'center', wrap: 112 });
      frame.setInteractive({ useHandCursor: true })
        .on('pointerdown', () => { this.sel = i; this.refresh(); });
      return { frame, spr, id };
    });

    txt(this, W / 2, 217, '← → или клик — выбрать героя.  Двое других пойдут спутниками.', 8, '#c8b8a8', { origin: 0.5 });
    this.buildMenu(W);
    txt(this, W / 2, 250, 'WASD — ходить · Shift — бег · Пробел — перекат · ЛКМ/J — удар (держи — сильный) · Ctrl/ПКМ/F — щит', 7, '#8a7e98', { origin: 0.5 });
    txt(this, W / 2, 261, '1-3 — сменить героя · X/колесо — оружие · R — ярость · E — действие · Tab — карта · Esc — пауза · F9 — выбор главы', 7, '#8a7e98', { origin: 0.5 });

    const k = this.input.keyboard;
    k.on('keydown-LEFT', () => { this.sel = (this.sel + 2) % 3; this.refresh(); });
    k.on('keydown-A', () => { this.sel = (this.sel + 2) % 3; this.refresh(); });
    k.on('keydown-RIGHT', () => { this.sel = (this.sel + 1) % 3; this.refresh(); });
    k.on('keydown-D', () => { this.sel = (this.sel + 1) % 3; this.refresh(); });
    k.on('keydown-UP', () => this.pick(-1));
    k.on('keydown-DOWN', () => this.pick(1));
    k.on('keydown-ENTER', () => this.menu[this.item].act());
    k.on('keydown-N', () => this.newGame());
    this.refresh();
  }

  // Кнопки меню. История пройдена до конца — первой предлагаем новую игру, а не возврат в финал
  buildMenu(W) {
    const items = [{ id: 'new', label: 'Новая игра с начала', act: () => this.newGame() }];
    if (this.saveData) {
      const cont = { id: 'cont', label: `Продолжить (отряд ур. ${this.saveData.level})`, act: () => this.start() };
      if (this.saveData.flags.finale) items.push(cont); else items.unshift(cont);
    }
    items.push({ id: 'chapters', label: 'Выбрать главу', act: () => this.openChapters() });
    this.item = 0;
    const step = 148, x0 = W / 2 - ((items.length - 1) * step) / 2;
    this.menu = items.map((m, i) => {
      const box = this.add.rectangle(x0 + i * step, 233, step - 8, 15, 0x0d0814, 0.9).setInteractive({ useHandCursor: true })
        .on('pointerover', () => { this.item = i; this.refreshMenu(); })
        .on('pointerdown', () => { this.item = i; this.refreshMenu(); m.act(); });
      return { ...m, box, t: txt(this, x0 + i * step, 233, m.label, 8, '#c8bcd0', { origin: 0.5 }) };
    });
    this.refreshMenu();
  }

  pick(d) {
    this.item = (this.item + d + this.menu.length) % this.menu.length;
    audio(this.game).sfx('s_click');
    this.refreshMenu();
  }

  refreshMenu() {
    this.menu.forEach((m, i) => {
      const on = i === this.item;
      if (m.id === 'new' && !on) this.sureNew = false;   // ушёл с кнопки — передумал
      const sure = m.id === 'new' && this.sureNew;
      m.box.setStrokeStyle(on ? 2 : 1, sure ? 0xd8283a : on ? 0xe0b040 : 0x3a3054);
      m.t.setText(sure ? 'Стереть старое? Ещё раз' : m.label).setColor(sure ? '#ff8a7a' : on ? '#ffe08a' : '#c8bcd0');
    });
  }

  // Новая игра стирает прохождение — переспрашиваем
  newGame() {
    if (this.starting) return;
    if (this.saveData && !this.sureNew) {
      this.sureNew = true;
      this.item = this.menu.findIndex((m) => m.id === 'new');
      this.refreshMenu();
      return;
    }
    wipe(); this.saveData = null; this.start();
  }

  openChapters() { if (!this.starting) toggleDev(this.game); }

  refresh() {
    if (this.lastSel !== undefined && this.lastSel !== this.sel) audio(this.game).sfx('s_click');
    this.lastSel = this.sel;
    this.cards.forEach((c, i) => {
      const on = i === this.sel;
      c.frame.setStrokeStyle(on ? 2 : 1, on ? HEROES[c.id].color : 0x3a3054);
      c.spr.setAlpha(on ? 1 : 0.5);
      if (on && c.spr.anims.currentAnim?.key !== `${c.id}_walk`) c.spr.play(`${c.id}_walk`);
      if (!on && c.spr.anims.currentAnim?.key !== `${c.id}_idle`) c.spr.play(`${c.id}_idle`);
    });
  }

  start() {
    if (this.starting) return; // защита от двойного запуска
    this.starting = true;
    const hero = HERO_IDS[this.sel];
    // есть сохранение — продолжаем его за выбранного героя (в игре героев и так меняют на 1/2/3)
    const data = this.saveData || defaultSave(hero);
    data.hero = hero;
    save(data);
    audio(this.game).sfx('s_swing_heavy');
    this.cameras.main.fadeOut(600, 0, 0, 0);
    const scene = { forest: 'Forest', city: 'City', fortress: 'Fortress', source: 'Source', joy: 'Joy' }[data.loc] || 'Forest';
    const entry = data.loc === 'city' ? 'forest' : data.loc === 'fortress' ? 'city' : 'start';
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(scene, { save: data, entry }));
  }
}
