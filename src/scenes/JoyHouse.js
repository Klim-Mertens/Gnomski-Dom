import Phaser from 'phaser';
import { FieldScene } from './Field.js';
import { save } from '../systems/save.js';
import { Masks } from '../systems/smile.js';
import { drawCone, sees, turn } from '../systems/sight.js';
import { HOUSE, ORDERLY } from '../data/joyTexts.js';

// Глава VIII, этап 2: побег из Дома Счастья. Герой один и без оружия, по коридорам ходят санитары.
//  попался на глаза — щекочут и возвращают к последней двери; Shift шумит; шкафы прячут (E);
//  Маришка время от времени орёт — успей зажать ей рот (E); мужика можно натравить на санитара (F);
//  вернул оружие и друзей — прорывайся к выходу силой.
// Карта: # стена, . пол, + дверь (E), h шкаф, S/M/K/W — герой, Маришка, мужик, оружие, X — выход.
const MAP = [
  '######################################',
  '#...#h.......#...#.......h#..........#',
  '#...#........#.M.#........#..........#',
  '#...#..####..#...#..####..#..W.......#',
  '#.S.+..####..##+##..####..#..........#',
  '#...#..####.........####..########+###',
  '#####......h........####.............#',
  '#h.........####..........h....####...#',
  '#....####..####..####.........####...#',
  '#....####........####..##+##..####..X#',
  '#....####..h.....####..#...#.........#',
  '#............####......#.K.#...h.....#',
  '#............####......#...#.........#',
  '######################################',
];
const T = 32, COLS = MAP[0].length, ROWS = MAP.length;
const mid = (c, r) => ({ x: (c + 0.5) * T, y: (r + 0.5) * T + 6 });
const find = (ch) => { const r = MAP.findIndex((l) => l.includes(ch)); return mid(MAP[r].indexOf(ch), r); };
const POS = { start: find('S'), mar: find('M'), muz: find('K'), arm: find('W'), exit: find('X') };
// обходы санитаров: клетки; loop — по кругу, иначе туда-обратно; still — стоит на месте и вертит головой
const PATROLS = [
  { path: [[6, 2], [12, 2], [12, 6], [6, 6]], loop: true },
  { path: [[9, 11], [3, 11], [3, 7], [9, 7]], loop: true },
  { path: [[24, 2], [24, 7], [18, 7], [18, 2]], loop: true },
  { path: [[15, 7], [22, 7], [22, 11], [18, 11]] },
  { path: [[34, 6]], still: true },
  { path: [[28, 11], [35, 11], [35, 8], [35, 11], [28, 11], [28, 7]] },
];
const SIGHT = { len: 118, half: 0.42 };
const SPOT_S = 0.5, SPEED = 40;
const YELL_EVERY = [11000, 15000], BREATH_MS = 1700, MUZ_BUSY = 5200, MUZ_REST = 6500;
const FIGHT = [['soldier', 28, 6], ['happy', 30, 11], ['happy', 33, 6], ['soldier', 33, 11], ['happy', 35, 8], ['happy', 28, 11]];
const pick = (a) => Phaser.Utils.Array.GetRandom(a);
const dist = (a, b) => Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);

export class JoyHouseScene extends FieldScene {
  constructor() { super('JoyHouse'); }

  init(data) {
    super.init(data);
    const f = this.saveData.flags;
    this.unarmed = !f.houseArm;
    this.guards = []; this.doors = []; this.closets = []; this.pals = []; this.trail = [];
    this.hidden = null; this.caughtN = 0; this.graceUntil = 0; this.cell = null;
    this.breathAt = 0; this.breathUntil = 0; this.hideAt = 0; this.busyScene = false; this.outing = false; this.muzReadyAt = 0; this.muzJob = null; this.fightOn = false; this.nextHunt = 0;
  }

  checkpoint() { const f = this.saveData.flags; return f.houseArm ? POS.arm : f.houseMuz ? POS.muz : f.houseMar ? POS.mar : POS.start; }
  spawnPoint() { return this.checkpoint(); }
  calmMusic() { return 'm_house'; }
  mapGround() { return 'joyhouse_ground'; }

  mapMarkers() {
    const f = this.saveData.flags, m = [{ id: 'exit', ...POS.exit, label: 'Выход', color: '#a8e0a0' }];
    if (!f.houseMar) m.push({ id: 'mar', ...POS.mar, label: 'Маришка?', color: '#d870a0' });
    if (f.houseMar && !f.houseMuz) m.push({ id: 'muz', ...POS.muz, label: 'Мужик?', color: '#e0b040' });
    if (f.houseMuz && !f.houseArm) m.push({ id: 'arm', ...POS.arm, label: 'Оружие', color: '#9ad0ff' });
    return m;
  }

