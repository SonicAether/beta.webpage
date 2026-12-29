"""The coast from Rosslare Harbour round Greenore Point to St. Helens, rebuilt from open data. NOT a laser scan: none is openly
at hand for this stretch (checked 29.12.2026: floodinfo.ie has no tiles here, the server of GSI Ireland was down).
Heights: Copernicus DEM GLO-30 (30 m; produced using Copernicus WorldDEM-30, (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space
  GmbH 2014-2018, provided under Copernicus by the European Union and ESA; all rights reserved).
Hedge banks, grain of the fields, low-tide strand and rocks: thirty clear Sentinel-2 pictures, 2023-2026 (contains modified
  Copernicus Sentinel data). The place of a hedge is observed, its height (1.7 m) is assumed.
Coastline, roads, streams, houses, woods: (c) OpenStreetMap contributors (ODbL), partly Microsoft buildings, by way of Overture Maps.
The heights of cliffs' foot, strand, houses and the finest roughness are invented within what the place allows.
Needs numpy, scipy, pillow, rasterio, pyproj, shapely, pyarrow. From the site's root (downloads into WORK, about 3 min):
  python3 tools/coast_wexford.py WORK"""
import concurrent.futures as cf, os, pickle, sys
import numpy as np, rasterio, pyarrow.fs as pafs, pyarrow.parquet as pq
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
ROOT = os.getcwd(); os.makedirs(sys.argv[1], exist_ok=True); os.chdir(sys.argv[1])
PX = 1400; w, nn, res = 713779 - 2500, 611171 + 2500, 5000 / PX      # Irish Transverse Mercator, 5 km wide
SCENES = """S2A_29UPT_20230527_0_L2A S2A_29UPT_20230530_0_L2A S2A_29UPT_20250319_0_L2A S2B_29UPT_20230604_0_L2A S2A_29UPT_20250925_0_L2A
S2A_29UPT_20250710_1_L2A S2C_29UPT_20250406_0_L2A S2B_29UPT_20230525_0_L2A S2B_29UPT_20230614_0_L2A S2B_29UPT_20250710_0_L2A
S2B_29UPT_20250921_0_L2A S2A_29UPT_20230606_0_L2A S2B_29UPT_20250312_0_L2A S2C_29UPT_20260713_0_L2A S2A_29UPT_20230904_0_L2A
S2B_29UPT_20260715_0_L2A S2A_29UPT_20230420_0_L2A S2B_29UPT_20230704_0_L2A S2A_29UPT_20250707_0_L2A S2A_29UPT_20260715_1_L2A
S2B_29UPT_20230902_0_L2A S2B_29UPT_20250514_0_L2A S2B_29UPT_20260824_0_L2A S2B_29UPT_20260429_0_L2A S2B_29UPT_20230512_0_L2A
S2C_29UPT_20260504_0_L2A S2B_29UPT_20250411_0_L2A S2A_29UPT_20250809_1_L2A S2C_29UPT_20250618_0_L2A S2A_29UPT_20250501_1_L2A""".split()
def warp(u, how):
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT=20), rasterio.open("/vsicurl/" + u) as d, \
         WarpedVRT(d, crs="EPSG:2157", transform=from_origin(w, nn, res, res), width=PX, height=PX, resampling=how) as v: return v.read(1)
if not os.path.exists("dem.npy"):
    n = "Copernicus_DSM_COG_10_N52_00_W007_00_DEM"; np.save("dem.npy", warp(f"https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif", Resampling.cubic_spline))
def scene(a):
    s, b = a; d = s.split("_")[2]
    return warp(f"https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/29/U/PT/{d[:4]}/{int(d[4:6])}/{s}/{b}.tif", Resampling.cubic)
for b in ("B03", "B04", "B08"):
    if not os.path.exists(b + ".npy"):
        with cf.ThreadPoolExecutor(10) as ex: np.save(b + ".npy", np.stack(list(ex.map(scene, [(s, b) for s in SCENES]))))
