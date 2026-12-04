// Герои. Цифры баланса можно менять здесь, не трогая код.
// str — сила (урон), dex — ловкость (скорость), con — выносливость (здоровье), wil — воля (ярость)
export const HEROES = {
  valder: {
    name: 'Вальдер',
    title: 'Тяжёлый рыцарь',
    desc: 'Двуручник в рост человека. Медленный, страшный, молчит.',
    stats: { str: 8, dex: 3, con: 8, wil: 5 },
    weapon: { range: 34, arc: 1.4, cost: 22, cooldown: 430 },
    color: 0xd8283a,
  },
  edrik: {
    name: 'Эдрик',
    title: 'Рыцарь-чародей',
    desc: 'Бывший любимец Регента. Меч, щит, боевая магия и слишком много мыслей.',
    stats: { str: 6, dex: 5, con: 6, wil: 6 },
    weapon: { range: 28, arc: 1.2, cost: 16, cooldown: 330 },
    color: 0x6ff0e0,
  },
  yarka: {
    name: 'Ярка',
    title: 'Разбойница-лучница',
    desc: 'Лук, улицы Остенграда и самый грязный рот в отряде.',
    stats: { str: 5, dex: 8, con: 4, wil: 6 },
    weapon: { range: 22, arc: 1.0, cost: 10, cooldown: 210 },
    color: 0xe8c060,
  },
};

export const HERO_IDS = Object.keys(HEROES);

// Оружие. У каждого героя своя линейка: открывается с уровнем отряда (unlock).
// kind: melee — удар вблизи, arrow — стрела, magic — заклинание.
// dmg — множитель урона героя, cost — выносливость, cooldown — пауза между ударами (мс).
export const WEAPONS = {
  greatsword: { hero: 'valder', unlock: 1, name: 'Двуручный меч', kind: 'melee', range: 34, arc: 1.4, cost: 20, cooldown: 430, dmg: 1.0,
    note: 'широкая дуга' },
  warhammer: { hero: 'valder', unlock: 3, name: 'Боевой молот', kind: 'melee', range: 30, arc: 1.7, cost: 26, cooldown: 560, dmg: 1.35, stun: 900,
    note: 'оглушает, ломает щиты' },
  halberd: { hero: 'valder', unlock: 5, name: 'Алебарда', kind: 'melee', range: 50, arc: 0.8, cost: 22, cooldown: 480, dmg: 1.15,
    note: 'бьёт далеко' },
  shortbow: { hero: 'yarka', unlock: 1, name: 'Короткий лук', kind: 'arrow', speed: 340, cost: 8, cooldown: 300, dmg: 0.8,
    note: 'быстрые стрелы' },
  longbow: { hero: 'yarka', unlock: 3, name: 'Длинный лук', kind: 'arrow', speed: 470, cost: 12, cooldown: 520, dmg: 1.35, pierce: 2,
    note: 'пробивает насквозь' },
  volley: { hero: 'yarka', unlock: 5, name: 'Лук-тройник', kind: 'arrow', speed: 360, cost: 16, cooldown: 560, dmg: 0.7, spread: 3,
    note: 'три стрелы веером' },
  spark: { hero: 'edrik', unlock: 1, name: 'Искра', kind: 'magic', fx: 'spark', speed: 280, cost: 12, cooldown: 380, dmg: 0.95,
    note: 'сгусток света, поджигает' },
  fireball: { hero: 'edrik', unlock: 3, name: 'Огненный шар', kind: 'magic', fx: 'fire', speed: 210, cost: 22, cooldown: 650, dmg: 1.2, aoe: 46,
    note: 'взрыв поджигает всех рядом' },
  lightning: { hero: 'edrik', unlock: 5, name: 'Цепная молния', kind: 'magic', fx: 'chain', cost: 24, cooldown: 620, dmg: 1.0, chain: 3, range: 170,
    note: 'перескакивает на троих, поджигает' },
};

export const weaponsOf = (heroId, level) =>
  Object.entries(WEAPONS).filter(([, w]) => w.hero === heroId && w.unlock <= level).map(([id]) => id);

// Производные характеристики из базовых
export function derive(stats, level) {
  return {
    maxHp: 40 + stats.con * 8 + level * 4,
    damage: 4 + stats.str * 1.6 + level,
    speed: 70 + stats.dex * 6,
    maxStamina: 60 + stats.dex * 4 + stats.con * 2,
    rageGain: 0.6 + stats.wil * 0.08,
  };
}

// Опыт, нужный для следующего уровня
export const xpForLevel = (lvl) => Math.floor(30 * Math.pow(lvl, 1.5));
export const MAX_LEVEL = 15;
