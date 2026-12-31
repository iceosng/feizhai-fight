"""Diagnostic association only. Exact file SHA + source PTS; unique nearby
pose wrist or reject. Neither handedness label nor palm size is a strike.
No FPS alignment by index, no missing joint interpolation, no release score."""
import argparse,json,math,statistics,pathlib,collections
p=argparse.ArgumentParser();p.add_argument('hand');p.add_argument('pose',nargs='+');p.add_argument('--out',required=True);p.add_argument('--labels');args=p.parse_args()
hand=json.load(open(args.hand));poses={}
for f in args.pose:
 for r in json.load(open(f))['results']:
  if r.get('error') or r.get('interruptions') or r.get('unmatchedDelivered') or len(r.get('records',[]))!=r.get('deliveredFrames'):continue
  key=(r['file'],r['sourceSha256'])
  if key in poses:raise ValueError('ambiguous repeated pose report; provide one valid capture per file: '+str(key))
  poses[key]=r
labels={}
if args.labels:
 for r in json.load(open(args.labels))['cases']:labels[r['name']+'.mp4']=r
rows=[]
for h in hand['results']:
 if h.get('error'):rows.append(dict(file=h['file'],error=h['error']));continue
 r=poses.get((h['file'],h['sourceSha256']))
 if r is None:rows.append(dict(file=h['file'],note='no matching valid pose capture'));continue
 aspect=r['width']/r['height'];assert (h['width'],h['height'])==(r['width'],r['height'])
 def distance(a,b):return math.hypot((a['x']-b['x'])*aspect,a['y']-b['y'])
 by_pts={x['pts']:x for x in r['records']};assert len(by_pts)==len(r['records'])
 matched=0;both=0;any_hand=0;attached=0;rejected=0;assigned_frames=0;trace=[]
 for frame in h['records']:
  obs=by_pts.get(frame['pts'])
  if obs is None or obs.get('joints') is None:continue
  matched+=1;hs=frame['hands'];any_hand+=bool(hs);both+=len(hs)==2
  j=obs['joints'];sides=('left','right')
  if not all(k in j and j[k].get('confidence',0)>=.5 for k in ('left_shoulder','right_shoulder','left_wrist','right_wrist')):rejected+=len(hs);continue
  span=distance(j['left_shoulder']['raw'],j['right_shoulder']['raw'])
  if span<.025 or not math.isfinite(span):rejected+=len(hs);continue
  unique=collections.defaultdict(list)
  for a in hs:
   l=a['landmarks']
   if len(l)!=21 or not all(math.isfinite(x[k]) for x in l for k in ('x','y','z')):rejected+=1;continue
   ds=sorted((distance(l[0],j[s+'_wrist']['raw'])/span,s)for s in sides)
   if ds[0][0]>.35 or ds[1][0]-ds[0][0]<.15:rejected+=1;continue
   # Width/length proxy only, not inferred 3D depth or a classifier.
   ratio=statistics.median(distance(l[0],l[i]) for i in (5,9,13,17))/span
   unique[ds[0][1]].append(dict(side=ds[0][1],distance=ds[0][0],margin=ds[1][0]-ds[0][0],palmScaleProxy=ratio,handedness=a.get('handedness')))
  selected=[]
  for s,v in unique.items():
   if len(v)!=1:rejected+=len(v);continue
   selected+=v
  attached+=len(selected);assigned_frames+=bool(selected)
  trace.append(dict(pts=frame['pts'],framing=obs.get('framing'),hands=selected))
 windows=[]
 for w in labels.get(h['file'],{}).get('events',[]):
  a=[t for t in trace if w['start_ms']<=t['pts']<=w['end_ms']]
  windows.append(dict(window=w,matchedFrames=len(a),associatedFrames=sum(bool(t['hands'])for t in a)))
 rows.append(dict(file=h['file'],handFrames=h['deliveredFrames'],handSourceFrames=h['sourceFrames'],handNativeMatched=h['matchedNativeFrames'],handDetectedFrames=sum(bool(x['hands'])for x in h['records']),handTwoFrames=sum(len(x['hands'])==2 for x in h['records']),matchedPoseFrames=matched,matchedAnyHandFrames=any_hand,matchedTwoHandFrames=both,uniqueAssociatedHands=attached,rejectedHands=rejected,assignedFrames=assigned_frames,windows=windows,trace=trace))
json.dump(dict(note='Independent replay, exact file SHA and matching PTS only; not simultaneous latency, not recognition accuracy, no actions inferred.',rows=rows),open(args.out,'w'),indent=2)
for a in rows:print(a['file'],{k:v for k,v in a.items()if k not in ('file','trace','windows')})
