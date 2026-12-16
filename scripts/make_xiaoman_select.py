#!/usr/bin/env python3
"""Original two-tap wooden music cue. stdlib only for synthesis; ffmpeg makes game audio."""
import math, random, struct, subprocess, wave
from pathlib import Path
from tempfile import TemporaryDirectory
RATE = 44100
DURATION = .352
def clip():
    samples = [0.0] * round(RATE * DURATION)
    # A quiet anticipation then a warm answer on the menu motif's pitches.
    for i, (start, pitch, strength) in enumerate(((.003, 329.6276, .81),(.134, 440, 1))):
        rng = random.Random(23117 + i)
        for n in range(round(RATE*(DURATION-start))):
            t=n/RATE
            soft=min(1,t/.004) * min(1,(DURATION-start-t)/.015)
            resonant=math.sin(math.tau*pitch*t)*math.exp(-17*t)
            wood=.225*math.sin(math.tau*2.72*pitch*t)*math.exp(-81*t)
            body=.120*math.sin(math.tau*2.01*pitch*t)*math.exp(-28*t)
            onset=.036*(2*rng.random()-1)*math.exp(-385*t)
            samples[round(start*RATE)+n] += soft*strength*(resonant+wood+body+onset)
    m=max(map(abs,samples))
    return [round(.40*v/m*32767) for v in samples]
def main():
    out=Path(__file__).resolve().parent.parent / 'public' / 'fx' / 'xiaoman-select.mp3'
    with TemporaryDirectory() as tmp:
        pcm=Path(tmp)/'select.wav'
        with wave.open(str(pcm),'wb') as w:
            w.setparams((1,2,RATE,0,'NONE','not compressed'))
            samples=clip()
            w.writeframes(struct.pack('<%dh'%len(samples),*samples))
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(pcm),
                        '-c:a','libmp3lame','-b:a','56k',str(out)],check=True)
if __name__=='__main__': main()