RELEASE, BOX = "2026-12-16.0", (-6.372, 52.217, -6.296, 52.265)
def overture(t):
    if os.path.exists(f"type-{t.split('=')[-1]}.pkl"): return
    F = pafs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY"), tls_ca_file_path=os.environ.get("SSL_CERT_FILE"))
    hit = lambda b: b["xmin"] <= BOX[2] and b["xmax"] >= BOX[0] and b["ymin"] <= BOX[3] and b["ymax"] >= BOX[1]
    def one(f):
        pf = pq.ParquetFile(F.open_input_file(f)); md = pf.metadata; ix = {md.schema.column(i).path: i for i in range(md.num_columns)}; out = []
        for i in range(md.num_row_groups):
            st = lambda k: md.row_group(i).column(ix["bbox." + k]).statistics
            if hit(dict(xmin=st("xmin").min, xmax=st("xmax").max, ymin=st("ymin").min, ymax=st("ymax").max)):
                out += [d for d in pf.read_row_group(i, columns=[c for c in ("geometry", "subtype", "class", "bbox") if c in pf.schema_arrow.names]).to_pylist() if hit(d["bbox"])]
        return out
    files = [f.path for f in F.get_file_info(pafs.FileSelector(f"overturemaps-us-west-2/release/{RELEASE}/{t}"))]
    with cf.ThreadPoolExecutor(32) as ex: pickle.dump([d for r in ex.map(one, files) for d in r], open(f"type-{t.split('=')[-1]}.pkl", "wb"))
for t in ("base/type=water", "base/type=land", "base/type=land_use", "base/type=infrastructure", "buildings/type=building", "transportation/type=segment"): overture("theme=" + t)

import glob
from PIL import Image,ImageDraw
from scipy import ndimage as N
from pyproj import Transformer
from shapely import wkb
from shapely.geometry import box
from shapely.validation import make_valid
P=Transformer.from_crs(4326,2157,always_xy=True)
rng=np.random.default_rng(7); G=N.gaussian_filter
AOI=box(-6.40,52.20,-6.27,52.28); K=3
def px(c): x,y=P.transform([p[0] for p in c],[p[1] for p in c]); return [((a-w)/res*K,(nn-b)/res*K) for a,b in zip(x,y)]
def geoms(t):
    for o in pickle.load(open(glob.glob(f"*type-{t}.pkl")[0],"rb")):
        g=wkb.loads(o["geometry"])
        if not g.is_valid: g=make_valid(g)
        yield o,g.intersection(AOI)
def parts(g): return [q for s in g.geoms for q in parts(s)] if hasattr(g,"geoms") else ([] if g.is_empty else [g])
def mask(items,width=0):
    im=Image.new("L",(PX*K,PX*K)); d=ImageDraw.Draw(im)
    for g in items:
        for q in parts(g):
            if q.geom_type=="Polygon":
                d.polygon(px(q.exterior.coords),fill=255)
                for i in q.interiors: d.polygon(px(i.coords),fill=0)
            elif q.geom_type=="LineString" and width: d.line(px(q.coords),fill=255,width=max(1,round(width/res*K)),joint="curve")
    return np.asarray(im.resize((PX,PX),Image.BOX)).astype(np.float32)/255
