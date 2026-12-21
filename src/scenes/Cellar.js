import Phaser from 'phaser';
import { txt, Dialogue } from '../systems/ui.js';
import { audio } from '../systems/audio.js';
import { loadTrack, saveTrack, clearTrack, pickAudioFile, decodeInto } from '../systems/customMusic.js';
import { playLines } from '../systems/script.js';
import { originY } from '../data/spriteFrames.js';
import { CELLAR, MASTER } from '../data/texts.js';

// Глава V: подвал мастера Гурьяна. Суета на время: герой бегает по подвалу, а беды сыплются со всех сторон.
//  грязь — встань рядом и держи E, пока не выметешь;
//  течь в бочке — встань у бочки и держи E, пока не заткнёшь; забытая течь разливается новой грязью;
//  крысы бегут к мешкам с зерном — бей метлой (Пробел / J / клик).
// Каждая брошенная беда поднимает «Срач». Дошёл до 100% — мастер выгоняет. Продержись до конца раунда.
// В первый раз в конце метла задевает бочку «Покоя» — а там Гниль.

const W = 640, H = 270;   // по вертикали весь подвал влезает в экран, листается только вбок
const FLOOR = { x: 14, y: 76, w: W - 28, h: H - 82 };   // где можно ходить
const ROUND_S = 75;
const START = { x: 320, y: 170 };
const HATCH = { x: 300, y: 238 };          // люк для мусора
const STAND = { x: 384, y: 106 };         // стойка с вёдрами
const SACKS = { x: 590, y: 244 };         // мешки с зерном — крысиная цель
const HOLES = [{ x: 22, y: 150 }, { x: 22, y: 250 }, { x: 250, y: 80 }, { x: 618, y: 150 }, { x: 140, y: 262 }];
const LEAKY = [{ x: 100, y: 76 }, { x: 180, y: 76 }, { x: 450, y: 76 }, { x: 530, y: 76 }];   // бочки у стены
const ROT_BARREL = { x: 310, y: 76 };
const MASTER_POS = { x: 580, y: 118 };
// сколько «срача» в секунду добавляет каждая брошенная беда
const MESS = { dirt: 0.6, trash: 0.35, rat: 0.7, ratEat: 3.2, leak: 1.3, full: 0.8 };
const ORDERS = {
  dirt: ['Грязь! Вон там! Мети!', 'Кто тут насрал? Убрать!', 'Опять натоптали, сволочи!'],
  rat: ['Крыса! К мешкам бежит! Бей!', 'Крысы в зерне! Метлой её!', 'Вон, вон серая! Дави!'],
  leak: ['Бочка течёт! Заткни, живо!', 'Течь! Затыкай, пока не залило!', 'Капает! Пробку вбей, бестолочь!'],
  full: ['Ведро полное! Вылей в люк!', 'Ведро до краёв — в люк его!'],
  good: ['Во! Можешь, когда хочешь!', 'Шустрый! Взял бы в подмастерья.', 'Так держать!'],
  bad: ['Да что ж такое-то!', 'Ты убираешь или в гостях?!', 'Срач растёт, бездельник!'],
};
const CARRY_NAME = { trash: 'мусор', bucket: 'пустое ведро', full: 'полное ведро' };
const CARRY_TEX = { trash: 'c_bag', bucket: 'c_bucket', full: 'c_bucket_full' };

export class CellarScene extends Phaser.Scene {
  constructor() { super('Cellar'); }

  init(data) {
    this.heroId = data.hero;
    this.first = !!data.first;            // первый раз: в конце — бочка с Гнилью
    this.barrelDone = false;
    this.state = 'intro';
    this.songKey = 'm_cellar';
    this.custom = false;
    this.tasks = [];
  }

  create() {
    this.sfx = (k, o) => audio(this.game).sfx(k, o);
    audio(this.game).music(null, this, 600);   // городская музыка стихает: сейчас заиграет шкатулка
    this.makeTextures();
    this.buildRoom();
    this.buildHero();
    this.buildHud();
    this.dialogue = new Dialogue(this);
    this.loadCustom();
    window.cellarScene = this;   // для автотестов

    // L — своя музыка, Delete — встроенная. Окно выбора файла браузер открывает только прямо в обработчике нажатия
    const onKey = async (e) => {
      if (!this.scene.isActive()) return;
      if (e.code === 'KeyL' && (this.state === 'rules' || this.state === 'result')) {
        const f = await pickAudioFile();
        if (!f) return;
        await saveTrack('m_cellar', f);
        this.loadCustom(true);
      } else if (e.code === 'Delete' && (this.state === 'rules' || this.state === 'result')) {
        await clearTrack('m_cellar');
        this.useBuiltin();
        this.flashNote('Встроенная мелодия шкатулки');
      }
    };
    window.addEventListener('keydown', onKey);
    this.events.once('shutdown', () => { window.removeEventListener('keydown', onKey); this.song?.stop(); this.song?.destroy(); });

    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = this.input.keyboard.addKeys({ up: K.W, down: K.S, left: K.A, right: K.D, up2: K.UP, down2: K.DOWN, left2: K.LEFT, right2: K.RIGHT, use: K.E });
    this.input.keyboard.on('keydown', (e) => {
      if (e.repeat) return;
      if (this.dialogue.active) { if (e.code === 'Space' || e.code === 'Enter') this.dialogue.next(); return; }
      if (this.state === 'rules' && (e.code === 'Space' || e.code === 'Enter')) return this.startRound();
      if (this.state === 'result' && (e.code === 'Space' || e.code === 'Enter')) return this.exit();
      if (this.state === 'result' && e.code === 'KeyR') return this.again();
      if (this.state !== 'play') return;
      if (e.code === 'Space' || e.code === 'KeyJ') this.swing();
      if (e.code === 'KeyE') this.use();
    });
    this.input.on('pointerdown', () => {
      if (this.dialogue.active) this.dialogue.next();
      else if (this.state === 'rules') this.startRound();
      else if (this.state === 'play') this.swing();
    });

    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.startFollow(this.hero, true, 0.12, 0.12);
    this.cameras.main.fadeIn(700);
    this.time.delayedCall(700, () => {
      if (this.first) playLines(this.dialogue, this.heroId, CELLAR.inside, () => this.showRules());
      else this.showRules();
    });
  }

