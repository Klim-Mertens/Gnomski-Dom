import Phaser from 'phaser';
import { CITY_EVENTS as T, GUARD } from '../data/texts.js';
import { save } from '../systems/save.js';

// Жизнь улиц Остенграда: спор с фонарём, очередь за «Покоем», помои из окна, вор, проповедник, патруль.
// Подмешивается в CityScene.
const WINDOW = { x: 395, y: 752 };       // дом, из окна которого льют
const PATROL = { x: 800, y: 418 };       // улица к замку

export const CityEventsMixin = {
  buildEvents() {
    this.windowDone = false;
    this.thief = null; this.thiefDone = this.saveData.flags.evThief;
    this.patrol = []; this.patrolOn = false;
  },

  spawnStreetLife() {
    const f = this.saveData.flags;
    const Q = f.finale ? T.free.queue : T.queue, P = f.finale ? T.free.preacher : T.preacher;
    const talk = (s, label, color, name, lines) => { const it = this.addInteractable(s.x, s.y, 44, `[E] ${label}`, color, () => { s.setFlipX(this.player.x < s.x); this.dialogue.show(name, typeof lines === 'function' ? lines() : lines); }, -76); return it; };

    // спорит с фонарём (фонарь стоит в x=230, y=766)
    const lamp = this.addNpc('crazy', 252, 780, { flip: true });
    lamp.setTint(0xb8c8e0);
    talk(lamp, 'прохожий', '#c8d8f0', T.lamp.name, f.truffleShown ? T.lamp.later : T.lamp.talk);
    this.lampMan = lamp;

    // очередь за «Покоем»: разливальщик с бочкой и трое в хвосте
    this.add.image(612, 784, 'barrel').setOrigin(0.5, 1).setDepth(784);
    this.addBlock(612, 780, 14, 8);
    const seller = this.addNpc('merchant', 634, 786, { flip: true }).setTint(0xc8e0c0);
    talk(seller, f.finale ? 'продавец хлеба' : 'разливальщик', '#a8e0a0', Q.name, Q.seller);
    this.queue = [['guard', 0xffffff], ['marishka', 0xa0b0c0], ['crazy', 0xd0b0a0]].map(([k, tint], i) => this.addNpc(k, 584 - i * 27, 784).setTint(tint));
    talk(this.queue[2], 'последний в очереди', '#e8dccc', T.queue.last, Q.talk);

    // проповедник «Покоя» на восточной улице — для тех, кто гуляет
    const pr = this.preacher = this.addNpc('hermit', 1040, 792).setTint(0xb8a8d8);
    talk(pr, 'проповедник', '#d0a0ff', P.name, P.talk);
    this.flock = [[1000, 824, 'merchant'], [1030, 838, 'guard'], [1066, 832, 'crazy']].map(([x, y, k], i) => this.addNpc(k, x, y, { flip: x > 1040 }).setTint([0xa0a0b8, 0xb0a8a0, 0x98a8b0][i]));
  },

  // Пока идёт сцена, «Иду по базару» и лоточники молчат
  hush(ms) { this.walkNext = Math.max(this.walkNext || 0, this.time.now + ms); this.nextBarkAt = Math.max(this.nextBarkAt, this.time.now + ms); },

  updateEvents(time) {
    const p = this.player, f = this.saveData.flags;
    const dist = (o) => Phaser.Math.Distance.Between(p.x, p.y, o.x, o.y);
    if (this.dialogue.active) return;

    // фоновые фразы: только рядом и не поверх других
    if (time > (this.nextStreet || 0)) {
      const c = [[this.lampMan, T.lamp.shouts], [this.queue[0], (f.finale ? T.free : T).queue.shouts], [this.preacher, (f.finale ? T.free : T).preacher.shouts]].find(([s]) => dist(s) < 130);
      if (c && this.ambientSay(c[0], Phaser.Utils.Array.GetRandom(c[1]), '#d8d0e0')) this.nextStreet = time + 7000;
    }

    // помои из окна: крик, тень на мостовой, через секунду — плюх. Успей отойти.
    if (!this.windowDone && !this.thief && !this.crazy.npc.follow && Math.abs(p.x - WINDOW.x) < 45 && p.y > 755 && p.y < 880) this.slops();

    // вор: бежит навстречу с чужим кошельком, за ним стражник
    if (!this.thiefDone && !this.thief && !this.crazy.npc.follow && p.x > 170 && p.x < 330 && (this.walkLine > 0 || f.bazaarDone) && p.y > 755 && p.y < 880) this.startThief();
    if (this.thief) this.runThief(time);

    // патруль узнаёт дезертиров по дороге к замку
    if (!f.evPatrol && !f.seenFortress && f.bazaarDone && !this.patrolOn && dist(PATROL) < 90 && !this.marishka.npc.follow) this.startPatrol();
  },

  slops() {
    this.windowDone = true;
    this.hush(6000);
    const p = this.player, x = p.x + p.body.velocity.x * 0.35, y = Phaser.Math.Clamp(p.y + p.body.velocity.y * 0.35, 775, 866);
    const cry = { x: WINDOW.x, y: WINDOW.y - 40, sayText: null };
    this.say(cry, T.window.cry, '#ffe0a0', 0, 0);
    const sh = this.add.ellipse(x, y, 20, 9, 0x000000, 0.55).setDepth(5);
    this.tweens.add({ targets: sh, scaleX: 3, scaleY: 3, duration: 1100, onComplete: () => {
      sh.destroy();
      if (this.leaving) return;
      this.sfx('s_splash', { volume: 1 });
      const pool = this.add.ellipse(x, y, 64, 26, 0x7a8a3a, 0.5); this.decals.add(pool);
      this.tweens.add({ targets: pool, alpha: 0, delay: 9000, duration: 4000, onComplete: () => pool.destroy() });
      this.add.particles(x, y - 6, 'px', { speed: { min: 40, max: 130 }, angle: { min: 200, max: 340 }, gravityY: 320, lifespan: 600, scale: { start: 2, end: 0.6 }, tint: [0x9aa84a, 0xc8d070], emitting: false }).setDepth(9000).explode(34);
      const hit = ((p.x - x) / 36) ** 2 + ((p.y - y) / 18) ** 2 < 1;
      if (hit) this.st.stinkUntil = this.time.now + 25000;
      this.time.delayedCall(500, () => this.sayAs(this.heroId === 'yarka' ? 'edrik' : 'yarka', hit ? T.window.hit : T.window.miss));
    } });
  },

  sayAs(id, line) {
    const s = this.heroId === id ? this.player : this.companions.find((c) => c.cid === id);
    if (s) { this.nextBarkAt = this.time.now + this.readMs(line); this.say(s, line); }
  },

  startThief() {
    this.hush(7000);
    // герой обрывает «Иду по базару...» на полуслове и потом скажет это заново
    if (this.player.sayText?.active && !this.saveData.flags.bazaarDone) { this.player.sayText.destroy(); this.walkLine--; }
    const x = Math.min(this.worldW - 120, this.player.x + 330);
    this.thief = this.addNpc('crazy', x, 826, { follow: true }).setTint(0x90a088);
    this.chaser = this.addNpc('guard', x + 85, 832, { follow: true });
    [this.thief, this.chaser].forEach((s) => { s.body.checkCollision.none = true; });   // бегут насквозь, никого не толкая
    this.sfx('s_trip', { volume: 0.4 });
    this.say(this.chaser, T.thief.cry, '#9ab0d8');
    this.thiefSaid = false;
  },

  runThief(time) {
    const t = this.thief, g = this.chaser;
    if (!t.npc.down) {
      t.setVelocity(-125, Math.sin(time / 300) * 10).setFlipX(true); this.loco(t, true);
      if (!this.thiefSaid && Phaser.Math.Distance.Between(t.x, t.y, this.player.x, this.player.y) < 150) { this.thiefSaid = true; g.sayText?.destroy(); this.say(t, T.thief.run, '#ffd040'); }
    }
    const stop = t.npc.down && g.x < t.x + 34;
    g.setVelocity(stop ? 0 : -112, 0).setFlipX(true); this.loco(g, !stop);
    if (stop && !this.caught) {
      this.caught = true;
      this.dialogue.show(GUARD.name, T.thief.thanks, () => { this.gainXp(30); this.time.delayedCall(400, () => this.endThief()); });
    }
    if (t.x < Math.max(24, this.player.x - 200)) { this.sayAs('valder', T.thief.gone); this.endThief(); }
  },

  endThief() {
    this.thiefDone = true; this.caught = false;
    this.saveData.flags.evThief = true; save(this.saveData);
    [this.thief, this.chaser].forEach((s) => {
      this.npcs = this.npcs.filter((n) => n !== s);
      this.tweens.add({ targets: s, alpha: 0, duration: 400, onComplete: () => { s.sayText?.destroy(); s.destroy(); } });
    });
    this.thief = this.chaser = null;
  },

  // удар героя: по вору
  hitThief(inArc) {
    const t = this.thief;
    if (!t || t.npc.down) return false;
    const close = Math.abs(t.x - this.player.x) < 70 && Math.abs(t.y - this.player.y) < 46;   // мчится мимо — прицел прощаем
    if (!close && !inArc(t.x, t.y - 20)) return false;
    t.npc.down = true; t.setVelocity(0);
    this.oneShot(t, 'dead', { lock: 1e12 });
    this.blood.explode(8, t.x, t.y - 20);
    this.sfx('s_hit', { volume: 0.8 });
    this.say(t, T.thief.hit, '#ffd040', 0, -40);
    return true;
  },

  startPatrol() {
    this.patrolOn = true;
    this.player.setVelocity(0);
    this.playScript(T.patrol, () => {
      this.patrol = [['soldier', 772, 352], ['soldier', 828, 352], ['archer', 800, 334]].map(([k, x, y]) => this.spawnEnemy(k, x, y));
      this.patrol.forEach((e) => { e.state = 'chase'; e.target = this.player; });
      this.announce('Патруль', T.patrolHint);
    });
  },

  exitLocked() { return this.patrol.some((e) => e.active); },

  onKill(e) {
    if (!this.patrol.includes(e) || this.patrol.some((k) => k !== e && k.active)) return;
    this.patrol = [];
    this.saveData.flags.evPatrol = true; save(this.saveData);
    this.time.delayedCall(1200, () => this.playScript(T.patrolDead));
  },

  // герой пал — патруль ждёт его на том же месте
  resetPatrol() { if (!this.patrolOn) return; this.clearEnemies(); this.patrol = []; this.patrolOn = false; },
};
