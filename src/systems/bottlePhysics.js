// Физика и попадания мини-игры «Бутылки в сосну». Без Phaser — чтобы проверять тестами.
// Все размеры в пикселях игры (480x270). Бутылка — кружок радиуса BR, летит слева направо.
export const HAND = { x: 88, y: 200 };   // откуда летит бутылка
export const GRAVITY = 380;              // px/с²
export const WIND_ACC = 45;              // снос ветром, px/с² при силе 1
export const MAX_SPEED = 470;            // самый сильный бросок
export const BR = 3;                     // «радиус» бутылки: касание краем тоже считается

// Геометрия сосны. T — x оси ствола.
export function treeGeom(T = 340) {
  return {
    T,
    trunk: { x0: T - 11, x1: T + 11, y0: 40, y1: 208 },        // ствол (выше 40 — крона)
    hollow: { x: T - 2, y: 110, r: 11 },                      // дупло на стволе (по высоте ±11)
    branch: { x0: T - 54, x1: T - 11, y0: 70, y1: 75 },       // ветка слева, к игроку
    crown: { x0: T - 44, x1: T + 44, y0: 0, y1: 40 },         // крона
    groundY: 236,
  };
}

// Где белка в момент времени (мс): бегает по ветке туда-сюда
export function squirrelAt(g, timeMs) {
  return { x: g.T - 32 + Math.sin(timeMs / 420) * 12, y: 63, r: 8 };
}

// Во что попала бутылка в точке (x, y). Возвращает зону или null.
export function zoneAt(g, x, y, sq) {
  if (sq && Math.hypot(x - sq.x, y - sq.y) < sq.r + BR) return 'squirrel';
  const t = g.trunk;
  if (x > t.x0 - BR && x < t.x1 + BR && y > t.y0 && y < t.y1) {
    return Math.abs(y - g.hollow.y) <= g.hollow.r ? 'hollow' : 'trunk';
  }
  const b = g.branch;
  if (x > b.x0 && x < b.x1 && y > b.y0 - BR && y < b.y1 + BR) return 'branch';
  const c = g.crown;
  if (x > c.x0 && x < c.x1 && y > c.y0 && y < c.y1) return 'crown';
  if (y > g.groundY) return 'ground';
  if (x > 490 || x < -10 || y < -120) return 'away';
  return null;
}

// Засчитано ли попадание: в ствол годится и дупло (оно на стволе)
export function isHit(target, zone) {
  if (target === 'trunk') return zone === 'trunk' || zone === 'hollow';
  return zone === target;
}

// Один шаг полёта. Шаг дробится, чтобы за кадр бутылка не «перепрыгнула» дупло или белку.
export function step(st, dt, wind, g, sq) {
  const n = Math.max(1, Math.ceil((Math.hypot(st.vx, st.vy) * dt) / 1.5));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    st.vx += wind * WIND_ACC * h; st.vy += GRAVITY * h;
    st.x += st.vx * h; st.y += st.vy * h;
    const z = zoneAt(g, st.x, st.y, sq);
    if (z) return z;
  }
  return null;
}

// Полный полёт (для тестов и подсказок): возвращает зону и точку удара
export function simulate(vx, vy, wind, g, timeMs = 0, dt = 1 / 60) {
  const st = { x: HAND.x, y: HAND.y, vx, vy };
  for (let t = 0; t < 6; t += dt) {
    const z = step(st, dt, wind, g, g.sq === false ? null : squirrelAt(g, timeMs + t * 1000));
    if (z) return { zone: z, x: st.x, y: st.y };
  }
  return { zone: 'away', x: st.x, y: st.y };
}
