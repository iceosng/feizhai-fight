import { JOINT_NAMES, type JointName, type Vec3 } from '../../core/types';
import type { PoseSample } from '../../core/runtime/HumanRuntime';

import type { PoseProfile } from './PoseProfile';

export const MAX_REPLAY_MS=20000;
export const MAX_REPLAY_FRAMES=1500;
export const MAX_REPLAY_BYTES=4*1024*1024;
export const EXPECTED={
  none:'自由动作',hook_left:'左摆拳',hook_right:'右摆拳',uppercut_left:'左上勾拳',uppercut_right:'右上勾拳',
  stab:'双手前推',slash_left:'左手斜挥',slash_right:'右手斜挥',dodge_left:'向左闪避',dodge_right:'向右闪避',dodge_down:'压低闪避',
  knee_left:'左抬膝',knee_right:'右抬膝',jump:'跳跃闪避',punch_left:'左直拳',punch_right:'右直拳',block:'双手格挡',kick_left:'左前踢',kick_right:'右前踢',
} as const;
export type Expected=keyof typeof EXPECTED;
export type ActionAnnotation={action:Exclude<Expected,'none'>;at:number};
export const isLegAction=(id:string)=>/^(kick_|knee_|jump$)/.test(id);
export interface PoseFrame {
  t:number;
  ms:number;
  fresh:boolean;
  failed:boolean;
  /** Capture provider capability and explicit hard pause, recorded for exact replay. */
  metricExpected?:boolean;
  interrupted?:boolean;
  /** Source time provenance for the narrow dual-clock leg proof. */
  observationTime?:number;
  observationTimeInvalid?:boolean;
  points:number[]|null;
  /** Optional metric landmark stream emitted by newer pose adapters. */
  worldPoints?:number[]|null;
  /** Optional two image-space index landmarks (left/right, xyzw). */
  handIndexPoints?:number[]|null;
}
export interface PoseReplay {
  format:'feizhai-body-compare';
  version:1;
  kind:'camera'|'synthetic';
  width:number;
  height:number;
  expected:Expected;
  profile?:PoseProfile; // Older version-1 replays default to full.
  frames:PoseFrame[];
  /** Capture model provenance; legacy files intentionally remain unknown. */
  poseQuality?:'lite'|'full';
  poseDelegate?:'GPU'|'CPU';
  /** Manually reviewed action peak times, never generated from predictions. */
  annotations?:ActionAnnotation[];
  reviewedNoAttack?:boolean;
  /** All attacks in this clip were manually checked, not just selected labels. */
  reviewedAllAttacks?:boolean;
  /** User reviewed all attack and defense events, including empty recordings. */
  reviewedAllEvents?:boolean;
  /** Recording prompts only, never ground-truth event labels. */
  cueMs?:number[];
}

