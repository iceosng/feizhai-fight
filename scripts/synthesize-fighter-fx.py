#!/usr/bin/env python3
"""Original Feizhai Fight effects, reproducible via NumPy, SciPy and ffmpeg."""
import argparse
from pathlib import Path
import tempfile
import subprocess

import numpy as np
from scipy.io.wavfile import write
from scipy.signal import butter, sosfilt

SR = 44100
rng = np.random.default_rng(721164)

def wave(d, f, g, a=.004, decay=.1, harmonics=(1,)):
    t = np.arange(round(SR*d))/SR
    phase = 2*np.pi*np.cumsum(f*(g/f)**(t/d))/SR
    x = sum(v*np.sin((i+1)*phase) for i,v in enumerate(harmonics))
    return x*edge(t, d, a, decay)

def edge(t, d, a, decay):
    return np.sin(np.pi/2*np.minimum(1,t/a))**2 * np.exp(-t/decay) * np.sin(np.pi/2*np.clip((d-t)/min(.022,d*.35),0,1))**2

def noise(d, lo, hi, a=.004, decay=.045):
    t = np.arange(round(SR*d))/SR
    x = sosfilt(butter(3,[lo,hi],btype='bandpass',fs=SR,output='sos'),rng.standard_normal(len(t)))
    return x/max(np.std(x),.001)*edge(t,d,a,decay)

def mix(*parts, pad=.018):
    n=max(round(delay*SR)+len(x) for delay,gain,x in parts)
    y=np.zeros(n+round(pad*SR))
    for t,g,x in parts:
        i=round(t*SR); y[i:i+len(x)] += g*x
    return y

def chime(d,f,decay=.16):
    return mix((0,1,wave(d,f,f*.998,.006,decay)),(.000,.21,wave(d,f*2.01,f*2.00,.005,decay*.59)),(.000,.07,wave(d,f*3.9,f*3.90,.004,decay*.32)),pad=0)

def build():
    return {
        # Low-to-high shift reads as air movement, not a physical impact.
        'whiff':(.30,mix((0,.46,noise(.25,420,2150,.082,.10)),(.018,.86,wave(.23,245,880,.072,.102,(1,.23,.065))))),
        # Punches remain distinguishable on small speakers (no sub-bass only cue).
        'hit':(.58,mix((0,.38,noise(.09,420,2350,.003,.025)),(.002,1,wave(.19,300,116,.004,.045,(1,.24,.16))),(.015,.21,wave(.122,730,336,.007,.055,(1,.12))))),
        'heavy':(.67,mix((0,.29,noise(.18,125,1100,.006,.074)),(0,.49,noise(.058,750,2360,.002,.022)),(.005,1,wave(.30,204,82,.004,.079,(1,.58,.20))),(.058,.60,wave(.195,266,159,.006,.055,(1,.25,.09))),(.119,.18,wave(.23,490,105,.018,.081,(1,.22))))),
        # Shield rejects a blow with a taut hollow metal resonance; player guard is cloth-like.
        'shield':(.49,mix((0,.29,noise(.08,1100,2750,.004,.021)),(0,.65,chime(.27,692,.10)),(0,.41,chime(.25,966,.085)),(.024,.33,wave(.28,421,314,.004,.09,(1,.33,.13))),(.081,.19,chime(.19,682,.066)))),
        'guard':(.42,mix((0,.58,noise(.14,270,1250,.012,.045)),(0,1,wave(.18,219,115,.005,.037,(1,.22,.13))),(.035,.44,wave(.13,370,245,.009,.05,(1,.24))))),
        'parry':(.54,mix((0,.41,noise(.056,540,2430,.004,.023)),(0,.78,chime(.32,987.77,.108)),(.058,.85,chime(.34,1479.98,.143)),(.112,.34,chime(.28,1975.53,.11)))),
        'evade':(.36,mix((0,.36,noise(.26,340,1720,.046,.12)),(.026,1,wave(.28,829,307,.022,.096,(1,.22,.05))),(.119,.27,wave(.16,449,234,.02,.057,(1,.18))))),
        'windup':(.38,mix((0,.52,wave(.35,190,414,.062,.29,(1,.41,.10))),(.014,.38,noise(.31,279,1200,.089,.19)),(.162,.44,wave(.26,345,563,.059,.145,(1,.32))))),
        'unblockable':(.49,mix((0,.76,wave(.19,437,512,.006,.091,(1,.31,.13))),(.115,.83,wave(.22,589,663,.006,.126,(1,.31,.13))),(.020,.37,wave(.29,312,338,.036,.124,(1,.11))),(.155,.26,noise(.25,430,1550,.023,.096)))),
        'success':(.52,mix((0,.81,chime(.27,523.25,.14)),(.092,.83,chime(.29,659.25,.17)),(.184,.93,chime(.34,783.99,.19)),(.292,.92,chime(.52,1046.50,.24)),(.292,.43,chime(.51,659.25,.25)),(.292,.37,chime(.48,523.25,.25)))),
        'defeat':(.43,mix((0,.91,wave(.25,440,403,.009,.123,(1,.31,.13))),(.121,.85,wave(.28,392,349,.010,.149,(1,.31,.13))),(.243,.97,wave(.40,349,197,.017,.171,(1,.31,.13))),(.252,.36,wave(.39,277,185,.018,.17,(1,.21))))),
        'stamp':(.54,mix((0,.52,noise(.18,260,1650,.002,.024)),(0,1,wave(.22,221,91,.004,.042,(1,.37,.10))),(.097,.50,chime(.28,739.99,.11)),(.167,.38,chime(.33,987.77,.134)))),
        'click':(.28,mix((0,.24,noise(.038,790,2450,.003,.011)),(0,1,wave(.086,728,480,.004,.024,(1,.21,.04))))),
        'step':(.22,mix((0,.57,noise(.13,225,1260,.008,.033)),(.005,1,wave(.15,196,88,.006,.036,(1,.26,.08))))),
    }

def pcm(x):
    return np.rint(np.clip(x,-1,1)*32767).astype(np.int16)

def encode(path, x):
    with tempfile.TemporaryDirectory() as td:
        src=Path(td)/'fx.wav'
        write(src,SR,pcm(x))
        subprocess.run(['ffmpeg','-v','error','-y','-i',str(src),'-c:a','libmp3lame','-b:a','56k',str(path)],check=True)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('--preview',type=Path)
    args=parser.parse_args()
    args.directory.mkdir(parents=True,exist_ok=True)
    args_preview=[]
    for name,(peak,data) in build().items():
        y=peak*np.tanh(data*.95)/np.max(np.abs(np.tanh(data*.95)))
        encode(args.directory/f'{name}.mp3',y)
        args_preview.extend([y,np.zeros(round(.32*SR))])
    if args.preview: encode(args.preview,np.concatenate(args_preview))

if __name__=='__main__':main()
