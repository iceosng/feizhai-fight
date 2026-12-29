// Diagnostic only: it never changes any recognition threshold.
import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { JointName, Vec3 } from '../../core/types';
import type { PoseProfile } from './PoseProfile';

export type CalibrationPhase = 'guard'|'left'|'right';
export const CALIBRATION_STEPS: readonly CalibrationPhase[]=['guard','left','right'];
export const CALIBRATION_MS={guard:3000,left:5000,right:5000} as const;
const sides=['left','right'] as const;
type Side=typeof sides[number];
const quantile=(values:number[],fraction:number):number|null=>{
  if(!values.length)return null;
  const sorted=[...values].sort((a,b)=>a-b);
  const at=(sorted.length-1)*fraction,i=Math.floor(at);
  return sorted[i]+(sorted[Math.min(i+1,sorted.length-1)]-sorted[i])*(at-i);
};
type Point = {rel:Vec3;angle:number|null};
type Reading = {timestamp:number;scale:number; arms:Record<Side,Point>};
type ArmStats={xy:number[];depth:number[];angles:number[]};
type PhaseData={fresh:number;valid:number;gaps:number;duration:number;scales:number[];
  left:ArmStats;right:ArmStats};
const armStats=():ArmStats=>({xy:[],depth:[],angles:[]});
const phaseData=():PhaseData=>({fresh:0,valid:0,gaps:0,duration:0,scales:[],left:armStats(),right:armStats()});
const finite=(v:Vec3)=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);

function read(sample:PoseSample,profile:PoseProfile,aspect:number):Reading|null {
  if(!Number.isFinite(sample.timestamp)||!Number.isFinite(aspect)||aspect<.4||aspect>4)return null;
  const names:JointName[]=['nose','left_shoulder','right_shoulder','left_elbow','right_elbow','left_wrist','right_wrist'];
  if(profile==='full')names.push('left_hip','right_hip');
  const coords:Partial<Record<JointName,Vec3>>={};
  for(const name of names){
    const j=sample.joints[name];
    if(!j||!(Number.isFinite(j.confidence)&&j.confidence>=.75&&j.confidence<=1)||!finite(j.raw)||j.raw.x<-.05||j.raw.x>1.05||j.raw.y<-.05||j.raw.y>1.05)return null;
    coords[name]={x:j.raw.x*aspect,y:j.raw.y,z:j.raw.z*aspect};
  }
  const at=(n:JointName)=>coords[n]!;
  const mid=(a:Vec3,b:Vec3):Vec3=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
  const distXY=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.y-b.y);
  const center=mid(at('left_shoulder'),at('right_shoulder'));
  const width=distXY(at('left_shoulder'),at('right_shoulder'));
  const scale=profile==='full'?distXY(center,mid(at('left_hip'),at('right_hip'))):width;
  // Refuse very small / edge-on skeletons. A tiny denominator amplifies jitter.
  if(scale<.09||scale>1||width<.08||Math.abs(at('left_shoulder').z-at('right_shoulder').z)>width*.9)return null;
  const arms={} as Record<Side,Point>;
  for(const side of sides){
    const sho=at(`${side}_shoulder`),elb=at(`${side}_elbow`),wri=at(`${side}_wrist`);
    const ax=sho.x-elb.x,ay=sho.y-elb.y,bx=wri.x-elb.x,by=wri.y-elb.y,den=Math.hypot(ax,ay)*Math.hypot(bx,by);
    const angle=den>.0001?Math.acos(Math.max(-1,Math.min(1,(ax*bx+ay*by)/den)))*180/Math.PI:null;
    arms[side]={rel:{x:(wri.x-sho.x)/scale,y:(wri.y-sho.y)/scale,z:(wri.z-sho.z)/scale},angle};
  }
  return {timestamp:sample.timestamp,scale,arms};
}
export class PoseCalibration {
  readonly data:Record<CalibrationPhase,PhaseData>={guard:phaseData(),left:phaseData(),right:phaseData()};
  private phase:CalibrationPhase|null=null;
  private previous:Reading|null=null;
  private lastTimestamp=-Infinity;
  constructor(readonly profile:PoseProfile){}
  begin(phase:CalibrationPhase):void{
    this.phase=phase;this.previous=null;this.lastTimestamp=-Infinity;this.data[phase]=phaseData();
  }
  observe(sample:PoseSample|null,fresh:boolean,aspect:number):void{
    if(!this.phase)return;
    const d=this.data[this.phase];
    if(!fresh)return;
    if(sample&&Number.isFinite(sample.timestamp)&&sample.timestamp<=this.lastTimestamp)return;
    if(sample&&Number.isFinite(sample.timestamp))this.lastTimestamp=sample.timestamp;
    d.fresh++;
    const current=sample?read(sample,this.profile,aspect):null;
    if(!current){this.previous=null;return;}
    d.valid++;d.scales.push(current.scale);
    for(const side of sides){
      const point=current.arms[side];
      if(point.angle!==null)d[side].angles.push(point.angle);
    }
    if(this.previous){
      const dt=current.timestamp-this.previous.timestamp;
      if(dt>=8&&dt<=150){
        d.duration+=dt;
        for(const side of sides){
          const a=current.arms[side].rel,b=this.previous.arms[side].rel;
          d[side].xy.push(Math.hypot(a.x-b.x,a.y-b.y)*1000/dt);
          d[side].depth.push(Math.abs(a.z-b.z)*1000/dt);
        }
      }else d.gaps++;
    }
    this.previous=current;
  }
  end():void{this.phase=null;this.previous=null;}
  summary(){
    const phases=Object.fromEntries(CALIBRATION_STEPS.map(p=>{
      const d=this.data[p];const ratio=d.fresh?d.valid/d.fresh:0;
      const scale10=quantile(d.scales,.1),scale90=quantile(d.scales,.9);
      const stable=scale10!==null&&scale90!==null&&scale10>=.8*scale90;
      const sufficient=d.valid>=25&&ratio>=.8&&d.duration>=1200&&stable;
      return [p,{fresh:d.fresh,valid:d.valid,ratio,gaps:d.gaps,seconds:d.duration/1000,stable,sufficient}];
    })) as Record<CalibrationPhase,{fresh:number;valid:number;ratio:number;gaps:number;seconds:number;stable:boolean;sufficient:boolean}>;
    const arms=Object.fromEntries(sides.map(side=>{
      const guard=this.data.guard[side],punch=this.data[side][side];
      const noiseXY=quantile(guard.xy,.95),noiseDepth=quantile(guard.depth,.95);
      const motionXY=quantile(punch.xy,.85),motionDepth=quantile(punch.depth,.85);
      const q=(noise:number|null,motion:number|null)=>noise!==null&&motion!==null&&motion>Math.max(.3,noise*2.5);
      const separation=q(noiseXY,motionXY)||q(noiseDepth,motionDepth);
      const sufficient=phases.guard.sufficient&&phases[side].sufficient;
      return [side,{noiseXY,noiseDepth,motionXY,motionDepth,
        guardAngle:quantile(guard.angles,.5),punchAngle:quantile(punch.angles,.85),
        quality:!sufficient?'insufficient':separation?'separated':'overlap'}];
    })) as Record<Side,{noiseXY:number|null;noiseDepth:number|null;motionXY:number|null;motionDepth:number|null;guardAngle:number|null;punchAngle:number|null;quality:'insufficient'|'separated'|'overlap'}>;
    return {version:1,profile:this.profile,units:this.profile==='full'?'torso-length/s':'shoulder-width/s',phases,arms};
  }
}
