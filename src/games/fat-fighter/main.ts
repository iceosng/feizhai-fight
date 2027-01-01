import { FighterAudio } from './FighterAudio';
import { activeCampaignKey, profileStorageKey } from './PlayerStorage';
import { bindAccountGate } from './AccountGate';
import { ReactionDrill, drillSequence, focusedDrillSequence } from './ReactionDrill';
import { CameraSession } from './CameraSession';
import { VoicePlayer } from './VoicePlayer';
import { LOOKS, SAVE_VERSION, checkInTotal, readProgress, type Look, type Progress } from './Campaign';
import { decodeBackup, encodeBackup, MAX_BACKUP_BYTES } from './BetaSave';
import './styles.css';
import './responsive.css';

import type { GameEvent } from '../../core/types';
import { Arena } from './Arena';
import { WalkWorld } from './WalkWorld';
import { checkInStatus } from './Campaign';
import { Game } from './Game';
import type { BoxerAvatar } from './characters/BoxerModel';
import { prepareBlenderHeroes } from './characters/BlenderHeroes';
import { LESSONS, avatarMove, bodyLessonAction, drawControl, type TrainingMode } from './ActionLessons';
import { HUD } from './HUD';
import { bindResponsiveLayout } from './ResponsiveLayout';
import { bindTouchInput, type FighterInput } from './TouchInput';
import { PUNCH_MOVES } from './attackMoves';
import { drawGesture, gestureDemo } from './practiceHands';
import type { HandSample } from './HandControls';
import type { CameraFraming } from './CameraFraming';
import { CameraEntryGate } from './CameraEntryGate';
import {cameraEntryPresentation} from './CameraEntryPresentation';

import { isPoseMode } from './PoseProfile';

type Mode = TrainingMode;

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
const reconnectCamera=element<HTMLButtonElement>('reconnect-camera');
const cameraPreview = element('cam-mini');
const trackingWait = element('tracking-wait');
const pinchMeter = element('pinch-meter');
const touchPad = element('touch-pad');
const actionPanel = element('action-panel');
const notice = element('input-notice');
const restart = element<HTMLButtonElement>('restart-btn');
const training = element('action-training');
const trainingEntry = element<HTMLButtonElement>('open-training');
const walkEntry = element<HTMLButtonElement>('open-walk');
const arenaCanvas = element<HTMLCanvasElement>('arena-canvas');
const effectsCanvas = element<HTMLCanvasElement>('fight-effects');
const trainingStage = element('body-training-stage');
const practiceButtons = ['practice-replay','practice-again'].map(id => element<HTMLButtonElement>(id));
const practiceButtonAnchors = practiceButtons.map(btn => { const anchor=document.createComment('practice button'); btn.before(anchor); return anchor; });
const arenaAnchor = document.createComment('arena mount');
arenaCanvas.before(arenaAnchor);
const stageLabel = element('practice-stage-label');
const stageResult = element('practice-stage-result');
const targetHp = element('practice-target-hp');
const practiceAgain = element<HTMLButtonElement>('practice-again');
let practiceHp = 60;
let practiceLanding = false;
const bodyPractice = () => practice && isPoseMode(trainingMode);
function mountTrainingArena(enabled: boolean): void {
  element('body-training-figure').hidden = !enabled;
  element('body-fight-guide').hidden = !enabled;
  practiceAgain.hidden = !enabled;
  if (enabled) {
    trainingStage.append(arenaCanvas,effectsCanvas);
    targetHp.after(...practiceButtons, trainingCamera);
  } else {
    arenaAnchor.after(arenaCanvas,effectsCanvas);
    cameraControlAnchor.after(trainingCamera);
    practiceButtons.forEach((btn,i) => practiceButtonAnchors[i].after(btn));
  }
  requestAnimationFrame(() => arena.resize());
}

const trainingModes = [...training.querySelectorAll<HTMLButtonElement>('[data-training-mode]')];
const trainingCamera = element<HTMLButtonElement>('training-camera');
const cameraControlAnchor = document.createComment('camera control mount');
trainingCamera.before(cameraControlAnchor);
const trainingCameraSlot = element('training-camera-slot');
const trainingHandStatus = element('training-hand-status');
const trainingBodyStatus = element('training-body-status');
const trainingTouchSlot = element('training-touch-slot');
const lessonButtons = element('lesson-buttons');
const lessonSteps = element('lesson-steps');
const practicePrompt = element('practice-prompt');
const practiceHint = element('practice-hint');
const practiceResult = element('practice-result');
const practiceReplay = element<HTMLButtonElement>('practice-replay');
const practiceNext = element<HTMLButtonElement>('practice-next');
const handDemoCaption = element('gesture-demo-caption');
const handDemoCanvas = element<HTMLCanvasElement>('gesture-demo-canvas').getContext('2d')!;
let practice = false;
let trainingMode: TrainingMode = 'touch';
let showingDemo = false;
let practiceStep = 0;
let practicePassed = false;
let practiceWalk: { action: 'walk-left' | 'walk-right'; elapsed: number } | null = null;
let passes = new Set<string>();
let cameraTicket = 0;
let cameraPending = false;

const arena = new Arena(arenaCanvas, effectsCanvas);
new ResizeObserver(() => { if (rendering) arena.resize(); }).observe(arenaCanvas);
const audio = new FighterAudio(root);
const voice = new VoicePlayer(element<HTMLButtonElement>('voice-toggle'), root, audio);
const audioDialog = element<HTMLDialogElement>('audio-settings');
const game = new Game(arena, new HUD(), (label, cue) => {
  // Hand/touch inputs already report their resolved gesture at the input entry.
  if (isPoseMode(mode)) inputFeedback(label, cue);
}, voice, audio);
let mode: Mode = 'touch';
let stream: MediaStream | undefined;
const cameraSession=new CameraSession();
let completeCameraEntry:(()=>void)|undefined;
let closeCameraInput: import('./PoseFramePump').CaptureControl | undefined;
let nextPunchAt = -Infinity;
let lastDodge = -Infinity;
let punchFromLeft = true;
let rendering = false;
let noticeTimer = 0;
let inputReady = true;

const HERO_PREFERENCE = 'fat-fighter.hero-choice.v1';
let hero: BoxerAvatar = 'original';
const heroButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-hero-choice]')];
function setHero(value: BoxerAvatar, save = false): void {
  if (!game.setAvatar(value)) return;
  hero = value;
  root.dataset.hero = hero;
  for (const button of heroButtons) button.setAttribute('aria-pressed', String(button.dataset.heroChoice === hero));
  if (save) {
    try { localStorage.setItem(profileStorageKey(HERO_PREFERENCE), hero); } catch { /* Choice stays for this session. */ }
  }
}
function readHero(): void {
  let choice: BoxerAvatar = 'original';
  try { if (localStorage.getItem(profileStorageKey(HERO_PREFERENCE)) === 'xiaoman') choice = 'xiaoman'; } catch { /* Keep default. */ }
  setHero(choice);
}
for (const button of heroButtons) button.addEventListener('click', () => {
  if (intro.hidden || walkingWorld || practice) return;
  const choice = button.dataset.heroChoice === 'xiaoman' ? 'xiaoman' : 'original';
  if (choice === hero) return;
  setHero(choice, true);
  audio.unlock();
  const sound = () => {
    if (hero === choice && !intro.hidden) audio.play(choice === 'xiaoman' ? 'xiaoman-select' : 'click', .68);
  };
  const context = audio.context();
  if (context?.state === 'running') sound();
  else if (context) void context.resume().then(sound).catch(() => undefined);
});

let world: WalkWorld | undefined;
let walkingWorld = false;

