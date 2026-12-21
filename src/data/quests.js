import { MATS } from './texts.js';

// План действий: цепочка заданий сюжета. Текущее задание — первое невыполненное.
// where — в какой локации его делать, target — метка на карте этой локации (см. mapMarkers() у сцен).
export const QUESTS = [
  { id: 'hermit', text: 'Найди отшельника на востоке леса', where: 'Forest', target: 'hermit', done: (f) => f.bottlesDone },
  { id: 'city', text: 'Иди по тропе на восток, в Остенград', where: 'Forest', target: 'toCity', done: (f) => f.seenCity },
  { id: 'crazy', text: 'Загляни на базар на площади', where: 'City', target: 'plaza', done: (f) => f.crazyDone || f.seenFortress },
  { id: 'bazaar', text: 'Пройди через базар на площади', where: 'City', target: 'plaza', done: (f) => f.bazaarDone || f.seenFortress },
  { id: 'castle', text: 'Поднимись к замку Регента на севере города', where: 'City', target: 'toFortress', done: (f) => f.seenFortress },
  { id: 'rota', text: 'Перебей Серую Роту в цитадели', where: 'Fortress', target: 'enemies', done: (f) => f.rotaDone },
  { id: 'door', text: 'Постучи в дверь донжона', where: 'Fortress', target: 'door', done: (f) => f.doorKnocked || f.hknightDone },
  { id: 'boss', text: 'Одолей Рыцаря-Пустого у донжона', where: 'Fortress', target: 'door', done: (f) => f.hknightDone },
  { id: 'gather', text: (f) => 'Хижина: ' + Object.entries(MATS).map(([k, m]) => `${m.name} ${Math.min(m.need, f.mats?.[k] || 0)}/${m.need}`).join(' · '),
    where: 'Forest', target: 'pickups', done: (f) => f.matsDone },
  { id: 'build', text: 'Построй хижину на поляне у костра', where: 'Forest', target: 'hut', done: (f) => f.hutBuilt },
  { id: 'cook', text: 'Приготовь ужин на костре', where: 'Forest', target: 'campfire', done: (f) => f.cooked },
  { id: 'chop', text: (f) => `Сруби три сухих дерева у хижины на дрова (${f.chop || 0}/3)`, where: 'Forest', target: 'chop', done: (f) => f.truffleGrown || f.truffleTaken },
  { id: 'truffle', text: 'Сорви светящийся Гриб Кордицепс с медвежьей кучи', where: 'Forest', target: 'hut', done: (f) => f.truffleTaken },
  { id: 'hermit2', text: 'Покажи Гриб Кордицепс отшельнику', where: 'Forest', target: 'hermit', done: (f) => f.truffleShown },
  { id: 'cellar', text: 'Остенград: мастер Гурьян ищет работников в подвал', where: 'City', target: 'master', done: (f) => f.cellarDone },
  { id: 'snow', text: 'Пройди Белое поле к северу от костра — к истоку Гнили', where: 'Forest', target: 'toSnow', done: (f) => f.snowDone },
  { id: 'end', text: 'Продолжение следует', where: 'Forest', target: 'campfire', done: () => false },
];

export const LOCATIONS = [
  { key: 'Forest', name: 'Лес Хмарь', seen: () => true },
  { key: 'City', name: 'Остенград', seen: (f) => f.seenCity },
  { key: 'Fortress', name: 'Цитадель', seen: (f) => f.seenFortress },
];

// Как пройти из одной локации в другую: какой выход искать на карте
const ROUTE = {
  Forest: { City: 'toCity', Fortress: 'toCity' },
  City: { Forest: 'toForest', Fortress: 'toFortress' },
  Fortress: { City: 'toCity', Forest: 'toCity' },
};
const LOC_NAME = Object.fromEntries(LOCATIONS.map((l) => [l.key, l.name]));

export const questText = (q, flags) => (typeof q.text === 'function' ? q.text(flags || {}) : q.text);

export function currentQuest(flags) {
  return QUESTS.find((q) => !q.done(flags || {})) || QUESTS[QUESTS.length - 1];
}

// Куда вести игрока в этой локации: { markerId, text }
export function guide(sceneKey, flags) {
  const q = currentQuest(flags);
  const text = questText(q, flags);
  if (q.where === sceneKey) return { quest: q, markerId: q.target, text };
  const via = ROUTE[sceneKey]?.[q.where];
  return { quest: q, markerId: via, text: `${text} (${LOC_NAME[q.where]})` };
}
