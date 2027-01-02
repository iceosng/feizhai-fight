import './pose-lab.css';
import type { GameEvent, JointName } from '../../core/types';
import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { Arena } from './Arena';
import type { PoseProfile } from './PoseProfile';
import { BodyPosePipeline } from './BodyPosePipeline';
import { upperArmDiagnosticText, upperArmDiagnosticHint } from './PoseArmDiagnostics';
import { ProjectedArmTracker } from './ProjectedArmTracker';
import { ValidationCollection,GUIDED_CUES,GUIDED_END,guidedCue } from './ValidationCollection';
import { PersonalCalibrationSession, PERSONAL_ACTIONS, type Metrics } from './PersonalCalibrationSession';
import { drawPoseSkeleton } from './PoseSkeleton';
import { openPoseCapture, type CaptureFrame, type PoseModelQuality } from './PoseCapture';
import {
  decodeReplay, encodePoints, encodeHandIndex, EXPECTED, frameSample, isLegAction, MAX_REPLAY_BYTES, MAX_REPLAY_FRAMES, MAX_REPLAY_MS,
  syntheticReplay, type ActionAnnotation, type Expected, type PoseReplay
} from './PoseReplays';
import { PlayerFighter } from './fighters/PlayerFighter';
import { PoseCalibration, CALIBRATION_MS, CALIBRATION_STEPS, type CalibrationPhase } from './PoseCalibration';

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const camera=el<HTMLButtonElement>('camera'),record=el<HTMLButtonElement>('record'),save=el<HTMLButtonElement>('export');
const video=el<HTMLVideoElement>('video'),skeleton=el<HTMLCanvasElement>('skeleton'),ctx=skeleton.getContext('2d')!;
const selectProfile=el<HTMLSelectElement>('profile');
const selectQuality=el<HTMLSelectElement>('pose-quality');
let captureModel:{poseQuality:PoseModelQuality;poseDelegate:'GPU'|'CPU'}|undefined;
let profile:PoseProfile='full';
const expected=el<HTMLSelectElement>('expected'), file=el<HTMLInputElement>('file'), empty=el('video-empty');
const play=el<HTMLButtonElement>('play'), seek=el<HTMLInputElement>('seek'), status=el('status'), events=el('events');
const clock=el<HTMLOutputElement>('time'), analysis=el('analysis');
const types:Record<string,string>={...EXPECTED,uppercut_left:'左上勾拳',uppercut_right:'右上勾拳',
  hook_left:'左摆拳',hook_right:'右摆拳',knee_left:'左抬膝',knee_right:'右抬膝',stab:'双手前推',
  slash_left:'左手斜挥',slash_right:'右手斜挥',jump:'跳跃闪避'};
