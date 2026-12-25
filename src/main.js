import Phaser from 'phaser';
import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/700.css';
import '@fontsource/press-start-2p/400.css';
import { BootScene } from './scenes/Boot.js';
import { IntroScene } from './scenes/Intro.js';
import { TitleScene } from './scenes/Title.js';
import { ForestScene } from './scenes/Forest.js';
import { HudScene } from './scenes/Hud.js';
import { MapScene } from './scenes/Map.js';
import { BottlesScene } from './scenes/Bottles.js';
import { CookingScene } from './scenes/Cooking.js';
import { CityScene } from './scenes/City.js';
import { FortressScene } from './scenes/Fortress.js';
import { ChapterScene } from './scenes/Chapter.js';
import { SnowScene } from './scenes/Snow.js';
import { CellarScene } from './scenes/Cellar.js';
import { SourceScene } from './scenes/Source.js';
import { JoyScene } from './scenes/Joy.js';
import { JoyHouseScene } from './scenes/JoyHouse.js';
import { EndingScene } from './scenes/Ending.js';
import { DevScene, toggleDev } from './scenes/Dev.js';
import { PauseScene, openPause } from './scenes/Pause.js';
import { installHold } from './systems/hold.js';

// Внутреннее разрешение 480x270 — растягивается до экрана ровно в целое число раз.
// Ждём загрузки шрифтов, иначе первый текст отрисуется запасным шрифтом
await Promise.all([
  document.fonts.load('500 16px "Alegreya Sans"', 'Ая'),
  document.fonts.load('700 16px "Alegreya Sans"', 'Ая'),
  document.fonts.load('16px "Press Start 2P"', 'Ая1'),
]).catch(() => {});

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 480,
  height: 270,
  pixelArt: true,
  backgroundColor: '#07040c',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: 'arcade', arcade: { debug: false } },
  input: { gamepad: true },
  scene: [BootScene, IntroScene, TitleScene, ChapterScene, ForestScene, CityScene, FortressScene, SourceScene, JoyScene, JoyHouseScene, HudScene, BottlesScene, MapScene, SnowScene, CellarScene, CookingScene, EndingScene, DevScene, PauseScene],
});

installHold(game);

// Для отладки из консоли браузера: window.game.scene.getScene('Forest')
window.game = game;

// Меню разработчика: F9 или Ё (` ) — прыжок в любую главу и мини-игру
window.addEventListener('keydown', (e) => {
  if (e.code === 'F9' || e.code === 'Backquote') { e.preventDefault(); toggleDev(game); }
});

// Защита от случайного закрытия вкладки: Ctrl — щит, а Ctrl+W браузер не даёт перехватить.
// Пока идёт игра в локации, браузер переспросит «Покинуть сайт?».
const inField = () => ['Forest', 'City', 'Fortress', 'Source', 'Joy', 'JoyHouse', 'Bottles', 'Snow', 'Cellar', 'Cooking'].some((k) => game.scene.isActive(k) || game.scene.isPaused(k));
window.addEventListener('beforeunload', (e) => { if (inField()) { e.preventDefault(); e.returnValue = ''; } });
// Esc или P — пауза. Ловим раньше Phaser (capture), чтобы то же нажатие не закрыло меню сразу после открытия.
window.addEventListener('keydown', (e) => {
  if ((e.code !== 'Escape' && e.code !== 'KeyP') || e.repeat || e.ctrlKey || e.metaKey) return;
  if (game.scene.isActive('Pause')) { game.scene.getScene('Pause').close(); e.stopImmediatePropagation(); } else if (openPause(game)) e.stopImmediatePropagation();
}, true);
// ушёл на другую вкладку — бой подождёт
game.events.on('hidden', () => openPause(game));
window.addEventListener('keydown', (e) => {
  // Ctrl+S/D/A/F и т.п. не должны открывать окна браузера посреди боя
  if (e.ctrlKey && inField() && ['KeyS', 'KeyD', 'KeyA', 'KeyF', 'KeyP', 'KeyG'].includes(e.code)) e.preventDefault();
});
