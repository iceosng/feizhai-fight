"""Score pre-reviewed positive windows only (not accuracy or precision).

Unlabelled intervals in sports/kata clips may contain real attacks or
occlusions; do not count out-of-window events as false positives. Family
labels deliberately avoid guessing anatomical side or unsupported kick type.
"""
import argparse,json
from pathlib import Path
from collections import defaultdict

def compatible(expected,actual):
    name=actual['name']
    if expected=='arm_strike':
        return name.startswith(('punch_','hook_','uppercut_','slash_')) or name=='stab'
    if expected in ('arm_strike_left','arm_strike_right'):
        side=expected.rsplit('_',1)[1]
        return name.startswith(('punch_','hook_','uppercut_','slash_')) and name.endswith('_'+side)
    if expected=='kick':
        return name.startswith('kick_')
    return expected==name

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('manifest',type=Path);p.add_argument('results',type=Path)
    args=p.parse_args()
    manifest=json.loads(args.manifest.read_text())
    cases=manifest['cases']
    if not cases:raise ValueError('empty manifest')
    dev={c['group'] for c in cases if c['split']=='development'}
    val={c['group'] for c in cases if c['split']=='validation'}
    if dev&val:raise ValueError('participant leakage')
    if any(c['profile'] not in ('full','upper') or c['split'] not in ('development','validation')
        or Path(c['trace']).name!=c['trace'] for c in cases):raise ValueError('invalid case')
    groups=defaultdict(lambda:[0,0]);details=[]
    for c in cases:
        if not c['windows']:continue
        trace=json.loads((args.results/(c['trace']+'.classified.json')).read_text())
        events=[{'t':r['t'],'name':e['name']} for r in trace['records'] for e in r[c['profile']]['events'] if e['type']=='attack']
        wins=c['windows']
        if any(w['end_ms']<w['start_ms'] or w['start_ms']<0 or w['end_ms']>trace['records'][-1]['t']+100 for w in wins):
            raise ValueError('out of range annotation: '+c['trace'])
        edges=[[i for i,a in enumerate(events) if w['start_ms']<=a['t']<=w['end_ms'] and compatible(w['name'],a)] for w in wins]
        paired={}
        def augment(i,seen):
            for j in edges[i]:
                if j in seen:continue
                seen.add(j)
                if j not in paired or augment(paired[j],seen):
                    paired[j]=i;return True
            return False
        for i in range(len(wins)):augment(i,set())
        matches={i:events[j] for j,i in paired.items()}
        key=(c['split'],c['profile'],c['cohort'])
        groups[key][0]+=len(matches);groups[key][1]+=len(wins)
        details.append(dict(trace=c['trace'],profile=c['profile'],cohort=c['cohort'],split=c['split'],matched=len(matches),expected=len(wins),
            windows=[{**w,'matched':matches.get(i)} for i,w in enumerate(wins)]))
    print(json.dumps({'note':'Positive-window recall only. No precision, F1, or formal release accuracy; other intervals are not exhaustively labeled.',
        'cohorts':[{'split':k[0],'profile':k[1],'cohort':k[2],'matched':v[0],'expected':v[1],'positive_window_recall':v[0]/v[1]} for k,v in sorted(groups.items())],
        'cases':details},indent=2,ensure_ascii=False))
if __name__=='__main__':main()
