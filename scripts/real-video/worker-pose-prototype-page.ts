// Experimental compatibility/performance probe on authorized silent
// actual video frames. Does not drive combat or modify the game.
import {FilesetResolver,PoseLandmarker} from '@mediapipe/tasks-vision';
type Mode='main'|'bitmap-worker'|'videoframe-worker'|'videoframe-latest';
const perf=(v:number[])=>{
  const x=[...v].sort((a,b)=>a-b);
  return {n:x.length,p50:x[Math.floor((x.length-1)*.5)]??null,p95:x[Math.floor((x.length-1)*.95)]??null,max:x.at(-1)??null};
};
async function probe(mode:Mode){
  const v=document.createElement('video');v.muted=true;v.playsInline=true;
  v.style.cssText='width:640px;height:360px;object-fit:contain';document.body.replaceChildren(v);v.src='/clip.mp4';
  await new Promise<void>((resolve,reject)=>{v.onloadeddata=()=>resolve();v.onerror=()=>reject(new Error('video decode'));});
  const wasm=location.origin+'/wasm',model=location.origin+'/models/pose_landmarker_lite.task';
  let worker:Worker|undefined,detector:PoseLandmarker|undefined,id=0,playing=false,busy=false,raf=0,vfc=0,lastAt=-Infinity;
  let submitted=0,skipped=0,stale=0,pose=0,failures=0,ignored=0,first=0,last=0,prevRaf=0,initMs=0,maxInflight=0,lastResult=-Infinity,maxQueued=0,replaced=0;
  let queued:{frame:VideoFrame;at:number;pts:number;presented:number}|undefined;
  const results:any[]=[],renderIntervals:number[]=[],inference:number[]=[],response:number[]=[],snapshot:number[]=[],errors:string[]=[];
  const t0=performance.now();
  try{
    if(mode==='main')detector=await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(wasm),{
      baseOptions:{modelAssetPath:model,delegate:'CPU'},runningMode:'VIDEO',numPoses:1,
      minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5,minTrackingConfidence:.5
    });
    else{
      worker=new Worker('/worker.js');
      await new Promise<void>((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('worker init timeout')),20000);
        worker!.onerror=e=>{clearTimeout(timer);reject(Error(e.message));};
        worker!.onmessage=e=>{clearTimeout(timer);e.data.kind==='ready'?resolve():reject(Error(e.data.error??'unexpected worker init'));};
        worker!.postMessage({kind:'init',wasm,model});
      });
    }
    initMs=performance.now()-t0;
    // Warm model on the actual first decoded video frame, outside playback.
    if(detector)detector.detectForVideo(v,0);
    else {
      const frame=mode==='bitmap-worker'?await createImageBitmap(v):new VideoFrame(v,{timestamp:0});
      await new Promise<void>((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('worker warmup timeout')),20000);
        worker!.onmessage=e=>{clearTimeout(timer);e.data.kind==='result'?resolve():reject(Error(e.data.error??'unexpected warmup'));};
        worker!.postMessage({kind:'frame',frame,at:0,id:0},[frame]);
      });
    }
    let pending:{id:number;at:number;pts:number;presented:number}|undefined;
    const dispatchLatest=()=>{
      if(!queued)return;
      const q=queued;queued=undefined;
      if(!playing||document.hidden||performance.now()-q.at>45||q.at<=lastResult){
        q.frame.close();skipped++;return;
      }
      const frameId=++id;
      pending={id:frameId,at:q.at,pts:q.pts,presented:q.presented};busy=true;submitted++;
      try{worker!.postMessage({kind:'frame',frame:q.frame,at:q.at,id:frameId},[q.frame]);}
      catch(error){q.frame.close();pending=undefined;busy=false;failures++;errors.push(String(error));}
    };
    const accept=(data:any)=>{
      if(!pending||data.id!==pending.id){ignored++;return;}
      const current=pending;pending=undefined;busy=false;
      if(!playing||document.hidden){ignored++;queued?.frame.close();queued=undefined;return;}
      const elapsed=performance.now()-current.at;
      if(data.kind!=='result'){failures++;errors.push(data.error??'bad response');dispatchLatest();return;}
      if(elapsed>=180||current.at<=lastResult){stale++;dispatchLatest();return;}
      lastResult=current.at;
      if(data.landmarks?.length===33&&data.world?.length===33)pose++;
      inference.push(data.inferenceMs);response.push(elapsed);
      if(!first)first=current.at;last=current.at;
      results.push({pts:current.pts,presented:current.presented,at:current.at,latencyMs:elapsed,inferenceMs:data.inferenceMs,pose:!!data.landmarks});
      dispatchLatest();
    };
    if(worker){worker.onmessage=e=>accept(e.data);worker.onerror=e=>{errors.push(e.message);busy=false;pending=undefined;failures++;};}
    const onRender=(at:number)=>{if(!playing)return;if(prevRaf)renderIntervals.push(at-prevRaf);prevRaf=at;raf=requestAnimationFrame(onRender);};
    const onFrame:VideoFrameRequestCallback=(at,meta)=>{
      if(!playing)return;
      vfc=v.requestVideoFrameCallback(onFrame);
      // Never allow more than one in-flight task. Latest-mode may keep
      // one newer actual frame and closes superseded frames immediately.
      if(busy){
        if(mode!=='videoframe-latest'||document.hidden||at<=lastAt){skipped++;return;}
        lastAt=at;
        try{
          const start=performance.now(),frame=new VideoFrame(v,{timestamp:Math.round(meta.mediaTime*1e6)});
          snapshot.push(performance.now()-start);
          if(queued){queued.frame.close();replaced++;skipped++;}
          queued={frame,at,pts:Math.round(meta.mediaTime*1000),presented:meta.presentedFrames};maxQueued=1;
        }catch(error){failures++;errors.push(String(error));}
        return;
      }
      if(document.hidden||at<=lastAt){ignored++;return;}
      lastAt=at;busy=true;maxInflight=Math.max(maxInflight,1);
      const frameId=++id;pending={id:frameId,at,pts:Math.round(meta.mediaTime*1000),presented:meta.presentedFrames};submitted++;
      const start=performance.now();
      if(detector){
        try{const result=detector.detectForVideo(v,at);accept({id:frameId,kind:'result',inferenceMs:performance.now()-start,
          landmarks:result.landmarks[0]??null,world:result.worldLandmarks[0]??null});}
        catch(error){accept({id:frameId,kind:'error',error:String(error)});}
      }else{
        void (async()=>{
          let frame:ImageBitmap|VideoFrame|undefined;
          try{
            frame=mode==='bitmap-worker'?await createImageBitmap(v):new VideoFrame(v,{timestamp:Math.round(meta.mediaTime*1e6)});
            snapshot.push(performance.now()-start);
            if(!playing||document.hidden||performance.now()-at>=180){frame.close();pending=undefined;busy=false;stale++;return;}
            worker!.postMessage({kind:'frame',frame,at,id:frameId},[frame]);
          }catch(error){frame?.close();accept({id:frameId,kind:'error',error:String(error)});}
        })();
      }
    };
    playing=true;raf=requestAnimationFrame(onRender);vfc=v.requestVideoFrameCallback(onFrame);
    const playback=performance.now();
    await v.play();
    await new Promise<void>((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('playback timeout')),Math.max(20000,v.duration*6000));
      v.onended=()=>{clearTimeout(timeout);resolve();};if(v.ended){clearTimeout(timeout);resolve();}
    });
    const elapsedMs=performance.now()-playback;
    playing=false;
    return {mode,initMs,elapsedMs,submitted,skipped,stale,ignored,failures,maxInflight,pose,
      maxQueued,replaced,accepted:results.length,effectiveHz:results.length>1?1000*(results.length-1)/(last-first):0,
      renderIntervalMs:perf(renderIntervals),inferenceMs:perf(inference),responseMs:perf(response),snapshotMs:perf(snapshot),
      playbackQuality:v.getVideoPlaybackQuality(),results,errors};
  }finally{
    playing=false;cancelAnimationFrame(raf);v.cancelVideoFrameCallback(vfc);v.pause();
    queued?.frame.close();worker?.terminate();detector?.close();v.removeAttribute('src');v.load();
  }
}
Object.assign(window,{runWorkerPosePrototype:probe});
