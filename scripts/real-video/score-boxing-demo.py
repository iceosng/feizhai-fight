"""Compare short boxing demo stress cases; this is not the release gate."""
import argparse
import json
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('results',type=Path)
p.add_argument('--suffix',required=True,help='e.g. -full-original-lite or -upper-recovery-lite')
p.add_argument('--profile',choices=['full','upper'],required=True)
args=p.parse_args()
manifest=json.loads((Path(__file__).parent/'boxing-demo-manifest.json').read_text())
total={'frames':0,'pose_frames':0,'ready_frames':0,'tp':0,'fp':0,'fn':0,'guard_false_attacks':0,'guard_ready_clips':0}
for clip in list(manifest['events'])+manifest['negative']+manifest['stress_only']:
    trace=args.results/(clip+args.suffix+'.json')
    raw=json.loads(trace.read_text());frames=json.loads(Path(str(trace)+'.classified.json').read_text())['records']
    total['frames']+=len(frames);total['pose_frames']+=sum(f['joints'] is not None for f in raw['frames'])
    ready=sum(f[args.profile]['ready'] for f in frames);total['ready_frames']+=ready
    attacks=[(f['t'],e['name']) for f in frames for e in f[args.profile]['events'] if e['type']=='attack']
    if clip in manifest['events']:
        y=manifest['events'][clip]
        hit=any(n==y['name'] and y['start_ms']<=t<=y['end_ms'] for t,n in attacks)
        total['tp']+=int(hit);total['fn']+=int(not hit);total['fp']+=len(attacks)-int(hit)
    elif clip in manifest['negative']:
        total['guard_false_attacks']+=len(attacks)
        total['guard_ready_clips']+=ready>=10
    print(clip,'ready',ready,'attack',attacks)
print(json.dumps(total))
