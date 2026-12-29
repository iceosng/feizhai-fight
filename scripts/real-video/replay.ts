import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import { BodyPosePipeline } from '../../src/games/fat-fighter/BodyPosePipeline';
import {type PoseSample} from '../../src/core/runtime/HumanRuntime';
const directory=process.env.VIDEO_EVAL_DIR??'video-replay-results';
for (const name of readdirSync(directory).filter(n=>n.endsWith('.json')&&!n.endsWith('.classified.json')&&!n.endsWith('.baseline.json')).sort()) {
 const data=JSON.parse(readFileSync(directory+'/'+name,'utf8'));
 // Results directories may contain manifests and manual review metadata.
 if(data.format!=='feizhai-video-pose-v1'||!Array.isArray(data.frames))continue;
 const full=new BodyPosePipeline('full'),upper=new BodyPosePipeline('upper');
 const result=data.frames.map((r:any,i:number)=>{
   const t=r.t+1000;
   const sample:PoseSample|null=r.joints?{source:'mediapipe',frame:i,timestamp:t,joints:r.joints,worldJoints:process.env.VIDEO_EVIDENCE==='0'?undefined:r.world??undefined,metricExpected:process.env.VIDEO_EVIDENCE!=='0'}:null;
   const brief=(x:ReturnType<BodyPosePipeline['step']>)=>({visible:x.visible,ready:x.ready,guard:x.guard,legs:x.legs,walk:x.walk,events:x.events.map(e=>({name:e.name,type:e.type,direction:e.payload.direction,side:e.payload.side}))});
   return {t:r.t,full:brief(full.step(sample,t)),upper:brief(upper.step(sample,t))};
 });
 writeFileSync(directory+'/'+name+(process.env.VIDEO_EVIDENCE==='0'?'.baseline.json':'.classified.json'),JSON.stringify({...data,frames:undefined,records:result}));
 console.log(name,data.frames.length,'pose',data.frames.filter((r:any)=>r.joints).length,...(['full','upper'] as const).map(m=>m+' visible '+result.filter((x:any)=>x[m].visible).length+' ready '+result.filter((x:any)=>x[m].ready&&x[m].visible).length+' events '+JSON.stringify(result.flatMap((x:any)=>x[m].events.map((e:any)=>[x.t,e.name,e.direction])))));
}
