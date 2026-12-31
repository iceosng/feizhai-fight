import type {Vec3} from '../../core/types';
import type {PoseSample} from '../../core/runtime/HumanRuntime';

/** Experimental, explicit camera framing. Freeze the horizontal framing for
 * the entire capture lease; never follow a moving wrist or silently switch
 * the tracked person in the middle of a combination. */
export type PoseInputCropMode='left'|'center'|'right';
export type PoseInputCrop={x:number;width:number;sourceWidth:number};
export function parsePoseInputCrop(value:unknown):PoseInputCropMode|undefined{
  return value==='left'||value==='center'||value==='right'?value:undefined;
}
export function poseInputCrop(mode:PoseInputCropMode|undefined,w:number,h:number):PoseInputCrop|undefined{
  // A portrait or narrow camera already has little horizontal space.
  if(!mode||!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0||w/h<1.45)return;
  const width=Math.round(w*.707),space=w-width;
  if(width<1||space<1)return;
  const x=mode==='left'?0:mode==='right'?space:Math.round(space/2);
  return {x,width,sourceWidth:w};
}
/** MediaPipe image x and z are both width-normalized. World coordinates are
 * model-estimated metric coordinates, and must NOT be scaled by this ratio.
 * Points outside the crop are not evidence of visible physical joints. */
export function remapPoseCrop(raw:Vec3,confidence:number,crop:PoseInputCrop){
  const ratio=crop.width/crop.sourceWidth;
  const mapped={x:(crop.x+raw.x*crop.width)/crop.sourceWidth,y:raw.y,z:raw.z*ratio};
  const valid=Number.isFinite(raw.x)&&Number.isFinite(raw.y)&&Number.isFinite(raw.z)&&
    raw.x>=0&&raw.x<=1&&raw.y>=0&&raw.y<=1;
  return {raw:mapped,confidence:valid?confidence:0};
}

/** Optional full-body crop must first observe a real lower body. A crop that
 * selects a larger, waist-up background/foreground body is NOT evidence of
 * full-body readiness. Once acquired, the ordinary recognizer still handles
 * transient occlusion and per-action leg visibility. Reset at capture cuts. */
export class FullCropAcquisition {
  private count=0;
  private start=-Infinity;
  private previous=-Infinity;
  private acquired=false;
  private missingSince:number|undefined;
  reset(){this.count=0;this.start=-Infinity;this.previous=-Infinity;this.acquired=false;this.missingSince=undefined;}
  accept(sample:PoseSample|null,at:number):boolean{
    if(!Number.isFinite(at)){this.reset();return false;}
    if(!sample){this.missingSince??=at;if(at-this.missingSince>=250)this.reset();return false;}
    if(this.missingSince!==undefined&&at-this.missingSince>=250)this.reset();
    this.missingSince=undefined;
    if(this.acquired)return true;
    if(sample.observationTimeInvalid){this.reset();return false;}
    const t=sample.observationTime??sample.timestamp;
    const seen=(['left','right'] as const).every(side=>{
      const chain=(['shoulder','hip','knee','ankle'] as const).map(k=>sample.joints[`${side}_${k}`]);
      if(!chain.every(p=>!!p&&Number.isFinite(p.confidence)&&p.confidence>=.50&&
        p.raw.x>.015&&p.raw.x<.985&&p.raw.y>.015&&p.raw.y<.985&&Number.isFinite(p.raw.z)))return false;
      // Setup asks for a standing person. Seated rowing can have confident
      // model-estimated joints yet its knees sit at/above the hip; the
      // projected chain must be ordered, not just high-confidence. Only
      // acquisition uses this, never the subsequent kick/squat/guard.
      return chain.slice(1).every((p,i)=>p.raw.y-chain[i].raw.y>.025);
    });
    if(!seen||!Number.isFinite(t)){this.reset();return false;}
    if(t<=this.previous){this.reset();return false;}
    if(t-this.previous>180){this.count=0;this.start=t;}
    if(this.count===0)this.start=t;
    this.previous=t;this.count++;
    this.acquired=this.count>=3&&t-this.start>=60;
    return this.acquired;
  }
}
