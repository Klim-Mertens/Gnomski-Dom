// Размеры кадров спрайтов. Старые персонажи — 80x80 (ноги на 97% высоты),
// новые (стиль «Ржавая сталь», крупнее и с анимацией по скелету) — свой размер кадра и линия ног.
const OLD = { w: 96, h: 96, feet: 91.6 };
export const SPRITE_FRAMES = {
  valder: { w: 122, h: 140, feet: 106 },
  valder_hammer: { w: 122, h: 140, feet: 106 },
  valder_halberd: { w: 122, h: 140, feet: 106 },
  yarka: { w: 112, h: 141, feet: 107 },
  edrik: { w: 113, h: 141, feet: 107 },
  hollow: { w: 86, h: 130, feet: 100 },
  hknight: { w: 164, h: 194, feet: 144 },
  bear: { w: 115, h: 86, feet: 67 },
  inquisitor: { w: 151, h: 188, feet: 143 },
  moose: { w: 217, h: 186, feet: 154 },
};
export const frameOf = (key) => SPRITE_FRAMES[key] || OLD;
// Точка опоры спрайта по вертикали (ноги) — для setOrigin(0.5, originY(key))
export const originY = (key) => { const f = frameOf(key); return f.feet / f.h; };
