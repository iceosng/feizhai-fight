"""Compare named events and timestamps in the same real-video replay across revisions.

A change is a review item, not automatically an improvement or regression.
Use exactly the same raw traces for both runs. Do not score unlabeled intervals
as false positives. --require-identical is useful for a protected cohort.
"""
import argparse
import collections
import json
from pathlib import Path


def read_events(path):
    data = json.loads(path.read_text())
    frames = data['records']
    if not frames:
        raise ValueError(f'Empty trace: {path}')
    timelines = {
        mode: [(r['t'], e['type'], e['name'], e.get('direction'))
               for r in frames for e in r[mode]['events']]
        for mode in ('upper', 'full')
    }
    return [r['t'] for r in frames], timelines


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('baseline', type=Path)
    p.add_argument('candidate', type=Path)
    p.add_argument('--require-identical', action='store_true')
    a = p.parse_args()
    old = {f.name for f in a.baseline.glob('*.classified.json')}
    new = {f.name for f in a.candidate.glob('*.classified.json')}
    if not old or old != new:
        raise ValueError(f'Replay sets differ: baseline-only={sorted(old-new)}, candidate-only={sorted(new-old)}')
    results = []
    changed = 0
    total_frames = 0
    for name in sorted(old):
        times, before = read_events(a.baseline / name)
        other_times, after = read_events(a.candidate / name)
        if times != other_times:
            raise ValueError(f'Frame timestamps differ: {name}')
        modes = {}
        for mode in ('upper','full'):
            x,y=collections.Counter(before[mode]),collections.Counter(after[mode])
            modes[mode] = {'identical': before[mode] == after[mode],
                           'removed':list((x-y).elements()),'added':list((y-x).elements())}
        identical = all(v['identical'] for v in modes.values())
        total_frames += len(times)
        changed += not identical
        results.append({'trace':name,'frames':len(times),'identical':identical,'modes':modes})
    print(json.dumps({'clips':len(old),'frames':total_frames,'changed_clips':changed,
                      'cases':results,'note':'Timeline comparison only; no accuracy inference.'},indent=2))
    if a.require_identical and changed:
        raise SystemExit(2)


if __name__ == '__main__':
    main()