  // ---------- МИР ----------
  buildWorld() {
    this.worldW = COLS * T; this.worldH = ROWS * T;
    this.grid = MAP.map((l) => [...l].map((c) => c === '#' || c === '+'));
    this.drawGround();
    this.add.image(0, 0, 'joyhouse_ground').setOrigin(0).setDepth(-10);
    // стены: сплошные куски по строкам
    MAP.forEach((l, r) => { for (let c = 0; c < COLS; c++) { if (l[c] !== '#') continue; let e = c; while (l[e + 1] === '#') e++; this.addBlock(((c + e + 1) / 2) * T, (r + 0.5) * T, (e - c + 1) * T, T); c = e; } });
    MAP.forEach((l, r) => [...l].forEach((ch, c) => {
      if (ch === '+') this.addDoor(c, r);
      if (ch === 'h') this.addCloset(c, r);
    }));
    [[8, 6], [15, 6], [22, 1], [3, 9], [15, 10], [25, 7], [35, 7], [31, 11], [30, 2]].forEach(([c, r]) => {
      const p = mid(c, r); this.add.image(p.x, p.y - 20, 'glow').setScale(2.6).setTint(0xffe0a0).setAlpha(0.22).setBlendMode('ADD').setDepth(6100);
    });
    // стойка с оружием и выход
    if (this.unarmed) {
      const g = this.add.graphics().setDepth(POS.arm.y);
      g.fillStyle(0x3a2618).fillRect(POS.arm.x - 24, POS.arm.y - 6, 48, 8).fillStyle(0x5a3e28).fillRect(POS.arm.x - 24, POS.arm.y - 22, 48, 3);
      [[-16, 0xc8ccd8, 26], [0, 0xb07040, 30], [14, 0xe07030, 28]].forEach(([dx, c, h]) => g.fillStyle(c).fillRect(POS.arm.x + dx, POS.arm.y - h, 3, h).fillStyle(0x2a1c14).fillRect(POS.arm.x + dx - 2, POS.arm.y - 9, 7, 2));
      this.rack = g;
      this.armIt = this.addInteractable(POS.arm.x, POS.arm.y, 40, '[E] забрать оружие', '#9ad0ff', () => this.takeArms(), -44);
    }
    this.add.image(POS.exit.x, POS.exit.y - 20, 'glow').setScale(1.4).setTint(0x90ffb0).setAlpha(0.45).setBlendMode('ADD').setDepth(6100);
    this.addExit(POS.exit.x - 8, POS.exit.y - 18, 30, 34, () => this.tryExit());
    this.cones = this.add.graphics().setDepth(-6);
    this.fx = this.add.graphics().setDepth(9300);
  }

