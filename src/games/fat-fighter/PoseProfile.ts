import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { JointName, Vec3 } from '../../core/types';
import { BODY_SIDES, bodyPointVisible } from './BodyLegs';

export type PoseProfile = 'full' | 'upper';
export const isPoseMode = (mode:string):mode is 'body'|'upper' => mode==='body'||mode==='upper';

export const UPPER_JOINTS=new Set<JointName>(['nose','left_eye','right_eye','left_ear','right_ear',
  'left_shoulder','right_shoulder','left_elbow','right_elbow','left_wrist','right_wrist']);
export interface UpperReference {center:Vec3;unit:number}

/** Shoulder-only calibration; the renderer may build its own virtual pelvis,
 * but the arm/evasion classifier receives only this shoulder reference. */
export class UpperTorso {
  private length=0;
  private last=-Infinity;

  reset(){this.length=0;this.last=-Infinity;}

  measure(sample:PoseSample, now:number):UpperReference|null {
    const j=sample.joints;
    if(!BODY_SIDES.every(side=>bodyPointVisible(j[`${side}_shoulder`],.50)))return null;
    const l=j.left_shoulder.raw,r=j.right_shoulder.raw;
    const span=Math.hypot(l.x-r.x,.75*(l.y-r.y),Math.min(Math.abs(l.z-r.z),Math.abs(l.x-r.x)*.70));
    if(span<.047||Math.abs(l.x-r.x)<.039)return null;
    const measured=Math.max(.085,Math.min(.62,span*1.55));
    const dt=now-this.last;
    this.length=dt>180||!this.length?measured:this.length+(measured-this.length)*(1-Math.exp(-Math.max(0,dt)/240));
    this.last=now;
    return {center:{x:(l.x+r.x)*.5,y:(l.y+r.y)*.5,z:(l.z+r.z)*.5},unit:this.length};
  }

  avatar(sample:PoseSample, ref:UpperReference):PoseSample {
    const j=sample.joints,{x,y,z}=ref.center;
    const joints={...j};
    for(const side of BODY_SIDES){
      const s=j[`${side}_shoulder`].raw;
      joints[`${side}_hip`]={raw:{x:x+(s.x-x)*.64,y:y+ref.unit,z},confidence:Math.min(j.left_shoulder.confidence,j.right_shoulder.confidence)};
      for(const k of ['knee','ankle','heel','foot'] as const){
        joints[`${side}_${k}`]={raw:joints[`${side}_hip`].raw,confidence:0};
      }
    }
    return {...sample,source:'upper-torso-anchor',joints};
  }
}
