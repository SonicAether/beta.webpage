"""Detail terrain for S-04 to S-07, S-09 and S-10 from open elevation models.

S-04, S-05, S-06: DGM1, the 1 m terrain model of Lower Saxony from airborne laser scanning (2021),
  (c) GeoBasis-DE / LGLN, CC BY 4.0 (https://dgm.stac.lgln.niedersachsen.de/).
S-07: the same DGM1 for dike, polder, salt marsh and upper Watt; the outer Watt, where DGM1 ends, from the 1 m survey
  of the Jade (EMODnet Bathymetry, "1850 HRDTM Jade approach", CC BY 4.0). Its heights are taken from the scan that
  tools/scan_s10.py once made; get it with: git show a227ecd:assets/terrain/s-07.png > watt.png
S-09: NHM DTM, Norway's national terrain model from airborne laser scanning, (c) Kartverket, CC BY 4.0 (hoydedata.no);
  streams and lakes from ELVIS elvenett and Innsjødatabase, NVE, NLOD (kart.nve.no). One of the streams passes
  6 m from the place of the recording.
S-10: ArcticDEM v4.1, 2 m, from stereo satellite images, Polar Geospatial Center, CC BY 4.0. Sweden's own
  laser model (Lantmäteriet, Markhöjdmodell, CC BY 4.0) can be fetched only with a login; to use it, read
  its file into `H` for S-10 instead.
Lakes: OpenStreetMap, plus every large area that is perfectly level in the model.

Output: the encoding of the other scans (R = shade, 1 = lake; G + high nibble of B = 12-bit height).
Needs numpy, scipy, pillow, rasterio, pyproj. From the site's root:
  python3 tools/scan_open.py s-04        (or s-05, s-06, s-09, s-10; optionally a saved Overpass answer)
  python3 tools/scan_open.py s-07 watt.png
"""
import concurrent.futures as cf, json, re, sys, urllib.parse, urllib.request
import numpy as np, rasterio
from PIL import Image, ImageDraw
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from scipy import ndimage

PX = 1400
# centre (lat, lon) and width (km) of the scan; the recording (lat, lon); vertical exaggeration of the shading
SITES = {
    "s-04": dict(c=(53.4110, 7.7975), km=4.0, rec=None, light=6, crs=25832),
    "s-05": dict(c=(53.3695, 7.8680), km=4.0, rec=(53.37127037, 7.87380695), light=7, crs=25832),
    "s-06": dict(c=(53.4126, 7.9091), km=4.0, rec=(53.4126, 7.9091), light=5, crs=25832),   # the village, not the exact place
    "s-07": dict(c=(53.4125, 8.2105), km=4.6, rec=(53.410385, 8.196192), light=8, crs=25832, tide=0.1),
    "s-09": dict(c=(61.8873, 11.9076), km=8.4, rec=(61.8759, 11.8848), light=2.2, crs=25833),
    "s-10": dict(c=(62.3915, 12.2800), km=5.0, rec=None, light=1.6, crs=25833),
}
ID = sys.argv[1]; S = SITES[ID]
UA = {"user-agent": "elevation-script/1.0"}
P = Transformer.from_crs(4326, S["crs"], always_xy=True); Q = Transformer.from_crs(S["crs"], 4326, always_xy=True)
e, n = P.transform(S["c"][1], S["c"][0]); half = S["km"] * 500; res = 2 * half / PX
w, nn = e - half, n + half
to_px = lambda lat, lon: (lambda x, y: ((x - w) / res, (nn - y) / res))(*P.transform(lon, lat))
corners = [Q.transform(x, y) for x in (w, e + half) for y in (n - half, nn)]
lons, lats = [c[0] for c in corners], [c[1] for c in corners]
env = lambda: rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR")

