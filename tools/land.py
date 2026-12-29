"""The ground of aronstadler.html: laser scans of real places, joined into one land without a visible seam.
    python3 tools/land.py <folder with the LiDAR screenshots>      (from the site's root; numpy, scipy, opencv, PyMaxflow, pyamg)
1. Heights from light. The scans are shaded with the usual formula (light from the north-west, 45 degrees high; level ground
   is grey 181). Solved for the slope towards the light and summed up, the shading gives back the form of the ground.
2. Joining. The scans are laid over one another; a minimum cut leads each seam to where both grounds look most alike, and
   the pictures are blended there band by band. All keep their size and their light, none is turned.
3. One height for all, solved from the slopes of all scans together, with the sea at zero.
Writes assets/terrain/land.webp (the scans' own shading, 40..255; 0 is water), land-s.webp (half size, phones) and
land-h.png (R and G: height, 16 bit; B: water). Scans: Lantmäteriet."""
import warnings, scipy.sparse as sp, pyamg, maxflow, os
import glob,sys,numpy as np,cv2,scipy.fft as F
fs=sorted(glob.glob(sys.argv[1]+'/*2026-08-05*'))
def load(k):
    a=cv2.imread(fs[k]).astype(np.float32); b,g,r=a[...,0],a[...,1],a[...,2]
    col=(np.abs(b-r)>6)|(np.abs(g-r)>6)
    # everything that is not grey (map sheets, buttons, lines) counts as level water
    col=cv2.dilate(col.astype(np.uint8),np.ones((5,5)))>0
    I=g.copy(); I[col]=181; bx=np.zeros(I.shape,bool); bx[:, -72:]=1
    if 23<=k<=29: bx[:300,-90:]=1; bx[-130:,-130:]=1
    return I,col
def p_of(I,q2):
    s=np.clip(I/256.0,0,1); s2=s*s; A=.5-s2; A=np.where(np.abs(A)<1e-4,1e-4,A)
    D=np.clip(1-4*A*(.5-s2*(1+q2)),0,None); return np.clip((-1+np.sqrt(D))/(2*A),-1.5,1.0)
def heights(I,mu=.12,eps=1/900.,it=4):
    h,w=I.shape
    H,W=F.next_fast_len(h+500),F.next_fast_len(w+500)
    wy=2*np.pi*F.fftfreq(H)[:,None].astype(np.float32); wx=2*np.pi*F.rfftfreq(W)[None].astype(np.float32)
    wd=(wx+wy)/np.sqrt(2); wq=(wx-wy)/np.sqrt(2); den=wd**2+mu*wq**2+(2*np.pi*eps)**2*.6; den[0,0]=1
    q=np.zeros_like(I)
    for _ in range(it):
        p=p_of(I,q*q); p=np.pad(p,((250,H-h-250),(250,W-w-250)),'linear_ramp').astype(np.float32)
        P=F.rfft2(p,workers=2); Z=-1j*wd*P/den; z=F.irfft2(Z,(H,W),workers=2); q=np.clip(F.irfft2(1j*wq*Z,(H,W),workers=2)[250:250+h,250:250+w],-1.2,1.2).astype(np.float32)
    return z[250:250+h,250:250+w].astype(np.float32)
def shade(z,az=315,el=45,k=1):
    gx=cv2.Sobel(z,cv2.CV_32F,1,0,ksize=3)/8*k; gy=cv2.Sobel(z,cv2.CV_32F,0,1,ksize=3)/8*k
    a,e=np.radians(az),np.radians(el); return np.clip(((-gx*np.sin(a)+gy*np.cos(a))*np.cos(e)+np.sin(e))/np.sqrt(1+gx*gx+gy*gy),0,1)

# ── joining ──
N=3584; q=8
# scan, scale, x, y (left upper corner on the canvas), core: parts that must stay [x0,y0,x1,y1] in the scan (0..1)
L=[(13,1.0,-260,1040,[]),
   (18,1.0,-40,-60,[(.04,.14,.66,.78)]),
   (20,.96,1500,-60,[(.24,.02,.60,.72)]),
   (16,1.0,1330,900,[(.29,.10,.75,.84)]),
   (14,.93,-130,2190,[(.06,.20,.80,.62)]),
   (12,1.03,1240,2110,[(.34,.28,.72,.92)])]
