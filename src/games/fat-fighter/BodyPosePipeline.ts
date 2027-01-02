import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { BodyRecognition, type BodyFrame } from './BodyRecognition';
import { type PoseProfile } from './PoseProfile';
import { UpperBodyRecognition } from './UpperBodyRecognition';
import type { MotionTeacher } from './PersonalMotionModel';
import { BodyFootwork } from './BodyFootwork';
import { PoseContinuity } from './PoseContinuity';

/** Capture timing is shared; each mode owns an independent recognizer. */
export class BodyPosePipeline {
  private readonly full?:BodyRecognition;
  private readonly upper?:UpperBodyRecognition;
  private readonly continuity:PoseContinuity;
  constructor(profile:PoseProfile='full',teacher?:MotionTeacher){
    this.continuity=new PoseContinuity(profile);
    if(profile==='upper')this.upper=new UpperBodyRecognition(teacher);
    else this.full=new BodyRecognition();
  }
  private readonly footwork=new BodyFootwork();
  private heldGap?:ReturnType<UpperBodyRecognition['prepareHeldGap']>;
  private lastCapture=-Infinity;
  private lastObservation=-Infinity;
  private last: (BodyFrame & {walk:-1|0|1;pose:PoseSample|null}) | undefined;

  fullDiagnosticSnapshot(now:number){return this.full?.diagnosticSnapshot(now)??null;}

  upperDiagnosticSnapshot(now:number){return this.upper?.diagnosticSnapshot(now)??null;}

  interrupt(now:number,stale=false):ReturnType<BodyPosePipeline['step']> {
    const hold=stale?this.upper?.prepareHeldGap(now):undefined;
    this.continuity.reset();
    const output=this.resetMotion(now);
    // Reset still revokes readiness, guard, candidates and renderer. Only
    // an already-fired, non-attacking return reservation may be checked
    // on the next actual geometrically continuous frame.
    this.heldGap=hold;
    return output;
  }

  private resetMotion(now:number):ReturnType<BodyPosePipeline['step']> {
    this.full?.interrupt();
    this.footwork.reset();
    // A null sample resets upper history, clears pose, and revokes readiness.
    // Keep lastCapture monotonic so an old sample cannot be reused.
    this.last=undefined;this.lastObservation=-Infinity;
    return this.step(null,now);
  }

  step(sample:PoseSample|null, now:number):BodyFrame & {walk:-1|0|1;pose:PoseSample|null} {
    if(sample && (!Number.isFinite(sample.timestamp) || sample.timestamp<=this.lastCapture)){
      if(this.last&&now-this.lastObservation<180)return {...this.last,events:[]};
      sample=null;
    }
    if(sample){
      this.lastCapture=sample.timestamp;this.lastObservation=now;
      const discontinuity=this.continuity.observe(sample,now);
      if(discontinuity){
        // Drop the discontinuous sample rather than treating it as motion.
        // Keep the new geometric anchor so alternating subjects never warm up.
        return this.last={...this.resetMotion(now),discontinuity};
      }
    }
    if(this.upper){
      const hold=this.heldGap;this.heldGap=undefined;
      const output=this.upper.update(sample,now,sample?hold:undefined);
      return this.last={...output,...(this.upper.cameraAxisContactHold()?{cameraAxisTurnContactHold:true}:{}),upperArms:output.visible&&sample?this.upper.armAvailability(now,!!sample.metricExpected||!!sample.worldJoints):undefined,walk:0,pose:output.visible&&sample?this.upper.avatar(sample):null};
    }
    const output=this.full!.update(sample,now);
    const walk=this.footwork.update(output.visible?sample:null,now,
      output.ready&&output.legs==='ready',output.guard,output.events);
    return this.last={...output,walk,pose:output.visible?sample:null};
  }
}
