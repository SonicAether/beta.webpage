"""The ground around the overview.

The overview (assets/terrain/europe.png) covers north-west Europe. So that it does not end in an edge,
the world around it is laid out in a coarser resolution, in the same projection (Web Mercator), and
assets/shrines.js bends both onto a globe. Drawn like the LIDAR scans: light and shadow only.

Writes to assets/terrain/:
  globe.webp, globe-s.webp   the ground of the coarse world: land lit from the north-west, the sea almost black
  globe-h.png                its shade and heights for the coarse points, packed like europe.png
  globe-sea.png              only its coasts (0 = sea), for the water on phones
  europe-base.webp, -s.webp  the ground beneath the overview's own points

Data: Terrain Tiles on AWS (Mapzen, terrarium).
Needs numpy, scipy, pillow.  Run: python tools/globe.py <folder for the downloaded tiles>
"""
import concurrent.futures as cf, os, sys, urllib.request
import numpy as np
from PIL import Image
from scipy import ndimage as nd

CACHE = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "terrain") + "/"
# zoom-5 tiles of the coarse world; must match GLOBE in assets/shrines.js
X0, X1, Y0, Y1 = 8, 25, 1, 18
# the overview, in zoom-7 tiles; must match EU in assets/shrines.js
EU = (59.91111111111111, 71.28888888888889, 32.011827186209985, 43.520931152007336)
HMAX, GAMMA = 2500, 0.72
H_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
INK = np.array([0xdf, 0xe6, 0xea]) / 255          # as in assets/shrines.js


def tiles(url, z, x0, x1, y0, y1, tag):
    def get(xy):
        x, y = xy
        p = f"{CACHE}/{tag}_{z}_{x}_{y}"
        if not os.path.exists(p):
            for k in range(4):
                try:
                    rq = urllib.request.Request(url.format(z=z, x=x, y=y), headers={"user-agent": "elevation-script/1.0"})
                    b = urllib.request.urlopen(rq, timeout=20).read(); break
                except Exception:
                    if k == 3: raise
            open(p, "wb").write(b)
        return xy, Image.open(p).convert("RGB")
    im = Image.new("RGB", ((x1 - x0) * 256, (y1 - y0) * 256))
    with cf.ThreadPoolExecutor(12) as ex:
        for (x, y), t in ex.map(get, [(x, y) for x in range(x0, x1) for y in range(y0, y1)]):
            im.paste(t, ((x - x0) * 256, (y - y0) * 256))
    return im


def ground(s):
    """The land in the tone of the scans: the same curve as in the shaders of assets/shrines.js."""
    return INK * (0.10 + 1.05 * np.clip(s, 0, 1) ** 1.35)[..., None] * 0.86


def shade(H, cell, where=None):
    h = np.sign(H) * np.abs(H) ** 0.85
    gy, gx = np.gradient(nd.gaussian_filter(h, 0.6))
    s = (gx + gy) / cell                               # light from the north-west
    k = np.percentile(np.abs(s[H > 5 if where is None else where]), 82) + 1e-6
    return np.clip(0.49 + 0.26 * np.tanh(s / k / 1.2) * 1.5, 0.04, 0.96)


def save(a, name, q, size=None):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype("u1"))
    if size: im = im.resize((size, size), Image.LANCZOS)
    im.save(OUT + name, quality=q, method=6)
    print(name, im.size, os.path.getsize(OUT + name) // 1000, "KB")


# ── the coarse world
t = np.asarray(tiles(H_URL, 5, X0, X1, Y0, Y1, "h")).astype("f4")
H = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
N = 3584
Hs = np.asarray(Image.fromarray(H).resize((N, N), Image.BOX))
# Greenland: the rock under the ice lies below the sea, but no water reaches it
low = nd.label(Hs <= 0.5)[0]; ice = (Hs <= 0.5) & (low != low[N // 2, int(N * 0.30)])
ice &= (np.add.outer(np.arange(N), np.zeros(N)) < N * 0.42) & (np.add.outer(np.zeros(N), np.arange(N)) < N * 0.34)
land = (Hs > 0.5) | ice
Hs = np.where(ice, np.maximum(Hs, 900), Hs)
S = shade(Hs, 1)
D = np.clip(-nd.gaussian_filter(np.minimum(Hs, 0), 1.2), 0, 6000)
stops = [0, 40, 120, 400, 1500, 3200, 6000]
cols = np.array([[19, 26, 30], [15, 21, 25], [12, 17, 21], [10, 14, 17], [8, 11, 14], [7, 10, 13], [7, 10, 13]]) / 255
sea = np.stack([np.interp(D, stops, cols[:, k]) for k in range(3)], -1) * (0.86 + 0.28 * shade(np.minimum(Hs, 0), 1, Hs < -5)[..., None])
m = np.clip(nd.gaussian_filter(land.astype("f4"), 0.5), 0, 1)[..., None]
G = ground(S) * m + sea * (1 - m)
save(G, "globe.webp", 82); save(G, "globe-s.webp", 78, 2304)

# ── its heights: R = shade (0 sea), G + high nibble of B = 12-bit height
n = 1632
Hn = np.asarray(Image.fromarray(H).resize((n, n), Image.BOX))
iced = lambda k: np.asarray(Image.fromarray(ice.astype('u1') * 255).resize((k, k), Image.BILINEAR)) > 100
Hn = np.where(iced(n), np.maximum(Hn, 900), Hn)
Sn, hn = shade(Hn, 1), np.clip(np.clip(Hn, 0, HMAX) / HMAX, 0, 1) ** GAMMA
v = (hn * 4095 + 0.5).astype("u2"); L = Hn > 0.5
P = np.zeros((n, n, 3), "u1")
P[..., 0] = np.where(L, np.clip(Sn * 255, 4, 255), 0)
P[..., 1] = np.where(L, v >> 4, 0); P[..., 2] = np.where(L, (v & 15) << 4, 0)
Image.fromarray(P).save(OUT + "globe-h.png", optimize=True)
q = n // 2
Image.fromarray(np.where((np.asarray(Image.fromarray(H).resize((q, q), Image.BOX)) > 0.5) | iced(q), 255, 0).astype("u1")).convert("P", palette=Image.ADAPTIVE, colors=2).convert("RGB").save(OUT + "globe-sea.png", optimize=True)
print("globe-sea.png", os.path.getsize(OUT + "globe-sea.png") // 1000, "KB")
print("globe-h.png", os.path.getsize(OUT + "globe-h.png") // 1000, "KB, land", round(float(L.mean()), 2))

x0, x1, y0, y1 = EU
# ── the ground beneath the overview's points: the same coasts, lakes and light
e = np.asarray(Image.open(OUT + "europe.png").convert("RGB")); M = 2048
R = e[..., 0].astype("f4") / 255; wet = e[..., 0] < 3
f = lambda a: np.asarray(Image.fromarray(a.astype("f4")).resize((M, M), Image.BOX))
dry = f(~wet); lit = f(np.where(wet, 0, R)) / np.maximum(dry, 1e-3)
gx = [((v / 128 * 32) - o) / (X1 - X0) * N for v, o in ((x0, X0), (y0, Y0), (x1, X0), (y1, Y0))]
under = np.stack([np.asarray(Image.fromarray(sea[..., k].astype("f4")).resize((M, M), Image.BICUBIC, box=gx)) for k in range(3)], -1)
B = ground(lit) * dry[..., None] + under * (1 - dry[..., None])
save(B, "europe-base.webp", 80); save(B, "europe-base-s.webp", 78, 1024)
