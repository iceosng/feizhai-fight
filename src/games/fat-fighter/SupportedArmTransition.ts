import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName,Vec3} from '../../core/types';

type Side='left'|'right';
const sides=['left','right'] as const;
type Point={x:number;y:number};
type Frame={at:number;source:number;span:number;wrist:Point;index:Point;shoulder:Point;head:Point;elbow:Point;otherConfidence:number;reach:number;down:number;angle:number};
const finite=(v:Vec3)=>[v.x,v.y,v.z].every(Number.isFinite);
const delta=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const norm=(v:Vec3)=>Math.hypot(v.x,v.y,v.z);
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const range=(a:number[])=>Math.max(...a)-Math.min(...a);
function observe(s:PoseSample,side:Side,at:number):Frame|undefined{
 const j=s.joints,w=s.worldJoints,t=s.observationTime,a=s.imageAspect,other=side==='left'?'right':'left';
 if(!s.metricExpected||!w||s.observationTimeInvalid||!Number.isFinite(t)||!Number.isFinite(at)||!Number.isFinite(a)||a!<.4||a!>3)return;
 const good=(n:JointName,min:number)=>j[n]&&w[n]&&Number.isFinite(j[n].confidence)&&Number.isFinite(w[n].confidence)&&j[n].confidence>=min&&w[n].confidence>=min&&finite(j[n].raw)&&finite(w[n].raw)&&j[n].raw.x>.015&&j[n].raw.x<.985&&j[n].raw.y>.015&&j[n].raw.y<.985;
 if(!good('nose',.9)||!good('left_shoulder',.9)||!good('right_shoulder',.9)||!good(`${side}_elbow`,.85)||!good(`${side}_wrist`,.82))return;
 const index=s.handIndex?.[side],otherConfidence=j[`${other}_wrist`].confidence;
 if(!index||!finite(index.raw)||!Number.isFinite(index.confidence)||index.confidence<.78||index.raw.x<=.015||index.raw.x>=.985||index.raw.y<=.015||index.raw.y>=.985||!Number.isFinite(otherConfidence)||!Number.isFinite(w[`${other}_wrist`].confidence))return;
 const p=(v:Vec3)=>({x:v.x*a!,y:v.y});const shoulder=p(j[`${side}_shoulder`].raw),wrist=p(j[`${side}_wrist`].raw);
 const span=dist(shoulder,p(j[`${other}_shoulder`].raw));
 const m=w[`${side}_shoulder`].raw,e=w[`${side}_elbow`].raw,z=w[`${side}_wrist`].raw;
 const mspan=norm(delta(m,w[`${other}_shoulder`].raw)),u=delta(m,e),v=delta(z,e),length=norm(u)*norm(v);
 if(span<.04||span>.25||mspan<.18||mspan>.55||length<=1e-6)return;
 const angle=Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/length)))*180/Math.PI;
 return {at,source:t!,span,wrist,index:p(index.raw),shoulder,head:p(j.nose.raw),elbow:p(j[`${side}_elbow`].raw),otherConfidence:Math.max(otherConfidence,w[`${other}_wrist`].confidence),reach:norm(delta(z,m))/mspan,down:(z.y-m.y)/mspan,angle};
}
const coherent=(f:Frame,b:Frame)=>f.source-b.source>=20&&f.source-b.source<=145&&f.at-b.at>=10&&f.at-b.at<=175&&Math.abs(f.at-b.at-(f.source-b.source))<=45;
const downPalm=(f:Frame)=>f.index.y-f.wrist.y>.09*f.span&&Math.abs(f.index.x-f.wrist.x)<.42*f.span&&f.wrist.y>f.shoulder.y+.12*f.span;
export function supportedArmTransition(h:readonly Frame[],kind:'punch'|'uppercut'):boolean{
 if(h.length<3||!h.slice(1).every((f,i)=>coherent(f,h[i])))return false;
 const b=h[h.length-1];
 for(let n=3;n<=h.length;n++){
  const t=h.slice(-n),a=t[0],dt=b.source-a.source,u=(a.span+b.span)/2;
  if(dt<100||dt>400||t.some(f=>!downPalm(f)||f.otherConfidence>.74))continue;
  const sy=b.shoulder.y-a.shoulder.y,hy=b.head.y-a.head.y,wy=b.wrist.y-a.wrist.y;
  // An inverted or descending support episode, with the hand near a
  // fixed image height while the shoulder and head move vertically.
  const stableHeight=range(t.map(f=>f.wrist.y))<.24*u&&range(t.map(f=>f.index.y))<.30*u;
  const headSupport=b.head.y>=b.shoulder.y-.10*u&&t.some(f=>f.head.y>f.shoulder.y+.20*u);
  if(stableHeight&&headSupport&&Math.abs(sy)>.60*u&&Math.sign(sy)===Math.sign(hy)&&Math.abs(hy)>.53*u&&
   Math.abs(wy)<.22*Math.abs(sy)&&Math.abs(b.wrist.x-a.wrist.x)<.82*u&&
   (kind==='punch'&&sy<0&&b.down>.85&&b.reach-a.reach>.18||kind==='uppercut'&&sy>0&&a.down>b.down+.27))return true;
  // A low hanging hand follows a short body transition, already fully
  // extended downward, with no independent upward or forward arm pulse.
  if(kind==='punch'&&dt<=240&&t.every(f=>f.down>.92&&f.down>.90*f.reach&&f.wrist.y-f.shoulder.y>1.40*f.span&&f.head.y<f.shoulder.y-.10*f.span)&&
   b.otherConfidence<.63&&t.some(f=>f.otherConfidence<.46)&&wy>.10*u&&wy<.75*u&&
   range(t.map(f=>f.wrist.x))<.22*u&&b.reach-a.reach<.23&&Math.abs(b.angle-a.angle)<28&&sy>0&&hy>0)return true;
  // Near the floor, a flexed support wrist slides sideways rather than
  // opening into a forward strike: the head remains below the shoulder.
  if(kind==='punch'&&dt<=210&&t.every(f=>f.head.y>f.shoulder.y+.30*f.span&&f.wrist.y>.74&&f.otherConfidence<.45&&f.down<.40&&f.angle<100)&&
   stableHeight&&Math.abs(b.wrist.x-a.wrist.x)>.40*u&&Math.abs(sy)<.20*u&&
   Math.abs(hy)<.24*u&&Math.abs(b.shoulder.x-a.shoulder.x)<.65*Math.abs(b.wrist.x-a.wrist.x))return true;
 }
 return false;
}
export class SupportedArmTransition{
 private history:Record<Side,Frame[]>={left:[],right:[]};
 reset(){this.history={left:[],right:[]};}
 update(s:PoseSample|null,now:number){
  for(const side of sides){
   const f=s?observe(s,side,now):undefined;
   if(!f){this.history[side]=[];continue;}
   const h=this.history[side],b=h[h.length-1];
   this.history[side]=[...(b&&coherent(f,b)?h:[]),f].filter(v=>f.source-v.source<=400).slice(-14);
  }
 }
 blocks(side:Side,kind:'punch'|'uppercut'){return supportedArmTransition(this.history[side],kind);}
}
