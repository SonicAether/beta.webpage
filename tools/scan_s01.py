"""Ground for S-01 and S-02: the coast at Tramore (GSI Ireland), rebuilt from the first, complete reading of the
scan (commit f3d7171, assets/terrain/s-09.png), which still holds the surf, the strand and the flats that later
versions had cut away. Run from the site's root:
    git show f3d7171:assets/terrain/s-09.png > /tmp/tramore.png
    git show 8b41526:assets/terrain/s-01.png > /tmp/before.png
    python3 tools/scan_s01.py /tmp/tramore.png /tmp/before.png
The coastline is a minimum cut on the scan itself: along the foot of the cliffs, around rocks and stacks. Two
stretches have no edge in the scan and are led by hand: the waterline on the strand (it moves with the tide) and
the shore of the bay behind the dunes, along its dykes. The scan's cut edges are not hidden: its points thin out there."""
# the coastline of the version before (its water: R = 0) is only the place where the cut starts looking.
import sys, math
import numpy as np, maxflow
from PIL import Image, ImageDraw
from scipy import ndimage as nd
Z = 1.5                                   # finer than the picture the scan was read at
PL, PR, PT, PB = 150, 150, 40, 230        # sea around it
v0 = np.asarray(Image.open(sys.argv[1]).convert("RGB"))[..., 0].astype(np.float32)
h0, w0 = v0.shape; w, h = round(w0 * Z), round(h0 * Z)
up = lambda a, m=Image.BICUBIC: np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), m))
void0, sea0 = v0 == 3, v0 == 0
seen = ~void0 & ~sea0
seen = nd.binary_opening(seen, iterations=3)                               # without the burrs along its outline
iy, ix = nd.distance_transform_edt(~seen, return_distances=False, return_indices=True)
V = up(v0[iy, ix]).clip(4, 254)
SEEN = up(seen) > 0.5; SEA0 = up(sea0) > 0.5
poly = lambda pts: np.asarray((lambda im: (ImageDraw.Draw(im).polygon([(x * Z, y * Z) for x, y in pts], fill=1), im)[1])(Image.new("L", (w, h), 0))) > 0

# the bay behind the dunes, along its dykes, the causeway and the dunes
c = w0 / 1800
bay = poly([(x * c, y * c) for x, y in [(1016, 480), (1100, 472), (1172, 474), (1230, 486), (1282, 500), (1318, 528), (1346, 556), (1352, 574), (1398, 598), (1476, 524),
  (1482, 540), (1462, 575), (1446, 610), (1450, 634), (1436, 664), (1428, 690), (1396, 724), (1370, 752), (1352, 744), (1330, 728), (1300, 724), (1276, 712), (1216, 708), (1166, 712), (1108, 714), (1082, 662), (1056, 600), (1034, 535)]])
# the strand: from the sea wall and the dunes down to the water, and the spit with its ridges
strand = poly([(414, 362), (417, 372), (432, 374), (450, 374), (480, 377), (505, 384), (542, 397), (568, 406), (600, 420), (622, 430), (660, 446), (690, 455), (716, 459),
  (734, 458), (750, 447), (765, 429), (765, 418), (758, 414), (744, 408), (722, 404), (709, 395), (669, 398), (642, 403), (619, 404), (560, 380), (500, 362), (450, 358)])

flat = float(np.median(V[nd.binary_erosion(bay, iterations=12)]))          # the grey of level ground
dev = np.abs(nd.gaussian_filter(V, 0.8) - flat)
soft = np.abs(nd.gaussian_filter(V, 5) - flat); rough = np.sqrt(nd.gaussian_filter((V - nd.gaussian_filter(V, 3)) ** 2, 3))
old = np.asarray(Image.open(sys.argv[2]).convert("RGB"))[..., 0]
wet_old = up(nd.binary_opening(old == 0, iterations=2)) > 0.5
wet = wet_old | SEA0
lagoon_old = nd.binary_dilation(poly([(440, 250), (820, 250), (820, 390), (780, 424), (700, 410), (600, 410), (560, 396), (500, 372), (440, 360)]))
wet = ((wet & ~lagoon_old) | bay) & ~strand
ev = 0.055 * (dev - 24) + 0.05 * (soft - 11) + 0.05 * (rough - 13)         # > 0 speaks for land, < 0 for water
ev = np.clip(ev, -1.2, 3)
near = 13                                                                  # how far the line may move from the old one, in pixels
sure_w = nd.binary_erosion(wet, iterations=near); sure_l = nd.binary_erosion(~wet, iterations=near - 3)
hand = nd.binary_dilation(strand, iterations=2) & (nd.gaussian_filter(V, 2) > 95)
sure_l |= nd.binary_erosion(strand, iterations=2); sure_w |= nd.binary_erosion(bay, iterations=5) | SEA0
sure_w &= ~strand
gx, gy = np.abs(np.diff(V, axis=1, append=V[:, -1:])), np.abs(np.diff(V, axis=0, append=V[-1:]))
g = maxflow.Graph[float](); ids = g.add_grid_nodes((h, w))
g.add_grid_edges(ids, 0.35 + 2.2 * np.exp(-gx / 16), structure=np.array([[0, 0, 0], [0, 0, 1], [0, 0, 0]]), symmetric=True)
g.add_grid_edges(ids, 0.35 + 2.2 * np.exp(-gy / 16), structure=np.array([[0, 0, 0], [0, 0, 0], [0, 1, 0]]), symmetric=True)
g.add_grid_tedges(ids, np.where(sure_l, 1e4, np.maximum(ev, 0)), np.where(sure_w & ~sure_l, 1e4, np.maximum(-ev, 0)))
g.maxflow(); land = ~g.get_grid_segments(ids)
# rocks and stacks off the cliffs: strong light and shadow in the surf
rock = (np.abs(V - flat) > 46) & SEEN & ~bay & ~strand & nd.binary_dilation(land, iterations=26)
lab, n = nd.label(nd.binary_dilation(rock)); sz = nd.sum(rock, lab, range(1, n + 1)); rock &= np.isin(lab, 1 + np.flatnonzero(sz > 7))
land |= rock
lab, n = nd.label(~land); sz = nd.sum(~land, lab, range(1, n + 1)); land |= np.isin(lab, 1 + np.flatnonzero(sz < 160))      # no puddles
land &= SEEN; sea = ~land & (SEA0 | SEEN)

