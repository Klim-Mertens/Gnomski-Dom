import { audio } from '../systems/audio.js';
import Phaser from 'phaser';
import {
  MERCHANT_SHOUTS, MERCHANT_TALK, BAZAAR_WALK, MARISHKA, CRAZY, GUARD, GUARD_LATER, GUARD_FREE, CITY_EVENTS, WELL_LINES, MASTER, CELLAR,
} from '../data/texts.js';
import { save } from '../systems/save.js';
import { FieldScene } from './Field.js';
import { CityEventsMixin } from './cityEvents.js';

// Ночной Остенград: вид сверху, фонари, горящие окна, базар на площади, замок на холме.
const WARM = 0xffb860;
const MASTER_POS = { x: 330, y: 798 };   // мастер Гурьян у своего дома на западной улице (глава V)

export class CityScene extends FieldScene {
  constructor(key = 'City') { super(key); }

  spawnPoint() {
    const L = this.cache.json.get('cityLayout');
    if (this.entry === 'fortress') return { x: L.castle.x, y: L.castle.y + 46 };
    if (this.entry === 'joy') return { x: 800, y: 700 };   // после Инквизитора
    return { x: 70, y: L.cross[0] };
  }

  mapGround() { return 'city_ground'; }
  mapMarkers() {
    const L = this.L, c = L.castle, [wx, wy] = L.well;
    const m = [
      { id: 'toForest', x: 10, y: L.cross[0], label: '← Лес Хмарь', color: '#a8e0a0' },
      { id: 'plaza', x: L.plaza[0], y: L.plaza[1], label: 'Базар (площадь)', color: '#ffe0a0', dy: -12 },
      { id: 'well', x: wx, y: wy, label: 'Колодец (отдых)', color: '#9ad0ff' },
      { id: 'toFortress', x: c.x, y: c.y, label: this.saveData.flags.finale ? 'Замок' : 'Замок Регента', color: '#d0a0ff' },
    ];
    if (this.crazy) m.push({ id: 'crazy', x: this.crazy.x, y: this.crazy.y, label: 'Мужик', color: '#e0b040' });
    if (this.marishka) m.push({ id: 'marishka', x: this.marishka.x, y: this.marishka.y, label: 'Маришка', color: '#d870a0' });
    if (this.master) m.push({ id: 'master', x: MASTER_POS.x, y: MASTER_POS.y, label: 'Мастер Гурьян', color: '#ffd8a0' });
    return m;
  }

  respawnPoint() { const [x, y] = this.L.well; return { x: x + 40, y: y + 40 }; }

  onRespawn() {
    this.resetPatrol();
    this.dialogue.show(this.hero.name, ['Очнулся у колодца. Кто-то оттащил. Даже карманы не обчистили — нечего было.']);
  }

  calmMusic() { return this.inPlaza() ? 'm_bazaar' : 'm_city'; }

  inPlaza(x = this.player.x, y = this.player.y) {
    const [px, py, rx, ry] = this.L.plaza;
    return ((x - px) / rx) ** 2 + ((y - py) / ry) ** 2 < 1;
  }

  create() {
    // сцена переиспользуется: незаконченную встречу на базаре начинаем заново при каждом входе
    this.crazyShouted = this.marishkaPending = false;
    this.crazySince = this.marishkaTalkAt = this.walkAfter = this.walkNext = this.walkLine = 0;
    this.marishkaArrive = null;
    super.create();
    this.events.on('resume', this.handleResume, this);
  }

  onShutdown() { this.crowd?.stop(); this.events.off('resume', this.handleResume, this); }

