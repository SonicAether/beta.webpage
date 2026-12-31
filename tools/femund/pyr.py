"""The coarser steps of the heights: d1 (2 m) to d6 (64 m)."""
import numpy as np,time
from multiprocessing import Pool
H,W=61440,49152
def one(y):
    M=np.load('d0.npy',mmap_mode='r'); a=np.asarray(M[y:y+2048]).reshape(1024,2,W//2,2).mean((1,3),dtype='f4'); np.load('d1.npy',mmap_mode='r+')[y//2:y//2+1024]=a
    b=a.reshape(512,2,W//4,2).mean((1,3)); np.load('d2.npy',mmap_mode='r+')[y//4:y//4+512]=b
if __name__=="__main__":
    t=time.time()
    for k in (1,2): np.lib.format.open_memmap(f'd{k}.npy',mode='w+',dtype='f4',shape=(H>>k,W>>k))
    with Pool(4) as p: p.map(one,range(0,H,2048),chunksize=1)
    D=np.load('d2.npy')
    for k in range(3,7): D=D.reshape(D.shape[0]//2,2,D.shape[1]//2,2).mean((1,3)); np.save(f'd{k}.npy',D)
    print(D.shape,round(time.time()-t,1))
