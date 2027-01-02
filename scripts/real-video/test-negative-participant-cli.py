import json,tempfile,subprocess,sys,hashlib,pathlib
from video_timing import cadence_summary
P=pathlib.Path(__file__).parent
with tempfile.TemporaryDirectory() as tmp:
 root=pathlib.Path(tmp); cases=[]
 for i in range(40):
  # 20 distinct canonical participants, 2 non-overlapping separate recordings each.
  # P0 and P1 each fail exactly one interval, for different reasons.
  sid=f'P{i//2}'
  t=[0,33,66]
  events=[{'name':'punch_left','type':'attack'}] if i==1 else []
  records=[dict(t=ti,full=dict(visible=True,ready=i!=3,events=events if ti==33 else []),upper=dict(visible=True,ready=True,events=[])) for ti in t]
  h=hashlib.sha256(f'fixture{i}'.encode()).hexdigest()
  name=f'case{i}'
  trace=dict(source_sha256=h,model_sha256='a'*64,variant='original',records=records,**cadence_summary(t,'source-pts'))
  (root/(name+'.classified.json')).write_text(json.dumps(trace))
  for mode in ('full','upper'):
   cases.append(dict(trace=name,group=sid,participant_id=sid,split='validation',profile=mode,events=[],source_recording_sha256=h,source_window_ms=[0,66],subject_reviewed=True,labels_reviewed=True))
 manifest=root/'manifest.json';manifest.write_text(json.dumps(dict(cases=cases)))
 res=json.loads(subprocess.check_output([sys.executable,str(P/'score.py'),str(manifest),str(root),'--tolerance-ms','0']))
 cohorts={r['profile']:r for r in res['cohorts']}
 f,u=cohorts['full'],cohorts['upper']
 assert f['negative_clips']==u['negative_clips']==40
 assert f['negative_participants']==u['negative_participants']==20
 assert f['negative_ready_pass_rate']==.95 and f['negative_participants_passed']==18 and f['negative_participant_pass_rate']==.9
 assert u['negative_ready_pass_rate']==u['negative_participant_pass_rate']==1 and u['negative_participants_passed']==20
 assert not res['release_gate']['event_gate_passed'] # missing combat labels
 print('CLI NEGATIVE SUBJECT ACCOUNTING PASS: full 38/40 clips but 18/20 subjects; upper 40/40 clips,20/20 subjects; no release credit.')
