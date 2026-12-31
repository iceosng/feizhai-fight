"""Funnel diagnosis for frozen broad positive windows, not release accuracy.

Compare actual browser-presented PTS with the source manifest. Report capture,
framing and measured joints separately from recognition. A skipped frame or
out-of-view joint is never counted as an observed action, and an event in a
coarse window is not proof of exact technique/side.
"""
import argparse
import collections
import json
import math
from pathlib import Path

SIDES = ("left", "right")


def valid_run(row):
    return (
        not row.get("error")
        and not row.get("interruptions")
        and row.get("unmatchedDelivered") == 0
        and len(row.get("records", [])) == row.get("deliveredFrames")
    )


def finite_point(point, image):
    if not point or not math.isfinite(point.get("confidence", float("nan"))):
        return False
    raw = point.get("raw", {})
    return (
        point["confidence"] >= .55
        and all(math.isfinite(raw.get(k, float("nan"))) for k in "xyz")
        and (not image or (.015 < raw["x"] < .985 and .015 < raw["y"] < .985))
    )


def arm_observed(frame, side):
    return all(
        finite_point((frame.get("joints") or {}).get(f"{side}_{part}"), True)
        and finite_point((frame.get("world") or {}).get(f"{side}_{part}"), False)
        for part in ("shoulder", "elbow", "wrist")
    )


def attack_family(event):
    if event.get("type") != "attack":
        return None
    name = event.get("name", "")
    if name.startswith(("punch_", "hook_", "uppercut_", "slash_")) or name == "stab":
        return "arm"
    if name.startswith("kick_"):
        return "kick"
    if name.startswith("knee_"):
        return "knee"
    return "other"


def diagnose(row, window, source_pts):
    start, end = window["start_ms"], window["end_ms"]
    if start > end:
        raise ValueError("Inverted frozen window")
    observations = [r for r in row["records"] if start <= r["pts"] <= end]
    pts = [r["pts"] for r in observations]
    if pts != sorted(set(pts)) or not set(pts).issubset(source_pts):
        raise ValueError("Repeated, nonmonotone, or unmatched source observation")
    # Framing's ready flag alone can permit defense/warmup without an attack.
    # Keep the stricter status separately; do not treat a one-arm status
    # as always unsafe or always capable of recognizing the intended action.
    ready = [r for r in observations if r.get("ready") and r.get("framing") == "ready"]
    arms = {s: sum(arm_observed(r, s) for r in observations) for s in SIDES}
    same_family = [
        dict(pts=r["pts"], name=e["name"])
        for r in observations for e in r.get("events", [])
        if attack_family(e) == window["family"]
    ]
    status = (
        "no_delivered_observation" if not observations
        else "single_observation" if len(observations) == 1
        else "limited_exact_ready" if len(ready) < 2
        else "exact_ready_observations"
    )
    return dict(
        window=window,
        expected_source_frames=sum(start <= t <= end for t in source_pts),
        delivered_observations=len(observations),
        exact_ready_observations=len(ready),
        general_ready_observations=sum(bool(r.get("ready")) for r in observations),
        framing=dict(collections.Counter(r.get("framing") for r in observations)),
        measured_arm_observations=arms,
        same_family_events=same_family,
        evidence_status=status,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--labels", type=Path, required=True)
    parser.add_argument("--sources", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("reports", type=Path, nargs="+")
    args = parser.parse_args()
    labels = {c["name"] + ".mp4": c for c in json.loads(args.labels.read_text())["cases"]}
    sources = {c["name"] + ".mp4": c for c in json.loads(args.sources.read_text())["sources"]}
    rows = []
    for report in args.reports:
        for i, row in enumerate(json.loads(report.read_text())["results"]):
            label = labels.get(row["file"])
            if not valid_run(row) or not label or not label["events"]:
                continue
            source = sources[row["file"]]
            if source["sha256"] != row["sourceSha256"]:
                raise ValueError(f"Wrong source bytes for {row['file']}")
            pts = set(source["source_pts_ms"])
            rows.append(dict(
                report=report.name,
                run=i,
                file=row["file"],
                profile=row["profile"],
                requested_quality=row.get("requestedQuality"),
                primary_target=row.get("primaryTarget"),
                windows=[diagnose(row, w, pts) for w in label["events"]],
            ))
    args.out.write_text(json.dumps(dict(
        note="Frozen broad window diagnostics, not exact class or independent accuracy.",
        rows=rows,
    ), ensure_ascii=False, indent=2))
    for row in rows:
        print(row["file"], row["profile"], dict(collections.Counter(
            w["evidence_status"] for w in row["windows"]
        )), "windows_with_same_family", sum(bool(w["same_family_events"]) for w in row["windows"]))


if __name__ == "__main__":
    main()
