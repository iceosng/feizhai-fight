import { HandLandmarker } from '@mediapipe/tasks-vision';
import { resolveVisionFiles } from '../../adapters/pose/visionFiles';
import type { FighterInput } from './TouchInput';
import { DualHandControls } from './DualHandControls';
import type { HandSample } from './HandControls';
import { HAND_BONES, sampleHand } from './HandLandmarks';
import { HandIdentity, type HandCandidate } from './HandIdentity';
import { runPoseFramePump, type CaptureControl } from './PoseFramePump';

export async function startHandCamera(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  input: FighterInput,
  onTracking: (tracked: boolean) => void,
  onPrepare: (progress: number) => void,
  onError: (err: unknown) => void,
  onHands: (hands: Partial<Record<'left' | 'right', HandSample>>) => void,
  isActive:()=>boolean=()=>true
): Promise<CaptureControl> {
  const files = await resolveVisionFiles();
  const options = {
    runningMode: 'VIDEO' as const,
    numHands: 2,
    baseOptions: { modelAssetPath: `${import.meta.env.BASE_URL}models/hand_landmarker.task` }
  };
  const landmarker = await HandLandmarker.createFromOptions(files, {
    ...options,
    baseOptions: { ...options.baseOptions, delegate: 'GPU' }
  }).catch(() => HandLandmarker.createFromOptions(files, options));

  const ctx = canvas.getContext('2d')!;
  let identity = new HandIdentity();
  const controls = new DualHandControls(input, onTracking, onPrepare);
  let stopPump:CaptureControl=Object.assign(()=>{},{check:()=>{}});
  stopPump=runPoseFramePump(video,(now,fresh,interrupted)=>{
    if(!isActive())return;
    if(fresh){
      try{processFrame(now);}
      catch(error){stopPump();onError(error);}
    } else {
      if(interrupted){controls.reset();identity=new HandIdentity();}
      else controls.update({},now);
      onHands({});
      ctx.clearRect(0,0,canvas.width,canvas.height);
    }
  },undefined,145,16);

  function processFrame(now: number): void {
    const capture = landmarker.detectForVideo(video, now);
    const { videoWidth: width, videoHeight: height } = video;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.clearRect(0, 0, width, height);
    const samples: Partial<Record<'left' | 'right', HandSample>> = {};
    const candidates = capture.landmarks.flatMap((hand, index) => {
      const sample = width > 0 ? sampleHand(hand, capture.worldLandmarks?.[index], height / width) : null;
      if (!sample) return [];
      const category = capture.handedness?.[index]?.[0];
      const label = category?.categoryName === 'Left' ? 'left' : category?.categoryName === 'Right' ? 'right' : undefined;
      return [{ hand, sample, label, certainty: category?.score } satisfies HandCandidate & { hand: typeof hand }];
    });
    const assigned = identity.assign(candidates, now);
    for (const side of ['left', 'right'] as const) {
      const match = assigned[side];
      if (!match) continue;
      const { hand, sample } = match;
      samples[side] = sample;
      ctx.strokeStyle = ctx.fillStyle = sample.pose === 'uncertain' ? '#c9bdaa'
        : side === 'left' ? '#a3f5dd' : '#b2c8ff';
      ctx.lineWidth = Math.max(1, width * 0.0036);
      ctx.beginPath();
      for (const [a, b] of HAND_BONES) {
        ctx.moveTo(hand[a].x * width, hand[a].y * height);
        ctx.lineTo(hand[b].x * width, hand[b].y * height);
      }
      ctx.stroke();
      for (const [i, point] of hand.entries()) {
        ctx.beginPath();
        const pinching = sample.pose === 'pinch' && (i === 4 || i === 8);
        if (pinching) {
          ctx.save();
          ctx.fillStyle = '#ff9259';
        }
        ctx.arc(point.x * width, point.y * height, width * (pinching ? 0.009 : 0.005), 0, 2 * Math.PI);
        ctx.fill();
        if (pinching) ctx.restore();
      }
    }
    controls.update(samples, now);
    onHands(samples);
  }

  return Object.assign(() => {
    stopPump();
    controls.reset();
    landmarker.close();
  },{check:stopPump.check});
}
