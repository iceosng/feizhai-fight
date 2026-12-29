"""Report source-labelled side-view events. No unlabelled-tail precision claim."""
import argparse,json
from collections import Counter
from pathlib import Path
from score import score
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('results',type=Path)
args=p.parse_args()
manifest=json.loads((Path(__file__).parent/'adam-boxing-manifest.json').read_text())
expected=manifest['events']
for case in manifest['cases']:
    trace=json.loads((args.results/(case['trace']+'.classified.json')).read_text())
    profile=case['profile']
    rows=trace['records']
    attacks=[{'t':r['t'],'name':e['name']} for r in rows for e in r[profile]['events'] if e['type']=='attack']
    labelled=[e for e in attacks if any(x['start_ms']<=e['t']<=x['end_ms'] for x in expected)]
    counts,tp,fp,fn=score(expected,labelled,0)
    print(json.dumps({'trace':case['trace'],'profile':profile,'observations':len(rows),
        'source_label_count':len(expected),'matched':tp,'wrong_or_duplicate_in_label_windows':fp,
        'missing_labels':fn,'label_window_attacks':labelled,
        'unlabelled_attacks':[e for e in attacks if e not in labelled],
        'framing':dict(Counter(r[profile]['framing'] for r in rows)),
        'per_action':dict(counts)},ensure_ascii=False))
