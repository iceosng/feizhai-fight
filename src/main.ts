// ─────────────────────────────────────────────────────────────────────────────
// GIE Demo App — the wiring layer.
//
// Camera → MediaPipePoseAdapter → GIE(runtime/motion/recognizers) → GameEvent
//        → ThreeAdapter(RobotExpressive) + on-screen skeleton/HUD.
//
// This file is the only place that touches the DOM and the webcam. It builds the
// engine with `GIE.create()...build()` and lets the SDK run the real-time loop.
// ─────────────────────────────────────────────────────────────────────────────

import './styles.css';
import { GIE } from './sdk/GIE';
import type { FrameInfo } from './sdk/GIE';
import { MediaPipePoseAdapter } from './adapters/pose/MediaPipePoseAdapter';
import { ThreeAdapter } from './adapters/engine/ThreeAdapter';
import { JumpRecognizer } from './core/interaction/JumpRecognizer';
import { PunchRecognizer } from './core/interaction/PunchRecognizer';
import { LocomotionRecognizer } from './core/interaction/LocomotionRecognizer';
import { WaveRecognizer } from './core/interaction/WaveRecognizer';
import { SquatRecognizer } from './core/interaction/SquatRecognizer';
import { UppercutRecognizer } from './core/interaction/UppercutRecognizer';
import { HookRecognizer } from './core/interaction/HookRecognizer';
import { DodgeRecognizer } from './core/interaction/DodgeRecognizer';
import { BlockRecognizer } from './core/interaction/BlockRecognizer';
import { TurnRecognizer } from './core/interaction/TurnRecognizer';
import { SlashRecognizer } from './core/interaction/SlashRecognizer';
import { StabRecognizer } from './core/interaction/StabRecognizer';
import { KickRecognizer } from './core/interaction/KickRecognizer';
import type { JointName } from './core/types';
import { remap01 } from './core/math';

// ── DOM ──────────────────────────────────────────────────────────────────────
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $('webcam') as HTMLVideoElement;
const threeCanvas = $('three-canvas') as HTMLCanvasElement;
const overlay = $('overlay-canvas') as HTMLCanvasElement;
const startBtn = $('start-btn') as HTMLButtonElement;
const stopBtn = $('stop-btn') as HTMLButtonElement;
const camStatus = $('cam-status');
const hudState = $('hud-state');
const hudEvents = $('hud-events');
const banner = $('banner');
const octx = overlay.getContext('2d')!;

const meters = {
  speed: $('m-speed'),
  lhand: $('m-lhand'),
  rhand: $('m-rhand'),
  legs: $('m-legs'),
  com: $('m-com')
};

// Skeleton connections for the overlay.
const BONES: [JointName, JointName][] = [
  ['left_shoulder', 'right_shoulder'],
  ['left_shoulder', 'left_elbow'], ['left_elbow', 'left_wrist'],
  ['right_shoulder', 'right_elbow'], ['right_elbow', 'right_wrist'],
  ['left_shoulder', 'left_hip'], ['right_shoulder', 'right_hip'],
  ['left_hip', 'right_hip'],
  ['left_hip', 'left_knee'], ['left_knee', 'left_ankle'],
  ['right_hip', 'right_knee'], ['right_knee', 'right_ankle'],
  ['left_ankle', 'left_foot'], ['right_ankle', 'right_foot']
];

let three: ThreeAdapter | null = null;
let gie: GIE | null = null;
let stream: MediaStream | null = null;
let started = false;

// ── Boot ───────────────────────────────────────────────────────────────────
startBtn.addEventListener('click', () => {
  if (started) return;
  started = true;
  startBtn.disabled = true;
  startBtn.textContent = '正在启动…';
  boot().catch((err) => {
    console.error(err);
    camStatus.textContent = '启动失败：' + (err?.message ?? err);
    startBtn.disabled = false;
    stopBtn.disabled = true;
    startBtn.textContent = '▶ 重试';
    started = false;
  });
});