def lower_saxony():
    body = json.dumps({"bbox": [min(lons), min(lats), max(lons), max(lats)], "limit": 200}).encode()
    req = urllib.request.Request("https://dgm.stac.lgln.niedersachsen.de/search", body, {"content-type": "application/json", **UA})
    tiles = {}
    for f in json.load(urllib.request.urlopen(req, timeout=60))["features"]:
        m = re.search(r"_32_(\d+)_(\d+)_1_ni_(\d+)", f["id"]); k = (int(m[1]) * 1000, int(m[2]) * 1000)
        if k not in tiles or int(m[3]) > tiles[k][0]:
            tiles[k] = (int(m[3]), next(a["href"] for a in f["assets"].values() if a["href"].endswith(".tif")))
    out = np.full((PX, PX), np.nan, np.float32)
    def read(k):
        # whole pixels of the output that begin inside this tile
        i0, i1 = max(0, int(np.ceil((k[0] - w) / res))), min(PX, int(np.ceil((k[0] + 1000 - w) / res)))
        j0, j1 = max(0, int(np.ceil((nn - k[1] - 1000) / res))), min(PX, int(np.ceil((nn - k[1]) / res)))
        if i1 <= i0 or j1 <= j0: return
        with env(), rasterio.open("/vsicurl/" + tiles[k][1]) as d:
            win = d.window(w + i0 * res, max(k[1], nn - j1 * res), min(k[0] + 1000, w + i1 * res), nn - j0 * res)
            out[j0:j1, i0:i1] = d.read(1, window=win, out_shape=(j1 - j0, i1 - i0), resampling=Resampling.average, masked=True).filled(np.nan)
    with cf.ThreadPoolExecutor(8) as ex: list(ex.map(read, tiles))
    print("tiles", len(tiles), "years", sorted({t[0] for t in tiles.values()}))
    return out

def arctic():
    out = np.full((PX, PX), np.nan, np.float32)
    for t in ("24_66_1_2", "24_66_2_2"):
        u = f"/vsicurl/https://pgc-opendata-dems.s3.us-west-2.amazonaws.com/arcticdem/mosaics/v4.1/2m/24_66/{t}_2m_v4.1_dem.tif"
        with env(), rasterio.open(u) as d, WarpedVRT(d, crs=f"EPSG:{S['crs']}", transform=from_origin(w, nn, res, res), width=PX, height=PX, resampling=Resampling.bilinear) as v:
            a = v.read(1, masked=True).filled(np.nan)
        out = np.where(np.isnan(out), a, out)
    return out

def norway():
    k, t = 3, 700; S2, m = t * res, PX // t                    # read at a third of the pixel size, then averaged
    def read(p):
        x, y = w + p[0] * S2, nn - p[1] * S2
        q = urllib.parse.urlencode({"bbox": f"{x},{y - S2},{x + S2},{y}", "bboxSR": 25833, "imageSR": 25833, "size": f"{t * k},{t * k}", "format": "tiff",
            "pixelType": "F32", "noData": -9999, "interpolation": "RSP_BilinearInterpolation", "f": "image"})
        for go in range(4):
            try:
                b = urllib.request.urlopen(urllib.request.Request("https://hoydedata.no/arcgis/rest/services/NHM_DTM_25833/ImageServer/exportImage?" + q, headers=UA), timeout=40).read()
                with rasterio.MemoryFile(b) as f, f.open() as d: a = d.read(1).astype(np.float64)
                a[a < -100] = np.nan
                return p, a.reshape(t, k, t, k).mean((1, 3))
            except Exception as x_: err = x_
        raise SystemExit(f"tile {p}: {err}")
    out = np.full((PX, PX), np.nan)
    with cf.ThreadPoolExecutor(4) as ex:
        for (i, j), a in ex.map(read, [(i, j) for j in range(m) for i in range(m)]): out[j * t:j * t + t, i * t:i * t + t] = a
    return out