function openWorld(stage?: number, note = ''): void {
  if (!rendering || walkingWorld) return;
  useTouch();
  world ??= new WalkWorld((index) => { void enterWorldStage(index); }, () => closeWorld(), sound => {
    if (sound.kind === 'theme') audio.setTheme(sound.name,.57);
    else audio.play('step',sound.run ? .73 : .60,sound.side,(sound.room ? 1.11 : .92) * (sound.side > 0 ? 1.03 : .97));
  });
  walkingWorld = true;
  root.dataset.world = 'true';
  intro.hidden = true;
  actionPanel.hidden = true;
  const next=game.campaignProgress.cleared ? 0 : game.campaignProgress.next;
  // Reopening the campaign at Day 21 still starts downstairs; an explicit
  // return from the fight keeps the player on the roof with the challenger.
  world.show(game.campaignProgress, stage ?? (next===20 ? 19 : next), note, hero);
  arena.resize();
}

function leaveWorld(): void {
  if (!walkingWorld) return;
  walkingWorld = false;
  world?.hide();
  delete root.dataset.world;
  arena.resize();
}

function closeWorld(): void {
  leaveWorld();
  intro.hidden = false;
  audio.setTheme('menu');
  walkEntry.focus();
}

async function enterWorldStage(index:number): Promise<void> {
  if (!walkingWorld || !world || checkInStatus(game.campaignProgress,index) === 'locked') return;
  world.setBusy(true);
  const preferred = element<HTMLSelectElement>('walk-mode').value as Mode;
  voice.unlock();
  try {
    const selected = preferred==='touch' ? preferred : await runCameraCheck(preferred);
    if (!selected) return;
    applyRoundMode(selected);
    leaveWorld();
    actionPanel.hidden = false;
    await game.startWorldStage(index);
  } catch (error) {
    console.error('World stage launch failed', error);
    useTouch();
    if (!walkingWorld) openWorld(index);
    world.message('这一关没能打开，请重试。');
  } finally {
    if(walkingWorld) world.setBusy(false);
  }
}

game.onWorldWin = (index, first) => openWorld(index, first ? `首通成功 · 第 ${index+2} 关已解锁，跟着脚印走！` : '重打成功 · 首通记录保留。');

function isFighting(): boolean {
  return !audioDialog.open && inputReady && root.dataset.phase === 'fight';
}

const makeEvent = (type: GameEvent['type'], name: string, payload = {}, timestamp = performance.now()): GameEvent => ({
  type, name, payload, humanId: 'player', confidence: 1, timestamp
});

const lesson = () => LESSONS[trainingMode][practiceStep];
const drillPanel=element('reaction-drill'),drillToggle=element<HTMLButtonElement>('drill-toggle');
const drillProgress=element('drill-progress'),drillStatus=element('drill-status'),drillReport=element('drill-report');
const drillTimer=element<HTMLProgressElement>('drill-timer');
let drill:ReactionDrill|undefined;
let drillSerial=0;
const drillActive=()=>!!drill&&drill.phase!=='complete';
const drillReady=()=>practice&&inputReady&&!showingDemo&&(trainingMode==='touch'||!!stream)&&!audioDialog.open&&!document.hidden;
const actionLabel=(id:string)=>LESSONS[trainingMode].find(row=>row[0]===id)?.[1]??id;
let lastDrillControls='';
function drillControls():void {
  const active=drillActive();
  const key=[active,showingDemo,inputReady,practiceLanding].join(':');
  if(key===lastDrillControls)return;lastDrillControls=key;
  for(const b of lessonButtons.querySelectorAll<HTMLButtonElement>('button'))b.disabled=active;
  practiceNext.disabled=active;
  practiceReplay.disabled=active||showingDemo;
  practiceAgain.disabled=active||showingDemo||!inputReady||practiceLanding;
}
function updateDrillPanel():void {
  const active=drillActive();
  drillToggle.disabled=!active&&(!drillReady()||practiceLanding);
  const label=active?'结束挑战':drill?.phase==='complete'?(drill.summary().weak.length?'针对性再挑战':'再挑战'):'开始挑战';
  if(drillToggle.textContent!==label)drillToggle.textContent=label;
  drillProgress.hidden=!drill;
  drillControls();
  if(!drill){delete drillPanel.dataset.phase;element('drill-details').hidden=true;return;}
  drillPanel.dataset.phase=drill.phase;
  drillTimer.value=drill.remaining;
  const summary=drill.summary();
  const status=drill.phase==='complete'?'挑战完成':!drillReady()?'已暂停 · 等待入镜或返回画面':drill.phase==='cue'
    ? `第 ${drill.index+1}/${drill.sequence.length} 招 · ${actionLabel(drill.action)} · ${(drill.remaining/1000).toFixed(1)} 秒`
    :drill.phase==='ready'?'准备好 · 等出招提示':'收回准备姿势 · 下一招';
  if(drillStatus.textContent!==status)drillStatus.textContent=status;
  const report=`正确 ${summary.correct}/${summary.total} · 超时 ${summary.timeout} · 不匹配 ${summary.wrong}`
    +(drill.phase==='complete'?(summary.average!==null?` · 平均游戏响应 ${summary.average}ms`:'')
      +(summary.weak.length?`；建议单练：${summary.weak.map(actionLabel).join('、')}`:'；本轮没有超时或不匹配'):'');
  if(drillReport.textContent!==report)drillReport.textContent=report;
  const details=element('drill-details');
  details.hidden=drill.phase!=='complete';
  if(!details.hidden && details.dataset.rendered!==String(drillSerial)){
    details.dataset.rendered=String(drillSerial);
    const title=document.createElement('strong');title.textContent=`首次就正确：${summary.clean}/${summary.total}`;
    const list=document.createElement('ul');
    for(const m of summary.moves){
      const row=document.createElement('li');
      const labels=m.confusedWith.slice(0,2).map(e=>`${actionLabel(e.action)} ×${e.count}`);
      row.textContent=`${actionLabel(m.action)}：正确 ${m.correct}/${m.prompted} · 超时 ${m.timeout} · 不匹配 ${m.wrong}`+(labels.length?`（游戏识别为 ${labels.join('、')}）`:'');
      list.append(row);
    }
    details.replaceChildren(title,list);
  }
}
function stopDrill(restore=false):void {
  if(!drill)return;
  drill=undefined;game.clearTrainingStrike();practiceLanding=false;practicePassed=false;practiceWalk=null;
  updateDrillPanel();
  if(restore&&practice)selectLesson(practiceStep);
}
function drillCue():void {
  if(!drill)return;
  const i=LESSONS[trainingMode].findIndex(row=>row[0]===drill!.action);
  if(i<0){stopDrill(true);return;}
  selectLesson(i,false);
}
function startDrill():void {
  if(!drillReady()||practiceLanding)return;
  game.stopDemonstration();game.clearTrainingStrike();
  practiceLanding=practicePassed=false;practiceWalk=null;
  const sequence=drill?.phase==='complete'?focusedDrillSequence(trainingMode,drill.results):drillSequence(trainingMode);
  drill=new ReactionDrill(sequence);drillSerial++;
  practiceResult.hidden=true;
  if(bodyPractice())stageResult.textContent='等待随机提示，完成后收回准备姿势。';
  updateDrillPanel();showPracticePrompt();
  if(trainingMode==='touch')touchPad.focus({preventScroll:true});
}
function tickDrill(dt:number):void {
  if(!practice)return;
  if(!drillActive()){updateDrillPanel();return;}
  const phase=drill!.phase;
  drill!.tick(dt*1000,drillReady());
  if(drill!.phase==='cue'&&phase!=='cue')drillCue();
  if(drill!.phase==='rest'&&phase==='cue'){
    practicePassed=true;practiceResult.hidden=false;practiceResult.dataset.result='retry';practiceResult.textContent='时间到。收回准备姿势，准备下一招。';
  }
  if(drill!.phase!==phase)showPracticePrompt();
  if(drill!.phase==='complete'&&phase!=='complete'){
    practicePassed=false;practiceLanding=false;game.clearTrainingStrike();
    practiceResult.hidden=false;practiceResult.dataset.result='pass';practiceResult.textContent='挑战结束。看看上面的统计，再单独练习容易错的动作。';
    showPracticePrompt();
  }
  updateDrillPanel();
}
drillToggle.addEventListener('click',()=>drillActive()?stopDrill(true):startDrill());

