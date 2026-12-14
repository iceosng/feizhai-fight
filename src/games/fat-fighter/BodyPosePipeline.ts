import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { BodyRecognition, type BodyFrame } from './BodyRecognition';
import { UpperTorso, type PoseProfile } from './PoseProfile';
import { BodyFootwork } from './BodyFootwork';

/** One pipeline for the real game and the diagnostic player. */
export class BodyPosePipeline {
  private readonly recognition:BodyRecognition;
  private readonly upper?:UpperTorso;
  constructor(profile:PoseProfile='full'){
    this.recognition=new BodyRecognition(profile);
    if(profile==='upper')this.upper=new UpperTorso();
  }
  private readonly footwork=new BodyFootwork();
  private lastCapture=-Infinity;
  private lastObservation=-Infinity;
  private last: (BodyFrame & {walk:-1|0|1;pose:PoseSample|null}) | undefined;

  step(sample:PoseSample|null, now:number):BodyFrame & {walk:-1|0|1;pose:PoseSample|null} {
    if(sample && (!Number.isFinite(sample.timestamp) || sample.timestamp<=this.lastCapture)){
      if(this.last&&now-this.lastObservation<180)return {...this.last,events:[]};
      sample=null;
    }
    if(sample){this.lastCapture=sample.timestamp;this.lastObservation=now;}
    const pose=sample&&this.upper?this.upper.adapt(sample,now):sample;
    const output=this.recognition.update(pose,now);
    const walk=this.upper?0:this.footwork.update(output.visible?sample:null,now,
      output.ready&&output.legs==='ready',output.guard,output.events);
    return this.last={...output,walk,pose:output.visible?pose:null};
  }
}
