import numpy as np,cv2
D=np.load('e4.npy'); V=np.load('v4.npy'); LOW,HIGH=529,1460; print(D.min(),D.max())
def put(n,D,V,q):
    h=np.round((D-LOW)/(HIGH-LOW)*65535/q).astype('i4')*q; h=np.clip(h,0,65535); w=np.round(V*15).astype('i4')*17; o=np.stack([h>>8,h&255,w],-1).astype('u1'); cv2.imwrite(n,o[...,::-1],[cv2.IMWRITE_PNG_COMPRESSION,9,cv2.IMWRITE_PNG_STRATEGY,1]); print(n,o.shape,round((HIGH-LOW)*q/65535,2))
import os; os.makedirs('out',exist_ok=True); put('out/height.png',D,V,32); put('out/height-s.png',np.load('e5.npy'),np.load('v5.npy'),128)
