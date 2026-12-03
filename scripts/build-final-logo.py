#!/usr/bin/env python3
"""Build the final Stone & Timber logo: option A colours + option B Playfair ampersand."""

from __future__ import annotations

import base64
import io
import subprocess
import tempfile
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path("/workspace/snt-polish")
FONT_ROOT = Path("/usr/share/fonts/truetype/sand-box/google")
OUT_SVG = ROOT / "docs/logo-mockups/stone-timber-logo-final.svg"
PUBLIC = ROOT / "public"
PREVIEW = Path("/workspace/logo-final-preview.png")
BG = "#0B0B0C"
AMP_FILL = "#B89A63"
SUB_FILL = "#BFA877"

GRADIENT = [
    ('0', '#E6C98A'),
    ('.5', '#C5A059'),
    ('1', '#8F6B33'),
]


def instance(path: Path, weight: float):
    return instantiateVariableFont(TTFont(str(path)), {"wght": weight})


def font_face(font: TTFont):
    upem = font["head"].unitsPerEm
    return font.getGlyphSet(), font.getBestCmap(), upem


def draw_glyph(gs, cmap, upem, ch: str, x: float, y: float, size: float) -> tuple[str, float]:
    name = cmap[ord(ch)]
    scale = size / upem
    pen = SVGPathPen(gs)
    from fontTools.pens.transformPen import TransformPen
    gs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x, y)))
    return pen.getCommands(), gs[name].width * scale


def draw_glyph_centered(gs, cmap, upem, ch: str, cx: float, y: float, size: float) -> tuple[str, float]:
    name = cmap[ord(ch)]
    scale = size / upem
    width = gs[name].width * scale
    return draw_glyph(gs, cmap, upem, ch, cx - width / 2, y, size)


def draw_text(gs, cmap, upem, text: str, x: float, y: float, size: float, tracking: float = 0) -> tuple[list[str], float]:
    paths = []
    cursor = x
    for i, ch in enumerate(text):
        path, width = draw_glyph(gs, cmap, upem, ch, cursor, y, size)
        paths.append(path)
        cursor += width + (tracking if i < len(text) - 1 else 0)
    return paths, cursor - x


