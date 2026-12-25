// Остановка игрового времени. Сцены запоминают сроки как «сейчас + N мс» (яд, ярость, удары босса),
// поэтому на паузе часы обязаны стоять — иначе за чашку чая всё успеет кончиться.
const HOLDING = ['Pause', 'Map', 'Dev'];

export function installHold(game) {
  const step = game.step;
  let held = 0, last = null;
  game.step = function (time, delta) {
    if (last !== null && HOLDING.some((k) => game.scene.isActive(k))) held += Math.max(0, time - last);
    last = time;
    game.loop.time = time - held;   // отсюда берут время новые сцены
    step.call(game, time - held, delta);
  };
}
