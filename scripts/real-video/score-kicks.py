"""Class-only kick window diagnostic, not independent-person accuracy."""
import argparse
import collections
import json
from pathlib import Path

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('results', type=Path)
    parser.add_argument('--manifest', type=Path, default=Path(__file__).with_name('taekwondo-kick-manifest.json'))
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text())
    paths = {p.name.split('-original-lite.json')[0]:p for p in args.results.glob('*-original-lite.json.classified.json')}
    stats = collections.defaultdict(collections.Counter)
    cached = {}
    for w in manifest['windows']:
        video = w['video']
        if video not in paths:
            raise SystemExit(f'Missing replay for {video}')
        if video not in cached:
            cached[video] = json.loads(paths[video].read_text())['records']
        rows = cached[video]
        start, end = 1000*w['start']-150, 1000*w['end']+150
        hits = [(r['t'], e['name']) for r in rows if start <= r['t'] <= end
                for e in r['full']['events'] if e['name'].startswith('kick_')]
        count = stats[w['split']]
        count['windows'] += 1
        count['detected'] += bool(hits)
        count['exactly_once'] += len(hits) == 1
        count['extra_events_in_window'] += max(0,len(hits)-1)
        if len(hits)!=1:
            print(w['split'], video, w['start'], w['end'], hits)
    for split,count in stats.items():
        print(split, dict(count))
    upper_leg_events = sum(e['name'].startswith(('kick_', 'knee_')) for p in paths.values()
                           for r in json.loads(p.read_text())['records'] for e in r['upper']['events'])
    print('upper_leg_events', upper_leg_events, 'videos', len(paths))
    if upper_leg_events:
        raise SystemExit('Unexpected upper-mode leg events')

if __name__ == '__main__':
    main()
