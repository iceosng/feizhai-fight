"""Offline comparison of the portrait upper-only recovery policy.
Use an authorized local CFR video directory. One actual Lite model call per
frame; no raw images retained and no fabricated motion. The canvas margin
has the same neutral color and dimensions as the browser adapter."""
import argparse
import hashlib
import json
import math
import time
from pathlib import Path
import cv2
import mediapipe as mp
from mediapipe.tasks.python import vision
from mediapipe.tasks.python.core.base_options import BaseOptions
from extract import points

def run(path, model):
    capture=cv2.VideoCapture(str(path))
    fps=capture.get(cv2.CAP_PROP_FPS)
    if not capture.isOpened() or not math.isfinite(fps) or not 0<fps<=240:
        raise ValueError(path)
    opts=vision.PoseLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(model)),
        running_mode=vision.RunningMode.VIDEO,num_poses=1,min_pose_detection_confidence=.5,
        min_pose_presence_confidence=.5,min_tracking_confidence=.5)
    frames=[];padded=False;missing=None;last_switch=-math.inf;changes=[];w=h=0
    try:
        with vision.PoseLandmarker.create_from_options(opts) as detector:
            while True:
                ok,raw=capture.read()
                if not ok:break
                h,w=raw.shape[:2];t=round(len(frames)*1000/fps);ratio=1
                if padded:
                    target=math.ceil(h*1.65/2)*2
                    raw=cv2.copyMakeBorder(raw,0,target-h,0,0,cv2.BORDER_CONSTANT,value=(119,119,119));ratio=target/h
                img=mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(raw,cv2.COLOR_BGR2RGB))
                start=time.monotonic();res=detector.detect_for_video(img,t+1000)
                ms=(time.monotonic()-start)*1000
                joints=points(res.pose_landmarks);world=points(res.pose_world_landmarks)
                hands=points(res.pose_landmarks,{'left':19,'right':20})
                interrupted=False
                if joints is not None:
                    missing=None
                    if ratio!=1:
                        for k,v in joints.items():
                            v['raw']['y']*=ratio
                            if not 0<=v['raw']['y']<=1:
                                v['confidence']=0
                                if world:world[k]['confidence']=0
                        for v in hands.values():
                            v['raw']['y']*=ratio
                            if not 0<=v['raw']['y']<=1:v['confidence']=0
                else:
                    missing=t if missing is None else missing
                    if (padded and t-missing>=1000) or (not padded and 0<w/h<=1.15 and t-missing>=200 and t-last_switch>=2000):
                        padded=not padded;missing=t;last_switch=t;interrupted=True;changes.append(t)
                frames.append({'t':t,'ms':ms,'joints':joints,'world':world,'handIndex':hands,'interrupted':interrupted})
    finally:capture.release()
    return {'format':'feizhai-video-pose-v1','name':path.name,'variant':'portrait-recovery','fps':fps,'width':w,'height':h,
        'model':'lite','model_sha256':hashlib.sha256(model.read_bytes()).hexdigest(),'frames':frames,'switches':changes}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('input',type=Path);p.add_argument('--output',type=Path,required=True)
    p.add_argument('--model',type=Path,default=Path('public/models/pose_landmarker_lite.task'))
    args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    for f in sorted(args.input.glob('*-upper.mp4')):
        d=run(f,args.model)
        (args.output/(f.stem+'-recovery-lite.json')).write_text(json.dumps(d,allow_nan=False))
        print(f.name,len(d['frames']),sum(bool(r['joints']) for r in d['frames']),d['switches'],flush=True)
