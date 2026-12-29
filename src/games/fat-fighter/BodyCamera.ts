import type { GameEvent } from '../../core/types';
import type { BodyFrame } from './BodyRecognition';
import { BodyPosePipeline } from './BodyPosePipeline';
import { openPoseCapture } from './PoseCapture';
import type { CaptureControl } from './PoseFramePump';
import { drawPoseSkeleton } from './PoseSkeleton';
import type { PoseProfile } from './PoseProfile';
import type { Game } from './Game';
import { cameraFraming, type CameraFraming } from './CameraFraming';

export async function startBodyCamera(
  video: HTMLVideoElement, canvas: HTMLCanvasElement, game: Pick<Game,'setCameraWalk'|'observeBody'|'clearBodyCamera'|'onPlayerAttack'|'onPlayerDodge'|'onPlayerJump'>,
  onTracking: (ready: boolean) => void, onGuard: (held: boolean) => void, onPractice?: (event: GameEvent) => boolean,
  onLegs?: (status: BodyFrame['legs']) => void, profile:PoseProfile='full', onFraming?: (status:CameraFraming) => void, isActive:()=>boolean=()=>true
): Promise<CaptureControl> {
  const pipeline=new BodyPosePipeline(profile);
  const ctx=canvas.getContext('2d')!;
  let tracked=false,guarding=false,legStatus:BodyFrame['legs']|undefined,framingKey='';
  let pendingDistanceAt:number|undefined;
  const setGuard=(active:boolean)=>{
    if(guarding!==active)onGuard(active);
    guarding=active;
  };
  const stop=await openPoseCapture(video,({now,sample,width,height,interrupted})=>{
    if(!isActive())return;
    const output=interrupted?pipeline.interrupt(now):pipeline.step(sample,now);
    if(output.ready!==tracked){tracked=output.ready;onTracking(tracked);}
    if(onFraming){
      const frame=cameraFraming(profile,sample,output,width/Math.max(1,height));
      // Do not flash a distance warning during a brief shoulder turn.
      if(frame.reason==='distance'||frame.reason==='side-view')pendingDistanceAt??=now;else pendingDistanceAt=undefined;
      const key=frame.reason+':'+frame.ready;
      if(key!==framingKey&&(pendingDistanceAt===undefined||now-pendingDistanceAt>=350)){framingKey=key;onFraming(frame);}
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
