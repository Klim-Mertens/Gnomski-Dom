import Phaser from 'phaser';
import { FieldScene } from './Field.js';
import { save } from '../systems/save.js';
import { txt } from '../systems/ui.js';
import { JOY } from '../data/joyTexts.js';
import { headAt } from '../systems/smile.js';

// Инквизитор Счастья. Ровная площадь в кольце огня.
// Кольца смеха: золотое встречай улыбкой (держи E), синее (со второй фазы) — без неё. В третьей фазе круг огня сжимается. Магия Эдрика его почти не берёт.
const C = { x: 800, y: 600 }, RX = 262, RY = 150;     // арена — эллипс
const LAUGH_EVERY = [9500, 8500, 7500];              // пауза между приступами смеха по фазам, мс
const RING_MS = 1500, RING_R = 440, GAP_MS = [900, 820, 720];     // кольцо: сколько летит, докуда, пауза между кольцами
const GOLD = 0xffd050, BLUE = 0x60a0ff;
const FAN = { len: 150, half: 0.5 };
const SHRINK = 0.78;                                  // во сколько раз сжимается арена в третьей фазе
const DASH = { len: 250, ms: 330, r: 34 };

// Сектор на земле, куда сейчас ударит огонь
function drawCone(g, w, color, alpha) {
  const n = 12, pts = [{ x: w.x, y: w.y }];
  for (let i = 0; i <= n; i++) { const a = w.ang - w.half + (2 * w.half * i) / n; pts.push({ x: w.x + Math.cos(a) * w.len, y: w.y + Math.sin(a) * w.len }); }
  g.fillStyle(color, alpha).fillPoints(pts, true).lineStyle(1, color, Math.min(1, alpha * 2)).strokePoints(pts, true);
}
const pick = (a) => Phaser.Utils.Array.GetRandom(a);

