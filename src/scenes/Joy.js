import Phaser from 'phaser';
import { CityScene } from './City.js';
import { Smile, Masks } from '../systems/smile.js';
import { JoyBossMixin } from './joyBoss.js';
import { audio } from '../systems/audio.js';
import { JoyFinaleMixin } from './joyFinale.js';

// Глава VIII: площадь Остенграда в день, когда запретили грустить.
// Речь Инквизитора с помоста → бой (joyBoss.js) → король выходит из замка (joyFinale.js).
export const CENTER = { x: 800, y: 600 };

export class JoyScene extends CityScene {
  constructor() { super('Joy'); }

  init(data) {
    super.init(data);
    this.folk = []; this.inq = null; this.finaleOn = false; this.hurrying = false; this.skipHint = null;
    this.initBoss();
  }

  spawnPoint() { return { x: 800, y: 690 }; }
  respawnPoint() { return { x: 800, y: 690 }; }
  calmMusic() { return this.finaleOn ? 'm_dawn' : this.boss && this.boss.state !== 'intro' ? null : 'm_joy'; }
  bossMusic() { return 'm_inq'; }

  // С каждой фазой босса его тема играет быстрее и выше
  updateMusic(time) {
    super.updateMusic(time);
    const a = audio(this.game), rate = [1, 1.05, 1.1][(this.boss?.phase || 1) - 1];
    if (a.currentKey === 'm_inq' && a.current.rate !== rate) a.current.setRate(rate);
  }

  mapMarkers() {
    const m = [{ id: 'stage', x: CENTER.x, y: CENTER.y + 60, label: 'Площадь', color: '#ffe0a0' }];
    if (this.boss?.active) m.push({ id: 'inq', x: this.boss.x, y: this.boss.y, label: 'Инквизитор', color: '#ffd060' });
    return m;
  }

  // ---------- МИР ----------
  buildWorld() {
    super.buildWorld();
    // обычных городских выходов и колодца сейчас нет
    this.interactables.forEach((i) => i.label.destroy());
    this.interactables = []; this.exits = [];
    this.dressUp();
    this.buildTribune();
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

  buildAtmosphere() {
    super.buildAtmosphere();
    this.smile = new Smile(this);
    this.keySpace = this.input.keyboard.addKey('SPACE');
  }

  // ---------- ЖИТЕЛИ ----------
  // Толпа в масках вокруг помоста, на помосте — Инквизитор и двое, кого он собрался «лечить»
  spawnEnemies() {
    this.masks = new Masks(this);
    const keys = ['merchant', 'crazy', 'guard', 'hermit', 'marishka'], tints = [0xc8d8e8, 0xe8d0c0, 0xd0e8c8, 0xe0c8e0, 0xf0e8c8];
    for (let i = 0; i < 10; i++) {
      const a = 0.3 + (i / 9) * (Math.PI - 0.6), x = CENTER.x + Math.cos(a) * 150, y = CENTER.y + 20 + Math.sin(a) * 62;
      if (Math.abs(x - CENTER.x) > 44) this.masks.add(this.citizen(keys[(i * 3) % 5], x, y, tints[i % 5], x > CENTER.x));
    }
    this.marishka = this.addNpc('marishka', CENTER.x - 46, CENTER.y - 10);
    this.crazy = this.addNpc('crazy', CENTER.x + 46, CENTER.y - 10, { flip: true });
    [this.marishka, this.crazy].forEach((s) => { s.body.checkCollision.none = true; });
  }

  citizen(key, x, y, tint, flip) {
    const s = this.addNpc(key, x, y, { flip }).setTint(tint);
    s.body.checkCollision.none = true;
    this.folk.push(s);
    return s;
  }

  onEnter() {
    const f = this.saveData.flags;
    if (f.finale) return this.leaveTo('City', { entry: 'joy' });
    if (f.inqDone) { this.busy = true; this.clearSquare(); this.dropMasks(1); return this.startFinale(); }   // вкладку закрыли между боем и финалом
    this.startInquisitor(this.entry !== 'forest');
  }

  // ---------- КАДР ----------
  updateWorld(time, delta) {
    const cam = this.cameras.main, dt = Math.min(delta, 100) / 1000, fight = !!this.boss?.active;
    this.mist.tilePositionX = cam.scrollX * 1.1 + time * 0.008; this.mist.tilePositionY = cam.scrollY * 1.1;
    this.crowd.setVolume(0);
    this.masks.update();
    this.hurry();
    this.smile.update(time, dt, { active: fight && !this.dead && !this.leaving });
    if (!this.dead && !this.leaving) this.updateBoss(time);
  }

  // Сценки главы (речь, король, медведь): зажатый Пробел ускоряет всё, что движется само
  hurry() {
    this.hurrying = this.busy && !this.dead && this.keySpace.isDown;
    this.time.timeScale = this.tweens.timeScale = this.hurrying && !this.dialogue.active ? 5 : 1;
    this.skipHint?.setVisible(!this.dialogue.active && !this.closeCard);
  }

  // L вне разговора: из финала — сразу к эпилогу
  skipScene() { if (this.finaleOn) this.endFinale(); }

  // Когда скалишься, быстро не походишь
  updatePlayer(time, dt) {
    super.updatePlayer(time, dt);
    if (this.smile?.on && !this.dodging && time > this.lungeUntil) this.player.body.velocity.scale(0.75);
  }

  onKill(e) { if (e.type === 'inq') this.inqDead(e); }

  onRespawn() { this.clearEnemies(); this.restartBoss(); }

  // на площади не до болтовни о погоде
  bark(c, kind) { if (kind !== 'idle') super.bark(c, kind); }

  // городские сценки (вор, патруль, мужик на базаре) здесь не идут
  onSwing() { return false; }
}

Object.assign(JoyScene.prototype, JoyBossMixin, JoyFinaleMixin);
