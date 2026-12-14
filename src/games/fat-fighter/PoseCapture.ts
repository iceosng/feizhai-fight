import { MediaPipePoseAdapter } from '../../adapters/pose/MediaPipePoseAdapter';
import type { PoseSample } from '../../core/runtime/HumanRuntime';

export interface CaptureFrame {
  now:number;
  sample:PoseSample|null;
  fresh:boolean;
  ms:number;
  width:number;
  height:number;
  failed:boolean;
}
export async function openPoseCapture(video:HTMLVideoElement, observe:(frame:CaptureFrame)=>void):Promise<()=>void> {
  let detector=new MediaPipePoseAdapter();
  try {await detector.init();}
  catch {
    detector.dispose();
    detector=new MediaPipePoseAdapter({delegate:'CPU'});
    try { await detector.init(); } catch(error) {detector.dispose();throw error;}
  }
  let videoTime=-1,lastPoll=-Infinity,raf=0,stopped=false;
  const run=(now:number)=>{
    if(stopped)return;
    const fresh=video.readyState>=2&&video.currentTime!==videoTime;
    if(fresh||now-lastPoll>=180){
      if(fresh)videoTime=video.currentTime;
      lastPoll=now;
      let sample:PoseSample|null=null,failed=false;
      const start=performance.now();
      if(fresh){
        try{sample=detector.detect(video,now);}
        catch(error){failed=true;console.warn('Body camera frame unavailable',error);}
      }
      observe({now,sample,fresh,ms:fresh?performance.now()-start:0,width:video.videoWidth,height:video.videoHeight,failed});
    }
    if(!stopped)raf=requestAnimationFrame(run);
  };
  raf=requestAnimationFrame(run);
  return ()=>{stopped=true;cancelAnimationFrame(raf);detector.dispose();};
}
