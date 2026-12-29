"""Paired attack-only negative-video regression; not action accuracy/F1.
Allows explicit historical cohorts and fresh clips from already-known people.
Does not treat camera not-ready as success. Requires exact source/model
identity and the same actual source presentation timeline in both replays.
"""
import argparse,json,collections
from pathlib import Path

def evaluate(manifest,base,candidate):
    totals=collections.defaultdict(lambda:{m:collections.Counter() for m in ('base','candidate')})
    cases=[]
    for c in manifest['clips']:
        name=c['trace'];sources={}
        for mode,p in [('base',base),('candidate',candidate)]:
            d=json.loads((p/(name+'.classified.json')).read_text())
            for k in ('source_sha256','model_sha256','frame_timing'):
                if not c.get(k) or d.get(k)!=c[k]:raise ValueError(f'{name}: mismatched {k}')
            if d['frame_timing']!='source-pts':raise ValueError(f'{name}: not source PTS')
            sources[mode]=d['records']
        a,b=sources['base'],sources['candidate']
        if not a or [r['t'] for r in a]!=[r['t'] for r in b]:raise ValueError(name+' mismatched timeline')
        for profile in ('upper','full'):
            row={'trace':name,'group':c['group'],'cohort':c['cohort'],'profile':profile}
            for mode,rs in sources.items():
                attacks=[(r['t'],e['name']) for r in rs for e in r[profile]['events'] if e['type']=='attack']
                ready=sum(bool(r[profile]['ready'] and r[profile]['visible']) for r in rs)
                row[mode]={'attacks':attacks,'ready':ready,'frames':len(rs)}
                t=totals[c['cohort'],profile][mode]
                t.update(clips=1,frames=len(rs),attacks=len(attacks),attack_free=int(not attacks),
                         ready_attack_free=int(not attacks and ready>=len(rs)*.5),low_ready=int(ready<len(rs)*.5))
            cases.append(row)
    return {'note':'Attack negative clips only. Historical groups and new clips from known participants, not independent new people. Ready>=50% and no attack reported separately. No positive recall, precision, F1 or formal release accuracy.',
            'summary':[{'cohort':k[0],'profile':k[1],**v} for k,v in sorted(totals.items())],'cases':cases}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('manifest',type=Path);p.add_argument('baseline',type=Path);p.add_argument('candidate',type=Path);a=p.parse_args()
    print(json.dumps(evaluate(json.loads(a.manifest.read_text()),a.baseline,a.candidate),ensure_ascii=False,indent=2))
