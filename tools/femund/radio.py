"""The background drone of the Aron Stadler page: the quietest stretch (96 s) of a recording by Daniel, left as it is but for three things.
Its end passes over 20 s into its beginning (a round lasts 76 s), the lows up to 200 Hz are held back a little, and the swells are evened out slowly, in part. Nothing is mixed in.
python3 radio.py <passage, 48 kHz> <out folder> [LUFS]"""
import sys,subprocess,re,numpy as np
SR=48000; A,L,X=80,76,20; n,k=L*SR,X*SR; src,out=sys.argv[1:3]; loud=float(sys.argv[3]) if len(sys.argv)>3 else -34
x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',src,'-ac','2','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout,np.float32).reshape(-1,2).astype(float)
P=4*SR; x=x[A*SR-P:(A+L+X)*SR+P]; f=np.fft.rfftfreq(len(x),1/SR)
dip=10**(-5/(1+(f/225)**6)/20)/np.sqrt(1+(22/np.maximum(f,.1))**8)          # -5 dB up to 200 Hz
def filt(h): return np.fft.irfft(np.fft.rfft(x,axis=0)*h[:,None],len(x),axis=0)[P:P+n+k]
y=filt(dip); w=filt(dip/np.sqrt(1+(110/np.maximum(f,1))**4))
u=np.arange(k)/k; r=np.sin(u*np.pi/2)[:,None]
def faded(a): z=a.copy(); z[:k]*=r; z[n:]*=r[::-1]; return z
def ring(z): b=z[:n].copy(); b[:k]+=z[n:]; return b
e=(ring(faded(w)).reshape(L*4,-1,2)**2).mean((1,2)); d=np.minimum(np.arange(L*4),L*4-np.arange(L*4))/4; g=np.exp(-.5*(d/4)**2); s=np.fft.irfft(np.fft.rfft(e)*np.fft.rfft(g/g.sum()),L*4)
G=(s/s.mean())**-.32; print('gain in dB, least and most',(20*np.log10([G.min(),G.max()])).round(1)); y*=np.interp((np.arange(n+k)/SR-.125)%L,np.arange(L*4)/4,G,period=L)[:,None]
z=faded(y); b=ring(z); at=int(np.convolve(np.r_[s*G**2,s*G**2],np.ones(40)/40,'valid')[:L*4].argmin()/4); print('quietest place in the round:',at,'s')
def write(a,name): subprocess.run(['ffmpeg','-v','error','-y','-f','f64le','-ac','2','-ar',str(SR),'-i','-','-c:a','pcm_s24le',f'{out}/{name}'],input=a.tobytes())
def I(name): return float(re.findall(r'I:\s+(-[\d.]+) LUFS',subprocess.run(['ffmpeg','-nostats','-i',f'{out}/{name}','-af','ebur128=framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr)[-1])
write(b,'loop.wav'); c=10**((loud-I('loop.wav'))/20); write(np.roll(b,-at*SR,0)*c,'loop.wav'); write(z*c,'round.wav'); print('LUFS',I('loop.wav'),'peak',np.abs(b*c).max().round(3))