  // ---------- ПОДВАЛ ----------
  makeTextures() {
    if (this.textures.exists('c_bag')) return;
    const g = this.add.graphics();
    const gen = (key, w, h) => { if (!this.textures.exists(key)) g.generateTexture(key, w, h); g.clear(); };
    g.fillStyle(0x4a3424).fillEllipse(8, 7, 16, 10).fillStyle(0x6a4a30).fillEllipse(6, 5, 8, 5);
    g.fillStyle(0x2a1c12).fillRect(10, 7, 2, 2).fillRect(4, 8, 2, 1);
    gen('c_dirt', 16, 12);
    g.fillStyle(0x3a5a34).fillEllipse(8, 8, 16, 9).fillStyle(0x7aa060).fillCircle(5, 5, 3).fillCircle(10, 4, 3).fillCircle(12, 7, 2);
    gen('c_mold', 16, 13);
    g.fillStyle(0x2a3a22, 0.95).fillEllipse(13, 6, 26, 11).fillStyle(0x4a6a8a, 0.9).fillEllipse(11, 5, 18, 7);
    g.fillStyle(0xb8d8f0, 0.8).fillEllipse(8, 4, 6, 2);
    gen('c_puddle', 26, 12);
    // мешок мусора
    g.fillStyle(0x3a2c20).fillEllipse(9, 12, 18, 14).fillStyle(0x5a4630).fillEllipse(8, 10, 12, 9);
    g.fillStyle(0x2a2018).fillRect(7, 2, 4, 4).fillStyle(0x8a7050).fillRect(6, 5, 6, 2);
    gen('c_bag', 18, 19);
    // ведро: пустое и полное
    const bucket = (water) => {
      g.fillStyle(0x5a5e68).fillRect(2, 5, 14, 12).fillStyle(0x7a808c).fillRect(2, 5, 14, 3).fillStyle(0x3a3e48).fillRect(2, 15, 14, 2);
      g.lineStyle(1, 0x9aa0aa).beginPath().arc(9, 6, 6, Math.PI, 0).strokePath();
      if (water) g.fillStyle(0x4a7a9a).fillRect(3, 6, 12, 2).fillStyle(0xa8d0f0).fillRect(5, 6, 4, 1);
    };
    bucket(false); gen('c_bucket', 18, 18);
    bucket(true); gen('c_bucket_full', 18, 18);
    // мешок зерна
    g.fillStyle(0xb89a60).fillEllipse(11, 12, 22, 18).fillStyle(0xd8b878).fillEllipse(10, 9, 14, 9).fillStyle(0x8a7040).fillRect(8, 1, 6, 4);
    gen('c_sack', 22, 21);
    // паутина в углах
    g.lineStyle(1, 0xd8d8e8, 0.7);
    for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; g.lineBetween(0, 0, Math.cos(a) * 22, Math.sin(a) * 22); }
    [7, 13, 19].forEach((r) => { g.beginPath(); for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; const rr = r - (i % 2) * 2; if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.moveTo(rr, 0); } g.strokePath(); });
    gen('c_cobweb', 24, 24);
    g.destroy();
  }

  buildRoom() {
    const g = this.add.graphics().setDepth(-10);
    const rnd = new Phaser.Math.RandomDataGenerator(['cellar']);
    g.fillStyle(0x16111a).fillRect(0, 0, W, H);
    // задняя стена: кладка и своды
    for (let y = 0; y < 72; y += 14) {
      for (let x = -rnd.between(0, 20); x < W;) {
        const w = rnd.between(22, 38);
        g.fillStyle([0x2a2230, 0x30283a, 0x262030, 0x2e2434][rnd.between(0, 3)]).fillRect(x + 1, y + 1, w - 2, 12);
        g.fillStyle(0x3a3046, 0.6).fillRect(x + 1, y + 1, w - 2, 2);
        x += w;
      }
    }
    [150, 470].forEach((cx) => {
      g.fillStyle(0x3e3448).fillEllipse(cx, 30, 104, 56).fillRect(cx - 52, 30, 104, 42);
      g.fillStyle(0x0d0a10, 0.92).fillEllipse(cx, 32, 90, 46).fillRect(cx - 45, 32, 90, 40);
    });
    // пол: плиты
    g.fillStyle(0x1e1820).fillRect(0, 72, W, H - 72);
    for (let y = 72; y < H; y += 14) {
      for (let x = Math.floor(y / 14) % 2 ? -16 : 0; x < W; x += 32) g.fillStyle(rnd.frac() < 0.5 ? 0x2a2228 : 0x262026).fillRect(x + 1, y + 1, 30, 12);
    }
    g.fillStyle(0x07040c, 0.6).fillRect(0, 70, W, 4);
    g.fillStyle(0x0d0a10).fillRect(0, 72, 10, H).fillRect(W - 10, 72, 10, H).fillRect(0, H - 6, W, 6);
    for (let i = 0; i < 10; i++) this.add.image(rnd.between(10, W - 10), rnd.between(4, 60), 'c_cobweb').setAngle(rnd.pick([0, 90, 180, 270])).setAlpha(0.45).setDepth(-9);

    this.obstacles = this.physics.add.staticGroup();
    const block = (x, y, w, h) => { const z = this.add.zone(x, y, w, h); this.physics.add.existing(z, true); this.obstacles.add(z); };

    // бочки у стены (из них течёт) и бочка «Покоя»
    this.barrels = LEAKY.map((b) => {
      const img = this.add.image(b.x, b.y + 6, 'barrel').setOrigin(0.5, 1).setScale(1.8).setDepth(b.y);
      block(b.x, b.y, 26, 12);
      return { ...b, img };
    });
    this.rotBarrel = this.add.image(ROT_BARREL.x, ROT_BARREL.y + 6, 'barrel').setOrigin(0.5, 1).setScale(2.3).setDepth(ROT_BARREL.y);
    this.stamp = txt(this, ROT_BARREL.x, ROT_BARREL.y - 22, '«ПОКОЙ»', 6, '#f0d890', { origin: 0.5, bold: true, strokeThickness: 2, stroke: '#3a1a0a' }).setDepth(ROT_BARREL.y + 1);
    block(ROT_BARREL.x, ROT_BARREL.y, 32, 12);
    [[34, 82], [606, 82]].forEach(([x, y]) => { this.add.image(x, y, 'crate').setOrigin(0.5, 1).setScale(1.4).setDepth(y); block(x, y - 4, 30, 12); });

    // факелы
    this.torchGlows = [[150, 14], [470, 14]].map(([x, y]) => {
      this.add.image(x, y + 30, 'torch').setOrigin(0.5, 1).setDepth(2);
      const l = this.add.image(x, y + 16, 'glow').setScale(3).setTint(0xff9a40).setAlpha(0.45).setBlendMode('ADD').setDepth(3);
      this.tweens.add({ targets: l, alpha: 0.3, duration: 180, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      return l;
    });

    // мешки с зерном (цель крыс) и норы
    this.standBuckets = [];   // вёдра и люк убраны ради простоты, старый код их ещё знает
    [[-16, 0], [14, 4], [0, -10]].forEach(([dx, dy]) => this.add.image(SACKS.x + dx, SACKS.y + dy, 'c_sack').setOrigin(0.5, 1).setScale(1.5).setDepth(SACKS.y + dy));
    txt(this, SACKS.x, SACKS.y + 12, 'зерно', 7, '#a89ab8', { origin: 0.5 }).setDepth(SACKS.y + 12);
    block(SACKS.x, SACKS.y - 6, 54, 14);
    HOLES.forEach((h) => this.add.ellipse(h.x, h.y, 16, 8, 0x07040c).setDepth(-5));

    // мастер и шкатулка-играйка
    this.master = this.add.sprite(MASTER_POS.x, MASTER_POS.y, 'merchant', 0).setOrigin(0.5, originY('merchant')).setDepth(MASTER_POS.y).setTint(0xe0c8a8);
    this.master.play('merchant_idle');
    block(MASTER_POS.x, MASTER_POS.y - 4, 18, 10);
    const bx = MASTER_POS.x - 34, by = MASTER_POS.y - 10;
    const box = this.add.graphics().setDepth(by);
    box.fillStyle(0x5a3a1c).fillRect(bx - 11, by - 14, 22, 14).fillStyle(0x8a5a2a).fillRect(bx - 11, by - 16, 22, 4).fillStyle(0xe0b040).fillRect(bx - 2, by - 10, 4, 4);
    this.boxPos = { x: bx, y: by - 16 };
    this.boxGlow = this.add.image(bx, by - 10, 'glow').setScale(0.9).setTint(0xffd070).setAlpha(0).setBlendMode('ADD').setDepth(by + 1);

    this.dust = this.add.particles(0, 0, 'px', {
      speed: { min: 20, max: 90 }, lifespan: 500, scale: { start: 2, end: 0 }, tint: [0x8a7a6a, 0x5a4a3a, 0xc8b8a0],
      alpha: { start: 0.9, end: 0 }, emitting: false,
    }).setDepth(900);
    this.blood = this.add.particles(0, 0, 'px', {
      speed: { min: 40, max: 120 }, angle: { min: 200, max: 340 }, gravityY: 300, lifespan: 600, scale: { start: 1.6, end: 0.6 },
      tint: 0x8a1010, emitting: false,
    }).setDepth(900);
  }

  buildHero() {
    this.hero = this.physics.add.sprite(START.x, START.y, this.heroId, 0).setOrigin(0.5, originY(this.heroId));
    // хитбокс — только ноги
    const f = this.hero.frame;
    this.hero.body.setSize(22, 10).setOffset(f.width / 2 - 11, f.height * originY(this.heroId) - 9);
    this.hero.play(`${this.heroId}_idle`);
    this.physics.world.setBounds(FLOOR.x, FLOOR.y, FLOOR.w, FLOOR.h);
    this.hero.setCollideWorldBounds(true);
    this.physics.add.collider(this.hero, this.obstacles);
    this.carry = null;                      // что несёт: { kind: 'trash' | 'bucket' | 'full' }
    this.carryImg = this.add.image(0, 0, 'c_bag').setVisible(false).setScale(2);
    this.ring = this.add.graphics().setDepth(1000);
    this.hintT = txt(this, 0, 0, '', 7, '#ffe08a', { origin: 0.5, strokeThickness: 3 }).setDepth(1600).setVisible(false);
  }

  // ---------- МУЗЫКА ----------
  async loadCustom(fresh = false) {
    const blob = await loadTrack('m_cellar');
    if (!blob) { this.updateMusicLabel(); return; }
    const key = 'custom_m_cellar';
    const use = () => {
      this.songKey = key; this.custom = true;
      this.updateMusicLabel();
      if (fresh) this.flashNote('Играет твоя музыка');
    };
    if (!fresh && this.cache.audio.exists(key)) return use();
    decodeInto(this.game, key, blob, (ok) => { if (!this.scene.isActive()) return; if (ok) use(); else this.flashNote('Не получилось прочитать файл'); });
  }

  useBuiltin() { this.songKey = 'm_cellar'; this.custom = false; this.updateMusicLabel(); }

  updateMusicLabel() {
    if (this.rulesMusic?.active) this.rulesMusic.setText(`Сейчас играет: ${this.custom ? 'твоя музыка' : 'встроенная мелодия шкатулки'}`);
  }

  flashNote(t) {
    const n = txt(this, this.scale.width / 2, this.scale.height - 30, t, 8, '#6ff0e0', { origin: 0.5, strokeThickness: 2 }).setScrollFactor(0).setDepth(2100);
    this.tweens.add({ targets: n, alpha: 0, delay: 2000, duration: 600, onComplete: () => n.destroy() });
  }

  // ---------- ПРАВИЛА ----------
  showRules() {
    const SW = this.scale.width;
    this.state = 'rules';
    const z = 2050, o = [];
    const add = (obj) => { o.push(obj.setScrollFactor(0).setDepth(z + 1)); return obj; };
    o.push(this.add.rectangle(SW / 2, 124, 400, 170, 0x07040c, 0.94).setStrokeStyle(1, 0xe0b040).setScrollFactor(0).setDepth(z));
    add(txt(this, SW / 2, 54, 'ПОДВАЛ МАСТЕРА', 12, '#e0b040', { origin: 0.5, bold: true }));
    add(txt(this, SW / 2, 72, `Продержись ${ROUND_S} секунд: убирай, что орёт Гурьян.\nЕсли «Срач» дойдёт до 100% — выгонят.`, 8, '#e8dccc', { origin: [0.5, 0], align: 'center', wrap: 380 }));
    [['Грязь', 'встань рядом и держи E'], ['Течь', 'встань у бочки и держи E — заткнуть'], ['Крыса', 'ударь метлой: Пробел или клик']].forEach(([a, b], i) => {
      add(txt(this, SW / 2 - 150, 104 + i * 13, a, 9, '#6ff0e0', { bold: true }));
      add(txt(this, SW / 2 - 90, 104 + i * 13, b, 9, '#c8bcd0'));
    });
    add(txt(this, SW / 2, 150, 'Ходить — WASD или стрелки', 8, '#c8bcd0', { origin: 0.5 }));
    this.rulesMusic = add(txt(this, SW / 2, 164, '', 8, '#ffe08a', { origin: 0.5 }));
    add(txt(this, SW / 2, 177, 'L — своя музыка · Delete — встроенная', 7, '#8a7e98', { origin: 0.5 }));
    add(txt(this, SW / 2, 196, 'Пробел или клик — начать', 9, '#ffe08a', { origin: 0.5, bold: true }));
    this.rules = o;
    this.updateMusicLabel();
  }

  // ---------- РАУНД ----------
  startRound() {
    this.rules?.forEach((r) => r.destroy()); this.rules = null;
    this.state = 'play';
    this.t0 = this.time.now;
    this.chaos = 0; this.chaosSum = 0; this.chaosN = 0;
    this.stats = { dirt: 0, trash: 0, rat: 0, leak: 0, full: 0 };
    this.clearTasks();
    this.nextSpawn = this.time.now + 2500;
    this.nextOrder = 0;
    this.song?.destroy();
    this.song = this.sound.add(this.songKey, { volume: 0.5, loop: true });
    this.song.play();
    this.boxGlow.setAlpha(0.6);
    this.noteFx = this.time.addEvent({ delay: 520, loop: true, callback: () => {
      const n = txt(this, this.boxPos.x + Phaser.Math.Between(-4, 4), this.boxPos.y, Phaser.Utils.Array.GetRandom(['♪', '♫']), 8, '#ffe08a', { origin: 0.5 }).setDepth(this.boxPos.y + 2);
      this.tweens.add({ targets: n, y: n.y - 34, x: n.x + Phaser.Math.Between(-12, 12), alpha: 0, duration: 1400, onComplete: () => n.destroy() });
    } });
    // пара бед сразу, чтобы не скучать
    this.spawnTask('dirt'); this.spawnTask('dirt'); this.spawnTask('rat');
  }

  clearTasks() {
    [...this.tasks].forEach((t) => this.removeTask(t));
    this.dropCarry();
    this.standBuckets.forEach((b) => b.setVisible(true));
  }

  elapsed() { return (this.time.now - this.t0) / 1000; }

  // Новая беда: чем дальше, тем чаще и разнообразнее
  spawnTask(kind) {
    const e = this.elapsed();
    if (!kind) {
      const pool = ['dirt', 'dirt', 'rat'];   // три беды: грязь, крысы, течь
      if (e > 8) pool.push('leak');
      if (e > 25) pool.push('rat', 'leak');
      kind = Phaser.Utils.Array.GetRandom(pool);
    }
    const free = (x, y) => !this.tasks.some((t) => Math.hypot(t.x - x, t.y - y) < 44)
      && Math.hypot(HATCH.x - x, HATCH.y - y) > 50 && Math.hypot(SACKS.x - x, SACKS.y - y) > 50 && Math.hypot(MASTER_POS.x - x, MASTER_POS.y - y) > 40;
    let t;
    if (kind === 'dirt') {
      let x, y, n = 0;
      do { x = Phaser.Math.Between(50, W - 50); y = Phaser.Math.Between(118, H - 22); n++; } while (!free(x, y) && n < 30);
      const img = this.add.image(x, y, Math.random() < 0.6 ? 'c_dirt' : 'c_mold').setScale(3.2).setDepth(-1);
      t = { kind, x, y, img, progress: 0 };
    } else if (kind === 'rat') {
      if (this.tasks.filter((tt) => tt.kind === 'rat').length >= 3) return this.spawnTask('dirt');
      const h = Phaser.Utils.Array.GetRandom(HOLES);
      const img = this.add.sprite(h.x, h.y, 'wolf').setOrigin(0.5, 0.95).setScale(0.6).setTint(0xb0a498).play('wolf_walk').setDepth(h.y);
      t = { kind, x: h.x, y: h.y, img, speed: Phaser.Math.Between(30, 40) + e * 0.25, eating: false, seed: Math.random() * 10 };
      this.sfx('s_yelp', { volume: 0.25, rate: 2.4 });
    } else if (kind === 'leak') {
      const b = Phaser.Utils.Array.GetRandom(this.barrels.filter((bb) => !this.tasks.some((tt) => tt.barrel === bb)));
      if (!b || this.tasks.filter((tt) => tt.kind === 'leak' && !tt.bucket).length >= 2) return this.spawnTask('dirt');
      const puddle = this.add.image(b.x, b.y + 18, 'c_puddle').setScale(0.6).setDepth(-2);
      const drip = this.add.particles(b.x + 8, b.y - 14, 'px', { speedY: { min: 30, max: 50 }, gravityY: 200, lifespan: 220, scale: 1.4, tint: 0x6a9ac8, frequency: 110 }).setDepth(b.y + 1);
      t = { kind, x: b.x, y: b.y + 20, barrel: b, puddle, drip, bucket: null, fill: 0, progress: 0, nextMud: this.time.now + 9000 };
    } else return;
    t.mark = txt(this, t.x, t.y - 30, '!', 12, '#ff6a5a', { origin: 0.5, bold: true, strokeThickness: 3 }).setDepth(1500);
    this.tweens.add({ targets: t.mark, y: t.mark.y - 5, duration: 300, yoyo: true, repeat: -1 });
    this.tasks.push(t);
    this.order(kind);
  }

  order(kind, force = false) {
    if (!force && this.time.now < this.nextOrder) return;
    this.nextOrder = this.time.now + 2400;
    this.masterSay(Phaser.Utils.Array.GetRandom(ORDERS[kind]));
  }

  removeTask(t) {
    [t.img, t.mark, t.puddle, t.drip, t.bucket].forEach((o) => o?.destroy());
    this.tasks = this.tasks.filter((x) => x !== t);
  }

  update(time, delta) {
    const h = this.hero;
    if (this.state !== 'play') {
      h.setVelocity(0);
      if (this.state === 'rules' || this.state === 'result' || this.state === 'intro') h.play(`${this.heroId}_idle`, true);
      return;
    }
    const dt = Math.min(delta, 50) / 1000;
    // движение
    const k = this.keys;
    let vx = 0, vy = 0;
    if (k.left.isDown || k.left2.isDown) vx -= 1;
    if (k.right.isDown || k.right2.isDown) vx += 1;
    if (k.up.isDown || k.up2.isDown) vy -= 1;
    if (k.down.isDown || k.down2.isDown) vy += 1;
    const sweeping = k.use.isDown ? this.sweepTarget() : null;
    const sp = sweeping ? 0 : (this.carry ? 115 : 140);
    const l = Math.hypot(vx, vy) || 1;
    h.setVelocity((vx / l) * sp, (vy / l) * sp);
    if (vx && !sweeping) h.setFlipX(vx < 0);
    if (time > (h.lock || 0)) h.play(`${this.heroId}_${(vx || vy) && !sweeping ? 'walk' : 'idle'}`, true);
    h.setDepth(h.y);
    if (this.carry) this.carryImg.setPosition(h.x + (h.flipX ? -14 : 14), h.y - 40).setDepth(h.y + 1);

    // подметание: держи E у грязи
    if (sweeping) {
      const t = sweeping;
      t.progress += dt / (t.kind === 'leak' ? 1.4 : 1.0);   // заткнуть бочку дольше, чем подмести
      if (time > (this.nextSweepFx || 0)) {
        this.nextSweepFx = time + 200;
        if (t.kind === 'leak') this.sfx('s_chop', { volume: 0.35, rate: 1.6, vary: 0.2 });
        else { this.sfx('s_sweep', { volume: 0.5, vary: 0.3 }); this.dust.explode(6, t.x, t.y); }
        h.setFlipX(t.x < h.x);
        h.play({ key: `${this.heroId}_attack`, frameRate: 40 }); h.lock = time + 200;
      }
      if (t.kind === 'leak') { if (t.progress >= 1) this.donePlug(t); }
      else {
        t.img.setScale(3.2 * (1 - t.progress * 0.7));
        if (t.progress >= 1) this.doneDirt(t);
      }
    }

    // беды тикают
    let rate = 0;
    for (const t of [...this.tasks]) {
      if (t.kind === 'dirt') rate += MESS.dirt;
      else if (t.kind === 'trash') rate += MESS.trash;
      else if (t.kind === 'rat') rate += this.updateRat(t, dt);
      else if (t.kind === 'leak') rate += this.updateLeak(t, dt);
      else if (t.kind === 'full') rate += MESS.full;
    }
    this.chaos = Phaser.Math.Clamp(this.chaos + (rate - 0.9) * dt * 2.3, 0, 100);   // срач копится быстро
    this.chaosSum += this.chaos * dt; this.chaosN += dt;

    // новые беды: в начале раз в ~4,5 с, к концу — раз в ~2 с
    const e = this.elapsed();
    if (time > this.nextSpawn) {
      this.nextSpawn = time + Phaser.Math.Linear(3200, 1500, Math.min(1, e / ROUND_S)) * Phaser.Math.FloatBetween(0.8, 1.2);
      if (this.tasks.length < 10) this.spawnTask();
    }
    this.drawHints();
    this.updateHud();
    if (this.chaos >= 100) this.endRound(false);
    else if (e >= ROUND_S) this.endRound(true);
  }

  sweepTarget() {
    if (this.carry) return null;
    const h = this.hero;
    let best = null, bd = 40;
    this.tasks.forEach((t) => { if (t.kind !== 'dirt' && t.kind !== 'leak') return; const d = Math.hypot(t.x - h.x, t.y - h.y); if (d < bd) { bd = d; best = t; } });
    return best;
  }

  doneDirt(t) {
    this.stats.dirt++;
    const { x, y } = t;
    this.removeTask(t);
    this.sfx('s_click', { volume: 0.4 });
    this.chaos = Math.max(0, this.chaos - 3);
    this.dust.explode(12, x, y);
  }

  donePlug(t) {
    this.stats.leak++;
    const { puddle } = t;
    t.puddle = null;
    this.removeTask(t);
    this.sfx('s_metal', { volume: 0.5, rate: 0.8 });
    this.chaos = Math.max(0, this.chaos - 4);
    // лужа подсыхает сама
    this.tweens.add({ targets: puddle, alpha: 0, duration: 2500, onComplete: () => puddle.destroy() });
    if (Math.random() < 0.3) this.masterSay(Phaser.Utils.Array.GetRandom(ORDERS.good));
  }

  updateRat(t, dt) {
    const to = { x: SACKS.x - 34, y: SACKS.y };
    const d = Math.hypot(to.x - t.x, to.y - t.y);
    if (d > 4) {
      // бежит к мешкам, петляя
      const wob = Math.sin(this.time.now / 240 + t.seed) * 0.7;
      const a = Math.atan2(to.y - t.y, to.x - t.x) + (d > 30 ? wob : 0);
      t.x += Math.cos(a) * t.speed * dt; t.y += Math.sin(a) * t.speed * dt;
      t.x = Phaser.Math.Clamp(t.x, FLOOR.x, FLOOR.x + FLOOR.w); t.y = Phaser.Math.Clamp(t.y, FLOOR.y, FLOOR.y + FLOOR.h);
      t.img.setFlipX(Math.cos(a) < 0);
    } else if (!t.eating) {
      t.eating = true;
      t.img.anims.stop();
      t.img.setFlipX(false);
      this.order('rat', true);
    }
    if (t.eating && Math.random() < dt * 3) this.dust.explode(2, t.x + 10, t.y - 4);
    t.img.setPosition(t.x, t.y).setDepth(t.y);
    t.mark.setPosition(t.x, t.y - 30);
    return t.eating ? MESS.ratEat : MESS.rat;
  }

  updateLeak(t, dt) {
    if (t.bucket) {
      t.fill += dt / 4;                     // ведро наполняется
      if (t.fill >= 1) {
        // полное ведро — теперь его в люк, а бочку заткнули
        const { x, y } = t;
        this.stats.leak++;
        this.removeTask(t);
        const img = this.add.image(x + 8, y + 6, 'c_bucket_full').setOrigin(0.5, 1).setScale(1.4).setDepth(y);
        this.tasks.push({ kind: 'full', x: x + 8, y, img });
        this.order('full', true);
      }
      return 0.2;
    }
    t.puddle.setScale(Math.min(3.2, t.puddle.scale + dt * 0.12));
    // забытая течь разливается: раз в 9 с рядом появляется новая грязь
    if (this.time.now > t.nextMud) {
      t.nextMud = this.time.now + 9000;
      if (this.tasks.length < 9) {
        const x = Phaser.Math.Clamp(t.x + Phaser.Math.Between(-40, 40), 50, W - 50), y = t.y + Phaser.Math.Between(26, 50);
        const img = this.add.image(x, y, 'c_mold').setScale(3.2).setDepth(-1);
        const nt = { kind: 'dirt', x, y, img, progress: 0 };
        nt.mark = txt(this, x, y - 30, '!', 12, '#ff6a5a', { origin: 0.5, bold: true, strokeThickness: 3 }).setDepth(1500);
        this.tasks.push(nt);
        this.sfx('s_splash', { volume: 0.3 });
      }
    }
    return MESS.leak;
  }

  near(x, y, r = 40) { return Math.hypot(x - this.hero.x, y - this.hero.y) < r; }

  // E: взять / подставить / выбросить
  use() {
    const c = this.carry;
    if (c) {
      if ((c.kind === 'trash' || c.kind === 'full') && this.near(HATCH.x, HATCH.y, 50)) {
        this.stats[c.kind]++;
        this.sfx('s_splash', { volume: 0.5 });
        this.dust.explode(10, HATCH.x, HATCH.y);
        this.chaos = Math.max(0, this.chaos - 4);
        if (c.kind === 'full') this.standBuckets.find((b) => !b.visible)?.setVisible(true);   // пустое ведро — обратно на стойку
        this.dropCarry();
        if (Math.random() < 0.3) this.masterSay(Phaser.Utils.Array.GetRandom(ORDERS.good));
        return;
      }
      if (c.kind === 'bucket') {
        const leak = this.leakNear();
        if (leak) {
          leak.bucket = this.add.image(leak.barrel.x + 8, leak.barrel.y + 26, 'c_bucket').setOrigin(0.5, 1).setScale(1.4).setDepth(leak.barrel.y + 26);
          leak.mark?.setVisible(false);
          this.sfx('s_metal', { volume: 0.4 });
          this.dropCarry();
          return;
        }
        if (this.near(STAND.x, STAND.y, 50)) { this.standBuckets.find((b) => !b.visible)?.setVisible(true); this.dropCarry(); return; }
      }
      this.flashNote(c.kind === 'bucket' ? 'Ведро — под капающую бочку или обратно на стойку' : 'Это — в ЛЮК, внизу посередине');
      return;
    }
    // руки пустые: подобрать
    const item = this.itemNear();
    if (item) { this.takeCarry(item.kind); this.removeTask(item); return; }
    if (this.near(STAND.x, STAND.y, 50)) {
      const b = this.standBuckets.find((bb) => bb.visible);
      if (b) { b.setVisible(false); this.takeCarry('bucket'); } else this.flashNote('Вёдра кончились — вылей полные в люк');
    }
  }

  itemNear() { return this.tasks.find((t) => (t.kind === 'trash' || t.kind === 'full') && this.near(t.x, t.y, 36)); }
  leakNear() { return this.tasks.find((t) => t.kind === 'leak' && !t.bucket && this.near(t.x, t.y, 44)); }

  takeCarry(kind) {
    this.carry = { kind };
    this.carryImg.setTexture(CARRY_TEX[kind]).setVisible(true);
    this.sfx('s_click', { volume: 0.5 });
  }

  dropCarry() { this.carry = null; this.carryImg?.setVisible(false); }

  // Пробел / J / клик — метлой: крысы в радиусе удара дохнут
  swing() {
    const h = this.hero;
    if (this.time.now < (this.nextSwing || 0)) return;
    this.nextSwing = this.time.now + 320;
    h.play({ key: `${this.heroId}_attack`, frameRate: 30 }); h.lock = this.time.now + 320;
    this.sfx('s_swing', { volume: 0.5, vary: 0.3 });
    const dir = h.flipX ? -1 : 1;
    this.tasks.filter((t) => t.kind === 'rat').forEach((t) => {
      const dx = t.x - h.x, dy = t.y - h.y;
      if (Math.hypot(dx, dy * 1.4) < 60 && dx * dir > -16) {
        this.stats.rat++;
        this.blood.explode(12, t.x, t.y - 6);
        this.sfx('s_yelp', { volume: 0.5, rate: 2.6 });
        this.sfx('s_hit', { volume: 0.5 });
        this.chaos = Math.max(0, this.chaos - 4);
        this.add.ellipse(t.x, t.y, 12, 5, 0x5a0a0a, 0.7).setDepth(-4);
        this.removeTask(t);
      }
    });
  }

  // подсказка над тем, с чем можно что-то сделать прямо сейчас
  drawHints() {
    const g = this.ring, c = this.carry;
    g.clear();
    let hint = null, at = null;
    const dirt = this.sweepTarget();
    if (dirt) {
      hint = dirt.kind === 'leak' ? 'держи E — заткнуть' : 'держи E — мести'; at = dirt;
      g.lineStyle(2, 0x6ff0e0).beginPath().arc(dirt.x, dirt.y, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, dirt.progress)).strokePath();
    } else if (c && c.kind !== 'bucket' && this.near(HATCH.x, HATCH.y, 50)) { hint = 'E — в люк'; at = HATCH; }
    else if (c?.kind === 'bucket') {
      const l = this.leakNear();
      if (l) { hint = 'E — подставить ведро'; at = l; } else if (this.near(STAND.x, STAND.y, 50)) { hint = 'E — вернуть ведро'; at = STAND; }
    } else if (!c) {
      const it = this.itemNear();
      if (it) { hint = 'E — взять'; at = it; } else if (this.near(STAND.x, STAND.y, 50)) { hint = 'E — взять ведро'; at = STAND; }
    }
    // ведро под течью: полоска наполнения
    this.tasks.forEach((t) => {
      if (t.kind === 'leak' && t.bucket) {
        g.fillStyle(0x1a2030).fillRect(t.barrel.x - 4, t.barrel.y + 30, 24, 3).fillStyle(0x6ab0e0).fillRect(t.barrel.x - 4, t.barrel.y + 30, 24 * t.fill, 3);
      }
    });
    this.hintT.setVisible(!!hint);
    if (hint) this.hintT.setText(hint).setPosition(at.x, at.y - 22);
  }

  // ---------- ТАБЛО ----------
  buildHud() {
    const SW = this.scale.width, z = 2000;
    this.hud = [
      this.add.rectangle(8, 8, 132, 26, 0x07040c, 0.7).setOrigin(0),
      txt(this, 12, 9, 'Срач', 7, '#ffb0a0'),
      this.add.rectangle(12, 24, 124, 6, 0x1a2030).setOrigin(0),
    ];
    this.chaosBar = this.add.rectangle(12, 24, 0, 6, 0x8ad040).setOrigin(0);
    this.timerT = txt(this, SW - 10, 9, '', 9, '#ffe08a', { origin: [1, 0], bold: true });
    this.carryT = txt(this, SW - 10, 25, '', 7, '#c8bcd0', { origin: [1, 0] });
    [...this.hud, this.chaosBar, this.timerT, this.carryT].forEach((o, i) => o.setScrollFactor(0).setDepth(z + (i > 1 ? 2 : 1)).setVisible(false));
  }

  showHud(on) { [...this.hud, this.chaosBar, this.timerT, this.carryT].forEach((o) => o.setVisible(on)); }

  updateHud() {
    if (!this.timerT.visible) this.showHud(true);
    const c = this.chaos / 100;
    this.chaosBar.width = 124 * c;
    this.chaosBar.fillColor = c > 0.75 ? 0xff4a3a : c > 0.45 ? 0xffb040 : 0x8ad040;
    this.timerT.setText(`${Math.max(0, Math.ceil(ROUND_S - this.elapsed()))} с`);
    this.carryT.setText(this.carry ? `В руках: ${CARRY_NAME[this.carry.kind]}` : '');
    if (c > 0.75 && this.time.now > (this.nextBad || 0)) { this.nextBad = this.time.now + 5000; this.masterSay(Phaser.Utils.Array.GetRandom(ORDERS.bad)); }
  }

  masterSay(str) {
    this.masterText?.destroy();
    const t = this.masterText = txt(this, this.master.x, this.master.y - 104, str, 7, '#ffd8a0', { origin: 0.5, strokeThickness: 3, wrap: 160, align: 'center' }).setDepth(1700);
    this.master.setFlipX(this.hero.x < this.master.x);
    this.tweens.add({ targets: t, alpha: 0, delay: 1800, duration: 400, onComplete: () => t.destroy() });
  }

  pct() { return this.chaosN ? Math.round(100 - this.chaosSum / this.chaosN) : 0; }

  endRound(survived) {
    this.state = 'over';
    this.survived = survived;
    this.hero.setVelocity(0);
    this.hero.play(`${this.heroId}_idle`);
    this.noteFx?.remove();
    this.boxGlow.setAlpha(0);
    this.hintT.setVisible(false); this.ring.clear();
    this.showHud(false);
    if (this.song?.isPlaying) { const s = this.song; this.tweens.add({ targets: s, volume: 0, duration: 900, onComplete: () => s.stop() }); }
    if (!survived) {
      this.cameras.main.shake(300, 0.01);
      this.masterSay('ВСЁ! Хватит! Пошли вон из моего подвала!');
    } else this.masterSay('Стоп! Хорош. Дай гляну...');
    this.tasks.forEach((t) => t.mark?.setVisible(false));
    if (this.first && !this.barrelDone) { this.barrelDone = true; this.time.delayedCall(1400, () => this.barrelScene()); }
    else this.time.delayedCall(1400, () => this.showResult());
  }

  // Метла задевает бочку «Покоя» — а в ней Гниль
  barrelScene() {
    const h = this.hero, B = ROT_BARREL;
    h.body.enable = false;
    h.setFlipX(h.x > B.x - 44);
    this.tweens.add({ targets: h, x: B.x - 44, y: B.y + 34, duration: 1000, onStart: () => h.play(`${this.heroId}_walk`), onUpdate: () => h.setDepth(h.y), onComplete: () => {
      h.setFlipX(false);
      h.play({ key: `${this.heroId}_attack`, frameRate: 20 });
      this.time.delayedCall(260, () => {
        this.sfx('s_barrel', { volume: 0.9 });
        this.cameras.main.shake(300, 0.012);
        this.rotBarrel.setVisible(false); this.stamp.setVisible(false);
        this.add.particles(B.x, B.y - 24, 'px', {
          speed: { min: 60, max: 180 }, angle: { min: 200, max: 340 }, gravityY: 400, lifespan: 900,
          scale: { start: 2.4, end: 1.2 }, tint: [0x6a4a2a, 0x4a3018, 0x8a6a3a], emitting: false,
        }).setDepth(900).explode(30);
        this.spillRot();
        h.play(`${this.heroId}_idle`);
        this.time.delayedCall(1200, () => playLines(this.dialogue, this.heroId, CELLAR.barrel, () => { h.body.enable = true; this.showResult(); }));
      });
    } });
  }

  // Лужа Гнили: растёт, светится, в ней что-то шевелится
  spillRot() {
    const B = { x: ROT_BARREL.x, y: ROT_BARREL.y + 16 };
    const pool = this.add.graphics().setDepth(B.y - 4);
    const glow = this.add.image(B.x, B.y, 'glow').setScale(0.5).setTint(0x6aff4a).setAlpha(0).setBlendMode('ADD').setDepth(B.y - 3);
    this.tweens.add({ targets: glow, scale: 3, alpha: 0.5, duration: 1500 });
    this.tweens.addCounter({ from: 0, to: 1, duration: 1500, ease: 'Quad.out', onUpdate: (tw) => {
      const k = tw.getValue();
      pool.clear().fillStyle(0x1a4a14, 0.95).fillEllipse(B.x, B.y, 30 + 80 * k, 10 + 22 * k)
        .fillStyle(0x4ab038, 0.9).fillEllipse(B.x - 4, B.y - 2, 20 + 62 * k, 6 + 14 * k)
        .fillStyle(0xaaff7a, 0.7).fillEllipse(B.x - 10, B.y - 4, 8 + 14 * k, 2 + 3 * k);
    } });
    const worms = this.add.graphics().setDepth(B.y - 2);
    this.time.addEvent({ delay: 40, loop: true, callback: () => {
      const t = this.time.now / 1000;
      worms.clear().lineStyle(2, 0x8aff5a, 0.9);
      for (let i = 0; i < 4; i++) {
        const x0 = B.x - 30 + i * 18, y0 = B.y + 2;
        worms.beginPath(); worms.moveTo(x0, y0);
        for (let s = 1; s <= 6; s++) worms.lineTo(x0 + Math.sin(t * 4 + i + s) * 3 * s / 3, y0 - s * 4 * Math.min(1, t % 3 + 0.4));
        worms.strokePath();
      }
    } });
    this.add.particles(B.x, B.y, 'px', {
      x: { min: -36, max: 36 }, speedY: { min: -20, max: -6 }, lifespan: 1200, scale: { start: 1.4, end: 0.3 },
      alpha: { start: 0.9, end: 0 }, tint: [0x9aff6a, 0x3aa040], blendMode: 'ADD', frequency: 70,
    }).setDepth(B.y - 1);
  }

  showResult() {
    const SW = this.scale.width, s = this.stats, pct = this.pct();
    this.state = 'result';
    const grade = this.survived ? CELLAR.grades.find(([min]) => pct >= min)[1] : 'Выгнал бы к чертям, да кто ж ещё за такие деньги полезет. Держите медяк.';
    const z = 2050;
    const add = (o) => o.setScrollFactor(0).setDepth(z + 1);
    this.resultObjs = [
      this.add.rectangle(SW / 2, 120, 380, 140, 0x07040c, 0.94).setStrokeStyle(1, 0xe0b040).setScrollFactor(0).setDepth(z),
      add(txt(this, SW / 2, 62, this.survived ? `Порядок в подвале: ${pct}%` : 'Выгнали! Срач победил', 12, '#e0b040', { origin: 0.5, bold: true })),
      add(txt(this, SW / 2, 84, `Выметено: ${s.dirt} · течей заткнуто: ${s.leak} · крыс: ${s.rat}`, 8, '#e8dccc', { origin: 0.5 })),
      add(txt(this, SW / 2, 110, `${MASTER}: «${grade}»`, 8, '#ffd8a0', { origin: 0.5, wrap: 350, align: 'center' })),
      add(txt(this, SW / 2, 154, 'R — ещё раз · L — своя музыка · Пробел — выйти в город', 8, '#ffe08a', { origin: 0.5 })),
    ];
  }

  // Ещё раз: убрать итоги и беды, снова правила
  again() {
    this.resultObjs?.forEach((o) => o.destroy()); this.resultObjs = null;
    this.clearTasks();
    this.hero.setPosition(START.x, START.y).setFlipX(false);
    this.showRules();
  }

  exit() {
    this.state = 'leaving';
    const pct = this.survived ? this.pct() : 5, first = this.first;
    this.cameras.main.fadeOut(500);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.stop();
      this.scene.resume('City', { from: 'cellar', pct, first });
    });
  }
}