const bounded=(n:unknown,lo:number,hi:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=lo&&n<=hi;
export function encodePoints(sample:PoseSample|null,world=false):number[]|null{
  if(!sample)return null;
  const joints=world?sample.worldJoints:sample.joints;
  if(!joints)return null;
  return JOINT_NAMES.flatMap(name=>{
    const j=joints[name],v=j?.raw;
    if(!v||![v.x,v.y,v.z].every(x=>bounded(x,-25,25))||!bounded(j.confidence,0,1))return [0,0,0,0];
    return [v.x,v.y,v.z,j.confidence].map(value=>Math.round(value*1e6)/1e6);
  });
}
export function encodeHandIndex(sample:PoseSample|null):number[]|null{
  if(!sample?.handIndex)return null;
  return (['left','right'] as const).flatMap(side=>{
    const p=sample.handIndex?.[side];
    if(!p||![p.raw.x,p.raw.y,p.raw.z].every(x=>bounded(x,-25,25))||!bounded(p.confidence,0,1))return [0,0,0,0];
    return [p.raw.x,p.raw.y,p.raw.z,p.confidence].map(x=>Math.round(x*1e6)/1e6);
  });
}
export function frameSample(frame:PoseFrame,index:number,imageAspect?:number):PoseSample|null{
  if(!frame.points)return null;
  const decode=(points:number[])=>Object.fromEntries(JOINT_NAMES.map((name,i)=>[
    name,{raw:{x:points[4*i],y:points[4*i+1],z:points[4*i+2]},confidence:points[4*i+3]}
  ])) as PoseSample['joints'];
  const handPoints=frame.handIndexPoints;
  const point=(i:number)=>({raw:{x:handPoints![i],y:handPoints![i+1],z:handPoints![i+2]},confidence:handPoints![i+3]});
  const handIndex=handPoints?{left:point(0),right:point(4)}:undefined;
  return {source:'compare-replay',timestamp:1000+frame.t,frame:index,joints:decode(frame.points),
    worldJoints:frame.worldPoints?decode(frame.worldPoints):undefined,handIndex,observationTime:frame.observationTime,observationTimeInvalid:frame.observationTimeInvalid,metricExpected:frame.metricExpected??(frame.worldPoints!==undefined),imageAspect};
}
export function decodeReplay(input:string):PoseReplay{
  if(input.length>MAX_REPLAY_BYTES)throw new Error('文件太大。');
  const r=JSON.parse(input) as Partial<PoseReplay>|null;
  if(!r||r.format!=='feizhai-body-compare'||r.version!==1||
    (r.profile!==undefined&&r.profile!=='full'&&r.profile!=='upper')||
    r.kind!=='camera'&&r.kind!=='synthetic'||!bounded(r.width,1,8192)||!bounded(r.height,1,8192)||
    typeof r.expected!=='string'||!Object.prototype.hasOwnProperty.call(EXPECTED,r.expected)||
    !Array.isArray(r.frames)||r.frames.length<2||r.frames.length>MAX_REPLAY_FRAMES)throw new Error('不是有效的动作对照台录像。');
  if((r.poseQuality!==undefined&&(!['lite','full'].includes(r.poseQuality)||r.kind!=='camera'))||
    (r.poseDelegate!==undefined&&(!['GPU','CPU'].includes(r.poseDelegate)||!r.poseQuality)))throw Error('姿态模型标记不合法。');
  const validPoints=(p:unknown,count=JOINT_NAMES.length*4)=>Array.isArray(p)&&p.length===count&&p.every((num,i)=>i%4===3?bounded(num,0,1):bounded(num,-25,25));
  let prev=-1;
  const frames:PoseFrame[]=r.frames.map(f=>{
    if(!f||!bounded(f.t,0,MAX_REPLAY_MS)||f.t<=prev||!bounded(f.ms,0,20000)||
      typeof f.fresh!=='boolean'||typeof f.failed!=='boolean'||
      (f.metricExpected!==undefined&&typeof f.metricExpected!=='boolean')||
      (f.interrupted!==undefined&&typeof f.interrupted!=='boolean')||
      (f.interrupted&&(f.points!==null||f.fresh))||
      (f.observationTime!==undefined&&(!Number.isSafeInteger(f.observationTime)||f.observationTime<0||!f.points||!f.fresh||f.failed||f.interrupted||f.observationTimeInvalid))||
      (f.observationTimeInvalid!==undefined&&(typeof f.observationTimeInvalid!=='boolean'||!f.points||!f.fresh||f.failed||f.interrupted))||
      (f.points!==null&&!validPoints(f.points))||
      (f.worldPoints!=null&&(!f.points||!validPoints(f.worldPoints)))||
      (f.handIndexPoints!=null&&(!f.points||!validPoints(f.handIndexPoints,8))))throw new Error('帧时间或骨架数据不合法。');
    prev=f.t;
    return {t:f.t,ms:f.ms,fresh:f.fresh,failed:f.failed,points:f.points,...(f.metricExpected!==undefined?{metricExpected:f.metricExpected}:{}),...(f.interrupted!==undefined?{interrupted:f.interrupted}:{}),...(f.observationTime!==undefined?{observationTime:f.observationTime}:{}),...(f.observationTimeInvalid!==undefined?{observationTimeInvalid:f.observationTimeInvalid}:{}),...(f.worldPoints!==undefined?{worldPoints:f.worldPoints}: {}),...(f.handIndexPoints!==undefined?{handIndexPoints:f.handIndexPoints}:{})};
  });
  if(frames[0].t!==0)throw new Error('录像没有从第 0 帧开始。');
  if(r.reviewedAllEvents!==undefined&&typeof r.reviewedAllEvents!=='boolean')throw new Error('完整事件标记不合法。');
  if(r.cueMs!==undefined&&(!Array.isArray(r.cueMs)||r.cueMs.length>12||r.cueMs.some((x,i)=>!bounded(x,0,prev)||i>0&&x<=r.cueMs![i-1])))throw new Error('录制提示时间不合法。');
  if(r.reviewedAllAttacks!==undefined&&typeof r.reviewedAllAttacks!=='boolean')throw new Error('完整攻击标记不合法。');
  if(r.reviewedNoAttack!==undefined&&typeof r.reviewedNoAttack!=='boolean')throw new Error('无攻击标记不合法。');
  if(r.annotations!==undefined&&(!Array.isArray(r.annotations)||r.annotations.length>200||r.annotations.some(a=>
    !a||typeof a.action!=='string'||String(a.action)==='none'||!Object.prototype.hasOwnProperty.call(EXPECTED,a.action)||!bounded(a.at,0,prev))))throw new Error('动作标注不合法。');
  if(r.reviewedNoAttack&&r.annotations?.some(a=>/^(punch_|hook_|uppercut_|slash_|kick_|knee_|stab$)/.test(a.action)))throw new Error('无攻击标记与攻击标注冲突。');
  if(r.reviewedAllAttacks&&!r.reviewedNoAttack&&!r.annotations?.some(a=>/^(punch_|hook_|uppercut_|slash_|kick_|knee_|stab$)/.test(a.action)))throw new Error('完整标注必须包含攻击或确认无攻击。');
  if(r.reviewedAllEvents&&!r.reviewedNoAttack&&!r.reviewedAllAttacks)throw new Error('完整事件标注需核对全部攻击。');
  return {format:r.format,version:r.version,kind:r.kind,profile:r.profile??'full',width:r.width,height:r.height,expected:r.expected,frames,
    ...(r.poseQuality!==undefined?{poseQuality:r.poseQuality}:{}),...(r.poseDelegate!==undefined?{poseDelegate:r.poseDelegate}:{}),...(r.annotations!==undefined?{annotations:r.annotations}:{}),...(r.reviewedNoAttack!==undefined?{reviewedNoAttack:r.reviewedNoAttack}:{}),...(r.reviewedAllAttacks!==undefined?{reviewedAllAttacks:r.reviewedAllAttacks}:{}),...(r.reviewedAllEvents!==undefined?{reviewedAllEvents:r.reviewedAllEvents}:{}),...(r.cueMs!==undefined?{cueMs:r.cueMs}:{})};
}

const v=(x:number,y:number,z=0):Vec3=>({x,y,z});
type Patch=Partial<Record<JointName,Vec3>>;
const neutral:Patch={
  nose:v(.53,.14,-.025),left_eye:v(.55,.128),right_eye:v(.50,.13),
  left_shoulder:v(.42,.30),right_shoulder:v(.58,.30),left_elbow:v(.40,.415),right_elbow:v(.60,.415),
  left_wrist:v(.44,.40),right_wrist:v(.56,.40),
  left_hip:v(.45,.55),right_hip:v(.55,.55),left_knee:v(.45,.72),right_knee:v(.55,.72),
  left_ankle:v(.45,.90),right_ankle:v(.55,.90),left_heel:v(.45,.92),right_heel:v(.55,.92),
  left_foot:v(.45,.93),right_foot:v(.55,.93),
};
export function syntheticReplay(profile:PoseProfile='full'):PoseReplay{
  const frames:PoseFrame[]=[];
  let t=0;
  const push=(patch:Patch={},hidden:JointName[]=[],gap=33,missing=false)=>{
    const points=missing?null:JOINT_NAMES.flatMap(name=>{
      const p=patch[name]??neutral[name]??v(.5,.5);
      if(profile==='upper'&&/_(hip|knee|ankle|heel|foot)$/.test(name))return [0,0,0,0];
      return [p.x,p.y,p.z,hidden.includes(name)?.05:.95];
    });
    frames.push({t,ms:0,fresh:!missing,failed:false,points});
    t+=gap;
  };
  const hold=(ms:number,p:Patch={},hidden:JointName[]=[])=>{for(let k=0;k<ms;k+=33)push(p,hidden);};
  const legs=(side:'left'|'right',extend:boolean):Patch=>{
    const x=side==='left'?.45:.55;
    return {[side+'_knee']:v(x,.62,-.035),[side+'_ankle']:v(x,extend?.75:.78,extend?-.165:-.014),
      [side+'_heel']:v(x,.79,-.025),[side+'_foot']:v(x,.81,-.03)};
  };
  hold(780);
  for(const side of ['left','right'] as const){
    for(const z of [-.15,-.31,-.50])push({[side+'_wrist']:v(side==='left'?.41:.59,.33,z)});
    hold(750);
  }
  hold(640,{left_wrist:v(.466,.19),right_wrist:v(.542,.19)});
  hold(750);
  if(profile==='full')for(const side of ['left','right'] as const){
    hold(65,legs(side,false));hold(450,legs(side,true));hold(820);
  }
  if(profile==='full')hold(420,legs('left',true),['left_heel','left_foot','left_ankle']);
  push({},[],390,true);
  hold(650);
  return {format:'feizhai-body-compare',version:1,kind:'synthetic',profile,width:800,height:600,expected:'none',frames};
}
