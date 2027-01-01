// Paired cached-landmark stress sweep. No invented poses, duplicated frames,
// or retiming. Not a new camera capture or independent-person test.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {BodyPosePipeline} from '../../src/games/fat-fighter/BodyPosePipeline';
import type {PoseSample} from '../../src/core/runtime/HumanRuntime';

type Case = {report:string;run:number;name:string;profiles:('full'|'upper')[];family:'ordinary'|'arm';window?:[number,number]};
type Obs = {pts:number;wall:number;presented:number;observationTime?:number;observationTimeInvalid?:boolean;joints:any;world?:any;handIndex?:any};
const sha=(p:string)=>createHash('sha256').update(readFileSync(p)).digest('hex');
const cases:Case[]=JSON.parse(readFileSync(process.env.CADENCE_PHASE_SPEC!,'utf8'));
const rows:any[]=[];
for(const spec of cases){
 const report=JSON.parse(readFileSync(spec.report,'utf8')),r=report.results[spec.run];
 if(!r||r.error||r.interruptions?.length||r.unmatchedDelivered||r.format!=='feizhai-browser-actual-pixels-v1'||r.sourceFrameTiming!=='presented-pts-subset'||r.records.length!==r.deliveredFrames)throw Error('not a complete measured native capture '+spec.name);
 const samples:Obs[]=r.records;
 if(samples.length<20||samples.some((x,i)=>!Number.isFinite(x.pts)||!Number.isFinite(x.wall)||!Number.isFinite(x.presented)||i>0&&(x.pts<=samples[i-1].pts||x.wall<=samples[i-1].wall||x.presented<=samples[i-1].presented)))throw Error('invalid delivered frame order '+spec.name);
 const result:any[]=[];
 for(const rate of [0,8,10,12]){
  const offsets=rate?Array.from({length:4},(_,i)=>i*1000/rate/4):[0];
  const seen=new Set<string>();
  for(const offset of offsets){
   const indexes:number[]=[];let at=0;
   if(rate===0)indexes.push(...samples.map((_,i)=>i));
   else for(let due=samples[0].pts+offset;due<=samples[samples.length-1].pts;due+=1000/rate){
    while(at<samples.length&&samples[at].pts+1e-4<due)at++;
    if(at>=samples.length)break;
    if(samples[at].pts-due<=1000/rate&&indexes[indexes.length-1]!==at)indexes.push(at);
   }
   const key=indexes.join(',');
   if(seen.has(key)){result.push({rate,offset,duplicate:true,indices:indexes});continue;}
   seen.add(key);if(indexes.length<2)continue;
   for(const profile of spec.profiles){
    const pipeline=new BodyPosePipeline(profile);let ready=0;const events:any[]=[];
    for(const i of indexes){
     const x=samples[i],now=1000+x.wall-samples[0].wall;
     const sample:PoseSample|null=x.joints?{source:'mediapipe',timestamp:now,frame:i,joints:x.joints,worldJoints:x.world??undefined,handIndex:x.handIndex??undefined,
      metricExpected:true,imageAspect:r.width/r.height,observationTime:x.observationTime,observationTimeInvalid:x.observationTimeInvalid}:null;
     const out=pipeline.step(sample,now);ready+=Number(out.ready);for(const e of out.events)events.push({index:i,pts:x.pts,presented:x.presented,name:e.name,type:e.type,side:e.payload.side??null});
    }
    const attacks=events.filter(e=>e.type==='attack');const matched=spec.family==='arm'&&spec.window?attacks.filter(e=>/^(punch|uppercut|hook|slash)_/.test(e.name)&&e.pts>=spec.window![0]&&e.pts<=spec.window![1]).length:0;
    result.push({rate,offset,profile,indices:indexes,selected:indexes.map(i=>({index:i,pts:samples[i].pts,presented:samples[i].presented,wall:samples[i].wall,observationTime:samples[i].observationTime,pose:!!samples[i].joints})),frames:indexes.length,ready,events,attacks,matched});
   }
  }
 }
 rows.push({name:spec.name,sourceSha:r.sourceSha256,reportSha:sha(spec.report),run:spec.run,sourceProfile:r.profile,family:spec.family,window:spec.window,sourceFrames:samples.length,result});
}
writeFileSync(process.env.CADENCE_PHASE_OUTPUT!,JSON.stringify({note:'Cached delivered landmark phase stress; same actor, not native pixel re-inference, no game contact or release accuracy.',rows},null,2));
console.log('CADENCE PHASE SWEEP',rows.length,'captured reports,',rows.reduce((n,x)=>n+x.result.filter((z:any)=>!z.duplicate).length,0),'distinct profile-sampling conditions; not independent people.');
