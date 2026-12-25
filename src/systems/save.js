// Сохранение в localStorage браузера. Сервера нет — данные остаются у игрока.
// Безопасность: файл сохранения может быть подделан или испорчен, поэтому
// при загрузке всё проверяем и обрезаем до допустимых значений, а не доверяем.
import { HERO_IDS, MAX_LEVEL, WEAPONS } from '../data/heroes.js';

const KEY = 'gnomski-dom-save-v1';

const clampInt = (v, min, max, def) =>
  Number.isInteger(v) && v >= min && v <= max ? v : def;

export function defaultSave(hero) {
  return {
    hero,
    level: 1,
    xp: 0,
    bonus: { str: 0, dex: 0, con: 0, wil: 0 }, // очки, вложенные игроком
    loc: 'forest',                             // где герой: forest | city | fortress | source | joy
    // все сюжетные флаги должны быть перечислены здесь: при загрузке остальные отбрасываются
    flags: {
      forestIntro: false,
      // подсказки обучения (systems/tutor.js) и дорожные события (forestEvents.js, cityEvents.js)
      tutMove: false, tutGuard: false, tutHit: false, tutHero: false, tutMap: false, tutRage: false,
      evBodies: false, evLumber: false, evWolves: false, evThief: false, evPatrol: false,
      bottlesDone: false, seenCity: false, cityIntro: false, bazaarDone: false, seenFortress: false, fortressIntro: false,
      crazyDone: false, marishkaDone: false, rotaDone: false, doorKnocked: false, hknightDone: false,
      ch5Seen: false, cellarDone: false, snowSeen: false, snowDone: false,
      ch7Seen: false, sourceSeen: false, sourceGuards: false, sourceBurned: false, mooseDone: false, sourceDone: false,
      // глава VIII: Инквизитор Счастья и финал с королём
      ch8Seen: false, inqDone: false, finale: false,
      // глава IV, часть 2: хижина
      hutPlan: false, matsDone: false, hutBuilt: false, cooked: false, hutCrushed: false, truffleGrown: false, truffleTaken: false, truffleShown: false, tripped: false,
    },
    stats: { time: 0, kills: 0, deaths: 0, valder: 0, edrik: 0, yarka: 0 },   // для карточки итогов; у героев — сколько за них играли, мс
    trust: { valder: 0, edrik: 0, yarka: 0 },
  };
}

const MAT_KEYS = ['stick', 'log', 'stone', 'iron', 'cone', 'shroom'];

export function validate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!HERO_IDS.includes(raw.hero)) return null; // только известные герои
  const s = defaultSave(raw.hero);
  s.level = clampInt(raw.level, 1, MAX_LEVEL, 1);
  s.xp = clampInt(raw.xp, 0, 1e6, 0);
  for (const k of Object.keys(s.bonus)) s.bonus[k] = clampInt(raw.bonus?.[k], 0, 30, 0);
  for (const k of Object.keys(s.flags)) s.flags[k] = raw.flags?.[k] === true;   // только true/false
  // счётчики хижины: сколько чего собрано, какие находки уже подобраны, сколько деревьев срублено
  const rf = raw.flags || {};
  s.flags.chop = clampInt(rf.chop, 0, 3, 0);
  s.flags.mats = {};
  for (const k of MAT_KEYS) { const n = clampInt(rf.mats?.[k], 0, 20, 0); if (n) s.flags.mats[k] = n; }
  s.flags.matsTaken = Array.isArray(rf.matsTaken) ? rf.matsTaken.filter((x) => typeof x === 'string' || Number.isInteger(x)).slice(0, 60) : [];
  // сохранения до появления hutPlan: сбор уже шёл — значит, про ночлег поговорили
  if (s.flags.matsDone || Object.keys(s.flags.mats).length) s.flags.hutPlan = true;
  // выбранное оружие: только то, что есть в игре и принадлежит этому герою
  s.weapons = {};
  for (const h of HERO_IDS) { const w = raw.weapons?.[h]; if (typeof w === 'string' && Object.hasOwn(WEAPONS, w) && WEAPONS[w].hero === h) s.weapons[h] = w; }
  // «Дома Счастья» больше нет: кто сохранился в нём, продолжит на площади
  s.loc = raw.loc === 'joyhouse' ? 'joy' : ['forest', 'city', 'fortress', 'source', 'joy'].includes(raw.loc) ? raw.loc : 'forest';
  for (const k of Object.keys(s.stats)) { const v = raw.stats?.[k]; if (Number.isFinite(v)) s.stats[k] = Math.min(1e9, Math.max(0, Math.round(v))); }
  for (const k of Object.keys(s.trust)) s.trust[k] = clampInt(raw.trust?.[k], 0, 100, 0);
  return s;
}

export function load() {
  try {
    const txt = localStorage.getItem(KEY);
    if (!txt || txt.length > 10000) return null; // защита от мусора огромного размера
    return validate(JSON.parse(txt));
  } catch {
    return null; // битый JSON — просто начинаем заново
  }
}

export function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false; // приватный режим браузера или переполнение
  }
}

export function wipe() {
  try { localStorage.removeItem(KEY); } catch { /* ничего */ }
}