const trainingGuides: Record<TrainingMode, string> = {
  touch: '不需要摄像头。用触屏或键盘跟练。',
  hand: '只看手：坐着也能玩。让整只手从手指尖到手腕都入镜，不用站起来。',
  upper: '坐着或站着都可以。让脸、双肩、手肘和手腕入镜，练上半身拳招和闪避，不用拍到腿脚。',
  body: '先看 3D 示范。开摄像头后，角色会跟着你动；等「轮到你了」再跟练。腿招要等双脚入镜。训练靶不还手、不计关卡进度。'
};

function showPracticePrompt(): void {
  if(drillActive()){
    practicePrompt.textContent=!drillReady()?'等待入镜':drill!.phase==='cue'?'现在出招':'准备';
    practiceHint.textContent='按随机提示做动作；识别丢失时暂停计时，收招后再准备下一次。';
    training.dataset.stepState='ready';updateDrillPanel();return;
  }
  const noCamera = trainingMode !== 'touch' && !stream;
  if (bodyPractice()) {
    stageLabel.textContent = showingDemo ? '3D 慢速示范' : !inputReady ? '训练靶 · 等待入镜' : '训练靶 · 由你出招';
    practiceAgain.disabled = showingDemo || !inputReady || practiceLanding;
  }
  practicePrompt.textContent = showingDemo ? '正在示范' : practicePassed ? '识别成功'
    : noCamera ? '仅看示范' : !inputReady ? '等待入镜' : practiceLanding ? '正在出招' : '轮到你了';
  training.dataset.stepState = showingDemo ? 'demo' : practicePassed ? 'passed' : 'ready';
  practiceReplay.disabled = showingDemo;
  practiceHint.textContent = showingDemo ? '先看一次示范，示范时不会计入练习。'
    : practicePassed ? '可以再练一次，也可以选下一个动作。'
    : noCamera ? '可以直接看任何动作。要跟练时，再开启摄像头。'
    : !inputReady ? trainingMode === 'hand' ? '张开手掌，让手腕和手指完整入镜。' : trainingMode==='upper'?'让脸、双肩、手肘和手腕入镜。':'请正对镜头，让肩膀、髋部和手腕入镜。'
    : bodyPractice() ? '照着第 2 步做。出招后收回，等训练靶显示命中。' : '照着第 2 步做；只判定当前这一个动作。';
}

function demonstratePracticeMove(): void {
  if (!practice) return;
  const current = lesson();
  const move = avatarMove(current[0]);
  practicePassed = false;
  practiceLanding = false;
  practiceWalk = null;
  if (bodyPractice()) stageResult.textContent = '看角色怎样准备、出招和收回。';
  game.setPlayerWalk(0);
  practiceResult.hidden = true;
  showingDemo = true;
  showPracticePrompt();
  const demo = trainingMode === 'hand' ? gestureDemo(move) : null;
  const trigger = demo?.trigger ?? 0.95;
  const release = demo?.release ?? (move === 'guard' ? 1.96 : undefined);
  const duration = demo ? Math.max(demo.frames[demo.frames.length - 1][0] + 0.25, trigger + 1.12) : 2.4;
  game.demonstrate(move, { trigger, release, duration }, (seconds) => {
    let caption: string;
    if (trainingMode === 'hand' && demo) caption = drawGesture(handDemoCanvas, demo.frames, seconds);
    else {
      drawControl(handDemoCanvas, isPoseMode(trainingMode) ? 'body' : 'touch', current, seconds);
      caption = seconds < 0.35 ? '① 准备' : seconds < 1.50 ? '② 执行动作' : '③ 收回 / 松开';
    }
    const highlighted = seconds < trigger * 0.42 ? 0 : seconds < duration * 0.72 ? 1 : 2;
    [...lessonSteps.children].forEach((step, index) => step.classList.toggle('active-step', index === highlighted));
    if (handDemoCaption.textContent !== caption) handDemoCaption.textContent = caption;
  }, () => {
    showingDemo = false;
    [...lessonSteps.children].forEach((step, index) => step.classList.toggle('active-step', index === 1));
    handDemoCaption.textContent = '示范结束 · 可随时重播';
    if (bodyPractice()) stageResult.textContent = stream ? '照示范做一次，靶子被打中会显示扣血。' : '只看示范也可以；开启摄像头后才能跟练。';
    showPracticePrompt();
    if (trainingMode === 'touch' && (training.contains(document.activeElement) || document.activeElement === document.body)) {
      touchPad.focus({ preventScroll: true });
    }
  });
}

function selectLesson(index: number, demo = true): void {
  practiceStep = index;
  const [, , , steps] = lesson();
  const lessons = LESSONS[trainingMode];
  element('lesson-number').textContent = `动作 ${index + 1} / ${lessons.length}`;
  element('lesson-title').textContent = lesson()[1];
  if (bodyPractice()) element('practice-quick-step').textContent = `这样做：${steps[1]}`;
  lessonSteps.replaceChildren(...steps.map((text, i) => {
    const item = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = ['准备', '这样做', '收回'][i];
    item.append(title, document.createTextNode(text));
    return item;
  }));
  [...lessonButtons.querySelectorAll('button')].forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  practiceNext.textContent = index + 1 < lessons.length ? '下一个动作 →' : '回到第一个动作 ↺';
  if(demo)demonstratePracticeMove();
  else {
    game.clearTrainingStrike();practicePassed=false;practiceLanding=false;practiceWalk=null;
    practiceResult.hidden=true;showingDemo=false;
    if(trainingMode==='hand'){const d=gestureDemo(avatarMove(lesson()[0]));handDemoCaption.textContent=d?drawGesture(handDemoCanvas,d.frames,d.trigger):'按提示出招';}
    else{drawControl(handDemoCanvas,isPoseMode(trainingMode)?'body':'touch',lesson(),1.0);handDemoCaption.textContent='按提示出招';}
    if(bodyPractice())stageResult.textContent='随机挑战 · 训练靶不还手';
    showPracticePrompt();
  }
}

function markPracticePasses(): void {
  const rows = LESSONS[trainingMode];
  const count = rows.filter(([id]) => passes.has(`${trainingMode}:${id}`)).length;
  element('training-count').textContent = `本次识别 ${count} / ${rows.length}`;
  [...lessonButtons.querySelectorAll('button')].forEach((button, index) => {
    const done = passes.has(`${trainingMode}:${rows[index][0]}`);
    button.dataset.done = String(done);
    button.setAttribute('aria-label', rows[index][1] + (done ? '，本次已识别' : ''));
  });
}

