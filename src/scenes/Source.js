import Phaser from 'phaser';
import { SOURCE } from '../data/texts.js';
import { save } from '../systems/save.js';
import { txt } from '../systems/ui.js';
import { FieldScene } from './Field.js';

// Глава VII: Исток Гнили. Ночь, грязный снег, посередине бьёт зелёный родник.
// 1) перебить охрану обоза Регента; 2) поджечь бочки «Покоя»; 3) на запах Кордицепса приходит Гнилой Лось —
// сносит всё на пути, бой на ровном снегу; 4) бросить Кордицепс в Исток — родник гаснет.
const W = 960, H = 720;
export const SPRING = { x: 480, y: 250 };
const SOUTH = { x: 470, y: 690 };          // санный след уходит на юг — назад в Хмарь
const BARRELS = [{ x: 300, y: 430 }, { x: 360, y: 330 }, { x: 610, y: 330 }, { x: 680, y: 440 }];
const SLED = { x: 540, y: 480 };
const GUARDS = [['soldier', 330, 400], ['soldier', 640, 400], ['soldier', 480, 390], ['archer', 250, 330], ['archer', 730, 340], ['hollow', 400, 300], ['hollow', 570, 300]];
const POOL_MS = 7000;                      // сколько живёт лужа Гнили после топота

export class SourceScene extends FieldScene {
  constructor() { super('Source'); }

  spawnPoint() { return { x: SOUTH.x, y: SOUTH.y - 24 }; }
  respawnPoint() { return { x: SOUTH.x, y: SOUTH.y - 34 }; }
  mapGround() { return 'source_ground'; }
  calmMusic() { return 'm_snow'; }
  mapMarkers() {
    const f = this.saveData.flags;
    const m = [{ id: 'toForest', x: SOUTH.x, y: SOUTH.y, label: '↓ Хмарь', color: '#8ad0a0' }];
    if (!f.sourceGuards) m.push({ id: 'camp', x: 480, y: 380, label: 'Обоз Регента', color: '#ff8a7a' });
    else if (!f.sourceBurned) {
      const b = this.barrels.find((k) => !k.burned);
      if (b) m.push({ id: 'barrels', x: b.x, y: b.y, label: 'Бочки «Покоя»', color: '#ffb050' });
    }
    m.push({ id: 'spring', x: SPRING.x, y: SPRING.y, label: f.sourceDone ? 'Исток (погас)' : 'Исток Гнили', color: '#9ae070' });
    return m;
  }

