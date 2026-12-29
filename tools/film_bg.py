"""Brighter background relief for Sound For Film, made from one of the dark scans.

Usage: python3 tools/film_bg.py            -> assets/scans/film.jpg
       python3 tools/film_bg.py mid OUT    -> a darker version for light lettering
"""
import sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets/scans/174b0097.jpg"
TONES = {"pale": (150, 246, .75), "mid": (52, 208, .9)}   # darkest, brightest grey, gamma

tone = sys.argv[1] if len(sys.argv) > 1 else "pale"
out = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "assets/scans/film.jpg"
lo, hi, gamma = TONES[tone]

a = np.asarray(Image.open(SRC).convert("L")).astype("f4")
a = a[: a.shape[0] - 34, : a.shape[1] - 40]               # the viewer's button in the corner
p0, p1 = np.percentile(a, [.5, 99.5])
t = cv2.resize((a - p0) / (p1 - p0), None, fx=1.3, fy=1.3, interpolation=cv2.INTER_CUBIC).clip(0, 1)
v = lo + (hi - lo) * t ** gamma
v += np.random.default_rng(3).normal(0, 1.2, v.shape)     # fine grain against banding
rgb = np.stack([v * .985, v, v * 1.012], -1).clip(0, 255).astype("u1")
Image.fromarray(rgb).save(out, quality=80, optimize=True, progressive=True)
print(out, rgb.shape, out.stat().st_size // 1024, "KB")
