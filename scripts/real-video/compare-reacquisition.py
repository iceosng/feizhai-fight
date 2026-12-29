"""Compare measured half-body arm return blockers on identical source-PTS observations.
No interpolated data; this is state-machine rearm time, not action accuracy
or capture-to-display latency. Require matching source, model and timestamps.
"""
import argparse,json
from pathlib import Path

def windows(rows,side):
    spans={}
    start=None
    for row in rows:
        d=row.get('upperDiagnostic')
        if not d or side not in d.get('arms',{}):
            raise ValueError('Missing upper diagnostics; replay with --diagnostics')
        a=d['arms'][side]
        if a['returnRequired']:
            if start is None:start=row['t']
        elif start is not None:
            spans[start]=row['t'];start=None
    if start is not None:spans[start]=None
    return spans

def compare(a,b):
    for k in ('source_sha256','model_sha256','frame_timing'):
        if not a.get(k) or a[k]!=b.get(k):raise ValueError('Identity mismatch: '+k)
    if a['frame_timing']!='source-pts':raise ValueError('Actual PTS required')
    ar,br=a['records'],b['records']
    if not ar or [r['t'] for r in ar]!=[r['t'] for r in br]:raise ValueError('Timeline mismatch')
    result=[]
    for side in ('left','right'):
        x,y=windows(ar,side),windows(br,side)
        for start in sorted(x.keys()|y.keys()):
            endx,endy=x.get(start),y.get(start)
            result.append(dict(side=side,blocked_since_ms=start,
             base_has_block=start in x,candidate_has_block=start in y,
             base_rearmed_ms=endx,candidate_rearmed_ms=endy,
             earlier_ms=endx-endy if endx is not None and endy is not None else None))
    return result

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('baseline',type=Path);p.add_argument('candidate',type=Path)
    a=p.parse_args()
    names={f.name for f in a.baseline.glob('*.classified.json')}
    if names!={f.name for f in a.candidate.glob('*.classified.json')} or not names:raise ValueError('Sets mismatch')
    result=[{'trace':n,'windows':compare(json.loads((a.baseline/n).read_text()),json.loads((a.candidate/n).read_text()))} for n in sorted(names)]
    print(json.dumps({'note':'Observed returnRequired blocker only; not strike recognition or real webcam latency.', 'cases':result},indent=2))
if __name__=='__main__':main()
