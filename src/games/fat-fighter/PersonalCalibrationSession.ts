// Local, explicit, experimental learning. The main game's recognizer is never changed.
import {BodyPosePipeline} from './BodyPosePipeline';
import {ProjectedArmTracker,type ProjectedCandidate} from './ProjectedArmTracker';
import {ProjectedPersonalModel} from './ProjectedPersonalModel';
import type {MotionLabel,MotionSide} from './PersonalMotionModel';
import type {JointName} from '../../core/types';
import {decodeReplay,frameSample,type PoseReplay} from './PoseReplays';

export const PERSONAL_ACTIONS=['punch_left','punch_right','hook_left','hook_right','uppercut_left','uppercut_right','slash_left','slash_right'] as const;
type Action=typeof PERSONAL_ACTIONS[number];
type Mark={action:Action;at:number};
type Hit={action:string;at:number};
type Counts={tp:number;fp:number;fn:number};
export type Metrics=Counts&{precision:number|null;recall:number|null;f1:number|null};
type Prepared={marks:Mark[];candidates:ProjectedCandidate[];baseline:Hit[];fingerprints:Set<string>;identity:string;usableFrames:number;freshFrames:number};
type Report={clips:number;usableFrames:number;freshFrames:number;negativeLowQuality:number;expected:number;candidateCoverage:number;abstained:number;negativeClips:number;negativePassed:number;baselineNegativePassed:number;model:Metrics;baseline:Metrics;perAction:Record<Action,{expected:number;model:Metrics;baseline:Metrics}>};
const attack=(name:string)=>/^(punch_|hook_|uppercut_|slash_|kick_|knee_|stab$)/.test(name);
const supported=(name:string):name is Action=>(PERSONAL_ACTIONS as readonly string[]).includes(name);
const inWindow=(at:number,m:Mark)=>at>=m.at-350&&at<=m.at+250;
const key=(c:ProjectedCandidate,label:MotionLabel)=>`${label}_${c.side}`;
const count=():Counts=>({tp:0,fp:0,fn:0});
const plus=(a:Counts,b:Counts)=>{a.tp+=b.tp;a.fp+=b.fp;a.fn+=b.fn;};
const metrics=({tp,fp,fn}:Counts):Metrics=>({tp,fp,fn,precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null,f1:2*tp+fp+fn?2*tp/(2*tp+fp+fn):null});
function score(marks:Mark[],hits:Hit[]):Counts{
  // Equal-width windows: chronological first available matching event gives
  // maximum one-to-one matching; extra hits remain false positives.
  const used=new Set<number>();
  for(const mark of [...marks].sort((a,b)=>a.at-b.at)){
    const i=hits.findIndex((h,i)=>!used.has(i)&&h.action===mark.action&&inWindow(h.at,mark));
    if(i>=0)used.add(i);
  }
  return {tp:used.size,fp:hits.length-used.size,fn:marks.length-used.size};
}
function hashes(text:string){
  let a=2166136261,b=2246822519;
  for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,3266489917);}
  return (a>>>0).toString(36)+':'+(b>>>0).toString(36);
}
function prepare(input:PoseReplay):Prepared{
  // Revalidate even if the caller has a mutable in-memory recording.
  const clip=decodeReplay(JSON.stringify(input));
  if(clip.kind!=='camera'||clip.profile!=='upper')throw Error('请用上半身真人关键点录像，不能用模拟或全身模式。');
  if(clip.poseQuality==='full')throw Error('Full 实验模型录像不能用于 Lite 个人学习；请使用游戏默认模型重新录制。');
  const labels=(clip.annotations??[]).filter(a=>attack(a.action));
  if(!clip.reviewedAllAttacks&&!clip.reviewedNoAttack)throw Error('请先手工确认整段攻击已标注，或整段无攻击。');
  if(labels.some(m=>!supported(m.action)))throw Error('个人轨迹实验只支持直拳、摆拳、上勾拳和斜挥；含其他攻击的录像请单独保留。');
  if(new Set(labels.map(m=>m.action+':'+m.at)).size!==labels.length)throw Error('存在重复动作标记。');
  const marks=labels.map(m=>({action:m.action as Action,at:m.at})).sort((a,b)=>a.at-b.at);
  if(marks.some((m,i)=>i>0&&marks[i-1].action===m.action&&m.at-marks[i-1].at<120))throw Error('同一动作标记间隔过短，请检查是否重复标注。');
  const tracker=new ProjectedArmTracker(),pipeline=new BodyPosePipeline('upper');
  const candidates:ProjectedCandidate[]=[],baseline:Hit[]=[],fingerprints=new Set<string>();
  // Identity ignores annotations, metadata, and timestamps. Rolling sequences
  // catch unmodified excerpts too; they are a guardrail, not a proof of independence.
  const observed:string[]=[];let usableFrames=0,freshFrames=0;
  for(const [i,frame] of clip.frames.entries()){
    const sample=frame.fresh&&!frame.failed?frameSample(frame,i,clip.width/clip.height):null;
    if(frame.fresh)freshFrames++;
    if(sample){
      const visible=(name:JointName)=>{const j=sample.joints[name];return j.confidence>=.45&&j.raw.x>=-.05&&j.raw.x<=1.05&&j.raw.y>=-.05&&j.raw.y<=1.05;};
      if(visible('nose')&&visible('left_shoulder')&&visible('right_shoulder')&&(
        visible('left_elbow')&&visible('left_wrist')||visible('right_elbow')&&visible('right_wrist')))usableFrames++;
    }
    if(sample&&frame.points!.some((v,i)=>i%4===3&&v>=.45))observed.push(hashes(JSON.stringify(frame.points)));
    const t=frame.t+1000;
    const output=frame.interrupted?pipeline.interrupt(t):pipeline.step(sample,t);
    if(frame.interrupted||output.discontinuity)tracker.reset();
    for(const c of tracker.update(output.discontinuity?null:sample,t))candidates.push({...c,at:c.at-1000,peakAt:c.peakAt-1000,startAt:c.startAt-1000});
    for(const e of output.events)if(e.type==='attack')baseline.push({action:e.name,at:frame.t});
  }
  if(usableFrames<12||observed.length<12||new Set(observed).size<8)throw Error('有效且不同的骨架帧不足，请重新录制。');
  for(let i=0;i+7<observed.length;i++){
    const seq=observed.slice(i,i+8);
    if(new Set(seq).size>=6)fingerprints.add(hashes(seq.join(',')));
  }
  return {marks,candidates,baseline,fingerprints,identity:hashes(observed.join(',')),usableFrames,freshFrames};
}
export class PersonalCalibrationSession {
  private model=new ProjectedPersonalModel();
  private seen=new Set<string>();
  private fingerprints=new Set<string>();
  private totalTraining=0;
  private trained:Record<Action,number>=Object.fromEntries(PERSONAL_ACTIONS.map(a=>[a,0])) as Record<Action,number>;
  private negative:Record<MotionSide,number>={left:0,right:0};
  private missed=0;
  private locked=false;
  private totalTesting=0;
  private expected=0;
  private candidatesMatched=0;
  private abstained=0;
  private negatives=0;
  private usableFrames=0;
  private freshFrames=0;
  private negativeLowQuality=0;
  private negativesPassed=0;
  private baselineNegativesPassed=0;
  private modelCounts=count();
  private baselineCounts=count();
  private perAction=Object.fromEntries(PERSONAL_ACTIONS.map(a=>[a,{model:count(),baseline:count()}])) as Record<Action,{model:Counts;baseline:Counts}>;
  private validate(input:PoseReplay){
    if(this.seen.size>=40)throw Error('本次会话最多40段。请导出统计后清空。');
    const p=prepare(input);
    if(this.seen.has(p.identity)||[...p.fingerprints].some(f=>this.fingerprints.has(f)))throw Error('该录像或其片段已经用于本次训练/测试，不能重复使用。请另录一段。');
    return p;
  }
  private remember(p:Prepared){this.seen.add(p.identity);for(const f of p.fingerprints)this.fingerprints.add(f);}
  get summary(){
    return {trainingClips:this.totalTraining,trained:{...this.trained},negativeCandidates:{...this.negative},missedTrainingMarks:this.missed,locked:this.locked,ready:this.ready()};
  }
  private ready(){return (['left','right'] as const).every(side=>PERSONAL_ACTIONS.filter(a=>a.endsWith(side)&&this.trained[a]>=2).length>=2);}
  train(input:PoseReplay){
    if(this.locked)throw Error('测试已开始，校准模型冻结。继续训练必须清空会话并另录测试。');
    const p=this.validate(input);
    const used=new Set<ProjectedCandidate>();let learned=0,missed=0,negative=0;
    for(const m of p.marks){
      const side=m.action.endsWith('left')?'left':'right';
      const c=p.candidates.filter(c=>c.side===side&&!used.has(c)&&inWindow(c.at,m)).sort((a,b)=>Math.abs(a.peakAt-m.at)-Math.abs(b.peakAt-m.at))[0];
      if(!c){this.missed++;missed++;continue;}
      used.add(c);
      const label=m.action.split('_')[0] as MotionLabel;
      if(this.model.add(c.side,label,c.features,c.sizeObserved)){this.trained[m.action]++;learned++;}
    }
    // Do not train ambiguous candidates next to ANY marked attack as negatives;
    // only reviewed rest/guard and distant unmatched motion can be negatives.
    for(const c of p.candidates)if(!used.has(c)&&!p.marks.some(m=>inWindow(c.at,m)||Math.abs(c.peakAt-m.at)<=350)){
      if(this.model.add(c.side,'none',c.features,c.sizeObserved)){this.negative[c.side]++;negative++;}
    }
    this.remember(p);this.totalTraining++;
    return {learned,missed,negative};
  }
  evaluate(input:PoseReplay):Report{
    if(!this.ready())throw Error('先训练双手各至少两种动作，每种至少2个成功匹配候选。');
    const p=this.validate(input);
    this.remember(p);this.locked=true;
    this.totalTesting++;this.expected+=p.marks.length;this.usableFrames+=p.usableFrames;this.freshFrames+=p.freshFrames;
    const used=new Set<ProjectedCandidate>();
    for(const m of p.marks){const c=p.candidates.find(c=>!used.has(c)&&c.side===(m.action.endsWith('left')?'left':'right')&&inWindow(c.at,m));if(c)used.add(c);}
    this.candidatesMatched+=used.size;
    const hits:Hit[]=[];
    for(const c of p.candidates){
      const label=this.model.predict(c);
      if(label&&label!=='none'&&supported(key(c,label))&&this.trained[key(c,label) as Action]>=2)hits.push({action:key(c,label),at:c.at});
      else if(label!=='none')this.abstained++;
    }
    plus(this.modelCounts,score(p.marks,hits));plus(this.baselineCounts,score(p.marks,p.baseline));
    if(!p.marks.length){
      this.negatives++;
      // A black/occluded clip is not evidence that the guard/rest detector works.
      if(p.usableFrames/p.freshFrames<.5)this.negativeLowQuality++;
      else {if(!hits.length)this.negativesPassed++;if(!p.baseline.length)this.baselineNegativesPassed++;}
    }
    for(const a of PERSONAL_ACTIONS){
      const m=p.marks.filter(x=>x.action===a);
      plus(this.perAction[a].model,score(m,hits.filter(x=>x.action===a)));
      plus(this.perAction[a].baseline,score(m,p.baseline.filter(x=>x.action===a)));
    }
    return this.report();
  }
  report():Report{
    return {clips:this.totalTesting,usableFrames:this.usableFrames,freshFrames:this.freshFrames,negativeLowQuality:this.negativeLowQuality,expected:this.expected,candidateCoverage:this.candidatesMatched,abstained:this.abstained,negativeClips:this.negatives,negativePassed:this.negativesPassed,baselineNegativePassed:this.baselineNegativesPassed,model:metrics(this.modelCounts),baseline:metrics(this.baselineCounts),
      perAction:Object.fromEntries(PERSONAL_ACTIONS.map(a=>[a,{expected:this.perAction[a].model.tp+this.perAction[a].model.fn,model:metrics(this.perAction[a].model),baseline:metrics(this.perAction[a].baseline)}])) as Report['perAction']};
  }
}
