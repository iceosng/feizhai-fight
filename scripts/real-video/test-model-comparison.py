"""Model comparison contract: no double credit, no mismatched or stale replay."""
import importlib.util
import json
import tempfile
from pathlib import Path
spec=importlib.util.spec_from_file_location('compare_pose_models', Path(__file__).with_name('compare-pose-models.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
windows=[{'name':'arm_strike','start_ms':100,'end_ms':220},
         {'name':'arm_strike','start_ms':180,'end_ms':300}]
assert len(m.positive_matches(windows,[(200,'punch_left')]))==1
assert len(m.positive_matches(windows,[(150,'hook_left'),(250,'punch_right')]))==2
assert not m.positive_matches(windows,[(200,'kick_left')])
with tempfile.TemporaryDirectory() as td:
    p=Path(td)
    def write(model,source='a'*64,t=(0,40,80),stale=False):
        raw={'model':model,'model_sha256':('b' if model=='lite' else 'c')*64,
             'source_sha256':source,'frame_timing':'source-pts','variant':'original',
             'width':640,'height':480,
             'frames':[{'t':x,'ms':12,'joints':{}} for x in t]}
        classified={**raw,'records':[{'t':x} for x in t]};classified.pop('frames')
        if stale:classified['model_sha256']='d'*64
        f=p/f'clip-original-{model}.json'
        f.write_text(json.dumps(raw));Path(str(f)+'.classified.json').write_text(json.dumps(classified))
    write('lite');write('full')
    assert len(m.load_pair(p,'clip-original-lite.json'))==2
    for kwargs in ({'source':'e'*64},{'t':(0,41,80)},{'stale':True}):
        write('full',**kwargs)
        try:m.load_pair(p,'clip-original-lite.json')
        except ValueError:continue
        raise AssertionError('Accepted mismatched pair '+str(kwargs))
print('Model comparison contract: paired source, frame times, stale model check, one-to-one window credit.')
