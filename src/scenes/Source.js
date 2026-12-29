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
// Гнилой Лось: фаза под каждого героя. from — с какой доли здоровья, mul — сколько урона проходит от каждого вида оружия.
const MOOSE_PHASES = [
  { from: 1, mul: { melee: 1.15, arrow: 0.12, magic: 0.12 }, speed: 1, wind: 1, rec: 1.1, color: 0xe8dcc0 },     // ближний бой
  { from: 2 / 3, mul: { melee: 0.25, arrow: 0.35, magic: 1.1 }, speed: 1.2, wind: 0.85, rec: 0.7, color: 0xff8a2a },   // магия издалека
  { from: 1 / 3, mul: { melee: 0.6, arrow: 1.6, magic: 0.6 }, speed: 1, wind: 1, rec: 1, color: 0x9aff70 },           // лук (когда щит сбит)
];
const PERCH = { x: 480, y: 420 };          // где Лось встаёт в третьей фазе — чистое место южнее родника
const SHROOMS = 5;                         // сколько грибов в щите
const OPEN_MS = 5500;                      // сколько он открыт, когда щит сбит
const DAWN = 0xfff0e0;                     // цвет воздуха, когда Исток очищен
const POOL_MS = 7000;                      // сколько живёт лужа Гнили после топота

export class SourceScene extends FieldScene {
  constructor() { super('Source'); }

  spawnPoint() { return { x: SOUTH.x, y: SOUTH.y - 24 }; }
  respawnPoint() { return { x: SOUTH.x, y: SOUTH.y - 34 }; }
  mapGround() { return 'source_ground'; }
  calmMusic() { return this.saveData.flags.sourceDone ? 'm_dawn' : 'm_source'; }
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
    f.sourceSeen = true;   // сразу: задание «вернись к Истоку» выполнено, стрелка не должна звать назад
    this.worldW = W; this.worldH = H;
    this.cameras.main.setBackgroundColor('#0a0c10');
    this.add.image(0, 0, 'source_ground').setOrigin(0).setDepth(-10);
    this.crumble = [];   // всё, что Лось снесёт: деревья, камни, бочки, сани
    this.rotPools = [];
    this.adds = 0; this.shrooms = [];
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
      if (BARRELS.some((b) => Phaser.Math.Distance.Between(x, y, b.x, b.y) < 60)) continue;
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

    this.decorate(rnd);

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