I=np.full((N,N),181,np.float32); G=np.zeros((2,N,N),np.float32); V=np.zeros((N,N),bool); W=np.ones((N,N),bool); S=np.full((N,N),-1,np.int8)
def level(I):                                    # large areas of exactly level grey: water
    m=((I>179.5)&(I<182.5)).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
    n,l,st,_=cv2.connectedComponentsWithStats(m,connectivity=4); ok=st[:,4]>5000; ok[0]=False; return ok[l]
def multiband(a,b,m,n=6):
    ga,gb,gm=[a],[b],[m]
    for _ in range(n): ga.append(cv2.pyrDown(ga[-1])); gb.append(cv2.pyrDown(gb[-1])); gm.append(cv2.pyrDown(gm[-1]))
    o=ga[-1]*(1-gm[-1])+gb[-1]*gm[-1]
    for i in range(n-1,-1,-1):
        s=(ga[i].shape[1],ga[i].shape[0]); o=cv2.pyrUp(o,dstsize=s)+(ga[i]-cv2.pyrUp(ga[i+1],dstsize=s))*(1-gm[i])+(gb[i]-cv2.pyrUp(gb[i+1],dstsize=s))*gm[i]
    return o
def feat(I): # what the ground looks like: brightness, roughness at two scales
    b=cv2.GaussianBlur(I,(0,0),6); r=np.sqrt(np.maximum(0,cv2.GaussianBlur((I-b)**2,(0,0),8))); B=cv2.GaussianBlur(I,(0,0),24)
    return [cv2.resize(x,None,fx=1/q,fy=1/q,interpolation=cv2.INTER_AREA) for x in (b,r*2.2,B)]
def rough(seed,parts):                           # an uneven field, coarse to fine
    g_=np.random.default_rng(seed); return sum(a*cv2.resize(g_.normal(size=(c_,c_)).astype(np.float32),(N,N),interpolation=cv2.INTER_CUBIC) for c_,a in parts)
