import Phaser from 'phaser';
import { HEROES, HERO_IDS, MAX_LEVEL } from '../data/heroes.js';
import { txt } from '../systems/ui.js';
import { defaultSave, save } from '../systems/save.js';
import { audio } from '../systems/audio.js';

// Меню разработчика (F9 или Ё/`): прыжок в любую главу, сцену или мини-игру без прохождения с начала.
// Перед первым прыжком настоящее сохранение откладывается в сторону — его можно вернуть пунктом меню.

const SAVE_KEY = 'gnomski-dom-save-v1';
const BACKUP_KEY = 'gnomski-dom-save-backup';

// Сюжетные флаги по порядку: каждая точка включает всё, что было до неё
const CHAIN = [
  'bottlesDone', 'seenCity', 'cityIntro', 'crazyDone', 'marishkaDone', 'bazaarDone',
  'seenFortress', 'fortressIntro', 'rotaDone', 'doorKnocked', 'hknightDone',
  'matsDone', 'hutBuilt', 'cooked', 'hutCrushed', 'truffleGrown', 'truffleTaken', 'truffleShown',
  'ch5Seen', 'cellarDone', 'snowSeen', 'snowDone',
  'ch7Seen', 'sourceSeen', 'sourceGuards', 'sourceBurned', 'mooseDone', 'sourceDone',
  'ch8Seen', 'smileDone', 'houseMar', 'houseMuz', 'houseArm', 'houseDone', 'revoltDone', 'inqDone',
];
const upTo = (flag) => (flag ? CHAIN.slice(0, CHAIN.indexOf(flag) + 1) : []);

// Пункты: что включить, куда идти и что сделать сразу после входа
const POINTS = [
  { group: 'Глава I. Лес Хмарь' },
  { label: 'Начало: разговор у костра', flags: null, scene: 'Forest', entry: 'start' },
  { label: 'Отшельник и бутылки (мини-игра)', flags: null, scene: 'Forest', entry: 'dev', then: (s) => s.talkHermit() },
  { label: 'Засада и Старый Лесоруб', flags: null, scene: 'Forest', entry: 'dev', then: (s) => s.player.setPosition(960, 730) },
  { group: 'Глава II. Остенград' },
  { label: 'Первый вход в город', flags: 'seenCity', scene: 'City', entry: 'forest' },
  { label: 'Базар: мужик и Маришка', flags: 'cityIntro', scene: 'City', entry: 'forest', then: (s) => s.player.setPosition(s.L.plaza[0] + 150, s.L.plaza[1] + 40) },
  { label: 'Патруль у замка', flags: 'bazaarDone', scene: 'City', entry: 'forest', then: (s) => s.player.setPosition(800, 470) },
  { group: 'Глава III. Цитадель' },
  { label: 'Волны Серой Роты', flags: 'seenFortress', scene: 'Fortress', entry: 'city' },
  { label: 'Босс: Рыцарь-Пустой', flags: 'doorKnocked', scene: 'Fortress', entry: 'city', then: (s) => s.startKnight() },
  { group: 'Глава IV. Хижина' },
  { label: 'Отступление в лес', flags: 'hknightDone', scene: 'Forest', entry: 'retreat' },
  { label: 'Сбор материалов для хижины', flags: 'hknightDone', scene: 'Forest', entry: 'retreat' },
  { label: 'Строим хижину', flags: 'matsDone', scene: 'Forest', entry: 'retreat' },
  { label: 'Ужин на костре (мини-игра)', flags: 'hutBuilt', scene: 'Forest', entry: 'retreat' },
  { label: 'Три дерева, медведь и Гриб Кордицепс', flags: 'cooked', scene: 'Forest', entry: 'retreat' },
  { label: 'Показать Гриб Кордицепс отшельнику', flags: 'truffleTaken', scene: 'Forest', entry: 'retreat' },
  { group: 'Глава V. Подвал мастера' },
  { label: 'Город: мастер Гурьян', flags: 'ch5Seen', scene: 'City', entry: 'forest', then: (s) => s.player.setPosition(330, 830) },
  { label: 'Подвал: суета на время (с бочкой)', flags: 'ch5Seen', scene: 'City', entry: 'forest', then: (s) => { s.player.setPosition(330, 830); s.openCellar(true); } },
  { group: 'Глава VI. Белое поле' },
  { label: 'Белое поле: связка на верёвке', flags: 'snowSeen', scene: 'Snow', entry: 'forest' },
  { label: 'После поля: назад в лес', flags: 'snowDone', scene: 'Forest', entry: 'snow' },
  { group: 'Глава VII. Исток Гнили' },
  { label: 'Исток: охрана обоза', flags: 'ch7Seen', scene: 'Source', entry: 'forest' },
  { label: 'Исток: поджечь бочки', flags: 'sourceGuards', scene: 'Source', entry: 'forest' },
  { label: 'Босс: Гнилой Лось', flags: 'sourceBurned', scene: 'Source', entry: 'forest' },
  { label: 'Кордицепс в Исток', flags: 'mooseDone', scene: 'Source', entry: 'forest', then: (s) => s.player.setPosition(480, 330) },
  { label: 'После Истока: продолжение следует', flags: 'sourceDone', scene: 'Forest', entry: 'snow' },
  { label: 'Карточка итогов', flags: 'sourceDone', scene: 'Ending', entry: 'snow' },
  { group: 'Глава VIII. Инквизитор Счастья' },
  { label: 'Улыбайся! (город без грусти)', flags: 'ch8Seen', scene: 'Joy', entry: 'forest' },
  { label: 'Дом Счастья: побег', flags: 'smileDone', scene: 'JoyHouse', entry: 'joy' },
  { label: 'Дом Счастья: с Маришкой и мужиком', flags: 'houseMuz', scene: 'JoyHouse', entry: 'joy' },
  { label: 'Дом Счастья: прорыв', flags: 'houseArm', scene: 'JoyHouse', entry: 'joy' },
  { label: 'Бунт на базаре', flags: 'houseDone', scene: 'Joy', entry: 'house' },
  { label: 'Босс: Инквизитор Счастья', flags: 'revoltDone', scene: 'Joy', entry: 'house' },
  { label: 'После Инквизитора', flags: 'inqDone', scene: 'City', entry: 'joy' },
  { group: 'Заставки глав' },
  ...['city', 'fortress', 'hut', 'cellar', 'snow', 'source', 'joy'].map((ch) => ({
    label: `Заставка: ${{ city: 'Остенград', fortress: 'Цитадель', hut: 'Хижина', cellar: 'Подвал мастера', snow: 'Белое поле', source: 'Исток Гнили', joy: 'Инквизитор Счастья' }[ch]}`,
    chapter: ch,
    flags: { city: 'bottlesDone', fortress: 'bazaarDone', hut: 'hknightDone', cellar: 'truffleShown', snow: 'cellarDone', source: 'snowDone', joy: 'sourceDone' }[ch],
    scene: 'Chapter',
    next: { city: 'City', fortress: 'Fortress', hut: 'Forest', cellar: 'City', snow: 'Snow', source: 'Source', joy: 'Joy' }[ch],
    entry: { city: 'forest', fortress: 'city', hut: 'retreat', cellar: 'forest', snow: 'forest', source: 'forest', joy: 'forest' }[ch],
  })),
];

