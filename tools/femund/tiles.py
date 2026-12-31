"""The land as tiles of 2048 pixels in six steps, 1 to 32 m a pixel (0 .. 5). One grey picture of 2048 x 3072 for each:
above, the shading from many sides; below left, the local height at half the scale; below right, for the two finest steps,
the shape of the ground against the 16 m heights at a quarter of the scale, and the water. The page mixes the colours from these.
The two finest steps are packed by four: <step>/<x>-<y>.bin, four lengths and four avif; the others are <step>/<x>-<y>.avif."""
import numpy as np,cv2,os,sys,time,io,struct
from multiprocessing import Pool
from PIL import Image
from look import multi
T=2048; H0,W0=61440,49152; Q={0:22,1:25,2:56,3:58,4:66,5:74}; OUT='tiles2'
def local(D,k,span): return np.clip((D-cv2.blur(D,(k,k)))/span*.5+.5,0,1).astype('f4')
def cut(name,y,x,h,w):
    a=np.load(name,mmap_mode='r'); ys=np.clip(np.arange(y,y+h),0,a.shape[0]-1); xs=np.clip(np.arange(x,x+w),0,a.shape[1]-1); return np.array(a[ys[0]:ys[-1]+1,xs[0]:xs[-1]+1])[ys-ys[0]][:,xs-xs[0]]
def ground(k,y,x,h,w):
    if k: return cut(f'e{k}.npy',y,x,h,w)
    D=cut('d0.npy',y,x,h,w); g=4; ay,ax=y//4-g,x//4-g; n,m=h//4+2*g+1,w//4+2*g+1; V=cut('v2.npy',ay,ax,n,m)
    if V.max()<=0: return D
    F=cut('f2.npy',ay,ax,n,m); oy,ox=y-ay*4,x-ax*4; S=np.clip(cv2.resize(V,None,fx=4,fy=4,interpolation=cv2.INTER_LINEAR)*2-.7,0,1)[oy:oy+h,ox:ox+w]; G=np.repeat(np.repeat(F,4,0),4,1)[oy:oy+h,ox:ox+w]; return D*(1-S)+G*S
def planes(k,tx,ty,p=16):
    y,x=ty*T,tx*T; D=ground(k,y-p,x-p,T+2*p,T+2*p); r=[a[p:-p,p:-p] for a in (multi(D,2**k),local(D,21,.5))]
    o=np.full((T+T//2,T),.5,'f4'); o[:T]=r[0]; o[T:,:T//2]=cv2.resize(r[1],(T//2,T//2),interpolation=cv2.INTER_AREA)
    if k<2:
        n=T*2**k//4; g=2; a,b=ty*n,tx*n; R=cut('e2.npy',a,b,n,n)-cv2.resize(cut('e4.npy',a//4-g,b//4-g,n//4+2*g,n//4+2*g),None,fx=4,fy=4,interpolation=cv2.INTER_LINEAR)[g*4:-g*4,g*4:-g*4]
        if k: R=cv2.resize(R,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA)
        o[T:T+512,T//2:T//2+512]=np.sign(R)*np.sqrt(np.minimum(np.abs(R)/16,1))*.5+.5
        w=cut('v2.npy',a,b,n,n); o[T:T+512,T//2+512:]=cv2.resize(w,(512,512),interpolation=cv2.INTER_AREA)
    return o
def picture(k,tx,ty):
    b=io.BytesIO(); Image.fromarray(np.round(np.clip(planes(k,tx,ty),0,1)*255).astype('u1')).save(b,'avif',quality=Q[k],speed=7,subsampling='4:0:0',max_threads=1); return b.getvalue()
def one(j):
    cv2.setNumThreads(1); k,tx,ty=j; fn=f'{OUT}/{k}/{tx}-{ty}.'+('bin' if k<2 else 'avif'); w,h=nums(k)
    if k<2: d=[picture(k,a,b) if a<w and b<h else b'' for b in (ty*2,ty*2+1) for a in (tx*2,tx*2+1)]; d=struct.pack('<4I',*map(len,d))+b''.join(d)
    else: d=picture(k,tx,ty)
    open(fn,'wb').write(d); return k,len(d)
nums=lambda k:(-(-W0//(T<<k)),-(-H0//(T<<k)))
if __name__=="__main__":
    t=time.time()
    for k in map(int,sys.argv[1].split(',')):
        os.makedirs(f'{OUT}/{k}',exist_ok=True); w,h=nums(k)
        if k<2: w,h=-(-w//2),-(-h//2)
        with Pool(4) as p: r=p.map(one,[(k,x,y) for y in range(h) for x in range(w)],chunksize=1)
        print(k,len(r),round(sum(b for a,b in r)/1e6,1),'MB',round(time.time()-t,1),flush=True)
