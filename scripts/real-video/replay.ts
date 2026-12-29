import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {cameraFraming} from '../../src/games/fat-fighter/CameraFraming';
import { BodyPosePipeline } from '../../src/games/fat-fighter/BodyPosePipeline';
import {type PoseSample} from '../../src/core/runtime/HumanRuntime';
const directory=process.env.VIDEO_EVAL_DIR??'video-replay-results';
for (const name of readdirSync(directory).filter(n=>n.endsWith('.json')&&!n.endsWith('.classified.json')&&!n.endsWith('.baseline.json')).sort()) {
 const data=JSON.parse(readFileSync(directory+'/'+name,'utf8'));
 // Results directories may contain manifests and manual review metadata.
 if(!Array.isArray(data.frames)||(data.format!==undefined&&data.format!=='feizhai-video-pose-v1'))continue;
 const full=new BodyPosePipeline('full'),upper=new BodyPosePipeline('upper');
 const result=data.frames.map((r:any,i:number)=>{
   const t=r.t+1000;
   const sample:PoseSample|null=r.joints?{source:'mediapipe',frame:i,timestamp:t,joints:r.joints,worldJoints:process.env.VIDEO_EVIDENCE==='0'?undefined:r.world??undefined,handIndex:r.handIndex??undefined,metricExpected:process.env.VIDEO_EVIDENCE!=='0'&&(r.metricExpected??true),imageAspect:data.width/Math.max(1,data.height)}:null;
   const brief=(profile:'full'|'upper',x:ReturnType<BodyPosePipeline['step']>)=>({visible:x.visible,ready:x.ready,discontinuity:x.discontinuity,framing:cameraFraming(profile,sample,x,data.width/Math.max(1,data.height)).reason,guard:x.guard,legs:x.legs,walk:x.walk,events:x.events.map(e=>({name:e.name,type:e.type,direction:e.payload.direction,side:e.payload.side}))});
   const f=brief('full',r.interrupted?full.interrupt(t):full.step(sample,t));
   const u=brief('upper',r.interrupted?upper.interrupt(t):upper.step(sample,t));
   return {t:r.t,full:f,upper:u,...(process.env.VIDEO_DIAGNOSTICS==='1'?{upperDiagnostic:upper.upperDiagnosticSnapshot(t)}:{})};
 });
 writeFileSync(directory+'/'+name+(process.env.VIDEO_EVIDENCE==='0'?'.baseline.json':'.classified.json'),JSON.stringify({...data,frames:undefined,records:result}));
 console.log(name,data.frames.length,'pose',data.frames.filter((r:any)=>r.joints).length,...(['full','upper'] as const).map(m=>m+' visible '+result.filter((x:any)=>x[m].visible).length+' ready '+result.filter((x:any)=>x[m].ready&&x[m].visible).length+' events '+JSON.stringify(result.flatMap((x:any)=>x[m].events.map((e:any)=>[x.t,e.name,e.direction])))));
}
