"""Start page, 4: the light on the relief, as in the map service of Lantmäteriet."""
import numpy as np,cv2,math,time
from multiprocessing import Pool
W,H=32768,24576; B=2048
def horn(D,z):
    gx=cv2.Sobel(D,cv2.CV_32F,1,0,ksize=3)/8; gy=cv2.Sobel(D,cv2.CV_32F,0,1,ksize=3)/8; c=math.sqrt(.5); return np.clip((c+z*.5*(gx+gy))/np.sqrt(1+z*z*(gx*gx+gy*gy)),0,1)*255
def job(q):
    cv2.setNumThreads(1); y,x=q; M=np.load("d0.npy",mmap_mode="r"); O=np.load("s0.npy",mmap_mode="r+"); p=4; a,b,c,d=max(0,y-p),min(H,y+B+p),max(0,x-p),min(W,x+B+p)
    s=horn(np.maximum(np.asarray(M[a:b,c:d]),0),Z); O[y:y+B,x:x+B]=np.round(s[y-a:y-a+B,x-c:x-c+B]).astype("u1")
Z=1.93
if __name__=="__main__":
    t=time.time()
    np.lib.format.open_memmap("s0.npy",mode="w+",dtype="u1",shape=(H,W))
    with Pool(4) as p: p.map(job,[(y,x) for y in range(0,H,B) for x in range(0,W,B)])
    print("shade",round(time.time()-t,1))
