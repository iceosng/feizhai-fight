import type { GameEvent } from '../../core/types';
import type { BodyFrame } from './BodyRecognition';
import { BodyPosePipeline } from './BodyPosePipeline';
import { openPoseCapture } from './PoseCapture';
import type { CaptureControl } from './PoseFramePump';
import { drawPoseSkeleton } from './PoseSkeleton';
import type { PoseProfile } from './PoseProfile';
import type { Game } from './Game';
import { cameraFraming, withCaptureCadence, type CameraFraming } from './CameraFraming';
import { CaptureCadence } from './CaptureCadence';

export async function startBodyCamera(
  video: HTMLVideoElement, canvas: HTMLCanvasElement, game: Pick<Game,'setCameraWalk'|'observeBody'|'clearBodyCamera'|'onPlayerAttack'|'onPlayerDodge'|'onPlayerJump'>,
  onTracking: (ready: boolean) => void, onGuard: (held: boolean) => void, onPractice?: (event: GameEvent) => boolean,
  onLegs?: (status: BodyFrame['legs']) => void, profile:PoseProfile='full', onFraming?: (status:CameraFraming) => void, isActive:()=>boolean=()=>true
): Promise<CaptureControl> {
  const pipeline=new BodyPosePipeline(profile);
  const ctx=canvas.getContext('2d')!;
  let tracked=false,guarding=false,legStatus:BodyFrame['legs']|undefined,framingKey='';
  const cadence=new CaptureCadence();
  let pendingKey="",pendingAt=-Infinity;
  const setGuard=(active:boolean)=>{
    if(guarding!==active)onGuard(active);
    guarding=active;
  };
  const stop=await openPoseCapture(video,({now,sample,width,height,interrupted,interruptionReason,fresh})=>{
    if(!isActive())return;
    const output=interrupted?pipeline.interrupt(now,interruptionReason==='stale'):pipeline.step(sample,now);
    if(output.ready!==tracked){tracked=output.ready;onTracking(tracked);}
    if(onFraming){
      const frame=withCaptureCadence(cameraFraming(profile,sample,output,width/Math.max(1,height)),cadence.update(now,fresh,!!interrupted));
      const key=frame.reason+':'+frame.ready;
      // Preserve the brief shoulder-turn distance/side advisory debounce.
      // Wrist/face loss and one-arm recovery report immediately so setup
      // cannot continue on stale arm framing.
      const advisory=frame.reason==='distance'||frame.reason==='side-view';
      if(key!==pendingKey){pendingKey=key;pendingAt=now;}
      if(key!==framingKey&&(!advisory||now-pendingAt>=350)){framingKey=key;onFraming(frame);}
    }
    setGuard(output.guard);
    game.setCameraWalk(output.walk);
    if(legStatus!==output.legs){legStatus=output.legs;onLegs?.(legStatus);}
    game.observeBody(output.pose,width/Math.max(1,height),output.legs==='ready');
    drawPoseSkeleton(canvas,ctx,sample,width,height,output.legs,output.visible);
    for(const event of output.events){
      if(onPractice?.(event))continue;
      if(event.type==='attack')game.onPlayerAttack({...event,payload:{...event.payload,input:'body'}});
      if(event.name==='dodge')game.onPlayerDodge(event);
      if(event.name==='jump')game.onPlayerJump(event.timestamp);
    }
  },profile);
  return Object.assign(()=>{
    stop();
    if(isActive()){
      setGuard(false);
      game.setCameraWalk(0);
      game.clearBodyCamera();
    }else guarding=false;
  },{check:stop.check});
}
