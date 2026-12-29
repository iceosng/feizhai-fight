import { MediaPipePoseAdapter } from '../../adapters/pose/MediaPipePoseAdapter';
import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { runPoseFramePump, type CaptureControl } from './PoseFramePump';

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
export async function openPoseCapture(video:HTMLVideoElement, observe:(frame:CaptureFrame)=>void):Promise<CaptureControl> {
  let detector=new MediaPipePoseAdapter();
  try {await detector.init();}
  catch {
    detector.dispose();
    detector=new MediaPipePoseAdapter({delegate:'CPU'});
    try { await detector.init(); } catch(error) {detector.dispose();throw error;}
  }
  const stopPump=runPoseFramePump(video,(now,fresh,interrupted)=>{
    let sample:PoseSample|null=null,failed=false;
    const start=performance.now();
    if(fresh){
      try{sample=detector.detect(video,now);}
      catch(error){failed=true;console.warn('Body camera frame unavailable',error);}
    }
    observe({now,sample,fresh,interrupted,ms:fresh?performance.now()-start:0,width:video.videoWidth,height:video.videoHeight,failed});
  });
  return Object.assign(()=>{stopPump();detector.dispose();},{check:stopPump.check});
}