def nve():
    """Lakes and streams of the Norwegian water directorate as masks; the streams wider with their order."""
    def ask(layer):
        q = urllib.parse.urlencode({"geometry": f"{w},{n - half},{e + half},{nn}", "geometryType": "esriGeometryEnvelope", "inSR": 25833, "outSR": 25833,
            "spatialRel": "esriSpatialRelIntersects", "outFields": "*", "returnGeometry": "true", "f": "json"})
        d = json.load(urllib.request.urlopen(urllib.request.Request(f"https://kart.nve.no/enterprise/rest/services/{layer}/query?{q}", headers=UA), timeout=60))
        if "features" not in d or d.get("exceededTransferLimit"): raise SystemExit(f"{layer}: {str(d)[:200]}")
        return d["features"]
    K = 4; px = lambda p: ((p[0] - w) / res * K, (nn - p[1]) / res * K)      # drawn four times as large, so the lines stay fine
    A, B = Image.new("L", (PX * K, PX * K)), Image.new("L", (PX * K, PX * K)); da, db = ImageDraw.Draw(A), ImageDraw.Draw(B)
    for f in ask("Innsjodatabase2/MapServer/5"):
        for r in f["geometry"]["rings"]:                                      # Esri: outlines clockwise, islands the other way
            a = sum((q[0] - p[0]) * (q[1] + p[1]) for p, q in zip(r, r[1:])); da.polygon([px(p) for p in r], fill=255 if a > 0 else 0)
    for f in ask("Elvenett1/MapServer/2"):
        wd = {1: 6, 2: 7, 3: 9, 4: 12}.get(f["attributes"]["elveordenstrahler"] or 1, 16)
        for r in f["geometry"]["paths"]: db.line([px(p) for p in r], fill=255, width=wd, joint="curve")
    small = lambda i: np.asarray(i.resize((PX, PX), Image.BOX)) > 127
    return small(A), small(B)

