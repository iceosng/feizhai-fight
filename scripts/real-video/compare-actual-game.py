"""Compare actual browser-delivered game evidence, not raw replay or accuracy.

Manifest: [{"id": "case", "baseline": "old.log", "candidate": "new.log"}]
Paths relative to the manifest directory unless absolute. Logs may contain
Vite output and an expected assertion failure after the JSON evidence.
A failed expectation does not turn into a successful test: harness status is
reported separately. Changed input is never evidence of a recognition fix.
"""
import argparse
import json
import pathlib
import re
import sys


def load_evidence(path):
    text = pathlib.Path(path).read_text(encoding='utf-8', errors='replace')
    # The harness emits a JSON object with sourceJumps as its first key;
    # don't accidentally parse Vite log objects or a partially captured log.
    matches = re.finditer(r'(?m)^\{\s*"sourceJumps"\s*:', text)
    for match in matches:
        try:
            obj, _ = json.JSONDecoder().raw_decode(text[match.start():])
        except ValueError:
            continue
        if not isinstance(obj, dict):
            continue
        required = ('browserPresented', 'sourceHash', 'browserObservations', 'preflight', 'frames',
                    'decoded', 'sourceContacts', 'recognized', 'readiness', 'framing', 'errors',
                    'sourceJumps', 'dodges', 'jumps', 'guards', 'admission', 'contacts', 'damage', 'avatar', 'state')
        if any(k not in obj for k in required):
            continue
        if (not obj['browserPresented'] or obj.get('synthetic') or obj['errors'] or
                not isinstance(obj['sourceHash'], str) or not re.fullmatch(r'[a-fA-F0-9]{64}', obj['sourceHash']) or
                not isinstance(obj['frames'], int) or obj['frames'] < 1 or
                not isinstance(obj['decoded'], list) or len(obj['decoded']) != obj['frames'] or
                not isinstance(obj['browserObservations'], dict) or not isinstance(obj['preflight'], dict) or
                not isinstance(obj['recognized'], list) or not isinstance(obj['sourceContacts'], list)):
            raise ValueError('not intact, nonsynthetic browser-presented game evidence')
        # No inference or timestamp interpolation is performed here.
        return obj, 'BROWSER PRESENTED GAME PASS' in text
    raise ValueError('missing complete game evidence JSON')


INPUT_KEYS = ('sourceHash', 'browserObservations', 'preflight', 'frames', 'decoded')
OUTCOME_KEYS = ('recognized', 'sourceContacts', 'readiness', 'framing', 'sourceJumps',
                'dodges', 'jumps', 'guards', 'admission', 'contacts', 'damage', 'avatar', 'state')


def compare_row(case, directory):
    row = {'id': case['id']}
    try:
        a, ap = load_evidence(directory / case['baseline'])
        b, bp = load_evidence(directory / case['candidate'])
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return {**row, 'status': 'incomplete', 'issue': str(exc)}
    row['harnessPass'] = {'baseline': ap, 'candidate': bp}
    row['inputMatch'] = {k: a[k] == b[k] for k in INPUT_KEYS}
    row['observations'] = {'baseline': a['frames'], 'candidate': b['frames']}
    if not all(row['inputMatch'].values()):
        return {**row, 'status': 'uncomparable', 'issue': 'source, preflight or delivery differs'}
    row['outcomeMatch'] = {k: a[k] == b[k] for k in OUTCOME_KEYS}
    row['contactDamage'] = {
        'baseline': sum(x['damage'] for x in a['sourceContacts']),
        'candidate': sum(x['damage'] for x in b['sourceContacts'])
    }
    row['contacts'] = {'baseline': a['sourceContacts'], 'candidate': b['sourceContacts']}
    row['recognitions'] = {'baseline': a['recognized'], 'candidate': b['recognized']}
    row['status'] = 'unchanged' if all(row['outcomeMatch'].values()) else 'changed'
    return row


def compare(manifest):
    manifest = pathlib.Path(manifest)
    cases = json.loads(manifest.read_text(encoding='utf-8'))
    if not isinstance(cases, list) or not cases or len({x['id'] for x in cases}) != len(cases):
        raise ValueError('manifest must contain unique nonempty cases')
    rows = [compare_row(x, manifest.parent) for x in cases]
    counts = {k: sum(x['status'] == k for x in rows)
              for k in ('unchanged', 'changed', 'uncomparable', 'incomplete')}
    counts['candidate_harness_passed'] = sum(x.get('harnessPass', {}).get('candidate', False) for x in rows)
    return {'note': 'Actual delivery comparison only. Same-source change is not independent population accuracy.',
            'cases': len(rows), **counts, 'rows': rows}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('manifest', type=pathlib.Path)
    ap.add_argument('--output', type=pathlib.Path)
    ap.add_argument('--require-unchanged', action='store_true',
                    help='reject any outcome difference or candidate harness failure')
    args = ap.parse_args()
    report = compare(args.manifest)
    data = json.dumps(report, indent=2, ensure_ascii=False)
    if args.output:
        args.output.write_text(data, encoding='utf-8')
    else:
        print(data)
    invalid = report['incomplete'] or report['uncomparable']
    unexpected = args.require_unchanged and (report['changed'] or
                   report['candidate_harness_passed'] != report['cases'])
    return 2 if invalid or unexpected else 0


if __name__ == '__main__':
    sys.exit(main())