function recordPractice(action: string): boolean {
  if (!practice) return false;
  if(drillActive()){
    const result=drill!.submit(action,drillReady());
    if(result==='ignored')return true;
    practiceResult.hidden=false;
    practiceResult.dataset.result=result==='correct'?'pass':'retry';
    practiceResult.textContent=result==='correct'? `✓ 正确「${actionLabel(action)}」· 收回准备姿势`:`识别成「${actionLabel(action)}」，目标是「${actionLabel(drill!.action)}」`;
    if(result==='correct')practicePassed=true;
    showPracticePrompt();return true;
  }
  if (showingDemo || practicePassed || !inputReady) return true;
  practiceResult.hidden = false;
  const current = lesson();
  if (action === current[0]) {
    practicePassed = true;
    practiceResult.dataset.result = 'pass';
    practiceResult.textContent = `✓ 已识别「${current[1]}」`;
    passes.add(`${trainingMode}:${action}`);
    markPracticePasses();
    showPracticePrompt();
  } else {
    const recognized = LESSONS[trainingMode].find(([id]) => id === action)?.[1] ?? action;
    practiceResult.dataset.result = 'retry';
    practiceResult.textContent = `识别成「${recognized}」。这次要做「${current[1]}」：${current[3][1]}`;
  }
  return true;
}

function pickTrainingMode(selected: TrainingMode): void {
  stopDrill();
  cameraTicket++;
  cameraPending = false;
  useTouch();
  trainingMode = selected;
  training.dataset.trainingMode = selected;
  mode = selected;
  root.dataset.mode = mode;
  game.setBodyMode(isPoseMode(mode));
  game.setInputReady(selected === 'touch');
  mountTrainingArena(isPoseMode(mode));
  practiceHp = 60;
  targetHp.textContent = '训练靶 60 / 60';
  inputReady = selected === 'touch';
  video.srcObject = null;
  cameraPreview.hidden = true;
  trainingCameraSlot.hidden = true;
  trainingHandStatus.hidden = selected !== 'hand';
  trainingHandStatus.textContent = '';
  trainingBodyStatus.hidden = !isPoseMode(selected);
  trainingBodyStatus.textContent = '';
  element('practice-enter-fight').textContent=selected==='upper'?'用上半身模式试打第一关':'用全身模式试打第一关';
  element('training-mode-guide').textContent = trainingGuides[selected];
  touchPad.hidden = selected !== 'touch';
  trainingCamera.hidden = selected === 'touch';
  trainingCamera.disabled = false;
  trainingCamera.textContent = '开启摄像头跟练';
  trainingModes.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.trainingMode === selected)));
  lessonButtons.replaceChildren(...LESSONS[selected].map(([, label, symbol], i) => {
    const button = document.createElement('button');
    button.type = 'button';
    const sign = document.createElement('span');
    sign.textContent = symbol;
    sign.setAttribute('aria-hidden', 'true');
    button.append(sign, document.createTextNode(label));
    button.dataset.lesson = LESSONS[selected][i][0];
    button.addEventListener('click', () => selectLesson(i));
    return button;
  }));
  markPracticePasses();
  selectLesson(0);
}

function openTraining(initial: TrainingMode = 'touch'): void {
  if (!rendering || !intro.querySelector('#start-btn:not(:disabled)')) return;
  practice = true;
  passes = new Set();
  intro.hidden = true;
  training.hidden = false;
  root.dataset.training = 'true';
  trainingTouchSlot.append(touchPad);
  touchPad.tabIndex = 0;
  trainingCameraSlot.append(cameraPreview);
  pickTrainingMode(initial);
  element('training-exit').focus();
}

function closeTraining(): void {
  if (!practice) return;
  stopDrill();
  cameraTicket++;
  cameraPending = false;
  practice = showingDemo = practicePassed = false;
  practiceWalk = null;
  practiceLanding = false;
  game.stopDemonstration();
  game.clearTrainingStrike();
  mountTrainingArena(false);
  useTouch();
  touchPad.removeAttribute('tabindex');
  cameraPanel.before(touchPad);
  actionPanel.before(cameraPreview);
  training.hidden = true;
  delete root.dataset.training;
  intro.hidden = false;
  trainingEntry.focus();
}

