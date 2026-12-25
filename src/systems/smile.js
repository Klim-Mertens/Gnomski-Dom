import Phaser from 'phaser';
import { HEADS } from '../data/portraits.js';
import { frameOf } from '../data/spriteFrames.js';
import { txt } from './ui.js';

// Глава VIII: улыбка из-под палки. Держишь E — вся тройка скалится, но щёки устают.
// Кончились силы — щёки сводит, и полторы секунды улыбнуться нельзя.
const DRAIN = 26, REST = 34, CRAMP_MS = 1500;   // % в секунду

// Где у спрайта голова (в мире): по кадру из HEADS, с учётом разворота
export function headAt(s) {
  const key = s.texture.key.split('_')[0], h = HEADS[key], f = frameOf(s.texture.key);
  if (!h) return { x: s.x, y: s.y - 50 };
  return { x: s.x + (h[0] - f.w / 2) * (s.flipX ? -1 : 1) * s.scaleX, y: s.y + (h[1] - f.feet) * s.scaleY };
}

export class Smile {
  constructor(scene) {
    this.s = scene; this.v = 100; this.on = false; this.crampUntil = 0; this.shown = false;
    this.key = scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.grins = [0, 1, 2].map(() => scene.add.image(0, 0, 'grin').setVisible(false));
    this.g = scene.add.graphics().setDepth(9400);
    this.label = txt(scene, 0, 0, '', 8, '#ffe08a', { origin: 0.5, bold: true }).setDepth(9401);
  }

  // drain — во сколько раз быстрее устают щёки (рядом кто-то плачет); active — механика сейчас нужна
  update(time, dt, { active = true, drain = 1 } = {}) {
    const s = this.s, cramped = time < this.crampUntil;
    this.on = active && this.key.isDown && !cramped && !s.dead && !s.dialogue.active && !s.levelUpOpen && this.v > 0;
    this.v = Phaser.Math.Clamp(this.v + (this.on ? -DRAIN * drain : REST) * dt, 0, 100);
    if (this.on && this.v <= 0) {
      this.on = false; this.crampUntil = time + CRAMP_MS;
      s.sfx('s_trip', { volume: 0.5, rate: 1.6 });
      s.floatText(s.player.x, s.player.y - 84, 'ЩЁКИ СВЕЛО!', '#ff6a5a', 10);
    }
    this.draw(time, active, cramped);
  }

  draw(time, active, cramped) {
    const s = this.s, who = [s.player, ...s.companions.filter((c) => !c.down)];
    this.grins.forEach((g, i) => {
      const a = who[i], vis = this.on && !!a && a.visible;
      g.setVisible(vis);
      if (!vis) return;
      const h = headAt(a), shake = this.v < 35 ? Math.sin(time / 18 + i) * 0.9 : 0;   // улыбка дрожит, когда щёки на пределе
      g.setPosition(h.x + (a.flipX ? -2 : 2) + shake, h.y + 5).setFlipX(a.flipX).setDepth(a.depth + 0.5).setScale(0.95, 0.9 + Math.sin(time / 90 + i) * 0.08);
    });
    const p = s.player, show = active && !s.dead && !s.dialogue.active && (this.v < 99 || this.on);
    this.g.clear(); this.label.setVisible(show);
    if (!show) return;
    const x = p.x - 22, y = p.y - 96;
    this.g.fillStyle(0x0e0c12, 1).fillRect(x - 1, y - 1, 46, 6);
    this.g.fillStyle(cramped ? 0x7a3040 : this.v < 35 ? 0xff6a3a : 0xffd050, 1).fillRect(x, y, Math.round(44 * this.v / 100), 4);
    this.label.setPosition(p.x, y - 8).setText(cramped ? 'щёки свело' : 'щёки').setColor(cramped ? '#ff6a5a' : '#ffe08a');
  }
}

// Бумажная маска поверх лица: список масок двигает сама сцена
export class Masks {
  constructor(scene) { this.s = scene; this.list = []; }
  add(sprite, scale = 1) { this.list.push({ sprite, img: this.s.add.image(0, 0, 'paper_mask').setScale(scale) }); return sprite; }
  update() {
    this.list = this.list.filter((m) => {
      if (!m.sprite.active) { m.img.destroy(); return false; }
      const h = headAt(m.sprite);
      m.img.setPosition(h.x + (m.sprite.flipX ? -1 : 1), h.y).setDepth(m.sprite.depth + 0.4).setVisible(m.sprite.visible).setAlpha(m.sprite.alpha).setFlipX(m.sprite.flipX);
      return true;
    });
  }
  // снять маску: летит на землю
  drop(sprite) {
    const m = this.list.find((k) => k.sprite === sprite); if (!m) return;
    this.list = this.list.filter((k) => k !== m);
    this.s.tweens.add({ targets: m.img, x: m.img.x + Phaser.Math.Between(-14, 14), y: sprite.y, angle: Phaser.Math.Between(-160, 160), duration: 420, ease: 'Quad.in', onComplete: () => { this.s.decals.add(m.img); } });
  }
}
