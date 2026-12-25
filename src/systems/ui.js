import { portraitOf, HEADS } from '../data/portraits.js';

// Общие UI-помощники: текст и диалоговое окно.
// Основной шрифт — Alegreya Sans (чёткая кириллица), заголовки и цифры — Press Start 2P (пиксельный)
export const FONT = '"Alegreya Sans", Verdana, sans-serif';
export const PIXEL_FONT = '"Press Start 2P", monospace';

export function txt(scene, x, y, str, size = 8, color = '#e8dccc', opts = {}) {
  const t = scene.add.text(x, y, str, {
    fontFamily: opts.pixel ? PIXEL_FONT : FONT,
    // пиксельный шрифт широкий — уменьшаем; обычный — не мельче 9 px, иначе плохо читается
    fontSize: opts.pixel ? `${Math.max(5, Math.round(size * 0.6))}px` : `${Math.max(size + 2, 9)}px`,
    color,
    fontStyle: opts.bold && !opts.pixel ? 'bold' : 'normal',
    align: opts.align || 'left',
    wordWrap: opts.wrap ? { width: opts.wrap } : undefined,
    stroke: opts.stroke || '#07040c',
    strokeThickness: opts.strokeThickness ?? 2,
    resolution: 4, // текст рисуется в 4 раза чётче, чем пиксель-арт
  });
  if (opts.origin !== undefined) t.setOrigin(...[].concat(opts.origin));
  return t;
}

// Портрет: голова персонажа, вырезанная из первого кадра его спрайта (координаты головы — HEADS)
const PORTRAIT = 40;
function portraitTexture(scene, key) {
  const tk = `portrait_${key}`;
  if (scene.textures.exists(tk)) return tk;
  const h = HEADS[key];
  if (!h || !scene.textures.exists(key)) return null;
  const fr = scene.textures.getFrame(key, 0);
  const [cx, cy, size] = h;
  const out = scene.textures.createCanvas(tk, size, size);
  out.context.imageSmoothingEnabled = false;
  out.context.drawImage(fr.source.image, fr.cutX + cx - size / 2, fr.cutY + cy - size / 2, size, size, 0, 0, size, size);
  out.refresh();
  return tk;
}

// Диалоговое окно внизу экрана. lines — массив строк, onDone — по окончании.
// Если говорящий известен (см. data/portraits.js), слева в рамке — его лицо.
export class Dialogue {
  constructor(scene) {
    this.scene = scene;
    const W = scene.scale.width, H = scene.scale.height;
    this.W = W;
    this.box = scene.add.rectangle(W / 2, H - 34, W - 20, 56, 0x0d0814, 0.92)
      .setStrokeStyle(1, 0x6ff0e0, 0.6).setScrollFactor(0).setDepth(9990).setVisible(false);
    this.frame = scene.add.rectangle(15, H - 57, PORTRAIT + 4, PORTRAIT + 4, 0x1a1424).setOrigin(0)
      .setStrokeStyle(1, 0x6ff0e0, 0.8).setScrollFactor(0).setDepth(9991).setVisible(false);
    this.face = scene.add.image(17, H - 55, '__DEFAULT').setOrigin(0).setScrollFactor(0).setDepth(9992).setVisible(false);
    this.name = txt(scene, 18, H - 60, '', 8, '#6ff0e0', { bold: true }).setScrollFactor(0).setDepth(9991);
    this.body = txt(scene, 18, H - 49, '', 8, '#e8dccc', { wrap: W - 40 }).setScrollFactor(0).setDepth(9991);
    this.hint = txt(scene, W - 16, H - 14, '[Пробел]', 6, '#8a8090', { origin: [1, 0.5] }).setScrollFactor(0).setDepth(9991);
    this.active = false; this.queue = [];
    this.hide();
  }

  // slow — реплику можно закрыть, только когда прошло время на чтение (сцены с Регентом)
  show(name, lines, onDone, slow = false) {
    // уже идёт разговор — новый ждёт своей очереди (раньше он затирал старый, и сцена могла зависнуть)
    if (this.active) { this.queue.push([name, lines, onDone, slow]); return; }
    this.slow = slow;
    this.lines = lines; this.i = 0; this.onDone = onDone; this.active = true;
    this.box.setVisible(true); this.name.setVisible(true).setText(name);
    this.body.setVisible(true); this.hint.setVisible(true);
    this.setFace(name);
    this.typeLine();
  }

  // Портрет и сдвиг текста вправо, если он есть
  setFace(name) {
    const p = portraitOf(name);
    const tk = p && portraitTexture(this.scene, p.key);
    const x = tk ? 66 : 18;
    this.name.setX(x); this.body.setX(x).setWordWrapWidth(this.W - x - 22);
    this.frame.setVisible(!!tk); this.face.setVisible(!!tk);
    if (!tk) return;
    this.face.setTexture(tk).setDisplaySize(PORTRAIT, PORTRAIT);
    if (p.tint) this.face.setTint(p.tint); else this.face.clearTint();
  }

  typeLine() {
    const full = this.lines[this.i];
    this.typing = true; this.shown = 0;
    this.readyAt = this.slow ? this.scene.time.now + 1500 + full.length * 50 : 0;
    this.hint.setVisible(!this.slow);
    this.hintTimer?.remove();
    if (this.slow) this.hintTimer = this.scene.time.delayedCall(1500 + full.length * 50, () => this.active && this.hint.setVisible(true));
    this.timer?.remove();
    this.timer = this.scene.time.addEvent({
      delay: 22, repeat: full.length - 1,
      callback: () => {
        this.shown++;
        this.body.setText(full.slice(0, this.shown));
        if (this.shown >= full.length) this.typing = false;
      },
    });
  }

  // Вызывать по нажатию «продолжить»
  next() {
    if (!this.active) return;
    if (this.typing) { // первое нажатие дописывает строку сразу
      this.timer.remove(); this.typing = false; this.body.setText(this.lines[this.i]); return;
    }
    if (this.scene.time.now < this.readyAt) return;
    this.i++;
    if (this.i >= this.lines.length) {
      this.hide(); this.onDone?.();
      if (!this.active && this.queue.length) this.show(...this.queue.shift());
    }
    else this.typeLine();
  }

  hide() {
    this.active = false;
    [this.box, this.name, this.body, this.hint, this.frame, this.face].forEach((o) => o.setVisible(false));
  }
}
