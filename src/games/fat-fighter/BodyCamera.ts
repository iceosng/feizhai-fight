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
  onLegs?: (status: BodyFrame['legs']) => void, profile:PoseProfile='full', onFraming?: (status:CameraFraming) => void, isActive:()=>boolean=()=>true, onHardReset?:()=>void, canUseInput:()=>boolean=()=>true
): Promise<CaptureControl> {
  const pipeline=new BodyPosePipeline(profile);
  const ctx=canvas.getContext('2d')!;
  let tracked=false,guarding=false,legStatus:BodyFrame['legs']|undefined,framingKey='';
  const cadence=new CaptureCadence();
  let pendingKey="",pendingAt=-Infinity,rearTurnAdmission=false,cameraAxisTurnAdmittedAt=-Infinity;
  const setGuard=(active:boolean)=>{
    if(guarding!==active)onGuard(active);
    guarding=active;
  };
  const stop=await openPoseCapture(video,({now,sample,width,height,interrupted,interruptionReason,fresh,fullCropWaiting})=>{
    if(!isActive())return;
    const output=interrupted?pipeline.interrupt(now,interruptionReason==='stale'):pipeline.step(sample,now);
    if(interrupted||output.discontinuity||output.invalidFullGeometry){
      // A subject cut or watchdog must not carry the initial framing release
      // over to a different/reflected person. Clear before any new callbacks.
      onHardReset?.();
      framingKey='';pendingKey='';pendingAt=-Infinity;rearTurnAdmission=false;cameraAxisTurnAdmittedAt=-Infinity;
    }
    // Only an already admitted game may retain its current input release
    // briefly to finish a proven leg contact. Never acquire readiness on a
    // rear-facing observation; hard cuts and missing samples still cancel.
    if(!output.rearTurnContactHold||fullCropWaiting||output.rearTurnStrike)rearTurnAdmission=false;
    if(!output.cameraAxisTurnContactHold||fullCropWaiting||output.cameraAxisTurnStrike&&output.events.length>0)cameraAxisTurnAdmittedAt=-Infinity;
    const retainingProfileTurn=profile==='upper'&&now-cameraAxisTurnAdmittedAt<=150&&!!output.cameraAxisTurnContactHold&&!fullCropWaiting&&!interrupted&&!output.discontinuity&&!output.invalidFullGeometry&&tracked&&canUseInput();
    const retainingTurn=retainingProfileTurn||(profile==='full'&&rearTurnAdmission&&!!output.rearTurnContactHold&&!fullCropWaiting&&!interrupted&&!output.discontinuity&&!output.invalidFullGeometry&&tracked&&canUseInput());
    const cadenceState=onFraming?cadence.update(now,fresh,!!interrupted):undefined;
    if(onFraming&&!retainingTurn){
      const frame=withCaptureCadence(cameraFraming(profile,sample,output,width/Math.max(1,height),fullCropWaiting),cadenceState!);
      const key=frame.reason+':'+frame.ready+':'+frame.text;
      // Preserve the brief shoulder-turn distance/side advisory debounce.
      // Wrist/face loss and one-arm recovery report immediately so setup
      // cannot continue on stale arm framing.
      const advisory=frame.reason==='distance'||frame.reason==='side-view';
      if(key!==pendingKey){pendingKey=key;pendingAt=now;}
      if(key!==framingKey&&(!advisory||now-pendingAt>=350)){framingKey=key;onFraming(frame);}
    }
    // Publish current framing before the readiness transition; otherwise
    // stale framing from the previous subject could briefly release combat.
    if(!retainingTurn&&output.ready!==tracked){tracked=output.ready;onTracking(tracked);}
    // While entry/re-entry is pending, keep the preview for correction but
    // never let an unaccepted subject hold guard or drive the player's rig.
    // Recompute after callbacks so a held guard can activate on the first
    // genuinely admitted sample, rather than needing an extra hand twitch.
    const admitted=canUseInput();
    setGuard(admitted&&!retainingTurn&&output.guard);
    game.setCameraWalk(admitted&&!retainingTurn?output.walk:0);
    if(legStatus!==output.legs){legStatus=output.legs;onLegs?.(legStatus);}
    game.observeBody(admitted&&!retainingTurn?output.pose:null,width/Math.max(1,height),admitted&&!retainingTurn&&output.legs==='ready');
    drawPoseSkeleton(canvas,ctx,sample,width,height,output.legs,output.visible);
    for(const event of output.events){
      if(retainingProfileTurn||retainingTurn&&(!output.rearTurnStrike||!event.name.startsWith('kick_')))continue;
      if(onPractice?.(event))continue;
      if(event.type==='attack'){
        const accepted=game.onPlayerAttack({...event,payload:{...event.payload,input:'body'}});
        if(output.rearTurnStrike&&event.name.startsWith('kick_'))rearTurnAdmission=accepted===true&&admitted&&!fullCropWaiting;
        if(output.cameraAxisTurnStrike&&event.name.startsWith('punch_'))cameraAxisTurnAdmittedAt=accepted===true&&admitted&&!fullCropWaiting?now:-Infinity;
      }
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
  },{check:stop.check,backend:stop.backend,paintHz:stop.paintHz});
}
