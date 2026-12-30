import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName,Vec3} from '../../core/types';
import {BODY_SIDES as SIDES,bodyPointVisible as visible} from './BodyLegs';
type Side=typeof SIDES[number];
type Family='rear-fold'|'near-ground'|'near-still'|'diagonal-release';
type Frame={family:Family;source:number;wall:number;scale:number;metricScale:number;head:Vec3;shoulder:Vec3;hip:Vec3;ankle?:Vec3;metricKnee?:Vec3;metricAnkle?:Vec3;wrist:Vec3;elbow:Vec3;index:Vec3;strict:boolean};
const sub=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const mid=(a:Vec3,b:Vec3)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
const len=(a:Vec3)=>Math.hypot(a.x,a.y,a.z);
const dot=(a:Vec3,b:Vec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
const range=(v:number,min:number,max:number)=>v>=min&&v<=max;
const finite=(a:Vec3)=>[a.x,a.y,a.z].every(Number.isFinite);
/** A real floor exercise can release the hand from a folded rearward
 * position, then sweep outward or return to the ground. Confirm the
 * support posture from both observed geometries over time rather than
 * classifying the moving arm alone. Never require legs in normal upper
 * play or use absent joints as evidence. A weak near leg needs stronger
 * corroboration from torso, arm, projected axis and measured rear limb.
 * Only an established strict proof may bridge a brief arm release or
 * a near-field shortening of the still-observed rear ankle. */
export function observeProneRelease(s:PoseSample,side:Side,now:number,continuation?:Family):Frame|undefined{
 const j=s.joints,w=s.worldJoints,a=s.imageAspect,t=s.observationTime;
 if(!s.metricExpected||!w||!a||!range(a,.4,3)||s.observationTimeInvalid||t===undefined||!Number.isFinite(t)||!Number.isFinite(now))return;
 const other=side==='left'?'right':'left';
 const trusted=(n:JointName,min:number)=>visible(j[n],min)&&!!w[n]&&w[n].confidence>=min&&finite(w[n].raw);
 const weak=(n:JointName,max:number)=>Number.isFinite(j[n].confidence)&&Number.isFinite(w[n].confidence)&&j[n].confidence<=max&&w[n].confidence<=max;
 const torso=(min:number)=>(['nose','left_shoulder','right_shoulder','left_hip','right_hip'] as JointName[]).every(n=>trusted(n,min));
 const leg=(k:number,an:number,he:number)=>trusted(`${side}_knee`,k)&&trusted(`${side}_ankle`,an)&&trusted(`${side}_heel`,he);
 const arm=(wr:number,el:number,ix:number)=>trusted(`${side}_wrist`,wr)&&trusted(`${side}_elbow`,el)&&!!idx&&visible(idx,ix)&&finite(idx.raw);
 const idx=s.handIndex?.[side];if(!idx||!finite(idx.raw))return;
 const project=(v:Vec3)=>({x:v.x*a,y:v.y,z:0});
 const p=(n:JointName)=>project(j[n].raw),m=(n:JointName)=>w[n].raw;
 const sh=mid(p('left_shoulder'),p('right_shoulder')),h=mid(p('left_hip'),p('right_hip'));
 const sm=mid(m('left_shoulder'),m('right_shoulder')),hm=mid(m('left_hip'),m('right_hip'));
 const u=sub(h,sh),v=sub(hm,sm),scale=len(u),metricScale=len(v);
 if(!Number.isFinite(scale)||!Number.isFinite(metricScale)||scale<.17||metricScale<.39)return;
 const d=(q:Vec3,o:Vec3)=>dot(sub(q,o),u)/(scale*scale),dm=(q:Vec3,o:Vec3)=>dot(sub(q,o),v)/(metricScale*metricScale);
 const head=p('nose'),headM=m('nose'),k=p(`${side}_knee`),an=p(`${side}_ankle`),he=p(`${side}_heel`);
 const km=m(`${side}_knee`),am=m(`${side}_ankle`),hem=m(`${side}_heel`);
 const wr=p(`${side}_wrist`),el=p(`${side}_elbow`),wm=m(`${side}_wrist`),em=m(`${side}_elbow`);
 const iy=u.y/scale,my=v.y/metricScale,hy=(head.y-sh.y)/scale,hym=(headM.y-sm.y)/metricScale;
 const ia=d(an,h),ma=dm(am,hm),ik=d(k,h),mk=dm(km,hm),ay=(an.y-h.y)/scale,may=(am.y-hm.y)/metricScale;
 const iw=d(wr,sh),mw=dm(wm,sm),ie=d(el,sh),me=dm(em,sm),wy=(wr.y-sh.y)/scale,mwy=(wm.y-sm.y)/metricScale,ix=d(project(idx.raw),wr);
 let family:Family|undefined,strict=true;
 if(torso(.97)&&arm(.72,.83,.64)&&leg(.60,.67,.58)&&weak(`${other}_wrist`,.49)&&weak(`${other}_knee`,.45)&&weak(`${other}_ankle`,.54)&&
   range(scale,.205,.30)&&range(metricScale,.465,.56)&&range(iy,-.14,.13)&&range(my,-.11,.11)&&range(hy,.14,.61)&&range(hym,.13,.48)&&
   range(ik,.44,.86)&&range(ia,.60,1.20)&&range(mk,.61,.88)&&range(ma,1.30,1.70)&&d(he,h)>=.61&&dm(hem,hm)>=1.37&&
   range(ay,-.43,-.07)&&range(may,-.32,-.04)){
   if(range(iw,.92,1.68)&&range(mw,.50,.91)&&range(ie,.85,1.35)&&range(me,.34,.72)&&range(wy,-.40,.22)&&range(mwy,-.29,.19)&&range(ix,-.12,.13))family='rear-fold';
   else if(continuation==='rear-fold'&&range(iw,-.24,1.90)&&range(mw,-.17,.95)&&range(ie,.27,1.35)&&range(me,.08,.72)&&range(wy,-.42,.41)&&range(mwy,-.29,.31)&&range(ix,-.30,.18)){family='rear-fold';strict=false;}
 }else if(torso(.92)&&(arm(.91,.95,.88)||continuation==='near-ground'&&arm(.85,.93,.81))&&weak(`${other}_wrist`,.35)&&
   // Close cropped view: both hips, shoulders, head and arm are visible,
   // but feet actually lie outside the image. Exclude those landmarks
   // entirely from the proof, rather than trusting extrapolated legs.
   (Math.max(j.left_hip.raw.x,j.right_hip.raw.x)<.21||Math.min(j.left_hip.raw.x,j.right_hip.raw.x)>.79)&&
   SIDES.every(x=>!visible(j[`${x}_knee`],.38)&&!visible(j[`${x}_ankle`],.30))&&
   range(scale,.60,.76)&&range(metricScale,.44,.56)&&range(iy,-.14,.19)&&range(my,-.14,.19)&&range(hy,.15,.40)&&range(hym,.20,.49)&&
   range(d(head,sh),-.50,-.29)&&range(dm(headM,sm),-.49,-.27)&&
   range(len(sub(p('left_shoulder'),p('right_shoulder')))/scale,.12,.25)&&
   range(len(sub(m('left_shoulder'),m('right_shoulder')))/metricScale,.46,.65)&&
   range(len(sub(p('left_hip'),p('right_hip')))/scale,.03,.16)&&
   range(len(sub(m('left_hip'),m('right_hip')))/metricScale,.27,.41)&&
   range(iw,.23,.98)&&range(mw,.20,.91)&&range(ie,.43,.72)&&range(me,.30,.58)&&range(wy,.18,.49)&&range(mwy,.18,.49)&&range(ix,-.23,.18)&&
   range(len(sub(wr,el))/scale,continuation==='near-ground'?.16:.19,.58)&&range(len(sub(wm,em))/metricScale,continuation==='near-ground'?.16:.20,.47)){
   family='near-ground';strict=arm(.91,.95,.88)&&len(sub(wr,el))/scale>=.19&&len(sub(wm,em))/metricScale>=.20;
 }else if(torso(.90)&&arm(.80,.92,.76)&&weak(`${other}_wrist`,.12)&&
   (Math.max(j.left_hip.raw.x,j.right_hip.raw.x)<.18||Math.min(j.left_hip.raw.x,j.right_hip.raw.x)>.82)&&
   SIDES.every(x=>!visible(j[`${x}_knee`],.38)&&!visible(j[`${x}_ankle`],.30))&&
   range(scale,continuation==='near-still'?.56:.63,.73)&&range(metricScale,.45,.53)&&range(iy,-.11,.13)&&range(my,-.10,.13)&&range(hy,.18,.28)&&range(hym,.23,.34)&&
   range(d(head,sh),-.49,-.33)&&range(dm(headM,sm),-.49,-.30)&&
   range(len(sub(p('left_shoulder'),p('right_shoulder')))/scale,.10,.17)&&
   range(len(sub(m('left_shoulder'),m('right_shoulder')))/metricScale,continuation==='near-still'?.45:.50,.62)&&
   range(len(sub(p('left_hip'),p('right_hip')))/scale,.035,.13)&&
   range(len(sub(m('left_hip'),m('right_hip')))/metricScale,.28,.40)&&
   range(iw,.33,continuation==='near-still'?.78:.65)&&range(mw,.33,continuation==='near-still'?.72:.58)&&range(ie,.40,continuation==='near-still'?.68:.57)&&range(me,.30,continuation==='near-still'?.55:.46)&&range(wy,.25,.39)&&range(mwy,.24,.40)&&range(ix,-.14,.10)&&
   range(len(sub(wr,el))/scale,.17,.29)&&range(len(sub(wm,em))/metricScale,.17,.32)){
   family='near-still';strict=scale>=.63&&len(sub(m('left_shoulder'),m('right_shoulder')))/metricScale>=.50&&iw<=.65&&mw<=.58&&ie<=.57&&me<=.46&&wy<=.37&&len(sub(wm,em))/metricScale<=.29;
 }else if(torso(.97)&&arm(.83,.94,.83)&&leg(.55,.61,.54)&&weak(`${other}_wrist`,.58)&&weak(`${other}_knee`,.24)&&weak(`${other}_ankle`,.29)&&
   range(scale,.18,.27)&&range(metricScale,.40,.50)&&range(iy,-.44,-.16)&&range(my,-.34,-.10)&&range(hy,.38,.65)&&range(hym,.32,.58)&&
   range(ik,.51,.95)&&range(ia,.75,1.36)&&range(mk,.77,1.0)&&range(ma,1.48,1.90)&&d(he,h)>=.82&&dm(hem,hm)>=1.57&&
   range(ay,-.68,-.39)&&range(may,-.70,-.36)&&range(iw,.62,1.42)&&range(mw,.38,.87)&&range(ie,.87,1.23)&&range(me,.44,.78)&&
   range(wy,.24,.58)&&range(mwy,.13,.40)&&range(ix,-.27,.14))family='diagonal-release';
 if(!family)return;
 return {family,source:t,wall:now,scale,metricScale,head,shoulder:sh,hip:h,...(family==='near-ground'||family==='near-still'?{}:{ankle:an,metricKnee:sub(km,hm),metricAnkle:sub(am,hm)}),wrist:wr,elbow:el,index:project(idx.raw),strict};
}
const nearFamily=(f:Frame)=>f.family==='near-ground'||f.family==='near-still';
const limit=(f:Frame,g:Frame,near:boolean)=>Math.abs(f.metricScale-g.metricScale)<=.14*g.metricScale&&Math.abs(f.scale-g.scale)<=.16*g.scale&&
 len(sub(f.head,g.head))<=(near?.16:.48)*g.scale&&len(sub(f.shoulder,g.shoulder))<=(near?.16:.23)*g.scale&&len(sub(f.hip,g.hip))<=(near?.17:.23)*g.scale&&
 (f.family!=='near-still'||len(sub(f.wrist,g.wrist))<=(f.strict?.14:.23)*g.scale&&len(sub(f.elbow,g.elbow))<=(f.strict?.10:.16)*g.scale&&len(sub(f.index,g.index))<=(f.strict?.20:.29)*g.scale)&&
 (near||!!f.metricKnee&&!!g.metricKnee&&!!f.metricAnkle&&!!g.metricAnkle&&!!f.ankle&&!!g.ankle&&len(sub(f.metricKnee,g.metricKnee))<=.26*g.metricScale&&len(sub(f.metricAnkle,g.metricAnkle))<=.35*g.metricScale&&len(sub(f.ankle,g.ankle))<=.29*g.scale);
export class ProneReleaseArm{
 private h:Record<Side,Frame[]>={left:[],right:[]};
 private anchor:Partial<Record<Side,Frame>>={};
 private current:Record<Side,boolean>={left:false,right:false};
 reset(){this.h={left:[],right:[]};this.anchor={};this.current={left:false,right:false};}
 update(sample:PoseSample|null,now:number){
  for(const side of SIDES){
   const was=this.current[side];this.current[side]=false;
   const h=this.h[side],prev=h[h.length-1],anchor=this.anchor[side];
   const f=sample?observeProneRelease(sample,side,now,was?anchor?.family:undefined):undefined;
   if(!f){this.h[side]=[];delete this.anchor[side];continue;}
   const gap=prev?f.source-prev.source:Infinity,wall=prev?f.wall-prev.wall:Infinity;
   const same=!!prev&&prev.family===f.family&&range(gap,22,56)&&range(wall,10,86)&&Math.abs(gap-wall)<=34&&limit(f,prev,nearFamily(f));
   if(!same){this.h[side]=f.strict?[f]:[];delete this.anchor[side];continue;}
   const q=this.h[side]=[...h,f].filter(x=>f.source-x.source<=260).slice(-9);
   const established=f.strict&&q.length>=5&&q.slice(0,-4).some((p,i)=>{
    const seq=q.slice(i),dt=f.source-p.source,wt=f.wall-p.wall;
    return dt>=128&&wt>=90&&Math.abs(dt-wt)<=52&&seq.every(z=>z.strict&&limit(z,p,nearFamily(f)));
   });
   const continued=was&&!!anchor&&f.family===anchor.family&&f.source-anchor.source<=175&&f.wall-anchor.wall<=210&&limit(f,anchor,nearFamily(f));
   if(established){this.anchor[side]=f;this.current[side]=true;}
   else if(continued)this.current[side]=true;
   else {delete this.anchor[side];if(q.some(x=>!x.strict))this.h[side]=f.strict?[f]:[];}
  }
 }
 blocks(side:Side){return this.current[side];}
}