def watt(G, path):
    """DGM1 with the survey of the outer Watt set in; returns the heights (m above sea level) and the water at a rising tide."""
    a = np.asarray(Image.open(path).convert("RGB")).astype(int); O = (a[..., 1] * 16 + (a[..., 2] >> 4)).astype(np.float64)
    jj, ii = np.mgrid[0:PX, 0:PX]; lon, lat = Q.transform(w + (ii + .5) * res, nn - (jj + .5) * res)
    O = ndimage.map_coordinates(O, [(53.440 - lat) / 0.00004 - .5, (lon - 8.165) / 0.00006 - .5], order=1, mode="nearest")
    have = np.isfinite(G); near = have & (ndimage.distance_transform_edt(have) * res < 350)
    # the survey's scale, from the open flats beside the seam
    m = near & (ndimage.maximum_filter(O, 7) - ndimage.minimum_filter(O, 7) < 60) & (O > 1800) & (O < 3300)   # above that the old scan's land was invented
    for _ in range(4):
        k, b = np.polyfit(O[m], G[m], 1); d = G - (k * O + b); m &= np.abs(d) < 2.5 * np.std(d[m])
    F = k * O + b; print("survey: m per step", round(k, 5), "offset", round(b, 2), "rest", round(float(np.std(d[m])), 3), "m, points", int(m.sum()))
    # what still differs along the seam fades out over the survey
    wgt = ndimage.gaussian_filter(m.astype(float), 25); off = ndimage.gaussian_filter(np.where(m, np.nan_to_num(d), 0), 25) / np.maximum(wgt, 1e-6)
    ix = ndimage.distance_transform_edt(~(m & near), return_distances=False, return_indices=True)
    out = ndimage.distance_transform_edt(~have) * res
    F = F + ndimage.gaussian_filter(off[tuple(ix)], 12) * np.exp(-out / 700)
    t = np.clip(ndimage.distance_transform_edt(have) * res / 70, 0, 1); t = t * t * (3 - 2 * t)
    # a small corner that neither covers: a smooth surface between its neighbours
    hole = ndimage.binary_dilation(ndimage.binary_opening(O > 3300, iterations=3), iterations=20)
    H = np.where(have, np.where(hole, np.nan_to_num(G), np.nan_to_num(G) * t + F * (1 - t)), F); hole &= ~have
    H[hole] = H[~hole & ndimage.binary_dilation(hole, iterations=6)].mean() if hole.any() else 0
    for sig in (40, 20, 10, 5, 2.5):
        for _ in range(40): H[hole] = ndimage.gaussian_filter(H, sig, truncate=2)[hole]
    H[hole] += ndimage.gaussian_filter(np.random.default_rng(3).standard_normal(H.shape), 2)[hole] * 0.03
    LEVEL = float(S["tide"])
    lab, c = ndimage.label(H < LEVEL)                              # every channel that reaches the open Watt, not the low polder
    size = ndimage.sum_labels(np.ones_like(H), lab, range(c + 1)); open_ = ndimage.sum_labels(~have, lab, range(c + 1))
    ok = (size > 250) & (open_ > 0); ok[0] = False; sea = ok[lab]
    print("flats, height percentiles", np.round(np.percentile(H[~have], [1, 5, 10, 25, 50, 75, 90]), 2))
    # the harbour behind the sluice: still water at its own level
    x, y = to_px(53.41068, 8.1800); x, y = int(x), int(y)
    win = H[y - 40:y + 40, x - 4:x + 5]; j = np.unravel_index(np.argmin(win), win.shape); y0, x0 = y - 40 + j[0], x - 4 + j[1]
    lab, _ = ndimage.label(np.abs(H - H[y0, x0]) < 0.12); hafen = lab == lab[y0, x0]
    print("harbour", round(float(H[y0, x0]), 2), "m, share", round(float(hafen.mean()), 4), "sea share", round(float(sea.mean()), 4))
    # the wet side of the dike: everything below the salt marsh that touches the open Watt
    lab, c = ndimage.label(ndimage.binary_opening(H < 1.45, iterations=2)); keep = np.unique(lab[~have & (lab > 0)])
    wet = ndimage.gaussian_filter(np.isin(lab, keep).astype(float), 1.5)
    return np.where(sea, LEVEL, H), sea, hafen, wet

H = {"s-09": norway, "s-10": arctic}.get(ID, lower_saxony)().astype(np.float64)
sea = river = None
if ID == "s-07": H, sea, hafen, wet = watt(H, sys.argv[2])
gap = np.isnan(H); print("gaps", round(float(gap.mean()), 5))
if gap.any(): H = H[tuple(ndimage.distance_transform_edt(gap, return_distances=False, return_indices=True))]

# lakes
b = f"{min(lats)},{min(lons)},{max(lats)},{max(lons)}"
q = f'[out:json][timeout:50];(way["natural"="water"]({b});relation["natural"="water"]({b}););out geom;'
if ID in ("s-07", "s-09"): osm = []
elif len(sys.argv) > 2:
    osm = json.load(open(sys.argv[2]))["elements"]            # an answer saved earlier: the public server is often busy
else:
    try:
        osm = json.load(urllib.request.urlopen(urllib.request.Request("https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": q}).encode(), UA), timeout=60))["elements"]
    except Exception as x:
        osm = []; print("no answer from OpenStreetMap, only the level areas become lakes:", x)
im = Image.new("L", (PX, PX)); d = ImageDraw.Draw(im)
def rings(o, role):   # the closed outlines of a way or relation; a relation's parts are joined end to end
    if "geometry" in o: return [[(p["lon"], p["lat"]) for p in o["geometry"]]] if role == "outer" else []
    parts = [[(p["lon"], p["lat"]) for p in m["geometry"]] for m in o.get("members", []) if m.get("role") == role and "geometry" in m]
    out = []
    while parts:
        r = parts.pop(0); go = True
        while r[0] != r[-1] and go:
            go = False
            for i, p in enumerate(parts):
                if p[0] == r[-1]: r = r + p[1:]
                elif p[-1] == r[-1]: r = r + p[::-1][1:]
                else: continue
                parts.pop(i); go = True; break
        out.append(r)
    return out
