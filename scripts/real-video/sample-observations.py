"""Thin existing recorded landmarks for sparse-observation stress tests.
Actual recorded timestamps and samples are preserved. No interpolation.
The output is not a new raw-video inference run or another participant.
"""
import argparse,json
from pathlib import Path

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--min-gap-ms',type=int,default=90)
    p.add_argument('--offset-ms',type=int,default=0)
    args=p.parse_args()
    if args.min_gap_ms<=0 or args.offset_ms<0:raise ValueError('bad sample cadence')
    args.output.mkdir(parents=True,exist_ok=True)
    for file in sorted(args.source.glob('*-fixture.json')):
        x=json.loads(file.read_text());last=float('-inf');rows=[]
        for frame in x['frames']:
            t=frame['t']
            if t>=args.offset_ms and t-last>=args.min_gap_ms:
                rows.append(frame);last=t
        if not rows:raise ValueError('no samples: '+file.name)
        x['frames']=rows
        x['fps']=round(1000/(args.min_gap_ms+10))
        x['sampled_observations']={'offset_ms':args.offset_ms,'min_gap_ms':args.min_gap_ms,'original_source':file.name}
        (args.output/file.name).write_text(json.dumps(x,separators=(',',':')))
        print(file.name,len(rows))
if __name__=='__main__':main()
