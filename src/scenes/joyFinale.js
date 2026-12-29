import Phaser from 'phaser';
import { save } from '../systems/save.js';
import { headAt } from '../systems/smile.js';
import { txt } from '../systems/ui.js';
import { FINALE } from '../data/joyTexts.js';

// Финал истории на сгоревшей площади: король всё вспомнил и вышел к людям сам.
// Мужик с базара исполняет мечту, корона падает, приходит медведь — и на ней вырастает лекарство для города.
const C = { x: 800, y: 600 }, GATE = { x: 800, y: 318 };
const CROWN = { x: 838, y: 640 };

export const JoyFinaleMixin = {
  startFinale() {
    this.busy = true; this.finaleOn = true;
    this.musicMode = null; this.nextMusicCheck = 0;
    this.arena?.stop(); this.player.setVelocity(0);
    const cam = this.cameras.main;
    cam.stopFollow(); cam.setBounds(0, 0, this.worldW, this.worldH);

    this.skipHint = txt(this, this.scale.width / 2, 12, 'держи Пробел — быстрее · L — пропустить', 7, '#c8b8a8', { origin: 0.5 }).setScrollFactor(0).setDepth(9700);

    // все по местам: троица слева, Маришка с мужиком справа, середина свободна
    this.player.setPosition(716, 622).setFlipX(false);
    this.companions.forEach((c, i) => c.setPosition(676 - i * 6, 602 + i * 40).setVelocity(0).setFlipX(false));
    this.placeNpc(this.crazy, 884, 612); this.placeNpc(this.marishka, 916, 636);

    const k = this.king = this.addNpc('aurelius', GATE.x, GATE.y, { follow: true });
    k.body.checkCollision.none = true;
    this.crown = this.add.image(0, 0, 'crown').setOrigin(0.5, 1);
    this.crownOn = true;
    this.events.on('update', this.wearCrown, this);
    this.events.once('shutdown', () => this.events.off('update', this.wearCrown, this));

    this.sfx('s_door', { volume: 1, rate: 0.6 });
    cam.pan(GATE.x, GATE.y + 60, 1400, 'Sine.easeInOut');
    this.announce(...FINALE.gates);
    this.time.delayedCall(2600, () => {
      cam.pan(C.x, C.y - 6, 5200, 'Sine.easeInOut');
      this.stroll(k, C.x, C.y + 14, 5600, () => {
        this.player.setFlipX(false);
        this.playScript(FINALE.king, () => this.muzhikPunch());
      });
    });
  },

  placeNpc(s, x, y) {
    Object.assign(s.npc, { follow: true, wander: 0, target: null, home: { x, y } });
    s.setPosition(x, y).setVelocity(0).setFlipX(x > C.x).setDepth(y); this.loco(s, false);
  },

  // Персонаж сцены идёт в точку
  stroll(s, x, y, ms, done) {
    s.setFlipX(x < s.x);
    this.loco(s, true);
    this.tweens.add({ targets: s, x, y, duration: ms, onUpdate: () => s.setDepth(s.y), onComplete: () => { this.loco(s, false); done?.(); } });
  },

  wearCrown() {
    if (!this.crownOn || !this.king?.active) return;
    const h = headAt(this.king);
    this.crown.setPosition(h.x, h.y - 5).setDepth(this.king.depth + 0.5);
  },

  muzhikPunch() {
    const k = this.king, c = this.crazy;
    this.stroll(c, k.x + 34, k.y + 2, 1100, () => this.playScript(FINALE.muzhik, () => {
      c.setFlipX(true);
      this.oneShot(c, 'attack');
      this.time.delayedCall(260, () => {
        this.sfx('s_hit_heavy', { volume: 0.9 }); this.sfx('s_hit', { volume: 0.8 });
        this.cameras.main.shake(260, 0.012);
        this.floatText(k.x, k.y - 96, FINALE.hit, '#ffd040', 13);
        this.oneShot(k, 'dead', { lock: 1e12 });
        this.dropCrown();
      });
      this.time.delayedCall(3400, () => {
        k.animLock = 0; this.loco(k, false);
        this.playScript(FINALE.after, () => this.bearComes());
      });
    }));
  },

  // корона слетает, звенит и катится по камням
  dropCrown() {
    this.crownOn = false;
    const o = this.crown, x0 = o.x, y0 = o.y;
    o.setDepth(9000);
    this.tweens.addCounter({ from: 0, to: 1, duration: 900, onUpdate: (tw) => {
      const t = tw.getValue();
      o.setPosition(Phaser.Math.Linear(x0, CROWN.x, t), Phaser.Math.Linear(y0, CROWN.y, t) - Math.sin(t * Math.PI) * 60).setAngle(t * 720);
    }, onComplete: () => { o.setAngle(0).setDepth(CROWN.y); this.sfx('s_metal', { volume: 0.6, rate: 1.5 }); } });
  },

  bearComes() {
    const cam = this.cameras.main;
    this.sfx('s_growl', { volume: 0.9, rate: 0.55 }); cam.shake(300, 0.004);
    // дорогу медведю уступают все
    [[this.king, 780, 580], [this.crazy, 892, 580], [this.marishka, 926, 592]].forEach(([s, x, y]) => this.stroll(s, x, y, 900));
    const bear = this.add.sprite(cam.scrollX + cam.width + 60, CROWN.y + 4, 'bear', 0).setOrigin(0.5, 67 / 86).setDepth(CROWN.y + 20).setFlipX(true);
    bear.play('bear_walk');
    this.tweens.add({ targets: bear, x: CROWN.x + 22, duration: 3200, onComplete: () => {
      bear.play('bear_idle');
      this.playScript(FINALE.bear, () => {
        bear.setFlipX(false).play({ key: 'bear_attack', frameRate: 6 });
        this.time.delayedCall(450, () => this.sfx('s_fart', { volume: 0.9 }));
        this.time.delayedCall(1500, () => {
          this.sfx('s_plop', { volume: 1 });
          const pile = this.add.image(CROWN.x, CROWN.y + 4, 'pile').setOrigin(0.5, 0.9).setDepth(CROWN.y + 1).setScale(0.2);
          this.tweens.add({ targets: pile, scale: 1, duration: 300, ease: 'Back.out' });
          this.tweens.add({ targets: this.crown.setDepth(CROWN.y + 2), y: CROWN.y - 10, angle: -10, duration: 300, ease: 'Back.out' });
        });
        this.time.delayedCall(2500, () => {
          bear.play('bear_walk');
          this.tweens.add({ targets: bear, x: cam.scrollX + cam.width + 90, duration: 2600, onComplete: () => { bear.destroy(); this.growCure(); } });
        });
      });
    } });
  },

  growCure() {
    const x = CROWN.x, y = CROWN.y - 16;
    const tr = this.add.image(x, y, 'truffle').setOrigin(0.5, 0.95).setDepth(CROWN.y + 3).setScale(0);
    const g = this.add.image(x, y - 14, 'glow').setTint(0xe0ffb0).setScale(0).setAlpha(0.6).setBlendMode('ADD').setDepth(6100);
    this.sfx('s_heal', { volume: 0.7, rate: 0.7 });
    this.tweens.add({ targets: tr, scale: 1.7, duration: 3600, ease: 'Sine.inOut' });
    this.tweens.add({ targets: g, scale: 1.6, duration: 3600, ease: 'Sine.inOut' });
    this.time.delayedCall(4000, () => this.playScript(FINALE.grown, () => this.philosophyCard(FINALE.phrase, () => this.endFinale()), true));
  },

  endFinale() {
    if (this.leaving) return;
    this.saveData.flags.finale = true; save(this.saveData);
    this.leaveTo('Chapter', { chapter: 'epilogue', next: 'Credits', part: 'joy' });
  },
};