for li,(k,s,x,y,core) in enumerate(L):
    P,col=load(k); P=P[:, :2560-76]; z=heights(P); w=level(P)
    if s!=1: sz=(int(P.shape[1]*s),int(P.shape[0]*s)); P=cv2.resize(P,sz,interpolation=cv2.INTER_AREA); z=cv2.resize(z,sz,interpolation=cv2.INTER_AREA)*s; w=cv2.resize(w.astype(np.uint8),sz,interpolation=cv2.INTER_NEAREST)>0
    gx=np.zeros_like(z); gy=np.zeros_like(z); gx[:,:-1]=np.diff(z,axis=1); gy[:-1]=np.diff(z,axis=0); gx[w]=0; gy[w]=0
    h0,w0=P.shape; x,y=x//q*q,y//q*q
    X0,Y0,X1,Y1=max(x,0),max(y,0),min(x+w0,N)//q*q,min(y+h0,N)//q*q; sl=(slice(Y0,Y1),slice(X0,X1)); ps=(slice(Y0-y,Y1-y),slice(X0-x,X1-x))
    P,gx,gy,w=P[ps],gx[ps],gy[ps],w[ps]; hh,ww=P.shape
    keep=np.zeros((hh//q,ww//q),bool)
    if li==4:      # the lake island goes on beyond its scan; here it ends in a coast of its own
        xs=np.arange(X0,X1)[None]; hp_=cv2.GaussianBlur(P,(0,0),5)-cv2.GaussianBlur(P,(0,0),45)
        cutoff=(xs-1690)+rough(9,((9,150),(22,90),(60,42),(160,20)))[sl]-1.6*hp_>0
        cutoff=cv2.morphologyEx(cutoff.astype(np.uint8),cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))>0; P=P.copy(); P[cutoff]=181; gx[cutoff]=0; gy[cutoff]=0; w=w|cutoff
    if li==5:      # the lake island stays whole: skerries that would lie under it are left out
        n_,l_,st_,_=cv2.connectedComponentsWithStats(((~W[sl])&(S[sl]==4)).astype(np.uint8),connectivity=8); isle=l_==(1+st_[1:,4].argmax()); wide=cv2.dilate(isle.astype(np.uint8),np.ones((61,61),np.uint8))>0
        n_,l_,st_,_=cv2.connectedComponentsWithStats((~w).astype(np.uint8),connectivity=8); hit=np.unique(l_[wide]); hit=hit[(hit>0)&(st_[hit,4]<400000)]; gone=np.isin(l_,hit); P=P.copy(); P[gone]=181; gx[gone]=0; gy[gone]=0; w=w|gone
        keep=cv2.resize(cv2.dilate(isle.astype(np.uint8),np.ones((33,33),np.uint8)),(ww//q,hh//q),interpolation=cv2.INTER_NEAREST)>0
    vo=cv2.resize(V[sl].astype(np.uint8),(ww//q,hh//q),interpolation=cv2.INTER_NEAREST)>0
    fo,fn=feat(I[sl]),feat(P); d=sum(np.abs(a-b)*c for a,b,c in zip(fo,fn,(1,1,.8))); steep=np.maximum(np.abs(fo[2]-181),np.abs(fn[2]-181))
    c=2+d+.35*steep+.25*np.maximum(fo[1],fn[1])
    small=lambda m: cv2.resize(m.astype(np.float32),(ww//q,hh//q),interpolation=cv2.INTER_AREA)
    lo,ln=1-small(W[sl]),1-small(w)
    if li==5: c=c+140*np.maximum(lo,ln)*np.abs(lo-ln)+25*np.maximum(lo,ln)      # among islands the seam keeps to the water
    rr=np.random.default_rng(k); nz=sum(cv2.resize(rr.random((c.shape[0]//a+2,c.shape[1]//a+2)).astype(np.float32),(c.shape[1],c.shape[0]),interpolation=cv2.INTER_CUBIC) for a in (28,12,5))/3; c=c*np.clip(1+5*(nz-.5),.25,3)   # let the seam wander
    g=maxflow.Graph[float](); nd=g.add_grid_nodes(c.shape)
    for st,sh in ((np.array([[0,0,0],[0,0,1],[0,0,0]]),(0,1)),(np.array([[0,0,0],[0,0,0],[0,1,0]]),(1,0))):
        g.add_grid_edges(nd,(c+np.roll(c,(-sh[0],-sh[1]),(0,1)))/2,structure=st,symmetric=True)
    new=~vo; old=np.zeros_like(vo); b=np.zeros_like(vo); b[:2]=Y0==y; b[-2:]|=(y+h0<=N); b[:,:2]|=(X0==x); b[:,-2:]|=(x+w0<=N)
    old=b&vo; hc,wc=c.shape
    for a0,b0,a1,b1 in core:
        u0,v0,u1,v1=[int((o*sz_-off)/q) for o,sz_,off in ((a0,w0,X0-x),(b0,h0,Y0-y),(a1,w0,X0-x),(b1,h0,Y0-y))]
        m=np.zeros(c.shape,np.uint8); cv2.ellipse(m,((u0+u1)//2,(v0+v1)//2),(max(1,(u1-u0)//2),max(1,(v1-v0)//2)),0,0,360,1,-1); new|=m>0
    old&=~new; old|=keep; new&=~keep; inf=1e9
    g.add_grid_tedges(nd,np.where(new,inf,0),np.where(old,inf,0)); print(k,'cut',round(g.maxflow()))
    m=(~g.get_grid_segments(nd)); m=cv2.GaussianBlur(cv2.resize(m.astype(np.float32),(ww,hh),interpolation=cv2.INTER_LINEAR),(0,0),5); M=(m>.5)
    fr=np.where(V[sl],I[sl],P)     # no blending against nothing
    I[sl]=multiband(fr,P,cv2.GaussianBlur(M.astype(np.float32),(0,0),4 if li>=4 else 15),5); f=cv2.GaussianBlur(M.astype(np.float32),(0,0),7)
    G[0][sl]=np.where(V[sl],G[0][sl]*(1-f)+gx*f,gx); G[1][sl]=np.where(V[sl],G[1][sl]*(1-f)+gy*f,gy)
    W[sl]=np.where(M,w,W[sl]); S[sl]=np.where(M,li,S[sl]); V[sl]=True
I=np.clip(I,0,255)

# ── coast and heights ──
W0=W.copy(); I=I.round()
def lev(m0,minA):
    m=((I>179.5)&(I<182.5)&m0).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8)); m=cv2.morphologyEx(m,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5)))
    n,l,st,_=cv2.connectedComponentsWithStats(m,connectivity=4); ok=st[:,4]>minA; ok[0]=False; return ok[l]
W=(W0&(S!=1))|lev(S>=4,700)|(lev(S==2,5000))|lev((S==0)|(S==3),2600)     # the braided river (scan 1) stays ground
W=cv2.medianBlur(W.astype(np.uint8),5)>0
isl=S>=4; n,l,st,_=cv2.connectedComponentsWithStats((isl&~W).astype(np.uint8),connectivity=8); thin=(st[:,4]<40)|((st[:,2]<9)|(st[:,3]<9)); thin[0]=False; W|=thin[l]
I[W]=181
land=np.isin(S,(0,1,2,3)); sea=W&~land
dist=cv2.distanceTransform((~sea).astype(np.uint8),cv2.DIST_L2,5)
rg=np.random.default_rng(4); fb=0
for o,(c,a) in enumerate(((10,.5),(24,.3),(60,.17),(150,.09))): fb=fb+a*cv2.resize(rg.normal(size=(c,c)).astype(np.float32),(N,N),interpolation=cv2.INTER_CUBIC)
hp=cv2.GaussianBlur(I,(0,0),5)-cv2.GaussianBlur(I,(0,0),40)
fine=cv2.resize(rg.normal(size=(110,110)).astype(np.float32),(N,N),interpolation=cv2.INTER_CUBIC)+.5*cv2.resize(rg.normal(size=(300,300)).astype(np.float32),(N,N),interpolation=cv2.INTER_CUBIC); reach=np.maximum(125+330*fb-2.2*hp,34+30*fine-1.2*hp); main=np.isin(S,(0,1,2,3)); edge=np.minimum(cv2.distanceTransform(main.astype(np.uint8),cv2.DIST_L2,5)+1e6*(~main),cv2.distanceTransform((~main).astype(np.uint8),cv2.DIST_L2,5)+1e6*main); new=(~sea)&(main|(edge<150))&(dist<np.clip(np.where(main,reach,reach*(1-edge/150)),-5,215+45*fine)); d5=cv2.distanceTransform((~(sea&(S==5))).astype(np.uint8),cv2.DIST_L2,5); new|=(S==4)&~sea&(d5<np.clip(.3*reach,0,90))      # and where the lake island meets the skerries
new=cv2.morphologyEx(new.astype(np.uint8),cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(7,7)))>0
# only what hangs together with the sea; tiny leftovers go
n,l,st,_=cv2.connectedComponentsWithStats((sea|new).astype(np.uint8),connectivity=4); big=st[:,4]>60000; big[0]=False; sea2=big[l]
n,l,st,_=cv2.connectedComponentsWithStats((~(sea2)).astype(np.uint8),connectivity=4); sm=st[:,4]<60; sm[0]=False; add=sm[l]&(main|(edge<150)|(d5<95)); sea2|=add
W=W|sea2; soft=cv2.GaussianBlur((sea2).astype(np.float32),(0,0),.8); I=I*(1-soft)+181*soft
G[:,W]=0
# one height for everything
M=N//2; g=np.stack([cv2.resize(x,(M,M),interpolation=cv2.INTER_AREA)*2 for x in G]); w2=cv2.resize(W.astype(np.uint8),(M,M),interpolation=cv2.INTER_NEAREST)>0; s2=cv2.resize(sea2.astype(np.uint8),(M,M),interpolation=cv2.INTER_NEAREST)>0
far=cv2.distanceTransform((~s2).astype(np.uint8),cv2.DIST_L2,5)
t=np.where(s2,0,34*(1-np.exp(-far/330))+2.5*(1-np.exp(-far/12))).astype(np.float64); lam=np.where(s2,3.0,np.where(w2,6e-5,4.5e-5))
E=sp.eye(M); D=sp.diags([-np.ones(M),np.ones(M-1)],[0,1],format='lil'); D[M-1,M-1]=0; D=D.tocsr()
Dx=sp.kron(E,D,format='csr'); Dy=sp.kron(D,E,format='csr'); g[0][:,-1]=0; g[1][-1]=0
A=(Dx.T@Dx+Dy.T@Dy+sp.diags(lam.ravel())).tocsr(); b=Dx.T@g[0].ravel().astype(np.float64)+Dy.T@g[1].ravel().astype(np.float64)+lam.ravel()*t.ravel()
ml=pyamg.ruge_stuben_solver(A,max_coarse=500); z=ml.solve(b,x0=t.ravel(),tol=1e-5,accel='cg',maxiter=60)
B0=Dx.T@g[0].ravel().astype(np.float64)+Dy.T@g[1].ravel().astype(np.float64); L0=Dx.T@Dx+Dy.T@Dy
for it in range(3):                                              # valley floors the light could not reach are lifted back into the land
    low=(z.reshape(M,M)<.45*t)&~s2; lam=np.where(s2,3.0,np.maximum(lam,np.where(low,9e-4,0))); tt=np.where(low|(lam==9e-4),.5*t,t)
    ml=pyamg.ruge_stuben_solver((L0+sp.diags(lam.ravel())).tocsr(),max_coarse=500); z=ml.solve(B0+lam.ravel()*tt.ravel(),x0=z,tol=1e-5,accel='cg',maxiter=60)
z=z.reshape(M,M).astype(np.float32)
z=np.where(s2,0,np.maximum(z,.6))
lk=w2&~s2; n,l,st,_=cv2.connectedComponentsWithStats(lk.astype(np.uint8),connectivity=4); m=np.bincount(l.ravel(),z.ravel())/np.maximum(1,np.bincount(l.ravel())); z=np.where(lk,m[l],z)
print('height',z.min(),z.max(),np.percentile(z[~s2],[5,25,50,75,95]))

# ── files ──
T='assets/terrain/'
s=40+I*(215/255.); s=np.where(W,0,s); s=cv2.GaussianBlur(s,(0,0),.45).round().astype(np.uint8)
cv2.imwrite(T+'land.webp',s,[cv2.IMWRITE_WEBP_QUALITY,86]); cv2.imwrite(T+'land-s.webp',cv2.resize(s,(1792,1792),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_WEBP_QUALITY,84])
h=cv2.resize(z,(1024,1024),interpolation=cv2.INTER_AREA); H=np.clip(h/112.5*65535,0,65535).astype(np.uint32); w=(cv2.resize(W.astype(np.uint8)*255,(1024,1024),interpolation=cv2.INTER_AREA)>127)
cv2.imwrite(T+'land-h.png',np.dstack([w*255,H&255,H>>8]).astype(np.uint8))   # R high, G low, B water
for f in ('land.webp','land-s.webp','land-h.png'): print(f,os.path.getsize(T+f))

# ── the open sea to the south: the island cut by the lower right corner is taken out, and towards the lower edge the sea
#    level rises, so that the land ends in coasts that follow its own contours ──
from scipy import ndimage as nd
S=cv2.imread(T+'land.webp',0).astype(np.float32); hp=cv2.imread(T+'land-h.png'); wa=hp[...,0]>127; h=(hp[...,2].astype(np.float32)*256+hp[...,1])/65535*68; N=S.shape[0]
l,_=nd.label(~wa); cut=np.isin(l,[i for i in np.unique(l[-6:,600:]) if i]); rng=np.random.default_rng(4)
noise=sum(cv2.resize(rng.normal(size=(k,k)).astype(np.float32),(1024,1024),interpolation=cv2.INTER_CUBIC)*a for k,a in ((9,1.5),(27,1.1),(80,.6),(220,.25)))
v=np.linspace(0,1,1024,dtype=np.float32)[:,None]; level=np.clip((v-.875+.012*noise)/.085,0,1.4)**1.5*8; keep=(~wa)&~cut&(h>level)
l,n=nd.label(keep); big=nd.sum(keep,l,range(n+1))>14; old,_=nd.label(~wa); keep&=big[l]|(level<=0)
near=cv2.resize(keep.astype(np.float32),(N,N),interpolation=cv2.INTER_CUBIC); lost=cv2.resize(((~wa)&~keep).astype(np.uint8),(N,N),interpolation=cv2.INTER_NEAREST)>0
near=np.where(cv2.dilate(lost.astype(np.uint8),np.ones((9,9)))>0,np.clip((near-.35)/.3,0,1),1); S*=near
h=np.where(keep,np.maximum(0,h-np.maximum(level,0)*.8),np.where(wa,h,0)); H=np.clip(h/68*65535,0,65535).astype(np.uint32)
cv2.imwrite(T+'land.webp',S.round().astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,88]); cv2.imwrite(T+'land-s.webp',cv2.resize(S,(1792,1792),interpolation=cv2.INTER_AREA).round().astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,84])
cv2.imwrite(T+'land-h.png',np.dstack([(~keep)*255,H&255,H>>8]).astype(np.uint8))
