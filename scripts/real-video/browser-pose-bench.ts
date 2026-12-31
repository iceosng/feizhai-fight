// Local-only browser pixel benchmark. This uses the production adapter,
// presented-frame pump, recovery logic and both actual recognition profiles.
// No camera or network media upload. No synthetic landmark replacement.
import {openPoseCapture, type PoseCaptureOptions} from '../../src/games/fat-fighter/PoseCapture';
import {BodyPosePipeline} from '../../src/games/fat-fighter/BodyPosePipeline';
import {cameraFraming} from '../../src/games/fat-fighter/CameraFraming';
import {poseInputCrop,type PoseInputCropMode} from '../../src/adapters/pose/PoseInputCrop';
import type {PoseProfile} from '../../src/games/fat-fighter/PoseProfile';

type RunOptions={url:string;quality:'lite'|'full';delegate:'GPU'|'CPU'|'auto';profile:PoseProfile;expectedPts:number[];warmupMs?:number;primaryTarget?:boolean;inputCrop?:PoseInputCropMode};
const perf=(v:number[])=>{
 const a=[...v].sort((x,y)=>x-y);
 const p=(q:number)=>a.length?a[Math.floor((a.length-1)*q)]:null;
 return {n:a.length,p50:p(.5),p95:p(.95),max:a.length?a[a.length-1]:null};
};
async function run(options:RunOptions){
 const v=document.createElement('video');
 v.muted=true;v.playsInline=true;v.preload='auto';v.style.cssText='width:640px;height:480px;object-fit:contain';
 document.body.replaceChildren(v);
 v.src=options.url;
 await new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Video load timeout')),15000);
   v.addEventListener('loadeddata',()=>{clearTimeout(timeout);resolve();},{once:true});
   v.addEventListener('error',()=>{clearTimeout(timeout);reject(new Error('Video decode '+v.error?.message));},{once:true});});
 const pipeline=new BodyPosePipeline(options.profile);
 let lastMedia=-Infinity,lastPresented=0,meta:VideoFrameCallbackMetadata|undefined,played=false;
 const records: any[]=[]; const breaks:any[]=[];const inference:number[]=[];const delivery:number[]=[];
 let skippedPresented=0,failed=0,ready=0,poseCount=0,firstNow=0,lastNow=0;
 const original=v.requestVideoFrameCallback.bind(v);
 // Observe only metadata provided by the browser, not fabricated cadence.
 v.requestVideoFrameCallback=(callback)=>original((now,m)=>{meta=m;callback(now,m);});
 const t0=performance.now();
 const control=await openPoseCapture(v,frame=>{
   if(!played)return;
   const {now,sample,fresh,interrupted,interruptionReason,ms,failed:bad}=frame;
   if(interrupted){
     pipeline.interrupt(now,interruptionReason==='stale');
     breaks.push({at:now,mediaTime:meta?.mediaTime??null,reason:interruptionReason??'capture-recovery'});
     return;
   }
   if(!fresh||!meta)return;
   if(!Number.isFinite(meta.mediaTime)||meta.mediaTime<=lastMedia)return;
   if(lastPresented)skippedPresented+=Math.max(0,meta.presentedFrames-lastPresented-1);
   lastPresented=meta.presentedFrames;lastMedia=meta.mediaTime;
   if(!firstNow)firstNow=now;else delivery.push(now-lastNow);
   lastNow=now;
   if(bad)failed++;
   if(sample)poseCount++;
   const output=pipeline.step(sample,now);
   const framing=cameraFraming(options.profile,sample,output,v.videoWidth/Math.max(1,v.videoHeight),frame.fullCropWaiting);
   if(output.ready)ready++;
   inference.push(ms);
   const pts=Math.round(meta.mediaTime*1000);
   records.push({pts,wall:now-firstNow,presented:meta.presentedFrames,ms,ready:output.ready,visible:output.visible,framing:framing.reason,fullCropWaiting:frame.fullCropWaiting===true,
     events:output.events.map(e=>({name:e.name,type:e.type,side:e.payload.side??null})),
     // Numeric output only. Browser timestamps may drop frames; these are
     // explicitly presented observations, not complete source PTS traces.
     observationTime:sample?.observationTime??null,observationTimeInvalid:sample?.observationTimeInvalid??false,joints:sample?.joints??null,world:sample?.worldJoints??null,handIndex:sample?.handIndex??null});
 },options.profile,{quality:options.quality,delegate:options.delegate==='auto'?undefined:options.delegate,primaryTarget:options.primaryTarget,inputCrop:options.inputCrop} satisfies PoseCaptureOptions);
 const initMs=performance.now()-t0;let elapsed=0,warmupMs=0;
 try{
   if(options.warmupMs){
     // An actual decoded warm-up segment (never a counted sample). As in
     // preflight, initialize the real model before timed action delivery.
     const w0=performance.now();
     await v.play();
     await new Promise(r=>setTimeout(r,options.warmupMs));
     v.pause();
     if(v.currentTime!==0)await new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Warmup seek timeout')),5000);v.addEventListener('seeked',()=>{clearTimeout(timeout);resolve();},{once:true});v.currentTime=0;});
     await new Promise(r=>setTimeout(r,230));
     pipeline.interrupt(performance.now());
     meta=undefined;warmupMs=performance.now()-w0;
   }
   const p0=performance.now();played=true;
   await v.play();
   await new Promise<void>((resolve,reject)=>{
     const timeout=window.setTimeout(()=>reject(new Error('Playback timeout')),Math.max(20000,v.duration*6000));
     v.addEventListener('ended',()=>{clearTimeout(timeout);resolve();},{once:true});
     if(v.ended){clearTimeout(timeout);resolve();}
   });
   elapsed=performance.now()-p0;
 }finally{played=false;control();v.pause();}
 // rVFC mediaTime uses the media-track clock, including any nonzero
 // edit-list/start PTS. The caller supplies the actual absolute PTS here,
 // not the normalized replay clock.
 const native=options.expectedPts;
 const matched=new Set<number>();
 for(const r of records){const found=native.find(t=>Math.abs(t-r.pts)<=2);if(found!==undefined)matched.add(found);}
 const q=v.getVideoPlaybackQuality();
 const result={format:'feizhai-browser-actual-pixels-v1',sourceFrameTiming:'presented-pts-subset',requestedQuality:options.quality,
   inputCrop:control.inputCrop??null,inputCropRect:poseInputCrop(control.inputCrop,v.videoWidth,v.videoHeight)??null,primaryTarget:control.primaryTarget===true,primaryTargetRequested:options.primaryTarget===true,actualQuality:control.quality,requestedDelegate:options.delegate,actualDelegate:control.delegate,
   warmupMs,profile:options.profile,width:v.videoWidth,height:v.videoHeight,sourceFrames:native.length,sourcePtsOriginMs:native[0],
   deliveredFrames:records.length,matchedNativeFrames:matched.size,unmatchedDelivered:records.length-matched.size,
   missingNativeFrames:native.length-matched.size,skippedPresented,decodedDropped:q.droppedVideoFrames,totalDecoded:q.totalVideoFrames,
   visiblePose:poseCount,ready,failed,interruptions:breaks,initMs,elapsedMs:elapsed,
   effectiveHz:records.length>1?(records.length-1)*1000/Math.max(1,lastNow-firstNow):0,inferenceMs:perf(inference),deliveryIntervalMs:perf(delivery),records};
 v.removeAttribute('src');v.load();return result;
}
Object.assign(window,{runPosePixelBenchmark:run});
