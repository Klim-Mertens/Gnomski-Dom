import Phaser from 'phaser';
import { HEROES, HERO_IDS } from '../data/heroes.js';
import { xpForLevel } from '../data/heroes.js';
import { txt } from '../systems/ui.js';

// Интерфейс поверх локации: колба здоровья, выносливость, ярость, опыт, спутники (стиль «Ржавая сталь»)
export class HudScene extends Phaser.Scene {
  constructor() { super('Hud'); }

  create(data) {
    this.forest = this.scene.get(data?.field || 'Forest');   // любая локация с героем
    this.g = this.add.graphics();
    // колба крови: стекло, жидкость (обрезается сверху по здоровью), блик поверх
    this.flask = this.add.image(4, 4, 'hud_flask').setOrigin(0);
    this.liquid = this.add.image(4, 4, 'hud_flask_liquid').setOrigin(0);
    this.glare = this.add.image(4, 4, 'hud_flask_glare').setOrigin(0);
    this.lvl = txt(this, 40, 3, '', 8, '#e0c890', { bold: true });
    this.rageHint = txt(this, 146, 26, 'R!', 8, '#ff9a3a', { bold: true }).setVisible(false);
    this.status = txt(this, 8, 58, '', 8, '#8ad040');
    // текущее задание из плана + стрелка к цели (Tab — карта)
    this.goal = txt(this, 8, 44, '', 8, '#ffe08a', { strokeThickness: 2 });
    this.goalHint = txt(this, this.scale.width - 8, this.scale.height - 10, 'Tab — карта и план · Esc — пауза', 7, '#8a7e98', { origin: [1, 0.5] });
    this.arrow = this.add.graphics();
    this.weaponTxt = txt(this, 8, this.scale.height - 10, '', 8, '#e0c890', { origin: [0, 0.5], strokeThickness: 2 });
    this.compNames = this.forest.companions.map((c, i) =>
      txt(this, this.scale.width - 8, 8 + i * 18, HEROES[c.cid].name, 8, '#c8b8a8', { origin: [1, 0] }));
    this.noStamFlash = 0;
    const onNoStam = () => { this.noStamFlash = this.time.now + 300; };
    this.forest.events.on('noStamina', onNoStam);
    this.events.once('shutdown', () => this.forest.events.off('noStamina', onNoStam));
  }

  bar(x, y, w, h, frac, color, back = 0x1e1a20) {
    this.g.fillStyle(0x0e0c12, 1).fillRect(x - 1, y - 1, w + 2, h + 2);
    this.g.fillStyle(back, 1).fillRect(x, y, w, h);
    this.g.fillStyle(color, 1).fillRect(x, y, Math.max(0, Math.round(w * Phaser.Math.Clamp(frac, 0, 1))), h);
    this.g.fillStyle(0xffffff, 0.18).fillRect(x, y, Math.round(w * Phaser.Math.Clamp(frac, 0, 1)), 1);
  }

  // шкала в стальной рамке: тёмный кант, светлая верхняя грань, тёмная нижняя
  steelBar(x, y, w, h, frac, color) {
    this.g.fillStyle(0x0e0c12, 1).fillRect(x - 2, y - 2, w + 4, h + 4);
    this.g.fillStyle(0x969aa2, 1).fillRect(x - 1, y - 1, w + 2, 1);
    this.g.fillStyle(0x5a5862, 1).fillRect(x - 1, y + h, w + 2, 1).fillRect(x - 1, y, 1, h).fillRect(x + w, y, 1, h);
    this.bar(x, y, w, h, frac, color);
  }