const kinds=(e:GameEvent)=>e.name==='dodge'?(`闪避 · ${e.payload.direction==='left'?'左':e.payload.direction==='right'?'右':'下'}`):types[e.name]??e.name;
const cut=(t:number)=> (t/1000).toFixed(2);
const known=(sample:PoseSample|null,name:JointName)=>{
  const c=sample?.joints[name]?.confidence;
  return typeof c==='number'&&Number.isFinite(c)?Math.round(c*100)+'%':'—';
};
let stream:MediaStream|undefined, closeCapture:(()=>void)|undefined, generation=0;
let active:'offline'|'loading'|'live'|'replay'='offline';
let pipeline=new BodyPosePipeline(), fighter:PlayerFighter|undefined, arena:Arena|undefined;
let recording:PoseReplay|undefined, clip:PoseReplay|undefined;
let recordedAt=0, frameIndex=-1, desired=0, playing=false, speed=1;
let liveOrigin=0, previousCapture=NaN, captureGap=0, lastInference=0, seenEvent=new Map<string,number>();
let lastAnnotation='',lastDiag=0,lastRendered=0;
const mappedPreview=el<HTMLInputElement>('mapped-preview');
let mappedAction='';
const currentEventNames = new Set<string>();
const trajectoryToggle=el<HTMLInputElement>('trajectory-test');
const trajectory=new ProjectedArmTracker();
let trajectoryCount=0;
const markAction=el<HTMLSelectElement>('mark-action'),markButton=el<HTMLButtonElement>('mark-action-peak'),markUndo=el<HTMLButtonElement>('mark-undo'),markNegative=el<HTMLInputElement>('mark-negative');
const markComplete=el<HTMLInputElement>('mark-complete'),markAll=el<HTMLInputElement>('mark-all-events');
const guidedStart=el<HTMLButtonElement>('guided-record'),guidedText=el('guided-cue'),cueSeek=el<HTMLButtonElement>('cue-seek');
const studyAdd=el<HTMLButtonElement>('study-add'),studyExport=el<HTMLButtonElement>('study-export'),studyReset=el<HTMLButtonElement>('study-reset'),studyStatus=el('study-status');
let study=new ValidationCollection(),guided=false;
function studyUI(){
  studyAdd.disabled=active!=='replay'||playing||clip?.kind!=='camera'||!clip.reviewedAllEvents||profile!==(clip.profile??'full');
  studyExport.disabled=studyReset.disabled=study.size===0;
  const cards=[];
  for(const p of ['upper','full'] as const){
    const d=document.createElement('div'),head=document.createElement('strong'),data=study.summary(p);
    head.textContent=`${p==='upper'?'上半身':'全身'}：${data.clips} 段`;
    d.append(head);
    const details=document.createElement('p');
    details.textContent=Object.entries(data.counts).map(([a,n])=>`${a==='none'?'无攻击片段':EXPECTED[a as Expected]} ${n}`).join(' · ');
    d.append(details);cards.push(d);
  }
  el('study-progress').replaceChildren(...cards);
}
studyAdd.addEventListener('click',()=>{
  if(!clip||active!=='replay'||playing||profile!==(clip.profile??'full'))return;
  try{study.add(clip);studyStatus.textContent=`已加入本批，共 ${study.size} 段。请重新录制下一段。`;}
  catch(e){studyStatus.textContent=e instanceof Error?e.message:'加入失败。';}
  studyUI();
});
studyExport.addEventListener('click',()=>{
  if(!study.size)return;
  const blob=new Blob([JSON.stringify(study.export())],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='肥宅格斗-真人验收批次-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  studyStatus.textContent='已请求下载本批关键点。确认文件已保存后可清空，再采下一位。';
});
studyReset.addEventListener('click',()=>{study=new ValidationCollection();studyStatus.textContent='本批已清空。请确认上一批已保存。';studyUI();});
cueSeek.addEventListener('click',()=>{
  if(!clip||active!=='replay'||!clip.cueMs?.length)return;
  const next=clip.cueMs.find(t=>t>desired+50)??clip.cueMs[0];jumpTo(next);
});
const attackLabel=(action:string)=>/^(punch_|hook_|uppercut_|slash_|kick_|knee_|stab$)/.test(action);
let personalSession=new PersonalCalibrationSession();
const personalTrain=el<HTMLButtonElement>('personal-train'),personalTest=el<HTMLButtonElement>('personal-test'),
  personalReset=el<HTMLButtonElement>('personal-reset'),personalExport=el<HTMLButtonElement>('personal-export'),personalStatus=el('personal-status');
const formatRate=(n:number|null)=>n===null?'—':(n*100).toFixed(1)+'%';
const formatMetrics=(m:Metrics)=>`正确 ${m.tp} / 误触发 ${m.fp} / 漏招 ${m.fn} · 精确率 ${formatRate(m.precision)} · 召回率 ${formatRate(m.recall)} · F1 ${formatRate(m.f1)}`;
function personalUI(){
  el('personal-calibration').hidden=profile!=='upper';
  if(profile!=='upper')return;
  const s=personalSession.summary,r=personalSession.report();
  const ready=active==='replay'&&!playing&&clip?.kind==='camera'&&clip.profile==='upper'&&clip.poseQuality!=='full'&&!!(clip.reviewedNoAttack||clip.reviewedAllAttacks);
  personalTrain.disabled=!ready||s.locked;
  personalTest.disabled=!ready||!s.ready;
  personalReset.disabled=!s.trainingClips&&!r.clips;
  personalExport.disabled=!s.trainingClips;
  el('personal-guide').textContent=clip?.poseQuality==='full'&&active==='replay'?'Full 为对照实验，个人学习请录制 Lite 模型。':s.locked?'模型已冻结。只接受未使用过的新录像；重新学习需清空本轮。':
    `已学习 ${s.trainingClips} 段 · 未匹配标记 ${s.missedTrainingMarks} 次 · 左/右负例 ${s.negativeCandidates.left}/${s.negativeCandidates.right} · ${s.ready?'可开始测试（未训练的动作仍可能漏招）':'双手各至少两种动作，每种至少2个候选。'}`;
  const card=(title:string,detail:string)=>{
    const d=document.createElement('div'),b=document.createElement('strong'),p=document.createElement('p');
    b.textContent=title;p.textContent=detail;d.append(b,p);return d;
  };
  el('personal-coverage').replaceChildren(...PERSONAL_ACTIONS.map(a=>card(EXPECTED[a],`已学习 ${s.trained[a]} 个候选`)));
  const result=el('personal-result');result.replaceChildren();
  if(r.clips){
    result.append(card(`独立录像 ${r.clips} 段 · 标注动作 ${r.expected} 次`,
      `可用姿态帧 ${r.usableFrames}/${r.freshFrames} · 轨迹覆盖 ${r.candidateCoverage}/${r.expected} · 不确定而弃权 ${r.abstained} 次 · 无攻击片段通过：实验 ${r.negativePassed}/${r.negativeClips}，游戏 ${r.baselineNegativePassed}/${r.negativeClips}（低质量负例 ${r.negativeLowQuality} 段不算通过）`),
      card('当前游戏判招',formatMetrics(r.baseline)),card('个人学习实验',formatMetrics(r.model)));
    const grid=document.createElement('div');grid.className='personal-grid';
    grid.append(...PERSONAL_ACTIONS.map(a=>card(EXPECTED[a],`目标 ${r.perAction[a].expected} 次 · 游戏 F1 ${formatRate(r.perAction[a].baseline.f1)} / 个人 F1 ${formatRate(r.perAction[a].model.f1)}`)));
    result.append(grid);
  }
}
function usePersonal(train:boolean){
  if(!clip||active!=='replay'||playing||profile!=='upper')return;
  try{
    if(train){
      const result=personalSession.train(clip);
      personalStatus.textContent=`本段加入学习：${result.learned} 个动作、${result.negative} 个负例；${result.missed} 个标记没有匹配到轨迹。另录一段再测试。`;
    }else{
      personalSession.evaluate(clip);
      personalStatus.textContent='独立录像已测试。模型已冻结，结果是同一玩家的实验对照。';
    }
  }catch(e){personalStatus.textContent=e instanceof Error?e.message:'本段录像无法用于实验。';}
  personalUI();
}
personalTrain.addEventListener('click',()=>usePersonal(true));
personalTest.addEventListener('click',()=>usePersonal(false));
personalReset.addEventListener('click',()=>{personalSession=new PersonalCalibrationSession();personalStatus.textContent='本次模型、样本指纹和统计已清空。请重新录制和标注。';personalUI();});
personalExport.addEventListener('click',()=>{
  const blob=new Blob([JSON.stringify({format:'feizhai-personal-attack-study-v1',scope:'upper-only, same-person separate clips, experimental',training:personalSession.summary,test:personalSession.report()},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='肥宅格斗-个人学习实验统计.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
const getEnd=()=>clip?.frames[clip.frames.length-1]?.t??0;
const timeStamp=(index:number)=>clip?.frames[index]?.t??0;

const calStart=el<HTMLButtonElement>('cal-start'),calCancel=el<HTMLButtonElement>('cal-cancel');
const calExport=el<HTMLButtonElement>('cal-export'),calStatus=el('cal-status'),calResult=el('cal-result');
const calProgress=el<HTMLProgressElement>('cal-progress');
let calibration=new PoseCalibration(profile),calIndex=0,calPhase:CalibrationPhase|null=null,calAt=0,calLastUI=0;
const calNames={guard:'静止',left:'左直拳',right:'右直拳'} as const;
const calGuide={guard:'双手自然收在胸前，保持身体与手腕静止 3 秒。',left:'5 秒内轻轻做几次左直拳，出拳后收回，右手保持稳定。',right:'5 秒内轻轻做几次右直拳，出拳后收回，左手保持稳定。'} as const;
function calUI(){
  calStart.disabled=active!=='live'||!!recording||!!calPhase;
  calCancel.hidden=calIndex===0&&!calPhase||calIndex===3;
  calProgress.hidden=!calPhase;
  calExport.disabled=calIndex!==3;
  calStart.textContent=calIndex===3?'重新检测':`开始${calNames[CALIBRATION_STEPS[calIndex]]}检测`;
}
function calReset(message:string){
  calibration.end();calibration=new PoseCalibration(profile);calIndex=0;calPhase=null;
  calResult.hidden=true;calResult.replaceChildren();calStatus.textContent=message;calProgress.value=0;calUI();
}
function calReport(){
  const data=calibration.summary();
  const card=(title:string,lines:string[])=>{
    const section=document.createElement('div'),heading=document.createElement('strong');heading.textContent=title;section.append(heading);
    for(const line of lines){const p=document.createElement('p');p.textContent=line;section.append(p);}
    return section;
  };
  const f=(v:number|null)=>v===null?'—':v.toFixed(2);
  calResult.replaceChildren(...CALIBRATION_STEPS.map(phase=>{
    const v=data.phases[phase];
    return card(calNames[phase],[`有效 ${v.valid}/${v.fresh} 帧 · ${Math.round(v.ratio*100)}% · 连续时长 ${v.seconds.toFixed(1)}s`,
      v.sufficient?'样本够用':!v.stable?'身体尺度波动较大，保持距离与朝向重测。':'有效帧不足或捕捉间隔过长，检查光线、入镜和帧率。']);
  }),...(['left','right'] as const).map(side=>{
    const a=data.arms[side];
    const tip=a.quality==='insufficient'?'不可判断：先收足静止和该侧出拳样本。':a.quality==='separated'?'本轮动作与静止信号可区分，仍需回放验证判招。':'本轮静止噪声与动作重叠，先检查站位、遮挡，轻做完整动作再测。';
    return card(`${side==='left'?'左':'右'}手腕 · ${data.profile==='full'?'躯干长':'肩宽'}/秒`,[
      `屏幕平面速度：静止 P95 ${f(a.noiseXY)} / 出拳 P85 ${f(a.motionXY)}`,
      `估计深度速度：静止 P95 ${f(a.noiseDepth)} / 出拳 P85 ${f(a.motionDepth)}`,
      `二维肘角：静止中位 ${f(a.guardAngle)}° / 出拳 P85 ${f(a.punchAngle)}°`,tip]);
  }));
  calResult.hidden=false;
}
function calCapture(f:CaptureFrame){
  if(!calPhase)return;
  const elapsed=f.now-calAt;
  if(elapsed<0)return;
  if(elapsed<CALIBRATION_MS[calPhase])calibration.observe(f.failed?null:f.sample,f.fresh,f.width/Math.max(1,f.height));
  if(elapsed>=CALIBRATION_MS[calPhase]){
    calibration.end();calPhase=null;calIndex++;
    calProgress.value=1;
    if(calIndex===3){calStatus.textContent='检测结束。下方结果只用于诊断，不会写入识别设置。';calReport();}
    else calStatus.textContent=`准备好后，点击下一阶段。${calGuide[CALIBRATION_STEPS[calIndex]]}`;
    ui();return;
  }
  if(f.now-calLastUI>=100){
    calLastUI=f.now;calProgress.value=Math.max(0,elapsed/CALIBRATION_MS[calPhase]);
    calStatus.textContent=`${calGuide[calPhase]} 剩余 ${((CALIBRATION_MS[calPhase]-elapsed)/1000).toFixed(1)} 秒`;
  }
}
calStart.addEventListener('click',()=>{
  if(active!=='live'||recording||calPhase)return;
  if(calIndex===3)calReset('开始新的检测。');
  calPhase=CALIBRATION_STEPS[calIndex];calibration.begin(calPhase);
  calAt=performance.now();calLastUI=calAt;calProgress.value=0;
  calStatus.textContent=calGuide[calPhase];ui();
});
calCancel.addEventListener('click',()=>{calReset('已取消检测。可以重新开始。');ui();});
calExport.addEventListener('click',()=>{
  if(calIndex!==3)return;
  const blob=new Blob([JSON.stringify(calibration.summary(),null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='肥宅格斗-摄像头信号诊断.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});

function setStatus(msg:string){status.textContent=msg;}
function resetRun(){
  pipeline=new BodyPosePipeline(profile);
  trajectory.reset();trajectoryCount=0;el('trajectory-result').textContent='尚未观察到完整候选轨迹。';
  fighter?.reset();
  previousCapture=NaN;captureGap=0;lastInference=0;lastDiag=0;
  currentEventNames.clear();seenEvent.clear();events.replaceChildren();
  el('event-empty').hidden=false;
  lastAnnotation='';mappedAction='';
}
function startup(){
  try{
    arena=new Arena(el('avatar'),el('fx'));
    arena.init();
    fighter=new PlayerFighter();
    fighter.init(arena.scene);
    new ResizeObserver(()=>arena?.resize()).observe(el('avatar'));
  }catch{
    arena=undefined;fighter=undefined;
    el('rig-meta').textContent='此浏览器的 3D 预览不可用，仍可对照骨架和判招。';
  }
}
function drawAvatar(dt:number){
  if(!arena||!fighter)return;
  fighter.update(dt,true,mappedPreview.checked);
  fighter.model.position.x+=1.65;
  arena.positionShadows(fighter.model.position);
  arena.render(dt);
}
function setProfile(value:PoseProfile){
  profile=value;selectProfile.value=value;
  const picked=expected.value;
  expected.replaceChildren(...Object.entries(EXPECTED)
    .filter(([name])=>value==='full'||!isLegAction(name))
    .map(([name,label])=>new Option(label,name)));
  expected.value=[...expected.options].some(o=>o.value===picked)?picked:'none';
  markAction.replaceChildren(...Object.entries(EXPECTED).filter(([name])=>name!=='none'&&(value==='full'||!isLegAction(name))).map(([name,label])=>new Option(label,name)));
  el('profile-guide').textContent=value==='upper'?'半身独立判招：看脸、双肩、手肘和手腕。不读取髋腿。':'全身独立判招：髋部用于稳定身体坐标；腿招需双脚入镜。';
}
function ui(){
  selectProfile.disabled=!!recording||!!calPhase||active==='loading';
  selectQuality.disabled=active==='live'||active==='loading';
  camera.textContent=active==='loading'?'取消连接':active==='live'?'关闭摄像头':'开启摄像头';
  record.disabled=active!=='live'||!!calPhase;
  guidedStart.disabled=active!=='live'||!!calPhase||!!recording;
  record.textContent=recording?'结束录制':'录制关键点';
  expected.disabled=!!recording||active==='replay';
  save.disabled=!!recording||!clip;
  el('view-record').hidden=!clip||!!recording||active==='replay';
  play.textContent=playing?'暂停':'播放';
  el('playback').hidden=active!=='replay';
  el<HTMLButtonElement>('previous').disabled=frameIndex<=0;
  el<HTMLButtonElement>('next').disabled=!clip||frameIndex>=clip.frames.length-1;
  calUI();
  el('trajectory-review').hidden=profile!=='upper';
  const reviewing=active==='replay'&&clip?.kind==='camera'&&profile===(clip.profile??'full');
  el('review-actions').hidden=!reviewing;
  markButton.disabled=!reviewing||playing||(clip?.annotations?.length??0)>=200;
  markUndo.disabled=!reviewing||!clip?.annotations?.length||playing;
  markNegative.disabled=!reviewing||playing||!!clip?.annotations?.some(a=>attackLabel(a.action));
  markNegative.checked=!!clip?.reviewedNoAttack;
  markComplete.checked=!!clip?.reviewedAllAttacks;
  markAll.checked=!!clip?.reviewedAllEvents;
  markAll.disabled=!reviewing||playing;
  cueSeek.hidden=!reviewing||!clip?.cueMs?.length;
  cueSeek.disabled=playing;
  markComplete.disabled=!reviewing||playing||!clip?.annotations?.some(a=>attackLabel(a.action));
  if(reviewing&&clip?.annotations?.some(a=>a.at===timeStamp(frameIndex)&&a.action===markAction.value))markButton.disabled=true;
  el('mark-list').textContent=clip?.annotations?.map(a=>`${cut(a.at)}s ${EXPECTED[a.action]}`).join(' · ')||'没有手工标注。';
  personalUI();studyUI();
}
function finishRecord(quiet=false){
  if(!recording)return;
  if(recording.frames.length>=2){
    clip=recording;
    if(clip.cueMs)clip.cueMs=clip.cueMs.filter(t=>t<=getEnd());
    if(!quiet)setStatus(`录制完成：${clip.frames.length} 帧、${cut(getEnd())} 秒。可导出 JSON 或直接回放。`);
    el('view-record').hidden=false;
  }else if(!quiet)setStatus('录制太短，没有保存。请重试。');
  recording=undefined;guided=false;guidedText.hidden=true;
  ui();
}
function closeCamera(){
  generation++;
  finishRecord(true);
  closeCapture?.();closeCapture=undefined;
  if(stream){stream.getTracks().forEach(track=>track.stop());stream=undefined;}
  video.srcObject=null;video.hidden=true;
  if(active==='live'||active==='loading')active='offline';
  if(calIndex!==3)calReset('摄像头关闭，本次未完成的检测已取消。');
}
function setDiagnostic(label:string,quality:string,rig:string,force=false){
  const now=performance.now();
  if(!force&&now-lastDiag<65)return;
  lastDiag=now;
  el('capture-meta').textContent=label;
  el('joint-meta').textContent=quality;
  el('rig-meta').textContent=rig;
}
function addEvent(name:string, label:string,t:number,replay:boolean){
  if(!Number.isFinite(t))return;
  const stamp=name+':'+t;
  if(seenEvent.has(stamp))return;
  seenEvent.set(stamp,t);
  currentEventNames.add(name);
  const li=document.createElement('li');
  if(replay){
    const btn=document.createElement('button');
    btn.type='button';btn.textContent=`${cut(t)} 秒 · ${label}`;
    btn.addEventListener('click',()=>jumpTo(t));
    li.append(btn);
  }else li.textContent=`${cut(t)} 秒 · ${label}`;
  el('event-empty').hidden=true;
  events.append(li);
  if(events.childElementCount>100)events.firstElementChild?.remove();
}
function analyse(out:ReturnType<BodyPosePipeline['step']>,sample:PoseSample|null,fresh:boolean){
  let text:string;
  const goal=expected.value as Expected;
  if(out.discontinuity)text=out.discontinuity==='peripheral'?'画面边缘的人体太小或太侧，已停止判招。请让玩家回到中央。':'骨架追踪位置或大小突然变化，已清除旧动作并等待重新校准。';
  else if(!sample) text='这帧没有骨架。先看摄像头画面、遮挡和光线。';
  else if(!out.visible) text='检测到点，但身体没有稳定入镜或朝向不对；这一帧不出招。';
  else if(!out.ready) text='骨架已入镜。先站稳片刻，完成当前模式的校准。';
  else if(out.upperArms&&!fresh) text='本帧未更新，先等新摄像头观测，不将上一帧当作当前判招证据。';
  else if(out.upperArms&&upperArmDiagnosticHint(out.upperArms))text=upperArmDiagnosticHint(out.upperArms)!;
  else if(goal!=='none'&&!currentEventNames.has(goal)) {
    text=`待识别 ${EXPECTED[goal]}。若画面和主角都稳定跟上，再看判招时间线。`;
  }else if(goal!=='none')text=`已识别预期动作：${EXPECTED[goal]}。点击回放时间线能跳到对应帧。`;
  else text=`已识别 ${seenEvent.size} 次动作。骨架漂移先看捕捉；骨架稳但主角不对，再查骨骼映射。`;
  if(text!==lastAnnotation){analysis.textContent=text;lastAnnotation=text;}
}
function processFrame(sample:PoseSample|null, now:number, delta:number, t:number, frame:{
  width:number;height:number;ms:number;fresh:boolean;failed:boolean;interrupted?:boolean;
},replay:boolean,display:boolean){
  const out=frame.interrupted?pipeline.interrupt(now):pipeline.step(sample,now);
  if(profile==='upper'&&trajectoryToggle.checked){
    if(out.discontinuity||frame.interrupted)trajectory.reset();
    const candidates=trajectory.update(sample&&!out.discontinuity?{...sample,imageAspect:frame.width/Math.max(1,frame.height)}:null,now);
    for(const candidate of candidates){
      trajectoryCount++;
      el('trajectory-result').textContent=`已观察 ${trajectoryCount} 个候选 · 最近：${candidate.side==='left'?'左手':'右手'}，确认延迟 ${Math.round(candidate.at-candidate.peakAt)} ms（不是判招）`;
    }
  }
  if(fighter){
    if(out.discontinuity||frame.interrupted)fighter.cancelInputActions();
    fighter.observeBody(out.pose,frame.width/Math.max(1,frame.height),out.legs==='ready');
    fighter.setBodyWalk(out.walk);
    fighter.setGuard(out.guard);
    if(mappedPreview.checked){
      for(const e of out.events){
        if(e.type==='attack'){
          if(fighter.onAttack({...e,payload:{...e.payload,input:'body'}}))mappedAction=kinds(e);
        }else if(e.name==='dodge'||e.name==='jump'){
          fighter.onDodge(e.name==='jump'?'up':e.payload.direction);
          mappedAction=kinds(e);
        }else if(e.name==='block')mappedAction=types.block;
      }
    }
    if(replay)fighter.update(Math.min(.05,Math.max(0,delta/1000)),true,mappedPreview.checked);
  }
  if(frame.fresh){
    if(Number.isFinite(previousCapture))captureGap=now-previousCapture;
    previousCapture=now;
    lastInference=frame.ms;
  }
  for(const e of out.events)addEvent(e.name==='dodge'?'dodge_'+e.payload.direction:e.name,kinds(e),t,replay);
  if(!display)return;
  const stillFrame=frame.fresh?null:now-previousCapture;
  const label=frame.failed?'采样失败 · 无有效帧':
    replay&&clip?.kind==='synthetic'?'模拟样例 · 无实拍视频':
    stillFrame!==null&&stillFrame>175?`画面中断 ${Math.round(stillFrame)} ms`:
    `${frame.width||'—'}×${frame.height||'—'} · 帧间 ${captureGap?Math.round(captureGap)+' ms':'—'} · 推理 ${lastInference.toFixed(1)} ms`;
  setDiagnostic(label,
    `左腕 ${known(sample,'left_wrist')} · 右腕 ${known(sample,'right_wrist')} · ${out.upperArms?upperArmDiagnosticText(out.upperArms,frame.fresh)+' · ':''}${out.legs==='disabled'?'腿脚不参与':out.legs==='ready'?'双脚就绪':out.legs==='stand'?'双脚先站稳':'双脚未就绪'}`,
    fighter?`${mappedPreview.checked&&mappedAction?'最近映射：'+mappedAction:'跟随 '+Math.round(fighter.liveWeight*100)+'%'} · ${out.guard?'格挡中':out.ready?'识别就绪':'等待校准'}`:'3D 不可用 · 骨架与判招仍可检查',replay);
  drawPoseSkeleton(skeleton,ctx,sample,Math.max(1,frame.width),Math.max(1,frame.height),out.legs,!!sample);
  analyse(out,sample,frame.fresh);
}
function onFrame(f:CaptureFrame){
  if(active!=='live')return;
  calCapture(f);
  if(!liveOrigin)liveOrigin=f.now;
  if(recording&&!recording.frames.length&&f.width>0&&f.height>0){
    recordedAt=f.now;
    recording.width=f.width;recording.height=f.height;
  }
  const t=f.now-(recording?recordedAt:liveOrigin);
  processFrame(f.sample,f.now,0,Math.max(0,t),f,false,true);
  if(recording&&f.width>0&&f.height>0){
    const p=Math.max(0,f.now-recordedAt);
    if(p<=MAX_REPLAY_MS && (!recording.frames.length || p>recording.frames[recording.frames.length-1].t)){
      recording.frames.push({t:p,ms:Math.min(20000,f.ms),fresh:f.fresh&&!f.interrupted,failed:f.failed,...(f.sample?.observationTime!==undefined?{observationTime:f.sample.observationTime}:{}),...(f.sample?.observationTimeInvalid?{observationTimeInvalid:true}:{}),metricExpected:f.sample?.metricExpected??(f.sample?.worldJoints!==undefined),...(f.interrupted?{interrupted:true}:{}),points:encodePoints(f.sample),worldPoints:encodePoints(f.sample,true),handIndexPoints:encodeHandIndex(f.sample)});
    }
    if(guided){
      const cue=guidedCue(p);
      guidedText.textContent=recording.expected==='none'?`非攻击测试 · ${cue.number}/3：保持自然拳架、调整姿势，不出拳。`:
        `${cue.number}/3 · ${EXPECTED[recording.expected]} · ${cue.text}`;
      guidedText.dataset.active=String(cue.active);
    }
    if(p>=(guided?GUIDED_END:MAX_REPLAY_MS)||recording.frames.length>=MAX_REPLAY_FRAMES)finishRecord();
    else if(f.now-lastRendered>250){
      lastRendered=f.now;
      setStatus(`录制关键点：${cut(p)} / ${guided?11:20} 秒 · ${recording.frames.length} 帧 · 不保存视频。`);
    }
  }
}
async function cameraClick(){
  if(active==='live'||active==='loading'){
    closeCamera();resetRun();
    empty.hidden=false;empty.textContent='摄像头已关闭。可以回放已保存的关键点。';
    setStatus('摄像头已关闭。');
    drawPoseSkeleton(skeleton,ctx,null,800,600,'feet',false);
    ui();return;
  }
  if(!navigator.mediaDevices?.getUserMedia){
    setStatus('这个地址不能开启摄像头。请用 Windows 本地启动地址 localhost 或 HTTPS，也可直接回放。');
    return;
  }
  playing=false;active='loading';const id=++generation;ui();
  setStatus('等待浏览器摄像头权限…');
  try{
    const session=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
    if(id!==generation){session.getTracks().forEach(x=>x.stop());return;}
    stream=session;video.srcObject=session;video.hidden=false;empty.hidden=true;
    await video.play();
    if(id!==generation)return;
    setStatus('正在加载本地姿态模型…');
    const quality=selectQuality.value==='full'?'full':'lite';
    captureModel=undefined;
    const stop=await openPoseCapture(video,onFrame,()=>profile,{quality});
    if(id!==generation){stop();return;}
    captureModel=stop.quality&&stop.delegate?{poseQuality:stop.quality,poseDelegate:stop.delegate}:undefined;
    closeCapture=stop;resetRun();liveOrigin=0;active='live';
    session.getVideoTracks().forEach(track=>track.addEventListener('ended',()=>{
      if(id!==generation)return;
      closeCamera();empty.hidden=false;empty.textContent='摄像头已断开。';
      setStatus('摄像头已断开，可重新连接。');ui();
    },{once:true}));
    setStatus('摄像头已开启 · '+(captureModel?captureModel.poseQuality.toUpperCase()+' / '+captureModel.poseDelegate:'型号未知')+'。站稳再出招；开始录制时会重新校准。');
  }catch(error){
    if(id!==generation)return;
    closeCamera();
    empty.hidden=false;empty.textContent='无法取得摄像头画面。';
    setStatus(error instanceof DOMException&&error.name==='NotAllowedError'?'没有获得摄像头权限。仍可加载模拟样例或导入关键点。':'无法开启摄像头或加载姿态模型。仍可使用回放。');
  }finally{ui();}
}
function playbackStart(r:PoseReplay){
  closeCamera();
  setProfile(r.profile??'full');
  clip=r;active='replay';playing=false;frameIndex=-1;desired=0;speed=Number(el<HTMLSelectElement>('speed').value);
  expected.value=profile==='upper'&&isLegAction(r.expected)?'none':r.expected;
  empty.hidden=false;
  empty.textContent=r.kind==='synthetic'?'模拟样例，没有真人摄像头或录像。':'只录了关键点，没有保存原视频。';
  seek.max=String(r.frames.length-1);
  el('view-record').hidden=true;
  setStatus(r.kind==='synthetic'?(profile==='upper'?'上半身模拟样例：仅上半身关键点，左右直拳和格挡。':'模拟样例：左右直拳、格挡、左右前踢和脚部遮挡。'):'已载入关键点录像 · '+(r.poseQuality?r.poseQuality.toUpperCase()+' / '+(r.poseDelegate??'未知'):'型号未知')+'。回放时重新运行游戏判招，不读取预先保存的结果。');
  jumpTo(0);
}
function playbackTo(t:number,refresh=true){
  if(!clip||active!=='replay')return;
  const frames=clip.frames;
  if(frameIndex<0||t<timeStamp(frameIndex)){frameIndex=-1;resetRun();}
  while(frameIndex+1<frames.length&&frames[frameIndex+1].t<=t){
    const index=++frameIndex,f=frames[index],next=frames[index+1];
    processFrame(frameSample(f,index,clip.kind==='camera'?clip.width/clip.height:undefined),f.t+1000,index?f.t-frames[index-1].t:0,f.t,
      {...f,width:clip.width,height:clip.height},true,refresh&&(!next||next.t>t));
  }
  seek.value=String(Math.max(0,frameIndex));
  clock.value=`${cut(timeStamp(frameIndex))} / ${cut(getEnd())} 秒`;
}
function jumpTo(t:number){
  playing=false;
  if(clip&&frameIndex>=0&&t<timeStamp(frameIndex)){frameIndex=-1;resetRun();}
  desired=Math.max(0,Math.min(getEnd(),t));playbackTo(desired);
  if(arena&&fighter){fighter.model.position.x+=1.65;arena.positionShadows(fighter.model.position);arena.render(0);fighter.model.position.x-=1.65;}
  ui();
}
let lastAnim=0;
function animation(now:number){
  const elapsed=lastAnim?Math.min(140,now-lastAnim):0;lastAnim=now;
  if(active==='replay'){
    if(playing){
      desired=Math.min(getEnd(),desired+elapsed*speed);
      const at=frameIndex;playbackTo(desired);
      if(arena&&fighter&&at!==frameIndex){
        fighter.model.position.x+=1.65;arena.positionShadows(fighter.model.position);arena.render(0);fighter.model.position.x-=1.65;
      }
      if(desired>=getEnd()){playing=false;ui();}
    }
  }else drawAvatar(Math.min(.05,elapsed/1000));
  requestAnimationFrame(animation);
}

selectProfile.addEventListener('change',()=>{
  if(recording||active==='loading')return;
  const next=selectProfile.value as PoseProfile;
  setProfile(next);resetRun();calReset('模式已切换，请重新检测。');
  if(active==='replay'&&clip)expected.value=next==='upper'&&isLegAction(clip.expected)?'none':clip.expected;
  if(active==='replay'){
    frameIndex=-1;desired=0;playing=false;jumpTo(0);
    setStatus(`用${profile==='upper'?'上半身':'全身'}规则重新判招。原始录像及导出模式不变。`);
  }else setStatus(profile==='upper'?'已切到上半身：脸、双肩和手腕入镜。':'已切到全身：腿招需要双脚入镜。');
  ui();
});
trajectoryToggle.addEventListener('change',()=>{
  trajectory.reset();trajectoryCount=0;el('trajectory-result').textContent='尚未观察到完整候选轨迹。';
  if(active==='replay'&&clip){const at=desired;frameIndex=-1;jumpTo(at);}
});
mappedPreview.addEventListener('change',()=>{
  const at=desired;
  if(active==='replay'){frameIndex=-1;jumpTo(at);}
  else {fighter?.reset();mappedAction='';}
});
camera.addEventListener('click',()=>void cameraClick());
function startRecording(withGuide:boolean){
  if(recording||active!=='live'||calPhase)return;
  guided=withGuide;guidedText.hidden=!withGuide;
  if(calIndex!==3)calReset('关键点录制开始，未完成的检测已取消。');
  resetRun();
  recording={format:'feizhai-body-compare',version:1,kind:'camera',profile,width:video.videoWidth||640,height:video.videoHeight||480,
    expected:expected.value as Expected,frames:[],...captureModel,...(guided?{cueMs:[...GUIDED_CUES]}:{})};
  recordedAt=performance.now();lastRendered=0;
  setStatus('正在录制关键点。先站稳一拍，再做选中的动作。');
  ui();
}
record.addEventListener('click',()=>{if(recording)finishRecord();else startRecording(false);});
guidedStart.addEventListener('click',()=>startRecording(true));
el('view-record').addEventListener('click',()=>{if(clip)playbackStart(clip);});
el('example').addEventListener('click',()=>playbackStart(syntheticReplay(profile)));
el('open-file').addEventListener('click',()=>{file.value='';file.click();});
file.addEventListener('change',async()=>{
  const chosen=file.files?.[0];
  if(!chosen)return;
  if(chosen.size>MAX_REPLAY_BYTES){setStatus('文件太大，最多 4 MB。');return;}
  try{playbackStart(decodeReplay(await chosen.text()));}
  catch{setStatus('打不开这个文件。请选择动作对照台导出的有效 JSON。');}
});
save.addEventListener('click',()=>{
  if(!clip)return;
  const blob=new Blob([JSON.stringify(clip)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`肥宅格斗-动作关键点-${clip.kind==='synthetic'?'模拟':'实录'}-${Date.now()}.json`;
  a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
play.addEventListener('click',()=>{
  if(!clip)return;
  if(playing){playing=false;ui();return;}
  if(desired>=getEnd())jumpTo(0);
  playing=true;ui();
});
seek.addEventListener('input',()=>jumpTo(timeStamp(Number(seek.value))));
el('previous').addEventListener('click',()=>jumpTo(timeStamp(Math.max(0,frameIndex-1))));
el('next').addEventListener('click',()=>jumpTo(timeStamp(frameIndex+1)));
markAction.addEventListener('change',ui);
markButton.addEventListener('click',()=>{
  if(!clip||clip.kind!=='camera'||active!=='replay'||playing||frameIndex<0)return;
  const action=markAction.value as ActionAnnotation['action'],at=timeStamp(frameIndex);
  if(!Object.prototype.hasOwnProperty.call(EXPECTED,action)||String(action)==='none')return;
  const marks=clip.annotations??(clip.annotations=[]);
  if(marks.length>=200||marks.some(m=>m.at===at&&m.action===action))return;
  marks.push({action,at});clip.reviewedAllAttacks=false;clip.reviewedAllEvents=false;if(attackLabel(action))clip.reviewedNoAttack=false;
  ui();
});
markUndo.addEventListener('click',()=>{if(clip&&active==='replay'&&!playing){clip.annotations?.pop();clip.reviewedAllAttacks=false;clip.reviewedAllEvents=false;ui();}});
markComplete.addEventListener('change',()=>{if(clip&&active==='replay'&&!playing&&clip.annotations?.some(a=>attackLabel(a.action))){clip.reviewedAllAttacks=markComplete.checked;if(!markComplete.checked)clip.reviewedAllEvents=false;ui();}});
markNegative.addEventListener('change',()=>{if(clip&&active==='replay'&&!playing&&!clip.annotations?.some(a=>attackLabel(a.action))){clip.reviewedNoAttack=markNegative.checked;if(!markNegative.checked)clip.reviewedAllEvents=false;ui();}});
markAll.addEventListener('change',()=>{
  if(!clip||active!=='replay'||playing||clip.kind!=='camera'||profile!==(clip.profile??'full'))return;
  clip.reviewedAllEvents=markAll.checked;
  if(markAll.checked){
    if(clip.annotations?.some(a=>attackLabel(a.action)))clip.reviewedAllAttacks=true;
    else clip.reviewedNoAttack=true;
  }
  ui();
});
el<HTMLSelectElement>('speed').addEventListener('change',e=>{speed=Number((e.target as HTMLSelectElement).value);});
window.addEventListener('pagehide',closeCamera);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&active==='live'){
    closeCamera();empty.hidden=false;empty.textContent='页面隐藏时已关闭摄像头。';
    setStatus('切离页面时已关闭摄像头。');ui();
  }
});
startup();setProfile(profile);ui();requestAnimationFrame(animation);
