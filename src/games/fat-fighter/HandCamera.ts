import { HandLandmarker } from '@mediapipe/tasks-vision';
import { resolveVisionFiles } from '../../adapters/pose/visionFiles';
import type { FighterInput } from './TouchInput';
import { DualHandControls } from './DualHandControls';
import type { HandSample } from './HandControls';
import { sampleHand } from './HandLandmarks';

export async function startHandCamera(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  input: FighterInput,
  onTracking: (tracked: boolean) => void,
  onPrepare: (progress: number) => void,
  onError: (err: unknown) => void,
  onHands: (hands: Partial<Record<'left' | 'right', HandSample>>) => void
): Promise<() => void> {
  const files = await resolveVisionFiles();
  const options = {
    runningMode: 'VIDEO' as const,
    numHands: 2,
    baseOptions: { modelAssetPath: '/models/hand_landmarker.task' }
  };
  const landmarker = await HandLandmarker.createFromOptions(files, {
    ...options,
    baseOptions: { ...options.baseOptions, delegate: 'GPU' }
  }).catch(() => HandLandmarker.createFromOptions(files, options));

  const ctx = canvas.getContext('2d')!;
  let raf = 0;
  let videoTime = -1;
  let lastFrame = -Infinity;
  const controls = new DualHandControls(input, onTracking, onPrepare);

  function frame(now: number): void {
    if (video.readyState >= 2 && videoTime !== video.currentTime) {
      videoTime = video.currentTime;
      lastFrame = now;
      try {
        processFrame(now);
      } catch (err) {
        onError(err);
        return;
      }
    } else if (now - lastFrame > 330) {
      controls.update({}, now);
      onHands({});
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    raf = requestAnimationFrame(frame);
  }

  function processFrame(now: number): void {
    const capture = landmarker.detectForVideo(video, now);
    const { videoWidth: width, videoHeight: height } = video;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.clearRect(0, 0, width, height);
    const samples: Partial<Record<'left' | 'right', HandSample>> = {};
    for (const [index, hand] of capture.landmarks.entries()) {
      const sample = width > 0 ? sampleHand(hand, capture.worldLandmarks?.[index], height / width) : null;
      if (!sample) continue;
      const label = capture.handedness?.[index]?.[0]?.categoryName;
      const side = label === 'Left' ? 'left' : label === 'Right' ? 'right' : sample.x < 0.5 ? 'left' : 'right';
      if (samples[side]) continue;
      samples[side] = sample;

      ctx.fillStyle = sample.pinch < 0.38 ? '#ff9259' : side === 'left' ? '#a3f5dd' : '#b2c8ff';
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = Math.max(1, width * 0.004);
      ctx.beginPath();
      ctx.moveTo(hand[4].x * width, hand[4].y * height);
      ctx.lineTo(hand[8].x * width, hand[8].y * height);
      ctx.stroke();
      for (const point of [hand[4], hand[8]]) {
        ctx.beginPath();
        ctx.arc(point.x * width, point.y * height, width * 0.013, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    controls.update(samples, now);
    onHands(samples);
  }

  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    controls.reset();
    landmarker.close();
  };
}
