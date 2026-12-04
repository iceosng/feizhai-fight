import { GIE } from '../../sdk/GIE';
import { MediaPipePoseAdapter } from '../../adapters/pose/MediaPipePoseAdapter';
import { BlockRecognizer } from '../../core/interaction/BlockRecognizer';
import { DodgeRecognizer } from '../../core/interaction/DodgeRecognizer';
import { HookRecognizer } from '../../core/interaction/HookRecognizer';
import { JumpRecognizer } from '../../core/interaction/JumpRecognizer';
import { KickRecognizer } from '../../core/interaction/KickRecognizer';
import { PunchRecognizer } from '../../core/interaction/PunchRecognizer';
import { SlashRecognizer } from '../../core/interaction/SlashRecognizer';
import { StabRecognizer } from '../../core/interaction/StabRecognizer';
import { UppercutRecognizer } from '../../core/interaction/UppercutRecognizer';
import { JOINT_NAMES, type JointName } from '../../core/types';
import type { Game } from './Game';

const TORSO: JointName[] = ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip'];

export async function startBodyCamera(
  video: HTMLVideoElement, canvas: HTMLCanvasElement, game: Game,
  onTracking: (ready: boolean) => void, onGuard: (held: boolean) => void
): Promise<() => void> {
  const pose = new MediaPipePoseAdapter();
  await pose.init();
  const block = new BlockRecognizer();
  const gie = GIE.create()
    .usePose(pose)
    .withRecognizer(
      new JumpRecognizer(),
      new PunchRecognizer('left'), new PunchRecognizer('right'),
      new UppercutRecognizer('left'), new UppercutRecognizer('right'),
      new HookRecognizer('left'), new HookRecognizer('right'),
      new DodgeRecognizer(), block,
      new KickRecognizer('left'), new KickRecognizer('right'),
      new SlashRecognizer('left'), new SlashRecognizer('right'),
      new StabRecognizer()
    )
    .build();

  let lastSeen = -Infinity;
  let tracked = false;
  let guarding = false;
  let reliableFrames = 0;
  function setGuard(active: boolean): void {
    if (guarding !== active) onGuard(active);
    guarding = active;
  }
  const ctx = canvas.getContext('2d')!;
  gie.onFrame(({ human, events }) => {
    const joints = human.skeleton.joints;
    if (!TORSO.every((name) => {
      const { confidence, raw } = joints[name];
      return confidence > 0.36 && raw.x > 0.015 && raw.x < 0.985 && raw.y > 0.015 && raw.y < 0.985;
    })) {
      reliableFrames = 0;
      return;
    }

    lastSeen = performance.now();
    if (!tracked) {
      reliableFrames++;
      if (reliableFrames < 3) return;
      tracked = true;
      onTracking(true);
    }
    setGuard(block.isHolding());
    for (const event of events) {
      if (event.type === 'attack') game.onPlayerAttack(event);
      if (event.name === 'dodge') game.onPlayerDodge(event);
      if (event.name === 'jump') game.onPlayerJump();
    }
    const { videoWidth: width, videoHeight: height } = video;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#a3f5dd';
    for (const name of JOINT_NAMES) {
      const p = joints[name].raw;
      ctx.beginPath();
      ctx.arc(p.x * width, p.y * height, width * 0.008, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  await gie.start(video);
  const watchdog = window.setInterval(() => {
    if (!tracked || performance.now() - lastSeen < 430) return;
    tracked = false;
    reliableFrames = 0;
    block.reset();
    setGuard(false);
    onTracking(false);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, 120);
  return () => {
    window.clearInterval(watchdog);
    setGuard(false);
    gie.dispose();
  };
}
