import {openPoseWorker} from '../../adapters/pose/PoseWorkerClient';
import type {WorkerReply,WorkerRequest} from '../../adapters/pose/PoseWorkerEntry';
import type {CaptureFrame,PoseCaptureControl,PoseModelQuality} from './PoseCapture';
import {runPoseFramePump,CAPTURE_WATCHDOG_MS,type CaptureControl,type CaptureInterruption} from './PoseFramePump';
import {LatestPoseQueue} from './LatestPoseQueue';
import {ObservationTimeline,type PresentedObservation} from './ObservationTimeline';
import {UpperCaptureRecovery} from './UpperCaptureRecovery';
import type {PoseProfile} from './PoseProfile';

type Metadata={width:number;height:number;profile:PoseProfile;padded:boolean;source?:PresentedObservation;inputInvalid?:boolean};
/** Experimental CPU worker path; does not select itself by default. Pixel
 * snapshots are local, transferred once and closed on all discard paths. */
export async function openWorkerPoseCapture(video:HTMLVideoElement,observe:(f:CaptureFrame)=>void,
  getProfile:()=>PoseProfile,quality:PoseModelQuality,modelPath:string,
  fallback:()=>Promise<PoseCaptureControl>):Promise<PoseCaptureControl>{
  const worker=await openPoseWorker(modelPath);
  let stopped=false,failed=false,broke=false,firstReply=false,lastDelivered=-Infinity,lastBoundary=-Infinity;
  let lastInput=-Infinity,lastUsableArrival=performance.now();
  let starvations:number[]=[];
  let paintBudget=20;
  let currentProfile=getProfile(),width=video.videoWidth,height=video.videoHeight;
  let recovery=new UpperCaptureRecovery(currentProfile==='upper'),stopPump:CaptureControl|undefined,main:PoseCaptureControl|undefined;
  const inputTimeline=new ObservationTimeline(),deliveredTimeline=new ObservationTimeline();
  const queue=new LatestPoseQueue<VideoFrame,Metadata>(job=>{
    const {frame,id,at,meta}=job;
    const req:WorkerRequest={kind:'frame',frame,id,at,width:meta.width,height:meta.height,padded:meta.padded};
    worker.postMessage(req,[frame]);
  },()=>performance.now());
  const boundary=(at:number,reason?:CaptureInterruption,force=false)=>{
    if(stopped)return;
    queue.invalidate();inputTimeline.reset();deliveredTimeline.reset();recovery.interrupt();
    lastDelivered=-Infinity;lastBoundary=Math.max(at,lastBoundary);
    if(reason!=='stale'){starvations=[];lastUsableArrival=performance.now();}
    if(broke&&!force)return;
    broke=true;
    observe({now:lastBoundary,sample:null,fresh:false,interrupted:true,interruptionReason:reason,ms:0,width,height,failed:false,execution:'worker'});
  };
  const sync=(at:number)=>{
    const p=getProfile(),w=video.videoWidth,h=video.videoHeight;
    if(p!==currentProfile||w!==width||h!==height){
      currentProfile=p;width=w;height=h;recovery=new UpperCaptureRecovery(p==='upper');
      boundary(at,undefined,true);return false;
    }
    if(recovery.beforeFrame(w/Math.max(1,h))){boundary(at,undefined,true);return false;}
    return true;
  };
  const fatal=(error:unknown)=>{
    if(stopped||failed)return;
    failed=true;boundary(performance.now(),'stale',true);queue.stop();stopPump?.();worker.terminate();
    if(stopped)return;
    console.warn('Experimental pose worker failed; restarting camera on main thread',error);
    void fallback().then(control=>{if(stopped)control();else main=control;}).catch(e=>console.warn('Pose camera restart failed',e));
  };
  const guard=(now:number)=>{
    if(stopped||failed)return false;
    if(document.hidden){if(!broke)boundary(now,'hidden',true);return false;}
    if(queue.activeAge>=(firstReply?600:3000)){fatal(Error('Pose worker response timeout'));return false;}
    const flowing=Number.isFinite(lastInput)&&now-lastInput<145;
    // Responsiveness fallback is about fresh video failing to yield
    // timely observations, NOT an unrecognized person or frozen camera.
    if(firstReply&&flowing&&now-lastUsableArrival>=2500){
      if(paintBudget===20){paintBudget=15;starvations=[];lastUsableArrival=now;}
      else{fatal(Error('No timely worker observation'));return false;}
    }
    if(!sync(now))return false;
    // A progressing video clock is not proof that usable poses arrived.
    if(Number.isFinite(lastDelivered)&&now-lastDelivered>=CAPTURE_WATCHDOG_MS){
      if(firstReply&&flowing){
        starvations=starvations.filter(t=>now-t<3000);starvations.push(now);
        if(paintBudget===20&&starvations.length>=2){paintBudget=15;starvations=[];}
        else if(paintBudget===15&&starvations.length>=4){fatal(Error('Repeated worker input starvation'));return false;}
      }
      boundary(now,'stale');
    }
    return !stopped&&!failed;
  };
  worker.onerror=e=>fatal(e.message);
  worker.onmessageerror=()=>fatal(Error('Pose worker reply could not be decoded'));
  worker.onmessage=(ev:MessageEvent<WorkerReply>)=>{
    const msg=ev.data;
    if(msg.kind!=='result'&&msg.kind!=='error')return;
    const arrived=performance.now();
    try{
      // Guard first: do not deliver late replies after stale, resize, hidden
      // or profile change. Epoch invalidation happens before complete().
      guard(arrived);firstReply=true;
      queue.complete(msg.id,job=>{
        if(stopped||failed||document.hidden||job.at<lastBoundary||arrived-job.at>=CAPTURE_WATCHDOG_MS)return;
        if(msg.kind==='error'){fatal(msg.message);return;}
        if(job.meta.profile!==currentProfile||job.meta.width!==width||job.meta.height!==height||job.meta.padded!==recovery.padded)return;
        let sample=msg.sample;
        const observed=deliveredTimeline.observe(job.at,job.meta.source);
        if(observed.discontinuity){boundary(arrived,'source',true);return;}
        if(sample&&(observed.invalid||job.meta.inputInvalid))sample={...sample,observationTimeInvalid:true};
        else if(sample&&observed.at!==undefined)sample={...sample,observationTime:observed.at};
        if(recovery.observe(job.at,!!sample,width/Math.max(1,height))){
          boundary(arrived,undefined,true);return;
        }
        lastDelivered=job.at;lastUsableArrival=arrived;broke=false;
        observe({now:job.at,sample,fresh:true,ms:msg.ms,width,height,failed:false,execution:'worker',deliveryAt:arrived,paintHz:paintBudget});
      });
    }catch(e){fatal(e);}
  };
  stopPump=runPoseFramePump(video,(at,fresh,interrupted,reason,metadata)=>{
    if(stopped||failed)return;
    if(interrupted){starvations=[];lastUsableArrival=performance.now();boundary(at,reason,reason==='hidden');return;}
    if(!fresh)return;lastInput=at;
    if(!guard(performance.now())||at<lastBoundary||width<=0||height<=0)return;
    const observed=inputTimeline.observe(at,metadata);
    if(observed.discontinuity){boundary(at,'source',true);return;}
    // The result clock will additionally validate gaps between *delivered*
    // frames, without pretending superseded frames reached recognition.
    try{
      const frame=new VideoFrame(video,{timestamp:Math.round((metadata?.mediaTime??video.currentTime)*1e6)});
      queue.offer(frame,at,{width,height,profile:currentProfile,padded:recovery.padded,
        source:metadata?{mediaTime:metadata.mediaTime,presentedFrames:metadata.presentedFrames}:undefined,inputInvalid:observed.invalid});
    }catch(e){fatal(e);}
  });
  const stop=()=>{
    if(stopped)return;
    stopped=true;queue.stop();stopPump?.();worker.terminate();main?.();
  };
  return Object.assign(stop,{check:()=>{if(stopped)return;if(main){main.check();return;}stopPump?.check();guard(performance.now());},
    quality,delegate:'CPU' as const,execution:'worker' as const,backend:()=>failed?'main' as const:'worker' as const,paintHz:()=>failed?0:paintBudget});
}
