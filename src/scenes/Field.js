import Phaser from 'phaser';
import { HEROES, HERO_IDS, WEAPONS, weaponsOf, derive, xpForLevel, MAX_LEVEL } from '../data/heroes.js';
import { PHRASES, BARKS } from '../data/texts.js';
import { WORLD } from '../gfx/palette.js';
import { txt, Dialogue } from '../systems/ui.js';
import { Tutor } from '../systems/tutor.js';
import { save } from '../systems/save.js';
import { audio } from '../systems/audio.js';
import { originY, frameOf } from '../data/spriteFrames.js';
import { guide } from '../data/quests.js';

// Общая основа для локаций с героем: движение, бой, спутники, враги, уровни, смерть,
// предметы для взаимодействия (E) и выходы в другие локации.
// Лес, город и цитадель наследуют этот класс и рисуют свой мир.

export const ORIGIN_Y = 0.97;   // ноги персонажа в старом кадре 80x80 (новые — см. data/spriteFrames.js)
export const RANGE_K = 1.6;     // персонажи крупные — дальность оружия тоже

// Типы врагов. hp — здоровье, dmg — урон, speed — скорость, xp — опыт,
// reach — с какого расстояния бьёт, windup — замах (время, чтобы успеть перекатиться)
// combo — наборы ударов, враг выбирает один и бьёт серией (между ударами chainGap мс).
// guard — шанс закрыться щитом от обычного удара (сильный удар и молот пробивают),
// poise — во время замаха обычный удар его не сбивает. windup — [мин, макс] мс: ритм не угадать.
export const ENEMY_TYPES = {
  hollow: { hp: 60, dmg: 6, speed: 38, xp: 18, reach: 34, windup: [420, 760], chainGap: 280, body: [18, 10, 31, 66], smear: 0x40e0c0,
    combo: [['swipe', 'swipe'], ['swipe', 'lunge'], ['swipe', 'swipe', 'swipe']] },
  // Мини-босс леса (forestEvents.js): огромный Пустой. skin — чей спрайт использует.
  lumber: { hp: 330, dmg: 11, speed: 40, xp: 80, reach: 58, windup: [560, 860], chainGap: 440, body: [26, 12, 27, 64], smear: 0xe0c890, skin: 'hollow',
    poise: true, boss: true, hurtW: 14, name: 'Старый Лесоруб', rage: ['Лесоруб замахивается шире', 'ЛЕСОРУБ ОЗВЕРЕЛ'], gapMoves: [['charge']],
    combo: [['slam'], ['swipe', 'swipe'], ['swipe', 'slam']], combo2: [['charge', 'slam'], ['slam', 'slam']],
    combo3: [['charge', 'slam'], ['swipe', 'swipe', 'slam'], ['spin'], ['slam', 'slam']] },
  wolf: { hp: 34, dmg: 5, speed: 85, xp: 12, reach: 100, windup: [300, 560], chainGap: 420, body: [30, 10, 25, 66], circle: true,
    combo: [['lunge'], ['lunge', 'lunge']] },
  soldier: { hp: 84, dmg: 8, speed: 44, xp: 28, reach: 42, windup: [380, 660], chainGap: 300, body: [18, 10, 31, 66], smear: 0xc8c8e0,
    guard: 0.45, poise: true, combo: [['slash', 'slash', 'thrust'], ['thrust'], ['slash', 'thrust'], ['slash', 'slash']] },
  archer: { hp: 44, dmg: 6, speed: 40, xp: 22, reach: 220, keep: 130, windup: [650, 950], chainGap: 520, body: [18, 10, 31, 66],
    ranged: true, combo: [['shot'], ['shot', 'shot']] },
  // Глава VIII. «Счастливый» — Пустой в бумажной маске: хлипкий, но быстрый и бросается (маску рисует локация)
  happy: { hp: 44, dmg: 6, speed: 74, xp: 16, reach: 70, windup: [340, 560], chainGap: 340, body: [18, 10, 31, 66], smear: 0xffe08a, skin: 'hollow',
    combo: [['lunge'], ['lunge', 'swipe'], ['swipe', 'swipe']] },
  // Босс главы VIII: удары fan / balls / rain / happy / dash / whirl — в joyBoss.js (customStrike). chain — серию не бросает, даже если герой отбежал
  inq: { hp: 1850, dmg: 13, speed: 60, xp: 420, reach: 96, windup: [440, 680], chainGap: 340, chain: true, body: [30, 14, 25, 63], smear: 0xffc060, skin: 'inquisitor',
    poise: true, boss: true, windFrame: 3, hurtW: 12, name: 'Инквизитор Счастья', rage: ['Маска треснула', 'МАСКА ТРЕСНУЛА ПОПОЛАМ'], gapMoves: [['dash'], ['balls', 'dash'], ['rain']],
    combo: [['fan', 'balls'], ['fan', 'dash'], ['rain', 'fan'], ['balls', 'balls']],
    combo2: [['happy', 'dash'], ['fan', 'fan', 'dash'], ['whirl'], ['rain', 'dash'], ['dash', 'fan']],
    combo3: [['dash', 'dash', 'fan'], ['whirl', 'dash'], ['happy', 'rain', 'fan'], ['fan', 'fan', 'balls'], ['rain', 'whirl']] },
  // Босс главы IV. boss — не отлетает от ударов, windFrame — кадр замаха (меч поднят), slam — удар по земле с волной
  // Три фазы по здоровью (см. bossPhase): с каждой он быстрее, замахи короче, передышки меньше, ударов больше.
  hknight: { hp: 900, dmg: 15, speed: 42, xp: 260, reach: 70, windup: [520, 820], chainGap: 380, body: [40, 14, 20, 63], smear: 0x6ff0e0,
    poise: true, boss: true, windFrame: 4, name: 'Брам, Рыцарь-Пустой',
    combo: [['slam'], ['slash', 'slash', 'slam'], ['charge', 'slam'], ['slash', 'thrust'], ['leap']],
    combo2: [['spin'], ['wave', 'slash'], ['leap', 'slam'], ['charge', 'charge', 'slam'], ['slash', 'slash', 'spin']],
    combo3: [['spin', 'spin'], ['wave', 'wave', 'wave'], ['charge', 'leap', 'slam'], ['leap', 'spin'], ['slash', 'slash', 'thrust', 'spin']] },
  // Босс главы VII. Удары gore/stomp/rotcall — в Source.js (customStrike), antler — обычный взмах рогами.
  // Фазы у него свои, под каждого героя (Source.js, MOOSE_PHASES). hurtW — полуширина туши: по ней легче попасть.
  moose: { hp: 1100, dmg: 18, speed: 60, xp: 340, reach: 84, windup: [480, 740], chainGap: 360, chain: true, body: [96, 18, -8, 60], smear: 0x8ae060,
    poise: true, boss: true, windFrame: 3, hitR: 64, hurtW: 30, name: 'Гнилой Лось', gapMoves: [['gore']],
    combo: [['stomp', 'antler'], ['antler', 'antler', 'stomp'], ['antler', 'stomp'], ['gore', 'antler']],
    combo2: [['rotcall', 'gore'], ['gore', 'gore', 'gore'], ['gore', 'stomp'], ['stomp', 'gore', 'stomp']] },
};
// урон врагов растёт с уровнем отряда
const enemyDmgMul = (lvl) => Phaser.Math.Clamp(0.6 + 0.08 * (lvl - 1), 0.85, 1.3);

const barksSaid = {};   // последние реплики каждого спутника (общие на все локации)

export class FieldScene extends Phaser.Scene {
  init(data) {
    this.saveData = data.save;
    this.entry = data.entry || 'start';
    this.bonusXp = data.xp || 0;          // опыт, заработанный в мини-игре до входа сюда
    this.dead = false; this.levelUpOpen = false; this.dodging = false; this.leaving = false;
    this.interactables = []; this.exits = []; this.npcs = [];
    this.nextAttack = 0; this.lungeUntil = 0; this.invuln = 0; this.nextBarkAt = 0;
    this.clearAnnounce = null; this.announcing = false; this.closeCard = null;
    // объект сцены живёт между заходами: сбрасываем всё, что могло остаться от прерванной сцены
    this.busy = false; this.cinematic = false; this.blocking = false; this.charge = null;
    this.chopActive = false; this.recUi = null; this.bossFight = false; this.boss = null; this.bossBar = null; this.bossRef = null;
    this.swings = 0; this.mapOpened = false;   // для подсказок обучения
    this.drunkUntil = 0; this.guardBrokenUntil = 0; this.levelUpClosedAt = 0; this.weaponsSeen = data.save.level;
  }

  // ---- то, что переопределяют локации ----
  buildWorld() {}                 // нарисовать мир, задать this.worldW/H, this.obstacles
  buildAtmosphere() {}            // туман, свет и т.п.
  spawnPoint() { return { x: 100, y: 100 }; }
  spawnEnemies() {}               // расставить врагов
  calmMusic() { return 'm_forest'; }
  updateWorld() {}                // покадровая логика локации
  onEnter() {}                    // первая реплика
  onRespawn() {}                  // после смерти
  onSwing() {}                    // удар героя (для NPC, которых можно ударить)
  mapMarkers() { return []; }     // метки для карты: { id, x, y, label, color }
  mapGround() { return null; }    // картинка земли для карты

  // Куда сейчас идти по плану: точка в мире (или null) и текст задания
  questGuide() {
    const g = guide(this.scene.key, this.saveData.flags);
    let pt = null;
    if (g.markerId === 'enemies' || g.markerId === 'pickups') {
      let best = Infinity;
      const list = g.markerId === 'pickups' ? (this.pickups || []).filter((k) => k.active) : this.enemies?.getChildren() || [];
      list.forEach((e) => {
        const d = Phaser.Math.Distance.Between(e.x, e.y, this.player.x, this.player.y);
        if (d < best) { best = d; pt = { x: e.x, y: e.y - 30 }; }
      });
    } else if (g.markerId) {
      const m = this.mapMarkers().find((k) => k.id === g.markerId);
      if (m) pt = { x: m.x, y: m.y };
    }
    return { ...g, pt };
  }

  openMap() {
    if (this.dead || this.levelUpOpen || this.dialogue.active || this.leaving) return;
    this.player.setVelocity(0);
    this.mapOpened = true;
    this.scene.pause();
    this.scene.pause('Hud');
    this.scene.launch('Map', { field: this.scene.key });
  }

  create() {
    this.heroId = this.saveData.hero;
    this.hero = HEROES[this.heroId];
    this.sfx = (k, o) => audio(this.game).sfx(k, o);
    this.deadFrame = (key) => this.cache.json.get('anims')[key].dead[0];
    this.obstacles = this.physics.add.staticGroup();
    this.decals = this.add.layer().setDepth(-7);   // лужи крови и трупы

    this.buildWorld();
    this.physics.world.setBounds(0, 0, this.worldW, this.worldH);
    this.buildActors();
    this.buildInput();
    this.buildAtmosphere();
    if (!this.textures.exists('vignette')) this.makeVignette(this.scale.width, this.scale.height);
    this.vignette = this.add.image(0, 0, 'vignette').setOrigin(0).setScrollFactor(0).setDepth(7000);

    this.dialogue = new Dialogue(this);
    this.tutor = new Tutor(this);
    this.recalc(true);
    this.saveData.loc = this.scene.key.toLowerCase();
    save(this.saveData);

    this.cameras.main.setBounds(0, 0, this.worldW, this.worldH);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.cameras.main.fadeIn(900);

    this.musicMode = null; this.calmSince = 0; this.nextMusicCheck = 0;
    this.scene.launch('Hud', { field: this.scene.key });
    this.events.once('shutdown', () => { this.scene.stop('Hud'); this.onShutdown?.(); });
    this.time.delayedCall(900, () => { this.onEnter(); if (this.bonusXp) { this.gainXp(this.bonusXp); this.bonusXp = 0; } else if (this.freePoints() > 0) this.openLevelUp(); });
  }

  makeVignette(W, H) {
    const v = this.textures.createCanvas('vignette', W, H);
    const ctx = v.getContext();
    const grd = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.62);
    grd.addColorStop(0, 'rgba(4,6,10,0)');
    grd.addColorStop(1, 'rgba(4,6,10,0.8)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H); v.refresh();
  }

  // ---------- ПРЕДМЕТЫ И ВЫХОДЫ ----------
  // Точка, у которой появляется подсказка [E]
  addInteractable(x, y, r, label, color, action, labelDy = -40) {
    const t = txt(this, x, y + labelDy, label, 8, color, { origin: 0.5 }).setDepth(9999).setVisible(false);
    const it = { x, y, r, label: t, action, labelDy };
    this.interactables.push(it);
    return it;
  }

  // Прямоугольник; когда герой в него входит — переход
  addExit(x, y, w, h, go) { this.exits.push({ rect: new Phaser.Geom.Rectangle(x, y, w, h), go }); }

