"""Subset the Korean fonts to the glyphs this video actually uses.

The full Noto Sans KR / Nanum files are ~18 MB; the subsets are a few hundred KB.
Put the original .ttf files in fonts-src/ (git-ignored; get them from Google Fonts:
Noto Sans KR Medium/Bold, Nanum Myeongjo ExtraBold, Nanum Pen Script), then run:

    python scripts/subset_fonts.py

Every character that appears in src/ or scripts/narration.json is kept, plus
printable ASCII, so re-run this after changing any on-screen text.
"""

from pathlib import Path

from fontTools import subset

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "fonts-src"
OUT = ROOT / "public" / "fonts"

chars = {chr(c) for c in range(0x20, 0x7F)} | set("…·※♥“”‘’—–")
for f in [*ROOT.joinpath("src").rglob("*.ts*"), ROOT / "scripts" / "narration.json"]:
    chars |= {c for c in f.read_text(encoding="utf-8") if ord(c) > 0x7F}
text = "".join(sorted(chars))

for ttf in sorted(SRC.glob("*.ttf")):
    opts = subset.Options()
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    font = subset.load_font(str(ttf), opts)
    s = subset.Subsetter(opts)
    s.populate(text=text)
    s.subset(font)
    dst = OUT / ttf.name
    subset.save_font(font, str(dst), opts)
    print(f"{ttf.name}: {ttf.stat().st_size // 1024} KB -> {dst.stat().st_size // 1024} KB")
print(f"{len(chars)} characters kept")