  update(time) {
    const f = this.forest;
    if (!f.st) return;
    const st = f.st, d = f.d, s = f.saveData;
    this.g.clear();
    this.lvl.setText(`${HEROES[f.heroId].name} · ур. ${s.level}`);
    // жидкость в колбе: внутренний круг 8..31 по высоте, обрезаем сверху
    const hpF = Phaser.Math.Clamp(st.hp / d.maxHp, 0, 1);
    const top = 8 + Math.round(23 * (1 - hpF));
    this.liquid.setCrop(0, top, 32, 36 - top);
    this.steelBar(42, 14, 100, 4, hpF, 0xb01e1e);
    this.steelBar(42, 22, 80, 3, st.stamina / d.maxStamina, time < this.noStamFlash ? 0xffffff : 0x96aa78);
    const rageFull = st.rage >= 100 && !st.raging;
    this.steelBar(42, 29, 80, 2, st.raging ? (st.raging - time) / 7000 : st.rage / 100, st.raging || rageFull ? 0xff6030 : 0x9a4a20);
    this.rageHint.setVisible(rageFull && Math.floor(time / 300) % 2 === 0);
    this.bar(42, 36, 80, 1, s.xp / xpForLevel(s.level), 0xe0b040);

    if (this.compNames.length !== f.companions.length) {   // спутники вернулись (побег из Дома Счастья)
      this.compNames.forEach((t) => t.destroy());
      this.compNames = f.companions.map((c, i) => txt(this, this.scale.width - 8, 8 + i * 18, '', 8, '#c8b8a8', { origin: [1, 0] }));
    }
    f.companions.forEach((c, i) => {
      const y = 18 + i * 18;
      this.bar(this.scale.width - 72, y, 64, 3, c.hp / c.maxHp, c.down ? 0x5a5464 : 0x6ff0e0);
      this.compNames[i].setColor(c.down ? '#6a6078' : '#c8b8a8')
        .setText(`[${HERO_IDS.indexOf(c.cid) + 1}] ` + HEROES[c.cid].name + (c.down ? ' (поднять: стой рядом)' : ''));
    });

    this.drawGuide(f, time);
    const w = f.unarmed ? null : f.weapon;
    const talk = !!f.dialogue?.active;   // окно диалога внизу — подписи не должны просвечивать поверх него
    this.weaponTxt.setVisible(!talk); this.goalHint.setVisible(!talk);
    this.weaponTxt.setText(w ? `Оружие: ${w.name} — ${w.note}  [X] сменить` : 'Без оружия');

    const left = st.stinkUntil - f.time.now;
    if (left > 0) {
      const m = Math.floor(left / 60000), sec = Math.floor((left % 60000) / 1000).toString().padStart(2, '0');
      this.status.setText(`☁ Смердящий ${m}:${sec}`);
    } else this.status.setText('');
  }

  drawGuide(f, time) {
    const g = f.questGuide();
    this.goal.setText(`▶ ${g.text}`);
    this.arrow.clear();
    if (!g.pt || f.dialogue?.active) return;
    const cam = f.cameras.main, W = this.scale.width, H = this.scale.height;
    const sx = (g.pt.x - cam.worldView.x) * cam.zoom, sy = (g.pt.y - cam.worldView.y) * cam.zoom;
    const bob = Math.sin(time / 180) * 2;
    this.arrow.fillStyle(0xe0b040, 1).lineStyle(1, 0x0e0c12, 1);
    if (sx > 8 && sx < W - 8 && sy > 20 && sy < H - 8) {
      // цель на экране — стрелка над ней
      const y = sy - 50 + bob;
      this.arrow.fillTriangle(sx - 5, y - 6, sx + 5, y - 6, sx, y);
      this.arrow.strokeTriangle(sx - 5, y - 6, sx + 5, y - 6, sx, y);
      return;
    }
    // цель за экраном — стрелка у края, смотрит в её сторону
    const cx = W / 2, cy = H / 2, a = Math.atan2(sy - cy, sx - cx);
    const m = 18, kx = (W / 2 - m) / Math.abs(Math.cos(a) || 1e-3), ky = (H / 2 - m) / Math.abs(Math.sin(a) || 1e-3);
    const r = Math.min(kx, ky) + bob;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    const p = (d, s) => ({ x: x + Math.cos(a + s) * d, y: y + Math.sin(a + s) * d });
    const t1 = p(8, 0), t2 = p(6, 2.4), t3 = p(6, -2.4);
    this.arrow.fillTriangle(t1.x, t1.y, t2.x, t2.y, t3.x, t3.y);
    this.arrow.strokeTriangle(t1.x, t1.y, t2.x, t2.y, t3.x, t3.y);
  }
}
