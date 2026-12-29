"""Paired negative evaluation must penalize attacks and low readiness."""
import importlib.util,json,tempfile
from pathlib import Path
spec=importlib.util.spec_from_file_location('score_exercise',Path(__file__).with_name('score-exercise-negatives.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);a=root/'base';b=root/'candidate';a.mkdir();b.mkdir()
    c={'trace':'example.json','group':'P1','cohort':'development','source_sha256':'a'*64,'model_sha256':'b'*64,'frame_timing':'source-pts'}
    def rec(t,ready,attack):
        return {'t':t,**{s:{'ready':ready,'visible':True,'events':[{'type':'attack','name':'punch_left'}] if attack else []} for s in ('upper','full')}}
    d={**c,'records':[rec(0,True,True),rec(40,True,False)]}
    (a/'example.json.classified.json').write_text(json.dumps(d))
    newer={**c,'records':[rec(0,False,False),rec(40,False,False)]}
    (b/'example.json.classified.json').write_text(json.dumps(newer))
    report=m.evaluate({'clips':[c]},a,b)
    assert all(x['base']['attacks']==1 and x['candidate']['attacks']==0 and
        x['candidate']['low_ready']==1 and x['candidate']['ready_attack_free']==0 for x in report['summary'])
    for bad in ({**newer,'source_sha256':'c'*64},{**newer,'records':[rec(0,False,False),rec(41,False,False)]}):
        (b/'example.json.classified.json').write_text(json.dumps(bad))
        try:m.evaluate({'clips':[c]},a,b)
        except ValueError:pass
        else:raise AssertionError('accepted mismatch')
print('Exercise negative regression: exact paired source/time and readiness accounting passed.')
