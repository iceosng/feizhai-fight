// Offline lab only. No game input or production capture path.
import {FilesetResolver,PoseLandmarker} from '@mediapipe/tasks-vision';
let detector:PoseLandmarker|undefined,last=-Infinity;
const scope=globalThis as unknown as {
  onmessage:(ev:MessageEvent)=>void;
  postMessage:(message:unknown)=>void;
};
scope.onmessage=async({data})=>{
  if(data.kind==='init'){
    try{
      detector=await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(data.wasm),{
        baseOptions:{modelAssetPath:data.model,delegate:'CPU'},runningMode:'VIDEO',numPoses:1,
        minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5,minTrackingConfidence:.5
      });
      scope.postMessage({kind:'ready'});
    }catch(error){scope.postMessage({kind:'init-error',error:String(error)});}
    return;
  }
  if(data.kind!=='frame')return;
  const {frame,at,id}=data as {frame:ImageBitmap|VideoFrame;at:number;id:number};
  try{
    if(!detector||!Number.isFinite(at)||at<=last)throw Error('Invalid worker capture ordering');
    last=at;
    const t=performance.now(),result=detector.detectForVideo(frame,at);
    // Structured clone of numerical landmarks only. No pixel or media output.
    scope.postMessage({kind:'result',id,inferenceMs:performance.now()-t,
      landmarks:result.landmarks[0]??null,world:result.worldLandmarks[0]??null});
  }catch(error){scope.postMessage({kind:'error',id,error:String(error)});}
  finally{frame.close();}
};
