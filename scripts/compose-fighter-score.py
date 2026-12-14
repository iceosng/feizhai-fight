#!/usr/bin/env python3
"""Generate the original Feizhai Fight soundtrack. Requires numpy, scipy and FFmpeg."""
from dataclasses import dataclass
from pathlib import Path
import math
import subprocess
import sys
import tempfile
import wave

import numpy as np
from scipy.signal import butter, sosfilt

SR=32000
SEED=97241
PI=math.pi

@dataclass(frozen=True)
class Cue:
    bpm: float
    tonic: int
    instrument: str
    low: str
    swing: float
    changes: tuple

# Root pitch relative to the tonic, quality (major/minor) and specific chart voicing.
I = (0, 'm', (0, 3, 7, 10))
VI = (-4, 'M', (0, 4, 7, 14))
IV = (5, 'm', (0, 3, 7, 10))
III = (3, 'M', (0, 4, 7, 11))
V = (-5, 'M', (0, 4, 7, 10))
VII = (-2, 'M', (0, 4, 7, 14))
CUES={
    'menu': Cue(112,57,'keys','warm',.045,(I,VI,III,VII,I,IV,VI,V,III,VII,IV,V)),
    'home': Cue(134,57,'reed','pop',.037,(I,I,IV,V,I,VI,III,VII,IV,VI,V,V)),
    'market': Cue(152,55,'wood','pop',.064,(I,VII,VI,VII,I,IV,III,V,VI,VII,I,V)),
    'tower': Cue(121,54,'reed','sub',.005,(I,VI,IV,V,I,III,VI,VII,I,VI,IV,V)),
    'roof': Cue(92,57,'keys','warm',0,(I,VI,III,VII,I,IV,VI,V,III,VII,IV,V)),
}

def eq(waveform, low, high):
    return sosfilt(butter(2,(low,high),btype='bandpass',fs=SR,output='sos'),waveform)

def midi(n):
    return 440 * 2**((n-69)/12)

def amp(t, gate, attack, release, life=1., sustain=.7):
    held = sustain + (1-sustain)*np.exp(-life*t)
    return (1-np.exp(-5.4*t/attack))*held*np.where(t<=gate,1,np.exp(-6*np.maximum(0,t-gate)/release))

def synth(kind, note, gate):
    f=midi(note)
    rel={'keys':.44,'wood':.22,'sparks':.38,'reed':.19,'pad':.61,
         'warm':.16,'pop':.09,'sub':.13,'bell':.41}[kind]
    t=np.arange(round((gate+rel)*SR))/SR
    p=2*PI*f*t
    if kind=='keys':
        e=amp(t,gate,.016,rel,5.0,.44)
        y=.80*np.sin(p + .50*np.exp(-8*t)*np.sin(p*2.0))+.15*np.sin(2*p-.25)+.085*np.sin(3*p)*np.exp(-4*t)
        y+=.028*np.sin(5.008*p)*np.exp(-32*t)
        return y*e
    if kind=='wood':
        y=(.96*np.sin(p)*np.exp(-4.1*t)+.34*np.sin(2.012*p)*np.exp(-19*t)
            +.16*np.sin(3.93*p)*np.exp(-25*t)+.069*np.sin(5.417*p)*np.exp(-42*t))
        return y*amp(t,gate,.007,rel,3.7,.44)
    if kind=='bell':
        y=.85*np.sin(p)+.38*np.sin(p*2.011)*np.exp(-19*t)+.21*np.sin(p*2.997)*np.exp(-16*t)+.058*np.sin(p*4.99)*np.exp(-37*t)
        return y*amp(t,gate,.009,rel,4.0,.39)
    if kind=='sparks':
        y=.75*np.sin(p)+.24*np.sin(2*p+.80*np.exp(-7*t)*np.sin(3*p))+.075*np.sin(5*p)*np.exp(-11*t)
        return y*amp(t,gate,.019,rel,4.8,.31)
    if kind=='reed':
        # Soft, detuned game-console reeds; avoid constant bright sawtooth.
        v=.016*np.sin(2*PI*5.1*t)*np.minimum(t*2,1)
        a=p+v
        y=.77*np.sin(a)+.20*np.sin(2*a+PI*.7)+.16*np.sin(3*a)*np.exp(-5.4*t)
        y+=.075*np.sin(5*a-.4)*np.exp(-9*t)+.19*np.sin(p*.996+.23)
        return y*amp(t,gate,.026,rel,5,.60)
    if kind=='pad':
        det=.4*np.sin(p*1.0017+.73)+.39*np.sin(p*.9989+.17)
        y=.59*np.sin(p)+det+.13*np.sin(2*p+.14*np.sin(3.2*t))+.042*np.sin(3*p)
        return y*amp(t,gate,.39,rel,1.1,.79)
    if kind=='warm':
        y=.81*np.sin(p)+.24*np.sin(2*p+.33)+.07*np.sin(3*p+.44)*np.exp(-4*t)
        return y*amp(t,gate,.025,rel,4.3,.77)
    if kind=='sub':
        y=.79*np.sin(p)+.23*np.sin(2*p+.26)+(.065+.08*np.exp(-8*t))*np.sin(3*p)
        return y*amp(t,gate,.012,rel,6.4,.65)
    slope=np.exp(-9.1*t)
    y=.80*np.sin(p+.75*slope*np.sin(p))+.27*np.sin(2*p)+(.018+.075*slope)*np.sin(3*p)+.02*np.sin(5*p)*slope
    return y*amp(t,gate,.015,rel,6.8,.67)