  // Твёрдое препятствие (коллизия) — невидимый прямоугольник
  addBlock(x, y, w, h) {
    const z = this.add.zone(x, y, w, h);
    this.physics.add.existing(z, true);
    this.obstacles.add(z);
    return z;
  }

  // Разговор нескольких: [[кто, реплика], ...]. 'hero' — тот, за кого играют, valder/edrik/yarka — по имени.
  // Подряд идущие реплики одного говорящего показываются одним окном.
  // slow — важная сцена: реплику нельзя пролистнуть, пока её не успели прочитать
  playScript(lines, onDone, slow = false) {
    const who = (k) => (k === 'hero' ? this.hero.name : HEROES[k]?.name || k);
    const groups = [];
    lines.forEach(([k, t]) => {
      const name = who(k);
      if (groups.length && groups[groups.length - 1][0] === name) groups[groups.length - 1][1].push(t);
      else groups.push([name, [t]]);
    });
    const step = (i) => {
      if (i >= groups.length) { onDone?.(); return; }
      this.dialogue.show(groups[i][0], groups[i][1], () => step(i + 1), slow);
    };
    step(0);
  }

  // Крупная надпись сверху. Висит столько, сколько нужно на прочтение; пока открыт диалог, время не идёт.
  announce(big, small) {
    this.clearAnnounce?.();
    const W = this.scale.width;
    const mk = (y, s, size, color, o) => txt(this, W / 2, y, s, size, color, { origin: 0.5, ...o }).setScrollFactor(0).setDepth(9800).setAlpha(0);
    const t = [
      mk(70, big, 14, '#e0b040', { pixel: true, strokeThickness: 4 }),
      mk(92, small, 10, '#e8dccc', { strokeThickness: 3, align: 'center', wrap: W - 60 }),
    ];
    this.tweens.add({ targets: t, alpha: 1, duration: 400 });
    this.announcing = true;   // подписи «[E] …» не лезут поверх надписи
    let left = Math.max(5000, this.readMs(big + small));
    const tick = this.time.addEvent({ delay: 100, loop: true, callback: () => {
      if (this.dialogue.active || (left -= 100) > 0) return;
      tick.remove(); this.announcing = false;
      this.tweens.add({ targets: t, alpha: 0, duration: 500, onComplete: () => t.forEach((o) => o.destroy()) });
    } });
    this.clearAnnounce = () => { tick.remove(); this.announcing = false; t.forEach((o) => { this.tweens.killTweensOf(o); o.destroy(); }); };
  }

  leaveTo(sceneKey, data) {
    if (this.leaving) return;
    this.leaving = true;
    this.player.setVelocity(0);
    save(this.saveData);
    this.cameras.main.fadeOut(700, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(sceneKey, { save: this.saveData, ...data }));
  }

  // ---------- ПЕРСОНАЖИ ----------
  makeActor(key, x, y, body = [18, 10, 31, 66]) {
    const s = this.physics.add.sprite(x, y, key, 0).setOrigin(0.5, originY(key));
    // хитбокс задан для кадра 80x80 — переносим его к ногам в кадре любого размера
    const f = frameOf(key);
    s.body.setSize(body[0], body[1]).setOffset(body[2] + (f.w - 80) / 2, body[3] + (f.feet - 77.6));
    s.setCollideWorldBounds(true);
    s.play(`${key}_idle`);
    s.animLock = 0;
    return s;
  }

  // Анимации: «петли» (стоит/идёт) и «разовые» (удар, перекат, боль), которые нельзя прерывать
  loco(s, moving) {
    if (this.time.now < s.animLock) return;
    s.play(`${s.texture.key}_${moving ? 'walk' : 'idle'}`, true);
  }

  oneShot(s, anim, cfg = {}) {
    const key = `${s.texture.key}_${anim}`;
    if (!this.anims.exists(key)) return 0;
    s.play({ key, ...cfg });
    const a = this.anims.get(key);
    const len = cfg.frameRate ? (a.frames.length / cfg.frameRate) * 1000 : a.duration;
    s.animLock = this.time.now + (cfg.lock ?? len);
    return len;
  }

  // NPC: стоит или бродит рядом с домом, говорит по E
  addNpc(key, x, y, opts = {}) {
    const s = this.makeActor(key, x, y);
    s.body.setImmovable(true);
    s.npc = { home: { x, y }, wander: opts.wander || 0, next: 0, ...opts };
    s.anims.setProgress(Math.random());
    if (opts.flip) s.setFlipX(true);
    this.physics.add.collider(this.player, s);
    this.npcs.push(s);
    return s;
  }

  updateNpcs(time) {
    for (const s of this.npcs) {
      const n = s.npc;
      if (n.down) { s.setVelocity(0); continue; }
      if (n.follow) { s.setDepth(s.y); continue; }   // ходит за героем — двигает сама локация
      if (n.wander && time > n.next) {
        n.next = time + Phaser.Math.Between(1500, 4000);
        if (Math.random() < 0.5) { s.setVelocity(0); n.target = null; }
        else n.target = { x: n.home.x + Phaser.Math.Between(-n.wander, n.wander), y: n.home.y + Phaser.Math.Between(-n.wander / 2, n.wander / 2) };
      }
      if (n.target) {
        const d = Phaser.Math.Distance.Between(s.x, s.y, n.target.x, n.target.y);
        if (d < 4) { s.setVelocity(0); n.target = null; }
        else { this.physics.moveTo(s, n.target.x, n.target.y, n.speed || 22); s.setFlipX(n.target.x < s.x); }
      }
      this.loco(s, !!n.target);
      s.setDepth(s.y);
    }
  }

  buildActors() {
    const sp = this.spawnPoint();
    this.player = this.makeActor(this.skinOf(this.heroId), sp.x, sp.y);
    this.physics.add.collider(this.player, this.obstacles);
    // Шаги — на кадрах, где нога касается земли
    this.player.on('animationupdate', (anim, frame) => {
      if (anim.key.endsWith('_walk') && (frame.index === 2 || frame.index === 5)) {
        this.sfx('s_step', { volume: 0.35, vary: 0.25 });
      }
    });

    this.companions = this.makeCompanions(sp);

    this.projectiles = [];
    this.fxG = this.add.graphics().setDepth(9000);     // шкала замаха над героем
    this.shield = this.add.image(0, 0, 'shield').setVisible(false);
    this.enemies = this.physics.add.group();
    this.physics.add.collider(this.enemies, this.obstacles);
    this.physics.add.collider(this.enemies, this.enemies);
    this.spawnEnemies();

    // Кровь, искры, вонь
    this.blood = this.add.particles(0, 0, 'px', {
      speed: { min: 40, max: 150 }, angle: { min: 200, max: 340 }, gravityY: 300,
      lifespan: { min: 300, max: 800 }, scale: { start: 1.6, end: 0.6 }, tint: WORLD.blood, emitting: false,
    }).setDepth(5000);
    this.sparks = this.add.particles(0, 0, 'px', {
      speed: { min: 60, max: 200 }, lifespan: { min: 100, max: 260 }, scale: { start: 1, end: 0 },
      tint: [0xffffff, 0xffe08a, 0xffb040], blendMode: 'ADD', emitting: false,
    }).setDepth(5002);
    this.stinkFx = this.add.particles(0, 0, 'px', {
      speedY: { min: -18, max: -6 }, speedX: { min: -8, max: 8 }, x: { min: -10, max: 10 },
      lifespan: 1300, scale: { start: 1.4, end: 2.8 }, alpha: { start: 0.7, end: 0 }, tint: WORLD.stink,
      frequency: 60, emitting: false,
    }).setDepth(5001);
    this.stinkFx.startFollow(this.player, 0, -30);
  }

  makeCompanions(sp) {
    return HERO_IDS.filter((id) => id !== this.heroId).map((id, i) => {
      const s = this.makeActor(this.skinOf(id), sp.x - 30 + i * 60, sp.y + 24);
      s.cid = id;
      s.side = i === 0 ? -1 : 1;
      const d = derive(HEROES[id].stats, this.saveData.level);
      s.maxHp = Math.round(d.maxHp * 0.8); s.hp = s.maxHp;
      s.dmg = d.damage * 0.55; s.speed = d.speed * 1.05;
      s.cool = WEAPONS[this.weaponFor(id)].cooldown * 2.2; s.nextHit = 0; s.down = false; s.revive = 0;
      s.nextHeal = 0; s.nextIdleBark = this.time.now + Phaser.Math.Between(15000, 30000);
      this.physics.add.collider(s, this.obstacles);
      return s;
    });
  }

  clearEnemies() { this.enemies.getChildren().forEach((e) => this.clearBurn(e)); this.enemies.clear(true, true); }

  spawnEnemy(type, x, y) {
    const T = ENEMY_TYPES[type];
    const e = this.makeActor(T.skin || type, x, y, T.body);
    this.enemies.add(e);
    e.T = T; e.type = type; e.hp = T.hp + this.saveData.level * 5; e.maxHp = e.hp; e.state = 'idle'; e.until = 0; e.comboQ = [];
    e.dmg = T.dmg * enemyDmgMul(this.saveData.level);   // враг может ответить на блок раньше, чем начнёт свою серию
    e.home = { x, y };
    e.anims.setProgress(Math.random());   // чтобы не дышали в унисон
    return e;
  }

  // ---------- ВВОД ----------
  buildInput() {
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = this.input.keyboard.addKeys({
      up: K.W, down: K.S, left: K.A, right: K.D,
      up2: K.UP, down2: K.DOWN, left2: K.LEFT, right2: K.RIGHT,
      sprint: K.SHIFT, block: K.CTRL, block2: K.F,
    });
    // ЛКМ: нажал — замах, отпустил — удар (держал дольше — сильный удар). ПКМ — щит.
    this.input.mouse?.disableContextMenu();
    this.mouseBlock = false;
    this.input.on('pointerdown', (p) => {
      if (p.rightButtonDown()) this.mouseBlock = true;
      else if (p.leftButtonDown()) this.startCharge(true);
    });
    this.input.on('pointerup', (p) => {
      if (p.rightButtonReleased()) this.mouseBlock = false;
      if (p.leftButtonReleased()) this.releaseCharge(true);
    });
    this.input.keyboard.on('keyup-J', () => this.releaseCharge(false));
    // Защита от «залипания»: Ctrl+W/S/D — сочетания браузера. Если всплыло окно браузера,
    // отпускание клавиш до игры не доходит, и Ctrl (щит) считался зажатым навсегда:
    // герой стоял и не реагировал. Сверяем с реальным состоянием клавиш и мыши.
    const unstick = (e) => {
      if (!e.ctrlKey && this.keys.block.isDown) this.keys.block.reset();
      if (!e.shiftKey && this.keys.sprint.isDown) this.keys.sprint.reset();
    };
    const onMouse = (e) => { if (this.mouseBlock && !(e.buttons & 2)) this.mouseBlock = false; };
    const resetAll = () => { this.input.keyboard.resetKeys(); this.mouseBlock = false; this.charge = null; };
    // браузерные сочетания с Ctrl, которые можно отменить (сохранить, закладка, выделить всё)
    const noCtrl = (e) => { if (e.ctrlKey && ['KeyS', 'KeyD', 'KeyA', 'KeyF', 'KeyW'].includes(e.code)) e.preventDefault(); };
    window.addEventListener('keydown', unstick); window.addEventListener('keyup', unstick);
    window.addEventListener('keydown', noCtrl);
    window.addEventListener('mousemove', onMouse);
    window.addEventListener('blur', resetAll);
    document.addEventListener('visibilitychange', resetAll);
    this.events.once('shutdown', () => {
      window.removeEventListener('keydown', unstick); window.removeEventListener('keyup', unstick);
      window.removeEventListener('keydown', noCtrl);
      window.removeEventListener('mousemove', onMouse);
      window.removeEventListener('blur', resetAll);
      document.removeEventListener('visibilitychange', resetAll);
    });
    // 1/2/3 — сменить героя, X или колесо мыши — сменить оружие
    ['ONE', 'TWO', 'THREE'].forEach((k, i) => this.input.keyboard.on(`keydown-${k}`, () => this.switchHero(HERO_IDS[i])));
    this.input.keyboard.on('keydown-X', () => this.cycleWeapon(1));
    this.input.on('wheel', (_p, _o, _dx, dy) => this.cycleWeapon(dy > 0 ? 1 : -1));
    this.input.keyboard.on('keydown-SPACE', (ev) => {
      if (this.dialogue.active) return ev.repeat ? undefined : this.dialogue.next();   // зажатая клавиша не листает
      if (this.closeCard && !ev.repeat) return this.closeCard();
      if (this.busy) return;
      this.tryDodge();
    });
    this.input.keyboard.on('keydown-J', (ev) => { if (!ev.repeat) this.startCharge(false); });
    // Карта и план действий: Tab или Q
    this.input.keyboard.addCapture('TAB');
    this.input.keyboard.on('keydown-TAB', () => this.openMap());
    this.input.keyboard.on('keydown-Q', () => this.openMap());
    this.input.keyboard.on('keydown-R', () => this.tryRage());
    this.input.keyboard.on('keydown-E', (ev) => {
      if (ev.repeat) return;
      if (this.closeCard) return this.closeCard();
      if (this.dialogue.active) return this.dialogue.next();
      if (this.nearest && !this.dead && !this.levelUpOpen && !this.busy) this.nearest.action();
    });
    // L — пропустить: карточку с фразой, разговор или сцену, если локация это умеет
    this.input.keyboard.on('keydown', (ev) => {
      if (ev.code !== 'KeyL' || ev.repeat || this.leaving) return;
      if (this.closeCard) this.closeCard(); else if (this.dialogue.active) this.dialogue.skip(); else this.skipScene?.();
    });
    this.facing = new Phaser.Math.Vector2(1, 0);
  }

