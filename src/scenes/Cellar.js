import Phaser from 'phaser';
import { txt, Dialogue } from '../systems/ui.js';
import { audio } from '../systems/audio.js';
import { loadTrack, saveTrack, clearTrack, pickAudioFile, decodeInto } from '../systems/customMusic.js';
import { builtinChart, onsetChart } from '../systems/rhythm.js';
import { playLines } from '../systems/script.js';
import { originY } from '../data/spriteFrames.js';
import { CELLAR, MASTER } from '../data/texts.js';

// Глава V: подвал мастера Гурьяна. Уборка под музыку.
// Грязь ползёт к герою слева и справа, паутина спускается сверху. Бей метлой в такт:
// ← / A, → / D, ↑ / W. В первый раз в конце метла задевает бочку «Покоя» — а там Гниль.
// L — своя музыка (mp3 с компьютера, хранится только в браузере), Delete — встроенная.

const TRAVEL = 1.35;                     // сколько секунд нота едет до метлы
const WIN = { perfect: 0.07, good: 0.13, ok: 0.2 };
const HERO = { x: 240, y: 238 };
const TARGET = { L: { x: 176, y: 224 }, R: { x: 304, y: 224 }, U: { x: 240, y: 104 } };
const SPAWN = { L: { x: -16, y: 224 }, R: { x: 496, y: 224 }, U: { x: 240, y: -14 } };
const BARREL = { x: 398, y: 196 };
const QUIPS = {
  miss: ['Мимо, мать твою!', 'Ритм, ритм!', 'Ты метёшь или дирижируешь?', 'Там! Вон там грязь!'],
  combo: ['Во! Пошло дело!', 'Вот это я понимаю — уборка!', 'Да ты прирождённый дворник!'],
};

export class CellarScene extends Phaser.Scene {
  constructor() { super('Cellar'); }

  init(data) {
    this.heroId = data.hero;
    this.first = !!data.first;            // первый раз: в конце — бочка с Гнилью
    this.barrelDone = false;
    this.state = 'intro';
    this.songKey = 'm_cellar';
    this.custom = false;
    this.res = { perfect: 0, good: 0, ok: 0, miss: 0, combo: 0, best: 0, points: 0 };
  }

  create() {
    this.sfx = (k, o) => audio(this.game).sfx(k, o);
    audio(this.game).music(null, this, 600);   // городская музыка стихает: сейчас заиграет шкатулка
    this.buildRoom();
    this.makeTextures();
    this.dialogue = new Dialogue(this);
    this.chart = builtinChart();
    this.loadCustom();
    window.cellarScene = this;   // для автотестов

    // Клавиши. Окно выбора файла браузер открывает только прямо в обработчике нажатия — слушаем окно напрямую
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

    this.input.keyboard.on('keydown', (e) => {
      if (e.repeat) return;
      if (this.dialogue.active) { if (e.code === 'Space' || e.code === 'Enter') this.dialogue.next(); return; }
      if (this.state === 'rules' && (e.code === 'Space' || e.code === 'Enter')) return this.startSong();
      if (this.state === 'result' && (e.code === 'Space' || e.code === 'Enter')) return this.exit();
      if (this.state === 'result' && e.code === 'KeyR') return this.again();
      const lane = { ArrowLeft: 'L', KeyA: 'L', ArrowRight: 'R', KeyD: 'R', ArrowUp: 'U', KeyW: 'U' }[e.code];
      if (lane && this.state === 'play') this.press(lane);
    });
    this.input.keyboard.on('keyup', (e) => {
      const lane = { ArrowLeft: 'L', KeyA: 'L', ArrowRight: 'R', KeyD: 'R', ArrowUp: 'U', KeyW: 'U' }[e.code];
      if (lane && this.state === 'play') this.release(lane);
    });
    this.input.on('pointerdown', () => {
      if (this.dialogue.active) this.dialogue.next();
      else if (this.state === 'rules') this.startSong();
    });

    this.cameras.main.fadeIn(700);
    this.time.delayedCall(700, () => {
      if (this.first) playLines(this.dialogue, this.heroId, CELLAR.inside, () => this.showRules());
      else this.showRules();
    });
  }