def drum(kind, rng):
    dur={'kick':.50,'snare':.45,'hat':.14,'open':.34,'clap':.31,'rim':.16,'shaker':.27,'tom':.31}[kind]
    t=np.arange(round(dur*SR))/SR
    noise=rng.standard_normal(len(t))
    if kind=='kick':
        return (.93*np.sin(2*PI*(48*t + 99*.038*(1-np.exp(-t/.038))))*np.exp(-11*t)
               +.14*eq(noise,850,3000)*np.exp(-103*t))*(1-np.exp(-1750*t))
    if kind=='snare':
        body=.49*np.sin(2*PI*(157*t + 67*.021*(1-np.exp(-t/.021))))*np.exp(-20*t)
        return body+.56*eq(noise,1050,4750)*np.exp(-16*t)+.21*eq(noise,4200,8600)*np.exp(-44*t)
    if kind=='clap':
        bursts=sum(np.where(t>=d,np.exp(-48*np.maximum(t-d,0)),0) for d in (.0,.013,.024))
        return eq(noise,840,5600)*(.25*bursts+.31*np.exp(-15*t))
    if kind=='rim':
        return (.61*np.sin(2*PI*863*t)+.29*np.sin(2*PI*1460*t))*np.exp(-43*t)+.34*eq(noise,1900,4900)*np.exp(-58*t)
    if kind=='shaker':
        return .81*eq(noise,4300,10600)*(1-np.exp(-96*t))*np.exp(-30*t)
    if kind=='tom':
        return (.91*np.sin(2*PI*(112*t + 75*.05*(1-np.exp(-t/.05)))) + .12*eq(noise,600,2200))*np.exp(-20*t)
    return .77*eq(noise,5750,10900)*(1-np.exp(-470*t))*np.exp(-(38 if kind=='open' else 92)*t)

