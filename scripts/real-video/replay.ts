import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {cameraFraming} from '../../src/games/fat-fighter/CameraFraming';
import { BodyPosePipeline } from '../../src/games/fat-fighter/BodyPosePipeline';
import {type PoseSample} from '../../src/core/runtime/HumanRuntime';
const directory=process.env.VIDEO_EVAL_DIR??'video-replay-results';
const preflight=process.env.VIDEO_PREFLIGHT_TRACE?JSON.parse(readFileSync(process.env.VIDEO_PREFLIGHT_TRACE,'utf8')):undefined;
const preflightFrame=Number(process.env.VIDEO_PREFLIGHT_FRAME??0);
if(preflight&&(!Number.isInteger(preflightFrame)||preflightFrame<0||!preflight.frames?.[preflightFrame]?.joints||
  preflight.frame_timing!=='source-pts'||!preflight.source_sha256||!preflight.model_sha256||
  process.env.VIDEO_EVIDENCE==='0'))throw new Error('A real observed preflight and matching metric model are required');

for (const name of readdirSync(directory).filter(n=>n.endsWith('.json')&&!n.endsWith('.classified.json')&&!n.endsWith('.baseline.json')).sort()) {
 const data=JSON.parse(readFileSync(directory+'/'+name,'utf8'));
 // Results directories may contain manifests and manual review metadata.
 if(!Array.isArray(data.frames)||(data.format!==undefined&&data.format!=='feizhai-video-pose-v1'))continue;
 const full=new BodyPosePipeline('full'),upper=new BodyPosePipeline('upper');
 const sampleFor=(r:any,i:number,t:number):PoseSample|null=>r.joints?{source:'mediapipe',frame:i,timestamp:t,joints:r.joints,worldJoints:process.env.VIDEO_EVIDENCE==='0'?undefined:r.world??undefined,handIndex:r.handIndex??undefined,observationTime:r.observationTime,observationTimeInvalid:r.observationTimeInvalid,metricExpected:process.env.VIDEO_EVIDENCE!=='0'&&(r.metricExpected??true),imageAspect:data.width/Math.max(1,data.height)}:null;
 if(preflight){
   if(!(data.frame_timing==='source-pts'||data.frame_timing==='thinned-source-pts'&&data.sampled_observations?.original_trace_sha256)||!data.source_sha256||preflight.width!==data.width||preflight.height!==data.height||preflight.model_sha256!==data.model_sha256)
     throw new Error('Preflight dimensions/model differ from '+name);
   // Exact virtual timing of test/real-pts-fight.browser.mjs: last held
   // observation 792ms, first 8ms-render watchdog at 976ms, trace zero 1002ms.
   // Holding an observed pose here is synthetic setup, never counted.
   for(let i=1;i<=24;i++){const t=i*33;
     full.step(sampleFor(preflight.frames[preflightFrame],0,t),t);
     upper.step(sampleFor(preflight.frames[preflightFrame],0,t),t);
   }
   full.interrupt(976,true);upper.interrupt(976,true);
 }

 const result=data.frames.map((r:any,i:number)=>{
   const t=r.t+(preflight?1002:1000);
   const sample=sampleFor(r,i,t);
   const brief=(profile:'full'|'upper',x:ReturnType<BodyPosePipeline['step']>)=>({visible:x.visible,ready:x.ready,discontinuity:x.discontinuity,framing:cameraFraming(profile,sample,x,data.width/Math.max(1,data.height)).reason,guard:x.guard,legs:x.legs,walk:x.walk,events:x.events.map(e=>({name:e.name,type:e.type,direction:e.payload.direction,side:e.payload.side}))});
   const f=brief('full',r.interrupted?full.interrupt(t):full.step(sample,t));
   const u=brief('upper',r.interrupted?upper.interrupt(t):upper.step(sample,t));
   return {t:r.t,full:f,upper:u,...(process.env.VIDEO_DIAGNOSTICS==='1'?{fullDiagnostic:full.fullDiagnosticSnapshot(t),upperDiagnostic:upper.upperDiagnosticSnapshot(t)}:{})};
 });
 writeFileSync(directory+'/'+name+(process.env.VIDEO_EVIDENCE==='0'?'.baseline.json':'.classified.json'),JSON.stringify({...data,frames:undefined,records:result,...(preflight?{replaySetup:{kind:'held-observed-preflight-watchdog',source_sha256:preflight.source_sha256,model_sha256:preflight.model_sha256,frame:preflightFrame,heldFrames:24,watchdogAt:976,traceStart:1002}}:{})}));
 console.log(name,data.frames.length,'pose',data.frames.filter((r:any)=>r.joints).length,...(['full','upper'] as const).map(m=>m+' visible '+result.filter((x:any)=>x[m].visible).length+' ready '+result.filter((x:any)=>x[m].ready&&x[m].visible).length+' events '+JSON.stringify(result.flatMap((x:any)=>x[m].events.map((e:any)=>[x.t,e.name,e.direction])))));
}