  handleResume(_sys, data) {
    this.scene.resume('Hud');
    this.musicMode = null; this.nextMusicCheck = 0;   // вернуть городскую музыку
    if (data?.from !== 'cellar') return;
    const f = this.saveData.flags;
    const first = data.first && !f.cellarDone;
    f.cellarDone = true;
    save(this.saveData);
    const xp = first ? 40 + Math.round(data.pct * 1.2) : Math.round(data.pct * 0.4);
    this.dialogue.show(MASTER, [
      first ? 'Вот серебро. А теперь проваливайте, пока я не передумал. И про бочку — ни слова.' : 'Держи пару монет. Заходи, когда опять засрётся.',
      `Опыт +${xp}.` + (first ? ' На карте отмечена тропа на Белое поле — к северу от костра в Хмари.' : ''),
    ], () => this.gainXp(xp));
  }

  // Мастер Гурьян: появляется в городе после Рыцаря-Пустого (глава V)
  talkMaster() {
    this.master.setFlipX(this.player.x < this.master.x);
    if (!this.saveData.flags.cellarDone) this.playScript(CELLAR.intro, () => this.openCellar(true));
    else this.dialogue.show(MASTER, CELLAR.again, () => this.openCellar(false));
  }

  openCellar(first) {
    this.player.setVelocity(0);
    this.crowd?.setVolume(0);
    this.scene.pause();
    this.scene.pause('Hud');
    this.scene.launch('Cellar', { hero: this.heroId, first });
  }

  onEnter() {
    const f = this.saveData.flags;
    if (f.sourceDone && !f.finale) return this.leaveTo('Joy', { entry: 'start' });   // сохранение из старой версии: конец истории ещё впереди
    if (this.entry === 'joy') return this.playScript([['hero', 'Кто-то ревёт, кто-то дерётся, кто-то орёт на торговца. Наконец-то нормальный город.']]);
    if (this.entry === 'forest' && !this.saveData.flags.cityIntro) {
      this.saveData.flags.cityIntro = true;
      save(this.saveData);
      this.dialogue.show(this.hero.name, [
        'Остенград. Пахнет «Покоем», дымом и страхом.',
        'Базар — в центре, на площади. Замок Регента — на холме, к северу.',
      ]);
    }
  }

