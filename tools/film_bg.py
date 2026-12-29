"""Background of Sound For Film: a coast from one of the laser scans (screenshots of the map viewer), bright and quiet.

The land keeps its relief in pale greys. The viewer leaves the sea an even grey (or light blue where it has no data);
here it gets its own colour, a little lighter along the shore.

Usage: python3 tools/film_bg.py SCREENSHOT OUT [scale x y [open-water shore]]
scale x y: size and place of the scan on the 2560 x 1440 picture; the two colours as rrggbb
"""
import sys
import cv2
import numpy as np
from PIL import Image

W, H = 2560, 1440
hexa = lambda c: np.array([int(c[i:i + 2], 16) for i in (0, 2, 4)], float)
src, out = sys.argv[1:3]
scale, x0, y0 = map(float, sys.argv[3:6]) if len(sys.argv) > 5 else (1, 0, 0)
SEA, SHORE = map(hexa, sys.argv[6:8] if len(sys.argv) > 7 else ("a3b5ae", "c9d5cd"))   # open water, water along the coast

rgb = np.asarray(Image.open(src).convert("RGB")).astype("f4")[:, :-64]             # without the viewer's button
g = rgb.mean(-1)
vals, n = np.unique(g.round().astype(int), return_counts=True)
flat = vals[n.argmax()]
blue = rgb[..., 2] - rgb[..., 0] > 14
dev = cv2.blur((np.abs(g - flat) > 1.5).astype("f4"), (5, 5))
sea = ((dev < .3) | (cv2.dilate(blue.astype("u1"), np.ones((9, 9))) > 0)).astype("u1")
k, lab, st, _ = cv2.connectedComponentsWithStats(sea)
sea = np.isin(lab, [i for i in range(1, k) if st[i, 4] > 9000]).astype("u1")       # lakes and level fields stay land
k, lab, st, _ = cv2.connectedComponentsWithStats(1 - sea)
sea[np.isin(lab, [i for i in range(1, k) if st[i, 4] < 90 or min(st[i, 2], st[i, 3]) < 16 < 400 < max(st[i, 2], st[i, 3])])] = 1   # lines of the viewer
M = np.float32([[scale, 0, x0], [0, scale, y0]])
land = cv2.warpAffine((1 - sea).astype("f4"), M, (W, H), flags=cv2.INTER_CUBIC, borderValue=0).clip(0, 1)
g = cv2.warpAffine(np.where(sea, flat, g), M, (W, H), flags=cv2.INTER_CUBIC, borderValue=float(flat))

lo, hi = np.percentile(g[land > .5], [.5, 99.5])
t = ((g - lo) / (hi - lo)).clip(0, 1)
v = 112 + 136 * t ** .75
relief = np.stack([v * .99, v, v * 1.008], -1)
near = sum(cv2.GaussianBlur(land, (0, 0), s) for s in (14, 45, 110)) / 3
water = SEA + (SHORE - SEA) * (near * 1.9).clip(0, 1)[..., None]
a = cv2.GaussianBlur(land, (0, 0), .8)[..., None]
img = water * (1 - a) + relief * a + np.random.default_rng(3).normal(0, 1.1, (H, W, 1))
Image.fromarray(img.clip(0, 255).astype("u1")).save(out, quality=82, optimize=True, progressive=True)
# where the water is (white), for its movement in assets/film-water.js
cv2.imwrite(out.rsplit(".", 1)[0] + "-mask.png", cv2.resize(255 - (cv2.dilate(land, np.ones((5, 5))) * 255).clip(0, 255).astype("u1"), (1280, 720), interpolation=cv2.INTER_AREA))