  // Детали: светящиеся грибы у родника, кости, факелы лагеря, луна на снегу
  decorate(rnd) {
    const f = this.saveData.flags;
    this.rotShrooms = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rnd.realInRange(-0.15, 0.15), r = rnd.realInRange(1, 1.7);
      const x = SPRING.x + Math.cos(a) * 82 * r, y = SPRING.y + Math.sin(a) * 42 * r;
      const s = this.add.image(x, y, 'mat_shroom').setOrigin(0.5, 0.9).setScale(rnd.realInRange(0.5, 1)).setDepth(y).setTint(0x9aff70);
      const g = this.add.image(x, y - 6, 'glow').setScale(0.45).setTint(0x8aff60).setAlpha(0.5).setBlendMode('ADD').setDepth(6100);
      this.tweens.add({ targets: g, alpha: 0.2, duration: rnd.between(900, 1900), yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.rotShrooms.push({ s, g });
    }
    // кости тех, кто пил из родника
    const bones = this.add.graphics().setDepth(-4);
    for (let i = 0; i < 14; i++) {
      const x = rnd.between(260, 700), y = rnd.between(200, 560);
      if (Phaser.Math.Distance.Between(x, y, SPRING.x, SPRING.y) < 90) continue;
      bones.fillStyle(0x9a9580, 0.9);
      if (i % 3 === 0) { bones.fillEllipse(x, y, 9, 7).fillStyle(0x2a2820, 1).fillRect(x - 3, y - 1, 2, 2).fillRect(x + 1, y - 1, 2, 2); } else {
        const dx = rnd.between(5, 9), dy = rnd.between(-3, 3);
        bones.lineStyle(2, 0x9a9580, 0.9).lineBetween(x, y, x + dx, y + dy).fillRect(x - 1, y - 2, 3, 4).fillRect(x + dx - 1, y + dy - 2, 3, 4);
      }
    }
    // факелы вокруг обоза — тёплые пятна в холодной ночи
    if (!f.mooseDone) [[250, 470], [420, 440], [600, 500], [740, 480]].forEach(([x, y]) => {
      const t = this.add.image(x, y, 'torch').setOrigin(0.5, 1).setDepth(y);
      const l1 = this.add.image(x, y - 22, 'glow').setScale(2.8).setTint(0xff9a40).setAlpha(0.42).setBlendMode('ADD').setDepth(6100);
      const l2 = this.add.image(x, y - 26, 'glow').setScale(0.5).setTint(0xffd890).setAlpha(0.8).setBlendMode('ADD').setDepth(6101);
      this.tweens.add({ targets: [l1, l2], alpha: '-=0.12', duration: rnd.between(130, 240), yoyo: true, repeat: -1 });
      this.crumble.push({ obj: t }, { obj: l1 }, { obj: l2 });
    });
    // лунный свет пятнами на снегу
    for (let i = 0; i < 6; i++) {
      this.add.image(rnd.between(120, W - 120), rnd.between(160, H - 80), 'glow').setScale(rnd.realInRange(4, 6), rnd.realInRange(1.6, 2.4))
        .setTint(0xa8c0ff).setAlpha(0.22).setBlendMode('ADD').setDepth(5950);
    }
  }

  buildAtmosphere() {
    const sw = this.scale.width, sh = this.scale.height;
    // холодная ночь: синеватый сумрак поверх всего, огни и Гниль — поверх сумрака
    this.night = this.add.rectangle(0, 0, sw, sh, this.saveData.flags.sourceDone ? DAWN : 0x94a0cc).setOrigin(0).setScrollFactor(0).setDepth(5900).setBlendMode('MULTIPLY');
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
    this.updateMoose(time);
    // назад в Хмарь
    if (!this.busy && !this.bossFight && this.player.y > H - 30 && Math.abs(this.player.x - SOUTH.x) < 70) {
      this.leaveTo('Forest', { entry: 'snow' });
    }
  }

  // ---------- СЮЖЕТ ----------
  onEnter() {
    const f = this.saveData.flags;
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
    this.clearPools(); this.clearShrooms();
    this.mooseAura?.destroy(); this.mooseAura = null;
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
    e.hp = e.maxHp = 1700 + this.saveData.level * 70;   // примерно поровну на три фазы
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
          // засечки на полосе: где сменится фаза
          [1 / 3, 2 / 3].forEach((k) => this.bossBar.push(this.add.rectangle(this.scale.width / 2 - 130 + 260 * k, this.scale.height - 22, 2, 8, 0xe8dccc).setScrollFactor(0).setDepth(9502)));
          cam.startFollow(this.player, true, 0.1, 0.1);
          this.mooseEnter(e, 1);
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

  // ---------- ФАЗЫ ЛОСЯ ----------
  bossPhase(e) { if (e.type !== 'moose') super.bossPhase(e); }   // фазы Лося переключает updateMoose

  hitMul(e, kind) {
    if (e.type !== 'moose' || !e.phase) return e.type === 'moose' ? 0 : 1;
    if (e.state === 'intro') return 0;                            // меняет фазу — неуязвим
    if (e.phase === 3 && !e.open) return 0;                       // пока цел грибной щит
    return MOOSE_PHASES[e.phase - 1].mul[kind];
  }

  // Не то оружие: раз в пару секунд напоминаем, кто здесь нужен
  onResist(e) {
    if (e.type !== 'moose' || !e.phase || e.state === 'intro' || this.time.now < (this.nextResist || 0)) return;
    this.nextResist = this.time.now + 1800;
    const ph = SOURCE.phases[e.phase - 1];
    this.floatText(e.x, e.y - 112, e.phase === 3 ? ph.resist : `${ph.resist} Нужен: ${{ valder: 'Вальдер [1]', edrik: 'Эдрик [2]' }[ph.who]}`, '#ffe08a', 9);
  }

  // Начало фазы: рёв, неуязвимость на пару секунд, заголовок с подсказкой
  mooseEnter(e, ph) {
    const P = MOOSE_PHASES[ph - 1], T = SOURCE.phases[ph - 1];
    e.phase = ph; e.state = 'intro'; e.rooted = true; e.open = false; e.comboQ = [];
    e.speedMul = P.speed; e.windMul = P.wind; e.recMul = P.rec;
    e.setVelocity(0); e.clearTint(); this.clearBurn(e);
    this.clearShrooms(); this.clearPools();
    this.mooseAura?.destroy();
    this.mooseAura = this.add.ellipse(e.x, e.y, 130, 44).setStrokeStyle(2, P.color, 0.8).setDepth(-3);
    this.bossBar?.[2].setText(`${e.T.name} · ${T.bar}`);
    this.sfx('s_rage', { volume: 0.9 }); this.sfx('s_growl', { volume: 0.9, rate: 0.45 });
    this.cameras.main.shake(500, 0.012);
    if (ph > 1) this.cameras.main.flash(300, 160, 255, 140);
    this.announce(T.title, T.hint);
    const who = this.heroId === T.who ? this.player : this.companions.find((c) => c.cid === T.who && !c.down);
    if (who) this.say(who, T.say, '#ffe08a', 2600);
    if (ph === 3) this.tweens.add({ targets: e, x: PERCH.x, y: PERCH.y, duration: 1100, ease: 'Sine.easeInOut' });
    this.time.delayedCall(1700, () => {
      if (!e.active || e.hp <= 0 || e.phase !== ph) return;
      if (ph === 3) return this.moosePerch(e);
      e.rooted = false; e.state = 'chase'; e.target = this.player;
    });
  }

  updateMoose(time) {
    const e = this.boss;
    if (!e?.active || !e.phase || e.type !== 'moose') return;
    this.mooseAura?.setPosition(e.x, e.y);
    e.setDepth(e.y);
    // ни одну фазу нельзя проскочить: здоровье не падает ниже её границы
    if (e.phase < 3 && e.state !== 'intro') {
      const edge = e.maxHp * MOOSE_PHASES[e.phase].from;
      if (e.hp <= edge) { e.hp = edge; this.mooseEnter(e, e.phase + 1); return; }
    }
    if (e.state !== 'perch') return;
    e.setVelocity(0);
    // грибы кружат вокруг туши
    this.shrooms.forEach((s) => {
      const a = s.a + time / 1500;
      s.x = e.x + Math.cos(a) * 92; s.y = e.y - 34 + Math.sin(a) * 38;
      s.img.setPosition(s.x, s.y + Math.sin(time / 180 + s.a) * 3).setDepth(e.y + Math.sin(a) * 40);
      s.glow.setPosition(s.x, s.y);
    });
    if (e.open) {
      if (time > e.nextSpit) { e.nextSpit = time + 2000; this.sporeRain(e, 2); }   // оглушён, но споры с него сыплются
      if (time > e.openUntil) { this.floatText(e.x, e.y - 112, SOURCE.shieldUp, '#9aff70', 10); this.growShrooms(e); this.raiseHollows(2); }
      return;
    }
    e.setFlipX(this.player.x < e.x);
    if (time > e.nextSpit) {
      e.nextSpit = time + 1450;
      this.oneShot(e, 'attack', { frameRate: 14 });
      [() => this.sporeFan(e), () => this.sporeRain(e, 4), () => this.sporeBurst(e)][e.spitN++ % 3]();
    }
  }

  // Последняя фаза: стоит посреди гнилого круга, близко не подойти
  moosePerch(e) {
    e.state = 'perch'; e.spitN = 0; e.nextSpit = this.time.now + 1200;
    this.addPool(e.x, e.y + 4, 128, true);
    this.growShrooms(e);
  }

  growShrooms(e) {
    this.clearShrooms();
    e.open = false; e.nextSpit = this.time.now + 1200;
    this.bossBar?.[2].setText(`${e.T.name} · ${SOURCE.phases[2].bar}`);
    for (let i = 0; i < SHROOMS; i++) {
      const img = this.add.image(e.x, e.y - 34, 'truffle').setOrigin(0.5).setScale(0).setTint(0xd0ffb0);
      const glow = this.add.image(e.x, e.y - 34, 'glow').setScale(0.7).setTint(0x9aff70).setAlpha(0.7).setBlendMode('ADD').setDepth(6100);
      this.tweens.add({ targets: img, scale: 0.8, duration: 500, delay: i * 90, ease: 'Back.out' });
      this.shrooms.push({ a: (i / SHROOMS) * Math.PI * 2, x: e.x, y: e.y - 34, hp: 3, img, glow });
    }
  }

  clearShrooms() { this.shrooms.forEach((s) => { this.tweens.killTweensOf(s.img); s.img.destroy(); s.glow.destroy(); }); this.shrooms = []; }

  // Удары героя по грибам: стрела сбивает с одного попадания, остальным нужно три
  onSwing(inArc, ang, heavy, kind = 'melee') {
    const e = this.boss;
    if (!e?.active || e.state !== 'perch' || e.open) return false;
    const s = this.shrooms.find((k) => [[0, 0], [-8, 0], [8, 0], [0, -8], [0, 8]].some(([dx, dy]) => inArc(k.x + dx, k.y + dy)));
    if (!s) return false;
    s.hp -= kind === 'arrow' ? 3 : heavy ? 2 : 1;
    this.sparks.explode(6, s.x, s.y);
    if (s.hp > 0) { this.sfx('s_hit', { volume: 0.4, rate: 1.4 }); this.tweens.add({ targets: s.img, angle: { from: -20, to: 0 }, duration: 160 }); return true; }
    this.shrooms = this.shrooms.filter((k) => k !== s);
    for (let i = 0; i < 10; i++) {
      const d = this.add.image(s.x, s.y, 'px').setTint(0x9aff70).setBlendMode('ADD').setScale(2).setDepth(9000);
      this.tweens.add({ targets: d, x: s.x + Phaser.Math.Between(-28, 28), y: s.y + Phaser.Math.Between(-28, 28), alpha: 0, duration: 450, onComplete: () => d.destroy() });
    }
    this.tweens.killTweensOf(s.img); s.img.destroy(); s.glow.destroy();
    this.sfx('s_plop', { volume: 0.9, rate: 1.2 });
    if (this.shrooms.length) this.floatText(s.x, s.y - 14, `ещё ${this.shrooms.length}`, '#d8ff9a', 9);
    else {
      e.open = true; e.openUntil = this.time.now + OPEN_MS; e.nextSpit = this.time.now + 1500;
      this.sfx('s_growl', { volume: 0.9, rate: 0.7 });
      this.cameras.main.shake(300, 0.01);
      this.oneShot(e, 'hurt', { lock: OPEN_MS });
      this.floatText(e.x, e.y - 112, SOURCE.shieldDown, '#ffe08a', 12);
      this.bossBar?.[2].setText(`${e.T.name} · ${SOURCE.barOpen}`);
    }
    return true;
  }

  // Веер спор в сторону героя
  sporeFan(e) {
    this.sfx('s_throw', { volume: 0.8, rate: 0.6 });
    const y = e.y - 40, a0 = Phaser.Math.Angle.Between(e.x, y, this.player.x, this.player.y - 24);
    [-0.5, -0.25, 0, 0.25, 0.5].forEach((da) => this.spawnProjectile({ x: e.x, y, ang: a0 + da, speed: 150, dmg: this.mooseDmg() * 0.7, owner: 'enemy', tex: 'glow', scale: 0.35, add: true, tint: 0x9aff70, life: 2400 }));
  }

  // Споры во все стороны двумя залпами: второй летит в промежутки первого
  sporeBurst(e) {
    for (let v = 0; v < 2; v++) this.time.delayedCall(v * 420, () => {
      if (!e.active || e.hp <= 0 || e.open) return;
      this.sfx('s_throw', { volume: 0.7, rate: 0.5 });
      for (let i = 0; i < 12; i++) this.spawnProjectile({ x: e.x, y: e.y - 40, ang: ((i + v / 2) / 12) * Math.PI * 2, speed: 120, dmg: this.mooseDmg() * 0.6, owner: 'enemy', tex: 'glow', scale: 0.32, add: true, tint: 0x9aff70, life: 2800 });
    });
  }

  // Споры сверху: круг на снегу показывает, куда упадёт, — уходи из него
  sporeRain(e, n) {
    for (let k = 0; k < n; k++) {
      const x = this.player.x + (k ? Phaser.Math.Between(-80, 80) : 0), y = this.player.y + (k ? Phaser.Math.Between(-50, 50) : 0);
      const mark = this.add.ellipse(x, y, 60, 27, 0xff5a4a, 0.25).setStrokeStyle(1, 0xff8a7a, 0.9).setDepth(-3);
      const ball = this.add.image(x, y - 170, 'glow').setTint(0x9aff70).setScale(0.5).setBlendMode('ADD').setDepth(9000).setAlpha(0);
      this.tweens.add({ targets: ball, y, alpha: 1, duration: 950, delay: k * 120, ease: 'Quad.in', onComplete: () => {
        ball.destroy(); mark.destroy();
        if (!e.active || e.hp <= 0) return;
        const dx = (this.player.x - x) / 32, dy = (this.player.y - y) / 15;
        if (dx * dx + dy * dy < 1) this.hurtPlayer(this.mooseDmg(), null);
        this.sfx('s_splat', { volume: 0.5 });
        this.addPool(x, y, 26);
      } });
    }
  }

  mooseDmg() { return this.boss.T.dmg * Math.min(1.3, 0.6 + 0.08 * (this.saveData.level - 1)); }

  // Серия оборвана сменой фазы — отложенные удары её не продолжают
  afterStrike(e, time, meta) {
    if (e.state === 'intro' || e.state === 'perch') return;
    super.afterStrike(e, time, meta);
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
      if (!e.active || e.hp <= 0 || e.rooted) return;
      this.sfx('s_swing_heavy', { volume: 1, rate: 0.5 });
      this.sfx('s_growl', { volume: 0.6, rate: 0.6 });
      e.setFlipX(Math.cos(a) < 0);
      e.play({ key: 'moose_walk', frameRate: 18 });
      e.setVelocity(Math.cos(a) * 520, Math.sin(a) * 520);
      e.state = 'lunge'; e.until = this.time.now + 700; e.hitDone = false;
      e.dmg = this.mooseDmg() * 1.4;
      // во второй фазе он весь в слизи: за тараном остаётся гнилой след
      if (e.phase === 2) for (let k = 1; k <= 3; k++) this.time.delayedCall(k * 180, () => e.active && !e.rooted && this.addPool(e.x, e.y, 34));
    });
  }

