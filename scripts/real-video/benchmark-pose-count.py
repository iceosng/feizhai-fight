"""Offline same-camera single-vs-two-person Pose Landmarker cost probe.

Use authorized local CFR videos, no network, no images/landmarks exported.
This samples detection count and CPU wall time, NOT Windows/WASM latency or
identity correctness. Run on an otherwise idle test machine for comparison.
"""
import argparse
import json
import math
import statistics
import time
from pathlib import Path

import cv2
import mediapipe as mp
from mediapipe.tasks.python import vision
from mediapipe.tasks.python.core.base_options import BaseOptions

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('videos',nargs='+',type=Path)
    parser.add_argument('--frames',type=int,default=120)
    parser.add_argument('--model',type=Path,default=Path('public/models/pose_landmarker_lite.task'))
    args=parser.parse_args()
    if not 10<=args.frames<=180:
        parser.error('--frames must be 10–180 (bounded in-memory RGB samples)')
    for file in args.videos:
        cap=cv2.VideoCapture(str(file))
        fps=cap.get(cv2.CAP_PROP_FPS)
        frames=[]
        try:
            if not cap.isOpened() or not math.isfinite(fps) or not 1<=fps<=240:
                raise ValueError(f'invalid CFR video: {file}')
            while len(frames)<args.frames:
                ok,bgr=cap.read()
                if not ok:
                    break
                # Probe the supplied resolution, but cap memory/CPU for unusually
                # large archival media. Decode not included in inference latency.
                h,w=bgr.shape[:2]
                if max(h,w)>1280:
                    scale=1280/max(h,w)
                    bgr=cv2.resize(bgr,(round(w*scale),round(h*scale)),interpolation=cv2.INTER_AREA)
                frames.append(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(bgr,cv2.COLOR_BGR2RGB)))
        finally:
            cap.release()
        if len(frames)<10:
            raise ValueError(f'not enough frames: {file}')
        for count in (1,2):
            opts=vision.PoseLandmarkerOptions(
                base_options=BaseOptions(model_asset_path=str(args.model),delegate=BaseOptions.Delegate.CPU),
                running_mode=vision.RunningMode.VIDEO,num_poses=count,min_pose_detection_confidence=.5,
                min_pose_presence_confidence=.5,min_tracking_confidence=.5)
            nums=[];latency=[]
            with vision.PoseLandmarker.create_from_options(opts) as detector:
                for index,image in enumerate(frames):
                    start=time.perf_counter()
                    result=detector.detect_for_video(image,1000+round(index*1000/fps))
                    latency.append((time.perf_counter()-start)*1000)
                    nums.append(len(result.pose_landmarks))
            warm=sorted(latency[5:])
            print(json.dumps(dict(clip=file.name,maxPoses=count,frames=len(nums),
                zero=nums.count(0),one=nums.count(1),two=nums.count(2),
                median_ms=round(statistics.median(warm),1),
                p95_ms=round(warm[math.ceil(.95*len(warm))-1],1))),flush=True)
if __name__=='__main__':
    main()
