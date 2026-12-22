"""Turns pictures of the avatar into the character frames the terminal shows (ascii/girl.json).

Usage: python tools/ascii_girl.py <folder with <pose>_<nn>.png, transparent background>
Needs pillow and numpy, and Consolas for judging the shape of each character.
"""
import glob
import json
import os
import string
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

COLUMNS, ROWS, W, H = 46, 26, 8, 16
GLYPHS = " .,'`-_:;~^\"!/\\|()<>+=*?7i1c6xoe%&#8@"
INDEX = string.ascii_letters + string.digits + "+/"  # one letter per palette color
POSES = ("idle", "thinking", "working", "speaking", "happy", "sad", "sleep")


def shapes():
    font = ImageFont.truetype("consola.ttf", 14)
    out = []
    for glyph in GLYPHS:
        cell = Image.new("L", (W, H))
        ImageDraw.Draw(cell).text((0, 0), glyph, 255, font=font)
        out.append(np.asarray(cell, float) / 255)
    return np.array(out).reshape(len(GLYPHS), -1)


def blur(cells):
    """Compares by rough shape: 4x4 areas of each cell."""
    return cells.reshape(-1, H, W).reshape(-1, 4, H // 4, 4, W // 4).mean((2, 4)).reshape(len(cells), -1)


def load(path):
    image = Image.open(path).convert("RGBA")
    width, height = image.size
    keep = height * COLUMNS * W / (ROWS * H)
    side = max(0, (width - keep) / 2)
    image = image.resize((COLUMNS * W, ROWS * H), Image.LANCZOS, (side, 0, width - side, height))
    pixels = np.asarray(image, float) / 255
    return pixels.reshape(ROWS, H, COLUMNS, W, 4).transpose(0, 2, 1, 3, 4).reshape(ROWS * COLUMNS, H * W, 4)


def convert(cells, forms):
    rgb, alpha = cells[..., :3], cells[..., 3]
    light = rgb @ [0.3, 0.55, 0.15]
    # Drawn like ink on paper: dark parts and lines get dense characters, skin only light ones.
    ink = alpha * (0.08 + 0.42 * (1 - light) ** 1.5)
    pick = ((blur(ink)[:, None] - blur(forms)[None]) ** 2).sum(2).argmin(1)
    cover = alpha.sum(1)
    pick[cover < H * W * 0.12] = 0
    color = (rgb * alpha[..., None]).sum(1) / np.maximum(cover, 1e-6)[:, None]
    peak = color.max(1, keepdims=True)
    color = color * np.minimum(1.35, 1 / np.maximum(peak, 1e-6))
    # Her hair and shirt are nearly black: give them their own colors and textures instead.
    peak = peak[:, 0]
    solid = (peak < 0.24) & (pick != 0)
    hair = solid & (peak < 0.045)
    color[hair] = [0.50, 0.42, 0.72]
    color[solid & ~hair] = [0.27, 0.29, 0.50]
    spot = np.arange(len(pick)) * 2654435761 % 2**32 >> 16  # the same character stays in the same place
    full = np.array([GLYPHS[i] in "@&#8%" for i in pick])
    for part, texture in ((hair, "%6?%/68%"), (solid & ~hair, "/_/;/_/:")):
        marks = np.array([GLYPHS.index(g) for g in texture])
        where = part & full
        pick[where] = marks[spot[where] % len(marks)]
    r, g, b = color.T
    color[(r > 1.5 * g) & (r > 1.15 * b) & ~solid] = [0.86, 0.13, 0.2]  # her eyes
    return pick, color


def main(folder):
    forms, frames, colors = shapes(), {}, []
    for pose in POSES:
        frames[pose] = [convert(load(p), forms) for p in sorted(glob.glob(os.path.join(folder, pose + "_*.png")))]
        colors += [c for _, c in frames[pose]]
    strip = Image.fromarray((np.concatenate(colors) * 255).astype("uint8")[None])
    table = strip.quantize(len(INDEX), Image.MEDIANCUT)
    palette = np.array(table.getpalette()[: len(INDEX) * 3]).reshape(-1, 3)
    out = {"columns": COLUMNS, "rows": ROWS, "palette": ["%02x%02x%02x" % tuple(c) for c in palette], "poses": {}}
    for pose, made in frames.items():
        out["poses"][pose] = []
        for pick, color in made:
            near = ((color[:, None] * 255 - palette[None]) ** 2).sum(2).argmin(1)
            out["poses"][pose].append(["".join(GLYPHS[i] for i in pick), "".join(INDEX[i] for i in near)])
    path = os.path.join(os.path.dirname(__file__), "..", "ascii", "girl.json")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, separators=(",", ":"))
    print(os.path.getsize(path) // 1024, "KB", {k: len(v) for k, v in out["poses"].items()})


main(sys.argv[1])
