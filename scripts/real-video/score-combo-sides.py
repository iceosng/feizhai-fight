"""Manual arm-side windows, not subtype or independent release metrics."""
import argparse,json
from pathlib import Path

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('results',type=Path)
    parser.add_argument('--manifest',type=Path,default=Path(__file__).with_name('boxer-combo-side-manifest.json'))
    args=parser.parse_args()
    d=json.loads(args.manifest.read_text())
    for c in d['crops']:
        rows=json.loads((args.results/(c['trace']+'.classified.json')).read_text())['records']
        events=[(r['t'],e)for r in rows for e in r[c['profile']]['events'] if e['type']=='attack']
        used=set();matches=[]
        for w in d['events']:
            options=[(abs(t-w['peak_ms']),i,t)for i,(t,e) in enumerate(events)
                     if i not in used and e.get('side')==w['side'] and e['name'].startswith(('punch_','hook_','uppercut_','slash_'))
                     and w['start_ms']<=t<=w['end_ms']]
            if options:
                _,i,t=min(options);used.add(i);matches.append({'side':w['side'],'event_ms':t,'peak_ms':w['peak_ms']})
        print(json.dumps(dict(trace=c['trace'],profile=c['profile'],matched=len(matches),
             missed=len(d['events'])-len(matches),unmatched_attacks=len(events)-len(matches),matches=matches)))
if __name__=='__main__':main()
