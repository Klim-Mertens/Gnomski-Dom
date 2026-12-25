import Phaser from 'phaser';
import { txt } from '../systems/ui.js';
import { QUESTS, LOCATIONS, currentQuest, questText } from '../data/quests.js';

// Карта (Tab / Q): слева — план текущей локации с метками и героем,
// справа — путь по миру и план действий. Игра на паузе, пока карта открыта.
export class MapScene extends Phaser.Scene {
  constructor() { super('Map'); }

  create(data) {
    const W = this.scale.width, H = this.scale.height;
    const f = this.field = this.scene.get(data.field);
    const flags = f.saveData.flags;
    const loc = LOCATIONS.find((l) => l.key === data.field);

    this.add.rectangle(0, 0, W, H, 0x07040c, 0.92).setOrigin(0);
    txt(this, 12, 8, `Карта · ${loc?.name || ''}`, 10, '#e0c890', { bold: true });

    // ---- план локации ----
    const box = { x: 12, y: 26, w: 300, h: 214 };
    const g = this.add.graphics();
    g.fillStyle(0x0e0c12).fillRect(box.x - 3, box.y - 3, box.w + 6, box.h + 6);
    g.lineStyle(1, 0x969aa2).strokeRect(box.x - 2.5, box.y - 2.5, box.w + 5, box.h + 5);
    const k = Math.min(box.w / f.worldW, box.h / f.worldH);
    const mw = f.worldW * k, mh = f.worldH * k;
    const ox = box.x + (box.w - mw) / 2, oy = box.y + (box.h - mh) / 2;
    this.toMap = (x, y) => ({ x: ox + x * k, y: oy + y * k });
    const ground = f.mapGround();
    if (ground) this.add.image(ox, oy, ground).setOrigin(0).setDisplaySize(mw, mh).setAlpha(0.85);
    // препятствия — тёмные пятна (дома, деревья, стены)
    const og = this.add.graphics();
    og.fillStyle(0x0e0c12, 0.55);
    f.obstacles.getChildren().forEach((o) => {
      const p = this.toMap(o.x, o.y);
      og.fillRect(p.x - Math.max(1, o.width * k / 2), p.y - Math.max(1, o.height * k / 2), Math.max(2, o.width * k), Math.max(2, o.height * k));
    });
    // враги — красные точки
    f.enemies.getChildren().forEach((e) => { const p = this.toMap(e.x, e.y); og.fillStyle(0xd8283a, 0.9).fillRect(p.x - 1, p.y - 1, 2, 2); });

    // метки локации
    const gd = f.questGuide();
    f.mapMarkers().forEach((m) => {
      const p = this.toMap(m.x, m.y);
      const isGoal = m.id === gd.markerId;
      const dot = this.add.circle(p.x, p.y, isGoal ? 3.5 : 2.5, Phaser.Display.Color.HexStringToColor(m.color).color).setStrokeStyle(1, 0x0e0c12);
      if (isGoal) {
        const ring = this.add.circle(p.x, p.y, 6).setStrokeStyle(1, 0xe0b040);
        this.tweens.add({ targets: ring, scale: 1.8, alpha: 0, duration: 900, repeat: -1 });
      }
      const right = p.x < box.x + box.w - 60;
      txt(this, p.x + (right ? 5 : -5), p.y - 5 + (m.dy || 0), m.label, 7, isGoal ? '#ffe08a' : m.color, { origin: [right ? 0 : 1, 0], strokeThickness: 2 });
      dot.setDepth(2);
    });
    // спутники и герой
    f.companions.forEach((c) => { const p = this.toMap(c.x, c.y); this.add.circle(p.x, p.y, 1.8, 0x6ff0e0).setDepth(3); });
    const pp = this.toMap(f.player.x, f.player.y);
    const me = this.add.circle(pp.x, pp.y, 3, 0xd8283a).setStrokeStyle(1, 0xf0f4ff).setDepth(4);
    this.tweens.add({ targets: me, scale: 1.4, duration: 400, yoyo: true, repeat: -1 });
    txt(this, pp.x, pp.y + 5, 'ты', 7, '#f0f4ff', { origin: [0.5, 0], strokeThickness: 2 }).setDepth(4);

    // ---- путь по миру ----
    const rx = 326;
    txt(this, rx, 26, 'Путь', 9, '#e0c890', { bold: true });
    const places = LOCATIONS.filter((l) => !l.on);
    places.forEach((l, i) => {
      const y = 44 + i * 16, seen = l.seen(flags), here = l.key === (loc?.on || data.field);
      g.fillStyle(here ? 0xd8283a : seen ? 0x969aa2 : 0x3a3448).fillCircle(rx + 4, y + 5, 3);
      if (i < places.length - 1) g.fillStyle(0x3a3448).fillRect(rx + 3, y + 9, 2, 10);
      txt(this, rx + 12, y, seen ? l.name : '???', 8, here ? '#f0f4ff' : seen ? '#a898a8' : '#5a5464');
    });

    // ---- план действий ----
    txt(this, rx, 100, 'План', 9, '#e0c890', { bold: true });
    const cur = currentQuest(flags);
    let y = 116;
    const ci = QUESTS.indexOf(cur);
    if (ci > 2) { txt(this, rx, y, `✓ … (ещё готово: ${ci - 2})`, 8, '#6a6078'); y += 14; }
    for (const q of QUESTS.slice(Math.max(0, ci - 2))) {
      const done = q.done(flags), isCur = q === cur;
      if (!done && !isCur) { txt(this, rx, y, '○ ...', 8, '#5a5464'); break; }
      const t = txt(this, rx, y, `${done ? '✓' : '▶'} ${isCur ? gd.text : questText(q, flags)}`, 8, done ? '#6a6078' : '#ffe08a', { wrap: 146 });
      y += t.height + 4;
    }
    txt(this, rx, 230, 'Отдых и сохранение: костёр в лесу, колодец в городе', 7, '#8a7e98', { wrap: 150 });
    txt(this, W / 2, H - 10, 'Tab / Q / Esc — закрыть', 8, '#8a7e98', { origin: 0.5 });

    const close = () => {
      this.scene.stop();
      this.scene.resume('Hud');
      this.scene.resume(data.field);
    };
    this.input.keyboard.addCapture('TAB');
    this.time.delayedCall(150, () => {
      ['keydown-TAB', 'keydown-Q', 'keydown-ESC', 'keydown-SPACE'].forEach((ev) => this.input.keyboard.once(ev, close));
    });
  }
}