  // Топот: встаёт на дыбы и бьёт копытами — кольцо по снегу и лужи Гнили вокруг
  mooseStomp(e, tg, time) {
    e.state = 'recover'; e.until = time + 900 * (e.recMul || 1);
    this.time.delayedCall(160, () => {
      if (!e.active || e.hp <= 0 || e.rooted) return;
      this.sfx('s_hit_heavy', { volume: 1, rate: 0.45 });
      this.cameras.main.shake(320, 0.016);
      // в первой фазе волна короче и луж нет: рядом с ним можно драться
      if (e.phase === 1) {
        this.bossRing(e, e.x, e.y + 4, 92, 40, 1.2, 0xe8dcc0);
        // вторая волна дальше первой: просто отскочить мало
        const x = e.x, y = e.y + 4, mark = this.add.ellipse(x, y, 260, 112).setStrokeStyle(2, 0xff5a4a, 0.7).setDepth(-3);
        this.time.delayedCall(520, () => { mark.destroy(); if (e.active && e.hp > 0 && !e.rooted) this.bossRing(e, x, y, 130, 56, 1, 0xe8dcc0); });
        return;
      }
      this.bossRing(e, e.x, e.y + 4, 120, 50, 1.4, 0x9aff70);
      const n = 4;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + Math.random();
        this.addPool(e.x + Math.cos(a) * Phaser.Math.Between(70, 130), e.y + Math.sin(a) * Phaser.Math.Between(30, 60), 34);
      }
    });
    this.time.delayedCall(360, () => this.afterStrike(e, this.time.now));
  }

  // Зов Гнили: из луж и из родника встают Пустые
  mooseCall(e, time) {
    e.state = 'recover'; e.until = time + 1000;
    this.sfx('s_groan', { volume: 0.9, rate: 0.6 });
    this.floatText(e.x, e.y - 110, SOURCE.rotcall, '#9aff70', 10);
    this.raiseHollows(2);
    this.time.delayedCall(300, () => this.afterStrike(e, this.time.now));
  }

  raiseHollows(max) {
    const n = Math.min(max, 3 - this.adds);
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
  }

  // Лужа Гнили: стоишь в ней — жжёт
  addPool(x, y, r, stays = false) {
    x = Phaser.Math.Clamp(x, 40, W - 40); y = Phaser.Math.Clamp(y, 60, H - 40);
    if (this.rotPools.length >= 10) { const old = this.rotPools.find((p) => p.until !== Infinity); if (old) old.until = 0; }   // старые лужи высыхают первыми
    const img = this.add.ellipse(x, y, r * 2, r * 0.9, 0x4aa030, 0.75).setDepth(-3).setScale(0.1);
    const rim = this.add.ellipse(x, y, r * 2, r * 0.9).setStrokeStyle(1, 0x9aff70, 0.8).setDepth(-3).setScale(0.1);
    this.tweens.add({ targets: [img, rim], scale: 1, duration: 300, ease: 'Back.out' });
    this.tweens.add({ targets: rim, alpha: 0.3, duration: 400, yoyo: true, repeat: -1 });
    const p = { x, y, r, img, rim, until: stays ? Infinity : this.time.now + POOL_MS };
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
    this.clearPools(); this.clearShrooms();
    this.mooseAura?.destroy(); this.mooseAura = null;
    this.enemies.getChildren().filter((k) => k.add && k.active).forEach((k) => this.killEnemy(k, 0));
    this.cameras.main.flash(600, 180, 255, 160);
    this.sfx('s_growl', { volume: 0.8, rate: 0.35 });
    this.busy = true;   // сначала последние слова, потом можно к роднику
    this.time.delayedCall(1800, () => this.playScript(SOURCE.mooseDead, () => { this.busy = false; }));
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
              // карточка итогов, а после неё — Хмарь
              this.leaveTo('Ending', {});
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
    // светает: воздух теплеет, вокруг родника пробивается трава, гнилые грибы гаснут
    if (this.night) this.tweens.addCounter({ from: 0, to: 100, duration: d, onUpdate: (tw) => {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(0x94a0cc), Phaser.Display.Color.ValueToColor(DAWN), 100, tw.getValue());
      this.night.fillColor = Phaser.Display.Color.GetColor(c.r, c.g, c.b);
    } });
    this.springIt.label.setText('[E] родник');
    this.rotShrooms.forEach(({ s, g }) => { s.setTint(0xd8c0a0); this.tweens.killTweensOf(g); this.tweens.add({ targets: g, alpha: 0, duration: d }); });
    const rnd = new Phaser.Math.RandomDataGenerator(['spring']);
    for (let i = 0; i < 34; i++) {
      const a = rnd.realInRange(0, Math.PI * 2), r = rnd.realInRange(1, 2.4);
      const x = SPRING.x + Math.cos(a) * 74 * r, y = SPRING.y + Math.sin(a) * 38 * r;
      const p = this.add.image(x, y, rnd.pick(['fern0', 'fern1', 'bush1'])).setOrigin(0.5, 0.95).setDepth(y).setScale(instant ? 0.7 : 0);
      if (!instant) this.tweens.add({ targets: p, scale: rnd.realInRange(0.5, 0.9), duration: 900, delay: 500 + r * 1100, ease: 'Back.out' });
    }
    this.musicMode = null; this.nextMusicCheck = 0;
    const cover = this.add.rectangle(W / 2, H / 2, W, H, 0xc8d0dc, 0).setDepth(-9);
    this.tweens.add({ targets: cover, fillAlpha: 0.28, duration: d });
  }
}