async function enableTrainingCamera(): Promise<void> {
  if (!practice || trainingMode === 'touch' || cameraPending) return;
  if (stream) {
    stopCamera();
    inputReady = false;
    practiceLanding = false;
    game.setInputReady(false);
    practiceWalk = null;
    cameraPreview.hidden = trainingCameraSlot.hidden = true;
    trainingCamera.textContent = '开启摄像头跟练';
    showPracticePrompt();
    return;
  }
  cameraPending = true;
  const ticket = ++cameraTicket;
  trainingCamera.disabled = true;
  trainingCamera.textContent = '正在开启摄像头…';
  practiceResult.hidden = true;
  try {
    await startCamera(trainingMode, () => practice && cameraTicket === ticket);
    if (!practice || cameraTicket !== ticket) return;
    cameraPreview.hidden = trainingCameraSlot.hidden = false;
    trainingCamera.textContent = '关闭摄像头';
    if (bodyPractice() && !showingDemo) stageResult.textContent = '照示范做一次，打中训练靶会显示扣血。';
    showPracticePrompt();
  } catch (error) {
    if (!practice || cameraTicket !== ticket) return;
    stopCamera();
    inputReady = false;
    practiceResult.hidden = false;
    practiceResult.dataset.result = 'retry';
    practiceResult.textContent = error instanceof DOMException && error.name === 'NotAllowedError'
      ? '未获得摄像头权限。允许权限后可重试，也可以继续看示范。'
      : '摄像头未能启动。请重试，或切换触屏 / 键盘。';
    trainingCamera.textContent = '重试开启摄像头';
    showPracticePrompt();
  } finally {
    if (cameraTicket === ticket) {
      cameraPending = false;
      trainingCamera.disabled = false;
    }
  }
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
    if (recordPractice(direction)) return;
    const now = performance.now();
    if (!isFighting() || now - lastDodge < 460) return;
    lastDodge = now;
    game.onPlayerDodge(makeEvent('gesture', 'dodge', { direction }, at));
    inputFeedback('闪避', 'dodge');
  },
  guard(held, at = performance.now()) {
    if (held && !inputReady) return;
    if (practice) {
      if (held && bodyPractice() && !showingDemo && !practicePassed && lesson()[0] === 'guard' && (!drillActive() || (drillReady() && drill!.phase==='cue'))) game.practiceDefense('guard');
      if (held) recordPractice('guard');
      return;
    }
    game.setPlayerGuard(held, at);
    touchPad.classList.toggle('guarding', held);
    cameraPanel.classList.toggle('guarding', held);
    if (held && isFighting()) inputFeedback('格挡中', 'guard');
  },
  walk(direction) {
    if (practice) {
      if (showingDemo || practicePassed || !inputReady) return;
      const action = direction < 0 ? 'walk-left' : 'walk-right';
      if (!direction || lesson()[0] !== action) {
        practiceWalk = null;
        if (direction) recordPractice(action);
        return;
      }
      if (practiceWalk?.action !== action) practiceWalk = { action, elapsed: 0 };
      practiceHint.textContent = '方向对了，继续稳住片刻。';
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
  if (walkingWorld && world) {
    world.update(dt, arenaCanvas.clientWidth, arenaCanvas.clientHeight);
    arena.renderer.render(world.scene,world.camera);
    requestAnimationFrame(render);
    return;
  }
  closeCameraInput?.check?.();
  // Dialog close events are queued by the browser. Reconcile actual modal
  // state before advancing combat so a delayed event cannot strand input.
  game.setAudioPause(audioDialog.open);
  game.update(dt);
  tickDrill(dt);
  if(root.dataset.heroArt!==game.heroArt)root.dataset.heroArt=game.heroArt;
  if (practiceWalk) {
    practiceWalk.elapsed += dt;
    if (practiceWalk.elapsed >= 0.38) {
      const walk = practiceWalk;
      practiceWalk = null;
      recordPractice(walk.action);
    }
  }
  if (!practice || bodyPractice()) arena.render(dt,closeCameraInput?.paintHz?.()??0);
  requestAnimationFrame(render);
}

function stopCamera(): void {
  // Invalidate before the old recognizer's disposal emits release callbacks.
  cameraSession.end();
  completeCameraEntry=undefined;
  const close=closeCameraInput, previous=stream;
  closeCameraInput=undefined;stream=undefined;
  close?.();
  previous?.getTracks().forEach(track=>track.stop());
  game.clearBodyCamera();
  game.setCameraWalk(0);
  game.setPlayerGuard(false);
  game.setPlayerPreparation(0);
  video.srcObject = null;
  overlay.getContext('2d')?.clearRect(0, 0, overlay.width, overlay.height);
}

function clearRecognitionFeedback(): void {
  nextPunchAt = lastDodge = -Infinity;
  window.clearTimeout(noticeTimer);
  delete root.dataset.action;
  notice.textContent = '';
}

function useTouch(): void {
  game.setInputReady(false);
  stopCamera();
  clearRecognitionFeedback();
  mode = 'touch';
  root.dataset.mode = mode;
  game.setBodyMode(false);
  game.setAutoFootwork(false);
  cameraPanel.hidden = true;
  reconnectCamera.hidden=true;reconnectCamera.disabled=false;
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

const cameraCheck=element<HTMLDialogElement>('camera-check');
const checkGo=element<HTMLButtonElement>('camera-check-go');
const checkRetry=element<HTMLButtonElement>('camera-check-retry');
const checkStatus=element('camera-check-status');
const checkLegs=element('camera-check-legs');
let cameraCancel: (()=>void)|undefined;
let checkFraming:CameraFraming|undefined;
let checkLegMessage='';
let checkLegStatus:import('./BodyRecognition').BodyFrame['legs']|undefined;

function showCheckTracking(ready:boolean):void {
  if(!cameraCheck.open||cameraCheck.dataset.state==='error'||cameraCheck.dataset.state==='loading')return;
  const body=isPoseMode(cameraCheck.dataset.mode??'');
  const canStart=body?ready&&checkFraming?.ready===true:ready;
  // Once camera and model are initialized the player may always enter the
  // arena; the fight clock remains paused until actual framing is ready.
  checkGo.disabled=false;
  const entry=cameraEntryPresentation(cameraCheck.dataset.mode??'',canStart,checkLegStatus);
  cameraCheck.dataset.capability=entry.capability;
  checkGo.textContent=entry.label;
  cameraCheck.dataset.state=canStart?'ready':'waiting';
  const message=body
    ?checkFraming?.text??'等待第一个清楚的画面，先正对镜头。'
    :ready?'识别到手部，可以开打。':'举起一只张开的手，让手指和手腕完整入镜。';
  const status=entry.prefix+message;
  if(checkStatus.textContent!==status)checkStatus.textContent=status;
  const hideFullLegs=cameraCheck.dataset.mode==='body'&&(!checkFraming||['empty','shoulders','hips','distance','side-view'].includes(checkFraming.reason));
  const legs=body&&!hideFullLegs?checkLegMessage:'';
  if(checkLegs.textContent!==legs)checkLegs.textContent=legs;
}
function cameraErrorText(error:unknown):string {
  if(error instanceof DOMException) {
    if(error.name==='NotAllowedError'||error.name==='SecurityError')return '摄像头权限未开启。可以允许后重试，或不用相机直接开打。';
    if(error.name==='NotFoundError'||error.name==='OverconstrainedError')return '没有找到可用摄像头。接好设备后重试，或不用相机直接开打。';
    if(error.name==='NotReadableError'||error.name==='AbortError')return '摄像头打不开。关闭占用摄像头的应用后重试，或不用相机直接开打。';
  }
  return '摄像头或识别资源没能启动。可以重试，或直接用键盘 / 触屏开打。';
}
function showCheckError(message:string):void {
  cameraCheck.dataset.state='error';
  cameraCheck.dataset.capability='waiting';
  checkStatus.textContent=message;
  checkLegs.textContent='';
  checkGo.disabled=true;
  checkGo.textContent='准备好了，开打';
  checkRetry.hidden=false;
}
function runCameraCheck(selected: Exclude<Mode,'touch'>):Promise<Mode|null> {
  return new Promise(resolve=>{
    let active=true, attempt=0;
    mode=selected;
    root.dataset.mode=mode;
    cameraCheck.dataset.mode=mode;
    element('camera-check-title').textContent=mode==='upper'?'上半身模式 · 入镜检查':mode==='body'?'全身模式 · 入镜检查':'双手模式 · 入镜检查';
    element('camera-check-instruction').textContent=mode==='upper'?'坐稳或站稳，让脸、双肩、手肘和手腕入镜。不用拍到髋部和腿脚；主角自动走位，A / D 可临时接管。':mode==='body'
      ?'先留出一步空间，正对镜头站稳。能看到脚才可用腿招和体感走动；也能按 A / D 移动。'
      :'把手放在镜头前，先张开一只手。还没准备好也可以直接改用键盘。';
    element('camera-check-preview').append(cameraPreview);
    cameraPreview.hidden=true;
    cameraCheck.showModal();
    const cancelBtn=element('camera-check-cancel'), touchBtn=element('camera-check-touch');
    const finish=(choice:Mode|null)=>{
      if(!active)return;
      active=false;
      cameraCancel=undefined;
      checkGo.removeEventListener('click',go);
      checkRetry.removeEventListener('click',open);
      cancelBtn.removeEventListener('click',cancel);
      touchBtn.removeEventListener('click',touch);
      cameraCheck.removeEventListener('cancel',escape);
      if(choice!==selected) useTouch();
      else completeCameraEntry?.();
      actionPanel.before(cameraPreview);
      cameraCheck.close();
      resolve(choice);
    };
    const go=()=>{if(!checkGo.disabled)finish(selected);};
    const cancel=()=>finish(null);
    const touch=()=>finish('touch');
    const escape=(event:Event)=>{event.preventDefault();cancel();};
    async function open():Promise<void> {
      const id=++attempt;
      stopCamera();
      inputReady=false;
      game.setInputReady(false);
      checkGo.disabled=true;
      checkGo.textContent='正在启动摄像头…';
      checkRetry.hidden=true;
      checkLegs.textContent='';
      checkFraming=undefined;
      checkLegMessage='';checkLegStatus=undefined;
      cameraCheck.dataset.capability='waiting';
      cameraCheck.dataset.state='loading';
      checkStatus.textContent='正在打开摄像头，请留意浏览器的权限提示…';
      try {
        await startCamera(selected,()=>active&&id===attempt);
        if(!active||id!==attempt)return;
        cameraPreview.hidden=false;
        cameraCheck.dataset.state='waiting';
        showCheckTracking(inputReady);
      } catch(error) {
        if(!active||id!==attempt)return;
        stopCamera();
        cameraPreview.hidden=true;
        showCheckError(cameraErrorText(error));
      }
    }
    cameraCancel=cancel;
    cancelBtn.addEventListener('click',cancel);
    touchBtn.addEventListener('click',touch);
    checkGo.addEventListener('click',go);
    cameraCheck.addEventListener('cancel',escape);
    checkRetry.addEventListener('click',open);
    void open();
  });
}
function applyRoundMode(selected:Mode):void {
  if(selected==='touch')useTouch();
  mode=selected;
  root.dataset.mode=mode;
  game.setBodyMode(isPoseMode(mode));
  game.setAutoFootwork(mode==='upper');
  touchPad.hidden=mode!=='touch';
  cameraPanel.hidden=cameraPreview.hidden=mode==='touch';
}

async function startCamera(cameraMode: Exclude<Mode,'touch'>, stillActive = () => true): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('摄像头需要在 HTTPS 或本机 localhost 下使用');
  const lease=cameraSession.begin();
  const currentStream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false
  });
  if (!lease() || !stillActive()) {
    currentStream.getTracks().forEach(track => track.stop());
    return;
  }
  stream = currentStream;
  video.srcObject = currentStream;
  const isCurrent=()=>lease()&&stream===currentStream;
  await video.play();
  if (!isCurrent() || !stillActive()) {
    if(isCurrent())stopCamera();
    else currentStream.getTracks().forEach(track=>track.stop());
    return;
  }
  const safeInput:FighterInput={
    punch:(move,side)=>{if(isCurrent())input.punch(move,side);},
    dodge:(direction,at)=>{if(isCurrent())input.dodge(direction,at);},
    guard:(held,at)=>{if(isCurrent())input.guard(held,at);},
    walk:direction=>{if(isCurrent())input.walk?.(direction);}
  };
  const safeGame={
    setCameraWalk:(...args:Parameters<Game['setCameraWalk']>)=>{if(isCurrent())game.setCameraWalk(...args);},
    observeBody:(...args:Parameters<Game['observeBody']>)=>{if(isCurrent())game.observeBody(...args);},
    clearBodyCamera:()=>{if(isCurrent())game.clearBodyCamera();},
    onPlayerAttack:(...args:Parameters<Game['onPlayerAttack']>)=>isCurrent()?game.onPlayerAttack(...args):false,
    onPlayerDodge:(...args:Parameters<Game['onPlayerDodge']>)=>{if(isCurrent())game.onPlayerDodge(...args);},
    onPlayerJump:(...args:Parameters<Game['onPlayerJump']>)=>{if(isCurrent())game.onPlayerJump(...args);}
  };
  const entryGate=new CameraEntryGate(isPoseMode(cameraMode));
  // Training and reconnect enter directly without an initial dialog; they
  // still need real framing once and again after a hard subject boundary.
  if(!cameraCheck.open)entryGate.enter();
  let entryFraming:CameraFraming|undefined;
  function updateTracking(tracked: boolean): void {
    if(!isCurrent())return;
    inputReady = tracked;
    game.setInputReady(tracked);
    root.dataset.tracking = tracked ? 'ready' : 'waiting';
    trackingWait.hidden = tracked;
    trackingWait.textContent = tracked?'': entryFraming&&!entryFraming.ready
      ? '战斗暂停 · '+entryFraming.text
      : cameraMode === 'hand' ? '战斗暂停 · 张开一只手，识别后继续' : cameraMode==='upper'?'战斗暂停 · 让脸、双肩、手肘和手腕入镜':'战斗暂停 · 请正面朝向摄像头，让肩膀和髋部入镜';
    cameraStatus.textContent = tracked
      ? cameraMode === 'hand' ? '已识别到手部' : '已识别到身体'
      : cameraMode === 'hand' ? '把一只手举进画面' : '请站进摄像头画面';
    if (!tracked) {
      releaseFightWalk();
      practiceLanding = false;
      if (bodyPractice() && !showingDemo) stageResult.textContent = '暂时没看清。站回镜头中央，等「轮到你了」。';
      input.guard(false);
      practiceWalk = null;
      clearRecognitionFeedback();
      // BodyCamera owns the leg-status label; it may not change when the
      // entry gate changes. Do not erase it on an unrelated readiness update.
      if(cameraMode==='hand')cameraHands.textContent = '';
      pinchMeter.style.setProperty('--pinch', '0');
    }
    if (practice) showPracticePrompt();
    if(cameraCheck.open)showCheckTracking(tracked);
  }
  const rawTracking=(tracked:boolean)=>updateTracking(entryGate.setTracking(tracked));
  if(cameraCheck.open)completeCameraEntry=()=>updateTracking(entryGate.enter());
  updateTracking(false);
  cameraHands.textContent = '';
  pinchMeter.style.setProperty('--pinch', '0');

  const cameraEnded = () => {
    if (!isCurrent()) return;
    if(cameraCheck.open) {
      stopCamera();
      inputReady=false;
      game.setInputReady(false);
      cameraPreview.hidden=true;
      showCheckError('摄像头连接已断开。接好后重试，或改用键盘 / 触屏开打。');
      return;
    }
    if (practice) {
      stopCamera();
      inputReady = false;game.setInputReady(false);practiceLanding=false;
      cameraPreview.hidden = trainingCameraSlot.hidden = true;
      trainingCamera.textContent = '重新开启摄像头';
      showPracticePrompt();
      return;
    }
    // A disconnected camera must not silently resume the enemy and timer
    // with keyboard controls the player has not chosen.
    updateTracking(false);
    stopCamera();
    showCameraDisconnected('摄像头连接已断开');
    inputFeedback('摄像头已断开，战斗已暂停', 'status');
  };

  const dispose = cameraMode === 'hand'
    ? await (await import('./HandCamera')).startHandCamera(video, overlay, safeInput, rawTracking, (progress) => {
        if(!isCurrent())return;
        pinchMeter.style.setProperty('--pinch', progress.toFixed(2));
        if (!practice || !showingDemo) game.setPlayerPreparation(progress);
        if (inputReady) cameraStatus.textContent = progress >= 1 ? '双手格挡中' : progress > 0 ? '捏合已识别' : '已识别到手部';
      }, cameraEnded, (hands) => {
        if(!isCurrent())return;
        const label = (sample?: HandSample) => !sample ? '未稳定'
          : sample.pose === 'pinch' ? '捏合' : sample.pose === 'open' ? '张开'
          : sample.pose === 'uncertain' ? '看不清' : sample.pose ? '未张开' : sample.pinch < 0.38 ? '捏合' : '张开';
        const status = `左手${label(hands.left)} · 右手${label(hands.right)}`;
        if (cameraHands.textContent !== status) cameraHands.textContent = status;
        if (practice && trainingHandStatus.textContent !== status) trainingHandStatus.textContent = status;
      },isCurrent)
    : await (await import('./BodyCamera')).startBodyCamera(video, overlay, safeGame, rawTracking, safeInput.guard, event => {
        if(!isCurrent())return true;
        if (!practice) return false;
        const action = bodyLessonAction(event);
        if (!action || showingDemo || practicePassed || !inputReady || practiceLanding) return true;
        if(drillActive()){
          if(!drillReady()||drill!.phase!=='cue')return true;
          if(event.type!=='attack'||action!==drill!.action){
            if(action===drill!.action)game.practiceDefense(action);
            recordPractice(action);return true;
          }
          const current=drill, index=drill!.index;
          if(game.practiceStrike(event,damage=>{
            practiceLanding=false;
            if(drill!==current||drill?.index!==index)return;
            const actual=Math.min(practiceHp||60,damage);if(!practiceHp)practiceHp=60;practiceHp-=actual;
            targetHp.textContent=`训练靶 ${practiceHp} / 60`;stageResult.textContent=`命中训练靶 -${actual}`;
          })){
            practiceLanding=true;recordPractice(action);
          }
          return true;
        }
        if (event.type !== 'attack' || action !== lesson()[0]) {
          if (action === lesson()[0]) game.practiceDefense(action);
          recordPractice(action);
          return true;
        }
        if (!practiceHp) {
          practiceHp = 60;
          targetHp.textContent = '训练靶 60 / 60';
        }
        if (game.practiceStrike(event, damage => {
          practiceLanding = false;
          const actual = Math.min(practiceHp, damage);
          practiceHp -= actual;
          targetHp.textContent = `训练靶 ${practiceHp} / 60`;
          stageResult.textContent = `命中！训练靶 -${actual}${practiceHp ? '' : ' · 再练会重置靶子'}`;
          recordPractice(action);
          practiceResult.textContent = `✓ 「${lesson()[1]}」命中训练靶，扣 ${actual} 点`;
        })) {
          practiceLanding = true;
          stageResult.textContent = '动作已识别，正在判定训练靶命中…';
          showPracticePrompt();
        } else stageResult.textContent = '上一招还没收完。回到准备姿势，再做一次。';
        return true;
      }, status => {
        if(!isCurrent())return;
        const text = status==='disabled'?'上半身跟随 · 腿招关闭':status === 'ready' ? '腿脚就绪 · 前踢 16 / 抬膝 14'
          : status === 'stand' ? '双脚着地，站稳一下' : '退后一点，让双膝和鞋都入镜';
        cameraHands.textContent = text;
        if (practice) trainingBodyStatus.textContent = text;
        if(cameraCheck.open&&isCurrent()&&cameraCheck.dataset.mode===cameraMode){
          checkLegStatus=status;
          checkLegMessage=status==='disabled'?'不需要髋部或腿脚入镜。':status==='ready'?'双脚就绪：腿招和体感走动可用。'
            :status==='stand'?'已看到双脚，把双脚放回地面，站稳片刻。':'脚没入镜或没拍清：后退一步，让双膝和鞋都进入画面。也可直接开打，暂时不用腿招。';
          showCheckTracking(inputReady);
        }
      }, cameraMode==='upper'?'upper':'full', framing=>{
        if(!isCurrent())return;
        entryFraming=framing;
        if(cameraCheck.open&&cameraCheck.dataset.mode===cameraMode)checkFraming=framing;
        const ready=entryGate.setFraming(framing.ready);
        if(ready!==inputReady||!ready&&entryGate.waitingForFirstFraming)updateTracking(ready);
        if(cameraCheck.open&&cameraCheck.dataset.mode===cameraMode){
          showCheckTracking(inputReady);
        }else if(framing.reason==='unstable-subject'){
          cameraStatus.textContent=framing.text;
          if(!inputReady)trackingWait.textContent='战斗暂停 · '+framing.text;
          if(practice&&!showingDemo)trainingBodyStatus.textContent=framing.text;
        }else if(framing.reason!=='ready'){
          cameraStatus.textContent=framing.text;
          if(!inputReady&&!framing.ready)trackingWait.textContent='战斗暂停 · '+framing.text;
          if(practice&&!showingDemo)trainingBodyStatus.textContent=framing.text;
        }else if(framing.ready&&inputReady){
          cameraStatus.textContent='已识别到身体';
          if(practice&&!showingDemo)trainingBodyStatus.textContent=cameraHands.textContent??'';
        }
      },isCurrent,()=>{
        if(!isCurrent())return;
        entryFraming=undefined;
        if(cameraCheck.open&&cameraCheck.dataset.mode===cameraMode)checkFraming=undefined;
        entryGate.invalidate();
        updateTracking(false);
      },()=>inputReady);
  if (!isCurrent() || !stillActive()) {
    dispose();
    if(isCurrent())stopCamera();
    else currentStream.getTracks().forEach(track=>track.stop());
    throw new Error('摄像头连接已结束');
  }

  closeCameraInput = dispose;
  for (const track of stream.getVideoTracks()) track.addEventListener('ended', cameraEnded, { once: true });
}

