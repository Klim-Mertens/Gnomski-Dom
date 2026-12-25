// Мелкие текстуры, которые проще нарисовать кодом прямо в игре:
// бутылка, пиксель для частиц, костровище, шлейф удара.
// Крупная графика (лес, персонажи, катсцены) — PNG из tools/art.
import { GRIDS } from '../data/grids.js';
import { paletteFor } from './palette.js';

function gridTexture(scene, key, txt, pal) {
  const rows = txt.split('\n');
  const w = Math.max(...rows.map((r) => r.length));
  const tex = scene.textures.createCanvas(key, w, rows.length);
  const ctx = tex.getContext();
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    ctx.fillStyle = pal[ch] || '#ff00ff';
    ctx.fillRect(x, y, 1, 1);
  }));
  tex.refresh();
}

export function buildFxTextures(scene) {
  if (scene.textures.exists('px')) return;
  gridTexture(scene, 'bottle', GRIDS.bottle, paletteFor('bottle'));

  const px = scene.textures.createCanvas('px', 2, 2);
  px.getContext().fillStyle = '#ffffff';
  px.getContext().fillRect(0, 0, 2, 2);
  px.refresh();

  // Глава VIII: оскал из-под палки, бумажная маска, листовка «Улыбайся»
  gridTexture(scene, 'grin', ['.rrrrrrrrrrrrr.', 'rwwkwwkwwkwwkwr', 'rwwkwwkwwkwwkwr', 'rkkkkkkkkkkkkkr', '.rwkwwkwwkwwkr.', '..rrwkwwkwwrr..', '....rrrrrrr....'].join('\n'),
    { r: '#7a1020', w: '#fff8e8', k: '#4a2030' });
  gridTexture(scene, 'paper_mask', ['....ooooooo....', '..ooyyyyyyyoo..', '.oyyyyyyyyyyyo.', '.oyykkyyykkyyo.', 'oyyykkyyykkyyyo', 'oyyyyyyyyyyyyyo', 'oypyyyyyyyyypyo', 'oyrryyyyyyyrryo',
    'oyyrrrrrrrrryyo', '.oyyrwwwwwryyo.', '.oyyyrrrrryyyo.', '..ooyyyyyyyoo..', '....ooooooo....'].join('\n'),
    { o: '#5a3c10', y: '#f0c850', k: '#1a1018', r: '#a01828', w: '#fff8e8', p: '#e89060' });
  gridTexture(scene, 'joy_poster', ['pppppppppppp', 'pwwwwwwwwwwp', 'pwwyyyyyywwp', 'pwyykyykyywp', 'pwyykyykyywp', 'pwyyyyyyyywp', 'pwyryyyyrywp', 'pwyyrrrryywp', 'pwwyyyyyywwp', 'pwwwwwwwwwwp', 'pwkkwkkkwkwp', 'pwkkkwkkkkwp', 'pwwwwwwwwwwp', 'pppppppppppp'].join('\n'),
    { p: '#8a6a30', w: '#e8dcc0', y: '#e8b840', k: '#2a1c18', r: '#a01828' });

  gridTexture(scene, 'crown', ['..y....y....y..', '..y...yyy...y..', '.yyy..yry..yyy.', '.yyyyyyyyyyyyy.', '.ybyyyyryyyyby.', '.yyyyyyyyyyyyy.', '.ooooooooooooo.'].join('\n'),
    { y: '#f0c040', o: '#8a5a18', r: '#d03040', b: '#4080d0' });

  // Костровище: камни по кругу и брёвна
  const fire = scene.textures.createCanvas('campfire', 28, 14);
  let ctx = fire.getContext();
  [[2, 8], [7, 10], [13, 11], [19, 10], [24, 8], [5, 5], [21, 5]].forEach(([x, y]) => {
    ctx.fillStyle = '#2a2c30'; ctx.fillRect(x, y, 4, 3);
    ctx.fillStyle = '#6e7276'; ctx.fillRect(x, y, 3, 1);
  });
  ctx.fillStyle = '#2a1d17'; ctx.fillRect(7, 6, 15, 3);
  ctx.fillStyle = '#6a4c36'; ctx.fillRect(9, 4, 11, 2);
  ctx.fillStyle = '#1a1210'; ctx.fillRect(10, 8, 9, 2);
  fire.refresh();

  // Шлейф удара: серп, прозрачный у хвоста и яркий у переднего края.
  // Центр окружности — левый край по середине (точка руки).
  const S = 72;
  const smear = scene.textures.createCanvas('smear', S, S);
  ctx = smear.getContext();
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = x, dy = y - S / 2;
      const r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      const inner = 18 + (a + 1.2) * 5;          // серп сужается к хвосту
      if (r < inner || r > 34 || Math.abs(a) > 1.2) continue;
      const lead = (a + 1.2) / 2.4;               // 0 у хвоста .. 1 у края
      const edge = 1 - Math.abs(r - 30) / 10;
      let alpha = Math.max(0, lead * lead * edge);
      alpha = Math.round(alpha * 4) / 4;          // ступеньки — «пиксельно»
      const i = (y * S + x) * 4;
      img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255;
      img.data[i + 3] = Math.min(255, alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  smear.refresh();

  // Мягкое световое пятно (для костра, фонарей, магии) — рисуется в режиме ADD
  const glow = scene.textures.createCanvas('glow', 64, 64);
  ctx = glow.getContext();
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  glow.refresh();

  // Стрела (смотрит вправо): древко, наконечник, оперение
  const arrow = scene.textures.createCanvas('arrow', 14, 5);
  ctx = arrow.getContext();
  ctx.fillStyle = '#120c14'; ctx.fillRect(0, 1, 14, 3);
  ctx.fillStyle = '#8a6640'; ctx.fillRect(2, 2, 9, 1);
  ctx.fillStyle = '#e8eef4'; ctx.fillRect(11, 1, 2, 3); ctx.fillRect(13, 2, 1, 1);
  ctx.fillStyle = '#d8283a'; ctx.fillRect(0, 1, 3, 1); ctx.fillRect(0, 3, 3, 1);
  arrow.refresh();

  // Щит-капля: сталь по краю, тёмно-красное поле, умбон
  const shield = scene.textures.createCanvas('shield', 12, 16);
  ctx = shield.getContext();
  const sh = ['..########..', '.#aaaaaaaa#.', '#abbbbbbbba#', '#abbbbbbbba#', '#abbbbbbbba#', '#abbbccbbba#', '#abbbccbbba#',
    '#abbbbbbbba#', '#abbbbbbbba#', '.#abbbbbba#.', '.#abbbbbba#.', '..#abbbba#..', '..#abbbba#..', '...#abba#...', '....#aa#....', '.....##.....'];
  const col = { '#': '#120c14', a: '#9aa6b4', b: '#7a1c22', c: '#d8a838' };
  sh.forEach((row, y) => [...row].forEach((ch, x) => { if (col[ch]) { ctx.fillStyle = col[ch]; ctx.fillRect(x, y, 1, 1); } }));
  ctx.fillStyle = '#c84a40'; ctx.fillRect(2, 2, 2, 5);
  shield.refresh();
}
