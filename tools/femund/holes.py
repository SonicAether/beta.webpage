"""Rests of seams and gaps of the scans within the great lakes: all that lies enclosed and no higher than 0.3 m above the lake becomes water."""
import numpy as np,cv2,time,json
from water import e1 as again
t=time.time(); v=np.load('v2.npy'); e=np.load('e2.npy'); f=np.load('f2.npy'); n,l,st,_=cv2.connectedComponentsWithStats((v>.5).astype('u1'),connectivity=4); R=[]; hit=np.zeros((120,96),bool)
for b in np.where(st[:,4]>60000)[0]:
    if b==0: continue
    x,y,W,H,A=st[b]; s=np.s_[y:y+H,x:x+W]; m=(l[s]==b).astype('u1'); lv=float(np.median(f[s][m>0])); k,q,z,_=cv2.connectedComponentsWithStats(1-m,connectivity=8); top=np.full(k,-1e9,'f4'); np.maximum.at(top,q.ravel(),e[s].ravel())
    ok=(top<lv+.3)&(z[:,0]>0)&(z[:,1]>0)&(z[:,0]+z[:,2]<W)&(z[:,1]+z[:,3]<H); ok[0]=False
    if not ok.any(): continue
    g=cv2.dilate(ok[q].astype('u1'),np.ones((5,5),'u1')); keep=cv2.dilate((~ok[q]&(m==0)).astype('u1'),np.ones((3,3),'u1')); g=(g>0)&(keep==0); v[s][g]=1; f[s][g]=lv; e[s][g]=lv; R.append((int(b),round(lv,2),int(ok.sum()),int(g.sum())))
    yy,xx=np.where(g); hit[(yy+y)//128,(xx+x)//128]=True
print(R,round(time.time()-t,1)); np.save('v2.npy',v); np.save('f2.npy',f); np.save('e2.npy',e); np.save('hit.npy',hit)
E=e; V=v
for k in range(3,7): E=cv2.resize(E,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA); V=cv2.resize(V,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA); np.save(f'e{k}.npy',E); np.save(f'v{k}.npy',V)
rows=sorted({max(0,min(29,int(r*128*2+o)//1024)) for r in np.where(hit.any(1))[0] for o in (-20,0,276)}); [again(r*1024) for r in rows]; print(rows,round(time.time()-t,1))
J=[]
for k in range(1,5):
    n=2048*2**k//4*(2 if k==1 else 1); a=set()
    for r,c in zip(*np.where(hit)):
        for oy in (-45*2**k//4-8,128+45*2**k//4+8):
            for ox in (-45*2**k//4-8,128+45*2**k//4+8): a.add((int((c*128+ox)//n),int((r*128+oy)//n)))
    J+=[(k,x,y) for x,y in a if x>=0 and y>=0]
print(len(J)); json.dump(J,open('again.json','w'))
