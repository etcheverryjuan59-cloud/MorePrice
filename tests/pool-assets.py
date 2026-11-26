"""Verify supplied native crops and compare browser captures to the normative PNG."""
from pathlib import Path
import json
from PIL import Image, ImageChops, ImageStat, ImageDraw

root = Path(__file__).resolve().parents[1]
design = root / "docs/diseno"
original = Image.open(design / "referencia/pantalla-original.png").convert("RGB")
assert original.size == (1672, 941)
manifest = json.loads((design/"manifest.json").read_text(encoding="utf-8"))
for key, entry in manifest["crops"].items():
    path = (design if key.startswith("referencia/") else root/"public/pool") / key
    crop = Image.open(path).convert("RGB")
    assert ImageChops.difference(original.crop(entry["rect_xyxy_exclusive"]), crop).getbbox() is None, key

for path in sorted(design.glob("revision-*.png")):
    actual=Image.open(path).convert("RGB")
    assert actual.size == original.size
    diff=ImageChops.difference(original,actual)
    prefix=design/path.stem.replace("revision-", "comparacion-")
    diff.save(str(prefix)+"-rgb.png")
    Image.blend(original,actual,0.5).save(str(prefix)+"-50.png")
    pair=Image.new("RGB",(3344,941))
    pair.paste(original);pair.paste(actual,(1672,0));pair.save(str(prefix)+"-par.png")
    regions={"sidebar":(0,0,264,941),"banner":(264,58,1252,166),"centro":(264,215,1252,941),"pos":(1252,0,1672,941)}
    (Path(str(prefix)+".json")).write_text(json.dumps({r:ImageStat.Stat(diff.crop(box)).mean for r,box in regions.items()},indent=2))

