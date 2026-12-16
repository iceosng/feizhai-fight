import type { PoseSample } from '../../core/runtime/HumanRuntime';
import { BODY_SIDES, bodyPointVisible } from './BodyLegs';
import type { GameEvent } from '../../core/types';

export type WalkDirection = -1 | 0 | 1;

/** Sustained, slow weight shift moves across the ring. A quick slip remains
 * a separate combat action and never starts a walk on the same input. */
export class BodyFootwork {
  private neutral: number | undefined;
  private previous: {x:number;at:number} | undefined;
  private requested: WalkDirection = 0;
  private started = 0;
  private holdUntil = 0;
  reset():void {
    this.neutral = undefined;
    this.previous = undefined;
    this.requested = 0;
    this.holdUntil = 0;
  }
  update(sample: PoseSample | null, now:number, ready:boolean, guard:boolean, actions:readonly GameEvent[]):WalkDirection {
    if(!sample || !ready) { this.reset(); return 0; }
    const j=sample.joints;
    const scale=Math.max(.08,((j.left_hip.raw.y+j.right_hip.raw.y)-(j.left_shoulder.raw.y+j.right_shoulder.raw.y))*.5);
    // Camera view is mirrored. Use body center, not the moving wrist or head.
    const x= (j.left_shoulder.raw.x+j.right_shoulder.raw.x)*.19+(j.left_hip.raw.x+j.right_hip.raw.x)*.31;
    const last=this.previous;
    this.previous={x,at:now};
    if(!last || now-last.at>400 || this.neutral===undefined){
      this.neutral=x;this.requested=0;return 0;
    }
    // A brief dropped-frame gap is not a new stance. Pause walking and
    // require a fresh hold, without treating a shifted pose as neutral.
    if(now-last.at>175){this.requested=0;return 0;}
    const feetOk=BODY_SIDES.every(side=>bodyPointVisible(j[`${side}_ankle`],.48));
    const planted=feetOk && Math.abs(j.left_ankle.raw.y-j.right_ankle.raw.y) < .24*scale
      && BODY_SIDES.every(side=> j[`${side}_ankle`].raw.y - j[`${side}_hip`].raw.y > .83*scale);
    if(actions.some(e=>e.type==='attack'||e.name==='dodge'||e.name==='jump'))this.holdUntil=now+320;
    const displacement=(this.neutral-x)/scale;
    const speed=Math.abs(x-last.x)/scale/Math.max(.012,(now-last.at)*.001);
    if(!planted || guard || now < this.holdUntil || speed > 1.33 || Math.abs(displacement)<(this.requested !== 0 ? .13 : .23)){
      this.requested=0;
      if (Math.abs(displacement)<.09 && speed<.34)this.neutral+=(x-this.neutral)*.043;
      return 0;
    }
    const sign=displacement<0?-1:1;
    if(this.requested!==sign){this.requested=sign;this.started=now;return 0;}
    return now-this.started>=170?sign:0;
  }
}
