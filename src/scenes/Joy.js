import Phaser from 'phaser';
import { CityScene } from './City.js';
import { save } from '../systems/save.js';
import { Smile, Masks } from '../systems/smile.js';
import { drawCone, sees, turn } from '../systems/sight.js';
import { JOY, OVERSEER } from '../data/joyTexts.js';
import { JoyRevoltMixin } from './joyRevolt.js';
import { JoyBossMixin } from './joyBoss.js';

// Глава VIII: Остенград, где запрещено грустить. Тот же город, но с масками, гирляндами и надзирателями.
//  smile  — дойти до площади: попал в поле зрения — улыбайся (держи E), щёки устают;
//  revolt — бунт на базаре, три баррикады (joyRevolt.js);
//  boss   — Инквизитор Счастья на ровной площади (joyBoss.js).
const SIGHT = { len: 128, half: 0.44 };
const SPOT_S = 0.6;                       // сколько секунд без улыбки в поле зрения до тревоги
const GATE_X = 430;                       // шлагбаум с проверкой улыбок
const LOOKS = [1300, 2000, 2700, 3200];   // сколько мс длится каждая проверка
export const CENTER = { x: 800, y: 600 };
const pick = (a) => Phaser.Utils.Array.GetRandom(a);

export class JoyScene extends CityScene {
  constructor() { super('Joy'); }

  init(data) {
    super.init(data);
    const f = this.saveData.flags;
    this.act = !f.smileDone ? 'smile' : !f.revoltDone ? 'revolt' : 'boss';
    this.guards = []; this.criers = []; this.folk = []; this.alarm = false; this.fails = 0; this.graceUntil = 0;
    this.check = null; this.checkDone = false; this.scened = false;
    this.initRevolt(); this.initBoss();
  }

  spawnPoint() { return this.act === 'smile' ? { x: 70, y: this.L.cross[0] } : { x: 800, y: 690 }; }
  respawnPoint() { return this.act === 'smile' ? { x: this.checkDone ? GATE_X + 40 : 70, y: 820 } : { x: 800, y: 690 }; }
  calmMusic() { return this.act === 'smile' ? 'm_joy' : this.act === 'boss' ? null : 'm_city'; }

  mapMarkers() {
    const m = [{ id: 'stage', x: CENTER.x, y: CENTER.y + 60, label: 'Площадь', color: '#ffe0a0' }];
    if (this.act === 'smile') m.push({ id: 'toForest', x: 10, y: this.L.cross[0], label: '← Лес Хмарь', color: '#a8e0a0' });
    const b = this.raidTarget();
    if (b) m.push({ id: 'raid', x: b.x, y: b.y, label: 'Баррикада', color: '#ff9a6a' });
    if (this.boss?.active) m.push({ id: 'inq', x: this.boss.x, y: this.boss.y, label: 'Инквизитор', color: '#ffd060' });
    return m;
  }

  // ---------- МИР ----------
  buildWorld() {
    super.buildWorld();
    // обычных городских выходов и колодца сейчас нет
    this.interactables.forEach((i) => i.label.destroy());
    this.interactables = []; this.exits = [];
    if (this.act === 'smile') {
      this.addExit(0, this.L.cross[0] - 50, 14, 100, () => this.leaveTo('Forest', { entry: 'city' }));
      this.addInteractable(40, this.L.cross[0], 60, '← Лес Хмарь', '#a8e0a0', () => {}, -50);
    }
    this.dressUp();
    this.buildTribune();
    if (this.act === 'smile') this.buildFences();
    this.decalsUp = this.add.graphics().setDepth(-6);   // поля зрения — на земле, под людьми
  }

