import { HEROES } from './heroes.js';
import { HERMIT, MARISHKA, CRAZY, GUARD, MASTER, LUMBERJACK, CITY_EVENTS } from './texts.js';
import { INQ, KING } from './joyTexts.js';

// Кто говорит → чей спрайт показать портретом в углу диалога (и оттенок, если нужен)
const BY_NAME = {
  [HEROES.valder.name]: { key: 'valder' },
  [HEROES.edrik.name]: { key: 'edrik' },
  [HEROES.yarka.name]: { key: 'yarka' },
  [HERMIT.name]: { key: 'hermit' },
  'Отшельник': { key: 'hermit' },
  [MARISHKA.name]: { key: 'marishka' },
  [CRAZY.name]: { key: 'crazy' },
  [GUARD.name]: { key: 'guard' },
  [MASTER]: { key: 'merchant', tint: 0xe0c8a8 },
  'Торговец': { key: 'merchant' },
  'Брам': { key: 'hknight' },
  [LUMBERJACK]: { key: 'hollow', tint: 0xd0b8a0 },
  [INQ]: { key: 'inquisitor' },
  'Патрульный': { key: 'soldier' },
  [CITY_EVENTS.lamp.name]: { key: 'crazy', tint: 0xb8c8e0 },
  [CITY_EVENTS.queue.name]: { key: 'merchant', tint: 0xc8e0c0 },
  [CITY_EVENTS.queue.last]: { key: 'crazy', tint: 0xd0b0a0 },
  [CITY_EVENTS.preacher.name]: { key: 'hermit', tint: 0xb8a8d8 },
  [CITY_EVENTS.free.queue.name]: { key: 'merchant', tint: 0xc8e0c0 },
  [CITY_EVENTS.free.preacher.name]: { key: 'hermit', tint: 0xb8a8d8 },
  [KING]: { key: 'aurelius' },
};

// Где в первом кадре спрайта голова: центр и размер квадрата (в пикселях кадра)
export const HEADS = {
  valder: [59, 50, 28], yarka: [51, 43, 26], edrik: [55, 50, 28], hermit: [49, 40, 24], merchant: [49, 37, 22],
  marishka: [47, 41, 24], crazy: [48, 41, 22], guard: [49, 41, 22], hknight: [83, 60, 38], hollow: [43, 38, 24], soldier: [48, 36, 24], aurelius: [47, 41, 24], inquisitor: [76, 64, 34],
};

export const portraitOf = (name) => BY_NAME[name] || null;
