"""Convert author-published real MediaPipe fixtures for local game replay.

Source: teddycitrus/shadow-box, MIT, commit b5295a4. The tracked landmarks
are real webcam observations; the original pixels are not distributed.
This tool writes local replays, not data to include in a game release.
"""
import argparse, json, statistics
from pathlib import Path

JOINTS = dict(nose=0,left_eye=2,right_eye=5,left_ear=7,right_ear=8,
    left_shoulder=11,right_shoulder=12,left_elbow=13,right_elbow=14,
    left_wrist=15,right_wrist=16,left_hip=23,right_hip=24,left_knee=25,
    right_knee=26,left_ankle=27,right_ankle=28,left_heel=29,right_heel=30,
    left_foot=31,right_foot=32)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path,help='Path to source repository tests/fixtures')
    p.add_argument('--output',type=Path,default=Path('fixture-replay-results'))
    p.add_argument('--width',type=int,default=640)
    p.add_argument('--height',type=int,default=480)
    a=p.parse_args()
    if a.width<1 or a.height<1:raise ValueError('Invalid aspect')
    a.output.mkdir(parents=True,exist_ok=True)
    def joints(lms,aspect,indices=JOINTS):
        return {k:dict(raw=dict(x=lms[i]['x']/aspect,y=lms[i]['y'],z=lms[i]['z']),
                       confidence=lms[i].get('v',1)) for k,i in indices.items()}
    for source in sorted(a.source.glob('orthodox-*.json')):
        clip=json.loads(source.read_text())
        origin=clip['frames'][0]['t']
        times=[f['t']-origin for f in clip['frames']]
        fps=round(1000/statistics.median(q-p for p,q in zip(times,times[1:]) if q>p))
        frames=[dict(t=round(f['t']-origin),joints=joints(f['img'],a.width/a.height),
                     world=joints(f['world'],1),handIndex=joints(f['img'],a.width/a.height,{'left':19,'right':20})) for f in clip['frames']]
        result=dict(format='feizhai-video-pose-v1',name=source.name,variant='recorded-fixture',
                    fps=fps,width=a.width,height=a.height,frames=frames)
        (a.output/(source.stem+'-fixture.json')).write_text(json.dumps(result))
        print(source.name,len(frames))
if __name__=='__main__':main()