  // Гирлянды между фонарями и листовки на домах
  dressUp() {
    const g = this.add.graphics().setDepth(5850), L = this.L;
    const cols = [0xe05050, 0xf0c040, 0x60b070, 0x6090d0, 0xe080b0];
    const garland = (a, b, sag) => {
      const at = (t) => ({ x: Phaser.Math.Linear(a.x, b.x, t), y: Phaser.Math.Linear(a.y, b.y, t) + Math.sin(t * Math.PI) * sag });
      const n = Math.round(Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y) / 11);
      g.lineStyle(1, 0x2a2030, 1).beginPath();
      for (let i = 0; i <= n; i++) { const p = at(i / n); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); }
      g.strokePath();
      for (let i = 1; i < n; i++) { const p = at(i / n); g.fillStyle(cols[i % cols.length], 1).fillTriangle(p.x - 3, p.y, p.x + 3, p.y, p.x, p.y + 6); }
    };
    const street = L.lamps.filter((l) => l.y === 766 || l.y === 874).sort((a, b) => a.x - b.x);
    street.slice(1).forEach((l, i) => garland({ x: street[i].x, y: street[i].y - 44 }, { x: l.x, y: l.y - 44 }, 12));
    L.houses.forEach((h, i) => {
      if (i % 2) return;
      this.add.image(h.x + (i % 4 ? 22 : -24), h.y - 16, 'joy_poster').setDepth(h.y + 1).setAngle(i % 3 ? -4 : 3);
    });
  }

  // Помост вместо колодца: отсюда вещает Инквизитор
  buildTribune() {
    const w = this.solids.find((s) => s.x === this.L.well[0] && s.y === this.L.well[1]);
    this.obstacles.remove(w.block, true, true); w.objs.forEach((o) => o.destroy());
    this.solids = this.solids.filter((s) => s !== w);
    const { x, y } = CENTER, g = this.add.graphics().setDepth(y - 20);
    g.fillStyle(0x000000, 0.35).fillEllipse(x, y + 14, 150, 26);
    g.fillStyle(0x3a2618).fillRect(x - 64, y - 6, 128, 18);
    for (let i = 0; i < 8; i++) g.fillStyle(i % 2 ? 0x4a3220 : 0x553a26).fillRect(x - 64 + i * 16, y - 6, 15, 18);
    g.fillStyle(0x7a5636).fillRect(x - 68, y - 34, 136, 29);
    for (let i = 0; i < 4; i++) g.fillStyle(0x5a3e28).fillRect(x - 68, y - 28 + i * 7, 136, 1);
    g.fillStyle(0xf0c040).fillRect(x - 68, y - 6, 136, 2);
    for (let i = 0; i < 9; i++) g.fillStyle(i % 2 ? 0xc03040 : 0xf0e0c0).fillTriangle(x - 68 + i * 15, y - 4, x - 53 + i * 15, y - 4, x - 60 + i * 15, y + 7);
    this.solids.push({ x, y, block: this.addBlock(x, y - 8, 132, 34), objs: [g] });
  }

  // Праздничное ограждение: с улицы не свернуть, пока не дошёл до площади
  buildFences() {
    const g = this.add.graphics().setDepth(5);
    const rope = (x1, y1, x2, y2) => {
      const n = Math.max(1, Math.round(Phaser.Math.Distance.Between(x1, y1, x2, y2) / 34));
      for (let i = 0; i <= n; i++) {
        const x = Phaser.Math.Linear(x1, x2, i / n), y = Phaser.Math.Linear(y1, y2, i / n);
        g.fillStyle(0x2a1c14).fillRect(x - 2, y - 17, 4, 18).fillStyle(0xe8b840).fillRect(x - 2, y - 18, 4, 3);
        if (i < n) { const x3 = Phaser.Math.Linear(x1, x2, (i + 1) / n), y3 = Phaser.Math.Linear(y1, y2, (i + 1) / n); g.lineStyle(2, i % 2 ? 0xd04050 : 0xf0d8a0, 1).lineBetween(x, y - 13, (x + x3) / 2, (y + y3) / 2 - 9).lineBetween((x + x3) / 2, (y + y3) / 2 - 9, x3, y3 - 13); }
      }
      this.addBlock((x1 + x2) / 2, (y1 + y2) / 2, Math.max(8, Math.abs(x2 - x1)), Math.max(8, Math.abs(y2 - y1)));
    };
    rope(0, 762, 742, 762); rope(0, 884, 940, 884); rope(940, 762, 940, 884); rope(858, 762, 940, 762);
    // шлагбаум
    this.barrier = this.add.graphics().setDepth(880);
    for (let i = 0; i < 9; i++) this.barrier.fillStyle(i % 2 ? 0xd04050 : 0xf0e0c0).fillRect(-3, i * 12, 6, 12);
    this.barrier.setPosition(GATE_X, 768);
    this.barrierBlock = this.addBlock(GATE_X, 820, 8, 120);
  }

  buildAtmosphere() {
    super.buildAtmosphere();
    this.smile = new Smile(this);
  }

  // ---------- ЖИТЕЛИ ----------
  spawnEnemies() {
    this.masks = new Masks(this);
    if (this.act === 'smile') return this.spawnSmileAct();
    this.spawnRevoltFolk();
    if (this.act === 'revolt') this.buildBarricades();
  }

  citizen(key, x, y, tint, opts = {}) {
    const s = this.addNpc(key, x, y, opts);
    if (tint) s.setTint(tint);
    s.body.checkCollision.none = true;
    this.folk.push(s);
    return s;
  }

  spawnSmileAct() {
    const keys = ['merchant', 'crazy', 'guard', 'hermit', 'marishka'], tints = [0xc8d8e8, 0xe8d0c0, 0xd0e8c8, 0xe0c8e0, 0xf0e8c8];
    // прохожие в масках
    [[210, 786], [300, 866], [392, 780], [540, 782], [590, 864], [690, 866], [905, 800], [890, 850]].forEach(([x, y], i) =>
      this.masks.add(this.citizen(keys[i % 5], x, y, tints[(i * 2) % 5], { wander: i % 3 ? 0 : 24, flip: i % 2 === 0 })));
    this.merchantSpots.forEach((sp) => this.masks.add(this.citizen('merchant', sp.x, sp.y, 0xe8e0c8, { flip: sp.x > CENTER.x })));
    // толпа у помоста
    for (let i = 0; i < 9; i++) {
      const a = 0.5 + (i / 8) * (Math.PI - 1), x = CENTER.x + Math.cos(a) * 118, y = CENTER.y + 22 + Math.sin(a) * 46;
      if (Math.abs(x - CENTER.x) > 26) this.masks.add(this.citizen(keys[(i * 3) % 5], x, y, tints[i % 5], { flip: x > CENTER.x }));
    }
    // плачут — маски съехали
    this.criers = [[478, 868], [648, 784]].map(([x, y], i) => {
      const s = this.citizen(i ? 'marishka' : 'merchant', x, y, 0xa8b8d8);
      this.add.particles(x, y - 46, 'px', { speedX: { min: -16, max: 16 }, speedY: { min: -14, max: 0 }, gravityY: 120, lifespan: 700, frequency: 130, scale: { start: 1.2, end: 0.6 }, tint: 0x90c8ff }).setDepth(y + 1);
      return s;
    });
    // надзиратели: ходят туда-сюда и смотрят, куда идут
    [[[190, 800], [360, 800]], [[360, 846], [170, 846]], [[470, 806], [650, 806]], [[720, 846], [530, 846]], [[800, 690], [800, 846]]].forEach((path) => this.addGuard(path));
    this.checker = this.addGuard([[GATE_X - 26, 812]]); this.checker.ang = Math.PI; this.checker.s.setFlipX(true); this.checker.still = true;
    // Инквизитор на помосте
    this.inq = this.addNpc('inquisitor', CENTER.x, CENTER.y - 12, {});
    this.inq.body.checkCollision.none = true;
    this.prisoners = [this.addNpc('marishka', CENTER.x - 46, CENTER.y - 10), this.addNpc('crazy', CENTER.x + 46, CENTER.y - 10, { flip: true })];
    this.prisoners.forEach((s) => { s.body.checkCollision.none = true; });
  }

  addGuard(path) {
    const s = this.addNpc('guard', path[0][0], path[0][1], { follow: true }).setTint(0xffe0a0);
    s.body.checkCollision.none = true;
    this.masks.add(s);
    const g = { s, path, i: path.length > 1 ? 1 : 0, wait: 0, ang: path.length > 1 ? Phaser.Math.Angle.Between(...path[0], ...path[1]) : 0, sus: 0, ...SIGHT, get x() { return s.x; }, get y() { return s.y - 4; } };
    this.guards.push(g);
    return g;
  }

  onEnter() {
    const f = this.saveData.flags;
    if (f.smileDone && !f.houseDone) return this.leaveTo('JoyHouse', { entry: 'joy' });   // закрыли вкладку между речью и Домом
    if (this.act === 'revolt') return this.startRevolt();
    if (this.act === 'boss') return this.startInquisitor(true);
    this.playScript(this.entry === 'forest' && !this.registry.get('joySeen') ? JOY.arrive : JOY.again, () => this.announce(...JOY.rule));
    this.registry.set('joySeen', true);
  }

  // ---------- КАДР ----------
  updateWorld(time, delta) {
    const cam = this.cameras.main, dt = Math.min(delta, 100) / 1000;
    this.mist.tilePositionX = cam.scrollX * 1.1 + time * 0.008; this.mist.tilePositionY = cam.scrollY * 1.1;
    this.crowd.setVolume(0);
    this.masks.update();
    if (this.dead || this.leaving) { this.smile.update(time, dt, { active: false }); return; }
    if (this.act === 'smile') return this.updateSmileAct(time, dt);
    const boss = this.act === 'boss' && !!this.boss?.active;
    this.smile.update(time, dt, { active: boss });
    if (this.act === 'revolt') this.updateRevolt(time, dt);
    else this.updateBoss(time, dt);
  }

  // Когда скалишься, быстро не походишь
  updatePlayer(time, dt) {
    super.updatePlayer(time, dt);
    if (this.smile?.on && !this.dodging && time > this.lungeUntil) this.player.body.velocity.scale(0.75);
  }

  updateSmileAct(time, dt) {
    const p = this.player, talk = this.dialogue.active, dist = (o) => Phaser.Math.Distance.Between(p.x, p.y, o.x, o.y);
    const crier = this.criers.find((c) => dist(c) < 84);
    this.smile.update(time, dt, { active: !this.alarm && !this.scened, drain: crier ? 1.9 : 1 });
    this.decalsUp.clear();
    if (talk || this.scened) { this.guards.forEach((g) => { g.s.setVelocity(0); this.loco(g.s, false); }); return; }

    if (time > (this.nextJoke || 0)) {
      const near = this.folk.filter((s) => dist(s) < 110), s = pick(near);
      if (s && this.ambientSay(s, this.criers.includes(s) ? pick(JOY.cry) : pick(JOY.citizens), this.criers.includes(s) ? '#a0c8ff' : '#ffe0a0')) this.nextJoke = time + 6500;
    }
    if (crier && !this.cryTold) { this.cryTold = true; this.floatText(crier.x, crier.y - 84, JOY.cryHint, '#a0c8ff', 9); }

    this.updateGuards(time, dt);
    if (!this.checkDone && !this.check && !this.alarm && p.x > GATE_X - 92) this.startCheck();
    if (this.check) this.updateCheck(time, dt);
    if (!this.alarm && p.y < 712 && Math.abs(p.x - CENTER.x) < 90) this.stageScene();
  }

  updateGuards(time, dt) {
    const p = this.player;
    for (const g of this.guards) {
      const s = g.s;
      if (this.alarm) { s.setVelocity(0); this.loco(s, false); g.sus = 0; continue; }
      if (g.path.length > 1) {
        const [tx, ty] = g.path[g.i], d = Phaser.Math.Distance.Between(s.x, s.y, tx, ty);
        const want = Phaser.Math.Angle.Between(s.x, s.y, tx, ty);
        if (d < 4) { if (!g.wait) g.wait = time + 900; s.setVelocity(0); if (time > g.wait) { g.wait = 0; g.i = (g.i + 1) % g.path.length; } }
        else {
          g.ang = turn(g.ang, want, 3.2 * dt);
          if (Math.abs(Phaser.Math.Angle.Wrap(want - g.ang)) < 0.5) this.physics.moveTo(s, tx, ty, 36); else s.setVelocity(0);   // сначала повернулся, потом пошёл
        }
        s.setFlipX(Math.cos(g.ang) < 0);
        this.loco(s, s.body.velocity.lengthSq() > 4);
      }
      const off = this.check ? g !== this.checker : g.still;   // во время проверки смотрит только проверяющий
      if (off) { g.sus = 0; continue; }
      const looking = g !== this.checker || this.check.phase === 'look';
      const inView = looking && time > this.graceUntil && sees(g, p.x, p.y);
      const bad = inView && !this.smile.on && !(g === this.checker && time < this.check.grace);
      g.sus = Phaser.Math.Clamp(g.sus + (bad ? dt / SPOT_S : -dt * 0.5), 0, 1);
      drawCone(this.decalsUp, g, bad ? 0xff4030 : inView ? 0x80e070 : 0xffd860, looking ? (bad ? 0.34 : 0.2) : 0.05);
      if (g.sus > 0) {
        this.decalsUp.fillStyle(0x0e0c12, 1).fillRect(s.x - 13, s.y + 5, 26, 5);
        this.decalsUp.fillStyle(0xff4030, 1).fillRect(s.x - 12, s.y + 6, 24 * g.sus, 3);
      }
      if (g.sus >= 1) { this.raiseAlarm(g); return; }
    }
  }

  // Поймали без улыбки: свисток и драка. С каждым разом стражи больше.
  raiseAlarm(g) {
    this.alarm = true; this.busy = false; this.check = null;
    this.guards.forEach((k) => { k.sus = 0; });
    this.sfx('s_alarm', { volume: 0.8 });
    this.cameras.main.shake(200, 0.006);
    this.say(g.s, pick(JOY.spotted), '#ff8070');
    if (!this.fails) this.announce(...JOY.spottedHint);
    const n = Math.min(4, 2 + this.fails++);
    for (let i = 0; i < n; i++) {
      const e = this.spawnEnemy(i === 3 ? 'archer' : 'soldier', Phaser.Math.Clamp(g.s.x + (i % 2 ? 46 : -46), 30, 920), 800 + (i % 3) * 28);
      e.state = 'chase'; e.target = this.player; e.sight = 900; e.alarm = true;
    }
  }

  exitLocked() { return this.alarm; }

  onKill(e) {
    if (e.raid) return this.onRaidKill(e);
    if (e.type === 'inq') return this.inqDead(e);
    if (!e.alarm || this.enemies.getChildren().some((k) => k !== e && k.alarm && k.active)) return;
    this.endAlarm();
    this.time.delayedCall(700, () => !this.dead && this.ambientSay(pick(this.companions), pick(JOY.calm)));
  }

  endAlarm() { this.alarm = false; this.graceUntil = this.time.now + 3000; this.smile.v = 100; }

  // ---------- ПРОВЕРКА УЛЫБОК ----------
  startCheck() {
    this.check = { i: 0, phase: 'wait', until: this.time.now + 600, grace: 0 };
    this.busy = true; this.smile.v = 100;
    this.checker.ang = Phaser.Math.Angle.Between(this.checker.x, this.checker.y, this.player.x, this.player.y);
    this.checker.len = 170;
    this.dialogue.show(OVERSEER, [JOY.check.start]);
  }

  updateCheck(time) {
    const c = this.check, g = this.checker, p = this.player;
    if (time < c.until) return;
    if (c.phase === 'warn') {   // короткое «!» — и он уже смотрит
      c.phase = 'look'; c.until = time + LOOKS[c.i]; c.grace = time + 280;
      g.ang = Phaser.Math.Angle.Between(g.x, g.y, p.x, p.y); g.s.setFlipX(true);
      this.say(g.s, JOY.check.look[c.i], '#ff9070');
      this.sfx('s_click', { volume: 0.8 });
      return;
    }
    if (c.phase === 'look') c.i++;
    if (c.i >= LOOKS.length) return this.passCheck();
    if (c.phase === 'away') { c.phase = 'warn'; c.until = time + 420; this.floatText(g.x, g.s.y - 78, '!', '#ff6a5a', 16); return; }
    c.phase = 'away'; c.until = time + Phaser.Math.Between(1000, 1800);
    g.s.setFlipX(false);
    this.say(g.s, JOY.check.away[c.i], '#ffe0a0');
  }

  passCheck() {
    this.check = null; this.checkDone = true; this.busy = false; this.checker.sus = 0;
    this.checker.s.setFlipX(true);
    this.say(this.checker.s, JOY.check.ok, '#a8e0a0');
    this.sfx('s_door', { volume: 0.7 });
    this.obstacles.remove(this.barrierBlock, true, true);
    this.tweens.add({ targets: this.barrier, scaleY: 0.12, duration: 700, ease: 'Quad.inOut' });
  }

  // ---------- РЕЧЬ ИНКВИЗИТОРА ----------
  stageScene() {
    this.scened = true; this.busy = true;
    this.player.setVelocity(0);
    this.enemies.clear(true, true);
    const cam = this.cameras.main;
    cam.stopFollow(); cam.pan(CENTER.x, CENTER.y + 10, 900, 'Sine.easeInOut');
    this.time.delayedCall(1000, () => {
      this.sfx('s_laugh', { volume: 0.7 });
      this.playScript(JOY.stage, () => {
        this.saveData.flags.smileDone = true; save(this.saveData);
        // сладкий дым
        this.add.particles(CENTER.x, CENTER.y + 60, 'px', { x: { min: -240, max: 240 }, y: { min: -100, max: 90 }, speedY: { min: -30, max: -8 }, lifespan: 1600, scale: { start: 5, end: 14 }, alpha: { start: 0.35, end: 0 }, tint: [0xffe0f0, 0xffd0a0], frequency: 12 }).setDepth(8000);
        this.companions.forEach((c, i) => this.time.delayedCall(300 + i * 400, () => this.oneShot(c, 'dead', { lock: 1e12 })));
        this.time.delayedCall(1200, () => { this.oneShot(this.player, 'dead', { lock: 1e12 }); this.sfx('s_laugh', { volume: 0.9, rate: 0.85 }); });
        this.time.delayedCall(2100, () => this.leaveTo('JoyHouse', { entry: 'joy' }));
      }, true);
    });
  }

  // ---------- СМЕРТЬ ----------
  onRespawn() {
    this.clearEnemies();
    if (this.act === 'smile') { this.endAlarm(); this.check = null; this.busy = false; return; }
    if (this.act === 'revolt') return this.restartWave();
    this.restartBoss();
  }

  // посреди боя спутники не болтают о погоде
  bark(c, kind) { if (kind !== 'idle' || !(this.waveOn || this.boss?.active || this.alarm || this.check)) super.bark(c, kind); }

  // городские сценки (вор, патруль, мужик на базаре) здесь не идут
  onSwing() { return false; }
}

Object.assign(JoyScene.prototype, JoyRevoltMixin, JoyBossMixin);
