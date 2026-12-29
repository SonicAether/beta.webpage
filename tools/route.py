"""The pilgrim way of the Listening Shrines: assets/route.json.

The way runs from the south-west to the north-east, S-01 (St. Helens) to S-14 (Skedbrosjön),
roughly along real walking and pilgrim routes:
  Wexford Coastal Walk · Wicklow coast · ferry Dún Laoghaire–Holyhead · North Wales coast path,
  St Winefride's Well at Holywell · Trans Pennine Trail · ferry Hull–Rotterdam · across the
  Netherlands to the start of the Pieterpad at Pieterburen · Wadden dike · Ems crossing ·
  East Frisian moors · Via Baltica (Bremen–Hamburg) · Ochsenweg and Hærvejen to Viborg ·
  Via Jutlandica · ferry Frederikshavn–Göteborg · Bohusleden · Dalsland · Glomdalen and
  Østerdalen · Femundsmarka · Grövelsjön.

Between the places it passes, the way winds: a smooth curve through them, bent sideways by
layered noise (bends of tens of kilometres down to a few hundred metres), held to zero at every
place passed and kept off the sea and the lakes of the overview (assets/terrain/europe.png).
Ferry crossings are smooth curves without bends and are marked as sea.

Output: {"legs": [{"from", "to", "km", "pts": [[lat, lon, sea], ...]}, ...], "km": total}
Run from the site's root: python3 tools/route.py
"""
import json, math
import numpy as np
from PIL import Image

