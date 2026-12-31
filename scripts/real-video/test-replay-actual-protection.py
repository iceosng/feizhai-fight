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
print('exact replay preparation contract PASS: input hashes, model hash, unique case and complete harness')