async function start(selected: Mode, button: HTMLButtonElement): Promise<void> {
  const labelNode = button.firstElementChild ?? button;
  const label = [...labelNode.childNodes];
  startError.textContent = '';
  trainingEntry.disabled = walkEntry.disabled = true;
  startButtons.forEach((control) => { control.disabled = true; });
  labelNode.textContent = selected === 'touch' ? '进入擂台…' : '正在启动摄像头…';
  try {
    if (!rendering) throw new Error('当前浏览器无法打开 3D 擂台');
    const chosen=selected==='touch'?selected:await runCameraCheck(selected);
    if(!chosen)return;
    applyRoundMode(chosen);
    intro.hidden = true;
    actionPanel.hidden = false;
    button.blur();
    await game.startGame();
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
    trainingEntry.disabled = walkEntry.disabled = false;
    startButtons.forEach((control) => { control.disabled = false; });
    labelNode.replaceChildren(...label);
  }
}

for (const button of startButtons) {
  button.addEventListener('click', () => { voice.unlock(); void start(button.dataset.mode as Mode, button); });
}
const backToChapters = () => {
  const at = game.activeWorldStage;
  releaseFightWalk();
  useTouch();
  game.returnToMenu();
  if (at !== undefined) openWorld(at);
};
walkEntry.addEventListener('click', () => openWorld());
const checkInMap = element<HTMLDialogElement>('check-in-map');
element('open-check-in').addEventListener('click', () => checkInMap.showModal());
const saveFile=element<HTMLInputElement>('save-file'),saveStatus=element('save-status');
const saveConfirm=element('save-confirm');
const RESTORED='fat-fighter.check-in.restore-notice';
let pendingSave:{progress:Progress;original:string|null}|undefined;
let importTicket=0;
function clearPendingSave():void { pendingSave=undefined;saveConfirm.hidden=true; }
element('save-export').addEventListener('click',()=>{
  const progress=game.campaignProgress;
  const file=new Blob([encodeBackup(progress)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(file),link=document.createElement('a');
  link.href=url;
  link.download=`肥宅格斗-进度-${checkInTotal(progress)}关-${new Date().toISOString().slice(0,10)}.json`;
  document.body.append(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1500);
  saveStatus.textContent='备份已请求下载，保存好 JSON 文件。';
});
element('save-pick').addEventListener('click',()=>{clearPendingSave();saveFile.value='';saveFile.click();});
saveFile.addEventListener('change',async()=>{
  const id=++importTicket;
  clearPendingSave();
  const file=saveFile.files?.[0];
  if(!file)return;
  try {
    if(file.size>MAX_BACKUP_BYTES)throw Error('备份文件过大。请选游戏导出的 JSON 文件。');
    const progress=decodeBackup(await file.text());
    if(id!==importTicket||!checkInMap.open)return;
    const original=localStorage.getItem(activeCampaignKey());
    const current=readProgress(original),from=checkInTotal(current),to=checkInTotal(progress);
    const fromDays=current.habit?.days.length??0,toDays=progress.habit?.days.length??0;
    pendingSave={progress,original};
    element('save-summary').textContent=`当前已通关 ${from} 关，备份已通关 ${to} 关。日常打卡：当前 ${fromDays} 天，备份 ${toDays} 天。${to<from || toDays<fromDays?'确认后会减少当前进度。':'确认后用备份替换本机通关记录、印章和造型。'}`;
    saveStatus.textContent='请先核对进度，确认前不会改动当前进度。';
    saveConfirm.hidden=false;
  } catch(error) {
    if(id===importTicket&&checkInMap.open)saveStatus.textContent=error instanceof Error?error.message:'备份无法读取。';
  }
});
element('save-cancel').addEventListener('click',()=>{clearPendingSave();saveStatus.textContent='已取消，当前进度没有改动。';});
element('save-apply').addEventListener('click',()=>{
  if(!pendingSave||!checkInMap.open)return;
  const {progress,original}=pendingSave;
  try {
    if(localStorage.getItem(activeCampaignKey())!==original) {
      clearPendingSave();
      saveStatus.textContent='另一标签页的进度已更新。请刷新后重新选备份。';
      return;
    }
    localStorage.setItem(activeCampaignKey(),JSON.stringify({...progress,version:SAVE_VERSION}));
    try { sessionStorage.setItem(profileStorageKey(RESTORED),String(checkInTotal(progress))); } catch { /* Optional notice. */ }
    location.reload();
  } catch {
    saveStatus.textContent='浏览器不允许保存，未能恢复进度。';
  }
});
checkInMap.addEventListener('close',()=>{importTicket++;clearPendingSave();});

element('view-look').addEventListener('click', () => game.showSavedLook());
element('mirror-continue').addEventListener('click', () => game.continueFromMirror());
element('back-chapters').addEventListener('click', backToChapters);
element('defeat-menu').addEventListener('click', backToChapters);
element('fight-back').addEventListener('click', backToChapters);
document.querySelectorAll<HTMLButtonElement>('button[data-look]').forEach((button) => {
  const look = button.dataset.look as Look;
  if (Object.prototype.hasOwnProperty.call(LOOKS, look)) button.addEventListener('click', () => game.chooseLook(look));
});
restart.addEventListener('click', () => {
  voice.unlock();
  restart.blur();
  void game.restart();
});
function showCameraDisconnected(message:string):void {
  cameraStatus.textContent=message;
  cameraHands.textContent='';
  cameraPreview.hidden=true;
  trackingWait.hidden=false;
  trackingWait.textContent='战斗暂停 · '+message+'，请重连或改用键盘 / 触屏';
  reconnectCamera.hidden=false;
  reconnectCamera.disabled=false;
}
reconnectCamera.addEventListener('click',async()=>{
  const chosen=mode;
  if(chosen==='touch'||practice||root.dataset.phase!=='fight'||reconnectCamera.disabled)return;
  stopCamera();
  reconnectCamera.disabled=true;
  cameraStatus.textContent='正在重新连接摄像头…';
  const active=()=>mode===chosen&&!practice&&root.dataset.phase==='fight';
  try{
    await startCamera(chosen,active);
    if(!active()||!stream)return;
    cameraPreview.hidden=false;
    reconnectCamera.hidden=true;
  }catch(error){
    if(active()){
      stopCamera();
      inputReady=false;game.setInputReady(false);
      showCameraDisconnected(cameraErrorText(error));
    }
  }finally{reconnectCamera.disabled=false;}
});
element('switch-touch').addEventListener('click', () => {
  useTouch();
  inputFeedback('已切换至键盘 / 触屏', 'status');
});
trainingEntry.addEventListener('click', () => openTraining());
element('open-body-training').addEventListener('click', () => openTraining('body'));
practiceAgain.addEventListener('click', () => {
  if (!bodyPractice() || showingDemo || practiceLanding || !inputReady) return;
  practicePassed = false;
  practiceResult.hidden = true;
  if (!practiceHp) { practiceHp = 60; targetHp.textContent = '训练靶 60 / 60'; }
  stageResult.textContent = '收回到准备姿势，等你再出招。';
  showPracticePrompt();
});
element('practice-enter-fight').addEventListener('click', () => {
  if (!bodyPractice() || cameraPending) return;
  const selected = trainingMode==='upper'?'upper':'body';
  const button = startButtons.find(b => b.dataset.mode === selected);
  if (!button) return;
  closeTraining();
  element<HTMLSelectElement>('chapter-select').value = '0';
  voice.unlock();
  void start(selected,button);
});
element('training-exit').addEventListener('click', closeTraining);
for (const button of trainingModes) {
  button.addEventListener('click', () => pickTrainingMode(button.dataset.trainingMode as TrainingMode));
}
trainingCamera.addEventListener('click', () => { void enableTrainingCamera(); });
practiceNext.addEventListener('click', () => selectLesson((practiceStep + 1) % LESSONS[trainingMode].length));
practiceReplay.addEventListener('click', demonstratePracticeMove);
bindTouchInput(touchPad, input, () => !audioDialog.open && mode === 'touch' && (practice ? !showingDemo : isFighting()));
element('audio-open').addEventListener('click', () => {
  game.setAudioPause(audioDialog.open);
  if (audioDialog.open) releaseFightWalk();
});
audioDialog.addEventListener('close', () => game.setAudioPause(audioDialog.open));
root.addEventListener('click', e => {
  if (!(e.target instanceof Element)) return;
  const button=e.target.closest('button:not([disabled])');
  if (button?.closest('#intro-screen, .top-nav, #check-in-map, #account-dialog, #victory-screen') &&
    !button.matches('[data-habit-claim], [data-hero-choice], #voice-toggle')) audio.play('click',.65);
});
// Keyboard and on-screen walk controls work in every fight input mode.
const walkKeys=new Set<string>();
const walkPointers=new Map<number,-1|1>();
const fightWalkButtons=[...document.querySelectorAll<HTMLButtonElement>('[data-fight-step]')];
function syncFightWalk():void {
  const direction=Math.sign(Number(walkKeys.has('KeyD'))-Number(walkKeys.has('KeyA'))
    +[...walkPointers.values()].reduce<number>((x,y)=>x+y,0)) as -1|0|1;
  game.setPlayerWalk(isFighting()&&!practice&&!audioDialog.open?direction:0);
  for(const b of fightWalkButtons)b.dataset.held=String(direction!==0 && direction===Number(b.dataset.fightStep));
}
function releaseFightWalk():void {
  walkKeys.clear();walkPointers.clear();syncFightWalk();
}
window.addEventListener('keydown',e=>{
  if (!isFighting() || practice || audioDialog.open || (e.code!=='KeyA'&&e.code!=='KeyD') || e.altKey||e.ctrlKey||e.metaKey
      || (e.target instanceof Element && e.target.closest('select,input,textarea,[contenteditable]'))) return;
  e.preventDefault();walkKeys.add(e.code);syncFightWalk();
});
window.addEventListener('keyup',e=>{ if(walkKeys.delete(e.code))syncFightWalk(); });
window.addEventListener('blur',releaseFightWalk);
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseFightWalk();});
for(const b of fightWalkButtons){
  b.addEventListener('pointerdown',e=>{
    if(e.button!==0 || !isFighting() || audioDialog.open)return;
    e.preventDefault();b.setPointerCapture(e.pointerId);
    walkPointers.set(e.pointerId,Number(b.dataset.fightStep) as -1|1);syncFightWalk();
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])
    b.addEventListener(type,e=>{walkPointers.delete((e as PointerEvent).pointerId);syncFightWalk();});
}

window.addEventListener('pagehide', () => {
  if(cameraCancel)cameraCancel();
  if (practice) closeTraining();
  else if (stream) useTouch();
});

bindResponsiveLayout(root,()=>{ if(rendering)arena.resize(); });

try {
  arena.init();
  game.init();
  readHero();
  void prepareBlenderHeroes().then(count=>{ root.dataset.blenderHeroes=String(count); });
  bindAccountGate(() => { game.refreshProfile(); readHero(); }, () => {
    try {
      const restoreKey = profileStorageKey(RESTORED);
      const restored = sessionStorage.getItem(restoreKey);
      if (restored !== null && !root.querySelector('dialog[open]') && !intro.hidden) {
        sessionStorage.removeItem(restoreKey);
        checkInMap.showModal();
        saveStatus.textContent = `进度已恢复：${restored} / 21 关。`;
      }
    } catch { /* Private browsing. */ }
  });
  rendering = true;
  requestAnimationFrame(render);
} catch (err) {
  console.error(err);
  startError.textContent = '3D 擂台启动失败，请用支持 WebGL 的浏览器打开。';
}
