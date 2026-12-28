"""Extract the three transparent line-art controllers from the reference sheet.

The user supplied a controller line-art style sheet, so the prototype uses
those drawings instead of the earlier product photos. This script removes the
dark navy background via luminance-to-alpha, trims each controller, and places
all three on one shared 1280×860 transparent canvas.

Usage: python tools/prepare_controllers.py
Optional: python tools/prepare_controllers.py --grid   (measurement previews)
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont


ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets" / "sources" / "controller-lineart-reference.jpg"
TARGET = ROOT / "assets" / "controllers"
RAW = ROOT / "assets" / "raw"
CANVAS = (1280, 860)
MAX_CONTROLLER = (1180, 760)

CROPS = {
    "playstation": (130, 112, 460, 316),
    "xbox": (550, 116, 855, 316),
    "switch": (975, 118, 1255, 316),
}


def extract_linework(box: tuple[int, int, int, int]) -> Image.Image:
    crop = Image.open(SOURCE).convert("RGB").crop(box)
    pixels = np.asarray(crop).astype(np.float32)
    luma = 0.2126 * pixels[:, :, 0] + 0.7152 * pixels[:, :, 1] + 0.0722 * pixels[:, :, 2]
    # The reference background has luminance around 7–20. Keep only the light
    # linework, then upscale 2× and add a mild unsharp mask for crisp edges.
    alpha = np.clip((luma - 42.0) / 150.0, 0, 1) ** 0.9
    alpha_img = Image.fromarray(np.uint8(alpha * 255)).resize(
        (crop.width * 2, crop.height * 2), Image.Resampling.LANCZOS
    )
    alpha_img = alpha_img.filter(ImageFilter.UnsharpMask(radius=1.2, percent=110, threshold=2))
    rgba = Image.new("RGBA", alpha_img.size, (230, 237, 250, 0))
    rgba.putalpha(alpha_img)
    bbox = rgba.getchannel("A").point(lambda value: 255 if value > 24 else 0).getbbox()
    return rgba.crop(bbox) if bbox else rgba


def place_on_canvas(art: Image.Image) -> tuple[Image.Image, dict]:
    scale = min(MAX_CONTROLLER[0] / art.width, MAX_CONTROLLER[1] / art.height)
    size = (round(art.width * scale), round(art.height * scale))
    resized = art.resize(size, Image.Resampling.LANCZOS)
    result = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
    x = (CANVAS[0] - size[0]) // 2
    y = (CANVAS[1] - size[1]) // 2
    result.alpha_composite(resized, (x, y))
    return result, {"x": x, "y": y, "w": size[0], "h": size[1], "scale": scale}


def add_measurement_grid(image: Image.Image) -> Image.Image:
    background = Image.new("RGBA", CANVAS, (11, 12, 16, 255))
    draw = ImageDraw.Draw(background)
    for y in range(0, CANVAS[1], 40):
        for x in range(0, CANVAS[0], 40):
            if ((x // 40) + (y // 40)) % 2 == 0:
                draw.rectangle((x, y, x + 39, y + 39), fill=(15, 17, 22, 255))
    background.alpha_composite(image)
    draw = ImageDraw.Draw(background)
    font = None
    for candidate in ("C:/Windows/Fonts/bahnschrift.ttf", "C:/Windows/Fonts/segoeui.ttf"):
        try:
            font = ImageFont.truetype(candidate, 17)
            break
        except OSError:
            pass
    for x in range(0, CANVAS[0], 100):
        draw.line((x, 0, x, CANVAS[1]), fill=(255, 190, 96, 90), width=1)
        draw.text((x + 5, 6), str(x), fill=(255, 220, 156, 235), font=font)
    for y in range(0, CANVAS[1], 100):
        draw.line((0, y, CANVAS[0], y), fill=(105, 196, 255, 90), width=1)
        draw.text((6, y + 4), str(y), fill=(164, 222, 255, 235), font=font)
    return background.convert("RGB")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--grid", action="store_true")
    args = parser.parse_args()
    TARGET.mkdir(parents=True, exist_ok=True)
    if args.grid:
        RAW.mkdir(parents=True, exist_ok=True)
    for device, box in CROPS.items():
        art = extract_linework(box)
        final, metrics = place_on_canvas(art)
        output = TARGET / f"{device}.png"
        final.save(output, optimize=True)
        print(
            f"{device}: extracted={art.size} placed={metrics['w']}x{metrics['h']} "
            f"at ({metrics['x']},{metrics['y']}) -> {output.name}"
        )
        if args.grid:
            add_measurement_grid(final).save(RAW / f"grid-{device}.png")


if __name__ == "__main__":
    main()