export class DevScene extends Phaser.Scene {
  constructor() { super('Dev'); }

  init(data) { this.paused = data?.paused || []; }

  create() {
    const W = this.scale.width, H = this.scale.height;
    const cur = this.currentSave();
    this.hero = cur?.hero || 'valder';
    this.level = cur?.level || 1;
    this.god = !!this.registry.get('devGod');
    this.add.rectangle(0, 0, W, H, 0x07040c, 0.94).setOrigin(0);
    txt(this, W / 2, 8, 'МЕНЮ РАЗРАБОТЧИКА', 10, '#6ff0e0', { origin: [0.5, 0], pixel: true });
    this.opts = txt(this, W / 2, 22, '', 8, '#ffe08a', { origin: [0.5, 0] });
    txt(this, W / 2, H - 22, '↑↓ / колесо — выбрать · Enter или клик — перейти · Esc или F9 — закрыть', 7, '#8a7e98', { origin: 0.5 });
    txt(this, W / 2, H - 11, 'H — герой · ←→ — уровень · G — бессмертие · B — вернуть моё сохранение', 7, '#8a7e98', { origin: 0.5 });

    // Пункты — в две колонки
    this.items = [];
    const colX = [16, W / 2 + 6], top = 36, rowH = 8.6;
    // вторая колонка начинается с главы VII, чтобы главы не разрывались
    const perCol = POINTS.findIndex((q) => q.group?.startsWith('Глава VII.'));
    POINTS.forEach((p, i) => {
      const col = i < perCol ? 0 : 1, row = col ? i - perCol : i;
      const x = colX[col], y = top + row * rowH;
      if (p.group) { txt(this, x, y, p.group, 7, '#d0a0ff', { bold: true }); return; }
      const t = txt(this, x + 8, y, p.label, 7, '#c8bcd0').setInteractive({ useHandCursor: true });
      const idx = this.items.length;
      t.on('pointerover', () => { this.sel = idx; this.refresh(); });
      t.on('pointerdown', () => { this.sel = idx; this.go(); });
      this.items.push({ p, t });
    });
    this.sel = 0;

    const k = this.input.keyboard;
    k.on('keydown-UP', () => { this.sel = (this.sel + this.items.length - 1) % this.items.length; this.refresh(); });
    k.on('keydown-DOWN', () => { this.sel = (this.sel + 1) % this.items.length; this.refresh(); });
    k.on('keydown-W', () => { this.sel = (this.sel + this.items.length - 1) % this.items.length; this.refresh(); });
    k.on('keydown-S', () => { this.sel = (this.sel + 1) % this.items.length; this.refresh(); });
    k.on('keydown-LEFT', () => { this.level = Math.max(1, this.level - 1); this.refresh(); });
    k.on('keydown-RIGHT', () => { this.level = Math.min(MAX_LEVEL, this.level + 1); this.refresh(); });
    k.on('keydown-H', () => { this.hero = HERO_IDS[(HERO_IDS.indexOf(this.hero) + 1) % HERO_IDS.length]; this.refresh(); });
    k.on('keydown-G', () => { this.god = !this.god; this.registry.set('devGod', this.god); this.refresh(); });
    k.on('keydown-B', () => this.restoreBackup());
    k.on('keydown-ENTER', () => this.go());
    k.on('keydown-ESC', () => this.close());
    this.input.on('wheel', (_p, _o, _dx, dy) => { this.sel = (this.sel + Math.sign(dy) + this.items.length) % this.items.length; this.refresh(); });
    this.refresh();
  }

