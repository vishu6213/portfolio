"""Smaller copies of the large pictures for phones, whose browsers close a page that uses too much memory.

    python scripts/build-phone-pictures.py

Writes public/phone/** and src/utils/gpu/phonePictures.json (the list of pictures that have such a copy).
Run it again after changing a picture in one of the FOLDERS.
"""
import json
import shutil
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / 'public'
OUT = PUBLIC / 'phone'
FOLDERS = ['textures/corridor/sakura', 'textures/corridor/real', 'textures/gallery/evening', 'textures/contact', 'textures/studio', 'models/sakura-gate']
PIXELS = 520_000          # a copy has about this many, but never less than half the width
WORTH_IT = 0.9

if OUT.exists():
    shutil.rmtree(OUT)
names = []
for folder in FOLDERS:
    for path in sorted((PUBLIC / folder).iterdir()):
        if path.suffix not in ('.webp', '.jpg', '.png'):
            continue
        image = Image.open(path)
        share = max(0.5, (PIXELS / (image.width * image.height)) ** 0.5)
        if share > WORTH_IT:
            continue
        size = (round(image.width * share), round(image.height * share))
        if 'A' in image.getbands() or 'transparency' in image.info:
            # colour and transparency apart: the colour hidden under clear pixels keeps edges free of dark seams
            image = image.convert('RGBA')
            small = image.convert('RGB').resize(size, Image.LANCZOS)
            small.putalpha(image.getchannel('A').resize(size, Image.LANCZOS))
        else:
            small = image.convert('RGB').resize(size, Image.LANCZOS)
        name = path.relative_to(PUBLIC).as_posix()
        target = OUT / name
        target.parent.mkdir(parents=True, exist_ok=True)
        options = {'.webp': dict(quality=86, method=6, exact=True), '.jpg': dict(quality=86), '.png': {}}[path.suffix]
        small.save(target, **options)
        names.append('/' + name)
(ROOT / 'src/utils/gpu/phonePictures.json').write_text(json.dumps(names, indent=1) + '\n', encoding='utf8')
print(len(names), 'pictures,', round(sum(f.stat().st_size for f in OUT.rglob('*.*')) / 1e6, 1), 'MB')