land_=list(geoms("land")); wat=list(geoms("water")); seg=list(geoms("segment")); bld=list(geoms("building")); use=list(geoms("land_use")); inf=list(geoms("infrastructure"))
sel=lambda L,*c:[g for o,g in L if o["class"] in c or o["subtype"] in c]
land=mask(sel(land_,"island"))>.5
land|=mask([g for o,g in land_ if o["subtype"]=="rock"])>.5
pier=mask([g for o,g in inf if o["class"] in("pier","breakwater","quay")]) >.5; land|=pier
beach=(mask(sel(land_,"beach"))>.5)&land
# what falls dry at low tide: pixels that are not water in part of the pictures
g3=np.load("B03.npy").astype(np.float32); n8=np.load("B08.npy").astype(np.float32)
dry=((g3-n8)/(g3+n8+1)<-.02).mean(0); dry=G(dry,1.2)>.22
near=N.distance_transform_edt(~land)*res<110; seaN=np.indices(land.shape); harbour=(seaN[0]<395)&(seaN[1]>345)&(seaN[1]<700)
tide=dry&near&~land&~harbour; lab,n=N.label(tide|land); tide&=(lab==lab[700,300])|(N.sum_labels(tide,lab,range(n+1))[lab]>25)
bright=np.median(np.load("B04.npy"),0); rock=tide&(G(bright,1.5)<np.percentile(bright[beach],25)*.8)
rock=N.binary_opening(rock,iterations=4)                              # a thin dark fringe is wet sand, not rock
print("tide",tide.mean(),"rock",rock.mean())
land|=tide; beach|=tide
# the sand meets the water in one soft line, not in the steps of the pictures; only rocks keep their ragged outline
cliffs=land&~beach; far=lambda m:N.distance_transform_edt(~m)
sandy=(far(beach&~N.binary_dilation(rock,iterations=4))<16)&(far(rock)>7)
line_=G(land.astype(np.float32),7)>.5; land=np.where(sandy,line_|cliffs,land); land=np.where(far(rock)<=7,G(land.astype(np.float32),1.3)>.5,land)|cliffs
beach=land&~cliffs
wood=mask(sel(land_,"forest","scrub")); port=mask(sel(use,"industrial","commercial"))
b=mask([g for o,g in bld]); water=(mask([g for o,g in wat if o["class"] in("water","pond","lake","reservoir")])>.5)&land
stream=mask(sel(wat,"stream","canal"),4)
road=np.maximum(mask([g for o,g in seg if o["subtype"]=="road" and o["class"] in("trunk","tertiary","unclassified","residential","secondary")],7),mask([g for o,g in seg if o["class"] in("service","track")],4)*.7)
rail=mask([g for o,g in seg if o["subtype"]=="rail"],6)
dsea=N.distance_transform_edt(land)*res
# ---- ground: the elevation model without woods and houses, carried out to the edge of the cliffs
D=np.load("dem.npy").astype(np.float64)
D0=N.grey_opening(D,size=(11,11)); D=np.where(D-D0>2.0,D0,D)
low=(D<7)&(dsea<900)&(np.indices(D.shape)[0]<420)                  # the harbour, on made ground
inner=land&~beach&((N.distance_transform_edt(land&~beach)*res>30)|low)&(wood<.2)
def nc(a,m,s): return G(np.where(m,a,0),s)/np.maximum(G(m.astype(float),s),1e-9)
B=nc(D,inner,5); far=nc(D,inner,16); cw=np.clip(G(inner.astype(float),5)*3,0,1); B=B*cw+far*(1-cw)
far=nc(D,inner,45); cw=np.clip(G(inner.astype(float),16)*6,0,1); B=B*cw+far*(1-cw)
ix=N.distance_transform_edt(~(G(inner.astype(float),16)>1e-3),return_distances=False,return_indices=True); B=B[tuple(ix)]
H=np.maximum(B,1.2)
# ---- fields: hedge banks where thirty satellite pictures keep showing an edge
# where the pictures of many dates show an edge
E=0
for b_ in("B04","B08"):
    for k in np.load(b_+".npy").astype(np.float32):
        k=np.log(np.maximum(k,50)); g=N.gaussian_gradient_magnitude(k,1.6); E=E+np.minimum(g/np.percentile(g[600:,:900],95),1.5)
E=E/np.percentile(E[land],99)
S=G(E,2.0); gy,gx=np.gradient(S); 
yy,yx=np.gradient(gy); xy,xx=np.gradient(gx); t=np.sqrt(((xx-yy)/2)**2+xy**2); l=(xx+yy)/2-t
R=np.maximum(-l,0); R/=np.percentile(R[land],99)
built=np.clip(G(b,9)*4+G(port,6),0,1); golf=np.clip(G(mask(sel(use,"golf_course"))*1.0,3),0,1)
# keep long lines only
line=R>.16; lab,n=N.label(line,np.ones((3,3))); sz=np.r_[0,N.sum_labels(line,lab,range(1,n+1))]; keep=N.binary_dilation(sz[lab]>70,iterations=2)
hedge=np.clip((R-.10)/.45,0,1)*keep*(1-.85*built)*(1-.6*golf)*np.clip((dsea-18)/25,0,1)
hedge=G(hedge,.55)*(.8+.5*G(rng.standard_normal(H.shape),5)*9*.35)
hedge*=1-np.clip(road*1.5,0,1)
H+=1.7*np.clip(hedge,0,1.3)
# banks along the roads, the road itself a little lower
rb=np.clip(G(road,1.6)*2.2,0,1)-np.clip(road*1.6,0,1); H+=.8*np.clip(rb,0,1)*(1-built)-.5*np.clip(road,0,1)
H+=.9*np.clip(G(rail,1.2),0,1)
H-=1.5*np.clip(G(stream,1.3)*1.8,0,1)
# ---- the ground of each field: its own grain from the pictures
v=np.log(np.median(np.load("B04.npy"),0).astype(float)+100)+.5*np.log(np.median(np.load("B08.npy"),0).astype(float)+100)
hp=v-G(v,7); hp=np.clip(hp/np.std(hp[land&(built<.1)]),-2.5,2.5)
H+=.13*hp*(1-built)*(1-np.clip(hedge*2,0,1))
n1=lambda s:(lambda a:a/a.std())(G(rng.standard_normal(H.shape),s))
H+=.05*n1(.7)+.10*n1(3)+.22*n1(11)
H+=wood*(.55*n1(1.1)+.5*n1(2.5)); H+=golf*(.35*n1(5)+.2*n1(2.2))
# houses and plots
H+=2.0*np.clip(G(b,.6),0,1)+.35*np.clip(G(b,2.6)*2,0,1)
H=np.where(water,G(H,3)-1.2,H)
# ---- the shore: strand, and cliffs of glacial till
seaD=dsea
if beach.any():
    top=N.distance_transform_edt(~(land&~beach))*res; f=seaD/(seaD+top+1e-6)
    f=G(np.where(land&~beach,1,f),2.5)                                                       # 0 at the water, 1 at the foot of the cliff
    sh=2.5*f**1.35+np.clip(seaD/45,0,1)*(.07*n1(4)+.03*n1(1.2))                              # flat out into the sea
    rk=np.clip(G(rock.astype(float),1.5)*1.4,0,1); sh=sh*(1-.5*rk)+rk*(.5+.75*np.abs(n1(1.3))+.5*np.abs(n1(3)))*np.clip(seaD/25,0,1)
    H=np.where(beach,sh,H)
