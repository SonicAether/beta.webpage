"""Start page, 3: land, lakes and the coarser steps."""
import numpy as np,cv2,time
t=time.time(); M=np.load("d0.npy",mmap_mode="r"); h,w=M.shape
# level 1 (z14) in strips
D=np.zeros((h//2,w//2),"f4"); MX=np.zeros_like(D)
for y in range(0,h,2048):
    a=np.maximum(np.asarray(M[y:y+2048]),0).reshape(1024,2,w//2,2); D[y//2:y//2+1024]=a.mean((1,3)); MX[y//2:y//2+1024]=a.max((1,3))
land=(MX>.36).astype("u1"); n,l,st,_=cv2.connectedComponentsWithStats(land,connectivity=8); 
top=np.zeros(n,"f4"); np.maximum.at(top,l.ravel()[::1],MX.ravel()); ok=(top>1.3)&(st[:,4]>=20); ok[0]=False; land=ok[l]; del l
print("land",round(land.mean(),3),"parts",int(ok.sum()),round(time.time()-t,1))
# lakes: surfaces of one constant height
g=cv2.dilate(D,np.ones((3,3)))-cv2.erode(D,np.ones((3,3))); flat=((g<.03)&land).astype("u1"); n,l,st,_=cv2.connectedComponentsWithStats(flat,connectivity=4)
big=st[:,4]>=5000; big[0]=False; lake=cv2.dilate(big[l].astype("u1"),np.ones((3,3)))>0; print("lakes",int(big.sum()),round(time.time()-t,1))
L=land&~lake
np.save("d1.npy",D); np.save("land1.npy",L); np.save("lake1.npy",lake)
s=cv2.resize(L.astype("f4"),(2048,1536),interpolation=cv2.INTER_AREA); dist=cv2.distanceTransform((s<.5).astype("u1"),cv2.DIST_L2,5)
np.save("dist.npy",dist); cv2.imwrite("mask.png",(np.stack([s*255,lake[::8,::8]*255.,s*0],-1)).astype("u1")); print(round(time.time()-t,1))
