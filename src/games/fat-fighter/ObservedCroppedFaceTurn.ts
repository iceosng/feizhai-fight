import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName,Vec3} from '../../core/types';
type Side='left'|'right';
type A={shoulder:Vec3;wrist:Vec3;confidence:number;depth:number};
export type CropTurnFrame={source:number;wall:number;span:number;noseY:number;minEyeY:number;minEarY:number;eyeWidth:number;arms:Record<Side,A>};
const sides=['left','right']as const;
export function cropTurnFrame(s:PoseSample,now:number):CropTurnFrame|undefined{
 const j=s.joints,t=s.observationTime,a=s.imageAspect;
 if(!s.metricExpected||!s.worldJoints||!Number.isFinite(t)||s.observationTimeInvalid||!Number.isFinite(now)||!a||!Number.isFinite(a))return;
 const face=['nose','left_eye','right_eye','left_ear','right_ear']as const;
 if(face.some(k=>!j[k]||!Number.isFinite(j[k].confidence)||j[k].confidence<.90||!Object.values(j[k].raw).every(Number.isFinite)||j[k].raw.y<-.025||j[k].raw.y>1.025))return;
 const arms={}as Record<Side,A>;
 for(const side of sides){
  const keys=[side+'_shoulder',side+'_elbow',side+'_wrist']as JointName[];
  if(keys.some(k=>!j[k]||!Number.isFinite(j[k].confidence)||j[k].confidence<.84||!Object.values(j[k].raw).every(Number.isFinite)||j[k].raw.x<.015||j[k].raw.x>.985||j[k].raw.y<.015||j[k].raw.y>.985))return;
  const shoulder=j[keys[0]].raw,wrist=j[keys[2]].raw;
  arms[side]={shoulder,wrist,confidence:Math.min(...keys.map(k=>j[k].confidence)),depth:wrist.z-shoulder.z};
 }
 const l=arms.left.shoulder,r=arms.right.shoulder,span=Math.hypot(l.x-r.x,l.y-r.y);
 return {source:t!,wall:now,span,noseY:j.nose.raw.y,minEyeY:Math.min(j.left_eye.raw.y,j.right_eye.raw.y),minEarY:Math.min(j.left_ear.raw.y,j.right_ear.raw.y),eyeWidth:Math.abs(j.left_eye.raw.x-j.right_eye.raw.x),arms};
}
/** Veto only: two actually observed top-cropped face frames followed by a
 * tight turn in which projected reach falsely grows as the shoulder
 * denominator collapses. Real wrist and camera-depth both retreat.
 * A dropped source observation is not synthesized or interpreted as a strike. */
export function croppedFaceTurnVeto(f:readonly CropTurnFrame[],side:Side){
 if(f.length!==3)return false;const [a,b,p]=f;
 if(f.some(x=>![x.source,x.wall,x.span,x.noseY,x.minEyeY,x.minEarY,x.eyeWidth,...sides.flatMap(s=>[x.arms[s].confidence,x.arms[s].depth,...Object.values(x.arms[s].shoulder),...Object.values(x.arms[s].wrist)])].every(Number.isFinite)))return false;
 const s1=b.source-a.source,s2=p.source-b.source,w1=b.wall-a.wall,w2=p.wall-b.wall;
 if(s1<70||s1>95||s2<145||s2>175||w1<40||w1>120||w2<105||w2>190||Math.abs(w1-s1)>35||Math.abs(w2-s2)>40)return false;
 if(![a,b].every(q=>q.noseY<=.055&&q.minEyeY<=.025&&q.minEarY<=.020&&q.eyeWidth>=.026&&q.span>=.15&&q.span<=.24)||p.noseY>.11||p.eyeWidth>.016||p.span/b.span>.48)return false;
 const x=a.arms[side],y=b.arms[side],z=p.arms[side];
 const dx=z.wrist.x-y.wrist.x,ds=z.shoulder.x-y.shoulder.x;
 return [x,y,z].every(q=>q.confidence>=.90)&&dx*ds>0&&Math.abs(ds)>=.055&&Math.abs(dx)>=.025&&Math.abs(dx)<=.075&&Math.abs(dx)<Math.abs(ds)*.78&&
  z.depth-x.depth>=.045&&z.depth-y.depth>=.060&&z.wrist.y-y.wrist.y>=-.01&&z.wrist.y-z.shoulder.y>=.11;
}
export class ObservedCroppedFaceTurn{
 private frames:CropTurnFrame[]=[];
 reset(){this.frames=[];}
 update(sample:PoseSample|null,now:number){const q=sample?cropTurnFrame(sample,now):undefined;if(!q){this.reset();return;}if(this.frames.length&&(q.source<=this.frames[this.frames.length-1].source||q.wall<=this.frames[this.frames.length-1].wall||q.source-this.frames[this.frames.length-1].source>175))this.reset();this.frames.push(q);this.frames=this.frames.slice(-3);}
 blocks(side:Side){return croppedFaceTurnVeto(this.frames,side);}
}
