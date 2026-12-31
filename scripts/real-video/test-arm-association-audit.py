import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("audit",Path(__file__).with_name("audit-arm-association.py"))
audit=importlib.util.module_from_spec(spec);spec.loader.exec_module(audit)
def frame(pts,wristx):
    coords={"left_shoulder":(.4,.3,0),"left_elbow":(.4,.45,0),"left_wrist":(wristx,.5,0),"right_shoulder":(.6,.3,0),"right_elbow":(.65,.45,0),"right_wrist":(.65,.6,0)}
    j={n:dict(confidence=.9,raw=dict(zip("xyz",p)))for n,p in coords.items()}
    return dict(pts=pts,wall=pts,observationTime=pts,joints=j,world=j)
a,b=frame(100,.4),frame(142,.7)
r=audit.compare(a,b,"left",1)
assert r["source_gap"]==42 and r["wrist_travel"]>1.4 and r["shoulder_travel"]==0
assert r["upper_length_ratio"]==1 and r["fore_length_ratio"]>1
b["observationTimeInvalid"]=True;assert audit.compare(a,b,"left",1)is None
b=frame(142,.7);del b["world"]["left_wrist"];assert audit.compare(a,b,"left",1)is None
b=frame(100,.7);assert audit.compare(a,b,"left",1)is None
print("ARM ASSOCIATION AUDIT PASS: observed geometry, clock and missing-data controls")