cl=land&~beach
wob=12+7*np.clip(n1(5),-1.2,2)+4*n1(2)                              # how far the cliff steps back
dcl=N.distance_transform_edt(cl)*res; edge=np.clip(dcl/np.maximum(wob,5),0,1)
foot=np.where(N.distance_transform_edt(~beach)*res<30,2.6,.8)
c=np.clip(edge,0,1)**.8; H=np.where(cl,(foot+.7*np.abs(n1(1.5)))*(1-c)+H*c,H)
H=np.where(cl&(low|pier),np.maximum(np.minimum(H,6.5),3.2+.1*n1(1)),H)
H+=np.where(land&~cl&~beach,0,0)
H=np.where(beach&~rock,G(H,1.2),H)
H=np.where(land,np.maximum(H,np.where(beach,.01,.25)),0)
# the last metres of sand thin out into the surf, along a line that wavers a little
swash=beach&~N.binary_dilation(rock,iterations=3); d_=dsea+5*n1(9); out=swash&(rng.random(H.shape)>np.clip((d_-2)/32,.0,1)**.9)
LIGHT=3.2
gy,gx=np.gradient(H*LIGHT,res); c5=np.sqrt(.5); hs=np.clip((gx*.5+gy*.5+c5)/np.sqrt(gx**2+gy**2+1),0,1)
Sd=hs-c5; m=land&~water; rms=np.sqrt((np.clip(Sd,-.35,.35)[m]**2).mean()); gain=np.clip(.15/rms,.8,3.5); shade=np.clip(.52+.95*Sd*gain,.03,1)
hi=np.percentile(H[land],99.98); h12=np.clip(np.round(np.clip(H/hi,0,1)*4095),1,4095).astype(np.uint32); h12[~land]=0
wet=np.where(beach,.72+.28*np.clip(dsea/60,0,1),1); shade=np.where(beach&~N.binary_dilation(rock,iterations=2),np.clip(shade,.42,.54),shade)*wet                          # sand still wet from the sea
Rr=(np.clip(np.round(shade*125),2,127)*2).astype(np.uint8); Rr[water]=1; Rr[~land|out]=0; h12[out]=0
Image.fromarray(np.dstack([Rr,(h12>>4).astype(np.uint8),((h12&15)<<4).astype(np.uint8)]),"RGB").save(os.path.join(ROOT,"assets/terrain/wexford.png"),optimize=True)
print("rms",rms,"gain",gain,"hi",hi,"relief1",hi/5000*240/16,"land",land.mean())
for n,(la,lo) in dict(fence=(52.241157637124,-6.3161070557458),house=(52.240347883026,-6.3157573342323)).items(): print(n,[round(q/K/PX,4) for q in px([(lo,la)])[0]])
iv=Transformer.from_crs(2157,4326,always_xy=True); print("beach .642,.665",iv.transform(w+.642*5000,nn-.665*5000)[::-1])
