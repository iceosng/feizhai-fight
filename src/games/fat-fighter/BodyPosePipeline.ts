import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { BodyRecognition, type BodyFrame } from './BodyRecognition';
import { BodyFootwork } from './BodyFootwork';

/** One pipeline for the real game and the diagnostic player. */
export class BodyPosePipeline {
  private readonly recognition=new BodyRecognition();
  private readonly footwork=new BodyFootwork();

  step(sample:PoseSample|null, now:number):BodyFrame & {walk:-1|0|1} {
    const output=this.recognition.update(sample,now);
    const walk=this.footwork.update(output.visible?sample:null,now,
      output.ready&&output.legs==='ready',output.guard,output.events);
    return {...output,walk};
  }
}
