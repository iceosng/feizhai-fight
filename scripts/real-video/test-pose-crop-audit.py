import importlib.util,copy
from pathlib import Path
p=Path(__file__).with_name('audit-pose-crop.py')
s=importlib.util.spec_from_file_location('audit',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
def point(x,y,c=.9):return {'raw':{'x':x,'y':y,'z':0},'confidence':c}
def rec(t,c,span):
    return {'pts':t,'joints':{'left_shoulder':point(c-span/2,.3),'right_shoulder':point(c+span/2,.3),'nose':point(c,.2),'left_wrist':point(c,.4),'right_wrist':point(c,.4)}}
def report(crop,rows):
    return {'modelHashes':{'lite':'a'},'results':[{'file':'same.mp4','sourceSha256':'hash','profile':'full','rep':0,'actualQuality':'lite','actualDelegate':'CPU','width':854,'height':480,'inputCropRect':{'x':250,'width':604} if crop else None,'records':rows,'deliveredFrames':len(rows),'unmatchedDelivered':0,'inferenceMs':{'p50':23}}]}
a=report(False,[rec(33,.35,.08),rec(66,.35,.08)])
b=report(True,[rec(66,.65,.16),rec(100,.65,.16)])
r=m.compare(a,b)['rows'][0]
assert r['commonPts']==1 and r['largeCenterShift']==1 and abs(r['shoulderSpanRatioMedian']-2)<1e-10
assert r['originalFourLegPointsCommon']==0 and r['cropFourLegPointsCommon']==0
c=copy.deepcopy(b);c['results'][0]['sourceSha256']='other';assert m.compare(a,c)['pairedRuns']==0
c=copy.deepcopy(b);c['results'][0]['interruptions']=[{'reason':'stale'}];assert m.compare(a,c)['pairedRuns']==0
c=copy.deepcopy(b);c['results'][0]['records'].append(c['results'][0]['records'][0]);c['results'][0]['deliveredFrames']=3
try:m.compare(a,c)
except ValueError:pass
else:raise AssertionError('duplicate PTS accepted')
c=copy.deepcopy(b);c['modelHashes']['lite']='b'
try:m.compare(a,c)
except ValueError:pass
else:raise AssertionError('different model accepted')
print('Pose crop audit: exact same source/model/time, no duplicate or interrupted delivery pairing.')
