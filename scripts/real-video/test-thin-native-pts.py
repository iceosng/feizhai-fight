"""Contract tests for cadence ablation: exact subset, source-relative time,
and explicit non-native provenance."""
import hashlib
import importlib.util
import json
import tempfile
from pathlib import Path

spec=importlib.util.spec_from_file_location('thin_native',Path(__file__).with_name('thin-native-pts.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);original=root/'source.json';out=root/'subset.json'
    frames=[{'t':t,'joints':{'sample':i}} for i,t in enumerate([0,17,33,50,67,83,100,117,133])]
    x={'frame_timing':'source-pts','fps':60,'source_sha256':'a'*64,'model_sha256':'b'*64,
       'frames':frames,'frame_count':len(frames)}
    original.write_text(json.dumps(x));m.thin(original,out,4,0);y=json.loads(out.read_text())
    assert y['frames']==frames[::4]
    assert y['frame_timing']=='thinned-source-pts' and y['fps']==15 and y['frame_count']==3
    assert y['median_interval_ms']==66.5 and y['sampled_observations']['original_trace_sha256']==hashlib.sha256(original.read_bytes()).hexdigest()
    m.thin(original,out,3,1);z=json.loads(out.read_text())
    assert z['frames']==frames[1::3] and z['frames'][0]['t']==17
    for source,step,offset in [(out,2,0),(original,1,0),(original,4,4),(original,20,0)]:
        try:m.thin(source,root/'invalid.json',step,offset)
        except ValueError:pass
        else:raise AssertionError('invalid/repeated thinning accepted')
print('THIN NATIVE PTS: exact source subset; original offset preserved; invalid/repeated thinning rejected')
