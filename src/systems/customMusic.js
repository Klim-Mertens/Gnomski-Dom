// «Своя музыка»: игрок выбирает mp3 со своего компьютера, файл хранится только в его браузере
// (IndexedDB) и никуда не отправляется. В репозиторий и на сайт чужая музыка не попадает.
import { audio } from './audio.js';

const DB = 'gnomski-dom-music', STORE = 'tracks';

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}

export const saveTrack = (slot, blob) => tx('readwrite', (s) => s.put(blob, slot));
export const clearTrack = (slot) => tx('readwrite', (s) => s.delete(slot));
export async function loadTrack(slot) {
  try { return (await tx('readonly', (s) => s.get(slot))) || null; } catch { return null; }
}

// Окно выбора файла (только звук). Возвращает File или null.
export function pickAudioFile() {
  return new Promise((res) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'audio/*';
    inp.style.display = 'none';
    document.body.appendChild(inp);   // некоторые браузеры не открывают окно для поля вне страницы
    inp.onchange = () => { res(inp.files?.[0] || null); inp.remove(); };
    inp.oncancel = () => { res(null); inp.remove(); };
    inp.click();
  });
}

// Положить трек в звуковой кэш Phaser под ключом key. Вызывает done(true/false).
export async function decodeInto(game, key, blob, done) {
  try {
    const buf = await blob.arrayBuffer();
    if (game.cache.audio.exists(key)) game.cache.audio.remove(key);
    game.sound.once(`decoded`, (k) => { if (k === key) done(true); });
    game.sound.decodeAudio(key, buf);
  } catch { done(false); }
}

// Главная тема игры звучит в начале (легенда, титул) и в титрах. Если игрок поставил в титрах свой файл — он же играет и в начале.
const THEME = 'm_credits', OWN = 'custom_m_credits', DECODE_MS = 6000;
export async function playTheme(scene, fade = 1200) {
  const { game } = scene, a = audio(game);
  if (a.currentKey === THEME || a.currentKey === OWN) return;
  const own = await loadTrack(THEME);
  let settled = false;
  const play = (key) => {
    if (settled) return;
    settled = true;
    if (scene.scene.isActive() || scene.scene.isPaused()) a.music(key, scene, fade);   // пока файл разбирался, могли уйти в игру
  };
  if (!own) return play(THEME);
  if (game.cache.audio.exists(OWN)) return play(OWN);
  setTimeout(() => play(THEME), DECODE_MS);   // файл битый — браузер об этом молчит
  decodeInto(game, OWN, own, (ok) => play(ok ? OWN : THEME));
}
