"""Compare two separate real browser pose-model captures through actual game logs.

Unlike compare-pose-models.py, delivered source timestamps may differ. Never
combine the two recognition streams or present this development comparison as
a release accuracy result. Every log is bound to the actual source/model
capture report and separately observed preflight. Same-source pairing only.
"""
import argparse, hashlib, importlib.util, json, statistics
from pathlib import Path

def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))

def digest(path):
    with Path(path).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def load_capture(path,index,quality,model):
    data=read(path); r=data['results'][index]
    if data['modelHashes'][quality]!=model or r['actualQuality']!=quality:
        raise ValueError('model provenance mismatch')
    if (r['format']!='feizhai-browser-actual-pixels-v1' or r['sourceFrameTiming']!='presented-pts-subset'
        or r.get('error') or r.get('interruptions') or r.get('unmatchedDelivered')!=0
        or r.get('matchedNativeFrames')!=r['deliveredFrames'] or len(r['records'])!=r['deliveredFrames']
        or not any(x['name']==r['file'] and x['sha256']==r['sourceSha256'] for x in data['files'])):
        raise ValueError('capture not intact actual browser delivery')
    pts=[x['pts'] for x in r['records']]
    if not pts or any(type(x) is not int for x in pts) or any(a>=b for a,b in zip(pts,pts[1:])):
        raise ValueError('invalid source PTS')
    return r,pts,digest(path)

def load_actual(case):
    env=case['env'];quality=case['quality']; model=env['PTS_BROWSER_MODEL_SHA']
    r,pts,rhash=load_capture(env['PTS_BROWSER_REPORT'],int(env['PTS_BROWSER_RUN']),quality,model)
    pre,prepts,phash=load_capture(env['PTS_PREFLIGHT_BROWSER_REPORT'],int(env['PTS_PREFLIGHT_BROWSER_RUN']),quality,model)
    ix=int(env['PTS_PREFLIGHT_FRAME'])
    if not 0<=ix<len(prepts):raise ValueError('preflight index outside delivered timeline')
    s=Path(case['candidate']).read_text(encoding='utf-8')
    if 'BROWSER PRESENTED GAME PASS' not in s:raise ValueError('actual harness not passed')
    q=json.JSONDecoder().raw_decode(s[s.index('{\n  "sourceJumps"'):])[0]
    b=q['browserObservations'];p=q['preflight'];pb=p['browserObservations']
    if (not q['browserPresented'] or q['synthetic'] or q.get('controlledDropAt') is not None or q['errors']
       or q['frames']!=len(pts) or any(x['sourceTime'] not in pts for x in q['sourceContacts']) or q['sourceHash']!=r['sourceSha256'] or q['profile']!=r['profile']
       or b!={'report_sha256':rhash,'index':int(env['PTS_BROWSER_RUN']),'quality':quality}
       or p['sha256']!=pre['sourceSha256'] or p['frame']!=ix
       or pb!={'report_sha256':phash,'index':int(env['PTS_PREFLIGHT_BROWSER_RUN']),'quality':quality}
       or (r['width'],r['height'],r['profile'])!=(pre['width'],pre['height'],pre['profile'])
       or case['name']!=r['file'] or case['label']['profile']!=r['profile']):
        raise ValueError('actual log/source/preflight binding mismatch')
    return q,r,pts,dict(source=pre['sourceSha256'],pts=prepts[ix]),model

def read_matcher():
    spec=importlib.util.spec_from_file_location('model_window_matcher',Path(__file__).with_name('compare-pose-models.py'))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m.positive_matches

def compare(cases):
    groups={}; rows=[]
    match=read_matcher()
    for z in cases:
        if z['quality'] not in ('lite','full'):raise ValueError('unknown model quality')
        q,r,pts,pre,model=load_actual(z);lab=z['label'];windows=lab['events']
        # Keep existing frozen arm-family windows, do not infer exact side/type.
        ws=[{'start_ms':w['start_ms'],'end_ms':w['end_ms'],'name':'arm_strike' if w['family']=='arm' else w['family']} for w in windows]
        contacts=q['sourceContacts'];events=[(x['sourceTime'],x['name']) for x in contacts]
        row=dict(file=z['file'],quality=z['quality'],source=z['name'],sourceHash=r['sourceSha256'],pts=pts,contacts=contacts,
                 observations=q['frames'],windows=len(windows),matched=len(match(ws,events)),ready=q['readiness'],
                 inferenceMs=r['inferenceMs'],negative=lab['action_class'] in ('ordinary','framing-stress'),
                 preflight=pre,modelSha=model,geometry=[r['width'],r['height'],r['profile']],label=lab)
        key=(z['name'],z['label']['profile'])
        if z['quality'] in groups.setdefault(key,{}):raise ValueError('duplicate paired quality')
        groups[key][z['quality']]=row;rows.append(row)
    paired=[]
    for k,pair in groups.items():
        if set(pair)!= {'lite','full'}:raise ValueError('unpaired model')
        a,b=pair['lite'],pair['full']
        if any(a[key]!=b[key] for key in ('sourceHash','geometry','preflight','label')) or a['modelSha']==b['modelSha']:
            raise ValueError('non-equivalent source, calibration time, labels or same model')
        paired.append(dict(file=k[0],commonPTS=len(set(a['pts'])&set(b['pts'])),litePTS=len(a['pts']),fullPTS=len(b['pts']),liteMatched=a['matched'],fullMatched=b['matched']))
    summary={}
    for k in ('lite','full'):
        rs=[x for x in rows if x['quality']==k]
        if not rs or len({x['modelSha'] for x in rs})!=1:raise ValueError('missing or mixed model per comparison group')
        summary[k]=dict(modes=len(rs),windows=sum(x['windows']for x in rs),matched=sum(x['matched']for x in rs),
            negativeHP=sum(y['damage']for x in rs if x['negative']for y in x['contacts']),observations=sum(x['observations']for x in rs),
            medianClipP50=statistics.median(x['inferenceMs']['p50']for x in rs))
    return dict(summary=summary,rows=rows,paired=paired,limitations='Same original source and separately observed model-specific calibration at common source PTS. Actual delivered subsets may differ. Coarse contact windows and host inference time are not release F1 or physical camera latency.')
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('spec',type=Path);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
    result=compare(read(a.spec));a.output.write_text(json.dumps(result,indent=2));print(json.dumps(result['summary'],indent=2))