def main() -> None:
    cinzel = instance(FONT_ROOT / "Cinzel/Cinzel-VariableFont_wght.ttf", 600)
    cormorant = instance(FONT_ROOT / "Cormorant Garamond/CormorantGaramond-VariableFont_wght.ttf", 600)
    cormorant_bold = instance(FONT_ROOT / "Cormorant Garamond/CormorantGaramond-VariableFont_wght.ttf", 700)
    cormorant_sc = TTFont(str(FONT_ROOT / "Cormorant SC/CormorantSC-Medium.ttf"))
    playfair = instance(FONT_ROOT / "Playfair Display/PlayfairDisplay-VariableFont_wght.ttf", 500)

    cinzel_gs, cinzel_cmap, cinzel_upem = font_face(cinzel)
    cor_gs, cor_cmap, cor_upem = font_face(cormorant)
    corb_gs, corb_cmap, corb_upem = font_face(cormorant_bold)
    sc_gs, sc_cmap, sc_upem = font_face(cormorant_sc)
    pf_gs, pf_cmap, pf_upem = font_face(playfair)

    # Monogram, centered at (150, 150). Option A placed the S baseline at +62 and T at +40.
    s_path, _ = draw_glyph_centered(cor_gs, cor_cmap, cor_upem, "S", 150, 150 + 62, 190)
    t_path, _ = draw_glyph_centered(corb_gs, corb_cmap, corb_upem, "T", 150, 150 + 40, 104)

    # Wordmark: STONE  &  TIMBER, starting at x=300, baseline y=145, size 58, tracking 9.
    # Place the Playfair ampersand (option B's shape) between the words, in option A's bronze.
    stone_paths, stone_w = draw_text(cinzel_gs, cinzel_cmap, cinzel_upem, "STONE", 300, 145, 58, 9)
    amp_size = 56
    # Playfair italic-like flow at roughly the wordmark size; sit it on the same baseline.
    gap = 16
    amp_x = 300 + stone_w + gap
    amp_path, amp_w = draw_glyph(pf_gs, pf_cmap, pf_upem, "&", amp_x, 145, amp_size)
    timber_x = amp_x + amp_w + gap
    timber_paths, timber_w = draw_text(cinzel_gs, cinzel_cmap, cinzel_upem, "TIMBER", timber_x, 145, 58, 9)
    word_end = timber_x + timber_w

    sub_paths, sub_w = draw_text(sc_gs, sc_cmap, sc_upem, "MASONRY & ARCHITECTURAL WOOD", 304, 212, 21, 8)

    def path_el(d: str, fill: str, extra: str = "") -> str:
        return f'  <path d="{d}" fill="{fill}"{extra}/>'

    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 300" width="960" height="300" role="img" aria-label="Stone &amp; Timber — Masonry &amp; Architectural Wood">',
        '  <defs>',
        '    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">',
        '      <stop offset="0" stop-color="#E6C98A"/>',
        '      <stop offset=".5" stop-color="#C5A059"/>',
        '      <stop offset="1" stop-color="#8F6B33"/>',
        '    </linearGradient>',
        '  </defs>',
        f'  <rect width="960" height="300" fill="{BG}"/>',
        '  <circle cx="150" cy="150" r="108" fill="none" stroke="url(#g)" stroke-width="1.5"/>',
        '  <circle cx="150" cy="150" r="100" fill="none" stroke="url(#g)" stroke-width="0.6" opacity=".7"/>',
        path_el(s_path, "url(#g)"),
        # T sits inside the S, with a dark halo so the monogram stays readable.
        path_el(t_path, "url(#g)", ' stroke="#0B0B0C" stroke-width="7" paint-order="stroke"'),
    ]
    for d in stone_paths + timber_paths:
        parts.append(path_el(d, "url(#g)"))
    parts.append(path_el(amp_path, AMP_FILL))
    parts.append(f'  <line x1="304" y1="172" x2="{max(900, word_end)}" y2="172" stroke="url(#g)" stroke-width="1"/>')
    for d in sub_paths:
        parts.append(path_el(d, SUB_FILL))
    parts.append("</svg>\n")
    OUT_SVG.parent.mkdir(parents=True, exist_ok=True)
    OUT_SVG.write_text("\n".join(parts), encoding="utf-8")
    print(f"wrote {OUT_SVG} wordmark ends at {word_end:.1f}")

    # Monogram-only square, with a little margin around the rings.
    mark_parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300" role="img" aria-label="Stone &amp; Timber">',
        '  <defs>',
        '    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">',
        '      <stop offset="0" stop-color="#E6C98A"/>',
        '      <stop offset=".5" stop-color="#C5A059"/>',
        '      <stop offset="1" stop-color="#8F6B33"/>',
        '    </linearGradient>',
        '  </defs>',
        f'  <rect width="300" height="300" fill="{BG}"/>',
        '  <g transform="translate(0 0)">',
    ]
    # Re-draw monogram centered in 300x300 (center 150,150) — already at those coords.
    mark_parts += [
        '  <circle cx="150" cy="150" r="108" fill="none" stroke="url(#g)" stroke-width="1.5"/>',
        '  <circle cx="150" cy="150" r="100" fill="none" stroke="url(#g)" stroke-width="0.6" opacity=".7"/>',
        path_el(s_path, "url(#g)"),
        path_el(t_path, "url(#g)", ' stroke="#0B0B0C" stroke-width="7" paint-order="stroke"'),
        '  </g>',
        "</svg>\n",
    ]
    mark_svg = PUBLIC / "logo-mark.svg"
    mark_svg.write_text("\n".join(mark_parts), encoding="utf-8")
    print(f"wrote {mark_svg}")

    # A slightly bolder monogram for tiny favicons so the rings still read.
    bold_mark = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300">',
        '  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E6C98A"/><stop offset=".5" stop-color="#C5A059"/><stop offset="1" stop-color="#8F6B33"/></linearGradient></defs>',
        f'  <rect width="300" height="300" fill="{BG}"/>',
        '  <circle cx="150" cy="150" r="112" fill="none" stroke="url(#g)" stroke-width="8"/>',
        '  <circle cx="150" cy="150" r="98" fill="none" stroke="url(#g)" stroke-width="3"/>',
        path_el(s_path, "url(#g)"),
        path_el(t_path, "url(#g)", ' stroke="#0B0B0C" stroke-width="7" paint-order="stroke"'),
        "</svg>\n",
    ]
    bold_svg_path = Path("/tmp/logo-mark-bold-small.svg")
    bold_svg_path.write_text("\n".join(bold_mark), encoding="utf-8")

    def raster(svg_path: Path, width: int, height: int, dest: Path | None = None) -> Image.Image:
        import re
        svg = svg_path.read_text(encoding="utf-8")
        svg = re.sub(r'\swidth="[^"]+"', f' width="{width}"', svg, count=1)
        svg = re.sub(r'\sheight="[^"]+"', f' height="{height}"', svg, count=1)
        html = (
            "<!doctype html><html><head><style>"
            f"html,body{{margin:0;padding:0;background:{BG};width:{width}px;height:{height}px;overflow:hidden;}}"
            "svg{display:block;}"
            "</style></head><body>"
            f"{svg}"
            "</body></html>"
        )
        html_path = Path(tempfile.mkstemp(suffix=".html")[1])
        html_path.write_text(html, encoding="utf-8")
        out = Path(tempfile.mkstemp(suffix=".png")[1])
        subprocess.run(
            [
                "google-chrome-stable",
                "--headless=new",
                "--disable-gpu",
                "--hide-scrollbars",
                "--no-sandbox",
                "--force-device-scale-factor=1",
                f"--window-size={width},{height}",
                f"--screenshot={out}",
                f"file://{html_path}",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        img = Image.open(out).convert("RGBA")
        if img.size != (width, height):
            img = img.resize((width, height), Image.Resampling.LANCZOS)
        if dest:
            img.save(dest)
            print(f"wrote {dest} {img.size}")
        out.unlink(missing_ok=True)
        html_path.unlink(missing_ok=True)
        return img

    # High-res lockup and monogram.
    lockup_hi = raster(OUT_SVG, 1920, 600)
    lockup_hi.save(PUBLIC / "logo-lockup.png")
    print(f"wrote {PUBLIC / 'logo-lockup.png'}")

    mark_hi = raster(mark_svg, 1024, 1024)
    # logo-mark-bold.png is used in the header and loading screen (about 64–80 CSS px).
    mark_512 = mark_hi.resize((512, 512), Image.Resampling.LANCZOS)
    mark_512.save(PUBLIC / "logo-mark-bold.png")
    mark_hi.resize((256, 256), Image.Resampling.LANCZOS).save(PUBLIC / "logo-mark.png")
    print("wrote logo-mark-bold.png and logo-mark.png")

    def favicon(size: int, src: Image.Image, dest: Path) -> None:
        src.resize((size, size), Image.Resampling.LANCZOS).save(dest)
        print(f"wrote {dest}")

    tiny_src = raster(bold_svg_path, 1024, 1024)
    favicon(16, tiny_src, PUBLIC / "favicon-16.png")
    favicon(32, tiny_src, PUBLIC / "favicon-32.png")
    favicon(48, tiny_src, PUBLIC / "favicon.png")
    favicon(180, mark_hi, PUBLIC / "apple-touch-icon.png")
    favicon(192, mark_hi, PUBLIC / "icon-192.png")
    favicon(512, mark_hi, PUBLIC / "icon-512.png")

    ico_sizes = [(16, 16), (32, 32), (48, 48)]
    ico_images = [tiny_src.resize(s, Image.Resampling.LANCZOS) for s in ico_sizes]
    ico_images[0].save(PUBLIC / "favicon.ico", format="ICO", sizes=ico_sizes, append_images=ico_images[1:])
    print("wrote favicon.ico")

    # Preview: lockup on the dark field, plus favicon sizes.
    canvas_w, canvas_h = 1400, 900
    canvas = Image.new("RGB", (canvas_w, canvas_h), (18, 18, 20))
    draw = ImageDraw.Draw(canvas)
    try:
        title_font = ImageFont.truetype("/usr/share/fonts/truetype/sand-box/google/Inter/Inter-VariableFont_opsz,wght.ttf", 22)
        label_font = ImageFont.truetype("/usr/share/fonts/truetype/sand-box/google/Inter/Inter-VariableFont_opsz,wght.ttf", 16)
    except Exception:
        title_font = ImageFont.load_default()
        label_font = title_font

    draw.text((48, 36), "Final logo  —  option A colours, option B ampersand", fill=(191, 168, 119), font=title_font)

    # Lockup panel
    panel = Image.new("RGB", (1280, 400), (11, 11, 12))
    lockup_fit = lockup_hi.resize((1280, 400), Image.Resampling.LANCZOS)
    panel.paste(lockup_fit, (0, 0))
    canvas.paste(panel, (60, 90))
    draw.text((60, 510), "Wordmark on the bronze-on-black field", fill=(160, 165, 177), font=label_font)

    # Favicon row
    draw.text((60, 560), "Favicon sizes (monogram)", fill=(160, 165, 177), font=label_font)
    x = 60
    for label, src, box in [
        ("16 px", tiny_src, 16),
        ("32 px", tiny_src, 32),
        ("48 px", tiny_src, 48),
        ("180 px apple-touch", mark_hi, 180),
    ]:
        tile = 220
        cell = Image.new("RGB", (tile, 220), (11, 11, 12))
        icon = src.resize((box, box), Image.Resampling.LANCZOS)
        # For 16/32, also show a nearest-neighbor blow-up so the small mark is visible.
        if box <= 48:
            zoom = icon.resize((box * 4, box * 4), Image.Resampling.NEAREST)
            cell.paste(zoom, ((tile - zoom.size[0]) // 2, 20))
        else:
            cell.paste(icon, ((tile - box) // 2, 20))
        canvas.paste(cell, (x, 600))
        draw.text((x, 830), label, fill=(191, 168, 119), font=label_font)
        x += tile + 24

    canvas.save(PREVIEW, "PNG")
    print(f"wrote {PREVIEW}")


if __name__ == "__main__":
    main()
