"""Start page, 1: reads the height model of Lantmäteriet (1 m, CC0) by way of Mapterhorn. Order: fetch, pre, shade, tiles, depth."""
import sys,math,io,requests,numpy as np
from concurrent.futures import ThreadPoolExecutor
from pmtiles.reader import Reader
from PIL import Image
B="https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/mapterhorn/mapterhorn/"
S=requests.Session(); cache={}
def src(name):
    def g(o,l):
        k=(name,o,l)
        if k not in cache:
            r=S.get(B+name+".pmtiles",headers={"Range":f"bytes={o}-{o+l-1}"},timeout=30); r.raise_for_status(); cache[k]=r.content
        return cache[k]
    return Reader(g)
R={}
def tile(z,x,y):
    n="planet" if z<=12 else f"6-{x>>(z-6)}-{y>>(z-6)}"
    if n not in R: R[n]=src(n)
    d=R[n].get(z,x,y)
    if d is None: return None
    a=np.asarray(Image.open(io.BytesIO(d)).convert("RGB")).astype("f4"); return a[...,0]*256+a[...,1]+a[...,2]/256-32768
def xy(lon,lat,z):
    n=2**z; return (lon+180)/360*n,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
def area(lon0,lat0,lon1,lat1,z):
    x0,y0=map(int,xy(lon0,lat1,z)); x1,y1=map(int,xy(lon1,lat0,z)); J=[(x,y) for y in range(y0,y1+1) for x in range(x0,x1+1)]
    tile(z,*J[0])
    with ThreadPoolExecutor(12) as e: T=list(e.map(lambda j:tile(z,*j),J))
    H=np.full(((y1-y0+1)*512,(x1-x0+1)*512),np.nan,"f4")
    for (x,y),t in zip(J,T):
        if t is not None: H[(y-y0)*512:(y-y0+1)*512,(x-x0)*512:(x-x0+1)*512]=t
    return H,(x0,y0),sum(t is None for t in T)
