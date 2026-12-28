"""Cuts free recordings into the loops and hits the game plays: www/assets/snd/recorded.json.
Usage: python build.py <folder with the recordings as <freesound id>.mp3>   (needs numpy, scipy and ffmpeg)
Sources and licences: www/assets/snd/CREDITS.md. A loop is written with 0.2 s of itself before and after, so the player can set exact
loop points whatever the codec adds."""
import sys,os,json,base64,subprocess,numpy as np
from scipy import signal
SRC=sys.argv[1];OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../www/assets/snd/recorded.json');SR=44100;rng=np.random.default_rng(7);PAD=int(.2*SR)
def load(f,a=0,b=None,ch=1):
    c=['ffmpeg','-v','error','-ss',str(a)]+(['-t',str(b-a)] if b else [])+['-i',f'{SRC}/{f}.mp3','-ac',str(ch),'-ar',str(SR),'-f','f32le','-'];x=np.frombuffer(subprocess.run(c,capture_output=True).stdout,np.float32).astype(float);return x.reshape(-1,ch).T
def filt(x,lo=None,hi=None,n=3):
    if lo: x=signal.sosfiltfilt(signal.butter(n,lo,'high',fs=SR,output='sos'),x)
    if hi: x=signal.sosfiltfilt(signal.butter(n,hi,'low',fs=SR,output='sos'),x)
    return x
def loop(x,xf=.35):
    k=int(xf*SR);w=np.sin(np.linspace(0,np.pi/2,k));y=x[:,:-k].copy();y[:,:k]=y[:,:k]*w+x[:,-k:]*w[::-1];return y
def level(x): # even out slow swells, so a loop never seems to breathe
    e=np.sqrt(signal.sosfiltfilt(signal.butter(2,.7,'low',fs=SR,output='sos'),(x**2).mean(0),padlen=SR).clip(1e-10));m=np.median(e);return x/e.clip(m*.45,m*2.2)*m
def grains(x,sec,g=.42,drop=.25): # the same sound without its rhythm: overlapping pieces in random order, the loudest and faintest left out
    n=int(g*SR)//4*4;h=n//4;w=np.hanning(n+1)[:-1];st=np.arange(0,x.shape[1]-n,h);p=np.array([(x[:,s:s+n]**2).mean() for s in st]);ok=st[(p>np.quantile(p,drop))&(p<np.quantile(p,1-drop/2))];N=int(sec*SR)//h*h;y=np.zeros((x.shape[0],N));last=-1
    for i in range(0,N,h):
        s=rng.choice(ok)
        while abs(s-last)<n: s=rng.choice(ok)
        last=s;q=x[:,s:s+n];q=q*w*np.median(np.sqrt(p))/np.sqrt((q**2).mean());idx=(i+np.arange(n))%N;y[:,idx]+=q
    return y
def untone(x,over=1.6): # fans without the steady whistle a recording catches: no line stands out of its neighbourhood
    f,t,S=signal.stft(x,SR,nperseg=8192,noverlap=6144);A=np.abs(S).mean(-1,keepdims=True);m=np.stack([signal.medfilt(a[:,0],61) for a in A])[...,None]*over;_,y=signal.istft(S*np.minimum(1,m/np.maximum(A,1e-12)),SR,nperseg=8192,noverlap=6144);return y[:,:x.shape[1]]
def comb(x): # the tones of a horn without the noise behind them
    f,t,S=signal.stft(x,SR,nperseg=8192,noverlap=6144);A=np.abs(S);m=A>np.stack([signal.medfilt(a,(101))*4 for a in A.mean(-1)])[...,None] if x.ndim>1 else None;m=signal.convolve(m.astype(float),np.ones((1,3,1))/3,'same').clip(0,1);_,y=signal.istft(S*m,SR,nperseg=8192,noverlap=6144);return y[:,:x.shape[1]]
