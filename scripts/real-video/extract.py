"""Extract the same MediaPipe Pose Landmarker model (CPU) for local video with actual presentation timestamps.
No network calls, no audio, no images in outputs. Obtain rights to the clips.
Run from the repository root; output stays outside the runtime and game saves.
"""
import argparse
import fnmatch
import hashlib
import json
import math
import time
from pathlib import Path
from video_timing import probe_pts,cadence_summary,probe_display_geometry

import cv2
import mediapipe as mp
from mediapipe.tasks.python import vision
from mediapipe.tasks.python.core.base_options import BaseOptions

LM = {'nose':0,'left_eye':2,'right_eye':5,'left_ear':7,'right_ear':8,
      'left_shoulder':11,'right_shoulder':12,'left_elbow':13,'right_elbow':14,
      'left_wrist':15,'right_wrist':16,'left_hip':23,'right_hip':24,'left_knee':25,
      'right_knee':26,'left_ankle':27,'right_ankle':28,'left_heel':29,'right_heel':30,
      'left_foot':31,'right_foot':32}

def points(landmarks,indices=LM):
    if not landmarks:
        return None
    lm=landmarks[0]
    return {k:{'raw':{'x':lm[i].x,'y':lm[i].y,'z':lm[i].z},
               'confidence':max(0,min(1,lm[i].visibility or 0))} for k,i in indices.items()}

def file_sha256(path):
    digest=hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''):
            digest.update(chunk)
    return digest.hexdigest()

def extract(file, model, variant, model_dir, timing='pts'):
    model_path=model_dir/f'pose_landmarker_{model}.task'
    source_hash=file_sha256(file)
    model_hash=file_sha256(model_path)
    opts=vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path),delegate=BaseOptions.Delegate.CPU),
        running_mode=vision.RunningMode.VIDEO,num_poses=1,min_pose_detection_confidence=.5,
        min_pose_presence_confidence=.5,min_tracking_confidence=.5)
    pts=probe_pts(file) if timing=='pts' else None
    display=probe_display_geometry(file) if variant=='display-aspect' else None
    cap=cv2.VideoCapture(str(file));fps=cap.get(cv2.CAP_PROP_FPS)
    if pts is not None and (not math.isfinite(fps) or fps<=0 or fps>240):
        fps=1000*(len(pts)-1)/pts[-1] if len(pts)>1 and pts[-1]>0 else 1
    if not cap.isOpened() or not math.isfinite(fps) or fps<=0 or fps>240:
        cap.release()
        raise RuntimeError(f'Cannot decode video/fps: {file}')
    rows=[];w=h=0
    try:
        with vision.PoseLandmarker.create_from_options(opts) as detector:
            while True:
                ok,bgr=cap.read()
                if not ok:break
                if display:
                    hh,ww=bgr.shape[:2]
                    if (ww,hh)!=(display['encoded_width'],display['encoded_height']):
                        raise RuntimeError('Decoded geometry differs from encoded stream; cannot prove display-aspect comparison')
                    size=(display['display_width'],display['display_height'])
                    if size!=(ww,hh):bgr=cv2.resize(bgr,size,interpolation=cv2.INTER_LINEAR)
                if variant=='upper-crop':
                    hh,ww=bgr.shape[:2];bgr=bgr[round(.16*hh):round(.62*hh),:]
                h,w=bgr.shape[:2]
                if pts is not None and len(rows)>=len(pts):
                    raise RuntimeError(f'OpenCV decoded more frames than FFprobe: {file}')
                t=pts[len(rows)] if pts is not None else round(len(rows)*1000/fps)
                img=mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(bgr,cv2.COLOR_BGR2RGB))
                start=time.monotonic()
                r=detector.detect_for_video(img,t+1000)
                rows.append({'t':t,'ms':(time.monotonic()-start)*1000,
                             'joints':points(r.pose_landmarks),'world':points(r.pose_world_landmarks),'handIndex':points(r.pose_landmarks,{'left':19,'right':20})})
    finally:
        cap.release()
    if not rows:raise RuntimeError(f'No decoded frames: {file}')
    if pts is not None and len(rows)!=len(pts):
        raise RuntimeError(f'OpenCV/FFprobe frame-count mismatch ({len(rows)} != {len(pts)}): {file}')
    if file_sha256(file)!=source_hash or file_sha256(model_path)!=model_hash:
        raise RuntimeError(f'Source or model changed during inference: {file}')
    return {'format':'feizhai-video-pose-v1','name':file.name,'variant':variant,'fps':fps,'model':model,
            'model_sha256':model_hash,
            'source_sha256':source_hash,
            'width':w,'height':h,**({'display_geometry':display} if display else {}),**cadence_summary([r['t'] for r in rows],'source-pts' if pts is not None else 'explicit-cfr'),'frames':rows}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('input',type=Path,help='one local video or folder of videos (CFR or VFR)')
    p.add_argument('--output',type=Path,default=Path('video-replay-results'))
    p.add_argument('--models',nargs='+',choices=['lite','full'],default=['lite'])
    p.add_argument('--crop',action='append',default=[],help='glob matching videos to also crop to upper body, e.g. "front-*"')
    p.add_argument('--model-dir',type=Path,default=Path('public/models'))
    p.add_argument('--skip-existing',action='store_true')
    p.add_argument('--timing',choices=['pts','cfr'],default='pts',help='actual frame PTS by default; use cfr only for explicitly verified constant frame rate')
    p.add_argument('--exclude',action='append',default=[],help='exclude matching file name glob')
    p.add_argument('--display-aspect',action='store_true',help='Experimental comparison using explicit source pixel aspect ratio (not release evidence)')
    args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    if args.display_aspect and (args.crop or args.timing!='pts'):p.error('Display-aspect comparison requires exact PTS and no additional crop')
    files=[args.input] if args.input.is_file() else sorted(args.input.iterdir())
    files=[f for f in files if f.is_file() and f.suffix.lower() in {'.mp4','.mov','.webm','.avi','.mkv'} and not any(fnmatch.fnmatch(f.name,g) for g in args.exclude)]
    if not files:raise RuntimeError('No input clips')
    for f in files:
        variants=['display-aspect'] if args.display_aspect else ['original']+(['upper-crop'] if any(fnmatch.fnmatch(f.name,g) for g in args.crop) else [])
        for variant in variants:
            for model in args.models:
                dest=args.output/f'{f.stem}-{variant}-{model}.json'
                if dest.exists() and args.skip_existing:
                    # A historical average-FPS result is not a PTS replay.
                    # Do not silently reuse it when the timing method changes.
                    expected_timing='source-pts' if args.timing=='pts' else 'explicit-cfr'
                    try:
                        cached=json.loads(dest.read_text(encoding='utf-8'))
                        if (cached.get('frame_timing')==expected_timing
                                and (variant!='display-aspect' or cached.get('variant')==variant and cached.get('display_geometry')==probe_display_geometry(f))
                                and cached.get('source_sha256')==file_sha256(f)
                                and cached.get('model_sha256')==file_sha256(args.model_dir/f'pose_landmarker_{model}.task')):
                            continue
                    except (OSError,ValueError):
                        pass
                d=extract(f,model,variant,args.model_dir,args.timing)
                tmp=dest.with_suffix('.tmp')
                tmp.write_text(json.dumps(d,allow_nan=False),encoding='utf-8')
                tmp.replace(dest)
                print(f.name,variant,model,len(d['frames']),sum(r['joints'] is not None for r in d['frames']),flush=True)
if __name__=='__main__':main()
