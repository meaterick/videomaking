"""Tile review stills into one contact sheet:  python scripts/dev/sheet.py out.png f0120.png ..."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

out, *files = sys.argv[1:]
ims = [Image.open(f).convert("RGB") for f in files]
w, h = ims[0].size
cols = 2 if len(ims) > 1 else 1
rows = (len(ims) + cols - 1) // cols
sheet = Image.new("RGB", (cols * w + (cols - 1) * 6, rows * h + (rows - 1) * 6), "#222")
for i, im in enumerate(ims):
    x, y = (i % cols) * (w + 6), (i // cols) * (h + 6)
    sheet.paste(im, (x, y))
    d = ImageDraw.Draw(sheet)
    label = Path(files[i]).stem
    d.rectangle([x, y, x + 9 * len(label) + 10, y + 20], fill="#000")
    d.text((x + 5, y + 4), label, fill="#ff0")
sheet.save(out)
print(out, sheet.size)