  // ---------- ХАРАКТЕРИСТИКИ ----------
  stats() {
    const s = { ...this.hero.stats };
    for (const k of Object.keys(s)) s[k] += this.saveData.bonus[k];
    return s;
  }

  recalc(full = false) {
    this.d = derive(this.stats(), this.saveData.level);
    this.d.speed *= 1.15;   // миры большие
    if (full || !this.st) {
      const keep = this.registry.get('stinkUntil') || 0;
      this.st = { hp: this.d.maxHp, stamina: this.d.maxStamina, rage: 0, raging: 0, stinkUntil: this.st?.stinkUntil || keep };
    }
  }

  // ---------- ЦИКЛ ----------
  update(time, delta) {
    this.updateWorld(time, delta);
    const dtPlay = Math.min(delta, 100);
    this.saveData.stats.time += dtPlay; this.saveData.stats[this.heroId] += dtPlay;
    if (!this.dead && !this.leaving) this.tutor.update(delta);
    if (this.dead || this.levelUpOpen || this.leaving) return;
    const dt = delta / 1000;
    this.updatePlayer(time, dt);
    if (this.dialogue.active) {
      // пока идёт разговор, мир замирает: никто не нападает
      [...this.companions, ...this.enemies.getChildren(), ...this.npcs].forEach((s) => {
        s.setVelocity(0); if (!s.down && !s.npc?.down) this.loco(s, false);
      });
    } else {
      this.updateCompanions(time);
      this.updateEnemies(time);
      this.updateNpcs(time);
    }
    this.updateProjectiles(delta / 1000);
    this.updateBurns(time);
    this.updateBossBar();
    this.drawPlayerFx(time);
    this.updateProximity();
    this.updateMusic(time);

    // Сортировка по глубине: кто ниже на экране — тот ближе
    this.player.setDepth(this.player.y);
    this.companions.forEach((c) => c.setDepth(c.down ? c.y - 20 : c.y));
    this.enemies.getChildren().forEach((e) => e.setDepth(e.y));
    this.stinkFx.emitting = time < this.st.stinkUntil;

    for (const ex of this.exits) {
      if (!ex.rect.contains(this.player.x, this.player.y)) continue;
      if (this.exitLocked?.()) {   // посреди боя не сбежать: отталкиваем от края
        const c = this.player, sp = this.spawnPoint(), a = Phaser.Math.Angle.Between(c.x, c.y, sp.x, sp.y);
        this.lungeUntil = time + 60; c.setVelocity(Math.cos(a) * 160, Math.sin(a) * 160);
        if (time > (this.nextLockSay || 0)) { this.nextLockSay = time + 2500; this.floatText(c.x, c.y - 70, 'Не сбежать: сначала бой', '#ff9a3a', 9); }
        break;
      }
      ex.go(); break;
    }
  }

  bossMusic() { return 'm_boss'; }   // у босса может быть своя тема

  updateMusic(time) {
    if (time < this.nextMusicCheck) return;
    this.nextMusicCheck = time + 400;
    const p = this.player;
    const fight = this.enemies.getChildren().some((e) => e.state !== 'idle' && (e.state !== 'intro' || this.bossBar)
      && Phaser.Math.Distance.Between(e.x, e.y, p.x, p.y) < 260);
    let key = this.musicMode;
    if (fight) { key = this.bossBar ? this.bossMusic() : 'm_battle'; this.calmSince = time; }
    else if ((this.musicMode !== 'm_battle' && this.musicMode !== this.bossMusic()) || time - this.calmSince > 3500) key = this.calmMusic();
    if (key !== this.musicMode) {
      this.musicMode = key;
      audio(this.game).music(key, this, key === 'm_battle' ? 600 : 2000);
    }
  }

  updatePlayer(time, dt) {
    const k = this.keys, p = this.player, st = this.st;
    // сюжетная сцена или мини-игра прямо в локации: герой стоит
    if (this.busy) { p.setVelocity(0); if (time > p.animLock) this.loco(p, false); return; }
    this.blocking = (k.block.isDown || k.block2.isDown || this.mouseBlock) && !this.dodging && !this.dialogue.active
      && time > (this.guardBrokenUntil || 0) && st.stamina > 0;
    const regen = this.blocking ? 6 : this.sprinting ? -28 : 26;
    st.stamina = Phaser.Math.Clamp(st.stamina + regen * dt, 0, this.d.maxStamina);
    if (st.raging && time > st.raging) { st.raging = 0; p.clearTint(); }

    if (this.dialogue.active || this.cinematic) { p.setVelocity(0); this.loco(p, false); return; }
    if (this.dodging) return;
    if (time < this.lungeUntil) return;

    const v = this.moveInput();
    const vx = v.x;
    const attacking = time < p.animLock;
    // Щит: присел и закрылся — можно медленно шагать, лицом к курсору (или куда смотрели)
    if (this.blocking) {
      const bs = this.d.speed * 0.4;
      p.setVelocity(v.x * bs, v.y * bs);
      this.sprinting = false;
      if (time - this.input.activePointer.moveTime < 2000) {
        const wp = this.input.activePointer.positionToCamera(this.cameras.main);
        const a = Phaser.Math.Angle.Between(p.x, p.y - 24, wp.x, wp.y);
        this.facing.set(Math.cos(a), Math.sin(a));
      }
      p.setFlipX(this.facing.x < 0);
      if (time > p.animLock) { p.anims.stop(); p.setFrame(this.cache.json.get('anims')[p.texture.key].idle[0]); }
      p.setScale(1, 0.9);
      return;
    }
    p.setScale(1);
    this.sprinting = k.sprint.isDown && v.lengthSq() > 0 && st.stamina > 2 && !attacking && !this.charge;
    p.anims.timeScale = this.sprinting ? 1.6 : 1;
    if (v.lengthSq() > 0) {
      v.normalize();
      this.facing.copy(v);
      if (vx && !attacking) p.setFlipX(vx < 0);
    }
    // во время удара двигаемся медленнее — удар «весит»
    const speed = this.d.speed * (st.raging ? 1.15 : 1) * (attacking ? 0.35 : 1) * (this.sprinting ? 1.6 : 1) * (this.charge ? 0.5 : 1);
    if (this.sprinting && Math.random() < 0.25) {
      this.add.particles(p.x, p.y, 'px', { speed: { min: 5, max: 20 }, lifespan: 300, scale: { start: 1.2, end: 0 }, tint: 0x6a6040,
        alpha: { start: 0.5, end: 0 }, emitting: false }).setDepth(p.y - 1).explode(2);
    }
    p.setVelocity(v.x * speed, v.y * speed);
    this.loco(p, v.lengthSq() > 0);
  }

  tryDodge() {
    const st = this.st, p = this.player;
    if (this.dodging || this.dead || this.leaving || this.levelUpOpen || st.stamina < 20) return;
    st.stamina -= 20;
    this.dodging = true;
    this.charge = null;
    p.setScale(1);
    // перекат туда, куда жмёшь стрелки/WASD; стоишь на месте — туда, куда смотришь
    const mv = this.moveInput();
    const dir = (mv.lengthSq() > 0 ? mv : this.facing.clone()).normalize();
    this.facing.copy(dir);
    if (dir.x) p.setFlipX(dir.x < 0);
    p.setVelocity(dir.x * 270, dir.y * 270);
    this.oneShot(p, 'dodge', { frameRate: 18 });
    this.sfx('s_dodge', { volume: 0.6 });
    this.add.particles(p.x, p.y, 'px', { speed: { min: 10, max: 40 }, angle: { min: 180, max: 360 }, lifespan: 400,
      scale: { start: 1.4, end: 0 }, tint: 0x6a6040, alpha: { start: 0.6, end: 0 }, emitting: false }).setDepth(p.y - 1).explode(10);
    this.time.delayedCall(230, () => {
      this.dodging = false;
      p.setVelocity(dir.x * 60, dir.y * 60);
    });
  }

  tryRage() {
    if (this.st.rage < 100 || this.st.raging) return;
    this.st.rage = 0;
    this.st.raging = this.time.now + 7000;
    this.player.setTint(0xff6060);
    this.cameras.main.flash(200, 120, 0, 0);
    this.cameras.main.shake(250, 0.008);
    this.sfx('s_rage');
    this.floatText(this.player.x, this.player.y - 70, 'ЯРОСТЬ!', '#d8283a', 12);
  }

  moveInput() {
    const k = this.keys;
    let vx = 0, vy = 0;
    if (k.left.isDown || k.left2.isDown) vx -= 1;
    if (k.right.isDown || k.right2.isDown) vx += 1;
    if (k.up.isDown || k.up2.isDown) vy -= 1;
    if (k.down.isDown || k.down2.isDown) vy += 1;
    if (this.time.now < (this.drunkUntil || 0)) { vx = -vx; vy = -vy; }   // пьяные ягоды: всё наоборот
    const v = new Phaser.Math.Vector2(vx, vy);
    return v.lengthSq() > 0 ? v.normalize() : v;
  }

  // ---------- ОРУЖИЕ ----------
  weaponFor(heroId) {
    const list = weaponsOf(heroId, this.saveData.level);
    const pick = this.saveData.weapons?.[heroId];
    return list.includes(pick) ? pick : list[0];
  }

  get weapon() { return WEAPONS[this.weaponFor(this.heroId)]; }

  // Спрайт героя зависит от оружия: у Вальдера в руках меч, молот или алебарда
  skinOf(heroId) {
    if (heroId !== 'valder') return heroId;
    const w = this.weaponFor('valder');
    return w === 'warhammer' ? 'valder_hammer' : w === 'halberd' ? 'valder_halberd' : 'valder';
  }

  cycleWeapon(dir) {
    if (this.dead || this.levelUpOpen || this.dialogue?.active) return;
    const list = weaponsOf(this.heroId, this.saveData.level);
    if (list.length < 2) { this.floatText(this.player.x, this.player.y - 76, 'Другого оружия пока нет', '#a898a8', 8); return; }
    const i = (list.indexOf(this.weaponFor(this.heroId)) + dir + list.length) % list.length;
    this.saveData.weapons = { ...(this.saveData.weapons || {}), [this.heroId]: list[i] };
    this.sfx('s_click');
    this.floatText(this.player.x, this.player.y - 76, WEAPONS[list[i]].name, '#e0c890', 9);
    const skin = this.skinOf(this.heroId);
    if (this.player.texture.key !== skin) this.retexture(this.player, skin);
  }

  // Замах: держишь кнопку — шкала растёт; отпустил — удар. Полная шкала = сильный удар.
  startCharge(fromMouse) {
    if (this.busy) return;
    if (this.dead || this.dodging || this.dialogue.active || this.levelUpOpen || this.leaving || this.cinematic || this.blocking) return;
    if (this.charge) return;
    this.charge = { t0: this.time.now, mouse: fromMouse };
  }

  chargePower() {
    if (!this.charge) return 0;
    return Phaser.Math.Clamp((this.time.now - this.charge.t0 - 140) / 460, 0, 1);
  }

  releaseCharge(fromMouse) {
    if (!this.charge) return;
    const heavy = this.chargePower() >= 1;
    this.charge = null;
    this.tryAttack(fromMouse, heavy);
  }

