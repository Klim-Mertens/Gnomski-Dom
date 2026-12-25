import Phaser from 'phaser';
import { FieldScene } from './Field.js';
import { save } from '../systems/save.js';
import { txt } from '../systems/ui.js';
import { JOY } from '../data/joyTexts.js';

// Бунт на базаре: три баррикады вокруг площади, три волны стражи.
// Враги идут ломать баррикаду и отвлекаются на героя, если он рядом или ударил их.
// Сломали все три — волна начинается заново. Мужик и Маришка дерутся на нашей стороне.
const BARS = [
  { id: 'n', x: 800, y: 470, w: 92, h: 18, from: { x: 800, y: 338 }, out: { x: 0, y: -26 } },
  { id: 'w', x: 588, y: 650, w: 20, h: 74, from: { x: 470, y: 810 }, out: { x: -30, y: 0 } },
  { id: 'e', x: 1016, y: 650, w: 20, h: 74, from: { x: 1050, y: 810 }, out: { x: 28, y: 0 } },
];
const HP = 120, HIT = 5, HIT_MS = 1000, FIX_S = 26;   // прочность, урон одного врага, как часто бьёт, починка в секунду
// волны: [баррикада, тип врага]
const WAVES = [
  [['w', 'soldier'], ['w', 'happy'], ['w', 'happy'], ['n', 'happy'], ['n', 'happy']],
  [['n', 'soldier'], ['n', 'happy'], ['n', 'archer'], ['e', 'soldier'], ['e', 'happy'], ['e', 'happy'], ['e', 'archer']],
  [['w', 'soldier'], ['w', 'archer'], ['w', 'happy'], ['w', 'happy'], ['n', 'soldier'], ['n', 'archer'], ['e', 'soldier'], ['e', 'happy'], ['e', 'happy']],
];
const pick = (a) => Phaser.Utils.Array.GetRandom(a);
const dist = (a, b) => Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);