  // ---------- ПОДВАЛ ----------
  buildRoom() {
    const W = this.scale.width, H = this.scale.height;
    const g = this.add.graphics();
    // каменная кладка: ряды неровных блоков
    g.fillStyle(0x16111a).fillRect(0, 0, W, H);
    const rnd = new Phaser.Math.RandomDataGenerator(['cellar']);
    for (let row = 0, y = 0; y < 200; row++, y += 14) {
      for (let x = -rnd.between(0, 20); x < W; ) {
        const w = rnd.between(22, 38), c = rnd.between(0, 3);
        g.fillStyle([0x2a2230, 0x30283a, 0x262030, 0x2e2434][c]).fillRect(x + 1, y + 1, w - 2, 12);
        g.fillStyle(0x3a3046, 0.6).fillRect(x + 1, y + 1, w - 2, 2);
        x += w;
      }
    }
    // своды арок
    [[120, 0x0d0a10], [360, 0x0d0a10]].forEach(([cx, col]) => {
      g.fillStyle(0x3e3448).fillEllipse(cx, 70, 162, 132).fillRect(cx - 81, 70, 162, 126);   // каменный обод арки
      g.fillStyle(col, 0.92).fillEllipse(cx, 72, 146, 118).fillRect(cx - 73, 72, 146, 124);
    });
    // пол: плиты
    g.fillStyle(0x1e1820).fillRect(0, 196, W, H - 196);
    for (let y = 198; y < H; y += 12) {
      for (let x = (y / 12) % 2 ? -14 : 0; x < W; x += 28) g.fillStyle(rnd.frac() < 0.5 ? 0x2a2228 : 0x262026).fillRect(x + 1, y + 1, 26, 10);
    }
    g.fillStyle(0x07040c, 0.6).fillRect(0, 194, W, 4);
    // грязь, которая копится от промахов
    this.mess = this.add.graphics().setDepth(5);

    // бочки и ящики вдоль стен
    [[34, 200, 1.5], [70, 204, 1.3], [440, 202, 1.5], [460, 210, 1.2]].forEach(([x, y, s]) => this.add.image(x, y, 'barrel').setOrigin(0.5, 1).setScale(s).setDepth(y));
    [[150, 204], [330, 206]].forEach(([x, y]) => this.add.image(x, y, 'crate').setOrigin(0.5, 1).setScale(1.3).setDepth(y));
    // та самая бочка с клеймом «Покоя»
    this.barrel = this.add.image(BARREL.x, BARREL.y, 'barrel').setOrigin(0.5, 1).setScale(2.2).setDepth(BARREL.y);
    this.stamp = txt(this, BARREL.x, BARREL.y - 24, '«ПОКОЙ»', 6, '#f0d890', { origin: 0.5, bold: true, strokeThickness: 2, stroke: '#3a1a0a' }).setDepth(BARREL.y + 1).setAngle(-6);

    // факелы
    this.torchGlows = [[120, 70], [360, 70]].map(([x, y]) => {
      this.add.image(x, y, 'torch').setOrigin(0.5, 1).setDepth(10);
      const l = this.add.image(x, y - 14, 'glow').setScale(2.6).setTint(0xff9a40).setAlpha(0.45).setBlendMode('ADD').setDepth(11);
      this.tweens.add({ targets: l, alpha: 0.3, duration: 180, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      return l;
    });

    // мастер и его шкатулка-играйка
    this.master = this.add.sprite(78, 240, 'merchant', 0).setOrigin(0.5, originY('merchant')).setDepth(240).setTint(0xe0c8a8);
    this.master.play('merchant_idle');
    const box = this.add.graphics().setDepth(230);
    box.fillStyle(0x5a3a1c).fillRect(104, 216, 22, 14).fillStyle(0x8a5a2a).fillRect(104, 214, 22, 4);
    box.fillStyle(0xe0b040).fillRect(113, 220, 4, 4);
    this.boxGlow = this.add.image(115, 218, 'glow').setScale(0.9).setTint(0xffd070).setAlpha(0).setBlendMode('ADD').setDepth(231);

    // герой с метлой (метлу дорисовывать не стали — бьёт как оружием)
    this.hero = this.add.sprite(HERO.x, HERO.y, this.heroId, 0).setOrigin(0.5, originY(this.heroId)).setDepth(HERO.y);
    this.hero.play(`${this.heroId}_idle`);

    // мишени: куда приходит грязь
    this.rings = {};
    Object.entries(TARGET).forEach(([k, p]) => {
      this.rings[k] = this.add.circle(p.x, p.y, 13).setStrokeStyle(1.5, 0xe0b040, 0.7).setDepth(300);
      txt(this, p.x, p.y + (k === 'U' ? -22 : 20), { L: '← A', R: 'D →', U: '↑ W' }[k], 7, '#8a7e98', { origin: 0.5 }).setDepth(300);
    });
    this.add.rectangle(0, 0, W, H, 0x000000, 0).setOrigin(0);
    this.vig = this.add.graphics().setDepth(900);
    this.vig.fillStyle(0x000000, 0.35).fillRect(0, 0, W, 10).fillRect(0, H - 6, W, 6);

    // табло
    this.scoreT = txt(this, W - 10, 8, '', 8, '#ffe08a', { origin: [1, 0] }).setDepth(950);
    this.comboT = txt(this, W - 10, 22, '', 12, '#6ff0e0', { origin: [1, 0], pixel: true, strokeThickness: 3 }).setDepth(950);
    this.musicT = txt(this, 10, 8, '', 7, '#8a7e98').setDepth(950);
    this.dust = this.add.particles(0, 0, 'px', {
      speed: { min: 20, max: 90 }, lifespan: 500, scale: { start: 2, end: 0 }, tint: [0x8a7a6a, 0x5a4a3a, 0xc8b8a0],
      alpha: { start: 0.9, end: 0 }, emitting: false,
    }).setDepth(400);
  }

  makeTextures() {
    if (this.textures.exists('c_dirt')) return;
    const g = this.add.graphics();
    g.fillStyle(0x4a3424).fillEllipse(8, 7, 16, 10).fillStyle(0x6a4a30).fillEllipse(6, 5, 8, 5);
    g.fillStyle(0x2a1c12).fillRect(10, 7, 2, 2).fillRect(4, 8, 2, 1);
    g.generateTexture('c_dirt', 16, 12); g.clear();
    g.fillStyle(0x3a5a34).fillEllipse(8, 8, 16, 9).fillStyle(0x7aa060).fillCircle(5, 5, 3).fillCircle(10, 4, 3).fillCircle(12, 7, 2);
    g.fillStyle(0xb8d890).fillRect(5, 4, 1, 1).fillRect(10, 3, 1, 1);
    g.generateTexture('c_mold', 16, 13); g.clear();
    g.lineStyle(1, 0xd8d8e8, 0.8);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.lineBetween(11, 11, 11 + Math.cos(a) * 10, 11 + Math.sin(a) * 10); }
    [4, 7, 10].forEach((r) => g.strokeCircle(11, 11, r));
    g.fillStyle(0x0a0608).fillEllipse(11, 11, 6, 5).fillCircle(11, 8, 2);
    g.lineStyle(1, 0x0a0608, 1);
    [-1, 1].forEach((s) => [[3, -2], [4, 0], [4, 2], [3, 4]].forEach(([dx, dy]) => g.lineBetween(11, 11, 11 + s * dx, 11 + dy - 1)));
    g.generateTexture('c_web', 22, 22); g.clear();
    g.fillStyle(0x2a3a22, 0.95).fillEllipse(13, 6, 26, 11).fillStyle(0x5a7a3a, 0.9).fillEllipse(11, 5, 18, 7);
    g.fillStyle(0xb8d890, 0.8).fillEllipse(8, 4, 6, 2).fillRect(17, 6, 2, 1);
    g.generateTexture('c_puddle', 26, 12); g.clear();
    // паутина в углах и на стенах (без паука)
    g.lineStyle(1, 0xd8d8e8, 0.7);
    for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; g.lineBetween(0, 0, Math.cos(a) * 22, Math.sin(a) * 22); }
    [7, 13, 19].forEach((r) => { g.beginPath(); for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; const rr = r - (i % 2) * 2; if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.moveTo(rr, 0); } g.strokePath(); });
    g.generateTexture('c_cobweb', 24, 24); g.destroy();
  }

  // ---------- МУЗЫКА ----------
  async loadCustom(fresh = false) {
    const blob = await loadTrack('m_cellar');
    if (!blob) { this.updateMusicLabel(); return; }
    const key = 'custom_m_cellar';
    const use = () => {
      const buf = this.cache.audio.get(key);
      const chart = buf?.getChannelData ? onsetChart(buf) : null;
      if (!chart || chart.length < 16) { this.flashNote('В этом треке не нашлось ударов — играю встроенную'); return this.useBuiltin(); }
      this.songKey = key; this.custom = true; this.chart = chart;
      this.updateMusicLabel();
      if (fresh) this.flashNote(`Твоя музыка: ${chart.length} ударов метлой`);
      if (fresh && this.state === 'result') this.again();
    };
    if (!fresh && this.cache.audio.exists(key)) return use();
    decodeInto(this.game, key, blob, (ok) => { if (!this.scene.isActive()) return; if (ok) use(); else this.flashNote('Не получилось прочитать файл'); });
  }

  useBuiltin() {
    this.songKey = 'm_cellar'; this.custom = false; this.chart = builtinChart();
    this.updateMusicLabel();
  }

  updateMusicLabel() {
    this.musicT?.setText(this.custom ? '♪ твоя музыка' : '♪ шкатулка-играйка');
    if (this.rulesMusic) this.rulesMusic.setText(`Сейчас играет: ${this.custom ? 'твоя музыка' : 'встроенная мелодия шкатулки'}`);
  }

  flashNote(t) {
    const n = txt(this, this.scale.width / 2, this.scale.height - 20, t, 8, '#6ff0e0', { origin: 0.5, strokeThickness: 2 }).setDepth(1100);
    this.tweens.add({ targets: n, alpha: 0, delay: 2400, duration: 600, onComplete: () => n.destroy() });
  }

  // ---------- ПРАВИЛА ----------
  showRules() {
    const W = this.scale.width;
    this.state = 'rules';
    const z = 1050, o = [];
    o.push(this.add.rectangle(W / 2, 128, 380, 170, 0x07040c, 0.92).setStrokeStyle(1, 0xe0b040).setDepth(z));
    o.push(txt(this, W / 2, 54, 'УБОРКА ПОД МУЗЫКУ', 12, '#e0b040', { origin: 0.5, bold: true }).setDepth(z + 1));
    o.push(txt(this, W / 2, 68, 'Грязь ползёт по полу, паутина спускается с потолка. Бей метлой, когда она в золотом круге.\nКрыса — бей дважды. Лужа — держи клавишу, пока не ототрёшь. Длинная серия — раж!',
      8, '#e8dccc', { origin: [0.5, 0], align: 'center', wrap: 370 }).setDepth(z + 1));
    o.push(txt(this, W / 2, 110, '← или A — влево   ·   → или D — вправо   ·   ↑ или W — паутина', 9, '#6ff0e0', { origin: 0.5, bold: true }).setDepth(z + 1));
    o.push(txt(this, W / 2, 122, 'Попал в такт — «Чисто!» и грязи в подвале меньше. Пропустил — грязи прибавилось.', 8, '#c8bcd0', { origin: [0.5, 0], wrap: 360, align: 'center' }).setDepth(z + 1));
    this.rulesMusic = txt(this, W / 2, 158, '', 8, '#ffe08a', { origin: 0.5 }).setDepth(z + 1);
    o.push(this.rulesMusic);
    o.push(txt(this, W / 2, 174, 'L — своя музыка (mp3 с компьютера, остаётся только у тебя) · Delete — встроенная', 7, '#8a7e98', { origin: 0.5 }).setDepth(z + 1));
    o.push(txt(this, W / 2, 198, 'Пробел или клик — начать', 9, '#ffe08a', { origin: 0.5, bold: true }).setDepth(z + 1));
    this.rules = o;
    this.updateMusicLabel();
  }

  startSong() {
    this.rules?.forEach((r) => r.destroy()); this.rules = null; this.rulesMusic = null;
    this.state = 'play';
    this.notes = this.chart.map((n) => ({ ...n, done: false, spr: null, stage: 0 }));
    this.maxPoints = this.notes.reduce((sum, n) => sum + (n.kind === 'tap' ? 100 : 200), 0);
    this.res = { perfect: 0, good: 0, ok: 0, miss: 0, combo: 0, best: 0, points: 0 };
    this.holding = {};
    this.fever = false;
    this.spawnMess();
    const dur = this.cache.audio.get(this.songKey)?.duration || 70;
    const last = this.notes[this.notes.length - 1];
    this.endAt = Math.min(dur, (last ? (last.end || last.t2 || last.t) : 60) + 2.5);
    this.song?.destroy();
    this.song = this.sound.add(this.songKey, { volume: 0.55 });
    this.song.once('complete', () => { if (this.state === 'play') this.endSong(); });
    this.song.play();
    this.boxGlow.setAlpha(0.6);
    this.noteFx = this.time.addEvent({ delay: 480, loop: true, callback: () => {
      const n = txt(this, 115 + Phaser.Math.Between(-4, 4), 210, Phaser.Utils.Array.GetRandom(['♪', '♫']), 8, '#ffe08a', { origin: 0.5 }).setDepth(232);
      this.tweens.add({ targets: n, y: 170, x: n.x + Phaser.Math.Between(-12, 12), alpha: 0, duration: 1400, onComplete: () => n.destroy() });
    } });
    this.updateScore();
  }

  songTime() { return this.song ? this.song.seek : 0; }

  // Подвал в начале засран: пятна на полу, паутина по стенам. Каждый точный удар убирает кусок грязи,
  // каждый промах добавляет — к концу песни видно, как ты поработал.
  spawnMess() {
    this.messItems?.forEach((o) => o.destroy());
    this.mess.clear();
    this.messItems = [];
    const rnd = new Phaser.Math.RandomDataGenerator(['mess']);
    for (let i = 0; i < 46; i++) {
      const o = this.add.image(rnd.between(14, 466), rnd.between(204, 264), rnd.frac() < 0.6 ? 'c_dirt' : 'c_mold')
        .setScale(rnd.realInRange(1, 1.8)).setAlpha(0.8).setAngle(rnd.between(0, 360)).setDepth(6);
      this.messItems.push(o);
    }
    for (let i = 0; i < 16; i++) {
      const o = this.add.image(rnd.between(10, 470), rnd.between(14, 180), 'c_cobweb').setScale(rnd.realInRange(1, 1.6))
        .setAngle(rnd.pick([0, 90, 180, 270])).setAlpha(0.5).setDepth(7);
      this.messItems.push(o);
    }
  }

  cleanOne(x, y) {
    if (!this.messItems.length) return;
    // убираем ближайшее к месту удара — грязь исчезает там, где метёшь
    let bi = 0, bd = Infinity;
    this.messItems.forEach((o, i) => { const d = Math.hypot(o.x - x, o.y - y) + Math.random() * 120; if (d < bd) { bd = d; bi = i; } });
    const o = this.messItems.splice(bi, 1)[0];
    this.dust.explode(5, o.x, o.y);
    this.tweens.add({ targets: o, alpha: 0, scale: o.scale * 1.4, duration: 300, onComplete: () => o.destroy() });
  }

  dirtyOne(lane) {
    const p = TARGET[lane];
    const o = lane === 'U'
      ? this.add.image(p.x + Phaser.Math.Between(-60, 60), Phaser.Math.Between(20, 150), 'c_cobweb').setScale(1.3).setAngle(Phaser.Math.RND.pick([0, 90, 180, 270])).setAlpha(0.55).setDepth(7)
      : this.add.image(p.x + Phaser.Math.Between(-30, 30), Phaser.Math.Between(214, 260), 'c_dirt').setScale(1.6).setAlpha(0.85).setDepth(6);
    this.messItems.push(o);
  }

  // ---------- ИГРА ----------
  update() {
    if (this.state !== 'play') return;
    const t = this.songTime();
    for (const n of this.notes) {
      if (n.done) continue;
      if (n.held) { this.updateHold(n, t); continue; }
      const tt = n.stage ? n.t2 : n.t, left = tt - t;
      if (!n.spr && left > TRAVEL) break;    // ноты идут по порядку — дальше пока рано
      if (!n.spr) n.spr = this.makeNote(n);
      const b = TARGET[n.lane];
      let a = SPAWN[n.lane], k = 1 - left / TRAVEL;
      if (n.stage) {                          // крыса после первого удара: отлетела и снова бежит
        a = n.back; k = (t - n.hitAt) / Math.max(0.05, n.t2 - n.hitAt);
      }
      if (n.kind === 'hold') k = Math.min(1, k);   // лужа растекается до метлы и ждёт
      n.spr.setPosition(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k + (n.kind === 'rat' ? 6 : 0));
      if (n.lane === 'U') n.thread.clear().lineStyle(1, 0xd8d8e8, 0.5).lineBetween(b.x, 0, n.spr.x, n.spr.y - 8);
      else if (n.kind === 'tap') n.spr.setAngle(n.spr.angle + (n.lane === 'L' ? 6 : -6));
      if (left < -WIN.ok) this.miss(n);
    }
    // кольца пульсируют к ближайшей ноте; во время лужи — горят
    Object.entries(this.rings).forEach(([k, r]) => {
      if (this.holding[k]) { r.setScale(1.2).setStrokeStyle(2, 0x6ff0e0, 1); return; }
      const next = this.notes.find((n) => !n.done && n.lane === k);
      const d = next ? Math.abs((next.stage ? next.t2 : next.t) - t) : 9;
      r.setScale(d < 0.25 ? 1 + (0.25 - d) * 1.4 : 1).setStrokeStyle(1.5, this.fever ? 0xff8a3a : 0xe0b040, d < 0.25 ? 1 : 0.5);
    });
    if (t >= this.endAt) this.endSong();
  }

  makeNote(n) {
    if (n.lane === 'U') {
      n.thread = this.add.graphics().setDepth(298);
      return this.add.image(SPAWN.U.x, SPAWN.U.y, 'c_web').setDepth(299);
    }
    if (n.kind === 'rat') {
      // крыса: серая, юркая (тот же зверь, что волк в лесу, только мелкий и облезлый)
      return this.add.sprite(SPAWN[n.lane].x, SPAWN[n.lane].y, 'wolf').setOrigin(0.5, 0.95).setScale(0.46).setTint(0xb0a498)
        .setFlipX(n.lane === 'R').setDepth(299).play('wolf_walk');
    }
    if (n.kind === 'hold') return this.add.image(SPAWN[n.lane].x, SPAWN[n.lane].y + 4, 'c_puddle').setDepth(297).setScale(1.6);
    return this.add.image(SPAWN[n.lane].x, SPAWN[n.lane].y, Math.random() < 0.6 ? 'c_dirt' : 'c_mold').setDepth(299).setScale(1.3);
  }

  swing(lane, rate = 34) {
    this.hero.setFlipX(lane === 'L');
    this.hero.play({ key: `${this.heroId}_attack`, frameRate: rate });
    this.hero.once('animationcomplete', () => { if (!this.holding.L && !this.holding.R) this.hero.play(`${this.heroId}_idle`); });
  }

  press(lane) {
    const t = this.songTime();
    this.swing(lane);
    this.sfx('s_sweep', { volume: 0.6, vary: 0.3 });
    const n = this.notes.find((x) => !x.done && !x.held && x.lane === lane && Math.abs((x.stage ? x.t2 : x.t) - t) <= WIN.ok);
    if (!n) { this.rings[lane].setStrokeStyle(1.5, 0xff5050, 1); return; }
    const dt = Math.abs((n.stage ? n.t2 : n.t) - t);
    if (n.kind === 'hold') {                  // лужа: попал в начало — теперь держи
      this.hit(n, dt);
      n.held = true; n.holdFrom = t; this.holding[lane] = n;
      return;
    }
    if (n.kind === 'rat' && !n.stage) {       // крыса: первый удар отбрасывает, второй добивает
      this.hit(n, dt);
      n.stage = 1; n.hitAt = t;
      const b = TARGET[lane], out = lane === 'L' ? -1 : 1;
      n.back = { x: b.x + out * 46, y: b.y };
      this.sfx('s_yelp', { volume: 0.35, rate: 2.2 });
      this.tweens.add({ targets: n.spr, angle: out * 25, yoyo: true, duration: 120 });
      return;
    }
    this.hit(n, dt);
    if (n.kind === 'rat') this.sfx('s_yelp', { volume: 0.45, rate: 2.6 });
    this.finishNote(n);
  }

  release(lane) {
    const n = this.holding[lane];
    if (!n || n.done) return;
    const t = this.songTime();
    if (t >= n.end - 0.15) return this.finishHold(n, 1);
    this.finishHold(n, (t - n.holdFrom) / (n.end - n.holdFrom));
  }

  updateHold(n, t) {
    const k = Phaser.Math.Clamp((t - n.holdFrom) / (n.end - n.holdFrom), 0, 1);
    n.spr.setScale(1.6 * (1 - k) + 0.2);
    if (Math.random() < 0.5) this.dust.explode(1, n.spr.x + Phaser.Math.Between(-10, 10), n.spr.y);
    if (this.time.now > (n.nextScrub || 0)) { n.nextScrub = this.time.now + 140; this.sfx('s_sweep', { volume: 0.35, rate: 1.4, vary: 0.3 }); this.swing(n.lane, 40); }
    if (t >= n.end) this.finishHold(n, 1);
  }

  // Лужу отмыли целиком (frac = 1) или бросили на полпути
  finishHold(n, frac) {
    const r = this.res;
    this.holding[n.lane] = null;
    r.points += Math.round(100 * frac);
    if (frac >= 1) { this.pop(n.lane, 'Отмыто!', '#6ff0e0'); this.cleanOne(TARGET[n.lane].x, TARGET[n.lane].y); }
    else { r.combo = 0; this.pop(n.lane, 'Бросил', '#c8a080'); }
    this.finishNote(n);
    this.hero.play(`${this.heroId}_idle`);
    this.updateScore();
  }

  finishNote(n) {
    n.done = true;
    n.spr?.destroy(); n.thread?.destroy();
  }

  hit(n, dt) {
    const r = this.res, p = TARGET[n.lane];
    const kind = dt <= WIN.perfect ? 'perfect' : dt <= WIN.good ? 'good' : 'ok';
    r[kind]++;
    r.points += { perfect: 100, good: 60, ok: 25 }[kind];
    if (kind === 'ok') r.combo = 0; else r.combo++;
    r.best = Math.max(r.best, r.combo);
    this.pop(n.lane, { perfect: 'Чисто!', good: 'Норм', ok: 'Криво' }[kind], { perfect: '#6ff0e0', good: '#ffe08a', ok: '#c8a080' }[kind]);
    this.dust.explode(kind === 'perfect' ? 18 : 9, p.x, p.y);
    if (kind !== 'ok') this.cleanOne(p.x, p.y);
    // отдача: герой «пружинит», точный удар чуть трясёт подвал
    this.tweens.add({ targets: this.hero, scaleX: 1.08, scaleY: 0.94, duration: 60, yoyo: true });
    if (kind === 'perfect') this.cameras.main.shake(60, 0.003);
    this.setFever(r.combo >= 16);
    if (r.combo && r.combo % 20 === 0) this.masterSay(Phaser.Utils.Array.GetRandom(QUIPS.combo));
    this.updateScore();
  }

  miss(n) {
    const r = this.res;
    r.miss++; r.combo = 0;
    this.setFever(false);
    this.sfx('s_splat', { volume: 0.5 });
    this.dirtyOne(n.lane);
    this.pop(n.lane, n.kind === 'rat' ? 'Удрала!' : 'Мимо', '#ff7070');
    if (Math.random() < 0.35) this.masterSay(Phaser.Utils.Array.GetRandom(QUIPS.miss));
    this.finishNote(n);
    this.updateScore();
  }

  pop(lane, label, color) {
    const p = TARGET[lane];
    const f = txt(this, p.x, p.y - 22, label, 8, color, { origin: 0.5, bold: true, strokeThickness: 3 }).setDepth(960);
    this.tweens.add({ targets: f, y: f.y - 14, alpha: 0, duration: 600, onComplete: () => f.destroy() });
  }

  // Раж: длинная серия — факелы вспыхивают, мастер пританцовывает
  setFever(on) {
    if (on === this.fever) return;
    this.fever = on;
    this.torchGlows.forEach((l) => l.setTint(on ? 0xff5a20 : 0xff9a40).setScale(on ? 3.4 : 2.6));
    this.master.play(on ? 'merchant_walk' : 'merchant_idle');
    if (on) {
      this.masterSay('Ох, пошла жара!');
      const t = txt(this, this.scale.width / 2, 56, 'РАЖ!', 12, '#ff8a3a', { origin: 0.5, pixel: true, strokeThickness: 3 }).setDepth(960);
      this.tweens.add({ targets: t, scale: 1.6, alpha: 0, duration: 900, onComplete: () => t.destroy() });
    }
  }

  updateScore() {
    const total = this.notes?.length || 1, done = this.notes ? this.notes.filter((n) => n.done).length : 0;
    this.scoreT.setText(`Чистота: ${this.pct()}%  ·  ${done}/${total}`);
    this.comboT.setText(this.res.combo >= 5 ? `x${this.res.combo}` : '').setColor(this.fever ? '#ff8a3a' : '#6ff0e0');
  }

  pct() { return Math.min(100, Math.round(this.res.points / Math.max(1, this.maxPoints || 1) * 100)); }

  masterSay(str) {
    if (this.masterText?.active) return;
    const t = this.masterText = txt(this, this.master.x + 6, 150, str, 7, '#ffd8a0', { origin: 0.5, strokeThickness: 3, wrap: 120, align: 'center' }).setDepth(970);
    this.tweens.add({ targets: t, alpha: 0, delay: 1400, duration: 400, onComplete: () => t.destroy() });
  }

  endSong() {
    this.state = 'over';
    this.notes.forEach((n) => { n.spr?.destroy(); n.thread?.destroy(); if (!n.done) { n.done = true; this.res.miss++; } });
    this.updateScore();
    this.noteFx?.remove();
    this.boxGlow.setAlpha(0);
    if (this.song?.isPlaying) {
      const s = this.song;
      this.tweens.add({ targets: s, volume: 0, duration: 900, onComplete: () => s.stop() });
    }
    this.comboT.setText('');
    if (this.first && !this.barrelDone) { this.barrelDone = true; this.time.delayedCall(800, () => this.barrelScene()); }
    else this.time.delayedCall(800, () => this.showResult());
  }

  // Метла задевает бочку «Покоя» — а в ней Гниль
  barrelScene() {
    const h = this.hero;
    h.setFlipX(false);
    this.tweens.add({ targets: h, x: BARREL.x - 52, duration: 700, onStart: () => h.play(`${this.heroId}_walk`), onComplete: () => {
      h.play({ key: `${this.heroId}_attack`, frameRate: 20 });
      this.time.delayedCall(260, () => {
        this.sfx('s_barrel', { volume: 0.9 });
        this.cameras.main.shake(300, 0.012);
        this.barrel.setVisible(false); this.stamp.setVisible(false);
        this.add.particles(BARREL.x, BARREL.y - 30, 'px', {
          speed: { min: 60, max: 180 }, angle: { min: 200, max: 340 }, gravityY: 400, lifespan: 900,
          scale: { start: 2.4, end: 1.2 }, tint: [0x6a4a2a, 0x4a3018, 0x8a6a3a], emitting: false,
        }).setDepth(400).explode(30);
        this.spillRot();
        h.play(`${this.heroId}_idle`);
        this.time.delayedCall(1200, () => playLines(this.dialogue, this.heroId, CELLAR.barrel, () => this.showResult()));
      });
    } });
  }

  // Лужа Гнили: растёт, светится, в ней что-то шевелится
  spillRot() {
    const pool = this.add.graphics().setDepth(210);
    const glow = this.add.image(BARREL.x, BARREL.y + 10, 'glow').setScale(0.5).setTint(0x6aff4a).setAlpha(0).setBlendMode('ADD').setDepth(211);
    this.tweens.add({ targets: glow, scale: 3, alpha: 0.5, duration: 1500 });
    const st = { r: 4 };
    this.tweens.add({ targets: st, r: 1, duration: 1500, ease: 'Quad.out', onUpdate: (tw) => {
      const k = tw.getValue();
      pool.clear().fillStyle(0x1a4a14, 0.95).fillEllipse(BARREL.x, BARREL.y + 8, 30 + 80 * k, 10 + 22 * k)
        .fillStyle(0x4ab038, 0.9).fillEllipse(BARREL.x - 4, BARREL.y + 6, 20 + 62 * k, 6 + 14 * k)
        .fillStyle(0xaaff7a, 0.7).fillEllipse(BARREL.x - 10, BARREL.y + 4, 8 + 14 * k, 2 + 3 * k);
    } });
    const worms = this.add.graphics().setDepth(212);
    this.time.addEvent({ delay: 40, loop: true, callback: () => {
      const t = this.time.now / 1000;
      worms.clear().lineStyle(2, 0x8aff5a, 0.9);
      for (let i = 0; i < 4; i++) {
        const x0 = BARREL.x - 30 + i * 18, y0 = BARREL.y + 10;
        worms.beginPath(); worms.moveTo(x0, y0);
        for (let s = 1; s <= 6; s++) worms.lineTo(x0 + Math.sin(t * 4 + i + s) * 3 * s / 3, y0 - s * 4 * Math.min(1, t % 3 + 0.4));
        worms.strokePath();
      }
    } });
    this.add.particles(BARREL.x, BARREL.y + 6, 'px', {
      x: { min: -36, max: 36 }, speedY: { min: -20, max: -6 }, lifespan: 1200, scale: { start: 1.4, end: 0.3 },
      alpha: { start: 0.9, end: 0 }, tint: [0x9aff6a, 0x3aa040], blendMode: 'ADD', frequency: 70,
    }).setDepth(213);
  }

  showResult() {
    const W = this.scale.width, r = this.res, pct = this.pct();
    this.state = 'result';
    const grade = CELLAR.grades.find(([min]) => pct >= min)[1];
    const z = 1050;
    this.resultObjs = [
      this.add.rectangle(W / 2, 120, 340, 140, 0x07040c, 0.92).setStrokeStyle(1, 0xe0b040).setDepth(z),
      txt(this, W / 2, 62, `Чистота подвала: ${pct}%`, 12, '#e0b040', { origin: 0.5, bold: true }).setDepth(z + 1),
      txt(this, W / 2, 84, `Чисто: ${r.perfect} · Норм: ${r.good} · Криво: ${r.ok} · Мимо: ${r.miss} · Лучшая серия: ${r.best}`, 8, '#e8dccc', { origin: 0.5 }).setDepth(z + 1),
      txt(this, W / 2, 108, `${MASTER}: «${grade}»`, 8, '#ffd8a0', { origin: 0.5, wrap: 310, align: 'center' }).setDepth(z + 1),
      txt(this, W / 2, 150, 'R — ещё раз · L — под свою музыку · Пробел — выйти в город', 8, '#ffe08a', { origin: 0.5 }).setDepth(z + 1),
    ];
  }

  // Ещё раз: убрать итоги, вернуть героя на место, снова правила
  again() {
    this.resultObjs?.forEach((o) => o.destroy()); this.resultObjs = null;
    this.hero.setPosition(HERO.x, HERO.y).setFlipX(false).play(`${this.heroId}_idle`);
    this.showRules();
  }

  exit() {
    this.state = 'leaving';
    const pct = this.pct(), first = this.first;
    this.cameras.main.fadeOut(500);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.stop();
      this.scene.resume('City', { from: 'cellar', pct, first });
    });
  }
}
