import Phaser from 'phaser';
import { FORTRESS_DOOR, KNIGHT_SCENE } from '../data/texts.js';
import { save } from '../systems/save.js';
import { FieldScene } from './Field.js';

// Цитадель Регента: вид под углом (изометрия), фиолетовая ночь, факелы у дверей.
// Пол — одна картинка, стены — отдельные блоки, которые сортируются по глубине с героями.
const WARM = 0xffa040;

// Где стоят враги (клетки сетки i, j)
// Три волны Серой Роты. Следующая выходит из донжона, когда перебита предыдущая.
const WAVES = [
  [['soldier', 9, 16], ['hollow', 12, 18], ['archer', 15, 21], ['soldier', 8, 21]],
  [['soldier', 14, 14], ['soldier', 16, 15], ['archer', 19, 17], ['archer', 12, 15], ['hollow', 18, 21]],
  [['soldier', 13, 15], ['soldier', 15, 14], ['soldier', 17, 16], ['archer', 20, 18], ['archer', 11, 16], ['hollow', 16, 20]],
];

export class FortressScene extends FieldScene {
  constructor() { super('Fortress'); }

  // Пока рядом враги или идёт бой с Брамом, мост закрыт: раньше из боя вываливались в город, и волны начинались заново
  exitLocked() {
    const p = this.player;
    return this.bossFight || this.enemies.getChildren().some((e) => e.active && Phaser.Math.Distance.Between(e.x, e.y, p.x, p.y) < 180);
  }

  iso(i, j) { const L = this.L; return { x: L.ox + (i - j) * L.tw / 2, y: L.oy + (i + j) * L.th / 2 }; }

  spawnPoint() { const [x, y] = this.cache.json.get('fortressLayout').spawn; return { x, y }; }

  calmMusic() { return 'm_fortress'; }

  mapGround() { return 'fortress_floor'; }
  mapMarkers() {
    const L = this.L;
    return [
      { id: 'door', x: L.door[0], y: L.door[1], label: 'Дверь донжона', color: '#d0a0ff' },
      { id: 'toCity', x: L.exit[0], y: L.exit[1], label: '↓ Остенград', color: '#e0b040' },
    ];
  }

  checkRota() {
    const f = this.saveData.flags;
    if (f.rotaDone || this.waveBusy || this.bossFight || this.enemies.countActive(true) > 0) return;
    if (this.wave < WAVES.length - 1) {
      // следующая волна: пауза, надпись, враги выходят от двери донжона
      this.waveBusy = true;
      this.wave++;
      this.time.delayedCall(1800, () => {
        if (!this.waveBusy || this.dead) return;   // пал в паузе между волнами — волну запустит возвращение к жизни
        this.announce(`Волна ${this.wave + 1} из ${WAVES.length}`, this.wave === WAVES.length - 1 ? 'Последние. Регент бросил всех.' : 'Из донжона выходят ещё.');
        this.sfx('s_door'); this.cameras.main.shake(200, 0.004);
        this.time.delayedCall(1200, () => { if (!this.waveBusy || this.dead) return; this.spawnWave(this.wave); this.waveBusy = false; });
      });
      return;
    }
    // Вся Рота перебита — задание выполнено
    f.rotaDone = true; save(this.saveData);
    this.announce('Рота перебита', 'Теперь — дверь донжона.');
  }

  onEnter() {
    if (this.entry === 'city' && !this.saveData.flags.fortressIntro) {
      this.saveData.flags.fortressIntro = true;
      save(this.saveData);
      this.dialogue.show(this.hero.name, [
        'Цитадель. Камни тёплые, будто дышат.',
        'Серая Рота здесь. И Пустые — те, кому «Покоя» досталось слишком много.',
      ]);
    }
  }

  // после смерти бой продолжается с той волны, на которой пал, а не с самой первой
  onRespawn() { this.keepWave = this.wave; this.clearEnemies(); this.bossFight = false; this.boss = null; this.spawnEnemies(); }

  spawnEnemies() {
    // после победы над Ротой в цитадели бродит только небольшой патруль
    this.wave = this.keepWave || 0; this.keepWave = 0; this.waveBusy = false;
    if (this.saveData.flags.rotaDone) { this.spawnWave(0, 2); return; }
    this.spawnWave(this.wave);
  }

  spawnWave(n, limit = 99) {
    WAVES[n].slice(0, limit).forEach(([type, i, j]) => {
      const p = this.iso(i, j);
      this.spawnEnemy(type, p.x, p.y);
    });
  }

