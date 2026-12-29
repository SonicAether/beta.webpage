"""Start page, 5: the tiles in six steps, for assets/start/."""
import numpy as np,cv2,math,time,os,json,sys
from multiprocessing import get_context
from PIL import Image
OUT="map/"; T=1024; Q=[62,72,82,85,86,88]; HX=(8,27,4,18)
def cut(a,y,x,p=8):
    h,w=a.shape; ys=np.clip(np.arange(y-p,y+T+p),0,h-1); xs=np.clip(np.arange(x-p,x+T+p),0,w-1); return np.asarray(a[ys[0]:ys[-1]+1,xs[0]:xs[-1]+1])[ys-ys[0]][:,xs-xs[0]].astype("f4")
def up(a,ty,tx,p=4):
    n=T//2; h,w=a.shape; ys=np.clip(np.arange(ty*n-p,ty*n+n+p),0,h-1); xs=np.clip(np.arange(tx*n-p,tx*n+n+p),0,w-1); return cv2.resize(np.asarray(a[ys[0]:ys[-1]+1,xs[0]:xs[-1]+1])[ys-ys[0]][:,xs-xs[0]].astype("f4"),None,fx=2,fy=2,interpolation=cv2.INTER_LINEAR)
def one(j):
    cv2.setNumThreads(1); k,tx,ty=j; L=lambda f:np.load(f,mmap_mode="r")
    if k==0:
        H=cut(L("d0.npy"),ty*T,tx*T); m=cv2.GaussianBlur(((H>.36)&(cv2.dilate(up(L("land1.npy"),ty,tx),np.ones((3,3)))>.5)).astype("f4")*(cv2.GaussianBlur(up(L("lake1.npy"),ty,tx),(0,0),1.5)<.5),(0,0),.8)
    else: m=cut(L(f"m{k}.npy"),ty*T,tx*T)
    m=m[8:-8,8:-8]; m[max(0,24576//2**k-ty*T):]=0
    if m.max()<.02: return (k,tx,ty,0)
    s=cut(L(f"s{k}.npy"),ty*T,tx*T)
    if k: s=s+.4*(s-cv2.GaussianBlur(s,(0,0),1.0))
    v=np.clip(np.round(s[8:-8,8:-8]),0,255).astype("u1"); f=f"{OUT}{k}/{tx}-{ty}.webp"
    Image.fromarray(np.dstack([v,v,v,np.clip(m*255,0,255).astype("u1")])).save(f,quality=Q[k],alpha_quality=80,method=4); return (k,tx,ty,os.path.getsize(f))
if __name__=="__main__":
    t=time.time()
    if not os.path.exists("m5.npy"):
        s=np.load("s0.npy",mmap_mode="r"); m=np.load("land1.npy").astype("f4")
        r=np.zeros((12288,16384),"f4")
        for y in range(0,24576,2048): r[y//2:y//2+1024]=cv2.resize(np.asarray(s[y:y+2048]),(16384,1024),interpolation=cv2.INTER_AREA)
        m=cv2.GaussianBlur(m,(0,0),.5); np.save("s1.npy",r); np.save("m1.npy",m)
        for k in range(2,6):
            z=(r.shape[1]//2,r.shape[0]//2); r=cv2.resize(r,z,interpolation=cv2.INTER_AREA); m=cv2.resize(m,z,interpolation=cv2.INTER_AREA); np.save(f"s{k}.npy",r); np.save(f"m{k}.npy",m)
    print("pyramid",round(time.time()-t,1),flush=True)
    for k in range(6): os.makedirs(OUT+str(k),exist_ok=True)
    J=[(k,x,y) for k in range(6) for y in range(math.ceil(24/2**k)) for x in range(32//2**k) if k or (HX[0]<=x<HX[1] and HX[2]<=y<HX[3])]
    with get_context("spawn").Pool(4) as p: q=p.map(one,J,chunksize=2)
    for k in range(6): z=[i[3] for i in q if i[0]==k]; print(k,len(z),sum(i>0 for i in z),round(sum(z)/1e6,2),"MB")
    open("tiles.js","w").write("window.START_TILES = "+json.dumps([" ".join(f"{i[1]}-{i[2]}" for i in q if i[0]==k and i[3]) for k in range(6)])+";\nwindow.START_FINE = "+json.dumps(HX)+";                    // the finest step covers only these columns and rows\n")
    d=np.load("dist.npy"); n=cv2.GaussianBlur(np.exp(-d/5.5).astype("f4"),(0,0),1.2); cv2.imwrite("map/shore.png",(n*255).clip(0,255).astype("u1")); print(round(time.time()-t,1))
