"""Offline Chinese voice rendering. Requires Python sherpa-onnx, numpy, and FFmpeg.
Usage: python scripts/render-campaign-voices.py /path/to/vits-icefall-zh-aishell3
"""
from pathlib import Path
import json
import re
import subprocess
import sys

import numpy as np
import sherpa_onnx as s

root = Path(__file__).resolve().parent.parent
out = root / 'public' / 'voices'
out.mkdir(parents=True, exist_ok=True)
model = Path(sys.argv[1]).resolve()
src = (root / 'src/games/fat-fighter/StageTalk.ts').read_text(encoding='utf-8')
quotes = json.loads(src.split('export const STAGE_TALK = ', 1)[1].split(' as const;', 1)[0])
boss_end = json.loads(src.split('export const BOSS_CONCESSION = ', 1)[1].split(' as const', 1)[0])
# Base speaker, reading speed, pitch multiplier, EQ/foley.
CAST = {
    'delivery': (41, 1.14, .94, 'equalizer=f=680:t=q:w=1.35:g=3'),
    'duvet': (99, .91, .77, 'lowpass=f=4200,equalizer=f=240:t=q:w=1.3:g=4'),
    'tomorrow': (21, .96, .91, 'highpass=f=120,equalizer=f=1950:t=q:w=2:g=3'),
    'scroll': (10, 1.25, 1.23, 'highpass=f=350,lowpass=f=5200,equalizer=f=2600:t=q:w=1.2:g=3'),
    'judge': (45, 1.01, 1.03, 'highpass=f=185,equalizer=f=1400:t=q:w=1:g=4'),
    'boba': (33, 1.12, 1.26, 'equalizer=f=1900:t=q:w=1.5:g=2'),
    'decoy': (66, 1.17, 1.14, 'highpass=f=245,lowpass=f=5200'),
    'face': (103, .99, .86, 'aecho=0.8:0.86:45|105:0.13|0.06'),
    'echo': (15, 1.03, .88, 'highpass=f=170,lowpass=f=4400,aecho=0.81:0.86:72|134:0.20|0.08'),
    'sunk': (53, 1.18, 1.04, 'highpass=f=155,equalizer=f=1820:t=q:w=1:g=3'),
    'post': (70, 1.09, .92, 'highpass=f=270,lowpass=f=4150'),
    'quit': (61, .94, .72, 'lowpass=f=4800,aecho=0.8:0.88:68:0.14'),
    'future': (98, 1.00, .95, 'aecho=0.8:0.88:105:0.11'),
    'battery': (37, 1.0, .86, 'highpass=f=180,lowpass=f=4200'),
    'stamps': (69, 1.13, .94, 'equalizer=f=1640:t=q:w=1:g=3'),
    'vending': (57, 1.11, 1.13, 'highpass=f=280,lowpass=f=4600'),
    'bowling': (54, 1.04, 1.15, 'equalizer=f=950:t=q:w=1:g=3'),
    'manual': (52, .95, .91, 'equalizer=f=1700:t=q:w=1:g=2'),
    'compare': (32, 1.11, 1.12, 'aecho=0.81:0.87:84:0.13'),
    'elevator': (85, .97, .80, 'highpass=f=220,lowpass=f=4000,aecho=0.81:0.88:57:0.09'),
    'eraser': (63, 1.08, 1.16, 'equalizer=f=1550:t=q:w=1:g=4'),
    'hero': (98, 1.07, 1.01, 'equalizer=f=1600:t=q:w=1:g=1'),
}
ECHO_RIGHT = (42, 1.12, 1.17, 'highpass=f=255,lowpass=f=5000,aecho=0.8:0.85:56:0.13')
SPEED = {'intro':1.0, 'windup':1.14, 'punished':1.09, 'hurt':1.08, 'win':.99, 'lose':.98, 'retry':1.04, 'concede':.99}

def make_tts():
    cfg = s.OfflineTtsConfig(
        model=s.OfflineTtsModelConfig(
            vits=s.OfflineTtsVitsModelConfig(
                model=str(model/'model.onnx'), tokens=str(model/'tokens.txt'),
                lexicon=str(model/'lexicon.txt'), noise_scale=.65, noise_scale_w=.8,
            ), num_threads=2, provider='cpu', debug=False,
        ),
        rule_fsts=','.join(str(model/f'{f}.fst') for f in ('phone', 'date', 'number')),
        max_num_sentences=2,
    )
    if not cfg.validate():
        raise RuntimeError('Invalid AISHELL3 model configuration')
    return s.OfflineTts(cfg)

tts = make_tts()
rate = tts.sample_rate