  tryAttack(fromMouse, heavy = false) {
    if (this.dead || this.dodging || this.dialogue.active || this.levelUpOpen || this.leaving || this.cinematic || this.blocking) return;
    const now = this.time.now, w = this.weapon, st = this.st, p = this.player;
    if (now < this.nextAttack) return;
    const cost = w.cost * (heavy ? 1.6 : 1);
    if (st.stamina < cost) { this.events.emit('noStamina'); return; }
    st.stamina -= cost;
    this.swings++;
    this.nextAttack = now + w.cooldown * (heavy ? 1.25 : 1);
    this.combo = ((this.combo || 0) + 1) % 2;

    let ang;
    if (fromMouse) {
      const wp = this.input.activePointer.positionToCamera(this.cameras.main);
      ang = Phaser.Math.Angle.Between(p.x, p.y - 24, wp.x, wp.y);
      this.facing.set(Math.cos(ang), Math.sin(ang));
    } else ang = Math.atan2(this.facing.y, this.facing.x);
    this.aimMouse = fromMouse;
    p.setFlipX(Math.cos(ang) < 0);

    // число кадров удара у героев разное: скорость анимации подгоняем под оружие
    const nAtk = this.anims.get(`${p.texture.key}_attack`)?.frames.length || 5;
    const fps = Math.max(14, nAtk / (w.cooldown * 0.9 / 1000)) * (heavy ? 0.85 : 1);
    const len = this.oneShot(p, 'attack', { frameRate: fps });
    const dmg = this.d.damage * w.dmg * (heavy ? 1.9 : 1) * (st.raging ? 2 : 1);
    if (heavy) this.floatText(p.x, p.y - 80, 'СИЛЬНЫЙ!', '#ffe08a', 9);

    if (w.kind === 'melee') {
      this.sfx(heavy ? 's_swing_heavy' : 's_swing', { volume: 0.7 });
      this.time.delayedCall(len * 0.4, () => this.meleeHit(w, ang, dmg, heavy));
    } else if (w.kind === 'arrow') {
      this.time.delayedCall(len * 0.55, () => {
        if (this.dead) return;
        this.sfx('s_throw', { volume: 0.6, rate: 1.4 });
        const n = w.spread || 1;
        for (let i = 0; i < n; i++) {
          const a = ang + (i - (n - 1) / 2) * 0.17;
          this.spawnProjectile({ x: p.x + Math.cos(a) * 14, y: p.y - 26 + Math.sin(a) * 8, ang: a, speed: w.speed * (heavy ? 1.3 : 1),
            dmg: dmg / (n > 1 ? 1.2 : 1), owner: 'player', tex: 'arrow', pierce: (w.pierce || 1) + (heavy ? 1 : 0), heavy, life: 900 });
        }
      });
    } else {
      this.time.delayedCall(len * 0.45, () => this.castSpell(w, ang, dmg, heavy, p, 'player'));
    }
  }