for role, v in (("outer", 255), ("inner", 0)):
    for o in osm:
        for r in rings(o, role):
            if len(r) > 2: d.polygon([to_px(la, lo) for lo, la in r], fill=v)
lake = np.asarray(im) > 0
level = ndimage.maximum_filter(H, 5) - ndimage.minimum_filter(H, 5) < (0.5 if ID == "s-10" else 0.03)
if ID == "s-07": lake = hafen
elif ID == "s-09": lake, river = nve(); river &= ~lake
elif ID == "s-10": lake &= ndimage.binary_opening(ndimage.maximum_filter(H, 3) - ndimage.minimum_filter(H, 3) < 0.8, iterations=1)
else:
    lab, k = ndimage.label(level); size = ndimage.sum_labels(level, lab, range(1, k + 1)) * res * res
    big = np.isin(lab, 1 + np.flatnonzero(size > 6000)); lake |= ndimage.binary_dilation(big, iterations=2)
lab, k = ndimage.label(lake); size = np.r_[0, ndimage.sum_labels(lake, lab, range(1, k + 1))]
lake = size[lab] * res * res > 900
lab, k = ndimage.label(lake)
for l, box in enumerate(ndimage.find_objects(lab), 1): m = lab[box] == l; H[box][m] = np.median(H[box][m])
print("lakes", k, "share", round(float(lake.mean()), 4))

# light from the north-west, 45° high; flat ground mid-grey, as in the other scans
gy, gx = np.gradient(H * S["light"], res); c = np.sqrt(0.5)
hs = np.clip((gx * 0.5 + gy * 0.5 + c) / np.sqrt(gx ** 2 + gy ** 2 + 1), 0, 1)   # y runs south
Sd = hs - c; rms = float(np.sqrt((np.clip(Sd, -.35, .35)[~lake if sea is None else ~(lake | sea)] ** 2).mean())); gain = float(np.clip(0.15 / rms, 0.8, 3.5))
shade = np.clip(0.52 + 0.95 * Sd * gain, 0.03, 1)
if sea is not None: shade *= 1 - 0.2 * np.clip((1.45 - ndimage.gaussian_filter(H, 2)) / 0.5, 0, 1) * wet     # the bare Watt, wet and darker than the salt marsh
lo, hi = np.percentile(H, [0.02, 99.98]); h = np.clip((H - lo) / (hi - lo), 0, 1)
h12 = np.clip(np.round(h * 4095), 1, 4095).astype(np.uint32)
if ID not in ("s-07", "s-10"): h12 = np.maximum(h12 // 8 * 8, 8)          # flat land: 2-3 cm steps are plenty, and the file gets smaller
R = (np.clip(np.round(shade * 125), 2, 127) * 2).astype(np.uint8); R[lake] = 1
if sea is not None: R[sea] = 0
if river is not None: R[river & ~lake] = 2; print("streams share", round(float(river.mean()), 4))
Image.fromarray(np.dstack([R, (h12 >> 4).astype(np.uint8), ((h12 & 15) << 4).astype(np.uint8)]), "RGB").save(f"assets/terrain/{ID}.png", optimize=True)
print(ID, "rms", round(rms, 3), "gain", round(gain, 2), "height", round(lo, 1), "to", round(hi, 1), "m")
print("true relief:", round((hi - lo) / (S["km"] * 1000) * 240 / 16, 3), "(times the wanted exaggeration = `relief`)")
print("nw", Q.transform(w, nn)[::-1], "se", Q.transform(e + half, n - half)[::-1])
if S["rec"]: x, y = to_px(*S["rec"]); print("spot", [round(x / PX, 4), round(y / PX, 4)])
