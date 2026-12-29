"""Positive-only sparse-FPS clip coverage, not a precision/recall release gate."""
import argparse,json
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('results',type=Path)
args=p.parse_args()
manifest=json.loads((Path(__file__).parent/'sparse-boxing-manifest.json').read_text())
for case in manifest['cases']:
    data=json.loads((args.results/(case['trace']+'.classified.json')).read_text())
    profile=case['profile']
    hits=[(r['t'],e['name']) for r in data['records'] for e in r[profile]['events'] if e['type']=='attack']
    selected=[]
    for event in manifest['events']:
        matched=[a for a in hits if a[1]==event['name'] and event['start_ms']<=a[0]<=event['end_ms']]
        if matched:selected.append(matched[0])
    print(json.dumps({'trace':case['trace'],'profile':profile,'native_frames':len(data['records']),
        'matched_clear_left_jabs':len(selected),'reviewed_left_jabs':len(manifest['events']),
        'matched':selected,'other_attacks_unscored':[a for a in hits if a not in selected]},ensure_ascii=False))
