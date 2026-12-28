import Phaser from 'phaser';
import { txt } from '../systems/ui.js';
import { audio } from '../systems/audio.js';
import { loadTrack, saveTrack, pickAudioFile, decodeInto } from '../systems/customMusic.js';
import { originY } from '../data/spriteFrames.js';
import { CREDITS, creditLines } from '../data/creditsTexts.js';

// Титры: слева троица у костра и новая хижина, над лесом светает; справа ползут титры. В конце хижина делает то, что умеет.
// Музыка: свой файл (клавиша L, хранится только в браузере), иначе тот, что поставлен в бутылках, иначе мелодия игры.
const SPEED = 15, FAST = 7;                 // пикселей в секунду; во сколько раз быстрее с Пробелом
const COL = 352;                            // середина колонки титров
const SLOT = 'm_credits', KEY = 'custom_m_credits';
const HUT = { x: 74, y: 128 }, FIRE = { x: 122, y: 206 };
const DECODE_MS = 6000;                     // столько ждём, пока браузер разберёт файл

export class CreditsScene extends Phaser.Scene {
  constructor() { super('Credits'); }

  init(data) { this.data_ = data; this.done = false; this.ended = false; this.picking = false; this.t = 0; this.cues = []; }

  create() {
    const W = this.scale.width, H = this.scale.height;
    this.sfx = (k, o) => audio(this.game).sfx(k, o);
    this.cameras.main.fadeIn(1500);
    this.buildCamp(W, H);
    this.roll = this.add.container(0, 0).setDepth(9000);
    this.add.rectangle(0, H - 17, W, 17, 0x07050c, 0.94).setOrigin(0).setDepth(9090);   // титры уходят под подсказку
    this.hint = txt(this, W - 8, H - 9, CREDITS.hint, 7, '#8a7e98', { origin: [1, 0.5] }).setDepth(9100);
    audio(this.game).music(null, this, 1200);
    this.fillRoll('');
    this.startMusic();

    this.space = this.input.keyboard.addKey('SPACE');
    this.input.keyboard.on('keydown-ENTER', () => this.finish());
    // окно выбора файла браузер открывает только прямо в обработчике нажатия
    const onKey = async (e) => {
      if (e.code !== 'KeyL' || this.picking || this.done) return;
      this.picking = true;
      const f = await pickAudioFile();
      this.picking = false;
      if (!f || this.done) return;
      try { await saveTrack(SLOT, f); } catch { /* не сохранился — сыграет хотя бы сейчас */ }
      if (!this.done) this.playOwn(f);
    };
    window.addEventListener('keydown', onKey);
    this.events.once('shutdown', () => { window.removeEventListener('keydown', onKey); clearTimeout(this.decodeTimer); });
    this.setCues();
  }

  // ---------- МУЗЫКА ----------
  async startMusic() {
    const own = (await loadTrack(SLOT)) || (await loadTrack('m_bottles'));
    if (this.done) return;
    if (own) this.playOwn(own); else this.playBuiltin();
  }

  playOwn(blob) {
    let settled = false;
    const result = (ok) => {
      if (settled || this.done) return;
      settled = true; clearTimeout(this.decodeTimer);
      if (!ok) { this.playBuiltin(); this.say(this.heroes.edrik, CREDITS.noTrack); return; }
      audio(this.game).music(null, this, 200);
      audio(this.game).music(KEY, this, 400);
      this.fillRoll(typeof blob.name === 'string' && blob.name ? blob.name.replace(/\.[^.]+$/, '').slice(0, 60) : CREDITS.own);
    };
    clearTimeout(this.decodeTimer);
    this.decodeTimer = setTimeout(() => result(false), DECODE_MS);
    decodeInto(this.game, KEY, blob, result);
  }

  playBuiltin() { audio(this.game).music(SLOT, this, 800); this.fillRoll(CREDITS.builtin); }

