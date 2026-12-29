"""Exact timing validation, no inferred intermediate frames."""
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('pixel_substream',Path(__file__).with_name('verify-pixel-substream.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
parent=[0,42,83,125,167,209,250,292,334]
assert m.validate(parent,[0,83,167,250,334],2,0)==0
assert m.validate(parent,[0,83,167,250],2,1)==0
assert m.validate(parent,[0,84,167,250],2,1)==1
for child,s,o in [([0,83,160,250],2,1),([0,83,83,250],2,1),([0,83,167],2,1),([0,83,167,250],1,0)]:
    try:m.validate(parent,child,s,o)
    except ValueError:pass
    else:raise AssertionError('bad substream accepted')
print('PIXEL SUBSTREAM: exact selected source PTS, +/-1ms rounding, no invented observations')
