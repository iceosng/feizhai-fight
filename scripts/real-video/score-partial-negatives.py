"""Count false attack events and ready frames in specifically reviewed negative
windows, without silently treating the unreviewed remainder as a negative."""
import argparse,json
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('results',type=Path)
p.add_argument('--manifest',type=Path,default=Path(__file__).parent/'colombia-partial-negatives.json')
a=p.parse_args()
for case in json.loads(a.manifest.read_text())['cases']:
    d=json.loads((a.results/(case['trace']+'.classified.json')).read_text())
    for profile in ('full','upper'):
        r=[f for f in d['records'] if any(lo<=f['t']<=hi for lo,hi in case['windows'])]
        e=[(f['t'],ev['name']) for f in r for ev in f[profile]['events'] if ev['type']=='attack']
        print(json.dumps({'trace':case['trace'],'profile':profile,'frames':len(r),'ready':sum(f[profile]['ready'] for f in r),'false_attacks':e}))
