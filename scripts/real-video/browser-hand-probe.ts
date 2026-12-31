// Diagnostic only: actual browser-presented pixels; independent 21-point
// hands. No strike classification and no fallback into the production game.
import {HandLandmarker} from '@mediapipe/tasks-vision';
import {resolveVisionFiles} from '../../src/adapters/pose/visionFiles';
type Point={x:number;y:number;z:number};
type Joint={raw:Point;confidence:number};
type PoseRow={pts:number;joints:Record<string,Joint>|null;handIndex?:Partial<Record<'left'|'right',Joint>>};
type Opt={url:string;expectedPts:number[];poseRows?:PoseRow[]};
type DetectedHand={landmarks:Point[];handedness:string|null;certainty:number|null;roiSide?:'left'|'right';crop?:{x:number;y:number;w:number;h:number}};
async function run(o:Opt){
 const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';document.body.replaceChildren(v);v.src=o.url;
 await new Promise<void>((ok,fail)=>{const t=setTimeout(()=>fail(new Error('video load timeout')),15000);v.addEventListener('loadeddata',()=>{clearTimeout(t);ok();},{once:true});v.addEventListener('error',()=>{clearTimeout(t);fail(new Error('video decode'));},{once:true});});
 const roi=!!o.poseRows;const pose=new Map((o.poseRows??[]).map(x=>[x.pts,x]));
 const model=await HandLandmarker.createFromOptions(await resolveVisionFiles(),{runningMode:roi?'IMAGE':'VIDEO',numHands:roi?1:2,baseOptions:{modelAssetPath:`${import.meta.env.BASE_URL}models/hand_landmarker.task`,delegate:'CPU'}});
 let handle=0,active=true,last=-Infinity;
 const records:{pts:number;wall:number;presented:number;ms:number;hands:DetectedHand[];roiCrops?:number}[]=[];
 const start=performance.now();
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
 const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
 const width=v.videoWidth,height=v.videoHeight;
 const dist=(a:Point,b:Point)=>Math.hypot((a.x-b.x)*width,(a.y-b.y)*height);
 function detectROI(pts:number){
  const q=pose.get(pts),j=q?.joints;const hands:DetectedHand[]=[];let crops=0;
  if(!j||!j.left_shoulder||!j.right_shoulder||j.left_shoulder.confidence<.5||j.right_shoulder.confidence<.5)return {hands,crops};
  const span=dist(j.left_shoulder.raw,j.right_shoulder.raw);if(!Number.isFinite(span)||span<18)return {hands,crops};
  for(const side of ['left','right'] as const){
   const wr=j[side+'_wrist'],tip=q?.handIndex?.[side];if(!wr||wr.confidence<.5||!Number.isFinite(wr.raw.x)||!Number.isFinite(wr.raw.y)||wr.raw.x<0||wr.raw.x>1||wr.raw.y<0||wr.raw.y>1)continue;
   const goodTip=tip&&tip.confidence>=.5&&Number.isFinite(tip.raw.x)&&Number.isFinite(tip.raw.y)&&dist(wr.raw,tip.raw)<=.8*span;
   const cx=width*(goodTip?(wr.raw.x+tip.raw.x)/2:wr.raw.x),cy=height*(goodTip?(wr.raw.y+tip.raw.y)/2:wr.raw.y);
   const size=Math.min(Math.min(width,height),Math.max(48,Math.min(Math.min(width,height)*.70,span*1.25)));
   const x=Math.max(0,Math.min(width-size,cx-size/2)),y=Math.max(0,Math.min(height-size,cy-size/2));
   // All pixels come from this exact observed frame; no invented padding.
   ctx.drawImage(v,x,y,size,size,0,0,canvas.width,canvas.height);crops++;
   const result=model.detect(canvas);
   for(const [i,l] of result.landmarks.entries())hands.push({landmarks:l.map(k=>({x:(x+k.x*size)/width,y:(y+k.y*size)/height,z:k.z*size/width})),handedness:result.handedness?.[i]?.[0]?.categoryName??null,certainty:result.handedness?.[i]?.[0]?.score??null,roiSide:side,crop:{x,y,w:size,h:size}});
  }
  return {hands,crops};
 }
 try{
  await new Promise<void>((ok,fail)=>{
   const timer=setTimeout(()=>{active=false;fail(new Error('video timeout'));},Math.max(20000,v.duration*6000));
   function done(){active=false;clearTimeout(timer);ok();}
   v.addEventListener('ended',done,{once:true});
   function frame(now:number,meta:VideoFrameCallbackMetadata){
    if(!active)return;
    const pts=Math.round(meta.mediaTime*1000);
    if(Number.isFinite(pts)&&pts>last){
     last=pts;
     const t=performance.now();
     try{
      if(roi){const result=detectROI(pts);records.push({pts,wall:now-start,presented:meta.presentedFrames,ms:performance.now()-t,hands:result.hands,roiCrops:result.crops});}
      else{
       const result=model.detectForVideo(v,now);
       records.push({pts,wall:now-start,presented:meta.presentedFrames,ms:performance.now()-t,hands:result.landmarks.map((h,i)=>({
        landmarks:h.map(x=>({x:x.x,y:x.y,z:x.z})),
        handedness:result.handedness?.[i]?.[0]?.categoryName??null,certainty:result.handedness?.[i]?.[0]?.score??null}))});
      }
     }catch(e){active=false;clearTimeout(timer);fail(e);return;}
    }
    if(active)handle=v.requestVideoFrameCallback(frame);
   }
   handle=v.requestVideoFrameCallback(frame);void v.play().catch(fail);
  });
 }finally{active=false;if(handle)v.cancelVideoFrameCallback(handle);v.pause();model.close();v.remove();}
 const expected=new Set(o.expectedPts),matched=records.filter(r=>expected.has(r.pts)).length;
 return {width,height,probeMode:roi?'pose-wrist-roi':'whole-frame',sourceFrames:o.expectedPts.length,deliveredFrames:records.length,matchedNativeFrames:matched,unmatchedDelivered:records.length-matched,records};
}
declare global{interface Window{runHandPixelProbe:typeof run}}
window.runHandPixelProbe=run;
