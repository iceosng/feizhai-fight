"""Minimal contract tests for the exact report-manifest preparer."""
import importlib.util
import json
from pathlib import Path
import tempfile

spec=importlib.util.spec_from_file_location('protection',Path(__file__).with_name('replay-actual-protection.py'))
m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp); checkout=root/'checkout';models=checkout/'public/models';models.mkdir(parents=True)
    model=models/'pose_landmarker_lite.task';model.write_bytes(b'fixture-model')
    h='a'*64
    report=root/'source.json';data={'modelHashes':{'lite':m.sha(model)},'results':[dict(
        sourceSha256=h,actualQuality='lite',format='feizhai-browser-actual-pixels-v1',
        sourceFrameTiming='presented-pts-subset',error=None,interruptions=[],records=[{},{}],deliveredFrames=2)]}
    report.write_text(json.dumps(data))
    index=root/'index.json';index.write_text(json.dumps({m.sha(report):'source.json'}))
    log=root/'one.log'
    q={k:[] for k in ('sourceJumps','sourceContacts','recognized','readiness','framing','errors','dodges','jumps','guards','admission','contacts','damage','avatar','state')}
    q.update(browserPresented=True,synthetic=False,sourceHash=h,profile='upper',frames=2,
        browserObservations=dict(report_sha256=m.sha(report),index=0,quality='lite'),
        preflight=dict(frame=0,separate=False),decoded=[{'t':0},{'t':100}])
    log.write_text(json.dumps(q,indent=2)+'\nBROWSER PRESENTED GAME PASS\n')
    summary=root/'summary.json';row=dict(file='one.log',log='one.log',observations=2,sha256=m.sha(log))
    summary.write_text(json.dumps({'rows':[row]}))
    def prepare():return m.prepare(root,checkout,root,summary,index,root/'out')
    assert prepare()[0]['env']['PTS_NO_ATTACK']=='1'
    assert 'PTS_STOP_AT' not in prepare()[0]['env']
    def rejects(fn):
        try:fn()
        except (ValueError,KeyError):return
        raise AssertionError('invalid evidence accepted')
    log.write_text(log.read_text()+'extra')
    rejects(prepare)
    row['sha256']=m.sha(log);summary.write_text(json.dumps({'rows':[row,row]}))
    rejects(prepare)
    summary.write_text(json.dumps({'rows':[row]}))
    report.write_text(report.read_text()+' ')
    rejects(prepare)
    report.write_text(json.dumps(data))
    model.write_bytes(b'other')
    rejects(prepare)
    model.write_bytes(b'fixture-model')
    assert len(prepare())==1
    # Exceed the bounded report cache and revisit the first source. The
    # returned manifests must preserve exact report identity after eviction.
    sources={};many=[]
    for i in range(20):
        new_report=root/f'cache-source-{i}.json'
        new_report.write_text(json.dumps({**data,'test_report_id':i}))
        report_hash=m.sha(new_report);sources[report_hash]=new_report.name
        name=f'cache-case-{i}.log';case_log=root/name
        payload={**q,'browserObservations':dict(report_sha256=report_hash,index=0,quality='lite')}
        case_log.write_text(json.dumps(payload,indent=2)+'\nBROWSER PRESENTED GAME PASS\n')
        many.append(dict(file=name,log=name,observations=2,sha256=m.sha(case_log)))
    first=root/'cache-source-0.json';last=root/'revisited.log'
    last.write_text(json.dumps({**q,'browserObservations':dict(report_sha256=m.sha(first),index=0,quality='lite')},indent=2)+'\nBROWSER PRESENTED GAME PASS\n')
    many.append(dict(file=last.name,log=last.name,observations=2,sha256=m.sha(last)))
    index.write_text(json.dumps(sources));summary.write_text(json.dumps({'rows':many}))
    prepared=prepare();assert len(prepared)==21
    assert prepared[0]['env']['PTS_BROWSER_REPORT']==prepared[-1]['env']['PTS_BROWSER_REPORT']==str(first)
    first.write_text(first.read_text()+' ')
    rejects(prepare)
print('exact replay preparation contract PASS: input hashes, model hash, unique case and complete harness')
