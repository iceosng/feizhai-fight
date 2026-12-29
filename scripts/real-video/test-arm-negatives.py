import importlib.util,json,tempfile
from pathlib import Path
spec=importlib.util.spec_from_file_location('score_arm',Path(__file__).with_name('score-arm-negatives.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as tmp:
    a=Path(tmp)/'a';b=Path(tmp)/'b';a.mkdir();b.mkdir()
    c={'trace':'clip.json','profile':'full','group':'adult-1','windows':[[0,100]],'forbidden_attack_families':['punch','uppercut','hook','slash','stab']}
    p={'trace':'clip.json','source_sha256':'a'*64,'model_sha256':'b'*64,'frame_timing':'source-pts'}
    def r(t,ready,events):return {'t':t,'full':{'ready':ready,'visible':True,'events':[{'type':'attack','name':e} for e in events]}}
    before={**p,'records':[r(0,True,['kick_left']),r(40,True,['punch_left']),r(80,True,['knee_right'])]}
    after={**p,'records':[r(0,False,[]),r(40,False,[]),r(80,False,[])]}
    def run(new):
        (a/'clip.json.classified.json').write_text(json.dumps(before));(b/'clip.json.classified.json').write_text(json.dumps(new))
        return m.evaluate({'cases':[c]},{'clips':[p]},a,b)
    d=run(after);assert d['totals']['base']['false_arm_attacks']==1
    assert d['totals']['candidate']['false_arm_attacks']==0 and not d['totals']['candidate']['ready_attack_free']
    for bad in ({**after,'source_sha256':'c'*64},{**after,'records':[r(0,False,[]),r(41,False,[]),r(80,False,[])]},{**after,'sampled_observations':{'step':2}}):
        try:run(bad)
        except ValueError:pass
        else:raise AssertionError('accepted unpaired data')
print('Arm-only negatives: kicks/knees allowed, arm strikes and low readiness penalized, native exact paired timeline checked.')
