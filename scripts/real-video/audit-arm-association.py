"""Diagnostic only: adjacent observed arm geometry and target continuity.

No biometric identity, no inferred hidden joints, no interpolation, no action
classification. World landmarks are model estimates, not measured bone sizes.
Use this to compare real source deliveries and decide which assumptions merit
independent testing before modifying a real-time classifier.
"""
import argparse
import json
import math
from pathlib import Path


def point(frame, key, coordinate, minimum=.45):
    joint = (frame.get(coordinate) or {}).get(key)
    if not joint:
        return None
    conf = joint.get("confidence")
    raw = joint.get("raw", {})
    if not isinstance(conf, (float, int)) or not math.isfinite(conf) or conf < minimum:
        return None
    try:
        xyz = tuple(float(raw[k]) for k in "xyz")
    except (KeyError, TypeError, ValueError):
        return None
    if not all(math.isfinite(v) for v in xyz):
        return None
    if coordinate == "joints" and not (.015 < xyz[0] < .985 and .015 < xyz[1] < .985):
        return None
    return xyz, conf


def norm(v):
    return math.sqrt(sum(x*x for x in v))


def diff(a,b):
    return tuple(x-y for x,y in zip(a,b))


def image(raw, aspect):
    return raw[0]*aspect, raw[1]


def arm(frame, side, aspect):
    names = [side+"_"+p for p in ("shoulder","elbow","wrist")]
    im = [point(frame, n, "joints") for n in names]
    world = [point(frame, n, "world") for n in names]
    shoulders = [point(frame, s+"_shoulder", "joints", .55) for s in ("left","right")]
    world_shoulders = [point(frame, s+"_shoulder", "world", .55) for s in ("left","right")]
    if not all(x is not None for x in im+world+shoulders+world_shoulders):
        return None
    shoulder,elbow,wrist = [image(p[0],aspect) for p in im]
    wsh,wel,wwr = [p[0] for p in world]
    metric_upper,metric_fore = norm(diff(wsh,wel)),norm(diff(wel,wwr))
    span = norm(diff(*[image(p[0],aspect) for p in shoulders]))
    world_span = norm(diff(*[p[0] for p in world_shoulders]))
    if min(metric_upper,metric_fore,span,world_span) < .035:
        return None
    return dict(shoulder=shoulder,wrist=wrist,upper=metric_upper,fore=metric_fore,
                span=span,world_span=world_span,confidence=min(p[1] for p in im+world))


def compare(a,b,side,aspect):
    """Return an evidence row, or None when there is no actual adjacent proof."""
    if a.get("observationTimeInvalid") or b.get("observationTimeInvalid"):
        return None
    # A supplied empty/missing timing field is not a real source observation.
    at,bt = a.get("observationTime"), b.get("observationTime")
    if not all(isinstance(x,(int,float)) and math.isfinite(x) for x in (at,bt)):
        return None
    gap=bt-at
    wgap=b["wall"]-a["wall"]
    if not (0<gap<=140 and 0<wgap<=180 and abs(wgap-gap)<=50):
        return None
    x,y=arm(a,side,aspect),arm(b,side,aspect)
    if x is None or y is None:
        return None
    sw=max(x["span"],y["span"],.075)
    ds=diff(y["shoulder"],x["shoulder"]);dw=diff(y["wrist"],x["wrist"])
    other="right" if side=="left" else "left"
    upper=y["upper"]/x["upper"];fore=y["fore"]/x["fore"];scale=y["world_span"]/x["world_span"]
    return dict(pts=b["pts"],prior_pts=a["pts"],source_gap=gap,wall_gap=wgap,
                side=side,confidence=[x["confidence"],y["confidence"]],
                image_span_ratio=y["span"]/x["span"],world_shoulder_ratio=scale,
                upper_length_ratio=upper,fore_length_ratio=fore,
                relative_upper_ratio=upper/scale,relative_fore_ratio=fore/scale,
                shoulder_travel=norm(ds)/sw,wrist_travel=norm(dw)/sw,
                independent_wrist_travel=norm(diff(dw,ds))/sw,
                opposite_observed=[arm(a,other,aspect) is not None,arm(b,other,aspect) is not None])


def main():
    pa=argparse.ArgumentParser(description=__doc__)
    pa.add_argument("--out",type=Path,required=True)
    pa.add_argument("reports",type=Path,nargs="+")
    args=pa.parse_args();rows=[]
    for path in args.reports:
        for i,r in enumerate(json.loads(path.read_text())["results"]):
            if r.get("error") or r.get("interruptions") or r.get("unmatchedDelivered")!=0:
                continue
            records=r.get("records",[])
            if len(records)!=r.get("deliveredFrames"):
                continue
            pts=[f["pts"] for f in records]
            if pts!=sorted(set(pts)):
                raise ValueError("duplicate or nonmonotone source delivery")
            traces=[]
            for a,b in zip(records,records[1:]):
                for side in ("left","right"):
                    out=compare(a,b,side,r["width"]/r["height"])
                    if out:
                        out["observed_attack_events"]=[e["name"] for e in b.get("events",[]) if e.get("type")=="attack"]
                        out["observed_same_side_attack_events"]=[e["name"] for e in b.get("events",[]) if e.get("type")=="attack" and e.get("side")==side]
                        traces.append(out)
            rows.append(dict(report=path.name,run=i,file=r["file"],sha=r["sourceSha256"],profile=r["profile"],quality=r["actualQuality"],primary_target=r.get("primaryTarget"),trace=traces))
    args.out.write_text(json.dumps(dict(note=__doc__,rows=rows),indent=2))
    print("Association diagnostics:",len(rows),"valid deliveries,",sum(len(x["trace"])for x in rows),"measured adjacent arm pairs.")


if __name__=="__main__":
    main()
