"""Contract tests for log comparison, not simulated recognition accuracy."""
import importlib.util
import json
import pathlib
import tempfile
from copy import deepcopy
spec = importlib.util.spec_from_file_location('compare_game', pathlib.Path(__file__).with_name('compare-actual-game.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
base = dict(sourceJumps=[], sourceHash='a'*64, browserObservations={'records': 1},
            preflight={'frame': 10}, frames=1, decoded=[dict(i=0, at=1002, t=0)],
            browserPresented=True, synthetic=False, errors=[], sourceContacts=[],
            recognized=[], readiness=[dict(at=1002, state='ready')], framing=[],
            dodges=[], jumps=[], guards=[], admission=[], contacts=[], damage=[], avatar=[], state={})
with tempfile.TemporaryDirectory() as d:
    root = pathlib.Path(d)
    def log(name, data, passed=True):
        (root/name).write_text('VITE startup\n'+json.dumps(data, indent=2)+'\n'+
                               ('BROWSER PRESENTED GAME PASS' if passed else 'AssertionError'), encoding='utf-8')
    log('a.log', base)
    log('b.log', base)
    p = root/'manifest.json'
    p.write_text(json.dumps([dict(id='one',baseline='a.log',candidate='b.log')]))
    assert m.compare(p)['unchanged']==1
    changed = deepcopy(base)
    changed['sourceContacts']=[dict(name='kick_left',sourceTime=733,damage=16)]
    log('b.log',changed)
    r=m.compare(p)
    assert r['changed']==1 and r['rows'][0]['contactDamage']['candidate']==16
    altered=deepcopy(changed);altered['preflight']['frame']=11
    log('b.log',altered)
    assert m.compare(p)['uncomparable']==1
    changed=deepcopy(base);changed['sourceJumps']=[{'sourceTime':733,'ready':True}]
    log('b.log',changed)
    assert m.compare(p)['changed']==1
    altered=deepcopy(base);altered['decoded'][0]['at']+=1
    log('b.log',altered)
    assert m.compare(p)['uncomparable']==1
    log('b.log',base,passed=False)
    assert m.compare(p)['unchanged']==1 and m.compare(p)['candidate_harness_passed']==0
    altered=deepcopy(base);altered['synthetic']=True
    log('b.log',altered)
    assert m.compare(p)['incomplete']==1
    (root/'b.log').write_text('TimeoutError')
    assert m.compare(p)['incomplete']==1
print('Actual game comparison contract: exact delivery, outcomes, harness status and missing evidence.')
