/** Optional, session-local motion calibration. No imported recordings or
 * self-labelled game predictions become a player profile. */
export type MotionKind='punch'|'hook'|'uppercut'|'slash';
export type MotionLabel=MotionKind|'none';
export type MotionSide='left'|'right';
export type MotionCandidate={side:MotionSide;at:number;peakAt:number;features:readonly number[];rule:MotionKind;ruleAllowed:boolean};
export type MotionTeacher=(candidate:MotionCandidate)=>MotionLabel|undefined;
type Example={label:MotionLabel;features:number[]};
const labels=new Set<MotionLabel>(['punch','hook','uppercut','slash','none']);
// All feature units are shoulder-normalized; the elbow samples are degrees/90.
const scales=[.6,.6,.6,.6,.6,.45,.6,.6,.5,.5,.5,.5,.5,.5,.5,.5];
const valid=(x:readonly number[])=>x.length===scales.length&&x.every(Number.isFinite);
const distance=(a:readonly number[],b:readonly number[])=>Math.sqrt(a.reduce((sum,v,i)=>sum+((v-b[i])/scales[i])**2,0)/scales.length);
export class PersonalMotionModel {
  private examples:Record<MotionSide,Example[]>={left:[],right:[]};
  addConfirmed(side:MotionSide,label:MotionLabel,features:readonly number[]):boolean {
    if(!(side==='left'||side==='right')||!labels.has(label)||!valid(features))return false;
    const own=this.examples[side];
    if(own.filter(e=>e.label===label).length>=24)return false;
    own.push({label,features:[...features]});return true;
  }
  clear(){this.examples={left:[],right:[]};}
  predict(candidate:MotionCandidate):MotionLabel|undefined {
    if(!valid(candidate.features))return;
    const examples=this.examples[candidate.side];
    // Require independent positive demonstrations of multiple actions;
    // an untrained class can never be fabricated from a single sample.
    const supported=[...labels].filter(label=>examples.filter(e=>e.label===label).length>=2);
    if(supported.filter(l=>l!=='none').length<2)return;
    const nearest=supported.map(label=>{
      const ds=examples.filter(e=>e.label===label).map(e=>distance(e.features,candidate.features)).sort((a,b)=>a-b);
      return {label,distance:(ds[0]+ds[1])*.5};
    }).sort((a,b)=>a.distance-b.distance);
    if(nearest[0].distance>.85||nearest[0].distance>nearest[1].distance*.76)return;
    return nearest[0].label;
  }
}