  // ---------- МИР ----------
  buildWorld() {
    const f = this.saveData.flags;
    this.worldW = W; this.worldH = H;
    this.cameras.main.setBackgroundColor('#0a0c10');
    this.add.image(0, 0, 'source_ground').setOrigin(0).setDepth(-10);
    this.crumble = [];   // всё, что Лось снесёт: деревья, камни, бочки, сани
    this.rotPools = [];
    this.adds = 0;
    const rnd = new Phaser.Math.RandomDataGenerator(['source']);

    // мёртвый лес по краям: серые сухие деревья
    for (let i = 0; i < 26; i++) {
      const side = i % 4;
      const x = side === 0 ? rnd.between(20, 140) : side === 1 ? rnd.between(W - 140, W - 20) : rnd.between(40, W - 40);
      const y = side === 2 ? rnd.between(40, 120) : side === 3 ? rnd.between(H - 90, H - 30) : rnd.between(60, H - 60);
      if (Math.abs(x - SOUTH.x) < 90 && y > H - 140) continue;      // санный след свободен
      const img = this.add.image(x, y, `tree${rnd.between(2, 4)}`).setOrigin(0.5, 0.98).setDepth(y).setTint(0x8a8c90).setScale(rnd.realInRange(0.8, 1.05));
      this.crumble.push({ obj: img, x, y, block: this.addBlock(x, y - 4, 18, 10) });
    }
    // камни, торчащие из наста
    for (let i = 0; i < 10; i++) {
      const x = rnd.between(120, W - 120), y = rnd.between(140, H - 120);
      if (Phaser.Math.Distance.Between(x, y, SPRING.x, SPRING.y) < 140 || Math.abs(x - SOUTH.x) < 60) continue;
      const img = this.add.image(x, y, `rock${i % 2}`).setOrigin(0.5, 0.8).setScale(2).setDepth(y).setTint(0xb8c0c8);
      this.crumble.push({ obj: img, x, y, block: this.addBlock(x, y - 2, 26, 10) });
    }
    // края мира
    this.addBlock(W / 2, 4, W, 8); this.addBlock(W / 2, H - 4, W, 8);
    this.addBlock(4, H / 2, 8, H); this.addBlock(W - 4, H / 2, 8, H);

    // родник: тёмная воронка, зелёный свет, брызги
    this.springPit = this.add.ellipse(SPRING.x, SPRING.y, 120, 60, 0x0c1a0c).setDepth(-6);
    this.springPool = this.add.ellipse(SPRING.x, SPRING.y, 96, 44, 0x3a8a2a, 0.9).setDepth(-5);
    this.springGlow = this.add.image(SPRING.x, SPRING.y - 6, 'glow').setScale(4).setTint(0x8aff60).setAlpha(0.55).setBlendMode('ADD').setDepth(6100);
    this.tweens.add({ targets: this.springGlow, alpha: 0.35, scale: 4.4, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.springFx = this.add.particles(SPRING.x, SPRING.y - 4, 'px', {
      x: { min: -26, max: 26 }, speedY: { min: -110, max: -50 }, speedX: { min: -14, max: 14 }, gravityY: 160, lifespan: 900,
      scale: { start: 2, end: 0.4 }, tint: [0x9aff70, 0x5ad040, 0xd8ffb0], blendMode: 'ADD', frequency: 30,
    }).setDepth(SPRING.y + 2);
    this.addBlock(SPRING.x, SPRING.y, 100, 34);
    this.springIt = this.addInteractable(SPRING.x, SPRING.y + 24, 60, SOURCE.plantLabel, '#d8ff9a', () => this.plant(), -70);
    if (f.sourceDone) this.healSpring(true);

    // лагерь обоза: сани и бочки «Покоя»
    const sled = this.add.graphics().setDepth(SLED.y);
    sled.fillStyle(0x4a3424).fillRect(SLED.x - 30, SLED.y - 18, 60, 14).fillStyle(0x6a4a30).fillRect(SLED.x - 30, SLED.y - 18, 60, 3);
    sled.lineStyle(2, 0x8a8a90).beginPath().moveTo(SLED.x - 36, SLED.y).lineTo(SLED.x + 28, SLED.y).arc(SLED.x + 28, SLED.y - 6, 6, Math.PI / 2, -Math.PI / 2, true).strokePath();
    this.crumble.push({ obj: sled, x: SLED.x, y: SLED.y, block: this.addBlock(SLED.x, SLED.y - 8, 60, 12) });
    const burnedN = f.sourceBurned ? BARRELS.length : 0;
    this.barrels = BARRELS.map((b, i) => {
      const imgs = [[-12, 0], [12, 2], [0, -12]].map(([dx, dy]) => this.add.image(b.x + dx, b.y + dy, 'barrel').setOrigin(0.5, 1).setScale(1.6).setDepth(b.y + dy));
      const stamp = txt(this, b.x, b.y - 40, '«ПОКОЙ»', 6, '#f0d890', { origin: 0.5, bold: true, strokeThickness: 2, stroke: '#3a1a0a' }).setDepth(b.y + 1);
      const k = { ...b, imgs, stamp, burned: i < burnedN, block: this.addBlock(b.x, b.y - 6, 40, 12) };
      this.crumble.push({ obj: stamp }, ...imgs.map((o) => ({ obj: o, x: b.x, y: b.y })), { block: k.block });
      if (k.burned) this.burnFx(k, true);
      else k.it = this.addInteractable(b.x, b.y, 46, '[E] поджечь бочки', '#ffb050', () => this.burnBarrel(k), -54);
      return k;
    });
  }

  buildAtmosphere() {
    const sw = this.scale.width, sh = this.scale.height;
    // холодная ночь: синеватый сумрак поверх всего, огни и Гниль — поверх сумрака
    this.night = this.add.rectangle(0, 0, sw, sh, 0x6a76a4).setOrigin(0).setScrollFactor(0).setDepth(5900).setBlendMode('MULTIPLY');
    this.fogA = this.add.tileSprite(0, 0, sw, sh, 'fog0').setOrigin(0).setScrollFactor(0).setDepth(6200).setTint(0x9ad0a0).setAlpha(0.35);
    this.fogB = this.add.tileSprite(0, 0, sw, sh, 'fog1').setOrigin(0).setScrollFactor(0).setDepth(6201).setTint(0xa0b0d0).setAlpha(0.3);
    // снег и зелёные споры в воздухе
    this.add.particles(0, 0, 'px', {
      x: { min: 0, max: W }, y: { min: -20, max: H }, lifespan: 5000, speedX: { min: -12, max: 4 }, speedY: { min: 14, max: 30 },
      scale: { start: 1, end: 0.6 }, alpha: { start: 0.9, end: 0 }, tint: 0xe8f0ff, frequency: 40,
    }).setDepth(6150);
    this.spores = this.add.particles(0, 0, 'px', {
      x: { min: SPRING.x - 260, max: SPRING.x + 260 }, y: { min: SPRING.y - 160, max: SPRING.y + 200 }, lifespan: 3000,
      speedY: { min: -14, max: -4 }, scale: { start: 1, end: 0 }, alpha: { start: 0.8, end: 0 }, tint: 0x9aff70, blendMode: 'ADD', frequency: 90,
    }).setDepth(6160);
    if (this.saveData.flags.sourceDone) this.spores.emitting = false;
  }

  updateWorld(time) {
    const cam = this.cameras.main;
    this.fogA.tilePositionX = cam.scrollX * 0.9 + time * 0.008;
    this.fogA.tilePositionY = cam.scrollY * 0.9;
    this.fogB.tilePositionX = cam.scrollX * 1.2 - time * 0.014;
    this.fogB.tilePositionY = cam.scrollY * 1.2;
    this.checkGuards();
    this.updatePools(time);
    // назад в Хмарь
    if (!this.busy && !this.bossFight && this.player.y > H - 30 && Math.abs(this.player.x - SOUTH.x) < 70) {
      this.leaveTo('Forest', { entry: 'snow' });
    }
  }

  // ---------- СЮЖЕТ ----------
  onEnter() {
    const f = this.saveData.flags;
    if (!f.sourceSeen) { f.sourceSeen = true; save(this.saveData); }
    if (!f.sourceGuards && !this.introSaid) { this.introSaid = true; return this.playScript(SOURCE.arrive); }
    if (f.sourceBurned && !f.mooseDone) return this.time.delayedCall(800, () => this.startMoose());
    if (!f.sourceGuards) return null;
    return this.playScript(SOURCE.again);
  }

  spawnGuards() {
    GUARDS.forEach(([type, x, y]) => this.spawnEnemy(type, x, y));
  }

  spawnEnemies() {
    const f = this.saveData.flags;
    if (!f.sourceGuards) this.spawnGuards();
  }

  onRespawn() {
    this.clearEnemies();
    this.clearPools();
    this.bossFight = false; this.boss = null; this.adds = 0;
    this.bossBar?.forEach((o) => o.destroy()); this.bossBar = null;
    this.spawnEnemies();
    const f = this.saveData.flags;
    if (f.sourceBurned && !f.mooseDone) this.time.delayedCall(2500, () => this.startMoose());
  }

  checkGuards() {
    const f = this.saveData.flags;
    if (f.sourceGuards || this.bossFight || this.enemies.countActive(true) > 0) return;
    f.sourceGuards = true; save(this.saveData);
    this.announce(...SOURCE.guardsDone);
  }

  burnBarrel(k) {
    const f = this.saveData.flags;
    if (!f.sourceGuards) return this.dialogue.show(this.hero.name, ['Сначала охрана. Поджигать под стрелами — так себе идея.']);
    if (k.burned) return;
    k.burned = true;
    this.dropInteractable(k.it); k.it = null;
    this.sfx('s_fire', { volume: 0.9 });
    this.sfx('s_barrel', { volume: 0.6, rate: 0.7 });
    this.cameras.main.shake(160, 0.006);
    this.burnFx(k);
    this.ambientSay(this.player, Phaser.Utils.Array.GetRandom(SOURCE.burnOne), '#ffb050');
    if (this.barrels.every((b) => b.burned)) {
      f.sourceBurned = true; save(this.saveData);
      this.busy = true;
      this.time.delayedCall(1400, () => this.playScript(SOURCE.burned, () => this.startMoose()));
    }
  }

  dropInteractable(it) {
    if (!it) return;
    it.label.destroy();
    this.interactables = this.interactables.filter((k) => k !== it);
    if (this.nearest === it) this.nearest = null;
  }

  burnFx(k, quiet = false) {
    k.imgs.forEach((o) => o.setTint(0x5a3a2a));
    k.stamp.setColor('#8a6a40');
    const fire = this.add.particles(k.x, k.y - 22, 'px', {
      x: { min: -16, max: 16 }, speedY: { min: -70, max: -30 }, speedX: { min: -8, max: 8 }, lifespan: { min: 300, max: 800 },
      scale: { start: 2.4, end: 0.3 }, tint: [0xffd070, 0xff8a2a, 0xd84020, 0x9aff70], blendMode: 'ADD', frequency: quiet ? 60 : 18,
    }).setDepth(k.y + 4);
    const smoke = this.add.particles(k.x, k.y - 40, 'px', {
      x: { min: -10, max: 10 }, speedY: { min: -40, max: -20 }, speedX: { min: -10, max: 4 }, lifespan: 2200,
      scale: { start: 2, end: 5 }, alpha: { start: 0.5, end: 0 }, tint: 0x2a2a30, frequency: 90,
    }).setDepth(6050);
    const light = this.add.image(k.x, k.y - 20, 'glow').setScale(2.6).setTint(0xff9a40).setAlpha(0.6).setBlendMode('ADD').setDepth(6100);
    this.tweens.add({ targets: light, alpha: 0.4, scale: 2.9, duration: 140, yoyo: true, repeat: -1 });
    this.crumble.push({ obj: fire }, { obj: smoke }, { obj: light });
  }

  announce(big, small) {
    const sw = this.scale.width;
    const t1 = txt(this, sw / 2, 70, big, 14, '#e0b040', { origin: 0.5, pixel: true, strokeThickness: 4 }).setScrollFactor(0).setDepth(9800).setAlpha(0);
    const t2 = txt(this, sw / 2, 92, small, 10, '#e8dccc', { origin: 0.5, strokeThickness: 3 }).setScrollFactor(0).setDepth(9800).setAlpha(0);
    this.tweens.add({ targets: [t1, t2], alpha: 1, duration: 400, hold: 2600, yoyo: true, onComplete: () => { t1.destroy(); t2.destroy(); } });
  }

  // ---------- ГНИЛОЙ ЛОСЬ ----------
  startMoose() {
    if (this.bossFight || this.saveData.flags.mooseDone) return;
    this.bossFight = true; this.busy = true;
    const cam = this.cameras.main;
    // Лось выходит из мёртвого леса за родником
    const sx = SPRING.x + 40, sy = 60;
    cam.stopFollow();
    cam.pan(SPRING.x, SPRING.y - 20, 900, 'Sine.easeInOut');
    this.sfx('s_growl', { volume: 1, rate: 0.4 });
    cam.shake(900, 0.008);
    const e = this.spawnEnemy('moose', sx, sy);
    e.hp = e.maxHp = 1000 + this.saveData.level * 45;
    e.state = 'intro'; e.setFlipX(false);
    e.setAlpha(0);
    this.boss = e;
    this.tweens.add({ targets: e, alpha: 1, duration: 500 });
    this.time.delayedCall(1000, () => {
      this.sfx('s_rage', { volume: 0.9 });
      this.sfx('s_hit_heavy', { volume: 1, rate: 0.45 });
      cam.shake(700, 0.018);
      this.collapseArena();
      // бросок вниз, мимо родника — на ровное место
      e.play('moose_walk');
      this.tweens.add({ targets: e, x: SPRING.x + 150, y: SPRING.y + 120, duration: 900, ease: 'Quad.in', onComplete: () => e.play('moose_idle') });
      this.time.delayedCall(1300, () => {
        this.announce(...SOURCE.mooseIn);
        this.playScript(SOURCE.mooseRoar, () => {
          this.busy = false;
          this.showBossBar(e);
          cam.startFollow(this.player, true, 0.1, 0.1);
          e.state = 'chase'; e.target = this.player;
        });
      });
    });
  }

  // Лось сносит всё на своём пути: остаётся ровный снег и родник
  collapseArena() {
    this.crumble.forEach((c, i) => {
      if (c.block) this.obstacles.remove(c.block, true, true);
      if (!c.obj) return;
      if (c.x !== undefined) {
        this.time.delayedCall(i * 22, () => {
          if (i % 5 === 0) this.sfx('s_timber', { volume: 0.35, rate: 1 + Math.random() * 0.4 });
          for (let k = 0; k < 6; k++) {
            const d = this.add.image(c.x, c.y - 8, 'px').setTint(0xc8d0d8).setScale(Phaser.Math.FloatBetween(1.5, 3)).setDepth(c.y + 3);
            this.tweens.add({ targets: d, x: c.x + Phaser.Math.Between(-30, 30), y: c.y + Phaser.Math.Between(-12, 14), alpha: 0, duration: 500, onComplete: () => d.destroy() });
          }
        });
      }
      this.tweens.add({ targets: c.obj, alpha: 0, scaleY: 0.1, duration: 500, delay: i * 22, onComplete: () => c.obj.destroy?.() });
    });
    this.crumble = [];
    this.barrels.forEach((b) => { b.burned = true; this.dropInteractable(b.it); b.it = null; });
  }

  // Особые удары Лося (Field.enemyStrike спрашивает сначала здесь)
  customStrike(e, tg, move, time) {
    if (e.type !== 'moose') return false;
    if (move === 'gore') { this.mooseGore(e, tg, time); return true; }
    if (move === 'stomp') { this.mooseStomp(e, tg, time); return true; }
    if (move === 'rotcall') { this.mooseCall(e, time); return true; }
    return false;   // antler — обычный взмах рогами
  }

  // Таран рогами: на снегу мелькает полоса, куда он рванёт, и он несётся по ней через всю поляну
  mooseGore(e, tg, time) {
    const a = Phaser.Math.Angle.Between(e.x, e.y, tg.x, tg.y);
    const len = 360;
    const lane = this.add.rectangle(e.x, e.y, len, 30, 0xff5a4a, 0.22).setOrigin(0, 0.5).setRotation(a).setDepth(-4);
    this.tweens.add({ targets: lane, alpha: 0.45, duration: 120, yoyo: true, repeat: 1 });
    e.state = 'recover'; e.until = time + 1400; e.setVelocity(0);
    this.time.delayedCall(Math.round(330 * (e.windMul || 1)), () => {
      lane.destroy();
      if (!e.active || e.hp <= 0) return;
      this.sfx('s_swing_heavy', { volume: 1, rate: 0.5 });
      this.sfx('s_growl', { volume: 0.6, rate: 0.6 });
      e.setFlipX(Math.cos(a) < 0);
      e.play({ key: 'moose_walk', frameRate: 18 });
      e.setVelocity(Math.cos(a) * 520, Math.sin(a) * 520);
      e.state = 'lunge'; e.until = this.time.now + 700; e.hitDone = false;
      e.dmg = e.T.dmg * 1.4 * (e.phase >= 3 ? 1.15 : 1) * Math.min(1.3, 0.6 + 0.08 * (this.saveData.level - 1));
      // в ярости за ним остаётся гнилой след
      if (e.phase >= 3) for (let k = 1; k <= 3; k++) this.time.delayedCall(k * 180, () => e.active && this.addPool(e.x, e.y, 34));
    });
  }

  // Топот: встаёт на дыбы и бьёт копытами — кольцо по снегу и лужи Гнили вокруг
  mooseStomp(e, tg, time) {
    e.state = 'recover'; e.until = time + 900 * (e.recMul || 1);
    this.time.delayedCall(160, () => {
      if (!e.active || e.hp <= 0) return;
      this.sfx('s_hit_heavy', { volume: 1, rate: 0.45 });
      this.cameras.main.shake(320, 0.016);
      this.bossRing(e, e.x, e.y + 4, 120, 50, 1.4, 0x9aff70);
      const n = e.phase >= 2 ? 4 : 3;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + Math.random();
        this.addPool(e.x + Math.cos(a) * Phaser.Math.Between(70, 130), e.y + Math.sin(a) * Phaser.Math.Between(30, 60), e.phase >= 3 ? 42 : 34);
      }
    });
    this.time.delayedCall(360, () => this.afterStrike(e, this.time.now));
  }

  // Зов Гнили: из луж и из родника встают Пустые
  mooseCall(e, time) {
    e.state = 'recover'; e.until = time + 1000;
    this.sfx('s_groan', { volume: 0.9, rate: 0.6 });
    this.floatText(e.x, e.y - 110, SOURCE.rotcall, '#9aff70', 10);
    const n = Math.min(2, 3 - this.adds);
    for (let k = 0; k < n; k++) {
      const p = this.rotPools[k] || { x: SPRING.x + (k ? 60 : -60), y: SPRING.y + 50 };
      const h = this.spawnEnemy('hollow', p.x, p.y);
      h.setTint(0xa8e090); h.hp = h.maxHp = Math.round(h.maxHp * 0.7);
      h.state = 'chase'; h.target = this.player; h.add = true;
      this.adds++;
      for (let i = 0; i < 10; i++) {
        const d = this.add.image(p.x, p.y, 'px').setTint(0x9aff70).setBlendMode('ADD').setScale(2).setDepth(p.y + 2);
        this.tweens.add({ targets: d, y: d.y - Phaser.Math.Between(20, 50), x: d.x + Phaser.Math.Between(-16, 16), alpha: 0, duration: 600, onComplete: () => d.destroy() });
      }
    }
    this.time.delayedCall(300, () => this.afterStrike(e, this.time.now));
  }

  // Лужа Гнили: стоишь в ней — жжёт
  addPool(x, y, r) {
    x = Phaser.Math.Clamp(x, 40, W - 40); y = Phaser.Math.Clamp(y, 60, H - 40);
    if (this.rotPools.length >= 10) this.rotPools[0].until = 0;   // старые лужи высыхают первыми
    const img = this.add.ellipse(x, y, r * 2, r * 0.9, 0x4aa030, 0.75).setDepth(-3).setScale(0.1);
    const rim = this.add.ellipse(x, y, r * 2, r * 0.9).setStrokeStyle(1, 0x9aff70, 0.8).setDepth(-3).setScale(0.1);
    this.tweens.add({ targets: [img, rim], scale: 1, duration: 300, ease: 'Back.out' });
    this.tweens.add({ targets: rim, alpha: 0.3, duration: 400, yoyo: true, repeat: -1 });
    const p = { x, y, r, img, rim, until: this.time.now + POOL_MS };
    this.rotPools.push(p);
    this.sfx('s_sizzle', { volume: 0.4 });
  }

  updatePools(time) {
    this.rotPools = this.rotPools.filter((p) => {
      if (time > p.until) {
        this.tweens.add({ targets: [p.img, p.rim], alpha: 0, duration: 500, onComplete: () => { p.img.destroy(); p.rim.destroy(); } });
        return false;
      }
      const dx = (this.player.x - p.x) / p.r, dy = (this.player.y - p.y) / (p.r * 0.45);
      if (dx * dx + dy * dy < 1 && time > (this.nextPoolHit || 0)) {
        this.nextPoolHit = time + 500;
        this.hurtPlayer(Math.max(2, this.d.maxHp * 0.035), null);
        this.floatText(this.player.x, this.player.y - 80, 'Гниль жжёт', '#9aff70', 8);
      }
      return true;
    });
  }

  clearPools() { this.rotPools.forEach((p) => { p.img.destroy(); p.rim.destroy(); }); this.rotPools = []; }

  onKill(e) {
    if (e.add) this.adds--;
    if (e.type !== 'moose') return;
    const f = this.saveData.flags;
    f.mooseDone = true; save(this.saveData);
    this.bossFight = false;
    this.clearPools();
    this.enemies.getChildren().filter((k) => k.add && k.active).forEach((k) => this.killEnemy(k, 0));
    this.cameras.main.flash(600, 180, 255, 160);
    this.sfx('s_growl', { volume: 0.8, rate: 0.35 });
    this.time.delayedCall(1800, () => this.playScript(SOURCE.mooseDead));
  }

  // ---------- ФИНАЛ: Кордицепс в Исток ----------
  plant() {
    const f = this.saveData.flags;
    if (f.sourceDone) return this.dialogue.show(this.hero.name, ['Тихо. Вода как вода. Даже пить можно — но я не буду.']);
    if (!f.mooseDone) return this.dialogue.show(this.hero.name, [f.sourceBurned ? 'Сначала Лось. Он не даст подойти.' : SOURCE.plantNotYet]);
    this.busy = true;
    this.playScript(SOURCE.plant, () => {
      // гриб летит в родник
      const g = this.add.image(this.player.x, this.player.y - 40, 'truffle').setDepth(9000).setScale(0.8);
      this.sfx('s_throw', { volume: 0.7 });
      this.tweens.add({
        targets: g, x: SPRING.x, y: SPRING.y - 10, duration: 700, ease: 'Quad.in',
        onUpdate: (tw) => g.setAngle(tw.progress * 540),
        onComplete: () => {
          g.destroy();
          this.sfx('s_splash', { volume: 1, rate: 0.7 });
          this.sfx('s_heal', { volume: 0.9, rate: 0.6 });
          this.cameras.main.flash(900, 255, 250, 220);
          this.cameras.main.shake(500, 0.006);
          f.sourceDone = true; save(this.saveData);
          this.healSpring(false);
          this.time.delayedCall(2200, () => this.playScript(SOURCE.healed, () => {
            this.philosophyCard(SOURCE.phrase, () => {
              this.busy = false;
              this.ambientSay(this.player, SOURCE.leave, '#e8dccc');
            });
          }));
        },
      });
    });
  }

  // Родник гаснет: зелёный свет становится тёплым, трещины тускнеют, споры пропадают
  healSpring(instant) {
    const d = instant ? 0 : 2500;
    this.springFx?.stop();
    if (this.spores) this.spores.emitting = false;
    this.tweens.add({ targets: this.springPool, fillAlpha: 0.6, duration: d });
    this.springPool.fillColor = 0x5a7a8a;
    this.springGlow.setTint(0xfff0c0);
    this.tweens.add({ targets: this.springGlow, alpha: 0.25, duration: d });
    const cover = this.add.rectangle(W / 2, H / 2, W, H, 0xc8d0dc, 0).setDepth(-9);
    this.tweens.add({ targets: cover, fillAlpha: 0.28, duration: d });
  }
}