SEA = "sea"
# each leg: the places it passes as (lat, lon); SEA starts a ferry crossing up to the next port
LEGS = [
    ("S-01", "S-02", [(52.2300, -6.3220), (52.2355, -6.3215), (52.24035, -6.31576)]),
    ("S-02", "S-03", [(52.24035, -6.31576), (52.24060, -6.31470), (52.24116, -6.31611)]),
    ("S-03", "S-04", [(52.24116, -6.31611), (52.2530, -6.3410), (52.2720, -6.3880), (52.3020, -6.4300), (52.3360, -6.4630),
                      (52.3440, -6.4560), (52.3870, -6.4500), (52.3890, -6.3690), (52.4430, -6.3480), (52.5000, -6.2850),
                      (52.5620, -6.2000), (52.6450, -6.2290), (52.6800, -6.2050), (52.7270, -6.1450), (52.7817, -6.1457)]),
    ("S-04", "S-05", [(52.7817, -6.1457), (52.8000, -6.1600), (52.8800, -6.0700), (52.9800, -6.0500), (53.0700, -6.0700),
                      (53.1450, -6.0700), (53.1900, -6.0950), (53.2400, -6.1250), (53.2950, -6.1350), SEA,
                      (53.3100, -4.6300), (53.2800, -4.5600), (53.2200, -4.2000), (53.2280, -4.1300), (53.2550, -3.9800),
                      (53.2800, -3.8300), (53.2900, -3.7200), (53.2850, -3.5800), (53.2570, -3.4400), (53.2750, -3.2200),
                      (53.2450, -3.1300), (53.1900, -2.8900), (53.3000, -2.7300), (53.3900, -2.5900), (53.3800, -2.4800),
                      (53.4100, -2.1600), (53.4600, -1.9700), (53.5100, -1.7900), (53.5250, -1.6300), (53.5550, -1.4800),
                      (53.5200, -1.3700), (53.6500, -1.2000), (53.7850, -1.0650), (53.7450, -0.8700), (53.7200, -0.5000),
                      (53.7440, -0.3300), SEA, (53.6200, 0.0500), (53.2000, 1.9000), (52.4000, 3.4000), (51.9800, 4.0500),
                      (51.9600, 4.1400), (51.9200, 4.2500), (51.9200, 4.4800), (52.0100, 4.7100), (52.0900, 5.1200),
                      (52.1560, 5.3900), (52.3400, 5.6200), (52.5100, 6.0900), (52.5200, 6.4200), (52.7500, 6.5300),
                      (52.9800, 6.6500), (53.0900, 6.6800), (53.2200, 6.5700), (53.3300, 6.5200), (53.4000, 6.4500),
                      (53.4100, 6.6700), (53.3900, 6.8300), (53.3300, 6.9200), SEA, (53.3550, 7.0800), (53.3600, 7.2000),
                      (53.4200, 7.3400), (53.4700, 7.4800), (53.4500, 7.6000), (53.4200, 7.7000), (53.4100, 7.8070)]),
    ("S-05", "S-06", [(53.4100, 7.8070), (53.3920, 7.8350), (53.3713, 7.8738)]),
    ("S-06", "S-07", [(53.3713, 7.8738), (53.3754, 7.8707)]),
    ("S-07", "S-08", [(53.3754, 7.8707), (53.3900, 7.8980), (53.4126, 7.9091)]),
    ("S-08", "S-09", [(53.4126, 7.9091), (53.4250, 7.9700), (53.4400, 8.0300), (53.4500, 8.0700)]),
    ("S-09", "S-10", [(53.4500, 8.0700), (53.4470, 8.1130), (53.4250, 8.1500), (53.4104, 8.1962)]),
    ("S-10", "S-11", [(53.4104, 8.1962), (53.3970, 8.1500), (53.3300, 8.1900), (53.1400, 8.2100), (53.0750, 8.8100),
                      (53.1000, 9.1500), (53.1100, 9.4000), (53.2800, 9.7100), (53.4700, 9.7900), (53.5500, 9.9900),
                      (53.9200, 9.8800), (54.0700, 9.9800), (54.3000, 9.6600), (54.5200, 9.5600), (54.8200, 9.3600),
                      (55.0700, 9.3300), (55.2500, 9.3000), (55.4800, 9.1400), (55.7550, 9.4200), (56.0200, 9.5200),
                      (56.4500, 9.4000), (56.6400, 9.7900), (57.0500, 9.9200), (57.2500, 10.2500), (57.4400, 10.5400), SEA,
                      (57.5500, 11.2000), (57.7000, 11.9300), (57.8700, 11.9800), (57.9400, 11.9600), (57.99260, 11.98970)]),
    ("S-11", "S-12", [(57.9926, 11.9897), (57.9969, 11.9802)]),
    ("S-12", "S-13", [(57.99685, 11.98025), (58.0700, 11.8800), (58.2200, 11.9200), (58.3500, 11.9400), (58.3800, 12.3200),
                      (58.7000, 12.4500), (59.0500, 12.7000), (59.3500, 12.6000), (59.6500, 12.5900), (59.8900, 12.2900),
                      (60.1900, 12.0000), (60.6100, 12.0200), (60.8800, 11.5600), (61.1300, 11.3700), (61.3500, 11.4200),
                      (61.4900, 11.6300), (61.6500, 11.7000), (61.7800, 11.8700), (61.8759, 11.8848)]),
    ("S-13", "S-14", [(61.8759, 11.8848), (61.9240, 11.9750), (62.0000, 12.2000),
                      (62.1000, 12.3100), (62.2200, 12.3000), (62.3200, 12.2900), (62.3887, 12.2900)]),
]

# overview: zoom-7 Web Mercator tile coordinates of the image corners (as EU in shrines.js)
X0, X1, Y0, Y1, N = 59.91111111111111, 71.28888888888889, 32.011827186209985, 43.520931152007336, 128
img = np.asarray(Image.open("assets/terrain/europe.png").convert("RGB"))
IH, IW = img.shape[:2]
WATER = img[..., 0] <= 1                                   # sea and lakes

def tile(lat, lon):
    return ((lon + 180) / 360 * N, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N)

def wet(lat, lon):
    tx, ty = tile(lat, lon)
    px, py = int((tx - X0) / (X1 - X0) * IW), int((ty - Y0) / (Y1 - Y0) * IH)
    return 0 <= px < IW and 0 <= py < IH and bool(WATER[py, px])

def to_km(lat, lon, lat0):   # local plane, km
    return np.array([math.radians(lon) * 6371 * math.cos(math.radians(lat0)), math.radians(lat) * 6371])

def from_km(p, lat0):
    return math.degrees(p[1] / 6371), math.degrees(p[0] / (6371 * math.cos(math.radians(lat0))))

