"""Validate and mark a *fresh inference* of a real pixel substream.
Use ffmpeg select, not an fps filter or interpolation, and -fps_mode passthrough.
This checks source identity, frame counts and PTS; re-encoding prevents exact
pixel-byte comparison. Marking keeps this input outside the release gate.
"""
import argparse
import hashlib
import json
from pathlib import Path
from video_timing import probe_pts


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def validate(parent_pts, child_pts, step, offset):
    if step < 2 or not 0 <= offset < step:
        raise ValueError('require step>=2 and 0<=offset<step')
    selected = parent_pts[offset::step]
    if len(selected) < 2 or len(selected) != len(child_pts):
        raise ValueError('wrong selected frame count')
    expected = [t-selected[0] for t in selected]
    if child_pts[0] != 0 or any(b<=a for a,b in zip(child_pts,child_pts[1:])):
        raise ValueError('nonmonotonic or unnormalized child PTS')
    err = max(abs(a-b) for a,b in zip(expected,child_pts))
    if err > 1:
        raise ValueError(f'selected source PTS drift {err}ms')
    return err


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('parent',type=Path);p.add_argument('child',type=Path);p.add_argument('trace',type=Path)
    p.add_argument('--step',type=int,required=True);p.add_argument('--offset',type=int,default=0)
    p.add_argument('--mark',action='store_true',help='mark a newly inferred trace as controlled pixel stress, not independent native video')
    a=p.parse_args();parent,child=probe_pts(a.parent),probe_pts(a.child)
    err=validate(parent,child,a.step,a.offset)
    x=json.loads(a.trace.read_text())
    if x.get('frame_timing')!='source-pts' or x.get('source_sha256')!=digest(a.child) or not x.get('model_sha256') or [r['t'] for r in x['frames']]!=child:
        raise ValueError('inference trace is not the exact child video/PTS')
    m={'kind':'actual-pixel-selection-before-fresh-model-inference','parent_video_sha256':digest(a.parent),
       'parent_frame_count':len(parent),'step':a.step,'offset':a.offset}
    if 'sampled_observations' in x:
        if any(x['sampled_observations'].get(k)!=v for k,v in m.items()):
            raise ValueError('existing sampling provenance differs')
    elif a.mark:
        x['sampled_observations']=m
        a.trace.write_text(json.dumps(x,separators=(',',':')))
    else:
        raise ValueError('missing sampling provenance; pass --mark for a new trace')
    print(json.dumps({**m,'child_video_sha256':x['source_sha256'],'child_frame_count':len(child),'max_pts_error_ms':err}))


if __name__=='__main__':main()
