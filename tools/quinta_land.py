"""Build the ground of quinta.html (assets/terrain/quinta.png, quinta-s.png, quinta-rivers.json).
    python3 tools/quinta_land.py            (needs gcc, numpy, opencv; run from the site's root)
The land is invented (tools/quinta_land.c). Its fine grain is real: the small forms of the scans S-08, S-09 and S-10
(Bohuslan, Engerdal, Harjedalen), taken out of their valleys and hills and laid into the low ground.
PNG: R = shade (1 = lake, 0 = sea), G and the high nibble of B = 12-bit height; 0 is LO, 4095 is HI (below)."""
import json, os, subprocess, tempfile
import numpy as np, cv2
N, LO, HI = 1536, -0.36, 1.0
# strings standing in the low ground and the shallows: u, v, waves per map width (stacked fifths, brought back into one octave), strength
STR = [(.590,.470),(.862,.752),(.577,.235),(.660,.900),(.655,.565),(.715,.645),(.232,.815),(.832,.359),(.703,.818),(.103,.514),(.407,.2227),(.235,.455),(.400,.545)]
def fifth(k):
    r = 1.5 ** k
    while r >= 2: r /= 2
    return r
with tempfile.TemporaryDirectory() as t:
    with open(f"{t}/s.txt", "w") as f:
        for k, (u, v) in enumerate(STR): f.write(f"{u} {v} {38 * fifth(k)} {1.0 if k in (0,4,5,11,12) else .6}\n")
    def grain(name, size):
        a = cv2.imread(f"assets/terrain/{name}.png")[:, :, ::-1].astype(np.float32)
        h = (a[..., 1] * 16 + np.floor(a[..., 2] / 16)) / 4095
        m = min(h.shape); h = cv2.resize(h[:m, :m], (size, size), interpolation=cv2.INTER_AREA)
        d = h - cv2.GaussianBlur(h, (0, 0), 11); d = np.clip(d / (3 * d.std()), -1, 1)
        return np.tile(np.block([[d, d[:, ::-1]], [d[::-1], d[::-1, ::-1]]]), (2, 2))[:N, :N]
    g8, g9, g10 = grain("s-08", 620), grain("s-09", 900), grain("s-10", 900)
    x = np.linspace(0, 1, N, dtype=np.float32); X, Y = np.meshgrid(x, x)
    a = 1 / (1 + np.exp(-(X - .42) * 14)); b = 1 / (1 + np.exp(-(Y - .55) * 14))
    ((g9 * (1 - a) + g10 * a) * (1 - b) + (g10 * (1 - a) + g8 * a) * b).astype(np.float32).tofile(f"{t}/g.f32")
    subprocess.run(["gcc", "-O3", "-march=native", "-ffast-math", "-o", f"{t}/land", "tools/quinta_land.c", "-lm"], check=True)
    subprocess.run([f"{t}/land", f"{t}/s.txt", f"{t}/g.f32", f"{t}/h.f32", f"{t}/r.i32", f"{t}/a.f32"], check=True)
    h = np.fromfile(f"{t}/h.f32", np.float32).reshape(N, N); rcv = np.fromfile(f"{t}/r.i32", np.int32); A = np.fromfile(f"{t}/a.f32", np.float32)
top = h.max(); print("top", top, "low", h.min())
h = np.where(h > 0, h / top, h)
pool = (np.hypot(X - .655, Y - .565) < .0125) & (h < .062 / top + .02)
sea = (h <= 0) & (np.hypot(X - .400, Y - .545) > .06)
# light: from the north-west, from all round, and how open a place lies to the sky (as relief images from laser scans are shaded)
rel = h * 100 / (900 / N); gy, gx = np.gradient(rel); nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
def lam(az, el): az, el = np.radians(az), np.radians(el); return np.clip((-gx * np.sin(az) * np.cos(el) + gy * np.cos(az) * np.cos(el) + np.sin(el)) * nz, 0, 1)
shade = .60 * lam(315, 42) + .22 * lam(20, 50) + .18 * lam(250, 55)
sh = h.astype(np.float32); loc = sh - cv2.GaussianBlur(sh, (0, 0), 9); loc2 = sh - cv2.GaussianBlur(sh, (0, 0), 40)
shade = shade * 1.02 - .06 + np.clip(loc * 9, -.2, .2) + np.clip(loc2 * .9, -.08, .16)
shade = np.where(shade < .34, .34 - (.34 - shade) * .55, shade)      # shadows stay open
R = np.clip(shade * 255, 6, 255); R[sea] = 0; R[pool] = 1
H = np.clip((h - LO) / (HI - LO) * 4095, 0, 4095).round().astype(int)
png = np.dstack([(H & 15) << 4, H >> 4, R]).astype(np.uint8)      # BGR
cv2.imwrite("assets/terrain/quinta.png", png)
cv2.imwrite("assets/terrain/quinta-s.png", png[::2, ::2])
# rivers: from the mouths upwards, each stream until it joins a larger one; [u, v, height, distance to the sea] and its size
hf = h.ravel(); isr = (A > 1500) & (hf > .004); done = np.zeros(N * N, bool); riv = []
order = np.argsort(-A * isr); child = {}
for k in np.nonzero(isr)[0]: child.setdefault(int(rcv[k]), []).append(int(k))
heads = [int(k) for k in np.nonzero(isr)[0] if not child.get(int(k))]
dist = {}
def todist(k):
    path = []
    while isr[k] and k not in dist and rcv[k] != k: path.append(k); k = int(rcv[k])
    d = dist.get(k, 0.0)
    for q in reversed(path):
        r = int(rcv[q]); d = dist.get(r, d) + float(np.hypot(q % N - r % N, q // N - r // N)) / N; dist[q] = d
for k in heads: todist(k)
for k in sorted(heads, key=lambda q: -dist.get(q, 0)):
    line = []
    while isr[k]:
        line.append(k)
        if done[k] or rcv[k] == k: break
        done[k] = True; k = int(rcv[k])
    if len(line) < 26: continue
    pts = np.array([[q % N, q // N, hf[q], dist.get(q, 0), A[q]] for q in line], float)
    for c in (0, 1): pts[1:-1, c] = np.convolve(pts[:, c], np.ones(7) / 7, "same")[1:-1] if len(pts) > 60 else pts[1:-1, c]
    if len(pts) > 60: pts[:4, :2] = pts[4, :2]; pts[-4:, :2] = pts[-5, :2]
    pts = pts[::3]
    riv.append([[round((p[0] + .5) / N, 4), round((p[1] + .5) / N, 4), round(p[2], 4), round(p[3], 4), round(min(1, (p[4] / 40000) ** .5), 2)] for p in pts])
json.dump(riv, open("assets/terrain/quinta-rivers.json", "w"), separators=(",", ":"))
print("rivers", len(riv), "longest", max(dist.values()), [os.path.getsize(f"assets/terrain/quinta{e}") for e in (".png", "-s.png", "-rivers.json")])
pv = R.copy().astype(np.uint8); pv[isr.reshape(N, N)] = 255
cv2.imwrite("/tmp/q/land.png", cv2.resize(pv, (1100, 1100), interpolation=cv2.INTER_AREA))