def catmull(P, step):
    """Smooth curve through the points P (km), sampled about every `step` km; returns points and
    the index of the curve point at each control point."""
    P = [P[0]] + list(P) + [P[-1]]
    out, marks = [], [0]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        n = max(1, int(np.linalg.norm(p2 - p1) / step))
        for k in range(n):
            t = k / n
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
        marks.append(len(out))
    out.append(P[-2])
    return np.array(out), marks

rng = np.random.default_rng(7)
OCT = [(55.0, 4.5), (18.0, 1.8), (6.0, 0.7), (1.6, 0.2), (0.5, 0.05)]   # (wavelength km, amplitude km)
PH = [(rng.uniform(0, 1000), rng.uniform(0, 2 * math.pi)) for _ in OCT]

def noise(s):   # smooth 1-D noise along the way, s in km
    v = 0.0
    for (wl, a), (off, ph) in zip(OCT, PH):
        x = (s + off) / wl
        v += a * (math.sin(2 * math.pi * x + ph) * 0.6 + math.sin(2 * math.pi * x * 1.73 + 2 * ph) * 0.4)
    return v

def wind(P, s0, scale):
    """The winding way along the smooth curve through the places P (km)."""
    C, marks = catmull(P, 0.25)
    seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
    mark_s = seg[[min(m, len(C) - 1) for m in marks]]
    tan = np.gradient(C, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True) + 1e-12
    nrm = np.stack([-tan[:, 1], tan[:, 0]], 1)
    out = []
    for i, (c, s) in enumerate(zip(C, seg)):
        d = np.min(np.abs(mark_s - s))                         # distance to the nearest place passed
        k = min(1.0, d / 6.0) ** 1.5 * scale                     # no bends right at a place
        out.append(c + nrm[i] * noise(s0 + s) * k)
    return np.array(out)

legs, total = [], 0.0
for a, b, places in LEGS:
    parts, cur, sea = [], [], False
    for p in places:
        if p == SEA:
            parts.append((cur, sea)); cur = [cur[-1]]; sea = True; continue
        cur.append(p)
        if sea and len(cur) > 1 and not wet(*p):
            parts.append((cur, True)); cur = [p]; sea = False
    parts.append((cur, sea))
    pts = []
    for ps, is_sea in parts:
        if len(ps) < 2: continue
        lat0 = sum(p[0] for p in ps) / len(ps)
        P = [to_km(*p, lat0) for p in ps]
        span = sum(np.linalg.norm(P[i + 1] - P[i]) for i in range(len(P) - 1))
        if is_sea:
            C, _ = catmull(P, 1.0)
        else:
            scale = min(1.0, span / 40.0)                          # short walks wind on a small scale
            if span < 1:
                scale = 0.02
            C0, _ = catmull(P, 0.25)
            C = wind(P, total * 1.0, scale)
            # keep the way off the water: where a bend reaches into it, bend less
            for i in range(len(C)):
                la, lo = from_km(C[i], lat0)
                if wet(la, lo):
                    for f in (0.5, 0.25, 0.1, 0.0):
                        q = C0[i] + (C[i] - C0[i]) * f
                        if not wet(*from_km(q, lat0)): C[i] = q; break
                    else:
                        C[i] = C0[i]
        # thin out: a point every ~0.4 km on land, ~2 km at sea
        keep, last = [0], C[0]
        for i in range(1, len(C)):
            if np.linalg.norm(C[i] - last) >= (2.0 if is_sea else 0.4) or i == len(C) - 1:
                keep.append(i); last = C[i]
        for j, i in enumerate(keep):
            if pts and j == 0: continue
            la, lo = from_km(C[i], lat0)
            pts.append([round(la, 5), round(lo, 5), 1 if is_sea else 0])
    km = sum(np.linalg.norm(to_km(*pts[i + 1][:2], pts[i][0]) - to_km(*pts[i][:2], pts[i][0])) for i in range(len(pts) - 1))
    total += km
    legs.append({"from": a, "to": b, "km": round(km, 2), "pts": pts})
    print(f"{a} → {b}: {km:8.1f} km  {len(pts)} points")

json.dump({"legs": legs, "km": round(total, 1)}, open("assets/route.json", "w"), separators=(",", ":"))
print(f"total {total:.0f} km")