export const JoyRevoltMixin = {
  initRevolt() { this.bars = []; this.wave = -1; this.waveOn = false; this.restUntil = 0; this.raidUi = null; this.fixing = null; },

  // Народ на площади: мужик, Маришка и горожане, кто уже снял маски
  spawnRevoltFolk() {
    this.marishka = this.addNpc('marishka', 770, 672, { follow: true });
    this.crazy = this.addNpc('crazy', 838, 676, { follow: true, flip: true });
    [this.marishka, this.crazy].forEach((s) => { s.body.checkCollision.none = true; });
    [['merchant', 726, 648, 0xc8d8e8], ['guard', 880, 646, 0xe8d0c0], ['hermit', 742, 700, 0xe0c8e0], ['merchant', 866, 704, 0xf0e8c8], ['marishka', 700, 610, 0xc0d0c0], ['crazy', 902, 606, 0xd0c0b0]]
      .forEach(([k, x, y, t]) => this.citizen(k, x, y, t, { wander: 14, flip: x > 800 }));
  },

  buildBarricades() {
    if (!this.textures.exists('barricade')) {
      const g = this.add.graphics();
      const plank = (x, y, w, h, c) => { g.fillStyle(0x140c0a).fillRect(x - 1, y - 1, w + 2, h + 2).fillStyle(c).fillRect(x, y, w, h).fillStyle(0xffffff, 0.12).fillRect(x, y, w, 1); };
      for (let i = 0; i < 5; i++) { plank(4 + i * 18, 14 + (i % 2) * 4, 16, 22, [0x5a3e28, 0x6a4a30, 0x4e3422][i % 3]); g.lineStyle(1, 0x2a1a10).lineBetween(5 + i * 18, 16, 19 + i * 18, 34); }
      plank(0, 20, 94, 5, 0x7a5636); plank(8, 30, 80, 5, 0x6a4a30);
      for (let i = 0; i < 6; i++) g.fillStyle(0x140c0a).fillTriangle(6 + i * 16, 16, 12 + i * 16, 16, 9 + i * 16, 0).fillStyle(0x8a6240).fillTriangle(7 + i * 16, 16, 11 + i * 16, 16, 9 + i * 16, 3);
      g.generateTexture('barricade', 96, 40); g.destroy();
    }
    this.bars = BARS.map((b) => {
      const side = b.w < b.h;
      const imgs = side ? [-1, 0, 1].map((k) => this.add.image(b.x, b.y + k * 24 + 10, 'barricade').setOrigin(0.5, 1).setScale(0.42, 0.9).setDepth(b.y + k * 24 + 10)) : [this.add.image(b.x, b.y + 10, 'barricade').setOrigin(0.5, 1).setDepth(b.y + 10)];
      return { ...b, hp: HP, broken: false, imgs, block: this.addBlock(b.x, b.y, b.w, b.h) };
    });
    this.raidUi = this.add.graphics().setDepth(9300);
    this.raidHint = txt(this, 0, 0, '', 8, '#ffe08a', { origin: 0.5, bold: true }).setDepth(9301).setVisible(false);
  },

  startRevolt() {
    this.playScript(JOY.back, () => {
      this.announce(...JOY.revoltRule);
      this.restUntil = this.time.now + 5000;
    });
  },

  // куда ведёт стрелка: самая побитая баррикада, которую сейчас ломают
  raidTarget() {
    if (this.act !== 'revolt') return null;
    const es = this.enemies?.getChildren().filter((e) => e.active && e.raid) || [];
    const hot = this.bars.filter((b) => !b.broken && es.some((e) => e.raid === b)).sort((a, b) => a.hp - b.hp)[0];
    return hot || es[0] || (this.waveOn ? null : this.bars.filter((b) => !b.broken && b.hp < HP).sort((a, b) => a.hp - b.hp)[0]) || null;
  },

  startWave(i) {
    this.nextJoke = this.time.now + 7000;   // объявление волны не перекрывают крики
    this.wave = i; this.waveOn = true; this.waveMuz = 0; this.wavePot = 0;
    this.sfx('s_alarm', { volume: 0.6, rate: 0.7 });
    this.announce(`Волна ${i + 1} из ${WAVES.length}`, JOY.waves[i]);
    const count = {};
    WAVES[i].forEach(([id, type]) => {
      const b = this.bars.find((k) => k.id === id), n = (count[id] = (count[id] || 0) + 1) - 1;
      const e = this.spawnEnemy(type, b.from.x + (n % 2 ? 26 : -26) * Math.ceil(n / 2), b.from.y + (n % 3) * 12);
      if (type === 'happy') this.masks.add(e);
      const spread = (n - 1) * 24;
      e.raid = b; e.sight = e.T.ranged ? 170 : 92; e.homeSpeed = type === 'happy' ? 0.8 : 1.15;
      e.home = { x: b.x + b.out.x + (b.w > b.h ? spread : -Math.sign(-b.out.x) * 6 * (n % 2)), y: b.y + b.out.y + (b.w > b.h ? 0 : spread) };
      e.nextRaid = 0;
    });
  },

  hitEnemy(e, dmg, ang, heavy, byCompanion, ...rest) {
    if (!byCompanion && e.raid) { e.sight = 420; e.calmAt = this.time.now + 6000; }   // получил — забыл про баррикаду
    FieldScene.prototype.hitEnemy.call(this, e, dmg, ang, heavy, byCompanion, ...rest);
  },

  updateRevolt(time, dt) {
    if (this.dialogue.active) { [this.marishka, this.crazy].forEach((s) => { s.setVelocity(0); }); return; }
    if (!this.waveOn && this.restUntil && time > this.restUntil) { this.restUntil = 0; this.startWave(this.wave + 1); }
    if (time > (this.nextJoke || 0)) { this.nextJoke = time + 8000; this.ambientSay(pick(this.folk), pick(JOY.crowd), '#a0e0ff'); }

    this.enemies.getChildren().forEach((e) => {
      if (!e.raid) return;
      if (e.calmAt && time > e.calmAt) { e.calmAt = 0; if (e.state === 'chase' || e.state === 'idle') { e.sight = e.T.ranged ? 170 : 92; e.state = 'idle'; } }
      const b = e.raid;
      if (b.broken) { if (!e.inside) { e.inside = true; e.home = { x: 800 + Phaser.Math.Between(-60, 60), y: 668 }; e.sight = 500; } return; }
      if (e.state !== 'idle' || dist(e, e.home) > 30 || time < e.nextRaid) return;
      e.nextRaid = time + HIT_MS + Phaser.Math.Between(-150, 150);
      e.setFlipX(b.x < e.x);
      this.oneShot(e, 'attack', { frameRate: 14 });
      this.hurtBar(b, HIT);
    });
    this.updateHelpers(time);
    this.fixBar(dt);
    this.drawBars();
  },

  hurtBar(b, dmg) {
    b.hp -= dmg;
    this.sfx('s_chop', { volume: 0.35, rate: Phaser.Math.FloatBetween(0.9, 1.2) });
    b.imgs.forEach((im) => { this.tweens.killTweensOf(im); im.setAngle(0); this.tweens.add({ targets: im, angle: { from: Phaser.Math.Between(-3, 3), to: 0 }, duration: 160 }); im.setTint(b.hp < HP * 0.35 ? 0xb08080 : 0xffffff); });
    if (b.hp > 0) return;
    b.hp = 0; b.broken = true;
    this.sfx('s_barrel', { volume: 0.9 }); this.sfx('s_timber', { volume: 0.5 });
    this.cameras.main.shake(300, 0.01);
    this.obstacles.remove(b.block, true, true); b.block = null;
    b.imgs.forEach((im) => im.setVisible(false));
    for (let i = 0; i < 16; i++) {
      const d = this.add.image(b.x + Phaser.Math.Between(-30, 30), b.y - 8, 'px').setTint(pick([0x5a3e28, 0x7a5636, 0x4e3422])).setScale(Phaser.Math.Between(2, 5), 2).setDepth(b.y + 4);
      this.tweens.add({ targets: d, x: d.x + Phaser.Math.Between(-50, 50), y: d.y + Phaser.Math.Between(-24, 30), angle: 300, duration: 500, onComplete: () => this.decals.add(d) });
    }
    this.floatText(b.x, b.y - 50, JOY.broken, '#ff6a5a', 12);
    if (this.bars.every((k) => k.broken)) this.loseWave();
  },

  restoreBar(b, hp) {
    b.hp = Math.min(HP, hp); b.broken = false;
    if (!b.block) b.block = this.addBlock(b.x, b.y, b.w, b.h);
    b.imgs.forEach((im) => im.setVisible(true).setAngle(0).clearTint());
  },

  loseWave() {
    this.busy = true; this.waveOn = false;
    this.cameras.main.flash(400, 120, 20, 20);
    this.time.delayedCall(500, () => { if (this.dead) return; this.busy = false; this.clearEnemies(); this.player.body.reset(800, 690); this.st.hp = this.d.maxHp; this.restartWave(); this.announce(...JOY.lost); });
  },

  restartWave() {
    this.busy = false; this.waveOn = false;
    this.bars.forEach((b) => this.restoreBar(b, HP));
    this.wave = Math.max(-1, this.wave - 1);
    this.restUntil = this.time.now + 4500;
  },

  onRaidKill(e) {
    if (!this.waveOn || this.enemies.getChildren().some((k) => k !== e && k.active && k.raid)) return;
    this.waveOn = false;
    if (this.wave < WAVES.length - 1) {
      this.bars.forEach((b) => this.restoreBar(b, b.broken ? HP * 0.5 : b.hp + 25));
      this.st.hp = Math.min(this.d.maxHp, this.st.hp + this.d.maxHp * 0.35);
      this.restUntil = this.time.now + 8000;
      this.time.delayedCall(900, () => this.ambientSay(pick(this.companions.filter((c) => !c.down)), JOY.rest));
      return;
    }
    this.saveData.flags.revoltDone = true; save(this.saveData);
    this.act = 'boss';
    this.raidUi.clear(); this.raidHint.setVisible(false);
    this.time.delayedCall(1800, () => this.startInquisitor(false));
  },

  // Держи E у баррикады — чинишь. Рядом с врагом тоже можно, но тебя будут бить.
  fixBar(dt) {
    const p = this.player, b = this.bars.find((k) => !k.broken && k.hp < HP && Math.abs(p.x - k.x) < k.w / 2 + 34 && Math.abs(p.y - k.y) < k.h / 2 + 34);
    const on = !!b && this.smile.key.isDown && !this.blocking && this.time.now > p.animLock;
    if (on) {
      b.hp = Math.min(HP, b.hp + FIX_S * dt);
      p.setVelocity(0);
      if (this.time.now > (this.nextFix || 0)) { this.nextFix = this.time.now + 330; this.sfx('s_chop', { volume: 0.4, rate: 1.6 }); this.sparks.explode(3, b.x + Phaser.Math.Between(-20, 20), b.y - 10); }
    }
    this.raidHint.setVisible(!!b);
    if (b) this.raidHint.setPosition(p.x, p.y - 84).setText(on ? 'чиню...' : 'держи E — чинить');
  },

  drawBars() {
    const g = this.raidUi; g.clear();
    this.bars.forEach((b) => {
      if (b.broken) return;
      const x = b.x - 24, y = b.y - (b.h > b.w ? 62 : 44), k = b.hp / HP;
      g.fillStyle(0x0e0c12, 1).fillRect(x - 1, y - 1, 50, 6).fillStyle(k < 0.35 ? 0xff4030 : k < 0.7 ? 0xf0b040 : 0x80c060, 1).fillRect(x, y, 48 * k, 4);
    });
  },

  // Мужик виснет на враге и отвлекает его на себя, Маришка мечет горшки
  updateHelpers(time) {
    const c = this.crazy, m = this.marishka, es = this.enemies.getChildren().filter((e) => e.active && e.raid && e.hp > 0);
    const home = { x: 838, y: 690 };
    let to = home;
    if (es.length && time > this.waveMuz) {
      if (!c.prey?.active || c.prey.hp <= 0) c.prey = es.sort((a, b) => dist(c, a) - dist(c, b))[0];
      to = c.prey;
      if (dist(c, to) < 34) {
        this.waveMuz = time + 7000;
        c.prey.state = 'stagger'; c.prey.until = time + 2800; c.prey.setVelocity(0); c.prey = null;
        this.say(c, pick(JOY.muzhik), '#ffd040');
        this.oneShot(c, 'hurt', { lock: 500 }); this.sfx('s_hit', { volume: 0.5 });
      }
    }
    if (dist(c, to) > 26) { this.physics.moveTo(c, to.x, to.y, 105); c.setFlipX(to.x < c.x); this.loco(c, true); } else { c.setVelocity(0); this.loco(c, false); }
    if (es.length && time > this.wavePot) {
      this.wavePot = time + 6500;
      const e = pick(es), pot = this.add.image(m.x, m.y - 40, 'bottle').setTint(0xd8b890).setDepth(9000);
      m.setFlipX(e.x < m.x); this.oneShot(m, 'attack');
      if (Math.random() < 0.5) this.ambientSay(m, pick(JOY.marishka), '#ff90c0');
      const x0 = pot.x, y0 = pot.y;
      this.tweens.addCounter({ from: 0, to: 1, duration: 650, onUpdate: (tw) => { const t = tw.getValue(); pot.setPosition(Phaser.Math.Linear(x0, e.x || x0, t), Phaser.Math.Linear(y0, (e.y || y0) - 30, t) - Math.sin(t * Math.PI) * 60).setAngle(t * 540); },
        onComplete: () => { pot.destroy(); this.sfx('s_glass', { volume: 0.4 }); if (e.active && e.hp > 0) this.hitEnemy(e, 14 + this.saveData.level * 2, 0, true, true); } });
    } else { m.setVelocity(0); this.loco(m, false); }
    m.setDepth(m.y); c.setDepth(c.y);
  },
};
