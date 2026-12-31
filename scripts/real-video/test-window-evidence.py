"""Small deterministic checks only; not independent data."""
from pathlib import Path
import importlib.util

spec = importlib.util.spec_from_file_location("audit", Path(__file__).with_name("audit-window-evidence.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)

def frame(t, status="ready", attack=False):
    valid = dict(confidence=.9, raw=dict(x=.3, y=.4, z=.1))
    joints = {f"{s}_{part}": valid for s in audit.SIDES for part in ("shoulder", "elbow", "wrist")}
    return dict(pts=t, ready=True, framing=status, joints=joints, world=joints,
                events=[dict(type="attack", name="punch_left")] if attack else [])

w = dict(start_ms=100, end_ms=200, family="arm")
pts = {100, 133, 166, 200}
assert audit.diagnose(dict(records=[]), w, pts)["evidence_status"] == "no_delivered_observation"
assert audit.diagnose(dict(records=[frame(100)]), w, pts)["evidence_status"] == "single_observation"
row = dict(records=[frame(100, "one-arm"), frame(133, "arm-return", True), frame(200)])
d = audit.diagnose(row, w, pts)
assert d["evidence_status"] == "limited_exact_ready" and d["exact_ready_observations"] == 1
assert d["measured_arm_observations"] == dict(left=3, right=3)
assert d["same_family_events"] == [dict(pts=133, name="punch_left")]
assert audit.diagnose(dict(records=[frame(100), frame(166)]), w, pts)["evidence_status"] == "exact_ready_observations"
try:
    audit.diagnose(dict(records=[frame(100),frame(100)]), w, pts)
except ValueError:
    pass
else:
    raise AssertionError("Repeated presentation was admitted")
bad = frame(100)
bad["world"] = {}
assert not audit.arm_observed(bad,"left")
print("WINDOW EVIDENCE PASS: coverage, framing, exact source, missing world, family and duplicate clock checks")
