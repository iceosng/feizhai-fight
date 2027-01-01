"""Recreate a previous actual-game regression from exact verified inputs.

The baseline summary contains rows with file, log, observations, sha256
(the baseline log hash). The supplied index maps report SHA256 to source
report paths under workspace. No new observations are synthesized. A
manifest written by --prepare-only can also be inspected before running.
"""
import argparse
import concurrent.futures
from collections import OrderedDict
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

helper = importlib.util.spec_from_file_location('actual_compare', Path(__file__).with_name('compare-actual-game.py'))
compare = importlib.util.module_from_spec(helper)
helper.loader.exec_module(compare)


def sha(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def prepare(workspace, checkout, baseline_root, summary, index, output):
    rows = json.loads(summary.read_text())['rows']
    by_hash = json.loads(index.read_text())
    # Browser reports contain many decoded landmark dictionaries. A large
    # regression suite must not retain every loaded report while browser
    # tests run: keep an LRU bound on encoded input size and report count.
    cache = OrderedDict()
    cache_bytes = 0
    max_cache_bytes = 128 * 1024 * 1024
    max_cache_reports = 16
    model_cache = {}

    def source(h, i, quality, source_hash):
        nonlocal cache_bytes
        if not isinstance(i, int) or i < 0:
            raise ValueError('invalid report run index')
        if h not in cache:
            path = (workspace / by_hash[h]).resolve()
            if not path.is_relative_to(workspace):
                raise ValueError('report index escapes workspace')
            size=path.stat().st_size
            while cache and (len(cache)>=max_cache_reports or cache_bytes+size>max_cache_bytes):
                _, (_, _, evicted_size)=cache.popitem(last=False)
                cache_bytes-=evicted_size
            if sha(path) != h:
                raise ValueError(f'report checksum differs: {path}')
            cache[h] = path, json.loads(path.read_text()), size
            cache_bytes+=size
        cache.move_to_end(h)
        path, data, _ = cache[h]
        result = data['results'][i]
        if (result['sourceSha256'] != source_hash or result['actualQuality'] != quality or
            result['format'] != 'feizhai-browser-actual-pixels-v1' or
            result['sourceFrameTiming'] != 'presented-pts-subset' or
            result.get('error') or result.get('interruptions') or
            len(result['records']) != result['deliveredFrames']):
            raise ValueError(f'not exact intact browser delivery: {path} run {i}')
        if quality not in ('lite', 'full'):
            raise ValueError('unrecognized model quality')
        if quality not in model_cache:
            model_cache[quality] = sha(checkout/'public/models'/f'pose_landmarker_{quality}.task')
        model = model_cache[quality]
        if data.get('modelHashes') and data['modelHashes'][quality] != model:
            raise ValueError(f'installed model hash differs: {quality}')
        return path, result, model

    spec = []
    used = set()
    for row in rows:
        name = row['file']
        if Path(name).name != name or not name.endswith('.log') or name in used:
            raise ValueError(f'invalid or duplicate case name: {name}')
        used.add(name)
        old = (baseline_root / row['log']).resolve()
        if not old.is_relative_to(baseline_root):
            raise ValueError('baseline log escapes baseline root')
        if sha(old) != row['sha256']:
            raise ValueError(f'baseline log hash differs: {old}')
        q, passed = compare.load_evidence(old)
        if not passed or q['frames'] != row['observations'] or q.get('controlledDropAt') is not None:
            raise ValueError(f'baseline is not a complete actual pass: {old}')
        b, pf = q['browserObservations'], q['preflight']
        if q['profile'] not in ('full', 'upper') or not isinstance(pf['frame'], int) or pf['frame'] < 0:
            raise ValueError('invalid capture profile or preflight frame')
        path, result, model = source(b['report_sha256'], b['index'], b['quality'], q['sourceHash'])
        env = dict(PTS_PROFILE=q['profile'], PTS_BROWSER_REPORT=str(path),
                   PTS_BROWSER_RUN=str(b['index']), PTS_BROWSER_MODEL_SHA=model,
                   PTS_PREFLIGHT_FRAME=str(pf['frame']),
                   PTS_NO_ATTACK='0' if q['recognized'] else '1',
                   PTS_EXPECT_SOURCE_DAMAGE=json.dumps([{k:z[k] for k in ('name','sourceTime','damage')}
                                                         for z in q['sourceContacts']], separators=(',', ':')),
                   PTS_EXPECT_SOURCE_JUMPS=json.dumps(q['sourceJumps'], separators=(',', ':')))
        if pf.get('separate'):
            pb = pf['browserObservations']
            pp, pr, pm = source(pb['report_sha256'], pb['index'], pb['quality'], pf['sha256'])
            if pm != model or pb['quality'] != b['quality'] or pf['frame'] >= len(pr['records']):
                raise ValueError(f'preflight model/frame differs: {old}')
            env.update(PTS_PREFLIGHT_BROWSER_REPORT=str(pp), PTS_PREFLIGHT_BROWSER_RUN=str(pb['index']))
        if len(result['records']) > q['frames']:
            env['PTS_STOP_AT'] = str(q['decoded'][-1]['t'])
        if len(result['records']) < q['frames']:
            raise ValueError(f'truncated source report: {old}')
        spec.append(dict(file=name, baseline=str(old), candidate=str(output/'logs'/name), env=env))
    if not spec:
        raise ValueError('no cases')
    return spec


def execute(spec, checkout, chrome, lanes, port_base, retry):
    base = {k:v for k,v in os.environ.items() if not k.startswith('PTS_')}
    base.update(CHROME_BIN=str(chrome), PTS_DIAGNOSTICS='1')
    def lane(i):
        failures = 0
        for x in spec[i::lanes]:
            p = Path(x['candidate'])
            if retry and p.exists():
                old = p.read_text(errors='replace')
                if 'BROWSER PRESENTED GAME PASS' in old:
                    continue
                # Never hide a real completed assertion failure. Preserve
                # earlier infrastructure logs as separate attempts.
                if '{\n  "sourceJumps"' in old and 'TimeoutError' not in old:
                    print('requires manual review', p.name, flush=True)
                    failures += 1
                    continue
                saved = p.with_suffix('.log.first')
                if not saved.exists():
                    shutil.copy2(p, saved)
            with p.open('w') as out:
                result = subprocess.run(['node', 'test/real-pts-fight.browser.mjs'], cwd=checkout,
                                        env={**base, **x['env'], 'PTS_PORT':str(port_base+i)},
                                        stdout=out, stderr=subprocess.STDOUT)
            print(i, p.name, 'PASS' if result.returncode == 0 else 'FAIL', flush=True)
            failures += result.returncode != 0
        return failures
    with concurrent.futures.ThreadPoolExecutor(lanes) as pool:
        return sum(pool.map(lane, range(lanes)))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for name in ('workspace','checkout','baseline-root','summary','report-index','output'):
        ap.add_argument('--'+name, required=True, type=Path)
    ap.add_argument('--chrome', type=Path)
    ap.add_argument('--lanes', type=int, default=4)
    ap.add_argument('--port-base', type=int, default=6930)
    ap.add_argument('--prepare-only', action='store_true')
    ap.add_argument('--retry-infrastructure', action='store_true')
    a = ap.parse_args()
    if a.lanes < 1 or a.lanes > 8 or not 6900 <= a.port_base <= 65000 or a.port_base+a.lanes > 65535:
        ap.error('invalid lane or safe port range')
    if not a.prepare_only and (not a.chrome or not a.chrome.is_file()):
        ap.error('--chrome must identify an installed Chrome binary')
    output = a.output.resolve()
    spec = prepare(a.workspace.resolve(), a.checkout.resolve(), a.baseline_root.resolve(),
                   a.summary.resolve(), a.report_index.resolve(), output)
    (output/'logs').mkdir(parents=True, exist_ok=True)
    (output/'spec.json').write_text(json.dumps(spec, indent=2))
    manifest = output/'compare.json'
    manifest.write_text(json.dumps([dict(id=x['file'], baseline=x['baseline'], candidate=x['candidate']) for x in spec], indent=2))
    print('verified exact baseline and source inputs', len(spec), flush=True)
    if a.prepare_only:
        return 0
    failures = execute(spec, a.checkout.resolve(), a.chrome.resolve(), a.lanes, a.port_base, a.retry_infrastructure)
    report = compare.compare(manifest)
    (output/'comparison.json').write_text(json.dumps(report, indent=2))
    print({k:v for k,v in report.items() if k != 'rows'}, flush=True)
    return 2 if failures or report['unchanged'] != report['cases'] or report['candidate_harness_passed'] != report['cases'] else 0


if __name__ == '__main__':
    sys.exit(main())
