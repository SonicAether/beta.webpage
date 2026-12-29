"""Start page, 2: the area on the grid SWEREF 99 TM, one value for a metre (d0.npy)."""
from get import *; import cv2,time,sys
from pyproj import Transformer
from multiprocessing import Process
E0,N1=658000,7003900; W,H=32768,24576; B=2048; R=20037508.342789244; Z=16; px=2*R/2**Z/512
def job(k,n):
    cv2.setNumThreads(1); T=Transformer.from_crs(3006,3857,always_xy=True); M=np.lib.format.open_memmap("d0.npy",mode="r+")
    ex=ThreadPoolExecutor(16)
    def one(j):
        for a in range(5):
            try: return tile(Z,*j)
            except Exception: time.sleep(1+a)
        raise SystemExit("tile")
    for q in range(k,(H//B)*(W//B),n):
        by,bx=divmod(q,W//B); e=E0+bx*B+np.arange(B)+.5; s=N1-by*B-np.arange(B)-.5; g=np.arange(0,B+32,32)
        ee,nn=np.meshgrid(E0+bx*B+g.astype(float),N1-by*B-g.astype(float)); mx,my=T.transform(ee,nn); u=(mx+R)/px; v=(R-my)/px
        x0,x1,y0,y1=int(u.min()-4)//512,int(u.max()+4)//512,int(v.min()-4)//512,int(v.max()+4)//512
        J=[(x,y) for y in range(y0,y1+1) for x in range(x0,x1+1)]; one(J[0]); S=np.zeros(((y1-y0+1)*512,(x1-x0+1)*512),"f4")
        for (x,y),t in zip(J,ex.map(one,J)):
            if t is not None: S[(y-y0)*512:(y-y0+1)*512,(x-x0)*512:(x-x0+1)*512]=t
        # the change of grid is smooth: worked out every 32 m and drawn out between
        c=(np.arange(B)+.5)/32; cx,cy=np.meshgrid(c.astype("f4"),c.astype("f4"))
        uu=cv2.remap((u-x0*512-.5).astype("f4"),cx,cy,cv2.INTER_LINEAR); vv=cv2.remap((v-y0*512-.5).astype("f4"),cx,cy,cv2.INTER_LINEAR)
        M[by*B:by*B+B,bx*B:bx*B+B]=cv2.remap(S,uu,vv,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
        cache.clear()
if __name__=="__main__":
    t=time.time(); np.lib.format.open_memmap("d0.npy",mode="w+",dtype="f4",shape=(H,W)); P=[Process(target=job,args=(k,4)) for k in range(4)]; [p.start() for p in P]; [p.join() for p in P]; print([p.exitcode for p in P],round(time.time()-t,1),flush=True)