  buildWorld() {
    const L = this.L = this.cache.json.get('fortressLayout');
    this.worldW = L.w; this.worldH = L.h;
    this.cameras.main.setBackgroundColor('#0c0814');
    this.add.image(0, 0, 'fortress_floor').setOrigin(0).setDepth(-10);

    this.crumble = [];   // всё, что рассыплется в бою с боссом: картинки, свет, огонь и твёрдые блоки
    const light = (x, y, scale, alpha, tint = WARM, flicker = 0, brazier = false) => {
      const g = this.add.image(x, y, 'glow').setScale(scale).setAlpha(alpha).setTint(tint).setBlendMode('ADD').setDepth(6100);
      if (brazier) this.crumble.push({ obj: g });
      if (flicker) this.tweens.add({ targets: g, alpha: alpha * (1 - flicker), scale: scale * 1.08, duration: Phaser.Math.Between(90, 200), yoyo: true, repeat: -1 });
      return g;
    };

    // Пустота вокруг плато непроходима
    for (let i = 0; i < L.n; i++) {
      for (let j = 0; j < L.n; j++) {
        if (!L.floor[i][j]) { const p = this.iso(i, j); this.addBlock(p.x, p.y, 22, 11); }
      }
    }
    // Края мира тоже
    for (let k = -1; k <= L.n; k++) {
      [[k, -1], [k, L.n], [-1, k], [L.n, k]].forEach(([i, j]) => { const p = this.iso(i, j); this.addBlock(p.x, p.y, 22, 11); });
    }

    // Стены, башни, донжон
    // в бою с Брамом всё это рушится (collapseArena), поэтому запоминаем
    L.blocks.forEach((b) => {
      const img = this.add.image(b.x, b.y, b.key).setOrigin(0.5, 1).setDepth(b.y - 8);
      this.crumble.push({ obj: img, x: b.x, y: b.y, block: this.addBlock(b.x, b.y - 8, 22, 11), wall: true });
      const m = L.meta[b.key];
      m.lit.forEach(([lx, ly]) => light(b.x - 16 + lx, b.y - m.h + ly, 0.28, 0.7, 0xffc070, 0.08, true));
    });

    // Факелы у дверей
    L.torches.forEach((t) => {
      this.crumble.push({ obj: this.add.image(t.x, t.y, 'torch').setOrigin(0.5, 0).setDepth(t.y + 60) });
      light(t.x, t.y + 2, 0.5, 0.9, 0xffd080, 0.15, true);
      light(t.x, t.y + 30, 2.4, 0.3, WARM, 0.1, true);
      this.crumble.push({ obj: this.add.particles(t.x, t.y + 1, 'px', {
        speedY: { min: -30, max: -14 }, speedX: { min: -4, max: 4 }, lifespan: { min: 200, max: 500 },
        scale: { start: 1.2, end: 0 }, tint: [0xffd070, 0xff8a2a], blendMode: 'ADD', frequency: 60,
      }).setDepth(6101) });
    });
    // Жаровни во дворе
    L.braziers.forEach((b) => {
      const br = this.add.image(b.x, b.y, 'brazier').setOrigin(0.5, 1).setDepth(b.y);
      this.crumble.push({ obj: br, x: b.x, y: b.y, block: this.addBlock(b.x, b.y - 3, 14, 6) });
      light(b.x, b.y - 20, 0.7, 0.9, 0xffc060, 0.15, true);
      light(b.x, b.y - 4, 3.2, 0.3, WARM, 0.1, true);
      this.crumble.push({ obj: this.add.particles(b.x, b.y - 20, 'px', {
        x: { min: -5, max: 5 }, speedY: { min: -46, max: -20 }, lifespan: { min: 300, max: 700 },
        scale: { start: 1.6, end: 0.2 }, tint: [0xffd070, 0xff8a2a, 0xd84020], blendMode: 'ADD', frequency: 40,
      }).setDepth(6101) });
    });
    L.rubble.forEach((r, i) => this.crumble.push({ obj: this.add.image(r.x, r.y, `rubble${i % 2}`).setOrigin(0.5, 0.8).setDepth(r.y - 10), x: r.x, y: r.y }));

    // Дверь донжона заперта
    const [dx, dy] = L.door;
    this.addInteractable(dx, dy, 40, '[E] дверь', '#d0a0ff', () => this.knock(), -50);

    // Мост на юг — назад в город
    const [ex, ey] = L.exit;
    this.addExit(ex - 50, ey - 4, 100, 40, () => this.leaveTo('City', { entry: 'fortress' }));
    this.addInteractable(ex, ey - 16, 50, '↓ Остенград', '#e0b040', () => {}, -40);
  }

  // Стук в дверь. После Роты — Регент выпускает Брама (босс главы IV).
  knock() {
    const f = this.saveData.flags;
    if (this.bossFight) return;
    this.sfx('s_door');
    this.cameras.main.shake(120, 0.004);
    if (f.hknightDone) return this.dialogue.show(FORTRESS_DOOR.name, f.finale ? FORTRESS_DOOR.free : FORTRESS_DOOR.gone);
    if (!f.rotaDone) return this.dialogue.show(FORTRESS_DOOR.name, FORTRESS_DOOR.locked);
    if (!f.doorKnocked) { f.doorKnocked = true; save(this.saveData); }
    this.dialogue.show(FORTRESS_DOOR.name, FORTRESS_DOOR.after, () => this.startKnight());
  }

