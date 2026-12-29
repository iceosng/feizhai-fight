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


def display_geometry(width, height, sar):
    """Aspect-aware comparison dimensions for non-square source pixels.

    Preserve the encoded longer-in-display axis as the browser does for
    anamorphic video. This is a spatial comparison only; never alter PTS
    or claim identical browser decoding/inference.
    """
    if not isinstance(width,int) or not isinstance(height,int) or min(width,height)<=0:
        raise ValueError('Invalid encoded dimensions')
    try:
        a,b=map(int,sar.split(':'))
    except (ValueError,AttributeError):
        raise ValueError('Explicit sample aspect ratio required')
    if a<=0 or b<=0 or not .25<=a/b<=4:
        raise ValueError('Unsupported sample aspect ratio')
    w,h=width,height
    if a>b:w=(2*width*a+b)//(2*b)
    elif a<b:h=(2*height*b+a)//(2*a)
    if max(w,h)>4096 or w*h>12_000_000:
        raise ValueError('Display geometry too large for comparison')
    return {'encoded_width':width,'encoded_height':height,'sample_aspect_ratio':sar,
            'display_width':w,'display_height':h,'resample':'opencv-linear-if-needed'}


def probe_display_geometry(path):
    x=subprocess.run(['ffprobe','-v','error','-select_streams','v:0','-show_entries',
                      'stream=width,height,sample_aspect_ratio','-of','json',str(path)],
                     capture_output=True,text=True,check=True,timeout=30)
    streams=json.loads(x.stdout).get('streams',[])
    if len(streams)!=1:raise ValueError('Exactly one selected video stream required')
    s=streams[0]
    return display_geometry(s['width'],s['height'],s.get('sample_aspect_ratio'))
