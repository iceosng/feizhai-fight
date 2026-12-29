import { MediaPipePoseAdapter } from '../../adapters/pose/MediaPipePoseAdapter';
import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { runPoseFramePump, type CaptureControl } from './PoseFramePump';
import {UpperCaptureRecovery} from './UpperCaptureRecovery';
import type {PoseProfile} from './PoseProfile';

export interface CaptureFrame {
  now:number;
  sample:PoseSample|null;
  fresh:boolean;
  interrupted?:boolean;
  ms:number;
  width:number;
  height:number;
  failed:boolean;
}
export async function openPoseCapture(video:HTMLVideoElement, observe:(frame:CaptureFrame)=>void,profile:PoseProfile|(()=>PoseProfile)='full'):Promise<CaptureControl> {
  let detector=new MediaPipePoseAdapter();
  try {await detector.init();}
  catch {
    detector.dispose();
    detector=new MediaPipePoseAdapter({delegate:'CPU'});
    try { await detector.init(); } catch(error) {detector.dispose();throw error;}
  }
  const getProfile=typeof profile==='function'?profile:()=>profile;
  let currentProfile=getProfile(),recovery=new UpperCaptureRecovery(currentProfile==='upper');
  const stopPump=runPoseFramePump(video,(now,fresh,interrupted)=>{
    let sample:PoseSample|null=null,failed=false;
    const start=performance.now();
    if(interrupted)recovery.interrupt();
    const aspect=video.videoWidth/Math.max(1,video.videoHeight);
    const nextProfile=getProfile();
    if(nextProfile!==currentProfile){
      currentProfile=nextProfile;recovery=new UpperCaptureRecovery(currentProfile==='upper');interrupted=true;
    }
    if(recovery.beforeFrame(aspect))interrupted=true;
    if(fresh&&!interrupted){
      try{sample=detector.detect(video,now,recovery.padded);}
      catch(error){failed=true;console.warn('Body camera frame unavailable',error);}
    }
    if(fresh&&!interrupted&&!failed&&recovery.observe(now,!!sample,aspect)){
      sample=null;interrupted=true;
    }
    observe({now,sample,fresh,interrupted,ms:fresh?performance.now()-start:0,width:video.videoWidth,height:video.videoHeight,failed});
  });
  return Object.assign(()=>{stopPump();detector.dispose();},{check:stopPump.check});
}