  startKnight() {
    const [dx, dy] = this.L.door;
    this.clearEnemies();
    this.bossFight = true;
    // голос с балкона: над дверью мерцает свет, а потом дверь вышибают изнутри
    const balcony = this.add.image(dx, dy - 120, 'glow').setTint(0xffe0a0).setScale(1.4).setAlpha(0).setBlendMode('ADD').setDepth(9000);
    this.tweens.add({ targets: balcony, alpha: 0.8, duration: 800 });
    this.cameras.main.stopFollow();
    this.cameras.main.pan(dx, dy - 40, 900, 'Sine.easeInOut');
    this.time.delayedCall(1000, () => this.playScript(KNIGHT_SCENE.before.slice(0, 4), () => {
      this.tweens.add({ targets: balcony, alpha: 0, duration: 600, onComplete: () => balcony.destroy() });
      this.sfx('s_door', { volume: 1, rate: 0.7 }); this.sfx('s_hit_heavy', { volume: 0.8, rate: 0.5 });
      this.cameras.main.shake(500, 0.014);
      this.collapseArena();
      const e = this.spawnEnemy('hknight', dx, dy + 30);
      e.hp = e.maxHp = 900 + this.saveData.level * 40;
      e.setAlpha(0); this.tweens.add({ targets: e, alpha: 1, duration: 500 });
      this.boss = e;
      this.time.delayedCall(700, () => this.playScript(KNIGHT_SCENE.before.slice(4), () => {
        this.showBossBar(e);
        this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
        e.state = 'chase'; e.target = this.player;
      }, true));
    }, true));
  }

  // Босс вышибает дверь — и во дворе рушится всё, что мешало: жаровни, обломки. Теперь можно свободно уворачиваться.
  collapseArena() {
    this.crumble.forEach((c, i) => {
      if (c.block) this.obstacles.remove(c.block, true, true);   // проход открыт сразу
      if (c.x !== undefined) {
        this.time.delayedCall(i * 18, () => {
          if (i % 4 === 0) this.sfx('s_hit_heavy', { volume: 0.5, rate: 0.5 + Math.random() * 0.3 });
          this.dustPuff?.(c.x, c.y);
          for (let k = 0; k < 8; k++) {
            const d = this.add.image(c.x, c.y - 8, 'px').setTint(0x6a6078).setScale(Phaser.Math.FloatBetween(1.5, 3)).setDepth(c.y + 3);
            this.tweens.add({ targets: d, x: c.x + Phaser.Math.Between(-30, 30), y: c.y + Phaser.Math.Between(-12, 14), alpha: 0, duration: 500, onComplete: () => d.destroy() });
          }
        });
      }
      this.tweens.add({ targets: c.obj, alpha: 0, scaleY: 0.1, duration: 500, delay: i * 18, onComplete: () => c.obj.destroy?.() });
    });
    this.crumble = [];
    this.cameras.main.shake(700, 0.016);
    this.time.delayedCall(300, () => this.announce('Брам рушит цитадель', 'Ни стен, ни укрытий. Только ты, он и ровный камень.'));
  }

  onKill(e) {
    if (e.type !== 'hknight') return;
    const f = this.saveData.flags;
    f.hknightDone = true; save(this.saveData);
    this.cameras.main.flash(600, 200, 255, 240);
    this.time.delayedCall(1800, () => this.playScript(KNIGHT_SCENE.after, () => {
      this.sfx('s_door', { volume: 1, rate: 0.6 });
      this.cameras.main.shake(400, 0.008);
      this.leaveTo('Chapter', { chapter: 'hut', next: 'Forest', entry: 'retreat' });
    }, true));
  }

  buildAtmosphere() {
    const W = this.scale.width, H = this.scale.height;
    // Фиолетовая ночь поверх всего, огни — сверху
    this.add.rectangle(0, 0, W, H, 0xd6ccf2).setOrigin(0).setScrollFactor(0).setDepth(5900).setBlendMode('MULTIPLY');
    this.fogA = this.add.tileSprite(0, 0, W, H, 'fog0').setOrigin(0).setScrollFactor(0).setDepth(6200).setTint(0xb090e0).setAlpha(0.6);
    this.fogB = this.add.tileSprite(0, 0, W, H, 'fog1').setOrigin(0).setScrollFactor(0).setDepth(6201).setTint(0x9070c8).setAlpha(0.45);
    // пепел и искры в воздухе
    this.add.particles(0, 0, 'px', {
      x: { min: 0, max: this.worldW }, y: { min: 0, max: this.worldH }, lifespan: 5000,
      speedX: { min: 4, max: 14 }, speedY: { min: -8, max: 4 }, scale: { start: 0.7, end: 0.2 },
      alpha: { start: 0, end: 0.8, ease: 'Sine.inOut' }, tint: [0xd0a0ff, 0xffa060], blendMode: 'ADD', frequency: 80,
    }).setDepth(6150);
  }

  updateWorld(time) {
    const cam = this.cameras.main;
    this.fogA.tilePositionX = cam.scrollX * 0.9 + time * 0.007;
    this.fogA.tilePositionY = cam.scrollY * 0.9;
    this.fogB.tilePositionX = cam.scrollX * 1.2 - time * 0.012;
    this.fogB.tilePositionY = cam.scrollY * 1.2;
    this.checkRota();
  }
}
