import './styles.css';

import type { GameEvent } from '../../core/types';
import { Arena } from './Arena';
import { Game, type PracticeMove } from './Game';
import { HUD } from './HUD';
import { bindTouchInput, type FighterInput } from './TouchInput';
import { PUNCH_MOVES } from './attackMoves';
import { drawGesture, gestureDemo } from './practiceHands';
import type { HandSample } from './HandControls';

type Mode = 'touch' | 'hand' | 'body';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const root = element('game');
const intro = element('intro-screen');
const startError = element('start-error');
const startButtons = [...intro.querySelectorAll<HTMLButtonElement>('button[data-mode]')];
const video = element<HTMLVideoElement>('webcam');
const overlay = element<HTMLCanvasElement>('skeleton-canvas');
const cameraStatus = element('camera-status');
const cameraHands = element('camera-hands');
const cameraPanel = element('camera-panel');
const cameraPreview = element('cam-mini');
const trackingWait = element('tracking-wait');
const pinchMeter = element('pinch-meter');
const touchPad = element('touch-pad');
const actionPanel = element('action-panel');
const notice = element('input-notice');
const restart = element<HTMLButtonElement>('restart-btn');
const practicePanel = element('hand-practice');
const practicePrompt = element('practice-prompt');
const practiceHint = element('practice-hint');
const practiceResult = element('practice-result');
const practiceReplay = element<HTMLButtonElement>('practice-replay');
const handDemo = element('gesture-demo');
const handDemoCaption = element('gesture-demo-caption');
const handDemoCanvas = element<HTMLCanvasElement>('gesture-demo-canvas').getContext('2d')!;
const exercises = [
  ['jab-left', '左刺拳', '左手轻捏后松开'], ['jab-right', '右直拳', '右手轻捏后松开'],
  ['guard', '格挡', '双手同时捏住'], ['left', '向左闪避', '张手向左划'], ['right', '向右闪避', '张手向右划'],
  ['uppercut', '上勾拳', '张手向上划'], ['belly', '打肚皮', '张手向下划'],
  ['hook-left', '左摆拳', '左手捏住并横划'], ['hook-right', '右摆拳', '右手捏住并横划'],
  ['clap', '合掌震波', '两手张开，快速靠拢，留一条缝'],
  ['spread', '弹簧弹飞', '两手靠近停一下，再同时向外拉开'],
  ['circle', '旋风拳', '一手捏住不动，另一手张开画一整圈'],
  ['walk-left', '往左走', '一手捏住，另一手张开往左移并稳住'],
  ['walk-right', '往右走', '一手捏住，另一手张开往右移并稳住']
] as const satisfies readonly [PracticeMove, string, string][];
let practice = false;
let showingDemo = false;
let practiceStep = 0;
let practiceMisses = 0;
let promptAt = 0;
let practiceWalk: { action: 'walk-left' | 'walk-right'; started: number; elapsed: number } | null = null;
const practiceTimes: number[] = [];

const arena = new Arena(element<HTMLCanvasElement>('arena-canvas'), element<HTMLCanvasElement>('fight-effects'));
const game = new Game(arena, new HUD());
let mode: Mode = 'touch';
let stream: MediaStream | undefined;
let closeCameraInput: (() => void) | undefined;
let nextPunchAt = -Infinity;
let lastDodge = -Infinity;
let punchFromLeft = true;
let rendering = false;
let noticeTimer = 0;
let inputReady = true;

function isFighting(): boolean {
  return inputReady && root.dataset.phase === 'fight';
}

const makeEvent = (type: GameEvent['type'], name: string, payload = {}, timestamp = performance.now()): GameEvent => ({
  type, name, payload, humanId: 'player', confidence: 1, timestamp
});

function showPracticePrompt(): void {
  const exercise = exercises[practiceStep];
  const stage = showingDemo ? '肥仔示范' : inputReady ? '轮到你了' : '等手部入镜';
  practicePrompt.textContent = exercise
    ? `${practiceStep + 1} / ${exercises.length} · ${stage} · ${exercise[1]}` : '练习完成';
  practiceHint.textContent = exercise ? (!showingDemo && !inputReady ? '张开一只手进入画面' : exercise[2]) : '';
  practicePanel.classList.toggle('demonstrating', showingDemo);
  practiceReplay.hidden = !exercise;
  practiceReplay.disabled = showingDemo;
  handDemo.hidden = !exercise || !practice;
  promptAt = performance.now();
}

function demonstratePracticeMove(): void {
  const exercise = exercises[practiceStep];
  showingDemo = !!exercise;
  showPracticePrompt();
  if (!exercise) return;
  const { frames, trigger, release } = gestureDemo(exercise[0]);
  const lastFrame = frames[frames.length - 1][0];
  const settle = exercise[0] === 'uppercut' || exercise[0] === 'spread' ? 1.53 : 0.98;
  const duration = Math.max(lastFrame + 0.32, trigger + settle);
  game.demonstrate(exercise[0], { trigger, release, duration }, (seconds) => {
    const caption = drawGesture(handDemoCanvas, frames, seconds);
    if (handDemoCaption.textContent !== caption) handDemoCaption.textContent = caption;
  }, () => {
    showingDemo = false;
    drawGesture(handDemoCanvas, frames, 0);
    handDemoCaption.textContent = '照着刚才的动作做';
    showPracticePrompt();
  });
}

