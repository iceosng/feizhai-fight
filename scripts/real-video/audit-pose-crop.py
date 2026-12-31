"""Compare camera crop experiments in original-image coordinates.

Only same-hash original video, same profile/model and exactly common
delivered source PTS are compared. Geometric target shifts are not identity
proof and do not establish action-recognition accuracy.
"""
import argparse
import json
import math
import statistics
from pathlib import Path

def visible(j, name, confidence=.50):
    p=j.get(name) or {}; r=p.get('raw') or {}
    vals=[r.get(k) for k in ('x','y','z')]+[p.get('confidence')]
    return all(isinstance(n,(int,float)) and math.isfinite(n) for n in vals) and vals[3]>=confidence and .015<vals[0]<.985 and .015<vals[1]<.985

def geometry(record, aspect):
    j=record.get('joints') or {}
    if not all(visible(j,k) for k in ('left_shoulder','right_shoulder','nose')):
        return None
    a,b=(j[k]['raw'] for k in ('left_shoulder','right_shoulder'))
    span=math.hypot((a['x']-b['x'])*aspect,a['y']-b['y'])
    if span<=0:return None
    return {'center':(a['x']+b['x'])/2,'span':span,
            'wrists':sum(visible(j,k) for k in ('left_wrist','right_wrist')),
            'legs':sum(visible(j,k) for k in ('left_knee','right_knee','left_ankle','right_ankle'))}

def key(r):
    return (r['file'],r['sourceSha256'],r['profile'],r['rep'],r['actualQuality'],r['actualDelegate'])

def valid(r):
    return not r.get('error') and not r.get('interruptions') and r.get('unmatchedDelivered')==0 and len(r.get('records',[]))==r.get('deliveredFrames')

def compare(original,cropped):
    if original.get('modelHashes')!=cropped.get('modelHashes'):raise ValueError('model hash mismatch')
    # No filename-only matching: require identical clip bytes and run metadata.
    a={key(r):r for r in original['results'] if valid(r)}
    b={key(r):r for r in cropped['results'] if valid(r)}
    rows=[]
    for k in sorted(a.keys()&b.keys()):
        x,y=a[k],b[k]
        if x.get('inputCropRect') is not None or not y.get('inputCropRect'):raise ValueError('expected original/cropped pair')
        if (x['width'],x['height'])!=(y['width'],y['height']):raise ValueError('source dimension mismatch')
        aspect=x['width']/x['height']
        xx={r['pts']:r for r in x['records']}; yy={r['pts']:r for r in y['records']}
        if len(xx)!=len(x['records']) or len(yy)!=len(y['records']):raise ValueError('duplicate delivery PTS')
        common=sorted(xx.keys()&yy.keys()); pairs=[]
        for t in common:
            g,h=geometry(xx[t],aspect),geometry(yy[t],aspect)
            if g is not None and h is not None:
                pairs.append((g,h))
        med=lambda v:statistics.median(v) if v else None
        rows.append({'file':k[0],'profile':k[2],'rep':k[3],'sourceSha256':k[1],
            'originalDelivered':len(xx),'cropDelivered':len(yy),'commonPts':len(common),'commonVisibleTorso':len(pairs),
            'centerOriginalMedian':med([g['center'] for g,h in pairs]),'centerCropMedian':med([h['center'] for g,h in pairs]),
            'shoulderSpanRatioMedian':med([h['span']/g['span'] for g,h in pairs]),
            'largeCenterShift':sum(abs(h['center']-g['center'])>=.10 for g,h in pairs),
            'originalBothWristsCommon':sum(g['wrists']==2 for g,h in pairs),'cropBothWristsCommon':sum(h['wrists']==2 for g,h in pairs),
            'originalFourLegPointsCommon':sum(g['legs']==4 for g,h in pairs),'cropFourLegPointsCommon':sum(h['legs']==4 for g,h in pairs),
            'originalInferenceP50Ms':x['inferenceMs']['p50'],'cropInferenceP50Ms':y['inferenceMs']['p50']})
    return {'note':'Common actual presented timestamps, geometric evidence only, no identity, action-label, or accuracy inference.',
            'originalValidRuns':len(a),'cropValidRuns':len(b),'pairedRuns':len(rows),'unpairedOriginal':len(a.keys()-b.keys()),'unpairedCrop':len(b.keys()-a.keys()),'rows':rows}

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('original');p.add_argument('cropped');a=p.parse_args()
    print(json.dumps(compare(json.loads(Path(a.original).read_text()),json.loads(Path(a.cropped).read_text())),indent=2))
if __name__=='__main__':main()