# Each phrase shares the 1–3–5–6–5–3–2 contour. Different grooves, harmony, phrasing and countermelodies reinterpret it.
PHRASES={
 'menu':[
  [(0,0,.52),(.72,3,.24),(1.48,7,.28),(2,8,.40),(2.72,7,.22),(3.16,3,.49)],
  [(0,2,.72),(1.12,3,.35),(1.68,0,.71),(3.04,-2,.46)],
  [(0,0,.33),(.48,3,.39),(1.22,7,.65),(2.27,10,.43),(3.02,7,.39)],
  [(0,8,.67),(1.02,7,.51),(1.79,3,.70),(3.06,2,.53)]],
 'home':[
  [(.22,0,.31),(.70,3,.26),(1.26,7,.40),(2.04,8,.32),(2.63,7,.30),(3.21,3,.61)],
  [(0,2,.23),(.50,0,.35),(1.27,-5,.57),(2.74,0,.27),(3.31,2,.36)],
  [(0,3,.39),(.75,7,.51),(1.58,10,.34),(2.21,12,.46),(3.17,7,.57)],
  [(0,8,.57),(1.19,7,.27),(1.73,3,.65),(2.81,2,.36),(3.41,-1,.32)]],
 'market':[
  [(0,0,.36),(.45,3,.28),(1,7,.22),(1.45,8,.27),(2.0,7,.29),(2.67,3,.61),(3.45,2,.24)],
  [(.09,0,.41),(.85,3,.26),(1.49,7,.36),(2.25,10,.47),(3.27,7,.33)],
  [(0,3,.27),(.55,7,.47),(1.52,8,.25),(2,12,.32),(2.73,10,.25),(3.35,8,.30)],
  [(.24,7,.36),(.91,3,.45),(1.68,2,.59),(2.8,0,.48),(3.54,-1,.25)]],
 'tower':[
  [(.20,0,.59),(1.41,3,.39),(2.04,7,.35),(2.64,8,.40),(3.27,7,.41)],
  [(0,3,.61),(1.22,2,.42),(2.02,0,.76),(3.17,-2,.23)],
  [(0,0,.31),(.5,3,.40),(1.21,7,.58),(2.08,10,.35),(3.12,12,.58)],
  [(.28,10,.42),(1,8,.35),(1.57,7,.39),(2.25,3,.60),(3.35,2,.25)]],
 'roof':[
  [(0,0,.70),(.93,3,.56),(1.84,7,1.12),(3.17,8,.61)],
  [(0,7,1.07),(1.35,3,.59),(2.35,2,.80),(3.48,0,.43)],
  [(0,0,.60),(1.05,3,.50),(1.85,7,1.29),(3.33,10,.58)],
  [(0,8,1.21),(1.55,7,.52),(2.27,3,.49),(3.11,2,.63)]],
}

class Mix:
    def __init__(self, cue):
        self.cue=cue
        self.spb=60/cue.bpm
        self.n=round(4*len(cue.changes)*self.spb*SR)
        self.y=np.zeros((self.n,2),dtype=np.float64)
        self.wet=self.y.copy()
        self.rng=np.random.default_rng(SEED+round(cue.bpm)*77)
        self.pstore={}

    def lay(self, beat, audio, gain, pan=0, wet=0, swing=False):
        if swing:
            beat+=self.cue.swing if math.floor(beat*2+.08)%2 else 0.
        start=round(beat*self.spb*SR)%self.n
        n=min(self.n-start,len(audio))
        gains=gain*np.array((math.sqrt((1-pan)*.5), math.sqrt((1+pan)*.5)))
        out=audio[:,None]*gains[None,:]
        self.y[start:start+n]+=out[:n]
        self.wet[start:start+n]+=out[:n]*wet
        if n<len(audio):
            self.y[:len(audio)-n]+=out[n:]
            self.wet[:len(audio)-n]+=out[n:]*wet

    def note(self, beat, pitch, dur, kind, vol, pan=0, wet=.38, swing=False):
        key=(pitch,round(dur,4),kind)
        if key not in self.pstore:
            self.pstore[key]=synth(kind,pitch,dur*self.spb)
        self.lay(beat,self.pstore[key],vol,pan,wet,swing)

    def hit(self, beat, kind, vol, pan=0, swing=False, wet=.10):
        self.lay(beat,drum(kind,self.rng),vol,pan,wet,swing)

    def write(self,path):
        ambience=self.wet
        # Wrapped ping-pong delays and short room taps keep reverb continuous at the loop seam.
        for sec, g, cross in ((.032,.085,True),(.052,.065,False),(.084,.035,True),
                              (self.spb*.75,.17,True),(self.spb*1.5,.079,False),(self.spb*2.25,.043,True)):
            colored=sosfilt(butter(2,5800 if sec<.09 else 3700,btype='lowpass',fs=SR,output='sos'),ambience,axis=0)
            self.y+=np.roll(colored[:,::-1] if cross else colored,round(sec*SR),axis=0)*g
        # Zero-phase circular filters keep the first/last sample transition undisturbed.
        sp=np.fft.rfft(self.y,axis=0)
        hz=np.fft.rfftfreq(self.n,1/SR)
        hp=1/(1+(29/np.maximum(1,hz))**4)
        lp=1/(1+(hz/9600)**8)
        self.y=np.fft.irfft(sp*(hp*lp)[:,None],n=self.n,axis=0)
        # Gentle saturation, then separate energy and peak ceilings; reserve headroom for fight/SFX/voice.
        self.y=.78*np.tanh(self.y/.78)
        rms=np.sqrt(np.mean(np.square(self.y)))
        self.y*=min(.105/max(rms,.00001),.79/np.max(np.abs(self.y)))
        with tempfile.TemporaryDirectory() as tmp:
            wav=Path(tmp)/'mix.wav'
            with wave.open(str(wav),'wb') as f:
                f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR)
                pcm=np.round(np.clip(self.y,-1,1)*32767).astype('<i2')
                f.writeframes(pcm.tobytes())
            subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),
                            '-c:a','libmp3lame','-b:a','48k','-joint_stereo','1','-write_xing','1',
                            '-metadata',f'title=Feizhai Fight — {path.stem.title()}','-metadata','artist=Original game score',
                            str(path)],check=True)
        print(f'{path.name:12} {self.n/SR:6.2f} s   {path.stat().st_size/1024:6.1f} KiB   peak {20*np.log10(np.max(np.abs(self.y))):6.1f} dBFS')