def read_plain(text, sid, speed):
    text = re.sub(r'[「」『』《》“”]', '', text).replace('…', '，').replace('—', '，').replace('诶', '哎').replace('欸','哎')
    text = re.sub('，+', '，', text).strip(' ，')
    result = tts.generate(text, sid=sid, speed=speed)
    y = np.array(result.samples,dtype=np.float32)
    if len(y) < rate*.14 or not np.isfinite(y).all() or np.max(np.abs(y)) < .003:
        raise RuntimeError(f'Invalid speech: {sid}: {text}')
    active = np.flatnonzero(np.abs(y) > .009)
    if len(active):
        y = y[max(0,int(active[0])-int(rate*.04)):min(len(y), int(active[-1])+int(rate*.11))]
    return y

def process(y, pitch, fx, extra_pitch):
    # Retain Mandarin tone contours while shifting each character's register.
    y = y * (.15 / max(.022,float(np.sqrt(np.mean(y*y)))))
    af = f'rubberband=pitch={pitch*extra_pitch:.4f}:formant=preserved,{fx},alimiter=limit=0.80:level=0'
    raw = subprocess.run(['ffmpeg','-v','error','-f','f32le','-ar',str(rate),'-ac','1','-i','pipe:0',
                          '-af',af,'-f','f32le','-ar','24000','-ac','1','pipe:1'],
                         input=y.astype('<f4').tobytes(),stdout=subprocess.PIPE,check=True).stdout
    return np.frombuffer(raw,dtype='<f4').copy()

# Beat direction: alternate tempo and register rather than making the cast uniformly louder.
# Each character gets two delivery attitudes for setup versus punchline.
ACT = {
    'delivery': ((1.15, 1.06), (.95, .91), .19, 'door'),
    'duvet': ((.94, .90), (1.00, 1.18), .26, 'sleep'),
    'tomorrow': ((.99, 1.02), (.91, .89), .25, 'clock'),
    'scroll': ((1.19, 1.18), (1.07, .92), .09, 'phone'),
    'judge': ((.88, .94), (1.06, 1.14), .24, 'tick'),
    'boba': ((.99, 1.13), (.94, .94), .19, 'pop'),
    'decoy': ((1.16, .98), (.91, 1.15), .18, 'paper'),
    'face': ((.94, 1.09), (1.05, .88), .23, 'rim'),
    'echo': ((1.04, 1.07), (.98, .91), .14, 'radio'),
    'sunk': ((1.15, .96), (.92, 1.13), .24, 'coin'),
    'post': ((1.05, .92), (1.00, 1.13), .20, 'knock'),
    'quit': ((.97, .93), (1.08, 1.23), .25, 'boing'),
    'future': ((.97, .96), (.97, 1.06), .23, 'mirror'),
    'battery': ((.94, .91), (1.10, 1.13), .22, 'radio'),
    'stamps': ((1.19, 1.04), (.97, .91), .16, 'tick'),
    'vending': ((1.11, 1.07), (.91, 1.14), .19, 'coin'),
    'bowling': ((.98, 1.07), (1.09, .92), .20, 'knock'),
    'manual': ((.93, .94), (1.04, 1.12), .23, 'paper'),
    'compare': ((1.15, 1.07), (.98, .90), .17, 'rim'),
    'elevator': ((.95, .90), (.98, 1.10), .23, 'door'),
    'eraser': ((1.11, 1.05), (.98, .94), .24, 'paper'),
    'hero': ((1.03, 1.03), (.96, .97), .16, 'none'),
}

def silence(seconds):
    return np.zeros(round(24000*seconds),np.float32)

def accent(kind, gain=.095):
    # Short synthetic Foley separated from speech; each motif is below dialogue level.
    notes = {
        'door': [(680,865),(520,610)], 'sleep': [(140,70)], 'clock': [(1800,600),(1300,440)],
        'phone': [(970,1520),(1220,1780)], 'tick': [(1160,310)], 'pop': [(350,1760),(290,930)],
        'paper': [(530,210),(780,320)], 'rim': [(250,115),(2100,790)],
        'radio': [(700,1080),(610,480)], 'coin': [(1200,2100),(1640,2140)],
        'knock': [(280,110),(160,65)], 'boing': [(145,575),(575,220)],
        'mirror': [(410,740),(570,380)], 'none': [],
    }[kind]
    buf = []
    for idx,(start,end) in enumerate(notes):
        t = np.arange(1420 if len(notes)>1 else 2300)/24000.
        theta=2*np.pi*(start*t+(end-start)*t*t/(2*max(t[-1],.001)))
        envelope=(1-np.exp(-t*450))*np.exp(-t*(34+idx*10))
        buf.extend([(gain*(np.sin(theta)*.84+np.sin(theta*2.013)*.16)*envelope).astype(np.float32),silence(.018)])
    return np.concatenate(buf) if buf else silence(0)