export const JoyBossMixin = {
  initBoss() { this.rotPools = []; this.rings = []; this.nextLaugh = 0; this.nextCheer = Infinity; this.arena = null; this.arenaK = 1; },

  // retry — сцена открыта заново на этом месте: речь покороче
  startInquisitor(retry) {
    this.busy = true;
    this.player.setVelocity(0);
    const cam = this.cameras.main;
    cam.stopFollow(); cam.pan(C.x, C.y - 10, 900, 'Sine.easeInOut');
    const e = this.spawnInq(C.y - 12);
    this.time.delayedCall(1000, () => this.playScript(retry ? JOY.retry : JOY.intro, () => {
      this.clearSquare();
      [this.marishka, this.crazy].forEach((s, i) => this.time.delayedCall(500 + i * 1500, () => this.say(s, JOY.freed[i], i ? '#ffd040' : '#ff90c0', 2600)));
      this.time.delayedCall(4200, () => this.rulesCard(() => this.beginFight(e, JOY.title)));
    }));
  },

  // Правила колец: слово, кольцо того же цвета и что делать с клавишей E. Висит, пока игрок сам не закроет.
  rulesCard(onDone) {
    const W = this.scale.width, H = this.scale.height, R = JOY.rules, all = [];
    const put = (o) => { all.push(o.setScrollFactor(0).setDepth(9995)); return o; };
    const t = (x, y, s, size, color, o = {}) => put(txt(this, x, y, s, size, color, { origin: [0.5, 0], align: 'center', ...o }));
    put(this.add.rectangle(W / 2, H / 2, W, H, 0x07040c, 0.6));
    put(this.add.rectangle(W / 2, H / 2, 420, 226, 0x0d0814, 0.96).setStrokeStyle(1, 0xc8a060));
    t(W / 2, 30, R.title, 14, '#e0b040', { pixel: true, strokeThickness: 4 });
    t(W / 2, 52, R.sub, 8, '#e8dccc', { wrap: 390 });
    [[-102, JOY.laugh, R.gold, GOLD, '#ffd050'], [102, JOY.cry, R.blue, BLUE, '#80b8ff']].forEach(([dx, word, [ring, key, text], col, css]) => {
      const x = W / 2 + dx;
      put(this.add.rectangle(x, 137, 194, 124, 0x15101e, 1).setStrokeStyle(1, col, 0.8));
      t(x, 80, `«${word}»`, 14, css, { pixel: true, strokeThickness: 4 });
      const e = put(this.add.ellipse(x, 113, 130, 30).setStrokeStyle(3, col, 1));
      this.tweens.add({ targets: e, scale: { from: 0.3, to: 1 }, alpha: { from: 1, to: 0.2 }, duration: 1300, repeat: -1 });
      t(x, 108, ring, 8, css, { strokeThickness: 3 });
      t(x, 130, key, 14, '#ffffff', { bold: true, strokeThickness: 3 });
      t(x, 154, text, 8, '#c8b8c8', { wrap: 178 });
    });
    R.notes.forEach((s, i) => t(W / 2, 205 + i * 12, s, 8, '#e8dccc'));
    t(W / 2, 231, R.go, 8, '#e0b040');
    this.scene.setVisible(false, 'Hud');   // полоски и задание не лезут на карточку
    this.events.once('shutdown', () => this.scene.setVisible(true, 'Hud'));   // ушли отсюда через меню глав
    const since = performance.now();
    this.closeCard = () => {
      if (performance.now() - since < 600) return;   // случайное нажатие из разговора карточку не закроет
      this.closeCard = null; this.scene.setVisible(true, 'Hud');
      all.forEach((o) => { this.tweens.killTweensOf(o); o.destroy(); });
      onDone();
    };
  },

  spawnInq(y = C.y - 70) {
    const e = this.boss = this.spawnEnemy('inq', C.x, y);
    e.state = 'intro'; e.rooted = true; e.setVelocity(0);
    e.fire = this.add.particles(0, 0, 'px', { speedY: { min: -46, max: -16 }, speedX: { min: -8, max: 8 }, x: { min: -14, max: 14 }, y: { min: -40, max: 0 }, lifespan: 600, scale: { start: 2, end: 0 }, tint: [0xffe080, 0xff9030, 0xff5020], blendMode: 'ADD', frequency: 50 });
    this.sfx('s_fire', { volume: 0.5 }); this.sfx('s_laugh', { volume: 1 });
    return e;
  },

  beginFight(e, title) {
    this.busy = false;
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.st.hp = this.d.maxHp; this.reviveAll();   // к боссу выходим целыми
    this.showBossBar(e); this.setBar(0);
    this.announce(...title);
    e.rooted = false; e.state = 'chase'; e.target = this.player;
    this.smile.v = 100;
    this.nextLaugh = this.time.now + 6000;
    this.nextCheer = this.time.now + 10000;
  },

  setBar(ph) { this.bossBar?.[2].setText(`${this.boss.T.name} · ${JOY.bar[ph]}`); },

  // Он сжигает всё, что стоит на площади: дальше — ровная арена
  clearSquare() {
    this.sfx('s_barrel', { volume: 0.8 }); this.sfx('s_rage', { volume: 0.7 });
    this.cameras.main.flash(500, 255, 150, 60); this.cameras.main.shake(500, 0.014);
    const near = (s) => ((s.x - C.x) / (RX + 60)) ** 2 + ((s.y - C.y) / (RY + 60)) ** 2 < 1;
    this.solids = this.solids.filter((s) => {
      if (!near(s)) return true;
      this.obstacles.remove(s.block, true, true);
      s.objs.forEach((o) => { this.tweens.killTweensOf(o); o.destroy(); });
      this.burst(s.x, s.y - 14, 14);
      return false;
    });
    // народ отбегает за край площади и смотрит оттуда
    const send = (s, x, y) => {
      s.setPosition(x, y).setVelocity(0).setFlipX(s.x > C.x);
      Object.assign(s.npc, { follow: false, wander: 0, target: null, home: { x, y } }); this.loco(s, false);
    };
    this.folk.forEach((s, i) => {
      const a = Math.PI * (0.26 + 0.48 * (i / (this.folk.length - 1)));
      send(s, C.x + Math.cos(a) * (RX + 34), C.y + Math.sin(a) * (RY + 30));
    });
    // Маришка и мужик — ближе всех, чтобы их было видно и слышно
    send(this.marishka, C.x - 214, C.y + 92); send(this.crazy, C.x + 214, C.y + 92);
    // вся площадь почти целиком влезает в кадр: босс не прячется за краем экрана
    this.cameras.main.setBounds(C.x - 285, C.y - 215, 570, 380);
    this.arena = this.add.particles(C.x, C.y, 'px', { speedY: { min: -40, max: -14 }, lifespan: 700, scale: { start: 2.4, end: 0 }, tint: [0xffe080, 0xff9030, 0xff5020], blendMode: 'ADD', quantity: 3, frequency: 16,
      emitZone: { type: 'random', source: { getRandomPoint: (pt) => { const a = Math.random() * Math.PI * 2; pt.x = Math.cos(a) * (RX * this.arenaK + 10); pt.y = Math.sin(a) * (RY * this.arenaK + 8); return pt; } } } }).setDepth(4000);
    this.arenaEdge = this.add.ellipse(C.x, C.y, RX * 2 + 24, RY * 2 + 18, 0xff8030, 0.07).setStrokeStyle(2, 0xff9040, 0.35).setDepth(-5);
    this.keepInside(this.player);
  },

  burst(x, y, n, tint = [0xffd070, 0xff7a2a, 0xffffff]) {
    this.add.particles(x, y, 'px', { speed: { min: 30, max: 140 }, lifespan: 600, scale: { start: 2.4, end: 0 }, tint, blendMode: 'ADD', emitting: false }).setDepth(9000).explode(n);
  },

  keepInside(s) {
    const rx = RX * this.arenaK, ry = RY * this.arenaK;
    const dx = (s.x - C.x) / rx, dy = (s.y - C.y) / ry, d = Math.hypot(dx, dy);
    if (d <= 1) return;
    s.setPosition(C.x + (dx / d) * rx, C.y + (dy / d) * ry);   // скорость не трогаем: вдоль края можно скользить
  },

  // Круг огня сжимается (k < 1) или возвращается к полному (k = 1)
  resizeArena(k, ms) {
    this.tweens.killTweensOf(this);   // у самой сцены других твинов нет
    this.tweens.add({ targets: this, arenaK: k, duration: ms, ease: 'Sine.inOut', onUpdate: () => this.arenaEdge?.setScale(this.arenaK) });
  },

  restartBoss() {
    this.resizeArena(1, 300);
    this.clearPoolsJoy(); this.rings.forEach((r) => r.img.destroy()); this.rings = [];
    this.boss?.fire?.destroy();
    this.nextLaugh = 0; this.busy = true;
    const e = this.spawnInq();
    this.time.delayedCall(900, () => this.beginFight(e, JOY.again));
  },

  // ---------- СВОЙСТВА ----------
  hitMul(e, kind) {
    if (e.type !== 'inq') return 1;
    if (e.state === 'intro') return 0;
    if (e.state === 'laugh' && kind !== 'magic') return 0.6;   // смеётся — почти не чувствует
    return kind === 'magic' ? 0.25 : 1;
  },

  onResist(e, kind) {
    if (e.type !== 'inq' || kind !== 'magic' || this.time.now < (this.nextResist || 0)) return;
    this.nextResist = this.time.now + 2200;
    this.floatText(e.x, e.y - 118, pick(JOY.resist), '#ffe08a', 10);
  },

  bossPhase(e) {
    const was = e.phase || 1;
    FieldScene.prototype.bossPhase.call(this, e);
    if (e.type !== 'inq' || e.phase === was) return;
    this.setBar(e.phase - 1);
    this.throwRemedy();
    this.dropMasks(e.phase === 2 ? 0.5 : 1);
    this.announce(...(e.phase === 2 ? JOY.phase2 : JOY.phase3));
    this.sfx('s_laugh', { volume: 1, rate: e.phase === 2 ? 1.1 : 0.8 });
    this.burst(headAt(e).x, headAt(e).y, 24, [0xfff8e8, 0xffffff, 0xd0c8c0]);
    if (e.phase === 3) { this.resizeArena(SHRINK, 3500); e.baseTint = 0xffc8a8; e.setTint(e.baseTint); }
    e.fire.frequency = e.phase === 2 ? 30 : 14;
    this.nextLaugh = Math.min(this.nextLaugh, this.time.now + 5500);   // успеть прочитать, что изменилось
  },

  // Народ срывает маски: сначала половина, потом все
  dropMasks(part) {
    const n = Math.ceil(this.folk.length * part);
    this.folk.slice(0, n).forEach((s, i) => this.time.delayedCall(i * 160, () => this.masks.drop(s)));
    this.time.delayedCall(3500, () => this.boss?.active && this.ambientSay(pick(this.folk.slice(0, n)), pick(JOY.crowd), '#a0e0ff'));
  },

  // Между фазами Маришка кидает герою склянку: немного здоровья
  throwRemedy() {
    const m = this.marishka, p = this.player, b = this.add.image(m.x, m.y - 40, 'bottle').setTint(0xffa0a0).setDepth(9000), x0 = b.x, y0 = b.y;
    this.say(m, JOY.remedy, '#ff90c0');
    this.tweens.addCounter({ from: 0, to: 1, duration: 800, onUpdate: (tw) => { const t = tw.getValue(); b.setPosition(Phaser.Math.Linear(x0, p.x, t), Phaser.Math.Linear(y0, p.y - 30, t) - Math.sin(t * Math.PI) * 70).setAngle(t * 720); },
      onComplete: () => {
        b.destroy();
        if (this.dead || this.leaving) return;
        const heal = Math.round(this.d.maxHp * 0.25);
        this.st.hp = Math.min(this.d.maxHp, this.st.hp + heal);
        this.floatText(p.x, p.y - 70, `+${heal}`, '#6ff0e0', 11); this.sfx('s_heal', { volume: 0.7 });
      } });
  },

  // ---------- КАДР ----------
  updateBoss(time) {
    const e = this.boss;
    if (this.arena?.emitting) { [this.player, ...this.companions, ...this.enemies.getChildren()].forEach((s) => this.keepInside(s)); }
    if (!e?.active) return;
    e.fire.setPosition(e.x, e.y).setDepth(e.y - 1);
    if (this.dialogue.active) return;
    if (e.phase < 3 && e.hp < e.maxHp * [0.66, 0.33][e.phase - 1] && e.state !== 'laugh') this.bossPhase(e);   // фазу не проскочить серией ударов
    this.updateRings(time);
    this.updatePoolsJoy(time);
    if (time > this.nextLaugh && this.nextLaugh && (e.state === 'chase' || e.state === 'recover' || e.state === 'idle')) this.startLaugh(e, time);
    if (time > this.nextCheer) { this.nextCheer = time + 12000; this.ambientSay(this.crazy, pick(JOY.cheer), '#ffd040'); }
  },

  // ---------- КОЛЬЦА СМЕХА ----------
  startLaugh(e, time) {
    const ph = e.phase || 1;
    this.nextLaugh = Infinity;
    this.clearAnnounce?.();
    e.state = 'laugh'; e.rooted = true; e.comboQ = []; e.setVelocity(0); this.untint(e);
    e.play('inquisitor_idle');
    const kinds = ph === 1 ? ['gold', 'gold'] : Phaser.Utils.Array.Shuffle(ph === 2 ? ['gold', 'blue'] : ['gold', 'blue', Math.random() < 0.5 ? 'gold' : 'blue']);
    const warn = [1200, 1050, 900][ph - 1], gap = GAP_MS[ph - 1];
    if (ph === 3) this.fireRain(e, this.player, 3, 60);   // улыбаться приходится на бегу
    kinds.forEach((kind, i) => this.time.delayedCall(i * gap, () => {
      if (!e.active || e.hp <= 0 || this.dead) return;
      const gold = kind === 'gold', col = gold ? GOLD : BLUE;
      // подсказка: цвет и слово, потом само кольцо
      const h = headAt(e);
      this.shout(gold ? JOY.laugh : JOY.cry, gold ? JOY.laughKey : JOY.cryKey, gold ? '#ffd050' : '#80b8ff', i, kinds.length);
      this.floatText(e.x, h.y - 34, gold ? 'ХА-ХА-ХА!' : 'у-у-у...', gold ? '#ffd050' : '#80b8ff', 12);
      const aura = this.add.ellipse(e.x, e.y, 150, 90).setStrokeStyle(3, col, 0.9).setDepth(-3);
      this.tweens.add({ targets: aura, scaleX: 0.15, scaleY: 0.15, duration: warn, onComplete: () => aura.destroy() });
      this.sfx('s_laugh', { volume: 0.9, rate: gold ? 1.1 - i * 0.08 : 0.62 });
      this.time.delayedCall(warn, () => {
        if (!e.active || e.hp <= 0 || this.dead) return;
        this.rings.push({ kind, x: e.x, y: e.y, t0: this.time.now, done: false, dmg: e.dmg || 12, img: this.add.graphics().setDepth(-2) });
      });
    }));
    this.time.delayedCall(warn + (kinds.length - 1) * gap + 500, () => {
      if (!e.active || e.hp <= 0 || e.state !== 'laugh') return;
      e.rooted = false; e.state = 'recover'; e.until = this.time.now + 500;
      this.nextLaugh = this.time.now + LAUGH_EVERY[ph - 1];
    });
  },

  // Команда крупно сверху экрана: сколько колец в приступе, столько и слов в ряд
  shout(str, key, color, i, n) {
    const x = this.scale.width / 2 + (i - (n - 1) / 2) * 110;
    const k = txt(this, x, 82, key, 10, '#ffffff', { origin: 0.5, bold: true, strokeThickness: 4 }).setScrollFactor(0).setDepth(9850);
    const t = txt(this, x, 62, str, 18, color, { origin: 0.5, pixel: true, strokeThickness: 5 }).setScrollFactor(0).setDepth(9850).setScale(1.5);
    this.tweens.add({ targets: t, scale: 1, duration: 180, ease: 'Back.out' });
    this.tweens.add({ targets: [t, k], alpha: 0, duration: 300, delay: 1700, onComplete: () => { t.destroy(); k.destroy(); } });
  },

  updateRings(time) {
    const p = this.player;
    this.rings = this.rings.filter((r) => {
      const k = (time - r.t0) / RING_MS, R = 14 + RING_R * k, col = r.kind === 'gold' ? GOLD : BLUE;
      r.img.clear();
      if (k >= 1) { r.img.destroy(); return false; }
      const a = Math.min(1, (1 - k) * 2.5);
      r.img.lineStyle(7, col, 0.28 * a).strokeEllipse(r.x, r.y, R * 2, R * 1.24).lineStyle(3, col, a).strokeEllipse(r.x, r.y, R * 2, R * 1.24).lineStyle(1, 0xffffff, a).strokeEllipse(r.x, r.y, R * 2 - 4, R * 1.24 - 3);
      if (!r.done && Math.hypot(p.x - r.x, (p.y - r.y) / 0.62) <= R) {
        r.done = true;
        const ok = (r.kind === 'gold') === this.smile.on;
        if (ok) { this.floatText(p.x, p.y - 104, r.kind === 'gold' ? 'ха!' : '...', '#a8e0a0', 10); this.sfx('s_pickup', { volume: 0.4 }); } else this.ringHit(r);
      }
      return true;
    });
  },

  // Перекатом от смеха не увернёшься
  ringHit(r) {
    const d = this.dodging; this.dodging = false; this.invuln = 0;
    this.floatText(this.player.x, this.player.y - 112, r.kind === 'gold' ? JOY.failGold : JOY.failBlue, '#ff8a7a', 10);
    this.hurtPlayer(r.dmg * 1.3, null);
    this.dodging = d;
  },

  // ---------- УДАРЫ ----------
  customStrike(e, tg, move, time) {
    if (e.type !== 'inq') return false;
    if (move === 'fan') this.inqFan(e, tg, time);
    else if (move === 'balls') this.inqBalls(e, tg, time);
    else if (move === 'rain') this.inqRain(e, tg, time);
    else if (move === 'happy') this.inqHappy(e, time);
    else if (move === 'dash') this.inqDash(e, tg);
    else if (move === 'whirl') this.inqWhirl(e, time);
    else return false;
    return true;
  },

  // Струя огня: красный сектор на земле, потом пламя
  inqFan(e, tg, time) {
    e.state = 'recover'; e.until = time + 1500;
    const w = { x: e.x, y: e.y - 4, ang: Phaser.Math.Angle.Between(e.x, e.y, tg.x, tg.y), ...FAN };
    const g = this.add.graphics().setDepth(-3); drawCone(g, w, 0xff4030, 0.28);
    const wait = 420 * (e.windMul || 1);
    this.time.delayedCall(wait, () => {
      g.destroy();
      if (!e.active || e.hp <= 0) return;
      this.sfx('s_fire', { volume: 0.7, rate: 1.4 }); this.sfx('s_swing_heavy', { volume: 0.6, rate: 0.7 });
      for (let i = 0; i < 26; i++) {
        const a = w.ang + Phaser.Math.FloatBetween(-w.half, w.half), d = Phaser.Math.Between(60, w.len);
        const f = this.add.image(w.x + Math.cos(a) * 14, w.y - 20, 'glow').setTint(pick([0xffd070, 0xff8a2a, 0xff5a20])).setBlendMode('ADD').setScale(0.25).setDepth(e.y + 30);
        this.tweens.add({ targets: f, x: w.x + Math.cos(a) * d, y: w.y - 12 + Math.sin(a) * d, scale: 0.75, alpha: 0, duration: Phaser.Math.Between(260, 460), onComplete: () => f.destroy() });
      }
      const p = this.player, d = Phaser.Math.Distance.Between(w.x, w.y, p.x, p.y);
      if (d < w.len + 6 && (d < 20 || Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(w.x, w.y, p.x, p.y) - w.ang)) < w.half + 0.05)) this.hurtPlayer(e.dmg * 1.25, e);
      if (e.phase >= 2) this.addPoolJoy(w.x + Math.cos(w.ang) * 100, w.y + Math.sin(w.ang) * 100, 30);
    });
    this.time.delayedCall(wait + 180, () => this.nextStrike(e));
  },

  // приступ смеха мог прервать серию — тогда её не продолжаем
  nextStrike(e) { if (e.active && e.state !== 'laugh' && e.state !== 'intro') this.afterStrike(e, this.time.now); },

  inqBalls(e, tg, time) {
    e.state = 'recover'; e.until = time + 700;
    this.time.delayedCall(150, () => {
      if (!e.active || e.hp <= 0) return;
      this.sfx('s_throw', { volume: 0.7, rate: 0.7 });
      const n = e.phase >= 3 ? 6 : 5, y = e.y - 40, a0 = Phaser.Math.Angle.Between(e.x, y, tg.x, tg.y - 24);
      for (let i = 0; i < n; i++) this.spawnProjectile({ x: e.x, y, ang: a0 + (i - (n - 1) / 2) * 0.24, speed: 165, dmg: e.dmg * 0.7, owner: 'enemy', tex: 'glow', scale: 0.38, add: true, tint: 0xff8a2a, trail: [0xffd070, 0xff6020], life: 2200 });
    });
    this.time.delayedCall(420, () => this.nextStrike(e));
  },

  // Огонь с неба: круг показывает, куда упадёт, потом там горит
  inqRain(e, tg, time) {
    e.state = 'recover'; e.until = time + 900;
    this.fireRain(e, tg, e.phase >= 3 ? 7 : 5, 110);
    this.time.delayedCall(650, () => this.nextStrike(e));
  },

  fireRain(e, tg, n, spread) {
    for (let k = 0; k < n; k++) {
      const s = { x: tg.x + (k ? Phaser.Math.Between(-spread, spread) : 0), y: tg.y + (k ? Phaser.Math.Between(-spread * 0.6, spread * 0.6) : 0) };
      const mark = this.add.ellipse(s.x, s.y, 58, 27, 0xff5a4a, 0.25).setStrokeStyle(1, 0xff8a7a, 0.9).setDepth(-3);
      const ball = this.add.image(s.x, s.y - 180, 'glow').setTint(0xff9a3a).setScale(0.55).setBlendMode('ADD').setDepth(9000).setAlpha(0);
      this.tweens.add({ targets: ball, y: s.y, alpha: 1, duration: 900, delay: k * 110, ease: 'Quad.in', onComplete: () => {
        ball.destroy(); mark.destroy();
        if (!e.active || e.hp <= 0 || this.dead) return;
        if (((this.player.x - s.x) / 32) ** 2 + ((this.player.y - s.y) / 16) ** 2 < 1) this.hurtPlayer(e.dmg, null);
        this.burst(s.x, s.y - 4, 10); this.sfx('s_hit', { volume: 0.4, rate: 0.6 });
        this.addPoolJoy(s.x, s.y, 25);
      } });
    }
  },

  // Рывок сквозь героя: полоса на земле, потом он пролетает по ней и оставляет огонь. Уходи вбок или перекатом.
  inqDash(e, tg) {
    e.state = 'dash'; e.setVelocity(0);
    const x0 = e.x, y0 = e.y, a = Phaser.Math.Angle.Between(x0, y0, tg.x, tg.y);
    const g = this.add.graphics({ x: x0, y: y0 }).setRotation(a).setDepth(-3);
    g.fillStyle(0xff4030, 0.26).fillRect(0, -DASH.r * 0.6, DASH.len, DASH.r * 1.2).lineStyle(1, 0xff7060, 0.8).strokeRect(0, -DASH.r * 0.6, DASH.len, DASH.r * 1.2);
    e.setFlipX(tg.x < x0);
    this.time.delayedCall(560 * (e.windMul || 1), () => {
      g.destroy();
      if (!e.active || e.hp <= 0) return;
      this.sfx('s_swing_heavy', { volume: 0.9, rate: 0.7 }); this.sfx('s_fire', { volume: 0.6, rate: 1.5 });
      let hit = false, dropped = 0;
      this.tweens.addCounter({ from: 0, to: 1, duration: DASH.ms, onUpdate: (tw) => {
        if (!e.active || e.hp <= 0) return;
        const t = tw.getValue(), p = this.player;
        e.setPosition(x0 + Math.cos(a) * DASH.len * t, y0 + Math.sin(a) * DASH.len * t); this.keepInside(e);
        if (!hit && Phaser.Math.Distance.Between(e.x, e.y, p.x, p.y) < DASH.r) { hit = true; this.hurtPlayer(e.dmg * 1.2, e); }
        if (t > (dropped + 1) * 0.3 && dropped < 3) { dropped++; this.addPoolJoy(e.x, e.y, 20); }
      }, onComplete: () => {
        if (!e.active || e.hp <= 0) return;
        e.state = 'recover'; e.until = this.time.now + 700;
        this.nextStrike(e);
      } });
    });
  },

  // Огненная карусель: шары разлетаются во все стороны, каждый залп повёрнут. Стой между лучами.
  inqWhirl(e, time) {
    const volleys = e.phase >= 3 ? 5 : 4, rays = 9, turn = Math.random() < 0.5 ? 0.23 : -0.23, a0 = Math.random() * Math.PI;
    e.state = 'recover'; e.until = time + 400 + volleys * 300;
    this.sfx('s_laugh', { volume: 0.6, rate: 1.25 });
    for (let v = 0; v < volleys; v++) this.time.delayedCall(200 + v * 300, () => {
      if (!e.active || e.hp <= 0 || this.dead) return;
      this.sfx('s_throw', { volume: 0.5, rate: 0.8 });
      for (let i = 0; i < rays; i++) this.spawnProjectile({ x: e.x, y: e.y - 40, ang: a0 + v * turn + (i / rays) * Math.PI * 2, speed: 125, dmg: e.dmg * 0.65, owner: 'enemy', tex: 'glow', scale: 0.34, add: true, tint: 0xffb040, trail: [0xffe080, 0xff8020], life: 2600 });
    });
    this.time.delayedCall(300 + volleys * 300, () => this.nextStrike(e));
  },

  inqHappy(e, time) {
    e.state = 'recover'; e.until = time + 900;
    this.sfx('s_laugh', { volume: 0.6, rate: 1.4 });
    const alive = this.enemies.getChildren().filter((k) => k.add && k.active).length;
    for (let k = 0; k < Math.min(2, (e.phase >= 3 ? 4 : 3) - alive); k++) {
      const a = Math.random() * Math.PI * 2, h = this.spawnEnemy('happy', C.x + Math.cos(a) * RX * 0.9 * this.arenaK, C.y + Math.sin(a) * RY * 0.9 * this.arenaK);
      h.add = true; h.hp = h.maxHp = Math.round(h.maxHp * 0.7); h.sight = 900; h.state = 'chase'; h.target = this.player;
      this.masks.add(h); this.burst(h.x, h.y - 20, 12, [0xf0c850, 0xffffff]);
    }
    this.time.delayedCall(300, () => this.nextStrike(e));
  },

  addPoolJoy(x, y, r) {
    const img = this.add.ellipse(x, y, r * 2, r * 0.95, 0xff6a20, 0.4).setStrokeStyle(1, 0xffb050, 0.8).setDepth(-3);
    const fx = this.add.particles(x, y, 'px', { x: { min: -r * 0.8, max: r * 0.8 }, y: { min: -r * 0.3, max: r * 0.3 }, speedY: { min: -36, max: -12 }, lifespan: 520, scale: { start: 1.8, end: 0 }, tint: [0xffe080, 0xff9030, 0xff5020], blendMode: 'ADD', frequency: 45 }).setDepth(y);
    this.rotPools.push({ x, y, r, until: this.time.now + 5000, tick: 0, img, fx });
  },

  updatePoolsJoy(time) {
    const p = this.player;
    this.rotPools = this.rotPools.filter((o) => {
      if (time > o.until) { o.fx.stop(); this.tweens.add({ targets: o.img, alpha: 0, duration: 400, onComplete: () => { o.img.destroy(); o.fx.destroy(); } }); return false; }
      if (time > o.tick && ((p.x - o.x) / o.r) ** 2 + ((p.y - o.y) / (o.r * 0.48)) ** 2 < 1) { o.tick = time + 600; this.hurtPlayer(4, null); }
      return true;
    });
  },

  clearPoolsJoy() { this.rotPools.forEach((o) => { o.img.destroy(); o.fx.destroy(); }); this.rotPools = []; },

  // ---------- ФИНАЛ ----------
  inqDead(e) {
    e.fire.stop();
    this.busy = true; this.boss = null;
    this.clearPoolsJoy(); this.rings.forEach((r) => r.img.destroy()); this.rings = [];
    this.enemies.getChildren().filter((k) => k !== e).slice().forEach((k) => this.killEnemy(k, 0));
    this.time.delayedCall(0, () => this.projectiles.forEach((pr) => { if (!pr.dead) this.endProjectile(pr, true); }));
    this.arena?.stop();
    this.clearAnnounce?.();
    this.time.delayedCall(1800, () => this.playScript(JOY.dead, () => {
      this.saveData.flags.inqDone = true; save(this.saveData);
      this.philosophyCard(JOY.phrase, () => this.startFinale());
    }, true));
  },
};