R={}
def put(name,x,kind,rate='96k',rms=-20,**o):
    x=np.atleast_2d(x);L=x.shape[1]/SR
    if kind=='loop': x=x*10**(rms/20)/np.sqrt((x**2).mean());pk=np.abs(x).max();x=np.tanh(x/.9)*.9 if pk>.9 else x;x=np.concatenate([x[:,-PAD:],x,x[:,:PAD]],1);o.update(a=.2,len=round(L,5))
    else: x=x*.8/np.abs(x).max()
    c=subprocess.run(['ffmpeg','-v','error','-f','f32le','-ar',str(SR),'-ac',str(x.shape[0]),'-i','-','-c:a','libmp3lame','-b:a',rate,'-f','mp3','-'],input=x.T.astype(np.float32).tobytes(),capture_output=True);assert len(c.stdout)>1500,(name,c.stderr[:300],len(c.stdout),x.shape,np.isnan(x).sum(),np.abs(x).max())
    R[name]=dict(kind=kind,d=base64.b64encode(c.stdout).decode(),**o);print(name,kind,round(L,2),'s',x.shape[0],'ch',len(c.stdout)//1024,'KB')
    if os.environ.get('WAV'): subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac',str(x.shape[0]),'-i','-',f'{os.environ["WAV"]}/{name}.wav'],input=x.T.astype(np.float32).tobytes())
# wheels of a train passing: fast and slow, their rhythm taken out (every axle of the game's own train puts it back)
put('wheelsFast',grains(filt(filt(load('239933',22.5,45.5),45),None,5200,1),7,.62),'loop',v=24)
put('wheelsSlow',grains(filt(load('239931',113,133),45),7,.62),'loop',v=6)
# hits of single wheels on joints, cut out of the slow train
x=filt(load('239931',113,133),70)[0];e=np.sqrt(np.convolve(x**2,np.ones(220)/220,'same'));q=signal.medfilt(e[::44],401);r=e[::44]/q.clip(1e-6);i,_=signal.find_peaks(r,height=2,distance=120);i=sorted(i,key=lambda k:-r[k])[:14];hits=[]
for k in i:
    s=k*44-int(.012*SR);h=x[max(0,s):s+int(.2*SR)].copy()
    if len(h)<.2*SR: continue
    h*=np.concatenate([np.linspace(0,1,130),np.ones(len(h)-130)])*np.exp(-np.arange(len(h))/SR*14);hits.append(h/np.abs(h).max())
for n,h in enumerate(hits[:6]): put(f'joint{n}',h,'hit','96k')
# running, as heard inside: the driver's cab
put('inside',grains(filt(load('98295',8,64),35),7,.8),'loop',v=22)
# Indian diesel pulling hard (its crank turns once in 0.0852 s: 704 rpm), and a big diesel standing
x=filt(load('239931',98.6,104.0),32);ac=lambda x,a,b:a+int(np.argmax(signal.correlate(x[0],x[0],'full',method='fft')[x.shape[1]-1:][a:b]))
def cycles(x,c,sec): # cut on whole engine cycles
    p=ac(x,int(c*.94*SR),int(c*1.06*SR));n=int(sec*SR/p);return p,n
p,n=cycles(x,.1704,4.2);k=int(.35*SR);n=min(n,(x.shape[1]-k)//p);put('dieselLoad',loop(level(x)[:,:n*p+k]),'loop',rpm=round(120/(p/SR)));print('   cycle',round(p/SR,4))
put('dieselIdle',loop(level(untone(filt(load('417553',6,15.35),32),2.4))),'loop')
put('emdIdle',loop(level(untone(filt(load('234678',30,39.35),30),1.8))),'loop')
# electric: fans and transformer of a standing train
put('electric',loop(untone(filt(load('700034',.05,2.15),35,1500)),.3),'loop'); put('electric2',loop(untone(filt(load('647663',.05,2.25),35,1300)),.3),'loop') # without the thin whistle of its converter
# electric motors and gears as the train gathers speed: their song is followed, straightened to one pitch (f) and freed of the mains hum, so that
# the game can play it at the pitch of any speed; and the hum of transformer and converter while it pulls away
x=load('676747',44,86);f,t,Sx=signal.stft(x,SR,nperseg=8192,noverlap=7168);A=np.abs(Sx[0]);guess=np.interp(t+44,[44,52,60,70,80,87],[385,445,490,533,575,602]);f0=np.array([f[(f>g-22)&(f<g+22)][np.argmax(A[(f>g-22)&(f<g+22),i]*(np.abs((f[(f>g-22)&(f<g+22)]+15)%100-15)>7))] for i,g in enumerate(guess)])
f0=np.polyval(np.polyfit(t,signal.medfilt(f0,31),5),t);hum=np.abs((f+50)%100-50)<4.5;Q=A.copy();idx=np.arange(len(f))
for i in range(A.shape[1]): Q[hum,i]=np.minimum(A[hum,i],np.interp(idx[hum],idx[~hum],A[~hum,i]))
_,y=signal.istft(Sx*(Q/np.maximum(A,1e-9))[None],SR,nperseg=8192,noverlap=7168);n=y.shape[1];tt=np.arange(n)/SR;ph=np.cumsum(np.interp(tt,t,f0))/SR;REF=480;u=np.arange(0,ph[-1],REF/SR);y=np.interp(np.interp(u,ph,np.arange(n)),np.arange(n),y[0])[None]
f,t,Sx=signal.stft(y,SR,nperseg=8192,noverlap=6144);A=np.abs(Sx[0]);B=signal.convolve(A,np.ones((1,9))/9,'same');M=np.stack([signal.medfilt(b,61) for b in B.T],1);own=np.abs((f+REF/2)%REF-REF/2)<14;G=np.minimum(1,1.35*M/np.maximum(B,1e-9));G[own]=1 # what still slides through is hum: only the motor's own notes may stand out
_,y=signal.istft(Sx*G[None],SR,nperseg=8192,noverlap=6144)
print('   motor song',f0[[0,len(f0)//2,-1]].round(),'Hz');y=level(filt(y,110,5200));k=.4;seg=y[:,int(4*SR):int(12.4*SR)];put('motor',loop(seg,k),'loop',f=REF)
put('pullHum',loop(level(filt(load('676747',3.0,7.6),70,1900)),.35),'loop')
# two-tone horn of an Indian engine, freed of the noise behind it
h=comb(filt(load('239933',.35,4.35),200));put('horn',loop(level(h)[:,int(.3*SR):int(3.6*SR)],.5),'loop',f=282.6)
put('rainHeavy',loop(level(filt(load('883604',20,29.35,2),60))),'loop','128k');put('rainLight',loop(level(filt(load('528811',20,29.35,2),90))),'loop','128k')
for n,(a,b) in enumerate([(1.6,12),(44.6,55),(77,89)]): x=filt(load('717845',a,b),25);k=x.shape[1];x*=np.minimum(1,np.arange(k)/900)*np.minimum(1,(k-np.arange(k))/(2.5*SR));put(f'thunder{n}',x,'hit','80k')
if os.path.exists(f'{SRC}/797578.mp3'): put('crowd',loop(level(filt(load('797578',*json.loads(os.environ.get('CROWD','[46,56.35]')),2),120))),'loop','112k')
json.dump(R,open(OUT,'w'),separators=(',',':'));print(round(os.path.getsize(OUT)/1e6,2),'MB')
