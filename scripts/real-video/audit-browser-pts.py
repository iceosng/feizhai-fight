"""Verify actual browser media timestamps against the exact local silent clip.

Browser VideoFrameCallback mediaTime is on the media track clock, not the
normalized native trace clock. A nonzero edit-list/first-sample origin must
not turn every delivered frame into an apparent mismatch. Do not change the
recorded game wall/source clock or synthesize a missing frame.
"""
import argparse
import bisect
import hashlib
import json
import math
import subprocess
from pathlib import Path

TOLERANCE_MS = 2


def match_presented_pts(native, delivered):
    """Match one observed media timestamp to at most one actual source frame.

    Indices are strictly increasing. If no actual source timestamp is within
    tolerance, or if it has already been used, leave the observation unmatched.
    Normalized timestamps refer to the matched source sample, not to an ideal
    frame grid or to the first browser-delivered observation.
    """
    if not native or any(not isinstance(t, int) for t in native) or any(a >= b for a,b in zip(native,native[1:])):
        raise ValueError('Invalid source media timestamps')
    if any(not isinstance(t,int) for t in delivered) or any(a >= b for a,b in zip(delivered,delivered[1:])):
        raise ValueError('Invalid delivered media timestamps')
    result=[]; last=-1
    origin=native[0]
    for t in delivered:
        i=bisect.bisect_left(native,t)
        options=[j for j in (i-1,i) if 0<=j<len(native) and j>last and abs(native[j]-t)<=TOLERANCE_MS]
        if not options:
            result.append({'media_pts_ms':t,'native_index':None,'native_t_ms':None,'error_ms':None})
            continue
        j=min(options,key=lambda k:(abs(native[k]-t),k));last=j
        result.append({'media_pts_ms':t,'native_index':j,'native_t_ms':native[j]-origin,'error_ms':t-native[j]})
    return result


def read_exact_media(path, expected_sha256):
    digest=hashlib.sha256(path.read_bytes()).hexdigest()
    if digest!=expected_sha256:raise ValueError(f'Source SHA256 changed: {path.name}')
    audio=subprocess.check_output(['ffprobe','-v','error','-select_streams','a','-show_entries','stream=index','-of','csv=p=0',str(path)],text=True).strip()
    if audio:raise ValueError(f'Expected silent video-only clip: {path.name}')
    doc=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','frame=best_effort_timestamp_time','-of','json',str(path)]))
    samples=[float(f['best_effort_timestamp_time'])*1000 for f in doc['frames']]
    if any(not math.isfinite(t) for t in samples):raise ValueError(f'Invalid PTS: {path.name}')
    # Match JS Math.round semantics at half-millisecond boundaries.
    return [math.floor(t+.5) for t in samples]


def audit(report, media_dir):
    files={}
    for f in report['files']:
        name=f['name']
        if Path(name).name!=name or name in files:raise ValueError(f'Invalid file identity: {name}')
        pts=read_exact_media(media_dir/name,f['sha256'])
        if f.get('mediaPts') is not None and f['mediaPts']!=pts:raise ValueError(f'Report absolute PTS differ: {name}')
        if f.get('ptsOriginMs') is not None and f['ptsOriginMs']!=pts[0]:raise ValueError(f'Report origin differs: {name}')
        if len(f['pts'])!=len(pts) or any(abs(x-(y-pts[0]))>1 for x,y in zip(f['pts'],pts)):
            raise ValueError(f'Report source timeline differs: {name}')
        files[name]=(f['sha256'],pts)
    runs=[]
    for i,r in enumerate(report['results']):
        if r.get('error') or r.get('interruptions') or not r.get('records'):
            runs.append({'run':i,'file':r.get('file'),'profile':r.get('profile'),'excluded':'error, interruption, or no delivered frames'})
            continue
        sha,pts=files[r['file']]
        if r['sourceSha256']!=sha or r['sourceFrames']!=len(pts) or r['deliveredFrames']!=len(r['records']):
            raise ValueError(f'Report binding differs: run {i}')
        mapping=match_presented_pts(pts,[f['pts'] for f in r['records']])
        matched=sum(f['native_index'] is not None for f in mapping)
        runs.append({'run':i,'file':r['file'],'profile':r['profile'],'rep':r['rep'],'source_origin_ms':pts[0],
          'source_frames':len(pts),'delivered_frames':len(mapping),'matched_native_frames':matched,
          'unmatched_delivered':len(mapping)-matched,'missing_native_frames':len(pts)-matched,'mapping':mapping})
    valid=[r for r in runs if not r.get('excluded')]
    return {'note':'Actual media-track PTS matched to normalized native trace timestamps using the exact SHA-bound local silent clip. Delivered subsets are never complete native traces or independent release accuracy.', 'runs':runs,'totals':{k:sum(r[k] for r in valid) for k in ('source_frames','delivered_frames','matched_native_frames','unmatched_delivered','missing_native_frames')},'valid_runs':len(valid),'excluded_runs':len(runs)-len(valid)}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('report',type=Path);p.add_argument('media_dir',type=Path)
    args=p.parse_args()
    print(json.dumps(audit(json.loads(args.report.read_text()),args.media_dir),indent=2))