  meleeHit(w, ang, dmg, heavy) {
    const p = this.player;
    if (this.dead) return;
    const range = w.range * RANGE_K * (heavy ? 1.25 : 1);
    this.swingSmear(p.x, p.y - 26, ang, range, w.arc, heavy, this.combo === 1, this.hero.color);
    this.lungeUntil = this.time.now + 90;
    p.setVelocity(Math.cos(ang) * (heavy ? 140 : 90), Math.sin(ang) * (heavy ? 140 : 90));
    const inArc = (tx, ty) => {
      const dist = Phaser.Math.Distance.Between(p.x, p.y - 24, tx, ty);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(p.x, p.y - 24, tx, ty) - ang));
      return dist < 18 || (dist < range + 16 && diff < w.arc / 2 + 0.4);   // вплотную угол уже ничего не значит
    };
    let hitAny = false;
    this.enemies.getChildren().slice().forEach((e) => {
      const bw = e.T.hurtW || 0;
      if (inArc(e.x, e.y - 20) || (bw && (inArc(e.x - bw, e.y - 20) || inArc(e.x + bw, e.y - 20)))) {
        hitAny = true;
        this.hitEnemy(e, dmg * Phaser.Math.FloatBetween(0.85, 1.15), ang, heavy || !!w.stun, false, w.stun);
      }
    });
    if (this.onSwing(inArc, ang, heavy)) hitAny = true;
    if (hitAny) this.hitStop(heavy ? 90 : 50);
  }

  // Магия Эдрика (и его же как спутника): искра, огненный шар, цепная молния
  castSpell(w, ang, dmg, heavy, caster, owner) {
    if (!caster.active || (owner === 'player' && this.dead)) return;
    const x = caster.x + Math.cos(ang) * 16, y = caster.y - 30 + Math.sin(ang) * 8;
    if (w.fx === 'chain') {
      this.sfx('s_rage', { volume: 0.35, rate: 1.8 });
      const hit = new Set();
      let from = { x, y }, n = (w.chain || 3) + (heavy ? 1 : 0);
      // первая цель — ближайшая к линии взгляда в пределах дальности
      let cur = null, best = Infinity;
      this.enemies.getChildren().forEach((e) => {
        const d = Phaser.Math.Distance.Between(x, y, e.x, e.y - 22);
        const off = Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(x, y, e.x, e.y - 22) - ang));
        if (d < w.range && off < 0.9 && d + off * 80 < best) { best = d + off * 80; cur = e; }
      });
      if (!cur) { this.zap(x, y, x + Math.cos(ang) * 60, y + Math.sin(ang) * 60); return; }
      while (cur && n-- > 0) {
        this.zap(from.x, from.y, cur.x, cur.y - 22);
        hit.add(cur);
        const a = Phaser.Math.Angle.Between(from.x, from.y, cur.x, cur.y);
        from = { x: cur.x, y: cur.y - 22 };
        this.hitEnemy(cur, dmg, a, heavy, owner !== 'player', 0, 'magic');
        if (owner === 'player') this.addBurn(cur, 1);
        let next = null, nb = 100;
        this.enemies.getChildren().forEach((e) => {
          if (hit.has(e) || !e.active) return;
          const d = Phaser.Math.Distance.Between(from.x, from.y, e.x, e.y - 22);
          if (d < nb) { nb = d; next = e; }
        });
        cur = next;
      }
      return;
    }
    const fire = w.fx === 'fire';
    this.sfx('s_heal', { volume: 0.4, rate: fire ? 0.7 : 1.6 });
    let homing = null, turn = 0;
    if (owner === 'player') { const aa = this.aimAssist(x, y, ang); ang = aa.ang; homing = aa.target; turn = aa.turn || 0; }
    this.spawnProjectile({ x, y, ang, speed: w.speed, dmg, owner, tex: 'glow', heavy, homing, turn, burn: owner === 'player' ? (fire ? 2 : 1) + (heavy ? 1 : 0) : 0,
      tint: fire ? 0xff7a2a : 0x9af0ff, scale: (fire ? 0.45 : 0.3) * (heavy ? 1.4 : 1), add: true,
      aoe: fire ? w.aoe * (heavy ? 1.4 : 1) : 0, life: 1100, trail: fire ? [0xffd070, 0xff6020] : [0xffffff, 0x6ff0e0] });
  }

  zap(x1, y1, x2, y2) {
    const g = this.add.graphics().setDepth(9500).setBlendMode('ADD');
    const pts = [[x1, y1]];
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      pts.push([Phaser.Math.Linear(x1, x2, t) + Phaser.Math.Between(-6, 6), Phaser.Math.Linear(y1, y2, t) + Phaser.Math.Between(-6, 6)]);
    }
    pts.push([x2, y2]);
    [[3, 0x6ff0e0, 0.5], [1, 0xffffff, 1]].forEach(([wd, c, a]) => {
      g.lineStyle(wd, c, a).beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      pts.slice(1).forEach(([px, py]) => g.lineTo(px, py)); g.strokePath();
    });
    this.tweens.add({ targets: g, alpha: 0, duration: 260, onComplete: () => g.destroy() });
  }

  // ---------- СНАРЯДЫ (стрелы, магия, болты врагов) ----------
  spawnProjectile(o) {
    const img = this.add.image(o.x, o.y, o.tex).setRotation(o.ang).setDepth(o.y + 40);
    if (o.tint) img.setTint(o.tint);
    if (o.scale) img.setScale(o.scale);
    if (o.add) img.setBlendMode('ADD');
    let trail = null;
    if (o.trail) {
      trail = this.add.particles(0, 0, 'px', { speed: { min: 2, max: 12 }, lifespan: 260, scale: { start: 1.4, end: 0 },
        tint: o.trail, blendMode: 'ADD', frequency: 20 }).setDepth(o.y + 39);
      trail.startFollow(img);
    }
    this.projectiles.push({ ...o, img, trail, vx: Math.cos(o.ang) * o.speed, vy: Math.sin(o.ang) * o.speed, born: this.time.now,
      pierce: o.pierce || 1, hit: new Set() });
  }

  updateProjectiles(dt) {
    const now = this.time.now, p = this.player;
    for (const pr of this.projectiles) {
      if (pr.dead) continue;
      if (pr.homing && pr.homing.active && pr.homing.hp > 0) {
        // доворот к цели с ограниченной скоростью поворота
        const want = Phaser.Math.Angle.Between(pr.x, pr.y, pr.homing.x, pr.homing.y - 22);
        const diff = Phaser.Math.Angle.Wrap(want - pr.ang);
        if (Math.abs(diff) < 1.4) {
          pr.ang += Phaser.Math.Clamp(diff, -pr.turn * dt, pr.turn * dt);
          pr.vx = Math.cos(pr.ang) * pr.speed; pr.vy = Math.sin(pr.ang) * pr.speed;
          pr.img.setRotation(pr.ang);
        } else pr.homing = null;   // пролетел мимо — дальше летит прямо
      }
      pr.x += pr.vx * dt; pr.y += pr.vy * dt;
      pr.img.setPosition(pr.x, pr.y).setDepth(pr.y + 40);
      if (now - pr.born > pr.life || pr.x < 0 || pr.y < 0 || pr.x > this.worldW || pr.y > this.worldH) { this.endProjectile(pr, true); continue; }
      if (pr.owner === 'enemy') {
        // по героям: щит ловит, перекат проскакивает
        const tgs = [p, ...this.companions.filter((c) => !c.down)];
        for (const t of tgs) {
          if (Phaser.Math.Distance.Between(pr.x, pr.y, t.x, t.y - 24) > 13) continue;
          if (t === p && this.dodging) continue;
          if (t === p && this.blockCovers(pr.x - pr.vx, pr.y - pr.vy)) {
            this.blockedFx(pr.dmg * 0.6, 'щит!');
          } else this.damageTarget(t, pr.dmg, null);
          this.endProjectile(pr);
          break;
        }
        continue;
      }
      // стоит вплотную к камню или дереву и врагов рядом нет — выстрел попадает в них, а не вылетает из-за их спины
      if (pr.point === undefined) pr.point = pr.owner === 'player' && !this.enemies.getChildren().some((e) => Phaser.Math.Distance.Between(e.x, e.y, pr.x, pr.y) < 150);
      const point = pr.point && { x: this.player.x, y: this.player.y - 24 };
      pr.point = false;
      if (pr.owner === 'player' && this.onSwing((tx, ty) => Phaser.Math.Distance.Between(pr.x, pr.y, tx, ty) < 16 || (point && Phaser.Math.Distance.Between(point.x, point.y, tx, ty) < 20), pr.ang, pr.heavy, pr.tex === 'arrow' ? 'arrow' : 'magic')) {
        this.endProjectile(pr); continue;
      }
      for (const e of this.enemies.getChildren()) {
        if (pr.hit.has(e) || Phaser.Math.Distance.Between(pr.x, pr.y, e.x, e.y - 22) > 14 + (e.T.hurtW || 0) * 0.8) continue;
        pr.hit.add(e);
        if (pr.aoe) { this.endProjectile(pr); break; }
        this.hitEnemy(e, pr.dmg, pr.ang, pr.heavy, pr.owner === 'companion', 0, pr.tex === 'arrow' ? 'arrow' : 'magic');
        if (pr.burn) this.addBurn(e, pr.burn);
        if (--pr.pierce <= 0) { this.endProjectile(pr); break; }
      }
    }
    this.projectiles = this.projectiles.filter((pr) => !pr.dead);
  }

  endProjectile(pr, expired = false) {
    pr.dead = true;
    pr.trail?.stop(); this.time.delayedCall(300, () => pr.trail?.destroy());
    if (pr.aoe) {
      // огненный шар взрывается: урон всем рядом
      const boom = this.add.image(pr.x, pr.y, 'glow').setTint(0xff8a2a).setBlendMode('ADD').setScale(0.4).setDepth(9400);
      this.tweens.add({ targets: boom, scale: pr.aoe / 24, alpha: 0, duration: 320, onComplete: () => boom.destroy() });
      this.sparks.explode(18, pr.x, pr.y);
      this.sfx('s_hit', { volume: 0.6, rate: 0.6 });
      this.enemies.getChildren().slice().forEach((e) => {
        const d = Phaser.Math.Distance.Between(pr.x, pr.y, e.x, e.y - 22);
        if (d < pr.aoe) {
          this.hitEnemy(e, pr.dmg * (d < pr.aoe / 2 ? 1 : 0.6), Phaser.Math.Angle.Between(pr.x, pr.y, e.x, e.y), pr.heavy, pr.owner === 'companion', 0, 'magic');
          if (pr.burn) this.addBurn(e, pr.burn);
        }
      });
    } else if (!expired) this.sparks.explode(4, pr.x, pr.y);
    if (pr.tex === 'arrow' && expired) {
      // стрела втыкается в землю
      this.tweens.add({ targets: pr.img, alpha: 0, duration: 800, delay: 400, onComplete: () => pr.img.destroy() });
    } else pr.img.destroy();
  }

  // Щит закрывает переднюю полусферу (±70°)
  blockCovers(fx, fy) {
    if (!this.blocking) return false;
    const p = this.player;
    const a = Phaser.Math.Angle.Between(p.x, p.y - 24, fx, fy);
    return Math.abs(Phaser.Math.Angle.Wrap(a - Math.atan2(this.facing.y, this.facing.x))) < 1.25;
  }

  blockedFx(cost, label) {
    const p = this.player, st = this.st;
    st.stamina -= cost;
    this.sparks.explode(10, p.x + this.facing.x * 12, p.y - 24 + this.facing.y * 8);
    this.sfx('s_metal', { volume: 0.7 });
    this.floatText(p.x, p.y - 70, label, '#9ad0ff', 9);
    if (st.stamina <= 0) {
      // щит пробит: на полсекунды без защиты
      st.stamina = 0;
      this.guardBrokenUntil = this.time.now + 700;
      this.floatText(p.x, p.y - 82, 'Щит пробит!', '#ff9a3a', 10);
      this.cameras.main.shake(120, 0.006);
    }
  }

  // Шкала замаха над головой и щит перед героем
  drawPlayerFx(time) {
    const g = this.fxG, p = this.player;
    g.clear();
    const pw = this.chargePower();
    if (this.charge && time - this.charge.t0 > 140) {
      const x = p.x - 14, y = p.y - frameOf(p.texture.key).feet * 0.82 - 6;
      g.fillStyle(0x0e0c12, 1).fillRect(x - 1, y - 1, 30, 5);
      g.fillStyle(pw >= 1 ? 0xffe08a : 0xb0a080, 1).fillRect(x, y, Math.round(28 * pw), 3);
      if (pw >= 1 && Math.floor(time / 90) % 2) g.fillStyle(0xffffff, 0.8).fillRect(x, y, 28, 1);
    }
    const sh = this.shield;
    sh.setVisible(!!this.blocking);
    if (this.blocking) {
      const a = Math.atan2(this.facing.y, this.facing.x);
      sh.setPosition(p.x + Math.cos(a) * 12, p.y - 20 + Math.sin(a) * 7).setFlipX(this.facing.x < 0)
        .setDepth(p.y + (this.facing.y < -0.3 ? -1 : 1));
    }
  }

  // ---------- СМЕНА ГЕРОЯ ----------
  retexture(s, key) {
    const f = frameOf(key), body = [18, 10, 31, 66];
    s.setTexture(key, 0).setOrigin(0.5, originY(key)).setScale(1);
    s.body.setSize(body[0], body[1]).setOffset(body[2] + (f.w - 80) / 2, body[3] + (f.feet - 77.6));
    s.animLock = 0;
    s.play(`${key}_idle`);
  }

  switchHero(id) {
    if (id === this.heroId || this.dead || this.levelUpOpen || this.dialogue.active || this.leaving || this.dodging) return;
    if (this.time.now - (this.levelUpClosedAt || 0) < 300) return;   // цифры только что выбирали очки
    const c = this.companions.find((x) => x.cid === id);
    if (!c) return;
    if (c.down) { this.floatText(c.x, c.y - 60, 'Без сознания — сначала подними', '#a898a8', 8); return; }
    const old = this.heroId, p = this.player;
    const pFrac = this.st.hp / this.d.maxHp, cFrac = c.hp / c.maxHp;
    this.charge = null; this.blocking = false;
    this.retexture(p, this.skinOf(id));
    this.retexture(c, this.skinOf(old));
    c.cid = old;
    const d = derive(HEROES[old].stats, this.saveData.level);
    c.maxHp = Math.round(d.maxHp * 0.8); c.hp = Math.max(1, Math.round(c.maxHp * pFrac));
    c.dmg = d.damage * 0.55; c.speed = d.speed * 1.05; c.cool = WEAPONS[this.weaponFor(old)].cooldown * 2.2;
    this.heroId = id; this.hero = HEROES[id]; this.saveData.hero = id;
    this.recalc(false);
    this.st.hp = Math.max(1, Math.round(this.d.maxHp * cFrac));
    this.st.stamina = Math.min(this.st.stamina, this.d.maxStamina);
    if (this.st.raging) p.setTint(0xff6060);
    [p, c].forEach((s) => this.add.particles(s.x, s.y - 30, 'px', { speed: { min: 20, max: 60 }, lifespan: 400, scale: { start: 1.4, end: 0 },
      tint: [0xffffff, HEROES[s === p ? id : old].color], blendMode: 'ADD', emitting: false }).setDepth(9000).explode(16));
    this.sfx('s_click');
    this.floatText(p.x, p.y - 80, `${this.hero.name}: ${this.weapon.name}`, '#e0c890', 9);
    save(this.saveData);
  }

  // Светящийся шлейф клинка
  swingSmear(x, y, ang, range, arc, heavy, flip, color) {
    const sm = this.add.image(x, y, 'smear').setOrigin(0, 0.5).setRotation(ang)
      .setBlendMode('ADD').setDepth(y + 40).setFlipY(flip)
      .setScale(range / 66, (range / 66) * Math.min(1.4, arc / 1.2));
    sm.setTint(heavy ? 0xffffff : 0xdde8ff);
    const sm2 = this.add.image(x, y, 'smear').setOrigin(0, 0.5).setRotation(ang)
      .setBlendMode('ADD').setDepth(y + 39).setFlipY(flip).setTint(color).setAlpha(0.6)
      .setScale(sm.scaleX * 1.12, sm.scaleY * 1.12);
    this.tweens.add({ targets: [sm, sm2], alpha: 0, scaleX: sm.scaleX * 1.15, duration: heavy ? 220 : 150, ease: 'Quad.out',
      onComplete: () => { sm.destroy(); sm2.destroy(); } });
  }

  // Хитстоп: короткая заморозка — удар ощущается тяжёлым
  hitStop(ms) {
    this.physics.world.pause();
    const all = [this.player, ...this.enemies.getChildren()];
    all.forEach((s) => s.anims.pause());
    this.time.delayedCall(ms, () => {
      if (!this.levelUpOpen && !this.dead) this.physics.world.resume();
      all.forEach((s) => s.active && s.anims.resume());
    });
  }

  // ---------- УРОН ----------
  // Множитель урона по врагу: kind — melee | arrow | magic. Локация может сделать босса стойким к чему-то.
  hitMul() { return 1; }

  // вернуть врагу его обычный цвет после вспышки
  untint(e) { if (e.baseTint) e.setTint(e.baseTint); else e.clearTint(); }

  hitEnemy(e, dmg, ang, heavy, byCompanion = false, stun = 0, kind = 'melee') {
    if (!e.active || e.hp <= 0) return;
    const mul = this.hitMul(e, kind);
    if (mul < 0.5) {   // почти не берёт: искры и звон вместо крови
      this.sparks.explode(8, e.x - Math.cos(ang) * 20, e.y - 30);
      this.sfx('s_metal', { volume: 0.45, rate: 1.3 });
      this.onResist?.(e, kind);
      e.hp -= dmg * mul;
      if (mul > 0) this.floatText(e.x, e.y - 58, Math.max(1, Math.round(dmg * mul)).toString(), '#8a90a0', 8);
      if (e.hp <= 0) this.killEnemy(e, ang);
      return;
    }
    dmg *= mul;
    // Солдат закрывается щитом от обычных ударов спереди. Сильный удар и молот пробивают.
    const facingHit = (Math.cos(ang) > 0) === e.flipX;
    if (e.T.guard && !heavy && facingHit && e.state !== 'stagger' && Math.random() < e.T.guard) {
      e.hp -= dmg * 0.15;
      if (e.hp <= 0) { this.killEnemy(e, ang); return; }   // добил сквозь щит — иначе солдат остался бы стоять бессмертным
      this.sparks.explode(8, e.x - Math.cos(ang) * 10, e.y - 26);
      this.sfx('s_metal', { volume: byCompanion ? 0.3 : 0.7 });
      if (!byCompanion) this.floatText(e.x, e.y - 60, 'блок', '#9ab0d8', 8);
      if (e.state === 'idle' || e.state === 'chase') { e.state = 'windup'; e.until = this.time.now + 260; e.comboQ = ['thrust']; }
      return;
    }
    // Во время замаха обычный удар не сбивает «стойких» врагов
    const keepsAttack = e.rooted || (e.T.poise && !heavy && e.state === 'windup') || (e.T.boss && (!heavy || e.state === 'windup' || Math.random() < 0.6));
    e.hp -= dmg;
    e.setTintFill(0xffffff);
    this.time.delayedCall(70, () => e.active && this.untint(e));
    if (!keepsAttack) {
      const kb = e.T.boss ? 40 : heavy ? 230 : 110;
      e.setVelocity(Math.cos(ang) * kb, Math.sin(ang) * kb);
      e.state = 'stagger'; e.until = this.time.now + (stun || (heavy ? 480 : 200));
      e.comboQ = [];
      this.oneShot(e, 'hurt', { lock: heavy ? 400 : 200 });
      if (stun) this.floatText(e.x, e.y - 70, 'оглушён', '#e0c890', 8);
    }
    this.blood.explode(heavy ? 20 : 10, e.x, e.y - 22);
    this.sparks.explode(heavy ? 10 : 5, e.x - Math.cos(ang) * 6, e.y - 24);
    this.sfx(heavy ? 's_hit_heavy' : 's_hit', { volume: byCompanion ? 0.4 : 0.85, rate: Phaser.Math.FloatBetween(0.9, 1.08) });
    if (heavy || e.type === 'soldier' || e.type === 'archer') this.sfx('s_metal', { volume: 0.4 });
    if (e.type === 'wolf' && Math.random() < 0.5) this.sfx('s_yelp', { volume: 0.5 });
    this.floatText(e.x, e.y - 58, Math.round(dmg).toString(), heavy ? '#ffe08a' : '#f0f4ff', heavy ? 11 : 9);
    if (!byCompanion) this.cameras.main.shake(heavy ? 130 : 60, heavy ? 0.007 : 0.003);
    if (e.hp <= 0) this.killEnemy(e, ang);
  }

  // ---------- ГОРЕНИЕ (магия Эдрика) ----------
  // Каждое попадание Эдрика добавляет заряды огня (до 5). Огонь жжёт каждые полсекунды,
  // урон растёт с числом зарядов; без новых попаданий заряды гаснут по одному.
  addBurn(e, stacks) {
    if (!e.active || e.hp <= 0) return;
    const b = e.burn || (e.burn = { n: 0, tick: 0, decay: 0, fx: null, label: null });
    b.n = Math.min(5, b.n + stacks);
    b.decay = this.time.now + 2600;
    b.dps = this.d.damage * 0.22;                 // за один заряд в секунду
    if (!b.fx) {
      b.fx = this.add.particles(0, 0, 'px', { speed: { min: 6, max: 22 }, angle: { min: 250, max: 290 }, lifespan: 420,
        scale: { start: 1.4, end: 0 }, tint: [0xffd070, 0xff7a2a, 0x9adf40], blendMode: 'ADD', frequency: 60, x: { min: -7, max: 7 } });
      b.label = this.add.text(0, 0, '', { fontFamily: 'Alegreya Sans', fontSize: '9px', color: '#ffb050', stroke: '#1a0a04', strokeThickness: 3 }).setOrigin(0.5);
    }
    this.floatText(e.x + 10, e.y - 48, `огонь ×${b.n}`, '#ffa040', 8);
  }

  updateBurns(time) {
    for (const e of this.enemies.getChildren()) {
      const b = e.burn;
      if (!b || b.n <= 0) continue;
      b.fx.setPosition(e.x, e.y - 26).setDepth(e.y + 1);
      b.fx.frequency = Math.max(25, 90 - b.n * 14);
      b.label.setText(`×${b.n}`).setPosition(e.x, e.y - 66).setDepth(9000);
      if (time > b.tick) {
        b.tick = time + 500;
        const dmg = b.dps * b.n * 0.5 * this.hitMul(e, 'magic');
        e.hp -= dmg;
        e.setTint(0xffa060); this.time.delayedCall(90, () => e.active && this.untint(e));
        if (dmg > 0) this.floatText(e.x - 8, e.y - 52, Math.max(1, Math.round(dmg)).toString(), '#ff9a40', 8);
        if (e.hp <= 0) { this.clearBurn(e); this.killEnemy(e, 0); continue; }
      }
      if (time > b.decay) { b.n--; b.decay = time + 1300; if (b.n <= 0) this.clearBurn(e); }
    }
  }

  clearBurn(e) {
    const b = e.burn; if (!b) return;
    b.n = 0; b.fx?.destroy(); b.label?.destroy(); e.burn = null;
  }

  // Самонаводка магии Эдрика: прицел прямо на враге — летит точно в него;
  // рядом с врагом — снаряд доворачивает к нему, но с небольшой погрешностью.
  aimAssist(x, y, ang) {
    let best = null, bestOff = 0.42;
    for (const e of this.enemies.getChildren()) {
      if (!e.active || e.hp <= 0) continue;
      const d = Phaser.Math.Distance.Between(x, y, e.x, e.y - 22);
      if (d > 300) continue;
      const off = Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(x, y, e.x, e.y - 22) - ang));
      if (off < bestOff) { bestOff = off; best = e; }
    }
    if (!best) return { ang, target: null };
    let direct = bestOff < 0.06;
    if (this.aimMouse) {
      const wp = this.input.activePointer.positionToCamera(this.cameras.main);
      direct = Phaser.Math.Distance.Between(wp.x, wp.y, best.x, best.y - 22) < 16;
    }
    const to = Phaser.Math.Angle.Between(x, y, best.x, best.y - 22);
    if (direct) return { ang: to, target: best, turn: 6 };
    // погрешность растёт с тем, насколько промахнулся прицел
    const err = Phaser.Math.FloatBetween(-1, 1) * (0.05 + bestOff * 0.45);
    return { ang: Phaser.Math.Angle.Wrap(ang + Phaser.Math.Angle.Wrap(to - ang) * 0.6 + err), target: best, turn: 1.6 };
  }

  killEnemy(e, ang) {
    this.clearBurn(e);
    if (e.ghost) {   // глюк из трипа: лопается цветным дымом, без крови и трупа
      this.add.particles(e.x, e.y - 20, 'px', { speed: { min: 30, max: 120 }, lifespan: 600, scale: { start: 2.4, end: 0 }, tint: [0xff60ff, 0x60ffff, 0xffff60], emitting: false }).setDepth(9000).explode(30);
      this.sfx('s_plop', { volume: 0.7 });
      e.label?.destroy();
      this.gainXp(Math.round(e.T.xp * 0.6));
      e.destroy();
      return;
    }
    this.sfx('s_gore', { volume: 0.75, rate: Phaser.Math.FloatBetween(0.9, 1.05) });
    const { x, y } = e;
    for (let i = 0; i < 8; i++) {
      const piece = this.add.image(x, y - 20, 'px').setTint(Phaser.Utils.Array.GetRandom([0x6e1020, 0xd8283a, e.type === 'wolf' ? 0x4a4450 : 0x5a5048]))
        .setScale(Phaser.Math.FloatBetween(1.5, 3)).setDepth(y + 2);
      const a = ang + Phaser.Math.FloatBetween(-0.9, 0.9), d = Phaser.Math.Between(20, 54);
      this.tweens.add({ targets: piece, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.6, angle: 360, duration: 400, ease: 'Quad.out',
        onComplete: () => { this.decals.add(piece); piece.setDepth(0); } });
    }
    this.blood.explode(30, x, y - 20);
    this.sfx(e.type === 'wolf' ? 's_yelp' : 's_groan', { volume: 0.7, rate: 0.8 });
    const pool = this.add.ellipse(x, y - 2, Phaser.Math.Between(22, 34), Phaser.Math.Between(8, 12), 0x5a0c18, 0.85);
    this.decals.add(pool);
    this.tweens.add({ targets: pool, scaleX: 1.4, scaleY: 1.3, duration: 3000 });
    const dieKey = `${e.texture.key}_die`;
    if (this.anims.exists(dieKey)) {
      // у новых врагов есть анимация смерти (Пустой рассыпается в пепел), остаётся кучка праха
      const dying = this.add.sprite(x, y, e.texture.key, 0).setOrigin(0.5, originY(e.texture.key)).setFlipX(e.flipX).setDepth(y);
      dying.play({ key: dieKey, frameRate: 10 });
      dying.once('animationcomplete', () => { dying.setTint(0x9a8080); dying.setFrame(this.deadFrame(e.texture.key)); this.decals.add(dying); dying.setDepth(0); });
    } else {
      const corpse = this.add.image(x, y, e.texture.key, this.deadFrame(e.texture.key)).setOrigin(0.5, originY(e.texture.key))
        .setFlipX(e.flipX).setTint(0x9a8080);
      this.decals.add(corpse);
    }

    this.gainXp(e.T.xp);
    this.saveData.stats.kills++;
    const killed = e;
    e.destroy();
    this.onKill?.(killed);
    if (Math.random() < 0.45) this.bark(Phaser.Utils.Array.GetRandom(this.companions.filter((c) => !c.down)), 'kill');
  }

  hurtPlayer(dmg, from) {
    if (this.dodging || this.dead || this.time.now < this.invuln) return;
    if (this.registry.get('devGod')) return;   // бессмертие из меню разработчика (F9)
    if (this.dialogue.active || this.levelUpOpen || this.leaving) return;   // пока читаешь, стрелы и лужи не ранят
    const st = this.st, p = this.player;
    dmg = Math.max(1, Math.round(dmg) || 1);
    if (from && this.blockCovers(from.x, from.y - 24)) {
      this.blockedFx(dmg * 2.2, 'блок');
      if (this.time.now > (this.guardBrokenUntil || 0)) return;
      dmg = Math.ceil(dmg * 0.5);
    }
    st.hp -= dmg;
    st.rage = Math.min(100, st.rage + dmg * this.d.rageGain * 2.5);
    this.invuln = this.time.now + 400;
    p.setTintFill(0xff2040);
    this.time.delayedCall(90, () => (st.raging ? p.setTint(0xff6060) : p.clearTint()));
    this.oneShot(p, 'hurt', { lock: 200 });
    this.blood.explode(12, p.x, p.y - 24);
    this.sfx('s_hurt', { volume: 0.8 });
    this.cameras.main.shake(140, 0.009);
    if (from) {
      const a = Phaser.Math.Angle.Between(from.x, from.y, p.x, p.y);
      this.lungeUntil = this.time.now + 130;
      p.setVelocity(Math.cos(a) * 160, Math.sin(a) * 160);
    }
    this.floatText(p.x, p.y - 66, `-${dmg}`, '#ff4060', 10);
    if (st.hp <= 0) this.die();
  }

  hurtCompanion(c, dmg) {
    if (c.down) return;
    c.hp -= dmg;
    c.setTintFill(0xff2040);
    this.time.delayedCall(90, () => c.clearTint());
    this.oneShot(c, 'hurt', { lock: 200 });
    this.blood.explode(8, c.x, c.y - 24);
    if (Math.random() < 0.25) this.bark(c, 'hurt');
    if (c.hp <= 0) {
      c.down = true; c.hp = 0; c.setVelocity(0);
      this.oneShot(c, 'dead', { lock: 1e12 });
      this.sfx('s_death', { volume: 0.5 });
      this.floatText(c.x, c.y - 40, 'без сознания', '#a898a8', 8);
    }
  }

  reviveAll() {
    this.companions.forEach((c) => { c.down = false; c.hp = c.maxHp; c.animLock = 0; this.loco(c, false); });
  }

  // ---------- СПУТНИКИ ----------
  updateCompanions(time) {
    const p = this.player, stinky = time < this.st.stinkUntil;
    this.companions.forEach((c) => {
      if (c.down) {
        c.setVelocity(0);
        // Поднять спутника: постоять рядом 2 секунды
        if (Phaser.Math.Distance.Between(p.x, p.y, c.x, c.y) < 34) {
          c.revive += this.game.loop.delta;
          if (c.revive > 2000) {
            c.down = false; c.revive = 0; c.hp = Math.round(c.maxHp * 0.5);
            c.animLock = 0; this.loco(c, false);
            this.sfx('s_heal', { volume: 0.5 });
            this.floatText(c.x, c.y - 60, 'Встаю...', '#6ff0e0', 8);
          }
        } else c.revive = 0;
        return;
      }

      // Эдрик лечит героя, если тому плохо
      if (c.cid === 'edrik' && this.st.hp < this.d.maxHp * 0.45 && time > c.nextHeal) {
        c.nextHeal = time + 14000;
        const heal = Math.round(this.d.maxHp * 0.3);
        this.st.hp = Math.min(this.d.maxHp, this.st.hp + heal);
        this.floatText(p.x, p.y - 70, `+${heal}`, '#6ff0e0', 10);
        this.sfx('s_heal', { volume: 0.7 });
        this.add.particles(p.x, p.y - 24, 'px', { speed: 40, lifespan: 700, tint: 0x6ff0e0, blendMode: 'ADD', emitting: false }).explode(24);
      }

      let moving = false;
      // Спутники не дерутся — бой целиком на герое, за которого играешь.
      // Во время драки держатся чуть позади, чтобы не мешать.
      const fight = this.enemies.getChildren().some((e) => Phaser.Math.Distance.Between(e.x, e.y, p.x, p.y) < 220);
      {
        // Идём за героем; если герой воняет — держимся подальше
        const keep = stinky ? 90 : fight ? 80 : 44;
        const tx = p.x + c.side * keep, ty = p.y + (fight ? 40 : 14);
        const d = Phaser.Math.Distance.Between(c.x, c.y, tx, ty);
        if (d > 300) c.setPosition(p.x + c.side * 30, p.y + 10);   // застрял — догоняет
        if (d > 14) {
          this.physics.moveTo(c, tx, ty, Math.min(c.speed * 1.25, d * 3));
          c.setFlipX(tx < c.x);
          moving = true;
        } else c.setVelocity(0);
      }
      this.loco(c, moving);

      if (time > c.nextIdleBark) {
        c.nextIdleBark = time + Phaser.Math.Between(25000, 45000);
        this.bark(c, stinky ? 'stink' : 'idle');
      }
    });
  }

  // ---------- ВРАГИ ----------
  updateEnemies(time) {
    const p = this.player, stinky = time < this.st.stinkUntil;
    // дерётся только герой, за которого играют: враги охотятся только на него
    const targets = [p];
    const meta = this.cache.json.get('anims');
    this.enemies.getChildren().forEach((e) => {
      if (e.state === 'stagger') { if (time > e.until) e.state = 'idle'; else return; }

      let t = null, best = e.T.boss ? 2000 : e.sight || 180;   // босс не отпускает: на ровной площадке от него не спрячешься
      targets.forEach((cand) => {
        const d = Phaser.Math.Distance.Between(e.x, e.y, cand.x, cand.y);
        if (d < best) { best = d; t = cand; }
      });

      // Звери боятся вони
      if (e.type === 'wolf' && stinky && Phaser.Math.Distance.Between(e.x, e.y, p.x, p.y) < 150) {
        const a = Phaser.Math.Angle.Between(p.x, p.y, e.x, e.y);
        e.setVelocity(Math.cos(a) * e.T.speed * 1.3, Math.sin(a) * e.T.speed * 1.3);
        e.setFlipX(Math.cos(a) < 0);
        e.state = 'idle'; e.clearTint();
        this.loco(e, true);
        if (!e.fleeBark || time > e.fleeBark) { e.fleeBark = time + 4000; this.sfx('s_yelp', { volume: 0.4 }); this.floatText(e.x, e.y - 40, 'скулит', '#8ad040', 8); }
        return;
      }

      switch (e.state) {
        case 'idle': {
          if (t) { e.state = 'chase'; e.target = t; if (e.type === 'wolf') this.sfx('s_growl', { volume: 0.5 }); break; }
          const dh = Phaser.Math.Distance.Between(e.x, e.y, e.home.x, e.home.y);
          if (dh > 20) { this.physics.moveTo(e, e.home.x, e.home.y, e.T.speed * (e.homeSpeed || 0.5)); e.setFlipX(e.home.x < e.x); this.loco(e, true); }
          else { e.setVelocity(0); this.loco(e, false); }
          break;
        }
        case 'chase': {
          if (!t) { e.state = 'idle'; break; }
          e.target = t;
          e.setFlipX(t.x < e.x);
          // лучник держит дистанцию
          if (e.T.ranged && best < e.T.keep) {
            const a = Phaser.Math.Angle.Between(t.x, t.y, e.x, e.y);
            e.setVelocity(Math.cos(a) * e.T.speed, Math.sin(a) * e.T.speed); this.loco(e, true);
            if (time > (e.nextShotTry || 0)) { e.nextShotTry = time + 1800; if (Math.random() < 0.5) this.startEnemyCombo(e, time, meta); }
            break;
          }
          // волк сначала кружит вокруг жертвы
          if (e.T.circle && !e.circled && best < 150) {
            e.circled = true; e.state = 'circle'; e.until = time + Phaser.Math.Between(500, 1000); e.circDir = Math.random() < 0.5 ? 1 : -1;
            break;
          }
          if (e.T.boss) this.bossPhase(e);
          // умный босс: не даёт держаться на дистанции — стреляет волной или прыгает на героя
          if (e.T.boss && best > 150 && time > (e.nextGap || 0)) {
            e.nextGap = time + (e.phase >= 3 ? 2200 : 3600);
            this.startEnemyCombo(e, time, meta, e.T.gapMoves ? Phaser.Utils.Array.GetRandom(e.T.gapMoves) : Math.random() < 0.5 ? ['wave'] : ['leap']);
            break;
          }
          if (best <= e.T.reach) this.startEnemyCombo(e, time, meta);
          else { this.physics.moveToObject(e, t, e.T.speed * (e.speedMul || 1)); this.loco(e, true); }
          break;
        }
        case 'circle': {
          const tg = e.target;
          if (!tg?.active) { e.state = 'idle'; break; }
          const a = Phaser.Math.Angle.Between(tg.x, tg.y, e.x, e.y) + e.circDir * Math.PI / 2;
          e.setVelocity(Math.cos(a) * e.T.speed * 0.8, Math.sin(a) * e.T.speed * 0.8);
          e.setFlipX(tg.x < e.x); this.loco(e, true);
          if (time > e.until) this.startEnemyCombo(e, time, meta);
          break;
        }
        case 'windup':
          if (time > e.until) {
            this.untint(e);
            const tg = e.target;
            if (!tg?.active || (tg.down)) { e.state = 'idle'; e.comboQ = []; break; }
            this.enemyStrike(e, tg, e.comboQ.shift() || 'swipe', time, targets);
          }
          break;
        case 'lunge':
          if (!e.hitDone) {
            targets.forEach((cand) => {
              if (!e.hitDone && Phaser.Math.Distance.Between(e.x, e.y, cand.x, cand.y) < (e.T.hitR || (e.T.boss ? 46 : 28))) { e.hitDone = true; this.damageTarget(cand, e.dmg, e); }
            });
          }
          if (time > e.until) { e.setVelocity(0); this.afterStrike(e, time, meta); }
          break;
        case 'recover':
          e.setVelocity(e.body.velocity.x * 0.85, e.body.velocity.y * 0.85);
          this.loco(e, false);
          if (time > e.until) { e.state = 'idle'; e.circled = false; }
          break;
      }
    });
  }

  // Начать серию ударов: выбрать комбинацию, замах с красной подсказкой
  startEnemyCombo(e, time, meta, forced) {
    if (e.T.boss) this.bossPhase(e);
    const list = e.T.boss && e.phase >= 3 && e.T.combo3 ? e.T.combo3 : e.T.boss && e.phase >= 2 && e.T.combo2 ? [...e.T.combo, ...e.T.combo2] : e.T.combo;
    const pat = forced || Phaser.Utils.Array.GetRandom(list);
    e.comboQ = pat.slice();
    e.dmg = e.T.dmg * enemyDmgMul(this.saveData.level) * (e.phase >= 3 ? 1.15 : 1);
    this.telegraph(e, time, Phaser.Math.Between(e.T.windup[0], e.T.windup[1]) * (e.windMul || 1), meta);
    if (e.type === 'wolf') this.sfx('s_growl', { volume: 0.55, rate: 1.2 });
    else this.sfx('s_groan', { volume: 0.45, rate: e.type === 'hollow' ? 1 : 0.8 });
  }

  telegraph(e, time, ms, meta) {
    e.state = 'windup'; e.until = time + ms; e.setVelocity(0);
    e.anims.stop();
    e.setFrame(meta[e.T.skin || e.type].attack[0] + (e.T.windFrame || 0));
    // тёмного босса красный оттенок превращает в бурое пятно — ему короткая белая вспышка вместо подсветки
    if (e.T.boss) { e.setTintFill(0xffffff); this.time.delayedCall(60, () => e.active && this.untint(e)); } else e.setTint(0xff8080);
    if (e.target) e.setFlipX(e.target.x < e.x);
  }

  enemyStrike(e, tg, move, time, targets) {
    const a = Phaser.Math.Angle.Between(e.x, e.y, tg.x, tg.y);
    this.oneShot(e, 'attack', { frameRate: 16, startFrame: e.T.windFrame ? e.T.windFrame + 1 : 0 });
    if (this.customStrike?.(e, tg, move, time)) return;   // особые удары босса локации
    if (move === 'slam') return this.bossSlam(e, tg, time);
    if (move === 'spin') return this.bossSpin(e, tg, time);
    if (move === 'leap') return this.bossLeap(e, tg, time);
    if (move === 'wave') return this.bossWave(e, tg, time);
    if (move === 'charge') {
      e.setVelocity(Math.cos(a) * 300, Math.sin(a) * 300);
      e.state = 'lunge'; e.until = time + 480; e.hitDone = false;
      this.sfx('s_swing_heavy', { volume: 0.8, rate: 0.7 });
      return;
    }
    if (move === 'lunge') {
      e.setVelocity(Math.cos(a) * 260, Math.sin(a) * 260);
      e.state = 'lunge'; e.until = time + 260; e.hitDone = false;
      return;
    }
    if (move === 'shot') {
      this.time.delayedCall(180, () => {
        if (!e.active || e.state === 'stagger' || !tg.active) return;
        const aa = Phaser.Math.Angle.Between(e.x, e.y - 26, tg.x, tg.y - 24);
        this.sfx('s_throw', { volume: 0.5, rate: 1.2 });
        this.spawnProjectile({ x: e.x + Math.cos(aa) * 12, y: e.y - 26, ang: aa, speed: 230, dmg: e.dmg, owner: 'enemy', tex: 'arrow', tint: 0xffb0a0, life: 1300 });
      });
      e.state = 'recover'; e.until = time + 400;
      this.time.delayedCall(10, () => this.afterStrike(e, time));
      return;
    }
    const thrust = move === 'thrust';
    if (thrust) e.setVelocity(Math.cos(a) * 170, Math.sin(a) * 170);
    this.time.delayedCall(thrust ? 140 : 90, () => {
      if (!e.active || e.state === 'stagger') return;
      const d = Phaser.Math.Distance.Between(e.x, e.y, tg.x, tg.y);
      const reach = e.T.reach + (thrust ? 16 : 0);
      this.swingSmear(e.x, e.y - 24, Phaser.Math.Angle.Between(e.x, e.y, tg.x, tg.y), reach, thrust ? 0.6 : 1.2, thrust, e.comboQ.length % 2 === 1, e.T.smear || 0xc8c8e0);
      if (e.type !== 'hollow') this.sfx('s_swing', { volume: 0.5, rate: thrust ? 0.8 : 0.95 });
      if (d <= reach + 10) this.damageTarget(tg, e.dmg * (thrust ? 1.3 : 1), e);
      if (thrust) e.setVelocity(0);
    });
    e.state = 'recover'; e.until = time + 300;
    this.time.delayedCall(thrust ? 200 : 140, () => this.afterStrike(e, this.time.now));
  }

  // Удар по земле: меч падает перед боссом, от точки удара расходится волна. Перекат или отойти дальше.
  bossSlam(e, tg, time) {
    const dir = tg.x < e.x ? -1 : 1;
    const x = e.x + dir * 46, y = e.y + 4;
    e.state = 'recover'; e.until = time + 700;
    this.time.delayedCall(160, () => {
      if (!e.active) return;
      this.sfx('s_hit_heavy', { volume: 1, rate: 0.55 });
      this.sfx('s_metal', { volume: 0.5, rate: 0.6 });
      this.cameras.main.shake(260, 0.012);
      const ring = this.add.ellipse(x, y, 20, 8).setStrokeStyle(3, 0x6ff0e0, 0.9).setDepth(y + 1);
      this.tweens.add({ targets: ring, scaleX: 8, scaleY: 8, alpha: 0, duration: 420, ease: 'Quad.out', onComplete: () => ring.destroy() });
      const crack = this.add.ellipse(x, y, 60, 18, 0x0c0a10, 0.6); this.decals.add(crack);
      this.tweens.add({ targets: crack, alpha: 0, duration: 6000, onComplete: () => crack.destroy() });
      for (let i = 0; i < 14; i++) {
        const d = this.add.image(x, y - 4, 'px').setTint(0x5a5048).setScale(Phaser.Math.FloatBetween(1.5, 3)).setDepth(y + 2);
        const a = Phaser.Math.FloatBetween(Math.PI, Math.PI * 2);
        this.tweens.add({ targets: d, x: x + Math.cos(a) * 50, y: y + Math.sin(a) * 30, alpha: 0, duration: 500, onComplete: () => d.destroy() });
      }
      [this.player].forEach((t) => {
        const dx = (t.x - x) / 80, dy = (t.y - y) / 32;
        if (dx * dx + dy * dy < 1) this.damageTarget(t, e.dmg * 1.6, e);
      });
    });
    this.time.delayedCall(300, () => this.afterStrike(e, this.time.now));
  }

  // Фаза босса по здоровью: 1 — больше 66%, 2 — до 33%, 3 — ярость. Каждая быстрее и злее предыдущей.
  bossPhase(e) {
    const r = e.hp / e.maxHp, ph = r > 0.66 ? 1 : r > 0.33 ? 2 : 3;
    if (ph === (e.phase || 1) && e.phase) return;
    const first = !e.phase;
    e.phase = ph;
    e.speedMul = [1, 1.25, 1.5][ph - 1];
    e.windMul = [1, 0.85, 0.7][ph - 1];
    e.recMul = [1, 0.75, 0.5][ph - 1];
    if (first || ph === 1) return;
    this.cameras.main.shake(400, 0.012);
    this.cameras.main.flash(300, 120, 255, 230);
    this.sfx('s_rage', { volume: 0.9 });
    const rage = e.T.rage || ['Брам звереет', 'БРАМ В ЯРОСТИ'];
    this.floatText(e.x, e.y - 90, rage[ph - 2], '#ff6a5a', 11);
  }

  // Кольцо урона вокруг точки: герой внутри эллипса получает удар
  bossRing(e, x, y, rx, ry, mult, color = 0x6ff0e0) {
    const ring = this.add.ellipse(x, y, 20, 8).setStrokeStyle(3, color, 0.9).setDepth(y + 1);
    this.tweens.add({ targets: ring, scaleX: rx / 10, scaleY: ry / 4, alpha: 0, duration: 380, ease: 'Quad.out', onComplete: () => ring.destroy() });
    for (let i = 0; i < 12; i++) {
      const d = this.add.image(x, y - 4, 'px').setTint(0x5a5048).setScale(Phaser.Math.FloatBetween(1.5, 3)).setDepth(y + 2);
      const a = (i / 12) * Math.PI * 2;
      this.tweens.add({ targets: d, x: x + Math.cos(a) * rx * 0.6, y: y + Math.sin(a) * ry * 0.6, alpha: 0, duration: 450, onComplete: () => d.destroy() });
    }
    const t = this.player, dx = (t.x - x) / rx, dy = (t.y - y) / ry;
    if (dx * dx + dy * dy < 1) this.damageTarget(t, e.dmg * mult, e);
  }

  // Вихрь: меч описывает круг, бьёт во все стороны. Отойди подальше или перекатись.
  bossSpin(e, tg, time) {
    e.state = 'recover'; e.until = time + 800 * (e.recMul || 1);
    this.sfx('s_swing_heavy', { volume: 0.9, rate: 0.6 });
    for (let k = 0; k < 4; k++) this.time.delayedCall(k * 90, () => { if (e.active) this.swingSmear(e.x, e.y - 24, k * Math.PI / 2, 74, 1.6, true, k % 2 === 1, 0x6ff0e0); });
    this.time.delayedCall(150, () => { if (e.active) { this.sfx('s_hit_heavy', { volume: 0.7, rate: 0.7 }); this.cameras.main.shake(200, 0.008); this.bossRing(e, e.x, e.y + 4, 84, 38, 1.25); } });
    this.time.delayedCall(350, () => this.afterStrike(e, this.time.now));
  }

  // Прыжок на героя: взлетает и падает с ударом по земле в точке приземления
  bossLeap(e, tg, time) {
    const a = Phaser.Math.Angle.Between(e.x, e.y, tg.x, tg.y);
    const d = Math.min(220, Phaser.Math.Distance.Between(e.x, e.y, tg.x, tg.y));
    e.state = 'recover'; e.until = time + 1000;
    e.setVelocity(Math.cos(a) * d / 0.45, Math.sin(a) * d / 0.45);
    this.sfx('s_dodge', { volume: 0.8, rate: 0.5 });
    this.tweens.add({ targets: e, scaleX: 1.05, scaleY: 1.05, duration: 220, yoyo: true });
    this.time.delayedCall(450, () => {
      if (!e.active) return;
      e.setVelocity(0);
      this.sfx('s_hit_heavy', { volume: 1, rate: 0.5 });
      this.cameras.main.shake(300, 0.014);
      this.bossRing(e, e.x, e.y + 4, 78, 34, 1.5);
    });
    this.time.delayedCall(700, () => this.afterStrike(e, this.time.now));
  }

  // Волна пустоты: веер из трёх сгустков в сторону героя
  bossWave(e, tg, time) {
    e.state = 'recover'; e.until = time + 600 * (e.recMul || 1);
    this.sfx('s_swing_heavy', { volume: 0.8, rate: 0.8 });
    this.time.delayedCall(160, () => {
      if (!e.active || !tg.active) return;
      const a0 = Phaser.Math.Angle.Between(e.x, e.y - 30, tg.x, tg.y - 24);
      [-0.28, 0, 0.28].forEach((da) => this.spawnProjectile({ x: e.x + Math.cos(a0) * 24, y: e.y - 30, ang: a0 + da, speed: 190, dmg: e.dmg * 0.8, owner: 'enemy', tex: 'glow', tint: 0x6ff0e0, life: 1700 }));
      this.sfx('s_throw', { volume: 0.6, rate: 0.6 });
    });
    this.time.delayedCall(300, () => this.afterStrike(e, this.time.now));
  }

  // Полоса здоровья босса внизу экрана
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
    const tw = this.tweens.add({ targets: all, alpha: 1, duration: 1200, hold: 6000, yoyo: true, onComplete: () => this.closeCard?.() });
    const since = performance.now();
    this.closeCard = () => {   // сама по времени или раньше: Пробел, L
      if (performance.now() - since < 400) return;
      this.closeCard = null;
      tw.remove(); all.forEach((o) => o.destroy()); onDone?.();
    };
  }

  showBossBar(e) {
    const W = this.scale.width, H = this.scale.height;
    this.bossBar?.forEach((o) => o.destroy());
    const bg = this.add.rectangle(W / 2, H - 22, 262, 8, 0x0c0810).setStrokeStyle(1, 0x5a4a68).setScrollFactor(0).setDepth(9500);
    const fill = this.add.rectangle(W / 2 - 130, H - 22, 260, 6, 0xb02030).setOrigin(0, 0.5).setScrollFactor(0).setDepth(9501);
    const name = txt(this, W / 2, H - 34, e.T.name, 9, '#e8dccc', { origin: 0.5, strokeThickness: 3 }).setScrollFactor(0).setDepth(9501);
    this.bossBar = [bg, fill, name]; this.bossRef = e;
  }

  updateBossBar() {
    if (!this.bossBar) return;
    const e = this.bossRef;
    if (!e || !e.active || e.hp <= 0) { this.bossBar.forEach((o) => o.destroy()); this.bossBar = null; return; }
    this.bossBar[1].width = 260 * Phaser.Math.Clamp(e.hp / e.maxHp, 0, 1);
  }

  // После удара: следующий удар серии (короткий замах) или передышка — окно для контратаки
  afterStrike(e, time, meta = this.cache.json.get('anims')) {
    if (!e.active || e.state === 'stagger') return;
    if (e.comboQ.length && e.target?.active && !e.target.down) {
      const d = Phaser.Math.Distance.Between(e.x, e.y, e.target.x, e.target.y);
      if (d < e.T.reach + 40 || e.T.ranged || e.T.chain || e.comboQ[0] === 'lunge') { this.telegraph(e, time, e.T.chainGap, meta); return; }
    }
    e.comboQ = [];
    e.state = 'recover'; e.until = time + Phaser.Math.Between(800, 1200) * (e.recMul || 1);
  }

  damageTarget(t, dmg, from) {
    if (t === this.player) this.hurtPlayer(dmg, from);
    else this.hurtCompanion(t, dmg);
  }

  // ---------- ВЗАИМОДЕЙСТВИЕ ----------
  updateProximity() {
    const p = this.player;
    let best = null, bd = Infinity;
    for (const it of this.interactables) {
      const x = it.follow ? it.follow.x : it.x, y = it.follow ? it.follow.y : it.y;
      if (it.follow) it.label.setPosition(x, y + it.labelDy);
      const d = Phaser.Math.Distance.Between(p.x, p.y, x, y);
      const score = d - (it.priority?.() ? 1000 : 0);    // важный NPC (например, пристающий мужик) — в первую очередь
      if (d < it.r && score < bd && !(it.enabled === false)) { best = it; bd = score; }
    }
    this.nearest = best;
    for (const it of this.interactables) {
      const talking = it.follow?.sayText?.active && !it.showWhileTalking;   // не закрывать подсказкой реплику NPC
      it.label.setVisible(it === best && !this.dialogue.active && !talking && !this.announcing);
    }
  }

  // ---------- ОПЫТ И УРОВНИ ----------
  gainXp(n) {
    const s = this.saveData;
    if (s.level >= MAX_LEVEL) return;
    s.xp += n;
    this.floatText(this.player.x, this.player.y - 80, `+${n} опыта`, '#e0b040', 8);
    let up = false;
    while (s.level < MAX_LEVEL && s.xp >= xpForLevel(s.level)) {   // за босса можно взять сразу несколько уровней
      s.xp -= xpForLevel(s.level);
      s.level++;
      up = true;
    }
    if (up) { save(s); this.time.delayedCall(250, () => this.openLevelUp()); }
  }

  // Сколько очков ещё не вложено: по 2 за уровень. Считаем от сохранения — закрыл вкладку, а очки не пропали.
  freePoints() {
    const s = this.saveData;
    return (s.level - 1) * 2 - Object.values(s.bonus).reduce((a, b) => a + b, 0);
  }

  openLevelUp() {
    if (this.levelUpOpen || this.leaving || this.freePoints() <= 0) return;
    // занят (смерть, разговор, сценка) — окно подождёт
    if (this.dead || this.dialogue.active || this.busy) return void this.time.delayedCall(400, () => this.openLevelUp());
    this.levelUpOpen = true;
    this.physics.world.pause();
    this.player.setVelocity(0);
    this.sfx('s_levelup');
    const W = this.scale.width, H = this.scale.height;
    const objs = [];
    objs.push(this.add.rectangle(W / 2, H / 2, 290, 140, 0x0d0814, 0.95).setStrokeStyle(2, 0xe0b040).setScrollFactor(0).setDepth(9000));
    const title = txt(this, W / 2, H / 2 - 52, '', 12, '#e0b040', { origin: 0.5, bold: true }).setScrollFactor(0).setDepth(9001);
    const names = [['str', 'Сила', 'урон'], ['dex', 'Ловкость', 'скорость, выносливость'], ['con', 'Выносливость', 'здоровье'], ['wil', 'Воля', 'ярость копится быстрее']];
    const lines = names.map(([, n, hint], i) => txt(this, W / 2 - 128, H / 2 - 30 + i * 18, '', 9, '#e8dccc').setScrollFactor(0).setDepth(9001).setData('hint', hint).setData('n', n));
    const help = txt(this, W / 2, H / 2 + 52, 'нажми 1, 2, 3 или 4', 8, '#8a7e98', { origin: 0.5 }).setScrollFactor(0).setDepth(9001);
    objs.push(title, help, ...lines);
    const redraw = () => {
      title.setText(`Уровень ${this.saveData.level}! Очков: ${this.freePoints()}`);
      const st = this.stats();
      lines.forEach((l, i) => l.setText(`${i + 1} — ${l.getData('n')} ${st[names[i][0]]}  (${l.getData('hint')})`));
    };
    redraw();
    const handler = (ev) => {
      const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(ev.code);
      if (idx < 0) return;
      this.saveData.bonus[names[idx][0]]++;
      this.sfx('s_click');
      if (this.freePoints() > 0) return redraw();
      this.input.keyboard.off('keydown', handler);
      objs.forEach((o) => o.destroy());
      this.recalc(true);
      this.levelUpOpen = false;
      this.levelUpClosedAt = this.time.now;
      // новое оружие на этом уровне?
      const fresh = Object.values(WEAPONS).filter((w) => w.unlock > this.weaponsSeen && w.unlock <= this.saveData.level);
      this.weaponsSeen = this.saveData.level;
      fresh.forEach((w, i) => this.time.delayedCall(600 + i * 1600, () =>
        this.floatText(this.player.x, this.player.y - 90, `Новое оружие: ${w.name} (${HEROES[w.hero].name}) — X`, '#ffe08a', 9)));
      this.physics.world.resume();
      save(this.saveData);
      this.floatText(this.player.x, this.player.y - 70, 'Сильнее.', '#e0b040', 10);
    };
    this.input.keyboard.on('keydown', handler);
  }

  // ---------- СМЕРТЬ ----------
  die() {
    this.dead = true;
    this.saveData.stats.deaths++; save(this.saveData);
    this.physics.world.pause();
    this.player.setVelocity(0);
    this.oneShot(this.player, 'dead', { lock: 1e12 });
    this.player.setTint(0xaa6666);
    this.sfx('s_death');
    audio(this.game).music(null, this, 1500);
    this.musicMode = null;
    this.cameras.main.shake(300, 0.01);
    const W = this.scale.width, H = this.scale.height;
    const shade = this.add.rectangle(0, 0, W, H, 0x000000, 0).setOrigin(0).setScrollFactor(0).setDepth(9500);
    this.tweens.add({ targets: shade, fillAlpha: 0.85, duration: 1200 });
    const t1 = txt(this, W / 2, H / 2 - 30, 'ТЫ ПАЛ', 22, '#d8283a', { origin: 0.5, pixel: true, strokeThickness: 4 }).setScrollFactor(0).setDepth(9501).setAlpha(0);
    const t2 = txt(this, W / 2, H / 2 + 8, `«${Phaser.Utils.Array.GetRandom(PHRASES)}»`, 9, '#e8dccc', { origin: 0.5, align: 'center', wrap: 380 }).setScrollFactor(0).setDepth(9501).setAlpha(0);
    const t3 = txt(this, W / 2, H / 2 + 50, 'нажми любую клавишу — очнуться', 8, '#8a8090', { origin: 0.5 }).setScrollFactor(0).setDepth(9501).setAlpha(0);
    this.tweens.add({ targets: [t1, t2, t3], alpha: 1, duration: 900, delay: 500 });
    this.time.delayedCall(1600, () => {
      const go = () => {
        this.input.keyboard.off('keydown', go); this.input.off('pointerdown', go);
        [shade, t1, t2, t3].forEach((o) => o.destroy());
        const sp = this.respawnPoint();
        this.player.setPosition(sp.x, sp.y).clearTint();
        this.player.animLock = 0; this.loco(this.player, false);
        this.companions.forEach((c, i) => { c.setPosition(sp.x - 30 + i * 60, sp.y + 24); });
        this.dead = false;
        this.physics.world.resume();
        this.nextMusicCheck = 0;
        this.recalc(true);
        this.reviveAll();
        this.onRespawn();
      };
      this.input.keyboard.on('keydown', go);
      this.input.on('pointerdown', go);
    });
  }

  respawnPoint() { return this.spawnPoint(); }

  // ---------- МЕЛОЧИ ----------
  floatText(x, y, str, color, size = 9) {
    const t = txt(this, x, y, str, size, color, { origin: 0.5, bold: true }).setDepth(9990);
    this.tweens.add({ targets: t, y: y - 20, alpha: 0, duration: 950, ease: 'Quad.out', onComplete: () => t.destroy() });
  }

  // Фоновая реплика (торговцы, прохожие, спутники): не больше одной за раз,
  // и не поверх реплики героя — иначе текст налезает и ничего не прочитать
  // Сколько держать фразу на экране: чтобы успеть спокойно прочитать (особенно мат)
  readMs(str, ms = 0) { return Math.max(ms, Phaser.Math.Clamp(2600 + str.length * 85, 3800, 9000)); }

  ambientSay(s, str, color, ms = 2600, dy = -74) {
    if (!s || this.time.now < this.nextBarkAt) return null;
    ms = this.readMs(str, ms);
    this.nextBarkAt = this.time.now + ms + 300;
    return this.say(s, str, color, ms, dy);
  }

  // Реплика над головой (для NPC и самого героя)
  say(s, str, color = '#f0f4ff', ms = 2600, dy = -74) {
    ms = this.readMs(str, ms);
    if (s === this.player) this.nextBarkAt = Math.max(this.nextBarkAt, this.time.now + ms + 300);
    s.sayText?.destroy();
    const t = txt(this, s.x, s.y + dy, str, 8, color, { origin: 0.5, align: 'center', wrap: 160 }).setDepth(9980);
    s.sayText = t;
    const follow = this.time.addEvent({ delay: 16, loop: true, callback: () => {
      if (!t.active) return;
      // длинную реплику не обрезает край экрана и не закрывают полоски здоровья (верхние 26 px)
      const v = this.cameras.main.worldView, inView = v.contains(s.x, s.y);
      const x = inView ? Phaser.Math.Clamp(s.x, v.x + t.width / 2 + 4, v.right - t.width / 2 - 4) : s.x;
      t.setPosition(x, inView ? Math.max(s.y + dy, v.y + 26 + t.height / 2) : s.y + dy);
    } });
    this.time.delayedCall(ms, () => { follow.remove(); this.tweens.add({ targets: t, alpha: 0, duration: 300, onComplete: () => t.destroy() }); });
    return t;
  }

  bark(c, kind) {
    if (!c || c.down) return;
    const all = BARKS[c.cid];
    // в пути — общие реплики и реплики про место; недавние не повторяем
    // после финала город живой, и ворчать про Регента уже незачем
    const f = this.saveData.flags, place = all[`idle${this.scene.key}`] || [];
    let lines = kind !== 'idle' ? all?.[kind] : f.finale ? (this.scene.key === 'City' ? all.idleFree : [...all.idleFree, ...place]) : [...all.idle, ...place];
    if (!lines) return;
    const said = barksSaid[c.cid] ||= [];
    const fresh = lines.filter((l) => !said.includes(l));
    if (fresh.length) lines = fresh;
    const line = Phaser.Utils.Array.GetRandom(lines);
    said.push(line); if (said.length > 7) said.shift();
    this.ambientSay(c, line);
  }
}
