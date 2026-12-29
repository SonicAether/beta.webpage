"""Four drones for the radio stations of the start page, made only from Daniel's own recordings as Aron Stadler.
Calm passages are read extremely slowly (their spectra, with new phases), so that single notes become standing sound.
Every movement repeats after 300 s (iii: 420 s); the file is 14 s longer, fades in and out over these 14 s, and the page lays the next
round over the end of the last one.   python3 drone.py i|ii|iii|iv <folder with the mp3s> <out.wav>"""
import sys,glob,subprocess,numpy as np
from multiprocessing import Pool
SR=44100; L=420 if sys.argv[1:2]==['iii'] else 300; X=14; LEN=(L+X)*SR
def read(f,a,b):
    r=subprocess.run(['ffmpeg','-v','error','-ss',str(a),'-t',str(b-a),'-i',f,'-ac','2','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(r,np.float32).reshape(-1,2)
def bump(c,w):                                   # 0..1, periodic over the 300 s
    return lambda p: np.exp((np.cos(2*np.pi*(p-c))-1)/w)
def layer(a):
    folder,name,t0,t1,N,st,gain,env,hp,lp,tonal,seed=a; x=read(glob.glob(f'{folder}/{name}.*')[0],t0,t1); rng=np.random.default_rng(seed); win=np.hanning(N+1)[:N].astype(np.float32); f=np.fft.rfftfreq(N,1/SR)
    h=max(N//4,(len(x)-N)//360); n=(len(x)-N)//h; M=np.empty((n,2,N//2+1),np.float32)
    for i in range(n): M[i]=np.abs(np.fft.rfft(x[i*h:i*h+N].T*win,axis=1))
    M/=np.sqrt((M**2).sum((1,2),keepdims=True)).mean()+1e-9
    e=np.sqrt((M**2).sum((1,2),keepdims=True)); M/=(e**.6+1e-6)          # even out loud and quiet moments
    k=3; Md=np.stack([np.median(M[np.arange(i-k,i+k+1)%n if n>7 else slice(None)],0) for i in range(n)])      # strokes and plucks melt away
    if name=='sketch':                                                       # its chords pass into each other
        g=np.exp(-.5*((np.arange(n)[:,None]-np.arange(n))*h/SR/1.3)**2); g/=g.sum(1,keepdims=True); Md=np.sqrt(np.einsum('ij,jcf->icf',g.astype(np.float32),Md**2)); Md/=np.sqrt((Md**2).sum((1,2),keepdims=True))**.8+1e-6
    if tonal:                                                               # keep what sings, lower the noise between
        w=max(9,int(60/(SR/N)))|1; c=np.cumsum(np.pad(Md,((0,0),(0,0),(w//2+1,w//2)),mode='edge'),2); mean=(c[:,:,w:]-c[:,:,:-w])/w; Md=Md*np.clip((Md/(mean+1e-9)-.6)/1.6,1-tonal,1)
    r=2**(st/12); 
    if st: Md=np.stack([[np.interp(f/r,f,Md[i,c]) for c in (0,1)] for i in range(n)]).astype(np.float32)
    sh=1/np.sqrt(1+(np.maximum(hp,1)/np.maximum(f,1))**6)/np.sqrt(1+(f/lp)**4); Md*=sh
    if L==420: pc=(12*np.log2(np.maximum(f,1)/440))%12; d=np.minimum(pc,12-pc); Md*=1-.7*np.exp(-.5*(d/.3)**2)      # its leading note only as a shimmer: the chord rests
    H=N//4; out=np.zeros((LEN+2*N,2),np.float32); common=np.clip((400-f)/300,0,1)
    for i in range(0,(LEN+N)//H):
        p=((i*H-N/2)/SR/L)%1; g=gain*env(p)
        if g<1e-3: rng.random(len(f)); rng.random(len(f)); continue
        q=(.5-.5*np.cos(2*np.pi*p))*(n-1.001); j=int(q); m=Md[j]*(1-q+j)+Md[j+1]*(q-j)
        a=rng.random(len(f))*2*np.pi; b=a+(rng.random(len(f))-.5)*2*np.pi*(1-common)*.8      # low notes stay in the middle, high ones open up
        s=np.fft.irfft(m*np.exp(1j*np.stack([a,b])),N,axis=1).T*win[:,None]; out[i*H:i*H+N]+=(s*g*N**.5).astype(np.float32)
    return out[N:N+LEN]
one=lambda p:.74+.20*np.cos(2*np.pi*(p-.1))+.06*np.cos(6*np.pi*(p-.3))
S={'ii':[('schoepfung',28,142,131072,0,1.0,('one',),30,5000,.3),('mother',0,58,65536,0,.62,(.36,.55),90,6000,.6),('fragile-synchronicity',0,19,65536,0,.42,(.72,.45),60,5000,.5),
  ('schoepfung',60,142,65536,12,.30,(.14,.35),420,5000,.7),('mother',0,40,32768,12,.17,(.86,.35),500,7000,.75),('earth-god',690,740,131072,0,.34,(.56,.25),50,900,.6)],
 'i':[('sketch',112,160,131072,0,1.0,('one',),45,850,.6),('sketch',112,160,65536,0,.30,(.3,.8),220,1900,.7),('sketch',112,160,131072,-12,.55,(.72,1.1),36,260,.5),
  ('sketch',112,160,65536,-12,.42,(.88,.7),240,1000,.75),('sketch',10,39.5,65536,0,.42,(.5,.22),180,1000,.7)],
 'iii':[('great-spirit',0,20,131072,-5,1.0,('one',),82,620,.7),('seelengrund',0,28,131072,-5,.26,(.42,1.4),80,700,.65),('schoepfung',200,258,131072,-5,.30,(.80,.7),110,900,.75),
  ('great-spirit',0,20,131072,7,.07,(.22,.6),300,1000,.8)],                 # a fourth lower and slower: seven minutes
 'iv':[('you-and-me',40,78,131072,0,.80,('one',),110,1500,.6),('you-and-me',88,110,131072,0,.75,(.45,.8),80,900,.6),('you-and-me',40,78,131072,-12,.60,(.95,.7),55,800,.6),
  ('fragile-synchronicity',0,19,65536,5,.24,(.70,.4),180,2000,.65),('you-and-me',0,20,65536,0,.16,(.20,.35),350,1900,.75)]}       # they read the same place, so that the chords stay together
class Env:
    def __init__(s,e): s.e=e
    def __call__(s,p): return one(p) if s.e[0]=='one' else bump(*s.e)(p)
if __name__=='__main__':
    which,folder,out=sys.argv[1:4]
    jobs=[(folder,*l[:6],Env(l[6]),*l[7:],17*i+({'ii':5,'i':9,'iii':23,'iv':41}[which])) for i,l in enumerate(S[which])]
    with Pool(2) as p: y=sum(p.map(layer,jobs,chunksize=1))
    y=y.astype(np.float64)
    if which=='iii':                                                         # its swells stay gentle (the gain itself also repeats with the round)
        e=(y[:L*SR].reshape(L,SR,2)**2).mean((1,2)); k=np.fft.rfft(np.exp(-.5*(np.minimum(np.arange(L),L-np.arange(L))/9)**2)); e=np.fft.irfft(np.fft.rfft(e)*k,L); g=(e/e.mean())**-.32; y*=np.interp((np.arange(LEN)/SR-.5)%L,np.arange(L),g,period=L)[:,None]
    y*=10**({'iii':-28.6,'iv':-28.3}.get(which,-27.4)/20)/np.sqrt((y**2).mean()); y=np.tanh(y*1.1)/1.1     # as loud as the first station
    r=np.arange(X*SR)/(X*SR); y[:X*SR]*=np.sin(r*np.pi/2)[:,None]; y[L*SR:]*=np.cos(r*np.pi/2)[:,None]
    y=np.clip(y,-.98,.98); print(which,'peak',np.abs(y).max())
    p=subprocess.Popen(['ffmpeg','-v','error','-y','-f','f32le','-ac','2','-ar',str(SR),'-i','-','-c:a','pcm_s24le',out],stdin=subprocess.PIPE); p.communicate(y.astype(np.float32).tobytes())
