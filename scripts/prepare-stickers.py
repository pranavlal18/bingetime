"""Prepare BingeTime chat stickers from generated 2048px PNGs.

For each slug -> source PNG in Downloads:
  1. GrabCut subject segmentation at 1024px (rect init inset 4%),
     keeping only the largest connected component (the die-cut sticker).
     Everything outside the cream border -- grey background AND the
     Gemini sparkle in the bottom-right corner -- is discarded.
  2. Erode mask slightly to avoid grey fringe, trim to bbox + pad,
     pad to square with transparency, resize to 512x512.
  3. Save as fresh WebP (quality 85) into assets/stickers/<slug>.webp.
     Fresh encode: no PNG metadata/C2PA is copied into the output.

Usage:
  python scripts/prepare-stickers.py            # all 14
  python scripts/prepare-stickers.py eda-mone   # just one (test cut)

Requires: pillow, numpy, opencv-python-headless
"""

import os
import sys

import cv2
import numpy as np
from PIL import Image

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_DIR = r"C:\Users\prana\Downloads"
OUT_DIR = os.path.join(REPO_ROOT, "assets", "stickers")

WORK_SIZE = 1024
OUT_SIZE = 512
WEBP_QUALITY = 85
RECT_INSET = 0.04  # fraction of width/height kept as probable foreground

# slug -> source filename in SRC_DIR (18 unique stickers; duplicate
# SHERI ENNA `_clean.png` intentionally excluded)
SOURCES = {
    "eda-mone": "Gemini_Generated_Image_xpek4zxpek4zxpek (4).png",
    "mood-poyi": "Gemini_Generated_Image_xpek4zxpek4zxpek.png",
    "sheri-enna": "Gemini_Generated_Image_xpek4zxpek4zxpek (1).png",
    "aaradukayaanu": "Gemini_Generated_Image_xpek4zxpek4zxpek (3).png",
    "fdfs": "Gemini_Generated_Image_xhfsjsxhfsjsxhfs.png",
    "on-my-list": "Gemini_Generated_Image_4dztj04dztj04dzt.png",
    "emotional-damage": "Gemini_Generated_Image_mdng7hmdng7hmdng.png",
    "peak-fiction": "Gemini_Generated_Image_mdng7hmdng7hmdng (1).png",
    "hear-me-out": "Gemini_Generated_Image_mdng7hmdng7hmdng (2).png",
    "absolute-cinema": "Gemini_Generated_Image_mdng7hmdng7hmdng (3).png",
    "its-so-over": "Gemini_Generated_Image_2ew7qn2ew7qn2ew7.png",
    "certified-mid": "Gemini_Generated_Image_zh1c7dzh1c7dzh1c.png",
    "let-them-cook": "Gemini_Generated_Image_2ew7qn2ew7qn2ew7 (1).png",
    "one-more-ep": "Gemini_Generated_Image_jpr5krjpr5krjpr5.png",
    "pani-paali": "Gemini_Generated_Image_2xr0192xr0192xr0.png",
    "sense-venam": "Gemini_Generated_Image_2xr0192xr0192xr0 (1).png",
    "wait-what": "Gemini_Generated_Image_jpr5krjpr5krjpr5 (1).png",
    "catch-up": "Gemini_Generated_Image_empc1aempc1aempc.png",
}


def cutout_mask(bgr: np.ndarray) -> np.ndarray:
    """Binary foreground mask (255 = sticker) via GrabCut + largest component."""
    h, w = bgr.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    x = int(w * RECT_INSET)
    y = int(h * RECT_INSET)
    rect = (x, y, w - 2 * x, h - 2 * y)
    cv2.grabCut(bgr, mask, rect, bgd_model, fgd_model, 5, cv2.GC_INIT_WITH_RECT)
    fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)

    # Keep only the largest connected component: drops the corner sparkle
    # island and any other detached background specks.
    num, labels, stats, _ = cv2.connectedComponentsWithStats(fg, connectivity=8)
    if num > 1:
        largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        fg = np.where(labels == largest, 255, 0).astype(np.uint8)

    # Slight erode kills grey fringe; small close smooths the die-cut edge.
    kernel3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    fg = cv2.erode(fg, kernel3, iterations=1)
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, kernel3, iterations=1)
    return fg


def prepare_one(slug: str, filename: str) -> str:
    src_path = os.path.join(SRC_DIR, filename)
    if not os.path.exists(src_path):
        raise FileNotFoundError(src_path)

    img = Image.open(src_path).convert("RGB")
    img = img.resize((WORK_SIZE, WORK_SIZE), Image.LANCZOS)
    bgr = cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)

    mask = cutout_mask(bgr)

    rgba = np.dstack([np.array(img), mask])
    out = Image.fromarray(rgba, "RGBA")

    # Trim to mask bbox + pad, then pad to square with transparency.
    ys, xs = np.where(mask > 0)
    if len(xs) == 0:
        raise RuntimeError(f"{slug}: empty mask")
    pad = 16
    x0 = max(0, xs.min() - pad)
    y0 = max(0, ys.min() - pad)
    x1 = min(WORK_SIZE, xs.max() + pad + 1)
    y1 = min(WORK_SIZE, ys.max() + pad + 1)
    cropped = out.crop((x0, y0, x1, y1))

    side = max(cropped.width, cropped.height)
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    square.paste(
        cropped,
        ((side - cropped.width) // 2, (side - cropped.height) // 2),
        cropped,
    )
    final = square.resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, f"{slug}.webp")
    final.save(out_path, "WEBP", quality=WEBP_QUALITY, method=6)

    # Verify: dimensions + fully transparent corners.
    check = Image.open(out_path).convert("RGBA")
    assert check.size == (OUT_SIZE, OUT_SIZE), check.size
    corners = [check.getpixel(p) for p in [(0, 0), (511, 0), (0, 511), (511, 511)]]
    assert all(c[3] == 0 for c in corners), f"{slug}: corners not transparent {corners}"
    size_kb = os.path.getsize(out_path) / 1024
    return f"{slug}: {size_kb:.0f} KB"


def main() -> int:
    only = sys.argv[1:] or None
    items = [(s, f) for s, f in SOURCES.items() if only is None or s in only]
    if only:
        missing = [s for s in only if s not in SOURCES]
        if missing:
            print(f"unknown slug(s): {', '.join(missing)}")
            return 2
    for slug, filename in items:
        print(prepare_one(slug, filename), flush=True)
    print(f"done: {len(items)} sticker(s) -> {OUT_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