async function boot(): Promise<void> {
  // 1) 3D scene first — so the character is visible while models load.
  three = new ThreeAdapter(threeCanvas, {
    onBaseState: (s) => setHudState(s),
    onEmote: (_name, label) => flashBanner(label)
  });
  await three.init();
  three.start();

  // 2) Webcam — request higher resolution for clear user preview.
  camStatus.textContent = '请求摄像头权限…';
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false
  });
  video.srcObject = stream;
  await video.play();
  sizeOverlay();
  camStatus.textContent = '加载姿态模型…';

  // 3) Pose provider.
  const pose = new MediaPipePoseAdapter({ modelPath: `${import.meta.env.BASE_URL}models/pose_landmarker_lite.task` });
  await pose.init();

  // 4) Assemble the engine (Bible Part 9 chain).
  gie = GIE.create()
    .usePose(pose)
    .withRecognizer(
      // Locomotion + basic actions
      new LocomotionRecognizer(),
      new JumpRecognizer(),
      new SquatRecognizer(),
      new WaveRecognizer(),
      // Boxing — jabs/crosses, uppercuts, hooks, defence, footwork
      new PunchRecognizer('left'),
      new PunchRecognizer('right'),
      new UppercutRecognizer('left'),
      new UppercutRecognizer('right'),
      new HookRecognizer('left'),
      new HookRecognizer('right'),
      new BlockRecognizer(),
      new DodgeRecognizer(),
      new TurnRecognizer(),
      // Action-game weapon moves — sword slash, thrust, kicks
      new SlashRecognizer('left'),
      new SlashRecognizer('right'),
      new StabRecognizer(),
      new KickRecognizer('left'),
      new KickRecognizer('right')
    )
    .to(three)
    .build();

  gie.onFrame(onFrame);
  gie.on('*', (e) => {
    if (e.type === 'locomotion') return; // base-state changes shown via HUD badge
    if (e.name === 'turn_neutral') return; // internal reset, not a user-facing action
    pushEvent(e.name, e.confidence);
  });

  await gie.start(video);
  camStatus.textContent = '运行中 · 站到画面中，试试跳跃 / 出拳 / 跑步';
  startBtn.textContent = '● 运行中';
  startBtn.disabled = true;
  stopBtn.disabled = false;
}

// ── Stop ─────────────────────────────────────────────────────────────────
function stopCamera(): void {
  // Stop the GIE engine loop
  if (gie) { gie.stop(); gie = null; }

  // Stop the 3D render loop
  if (three) { three.stop(); three = null; }

  // Stop all camera tracks
  if (stream) {
    for (const track of stream.getTracks()) track.stop();
    stream = null;
  }
  video.srcObject = null;

  // Reset UI
  started = false;
  startBtn.disabled = false;
  startBtn.textContent = '▶ 启动摄像头';
  stopBtn.disabled = true;
  camStatus.textContent = '摄像头已停止';
  hudState.textContent = 'IDLE';
  banner.classList.remove('show');
  hudEvents.innerHTML = '';
  octx.clearRect(0, 0, overlay.width, overlay.height);
  for (const key of Object.keys(meters) as (keyof typeof meters)[]) {
    meters[key].style.width = '0%';
  }
}

stopBtn.addEventListener('click', stopCamera);

// ── Per-frame UI ─────────────────────────────────────────────────────────────
function onFrame({ human, motion }: FrameInfo): void {
  drawSkeleton(human.skeleton.joints, human.metadata.confidence);
  meters.speed.style.width = pct(remap01(motion.speed, 0, 4));
  meters.lhand.style.width = pct(remap01(motion.handSpeed.left, 0, 6));
  meters.rhand.style.width = pct(remap01(motion.handSpeed.right, 0, 6));
  meters.legs.style.width = pct(remap01(motion.legActivity, 0, 4));
  meters.com.style.width = pct(remap01(motion.comHeightDelta, -0.4, 0.4));
}

function drawSkeleton(joints: FrameInfo['human']['skeleton']['joints'], conf: number): void {
  sizeOverlay();
  const w = overlay.width;
  const h = overlay.height;
  octx.clearRect(0, 0, w, h);

  octx.lineWidth = Math.max(2, w * 0.006);
  octx.strokeStyle = conf > 0.5 ? 'rgba(94,230,168,0.9)' : 'rgba(255,209,102,0.85)';
  octx.lineCap = 'round';
  for (const [a, b] of BONES) {
    const ja = joints[a];
    const jb = joints[b];
    if (ja.confidence < 0.3 || jb.confidence < 0.3) continue;
    octx.beginPath();
    octx.moveTo(ja.raw.x * w, ja.raw.y * h);
    octx.lineTo(jb.raw.x * w, jb.raw.y * h);
    octx.stroke();
  }

  for (const name of Object.keys(joints) as JointName[]) {
    const j = joints[name];
    if (j.confidence < 0.3) continue;
    octx.beginPath();
    octx.fillStyle = 'rgba(76,194,255,0.95)';
    octx.arc(j.raw.x * w, j.raw.y * h, Math.max(3, w * 0.008), 0, Math.PI * 2);
    octx.fill();
  }
}

// ── HUD helpers ──────────────────────────────────────────────────────────────
function setHudState(state: string): void {
  hudState.textContent = state.toUpperCase();
}

let bannerTimer = 0;
function flashBanner(text: string): void {
  banner.textContent = text;
  banner.classList.add('show');
  window.clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => banner.classList.remove('show'), 700);
}

function pushEvent(name: string, confidence: number): void {
  const el = document.createElement('div');
  el.className = 'evt';
  el.textContent = `${name}  ·  ${(confidence * 100) | 0}%`;
  hudEvents.prepend(el);
  while (hudEvents.childElementCount > 5) hudEvents.lastElementChild?.remove();
  window.setTimeout(() => el.remove(), 1600);
}

// ── utils ────────────────────────────────────────────────────────────────────
function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

function sizeOverlay(): void {
  const rect = overlay.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio, 2);
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (overlay.width !== w || overlay.height !== h) {
    overlay.width = w;
    overlay.height = h;
  }
}

window.addEventListener('resize', sizeOverlay);
