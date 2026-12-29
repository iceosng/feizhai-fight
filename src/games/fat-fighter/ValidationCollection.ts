import {decodeReplay,EXPECTED,isLegAction,type Expected,type PoseReplay} from './PoseReplays';
import type {PoseProfile} from './PoseProfile';
export const GUIDED_CUES=[2000,5000,8000] as const;
export const GUIDED_END=11000;
export const MAX_STUDY_BYTES=16*1024*1024;
export const MAX_STUDY_CLIPS=30;
export type StudyBundle={format:'feizhai-reviewed-study';version:1;clips:PoseReplay[]};
const supportedAttack=(name:string)=>/^(punch_|hook_|uppercut_|slash_|kick_|knee_|stab$)/.test(name);
// Exact recorded landmark identity ignores changes to marks, intended action,
// profile and frame timing. It catches re-exported copies, not rerecordings.
function fingerprint(clip:PoseReplay){
 let a=2166136261,b=2246822519;
 for(const f of clip.frames){
   const text=JSON.stringify(f.points);
   for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,3266489917);}
 }
 return a+':'+b+':'+clip.frames.length;
}
export function checkReviewedClip(input:PoseReplay){
 const c=decodeReplay(JSON.stringify(input));
 if(c.kind!=='camera'||!c.reviewedAllEvents)throw Error('仅接受完成全部真实动作手工标注的摄像头录像。');
 if(c.profile==='upper'&&c.annotations?.some(a=>isLegAction(a.action)))throw Error('半身录像不能标注腿部动作。');
 if(new Set(c.annotations?.map(a=>a.action+':'+a.at)).size!==(c.annotations?.length??0))throw Error('请删除重复的动作标记。');
 const observed=c.frames.filter(f=>f.fresh&&!f.failed&&f.points?.some((x,i)=>i%4===3&&x>=.45));
 if(observed.length<12)throw Error('可观察关键点不足12帧，请重录。');
 if(!c.reviewedNoAttack&&!c.annotations?.some(a=>supportedAttack(a.action)))throw Error('未确认无攻击，也没有标记实际攻击。');
 return c;
}
export class ValidationCollection{
 private clips:PoseReplay[]=[];
 private ids=new Set<string>();
 private bytes=0;
 add(input:PoseReplay){
   if(this.clips.length>=MAX_STUDY_CLIPS)throw Error('单批最多30段。先导出，再清空并继续采集。');
   const clip=checkReviewedClip(input),id=fingerprint(clip);
   if(this.clips.some(c=>c.poseQuality!==clip.poseQuality))throw Error('一批验收录像只能使用同一姿态模型；请单独导出实验批次。');
   if(this.ids.has(id))throw Error('这段录像已加入本批，不能重复计数。');
   const size=new TextEncoder().encode(JSON.stringify(clip)).length;
   if(this.bytes+size+1000>MAX_STUDY_BYTES)throw Error('本批接近16 MB，请先导出。');
   this.ids.add(id);this.clips.push(clip);this.bytes+=size;
 }
 get size(){return this.clips.length;}
 summary(profile:PoseProfile){
   const clips=this.clips.filter(c=>c.profile===profile);
   const targets=Object.keys(EXPECTED).filter(a=>profile==='full'||!isLegAction(a)) as Expected[];
   return {clips:clips.length,counts:Object.fromEntries(targets.map(a=>[a,a==='none'?clips.filter(c=>c.reviewedNoAttack).length:
     clips.reduce((n,c)=>n+(c.annotations??[]).filter(m=>m.action===a).length,0)])) as Partial<Record<Expected,number>>};
 }
 export():StudyBundle{
   return {format:'feizhai-reviewed-study',version:1,clips:JSON.parse(JSON.stringify(this.clips))};
 }
}
export function decodeStudy(text:string):StudyBundle{
 if(new TextEncoder().encode(text).length>MAX_STUDY_BYTES)throw Error('验收批次过大。');
 const input=JSON.parse(text) as Partial<StudyBundle>|null;
 if(!input||input.format!=='feizhai-reviewed-study'||input.version!==1||!Array.isArray(input.clips)||!input.clips.length||input.clips.length>MAX_STUDY_CLIPS)throw Error('无效验收批次。');
 const s=new ValidationCollection();for(const clip of input.clips)s.add(clip);
 return s.export();
}
export function guidedCue(t:number){
 const i=GUIDED_CUES.findIndex(start=>t<start+1500);
 if(i<0)return {text:'收回准备姿势，保持不动到录制结束',number:3,active:false};
 const start=GUIDED_CUES[i];
 return {text:t<start?'准备，稍等提示':'现在做一次选定动作，然后收回',number:i+1,active:t>=start};
}