def phrases(text):
    # Keep Chinese lexical tones within a phrase. Only cut at punctuation, and keep very short particles attached.
    phrase_list = re.findall(r'[^，、。！？；：…?!]+[，、。！？；：…?!]*', text)
    parts = []
    for phrase in phrase_list:
        words = re.sub(r'[^\w]', '', phrase)
        if len(words)<=3 and parts:
            parts[-1] += phrase
        else:
            parts.append(phrase)
    if len(parts) > 1 and len(re.sub(r'[^\w]', '', parts[0])) <= 3:
        parts = [''.join(parts[:2]), *parts[2:]]
    if len(parts) > 4:
        parts = parts[:3] + [''.join(parts[3:])]
    return parts or [text]

def perform(text, role, cue, override=None):
    sid, pace, pitch, fx = override or CAST[role]
    setup, punch, pause, foley = ACT[role]
    parts = phrases(text)
    spoken = []
    for index,phrase in enumerate(parts):
        tail = index == len(parts)-1
        strength = .6 if role == 'hero' else 1.
        rate_factor, pitch_factor = punch if tail and len(parts)>1 else setup
        if cue=='punished': pitch_factor *= 1.13 if tail else 1.06
        if cue=='windup': rate_factor *= 1.06
        if cue=='concede' and tail: pitch_factor *= .95
        if cue=='lose' and tail: rate_factor *= .95
        style_speed = float(np.clip(pace*SPEED[cue]*(1+(rate_factor-1)*strength), .79, 1.58))
        style_pitch = float(np.clip(pitch*(1+(pitch_factor-1)*strength), .63, 1.54))
        y = read_plain(phrase, sid, style_speed)
        vocal = process(y,style_pitch,fx,1.0) * (.92 if not tail else 1.03)
        if len(vocal)>240:
            vocal[:100] *= np.linspace(0,1,100,dtype=np.float32)
            vocal[-120:] *= np.linspace(1,0,120,dtype=np.float32)
        spoken.append(vocal)
        if not tail:
            # Suspense before the last clause; interruptions get much shorter breath gaps.
            gap = pause * (1.3 if index == len(parts)-2 and cue in ('intro','lose','concede') else .57)
            if cue in ('windup','punished'): gap *= .53
            spoken.append(silence(gap))
    return np.concatenate(spoken)

def render(stage, cue, text):
    role = 'hero' if cue == 'win' else stage
    if stage == 'echo' and cue != 'win' and ('左：' in text or '右：' in text):
        bits = re.split(r'(左：|右：)', text)
        voiced = []
        for i in range(1,len(bits)-1,2):
            if bits[i+1].strip():
                if voiced: voiced.append(silence(.105 if cue!='lose' else .15))
                voiced.append(perform(bits[i+1], role, cue, ECHO_RIGHT if bits[i]=='右：' else None))
        pcm = np.concatenate(voiced)
    else:
        pcm = perform(text, role, cue)
    sound = ACT[role][-1]
    if cue in ('intro','lose','concede') and sound != 'none':
        pcm = np.concatenate([pcm,silence(.055),accent(sound)])
    return pcm

def export(pcm, path):
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','24000','-ac','1','-i','pipe:0',
                    '-c:a','libmp3lame','-b:a','28k','-write_xing','1',str(path)],
                   input=pcm.astype('<f4').tobytes(),check=True)
    return round(len(pcm) * 1000 / 24000) + 65

manifest = {}
catalog_path = root / 'src/games/fat-fighter/VoiceCatalog.ts'
prior = json.loads(catalog_path.read_text(encoding='utf-8').split(' = ',1)[1].rstrip(';\n')) if '--reuse' in sys.argv and catalog_path.exists() else {}
new_stages = {'battery','stamps','vending','bowling','manual','compare','elevator','eraser'}
showreel = []
for key, pools in quotes.items():
    for cue, lines in [*pools.items(), ('concede',[boss_end[key]])]:
        for i, text in enumerate(lines):
            name = f'{key}-{cue}-{i+1}.mp3'
            path = out / name
            if text in prior and prior[text][0] == name and path.exists() and key not in new_stages:
                manifest[text] = prior[text]
                continue
            pcm = render(key, cue, text)
            duration = export(pcm, path)
            if text in manifest: raise RuntimeError('Duplicate voiced line: '+text)
            manifest[text] = [name, duration]
            if i == 0 and key in new_stages and (cue == 'intro' or key=='elevator' and cue=='concede'):
                showreel += [pcm,np.zeros(9600,np.float32)]
    print(f'{key}: rendered', flush=True)
assert len(manifest) == 16 * len(quotes)
(root / 'src/games/fat-fighter/VoiceCatalog.ts').write_text('''/** Generated voice timings. Clips are pre-rendered; no runtime TTS service. */
export const VOICE_CLIPS: Readonly<Record<string, readonly [string, number]>> = ''' +
    json.dumps(manifest, ensure_ascii=False, indent=None) + ';\n', encoding='utf-8')
export(np.concatenate(showreel), root.parent / '肥宅格斗-新增八关配音试听.mp3')
