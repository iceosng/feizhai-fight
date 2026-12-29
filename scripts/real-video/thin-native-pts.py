"""Controlled delivery ablation: select actual source-PTS frames; never synthesize.
All offsets use the original time base. Not independent video/model inference or release accuracy.
"""
import argparse
import hashlib
import json
from pathlib import Path
from statistics import median


def thin(source: Path, output: Path, step: int, offset: int) -> None:
    data = source.read_bytes()
    trace = json.loads(data)
    if trace.get('frame_timing') != 'source-pts' or trace.get('sampled_observations') or not trace.get('source_sha256') or not trace.get('model_sha256'):
        raise ValueError('Expected unmodified native-PTS source with model and video hashes')
    if step < 2 or not 0 <= offset < step:
        raise ValueError('Expected step >= 2, 0 <= offset < step')
    frames = trace['frames'][offset::step]
    gaps = [b['t'] - a['t'] for a, b in zip(frames, frames[1:])]
    if not gaps or min(gaps) <= 0:
        raise ValueError('At least two strictly timed actual samples required')
    trace.update(frames=frames, frame_count=len(frames), fps=trace['fps']/step,
                 frame_timing='thinned-source-pts',
                 median_interval_ms=median(gaps), min_interval_ms=min(gaps), max_interval_ms=max(gaps),
                 sampled_observations={'step': step, 'offset': offset, 'original': source.name,
                                       'original_trace_sha256': hashlib.sha256(data).hexdigest()})
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(trace, separators=(',', ':')))


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('source', type=Path)
    p.add_argument('output', type=Path)
    p.add_argument('--step', type=int, required=True)
    p.add_argument('--offset', type=int, default=0)
    a = p.parse_args()
    thin(a.source, a.output, a.step, a.offset)