function recordPractice(action: string, at = performance.now()): boolean {
  if (!practice) return false;
  if (showingDemo || !inputReady || practiceStep >= exercises.length) return true;
  if (action === exercises[practiceStep][0]) {
    practiceTimes.push(Math.max(0, at - promptAt));
    practiceStep++;
    const average = Math.round(practiceTimes.reduce((sum, time) => sum + time, 0) / practiceTimes.length);
    practiceResult.textContent = `通过 ${practiceStep}/${exercises.length} · 动作不符 ${practiceMisses} 次 · 平均用时 ${average} ms`;
    demonstratePracticeMove();
  } else {
    practiceMisses++;
    const recognized = exercises.find(([id]) => id === action)?.[1] ?? action;
    practiceResult.textContent = `识别成「${recognized}」 · 这关要做「${exercises[practiceStep][1]}」`;
  }
  return true;
}

function finishPractice(): void {
  if (!practice) return;
  practice = false;
  showingDemo = false;
  practiceWalk = null;
  game.setPlayerWalk(0);
  practicePanel.hidden = true;
  handDemo.hidden = true;
  void game.startGame();
}

const input: FighterInput = {
  punch(move = 'jab', trackedSide) {
    const practicedMove = trackedSide && (move === 'jab' || move === 'hook') ? `${move}-${trackedSide}` : move;
    if (recordPractice(practicedMove)) return;
    const now = performance.now();
    if (!isFighting()) return;
    if (now < nextPunchAt) {
      if (mode === 'hand') inputFeedback('上一招还在收招', 'cooldown');
      return;
    }
    const { prefix, label, cooldown } = PUNCH_MOVES[move];
    nextPunchAt = now + (mode === 'hand' && move === 'jab' ? 140 : cooldown);
    const side = trackedSide ?? (punchFromLeft ? 'left' : 'right');
    if (!trackedSide) punchFromLeft = !punchFromLeft;
    game.onPlayerAttack(makeEvent('attack', prefix + '_' + side, { side }));
    inputFeedback(trackedSide && move === 'jab' ? (side === 'left' ? '左刺拳' : '右直拳') : label, move === 'jab' ? 'punch' : 'heavy');
  },
  dodge(direction, at = performance.now()) {
    if (recordPractice(direction, at)) return;
    const now = performance.now();
    if (!isFighting() || now - lastDodge < 460) return;
    lastDodge = now;
    game.onPlayerDodge(makeEvent('gesture', 'dodge', { direction }, at));
    inputFeedback('闪避', 'dodge');
  },
  guard(held, at = performance.now()) {
    if (held && !inputReady) return;
    if (practice) {
      if (held) recordPractice('guard', at);
      return;
    }
    game.setPlayerGuard(held, at);
    touchPad.classList.toggle('guarding', held);
    cameraPanel.classList.toggle('guarding', held);
    if (held && isFighting()) inputFeedback('格挡中', 'guard');
  },
  walk(direction) {
    if (practice) {
      if (showingDemo || !inputReady || practiceStep >= exercises.length) return;
      game.setPlayerWalk(direction);
      practiceWalk = direction ? { action: direction < 0 ? 'walk-left' : 'walk-right', started: performance.now(), elapsed: 0 } : null;
      if (practiceWalk) practiceResult.textContent = direction < 0 ? '已识别往左走，稳住' : '已识别往右走，稳住';
    } else {
      game.setPlayerWalk(isFighting() ? direction : 0);
      if (direction && isFighting()) inputFeedback(direction < 0 ? '往左走' : '往右走', 'status');
    }
  }
};

function inputFeedback(label: string, action: string): void {
  root.dataset.action = action;
  notice.textContent = label;
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    delete root.dataset.action;
    notice.textContent = '';
  }, 340);
}

function render(): void {
  const dt = arena.tick();
  game.update(dt);
  if (practiceWalk) {
    practiceWalk.elapsed += dt;
    if (practiceWalk.elapsed >= 0.38) {
      const walk = practiceWalk;
      practiceWalk = null;
      recordPractice(walk.action, walk.started);
    }
  }
  arena.render(dt);
  requestAnimationFrame(render);
}

function stopCamera(): void {
  closeCameraInput?.();
  closeCameraInput = undefined;
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
  video.srcObject = null;
  overlay.getContext('2d')?.clearRect(0, 0, overlay.width, overlay.height);
}

function useTouch(): void {
  stopCamera();
  mode = 'touch';
  root.dataset.mode = mode;
  cameraPanel.hidden = true;
  cameraPreview.hidden = true;
  touchPad.hidden = false;
  input.guard(false);
  input.walk?.(0);
  game.setPlayerPreparation(0);
  inputReady = true;
  game.setInputReady(true);
  trackingWait.hidden = true;
  delete root.dataset.tracking;
}