  drawGround() {
    if (this.textures.exists('joyhouse_ground')) return;
    const g = this.add.graphics(), rnd = new Phaser.Math.RandomDataGenerator(['joy']);
    const wall = (c, r) => !MAP[r] || MAP[r][c] === undefined || MAP[r][c] === '#';
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const x = c * T, y = r * T;
      if (wall(c, r)) {
        g.fillStyle(0x1c1520).fillRect(x, y, T, T);
        // светлая кромка там, где стена граничит с полом: сразу видно, где пройти нельзя
        g.fillStyle(0x6a5a3c);
        if (!wall(c, r - 1)) g.fillRect(x, y, T, 2);
        if (!wall(c - 1, r)) g.fillRect(x, y, 2, T);
        if (!wall(c + 1, r)) g.fillRect(x + T - 2, y, 2, T);
        if (r + 1 < ROWS && !wall(c, r + 1)) {   // лицевая сторона стены: жёлтая штукатурка, панель, плинтус
          g.fillStyle(0xb89a4c).fillRect(x, y + 6, T, 14).fillStyle(0xd0b260).fillRect(x, y + 6, T, 3).fillStyle(0x7a8a5a).fillRect(x, y + 20, T, 9).fillStyle(0x3a3028).fillRect(x, y + 29, T, 3);
          if ((c * 7 + r * 3) % 5 === 0) {        // нарисованные улыбки
            g.fillStyle(0x7a1420).fillCircle(x + 16, y + 14, 6).fillStyle(0xd0b260).fillCircle(x + 16, y + 13, 5).fillStyle(0x7a1420).fillRect(x + 13, y + 11, 2, 2).fillRect(x + 17, y + 11, 2, 2).fillRect(x + 13, y + 15, 6, 1).fillRect(x + 12, y + 14, 1, 1).fillRect(x + 19, y + 14, 1, 1);
            if (c % 2) g.fillStyle(0x7a1420, 0.8).fillRect(x + 13, y + 16, 1, rnd.between(4, 11)).fillRect(x + 18, y + 16, 1, rnd.between(3, 8));
          }
        }
      } else {
        const v = rnd.between(-5, 5), base = (c + r) % 2 ? [122, 116, 104] : [104, 98, 92];
        g.fillStyle(Phaser.Display.Color.GetColor(base[0] + v, base[1] + v, base[2] + v)).fillRect(x, y, T, T);
        g.fillStyle(0x000000, 0.18).fillRect(x, y + T - 1, T, 1).fillRect(x + T - 1, y, 1, T);
        if (wall(c, r - 1)) g.fillStyle(0x000000, 0.25).fillRect(x, y, T, 7);
        if (rnd.frac() < 0.06) g.fillStyle(0x4a1418, 0.35).fillEllipse(x + 14, y + 16, rnd.between(8, 20), rnd.between(4, 9));
        if (rnd.frac() < 0.05) g.fillStyle(0xf0ece0, 0.7).fillEllipse(x + rnd.between(6, 24), y + rnd.between(8, 24), 7, 2);   // перья
      }
    }
    // коврики у входов в палаты и зелёный коврик выхода
    const ex = POS.exit; g.fillStyle(0x3a6a48).fillRect(ex.x - 14, ex.y - 12, 28, 18).fillStyle(0x70b080).fillRect(ex.x - 12, ex.y - 10, 24, 2);
    g.generateTexture('joyhouse_ground', COLS * T, ROWS * T); g.destroy();
  }

  addDoor(c, r) {
    const p = mid(c, r), side = MAP[r][c - 1] !== '#';    // проход вбок (комната героя) или вверх-вниз
    const g = this.add.graphics().setDepth(p.y + (side ? 8 : 4));
    g.fillStyle(0x2a1a12).fillRect(c * T, r * T + 2, T, T - 2).fillStyle(0x8a5a34).fillRect(c * T + 3, r * T + 4, T - 6, T - 6);
    g.fillStyle(0x6a4224).fillRect(c * T + 6, r * T + 8, T - 12, 9).fillStyle(0xf0c850).fillCircle(c * T + 16, r * T + 12, 4).fillStyle(0x2a1a12).fillRect(c * T + 14, r * T + 11, 1, 1).fillRect(c * T + 17, r * T + 11, 1, 1).fillRect(c * T + 14, r * T + 13, 4, 1);
    const d = { c, r, x: p.x, y: p.y, g, open: false, block: this.addBlock((c + 0.5) * T, (r + 0.5) * T, T, T) };
    d.it = this.addInteractable(p.x, p.y, 40, HOUSE.open, '#e8dccc', () => this.openDoor(d), -34);
    this.doors.push(d);
  }

  openDoor(d, silent = false) {
    if (d.open) return;
    d.open = true; this.grid[d.r][d.c] = false;
    this.obstacles.remove(d.block, true, true);
    this.dropIt(d.it);
    this.tweens.add({ targets: d.g, alpha: 0, duration: 250, onComplete: () => d.g.destroy() });
    if (!silent) this.sfx('s_door', { volume: 0.45, rate: 1.3 });
  }

  dropIt(it) { this.interactables = this.interactables.filter((i) => i !== it); it.label.destroy(); if (this.nearest === it) this.nearest = null; }

  addCloset(c, r) {
    if (!this.textures.exists('closet')) {
      const g = this.add.graphics();
      g.fillStyle(0x140c0a).fillRect(0, 0, 28, 46).fillStyle(0x6a4a30).fillRect(1, 1, 26, 43).fillStyle(0x7e5a3a).fillRect(3, 4, 10, 37).fillRect(15, 4, 10, 37);
      g.fillStyle(0x140c0a).fillRect(13, 4, 2, 37).fillStyle(0xf0c850).fillRect(11, 22, 2, 3).fillRect(15, 22, 2, 3);
      for (let i = 0; i < 4; i++) g.fillStyle(0x3a2618).fillRect(5, 8 + i * 3, 6, 1).fillRect(17, 8 + i * 3, 6, 1);
      g.generateTexture('closet', 28, 46); g.destroy();
    }
    const x = (c + 0.5) * T, y = r * T + 20, img = this.add.image(x, y, 'closet').setOrigin(0.5, 1).setDepth(y);
    const k = { x, y: y + 14, img };
    k.it = this.addInteractable(x, y + 12, 34, HOUSE.hide, '#a8e0a0', () => this.toggleHide(k), -50);
    this.closets.push(k);
    this.addBlock(x, y - 6, 24, 10);
  }

  wallAt = (x, y) => { const r = Math.floor((y - 2) / T), c = Math.floor(x / T); return !this.grid[r] || this.grid[r][c] !== false; };

  // Путь по клеткам (поиск в ширину): куда санитару идти на шум, а мужику — к санитару
  pathTo(a, b) {
    const cell = (p) => [Phaser.Math.Clamp(Math.floor(p.x / T), 0, COLS - 1), Phaser.Math.Clamp(Math.floor((p.y - 6) / T), 0, ROWS - 1)];
    const [sc, sr] = cell(a), [gc, gr] = cell(b), key = (c, r) => r * COLS + c;
    const prev = new Map([[key(sc, sr), -1]]), q = [[sc, sr]];
    while (q.length) {
      const [c, r] = q.shift();
      if (c === gc && r === gr) break;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = key(c + dc, r + dr);
        if (this.grid[r + dr]?.[c + dc] === false && !prev.has(k)) { prev.set(k, key(c, r)); q.push([c + dc, r + dr]); }
      }
    }
    if (!prev.has(key(gc, gr))) return [];
    const out = [];
    for (let k = key(gc, gr); k !== -1; k = prev.get(k)) out.unshift(mid(k % COLS, Math.floor(k / COLS)));
    return out.slice(1);
  }

  // ---------- ЛЮДИ ----------
  makeCompanions(sp) { return this.unarmed ? [] : super.makeCompanions(sp); }

  spawnEnemies() {
    const f = this.saveData.flags;
    this.masks = new Masks(this);
    this.mar = this.addNpc('marishka', POS.mar.x, POS.mar.y, { follow: true });
    this.muz = this.addNpc('crazy', POS.muz.x, POS.muz.y, { follow: true });
    [this.mar, this.muz].forEach((s) => { s.body.checkCollision.none = true; });
    if (f.houseMar) this.joinPal(this.mar); else this.marIt = this.addInteractable(POS.mar.x, POS.mar.y, 44, '[E] Маришка', '#d870a0', () => this.freeMar(), -76);
    if (f.houseMuz) this.joinPal(this.muz); else this.muzIt = this.addInteractable(POS.muz.x, POS.muz.y, 44, '[E] мужик', '#e0b040', () => this.freeMuz(), -76);
    if (this.unarmed) {
      this.friends = ['valder', 'edrik', 'yarka'].filter((id) => id !== this.heroId).map((id, i) => { const s = this.addNpc(this.skinOf(id), POS.arm.x + 60 + i * 46, POS.arm.y + 4, { flip: true }); s.body.checkCollision.none = true; return s; });
      PATROLS.forEach((p) => this.addGuard(p));
    }
    // двери, которые уже пройдены
    const c = this.checkpoint();
    if (c !== POS.start) this.doors.forEach((d) => { if (d.c === 4 || (f.houseMar && d.r === 4) || (f.houseMuz && d.r === 9) || (f.houseArm && d.r === 5)) this.openDoorLater(d); });
  }

  openDoorLater(d) { this.time.delayedCall(0, () => this.openDoor(d, true)); }

  addGuard(p) {
    const at = mid(...p.path[0]);
    const s = this.addNpc('guard', at.x, at.y, { follow: true }).setTint(0xe8f0ff);
    s.body.checkCollision.none = true;
    this.masks.add(s);
    const next = p.path.length > 1 ? mid(...p.path[1]) : null;
    this.guards.push({ s, ...SIGHT, path: p.path.map(([c, r]) => mid(c, r)), loop: p.loop, still: p.still, i: next ? 1 : 0, dir: 1, sus: 0, mode: 'walk', wait: 0, route: null, until: 0,
      ang: next ? Phaser.Math.Angle.Between(at.x, at.y, next.x, next.y) : Math.PI / 2, get x() { return s.x; }, get y() { return s.y - 4; } });
  }

  joinPal(s) { this.pals.push(s); s.setPosition(this.player.x, this.player.y); }

  onEnter() {
    const f = this.saveData.flags;
    if (f.houseArm) return this.startFight();
    this.breathAt = this.time.now + 9000;
    this.playScript(this.checkpoint() === POS.start ? HOUSE.wake : HOUSE.again, () => this.announce(...HOUSE.rule));
  }

  // ---------- КАДР ----------
  updateWorld(time, delta) {
    const dt = Math.min(delta, 100) / 1000;
    this.masks.update(); this.cones.clear(); this.fx.clear();
    if (this.dead || this.leaving) return;
    this.updateDoorsIt();
    const talk = this.dialogue.active;
    if (!talk && !this.busyScene) {
      this.follow(time);
      if (this.unarmed) { this.updateGuards(time, dt); this.updateMar(time); this.updateMuz(time); this.makeNoise(time); } else if (this.fightOn) this.hunt(time);
    } else [...this.guards.map((g) => g.s), ...this.pals].forEach((s) => { s.setVelocity(0); this.loco(s, false); });
    if (this.unarmed) this.guards.forEach((g) => this.drawGuard(g, time));
  }

  updateDoorsIt() {
    // пока Маришка набирает воздух, E занята её ртом
    const off = !!this.breathUntil;
    this.interactables.forEach((i) => { i.enabled = !off && !(this.hidden && i !== this.hidden.it); });
  }

  // Маришка и мужик идут по следу героя, поэтому не застревают в стенах
  follow(time) {
    const p = this.player, last = this.trail[this.trail.length - 1];
    if (!last || dist(last, p) > 6) { this.trail.push({ x: p.x, y: p.y }); if (this.trail.length > 60) this.trail.shift(); }
    this.pals.forEach((s, i) => {
      s.setVisible(!this.hidden || dist(s, p) > 40).setDepth(s.y);
      if (s === this.muz && this.muzJob) return;
      const t = this.trail[Math.max(0, this.trail.length - 1 - (i + 1) * 5)];
      if (!t || dist(s, p) < 26 + i * 18) { s.setVelocity(0); if (time > s.animLock) this.loco(s, false); return; }
      const d = dist(s, t);
      if (d > 5) { this.physics.moveTo(s, t.x, t.y, Math.min(190, d * 7)); s.setFlipX(t.x < s.x); this.loco(s, true); } else { s.setVelocity(0); this.loco(s, false); }
    });
  }

  updateGuards(time, dt) {
    const p = this.player;
    for (const g of this.guards) {
      const s = g.s;
      if (g.mode === 'beat') { s.setVelocity(0); g.sus = 0; continue; }      // занят мужиком — ничего не видит
      if (g.mode === 'look') {                                               // пришёл на шум, озирается
        s.setVelocity(0); g.ang += Math.sin(time / 320) * 1.6 * dt; this.loco(s, false);
        if (time > g.until) { g.mode = 'back'; g.route = this.pathTo(s, g.path[g.i]); }
      } else if (g.mode === 'heard' || g.mode === 'back') {
        if (!g.route?.length) { if (g.mode === 'heard') { g.mode = 'look'; g.until = time + 1500; } else { g.mode = 'walk'; } } else this.stepTo(g, g.route[0], dt, g.mode === 'heard' ? 62 : SPEED, () => g.route.shift());
      } else if (g.still) { s.setVelocity(0); g.ang = Math.PI / 2 + Math.sin(time / 1300) * 1.25; this.loco(s, false); } else if (time < g.wait) { s.setVelocity(0); this.loco(s, false); } else {
        this.stepTo(g, g.path[g.i], dt, SPEED, () => {
          g.wait = time + 550;
          if (g.loop) g.i = (g.i + 1) % g.path.length;
          else { if (g.i + g.dir < 0 || g.i + g.dir >= g.path.length) g.dir *= -1; g.i += g.dir; }
        });
      }
      s.setFlipX(Math.cos(g.ang) < 0); s.setDepth(s.y);
      const bad = !this.hidden && time > this.graceUntil && sees(g, p.x, p.y, this.wallAt);
      const near = dist(g, p) < 50 ? 1.8 : 1;   // вплотную замечает почти сразу
      g.sus = Phaser.Math.Clamp(g.sus + (bad ? (dt / SPOT_S) * near : -dt * 0.6), 0, 1); g.bad = bad;
      if (g.sus >= 1) return this.caught();
      if (time > (this.nextJoke || 0) && dist(g, p) < 190) { this.nextJoke = time + 9000; this.ambientSay(s, pick(HOUSE.guards), '#ffe0a0'); }
    }
  }

  stepTo(g, t, dt, speed, done) {
    const s = g.s, d = dist(s, t);
    if (d < 4) { s.setVelocity(0); done(); return; }
    const want = Phaser.Math.Angle.Between(s.x, s.y, t.x, t.y);
    g.ang = turn(g.ang, want, 4 * dt);
    if (Math.abs(Phaser.Math.Angle.Wrap(want - g.ang)) < 0.7) { this.physics.moveTo(s, t.x, t.y, speed); this.loco(s, true); } else { s.setVelocity(0); this.loco(s, false); }
  }

  drawGuard(g) {
    if (g.mode === 'beat') return;
    drawCone(this.cones, g, g.bad ? 0xff4030 : g.mode === 'heard' || g.mode === 'look' ? 0xffa040 : 0xffe080, g.bad ? 0.38 : 0.22, this.wallAt);
    if (g.sus > 0) this.fx.fillStyle(0x0e0c12, 1).fillRect(g.s.x - 13, g.s.y - 82, 26, 5).fillStyle(0xff4030, 1).fillRect(g.s.x - 12, g.s.y - 81, 24 * g.sus, 3);
  }

  // Шум: санитары, кто слышит, идут проверить место
  noise(x, y, r) {
    const ring = this.add.ellipse(x, y, 20, 12).setStrokeStyle(1, 0xffc070, 0.8).setDepth(-2);
    this.tweens.add({ targets: ring, scaleX: r / 10, scaleY: r / 10, alpha: 0, duration: 500, onComplete: () => ring.destroy() });
    let told = false;
    this.guards.forEach((g) => {
      if (g.mode === 'beat' || g.still || dist(g, { x, y }) > r) return;
      const route = this.pathTo(g.s, { x, y }); if (route.length > 14) return;   // за стеной далеко обходить — не пойдёт
      g.mode = 'heard'; g.route = route;
      if (!told) { told = true; this.say(g.s, pick(HOUSE.heard), '#ffb070'); }
    });
  }

  makeNoise(time) {
    if (!this.sprinting || this.hidden || time < (this.nextNoise || 0) || this.player.body.velocity.lengthSq() < 400) return;
    this.nextNoise = time + 420; this.noise(this.player.x, this.player.y, 96);
  }

  // ---------- ПОПАЛСЯ ----------
  caught() {
    const lines = HOUSE.caught[Math.min(this.caughtN++, HOUSE.caught.length - 1)];
    this.busyScene = true; this.busy = true; this.player.setVelocity(0);
    this.guards.forEach((g) => { g.sus = 0; g.bad = false; g.s.setVelocity(0); });
    this.sfx('s_alarm', { volume: 0.7 }); this.sfx('s_laugh', { volume: 0.7, rate: 1.5 });
    this.cameras.main.shake(700, 0.008);
    this.oneShot(this.player, 'hurt', { lock: 700 });
    this.add.particles(this.player.x, this.player.y - 30, 'px', { speed: { min: 20, max: 70 }, lifespan: 1100, gravityY: 40, scale: { start: 2.2, end: 1 }, tint: [0xffffff, 0xf0ece0], emitting: false }).setDepth(9000).explode(30);   // перья
    this.time.delayedCall(700, () => this.dialogue.show(ORDERLY, [lines[0]], () => this.dialogue.show(' ', [lines[1]], () => {
      this.cameras.main.fadeOut(300, 0, 0, 0);
      this.time.delayedCall(350, () => { this.resetRun(); this.cameras.main.fadeIn(500); });
    })));
  }

  // Назад к последней открытой двери; санитары — по своим местам
  resetRun() {
    const c = this.checkpoint();
    this.player.body.reset(c.x, c.y); this.player.setVisible(true); this.hidden = null; this.trail = [];
    this.pals.forEach((s) => s.body.reset(c.x + 14, c.y));
    this.muzJob = null; this.breathUntil = 0; this.breathAt = this.time.now + Phaser.Math.Between(...YELL_EVERY);
    this.guards.forEach((g) => { g.s.body.reset(g.path[0].x, g.path[0].y); g.i = g.path.length > 1 ? 1 : 0; g.dir = 1; g.mode = 'walk'; g.route = null; g.sus = 0; g.wait = 0; });
    this.busy = false; this.busyScene = false; this.graceUntil = this.time.now + 1500;
  }

  // ---------- ШКАФЫ ----------
  toggleHide(k) {
    const p = this.player;
    if (this.hidden) {
      this.hidden = null; this.busy = false; p.setVisible(true); k.it.label.setText(HOUSE.hide);
      this.sfx('s_door', { volume: 0.25, rate: 1.7 });
      return;
    }
    if (this.guards.some((g) => g.bad)) { this.floatText(p.x, p.y - 78, HOUSE.seenHide, '#ff8a7a', 9); return; }
    this.hidden = k; this.hideAt = this.time.now; this.busy = true; p.setVelocity(0); p.body.reset(k.x, k.y); p.setVisible(false);
    k.it.label.setText(HOUSE.leave);
    this.sfx('s_door', { volume: 0.25, rate: 1.6 });
    this.tweens.add({ targets: k.img, angle: { from: -3, to: 0 }, duration: 200 });
  }

  // ---------- МАРИШКА ----------
  freeMar() {
    this.dropIt(this.marIt);
    this.playScript(HOUSE.mar, () => {
      this.saveData.flags.houseMar = true; save(this.saveData);
      this.joinPal(this.mar); this.gainXp(40);
      this.breathAt = this.time.now + 9000;
      this.announce(...HOUSE.marRule);
    });
  }

  // Набрала воздух — есть полторы секунды, чтобы зажать ей рот
  updateMar(time) {
    if (!this.saveData.flags.houseMar) return;
    const m = this.mar;
    if (this.breathUntil) {
      const k = (this.breathUntil - time) / BREATH_MS;
      this.fx.fillStyle(0x0e0c12, 1).fillRect(m.x - 21, m.y - 78, 42, 5).fillStyle(0xff80b0, 1).fillRect(m.x - 20, m.y - 77, 40 * Phaser.Math.Clamp(k, 0, 1), 3);
      if (time < this.breathUntil) return;
      this.breathUntil = 0; this.breathAt = time + Phaser.Math.Between(...YELL_EVERY);
      this.say(m, pick(HOUSE.marYell), '#ff90c0', 0, -84);
      this.sfx('s_rage', { volume: 0.6, rate: 1.7 }); this.cameras.main.shake(200, 0.006);
      this.noise(m.x, m.y, 240);
      return;
    }
    if (time > this.breathAt) { this.breathUntil = time + BREATH_MS; this.sfx('s_wind_gust', { volume: 0.5, rate: 1.8 }); this.say(m, HOUSE.marBreath, '#ff90c0', BREATH_MS); }
  }

  muffle() {
    this.breathUntil = 0; this.breathAt = this.time.now + Phaser.Math.Between(...YELL_EVERY);
    this.say(this.mar, pick(HOUSE.marMuffled), '#ff90c0');
    this.sfx('s_plop', { volume: 0.6 });
  }

  // ---------- МУЖИК ----------
  freeMuz() {
    this.dropIt(this.muzIt);
    this.playScript(HOUSE.muz, () => {
      this.saveData.flags.houseMuz = true; save(this.saveData);
      this.joinPal(this.muz); this.gainXp(40);
      this.announce(...HOUSE.muzRule);
    });
  }

  sendMuz() {
    if (!this.saveData.flags.houseMuz || !this.unarmed || this.busy || this.dialogue.active) return;
    const p = this.player, now = this.time.now;
    if (this.muzJob || now < this.muzReadyAt) { this.floatText(p.x, p.y - 80, HOUSE.muzBusy, '#ffd040', 9); return; }
    const g = this.guards.filter((k) => dist(k, p) < 230).map((k) => ({ k, route: this.pathTo(this.muz, k.s) })).filter((o) => o.route.length < 13).sort((a, b) => a.route.length - b.route.length)[0];
    if (!g) { this.floatText(p.x, p.y - 80, HOUSE.muzNone, '#ffd040', 9); return; }
    this.muzJob = { g: g.k, phase: 'run', next: 0, until: now + 7000 };
    this.say(this.muz, HOUSE.muzGo, '#ffd040');
  }

  updateMuz(time) {
    const j = this.muzJob, m = this.muz; if (!j) return;
    if (j.phase === 'run') {
      if (time > j.next) { j.next = time + 300; j.route = this.pathTo(m, j.g.s); }
      const t = j.route?.length > 1 ? j.route[0] : j.g.s;
      if (dist(m, j.g.s) < 30) {
        j.phase = 'beat'; j.until = time + MUZ_BUSY; j.next = time;
        j.g.mode = 'beat'; j.g.sus = 0; m.setVelocity(0);
        return;
      }
      if (time > j.until) { this.endMuz(time); return; }
      if (j.route?.length && dist(m, j.route[0]) < 6) j.route.shift();
      this.physics.moveTo(m, t.x, t.y, 150); m.setFlipX(t.x < m.x); this.loco(m, true);
      return;
    }
    // санитар занят делом
    if (time > j.next) {
      j.next = time + 620;
      j.g.s.setFlipX(m.x < j.g.s.x); this.oneShot(j.g.s, 'attack', { frameRate: 16 }); this.oneShot(m, 'hurt', { lock: 300 });
      this.sfx('s_hit', { volume: 0.55 }); this.blood.explode(4, m.x, m.y - 26);
      if (!j.said) { j.said = true; this.say(m, pick(HOUSE.muzJoy), '#ffd040', MUZ_BUSY - 600); }
    }
    if (time > j.until) { j.g.mode = 'back'; j.g.route = this.pathTo(j.g.s, j.g.path[j.g.i]); this.say(m, HOUSE.muzBack, '#ffd040'); this.endMuz(time); }
  }

  endMuz(time) { this.muzJob = null; this.muzReadyAt = time + MUZ_REST; this.muz.body.reset(this.player.x, this.player.y); }

  // ---------- ОРУЖИЕ И ПРОРЫВ ----------
  takeArms() {
    const f = this.saveData.flags;
    if (!f.houseMar || !f.houseMuz) { this.floatText(this.player.x, this.player.y - 80, 'Без Маришки и мужика не уйду', '#ffe08a', 9); return; }
    this.dropIt(this.armIt);
    this.breathUntil = 0; this.muzJob = null;
    const pals = ['valder', 'edrik', 'yarka'].filter((id) => id !== this.heroId);
    this.playScript(HOUSE.arm.map(([k, t]) => [k === 'pal0' ? pals[0] : k === 'pal1' ? pals[1] : k, t]), () => {
      f.houseArm = true; save(this.saveData);
      this.rack?.destroy(); this.unarmed = false;
      this.npcs = this.npcs.filter((n) => !this.friends.includes(n));
      const at = this.friends.map((s) => ({ x: s.x, y: s.y })); this.friends.forEach((s) => s.destroy());
      this.companions = super.makeCompanions(this.player); this.companions.forEach((c, i) => c.setPosition(at[i].x, at[i].y));
      this.sfx('s_metal', { volume: 0.8 });
      this.startFight();
    });
  }

  startFight() {
    this.npcs = this.npcs.filter((n) => !this.guards.some((g) => g.s === n));
    this.guards.forEach((g) => g.s.destroy()); this.guards = [];
    this.fightOn = true; this.busy = false;
    this.sfx('s_alarm', { volume: 0.9 });
    FIGHT.forEach(([t, c, r]) => {
      const p = mid(c, r), e = this.spawnEnemy(t, p.x, p.y); e.house = true;
      if (t === 'soldier') { e.baseTint = 0xe8f0ff; e.setTint(e.baseTint); }
      this.masks.add(e);
    });
    this.announce(...HOUSE.armRule);
  }

  // В прорыве санитары сами ищут героя: видят — бегут прямо, за стеной — идут по коридорам
  hunt(time) {
    if (time < (this.nextHunt || 0)) return;
    this.nextHunt = time + 250;
    const p = this.player;
    this.enemies.getChildren().forEach((e) => {
      const seen = sees({ x: e.x, y: e.y - 4, ang: 0, len: 260, half: Math.PI }, p.x, p.y - 4, this.wallAt);
      e.sight = seen ? 260 : 24; e.homeSpeed = 1.1;
      if (seen) return;
      const route = this.pathTo(e, p);
      e.home = route.find((c) => dist(c, e) > 21) || { x: p.x, y: p.y };
    });
  }

  // стрелка ведёт к последним санитарам, потом к выходу
  questGuide() {
    const g = super.questGuide(), es = this.fightOn ? this.enemies.getChildren().filter((e) => e.active) : [];
    if (!es.length) return g;
    const e = es.sort((a, b) => dist(a, this.player) - dist(b, this.player))[0];
    return { ...g, text: `Перебей санитаров: осталось ${es.length}`, pt: { x: e.x, y: e.y - 30 } };
  }

  onKill(e) {
    if (!e.house || this.enemies.getChildren().some((k) => k !== e && k.active)) return;
    this.fightOn = false;
    this.time.delayedCall(700, () => !this.dead && this.ambientSay(pick(this.companions), HOUSE.clear));
  }

  tryExit() {
    const p = this.player, time = this.time.now;
    const why = this.unarmed ? 'Заперто. Без оружия не выломать' : this.fightOn ? HOUSE.exitLocked : null;
    if (why) { if (time > (this.nextLockSay || 0)) { this.nextLockSay = time + 2500; this.floatText(p.x, p.y - 80, why, '#ff9a3a', 9); } return; }
    if (this.outing) return;
    this.outing = true; this.busy = true;
    this.playScript(HOUSE.out, () => { this.outing = false; this.saveData.flags.houseDone = true; this.leaveTo('Joy', { entry: 'house' }); });
  }

  onRespawn() { this.clearEnemies(); this.pals.forEach((s) => s.body.reset(this.player.x, this.player.y)); this.trail = []; this.startFight(); }

  // ---------- БЕЗ ОРУЖИЯ ----------
  buildInput() {
    super.buildInput();
    this.input.keyboard.on('keydown-F', (ev) => { if (!ev.repeat) this.sendMuz(); });
    // E: зажать рот Маришке важнее дверей; из шкафа вылезаем, хотя герой «занят»
    this.input.keyboard.on('keydown-E', (ev) => {
      if (ev.repeat || this.dialogue.active || this.dead) return;
      if (this.breathUntil) { this.muffle(); return; }
      if (this.hidden && this.time.now > this.hideAt + 200) this.toggleHide(this.hidden);
    });
  }

  startCharge(m) { if (!this.unarmed) super.startCharge(m); }
  tryAttack(m, h) { if (!this.unarmed) super.tryAttack(m, h); }
  cycleWeapon(d) { if (!this.unarmed) super.cycleWeapon(d); }
  tryRage() { if (!this.unarmed) super.tryRage(); }
  updatePlayer(time, dt) { if (this.unarmed) this.guardBrokenUntil = Infinity; else if (this.guardBrokenUntil === Infinity) this.guardBrokenUntil = 0; super.updatePlayer(time, dt); }
}