# ── heights: from the light, as before, with cliffs that rise at the water's edge and a strand that slopes into it
S = nd.gaussian_filter((V - flat) / 255 / 0.95 / 0.707, 0.7); S[~land] = 0
mpp = 6400 / w; a = math.radians(315); lx, ly = math.sin(a), -math.cos(a)
P = np.pad(S, ((0, h), (0, w)), mode="reflect"); u = np.fft.fftfreq(2 * w)[None]; q = np.fft.fftfreq(2 * h)[:, None]
den = u ** 2 + q ** 2; den[0, 0] = 1
raw = np.real(np.fft.ifft2(-1j * (lx * u + ly * q) * np.fft.fft2(P) / (2 * np.pi * den)))[:h, :w] * mpp
fine = raw - nd.gaussian_filter(raw, 600 / mpp)
d, (jy, jx) = nd.distance_transform_edt(~sea, return_indices=True)          # to the water, in pixels
band = (nd.gaussian_filter(V, 1.2) < 78) & land
steep = nd.gaussian_filter(nd.maximum_filter(band.astype(np.float32), 15) * (d < 40), 6)[jy, jx]      # does the shore below stand dark, as a cliff?
steep = np.clip(nd.gaussian_filter(steep, 5) * 1.6 - 0.15, 0, 1)
low = nd.gaussian_filter((strand | (nd.binary_dilation(bay, iterations=14) & ~bay)).astype(np.float32), 6)
ss = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
H = 1.2 * ss(d / 14) + 24 * steep * ss(d / 8) + 20 * (1 - np.exp(-np.maximum(d - 6, 0) * mpp / 1200)) + fine * ss(d / 16) * (1 - 0.6 * low)
H = np.where(land, np.maximum(H, 0.4), 0)

# ── the sheet: sea all round, and edges that dissolve
W, Hh = w + PL + PR, h + PT + PB
def lay(A, fill): B = np.full((Hh, W), fill, A.dtype); B[PT:PT + h, PL:PL + w] = A; return B
L, F, Vv = lay(land, False), lay(H.astype(np.float32), 0), lay(V, 130.0)
void = ~lay(SEEN | SEA0, False)
yy, xx = np.mgrid[:Hh, :W]
# outside the picture the sea goes on, but only off the south coast; inland there is nothing
shore = np.full(W, Hh); LL = lay(land | (~SEEN & ~SEA0), False)
for x in range(W):
    k = np.flatnonzero(L[:, x]); shore[x] = k[-1] if len(k) else -1
first, last = np.flatnonzero(shore >= 0)[[0, -1]]
shore[:first] = shore[first]; shore[last:] = shore[last]
void &= ~(yy > shore[None, :] + 1)
Sx = ~L & ~void
rng = np.random.default_rng(3)
def noise(s): n = nd.gaussian_filter(rng.standard_normal((Hh, W)), s); return (n - n.min()) / (n.max() - n.min())
wob = noise(40)
dv = nd.distance_transform_edt(~void)
keepL = ss(dv / (14 + 95 * wob))
fx = np.minimum(xx, W - 1 - xx); keepL *= ss((fx - PL * 0.96) / (40 + 60 * wob) + 0.25)
off = nd.distance_transform_edt(~L)
keepS = np.exp(-(off / (330 + 160 * noise(60))) ** 2) * ss(np.minimum(fx, Hh - 1 - yy) / 120) * ss(dv / 40 + 0.1)
gone = rng.random((Hh, W)) > np.where(L, keepL, np.maximum(keepS, 0.0))
Sd = (Vv - flat) / 250
shade = np.clip(0.52 + Sd, 0.03, 1)
top = float(np.percentile(F[L], 99.95)); h12 = np.clip(np.round(F / top * 4095), 1, 4095).astype(np.uint32)
R = (np.clip(np.round(shade * 125), 2, 127) * 2).astype(np.uint8); R[~L] = 0; R[void | gone] = 3
Image.fromarray(np.dstack([R, (h12 >> 4).astype(np.uint8), ((h12 & 15) << 4).astype(np.uint8)]), "RGB").save("assets/terrain/s-01.png", optimize=True)
m = lambda u, v: (round((u * w + PL) / W, 4), round((v * h + PT) / Hh, 4))
print(W, Hh, "km", round(6.4 * W / w, 2), "top m", round(top, 1), "spots", m(.724, .905), m(.3128, .7911), "way", [m(*p) for p in [(.99, .79), (.80, .55), (.66, .36), (.42, .36), (.33, .62), (.04, .84)]])
