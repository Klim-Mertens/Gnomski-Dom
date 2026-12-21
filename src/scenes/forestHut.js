import Phaser from 'phaser';
import { MATS, PICKUP_LINES, TRIP, BERRIES, HUT_LINES, COOK_LINES, CHOP_LINES, TRUFFLE } from '../data/texts.js';
import { save } from '../systems/save.js';
import { txt } from '../systems/ui.js';

// Глава IV в лесу Хмарь: сбор материалов, кривая хижина, ужин на костре,
// три дерева (третье падает на хижину), медведь, гриб на куче и Гриб Кордицепс для отшельника.
// Подмешивается в ForestScene (см. Forest.js): методы работают с this = сцена леса.

export const HUT = { x: 330, y: 566 };
// Сухие деревья у хижины. Третье падает влево — прямо на хижину.
export const CHOP_TREES = [
  { x: 232, y: 512, fall: -1 },
  { x: 446, y: 508, fall: 1 },
  { x: 414, y: 560, fall: -1, onHut: true },
];
const TRIP_MS = 26000;

export const HutMixin = {
  chapter4() { return !!this.saveData.flags.hknightDone; },

  // ---------- МИР ----------
  buildHut() {
    const f = this.saveData.flags;
    f.mats = f.mats || {};
    this.hutLayer = [];
    this.drawHutState();
    this.chopTrees = CHOP_TREES.map((t, i) => {
      const felled = (f.chop || 0) > i;
      const img = this.add.image(t.x, t.y, 'tree2').setOrigin(0.5, 0.98).setDepth(t.y).setTint(0xb8a888).setVisible(!felled);
      const stump = this.add.image(t.x, t.y, 'stump').setOrigin(0.5, 0.8).setDepth(t.y - 1).setVisible(felled);
      const block = felled ? null : this.addBlock(t.x, t.y - 4, 12, 8);
      const it = felled ? null : this.addInteractable(t.x, t.y, 40, '[E] рубить', '#e0c890', () => this.startChop(i), -110);
      return { ...t, img, stump, block, it };
    });
    this.buildPickups();
    this.buildBerries();
  },

  hutReadyToChop(i) {
    const f = this.saveData.flags;
    return this.chapter4() && f.cooked && !f.hutCrushed && (f.chop || 0) === i;
  },

  drawHutState() {
    const f = this.saveData.flags;
    this.hutLayer.forEach((o) => o.destroy());
    this.hutLayer = [];
    this.dropInteractable(this.hutIt); this.hutIt = null;
    const add = (o) => { this.hutLayer.push(o); return o; };
    if (!this.chapter4()) return;
    if (f.hutCrushed && !f.truffleGrown && !this.busy) f.truffleGrown = true;   // вышли посреди сцены — гриб уже вырос
    if (!f.hutBuilt) {
      // пустая поляна: колышки и сложенные в кучу материалы
      add(this.add.image(HUT.x, HUT.y, 'hut_site').setOrigin(0.5, 0.9).setDepth(HUT.y - 30));
      this.hutIt = this.addInteractable(HUT.x, HUT.y - 10, 46, '[E] поляна для хижины', '#e0c890', () => this.tryBuild(), -40);
    } else if (!f.hutCrushed) {
      add(this.add.image(HUT.x, HUT.y, 'hut').setOrigin(0.5, 0.92).setDepth(HUT.y));
      this.hutIt = this.addInteractable(HUT.x, HUT.y, 50, '[E] хижина', '#e0c890', () => this.dialogue.show(this.hero.name, HUT_LINES.look), -86);
    } else {
      add(this.add.image(HUT.x, HUT.y, 'hut_ruin').setOrigin(0.5, 0.9).setDepth(HUT.y - 6));
      add(this.add.image(HUT.x + 4, HUT.y - 22, 'pile').setOrigin(0.5, 0.9).setDepth(HUT.y - 4));
      if (!f.truffleTaken) {
        const tr = add(this.add.image(HUT.x + 4, HUT.y - 40, 'truffle').setOrigin(0.5, 0.95).setDepth(HUT.y - 3));
        const g = add(this.add.image(tr.x, tr.y - 8, 'glow').setTint(0xe0ffb0).setScale(0.6).setAlpha(0.5).setBlendMode('ADD').setDepth(HUT.y - 2));
        this.tweens.add({ targets: g, alpha: 0.8, scale: 0.75, duration: 900, yoyo: true, repeat: -1 });
        this.hutIt = this.addInteractable(HUT.x, HUT.y - 8, 50, '[E] сорвать Гриб Кордицепс', '#d8ff9a', () => this.takeTruffle(), -70);
      } else {
        this.hutIt = this.addInteractable(HUT.x, HUT.y - 8, 50, '[E] обломки', '#a09080', () => this.dialogue.show(this.hero.name, ['Обломки, куча и ямка от гриба. Памятник нашей хижине.']), -60);
      }
    }
    if (!this.hutBlock) this.hutBlock = this.addBlock(HUT.x, HUT.y - 8, 70, 14);
  },

  dropInteractable(it) {
    if (!it) return;
    it.label.destroy();
    this.interactables = this.interactables.filter((k) => k !== it);
    if (this.nearest === it) this.nearest = null;
  },

  // на сюжетные сцены у хижины отряд отходит на юг, чтобы было видно
  // Отряд встаёт сбоку (на восток), а не перед хижиной — чтобы не загораживать кадр.
  partyAside() {
    this.player.setPosition(HUT.x + 175, HUT.y + 72).setFlipX(true).setVelocity(0);
    this.companions.forEach((c, i) => { c.setPosition(HUT.x + 215 + i * 34, HUT.y + 50 + i * 30); c.setVelocity(0); c.setFlipX(true); });
  },

  // Камера отпускает героя и смотрит на хижину и падающее дерево
  hutCamOn() {
    const cam = this.cameras.main;
    cam.stopFollow();
    cam.pan(HUT.x + 40, HUT.y - 20, 700, 'Sine.easeInOut');
  },
  hutCamOff() {
    const cam = this.cameras.main;
    cam.pan(this.player.x, this.player.y, 600, 'Sine.easeInOut', false, (c, p) => { if (p === 1) cam.startFollow(this.player, true, 0.1, 0.1); });
  },

  // ---------- МАТЕРИАЛЫ ----------
  // Как в песочницах: материалы не валяются под ногами, их надо добыть оружием.
  //  сухое дерево — палки, бревно, шишки; булыжник — камни; ржавый хлам стражи — железо.
  // Грибы просто растут — их собирают руками, как раньше.
  buildPickups() {
    const f = this.saveData.flags;
    this.pickups = []; this.nodes = [];
    if (!this.chapter4() || f.matsDone) return;
    const taken = new Set(f.matsTaken || []);
    const rnd = new Phaser.Math.RandomDataGenerator(['mats2']);
    const path = this.cache.json.get('forestPath').path;
    const spot = () => {
      let x = 0, y = 0;
      for (let tries = 0; tries < 60; tries++) {
        x = rnd.between(120, this.worldW - 120); y = rnd.between(100, this.worldH - 100);
        const nearTree = this.treeImgs.some((t) => Math.abs(t.x - x) < 30 && Math.abs(t.y - y) < 24);
        const nearCamp = Phaser.Math.Distance.Between(x, y, HUT.x, HUT.y) < 120;
        const nearNode = this.nodes.some((n) => Phaser.Math.Distance.Between(x, y, n.x, n.y) < 70);
        const pathD = Math.min(...path.map(([px, py]) => Phaser.Math.Distance.Between(x, y, px, py)));
        if (!nearTree && !nearCamp && !nearNode && pathD > 30 && pathD < 300) break;
      }
      return { x, y };
    };
    // узлы добычи: сколько штук и сколько ударов выдерживают
    [['tree', 5], ['rock', 4], ['wreck', 3]].forEach(([kind, n]) => {
      for (let i = 0; i < n; i++) {
        const id = `${kind}${i}`;
        const { x, y } = spot();
        if (taken.has(id)) { if (kind === 'tree') this.add.image(x, y, 'stump').setOrigin(0.5, 0.8).setDepth(y - 1); continue; }
        this.nodes.push(this.makeNode(kind, id, x, y));
      }
    });
    // грибы
    for (let i = 0; i < MATS.shroom.n; i++) {
      const id = `shroom${i}`;
      const { x, y } = spot();
      if (taken.has(id)) continue;
      const s = this.add.image(x, y, 'mat_shroom').setOrigin(0.5, 0.9).setDepth(y);
      this.tweens.add({ targets: s, y: y - 2, duration: 900 + rnd.between(0, 400), yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      const sp = this.add.image(x, y - 6, 'glow').setTint(0xfff0b0).setScale(0.35).setAlpha(0.35).setBlendMode('ADD').setDepth(y + 1);
      this.tweens.add({ targets: sp, alpha: 0.1, duration: 700, yoyo: true, repeat: -1 });
      s.kind = 'shroom'; s.mid = id; s.spark = sp;
      this.pickups.push(s);
    }
  },

  makeNode(kind, id, x, y) {
    const n = { kind, id, x, y, hp: { tree: 3, rock: 4, wreck: 2 }[kind], parts: [] };
    if (kind === 'tree') {
      n.img = this.add.image(x, y, 'tree2').setOrigin(0.5, 0.98).setScale(0.8).setTint(0xb8a080).setDepth(y);
      n.block = this.addBlock(x, y - 4, 12, 8);
    } else if (kind === 'rock') {
      n.img = this.add.image(x, y, `rock${id.endsWith('1') || id.endsWith('3') ? 1 : 0}`).setOrigin(0.5, 0.9).setScale(2.4).setTint(0xb0b0b8).setDepth(y);
      n.block = this.addBlock(x, y - 6, 40, 16);
    } else {
      // ржавые доспехи и сломанный ящик стражи
      n.img = this.add.image(x, y, 'crate').setOrigin(0.5, 0.9).setScale(1.8).setTint(0x8a7060).setDepth(y);
      n.parts.push(this.add.image(x + 6, y - 24, 'mat_iron').setScale(1.6).setDepth(y + 1).setAngle(-15));
      n.block = this.addBlock(x, y - 6, 26, 12);
    }
    n.hint = txt(this, x, y + 10, { tree: 'бей оружием — дрова', rock: 'бей оружием — камень', wreck: 'бей оружием — железо' }[kind], 7, '#e0c890', { origin: 0.5, strokeThickness: 3 })
      .setDepth(9998).setVisible(false);
    return n;
  },

  // Удар героя (мечом, стрелой, заклинанием) по дереву, камню, хламу
  onSwing(inArc, ang, heavy) {
    if (!this.nodes?.length) return false;
    let hit = false;
    for (const n of this.nodes) {
      if (n.broken) continue;
      const hy = n.kind === 'tree' ? n.y - 20 : n.y - 8;
      if (!inArc(n.x, hy) && !inArc(n.x, n.y)) continue;
      hit = true;
      n.hp -= heavy ? 2 : 1;
      const wood = n.kind === 'tree';
      this.sfx(wood ? 's_chop' : 's_metal', { volume: 0.7, rate: wood ? 1 : n.kind === 'rock' ? 0.6 : 0.9, vary: 0.2 });
      this.tweens.add({ targets: [n.img, ...n.parts], x: `+=${Math.cos(ang) * 3}`, duration: 50, yoyo: true, repeat: 1 });
      for (let k = 0; k < 8; k++) {
        const d = this.add.image(n.x, hy, 'px').setTint(wood ? 0x8a6a40 : n.kind === 'rock' ? 0x9a9aa4 : 0xa06040).setScale(Phaser.Math.FloatBetween(1.2, 2.4)).setDepth(n.y + 2);
        this.tweens.add({ targets: d, x: n.x + Phaser.Math.Between(-24, 24), y: hy + Phaser.Math.Between(-20, 12), alpha: 0, duration: 400, onComplete: () => d.destroy() });
      }
      if (n.hp <= 0) this.breakNode(n);
      else this.floatText(n.x, hy - 30, ['трещит', 'ещё', 'поддаётся'][Math.max(0, 2 - n.hp)] || 'ещё', '#e0c890', 7);
    }
    return hit;
  },

  breakNode(n) {
    const f = this.saveData.flags;
    n.broken = true;
    n.hint.destroy();
    this.obstacles.remove(n.block, true, true);
    f.matsTaken = [...(f.matsTaken || []), n.id];
    if (n.kind === 'tree') {
      this.sfx('s_timber', { volume: 0.7 });
      this.add.image(n.x, n.y, 'stump').setOrigin(0.5, 0.8).setDepth(n.y - 1);
      const dir = this.player.x < n.x ? 1 : -1;
      this.tweens.add({ targets: n.img, angle: 88 * dir, duration: 700, ease: 'Quad.in', onComplete: () => {
        this.cameras.main.shake(150, 0.004);
        this.tweens.add({ targets: n.img, alpha: 0, duration: 500, onComplete: () => n.img.destroy() });
      } });
    } else {
      this.sfx('s_hit_heavy', { volume: 0.6, rate: n.kind === 'rock' ? 0.6 : 1 });
      this.tweens.add({ targets: [n.img, ...n.parts], alpha: 0, scaleY: 0.2, duration: 300, onComplete: () => { n.img.destroy(); n.parts.forEach((o) => o.destroy()); } });
    }
    // что выпало: летит из узла и сама прилетает к герою
    const loot = n.kind === 'tree' ? [['stick', 2], ['log', 1], ['cone', Phaser.Math.Between(2, 3)]]
      : n.kind === 'rock' ? [['stone', 2]] : [['iron', 1]];
    let k = 0;
    loot.forEach(([kind, cnt]) => {
      for (let i = 0; i < cnt; i++, k++) this.time.delayedCall(n.kind === 'tree' ? 650 + k * 90 : 150 + k * 90, () => this.dropLoot(kind, n.x, n.y - 10));
    });
    if (Math.random() < 0.5) this.time.delayedCall(900, () => this.ambientSay(this.player, Phaser.Utils.Array.GetRandom(PICKUP_LINES[loot[0][0]]), '#e8dccc'));
    save(this.saveData);
  },

  dropLoot(kind, x, y) {
    const o = this.add.image(x, y, `mat_${kind}`).setDepth(9000);
    const tx = x + Phaser.Math.Between(-30, 30), ty = y + Phaser.Math.Between(-6, 20);
    this.tweens.add({ targets: o, x: tx, duration: 380 });
    this.tweens.add({ targets: o, y: ty - 26, duration: 190, ease: 'Quad.out', yoyo: true, onComplete: () => {
      // магнит: после короткой паузы прилетает к герою
      this.time.delayedCall(250, () => {
        const p = this.player;
        this.tweens.add({ targets: o, x: p.x, y: p.y - 20, scale: 0.4, duration: 260, ease: 'Quad.in', onComplete: () => { o.destroy(); this.gainMat(kind, p.x, p.y); } });
      });
    } });
  },

  gainMat(kind, x, y) {
    const f = this.saveData.flags;
    if (f.matsDone) return;
    f.mats[kind] = (f.mats[kind] || 0) + 1;
    this.sfx('s_pickup', { volume: 0.5 });
    const m = MATS[kind];
    this.floatText(x, y - 50, `${m.name} ${Math.min(m.need, f.mats[kind])}/${m.need}`, '#ffe08a', 8);
    this.checkMatsDone();
    save(this.saveData);
  },

  checkMatsDone() {
    const f = this.saveData.flags;
    const done = Object.entries(MATS).every(([k, mm]) => (f.mats[k] || 0) >= mm.need);
    if (!done || f.matsDone) return;
    f.matsDone = true;
    this.pickups.forEach((k) => { if (k.active) { this.tweens.killTweensOf(k); k.spark.destroy(); k.destroy(); } });
    this.nodes.forEach((n) => n.hint?.active && n.hint.setVisible(false));
    this.time.delayedCall(600, () => this.dialogue.show(this.hero.name, [HUT_LINES.ready]));
  },

  // ближайший нетронутый узел — для стрелки задания
  nearestNode() {
    const p = this.player;
    let best = null, bd = Infinity;
    [...(this.nodes || []).filter((n) => !n.broken), ...(this.pickups || []).filter((s) => s.active)].forEach((n) => {
      const d = Phaser.Math.Distance.Between(p.x, p.y, n.x, n.y);
      if (d < bd) { bd = d; best = n; }
    });
    return best;
  },

  updatePickups() {
    if (this.nodes) for (const n of this.nodes) if (!n.broken) n.hint.setVisible(Phaser.Math.Distance.Between(n.x, n.y, this.player.x, this.player.y) < 70);
    if (!this.pickups?.length || this.dialogue.active) return;
    const p = this.player, f = this.saveData.flags;
    for (const s of this.pickups) {
      if (!s.active || Phaser.Math.Distance.Between(s.x, s.y, p.x, p.y) > 18) continue;
      f.mats[s.kind] = (f.mats[s.kind] || 0) + 1;
      f.matsTaken = [...(f.matsTaken || []), s.mid];
      this.sfx('s_pickup', { volume: 0.7 });
      const m = MATS[s.kind];
      this.floatText(s.x, s.y - 24, `${m.name} ${Math.min(m.need, f.mats[s.kind])}/${m.need}`, '#ffe08a', 8);
      this.tweens.killTweensOf(s); s.spark.destroy(); s.destroy();
      const firstShroom = s.kind === 'shroom' && f.mats.shroom === 2 && !f.tripped;
      if (firstShroom) this.startTrip();
      else if (Math.random() < 0.35) this.ambientSay(p, Phaser.Utils.Array.GetRandom(PICKUP_LINES[s.kind]), '#e8dccc');
      this.checkMatsDone();
      save(this.saveData);
      break;
    }
  },

  // «Гриб с грибами»: мир плывёт и меняет цвета, спутники несут чушь
  startTrip() {
    const f = this.saveData.flags;
    f.tripped = true;
    const cam = this.cameras.main;
    this.dialogue.show(this.hero.name, [TRIP.pick]);
    this.sfx('s_trip', { volume: 0.8 });
    const cm = cam.postFX?.addColorMatrix();
    const barrel = cam.postFX?.addBarrel(1);
    const wob = { t: 0 };
    this.tripUntil = this.time.now + TRIP_MS;
    this.tweens.add({
      targets: wob, t: 1, duration: TRIP_MS, onUpdate: () => {
        const k = Math.sin(Math.PI * wob.t);             // нарастает и спадает
        cm?.hue((this.time.now * 0.12 % 360) * k);
        if (barrel) barrel.amount = 1 + Math.sin(this.time.now / 500) * 0.06 * k;
      },
      onComplete: () => {
        if (cm) cam.postFX.remove(cm);
        if (barrel) cam.postFX.remove(barrel);
        this.ambientSay(this.player, TRIP.end, '#e8dccc');
        this.ghostsVanish();
      },
    });
    // через пару секунд из кустов лезут глюки — и с ними можно (нужно) драться
    this.time.delayedCall(4000, () => this.spawnGhosts());
    TRIP.lines.forEach(([who, line], i) => this.time.delayedCall(3500 + i * 5000, () => {
      const s = who === 'hero' ? this.player : this.companions.find((c) => c.cid === who) || this.player;
      const say = who === this.heroId ? this.player : s;
      this.ambientSay(say, line, '#d8a0ff', 4200);
    }));
  },

  // Глюки трипа: настоящие враги, только странные. Кончится трип — растворятся.
  spawnGhosts() {
    const p = this.player, names = Phaser.Utils.Array.Shuffle([...TRIP.ghosts]);
    const types = ['wolf', 'hollow', 'wolf', 'hollow', 'soldier'];
    this.ghosts = types.map((type, i) => {
      const a = (i / types.length) * Math.PI * 2 + Math.random() * 0.5;
      const x = Phaser.Math.Clamp(p.x + Math.cos(a) * 150, 60, this.worldW - 60), y = Phaser.Math.Clamp(p.y + Math.sin(a) * 100, 60, this.worldH - 60);
      const e = this.spawnEnemy(type, x, y);
      e.ghost = true; e.hp = e.maxHp = Math.round(e.hp * 0.7);
      e.setAlpha(0); this.tweens.add({ targets: e, alpha: 0.88, duration: 600 });
      e.setScale(type === 'wolf' ? 1.35 : 1.15);
      e.ghostHue = Math.random() * 360;
      e.label = txt(this, x, y - 90, names[i % names.length], 7, '#ffb0ff', { origin: 0.5, strokeThickness: 3 }).setDepth(9500);
      e.state = 'chase'; e.target = p;
      this.add.particles(x, y - 20, 'px', { speed: { min: 20, max: 90 }, lifespan: 600, scale: { start: 2.2, end: 0 }, tint: [0xff60ff, 0x60ffff, 0xffff60], emitting: false }).setDepth(9000).explode(24);
      return e;
    });
    this.sfx('s_trip', { volume: 0.6, rate: 1.3 });
    this.ambientSay(p, TRIP.ghostsSay, '#ffb0ff', 2600);
    // глюки переливаются всеми цветами, подпись ходит за ними
    this.ghostTimer = this.time.addEvent({ delay: 60, loop: true, callback: () => {
      (this.ghosts || []).forEach((e) => {
        if (!e.active) { e.label?.destroy(); return; }
        e.ghostHue = (e.ghostHue + 9) % 360;
        if (e.state !== 'windup') e.setTint(Phaser.Display.Color.HSVToRGB(e.ghostHue / 360, 0.6, 1).color);
        e.label.setPosition(e.x, e.y - (e.type === 'wolf' ? 70 : 96));
      });
    } });
  },

  ghostsVanish() {
    this.ghostTimer?.remove();
    const left = (this.ghosts || []).filter((e) => e.active);
    (this.ghosts || []).forEach((e) => e.label?.destroy());
    left.forEach((e) => {
      this.add.particles(e.x, e.y - 20, 'px', { speed: { min: 10, max: 60 }, lifespan: 700, scale: { start: 2, end: 0 }, tint: [0xff60ff, 0x60ffff], emitting: false }).setDepth(9000).explode(20);
      this.tweens.add({ targets: e, alpha: 0, duration: 500, onComplete: () => e.destroy() });
      e.state = 'stagger'; e.until = Infinity; e.setVelocity(0);
    });
    this.ghosts = [];
    this.time.delayedCall(800, () => this.ambientSay(this.player, Phaser.Utils.Array.GetRandom(TRIP.ghostsGone), '#e8dccc', 3000));
  },

  // Пьяный куст у тропы: съел ягод — управление наоборот, камера качается
  buildBerries() {
    const B = { x: 520, y: 470 };
    if (!this.textures.exists('berry_bush')) {
      const g = this.add.graphics();
      g.fillStyle(0x2a4a24).fillCircle(14, 14, 12).fillCircle(26, 16, 11).fillCircle(20, 8, 10);
      g.fillStyle(0x3a6a30).fillCircle(12, 10, 6).fillCircle(24, 10, 5);
      [[8, 14], [14, 20], [20, 12], [27, 18], [24, 6], [16, 6], [30, 12]].forEach(([x, y]) => g.fillStyle(0xd02040).fillCircle(x, y, 2).fillStyle(0xff90a0).fillRect(x - 1, y - 1, 1, 1));
      g.generateTexture('berry_bush', 38, 28); g.destroy();
    }
    this.add.image(B.x, B.y, 'berry_bush').setOrigin(0.5, 0.9).setScale(1.3).setDepth(B.y);
    this.addInteractable(B.x, B.y, 40, '[E] ягоды', '#ff90a0', () => this.eatBerries(), -40);
  },

  eatBerries() {
    if (this.time.now < (this.drunkUntil || 0)) return this.ambientSay(this.player, 'Хватит. Ик.', '#ff90a0');
    this.dialogue.show(this.hero.name, [BERRIES.look, ...BERRIES.eat], () => {
      const ms = 15000, cam = this.cameras.main;
      this.drunkUntil = this.time.now + ms;
      this.sfx('s_trip', { volume: 0.4, rate: 0.7 });
      const tw = this.tweens.add({ targets: cam, rotation: 0.05, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      const hic = this.time.addEvent({ delay: 2600, loop: true, callback: () => this.ambientSay(this.player, Phaser.Utils.Array.GetRandom(BERRIES.drunk), '#ff90a0', 1600) });
      this.time.delayedCall(ms, () => { tw.stop(); cam.setRotation(0); hic.remove(); this.ambientSay(this.player, BERRIES.sober, '#e8dccc'); });
    });
  },

  // ---------- СТРОЙКА ----------
  tryBuild() {
    const f = this.saveData.flags;
    if (!f.matsDone) {
      const left = Object.entries(MATS).filter(([k, m]) => (f.mats[k] || 0) < m.need).map(([k, m]) => `${m.name} ${f.mats[k] || 0}/${m.need}`);
      return this.dialogue.show(this.hero.name, ['Поляна ровная. Строить пока не из чего.', `Ещё нужно: ${left.join(', ')}.`]);
    }
    this.playScript(HUT_LINES.buildIntro, () => {
      this.busy = true;
      this.player.setVelocity(0);
      const cam = this.cameras.main;
      cam.fadeOut(700, 0, 0, 0);
      cam.once('camerafadeoutcomplete', () => {
        const W = this.scale.width, H = this.scale.height;
        const card = txt(this, W / 2, H / 2, HUT_LINES.card, 14, '#e8dccc', { origin: 0.5, pixel: true, strokeThickness: 4 }).setScrollFactor(0).setDepth(9999);
        // стройка за кадром: стук топора и ругань
        [0, 500, 900, 1500, 2100].forEach((d) => this.time.delayedCall(d, () => this.sfx('s_chop', { volume: 0.5, rate: Phaser.Math.FloatBetween(0.85, 1.15) })));
        this.time.delayedCall(2600, () => {
          f.hutBuilt = true; save(this.saveData);
          this.drawHutState();
          this.player.setPosition(HUT.x + 10, HUT.y + 44);
          this.companions.forEach((c, i) => c.setPosition(HUT.x - 40 + i * 80, HUT.y + 30));
          card.destroy();
          cam.fadeIn(900);
          this.time.delayedCall(900, () => { this.busy = false; this.playScript(HUT_LINES.done); });
        });
      });
    });
  },

  // ---------- УЖИН ----------
  // вызывается у костра вместо обычного отдыха, пока ужин не приготовлен
  startCooking() {
    this.playScript(COOK_LINES.intro, () => {
      this.player.setVelocity(0);
      this.fireLoop.setVolume(0);
      this.scene.pause();
      this.scene.pause('Hud');
      this.scene.launch('Cooking', { hero: this.heroId });
    });
  },

  afterCooking(data) {
    const f = this.saveData.flags;
    f.cooked = true;
    const xp = 20 + data.score * 10;
    const mood = data.score >= 5 ? 'good' : data.score >= 3 ? 'mid' : 'bad';
    this.recalc(true);
    save(this.saveData);
    this.playScript([...COOK_LINES.after[mood], ['hero', `Опыт +${xp}. Сытый отряд — живой отряд.`], ...COOK_LINES.wood], () => this.gainXp(xp));
  },

  // ---------- РУБКА ----------
  startChop(i) {
    const f = this.saveData.flags;
    if (!this.chapter4() || f.hutCrushed) return this.dialogue.show(this.hero.name, ['Сухое дерево. Пусть стоит.']);
    if (!f.hutBuilt || !f.cooked) return this.dialogue.show(this.hero.name, ['Сухое дерево. Сгодится на дрова, но сначала — крыша и ужин.']);
    if ((f.chop || 0) !== i) return this.dialogue.show(this.hero.name, ['Начни с того, что ближе к костру. Порядок нужен даже в лесу.']);
    this.busy = true;
    this.player.setVelocity(0);
    this.player.setFlipX(this.player.x > CHOP_TREES[i].x);
    const go = () => { this.showRec(true); this.chopGame(i, 0.34 - i * 0.07, () => this.fellTree(i)); };
    if (i === 0 && !this.chopIntroSeen) { this.chopIntroSeen = true; this.playScript(this.chopCast(CHOP_LINES.intro), go); }
    else go();
  },

  // Кто снимает на камеру и кто ему поддакивает — двое спутников того, за кого играют
  chopCast(lines) {
    const ids = this.companions.map((c) => c.cid);
    const cam = ids.includes('edrik') ? 'edrik' : ids[0];
    const other = ids.find((k) => k !== cam) || 'hero';
    return lines.map(([k, t]) => [k === 'cam' ? cam : k === 'other' ? other : (k === this.heroId ? 'hero' : k), t]);
  },

  // Значок записи в углу экрана, пока «снимают»
  showRec(on) {
    if (!on) { this.recUi?.forEach((o) => o.destroy()); this.recUi = null; return; }
    if (this.recUi) return;
    const W = this.scale.width;
    const dot = this.add.circle(W - 64, 52, 4, 0xff2a2a).setScrollFactor(0).setDepth(9700);
    const t = txt(this, W - 56, 52, 'REC', 8, '#ff6a5a', { origin: [0, 0.5], bold: true, strokeThickness: 3 }).setScrollFactor(0).setDepth(9700);
    this.tweens.add({ targets: dot, alpha: 0.15, duration: 500, yoyo: true, repeat: -1 });
    this.recUi = [dot, t];
  },

  // Мини-игра: бегунок ходит по полосе, Пробел — удар. Попал в зелёное — щепки летят, промах — топор застрял.
  chopGame(i, zone, done) {
    const W = this.scale.width, H = this.scale.height;
    const bx = W / 2 - 90, by = H - 70, bw = 180, NEED = 4;
    let zs = Phaser.Math.Clamp(0.5 - zone / 2 + Phaser.Math.FloatBetween(-0.2, 0.2), 0, 1 - zone);
    const frame = this.add.rectangle(W / 2, by, bw + 6, 16, 0x0c0810, 0.9).setStrokeStyle(1, 0x5a4a68);
    const zoneR = this.add.rectangle(bx + zs * bw, by, zone * bw, 10, 0x50a040).setOrigin(0, 0.5);
    const label = txt(this, W / 2, by - 18, `Пробел — рубить. Попади в зелёное. Удары: 0/${NEED}`, 8, '#e8dccc', { origin: 0.5, strokeThickness: 3 });
    const needle = this.add.rectangle(bx, by, 3, 16, 0xffe08a);
    const ui = [frame, zoneR, label, needle];
    ui.forEach((o) => o.setScrollFactor(0).setDepth(9600));
    let t = 0, dir = 1, hits = 0, stuckUntil = 0;
    const speed = 1.1 + i * 0.35;
    const tick = this.time.addEvent({
      delay: 16, loop: true, callback: () => {
        if (this.time.now < stuckUntil) return;
        t += dir * speed * 0.016; if (t > 1) { t = 1; dir = -1; } if (t < 0) { t = 0; dir = 1; }
        needle.x = bx + t * bw;
      },
    });
    const tree = this.chopTrees[i];
    const finish = () => {
      tick.remove();
      this.input.keyboard.off('keydown-SPACE', handler);
      ui.forEach((o) => o.destroy());
      this.chopActive = false;
      done();
    };
    const handler = () => {
      if (this.time.now < stuckUntil || !this.chopActive) return;
      this.oneShot(this.player, 'attack', { frameRate: 22 });
      if (t >= zs && t <= zs + zone) {
        hits++;
        this.sfx('s_chop', { volume: 0.9, rate: Phaser.Math.FloatBetween(0.9, 1.1) });
        this.tweens.add({ targets: tree.img, angle: { from: tree.fall * 3, to: 0 }, duration: 160, ease: 'Sine.out' });
        for (let k = 0; k < 8; k++) {
          const c = this.add.image(tree.x, tree.y - 14, 'px').setTint(0xc8a070).setScale(Phaser.Math.FloatBetween(1, 2)).setDepth(tree.y + 2);
          this.tweens.add({ targets: c, x: c.x + Phaser.Math.Between(-30, 30), y: c.y + Phaser.Math.Between(-20, 14), alpha: 0, duration: 450, onComplete: () => c.destroy() });
        }
        label.setText(`Пробел — рубить. Попади в зелёное. Удары: ${hits}/${NEED}`);
        if (hits >= NEED) { finish(); return; }
        zs = Phaser.Math.Clamp(0.5 - zone / 2 + Phaser.Math.FloatBetween(-0.35, 0.35), 0, 1 - zone);   // зона прыгает
        zoneR.x = bx + zs * bw;
      } else {
        this.sfx('s_metal', { volume: 0.5, rate: 1.3 });
        this.floatText(this.player.x, this.player.y - 70, 'топор застрял', '#e08080', 8);
        stuckUntil = this.time.now + 700;
        this.cameras.main.shake(80, 0.003);
      }
    };
    this.chopActive = true;
    this.input.keyboard.on('keydown-SPACE', handler);
  },

  fellTree(i) {
    const f = this.saveData.flags, tr = this.chopTrees[i];
    this.sfx('s_timber', { volume: 0.9 });
    if (tr.block) { tr.block.destroy(); tr.block = null; }
    this.dropInteractable(tr.it); tr.it = null;
    if (tr.onHut) {
      this.partyAside(); this.hutCamOn();
      // дерево сомневается: качнулось к лесу, потом к хижине
      this.tweens.add({ targets: tr.img, angle: { from: 4, to: -6 }, duration: 220, yoyo: true, repeat: 1, ease: 'Sine.inOut' });
    }
    tr.stump.setVisible(true);
    this.tweens.add({
      targets: tr.img, angle: tr.fall * 88, duration: tr.onHut ? 2200 : 1500, ease: 'Quad.in', delay: tr.onHut ? 900 : 200,
      onComplete: () => {
        this.cameras.main.shake(260, tr.onHut ? 0.016 : 0.008);
        for (let k = 0; k < 18; k++) {
          const d = this.add.image(tr.x + tr.fall * Phaser.Math.Between(20, 90), tr.y + Phaser.Math.Between(-10, 6), 'px').setTint(0x8a7a60).setScale(Phaser.Math.FloatBetween(1.5, 3)).setDepth(tr.y + 3);
          this.tweens.add({ targets: d, y: d.y - Phaser.Math.Between(6, 24), alpha: 0, duration: 700, onComplete: () => d.destroy() });
        }
        f.chop = i + 1; save(this.saveData);
        if (!tr.onHut) {
          this.tweens.add({ targets: tr.img, alpha: 0, duration: 800, delay: 900, onComplete: () => tr.img.setVisible(false).setAlpha(1).setAngle(0) });
          this.time.delayedCall(500, () => this.playScript(this.chopCast(CHOP_LINES.wow[i]), () => { this.busy = false; }));
          return;
        }
        this.hutCrash(tr);
      },
    });
    if (tr.onHut) this.time.delayedCall(300, () => this.ambientSay(this.player, CHOP_LINES.third, '#e8dccc'));
  },

  // Третье дерево ломает хижину. Потом приходит медведь.
  hutCrash(tr) {
    const f = this.saveData.flags;
    this.sfx('s_hit_heavy', { volume: 1, rate: 0.5 });
    this.sfx('s_door', { volume: 0.8, rate: 0.6 });
    f.hutCrushed = true; save(this.saveData);
    // хижина -> обломки; ствол остаётся лежать поверх
    this.hutLayer.forEach((o) => o.destroy()); this.hutLayer = [];
    const ruin = this.add.image(HUT.x, HUT.y, 'hut_ruin').setOrigin(0.5, 0.9).setDepth(HUT.y - 6);
    this.hutLayer.push(ruin);
    this.tweens.add({ targets: tr.img, alpha: 0, duration: 600, delay: 1200, onComplete: () => tr.img.setVisible(false).setAlpha(1).setAngle(0) });
    for (let k = 0; k < 30; k++) {
      const d = this.add.image(HUT.x + Phaser.Math.Between(-40, 40), HUT.y - Phaser.Math.Between(0, 40), 'px').setTint(Phaser.Utils.Array.GetRandom([0x8a7a60, 0x6a5a40, 0x9a9a9a])).setScale(Phaser.Math.FloatBetween(1.5, 3.5)).setDepth(HUT.y + 5);
      this.tweens.add({ targets: d, y: d.y - Phaser.Math.Between(10, 40), x: d.x + Phaser.Math.Between(-30, 30), alpha: 0, duration: 1100, onComplete: () => d.destroy() });
    }
    this.time.delayedCall(1600, () => this.playScript(this.chopCast([CHOP_LINES.wowHut, ...CHOP_LINES.crash]), () => { this.showRec(false); this.bearScene(); }));
  },

  bearScene() {
    const cam = this.cameras.main;
    this.sfx('s_growl', { volume: 0.9, rate: 0.55 });
    cam.shake(300, 0.004);
    const sx = cam.scrollX - 60, sy = HUT.y + 24;
    const bear = this.add.sprite(sx, sy, 'bear', 0).setOrigin(0.5, 67 / 86).setDepth(HUT.y + 10);
    bear.play('bear_walk');
    this.tweens.add({
      targets: bear, x: HUT.x - 20, duration: 2600, ease: 'Linear',
      onUpdate: () => bear.setDepth(bear.y + 20),
      onComplete: () => {
        bear.play('bear_idle');
        this.sfx('s_growl', { volume: 0.5, rate: 0.7 });
        this.time.delayedCall(600, () => this.playScript(CHOP_LINES.bear.slice(0, 1), () => {
          // присел над обломками
          bear.setFlipX(true);
          bear.play({ key: 'bear_attack', frameRate: 6 });
          this.time.delayedCall(450, () => this.sfx('s_fart', { volume: 0.9 }));
          this.time.delayedCall(1600, () => {
            this.sfx('s_plop', { volume: 1 });
            const pile = this.add.image(HUT.x + 4, HUT.y - 22, 'pile').setOrigin(0.5, 0.9).setDepth(HUT.y - 4).setScale(0.2);
            this.hutLayer.push(pile);
            this.tweens.add({ targets: pile, scale: 1, duration: 300, ease: 'Back.out' });
            this.stinkFx.emitting = true;
          });
          this.time.delayedCall(2600, () => {
            bear.setFlipX(false); bear.play('bear_walk');
            this.tweens.add({
              targets: bear, x: cam.scrollX + this.scale.width + 80, duration: 2600,
              onComplete: () => { bear.destroy(); this.playScript(CHOP_LINES.bear.slice(1), () => this.growTruffle()); },
            });
          });
        }));
      },
    });
  },

  // Гриб растёт на куче: быстро, но не слишком
  growTruffle() {
    const tr = this.add.image(HUT.x + 4, HUT.y - 40, 'truffle').setOrigin(0.5, 0.95).setDepth(HUT.y - 3).setScale(0, 0);
    this.sfx('s_heal', { volume: 0.6, rate: 0.7 });
    this.tweens.add({ targets: tr, scaleX: 1, scaleY: 1, duration: 3800, ease: 'Sine.inOut' });
    for (let k = 0; k < 10; k++) {
      this.time.delayedCall(k * 380, () => {
        const sp = this.add.image(tr.x + Phaser.Math.Between(-8, 8), tr.y - 4, 'px').setTint(0xe0ffb0).setBlendMode('ADD').setDepth(HUT.y);
        this.tweens.add({ targets: sp, y: sp.y - 24, alpha: 0, duration: 900, onComplete: () => sp.destroy() });
      });
    }
    this.time.delayedCall(4200, () => {
      tr.destroy();
      this.drawHutState();
      this.playScript(CHOP_LINES.growth, () => {
        this.hutCamOff();
        // задание про гриб появляется только после философской фразы
        this.philosophyCard(CHOP_LINES.phrase, () => {
          this.busy = false;
          this.saveData.flags.truffleGrown = true; save(this.saveData);
        });
      });
    });
  },

  // Философская фраза: тёмная плашка с рамкой поверх всего, реплики над головами на это время молчат
  philosophyCard(str, onDone) {
    const W = this.scale.width, H = this.scale.height;
    const t = txt(this, W / 2, H / 2 - 30, `«${str}»`, 10, '#f0e6d6', { origin: 0.5, align: 'center', wrap: 340, strokeThickness: 2 });
    const b = t.getBounds();
    const bg = this.add.rectangle(W / 2, H / 2 - 30, b.width + 36, b.height + 26, 0x0a0710, 0.92).setStrokeStyle(1, 0xc8a060);
    const inner = this.add.rectangle(W / 2, H / 2 - 30, b.width + 28, b.height + 18).setStrokeStyle(1, 0x5a4630);
    const all = [bg, inner, t];
    all.forEach((o) => o.setScrollFactor(0).setDepth(9995).setAlpha(0));
    t.setDepth(9996);
    this.player.sayText?.destroy();
    this.companions.forEach((c) => c.sayText?.destroy());
    this.nextBarkAt = this.time.now + 9000;
    this.tweens.add({ targets: all, alpha: 1, duration: 1200, hold: 6000, yoyo: true, onComplete: () => { all.forEach((o) => o.destroy()); onDone?.(); } });
  },

  // ---------- ТРЮФЕЛЬ ----------
  takeTruffle() {
    const f = this.saveData.flags;
    f.truffleTaken = true; save(this.saveData);
    this.sfx('s_pickup', { volume: 0.8, rate: 0.8 });
    this.drawHutState();
    this.dialogue.show(this.hero.name, [TRUFFLE.take]);
  },

  hermitTruffle() {
    const f = this.saveData.flags;
    this.dialogue.show('Отшельник', TRUFFLE.hermit, () => {
      f.truffleShown = true; save(this.saveData);
      this.cameras.main.shake(400, 0.005);
      this.sfx('s_growl', { volume: 0.7, rate: 0.4 });
      this.playScript(TRUFFLE.after, () => this.gainXp(60));
    });
  },
};