async function startCamera(cameraMode: 'hand' | 'body'): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('摄像头需要在 HTTPS 或本机 localhost 下使用');
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false
  });
  const currentStream = stream;
  video.srcObject = stream;
  await video.play();
  function updateTracking(tracked: boolean): void {
    inputReady = tracked;
    game.setInputReady(tracked);
    root.dataset.tracking = tracked ? 'ready' : 'waiting';
    trackingWait.hidden = tracked;
    trackingWait.textContent = cameraMode === 'hand' ? '张开一只手，识别后继续' : '肩膀和髋部入镜后继续';
    cameraStatus.textContent = tracked
      ? cameraMode === 'hand' ? '已识别到手部' : '已识别到身体'
      : cameraMode === 'hand' ? '把一只手举进画面' : '请站进摄像头画面';
    if (!tracked) input.guard(false);
    if (!tracked) practiceWalk = null;
    if (practice) showPracticePrompt();
  }
  updateTracking(false);
  cameraHands.textContent = '';
  pinchMeter.style.setProperty('--pinch', '0');

  const cameraEnded = () => {
    useTouch();
    inputFeedback('已切换至触屏', 'status');
    if (!intro.hidden) return;
    finishPractice();
  };

  const dispose = cameraMode === 'hand'
    ? await (await import('./HandCamera')).startHandCamera(video, overlay, input, updateTracking, (progress) => {
        pinchMeter.style.setProperty('--pinch', progress.toFixed(2));
        if (!practice || !showingDemo) game.setPlayerPreparation(progress);
        if (inputReady) cameraStatus.textContent = progress >= 1 ? '双手格挡中' : progress > 0 ? '捏合已识别' : '已识别到手部';
      }, cameraEnded, (hands) => {
        const label = (sample?: HandSample) => !sample ? '未入镜' : sample.pinch < 0.38 ? '已捏合' : '已张开';
        const status = `左手${label(hands.left)} · 右手${label(hands.right)}`;
        if (cameraHands.textContent !== status) cameraHands.textContent = status;
      })
    : await (await import('./BodyCamera')).startBodyCamera(video, overlay, game, updateTracking, input.guard);
  if (stream !== currentStream) {
    dispose();
    throw new Error('摄像头连接已结束');
  }

  closeCameraInput = dispose;
  for (const track of stream.getVideoTracks()) track.addEventListener('ended', cameraEnded, { once: true });
}

async function start(selected: Mode, button: HTMLButtonElement): Promise<void> {
  const labelNode = button.firstElementChild ?? button;
  const label = labelNode.textContent;
  startError.textContent = '';
  startButtons.forEach((control) => { control.disabled = true; });
  labelNode.textContent = selected === 'touch' ? '进入擂台…' : '正在启动摄像头…';
  try {
    if (!rendering) throw new Error('当前浏览器无法打开 3D 擂台');
    if (selected !== 'touch') await startCamera(selected);
    mode = selected;
    root.dataset.mode = mode;
    touchPad.hidden = mode !== 'touch';
    cameraPanel.hidden = cameraPreview.hidden = mode === 'touch';
    intro.hidden = true;
    actionPanel.hidden = false;
    button.blur();
    if (button.hasAttribute('data-practice')) {
      practice = true;
      practiceStep = practiceMisses = 0;
      practiceTimes.length = 0;
      practiceResult.textContent = '';
      practicePanel.hidden = false;
      demonstratePracticeMove();
    } else {
      await game.startGame();
    }
  } catch (err) {
    useTouch();
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      startError.textContent = '摄像头权限未开启，可以直接用触屏开打。';
    } else if (err instanceof Event || !(err instanceof Error)) {
      startError.textContent = '摄像头识别资源加载失败，可以重试或直接用触屏开打。';
    } else {
      startError.textContent = err.message + '。';
    }
    intro.hidden = false;
    actionPanel.hidden = true;
  } finally {
    startButtons.forEach((control) => { control.disabled = false; });
    labelNode.textContent = label;
  }
}

for (const button of startButtons) {
  button.addEventListener('click', () => void start(button.dataset.mode as Mode, button));
}
restart.addEventListener('click', () => {
  restart.blur();
  void game.restart();
});
element('switch-touch').addEventListener('click', () => {
  useTouch();
  inputFeedback('已切换至触屏', 'status');
  finishPractice();
});
element('practice-fight').addEventListener('click', finishPractice);
practiceReplay.addEventListener('click', demonstratePracticeMove);
bindTouchInput(touchPad, input, () => mode === 'touch' && isFighting());
window.addEventListener('pagehide', () => {
  if (stream) useTouch();
});

try {
  arena.init();
  game.init();
  rendering = true;
  requestAnimationFrame(render);
} catch (err) {
  console.error(err);
  startError.textContent = '3D 擂台启动失败，请用支持 WebGL 的浏览器打开。';
}
