"""Build a labelled contact sheet from a render-matrix output folder."""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

out = Path(sys.argv[1])
rows = json.loads((out / "results.json").read_text())
cells = []
for row in rows:
    image_path = row.get("image")
    if not image_path or not Path(image_path).exists():
        continue
    status = "PASS" if row.get("visualOk") and row.get("estimateOk") else "FAIL"
    cells.append((row["id"], row.get("title") or row["id"], status, Path(image_path)))

if not cells:
    sys.exit("no renders to sheet")

thumb_w, thumb_h = 480, 360
label_h = 64
cols = 4
rows_n = (len(cells) + cols - 1) // cols
sheet = Image.new("RGB", (cols * thumb_w, rows_n * (thumb_h + label_h)), (28, 28, 30))
draw = ImageDraw.Draw(sheet)
font = ImageFont.load_default()
for index, (case_id, title, status, path) in enumerate(cells):
    image = Image.open(path).convert("RGB")
    image.thumbnail((thumb_w, thumb_h))
    column = index % cols
    row_index = index // cols
    x = column * thumb_w
    y = row_index * (thumb_h + label_h)
    sheet.paste(image, (x + (thumb_w - image.width) // 2, y))
    colour = (120, 190, 120) if status == "PASS" else (220, 90, 80)
    draw.rectangle((x, y + thumb_h, x + thumb_w, y + thumb_h + label_h), fill=(18, 18, 20))
    draw.text((x + 8, y + thumb_h + 6), f"{status}  {case_id}", fill=colour, font=font)
    draw.text((x + 8, y + thumb_h + 28), title[:64], fill=(230, 226, 216), font=font)

destination = out / "contact-sheet.jpg"
sheet.save(destination, quality=85)
print(destination)