def close_voicing(tonic,change):
    root,_,rel=change
    base=tonic+root
    while base<54: base+=12
    # One low anchor, and keep the rest in one narrow range rather than parallel blocks.
    upper=sorted((base+j-61)%12+61 for j in rel[1:])
    return base,upper

def play_rhythm(mix,name,i,root,chord):
    b=i*4
    if name=='menu':
        for t,v in ((0,.26),(1.51,.14),(2.54,.18)):mix.hit(b+t,'kick',v)
        for t in (1,3):mix.hit(b+t,'clap',.14,.09)
        for k in range(8):
            mix.hit(b+k*.5,'hat' if k!=7 else 'open',(.054 if k%2 else .036),(-1)**k*.25,True)
        for t,n,d in ((0,0,.68),(1.26,7,.2),(1.72,0,.41),(2.77,12,.23),(3.23,7,.31)):
            mix.note(b+t,root-12+n,d,mix.cue.low,.22 if t==0 else .16)
    elif name=='home':
        for t,v in ((0,.32),(.76,.17),(1.54,.21),(2.47,.29),(3.55,.16)):mix.hit(b+t,'kick',v)
        for t in (1,3):mix.hit(b+t,'snare',.24,.04)
        for k in range(8):mix.hit(b+k*.5,'hat' if k not in (3,7) else 'open',.067 if k%2 else .046,(-1)**k*.25,True)
        for t,n,d in ((0,0,.37),(.53,0,.23),(1.3,7,.31),(1.82,0,.35),(2.49,12,.24),(2.98,7,.24),(3.57,0,.28)):
            mix.note(b+t,root-12+n,d,'pop',.23 if t in (0,2.49) else .17)
    elif name=='market':
        for t,v in ((0,.29),(1.53,.16),(2,.24),(3.5,.15)):mix.hit(b+t,'kick',v)
        for t in (1,3):mix.hit(b+t,'rim',.21,.12)
        for t in (.4,.72,1.4,1.72,2.4,2.72,3.4,3.72):mix.hit(b+t,'shaker',.09,-.28,swing=True)
        for t,n,d in ((0,0,.31),(.67,7,.26),(1.47,0,.46),(2.35,12,.25),(2.95,7,.3),(3.52,0,.21)):
            mix.note(b+t,root-12+n,d,'warm',.215 if t in (0,1.47) else .14)
    elif name=='tower':
        for t,v in ((0,.28),(1,.20),(2,.25),(3,.19)):mix.hit(b+t,'kick',v)
        for t in (1,3):mix.hit(b+t,'clap',.19)
        for k in range(8):mix.hit(b+(k*.5+.24)%4,'open' if k in (1,5) else 'hat',.069 if k%2 else .046,.28 if k%2 else -.25)
        for t,n,d in ((.24,0,.28),(.75,0,.23),(1.25,7,.24),(1.75,0,.25),(2.25,0,.25),(2.75,12,.23),(3.25,7,.24),(3.75,0,.23)):
            mix.note(b+t,root-12+n,d,'sub',.24 if t in (.24,2.25) else .185)
    else:
        if i>1 and i!=11:
            mix.hit(b,'kick',.13)
            if i>5: mix.hit(b+2.66,'kick',.085)
        if i>3:
            mix.hit(b+2,'rim',.066,.18,wet=.37)
            for t in (.74,1.62,2.73,3.55):mix.hit(b+t,'shaker',.037,-.29,wet=.22)
        for t,n,d in ((0,0,1.55),(2.11,7,1.28)):
            mix.note(b+t,root-12+n,d,'warm',.155 if t==0 else .091)
    if i in (3,7,11) and name!='roof':
        for j in range(3):
            mix.hit(b+3.48+j*.15,'tom' if name=='home' else 'shaker',.077+j*.026,j*.20-.22)
    # Harmonic bed. Short stabs are interleaved with the melody; never a wall of treble.
    for j, pitch in enumerate(chord):
        p=(-.30, .06, .31)[j]
        if name=='roof':
            mix.note(b-.06,pitch,4.04,'pad',.105 if j==1 else .080,p,.61)
            for t in (.29+j*.42,2.53+j*.36):
                mix.note(b+t,pitch-12 if j==0 else pitch,.23,'keys',.070,p,.65)
        elif name=='menu':
            for t in (.53,1.71,3.53):
                mix.note(b+t,pitch,.24,'keys',.080 if t==1.71 else .069,p,.47,True)
            if i not in (3,7):
                mix.note(b-.03,pitch,3.60,'pad',.039,p,.45)
        elif name=='home':
            for t in (.55,1.55,2.59):
                mix.note(b+t,pitch,.24,'keys',.052 if j==1 else .073,p,.32,True)
        elif name=='market':
            for t in (.74+j*.17,2.37+j*.28,3.67-j*.14):
                mix.note(b+t,pitch,.15,'wood',.078 if j%2==0 else .068,p,.37,True)
        else:
            mix.note(b-.05,pitch,3.63,'pad',.080 if i in (4,5,6,7) else .052,p,.50)
            for t in (.75+j*.50,2.75+j*.36):
                mix.note(b+t,pitch+12 if j==1 and i%4==0 else pitch,.17,'sparks',.055,p,.47)

