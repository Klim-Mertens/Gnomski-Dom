import { HEROES } from '../data/heroes.js';

// Разговор нескольких в сценах без героя-бойца (мини-игры): [[кто, реплика], ...].
// 'hero' — тот, за кого играют; valder/edrik/yarka — по имени; иначе — имя как есть.
// Подряд идущие реплики одного говорящего показываются одним окном.
export function playLines(dialogue, heroId, lines, onDone) {
  const who = (k) => (k === 'hero' ? HEROES[heroId].name : HEROES[k]?.name || k);
  const groups = [];
  lines.forEach(([k, t]) => {
    const name = who(k);
    if (groups.length && groups[groups.length - 1][0] === name) groups[groups.length - 1][1].push(t);
    else groups.push([name, [t]]);
  });
  const step = (i) => {
    if (i >= groups.length) { onDone?.(); return; }
    dialogue.show(groups[i][0], groups[i][1], () => step(i + 1));
  };
  step(0);
}