  // ---------- ТИТРЫ ----------
  // Список собирается заново, когда становится известно название музыки; место прокрутки сохраняется
  fillRoll(musicName) {
    this.roll.removeAll(true);
    let y = this.scale.height + 10;
    const put = (str, size, color, o = {}) => {
      const t = txt(this, COL, y, str, size, color, { origin: [0.5, 0], align: 'center', wrap: 226, ...o });
      this.roll.add(t); y += t.height + 3;
    };
    creditLines(musicName).forEach((l) => {
      if (l.gap) y += l.gap;
      else if (l.h) put(l.h, l.big ? 16 : 9, '#e0b040', l.big ? { pixel: true, strokeThickness: 4 } : { bold: true });
      else if (l.r) { put(l.r[0], 10, '#f0e6d6', { bold: true }); y -= 3; put(l.r[1], 8, '#a89cb0'); y += 5; } else if (l.t) put(l.t, 10, '#f0e6d6');
    });
    this.rollH = y;
  }

  // ---------- ПОЛЯНА ----------
  buildCamp(W, H) {
    this.add.image(-200, -470, 'forest_ground').setOrigin(0).setDepth(-10);
    [[8, 92, 3], [150, 70, 1], [214, 96, 4], [262, 78, 0], [330, 100, 2], [404, 84, 3], [470, 108, 1], [236, 280, 2], [320, 286, 4], [420, 282, 0]]
      .forEach(([x, y, v]) => this.add.image(x, y, `tree${v}`).setOrigin(0.52, 0.98).setDepth(y).setTint(0xd8e0d8));
    this.hut = this.add.image(HUT.x, HUT.y, 'hut').setOrigin(0.5, 0.92).setDepth(HUT.y);
    this.add.image(FIRE.x, FIRE.y, 'campfire').setScale(1.5).setDepth(FIRE.y - 1);
    this.add.particles(FIRE.x, FIRE.y - 4, 'px', { x: { min: -5, max: 5 }, speedY: { min: -46, max: -20 }, speedX: { min: -6, max: 6 },
      lifespan: { min: 300, max: 760 }, scale: { start: 1.8, end: 0.2 }, tint: [0xffd070, 0xff8a2a, 0xd84020], blendMode: 'ADD', frequency: 25 }).setDepth(FIRE.y);
    this.heroes = {};
    [['valder', 62, 214, false], ['yarka', 178, 216, true], ['edrik', 136, 176, true]].forEach(([k, x, y, flip]) => {
      this.heroes[k] = this.add.sprite(x, y, k, 0).setOrigin(0.5, originY(k)).setDepth(y).setFlipX(flip).play(`${k}_idle`);
    });
    // ночь, которая за титры превращается в утро; огонь — поверх сумрака
    this.night = this.add.rectangle(0, 0, W, H, 0x5a648c).setOrigin(0).setDepth(5900).setBlendMode('MULTIPLY');
    const glow = this.add.image(FIRE.x, FIRE.y - 8, 'glow').setScale(3).setTint(0xff9a40).setAlpha(0.4).setBlendMode('ADD').setDepth(6000);
    this.tweens.add({ targets: glow, scale: 3.3, alpha: 0.5, duration: 240, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    // под текстом — тёмная полоса с мягким краем
    for (let i = 0; i < 12; i++) this.add.rectangle(204 + i * 3, 0, W, H, 0x07050c, 0.1).setOrigin(0).setDepth(8000);
  }

  say(s, str, color = '#f0f4ff', ms = 3600) {
    s.sayText?.destroy();
    const t = s.sayText = txt(this, 0, 0, str, 8, color, { origin: [0.5, 1], align: 'center', wrap: 150, strokeThickness: 3 }).setDepth(9050);
    const place = () => t.active && t.setPosition(Phaser.Math.Clamp(s.x, t.width / 2 + 4, 236 - t.width / 2), Math.max(t.height + 4, s.y - 76));
    place();
    const follow = this.time.addEvent({ delay: 16, loop: true, callback: place });
    this.time.delayedCall(ms, () => { follow.remove(); t.destroy(); });
  }

  // Прохожий идёт через поляну
  passer(key, y, ms, fromLeft = true) {
    const x0 = -50, x1 = 300;
    const s = this.add.sprite(fromLeft ? x0 : x1, y, key, 0).setOrigin(0.5, originY(key)).setDepth(y).setFlipX(!fromLeft).play(`${key}_walk`);
    this.tweens.add({ targets: s, x: fromLeft ? x1 : x0, duration: ms, onComplete: () => { s.sayText?.destroy(); s.destroy(); } });
    return s;
  }

  // Сценки по времени титров (секунды): с Пробелом они тоже идут быстрее
  setCues() {
    const T = CREDITS.talk, H = this.heroes, talk = (i) => () => this.say(H[T[i][0]], T[i][1]);
    this.cues = [
      [5, talk(0)], [9, talk(1)],
      [17, () => {
        const k = this.passer('aurelius', 256, 13000), log = this.add.image(0, 0, 'mat_log').setScale(1.4).setDepth(257);
        const ev = this.time.addEvent({ delay: 16, loop: true, callback: () => { if (k.active) log.setPosition(k.x, k.y - 44); else { log.destroy(); ev.remove(); } } });
        this.time.delayedCall(3500, () => k.active && this.say(k, CREDITS.king, '#c0c8ff'));
      }],
      [24, () => { const c = this.passer('crazy', 258, 8000); this.time.delayedCall(2200, () => c.active && this.say(c, CREDITS.kingAfter, '#ffd040')); }],
      [36, talk(2)],
      [46, () => {
        this.sfx('s_growl', { volume: 0.5, rate: 0.6 });
        this.passer('bear', 258, 12000, false);
        this.time.delayedCall(3200, () => this.say(H.yarka, CREDITS.bear.yarka));
        this.time.delayedCall(7600, () => this.say(H.valder, CREDITS.bear.valder));
      }],
      [62, talk(3)],
    ];
  }

  update(_time, dt) {
    if (this.done || this.ended || this.picking) return;
    const k = this.space.isDown ? FAST : 1;
    this.t += (Math.min(dt, 100) / 1000) * k;
    const total = (this.rollH + 6) / SPEED;
    this.roll.y = -this.t * SPEED;
    while (this.cues.length && this.t >= this.cues[0][0]) { const [, go] = this.cues.shift(); if (k === 1) go(); }
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(0x5a648c), Phaser.Display.Color.ValueToColor(0xfff0e0), 100, Math.min(100, (this.t / total) * 100));
    this.night.fillColor = Phaser.Display.Color.GetColor(c.r, c.g, c.b);
    if (this.t >= total) { this.ended = true; this.lastJoke(); }
  }

  // «Хижина. Стоит, пока никто не чихнул.»
  lastJoke() {
    const H = this.heroes, at = (ms, fn) => this.time.delayedCall(ms, fn);
    this.hint.setText('Enter — дальше');
    at(600, () => this.say(H.edrik, CREDITS.sneeze[0], '#f0f4ff', 1700));
    at(2400, () => {
      this.say(H.edrik, CREDITS.sneeze[1], '#ffd040', 2200);
      this.sfx('s_wind_gust', { volume: 0.6, rate: 1.6 });
      this.tweens.add({ targets: this.hut, angle: { from: -2, to: 2 }, duration: 110, yoyo: true, repeat: 6 });
    });
    at(4400, () => {
      this.sfx('s_timber', { volume: 0.7 }); this.sfx('s_hit_heavy', { volume: 0.9, rate: 0.5 }); this.sfx('s_door', { volume: 0.7, rate: 0.6 });
      this.cameras.main.shake(400, 0.014);
      this.tweens.killTweensOf(this.hut); this.hut.setAngle(0).setTexture('hut_ruin').setOrigin(0.5, 0.9);
      this.add.particles(HUT.x, HUT.y - 24, 'px', { x: { min: -40, max: 40 }, y: { min: -20, max: 20 }, speed: { min: 20, max: 90 }, lifespan: 1100, scale: { start: 3, end: 0 }, tint: [0x8a7a60, 0x6a5a40, 0x9a9a9a], emitting: false }).setDepth(HUT.y + 5).explode(46);
    });
    CREDITS.end.forEach(([who, line], i) => at(7000 + i * 3800, () => this.say(H[who], line)));
    at(17800, () => {
      const t = txt(this, COL, 118, CREDITS.title, 26, '#e0b040', { origin: 0.5, pixel: true, strokeThickness: 5 }).setDepth(9100).setAlpha(0);
      this.tweens.add({ targets: t, alpha: 1, duration: 1800 });
    });
    at(24000, () => this.finish());
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.cameras.main.fadeOut(1200, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Ending', this.data_));
  }
}
