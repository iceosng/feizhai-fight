/** Poll only presented video frames where supported; animation frames are a
 * watchdog, not a source of duplicate pose samples. No pixel data is stored. */
export const CAPTURE_WATCHDOG_MS=180;
type VideoLike=Pick<HTMLVideoElement,'readyState'|'currentTime'|'requestVideoFrameCallback'|'cancelVideoFrameCallback'>;
type Clock={
  request: (cb: FrameRequestCallback)=>number;
  cancel: (id:number)=>void;
};
const browserClock:Clock={request:cb=>requestAnimationFrame(cb),cancel:id=>cancelAnimationFrame(id)};

export function runPoseFramePump(
  video:VideoLike, observe:(now:number,fresh:boolean)=>void, clock:Clock=browserClock, watchdogMs=CAPTURE_WATCHDOG_MS, stalePollMs=watchdogMs
):()=>void {
  let stopped=false,raf=0,vfc=0,lastPoll=-Infinity,lastFrame=-Infinity,videoTime=-Infinity;
  const usesVideoFrames=typeof video.requestVideoFrameCallback==='function'&&typeof video.cancelVideoFrameCallback==='function';
  const emit=(now:number,fresh:boolean)=>{
    if(stopped||!Number.isFinite(now)||now<lastPoll)return;
    if(fresh){
      // MediaPipe VIDEO mode requires strictly increasing timestamps.
      if(now<=lastFrame)return;
      lastFrame=now;
    }
    lastPoll=now;observe(now,fresh);
  };
  const presented:VideoFrameRequestCallback=(now,metadata)=>{
    if(stopped)return;
    // mediaTime alone is not a reliable frame sequence; presentedFrames is.
    if(video.readyState>=2&&metadata.presentedFrames!==lastPresented){
      lastPresented=metadata.presentedFrames;
      emit(now,true);
    }
    if(!stopped)vfc=video.requestVideoFrameCallback(presented);
  };
  let lastPresented=-1;
  const animation:FrameRequestCallback=(now)=>{
    if(stopped)return;
    if(!usesVideoFrames&&video.readyState>=2&&Number.isFinite(video.currentTime)&&video.currentTime!==videoTime){
      videoTime=video.currentTime;emit(now,true);
    }else if(now-lastFrame>=watchdogMs&&now-lastPoll>=stalePollMs){
      // A stopped/frozen camera has no video-frame callback. Keep polling the
      // recognition pipeline with null observations so guards/actions clear.
      emit(now,false);
    }
    if(!stopped)raf=clock.request(animation);
  };
  if(usesVideoFrames)vfc=video.requestVideoFrameCallback(presented);
  raf=clock.request(animation);
  return ()=>{
    if(stopped)return;
    stopped=true;clock.cancel(raf);
    if(usesVideoFrames)video.cancelVideoFrameCallback(vfc);
  };
}
