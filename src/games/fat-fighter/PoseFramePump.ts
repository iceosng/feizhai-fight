/** Poll only presented video frames where supported; animation frames are a
 * watchdog, not a source of duplicate pose samples. No pixel data is stored. */
export const CAPTURE_WATCHDOG_MS=180;
type VideoLike=Pick<HTMLVideoElement,'readyState'|'currentTime'|'requestVideoFrameCallback'|'cancelVideoFrameCallback'>;
type Clock={
  request: (cb: FrameRequestCallback)=>number;
  cancel: (id:number)=>void;
};
type Visibility={
  hidden:()=>boolean;
  now:()=>number;
  subscribe:(listener:()=>void)=>()=>void;
};
const browserVisibility:Visibility|undefined=typeof document==='undefined'?undefined:{
  hidden:()=>document.hidden,now:()=>performance.now(),
  subscribe:listener=>{
    document.addEventListener('visibilitychange',listener);
    return ()=>document.removeEventListener('visibilitychange',listener);
  }
};
const browserClock:Clock={request:cb=>requestAnimationFrame(cb),cancel:id=>cancelAnimationFrame(id)};

export type CaptureInterruption='stale'|'hidden'|'source';
export type CaptureControl=(()=>void)&{check:()=>void;backend?:()=>'main'|'worker';paintHz?:()=>number};

export function runPoseFramePump(
  video:VideoLike, observe:(now:number,fresh:boolean,interrupted:boolean,reason?:CaptureInterruption,metadata?:VideoFrameCallbackMetadata)=>void, clock:Clock=browserClock, watchdogMs=CAPTURE_WATCHDOG_MS, stalePollMs=watchdogMs, visibility=browserVisibility
):CaptureControl {
  let stopped=false,raf=0,vfc=0,lastPoll=-Infinity,lastFrame=-Infinity,videoTime=-Infinity;
  const usesVideoFrames=typeof video.requestVideoFrameCallback==='function'&&typeof video.cancelVideoFrameCallback==='function';
  let hidden=visibility?.hidden()??false, discontinuous=false;
  let interruption:CaptureInterruption|undefined;
  // A visibility transition is immediate, even when RAF is throttled to zero.
  // Retain frame identities; returning to the tab is not itself a new frame.
  const interrupt=(now:number,reason:CaptureInterruption='stale')=>{
    if(stopped||discontinuous&&(reason!=='hidden'||interruption==='hidden'))return;
    discontinuous=true;interruption=reason;
    lastPoll=Math.max(now,lastPoll);
    observe(lastPoll,false,true,reason);
  };
  const syncVisibility=()=>{
    const next=visibility?.hidden()??false;
    if(next===hidden)return;
    hidden=next;
    if(hidden)interrupt(visibility!.now(),'hidden');
    else videoTime=video.currentTime; // legacy path waits for a new frame
  };
  const unsubscribe=visibility?.subscribe(syncVisibility);
  const emit=(now:number,fresh:boolean,metadata?:VideoFrameCallbackMetadata)=>{
    if(stopped||hidden||!Number.isFinite(now)||now<lastPoll)return;
    if(fresh){
      // MediaPipe VIDEO mode requires strictly increasing timestamps.
      if(now<=lastFrame)return;
      // RAF may have been fully suspended or starved by a long main-thread
      // task. Never bridge that gap with a gesture, even if the next callback
      // is a fresh presentation rather than the watchdog.
      if(Number.isFinite(lastFrame)&&now-lastFrame>=watchdogMs)interrupt(now);
      if(stopped)return;
      lastFrame=now;discontinuous=false;interruption=undefined;
    }else if(!discontinuous){interrupt(now);return;}
    lastPoll=now;observe(now,fresh,false,undefined,metadata);
  };
  const presented:VideoFrameRequestCallback=(now,metadata)=>{
    if(stopped)return;
    // Reserve the next presentation before synchronous pose inference. A
    // callback registered after a 20–35ms detector call can miss the next
    // frame even though decoding kept running. JS remains single-threaded:
    // only one future callback is outstanding and stop() cancels it,
    // including stop() invoked from inside the current observer.
    vfc=video.requestVideoFrameCallback(presented);
    syncVisibility();
    // mediaTime alone is not a reliable frame sequence; presentedFrames is.
    if(video.readyState>=2&&metadata.presentedFrames!==lastPresented){
      lastPresented=metadata.presentedFrames;
      emit(now,true,metadata);
    }
  };
  let lastPresented=-1;
  const animation:FrameRequestCallback=(now)=>{
    if(stopped)return;
    syncVisibility();
    if(hidden){if(!stopped)raf=clock.request(animation);return;}
    if(!usesVideoFrames&&video.readyState>=2&&Number.isFinite(video.currentTime)&&video.currentTime!==videoTime){
      videoTime=video.currentTime;emit(now,true);
    }else if(now-lastFrame>=watchdogMs&&now-lastPoll>=stalePollMs){
      // A stopped/frozen camera has no video-frame callback. Keep polling the
      // recognition pipeline with null observations so guards/actions clear.
      emit(now,false);
    }
    if(!stopped)raf=clock.request(animation);
  };
  if(hidden)interrupt(visibility!.now(),'hidden');
  if(usesVideoFrames)vfc=video.requestVideoFrameCallback(presented);
  raf=clock.request(animation);
  const stop=()=>{
    if(stopped)return;
    stopped=true;unsubscribe?.();clock.cancel(raf);
    if(usesVideoFrames)video.cancelVideoFrameCallback(vfc);
  };
  return Object.assign(stop,{check:()=>{
    if(stopped)return;
    syncVisibility();
    const now=visibility?.now()??performance.now();
    // The game renders independently of the capture loop. Check before it
    // advances HP/time so RAF ordering after a stall cannot sneak in damage.
    if(!hidden&&Number.isFinite(lastFrame)&&now-lastFrame>=watchdogMs)interrupt(now);
  }});
}
