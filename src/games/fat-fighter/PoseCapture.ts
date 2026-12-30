import { MediaPipePoseAdapter } from '../../adapters/pose/MediaPipePoseAdapter';
import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { runPoseFramePump, type CaptureControl, type CaptureInterruption } from './PoseFramePump';
import {UpperCaptureRecovery} from './UpperCaptureRecovery';
import type {PoseProfile} from './PoseProfile';
import {defaultPoseDelegate} from './PoseDelegate';
import {ObservationTimeline} from './ObservationTimeline';

export interface CaptureFrame {
  now:number;
  sample:PoseSample|null;
  fresh:boolean;
  interrupted?:boolean;
  interruptionReason?:CaptureInterruption;
  ms:number;
  width:number;
  height:number;
  failed:boolean;
  execution?:'main'|'worker';
  deliveryAt?:number;
  paintHz?:number;
}
export type PoseModelQuality='lite'|'full';
export type PoseCaptureOptions={quality?:PoseModelQuality;delegate?:'GPU'|'CPU';execution?:'main'|'worker';primaryTarget?:boolean};
export type PoseCaptureControl=CaptureControl&{readonly quality:PoseModelQuality;readonly delegate:'GPU'|'CPU';readonly execution?:'main'|'worker';readonly primaryTarget?:boolean};
export async function openPoseCapture(video:HTMLVideoElement, observe:(frame:CaptureFrame)=>void,profile:PoseProfile|(()=>PoseProfile)='full',options:PoseCaptureOptions={}):Promise<PoseCaptureControl> {
  // A model is chosen once for this capture lease. A delegate fallback
  // uses the same model, does not mix model histories, or silently change
  // the requested quality. Lite remains the gameplay default.
  const quality:PoseModelQuality=options.quality==='full'?'full':'lite';
  const modelPath=`${import.meta.env.BASE_URL}models/pose_landmarker_${quality}.task`;
  let delegate:'GPU'|'CPU'=options.delegate??defaultPoseDelegate();
  const primaryTarget=options.primaryTarget??(typeof location!=='undefined'&&new URLSearchParams(location.search).get('poseTarget')==='primary');
  // Deliberate opt-in for the CPU compatibility path only. Keep normal
  // game behavior and GPU users unchanged until full device validation.
  const requested=options.execution??(typeof location!=='undefined'&&new URLSearchParams(location.search).get('poseWorker')==='1'?'worker':'main');
  if(requested==='worker'&&delegate==='CPU'&&!primaryTarget){
    try{
      const {openWorkerPoseCapture}=await import('./WorkerPoseCapture');
      return await openWorkerPoseCapture(video,observe,typeof profile==='function'?profile:()=>profile,quality,modelPath,
        ()=>openPoseCapture(video,observe,profile,{...options,execution:'main',delegate:'CPU'}));
    }catch(error){console.warn('Experimental pose worker unavailable; using main thread',error);}
  }
  let detector=new MediaPipePoseAdapter({modelPath,delegate,primaryTarget});
  try {await detector.init();}
  catch(error) {
    detector.dispose();
    if(delegate==='CPU'&&options.delegate==='CPU')throw error;
    delegate=delegate==='GPU'?'CPU':'GPU';
    detector=new MediaPipePoseAdapter({modelPath,delegate,primaryTarget});
    try { await detector.init(); } catch(error) {detector.dispose();throw error;}
  }
  const getProfile=typeof profile==='function'?profile:()=>profile;
  let currentProfile=getProfile(),recovery=new UpperCaptureRecovery(currentProfile==='upper');
  const timeline=new ObservationTimeline();
  const stopPump=runPoseFramePump(video,(now,fresh,interrupted,interruptionReason,metadata)=>{
    let sample:PoseSample|null=null,failed=false;
    const start=performance.now();
    if(interrupted){recovery.interrupt();timeline.reset();if(primaryTarget)detector.resetSelection();}
    const aspect=video.videoWidth/Math.max(1,video.videoHeight);
    const nextProfile=getProfile();
    if(nextProfile!==currentProfile){
      if(primaryTarget)detector.resetSelection();currentProfile=nextProfile;recovery=new UpperCaptureRecovery(currentProfile==='upper');timeline.reset();interrupted=true;interruptionReason=undefined;
    }
    if(recovery.beforeFrame(aspect)){if(primaryTarget)detector.resetSelection();timeline.reset();interrupted=true;interruptionReason=undefined;}
    const observed=fresh&&!interrupted?timeline.observe(now,metadata):{};
    if(observed.discontinuity){
      recovery.interrupt();timeline.reset();if(primaryTarget)detector.resetSelection();interrupted=true;interruptionReason='source';
    }
    if(fresh&&!interrupted){
      try{sample=detector.detect(video,now,recovery.padded);
        if(sample&&observed.at!==undefined)sample={...sample,observationTime:observed.at};
        else if(sample&&observed.invalid)sample={...sample,observationTimeInvalid:true};}
      catch(error){failed=true;console.warn('Body camera frame unavailable',error);}
    }
    if(fresh&&!interrupted&&!failed&&recovery.observe(now,!!sample,aspect)){
      sample=null;timeline.reset();if(primaryTarget)detector.resetSelection();interrupted=true;interruptionReason=undefined;
    }
    observe({now,sample,fresh,interrupted,interruptionReason,ms:fresh?performance.now()-start:0,width:video.videoWidth,height:video.videoHeight,failed,execution:'main',deliveryAt:performance.now()});
  });
  return Object.assign(()=>{stopPump();detector.dispose();},{check:stopPump.check,quality,delegate,primaryTarget,execution:'main' as const,backend:()=> 'main' as const});
}