  // ---------- МИР ----------
  buildWorld() {
    const L = this.L = this.cache.json.get('cityLayout');
    this.worldW = L.w; this.worldH = L.h;
    this.add.image(0, 0, 'city_ground').setOrigin(0).setDepth(-10);
    this.lights = [];
    this.solids = [];   // лотки, фонари, колодец: глава VIII сносит их перед боссом
    const light = (x, y, scale, alpha, tint = WARM, flicker = 0) => {
      const g = this.add.image(x, y, 'glow').setScale(scale).setAlpha(alpha).setTint(tint).setBlendMode('ADD').setDepth(6100);
      if (flicker) this.tweens.add({ targets: g, alpha: alpha * (1 - flicker), duration: Phaser.Math.Between(120, 260), yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.lights.push(g);
      return g;
    };

    // Замок на холме. Всё севернее подножия — скала, туда не пройти, кроме ворот.
    const c = L.castle, cm = L.castleMeta;
    this.add.image(c.x, c.y, 'castle').setOrigin(0.5, 1).setDepth(c.y);
    this.addBlock(L.w / 2, (c.y - 14) / 2, L.w, c.y - 14);
    cm.lit.forEach(([lx, ly]) => light(c.x - cm.w / 2 + lx, c.y - cm.h + ly, 0.22, 0.7));
    light(c.x, c.y - 20, 1.6, 0.35, WARM, 0.15);   // свет из ворот

    // Дома: фахверк, горящие окна, дым из труб
    L.houses.forEach((h, i) => {
      const m = L.houseMeta[h.v];
      this.add.image(h.x, h.y, `house${h.v}`).setOrigin(0.5, 1).setDepth(h.y);
      this.addBlock(h.x, h.y - m.h * 0.36, m.w - 6, m.h * 0.72);
      const x0 = h.x - m.w / 2, y0 = h.y - m.h;
      m.lit.forEach(([lx, ly]) => {
        light(x0 + lx, y0 + ly, 0.3, 0.55, WARM, 0.08);
        light(x0 + lx, h.y + 10, 1.2, 0.16);       // отсвет окна на мостовой
      });
      if (i % 3 === 0) {
        this.add.particles(x0 + m.chimney[0], y0 + m.chimney[1], 'px', {
          speedY: { min: -14, max: -8 }, speedX: { min: 2, max: 8 }, lifespan: 3200, frequency: 260,
          scale: { start: 1.5, end: 4 }, alpha: { start: 0.35, end: 0 }, tint: 0x6a6a80,
        }).setDepth(6050);
      }
    });

    // Фонари вдоль улиц
    L.lamps.forEach((l) => {
      const img = this.add.image(l.x, l.y, 'lamp').setOrigin(0.5, 1).setDepth(l.y);
      const block = this.addBlock(l.x, l.y - 2, 6, 4);
      this.solids.push({ x: l.x, y: l.y, block, objs: [img, light(l.x, l.y - 42, 0.55, 0.9, 0xffd890, 0.1), light(l.x, l.y - 10, 3.2, 0.3, WARM)] });
    });

    // Базар: лотки и торговцы за ними
    this.merchants = []; this.merchantSpots = [];
    L.stalls.forEach((s, i) => {
      const img = this.add.image(s.x, s.y, `stall${s.v}`).setOrigin(0.5, 1).setDepth(s.y);
      this.solids.push({ x: s.x, y: s.y, stall: true, block: this.addBlock(s.x, s.y - 8, 50, 16), objs: [img] });
      this.merchantSpots.push({ x: s.x, y: s.y - 20, i });
    });

    const [wx, wy] = L.well;
    const well = this.add.image(wx, wy + 10, 'well').setOrigin(0.5, 1).setDepth(wy + 10);
    this.solids.push({ x: wx, y: wy, block: this.addBlock(wx, wy + 4, 32, 14), objs: [well] });
    this.addInteractable(wx, wy + 10, 40, '[E] попить воды', '#9ad0ff', () => {
      this.st.hp = this.d.maxHp; this.reviveAll();
      this.sfx('s_heal', { volume: 0.6 }); save(this.saveData);
      this.dialogue.show('Колодец', [...WELL_LINES, 'Здоровье восстановлено. Игра сохранена.']);
    }, -36);

    L.props.forEach((p) => {
      this.add.image(p.x, p.y, p.k).setOrigin(0.5, 1).setDepth(p.y);
      this.addBlock(p.x, p.y - 4, 12, 8);
    });

    // Выходы: западные ворота — в лес, ворота замка — в цитадель
    this.addExit(0, L.cross[0] - 50, 14, 100, () => this.leaveTo('Forest', { entry: 'city' }));
    this.addInteractable(40, L.cross[0], 60, '← Лес Хмарь', '#a8e0a0', () => {}, -50);
    this.addExit(c.x - 24, c.y - 14, 48, 16, () => this.toFortress());
    this.buildEvents();
  }

  toFortress() {
    const first = !this.saveData.flags.seenFortress;
    this.saveData.flags.seenFortress = true;
    if (first) this.leaveTo('Chapter', { chapter: 'fortress', next: 'Fortress', entry: 'city' });
    else this.leaveTo('Fortress', { entry: 'city' });
  }

  // ---------- ЖИТЕЛИ ----------
  spawnEnemies() {
    const L = this.L;
    // Торговцы за лотками
    this.merchantSpots.forEach((sp) => {
      const m = this.addNpc('merchant', sp.x, sp.y, { flip: sp.x > L.plaza[0] });
      m.setDepth(sp.y);
      this.merchants.push(m);
      const it = this.addInteractable(sp.x, sp.y + 20, 44, '[E] поговорить', '#e8dccc',
        () => { const T = this.saveData.flags.finale ? CITY_EVENTS.free.merchant : MERCHANT_TALK; this.dialogue.show('Торговец', T[sp.i % T.length]); }, -70);
      it.follow = null;
    });
    // Маришка бродит у западного края площади
    this.marishka = this.addNpc('marishka', L.plaza[0] - 170, L.plaza[1] + 120, { wander: 70, speed: 20 });
    const im = this.addInteractable(0, 0, 44, '[E] Маришка', '#d870a0', () => this.talkMarishka(), -76);
    im.follow = this.marishka;
    // Сумасшедший мужик у восточного края
    this.crazy = this.addNpc('crazy', L.plaza[0] + 190, L.plaza[1] + 90, { wander: 90, speed: 30 });
    // подсказка — под ногами мужика, чтобы не закрывать его крики; видна, даже когда он орёт
    const ic = this.addInteractable(0, 0, 60, 'Нажми E, чтобы поговорить', '#e0b040', () => this.dialogue.show(CRAZY.name, CRAZY.talk), 14);
    ic.follow = this.crazy;
    ic.showWhileTalking = true;
    ic.priority = () => this.crazy.npc.follow && !this.saveData.flags.crazyDone;
    // Стража у ворот замка
    const c = L.castle;
    this.addNpc('guard', c.x - 44, c.y + 26);
    this.addNpc('guard', c.x + 44, c.y + 26, { flip: true });
    this.addInteractable(c.x - 44, c.y + 26, 44, '[E] стражник', '#9ab0d8', () => { const f = this.saveData.flags; this.dialogue.show(GUARD.name, f.finale ? GUARD_FREE : f.hknightDone ? GUARD_LATER : GUARD.talk); }, -76);
    this.spawnStreetLife();
    // Мастер Гурьян — после возвращения из цитадели
    if (this.saveData.flags.truffleShown) {
      this.master = this.addNpc('merchant', MASTER_POS.x, MASTER_POS.y);
      this.master.setTint(0xe0c8a8);
      this.addInteractable(MASTER_POS.x, MASTER_POS.y, 44, '[E] мастер Гурьян', '#ffd8a0', () => this.talkMaster(), -76);
    }
  }

  talkMarishka() {
    this.marishka.setFlipX(this.player.x < this.marishka.x);
    this.dialogue.show(MARISHKA.name, MARISHKA.talk);
  }

  // Мужика можно ударить — он только рад
  onSwing(inArc) {
    if (this.hitThief(inArc)) return true;
    const c = this.crazy;
    if (!c || c.npc.down || !inArc(c.x, c.y - 20)) return false;
    c.npc.down = true;
    c.npc.follow = false; c.npc.target = null;
    c.setVelocity(0);
    this.oneShot(c, 'dead', { lock: 1e12 });
    this.blood.explode(8, c.x, c.y - 20);
    this.sfx('s_hit', { volume: 0.7 });
    const first = !this.saveData.flags.crazyDone;
    this.say(c, first ? CRAZY.hit[0] : Phaser.Utils.Array.GetRandom(CRAZY.hit), '#e0b040', 0, -40);
    this.time.delayedCall(first ? 4200 : 5000, () => {
      c.npc.down = false; c.animLock = 0; this.loco(c, false);
      // встаёт и благодарит
      this.say(c, first ? CRAZY.thanks : 'Ещё приходи, пацан!', '#e0b040');
      if (first) {
        this.saveData.flags.crazyDone = true; save(this.saveData);
        // сразу после мужика к герою подходит Маришка: идёт, пока он благодарит, а говорит — когда он договорил
        const ms = this.readMs(CRAZY.thanks);
        this.marishkaTalkAt = this.time.now + ms + 300;
        this.callMarishka(ms - 3000);
      }
    });
    return true;
  }

  callMarishka(delay) {
    if (this.marishkaPending || this.saveData.flags.marishkaDone) return;
    this.marishkaPending = true;
    this.time.delayedCall(delay, () => this.marishkaComes());
  }

  marishkaComes() {
    if (this.saveData.flags.marishkaDone || this.leaving) return;
    const m = this.marishka;
    m.npc.wander = 0; m.npc.follow = true; m.npc.speed = 90;
    this.marishkaArrive = () => {
      if (this.time.now < (this.marishkaTalkAt || 0) || this.dialogue.active) return;   // мужик ещё говорит — ждёт рядом
      this.marishkaArrive = null;
      m.npc.follow = false; m.npc.target = null; m.setVelocity(0);
      m.setFlipX(this.player.x < m.x);
      this.saveData.flags.marishkaDone = true; save(this.saveData);
      this.walkAfter = this.time.now + 9600 + this.readMs(MARISHKA.regent2) + 800;   // пока говорит Маришка, остальные молчат
      this.nextBarkAt = this.walkAfter;
      this.say(m, MARISHKA.regent, '#ff90c0', 9000, -78);
      this.time.delayedCall(9600, () => { this.say(m, MARISHKA.regent2, '#ff90c0', 0, -78); m.npc.wander = 70; });
    };
  }

  // ---------- АТМОСФЕРА ----------
  buildAtmosphere() {
    const W = this.scale.width, H = this.scale.height;
    // Ночь: всё под лунным светом становится холоднее и темнее, огни — поверх
    this.add.rectangle(0, 0, W, H, 0xe2e4f6).setOrigin(0).setScrollFactor(0).setDepth(5900).setBlendMode('MULTIPLY');
    this.mist = this.add.tileSprite(0, 0, W, H, 'fog1').setOrigin(0).setScrollFactor(0).setDepth(6200).setTint(0x9098c8).setAlpha(0.35);
    this.crowd = this.sound.add('s_crowd', { loop: true, volume: 0 });
    this.crowd.play();
    this.nextShout = 0; this.nextCrazy = 0;
  }

  updateWorld(time) {
    const cam = this.cameras.main;
    this.mist.tilePositionX = cam.scrollX * 1.1 + time * 0.008;
    this.mist.tilePositionY = cam.scrollY * 1.1;
    if (this.dead || this.leaving) return;
    const p = this.player, [px, py] = this.L.plaza;
    const d = Phaser.Math.Distance.Between(p.x, p.y, px, py);
    this.crowd.setVolume(Phaser.Math.Clamp(1 - (d - 120) / 300, 0, 1) * 0.5 * audio(this.game).vol.sfx);

    // Торговцы зазывают, когда герой рядом с базаром
    if (d < 320 && time > this.nextShout && !this.dialogue.active) {
      this.nextShout = time + Phaser.Math.Between(2500, 5000);
      this.ambientSay(Phaser.Utils.Array.GetRandom(this.merchants), Phaser.Utils.Array.GetRandom(this.saveData.flags.finale ? CITY_EVENTS.free.shouts : MERCHANT_SHOUTS), '#ffe0a0', 2400, -70);
    }
    // Маришка матерится на проходящих — но только после своего выхода, чтобы не влезть раньше мужика
    const dm = Phaser.Math.Distance.Between(p.x, p.y, this.marishka.x, this.marishka.y);
    if (this.saveData.flags.marishkaDone && dm < 90 && time > (this.nextCurse || 0) && !this.dialogue.active && !this.marishka.npc.follow && time > (this.walkAfter || 0)) {
      if (this.ambientSay(this.marishka, Phaser.Utils.Array.GetRandom(MARISHKA.curses), '#ff90c0', 3000)) this.nextCurse = time + 7000;
    }
    // Мужик подходит и ходит следом, пока ему не врежут (потом благодарит)
    const c = this.crazy, dc = Phaser.Math.Distance.Between(p.x, p.y, c.x, c.y);
    const f = this.saveData.flags;
    // Подходит сам, как только герой вышел на базар. Первая фраза — всегда CRAZY.shout, и только когда он уже рядом.
    if (!f.crazyDone && !c.npc.down && !this.dialogue.active && !this.marishkaPending) {
      if (!c.npc.follow && (dc < 260 || this.inPlaza())) { c.npc.follow = true; c.npc.wander = 0; }
      if (c.npc.follow && time > this.nextCrazy && dc < 120 && !this.player.sayText?.active) {
        const line = this.crazyShouted ? Phaser.Utils.Array.GetRandom(CRAZY.beg) : CRAZY.shout;
        if (!this.crazyShouted) { this.crazyShouted = true; this.crazySince = time; }
        this.nextCrazy = time + this.readMs(line) + 2000;
        this.nextBarkAt = this.nextCrazy;
        this.say(c, line, '#ffd040');
      }
      // Полминуты не бьют — отходит в сторону и уступает очередь Маришке, а потом пристаёт снова
      if (this.crazyShouted && !f.marishkaDone && time > this.crazySince + 30000) {
        c.npc.follow = false; c.setVelocity(0); this.loco(c, false);
        this.say(c, CRAZY.rest, '#ffd040');
        this.marishkaTalkAt = time + this.readMs(CRAZY.rest) + 300;
        this.callMarishka(2500);
      }
    }
    if (this.marishkaPending && f.marishkaDone && time > this.walkAfter) this.marishkaPending = false;   // договорила
    // Мужик уже получил своё в прошлый раз, а Маришка ещё не подходила
    if (f.crazyDone && !f.marishkaDone && !c.npc.down && this.inPlaza()) this.callMarishka(1500);
    // NPC, которые идут за героем (мужик, потом Маришка)
    [c, this.marishka].forEach((n) => {
      if (!n.npc.follow || n.npc.down) return;
      const side = n.x < p.x ? -1 : 1;
      const tx = p.x + side * 30, ty = p.y + 4;
      const dd = Phaser.Math.Distance.Between(n.x, n.y, tx, ty);
      // Маришке достаточно оказаться рядом: раньше она «доходила», только если герой стоял
      if (n === this.marishka && Phaser.Math.Distance.Between(n.x, n.y, p.x, p.y) < 56) { n.setVelocity(0); n.setFlipX(p.x < n.x); this.loco(n, false); this.marishkaArrive?.(); return; }
      if (dd > 8) { this.physics.moveTo(n, tx, ty, Math.min(n === c ? 100 : n.npc.speed, dd * 4)); n.setFlipX(tx < n.x); this.loco(n, true); n.npc.target = null; }
      else { n.setVelocity(0); n.setFlipX(p.x < n.x); this.loco(n, false); }
    });

    this.updateEvents(time);
    this.bazaarWalk(time);
  }

  // «Иду по базару...» — с первых шагов по Остенграду. Пока рядом мужик или Маришка, герой молчит, потом продолжает.
  bazaarWalk(time) {
    const f = this.saveData.flags;
    if (f.bazaarDone || this.dialogue.active || time < (this.walkNext || 0)) return;
    const c = this.crazy.npc;
    if (c.down || this.marishkaPending || (c.follow && !f.marishkaDone)) return;
    this.walkLine = this.walkLine || 0;
    if (this.walkLine < BAZAAR_WALK.length) {
      if (this.player.body.velocity.lengthSq() < 100) return;   // «иду» — значит, идёт
      const line = BAZAAR_WALK[this.walkLine++];
      this.say(this.player, line, '#c8e8ff', 0, -76);
      this.walkNext = time + this.readMs(line) + 300;
      return;
    }
    if (!f.marishkaDone) return;   // задание закрывается, когда базар действительно пройден
    f.bazaarDone = true;
    save(this.saveData);
    const y = this.companions.find((x) => x.cid === 'yarka') || this.companions[0];
    this.nextBarkAt = 0;
    this.ambientSay(y, 'Может, хватит уже ходить по базару?', '#f0f4ff', 2800);
  }
}

Object.assign(CityScene.prototype, CityEventsMixin);
