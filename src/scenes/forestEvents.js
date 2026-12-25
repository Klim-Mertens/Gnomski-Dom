import Phaser from 'phaser';
import { FOREST_EVENTS as T } from '../data/texts.js';
import { originY } from '../data/spriteFrames.js';
import { save } from '../systems/save.js';

// Первая дорога через Хмарь: «трупы» на тропе, Старый Лесоруб (мини-босс), волчья засада.
// Подмешивается в ForestScene. Каждое событие — один раз за прохождение (флаги в сохранении).
const BODIES = [{ x: 838, y: 694 }, { x: 878, y: 668 }, { x: 916, y: 704 }];
const LUMBER = { x: 1084, y: 752 }, LUMBER_TREE = { x: 1128, y: 748 };
const WOLVES = { x: 1255 };              // засада срабатывает, где бы герой ни шёл — по тропе или лесом

export const EventsMixin = {
  buildEvents() {
    const f = this.saveData.flags;
    this.bodies = []; this.lumber = null; this.lumberTree = null; this.bodiesSaid = false;
    // место боя — без деревьев: кроны на переднем плане закрывали бы и Лесоруба, и его удары
    this.treeImgs = this.treeImgs.filter((t) => {
      if (Math.abs(t.x - LUMBER.x) > 130 || t.y < LUMBER.y - 30 || t.y > LUMBER.y + 150) return true;
      this.obstacles.remove(t.block, true, true); t.destroy();
      return false;
    });
    if (!f.evBodies && !f.seenCity) {
      this.bodies = BODIES.map((b, i) => this.add.image(b.x, b.y, 'hollow', this.deadFrame('hollow'))
        .setOrigin(0.5, originY('hollow')).setTint(0xa89898).setFlipX(i % 2 === 1).setDepth(b.y - 20));
    }
    if (!f.evLumber && !f.hknightDone) {
      const t = LUMBER_TREE;
      this.lumberTree = this.add.image(t.x, t.y, 'tree2').setOrigin(0.5, 0.98).setDepth(t.y);
      this.lumberBlock = this.addBlock(t.x, t.y - 4, 14, 8);
      // зарубки на стволе
      this.lumberCut = this.add.rectangle(t.x - 4, t.y - 16, 7, 5, 0xe0c090).setDepth(t.y + 0.1);
    } else if (f.evLumber) this.add.image(LUMBER_TREE.x, LUMBER_TREE.y, 'stump').setOrigin(0.5, 0.8).setDepth(LUMBER_TREE.y - 1);
  },

  // Лесоруб стоит и рубит, пока к нему не подойдут. Вызывается вместе с расстановкой врагов (и после отдыха у костра)
  placeLumber() {
    this.lumber?.destroy(); this.lumber = null; this.bossFight = false;
    if (!this.lumberTree) return;
    const s = this.lumber = this.makeActor('hollow', LUMBER.x, LUMBER.y);
    s.setScale(1.4).setTint(0xd0b8a0).setDepth(LUMBER.y);
    s.body.setImmovable(true);
    this.nextChop = 0;
  },

  updateEvents(time) {
    const p = this.player, f = this.saveData.flags;
    if (this.dead || this.leaving || this.dialogue.active || this.busy) return;
    const dist = (o) => Phaser.Math.Distance.Between(p.x, p.y, o.x, o.y);

    if (this.bodies.length) {
      const d = dist(BODIES[1]);
      if (!this.bodiesSaid && d < 210) { this.bodiesSaid = true; this.sayAs('yarka', T.bodies); }
      if (d < 78) this.raiseBodies();
    }

    if (this.lumber) {
      if (dist(LUMBER) < 145) return this.lumberTalk();
      if (time > this.nextChop) {
        this.nextChop = time + 1700;
        this.oneShot(this.lumber, 'attack', { frameRate: 12 });
        this.time.delayedCall(420, () => {
          if (!this.lumber || this.dialogue.active) return;
          const near = Phaser.Math.Clamp(1 - dist(LUMBER) / 420, 0, 1);
          if (near > 0) this.sfx('s_chop', { volume: near * 0.7 });
          this.tweens.add({ targets: this.lumberTree, angle: 1.2, duration: 60, yoyo: true });
        });
      } else if (time > this.lumber.animLock) this.loco(this.lumber, false);
    }

    if (!f.evWolves && !f.seenCity && !this.bossFight && Math.abs(p.x - WOLVES.x) < 40) this.wolfAmbush();
  },

  // Реплика конкретного героя, даже если сейчас играют за него
  sayAs(id, line) {
    const s = this.heroId === id ? this.player : this.companions.find((c) => c.cid === id);
    if (s) { this.nextBarkAt = this.time.now + this.readMs(line); this.say(s, line); }
  },

  raiseBodies() {
    const f = this.saveData.flags;
    f.evBodies = true; save(this.saveData);
    const list = this.bodies; this.bodies = [];
    this.sfx('s_groan', { volume: 0.9, rate: 0.7 });
    this.cameras.main.shake(200, 0.005);
    list.forEach((b, i) => {
      // дрожит — это и есть предупреждение, — потом встаёт
      this.tweens.add({ targets: b, x: b.x + 1.5, duration: 50, yoyo: true, repeat: 6 + i * 14, onComplete: () => {
        b.destroy();
        if (this.dead || this.leaving) return;
        const e = this.spawnEnemy('hollow', b.x, b.y);
        e.anims.playReverse('hollow_die'); e.animLock = this.time.now + 600;
        e.state = 'recover'; e.until = this.time.now + 700;
        this.sfx('s_groan', { volume: 0.7 });
      } });
    });
    this.time.delayedCall(1300, () => this.sayAs('yarka', T.bodiesUp));
  },

  lumberTalk() {
    this.bossFight = true;
    this.player.setVelocity(0);
    this.playScript(T.lumber, () => {
      if (!this.lumber) return;
      const { x, y } = this.lumber;
      this.lumber.destroy(); this.lumber = null;
      const e = this.boss = this.spawnEnemy('lumber', x, y);
      e.setScale(1.4).baseTint = 0xd0b8a0; e.setTint(0xd0b8a0);
      e.state = 'recover'; e.until = this.time.now + 600;
      this.showBossBar(e);
      this.sfx('s_rage', { volume: 0.8, rate: 0.7 });
      this.say(e, T.lumberShout, '#e0c890', 0, -110);
    });
  },

  onKill(e) {
    if (e.type !== 'lumber') return;
    const f = this.saveData.flags;
    this.boss = null; this.bossFight = false;
    f.evLumber = true; save(this.saveData);
    this.busy = true;
    this.time.delayedCall(1300, () => this.playScript(T.lumberDead, () => {
      // Ярка пинает дерево, которое он рубил три года
      const t = this.lumberTree;
      this.lumberCut.destroy();
      this.sfx('s_hit_heavy', { volume: 0.6 });
      this.time.delayedCall(250, () => this.sfx('s_timber', { volume: 0.9 }));
      this.obstacles.remove(this.lumberBlock, true, true);
      this.lumberTree = null;
      this.add.image(t.x, t.y, 'stump').setOrigin(0.5, 0.8).setDepth(t.y - 1);
      this.tweens.add({ targets: t, angle: 88, duration: 1100, ease: 'Quad.in', onComplete: () => {
        this.cameras.main.shake(300, 0.008);
        this.tweens.add({ targets: t, alpha: 0, duration: 900, delay: 500, onComplete: () => t.destroy() });
        this.time.delayedCall(500, () => this.playScript(T.lumberTree, () => { this.busy = false; }));
      } });
    }));
  },

  wolfAmbush() {
    const p = this.player;
    this.saveData.flags.evWolves = true; save(this.saveData);
    this.sfx('s_growl', { volume: 1, rate: 0.7 });
    this.sayAs('valder', T.wolves);
    [[-150, -60, 0], [150, -40, 250], [-20, 120, 900]].forEach(([dx, dy, wait]) => this.time.delayedCall(700 + wait, () => {
      if (this.dead || this.leaving) return;
      const e = this.spawnEnemy('wolf', Phaser.Math.Clamp(p.x + dx, 30, this.worldW - 30), Phaser.Math.Clamp(p.y + dy, 60, this.worldH - 30));
      e.setAlpha(0); this.tweens.add({ targets: e, alpha: 1, duration: 250 });
    }));
  },
};
