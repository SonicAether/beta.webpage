"""Lakes: level ground of one height, from the 4 m step; seams and noise of the scans go, one height for each lake.
w: water 0..1 on 4 m (v2.npy), F: its level (f2.npy); then the levelled steps e1 .. e6.npy."""
import numpy as np,cv2,time,gc
from multiprocessing import Pool
def e1(y):
    cv2.setNumThreads(1); n=1024; a,b=max(0,y//2-8),y//2+n//2+8; V=np.load('v2.npy',mmap_mode='r')[a:b]; F=np.load('f2.npy',mmap_mode='r')[a:b]; D=np.asarray(np.load('d1.npy',mmap_mode='r')[y:y+n])
    o=y-a*2; S=np.clip(cv2.resize(np.array(V),None,fx=2,fy=2,interpolation=cv2.INTER_LINEAR)[o:o+n]*2-.7,0,1); G=np.repeat(np.repeat(np.array(F),2,0),2,1)[o:o+n]; m=np.load('e1.npy',mmap_mode='r+'); m[y:y+n]=D*(1-S)+G*S; m.flush()
if __name__=="__main__":
    t=time.time(); D=np.load('d2.npy'); g=cv2.GaussianBlur(D,(0,0),1.2); s=cv2.Sobel(g,cv2.CV_32F,1,0,ksize=3)/32; f=s*s; s=cv2.Sobel(g,cv2.CV_32F,0,1,ksize=3)/32; f+=s*s; del g,s
    f=(f<.0045**2).astype('u1'); f=cv2.morphologyEx(f,cv2.MORPH_OPEN,np.ones((3,3),'u1')); n,l,st,_=cv2.connectedComponentsWithStats(f,connectivity=4); del f; gc.collect()
    A=st[:,4]; mean=np.bincount(l.ravel(),D.ravel(),n)/A; q=mean.astype('f4')[l]; q-=D; q*=q; sd=np.sqrt(np.bincount(l.ravel(),q.ravel(),n)/A); del q
    ok=(A>=110)&(sd<.09)|(A>40000)&(sd<.6); ok[0]=False; w=cv2.dilate(ok[l].astype('u1'),np.ones((3,3),'u1')); del l; gc.collect(); print(int(ok.sum()),'level',round(time.time()-t,1),flush=True)
    n2,l,st,_=cv2.connectedComponentsWithStats(1-w,connectivity=4); r=D-cv2.erode(D,np.ones((9,9))); m2=np.bincount(l.ravel(),r.ravel(),n2)/st[:,4]; h=(st[:,4]<400)&(m2<.12); h[0]=False; w|=h[l].astype('u1'); del l,r; gc.collect()
    n,l,st,_=cv2.connectedComponentsWithStats(w,connectivity=8); big=st[:,4]>12000; big[0]=False; B=big[l].astype('f4'); del l; k=(61,61)          # seams across the great lakes
    s=cv2.blur(B,k); B*=D; m=cv2.blur(B,k); del B; m/=np.maximum(s,1e-4); m-=D; near=(np.abs(m)<.55)&(s>.3); del s,m; gc.collect()
    o=cv2.morphologyEx(((w>0)|near).astype('u1'),cv2.MORPH_CLOSE,np.ones((3,3),'u1')); w=((w>0)|(o>0)&near).astype('u1'); del o,near
    n,l,st,_=cv2.connectedComponentsWithStats(w,connectivity=4); lv=(np.bincount(l.ravel(),D.ravel(),n)/st[:,4]).astype('f4'); lv[0]=0; L=lv[l]; del l; gc.collect(); print(n,'lakes',round(float(w.mean()),3),round(time.time()-t,1),flush=True)
    x=w.astype('f4'); F=cv2.GaussianBlur(L,(0,0),6); del L; F/=np.maximum(cv2.GaussianBlur(x,(0,0),6),1e-3); sm=cv2.GaussianBlur(x,(0,0),.7); del x; F[sm<=0]=0; np.save('v2.npy',sm); np.save('f2.npy',F); E=D*(1-sm)+F*sm; del D,F; np.save('e2.npy',E); V=sm
    for k in range(3,7): E=cv2.resize(E,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA); V=cv2.resize(V,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA); np.save(f'e{k}.npy',E); np.save(f'v{k}.npy',V)
    print('steps',round(time.time()-t,1),flush=True); gc.collect(); np.lib.format.open_memmap('e1.npy',mode='w+',dtype='f4',shape=(30720,24576))
    with Pool(4) as p: p.map(e1,range(0,30720,1024),chunksize=1)
    print('done',round(time.time()-t,1),flush=True)
