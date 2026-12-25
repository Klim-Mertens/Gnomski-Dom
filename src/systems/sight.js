import Phaser from 'phaser';

// Поле зрения стражи: сектор на земле. wall(x, y) — есть ли там стена (взгляд сквозь неё не проходит).
const STEP = 8;

const reach = (x, y, a, len, wall) => {
  if (!wall) return len;
  for (let d = STEP; d < len; d += STEP) if (wall(x + Math.cos(a) * d, y + Math.sin(a) * d)) return d - STEP / 2;
  return len;
};

export function drawCone(g, w, color, alpha, wall) {
  const n = 12, pts = [{ x: w.x, y: w.y }];
  for (let i = 0; i <= n; i++) {
    const a = w.ang - w.half + (2 * w.half * i) / n, d = reach(w.x, w.y, a, w.len, wall);
    pts.push({ x: w.x + Math.cos(a) * d, y: w.y + Math.sin(a) * d });
  }
  g.fillStyle(color, alpha).fillPoints(pts, true);
  g.lineStyle(1, color, Math.min(1, alpha * 2)).strokePoints(pts, true);
}

export function sees(w, x, y, wall) {
  const d = Phaser.Math.Distance.Between(w.x, w.y, x, y);
  if (d > w.len) return false;
  const a = Phaser.Math.Angle.Between(w.x, w.y, x, y);
  if (d > 14 && Math.abs(Phaser.Math.Angle.Wrap(a - w.ang)) > w.half) return false;
  return reach(w.x, w.y, a, d, wall) >= d - STEP;
}

// Плавный поворот взгляда
export const turn = (ang, want, max) => ang + Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(want - ang), -max, max);
