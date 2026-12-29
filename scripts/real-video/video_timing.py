"""Presentation timestamps for an offline single-camera inference replay.

OpenCV's reported FPS may be average FPS for VFR video. In particular,
dropping encoded repeated frames changes actual observation spacing. Use
FFprobe's decoded presentation timestamps rather than distributing frames
uniformly over the clip. Never interpolate, repeat, or invent frames.
"""
import json
import math
import statistics
import subprocess


def normalize_pts(values):
    if not values:
        raise ValueError('No video presentation timestamps')
    seconds = [float(v) for v in values]
    if not all(math.isfinite(t) for t in seconds):
        raise ValueError('Nonfinite video presentation timestamp')
    ms = [round((t-seconds[0])*1000) for t in seconds]
    if any(b <= a for a, b in zip(ms, ms[1:])):
        raise ValueError('Duplicate, unordered or sub-millisecond video timestamps')
    return ms


def probe_pts(path):
    try:
        p = subprocess.run(['ffprobe','-v','error','-select_streams','v:0',
                            '-show_entries','frame=best_effort_timestamp_time',
                            '-of','json',str(path)],
                           capture_output=True,text=True,check=True,timeout=180)
    except (FileNotFoundError,subprocess.CalledProcessError,subprocess.TimeoutExpired) as e:
        raise RuntimeError(f'FFprobe could not read presentation timestamps: {path}. '
                           'Install FFmpeg/FFprobe, or explicitly choose --timing cfr '
                           'only for a known constant-frame-rate clip.') from e
    frames = json.loads(p.stdout).get('frames',[])
    if not frames or any('best_effort_timestamp_time' not in f for f in frames):
        raise ValueError(f'Video frames lack presentation timestamps: {path}')
    return normalize_pts([f['best_effort_timestamp_time'] for f in frames])


def cadence_summary(ms, mode):
    deltas = [b-a for a,b in zip(ms,ms[1:])]
    return {'frame_timing':mode,'frame_count':len(ms),
            'median_interval_ms':statistics.median(deltas) if deltas else None,
            'min_interval_ms':min(deltas) if deltas else None,
            'max_interval_ms':max(deltas) if deltas else None}
