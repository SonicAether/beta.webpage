"""The two finest steps once more, with more left in them: single avif for each tile, near the path and the lake tracks finest of all.
python3 finer.py <step> ; then python3 finer.py pack  puts them by four into <step>/<x>-<y>.bin, as the page reads them."""
import sys,os,io,struct,json,re,numpy as np,cv2
from multiprocessing import Pool
from PIL import Image
import tiles as t
OUT='tiles3'; HERE='/mnt/project-files/aron-stadler/femundsmarka/'
def near(k):
    P=[json.load(open(HERE+'wanderung/trail.json'))]+[json.loads(m) for l in open(HERE+'seite/assets/femund-data.js') if 'album: "rivers"' in l for m in re.findall(r'at: (\[\[.*?\]\])',l)]
    Q=np.vstack([np.array(p,float)[:,:2] for p in P]); s=64*2**k; return lambda x,y: np.hypot(np.maximum(0,np.abs(Q[:,0]-(x+.5)*s)-s/2),np.maximum(0,np.abs(Q[:,1]-(y+.5)*s)-s/2)).min()
def one(j):
    cv2.setNumThreads(1); k,x,y,d=j; f=f'{OUT}/{k}/{x}-{y}.avif'
    if os.path.exists(f): return os.path.getsize(f)
    q=48 if k else 46 if d<=40 else 28; b=io.BytesIO(); Image.fromarray(np.round(np.clip(t.planes(k,x,y),0,1)*255).astype('u1')).save(b,'avif',quality=q,speed=7,subsampling='4:0:0',max_threads=1,advanced={'tune':'ssim'})
    open(f+'~','wb').write(b.getvalue()); os.rename(f+'~',f); return len(b.getvalue())
def four(j):                                                     # for the private preview, whose pages hold too little: four tiles in one picture of 4096 x 6144
    cv2.setNumThreads(1); X,Y,D=j; f=f'{OUT}/quad/{X}-{Y}.webp'
    if os.path.exists(f): return os.path.getsize(f)
    o=np.vstack([np.hstack([np.round(np.clip(t.planes(0,X*2+a,Y*2+b),0,1)*255).astype('u1') for a in (0,1)]) for b in (0,1)]); b=io.BytesIO(); Image.fromarray(o).convert('RGB').save(b,'webp',quality=42 if D<=40 else 34,method=4)
    open(f+'~','wb').write(b.getvalue()); os.rename(f+'~',f); return len(b.getvalue())
if __name__=='__main__':
    if sys.argv[1]=='quad':
        os.makedirs(f'{OUT}/quad',exist_ok=True); g=near(1); J=sorted([j for j in ((x,y,g(x,y)) for y in range(15) for x in range(12)) if [j[0],j[1]] not in json.load(open('bins.json'))],key=lambda j:j[2]); n=0
        with Pool(4) as p:
            for i,s in enumerate(p.imap(four,J,chunksize=1)):
                n+=s
                if i%10==9: print('quad',i+1,len(J),round(n/1e6,1),'MB',flush=True)
        print('quad done',round(n/1e6,1),flush=True); sys.exit()
    if sys.argv[1]=='pack':
        for k in (0,1):
            os.makedirs(f'{OUT}/{k}p',exist_ok=True); w,h=t.nums(k); n=0
            for Y in range(-(-h//2)):
                for X in range(-(-w//2)):
                    d=[open(f'{OUT}/{k}/{a}-{b}.avif','rb').read() if a<w and b<h else b'' for b in (Y*2,Y*2+1) for a in (X*2,X*2+1)]; d=struct.pack('<4I',*map(len,d))+b''.join(d); open(f'{OUT}/{k}p/{X}-{Y}.bin','wb').write(d); n+=len(d)
            print(k,round(n/1e6,1),'MB')
    else:
        k=int(sys.argv[1]); w,h=t.nums(k); g=near(k); J=sorted([(k,x,y,g(x,y)) for y in range(h) for x in range(w)],key=lambda j:j[3])
        with Pool(4) as p:
            n=0
            for i,s in enumerate(p.imap(one,J,chunksize=1)):
                n+=s
                if i%20==19: print(k,i+1,len(J),round(n/1e6,1),'MB',flush=True)
        print(k,'done',round(n/1e6,1),'MB',flush=True)
