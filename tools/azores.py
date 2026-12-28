"""The Azores for the album view: the central and eastern islands in the overview's projection, three times as fine.
Heights: Jonathan de Ferranti's 3-arc-second model (viewfinderpanoramas.org) as packaged in
github.com/jaanga/terrain-de3-32-63 (zoom-7 tiles, 20 m steps, smoothed here). Argument: folder of that repository.
Output as the other terrains: R = shade (0 sea), G + high nibble of B = 12-bit height; the region in tile coordinates is printed."""
import math, sys
import numpy as np
from PIL import Image
from scipy import ndimage
SRC, HMAX, GAMMA, N = sys.argv[1], 2500, 0.72, 128
tx = lambda lon: (lon + 180) / 360 * N
ty = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N
S = 3043                                                   # every tile resampled to the size of row 49
tile = lambda x, y: np.asarray(Image.fromarray(np.asarray(Image.open(f"{SRC}/{x}/{y}.png"))).resize((S, S), Image.NEAREST))
A = np.vstack([np.hstack([tile(x, y) for x in (53, 54, 55)]) for y in (48, 49, 50)]).astype(np.float32) * 20
x0, x1, y0, y1 = tx(-28.95), tx(-24.95), ty(39.2), ty(36.85)
i0, i1, j0, j1 = [round(v * S) for v in (x0 - 53, x1 - 53, y0 - 48, y1 - 48)]
A = A[j0:j1, i0:i1]
land = A > 60                                               # 3 is the sea, 0 where the model has no tile
lab, n = ndimage.label(land); size = ndimage.sum(land, lab, range(n + 1))
land = size[lab] > 60                                      # no single stray cells in the sea
H = ndimage.gaussian_filter(np.where(land, A - 60, 0), 2.0) * land
f = 2                                                      # two source cells per point (about 160 m)
h, w = (H.shape[0] // f) * f, (H.shape[1] // f) * f
H = H[:h, :w].reshape(h // f, f, w // f, f).mean((1, 3)); L = land[:h, :w].reshape(h // f, f, w // f, f).mean((1, 3)) >= 0.5
cell = 360 / N / S * f * 111320 * math.cos(math.radians(38.2))
gy, gx = np.gradient(H, cell); k = 2.6                     # light from the north-west, slopes steepened as on the overview
nz = 1 / np.sqrt((gx * k) ** 2 + (gy * k) ** 2 + 1)
lam = ((gx * k) * 0.5 + (gy * k) * 0.5 + 0.7071) * nz      # flat ground 0.71
R = np.clip(10 + 230 * np.clip((lam - 0.12) / 1.05, 0, 1) ** 1.15, 10, 240)
e = np.clip(H / HMAX, 0, 1) ** GAMMA * 4095
out = np.zeros(H.shape + (3,), np.uint8); e = e.round().astype(int)
out[..., 0] = np.where(L, R, 0); out[..., 1] = np.where(L, e >> 4, 0); out[..., 2] = np.where(L, (e & 15) << 4 | 8, 0)
Image.fromarray(out).save("assets/terrain/azores.png", optimize=True)
print(out.shape, int(L.sum()), "points", {"x0": 53 + i0 / S, "x1": 53 + (i0 + w) / S, "y0": 48 + j0 / S, "y1": 48 + (j0 + h) / S}, H.max(), np.percentile(R[L], [2, 10, 50, 90, 98]))
