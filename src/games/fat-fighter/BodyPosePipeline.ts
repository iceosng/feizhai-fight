import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { BodyRecognition, type BodyFrame } from './BodyRecognition';
import { type PoseProfile } from './PoseProfile';
import { UpperBodyRecognition } from './UpperBodyRecognition';
import type { MotionTeacher } from './PersonalMotionModel';
import { BodyFootwork } from './BodyFootwork';

/** Capture timing is shared; each mode owns an independent recognizer. */
export class BodyPosePipeline {
  private readonly full?:BodyRecognition;
  private readonly upper?:UpperBodyRecognition;
  constructor(profile:PoseProfile='full',teacher?:MotionTeacher){
    if(profile==='upper')this.upper=new UpperBodyRecognition(teacher);
    else this.full=new BodyRecognition();
  }
  private readonly footwork=new BodyFootwork();
  private lastCapture=-Infinity;
  private lastObservation=-Infinity;
  private last: (BodyFrame & {walk:-1|0|1;pose:PoseSample|null}) | undefined;

  interrupt(now:number):ReturnType<BodyPosePipeline['step']> {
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
    if(sample){this.lastCapture=sample.timestamp;this.lastObservation=now;}
    if(this.upper){
      const output=this.upper.update(sample,now);
      return this.last={...output,walk:0,pose:output.visible&&sample?this.upper.avatar(sample):null};
    }
    const output=this.full!.update(sample,now);
    const walk=this.footwork.update(output.visible?sample:null,now,
      output.ready&&output.legs==='ready',output.guard,output.events);
    return this.last={...output,walk,pose:output.visible?sample:null};
  }
}
