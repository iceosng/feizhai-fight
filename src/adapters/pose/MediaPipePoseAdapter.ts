// ─────────────────────────────────────────────────────────────────────────────
// MediaPipe Pose Adapter (Bible Part 8)
//
// The ONLY file in the codebase allowed to import @mediapipe/*. It turns
// MediaPipe's 33 BlazePose landmarks into a GIE PoseSample (canonical joints).
// Everything above the adapter is pose-provider agnostic.
// ─────────────────────────────────────────────────────────────────────────────

import { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { JointName, Vec3 } from '../../core/types';
import { JOINT_NAMES } from '../../core/types';
import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { resolveVisionFiles } from './visionFiles';
import {poseMarginHeight,remapPoseMargin} from './PoseInputMargin';
import {PrimaryPoseSelector} from './PrimaryPoseSelector';
import {poseInputCrop,remapPoseCrop,type PoseInputCropMode} from './PoseInputCrop';

// GIE joint name → MediaPipe BlazePose landmark index.
const LM: Record<JointName, number> = {
  nose: 0,
  left_eye: 2, right_eye: 5,
  left_ear: 7, right_ear: 8,
  left_shoulder: 11, right_shoulder: 12,
  left_elbow: 13, right_elbow: 14,
  left_wrist: 15, right_wrist: 16,
  left_hip: 23, right_hip: 24,
  left_knee: 25, right_knee: 26,
  left_ankle: 27, right_ankle: 28,
  left_heel: 29, right_heel: 30,
  left_foot: 31, right_foot: 32
};

export interface MediaPipeAdapterOptions {
  /** Path to the pose_landmarker .task model (served from /public/models by default). */
  modelPath?: string;
  /** Optional base URL for a custom MediaPipe vision WASM runtime. */
  wasmBase?: string;
  /** 'lite' | 'full' | 'heavy' delegate quality vs speed hint (uses GPU when available). */
  delegate?: 'GPU' | 'CPU';
  /** Optional foreground candidate lock; one camera, at most two poses. */
  primaryTarget?:boolean;
  inputCrop?:PoseInputCropMode;
  /** Resolved absolute asset paths for an isolated worker. */
  fileset?: Awaited<ReturnType<typeof resolveVisionFiles>>;
}

const DEFAULTS = {
  modelPath: `${import.meta.env.BASE_URL}models/pose_landmarker_lite.task`,
  delegate: 'GPU'
} as const;

export class MediaPipePoseAdapter {
  readonly source = 'mediapipe';
  private landmarker: PoseLandmarker | null = null;
  private frame = 0;
  private selector=new PrimaryPoseSelector();
  resetSelection(){this.selector.reset();}
  private marginCanvas?:HTMLCanvasElement|OffscreenCanvas;
  private cropCanvas?:HTMLCanvasElement|OffscreenCanvas;
  private opts: MediaPipeAdapterOptions & { modelPath: string; delegate: 'GPU' | 'CPU' };

  constructor(options: MediaPipeAdapterOptions = {}) {
    this.opts = { ...DEFAULTS, ...options };
  }

  async init(): Promise<void> {
    const fileset = this.opts.fileset ?? await resolveVisionFiles(this.opts.wasmBase);
    this.landmarker = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: this.opts.modelPath, delegate: this.opts.delegate },
      runningMode: 'VIDEO',
      numPoses: this.opts.primaryTarget?2:1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5
    });
  }

  /** Run detection on the current video frame. Returns null when no person is found. */
  detect(video: HTMLVideoElement, timestampMs: number, padded=false): PoseSample | null {
    return this.detectFrame(video,timestampMs,video.videoWidth,video.videoHeight,padded);
  }

  /** Same canonical model output on the main thread or an isolated worker. */
  detectFrame(source:HTMLVideoElement|VideoFrame|ImageBitmap,timestampMs:number,w:number,h:number,padded=false):PoseSample|null {
    if (!this.landmarker) throw new Error('MediaPipePoseAdapter.init() must be awaited first');
    let input:TexImageSource=source, scaleY=1;
    // Two-candidate association and portrait padding remain separate
    // experiments. Never combine transformations or reinterpret landmarks.
    const crop=!padded&&!this.opts.primaryTarget?poseInputCrop(this.opts.inputCrop,w,h):undefined;
    if(crop){
      const canvas=this.cropCanvas??=typeof document==='undefined'?new OffscreenCanvas(crop.width,h):document.createElement('canvas');
      if(canvas.width!==crop.width||canvas.height!==h){canvas.width=crop.width;canvas.height=h;}
      const ctx=canvas.getContext('2d') as CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D|null;
      if(ctx){ctx.drawImage(source,crop.x,0,crop.width,h,0,0,crop.width,h);input=canvas;}
      else throw new Error('Experimental pose crop canvas unavailable');
    }
    if(padded&&w>0&&h>0){
      const canvas=this.marginCanvas??=typeof document==='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');
      const extended=poseMarginHeight(h);
      if(canvas.width!==w||canvas.height!==extended){canvas.width=w;canvas.height=extended;}
      const ctx=canvas.getContext('2d') as CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D|null;
      if(ctx){
        ctx.fillStyle='#777';ctx.fillRect(0,h,w,extended-h);
        ctx.drawImage(source,0,0,w,h);
        input=canvas;scaleY=extended/h;
      }
    }
    const result = this.landmarker.detectForVideo(input, timestampMs);
    const chosen=this.opts.primaryTarget?this.selector.select(result.landmarks??[],timestampMs,w/Math.max(1,h),scaleY):0;
    if(chosen===null)return null;
    const pose = result.landmarks?.[chosen];
    if (!pose || pose.length < 33) return null;

    const map=(raw:Vec3,confidence:number)=>crop?remapPoseCrop(raw,confidence,crop):remapPoseMargin(raw,confidence,scaleY);
    const joints = {} as PoseSample['joints'];
    for (const name of JOINT_NAMES) {
      const lm = pose[LM[name]];
      const raw: Vec3 = { x: lm.x, y: lm.y, z: lm.z ?? 0 };
      const confidence = Number.isFinite(lm.visibility) ? Math.max(0, Math.min(1, lm.visibility)) : 0;
      joints[name] = map(raw,confidence);
    }

    const metric = result.worldLandmarks?.[chosen];
    let worldJoints: PoseSample['worldJoints'];
    if (metric?.length >= 33) {
      worldJoints = {} as NonNullable<PoseSample['worldJoints']>;
      for (const name of JOINT_NAMES) {
        const lm = metric[LM[name]];
        worldJoints[name] = { raw: { x: lm.x, y: lm.y, z: lm.z },
          confidence: crop&&joints[name].confidence===0?0:scaleY!==1&&(joints[name].raw.y<0||joints[name].raw.y>1)?0:Number.isFinite(lm.visibility) ? Math.max(0, Math.min(1, lm.visibility)) : 0 };
      }
    }
    const indexPoint=(i:number)=>{const lm=pose[i];return map({x:lm.x,y:lm.y,z:lm.z??0},Number.isFinite(lm.visibility)?Math.max(0,Math.min(1,lm.visibility)):0);};
    const handIndex={left:indexPoint(19),right:indexPoint(20)};
    return { source: this.source, timestamp: timestampMs, frame: this.frame++, joints, worldJoints, handIndex, metricExpected: true, imageAspect: w / Math.max(1,h) };
  }

  dispose(): void {
    this.landmarker?.close();
    this.landmarker = null;
    this.marginCanvas=undefined;this.cropCanvas=undefined;this.selector.reset();
  }
}