  currentSave() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; }
  }

  refresh() {
    const backup = localStorage.getItem(BACKUP_KEY) ? ' · своё сохранение отложено (B — вернуть)' : '';
    this.opts.setText(`Герой: ${HEROES[this.hero].name} · уровень ${this.level} · бессмертие: ${this.god ? 'ВКЛ' : 'выкл'}${backup}`);
    this.items.forEach((it, i) => it.t.setColor(i === this.sel ? '#ffffff' : '#c8bcd0').setText((i === this.sel ? '▶ ' : '') + it.p.label));
  }

  // Остановить всё, что сейчас идёт (кроме меню)
  stopAll() {
    this.game.scene.getScenes(false).forEach((s) => {
      const key = s.scene.key;
      if (key !== 'Dev' && (s.scene.isActive() || s.scene.isPaused() || s.scene.isSleeping())) this.scene.stop(key);
    });
  }

  go() {
    const { p } = this.items[this.sel];
    // настоящее сохранение — в сторону, один раз
    if (!localStorage.getItem(BACKUP_KEY) && localStorage.getItem(SAVE_KEY)) localStorage.setItem(BACKUP_KEY, localStorage.getItem(SAVE_KEY));
    const data = defaultSave(this.hero);
    data.level = this.level;
    // очки за уровни — поровну, как у обычного игрока (иначе игра попросит вложить их все сразу)
    ['str', 'con', 'dex', 'wil'].forEach((k, i) => { data.bonus[k] = Math.floor(((this.level - 1) * 2 + 3 - i) / 4); });
    upTo(p.flags).forEach((f) => { data.flags[f] = true; });
    if (data.flags.hutCrushed) data.flags.chop = 3;   // три дерева срублены
    data.loc = { Forest: 'forest', City: 'city', Fortress: 'fortress', Source: 'source', Joy: 'joy', JoyHouse: 'joyhouse' }[p.next || p.scene] || 'forest';
    save(data);
    this.registry.set('stinkUntil', 0);
    audio(this.game).sfx('s_click');
    this.stopAll();
    if (p.then) {
      const target = this.scene.get(p.scene);
      // действие — когда локация построится и герой появится
      target.events.once('create', () => target.time.delayedCall(300, () => p.then(target)));
    }
    const payload = p.chapter ? { chapter: p.chapter, next: p.next, entry: p.entry, save: data } : { save: data, entry: p.entry };
    this.scene.start(p.scene, payload);
  }

  restoreBackup() {
    const b = localStorage.getItem(BACKUP_KEY);
    if (!b) return;
    localStorage.setItem(SAVE_KEY, b);
    localStorage.removeItem(BACKUP_KEY);
    this.stopAll();
    audio(this.game).music(null, this, 300);
    this.scene.start('Title');
  }

  close() {
    this.paused.forEach((k) => this.scene.resume(k));
    this.scene.stop();
  }
}

// Открыть/закрыть меню из любого места игры (после загрузки)
export function toggleDev(game) {
  if (!game.registry.get('booted')) return;
  if (game.scene.isActive('Dev')) { game.scene.getScene('Dev').close(); return; }
  const paused = game.scene.getScenes(true).map((s) => s.scene.key).filter((k) => k !== 'Dev');
  paused.forEach((k) => game.scene.pause(k));
  game.scene.run('Dev', { paused });
  game.scene.bringToTop('Dev');
}