def compose(name,cue,out):
    rooms={'menu':.41,'home':.24,'market':.31,'tower':.39,'roof':.62}
    base_levels={'menu':.23,'home':.24,'market':.26,'tower':.16,'roof':.25}
    m=Mix(cue)
    phrases=PHRASES[name]
    t=cue.tonic+12
    for i,change in enumerate(cue.changes):
        b=i*4
        _,chord=close_voicing(cue.tonic,change)
        low=cue.tonic+change[0]
        if low<50: low+=12
        play_rhythm(m,name,i,low,chord)
        variation=i//4
        for j,(beat,degree,dur) in enumerate(phrases[i%4]):
            # Let the bridge breathe: shift the motif to answered register without randomizing contour.
            pitch=t+degree
            vol=base_levels[name]*(1.0 if j in (0,2) else .85)
            if variation==1:
                pitch-=12 if (name in ('tower','roof','menu') or j%3==0) else 0
                vol*=.77
            if variation==2 and i%4 in (0,2) and j==len(phrases[i%4])-1:
                pitch+=2 if degree==3 else 3
            if i==11 and beat>2.5:
                pitch=t-1 if j+1==len(phrases[i%4]) else t+2
                dur*=.72
            m.note(b+beat,pitch,dur,cue.instrument,vol,.015 if i%2 else -.055,rooms[name],name!='roof')
            if name in ('menu','home','tower') and i in (0,2,8,10) and j in (1,2):
                m.note(b+beat+.025,pitch-12,dur*.82,'keys',vol*.27,-.29,.55)
            if name in ('roof','market') and i in (4,6,9) and (j==0 or j==2):
                m.note(b+beat+.08,pitch+12,dur*.58,'bell',vol*.31,.30,.64)
        # New answering figure closes each four-bar act, approached lightly.
        if i in (1,5,9):
            for offset,deg in ((2.45,7),(2.84,3),(3.23,2)):
                m.note(b+offset,t+deg-12,.22,
                       'bell' if name in ('roof','market') else 'sparks',base_levels[name]*.27,.34,.67,True)
    m.write(out/f'{name}.mp3')

def main():
    root=Path(__file__).resolve().parent.parent
    out=Path(sys.argv[1]) if len(sys.argv)>1 else root/'public'/'score'
    out.mkdir(parents=True,exist_ok=True)
    for name,cue in CUES.items():
        compose(name,cue,out)

if __name__=='__main__':
    main()
