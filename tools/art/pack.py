"""Repack row sheets into a single grid spritesheet for Phaser + anim ranges."""
import sys, json
from PIL import Image
src, dst, mapping = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
S = Image.open(src); M = json.load(open(src.replace('.png', '.json')))
cw, ch = M['cell']; order = list(M['rows'].keys())
frames = []
for r, n in enumerate(order):
    for i in range(M['rows'][n]): frames.append((n, S.crop((i * cw, r * ch, (i + 1) * cw, (r + 1) * ch))))
cols = 8; rows = (len(frames) + cols - 1) // cols
out = Image.new('RGBA', (cols * cw, rows * ch))
idx = {}
for k, (n, f) in enumerate(frames):
    out.alpha_composite(f, ((k % cols) * cw, (k // cols) * ch)); idx.setdefault(n, []).append(k)
out.save(dst)
anims = {}
for game_name, spec in mapping.items():
    n, sel = spec
    ks = idx[n]
    anims[game_name] = [ks[0], ks[-1]] if sel == 'all' else [ks[sel], ks[sel]]
print(json.dumps({'anims': anims, 'frame': [cw, ch], 'feet': M['feet']}))
