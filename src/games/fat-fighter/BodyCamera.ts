import { MediaPipePoseAdapter } from '../../adapters/pose/MediaPipePoseAdapter';
import { type GameEvent, type JointName } from '../../core/types';
import { BodyRecognition, type BodyFrame } from './BodyRecognition';
import { BodyFootwork } from './BodyFootwork';
import type { Game } from './Game';

const BODY_BONES = [
  ['left_shoulder','right_shoulder'], ['left_hip','right_hip'],
  ['left_shoulder','left_elbow'], ['left_elbow','left_wrist'],
  ['right_shoulder','right_elbow'], ['right_elbow','right_wrist'],
  ['left_shoulder','left_hip'], ['right_shoulder','right_hip'],
  ['left_hip','left_knee'], ['left_knee','left_ankle'], ['left_ankle','left_heel'], ['left_ankle','left_foot'],
  ['right_hip','right_knee'], ['right_knee','right_ankle'], ['right_ankle','right_heel'], ['right_ankle','right_foot']
] as const satisfies readonly (readonly [JointName, JointName])[];
const BODY_POINTS = [...new Set<JointName>(['nose', ...BODY_BONES.flat()])];

export async function startBodyCamera(
  video: HTMLVideoElement, canvas: HTMLCanvasElement, game: Game,
  onTracking: (ready: boolean) => void, onGuard: (held: boolean) => void, onPractice?: (event: GameEvent) => boolean,
  onLegs?: (status: BodyFrame['legs']) => void
): Promise<() => void> {
  let pose = new MediaPipePoseAdapter();
  try {
    await pose.init();
  } catch {
    pose.dispose();
    pose = new MediaPipePoseAdapter({ delegate: 'CPU' });
    await pose.init();
  }
  const recognition = new BodyRecognition();
  const footwork = new BodyFootwork();
  const ctx = canvas.getContext('2d')!;
  let videoTime = -1;
  let lastFrame = -Infinity;
  let tracked = false;
  let guarding = false;
  let legStatus: BodyFrame['legs'] | undefined;
  let raf = 0;

  function setGuard(active: boolean): void {
    if (guarding !== active) onGuard(active);
    guarding = active;
  }

  function frame(now: number): void {
    const fresh = video.readyState >= 2 && videoTime !== video.currentTime;
    if (fresh || now - lastFrame >= 180) {
      if (fresh) {
        videoTime = video.currentTime;
        lastFrame = now;
      }
      let sample: ReturnType<MediaPipePoseAdapter['detect']> = null;
      if (fresh) {
        try {
          sample = pose.detect(video, now);
        } catch (error) {
          // A live context can fail after initialization (for example GPU loss).
          // Invalid observations release guard and temporarily pause the round.
          console.warn('Body camera frame unavailable', error);
        }
      }
      const output = recognition.update(sample, now);
      if (output.ready !== tracked) {
        tracked = output.ready;
        onTracking(tracked);
      }
      setGuard(output.guard);
      game.setCameraWalk(footwork.update(output.visible ? sample : null, now, output.ready && output.legs === 'ready',
        output.guard, output.events));
      if (legStatus !== output.legs) { legStatus = output.legs; onLegs?.(legStatus); }
      const { videoWidth: width, videoHeight: height } = video;
      game.observeBody(output.visible ? sample : null, width / Math.max(1,height), output.legs === 'ready');
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.clearRect(0, 0, width, height);
      if (sample && output.visible) {
        const usable = (name: JointName) => {
          const {raw, confidence} = sample.joints[name];
          return confidence >= 0.42 && Number.isFinite(raw.x) && Number.isFinite(raw.y);
        };
        ctx.lineWidth = Math.max(2, width * 0.006);
        ctx.lineCap = 'round';
        const legPoint = (name: string) => /_(knee|ankle|heel|foot)$/.test(name);
        for (const [a, b] of BODY_BONES) {
          if (!usable(a) || !usable(b)) continue;
          const start = sample.joints[a].raw;
          const end = sample.joints[b].raw;
          ctx.strokeStyle = legPoint(b) && legStatus === 'ready' ? '#72e7c3' : '#ffbc8d';
          ctx.beginPath();
          ctx.moveTo(start.x * width, start.y * height);
          ctx.lineTo(end.x * width, end.y * height);
          ctx.stroke();
        }
        for (const name of BODY_POINTS) {
          if (!usable(name)) continue;
          ctx.fillStyle = legPoint(name) && legStatus === 'ready' ? '#72e7c3' : '#ffbc8d';
          const {x, y} = sample.joints[name].raw;
          ctx.beginPath();
          ctx.arc(x * width, y * height, width * 0.006, 0, 2 * Math.PI);
          ctx.fill();
        }
      }
      for (const event of output.events) {
        if (onPractice?.(event)) continue;
        if (event.type === 'attack') game.onPlayerAttack({ ...event, payload: { ...event.payload, input: 'body' } });
        if (event.name === 'dodge') game.onPlayerDodge(event);
        if (event.name === 'jump') game.onPlayerJump(event.timestamp);
      }
    }
    raf = requestAnimationFrame(frame);
  }

  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    setGuard(false);
    game.setCameraWalk(0);
    game.clearBodyCamera();
    pose.dispose();
  };
}
