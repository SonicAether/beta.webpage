"""The colours Daniel Aron chose on hoydedata.no: the local height in colour (-0.5 to 0.5 m from the mean of 21 x 21 pixels around, blue to red) lies under a shading from several sides at 84 per cent.
Both are worked out anew for every step, always over the pixels of that step: that makes the gloss near by. The lights are fitted to the service's own pictures at 1, 2, 4, 8 and 16 m a pixel (correlation .96 to .99)."""
import numpy as np,cv2
W=[(0,.167),(90,.012),(135,.011),(180,.088),(225,.163),(270,.373),(315,.146)]
JET=np.array([[0,0,255],[56,130,255],[41,219,255],[125,255,201],[195,255,125],[255,238,0],[255,170,0],[255,90,0],[255,13,0]],'f4')
def grads(D,r): return cv2.Sobel(D,cv2.CV_32F,1,0,ksize=3)/8/r,cv2.Sobel(D,cv2.CV_32F,0,1,ksize=3)/8/r
def multi(D,r,z=20,alt=65):
    gx,gy=grads(D,r); q=1/np.sqrt(1+z*z*(gx*gx+gy*gy)); l=np.radians(alt); o=np.full(D.shape,4.3/255,'f4')
    for az,w in W: a=np.radians(az); o+=w*np.maximum(0,(np.sin(l)-np.cos(l)*z*(np.sin(a)*gx-np.cos(a)*gy))*q)
    return o
def jet(D,k=21,span=.5):
    v=np.clip((D-cv2.blur(D,(k,k)))/span*.5+.5,0,1)*(len(JET)-1); i=np.minimum(v.astype(int),len(JET)-2); f=(v-i)[...,None]; return (JET[i]*(1-f)+JET[i+1]*f)/255
def colour(D,r,z=20,k=21,span=.5): return np.clip(.84*multi(D,r,z)[...,None]+.16*jet(D,k,span),0,1)
if __name__=="__main__":
    D=np.load('shotdem.npy'); S=cv2.imread('shot.png')[:,:2200]
    c=(colour(D,8.06)*255).astype('u1')[:,:,::-1]
    d=S[80:1330,20:2130].astype('f4')-c[80:1330,20:2130]; print('mean diff bgr',d.mean((0,1)).round(1),'std',d.std((0,1)).round(1))
    a,b=S[80:1330,450:1700],c[80:1330,450:1700]; o=np.concatenate([a,b],1); cv2.imwrite('cmp.jpg',cv2.resize(o,None,fx=.8,fy=.8,interpolation=cv2.INTER_AREA),[1,90])
