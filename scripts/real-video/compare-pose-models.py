"""Paired Lite/Full inference benchmark on exactly the same source video frames.

Only manually reviewed positive windows and explicitly reviewed negative
windows count. Positive-window recall is not precision or formal F1.
CPU inference timings are offline host measurements, not webcam latency.
"""
import argparse
import json
import statistics
from pathlib import Path


def load_pair(results, trace):
    stem=trace.removesuffix('-lite.json').removesuffix('-full.json')
    pair={}
    for model in ('lite','full'):
        path=results/f'{stem}-{model}.json'
        raw=json.loads(path.read_text())
        classified=json.loads(Path(str(path)+'.classified.json').read_text())
        if raw.get('model')!=model or raw.get('frame_timing')!='source-pts':
            raise ValueError(f'{path}: expected {model} source-PTS inference')
        if any(raw.get(k)!=classified.get(k) for k in ('source_sha256','model_sha256','variant','frame_timing')):
            raise ValueError(f'{path}: stale classification')
        if [f['t'] for f in raw['frames']]!=[f['t'] for f in classified['records']]:
            raise ValueError(f'{path}: classification timestamp mismatch')
        pair[model]=(raw,classified)
    a,b=(pair[m][0] for m in ('lite','full'))
    if not a.get('source_sha256') or a['source_sha256']!=b.get('source_sha256'):
        raise ValueError(f'{trace}: source hashes missing or different')
    if [f['t'] for f in a['frames']]!=[f['t'] for f in b['frames']]:
        raise ValueError(f'{trace}: frame timing mismatch')
    if (a['width'],a['height'],a['variant'])!=(b['width'],b['height'],b['variant']):
        raise ValueError(f'{trace}: frame geometry mismatch')
    return pair


def event_family(name):
    if name.startswith(('punch_','hook_','uppercut_','slash_')) or name=='stab':return 'arm_strike'
    if name.startswith('kick_'):return 'kick'
    return name


def positive_matches(windows, events):
    # One event cannot credit overlapping windows twice.
    edges=[[i for i,e in enumerate(events) if w['start_ms']<=e[0]<=w['end_ms']
            and (w['name']==e[1] or w['name']==event_family(e[1]))] for w in windows]
    paired={}
    def visit(w,seen):
        for i in edges[w]:
            if i in seen:continue
            seen.add(i)
            if i not in paired or visit(paired[i],seen):paired[i]=w;return True
        return False
    for w in range(len(windows)):visit(w,set())
    return {w:events[i] for i,w in sorted(paired.items(),key=lambda p:p[1])}


def events(records,profile):
    return [(r['t'],e['name']) for r in records for e in r[profile]['events'] if e['type']=='attack']


def timings(raw):
    ms=sorted(f['ms'] for f in raw['frames'])
    return {'frames':len(ms),'pose_frames':sum(f['joints'] is not None for f in raw['frames']),
            'median_ms':round(statistics.median(ms),2),
            'p95_ms':round(ms[max(0,(95*len(ms)+99)//100-1)],2)}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('results',type=Path)
    p.add_argument('--positives',type=Path,action='append',default=[])
    p.add_argument('--negatives',type=Path,action='append',default=[])
    a=p.parse_args()
    pairs={};positive=[];negative=[]
    def pair(trace):
        if trace not in pairs:pairs[trace]=load_pair(a.results,trace)
        return pairs[trace]
    for file in a.positives:
        for c in json.loads(file.read_text())['cases']:
            d={'trace':c['trace'],'profile':c['profile'],'windows':c['windows']}
            for m,(_,r) in pair(c['trace']).items():
                matches=positive_matches(c['windows'],events(r['records'],c['profile']))
                d[m]={'matched':len(matches),'matches':matches}
            positive.append(d)
    for file in a.negatives:
        for c in json.loads(file.read_text())['cases']:
            for profile in ('upper','full'):
                d={'trace':c['trace'],'profile':profile}
                for m,(_,r) in pair(c['trace']).items():
                    rows=[f for f in r['records'] if any(lo<=f['t']<=hi for lo,hi in c['windows'])]
                    d[m]={'frames':len(rows),'ready':sum(f[profile]['ready'] and f[profile]['visible'] for f in rows),
                          'false_attacks':events(rows,profile)}
                negative.append(d)
    print(json.dumps({'note':'Same encoded clips, distinct model inferences; not independent new people. Positive windows are not precision/F1. Offline CPU timings are not browser or camera latency.',
        'timings':{n:{m:timings(t[0]) for m,t in pair.items()} for n,pair in pairs.items()},
        'positive_windows':positive,'negative_windows':negative},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
