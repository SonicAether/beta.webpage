"""How far each spot of water is from the shore: root-coded, 0 to 3200 m, one value for 16 m (assets/start/shore.png)."""
import numpy as np,cv2
m=np.load('m2.npy',mmap_mode='r'); g=(np.asarray(m)<.5).astype('u1'); d=cv2.distanceTransform(g,cv2.DIST_L2,5)*4
d=np.maximum(0,d-2); d=cv2.resize(d,(2048,1536),interpolation=cv2.INTER_AREA); d=cv2.GaussianBlur(d,(0,0),.8); v=np.sqrt(np.clip(d/3200,0,1))*255; cv2.imwrite('map/shore.png',np.round(v).astype('u1'),[cv2.IMWRITE_PNG_COMPRESSION,9]); print(d.max())
