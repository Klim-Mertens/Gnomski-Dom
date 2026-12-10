// Ноты для уборки под музыку. Нота = { t: секунда, lane: 'L' | 'R' | 'U' }.
// Для встроенной мелодии ноты расставлены по её такту; для своей музыки игрока —
// находим удары (резкие всплески громкости) прямо в звуке.

// Простой воспроизводимый генератор случайных чисел (одни и те же ноты при каждом запуске)
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// Встроенная тема подвала: 124 удара в минуту, 2 такта вступления, дальше всё плотнее
export function builtinChart(bpm = 124) {
  const spb = 60 / bpm, rnd = rng(7), notes = [];
  const add = (beat, lane) => notes.push({ t: beat * spb, lane });
  const side = () => (rnd() < 0.5 ? 'L' : 'R');
  for (let bar = 2; bar < 34; bar++) {
    const b0 = bar * 4, flip = rnd() < 0.5;
    const L = flip ? 'R' : 'L', R = flip ? 'L' : 'R';
    if (bar < 10) { add(b0, L); add(b0 + 2, bar % 4 === 3 ? 'U' : R); }
    else if (bar % 2 === 1 && bar < 26) { add(b0, L); add(b0 + 2, R); add(b0 + 3, 'U'); }   // пауза после первой — под лужу
    else if (bar < 18) [L, R, L, 'U'].forEach((ln, k) => add(b0 + k, ln));
    else if (bar < 26) { [L, R, 'U', L].forEach((ln, k) => add(b0 + k, ln)); add(b0 + 3.5, L); }
    else { add(b0, 'U'); add(b0 + 1, L); add(b0 + 1.5, L); add(b0 + 2, side()); add(b0 + 3, 'U'); add(b0 + 3.5, side()); }
  }
  add(34 * 4, 'U');
  return decorate(notes, 7);
}

// Разная грязь: обычная (один удар), крыса (два удара подряд), лужа (держать клавишу — оттирать).
// Крыса — из двух близких нот в одну сторону, лужа — из ноты, после которой есть пауза.
export function decorate(notes, seed = 3) {
  const rnd = rng(seed), out = [];
  for (let i = 0; i < notes.length; i++) {
    const n = { ...notes[i], kind: 'tap' }, next = notes[i + 1];
    const gap = next ? next.t - n.t : 9;
    if (n.lane !== 'U' && next && next.lane === n.lane && gap >= 0.2 && gap <= 0.7 && i > 6 && rnd() < 0.85) {
      n.kind = 'rat'; n.t2 = next.t; i++;                       // вторая нота — второй удар по той же крысе
    } else if (n.lane !== 'U' && gap >= 0.75 && i > 10 && rnd() < 0.75) {
      n.kind = 'hold'; n.end = n.t + Math.min(gap - 0.3, 1.4);
    }
    out.push(n);
  }
  return out;
}

// Своя музыка: ищем удары по всплескам энергии (отдельно низы — бочка, и всё остальное).
// buf — AudioBuffer. maxSec — сколько секунд трека берём. gap — не чаще одной ноты за gap секунд.
export function onsetChart(buf, maxSec = 100, gap = 0.36) {
  const sr = buf.sampleRate, n = Math.min(buf.length, Math.floor(maxSec * sr));
  const a = buf.getChannelData(0), b = buf.numberOfChannels > 1 ? buf.getChannelData(1) : a;
  const hop = 512, frames = Math.floor(n / hop);
  const low = new Float32Array(frames), all = new Float32Array(frames);
  const k = Math.exp((-2 * Math.PI * 160) / sr);   // фильтр низких частот (бочка, бас)
  let lp = 0;
  for (let f = 0; f < frames; f++) {
    let el = 0, ea = 0;
    for (let i = f * hop, e = i + hop; i < e; i++) {
      const x = (a[i] + b[i]) * 0.5;
      lp = lp * k + x * (1 - k);
      el += lp * lp; ea += x * x;
    }
    low[f] = Math.log1p(el * 1000); all[f] = Math.log1p(ea * 1000);
  }
  // «вспышка» = насколько громкость выросла по сравнению с предыдущим кадром
  const flux = new Float32Array(frames), lowFlux = new Float32Array(frames);
  for (let f = 1; f < frames; f++) {
    lowFlux[f] = Math.max(0, low[f] - low[f - 1]);
    flux[f] = Math.max(0, all[f] - all[f - 1]) + lowFlux[f];
  }
  // пик: максимум в окрестности и заметно выше среднего по соседству
  const W = Math.round(0.4 * sr / hop), P = 3, peaks = [];
  for (let f = P; f < frames - P; f++) {
    let isMax = true;
    for (let j = f - P; j <= f + P; j++) if (flux[j] > flux[f]) { isMax = false; break; }
    if (!isMax || flux[f] <= 0) continue;
    let sum = 0, c = 0;
    for (let j = Math.max(0, f - W); j < Math.min(frames, f + W); j++) { sum += flux[j]; c++; }
    if (flux[f] > (sum / c) * 1.6 + 0.02) peaks.push({ f, s: flux[f], low: lowFlux[f] / (flux[f] + 1e-9) });
  }
  // берём самые сильные, но не чаще gap
  const t0 = 1.5, minF = Math.round(gap * sr / hop), taken = [];
  [...peaks].sort((x, y) => y.s - x.s).forEach((p) => {
    if (p.f * hop / sr < t0) return;
    if (taken.some((q) => Math.abs(q.f - p.f) < minF)) return;
    taken.push(p);
  });
  taken.sort((x, y) => x.f - y.f);
  // направление: удары с басом — влево/вправо по очереди, самые звонкие (треть) — паутина сверху
  const lows = taken.map((p) => p.low).sort((x, y) => x - y);
  const upTh = lows[Math.floor(lows.length / 3)] ?? 0;
  const rnd = rng(taken.length + 11), notes = [];
  let side = 'L', ups = 0, sinceUp = 0;
  taken.forEach((p) => {
    let lane;
    if (ups < 2 && ((p.low <= upTh && rnd() < 0.8) || sinceUp >= 6)) { lane = 'U'; ups++; sinceUp = 0; }
    else { side = rnd() < 0.7 ? (side === 'L' ? 'R' : 'L') : side; lane = side; ups = 0; sinceUp++; }
    notes.push({ t: (p.f * hop) / sr, lane });
  });
  return decorate(notes, taken.length);
}
